/** From an untouched project to an export, and what lies on the disk afterwards. */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { suite, test, type TestContext } from 'node:test';
import { answer } from '../../dev/fake-agent.mjs';
import { newStyle } from '../../src/core/board.ts';
import { writeJson } from '../../src/core/files.ts';
import { between } from '../../src/core/rank.ts';
import { LOCK } from '../../src/server/lock.ts';
import type { Item, Variant } from '../../src/shared/types.ts';
import { git, item, layout, listen, pageOf, png, request, serve, tempFolder, tree, variant } from './help.ts';

/** Two people who share a project through Git, each with a clone. */
function team(t: TestContext) {
  const at = tempFolder(t);
  git(at, 'init', '-q', '--bare', '-b', 'main', 'chung.git');
  const [ours, theirs] = ['an', 'binh'].map((who) => { git(at, 'clone', '-q', 'chung.git', who); return join(at, who); }) as [string, string];
  return {
    ours, theirs,
    share: (folder: string) => { git(folder, 'add', 'asset-board'); git(folder, 'commit', '-q', '-m', 'board'); },
    push: (folder: string) => git(folder, 'push', '-q', 'origin', 'HEAD:main'),
    pull: (folder: string) => git(folder, 'pull', '-q', '--no-rebase', '--no-edit', 'origin', 'main'),
  };
}
const lock = { state: 'picked', slot: 1 } as const;

