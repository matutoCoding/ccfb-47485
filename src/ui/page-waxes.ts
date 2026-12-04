// 蜡配方管理页:大豆/椰子/蜂蜡混配
import { h, clear, toast, uid } from './dom';
import { state, saveEntity, removeEntity, usageOf } from '../state';
import { WAX_LABEL, WAX_PROPS, blendWax } from '../sim/materials';
import type { WaxBlend, WaxKind } from '../types';

const KINDS: WaxKind[] = ['soy', 'coconut', 'bees'];

export function waxesPage(root: HTMLElement): void {
  clear(root);
  root.append(
    h('div', { class: 'page-head' },
      h('div', null,
        h('h2', null, '蜡配方管理'),
        h('p', { class: 'page-desc' }, '三种蜡按质量分数混配,滑块自动归一化;混合后的熔点、导热、粘度实时计算。'),
      ),
      h('button', { class: 'btn btn-primary', onclick: () => openEditor(null) }, '＋ 新建蜡方'),
    ),
    h('div', { class: 'card-grid' }, ...state.waxes.map((w) => waxCard(w))),
  );
}

function waxCard(w: WaxBlend): HTMLElement {
  const bp = blendWax(w);
  const used = usageOf('waxId', w.id);
  return h('div', { class: 'card entity-card' },
    h('div', { class: 'wax-swath', style: `background:${waxSwatch(w)}` }),
    h('div', { class: 'card-body' },
      h('div', { class: 'card-title' }, w.name),
      h('div', { class: 'kv' },
        ...KINDS.filter((k) => w.ratio[k] > 0).map((k) =>
          kv(WAX_LABEL[k], `${(w.ratio[k] * 100).toFixed(0)}%`)),
        kv('香精负载', `${(w.fragranceLoad * 100).toFixed(1)}%`),
        kv('混合熔点', `${(bp.meltK - 273.15).toFixed(1)} ℃`),
        kv('液态粘度', `${bp.viscosity.toFixed(1)} mm²/s`),
        kv('固态导热', `${bp.kSolid.toFixed(3)} W/m·K`),
        w.note ? kv('备注', w.note) : null,
      ),
      h('div', { class: 'ratio-bar' },
        ...KINDS.map((k) =>
          h('span', {
            class: `ratio-seg seg-${k}`,
            style: `flex:${w.ratio[k]}`,
            title: `${WAX_LABEL[k]} ${(w.ratio[k] * 100).toFixed(0)}%`,
          })),
      ),
      h('div', { class: 'card-actions' },
        h('button', { class: 'btn btn-sm', onclick: () => openEditor(w) }, '编辑'),
        h('button', {
          class: 'btn btn-sm btn-danger',
          onclick: async () => {
            if (used.length) return toast(`被 ${used.length} 个配方引用,无法删除`, 'warn');
            if (!confirm(`确认删除蜡方「${w.name}」?`)) return;
            await removeEntity('waxes', w.id);
            state.waxes = state.waxes.filter((x) => x.id !== w.id);
            waxesPage(document.querySelector('#view') as HTMLElement);
            toast('已删除');
          },
        }, '删除'),
      ),
      used.length ? h('div', { class: 'hint warn' }, `被 ${used.length} 个配方引用`) : null,
    ),
  );
}

