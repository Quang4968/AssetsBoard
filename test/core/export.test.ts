import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_EXPORT } from '../../src/core/defaults.ts';
import { originOf, planExport } from '../../src/core/export.ts';
import type { Board, ExportPreset, Id, Item, Request } from '../../src/shared/types.ts';
import { board, item, picked, request, shot, variant } from './sample.ts';

const whole = (items: Item[], preset: Partial<ExportPreset> = {}, own: Partial<Board> = {}, requests: Request[] = []) =>
  planExport(board(items, { export: { ...DEFAULT_EXPORT, ...preset }, ...own }, requests));
/** With the sentences of the problems and hints only. */
const plan = (...given: Parameters<typeof whole>) => {
  const { lines, problems, hints } = whole(...given);
  return { lines, problems: problems.map(({ text }) => text), hints: hints.map(({ text }) => text) };
};
const files = (items: Item[], pattern: string, own?: Partial<Board>) => plan(items, { pattern }, own).lines.map(({ file }) => file);
const toy = (id: string, code: string, patch: Partial<Item> = {}) => item(id, { code, name: `Món ${id}`, variants: [picked(`${id}1`)], ...patch });

test('settled pictures in board order, numbered by slot and start', () => {
  const variants = [picked('b2', 2), variant('b3'), picked('b1', 1), variant('b4', { state: 'rejected' })];
  const items = [toy('a', '60'), toy('b', '61', { start: 14, size: 224, wanted: 2, variants })];
  assert.deepEqual(whole(items), { problems: [], hints: [], lines: [
    { itemId: 'a', variantId: 'a1', file: '60-1.png', size: null, longest: 400 },
    { itemId: 'b', variantId: 'b1', file: '61-14.png', size: 224, longest: 224 },
    { itemId: 'b', variantId: 'b2', file: '61-15.png', size: 224, longest: 224 },
  ] });
  assert.deepEqual(plan(items, { useSize: false }).lines.map(({ size, longest }) => [size, longest]), [[null, 400], [null, 400], [null, 400]]);
});

test('the size a picture will really have', () => {
  const tall = (id: string, size: number | null) => toy(id, id, { size, variants: [picked(id, 1, { width: 200, height: 411 })] });
  const items = [tall('a', null), tall('b', 300), tall('c', 600), tall('d', 411)];
  const sizes = (preset: Partial<ExportPreset>) => plan(items, preset).lines.map(({ longest }) => longest);
  assert.deepEqual(sizes({}), [411, 300, 411, 411], 'it never grows');
  assert.deepEqual(sizes({ useSize: false }), [411, 411, 411, 411]);
  assert.deepEqual(sizes({ square: true, margin: 25 }), [822, 300, 600, 411], 'a picture with room around it fills a larger square');
  assert.deepEqual(sizes({ square: true, margin: 0 }), [411, 300, 411, 411]);
});

test('the marks of the pattern', () => {
  const bear = toy('a', ' B 7 ', { name: 'Gấu bông Đỏ', start: 3 });
  assert.deepEqual(files([bear], '{ma}_{ten}_{bo}_{so}_{so2}'), ['B 7_gau-bong-do_do-choi_3_03.png']);
  assert.deepEqual(files([bear], ' {Mã}-{số}.PNG '), ['B 7-3.png'], 'typed with accents and an ending');
  assert.deepEqual(files([toy('a', '1', { start: 100 })], '{So 2}_{so_2}'), ['100_100.png']);
  assert.deepEqual(files([toy('a', '1', { name: 'Con' })], '{ten}-{so}'), ['con-1.png']);
  assert.deepEqual(files([bear], '{bo}-{so}', { name: 'Phòng Ngủ 2' }), ['phong-ngu-2-3.png'], 'the name the board has now');
  assert.deepEqual(files([bear], '{bo}-{so}', { name: '玩具' }), ['do-choi-3.png'], 'its folder, when nothing is left of the name');
});

