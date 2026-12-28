/** What fills the page while there is no board to show: loading, a failure, or the first board to make. */
import type { AppState, BoardSummary, Project, Store } from '../../shared/types.ts';
import { h, icon, keyed, setText, type Part } from '../app/dom.ts';
import { sentence } from '../app/state.ts';
import type { Desk } from '../app/desk.ts';
import { attempt, type Panel } from './kit.ts';

export type Page = 'loading' | 'failure' | 'start' | null;
export const pageOf = ({ failure, ready, open }: AppState): Page => (failure !== null ? 'failure' : !ready ? 'loading' : open ? null : 'start');

export function pagesPanel(desk: Desk): Panel {
  const { store } = desk;
  const spin = h('span', { class: 'spin', 'aria-hidden': 'true' });
  const loading = h('div', { class: 'page-box', role: 'status' }, spin, h('p', { class: 'muted' }, 'Đang mở project'));
  const failure = failurePage(store);
  const start = startPage(store);
  const el = h('main', { class: 'page' }, loading, failure.el, start.el);
  let last: Page = null;
  return {
    el,
    update(state) {
      const page = pageOf(state);
      if (!page && el.contains(document.activeElement)) desk.canvas.focus();
      el.hidden = !page;
      loading.hidden = page !== 'loading';
      failure.el.hidden = page !== 'failure';
      start.el.hidden = page !== 'start';
      failure.update(state.failure ?? '');
      if (page === 'start' && state.project) start.update(state.project);
      if (page !== last) { if (page === 'failure') failure.focus(); else if (page === 'start') start.focus(); }
      last = page;
    },
  };
}

function failurePage(store: Store) {
  const why = h('p');
  const again = h('button', { type: 'button', class: 'btn big main', onclick: () => void attempt(store, store.start) }, icon('refresh'), 'Thử lại');
  return {
    el: h('div', { class: 'page-box', role: 'alert' },
      h('h1', null, 'Chưa mở được project'),
      why,
      h('p', { class: 'muted' }, 'Ảnh và danh sách món vẫn nằm nguyên trong project. Bấm Thử lại trước.'),
      again),
    update(sentence: string) { setText(why, sentence); },
    focus() { again.focus(); },
  };
}

const FIRST = 'Mỗi board giữ một bộ món, ví dụ Đồ chơi hay Nhà bếp: dán danh sách món, tạo ảnh, chốt bản đẹp rồi xuất ra thư mục.';
const ELSEWHERE = 'Asset Board khác đang mở project này nên ở đây chỉ xem được. Tạo board ở đó, hoặc đóng nó, kể cả cửa sổ dòng lệnh (Terminal) nếu có, rồi tạo ở đây.';

function startPage(store: Store) {
  const heading = h('h1');
  const text = h('p', { class: 'muted' });
  const name = h('input', {
    class: 'field', type: 'text', id: 'first-board', placeholder: 'Ví dụ: Đồ chơi', maxlength: 80, autocomplete: 'off', spellcheck: 'false',
  });
  const problem = h('p', { class: 'bad-text small', role: 'alert', hidden: true });
  const say = (why: string) => { setText(problem, why); problem.hidden = !why; if (why) name.focus(); };
  const make = h('button', { type: 'submit', class: 'btn big main' }, 'Tạo board');
  const submit = async (event: Event) => {
    event.preventDefault();
    const typed = name.value.trim();
    if (!typed) { say('Cần có tên.'); return; }
    say('');
    make.disabled = true;
    try { await store.createBoard(typed); name.value = ''; } catch (error) { say(sentence(error)); } finally { make.disabled = false; }
  };
  const form = h('form', { onsubmit: submit },
    h('label', { class: 'label', for: 'first-board' }, 'Tên board'), h('div', { class: 'page-row' }, name, make), problem);

  const list = h('div', { class: 'page-boards' });
  const line = ({ slug }: BoardSummary): Part<BoardSummary> => {
    const title = h('span', { class: 'cut grow' });
    const count = h('span', { class: 'muted small' });
    const el = h('button', { type: 'button', class: 'btn big', onclick: () => void attempt(store, () => store.openBoard(slug)) }, title, count);
    return { el, update(board) { setText(title, board.name); setText(count, `${board.items} món`); } };
  };
  return {
    el: h('div', { class: 'page-box' }, heading, text, list, form),
    update({ boards, writer }: Project) {
      const some = boards.length > 0;
      setText(heading, some ? 'Mở một board' : writer ? 'Tạo board đầu tiên' : 'Chưa có board nào');
      setText(text, some ? `Chọn board có sẵn${writer ? ', hoặc tạo board mới' : ''}.` : writer ? FIRST : ELSEWHERE);
      list.hidden = !some;
      form.hidden = !writer;
      keyed(list, boards, (board) => board.slug, line);
    },
    focus() { if (!form.hidden) name.focus(); },
  };
}
