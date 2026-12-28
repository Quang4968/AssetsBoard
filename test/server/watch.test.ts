/** The folder of a project comes, goes and comes back. By itself, for the reason in outside.test.ts: a watcher of another test that opens or closes makes this one miss something. */
import assert from 'node:assert/strict';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { LOCK } from '../../src/server/lock.ts';
import { createWatch } from '../../src/server/watch.ts';
import { later, sleep, tempFolder, until } from './help.ts';

test('the folder is looked at in any case, also without news and before it exists', async (t) => {
  const home = join(tempFolder(t), 'asset-board');
  const count = { inbox: 0, files: 0, lock: 0 };
  const watch = createWatch(home, { inbox: () => { count.inbox++; }, files: () => { count.files++; }, lock: () => { count.lock++; } }, () => {}, 10);
  later(t, () => watch.stop());
  await until(() => count.inbox >= 5 && count.files >= 1);
  assert.equal(count.lock, 0);
  mkdirSync(home);
  await until(() => count.lock >= 1);
  watch.stop();
  const before = { ...count };
  watch.open();
  writeFileSync(join(home, LOCK), '');
  await sleep(150);
  assert.deepEqual(count, before, 'after the end it is silent');
});

test('a folder that is deleted while it is watched is looked for quietly, and watched again when it is back', async (t) => {
  const home = join(tempFolder(t), 'asset-board');
  mkdirSync(home);
  let locks = 0;
  const watch = createWatch(home, { inbox() {}, files() {}, lock: () => { locks++; } }, () => {}, 50);
  later(t, () => watch.stop());
  watch.open();
  await sleep(200);
  rmSync(home, { recursive: true, maxRetries: 5 });
  await sleep(300);
  const before = locks;
  await sleep(300);
  assert.ok(locks - before < 5, `${locks - before} looks at a folder that is not there`);
  mkdirSync(home);
  await until(() => locks > before);
});
