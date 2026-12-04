// Node 冒烟测试:验证引擎性能(4h < 10s)与 12 款配方趋势合理性
// 运行:npm run smoke
import { runSimulation } from '../src/sim/engine';
import { SEED_RECIPES, SEED_VESSELS, SEED_WAXES, SEED_WICKS } from '../src/seed';
import type { Recipe, Vessel, WaxBlend, Wick } from '../src/types';

const vessels = new Map(SEED_VESSELS.map((v) => [v.id, v]));
const waxes = new Map(SEED_WAXES.map((v) => [v.id, v]));
const wicks = new Map(SEED_WICKS.map((v) => [v.id, v]));

const DURATION = 4 * 3600;
let failures = 0;
const rows: string[] = [];

console.log(`\n烛语实验室 · 引擎冒烟测试 — ${DURATION / 3600}h 燃烧推演\n`);
console.log('配方'.padEnd(34), '到壁(min)'.padStart(10), '末径%'.padStart(8), '熔深mm'.padStart(8), '冒烟'.padStart(7), '淹芯m'.padStart(7), '评分'.padStart(5), '耗时s'.padStart(8));

for (const recipe of SEED_RECIPES) {
  const vessel = vessels.get(recipe.vesselId)!;
  const wax = waxes.get(recipe.waxId)!;
  const wick = wicks.get(recipe.wickId)!;
  const r = runSimulation({ vessel, wax, wick }, DURATION);
  const d = r.diagnosis;
  const wall = d.wallReachTime === null ? '∞' : String(Math.round(d.wallReachTime / 60));
  console.log(
    recipe.name.padEnd(32),
    wall.padStart(8),
    `${(d.finalFillRatio * 100).toFixed(0)}`.padStart(8),
    d.finalDepth.toFixed(1).padStart(8),
    d.peakSmoke.toFixed(2).padStart(7),
    String(Math.round(d.drownSeconds / 60)).padStart(7),
    String(d.score).padStart(5),
    (r.elapsedMs / 1000).toFixed(2).padStart(8),
  );
  rows.push(recipe.id);

  // 硬性校验
  if (r.elapsedMs > 10000) {
    failures++;
    console.error(`  ✗ ${recipe.name} 推演耗时 ${(r.elapsedMs / 1000).toFixed(2)}s 超过 10s 目标`);
  }
  if (!Number.isFinite(d.finalDepth) || d.finalDepth < 0) {
    failures++;
    console.error(`  ✗ ${recipe.name} 熔深数据异常`);
  }
  if (d.finalFillRatio > 1.05) {
    failures++;
    console.error(`  ✗ ${recipe.name} 末径占比超过杯内径`);
  }
  // 单调性:熔池直径与熔深应整体非递减
  const pd = r.samples.map((s) => s.poolDiameter);
  const dp = r.samples.map((s) => s.poolDepth);
  for (let i = 1; i < pd.length; i++) {
    if (pd[i] < pd[i - 1] - 0.5 || dp[i] < dp[i - 1] - 0.5) {
      failures++;
      console.error(`  ✗ ${recipe.name} 熔池曲线在 t=${r.samples[i].t}s 出现倒退`);
      break;
    }
  }
}

// 趋势校验:刻意制造的工况应被诊断捕获
type Diag = { score: number; wall: number | null; smoke: number; baselineSmoke: number };
const expect: Record<string, (x: Diag) => boolean> = {
  'r-02': (x) => x.wall === null,                                  // 细芯大杯+硬蜡 → 隧道
  'r-12': (x) => x.wall === null,                                  // 极端组合 → 隧道
  'r-03': (x) => x.smoke > 0.3 && x.smoke > x.baselineSmoke * 3,   // 粗芯小杯+高香精 → 冒烟显著
};
const baseline = runSimulation({
  vessel: vessels.get('v-tumbler-70')!, wax: waxes.get('w-soy100')!, wick: wicks.get('k-cd10')!,
}, DURATION);
console.log('\n趋势预期校验:');
for (const [id, check] of Object.entries(expect)) {
  const recipe = SEED_RECIPES.find((x) => x.id === id)!;
  const r = runSimulation({
    vessel: vessels.get(recipe.vesselId)! as Vessel,
    wax: waxes.get(recipe.waxId)! as WaxBlend,
    wick: wicks.get(recipe.wickId)! as Wick,
  }, DURATION);
  const pass = check({
    score: r.diagnosis.score,
    wall: r.diagnosis.wallReachTime,
    smoke: r.diagnosis.peakSmoke,
    baselineSmoke: baseline.diagnosis.peakSmoke,
  });
  console.log(`  ${pass ? '✓' : '✗'} ${recipe.name}: 评分=${r.diagnosis.score} 冒烟=${r.diagnosis.peakSmoke.toFixed(2)} 到壁=${r.diagnosis.wallReachTime ?? '未到达'}`);
  if (!pass) failures++;
}

// 网格规模信息
const info = runSimulation({
  vessel: vessels.get('v-straight-80')!, wax: waxes.get('w-soy100')!, wick: wicks.get('k-cd10')!,
}, DURATION);
console.log(`\n网格: ${info.gridNr} × ${info.gridNz} = ${info.gridNr * info.gridNz} 格,采样点 ${info.samples.length} 个`);

console.log(failures === 0 ? '\n✅ 全部校验通过\n' : `\n❌ ${failures} 项校验失败\n`);
process.exit(failures === 0 ? 0 : 1);
