/** The right side of the window: the picture as in the game, sliders for its colours, and colours to take. */
import type { Id, Pixels, Store } from '../../shared/types.ts';
import { h, keyed } from '../app/dom.ts';
import { styleOf } from '../app/state.ts';
import { button, colourField } from './controls.ts';
import { hasGlass, solid } from './glass.ts';
import { coloursOf, farthest, nameOf, palette, type Used } from './palette.ts';
import { previewPart } from './preview.ts';
import { slidersPart } from './sliders.ts';
import type { Studio } from './studio.ts';
import { wordHand } from './wordhand.ts';

/** The colours of reference pictures, by their file, for as long as the page is there: another picture is another file. */
const known = new Map<string, Promise<Used[]>>();
function coloursIn(store: Store, style: Id, file: string): Promise<Used[]> {
  const key = `${style}/${file}`;
  const found = known.get(key) ?? store.openRef(style, file).then(coloursOf);
  known.set(key, found);
  // One that could not be read is tried again the next time.
  return found.catch(() => { known.delete(key); return []; });
}
async function coloursOfStyle(store: Store): Promise<string[]> {
  const style = styleOf(store.get());
  return style ? palette(...await Promise.all(style.refs.map((file) => coloursIn(store, style.id, file)))) : [];
}

/** Remembers its last answer. */
function lasting<A extends unknown[], T>(find: (...about: A) => T): (...about: A) => T {
  let last: { about: A; answer: T } | null = null;
  return (...about) => {
    if (!last?.about.every((one, n) => one === about[n])) last = { about, answer: find(...about) };
    return last.answer;
  };
}

/** A colour that somebody took here. Letters in hand and an area wait for one to turn into. Without them the next thing is a stroke. */
function take(studio: Studio, one: string): void {
  const { work, paint, tool, use } = studio;
  paint(one);
  if (!work.now().area && tool() !== 'text' && !wordHand(studio).line()) use('brush');
}
/** A row of colours. A press takes one in hand. It is hidden while it has none. `more`: stands at the end of its title. */
function swatches(name: string, studio: Studio, more?: HTMLElement): { el: HTMLElement; set(colours: string[]): void; update(): void } {
  let shown: string[] = [];
  const row = h('div', { class: 'edit-swatches', role: 'group', 'aria-label': name });
  const el = h('section', { hidden: true }, h('div', { class: 'edit-title' }, h('h3', null, name), more), row);
  const update = () => keyed(row, shown, (one) => one, (one) => {
    const dot = h('button', { type: 'button', title: one, 'aria-label': `Màu ${nameOf(one)}, ${one}`, style: `background: ${one}`, onclick: () => take(studio, one) });
    return { el: dot, update: () => dot.setAttribute('aria-pressed', String(one === studio.colour())) };
  });
  return { el, update, set(colours) { shown = colours; el.hidden = !shown.length; update(); } };
}

export function sidePart(studio: Studio): { el: HTMLElement; update(): void } {
  const { desk: { store }, work, table } = studio;
  const [isGlass, isGlassHere] = [lasting((picture: Pixels) => hasGlass(picture, null)), lasting(hasGlass)];
  const sliders = slidersPart(studio);
  const makeSolid = () => {
    const { picture, area } = work.now();
    work.step({ picture: solid(picture, area?.mask ?? null) });
    // The button goes, and the keyboard with it.
    table.el.focus({ preventScroll: true });
  };
  const glass = h('section', null, button('Làm đặc chỗ nhìn xuyên qua', makeSolid), h('p', { class: 'muted small' }, 'Món kính trong game đều đặc, không lộ sàn phía sau.'));

  const own = palette(coloursOf(work.now().picture));
  const other = colourField((one) => take(studio, one));
  other.el.prepend('Màu khác');
  const rows = [swatches('Màu trong ảnh', studio, other.el), swatches('Màu của bộ phong cách', studio)];
  rows[0]!.set(own);
  void coloursOfStyle(store).then(rows[1]!.set);
  const first = farthest(own);
  if (first) studio.paint(first);

  const colours = h('div', { class: 'edit-colours' }, rows.map(({ el }) => el));
  const preview = previewPart(studio, () => isGlass(work.now().picture));
  return {
    el: h('aside', { class: 'edit-side', 'aria-label': 'Xem thử và chỉnh màu' }, h('div', { class: 'edit-parts' }, preview, sliders.el, glass, colours)),
    update() {
      const { picture, area } = work.now();
      sliders.update();
      glass.hidden = !(area ? isGlassHere(picture, area.mask) : isGlass(picture));
      for (const row of rows) row.update();
      other.set(studio.colour());
    },
  };
}
