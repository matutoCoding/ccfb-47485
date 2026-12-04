// 问题诊断页:批量推演、自动判病、温度截面云图与改进建议
import { h, clear, fmtTime, toast } from './dom';
import { state, findVessel, findWax, findWick } from '../state';
import { runRecipe } from '../sim-service';
import { go } from '../router';
import type { DiagnosisIssue, Recipe, SimResult } from '../types';

const ADVICE: Record<string, string[]> = {
  tunnel: [
    '换用更粗一号烛芯(直径 +0.2~0.4 mm),提升近场热流',
    '降低蜂蜡比例或改用低熔点豆/椰蜡,减少熔化所需焓',
    '首次燃烧保证 2 小时以上,让熔池充分铺开',
    '厚壁陶瓷/金属杯热损大,需要相应提高烛芯规格',
  ],
  drown: [
    '换用更细烛芯或降低香精负载,减少液态蜡生成速率',
    '提高蜂蜡比例抬高熔点,抑制液池过深',
    '容器改用浅杯型,降低根部蓄液量',
    '若已淹芯,熄灭后剪短烛芯至 5 mm 再复燃',
  ],
  smoke: [
    '烛芯相对杯径过粗:降一号烛芯规格',
    '香精负载建议控制在 6–8%,椰蜡不超过 10%',
    '保证通风但避免风口,改善供氧减少不完全燃烧',
    '及时修剪蘑菇头积碳,烛芯维持 5–7 mm',
  ],
  drip: [
    '提高蜂蜡/豆蜡比例抬高熔点与粘度,抑制蜡液爬壁',
    '换用发热量稍大的烛芯,让到壁时间缩短到 90 分钟内',
    '避免室温过低(建议环境 20–25 ℃)',
  ],
};

const ICONS: Record<string, string> = { tunnel: '🕳️', drown: '💧', smoke: '💨', drip: '🕯️' };
const TITLES: Record<string, string> = {
  tunnel: '熔池隧道', drown: '烛芯淹灭', smoke: '冒烟积碳', drip: '烛泪挂壁',
};

