// 容器管理页
import { h, clear, toast, uid } from './dom';
import { state, saveEntity, removeEntity, usageOf } from '../state';
import { SHAPE_LABEL, VESSEL_MAT } from '../sim/materials';
import type { CupShape, Vessel, VesselMaterial } from '../types';

export function vesselsPage(root: HTMLElement): void {
  clear(root);
  root.append(
    h('div', { class: 'page-head' },
      h('div', null,
        h('h2', null, '容器管理'),
        h('p', { class: 'page-desc' }, '按杯型、直径、材质建立烛杯;杯壁热阻与透光率会直接参与燃烧传热计算。'),
      ),
      h('button', { class: 'btn btn-primary', onclick: () => openEditor(null) }, '＋ 新建容器'),
    ),
    h('div', { class: 'card-grid', id: 'vessel-grid' }),
  );
  renderGrid();

  function renderGrid(): void {
    const grid = root.querySelector('#vessel-grid') as HTMLElement;
    clear(grid);
    for (const v of state.vessels) {
      const used = usageOf('vesselId', v.id);
      grid.append(
        h('div', { class: 'card entity-card' },
          h('div', { class: 'cup-mini' }, cupMiniSvg(v)),
          h('div', { class: 'card-body' },
            h('div', { class: 'card-title' }, v.name),
            h('div', { class: 'kv' },
              kv('杯型', SHAPE_LABEL[v.shape]),
              kv('内径', `${v.diameter} mm`),
              kv('材质', VESSEL_MAT[v.material].label),
              kv('壁厚', `${v.wallThickness} mm`),
              kv('杯高/注蜡', `${v.height} / ${v.fillHeight} mm`),
              v.note ? kv('备注', v.note) : null,
            ),
            h('div', { class: 'card-actions' },
              h('button', { class: 'btn btn-sm', onclick: () => openEditor(v) }, '编辑'),
              h('button', {
                class: 'btn btn-sm btn-danger',
                onclick: () => doDelete(v),
              }, used.length ? `删除(${used.length} 配方引用)` : '删除'),
            ),
            used.length
              ? h('div', { class: 'hint warn' }, `被 ${used.length} 个配方引用,删除前需先解除`)
              : null,
          ),
        ),
      );
    }
    if (!state.vessels.length) grid.append(emptyHint('还没有容器,点击右上角新建'));
  }

  async function doDelete(v: Vessel): Promise<void> {
    const used = usageOf('vesselId', v.id);
    if (used.length) {
      toast(`该容器被 ${used.length} 个配方引用,无法删除`, 'warn');
      return;
    }
    if (!confirm(`确认删除容器「${v.name}」?`)) return;
    await removeEntity('vessels', v.id);
    state.vessels = state.vessels.filter((x) => x.id !== v.id);
    renderGrid();
    toast('容器已删除');
  }

  function openEditor(editing: Vessel | null): void {
    const d = editing ?? {
      id: uid('v'), name: '', shape: 'straight' as CupShape, diameter: 70,
      material: 'glass' as VesselMaterial, wallThickness: 3, height: 85, fillHeight: 70,
    };
    const nameInput = h('input', { class: 'input', value: d.name, placeholder: '如:直筒试香杯 65' }) as HTMLInputElement;
    const shapeSel = select(['straight', 'tumbler', 'jar'], d.shape, (x) => SHAPE_LABEL[x]);
    const matSel = select(['glass', 'ceramic', 'metal'], d.material, (x) => VESSEL_MAT[x].label);
    const dia = numberInput(d.diameter, 30, 150, 1);
    const wall = numberInput(d.wallThickness, 0.3, 12, 0.1);
    const height = numberInput(d.height, 30, 200, 1);
    const fill = numberInput(d.fillHeight, 10, 200, 1);
    const note = h('input', { class: 'input', value: d.note ?? '', placeholder: '可选' }) as HTMLInputElement;

    const modal = h('div', { class: 'modal-mask' },
      h('div', { class: 'modal' },
        h('h3', null, editing ? '编辑容器' : '新建容器'),
        field('名称', nameInput),
        field('杯型', shapeSel),
        field('材质', matSel),
        field('上口内径 (mm)', dia),
        field('杯壁厚度 (mm)', wall),
        field('杯高 (mm)', height),
        field('初始注蜡高度 (mm)', fill),
        field('备注', note),
        h('div', { class: 'modal-actions' },
          h('button', { class: 'btn', onclick: () => modal.remove() }, '取消'),
          h('button', {
            class: 'btn btn-primary',
            onclick: async () => {
              if (!nameInput.value.trim()) return toast('请填写名称', 'warn');
              if (+fill.value >= +height.value) return toast('注蜡高度必须小于杯高', 'warn');
              const item: Vessel = {
                ...d,
                name: nameInput.value.trim(),
                shape: shapeSel.value as CupShape,
                material: matSel.value as VesselMaterial,
                diameter: +dia.value,
                wallThickness: +wall.value,
                height: +height.value,
                fillHeight: +fill.value,
                note: note.value.trim() || undefined,
              };
              await saveEntity('vessels', item);
              if (editing) state.vessels = state.vessels.map((x) => (x.id === item.id ? item : x));
              else state.vessels.push(item);
              modal.remove();
              renderGrid();
              toast(editing ? '已更新' : '已创建');
            },
          }, '保存'),
        ),
      ),
    );
    document.body.append(modal);
  }
}

function field(label: string, control: HTMLElement): HTMLElement {
  return h('label', { class: 'field' }, h('span', null, label), control);
}

function numberInput(value: number, min: number, max: number, step: number): HTMLInputElement {
  return h('input', { class: 'input', type: 'number', value, min, max, step }) as HTMLInputElement;
}

function select<T extends string>(opts: T[], value: T, label: (x: T) => string): HTMLSelectElement {
  const s = h('select', { class: 'input' }) as HTMLSelectElement;
  for (const o of opts) {
    const opt = h('option', { value: o }, label(o)) as HTMLOptionElement;
    if (o === value) opt.selected = true;
    s.append(opt);
  }
  return s;
}

function kv(k: string, v: string): HTMLElement {
  return h('div', { class: 'kv-row' }, h('span', { class: 'kv-k' }, k), h('span', { class: 'kv-v' }, v));
}

function emptyHint(text: string): HTMLElement {
  return h('div', { class: 'empty-hint' }, text);
}

function cupMiniSvg(v: Vessel): string {
  const w = 70;
  const h = 90;
  const topW = w * 0.8;
  const bottomW = v.shape === 'tumbler' ? topW * 0.72 : v.shape === 'jar' ? topW * 0.9 : topW;
  const fillY = h - (v.fillHeight / v.height) * (h - 14) - 8;
  const color = v.material === 'metal' ? '#9ea3a8' : v.material === 'ceramic' ? '#c9bfae' : '#8fc4d8';
  return `
  <svg viewBox="0 0 ${w} ${h}" width="100%" height="100%">
    <path d="M${(w - topW) / 2} 8 L${(w + topW) / 2} 8 L${(w + bottomW) / 2} ${h - 8} L${(w - bottomW) / 2} ${h - 8} Z"
      fill="rgba(255,255,255,0.05)" stroke="${color}" stroke-width="2"/>
    <rect x="${(w - bottomW) / 2 + 2}" y="${fillY}" width="${bottomW - 4}" height="${h - 8 - fillY - 2}"
      rx="2" fill="#e8d9b8" opacity="0.85"/>
    <ellipse cx="${w / 2}" cy="8" rx="${topW / 2}" ry="4" fill="none" stroke="${color}" stroke-width="2"/>
  </svg>`;
}
