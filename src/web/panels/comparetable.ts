/** Two pictures over each other in one frame: the older one is seen left of a line, the newer one on its right. Both are moved and zoomed as one. */
import type { Backdrop, Id, Pixels, Variant } from '../../shared/types.ts';
import { h } from '../app/dom.ts';
import { nextStep, zoomed, type Point } from '../canvas/camera.ts';
import type { Camera } from '../canvas/parts.ts';
import { makePicture, missingText, type Detail } from '../canvas/picture.ts';
import { matchOf, shareScale, type Sized } from '../image/match.ts';

/** So far an arrow key moves the line, and with Shift. As everything here a part of the frame: 1 is all of it. */
const [STEP, FINE] = [0.04, 0.01];
/** A step of a wheel or a pinch makes the pictures at most about a fifth larger or smaller. */
const MOST = 0.2;
/** Both pictures whole. */
const WHOLE: Camera = { x: 0, y: 0, scale: 1 };

type Size = Pick<Variant, 'width' | 'height'>;
/** What fills the frame for each of the two: one sheet with both, or each fills it by itself. `isPart`: see shareScale. */
export function sheetsFor([older, newer]: readonly [Sized, Sized], isPart = false): [Size, Size] {
  const both = { width: Math.max(older.width, newer.width), height: Math.max(older.height, newer.height) };
  return shareScale(older, newer, isPart) ? [both, both] : [older, newer];
}
const share = (part: number, whole: number) => `${(100 * part) / whole}%`;

export interface CompareTable {
  el: HTMLElement;
  /** The keyboard goes to the line. */
  focus(): void;
  /** Hears every key of the window, when it is pressed and when it is let go. */
  hear(event: KeyboardEvent): void;
  /** What the pictures lie on. */
  ground(backdrop: Backdrop): void;
  /** The window is closed: the pictures give their memory back. */
  rest(): void;
}

interface Files { url(file: string, detail: Detail): string; open(picture: Id): Promise<Pixels>; /** See shareScale. */ isPart: boolean }

