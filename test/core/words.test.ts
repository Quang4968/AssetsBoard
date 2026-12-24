/** `@Gấu bông 2` names a picture, `<màu>` stands for values. What a person types, what the files hold, and the way back. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bare, filled, fillings, findsAll, fits, labelsOf, namedIn, naming, namingsIn, ownMarks, spoken, stored, unfilled, unnamed } from '../../src/core/words.ts';
import type { BoardFull, Id } from '../../src/shared/types.ts';
import { board, chance, item, variant } from './sample.ts';
import { quickest } from '../speed.ts';

const NFD = (text: string) => text.normalize('NFD');
/** Items with these names, the first one has the pictures a1 and a2, the next one b1 and b2. A code can stand with a name. */
const called = (...names: (string | [name: string, code: string])[]): BoardFull => board(names.map((one, n) => {
  const id = String.fromCharCode(97 + n);
  const [name, code = ''] = typeof one === 'string' ? [one] : one;
  return item(id, { name, code, variants: [variant(`${id}1`), variant(`${id}2`)] });
}));
/** What `@` calls the first picture of each item. */
const firsts = (full: BoardFull) => { const labels = labelsOf(full); return full.items.map(({ id }) => labels.get(`${id}1`)); };
const store = (full: BoardFull, text: string) => stored(text, labelsOf(full));
const say = (full: BoardFull, text: string) => spoken(text, labelsOf(full));

test('a picture is found by its name, whatever signs the name has', () => {
  const names = ['Gấu (to)', 'a.b*c+?', '[x]', '$&', 'Gấu <nhỏ>', 'mail@nhà', '???', '@', '7', 'x]y[z', 'Lọ, bình; tách.', '\\d', 'x'.repeat(400)];
  const full = called(...names);
  for (const [n, name] of names.entries()) {
    const id = String.fromCharCode(97 + n);
    assert.equal(store(full, `nơ như @${name} 2, to`), `nơ như @[${id}2], to`, name);
    assert.equal(say(full, `nơ như @[${id}2], to`), `nơ như @${name} 2, to`, name);
  }
  const both = called('mail@nhà', 'nhà');
  assert.equal(store(both, '@mail@nhà 1 và @nhà 2'), '@[a1] và @[b2]', 'a name in a name is none');
});

test('the longest name counts, and a name ends where no letter goes on', () => {
  const full = called('Gấu', 'Gấu bông');
  full.items[0]!.variants.push(...Array.from({ length: 10 }, (_, n) => variant(`a${n + 3}`)));
  assert.equal(store(full, '@Gấu bông 1 @Gấu 1 @Gấu 12 @Gấu 1. @Gấu 1!'), '@[b1] @[a1] @[a12] @[a1]. @[a1]!');
  for (const text of ['@Gấu', '@Gấu 13', '@Gấu 1a', '@Gấu 1ế', NFD('@Gấu 1ế'), '@Gấu bông 12', 'Gấu 1', '@ Gấu 1', '']) assert.equal(store(full, text), text, 'no picture is called so');
});

test('no two pictures are called the same', () => {
  assert.deepEqual(firsts(called('Gấu', 'Xe', '')), ['Gấu 1', 'Xe 1', 'Món 3 1'], 'only their names while these say enough');
  assert.deepEqual(firsts(called(['Gấu', '501'], ['GẤU', '502'], ['Xe', '503'], NFD('gấu'))), ['Gấu (501) 1', 'GẤU (502) 1', 'Xe 1', `${NFD('gấu')} (món 4) 1`]);
  assert.deepEqual(firsts(called(['Gấu', '5'], ['Gấu', '5'], 'Món 4', '')), ['Gấu (món 1) 1', 'Gấu (món 2) 1', 'Món 4 (món 3) 1', 'Món 4 (món 4) 1'], 'one code twice is as good as none');
  const literal = firsts(called(['Gấu', '5'], ['Gấu', '6'], ['Gấu (5)', '7']));
  assert.equal(new Set(literal).size, 3, `${literal}`);
});

test('a name that goes on with a number in another one has its code with it', () => {
  // "@Gấu 1 2 cái" could be the first picture of "Gấu", or the second one of "Gấu 1".
  const full = called(['Gấu', '501'], ['Gấu 1', '502'], ['Gấu 15 lít', ''], ['Bình', ''], ['Bình hoa 2', '']);
  assert.deepEqual(firsts(full), ['Gấu (501) 1', 'Gấu 1 1', 'Gấu 15 lít 1', 'Bình 1', 'Bình hoa 2 1']);
  for (const text of ['@[a1] 2 cái', '@[b2] cái', '@[a1]2']) assert.equal(store(full, say(full, text)), text.replace(']2', '] 2'), text);
});

