/** The card on the left with the boards of the project: opening another one, making one, and what can be done with the open one. */
import type { BoardSummary } from '../../shared/types.ts';
import { h, icon, iconButton, keyed, setText, type Part } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { ask } from './ask.ts';
import { attempt, type Panel } from './kit.ts';
import { leftCard } from './leftcard.ts';

export function boardsCard(desk: Desk): Panel {
  const { store, root, menus } = desk;
  const make = () => {
    const text = ['Mỗi board giữ một bộ món, ví dụ Đồ chơi hay Nhà bếp.'];
    ask(root, { title: 'Board mới', text, field: { label: 'Tên board' }, button: 'Tạo board' }, (name) => store.createBoard(name));
  };
  const rename = () => {
    const field = { label: 'Tên board', value: store.get().open?.board.name };
    ask(root, { title: 'Đổi tên board', field, button: 'Đổi tên' }, (name) => store.renameBoard(name));
  };
  const remove = () => {
    const { open } = store.get();
    if (!open) return;
    const trash = h('span', { class: 'nowrap' }, 'asset-board/trash');
    const text = [`${open.items.length} món và ảnh của chúng chuyển vào thư mục `, trash, ' của project. Cần lại thì lấy từ đó.'];
    ask(root, { title: `Bỏ board “${open.board.name}”?`, text, button: 'Bỏ board' }, () => store.deleteBoard(open.slug));
  };

  const project = h('span', { class: 'cut' });
  const list = h('ul', { class: 'board-list', 'aria-label': 'Các board của project' });
  const create = h('button', { type: 'button', class: 'board-go', onclick: make }, icon('plus'), 'Board mới');
  const card = leftCard(desk, 'boards', 'Board', h('h2', { class: 'board-project' }, icon('folder'), project), list, h('div', { class: 'board-new' }, create));

  const row = ({ slug }: BoardSummary): Part<BoardSummary> => {
    const [name, count] = [h('span', { class: 'cut grow' }), h('span', { class: 'muted small' })];
    const go = h('button', { type: 'button', class: 'board-go', onclick: () => void attempt(store, () => store.openBoard(slug)) }, icon('board'), name, count);
    const more = iconButton('down', 'Đổi tên hoặc bỏ board này', () => {
      const off = !store.get().project?.writer;
      menus.open(more, [{ text: 'Đổi tên', icon: 'pencil', off, act: rename }, { text: 'Bỏ board', icon: 'trash', off, act: remove }]);
    }, { 'aria-haspopup': 'menu' });
    const el = h('li', { class: 'board-row', dataset: { slug } }, go, more);
    return {
      el,
      update({ name: called, items }) {
        const isOpen = store.get().open?.slug === slug;
        setText(name, called);
        go.title = called;
        setText(count, items ? `${items} món` : 'mới');
        el.classList.toggle('on', isOpen);
        if (isOpen) go.setAttribute('aria-current', 'true'); else go.removeAttribute('aria-current');
        more.hidden = !isOpen;
      },
    };
  };

  /** The board the list went to the last time. */
  let last: string | null = null;
  return {
    el: card.el,
    update(state) {
      const { project: now, open } = state;
      if (!now || !open) return;
      card.update(state);
      setText(project, now.name);
      keyed(list, now.boards, ({ slug }) => slug, row);
      create.disabled = !now.writer;
      if (open.slug !== last) list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
      last = open.slug;
    },
  };
}
