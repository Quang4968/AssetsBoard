import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Measure, Plan } from '../../../src/web/image/overview.ts';
import { layOver, place, planOverview, shorten } from '../../../src/web/image/overview.ts';
import { BLUE, box, draw, pixel, RED } from './draw.ts';

/** Every letter is half as wide as it is high. */
const measure: Measure = (text, size) => text.length * size * 0.5;
const items = (count: number, width = 300, height = 400) => Array.from({ length: count }, (_, n) => (
  { label: `Món số ${n + 1}`, width: width + ((n * 37) % 90), height: height + ((n * 53) % 80) }));

function check(plan: Plan): void {
  assert.ok(plan.width <= 4096, `${plan.width} wide`);
  plan.spots.forEach((spot, n) => {
    const label = plan.labels[n]!;
    assert.ok(spot.left >= 0 && spot.left + spot.width <= plan.width && label.top + label.size < plan.height, `item ${n} is on the picture`);
    assert.ok(spot.top > plan.title.top + plan.title.size, `item ${n} is below the title`);
    assert.ok(label.top >= spot.top + spot.height, `name ${n} is below its item`);
    const next = plan.spots[n + 1];
    if (next) assert.ok(next.left >= spot.left + spot.width || next.top > label.top + label.size, `items ${n} and ${n + 1} are apart`);
  });
}

test('items keep their relative size, their order and their names', () => {
  const three = [{ label: 'To', width: 400, height: 600 }, { label: 'Nhỏ', width: 100, height: 60 }, { label: 'Vừa', width: 200, height: 300 }];
  const plan = planOverview(three, 'Đồ chơi', measure);
  check(plan);
  assert.deepEqual(plan.spots.map(({ width, height }) => [width, height]), [[400, 600], [100, 60], [200, 300]]);
  assert.deepEqual([plan.title.text, ...plan.labels.map((label) => label.text)], ['Đồ chơi', 'To', 'Nhỏ', 'Vừa']);
});

test('many or huge items shrink together', () => {
  for (const list of [items(1), items(40), items(300), items(1500), items(3, 7000, 5000)]) {
    const plan = planOverview(list, 'Tất cả', measure);
    check(plan);
    assert.ok(plan.height < 7000, `${plan.height} high`);
    const scale = plan.spots[0]!.width / list[0]!.width;
    plan.spots.forEach((spot, n) => assert.ok(Math.abs(spot.width - list[n]!.width * scale) <= 1.5 && Math.abs(spot.height - list[n]!.height * scale) <= 1.5));
  }
});

test('nothing to show is a picture with its title', () => {
  const plan = planOverview([], 'Trống', measure);
  assert.ok(plan.title.text === 'Trống' && plan.width > 0 && plan.height > plan.title.top + plan.title.size);
});

test('a long text ends in an ellipsis and never inside a letter', () => {
  const short = (text: string, letters: number) => shorten(text, letters * 10, (t) => Array.from(new Intl.Segmenter('vi').segment(t)).length * 10);
  assert.equal(short('Ấm nước', 7), 'Ấm nước');
  assert.equal(short('Phới đánh trứng', 10), 'Phới đánh…');
  assert.equal(short('Phới đánh trứng', 7), 'Phới đ…');
  assert.equal(short('Khăn\n  len ', 8), 'Khăn len');
  // Typed on a Mac, a letter can come as a base and loose marks: they are joined, and what cannot be joined stays together.
  assert.equal(short('Ấm nước nóng'.normalize('NFD'), 4), 'Ấm…'.normalize('NFC'));
  assert.equal(short('g̃g̃g̃g̃', 3), 'g̃g̃…');
  assert.equal(short('Gấu', 0), '…');
});

test('a picture of another shape is not stretched', () => {
  assert.deepEqual(place({ width: 50, height: 100 }, { left: 10, top: 20, width: 200, height: 200 }), { left: 60, top: 20, width: 100, height: 200 });
  assert.deepEqual(place({ width: 200, height: 100 }, { left: 0, top: 0, width: 100, height: 100 }), { left: 0, top: 50, width: 100, height: 50 });
});

test('a see-through picture lets the paper shine through', () => {
  const paper = draw(20, 20, [], [200, 200, 200]);
  layOver(paper, draw(10, 10, [box(0, 0, 5, 10, RED), box(5, 0, 10, 10, BLUE, 0.5)]), 15, -5);
  assert.deepEqual([pixel(paper, 15, 0), pixel(paper, 14, 0), pixel(paper, 15, 5)], [[...RED, 255], [200, 200, 200, 255], [200, 200, 200, 255]]);
  layOver(paper, draw(4, 4, [box(0, 0, 4, 4, BLUE, 0.5)]), 0, 0);
  assert.ok(pixel(paper, 1, 1).every((value, c) => Math.abs(value - [125, 135, 200, 255][c]!) <= 1));
});
