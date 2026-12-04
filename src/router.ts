// 哈希路由
export type Route =
  | { page: 'vessels' }
  | { page: 'waxes' }
  | { page: 'wicks' }
  | { page: 'sim'; recipeId?: string }
  | { page: 'diagnosis'; recipeId?: string }
  | { page: 'library' };

const NAV: { hash: string; label: string; icon: string; desc: string }[] = [
  { hash: '#/vessels', label: '容器', icon: '🥃', desc: 'vessels' },
  { hash: '#/waxes', label: '蜡配方', icon: '🫙', desc: 'waxes' },
  { hash: '#/wicks', label: '烛芯', icon: '🧵', desc: 'wicks' },
  { hash: '#/sim', label: '燃烧仿真', icon: '🔥', desc: 'sim' },
  { hash: '#/diagnosis', label: '问题诊断', icon: '🩺', desc: 'diagnosis' },
  { hash: '#/library', label: '配方库', icon: '📚', desc: 'library' },
];

export function parseHash(): Route {
  const raw = location.hash || '#/sim';
  const [path, query] = raw.slice(2).split('?');
  const parts = path.split('/').filter(Boolean);
  const page = parts[0] || 'sim';
  const id = new URLSearchParams(query || '').get('recipe') ?? parts[1];
  if (page === 'vessels' || page === 'waxes' || page === 'wicks' || page === 'library') {
    return { page } as Route;
  }
  if (page === 'diagnosis') return { page: 'diagnosis', recipeId: id ?? undefined };
  return { page: 'sim', recipeId: id ?? undefined };
}

export function buildNav(active: string, onNav: () => void): HTMLElement {
  const nav = document.createElement('nav');
  nav.className = 'nav-list';
  for (const item of NAV) {
    const btn = document.createElement('button');
    btn.className = `nav-item${active === item.desc ? ' active' : ''}`;
    btn.innerHTML = `<span class="nav-icon">${item.icon}</span><span>${item.label}</span>`;
    btn.addEventListener('click', () => {
      location.hash = item.hash;
      onNav();
    });
    nav.append(btn);
  }
  return nav;
}

export function go(page: string, recipeId?: string): void {
  location.hash = recipeId ? `#/${page}?recipe=${recipeId}` : `#/${page}`;
}
