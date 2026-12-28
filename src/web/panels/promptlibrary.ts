/** What of the style goes along with what stands in the box: the base, and the pictures the board has picked from the library. The person can say otherwise here. */
import { baseOf, byName, type Shelf } from '../../core/library.ts';
import type { AppState, Ask, AskMore, Picked, RequestPlan, StyleSet } from '../../shared/types.ts';
import { h, icon, keyed, setText, showRef, type Part } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import type { MenuLine } from '../app/menu.ts';
import { shelfOf, styleOf } from '../app/state.ts';
import { openLibrary } from './library.ts';
import { calledIn, KEEPS } from './libraryadd.ts';
import { chooseBase } from './libraryfield.ts';

export interface LibraryRow {
  /** Stands in the top row, behind the button of the style. */
  el: HTMLElement;
  /** What the person said about the pictures, for this board and style, until the page is loaded anew. Undefined: nothing. */
  said(): AskMore['samples'];
  update(state: AppState, ask: Ask, plan: RequestPlan): void;
}
type Said = NonNullable<AskMore['samples']>;
const NOTHING: Said = { pinned: [], out: [] };

/** Small pictures on the button. A batch may have many more. */
const FEW = 4;
/** Lines for pictures in the menu, and the words that stand at the end of one. */
const [LINES, WORDS] = [8, 3];
const NO_ROOM = 'Lần này đã đủ 4 ảnh đi kèm nên ảnh vừa chọn chưa có chỗ. Bớt ảnh mẫu trong bộ phong cách, hoặc bớt ảnh khác đang đi kèm, thì nó đi cùng.';

/** Why this one goes along, in a few words. */
const why = ({ why: words }: Picked): string => (words === null ? 'bạn đã chọn' : words.length ? `có: ${words.slice(0, WORDS).join(', ')}` : 'ảnh tiêu biểu');

