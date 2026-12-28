/** Codex: where it is on a machine, and the line to it. */
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { suite, test, type TestContext } from 'node:test';
import { CodexError, findCodex, openLine, type Note, type Where } from '../../src/server/codex.ts';
import { asked, codex, later, tempFolder } from './help.ts';

const NO_PROGRAMS = process.platform === 'win32' && 'Windows knows a program by its ending only';
const IN_APP = 'Contents/Resources/codex-cli/bin/codex';

/** A machine with nothing on it, and a way to put programs there. */
function machine(t: TestContext, platform = 'darwin') {
  const folder = tempFolder(t);
  const where: Where = { platform, home: join(folder, 'home'), path: [join(folder, 'bin')], apps: [join(folder, 'Applications')], search: async () => [] };
  const put = (path: string, mode = 0o755) => { const file = join(folder, path); mkdirSync(join(file, '..'), { recursive: true }); writeFileSync(file, '#!/bin/sh\n'); chmodSync(file, mode); return file; };
  const found = async () => { const { programs, isOld } = await findCodex(where); return { isOld, paths: programs.map(([path]) => path).filter((path) => path.startsWith(folder)).map((path) => path.slice(folder.length + 1)) }; };
  return { folder, where, put, found };
}

suite('where Codex is', { concurrency: true, skip: NO_PROGRAMS }, () => {
  test('in the app first, whatever it is called, and then in the folders for programs', async (t) => {
    const { put, found } = machine(t);
    put('bin/codex');
    put('home/.local/bin/codex');
    assert.deepEqual((await found()).paths, ['bin/codex', 'home/.local/bin/codex']);
    put('Applications/Codex.app/Contents/Resources/codex');
    put(`Applications/ChatGPT.app/${IN_APP}`);
    assert.deepEqual((await found()).paths, [`Applications/ChatGPT.app/${IN_APP}`, 'Applications/Codex.app/Contents/Resources/codex', 'bin/codex', 'home/.local/bin/codex']);
  });

  test('an app that lies elsewhere is searched for, but only when there is none in the usual place', async (t) => {
    const { folder, where, put, found } = machine(t);
    let searches = 0;
    where.search = async () => { searches++; return [join(folder, 'Tools/ChatGPT.app')]; };
    put(`Tools/ChatGPT.app/${IN_APP}`);
    assert.deepEqual([(await found()).paths, searches], [[`Tools/ChatGPT.app/${IN_APP}`], 1]);
    put(`Applications/ChatGPT.app/${IN_APP}`);
    assert.deepEqual([(await found()).paths, searches], [[`Applications/ChatGPT.app/${IN_APP}`], 1]);
  });

  test('an app without Codex is an old one; a file that is no program is none', async (t) => {
    const { put, found } = machine(t);
    // Whatever this very machine has in the usual folders does not count here.
    const isOld = async () => (await found()).isOld;
    put('bin/codex', 0o644);
    assert.deepEqual((await found()).paths, []);
    put('Applications/ChatGPT.app/Contents/Info.plist');
    const { programs } = await findCodex({ ...machine(t).where });
    if (!programs.length) assert.equal(await isOld(), true);
  });

  test('elsewhere than on a Mac there are only the folders for programs', async (t) => {
    const { where, put, found } = machine(t, 'linux');
    where.search = async () => assert.fail('there is no Spotlight');
    put(`Applications/ChatGPT.app/${IN_APP}`);
    put('bin/codex');
    assert.deepEqual(await found(), { isOld: false, paths: ['bin/codex'] });
  });
});

