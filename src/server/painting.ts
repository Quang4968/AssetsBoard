/**
 * Has ChatGPT draw what requests wait for. Each picture goes into the inbox of its board, the way the chat agent leaves it there, and the page takes it in from
 * there. What is drawn follows the files: a request that was given up is drawn no further, and one that is taken up again goes on.
 */
import { filesFor, type Place } from '../core/handover.ts';
import { AT_ONCE } from '../shared/types.ts';
import type { BoardFull, Id, Painter, Shot, StyleSet, Terms } from '../shared/types.ts';
import type { Account, ChatGpt } from './chatgpt.ts';
import { sleep } from './tasks.ts';
import { absent, capped, dearer, forFree, offline, signedOut, someoneElse, spent, Trouble, type About } from './trouble.ts';

export interface Painting {
  painter(): Painter;
  /** Asks ChatGPT anew how it is. */
  look(): Promise<Painter>;
  signIn(): Promise<Painter>;
  /** Draws every picture of these requests that is waited for. From then on it follows them. `terms`: what the person has agreed to. */
  draw(slug: string, requests: Id[], terms: Terms): Promise<Painter>;
  /** Requests or items of a board were saved. */
  follow(slug: string): void;
  /** The board is gone. */
  leave(slug: string): void;
  /** How many pictures are still to come, counted like people do: a sheet with six items brings six. */
  pictures(): number;
  /** Something is being drawn, and not only waited for. */
  isAtWork(): boolean;
  /** Something about ChatGPT is another now. */
  heard(): void;
  /** Another server has the project now. What was not begun is left to that one. */
  letGo(): void;
  stop(): Promise<void>;
}

export interface Parts {
  chatgpt: Omit<ChatGpt, 'write'>;
  /** A board as it is on the disk now, and the styles. Fails when there is no such board. */
  read(slug: string): Promise<{ full: BoardFull; styles: StyleSet[] }>;
  /** Names of the files in the inbox of a board. */
  inbox(slug: string): Promise<string[]>;
  /** Where a file of the project really is, once it could be opened. Null when there is none. Refuses what lies outside. */
  find(place: Place): Promise<string | null>;
  /** Puts a file into the inbox. False when the board is gone. */
  put(slug: string, file: string, data: string | Buffer): Promise<boolean>;
  /** Why something could not be written, as a sentence for the person. */
  why(error: unknown): string;
  /** Something about it is another now. */
  changed(): void;
  failed(error: unknown): void;
  log(line: string): void;
  /** ms, see PAUSES. */
  pauses?: number[];
}

/** `vain`: so often it came to nothing although there was a line. `until`: so long it waits for the person's word on what it may cost, see WORD. */
interface Job extends About { slug: string; request: Id; file: string; prompt: string; places: Place[]; stop: AbortController; hasBegun: boolean; vain: number; until: number }

const UNEXPECTED = 'Asset Board gặp lỗi khi nhờ ChatGPT vẽ. Vẽ lại; vẫn lỗi thì đóng Asset Board rồi mở lại.';
const GIVEN_UP = new Error('given up');
const reasonFile = (file: string): string => file.replace(/\.png$/, '.error.txt');
/** ms between two tries, while there is no line to OpenAI or the disk takes nothing. The last one repeats. */
const PAUSES = [15_000, 30_000, 60_000, 120_000];
/**
 * ms. The page saves a request that is taken up again, and right behind that it says what the person has agreed to. Until then the old word shall not turn away
 * what they have just said yes to.
 */
const WORD = 2000;
/** Each try costs the person something, so there is an end to it. */
const MOST_TRIES = 5;
/** So often a board may be missing before it counts as gone. */
const MOST_MISSED = 4;
const AWAY = 'Không thấy thư mục của board nên ảnh vừa vẽ chưa có chỗ để. Asset Board đang đợi và thử lại.';
const IN_VAIN = `ChatGPT thử ${MOST_TRIES} lần vẫn chưa vẽ được ảnh này. Vẽ lại sau, hoặc đổi mô tả.`;

