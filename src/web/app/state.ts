/** What the screens see, and the few things every part of the store does with it. */
import { isShown } from '../../core/board.ts';
import { NO_SHELF, shelfIn, type Shelf } from '../../core/library.ts';
import { lacking } from '../../core/missing.ts';
import { withPlaces } from '../../core/places.ts';
import { coming, isNeeded } from '../../core/request.ts';
import type { AppState, BoardFull, Id, Notice, NoticeMore, Project, Request, StyleSet, ViewState } from '../../shared/types.ts';
import { ApiError, isSilent } from './api.ts';

export const READ_ONLY = 'Asset Board khác đang mở project này nên ở đây chỉ xem được. Đóng nó, kể cả cửa sổ dòng lệnh (Terminal) nếu có, để sửa ở đây.';
export const NO_BOARD = 'Chưa mở board nào. Hãy tạo hoặc mở một board trước.';
const SHOWN = 5000;
/** With a button that takes something back it stays a little longer. */
const SHOWN_LONGER = 9000;

export interface State {
  get(): AppState;
  set(patch: Partial<AppState>): void;
  subscribe(listen: (state: AppState) => void): () => void;
  /** Shows the open board as it is now, with a place for every picture. The view lets go of what is gone. */
  show(open: BoardFull, view?: Partial<ViewState>): void;
  /** Changes the view alone. */
  look(patch: Partial<ViewState>): void;
  /** The open board when it may be edited, otherwise the person is told why not. */
  editable(): BoardFull | null;
  /** The same for an action that owes an answer: it throws the sentence. */
  demand(): BoardFull;
  /** The same for what belongs to the project and not to a board. */
  writable(): boolean;
  /** A notice with the same text is replaced, so one thing is never told twice. One that offers all requests stays while something waits. */
  notify(kind: Notice['kind'], text: string, more?: NoticeMore): void;
  /** Pictures that a person put somewhere on this page: there they stay, whatever place another window finds for them meanwhile. */
  readonly placed: Set<Id>;
  /** Another step was made or taken back, or another board is open: what a notice offers to undo is not the last one any more. */
  stepped(): void;
  dismiss(id: number): void;
  /** Takes back a notice that is no longer true. */
  withdraw(text: string): void;
  /** What was said when this request was handed over is over once it is taken back. */
  askedNoMore(request: Id): void;
  /** Says what `who` does in the background; null when it is done. */
  working(who: string, text: string | null): void;
  /** Work on the open board that has to end before another board takes its place. */
  during<T>(job: Promise<T>): Promise<T>;
  busy(): boolean;
  /** Resolves when no such work is left. */
  idle(): Promise<void>;
  stop(): void;
}

export type Tastes = Pick<ViewState, 'backdrop' | 'names' | 'arrows' | 'dots' | 'artist' | 'writer' | 'writesFirst'>;

export function createState({ theme, can }: Pick<AppState, 'theme' | 'can'>, tastes: Tastes): State {
  let state: AppState = {
    ready: false, failure: null, theme, can, connected: true, project: null, open: null, canUndo: false, canRedo: false, painter: null, writers: null, lore: null, locals: {}, left: [], update: null, working: null, notices: [],
    view: { filter: 'all', search: '', chosen: [], ...tastes, rejected: false, left: null, right: null, item: null, pasting: null },
  };
  const listeners = new Set<(state: AppState) => void>();
  const timers = new Map<number, ReturnType<typeof setTimeout>>();
  const doing = new Map<string, string>();
  const jobs = new Set<Promise<unknown>>();
  let queued = false;
  let last = 0;

  function tell(): void {
    queued = false;
    // One screen that breaks must not keep the others from the news.
    for (const listen of [...listeners]) try { listen(state); } catch (error) { console.error(error); }
  }

  function set(patch: Partial<AppState>): void {
    if (Object.entries(patch).every(([name, value]) => state[name as keyof AppState] === value)) return;
    const { open } = state;
    state = { ...state, ...patch };
    if (!queued) { queued = true; queueMicrotask(tell); }
    for (const { id, offersAll, asks, restores } of state.notices) {
      const isSame = state.open?.slug === open?.slug;
      // Its button would have nothing to hand over, or the requests of another board. Or all pictures it speaks of are here, and the files of those it names.
      if ((offersAll && !(isSame && isAwaiting(state.open))) || (asks && isOver(state.open, asks)) || (restores && !(isSame && state.open && lacking(state.open, restores).length))) dismiss(id);
    }
  }

  function dismiss(id: number): void {
    clearTimeout(timers.get(id));
    timers.delete(id);
    if (state.notices.some((notice) => notice.id === id)) set({ notices: state.notices.filter((notice) => notice.id !== id) });
  }

  const askedNoMore = (request: Id) => { for (const { id, asks } of state.notices) if (asks?.includes(request)) dismiss(id); };
  const withdraw = (text: string) => { for (const notice of state.notices) if (notice.text === text) dismiss(notice.id); };

  function notify(kind: Notice['kind'], text: string, { offersAll, ...more }: NoticeMore = {}): void {
    const id = ++last;
    const offer = offersAll && isAwaiting(state.open);
    withdraw(text);
    // The later one offers the same and more.
    if (offer) for (const notice of state.notices) if (notice.offersAll) dismiss(notice.id);
    set({ notices: [...state.notices, { id, kind, text, ...(offer && { offersAll: true }), ...more }] });
    if (kind !== 'error' && !offer) timers.set(id, setTimeout(() => dismiss(id), Object.keys(more).some((offer) => offer !== 'asks') ? SHOWN_LONGER : SHOWN));
  }

  function demand(): BoardFull {
    const why = !state.project?.writer ? READ_ONLY : state.open ? null : NO_BOARD;
    if (!why) return state.open!;
    notify('info', why);
    throw refusal(why);
  }

  return {
    get: () => state, set, notify, dismiss, withdraw, askedNoMore, demand, placed: new Set(),
    subscribe(listen) { listeners.add(listen); return () => { listeners.delete(listen); }; },
    stepped() { for (const { id, undoes } of state.notices) if (undoes) dismiss(id); },
    show(read, patch) {
      const { view, project } = state;
      const open = withPlaces(read);
      set({ open, view: stillThere({ ...view, ...patch }, view, open), project: project && listed(project, open) });
    },
    // Always another object, also for an empty patch: a screen that changed its own shape asks this way to be drawn again.
    look(patch) {
      const { view, open } = state;
      const next = { ...view, ...patch };
      set({ view: open ? { ...stillThere(next, next, open) } : next });
    },
    editable() { try { return demand(); } catch { return null; /* the person was told */ } },
    writable() {
      const { writer } = state.project ?? {};
      if (!writer) notify('info', READ_ONLY);
      return writer === true;
    },
    working(who, text) {
      if (text === null) doing.delete(who); else doing.set(who, text);
      set({ working: [...doing.values()].at(-1) ?? null });
    },
    during(job) {
      const ended = () => { jobs.delete(job); };
      jobs.add(job);
      job.then(ended, ended);
      return job;
    },
    busy: () => jobs.size > 0,
    async idle() { while (jobs.size) await Promise.allSettled([...jobs]); },
    stop() { listeners.clear(); for (const timer of timers.values()) clearTimeout(timer); timers.clear(); },
  };
}

