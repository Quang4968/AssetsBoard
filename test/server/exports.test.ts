/** The export folder, in which people polish their pictures: the board replaces what it wrote itself, and nothing else is ever lost. */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { suite, test, type TestContext } from 'node:test';
import { git, pageOf, png, serve, tempFolder } from './help.ts';

interface Written { changed: boolean; kept: boolean; moved: boolean; path: string }

/** A board, and what is in its export folder and in the trash. */
async function start(t: TestContext, project?: string) {
  const server = await serve(t, project);
  const page = pageOf(server);
  await page.create('Đồ chơi');
  const home = join(server.project, 'asset-board');
  const at = (name: string) => join(home, 'exports/do-choi', name);
  const address = (name: string) => `/api/boards/do-choi/exports/${encodeURIComponent(name)}`;
  /** What came out in one word, for a picture of this brightness. `instead`: something that a person made had to go to the trash for it. */
  const put = async (name: string, from: string, value: number) => {
    const before = trash().length;
    const { changed, kept, moved, path } = await page.ok<Written>('PUT', `${address(name)}?from=${encodeURIComponent(from)}`, png(4, 4, value));
    assert.equal(path, `asset-board/exports/do-choi/${name}`);
    assert.ok(!moved || trash().length > before, 'what is said to be in the trash is there');
    return kept ? 'kept' : moved ? 'instead' : changed ? 'written' : 'same';
  };
  const trash = () => (existsSync(join(home, 'trash')) ? readdirSync(join(home, 'trash')) : []);
  return {
    server, page, home, at, address, put,
    drop: (name: string) => page.ok('DELETE', address(name)),
    names: () => readdirSync(at('')).filter((name) => name.endsWith('.png')).sort(),
    holds: (name: string) => readFileSync(at(name)),
    /** What was moved there under this name. */
    thrown: (name: string) => trash().filter((one) => one.endsWith(`-${name}`)).map((one) => readFileSync(join(home, 'trash', one))),
    trash, list: () => readFileSync(at('.xuat.txt'), 'utf8'),
  };
}
const HAND = Buffer.concat([png(5, 5, 1), Buffer.from('painted over')]);

