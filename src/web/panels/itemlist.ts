/** The items of the board one below the other: found by a word, sorted out by how far they are, put in order, and each the way to its pictures. */
import { counts, isShown, visible } from '../../core/board.ts';
import { coming } from '../../core/request.ts';
import type { AppState, BoardFull, Filter, Id, Item, ViewState } from '../../shared/types.ts';
import { h, keyed, setText, setValue } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { OPTION } from '../app/shortcuts.ts';
import { itemOrder } from './itemorder.ts';
import { EDIT, itemRow, type Row } from './itemrow.ts';
import { giveWay } from './leftcard.ts';

export interface ItemList {
  el: HTMLElement;
  update(state: AppState): void;
  /** Gives the keyboard to the row that had it last, or to the one that took its place. */
  focus(): void;
}

const CHIPS: [filter: Filter, text: string][] = [['all', 'Tất cả'], ['todo', 'Chưa chốt đủ'], ['waiting', 'Chờ ảnh'], ['check', 'Cần xem lại']];
const NO_ONE: ReadonlySet<Id> = new Set();

/** The items of these pictures, of those that are still to come as well. */
function itemsOf(open: BoardFull, pictures: Id[]): ReadonlySet<Id> {
  if (!pictures.length) return NO_ONE;
  const ids = new Set(pictures);
  return new Set([
    ...open.items.filter(({ variants }) => variants.some(({ id }) => ids.has(id))).map(({ id }) => id),
    ...coming(open).filter(({ id }) => ids.has(id)).map(({ itemId }) => itemId),
  ]);
}

