/** The two bars at the top: the list and the name of the board on the left; steps back, view, open requests, export, a new version of the app and help on the right. */
import { isShown, picks } from '../../core/board.ts';
import { coming } from '../../core/request.ts';
import { tally } from '../../core/tally.ts';
import type { AppState, BoardFull, Store } from '../../shared/types.ts';
import { h, icon, iconButton, setText, type IconName } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { command, REDO } from '../app/shortcuts.ts';
import { arrangeMenu } from '../canvas/menus.ts';
import { openHelp } from './help.ts';
import type { Panel } from './kit.ts';
import { updateButton } from './update.ts';

/** What a button does and its key as well. The list opens as a list, not with the form that stood in its place. */
export const toggleList = (store: Store): void => store.setView(store.get().view.left === 'items' ? { left: null } : { left: 'items', item: null });
export const toggleExport = (store: Store): void => store.setView({ right: store.get().view.right === 'export' ? null : 'export' });

export function barsPanel(desk: Desk): Panel {
  const [names, tools] = [namesBar(desk), toolsBar(desk)];
  return {
    el: h('header', { class: 'top' }, names.el, tools.el),
    update(state) { if (state.project && state.open) { names.update(state); tools.update(state); } },
  };
}

const press = (button: HTMLButtonElement, on: boolean) => button.setAttribute('aria-pressed', String(on));
const call = (button: HTMLButtonElement, name: string, title = name) => { button.setAttribute('aria-label', name); button.title = title; };

function namesBar({ store }: Desk): Panel {
  const list = iconButton('panel', 'Danh sách món', () => toggleList(store), { title: 'Danh sách món (P)' });
  const project = h('span', { class: 'cut' });
  const board = h('b', { class: 'cut' });
  const toggle = () => store.setView({ left: store.get().view.left === 'boards' ? null : 'boards' });
  const boards = h('button', { type: 'button', class: 'icon-btn crumb', onclick: toggle }, h('span', { class: 'crumb-project muted' }, project, '/'), board);
  return {
    el: h('nav', { class: 'bar', 'aria-label': 'Món và board' }, list, boards),
    update({ project: game, open, view }: AppState) {
      const names = `${game!.name} / ${open!.board.name}`;
      setText(project, game!.name);
      setText(board, open!.board.name);
      call(boards, `${names}, đổi board`, `${names}, bấm để đổi board`);
      press(list, view.left === 'items');
      press(boards, view.left === 'boards');
    },
  };
}

function toolsBar(desk: Desk): Panel {
  const { store } = desk;
  const tool = (mark: IconName, name: string, key: string, act: () => void) => iconButton(mark, name, act, { title: `${name} (${key})` });
  const undo = tool('undo', 'Hoàn tác', command('Z'), () => store.undo());
  const redo = tool('redo', 'Làm lại', REDO, () => store.redo());
  const fit = tool('fit', 'Xem hết', 'F', () => desk.canvas.fit());
  const percent = h('button', { type: 'button', class: 'icon-btn percent', title: `Cỡ 100% (${command('0')})`, onclick: () => desk.canvas.zoomTo(1) });
  const arrange = iconButton('flow', 'Tự xếp', () => arrangeMenu(desk, arrange), { title: 'Tự xếp (A)', 'aria-haspopup': 'menu', 'aria-expanded': 'false' });
  const [waiting, files, newer] = [waitingButton(store), exportButton(store), updateButton(desk)];
  const help = iconButton('help', 'Phím tắt', () => openHelp(desk), { title: 'Phím tắt (?)', class: 'icon-btn help-button' });
  const sep = () => h('span', { class: 'sep' });

  const zoom = () => {
    const now = `${Math.round(desk.canvas.scale() * 100)}%`;
    setText(percent, now);
    percent.setAttribute('aria-label', `${now}, bấm để về 100%`);
  };
  desk.canvas.onScale(zoom);
  zoom();

  /** Something lies on the canvas and is not hidden. Not counted again while only the choice changes, as with every move of a drag. */
  const hasPictures = remembered((open: BoardFull, rejected: boolean) =>
    open.items.some(({ variants }) => variants.some((variant) => isShown(variant, rejected))) || coming(open).length > 0);
  return {
    el: h('div', { class: 'bar', role: 'group', 'aria-label': 'Công cụ' },
      h('div', { class: 'steps' }, undo, redo, sep()), fit, percent, arrange, waiting.el, sep(), files.el, newer.el, help),
    update(state: AppState) {
      const { project, open, view, canUndo, canRedo } = state;
      const isBare = !hasPictures(open!, view.rejected);
      const { writer } = project!;
      undo.disabled = !canUndo || !writer;
      redo.disabled = !canRedo || !writer;
      fit.disabled = isBare;
      arrange.disabled = isBare || !writer;
      waiting.update(state);
      files.update(state);
      newer.update(state);
    },
  };
}

/** The same answer for the same board, without working it out anew. */
function remembered<A extends unknown[], T>(work: (...args: A) => T): (...args: A) => T {
  let last: { args: A; answer: T } | null = null;
  return (...args) => {
    if (!last || args.some((arg, n) => arg !== last!.args[n])) last = { args, answer: work(...args) };
    return last.answer;
  };
}

/** Pictures that are still to come or failed. On a small window only how many. */
function waitingButton(store: Store): Panel {
  const [words, number] = [h('span', { class: 'waiting-words' }), h('span', { class: 'waiting-number' })];
  const toggle = () => store.setView({ right: store.get().view.right === 'waiting' ? null : 'waiting' });
  const el = h('button', { type: 'button', class: 'icon-btn', onclick: toggle }, icon('clock'), words, number);
  const tell = remembered((open: BoardFull) => {
    const all = tally(open);
    const sum = (what: 'waiting' | 'failed') => all.reduce((before, one) => before + one[what], 0);
    const [late, failed] = [sum('waiting'), sum('failed')];
    // Without a number it waits for pictures that nobody needs any more: they can only be given up.
    const text = [late && `Chờ ${late} ảnh`, failed && `${failed} lỗi`].filter(Boolean).join(', ') || 'Chờ ảnh';
    el.hidden = !all.length;
    el.classList.toggle('bad-text', failed > 0 && !late);
    setText(words, text);
    setText(number, String(late + failed || ''));
    call(el, `Yêu cầu chưa xong: ${text.toLowerCase()}`);
  });
  return { el, update({ open, view }) { tell(open!); press(el, view.right === 'waiting'); } };
}

/** With the number of settled pictures. */
function exportButton(store: Store): Panel {
  const count = h('span', { class: 'badge' });
  const el = h('button', { type: 'button', class: 'icon-btn', onclick: () => toggleExport(store) }, icon('export'), count);
  const tell = remembered(({ items }: BoardFull) => {
    const settled = items.reduce((sum, item) => sum + picks(item).length, 0);
    setText(count, String(settled));
    count.classList.toggle('ok', settled > 0);
    call(el, `Xuất ${settled} ảnh đã chốt`, `Xuất ảnh đã chốt (${command('E')})`);
  });
  return { el, update({ open, view }) { tell(open!); press(el, view.right === 'export'); } };
}
