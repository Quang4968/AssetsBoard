/** The sheet that an AI sees of a library: thirty small pictures, each below its number. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COLUMNS, planContact } from '../../../src/web/image/contact.ts';

const some = (count: number) => Array.from({ length: count }, (_, n) => ({ width: 40 + ((n * 97) % 470), height: 40 + ((n * 61) % 470) }));

test('every number stands above its picture, in the order they are read, and nothing covers anything', () => {
  for (const count of [1, 5, 6, 7, 30]) {
    const pictures = some(count);
    const { width, height, numbers, spots } = planContact(pictures);
    assert.deepEqual(numbers.map(({ text }) => text), pictures.map((_, n) => String(n + 1)));
    const cell = width / Math.min(COLUMNS, count);
    spots.forEach((spot, n) => {
      const [left, top] = [(n % COLUMNS) * cell, numbers[n]!.top];
      assert.ok(spot.left >= left && spot.left + spot.width <= left + cell, `${n} is in its column`);
      assert.ok(spot.top >= top + numbers[n]!.size && spot.top + spot.height <= height, `${n} is below its number`);
      const below = numbers[n + COLUMNS];
      if (below) assert.ok(spot.top + spot.height <= below.top, `${n} ends above the next row`);
      const ratio = pictures[n]!.width / pictures[n]!.height;
      assert.ok(Math.abs(spot.width / spot.height - ratio) < 0.05 * ratio + 0.03, 'its shape stays');
      assert.ok(spot.width <= pictures[n]!.width && spot.height <= pictures[n]!.height, 'a small one is not made larger');
    });
  }
});

test('shrunk to what the Claude app takes the numbers can still be read', () => {
  const { width, height, numbers } = planContact(some(30));
  assert.ok((numbers[0]!.size * 768) / Math.max(width, height) >= 19, `${width} x ${height}`);
});

// The real one, in a browser: it is skipped where there is none.
const { page, js, act, open, see } = await import('../page.ts');
act('the worker lays the pictures on it, names them after their pixels, and leaves out what is too small', async () => {
  await open('board=none');
  await page.go(await js<string>(`location.href.replace(/screens\\.html.*/, 'pictures.html')`));
  await see('window.pictures !== undefined', 'the page for pictures');
  // That page has no icon, and the browser asks for one.
  await page.sleep(100);
  page.errors.length = 0;
  const said = await js<{ marks: (string | null)[]; again: string; sizes: number[][]; sheet: [number, number]; at: number[] }>(`await (async () => {
    const work = window.pictures;
    const file = async (w, h, colour, isRound = true) => { const c = new OffscreenCanvas(w, h); const g = c.getContext('2d'); g.fillStyle = colour; if (isRound) { g.ellipse(w / 2, h / 2, w / 3, h / 3, 0, 0, 7); g.fill(); } else g.fillRect(4, 4, 20, 20); return c.convertToBlob(); };
    const all = [await file(900, 900, 'red'), await file(300, 600, 'blue'), await file(200, 200, 'green', false)];
    const made = await Promise.all(all.map((one) => work.sample(one, 512)));
    const size = async (png) => { const b = await createImageBitmap(png); return [b.width, b.height]; };
    const png = await work.contact(made.filter(Boolean).map((one) => one.png));
    const bitmap = await createImageBitmap(png);
    const g = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d'); g.drawImage(bitmap, 0, 0);
    return { marks: made.map((one) => one?.mark ?? null), again: (await work.sample(all[0], 512)).mark, sizes: await Promise.all(made.filter(Boolean).map((one) => size(one.png))),
      sheet: [bitmap.width, bitmap.height], at: [...g.getImageData(90, 128, 1, 1).data, ...g.getImageData(270, 128, 1, 1).data] };
  })()`);
  assert.match(said.marks[0]!, /^[0-9a-f]{20}$/);
  assert.notEqual(said.marks[0], said.marks[1]);
  assert.deepEqual([said.marks[2], said.again], [null, said.marks[0]]);
  assert.deepEqual(said.sizes, [[512, 512], [202, 402]], 'trimmed, and never more than 512 px');
  assert.deepEqual(said.sheet, [360, 218]);
  assert.deepEqual(said.at, [255, 0, 0, 255, 0, 0, 255, 255]);
});