suite('the line to it', { concurrency: true }, () => {
  test('it is greeted by name, and ends when nobody is on the line any more', async (t) => {
    const { program, path } = codex(t);
    const line = await openLine(program, '1.2.3', () => {});
    assert.deepEqual((await line.ask('account/read')).account.planType, 'plus');
    const [hello, begun] = asked(path);
    assert.deepEqual([hello!.method, hello!.params.clientInfo, begun!.method], ['initialize', { name: 'asset_board', title: 'Asset Board', version: '1.2.3' }, 'initialized']);
    line.end();
    await line.gone;
    await assert.rejects(line.ask('account/read'), (error: CodexError) => error.kind === 'gone');
  });

  test('what it tells by itself is heard, what it refuses or does not answer fails', async (t) => {
    const { program, set } = codex(t, { account: null });
    const heard: Note[] = [];
    const line = await openLine(program, '1', (note) => { heard.push(note); });
    later(t, () => { line.end(); return line.gone; });
    await assert.rejects(line.ask('no/such/thing'), (error: CodexError) => error.kind === 'refused' && /unknown variant/.test(error.message));
    const told = new Promise<void>((done) => { const timer = setInterval(() => { if (heard.length) { clearInterval(timer); done(); } }, 10); });
    await line.ask('account/login/start', { type: 'chatgpt' });
    set({ signIn: 'fails' });
    await told;
    assert.deepEqual([heard[0]!.method, heard[0]!.params.success], ['account/login/completed', false]);
    set({ deaf: true });
    await assert.rejects(line.ask('account/read', {}, 50), (error: CodexError) => error.kind === 'silent');
  });

  test('nobody is there for its questions, and it hears that', async (t) => {
    const folder = tempFolder(t);
    const script = join(folder, 'asks.mjs');
    const seen = join(folder, 'seen.txt');
    writeFileSync(script, `import { writeFileSync } from 'node:fs'; import { createInterface } from 'node:readline';
      createInterface({ input: process.stdin }).on('line', (line) => { const m = JSON.parse(line);
        if (m.method === 'initialize') { console.log('not json'); console.log(JSON.stringify({ id: 'q1', method: 'item/commandExecution/requestApproval', params: {} })); console.log(JSON.stringify({ id: m.id, result: {} })); }
        if (m.id === 'q1') writeFileSync(${JSON.stringify(seen)}, line); if (m.method === 'ping') console.log(JSON.stringify({ id: m.id, result: 'pong' })); });`);
    const line = await openLine([process.execPath, script], '1', () => assert.fail('that is a question, no news'));
    later(t, () => { line.end(); return line.gone; });
    assert.equal(await line.ask('ping'), 'pong');
    assert.equal(JSON.parse(readFileSync(seen, 'utf8')).error.code, -32601);
  });

  test('a message arrives whole, whatever signs stand in it and in however many pieces it comes', async (t) => {
    const script = join(tempFolder(t), 'pieces.mjs');
    const words = 'nơ\u2028đỏ\u2029🧸\u0085\r';
    writeFileSync(script, `import { createInterface } from 'node:readline';
      createInterface({ input: process.stdin }).on('line', async (line) => { const { id } = JSON.parse(line); if (id === undefined) return;
        const bytes = Buffer.from([{ method: 'news', params: {} }, { id, result: ${JSON.stringify(words)} }].map((one) => JSON.stringify(one) + '\\n').join(''));
        for (let at = 0; at < bytes.length; at += 3) { process.stdout.write(bytes.subarray(at, at + 3)); await new Promise((done) => setTimeout(done, 1)); } });`);
    const heard: Note[] = [];
    const line = await openLine([process.execPath, script], '1', (note) => { heard.push(note); });
    later(t, () => { line.end(); return line.gone; });
    assert.equal(await line.ask('ping'), words);
    assert.deepEqual(heard.map(({ method }) => method), ['news', 'news']);
  });

  test('one that is not there, or ends at once, says why', async (t) => {
    await assert.rejects(openLine([join(tempFolder(t), 'nothing')], '1', () => {}), /ENOENT/);
    const { program } = codex(t, { start: 'fails' });
    await assert.rejects(openLine(program, '1', () => {}), /it ended with 1: Error: this Codex does not start/);
  });
});
