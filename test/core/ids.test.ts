import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isSafeName, newId, newLetters, plainSlug, slugify } from '../../src/core/ids.ts';
import { fold, listed, oneLine } from '../../src/core/text.ts';

test('newId gives 10 letters and digits, a letter first, never the same', () => {
  const ids = Array.from({ length: 2000 }, newId);
  for (const id of ids) assert.match(id, /^[a-z][a-z0-9]{9}$/);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(ids.map((id) => id[0])).size, 26, 'every letter');
  assert.match(newLetters(400), /^[a-z]{400}$/);
});

test('slugify takes accents off', () => {
  assert.equal(slugify('Đồ chơi phòng ngủ'), 'do-choi-phong-ngu');
  assert.equal(slugify('Ðèn BÀN'), 'den-ban', 'with the Icelandic letter that looks like Đ');
  assert.equal(slugify('Đồ chơi'.normalize('NFD')), 'do-choi', 'as macOS writes it');
  assert.equal(slugify("  Kid's toy_01 (new)! "), 'kids-toy-01-new');
});

test('slugify is never empty, too long, taken or reserved', () => {
  for (const name of ['', '  ', '...', '玩具', '-']) assert.equal(slugify(name), 'khong-ten');
  assert.equal(slugify('a'.repeat(60)), 'a'.repeat(40));
  assert.equal(slugify(`${'a'.repeat(39)} b`), 'a'.repeat(39), 'no dash at the end');
  assert.equal(slugify('Gấu', ['gau', 'GAU-2']), 'gau-3', 'names that differ in case only are the same file');
  assert.equal(slugify('a'.repeat(60), ['a'.repeat(40)]), `${'a'.repeat(38)}-2`);
  assert.equal(slugify(`${'a'.repeat(37)} bcd`, [`${'a'.repeat(37)}-bc`, `${'a'.repeat(37)}-bcd`]), `${'a'.repeat(37)}-2`, 'no dash before the number either');
  assert.deepEqual([plainSlug(`${'a'.repeat(39)} b`), plainSlug('a'.repeat(60)).length, plainSlug('玩具'), plainSlug('Con')], ['a'.repeat(39), 40, '', 'con']);
  assert.equal(slugify('Con'), 'con-2');
  assert.equal(slugify('LPT1'), 'lpt1-2');
  for (const name of ['con', 'Prn', 'aux', 'NUL', 'com1', '', 'x.']) assert.ok(isSafeName(slugify(name)));
});

test('isSafeName refuses what macOS or Windows cannot hold', () => {
  const good = ['gau.png', 'Gấu bông 1.png', 'R001-s01.error.txt', 'console', 'com10.png', 'nul-1.png', ' a', 'a'.repeat(120)];
  for (const name of good) assert.ok(isSafeName(name), name);
  const signs = ['a/b', 'a\\b', '../x', 'a:b', 'a*', 'a?', 'a"b', '<a>', 'a|b', 'a\nb', 'a\u0000', 'a\u007f', '\ud800'];
  const ends = ['', '.', '..', '.lock', 'a.', 'a ', 'a'.repeat(121)];
  const devices = ['con', 'CON', 'nul', 'NUL.png', 'nul.tar.gz', 'aux.', 'com1', 'lpt9.png', 'COM²', 'con .png', 'CONIN$'];
  for (const name of [...signs, ...ends, ...devices]) assert.equal(isSafeName(name), false, JSON.stringify(name));
});

test('text helpers', () => {
  assert.equal(fold('Đồ CHƠI Ấm'), 'do choi am');
  assert.equal(oneLine('nâu\r\n- đeo nơ:\n  xanh  đậm\n\n'), 'nâu, đeo nơ: xanh đậm');
  assert.equal(oneLine('Gấu\nbông', ' '), 'Gấu bông');
  assert.equal(listed([], 'món khác'), '');
  assert.equal(listed(['a'], 'món khác'), 'a');
  assert.equal(listed(['a', 'b', 'c'], 'món khác'), 'a, b và c');
  const short = ['abc', 'abcd', 'abcdef'].map((all) => listed([...all], 'món khác', 2));
  assert.deepEqual(short, ['a, b và c', 'a, b và 2 món khác', 'a, b và 4 món khác'], 'never "1 món khác"');
});