suite('a round', { concurrency: true }, () => {
  test('opening a project leaves it as it was', async (t) => {
    const project = tempFolder(t);
    writeFileSync(join(project, 'game.txt'), 'của game');
    const server = await serve(t, project);
    const page = pageOf(server);
    const { root, name, boards, styles, writer } = await page.project();
    assert.deepEqual([root, name], [project.replaceAll('\\', '/'), basename(project)]);
    assert.deepEqual([boards, styles, writer], [[], [], true]);
    await (await listen(t, server)).next('hello');
    for (const path of ['/api/boards/do-choi', '/api/boards/do-choi/inbox', '/img/boards/do-choi/images/a.png']) {
      assert.equal((await page.call('GET', path)).status, 404);
    }
    // Nor does a change that is refused.
    assert.equal((await page.call('POST', '/api/boards', { name: ' ' })).status, 400);
    await server.stop();
    assert.deepEqual(tree(project), ['game.txt']);
  });

  test('a whole round leaves the files where the brief says', async (t) => {
    const { project, ...server } = await serve(t);
    const page = pageOf(server);
    const board = '/api/boards/do-choi';
    await page.ok('PUT', '/api/styles/mem', { ...newStyle('mem', 'Mềm, bo tròn'), refs: ['coc.png'] });
    await page.ok('PUT', '/api/styles/mem/refs/coc.png', png());
    const made = await page.create('Đồ chơi', 'mem');
    assert.deepEqual([made.slug, made.board.name, made.board.styleId, made.items], ['do-choi', 'Đồ chơi', 'mem', []]);

    const [gau, xe] = [item('Gấu bông', { id: 'gau', code: '61', rank: 'n1' }), item('Xe gỗ', { id: 'xe', rank: 'n0' })];
    await page.ok('PUT', `${board}/items`, [gau, xe]);
    const asked = request('R001', ['xe', 'gau']);
    await page.ok('PUT', `${board}/requests/R001`, { request: asked, text: '# Yêu cầu R001\n' });
    assert.ok(existsSync(join(project, 'asset-board/boards/do-choi/inbox')), 'the agent finds the folder it is to write in');

    const events = await listen(t, server);
    assert.deepEqual(await answer(project, { slug: 'do-choi' }), ['R001-s01.png']);
    const { file } = await events.next('inbox');
    const picture = await fetch(`${server.origin}${board}/inbox/${file.file}`, { headers: { authorization: `Bearer ${server.token}` } });
    assert.equal(picture.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await picture.arrayBuffer()), readFileSync(join(project, 'asset-board/boards/do-choi/inbox/R001-s01.png')));

    const cut = variant('R001-s01-1', { state: 'picked', slot: 1 });
    for (const folder of ['images', 'thumbs']) await page.ok('PUT', `${board}/${folder}/R001-s01-1.png`, png());
    await page.ok('PUT', `${board}/items`, [{ ...gau, variants: [cut] }]);
    await page.ok('PUT', `${board}/requests/R001`, { request: { ...asked, shots: [{ ...asked.shots[0]!, state: 'done' }] }, text: '' });
    await page.ok('PUT', `${board}/layout`, layout(made.board, { 'R001-s01-1': [240, -80] }));
    await page.ok('DELETE', `${board}/inbox/R001-s01.png`);
    assert.deepEqual(await page.ok('PUT', `${board}/exports/61-1.png`, png()), { changed: true, kept: false, moved: false, path: 'asset-board/exports/do-choi/61-1.png' });

    const { readKey, boards, styles } = await page.project();
    assert.deepEqual(boards.map(({ slug, name, items }) => [slug, name, items]), [['do-choi', 'Đồ chơi', 2]]);
    assert.deepEqual(styles.map(({ id, refs }) => [id, refs]), [['mem', ['coc.png']]]);
    const pictures = ['images/R001-s01-1.png', 'thumbs/R001-s01-1.png'].map((path) => `boards/do-choi/${path}`);
    for (const path of [...pictures, 'styles/mem/refs/coc.png', 'exports/do-choi/61-1.png']) {
      const address = `${server.origin}/img/${path}?k=${readKey}`;
      const shown = await fetch(address);
      assert.deepEqual([shown.status, shown.headers.get('content-type')], [200, 'image/png']);
      // The browser asks again and may keep what it has.
      assert.equal((await fetch(address, { headers: { 'if-none-match': shown.headers.get('etag')! } })).status, 304);
    }
    const full = await page.load('do-choi');
    assert.deepEqual([full.board, full.items.map(({ id }) => id)], [made.board, ['xe', 'gau']]);
    assert.deepEqual([full.problems, full.unreadable, full.elsewhere], [[], [], []]);
    assert.deepEqual([full.items[1]!.variants, full.requests[0]!.shots[0]!.state], [[cut], 'done']);
    assert.deepEqual(full.layout, layout(made.board, { 'R001-s01-1': [240, -80] }));

    await server.stop();
    const files = tree(project);
    assert.match(files.find((path) => path.includes('/trash/'))!, /^asset-board\/trash\/\d{8}-\d{6}-R001-s01\.png$/);
    assert.deepEqual(files.filter((path) => !path.includes('/trash/')), [
      'asset-board/.gitignore',
      'asset-board/boards/do-choi/do-choi.assetboard',
      'asset-board/boards/do-choi/images/R001-s01-1.png',
      'asset-board/boards/do-choi/inbox/',
      'asset-board/boards/do-choi/items/gau.json',
      'asset-board/boards/do-choi/items/xe.json',
      'asset-board/boards/do-choi/layout.json',
      'asset-board/boards/do-choi/requests/R001.json',
      'asset-board/boards/do-choi/requests/R001.md',
      'asset-board/boards/do-choi/thumbs/R001-s01-1.png',
      'asset-board/exports/do-choi/.xuat.txt',
      'asset-board/exports/do-choi/61-1.png',
      'asset-board/styles/mem/refs/coc.png',
      'asset-board/styles/mem/style.json',
    ]);
    const text = (path: string) => readFileSync(join(project, 'asset-board', path), 'utf8');
    assert.equal(text('.gitignore'), '/.lock\n/trash/\n/boards/*/inbox/\n/boards/*/requests/*.md\n/boards/*/images/vung-*.png\n/exports/*/tong-quan-*.png\n/png/\n*.tmp\n');
    assert.equal(text('boards/do-choi/items/xe.json'), writeJson(xe));
  });

  test('why a picture did not come goes into the request and so into Git: nothing in it says whose machine this is', async (t) => {
    const { project, ...server } = await serve(t);
    const page = pageOf(server);
    await page.create('Đồ chơi');
    const inbox = join(project, 'asset-board/boards/do-choi/inbox');
    mkdirSync(inbox, { recursive: true });
    /** What the page hears of the words that an agent, or ChatGPT, has left there. */
    const heard = async (words: string) => {
      writeFileSync(join(inbox, 'R001-s01.error.txt'), words);
      return (await page.call('GET', '/api/boards/do-choi/inbox/R001-s01.error.txt')).text;
    };
    assert.equal(await heard("ENOENT: no such file, open '/Users/lan/Khách ABC/mẫu 1.png' (lan@example.com)"), "ENOENT: no such file, open '…/mẫu 1.png' ((e-mail))");
    for (const place of ['[/Users/lan/a.png]', 'path=/Users/lan/a.png', 'file:///Users/lan/a.png', '“C:\\Users\\lan\\a.png”', '{C:/Users/lan/a.png}', '\\\\nas\\lan\\a.png']) assert.doesNotMatch(await heard(`unable to read ${place}`), /lan/, place);
    assert.equal(await heard('Hết lượt tạo ảnh (trái/phải), thử lại sau 13:00'), 'Hết lượt tạo ảnh (trái/phải), thử lại sau 13:00');
  });

  test('Git sees only what belongs to everyone', async (t) => {
    const { project, ...server } = await serve(t);
    const page = pageOf(server);
    git(project, 'init', '-q');
    const { board } = await page.create('Đồ chơi');
    await page.ok('PUT', '/api/boards/do-choi/items', [item('Gấu', { id: 'gau' }), item('Xe', { id: 'xe' })]);
    await page.ok('PUT', '/api/boards/do-choi/requests/R001', { request: request('R001', ['gau']), text: 'đường dẫn của một máy' });
    await page.ok('PUT', '/api/boards/do-choi/layout', layout(board, { v1: [0, 0] }));
    for (const name of ['1-1.png', 'tong-quan-do-choi.png']) await page.ok('PUT', `/api/boards/do-choi/exports/${name}`, png());
    await answer(project);
    await page.ok('DELETE', '/api/boards/do-choi/items', ['xe']);
    assert.ok(existsSync(join(project, 'asset-board', LOCK)));
    assert.deepEqual(git(project, 'status', '--porcelain', '-uall').trim().split('\n').map((line) => line.slice(3)).sort(), [
      'asset-board/.gitignore',
      'asset-board/boards/do-choi/do-choi.assetboard',
      'asset-board/boards/do-choi/items/gau.json',
      'asset-board/boards/do-choi/layout.json',
      'asset-board/boards/do-choi/requests/R001.json',
      'asset-board/exports/do-choi/.xuat.txt',
      'asset-board/exports/do-choi/1-1.png',
    ]);
  });

  test('two people work on one board, and Git joins it by itself', async (t) => {
    const { ours, theirs, share, push, pull } = team(t);
    const board = '/api/boards/do-choi';

    const an = pageOf(await serve(t, ours));
    const { board: made } = await an.create('Đồ chơi');
    const pictures = (n: number) => ['a', 'b', 'c'].map((one) => variant(`m${n}${one}`));
    const rows = [0, 1, 2, 3, 4].map((n) => item(`Món ${n}`, { id: `m${n}`, rank: `n${n}`, variants: pictures(n) }));
    /** The row with another state for one of its pictures. */
    const marked = (n: number, picture: number, more: Partial<Variant>): Item =>
      ({ ...rows[n]!, variants: rows[n]!.variants.map((one, i) => (i === picture ? { ...one, ...more } : one)) });
    await an.ok('PUT', `${board}/items`, rows);
    const places = Object.fromEntries(rows.flatMap(({ variants }, n) => variants.map(({ id }, k): [string, [number, number]] => [id, [k * 200, n * 200]])));
    await an.ok('PUT', `${board}/layout`, layout(made, places));
    share(ours);
    push(ours);
    pull(theirs);
    const binh = pageOf(await serve(t, theirs));
    await binh.load('do-choi');

    // Both lock a picture of the first row, both add a row and ask for pictures. An also moves a row, Bình changes the board.
    const moved = { ...rows[4]!, rank: between(null, rows[0]!.rank) };
    await an.ok('PUT', `${board}/items`, [marked(0, 0, lock), marked(1, 0, lock), { ...rows[2]!, size: 224 }, moved, item('An', { id: 'a1', rank: 'n5' })]);
    await an.ok('PUT', `${board}/requests/R001aaaa`, { request: request('R001aaaa', ['m3']), text: 'của An' });
    const others = [marked(0, 2, lock), marked(2, 2, { state: 'rejected' }), marked(3, 0, lock), item('Bình', { id: 'b1', rank: 'n5' })];
    await binh.ok('PUT', `${board}/items`, others);
    await binh.ok('PUT', `${board}/requests/R001zzzz`, { request: request('R001zzzz', ['m4']), text: 'của Bình' });
    await binh.ok('PUT', board, { ...made, variants: 5, export: { ...made.export, square: true } });
    // Neighbours in the file, too.
    await an.ok('PUT', `${board}/layout`, layout(made, { ...places, m0a: [-900, 0], m4c: [-900, 300] }));
    await binh.ok('PUT', `${board}/layout`, layout(made, { ...places, m0b: [900, 0], m2a: [900, 300] }));
    for (const folder of [ours, theirs]) share(folder);
    push(ours);
    pull(theirs);

    const { items, requests, elsewhere, problems, board: now, layout: lying } = await binh.load('do-choi');
    assert.deepEqual(lying.places, { ...places, m0a: [-900, 0], m4c: [-900, 300], m0b: [900, 0], m2a: [900, 300] });
    assert.deepEqual([problems, items.map(({ id }) => id)], [[], ['m4', 'm0', 'm1', 'm2', 'm3', 'a1', 'b1']]);
    const slots = (n: number) => items.find(({ id }) => id === `m${n}`)!.variants.map(({ slot }) => slot);
    assert.deepEqual([0, 1, 3].map(slots), [[1, null, 2], [1, null, null], [1, null, null]], 'each locked picture has a number of its own');
    assert.deepEqual([items[3]!.size, items[3]!.variants[2]!.state, now.variants, now.export.square], [224, 'rejected', 5, true]);
    assert.deepEqual([requests.map(({ id }) => id), elsewhere], [['R001aaaa', 'R001zzzz'], ['R001aaaa']]);
  });

  test('both had the same rows drawn: Git gives up, everything of both is there, and only the commit is left to do', async (t) => {
    const { ours, theirs, share, push, pull } = team(t);
    const board = '/api/boards/do-choi';
    const an = pageOf(await serve(t, ours));
    const { board: made } = await an.create('Đồ chơi');
    const rows = ['gau', 'xe', 'vit'].map((id, n) => item(id, { id, rank: `n${n}` }));
    const waiting = request('R001binh', ['gau', 'xe', 'vit']);
    await an.ok('PUT', `${board}/items`, rows);
    await an.ok('PUT', `${board}/requests/R001binh`, { request: waiting, text: '' });
    share(ours);
    push(ours);
    pull(theirs);

    // Each has pictures of his own for every row and locks one of them. An gives up on a request whose picture has come to Bình.
    const binh = pageOf(await serve(t, theirs));
    const state = (state: 'cancelled' | 'done') => ({ request: { ...waiting, shots: waiting.shots.map((shot) => ({ ...shot, state })) }, text: '' });
    for (const [page, who, outcome] of [[an, 'an', 'cancelled'], [binh, 'binh', 'done']] as const) {
      await page.load('do-choi');
      const taken = (id: string) => [variant(`${id}-${who}-1`, lock), variant(`${id}-${who}-2`)];
      await page.ok('PUT', `${board}/items`, rows.map((row) => ({ ...row, variants: taken(row.id) })));
      await page.ok('PUT', `${board}/requests/R001binh`, state(outcome));
      // Neither had a file of the layout before.
      const down = who === 'an' ? 200 : -200;
      const places = Object.fromEntries(rows.flatMap(({ id }, n) => taken(id).map((one, k): [string, [number, number]] => [one.id, [k * 200, n * down]])));
      await page.ok('PUT', `${board}/layout`, layout(made, places));
    }
    for (const folder of [ours, theirs]) share(folder);
    push(ours);
    assert.throws(() => pull(theirs), 'Git leaves it to the person');
    const open = () => git(theirs, 'diff', '--name-only', '--diff-filter=U').trim().split('\n').map((path) => path.slice('asset-board/boards/do-choi/'.length));
    assert.deepEqual(open(), ['items/gau.json', 'items/vit.json', 'items/xe.json', 'layout.json', 'requests/R001binh.json']);
    const files = () => open().filter((path) => readFileSync(join(theirs, 'asset-board/boards/do-choi', path), 'utf8').includes('<<<<<<< '));
    assert.equal(files().length, 5);
    const seen = await binh.load('do-choi');
    assert.deepEqual(files(), []);
    assert.deepEqual([seen.problems, seen.unreadable, seen.items.map(({ id }) => id)], [[], [], ['gau', 'xe', 'vit']]);
    for (const { id, variants } of seen.items) {
      assert.deepEqual(variants.map((one) => one.id).sort(), [`${id}-an-1`, `${id}-an-2`, `${id}-binh-1`, `${id}-binh-2`]);
      assert.deepEqual(variants.flatMap(({ slot }) => slot ?? []).sort(), [1, 2], 'both locks, each with a number of its own');
    }
    assert.equal(seen.requests[0]!.shots[0]!.state, 'done', 'a picture that came is there');
    assert.deepEqual(Object.keys(seen.layout.places).sort(), seen.items.flatMap(({ variants }) => variants.map(({ id }) => id)).sort());
    assert.deepEqual([seen.layout.places['xe-an-2'], seen.layout.places['xe-binh-2']], [[200, 200], [200, -200]]);

    share(theirs);
    push(theirs);
    pull(ours);
    const { items, requests, problems, layout: lying } = await an.load('do-choi');
    assert.deepEqual([items, requests, problems, lying], [seen.items, seen.requests, [], seen.layout]);
    assert.deepEqual([git(theirs, 'status', '--porcelain'), git(ours, 'status', '--porcelain')], ['', '']);
  });
});
