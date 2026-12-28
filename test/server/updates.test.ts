/** New versions of this app: what counts as one, whom it is believed from, how it is fetched, and that whatever goes wrong the version that is there goes on. */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { suite, test, type TestContext } from 'node:test';
import { aboutOf, fakeUpdates, newKeys, signed } from '../../dev/fake-updates.mjs';
import type { Update } from '../../src/shared/types.ts';
import { BEGUN, createUpdates, isNewer, MOST, nameOf, readLatest, type UpdatesOptions } from '../../src/server/updates.ts';
import { later, sleep, tempFolder, until } from './help.ts';

const OWN = '0.5.0';
const NEXT = '0.6.0';
const { key, privateKey } = newKeys();
/** Large enough to come in several pieces. */
const FILE = Buffer.alloc(300_000, 'Asset Board ');
/** Never by itself, unless a test wants that. */
const TIMES = { first: 60_000, every: 60_000, again: 60_000, quiet: 5000 };
const NO_ANSWER = /Chưa nối được tới nơi phát hành/;
const NOT_OURS = /Tin về bản mới không đúng là của nhóm làm Asset Board/;

async function begin(t: TestContext, { folder = join(tempFolder(t), 'updates'), about = aboutOf(NEXT, FILE), ...more }: Partial<UpdatesOptions> & { about?: any } = {}) {
  const web = await fakeUpdates();
  later(t, () => web.stop());
  web.latest = signed(about, privateKey);
  web.files.set(nameOf(about.version, 'mac'), FILE);
  const [failures, opened, lines, all]: [unknown[], string[], string[], Update[]] = [[], [], [], []];
  const installed: string[] = [];
  const start = (patch: Partial<UpdatesOptions> = {}) => {
    const updates = createUpdates({
      version: OWN, system: 'mac', systemVersion: '15.3', address: web.address, keys: [key], folder, fetch, openAddress: (address) => { opened.push(address); },
      where: async () => ({ obstacle: null, isMoving: false }), install: async (file, _version, begun) => { begun(); installed.push(file); return true; },
      log: (line) => { lines.push(line); }, failed: (error) => { failures.push(error); }, times: TIMES, ...more, ...patch,
    });
    updates.listen((update) => { all.push(update); });
    later(t, updates.stop);
    return updates;
  };
  const updates = start();
  const comes = (state: Update['state'], of = updates) => until(() => of.state().state === state);
  /** Asks, and waits for what comes of it. */
  const look = async (of = updates) => { of.step('look'); await until(() => { const { state, trouble, isByHand } = of.state(); return state !== 'looking' && (state !== 'none' || trouble !== null || isByHand || web.latest === null || !isNewer(about.version, OWN)); }); await sleep(20); return of.state(); };
  const get = async () => { await look(); updates.step('get'); await until(() => updates.state().state !== 'getting'); return updates.state(); };
  return { web, updates, start, comes, look, get, folder, failures, opened, lines, all, installed, inside: () => (existsSync(folder) ? readdirSync(folder).sort() : []) };
}

