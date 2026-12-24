/**
 * What the sliders for colours do to a picture: the same as the filters brightness, contrast, saturate and hue-rotate of a browser one after
 * the other, but in one go and without a canvas, so that see-through edges keep their colour.
 */
import type { Frame, Pixels } from '../../shared/types.ts';
import type { Adjust, Mask } from './look.ts';

/** Where the sliders stand. */
export type Shift = Omit<Adjust, 'from'>;
export const STILL: Shift = { light: 0, contrast: 0, colour: 0, hue: 0 };
export const isStill = ({ light, contrast, colour, hue }: Shift): boolean => !light && !contrast && !colour && !hue;

type Grid = readonly (readonly number[])[];
const grid = (cell: (row: number, column: number) => number): Grid => [0, 1, 2].map((row) => [0, 1, 2].map((column) => cell(row, column)));
/** How much red, green and blue add to the light of a pixel, and how a colour turns around the greys: the numbers of the filters. */
const LIGHT = [0.213, 0.715, 0.072];
const TURN: Grid = [[-0.213, -0.715, 0.928], [0.143, 0.14, -0.283], [-0.787, 0.715, 0.072]];
/** What is left of a colour when its grey is taken away. */
const PURE = grid((row, column) => (row === column ? 1 : 0) - LIGHT[column]!);

/** Row by row, what red, green and blue give to the new red, the new green and the new blue. */
function mixOf({ colour, hue }: Shift): Grid {
  const [much, angle] = [1 + colour / 100, (hue * Math.PI) / 180];
  const strong = grid((row, column) => LIGHT[column]! + PURE[row]![column]! * much);
  const turned = grid((row, column) => LIGHT[column]! + PURE[row]![column]! * Math.cos(angle) + TURN[row]![column]! * Math.sin(angle));
  return grid((row, column) => turned[row]!.reduce((sum, part, n) => sum + part * strong[n]![column]!, 0));
}

const within = (value: number): number => Math.min(255, Math.max(0, value));
/** Brightness and contrast ask only how strong a colour is, not which one. */
const toneOf = ({ light, contrast }: Shift) => (value: number): number => within((within(value * (1 + light / 100)) - 127.5) * (1 + contrast / 100) + 127.5);

/** Whole numbers are added faster: these count in parts of 4096. */
const FINE = 12;
/** For each of the 256 values of red, green and blue what it gives to the new red, then to the new green, then to the new blue. */
function tableOf(shift: Shift): Int32Array {
  const [mix, tone] = [mixOf(shift), toneOf(shift)];
  const table = new Int32Array(9 * 256);
  for (let n = 0; n < table.length; n++) {
    const [row, column] = [Math.floor(n / 768), (n >> 8) % 3];
    // The half that rounds a sum goes with its first part.
    table[n] = Math.round(mix[row]![column]! * tone(n & 255) * (1 << FINE)) + (column ? 0 : 1 << (FINE - 1));
  }
  return table;
}

/**
 * Writes the picture `from` with other colours into `to`, which is as large and holds `from` or an earlier such picture. Only what lies in
 * `part` is written. With a mask a pixel changes as much as it belongs to the area. Alpha stays.
 */
export function recolour(from: Pixels, to: Uint8ClampedArray, shift: Shift, mask: Mask | null, part: Frame): void {
  const { data, width } = from;
  const table = tableOf(shift);
  for (let y = part.top; y < part.bottom; y++) {
    for (let p = y * width + part.left, i = p * 4; p < y * width + part.right; p++, i += 4) {
      const much = mask ? mask.data[p]! : 255;
      if (!much || !data[i + 3]) continue;
      const [red, green, blue] = [data[i]!, data[i + 1]!, data[i + 2]!];
      const newRed = (table[red]! + table[256 + green]! + table[512 + blue]!) >> FINE;
      const newGreen = (table[768 + red]! + table[1024 + green]! + table[1280 + blue]!) >> FINE;
      const newBlue = (table[1536 + red]! + table[1792 + green]! + table[2048 + blue]!) >> FINE;
      if (much === 255) { to[i] = newRed; to[i + 1] = newGreen; to[i + 2] = newBlue; continue; }
      const share = much / 255;
      to[i] = red + (within(newRed) - red) * share; to[i + 1] = green + (within(newGreen) - green) * share; to[i + 2] = blue + (within(newBlue) - blue) * share;
    }
  }
}
