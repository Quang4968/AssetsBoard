/** What `@` finds and means, without a page. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { item, variant } from '../../../dev/web/world.ts';
import { labelsOf } from '../../../src/core/words.ts';
import type { Item } from '../../../src/shared/types.ts';
import { choicesOf, createNames, fitting, marksIn, queryAt } from '../../../src/web/panels/names.ts';

const pictures = (...ids: string[]) => ids.map((id) => variant(id));
const bears = (): Item[] => [
  item('bear', { code: '501', name: 'Gấu bông', variants: [variant('b1'), variant('b2'), variant('b3', { state: 'rejected' }), variant('b4', { state: 'picked', slot: 1 })] }),
  item('vase', { code: '502', name: 'Lọ thuỷ tinh', variants: pictures('v1', 'v2') }),
  item('lamp', { code: '', name: 'Đèn bàn', variants: pictures('l1') }),
  item('none', { code: '504', name: 'Chưa vẽ' }),
];
const choices = (items: Item[], ...chosen: string[]) => choicesOf({ items }, labelsOf({ items }), chosen);
const ids = (list: { id: string }[]) => list.map(({ id }) => id).join(' ');
/** The one that Enter would take stands in brackets. */
const found = (typed: string, items = bears()) => { const { list, at } = fitting(choices(items), typed); return list.map(({ label }, n) => (n === at ? `[${label}]` : label)).join(', '); };

test('the chosen pictures come first, then the board from top to bottom, and never one that was turned down', () => {
  assert.equal(ids(choices(bears())), 'b1 b2 b4 v1 v2 l1');
  assert.equal(ids(choices(bears(), 'l1', 'b3', 'b2', 'to come')), 'l1 b2 b1 b4 v1 v2');
  assert.deepEqual(choices(bears()).slice(2, 4).map(({ called, version, label }) => [called, version, label]), [['Gấu bông', 4, 'Gấu bông 4'], ['Lọ thuỷ tinh', 1, 'Lọ thuỷ tinh 1']]);
});

test('a few letters find it, by name or code, without accents and capitals', () => {
  assert.equal(found('gau'), '[Gấu bông 1], Gấu bông 2, Gấu bông 4');
  assert.equal(found('DEN'), '[Đèn bàn 1]');
  assert.equal(found('tinh lo'), '[Lọ thuỷ tinh 1], Lọ thuỷ tinh 2', 'in any order');
  assert.equal(found('501'), '[Gấu bông 1], Gấu bông 2, Gấu bông 4');
  assert.equal(found('voi'), '');
  assert.equal(found(''), '[Gấu bông 1], Gấu bông 2, Gấu bông 4, Lọ thuỷ tinh 1, Lọ thuỷ tinh 2, Đèn bàn 1');
});

test('a number behind a name rather means the version than a part of the code', () => {
  assert.equal(found('lo 2'), 'Lọ thuỷ tinh 1, [Lọ thuỷ tinh 2]');
  assert.equal(found('gau 4'), '[Gấu bông 4]');
  const many = [item('bear', { code: '', name: 'Gấu', variants: pictures(...Array.from({ length: 12 }, (_, n) => `b${n}`)) })];
  assert.equal(found('gau 1', many), '[Gấu 1], Gấu 10, Gấu 11, Gấu 12');
  assert.equal(found('gau 12', many), '[Gấu 12]');
});

test('items with one name are told apart by their code', () => {
  const twins = [item('a', { code: '7', name: 'Cốc', variants: pictures('a1') }), item('b', { code: '', name: 'cốc', variants: pictures('b1') })];
  assert.deepEqual(choices(twins).map(({ called }) => called), ['Cốc (7)', 'cốc (món 2)']);
  assert.equal(found('coc (7', twins), '[Cốc (7) 1]');
});

test('somebody looks for a picture as long as the caret is behind an @ and no name is whole', () => {
  const names = createNames();
  names.follow({ items: bears() });
  const at = (text: string) => { const caret = text.indexOf('|'); const whole = text.replace('|', ''); return queryAt(whole, caret, names.find(whole))?.typed ?? null; };
  assert.deepEqual([at('giống @|'), at('giống @ga|'), at('giống @gau bo| và to hơn'), at('@a @b|')], ['', 'ga', 'gau bo', 'b']);
  assert.deepEqual([at('giống |@ga'), at('|@ga'), at('giống @ |ga'), at('@ga\nto|'), at('không có|')], [null, null, null, null, null]);
  assert.deepEqual([at('@Gấu bông 1|'), at('@Gấu bông 1 |'), at('@Gấu bông 1 v|'), at('@Gấu bông 1 @|')], ['Gấu bông 1', null, null, ''], 'behind a whole name the sentence goes on');
  assert.equal(at(`@${'a'.repeat(41)}|`), null);
});

test('files get ids, people get names, and a name means its picture whatever its item is called by now', () => {
  const names = createNames();
  assert.deepEqual([names.follow({ items: bears() }), names.follow({ items: bears() })], [true, false], 'says when a name is another one');
  const typed = 'Đổi như @Gấu bông 2, không phải @Lọ thuỷ tinh 9';
  names.read(typed);
  assert.equal(names.stored(typed), 'Đổi như @[b2], không phải @Lọ thuỷ tinh 9');
  const renamed = bears().map((one) => (one.id === 'bear' ? { ...one, name: 'Thỏ bông' } : one.id === 'lamp' ? { ...one, name: 'Gấu bông', variants: pictures('l1', 'l2') } : one));
  assert.equal(names.follow({ items: renamed }), true);
  assert.equal(names.stored(typed), 'Đổi như @[b2], không phải @Lọ thuỷ tinh 9', 'also when another item has that name now');
  assert.equal(names.spoken(names.stored(typed)), 'Đổi như @Thỏ bông 2, không phải @Lọ thuỷ tinh 9');
  names.read('giống ');
  assert.equal(names.stored('giống @Gấu bông 2'), 'giống @[l2]', 'typed anew it is the one that is called so now');
});

test('a name whose picture has left the board stands there still, and comes to life again with it', () => {
  const names = createNames();
  names.follow({ items: bears() });
  names.read('như @Đèn bàn 1');
  names.follow({ items: bears().slice(0, 2) });
  assert.equal(names.spoken(names.stored('như @Đèn bàn 1')), 'như @Đèn bàn 1');
  assert.deepEqual(marksIn('như @Đèn bàn 1', names), [{ from: 4, to: 14, gone: true }]);
  names.follow({ items: bears() });
  assert.deepEqual(marksIn('như @Đèn bàn 1', names), [{ from: 4, to: 14, gone: false }]);
  names.begin();
  const words = 'từ @[x] và @[y], @[x]';
  assert.equal(names.spoken(words), 'từ @ảnh không còn và @ảnh không còn 2, @ảnh không còn', 'never seen here: told apart all the same');
  assert.equal(names.stored(names.spoken(words)), words);
});

test('names and marks are what means something in a text, and a mark inside a name is none', () => {
  const names = createNames();
  names.follow({ items: [item('odd', { name: 'Cốc <sứ>', variants: pictures('o1') })] });
  const text = 'Một <tên> <Màu nơ> như @Cốc <sứ> 1, 3 < 4 > 2, <>, <mo_ta>';
  assert.deepEqual(marksIn(text, names).map(({ from, to }) => text.slice(from, to)), ['<tên>', '<Màu nơ>', '@Cốc <sứ> 1', '<mo_ta>']);
});
