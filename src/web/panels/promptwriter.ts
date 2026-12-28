/** The row in the open box that has an AI write: the button for it with its menu, what the AI is doing or why it did not, and what is lent to it. */
import type { AppState } from '../../shared/types.ts';
import { h, icon, iconButton, setText } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import type { MenuLine } from '../app/menu.ts';
import { shelfOf, styleOf } from '../app/state.ts';
import { writerOf } from '../app/way.ts';
import { attempt } from './kit.ts';
import { openLore } from './lore.ts';
import { doing, lacksStyle, lentWords, WHO, withWay, wroteIn } from './promptwords.ts';
import type { Writing } from './promptwriting.ts';

export interface WriterRow {
  el: HTMLElement;
  /** `items`: so many of a list are ticked, null when the text is about something else. `isEmpty`: nothing was typed that an AI can go by. `sees`: the AI gets pictures of the board to see. */
  update(state: AppState, now: { items: number | null; isEmpty: boolean; sees: boolean }): void;
}
interface Ways { stop(): void; /** Sends the person's words without anything written. */ sendAsIs(): void }

export function writerRow(desk: Desk, writing: Writing, { stop, sendAsIs }: Ways): WriterRow {
  const { store, menus } = desk;
  /** Whatever takes the place of a button that was pressed is not meant by the second half of a double click. */
  const button = (look: string, onclick: () => void, ...inside: (Node | string)[]) =>
    h('button', { type: 'button', class: look, onclick: ({ detail }: MouseEvent) => { if (detail < 2) onclick(); } }, ...inside);

  const lines = (): MenuLine[] => {
    const { writers, view: { writesFirst } } = store.get();
    const by = writerOf(store.get());
    return [
      ...(writers ?? []).map((one): MenuLine => ({
        text: withWay(one), on: one.id === by, act: () => { if (one.id === 'chatgpt' || one.way) store.setView({ writer: one.id }); else void writing.link(one.id); },
      })),
      ...(writers?.length ? ['-' as const] : []),
      { text: 'Viết xong vẽ luôn', on: writesFirst, act: () => store.setView({ writesFirst: !writesFirst }) },
      { text: 'Skill và ghi nhớ dùng kèm…', act: () => openLore(desk) },
      ...(by === 'chatgpt' ? [] : [{ text: `Cách nối ${WHO[by]}…`, act: () => void writing.link(by) }]),
    ];
  };
  const label = h('span');
  const ask = button('btn small', () => writing.begin(false), icon('spark'), label);
  const more: HTMLButtonElement = iconButton('down', 'Chọn AI viết', () => menus.open(more, lines(), { up: true }), { class: 'btn small', 'aria-haspopup': 'menu' });
  const both = h('span', { class: 'prompt-ask' }, ask, more);

  const spin = h('span', { class: 'spin', 'aria-hidden': 'true' });
  const says = h('p', { class: 'muted small', 'aria-live': 'polite' });
  const again = button('btn small', () => void attempt(store, () => store.stepTo('claude', 'open')), 'Mở lại Claude');
  const halt = h('span', { class: 'prompt-halt' }, again, button('btn small', stop, 'Dừng'));
  const swap = button('btn small', writing.swap);
  const lent = button('icon-btn small prompt-lent', () => openLore(desk));

  const why = h('p', { class: 'bad-text small', role: 'alert' });
  const link = button('btn small', () => {
    const { by } = writing.problem()!;
    if (by !== 'chatgpt') void writing.link(by);
  });
  const anyway = button('btn small', sendAsIs);
  const wrong = h('div', { class: 'prompt-wrong' }, why, link, anyway);

  return {
    el: h('div', { class: 'prompt-writer', role: 'group', 'aria-label': 'Nhờ AI viết' }, both, spin, says, halt, swap, lent, wrong),
    update(state, { items, isEmpty, sees }) {
      const by = WHO[writerOf(state)];
      const { writer, styles } = state.project!;
      const style = styleOf(state);
      const [job, draft, problem] = [writing.job(), writing.draft(), writing.problem()];
      // Beside the reason why nothing was written it would pass for that.
      const lacks = problem || sees || (items === null ? isEmpty : !items) ? '' : lacksStyle(writerOf(state), style, state.open!.board.styleId !== null, shelfOf(state).library);
      both.hidden = job !== null;
      spin.hidden = halt.hidden = job === null;
      setText(label, items !== null ? `Nhờ ${by} tả${items ? ` ${items}` : ''} món` : draft ? `Nhờ ${by} viết bản khác` : `Nhờ ${by} viết rõ hơn`);
      ask.title = items === null ? '' : 'Viết mô tả của từng món vào bảng, câu ở trên giữ nguyên';
      ask.disabled = !writer || (items === null ? isEmpty : !items);
      more.disabled = !writer;
      again.hidden = !job?.app;
      // There the person has something to do.
      says.classList.toggle('muted', !['away', 'sent'].includes(job?.app ?? ''));
      setText(says, job ? doing(job) : !draft ? lacks : draft.isOwn ? 'Đây là câu của bạn.' : wroteIn(draft, style, styles));
      says.title = says.textContent;
      swap.hidden = !draft || job !== null;
      setText(swap, draft?.isOwn ? `Dùng câu của ${WHO[draft.by]}` : 'Lấy lại câu của tôi');
      wrong.hidden = !problem;
      setText(why, problem?.text ?? '');
      link.hidden = !problem?.isOfLink;
      setText(link, problem ? `Cách nối ${WHO[problem.by]}…` : '');
      anyway.hidden = !problem?.sends;
      setText(anyway, items === null ? 'Vẽ luôn câu của tôi' : 'Vẽ luôn, không tả thêm');
      setText(lent, lentWords(state.lore));
    },
  };
}