test('nothing settled, or a pattern that is none, is one problem', () => {
  assert.deepEqual(plan([item('a')]), { lines: [], hints: [], problems: ['Chưa chốt ảnh nào nên chưa có gì để xuất. Chốt ảnh ưng ý của từng món trước.'] });
  for (const pattern of ['', '.png', '{abc}-{so}', '{constructor}', '{ma-{so}', '{}', '{ma}}']) {
    const { problems } = plan([toy('a', '1'), toy('b', '')], { pattern });
    assert.equal(problems.length, 1);
    assert.match(problems[0]!, /^Mẫu tên file “.*” không dùng được/);
  }
});

test('a missing code or name names the items', () => {
  const items = [toy('a', ''), toy('b', '7'), toy('c', ' ', { name: '' })];
  assert.deepEqual(plan(items).problems, ['Chưa có mã: “Món a” và món thứ 3. Điền mã, hoặc bỏ {ma} khỏi mẫu tên file.']);
  assert.deepEqual(plan(items, { pattern: '{ten}-{so}' }).problems, ['Chưa có tên để đặt cho file: món thứ 3. Điền tên, hoặc bỏ {ten} khỏi mẫu tên file.']);
  assert.match(plan(Array.from({ length: 30 }, (_, i) => toy(`t${i}`, ''))).problems[0]!, /“Món t4” và 25 món khác/);
  assert.equal(plan([toy('a', '')], { pattern: '{ten}-{so}' }).problems.length, 0, 'no code needed');
});

test('names Windows cannot hold', () => {
  const [slash, device, fine] = [toy('a', 'A/1'), toy('b', 'nul'), toy('c', 'nul')];
  assert.match(plan([slash]).problems[0]!, /“A\/1-1\.png” của “Món a”/);
  assert.match(plan([device], { pattern: '{ma}' }).problems[0]!, /Windows không nhận tên file “nul\.png” của “Món b”\. Đổi mã/);
  assert.match(plan([toy('a', '', { name: 'Con' })], { pattern: '{ten}' }).problems[0]!, /“con\.png” của “Con”\. Đổi tên/);
  assert.deepEqual(plan([fine]).problems, [], 'nul-1.png is fine');
  assert.equal(plan([toy('a', 'x'.repeat(130))]).problems.length, 1);
  assert.match(plan([fine], { pattern: 'a?{so}' }).problems[0]!, /“a\?1\.png” của “Món c”\. Sửa mẫu tên file\.$/, 'neither code nor name is to blame');
  const five = Array.from({ length: 5 }, (_, i) => toy(`t${i}`, `B/${i}`));
  assert.deepEqual([plan(five).problems.length, plan([...five, slash]).problems.at(-1)], [5, 'Còn 1 tên file nữa cũng bị như vậy.']);
});

test('two pictures with one name, also when only the case differs', () => {
  assert.deepEqual(plan([toy('a', 'Gau'), toy('b', 'GAU'), toy('c', 'gau', { start: 2 })]).problems,
    ['2 ảnh trùng tên file “Gau-1.png”: “Món a” và “Món b”. Đổi mã hoặc số file bắt đầu của một món.']);
  assert.match(plan([toy('a', 'Gấu'), toy('b', 'GẤU'.normalize('NFD'))]).problems[0]!, /^2 ảnh trùng/, 'letters built in two ways are one name');
  assert.deepEqual(plan([toy('a', '7', { variants: [picked('x', 1), picked('y', 2)] })], { pattern: '{ma}' }).problems,
    ['2 ảnh trùng tên file “7.png”: “Món a”. Thêm {so} vào mẫu tên file.']);
  const twins = [toy('a', '1', { name: 'Gấu' }), toy('b', '2', { name: 'gau' })];
  assert.match(plan(twins, { pattern: '{ten}' }).problems[0]!, /Đổi tên của một món\.$/);
  assert.match(plan(twins, { pattern: '{bo}-{so}' }).problems[0]!, /Thêm \{ma\} vào mẫu tên file\.$/);
  const many = plan(Array.from({ length: 16 }, (_, i) => toy(`t${i}`, String(i >> 1)))).problems;
  assert.equal(many.length, 6);
  assert.equal(many[5], 'Còn 3 tên file nữa cũng bị như vậy.');
});

