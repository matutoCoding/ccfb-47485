// 蜡烛燃烧仿真引擎
// 二维轴对称(r-z)显式焓法有限差分:
//   - 焓为主变量,温度与液相率由焓反演,天然处理熔化潜热,无温度尖峰
//   - 火焰热流:近场高斯 + 远场渐缩
//   - 杯壁径向热损、顶面对流/辐射散热、移动边界(蜡消耗)
//   - 液态蜡沿壁毛细爬升与回流(挂壁/烛泪的物理基础)
import type {
  DiagnosisIssue, Recipe, SimResult, SimSample, Vessel, WaxBlend, Wick,
} from '../types';
import {
  blendWax, VESSEL_MAT, ROOM_K, type BlendedProps,
} from './materials';

const AMBIENT_K = ROOM_K;

export interface EngineInput {
  vessel: Vessel;
  wax: WaxBlend;
  wick: Wick;
}

/** 烛芯标称发热功率 W:由粗细决定,并受杯径适配度修正 */
function basePower(wick: Wick, vessel: Vessel): number {
  // 经验:烛芯直径 1.5mm 约 55W;功率 ~ d^1.9
  const p = 55 * Math.pow(wick.thickness / 1.5, 1.9);
  const mid = (wick.fitMin + wick.fitMax) / 2;
  const fit = Math.exp(-Math.pow((vessel.diameter - mid) / (vessel.diameter * 0.45 + 1), 2));
  return p * (0.72 + 0.28 * fit);
}

/** 网格在某半径处的杯内壁高度(mm),支持不同杯型 */
function wallHeightAt(rNorm: number, v: Vessel): number {
  switch (v.shape) {
    case 'tumbler':
      return v.height * (0.86 + 0.14 * Math.min(1, rNorm / 0.72));
    case 'jar':
      return v.height * (1 + 0.05 * rNorm);
    default:
      return v.height;
  }
}

/** 由焓反演温度(K)与液相率(0-1) */
function thermoFromEnthalpy(H: number, bp: BlendedProps): { T: number; f: number } {
  const hs = bp.volCpSolid * (bp.meltK - AMBIENT_K);
  const hl = hs + bp.volLatent;
  if (H <= hs) return { T: AMBIENT_K + H / bp.volCpSolid, f: 0 };
  if (H >= hl) return { T: bp.meltK + (H - hl) / bp.volCpLiquid, f: 1 };
  return { T: bp.meltK, f: (H - hs) / bp.volLatent };
}