/** `changed`: they said something else. */
export function libraryRow(desk: Desk, changed: () => void): LibraryRow {
  const { store, menus } = desk;
  /** By board and style: whoever goes to another board and comes back finds it as it was. After a request it stays too, for the next item is to go the same way. */
  const kept = new Map<string, Said>();
  let now: { style: StyleSet; shelf: Shelf; base: string | null; isNew: boolean; picked: Picked[]; draws: boolean } | null = null;

  const place = (state: AppState): string => `${state.open?.board.id} ${state.open?.board.styleId}`;
  const mine = (): Said => kept.get(place(store.get())) ?? NOTHING;
  const say = (change: Partial<Said>) => { kept.set(place(store.get()), { ...mine(), ...change }); changed(); };
  const nameOf = (file: string): string => { const one = now?.shelf.library?.pictures.find((each) => each.file === file); return one ? calledIn(one) : file; };

  const pin = (file: string) => {
    const { pinned, out } = mine();
    // It takes the place of the first one that nobody has chosen, and the last word counts.
    say({ pinned: [...pinned.filter((one) => one !== file), file], out: out.filter((one) => one !== file), isOff: undefined });
    // Before anything is typed nobody knows how much room there is.
    if (now?.draws && !now.picked.some((one) => one.file === file)) store.notify('info', NO_ROOM);
  };
  const choose = () => {
    if (!now) return;
    const { style, base } = now;
    openLibrary(desk, style.id, { title: 'Chọn ảnh kèm từ kho', except: [...style.refs, ...(base ? [base] : []), ...mine().pinned], take: pin });
  };

  function lines(): MenuLine[] {
    if (!now) return [];
    const { style, shelf: { library }, base, isNew, picked } = now;
    const off = !store.get().project?.writer;
    const { pinned, out, isOff } = mine();
    const bases = byName((library?.pictures ?? []).filter(({ isBase, file }) => isBase || file === base));
    const ofBase: MenuLine[] = !isNew ? [] : [
      ...bases.map((one): MenuLine => ({ text: `Khuôn chung: ${calledIn(one)}`, on: one.file === base, off, act: () => store.useBase(one.file) })),
      ...(bases.length ? [{ text: 'Không dùng khuôn chung', on: base === null, off, act: () => store.useBase(null) }] : []),
      { text: bases.length ? 'Chọn khuôn chung khác…' : 'Chọn khuôn chung…', off, act: () => chooseBase(desk, style) },
      '-',
    ];
    const another = ({ file }: Picked) => say({ pinned: pinned.filter((one) => one !== file), out: [...out, file] });
    return [
      ...ofBase,
      ...picked.slice(0, LINES).map((one): MenuLine => ({ text: `Đổi “${nameOf(one.file)}”`, note: why(one), act: () => another(one) })),
      { text: 'Chọn ảnh kèm từ kho…', act: choose },
      ...(pinned.length || out.length ? [{ text: 'Để board tự chọn lại', act: () => say({ pinned: [], out: [] }) }] : []),
      { text: 'Không kèm ảnh từ kho', on: Boolean(isOff), act: () => say({ isOff: isOff ? undefined : true }) },
    ];
  }

  const base = h('span', { class: 'prompt-base' });
  const few = h('span', { class: 'prompt-samples' });
  const more = h('span', { class: 'prompt-more small' });
  const label = h('span', { class: 'prompt-library-label' });
  /** In place of the pictures where there is no room for them. */
  const count = h('span', { class: 'prompt-library-count' });
  const el = h('button', { type: 'button', class: 'prompt-library', 'aria-haspopup': 'menu', hidden: true, onclick: () => menus.open(el, lines(), { up: true, label: 'Khuôn chung và ảnh từ kho' }) },
    base, few, more, count, label, icon('down'));
  interface Thumb { src: string; isLost: boolean }
  const thumb = (): Part<Thumb> => { const img = h('img', { alt: '', draggable: 'false' }); return { el: img, update({ src, isLost }) { showRef(img, src, isLost); } }; };

  return {
    el,
    said() {
      const said = kept.get(place(store.get()));
      const state = store.get();
      const drawnFrom = state.open && baseOf(shelfOf(state), state.open.board.id);
      if (!said || !(said.pinned.length || said.out.length || said.isOff)) return undefined;
      // What everything is drawn from goes along already.
      return { pinned: said.pinned.filter((file) => file !== drawnFrom), out: said.out, ...(said.isOff && { isOff: true as const }) };
    },
    update(state, ask, plan) {
      const style = styleOf(state);
      const shelf = shelfOf(state);
      const isNew = ask.kind !== 'again';
      const pictures = shelf.library?.pictures ?? [];
      const drawnFrom = isNew && state.open ? baseOf(shelf, state.open.board.id) : null;
      const { pinned, out, isOff } = mine();
      // Before anything is typed nothing is drawn, and what the person has chosen still goes along with whatever comes.
      const waits = isOff || plan.shots ? [] : pinned.filter((file) => file !== drawnFrom && !shelf.lost.includes(file) && pictures.some((one) => one.file === file));
      const picked = plan.samples ?? waits.map((file): Picked => ({ file, why: null }));
      now = style && { style, shelf, base: drawnFrom, isNew, picked, draws: plan.shots > 0 };
      const isThere = Boolean(picked.length || drawnFrom || (pictures.length && (pinned.length || out.length || isOff)) || (isNew && pictures.some(({ isBase }) => isBase)));
      el.hidden = !style || !isThere;
      if (!style || !isThere) return;
      const shown = (file: string): Thumb => ({ src: store.api.refUrl(style.id, file), isLost: shelf.lost.includes(file) });
      keyed(base, drawnFrom ? [shown(drawnFrom)] : [], ({ src }) => src, thumb);
      keyed(few, picked.slice(0, FEW).map(({ file }) => shown(file)), ({ src }) => src, thumb);
      base.hidden = !drawnFrom;
      few.hidden = !picked.length;
      more.hidden = picked.length <= FEW;
      setText(more, `+${picked.length - FEW}`);
      const all = picked.length + (drawnFrom ? 1 : 0);
      count.hidden = !all;
      setText(count, `${all} ảnh`);
      setText(label, all ? '' : isOff ? 'Kho: tắt' : 'Kho');
      label.hidden = all > 0;
      const title = [
        drawnFrom && `Khuôn chung “${nameOf(drawnFrom)}”: ${KEEPS.toLowerCase().replace(/\.$/, '')}`,
        picked.length > 0 && `Từ kho: ${picked.slice(0, FEW).map((one) => `“${nameOf(one.file)}” (${why(one)})`).join(', ')}${picked.length > FEW ? ` và ${picked.length - FEW} ảnh khác` : ''}`,
        !isOff && pinned.length > 0 && 'Ảnh bạn đã chọn đi kèm cả các món sau, tới khi bấm “Để board tự chọn lại”',
        !all && (isOff ? 'Không kèm ảnh nào từ kho' : 'Lần này chưa có ảnh nào từ kho đi kèm'),
      ].filter(Boolean).join('. ');
      if (el.title !== `${title}. Bấm để đổi`) { el.title = `${title}. Bấm để đổi`; el.setAttribute('aria-label', `${title}. Bấm để đổi`); }
    },
  };
}
