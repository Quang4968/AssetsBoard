/** A page may only write over what it has seen. Whoever was faster keeps their work, and the page is told to read again (status 412). */
import assert from 'node:assert/strict';
import { chmodSync, existsSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { request as ask, type IncomingMessage, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { suite, test, type TestContext } from 'node:test';
import { newStyle } from '../../src/core/board.ts';
import { writeJson } from '../../src/core/files.ts';
import { openProject } from '../../src/server/project.ts';
import { item, later, layout, pageOf, request, serve, sleep, tempFolder, torn, until } from './help.ts';

const AT = '/api/boards/do-choi';

/** A board with two items, a request, a layout and a style, made by the page "one". The page "two" has read nothing yet. */
async function start(t: TestContext) {
  const { project, ...server } = await serve(t);
  const [one, two] = [pageOf(server, 'one'), pageOf(server, 'two')];
  const [style, gau, xe, made] = [newStyle('mem', 'Mềm'), item('Gấu', { id: 'gau' }), item('Xe', { id: 'xe' }), request('R001kqvm', ['gau'])];
  await one.ok('PUT', '/api/styles/mem', style);
  const { board } = await one.create('Đồ chơi', 'mem');
  await one.ok('PUT', `${AT}/items`, [gau, xe]);
  await one.ok('PUT', `${AT}/requests/R001kqvm`, { request: made, text: 'vẽ đi' });
  await one.ok('PUT', `${AT}/layout`, layout(board, { v1: [0, 0] }));
  const home = (...parts: string[]) => join(project, 'asset-board', ...parts);
  const text = (...parts: string[]) => readFileSync(home('boards/do-choi', ...parts), 'utf8');
  const nameOf = (id: string) => (JSON.parse(text('items', `${id}.json`)) as { name: string }).name;
  return { server, one, two, board, style, gau, xe, made, home, text, nameOf };
}

suite('versions', { concurrency: true }, () => {
  test('whoever has not seen a file as it is now reads it first', async (t) => {
    const { one, two, board, style, gau, made, home } = await start(t);
    const files: [path: string, file: string, body: (name: string) => unknown][] = [
      [AT, 'boards/do-choi/do-choi.assetboard', (name) => ({ ...board, name })],
      [`${AT}/items`, 'boards/do-choi/items/gau.json', (name) => [{ ...gau, name }]],
      [`${AT}/requests/R001kqvm`, 'boards/do-choi/requests/R001kqvm.json', (name) => ({ request: { ...made, styleId: name }, text: name })],
      ['/api/styles/mem', 'styles/mem/style.json', (name) => ({ ...style, name })],
      [`${AT}/layout`, 'boards/do-choi/layout.json', (name) => layout(board, { [name]: [name.length, 2] })],
    ];
    for (const [path, file, body] of files) {
      const read = (page: typeof one) => (path.includes('styles') ? page.project() : page.load('do-choi'));
      const refused = async (page: typeof one, why: string) => {
        const before = readFileSync(home(file), 'utf8');
        const { status, json } = await page.call('PUT', path, body('khong'));
        assert.equal(status, 412, `${file}: ${why}`);
        assert.match(json.error, /chưa lưu/);
        assert.equal(readFileSync(home(file), 'utf8'), before);
      };
      await one.ok('PUT', path, body('mot'));
      await refused(two, 'never seen');
      await read(two);
      for (const name of ['hai', 'ba']) await two.ok('PUT', path, body(name));
      await refused(one, 'changed by the other page');
      await read(one);
      await one.ok('PUT', path, body('bon'));

      // Git writes the file anew: with the same text that is no change.
      const text = readFileSync(home(file), 'utf8');
      writeFileSync(home(file), text);
      utimesSync(home(file), new Date(), new Date(Date.now() + 5000));
      await one.ok('PUT', path, body('nam'));
      writeFileSync(home(file), text);
      await refused(one, 'changed by Git');
      assert.ok(!readFileSync(home('boards/do-choi/requests/R001kqvm.md'), 'utf8').includes('khong'), 'the agent never reads what was refused');
    }
  });

  test('of several items those that nobody touched are written', async (t) => {
    const { one, two, gau, xe, home, nameOf } = await start(t);
    await two.load('do-choi');
    await one.ok('PUT', `${AT}/items`, [{ ...gau, name: 'Gấu của một' }]);
    const named = (name: string) => [{ ...gau, name }, { ...xe, name }, item(name, { id: 'moi' })];
    assert.equal((await two.call('PUT', `${AT}/items`, named('Hai'))).status, 412);
    assert.deepEqual(['gau', 'xe', 'moi'].map(nameOf), ['Gấu của một', 'Hai', 'Hai']);

    // What the page can settle by reading again is told before what only the person can settle.
    writeFileSync(home('boards/do-choi/items/vo.json'), torn('Vỡ'));
    const mixed = [item('Vỡ', { id: 'vo' }), ...named('Hai mới')];
    assert.equal((await two.call('PUT', `${AT}/items`, mixed)).status, 412);
    await two.load('do-choi');
    assert.equal((await two.call('PUT', `${AT}/items`, mixed)).status, 409);
    assert.deepEqual(['gau', 'xe', 'moi'].map(nameOf), ['Hai mới', 'Hai mới', 'Hai mới']);
  });

  test('a row that somebody changed is not deleted, and one that somebody deleted does not come back unseen', async (t) => {
    const { one, two, gau, xe } = await start(t);
    const names = async (page: typeof one) => (await page.load('do-choi')).items.map(({ name }) => name);
    await two.load('do-choi');
    await one.ok('PUT', `${AT}/items`, [{ ...gau, name: 'Gấu có ảnh mới' }]);
    assert.equal((await two.call('DELETE', `${AT}/items`, ['gau', 'xe'])).status, 412);
    assert.deepEqual(await names(two), ['Gấu có ảnh mới']);
    assert.equal((await one.call('PUT', `${AT}/items`, [{ ...xe, name: 'Xe cũ' }])).status, 412);
    assert.deepEqual(await names(one), ['Gấu có ảnh mới']);
    await one.ok('PUT', `${AT}/items`, [xe]);
    // A page may bring back at once what it deleted itself, and delete what is gone.
    await one.ok('DELETE', `${AT}/items`, ['xe']);
    await one.ok('PUT', `${AT}/items`, [xe]);
    await two.load('do-choi');
    await one.ok('DELETE', `${AT}/items`, ['xe']);
    await two.ok('DELETE', `${AT}/items`, ['xe']);
    assert.deepEqual(await names(two), ['Gấu có ảnh mới']);
  });

  test('another board under the same name is another board', async (t) => {
    const { one, two, board, gau } = await start(t);
    await two.load('do-choi');
    await two.ok('DELETE', AT);
    const made = await two.create('Đồ chơi');
    assert.equal(made.slug, 'do-choi');
    assert.equal((await one.call('PUT', AT, board)).status, 404);
    assert.equal((await one.call('PUT', `${AT}/items`, [gau])).status, 412);
    assert.equal((await one.call('PUT', `${AT}/layout`, layout(board, { v1: [5, 5] }))).status, 404);
    assert.deepEqual(await two.load('do-choi'), made);
  });

  test('a layout is made with the first write; of two pages that both know of none the second one reads first', async (t) => {
    const server = await serve(t);
    const [one, two] = [pageOf(server, 'one'), pageOf(server, 'two')];
    const { board, layout: none } = await one.create('Đồ chơi');
    assert.deepEqual(none, layout(board, {}));
    const file = join(server.project, 'asset-board/boards/do-choi/layout.json');
    assert.ok(!existsSync(file));
    await two.load('do-choi');
    await one.ok('PUT', `${AT}/layout`, layout(board, { v2: [30, -40], v1: [10.4, 20] }));
    const written = '{\n  "format": 1,\n\n  "id": "ID",\n\n  "places": {\n    "v1": [10, 20],\n\n    "v2": [30, -40]\n  }\n}\n'.replace('ID', board.id);
    assert.equal(readFileSync(file, 'utf8'), written, 'by the names of the pictures, each on a line of its own');
    assert.equal((await two.call('PUT', `${AT}/layout`, layout(board, { v1: [99, 99] }))).status, 412);
    assert.equal(readFileSync(file, 'utf8'), written);
    assert.deepEqual((await two.load('do-choi')).layout.places, { v1: [10, 20], v2: [30, -40] });
    await two.ok('PUT', `${AT}/layout`, layout(board, { v1: [99, 99], v2: [30, -40] }));
    assert.equal((await one.call('PUT', `${AT}/layout`, layout(board, {}))).status, 412);
    // One that was written for another board, and one that is no layout at all.
    assert.equal((await two.call('PUT', `${AT}/layout`, layout({ id: 'khac' }, { v1: [1, 1] }))).status, 404);
    for (const body of [{ format: 1, places: {} }, [], 'x']) assert.equal((await two.call('PUT', `${AT}/layout`, body)).status, 400);
    assert.equal((await two.call('PUT', '/api/boards/khong-co/layout', layout(board, {}))).status, 404);
    // A place that is none is left out, the others are kept.
    await two.ok('PUT', `${AT}/layout`, { ...layout(board, { v1: [1, 2] }), places: { v1: [1, 2], v2: [3], 'a/b': [1, 1], v3: ['1', 2], v4: [2e6, 0] } });
    assert.deepEqual((await two.load('do-choi')).layout.places, { v1: [1, 2] });
  });

  test('an answer counts when it has arrived, and what the page wrote meanwhile is newer', { skip: process.platform === 'win32' && 'Windows takes in a whole answer at once, however slowly it is read' }, async (t) => {
    const { server, one, gau, xe, home } = await start(t);
    // More than the lines between two programs hold, so the answer waits for whoever reads it.
    for (let n = 0; n < 5; n++) writeFileSync(home('boards/do-choi/items', `to${n}.json`), writeJson(item('Tờ', { id: `to${n}`, note: 'x'.repeat(4_000_000) })));
    writeFileSync(home('boards/do-choi/items/xe.json'), writeJson({ ...xe, name: 'Xe của Git' }));
    const headers = { authorization: `Bearer ${server.token}`, 'x-page': 'one' };
    const slow = await new Promise<IncomingMessage>((done, fail) => { ask(server.origin + AT, { headers, agent: false }, done).on('error', fail).end(); });
    const put = async (...items: unknown[]) => (await one.call('PUT', `${AT}/items`, items)).status;
    const moi = item('Mới', { id: 'moi' });
    assert.deepEqual([await put({ ...xe, name: 'Xe của mình' }), await put({ ...gau, name: 'Gấu nâu' }), await put(moi)], [412, 200, 200]);
    let size = 0;
    for await (const part of slow) size += (part as Buffer).length;
    assert.ok(size > 20_000_000);
    assert.deepEqual([await put({ ...gau, name: 'Gấu đen' }), await put({ ...moi, name: 'Mới hơn' }), await put({ ...xe, name: 'Xe của mình' })], [200, 200, 200]);
  });

  test('an answer that failed brings nothing', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async (t) => {
    const { one, style, home } = await start(t);
    await one.project();
    writeFileSync(home('styles/mem/style.json'), writeJson({ ...style, name: 'Mềm của Git' }));
    chmodSync(home('boards'), 0);
    // The styles were read, and then something else went wrong.
    const { status } = await one.call('GET', '/api/project');
    chmodSync(home('boards'), 0o755);
    assert.equal(status, 500);
    assert.equal((await one.call('PUT', '/api/styles/mem', style)).status, 412);
  });

  test('a page gets all of a change or nothing of it', async (t) => {
    const { one, two } = await start(t);
    const rows = (note: string) => Array.from({ length: 40 }, (_, n) => item(`Món ${n}`, { id: `m${n}`, note }));
    await two.ok('PUT', `${AT}/items`, rows('0'));
    for (let round = 1; round <= 10; round++) {
      const [full] = await Promise.all([one.load('do-choi'), two.ok('PUT', `${AT}/items`, rows(String(round)))]);
      const notes = new Set(full.items.filter(({ id }) => id.startsWith('m')).map(({ note }) => note));
      assert.equal(notes.size, 1, `round ${round}: ${[...notes]}`);
    }
  });

  test('a page that is gone is forgotten after a while', async (t) => {
    const KEEP = 700;
    const project = openProject(tempFolder(t), { readKey: '', opens: false, usual: 'chat' }, () => {}, KEEP);
    later(t, () => project.stop());
    const reader = (page: string) => ({ page, sent: (then: () => void) => then() });
    const { board } = await project.createBoard(reader('one'), 'Đồ chơi', null);
    const save = (page: string) => project.changeThing(page, 'boards/do-choi', () => project.boards.save(page, 'do-choi', board));
    /** The line of a page. Destroying it is what a closing page does. */
    const join = (page: string) => {
      const line = Object.assign(new PassThrough(), { writeHead: () => line });
      project.events.join(page, line as unknown as ServerResponse, { type: 'hello', writer: true });
      return line;
    };
    await project.load(reader('two'), 'do-choi');
    for (const page of ['one', 'two']) join(page).destroy();
    await until(() => !project.events.any());
    await save('one'); // its last words
    join('two'); // only its connection was lost
    // Begun later than the time they are given, so it ends later.
    await sleep(KEEP);
    await assert.rejects(save('one'), { status: 412 });
    await save('two');
  });
});
