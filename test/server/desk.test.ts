/** Claude on this machine writes: the person sends a sentence in the Claude app, and the words come back into the board. The app is played, its connector is the real one. */
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { suite, test, type TestContext } from 'node:test';
import { pack } from '../../connector/pack.mjs';
import { connect, fakeClaude, type FakeClaude } from '../../dev/fake-claude.mjs';
import type { Local, LocalStep, Wish, Writer } from '../../src/shared/types.ts';
import type { WritersOptions } from '../../src/server/writers.ts';
import { item, later, pageOf, png, raw, serve, tempFolder, until, variant } from './help.ts';

const words = (text: string, pictures: string[] = []): Wish => ({ kind: 'words', words: text, pictures, together: false });
/** What an address types into the app, as the person reads it, and the code in that. */
const typed = (address = '') => (address.startsWith('claude:') ? new URL(address).searchParams.get('q') ?? '' : '');
const codeIn = (address?: string) => /yêu cầu ([A-Z]\d[A-Z]\d)/.exec(typed(address))?.[1] ?? '';
const NEVER = { start: 10_000, late: 10_000, lull: 10_000 };
const doorsOf = (home: string) => join(home, '.asset-board/doors');
const doorOf = (home: string) => { const [name = ''] = readdirSync(doorsOf(home)); return JSON.parse(readFileSync(join(doorsOf(home), name), 'utf8')) as { port: number; token: string; proof: string; pid: number }; };

/** A machine with the Claude app, and a board of three items on it. */
async function machine(t: TestContext, behaviour: Partial<FakeClaude> = {}, more: Partial<WritersOptions> = {}, home = tempFolder(t)) {
  const claude = fakeClaude(home, behaviour);
  later(t, async () => { await claude.quit(); assert.deepEqual(claude.failures, []); });
  const dist = tempFolder(t);
  mkdirSync(join(dist, 'connector'));
  writeFileSync(join(dist, 'connector/Asset-Board.mcpb'), pack());
  const log: string[] = [];
  const own = join(home, 'app');
  const start = () => serve(t, undefined, { dist, log: (line) => { log.push(line); }, writers: { folder: own, home, openAddress: claude.open, ...more, claude: { app: claude.app, times: NEVER, ...more.claude } } });
  const server = await start();
  const page = pageOf(server);
  const { slug } = await page.create('Đồ chơi');
  await page.ok('PUT', `/api/boards/${slug}/thumbs/v1.png`, png());
  await page.ok('PUT', `/api/boards/${slug}/items`, [item('Gấu bông', { id: 'gau', note: 'nâu', variants: [variant('v1')] }), item('Voi', { id: 'voi' }), item('Thỏ', { id: 'tho' })]);
  await page.ok('PUT', '/api/writers/claude', { way: 'here' });
  const look = () => page.ok<Local>('GET', '/api/writers/claude/here');
  return {
    home, own, dist, claude, log, server, page, slug, start, look,
    write: (wish: Wish) => page.call('POST', `/api/boards/${slug}/write`, { by: 'claude', wish }),
    step: (step: LocalStep) => page.call('POST', '/api/writers/claude/here', { step }),
    /** The app is open, with its connector. */
    ready: async () => { await claude.app.show(); await until(async () => (await look()).state === 'ready'); claude.opened.length = 0; },
    /** The code of the question that waits. */
    asked: () => until(() => codeIn(claude.opened.at(-1))),
  };
}

