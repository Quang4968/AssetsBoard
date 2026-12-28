/** What whoever makes this app hears about libraries: that they are used, and how, and never what a file or a folder of the person is called. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Report } from '../../../src/shared/types.ts';
import { newLibrary } from '../../../src/core/library.ts';
import { listening } from '../../../src/web/app/telling.ts';
import { page, settle, style, world } from './fake.ts';

test('each step with a library is a row with its style and a number', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('x'));
  const disk = world([{ slug: 'a', name: 'Đồ chơi', board: { styleId: 'mem' } }], [style('mem', { name: 'Mềm', refs: ['a.png', 'b.png', 'c.png'] })]);
  disk.reports = { machine: 'KQZTB', isOn: true };
  disk.writers = [{ id: 'gemini', way: 'key', key: 'x' }];
  disk.libraries.set('mem', { ...newLibrary('mem'), pictures: [{ file: 'k.png', name: 'Khách hàng kín', words: '' }] });
  const rows: Report[] = [];
  const store = listening(page(disk).store, async (list) => { rows.push(...list); }, { onBug() {} }, undefined, { soon: 1, typed: 1, sentence: 1 });
  await store.start();
  await settle();
  const file = (name: string) => new File([name], `${name}.png`);
  await store.addSamples('mem', [{ file: file('mũ bí mật'), name: 'Kho kín/mũ bí mật' }, { file: file('nón'), name: 'nón' }]);
  await store.addSamples('mem', [{ file: file('nón'), name: 'nón' }]);
  await store.addRefs('mem', [file('áo')]);
  store.useBase('k.png');
  store.useBase('k.png');
  store.useBase(null);
  await store.bringBase(file('cô gái'), 'cô gái');
  await store.lookAtWriters();
  const proposal = await store.lookAtLibrary('mem', 'gemini', ['k.png'], true, null, new AbortController().signal);
  store.takeRules('mem', proposal!.rules);
  store.removeSamples('mem', ['k.png', 'gone.png']);
  await settle();
  await new Promise((done) => { setTimeout(done, 20); });
  const mine = rows.filter(({ what }) => what !== 'Mở app');
  assert.deepEqual(mine.map(({ kind, what, count, style: name, more }) => [kind, what, count, name, more]), [
    ['decision', 'Thêm vào kho ảnh mẫu', 2, 'Mềm', undefined], ['decision', 'Thêm vào kho ảnh mẫu', 1, 'Mềm', undefined],
    ['decision', 'Chọn khuôn chung', undefined, 'Mềm', undefined], ['decision', 'Tắt khuôn chung', undefined, 'Mềm', undefined], ['decision', 'Chọn khuôn chung', undefined, 'Mềm', undefined],
    ['decision', 'Nhờ AI xem kho ảnh mẫu', 1, 'Mềm', 'Gemini, khoá'], ['decision', 'Dùng quy tắc AI đề xuất', undefined, 'Mềm', undefined], ['decision', 'Bỏ khỏi kho ảnh mẫu', 1, 'Mềm', undefined],
  ]);
  assert.doesNotMatch(JSON.stringify(rows), /kín|bí mật|nón|cô gái|kho-|\.png|tròn, vàng/);
});
