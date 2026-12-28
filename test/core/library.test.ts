/** Which pictures of a library go along with something that is about to be drawn, and that they are the same ones on every machine. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Ask, Library, Sample } from '../../src/shared/types.ts';
import { readRequest, writeJson } from '../../src/core/files.ts';
import { filesFor } from '../../src/core/handover.ts';
import { baseOf, byName, isSample, nameFor, newLibrary, pick, shelfIn, spread } from '../../src/core/library.ts';
import { makeRequest, planRequest, resume } from '../../src/core/request.ts';
import { quickest } from '../speed.ts';
import { board, chance, item, NOW, style, variant } from './sample.ts';

const one = (name: string, words = '', more: Partial<Sample> = {}): Sample => ({ file: `${name.replaceAll('/', '-')}.png`, name, words, ...more });
const libraryOf = (...pictures: Sample[]): Library => ({ ...newLibrary('mem'), pictures });
const mem = style({ refs: [] });
const NONE = Array.from({ length: 6 }, (_, n) => one(`zz${'abcdef'[n]}`));
/** The names of the first pictures that were found by words. */
const found = (library: Library, query: string, room = 1) => pick(mem, { library, lost: [] }, [query], room).filter(({ why }) => why?.length).map(({ file }) => file.replace('.png', ''));

test('a name without accents fits the word with them, and two words that differ in their accents do not fit', () => {
  const library = libraryOf(one('ao_dai'), one('cỏ xanh'), one('mũ len'), ...NONE);
  assert.deepEqual(found(library, 'áo dài đỏ'), ['ao_dai']);
  assert.deepEqual(found(library, 'co'), ['cỏ xanh'], 'whoever types without accents finds it too');
  assert.deepEqual(found(library, 'cái cổ cao'), [], '"cổ" is another thing than "cỏ"');
  assert.deepEqual(found(library, 'MŨ LEN'.normalize('NFD')), ['mũ len'], 'capitals, and accents behind their letter as in file names of macOS');
});

test('names of files are taken apart at capitals, signs and numbers', () => {
  const library = libraryOf(one('Female/HairLong01'), one('Male/HairShort02'), one('kiem-go_3'), ...NONE);
  assert.deepEqual(found(library, 'long hair'), ['Female-HairLong01']);
  assert.deepEqual(found(library, 'kiếm gỗ'), ['kiem-go_3']);
  assert.deepEqual(found(library, '01 3 a và của'), [], 'numbers, single letters and empty words say nothing');
});

test('two words that stand together count for more than both apart', () => {
  const library = libraryOf(one('a1', 'áo đỏ, tóc dài'), one('b1', 'áo dài'), ...NONE);
  assert.deepEqual(found(library, 'áo dài'), ['b1']);
  assert.deepEqual(found(library, 'tóc dài'), ['a1']);
  const [first] = pick(mem, { library, lost: [] }, ['cô gái mặc áo dài, giày'], 1);
  assert.deepEqual(first!.why, ['áo dài'], 'and it says so in the words of the person');
  assert.deepEqual(pick(mem, { library: libraryOf(one('ao_dai_do'), ...NONE), lost: [] }, ['Áo dài đỏ'], 1)[0]!.why, ['áo dài đỏ']);
});

test('a word that every picture has decides nothing', () => {
  const library = libraryOf(...['tủ', 'bàn', 'ghế', 'đèn', 'kệ', 'giường'].map((name) => one(`${name} gỗ`)));
  assert.deepEqual(found(library, 'gỗ gỗ đèn'), ['đèn gỗ']);
});

