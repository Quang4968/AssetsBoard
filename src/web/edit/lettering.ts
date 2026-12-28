/** How letters look: on the table at every zoom, and in the picture when it is saved. */
import type { Frame, Pixels } from '../../shared/types.ts';
import { isMac } from '../app/shortcuts.ts';
import { crop, join } from '../image/pixels.ts';
import { lay } from './lay.ts';
import type { Look, Point, Words } from './look.ts';

type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** The letters of Windows have every Vietnamese one in this weight. In the next heavier one some could come from another font, and the mix would stay in the picture. */
const WEIGHT = isMac ? 800 : 700;
const fontOf = (size: number): string => `${WEIGHT} ${size}px ui-rounded, "SF Pro Rounded", system-ui, sans-serif`;
/** So wide is the line around the letters, for a size of 1. Half of it lies outside of them. */
const OUTLINE = 0.2;
/** Px that letters reach at most out of the box the browser tells for them. */
const BEYOND = 3;

export const isBlank = ({ text }: Words): boolean => !text.trim();

function hold(g: Pen, size: number): void {
  g.font = fontOf(size);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
}

/** Draws letters where they lie, on a canvas that counts in px of the picture. */
export function drawWords(g: Pen, words: readonly Words[]): void {
  for (const { text, x, y, size, colour, outline, turn } of words) {
    g.save();
    hold(g, size);
    if (turn) turnAround(g, { x, y }, turn);
    g.lineWidth = size * OUTLINE;
    g.strokeStyle = '#ffffff';
    if (outline) g.strokeText(text, x, y);
    g.fillStyle = colour;
    g.fillText(text, x, y);
    g.restore();
  }
}
export function turnAround(g: Pen, { x, y }: Point, degrees: number): void {
  g.translate(x, y);
  g.rotate((degrees * Math.PI) / 180);
  g.translate(-x, -y);
}

let ruler: Pen | undefined;
function measure({ text, size }: Words): TextMetrics {
  ruler ??= new OffscreenCanvas(1, 1).getContext('2d')!;
  hold(ruler, size);
  return ruler.measureText(text);
}

/** What a line can reach, with all marks above and below its letters, before it is turned. */
function uprightInk(line: Words): Frame {
  const { actualBoundingBoxLeft, actualBoundingBoxRight, actualBoundingBoxAscent, actualBoundingBoxDescent } = measure(line);
  const edge = (line.outline ? (line.size * OUTLINE) / 2 : 0) + BEYOND;
  return {
    left: line.x - actualBoundingBoxLeft - edge, top: line.y - actualBoundingBoxAscent - edge,
    right: line.x + actualBoundingBoxRight + edge, bottom: line.y + actualBoundingBoxDescent + edge,
  };
}
/** The whole pixels that a line can reach as it lies there. */
function inkOf(line: Words): Frame {
  const { left, top, right, bottom } = uprightInk(line);
  const corners = [[left, top], [right, top], [right, bottom], [left, bottom]].map(([x, y]) => turnedAround(line, { x: x!, y: y! }, line.turn));
  const [across, down] = [corners.map(({ x }) => x), corners.map(({ y }) => y)];
  return { left: Math.floor(Math.min(...across)), top: Math.floor(Math.min(...down)), right: Math.ceil(Math.max(...across)), bottom: Math.ceil(Math.max(...down)) };
}
/** Where a point goes when everything is turned around `middle`. */
function turnedAround(middle: Point, { x, y }: Point, degrees: number): Point {
  if (!degrees) return { x, y };
  const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
  const [u, v] = [x - middle.x, y - middle.y];
  return { x: middle.x + u * cos - v * sin, y: middle.y + u * sin + v * cos };
}

/** The frame around a line before it is turned: as high for `a` as for `Ệ`, unless something reaches out of it. */
export function frameOf(line: Words): Frame {
  const [wide, high] = [Math.max(measure(line).width, line.size) / 2 + line.size / 4, line.size * 0.68];
  const usual = { left: line.x - wide, top: line.y - high, right: line.x + wide, bottom: line.y + high };
  return isBlank(line) ? usual : join(usual, uprightInk(line));
}
/** Whether a point lies in that frame, as the line is turned now. */
export function isOnLine(line: Words, at: Point): boolean {
  const { left, top, right, bottom } = frameOf(line);
  const { x, y } = turnedAround(line, at, -line.turn);
  return x >= left && x < right && y >= top && y < bottom;
}

function inked(line: Words, { left, top, right, bottom }: Frame): Pixels {
  const g = new OffscreenCanvas(right - left, bottom - top).getContext('2d', { willReadFrequently: true })!;
  g.translate(-left, -top);
  drawWords(g, [line]);
  const { data, width, height } = g.getImageData(0, 0, right - left, bottom - top);
  return { data, width, height };
}

type Written = Pick<Look, 'picture' | 'words'>;
/** The frame of the picture with its letters in it: larger than the picture where they reach over its edge. */
export const sheetOf = ({ picture, words }: Written): Frame =>
  words.filter((line) => !isBlank(line)).reduce((all, line) => join(all, inkOf(line)), { left: 0, top: 0, right: picture.width, bottom: picture.height });

/** The picture with its letters in it, as large as `sheetOf` says. */
export function flat({ picture, words }: Written): Pixels {
  const lines = words.filter((line) => !isBlank(line));
  if (!lines.length) return picture;
  const frame = sheetOf({ picture, words });
  const sheet = crop(picture, frame);
  for (const line of lines) {
    const ink = inkOf(line);
    lay(sheet, { picture: inked(line, ink), mask: null }, ink.left - frame.left, ink.top - frame.top);
  }
  return sheet;
}
