/** The form of one item, in the place of the list. What is typed is saved at once; what cannot be used goes back as soon as its field is left. */
import { isShown, statusOf } from '../../core/board.ts';
import { LIMITS } from '../../core/defaults.ts';
import type { AppState, Id, Item, Variant } from '../../shared/types.ts';
import { nameOf } from '../app/choose.ts';
import { h, icon, keyed, setText, setValue, type Child, type Part } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { giveWay } from './leftcard.ts';

export interface ItemForm {
  el: HTMLElement;
  /** `item`: null while the list is shown. */
  update(state: AppState, item: Item | null): void;
  /** The keyboard goes to the name, all of it selected, or to the code when that alone is missing. */
  focus(): void;
}

type Field = 'name' | 'note' | 'code' | 'size' | 'wanted' | 'start';
const LABELS: Record<Field, string> = {
  name: 'Tên', note: 'Mô tả', code: 'Mã', size: 'Cỡ khi xuất (px)', wanted: 'Số ảnh cần', start: 'Số file bắt đầu',
};
const FIELDS = Object.keys(LABELS) as Field[];

/** What stands in a field the way the item keeps it; undefined when it cannot be used. */
export function valueOf(field: Field, typed: string): string | number | null | undefined {
  const text = typed.trim();
  if (field === 'name') return text || undefined;
  if (field === 'note' || field === 'code') return text;
  if (field === 'size' && !text) return null;
  const [least, most] = LIMITS[field];
  return /^\d+$/.test(text) && Number(text) >= least && Number(text) <= most ? Number(text) : undefined;
}

/** Said when a text went back to what it was. */
export function reasonOf(field: Field): string {
  if (field !== 'size' && field !== 'wanted' && field !== 'start') return 'Món cần có tên nên vẫn giữ tên cũ.';
  const [least, most] = LIMITS[field];
  const name = field === 'size' ? 'Cỡ' : LABELS[field];
  return `${name} phải từ ${least} đến ${most}${field === 'size' ? ' hoặc để trống' : ''} nên vẫn giữ như cũ.`;
}

