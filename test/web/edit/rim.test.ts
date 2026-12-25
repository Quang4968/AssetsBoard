/** What the sliders for colours do just beside a part that the wand chose. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recolour, STILL } from '../../../src/web/edit/adjust.ts';
import { look } from '../../../src/web/edit/flood.ts';
import type { Mask } from '../../../src/web/edit/look.ts';
import { changed, joined, within } from '../../../src/web/edit/mask.ts';
import { recolourRim, rimOf } from '../../../src/web/edit/rim.ts';
import type { Pixels } from '../../../src/web/image/pixels.ts';
import { box, draw, type Colour } from '../image/draw.ts';

const [BLUE, BROWN] = [[52, 68, 105], [178, 120, 80]] as const;
const TURN = { ...STILL, hue: 130 };
/** Blue on the left, brown on the right or nothing there, and between them two columns that hold a mix of both. */
function cloth(blue: readonly number[], beyond: readonly number[] | null): Pixels {
  const [width, height] = [24, 12];
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const share = [1, 0.7, 0.3, 0][Math.min(3, Math.max(0, (i % width) - 10))]!;
    const colour = beyond ? blue.map((one, n) => one * share + beyond[n]! * (1 - share)) : blue;
    data.set([...colour, beyond ? 255 : share * 255], i * 4);
  }
  return { data, width, height };
}
const all = ({ width, height }: Pixels) => ({ left: 0, top: 0, right: width, bottom: height });
/** How far the row in the middle is from what it would be if the cloth had had the new colour from the start. */
function off(beyond: readonly number[] | null): number {
  const picture = cloth(BLUE, beyond);
  const { mask } = { mask: look(picture, [{ x: 3.5, y: 6.5, way: 'new' }], null, { tolerance: 26, isNear: true }) };
  const made = picture.data.slice();
  recolour(picture, made, TURN, mask, all(picture));
  recolourRim(picture, made, TURN, rimOf(picture, mask));
  const one: Pixels = { data: Uint8ClampedArray.from([...BLUE, 255]), width: 1, height: 1 };
  const turned = one.data.slice();
  recolour(one, turned, TURN, null, all(one));
  const { data: meant } = cloth([...turned.subarray(0, 3)], beyond);
  const row = 6 * picture.width * 4;
  return Math.max(...Array.from({ length: picture.width * 4 }, (_, n) => (meant[row + 3 + (n - (n % 4))]! ? Math.abs(made[row + n]! - meant[row + n]!) : 0)));
}

test('beside another thing no line stays, neither in the old colour nor in one that nobody asked for', () => {
  assert.ok(off(BROWN) <= 12, `${off(BROWN)}`);
});

test('where the part itself gets see-through its edge has the new colour', () => {
  assert.ok(off(null) <= 3, `${off(null)}`);
});

const GOLD: Colour = [236, 164, 40];
const wand = (picture: Pixels) => look(picture, [{ x: 4.5, y: 4.5, way: 'new' }], null, { tolerance: 26, isNear: true });
/** What a pixel is once the sliders have done their work. */
function slid(picture: Pixels, mask: Mask, shift: Partial<typeof STILL>) {
  const made = picture.data.slice();
  recolour(picture, made, { ...STILL, ...shift }, mask, all(picture));
  recolourRim(picture, made, { ...STILL, ...shift }, rimOf(picture, mask));
  return (x: number, y: number) => [...made.subarray((y * picture.width + x) * 4, (y * picture.width + x) * 4 + 3)];
}
const apart = (a: number[], b: readonly number[]) => Math.max(...a.map((one, n) => Math.abs(one - b[n]!)));

test('a stitch in a colour of its own keeps it, however thin it is', () => {
  const cream: Colour = [252, 222, 158];
  for (const high of [3, 4, 5, 6]) {
    const picture = draw(60, 40, [box(0, 0, 60, 40, GOLD), box(20, 18, 34, 18 + high, cream)]);
    const mask = wand(picture);
    for (const shift of [{ hue: -150 }, { light: -45 }, { colour: -90 }]) {
      const middle = slid(picture, mask, shift)(27, 18 + (high >> 1));
      assert.ok(apart(middle, cream) <= 6, `${high} px high, ${JSON.stringify(shift)}: ${middle}`);
    }
  }
});

