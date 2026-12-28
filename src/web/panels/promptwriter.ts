/** The row in the open box that has an AI write: the button for it with its menu, what the AI is doing or why it did not, and what is lent to it. */
import type { AppState, Writer } from '../../shared/types.ts';
import { h, icon, iconButton, setText } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import type { MenuLine } from '../app/menu.ts';
import { writerOf } from '../app/way.ts';
import { attempt } from './kit.ts';
import { openLore } from './lore.ts';
import { lentWords, WHO } from './promptwords.ts';
import type { Writing } from './promptwriting.ts';

export interface WriterRow {
  el: HTMLElement;
  /** `items`: so many of a list are ticked, null when the text is about something else. `isEmpty`: nothing was typed. */
  update(state: AppState, items: number | null, isEmpty: boolean): void;
}
interface Ways { stop(): void; /** Sends the person's words without anything written. */ sendAsIs(): void }

const nameOf = ({ id, key }: Writer): string => (id === 'chatgpt' ? 'ChatGPT trên máy này' : key === null ? `${WHO[id]}, cần khoá` : WHO[id]);

export function writerRow(desk: Desk, writing: Writing, { stop, sendAsIs }: Ways): WriterRow {
  const { store, menus } = desk;
  /** Whatever takes the place of a button that was pressed is not meant by the second half of a double click. */
  const button = (look: string, onclick: () => void, ...inside: (Node | string)[]) =>
    h('button', { type: 'button', class: look, onclick: ({ detail }: MouseEvent) => { if (detail < 2) onclick(); } }, ...inside);

  const choose = (id: Writer['id']) => attempt(store, async () => { if (await writing.unlock(id)) store.setView({ writer: id }); });
  const lines = (): MenuLine[] => {
    const { writers, view: { writesFirst } } = store.get();
    const by = writerOf(store.get());
    return [
      ...(writers ?? []).map((one): MenuLine => ({ text: nameOf(one), on: one.id === by, act: () => void choose(one.id) })), ...(writers?.length ? ['-' as const] : []),
      { text: 'Viết xong vẽ luôn', on: writesFirst, act: () => store.setView({ writesFirst: !writesFirst }) },
      { text: 'Skill và ghi nhớ dùng kèm…', act: () => openLore(desk) },
      ...(by === 'chatgpt' ? [] : [{ text: `Khoá của ${WHO[by]}…`, act: () => void attempt(store, () => writing.changeKey(by)) }]),
    ];
  };
  const label = h('span');
  const ask = button('btn small', () => writing.begin(false), icon('spark'), label);
  const more: HTMLButtonElement = iconButton('down', 'Chọn AI viết', () => menus.open(more, lines(), { up: true }), { class: 'btn small', 'aria-haspopup': 'menu' });
  const both = h('span', { class: 'prompt-ask' }, ask, more);

  const spin = h('span', { class: 'spin', 'aria-hidden': 'true' });
  const says = h('p', { class: 'muted small', 'aria-live': 'polite' });
  const halt = button('btn small', stop, 'Dừng');
  const swap = button('btn small', writing.swap);
  const lent = button('icon-btn small prompt-lent', () => openLore(desk));

  const why = h('p', { class: 'bad-text small', role: 'alert' });
  const key = button('btn small', () => {
    const { by } = writing.problem()!;
    if (by !== 'chatgpt') void attempt(store, () => writing.changeKey(by));
  });
  const anyway = button('btn small', sendAsIs);
  const wrong = h('div', { class: 'prompt-wrong' }, why, key, anyway);

  return {
    el: h('div', { class: 'prompt-writer', role: 'group', 'aria-label': 'Nhờ AI viết' }, both, spin, says, halt, swap, lent, wrong),
    update(state, items, isEmpty) {
      const by = WHO[writerOf(state)];
      const writer = state.project!.writer;
      const [job, draft, problem] = [writing.job(), writing.draft(), writing.problem()];
      both.hidden = job !== null;
      spin.hidden = halt.hidden = job === null;
      setText(label, items !== null ? `Nhờ ${by} tả${items ? ` ${items}` : ''} món` : draft ? `Nhờ ${by} viết bản khác` : `Nhờ ${by} viết rõ hơn`);
      ask.disabled = !writer || (items === null ? isEmpty : !items);
      more.disabled = !writer;
      const doing = job && (job.all ? `đang tả, ${job.done}/${job.all}` : 'đang viết…');
      setText(says, job ? `${WHO[job.by]} ${doing}` : !draft ? '' : draft.isOwn ? 'Đây là câu của bạn.' : `${WHO[draft.by]} đã viết lại.`);
      swap.hidden = !draft || job !== null;
      setText(swap, draft?.isOwn ? `Dùng câu của ${WHO[draft.by]}` : 'Lấy lại câu của tôi');
      wrong.hidden = !problem;
      setText(why, problem?.text ?? '');
      key.hidden = !problem?.isOfKey;
      setText(key, problem ? `Khoá của ${WHO[problem.by]}…` : '');
      anyway.hidden = !problem?.sends;
      setText(anyway, items === null ? 'Vẽ luôn câu của tôi' : 'Vẽ luôn, không tả thêm');
      setText(lent, lentWords(state.lore));
    },
  };
}
