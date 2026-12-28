/** What the words of a person seem to mean, and paths and links among them. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beginsChange, beginsNew, placeIn, unordered, withoutPlaces } from '../../src/core/reading.ts';

/** Accents as a part of their letter, and behind it as some programs type them. */
const both = (texts: string[]) => texts.flatMap((text) => [text.normalize('NFC'), text.normalize('NFD')]);

const NEW = ['tạo một nhân vật nam, tóc ngắn', 'Tạo nhân vật nam', 'gen 1 cái kiếm băng', 'hãy vẽ cho tôi một con mèo', 'create a new sword', 'nhân vật mới tóc dài', 'món khác: khiên gỗ',
  'vẽ thêm một cái rương', 'draw another potion', 'Vẽ giúp mình một cây cung', 'vẽ cho mình nhân vật nữ', 'vẽ một tấm khiên', 'tạo một ảnh con mèo', 'draw a one-eyed pirate', 'draw a little girl',
  // Somebody who holds or wears something is no part of somebody else.
  'tạo một nhân vật nam cầm kiếm trên tay', 'tạo một nhân vật nam, khăn quấn quanh cổ', 'tạo một nhân vật nam tay đút vào túi', 'vẽ một con rồng cuộn quanh cột', 'vẽ một cô gái cài hoa lên tóc',
  'tạo một nhân vật nam đội mũ trên đầu', 'giờ vẽ một nhân vật nam', 'bây giờ tạo một con hươu', 'thêm một nhân vật nam', 'tôi muốn một nhân vật nam', 'mình cần vẽ một hiệp sĩ'];
const NOT_NEW = ['vẽ một cái nơ đỏ lên đầu', 'làm một cái nơ to hơn', 'Tạo một bản khác', 'thêm một cái nơ', 'đổi nơ sang đỏ', 'draw a red bow on it', 'làm vườn', 'tạo một', 'create a variant', 'gấu trúc bông', '',
  // About somebody who is there, once more, or no thing at all.
  'vẽ cho nhân vật một cái mũ', 'làm cho nhân vật cười', 'vẽ thêm cho nhân vật một thanh kiếm', 'vẽ một cái nơ cho nó', 'vẽ một lần nữa', 'làm một chút bóng', 'vẽ thêm một ít hoa văn', 'make a bit brighter',
  'tạo một ảnh khác', 'tạo một kiểu tóc khác', 'tạo 1 tư thế khác', 'vẽ một góc nhìn khác', 'draw another one', 'make a red version',
  'vẽ một con bướm lên vai', 'vẽ một con mèo trên đầu', 'vẽ một dải lụa quanh cổ', 'tôi muốn một cái nơ đỏ', 'tạo một nhân vật nam như cũ, tóc đỏ', 'giờ vẽ một cái nơ lên đầu', 'thêm nhân vật này vào'];

test('an order for one thing begins something new, one that speaks of what is there does not', () => {
  for (const text of both(NEW)) assert.equal(beginsNew(text), true, text);
  for (const text of both(NOT_NEW)) assert.equal(beginsNew(text), false, text);
});

test('words for a change', () => {
  for (const text of both(['đổi nơ sang đỏ', 'Hãy sửa tay trái', 'to hơn', 'xoá nơ', 'xóa nơ', 'giữ nguyên dáng, tóc đỏ', 'change the bow', 'tô lại màu áo'])) assert.equal(beginsChange(text), true, text);
  for (const text of both(['kiếm băng', 'tạo một cái nơ', 'đổng tiền vàng', 'keeper of the gate', 'giữa rừng'])) assert.equal(beginsChange(text), false, text);
});

test('the order goes, the thing stays, and a text that is nothing but an order is left alone', () => {
  assert.equal(unordered('tạo một nhân vật nam, tóc ngắn'), 'nhân vật nam, tóc ngắn');
  assert.equal(unordered('tạo nhân vật nam'), 'nhân vật nam');
  assert.equal(unordered('hãy vẽ cho tôi một con mèo'), 'con mèo');
  assert.equal(unordered('create a new sword'), 'sword');
  assert.equal(unordered('giờ vẽ một nhân vật nam'), 'nhân vật nam');
  assert.equal(unordered('tôi muốn một nhân vật nam'), 'nhân vật nam');
  for (const text of both(['tạo một', 'tạo một ', 'Làm vườn', 'gấu trúc bông', 'thêm một cái nơ', 'vẽ kiếm', 'vẽ cho nhân vật một cái mũ'])) assert.equal(unordered(text), text, text);
});

