/** Has an AI write the words of the box, or what the items of a list look like. One thing at a time, until it is there, it fails, or the person stops it. */
import { isSetUp, MOST_ITEMS } from '../../core/writing.ts';
import type { AppState, Id, Keyed, Terms, Wish, Writer, Written } from '../../shared/types.ts';
import { ApiError, isUnlinked, NeverMind } from '../app/api.ts';
import type { Desk } from '../app/desk.ts';
import { sentence, shelfOf, styleOf } from '../app/state.ts';
import { tellOf } from '../app/telling.ts';
import { writerOf } from '../app/way.ts';
import { connect } from './connect.ts';
import { linkTo } from './link.ts';
import { followInApp } from './promptapp.ts';
import { WHO, type Doing } from './promptwords.ts';

type By = Writer['id'];
/** `sends`: what comes of it is sent at once. `isAsked`: the AI is at it, and nobody has to agree to anything any more. */
interface Job extends Doing { sends: boolean; stop: AbortController; isAsked: boolean }
/**
 * The person's own words, and what was made of them. `styleId`: the style it went by, null when there was nothing in it yet. `saw`: pictures of the board as well.
 * `isOwn`: they have taken theirs back.
 */
interface Draft { by: By; own: string; made: string; styleId: Id | null; saw: boolean; isOwn: boolean }
/** Why nothing was written. `isOfLink`: the AI cannot be asked the way it is connected. */
export interface Problem { by: By; sends: boolean; text: string; isOfLink: boolean }

export interface Writing {
  /** Asks who can write and what is lent to them, where somebody may, and unless that was done a moment ago. */
  look(): void;
  /** `sends`: only what no AI has written yet is written, and then all of it is sent. */
  begin(sends: boolean): void;
  stop(): void;
  isBusy(): boolean;
  /** What is being written, once somebody is at it. */
  job(): Readonly<Job> | null;
  problem(): Problem | null;
  /** The words in the box are one side of this. */
  draft(): Readonly<Draft> | null;
  /** The person's own words in place of those of the AI, or the other way round. */
  swap(): void;
  /** What the person typed at first, while these words are still those of an AI, or nearly. */
  idea(words: string): string | undefined;
  /** Other words stand in the box, or a hand has changed them. `words`: those that are there now. When an AI has written them, the own ones are still a press away. */
  forget(words?: string): void;
  /** Whoever has to write before this is sent. Null: nobody. */
  first(): By | null;
  /** Opens the window that connects it, also when it is connected already: in another way, or with another key. True once it writes. */
  link(by: Keyed): Promise<boolean>;
}
export interface Box {
  /** What an AI would be asked for now. */
  wish(): Wish;
  /** What the items of a list look like is told when it is sent. */
  tellsNotes(): boolean;
  /** Puts these words into the field, and gives them back the way files keep them. */
  say(words: string): string;
  /** Sends what stands there. */
  send(): void;
  changed(): void;
}

/** More than half of it is left. */
const isStill = (made: string, now: string): boolean => { const left = new Set(now.split(/\s+/)); const all = made.split(/\s+/); return all.filter((one) => left.has(one)).length > all.length / 2; };
/** Undefined while nobody knows: then it is asked all the same, and the server says what is missing. */
export const wayOf = ({ writers }: AppState, id: By): Writer['way'] | undefined => writers?.find((one) => one.id === id)?.way;
/** On which terms this AI writes, null where there are none. It is connected first when nobody has done that yet. Fails with NeverMind when the person thinks better of it. */
export async function termsFor(desk: Desk, id: By): Promise<Terms | null> {
  const answer = id === 'chatgpt' ? await connect(desk, 'write') : wayOf(desk.store.get(), id) !== null || await linkTo(desk, id);
  if (!answer || answer === 'chat') throw new NeverMind();
  return answer === true ? null : answer;
}
/** ms. Keys, skills and notes hardly ever change. */
const FRESH = 60_000;

