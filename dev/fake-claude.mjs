// Plays the Claude app without Claude: starts the connector from connector/ the way the app does, types in what an address holds, and presses Enter for the person. Then it
// reads what waits through the connector, and brings the words of the artist back with something added. The rest is told in fake-claude.d.mts.
//   node build.mjs && node dev/fake-claude.mjs [<project folder>]
// serves a board with this app beside it, slowly enough to look at the page meanwhile. It opens no other app, and asks nobody.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const CONNECTOR = join(import.meta.dirname, '../connector/server/index.cjs');

/** Starts the connector for a home folder that is made up. */
export function connect(home, { script = CONNECTOR } = {}) {
  // Node looks for the home folder under the first name, on Windows under the second.
  const child = spawn(process.execPath, [script], { env: { ...process.env, HOME: home, USERPROFILE: home }, stdio: ['pipe', 'pipe', 'pipe'] });
  const ended = once(child, 'close');
  const waiting = new Map();
  const it = {
    log: '', strange: [], ended,
    raw(line) { child.stdin.write(`${line}\n`); },
    tell(method, params) { it.raw(JSON.stringify({ jsonrpc: '2.0', method, params })); },
    ask(method, params, id = waiting.size + 1) {
      return new Promise((done) => { waiting.set(id, done); it.raw(JSON.stringify({ jsonrpc: '2.0', id, method, params })); });
    },
    async greet(name = 'claude-ai', protocolVersion = '2025-11-25') {
      const { result } = await it.ask('initialize', { protocolVersion, capabilities: {}, clientInfo: { name, version: '1' } });
      it.tell('notifications/initialized');
      return result;
    },
    async call(name, args = {}) {
      const { result, error } = await it.ask('tools/call', { name, arguments: args });
      if (error) throw new Error(error.message);
      return { isError: result.isError === true, text: result.content[0].text, pictures: result.content.slice(1) };
    },
    hangUp() { child.stdin.end(); return ended; },
    end() { child.kill(); return ended; },
  };
  child.stdin.on('error', () => undefined);
  child.stderr.on('data', (data) => { it.log += data; });
  createInterface({ input: child.stdout }).on('line', (line) => {
    let message;
    try { message = JSON.parse(line); } catch { it.strange.push(line); return; }
    const done = waiting.get(message.id);
    if (done) done(message); else it.strange.push(line);
  });
  return it;
}

/** What it writes: the words of the artist with some of its own, or a note for each item. */
export function written(text, more = 'vải nhung, đường may to') {
  const [, list] = /\nThe items:\n(\[[^]*?\n\])\n\nWhen it is written, /.exec(text) ?? [];
  if (list) return JSON.parse(list).map(({ id, name, note }) => ({ id, text: `${note || name.toLowerCase()}, ${more}` }));
  const [, words = ''] = /\nThe words of the artist:\n([^]*)\n\nWhen it is written, /.exec(text) ?? [];
  return [{ id: '1', text: `${words}, ${more}` }];
}

export function fakeClaude(home, behaviour = {}) {
  let line = null;
  /** The app starts its connectors when its page is there. */
  async function load() {
    if (line || !it.isJoined) return;
    line = connect(home);
    await line.greet();
    await line.ask('tools/list');
  }
  async function start() {
    if (!it.isInstalled) throw new Error('there is no such app');
    it.isInFront = true;
    await load();
  }
  /** What happens in it once an address has typed something in. */
  async function follow(address) {
    await start();
    const sentence = new URL(address).searchParams.get('q');
    if (!sentence || !it.sends) return;
    await sleep(it.thinks);
    const { text, pictures } = await line.call('read_request', { request: /\b[A-Z]\d[A-Z]\d\b/.exec(sentence)?.[0] });
    it.asked.push({ text, pictures: pictures.map(({ mimeType }) => mimeType) });
    const [, request] = /call send_description with request "(\w+)"/.exec(text) ?? [];
    await sleep(it.thinks);
    if (request) await line.call('send_description', { request, descriptions: it.writes(text) });
  }
  const it = {
    isInstalled: true, isJoined: true, isInFront: false, thinks: 0, sends: true, writes: written, ...behaviour,
    opened: [], asked: [], failures: [],
    line: () => line,
    async quit() { const was = line; line = null; it.isInFront = false; await was?.end(); },
    open(address) {
      it.opened.push(address);
      // Whoever quits it in the middle of something wants no more of that.
      if (address.startsWith('claude:')) follow(address).catch((error) => { if (line) it.failures.push(error); });
    },
    app: {
      isThere: async () => it.isInstalled,
      isInFront: async () => it.isInFront,
      show() { it.opened.push('app'); return start(); },
      async install(file) {
        if (!existsSync(file)) throw new Error(`there is no ${file}`);
        it.opened.push(file);
        await start();
        await sleep(it.thinks);
        it.isJoined = true;
        await load();
      },
    },
  };
  return it;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const work = mkdtempSync(join(tmpdir(), 'asset-board-claude-'));
  const { startServer } = await import(pathToFileURL(join(import.meta.dirname, '../dist/server/server.js')).href);
  // As on a machine where nobody has the app yet: the button that gets it makes it be there.
  const claude = fakeClaude(work, { isInstalled: false, isJoined: false, thinks: 3000 });
  const openAddress = (address) => { console.log(`opens ${address}`); claude.open(address); if (address.startsWith('https:')) claude.isInstalled = true; };
  const server = await startServer({ project: resolve(process.argv[2] ?? work), writers: { folder: join(work, 'app'), home: work, claude: { app: claude.app }, openAddress } });
  console.log(server.address());
  process.on('SIGINT', () => { void claude.quit().then(() => server.stop()).then(() => process.exit(0)); });
}
