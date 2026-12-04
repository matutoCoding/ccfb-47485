// 烛芯管理页
import { h, clear, toast, uid } from './dom';
import { state, saveEntity, removeEntity, usageOf } from '../state';
import type { Wick } from '../types';

export function wicksPage(root: HTMLElement): void {
  clear(root);
  root.append(
    h('div', { class: 'page-head' },
      h('div', null,
        h('h2', null, '烛芯管理'),
        h('p', { class: 'page-desc' }, '录入烛芯型号与标称直径,适配杯径区间用于判断芯杯匹配度。'),
      ),
      h('button', { class: 'btn btn-primary', onclick: () => openEditor(null) }, '＋ 新建烛芯'),
    ),
    h('div', { class: 'card-grid' }, ...state.wicks.map((w) => wickCard(w))),
  );
}

function wickCard(w: Wick): HTMLElement {
  const used = usageOf('wickId', w.id);
  return h('div', { class: 'card entity-card' },
    h('div', { class: 'wick-mini' },
      h('div', { class: 'wick-line', style: `width:${2 + w.thickness * 2.4}px` }),
      h('div', { class: 'wick-base' }),
    ),
    h('div', { class: 'card-body' },
      h('div', { class: 'card-title' }, w.name),
      h('div', { class: 'kv' },
        kv('型号', w.model),
        kv('标称直径', `${w.thickness} mm`),
        kv('适配杯径', `${w.fitMin}–${w.fitMax} mm`),
        w.note ? kv('备注', w.note) : null,
      ),
      h('div', { class: 'fit-bar' },
        h('span', { class: 'fit-track' },
          h('span', { class: 'fit-range', style: `left:${scale(w.fitMin)}%;width:${scale(w.fitMax) - scale(w.fitMin)}%` }),
        ),
        h('span', { class: 'fit-caption' }, '常见杯径适配区间 40–110 mm'),
      ),
      h('div', { class: 'card-actions' },
        h('button', { class: 'btn btn-sm', onclick: () => openEditor(w) }, '编辑'),
        h('button', {
          class: 'btn btn-sm btn-danger',
          onclick: async () => {
            if (used.length) return toast(`被 ${used.length} 个配方引用,无法删除`, 'warn');
            if (!confirm(`确认删除烛芯「${w.name}」?`)) return;
            await removeEntity('wicks', w.id);
            state.wicks = state.wicks.filter((x) => x.id !== w.id);
            wicksPage(document.querySelector('#view') as HTMLElement);
            toast('已删除');
          },
        }, '删除'),
      ),
      used.length ? h('div', { class: 'hint warn' }, `被 ${used.length} 个配方引用`) : null,
    ),
  );
}

function scale(mm: number): number {
  return Math.max(0, Math.min(100, ((mm - 40) / 70) * 100));
}

function openEditor(editing: Wick | null): void {
  const d = editing ?? { id: uid('k'), name: '', model: '', thickness: 1.6, fitMin: 60, fitMax: 75 };
  const nameInput = h('input', { class: 'input', value: d.name, placeholder: '如:CD-10 维稳烛芯' }) as HTMLInputElement;
  const model = h('input', { class: 'input', value: d.model, placeholder: '如 CD-10' }) as HTMLInputElement;
  const thick = h('input', { class: 'input', type: 'number', value: d.thickness, min: 0.5, max: 5, step: 0.1 }) as HTMLInputElement;
  const fitMin = h('input', { class: 'input', type: 'number', value: d.fitMin, min: 30, max: 120 }) as HTMLInputElement;
  const fitMax = h('input', { class: 'input', type: 'number', value: d.fitMax, min: 30, max: 120 }) as HTMLInputElement;
  const note = h('input', { class: 'input', value: d.note ?? '', placeholder: '可选' }) as HTMLInputElement;

  const modal = h('div', { class: 'modal-mask' },
    h('div', { class: 'modal' },
      h('h3', null, editing ? '编辑烛芯' : '新建烛芯'),
      field('名称', nameInput),
      field('型号', model),
      field('标称直径 (mm)', thick),
      h('div', { class: 'field-grid' },
        field('适配杯径下限 (mm)', fitMin),
        field('适配杯径上限 (mm)', fitMax),
      ),
      field('备注', note),
      h('div', { class: 'modal-actions' },
        h('button', { class: 'btn', onclick: () => modal.remove() }, '取消'),
        h('button', {
          class: 'btn btn-primary',
          onclick: async () => {
            if (!nameInput.value.trim() || !model.value.trim()) return toast('名称和型号必填', 'warn');
            if (+fitMin.value >= +fitMax.value) return toast('适配下限必须小于上限', 'warn');
            const item: Wick = {
              ...d,
              name: nameInput.value.trim(),
              model: model.value.trim(),
              thickness: +thick.value,
              fitMin: +fitMin.value,
              fitMax: +fitMax.value,
              note: note.value.trim() || undefined,
            };
            await saveEntity('wicks', item);
            if (editing) state.wicks = state.wicks.map((x) => (x.id === item.id ? item : x));
            else state.wicks.push(item);
            modal.remove();
            wicksPage(document.querySelector('#view') as HTMLElement);
            toast(editing ? '已更新' : '已创建');
          },
        }, '保存'),
      ),
    ),
  );
  document.body.append(modal);
}

function field(label: string, control: HTMLElement): HTMLElement {
  return h('label', { class: 'field' }, h('span', null, label), control);
}
function kv(k: string, v: string): HTMLElement {
  return h('div', { class: 'kv-row' }, h('span', { class: 'kv-k' }, k), h('span', { class: 'kv-v' }, v));
}
