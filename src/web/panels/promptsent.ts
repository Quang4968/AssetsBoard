/** What was asked for from the box: whether just what stands there was asked for already, and the requests that are still being written. */
import { baseOf } from '../../core/library.ts';
import { createQueue } from '../../core/queue.ts';
import type { Ask, Id } from '../../shared/types.ts';
import type { Desk } from '../app/desk.ts';
import { shelfOf } from '../app/state.ts';

/**
 * `slug`: its board. `key`: all that the request depends on. `turn`: how far the person was in the box when it was sent. `goesOn`: the box waits for the next item and has
 * let go of the words. `request`: the one that was made of it, null until it stands.
 */
export interface Work { slug: string; ask: Ask; words: string; key: string; turn: number; goesOn: boolean; request: Id | null }
const TURNED = 'Đã sang board khác nên yêu cầu sau cùng chưa được gửi. Mở lại board đó rồi gửi lại.';

export interface AskedFor {
  /** Another text stands in the box. */
  begin(): void;
  /** The person did something in the box. */
  touch(): void;
  /** What the box would ask for now, and its words the way files keep them. */
  note(ask: Ask, words: string): void;
  isSent(): boolean;
  /** It was sent, and nobody has touched the box since. In a box that has gone on also while the item of it is still there. */
  isFresh(): boolean;
  /** It was sent and taken back, and nobody has touched the box since. */
  isTakenBack(): boolean;
  /** The box has gone on, nobody has touched it since, and pictures of what was sent before are on their way or here. */
  hasGone(): boolean;
  isUnderWay(): boolean;
  /** A batch is being written, in the words that the board's own sentence has. */
  needsSentence(): boolean;
  /** Asks for what was noted last. Something else that is still being written goes first. */
  send(): void;
  /** What was noted last is on its way, and an empty text stands in the box: undo and redo there mean that request until somebody touches the box. */
  goOn(): void;
}

/** `made`: a request stands. `isLast`: nobody has done anything in the box since. `ended`: and its line is with the chat, or nothing came of it. */
export interface News { made(ask: Ask, words: string, isLast: boolean): void; ended(work: Readonly<Work>): void }

export function createAskedFor({ store, act }: Desk, { made, ended }: News): AskedFor {
  /** The requests that were made of the text that stands in the box. */
  const sent = new Map<string, Id>();
  let works: Work[] = [];
  let turn = 0;
  let fresh = -1;
  let now: Pick<Work, 'ask' | 'words' | 'key'> | null = null;
  /** What the box has gone on from. */
  let on: { turn: number; work: Work } | null = null;
  const inTurn = createQueue();

  const keyOf = (ask: Ask, words: string): string => {
    const { board } = store.get().open!;
    const { versions = board.variants, values = {}, ...what } = ask;
    // The base is no part of what is asked for, and with another one something else is drawn.
    return JSON.stringify([board.styleId, ask.kind !== 'again' && baseOf(shelfOf(store.get()), board.id), ask.kind === 'items' && board.mode, versions, values, words.trim(), { ...what, wish: null, text: null }]);
  };
  /** Also when some of its pictures had come by then. */
  const isGivenUp = () => store.get().open?.requests.some(({ id, shots }) => id === sent.get(now?.key ?? '') && shots.some(({ state }) => state === 'cancelled')) ?? false;
  /** Taken back it is as if nobody had asked. */
  const isSent = () => {
    const id = sent.get(now?.key ?? '');
    return id !== undefined && !store.get().open?.requests.some((one) => one.id === id && one.shots.every(({ state }) => state === 'cancelled'));
  };

  const wentOn = () => (on?.turn === turn ? on.work : null);
  const isStopped = (request: Id) => !store.get().open?.requests.some(({ id, shots }) => id === request && shots.some(({ state }) => state !== 'cancelled'));
  /** Two steps can be taken back: the request, then its item. Behind them comes what the person did before, and that is not meant. */
  const isThere = ({ request }: Work) => {
    if (request === null || !isStopped(request)) return true;
    const { requests = [], items = [] } = store.get().open ?? {};
    const made = requests.find(({ id }) => id === request)?.shots.flatMap((shot) => shot.items) ?? [];
    return items.some(({ id }) => made.includes(id));
  };

  const write = (work: Work): Promise<boolean> => act.ask(work.ask, (request) => {
    work.request = request;
    // Typed once more after the box has gone on, the same words are another item.
    if (!work.goesOn) sent.set(work.key, request);
    if (work.turn === turn) fresh = turn;
    made(work.ask, work.words, work.turn === turn);
  });
  /** The words of a batch are the board's own sentence: it changes to the next one when the batch before has been written. */
  const writeBatch = (work: Work) => inTurn(async () => {
    if (store.get().open?.slug !== work.slug) { store.notify('info', TURNED); return; }
    store.setBoard({ template: work.words });
    await write(work);
  });

  return {
    begin() { sent.clear(); turn++; },
    touch() { turn++; },
    note(ask, words) { now = { ask, words, key: keyOf(ask, words) }; },
    isSent,
    isFresh() { const work = wentOn(); return work ? isThere(work) : fresh === turn && isSent() && !isGivenUp(); },
    isTakenBack: () => wentOn() !== null || (fresh === turn && isGivenUp()),
    hasGone() {
      const request = wentOn()?.request ?? null;
      return request !== null && (store.get().open?.requests.some(({ id, shots }) => id === request && shots.some(({ state }) => state === 'waiting' || state === 'done')) ?? false);
    },
    isUnderWay: () => works.some(({ key }) => key === now?.key),
    needsSentence: () => works.some(({ ask, request }) => ask.kind === 'items' && request === null),
    send() {
      if (!now) return;
      const { slug } = store.get().open!;
      const work: Work = { ...now, slug, turn: ++turn, goesOn: false, request: null };
      works.push(work);
      const job = work.ask.kind === 'items' ? writeBatch(work) : write(work);
      void job.finally(() => { works = works.filter((one) => one !== work); ended(work); });
    },
    goOn() {
      const work = works.findLast(({ key }) => key === now?.key);
      if (!work) return;
      work.goesOn = true;
      on = { turn, work };
    },
  };
}
