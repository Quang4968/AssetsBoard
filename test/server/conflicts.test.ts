/**
 * A file in which Git left the work of two people is read as both of it, and written clean at once: then the person only has to
 * commit. That nobody has to read it for that is tested in mend.test.ts.
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { suite, test, type TestContext } from 'node:test';
import { newBoard, newStyle } from '../../src/core/board.ts';
import { writeJson } from '../../src/core/files.ts';
import { sidesOf } from '../../src/server/json.ts';
import { LOCK } from '../../src/server/lock.ts';
import type { Layout, Request, Shot } from '../../src/shared/types.ts';
import { conflict, item, layout, listen, pageOf, request, serve, sleep, tempFolder, until, variant } from './help.ts';

const AT = 'asset-board/boards/do-choi';
/** What a picture was asked for with: a picture that the words name, a value, and a part that is outlined. */
const about = { from: 'cu', wish: 'nơ đỏ như @[cu2]', named: ['cu2'], fill: { màu: 'đỏ' }, area: 'vung-k3v9.png' };
/** The states of a request with one picture for each of them. */
const asked = (...states: Shot['state'][]): Request => {
  const [shot] = request('R001kqvm', ['gau']).shots;
  return request('R001kqvm', [], { shots: states.map((state, n) => ({ ...shot!, ...(n && about), file: `R001kqvm-s0${n + 1}.png`, state })) });
};
const drawn = (...ids: string[]) => ids.map((id) => variant(id));
const lock = { state: 'picked', slot: 1 } as const;

/** What two people made of the same files, and how they began. */
const base = {
  [`${AT}/do-choi.assetboard`]: { ...newBoard('Đồ chơi', 'mem'), id: 'board' },
  [`${AT}/items/gau.json`]: item('Gấu', { id: 'gau', variants: drawn('cu') }),
  [`${AT}/requests/R001kqvm.json`]: asked('waiting', 'waiting', 'waiting'),
  [`${AT}/layout.json`]: layout({ id: 'board' }, { cu: [0, 0], cu2: [200, 0], cu3: [400, 0] }),
  'asset-board/styles/mem/style.json': newStyle('mem', 'Mềm'),
};
const [board, gau, , places, style] = Object.values(base) as [ReturnType<typeof newBoard>, ReturnType<typeof item>, Request, Layout, ReturnType<typeof newStyle>];
/** Both moved the first picture, each another one as well, and each has places for the pictures that came to him. */
const moved = (more: Layout['places']) => layout(board, { ...places.places, ...more });
const mine = Object.values({
  board: { ...board, name: 'Đồ chơi của An', variants: 2 },
  item: { ...gau, note: 'An ghi', variants: [variant('cu', lock), ...drawn('a1', 'a2'), variant('a3', { state: 'picked', slot: 2 })] },
  request: asked('cancelled', 'done', 'cancelled'), layout: moved({ cu: [5, 5], cu2: [200, 700], a1: [10, 300], a2: [210, 300] }),
  style: { ...style, rules: 'soft', refs: ['a.png'] },
});
const theirs = Object.values({
  board: { ...board, name: 'Đồ chơi của Bình', mode: 'single' as const },
  item: { ...gau, note: 'Bình ghi', wanted: 3, variants: [variant('cu', { state: 'rejected' }), variant('b1', lock), ...drawn('b2')] },
  request: asked('done', 'cancelled', 'waiting'), layout: moved({ cu: [7, 7], cu3: [400, -700], a3: [10, 600], b1: [210, 600] }),
  style: { ...style, rules: 'warm', refs: ['b.png', 'c.png'] },
});
const paths = Object.keys(base);
/** All files the way Git leaves them. */
const left = (t: TestContext, ...how: string[]): string[] =>
  Object.values(base).map((one, n) => conflict(t, writeJson(mine[n]!), writeJson(one), writeJson(theirs[n]!), ...how));

function write(project: string, texts: string[], only = paths): void {
  for (const [n, path] of paths.entries()) {
    if (!only.includes(path)) continue;
    mkdirSync(join(project, path, '..'), { recursive: true });
    writeFileSync(join(project, path), texts[n]!);
  }
}
const read = (project: string) => paths.map((path) => readFileSync(join(project, path), 'utf8'));
const isClean = (project: string) => read(project).every((text) => !/^<{7}/m.test(text));

