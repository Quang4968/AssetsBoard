/** The reference pictures of a style: shown, removed, and added by click, drop or paste. */
import { MAX_REFS, type Id, type StyleSet } from '../../shared/types.ts';
import { h, icon, iconButton, isPicture, isWriting, keyed, setText, showRef, type Part } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { goesOn } from '../app/byhand.ts';
import { filesIn, hasFolder, named } from '../app/dropped.ts';
import { attempt } from './kit.ts';
import { adderOf } from './libraryadd.ts';

/** Without a style no picture is taken. */
export interface Refs { el: HTMLElement; update(style: StyleSet | null, writer: boolean): void }

/** `zone`: the card that takes dropped pictures, and pasted ones while the keyboard is in it. */
export function refsField(desk: Desk, zone: HTMLElement): Refs {
  const { store } = desk;
  let style: StyleSet | null = null;
  let writer = false;

  /** The store says what it cannot use. What finds no room here goes into the library. */
  const add = (files: File[]) => {
    const id = style?.id;
    if (!id || !writer || !files.length) return;
    const free = Math.max(0, MAX_REFS - style!.refs.length);
    const [first, rest] = [files.slice(0, free), files.slice(free)];
    if (first.length) void attempt(store, () => store.addRefs(id, first));
    if (!rest.length) return;
    // Whoever drops two hundred files without their folder can stop that as well.
    store.notify('info', goesOn(rest.length, files.length));
    adderOf(desk).add(id, named(rest));
  };

  const input = h('input', {
    type: 'file', accept: 'image/*', multiple: true, hidden: true, class: 'refs-input', 'aria-label': 'Chọn ảnh mẫu',
    onchange: () => { add([...(input.files ?? [])]); input.value = ''; },
  });
  const plus = iconButton('plus', 'Thêm ảnh mẫu', () => input.click(), { class: 'ref ref-add' });
  const pictures = h('div', { class: 'refs-list' });
  const count = h('span');
  const warning = h('p', { class: 'small refs-none' }, icon('alert'),
    h('span', null, 'Chưa có ảnh mẫu nên các món dễ lệch phong cách nhau. Thêm vài ảnh đã có của game.'));
  const how = h('p', { class: 'muted small' }, 'Bấm dấu cộng, thả hoặc dán ảnh. Ảnh trên canvas thì bấm chuột phải, chọn Dùng làm ảnh mẫu.');

  const brings = (event: DragEvent) => writer && style !== null && Boolean(event.dataTransfer?.types.includes('Files'));
  // Every part of the card that is passed says enter and leave: the pointer is gone when as many were left as entered.
  let inside = 0;
  const mark = (by: number) => { inside = by ? Math.max(0, inside + by) : 0; zone.classList.toggle('dropping', inside > 0); };
  const drag = (name: 'dragenter' | 'dragleave' | 'dragover' | 'drop', act: (data: DataTransfer) => void) =>
    zone.addEventListener(name, (event) => { if (!brings(event)) return; event.preventDefault(); event.stopPropagation(); act(event.dataTransfer!); });
  drag('dragenter', () => mark(1));
  drag('dragleave', () => mark(-1));
  drag('dragover', (data) => { data.dropEffect = 'copy'; });
  drag('drop', (data) => {
    mark(0);
    const { id } = style!;
    // Nobody drops a folder for the sake of three pictures.
    if (hasFolder(data)) void filesIn(data).then((files) => adderOf(desk).add(id, files)); else add([...data.files]);
  });

  zone.addEventListener('paste', (event) => {
    const data = event.clipboardData!;
    const files = [...data.files].filter((file) => file.type.startsWith('image/'));
    if (!style || !files.length || !isPicture(data) || (isWriting(event.target) && data.getData('text/plain'))) return;
    event.preventDefault();
    add(files);
  });

  const picture = (file: string): Part<{ id: Id; file: string; place: number; isLost: boolean }> => {
    const img = h('img', { alt: '', draggable: 'false' });
    const remove = iconButton('close', '', () => {
      if (!style) return;
      const { id } = style;
      void attempt(store, () => store.removeRef(id, file));
      plus.hidden = false;
      plus.focus();
    }, { class: 'icon-btn ref-remove' });
    return {
      el: h('div', { class: 'ref' }, img, remove),
      update({ id, place, isLost }) {
        showRef(img, store.api.refUrl(id, file), isLost);
        img.alt = `Ảnh mẫu ${place}`;
        remove.title = `Bỏ ảnh mẫu ${place}`;
        remove.setAttribute('aria-label', remove.title);
        remove.hidden = !writer;
      },
    };
  };

  return {
    el: h('div', { class: 'refs-block', role: 'group', 'aria-label': 'Ảnh mẫu' },
      h('div', { class: 'label refs-head' }, 'Ảnh mẫu', count), h('div', { class: 'refs' }, pictures, plus, input), warning, how),
    update(next, canWrite) {
      style = next;
      writer = canWrite;
      if (!next) return;
      const { id, refs } = next;
      const full = refs.length >= MAX_REFS;
      const lost = store.get().project?.lost[id] ?? [];
      setText(count, `${refs.length}/${MAX_REFS}, luôn đi kèm`);
      keyed(pictures, refs.map((file, n) => ({ id, file, place: n + 1, isLost: lost.includes(file) })), (ref) => `${ref.id}/${ref.file}`, (ref) => picture(ref.file));
      plus.hidden = how.hidden = !writer || full;
      // With a library some of that go along.
      warning.hidden = refs.length > 0 || (store.get().project?.libraries.some((one) => one.id === id && one.pictures.length > 0) ?? false);
    },
  };
}
