/** Gemini on this machine: finding and fetching the Antigravity CLI, signing in, and one question. The other side is dev/fake-agy.mjs, and dev/fake-google.mjs for the web. */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, utimesSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { suite, test, type TestContext } from 'node:test';
import { fakeGoogle, programFor, type Build, type Entry, type Google } from '../../dev/fake-google.mjs';
import { createAgy, type AgyOptions } from '../../src/server/agy.ts';
import { createPrograms, foldersFor, isAtLeast, versionOf } from '../../src/server/agyprogram.ts';
import { answerIn, backIn, partsOf, troubleIn, troubleOf } from '../../src/server/agywords.ts';
import type { Question } from '../../src/server/chatgpt.ts';
import { answerTo } from '../../src/server/errors.ts';
import { clock, Trouble } from '../../src/server/trouble.ts';
import type { Local, LocalStep, Wish } from '../../src/shared/types.ts';
import { asked, codex, item, later, pageOf, png, serve, sleep, tempFolder, tree, until, variant } from './help.ts';

const NO_CHAIN = process.platform === 'win32' && 'only an .exe is a program there, and the stand-in is none';
// Whatever keys lie around on a machine, none of them pays for this.
const KEYS = { GEMINI_API_KEY: 'AIza-somebody-pays', GOOGLE_API_KEY: 'AIza-somebody-else-pays', GOOGLE_GEMINI_BASE_URL: 'http://127.0.0.1:9', AGY_ADC_AUTH: 'true' };
Object.assign(process.env, KEYS);

const nowhere = (async (address: string) => assert.fail(`nothing here may ask for ${address}`)) as unknown as typeof fetch;
const go = new AbortController().signal;
const question = (words = 'voi', more: Partial<Question> = {}): Question =>
  ({ system: 'Viết ngắn.', text: `The words of the artist:\n${words}`, schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] }, pictures: [], ...more });
const runs = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };

/** Gemini on a machine that plays the scenario. */
function gemini(t: TestContext, scenario: object = {}, { times, ...more }: Partial<AgyOptions> = {}) {
  const { path, set } = codex(t, scenario);
  const folder = join(tempFolder(t), 'agy');
  const log: string[] = [];
  const one = createAgy({
    version: '1.2.3', folder, home: tempFolder(t), fetch: nowhere, log: (line) => { log.push(line); }, program: [process.execPath, join(import.meta.dirname, '../../dev/fake-agy.mjs'), path],
    times: { settle: 0, fresh: 0, kept: 0, ...times }, ...more,
  });
  later(t, one.stop);
  const calls = (method: string) => asked(path).filter((line) => line.method === method);
  return {
    path, set, folder, log, calls, ...one, pids: () => calls('start').map(({ pid }) => pid),
    ask: (words?: string, signal = go, more?: Partial<Question>) => one.ask(question(words, more), 'Đồ chơi', signal).then((said) => JSON.parse(said).text as string),
    state: async () => (await one.look()).state,
  };
}
/** The page knows by the number whether it offers the window where Gemini is connected. */
const UNLINKED = 424;
const why = (asking: Promise<unknown>) => asking.then((said) => assert.fail(`it said ${JSON.stringify(said)}`), (error: Trouble) => { assert.ok(error instanceof Trouble, String(error)); return error; });

// Each test starts programs. All at once they only take the machine from each other.
suite('what is asked, and what is read in the answer', { concurrency: 6 }, () => {
  const { schema } = question();

  test('an answer is found whatever stands around it', () => {
    const answer = '{"text":"Nơ {đỏ}, \\"to\\""}';
    for (const said of [answer, `\`\`\`json\n${answer}\n\`\`\``, `Here is {the} one: ${answer} Anything {else}?`, `{"answer":${answer}}`, `${answer}\n⚠ {"error":{}}`, `{"error":1}${answer}`]) assert.equal(answerIn(said, schema), answer, said);
    for (const said of ['', 'Nơ đỏ', '{"text":"Nơ', '{"note":"Nơ"}', '{}', '}{', '"{"text":1']) assert.equal(answerIn(said, schema), null, said);
    const list = '{"items":[{"id":"a","note":"tròn"},{"id":"b","note":"{"}]}';
    assert.equal(answerIn(`\n${list}\n`, { required: ['items'] }), list);
  });

  test('a description that speaks of a warning or of a broken line is an answer all the same', () => {
    const answer = JSON.stringify({ text: 'Biển báo ⚠, connection reset, code 429' });
    assert.equal(answerIn(answer, schema), answer);
  });

  test('when the plan goes on is told as time that is left', () => {
    const now = new Date('2026-12-27T10:00:00.000Z');
    const after = (left: string) => { const back = backIn(`⚠ Individual quota reached. Resets in ${left}.`, now); return back && (Date.parse(back) - now.getTime()) / 1000; };
    assert.deepEqual(['40s', '4h33m33s', '102h19m11s', '1m30.5s', '1500ms', '2m0s500µs', 'a while'].map(after), [40, 16_413, 368_351, 90.5, 1.5, 120, null]);
    const { message, kind } = troubleIn('⚠ Individual quota reached. Resets in 4h33m33s.', 'end_turn', now);
    assert.deepEqual([message, kind], [`Hết lượt Gemini của tài khoản này, có lại lúc ${clock('2026-12-27T14:33:33.000Z')}. Cần ngay thì chọn AI khác để viết.`, 'spent']);
    assert.equal(troubleIn('⚠ Quota limit reached').message, 'Hết lượt Gemini của tài khoản này. Cần ngay thì chọn AI khác để viết.');
  });

  test('what the program of Google says to people is understood, also where no code stands beside it', () => {
    // From its changelog (1.3.3, 1.5.25, 1.5.32, 1.6.0), its help for companies, and the program itself.
    const said: [string, kind: string, says: RegExp][] = [
      ['Authentication expired. Please log back in.', 'out', /đăng nhập lại/], ['You are not logged into Antigravity.', 'out', /đăng nhập lại/],
      ['5-hour usage limit reached', 'spent', /^Hết lượt Gemini/], ['Model quota reached', 'spent', /^Hết lượt Gemini/],
      ['Your organization is out of prepaid AI credits. Contact your administrator to add more credits.', 'capped', /người quản lý tài khoản/],
      ["RESOURCE_EXHAUSTED (code 429): Your organization's prepaid balance is insufficient. Contact your administrator to add prepaid credits.", 'capped', /người quản lý tài khoản/],
      ['Spending limit reached (user or project)', 'capped', /người quản lý tài khoản/],
      ['Antigravity is not currently available in your subscription.', 'forbidden', /gói của công ty/], ['Access is restricted. Run /logout to sign in with another account.', 'forbidden', /tài khoản khác/],
      ['Our servers are experiencing high traffic right now, please try again in a minute.', 'busy', /quá tải/],
    ];
    for (const [text, kind, says] of said) { const { kind: its, message } = troubleIn(`\n⚠ ${text}\n`); assert.deepEqual([its, says.test(message)], [kind, true], `${text} ${message}`); }
  });

  test('the words of the person arrive whole: less of what is lent goes along, or it is not asked at all', () => {
    const lent = 'ồ'.repeat(70_000);
    const long = question('voi', { text: `The board: x\n<lent>\n${lent}\n</lent>\nThe words of the artist:\nvoi` });
    const [{ text }] = partsOf(long) as [{ text: string }];
    const size = Buffer.byteLength(text);
    assert.ok(size <= 180_000 && size > 179_990, `${size} bytes`);
    assert.match(text, /^Viết ngắn\.\n\nAnswer with one JSON object .*"required":\["text"\]\}\n\nThe board: x\n<lent>\nồ+\n<\/lent>\nThe words of the artist:\nvoi$/);
    assert.throws(() => partsOf(question('ồ'.repeat(70_000))), (error: Trouble) => error.kind === 'too long' && /Rút ngắn mô tả/.test(error.message));
  });

  test('of too many bytes of pictures the last ones stay here, and Gemini is told', () => {
    const picture = (megabytes: number) => Buffer.alloc(megabytes * 1_000_000);
    const parts = (...sizes: number[]) => partsOf(question('voi', { pictures: sizes.map(picture) })) as { type: string; mimeType?: string; data?: string; text?: string }[];
    const few = parts(1, 2);
    assert.deepEqual(few.map(({ type, mimeType, data }) => [type, mimeType, data && Buffer.from(data, 'base64').length]), [['text', undefined, undefined], ['image', 'image/png', 1e6], ['image', 'image/png', 2e6]]);
    assert.doesNotMatch(few[0]!.text!, /too large/);
    const many = parts(1, 4, 4, 4, 4, 4);
    assert.equal(many.length, 6);
    assert.match(many[0]!.text!, /Of the 6 pictures that are spoken of below only the first 5 go along/);
  });
});