test('capitals make no difference, nor how accents are kept, and the places are those in the text', () => {
  const full = called('Gấu bông', NFD('Thỏ'), 'İzmir');
  const labels = labelsOf(full);
  const texts = ['@GẤU BÔNG 2 @thỏ 1', NFD('đỏ như @Gấu bông 2, để cạnh @Thỏ 1.'), `${NFD('đỏ ế')} @Gấu bông 2 ${NFD('ế')} @${NFD('Thỏ')} 1`, 'İ @gấu bông 2 İİ @thỏ 1', '@İzmir 1 @Gấu bông 2 @Thỏ 1'];
  for (const text of texts) {
    const found = namingsIn(text, labels);
    assert.deepEqual(found.slice(-2).map(({ id }) => id), ['a2', 'b1'], text);
    for (const { id, from, to } of found) assert.equal(NFD(text.slice(from, to)).toLowerCase(), NFD(`@${labels.get(id)}`).toLowerCase(), text);
  }
  assert.equal(store(full, NFD('đỏ như @Gấu bông 2, to')), `${NFD('đỏ như')} @[a2], to`, 'what else stands there is left as it is');
});

test('a value right behind a picture stays apart from its name', () => {
  const full = called('Gấu');
  assert.equal(say(full, filled('@[a1]<màu>, @[a2]<số> cái', { màu: 'đỏ', số: '2' })), '@Gấu 1 đỏ, @Gấu 2 2 cái');
  assert.equal(say(full, '(@[a1])@[a2]!'), '(@Gấu 1)@Gấu 2!');
});

test('whatever stands in a text: typed, stored and typed again it names the same pictures', () => {
  const random = chance(21);
  const any = <T>(list: T[]): T => list[random(list.length)]!;
  const NAMES = ['Gấu', 'gấu', 'Gấu bông', 'Gấu 1', 'Gấu 1 2', 'Gấu (5)', 'Gấu (món 2)', 'Thỏ', '', '1', '1 1', 'x@y', 'a]b', '[a1]', NFD('Thỏ'), 'Món 3', '(', '. 1'];
  const WORDS = [' ', ', ', 'đỏ', NFD('đỏ'), '2', ' 2 ', '. ', '\n', '(', ')', ' 1 1 ', '<màu>', 'İ', ']', ' - '];
  let read = 0;
  for (let round = 0; round < 4000; round++) {
    const full = called(...Array.from({ length: 1 + random(7) }, (): [string, string] => [any(NAMES), any(['', '5', '6'])]));
    const labels = labelsOf(full);
    assert.equal(new Set([...labels.values()].map((label) => NFD(label).toLowerCase())).size, labels.size, `${[...labels.values()]}`);
    const text = Array.from({ length: 1 + random(8) }, () => (random(2) ? `@[${any([...labels.keys()])}]` : any(WORDS))).join('');
    // The one thing that is not as it was: a blank between a picture and a letter right behind it.
    const apart = text.replace(/(@\[\w+\])(?=[\p{L}\p{N}])/gu, '$1 ');
    const typed = spoken(text, labels);
    assert.equal(stored(typed, labels), apart, `${typed} | ${[...labels.values()]}`);
    assert.equal(spoken(stored(typed, labels), labels), typed);
    read += namedIn(text).length;
  }
  assert.ok(read > 5000, `${read}`);
});

test('a name chosen from the list stands for its picture, though the item is called otherwise by now', () => {
  const full = called('Gấu nâu', 'Gấu bông');
  const labels = labelsOf(full);
  const known = new Map([['Gấu bông 1', 'a1'], ['Gấu trắng 2', 'a2']]);
  assert.equal(stored('@Gấu bông 1, @gấu trắng 2, @Gấu bông 2', labels, known), '@[a1], @[a2], @[b2]');
  assert.equal(stored('@Gấu bông 1, @gấu trắng 2', labels), '@[b1], @gấu trắng 2');
  assert.equal(stored('@Gấu nâu 1', labels, known), '@[a1]', 'the name of now counts as well');
});

test('a picture that has left the board is said to be gone, and the text cannot be used until it is taken out', () => {
  const full = called('Gấu');
  const isThere = (id: Id) => labelsOf(full).has(id);
  const shown = say(full, 'nơ như @[z9], tai như @[a1]');
  assert.equal(shown, 'nơ như @ảnh không còn, tai như @Gấu 1');
  assert.deepEqual([findsAll('tai như @[a1]', isThere), findsAll('nơ như @[z9]', isThere), findsAll(store(full, shown), isThere)], [true, false, false]);
  assert.deepEqual(namedIn('@[a1] @[z9] @[a1] @[] @[a b] [a1]'), ['a1', 'z9'], 'each once');
  assert.equal(naming('@[a1] @[z9]', (id) => (id === 'a1' ? '$&' : null)), '$& @[z9]');
});

