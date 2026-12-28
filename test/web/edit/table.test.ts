/** The table with a mouse and a trackpad: moving the picture, making it larger, and what lies over it. */
import assert from 'node:assert/strict';
import type { Spot } from '../../../src/shared/types.ts';
import { act, frame, heard, js, lay, lies, page, row, see, under } from './tablepage.ts';

const near = (one: number[], other: number[], what: string, by = 0.004) =>
  assert.ok(one.every((value, n) => Math.abs(value - other[n]!) <= by), `${what}: ${one.map((value) => value.toFixed(4))} beside ${other.map((value) => value.toFixed(4))}`);
const wheel = async (dx: number, dy: number, mods?: string, [x, y]: Spot = [500, 200]) => { await page.wheel(x, y, dx, dy, { mods }); await frame(); };

act('a wheel moves the picture, with Shift to the side', async () => {
  await lay();
  const [left, top, width, height] = await lies();
  assert.deepEqual([width / height, left > 0, top > 0], [4 / 3, true, true], 'all of it is there');
  await wheel(30, 45);
  assert.deepEqual(await lies(), [left - 30, top - 45, width, height]);
  await wheel(0, 20, 'shift');
  assert.deepEqual(await lies(), [left - 50, top - 45, width, height]);
});

act('a pinch and the wheel with the key for commands make it larger around the pointer, never by more than 1.6 at once', async () => {
  await lay();
  const at: Spot = [500, 200];
  const before = await under(at);
  for (const mods of ['ctrl', 'meta']) {
    await js('table.fit()');
    await frame();
    const [, , width] = await lies();
    await wheel(0, -20, mods, at);
    const [, , larger] = await lies();
    assert.ok(larger > width, `${mods}: ${width} to ${larger}`);
    near(await under(at), before, `${mods} keeps what is under the pointer`);
    await wheel(0, -100_000, mods, at);
    near([(await lies())[2] / larger], [1.6], `${mods}, a wheel gone wild`);
  }
  assert.ok((await js<string[]>('told')).includes('scale'));
});

act('the middle button moves it, and so does a press while the space bar is held: the tool hears nothing', async () => {
  await lay();
  const [left, top] = await lies();
  await page.drag(300, 300, 340, 270, { button: 'middle' });
  await frame();
  assert.deepEqual((await lies()).slice(0, 2), [left + 40, top - 30]);
  await js('table.pan(true)');
  assert.equal(await js('table.el.style.cursor'), 'grab');
  await page.drag(300, 300, 280, 310);
  await frame();
  assert.deepEqual((await lies()).slice(0, 2), [left + 20, top - 20]);
  await js('table.pan(false)');
  assert.deepEqual((await heard()).filter((what) => !what.startsWith('hover')), []);
});

act('however far it is pushed, the middle of the table lies on it', async () => {
  await lay();
  for (const [dx, dy] of [[9000, 0], [0, 9000], [-9000, 0], [0, -9000]] as const) {
    await wheel(dx, dy);
    const [x, y] = await under([400, 300]);
    assert.ok(x >= -0.001 && x <= 1.001 && y >= -0.001 && y <= 1.001, `${dx}, ${dy}: ${x}, ${y}`);
  }
});

act('a table of another size shows the same in its middle, and all of the picture as long as nobody has moved it', async () => {
  await lay();
  const size = async (width: number, height: number) => { await js(`Object.assign(document.querySelector('dialog.edit').style, { width: '${width}px', height: '${height}px' })`); await frame(); };
  await size(500, 320);
  const [left, top, width, height] = await lies();
  assert.ok(left >= 0 && top >= 0 && left + width <= 500 && top + height <= 320, `${await lies()}`);
  await js('table.zoomTo(3)');
  await frame();
  await wheel(90, 40, undefined, [200, 200]);
  const before = await under([250, 160]);
  await size(760, 540);
  near(await under([380, 270]), before, 'the middle');
  assert.equal(await js('table.scale()'), 3);
});