function openEditor(editing: WaxBlend | null): void {
  const d: WaxBlend = editing
    ? structuredClone(editing)
    : { id: uid('w'), name: '', ratio: { soy: 0.7, coconut: 0.3, bees: 0 }, fragranceLoad: 0.06 };

  const nameInput = h('input', { class: 'input', value: d.name, placeholder: '如:椰豆软蜡 70/30' }) as HTMLInputElement;
  const sliders = KINDS.map((k) => h('input', {
    class: 'slider', type: 'range', min: 0, max: 100, step: 1,
    value: Math.round(d.ratio[k] * 100),
  }) as HTMLInputElement);
  const pctLabels = KINDS.map((k) => h('b', null, `${(d.ratio[k] * 100).toFixed(0)}%`));
  const frag = h('input', {
    class: 'slider', type: 'range', min: 0, max: 15, step: 0.5,
    value: d.fragranceLoad * 100,
  }) as HTMLInputElement;
  const fragLabel = h('b', null, `${(d.fragranceLoad * 100).toFixed(1)}%`);
  const liveProps = h('div', { class: 'live-props' });
  const note = h('input', { class: 'input', value: d.note ?? '', placeholder: '可选' }) as HTMLInputElement;

  const refresh = () => {
    const raw = sliders.map((s) => +s.value);
    const sum = raw.reduce((a, b) => a + b, 0) || 1;
    KINDS.forEach((k, i) => {
      d.ratio[k] = raw[i] / sum;
      pctLabels[i].textContent = `${(d.ratio[k] * 100).toFixed(0)}%`;
    });
    d.fragranceLoad = +frag.value / 100;
    fragLabel.textContent = `${(d.fragranceLoad * 100).toFixed(1)}%`;
    const bp = blendWax(d);
    liveProps.replaceChildren(
      liveRow('混合熔点', `${(bp.meltK - 273.15).toFixed(1)} ℃`, bp.meltK - 273.15 < 35 ? '偏低,易挂壁' : bp.meltK - 273.15 > 58 ? '偏高,熔池偏慢' : '适中'),
      liveRow('液态粘度', `${bp.viscosity.toFixed(1)} mm²/s`, bp.viscosity < 35 ? '低粘度,流动性强' : bp.viscosity > 65 ? '高粘度,成型稳' : '中等'),
      liveRow('固态导热', `${bp.kSolid.toFixed(3)} W/m·K`),
      liveRow('体积潜热', `${(bp.volLatent / 1e6).toFixed(2)} MJ/m³`),
    );
  };
  sliders.forEach((s) => s.addEventListener('input', refresh));
  frag.addEventListener('input', refresh);
  refresh();

  const modal = h('div', { class: 'modal-mask' },
    h('div', { class: 'modal modal-wide' },
      h('h3', null, editing ? '编辑蜡方' : '新建蜡方'),
      field('名称', nameInput),
      ...KINDS.map((k, i) => h('label', { class: 'field field-row' },
        h('span', null, WAX_LABEL[k]),
        sliders[i],
        pctLabels[i],
      )),
      h('div', { class: 'hint' }, '组分按质量分数自动归一化,无需手动凑 100%'),
      h('label', { class: 'field field-row' }, h('span', null, '香精负载'), frag, fragLabel),
      h('div', { class: 'props-box' }, liveProps),
      field('备注', note),
      h('div', { class: 'modal-actions' },
        h('button', { class: 'btn', onclick: () => modal.remove() }, '取消'),
        h('button', {
          class: 'btn btn-primary',
          onclick: async () => {
            if (!nameInput.value.trim()) return toast('请填写名称', 'warn');
            d.name = nameInput.value.trim();
            d.note = note.value.trim() || undefined;
            await saveEntity('waxes', d);
            if (editing) state.waxes = state.waxes.map((x) => (x.id === d.id ? d : x));
            else state.waxes.push(d);
            modal.remove();
            waxesPage(document.querySelector('#view') as HTMLElement);
            toast(editing ? '已更新' : '已创建');
          },
        }, '保存'),
      ),
    ),
  );
  document.body.append(modal);
}

function liveRow(k: string, v: string, tag?: string): HTMLElement {
  return h('div', { class: 'live-row' },
    h('span', { class: 'kv-k' }, k),
    h('span', { class: 'kv-v' }, v),
    tag ? h('span', { class: 'tag' }, tag) : null,
  );
}

function field(label: string, control: HTMLElement): HTMLElement {
  return h('label', { class: 'field' }, h('span', null, label), control);
}
function kv(k: string, v: string): HTMLElement {
  return h('div', { class: 'kv-row' }, h('span', { class: 'kv-k' }, k), h('span', { class: 'kv-v' }, v));
}
function waxSwatch(w: WaxBlend): string {
  const c: Record<WaxKind, string> = { soy: '#ecd9ac', coconut: '#f6f2e6', bees: '#f2c45a' };
  const parts = KINDS.map((k) => `${c[k]} ${w.ratio[k] * 100}%`).join(',');
  return `linear-gradient(110deg, ${parts})`;
}
