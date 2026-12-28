/** Lists of the export card: what stands in the way, what is worth a look, and the files it will write. */
import { isSmall } from '../../core/export.ts';
import type { BoardFull, ExportLine, ExportPlan, Id, Item } from '../../shared/types.ts';
import { h, icon, keyed, setText, type Part } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { makeWay } from './kit.ts';
import { spelled } from './pattern.ts';

export interface PlanList { el: HTMLElement; update(plan: ExportPlan, open: BoardFull): void }

/** Closer than its own size: the picture is what the person wants to see now. */
const NEAR = 1.4;

function goTo(desk: Desk, picture: Id): void {
  desk.store.setView({ chosen: [picture] });
  makeWay(desk);
  desk.canvas.look([picture], NEAR);
}

/** One line for each file, with its picture. A click goes to that picture on the canvas. */
export function fileList(desk: Desk): PlanList {
  const { store } = desk;
  const list = h('ul', { class: 'files', 'aria-label': 'Các file sẽ ghi' });
  const line = ({ line: { variantId } }: { line: ExportLine }): Part<{ line: ExportLine; item?: Item; thumb: string }> => {
    const go = () => goTo(desk, variantId);
    // The browser has a sign of its own for a picture that is not there.
    const img = h('img', { alt: '', loading: 'lazy', decoding: 'async', draggable: 'false', onerror: () => { img.style.visibility = 'hidden'; } });
    const [file, name, px] = [h('span', { class: 'cut' }), h('span', { class: 'cut muted' }), h('span')];
    const size = h('span', { class: 'file-size muted' }, icon('alert'), px);
    const button = h('button', { type: 'button', class: 'file', onclick: go }, img, h('span', { class: 'file-text' }, file, name), size);
    return {
      el: h('li', null, button),
      update({ line: { file: as, size: asked, longest }, item, thumb }) {
        if (img.getAttribute('src') !== thumb) { img.style.visibility = ''; img.src = thumb; }
        const small = isSmall({ size: asked, longest });
        setText(file, as);
        setText(name, item?.name ?? '');
        setText(px, `${longest} px`);
        size.classList.toggle('warn-text', small);
        button.title = [as, item?.name, small && `Cỡ đã ghi là ${asked} px`].filter(Boolean).join('\n');
      },
    };
  };
  return {
    el: list,
    update({ lines }, open) {
      const items = new Map(open.items.map((item) => [item.id, item]));
      const thumb = (item: Item | undefined, id: string) => {
        const picture = item?.variants.find((variant) => variant.id === id);
        return picture ? store.api.pictureUrl(open.slug, 'thumbs', picture.file) : '';
      };
      list.hidden = !lines.length;
      const all = lines.map((one) => { const item = items.get(one.itemId); return { line: one, item, thumb: thumb(item, one.variantId) }; });
      keyed(list, all, ({ line: { itemId, variantId } }) => `${itemId}/${variantId}`, line);
    },
  };
}

const KINDS = {
  problems: { title: 'Cần sửa trước khi xuất', way: 'Sửa món' },
  hints: { title: 'Nên xem lại', way: 'Tới món' },
};

/**
 * Sentences about the export, each with a way to the item it is about. Problems stop it: they are about what is written in the form of the
 * item, or about a picture whose file is missing. Hints do not, and are about its pictures.
 */
export function noteList(desk: Desk, kind: keyof typeof KINDS): PlanList {
  const { store, act } = desk;
  const { title, way } = KINDS[kind];
  const list = h('ul');
  const el = h('div', { class: `notes ${kind}`, role: 'group', 'aria-label': title }, h('strong', null, icon('alert'), title), list);
  /** The form takes the keyboard as it opens. It may stand there already, so the list comes first. */
  const edit = (item: Id) => { store.setView({ left: 'items', item: null }); queueMicrotask(() => store.setView({ item })); };
  const go = (item: Item) => { if (kind === 'problems') edit(item.id); else { act.show(item.id); makeWay(desk); } };
  const line = (): Part<{ text: string; item?: Item; picture?: Id }> => {
    let item: Item | undefined;
    let picture: Id | undefined;
    const text = h('span');
    const show = h('button', { type: 'button', class: 'link', onclick: () => { if (picture) goTo(desk, picture); else if (item) go(item); } });
    return {
      el: h('li', null, text, ' ', show),
      update(note) {
        ({ item, picture } = note);
        const label = picture ? 'Tới ảnh' : way;
        setText(text, spelled(note.text));
        setText(show, label);
        show.hidden = !item;
        show.setAttribute('aria-label', `${label} ${item?.name ?? ''}`);
      },
    };
  };
  return {
    el,
    update(plan, open) {
      // Without a settled picture there is one problem, and the card says it in its own place.
      const notes = plan.lines.length ? plan[kind] : [];
      el.hidden = !notes.length;
      // Two items may have one name, and their pictures the same sentence.
      keyed(list, notes.map(({ text, itemId, pictureId }) => ({ text, item: open.items.find(({ id }) => id === itemId), picture: pictureId })), ({ text, picture }) => `${text} ${picture ?? ''}`, line);
    },
  };
}
