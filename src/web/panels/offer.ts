/** Under a notice: the way to hand over every open request at once. The clipboard holds one line only, the one of the last request. */
import { askable, tally } from '../../core/tally.ts';
import type { AppState, Id } from '../../shared/types.ts';
import { h } from '../app/dom.ts';
import { chatButton } from './kit.ts';
import { together } from './words.ts';

export function offerAll(act: (ids: Id[]) => void): { el: HTMLElement; update(state: AppState): void } {
  let ids: Id[] = [];
  const button = chatButton('small', () => act(ids));
  const el = h('div', { class: 'offer-all' }, 'Còn yêu cầu khác chưa xong.', button.el);
  return {
    el,
    update({ open, project, can }) {
      ids = open ? askable(tally(open)) : [];
      el.hidden = ids.length < 2;
      button.el.disabled = !project?.writer;
      button.say(together(can, ids.length), can);
    },
  };
}
