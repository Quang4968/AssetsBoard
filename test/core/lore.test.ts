/** Skills and notes that other programs have written: what they say of themselves, and as much of them as goes along. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cut, headOf, linksIn, LONGEST } from '../../src/core/lore.ts';

const said = (text: string) => { const { name, about, body } = headOf(text); return [name, about, body]; };

test('a skill says at the top what it is called and what it is for', () => {
  assert.deepEqual(said('---\nname: git-workflow\ndescription: Git workflow chuẩn — branch naming\n---\n\n# Git\n\nMột nhánh.'), ['git-workflow', 'Git workflow chuẩn — branch naming', '# Git\n\nMột nhánh.']);
  assert.deepEqual(said('\uFEFF---\r\nname: "Say \\"hi\\""\r\ndescription: \'It\'\'s here\'\r\nlicense: MIT\r\n---\r\nText'), ['Say "hi"', `It's here`, 'Text'], 'from Windows, in quotes');
  assert.deepEqual(said('---\nname: long\ndescription: >-\n  Dòng một\n  dòng hai.\n\n  Dòng ba\nmetadata:\n  type: user\n  name: khác\n---\nx'), ['long', 'Dòng một dòng hai. Dòng ba', 'x'], 'over several lines');
  assert.deepEqual(said('---\ndescription: Use when: a colon stands in it\nname:\n  below\n---'), ['below', 'Use when: a colon stands in it', '']);
});

test('one whose maker keeps it to their own programs says so', () => {
  const closed = (license: string) => headOf(`---\nname: x\nlicense: ${license}\n---\n`).isClosed;
  assert.deepEqual(['Proprietary. LICENSE.txt has complete terms', 'All rights reserved', 'MIT', 'Apache-2.0', ''].map(closed), [true, true, false, false, false]);
});

test('one that says nothing of itself is known by what it begins with', () => {
  assert.deepEqual(said('# Art direction\n\nSoft and round.'), ['', 'Art direction', '# Art direction\n\nSoft and round.']);
  assert.deepEqual(said('---\n\nA line, no head'), ['', 'A line, no head', '---\n\nA line, no head'], 'a line at the top is no head');
  assert.deepEqual(said(''), ['', '', '']);
  const { about } = headOf(`---\ndescription: ${'từ '.repeat(400)}\n---\n`);
  assert.ok(about.length <= 301 && about.endsWith('từ…'), about);
  assert.ok(headOf(`---\nname: ${'x'.repeat(50_000)}\n---\n`).name.length <= 301, 'a name goes along too, and nobody counts its letters');
});

test('the texts a skill points to are those in its own folder', () => {
  const body = 'See [the guide](references/guide.md) and `references/more.txt`, then references/guide.md#top.\nAlso ./notes.md. Not ../secret.md, /etc/passwd.md, https://a.b/c.md, SKILL.md or run.py.';
  assert.deepEqual(linksIn(body), ['references/guide.md', 'references/more.txt', 'notes.md']);
});

test('of a long text the first part goes along, up to the end of a line', () => {
  assert.equal(cut('dòng một\ndòng hai'), 'dòng một\ndòng hai', 'a short one goes whole');
  const long = Array.from({ length: 3000 }, (_, n) => `Dòng số ${n}`).join('\n');
  const part = cut(long);
  assert.ok(part.length <= LONGEST && part.length > LONGEST - 40 && long.startsWith(`${part}\n`));
  assert.equal(cut('x'.repeat(100), 10), 'x'.repeat(10), 'one line that never ends');
  assert.equal(cut(`${'x'.repeat(9)}🧸🧸`, 10), 'x'.repeat(9), 'no half of an emoji');
});
