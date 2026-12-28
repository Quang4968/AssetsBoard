/** One frame on the canvas: a picture, or the place where one will come. */
import { isDoubtful } from '../../core/board.ts';
import { planExport } from '../../core/export.ts';
import { lostText } from '../../core/missing.ts';
import type { Tile } from '../../core/places.ts';
import { askedWith, shotBehind, wordsOf } from '../../core/request.ts';
import { labelsOf, spoken } from '../../core/words.ts';
import type { Id } from '../../shared/types.ts';
import type { Desk } from '../app/desk.ts';
import { h, setText } from '../app/dom.ts';
import { makePicture, missingText, type Detail, type Lack, type Picture } from './picture.ts';
import { stateOf, type Shown, type TileState } from './shown.ts';

/** What the "!" on a picture means. */
const CHECK = 'Tờ này cắt chưa chắc: xem lại vết cắt và xem có đúng món không';
/** The same on one that was asked for because of an outlined part, and did not fit into the original. */
const WHOLE = 'AI vẽ lại cả ảnh, không chỉ vùng khoanh. Muốn lấy lại phần nào của ảnh gốc thì mở Sửa ảnh rồi dùng Khôi phục';
const NAMELESS = 'Chưa có tên';

export interface TileView {
  el: HTMLElement;
  update(shown: Shown): void;
  /** Its place on the canvas, and how far from it the frame is drawn for the moment. */
  lie(x: number, y: number, dx: number, dy: number): void;
  choose(on: boolean): void;
  /** The pointer is over it. The styles go by a class: beside things with a :hover of their own browsers move a finger over to them. */
  hover(on: boolean): void;
  load(detail: Detail): void;
  /** It goes out of sight. */
  rest(): void;
}

/** A word behind a name, there only when it says something: with a thousand frames in sight every element counts. */
function part(name: HTMLElement, look: string, text: string): void {
  const old = name.querySelector(`.${look}`);
  if (!text) old?.remove(); else if (old) setText(old, text); else name.append(h('span', { class: look }, text));
}