export function createWriting(desk: Desk, box: Box): Writing {
  const { store } = desk;
  let looked = -Infinity;
  let job: Job | null = null;
  let problem: Problem | null = null;
  let draft: Draft | null = null;
  /** The one before a hand has changed its words. */
  let near: Draft | null = null;
  /** All that was written for the box, by the words of it: nobody pays for the same words twice. */
  const written = new Map<string, Draft>();

  const by = () => writerOf(store.get());
  const withoutNote = (ids: Id[]) => { const known = new Set(ids); return store.get().open!.items.filter(({ id, note }) => known.has(id) && !note.trim()).map(({ id }) => id); };

  /** The ticked items that nobody has described. */
  const lacking = () => { const wish = box.wish(); return wish.kind === 'notes' ? withoutNote(wish.items) : []; };

  async function ask(mine: Job, wish: Wish, terms: Terms | null): Promise<Written> {
    const isInApp = mine.by === 'claude' && wayOf(store.get(), 'claude') === 'here';
    const rest = isInApp ? followInApp(store, (now) => { mine.app = now; box.changed(); }) : null;
    try { return await store.write(mine.by, wish, terms, mine.stop.signal); } finally { rest?.(); mine.app = null; }
  }

  async function write(mine: Job): Promise<void> {
    const { signal } = mine.stop;
    const terms = await termsFor(desk, mine.by);
    signal.throwIfAborted();
    mine.isAsked = true;
    const wish = box.wish();
    if (wish.kind === 'notes') { await writeNotes(mine, mine.sends ? lacking : () => wish.items, terms); return; }
    box.changed();
    // Asked once more it begins with what the person has said, and not with what became of it.
    const own = draft?.own ?? wish.words;
    const style = styleOf(store.get());
    const styleId = isSetUp(style, shelfOf(store.get()).library) ? style!.id : null;
    const came = await ask(mine, { ...wish, words: own }, terms);
    signal.throwIfAborted();
    if (came.kind !== 'words') return;
    draft = { by: mine.by, own, made: box.say(came.text), styleId, saw: wish.pictures.length > 0, isOwn: false };
    written.set(draft.made, draft);
  }

  /** What is there already is kept when a later part fails or is not wanted any more. `wanted`: the items as they are ticked by now. */
  async function writeNotes(mine: Job, wanted: () => Id[], terms: Terms | null): Promise<void> {
    const { slug } = store.get().open!;
    /** Of each item that was asked about, what it said then. */
    const asked = new Map<Id, string>();
    const notes: { id: Id; note: string }[] = [];
    try {
      for (;;) {
        const left = wanted().filter((id) => !asked.has(id));
        if (!left.length) break;
        [mine.done, mine.all] = [asked.size, asked.size + left.length];
        box.changed();
        const some = left.slice(0, MOST_ITEMS);
        const { items } = store.get().open!;
        for (const id of some) asked.set(id, items.find((item) => item.id === id)?.note ?? '');
        const came = await ask(mine, { kind: 'notes', items: some }, terms);
        mine.stop.signal.throwIfAborted();
        if (came.kind === 'notes') notes.push(...came.notes);
      }
    } catch (error) {
      if (!notes.length || error instanceof NeverMind) throw error;
      throw new ApiError(error instanceof ApiError ? error.status : 502, `Mới tả được ${notes.length}/${mine.all} món. ${sentence(error)}`, error);
    } finally {
      const { open } = store.get();
      // Somebody may have written a note by hand meanwhile.
      const still = open?.slug === slug ? notes.filter(({ id }) => open.items.some((item) => item.id === id && item.note === asked.get(id))) : [];
      if (still.length) {
        store.editNotes(still);
        // Another window writes by now, and they have heard that.
        if (store.get().project!.writer) store.notify('done', `${WHO[mine.by]} đã viết mô tả của ${still.length} món vào bảng.`, store.get().open === open ? {} : { undoes: true });
      }
    }
  }

  function look(): void {
    if (!store.get().project?.writes || performance.now() - looked < FRESH) return;
    looked = performance.now();
    store.lookAtWriters().catch(() => { looked = -Infinity; });
  }
  // Another window may have connected one of them meanwhile, or chosen other skills. As long as a window is open here the person may be changing that themselves.
  addEventListener('focus', () => { looked = -Infinity; if (desk.prompt.isOpen() && !desk.root.querySelector('dialog[open]')) look(); });

  async function begin(sends: boolean): Promise<void> {
    if (job) return;
    const mine: Job = job = { by: by(), sends, stop: new AbortController(), isAsked: false, app: null, done: 0, all: 0 };
    problem = null;
    box.changed();
    let failed: unknown = null;
    try { await write(mine); } catch (error) { failed = error; }
    if (job !== mine) return;
    job = null;
    if (failed && !(failed instanceof NeverMind)) problem = { by: mine.by, sends, text: sentence(failed), isOfLink: mine.by !== 'chatgpt' && isUnlinked(failed) };
    box.changed();
    if (sends && !failed) box.send();
  }

  return {
    isBusy: () => job !== null, job: () => (job?.isAsked ? job : null), problem: () => problem, draft: () => draft,
    look, begin(sends) { void begin(sends); },
    stop() { job?.stop.abort(new NeverMind()); job = null; },
    swap() {
      if (!draft) return;
      const isOwn = !draft.isOwn;
      draft = { ...draft, isOwn };
      box.say(isOwn ? draft.own : draft.made);
      tellOf(isOwn ? 'Lấy lại câu của mình' : 'Dùng lại câu của AI');
      box.changed();
    },
    async link(id) {
      const isLinked = await linkTo(desk, id);
      if (isLinked && problem?.isOfLink) { problem = null; box.changed(); }
      return isLinked;
    },
    idea(words) {
      const one = draft ?? near;
      return one && !one.isOwn && isStill(one.made, words) ? one.own : undefined;
    },
    forget(words = '') { near = draft ?? near; [draft, problem] = [written.get(words) ?? null, null]; },
    first() {
      const { project, view } = store.get();
      if (!project?.writes || !view.writesFirst) return null;
      const wish = box.wish();
      const isDone = wish.kind === 'notes' ? !box.tellsNotes() || !withoutNote(wish.items).length : (draft?.isOwn ? draft.by : written.get(wish.words)?.by) === by();
      return isDone ? null : by();
    },
  };
}