suite('one question', { concurrency: 6 }, () => {
  test('it goes to an agent without tools, in a folder with nothing of the person, and under our own name', async (t) => {
    const { ask, calls, folder, log } = gemini(t);
    const picture = png();
    assert.equal(await ask('gấu "bông" 🧸', go, { pictures: [picture] }), 'gấu "bông" 🧸, tròn và bóng');
    const { args, cwd, env } = calls('start')[0]!.params;
    assert.deepEqual([args, realpathSync.native(cwd)], [['acp', '--agent', 'asset-board-writer', '--disable-telemetry'], realpathSync.native(join(folder, 'desk'))]);
    for (const name of Object.keys(KEYS)) assert.ok(!env.includes(name), `${name}: no key of theirs pays for it`);
    assert.ok(env.includes('AGY_CLI_DISABLE_AUTO_UPDATE'), 'whatever it has started ends with it, and an update of their own program shall not be cut off in the middle');
    assert.deepEqual(tree(join(folder, 'desk')), ['.agents/agents/asset-board-writer.md']);
    const agent = readFileSync(join(folder, 'desk/.agents/agents/asset-board-writer.md'), 'utf8');
    for (const line of ['name: asset-board-writer', 'tools: []', 'excludeDefaultComponents: true', 'inheritCustomizations: false', 'inheritMcp: false']) assert.ok(agent.split('\n').includes(line), line);
    const { protocolVersion, clientInfo, clientCapabilities } = calls('initialize')[0]!.params;
    assert.deepEqual([protocolVersion, clientInfo, clientCapabilities], [1, { name: 'asset-board', title: 'Asset Board', version: '1.2.3' }, { fs: { readTextFile: false, writeTextFile: false }, terminal: false }]);
    const { sessionId, prompt } = calls('session/prompt')[0]!.params;
    assert.deepEqual([calls('session/new')[0]!.params, calls('session/set_model')[0]!.params], [{ cwd: join(folder, 'desk'), mcpServers: [] }, { sessionId, modelId: 'gemini-helium-low' }]);
    assert.deepEqual(prompt.slice(1), [{ type: 'image', mimeType: 'image/png', data: picture.toString('base64') }]);
    assert.match(prompt[0].text, /^Viết ngắn\.[^]*"required":\["text"\][^]*gấu "bông" 🧸$/);
    await until(() => calls('session/close').length);
    assert.equal(calls('authenticate').length, 0, 'that may open a page in the browser');
    assert.match(log.join('\n'), /gemini-helium-low has ended after \d+ ms with end_turn, 742 tokens read/);
  });

  test('an answer in a frame, or with words around it, counts as well', async (t) => {
    const { ask, set } = gemini(t);
    for (const write of ['fenced', 'talks']) { set({ write }); assert.equal(await ask(), 'voi, tròn và bóng', write); }
  });

  test('the models stand in another place in newer versions of the protocol', async (t) => {
    const { ask, calls } = gemini(t, { options: true });
    assert.equal(await ask(), 'voi, tròn và bóng');
    assert.deepEqual(calls('session/set_config_option').map(({ params: { configId, value } }) => [configId, value]), [['model', 'gemini-helium-low'], ['thought_level', 'low']]);
  });

  test('whatever goes wrong is told in a sentence of ours, and only its kind is written down', async (t) => {
    const { ask, set, log } = gemini(t);
    const told: Record<string, [kind: string, says: RegExp]> = {
      hurried: ['hurried', /hỏi dồn, hoặc không nhận câu này.*bỏ bớt skill/], filtered: ['refused', /không cho phép\. Đổi lời/], refusal: ['refused', /không cho phép\. Đổi lời/],
      closed: ['closed', /Google đã tắt Antigravity của tài khoản này.*Dùng khoá Gemini/], unverified: ['unverified', /xác minh tài khoản/], barred: ['forbidden', /tuổi, quốc gia hoặc gói của công ty/],
      busy: ['busy', /quá tải/], odd: ['strange', /^Gemini không viết được\. Thử lại/], prose: ['no JSON', /không đúng dạng/], other: ['no JSON', /không đúng dạng/], empty: ['nothing', /không viết gì cả/],
      half: ['unfinished', /chưa viết xong/], picture: ['pictures', /không nhận ảnh/], glitch: ['no model', /Bấm lại lần nữa/],
    };
    for (const [write, [kind, says]] of Object.entries(told)) {
      set({ write });
      const error = await why(ask('bí mật của Lan'));
      assert.deepEqual([error.kind, says.test(error.message)], [kind, true], `${write}: ${error.message}`);
      assert.equal(answerTo(error).status === UNLINKED, ['closed', 'unverified', 'barred'].includes(write), `${write}: only another account or a key helps there`);
      assert.doesNotMatch(error.message, /⚠|code \d|[A-Z]{4}/, write);
    }
    assert.doesNotMatch(log.join('\n'), /bí mật|Lan|account|quota|Requested/i);
    assert.match(log.join('\n'), /^gemini: no answer, hurried$/m);
  });

  test('one after the other, each in a conversation of its own', async (t) => {
    const { ask, calls, pids } = gemini(t, { delay: 60 });
    assert.deepEqual(await Promise.all(['một', 'hai', 'ba'].map((words) => ask(words))), ['một', 'hai', 'ba'].map((words) => `${words}, tròn và bóng`));
    const prompts = calls('session/prompt');
    assert.deepEqual([prompts.map(({ params }) => /(\S+)$/.exec(params.prompt[0].text)![1]), new Set(prompts.map(({ params }) => params.sessionId)).size, pids().length], [['một', 'hai', 'ba'], 3, 1]);
    assert.equal(calls('two at once').length, 0, 'a second one would only steer the first');
  });

  test('one that waits can be called off at once, and is never put', async (t) => {
    const { ask, calls, set } = gemini(t, { hold: true });
    const stop = new AbortController();
    const first = ask('một');
    const second = ask('hai', stop.signal);
    await until(() => calls('session/prompt').length);
    stop.abort(new Error('enough'));
    await assert.rejects(second, /enough/);
    set({ hold: false });
    assert.deepEqual([await first, await ask('ba'), calls('session/prompt').length], ['một, tròn và bóng', 'ba, tròn và bóng', 2]);
    await assert.rejects(ask('bốn', stop.signal), /enough/, 'and it does not begin at all');
  });

  test('given up it stops there too, the same program takes the next one, and nothing it still says about the first counts', async (t) => {
    const { ask, calls, set, pids, log } = gemini(t, { hold: true });
    const stop = new AbortController();
    const asking = ask('một', stop.signal);
    await until(() => calls('session/prompt').length);
    stop.abort(new Error('enough'));
    await assert.rejects(asking, /enough/);
    set({ hold: false, delay: 100 });
    assert.equal(await ask('hai'), 'hai, tròn và bóng');
    assert.deepEqual([calls('session/cancel').length, pids().length], [1, 1]);
    assert.doesNotMatch(log.join('\n'), /no answer/, 'that is no fault');
  });

  test('one that does not hear that it shall stop is ended, and a new one takes the next question', async (t) => {
    const { ask, calls, set, pids } = gemini(t, { hold: true, stubborn: true });
    const stop = new AbortController();
    const asking = ask('một', stop.signal);
    await until(() => calls('session/prompt').length);
    stop.abort(new Error('enough'));
    await assert.rejects(asking, /enough/);
    assert.ok(runs(pids()[0]!), 'whoever has given up does not wait until it has stopped');
    const next = ask('hai');
    await until(() => !runs(pids()[0]!));
    set({ hold: false, stubborn: false });
    assert.equal(await next, 'hai, tròn và bóng');
    assert.deepEqual([calls('session/cancel').length, pids().length], [1, 2]);
  });

  test('an answer that takes too long is not waited for', async (t) => {
    const { ask, calls } = gemini(t, { write: 'late' }, { times: { late: 100 } });
    const { kind, message } = await why(ask());
    assert.deepEqual([kind, message], ['late', 'Gemini trả lời quá lâu. Thử lại lần nữa.']);
    assert.equal(calls('session/cancel').length, 1);
    assert.equal(calls('session/prompt').length, 1, 'and it is not asked again by itself');
  });

  test('after a crash the next question goes to a new one', async (t) => {
    const { ask, set, pids, state } = gemini(t, { write: 'dead' });
    assert.equal((await why(ask())).message, 'Gemini vừa bị tắt giữa chừng. Thử lại lần nữa.');
    set({ write: 'well' });
    assert.equal(await state(), 'ready');
    assert.equal(await ask(), 'voi, tròn và bóng');
    assert.equal(pids().length, 2);
  });

  test('one that wants to use a tool is not our agent: it is ended, and nothing it says counts', async (t) => {
    // The tool of the first is never done. The second has its answer ready in the same moment.
    for (const write of ['tool', 'tooled']) {
      const { ask, pids, calls } = gemini(t, { write });
      assert.equal((await why(ask())).kind, 'tool', write);
      await until(() => !runs(pids()[0]!));
      assert.equal(calls('session/prompt').length, 1, `${write}: it is not asked again`);
    }
  });

  test('nobody allows it anything, and nobody reads a file for it', async (t) => {
    const { ask, calls } = gemini(t, { write: 'asks' });
    assert.equal(await ask(), 'voi, tròn và bóng');
    assert.deepEqual([calls('permission')[0]!.params, calls('file')[0]!.params.error.code], [{ outcome: { outcome: 'cancelled' } }, -32601]);
  });

  test('when nothing is left of the plan it says until when, and is not asked before that', async (t) => {
    const { ask, look, calls, set } = gemini(t, { write: 'spent' });
    const { message } = await why(ask());
    const { state, back } = await look();
    assert.deepEqual([state, message], ['spent', `Hết lượt Gemini của tài khoản này, có lại lúc ${clock(back!)}. Cần ngay thì chọn AI khác để viết.`]);
    const left = Date.parse(back!) - Date.now();
    assert.ok(left > 16_380_000 && left <= 16_413_000, `${left} ms`);
    set({ write: 'well' });
    assert.equal((await why(ask())).message, message);
    assert.equal(calls('session/prompt').length, 1);
  });

  test('a model that is gone makes way for another one, but only when the person presses again', async (t) => {
    const { ask, calls } = gemini(t, { gone: ['gemini-helium'] });
    assert.equal((await why(ask())).kind, 'no model');
    assert.equal(calls('session/prompt').length, 1);
    assert.equal(await ask(), 'voi, tròn và bóng');
    assert.deepEqual(calls('session/set_model').map(({ params }) => params.modelId), ['gemini-helium-low', 'gemini-4-hydrogen-low'], 'and not for the same one with more thinking');
  });

  test('nobody but a Gemini answers for Gemini, and none that has others work for it', async (t) => {
    const { ask, calls, set } = gemini(t, { models: ['claude-sonnet-5-5-low', 'gemini-pro-orchestrator-neon'] });
    assert.match((await why(ask())).message, /không có model Gemini nào/);
    assert.equal(calls('session/prompt').length, 0);
    set({ models: ['claude-sonnet-5-5-low', 'gemini-9-xenon-high', 'gemini-9-xenon-low'] });
    assert.equal(await ask(), 'voi, tròn và bóng');
    assert.equal(calls('session/set_model').at(-1)!.params.modelId, 'gemini-9-xenon-low', 'whatever they are called one day');
  });
});

