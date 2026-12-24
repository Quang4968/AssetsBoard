/** The picture as a player will see it: as large as in the game, on the floor of the game, with the outline the game draws around everything. */
import { pictureOf } from '../../core/request.ts';
import type { Pixels } from '../../shared/types.ts';
import { h, setText } from '../app/dom.ts';
import { bounds, type Box } from '../image/pixels.ts';
import { flat } from './letters.ts';
import type { Studio } from './studio.ts';

/** ms. A hand at work is followed no more often than this. */
const PAUSE = 80;
/** Room for the outline on every side, in px of the screen. */
const AIR = 2;
/** The outline of the game: so many shadows of the picture, all around it. `wide`: px of the game around an item of a `usual` size. */
const OUTLINE = { colour: '#6d351a', wide: 1.6, usual: 224, shadows: 12 };
/** `scale`: px of the game for one px of the floor. `colour`: until the picture of it is there. */
const FLOOR = { url: new URL('./floor.webp', import.meta.url).href, scale: 0.73, colour: '#e8974f' };
/** What the picture can lie on. The floor has no colour of its own. */
const GROUNDS = [['Sàn trong game', null], ['Trắng', '#ffffff'], ['Xám', '#8c8c8c'], ['Tối', '#2b2b2b']] as const;

/** How large the game shows a picture whose longer side is `own`: as its item says, but no larger than it is. `share`: how much of that there is room for. */
function sizeInGame(own: number, asked: number | null, room: number): { size: number; share: number } {
  const size = Math.min(asked ?? own, own);
  return { size, share: Math.min(1, (room - 2 * AIR) / size) };
}
function sizeLine({ size, share }: { size: number; share: number }): string {
  const percent = Math.round(share * 100);
  return percent < 100 ? `Thu còn ${percent}%, trong game ${size} px` : `Đúng cỡ trong game, ${size} px`;
}

/** Does it at once, but what is asked for within the pause only when that is over. */
function seldom(act: () => void): () => void {
  let next = 0;
  let timer = 0;
  const run = () => { timer = 0; act(); next = performance.now() + PAUSE; };
  return () => {
    if (timer) return;
    const wait = next - performance.now();
    if (wait > 0) timer = window.setTimeout(run, wait); else run();
  };
}

type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
/** Makes the sheet of a pen as large as asked, with nothing on it. */
function clear(pen: Pen, width: number, height = width): Pen {
  const { canvas } = pen;
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  pen.globalCompositeOperation = 'source-over';
  pen.clearRect(0, 0, width, height);
  return pen;
}

const around = (count: number, far: number): [x: number, y: number][] =>
  Array.from({ length: count }, (_, n) => { const angle = (n / count) * 2 * Math.PI; return [far * Math.cos(angle), far * Math.sin(angle)]; });

/** Draws what lies in `box` of the picture in the middle of a square sheet. `scale`: px of the sheet for one of the picture. `wide`: of the outline, 0 for none. */
function createPainter(): (g: Pen, picture: Pixels, box: Box, scale: number, wide: number, isGlass: boolean) => void {
  const [whole, small, shade, ring] = Array.from({ length: 4 }, () => new OffscreenCanvas(1, 1).getContext('2d')!) as [Pen, Pen, Pen, Pen];

  const outline = (side: number, wide: number, isGlass: boolean) => {
    clear(shade, side).drawImage(small.canvas, 0, 0);
    shade.globalCompositeOperation = 'source-in';
    shade.fillStyle = OUTLINE.colour;
    shade.fillRect(0, 0, side, side);
    clear(ring, side);
    for (const [x, y] of around(OUTLINE.shadows, wide)) ring.drawImage(shade.canvas, x, y);
    if (!isGlass) return;
    // Glass that is not solid yet shows the floor behind it, not the shadows: they go wherever the picture is, but for its very edge.
    clear(shade, side).drawImage(small.canvas, 0, 0);
    // Laid over itself again and again also thin glass gets dense.
    for (let n = 0; n < 4; n++) shade.drawImage(shade.canvas, 0, 0);
    shade.globalCompositeOperation = 'destination-in';
    for (const [x, y] of around(4, wide / 2)) shade.drawImage(shade.canvas, x, y);
    ring.globalCompositeOperation = 'destination-out';
    ring.drawImage(shade.canvas, 0, 0);
  };

  return (g, picture, { left, top, right, bottom }, scale, wide, isGlass) => {
    const side = g.canvas.width;
    const { data, width, height } = picture;
    clear(whole, width, height).putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0, left, top, right - left, bottom - top);
    const [across, down] = [(right - left) * scale, (bottom - top) * scale];
    clear(small, side).imageSmoothingQuality = 'high';
    small.drawImage(whole.canvas, left, top, right - left, bottom - top, Math.round((side - across) / 2), Math.round((side - down) / 2), across, down);
    if (wide) { outline(side, wide, isGlass); g.drawImage(ring.canvas, 0, 0); }
    g.drawImage(small.canvas, 0, 0);
  };
}

