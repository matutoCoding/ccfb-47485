// 燃烧仿真页:配方选择 → 4h 推演 → 场景回放 + 熔池曲线 + 实时指标
import { h, clear, fmtTime, toast } from './dom';
import { state, findVessel, findWax, findWick } from '../state';
import { runRecipe } from '../sim-service';
import { CandleScene, waxCompositionLabel } from './candle-scene';
import { lineChart } from './chart';
import { VESSEL_MAT, SHAPE_LABEL } from '../sim/materials';
import { go } from '../router';
import type { Recipe, SimResult, SimSample } from '../types';

const DURATIONS = [
  { label: '1 小时', sec: 3600 },
  { label: '2 小时', sec: 7200 },
  { label: '4 小时', sec: 14400 },
];

export function simPage(root: HTMLElement, recipeId?: string): void {
  clear(root);
  if (!state.recipes.length) {
    root.append(h('div', { class: 'empty-state' }, '还没有配方,请先到配方库创建'));
    return;
  }
  const current = state.recipes.find((r) => r.id === recipeId) ?? state.recipes[0];
  let duration = 14400;
  let result: SimResult | null = null;
  let scene: CandleScene | null = null;

  const recipeSel = h('select', { class: 'input' },
    ...state.recipes.map((r) => {
      const o = h('option', { value: r.id }, r.name) as HTMLOptionElement;
      if (r.id === current.id) o.selected = true;
      return o;
    })) as HTMLSelectElement;

  const durationBtns = DURATIONS.map((d) => h('button', {
    class: `btn btn-sm ${d.sec === duration ? 'btn-primary' : ''}`,
    onclick: () => {
      duration = d.sec;
      durationBtns.forEach((b) => b.classList.remove('btn-primary'));
      durationBtns[DURATIONS.indexOf(d)].classList.add('btn-primary');
      if (result) runAndRender(false);
    },
  }, d.label));

  const runBtn = h('button', { class: 'btn btn-primary btn-run' }, '▶ 开始燃烧推演');
  const perfHint = h('span', { class: 'perf-hint' }, '');

  const canvas = h('canvas', { class: 'scene-canvas' }) as HTMLCanvasElement;
  const chartCanvas = h('canvas', { class: 'chart-canvas' }) as HTMLCanvasElement;
  const depthCanvas = h('canvas', { class: 'chart-canvas short' }) as HTMLCanvasElement;

  const playBtn = h('button', { class: 'btn btn-sm', disabled: true }, '播放');
  const scrub = h('input', { class: 'slider scrub', type: 'range', min: 0, max: 1000, value: 0, disabled: true }) as HTMLInputElement;
  const timeLabel = h('b', { class: 'time-label' }, '0′');

  const metricBox = h('div', { class: 'metric-grid' });
  const summaryBox = h('div', { class: 'summary-box' }, h('div', { class: 'hint' }, '选择配方后点击「开始燃烧推演」,4 小时燃烧将在数秒内完成求解。'));

  root.append(
    h('div', { class: 'page-head' },
      h('div', null, h('h2', null, '燃烧仿真'), h('p', { class: 'page-desc' }, '二维轴对称有限差分传热:焓法熔化、杯壁热损、移动边界与液态蜡流动。')),
    ),
    h('div', { class: 'toolbar' },
      h('label', { class: 'toolbar-item' }, h('span', null, '配方'), recipeSel),
      h('div', { class: 'toolbar-item' }, h('span', null, '推演时长'), h('div', { class: 'btn-row' }, ...durationBtns)),
      runBtn,
      h('button', { class: 'btn', onclick: () => go('diagnosis', recipeSel.value) }, '查看诊断 →'),
      perfHint,
    ),
    h('div', { class: 'sim-layout' },
      h('div', { class: 'panel scene-panel' },
        h('div', { class: 'panel-head' }, h('b', null, '燃烧场景(WebGPU 实时渲染)'), h('span', { id: 'render-mode' }, '')),
        h('div', { class: 'canvas-wrap' }, canvas),
        h('div', { class: 'playback' },
          playBtn, scrub, timeLabel,
        ),
      ),
      h('div', { class: 'panel side-panel' },
        h('div', { class: 'panel-head' }, h('b', null, '实时指标')),
        metricBox,
        summaryBox,
      ),
    ),
    h('div', { class: 'panel' },
      h('div', { class: 'panel-head' }, h('b', null, '熔池直径随时间变化'), h('span', { class: 'hint' }, '虚线 = 熔池到达杯壁的时刻')),
      h('div', { class: 'chart-wrap' }, chartCanvas),
    ),
    h('div', { class: 'panel' },
      h('div', { class: 'panel-head' }, h('b', null, '中心熔池深度 / 累计耗蜡')),
      h('div', { class: 'chart-wrap short' }, depthCanvas),
    ),
  );

  recipeSel.addEventListener('change', () => {
    go('sim', recipeSel.value);
  });

  runBtn.addEventListener('click', () => runAndRender(true));
  playBtn.addEventListener('click', () => {
    if (!scene) return;
    scene.playing = !scene.playing;
    playBtn.textContent = scene.playing ? '暂停' : '播放';
  });
  scrub.addEventListener('input', () => {
    if (!scene || !result) return;
    scene.playing = false;
    playBtn.textContent = '播放';
    scene.setProgress(+scrub.value / 1000);
    updateFrame(readSampleAt(+scrub.value / 1000));
  });

  async function runAndRender(announce: boolean): Promise<void> {
    const recipe = state.recipes.find((r) => r.id === recipeSel.value)!;
    runBtn.disabled = true;
    runBtn.textContent = '求解中…';
    perfHint.textContent = '';
    // 让 UI 先刷新
    await new Promise((r) => setTimeout(r, 30));
    const t0 = performance.now();
    result = runRecipe(recipe, duration, false);
    const wall = performance.now() - t0;
    runBtn.disabled = false;
    runBtn.textContent = '↻ 重新推演';
    if (!result) return toast('配方引用的容器/蜡/芯缺失', 'err');
    perfHint.textContent = `${fmtTime(duration)} 燃烧求解耗时 ${(result.elapsedMs / 1000).toFixed(2)} s(本帧等待 ${wall.toFixed(0)} ms)`;
    if (result.elapsedMs > 10000) toast('推演超过 10 秒目标,请检查网格设置', 'warn');
    else if (announce) toast(`推演完成,耗时 ${(result.elapsedMs / 1000).toFixed(2)} 秒`);

    const vessel = findVessel(recipe.vesselId)!;
    const wax = findWax(recipe.waxId)!;
    const wick = findWick(recipe.wickId)!;

    if (!scene) {
      scene = new CandleScene(canvas);
      const mode = await scene.attach(true);
      const badge = root.querySelector('#render-mode') as HTMLElement;
      badge.textContent = mode === 'webgpu' ? 'WebGPU · WGSL SDF' : 'Canvas2D 兼容模式';
      scene.onFrame = (s) => {
        if (!result) return;
        const p = s.t / result.durationSec;
        scrub.value = String(Math.round(p * 1000));
        timeLabel.textContent = fmtTime(s.t);
        updateFrame(s);
      };
    }
    scene.setData(result, vessel, wax);
    scene.setProgress(0);
    scene.playing = false;
    playBtn.disabled = false;
    scrub.disabled = false;
    scrub.value = '0';
    timeLabel.textContent = '0′';
    playBtn.textContent = '播放';

    renderSummary(recipe, result, vessel, wax, wick);
    renderCharts(result, vessel);
    updateFrame(result.samples[0]);
  }

  function readSampleAt(p: number): SimSample {
    const samples = result!.samples;
    const pos = p * (samples.length - 1);
    return samples[Math.min(samples.length - 1, Math.round(pos))];
  }

  function updateFrame(s: SimSample): void {
    if (!result) return;
    const vessel = findVessel(state.recipes.find((r) => r.id === recipeSel.value)!.vesselId)!;
    metricBox.replaceChildren(
      metric('熔池直径', `${s.poolDiameter.toFixed(1)}`, 'mm', s.poolDiameter / vessel.diameter),
      metric('中心熔深', `${s.poolDepth.toFixed(1)}`, 'mm', Math.min(1, s.poolDepth / 12)),
      metric('火焰高度', `${s.flameHeight.toFixed(1)}`, 'mm', s.flameHeight / 32),
      metric('发热功率', `${s.power.toFixed(1)}`, 'W', s.power / 80),
      metric('冒烟指数', s.smoke.toFixed(2), '', s.smoke, s.smoke > 0.55 ? 'bad' : s.smoke > 0.3 ? 'warn' : 'ok'),
      metric('累计耗蜡', `${s.consumedG.toFixed(1)}`, 'g', Math.min(1, s.consumedG / 25)),
    );
  }

  function renderCharts(r: SimResult, vessel: { diameter: number }): void {
    const s = r.samples;
    lineChart(chartCanvas, [
      { label: '熔池直径', color: '#ff9d5c', unit: 'mm', points: s.map((x) => ({ x: x.t, y: x.poolDiameter })) },
      { label: '杯内径参考', color: 'rgba(160,200,255,0.55)', unit: 'mm', points: [{ x: 0, y: vessel.diameter }, { x: r.durationSec, y: vessel.diameter }] },
    ], { markX: r.wallReachTime, markLabel: `到壁 ${r.wallReachTime ? fmtTime(r.wallReachTime) : '—'}` });

    lineChart(depthCanvas, [
      { label: '中心熔深', color: '#7ad0ff', unit: 'mm', points: s.map((x) => ({ x: x.t, y: x.poolDepth })) },
      { label: '累计耗蜡', color: '#c792ea', unit: 'g', points: s.map((x) => ({ x: x.t, y: x.consumedG })) },
    ]);
  }

  function renderSummary(recipe: Recipe, r: SimResult, vessel: { diameter: number; material: keyof typeof VESSEL_MAT; shape: keyof typeof SHAPE_LABEL }, wax: { name: string }, wick: { name: string }): void {
    const d = r.diagnosis;
    const wall = d.wallReachTime === null
      ? h('span', { class: 'val-bad' }, '4h 内未到壁')
      : h('span', { class: d.wallReachTime > 2.5 * 3600 ? 'val-warn' : 'val-ok' }, fmtTime(d.wallReachTime));
    summaryBox.replaceChildren(
      h('div', { class: 'sum-title' }, '配方构成'),
      h('div', { class: 'kv' },
        h('div', { class: 'kv-row' }, h('span', { class: 'kv-k' }, '容器'), h('span', { class: 'kv-v' }, `${SHAPE_LABEL[vessel.shape]} · ${VESSEL_MAT[vessel.material].label} · ${vessel.diameter}mm`)),
        h('div', { class: 'kv-row' }, h('span', { class: 'kv-k' }, '蜡方'), h('span', { class: 'kv-v' }, `${wax.name}(${waxCompositionLabel(findWax(recipe.waxId)!)})`)),
        h('div', { class: 'kv-row' }, h('span', { class: 'kv-k' }, '烛芯'), h('span', { class: 'kv-v' }, wick.name)),
      ),
      h('div', { class: 'sum-title' }, '关键结论'),
      h('div', { class: 'kv' },
        h('div', { class: 'kv-row' }, h('span', { class: 'kv-k' }, '熔池到壁'), wall),
        h('div', { class: 'kv-row' }, h('span', { class: 'kv-k' }, '末径占比'), h('span', { class: 'kv-v' }, `${(d.finalFillRatio * 100).toFixed(0)}%`)),
        h('div', { class: 'kv-row' }, h('span', { class: 'kv-k' }, '最终熔深'), h('span', { class: 'kv-v' }, `${d.finalDepth.toFixed(1)} mm`)),
        h('div', { class: 'kv-row' }, h('span', { class: 'kv-k' }, '峰值冒烟'), h('span', { class: 'kv-v' }, d.peakSmoke.toFixed(2))),
      ),
      h('button', { class: 'btn btn-sm btn-primary', style: 'margin-top:8px', onclick: () => go('diagnosis', recipe.id) }, '打开完整诊断报告'),
    );
  }
}

function metric(label: string, value: string, unit: string, fill: number, level: 'ok' | 'warn' | 'bad' = 'ok'): HTMLElement {
  return h('div', { class: `metric metric-${level}` },
    h('div', { class: 'metric-label' }, label),
    h('div', { class: 'metric-value' }, value, h('span', { class: 'metric-unit' }, unit ? ` ${unit}` : '')),
    h('div', { class: 'metric-bar' }, h('span', { style: `width:${Math.max(2, Math.min(100, fill * 100))}%` })),
  );
}
