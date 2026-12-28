/** Right card: the requests whose pictures have not all come, and what can be done about them. */
import { coming, shortName } from '../../core/request.ts';
import { askable, tally, type Tally } from '../../core/tally.ts';
import { listed } from '../../core/text.ts';
import type { AppState, Id } from '../../shared/types.ts';
import { h, keyed, setText, type Part } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { wayOf } from '../app/way.ts';
import { cardHead, chatButton, makeWay, type Panel } from './kit.ts';
import { again, moment, onlyMissing } from './words.ts';

export function waitingPanel(desk: Desk): Panel {
  const { store, act } = desk;
  /** Requests of this machine, the first one made comes first. */
  let own: Id[] = [];
  const all = chatButton('wide', () => void act.askAgain(own));
  const list = h('ul', { class: 'waiting-list' });
  const advice = h('p', { class: 'muted small' });
  const close = () => store.setView({ right: null });
  const el = h('section', { class: 'card waiting-card', tabindex: -1, 'aria-label': 'Yêu cầu chưa xong' },
    cardHead(h('h2', { class: 'title' }, 'Yêu cầu chưa xong'), close),
    h('div', { class: 'card-body stack' }, all.el, list, advice));

  /** The one with the keyboard is about to go. */
  let moveOn = false;
  const row = ({ request: { id } }: Tally): Part<Tally> => {
    const when = h('strong', { class: 'grow' });
    const what = h('p', { class: 'muted small' });
    const sums = h('p');
    const why = h('ul', { class: 'waiting-reasons small bad-text' });
    const where = h('p', { class: 'small waiting-note' }, 'Tạo ở máy khác nên ảnh về máy đó trước, đồng bộ project rồi mới có ở đây.');
    const spare = h('p', { class: 'small waiting-note' }, 'Món đã chốt đủ ảnh nên không cần xin lại.');
    const button = (text: string, onclick: () => void) => h('button', { type: 'button', class: 'btn small', onclick }, text);
    const repeat = button('', () => void act.askAgain([id]));
    const stop = button('Bỏ chờ', () => { moveOn = true; store.stopRequest(id); });
    const go = button('Tới ảnh', () => {
      const mine = coming(store.get().open!).filter((one) => one.request.id === id).map((one) => one.id);
      store.setView({ chosen: mine });
      makeWay(desk);
      desk.canvas.look(mine);
    });
    return {
      el: h('li', null, h('div', { class: 'waiting-head' }, when, h('span', { class: 'muted small' }, shortName(id))), what, sums, why, spare, where,
        h('div', { class: 'waiting-buttons' }, repeat, stop, go)),
      update(one) {
        const { request, items, came, waiting, failed, reasons, elsewhere } = one;
        const state = store.get();
        const { project, painter } = state;
        const isNeeded = waiting + failed > 0;
        setText(when, `Tạo lúc ${moment(request.createdAt)}, ${items.length} món`);
        setText(what, listed(items, 'món khác', 4));
        const parts = [came && `đã về ${came} ảnh`, waiting && `còn chờ ${waiting} ảnh`, failed && `lỗi ${failed} ảnh`].filter(Boolean).join(', ');
        setText(sums, parts.charAt(0).toUpperCase() + parts.slice(1));
        sums.hidden = !parts;
        spare.hidden = isNeeded || elsewhere;
        why.hidden = !reasons.length;
        keyed(why, reasons, (reason) => reason, (reason) => ({ el: h('li', null, reason), update() {} }));
        where.hidden = !elsewhere;
        // ChatGPT is at it: there is nothing to ask for.
        repeat.hidden = elsewhere || !askable([one], painter).length;
        setText(repeat, again(wayOf(state)));
        repeat.disabled = stop.disabled = !project?.writer;
      },
    };
  };

  return {
    el,
    update(state: AppState) {
      const { open, project, painter } = state;
      if (!open) return;
      const way = wayOf(state);
      const left = tally(open);
      // With the last of them the card has nothing more to say.
      if (!left.length) { close(); return; }
      own = askable(left, painter);
      all.el.hidden = own.length < 2;
      all.say(again(way, own.length), way);
      all.el.disabled = !project?.writer;
      advice.hidden = !own.length;
      setText(advice, onlyMissing(way));
      keyed(list, left, ({ request }) => request.id, row);
      if (moveOn) (list.querySelector<HTMLElement>('button:not([hidden], :disabled)') ?? el).focus();
      moveOn = false;
    },
  };
}
