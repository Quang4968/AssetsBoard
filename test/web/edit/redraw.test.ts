/** Outlining the chosen part: what the image tool gets to see, and what the board goes by when the picture is back. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Area, Look } from '../../../src/web/edit/look.ts';
import { byWand } from '../../../src/web/edit/mask.ts';
import { asSaved, askForArea, outline, partOf } from '../../../src/web/edit/redraw.ts';
import type { Studio } from '../../../src/web/edit/studio.ts';
import { lineOf, seamOf } from '../../../src/web/image/graft.ts';
import type { Pixels } from '../../../src/web/image/pixels.ts';
import { crop } from '../../../src/web/image/pixels.ts';
import { BLUE, box, disc, draw, pixel, RED } from '../image/draw.ts';

const PINK = [255, 59, 107, 255];
/** `share`: how much a pixel belongs to the area, 0 to 1. */
const areaOf = (width: number, height: number, share: (x: number, y: number) => number): Area =>
  ({ mask: { data: Uint8ClampedArray.from({ length: width * height }, (_, n) => share(n % width, Math.floor(n / width)) * 255), width, height }, seeds: [], before: null });
const round = (x: number, y: number, radius: number) => (u: number, v: number) => (Math.hypot(u - x, v - y) <= radius ? 1 : 0);
const at = ({ data, width }: Pixels, x: number, y: number) => data[(y * width + x) * 4 + 3]!;
const isPink = (picture: Pixels, x: number, y: number) => pixel(picture, x, y).join() === PINK.join();
/** Whether a way leads from the middle of the part out of the picture without crossing the line. */
function leaks(picture: Pixels, x: number, y: number): boolean {
  const seen = new Set<number>();
  const next = [[x, y] as const];
  for (let spot = next.pop(); spot; spot = next.pop()) {
    const [u, v] = spot;
    if (u < 0 || v < 0 || u >= picture.width || v >= picture.height) return true;
    if (seen.has(v * picture.width + u) || isPink(picture, u, v)) continue;
    seen.add(v * picture.width + u);
    // Corners as well: a line that hangs together by corners only has gaps for the eye.
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) next.push([u + dx, v + dy]);
  }
  return false;
}

test('a pink line with white beside it runs around the part, on a copy, and nothing else changes', () => {
  const picture = draw(300, 200, [disc(150, 100, 90, RED)]);
  const before = picture.data.slice();
  const { outlined, inside } = outline({ picture, part: partOf(areaOf(300, 200, round(150, 100, 30))) });
  assert.deepEqual([outlined.width, outlined.height, inside.width, inside.height], [300, 200, 300, 200], 'no room where none is needed');
  assert.ok(picture.data.every((value, i) => value === before[i]));
  const [seam, line] = [seamOf(300), lineOf(300)];
  assert.equal(line, 3, 'at least 3 px');
  assert.equal(lineOf(1024), 7);
  for (let x = 150; x < 300; x++) {
    const far = x - 150 - 30;
    assert.equal(isPink(outlined, x, 100), far > seam && far <= seam + line, `x ${x}`);
    assert.equal(at(inside, x, 100), far <= seam ? 255 : 0, `x ${x}`);
    const isWhite: boolean = far === seam || far === seam + line + 1;
    if (!isPink(outlined, x, 100)) assert.deepEqual(pixel(outlined, x, 100), isWhite ? [255, 255, 255, 255] : pixel(picture, x, 100), `x ${x}`);
  }
  assert.equal(leaks(outlined, 150, 100), false);
});

test('where the part touches the border both copies get the same room, and the line is whole there too', () => {
  const picture = draw(200, 260, [disc(100, 130, 95, RED)]);
  for (const [x, y] of [[100, 0], [0, 130], [199, 259], [100, 5]] as const) {
    const { outlined, inside } = outline({ picture, part: partOf(areaOf(200, 260, round(x, y, 24))) });
    const room = (outlined.width - 200) / 2;
    assert.ok(room > lineOf(260) && Number.isInteger(room));
    assert.deepEqual([outlined.width, outlined.height], [200 + 2 * room, 260 + 2 * room]);
    assert.deepEqual([inside.width, inside.height], [outlined.width, outlined.height]);
    assert.equal(leaks(outlined, x + room, y + room), false, `around ${x}, ${y}`);
    assert.equal(at(inside, x + room, y + room), 255);
    assert.deepEqual(pixel(outlined, 100 + room, 200 + room), pixel(picture, 100, 200), 'the picture lies in the middle');
  }
});

