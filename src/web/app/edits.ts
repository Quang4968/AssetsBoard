/** Changes to the items of the open board, and taking them back. */
import { withRoomFor } from '../../core/places.ts';
import { add, addVariants, apply, bring, bringVersion, carry, describe, edit, giveUp, invert, move, pick, reject, remove, shift, type Change } from '../../core/board.ts';
import type { BoardFull, Id, Item, Layout, Request, Store, TableRow, Variant } from '../../shared/types.ts';
import type { Saving } from './saving.ts';
import type { State } from './state.ts';
import { keep, type Steps } from './steps.ts';

export interface Arrival { itemId: Id; variant: Variant }
/** What a person did that is no step of a board, and the step before it. */
interface Beside { back(): boolean; after: Change | undefined }

type Actions = 'addItems' | 'editItem' | 'editNotes' | 'removeItems' | 'moveItem' | 'togglePick' | 'toggleReject' | 'movePictures' | 'place' | 'placeAround' | 'undo' | 'redo';
export interface Edits extends Pick<Store, Actions> {
  /** Shows a changed board and saves it in a moment. */
  put(open: BoardFull): void;
  /** Adds finished pictures. They are no step: nothing the person takes back takes them away. */
  arrive(added: Arrival[]): void;
  /** Adds pictures the person brought, all of them as one step. `places`: where on the canvas. False when nothing can take them, see `expects`. */
  bring(itemId: Id, variants: Variant[], places: Layout['places']): boolean;
  /** The same with a new item for each of them. */
  bringNew(rows: TableRow[], variants: Variant[], places: Layout['places']): void;
  /** Adds what a person made out of a picture, see bringVersion in core/board.ts. False when that picture is on the board no more. */
  bringVersion(from: Id, variant: Variant, instead: boolean): boolean;
  /** Shows a request that was just written. It is a step: taken back, its pictures are given up. */
  asked(request: Request): void;
  /** Gives up on every picture of a request that has not come, failed or not. False when there is none. */
  giveUp(request: Id): boolean;
  /** Takes a new item off the board as if it had never been there, whatever was done since. One that has pictures by now stays. */
  withdraw(itemId: Id): void;
  /** `job` ends with `bring`, `bringVersion` or `asked`. Until then an undo is meant for these pictures. */
  coming(job: Promise<unknown>): void;
  /** Whether this picture still has to go to its item: the item is on the board, or in a step that can bring it back, and the picture is nowhere yet. */
  expects(itemId: Id, variantId: Id): boolean;
  /** The person did what is no step of a board, e.g. took a reference off a style. In its turn an undo calls `back`; false: nothing is left to take back. */
  beside(back: () => boolean): void;
  /** Another board is open now, with steps of its own. */
  turned(): void;
  forget(slug: string): void;
}

