/** Has an AI write the words of the box, or what the items of a list look like. One thing at a time, until it is there, it fails, or the person stops it. */
import { MOST_ITEMS } from '../../core/writing.ts';
import type { Id, Keyed, Terms, Wish, Writer } from '../../shared/types.ts';
import { ApiError, NeverMind } from '../app/api.ts';
import type { Desk } from '../app/desk.ts';
import { sentence } from '../app/state.ts';
import { tellOf } from '../app/telling.ts';
import { writerOf } from '../app/way.ts';
import { connect } from './connect.ts';
import { askForKey } from './keys.ts';
import { WHO } from './promptwords.ts';

type By = Writer['id'];
/** `sends`: what comes of it is sent at once. `isAsked`: the AI is at it, and nobody has to agree to anything any more. `done` of `all` items are written. */
interface Job { by: By; sends: boolean; stop: AbortController; isAsked: boolean; done: number; all: number }
/** The person's own words, and what was made of them. `isOwn`: they have taken theirs back. */
interface Draft { by: By; own: string; made: string; isOwn: boolean }
/** Why nothing was written. */
export interface Problem { by: By; sends: boolean; text: string; isOfKey: boolean }

export interface Writing {
  /** Asks who can write and what is lent to them, unless that was done a moment ago. */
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
  /** Other words stand in the box, or a hand has changed them. `words`: those that are put there. When an AI has written them, the own ones are still a press away. */
  forget(words?: string): void;
  /** Whoever has to write before this is sent. Null: nobody. */
  first(): By | null;
  /** True once there is a key for it, or when it needs none. */
  unlock(by: By): Promise<boolean>;
  /** Another key, or none any more. */
  changeKey(by: Keyed): Promise<void>;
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
  const lacksKey = (id: By): id is Keyed => store.get().writers?.some((one) => one.id === id && id !== 'chatgpt' && one.key === null) ?? false;
  const unlock = async (id: By) => !lacksKey(id) || askForKey(desk, id);
  const withoutNote = (ids: Id[]) => { const known = new Set(ids); return store.get().open!.items.filter(({ id, note }) => known.has(id) && !note.trim()).map(({ id }) => id); };

  /** The ticked items that nobody has described. */
  const lacking = () => { const wish = box.wish(); return wish.kind === 'notes' ? withoutNote(wish.items) : []; };

  async function termsFor(id: By): Promise<Terms | null> {
    const answer = id === 'chatgpt' ? await connect(desk, 'write') : await unlock(id);
    if (!answer || answer === 'chat') throw new NeverMind();
    return answer === true ? null : answer;
  }

  async function write(mine: Job): Promise<void> {
    const { signal } = mine.stop;
    const terms = await termsFor(mine.by);
    signal.throwIfAborted();
    mine.isAsked = true;
    const wish = box.wish();
    if (wish.kind === 'notes') { await writeNotes(mine, mine.sends ? lacking : () => wish.items, terms); return; }
    box.changed();
    // Asked once more it begins with what the person has said, and not with what became of it.
    const own = draft?.own ?? wish.words;
    const came = await store.write(mine.by, { ...wish, words: own }, terms, signal);
    signal.throwIfAborted();
    if (came.kind !== 'words') return;
    draft = { by: mine.by, own, made: box.say(came.text), isOwn: false };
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
        const came = await store.write(mine.by, { kind: 'notes', items: some }, terms, mine.stop.signal);
        mine.stop.signal.throwIfAborted();
        if (came.kind === 'notes') notes.push(...came.notes);
      }
    } catch (error) {
      if (!notes.length || error instanceof NeverMind) throw error;
      throw new ApiError(502, `Mới tả được ${notes.length}/${mine.all} món. ${sentence(error)}`, error);
    } finally {
      const { open } = store.get();
      // Somebody may have written a note by hand meanwhile.
      const still = open?.slug === slug ? notes.filter(({ id }) => open.items.some((item) => item.id === id && item.note === asked.get(id))) : [];
      if (still.length) {
        store.editNotes(still);
        // Another window writes by now, and they have heard that.
        if (store.get().project!.writer) store.notify('done', `${WHO[mine.by]} đã tả ${still.length} món.`, store.get().open === open ? {} : { undoes: true });
      }
    }
  }

  async function begin(sends: boolean): Promise<void> {
    if (job) return;
    const mine: Job = job = { by: by(), sends, stop: new AbortController(), isAsked: false, done: 0, all: 0 };
    problem = null;
    box.changed();
    let failed: unknown = null;
    try { await write(mine); } catch (error) { failed = error; }
    if (job !== mine) return;
    job = null;
    if (failed && !(failed instanceof NeverMind)) { const text = sentence(failed); problem = { by: mine.by, sends, text, isOfKey: mine.by !== 'chatgpt' && /khoá/i.test(text) }; }
    box.changed();
    if (sends && !failed) box.send();
  }

  return {
    unlock, isBusy: () => job !== null, job: () => (job?.isAsked ? job : null), problem: () => problem, draft: () => draft,
    begin(sends) { void begin(sends); },
    look() {
      if (performance.now() - looked < FRESH) return;
      looked = performance.now();
      store.lookAtWriters().catch(() => { looked = -Infinity; });
    },
    stop() { job?.stop.abort(new NeverMind()); job = null; },
    swap() {
      if (!draft) return;
      const isOwn = !draft.isOwn;
      draft = { ...draft, isOwn };
      box.say(isOwn ? draft.own : draft.made);
      tellOf(isOwn ? 'Lấy lại câu của mình' : 'Dùng lại câu của AI');
      box.changed();
    },
    async changeKey(id) { if (await askForKey(desk, id) && problem?.isOfKey) { problem = null; box.changed(); } },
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
