/** What the server tests share: temporary folders, servers that are always stopped, and a page that talks to them. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { request as httpRequest } from 'node:http';
import { mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { encodePng } from '../../dev/png.mjs';
import { newItem } from '../../src/core/board.ts';
import { between } from '../../src/core/rank.ts';
import { startServer, type RunningServer, type ServerOptions } from '../../src/server/server.ts';
import type { BoardFull, Item, Layout, Project, Request, ServerEvent, Variant } from '../../src/shared/types.ts';
import { FORMAT } from '../../src/shared/types.ts';

export const NOW = '2026-12-23T09:00:00.000Z';
/** A server that does not answer fails a test instead of stopping the whole run. */
const PATIENCE = 10_000;
/** ms. A busy machine takes seconds only to start a program, and a test that goes well does not wait any longer for it. */
const LONG = 30_000;

const cleanups = new WeakMap<TestContext, (() => unknown)[]>();
/** Runs after the test, the last one first: servers stop before their folder goes. */
export function later(t: TestContext, clean: () => unknown): void {
  let list = cleanups.get(t);
  if (!list) {
    const made: (() => unknown)[] = [];
    cleanups.set(t, (list = made));
    t.after(async () => { for (let clean = made.pop(); clean; clean = made.pop()) await clean(); });
  }
  list.push(clean);
}

export function tempFolder(t: TestContext): string {
  const path = mkdtempSync(join(tmpdir(), 'asset-board-'));
  later(t, () => rmSync(path, { recursive: true, force: true, maxRetries: 5 }));
  return path;
}

/** Why no test can make a link here, or false. Windows lets an administrator make one, and whoever has switched on its mode for developers. */
export const NO_LINKS = (() => {
  const at = mkdtempSync(join(tmpdir(), 'asset-board-'));
  try { symlinkSync(at, join(at, 'link')); return false; } catch { return 'links need special rights on Windows'; } finally { rmSync(at, { recursive: true, force: true }); }
})();

export async function serve(t: TestContext, project = tempFolder(t), options: Partial<ServerOptions> = {}): Promise<RunningServer & { project: string }> {
  const server = await startServer({ project, ...options });
  later(t, () => server.stop());
  return { ...server, project };
}

/** A stand-in for Codex that behaves like its scenario says, see dev/fake-codex.mjs. `set` changes some of it from now on. */
export function codex(t: TestContext, scenario: object = {}) {
  const path = join(tempFolder(t), 'scenario.json');
  let now = scenario;
  const set = (more: object) => { now = { ...now, ...more }; writeFileSync(path, JSON.stringify(now)); };
  set({});
  return { path, set, program: [process.execPath, join(import.meta.dirname, '../../dev/fake-codex.mjs'), path] as const };
}
/** Everything a stand-in was asked, the first call first. */
export const asked = (path: string): { pid: number; method?: string; params: any }[] => {
  try { return readFileSync(`${path}.log`, 'utf8').trim().split('\n').map((line) => JSON.parse(line)); } catch { return []; }
};

export interface Answer { status: number; headers: Headers; text: string; json: any }

/** A page of the board, or anybody else who knows the token. */
export function pageOf({ origin, token }: RunningServer, id = 'page-1') {
  async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer> {
    const data = body === undefined || body instanceof Uint8Array ? body as BodyInit | undefined : JSON.stringify(body);
    const sent = { authorization: `Bearer ${token}`, 'x-page': id, ...headers };
    const answer = await fetch(origin + path, { method, body: data, redirect: 'manual', headers: sent, signal: AbortSignal.timeout(PATIENCE) });
    const text = await answer.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { /* a file */ }
    return { status: answer.status, headers: answer.headers, text, json };
  }
  /** The answer to a call that has to work. */
  async function ok<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
    const { status, text, json } = await call(method, path, body);
    if (status !== 200) throw new Error(`${method} ${path}: ${status} ${text}`);
    return json as T;
  }
  return {
    call, ok,
    project: () => ok<Project>('GET', '/api/project'),
    load: (slug: string) => ok<BoardFull>('GET', `/api/boards/${slug}`),
    create: (name: string, styleId: string | null = null) => ok<BoardFull>('POST', '/api/boards', { name, styleId }),
  };
}

export interface RawAnswer { status: number; headers: Record<string, unknown>; text: string }
/** Sends the path exactly as it is written here; fetch would tidy up `..` first. */
export function raw(origin: string, method: string, path: string, headers: Record<string, string> = {}): Promise<RawAnswer> {
  const { hostname, port } = new URL(origin);
  return new Promise((done, fail) => {
    httpRequest({ hostname, port, method, path, headers, agent: false, signal: AbortSignal.timeout(PATIENCE) }, (answer) => {
      let text = '';
      answer.setEncoding('utf8').on('data', (part) => { text += part; });
      answer.on('end', () => done({ status: answer.statusCode ?? 0, headers: answer.headers, text }));
    }).on('error', fail).end();
  });
}