export function makeTile(desk: Desk, id: Id): TileView {
  const { store } = desk;
  const el = h('div', { class: 'tile', id: `tile-${id}`, role: 'option', 'aria-selected': false, dataset: { id } });
  let shown: Shown | null = null;
  let [isChosen, isHovered] = [false, false];
  let lack: Lack = null;
  let picture: Picture | null = null;
  let wanted: Detail | null = null;
  let body: { state: TileState; words: HTMLElement; again: HTMLButtonElement | null; els: HTMLElement[] } | null = null;
  let name: HTMLElement | null = null;
  let foot: HTMLElement | null = null;
  /** What stands over a picture that cannot be seen whole. */
  let gone: { el: HTMLElement; words: HTMLElement; again: HTMLButtonElement | null } | null = null;
  const marks = new Map<string, HTMLElement>();
  let at: readonly [number, number] = [NaN, NaN];
  let shifted = '';

  const mark = (look: string, isOn: boolean, title: string, text: string) => {
    const old = marks.get(look);
    if (isOn === Boolean(old)) return;
    old?.remove();
    marks.delete(look);
    if (!isOn) return;
    const next = h('span', { class: look, title }, text);
    marks.set(look, next);
    el.append(next);
  };

  /** Words of a request, with the pictures they name as `@` calls them now. */
  const readable = (text: string) => (text.includes('@[') ? spoken(text, labelsOf(store.get().open!)) : text);

  /** The button is gone in a moment. While somebody writes in the box the keyboard stays there: here K and X would decide about the picture. */
  const goOn = () => { if (!desk.prompt.isOpen()) desk.canvas.focus(); };

  /** What stands in the frame while there is no picture. */
  const fillEmpty = ({ item, coming }: Tile, open: number) => {
    const { shot, failed, elsewhere, request } = coming!;
    const state = failed ? 'failed' : 'waiting';
    if (body?.state !== state) {
      for (const one of body?.els ?? []) one.remove();
      const words = h('span', { class: 'tile-words' });
      const again = failed ? h('button', { type: 'button', class: 'btn small', tabindex: -1, onclick: () => { goOn(); void desk.act.askAgain([request.id]); } }) : null;
      body = { state, words, again, els: failed ? [words, again!] : [h('i', { class: 'tile-spin' }), words] };
      el.append(...body.els);
    }
    setText(body.words, failed ?? (elsewhere ? 'Chờ ảnh từ máy khác' : readable(askedWith(item, shot)) || 'Chờ ảnh'));
    if (!body.again) return;
    setText(body.again, `Thử lại ${open} ảnh`);
    // Only the machine that made the request can ask for it again.
    body.again.hidden = elsewhere;
    body.again.disabled = !store.get().project?.writer;
  };

  const fillPicture = ({ variant }: Tile) => {
    for (const one of body?.els ?? []) one.remove();
    body = null;
    if (picture) return;
    const { slug } = store.get().open!;
    picture = makePicture((detail) => store.api.pictureUrl(slug, detail, variant!.file), (what) => {
      lack = what;
      fillGone();
      say();
    });
    el.prepend(picture.el);
    look();
  };

  /** The whole file of a picture that lacks it is not asked for, and so not again and again: the server says when it is there. */
  const look = () => { if (wanted) picture?.load(shown?.lost ? 'thumbs' : wanted); };

  /** The small picture shows through. A thousand frames that lack nothing have no element for it. */
  const fillGone = () => {
    const [lost, isBare] = [shown?.lost ?? null, lack === 'both'];
    el.classList.toggle('missing', lost !== null || isBare);
    el.classList.toggle('bare', isBare);
    if (!lost && !isBare) { gone?.el.remove(); gone = null; return; }
    const canBeBack = lost !== null && lost.original !== null;
    if (gone && Boolean(gone.again) !== canBeBack) { gone.el.remove(); gone = null; }
    if (!gone) {
      const words = h('span');
      const again = canBeBack ? h('button', { type: 'button', class: 'btn small', tabindex: -1, onclick: () => { goOn(); void desk.act.restore([id]); } }, 'Khôi phục ảnh') : null;
      gone = { el: h('div', { class: 'tile-gone' }, words, again), words, again };
      el.append(gone.el);
    }
    setText(gone.words, lost ? 'Thiếu file ảnh' : 'Chưa mở được ảnh');
    if (gone.again) gone.again.disabled = !store.get().project?.writer;
  };

  /** It was asked for because of an outlined part, and all of it is new. */
  const isWhole = ({ variant }: Tile) => variant?.check === true && Boolean(shotBehind(store.get().open!, variant)?.area);

  /** Its size, and the file it will be. */
  const about = ({ item, variant }: Tile): string => {
    const size = `${variant!.width}×${variant!.height}`;
    if (variant!.state === 'rejected') return `${size} · đã bỏ`;
    if (variant!.state !== 'picked') return size;
    const { lines, problems } = planExport({ ...store.get().open!, items: [item] });
    const file = lines.find(({ variantId }) => variantId === id)?.file;
    // One that lacks its own file has its name all the same.
    return problems.some(({ pictureId }) => !pictureId) || !file ? `${size} · chưa đặt được tên file` : `${size} · xuất thành ${file}`;
  };

  /** Everything in words. What only shows under the pointer or on a chosen picture is made when it is needed. */
  const say = () => {
    if (!shown) return;
    const { tile, isFirst } = shown;
    const { item, variant, version, coming } = tile;
    const state = stateOf(tile);
    const called = item.name.trim() || NAMELESS;
    const near = isChosen || isHovered;
    if (!name && (isFirst || near)) { name = h('div', { class: 'tile-name' }, h('b')); el.append(name); }
    if (name) {
      name.classList.toggle('other', !isFirst);
      name.firstElementChild!.classList.toggle('muted', !item.name.trim());
      setText(name.firstElementChild!, called);
      part(name, 'tile-code', isFirst ? item.code.trim() : '');
      part(name, 'tile-version', version > 1 || !isFirst ? `bản ${version}` : '');
    }
    if (variant && near) {
      if (!foot) el.append(foot = h('div', { class: 'tile-foot' }));
      setText(foot, about(tile));
    }
    const words = { new: '', picked: 'đã chốt', rejected: 'đã bỏ', waiting: 'đang chờ ảnh', failed: 'không tạo được ảnh' }[state];
    const label = [called, `bản ${version}`, words, variant && isDoubtful(item, variant) && (isWhole(tile) ? 'AI vẽ lại cả ảnh' : 'cắt chưa chắc'), (shown.lost || lack === 'both') && 'thiếu file ảnh'].filter(Boolean).join(', ');
    if (el.ariaLabel !== label) el.ariaLabel = label;
    if (!isHovered) return;
    const asked = variant ? readable(wordsOf(store.get().open!, id)) : coming!.failed ?? '';
    const whole = [called, item.code.trim(), version > 1 && `bản ${version}`].filter(Boolean).join(' ');
    el.title = [whole, shown.lost ? lostText(shown.lost) : lack ? missingText(variant!.file) : asked].filter(Boolean).join('\n');
  };

  return {
    el,
    update(next) {
      const { tile, open, n, of } = next;
      const [state, before] = [stateOf(tile), shown && stateOf(shown.tile)];
      if (shown?.n !== n) el.ariaPosInSet = String(n);
      if (shown?.of !== of) el.ariaSetSize = String(of);
      if (shown?.tile.w !== tile.w || shown.tile.h !== tile.h) { el.style.width = `${tile.w}px`; el.style.height = `${tile.h}px`; }
      if (state !== before) { if (before) el.classList.remove(before); el.classList.add(state); }
      const wasLost = shown?.lost;
      // The list changes its own entries in place.
      shown = { ...next };
      if (tile.variant) { fillPicture(tile); fillGone(); } else fillEmpty(tile, open);
      if (Boolean(wasLost) !== Boolean(next.lost)) {
        // Seen from afar the whole file is not opened again, and nobody else would say that it can be.
        if (wasLost && lack === 'whole') lack = null;
        look();
        if (wasLost) picture?.retry();
      }
      mark('tile-tick', state === 'picked', 'Đã chốt', '');
      mark('tile-doubt', tile.variant !== null && isDoubtful(tile.item, tile.variant), isWhole(tile) ? WHOLE : CHECK, '!');
      say();
    },
    lie(x, y, dx, dy) {
      const shift = dx || dy ? `translate(${dx}px, ${dy}px)` : '';
      if (x !== at[0] || y !== at[1]) { at = [x, y]; el.style.left = `${x}px`; el.style.top = `${y}px`; }
      if (shift !== shifted) { shifted = shift; el.style.transform = shift; }
    },
    choose(on) {
      if (on === isChosen) return;
      isChosen = on;
      el.classList.toggle('chosen', on);
      el.ariaSelected = String(on);
      if (on) say();
    },
    hover(on) { isHovered = on; el.classList.toggle('hovered', on); if (on) say(); },
    load(detail) { wanted = detail; look(); },
    rest() { wanted = null; picture?.rest(); },
  };
}
