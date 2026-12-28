/** Skills and notes in groups, found by words, and what of them goes along. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detailsOf, finder, groupsOf, isOfPictures, saySum, sumOf } from '../../../src/web/panels/lorewords.ts';
import { lore } from '../../../dev/web/world.ts';

const names = (list: { name: string }[]) => list.map(({ name }) => name);

test('what was chosen stands first, then what belongs to the project, then each program with ChatGPT and its advice for pictures before the others', () => {
  const all = [lore('a', { from: 'own' }), lore('b'), lore('c', { from: 'gemini' }), lore('d', { isHere: true }), lore('e', { from: 'shared' }), lore('f', { from: 'chatgpt' }), lore('g', { isHere: true })];
  assert.deepEqual(groupsOf(all, new Set(['g', 'c'])).map((group) => [group.title, names(group.all).join()]), [
    ['Bạn đã chọn từ trước', 'c,g'], ['Của project này', 'd'], ['ChatGPT', 'f'], ['Claude', 'b'], ['Dùng chung cho mọi AI', 'e'], ['Bạn thêm vào', 'a'],
  ]);
});

test('in a group those that speak of pictures come first', () => {
  const all = [lore('api', { about: 'Nói về máy chủ' }), lore('xlsx', { about: 'Spreadsheets' }), lore('sprite-check', { about: 'x' }), lore('khung', { about: 'Cách vẽ khung' })];
  assert.deepEqual(names(groupsOf(all, new Set())[0]!.all), ['khung', 'sprite-check', 'api', 'xlsx']);
  assert.deepEqual(['Smart start', 'Party', 'Bảng màu', 'Pixel art', 'cảnh báo'].map((about) => isOfPictures({ name: '', about })), [false, false, true, true, false]);
});

test('a word is found without its marks, at the beginning of a word or anywhere in a name', () => {
  const one = lore('git-workflow', { name: 'Git workflow', about: 'Cách vẽ đồ chơi, over and over', of: 'office' });
  assert.deepEqual(['ve', 'VẼ', 'về', 'do choi', 'đồ', 'đo', 'flow', 'over', 'ver', 'office git', '', ' - '].map((words) => finder(words)(one)),
    [true, true, false, true, true, true, true, true, false, true, true, true]);
});

test('the quiet line says whose it is where that is not said above it', () => {
  assert.equal(detailsOf(lore('a', { of: 'office', size: 23_980, isCut: true }), true), 'Skill của Claude · plugin office · chỉ gửi 24.000 ký tự đầu');
  assert.equal(detailsOf(lore('a', { kind: 'notes', of: 'Khac', size: 340 }), false), 'Ghi nhớ · project Khac · 340 ký tự');
  assert.equal(detailsOf(lore('a', { kind: 'notes', from: 'own', size: 340 }), true), 'Ghi nhớ bạn thêm · 340 ký tự');
});

test('when it is too much, those at the end are named that stay here', () => {
  assert.deepEqual(saySum([]), { text: 'Chưa kèm mục nào.', more: '' });
  assert.deepEqual(saySum([lore('a', { size: 4000 }), lore('b', { size: 8000 })]), { text: 'Đang kèm 2 mục, khoảng 12.000 ký tự.', more: '' });
  const large = ['a', 'b', 'c', 'd', 'e'].map((id) => lore(id, { size: 24_000 }));
  const { letters, part, out } = sumOf(large);
  assert.deepEqual([letters, part?.id, out.map(({ id }) => id)], [80_000, 'd', ['e']]);
  assert.deepEqual(saySum(large), { text: 'Đang kèm 4 mục, khoảng 80.000 ký tự.', more: 'Mỗi lần chỉ gửi được khoảng 80.000 ký tự: “d” chỉ đi phần đầu, “e” không đi kèm. Bỏ dấu ở mục ít cần hơn.' });
});
