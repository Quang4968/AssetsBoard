/** Where the picture lies on the table, worked out without the page. */
import type { Point } from './look.ts';
import type { Camera } from './overlay.ts';

export interface Size { width: number; height: number }

/** Smaller only when all of a very large picture shall be seen. */
const LEAST = 0.1;
const MOST = 32;
const STEPS = [0.1, 0.15, 0.25, 0.35, 0.5, 0.65, 0.8, 1, 1.25, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, MOST];
/** Around the picture when all of it is shown, in px of the screen, and what the row of buttons takes below it. */
const AIR = 20;
const BELOW = 44;
/** A second line of them, in a table of these widths. In a narrower or a low one they stay in one line and scroll, see .edit-buttons in edit.css. */
const LINE = 32;
const TWO_LINES = [440, 690] as const;
const LOW = 420;
/** A table lower than this has no room to give away: there the buttons lie over the picture. */
const LOWEST = 300;
/** The picture is not made larger than this to fill the table. */
const CLOSE = 4;
/** One event of a wheel makes it at most so many times as large or as small. */
const LEAP = 1.6;
/** A pinch comes as a wheel with ctrl, in steps smaller than one notch of a real wheel. */
const NOTCH = 50;

const between = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value));

/** All of the picture in the middle, as large as there is room for. */
export function fitted(picture: Size, table: Size): Camera {
  const { width: w, height } = table;
  const isLow = height <= LOW;
  const air = isLow ? AIR / 2 : AIR;
  const hasTwo = !isLow && w > TWO_LINES[0] && w < TWO_LINES[1];
  const h = height - (height < LOWEST ? 0 : hasTwo ? BELOW + LINE : BELOW);
  const scale = Math.min(CLOSE, Math.max(1, w - 2 * air) / picture.width, Math.max(1, h - 2 * air) / picture.height);
  return { x: (w - picture.width * scale) / 2, y: (h - picture.height * scale) / 2, scale };
}

/** Another zoom: the point `at` of the table keeps what it shows. `whole`: the zoom at which all of the picture is seen. */
export function zoomed({ x, y, scale }: Camera, wish: number, at: Point, whole: number): Camera {
  const next = between(wish, Math.min(LEAST, whole), MOST);
  const by = next / scale;
  return { x: at.x - (at.x - x) * by, y: at.y - (at.y - y) * by, scale: next };
}

/** The next step in (1) or out (-1). */
export const nextStep = (scale: number, steps: 1 | -1): number =>
  (steps > 0 ? STEPS.find((step) => step > scale * 1.01) ?? MOST : STEPS.findLast((step) => step < scale * 0.99) ?? 0);

/** How many times as large one event of a wheel makes the picture. */
export const wheelZoom = (delta: number, isPinch: boolean): number =>
  between(Math.exp(-delta * (isPinch && Math.abs(delta) < NOTCH ? 0.01 : 0.0025)), 1 / LEAP, LEAP);

/** Moved back as far as it takes: the middle of the table always lies on the picture. So it is never lost, and every zoom leads into it. */
export function kept({ x, y, scale }: Camera, picture: Size, table: Size): Camera {
  const back = (at: number, size: number, room: number) => between(at, room / 2 - size * scale, room / 2);
  return { x: back(x, picture.width, table.width), y: back(y, picture.height, table.height), scale };
}

/** The table has another size: what was in its middle stays there. */
export const resized = ({ x, y, scale }: Camera, was: Size, now: Size): Camera =>
  ({ x: x + (now.width - was.width) / 2, y: y + (now.height - was.height) / 2, scale });

/** A picture of another size takes the place of the one before: their middles lie on each other. */
export const swapped = ({ x, y, scale }: Camera, was: Size, now: Size): Camera =>
  ({ x: x + ((was.width - now.width) * scale) / 2, y: y + ((was.height - now.height) * scale) / 2, scale });

/** On whole px of the screen: only there the squares of the pixels are sharp. */
export const snapped = ({ x, y, scale }: Camera, ratio: number): Camera => ({ x: Math.round(x * ratio) / ratio, y: Math.round(y * ratio) / ratio, scale });
