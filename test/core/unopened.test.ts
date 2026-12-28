/** Paths and links never go further than the files, a new item is called after what it is, and what is left of the sentence of a batch when only one item is meant. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { itemText, look, said, withoutItems } from '../../src/core/prompt.ts';
import { itemFor, makeRequest, planRequest } from '../../src/core/request.ts';
import { unwrapped } from '../../src/core/words.ts';
import type { Ask, BoardFull, Id } from '../../src/shared/types.ts';
import { NOW, board, item, style, variant } from './sample.ts';

const PATH = 'D:\\Lan Anh\\Nhan vat';
const LINK = 'https://www.pinterest.com/pin/1';
const full = (patch: Parameters<typeof board>[1] = {}) => board([item('a', { name: 'Gấu', note: 'nâu', size: 224, variants: [variant('v1')] }), item('b', { name: 'Thỏ', variants: [variant('w1')] })], { variants: 1, ...patch });
const make = (at: BoardFull, ask: Ask, rules = '') => makeRequest(at, ask, style({ rules, refs: [] }), NOW, 'a').shots[0]!;
const row = (text: string, ...like: Id[]) => { const { name, note } = itemFor(full(), { kind: 'new', text, like }); return `${name} | ${note}`; };

test('typed words go out without a path or a link, and stand in the request as they were typed', () => {
  for (const place of [`"${PATH}"`, LINK]) {
    const fresh = make(full(), { kind: 'new', text: `kiếm băng ${place} lưỡi xanh` });
    assert.match(fresh.prompt, /^kiếm băng lưỡi xanh\. Casual/);
    assert.equal(fresh.wish, `kiếm băng ${place} lưỡi xanh`);
    const again = make(full(), { kind: 'again', pictures: ['v1'], wish: `to hơn\n${place}`, together: false });
    assert.match(again.prompt, /change only this: to hơn\. Casual/);
  }
  assert.equal(said(`${PATH}\nkiếm băng.`), 'kiếm băng');
});

test('nor do rules, the sentence of the board, or the name and the note of an item take one along', () => {
  assert.equal(look('item sprite', style({ rules: `Flat colours, front view. ${LINK}` }), 0), 'Casual mobile game item sprite: Flat colours, front view.');
  assert.equal(itemText(`<tên>, <mô tả>, như ${LINK}`, { name: `Gấu ${LINK}`, note: `nâu\n${PATH}` }), 'Gấu, nâu, như');
  assert.equal(itemText('<tên>, <mô tả>', { name: PATH, note: 'nâu' }), 'nâu');
  const at = full({ template: `<tên>, <mô tả>\n${PATH}` });
  at.items[0]!.name = `Gấu\n${PATH}`;
  const ask: Ask = { kind: 'items', items: ['a', 'b'] };
  assert.match(make(at, ask).prompt, /Row 1: Gấu, nâu; Thỏ\. Casual/);
  // An item called after a folder alone, as 0.4.0 has made them: its name stands in for the sentence that says nothing.
  at.items[0]!.name = PATH;
  at.items[0]!.note = '';
  const one = make(at, { kind: 'again', pictures: ['v1'], wish: 'to hơn', together: false }).prompt;
  assert.ok(!one.includes('Lan'), one);
  assert.match(one, /^Reference image|^The reference image/);
});

test('words that are nothing but a path or a link are not sent', () => {
  for (const text of [PATH, LINK, `"C:\\My Art\\Items"`, `${LINK}\n${PATH}`, 'C:\\Items vẽ kiếm']) {
    assert.equal(planRequest(full(), { kind: 'new', text }, null).problem, 'Gõ mô tả món cần vẽ rồi tạo ảnh.', text);
    assert.equal(planRequest(full(), { kind: 'again', pictures: ['v1'], wish: text, together: false }, null).problem, 'Gõ điều muốn đổi rồi tạo ảnh.', text);
  }
  assert.equal(planRequest(full(), { kind: 'new', text: 'C:\\Items, vẽ kiếm' }, null).problem, null, 'with a comma behind it the rest counts');
  assert.equal(planRequest(full(), { kind: 'new', text: 'kiếm như kiem.png' }, null).problem, null, 'the name of a file holds nothing back');
});

test('a new item is called after the thing: not after the order, and never after a folder', () => {
  assert.equal(row('tạo một nhân vật nam, tóc ngắn'), 'Nhân vật nam | tóc ngắn');
  assert.equal(row('Tạo nhân vật nam'), 'Nhân vật nam | ');
  assert.equal(row(`${PATH}\ntạo một nhân vật nam`), 'Nhân vật nam | ');
  assert.equal(row(`kiếm băng, xem ${LINK}`), 'Kiếm băng | xem');
  assert.equal(row('vẽ một con gấu trúc như @[w1]'), 'Con gấu trúc | con gấu trúc như Thỏ');
  assert.equal(row('Làm vườn'), 'Làm vườn | ');
  const written = itemFor(full(), { kind: 'new', text: 'Một nhân vật nam tóc ngắn, áo xanh.', idea: 'tạo một nhân vật nam' });
  assert.deepEqual([written.name, written.note], ['Nhân vật nam', 'Một nhân vật nam tóc ngắn, áo xanh.'], 'also where an AI has written since');
  assert.equal(make(full(), { kind: 'new', text: 'tạo một nhân vật nam' }).wish, 'tạo một nhân vật nam');
});

test('it is exported in the size of the first picture it shall be like', () => {
  const size = (...like: Id[]) => itemFor(full(), { kind: 'new', text: 'kiếm', like }).size;
  assert.deepEqual([size('v1', 'w1'), size('gone', 'v1'), size('w1', 'v1'), size()], [224, 224, null, null]);
  assert.equal(itemFor(full(), { kind: 'new', text: 'kiếm băng', idea: 'kiếm', like: ['v1'] }).size, 224);
});

test('what else was typed into the sentence of a batch', () => {
  const left = { '<tên>, <mô tả> nhân vật nam': 'nhân vật nam', '<male>, <mô tả>, tóc ngắn': '<male>, tóc ngắn', '<tên>, <mô tả>': '', 'một <ten> (<mo_ta>), to.': 'một, to', '<tên>\ntóc ngắn\náo đỏ': 'tóc ngắn\náo đỏ', 'gấu': 'gấu' };
  for (const [sentence, words] of Object.entries(left)) assert.equal(withoutItems(sentence), words, sentence);
});

test('a mark becomes the word in it, but for those of an item and those that have a value', () => {
  assert.equal(unwrapped('<male>, <Male> tóc <màu>, <tên>', ['male', 'tên']), 'male, Male tóc <màu>, <tên>');
  assert.equal(unwrapped('< a > < b', ['a']), '< a > < b', 'that is no mark');
  assert.equal(unwrapped('<áo dài>'.normalize('NFD'), ['áo dài']).normalize('NFC'), 'áo dài');
});
