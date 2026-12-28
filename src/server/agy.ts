/**
 * Gemini on this machine: the Antigravity CLI of Google, which the server starts by itself and asks with the account that is signed in there. Google allows that to somebody
 * who asks each question themselves, with the program as it is, see https://antigravity.google/terms. So it is only asked when a person has pressed for it, never a second time
 * by itself, and signing in is between them and that program alone.
 */
import { join } from 'node:path';
import { setTimeout as after } from 'node:timers/promises';
import { createQueue } from '../core/queue.ts';
import type { Local } from '../shared/types.ts';
import { aborted, familyOf, makeDesk, pick, startAgy, type AgyLine, type Session } from './agyline.ts';
import { createPrograms, type Agy } from './agyprogram.ts';
import { createTraces } from './agytraces.ts';
import { answerIn, backIn, notNow, partsOf, spentUntil, troubleIn, troubleOf } from './agywords.ts';
import type { Question } from './chatgpt.ts';
import type { Program } from './codex.ts';
import { codeOf } from './errors.ts';
import { LineError } from './line.ts';
import { plainly } from './private.ts';
import { Trouble } from './trouble.ts';
import type { LocalWriter } from './writers.ts';

export interface AgyOptions {
  /** Of this program: Google wants to know who asks. */
  version: string;
  /** A folder of this program alone: what is fetched lies there, and there is no project around it. */
  folder: string;
  /** Default: that of the person. Only then the usual folders for programs count as well. */
  home?: string;
  fetch: typeof fetch;
  log(line: string): void;
  /** A stand-in, for tests. */
  program?: Program;
  /**
   * ms. After `idle` without anything to do the program ends, and after `settle` more its conversations are removed once the oldest one is as old as `kept`. `signing` is the
   * time to sign in, and an answer that is not there after `late` is not waited for. Whoever looks waits no longer than `soon`. Where something is missing the next look that
   * comes after `fresh` looks anew.
   */
  times?: Partial<typeof USUAL>;
}

const USUAL = {
  idle: 120_000, settle: 2000, signing: 300_000, late: 90_000, soon: 25_000, fresh: 1000,
  // Windows cannot end what may be left behind by that, see agytraces.ts. So there it is done once a day at most.
  kept: process.platform === 'win32' ? 86_400_000 : 0,
};
/** ms. So long it is taken for granted that it can still be asked, or that nothing is left of the plan. A question finds out soon enough when it is otherwise. */
const KNOWN = 600_000;
/** ms that it has to come to its end, and when this program ends as well. */
const [FORCE, LAST] = [3000, 800];
const LOOKING: Local = { state: 'looking', done: null, back: null, asked: null };

/** One that runs. `session`: waits for its question. `spoilt`: models that were not there when they were asked. `begun`: ms, null once that was written down. */
interface Run { agy: Agy; line: AgyLine; session: Session | null; spoilt: Set<string>; begun: number | null }
/** The person has pressed something else meanwhile, or the server stops. */
class Overtaken extends Error {}

/** They keep an account out. Another one may get in. */
const OF_ACCOUNT = ['forbidden', 'closed', 'unverified'];
/** The states that trouble leads to, by its kind. A program that does not hold out needs the same as an old one, and an account that is kept out the same as none. */
const STATES: Record<string, Local['state']> = { missing: 'missing', old: 'old', broken: 'old', offline: 'offline', out: 'out', forbidden: 'out', closed: 'out', unverified: 'out' };

const wait = (ms: number): Promise<void> => after(ms, undefined, { ref: false });

