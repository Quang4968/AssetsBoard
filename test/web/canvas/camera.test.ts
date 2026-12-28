import assert from 'node:assert/strict';
import { test } from 'node:test';
import { around, type Box } from '../../../src/core/box.ts';
import { DROP, fitted, NEWS, nextStep, revealed, shownIn, underway, zoomed } from '../../../src/web/canvas/camera.ts';
import { shapeOf } from '../../../src/web/canvas/arrows.ts';
import type { Camera } from '../../../src/web/canvas/parts.ts';

const box = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h });
const near = (a: number, b: number, by = 1e-9) => Math.abs(a - b) < by;
/** Where a box of the canvas is on the page. */
const onPage = ({ x, y, scale }: Camera, { x: left, y: top, w, h }: Box): Box => box(x + left * scale, y + top * scale, w * scale, h * scale);
const isIn = (inner: Box, outer: Box) => inner.x >= outer.x - 1e-6 && inner.y >= outer.y - 1e-6
  && inner.x + inner.w <= outer.x + outer.w + 1e-6 && inner.y + inner.h <= outer.y + outer.h + 1e-6;
/** The free space between the bars and the box, with a card on the left. */
const free = box(316, 64, 1112, 756);
/** With room for a name above it. */
const named = ({ x, y, w, h }: Box): Box => box(x, y - 22, w, h + 22);

test('zooming keeps the point under the pointer, between 10% and 800%', () => {
  const next = zoomed({ x: 40, y: -300, scale: 0.8 }, 2, { x: 500, y: 400 });
  assert.ok(near((500 - next.x) / next.scale, (500 - 40) / 0.8) && near((400 - next.y) / next.scale, (400 + 300) / 0.8));
  const at = { x: 10, y: 20 };
  assert.deepEqual([zoomed({ x: 0, y: 0, scale: 1 }, 99, at).scale, zoomed({ x: 0, y: 0, scale: 1 }, 0.001, at).scale], [8, 0.1]);
  const most = { x: 3, y: 4, scale: 8 };
  assert.deepEqual(zoomed(most, 20, at), most, 'at the end it does not slide away');
});

test('plus and minus go up and down the same steps', () => {
  const steps = (from: number, to: number, way: 1 | -1) => {
    const all = [];
    for (let scale = from; scale !== to; scale = nextStep(scale, way)) all.push(scale);
    return [...all, to];
  };
  assert.deepEqual(steps(0.1, 8, 1), steps(8, 0.1, -1).reverse());
  assert.deepEqual([nextStep(0.77, 1), nextStep(0.77, -1), nextStep(8, 1), nextStep(0.1, -1)], [0.8, 0.65, 8, 0.1]);
});

test('what is fitted lies whole in the free space with its names, at most at its own size', () => {
  for (const all of [box(0, 0, 1420, 700), box(-900, 400, 300, 3000), box(5000, -200, 4000, 100)]) {
    const camera = fitted(all, free);
    assert.ok(camera.scale < 1 && isIn(named(onPage(camera, all)), free), JSON.stringify(camera));
  }
  const small = box(100, 100, 168, 168);
  const [camera, high] = [fitted(small, free), fitted(small, free, 1, DROP)];
  const [seen, above] = [onPage(camera, small), onPage(high, small)];
  assert.deepEqual([camera.scale, high.scale], [1, 1]);
  assert.ok(near(seen.x + seen.w / 2, free.x + free.w / 2) && near(seen.y - 11 + seen.h / 2, free.y + free.h / 2), 'in the middle, the name counted');
  assert.equal(above.y, free.y + 12 + 22 + DROP, 'a whole board begins near the top');
  assert.equal(fitted(small, free, 2.2).scale, 2.2, 'larger only when asked for');
  assert.ok(isIn(named(onPage(fitted(small, free, 100), small)), free), 'and never larger than there is room for');
});

test('a board that is too large for the page begins at its left top corner, and its frames are no dots', () => {
  const huge = box(-300, 50, 60_000, 90_000);
  const camera = fitted(huge, free);
  const seen = onPage(camera, huge);
  assert.equal(camera.scale, 0.12);
  assert.ok(near(seen.x, free.x + 12) && near(seen.y, free.y + 12 + 22), JSON.stringify(seen));
  assert.ok(Number.isFinite(fitted(box(0, 0, 100, 100), box(0, 0, 1, 1)).x), 'no room at all');
});

