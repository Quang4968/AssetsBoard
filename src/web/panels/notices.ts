/**
 * In the middle under the bars: what just happened, and quietly what is going on. The store lets a notice go after a while. An error, and one
 * that offers something as long as it holds, stay until they are closed.
 */
import { lacking } from '../../core/missing.ts';
import type { AppState, Arrangement, Notice } from '../../shared/types.ts';
import { BY_HAND } from '../app/chat.ts';
import { h, icon, iconButton, keyed, setText, type Part } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { folderLine } from './folder.ts';
import { toCopy, type Panel } from './kit.ts';
import { offerAll } from './offer.ts';

/** On screen at once. An older one comes back when a later one goes. */
const MOST = 4;
/** Buttons in one of them, with the one that closes it. What is left out can be done with a key, or in the folder itself. */
const BUTTONS = 2;

export function noticesPanel(desk: Desk): Panel {
  const { store, act } = desk;
  const list = h('div', { class: 'notice-list', 'aria-live': 'polite' });
  const working = h('span');
  const line = h('p', { class: 'working small', role: 'status' }, h('span', { class: 'spin', 'aria-hidden': 'true' }), working);

  /**
   * The newest one of all, and the one that was it when the card that is there now was opened: up to that one they lie under the card. Without a
   * card none of them lies under anything, also not under the open box.
   */
  let [last, before] = [0, 0];
  let cards = '';

  const button = (label: string, onclick: () => void) => h('button', { type: 'button', class: 'btn small', onclick }, label);
  /** Opens the folder, or gives its path to take along where nothing can open one. */
  const wayTo = (folder: string): { button?: HTMLElement; line?: HTMLElement } => {
    const { can, project } = store.get();
    if (can.reveal || project?.opens) return { button: button('Mở thư mục', () => store.reveal(folder)) };
    const line = folderLine(desk);
    line.update(folder);
    return { line: line.el };
  };

  /** The board goes on being put in order by itself, only not this time. */
  const goOn = (order: Arrangement) => { store.setBoard({ order }); store.notify('info', 'Lần tạo ảnh sau canvas lại tự xếp.'); };

  const make = ({ id, kind, text, offersAll, undoes, putsBack, staysPut, folder, restores }: Notice): Part<Notice> => {
    const stays = kind === 'error' || offersAll === true;
    const all = offersAll ? offerAll((ids) => void act.askAgain(ids)) : null;
    const room = BUTTONS - Number(stays) - Number(all !== null);
    const undo = undoes && room > 0 && button('Hoàn tác', () => store.undo(true));
    const way = folder && room > (undo ? 1 : 0) ? wayTo(folder) : {};
    const order = putsBack ? button('Trả về chỗ cũ', () => desk.canvas.putBack(true)) : staysPut && button('Vẫn tự xếp', () => { store.dismiss(id); goOn(staysPut); });
    const restore = restores && room > 0 && button('Khôi phục ảnh', () => void act.restore(restores));
    // A line that the clipboard did not take stands by itself, to be taken by hand.
    const [words, byHand] = text.startsWith(BY_HAND) ? [BY_HAND.trim(), text.slice(BY_HAND.length)] : [text, null];
    const el = h('div', { class: `notice ${kind}`, role: kind === 'error' ? 'alert' : undefined },
      kind === 'error' && icon('alert'),
      h('div', { class: 'notice-text', ...(kind === 'error' && { title: words }) }, words, byHand && toCopy(byHand), all?.el, way.line), undo, order, way.button, restore,
      stays && iconButton('close', 'Đóng thông báo', () => store.dismiss(id)));
    // The mouse leaves the keyboard where it is, e.g. in the text of the box.
    el.addEventListener('mousedown', (event) => { if ((event.target as Element).closest('button')) event.preventDefault(); });
    return {
      el,
      update() {
        const { open, project } = store.get();
        el.classList.toggle('before', id <= before);
        all?.update(store.get());
        if (!restore) return;
        restore.hidden = !(open && lacking(open, restores).some(({ missing }) => missing.original));
        restore.disabled = !project?.writer;
      },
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
      if (cards !== `${left} ${right}`) { cards = `${left} ${right}`; before = left || right ? last : 0; }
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