test('a problem names the item to go to', () => {
  const at = (items: Item[], preset?: Partial<ExportPreset>) => whole(items, preset).problems.map(({ itemId }) => itemId);
  assert.deepEqual(at([toy('a', '1'), toy('b', ''), toy('c', '')]), ['b']);
  assert.deepEqual(at([toy('a', '1'), toy('b', '2', { name: '' }), toy('c', '3', { name: '' })], { pattern: '{ten}' }), ['b']);
  assert.deepEqual(at([toy('a', '7'), toy('b', '8'), toy('c', '8')]), ['b']);
  assert.deepEqual(at([toy('a', '1'), toy('b', 'A/1')]), ['b']);
  assert.deepEqual([at([]), at([toy('a', '1')], { pattern: '{x}' })], [[null], [null]]);
});

test('a hint about more pictures than the game needs', () => {
  const two = [picked('x', 1), picked('y', 2)];
  const { problems, hints } = whole([
    toy('a', '1'), toy('b', '2', { name: 'Giường đôi', variants: two }), toy('c', '3', { wanted: 2, variants: two }),
    toy('d', '4', { variants: [...two, picked('z', 3)] }),
  ]);
  assert.deepEqual([problems, hints], [[], [{ itemId: 'b',
    text: 'Chốt nhiều hơn số ảnh cần: “Giường đôi” (chốt 2, chỉ cần 1) và “Món d” (chốt 3, chỉ cần 1). Bỏ chốt ảnh thừa, hoặc tăng số ảnh cần.' }]]);
});

test('a hint about pictures smaller than their size', () => {
  const of = (id: string, size: number | null, ...sides: number[]) => toy(id, id, { size, wanted: sides.length,
    variants: sides.map((height, i) => picked(`${id}${i}`, i + 1, { width: 90, height, requestId: 'R001' })) });
  const items = [of('a', 224, 400), of('b', 600, 411, 356, 700), of('c', null, 100), of('d', 440, 428), of('e', 800, 356)];
  const sheet = [request('R001', [shot('R001-s01', ['a', 'b', 'c', 'd', 'e'], 'done')])];
  const text = 'Ảnh nhỏ hơn cỡ đã ghi, xuất ra vẫn nhỏ như vậy: “Món b” (356 px, cỡ ghi 600 px) và “Món e” (356 px, cỡ ghi 800 px). '
    + 'Vẽ riêng món đó thì được ảnh lớn hơn, tới khoảng 900 px, hoặc giảm cỡ.';
  assert.deepEqual(whole(items, {}, {}, sheet).hints, [{ itemId: 'b', text }], 'a few pixels less are no reason to draw it again');
  assert.deepEqual(whole(items, { useSize: false }, {}, sheet).hints, []);
  assert.match(plan([of('a', 600, 540)], { square: true, margin: 0 }).hints[0]!, /540 px, cỡ ghi 600 px/);
  assert.deepEqual(plan([of('a', 600, 560)], { square: true, margin: 4 }).hints, [], 'it fills what the empty border leaves');
});

