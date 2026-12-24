/** Right card: the settled pictures, how their files are named and sized, and writing them to the project. */
import { called, isDone, picks } from '../../core/board.ts';
import { LIMITS } from '../../core/defaults.ts';
import { listed } from '../../core/text.ts';
import type { AppState, BoardFull, ExportPlan, ExportPreset, ExportResult } from '../../shared/types.ts';
import { h, setText, setValue } from '../app/dom.ts';
import { sentence } from '../app/state.ts';
import type { Desk } from '../app/desk.ts';
import { cameOf, cameText } from './came.ts';
import { fileList, noteList } from './files.ts';
import { cardHead, type Panel } from './kit.ts';
import { patternField } from './pattern.ts';

const [LEAST, MOST] = LIMITS.margin;

export function exportPanel(desk: Desk): Panel {
  const { store } = desk;
  let plan: ExportPlan = { lines: [], problems: [], hints: [] };
  let seen: BoardFull | null = null;
  let step: { done: number; all: number } | null = null;
  let result: ExportResult | null = null;
  let clearing = false;
  /** What the result speaks of; after any change to it the result is old news. */
  let written = '';

  const set = (patch: Partial<ExportPreset>) => store.setBoard({ export: patch });
  const tick = (name: 'useSize' | 'square' | 'overview', text: string) => {
    const input = h('input', { type: 'checkbox', onchange: () => set({ [name]: input.checked }) });
    return { name, input, el: h('label', { class: 'check' }, input, text) };
  };
  const useSize = tick('useSize', 'Đúng cỡ của từng món');
  const square = tick('square', 'Đặt vào khung vuông');
  const overview = tick('overview', 'Kèm ảnh tổng hợp');
  const sizeless = h('p', { class: 'muted small under-check' });
  const margin = h('input', {
    class: 'field number', type: 'number', min: LEAST, max: MOST, step: 1, id: 'export-margin',
    oninput: () => { const n = margin.valueAsNumber; if (Number.isInteger(n) && n >= LEAST && n <= MOST) set({ margin: n }); },
    // What could not be used goes back to what holds.
    onblur: () => { margin.value = String(store.get().open?.board.export.margin ?? LEAST); },
  });
  const margins = h('div', { class: 'under-check margin small' }, h('label', { for: 'export-margin' }, 'Chừa mép'), margin, '% mỗi cạnh');

  const title = h('h2', { class: 'title' });
  const none = h('p', { class: 'muted small' }, 'Chưa chốt ảnh nào. Chốt bản ưng ý của từng món, ảnh sẽ hiện ở đây.');
  const short = h('p', { class: 'muted small' });
  const problems = noteList(desk, 'problems');
  const hints = noteList(desk, 'hints');
  const pattern = patternField(set);
  const files = fileList(desk);
  const came = cameOf(desk, { rewrite: () => rewrite(), clear: () => clear() });
  const bar = h('progress', { 'aria-label': 'Đang xuất' });
  const go = h('button', { type: 'button', class: 'btn big main wide', onclick: () => run() });
  const el = h('section', { class: 'card export-card', tabindex: -1, 'aria-label': 'Xuất ảnh' },
    cardHead(title, () => store.setView({ right: null })),
    h('div', { class: 'card-body stack' }, short, problems.el, pattern.el,
      h('div', null, useSize.el, sizeless, square.el, margins, overview.el), hints.el, files.el, none),
    h('footer', { class: 'card-foot' }, came.el, bar, go));

  /** Files and the way they are written, not what else happens on the board. */
  const signature = () => JSON.stringify([plan.lines, seen?.board.export]);

  const run = async () => {
    if (step || clearing) return;
    result = null;
    step = { done: 0, all: plan.lines.length };
    draw();
    const mine = signature();
    const slug = seen?.slug;
    try {
      const made = await store.runExport((done, all) => { step = { done, all }; draw(); });
      const here = seen?.slug === slug;
      if (here) { result = made; written = mine; }
      // Whoever put the card away or went to another board meanwhile hears of it too.
      if (!here || store.get().view.right !== 'export') store.notify('done', cameText(made));
    } catch (error) { store.notify('error', sentence(error)); } finally { step = null; draw(); }
  };

  /** Moves files of the folder to the trash. `then`: what follows when that went well. */
  const putAway = async (files: string[], then: () => void) => {
    if (clearing || step) return;
    clearing = true;
    // The button that was pressed goes with the files.
    go.focus();
    draw();
    try {
      await store.dropOldExports(files);
      clearing = false;
      then();
    } catch (error) { store.notify('error', sentence(error)); } finally { clearing = false; draw(); }
  };
  const clear = () => {
    const mine = result;
    if (mine) void putAway(mine.old, () => {
      if (result === mine) result = { ...mine, old: [] };
      store.notify('done', `Đã chuyển ${mine.old.length} ảnh vào asset-board/trash.`);
    });
  };
  /** The pictures of the board take the place of those that were changed by hand. */
  const rewrite = () => {
    const mine = result;
    if (mine) void putAway(mine.kept, () => { if (result === mine) void run(); });
  };

  const draw = () => {
    const writer = store.get().project?.writer === true;
    bar.hidden = !step;
    if (step) { bar.max = Math.max(1, step.all); bar.value = step.done; }
    setText(go, step ? `Đang xuất ${step.done}/${step.all}` : 'Xuất vào thư mục');
    // While it is at work the button keeps the keyboard, it only does nothing more.
    go.setAttribute('aria-disabled', String(Boolean(step) || clearing));
    go.disabled = !writer || !plan.lines.length || plan.problems.length > 0;
    came.update(result, clearing || !writer);
  };

  return {
    el,
    update({ project, open }: AppState) {
      if (!project || !open) return;
      const { writer } = project;
      const preset = open.board.export;
      if (open !== seen) {
        const other = open.slug !== seen?.slug;
        seen = open;
        plan = store.planExport();
        if (other || signature() !== written) result = null;
        for (const notes of [problems, hints]) notes.update(plan, open);
        files.update(plan, open);
        const left = open.items.filter((item) => !isDone(item));
        short.hidden = !plan.lines.length || !left.length;
        setText(short, `Còn ${left.length} món chưa chốt đủ ảnh: ${listed(left.map((item) => `${called(open, item)} ${picks(item).length}/${item.wanted}`), 'món khác', 3)}.`);
      }
      const { lines } = plan;
      setText(title, lines.length ? `Xuất ${lines.length} ảnh đã chốt` : 'Xuất ảnh đã chốt');
      none.hidden = lines.length > 0;
      pattern.update(preset.pattern, writer);
      for (const { name, input } of [useSize, square, overview]) { input.checked = preset[name]; input.disabled = !writer; }
      const plain = preset.useSize ? lines.filter(({ size }) => !size).length : 0;
      sizeless.hidden = !plain;
      setText(sizeless, `${plain} ảnh chưa ghi cỡ, giữ cỡ gốc.`);
      margins.hidden = !preset.square;
      setValue(margin, String(preset.margin));
      margin.disabled = !writer;
      draw();
    },
  };
}
