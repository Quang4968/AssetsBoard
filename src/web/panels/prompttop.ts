/** Top row of the open box: the style everything is drawn in, the pictures that new versions start from, and the way to fold the box. */
import { insideOf } from '../../core/ids.ts';
import { styleRefs } from '../../core/prompt.ts';
import { namedIn } from '../../core/words.ts';
import { MAX_PICTURES } from '../../shared/types.ts';
import type { AppState, Ask, Id } from '../../shared/types.ts';
import { h, icon, iconButton, keyed, setText, type Part } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { styleOf } from '../app/state.ts';
import { fewPictures, type Found } from './promptpictures.ts';
import { styleLines } from './style.ts';

export interface TopRow {
  el: HTMLElement;
  /**
   * `found`: the pictures it starts from, none for a batch and for a new item. `part`: the file that shows which part of the only one is meant.
   * `ask` in these `words`: with it go other pictures of the board, and then not every one of the style.
   */
  update(state: AppState, found: Found[], together: boolean, part: string | null, ask: Ask, words: string): void;
}
interface Ways { fold(): void; join(together: boolean): void; /** It is about the whole picture again. */ whole(): void }

export function topRow(desk: Desk, { fold, join, whole }: Ways): TopRow {
  const { store, menus, act } = desk;
  const from = h('span', { class: 'muted small' });
  const pictures = fewPictures(store, 5);
  const way = (text: string, together: boolean) => h('button', { type: 'button', onclick: () => join(together) }, text);
  const [each, one] = [way('Từng ảnh', false), way('Gộp thành một', true)];
  const ways = h('span', { class: 'seg', role: 'group', 'aria-label': 'Cách vẽ lại' }, each, one);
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
  const style = styleButton(desk, () => menus.open(style.el, styleLines(desk), { up: true, label: 'Bộ phong cách' }));
  return {
    el: h('div', { class: 'prompt-top' }, h('div', { class: 'prompt-with' }, style.el, again), iconButton('close', 'Thu gọn (Esc)', fold)),
    update(state, found, together, part, ask, words) {
      style.update(state, alongWith(ask, words));
      again.hidden = !found.length;
      if (!found.length) return;
      const several = found.length > 1;
      setText(from, part ? 'và chỉ vẽ lại vùng khoanh:' : together && several ? 'và lấy mẫu từ:' : 'và vẽ lại từ:');
      pictures.update(part ? [] : found);
      only = several ? null : found[0]!.variant.id;
      outline.hidden = several || part !== null;
      outline.disabled = other.disabled = !state.project?.writer;
      area.hidden = part === null;
      if (part) showPart(part, (file) => store.api.pictureUrl(state.open!.slug, 'images', file));
      ways.hidden = !several;
      each.setAttribute('aria-pressed', String(!together));
      one.setAttribute('aria-pressed', String(together));
    },
  };
}

/** So many pictures of the board go along with a new one, at most: those it starts from, and those its words name. */
function alongWith(ask: Ask, words: string): number {
  const named = namedIn(words);
  if (ask.kind !== 'again') return named.length;
  const starts = ask.together ? [ask.pictures] : ask.pictures.map((id) => [id]);
  return Math.max(0, ...starts.map((from) => new Set([...from, ...named]).size)) + (ask.area ? 1 : 0);
}

const GOES = 'Bộ phong cách: ảnh mẫu và quy tắc vẽ đi kèm mọi yêu cầu';
/** The pictures of the board go first, and the style gives up some of its own for them. */
function whyLeftOut(kept: number, along: number): string {
  const rest = kept ? `chỉ gửi ${kept} ảnh mẫu đầu` : 'không gửi ảnh mẫu nào';
  return `Mỗi ảnh mới kèm được nhiều nhất ${MAX_PICTURES} ảnh. Lần này có ${along} ảnh của board nên ${rest} của bộ phong cách.`;
}

interface Ref { id: Id; file: string; goes: boolean }
function styleButton({ store }: Desk, onclick: () => void): { el: HTMLButtonElement; update(state: AppState, along: number): void } {
  const refs = h('span', { class: 'prompt-refs' });
  const name = h('span', { class: 'cut' });
  const ref = ({ id, file }: Ref): Part<Ref> => {
    const img = h('img', { src: store.api.refUrl(id, file), alt: '', draggable: 'false' });
    return { el: img, update({ goes }) { img.classList.toggle('left-out', !goes); } };
  };
  const el = h('button', { type: 'button', class: 'prompt-style', 'aria-haspopup': 'menu', onclick }, refs, name, icon('down'));
  return {
    el,
    update(state, along) {
      const style = styleOf(state);
      const kept = styleRefs(style, along).length;
      const files = style?.refs.map((file, n): Ref => ({ id: style.id, file, goes: n < kept })) ?? [];
      keyed(refs, files, ({ id, file }) => `${id}/${file}`, ref);
      const title = kept < files.length ? whyLeftOut(kept, along) : GOES;
      if (el.title !== title) el.title = title;
      refs.hidden = !files.length;
      // It names a style whose file is not here or cannot be read.
      const isLost = !style && state.open!.board.styleId !== null;
      setText(name, style?.name ?? (isLost ? 'Chọn lại phong cách' : 'Chưa chọn phong cách'));
      name.classList.toggle('warn-text', isLost);
    },
  };
}
