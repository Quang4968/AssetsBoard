/**
 * New versions of this app: whether there is one, fetching it, and the moment it takes the place of this one. Only the packed app has this, see desktop/main.mjs, and one
 * for all of its servers: it is about the program and not about a board. What a release consists of is written by desktop/release.mjs.
 *
 * Nothing is believed but a signature: whoever takes over the account the releases lie in can put any file there, and a program that updates itself shows none of the
 * warnings of macOS and Windows.
 */
import { createHash, createPublicKey, verify } from 'node:crypto';
import { createReadStream, createWriteStream, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir, readdir, rename, rm, stat, statfs } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createQueue } from '../core/queue.ts';
import type { Update, UpdateStep } from '../shared/types.ts';
import { FULL } from './agyprogram.ts';
import { codeOf } from './errors.ts';
import { patiently, SLOW } from './tasks.ts';
import { Trouble } from './trouble.ts';

export interface UpdatesOptions {
  /** The number of the program that runs. */
  version: string;
  system: Update['system'];
  systemVersion: string;
  /** Where the releases lie, without a / at its end. */
  address: string;
  /** Public keys, SPKI DER in base64. One of them is enough, so that a key can be replaced. */
  keys: readonly string[];
  /** A folder of this program alone, for nothing but this. */
  folder: string;
  /** The way of the browser to the web: it knows the proxy of the system. */
  fetch: typeof fetch;
  openAddress: (address: string) => void;
  /** Whether this copy can be replaced. `obstacle`: a sentence why not. */
  where(): Promise<{ obstacle: string | null; isMoving: boolean }>;
  /**
   * Closes the app and puts the new one in its place. False: the person went back. `begun` is called right before nothing can be taken back any more. Fails with
   * an error called Trouble when the person can read its sentence.
   */
  install(file: string, version: string, begun: () => void): Promise<boolean>;
  log(line: string): void;
  /** Whoever makes this app wants to know. */
  failed(error: unknown): void;
  times?: Times;
  /** Bytes that are free where a path lies. For tests. */
  room?: (path: string) => Promise<number>;
}
/** ms: from the start to the first look, between two looks, after one that failed, and without a single byte. */
export interface Times { first: number; every: number; again: number; quiet: number }

export interface Updates {
  state(): Update;
  /** Returns at once. What comes of it `listen` hears. */
  step(step: UpdateStep): void;
  /** Returns what ends the listening. */
  listen(heard: (update: Update) => void): () => void;
  /** Looks by itself from now on. */
  start(): void;
  stop(): void;
}

/** What latest.json says, once its signature is known to be good. */
export interface Latest {
  app: 'asset-board';
  /** What a program has to understand. One that is above ours may say the rest in another way. */
  format: number;
  version: string;
  /** Null when `format` is above ours. `least`: the lowest system it runs on. */
  files: Record<Update['system'], { size: number; sha256: string; least: string }> | null;
  /** What the last versions have brought, the newest first. */
  news: { version: string; lines: string[] }[];
}

const HOUR = 3_600_000;
const TIMES: Times = { first: 20_000, every: 6 * HOUR, again: HOUR, quiet: 60_000 };
/** ms for one look, all of it. */
const PATIENCE = 30_000;
/** Bytes that have to be free: for the file, for the new version unpacked beside the old one, and for the system. */
const ROOM = 1_000_000_000;
const FORMAT = 1;
/** Limits of latest.json: bytes in all, bytes of an installer, versions, lines for each, and letters in a line. */
export const MOST = { file: 64 * 1024, installer: 400 * 1024 * 1024, versions: 6, lines: 12, letters: 200 };
/** Says that an update was begun. It goes with the next start, and on a Mac the old version comes back when it does not, see desktop/replace.mjs. */
export const BEGUN = 'begun.json';

const NO_ANSWER = 'Chưa nối được tới nơi phát hành. Kiểm tra mạng rồi thử lại.';
const NOT_OURS = 'Tin về bản mới không đúng là của nhóm làm Asset Board nên đã bỏ qua. Thử lại sau; vẫn vậy thì báo cho nhóm làm app.';
const TOO_NEW = 'Bản này không tự lên bản mới được nữa. Tải bộ cài ở trang tải về rồi cài đè lên, board và ảnh giữ nguyên.';
const CUT = 'Đang tải thì mất kết nối. Kiểm tra mạng rồi tải lại.';
const SPOILT = 'File tải về không đúng bản của nhóm làm app nên đã xoá. Bấm tải lại.';
const NO_ROOM = 'Ổ đĩa không đủ chỗ, cần trống khoảng 1 GB. Xoá bớt file trên máy rồi thử lại.';
const NO_PLACE = 'Không ghi được vào thư mục riêng của Asset Board. Khởi động lại máy rồi thử lại.';
const oldSystem = (system: Update['system'], least: string): string =>
  `Bản mới cần ${system === 'mac' ? `macOS ${least.replace(/(?:\.0)+$/, '')} trở lên` : 'Windows mới hơn'}. Máy này vẫn dùng tiếp bản đang có được.`;