test('a dark fold gets darker with the cloth, not black, and in a grey cloth as well', () => {
  for (const [plain, fold] of [[GOLD, [140, 97, 24]], [[170, 168, 166], [58, 61, 59]]] as [Colour, Colour][]) {
    const picture = draw(60, 40, [box(0, 0, 60, 40, plain), box(10, 18, 50, 20, fold)]);
    const now = slid(picture, wand(picture), { light: -50 })(30, 18);
    assert.ok(apart(now, fold.map((one) => one / 2)) <= 12, `${now}`);
  }
});

test('where a lasso cut through one cloth the edge stays as it was cut', () => {
  const picture = draw(60, 40, [box(0, 0, 60, 40, GOLD)]);
  // A cloth is never quite even.
  let seed = 7;
  for (let i = 0; i < picture.data.length; i += 4) { seed = (seed * 16807) % 2147483647; for (let c = 0; c < 3; c++) picture.data[i + c]! += (seed % 25) - 12; }
  const right = within([{ x: 30, y: -5 }, { x: 80, y: -5 }, { x: 80, y: 50 }, { x: 30, y: 50 }], picture);
  const at = slid(picture, changed(wand(picture), (old) => joined(old, right, 'less'), true), { light: -50 });
  for (let y = 2; y < 38; y++) assert.deepEqual([28, 29, 30, 31, 32].map((x) => at(x, y)[0]! < 160), [true, true, false, false, false], `row ${y}`);
});

test('a pale edge or a dark outline between the part and another thing gets grey with it, and not the opposite colour', () => {
  for (const edge of [[255, 228, 200], [95, 55, 45]] as Colour[]) {
    const picture = draw(24, 12, [box(0, 0, 11, 12, [250, 150, 130]), box(11, 0, 12, 12, edge), box(12, 0, 24, 12, [60, 90, 160])]);
    const [red, green, blue] = slid(picture, wand(picture), { colour: -100 })(11, 6) as [number, number, number];
    assert.ok(red >= green - 4 && red >= blue - 4, `${edge} became ${[red, green, blue]}`);
  }
});

test('a thread keeps a colour that is hardly one: pale on dark cloth it is still no glint', () => {
  const [dark, thread]: Colour[] = [[88, 88, 115], [232, 210, 205]];
  const picture = draw(60, 40, [box(0, 0, 60, 40, dark), ...[10, 24, 38].map((x) => box(x, 18, x + 9, 20, thread))]);
  const at = slid(picture, wand(picture), { hue: 130, colour: 60 });
  for (const x of [12, 28, 42]) assert.ok(apart(at(x, 18), thread) <= 8, `${at(x, 18)}`);
});

test('a glint in the colour of the part turns with it, one on what lies beside the part does not', () => {
  const [paint, glint]: Colour[] = [[52, 68, 125], [150, 166, 223]];
  const car = draw(60, 40, [box(0, 0, 60, 40, paint), box(10, 18, 50, 20, glint)]);
  const [red, , blue] = slid(car, wand(car), { hue: 130 })(30, 18) as [number, number, number];
  assert.ok(red > blue + 30, `${[red, blue]}`);
  const edge: Colour = [225, 208, 200];
  const lens = draw(40, 20, [box(0, 0, 20, 20, [50, 44, 45]), box(20, 0, 40, 20, [186, 164, 152]), box(20, 0, 21, 20, edge)]);
  assert.ok(apart(slid(lens, wand(lens), { light: 50 })(20, 10), edge) <= 4, `${slid(lens, wand(lens), { light: 50 })(20, 10)}`);
});

test('an outline in the dark of the part goes along with it, also beside another thing', () => {
  const picture = draw(40, 20, [box(0, 0, 19, 20, GOLD), box(19, 0, 21, 20, GOLD.map((one) => one * 0.4) as unknown as Colour), box(21, 0, 40, 20, [60, 90, 160])]);
  const at = slid(picture, wand(picture), { colour: -100 });
  assert.ok(Math.max(...at(19, 10)) - Math.min(...at(19, 10)) <= 12, `${at(19, 10)}`);
  assert.deepEqual(at(24, 10), [60, 90, 160]);
});