test('marks of the person\'s own, and those that belong to the item', () => {
  assert.deepEqual(ownMarks('<màu> <Màu > <tên> <TEN> <Mô tả> <mo_ta> <chất liệu>'), ['màu', 'chất liệu'], 'each once, as it was written first');
  assert.deepEqual([ownMarks(NFD('<tên>, <mô tả>')), ownMarks(NFD('<màu>')).map((mark) => mark.normalize('NFC'))], [[], ['màu']]);
  assert.deepEqual(ownMarks('a < b và c > d, 1<2, <>, < x>, <3'), [], 'no blank behind the first one');
  const long = 'ế'.repeat(20);
  assert.deepEqual([ownMarks(`<${long}>`), ownMarks(`<${long}ế>`), ownMarks(NFD(`<${long}>`)).length], [[long], [], 1], 'so many letters, each with its accents');
});

test('every value once, the first mark changes last', () => {
  const values = { MÀU: ['đỏ', ' ', 'vàng ', 'đỏ', ''], [NFD('cỡ')]: ['to', 'nhỏ'], khác: ['x'] };
  assert.deepEqual(fillings('<màu>, <cỡ>', values).map((fill) => filled('nơ <màu> <cỡ>, <MÀU>', fill)), ['nơ đỏ to, đỏ', 'nơ đỏ nhỏ, đỏ', 'nơ vàng to, vàng', 'nơ vàng nhỏ, vàng']);
  assert.deepEqual([fillings('nơ đỏ', values), fillings('<màu>'), fillings('<màu>', { màu: [' '] })], [[{}], [{}], [{}]]);
  assert.deepEqual([unfilled('<màu> <cỡ> <tên>', { màu: ['đỏ'], cỡ: [' '] }), unfilled('<màu>', values)], [['cỡ'], []]);
  assert.equal(filled('<màu> <tên> <cỡ> < màu>', { màu: '$& <cỡ>', tên: 'x' }), '$& <cỡ> <tên> <cỡ> < màu>', 'the value as it is, and nothing for the marks of the item');
  assert.deepEqual([fits('<màu> <tên>', { Màu: 'đỏ' }), fits('<màu>', {}), fits('nơ', { màu: 'đỏ' }), fits('<tên>', {})], [true, false, false, true]);
});

test('a mark may be called like something every object has', () => {
  const text = '<constructor> <__proto__> <toString>';
  assert.deepEqual([ownMarks(text), unfilled(text), fillings(text)], [['constructor', '__proto__', 'toString'], ['constructor', '__proto__', 'toString'], [{}]]);
  const values = JSON.parse('{ "constructor": ["a", "b"], "__proto__": ["c"], "toString": ["d"] }') as Record<string, string[]>;
  // Through a file and back.
  const ways = JSON.parse(JSON.stringify(fillings(text, values))) as Record<string, string>[];
  assert.deepEqual(ways.map((fill) => filled(text, fill)), ['a c d', 'b c d']);
  assert.ok(ways.every((fill) => fits(text, fill)));
});

test('only the words are left for the name of an item', () => {
  const full = called('Thỏ', '');
  const words = {
    'Gấu bông <màu>, nơ như @[a1]': 'Gấu bông, nơ như Thỏ', '<màu> gấu': 'gấu', 'Gấu (<màu>, <cỡ>)': 'Gấu', 'Gấu (to, <màu>)': 'Gấu (to)', 'Gấu, <màu>, to': 'Gấu, to',
    'Gấu - <màu>.': 'Gấu.', 'Gấu – <màu>, to': 'Gấu, to', 'Gấu <màu> <cỡ> to': 'Gấu to', '<màu>': '', '@[b1] và @[z9]': 'ảnh khác và ảnh khác', '<tên> màu <màu>, <mô tả>': '<tên> màu, <mô tả>',
    ' Gấu ,  to ( ) ': ' Gấu ,  to ( ) ',
  };
  for (const [text, clean] of Object.entries(words)) assert.equal(bare(text, full), clean, text);
});

test('where nobody knows the pictures of a text they stand there as words, and its marks stay marks', () => {
  assert.equal(unnamed('<tên>, giống @[a2], màu <màu>, cạnh @[b1] và @[x9]', called('Gấu bông', ' ')), '<tên>, giống Gấu bông, màu <màu>, cạnh ảnh khác và ảnh khác');
});

test('quick enough for every key on a board of 500 items', () => {
  const full = board(Array.from({ length: 500 }, (_, n) => item(`i${n}`, { name: `Món đồ chơi số ${n % 480}`, code: `${n}`, variants: ['a', 'b', 'c'].map((id) => variant(`${id}${n}`)) })));
  const text = 'Đổi nơ sang màu <màu> như @Món đồ chơi số 77 2, cạnh @Món đồ chơi số 7 (487) 3. '.repeat(4);
  const ms = quickest(() => assert.equal(namedIn(stored(text, labelsOf(full))).length, 2), 60);
  assert.ok(ms < 2, `${ms} ms`);
});