test('the same words give the same pictures, whatever the order of the list', () => {
  const random = chance(7);
  const words = ['áo', 'dài', 'đỏ', 'tóc', 'mũ', 'len', 'gỗ', 'kiếm', 'xanh'];
  const some = () => words[random(words.length)]!;
  for (let round = 0; round < 60; round++) {
    const all = Array.from({ length: 12 }, (_, n) => one(`${some()} ${some()} ${'abcdefghijkl'[n]}x`, some()));
    const shuffled = all.map((each) => ({ each, at: random(1000) })).sort((a, b) => a.at - b.at).map(({ each }) => each);
    const queries = [`${some()} ${some()}`, some()];
    const [a, b] = [all, shuffled].map((pictures) => pick(mem, { library: libraryOf(...pictures), lost: [] }, queries, 4));
    assert.deepEqual(a, b);
    assert.equal(new Set(a!.map(({ file }) => file)).size, 4, 'each one once');
  }
});

test('what the person has said comes first: pinned ones, never those that were put away, or none at all', () => {
  const library = libraryOf(one('áo dài a'), one('áo dài b'), one('mũ'), one('kiếm'));
  const names = (said: Parameters<typeof pick>[4], room = 2) => pick(mem, { library, lost: ['kiếm.png'] }, ['áo dài'], room, said).map(({ file, why }) => `${file.replace('.png', '')}${why === null ? '!' : ''}`);
  assert.deepEqual(names({ pinned: ['mũ.png'], out: [] }), ['mũ!', 'áo dài a']);
  assert.deepEqual(names({ pinned: [], out: ['áo dài a.png'] }), ['áo dài b', 'mũ'], 'the next one takes its place');
  assert.deepEqual(names({ pinned: ['kiếm.png', 'gone.png', 'mũ.png', 'mũ.png'], out: [] }), ['mũ!', 'áo dài a'], 'one that is not there is passed over');
  assert.deepEqual(names({ pinned: ['mũ.png', 'áo dài b.png'], out: [] }, 1), ['mũ!']);
  assert.deepEqual(names({ pinned: ['mũ.png'], out: [], isOff: true }), []);
  assert.deepEqual(names(undefined, 0), []);
});

test('no base, no picture that goes along anyway and none that is lost is taken for an example', () => {
  const library: Library = { ...libraryOf(one('áo a', '', { isBase: true }), one('áo b'), one('áo c'), one('áo d'), one('áo e')), base: { b1: 'áo e.png' } };
  assert.deepEqual(pick(style({ refs: ['áo b.png'] }), { library, lost: ['áo c.png'] }, ['áo'], 4).map(({ file }) => file), ['áo d.png']);
  assert.deepEqual(pick(style({ refs: ['áo b.png'] }), { library, lost: [] }, ['áo'], 4, { pinned: ['áo b.png'], out: [] }).map(({ file }) => file), ['áo c.png', 'áo d.png'], 'not twice either');
});

test('the items of a sheet take turns', () => {
  const library = libraryOf(one('mũ a'), one('mũ b đỏ'), one('kiếm a'), one('kiếm b đỏ'), one('bàn'), ...NONE);
  const files = (room: number, ...queries: string[]) => pick(mem, { library, lost: [] }, queries, room).map(({ file }) => file.replace('.png', ''));
  assert.deepEqual(files(2, 'mũ', 'kiếm').map((name) => name.split(' ')[0]), ['mũ', 'kiếm']);
  assert.deepEqual(files(3, 'mũ', 'thuyền', 'bàn').map((name) => name.split(' ')[0]).slice(0, 2), ['mũ', 'bàn'], 'one that fits nothing holds nobody up');
});

test('where nothing fits, some that are spread over the whole library go along, the same for every item', () => {
  const library = libraryOf(...NONE);
  const some = (query: string) => pick(mem, { library, lost: [] }, [query], 3);
  assert.deepEqual(some('thuyền'), [{ file: 'zzb.png', why: [] }, { file: 'zzd.png', why: [] }, { file: 'zzf.png', why: [] }]);
  assert.deepEqual(some('núi'), some('thuyền'));
  assert.deepEqual(spread([1, 2, 3], 5), [1, 2, 3]);
  assert.deepEqual(spread(Array.from({ length: 100 }, (_, n) => n), 4), [12, 37, 62, 87]);
  assert.deepEqual(spread([1, 2], 0), []);
});

