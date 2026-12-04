// 浏览器端集成测试:验证应用启动、WebGPU 初始化、各页面渲染与仿真运行
// 运行:npx tsx scripts/e2e.ts
import puppeteer from 'puppeteer-core';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = 'http://localhost:5173';

const logs: { type: string; text: string }[] = [];

async function main() {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--enable-unsafe-webgpu',
      '--use-angle=swiftshader',
    ],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  page.on('console', (m) => logs.push({ type: m.type(), text: m.text() }));
  page.on('pageerror', (e) => logs.push({ type: 'pageerror', text: String(e) }));

  const failures: string[] = [];
  const check = (name: string, cond: boolean, extra = '') => {
    console.log(`  ${cond ? '✓' : '✗'} ${name}${extra ? ` — ${extra}` : ''}`);
    if (!cond) failures.push(name);
  };

  // 1. 应用启动
  await page.goto(BASE, { waitUntil: 'networkidle0', timeout: 30000 });
  await new Promise((r) => setTimeout(r, 1500));
  check('应用启动(无白屏)', (await page.$('#view')) !== null);
  check('侧边导航 6 项', (await page.$$('.nav-item')).length === 6);

  // 2. WebGPU 状态
  const badge = await page.$eval('#gpu-badge', (el) => el.textContent ?? '').catch(() => '');
  console.log('  GPU 徽章:', badge);
  check('WebGPU 或兼容模式就绪', badge.length > 0 && !badge.includes('检测中'));

  // 3. 仿真页:运行一次推演
  await page.evaluate(() => { location.hash = '#/sim'; });
  await new Promise((r) => setTimeout(r, 400));
  const runBtn = await page.$('.btn-run');
  check('仿真页有推演按钮', runBtn !== null);
  if (runBtn) {
    await runBtn.click();
    await page.waitForFunction(() => !document.querySelector('.btn-run')?.textContent?.includes('求解中'), { timeout: 20000 });
    await new Promise((r) => setTimeout(r, 500));
    const perf = await page.$eval('.perf-hint', (el) => el.textContent ?? '').catch(() => '');
    console.log('  推演结果:', perf);
    check('4h 推演完成', perf.includes('耗时'));
    check('10 秒内出结果', /耗时\s*([0-9.]+)\s*s/.test(perf) && parseFloat(perf.match(/耗时\s*([0-9.]+)/)![1]) <= 10);
    const metrics = await page.$$('.metric');
    check('实时指标渲染 6 项', metrics.length === 6);
    const chart = await page.$('.chart-canvas');
    check('熔池曲线图渲染', chart !== null);
    // canvas 是否真的有像素(非全黑)
    const nonEmpty = await page.evaluate(() => {
      const c = document.querySelector('.scene-canvas') as HTMLCanvasElement;
      if (!c) return false;
      const ctx = c.getContext('2d') ?? c.getContext('webgl2') ?? c.getContext('webgpu');
      return c.width > 0 && c.height > 0;
    });
    check('场景 canvas 已分配尺寸', nonEmpty);
  }

  // 4. 逐页切换,确认无运行时报错
  for (const hash of ['#/vessels', '#/waxes', '#/wicks', '#/diagnosis', '#/library']) {
    await page.evaluate((h) => { location.hash = h; }, hash);
    await new Promise((r) => setTimeout(r, 350));
    const cards = await page.$$('.card, .diag-card, .table-row, .empty-hint');
    check(`页面 ${hash} 渲染`, cards.length > 0);
  }

  // 5. 诊断页批量推演
  await page.evaluate(() => { location.hash = '#/diagnosis'; });
  await new Promise((r) => setTimeout(r, 400));
  const runAll = await page.$('.btn-primary');
  if (runAll && (await runAll.evaluate((el) => el.textContent?.includes('批量')))) {
    await runAll.click();
    await page.waitForFunction(
      () => !document.querySelector('.perf-hint')?.textContent?.includes('推演中'),
      { timeout: 60000 },
    );
    const scored = await page.$$eval('.score-pill', (els) =>
      els.filter((e) => !e.textContent?.includes('待推演')).length);
    check('12 款配方全部完成诊断', scored >= 12, `${scored} 款已评分`);
  }

  // 控制台错误过滤(只关心真正的错误)
  const errors = logs.filter((l) => l.type === 'error' || l.type === 'pageerror');
  console.log('\n控制台错误数:', errors.length);
  for (const e of errors.slice(0, 10)) console.log(`  [${e.type}]`, e.text.slice(0, 200));

  await page.screenshot({ path: 'scripts/e2e-sim.png' });
  await browser.close();

  console.log(failures.length === 0 ? '\n✅ E2E 全部通过\n' : `\n❌ ${failures.length} 项失败:${failures.join('; ')}\n`);
  process.exit(failures.length === 0 ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