test('drawing it once more is no advice for a picture that would not get larger', () => {
  const requests = [
    request('R001', [shot('R001-s01', ['a', 'b'], 'done'), shot('R001-s02', ['c'], 'done')]), request('R002', [shot('R002-s01', ['b'], 'done', { from: 'b1' })]),
  ];
  const of = (id: string, side: number, requestId: Id | null, ...more: [number, Id][]) => toy(id, id, { size: 1024, wanted: 1 + more.length,
    variants: [[side, requestId] as const, ...more].map(([height, from], i) => picked(`${id}${i + 1}`, i + 1, { width: 90, height, requestId: from })) });
  /** "e: b c": the item to go to, then what the hint names. The first one is about pictures that were cut from a sheet. */
  const hints = (...items: Item[]) => whole(items, {}, {}, requests).hints.map(({ itemId, text }) => {
    const names = [...text.matchAll(/“Món (.)” \((\d+) px/g)].map(([, name, side]) => `${name}${side}`).join(' ');
    const sheet = text.endsWith(' Vẽ riêng món đó thì được ảnh lớn hơn, tới khoảng 900 px, hoặc giảm cỡ.');
    assert.ok(sheet || text.endsWith(' Ảnh đã lớn hết mức, hãy giảm cỡ.'), text);
    return `${itemId} ${sheet ? 'sheet' : 'alone'}: ${names}`;
  });
  const [together, single] = [of('a', 420, 'R001'), of('c', 850, 'R001')];
  assert.deepEqual(hints(together, single), ['a sheet: a420', 'c alone: c850'], 'one request, one picture with two items and one with one');
  assert.deepEqual(hints(of('d', 300, null), of('e', 420, 'R009')), ['d alone: d300 e420'], 'her own, and one whose request is not known');
  assert.deepEqual(hints(of('b', 420, 'R001', [700, 'R002'])), ['b sheet: b420', 'b alone: b700'], 'two pictures of one item');
  assert.deepEqual(hints(of('d', 420, 'R001')), ['d sheet: d420'], 'given to an item that was not on the sheet');
  assert.deepEqual(hints(of('a', 930, 'R001')), ['a alone: a930'], 'on a sheet of two it got as large as alone');
});

test('the origin of a file is the same as long as the board would draw the same picture', () => {
  const origin = (size: number | null, preset: Partial<ExportPreset> = {}, id = 'v1') => {
    const full = board([toy('a', '1', { size, variants: [picked(id, 1, { width: 200, height: 400 })] })], { export: { ...DEFAULT_EXPORT, ...preset } });
    return originOf(planExport(full).lines[0]!, full.board.export);
  };
  assert.equal(origin(224), 'v1.224');
  assert.equal(origin(224, { margin: 10, pattern: '{ten}', overview: false }), 'v1.224', 'neither the name of the file nor the margin of no square');
  assert.deepEqual([origin(null), origin(400), origin(900), origin(224, { useSize: false })], Array(4).fill('v1.400'), 'it never grows');
  const square = (size: number | null, margin = 10) => origin(size, { square: true, margin });
  assert.deepEqual([224, null, 500, 900].map((size) => square(size)), ['v1.224.10', 'v1.500.10', 'v1.500.10', 'v1.900.10'], 'as large as asked for');
  const all = [origin(224), origin(225), origin(224, {}, 'v2'), square(224), square(224, 0), square(400), origin(400)];
  assert.equal(new Set(all).size, all.length);
  for (const one of [...all, origin(null, {}, 'R001kqvm-s02-3-mfz3k_x')]) assert.match(one, /^[\w.-]+$/, 'it goes into an address as it is');
});

test('a hint about a picture with a number from the days when the item needed more', () => {
  const bed = toy('a', '1', { name: 'Giường', start: 5, variants: [variant('x'), picked('y', 2)] });
  const items = [bed, toy('b', '2', { wanted: 2, variants: [picked('x', 2)] })];
  const text = 'Số trong tên file bị nhảy: “Giường” (1-6.png, còn trống 1-5.png). Bỏ chốt rồi chốt lại ảnh đó thì nó lấy tên còn trống.';
  assert.deepEqual(whole(items).hints, [{ itemId: 'a', text }], 'the other item still waits for its first picture');
  assert.deepEqual(plan(items, { pattern: '{ma}' }).hints, [], 'no number in the file name');
  assert.match(plan([toy('a', '1', { wanted: 2, variants: [picked('x', 1), picked('y', 4)] })]).hints[0]!, /1-4\.png, còn trống 1-2\.png/);
});