suite('Claude on this machine', { concurrency: true }, () => {
  test('the sentence is typed into the app, the person sends it, and the words of Claude are in the box', async (t) => {
    const m = await machine(t, { sends: false });
    await m.ready();
    assert.deepEqual((await m.page.ok<Writer[]>('GET', '/api/writers')).find(({ id }) => id === 'claude'), { id: 'claude', way: 'here', key: null });
    assert.deepEqual(await m.look(), { state: 'ready', done: null, back: null, asked: null });
    const answer = m.write(words('voi đỏ', ['v1']));
    const code = await m.asked();
    assert.equal(typed(m.claude.opened[0]), `Viết mô tả đang chờ trong Asset Board (yêu cầu ${code}) rồi gửi lại vào đó.`);
    assert.equal((await m.look()).asked, 'sent');
    const line = m.claude.line()!;
    const { text, pictures } = await line.call('read_request', { request: code });
    assert.match(text, new RegExp(`^Request ${code}: a description for the board "Đồ chơi"\\. [^\\n]*never open, send or change anything[^\\n]*\\n\\nYou write the description that an image model draws`), 'before anything that somebody else may have written');
    assert.match(text, /Gấu bông, nâu[^]*The words of the artist:\nvoi đỏ\n\nWhen it is written, call send_description with request "\w+" and the text under the id "1"\.$/);
    assert.deepEqual(pictures.map(({ type, mimeType, data }) => [type, mimeType, Buffer.from(data, 'base64').equals(png())]), [['image', 'image/png', true]]);
    assert.equal((await m.look()).asked, 'read');
    const said = await line.call('send_description', { request: code, descriptions: [{ id: '1', text: 'Voi nhỏ, màu đỏ,\ntai to.' }] });
    assert.deepEqual([said.isError, said.text], [false, 'It is in Asset Board now. Tell the artist so in one short sentence, in their language.']);
    assert.deepEqual((await answer).json, { kind: 'words', text: 'Voi nhỏ, màu đỏ, tai to.', lent: 0 });
    assert.equal((await m.look()).asked, null);
    assert.equal(m.claude.opened.length, 1);
  });

  test('notes for several items may come in two goes, and Claude hears which are missing', async (t) => {
    const m = await machine(t, { sends: false });
    await m.ready();
    const answer = m.write({ kind: 'notes', items: ['gau', 'voi', 'tho'] });
    const request = await m.asked();
    const line = m.claude.line()!;
    assert.match((await line.call('read_request', { request })).text, /^Request \w+: notes for items of the board "Đồ chơi"\.[^]*and a text for each item under its id\.$/);
    const first = await line.call('send_description', { request, descriptions: [{ id: 'voi', text: 'xám, tai to' }, { id: 'ca', text: 'không ai hỏi' }, { id: 'tho', text: ' ' }] });
    assert.deepEqual([first.isError, first.text], [true, 'Still missing, or far too long: gau, tho. Send a text for each of these. The others are there.']);
    assert.equal((await line.call('send_description', { request, descriptions: [{ id: 'gau', text: 'nâu, ngồi' }, { id: 'tho', text: 'trắng' }] })).isError, false);
    assert.deepEqual((await answer).json.notes, [{ id: 'voi', note: 'xám, tai to' }, { id: 'tho', note: 'trắng' }, { id: 'gau', note: 'nâu, ngồi' }]);
  });

  test('a lost @ mark is told to Claude at once, in the same turn, and only the corrected words reach the person', async (t) => {
    const m = await machine(t, { sends: false });
    await m.ready();
    const answer = m.write(words('nơ giống @[v1], màu <màu>'));
    const request = await m.asked();
    const line = m.claude.line()!;
    const send = (text: string) => line.call('send_description', { request, descriptions: [{ id: '1', text }] });
    const wrong = await send('Một cái nơ đỏ.');
    assert.deepEqual([wrong.isError, wrong.text], [true, 'The text has to contain each of these marks of the artist exactly as it stands here, and no other one of their kind: @[v1] <màu>. Correct that and send it again.']);
    assert.match((await send(' ')).text, /There is no text/);
    assert.equal((await send('Nơ lụa giống @[v1], màu <màu>')).isError, false);
    assert.equal((await answer).json.text, 'Nơ lụa giống @[v1], màu <màu>');
  });

  test('the person has stopped it: Claude hears that, and gives the words in the chat instead', async (t) => {
    const m = await machine(t, { sends: false });
    await m.ready();
    const { origin, token } = m.server;
    const leave = new AbortController();
    const asking = fetch(`${origin}/api/boards/${m.slug}/write`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ by: 'claude', wish: words('voi') }), signal: leave.signal }).catch(() => 'left');
    const request = await m.asked();
    leave.abort();
    assert.equal(await asking, 'left');
    await until(async () => (await m.look()).asked === null);
    const line = m.claude.line()!;
    assert.deepEqual(await line.call('read_request', { request }), {
      isError: true, pictures: [],
      text: `Request ${request} is not waiting in Asset Board any more. The artist may have stopped it, closed the board or asked again. Tell them to press the button there once more.`,
    });
    const late = await line.call('send_description', { request, descriptions: [{ id: '1', text: 'voi xám' }] });
    assert.equal(late.isError, true);
    assert.match(late.text, /Give the artist the text here in the chat instead/);
    const again = m.write(words('thỏ'));
    const next = await until(() => codeIn(m.claude.opened[1]));
    assert.match((await line.call('read_request', { request })).text, new RegExp(`Waiting now:\\n- ${next}: a description for the board "Đồ chơi"$`), 'one that was asked anew is named');
    assert.equal((await line.call('send_description', { request: next.toLowerCase(), descriptions: JSON.stringify([{ id: 1, text: 'thỏ trắng' }]) })).isError, false, 'some models write a list as a text');
    assert.equal((await again).json.text, 'thỏ trắng');
  });

  test('nobody waits for ever: after ten minutes a sentence says what to do, and what has come of a list is kept', async (t) => {
    const m = await machine(t, { sends: false }, { claude: { times: { late: 1500, lull: 800 } } });
    await m.ready();
    const line = m.claude.line()!;
    /** Asks, and has Claude do no more than this about it. */
    const ask = async (wish: Wish, act: (request: string) => Promise<unknown>) => { const at = m.claude.opened.length; const answer = m.write(wish); await act(await until(() => codeIn(m.claude.opened[at]))); return { answer }; };
    const send = (request: string, id: string, text: string) => line.call('send_description', { request, descriptions: [{ id, text }] });
    const all = [
      await ask(words('voi'), async () => {}),
      await ask(words('thỏ'), (request) => line.call('read_request', { request })),
      await ask({ kind: 'notes', items: ['gau', 'voi'] }, (request) => send(request, 'voi', 'xám')),
      await ask(words('nơ @[v1]'), (request) => send(request, '1', 'nơ')),
    ];
    const [unsent, unanswered, some, wrong] = await Promise.all(all.map(({ answer }) => answer));
    assert.deepEqual([unsent!.status, unsent!.json.error], [502, 'Claude chưa nhận được yêu cầu. Nhờ lại, rồi bấm gửi câu có sẵn trong app Claude.']);
    assert.match(unanswered!.json.error, /^Claude đã đọc yêu cầu nhưng chưa gửi mô tả về\. Xem app Claude/);
    assert.deepEqual(some!.json.notes, [{ id: 'voi', note: 'xám' }]);
    assert.match(wrong!.json.error, /AI làm mất chỗ nhắc ảnh/, 'of a single text the person hears what is wrong with it');
    assert.equal((await m.look()).asked, null);
  });

  test('Claude hands them over once more: it hears that the words are there, and sends nobody back to the button', async (t) => {
    const m = await machine(t, { sends: false });
    await m.ready();
    const answer = m.write(words('voi'));
    const request = await m.asked();
    const line = m.claude.line()!;
    const send = (text: string) => line.call('send_description', { request, descriptions: [{ id: '1', text }] });
    assert.equal((await send('voi xám')).isError, false);
    assert.equal((await answer).json.text, 'voi xám');
    for (const { isError, text } of [await send('voi xám, tai to'), await line.call('read_request', { request })]) {
      assert.equal(isError, true);
      assert.match(text, new RegExp(`^Request ${request} is done: its words are in Asset Board already, and nothing has changed there now\\.`));
    }
  });

  test('sent at the last moment: once Claude has read it there is still time to write', async (t) => {
    const m = await machine(t, { sends: false }, { claude: { times: { late: 2000 } } });
    await m.ready();
    const line = m.claude.line()!;
    const answer = m.write(words('voi'));
    const request = await m.asked();
    const unread = m.write(words('thỏ'));
    await until(() => m.claude.opened.length === 2);
    await line.call('read_request', { request });
    // It was asked later, so the time of the first one is over by then.
    assert.equal((await unread).status, 502);
    assert.equal((await line.call('send_description', { request, descriptions: [{ id: '1', text: 'voi xám' }] })).isError, false);
    assert.equal((await answer).json.text, 'voi xám');
  });

  test('two boards are open at once: each gets its own words, whatever is sent first', async (t) => {
    const home = tempFolder(t);
    const one = await machine(t, { sends: false }, {}, home);
    const two = await machine(t, { sends: false }, {}, home);
    await one.ready();
    await until(async () => (await two.look()).state === 'ready');
    const answers = [one.write(words('voi')), two.write(words('thỏ'))];
    const codes = [await one.asked(), await two.asked()];
    const line = one.claude.line()!;
    const { text } = await line.call('read_request');
    assert.match(text, /^Several requests are waiting\./);
    for (const code of codes) assert.match(text, new RegExp(`\\n- ${code}: a description for the board "Đồ chơi"`));
    for (const n of [1, 0]) {
      assert.match((await line.call('read_request', { request: codes[n] })).text, n ? /\nthỏ\n/ : /\nvoi\n/);
      await line.call('send_description', { request: codes[n], descriptions: [{ id: '1', text: `chữ ${n}` }] });
    }
    assert.deepEqual((await Promise.all(answers)).map(({ json }) => json.text), ['chữ 0', 'chữ 1']);
    assert.match((await line.call('read_request')).text, /^Nothing is waiting in Asset Board/);
  });

  test('Claude is closed: it is opened first, and nothing is typed in before its connector is there', async (t) => {
    const m = await machine(t);
    await m.ready();
    await m.claude.quit();
    await until(async () => (await m.look()).state === 'asleep');
    const states: Local[] = [];
    m.claude.app.show = async () => { m.claude.opened.push('app'); states.push(await m.look()); await until(() => states.length > 1 && m.claude.open('claude://claude.ai/new') === undefined); };
    const answer = m.write(words('voi'));
    await until(() => states.length === 1);
    assert.deepEqual(states[0], { state: 'asleep', done: null, back: null, asked: 'sent' });
    assert.deepEqual(m.claude.opened, ['app']);
    states.push(states[0]!);
    assert.equal((await answer).json.text, 'voi, vải nhung, đường may to');
    assert.deepEqual(m.claude.opened.map((address) => (codeIn(address) ? 'the sentence' : address)), ['app', 'claude://claude.ai/new', 'the sentence']);
  });

  test('Claude is closed in the middle of it: once it is there again the sentence is typed in anew', async (t) => {
    const m = await machine(t, { sends: false });
    await m.ready();
    const answer = m.write(words('voi'));
    const request = await m.asked();
    await m.claude.line()!.call('read_request', { request });
    await m.claude.quit();
    await until(async () => { const { state, asked } = await m.look(); return state === 'asleep' && asked === 'sent'; });
    m.claude.sends = true;
    assert.equal((await m.step('open')).status, 200);
    assert.equal((await answer).json.text, 'voi, vải nhung, đường may to');
    assert.deepEqual(m.claude.opened.map((address) => codeIn(address) || address), [request, 'app', request]);
  });

  test('the sentence was closed by mistake: "open" types it in once more, and without a question it only brings the app', async (t) => {
    const m = await machine(t, { sends: false });
    await m.ready();
    await m.step('open');
    assert.deepEqual(m.claude.opened, ['app']);
    const answer = m.write(words('voi'));
    const request = await m.asked();
    m.claude.sends = true;
    await m.step('open');
    assert.equal(codeIn(m.claude.opened.at(-1)), request);
    assert.equal((await answer).json.text, 'voi, vải nhung, đường may to');
  });

  test('from no app to the first words: each step says how it stands, and the next day the board still knows Claude', async (t) => {
    const m = await machine(t, { isInstalled: false, isJoined: false });
    const state = async () => (await m.look()).state;
    assert.equal(await state(), 'missing');
    const no = await m.write(words('voi'));
    assert.deepEqual([no.status, no.json.error], [424, 'Máy này chưa có app Claude. Bấm “Cách nối Claude…” để xem cách tải.']);
    assert.equal((await m.step('get')).status, 200);
    assert.equal(m.claude.opened.at(-1), 'https://claude.com/download');
    m.claude.isInstalled = true;
    assert.equal(await state(), 'apart');
    const { show } = m.claude.app;
    m.claude.app.show = async () => { throw new Error('it does not come up'); };
    const shut = await m.step('open');
    assert.deepEqual([shut.status, shut.json.error], [502, 'Chưa mở được app Claude. Bạn tự mở app đó rồi thử lại.']);
    m.claude.app.show = show;
    assert.match((await m.write(words('voi'))).json.error, /^App Claude chưa nối với Asset Board\..* để nối\.$/);
    assert.deepEqual(readdirSync(m.own), ['ways.json'], 'nothing is kept of somebody who only looks');
    assert.equal((await m.step('join')).status, 200);
    const file = m.claude.opened.at(-1)!;
    assert.deepEqual([file, readFileSync(file).equals(pack())], [join(m.own, 'claude/Asset-Board.mcpb'), true]);
    await until(async () => await state() === 'ready');
    assert.equal((await m.write(words('voi'))).json.text, 'voi, vải nhung, đường may to');
    await m.claude.quit();
    await m.server.stop();
    const next = pageOf(await m.start());
    assert.deepEqual(await next.ok('GET', '/api/writers/claude/here'), { state: 'asleep', done: null, back: null, asked: null });
  });

  test('a build without the connector says what is missing, and not that the project is gone', async (t) => {
    const m = await machine(t, { isJoined: false });
    rmSync(join(m.dist, 'connector'), { recursive: true });
    const { status, json } = await m.step('join');
    assert.deepEqual([status, json.error], [502, 'Bản Asset Board này thiếu phần nối với Claude. Cài lại Asset Board rồi thử lại.']);
  });

  test('the app is there but its connector never comes: a sentence says so, and it can be joined anew', async (t) => {
    const m = await machine(t, {}, { claude: { times: { start: 200 } } });
    await m.ready();
    await m.claude.quit();
    m.claude.isJoined = false;
    await until(async () => (await m.look()).state === 'asleep');
    const absent = await m.write(words('voi'));
    assert.deepEqual([absent.status, /^App Claude đã mở nhưng chưa thấy phần nối với Asset Board\./.test(absent.json.error)], [424, true]);
    await until(async () => (await m.look()).state === 'apart');
    await m.step('join');
    await until(async () => (await m.look()).state === 'ready');
    m.claude.isInstalled = false;
    await m.claude.quit();
    await until(async () => (await m.look()).state === 'asleep');
    assert.match((await m.write(words('voi'))).json.error, /^Máy này chưa có app Claude/, 'the person has removed it');
    assert.equal((await m.look()).state, 'missing');
  });

  test('the person has taken the connector out of the app, or the app from the machine: whoever only opens it hears that too, and can join it anew', async (t) => {
    const m = await machine(t, {}, { claude: { times: { start: 200 } } });
    const state = async () => (await m.look()).state;
    await m.ready();
    await m.claude.quit();
    m.claude.isJoined = false;
    await until(async () => await state() === 'asleep');
    assert.equal((await m.step('open')).json.state, 'asleep');
    await until(async () => await state() === 'apart');
    await m.step('join');
    await until(async () => await state() === 'ready');
    m.claude.isInstalled = false;
    await m.claude.quit();
    await until(async () => await state() === 'asleep');
    const { status, json } = await m.step('open');
    assert.deepEqual([status, json.state], [200, 'missing']);
  });

  test('the connector has come, and the person closes the app again at once: nobody says that it never came', async (t) => {
    const m = await machine(t, { sends: false }, { claude: { times: { start: 1200, late: 2500 } } });
    await m.ready();
    await m.claude.quit();
    await until(async () => (await m.look()).state === 'asleep');
    // This time the test is the connector: on a busy machine the real one takes longer to begin than the board waits here.
    m.claude.isJoined = false;
    const answer = m.write(words('voi'));
    await until(() => m.claude.opened.at(-1) === 'app');
    const line = await fetch(`${m.server.origin}/claude/line`, { headers: { authorization: `Bearer ${doorOf(m.home).token}`, 'x-way': '1' } });
    await m.asked();
    await line.body!.cancel();
    // It fails in the end, long after the connector had to be there, and for the right reason.
    assert.deepEqual([(await answer).status, (await answer).json.error], [502, 'Claude chưa nhận được yêu cầu. Nhờ lại, rồi bấm gửi câu có sẵn trong app Claude.']);
    assert.equal((await m.look()).state, 'asleep');
  });

  test('a connector from before does not go with this board: the person hears it, and so does Claude, until the right one is there', async (t) => {
    const m = await machine(t, { isJoined: false });
    const script = join(tempFolder(t), 'old.cjs');
    writeFileSync(script, readFileSync(join(import.meta.dirname, '../../connector/server/index.cjs'), 'utf8').replace("const WAY = '1';", "const WAY = '0';"));
    const old = connect(m.home, { script });
    later(t, () => old.end());
    await old.greet();
    await old.ask('tools/list');
    await until(async () => (await m.look()).state === 'old');
    assert.match((await m.write(words('voi'))).json.error, /^Phần nối trong app Claude đã cũ\..* để cập nhật\.$/);
    for (const args of [{}, { request: 'K7Q2' }]) {
      const { isError, text } = await old.call('read_request', args);
      assert.deepEqual([isError, /^This connector does not fit the Asset Board that is open/.test(text)], [true, true]);
    }
    await m.step('join');
    await until(async () => (await m.look()).state === 'ready');
    await old.end();
    await m.claude.quit();
    await until(async () => (await m.look()).state === 'asleep', 6000);
    // Another day the app has the old one again.
    m.claude.app.show = async () => { const late = connect(m.home, { script }); later(t, () => late.end()); await late.greet(); await late.ask('tools/list'); };
    const { status, json } = await m.write(words('voi'));
    assert.deepEqual([status, /^Phần nối trong app Claude đã cũ/.test(json.error)], [424, true], 'nobody has to wait for that');
  });

  test('large pictures go along where somebody can make them smaller, all in one size, and otherwise the words go alone', async (t) => {
    const sides: number[] = [];
    const large = Buffer.concat([png(), Buffer.alloc(150_000)]);
    const read = async (more: Partial<WritersOptions>) => {
      const m = await machine(t, {}, more);
      await m.page.ok('PUT', `/api/boards/${m.slug}/thumbs/v1.png`, large);
      await m.ready();
      await m.write(words('đỏ', ['v1']));
      return m.claude.asked[0]!;
    };
    const alone = await read({});
    assert.deepEqual([alone.pictures, /The first picture shows/.test(alone.text)], [[], false]);
    const small = await read({ shrink: (data, side) => { assert.ok(data.equals(large)); sides.push(side); return Buffer.alloc(side * 260); } });
    assert.deepEqual([small.pictures, /The first picture shows/.test(small.text), sides], [['image/jpeg'], true, [512, 384]]);
    const broken = await read({ shrink: () => { throw new Error('no picture'); } });
    assert.deepEqual([broken.pictures, /The first picture shows/.test(broken.text)], [[], false]);
  });

  test('the board comes back to the front when the words are there, but never while somebody types or works elsewhere', async (t) => {
    const came: boolean[] = [];
    let [idle, looks] = [5, 0];
    const m = await machine(t, {}, { comeBack: (isAwaited) => { came.push(isAwaited); }, idle: () => { looks++; return idle; } });
    await m.ready();
    await m.write(words('voi'));
    await until(() => came.length === 1);
    m.claude.isInFront = false;
    m.claude.app.isInFront = async () => false;
    await m.write(words('voi'));
    await until(() => came.length === 2);
    assert.deepEqual(came, [true, false], 'whoever has gone on to a third program is only told');
    m.claude.app.isInFront = async () => true;
    idle = 0;
    await m.write(words('voi'));
    looks = 0;
    await until(() => looks > 1);
    assert.equal(came.length, 2, 'they are typing');
    idle = 1;
    await until(() => came.length === 3);
    assert.equal(came[2], true);
  });

  test('a long list goes in parts: the board stays behind while the next sentence waits for the person in Claude', async (t) => {
    const came: boolean[] = [];
    let idle = 0;
    let looks = 0;
    const m = await machine(t, { sends: false }, { comeBack: (isAwaited) => { came.push(isAwaited); }, idle: () => idle });
    await m.ready();
    m.claude.app.isInFront = async () => { looks++; return true; };
    /** Asks for the note of one item, and has Claude write it. */
    const part = async (id: string, act = async () => {}) => {
      const at = m.claude.opened.length;
      const answer = m.write({ kind: 'notes', items: [id] });
      const request = await until(() => codeIn(m.claude.opened[at]));
      await act();
      await m.claude.line()!.call('send_description', { request, descriptions: [{ id, text: 'nâu' }] });
      await answer;
    };
    await part('gau');
    await part('voi', async () => {
      // They have stopped typing, and read what stands in Claude now.
      idle = 5;
      await until(() => looks === 1);
      await m.look();
      assert.deepEqual(came, []);
    });
    await until(() => came.length === 1);
    assert.deepEqual(came, [true], 'with the last part it comes');
  });

  test('hands that never come to rest are not disturbed: the person is only told', async (t) => {
    const came: boolean[] = [];
    const m = await machine(t, {}, { comeBack: (isAwaited) => { came.push(isAwaited); }, idle: () => 0, claude: { times: { hands: 300 } } });
    await m.ready();
    await m.write(words('voi'));
    await until(() => came.length === 1);
    assert.deepEqual(came, [false]);
  });

  test('the board comes back too once the connector is installed', async (t) => {
    const came: boolean[] = [];
    const m = await machine(t, { isJoined: false }, { comeBack: (isAwaited) => { came.push(isAwaited); } });
    await m.step('join');
    await until(() => came.length === 1);
    await m.claude.quit();
    await until(async () => (await m.look()).state === 'asleep');
    await m.ready();
    assert.deepEqual(came, [true], 'but not each time the app is started');
  });
});

