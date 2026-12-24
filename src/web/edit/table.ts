/** The table in the middle of the window: the picture on it with a zoom of its own, and what lies over it. What hands do there is in tablehands.ts. */
import type { Frame, Pixels } from '../../shared/types.ts';
import { h } from '../app/dom.ts';
import { drawWords } from './letters.ts';
import { createEdge, type Camera } from './overlay.ts';
import type { News, Table, Tool } from './studio.ts';
import { listenToHands, type Hands } from './tablehands.ts';
import { fitted, kept, nextStep, resized, snapped, swapped, zoomed, type Size } from './tableview.ts';
import type { Work } from './work.ts';

/** From here on the pixels are shown as squares. */
const NEAR = 5;
/** A ring of a brush smaller than this, in px of the screen, cannot be seen. */
const TINY = 5;

interface Parts { work: Work; tool(): Tool; tell(what: News): void }
export interface OwnTable extends Table, Pick<Hands, 'isHeld' | 'letGo' | 'finish' | 'pan'> {
  /** The picture as the tools have it. */
  shown(): Pixels;
  /** The look or the tool is another one. */
  update(): void;
  /** While it is on, the picture is shown as it was when the window opened, and nothing over it. */
  peek(on: boolean): void;
  isPeeking(): boolean;
}

export function createTable({ work, tool, tell }: Parts): OwnTable {
  const paper = h('canvas');
  const sheet = h('div', { class: 'edit-sheet' }, paper);
  const edge = createEdge(() => redraw());
  const over = h('canvas', { class: 'edit-over' });
  const ring = h('div', { class: 'edit-ring', hidden: true });
  const el = h('div', { class: 'edit-table', tabindex: 0, role: 'application', 'aria-label': 'Ảnh đang sửa' }, sheet, edge.el, over, ring);
  const pen = paper.getContext('2d')!;
  const glass = over.getContext('2d')!;

  const first = work.now().picture;
  let shown = first;
  /** What is on the paper: another one while somebody looks at how it was. */
  let laid = first;
  let room: Size = { width: 0, height: 0 };
  let camera: Camera = { x: 0, y: 0, scale: 1 };
  /** The camera of the last frame, on whole px of the screen: what the person sees and points at. */
  let seen = camera;
  /** All of the picture is shown, and nobody has moved it since. */
  let isFitted = true;
  let isPeeking = false;
  let frame = 0;

  const redraw = () => { frame ||= requestAnimationFrame(draw); };
  const go = (next: Camera, isWhole = false) => {
    const { scale } = camera;
    camera = kept(next, laid, room);
    isFitted = isWhole;
    redraw();
    if (camera.scale !== scale) tell('scale');
  };
  const fit = () => go(fitted(laid, room), true);
  /** A point of the table. */
  const onTable = ({ clientX, clientY }: { clientX: number; clientY: number }) => { const { left, top } = el.getBoundingClientRect(); return { x: clientX - left, y: clientY - top }; };
  const middle = () => ({ x: room.width / 2, y: room.height / 2 });
  const zoomTo: Table['zoomTo'] = (scale, around) => go(zoomed(camera, scale, around ? onTable(around) : middle(), fitted(laid, room).scale));

  const hands = listenToHands({
    el, work, tool: () => (isPeeking ? null : tool()),
    pointAt(at) { const { x, y } = onTable(at); return { x: (x - seen.x) / seen.scale, y: (y - seen.y) / seen.scale }; },
    move: (dx, dy) => go({ ...camera, x: camera.x + dx, y: camera.y + dy }),
    zoom: (by, around) => zoomTo(camera.scale * by, around),
    moved: () => follow(),
  });

  const put = (picture: Pixels, part?: Frame) => {
    const { data, width, height } = picture;
    camera = swapped(camera, laid, picture);
    laid = picture;
    // Another size also empties the canvas.
    if (paper.width !== width || paper.height !== height) { paper.width = width; paper.height = height; part = undefined; }
    const { left, top, right, bottom } = part ?? { left: 0, top: 0, right: width, bottom: height };
    pen.putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0, left, top, right - left, bottom - top);
    redraw();
  };

  function draw(): void {
    cancelAnimationFrame(frame);
    frame = 0;
    const ratio = devicePixelRatio || 1;
    seen = snapped(camera, ratio);
    const { x, y, scale } = seen;
    Object.assign(sheet.style, { transform: `translate(${x}px, ${y}px)`, width: `${laid.width * scale}px`, height: `${laid.height * scale}px` });
    sheet.classList.toggle('near', scale > NEAR);
    const { area, words } = work.now();
    edge.lay(area?.mask ?? null, seen, room);
    const [width, height] = [Math.round(room.width * ratio), Math.round(room.height * ratio)];
    if (over.width !== width || over.height !== height) { over.width = width; over.height = height; }
    glass.setTransform(1, 0, 0, 1, 0, 0);
    glass.clearRect(0, 0, width, height);
    glass.setTransform(ratio * scale, 0, 0, ratio * scale, ratio * x, ratio * y);
    glass.save();
    drawWords(glass, words);
    tool().draw?.(glass, 1 / scale);
    glass.restore();
    follow();
  }

  /** The ring of a brush goes with the pointer. */
  function follow(): void {
    const look = isPeeking ? { cursor: 'default' } : tool().pointer();
    const cursor = hands.cursor();
    const at = hands.pointer();
    const size = 'ring' in look && !cursor ? look.ring * seen.scale : 0;
    el.style.cursor = cursor ?? ('cursor' in look ? look.cursor : size < TINY ? 'crosshair' : 'none');
    ring.hidden = !at || size < TINY;
    if (ring.hidden) return;
    const { x, y } = onTable(at!);
    Object.assign(ring.style, { width: `${size}px`, height: `${size}px`, transform: `translate(${x - size / 2}px, ${y - size / 2}px)` });
  }

  new ResizeObserver(() => {
    const now = { width: el.clientWidth, height: el.clientHeight };
    if (!now.width || !now.height) return;
    const was = room;
    room = now;
    if (isFitted) fit(); else go(resized(camera, was, now));
    // At once: this comes before the page is painted.
    draw();
  }).observe(el);
  put(first);

  return {
    el, fit, zoomTo, redraw, shown: () => shown, scale: () => camera.scale, isHeld: hands.isHeld, letGo: hands.letGo, finish: hands.finish, pan: hands.pan,
    zoomBy: (steps) => zoomTo(nextStep(camera.scale, steps)),
    show(picture, part) { shown = picture; if (!isPeeking) put(picture, part); tell('live'); },
    update() {
      const { picture } = work.now();
      if (picture !== shown) { shown = picture; if (!isPeeking) put(picture); }
      redraw();
    },
    peek(on) {
      if (on === isPeeking || hands.isHeld()) return;
      isPeeking = on;
      el.classList.toggle('peek', on);
      put(on ? first : shown);
    },
    isPeeking: () => isPeeking,
    quiet(on) { edge.el.classList.toggle('quiet', on); },
  };
}
