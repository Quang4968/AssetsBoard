/** Colours as numbers, and a new colour that keeps the light and shade of what it is laid on. */
export type Rgb = readonly [red: number, green: number, blue: number];

export const hexOf = (colour: Rgb): string => `#${colour.map((part) => Math.round(Math.min(255, Math.max(0, part))).toString(16).padStart(2, '0')).join('')}`;
export const rgbOf = (hex: string): Rgb => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as unknown as Rgb;
/** How light a colour looks, 0 to 255. */
export const lightOf = (red: number, green: number, blue: number): number => 0.3 * red + 0.59 * green + 0.11 * blue;

/**
 * Writes `colour` over the pixel at `i`, as light or dark as that pixel is beside `usual`, the light of the ground around it: folds and stitches stay.
 * Its alpha stays too. Darker ones go down with the colour, lighter ones go up towards white.
 */
export function tint(data: Uint8ClampedArray, i: number, [red, green, blue]: Rgb, light: number, usual: number): void {
  const step = lightOf(data[i]!, data[i + 1]!, data[i + 2]!) - usual;
  const down = step < 0 ? Math.max(0.08, (light + step) / Math.max(light, 1)) : 1;
  const up = Math.max(0, step);
  data[i] = red * down + up; data[i + 1] = green * down + up; data[i + 2] = blue * down + up;
}
