// 配方库:配方 CRUD、多配方指标对比、JSON 导出/导入
import { h, clear, fmtDate, toast, uid, download } from './dom';
import { state, saveEntity, removeEntity, findVessel, findWax, findWick } from '../state';
import { runRecipe } from '../sim-service';
import { exportAll, importAll } from '../db';
import { go } from '../router';
import type { LibraryExport, Recipe } from '../types';

export function libraryPage(root: HTMLElement): void {
  clear(root);
  const selected = new Set<string>();
  const tableBody = h('div', { class: 'table-body' });
  const compareBox = h('div', { class: 'compare-box' });

  root.append(
    h('div', { class: 'page-head' },
      h('div', null, h('h2', null, '配方库'), h('p', { class: 'page-desc' }, '管理容器/蜡/芯的组合配方,勾选后可横向对比燃烧指标,数据支持 JSON 导出与导入。')),
      h('div', { class: 'btn-row' },
        h('button', { class: 'btn btn-primary', onclick: () => openEditor(null) }, '＋ 新建配方'),
        h('button', { class: 'btn', onclick: doExport }, '导出全部数据'),
        h('button', { class: 'btn', onclick: doImport }, '导入 JSON'),
      ),
    ),
    h('div', { class: 'panel' },
      h('div', { class: 'table-head table-row' },
        h('span', { class: 'col-check' }),
        h('span', null, '配方'),
        h('span', null, '容器'),
        h('span', null, '蜡方'),
        h('span', null, '烛芯'),
        h('span', null, '到壁时间'),
        h('span', null, '评分'),
        h('span', { class: 'col-actions' }, '操作'),
      ),
      tableBody,
    ),
    compareBox,
  );

  function renderRows(): void {
    clear(tableBody);
    for (const r of state.recipes) {
      const cached = state.simCache.get(r.id);
      const cb = h('input', { type: 'checkbox', class: 'row-check' }) as HTMLInputElement;
      cb.checked = selected.has(r.id);
      cb.addEventListener('change', () => {
        if (cb.checked) selected.add(r.id);
        else selected.delete(r.id);
        renderCompare();
      });
      const score = cached?.diagnosis.score;
      tableBody.append(
        h('div', { class: 'table-row' },
          h('span', { class: 'col-check' }, cb),
          h('span', { class: 'cell-strong' },
            r.name,
            r.note ? h('div', { class: 'hint' }, r.note) : null,
            h('div', { class: 'hint' }, fmtDate(r.updatedAt)),
          ),
          h('span', null, findVessel(r.vesselId)?.name ?? '缺失'),
          h('span', null, findWax(r.waxId)?.name ?? '缺失'),
          h('span', null, findWick(r.wickId)?.name ?? '缺失'),
          h('span', null, cached
            ? (cached.diagnosis.wallReachTime === null ? '未到壁' : fmtMin(cached.diagnosis.wallReachTime))
            : '—'),
          h('span', null, score != null
            ? h('span', { class: `score-pill ${score >= 80 ? 'good' : score >= 60 ? 'warn' : 'bad'}` }, String(score))
            : h('span', { class: 'score-pill pending' }, '待推演')),
          h('span', { class: 'col-actions cell-actions' },
            h('button', { class: 'btn btn-sm', onclick: () => go('sim', r.id) }, '仿真'),
            h('button', { class: 'btn btn-sm', onclick: () => openEditor(r) }, '编辑'),
            h('button', { class: 'btn btn-sm btn-danger', onclick: () => doDelete(r) }, '删除'),
          ),
        ),
      );
    }
    if (!state.recipes.length) tableBody.append(h('div', { class: 'empty-hint' }, '还没有配方'));
  }

  function renderCompare(): void {
    clear(compareBox);
    if (selected.size < 2) return;
    const rows = state.recipes.filter((r) => selected.has(r.id));
    const results = rows.map((r) => ({ r, sim: state.simCache.get(r.id) ?? runRecipe(r, 14400, false)! }));
    const metrics: { key: string; label: string; get: (x: { r: Recipe; sim: ReturnType<typeof runRecipe> }) => string; better: (vals: number[]) => number }[] = [
      { key: 'wall', label: '到壁时间 (分钟)', get: (x) => x.sim!.diagnosis.wallReachTime === null ? '∞' : (x.sim!.diagnosis.wallReachTime / 60).toFixed(0), better: (v) => Math.min(...v) },
      { key: 'ratio', label: '末径占比 (%)', get: (x) => (x.sim!.diagnosis.finalFillRatio * 100).toFixed(0), better: (v) => Math.max(...v) },
      { key: 'depth', label: '最终熔深 (mm)', get: (x) => x.sim!.diagnosis.finalDepth.toFixed(1), better: () => NaN },
      { key: 'smoke', label: '峰值冒烟', get: (x) => x.sim!.diagnosis.peakSmoke.toFixed(2), better: (v) => Math.min(...v) },
      { key: 'drown', label: '淹芯时长 (分钟)', get: (x) => (x.sim!.diagnosis.drownSeconds / 60).toFixed(0), better: (v) => Math.min(...v) },
      { key: 'score', label: '综合评分', get: (x) => String(x.sim!.diagnosis.score), better: (v) => Math.max(...v) },
    ];
    compareBox.append(
      h('div', { class: 'panel' },
        h('div', { class: 'panel-head' },
          h('b', null, `配方对比(${rows.length} 款)`),
          h('button', { class: 'btn btn-sm', onclick: () => { selected.clear(); renderRows(); renderCompare(); } }, '清除选择'),
        ),
        h('div', { class: 'compare-table-wrap' },
          h('table', { class: 'compare-table' },
            h('thead', null,
              h('tr', null,
                h('th', null, '指标'),
                ...rows.map((r) => h('th', null, r.name)),
              ),
            ),
            h('tbody', null,
              ...metrics.map((m) => {
                const vals = results.map((x) => parseFloat(m.get(x))).filter((v) => !isNaN(v));
                const best = vals.length ? m.better(vals) : NaN;
                return h('tr', null,
                  h('td', { class: 'metric-name' }, m.label),
                  ...results.map((x) => {
                    const raw = parseFloat(m.get(x));
                    const isBest = !isNaN(best) && raw === best;
                    return h('td', { class: isBest ? 'cell-best' : '' }, m.get(x), isBest ? ' ★' : '');
                  }),
                );
              }),
            ),
          ),
        ),
      ),
    );
  }

  async function doDelete(r: Recipe): Promise<void> {
    if (!confirm(`确认删除配方「${r.name}」?`)) return;
    await removeEntity('recipes', r.id);
    state.recipes = state.recipes.filter((x) => x.id !== r.id);
    selected.delete(r.id);
    renderRows();
    renderCompare();
    toast('配方已删除');
  }

  function openEditor(editing: Recipe | null): void {
    const d: Recipe = editing
      ? structuredClone(editing)
      : {
        id: uid('r'), name: '', vesselId: state.vessels[0]?.id ?? '', waxId: state.waxes[0]?.id ?? '',
        wickId: state.wicks[0]?.id ?? '', createdAt: Date.now(), updatedAt: Date.now(),
      };
    const nameInput = h('input', { class: 'input', value: d.name, placeholder: '配方名称' }) as HTMLInputElement;
    const vesselSel = entitySelect(state.vessels, d.vesselId, (v) => `${v.name}(${v.diameter}mm)`);
    const waxSel = entitySelect(state.waxes, d.waxId, (w) => w.name);
    const wickSel = entitySelect(state.wicks, d.wickId, (w) => `${w.name} · ${w.thickness}mm`);
    const note = h('textarea', { class: 'input', rows: 2 }, d.note ?? '') as HTMLTextAreaElement;

    const modal = h('div', { class: 'modal-mask' },
      h('div', { class: 'modal' },
        h('h3', null, editing ? '编辑配方' : '新建配方'),
        field('配方名称', nameInput),
        field('容器', vesselSel),
        field('蜡方', waxSel),
        field('烛芯', wickSel),
        field('备注', note),
        h('div', { class: 'modal-actions' },
          h('button', { class: 'btn', onclick: () => modal.remove() }, '取消'),
          h('button', {
            class: 'btn btn-primary',
            onclick: async () => {
              if (!nameInput.value.trim()) return toast('请填写配方名称', 'warn');
              if (!vesselSel.value || !waxSel.value || !wickSel.value) return toast('请先在对应页面建立容器/蜡/芯', 'warn');
              d.name = nameInput.value.trim();
              d.vesselId = vesselSel.value;
              d.waxId = waxSel.value;
              d.wickId = wickSel.value;
              d.note = note.value.trim() || undefined;
              d.updatedAt = Date.now();
              await saveEntity('recipes', d);
              if (editing) state.recipes = state.recipes.map((x) => (x.id === d.id ? d : x));
              else state.recipes.push(d);
              modal.remove();
              renderRows();
              toast(editing ? '已更新' : '已创建,可前往仿真页推演');
            },
          }, '保存'),
        ),
      ),
    );
    document.body.append(modal);
  }

  async function doExport(): Promise<void> {
    const data = await exportAll();
    const payload: LibraryExport = {
      format: 'candle-lab-export', version: 1, exportedAt: Date.now(),
      vessels: data.vessels as never, waxes: data.waxes as never,
      wicks: data.wicks as never, recipes: data.recipes as never,
    };
    download(`candle-lab-export-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(payload, null, 2));
    toast('已导出 JSON 文件');
  }

  function doImport(): void {
    const input = h('input', { type: 'file', accept: '.json,application/json' }) as HTMLInputElement;
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(String(reader.result)) as LibraryExport;
          if (data.format !== 'candle-lab-export') throw new Error('格式不匹配');
          const mode = confirm('确定=合并导入(保留现有),取消=覆盖替换(清空后导入)') ? 'merge' : 'replace';
          importAll({
            vessels: data.vessels, waxes: data.waxes, wicks: data.wicks, recipes: data.recipes,
          }, mode).then(async () => {
            state.vessels = data.vessels;
            state.waxes = data.waxes;
            state.wicks = data.wicks;
            state.recipes = data.recipes;
            state.simCache.clear();
            renderRows();
            renderCompare();
            toast(`导入完成(${mode === 'merge' ? '合并' : '覆盖'})`);
          });
        } catch (e) {
          toast('导入失败:文件格式无法识别', 'err');
        }
      };
      reader.readAsText(file);
    });
    input.click();
  }

  renderRows();
  renderCompare();
}

function fmtMin(sec: number): string {
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} 分钟`;
  return `${Math.floor(m / 60)}h${m % 60}`;
}

function field(label: string, control: HTMLElement): HTMLElement {
  return h('label', { class: 'field' }, h('span', null, label), control);
}

function entitySelect<T extends { id: string; name: string }>(list: T[], value: string, label: (x: T) => string): HTMLSelectElement {
  const s = h('select', { class: 'input' }) as HTMLSelectElement;
  for (const item of list) {
    const o = h('option', { value: item.id }, label(item)) as HTMLOptionElement;
    if (item.id === value) o.selected = true;
    s.append(o);
  }
  return s;
}