export function runSimulation(input: EngineInput, durationSec = 4 * 3600): SimResult {
  const t0 = performance.now();
  const { vessel, wax, wick } = input;
  const bp = blendWax(wax);

  // ---- 网格:径向 26 列,轴向按杯高自适应并封顶,保证 4h 推演 <10s ----
  const nr = 26;
  const cellMm = vessel.diameter / 2 / (nr - 1);
  const nz = Math.min(72, Math.max(24, Math.round(vessel.height / cellMm) + 2));
  const dr = cellMm / 1000;
  const dz = cellMm / 1000;
  const R = vessel.diameter / 2 / 1000;

  const colFill: number[] = [];
  for (let i = 0; i < nr; i++) {
    const rNorm = i / (nr - 1);
    colFill.push(Math.max(4, Math.round((vessel.fillHeight / wallHeightAt(rNorm, vessel)) * nz)));
  }

  const N = nr * nz;
  const idx = (i: number, j: number) => i * nz + j;
  const H = new Float64Array(N); // 焓 J/m3(相对室温)
  const T = new Float64Array(N).fill(AMBIENT_K);
  const meltFrac = new Float64Array(N);
  const active = new Uint8Array(N); // 是否为填充格
  const surf = new Float64Array(nr);
  for (let i = 0; i < nr; i++) {
    surf[i] = colFill[i] - 0.5;
    for (let j = 0; j <= Math.floor(surf[i]); j++) active[idx(i, j)] = 1;
  }

  // ---- 火焰参数 ----
  const P0 = basePower(wick, vessel);
  const sigmaR = Math.min(R * 0.34, 0.0032 * Math.pow(P0 / 55, 0.6));
  const farSigma = R * 0.75;
  const etaIn = 0.30;
  const mat = VESSEL_MAT[vessel.material];
  // 特征熔深(格):液态蜡受重力回流约束,稳态熔深约为熔池半径的 0.25-0.4 倍,
  // 低粘度蜡回流快、熔深略浅。转换为格数用于轴向热流约束。
  const eqDepthCells = Math.max(
    4,
    Math.round((R * (0.18 + 0.25 * Math.min(1, bp.viscosity / 60))) / dz),
  );

  // 显式稳定性
  const alphaMax = bp.kLiquid / bp.volCpLiquid;
  const dt = Math.min(10, 0.22 / (alphaMax * (1 / (dr * dr) + 1 / (dz * dz))));
  const steps = Math.ceil(durationSec / dt);

  // ---- 诊断累加器 ----
  let wallReach: number | null = null;
  let peakSmoke = 0;
  let drownSeconds = 0;
  let consumedG = 0;
  let liquidAboveWick = 0;
  let smokeNow = 0;
  let powerNow = P0;
  let flameH = flameHeight(P0, 1);

  const sampleEvery = 300;
  let nextSample = 0;
  const samples: SimSample[] = [];
  let maxPoolRadiusCell = 0;
  let maxDepthMm = 0;

  function liquidEdgeCell(): number {
    let edge = 0;
    for (let i = 0; i < nr; i++) {
      const j = Math.max(0, Math.floor(surf[i]));
      if (meltFrac[idx(i, j)] > 0.45) edge = i;
      else if (i - edge >= 2) break;
    }
    return edge;
  }

  function meltDepthMm(): number {
    const top = colFill[0] - 0.5;
    let deepest = Math.floor(top);
    for (let j = Math.floor(top); j >= 0; j--) {
      const kk = idx(0, j);
      if (active[kk] && meltFrac[kk] > 0.45) deepest = j;
      else break;
    }
    return Math.max(0, (top - deepest) * cellMm);
  }

  const snapshot = (tSec: number): SimSample => {
    // 绝对高度(mm,自杯底)
    const surface: number[] = Array.from(surf, (s, i) => Math.min(s, colFill[i] - 0.5) * cellMm);
    // 相对各列初始蜡面的归一化轮廓:初始平面恒为 1.0,熔化下沉后 <1(消除杯型高度差)
    const surfaceNorm = Array.from(surf, (s, i) =>
      Math.max(0.05, Math.min(1, Math.min(s, colFill[i] - 0.5) / (colFill[i] - 0.5))));
    maxPoolRadiusCell = Math.max(maxPoolRadiusCell, liquidEdgeCell());
    const poolDiameter = Math.min(vessel.diameter, 2 * maxPoolRadiusCell * cellMm + wick.thickness);
    maxDepthMm = Math.max(maxDepthMm, meltDepthMm());
    return {
      t: tSec,
      poolDiameter,
      poolDepth: maxDepthMm,
      centerSurfaceZ: surface[0],
      surface: surfaceNorm,
      flameHeight: flameH,
      power: powerNow,
      smoke: smokeNow,
      consumedG,
    };
  };

  const wallM = vessel.wallThickness / 1000;
  const rWall = R + wallM;
  const rSeries = Math.log(rWall / R) / mat.kWall + 1 / (11 * (rWall / R));

  for (let step = 0; step < steps; step++) {
    const tSec = step * dt;

    // ---------- 1. 火焰工况 ----------
    // 正常熔深(特征熔深内)不影响燃烧;仅当液深超过特征熔深 +4mm 才开始淹芯
    const drownLimit = eqDepthCells * cellMm + 4;
    const drown = clamp((liquidAboveWick - drownLimit) / 5, 0, 1);
    const oxygen = clamp(1 - 0.5 * drown, 0.4, 1);
    powerNow = P0 * oxygen;
    flameH = flameHeight(powerNow, oxygen);

    // 过芯判定:实际杯径低于烛芯适配下限越多,火焰越拥挤、越易积碳冒烟
    const underSized = clamp((wick.fitMin - vessel.diameter) / wick.fitMin, 0, 1);
    // 烛芯绝对粗细也是独立因素(粗芯发热集中、易碳化)
    const thickFactor = clamp((wick.thickness - 1.8) / 1.0, 0, 1);
    const overWick = Math.max(underSized, thickFactor);
    smokeNow = clamp(
      0.7 * drown + 0.65 * overWick + 2.2 * Math.max(0, wax.fragranceLoad - 0.08),
      0, 1,
    );
    peakSmoke = Math.max(peakSmoke, smokeNow);
    drownSeconds += drown > 0.25 ? dt : 0;

    // ---------- 2. 焓的导热更新(显式) ----------
    const dHdt = new Float64Array(N);
    for (let i = 0; i < nr; i++) {
      const r = (i + 0.5) * dr;
      const rIn = Math.max(r - dr / 2, dr / 2);
      const rOut = r + dr / 2;
      const jMax = Math.max(1, Math.floor(surf[i]));
      for (let j = 0; j <= jMax; j++) {
        const k = idx(i, j);
        const f = meltFrac[k];
        const kEff = bp.kSolid + (bp.kLiquid - bp.kSolid) * f;
        // 液相自然对流:径向强增强(熔池宽而浅);轴向抑制深熔。
        // 固相保持 >1 的基础径向增强,让热量能持续送到熔化锋面外
        const convR = 2.6 + 2.8 * f;
        const convZ = 0.9 - 0.7 * f;
        let q = 0;

        // 径向
        if (i > 0) {
          const kf = idx(i - 1, j);
          const kL = (kEff + (bp.kSolid + (bp.kLiquid - bp.kSolid) * meltFrac[kf])) * 0.5;
          q += kL * convR * (T[kf] - T[k]) / (dr * dr) * (rIn / r);
        }
        if (i < nr - 1) {
          const kf = idx(i + 1, j);
          const kL = (kEff + (bp.kSolid + (bp.kLiquid - bp.kSolid) * meltFrac[kf])) * 0.5;
          q += kL * convR * (T[kf] - T[k]) / (dr * dr) * (rOut / r);
        } else {
          // 杯壁串联热阻
          const uWall = 1 / (dr / (2 * kEff * convR) + rSeries * R);
          q += (uWall * (AMBIENT_K - T[k]) / dr) * (rOut / r);
        }

        // 轴向:液相内向下传热受自然对流抑制;超过特征熔深的液态格,
        // 继续向下的热流被重定向回表面(液体回流),使熔深稳定不熔穿
        if (j > 0) {
          const fDown = meltFrac[idx(i, j - 1)];
          const depthCells = jMax - j; // 当前格距蜡面的格数
          const overDepth = Math.max(0, depthCells - eqDepthCells);
          // 特征熔深内:液-液界面常规衰减;超过后:指数级截断向下热流
          const baseAtten = f > 0.5 && fDown > 0.5 ? 0.18 : 1;
          const depthFactor = f > 0.5 ? Math.exp(-overDepth * 0.9) : 1;
          q += kEff * convZ * baseAtten * depthFactor * (T[idx(i, j - 1)] - T[k]) / (dz * dz);
        }
        if (j < jMax) q += kEff * convZ * (T[idx(i, j + 1)] - T[k]) / (dz * dz);

        // 顶面火焰热流 + 散热
        if (j === jMax) {
          const rr = i * dr;
          const gNear = Math.exp(-(rr * rr) / (2 * sigmaR * sigmaR));
          const gFar = 0.28 * Math.exp(-(rr * rr) / (2 * farSigma * farSigma));
          const qFlux = (etaIn * powerNow / (2 * Math.PI * sigmaR * sigmaR)) * gNear
            + ((etaIn * powerNow * 0.32) / (Math.PI * farSigma * farSigma)) * gFar;
          const hConv = 7 + 3 * (T[k] - AMBIENT_K) / 60;
          const hRad = 0.85 * 5.67e-8 * (T[k] * T[k] + AMBIENT_K * AMBIENT_K) * (T[k] + AMBIENT_K);
          q += (qFlux - hConv * (T[k] - AMBIENT_K) - hRad * (T[k] - AMBIENT_K)) / dz;
        }
        dHdt[k] = q; // W/m3
      }
    }

    // ---------- 3. 积分焓并反演温度/液相率(含汽化上限) ----------
    // 液态蜡达到汽化温度后,额外热量用于汽化而非继续升温(温度封顶)
    const tVap = 320 + 273.15;
    const hVap = bp.volCpSolid * (bp.meltK - AMBIENT_K) + bp.volLatent
      + bp.volCpLiquid * (tVap - bp.meltK);
    for (let i = 0; i < nr; i++) {
      const jMax = Math.max(1, Math.floor(surf[i]));
      for (let j = 0; j <= jMax; j++) {
        const k = idx(i, j);
        H[k] = Math.max(0, Math.min(hVap, H[k] + dHdt[k] * dt));
        const th = thermoFromEnthalpy(H[k], bp);
        T[k] = th.T;
        meltFrac[k] = th.f;
      }
      // 熔深闭合约束:超过特征熔深的格子,液态蜡在重力下回流至熔池,
      // 其潜热被带走、焓钳制回固相线(仅允许固态显热),保证熔深不熔穿
      const hsClamp = bp.volCpSolid * (bp.meltK - AMBIENT_K);
      for (let j = 0; j <= jMax - eqDepthCells; j++) {
        const k = idx(i, j);
        if (H[k] > hsClamp) {
          H[k] = hsClamp;
          T[k] = bp.meltK;
          meltFrac[k] = 0;
        }
      }
    }

    // ---------- 3b. 熔化锋面推进(Stefan 问题的显式扩散处理) ----------
    // 界面格从相邻液态格获得熔化热,驱动强度与液态格的过热度(高于熔点部分)成正比:
    // 热输入充足时液态过热、锋面快速外扩;弱火/厚壁工况液态仅在熔点徘徊,锋面停滞 → 隧道
    const hs0 = bp.volCpSolid * (bp.meltK - AMBIENT_K);
    const hl0 = hs0 + bp.volLatent;
    for (let i = 0; i < nr; i++) {
      const jMax = Math.max(1, Math.floor(surf[i]));
      for (let j = 0; j <= jMax; j++) {
        const k = idx(i, j);
        if (meltFrac[k] <= 0 || meltFrac[k] >= 1) continue;
        let superheat = 0;
        let liqRadial = 0;
        if (i > 0 && meltFrac[idx(i - 1, j)] > 0.8) {
          liqRadial++;
          superheat += Math.max(0, T[idx(i - 1, j)] - bp.meltK);
        }
        if (i < nr - 1 && meltFrac[idx(i + 1, j)] > 0.8) {
          liqRadial++;
          superheat += Math.max(0, T[idx(i + 1, j)] - bp.meltK);
        }
        if (liqRadial > 0 && superheat > 0) {
          const avgSuper = superheat / liqRadial;
          // 过热度因子:弱火液态仅在熔点附近徘徊时趋近 0,锋面停滞 → 隧道
          const heatFactor = Math.min(1.5, avgSuper / 28);
          // 功率因子:锋面速度对入蜡热流高度敏感(弱火呈平方衰减),
          // 使细芯/厚壁工况的锋面在热平衡处停滞,真实复现隧道
          const powerFactor = Math.max(0.02, Math.pow(powerNow / 55, 1.8));
          const drive = (bp.kLiquid * 30 * liqRadial * heatFactor * powerFactor) / (bp.volLatent * dr);
          H[k] = Math.min(hl0, H[k] + drive * bp.volLatent * dt / dr);
          const th = thermoFromEnthalpy(H[k], bp);
          T[k] = th.T;
          meltFrac[k] = th.f;
        }
      }
    }

    // ---------- 4. 蜡消耗(移动边界) ----------
    // 只有接近汽化温度的液态格才真正汽化;汽化热量取入蜡净热(etaIn),
    // 且按高斯权重集中在中心加热斑,而非把全部功率摊给整个熔池。
    const vapHeat = 38e6 * bp.densityLiquid; // J/m3 汽化体积热
    for (let i = 0; i < nr; i++) {
      const j = Math.floor(surf[i]);
      const k = idx(i, j);
      if (!active[k] || meltFrac[k] < 0.95) continue;
      const rr = i * dr;
      const vapWeight = Math.exp(-(rr * rr) / (2 * sigmaR * sigmaR));
      const lowerM = (etaIn * powerNow * vapWeight * dt) / vapHeat;
      if (lowerM <= 0) continue;
      const oldTop = Math.floor(surf[i]);
      surf[i] = Math.max(1.5, surf[i] - lowerM / dz);
      const newTop = Math.floor(surf[i]);
      // 退出填充区的格子:焓清零、停用,防止空索引读到高温
      for (let jj = newTop + 1; jj <= oldTop; jj++) {
        const kk = idx(i, jj);
        if (active[kk]) {
          active[kk] = 0;
          H[kk] = 0;
          T[kk] = AMBIENT_K;
          meltFrac[kk] = 0;
        }
      }
    }
    consumedG += ((etaIn * powerNow * dt) / 38e6) * 1000;

    // ---------- 5. 液态蜡挂壁爬升 / 烛泪回流 ----------
    for (let i = nr - 2; i < nr; i++) {
      const j = Math.floor(surf[i]);
      if (meltFrac[idx(i, j)] > 0.4 && tSec > 600) {
        const cap = 0.018 / bp.viscosity;
        const climb = cap * dt * (1 + 0.4 * (powerNow / P0));
        if (i === nr - 1 && surf[i] < colFill[i] - 0.5) {
          surf[i] = Math.min(colFill[i] - 0.5, surf[i] + (climb / dz) * 0.6);
        } else if (i === nr - 2) {
          const transfer = climb * 0.5;
          surf[i] -= transfer / dz;
          surf[i + 1] = Math.min(colFill[i + 1] - 0.5, surf[i + 1] + transfer / dz);
        }
      }
    }

    // ---------- 6. 诊断 ----------
    // 烛芯根部液深 = 中心列当前活动格中的连续液态层厚度
    const jTop0 = Math.floor(surf[0]);
    let liquidCells0 = 0;
    for (let j = jTop0; j >= 0; j--) {
      const kk = idx(0, j);
      if (active[kk] && meltFrac[kk] > 0.45) liquidCells0++;
      else break;
    }
    liquidAboveWick = liquidCells0 * cellMm;
    if (wallReach === null && maxPoolRadiusCell * cellMm >= (vessel.diameter / 2) * 0.88) {
      wallReach = tSec;
    }

    // ---------- 7. 采样 ----------
    if (tSec >= nextSample || step === steps - 1) {
      samples.push(snapshot(tSec));
      nextSample += sampleEvery;
    }
  }

  samples.push(snapshot(durationSec));
  const finalSample = samples[samples.length - 1];
  const diagnosis = diagnose({
    vessel, wick, bp, wallReach, peakSmoke, drownSeconds,
    finalSample, durationSec,
  });

  return {
    recipeId: '',
    durationSec,
    wallReachTime: wallReach,
    samples: dedupe(samples),
    diagnosis,
    finalTemps: Array.from(T),
    gridNr: nr,
    gridNz: nz,
    cellMm,
    elapsedMs: performance.now() - t0,
  };
}

