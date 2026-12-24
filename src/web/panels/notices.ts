/**
 * In the middle under the bars: what just happened, and quietly what is going on. The store lets a notice go after a while. An error, and one
 * that offers something as long as it holds, stay until they are closed.
 */
import type { AppState, Notice } from '../../shared/types.ts';
import { BY_HAND } from '../app/chat.ts';
import { h, icon, iconButton, keyed, setText, type Part } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { toCopy, type Panel } from './kit.ts';
import { offerAll } from './offer.ts';

/** On screen at once. An older one comes back when a later one goes. */
const MOST = 4;

export function noticesPanel(desk: Desk): Panel {
  const { store, act } = desk;
  const list = h('div', { class: 'notice-list', 'aria-live': 'polite' });
  const working = h('span');
  const line = h('p', { class: 'working small', role: 'status' }, h('span', { class: 'spin', 'aria-hidden': 'true' }), working);

  /** The newest one of all, and the one that was it when a card was opened or put away. */
  let [last, before] = [0, 0];
  let cards = '';

  const make = ({ id, kind, text, offersAll, undoes }: Notice): Part<Notice> => {
    const all = offersAll ? offerAll((ids) => void act.askAgain(ids)) : null;
    // A line that the clipboard did not take stands by itself, to be taken by hand.
    const [words, byHand] = text.startsWith(BY_HAND) ? [BY_HAND.trim(), text.slice(BY_HAND.length)] : [text, null];
    const el = h('div', { class: `notice ${kind}`, role: kind === 'error' ? 'alert' : undefined },
      kind === 'error' && icon('alert'),
      h('div', { class: 'notice-text' }, words, byHand && toCopy(byHand), all?.el),
      undoes && h('button', { type: 'button', class: 'btn small', onclick: () => store.undo(true) }, 'Hoàn tác'),
      (kind === 'error' || offersAll) && iconButton('close', 'Đóng thông báo', () => store.dismiss(id)));
    // The mouse leaves the keyboard where it is, e.g. in the text of the box.
    el.addEventListener('mousedown', (event) => { if ((event.target as Element).closest('button')) event.preventDefault(); });
    return {
      el,
      update() { el.classList.toggle('before', id <= before); all?.update(store.get()); },
      // The keyboard goes on to the next notice, and from the last one to the canvas.
      remove() {
        const next = el.nextElementSibling ?? el.previousElementSibling;
        if (el.contains(document.activeElement)) (next?.querySelector('button') ?? desk.canvas).focus();
      },
    };
  };

  return {
    el: h('div', { class: 'notices' }, list, line),
    update({ notices, working: what, view: { left, right } }: AppState) {
      if (cards !== `${left} ${right}`) { cards = `${left} ${right}`; before = last; }
      const shown = notices.slice(-MOST);
      keyed(list, shown, ({ id }) => String(id), make);
      const newest = shown.at(-1)?.id ?? 0;
      // Only where long ones do not fit on the page.
      if (newest > last) { last = newest; list.scrollTop = list.scrollHeight; }
      line.hidden = !what;
      setText(working, what ?? '');
    },
  };
}
