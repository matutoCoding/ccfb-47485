// 蜡烛场景组件:根据仿真样本驱动 GPU/CPU 渲染器,带火焰摇曳动画
import { GpuRenderer } from '../render/gpu';
import { CpuRenderer } from '../render/cpu';
import type { RenderState } from '../render/render-state';
import type { Recipe, SimResult, SimSample, Vessel, WaxBlend } from '../types';
import { VESSEL_MAT, WAX_LABEL, blendWax } from '../sim/materials';

type AnyRenderer = GpuRenderer | CpuRenderer;

export class CandleScene {
  private renderer: AnyRenderer | null = null;
  private raf = 0;
  private startTs = 0;
  private canvas: HTMLCanvasElement;
  private mode: 'webgpu' | 'cpu' | null = null;
  private result: SimResult | null = null;
  private vessel: Vessel | null = null;
  private wax: WaxBlend | null = null;
  /** 播放进度 0-1 */
  progress = 0;
  playing = false;
  onFrame?: (sample: SimSample, index: number) => void;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
  }

  async attach(useGpu: boolean): Promise<'webgpu' | 'cpu'> {
    if (this.renderer) return this.mode!;
    if (useGpu) {
      try {
        const r = new GpuRenderer(this.canvas);
        await r.init();
        this.renderer = r;
        this.mode = 'webgpu';
      } catch {
        this.renderer = new CpuRenderer(this.canvas);
        this.mode = 'cpu';
      }
    } else {
      this.renderer = new CpuRenderer(this.canvas);
      this.mode = 'cpu';
    }
    this.startLoop();
    return this.mode;
  }

  setData(result: SimResult | null, vessel: Vessel, wax: WaxBlend): void {
    this.result = result;
    this.vessel = vessel;
    this.wax = wax;
  }

  setProgress(p: number): void {
    this.progress = Math.max(0, Math.min(1, p));
  }

  private currentSample(): { sample: SimSample; index: number } | null {
    if (!this.result) return null;
    const samples = this.result.samples;
    const pos = this.progress * (samples.length - 1);
    const i0 = Math.floor(pos);
    const i1 = Math.min(samples.length - 1, i0 + 1);
    const fr = pos - i0;
    const a = samples[i0];
    const b = samples[i1];
    const lerp = (x: number, y: number) => x + (y - x) * fr;
    const sample: SimSample = {
      t: lerp(a.t, b.t),
      poolDiameter: lerp(a.poolDiameter, b.poolDiameter),
      poolDepth: lerp(a.poolDepth, b.poolDepth),
      centerSurfaceZ: lerp(a.centerSurfaceZ, b.centerSurfaceZ),
      surface: a.surface.map((v, i) => lerp(v, b.surface[i] ?? v)),
      flameHeight: lerp(a.flameHeight, b.flameHeight),
      power: lerp(a.power, b.power),
      smoke: lerp(a.smoke, b.smoke),
      consumedG: lerp(a.consumedG, b.consumedG),
    };
    return { sample, index: i1 };
  }

  private buildState(time: timeType): RenderState {
    const v = this.vessel!;
    const wax = this.wax!;
    const bp = blendWax(wax);
    const cur = this.currentSample();
    const sample = cur?.sample;

    // 引擎已输出每列相对初始蜡面的归一化轮廓(1.0=初始平面,<1=熔化下沉)
    const surface = sample
      ? sample.surface
      : Array.from({ length: 26 }, () => 1.0);

    const flicker = 0.92 + 0.1 * Math.sin(time * 9.1) + 0.06 * Math.sin(time * 17.7 + 1.3);
    const flame = sample
      ? (sample.flameHeight / 30) * flicker
      : 1.0 * flicker;
    const poolRatio = sample ? sample.poolDiameter / v.diameter : 0.05;
    const depthNorm = sample ? sample.poolDepth / v.height : 0;
    const drown = sample ? clamp((sample.poolDepth - 3) / 8, 0, 1) * 0.9 : 0;
    const drip = sample
      ? clamp((55 - (bp.meltK - 273.15)) / 40 * 0.5 + (60 - bp.viscosity) / 80 * 0.4
        + (this.result?.diagnosis.wallReachTime === null ? 0.35 : 0), 0, 1)
      : 0.2;

    // 蜡色:按混合比例给基调
    const tint = waxTint(wax.ratio.soy, wax.ratio.coconut, wax.ratio.bees);

    return {
      time,
      flame: clamp(flame, 0.4, 1.8),
      smoke: sample?.smoke ?? 0,
      transparency: VESSEL_MAT[v.material].transparency,
      poolRatio: clamp(poolRatio, 0, 1),
      depthNorm,
      shape: v.shape === 'straight' ? 0 : v.shape === 'tumbler' ? 1 : 2,
      material: v.material,
      cupShape: v.shape,
      drown,
      drip,
      tint,
      surface,
    };
  }

  private startLoop(): void {
    const loop = (ts: number) => {
      if (!this.startTs) this.startTs = ts;
      const time = (ts - this.startTs) / 1000;
      if (this.vessel && this.wax && this.renderer) {
        this.renderer.render(this.buildState(time));
      }
      if (this.playing && this.result) {
        // 4 小时仿真用 24 秒播完
        this.progress += (1 / 24) * (1 / 60);
        if (this.progress >= 1) {
          this.progress = 1;
          this.playing = false;
        }
        const cur = this.currentSample();
        if (cur && this.onFrame) this.onFrame(cur.sample, cur.index);
      }
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    this.renderer?.destroy();
    this.renderer = null;
  }
}

type timeType = number;

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

function waxTint(soy: number, coco: number, bees: number): [number, number, number] {
  // 豆蜡奶白、椰蜡雪白、蜂蜡金黄
  const soyC: [number, number, number] = [0.93, 0.88, 0.76];
  const cocoC: [number, number, number] = [0.97, 0.95, 0.9];
  const beesC: [number, number, number] = [0.95, 0.78, 0.42];
  const sum = soy + coco + bees || 1;
  return [
    (soyC[0] * soy + cocoC[0] * coco + beesC[0] * bees) / sum,
    (soyC[1] * soy + cocoC[1] * coco + beesC[1] * bees) / sum,
    (soyC[2] * soy + cocoC[2] * coco + beesC[2] * bees) / sum,
  ];
}

export function waxCompositionLabel(wax: WaxBlend): string {
  return [
    wax.ratio.soy > 0 ? `${WAX_LABEL.soy} ${(wax.ratio.soy * 100).toFixed(0)}%` : '',
    wax.ratio.coconut > 0 ? `${WAX_LABEL.coconut} ${(wax.ratio.coconut * 100).toFixed(0)}%` : '',
    wax.ratio.bees > 0 ? `${WAX_LABEL.bees} ${(wax.ratio.bees * 100).toFixed(0)}%` : '',
  ].filter(Boolean).join(' / ');
}
