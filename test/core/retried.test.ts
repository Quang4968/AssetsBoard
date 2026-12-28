/** What is asked for once more while something of its style is not here: a file of the library, the style itself, or the list that says which base a board has. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Ask, BoardFull, Library, Request, Shot } from '../../src/shared/types.ts';
import { remove, apply } from '../../src/core/board.ts';
import { filesFor } from '../../src/core/handover.ts';
import { newLibrary, shelfIn, type Shelf } from '../../src/core/library.ts';
import { makeRequest, planRequest, resume } from '../../src/core/request.ts';
import { board, item, NOW, style, variant } from './sample.ts';

const kho = (n: number) => `kho-${String(n).padStart(20, '0')}.png`;
const library: Library = { ...newLibrary('mem'), pictures: [1, 2, 3, 4].map((n) => ({ file: kho(n), name: `món ${n}`, words: '' })) };
const mem = style({ refs: [] });
const full = board([item('gau', { name: 'Gấu', variants: [variant('v1')] }), item('voi', { name: 'Voi' }), item('moi', { name: 'Hổ' })], { variants: 1 });
const failed = (made: Request): Request => ({ ...made, shots: made.shots.map((one) => ({ ...one, state: 'failed', reason: 'Bận' })) });
const only = ({ shots }: Request): Shot => { assert.equal(shots.length, 1); return shots[0]!; };
const less = (at: BoardFull, id: string) => apply(at, remove(at, [id])!);

test('a sheet goes on without a library picture that is gone, also when one of its items has left the board', () => {
  const made = failed(makeRequest(full, { kind: 'items', items: ['gau', 'voi'] }, mem, NOW, undefined, 'chatgpt', { library, lost: [] }));
  const { samples, prompt } = only(made);
  assert.equal(samples!.length, 4);
  const again = only(resume(made, less(full, 'voi'), mem, 'chatgpt', { lost: [samples![1]!] }));
  assert.deepEqual([again.state, again.samples], ['waiting', samples!.filter((_, n) => n !== 1)]);
  assert.deepEqual(filesFor(less(full, 'voi'), again, mem)!.map((place) => place.at(-1)), again.samples);
  assert.equal(again.prompt, prompt, 'nobody can say it anew, and it still holds');
  // With one left, and with none.
  for (const [count, end] of [[1, / in exactly the same art style as the reference image: .* Use the reference image only for the style, do not copy its object\.$/], [0, /^[^]* Casual mobile game item sprites: (?!.*reference).*no cast shadow\.$/]] as const) {
    assert.match(only(resume(made, less(full, 'voi'), mem, 'chatgpt', { lost: samples!.slice(count) })).prompt, end);
  }
});

test('without its style a new item whose example has left the board does not wait for ever: it says what is missing', () => {
  const made = failed(makeRequest(full, { kind: 'new', text: 'hổ vằn', like: ['v1'] }, mem, NOW, 'moi', 'chatgpt'));
  const gone = less(full, 'gau');
  const away = only(resume(made, gone, null, 'chatgpt'));
  assert.deepEqual([away.state, away.reason], ['failed', 'Chưa đọc được bộ phong cách của yêu cầu này nên chưa vẽ lại được. Có lại bộ phong cách đó thì thử lại được.']);
  assert.deepEqual([only(resume(made, gone, mem)).state, only(resume(made, full, null)).state], ['waiting', 'waiting'], 'one of the two is enough');
});

test('while nobody can read the library nothing new is drawn, for it may have a base; a redraw goes on', () => {
  const shelf: Shelf = shelfIn({ libraries: [], lost: {}, unread: ['mem'] }, 'mem');
  assert.equal(shelf.isUnread, true);
  const problem = (ask: Ask, on = shelf) => planRequest(full, ask, mem, on).problem;
  const why = /^Chưa đọc được kho ảnh mẫu của bộ phong cách/;
  assert.match(problem({ kind: 'new', text: 'hổ' })!, why);
  assert.match(problem({ kind: 'items', items: ['gau'] })!, why);
  assert.throws(() => makeRequest(full, { kind: 'new', text: 'hổ' }, mem, NOW, 'moi', undefined, shelf), { message: problem({ kind: 'new', text: 'hổ' })! });
  assert.equal(problem({ kind: 'again', pictures: ['v1'], wish: 'đỏ hơn', together: false }), null);
  assert.equal(problem({ kind: 'new', text: 'hổ' }, shelfIn({ libraries: [], lost: {}, unread: ['khac'] }, 'mem')), null, 'that of another style');
});