export function diagnosisPage(root: HTMLElement, recipeId?: string): void {
  clear(root);
  const grid = h('div', { class: 'diag-grid' });
  const detail = h('div', { class: 'diag-detail' },
    h('div', { class: 'empty-hint' }, '点击左侧配方卡片查看完整诊断与温度截面'));

  const runAllBtn = h('button', { class: 'btn btn-primary' }, '⟳ 批量推演全部配方');
  const progress = h('span', { class: 'perf-hint' }, '');

  root.append(
    h('div', { class: 'page-head' },
      h('div', null, h('h2', null, '问题诊断'), h('p', { class: 'page-desc' }, '自动判定隧道、淹芯、冒烟、挂壁四类典型缺陷,并给出调香改方建议。')),
      h('div', { class: 'btn-row' }, runAllBtn, progress),
    ),
    h('div', { class: 'diag-layout' }, grid, detail),
  );

  function renderGrid(activeId?: string): void {
    clear(grid);
    for (const r of state.recipes) {
      const cached = state.simCache.get(r.id);
      const score = cached?.diagnosis.score;
      const worst = cached ? worstIssue(cached.diagnosis.issues) : null;
      const card = h('button', {
        class: `diag-card ${activeId === r.id ? 'active' : ''} ${score == null ? 'pending' : scoreClass(score)}`,
        onclick: () => selectRecipe(r),
      },
        h('div', { class: 'diag-card-top' },
          h('b', null, r.name),
          score != null ? h('span', { class: `score-pill ${scoreClass(score)}` }, String(score)) : h('span', { class: 'score-pill pending' }, '待推演'),
        ),
        h('div', { class: 'diag-card-sub' }, `${findVessel(r.vesselId)?.name ?? '?'} · ${findWick(r.wickId)?.name ?? '?'}`),
        worst && worst.level !== 'ok'
          ? h('div', { class: `diag-flag flag-${worst.level}` }, `${ICONS[worst.code]} ${worst.title}`)
          : score != null
            ? h('div', { class: 'diag-flag flag-ok' }, '✓ 燃烧状态良好')
            : h('div', { class: 'diag-flag flag-idle' }, '尚未运行'),
      );
      grid.append(card);
    }
  }

  async function runAll(): Promise<void> {
    runAllBtn.disabled = true;
    const t0 = performance.now();
    for (let i = 0; i < state.recipes.length; i++) {
      const r = state.recipes[i];
      progress.textContent = `推演中 ${i + 1}/${state.recipes.length} · ${r.name}`;
      await new Promise((res) => setTimeout(res, 10));
      runRecipe(r, 14400, false);
      renderGrid();
    }
    progress.textContent = `全部完成,总耗时 ${((performance.now() - t0) / 1000).toFixed(1)} s`;
    runAllBtn.disabled = false;
    toast('12 款配方全部推演完成');
    const first = state.recipes.find((r) => r.id === recipeId) ?? state.recipes[0];
    selectRecipe(first);
  }

  runAllBtn.addEventListener('click', runAll);

  function selectRecipe(r: Recipe): void {
    let result = state.simCache.get(r.id) ?? null;
    if (!result) {
      result = runRecipe(r, 14400, false);
      renderGrid(r.id);
    } else {
      renderGrid(r.id);
    }
    if (result) renderDetail(r, result);
  }

  function renderDetail(r: Recipe, result: SimResult): void {
    const d = result.diagnosis;
    const vessel = findVessel(r.vesselId)!;
    const wax = findWax(r.waxId)!;
    const wick = findWick(r.wickId)!;

    const heat = h('canvas', { class: 'heat-canvas' }) as HTMLCanvasElement;
    const issueBlocks = d.issues.map((it) => issueBlock(it));
    const badCodes = d.issues.filter((i) => i.level !== 'ok').map((i) => i.code);
    const advice = [...new Set(badCodes.flatMap((c) => ADVICE[c] ?? []))];

    clear(detail);
    detail.append(
      h('div', { class: 'detail-head' },
        h('div', null,
          h('h3', null, r.name),
          h('div', { class: 'hint' }, `${vessel.name} · ${wax.name} · ${wick.name}`),
        ),
        h('div', { class: `score-ring ${scoreClass(d.score)}` },
          h('b', null, String(d.score)), h('span', null, '综合评分')),
      ),
      h('div', { class: 'detail-stats' },
        stat('熔池到壁', d.wallReachTime === null ? '未到达' : fmtTime(d.wallReachTime), d.wallReachTime === null ? 'bad' : d.wallReachTime > 9000 ? 'warn' : 'ok'),
        stat('末径占比', `${(d.finalFillRatio * 100).toFixed(0)}%`, d.finalFillRatio < 0.82 ? 'bad' : d.finalFillRatio < 0.92 ? 'warn' : 'ok'),
        stat('最终熔深', `${d.finalDepth.toFixed(1)} mm`),
        stat('峰值冒烟', d.peakSmoke.toFixed(2), d.peakSmoke > 0.55 ? 'bad' : d.peakSmoke > 0.3 ? 'warn' : 'ok'),
        stat('淹芯累计', fmtTime(d.drownSeconds), d.drownSeconds > 1800 ? 'bad' : d.drownSeconds > 300 ? 'warn' : 'ok'),
        stat('求解耗时', `${(result.elapsedMs / 1000).toFixed(2)} s`),
      ),
      h('div', { class: 'detail-cols' },
        h('div', { class: 'panel' },
          h('div', { class: 'panel-head' }, h('b', null, '四项缺陷判定')),
          ...issueBlocks,
        ),
        h('div', { class: 'panel' },
          h('div', { class: 'panel-head' }, h('b', null, '4h 末温度截面(轴线 → 杯壁)')),
          h('div', { class: 'heat-wrap' }, heat),
          h('div', { class: 'heat-legend' },
            h('span', null, '25℃'),
            h('span', { class: 'heat-gradient' }),
            h('span', null, '≥90℃'),
          ),
        ),
      ),
      h('div', { class: 'panel' },
        h('div', { class: 'panel-head' }, h('b', null, '调方建议')),
        advice.length
          ? h('ol', { class: 'advice-list' }, ...advice.map((a) => h('li', null, a)))
          : h('div', { class: 'hint' }, '当前配方四项指标全部正常,保持现有烛芯与蜡方组合。'),
        h('div', { class: 'btn-row', style: 'margin-top:10px' },
          h('button', { class: 'btn btn-sm btn-primary', onclick: () => go('sim', r.id) }, '→ 回看燃烧仿真'),
        ),
      ),
    );
    requestAnimationFrame(() => drawHeat(heat, result));
  }

  renderGrid(recipeId);
  const cached = recipeId ? state.simCache.get(recipeId) : undefined;
  if (recipeId && cached) selectRecipe(state.recipes.find((r) => r.id === recipeId)!);
}