/** `variants`: the older one, then the newer one. */
export function compareTable(variants: readonly [Variant, Variant], { url, open, isPart }: Files): CompareTable {
  const sheets = sheetsFor(variants, isPart);
  const layers = variants.map((variant, n) => {
    const { file, width, height } = variant;
    const sheet = sheets[n]!;
    const gone = h('p', { class: 'compare-gone muted small', hidden: true }, missingText(file));
    const picture = makePicture((detail) => url(file, detail), (lack) => { gone.hidden = lack !== 'both'; picture.el.hidden = lack === 'both'; });
    /** So many px of its sheet from the left and from the top. */
    const lay = (left: number, top: number) => Object.assign(picture.el.style, { left: share(left, sheet.width), top: share(top, sheet.height) });
    Object.assign(picture.el.style, { width: share(width, sheet.width), height: share(height, sheet.height) });
    lay((sheet.width - width) / 2, (sheet.height - height) / 2);
    picture.load('images');
    const paper = h('div', { class: 'compare-paper', style: `--wide: ${sheet.width / sheet.height}` }, picture.el);
    return { picture, lay, el: h('div', { class: `compare-layer ${n ? 'newer' : 'older'}` }, paper, gone) };
  });
  const [older, newer] = variants;
  if (sheets[0] === sheets[1] && (older.width !== newer.width || older.height !== newer.height)) {
    // One side may have lost more than the other, so the middle is not their place.
    Promise.all([open(older.id), open(newer.id)]).then(([a, b]) => {
      const { x, y } = matchOf(a, b);
      layers[0]!.lay(Math.max(0, -x), Math.max(0, -y));
      layers[1]!.lay(Math.max(0, x), Math.max(0, y));
    }, () => undefined /* a file is missing, and its layer says so */);
  }
  const line = h('div', {
    class: 'compare-line', role: 'slider', tabindex: 0, 'aria-label': 'Vạch giữa hai ảnh', 'aria-describedby': 'compare-hint',
    'aria-valuemin': 0, 'aria-valuemax': 100,
  });
  const el = h('div', { class: 'compare-table' }, layers.map((layer) => layer.el), line);

  let at = 0;
  let camera = WHOLE;
  /** What the pointer holds: the line, or both pictures. */
  let hold: { pointer: number; pans: boolean; last: Point } | null = null;
  /** Only the newer one is seen, as long as the space bar is down. */
  let isAlone = false;

  const slide = (to: number) => {
    at = Math.min(1, Math.max(0, to));
    el.style.setProperty('--at', String(at));
    line.ariaValueNow = String(Math.round(at * 100));
  };
  /** The frame is never larger than what lies in it. */
  const go = ({ x, y, scale }: Camera) => {
    const kept = (value: number) => Math.min(0, Math.max(1 - scale, value));
    camera = { x: kept(x), y: kept(y), scale };
    for (const name of ['x', 'y', 'scale'] as const) el.style.setProperty(`--${name}`, String(camera[name]));
    el.classList.toggle('near', scale > 1);
  };
  const zoom = (scale: number, around: Point = { x: 0.5, y: 0.5 }) => go(zoomed(camera, Math.max(1, scale), around));
  const move = (dx: number, dy: number) => go({ ...camera, x: camera.x + dx, y: camera.y + dy });
  const alone = (on: boolean) => { isAlone = on; el.classList.toggle('alone', on); };

  const pointAt = ({ clientX, clientY }: MouseEvent): Point => {
    const { left, top, width, height } = el.getBoundingClientRect();
    return { x: (clientX - left) / width, y: (clientY - top) / height };
  };
  el.addEventListener('pointerdown', (event) => {
    const pans = event.button === 1 || (event.button === 0 && isAlone);
    if (hold || (event.button && !pans)) return;
    hold = { pointer: event.pointerId, pans, last: pointAt(event) };
    el.setPointerCapture(event.pointerId);
    if (!pans) slide(hold.last.x);
  });
  el.addEventListener('pointermove', (event) => {
    if (hold?.pointer !== event.pointerId) return;
    const { last } = hold;
    const now = hold.last = pointAt(event);
    if (hold.pans) move(now.x - last.x, now.y - last.y); else slide(now.x);
  });
  for (const name of ['pointerup', 'pointercancel'] as const) el.addEventListener(name, ({ pointerId }) => { if (hold?.pointer === pointerId) hold = null; });
  el.addEventListener('dblclick', () => { go(WHOLE); slide(0.5); });
  el.addEventListener('wheel', (event) => {
    event.preventDefault();
    const { width, height } = el.getBoundingClientRect();
    const unit = [1, 16, height][event.deltaMode] ?? 1;
    const [dx, dy] = [event.deltaX * unit, event.deltaY * unit];
    // A trackpad pinch arrives as small steps with ctrl; a notch of a mouse wheel is one large step.
    const by = Math.max(-MOST, Math.min(MOST, dy * (event.ctrlKey ? 0.01 : 0.005)));
    if (event.ctrlKey || event.metaKey) zoom(camera.scale * Math.exp(-by), pointAt(event));
    else if (event.shiftKey && !dx) move(-dy / width, 0);
    else move(-dx / width, -dy / height);
  }, { passive: false });

  /** What a key does right now. Undefined: nothing, it is the browser's. */
  function meant({ key, shiftKey, target }: KeyboardEvent, isCommand: boolean): (() => void) | undefined {
    const near = (steps: 1 | -1) => () => zoom(nextStep(camera.scale, steps));
    if (isCommand) return ({ '+': near(1), '=': near(1), '-': near(-1), _: near(-1), 0: () => zoom(1) } as Record<string, () => void>)[key];
    const step = shiftKey ? FINE : STEP;
    // A button that has the keyboard is pressed with it.
    if (key === ' ') return target instanceof HTMLButtonElement ? undefined : () => alone(true);
    return ({ ArrowLeft: () => slide(at - step), ArrowRight: () => slide(at + step), Home: () => slide(0), End: () => slide(1) } as Record<string, () => void>)[key];
  }

  slide(0.5);
  go(WHOLE);
  // Whoever goes elsewhere with the space bar down lets go of it where nobody hears.
  line.addEventListener('blur', () => alone(false));
  return {
    el, focus: () => line.focus({ preventScroll: true, focusVisible: false }),
    hear(event) {
      if (event.type === 'keyup') { if (event.key === ' ') alone(false); return; }
      const run = event.altKey ? undefined : meant(event, event.metaKey || event.ctrlKey);
      if (!run) return;
      event.preventDefault();
      run();
    },
    ground(backdrop) { el.dataset.backdrop = backdrop; },
    rest() { for (const { picture } of layers) picture.rest(); },
  };
}
