/** Conflicts of Git go away by themselves. A file of its own, for the reason given in outside.test.ts: only one server runs here. */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { newBoard } from '../../src/core/board.ts';
import { writeJson } from '../../src/core/files.ts';
import { conflict, item, listen, serve, sleep, tempFolder, until } from './help.ts';

test('a conflict is gone a moment after Git left it, on a board that no page has read, and without any page', async (t) => {
  const project = tempFolder(t);
  const home = join(project, 'asset-board/boards/bep');
  const file = join(home, 'items/gau.json');
  const row = item('Gấu', { id: 'gau' });
  const [base, mine, theirs, both] = [{}, { name: 'Gấu nâu' }, { name: 'Gấu trắng', note: 'đỏ' }, { name: 'Gấu nâu', note: 'đỏ' }]
    .map((more) => writeJson({ ...row, ...more })) as [string, string, string, string];
  mkdirSync(join(home, 'items'), { recursive: true });
  writeFileSync(join(home, 'bep.assetboard'), writeJson(newBoard('Bếp', null)));
  writeFileSync(file, base);
  const server = await serve(t, project);
  for (const isOpen of [false, true]) {
    const line = isOpen ? await listen(t, server) : null;
    await sleep(600);
    writeFileSync(file, conflict(t, mine, base, theirs));
    await until(() => readFileSync(file, 'utf8') === both, 5000);
    if (line) assert.equal((await line.next('changed')).slug, 'bep');
  }
});