suite('conflicts', { concurrency: true }, () => {
  test('both sides of a text are whole, however many conflicts are in it', () => {
    const [a, b] = [['1', 'A', '2', 'A', 'A', '3'].join('\n'), ['1', 'B', 'B', '2', '3'].join('\n')];
    const plain = '1\n<<<<<<< HEAD\nA\n=======\nB\nB\n>>>>>>> x y\n2\n<<<<<<< HEAD\nA\nA\n=======\n>>>>>>> x y\n3';
    // A base that is a conflict itself has longer marks.
    const nested = '<<<<<<<<< Temporary merge branch 1\nC\n||||||||| 0a1b2c3\nD\n=========\nE\n>>>>>>>>> Temporary merge branch 2';
    const diff3 = plain.replace('\n=======\nB', `\n||||||| merged common ancestors\n${nested}\n=======\nB`).replace('A\nA\n=======', 'A\nA\n|||||||\n=======');
    for (const text of [plain, diff3]) assert.deepEqual(sidesOf(text), [a, b]);
    assert.deepEqual(sidesOf(plain.replaceAll('\n', '\r\n')), [a, b].map((side) => side.replaceAll('\n', '\r\n')));
    for (const text of ['', '{\n  "note": "<<<<<<< HEAD"\n}', ' <<<<<<< HEAD', '<<<<<<<< HEAD', '=======\n>>>>>>> x']) assert.equal(sidesOf(text), null, text);
    const cut = [
      plain.replace('=======\n', ''), plain.replace('>>>>>>> x y\n', ''), plain.slice(0, -14), `${plain}\n=======`, `${plain}\n<<<<<<< HEAD\n||||||| \n|||||||`,
    ];
    for (const text of cut) assert.deepEqual(sidesOf(text), ['', ''], text);
  });

  test('every kind of file is joined, in whatever style Git writes a conflict', async (t) => {
    for (const how of [[], ['--diff3'], ['--zdiff3'], ['CRLF']]) {
      const crlf = how[0] === 'CRLF';
      const texts = left(t, ...(crlf ? [] : how)).map((text) => (crlf ? text.replaceAll('\n', '\r\n') : text));
      const project = tempFolder(t);
      write(project, texts);
      const page = pageOf(await serve(t, project));
      const { board: joined, items: [row], requests: [made], layout: lying, problems, unreadable } = await page.load('do-choi');
      assert.deepEqual([problems, unreadable], [[], []], how[0]);
      assert.deepEqual([joined.name, joined.variants, joined.mode], ['Đồ chơi của An', 2, 'single']);
      // No picture is lost, and each lock has a number of its own.
      assert.deepEqual(row!.variants.map(({ id, state, slot }) => `${id} ${state} ${slot}`).sort(),
        ['a1 new null', 'a2 new null', 'a3 picked 2', 'b1 picked 3', 'b2 new null', 'cu picked 1']);
      assert.deepEqual([row!.note, row!.wanted], ['An ghi', 3]);
      assert.deepEqual(made!.shots, asked('done', 'done', 'cancelled').shots);
      assert.deepEqual(lying, moved({ cu: [5, 5], cu2: [200, 700], cu3: [400, -700], a1: [10, 300], a2: [210, 300], a3: [10, 600], b1: [210, 600] }));
      const { styles, boards } = await page.project();
      assert.deepEqual([styles[0]!.rules, styles[0]!.refs, boards[0]!.name], ['soft', ['a.png', 'b.png', 'c.png'], 'Đồ chơi của An']);
      assert.deepEqual(read(project), [joined, row, made, lying, styles[0]].map((value) => writeJson(value!)), 'the files say the same');
      // What the page got is what the file holds, so it can go on at once.
      await page.ok('PUT', '/api/boards/do-choi/items', [{ ...row!, note: 'sửa tiếp' }]);
      await page.ok('PUT', '/api/boards/do-choi/layout', { ...lying, places: { ...lying.places, cu: [1, 1] } });
    }
  });

  test('two different things in one file are not joined', async (t) => {
    const project = tempFolder(t);
    const texts = Object.values(base).map((one) => writeJson(one));
    texts[1] = conflict(t, writeJson(item('Gấu', { id: 'gau' })), writeJson(item('Thỏ', { id: 'tho' })), writeJson(item('Xe', { id: 'xe' })));
    write(project, texts);
    const { problems, unreadable } = await pageOf(await serve(t, project)).load('do-choi');
    assert.match(problems.join('\n'), /^Món .* chưa mở được .*xung đột Git/);
    assert.deepEqual([unreadable, read(project)], [['gau'], texts]);
  });

  test('a newer Asset Board on one side is said, and nothing is written', async (t) => {
    const project = tempFolder(t);
    const newer = writeJson(theirs[1]!).replace('"format": 1', '"format": 2');
    const texts = Object.values(base).map((one) => writeJson(one));
    texts[1] = conflict(t, writeJson(mine[1]!), texts[1]!.replace('"format": 1', '"format": 0'), newer);
    write(project, texts);
    const { problems, unreadable } = await pageOf(await serve(t, project)).load('do-choi');
    assert.match(problems.join('\n'), /^Món “Gấu” chưa mở được .*Cập nhật Asset Board/);
    assert.deepEqual([unreadable, read(project)], [['gau'], texts]);
  });

  test('what Git left while no server ran is joined at the start', async (t) => {
    const project = tempFolder(t);
    write(project, left(t));
    const said: string[] = [];
    const server = await serve(t, project, { log: (line) => said.push(line) });
    await until(() => isClean(project), 2000);
    assert.ok(existsSync(join(project, 'asset-board', LOCK)), 'whoever writes has the lock');
    await server.stop();
    assert.deepEqual(said.filter((line) => line.startsWith('joined')).sort(), paths.map((path) => `joined both versions of ${path.slice(12)}`).sort());
    assert.ok(!existsSync(join(project, 'asset-board', LOCK)) && existsSync(join(project, 'asset-board/.gitignore')));
  });

  test('a window that may only look shows both and leaves the writing to the other one', async (t) => {
    const project = tempFolder(t);
    write(project, Object.values(base).map((one) => writeJson(one)));
    mkdirSync(join(project, 'asset-board/boards'), { recursive: true });
    // Somebody on another machine has the lock and does not mend anything.
    writeFileSync(join(project, 'asset-board', LOCK), JSON.stringify({ pid: 1, host: 'may-ban-an', time: new Date().toISOString() }));
    const page = pageOf(await serve(t, project));
    const texts = left(t);
    write(project, texts);
    const { items: [row], problems } = await page.load('do-choi');
    assert.deepEqual([row!.variants.length, problems, read(project)], [6, [], texts]);
    assert.equal((await page.call('PUT', '/api/boards/do-choi/items', [row])).status, 423);
    // As soon as it may write, what it has read is as good as the file.
    writeFileSync(join(project, 'asset-board', LOCK), JSON.stringify({ pid: 1, host: 'may-ban-an', time: '2026-01-01T00:00:00.000Z' }));
    await page.ok('PUT', '/api/boards/do-choi/items', [{ ...row!, note: 'cả hai' }]);
    assert.equal(readFileSync(join(project, paths[1]!), 'utf8'), writeJson({ ...row!, note: 'cả hai' }));
  });

  test('every page hears of it, also when one of them read the files first', async (t) => {
    const project = tempFolder(t);
    write(project, Object.values(base).map((one) => writeJson(one)));
    const server = await serve(t, project);
    const [one, two] = [pageOf(server, 'one'), pageOf(server, 'two')];
    const [full] = [await one.load('do-choi'), await two.load('do-choi')];
    const lines = [await listen(t, server, 'one'), await listen(t, server, 'two')];
    await sleep(700);
    const before = lines.map(({ all }) => all.length);
    write(project, left(t), [paths[1]!]);
    assert.equal((await one.load('do-choi')).items[0]!.variants.length, 6);
    await until(() => lines.every(({ all }, n) => all.slice(before[n]).some((event) => event.type === 'changed' && event.slug === 'do-choi')));
    // Whoever still has the old one is refused, reads again and then may write.
    const [row] = full.items;
    const save = (note: string) => two.call('PUT', '/api/boards/do-choi/items', [{ ...row!, note }]);
    assert.equal((await save('cũ')).status, 412);
    await two.load('do-choi');
    assert.equal((await save('mới')).status, 200);
  });
});
