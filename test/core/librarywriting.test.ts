/** Words that an AI writes for a board whose style has a library, or whose new items are drawn from a base. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Library, Wish } from '../../src/shared/types.ts';
import { newLibrary } from '../../src/core/library.ts';
import { isSetUp, jobFor } from '../../src/core/writing.ts';
import { board, item, style, variant } from './sample.ts';

const picture = (name: string, words = '') => ({ file: `${name}.png`, name, words });
const library: Library = { ...newLibrary('mem'), pictures: [picture('ao_dai', 'nữ'), picture('kiem_go'), picture('mu_len'), picture('ban'), { ...picture('co_gai'), isBase: true as const }] };
const full = board([item('gau', { name: 'Gấu bông', note: 'nâu', variants: [variant('v1')] }), item('mu', { name: 'Mũ', note: 'len đỏ', variants: [variant('w1')] })], { styleId: 'mem' });
const words = (text: string, more: Partial<Extract<Wish, { kind: 'words' }>> = {}): Wish => ({ kind: 'words', words: text, pictures: [], together: false, ...more });
const mem = style({ refs: ['a.png'] });
const shelf = { library, lost: [] as string[] };
const based = { library: { ...library, base: { b1: 'co_gai.png' } }, lost: [] as string[] };

test('the pictures that fit the words best go along behind those of the style', () => {
  const job = jobFor(full, mem, words('áo dài đỏ'), [], shelf)!;
  assert.deepEqual(job.pictures.style.slice(0, 2), ['a.png', 'ao_dai.png']);
  assert.equal(job.pictures.style.length, 4);
  assert.match(job.text, /\nThe 4 pictures show the style\.\n/);
  assert.equal(jobFor(full, mem, words('đỏ hơn', { pictures: ['w1'] }), [], shelf)!.pictures.style[1], 'mu_len.png', 'a new version is searched by what its item is');
  assert.equal(jobFor(full, mem, { kind: 'notes', items: ['mu'] }, [], shelf)!.pictures.style[1], 'mu_len.png');
  assert.deepEqual(jobFor(full, mem, words('voi'), [], { ...shelf, lost: ['a.png', 'ban.png'] })!.pictures.style.filter((file) => ['a.png', 'ban.png'].includes(file)), [], 'what is not there would keep all others from being seen');
});

test('without a library everything is as it was', () => {
  for (const wish of [words('voi'), words('đỏ', { pictures: ['v1'] }), { kind: 'notes' as const, items: ['gau'] }]) assert.deepEqual(jobFor(full, mem, wish, [], { library: null, lost: [] }), jobFor(full, mem, wish, []));
});

test('a library alone says something about the style too, and a base alone does not', () => {
  assert.equal(isSetUp({ rules: '', refs: [] }, library), true);
  assert.equal(isSetUp({ rules: '', refs: [] }, { ...library, pictures: library.pictures.slice(-1) }), false);
  assert.match(jobFor(full, style({ rules: '', refs: [] }), words('voi'), [], shelf)!.system, /what you fill in has to belong to them/);
});

test('with a base its picture goes first, and only what is on it may be described', () => {
  const only = /Never describe the body, the pose or the view/;
  const job = jobFor(full, mem, words('áo dài đỏ'), [], based)!;
  assert.deepEqual([job.pictures.base, job.pictures.style.length], ['co_gai.png', 4]);
  assert.match(job.text, /\nThe first picture shows the base\. The other 4 pictures show the style\.\n/);
  assert.match(job.system, only);
  assert.doesNotMatch(job.text, /Three-quarter view/, 'the base says how it is looked at');
  assert.doesNotMatch(job.blind, /picture shows|pictures show/);
  const notes = jobFor(full, mem, { kind: 'notes', items: ['gau'] }, [], based)!;
  assert.deepEqual([notes.pictures.base, only.test(notes.system)], ['co_gai.png', true]);
  for (const [wish, on] of [[words('đỏ hơn', { pictures: ['v1'] }), based], [words('voi'), { ...based, lost: ['co_gai.png'] }]] as const) {
    const plain = jobFor(full, mem, wish, [], on)!;
    assert.deepEqual([plain.pictures.base, only.test(plain.system)], [undefined, false], 'not for a new version, nor when the file is gone');
  }
});

test('something new that shall be like pictures of the board: it hears that they are examples, and nothing about versions', () => {
  const job = jobFor(full, mem, words('voi', { pictures: ['v1', 'w1'], isNew: true, together: true }), [], shelf)!;
  assert.match(job.system, /wants a new and different item of the same set\. .*Never describe what the pictures show/);
  assert.doesNotMatch(job.system, /new versions of them|one new thing is made/);
  assert.doesNotMatch(job.text, /drawn anew one by one|made out of all/);
  assert.match(job.text, /The items of the set: Gấu bông, nâu; Mũ, len đỏ\nThe first 2 pictures show the pictures the artist has chosen, the other 4 pictures show the style\./);
  assert.deepEqual(job.pictures.about, ['v1', 'w1']);
  const both = jobFor(full, mem, words('voi', { pictures: ['v1'], isNew: true }), [], based)!;
  assert.match(both.text, /The first picture shows the base\. The next picture shows the pictures the artist has chosen\. The last 4 pictures show the style\./);
  assert.match(both.system, /They only show how much detail such an item has/);
  assert.doesNotMatch(both.system, /say what the new thing is, whole/, 'the base has settled what it is');
});