suite('how it is', { concurrency: 6 }, () => {
  test('nothing starts by itself, several looks are one, and later ones start nothing anew', async (t) => {
    const { look, pids, calls, ask, log } = gemini(t);
    assert.deepEqual(pids(), []);
    const all = await Promise.all([look(), look(), look()]);
    assert.deepEqual(all, Array.from({ length: 3 }, (): Local => ({ state: 'ready', done: null, back: null, asked: null })));
    for (let n = 0; n < 5; n++) await look();
    assert.deepEqual([pids().length, calls('session/new').length, calls('authenticate').length], [1, 1, 0]);
    await ask();
    assert.deepEqual([pids().length, calls('session/new').length], [1, 1], 'the question goes into the conversation that the look has begun');
    await ask();
    assert.deepEqual(log.filter((line) => /^gemini: 1\.6\.4 is ready after \d+ ms with gemini-4-neon-high, .*gemini-helium-low, /.test(line)).length, 1, 'once for each start');
  });

  test('each state in which it cannot write has a name of its own, and whoever asks all the same hears what to do', async (t) => {
    const { state, set, ask, pids } = gemini(t);
    const says = async (scenario: object) => {
      set({ account: undefined, offline: undefined, version: undefined, start: undefined, ...scenario });
      const [now, { status, sentence }] = [await state(), answerTo(await why(ask()))];
      return [now, sentence, status];
    };
    assert.deepEqual(await says({ account: false }), ['out', 'Gemini cần bạn đăng nhập Google. Bấm “Cách nối Gemini…” để đăng nhập.', UNLINKED]);
    assert.deepEqual(await says({ offline: true }), ['offline', 'Chưa nối được với Gemini. Kiểm tra mạng rồi thử lại.', 502]);
    const before = pids().length;
    assert.deepEqual(await says({ version: '1.6.1' }), ['old', 'Chương trình Gemini trên máy này đã cũ. Bấm “Cách nối Gemini…” để tải bản mới.', UNLINKED]);
    assert.equal((await says({ version: 'editor' }))[0], 'missing', 'the editor of the same name is none');
    assert.equal(pids().length, before, 'and neither of them is started');
    set({ version: '1.10.0' });
    assert.equal(await state(), 'ready');
    const none = gemini(t, {}, { program: undefined });
    const { status, sentence } = answerTo(await why(none.ask()));
    assert.deepEqual([await none.state(), sentence, status], ['missing', 'Máy này chưa có Gemini. Bấm “Cách nối Gemini…” để tải về.', UNLINKED]);
  });

  test('whatever comes to light in an answer is known from then on', async (t) => {
    for (const [write, state] of [['out', 'out'], ['cut', 'offline'], ['retired', 'old']] as const) {
      const it = gemini(t, { write }, { times: { fresh: 60_000 } });
      assert.equal((await why(it.ask())).kind, state);
      assert.equal(await it.state(), state);
      await until(() => !runs(it.pids()[0]!));
    }
    const it = gemini(t, { write: 'retired' });
    await why(it.ask());
    assert.equal(await it.state(), 'old', 'it is the very one that Google does not take any more, whatever its number');
    it.set({ version: '1.6.5', write: 'well' });
    assert.equal(await it.state(), 'ready');
  });

  test('whoever tries again when the network is back hears how it is now, not how it was', async (t) => {
    const { state, set } = gemini(t, { offline: true });
    assert.equal(await state(), 'offline');
    set({ offline: false });
    assert.equal(await state(), 'ready');
    // Also when that took a while: a network that comes back tells so only once, and maybe in the middle of a look.
    const other = gemini(t, { offline: true, slow: true }, { times: { fresh: 300 } });
    const looking = other.state();
    await until(() => other.calls('session/new').length);
    await sleep(300);
    other.set({ slow: false });
    assert.equal(await looking, 'offline');
    other.set({ offline: false });
    assert.equal(await other.state(), 'ready');
  });

  test('a try that takes long is not answered with how it was before', async (t) => {
    const { state, set } = gemini(t, { offline: true }, { times: { soon: 300 } });
    await until(async () => await state() === 'offline');
    set({ offline: false, slow: true });
    assert.equal(await state(), 'looking', 'the page looks again then');
    set({ slow: false });
    await until(async () => await state() === 'ready');
  });

  test('what keeps Gemini from beginning is told, and not taken for a broken line', async (t) => {
    const { look, step, ask, folder, set } = gemini(t, { opens: 'busy' });
    assert.equal((await why(look())).message, 'Gemini đang quá tải. Đợi một lát rồi thử lại.');
    assert.equal((await step('open')).state, 'offline', 'no other state comes closer');
    set({ opens: undefined });
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'asked'), 'where a folder has to be');
    assert.equal((await why(ask())).message, 'Gemini không viết được. Thử lại lần nữa.');
    for (const isAsked of [true, false]) assert.equal(troubleOf(Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }), isAsked).message, 'Ổ đĩa đã đầy nên Gemini chưa viết được. Xoá bớt file trên máy rồi thử lại.');
  });

  test('a look that takes long says so and goes on, and does not disturb a question', async (t) => {
    const { state, set, ask, calls, pids } = gemini(t, { slow: true }, { times: { soon: 100 } });
    assert.equal(await state(), 'looking');
    const asking = ask();
    set({ slow: false, hold: true });
    await until(() => calls('session/prompt').length);
    assert.equal(await state(), 'ready');
    set({ hold: false });
    assert.equal(await asking, 'voi, tròn và bóng');
    assert.deepEqual([pids().length, calls('session/new').length], [1, 1]);
  });

  test('signing in: the page opens when the person presses, once more when they press again, and the end of it shows at the next look', async (t) => {
    const { state, step, calls, set, ask, pids } = gemini(t, { account: false });
    assert.equal(await state(), 'out');
    assert.equal(calls('browser').length, 0, 'a look never opens one');
    assert.equal((await step('signIn')).state, 'signing');
    await until(() => calls('browser').length === 1);
    const { status, sentence } = answerTo(await why(ask()));
    assert.deepEqual([await state(), sentence, status], ['signing', 'Đang chờ bạn đăng nhập Google trong trình duyệt. Xong rồi bấm lại.', UNLINKED]);
    assert.deepEqual(calls('authenticate')[0]!.params, { methodId: 'oauth-personal' });
    assert.equal((await step('signIn')).state, 'signing');
    await until(() => calls('browser').length === 2);
    await until(() => !runs(pids().at(-2)!));
    assert.equal(await state(), 'signing', 'the end of the first one is no news');
    set({ account: true });
    await until(async () => await state() === 'ready');
    assert.equal(await ask(), 'voi, tròn và bóng');
  });

  test('whoever is signed in already sees no page', async (t) => {
    const { step, state, calls } = gemini(t);
    await step('signIn');
    await until(async () => await state() === 'ready');
    assert.equal(calls('browser').length, 0);
  });

  test('signing in that comes to nothing: given up without a word, and any other reason is told once', async (t) => {
    const { step, look, set, state } = gemini(t, { account: false });
    const after = async (signIn: string): Promise<string> => {
      set({ signIn });
      await step('signIn');
      for (;;) { const now = await look().catch((error: Error) => error.message); if (typeof now === 'string') { assert.equal(await state(), 'out'); return now; } if (now.state !== 'signing') return now.state; await sleep(10); }
    };
    assert.equal(await after('stopped'), 'out');
    assert.match(await after('blind'), /^Chưa mở được trình duyệt/);
    assert.match(await after('closed'), /^Tài khoản Google này chưa dùng được Antigravity/);
    const alone = gemini(t, { account: false }, { times: { signing: 100 } });
    await alone.step('signIn');
    await until(async () => await alone.state() === 'out');
    await until(() => !runs(alone.pids()[0]!));
  });

  test('an account that Google does not let in makes room for another one, and until then nobody hears that Gemini is ready', async (t) => {
    const { ask, look, state, step, calls, set } = gemini(t, { account: 'công ty', write: 'barred' });
    const { message } = await why(ask());
    assert.match(message, /Đăng nhập tài khoản khác/);
    assert.equal((await why(look())).message, message, 'its program itself has nothing to say against it');
    assert.equal((await step('open')).state, 'out');
    await step('signIn');
    await until(() => calls('browser').length);
    assert.equal(calls('logout').length, 1, 'or the same account would be taken once more, without a page');
    set({ account: 'của mình', write: 'well' });
    await until(async () => await state() === 'ready');
    assert.equal(await ask(), 'voi, tròn và bóng');
  });

  test('nobody is signed out whose account Google has closed or wants to see verified: that would be of no help', async (t) => {
    for (const write of ['closed', 'unverified']) {
      const { ask, look, step, calls, set, state } = gemini(t, { write });
      const { message } = await why(ask());
      assert.equal((await why(look())).message, message);
      set({ write: 'well' });
      if (write === 'closed') { await step('signIn'); await until(async () => await state() === 'ready'); }
      assert.equal(await ask(), 'voi, tròn và bóng');
      assert.deepEqual([await state(), calls('logout').length, calls('browser').length], ['ready', 0, 0], write);
    }
  });

  test('steps that are not for Gemini change nothing', async (t) => {
    const { step, pids } = gemini(t);
    for (const one of ['join', 'open'] as LocalStep[]) assert.equal((await step(one)).state, 'looking');
    assert.deepEqual(pids(), []);
  });

  test('with nothing to do it ends and has its conversations removed, and it is there again when it is needed', async (t) => {
    const { ask, state, pids, calls, folder, log } = gemini(t, {}, { times: { idle: 80 } });
    await ask();
    await until(() => !runs(pids()[0]!));
    const { args } = await until(() => calls('clean')[0]?.params);
    assert.deepEqual(args, ['conversations', 'clean', '--yes', calls('session/prompt')[0]!.params.sessionId]);
    await until(() => !readdirSync(join(folder, 'asked')).length);
    assert.equal(log.at(-1), 'gemini: 1 conversation(s) removed');
    assert.deepEqual([await state(), pids().length], ['ready', 1], 'nobody has to start it for that');
    assert.equal(await ask(), 'voi, tròn và bóng');
  });

  test('conversations that were left behind go with the next ones, those of another board stay, and nothing else is ever named', async (t) => {
    const { ask, calls, folder, set, log } = gemini(t, { cleans: false }, { times: { idle: 50 } });
    const [old, older, fresh] = ['1', '2', '3'].map((sign) => `${sign.repeat(8)}-aaaa-4bbb-8ccc-${sign.repeat(12)}`) as [string, string, string];
    mkdirSync(join(folder, 'asked'), { recursive: true });
    for (const [name, hours] of [[old, 2], [older, 200], [fresh, 0], ['--older-than', 2], ['0f6f107f', 2]] as const) {
      const file = join(folder, 'asked', name);
      writeFileSync(file, '');
      utimesSync(file, Date.now() / 1000 - hours * 3600, Date.now() / 1000 - hours * 3600);
    }
    const named = (n: number): string[] => calls('clean')[n]!.params.args.slice(3).sort();
    const own = () => calls('session/prompt').map(({ params }) => params.sessionId as string);
    await ask();
    await until(() => log.at(-1) === 'gemini: 3 conversation(s) could not be removed');
    assert.deepEqual(named(0), [old, older, ...own()].sort());
    await until(() => !existsSync(join(folder, 'asked', older)));
    assert.ok(existsSync(join(folder, 'asked', old)), 'it is tried again the next time, but not for ever');
    set({ cleans: true });
    await ask();
    await until(() => log.at(-1) === 'gemini: 3 conversation(s) removed');
    assert.deepEqual(named(1), [old, ...own()].sort());
  });

  test('removing them leaves no helper of the person behind, and is not done before its time', { skip: process.platform === 'win32' && 'there only the time helps' }, async (t) => {
    const { ask, calls, set, pids, folder } = gemini(t, {}, { times: { idle: 50 } });
    await ask();
    set({ helper: true });
    await until(() => calls('clean').length);
    await until(() => !runs(calls('helper')[0]!.params.pid));
    const later = gemini(t, {}, { times: { idle: 50, kept: 60_000 } });
    await later.ask();
    await until(() => !runs(later.pids()[0]!));
    await sleep(100);
    assert.deepEqual([later.calls('clean').length, readdirSync(join(later.folder, 'asked')).length, readdirSync(join(folder, 'asked')).length, pids().length], [0, 1, 0, 1]);
  });

  test('when it ends by itself, idle or in a crash, what it has started for the person does not stay behind', { skip: process.platform === 'win32' && 'there nobody knows any more what belonged to it' }, async (t) => {
    const { ask, calls, set } = gemini(t, { helper: true }, { times: { idle: 50, kept: 60_000 } });
    const helper = (n: number) => until(() => calls('helper')[n]?.params.pid as number | undefined);
    await ask();
    await until(async () => !runs(await helper(0)));
    set({ write: 'dead' });
    await why(ask());
    await until(async () => !runs(await helper(1)));
  });

  test('conversations are not removed as long as another program of ours runs, and then all of them are', async (t) => {
    const { ask, calls, set, pids, state } = gemini(t, { write: 'dead' }, { times: { idle: 300, settle: 50 } });
    await why(ask());
    set({ write: 'well' });
    await ask();
    await until(() => !runs(pids()[1]!));
    await until(() => calls('clean').length);
    assert.deepEqual(calls('clean').map(({ params: { args } }) => args.slice(3).sort()), [calls('session/prompt').map(({ params }) => params.sessionId).sort()]);
    assert.equal(await state(), 'ready');
  });

  test('whoever closes the program does not wait for one that is still starting, or that does not want to end', async (t) => {
    for (const scenario of [{ deaf: true }, { stubborn: true, helper: true }]) {
      const { look, stop, pids, calls } = gemini(t, scenario);
      const looking = look().catch(() => undefined);
      await until(() => calls('initialize').length);
      if ('helper' in scenario) await looking;
      const start = Date.now();
      await stop();
      assert.ok(Date.now() - start < 4000, `${JSON.stringify(scenario)}: ${Date.now() - start} ms`);
      const helpers = calls('helper').map(({ params }) => params.pid as number);
      assert.equal(helpers.length, 'helper' in scenario ? 1 : 0);
      await until(() => ![...pids(), ...helpers].some(runs));
      await looking;
      assert.equal(pids().length, 1, 'and no other one is started');
    }
  });
});