function issueBlock(it: DiagnosisIssue): HTMLElement {
  return h('div', { class: `issue issue-${it.level}` },
    h('div', { class: 'issue-head' },
      h('b', null, `${ICONS[it.code]} ${it.title}`),
      h('span', { class: `level-tag level-${it.level}` }, it.level === 'bad' ? '严重' : it.level === 'warn' ? '关注' : '正常'),
    ),
    h('p', null, it.detail),
  );
}

function stat(label: string, value: string, level: 'ok' | 'warn' | 'bad' = 'ok'): HTMLElement {
  return h('div', { class: `stat stat-${level}` },
    h('span', { class: 'stat-label' }, label),
    h('b', null, value),
  );
}

function worstIssue(issues: DiagnosisIssue[]): DiagnosisIssue | null {
  return issues.find((i) => i.level === 'bad') ?? issues.find((i) => i.level === 'warn') ?? null;
}

function scoreClass(score: number): string {
  return score >= 80 ? 'good' : score >= 60 ? 'warn' : 'bad';
}

/** 绘制 4h 末温度场:取每列中心高度格,沿径向展开为截面带 */
function drawHeat(canvas: HTMLCanvasElement, result: SimResult): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = canvas.clientWidth || 320;
  const H = canvas.clientHeight || 180;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const { gridNr: nr, gridNz: nz, finalTemps } = result;
  const cellW = W / nr;
  const minK = 25 + 273.15;
  const maxK = 90 + 273.15;
  const color = (k: number) => {
    const t = Math.max(0, Math.min(1, (k - minK) / (maxK - minK)));
    // 深蓝 → 红 → 亮黄
    const hue = 230 - t * 215;
    return `hsl(${hue}, 75%, ${25 + t * 40}%)`;
  };
  for (let i = 0; i < nr; i++) {
    for (let j = 0; j < nz; j++) {
      const k = finalTemps[i * nz + j];
      if (k <= minK + 1) continue;
      ctx.fillStyle = color(k);
      ctx.fillRect(i * cellW, H - (j + 1) * (H / nz), cellW + 0.5, H / nz + 0.5);
    }
  }
  // 熔池等温线(熔点 ≈ 色相对应位置)
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.setLineDash([5, 4]);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  let started = false;
  for (let i = 0; i < nr; i++) {
    let meltJ = -1;
    for (let j = nz - 1; j >= 0; j--) {
      if (finalTemps[i * nz + j] >= 50 + 273.15) { meltJ = j; break; }
    }
    if (meltJ >= 0) {
      const x = i * cellW;
      const y = H - (meltJ + 1) * (H / nz);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
  }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = '10px system-ui';
  ctx.fillText('白虚线 ≈ 熔池等温线', 8, 14);
}
