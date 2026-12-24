/** What the window says over the table: what just happened, what went wrong, and an offer. The notices of the page lie under the window. */
import { h, icon, iconButton, setText } from '../app/dom.ts';

/** ms */
const TOLD = 5000;

/** A button at the end of a line. */
export interface Way { label: string; act(): void }
export interface Said {
  el: HTMLElement;
  /** For a few seconds. */
  say(text: string): void;
  /** Until it is closed. Null: it is no longer so. */
  fail(text: string | null, way?: Way): void;
  /** Until it is taken or closed. Null: it is over. */
  offer(text: string | null, way?: Way): void;
}

/** `left`: a line went away under the keyboard. */
export function windowSaid(left: () => void): Said {
  const told = h('p', { class: 'edit-told', role: 'status', hidden: true });
  let hush = 0;

  /** A line that stays, with a button for `way` and one to close it. */
  const line = (kind: 'wrong' | 'offer', role: string) => {
    const words = h('span');
    let run = () => {};
    const button = h('button', { type: 'button', class: 'btn small', onclick: () => { hide(); run(); } });
    const el = h('div', { class: `edit-line ${kind}`, role, hidden: true }, kind === 'wrong' && icon('alert'), words, button, iconButton('close', 'Đóng dòng này', () => hide()));
    const hide = () => { const hadIt = el.contains(document.activeElement); el.hidden = true; if (hadIt) left(); };
    const show = (text: string | null, way?: Way) => {
      if (text === null) { hide(); return; }
      setText(words, text);
      button.hidden = !way;
      setText(button, way?.label ?? '');
      run = way?.act ?? (() => {});
      el.hidden = false;
    };
    return { el, show };
  };
  const wrong = line('wrong', 'alert');
  const offered = line('offer', 'status');

  return {
    el: h('div', { class: 'edit-said' }, wrong.el, offered.el, told),
    say(text) {
      setText(told, text);
      told.hidden = false;
      clearTimeout(hush);
      hush = window.setTimeout(() => { told.hidden = true; }, TOLD);
    },
    fail: wrong.show, offer: offered.show,
  };
}
