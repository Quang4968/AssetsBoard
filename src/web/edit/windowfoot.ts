/** The foot of the window: how large the picture is shown, what it lies on, and the two ways out. */
import { h, icon, setText } from '../app/dom.ts';
import { recall, remember } from '../app/prefs.ts';
import { command } from '../app/shortcuts.ts';
import { group } from './controls.ts';
import type { Size } from './tableview.ts';

/** What the picture lies on, to see how its edges stand out. The colours are in edit.css. */
const GROUNDS = [['squares', 'Nền ô caro'], ['white', 'Nền trắng'], ['grey', 'Nền xám'], ['dark', 'Nền tối']] as const;

interface Acts { fit(): void; leave(): void; keep(): void }
export interface FootState {
  size: Size;
  /** The picture is settled, so the new version takes its place. Null: it is on the board no more. */
  isSettled: boolean | null;
  canSave: boolean;
  isSaving: boolean;
}
export interface Foot { el: HTMLElement; update(state: FootState): void; zoom(scale: number): void }

/** `dialog`: carries the name of the ground. */
export function windowFoot(dialog: HTMLElement, { fit, leave, keep }: Acts): Foot {
  const zoom = h('span');
  const whole = h('button', { type: 'button', class: 'icon-btn edit-zoom', title: 'Vừa khung (F)', onclick: fit }, icon('fit'), zoom);
  const size = h('span', { class: 'edit-size muted small' });
  const choose = (at: number) => { const [name] = GROUNDS[at]!; dialog.dataset.ground = name; mark(at); return name; };
  const grounds = GROUNDS.map(([name, label], at) =>
    h('button', { type: 'button', title: label, 'aria-label': label, dataset: { ground: name }, onclick: () => remember('edit-ground', choose(at)) }));
  const row = h('div', { class: 'edit-behind', role: 'group', 'aria-label': 'Nền để soi viền' }, grounds);
  const { mark } = group(row, grounds);
  choose(Math.max(0, GROUNDS.findIndex(([name]) => name === recall('edit-ground'))));
  const becomes = h('span', { class: 'edit-becomes edit-words muted small' });
  const go = h('button', { type: 'button', class: 'btn big main', title: command('S'), disabled: true, onclick: keep });
  return {
    el: h('footer', { class: 'edit-foot' }, whole, size, row, h('span', { class: 'grow' }), becomes, h('button', { type: 'button', class: 'btn big', onclick: leave }, 'Huỷ'), go),
    update({ size: { width, height }, isSettled, canSave, isSaving }) {
      setText(size, `${width}×${height} px`);
      setText(becomes, isSettled ? 'Lưu xong, bản mới được chốt thay bản này' : isSettled === null ? 'Ảnh này không còn trên board' : 'Ảnh gốc giữ nguyên');
      go.disabled = !canSave;
      setText(go, isSaving ? 'Đang lưu' : 'Lưu thành bản mới');
    },
    zoom(scale) {
      const text = `${Math.round(scale * 100)}%`;
      setText(zoom, text);
      whole.setAttribute('aria-label', `Vừa khung, đang xem ở ${text}`);
    },
  };
}
