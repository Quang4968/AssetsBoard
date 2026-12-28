/** What the windows say of an AI that writes, before anybody agrees to it, against what goes along and what it can cost. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jobFor } from '../../../src/core/writing.ts';
import { ABOUT, SENT } from '../../../src/web/panels/linkwords.ts';
import { board, item, style, variant } from '../../core/sample.ts';

test('all that goes along with a question is named in the windows', () => {
  const full = board([item('gau', { name: 'Gấu bông', note: 'nâu', variants: [variant('v1')] })], { name: 'Dự án kín' });
  const { system, text, pictures } = jobFor(full, style({ rules: 'như game A' }), { kind: 'words', words: 'đội mũ', pictures: ['v1'], together: false }, [{ name: 'Vẽ len', kind: 'skill', text: 'tả sợi len' }])!;
  for (const [part, named] of [['đội mũ', /^Mô tả/], ['Dự án kín', /tên board/], ['Gấu bông', /tên board và món/], ['như game A', /quy tắc/], ['tả sợi len', /skill và ghi nhớ/]] as const) {
    assert.ok(`${system}\n${text}`.includes(part), part);
    assert.match(SENT, named);
  }
  assert.deepEqual([pictures.about.length, pictures.style.length], [1, 2]);
  assert.match(SENT, /ảnh mẫu của bộ phong cách, ảnh đang chọn/);
  for (const { facts } of Object.values(ABOUT)) assert.ok(facts.some(([what, words]) => what === 'Gửi đi' && words.startsWith(SENT)));
});

test('whoever has switched on credits at Google or Anthropic hears that they are used once nothing is left of the plan', () => {
  const money = (id: 'gemini' | 'claude') => new Map(ABOUT[id].facts).get('Tiền')!;
  assert.match(money('gemini'), /gói miễn phí cũng được.*AI credits trong Antigravity.*hết lượt/);
  assert.match(money('claude'), /gói miễn phí cũng được.*usage credits trong Claude.*hết lượt/);
});