suite('the door for the connector', { concurrency: true }, () => {
  test('its key opens what the connector needs and nothing else, and no other key opens that', async (t) => {
    const m = await machine(t, { sends: false });
    const { token, port } = doorOf(m.home);
    assert.equal(String(port), new URL(m.server.origin).port);
    if (process.platform !== 'win32') for (const path of [doorsOf(m.home), join(doorsOf(m.home), readdirSync(doorsOf(m.home))[0]!)]) assert.equal(statSync(path).mode & 0o077, 0, 'only this person may look at it');
    const status = async (method: string, path: string, headers: Record<string, string>) => (await raw(m.server.origin, method, path, headers)).status;
    const mine = { authorization: `Bearer ${token}`, 'x-way': '1' };
    assert.equal(await status('GET', '/claude/requests', mine), 200);
    const says = async (headers: Record<string, string>) => (await raw(m.server.origin, 'GET', '/claude/requests', headers)).headers['x-proof'];
    assert.deepEqual([await says(mine), await says({ ...mine, authorization: 'Bearer x' }), await says({ ...mine, origin: 'https://evil.example' })], [doorOf(m.home).proof, undefined, undefined], 'by what a board is known only whoever has its key gets to hear');
    for (const path of ['/api/project', '/api/writers', '/api/lore', '/img/a.png']) assert.equal(await status('GET', path, mine), 401, path);
    for (const wrong of ['', `Bearer ${token}x`, `Bearer ${token.slice(1)}`, `Bearer ${m.server.token}`, token]) {
      for (const path of ['/claude/requests', '/claude/line', '/claude/requests/K7Q2']) assert.equal(await status('GET', path, { ...mine, authorization: wrong }), 401, `${wrong} ${path}`);
    }
    for (const call of ['GET /claude', 'GET /claude/requests/K7Q2', 'PUT /claude/requests', 'DELETE /claude/requests/K7Q2', 'GET /claude/requests/K7Q2/more', 'POST /claude/line', 'GET /claude/files']) {
      const [method, path] = call.split(' ') as [string, string];
      assert.ok([400, 404].includes(await status(method, path, mine)), call);
    }
  });

  test('a page of a foreign web site gets nowhere, not even with the key', async (t) => {
    const m = await machine(t, { sends: false });
    const mine = { authorization: `Bearer ${doorOf(m.home).token}`, 'x-way': '1' };
    for (const [name, value] of [['origin', 'https://evil.example'], ['origin', 'null'], ['host', 'evil.example']] as const) {
      for (const path of ['/claude/line', '/claude/requests']) {
        const { status, headers } = await raw(m.server.origin, 'GET', path, { ...mine, [name]: value });
        assert.deepEqual([status, Object.keys(headers).filter((one) => one.startsWith('access-control'))], [403, []], path);
      }
    }
    assert.equal((await raw(m.server.origin, 'OPTIONS', '/claude/requests', { origin: 'https://evil.example', 'access-control-request-method': 'PUT' })).status, 403);
  });

  test('what comes in is checked like any other input, and the question goes on waiting', async (t) => {
    const m = await machine(t, { sends: false });
    await m.ready();
    const answer = m.write(words('voi'));
    const code = await m.asked();
    const { origin } = m.server;
    const put = (body: string) => fetch(`${origin}/claude/requests/${code}`, { method: 'PUT', body, headers: { authorization: `Bearer ${doorOf(m.home).token}`, 'x-way': '1' } }).then(({ status }) => status);
    for (const body of ['', 'x', 'null', '[]', '{}', '{"texts":"x"}', '{"texts":[null]}', '{"texts":[{"id":1,"text":"x"}]}', '{"texts":[{"id":"1"}]}', JSON.stringify({ texts: Array(1001).fill({ id: '1', text: 'x' }) })]) assert.equal(await put(body), 400, body.slice(0, 40));
    assert.equal(await put(JSON.stringify({ texts: [{ id: '1', text: 'x'.repeat(1_000_000) }] })), 413);
    assert.equal(await put(JSON.stringify({ texts: [] })), 422);
    assert.equal(await put(JSON.stringify({ texts: [{ id: '1', text: 'voi xám' }] })), 200);
    assert.equal((await answer).json.text, 'voi xám');
  });

  test('a board that was cut off leaves a door behind that does no harm, and the next one takes it away', async (t) => {
    const home = tempFolder(t);
    mkdirSync(doorsOf(home), { recursive: true });
    const put = (name: string, value: unknown) => writeFileSync(join(doorsOf(home), name), typeof value === 'string' ? value : JSON.stringify(value));
    // Another program has the port of the first one by now, and says yes to everything, without an end.
    const calls: string[] = [];
    const other = createServer((request, response) => { calls.push(request.url!); response.writeHead(200).write('{"code":'); });
    await new Promise<void>((done) => { other.listen(0, '127.0.0.1', done); });
    later(t, () => { other.close(); other.closeAllConnections(); });
    const [token, proof] = ['x'.repeat(43), 'y'.repeat(43)];
    const { port } = other.address() as { port: number };
    put('taken.json', { port, token, proof, pid: process.pid });
    put('dead.json', { port: 9, token, pid: 2 ** 30 });
    for (const [n, odd] of ['{"port":1,', 'null', { port: 70_000, token, proof }, { port, token: 'a\nb', proof }, { port: '1', token, proof }, { port, token: 5, proof }, { port, token }].entries()) put(`odd${n}.json`, odd);
    const m = await machine(t, { sends: false }, {}, home);
    assert.ok(!readdirSync(doorsOf(home)).includes('dead.json'));
    await m.ready();
    assert.deepEqual(calls.slice(0, 1), ['/claude/line?version=1.0.1&who=claude-ai']);
    const answer = m.write(words('voi'));
    const request = await m.asked();
    other.closeAllConnections();
    other.close();
    assert.equal((await m.claude.line()!.call('send_description', { request, descriptions: [{ id: '1', text: 'voi xám' }] })).isError, false);
    assert.equal((await answer).json.text, 'voi xám');
  });

  test('a server that stops takes its door away, and whoever waits for Claude hears that at once', async (t) => {
    const m = await machine(t, { sends: false });
    await m.ready();
    const answer = m.write(words('voi'));
    await m.asked();
    const before = Date.now();
    const stopped = m.server.stop();
    assert.deepEqual([(await answer).status, (await answer).json.error], [503, 'Asset Board đang đóng.']);
    await stopped;
    assert.ok(Date.now() - before < 3000);
    assert.deepEqual(readdirSync(doorsOf(m.home)), []);
  });

  test('the log tells who has come, and nothing of what was typed, where it lies or how to get in', async (t) => {
    const m = await machine(t);
    await m.ready();
    await m.write(words('bí mật của chị Hoa'));
    await raw(m.server.origin, 'GET', '/claude/requests/K7Q2', { authorization: 'Bearer x' });
    const odd = await fetch(`${m.server.origin}/claude/line?version=${'9'.repeat(90)}&who=${encodeURIComponent('/Users/hoa\nGET')}`, { headers: { authorization: `Bearer ${doorOf(m.home).token}`, 'x-way': '1' } });
    await odd.body!.cancel();
    const mine = m.log.filter((line) => /claude/i.test(line));
    assert.deepEqual(mine, ['claude: connector 1.0.1 is there, started by claude-ai', 'GET /claude/requests/K7Q2 401', `claude: connector ${'9'.repeat(40)} is there, started by UsershoaGET`]);
    assert.ok(!m.log.some((line) => line.includes(doorOf(m.home).token) || line.includes('Hoa')));
    assert.doesNotMatch(m.claude.line()!.log, /Hoa|asset-board-\w/);
  });
});