export function createEdits(state: State, saving: Saving): Edits {
  const boards = new Map<string, Steps>();
  /** What was done that is no step, the last one at the end. */
  let asides: Beside[] = [];
  /** Pictures or a request that are on their way, the step that was the last one when they set out, and the last of `asides` then. */
  let way: { job: Promise<unknown>; after: Change | undefined; over: Beside | undefined } | null = null;
  /** The board when a step was made: what lay on something then may do so again. */
  const were = new WeakMap<Change, BoardFull>();

  function steps(): Steps {
    const slug = state.get().open?.slug ?? '';
    let mine = boards.get(slug);
    if (!mine) boards.set(slug, (mine = { undo: [], redo: [], typing: null }));
    return mine;
  }

  function turned(): void {
    const { undo, redo } = steps();
    state.set({ canUndo: undo.length > 0 || asides.some(({ after }) => !after), canRedo: redo.length > 0 });
  }

  function put(open: BoardFull): void {
    state.show(open);
    turned();
    saving.touch();
  }

  /** `joins`: with the last step when that was the same kind of small one. Returns the step. */
  function change(build: (open: BoardFull) => Change | null, joins = false): Change | null {
    const open = state.editable();
    const step = open && build(open);
    if (!open || !step) return null;
    if (step.type === 'shift') for (const { id } of step.places) state.placed.add(id);
    make(open, step, joins);
    return step;
  }

  function make(open: BoardFull, step: Change, joins = false): void {
    state.stepped();
    const next = apply(open, step);
    // What was turned down is seen again. What a person brings lies where they let go of it.
    const shown = step.type === 'place' ? withRoomFor(open, next, were.get(turnedDown(step.pictures)!)) : next;
    keep(steps(), step, joins);
    were.set(step, open);
    put(shown);
  }

  /** The open board with room kept for pictures that are about to come. */
  function withRoom(places: Layout['places']): BoardFull | null {
    const { open } = state.get();
    for (const id of Object.keys(places)) state.placed.add(id);
    return open && { ...open, layout: { ...open.layout, places: { ...open.layout.places, ...places } } };
  }

  const newest = () => steps().undo.at(-1);
  /** The last step that turned one of these pictures down. */
  const turnedDown = (pictures: { id: Id }[]) => steps().undo.findLast((step) =>
    step.type === 'place' && step.pictures.some(({ id, after }) => after.state === 'rejected' && pictures.some((one) => one.id === id)));

  /**
   * Pictures on their way are what the person did last, unless a step was made since: they are waited for, and taken back. A notice (`last`)
   * never means them, it names what is there.
   */
  function undo(last = false): void {
    state.stepped();
    const coming = !last && way && newest() === way.after ? way : null;
    for (let one = asides.at(-1); one && newest() === one.after && one !== coming?.over; one = asides.at(-1)) {
      if (!state.writable()) return;
      asides.pop();
      const isBack = one.back();
      if (!isBack && last) state.notify('info', NOTHING_LEFT);
      if (isBack || last) { turned(); return; }
    }
    if (!coming) { takeBack(last); return; }
    const { job, after } = coming;
    const landed = () => { if (newest() !== after) { state.stepped(); takeBack(); } };
    job.then(landed, landed);
  }

  function takeBack(last = false): void {
    const open = state.editable();
    if (!open) return;
    const mine = steps();
    mine.typing = null;
    for (let step = mine.undo.pop(); step; step = mine.undo.pop()) {
      // Taking back "add" takes away rows without pictures only, or with those the person brought themselves: they come back with the row.
      const back = step.type === 'add' ? { ...step, items: step.items.map((item) => ({ ...item, variants: item.variants.filter(isBrought) })) } : step;
      const next = apply(open, invert(back));
      const kept = step.type === 'add' ? step.items.filter(({ id }) => rowOf(next, id)).length : 0;
      if (next !== open) mine.redo.push(step);
      // What they put somewhere lies elsewhere by now, through another window: to take back the step before that in its place would surprise them.
      else if (!kept && (last || step.type === 'shift' || (step.type === 'ask' && step.places))) { state.notify('info', NOTHING_LEFT); break; }
      else if (!kept) continue; // What it was about is gone, e.g. removed in another window.
      put(withRoomFor(open, next, were.get(step)));
      // When all its pictures are here only what lies elsewhere since then goes back.
      if (step.type === 'ask' && next.requests === open.requests) state.notify('info', 'Ảnh đã về chỗ cũ. Các ảnh vừa vẽ vẫn còn.');
      else if (step.type === 'ask') { state.askedNoMore(step.request); state.notify('info', next.requests.find(({ id }) => id === step.request)?.by ? STOPPED : GIVEN_UP); }
      if (kept) state.notify('info', `Giữ lại ${kept} món vì đã có ảnh. Muốn bỏ hẳn thì xoá món đó khỏi board.`);
      return;
    }
    turned();
  }

  function redo(): void {
    const open = state.editable();
    if (!open) return;
    state.stepped();
    const mine = steps();
    mine.typing = null;
    for (let step = mine.redo.pop(); step; step = mine.redo.pop()) {
      const next = apply(open, step);
      if (next === open) continue;
      mine.undo.push(step);
      put(withRoomFor(open, next, were.get(step)));
      if (step.type === 'ask') for (const text of [GIVEN_UP, STOPPED]) state.withdraw(text);
      return;
    }
    turned();
  }

  function arrive(added: Arrival[]): void {
    const { open } = state.get();
    if (!open || !added.length) return;
    // An item that was taken off the board lives on in the steps only: it gets its pictures there, for when it comes back.
    const away = added.filter(({ itemId }) => !rowOf(open, itemId));
    const learn = (step: Change): Change => {
      if (!carries(step)) return step;
      const next = { ...step, items: addVariants({ ...open, items: step.items }, away).items };
      were.set(next, were.get(step)!);
      for (const one of [...asides, way]) if (one?.after === step) one.after = next;
      return next;
    };
    if (away.length) { const mine = steps(); mine.undo = mine.undo.map(learn); mine.redo = mine.redo.map(learn); }
    // One that was given up comes all the same, and something else may lie at its place by now.
    put(withRoomFor(open, addVariants(open, added)));
  }

  function expects(itemId: Id, variantId: Id): boolean {
    const { open } = state.get();
    const has = ({ variants }: Item) => variants.some(({ id }) => id === variantId);
    // The person may have given it to another item by now.
    if (open?.items.some(has)) return false;
    const { undo, redo } = steps();
    const away = [...undo, ...redo].flatMap((step) => (carries(step) ? step.items.filter(({ id }) => id === itemId) : []));
    return Boolean(rowOf(open, itemId)) || away.some((item) => !has(item));
  }

  return {
    put, arrive, expects, undo, redo,
    turned() { asides = []; turned(); },
    // The next letter is a step of its own, behind this.
    beside(back) { state.stepped(); steps().typing = null; asides.push({ back, after: newest() }); turned(); },
    bring(itemId, variants, places) {
      const open = withRoom(places);
      const step = open && bring(open, itemId, variants);
      if (step) { make(open, step); return true; }
      // The person took the row off the board meanwhile: they come back with it.
      const expected = variants.filter(({ id }) => expects(itemId, id));
      if (open && expected.length) state.show(open);
      arrive(expected.map((variant) => ({ itemId, variant })));
      return expected.length > 0;
    },
    bringNew(rows, variants, places) {
      const open = withRoom(places);
      const step = open && add(open, rows);
      if (step?.type === 'add') make(open!, { ...step, items: step.items.map((item, n) => ({ ...item, variants: [variants[n]!] })) });
    },
    bringVersion: (from, variant, instead) => change((open) => bringVersion(open, from, variant, instead)) !== null,
    coming(job) {
      const mine = way = { job, after: newest(), over: asides.at(-1) };
      const ended = () => { if (way === mine) way = null; };
      // What was begun later is still on its way: from here on an undo is meant for that.
      job.then(() => { if (way && way !== mine) Object.assign(way, { after: newest(), over: asides.at(-1) }); ended(); }, ended);
    },
    asked(request) {
      const { open } = state.get();
      if (!open) return;
      state.stepped();
      keep(steps(), { type: 'ask', request: request.id });
      put({ ...open, requests: [...open.requests, request] });
    },
    forget: (slug) => { boards.delete(slug); },
    withdraw(itemId) {
      const { open } = state.get();
      const made = rowOf(open, itemId);
      if (!open || !made || made.variants.length) return;
      const mine = steps();
      mine.undo = mine.undo.filter((step) => step.type !== 'add' || step.items.some(({ id }) => id !== itemId));
      put(apply(open, { type: 'remove', items: [made] }));
    },
    addItems: (rows) => { const step = change((open) => add(open, rows)); return step?.type === 'add' ? step.items.map(({ id }) => id) : []; },
    editItem(id, patch) { change((open) => edit(open, id, patch), true); },
    editNotes(notes) { change((open) => describe(open, notes)); },
    removeItems(ids) { change((open) => remove(open, ids)); },
    moveItem(id, toIndex) { change((open) => move(open, id, toIndex)); },
    togglePick(pictures) { change((open) => pick(open, pictures)); },
    toggleReject(pictures) { change((open) => reject(open, pictures)); },
    movePictures(pictures, toItemId) { change((open) => carry(open, pictures, toItemId)); },
    place(places, joins) { change((open) => shift(open, places), joins); },
    placeAround(places) {
      const last = newest();
      const step = change((open) => shift(open, places));
      if (step?.type !== 'shift' || last?.type !== 'ask') return;
      const both = { ...last, places: step.places };
      steps().undo.splice(-2, 2, both);
      if (way?.after === last) way.after = both;
    },
    giveUp: (request) => change((open) => giveUp(open, request)) !== null,
  };
}

const GIVEN_UP = 'Đã bỏ chờ các ảnh vừa yêu cầu. Nếu đã gửi vào chat thì ảnh vẫn có thể về.';
/** The same where ChatGPT draws: it is told to stop. */
const STOPPED = 'Đã bỏ các ảnh vừa nhờ ChatGPT vẽ.';
const NOTHING_LEFT = 'Việc đó vừa được đổi ở cửa sổ khác nên không còn gì để hoàn tác.';
const rowOf = (open: BoardFull | null, id: Id): Item | undefined => open?.items.find((item) => item.id === id);
const isBrought = ({ requestId }: Variant): boolean => requestId === null;
const carries = (step: Change): step is Extract<Change, { items: Item[] }> => step.type === 'add' || step.type === 'remove';
