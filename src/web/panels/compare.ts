/** The window that lays two pictures over each other, to see what is different and to settle on the better one right there. */
import { isPartAnew } from '../../core/request.ts';
import { picks, pictureOf } from '../../core/status.ts';
import { listed } from '../../core/text.ts';
import type { AppState, Id, Item, Variant } from '../../shared/types.ts';
import { nameOf } from '../app/choose.ts';
import type { Desk } from '../app/desk.ts';
import { h, setText } from '../app/dom.ts';
import { isMac } from '../app/shortcuts.ts';
import type { Detail } from '../canvas/picture.ts';
import { compareTable } from './comparetable.ts';
import { cardHead } from './kit.ts';

interface Place { item: Item; variant: Variant }

/** ms */
const TOLD = 6000;
const HINT = `Giữ Space để chỉ xem ảnh bên phải. ${isMac ? '⌘' : 'Ctrl'} và cuộn để phóng to, bấm đúp để thu lại.`;

const numberOf = ({ item, variant }: Place): number => item.variants.indexOf(variant) + 1;
/** A picture is older than what was drawn from it, and of one item than those with a higher number. Two items stay as they were named. */
const isOlder = (one: Place, than: Place): boolean => than.variant.parent === one.variant.id
  || (one.variant.parent !== than.variant.id && one.item === than.item && numberOf(one) < numberOf(than));

/** What stands above a picture: which one it is, and a button that settles on it or lets go of it. */
function sideOf(id: string, settle: () => void) {
  const [who, which] = [h('span', { class: 'cut' }), h('span', { class: 'nowrap' })];
  const button = h('button', { type: 'button', class: 'btn small', 'aria-describedby': id, onclick: settle });
  return {
    el: h('div', { class: 'compare-side' }, h('p', { class: 'muted small', id }, who, which), button),
    update(place: Place, called: string, isOff: boolean) {
      const { width, height, state } = place.variant;
      setText(who, called);
      who.title = called;
      setText(which, `${called ? ', bản' : 'Bản'} ${numberOf(place)} · ${width}×${height}${state === 'rejected' ? ' · đã bỏ' : ''}`);
      setText(button, state === 'picked' ? 'Bỏ chốt' : 'Chốt bản này');
      button.disabled = isOff;
    },
  };
}

/** `before` is seen on the left of the line and `after` on its right, unless `after` is the older one. */
export function openCompare({ store, root, canvas }: Desk, before: Id, after: Id): void {
  const { open: board } = store.get();
  const placeOf = (id: Id) => { const { open } = store.get(); return open && pictureOf(open, id); };
  const [one, other] = [placeOf(before), placeOf(after)];
  if (!board || !one || !other) return;
  const { slug } = board;
  const pair = isOlder(other, one) ? [other, one] as const : [one, other] as const;
  const ids = pair.map(({ variant }) => variant.id) as [Id, Id];
  let hush = 0;

  const title = h('h2', { class: 'title cut', id: 'compare-title' });
  const sides = ids.map((id) => sideOf(`compare-${id}`, () => settle(id)));
  const isPart = isPartAnew(board, pair[1].variant);
  const files = { url: (file: string, detail: Detail) => store.api.pictureUrl(slug, detail, file), open: store.openPicture, isPart };
  const table = compareTable([pair[0].variant, pair[1].variant], files);
  const told = h('p', { class: 'compare-told', role: 'status', hidden: true });
  table.el.append(told);

  /** The item lets go of another version that is not in sight here: the person is told of that one. */
  function settle(id: Id): void {
    const { item, variant } = placeOf(id)!;
    const freed = variant.state !== 'picked' && item.wanted === 1 ? picks(item).filter((old) => !ids.includes(old.id)) : [];
    store.togglePick([id]);
    if (!freed.length) return;
    const names = freed.map((old) => `bản ${numberOf({ item, variant: old })}`);
    setText(told, `Món này chỉ cần một ảnh nên ${listed(names, 'bản khác')} được bỏ chốt.`);
    told.hidden = false;
    clearTimeout(hush);
    hush = window.setTimeout(() => { told.hidden = true; }, TOLD);
  }

  function update({ open, project, view }: AppState): void {
    const [left, right] = ids.map(placeOf);
    if (!left || !right) {
      // First: what is said now comes back here as news.
      stop();
      dialog.close();
      if (open?.slug === slug) store.notify('info', 'Một trong hai ảnh đang so không còn trên board.');
      return;
    }
    const isOne = left.item === right.item;
    const [first, second] = [nameOf(left.item), nameOf(right.item)];
    setText(title, `So ảnh: ${isOne ? first : `${first} và ${second}`}`);
    title.title = title.textContent;
    const isOff = !project?.writer;
    const origin = right.variant.parent === left.variant.id ? 'Ảnh gốc' : '';
    sides[0]!.update(left, isOne ? origin : first, isOff);
    sides[1]!.update(right, isOne ? '' : second, isOff);
    table.ground(view.backdrop);
  }

  const closed = () => { stop(); clearTimeout(hush); table.rest(); dialog.remove(); canvas.focus(); };
  const outside = (event: Event) => { if (event.target === dialog) { event.preventDefault(); dialog.close(); } };
  const dialog = h('dialog', {
    class: 'compare', 'aria-labelledby': 'compare-title', onclose: closed, onpointerdown: outside, onkeydown: table.hear, onkeyup: table.hear,
    // The mouse leaves the keyboard on the line: after a press on a button the space bar shows a picture and does not press it again.
    onmousedown: (event: Event) => event.preventDefault(), oncontextmenu: (event: Event) => event.preventDefault(),
    // A pinch beside the pictures would zoom the whole page.
    onwheel: (event: WheelEvent) => { if (event.ctrlKey) event.preventDefault(); },
  }, h('div', { class: 'compare-body' },
    cardHead(title, () => dialog.close()), h('div', { class: 'compare-sides' }, sides.map(({ el }) => el)), table.el,
    h('p', { class: 'compare-hint muted small', id: 'compare-hint' }, HINT)));
  root.append(dialog);
  update(store.get());
  dialog.showModal();
  table.focus();
  const stop = store.subscribe(update);
}