act('very near the pixels are squares with sharp edges, on a fine screen too', async () => {
  for (const ratio of [1, 2]) {
    await lay({ width: 60, height: 40, ratio });
    await js('table.zoomTo(12)');
    await frame();
    const [left, top] = await lies();
    // From the edge of the picture on: eight squares of 12 px.
    const seen = (await row(Math.ceil(left), Math.round(top) + 6, 96)).map(([red]) => red);
    assert.equal(seen.length, 96 * ratio);
    const steps = seen.flatMap((red, n) => (n && red !== seen[n - 1] ? [n] : []));
    assert.deepEqual([new Set(seen).size, steps.length], [2, 7], `two shades and nothing between them, at ${ratio}: ${seen.slice(0, 40)}`);
    assert.ok(steps.every((n, i) => !i || Math.abs(n - steps[i - 1]! - 12 * ratio) <= 1), `${steps}`);
  }
});

act('the edge of an area goes along with the picture, and is drawn anew only for another area or when a zoom has come to rest', async () => {
  await lay({ area: true });
  /** The first px of the row that is white: the line at the left of the area. */
  const line = async () => { const from = Math.max(0, Math.round((await lies())[0])); const seen = await row(from, 300, 500); return from + seen.findIndex((one) => one.every((part) => part > 200)); };
  const [left, , width] = await lies();
  near([await line()], [left + width / 3], 'it lies on the edge', 3);
  assert.equal(await js('drawn'), 0);
  for (let n = 0; n < 12; n++) { await wheel(-9, 5); await page.move(300 + n * 9, 200 + n * 5); }
  assert.equal(await js('drawn'), 0, 'the picture and the pointer were moved');
  near([await line()], [left + 108 + width / 3], 'it went along', 3);
  // Its ring is white too.
  await page.move(1200, 700);
  for (const zoom of [2.2, 2.6, 3]) {
    await js(`table.zoomTo(${zoom})`);
    await frame();
    const [at, , wide] = await lies();
    near([await line()], [at + wide / 3], `at ${zoom} it lies on the edge`, 5);
  }
  await see('drawn > 0', 'it is sharp again');
  await page.sleep(200);
  // From here a slow machine has come to rest between two of these zooms, and from inside the page it cannot.
  const before = await js<number>('drawn');
  await js('await (async () => { for (const zoom of [2.6, 2.2, 1.8]) { table.zoomTo(zoom); await new Promise(requestAnimationFrame); } })()');
  await see(`drawn > ${before}`, 'it is sharp once more');
  await page.sleep(200);
  assert.equal(await js('drawn'), before + 1, 'once is enough');
  await js('work.step({ area: third() })');
  await frame();
  assert.equal(await js('drawn'), before + 2);
  await js('work.step({ area: null })');
  await frame();
  assert.equal(await js(`document.querySelector('.edit-edge').hidden`), true);
});

act('a part of the edge that comes into sight from far away is there as well, at once', async () => {
  await lay({ area: true });
  const isThere = async () => {
    const [left, , width] = await lies();
    const at = left + width / 3;
    assert.ok(at > 0 && at < 800, `the edge is on the table: ${at}`);
    const seen = await row(Math.round(at) - 6, 300, 12);
    assert.ok(seen.some((one) => one.every((part) => part > 235)), `white: ${JSON.stringify(seen)}`);
  };
  await js('table.zoomTo(16)');
  await frame();
  for (let n = 0; n < 4; n++) await wheel(-270, 0);
  await isThere();
  // So near that it lies outside, then away from it again without a rest.
  await js('table.zoomTo(32, { clientX: 700, clientY: 300 })');
  await page.sleep(250);
  for (const zoom of [24, 16.5]) { await js(`table.zoomTo(${zoom}, { clientX: 700, clientY: 300 })`); await frame(); }
  await isThere();
});