const notDone = (version: string, own: string): string =>
  `Lần cài bản ${version} vừa rồi chưa xong, bạn vẫn đang dùng bản ${own}. Board và ảnh không sao cả. Thử cài lại, hoặc tải bộ cài về cài đè lên.`;

const noAnswer = () => new Trouble(NO_ANSWER, 'one', 'offline');
const notOurs = (what: string) => new Trouble(NOT_OURS, 'one', `not ours, ${what}`);
const cut = () => new Trouble(CUT, 'one', 'cut off');
const spoilt = () => new Trouble(SPOILT, 'one', 'spoilt');
const noRoom = () => new Trouble(NO_ROOM, 'one', 'no room');
/** What a person can do something about themselves is no news for whoever makes this app. */
const THEIRS = ['offline', 'cut off', 'no room'];

const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
/** Below 0: `one` is the lower. A part that is not there counts as 0, and with one that is no number nothing is lower or higher. */
function compare(one: string, other: string): number {
  const [a, b] = [one, other].map((version) => version.split('.').map(Number)) as [number[], number[]];
  for (let n = 0; n < Math.max(a.length, b.length); n++) { const apart = (a[n] ?? 0) - (b[n] ?? 0); if (apart) return apart; }
  return 0;
}
/** Three numbers each, compared as numbers. Anything else is never newer. */
export const isNewer = (one: string, other: string): boolean => VERSION.test(one) && VERSION.test(other) && compare(one, other) > 0;

export const nameOf = (version: string, system: Update['system']): string => `Asset-Board-${version}-${system === 'mac' ? 'mac.dmg' : 'windows.exe'}`;
const INSTALLER = /^Asset-Board-(\d+\.\d+\.\d+)-(?:mac\.dmg|windows\.exe)$/;

