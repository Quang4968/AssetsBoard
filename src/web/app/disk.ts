/**
 * What the files hold, as far as this page knows: as it last read or wrote them. The rest follows from comparing that with what
 * is shown: what the files do not hold yet, and what somebody else changed in them meanwhile.
 */
import { mergeBoard, mergeLibrary, mergeStyle, same } from '../../core/merge.ts';
import { tilesOf } from '../../core/places.ts';
import { requestText } from '../../core/request.ts';
import type { Api, BoardFull, Id, Library, Project, Request, StyleSet } from '../../shared/types.ts';
import { byId, filesOf, hold, joinBoard, joinSets, knownNow, type Files, type Held, type Thing } from './joining.ts';
import { keepProject } from './same.ts';
import { styleWith, type State } from './state.ts';

/** One call to the server. `things` are what it writes; it can also be sent for some of them only. */
export interface Write { things: Thing[]; send(some: Thing[]): Promise<void> }

export interface Disk {
  /**
   * What the files do not hold yet. In this order a board is whole wherever it stops: a style comes before its library and the
   * board that names it, an item before the request that calls its picture finished.
   */
  work(): Write[];
  /** Something is in no file yet, here or on a board that was left. */
  dirty(): boolean;
  /** Whether the files hold these items and requests as they are shown. */
  holds(ids: Id[]): boolean;
  /** Joins what was just read with what is shown, and shows that. */
  join(project: Project, board: BoardFull | null): void;
  /**
   * Another board takes the place of the open one: gives back what to show of it, with what could not be saved the last time it
   * was open. What cannot be saved of the open one is kept the same way.
   */
  open(board: BoardFull | null): BoardFull | null;
  /** Whether something is kept of a board that is not open. */
  keeps(slug: string): boolean;
  forget(slug: string): void;
  /** Writes a request that is not shown yet. */
  addRequest(request: Request): Promise<void>;
}

const differing = <T extends Thing>(list: readonly T[] = [], { files }: Held<T>) => list.filter((one) => files.get(one.id) !== one);

/** One call that brings files to what `to` says of each thing. */
function write<T extends Thing>({ files, sent }: Held<T>, things: T[], call: (some: T[]) => Promise<void>, to = (thing: T): T | null => thing): Write {
  return {
    things,
    async send(some: T[]) {
      for (const one of some) sent.set(one.id, [...(sent.get(one.id) ?? []).filter((old) => old !== to(one)), to(one)]);
      await call(some);
      for (const one of some) {
        const next = to(one);
        if (next) files.set(one.id, next); else files.delete(one.id);
        const all = sent.get(one.id)!;
        sent.set(one.id, all.slice(all.indexOf(next) + 1));
      }
    },
  };
}

export function createDisk(state: State, api: Api): Disk {
  let styles = hold<StyleSet>();
  let libraries = hold<Library>();
  let files: Files | undefined;
  const left = new Map<string, { open: BoardFull; files: Files }>();

  function workOn(open: BoardFull, to: Files): Write[] {
    const { slug, board, layout, requests } = open;
    const items = differing(open.items, to.items);
    const there = byId(open.items);
    const gone = [...to.items.files.values()].filter(({ id }) => !there.has(id));
    const late = new Set(items.map(({ id }) => id));
    // A page that may only look finds places for itself, and so does one that cannot read the file. They are no change of the board.
    const { places } = to.layout.files.get(layout.id)!;
    const isMoved = () => [...state.placed].some((id) => !same(layout.places[id], places[id]));
    const isOwn = state.get().project?.writer && (!open.unreadable.includes(layout.id) || isMoved());
    const isEarly = ({ shots }: Request) => shots.some((shot) => shot.state === 'done' && shot.items.some((id) => late.has(id)));
    return [
      write(to.items, items, (some) => api.saveItems(slug, some)),
      write(to.board, differing([board], to.board), () => api.saveBoard(slug, board)),
      write(to.items, gone, (some) => api.deleteItems(slug, some.map(({ id }) => id)), () => null),
      ...differing(requests, to.requests).filter((request) => !isEarly(request)).map((request) => putRequest(to, request)),
      write(to.layout, isOwn ? differing([layout], to.layout) : [], () => api.saveLayout(slug, layout)),
    ].filter(({ things }) => things.length);
  }

  function work(): Write[] {
    const { open, project } = state.get();
    const sets = [
      ...differing(project?.styles, styles).map((style) => write(styles, [style], () => api.saveStyle(style))),
      ...differing(project?.libraries, libraries).map((library) => write(libraries, [library], () => api.saveLibrary(library))),
    ];
    return open && files ? [...sets, ...workOn(open, files)] : sets;
  }

  const putRequest = (to: Files, request: Request) => write(to.requests, [request], () => {
    const now = state.get();
    return api.saveRequest(now.open!.slug, request, requestText(now.open!, request, styleWith(now, request.styleId), now.project!.root));
  });

  return {
    work,
    dirty: () => left.size > 0 || work().length > 0,
    holds(ids) {
      const { open } = state.get();
      if (!open || !files) return true;
      return ![...differing(open.items, files.items), ...differing(open.requests, files.requests)].some(({ id }) => ids.includes(id));
    },
    join(project, theirs) {
      const { project: shown, open } = state.get();
      const next = keepProject(shown, {
        ...project, styles: joinSets(shown?.styles ?? [], styles, project.styles, mergeStyle),
        libraries: joinSets(shown?.libraries ?? [], libraries, project.libraries, mergeLibrary, true, project.unread),
      });
      styles = knownNow(next.styles, project.styles, styles);
      libraries = knownNow(next.libraries, project.libraries, libraries);
      state.set({ project: next });
      for (const slug of left.keys()) if (!project.boards.some((board) => board.slug === slug)) left.delete(slug);
      if (!open || !files || theirs?.slug !== open.slug) return;
      const both = joinBoard(open, files, theirs, state.placed);
      files = both.files;
      state.show(both.open);
    },
    open(theirs) {
      const { open } = state.get();
      if (open && files && workOn(open, files).length) left.set(open.slug, { open, files });
      if (!theirs) return null;
      const kept = left.get(theirs.slug);
      left.delete(theirs.slug);
      // A picture that Git left in two rows stands in one of them.
      const fresh = { open: mergeBoard(theirs, theirs, theirs), files: filesOf(theirs) };
      // Another board may have its name by now.
      const both = kept?.open.board.id === theirs.board.id ? joinBoard(kept.open, kept.files, theirs, state.placed) : fresh;
      // Whatever this page has put somewhere before is in the file. While that cannot be read the places found instead are nobody's wish.
      if (both === fresh) for (const { id } of tilesOf(theirs)) state.placed.delete(id);
      files = both.files;
      return both.open;
    },
    keeps: (slug) => left.has(slug),
    forget(slug) { left.delete(slug); },
    async addRequest(request) {
      const { requests } = files!;
      try { await putRequest(files!, request).send([request]); } catch (error) {
        // Nothing shows it, so it is no change of this page. Should it be there all the same, it comes with the next reading.
        requests.sent.delete(request.id);
        throw error;
      }
    },
  };
}
