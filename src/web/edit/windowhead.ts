/** The head of the window: which picture it is, the way back to how it was, undo and redo. */
import { h, icon, iconButton } from '../app/dom.ts';
import { both, command } from '../app/shortcuts.ts';

interface Acts {
  /** Shows the picture as it was when the window opened, as long as it is on. */
  peek(on: boolean): void;
  undo(): void;
  redo(): void;
  leave(): void;
}
export interface Head {
  el: HTMLElement;
  /** Null: there is nothing to work on yet. */
  update(can: { undo: boolean; redo: boolean } | null): void;
  /** The picture is shown as it was, by the button or by its key. */
  peeks(on: boolean): void;
}

export function windowHead(title: string, { peek, undo, redo, leave }: Acts): Head {
  const held = ({ key }: KeyboardEvent) => key === ' ' || key === 'Enter';
  const eye = h('button', {
    type: 'button', class: 'icon-btn edit-eye', title: 'Giữ để xem ảnh lúc chưa sửa (phím \\)', 'aria-label': 'Giữ để xem ảnh gốc', 'aria-pressed': false, disabled: true,
    onpointerdown: ({ button, pointerId }: PointerEvent) => { if (!button) { eye.setPointerCapture(pointerId); peek(true); } },
    onlostpointercapture: () => peek(false), onblur: () => peek(false),
    onkeydown: (event: KeyboardEvent) => { if (held(event)) { event.preventDefault(); event.stopPropagation(); if (!event.repeat) peek(true); } },
    onkeyup: (event: KeyboardEvent) => { if (held(event)) peek(false); },
  }, icon('eye'), h('span', { class: 'edit-words' }, 'Giữ để xem ảnh gốc'));
  const back = iconButton('undo', `Hoàn tác (${command('Z')})`, undo, { disabled: true });
  const forth = iconButton('redo', `Làm lại (${both('Z')})`, redo, { disabled: true });
  return {
    el: h('header', { class: 'edit-head' }, h('h2', { class: 'title cut grow' }, title), eye, h('span', { class: 'sep' }), back, forth, iconButton('close', 'Đóng (Esc)', leave)),
    update(can) { eye.disabled = !can; back.disabled = !can?.undo; forth.disabled = !can?.redo; },
    peeks(on) { eye.setAttribute('aria-pressed', String(on)); },
  };
}
