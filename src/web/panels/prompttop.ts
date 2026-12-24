/** Top row of the open box: the style everything is drawn in, the pictures that new versions start from, and the way to fold the box. */
import type { AppState, Id } from '../../shared/types.ts';
import { h, icon, iconButton, keyed, setText, type Part } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { styleOf } from '../app/state.ts';
import { fewPictures, type Found } from './promptpictures.ts';
import { styleLines } from './style.ts';

export interface TopRow {
  el: HTMLElement;
  /** `found`: the pictures it starts from, none for a batch and for a new item. */
  update(state: AppState, found: Found[], together: boolean): void;
}
interface Ways { fold(): void; join(together: boolean): void }

export function topRow(desk: Desk, { fold, join }: Ways): TopRow {
  const { store, menus } = desk;
  const from = h('span', { class: 'muted small' });
  const pictures = fewPictures(store, 5);
  const way = (text: string, together: boolean) => h('button', { type: 'button', onclick: () => join(together) }, text);
  const [each, one] = [way('Từng ảnh', false), way('Gộp thành một', true)];
  const ways = h('span', { class: 'seg', role: 'group', 'aria-label': 'Cách vẽ lại' }, each, one);
  const again = h('span', { class: 'prompt-from' }, from, pictures.el, ways);
  const style = styleButton(desk, () => menus.open(style.el, styleLines(desk), { up: true, label: 'Bộ phong cách' }));
  return {
    el: h('div', { class: 'prompt-top' }, h('div', { class: 'prompt-with' }, style.el, again), iconButton('close', 'Thu gọn (Esc)', fold)),
    update(state, found, together) {
      style.update(state);
      again.hidden = !found.length;
      if (!found.length) return;
      const several = found.length > 1;
      setText(from, together && several ? 'và lấy mẫu từ:' : 'và vẽ lại từ:');
      pictures.update(found);
      ways.hidden = !several;
      each.setAttribute('aria-pressed', String(!together));
      one.setAttribute('aria-pressed', String(together));
    },
  };
}

function styleButton({ store }: Desk, onclick: () => void): { el: HTMLButtonElement; update(state: AppState): void } {
  const refs = h('span', { class: 'prompt-refs' });
  const name = h('span', { class: 'cut' });
  const ref = ({ id, file }: { id: Id; file: string }): Part<unknown> =>
    ({ el: h('img', { src: store.api.refUrl(id, file), alt: '', draggable: 'false' }), update() {} });
  const title = 'Bộ phong cách: ảnh mẫu và quy tắc vẽ đi kèm mọi yêu cầu';
  return {
    el: h('button', { type: 'button', class: 'prompt-style', 'aria-haspopup': 'menu', title, onclick }, refs, name, icon('down')),
    update(state) {
      const style = styleOf(state);
      const files = style?.refs.map((file) => ({ id: style.id, file })) ?? [];
      keyed(refs, files, ({ id, file }) => `${id}/${file}`, ref);
      refs.hidden = !files.length;
      // It names a style whose file is not here or cannot be read.
      const isLost = !style && state.open!.board.styleId !== null;
      setText(name, style?.name ?? (isLost ? 'Chọn lại phong cách' : 'Chưa chọn phong cách'));
      name.classList.toggle('warn-text', isLost);
    },
  };
}