/** Why ChatGPT may not be asked for anything, whatever it is. What costs less than the person has agreed to is fine. */
export function obstacleTo({ state, pays, who, back }: Account, agreed: Terms | null): Trouble | null {
  if (state === 'spent') return spent(back);
  if (state === 'capped') return capped();
  if (state === 'free') return forFree();
  if (state === 'missing' || state === 'old') return absent();
  if (state !== 'ready') return signedOut();
  if (who !== agreed?.who) return someoneElse();
  return pays === 'plan' || pays === agreed.pays || (pays === 'unknown' && agreed.pays === 'credits') ? null : dearer();
}

export function createPainting({ chatgpt, read, inbox, find, put, why: whyNot, changed, failed, log, pauses = PAUSES }: Parts): Painting {
  /** What is drawn now or waits for its turn, the first one first. By board and file. */
  const jobs = new Map<string, Job>();
  /** The requests it was asked for, by board. */
  const asked = new Map<string, Set<Id>>();
  /** When the last job for a file ended. What was read before that does not know what came of it, and would have the picture drawn and paid for once more. */
  const ended = new Map<string, number>();
  let clock = 0;
  const runs = new Set<Promise<void>>();
  let agreed: Terms | null = null;
  /** Nothing is begun until then. `tries`: so often in a row that did not help. */
  let pause: { why: string; timer: NodeJS.Timeout } | null = null;
  let tries = 0;
  /** After a pause it is asked how ChatGPT is before anything is begun: a picture that is only tried costs something. */
  let hasLooked = false;
  let isLooking = false;
  let last = chatgpt.account().state;
  /** Another server has the project by now. What is begun here comes to its end, and nothing more. */
  let isLost = false;
  /** Pictures that are drawn and find no place on the disk, and why. */
  let stuck = 0;
  let noRoom = '';
  let word: NodeJS.Timeout | undefined;
  let stopped = false;

  const pauseAfter = (n: number) => pauses[Math.min(n, pauses.length - 1)]!;
  const tell = () => { if (!stopped) changed(); };
  const queued = () => [...jobs.values()].filter(({ hasBegun }) => !hasBegun);

  /** Begins as many as there is room for. */
  function go(): void {
    const waiting = queued();
    if (stopped || pause || stuck || isLooking || !waiting.length) return;
    const { state } = chatgpt.account();
    if (!hasLooked && (tries || state === 'looking' || state === 'offline')) {
      isLooking = true;
      void chatgpt.look().catch(failed).finally(() => { isLooking = false; hasLooked = true; go(); });
      return;
    }
    if (state === 'offline') { hold(offline().message); return; }
    if (state === 'signing') { hold('Đang chờ bạn đăng nhập ChatGPT'); return; }
    const no = obstacleTo(chatgpt.account(), agreed);
    if (no) {
      const now = performance.now();
      const isDue = ({ until }: Job) => until <= now;
      if (!waiting.every(isDue)) { clearTimeout(word); word = setTimeout(go, WORD); }
      turnAway(waiting.filter(isDue), no.message);
      return;
    }
    // After a pause one goes ahead to see how it is now.
    const room = (tries ? 1 : AT_ONCE) - (jobs.size - waiting.length);
    for (const job of waiting.slice(0, Math.max(0, room))) {
      job.hasBegun = true;
      const run: Promise<void> = work(job).catch(failed).finally(() => { runs.delete(run); go(); });
      runs.add(run);
    }
  }

  /** Every one of them gets the reason in place of its picture. */
  function turnAway(those: Job[], reason: string): void {
    for (const job of those) {
      job.hasBegun = true;
      const run: Promise<void> = land(job, reasonFile(job.file), reason).then(() => undefined, failed).finally(() => { runs.delete(run); done(job); go(); });
      runs.add(run);
    }
  }

  function done(job: Job): void {
    const key = `${job.slug}/${job.file}`;
    if (jobs.get(key) === job) { jobs.delete(key); ended.set(key, ++clock); }
    if (stopped) return;
    tell();
    if (jobs.size) return;
    rested();
    // What is left to the person is another number now.
    void chatgpt.look();
  }

  function hold(why: string): void {
    if (pause || stopped) return;
    hasLooked = false;
    pause = { why, timer: setTimeout(wake, pauseAfter(tries++)) };
    tell();
  }
  /** Nothing stands in the way any more, as far as anybody knows. */
  function rested(): void {
    clearTimeout(pause?.timer);
    pause = null;
    tries = 0;
  }
  function wake(): void {
    if (!pause) return;
    clearTimeout(pause.timer);
    pause = null;
    tell();
    go();
  }

  async function work(job: Job): Promise<void> {
    const { file, prompt, things, isTyped, stop: { signal } } = job;
    try {
      const { picture, taken } = await chatgpt.draw({ prompt, things, isTyped, files: await Promise.all(job.places.map(real)), who: agreed?.who ?? null }, signal);
      // There is a line, whatever the others have found.
      tries = 0;
      wake();
      // Once nobody wants it any more nothing of it is left behind. While it finds no place the file of Codex is all there is of it.
      if (signal.aborted || await land(job, file, picture)) await taken();
    } catch (error) {
      if (signal.aborted) return;
      if (!(error instanceof Trouble)) failed(error);
      const { message, reach, kind } = error instanceof Trouble ? error : new Trouble(UNEXPECTED);
      if (kind) log(`chatgpt: no picture, ${kind}`);
      // Whoever has the project now sees to it.
      if (reach !== 'one' && isLost) { drop(job); return; }
      const isInVain = reach === 'wait' && ++job.vain >= MOST_TRIES;
      if (reach === 'wait' && !isInVain) { again(job); hold(message); return; }
      // The others would only be told the same, one after the other.
      if (reach === 'all') { turnAway([job, ...queued()], message); return; }
      await land(job, reasonFile(file), isInVain ? IN_VAIN : message);
    }
    done(job);
  }

  /** It goes to the end of the line: when it is not ChatGPT but this very picture, the others shall not wait for it. */
  function again(job: Job): void {
    const key = `${job.slug}/${job.file}`;
    if (jobs.get(key) !== job) return;
    job.hasBegun = false;
    jobs.delete(key);
    jobs.set(key, job);
  }

  async function real(place: Place): Promise<string> {
    const what = `${place[0] === 'styles' ? 'ảnh mẫu' : 'ảnh gửi kèm'} “${place.at(-1)}”`;
    let path: string | null;
    // One that somebody holds is there: to look for it would lead nowhere.
    try { path = await find(place); } catch (error) {
      failed(error);
      throw new Trouble(`Không mở được file ${what} nên chưa nhờ ChatGPT vẽ. ${whyNot(error)}`, 'one', 'blocked file');
    }
    if (path) return path;
    throw new Trouble(`Không thấy file ${what} trong project nên chưa nhờ ChatGPT vẽ.`, 'one', 'no file');
  }

  /**
   * Lays a file into the inbox. When the disk takes nothing it is tried again for as long as it takes, and until then nothing new is begun: what finds no place
   * would be paid for in vain. False when nothing came of it, because nobody wants it any more or the board is gone. Whoever removes a board here says so, see
   * `leave`. One that is just not there may be back in a moment: its disk has fallen asleep, or Git is at work.
   */
  async function land({ slug, stop: { signal } }: Job, file: string, data: string | Buffer): Promise<boolean> {
    let isStuck = false;
    let missed = 0;
    try {
      for (let n = 0; !stopped && !signal.aborted; n++) {
        try {
          if (await put(slug, file, data)) return true;
          if (++missed >= MOST_MISSED) { log(`painting: ${file} finds no board any more`); leave(slug); return false; }
          if (!isStuck) { isStuck = true; stuck++; }
          noRoom = AWAY;
          tell();
        } catch (error) {
          if (!isStuck) { isStuck = true; stuck++; failed(error); }
          noRoom = whyNot(error);
          tell();
        }
        await Promise.race([sleep(pauseAfter(n)), new Promise((over) => { signal.addEventListener('abort', over, { once: true }); })]);
      }
      return false;
    } finally { if (isStuck && !--stuck) { tell(); go(); } }
  }

  /** Brings the jobs of these requests in line with their files. `isWord`: the person has just asked for them. */
  async function align(slug: string, ids: Id[], isWord = false): Promise<void> {
    const start = ++clock;
    const [{ full, styles }, there] = await Promise.all([read(slug), inbox(slug)]);
    if (stopped) return;
    let isNew = false;
    // An item whose file cannot be read has not left the board.
    const known = new Set([...full.items.map(({ id }) => id), ...full.unreadable]);
    for (const id of ids) {
      const request = full.requests.find((one) => one.id === id);
      // Its file cannot be read for now, or Git has it away. What is begun already goes on.
      if (!request) continue;
      // Its text is not here: it was made on another machine, and there it is drawn.
      const isOurs = request.by === 'chatgpt' && !full.elsewhere.includes(id);
      if (!isOurs || request.shots.every(({ state }) => state === 'done')) asked.get(slug)?.delete(id);
      const style = styles.find((one) => one.id === request.styleId) ?? null;
      const isWanted = ({ state, items }: Shot) => isOurs && state === 'waiting' && items.some((item) => known.has(item));
      const wanted = new Map(request.shots.filter(isWanted).map((shot) => [shot.file, shot]));
      for (const job of [...jobs.values()]) if (job.slug === slug && job.request === id && !wanted.has(job.file)) drop(job);
      for (const [file, shot] of wanted) {
        const key = `${slug}/${file}`;
        const places = filesFor(full, shot, style);
        // It lies in the inbox, and the page has not had the time to take it in.
        const hasCome = there.includes(file) || there.includes(reasonFile(file)) || (ended.get(key) ?? 0) > start;
        if (!places || hasCome) continue;
        const order = { prompt: shot.prompt, places, things: shot.items.length, isTyped: shot.wish !== '' };
        const job = jobs.get(key);
        const until = isWord ? 0 : performance.now() + WORD;
        if (job) { if (!job.hasBegun) Object.assign(job, order, isWord && { until }); continue; }
        jobs.set(key, { slug, request: id, file, ...order, stop: new AbortController(), hasBegun: false, vain: 0, until });
        isNew = true;
      }
    }
    if (isNew) tell();
    go();
  }

  function drop(job: Job): void {
    jobs.delete(`${job.slug}/${job.file}`);
    job.stop.abort(GIVEN_UP);
    // What comes next has nothing to do with the trouble of before.
    if (!jobs.size) rested();
    tell();
  }

  function leave(slug: string): void {
    asked.delete(slug);
    for (const job of [...jobs.values()]) if (job.slug === slug) drop(job);
    go();
  }

  const painter = (): Painter => ({ ...chatgpt.account(), drawing: [...jobs.values()].map(({ file }) => file), waits: jobs.size ? (stuck ? noRoom : pause?.why ?? null) : null });
  return {
    painter, leave,
    async look() { await chatgpt.look(); return painter(); },
    async signIn() { await chatgpt.signIn(); return painter(); },
    async draw(slug, requests, terms) {
      agreed = terms;
      isLost = false;
      // The person has just seen that it draws: the pause was about something that is over.
      if (chatgpt.account().state === 'ready') rested();
      const mine = asked.get(slug) ?? new Set<Id>();
      asked.set(slug, mine);
      for (const id of requests) mine.add(id);
      await align(slug, requests, true);
      return painter();
    },
    follow(slug) { const ids = [...asked.get(slug) ?? []]; if (ids.length) align(slug, ids).catch(failed); },
    heard() {
      const { state } = chatgpt.account();
      // The line is back, or somebody has signed in: nobody has to wait for the end of the pause.
      if (state === 'ready' && last !== 'ready' && pause && !isLooking) wake();
      last = state;
    },
    isAtWork: () => !pause && !stuck && [...jobs.values()].some(({ hasBegun }) => hasBegun),
    letGo() { isLost = true; asked.clear(); for (const job of queued()) drop(job); },
    pictures: () => [...jobs.values()].reduce((sum, { things }) => sum + things, 0),
    async stop() {
      stopped = true;
      for (const timer of [pause?.timer, word]) clearTimeout(timer);
      for (const { stop } of jobs.values()) stop.abort(GIVEN_UP);
      await chatgpt.stop();
      // One that still tries to write to a disk that takes nothing holds nobody back.
      await Promise.race([Promise.all(runs), sleep(1000)]);
    },
  };
}