test('three pictures of the same hair do not go along together', () => {
  const library = libraryOf(one('hair_long_01'), one('hair_long_02'), one('hair_long_03'), one('hair_bob_red'), one('hat_red'), ...NONE);
  const files = pick(mem, { library, lost: [] }, ['long red hair'], 3).map(({ file }) => file);
  assert.equal(files.filter((file) => file.startsWith('hair_long')).length, 1, files.join());
  assert.ok(files.includes('hair_bob_red.png'));
});

test('it keeps up with typing: 300 pictures, 200 items', () => {
  const random = chance(3);
  const words = Array.from({ length: 160 }, (_, n) => `từ${String.fromCharCode(97 + (n % 26))}${String.fromCharCode(97 + Math.floor(n / 26))}`);
  const some = (count: number) => Array.from({ length: count }, () => words[random(words.length)]).join(' ');
  const library = libraryOf(...Array.from({ length: 300 }, (_, n) => ({ file: `p${n}.png`, name: some(2), words: some(6) })));
  const full = board(Array.from({ length: 200 }, (_, n) => item(`i${n}`, { name: some(2), note: some(8) })), { styleId: 'mem' });
  const ask = { kind: 'items' as const, items: full.items.map(({ id }) => id) };
  const run = (pictures: Library) => { assert.ok(planRequest(full, ask, mem, { library: pictures, lost: [] }).samples!.length > 4); };
  const typing = quickest(() => run(library));
  assert.ok(typing < 10, `${typing} ms with each letter`);
  // An AI has given all of them many words, of which half the pictures have each: that is what a real library looks like.
  const few = words.slice(0, 30);
  const dense = libraryOf(...Array.from({ length: 300 }, (_, n) => ({ file: `p${n}.png`, name: some(2), words: Array.from({ length: 20 }, () => few[random(few.length)]).join(', ') })));
  const alone = board(full.items.map((each) => ({ ...each, note: Array.from({ length: 9 }, () => few[random(few.length)]).join(' ') })), { styleId: 'mem', mode: 'single' });
  const each = quickest(() => { planRequest(alone, ask, mem, { library: dense, lost: [] }); });
  assert.ok(each < 25, `${each} ms where every picture is drawn by itself`);
  // After a change of the library everything is counted anew.
  const anew = quickest(() => run({ ...library }));
  assert.ok(anew < 60, `${anew} ms`);
});

test('a picture is called after where it lay, without the folder that was dropped', () => {
  assert.equal(nameFor('Items/Female/hair_01.png'), 'Female/hair_01');
  assert.equal(nameFor('/hair_01.final.PNG'), 'hair_01.final');
  assert.equal(nameFor('Ảnh của Lan/áo.png'.normalize('NFD')), 'áo');
  assert.equal(nameFor('.png'), '.png');
  assert.deepEqual(byName([one('Mũ_10'), one('mũ_2'), one('áo')]).map(({ name }) => name), ['mũ_2', 'Mũ_10', 'áo']);
});

test('the shelf of a style, and the base of a board', () => {
  const library = { ...libraryOf(one('a')), base: { b1: 'a.png' } };
  const shelf = shelfIn({ libraries: [library], lost: { mem: ['a.png'] } }, 'mem');
  assert.deepEqual([shelf, baseOf(shelf, 'b1'), baseOf(shelf, 'b2')], [{ library, lost: ['a.png'] }, 'a.png', null]);
  assert.deepEqual(shelfIn({ libraries: [library], lost: {} }, null), { library: null, lost: [] });
  assert.deepEqual(['kho-0123456789abcdef0123.png', 'kho-xyz.png', 'a.png'].map(isSample), [true, false, false]);
});

