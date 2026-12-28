/** Which board is open: starting, going to another one, and closing one whose files are gone or cannot be read any more. */
import { LIMITS, within } from '../../core/defaults.ts';
import { same } from '../../core/merge.ts';
import { createQueue } from '../../core/queue.ts';
import { unnamed } from '../../core/words.ts';
import { CONTRACT } from '../../shared/types.ts';
import type { Board, BoardFull, Host, Project, ServerEvent, Store, ViewState } from '../../shared/types.ts';
import { ApiError, isGone, isLost, isSilent, isTorn, type Connection } from './api.ts';
import type { Disk } from './disk.ts';
import type { Edits } from './edits.ts';
import type { Intake } from './intake.ts';
import type { Painting } from './painting.ts';
import { recall, remember } from './prefs.ts';
import type { Saving } from './saving.ts';
import { sentence, type State } from './state.ts';

export interface Boards extends Pick<Store, 'openBoard' | 'createBoard' | 'renameBoard' | 'deleteBoard' | 'setBoard'> {
  /** A failure goes to the state; then it can be called again. */
  start(): Promise<void>;
  /** The files were read again, or saving works again. */
  renewed(): void;
  /** The files of the open board are gone, or cannot be read. */
  lost(error: unknown): void;
  stop(): void;
}

interface Parts { state: State; disk: Disk; saving: Saving; edits: Edits; intake: Intake; painting: Painting; api: Connection; host: Host }

const lastBoard = ({ root }: Project) => `board ${root}`;
const NOTHING_LOST = 'Không có gì bị mất.';
const KEPT = 'Không có gì bị mất, nhưng đừng đóng Asset Board: vài thay đổi chưa kịp lưu còn ở đây, mở lại board là chúng được lưu.';
const vanished = (name: string) => `Board “${name}” không còn trong project, có thể nó đã bị bỏ ở cửa sổ khác. Hãy mở board khác.`;