export function itemForm(desk: Desk): ItemForm {
  const { store, act } = desk;
  let shown: Item | null = null;
  /** The field somebody is in, what stood in it before, and what was saved from it last. */
  let entered: { id: Id; field: Field; before: Item[Field]; saved: Item[Field] } | null = null;

  const put = (id: Id, field: Field, value: Item[Field]) => store.editItem(id, { [field]: value });
  const textOf = (value: Item[Field]) => String(value ?? '');
  const say = (text: string) => { setText(problem, text); problem.hidden = !text; };
  const grow = () => { note.dataset.text = inputs.note.value; };

  const enter = (field: Field) => {
    if (shown && !inputs[field].readOnly && entered?.field !== field) entered = { id: shown.id, field, before: shown[field], saved: shown[field] };
  };
  const type = (field: Field) => {
    grow();
    say('');
    const value = valueOf(field, inputs[field].value);
    if (!shown || value === undefined) return;
    put(shown.id, field, value);
    if (entered) entered.saved = value;
  };
  /** False when the text went back to what it was. */
  const leave = (): boolean => {
    if (!entered) return true;
    const { id, field, saved } = entered;
    const typed = inputs[field].value;
    const value = valueOf(field, typed);
    // Another window may have written there meanwhile, and the text in the field was left alone.
    const item = store.get().open?.items.find((one) => one.id === id);
    const before = item && item[field] !== saved ? item[field] : entered.before;
    entered = null;
    inputs[field].value = textOf(value === undefined ? before : item ? item[field] : value);
    grow();
    if (value !== undefined) return true;
    // The letters on the way to an empty field were saved one by one, so it is not enough to leave it alone.
    put(id, field, before);
    // It was like that from the start: an item may come without a name.
    if (typed === textOf(before)) return true;
    say(reasonOf(field));
    return false;
  };

  const input = (field: Field) => {
    const isNumber = field === 'size' || field === 'wanted' || field === 'start';
    const props = {
      id: `item-${field}`, autocomplete: 'off', spellcheck: 'false', oninput: () => type(field), onfocus: () => enter(field),
      // Another window came to the front: the person is still in the field.
      onblur: () => { if (document.activeElement !== inputs[field]) leave(); },
    };
    // Not type="number": there a wheel over the field changes what stands in it.
    const placeholder = field === 'size' ? 'Giữ nguyên' : undefined;
    return field === 'note' ? h('textarea', { ...props, rows: 1 })
      : h('input', { ...props, class: 'field', type: 'text', inputmode: isNumber ? 'numeric' : undefined, placeholder });
  };
  const inputs = Object.fromEntries(FIELDS.map((field) => [field, input(field)])) as Record<Field, HTMLInputElement | HTMLTextAreaElement>;
  const note = h('div', { class: 'grows' }, inputs.note);
  const labelled = (field: Field) =>
    h('div', { class: `item-${field}` }, h('label', { class: 'label', for: `item-${field}` }, LABELS[field]), field === 'note' ? note : inputs[field]);
  const problem = h('p', { class: 'item-problem small bad-text', role: 'alert', hidden: true });

  /** A way out of the form. With the pointer the keyboard goes to the canvas; else it stays in this card, at the row of the item. */
  const wayOut = (text: Child[], look: string, act: () => void) =>
    h('button', { type: 'button', class: look, onclick: ({ detail }: MouseEvent) => { if (detail) desk.canvas.focus(); act(); } }, text);
  const back = () => { leave(); store.setView({ item: null }); };
  const sum = h('p', { class: 'muted small' });
  const pictures = h('div', { class: 'item-shots' });
  const picture = ({ id }: Variant): Part<Variant> => {
    const img = h('img', { alt: '', decoding: 'async', draggable: 'false' });
    const go = (event: MouseEvent) => { store.setView({ chosen: [id] }); desk.canvas.look([id], 1.4); giveWay(desk, event.detail > 0); };
    const el = h('button', { type: 'button', class: 'item-shot', onclick: go }, img);
    return {
      el,
      update({ file, state }) {
        const { open } = store.get();
        const src = store.api.pictureUrl(open!.slug, 'thumbs', file);
        if (img.getAttribute('src') !== src) img.src = src;
        const name = `Bản ${shown!.variants.findIndex((one) => one.id === id) + 1}${{ new: '', picked: ', đã chốt', rejected: ', đã bỏ' }[state]}`;
        el.title = name;
        el.setAttribute('aria-label', name);
        el.classList.toggle('picked', state === 'picked');
        el.classList.toggle('rejected', state === 'rejected');
      },
    };
  };
  const more = h('button', { type: 'button', class: 'btn wide', onclick: () => { if (shown) desk.prompt.many([shown.id]); } }, 'Tạo ảnh cho món này');
  const remove = wayOut(['Xoá món này'], 'btn wide', () => { if (shown) act.remove(shown.id); });

  const el = h('div', { class: 'item-form', role: 'group' },
    h('header', { class: 'item-back' }, wayOut([icon('left'), 'Danh sách món'], 'icon-btn', back)),
    h('div', { class: 'item-fields' }, FIELDS.map(labelled), problem),
    h('div', { class: 'item-made' }, sum, pictures, more, remove));
  el.addEventListener('keydown', (event) => {
    const field = event.key === 'Enter' && event.target instanceof HTMLInputElement ? event.target : null;
    if (event.isComposing || !(field || event.key === 'Escape')) return;
    event.preventDefault();
    event.stopPropagation();
    // Whoever is done with a text that cannot be used stays to read why.
    if (field && !leave()) { field.blur(); field.focus(); field.select(); } else back();
  });

  return {
    el,
    focus() { const { name, code } = inputs; const first = name.value && !code.value ? code : name; first.focus(); first.select(); },
    update({ open, view, project }, item) {
      const isOther = item?.id !== shown?.id;
      // Whatever stood in the way of the field is over with it.
      if (isOther) { leave(); say(''); }
      shown = item;
      if (!item || !open) return;
      for (const field of FIELDS) {
        const value = textOf(item[field]);
        if (isOther) inputs[field].value = value; else setValue(inputs[field], value);
        inputs[field].readOnly = !project?.writer;
      }
      grow();
      more.disabled = remove.disabled = !project?.writer;
      el.setAttribute('aria-label', `Sửa ${nameOf(item)}`);
      const there = item.variants.filter((variant) => isShown(variant, view.rejected));
      const { waiting } = statusOf(open, item);
      const waits = waiting ? `chờ ${waiting} ảnh` : '';
      setText(sum, there.length ? [`${there.length} ảnh trên canvas`, waits].filter(Boolean).join(', ') : waits ? `Đang ${waits}` : 'Chưa có ảnh');
      pictures.hidden = !there.length;
      keyed(pictures, there, ({ id }) => id, picture);
    },
  };
}
