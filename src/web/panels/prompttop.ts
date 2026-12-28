/** Top row of the open box: the style everything is drawn in, the pictures it is about and what shall come of the words, or that they are for a whole batch, and the way to fold it. */
import { insideOf } from '../../core/ids.ts';
import { baseOf } from '../../core/library.ts';
import { styleRefs } from '../../core/prompt.ts';
import { namedIn } from '../../core/words.ts';
import { MAX_PICTURES } from '../../shared/types.ts';
import type { AppState, Ask, Id } from '../../shared/types.ts';
import { h, icon, iconButton, keyed, setText, showRef, type Part } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { command } from '../app/shortcuts.ts';
import { shelfOf, styleOf } from '../app/state.ts';
import { fewPictures, type Found } from './promptpictures.ts';
import { LOT, lotWords, SHARED, SINGLE, type Goal } from './promptwords.ts';
import { styleLines } from './style.ts';

export interface TopRow {
  el: HTMLElement;
  /**
   * `found`: the chosen pictures, none for a batch. `goal`: what shall come of them. `part`: the file that shows which part of the only one is meant.
   * `ask` in these `words`: with it go other pictures of the board, and then not every one of the style. `lot`: so many items of a batch are ticked, null when it is none.
   */
  update(state: AppState, found: Found[], goal: Goal, part: string | null, ask: Ask, words: string, lot: number | null): void;
}
interface Ways { fold(): void; aim(goal: Goal): void; /** It is about the whole picture again. */ whole(): void; /** One item in place of the batch. */ single(): void }

/** `library`: what of the style goes along besides, see promptlibrary.ts. */
export function topRow(desk: Desk, { fold, aim, whole, single }: Ways, library: HTMLElement): TopRow {
  const { store, menus, act } = desk;
  const from = h('span', { class: 'muted small' });
  const pictures = fewPictures(store, 5);
  const way = (goal: Goal, text = '') => h('button', { type: 'button', onclick: () => aim(goal) }, text);
  const buttons: Record<Goal, HTMLButtonElement> = { each: way('each'), one: way('one', 'Gộp thành một'), new: way('new', 'Món mới') };
  buttons.new.title = `Một món khác cùng kiểu, ảnh đang chọn chỉ đi kèm làm mẫu (${command('Enter')})`;
  const ways = h('span', { class: 'seg', role: 'group', 'aria-label': 'Vẽ ra gì' }, Object.values(buttons));
  let only: Id | null = null;
  const circle = () => { if (only) act.edit(only, 'area'); };
  const outline = h('button', { type: 'button', class: 'btn small', title: 'Khoanh chỗ cần sửa trên ảnh, phần còn lại giữ nguyên', onclick: circle }, icon('lasso'), 'Khoanh vùng');
  const sample = h('img', { alt: 'Vùng sẽ được vẽ lại', draggable: 'false' });
  /** So small, the line around the part cannot be seen: the part itself has a colour here. */
  const spot = h('i');
  const other = h('button', { type: 'button', title: 'Chỉ vẽ lại vùng này. Bấm để khoanh vùng khác', onclick: circle }, sample, spot);
  const area = h('span', { class: 'prompt-area' }, other, iconButton('close', 'Bỏ vùng khoanh, vẽ lại cả ảnh', whole));
  const showPart = (part: string, urlOf: (file: string) => string) => {
    if (sample.getAttribute('src') === urlOf(part)) return;
    sample.src = urlOf(part);
    spot.style.setProperty('--part', `url("${urlOf(insideOf(part))}")`);
  };
  const again = h('span', { class: 'prompt-from' }, from, pictures.el, area, ways, outline);
  const [shared, rest] = [h('span', { class: 'prompt-shared' }, SHARED), h('span')];
  const count = h('span', { class: 'cut' }, LOT, shared, rest);
  const lots = h('span', { class: 'prompt-lot' }, count,
    h('button', { type: 'button', class: 'btn small', title: 'Thoát cả loạt. Chữ bạn đã gõ thêm được giữ lại, câu chung của board về như trước', onclick: single }, SINGLE));
  const style = styleButton(desk, () => menus.open(style.el, styleLines(desk), { up: true, label: 'Bộ phong cách' }));
  return {
    el: h('div', { class: 'prompt-top' }, h('div', { class: 'prompt-with' }, style.el, library, again, lots), iconButton('close', 'Thu gọn (Esc)', fold)),
    update(state, found, goal, part, ask, words, lot) {
      style.update(state, alongWith(ask, words), ask.kind !== 'again' && baseOf(shelfOf(state), state.open!.board.id) !== null);
      lots.hidden = lot === null;
      if (lot !== null) {
        count.title = lotWords(lot);
        shared.hidden = lot < 2;
        setText(rest, count.title.slice(LOT.length + (lot < 2 ? 0 : SHARED.length)));
      }
      again.hidden = !found.length;
      if (!found.length) return;
      const several = found.length > 1;
      setText(from, part ? 'và chỉ vẽ lại vùng khoanh:' : goal === 'new' || (goal === 'one' && several) ? 'và lấy mẫu từ:' : 'và vẽ lại từ:');
      pictures.update(part ? [] : found);
      only = several ? null : found[0]!.variant.id;
      outline.hidden = several || part !== null || goal === 'new';
      outline.disabled = other.disabled = !state.project?.writer;
      area.hidden = part === null;
      if (part) showPart(part, (file) => store.api.pictureUrl(state.open!.slug, 'images', file));
      ways.hidden = part !== null;
      setText(buttons.each, several ? 'Từng ảnh' : 'Bản mới');
      buttons.each.title = several ? '' : 'Bản khác của chính món này, nằm cạnh ảnh gốc';
      buttons.one.hidden = !several;
      for (const [name, button] of Object.entries(buttons)) button.setAttribute('aria-pressed', String(name === goal));
    },
  };
}