suite('exports', { concurrency: true }, () => {
  test('a picture the board wrote is replaced, and an equal one is left alone', async (t) => {
    const { put, at, holds, trash } = await start(t);
    const name = 'Gấu bông 1.png';
    assert.equal(await put(name, 'a.224', 10), 'written');
    const { mtimeMs, ino } = statSync(at(name));
    assert.equal(await put(name, 'a.224', 10), 'same');
    assert.deepEqual([statSync(at(name)).mtimeMs, statSync(at(name)).ino], [mtimeMs, ino]);
    // The same picture drawn anew, another picture, and one that somebody deleted.
    for (const [from, value] of [['a.224', 20], ['b.224', 30]] as const) assert.equal(await put(name, from, value), 'written');
    rmSync(at(name));
    assert.equal(await put(name, 'b.224', 30), 'written');
    assert.deepEqual([holds(name), trash()], [png(4, 4, 30), []]);
  });

  test('what somebody painted over stays, until another picture takes its name', async (t) => {
    const { put, drop, at, holds, thrown, trash } = await start(t);
    for (const name of ['101-1.png', '102-1.png']) await put(name, 'a.224', 10);
    writeFileSync(at('101-1.png'), HAND);
    for (let n = 0; n < 2; n++) assert.equal(await put('101-1.png', 'a.224', 10), 'kept');
    // Also when the board would draw the same picture in other bytes by now.
    assert.equal(await put('101-1.png', 'a.224', 11), 'kept');
    assert.deepEqual([holds('101-1.png'), trash()], [HAND, []]);
    // Whoever takes back his strokes has the picture of the board again.
    writeFileSync(at('101-1.png'), png(4, 4, 10));
    assert.equal(await put('101-1.png', 'a.224', 11), 'written');
    assert.deepEqual(trash(), []);
    writeFileSync(at('101-1.png'), HAND);

    assert.equal(await put('101-1.png', 'b.224', 20), 'instead');
    assert.deepEqual([holds('101-1.png'), thrown('101-1.png')], [png(4, 4, 20), [HAND]]);
    assert.equal(await put('101-1.png', 'c.224', 30), 'written');
    assert.equal(trash().length, 1, 'the board\'s own picture goes without a copy');

    // The person wants the picture of the board back.
    writeFileSync(at('102-1.png'), HAND);
    assert.equal(await put('102-1.png', 'a.224', 10), 'kept');
    await drop('102-1.png');
    assert.equal(await put('102-1.png', 'a.224', 10), 'written');
    assert.deepEqual([holds('102-1.png'), thrown('102-1.png')], [png(4, 4, 10), [HAND]]);
  });

  test('a file the list does not know was made by a person', async (t) => {
    const { put, at, holds, thrown, list } = await start(t);
    await put('1-1.png', 'a', 10);
    for (const name of ['2-1.png', '3-1.png']) writeFileSync(at(name), HAND);
    writeFileSync(at('4-1.png'), png(4, 4, 10));
    assert.deepEqual([await put('2-1.png', 'a', 10), await put('4-1.png', 'a', 10)], ['instead', 'same']);
    assert.deepEqual([holds('2-1.png'), thrown('2-1.png'), thrown('4-1.png')], [png(4, 4, 10), [HAND], []]);
    // From here on the board knows both.
    assert.deepEqual([await put('2-1.png', 'b', 20), await put('4-1.png', 'b', 20)], ['written', 'written']);
    assert.deepEqual([thrown('2-1.png').length, thrown('4-1.png').length], [1, 0]);
    // Without its list the board knows none, and still nothing is lost.
    const old = list();
    rmSync(at('.xuat.txt'));
    assert.deepEqual([await put('1-1.png', 'b', 20), await put('3-1.png', 'a', 10)], ['instead', 'instead']);
    assert.deepEqual([thrown('1-1.png'), thrown('3-1.png')], [[png(4, 4, 10)], [HAND]]);
    assert.notEqual(list(), old);
  });

  test('a name that differs only in its capitals gives way, and the file has the name that was asked for', async (t) => {
    const { put, at, names, holds, thrown } = await start(t);
    await put('den-1.png', 'a', 10);
    assert.equal(await put('DEN-1.png', 'a', 10), 'written', 'the same picture under its new name');
    assert.deepEqual(names(), ['DEN-1.png']);
    assert.equal(await put('DEN-1.png', 'a', 10), 'same');
    assert.equal(await put('Den-1.png', 'b', 20), 'written');
    assert.deepEqual([names(), holds('Den-1.png')], [['Den-1.png'], png(4, 4, 20)]);

    // A picture that somebody painted over takes on the name and stays what it is, or goes to the trash.
    writeFileSync(at('Den-1.png'), HAND);
    assert.equal(await put('DEN-1.png', 'b', 20), 'kept');
    assert.deepEqual([names(), holds('DEN-1.png')], [['DEN-1.png'], HAND]);
    assert.equal(await put('DEN-1.png', 'b', 20), 'kept');
    assert.equal(await put('den-1.png', 'c', 30), 'instead');
    assert.deepEqual([names(), holds('den-1.png')], [['den-1.png'], png(4, 4, 30)]);
    assert.ok(thrown('DEN-1.png').some((picture) => picture.equals(HAND)));
    // An accent can be written in two ways, and that is no other name.
    const [one, two] = ['Gấu.png'.normalize('NFC'), 'Gấu.png'.normalize('NFD')];
    await put(one, 'a', 10);
    renameSync(at(one), at(two));
    assert.equal(await put(one, 'a', 10), 'same');
  });

  test('the list has one line for each file, in a fixed order, and lets Git join the exports of two people', async (t) => {
    const at = tempFolder(t);
    git(at, 'init', '-q', '--bare', '-b', 'main', 'chung.git');
    const [ours, theirs] = ['an', 'binh'].map((who) => { git(at, 'clone', '-q', 'chung.git', who); return join(at, who); }) as [string, string];
    const share = (folder: string) => { git(folder, 'add', '-A'); git(folder, 'commit', '-q', '-m', 'xuat'); };
    const an = await start(t, ours);
    for (const name of ['10-1.png', '2-1.png', '3-1.png']) await an.put(name, 'a\tb\n224', 10);
    const line = /^[^\t\n]+\.png\ta b 224\t[\w-]{43}$/;
    const lines = (text: string) => text.split('\n').filter(Boolean);
    assert.ok(lines(an.list()).every((one) => line.test(one)), an.list());
    assert.deepEqual(lines(an.list()).map((one) => one.split('\t')[0]), ['10-1.png', '2-1.png', '3-1.png']);
    share(ours);
    git(ours, 'push', '-q', 'origin', 'HEAD:main');
    git(theirs, 'pull', '-q', 'origin', 'main');

    // Neighbours in the list, a picture painted over that the others get, and one more that both export.
    const binh = pageOf(await serve(t, theirs));
    const put = async (name: string, from: string, value: number) => {
      const { changed, kept } = await binh.ok<Written>('PUT', `/api/boards/do-choi/exports/${name}?from=${from}`, png(4, 4, value));
      return kept ? 'kept' : changed ? 'written' : 'same';
    };
    writeFileSync(an.at('3-1.png'), HAND);
    for (const [name, value] of [['10-1.png', 20], ['4-1.png', 30]] as const) await an.put(name, 'c', value);
    for (const name of ['2-1.png', '5-1.png']) assert.equal(await put(name, 'd', 40), 'written');
    share(ours);
    share(theirs);
    git(ours, 'push', '-q', 'origin', 'HEAD:main');
    assert.throws(() => git(theirs, 'pull', '-q', '--no-rebase', '--no-edit', 'origin', 'main'));
    const list = join(theirs, 'asset-board/exports/do-choi/.xuat.txt');
    assert.match(readFileSync(list, 'utf8'), /^<{7} /m, 'both have a new last line');
    await binh.load('do-choi');
    assert.deepEqual(lines(readFileSync(list, 'utf8')).map((one) => one.split('\t')[0]), ['10-1.png', '2-1.png', '3-1.png', '4-1.png', '5-1.png']);
    assert.deepEqual(git(theirs, 'diff', '--check'), '');

    // Bình's board knows what An's wrote, and what An did by hand.
    assert.deepEqual([await put('10-1.png', 'e', 50), await put('3-1.png', 'a%20b%20224', 10), await put('4-1.png', 'e', 50)], ['written', 'kept', 'written']);
    assert.ok(!existsSync(join(theirs, 'asset-board/trash')));
  });

  test('two people exported the same file: what either board wrote is no work of a person', async (t) => {
    const { put, at, holds, trash, list } = await start(t);
    await put('1-1.png', 'a', 10);
    const mine = list();
    await put('1-1.png', 'b', 20);
    const conflict = `<<<<<<< HEAD\n${mine}=======\n${list()}>>>>>>> ban-khac\n\nkhông phải một dòng\n1-1.png\tthiếu\n`;
    for (const [value, from] of [[10, 'c'], [20, 'c']] as const) {
      writeFileSync(at('.xuat.txt'), conflict);
      writeFileSync(at('1-1.png'), png(4, 4, value));
      assert.equal(await put('1-1.png', from, 30), 'written');
      assert.match(list(), /^1-1\.png\tc\t[\w-]{43}\n$/);
    }
    assert.deepEqual([holds('1-1.png'), trash()], [png(4, 4, 30), []]);
  });

  test('the overview is drawn by each machine for itself', async (t) => {
    const { server, put, at, thrown, trash } = await start(t);
    const name = 'tong-quan-do-choi.png';
    await put('1-1.png', 'a', 10);
    for (const value of [10, 20, 30]) assert.equal(await put(name, `anh ${value}`, value), 'written');
    assert.ok(!readFileSync(at('.xuat.txt'), 'utf8').includes(name), 'the list is shared, the overview is not');
    assert.deepEqual(trash(), []);
    writeFileSync(at(name), HAND);
    assert.equal(await put(name, 'anh 40', 40), 'instead');
    assert.deepEqual(thrown(name), [HAND]);
    // After a new start nobody knows any more who made it.
    await server.stop();
    const again = pageOf(await serve(t, server.project));
    const { moved } = await again.ok<Written>('PUT', `/api/boards/do-choi/exports/${name}?from=x`, png(4, 4, 50));
    assert.deepEqual([thrown(name).length, moved], [2, false], 'so nobody is told that it was theirs');
  });

  test('what earlier exports left behind can be listed and thrown away', async (t) => {
    const { page, put, drop, address, at, list, trash } = await start(t);
    const names = () => page.ok<string[]>('GET', '/api/boards/do-choi/exports');
    assert.equal((await page.call('GET', '/api/boards/bep/exports')).status, 404);
    assert.deepEqual(await names(), []);
    for (const name of ['2-1.png', 'Gấu 1.png', '10-1.png']) await put(name, 'a', 10);
    for (const name of ['ghi chú.txt', '.DS_Store']) writeFileSync(at(name), '');
    mkdirSync(at('cu.png'));
    assert.deepEqual(await names(), ['10-1.png', '2-1.png', 'Gấu 1.png']);
    // Not even a list that nobody can read keeps the board closed.
    const lines = list();
    writeFileSync(at('.xuat.txt'), Buffer.alloc(6 * 1024 * 1024, 'x'));
    await page.load('do-choi');
    assert.equal((await page.call('PUT', address('2-1.png'), png())).status, 413);
    writeFileSync(at('.xuat.txt'), lines);
    for (let n = 0; n < 2; n++) await drop('Gấu 1.png');
    assert.equal((await page.call('DELETE', address('ghi chú.txt'))).status, 415);
    assert.deepEqual(await names(), ['10-1.png', '2-1.png']);
    assert.deepEqual([trash().map((name) => name.replace(/^\d{8}-\d{6}-/, '')), list().includes('Gấu')], [['Gấu 1.png'], false]);
    // The list itself is nothing a page can reach.
    for (const [method, path] of [['GET', '/img/exports/do-choi/.xuat.txt'], ['PUT', address('.xuat.txt')], ['DELETE', address('.xuat.txt')]] as const) {
      assert.equal((await page.call(method, path, method === 'PUT' ? png() : undefined)).status, 400, `${method} ${path}`);
    }
  });
});