/** Listens like a page does. `next` waits for an event, `all` holds everything that came. */
export async function listen(t: TestContext, server: RunningServer, id = 'page-1') {
  const { readKey } = await pageOf(server).project();
  const stop = new AbortController();
  later(t, () => stop.abort());
  const answer = await fetch(`${server.origin}/api/events?k=${readKey}&page=${id}`, { signal: stop.signal });
  const all: ServerEvent[] = [];
  const comments: string[] = [];
  let wake = () => {};
  void (async () => {
    let text = '';
    for await (const part of answer.body!.pipeThrough(new TextDecoderStream())) {
      const blocks = (text + part).split('\n\n');
      text = blocks.pop()!;
      for (const block of blocks) if (block.startsWith('data: ')) all.push(JSON.parse(block.slice(6))); else comments.push(block);
      wake();
    }
  })().catch(() => { /* the test is over */ });
  let read = 0;
  async function next<E extends ServerEvent['type']>(type: E, ms = LONG): Promise<Extract<ServerEvent, { type: E }>> {
    let late = false;
    const timer = setTimeout(() => { late = true; wake(); }, ms);
    try {
      for (;;) {
        while (read < all.length) { const event = all[read++]!; if (event.type === type) return event as Extract<ServerEvent, { type: E }>; }
        if (late) throw new Error(`no "${type}" in ${ms} ms, only ${JSON.stringify(all)}`);
        await new Promise<void>((done) => { wake = done; });
      }
    } finally { clearTimeout(timer); }
  }
  return { answer, all, comments, next, close: () => stop.abort() };
}

export const png = (width = 4, height = 4, value = 200): Buffer => encodePng(new Uint8Array(width * height * 4).fill(value), width, height);
/** Without a rank of its own in `more` all have the same one, and stand in the order of their ids. */
export const item = (name: string, more: Partial<Item> = {}): Item =>
  ({ ...newItem({ code: '', name, note: '', wanted: 1, size: null, start: 1 }, between(null, null)), ...more });
export const variant = (id: string, more: Partial<Variant> = {}): Variant => ({
  id, file: `${id}.png`, width: 4, height: 4, state: 'new', slot: null, requestId: 'R001', model: null, parent: null, check: false, createdAt: NOW, ...more,
});
export const request = (id: string, items: string[], more: Partial<Request> = {}): Request => ({
  format: FORMAT, id, mode: 'sheet', styleId: null, createdAt: NOW, ...more,
  shots: more.shots ?? [{
    file: `${id}-s01.png`, items, columns: items.length, rows: 1, width: 96 * items.length, height: 96,
    prompt: 'a toy', from: null, also: [], named: [], wish: '', fill: {}, area: null, extra: false, state: 'waiting', reason: null,
  }],
});
/** `board`: the one these places belong to. */
export const layout = (board: { id: string }, places: Layout['places']): Layout => ({ format: FORMAT, id: board.id, places });

const PERSON = ['-c', 'user.name=Test', '-c', 'user.email=test@example.test'];
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
export const git = (folder: string, ...args: string[]): string => execFileSync('git', [...PERSON, ...args], { cwd: folder, encoding: 'utf8', env, stdio: 'pipe' });

/** What Git leaves in a file that two people changed. `how`: more options, like --diff3. */
export function conflict(t: TestContext, mine: string, base: string, theirs: string, ...how: string[]): string {
  const folder = tempFolder(t);
  for (const [name, text] of Object.entries({ mine, base, theirs })) writeFileSync(join(folder, name), text);
  // It ends with the number of conflicts.
  try { git(folder, 'merge-file', '-p', ...how, 'mine', 'base', 'theirs'); } catch (error) { return (error as { stdout: string }).stdout; }
  return assert.fail('Git could join this');
}
/** The same after somebody has begun to solve it by hand: one side is no file any more. */
export const torn = (name: string): string =>
  `<<<<<<< HEAD\n{ "format": 1, "id": "vo", "name": "${name}", "wanted": 2 }\n=======\n{ "format": 1, "id": "vo",\n>>>>>>> ban-khac\n`;

/** Every file below a folder, with forward slashes, folders without files included as "name/". */
export function tree(folder: string): string[] {
  const all = readdirSync(folder, { recursive: true, withFileTypes: true }).map((entry) => {
    const path = join(entry.parentPath, entry.name).slice(folder.length + 1).replaceAll('\\', '/');
    return entry.isDirectory() ? `${path}/` : path;
  });
  return all.filter((path) => !path.endsWith('/') || !all.some((other) => other !== path && other.startsWith(path))).sort();
}

export const sleep = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms); });
/** Tries again until it holds. */
export async function until<T>(what: () => T | Promise<T>, ms = LONG): Promise<NonNullable<T>> {
  for (const end = Date.now() + ms; ;) {
    const value = await what();
    if (value) return value;
    if (Date.now() > end) throw new Error(`still not true after ${ms} ms: ${what}`);
    await sleep(10);
  }
}