test('beside a stitch a px that is half cloth takes on half of the change', () => {
  const [cream, half]: Colour[] = [[252, 222, 158], [244, 193, 99]];
  const picture = draw(60, 40, [box(0, 0, 60, 40, GOLD), box(12, 17, 48, 20, half), box(12, 18, 48, 19, cream)]);
  const cloth = slid(picture, wand(picture), { hue: 130 })(4, 4);
  const at = slid(picture, wand(picture), { hue: 130 })(30, 17);
  assert.ok(apart(at, half.map((one, n) => one + (cloth[n]! - GOLD[n]!) / 2)) <= 6, `${at}`);
});

test('what a person outlined before the wand came keeps its edge, everywhere else the rim changes as after the wand alone', () => {
  // Cloth on the left, two columns that hold a mix, a wall on the right. Something on the wall is outlined.
  const [blue, wall]: Colour[] = [[52, 68, 125], [236, 200, 150]];
  const mix = (share: number) => blue.map((one, n) => one * share + wall[n]! * (1 - share)) as unknown as Colour;
  const picture = draw(80, 40, [box(0, 0, 80, 40, wall), box(0, 0, 42, 40, mix(0.25)), box(0, 0, 41, 40, mix(0.6)), box(0, 0, 40, 40, blue)]);
  const lasso = within([{ x: 60.5, y: 10 }, { x: 70, y: 10 }, { x: 70, y: 20 }, { x: 60.5, y: 20 }], picture);
  const [alone, after] = [wand(picture), look(picture, [{ x: 4.5, y: 4.5, way: 'more' }], lasso, { tolerance: 26, isNear: true })];
  const row = (mask: Mask, theirs: Mask | null) => { const { at, mixed } = rimOf(picture, mask, theirs); return at.map((i, k) => [i % 80, Math.floor(i / 80), mixed[k]!] as const).filter(([, y]) => y === 15); };
  assert.ok(row(alone, null).length >= 2);
  assert.deepEqual(row(after, lasso), row(alone, null));
  // With the wand inside of an outline the edge is the one of the wand.
  const room = within([{ x: 0, y: 0 }, { x: 55, y: 0 }, { x: 55, y: 40 }, { x: 0, y: 40 }], picture);
  assert.deepEqual(row(look(picture, [{ x: 4.5, y: 4.5, way: 'both' }], room, { tolerance: 26, isNear: true }), room), row(alone, null));
});

test('an outline that is wider than the rim is not cut lengthwise', () => {
  const outline: Colour = [118, 40, 44];
  const picture = draw(40, 20, [box(0, 0, 40, 20, [238, 232, 228]), box(0, 0, 18, 20, [246, 120, 122]), box(18, 0, 22, 20, outline)]);
  const at = slid(picture, wand(picture), { hue: 180 });
  for (let x = 18; x < 22; x++) assert.ok(apart(at(x, 10), outline) <= 12, `column ${x}: ${at(x, 10)}`);
});

test('dots in another hue stay, also when they are as pale as a glint would be', () => {
  const [pink, cream]: Colour[] = [[246, 120, 122], [253, 220, 178]];
  const picture = draw(60, 40, [box(0, 0, 60, 40, pink), ...[12, 24, 36, 48].map((x) => box(x, 18, x + 4, 22, cream))]);
  const at = slid(picture, wand(picture), { hue: 180 });
  for (const x of [13, 25, 37, 49]) assert.ok(apart(at(x, 19), cream) <= 8, `${at(x, 19)}`);
});

test('a mix that lies in the shade gets grey with the part, not blue', () => {
  const [lining, shade]: Colour[] = [[240, 212, 165], [196, 128, 52]];
  const picture = draw(24, 12, [box(0, 0, 24, 12, lining), box(0, 0, 12, 12, shade), box(0, 0, 11, 12, GOLD)]);
  const [red, green, blue] = slid(picture, wand(picture), { colour: -100 })(11, 6) as [number, number, number];
  assert.ok(blue <= red + 4 && blue <= green + 4, `${[red, green, blue]}`);
});
