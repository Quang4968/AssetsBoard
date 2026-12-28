/** The dotted ground that fills the page, and the world on it. Both are drawn with transforms only, so moving costs no layout and no painting. */
import type { Box } from '../../core/box.ts';
import { h } from '../app/dom.ts';
import { underway, type Point } from './camera.ts';
import type { Camera, Surface } from './parts.ts';

/** The surface, as the other files of the canvas itself need it. */
export interface Ground extends Omit<Surface, 'isHeld'> {
  /** Where it is going, or where it is. */
  aim(): Camera;
  /** The page, and the part of it that the bars, the cards and the box leave free. */
  page(): Box;
  free(): Box;
  /** The point of the page under a point of the window. */
  point(event: { clientX: number; clientY: number }): Point;
  /** Moves it by so many px. On its way somewhere it still gets there, and so much further: the pictures may be on their way as well. */
  pan(dx: number, dy: number): void;
  /** Gives up the rest of a way. */
  stay(): void;
  showDots(on: boolean): void;
}

interface Listeners {
  /** It is drawn in another place or size. */
  drawn(camera: Camera): void;
  /** The page has another size, or another part of it is free. `isBox`: only the box at the bottom takes more or less of it. */
  room(isBox: boolean): void;
}

/** Px between two dots at 100%. They stay 17 to 34 px apart: when they come nearer, every other one goes. */
const DOTS = 24;
/** ms */
const FLIGHT = 300;
/** Around the page where nothing has said yet what is free. */
const EDGE = 12;

export const isCalm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Quick at first, then slower. */
export const eased = (part: number): number => 1 - (1 - part) ** 3;

export function createSurface(root: HTMLElement, { drawn, room }: Listeners): Ground {
  const dots = h('div', { class: 'canvas-dots' });
  const world = h('div', { class: 'world' });
  const el = h('section', { class: 'canvas', tabindex: 0, 'aria-label': 'Canvas' }, dots, world);
  root.prepend(el);

  let page: Box = { x: 0, y: 0, w: 0, h: 0 };
  let free: Box = page;
  let origin = { x: 0, y: 0 };
  let camera: Camera = { x: 0, y: 0, scale: 1 };
  let flight: { from: Camera; to: Camera; began: number } | null = null;
  let frame = 0;
  let spacing = 0;

  const draw = (now: number) => {
    frame = 0;
    if (flight) {
      const part = Math.min(1, Math.max(0, now - flight.began) / FLIGHT);
      camera = part < 1 ? underway(flight.from, flight.to, eased(part)) : flight.to;
      if (part < 1) ask(); else flight = null;
    }
    const ratio = devicePixelRatio || 1;
    // Text and pictures are only sharp when they start on a whole pixel of the screen.
    const snap = (value: number) => Math.round(value * ratio) / ratio;
    const [x, y] = [snap(camera.x), snap(camera.y)];
    world.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${camera.scale})`;
    const apart = snap(DOTS * camera.scale * 2 ** Math.ceil(Math.log2(0.7 / camera.scale)));
    if (apart !== spacing) { spacing = apart; dots.style.backgroundSize = `${apart}px ${apart}px`; }
    const rest = (value: number) => snap(((value % apart) + apart) % apart - apart);
    dots.style.transform = `translate3d(${rest(x)}px, ${rest(y)}px, 0)`;
    drawn(camera);
  };
  const ask = () => { frame ||= requestAnimationFrame(draw); };

  const measure = () => {
    const place = el.getBoundingClientRect();
    if (!place.width) return; // The page is hidden: keep what was there.
    const inset = (side: string) => parseFloat(root.style.getPropertyValue(`--inset-${side}`)) || EDGE;
    const [top, right, bottom, left] = ['top', 'right', 'bottom', 'left'].map(inset) as [number, number, number, number];
    const next: Box = { x: left, y: top, w: Math.max(1, place.width - left - right), h: Math.max(1, place.height - top - bottom) };
    origin = { x: place.x, y: place.y };
    const isBox = page.w === place.width && page.h === place.height && (['x', 'y', 'w'] as const).every((name) => next[name] === free[name]);
    if (isBox && next.h === free.h) return;
    page = { x: 0, y: 0, w: place.width, h: place.height };
    free = next;
    if (!ready) return;
    room(isBox);
    ask();
  };
  // The listeners are not ready before this function returned.
  let ready = false;
  measure();
  ready = true;
  new ResizeObserver(measure).observe(el);
  new MutationObserver(measure).observe(root, { attributes: true, attributeFilter: ['style'] });

  return {
    el, world, at: () => camera, aim: () => flight?.to ?? camera, page: () => page, free: () => free,
    go(next, fly = false) {
      if (fly && page.w && !document.hidden && !isCalm()) flight = { from: camera, to: next, began: performance.now() };
      else { flight = null; camera = next; }
      ask();
    },
    pan(dx, dy) {
      const by = (one: Camera): Camera => ({ ...one, x: one.x + dx, y: one.y + dy });
      camera = by(camera);
      if (flight) flight = { ...flight, from: by(flight.from), to: by(flight.to) };
      ask();
    },
    stay() { flight = null; },
    point: ({ clientX, clientY }) => ({ x: clientX - origin.x, y: clientY - origin.y }),
    spotAt: ({ clientX, clientY }) => [(clientX - origin.x - camera.x) / camera.scale, (clientY - origin.y - camera.y) / camera.scale],
    showDots(on) { dots.hidden = !on; },
  };
}