/** Whether pictures of it are still to come that some item needs. */
export const hasMore = (open: BoardFull, request: Request): boolean => request.shots.some((shot) => shot.state === 'waiting' && isNeeded(open, request, shot));

/** Whether a request of this machine still has pictures to come. */
const isAwaiting = (open: BoardFull | null): boolean =>
  open?.requests.some((request) => !open.elsewhere.includes(request.id) && hasMore(open, request)) ?? false;

/** Whether none of these requests has a picture to come any more. On another board nobody can tell. */
const isOver = (open: BoardFull | null, these: Id[]): boolean => {
  const theirs = open?.requests.filter(({ id }) => these.includes(id)) ?? [];
  return theirs.length > 0 && !theirs.some((request) => hasMore(open!, request));
};

export const styleWith = ({ project }: AppState, id: Id | null): StyleSet | null => project?.styles.find((style) => style.id === id) ?? null;
/** The style of the open board. */
export const styleOf = (now: AppState): StyleSet | null => styleWith(now, now.open?.board.styleId ?? null);
/** Its library, and which of its pictures are not there. */
export const shelfOf = ({ project, open }: AppState): Shelf => (project ? shelfIn(project, open?.board.styleId ?? null) : NO_SHELF);

/** Errors of the program itself, in English, never written for a person. */
const BUGS = [TypeError, RangeError, ReferenceError, SyntaxError, URIError, DOMException];

/** The sentence for the person. An error that was not written for them keeps its own words at the end, for whoever helps. `advice`: what to do then. */
export function sentence(error: unknown, advice = 'Hãy đóng Asset Board rồi mở lại. '): string {
  if (error instanceof Error && error.message && !BUGS.some((kind) => error instanceof kind)) return error.message;
  console.error(error);
  return `Asset Board gặp lỗi ngoài dự kiến. ${advice}(${error instanceof Error ? error.message : String(error)})`;
}

/** Only what happened, for a part that says itself what comes next, or has something in hand that would be gone with the page. */
export const cause = (error: unknown): string => (isSilent(error) ? 'Không kết nối được với Asset Board.' : sentence(error, ''));

/** What a rejected action carries: the screens show the message of an ApiError as it is. `cause`: what was behind a sentence. */
export const refusal = (why: unknown, cause: unknown = why): ApiError =>
  (why instanceof ApiError ? why : new ApiError(400, typeof why === 'string' ? why : sentence(why), cause));

/** `view` without pictures and items that are gone or hidden; the very same object when nothing differs from `before`. */
function stillThere(view: ViewState, before: ViewState, open: BoardFull): ViewState {
  const { chosen, item, rejected } = view;
  const known = new Set(chosen.length ? open.items.flatMap(({ variants }) => variants.filter((variant) => isShown(variant, rejected)).map(({ id }) => id)) : []);
  if (!chosen.every((id) => known.has(id))) for (const { id } of coming(open)) known.add(id);
  const next = {
    ...view, chosen: chosen.every((id) => known.has(id)) ? chosen : chosen.filter((id) => known.has(id)),
    item: open.items.some(({ id }) => id === item) ? item : null,
  };
  return (Object.keys(next) as (keyof ViewState)[]).every((name) => next[name] === before[name]) ? before : next;
}

/** The project's list of boards says what the open board says of itself. */
function listed(project: Project, { slug, board, items }: BoardFull): Project {
  const line = { slug, name: board.name, items: items.length };
  const old = project.boards.find((one) => one.slug === slug);
  if (!old) return { ...project, boards: [...project.boards, line].sort((a, b) => a.name.localeCompare(b.name, 'vi')) };
  if (old.name === line.name && old.items === line.items) return project;
  return { ...project, boards: project.boards.map((one) => (one === old ? line : one)) };
}