suite('where it is, and getting it', { concurrency: 6 }, () => {
  /** A machine without it, and the web. */
  function shop(t: TestContext, google: Partial<Google> = {}) {
    const { path, set } = codex(t);
    const folder = join(tempFolder(t), 'program');
    const web = fakeGoogle({ program: Buffer.from('no program'), ...google });
    const programs = createPrograms({ folder, home: tempFolder(t), fetch: web.fetch });
    const percents: number[] = [];
    return { path, set, folder, web, programs, percents, get: (signal = go) => programs.get((percent) => { percents.push(percent); }, signal) };
  }
  const copies = (folder: string) => (existsSync(folder) ? readdirSync(folder).filter((name) => name !== 'program.json') : []);
  const real = (t: TestContext) => programFor(codex(t).path);

  test('in the folders for programs first, then where Google and the shops of the systems put it', () => {
    const PATH = ['/a', '/b'].join(delimiter);
    assert.deepEqual(foldersFor(undefined, 'darwin', { PATH }).map((path) => path.replaceAll('\\', '/')).filter((path) => !path.endsWith('/.local/bin')), ['/a', '/b', '/opt/homebrew/bin', '/usr/local/bin']);
    assert.deepEqual(foldersFor(undefined, 'win32', { PATH, LOCALAPPDATA: 'L' }), ['/a', '/b', join('L', 'agy/bin'), join('L', 'Microsoft/WinGet/Links')]);
    assert.deepEqual([foldersFor('H', 'darwin', { PATH }), foldersFor('H', 'win32', { PATH, LOCALAPPDATA: 'L' })[0]], [[join('H', '.local/bin')], join('H', 'AppData/Local', 'agy/bin')], 'with a made-up home nothing of this machine counts');
  });

  test('versions are numbers, and the editor of the same name has none', async (t) => {
    assert.deepEqual([['1.6.10', '1.6.2'], ['1.6.2', '1.6.2'], ['2.0.0', '1.99.99'], ['1.6.1', '1.6.2'], ['1.5.32', '1.6.2']].map(([a, b]) => isAtLeast(a!, b!)), [true, true, true, false, false]);
    const { path, set } = codex(t);
    const told = async (version: string) => { set({ version }); return versionOf([process.execPath, join(import.meta.dirname, '../../dev/fake-agy.mjs'), path]); };
    assert.deepEqual([await told('1.6.4'), await told('agy version 1.6.4'), await told('v1.7.0-preview.1'), await told('editor'), await told('no number')], ['1.6.4', '1.6.4', '1.7.0', null, null]);
    assert.equal(await versionOf([join(tempFolder(t), 'nothing')]), null);
  });

  test('the file of Google is fetched, checked, and kept whole', async (t) => {
    const { get, folder, programs, web, percents } = shop(t, { program: real(t) });
    assert.deepEqual(await programs.find(), { all: [], isOld: false });
    await get();
    assert.match(web.asked.join(' '), /^https:\/\/cdn\.agentclientprotocol\.com\/registry\/v1\/latest\/registry\.json https:\/\/storage\.googleapis\.com\/antigravity-public\/\S+$/);
    assert.deepEqual([percents, percents.every((one) => one <= 99)], [[...percents].sort((a, b) => a - b), true]);
    const { all: [agy] } = await programs.find();
    assert.deepEqual([agy!.args, agy!.version, agy!.isOurs, agy!.program[0].startsWith(join(folder, '1.6.4-'))], [['acp', '--process-per-session'], '1.6.4', true, true], 'as the list has said');
    assert.equal(tree(folder).length, 2, 'the program, and the note where it is');
  });

  test('why it cannot be had is told in a sentence, and nothing of it is left', async (t) => {
    const at = (archive: string) => (build: Build) => { build.archive = archive; };
    const ways: [kind: string, google: Partial<Google>, asks: number][] = [
      ['offline', { way: 'gone' }, 2], ['offline', { way: 'cut' }, 2], ['spoilt', { change: (build) => { build.sha256 = 'a'.repeat(64); } }, 2], ['does not run', {}, 2],
      ['no newer', { version: '1.6.1' }, 1], ['no file', { change: (_, entry: Entry) => { entry.distribution.binary = {}; } }, 1], ['moved', { change: (_, entry) => { entry.id = 'gone'; } }, 1],
      ...['http://storage.googleapis.com/antigravity-public/a', 'https://storage.googleapis.com.example.test/antigravity-public/a', 'https://lan@storage.googleapis.com/antigravity-public/a',
        'https://storage.googleapis.com/antigravity-public/../other/a', 'https://storage.googleapis.com/other/antigravity-public/a', 'file:///antigravity-public/a', 'a'].map((archive): [string, Partial<Google>, number] => ['moved', { change: at(archive) }, 1]),
      ...[{ sha256: '' }, { cmd: '../../bin/sh' }, { cmd: '/bin/sh' }, { cmd: '' }, { args: ['-p', 'x'] }, { args: ['acp', '--dangerously-skip-permissions'] }, { args: ['acp', '--log-file', '/Users/lan/.zshrc'] }, { args: ['acp', '--log-file=../../keys.json'] }, { args: null }].map((other): [string, Partial<Google>, number] => ['moved', { change: (build) => { Object.assign(build, other); } }, 1]),
    ];
    for (const [kind, google, asks] of ways) {
      const { get, folder, web, programs } = shop(t, google);
      const error = await why(get());
      const which = `${kind}: ${google.way ?? google.version ?? google.change}`;
      assert.deepEqual([error.kind, web.asked.length, copies(folder)], [kind, asks, []], which);
      assert.doesNotMatch(error.message, /https?:|undefined/, which);
      assert.deepEqual((await programs.find()).all, [], which);
    }
    for (const web of [async () => { throw new TypeError('fetch failed'); }, async () => new Response('no', { status: 503 }), async () => new Response('<h1>Chào mừng đến khách sạn</h1>')]) {
      const alone = createPrograms({ folder: join(tempFolder(t), 'program'), home: tempFolder(t), fetch: web });
      assert.equal((await why(alone.get(() => {}, go))).message, 'Chưa tải được Gemini từ Google. Kiểm tra mạng rồi bấm tải lại.');
    }
  });

  test('a new copy takes the place of an older one, and what somebody else is still fetching is left alone', async (t) => {
    const { get, folder, programs } = shop(t, { program: real(t) });
    const put = (name: string, hours: number) => {
      const [path, file] = [join(folder, name), join(folder, name, 'antigravity')];
      mkdirSync(path, { recursive: true });
      writeFileSync(file, 'x', { mode: 0o755 });
      for (const one of [file, path]) utimesSync(one, Date.now() / 1000 - hours * 3600, Date.now() / 1000 - hours * 3600);
    };
    put('1.6.3-older', 500); put('1.6.4-brokenoff', 3); put('1.6.4-elsewhere', 0);
    writeFileSync(join(folder, 'program.json'), JSON.stringify({ version: '1.6.3', path: ['1.6.3-older', 'antigravity'], args: ['acp'] }));
    assert.equal((await programs.find()).all[0]!.version, '1.6.3');
    await until(() => !existsSync(join(folder, '1.6.4-brokenoff')));
    await get();
    const { all } = await programs.find();
    assert.deepEqual([all.map(({ version }) => version), copies(folder).filter((name) => /older|elsewhere/.test(name)), copies(folder).length], [['1.6.4'], ['1.6.4-elsewhere'], 2]);
  });

  test('two boards that fetch at the same time do not meet, and one copy stays', async (t) => {
    let there = 0;
    let both = () => {};
    const met = new Promise<void>((done) => { both = done; });
    const program = real(t);
    const { fetch, folder } = { ...shop(t), fetch: fakeGoogle({ program, half: async () => { if (++there === 2) both(); await met; } }).fetch };
    const boards = [1, 2].map(() => createPrograms({ folder, home: tempFolder(t), fetch }));
    await Promise.all(boards.map((one) => one.get(() => {}, go)));
    const found = await Promise.all(boards.map((one) => one.find()));
    assert.equal(found[0]!.all.length, 1);
    assert.deepEqual(found[0], found[1]);
    // When both are done in the same moment neither sees the other: then one lies there until it has rested for an hour.
    assert.ok(copies(folder).length <= 2);
  });

  test('from nothing to an answer: a press fetches it, a page watches, and it is asked', { skip: NO_CHAIN }, async (t) => {
    const { path, set } = codex(t, { account: false });
    let goOn = () => {};
    const half = new Promise<void>((done) => { goOn = done; });
    const { fetch, asked: web } = fakeGoogle({ program: programFor(path), half: () => half });
    const { look, step, state, ask } = gemini(t, {}, { program: undefined, fetch });
    assert.equal(await state(), 'missing');
    assert.deepEqual(web, [], 'nothing is fetched without a press');
    assert.deepEqual(await step('get'), { state: 'getting', done: 0, back: null, asked: null });
    const { done } = await until(async () => { const now = await look(); return now.done && now.done > 30 ? now : null; });
    assert.ok(done! < 60, `${done} percent`);
    assert.deepEqual([(await step('get')).state, web.length, (await why(ask())).message], ['getting', 2, 'Đang tải Gemini về máy này. Tải xong rồi bấm lại.'], 'a second press fetches nothing more');
    goOn();
    await until(async () => await state() === 'out');
    await step('signIn');
    set({ account: true });
    await until(async () => await state() === 'ready');
    assert.equal(await ask(), 'voi, tròn và bóng');
    const { args, env } = asked(path).find(({ method }) => method === 'start')!.params;
    assert.deepEqual([args, env.includes('AGY_CLI_DISABLE_AUTO_UPDATE'), env.includes('GEMINI_API_KEY')], [['acp', '--process-per-session', '--agent', 'asset-board-writer', '--disable-telemetry'], true, false]);
  });

  test('the own one of the person comes first when it is new enough', { skip: NO_CHAIN }, async (t) => {
    const { path, set } = codex(t);
    const [folder, home] = [join(tempFolder(t), 'program'), tempFolder(t)];
    const programs = createPrograms({ folder, home, fetch: fakeGoogle({ program: real(t) }).fetch });
    mkdirSync(join(home, '.local/bin'), { recursive: true });
    writeFileSync(join(home, '.local/bin/agy'), programFor(path), { mode: 0o755 });
    set({ version: '1.6.1' });
    assert.deepEqual(await programs.find(), { all: [], isOld: true });
    await programs.get(() => {}, go);
    assert.deepEqual((await programs.find()).all.map(({ isOurs }) => isOurs), [true]);
    set({ version: '1.6.9' });
    assert.deepEqual((await programs.find()).all.map(({ isOurs, version }) => [isOurs, version]), [[false, '1.6.9'], [true, '1.6.4']]);
    programs.retire('1.6.4');
    assert.deepEqual((await programs.find()).all.map(({ version }) => version), ['1.6.9']);
  });

  test('one that does not hold out makes way for a copy of Google, and when that one does not either only a key is left', { skip: NO_CHAIN }, async (t) => {
    const [theirs, googles, home] = [codex(t, { opens: 'dead' }), codex(t), tempFolder(t)];
    mkdirSync(join(home, '.local/bin'), { recursive: true });
    writeFileSync(join(home, '.local/bin/agy'), programFor(theirs.path), { mode: 0o755 });
    const { look, step, state, ask, log } = gemini(t, {}, { program: undefined, home, fetch: fakeGoogle({ program: programFor(googles.path) }).fetch, times: { idle: 50 } });
    const starts = (path: string) => asked(path).filter(({ method }) => method === 'start').length;
    for (const start of [undefined, 'fails']) {
      theirs.set({ start });
      assert.match((await why(look())).message, /không khởi động được.*tải bản mới.*vẫn vậy thì dùng khoá Gemini/);
      assert.equal((await step('open')).state, 'old', 'the window offers a new copy then');
    }
    theirs.set({ start: undefined });
    await step('get');
    await until(async () => await state() === 'ready');
    const before = starts(theirs.path);
    assert.equal(await ask(), 'voi, tròn và bóng');
    await until(() => log.at(-1)?.endsWith('removed'));
    assert.deepEqual([await ask(), starts(googles.path), starts(theirs.path)], ['voi, tròn và bóng', 2, before], 'the one that ends is not tried again as long as there is another');
    googles.set({ opens: 'dead' });
    assert.equal((await why(ask())).kind, 'gone');
    const { status, sentence } = answerTo(await why(ask()));
    assert.deepEqual([status, /không khởi động được.*dùng khoá Gemini/.test(sentence)], [UNLINKED, true]);
    googles.set({ opens: undefined });
    assert.equal(await ask(), 'voi, tròn và bóng', 'each gets another chance with the next press');
  });

  test('a fetch that fails is told once, and then it is missing as before', async (t) => {
    const { look, step, state } = gemini(t, {}, { program: undefined, fetch: fakeGoogle({ program: Buffer.from('x'), way: 'cut' }).fetch });
    await step('get');
    const message = await until(() => look().then(() => null, (error: Error) => error.message));
    assert.equal(message, 'Chưa tải được Gemini từ Google. Kiểm tra mạng rồi bấm tải lại.');
    assert.equal(await state(), 'missing');
  });

  test('whoever closes the program in the middle of it leaves nothing behind', async (t) => {
    let isHalf = false;
    const { step, stop, folder } = gemini(t, {}, { program: undefined, fetch: fakeGoogle({ program: Buffer.alloc(1000), half: async () => { isHalf = true; await sleep(100); } }).fetch });
    await step('get');
    await until(() => isHalf);
    await stop();
    assert.deepEqual(copies(join(folder, 'program')), []);
  });
});