export function itemList(desk: Desk): ItemList {
  const { store, act } = desk;
  const rows = new Map<Id, Row>();
  /** What can be seen, from top to bottom. */
  let shown: Id[] = [];
  /** The one row that the Tab key stops at. */
  let current: Id | null = null;
  /** The items whose pictures are chosen. */
  let marked: ReadonlySet<Id> = NO_ONE;
  /** The choice of pictures that was made here, or that the list went to already. */
  let known: Id[] | null = null;
  let last: { open: BoardFull | null } & Pick<ViewState, 'filter' | 'search' | 'chosen'> = { open: null, filter: 'all', search: '', chosen: [] };
  /** A picture that is held may be on its way to a row: the list keeps still until it is let go. */
  let isHeld = false;
  window.addEventListener('pointerdown', ({ target }) => { isHeld = target instanceof Element && target.closest('.canvas') !== null; }, { capture: true });
  // Its row is looked for after everybody else has heard of the release.
  const release = () => { if (isHeld) setTimeout(() => { isHeld = false; store.setView({}); }); };
  for (const name of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(name, release);

  const obstacle = (): string | null => {
    const { project, view } = store.get();
    if (!project?.writer) return 'Đang chỉ xem nên không đổi chỗ được.';
    return view.filter !== 'all' || view.search.trim() ? 'Bỏ tìm và lọc rồi mới đổi chỗ được.' : null;
  };
  const reveal = (id: Id) => rows.get(id)?.el.scrollIntoView({ block: 'nearest' });
  const stopAt = (id: Id | null) => {
    for (const one of [current, id]) { const row = one !== null && rows.get(one); if (row) row.go.tabIndex = one === id ? 0 : -1; }
    current = id;
  };
  const focusOn = (id: Id | undefined) => { if (!id) return; stopAt(id); rows.get(id)?.go.focus({ preventScroll: true }); reveal(id); };

  /** To the pictures of an item, or to the box that makes the first ones. */
  const goTo = (id: Id, byHand: boolean) => {
    const { open, view, project } = store.get();
    const item = open?.items.find((one) => one.id === id);
    if (!open || !item) return;
    stopAt(id);
    const isThere = item.variants.some((variant) => isShown(variant, view.rejected)) || coming(open).some(({ itemId }) => itemId === id);
    if (!isThere && project?.writer) { desk.prompt.many([id]); return; }
    act.show(id);
    known = store.get().view.chosen;
    if (isThere) giveWay(desk, byHand);
  };

  const find = h('input', {
    class: 'field', id: 'items-find', type: 'text', 'aria-label': 'Tìm món', placeholder: 'Tìm mã, tên, mô tả', autocomplete: 'off', spellcheck: 'false',
    oninput: () => store.setView({ search: find.value }),
    onkeydown: (event: KeyboardEvent) => {
      if (event.isComposing || !['Escape', 'Enter', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'ArrowDown') focusOn(find.value.trim() ? shown[0] : current ?? shown[0]);
      else if (event.key === 'Enter') { if (find.value.trim() && shown[0] && !event.repeat) goTo(shown[0], false); }
      else if (find.value) { find.value = ''; store.setView({ search: '' }); } else desk.canvas.focus();
    },
  });
  const chips = CHIPS.map(([filter, text]) => {
    const el = h('button', { type: 'button', class: 'chip', onclick: () => store.setView({ filter }) }, text);
    return { filter, text, el };
  });
  const list = h('ul', { class: 'item-list', 'aria-label': 'Các món' });
  const none = h('p', { class: 'item-none muted small' });
  const scroll = h('div', { class: 'item-scroll' }, list, none);
  const paste = h('button', { type: 'button', class: 'btn wide', onclick: () => store.setView({ pasting: '' }) }, 'Dán thêm danh sách món');
  const order = itemOrder(desk, { scroll, list, obstacle });

  const rowAt = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>('.item-row')?.dataset.id : undefined);
  // The pointer never takes the keyboard to a row: there the Delete key takes away the whole item and not its pictures.
  list.addEventListener('mousedown', (event) => event.preventDefault());
  list.addEventListener('click', (event) => {
    const id = rowAt(event.target);
    if (!id || order.isOver()) return;
    if ((event.target as Element).closest('.item-pencil')) store.setView({ item: id }); else goTo(id, event.detail > 0);
  });
  // What can be done differs from one moment to the next, so it is written when somebody gets there.
  list.addEventListener('pointerover', ({ target }) => {
    const tool = target instanceof Element ? target.closest<HTMLElement>('.item-grip, .item-pencil') : null;
    if (tool?.matches('.item-grip')) tool.title = obstacle() ?? `Kéo để đổi chỗ, hoặc ${OPTION} và mũi tên lên, xuống`;
    else if (tool) tool.title = store.get().project?.writer ? EDIT : 'Xem món (E)';
  });
  list.addEventListener('keydown', (event) => {
    const id = rowAt(event.target);
    if (!id || event.isComposing || event.key === 'Process' || event.ctrlKey || event.metaKey) return;
    const at = shown.indexOf(id);
    const { key } = event;
    const way = { ArrowUp: -1, ArrowDown: 1 }[key] as 1 | -1 | undefined;
    const to = way ? at + way : { Home: 0, End: shown.length - 1 }[key];
    if (event.altKey) {
      if (!way) return;
      order.step(id, way);
      // It has its new place after the news of this change.
      queueMicrotask(() => reveal(id));
    } else if (to !== undefined) focusOn(shown[Math.max(0, Math.min(to, shown.length - 1))]);
    else if (key === 'Enter' || key === ' ') { event.stopPropagation(); if (event.repeat) event.preventDefault(); return; }
    // Held down it must not take one item after the other. Backspace takes nothing here, the chosen pictures neither: Unikey sends it as well.
    else if (key === 'Delete') { if (!event.repeat) act.remove(id); }
    else if (key === 'F2' || key.toLowerCase() === 'e') store.setView({ item: id });
    else if (key !== 'Backspace') return;
    event.preventDefault();
    event.stopPropagation();
  });

  const make = (item: Item): Row => {
    const row = itemRow(store, item);
    rows.set(item.id, row);
    return { ...row, remove() { rows.delete(item.id); } };
  };
  const sort = (open: BoardFull, { filter, search }: ViewState) => {
    if (open !== last.open) {
      const all = counts(open);
      for (const chip of chips) setText(chip.el, `${chip.text} ${all[chip.filter]}`);
      keyed(list, open.items, ({ id }) => id, make);
    }
    shown = visible(open, filter, search).map(({ id }) => id);
    const fits = new Set(shown);
    for (const [id, { el }] of rows) if (el.hidden === fits.has(id)) el.hidden = !fits.has(id);
    none.hidden = shown.length > 0;
    const empty = open.unreadable.length ? 'Các món tạm thời không đọc được.' : 'Board chưa có món nào.';
    setText(none, open.items.length ? 'Không có món nào khớp.' : empty);
  };
  const mark = (now: ReadonlySet<Id>) => {
    for (const id of new Set([...marked, ...now])) {
      const row = rows.get(id);
      row?.el.classList.toggle('on', now.has(id));
      if (now.has(id)) row?.go.setAttribute('aria-current', 'true'); else row?.go.removeAttribute('aria-current');
    }
    marked = now;
  };

  const filters = h('div', { class: 'chips', role: 'group', 'aria-label': 'Lọc món' }, chips.map(({ el }) => el));
  return {
    el: h('div', { class: 'items-all' }, h('div', { class: 'items-head' }, find, filters), scroll, h('div', { class: 'items-foot' }, paste)),
    focus: () => focusOn(current ?? undefined),
    update({ open, view, project }) {
      if (!open) return;
      const { filter, search, chosen, item } = view;
      const isOther = open.slug !== last.open?.slug;
      const isTurned = isOther || filter !== last.filter || search !== last.search;
      const held = list.contains(document.activeElement);
      const at = current === null ? 0 : shown.indexOf(current);
      if (isOther) find.value = search; else setValue(find, search);
      for (const chip of chips) chip.el.setAttribute('aria-pressed', String(chip.filter === filter));
      paste.disabled = !project?.writer;
      list.classList.toggle('still', obstacle() !== null);
      if (open !== last.open || isTurned) sort(open, view);
      if (open !== last.open || chosen !== last.chosen) mark(itemsOf(open, chosen));
      last = { open, filter, search, chosen };

      // The row whose form stands in the place of the list is the one to come back to.
      if (item !== null) stopAt(item);
      else if (current === null || !shown.includes(current)) stopAt(shown[Math.max(0, Math.min(at, shown.length - 1))] ?? null);
      if (isTurned) scroll.scrollTop = 0;
      if ((chosen !== known || (isTurned && !search)) && !isHeld && scroll.offsetParent !== null) {
        known = chosen;
        const first = shown.find((id) => marked.has(id));
        if (first) { reveal(first); if (!held) stopAt(first); }
      }
      // The row with the keyboard went away, or lost it while it was put in another place.
      if (!held || (current !== null && document.activeElement === rows.get(current)?.go)) return;
      if (current !== null) focusOn(current); else desk.canvas.focus();
    },
  };
}
