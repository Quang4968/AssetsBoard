/** The edge of the chosen part, over the picture on the table. As sharp as the screen at every zoom. */
import { h } from '../app/dom.ts';
import type { Mask } from './look.ts';
import type { Size } from './tableview.ts';

/** Where the picture lies on the table, in px of the screen. */
export interface Camera { x: number; y: number; scale: number }

/** How far the white line reaches out from the part, and the blue one behind it, in px of the screen. */
const WHITE = 1.5;
const BLUE = 3;
const WAYS = Array.from({ length: 8 }, (_, n) => [Math.cos((n * Math.PI) / 4), Math.sin((n * Math.PI) / 4)] as const);
/** So much larger than the table is the canvas of the edge, on each side: while the picture is moved it goes along, and nothing is drawn. */
const MARGIN = 240;
/** While somebody zooms, the edge that is there is made larger with the picture, up to so many times. So many ms after that it is drawn anew. */
const STRETCH = 2;
const REST = 120;

/** The same canvas again, empty and of this size. */
function cleared(canvas: OffscreenCanvas | HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D {
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  const pen = canvas.getContext('2d') as CanvasRenderingContext2D;
  pen.reset();
  return pen;
}

/** Two sheets to work on, the first one with the part that was asked for last: a hand at work makes another one for every frame. */
interface Sheets {
  part: OffscreenCanvas; of: Mask | null; line: OffscreenCanvas;
  /** Where on its sheet the part lies, with a px of air. */
  box: [x: number, y: number, width: number, height: number];
}
let sheets: Sheets | null = null;
function sheetsFor(mask: Mask): Sheets {
  sheets ??= { part: new OffscreenCanvas(1, 1), of: null, line: new OffscreenCanvas(1, 1), box: [0, 0, 0, 0] };
  if (sheets.of === mask) return sheets;
  const { data, width, height } = mask;
  const image = new ImageData(width, height);
  const pixels = new Uint32Array(image.data.buffer);
  let [left, top, right, bottom] = [width, height, 0, 0];
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i++) {
    // In white all that belongs to it by half or more.
    if (data[i]! <= 127) continue;
    pixels[i] = 0xffffffff;
    if (x < left) left = x;
    if (x >= right) right = x + 1;
    if (y < top) top = y;
    bottom = y + 1;
  }
  cleared(sheets.part, width, height).putImageData(image, 0, 0);
  [left, top, right, bottom] = [Math.max(0, left - 1), Math.max(0, top - 1), Math.min(width, right + 1), Math.min(height, bottom + 1)];
  return Object.assign(sheets, { of: mask, box: [left, top, Math.max(0, right - left), Math.max(0, bottom - top)] });
}

/** A white line just outside of the part and a blue one around that: seen on every ground. */
export function drawEdge(g: CanvasRenderingContext2D, mask: Mask, { x, y, scale }: Camera, ratio: number): void {
  const { part, line, box } = sheetsFor(mask);
  const { width, height } = g.canvas;
  // Only this much of the sheet is touched: most of the time the part is a small piece of the picture.
  const along = (at: number, from: number, size: number, most: number) =>
    [Math.floor(ratio * (at + from * scale - BLUE)), Math.ceil(ratio * (at + (from + size) * scale + BLUE))].map((one) => Math.min(most, Math.max(0, one))) as [number, number];
  const [[left, right], [top, bottom]] = [along(x, box[0], box[2], width), along(y, box[1], box[3], height)];
  if (left >= right || top >= bottom) return;
  const all = [left, top, right - left, bottom - top] as const;
  const pen = cleared(line, width, height);
  // Made larger, it keeps the edges of the pixels and does not get soft.
  pen.imageSmoothingEnabled = ratio * scale < 1.5;
  const lay = (dx: number, dy: number) => { pen.setTransform(ratio * scale, 0, 0, ratio * scale, ratio * (x + dx), ratio * (y + dy)); pen.drawImage(part, ...box, ...box); };
  const grow = (by: number) => { for (const [dx, dy] of WAYS) lay(dx * by, dy * by); };
  grow(BLUE);
  pen.setTransform(1, 0, 0, 1, 0, 0);
  pen.globalCompositeOperation = 'source-atop';
  pen.fillStyle = '#0a63c2';
  pen.fillRect(...all);
  pen.globalCompositeOperation = 'source-over';
  grow(WHITE);
  pen.globalCompositeOperation = 'destination-out';
  lay(0, 0);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(line, ...all, ...all);
  g.restore();
}

/** The edge on a canvas of its own. It is only drawn anew for another part, when the picture was moved far, or once a zoom has come to rest: it calls `rested` then. */
export function createEdge(rested: () => void): { el: HTMLCanvasElement; lay(mask: Mask | null, camera: Camera, table: Size): void } {
  const el = h('canvas', { class: 'edit-edge', hidden: true });
  let drawn: { mask: Mask; at: Camera; table: Size; ratio: number } | null = null;
  let timer = 0;
  let isResting = false;

  /** Where the canvas begins along one side, now that the picture lies at `at` and not at `was`, `by` times as large. */
  const begins = (was: number, at: number, by: number) => at - (was + MARGIN) * by;
  /** Along one side: all of the picture that can be seen lies on the canvas still. */
  const holds = (from: number, by: number, room: number, at: number, size: number) =>
    from <= Math.max(0, at - BLUE) && from + (room + 2 * MARGIN) * by >= Math.min(room, at + size + BLUE);
  const isThere = (mask: Mask, { x, y, scale }: Camera, table: Size, ratio: number): boolean => {
    if (drawn?.mask !== mask || drawn.table !== table || drawn.ratio !== ratio) return false;
    const { at } = drawn;
    const by = scale / at.scale;
    if (by !== 1 && (isResting || by > STRETCH || by < 1 / STRETCH)) return false;
    return holds(begins(at.x, x, by), by, table.width, x, mask.width * scale) && holds(begins(at.y, y, by), by, table.height, y, mask.height * scale);
  };

  return {
    el,
    lay(mask, camera, table) {
      el.hidden = !mask;
      clearTimeout(timer);
      if (!mask) { drawn = null; return; }
      const ratio = devicePixelRatio || 1;
      if (!isThere(mask, camera, table, ratio)) {
        const [width, height] = [table.width + 2 * MARGIN, table.height + 2 * MARGIN];
        const pen = cleared(el, Math.round(width * ratio), Math.round(height * ratio));
        drawEdge(pen, mask, { x: camera.x + MARGIN, y: camera.y + MARGIN, scale: camera.scale }, ratio);
        Object.assign(el.style, { width: `${width}px`, height: `${height}px` });
        drawn = { mask, at: camera, table, ratio };
      }
      isResting = false;
      const { at } = drawn!;
      const by = camera.scale / at.scale;
      el.style.transform = `translate(${begins(at.x, camera.x, by)}px, ${begins(at.y, camera.y, by)}px) scale(${by})`;
      if (by !== 1) timer = window.setTimeout(() => { isResting = true; rested(); }, REST);
    },
  };
}
