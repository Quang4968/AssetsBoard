/** The window that turns pasted cells into items: the text on one side, what was understood of it on the other. */
import { readTable } from '../../core/table.ts';
import { WORKING } from '../../core/titles.ts';
import type { AppState, BoardFull, TableRow } from '../../shared/types.ts';
import { h, icon, iconButton, keyed, setText, setValue } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import type { Panel } from './kit.ts';
import { tableLine, tableLines, type Line } from './lines.ts';

/** What stands in the window. */
interface Draft {
  slug: string;
  text: string;
  /** What the person ticked or unticked, by the key of a line. */
  byHand: Map<string, boolean>;
}

const EXAMPLE = '60\tGấu bông\tnâu, đeo nơ xanh\n61\tBình thuỷ tinh\ttrong, hơi xanh\n\nhoặc mỗi dòng một tên món';
const HELP = `Có dòng tiêu đề (${WORKING}) thì cột nằm ở đâu cũng được. Không có thì cột theo thứ tự: mã, tên, mô tả, số ảnh, cỡ.`;

export function pasteWindow(desk: Desk): Panel {
  const { store } = desk;
  let draft: Draft = { slug: '', text: '', byHand: new Map() };
  /** Closed without adding. The latest one of a board is there again when the window opens without a text of its own. */
  let kept: Draft[] = [];
  let lines: Line[] = [];
  let seen: { text: string | null; open: BoardFull | null } = { text: null, open: null };
  const close = () => store.setView({ pasting: null });
  /** However it was closed: by its buttons, by Escape, or because the board went away. */
  const closed = () => {
    if (field.value.trim()) kept.push({ ...draft, text: field.value });
    if (store.get().view.pasting !== null) close();
  };
  const takeKept = (slug: string): Draft | undefined => {
    const last = kept.findLast((one) => one.slug === slug);
    kept = kept.filter((one) => one !== last);
    return last;
  };

  const field = h('textarea', {
    class: 'field paste-field', id: 'paste-text', spellcheck: 'false', autocomplete: 'off', 'aria-describedby': 'paste-help', placeholder: EXAMPLE,
    oninput: () => store.setView({ pasting: field.value }),
  });
  const tickAll = () => { for (const { key } of lines) draft.byHand.set(key, all.checked); refresh(); };
  const all = h('input', { type: 'checkbox', 'aria-label': 'Chọn hết', onchange: tickAll });
  const head = (text: string, kind = '') => h('th', { scope: 'col', class: kind }, text);
  const heads = [
    h('th', { scope: 'col', class: 'tick-cell' }, all), head('Mã'), head('Tên'), head('Mô tả'),
    head('Số ảnh', 'number-cell'), head('Cỡ', 'number-cell'), head('Số file bắt đầu', 'number-cell start-cell'),
  ];
  const body = h('tbody');
  const table = h('table', null, h('thead', null, h('tr', null, heads)), body);
  const empty = h('p', { class: 'muted paste-empty' }, 'Các món đọc được sẽ hiện ở đây để xem trước.');
  const problems = h('ul', { class: 'paste-problems', role: 'status' });
  const known = h('p', { class: 'muted small grow', role: 'status' });
  const add = h('button', { type: 'button', class: 'btn big main', onclick: () => addItems() });

  const el = h('dialog', { class: 'paste', 'aria-labelledby': 'paste-title', onclose: closed },
    h('header', { class: 'card-head' }, h('h2', { class: 'title', id: 'paste-title' }, 'Thêm món từ danh sách'), iconButton('close', 'Đóng', close)),
    h('div', { class: 'paste-body' },
      h('div', { class: 'paste-from' },
        h('label', { class: 'label', for: 'paste-text' }, 'Dán ô từ Google Sheets, Excel, hoặc mỗi dòng một món'), field,
        h('p', { class: 'muted small', id: 'paste-help' }, HELP)),
      h('div', { class: 'paste-to' }, problems, h('div', { class: 'paste-table' }, table, empty))),
    h('footer', { class: 'paste-foot' }, known, h('button', { type: 'button', class: 'btn big', onclick: close }, 'Thôi'), add));

  const refresh = () => {
    const { open, view, project } = store.get();
    if (!open || view.pasting === null) return;
    const read: { rows: TableRow[]; problems: string[] } = view.pasting.trim() ? readTable(view.pasting) : { rows: [], problems: [] };
    lines = tableLines(read.rows, open, draft.byHand);
    const ticked = lines.filter(({ on }) => on).length;
    const there = lines.filter((line) => line.known).length;
    // Most tables say nothing about it, so the column comes only with a number that is not 1.
    table.classList.toggle('with-start', read.rows.some(({ start }) => start > 1));
    keyed(body, lines, ({ key }) => key, ({ key }) => tableLine((on) => { draft.byHand.set(key, on); refresh(); }));
    table.hidden = !lines.length;
    empty.hidden = lines.length > 0;
    all.checked = ticked > 0 && ticked === lines.length;
    all.indeterminate = ticked > 0 && ticked < lines.length;
    problems.hidden = !read.problems.length;
    keyed(problems, read.problems.map((text, n) => ({ text, n })), ({ text, n }) => `${n}/${text}`,
      ({ text }) => ({ el: h('li', null, icon('alert'), h('span', null, text)), update() {} }));
    setText(known, there ? `${there} món đã có trên board (trùng mã hoặc tên) nên không đánh dấu sẵn.` : '');
    setText(add, ticked ? `Thêm ${ticked} món` : 'Thêm món');
    add.disabled = !ticked || !project?.writer;
  };

  const addItems = () => {
    const rows = lines.filter(({ on }) => on).map(({ row }) => row);
    const added = store.addItems(rows);
    // Nothing of it is left to come back, also when the same text was closed once before.
    kept = kept.filter(({ slug, text }) => slug !== draft.slug || text !== field.value);
    field.value = '';
    close();
    store.notify('done', `Đã thêm ${rows.length} món.`, { undoes: true });
    // Closing the window gives the keyboard back first.
    if (added.length) setTimeout(() => desk.prompt.many(added));
  };

  return {
    el,
    update({ view, open }: AppState) {
      const text = open ? view.pasting : null;
      if (text === null || !open) { seen = { text: null, open: null }; if (el.open) el.close(); return; }
      if (!el.open) {
        const { slug } = open;
        draft = (text ? undefined : takeKept(slug)) ?? { slug, text, byHand: new Map() };
        field.value = draft.text;
        el.showModal();
        field.focus();
        if (draft.text !== text) { store.setView({ pasting: draft.text }); return; }
      }
      if (text === seen.text && open === seen.open) return;
      seen = { text, open };
      setValue(field, text);
      refresh();
    },
  };
}
