/** What a path or a link in the words of a person does: it stays on this machine, and the library is not searched by its folders. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Library, Wish } from '../../src/shared/types.ts';
import { newLibrary } from '../../src/core/library.ts';
import { lookJob } from '../../src/core/librarylook.ts';
import { planRequest } from '../../src/core/request.ts';
import { jobFor, readWords, wrongIn } from '../../src/core/writing.ts';
import { board, item, style, variant } from './sample.ts';

const PLACES = ['D:\\Game\\Nhan vat', '/Users/lan.anh/Desktop/kiem', '"C:\\Users\\Lan Anh\\mau.png"', 'https://drive.google.com/x/lananh'];
const HERS = /lan.?anh|Nhan vat|D:\\|Desktop|drive|https?:/i;
const words = (text: string, pictures: string[] = []): Wish => ({ kind: 'words', words: text, pictures, together: false });

test('no path and no link reaches an AI that writes, wherever it stands', () => {
  for (const place of PLACES) {
    const full = board([
      item('gau', { name: `Gấu bông\n${place}`, note: `nâu\n${place}`, variants: [variant('v1')] }), item('kiem', { name: 'Kiếm', note: place }), item('nua', { name: place }),
    ]);
    const look = style({ rules: `soft pastel\n${place}` });
    for (const wish of [words(`bình sữa\n${place}\nnhư @[v1]`), words(`đỏ hơn\n${place}`, ['v1']), { kind: 'notes' as const, items: ['gau', 'kiem', 'nua'] }]) {
      const { system, text, blind } = jobFor(full, look, wish, [])!;
      for (const one of [system, text, blind]) assert.doesNotMatch(one, HERS, place);
      assert.match(text, /soft pastel/);
      if (wish.kind === 'words') { assert.match(text, /Gấu bông, nâu/); assert.match(text, /The words of the artist:\n(bình sữa|đỏ hơn)/); }
    }
    const { asked, text } = jobFor(full, look, { kind: 'notes', items: ['gau', 'kiem', 'nua'] }, [])!;
    assert.deepEqual(asked, ['gau', 'kiem'], 'what is called nothing but a path has no name');
    assert.deepEqual(JSON.parse(text.slice(text.indexOf('[\n'))), [{ id: 'gau', name: 'Gấu bông', note: 'nâu' }, { id: 'kiem', name: 'Kiếm', note: '' }]);
    const seen = lookJob(['kiem_go', `mũ\n${place}`], true, `soft pastel\n${place}`);
    assert.doesNotMatch(seen.system + seen.text, HERS, place);
    assert.match(seen.text, /rules the artist has by now:\nsoft pastel\n.*\n1\. "kiem_go"\n2\. "mũ"/);
  }
});

test('a mark that was a part of a path is not asked back from the AI, which never saw it', () => {
  const typed = 'kiếm như "D:\\Game\\@[v1]" và @[v1]';
  assert.doesNotMatch(jobFor(board([]), null, words(typed), [])!.text, /Game/);
  assert.equal(readWords({ text: 'kiếm băng và @[v1]' }, typed), 'kiếm băng và @[v1]');
  assert.equal(wrongIn({ text: 'kiếm băng và @[v1]' }, words(typed), { asked: [] }), null);
  assert.throws(() => readWords({ text: 'kiếm băng' }, typed), /mất chỗ nhắc/);
});

test('the folders of a path find nothing in the library, and the words beside it still do', () => {
  const library: Library = { ...newLibrary('mem'), pictures: ['nhan_vat', 'kiem_go', 'mu_len'].map((name) => ({ file: `${name}.png`, name, words: '' })) };
  const full = board([item('kiem', { name: 'Kiếm', note: 'D:\\Game\\Nhan vat', variants: [variant('v1')] })], { styleId: 'mem' });
  const found = (ask: Parameters<typeof planRequest>[1]) => planRequest(full, ask, style(), { library, lost: [] }).samples!.filter(({ why }) => why?.length).map(({ file }) => file);
  assert.deepEqual(found({ kind: 'new', text: 'mũ đỏ\nD:\\Game\\Nhan vat' }), ['mu_len.png']);
  assert.deepEqual(found({ kind: 'items', items: ['kiem'] }), ['kiem_go.png']);
  assert.deepEqual(found({ kind: 'again', pictures: ['v1'], wish: 'to hơn', together: false }), ['kiem_go.png']);
});
