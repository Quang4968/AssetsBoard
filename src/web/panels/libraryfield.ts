/** The part of the style card about its library, and about the base of the board. */
import { baseOf, shelfIn, type Shelf } from '../../core/library.ts';
import { MAX_REFS } from '../../shared/types.ts';
import type { AppState, Sample, StyleSet } from '../../shared/types.ts';
import { h, keyed, setText, showRef, type Part } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { typical } from '../app/library.ts';
import { openLibrary } from './library.ts';
import { adderOf, calledIn, fileButtons, KEEPS } from './libraryadd.ts';
import { lookingOf, looks } from './looking.ts';

export interface LibraryField { el: HTMLElement; update(state: AppState, style: StyleSet | null): void }

/** Pictures that show what is in there. */
const FEW = 5;

/** Chooses what everything new on the board is drawn from. */
export function chooseBase(desk: Desk, style: StyleSet): void {
  const { open, project } = desk.store.get();
  const now = open && project && baseOf(shelfIn(project, style.id), open.board.id);
  openLibrary(desk, style.id, { title: 'Chọn khuôn chung', except: now ? [now] : [], take: (file) => desk.store.useBase(file) });
}

export function libraryField(desk: Desk): LibraryField {
  const { store } = desk;
  const adder = adderOf(desk);
  const looking = lookingOf(desk);
  let style: StyleSet | null = null;
  let last: Shelf & { few: Sample[] } = { library: null, lost: [], few: [] };

  const { all: buttons, inputs } = fileButtons('small', (files) => { if (style) adder.add(style.id, files); });
  const count = h('span');
  const how = h('p', { class: 'muted small' }, 'Thả cả bộ ảnh có sẵn của game vào đây, vài chục tới vài trăm ảnh. Mỗi lần vẽ, board tự chọn vài ảnh hợp món nhất để gửi kèm.');
  const empty = h('div', { class: 'library-empty' }, how, h('div', { class: 'library-does' }, buttons));
  const few = h('div', { class: 'library-few', 'aria-hidden': 'true' });
  const go = h('button', { type: 'button', class: 'btn small', onclick: () => { if (style) openLibrary(desk, style.id); } }, 'Mở kho');
  const some = h('div', { class: 'library-some' }, few, go);
  const line = h('span');
  const stop = h('button', { type: 'button', class: 'btn small', onclick: () => { if (adder.isAt()) adder.stop(); else looking.stop(); } }, 'Dừng');
  const says = h('p', { class: 'small library-says' }, line, stop);
  const library = h('div', { role: 'group', 'aria-label': 'Kho ảnh mẫu' }, h('div', { class: 'label refs-head' }, 'Kho ảnh mẫu', count), empty, some, says, inputs);

  const img = h('img', { alt: '', draggable: 'false' });
  const frame = h('span', { class: 'ref library-base' }, img);
  const about = h('p', { class: 'small grow' });
  const choose = h('button', { type: 'button', class: 'btn small', onclick: () => { if (style) chooseBase(desk, style); } });
  const off = h('button', { type: 'button', class: 'btn small', onclick: () => { store.useBase(null); choose.focus(); } }, 'Tắt');
  const based = h('div', { role: 'group', 'aria-label': 'Khuôn chung' }, h('div', { class: 'label' }, 'Khuôn chung'),
    h('div', { class: 'library-based' }, frame, h('div', { class: 'library-about' }, about, h('div', { class: 'library-does' }, choose, off))));

  const thumb = (src: string): Part<Sample> => ({ el: h('img', { src, alt: '', loading: 'lazy', draggable: 'false' }), update() {} });
  return {
    el: h('div', { class: 'library-block stack' }, library, based),
    update(state, next) {
      style = next;
      const { project, open } = state;
      if (!next || !project || !open) return;
      const shelf = shelfIn(project, next.id);
      const pictures = shelf.library?.pictures ?? [];
      const job = looking.job();
      const isAdding = adder.isAt();
      setText(count, pictures.length ? `${pictures.length} ảnh` : '');
      empty.hidden = pictures.length > 0 || isAdding;
      some.hidden = !pictures.length;
      keyed(few, typicalOf(shelf), ({ file }) => `${next.id}/${file}`, ({ file }) => thumb(store.api.refUrl(next.id, file)));
      for (const one of buttons) one.disabled = !project.writer;
      const mine = job?.style === next.id ? job : null;
      const words = isAdding ? state.working ?? 'Đang thêm ảnh vào kho' : mine ? looks(mine, 'kho')
        : !pictures.length ? ''
        : next.refs.length >= MAX_REFS ? 'Mỗi lần vẽ kèm được 4 ảnh, mà ảnh mẫu đã lấy 3. Bớt ảnh mẫu thì kho góp được nhiều hơn.'
        : project.writes && !pictures.some((one) => one.words.trim()) ? 'AI chưa xem kho nên board chọn theo tên file.' : '';
      says.hidden = !words;
      says.classList.toggle('muted', !mine?.app);
      setText(line, words);
      stop.hidden = !(isAdding || mine);

      const base = baseOf(shelf, open.board.id);
      const picture = pictures.find(({ file }) => file === base);
      based.hidden = !base && !pictures.some(({ isBase }) => isBase);
      frame.hidden = !base;
      const isLost = base !== null && shelf.lost.includes(base);
      if (base) showRef(img, store.api.refUrl(next.id, base), isLost);
      frame.title = picture ? calledIn(picture) : '';
      setText(about, isLost ? 'Không thấy file của khuôn chung. Chọn khuôn khác hoặc tắt khuôn chung rồi tạo ảnh.' : base ? KEEPS : 'Đang tắt.');
      about.classList.toggle('warn-text', isLost);
      setText(choose, base ? 'Đổi…' : 'Chọn…');
      off.hidden = !base;
      choose.disabled = off.disabled = !project.writer;
    },
  };

  /** The same as long as nothing has changed: it is asked with every word from the store. */
  function typicalOf(shelf: Shelf): Sample[] {
    if (last.library !== shelf.library || last.lost !== shelf.lost) last = { ...shelf, few: shelf.library ? typical(shelf.library, shelf.lost, FEW) : [] };
    return last.few;
  }
}
