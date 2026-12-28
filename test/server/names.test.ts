/** The names of what lies in a folder, for folders with a thousand pictures of which nothing else has to be known. */
import assert from 'node:assert/strict';
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { createDisk } from '../../src/server/disk.ts';
import { NO_LINKS, tempFolder } from './help.ts';

test('a folder tells the names in it, and one that is not there has none', async (t) => {
  const project = tempFolder(t);
  const folder = join(project, 'asset-board/styles/mem/refs');
  mkdirSync(folder, { recursive: true });
  for (const name of ['a.png', 'Áo dài.png']) writeFileSync(join(folder, name), '');
  const disk = createDisk(project, () => {});
  assert.deepEqual((await disk.names('styles', 'mem', 'refs')).map((name) => name.normalize('NFC')).sort(), ['a.png', 'Áo dài.png']);
  assert.deepEqual(await disk.names('styles', 'gone', 'refs'), []);
});

test('no name leads out of asset-board/', async (t) => {
  const [project, outside] = [tempFolder(t), tempFolder(t)];
  mkdirSync(join(project, 'asset-board/styles'), { recursive: true });
  writeFileSync(join(outside, 'secret.png'), '');
  const disk = createDisk(project, () => {});
  await assert.rejects(async () => disk.names('styles', '..', '..'));
  if (NO_LINKS) return;
  symlinkSync(outside, join(project, 'asset-board/styles/mem'));
  await assert.rejects(disk.names('styles', 'mem'), /nằm ngoài thư mục asset-board/);
});
