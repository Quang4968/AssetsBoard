/** What was asked for from the box: whether just what stands there was asked for already, and the requests that are still being written. */
import { createQueue } from '../../core/queue.ts';
import type { Ask, Id } from '../../shared/types.ts';
import type { Desk } from '../app/desk.ts';

/** `key`: all that the request depends on. `turn`: how far the person was in the box when it was sent. `isMade`: the request stands. */
interface Work { ask: Ask; words: string; key: string; turn: number; isMade: boolean }
const TURNED = 'Đã sang board khác nên yêu cầu sau cùng chưa được gửi. Mở lại board đó rồi gửi lại.';

export interface AskedFor {
  /** Another text stands in the box. */
  begin(): void;
  /** The person did something in the box. */
  touch(): void;
  /** What the box would ask for now, and its words the way files keep them. */
  note(ask: Ask, words: string): void;
  isSent(): boolean;
  /** It was sent, and nobody has touched the box since. */
  isFresh(): boolean;
  /** It was sent and taken back, and nobody has touched the box since. */
  isTakenBack(): boolean;
  isUnderWay(): boolean;
  /** A batch is being written, in the words that the board's own sentence has. */
  needsSentence(): boolean;
  /** Asks for what was noted last. Something else that is still being written goes first. */
  send(): void;
}

/** `made`: a request stands. `isLast`: nobody has done anything in the box since. `ended`: and its line is with the chat, or nothing came of it. */
export interface News { made(ask: Ask, words: string, isLast: boolean): void; ended(): void }

export function createAskedFor({ store, act }: Desk, { made, ended }: News): AskedFor {
  /** The requests that were made of the text that stands in the box. */
  const sent = new Map<string, Id>();
  let works: Work[] = [];
  let turn = 0;
  let fresh = -1;
  let now: Pick<Work, 'ask' | 'words' | 'key'> | null = null;
  const inTurn = createQueue();

  const keyOf = (ask: Ask, words: string): string => {
    const { board } = store.get().open!;
    const { versions = board.variants, values = {}, ...what } = ask;
    return JSON.stringify([board.styleId, ask.kind === 'items' && board.mode, versions, values, words.trim(), { ...what, wish: null, text: null }]);
  };
  /** Also when some of its pictures had come by then. */
  const isGivenUp = () => store.get().open?.requests.some(({ id, shots }) => id === sent.get(now?.key ?? '') && shots.some(({ state }) => state === 'cancelled')) ?? false;
  /** Taken back it is as if nobody had asked. */
  const isSent = () => {
    const id = sent.get(now?.key ?? '');
    return id !== undefined && !store.get().open?.requests.some((one) => one.id === id && one.shots.every(({ state }) => state === 'cancelled'));
  };

  const write = (work: Work): Promise<boolean> => act.ask(work.ask, (request) => {
    work.isMade = true;
    sent.set(work.key, request);
    if (work.turn === turn) fresh = turn;
    made(work.ask, work.words, work.turn === turn);
  });
  /** The words of a batch are the board's own sentence: it changes to the next one when the batch before has been written. */
  const writeBatch = (work: Work, slug: string) => inTurn(async () => {
    if (store.get().open?.slug !== slug) { store.notify('info', TURNED); return; }
    store.setBoard({ template: work.words });
    await write(work);
  });

  return {
    begin() { sent.clear(); turn++; },
    touch() { turn++; },
    note(ask, words) { now = { ask, words, key: keyOf(ask, words) }; },
    isSent, isFresh: () => fresh === turn && isSent() && !isGivenUp(), isTakenBack: () => fresh === turn && isGivenUp(),
    isUnderWay: () => works.some(({ key }) => key === now?.key),
    needsSentence: () => works.some(({ ask, isMade }) => ask.kind === 'items' && !isMade),
    send() {
      if (!now) return;
      const work: Work = { ...now, turn: ++turn, isMade: false };
      works.push(work);
      const job = work.ask.kind === 'items' ? writeBatch(work, store.get().open!.slug) : write(work);
      void job.finally(() => { works = works.filter((one) => one !== work); ended(); });
    },
  };
}
