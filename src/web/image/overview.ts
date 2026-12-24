/** One picture with every item in its relative size and its name below. Only arithmetic: the worker measures and draws the letters. */
import type { Pixels } from './pixels.ts';

const WIDEST = 4096;
/** Many items are drawn smaller to stay below this height, but not below a tenth of their size. */
const TALL = 4096;

export interface Words { text: string; size: number; bold: boolean; left: number; top: number }
export interface Spot { left: number; top: number; width: number; height: number }
export interface Plan { width: number; height: number; title: Words; labels: Words[]; spots: Spot[] }
/** Width of a text in pixels. */
export type Measure = (text: string, size: number, bold: boolean) => number;
interface Named { label: string; width: number; height: number }

export function planOverview(entries: Named[], title: string, measure: Measure): Plan {
  const largest = Math.min(1, WIDEST / 2 / Math.max(1, ...entries.map((entry) => entry.width)));
  const scaled = (length: number, scale: number) => Math.max(1, Math.round(length * scale));
  for (let scale = largest; ; scale *= 0.92) {
    const plan = arrange(entries.map(({ label, width, height }) => ({ label, width: scaled(width, scale), height: scaled(height, scale) })), title, measure);
    if (plan.height <= TALL || scale < largest / 10) return plan;
  }
}

/** Rows from left to right, items standing on one line, names below them. */
function arrange(entries: Named[], title: string, measure: Measure): Plan {
  const sizes = entries.map(({ width, height }) => Math.max(width, height)).sort((a, b) => a - b);
  const letters = Math.min(44, Math.max(16, Math.round((sizes[sizes.length >> 1] ?? 0) * 0.085)));
  const [border, gap] = [2 * letters, Math.round(1.5 * letters)];
  // A small item gets a wider cell, so that its name fits.
  const cells = entries.map(({ width }) => Math.max(width, 9 * letters));
  const area = entries.reduce((sum, { height }, n) => sum + (cells[n]! + gap) * (height + 4 * letters), 0);
  // About three wide to two high.
  const breadth = Math.min(WIDEST - 2 * border, Math.max(Math.sqrt(area * 1.5), ...cells));

  const heading: Words = { text: '', size: Math.round(1.6 * letters), bold: true, left: border, top: border };
  const measureHeading = (text: string) => measure(text, heading.size, true);
  const measureLabel = (text: string) => measure(text, letters, false);
  const plan: Plan = { width: 0, height: 0, title: heading, labels: [], spots: [] };
  let top = heading.top + 2 * heading.size;
  let farthest = Math.min(measureHeading(title), 30 * letters);
  for (let first = 0; first < entries.length;) {
    let end = first;
    let used = 0;
    while (end < entries.length && (end === first || used + cells[end]! <= breadth)) used += cells[end++]! + gap;
    farthest = Math.max(farthest, used - gap);
    const floor = top + Math.max(...entries.slice(first, end).map((entry) => entry.height));
    for (let left = border; first < end; left += cells[first++]! + gap) {
      const { label, width, height } = entries[first]!;
      const middle = left + cells[first]! / 2;
      const text = shorten(label, cells[first]! + gap / 2, measureLabel);
      plan.spots.push({ left: Math.round(middle - width / 2), top: floor - height, width, height });
      plan.labels.push({ text, size: letters, bold: false, left: Math.round(middle - measureLabel(text) / 2), top: floor + Math.round(0.4 * letters) });
    }
    top = floor + 4 * letters;
  }
  heading.text = shorten(title, farthest, measureHeading);
  plan.width = Math.ceil(farthest) + 2 * border;
  plan.height = top + (entries.length ? -2 * letters : 0) + border;
  return plan;
}

/** Cuts a text that is too long, with an ellipsis, never inside a letter. */
export function shorten(text: string, widest: number, measure: (text: string) => number): string {
  const whole = text.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (measure(whole) <= widest) return whole;
  const letters = Array.from(new Intl.Segmenter('vi').segment(whole), (part) => part.segment);
  const start = (count: number) => `${letters.slice(0, count).join('').trimEnd()}…`;
  let [fits, over] = [0, letters.length];
  while (over - fits > 1) { const half = (fits + over) >> 1; if (measure(start(half)) <= widest) fits = half; else over = half; }
  return start(fits);
}

/** The largest place inside a spot that keeps the picture's shape, standing on the floor of the spot. */
export function place(picture: { width: number; height: number }, spot: Spot): Spot {
  const scale = Math.min(spot.width / picture.width, spot.height / picture.height);
  const [width, height] = [Math.max(1, Math.round(picture.width * scale)), Math.max(1, Math.round(picture.height * scale))];
  return { left: spot.left + ((spot.width - width) >> 1), top: spot.top + spot.height - height, width, height };
}

/** Lays a picture over a solid one. */
export function layOver(base: Pixels, picture: Pixels, left: number, top: number): void {
  for (let y = Math.max(0, -top); y < Math.min(picture.height, base.height - top); y++) {
    for (let x = Math.max(0, -left); x < Math.min(picture.width, base.width - left); x++) {
      const from = (y * picture.width + x) * 4;
      const to = ((top + y) * base.width + left + x) * 4;
      const alpha = picture.data[from + 3]! / 255;
      if (alpha) for (let c = 0; c < 3; c++) base.data[to + c] = base.data[to + c]! + (picture.data[from + c]! - base.data[to + c]!) * alpha;
    }
  }
}