/** What is told of it, and what is left. */
const PLACES: [string, string, string][] = [
  ['C:\\Users\\Lan Anh\\Desktop\\Items', 'path', ''], ['theo "C:\\My Art\\My Items" nhé', 'path', 'theo nhé'], ['C:/Art/x', 'path', ''], ['\\\\nas\\art\\items', 'path', ''],
  ['/Users/lan/items', 'path', ''], ['kiếm, ~/Desktop/x', 'path', 'kiếm,'], ['kiếm băng https://www.pinterest.com/pin/1?a=b', 'link', 'kiếm băng'],
  ['www.pinterest.com/a kiếm', 'link', 'kiếm'], ['drive.google.com/drive/folders/1', 'link', ''],
  // The last folder has a blank and nothing says where it ends.
  ['D:\\Game\\Nhan vat', 'path', ''], ['D:\\Nhan vat', 'path', ''], ['~/Nhan vat nam', 'path', ''], ['D:\\Game\\Nhan vat\nkiếm băng', 'path', 'kiếm băng'],
  ['D:\\Game\\Nhan vat, kiếm băng', 'path', 'vat, kiếm băng'], ['C:\\Items, vẽ kiếm', 'path', 'vẽ kiếm'], ['vẽ kiếm như trong C:\\Items', 'path', 'vẽ kiếm như trong'],
  // Unity writes them with /, the Finder puts quotes around blanks, and a list or brackets put signs in front.
  ['C:/Users/Lan Anh/Nhan vat', 'path', ''], ['C:/Users/Lan Anh/Items', 'path', ''], ["'/Users/lan anh/Nhan vat' kiếm", 'path', 'kiếm'], ['"\\\\nas\\Nhan vat"', 'path', ''],
  ['- D:\\Game\\Nhan vat', 'path', ''], ['(D:\\Game\\Nhan vat)', 'path', ''], ['kiếm băng (https://a.b/c)', 'link', 'kiếm băng'], ['kiếm băng (C:\\Items), to', 'path', 'kiếm băng , to'],
  ['(https://a.b/c), kiếm', 'link', 'kiếm'], ['https://vi.wikipedia.org/wiki/A_(b) kiếm', 'link', 'kiếm'],
  // A picture that is named behind it goes along, so the words must go on speaking of it.
  ['D:\\Game như @[v1]', 'path', 'như @[v1]'], ['D:\\Game\\Items như @[v1]', 'path', 'như @[v1]'],
  ['C:\\Items vẽ kiếm băng lưỡi xanh', 'path', 'vẽ kiếm băng lưỡi xanh'],
];
test('paths and links are found and taken out', () => {
  for (const [plain, kind, left] of PLACES) {
    for (const text of both([plain])) {
      assert.equal(placeIn(text)?.kind, kind, text);
      assert.equal(withoutPlaces(text).replace(/\s+/g, ' ').trim().normalize('NFC'), left, text);
    }
  }
  assert.deepEqual(placeIn('theo "C:\\My Art\\Kiếm" nhé'), { kind: 'path', text: '"C:\\My Art\\Kiếm"' });
  assert.equal(placeIn('C:\\Items và https://a.b/c')!.kind, 'link', 'a link goes first');
});

test('the name of a file is found and stays, for it may be a word of the sentence', () => {
  for (const [text, file] of [['vẽ như kiem.png', 'kiem.png'], ['kiếm-băng_2.JPG nhé', 'kiếm-băng_2.JPG'], ['theo Assets/Art/kiem.psd', 'Assets/Art/kiem.psd'], ['(ref).webp', '(ref).webp']] as const) {
    assert.deepEqual([placeIn(text), withoutPlaces(text)], [{ kind: 'file', text: file }, text]);
  }
});

test('whatever only looks a little like one is left alone, letter by letter', () => {
  for (const text of both(['24/7', 'đỏ/xanh', 'và/hoặc', 'km/h', 'tỉ lệ 1:2', 'A: đỏ, B: xanh', 'size S:/M', 'S:/M:/L', '3D:\\', 'cao 1.5m', '¯\\_(ツ)_/¯', 'a@www.b', 'Assets/Art/Items', 'như @[v1x0]', 'kiem.pngs', 'D:/ buồn quá', 'kiếm () to', '~3 món', 'w/o shadow', '<tên>, <mô tả>'])) {
    assert.deepEqual([placeIn(text), withoutPlaces(text)], [null, text]);
  }
});

test('a mark of the sentence is never a part of a path', () => {
  assert.equal(withoutPlaces('theo D:\\Art\\<tên>, <mô tả>'), 'theo  <tên>, <mô tả>');
  assert.match(withoutPlaces('D:\\Game\\Nhan vat <tên>'), /<tên>$/);
});

test('a long text is read in no time, also with every letter that is typed', () => {
  const long = ['a-a-', 'a/', 'C:\\', 'C:\\a ', '\\\\a', "'C:/", '“C:/', '~/a ', '~/a(', '- C:/ab', 'C:/ab c ', '-', '())', '),', '/Users/', 'www.', 'http://a ', 'a.png', ' ', 'tạo một ', 'gấu nâu, ', '(', '\n'].map((part) => part.repeat(Math.ceil(20_000 / part.length)));
  const jobs = { placeIn, withoutPlaces, unordered, beginsNew, beginsChange };
  for (const text of long) {
    for (const [name, job] of Object.entries(jobs)) {
      // The best of a few: this machine may be busy with something else.
      const times = Array.from({ length: 6 }, () => { const begun = performance.now(); job(text); return performance.now() - begun; });
      assert.ok(Math.min(...times) < 5, `${name}, ${JSON.stringify(text.slice(0, 12))}: ${Math.min(...times).toFixed(1)} ms`);
    }
  }
});