suite('updates', { concurrency: true }, () => {
  test('three numbers are compared as numbers, and whatever else stands there is never newer', () => {
    for (const [one, other] of [['0.10.0', '0.9.0'], ['1.0.0', '0.99.99'], ['0.5.1', '0.5.0']] as const) assert.deepEqual([isNewer(one, other), isNewer(other, one), isNewer(one, one)], [true, false, false], one);
    for (const one of ['', '0.6', '0.6.0-beta', 'v0.6.0', '0.6.0.1', '../0.6.0', '99999.0.0', '0.6.x']) assert.equal(isNewer(one, '0.5.0'), false, one);
    assert.equal(isNewer('0.6.0', 'x'), false);
  });

  test('latest.json counts only with a signature of one of the known keys over just these letters', () => {
    const about = aboutOf(NEXT, FILE);
    const [other, text] = [newKeys(), signed(about, privateKey)];
    assert.equal(readLatest(text, [key]).version, NEXT);
    assert.equal(readLatest(text, [other.key, key]).version, NEXT, 'while a key is replaced both are known');
    assert.equal(readLatest(signed(about, other.privateKey, privateKey), [key]).version, NEXT, 'and both have signed');
    const { signed: words, signatures } = JSON.parse(text) as { signed: string; signatures: string[] };
    const wrong = { 'a changed letter': { signed: words.replace(NEXT, '0.7.0'), signatures }, 'another key': JSON.parse(signed(about, other.privateKey)), 'no signature': { signed: words, signatures: [] },
      'none at all': { signed: words }, 'no list': { signed: words, signatures: signatures[0] }, 'rubbish': { signed: words, signatures: ['x', 5, null] }, 'something else': { message: 'Not Found' }, 'null': null };
    for (const [what, whole] of Object.entries(wrong)) assert.throws(() => readLatest(JSON.stringify(whole), [key]), NOT_OURS, what);
    assert.throws(() => readLatest(text, []), NOT_OURS, 'without a key nobody is believed');
  });

  test('what is signed is looked at all the same: whose it is, its shape and its limits', () => {
    const read = (change: object) => readLatest(signed(aboutOf(NEXT, FILE, change), privateKey), [key]);
    const { files } = aboutOf(NEXT, FILE);
    const news = (lines: unknown) => ({ news: [{ version: NEXT, lines }] });
    const wrong = [{ app: 'another' }, { format: 0 }, { format: '1' }, { version: '0.6' }, { version: '0.6.0/../..' }, { files: { mac: files.mac } }, { files: null }, { files: { ...files, mac: { ...files.mac, size: 0 } } },
      { files: { ...files, mac: { ...files.mac, size: MOST.installer + 1 } } }, { files: { ...files, windows: { ...files.windows, sha256: 'abc' } } }, { files: { ...files, mac: { ...files.mac, least: 'Sequoia' } } },
      { news: null }, news('một dòng'), news([5]), news(['']), news(['x'.repeat(MOST.letters + 1)]), news(Array(MOST.lines + 1).fill('x')), { news: Array(MOST.versions + 1).fill({ version: NEXT, lines: [] }) }];
    for (const change of wrong) assert.throws(() => read(change), NOT_OURS, JSON.stringify(change).slice(0, 80));
    assert.throws(() => readLatest(signed('no JSON', privateKey), [key]), NOT_OURS);
    assert.throws(() => read({ more: 'x'.repeat(MOST.file) }), NOT_OURS, 'too long');
    assert.deepEqual(read(news(['ữ'.repeat(MOST.letters)])).news[0]!.lines[0]!.length, MOST.letters);
    assert.throws(() => readLatest('<!DOCTYPE html>', [key]), NO_ANSWER);
    // A later format may have changed all but the number of the version.
    const { version, files: none } = readLatest(signed({ app: 'asset-board', format: 2, version: '1.0.0', parts: [] }, privateKey), [key]);
    assert.deepEqual([version, none], ['1.0.0', null]);
  });

  test('only a version above this one is told, with what every version above this one has brought', async (t) => {
    const lines = ['Một.', 'Hai.'];
    const about = aboutOf('0.10.0', FILE, { news: ['0.10.0', '0.9.0', '0.5.1', '0.5.0', '0.4.0'].map((version) => ({ version, lines })) });
    const { updates, look, web, all, failures } = await begin(t, { about });
    assert.deepEqual([updates.state().state, updates.state().next, updates.state().trouble], ['none', null, null]);
    const { state, next, trouble, isByHand } = await look();
    assert.deepEqual([state, next!.version, next!.size, trouble, isByHand], ['there', '0.10.0', FILE.length, null, false]);
    assert.deepEqual(next!.news, ['0.10.0', '0.9.0', '0.5.1'].map((version) => ({ version, lines })));
    assert.deepEqual(all.map((one) => one.state), ['looking', 'there']);
    // The release was taken back, or somebody holds an old answer against us: there is no way down.
    for (const version of [OWN, '0.4.0', '0.0.1']) {
      web.latest = signed(aboutOf(version, FILE), privateKey);
      updates.step('look');
      await until(() => updates.state().state === 'none');
      assert.deepEqual([updates.state().next, updates.state().trouble], [null, null], version);
      web.latest = signed(about, privateKey);
      await look();
    }
    assert.deepEqual(failures, []);
  });

  test('a look by itself says nothing when it comes to nothing, and one that was asked for says why', async (t) => {
    const { web, updates, start, look, failures, comes } = await begin(t);
    const good = web.latest!;
    const by = async (what: string, sentence: RegExp, isOurFault: boolean) => {
      failures.length = 0;
      const alone = start({ times: { ...TIMES, first: 1 } });
      const calls = web.asked.length;
      alone.start();
      await until(() => web.asked.length > calls && alone.state().state === 'none');
      await sleep(40);
      assert.deepEqual([alone.state().state, alone.state().trouble], ['none', null], `${what}, by itself`);
      alone.stop();
      const { state, trouble } = await look();
      assert.equal(state, 'none', what);
      assert.match(trouble!, sentence, what);
      assert.equal(failures.length, isOurFault ? 2 : 0, `${what}: who hears of it`);
    };
    for (const trouble of ['no line', 'html', 'busy'] as const) { web.trouble = trouble; await by(trouble, NO_ANSWER, false); }
    web.trouble = null;
    web.latest = signed(aboutOf(NEXT, FILE), newKeys().privateKey);
    await by('signature', NOT_OURS, true);
    web.latest = null;
    updates.step('look');
    await until(() => updates.state().trouble === null && updates.state().state === 'none');
    assert.deepEqual([updates.state().next, failures.length], [null, 2], 'a release that says nothing about itself is none');
    web.latest = good;
    updates.step('look');
    await comes('there');
  });

  test('what is known stays when a look comes to nothing, and nothing blinks meanwhile', async (t) => {
    const { web, updates, look, all } = await begin(t);
    await look();
    all.length = 0;
    web.trouble = 'busy';
    updates.step('look');
    await until(() => updates.state().trouble);
    assert.deepEqual([updates.state().state, updates.state().next!.version], ['there', NEXT]);
    web.trouble = null;
    updates.step('look');
    await until(() => !updates.state().trouble);
    assert.deepEqual([...new Set(all.map(({ state }) => state))], ['there']);
  });

  test('it looks by itself after a while and again and again, sooner after a look that failed, and never once it was stopped', async (t) => {
    const { web, start } = await begin(t, { times: { ...TIMES, first: 30, every: 60_000, again: 30 } });
    const updates = start();
    web.trouble = 'busy';
    updates.start();
    assert.equal(web.asked.length, 0, 'the first moments belong to the board');
    await until(() => web.asked.length >= 3);
    web.trouble = null;
    await until(() => updates.state().state === 'there');
    const calls = web.asked.length;
    await sleep(150);
    assert.equal(web.asked.length, calls, 'all is well: not again so soon');
    updates.stop();
    updates.step('look');
    await sleep(50);
    assert.equal(web.asked.length, calls);
  });

  test('a version this one does not understand, or this machine cannot run, is for the person to fetch', async (t) => {
    const by = async (about: any, more: Partial<UpdatesOptions> = {}) => {
      const { updates, look, web } = await begin(t, { about, ...more });
      const { state, isByHand, trouble, next } = await look();
      assert.deepEqual([state, isByHand, next!.version], ['there', true, about.version]);
      updates.step('get');
      await sleep(30);
      assert.deepEqual([updates.state().state, web.asked.length], ['there', 1], 'nothing is fetched');
      web.trouble = 'busy';
      updates.step('look');
      await until(() => web.asked.length === 2);
      await sleep(30);
      assert.equal(updates.state().trouble, trouble, 'and why does not change while nobody answers');
      return trouble!;
    };
    const { files } = aboutOf(NEXT, FILE);
    const needs = (least: string) => aboutOf(NEXT, FILE, { files: { mac: { ...files.mac, least }, windows: { ...files.windows, least } } });
    assert.match(await by({ app: 'asset-board', format: 2, version: '1.0.0' }), /^Bản này không tự lên bản mới được nữa\. Tải bộ cài ở trang tải về/);
    assert.equal(await by(needs('16.0')), 'Bản mới cần macOS 16 trở lên. Máy này vẫn dùng tiếp bản đang có được.');
    assert.match(await by(needs('15.4')), /^Bản mới cần macOS 15\.4 trở lên/);
    assert.equal(await by(needs('10.0.22000'), { system: 'windows', systemVersion: '10.0.19045' }), 'Bản mới cần Windows mới hơn. Máy này vẫn dùng tiếp bản đang có được.');
    const { look } = await begin(t, { about: needs('15.3.0') });
    assert.equal((await look()).isByHand, false, 'just this one will do');
  });

  test('it is fetched once however often somebody presses, through the detour of GitHub, and every percent is told once', async (t) => {
    const { web, updates, look, comes, all, folder, inside } = await begin(t);
    await look();
    for (let n = 0; n < 3; n++) updates.step('get');
    assert.equal(updates.state().state, 'getting', 'at once');
    updates.step('look');
    updates.step('install');
    await comes('ready');
    const name = nameOf(NEXT, 'mac');
    assert.deepEqual(web.asked, ['/releases/latest/download/latest.json', `/releases/download/v${NEXT}/${name}`, `/assets/${name}`]);
    assert.deepEqual([inside(), readFileSync(join(folder, name)).equals(FILE), updates.state().done], [[name], true, null]);
    const told = all.filter(({ state }) => state === 'getting').map(({ done }) => done!);
    assert.deepEqual([told, new Set(told).size], [[...told].sort((a, b) => a - b), told.length]);
    assert.equal(told.at(-1), 100);
  });

  test('a file that is not the signed one, that is longer or breaks off never stands ready, and nothing of it stays', async (t) => {
    const spoilt = /^File tải về không đúng bản của nhóm làm app nên đã xoá/;
    const cut = /^Đang tải thì mất kết nối/;
    const other = Buffer.from(FILE);
    other[FILE.length - 1]! ^= 1;
    const one = await begin(t);
    const { web, updates, comes, all } = one;
    const name = nameOf(NEXT, 'mac');
    const by = async (sentence: RegExp, what: string, { get, inside } = one) => {
      const { state, trouble, done, isByHand } = await get();
      assert.deepEqual([state, done, isByHand, inside()], ['there', null, false, []], what);
      assert.match(trouble!, sentence, what);
    };
    for (const [what, file] of [['other bytes', other], ['longer', Buffer.concat([FILE, FILE])], ['shorter', FILE.subarray(0, 1000)]] as const) { web.files.set(name, file); await by(spoilt, what); }
    web.files.set(name, FILE);
    web.trouble = 'cut';
    await by(cut, 'cut');
    web.trouble = null;
    // Not a byte for a while. Only here that is a short one: a busy machine may take its time.
    const silent = await begin(t, { times: { ...TIMES, quiet: 300 } });
    silent.web.trouble = 'silent';
    await by(cut, 'silent', silent);
    web.files.delete(name);
    await by(cut, 'not there');
    assert.ok(all.every(({ state }) => state !== 'ready'));
    web.files.set(name, FILE);
    updates.step('get');
    await comes('ready');
    assert.equal(updates.state().trouble, null, 'the next try goes well');
  });

  test('without room it says so, before it begins and in the middle', async (t) => {
    const full = /^Ổ đĩa không đủ chỗ, cần trống khoảng 1 GB/;
    const small = await begin(t, { room: async () => 999_999_999 });
    assert.match((await small.get()).trouble!, full);
    assert.equal(small.web.asked.length, 1, 'nothing was fetched');
    const body = () => new ReadableStream({ start(out) { out.enqueue(new Uint8Array(10)); out.error(Object.assign(new Error('write'), { code: 'ENOSPC' })); } });
    const late = await begin(t, { fetch: async (address, more) => (String(address).endsWith('.dmg') ? new Response(body()) : fetch(address, more)) });
    assert.match((await late.get()).trouble!, full);
    assert.deepEqual([late.inside(), late.failures], [[], []]);
    // A file stands where the folder should be.
    const file = join(tempFolder(t), 'updates');
    writeFileSync(file, 'x');
    const shut = await begin(t, { folder: file });
    assert.match((await shut.get()).trouble!, /^Không ghi được vào thư mục riêng của Asset Board/);
  });

  test('a copy that cannot be replaced is known before anything is fetched', async (t) => {
    let obstacle: string | null = 'Tài khoản này không được thay app.';
    const { web, updates, get, look, comes } = await begin(t, { where: async () => ({ obstacle, isMoving: true }) });
    const { state, isByHand, trouble } = await get();
    assert.deepEqual([state, isByHand, trouble, web.asked.length], ['there', true, obstacle, 1]);
    await look();
    assert.deepEqual([updates.state().isByHand, updates.state().trouble], [true, obstacle], 'still so');
    obstacle = null;
    updates.step('look');
    await until(() => !updates.state().isByHand);
    updates.step('get');
    await comes('ready');
    assert.deepEqual([updates.state().isMoving, updates.state().trouble], [true, null]);
  });

  test('what was fetched stands ready again after a start, and only the installer of the newest version is kept', async (t) => {
    const { web, updates, start, get, look, comes, folder, inside } = await begin(t);
    await get();
    updates.stop();
    for (const name of [nameOf(OWN, 'mac'), nameOf('0.4.0', 'windows'), `${nameOf('0.7.0', 'mac')}.part`, 'mount']) writeFileSync(join(folder, name), 'x');
    const again = start();
    again.start();
    await until(() => inside().length === 1);
    assert.deepEqual([inside(), again.state().state], [[nameOf(NEXT, 'mac')], 'none']);
    web.asked.length = 0;
    assert.equal((await look(again)).state, 'ready');
    assert.deepEqual(web.asked.length, 1, 'without fetching it once more');
    // Meanwhile there is yet a newer one.
    web.latest = signed(aboutOf('0.7.0', FILE), privateKey);
    again.step('look');
    await comes('there', again);
    assert.equal(again.state().next!.version, '0.7.0');
    await until(() => !inside().length);
  });

  test('installing: the note is written right before the end, and it stays installing', async (t) => {
    const { updates, get, folder, installed, comes, web } = await begin(t);
    updates.step('install');
    assert.equal(updates.state().state, 'none', 'nothing lies here');
    await get();
    const calls = web.asked.length;
    updates.step('install');
    updates.step('install');
    assert.equal(updates.state().state, 'installing');
    await until(() => installed.length);
    for (const step of ['look', 'get', 'install'] as const) updates.step(step);
    await sleep(30);
    await comes('installing');
    assert.deepEqual([installed, web.asked.length], [[join(folder, nameOf(NEXT, 'mac'))], calls]);
    assert.deepEqual(JSON.parse(readFileSync(join(folder, BEGUN), 'utf8')), { version: NEXT, from: OWN });
  });

  test('a file that was changed after the check is not installed', async (t) => {
    const { updates, get, folder, installed, comes, inside, failures } = await begin(t);
    await get();
    const file = join(folder, nameOf(NEXT, 'mac'));
    const other = Buffer.from(FILE);
    other[0]! ^= 1;
    writeFileSync(file, other);
    updates.step('install');
    await comes('there');
    assert.match(updates.state().trouble!, /^File tải về không đúng bản/);
    assert.deepEqual([installed, inside(), failures.length], [[], [], 1]);
  });

  test('whoever goes back finds everything as it was, and what fails says so and can be tried again', async (t) => {
    let act: UpdatesOptions['install'] = async () => false;
    const { updates, get, comes, inside, folder, failures } = await begin(t, { install: (...all) => act(...all) });
    await get();
    const once = async () => { updates.step('install'); assert.equal(updates.state().state, 'installing'); await comes('ready'); return updates.state().trouble; };
    assert.equal(await once(), null);
    const refused = new Error('spawn UNKNOWN');
    act = async (_file, _version, begun) => { begun(); throw Object.assign(new Error('Windows không cho chạy bộ cài.', { cause: refused }), { name: 'Trouble' }); };
    assert.equal(await once(), 'Windows không cho chạy bộ cài.');
    assert.deepEqual([inside(), failures], [[nameOf(NEXT, 'mac')], [refused]], 'the note is gone, and the makers hear what was behind it');
    act = async () => { throw Object.assign(new Error('x'), { code: 'ENOSPC' }); };
    assert.match((await once())!, /^Ổ đĩa không đủ chỗ/);
    // The note cannot be taken away again, on Windows because a scanner reads it just then. The next start does it.
    act = async (_file, _version, begun) => { begun(); rmSync(join(folder, BEGUN)); mkdirSync(join(folder, BEGUN)); throw Object.assign(new Error('x'), { code: 'ENOSPC' }); };
    assert.match((await once())!, /^Ổ đĩa không đủ chỗ/, 'and it is not installing for ever');
    act = async () => { throw new Error('something in English'); };
    assert.match((await once())!, /^Không ghi được vào thư mục riêng/, 'never the words of a program');
  });

  test('the note of the last time goes at once, and tells whether that update came to its end', async (t) => {
    const by = async (text: string | null) => {
      const folder = join(tempFolder(t), 'updates');
      mkdirSync(folder);
      if (text !== null) writeFileSync(join(folder, BEGUN), text);
      const one = await begin(t, { folder });
      assert.equal(existsSync(join(folder, BEGUN)), false, `${text}: right after the start`);
      return one;
    };
    for (const [text, isFresh] of [[`{"version":"${OWN}","from":"0.4.0"}`, true], ['{"version":"0.4.9"}', true], ['{"vers', false], ['{"version":"new"}', false], ['5', false], [null, false]] as const) {
      const { updates } = await by(text);
      assert.deepEqual([updates.state().isFresh, updates.state().trouble], [isFresh, null], String(text));
    }
    const { updates, web, folder, failures, comes } = await by(`{"version":"${NEXT}","from":"${OWN}"}`);
    const why = `Lần cài bản ${NEXT} vừa rồi chưa xong, bạn vẫn đang dùng bản ${OWN}. Board và ảnh không sao cả. Thử cài lại, hoặc tải bộ cài về cài đè lên.`;
    assert.deepEqual([updates.state().isFresh, updates.state().trouble, updates.state().isUndone, failures.length], [false, why, true, 0], 'nobody can be told before there is a server');
    web.trouble = 'busy';
    updates.step('look');
    await until(() => updates.state().trouble !== null && updates.state().trouble !== why);
    assert.equal(updates.state().isUndone, undefined, 'a look that fails afterwards is another matter');
    web.trouble = null;
    updates.stop();
    // The same on a machine that looks soon.
    writeFileSync(join(folder, BEGUN), `{"version":"${NEXT}"}`);
    writeFileSync(join(folder, nameOf(NEXT, 'mac')), FILE);
    const heard: unknown[] = [];
    const again = createUpdates({ version: OWN, system: 'mac', systemVersion: '15.3', address: web.address, keys: [key], folder, fetch, openAddress() {}, where: async () => ({ obstacle: null, isMoving: false }), install: async () => true, log() {}, failed: (error) => { heard.push(error); }, times: { ...TIMES, first: 1 } });
    later(t, again.stop);
    again.start();
    await comes('ready', again);
    assert.deepEqual([heard.length, again.state().trouble], [1, why], 'it stays to be read when a look finds the version once more');
  });

  test('the page with the files is the one of the releases, and what a page sends never says which', async (t) => {
    const { web, updates, opened } = await begin(t);
    updates.step('page');
    assert.deepEqual(opened, [`${web.address}/latest`]);
  });
});
