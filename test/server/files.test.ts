/** How single files are treated: broken ones, deleted ones, and those somebody reads meanwhile. */
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { suite, test } from 'node:test';
import { newStyle } from '../../src/core/board.ts';
import { writeJson } from '../../src/core/files.ts';
import { LOCK } from '../../src/server/lock.ts';
import { patiently } from '../../src/server/tasks.ts';
import type { Item } from '../../src/shared/types.ts';
import { item, layout, NO_LINKS, pageOf, png, request, serve, sleep, tempFolder, torn, tree } from './help.ts';

suite('files', { concurrency: true }, () => {
  test('a file that cannot be read is reported, and never replaced or deleted', async (t) => {
    const { project, ...server } = await serve(t);
    const page = pageOf(server);
    await page.create('Đồ chơi');
    const [gau, vo, xe] = [item('Gấu', { id: 'gau' }), item('Vỡ', { id: 'vo' }), item('Xe', { id: 'xe' })];
    await page.ok('PUT', '/api/boards/do-choi/items', [gau, vo, xe]);
    const home = join(project, 'asset-board/boards/do-choi');
    const broken = {
      'items/vo.json': torn('Bình gốm'),
      'items/moi.json': writeJson(item('Mới', { id: 'moi' })).replace('"format": 1', '"format": 99'),
      'items/gau copy.json': writeJson(gau),
      'requests/R002kqvm.json': '{"format": 1, "id": ',
    };
    mkdirSync(join(home, 'requests'));
    for (const [path, text] of Object.entries(broken)) writeFileSync(join(home, path), text);

    const full = await page.load('do-choi');
    assert.deepEqual([full.items.map(({ id }) => id), full.requests, full.problems.length], [['gau', 'xe'], [], 4]);
    assert.deepEqual(full.unreadable, ['gau copy', 'moi', 'vo']);
    const problems = full.problems.join('\n');
    assert.match(problems, /Món “Bình gốm” chưa mở được \(asset-board\/boards\/do-choi\/items\/vo\.json\)\. File đang có xung đột Git/);
    assert.match(problems, /Món “Mới” .*moi\.json.*bản mới hơn/);
    assert.match(problems, /Yêu cầu “R002” .*R002kqvm\.json.*hỏng/);
    assert.match(problems, /gau copy\.json không được dùng vì tên của nó phải là gau\.json/);

    // What can be saved is saved, what would be lost is not touched, and the page is told.
    const refused = await page.call('PUT', '/api/boards/do-choi/items', [{ ...vo, name: 'Đè lên' }, { ...xe, name: 'Xe mới' }, item('Đè lên', { id: 'moi' })]);
    assert.equal(refused.status, 409);
    assert.match(refused.json.error, /giữ nguyên/);
    assert.equal((await page.load('do-choi')).items[1]!.name, 'Xe mới');
    for (const id of ['vo', 'moi']) assert.equal((await page.call('DELETE', '/api/boards/do-choi/items', [id])).status, 409);
    assert.equal((await page.call('PUT', '/api/boards/do-choi/requests/R002kqvm', { request: request('R002kqvm', ['xe']), text: 'mới' })).status, 409);
    for (const [path, text] of Object.entries(broken)) assert.equal(readFileSync(join(home, path), 'utf8'), text, path);
    assert.ok(!existsSync(join(home, 'requests/R002kqvm.md')));
  });

  test('a layout that cannot be read is a sentence for the person, the board opens without it, and nothing is written over it', async (t) => {
    const { project, ...server } = await serve(t);
    const page = pageOf(server);
    const { board } = await page.create('Đồ chơi');
    const gau = item('Gấu', { id: 'gau' });
    await page.ok('PUT', '/api/boards/do-choi/items', [gau]);
    await page.ok('PUT', '/api/boards/do-choi/layout', layout(board, { v1: [1, 2] }));
    const file = join(project, 'asset-board/boards/do-choi/layout.json');
    const whole = readFileSync(file, 'utf8');
    const broken: [text: string, why: RegExp][] = [
      [whole.slice(0, -20), /File bị hỏng/], [whole.replace('"format": 1', '"format": 2'), /bản mới hơn/],
      [torn('Đồ chơi'), /xung đột Git/], ['', /File bị hỏng/],
    ];
    for (const [text, why] of broken) {
      writeFileSync(file, text);
      const full = await page.load('do-choi');
      assert.deepEqual([full.layout, full.items, full.unreadable, full.problems.length], [layout(board, {}), [gau], [board.id], 1]);
      assert.match(full.problems[0]!, /^Chỗ đặt ảnh .*chưa mở được \(asset-board\/boards\/do-choi\/layout\.json\)/);
      assert.match(full.problems[0]!, why);
      const refused = await page.call('PUT', '/api/boards/do-choi/layout', layout(board, { v1: [5, 5] }));
      assert.equal(refused.status, 409);
      assert.match(refused.json.error, /giữ nguyên/);
      assert.equal(readFileSync(file, 'utf8'), text);
    }
    // Mended by hand it is there again.
    writeFileSync(file, whole);
    const { layout: { places }, unreadable, problems } = await page.load('do-choi');
    assert.deepEqual([places, unreadable, problems], [{ v1: [1, 2] }, [], []]);
    await page.ok('PUT', '/api/boards/do-choi/layout', layout(board, { v1: [5, 5] }));
  });

  test('a board or a style that cannot be read does not close the project', async (t) => {
    const { project, ...server } = await serve(t);
    const page = pageOf(server);
    await page.ok('PUT', '/api/styles/mem', newStyle('mem', 'Mềm'));
    const { board } = await page.create('Đồ chơi', 'mem');
    const style = join(project, 'asset-board/styles/mem/style.json');
    writeFileSync(style, torn('Mềm'));
    assert.match((await page.load('do-choi')).problems.join('\n'), /Bộ phong cách “Mềm” chưa mở được/);
    assert.equal((await page.call('PUT', '/api/styles/mem', newStyle('mem', 'Đè'))).status, 409);

    const file = join(project, 'asset-board/boards/do-choi/do-choi.assetboard');
    writeFileSync(file, torn('Đồ chơi'));
    const { boards, styles } = await page.project();
    assert.deepEqual([boards.map(({ slug, name }) => [slug, name]), styles], [[['do-choi', 'do-choi']], []]);
    const closed = await page.call('GET', '/api/boards/do-choi');
    assert.equal(closed.status, 409);
    assert.match(closed.json.error, /Board “Đồ chơi” chưa mở được .*xung đột Git/);
    assert.equal((await page.call('PUT', '/api/boards/do-choi', board)).status, 409);
    assert.deepEqual([readFileSync(file, 'utf8'), readFileSync(style, 'utf8')], [torn('Đồ chơi'), torn('Mềm')]);

    // Nor does one that is something else altogether.
    rmSync(file);
    mkdirSync(join(project, 'asset-board/boards/bep'));
    await page.create('Vườn');
    if (!NO_LINKS) symlinkSync(join(project, 'elsewhere'), join(project, 'asset-board/boards/bep/bep.assetboard'));
    assert.deepEqual((await page.project()).boards.map(({ slug }) => slug), ['vuon']);
  });

  test('a newer format is refused in what a page sends, too', async (t) => {
    const page = pageOf(await serve(t));
    const { board } = await page.create('Đồ chơi');
    const sent: Record<string, unknown> = {
      'boards/do-choi': { ...board, format: 2 },
      'boards/do-choi/items': [item('Gấu', { format: 2 })],
      'boards/do-choi/requests/R001': { request: request('R001', ['a'], { format: 5 }), text: '' },
      'boards/do-choi/layout': { ...layout(board, {}), format: 2 },
      'styles/mem': { ...newStyle('mem', 'Mềm'), format: 2 },
    };
    for (const [path, body] of Object.entries(sent)) {
      const answer = await page.call('PUT', `/api/${path}`, body);
      assert.equal(answer.status, 409, path);
      assert.match(answer.json.error, /bản mới hơn/);
    }
    const full = await page.load('do-choi');
    assert.deepEqual([full.board, full.items, full.requests, full.layout.places], [board, [], [], {}]);
  });

  test('what is deleted lies in the trash', async (t) => {
    const { project, ...server } = await serve(t);
    const page = pageOf(server);
    const trash = join(project, 'asset-board/trash');
    const names = () => readdirSync(trash).map((name) => name.replace(/^\d{8}-\d{6}-/, '')).sort();
    for (let n = 0; n < 2; n++) {
      await page.create('Đồ chơi');
      await page.ok('PUT', '/api/boards/do-choi/items', [item('Gấu', { id: 'gau' }), item('Xe', { id: 'xe' })]);
      await page.ok('DELETE', '/api/boards/do-choi/items', ['gau', 'khong-co']);
      await page.ok('DELETE', '/api/boards/do-choi');
      await page.ok('DELETE', '/api/boards/do-choi');
    }
    assert.equal(names().filter((name) => /^(\d-)?do-choi$/.test(name)).length, 2, 'the second one does not replace the first');
    assert.equal(names().filter((name) => /^(\d-)?gau\.json$/.test(name)).length, 2);
    assert.deepEqual(tree(join(trash, readdirSync(trash).find((name) => name.endsWith('do-choi'))!)), ['do-choi.assetboard', 'items/xe.json']);
    assert.deepEqual((await page.project()).boards, []);
    assert.equal((await page.call('GET', '/api/boards/do-choi')).status, 404);
  });

  test('what is sent for one thing never lands in the file of another', async (t) => {
    const page = pageOf(await serve(t));
    const [one, two] = [await page.create('Một'), await page.create('Hai')];
    const first = { request: request('R001', ['a']), text: '' };
    await page.ok('PUT', '/api/boards/mot/requests/R001', first);
    for (const [path, body, status] of [
      ['boards/mot', two.board, 404], ['boards/ba', one.board, 404], ['boards/ba/items', [], 404], ['boards/ba/images/a.png', png(), 404],
      ['boards/mot/requests/R002', first, 400], ['boards/mot/requests/R001', { request: first.request }, 400],
      ['boards/mot/items', [item('Xấu', { id: '../ngoai' })], 400], ['styles/mem', newStyle('khac', 'Khác'), 400],
    ] as const) assert.equal((await page.call('PUT', `/api/${path}`, body)).status, status, path);
    // A reference picture stays where it is: a request that is being drawn may still name it.
    await page.ok('PUT', '/api/styles/mem/refs/coc.png', png());
    assert.equal((await page.call('DELETE', '/api/styles/mem/refs/coc.png')).status, 405);
    assert.equal((await page.call('PATCH', '/api/boards/mot')).status, 405);
    assert.equal((await page.call('GET', '/api/khong-co')).status, 404);
    assert.deepEqual((await page.load('mot')).requests[0]!.shots[0]!.items, ['a']);
  });

  test('whoever reads during a write gets a whole file, and no draft stays behind', async (t) => {
    const { project, ...server } = await serve(t);
    const page = pageOf(server);
    await page.create('Đồ chơi');
    const file = join(project, 'asset-board/boards/do-choi/items/gau.json');
    const notes = [1, 2, 3].map((n) => String(n).repeat(200_000));
    let going = true;
    const writes = (async () => {
      for (let n = 0; n < 60; n++) await page.ok('PUT', '/api/boards/do-choi/items', [item('Gấu', { id: 'gau', note: notes[n % 3]! })]);
      going = false;
    })();
    let reads = 0;
    while (going) {
      if (existsSync(file)) { assert.ok(notes.includes((JSON.parse(readFileSync(file, 'utf8')) as Item).note)); reads++; }
      await new Promise((done) => { setImmediate(done); });
    }
    await writes;
    assert.ok(reads > 20, `${reads} reads`);
    assert.deepEqual(tree(project).filter((path) => path.endsWith('.tmp')), [`asset-board/${LOCK}`]);
  });

  test('a file that is held for a moment is tried again on Windows only', async () => {
    /** Fails so many times, then returns how often it was called. */
    const held = (times: number, code = 'EPERM') => {
      let calls = 0;
      return async () => { if (++calls <= times) throw Object.assign(new Error(code), { code }); return calls; };
    };
    for (const code of ['EPERM', 'EBUSY', 'EACCES']) assert.equal(await patiently(held(2, code), 1000, true), 3);
    await assert.rejects(patiently(held(1), 1000, false), { code: 'EPERM' });
    await assert.rejects(patiently(held(1, 'ENOSPC'), 1000, true), { code: 'ENOSPC' });
    // It gives up after about a second. On a busy machine that can take longer.
    const start = performance.now();
    await assert.rejects(patiently(held(Infinity), 1000, true), { code: 'EPERM' });
    assert.ok(performance.now() - start > 900 && performance.now() - start < 5000);
  });

  test('trouble with the disk is told in a sentence', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async (t) => {
    const project = join(tempFolder(t), 'game');
    mkdirSync(project);
    const page = pageOf(await serve(t, project));
    const make = async (): Promise<[number, string]> => {
      const { status, json } = await page.call('POST', '/api/boards', { name: 'Đồ chơi' });
      return [status, json.error];
    };
    chmodSync(project, 0o555);
    const [closed, why] = await make();
    chmodSync(project, 0o755);
    assert.equal(closed, 500);
    assert.match(why, /máy không cho quyền/);

    writeFileSync(join(project, 'asset-board'), 'một file');
    const [blocked, reason] = await make();
    assert.equal(blocked, 409);
    assert.match(reason, /file tên asset-board/);
    rmSync(join(project, 'asset-board'));
    assert.equal((await make())[0], 200);

    const file = join(project, 'asset-board/boards/do-choi/do-choi.assetboard');
    chmodSync(file, 0);
    assert.deepEqual((await page.project()).boards.map(({ name }) => name), ['do-choi'], 'one that is closed to us stays in the list');
    assert.match((await page.call('GET', '/api/boards/do-choi')).json.error, /máy không cho quyền/);
    chmodSync(file, 0o644);
    chmodSync(join(file, '..'), 0);
    assert.deepEqual((await page.project()).boards, [{ slug: 'do-choi', name: 'do-choi', items: 0 }], 'and so does a whole folder');
    chmodSync(join(file, '..'), 0o755);

    rmSync(project, { recursive: true });
    await sleep(20);
    const [lost, sentence] = await make();
    assert.equal(lost, 500);
    assert.match(sentence, /mở lại project/);
  });
});