export function createBoards({ state, disk, saving, edits, intake, painting, api, host }: Parts): Boards {
  /** Opening, closing and removing boards never overlap. */
  const inTurn = createQueue();
  /** Boards that cannot be read for now, and what the person was told about each. */
  const unread = new Map<string, string>();
  let starting: Promise<void> | null = null;
  let deaf: (() => void) | null = null;
  let announced = false;
  let greeted = false;
  /** The build this page is of. */
  let program: string | undefined;

  /** Shows a board that was just read, or the list of boards. */
  function show(theirs: BoardFull | null): void {
    const { project, view } = state.get();
    const right = view.right === 'waiting' ? null : view.right;
    const fresh: ViewState = { ...view, filter: 'all', search: '', chosen: [], rejected: false, right, item: null, pasting: null };
    const full = disk.open(theirs);
    if (full) state.show(full, fresh); else state.set({ open: null, view: fresh });
    state.stepped();
    edits.turned();
    saving.touch();
    if (full && project) remember(lastBoard(project), full.slug);
  }

  /** Takes in what lies in the inbox. Only then it shows what ChatGPT was asked for and does not draw any more. */
  const takeIn = () => intake.scan().then(painting.compare);

  /** Until everything about the open board is done and saved. When its files are lost there is nothing to wait for. */
  async function settled(): Promise<void> {
    for (;;) {
      await state.idle();
      try { await saving.flush(); } catch (error) { if (isLost(error)) return; throw error; }
      if (!state.busy() && !saving.busy()) return;
    }
  }

  /** Another board takes the place of the open one. When something fails, the open one stays. `to`: the one it is about; a second click on it does nothing. */
  function go(find: () => Promise<BoardFull | null>, to?: string): Promise<void> {
    return inTurn(async () => {
      if (to !== undefined && to === state.get().open?.slug) return;
      await intake.hold();
      try {
        await settled();
        const next = await find();
        // The person could go on editing while the next one was read.
        await settled();
        show(next);
      } finally { intake.release(); void takeIn(); }
    });
  }

  /** What was said about a board that could not be read is no longer true. */
  function readable(slug: string): void {
    const text = unread.get(slug);
    if (text) { unread.delete(slug); state.withdraw(text); }
  }
  /** The same board is told about once, and in full: also what became of the work in it. */
  function unreadable(slug: string, error: unknown): ApiError {
    readable(slug);
    const text = `${sentence(error)} ${disk.keeps(slug) ? KEPT : NOTHING_LOST}`;
    unread.set(slug, text);
    return new ApiError(409, text, error);
  }

  async function load(slug: string): Promise<BoardFull> {
    try {
      const full = await api.loadBoard(slug);
      readable(slug);
      return full;
    } catch (error) { throw isTorn(error) ? unreadable(slug, error) : error; }
  }

  /** The first of these boards that can be read. Of each that cannot the person is told why. */
  async function firstOf(slugs: string[]): Promise<BoardFull | null> {
    for (const slug of slugs) {
      try { return await load(slug); } catch (error) {
        if (isSilent(error)) throw error;
        state.notify('error', sentence(error));
      }
    }
    return null;
  }

  async function begin(): Promise<void> {
    if (!announced) { announced = true; host.post({ source: 'ikame-asset-board', type: 'ready', contract: CONTRACT }); }
    state.set({ failure: null });
    try {
      const project = await api.project();
      disk.join(project, null);
      const slugs = project.boards.map(({ slug }) => slug);
      const asked = host.start.board;
      if (asked && !slugs.includes(asked)) state.notify('error', `Không thấy board “${asked}” trong project này.`);
      const slug = [asked, recall(lastBoard(project)), slugs[0]].find((one) => one && slugs.includes(one));
      // One that cannot be read leads to the list of boards and not to a dead end.
      show(slug ? await firstOf([slug]) : null);
    } catch (error) { state.set({ failure: sentence(error) }); return; }
    state.set({ ready: true });
    // Opened in the background it is greeted when somebody looks, and by then what was read is old.
    greeted = globalThis.document?.visibilityState === 'hidden';
    deaf ??= api.events(hear, () => state.set({ connected: false }));
    await takeIn();
  }

  /** Once, also when the page is loaded anew. */
  function welcome(version: string): void {
    if (recall('updated') === version) return;
    remember('updated', version);
    state.notify('done', `Đã lên Asset Board ${version}.`);
  }

  function hear(event: ServerEvent): void {
    const { project, open } = state.get();
    if (event.type === 'hello') {
      state.set({ connected: true });
      // An update was installed while the page was open.
      program ??= event.program;
      if (event.program !== program) host.renew();
      if (event.painter) painting.hear(event.painter);
      state.set({ update: event.update ?? null });
      if (event.update?.isFresh) welcome(event.update.version);
    }
    if ((event.type === 'hello' || event.type === 'writer') && project) state.set({ project: { ...project, writer: event.writer } });
    switch (event.type) {
      case 'inbox': if (event.slug === open?.slug) intake.add(event.file); break;
      case 'changed': saving.reread(event.slug === open?.slug); break;
      // Until now another window was writing.
      case 'writer': if (event.writer) saving.reread(true); break;
      case 'painter': painting.hear(event.painter); break;
      case 'update': state.set({ update: event.update }); break;
      // Greeted again: for a while nothing was heard, and with it whatever was said meanwhile.
      case 'hello': if (greeted) saving.reread(true); else { greeted = true; void takeIn(); }
    }
  }

  /** What was not saved of a board that is only unreadable is kept until it can be read. A board that is gone takes it along. */
  async function close({ slug, board }: BoardFull, error: unknown): Promise<void> {
    const shown = state.get().open?.slug === slug;
    if (shown) {
      await intake.hold();
      // Pictures the person has just brought go on the board first.
      await state.idle();
      show(null);
      intake.release();
    }
    if (isGone(error)) {
      unlist(slug);
      if (shown) state.notify('error', vanished(board.name));
      // Another one may have its name by now.
      saving.reread(false);
    } else if (shown || disk.keeps(slug)) state.notify('error', unreadable(slug, error).message);
  }

  function unlist(slug: string): void {
    const { project } = state.get();
    if (project) state.set({ project: { ...project, boards: project.boards.filter((board) => board.slug !== slug) } });
    readable(slug);
    edits.forget(slug);
    saving.forget(slug);
  }

  function put(patch: Partial<Board>): void {
    const open = state.editable();
    if (!open || same({ ...open.board, ...patch }, open.board)) return;
    edits.put({ ...open, board: { ...open.board, ...patch } });
  }

  /**
   * A conflict may be solved by now. In turn, so never while the board is being opened: the server takes a page that has read a
   * file for one that knows it, and would let it write over what it did not join.
   */
  const lookAgain = (slug: string) => inTurn(async () => {
    if (!unread.has(slug)) return;
    try {
      const { board } = await api.loadBoard(slug);
      readable(slug);
      state.notify('done', `Board “${board.name}” đọc lại được rồi, mở ra là làm tiếp được.`);
    } catch (error) { if (isGone(error)) readable(slug); /* otherwise what was said about it still holds */ }
  });

  return {
    start: () => (starting ??= begin().finally(() => { starting = null; })),
    renewed() { void takeIn(); for (const slug of unread.keys()) void lookAgain(slug); },
    lost(error) { const { open } = state.get(); if (open) void inTurn(() => close(open, error)); },
    stop() { deaf?.(); deaf = null; },

    openBoard: (slug) => go(() => load(slug), slug),
    async createBoard(name) {
      if (!state.writable()) return;
      const { open, project } = state.get();
      // The style the person works with. Among several without a hint, a wrong guess would cost a whole request.
      const [first, ...others] = project!.styles;
      await go(() => api.createBoard(name, open ? open.board.styleId : first && !others.length ? first.id : null));
      if (!open) return;
      const { variants, mode, order, template, export: preset } = open.board;
      put({ variants, mode, order, template: unnamed(template, open), export: preset });
    },
    async deleteBoard(slug) {
      if (!state.writable()) return;
      if (slug !== state.get().open?.slug) await inTurn(() => api.deleteBoard(slug));
      else await go(async () => {
        await api.deleteBoard(slug);
        const others = state.get().project!.boards.map((board) => board.slug).filter((one) => one !== slug);
        return firstOf(others).catch((error: unknown) => { state.notify('error', sentence(error)); return null; });
      });
      unlist(slug);
    },

    renameBoard(name) { if (name.trim()) put({ name: name.trim() }); },
    setBoard({ export: preset, variants, ...patch }) {
      const board = state.get().open?.board;
      const margin = preset?.margin;
      put({
        ...patch,
        ...(variants !== undefined && { variants: within(variants, LIMITS.variants) }),
        ...(preset && board && { export: { ...board.export, ...preset, ...(margin !== undefined && { margin: within(margin, LIMITS.margin) }) } }),
      });
      // From now on everything is drawn in it, and it is chosen with one press in the box.
      const { styleId } = state.get().open?.board ?? {};
      if (board && patch.styleId !== undefined && styleId !== board.styleId) edits.beside(() => {
        // Somebody may have chosen yet another one since.
        if (state.get().open?.board.styleId !== styleId) return false;
        put({ styleId: board.styleId });
        return true;
      });
    },
  };
}
