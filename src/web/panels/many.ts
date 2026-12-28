/** The table for a whole batch: the items of the board, and which of them get pictures. */
import { called, isDone, isShown } from '../../core/board.ts';
import { coming } from '../../core/request.ts';
import type { BoardFull, Id, Item } from '../../shared/types.ts';
import { h, icon, keyed, setText, type Part } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import type { MenuLine } from '../app/menu.ts';

export interface ManyTable {
  el: HTMLElement;
  /** Begins anew: with the items that have no picture, all ticked, or with these ticked and no other. */
  start(open: BoardFull, items?: Id[]): void;
  /** Goes to the first ticked item. */
  show(): void;
  ticked(): Id[];
  isEmpty(): boolean;
  /** `writes`: AIs may write here, and what they write of an item goes into this table. */
  update(open: BoardFull, now: { writer: boolean; writes: boolean }): void;
}

/** Which items are listed: those without a picture, those that still need one settled on, or all. */
type Listing = 'none' | 'open' | 'all';
const NAMES: Record<Listing, string> = { none: 'chưa có ảnh', open: 'chưa chốt đủ', all: 'của board' };
const OTHERS = 'Dán thêm món, hoặc bấm vào chữ ở trên để chọn món khác.';
const NOTHING: Record<Listing, string> = {
  none: `Món nào cũng có ảnh hoặc đang chờ ảnh rồi. ${OTHERS}`, open: `Món nào cũng chốt đủ ảnh rồi. ${OTHERS}`, all: '',
};
const EMPTY = 'Board chưa có món nào. Dán ô từ Google Sheets hay Excel vào đây, hoặc bấm nút ở trên rồi ghi mỗi dòng một món.';
const UNREAD = 'Chưa đọc được món nào của board nên chưa tạo ảnh được.';

/**
 * A picture that was turned down is none. An item whose pictures are asked for is not without one: they are on their way, or they failed and have a
 * button to ask again.
 */
function listings(open: BoardFull): Record<Listing, Item[]> {
  const asked = new Set(coming(open).map(({ itemId }) => itemId));
  const isBare = ({ id, variants }: Item) => !asked.has(id) && !variants.some((variant) => isShown(variant, false));
  return { none: open.items.filter(isBare), open: open.items.filter((item) => !isDone(item)), all: open.items };
}

/** `changed`: another tick, or another list. */
export function manyTable({ store, menus }: Desk, changed: () => void): ManyTable {
  let kind: Listing = 'none';
  /** The tick of an item the person did not decide on: of the list as a whole, also for one that joins it later. */
  let usual = true;
  const byHand = new Map<Id, boolean>();
  const isOn = (id: Id) => byHand.get(id) ?? usual;
  let lists: Record<Listing, Item[]> = { none: [], open: [], all: [] };
  /** What is drawn now; null when a tick or the list changed since. */
  let drawn: BoardFull | null = null;
  let mayTick = false;

  const ticks = (on: boolean) => { usual = on; byHand.clear(); };
  const again = () => { drawn = null; changed(); };
  const listLine = (name: Listing): MenuLine =>
    ({ text: `${lists[name].length} món ${NAMES[name]}`, on: name === kind, act: () => { kind = name; ticks(true); again(); } });

  const which = h('span', { class: 'cut' });
  const openMenu = () => menus.open(choose, (Object.keys(NAMES) as Listing[]).map(listLine), { label: 'Các món trong bảng' });
  const choose = h('button', { type: 'button', class: 'icon-btn many-which', 'aria-haspopup': 'menu', onclick: openMenu }, which, icon('down'));
  const count = h('span', { class: 'muted small many-count' });
  const paste = h('button', { type: 'button', class: 'btn small', onclick: () => store.setView({ pasting: '' }) }, 'Dán từ Google Sheets');
  const all = h('input', { type: 'checkbox', title: 'Chọn hết', 'aria-label': 'Chọn hết', onchange: () => { ticks(all.checked); again(); } });
  const head = (text: string) => h('th', { scope: 'col' }, text);
  const body = h('tbody');
  const note = head('');
  const heads = h('thead', null, h('tr', null, h('th', { scope: 'col' }, all), head('Mã'), head('<tên>'), note, head('Cỡ')));
  const table = h('table', { 'aria-label': 'Món sẽ có ảnh' }, heads, body);
  const empty = h('p', { class: 'muted many-empty' });
  const list = h('div', { class: 'many-list' }, table, empty);

  const row = ({ id }: Item): Part<Item> => {
    const box = h('input', { type: 'checkbox', onchange: () => { byHand.set(id, box.checked); again(); } });
    const cells = { code: h('td', { class: 'cut muted' }), name: h('td', { class: 'cut' }), note: h('td', { class: 'cut' }) };
    const size = h('td', { class: 'muted' });
    // The whole line is as good as its small box.
    const press = ({ target }: Event) => { if (target !== box) box.click(); };
    const el = h('tr', { dataset: { id }, onclick: press }, h('td', null, box), Object.values(cells), size);
    let isDrawn = false;
    return {
      el,
      update(item) {
        box.checked = isOn(id);
        box.disabled = !mayTick;
        box.setAttribute('aria-label', `Tạo ảnh cho ${called(drawn!, item)}`);
        el.classList.toggle('off', !box.checked);
        // Somebody wrote it just now, most of the time an AI: it is shown where the words went.
        if (isDrawn && item.note && cells.note.textContent !== item.note) cells.note.animate([{ background: 'var(--token)' }, {}], 2500);
        isDrawn = true;
        for (const name of ['code', 'name', 'note'] as const) { setText(cells[name], item[name]); cells[name].title = item[name]; }
        setText(size, String(item.size ?? 'gốc'));
      },
    };
  };
  const ticked = () => lists[kind].filter(({ id }) => isOn(id)).map(({ id }) => id);

  return {
    el: h('div', { class: 'many' }, h('div', { class: 'many-head' }, h('strong', null, 'Món'), choose, count, paste), list),
    ticked, isEmpty: () => !lists[kind].length,
    start(open, items) {
      ticks(!items);
      for (const id of items ?? []) byHand.set(id, true);
      const { none } = listings(open);
      kind = !items || items.every((id) => none.some((item) => item.id === id)) ? 'none' : 'all';
      drawn = null;
    },
    show() {
      const first = body.querySelector<HTMLElement>('tr:not(.off)');
      const isBelow = first && first.offsetTop + first.offsetHeight > list.clientHeight;
      list.scrollTop = isBelow ? first.offsetTop - heads.offsetHeight : 0;
    },
    update(open, { writer, writes }) {
      setText(note, writes ? '<mô tả>, AI viết vào cột này' : '<mô tả>');
      note.title = writes ? 'Nhờ AI tả thì chữ nằm ở cột này, câu ở trên giữ nguyên' : '';
      if (drawn && writer === mayTick && open.items === drawn.items && open.requests === drawn.requests) return;
      drawn = open;
      mayTick = writer;
      lists = listings(open);
      const items = lists[kind];
      const on = ticked().length;
      keyed(body, items, ({ id }) => id, row);
      setText(which, `${items.length} món ${NAMES[kind]}`);
      count.hidden = on === items.length;
      setText(count, `đánh dấu ${on}`);
      all.checked = on > 0 && on === items.length;
      all.indeterminate = on > 0 && on < items.length;
      all.disabled = paste.disabled = !writer;
      table.hidden = !items.length;
      empty.hidden = items.length > 0;
      setText(empty, open.items.length ? NOTHING[kind] : open.unreadable.length ? UNREAD : EMPTY);
    },
  };
}