test('whatever is asked for, at most four different pictures go along, the box shows just those of the library, and the prompt speaks of none that is not there', () => {
  const random = chance(29);
  const WORDS = ['áo', 'dài', 'mũ len', 'đỏ', 'kiếm gỗ', '@[v1]', '@[w1]', '<màu>'];
  const some = <T>(all: readonly T[], one = 2): T[] => all.filter(() => !random(one));
  const at = board([item('a', { name: 'Áo dài', variants: [variant('v1'), variant('v2')] }), item('b', { name: 'Mũ', note: 'len', variants: [variant('w1')] }), item('c', { name: 'Kiếm' })], { variants: 1, template: '<tên>, <mô tả>' });
  const pictures = ['ao_dai_do', 'AoXanh', 'mũ len', 'mu_do', 'kiem', 'kiếm gỗ', 'bàn', 'ghế'].map((name) => one(name));
  const files = pictures.map(({ file }) => file);
  const seen = { full: 0, based: 0, samples: 0 };
  for (let round = 0; round < 3000; round++) {
    const [base] = some(files, 3);
    const look = style({ refs: some([...files.slice(0, 2), 'x.png', 'y.png']).slice(0, 3) });
    const shelf = { library: { ...libraryOf(...pictures.map((each) => (each.file === base ? { ...each, isBase: true as const } : each))), base: (base ? { b1: base } : {}) as Library['base'] }, lost: some(files, 6) };
    const said = { pinned: some(files, 4).filter((file) => file !== base), out: some(files, 4), ...(!random(9) && { isOff: true as const }) };
    const words = Array.from({ length: 1 + random(4) }, () => WORDS[random(WORDS.length)]!).join(' ');
    const more = { values: { màu: ['đỏ', 'xanh'] }, ...(random(2) && { samples: said }) };
    const ask: Ask = [
      { kind: 'new' as const, text: words, like: some(['v1', 'v2'], 4), ...more }, { kind: 'again' as const, pictures: some(['v1', 'v2', 'w1']), wish: words, together: !random(2), ...more },
      { kind: 'items' as const, items: some(['a', 'b', 'c']), ...more },
    ][random(3)]!;
    const plan = planRequest(at, ask, look, shelf);
    if (plan.problem) continue;
    const made = makeRequest(at, ask, look, NOW, 'c', undefined, shelf);
    assert.deepEqual(readRequest(JSON.parse(writeJson(made))), made);
    const failed = { ...made, shots: made.shots.map((shot) => ({ ...shot, state: 'failed' as const, reason: 'Bận' })) };
    for (const request of [made, resume(failed, at, look, undefined, { lost: files.slice(2, 5).filter((file) => file !== base) })]) {
      for (const shot of request.shots) {
        const sent = filesFor(at, shot, look)!.map((path) => path.join('/'));
        assert.ok(sent.length <= 4, sent.join('\n'));
        assert.equal(new Set(sent).size, sent.length, sent.join('\n'));
        const told = [...shot.prompt.matchAll(/eference images? (\d)(?:(?:, (\d))* and (\d))?/g)].flatMap(([, ...all]) => all.filter(Boolean).map(Number));
        assert.ok(Math.max(0, ...told) <= sent.length, `${shot.prompt}\n${sent.join('\n')}`);
        if (shot.base) assert.ok(sent[0]!.endsWith(`/${shot.base}`) && shot.from === null);
        if (sent.length === 4) seen.full++;
        if (shot.base) seen.based++;
      }
    }
    const own = new Set(made.shots.flatMap(({ samples = [] }) => samples).filter((file) => !look.refs.includes(file)));
    assert.deepEqual(new Set(plan.samples?.map(({ file }) => file)), own);
    for (const file of own) assert.ok(!shelf.lost.includes(file) && file !== base && (!more.samples || !said.isOff));
    seen.samples += own.size;
  }
  assert.ok(Object.values(seen).every((count) => count > 200), JSON.stringify(seen));
});