export function createAgy({ version, folder, home, fetch: call, log, program, times }: AgyOptions): LocalWriter {
  const { idle: IDLE, settle: SETTLE, kept: KEPT, signing: SIGNING, late: LATE, soon: SOON, fresh: FRESH } = { ...USUAL, ...times };
  const desk = join(folder, 'desk');
  const programs = createPrograms({ folder: join(folder, 'program'), home, fetch: call, program });
  const traces = createTraces(join(folder, 'asked'), KEPT, log);
  const inTurn = createQueue();
  let now = LOOKING;
  /** When that was found out, or why it is so was told. */
  let since = -Infinity;
  /** What went wrong while nobody waited for it. The next look tells it. */
  let untold: Trouble | null = null;
  /** Why Google does not let in the account that is signed in. A question may find that out while its program has nothing to say against it. */
  let barred: Trouble | null = null;
  let run: Run | null = null;
  /** Programs that have ended before anybody could ask them anything. As long as there is another one they are left out. */
  const dead = new Set<string>();
  const lines = new Set<AgyLine>();
  /** Another number each time that the one that runs is let go of. */
  let turn = 0;
  let opening: Promise<Run> | null = null;
  let looking: Promise<void> | null = null;
  let signing: object | null = null;
  let fetching: { stop: AbortController; over: Promise<void> } | null = null;
  /** Those that are put, and those that wait for that. */
  let questions = 0;
  let idle: NodeJS.Timeout | undefined;
  let stopped = false;

  const isBusy = () => questions > 0 || opening !== null || signing !== null || fetching !== null;
  function be(state: Local['state'], more: Partial<Local> = {}): void { now = { ...LOOKING, state, ...more }; since = Date.now(); }

  // ---------------------------------------------------------------- the program

  /** The first one on this machine that answers. */
  async function start(): Promise<Run> {
    const mine = turn;
    const mayGoOn = () => { if (stopped || mine !== turn) throw new Overtaken(); };
    const { all, isOld } = await programs.find();
    if (all.length) await makeDesk(desk);
    for (const agy of all.filter(({ program: [command] }) => !dead.has(command))) {
      let line: AgyLine | null = null;
      try {
        mayGoOn();
        const begun = Date.now();
        const it = line = startAgy(agy, desk);
        lines.add(it);
        void it.gone.then(() => { lines.delete(it); });
        await it.greet(version);
        mayGoOn();
        const one: Run = run = { agy, line: it, session: null, spoilt: new Set(), begun };
        void it.gone.then(async () => {
          if (run === one) run = null;
          await wait(SETTLE);
          // Another one may have begun meanwhile. When that has ended, those of this one go with its own.
          if (!stopped && !run && !isBusy()) await traces.remove(agy);
        }).catch((error: unknown) => log(`gemini: ${codeOf(error)}`));
        return one;
      } catch (error) {
        line?.end(0);
        if (error instanceof Overtaken) throw error;
        leaveOut(agy, error);
      }
    }
    // The next time each of them gets another chance.
    dead.clear();
    throw notNow(all.length ? 'broken' : isOld ? 'old' : 'missing');
  }
  function leaveOut({ version: its, program: [command] }: Agy, error: unknown): void {
    dead.add(command);
    // Nobody has asked it anything yet, so nothing of that is in what it complains about.
    log(`gemini: ${its} does not hold out: ${plainly(error instanceof Error ? error.message : String(error))}`);
  }
  async function begin(mine: Run): Promise<Run> {
    const session = await mine.line.open();
    if (run !== mine) throw new Overtaken();
    // Only that shows when it has no line to Google, and it does not find one later by itself.
    if (!session.models.length) throw notNow('offline');
    mine.session = session;
    be('ready');
    const { agy, begun } = mine;
    if (begun !== null) log(`gemini: ${agy.version}${agy.isOurs ? ', fetched here,' : ''} is ready after ${Date.now() - begun} ms with ${session.models.map(({ id }) => id).join(', ')}`);
    mine.begun = null;
    return mine;
  }
  async function openAnew(): Promise<Run> {
    const mine = turn;
    for (;;) {
      let one: Run | null = null;
      try {
        one = run ?? await start();
        return one.session ? one : await begin(one);
      } catch (error) {
        if (mine !== turn) throw new Overtaken();
        // One that has been ready before may be so again.
        if (!one || one.begun === null || !(error instanceof LineError && error.kind === 'gone')) throw error;
        run = null;
        leaveOut(one.agy, error);
      }
    }
  }
  /** One that runs, with a conversation that waits for its question. Whoever needs that at the same time gets the same. */
  const open = (): Promise<Run> => (opening ??= openAnew().finally(() => { opening = null; }));

  function letGo(patience = FORCE): void {
    turn++;
    run?.line.end(patience);
    run = null;
  }
  /** It takes a lot of memory, and nobody may want anything of it for a long time. */
  function rest(): void {
    clearTimeout(idle);
    if (!stopped) (idle = setTimeout(() => { if (!isBusy()) letGo(); }, IDLE)).unref();
  }

  /** What it means for the person. From then on `now` says how Gemini is, and one that is of no more use is let go of. `what`: what there was to be. */
  function takeIn(error: unknown, what: 'answer' | 'sign-in' | 'line'): Trouble {
    const trouble = troubleOf(error instanceof Overtaken ? new LineError('gone', '') : error, what !== 'line');
    const { kind } = trouble;
    // As it is on most machines, and a page that waits for it looks every few seconds.
    if (kind !== 'missing') log(`gemini: no ${what}, ${kind}${error instanceof LineError && error.code ? ` (${error.code})` : ''}`);
    if (OF_ACCOUNT.includes(kind)) barred = trouble; else if (kind === 'out') barred = null;
    // Only Google can say that.
    if (kind === 'old' && run) programs.retire(run.agy.version);
    const state = STATES[kind] ?? { answer: null, 'sign-in': 'out', line: 'offline' }[what] as Local['state'] | null;
    if (state) be(state);
    if (state || !(error instanceof Trouble)) letGo();
    return trouble;
  }

  // ---------------------------------------------------------------- what the person can do about it

  async function lookAnew(): Promise<void> {
    const from = Date.now();
    // Whoever does not wait for the end of it shall look again, and not take how it was for how it is.
    be('looking');
    try {
      await open();
      // That stays so until another one signs in, or a question goes well.
      if (barred) throw barred;
      be('ready');
    } catch (error) {
      if (error instanceof Overtaken) return;
      const trouble = takeIn(error, 'line');
      // Meanwhile the network may have come back.
      since = from;
      // Unless it is just what the state says.
      if (trouble.kind !== now.state) untold = trouble;
    } finally { rest(); }
  }
  const holds = (): number => {
    if (now.state === 'spent' && now.back) return Date.parse(now.back) - since;
    return now.state === 'ready' || now.state === 'spent' ? KNOWN : FRESH;
  };

  async function signIn(): Promise<void> {
    const mine = signing = {};
    // Its page is closed with it, and the next one opens it anew.
    letGo(LAST);
    be('signing');
    try {
      const one = await start();
      if (barred?.kind === 'forbidden') await one.line.signOut().catch(() => undefined);
      await one.line.signIn(SIGNING);
      barred = null;
      // How long the person took says nothing about the program.
      one.begun = Date.now();
      await begin(one);
    } catch (error) {
      if (signing !== mine || error instanceof Overtaken) return;
      const isLine = error instanceof LineError;
      // The person has closed the page, or has left it alone.
      const isGivenUp = isLine && (error.code === -32800 || error.kind === 'silent');
      const trouble = takeIn(isGivenUp ? notNow('out') : error, 'sign-in');
      if (isGivenUp || now.state !== 'out') return;
      const isBlind = isLine && /^No browser/i.test(error.message);
      if (isBlind) untold = new Trouble('Chưa mở được trình duyệt để đăng nhập Google. Bạn tự mở trình duyệt lên rồi bấm đăng nhập lại.', 'one', 'no browser');
      else untold = OF_ACCOUNT.includes(trouble.kind) ? trouble : new Trouble('Đăng nhập Google chưa xong. Bấm đăng nhập lại lần nữa.', 'one', 'no sign-in');
    } finally { if (signing === mine) { signing = null; rest(); } }
  }

  function get(): void {
    const [before, stop] = [[now, since] as const, new AbortController()];
    // Whatever has begun would say something else in a moment.
    signing = null;
    letGo();
    be('getting', { done: 0 });
    const over = programs.get((done) => { now = { ...now, done }; }, stop.signal).then(() => {
      // The next look sees what is there now.
      [now, since] = [LOOKING, -Infinity];
      log('gemini: fetched');
    }, (error: Trouble) => {
      [now, since] = before;
      untold = error;
      log(`gemini: not fetched, ${error.kind}`);
    }).finally(() => { fetching = null; });
    fetching = { stop, over };
  }

  // ---------------------------------------------------------------- a question

  async function put(question: Question, signal: AbortSignal): Promise<string> {
    if (now.state === 'getting' || now.state === 'signing') throw notNow(now.state);
    // It may be days, and the person may have taken a larger plan meanwhile.
    if (now.state === 'spent' && now.back && Date.parse(now.back) > Date.now() && Date.now() - since < KNOWN) throw spentUntil(now.back);
    const parts = partsOf(question);
    const mine = await open();
    signal.throwIfAborted();
    // Each question has a conversation of its own: in the same one it would only be more of the last.
    const session = mine.session!;
    mine.session = null;
    if (!pick(session.models, mine.spoilt)) mine.spoilt.clear();
    const model = pick(session.models, mine.spoilt);
    if (!model) throw new Trouble('Tài khoản Google này không có model Gemini nào để viết mô tả. Dùng khoá Gemini, hoặc chọn AI khác để viết.', 'one', 'no Gemini');
    // Also when it is the one that is named already: that one may not have been taken up, and then the question fails.
    await session.use(model);
    await traces.note(session.id);
    const from = new Date();
    const { text, end, tokens } = await mine.line.put(session, parts, AbortSignal.any([signal, AbortSignal.timeout(LATE)]));
    const at = new Date();
    log(`gemini: ${model} has ended after ${at.getTime() - from.getTime()} ms with ${end}, ${tokens ?? '?'} tokens read`);
    const answer = answerIn(text, question.schema);
    if (answer) { barred = null; be('ready'); return answer; }
    const trouble = troubleIn(text, end, at);
    if (trouble.kind === 'spent') be('spent', { back: backIn(text, at) });
    // It may be a passing fault of theirs, or the model is gone. The next press asks another one, and so it helps against both.
    if (trouble.kind === 'no model') mine.spoilt.add(familyOf(model));
    throw trouble;
  }

  return {
    async look() {
      if (looking || (!stopped && !untold && !isBusy() && Date.now() - since >= holds())) {
        looking ??= lookAnew().finally(() => { looking = null; });
        await Promise.race([looking, wait(SOON)]);
      }
      const trouble = untold;
      untold = null;
      if (trouble) { since = Date.now(); throw trouble; }
      return now;
    },
    async step(step) {
      if (!stopped && !fetching && !questions) {
        untold = null;
        if (step === 'get') get();
        if (step === 'signIn') void signIn();
      }
      return now;
    },
    async ask(question, _about, signal) {
      signal.throwIfAborted();
      questions++;
      const answer = inTurn(async () => {
        signal.throwIfAborted();
        try { return await put(question, signal); } catch (error) { throw signal.aborted ? error : takeIn(error, 'answer'); }
      }).finally(() => { questions--; rest(); });
      // Whoever has thought better of it does not wait until it has stopped.
      return Promise.race([answer, aborted(signal)]);
    },
    async stop() {
      stopped = true;
      clearTimeout(idle);
      fetching?.stop.abort();
      letGo(LAST);
      const all = [...lines];
      for (const line of all) line.end(LAST);
      await Promise.race([Promise.all([fetching?.over, ...all.map((line) => line.gone)]), wait(LAST + 1000)]);
    },
  };
}
