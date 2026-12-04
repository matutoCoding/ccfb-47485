import './styles.css';
import { loadState, state } from './state';
import { buildNav, parseHash } from './router';
import { vesselsPage } from './ui/page-vessels';
import { waxesPage } from './ui/page-waxes';
import { wicksPage } from './ui/page-wicks';
import { simPage } from './ui/page-sim';
import { diagnosisPage } from './ui/page-diagnosis';
import { libraryPage } from './ui/page-library';
import { GpuRenderer } from './render/gpu';
import { runRecipe } from './sim-service';

async function boot(): Promise<void> {
  await loadState();
  const navHost = document.querySelector('#nav') as HTMLElement;
  const view = document.querySelector('#view') as HTMLElement;
  const badge = document.querySelector('#gpu-badge') as HTMLElement;

  GpuRenderer.isSupported()
    .then((ok) => {
      badge.textContent = ok ? '⚡ WebGPU 已就绪 · GPU 火焰渲染' : '⚠ 当前浏览器无 WebGPU · 已切换 Canvas2D';
      badge.classList.toggle('bad', !ok);
    })
    .catch(() => {
      badge.textContent = '⚠ WebGPU 检测失败 · Canvas2D 模式';
      badge.classList.add('bad');
    });

  const render = () => {
    const route = parseHash();
    navHost.replaceChildren(buildNav(route.page, render));
    view.scrollTop = 0;
    switch (route.page) {
      case 'vessels': vesselsPage(view); break;
      case 'waxes': waxesPage(view); break;
      case 'wicks': wicksPage(view); break;
      case 'sim': simPage(view, route.recipeId); break;
      case 'diagnosis': diagnosisPage(view, route.recipeId); break;
      case 'library': libraryPage(view); break;
    }
  };

  window.addEventListener('hashchange', render);
  render();

  // 预热:后台静默推演标杆配方,让首次进入仿真页即时出结果
  setTimeout(() => {
    const first = state.recipes[0];
    if (first) runRecipe(first, 14400, true);
  }, 400);
}

boot().catch((err) => {
  const view = document.querySelector('#view');
  if (view) view.innerHTML = `<div class="empty-state">启动失败:${String(err)}</div>`;
  console.error(err);
});