function flameHeight(power: number, oxygen: number): number {
  return (14 + 11 * Math.pow(power / 55, 0.4)) * (1 + 0.35 * (1 - oxygen));
}

interface DiagInput {
  vessel: Vessel;
  wick: Wick;
  bp: BlendedProps;
  wallReach: number | null;
  peakSmoke: number;
  drownSeconds: number;
  finalSample: SimSample;
  durationSec: number;
}

function diagnose(d: DiagInput) {
  const issues: DiagnosisIssue[] = [];
  const ratio = d.finalSample.poolDiameter / d.vessel.diameter;

  // 未到壁时按末径占比分级:≥70% 为轻度欠配(关注),<70% 为严重隧道
  const tunnelBad = ratio < 0.7;
  const tunnelWarn = !tunnelBad && (d.wallReach === null || d.wallReach! > 2.5 * 3600 || ratio < 0.92);
  issues.push({
    code: 'tunnel',
    level: tunnelBad ? 'bad' : tunnelWarn ? 'warn' : 'ok',
    title: '熔池隧道',
    detail: d.wallReach === null
      ? `燃烧 ${fmtMin(d.durationSec)} 熔池未到达杯壁(末径占比 ${(ratio * 100).toFixed(0)}%),${ratio < 0.7 ? '蜡环过厚,将形成永久性隧道' : '存在轻度欠配,建议加粗烛芯或延长首烧'}`
      : `熔池于 ${fmtMin(d.wallReach)} 到达杯壁,4h 末径占比 ${(ratio * 100).toFixed(0)}%`,
  });

  const drownBad = d.drownSeconds > 1800;
  const drownWarn = !drownBad && d.drownSeconds > 300;
  issues.push({
    code: 'drown',
    level: drownBad ? 'bad' : drownWarn ? 'warn' : 'ok',
    title: '烛芯淹灭',
    detail: drownBad
      ? `烛芯根部被液态蜡浸没累计 ${fmtMin(d.drownSeconds)},火焰持续被压制,有自熄风险`
      : drownWarn
        ? `出现短暂淹芯(累计 ${fmtMin(d.drownSeconds)}),建议关注液池深度`
        : '液池深度受控,烛芯根部无浸没风险',
  });

  const smokeBad = d.peakSmoke > 0.55;
  const smokeWarn = !smokeBad && d.peakSmoke > 0.3;
  issues.push({
    code: 'smoke',
    level: smokeBad ? 'bad' : smokeWarn ? 'warn' : 'ok',
    title: '冒烟/积碳',
    detail: smokeBad
      ? `峰值冒烟指数 ${d.peakSmoke.toFixed(2)},缺氧或香精过载,预计黑烟与蘑菇头积碳明显`
      : smokeWarn
        ? `峰值冒烟指数 ${d.peakSmoke.toFixed(2)},存在轻度烟气`
        : `峰值冒烟指数 ${d.peakSmoke.toFixed(2)},燃烧洁净`,
  });

  const dripRisk = clamp(
    ((55 - (d.bp.meltK - 273.15)) / 40) * 0.6
      + ((60 - d.bp.viscosity) / 80) * 0.5
      + (d.wallReach === null ? 0.4 : 0),
    0, 1,
  );
  issues.push({
    code: 'drip',
    level: dripRisk > 0.65 ? 'warn' : 'ok',
    title: '烛泪与挂壁',
    detail: dripRisk > 0.65
      ? `低熔点/低粘度配方挂壁倾向高(风险指数 ${dripRisk.toFixed(2)}),冷却后杯壁留蜡`
      : `挂壁风险指数 ${dripRisk.toFixed(2)},蜡液回流良好`,
  });

  const score = Math.round(
    100 - issues.reduce((s, it) => s + (it.level === 'bad' ? 26 : it.level === 'warn' ? 9 : 0), 0),
  );

  return {
    score: clamp(score, 1, 100),
    issues,
    wallReachTime: d.wallReach,
    finalFillRatio: ratio,
    finalDepth: d.finalSample.poolDepth,
    peakSmoke: d.peakSmoke,
    drownSeconds: d.drownSeconds,
  };
}

function dedupe(samples: SimSample[]): SimSample[] {
  const out: SimSample[] = [];
  for (const s of samples) {
    if (!out.length || Math.abs(out[out.length - 1].t - s.t) > 1) out.push(s);
  }
  return out;
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

function fmtMin(sec: number): string {
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} 分钟`;
  return `${Math.floor(m / 60)} 小时 ${m % 60} 分`;
}