function isSigned(signed: string, signatures: unknown, keys: readonly string[]): boolean {
  if (!Array.isArray(signatures)) return false;
  const known = keys.map((key) => createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' }));
  return signatures.slice(0, 8).some((one) => typeof one === 'string' && known.some((key) => verify(null, Buffer.from(signed), key, Buffer.from(one, 'base64'))));
}
const parse = (text: string): unknown => { try { return JSON.parse(text); } catch { return undefined; } };

/**
 * Reads latest.json, or fails with Trouble. `signed` in it is a text, so just these bytes are signed and nobody has to agree on the order of keys.
 * Exported for tests as well, and for desktop/release.mjs, which reads its own file with it before anybody else does.
 */
export function readLatest(text: string, keys: readonly string[]): Latest {
  if (Buffer.byteLength(text) > MOST.file) throw /^\s*</.test(text) ? noAnswer() : notOurs('too long');
  const whole = parse(text);
  // The page of a hotel that wants to be read first, or of a proxy.
  if (whole === undefined) throw noAnswer();
  const { signed, signatures } = Object(whole) as { signed?: unknown; signatures?: unknown };
  if (typeof signed !== 'string' || !isSigned(signed, signatures, keys)) throw notOurs('signature');
  const { app, format, version, files, news } = Object(parse(signed)) as Record<string, unknown>;
  if (app !== 'asset-board' || !Number.isInteger(format) || (format as number) < 1 || typeof version !== 'string' || !VERSION.test(version)) throw notOurs('head');
  // Before all else: whatever a later format changes, whoever has this version hears that there is something newer.
  if ((format as number) > FORMAT) return { app, format: format as number, version, files: null, news: [] };
  const file = (system: Update['system']) => {
    const { size, sha256, least } = Object(Object(files)[system]) as Record<string, unknown>;
    const isWhole = Number.isInteger(size) && (size as number) >= 1 && (size as number) <= MOST.installer && typeof sha256 === 'string' && /^[\da-f]{64}$/i.test(sha256)
      && typeof least === 'string' && /^\d{1,5}(?:\.\d{1,5}){0,3}$/.test(least);
    if (!isWhole) throw notOurs(`file for ${system}`);
    return { size: size as number, sha256: sha256.toLowerCase(), least };
  };
  if (!Array.isArray(news) || news.length > MOST.versions) throw notOurs('news');
  return {
    app, format: FORMAT, version, files: { mac: file('mac'), windows: file('windows') },
    news: news.map((one) => {
      const { version: of, lines } = Object(one) as Record<string, unknown>;
      const isWhole = typeof of === 'string' && VERSION.test(of) && Array.isArray(lines) && lines.length <= MOST.lines
        && lines.every((line) => typeof line === 'string' && line.trim() && [...line].length <= MOST.letters);
      if (!isWhole) throw notOurs('news');
      return { version: of, lines: [...lines] as string[] };
    }),
  };
}

/** The text of an answer, and never much more of it than latest.json may have. */
async function textOf(answer: Response): Promise<string> {
  const parts: Uint8Array[] = [];
  let have = 0;
  for await (const part of (answer.body ?? []) as AsyncIterable<Uint8Array>) {
    parts.push(part);
    have += part.length;
    if (have > MOST.file) break;
  }
  return Buffer.concat(parts).toString('utf8');
}

/** Whether just this file lies there. */
async function isWhole(path: string, { size, sha256 }: { size: number; sha256: string }): Promise<boolean> {
  try {
    if ((await stat(path)).size !== size) return false;
    const hash = createHash('sha256');
    await pipeline(createReadStream(path), hash);
    return hash.digest('hex') === sha256;
  } catch { return false; /* it is not there, or cannot be read */ }
}

/** Like the one in agyprogram.ts, but it follows wherever GitHub sends it: what counts is that the bytes are the ones that were signed. */
async function download(call: typeof fetch, address: string, { size, sha256 }: { size: number; sha256: string }, to: string, quietFor: number, told: (percent: number) => void, signal: AbortSignal): Promise<void> {
  const stop = new AbortController();
  const quiet = setTimeout(() => stop.abort(), quietFor);
  const either = AbortSignal.any([signal, stop.signal]);
  const hash = createHash('sha256');
  let have = 0;
  try {
    const { ok, body } = await call(address, { signal: either, cache: 'no-store', credentials: 'omit' });
    if (!ok || !body) throw cut();
    await pipeline(body, async function* (parts: AsyncIterable<Uint8Array>) {
      for await (const part of parts) {
        quiet.refresh();
        hash.update(part);
        have += part.length;
        if (have > size) throw spoilt();
        told(Math.floor((have / size) * 100));
        yield part;
      }
    }, createWriteStream(to), { signal: either });
  } catch (error) {
    // Only what the disk says tells which file it is about.
    throw error instanceof Trouble || FULL.includes(codeOf(error)) || (error as NodeJS.ErrnoException).path !== undefined ? error : cut();
  } finally { clearTimeout(quiet); }
  if (have !== size || hash.digest('hex') !== sha256) throw spoilt();
}

/** A disk that does not tell is not taken for a full one. */
const freeAt = (path: string): Promise<number> => statfs(path).then(({ bavail, bsize }) => bavail * bsize, () => Infinity);

export function createUpdates({ version: own, system, systemVersion, address, keys, folder, fetch: call, openAddress, where, install, log, failed, times = TIMES, room = freeAt }: UpdatesOptions): Updates {
  const listeners = new Set<(update: Update) => void>();
  /** Looking, fetching and installing never overlap. */
  const inTurn = createQueue();
  const over = new AbortController();
  let latest: Latest | null = null;
  let timer: NodeJS.Timeout | undefined;
  /** The look that runs, and whether the person waits for it. */
  let looking: AbortController | null = null;
  let isAsked = false;
  /** `trouble` is about a look, and the next one that goes well takes it away. */
  let isOfLook = false;
  /** What there is to tell the makers of the last time, as soon as there is a server that can. */
  let left: Error | null = null;

  let now: Update = { version: own, system, state: 'none', next: null, done: null, trouble: null, isByHand: false, isMoving: false, isFresh: false };
  function set(patch: Partial<Update>): void {
    const next = { ...now, ...patch };
    if (next.trouble !== now.trouble) delete next.isUndone;
    if (JSON.stringify(next) === JSON.stringify(now)) return;
    now = next;
    for (const heard of [...listeners]) heard(now);
  }

  const note = join(folder, BEGUN);
  // At once and before anything else: on a Mac the old version comes back when this note stays, see desktop/replace.mjs.
  try {
    const { version } = Object(parse(readFileSync(note, 'utf8'))) as { version?: unknown };
    rmSync(note, { force: true, maxRetries: 5 });
    if (typeof version === 'string' && isNewer(version, own)) {
      Object.assign(now, { trouble: notDone(version, own), isUndone: true });
      left = new Error(`${version} was begun, and this is still ${own}`);
      log(`updates: ${left.message}`);
    } else now.isFresh = typeof version === 'string' && VERSION.test(version);
  } catch (error) { if (codeOf(error) !== 'ENOENT') log(`updates: the note of the last time, ${codeOf(error)}`); }

  /** The sentence for the person. The log and the makers hear what was behind it. */
  function told(what: string, error: unknown): string {
    const { name, message, cause } = error as Error;
    const kind = error instanceof Trouble ? error.kind : [codeOf(error), message, cause].filter(Boolean).join(' ');
    log(`updates: ${what}, ${kind}`);
    if (!THEIRS.includes(kind) && !FULL.includes(codeOf(error))) failed(cause ?? error);
    // What replaces the app lies outside of this build and has no Trouble of ours.
    return name === 'Trouble' ? message : FULL.includes(codeOf(error)) ? NO_ROOM : NO_PLACE;
  }

  /** Whatever nobody needs any more goes. `newest`: every installer but that one. Windows removes none that runs; the next time it does. */
  async function tidy(newest?: string): Promise<void> {
    for (const name of await readdir(folder).catch(() => [])) {
      const [, version = ''] = INSTALLER.exec(name) ?? [];
      if (!isNewer(version, own) || (newest && version !== newest)) await rm(join(folder, name), { recursive: true, force: true }).catch(() => undefined);
    }
  }

  async function ask(signal: AbortSignal): Promise<Latest | null> {
    const either = AbortSignal.any([signal, over.signal, AbortSignal.timeout(PATIENCE)]);
    let status: number;
    let text: string;
    try {
      const answer = await call(`${address}/latest/download/latest.json`, { signal: either, cache: 'no-store', credentials: 'omit' });
      ({ status } = answer);
      text = answer.ok ? await textOf(answer) : '';
    } catch { throw noAnswer(); }
    if (status === 404) { log('updates: the last release says nothing about itself'); return null; }
    if (!text) throw noAnswer();
    const found = readLatest(text, keys);
    return isNewer(found.version, own) ? found : null;
  }

  /** What there is to do about a version that is newer than this one. */
  async function meet(found: Latest, signal: AbortSignal): Promise<void> {
    const { version, news } = found;
    const file = found.files?.[system];
    const isKnown = version === now.next?.version;
    const next = { version, size: file?.size ?? 0, news: news.filter((one) => isNewer(one.version, own)) };
    const byHand = !file ? TOO_NEW : compare(systemVersion, file.least) < 0 ? oldSystem(system, file.least) : null;
    const isHere = !byHand && await isWhole(join(folder, nameOf(version, system)), file!);
    // Of a copy that could not be replaced a moment ago it is looked at again: somebody may have moved it, or was given the right.
    const { obstacle, isMoving } = isHere || (isKnown && now.isByHand && !byHand) ? await where() : { obstacle: null, isMoving: false };
    if (signal.aborted) return;
    latest = found;
    const why = byHand ?? obstacle;
    // Why the last step came to nothing holds until the person takes another one, or there is another version.
    const trouble = isAsked || isOfLook || now.isByHand || (now.next && !isKnown) ? null : now.trouble;
    set({ state: isHere && !why ? 'ready' : 'there', next, trouble: why ?? trouble, isByHand: why !== null, isMoving: isHere && isMoving });
    isOfLook = false;
  }

  /** One look, see `begin`. */
  async function look(mine: AbortController): Promise<void> {
    if (mine.signal.aborted) return;
    let pause = times.every;
    let found: Latest | null = null;
    try {
      found = await ask(mine.signal);
      if (mine.signal.aborted) return;
      if (found) await meet(found, mine.signal);
      else { latest = null; set({ state: 'none', next: null, trouble: isAsked || isOfLook || now.next ? null : now.trouble, isByHand: false, isMoving: false }); isOfLook = false; }
    } catch (error) {
      if (mine.signal.aborted || over.signal.aborted) return;
      pause = times.again;
      const why = told('no look', error);
      // Why this copy cannot be replaced holds whether anybody answers or not.
      const isTold = isAsked && !now.isByHand;
      isOfLook ||= isTold;
      set({ state: now.state === 'looking' ? 'none' : now.state, ...(isTold && { trouble: why }) });
    } finally {
      if (looking === mine) { looking = null; isAsked = false; }
      later(pause);
    }
    // Only now, when a press begins another look: what is said already must not keep anybody waiting.
    if (!mine.signal.aborted) await tidy(found?.version);
  }
  function begin(isTheirs: boolean): void {
    isAsked ||= isTheirs;
    // Only where nothing newer is known: otherwise the button would come and go.
    if (now.state === 'none' || now.state === 'looking') set({ state: 'looking', trouble: isAsked ? null : now.trouble });
    // Whoever presses while one runs waits for that one.
    if (looking) return;
    const mine = looking = new AbortController();
    void inTurn(() => look(mine));
  }
  function later(ms: number): void {
    clearTimeout(timer);
    if (over.signal.aborted) return;
    timer = setTimeout(() => { if (now.state === 'getting' || now.state === 'installing') later(times.again); else begin(false); }, ms);
    timer.unref();
  }
  /** What the person wants counts more than a look that runs, and that one shall not say anything afterwards. */
  function instead(patch: Partial<Update>, job: (found: Latest) => Promise<void>): void {
    const found = latest!;
    looking?.abort();
    looking = null;
    isOfLook = isAsked = false;
    set({ ...patch, trouble: null });
    void inTurn(() => job(found));
  }

  async function get({ version, files }: Latest): Promise<void> {
    const name = nameOf(version, system);
    const [path, draft] = [join(folder, name), join(folder, `${name}.part`)];
    try {
      const { obstacle, isMoving } = await where();
      if (obstacle !== null) { set({ state: 'there', done: null, trouble: obstacle, isByHand: true }); return; }
      await mkdir(folder, { recursive: true });
      if (await room(folder) < ROOM) throw noRoom();
      await download(call, `${address}/download/v${version}/${name}`, files![system], draft, times.quiet, (done) => set({ done }), over.signal);
      await patiently(() => rename(draft, path), SLOW);
      log(`updates: ${version} is here`);
      set({ state: 'ready', done: null, isMoving });
    } catch (error) {
      await rm(draft, { force: true, maxRetries: 5 }).catch(() => undefined);
      if (!over.signal.aborted) set({ state: 'there', done: null, trouble: told(`${version} not fetched`, error) });
    }
  }

  async function replace({ version, files }: Latest): Promise<void> {
    const path = join(folder, nameOf(version, system));
    const begun = () => { mkdirSync(folder, { recursive: true }); writeFileSync(note, JSON.stringify({ version, from: own })); };
    try {
      const { obstacle, isMoving } = await where();
      if (obstacle !== null) { set({ state: 'there', trouble: obstacle, isByHand: true, isMoving: false }); return; }
      // It may have lain there for days, where every program of this person can write.
      if (!await isWhole(path, files![system])) {
        await rm(path, { force: true }).catch(() => undefined);
        set({ state: 'there', trouble: told(`${version} not installed`, spoilt()), isMoving: false });
        return;
      }
      set({ isMoving });
      if (await install(path, version, begun)) log(`updates: ${version} takes over`); else set({ state: 'ready' });
    } catch (error) {
      // When Windows does not let go of it the next start takes it away. This one goes on.
      await rm(note, { force: true, maxRetries: 5 }).catch(() => undefined);
      set({ state: 'ready', trouble: told(`${version} not installed`, error) });
    }
  }

  return {
    state: () => now,
    step(step) {
      if (over.signal.aborted) return;
      if (step === 'page') openAddress(`${address}/latest`);
      else if (step === 'look' && now.state !== 'getting' && now.state !== 'installing') begin(true);
      else if (step === 'get' && now.state === 'there' && !now.isByHand) instead({ state: 'getting', done: 0 }, get);
      else if (step === 'install' && now.state === 'ready') instead({ state: 'installing' }, replace);
    },
    listen(heard) { listeners.add(heard); return () => { listeners.delete(heard); }; },
    start() {
      if (left) { failed(left); left = null; }
      void inTurn(() => tidy());
      later(times.first);
    },
    stop() { over.abort(); clearTimeout(timer); listeners.clear(); },
  };
}
