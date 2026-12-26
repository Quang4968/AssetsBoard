/**
 * Keeps page and files in step. What was edited here is written a moment after the last edit, only the files that differ. What
 * somebody else changed is read and joined in before anything is written, so that nothing is written over it.
 */
import { createQueue } from '../../core/queue.ts';
import type { Api, Host, Id, Request } from '../../shared/types.ts';
import { ApiError, isLost, RETRY } from './api.ts';
import type { Disk, Write } from './disk.ts';
import type { Thing } from './joining.ts';
import { READ_ONLY, cause, refusal, type State } from './state.ts';

const PAUSE = 400;
/** The files are not what this page last read or wrote. */
const CHANGED = 412;
/** So often in a row that is settled by reading again. More would mean that something else is wrong. */
const MOST = 20;
/** The server was started anew and knows this page no longer. */
const FORGOTTEN = 401;
/** The server takes nothing at all for now: it does not let this page in, or another window writes. */
const SHUT = [FORGOTTEN, 403, 423];

export interface Saving {
  /** Something changed here: it is saved in a moment. */
  touch(): void;
  /** Something changed outside: it is read now. `board`: the open board too, not only the project. */
  reread(board: boolean): void;
  /**
   * Reads and saves now. Rejects with the sentence of the notice when that cannot be done; the tries go on. A single thing that
   * the server refuses for good does not count: the person was told, and `disk.holds` knows.
   */
  flush(): Promise<void>;
  /** Something waits to be read or saved. */
  busy(): boolean;
  /** Nothing can be saved for now. The person knows, and `renewed` follows. */
  failing(): boolean;
  /** Somebody works on something that is not on the board yet, see Store.setUnsaved. */
  hold(isOn: boolean): void;
  /** Writes a new request, then lets it be shown. Whoever makes it hears when that fails; it is not tried again. */
  request(request: Request, show: () => void): Promise<void>;
  /** This board is gone, and whatever was not saved of it with it. */
  forget(slug: string): void;
  stop(): void;
}

interface Parts {
  state: State; disk: Disk; api: Api; host: Host;
  /** The files were read again, or saving works again after it failed. */
  renewed(): void;
  /** The open board can no longer be read: its files are gone, or torn. */
  lost(error: unknown): void;
}