/** So many pictures of the board go along with a new one, at most: those it starts from or shall be like, and those its words name. */
function alongWith(ask: Ask, words: string): number {
  const named = namedIn(words);
  if (ask.kind !== 'again') return new Set([...named, ...(ask.kind === 'new' ? ask.like ?? [] : [])]).size;
  const starts = ask.together ? [ask.pictures] : ask.pictures.map((id) => [id]);
  return Math.max(0, ...starts.map((from) => new Set([...from, ...named]).size)) + (ask.area ? 1 : 0);
}

const GOES = 'Bộ phong cách: ảnh mẫu và quy tắc vẽ đi kèm mọi yêu cầu';
/** The pictures of the board go first, and the style gives up some of its own for them. */
function whyLeftOut(kept: number, along: number, hasBase: boolean): string {
  const rest = kept ? `chỉ gửi ${kept} ảnh mẫu đầu` : 'không gửi ảnh mẫu nào';
  return `Mỗi ảnh mới kèm được nhiều nhất ${MAX_PICTURES} ảnh. Lần này có ${hasBase ? `khuôn chung${along ? ` và ${along} ảnh của board` : ''}` : `${along} ảnh của board`} nên ${rest} của bộ phong cách.`;
}

interface Ref { src: string; goes: boolean; isLost: boolean }
function styleButton({ store }: Desk, onclick: () => void): { el: HTMLButtonElement; update(state: AppState, along: number, hasBase: boolean): void } {
  const refs = h('span', { class: 'prompt-refs' });
  const name = h('span', { class: 'cut' });
  const ref = (): Part<Ref> => {
    const img = h('img', { alt: '', draggable: 'false' });
    return { el: img, update({ src, goes, isLost }) { showRef(img, src, isLost); img.classList.toggle('left-out', !goes); } };
  };
  const el = h('button', { type: 'button', class: 'prompt-style', 'aria-haspopup': 'menu', onclick }, refs, name, icon('down'));
  return {
    el,
    update(state, along, hasBase) {
      const style = styleOf(state);
      const kept = styleRefs(style, along + Number(hasBase)).length;
      const { lost } = shelfOf(state);
      const files = style?.refs.map((file, n): Ref => ({ src: store.api.refUrl(style.id, file), goes: n < kept, isLost: lost.includes(file) })) ?? [];
      keyed(refs, files, ({ src }) => src, ref);
      const title = kept < files.length ? whyLeftOut(kept, along, hasBase) : GOES;
      if (el.title !== title) el.title = title;
      refs.hidden = !files.length;
      // It names a style whose file is not here or cannot be read.
      const isLost = !style && state.open!.board.styleId !== null;
      setText(name, style?.name ?? (isLost ? 'Chọn lại phong cách' : 'Chưa chọn phong cách'));
      name.classList.toggle('warn-text', isLost);
    },
  };
}
