/** Pictures that a person saves as single files, to send them to somebody or to go on with them elsewhere: nothing there is ever written over. */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { suite, test, type TestContext } from 'node:test';
import { git, pageOf, png, serve, tempFolder } from './help.ts';

/** A board, and what is in its folder of single files. */
async function start(t: TestContext, options: Parameters<typeof serve>[2] = {}) {
  const server = await serve(t, undefined, options);
  const page = pageOf(server);
  await page.create('Đồ chơi');
  const home = join(server.project, 'asset-board');
  const at = (name: string) => join(home, 'png/do-choi', name);
  const address = (name: string, slug = 'do-choi') => `/api/boards/${slug}/png/${encodeURIComponent(name)}`;
  /** Saves a picture of this brightness, and says what the file is called. */
  const save = async (name: string, value: number, by = page) => {
    const { file, path } = await by.ok<{ file: string; path: string }>('PUT', address(name), png(4, 4, value));
    assert.equal(path, `asset-board/png/do-choi/${file}`);
    return file;
  };
  return { server, page, home, at, address, save, names: () => readdirSync(at('')).sort(), holds: (name: string) => readFileSync(at(name)) };
}
const HAND = Buffer.concat([png(5, 5, 1), Buffer.from('painted over')]);

suite('single files', { concurrency: true }, () => {
  test('the same picture saved twice is one file, another one gets a number behind its name', async (t) => {
    const { save, at, names, holds } = await start(t);
    assert.equal(await save('gau-bong-2.png', 10), 'gau-bong-2.png');
    const { mtimeMs, ino } = statSync(at('gau-bong-2.png'));
    assert.equal(await save('gau-bong-2.png', 10), 'gau-bong-2.png');
    assert.deepEqual([statSync(at('gau-bong-2.png')).mtimeMs, statSync(at('gau-bong-2.png')).ino], [mtimeMs, ino], 'not even touched');
    assert.deepEqual([await save('gau-bong-2.png', 20), await save('gau-bong-2.png', 30), await save('gau-bong-2.png', 20)], ['gau-bong-2 (2).png', 'gau-bong-2 (3).png', 'gau-bong-2 (2).png']);
    assert.deepEqual([names(), holds('gau-bong-2.png')], [['gau-bong-2 (2).png', 'gau-bong-2 (3).png', 'gau-bong-2.png'], png(4, 4, 10)]);
    // One that somebody deleted leaves its name free.
    rmSync(at('gau-bong-2.png'));
    assert.equal(await save('gau-bong-2.png', 40), 'gau-bong-2.png');
  });

  test('what somebody painted over stays as it is, whatever is saved after it', async (t) => {
    const { save, at, names, holds } = await start(t);
    await save('xe-1.png', 10);
    writeFileSync(at('xe-1.png'), HAND);
    for (let n = 0; n < 2; n++) assert.equal(await save('xe-1.png', 10), 'xe-1 (2).png');
    assert.deepEqual([names(), holds('xe-1.png'), holds('xe-1 (2).png')], [['xe-1 (2).png', 'xe-1.png'], HAND, png(4, 4, 10)]);
    // Windows and macOS take these for one file, and a folder or a link can have the name as well.
    writeFileSync(at('DEN-1.PNG'), HAND);
    mkdirSync(at('ghe-1.png'));
    assert.deepEqual([await save('den-1.png', 10), await save('ghe-1.png', 10)], ['den-1 (2).png', 'ghe-1 (2).png']);
    assert.deepEqual([holds('DEN-1.PNG'), existsSync(join(at('..'), '../trash'))], [HAND, false]);
  });

  test('two windows that save at once under one name both have their file', async (t) => {
    const { server, save, names } = await start(t);
    const other = pageOf(server, 'page-2');
    const files = await Promise.all([10, 20, 10, 30, 20].map((value, n) => save('xe-1.png', value, n % 2 ? other : undefined)));
    assert.deepEqual([files[0], files[1], files[2]! === files[0], files[4]! === files[1]], ['xe-1.png', 'xe-1 (2).png', true, true]);
    assert.deepEqual(names(), ['xe-1 (2).png', 'xe-1 (3).png', 'xe-1.png']);
  });

  test('only pictures, and only names that stay in the folder of the board, which may be gone by now', async (t) => {
    const { page, address, home, save } = await start(t);
    for (const [name, slug, body, status] of [
      ['a.jpg', 'do-choi', png(), 415], ['a.png', 'do-choi', Buffer.from('không phải ảnh'), 415],
      ['../a.png', 'do-choi', png(), 400], ['.a.png', 'do-choi', png(), 400], ['con.png', 'do-choi', png(), 400],
    ] as const) assert.equal((await page.call('PUT', address(name, slug), body)).status, status, `${slug}/${name}`);
    assert.equal(existsSync(join(home, 'png')), false);
    assert.equal(existsSync(join(home, 'boards/a.png')), false);
    await page.create('Bếp');
    await page.ok('PUT', address('a.png', 'bep'), png(4, 4, 50));
    assert.equal(await save('a.png', 10), 'a.png', 'each board has a folder of its own');
    if (process.platform === 'win32') return;
    // A link to elsewhere is no place for them.
    const outside = tempFolder(t);
    await page.create('Kho');
    symlinkSync(outside, join(home, 'png/kho'));
    assert.equal((await page.call('PUT', address('a.png', 'kho'), png())).status, 403);
    assert.deepEqual(readdirSync(outside), []);
  });

  test('the folder opens in Finder or Explorer', async (t) => {
    const opened: string[] = [];
    const { page, save, at } = await start(t, { openFolder: (path) => opened.push(path) });
    await save('xe-1.png', 10);
    await page.ok('POST', '/api/open', { path: 'asset-board/png/do-choi' });
    assert.equal(opened.length, 1);
    assert.equal(statSync(opened[0]!).ino, statSync(at('')).ino);
  });

  test('Git leaves them out, also in a project from before there were any, unless the person has rules of their own', async (t) => {
    const { server: { project }, save, home, names } = await start(t);
    const rules = join(home, '.gitignore');
    const now = readFileSync(rules, 'utf8');
    const before = now.replace('/png/\n', '').replace('/boards/*/images/vung-*.png\n', '');
    assert.equal(before.split('\n').length, now.split('\n').length - 2);
    git(project, 'init', '-q');
    const seen = () => git(project, 'status', '--porcelain', '-uall').includes('/png/');
    // Git on Windows can write every line with another end.
    for (const [n, [text, isSeen]] of ([[now, false], [before, false], [before.replaceAll('\n', '\r\n'), false], [`${before}/rieng/\n`, true]] as const).entries()) {
      writeFileSync(rules, text);
      await save(`xe-${n}.png`, 10);
      assert.deepEqual([seen(), names().length], [isSeen, n + 1], JSON.stringify(text));
      if (isSeen) assert.equal(readFileSync(rules, 'utf8'), text);
    }
  });

  test('Git leaves outlined parts out as well, but no picture of the board', async (t) => {
    const { server: { project }, page, home } = await start(t);
    const rules = join(home, '.gitignore');
    writeFileSync(rules, readFileSync(rules, 'utf8').replace('/png/\n', '').replace('/boards/*/images/vung-*.png\n', ''));
    git(project, 'init', '-q');
    for (const name of ['vung-a1.png', 'vung-a1-trong.png', 'a1.png']) await page.ok('PUT', `/api/boards/do-choi/images/${name}`, png(4, 4, 9));
    const seen = git(project, 'status', '--porcelain', '-uall').split('\n').filter((line) => line.includes('/images/')).map((line) => line.replace(/.*\//, ''));
    assert.deepEqual(seen, ['a1.png']);
  });
});
