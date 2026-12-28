/** Right card: the style of this board, its reference pictures and its rules. And the menu that chooses a style, for this card and the box. */
import { placeIn } from '../../core/reading.ts';
import { h, icon, iconButton, setText, setValue } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import type { MenuLine } from '../app/menu.ts';
import { styleOf } from '../app/state.ts';
import { ask } from './ask.ts';
import { cardHead, type Panel } from './kit.ts';
import { libraryField } from './libraryfield.ts';
import { refsField } from './refs.ts';

const EXAMPLE = 'Ví dụ: Soft painterly illustration, warm cozy palette, light from the upper left, no heavy outline, three-quarter view.';

/** Asks for a name and makes the style. The board uses it from then on, and the keyboard is in its card. */
function newStyle({ store, root }: Desk): void {
  const field = { label: 'Tên bộ', example: 'Ví dụ: Mềm, bo tròn' };
  ask(root, { title: 'Bộ phong cách mới', text: ['Bộ mới dùng được ở mọi board của project.'], field, button: 'Tạo bộ' }, async (name) => {
    await store.createStyle(name);
    return () => {
      store.setView({ right: 'style' });
      // It may have been there already, and the button that was pressed is gone.
      root.querySelector<HTMLElement>('.style-card')?.focus();
    };
  });
}

/** Lines of the menu that says which style the board uses. */
export function styleLines(desk: Desk): MenuLine[] {
  const { store } = desk;
  const { project, open } = store.get();
  const off = !project?.writer;
  const now = open?.board.styleId;
  return [
    ...(project?.styles ?? []).map(({ id, name }): MenuLine => ({ text: name, on: id === now, off, act: () => store.setBoard({ styleId: id }) })),
    ...(project?.styles.length ? ['-' as const] : []),
    { text: 'Sửa ảnh mẫu và quy tắc', icon: 'pencil', act: () => store.setView({ right: 'style' }) },
    { text: 'Bộ mới', icon: 'plus', off, act: () => newStyle(desk) },
  ];
}

export function stylePanel(desk: Desk): Panel {
  const { store, root, menus } = desk;
  const name = h('span', { class: 'cut grow' });
  // This card is where pictures and rules are changed.
  const choose = () => menus.open(button, styleLines(desk).filter((line) => line === '-' || line.icon !== 'pencil'), { label: 'Bộ phong cách của board' });
  const button = h('button', { type: 'button', class: 'dd grow', 'aria-haspopup': 'menu', onclick: choose }, name, icon('down'));
  const renameStyle = () => {
    const style = styleOf(store.get());
    if (!style) return;
    const field = { label: 'Tên bộ', value: style.name };
    ask(root, { title: 'Đổi tên bộ phong cách', text: ['Tên mới hiện ở mọi board dùng bộ này.'], field, button: 'Đổi tên' },
      (typed) => store.editStyle(style.id, { name: typed }));
  };
  const rename = iconButton('pencil', 'Đổi tên bộ này', renameStyle);

  const rules = h('textarea', {
    class: 'field rules', id: 'style-rules', rows: 6, spellcheck: 'false', 'aria-describedby': 'style-rules-help', placeholder: EXAMPLE,
    oninput: () => { sayPlaces(); const style = styleOf(store.get()); if (style) store.editStyle(style.id, { rules: rules.value }); },
  });
  const places = h('p', { class: 'small warn-text style-places', role: 'status' });
  const sayPlaces = () => setText(places, placeIn(rules.value) ? 'AI không mở được đường dẫn hay link nên bỏ qua chỗ này. Thả ảnh hoặc cả thư mục vào khung này thì dùng được.' : '');
  const el = h('section', { class: 'card style-card', tabindex: -1, 'aria-label': 'Bộ phong cách' });
  const refs = refsField(desk, el);
  const library = libraryField(desk);
  /** The board has a style, but not one this page knows: its file is not there or cannot be read. */
  const lost = h('p', { class: 'small style-lost' }, icon('alert'),
    h('span', null, 'Không tìm thấy bộ phong cách của board này: file của nó chưa có ở đây hoặc tạm thời không đọc được.'));
  const first = h('button', { type: 'button', class: 'btn big main wide', onclick: () => newStyle(desk) }, 'Tạo bộ phong cách');
  const none = h('div', { class: 'stack' },
    h('p', { class: 'muted small' }, 'Bộ phong cách giữ ảnh mẫu và quy tắc vẽ, để mọi món ra cùng một kiểu. Board này chưa dùng bộ nào.'), first);
  const some = h('div', { class: 'stack' }, refs.el, library.el,
    h('div', null, h('label', { class: 'label', for: 'style-rules' }, 'Quy tắc vẽ, đi kèm mọi món'), rules, places,
      h('p', { class: 'muted small', id: 'style-rules-help' }, 'Viết bằng tiếng Anh thì ảnh ra đúng hơn.')),
    h('p', { class: 'muted small' }, 'Mọi board của project dùng chung các bộ này: sửa ở đây là sửa cho tất cả.'));
  const row = h('div', { class: 'style-row' }, button, rename);
  el.append(cardHead(h('h2', { class: 'title' }, 'Bộ phong cách'), () => store.setView({ right: null })),
    h('div', { class: 'card-body stack' }, lost, row, none, some));

  let shown: string | null = null;
  return {
    el,
    update(state) {
      const { project, open } = state;
      if (!project || !open) return;
      const style = styleOf(state);
      const isLost = !style && open.board.styleId !== null;
      setText(name, style?.name ?? (isLost ? 'Chọn bộ khác' : 'Chưa chọn bộ nào'));
      button.title = style?.name ?? '';
      row.hidden = !project.styles.length && !isLost;
      lost.hidden = !isLost;
      none.hidden = Boolean(style) || isLost;
      some.hidden = rename.hidden = !style;
      first.disabled = rename.disabled = !project.writer;
      rules.readOnly = !project.writer;
      refs.update(style, project.writer);
      library.update(state, style);
      if (!style) return;
      // Another style is another text, also while the keyboard is in the field.
      if (shown !== style.id) { shown = style.id; rules.value = style.rules; }
      setValue(rules, style.rules);
      sayPlaces();
    },
  };
}