test('a part that reaches the border goes on behind it, straight up and by a quarter of the picture: there is the place for a hat', () => {
  const picture = draw(200, 260, [disc(100, 130, 95, RED)]);
  const { inside } = outline({ picture, part: partOf(areaOf(200, 260, round(100, 4, 24))) });
  const room = (inside.width - 200) / 2;
  const has = (...spots: [number, number][]) => spots.map(([x, y]) => (at(inside, x + room, y + room) ? 1 : 0)).join('');
  assert.equal(has([100, -1], [100, -60], [80, -60], [120, -60]), '1111', 'over the part');
  assert.equal(has([100, -70], [60, -5], [140, -5], [100, 265], [-5, 130]), '00000', 'higher up, beside it, and at the other borders');
  const photo = draw(200, 260, [disc(100, 130, 95, RED)], BLUE);
  assert.ok(outline({ picture: photo, part: partOf(areaOf(200, 260, round(100, 4, 24))) }).inside.width < 200 + 2 * 20, 'a picture with a background ends where it ends');
});

test('what the wand left out inside of the part belongs to it, a hole that was drawn stays one', () => {
  // A bow with a stitch and a button.
  const cloth = (x: number, y: number) => (x >= 10 && x < 50 && y >= 10 && y < 40 ? 1 : 0);
  const area = areaOf(60, 50, (x, y) => (cloth(x, y) && !(x >= 15 && x < 20 && y === 20) && !round(35, 25, 5)(x, y) ? 1 : 0));
  const has = (...spots: [number, number][]) => { const part = partOf(area); return spots.map(([x, y]) => part[y * 60 + x]).join(''); };
  assert.equal(has([17, 20], [35, 25], [12, 12], [5, 5]), '0010', 'drawn with the lasso');
  byWand(area.mask, () => areaOf(60, 50, cloth).mask);
  assert.equal(has([17, 20], [35, 25], [12, 12], [5, 5]), '1110');
  assert.equal([...partOf(areaOf(4, 1, (x) => [0, 0.4, 0.6, 1][x]!))].join(''), '0011', 'half of it counts');
});

const lookOf = (picture: Pixels, area: Area | null, words: Look['words'] = []): Look => ({ picture, area, words, sources: [], piece: null, adjust: null, tilt: null });

test('saved first, the picture is trimmed, and the part moves along', () => {
  const picture = draw(100, 80, [box(30, 20, 70, 60, RED)]);
  const { picture: saved, part } = asSaved(lookOf(picture, areaOf(100, 80, round(40, 30, 6))))!;
  assert.deepEqual([saved.width, saved.height], [42, 42]);
  assert.deepEqual([part[11 * 42 + 11], part[11 * 42 + 17], part[11 * 42 + 18], part.length], [1, 1, 0, 42 * 42]);
  assert.equal(asSaved(lookOf(draw(100, 80, []), areaOf(100, 80, round(40, 30, 6)))), null, 'everything was wiped away');
});

test('letters that reach over an edge make the picture larger, and the part stays where it was', () => {
  const picture = draw(100, 80, [box(1, 1, 99, 79, RED)]);
  // The way letters.ts does it: room on the left and at the top only, and the letters there.
  const sheet = { left: -12, top: -7, right: 100, bottom: 80 };
  const lay = ({ picture: from }: Pick<Look, 'picture' | 'words'>) => {
    const whole = crop(from, sheet);
    for (let y = 1; y < 20; y++) for (let x = 1; x < 40; x++) whole.data.set([...BLUE, 255], (y * whole.width + x) * 4);
    return whole;
  };
  const { picture: saved, part } = asSaved(lookOf(picture, areaOf(100, 80, round(60, 50, 4)), [{ text: 'a', x: 8, y: 4, size: 20, colour: '#0000ff', outline: false, turn: 0 }]), lay, () => sheet)!;
  assert.deepEqual([saved.width, saved.height], [112, 87]);
  const middle = [...part].flatMap((is, n) => (is ? [[n % saved.width, Math.floor(n / saved.width)]] : [])).reduce(([a, b], [x, y]) => [a! + x!, b! + y!], [0, 0]).map((sum) => sum / part.filter(Boolean).length);
  assert.deepEqual(middle, [72, 57]);
});