// Not in a suite: the clock is that of all tests.
test('whoever has heard why it came to nothing hears right after it how it is, and nothing is started for that', async (t) => {
  const { step, look, state, pids, log } = gemini(t, { account: false, signIn: 'blind' }, { times: { fresh: 1000 } });
  await step('signIn');
  await until(() => log.at(-1)?.startsWith('gemini: no sign-in'));
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 2000 });
  assert.match((await why(look())).message, /^Chưa mở được trình duyệt/);
  assert.deepEqual([await state(), pids().length], ['out', 1]);
});

test('whoever has taken a larger plan does not wait for days until the old one goes on: after ten minutes a press asks again', async (t) => {
  const { ask, calls, set } = gemini(t, { write: 'spent' });
  assert.equal((await why(ask())).kind, 'spent');
  set({ write: 'well' });
  const start = Date.now();
  t.mock.timers.enable({ apis: ['Date'], now: start + 540_000 });
  assert.equal((await why(ask())).kind, 'spent');
  assert.equal(calls('session/prompt').length, 1);
  t.mock.timers.setTime(start + 660_000);
  assert.equal(await ask(), 'voi, tròn và bóng');
});

test('from the page: Gemini on this machine writes with the pictures and the style, and what is wrong comes back as a sentence', async (t) => {
  const { path, set } = codex(t, { account: false });
  const [folder, home] = [tempFolder(t), tempFolder(t)];
  const server = await serve(t, undefined, { writers: { folder, home, fetch: nowhere, agy: [process.execPath, join(import.meta.dirname, '../../dev/fake-agy.mjs'), path] } });
  const page = pageOf(server);
  await page.ok('PUT', '/api/styles/mem-abcd', { format: 1, id: 'mem-abcd', name: 'Mềm', rules: 'soft pastel', refs: ['a.png'] });
  const { slug } = await page.create('Đồ chơi', 'mem-abcd');
  await page.ok('PUT', '/api/styles/mem-abcd/refs/a.png', png());
  await page.ok('PUT', `/api/boards/${slug}/thumbs/v1.png`, png());
  await page.ok('PUT', `/api/boards/${slug}/items`, [item('Gấu bông', { id: 'gau', note: 'nâu', variants: [variant('v1')] }), item('Voi', { id: 'voi' })]);
  const calls = (method: string) => asked(path).filter((line) => line.method === method);
  const write = (wish: Wish) => page.call('POST', `/api/boards/${slug}/write`, { by: 'gemini', wish });
  const words: Wish = { kind: 'words', words: 'thêm nơ đỏ', pictures: ['v1'], together: false };
  const here = () => page.ok<Local>('GET', '/api/writers/gemini/here');

  assert.match((await write(words)).json.error, /^Chưa nối với AI này/);
  assert.deepEqual(asked(path), [], 'nobody has said yet that it shall be this one');
  assert.deepEqual((await page.ok<unknown[]>('PUT', '/api/writers/gemini', { way: 'here' }))[0], { id: 'gemini', way: 'here', key: null });
  assert.equal((await here()).state, 'out');
  const no = await write(words);
  assert.deepEqual([no.status, no.json.error], [424, 'Gemini cần bạn đăng nhập Google. Bấm “Cách nối Gemini…” để đăng nhập.'], 'the page offers the window for that by the number');
  assert.equal((await page.ok<Local>('POST', '/api/writers/gemini/here', { step: 'signIn' })).state, 'signing');
  set({ account: true });
  await until(async () => (await here()).state === 'ready');
  assert.deepEqual((await write(words)).json, { kind: 'words', text: 'thêm nơ đỏ, tròn và bóng', lent: 0 });
  const { prompt } = calls('session/prompt')[0]!.params;
  assert.deepEqual(prompt.map(({ type }: { type: string }) => type), ['text', 'image', 'image'], 'the bear, and the picture of the style');
  assert.match(prompt[0].text, /soft pastel[^]*Gấu bông, nâu[^]*thêm nơ đỏ$/);
  assert.deepEqual((await write({ kind: 'notes', items: ['gau', 'voi'] })).json, { kind: 'notes', notes: [{ id: 'gau', note: 'nâu, tròn và bóng' }, { id: 'voi', note: 'voi, tròn và bóng' }], lent: 0 });

  // A page that goes away does not leave it writing.
  set({ hold: true });
  const leave = new AbortController();
  const asking = fetch(`${server.origin}/api/boards/${slug}/write`, { method: 'POST', headers: { authorization: `Bearer ${server.token}` }, body: JSON.stringify({ by: 'gemini', wish: words }), signal: leave.signal });
  asking.catch(() => undefined);
  await until(() => calls('session/prompt').length === 3);
  leave.abort();
  await until(() => calls('session/cancel').length);

  const [pid] = calls('start').slice(-1).map((line) => line.pid);
  await server.stop();
  await until(() => !runs(pid!));
});