export function createSaving({ state, disk, api, host, renewed, lost }: Parts): Saving {
  /** One thing at a time: of two writes the older one could end up on the disk, and what is read during a write may be older than it. */
  const inTurn = createQueue();
  let running: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let edits = 0;
  /** Writes that were begun. */
  let sent = 0;
  /** `edits` when everything was sent because the page went out of sight, and the end of that. */
  let hurried = 0;
  let hurrying: Promise<unknown> = Promise.resolve();
  let wanted: { board: boolean } | null = null;
  /** What the server does not take as it is, and why. It is left out until the next try, or until something changes. */
  const refused = new Map<Thing, ApiError>();
  /** Refused, alone or among others. From then on each goes by itself, so that only the one it is about is left out. */
  const suspects = new Set<Id>();
  /** The last round could do nothing at all. */
  let blocked = false;
  let tries = 0;
  /** The one notice of a row of failures. */
  let trouble: { text: string; unsaved: boolean } | null = null;
  let told = false;
  let held = false;

  const want = (board: boolean) => { wanted = { board: board || wanted?.board === true }; };
  const pending = (): Write[] =>
    disk.work().map((write) => ({ ...write, things: write.things.filter((thing) => !refused.has(thing)) })).filter(({ things }) => things.length);

  /** Null when it worked, otherwise why the server refuses just this. Throws when it takes nothing at all. */
  async function attempt({ send }: Write, things: Thing[]): Promise<ApiError | null> {
    sent++;
    try { await send(things); return null; } catch (error) {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500 && !SHUT.includes(error.status)) return error;
      throw error;
    }
  }

  async function read(): Promise<void> {
    const { board } = wanted!;
    const { open } = state.get();
    wanted = null;
    await hurrying;
    const before = sent;
    try {
      const project = await api.project();
      const theirs = board && open ? await api.loadBoard(open.slug) : null;
      if (theirs && theirs.board.id !== open!.board.id) throw new ApiError(404, 'Board này đã bị bỏ, và một board khác mang tên của nó.');
      // A page that goes out of sight does not wait for its turn.
      if (sent !== before) { want(board); return; }
      disk.join(project, theirs);
    } catch (error) { if (!isLost(error)) want(board); throw error; }
    refused.clear();
    renewed();
  }

  /** One write after the other, each chosen anew: the state may have changed during the one before. */
  async function inOrder(): Promise<void> {
    const begun = edits;
    const asked = new Set<Thing>();
    let outrun = 0;
    for (;;) {
      while (wanted) await read();
      // An edit has its own pause first, unless someone waits in `flush`, who then comes again.
      const next = edits === begun ? pending()[0] : undefined;
      if (!next) return;
      if (!state.get().project?.writer) throw refusal(READ_ONLY);
      const trusted = next.things.filter(({ id }) => !suspects.has(id));
      const things = trusted.length ? trusted : next.things.slice(0, 1);
      const first = things[0]!;
      const error = await attempt(next, things);
      if (!error) for (const { id } of things) suspects.delete(id);
      // Reading again brings what somebody else changed, or shows that the board is lost. When it does neither, the refusal stands.
      else if (error.status === CHANGED ? outrun++ < MOST : isLost(error) && !asked.has(first)) { asked.add(first); want(true); }
      else {
        if (things.length === 1) refused.set(first, error);
        for (const { id } of things) suspects.add(id);
      }
    }
  }

  async function round(): Promise<void> {
    try { await inOrder(); } catch (error) {
      blocked = true;
      // Only the reading of the open board ends like this. Whoever closes it says why.
      if (isLost(error)) { lost(error); throw error; }
      throw tell(error);
    }
    blocked = false;
    const [why] = refused.values();
    if (why) { tell(why); return; }
    tries = 0;
    if (trouble && !disk.dirty()) well();
  }

  /** Tries again in a while. The person is told once, and again only when the reason is another one. */
  function tell(error: unknown): ApiError {
    const why = refusal(error);
    const unsaved = disk.dirty();
    let what = 'Chưa đọc lại được các file vừa đổi.';
    if (unsaved) what = blocked ? 'Chưa lưu được các thay đổi.' : 'Có thay đổi chưa lưu được, những thay đổi khác vẫn lưu.';
    const comfort = why.status === FORGOTTEN ? '' : `${unsaved ? ' Đừng đóng Asset Board, nó' : ' Asset Board'} đang tự thử lại.`;
    const text = `${what} ${cause(why)}${comfort}`;
    wait(delay());
    tries++;
    if (text !== trouble?.text) { quiet(); state.notify('error', text); trouble = { text, unsaved }; }
    return new ApiError(why.status, text, error);
  }
  const delay = () => RETRY[Math.min(tries, RETRY.length - 1)]!;
  const quiet = () => { if (trouble) state.withdraw(trouble.text); trouble = null; };

  function well(): void {
    if (trouble!.unsaved) state.notify('done', 'Đã lưu lại được mọi thay đổi.');
    quiet();
    renewed();
  }

  function wait(ms: number): void {
    clearTimeout(timer);
    timer = stopped ? undefined : setTimeout(() => { timer = undefined; refused.clear(); quietly(run()); }, ms);
  }
  /** `tell` has told the person. */
  const quietly = (job: Promise<void>) => { job.catch(() => undefined); };

  function run(): Promise<void> {
    running ??= inTurn(round).finally(() => { running = null; ended(); });
    return running;
  }
  /** Something may be left: an edit made meanwhile, a file that has to be read again, or what was refused. */
  function ended(): void {
    report();
    if (!timer && (wanted || pending().length)) wait(PAUSE); else if (!timer && refused.size) wait(delay());
  }

  /** Tells the host whether something is still unsaved, once per change. */
  function report(): void {
    const now = held || disk.dirty();
    if (now !== told) { told = now; host.post({ source: 'ikame-asset-board', type: 'dirty', dirty: now }); }
  }

  /** The page may be gone in a moment: everything is sent at once instead of waiting for one answer after the other. What fails goes the ordinary way next. */
  function hurry(): void {
    if (hurried === edits || !state.get().project?.writer) return;
    hurried = edits;
    clearTimeout(timer);
    timer = undefined;
    hurrying = Promise.allSettled([hurrying, ...pending().map((write) => attempt(write, write.things))]).then(ended);
  }
  const hidden = () => { if (document.visibilityState === 'hidden') hurry(); };
  const leaving = (event: BeforeUnloadEvent) => {
    if (!held && !disk.dirty()) return;
    hurry();
    event.preventDefault();
    event.returnValue = true; // Chromium before 119 asks only for this.
  };
  globalThis.document?.addEventListener('visibilitychange', hidden);
  globalThis.window?.addEventListener('pagehide', hurry);
  globalThis.window?.addEventListener('beforeunload', leaving);

  return {
    touch() { edits++; report(); if (!blocked || !timer) wait(PAUSE); },
    reread(board) { want(board); quietly(run()); },
    async flush() { while (running || blocked || wanted || pending().length) await run(); },
    busy: () => wanted !== null || pending().length > 0,
    failing: () => blocked,
    hold(isOn) { held = isOn; report(); },
    request: (request, show) => inTurn(async () => { sent++; await disk.addRequest(request); show(); }),
    forget(slug) {
      disk.forget(slug);
      if (!disk.dirty()) quiet();
      report();
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      globalThis.document?.removeEventListener('visibilitychange', hidden);
      globalThis.window?.removeEventListener('pagehide', hurry);
      globalThis.window?.removeEventListener('beforeunload', leaving);
    },
  };
}