/** A window with nothing around it: what is asked of the store, the box and the window, in order. `during`: what the person does while a picture is written. */
async function asking(look: Look, isChanged = false, during: (name: string, window: { look: Look; dialog: { open: boolean } }) => void = () => {}) {
  const asked: string[] = [];
  const dialog = Object.assign(new EventTarget(), { open: true });
  const window = { look, dialog };
  const studio = {
    desk: {
      store: {
        keepArea: async ({ width }: Pixels, inside: Pixels) => { asked.push(`keep ${width} ${inside.width}`); during('keep', window); return 'vung-1.png'; },
        addTouchedUp: async (id: string, { width }: Pixels, instead: boolean) => { asked.push(`version of ${id}, ${width} wide, instead ${instead}`); during('version', window); return 'v2'; },
      },
      prompt: { openFor: ({ picture, file }: { picture: string; file: string }) => { asked.push(`box for ${picture} ${file}`); } },
    },
    picture: 'v1', work: { now: () => window.look, isChanged: () => isChanged }, table: { el: { closest: () => dialog } },
    say: (text: string) => { asked.push(text); }, made: (id: string) => { asked.push(`made ${id}`); }, close: () => { asked.push('closed'); dialog.dispatchEvent(new Event('close')); },
  };
  await askForArea(studio as unknown as Studio);
  return asked;
}

test('without an area it says what to do, and the window stays', async () => {
  const picture = draw(100, 80, [box(30, 20, 70, 60, RED)]);
  assert.deepEqual(await asking(lookOf(picture, null)), ['Chưa có vùng nào. Khoanh quanh chỗ cần vẽ lại, rồi bấm lại nút này.']);
  assert.deepEqual(await asking(lookOf(picture, areaOf(100, 80, round(5, 5, 3))), true), ['Vùng khoanh nằm ngoài hình. Khoanh lại chỗ cần vẽ, rồi bấm lại nút này.'], 'trimmed away');
});

test('the box is asked about the picture itself, or about what was made of it so far', async () => {
  const picture = draw(100, 80, [box(30, 20, 70, 60, RED)]);
  const area = areaOf(100, 80, round(50, 40, 6));
  assert.deepEqual((await asking(lookOf(picture, area))).slice(1), ['keep 100 100', 'closed', 'box for v1 vung-1.png']);
  assert.deepEqual((await asking(lookOf(picture, area), true)).slice(1), ['keep 42 42', 'version of v1, 42 wide, instead false', 'closed', 'box for v2 vung-1.png']);
});

test('what is painted while the pictures are written is not lost: the window stays, and says to press again', async () => {
  const picture = draw(100, 80, [box(30, 20, 70, 60, RED)]);
  const look = lookOf(picture, areaOf(100, 80, round(50, 40, 6)));
  const paint = (when: string) => (name: string, window: { look: Look }) => { if (name === when) window.look = { ...look, picture: { ...picture } }; };
  const again = 'Ảnh hoặc vùng khoanh vừa được sửa thêm nên chưa nhờ vẽ lại. Bấm lại nút này khi sửa xong.';
  assert.deepEqual((await asking(look, false, paint('keep'))).slice(1), ['keep 100 100', again]);
  assert.deepEqual((await asking(look, true, paint('version'))).slice(1), ['keep 42 42', 'version of v1, 42 wide, instead false', again, 'made v2'], 'and the version is there');
});

test('closed without saving meanwhile, nothing is put on the board', async () => {
  const picture = draw(100, 80, [box(30, 20, 70, 60, RED)]);
  const shut = (_: string, { dialog }: { dialog: { open: boolean } }) => { dialog.open = false; };
  assert.deepEqual((await asking(lookOf(picture, areaOf(100, 80, round(50, 40, 6))), true, shut)).slice(1), ['keep 42 42']);
});