/** `isGlass`: something shines through the picture. */
export function previewPart(studio: Studio, isGlass: () => boolean): HTMLElement {
  const { desk: { store }, work } = studio;
  const title = h('h3', null, 'Đúng cỡ trong game');
  const canvas = h('canvas', { role: 'img', 'aria-label': 'Ảnh như trong game' });
  const g = canvas.getContext('2d')!;
  const paint = createPainter();
  const floor = h('img', { alt: '', src: FLOOR.url, onload: () => draw() });
  let ground: string | null = null;
  /** Px of the screen on every side of the sheet. */
  let room = 0;

  /** Fills the sheet. The floor goes with the picture when that is shown smaller, as far as there is enough of it. */
  const lay = (side: number, scale: number) => {
    g.fillStyle = ground ?? FLOOR.colour;
    g.fillRect(0, 0, side, side);
    if (ground || !floor.naturalWidth) return;
    const part = Math.min(side / (FLOOR.scale * scale), floor.naturalWidth, floor.naturalHeight);
    g.drawImage(floor, 0, 0, part, part, 0, 0, side, side);
  };
  const draw = () => {
    const ratio = devicePixelRatio || 1;
    const side = Math.round(room * ratio);
    if (!side) return;
    const picture = flat({ picture: studio.shown(), words: work.now().words });
    const box = bounds(picture);
    const own = box ? Math.max(box.right - box.left, box.bottom - box.top) : 1;
    const { open } = store.get();
    const asked = (open && pictureOf(open, studio.picture))?.item.size ?? null;
    const found = sizeInGame(own, asked, room);
    const across = found.size * found.share * ratio;
    clear(g, side);
    lay(side, found.share * ratio);
    if (box) paint(g, picture, box, across / own, ground ? 0 : (OUTLINE.wide * across) / (asked === null ? OUTLINE.usual : found.size), isGlass());
    setText(title, box ? sizeLine(found) : 'Không còn gì trong ảnh');
  };

  const outlined = h('span', { class: 'muted small' }, 'có viền như game tự vẽ');
  const dots = GROUNDS.map(([name, colour]) => h('button', {
    type: 'button', title: name, 'aria-label': name, style: `background: ${colour ?? `url(${FLOOR.url}) 0 0 / cover`}`,
    onclick() { ground = colour; mark(); draw(); },
  }));
  const mark = () => {
    for (const [n, dot] of dots.entries()) dot.setAttribute('aria-pressed', String(GROUNDS[n]![1] === ground));
    outlined.hidden = ground !== null;
  };
  mark();
  const view = h('div', { class: 'edit-view' }, canvas);
  new ResizeObserver(([entry]) => { room = entry!.contentRect.width; draw(); }).observe(view);
  const soon = seldom(draw);
  studio.listen((what) => { if (what === 'look' || what === 'live') soon(); });
  return h('section', { class: 'edit-game' }, title, view, h('div', { class: 'edit-grounds', role: 'group', 'aria-label': 'Nền xem thử' }, dots, outlined));
}
