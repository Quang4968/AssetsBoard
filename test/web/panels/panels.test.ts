import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BoardFull, Item, TableRow } from '../../../src/shared/types.ts';
import { tableLines } from '../../../src/web/panels/lines.ts';
import { spelled } from '../../../src/web/panels/pattern.ts';
import { again, minutes, moment, onlyMissing, together } from '../../../src/web/panels/words.ts';

const item = (id: string, name: string, code = ''): Item => ({ format: 1, id, rank: id, code, name, note: '', wanted: 1, size: null, start: 1, variants: [] });

test('handing over once more has one name, which follows the way it goes', () => {
  assert.deepEqual([1, 3].map((n) => again('copy', n)), ['Chép lại yêu cầu', 'Chép lại cả 3 yêu cầu']);
  assert.deepEqual([1, 3].map((n) => again('chat', n)), ['Gửi lại vào chat', 'Gửi lại cả 3 vào chat']);
  assert.deepEqual([1, 3].map((n) => again('chatgpt', n)), ['Vẽ tiếp', 'Vẽ tiếp cả 3 yêu cầu']);
  assert.deepEqual((['copy', 'chat'] as const).map((way) => together(way, 3)), ['Chép cả 3 yêu cầu', 'Gửi cả 3 vào chat']);
  const kept = 'những ảnh còn thiếu, ảnh đã về giữ nguyên.';
  assert.deepEqual((['copy', 'chat', 'chatgpt'] as const).map(onlyMissing), [`Chép lại chỉ xin ${kept}`, `Gửi lại chỉ xin ${kept}`, `Vẽ tiếp chỉ vẽ ${kept}`]);
});

test('times as people say them', () => {
  assert.deepEqual([5, 60, 130].map(minutes), ['khoảng 5 phút', 'khoảng 1 giờ', 'khoảng 2 giờ 10 phút']);
  const now = new Date(2026, 11, 23, 15, 0);
  const told = [new Date(2026, 11, 23, 9, 5), new Date(2026, 11, 22, 14, 0)].map((at) => moment(at.toISOString(), now));
  assert.deepEqual(told, ['09:05', '22/12 14:00']);
  assert.equal(moment('nonsense', now), '');
});

test('marks of a file name are read with their accents, however they were typed; others stay as they are', () => {
  assert.equal(spelled('{ma}_{TEN} {so_2}-{Bộ}'), '{mã}_{tên} {số2}-{bộ}');
  assert.equal(spelled('{mau}-{so'), '{mau}-{so');
});

test('pasted items that are on the board already are not ticked, unless the person does', () => {
  const board = { items: [item('a', 'Giường'), item('b', '', '12'), item('c', ' ')] } as BoardFull;
  const row = (code: string, name: string): TableRow => ({ code, name, note: '', wanted: 1, size: null, start: 1 });
  const rows = [row('12', 'Đèn'), row('', 'giường '), row('9', 'Tủ'), row('9', 'Tủ')];
  const lines = tableLines(rows, board, new Map());
  assert.deepEqual(lines.map(({ known, on }) => [known, on]), [[true, false], [true, false], [false, true], [false, true]]);
  const byHand = new Map([[lines[0]!.key, true], [lines[3]!.key, false]]);
  assert.deepEqual(tableLines(rows, board, byHand).map(({ on }) => on), [true, false, true, false], 'two equal lines are two lines');
});