test('showing a picture moves the canvas as little as needed', () => {
  const camera = { x: 316, y: 100, scale: 1 };
  const there = box(100, 100, 168, 168);
  assert.deepEqual(revealed(camera, there, free), camera);
  const far = box(3000, 2000, 168, 168);
  const at = revealed(camera, far, free);
  const seen = onPage(at, far);
  assert.ok(near(seen.x + seen.w, free.x + free.w - 12) && near(seen.y + seen.h, free.y + free.h - 12), 'it comes in at the edge it was behind');
  assert.equal(at.scale, 1);
  const above = box(100, -400, 168, 168);
  assert.ok(near(onPage(revealed(camera, above, free), above).y, free.y + 12 + 22), 'with its name');
  assert.ok(near(onPage(revealed(camera, above, free, NEWS), above).y, free.y + 12 + 22 + NEWS), 'and below a notice');
  const large = box(-500, -500, 4000, 4000);
  assert.deepEqual(revealed(camera, large, free), camera, 'one that fills the space already stays');
  assert.ok(near(onPage(revealed({ ...camera, x: 2000 }, large, free), large).x, free.x + 12), 'one that does not is pulled over it');
});

test('on the way between two views one point stands still, and both ends are exact', () => {
  const [from, to] = [{ x: 100, y: 50, scale: 1 }, { x: -700, y: 300, scale: 3 }];
  for (const [part, end] of [[0, from], [1, to]] as const) {
    const at = underway(from, to, part);
    assert.ok(near(at.x, end.x) && near(at.y, end.y) && near(at.scale, end.scale), JSON.stringify(at));
  }
  // Where both show the same point of the canvas.
  const still = { x: (to.x * from.scale - from.x * to.scale) / (from.scale - to.scale), y: (to.y * from.scale - from.y * to.scale) / (from.scale - to.scale) };
  const shows = ({ x, y, scale }: Camera) => [(still.x - x) / scale, (still.y - y) / scale] as const;
  const [x, y] = shows(from);
  for (const part of [0.2, 0.5, 0.9]) { const at = shows(underway(from, to, part)); assert.ok(near(at[0], x, 1e-6) && near(at[1], y, 1e-6)); }
  assert.deepEqual(underway({ x: 0, y: 0, scale: 2 }, { x: 10, y: 20, scale: 2 }, 0.5), { x: 5, y: 10, scale: 2 }, 'without a zoom it goes straight');
});

test('the part of the canvas that shows, and the box around several', () => {
  assert.deepEqual(shownIn({ x: 100, y: 50, scale: 2 }, box(0, 0, 1000, 800)), box(-50, -25, 500, 400));
  assert.deepEqual(around([box(0, 10, 5, 5), box(-20, 0, 5, 100)]), box(-20, 0, 25, 100));
  assert.equal(around([]), null);
});

test('an arrow goes into the side of a version beside its picture, onto the top of one below it, and from under one above it', () => {
  const from = box(0, 0, 100, 100);
  const start = (path: string) => /^M(\S+) (\S+)C/.exec(path)!.slice(1).map(Number);
  const end = (path: string) => path.split(' ').slice(-2).map(Number);
  const beside = shapeOf({ from, to: box(200, 60, 80, 60) }, 1, true).line;
  assert.deepEqual([start(beside), end(beside)], [[105, 50], [193, 90]]);
  const level = shapeOf({ from, to: box(200, 0, 80, 60) }, 1, true).line;
  assert.deepEqual([start(level), end(level)], [[105, 40], [193, 40]], 'straight to a flatter one on the same line');
  const below = shapeOf({ from, to: box(20, 300, 80, 60) }, 1, true).line;
  assert.deepEqual([start(below), end(below)], [[50, 104], [60, 276]], 'over the name');
  assert.deepEqual(end(shapeOf({ from, to: box(20, 300, 80, 60) }, 1, false).line), [60, 293]);
  const above = shapeOf({ from, to: box(20, -300, 80, 60) }, 1, true).line;
  assert.deepEqual([start(above), end(above)], [[50, -24], [60, -233]]);
  assert.deepEqual(start(shapeOf({ from, to: box(200, 60, 80, 60) }, 0.25, true).line), [101.25, 50], 'the gap is the same on the screen at 400%');
  const around = shapeOf({ from, to: box(400, 0, 80, 60), under: 170 }, 1, true);
  assert.deepEqual([start(around.line), end(around.line)], [[50, 104], [440, 67]], 'from below to below');
  assert.match(around.line, /C50 190 440 190 /, 'under what stands between them');
  const up = shapeOf({ from, to: box(400, -160, 80, 60), under: 20 }, 1, true).line;
  assert.deepEqual([start(up), end(up)], [[50, -24], [440, -93]], 'to another line through the room between the two');
});
