/** The box at the bottom: a person says there what shall be drawn. A new item, new versions of the chosen pictures, or a whole list of items. */
import { isShown } from '../../core/board.ts';
import { DEFAULT_TEMPLATE } from '../../core/defaults.ts';
import { hasMark, hasName, hasNote, said, withoutItems } from '../../core/prompt.ts';
import { listed } from '../../core/text.ts';
import { unfilled, unwrapped } from '../../core/words.ts';
import type { AppState, Ask, Id, Wish } from '../../shared/types.ts';
import { h } from '../app/dom.ts';
import type { Desk, PromptView } from '../app/desk.ts';
import { tellOf } from '../app/telling.ts';
import type { Panel } from './kit.ts';
import { manyTable } from './many.ts';
import { mentionList } from './mentions.ts';
import { footRow } from './promptfoot.ts';
import { listenToPrompt } from './prompthands.ts';
import { libraryRow } from './promptlibrary.ts';
import { promptLine } from './promptline.ts';
import { noteFor, noteRow, type Note } from './promptnote.ts';
import { foundIn, type Found } from './promptpictures.ts';
import { createAskedFor, type Work } from './promptsent.ts';
import { promptText } from './prompttext.ts';
import { topRow } from './prompttop.ts';
import { example, type Goal } from './promptwords.ts';
import { writerRow } from './promptwriter.ts';
import { createWriting } from './promptwriting.ts';
import { valuesCard } from './values.ts';

/** The keyboard is on the screen and covers half of it. It comes when the person taps the text. */
const isTouch = (): boolean => matchMedia('(pointer: coarse)').matches;
const idsOf = (found: Found[]): Id[] => found.map(({ variant }) => variant.id);

/** Of this picture only the outlined part is drawn anew. */
type Outline = { picture: Id; file: string } | null;

/** Words that were typed and wait for their turn. `isUnsent`: they were sent, and nothing came of it. */
interface Aside { words: string; part: Outline; goal: Goal; isUnsent?: true }
/** The same words wait once. */
const others = (all: readonly Aside[], { words }: Aside): Aside[] => all.filter((one) => one.words !== words);
/** So many of them are named, and so many letters of each. */
const [NAMED, SHORT] = [2, 30];
const unsentWords = (all: string[]): string => `Chưa gửi được: ${listed(all.map((words) => `“${words.length > SHORT ? `${words.slice(0, SHORT).replace(/[\s,;:.]+$/, '')}…` : words}”`), 'câu khác', NAMED)}.`;

export function promptBox(desk: Desk): Panel & PromptView {
  const { store } = desk;
  let isOpen = false;
  /** What shall come of the words. It belongs to them and goes where they go: a choice that nobody can see any more decides nothing. */
  let goal: Goal = 'each';
  /** They have pressed one of its buttons for these words: no hint speaks against that. */
  let sure = false;
  /** The last sentence that was sent, for ↑. And the same while it stands there again: changed by a hand it is another thing, with a name of its own. */
  let past = '';
  let recalled: string | null = null;
  /** The board's sentence as the table was opened with it. Null when the batch began with a mark that was typed. */
  let given: string | null = null;
  /** Lines of the card with the values. */
  let lines = 0;
  /** So many versions of each value. It holds while a mark of the person's own is in the text, in place of the number of the board. */
  let versions = 1;
  /** The part the words are about. It goes where they go, and once they were sent and put away it has had its day as well. */
  let area: Outline = null;
  let seen = { slug: '', chosen: '' };
  /** The pictures the words are about. When all of them are gone, e.g. in another window, the words wait for others and make no new item. */
  let about: Id[] = [];
  /**
   * Words that were typed and not sent when something else took their place: the list of items, or a sentence of before. They are back one by one, the first one first, when
   * that is sent or put away.
   */
  let aside: Aside[] = [];
  /** The same for boards which are not open now. With each the sentence its board had before, and what was put aside there. */
  const kept = new Map<string, [words: string, stood: string | null, part: Outline, goal: Goal, aside: Aside[]]>();

  /** The sentence of a picture that was brought back. Put away as it came, it has had its day: the next picture gets no words nobody typed for it. */
  let brought: string | null = null;

  const text = promptText(store, (adds) => { writing.forget(text.words()); asked.touch(); if (text.isEmpty()) { about = []; sure = false; } draw(adds); }, () => asked.needsSentence());
  const { field, isBatch } = text;
  const put = (words: string, stood: string | null = null, part: Outline = null, to: Goal = 'each') => {
    writing.stop();
    writing.forget(words);
    asked.begin();
    // As long as a batch is being written in a sentence of its own, the one that the board gets back afterwards is not forgotten.
    text.put(words, stood ?? (asked.needsSentence() && !hasMark(words) ? text.stood() : null));
    [brought, recalled, given, versions, about, area, goal, sure] = [null, null, null, 1, [], part, to, false];
  };
  const setAside = (one: Aside) => { aside = [one, ...others(aside, one)]; };
  /** What stands there and nobody has sent. */
  const typed = (): Aside | null => ((!text.isEmpty() || area) && text.words() !== brought && !asked.isSent() && !isBatch() ? { words: text.words(), part: area, goal } : null);
  const putAside = () => { const one = typed(); if (one) setAside(one); };
  const back = (stood: string | null = null) => { const [{ words, part, goal: to } = { words: '', part: null, goal: 'each' as const }, ...rest] = aside; aside = rest; put(words, stood, part, to); };

  /** The person set something beside the text. */
  const changed = () => { brought = null; asked.touch(); draw(); };
  const aim = (to: Goal) => { writing.stop(); goal = to; sure = true; changed(); };
  const line = promptLine(desk, () => unfold(), () => many());
  const library = libraryRow(desk, changed);
  const top = topRow(desk, { fold: () => fold(), aim, whole() { writing.stop(); area = null; changed(); }, single }, library.el);
  const note = noteRow(help);
  const table = manyTable(desk, changed);
  const card = valuesCard(changed, () => field.input.focus());
  const writing = createWriting(desk, { wish, tellsNotes: () => hasNote(text.words()), say(words) { text.say(words); brought = null; asked.touch(); return text.words(); }, send: () => send(true), changed: () => draw() });
  const helper = writerRow(desk, writing, { sendAsIs: () => send(true), stop() { writing.stop(); draw(); } });
  const foot = footRow(desk, { send: () => send(), repeat(count) { versions = count; changed(); } });
  const full = h('div', { class: 'prompt-full', hidden: true }, top.el, field.el, note.el, card.el, table.el, helper.el, foot.el);
  const el = h('section', { class: 'prompt', 'aria-label': 'Mô tả ảnh cần vẽ' }, line.el, full);
  const mentions = mentionList(desk, el, field, text.names);
  const asked = createAskedFor(desk, { made, ended });

  function askNow(state: AppState): Ask {
    const own = text.own();
    const samples = library.said();
    const more = { ...(own.length && { values: valuesOf(own), versions }), ...(samples && { samples }) };
    if (isBatch()) return { kind: 'items', items: table.ticked(), ...more };
    const pictures = idsOf(foundIn(state));
    if (goal === 'new' || (!pictures.length && !about.length)) {
      const idea = recalled !== null && recalled !== text.words() ? undefined : writing.idea(text.words());
      return { kind: 'new', text: text.words(), idea, ...(pictures.length && { like: pictures }), ...more };
    }
    return { kind: 'again', pictures, wish: text.words(), together: goal === 'one' && pictures.length > 1, area: areaOf(pictures), ...more };
  }
  function wish(): Wish {
    const ask = askNow(store.get());
    if (ask.kind === 'items') return { kind: 'notes', items: ask.items };
    const words = text.words();
    if (ask.kind === 'again') return { kind: 'words', words, pictures: ask.pictures, together: ask.together, area: ask.area };
    return { kind: 'words', words, pictures: ask.like ?? [], together: false, ...(ask.like && { isNew: true }) };
  }
  /** A value may name a picture with an `@`, like the text itself. */
  const valuesOf = (marks: string[]) => Object.fromEntries(Object.entries(card.of(marks)).map(([mark, values]) => [mark, values.map(text.names.stored)]));
  /** Another picture was chosen since: then it is about the whole of that one. */
  const areaOf = ([picture, ...others]: Id[]) => (area && picture === area.picture && !others.length ? area.file : null);

  /** What is worth a word about what stands in the box. */
  function noteNow({ open }: AppState, found: number, isPart: boolean): Note | null {
    const unsent = aside.filter(({ isUnsent }) => isUnsent);
    if (unsent.length && !isBatch()) return { kind: 'unsent', text: unsentWords(unsent.map(({ words }) => text.names.spoken(words))), button: 'Lấy lại' };
    const [id] = isBatch() ? table.ticked() : [];
    const first = open!.items.find((item) => item.id === id) ?? null;
    // No other sentence has made way for the one that stands here: then nobody has changed it.
    const still = text.stood() === null ? text.words() : given;
    const now = noteFor({ words: text.words(), isBatch: isBatch(), given: still, first, values: valuesOf(text.own()), goal, found, isPart, isSent: asked.isSent(), isSure: sure });
    return now && { ...now, text: text.names.spoken(now.text) };
  }
  /** What was typed into the shared sentence was meant for one item. Null when nobody has changed it. */
  function typedInto(): Aside | null {
    if (text.stood() === null || text.words() === given) return null;
    // A mark of their own without a value is only a word then: "<male>" is "male".
    const own = unwrapped(withoutItems(text.words()), unfilled(text.words(), valuesOf(text.own())));
    return own ? { words: own, part: null, goal: foundIn(store.get()).length ? 'new' : 'each' } : null;
  }
  /** The button of the note. */
  function help(kind: Note['kind']): void {
    if (kind === 'new' || kind === 'change') {
      tellOf(kind === 'new' ? 'Đổi sang món mới theo gợi ý' : 'Đổi sang bản mới theo gợi ý');
      aim(kind === 'new' ? 'new' : 'each');
    } else if (kind === 'unnamed') {
      const [stood, own] = [text.stood(), typedInto()];
      // More than that mark was typed: it waits until the batch is sent or left.
      if (own && /[\p{L}\p{N}]/u.test(withoutItems(text.words()).replace(/<[^<>]*>/g, ''))) setAside(own);
      put(stood !== null && hasName(stood) ? stood : DEFAULT_TEMPLATE);
      given = text.words();
      text.share();
      draw();
    } else if (kind === 'unsent') {
      const [one, now] = [aside.find(({ isUnsent }) => isUnsent)!, typed()];
      const rest = others(aside, one);
      // What stands there takes its place in the line, and is named there as well.
      aside = now && now.words !== one.words ? [...others(rest, now), { ...now, isUnsent: true }] : rest;
      put(one.words, null, one.part, one.goal);
      draw();
      field.input.focus();
    } else store.setView({ right: 'style' });
  }

  /** `isWritten`: a hand wrote something just now. Only that may open the list of names. */
  function draw(isWritten = false): void {
    const state = store.get();
    const { open, project } = state;
    const held = el.contains(document.activeElement);
    line.el.hidden = isOpen;
    full.hidden = !isOpen;
    el.toggleAttribute('data-open', isOpen);
    if (!open || !project) return;
    const batch = isBatch();
    // A batch is drawn from the words alone.
    const found = batch ? [] : foundIn(state);
    if (batch || found.length) about = idsOf(found);
    if (!isOpen) { line.update(field.input.value, found, batch); return; }
    const { input } = field;
    // The outline waits while something new is meant.
    const part = goal === 'new' ? null : areaOf(idsOf(found));
    const gone = asked.hasGone() && text.isEmpty();
    const hint = example(found.length, goal, { isPart: part !== null, isNext: gone });
    if (input.placeholder !== hint) input.placeholder = hint;
    input.readOnly = !project.writer || writing.isBusy();
    table.el.hidden = !batch;
    if (batch) table.update(open, project);
    const own = text.own();
    if (!own.length) versions = 1;
    card.el.hidden = !own.length;
    // The box gets taller, and what the words are about shall not lie under it.
    if (own.length > lines && about.length) desk.canvas.reveal(about);
    lines = own.length;
    card.update(own, project.writer);
    const ask = askNow(state);
    asked.note(ask, text.words());
    top.update(state, found, goal, part, ask, text.words(), batch ? table.ticked().length : null);
    note.update(noteNow(state, found.length, part !== null), project.writer);
    // An empty table says itself what to do.
    const says = !text.isEmpty() && !(batch && table.isEmpty());
    const lacks = unfilled(text.words(), ask.values).length > 0;
    const plan = store.planRequest(ask);
    library.update(state, ask, plan);
    foot.update(state, ask, plan, { asked: says, lacks, busy: asked.isUnderWay(), sent: asked.isSent(), gone, first: asked.isSent() ? null : writing.first(), waits: writing.isBusy() });
    helper.el.hidden = !project.writes;
    if (project.writes) helper.update(state, { items: batch ? table.ticked().length : null, isEmpty: !said(text.words()), sees: found.length > 0 });
    // The line or button that had the keyboard is gone.
    if (held && !(el.contains(document.activeElement) && document.activeElement!.checkVisibility())) input.focus({ preventScroll: true });
    mentions.follow(isWritten);
  }

  function unfold(types = true): void {
    desk.crop.leave();
    isOpen = true;
    writing.look();
    draw();
    if (types) field.input.focus();
    if (!store.get().view.chosen.length || isBatch()) return;
    // A frame that waits is let go: it would take the words for itself once its picture is there.
    const chosen = idsOf(foundIn(store.get()));
    seen.chosen = chosen.join();
    // The open box covers more of the canvas. How much is measured with the next word from the store.
    store.setView({ chosen });
    queueMicrotask(() => desk.canvas.reveal(chosen));
  }

  function fold(): void {
    if (!isOpen) return;
    writing.stop();
    const held = el.contains(document.activeElement);
    isOpen = false;
    about = [];
    mentions.close();
    if (asked.isSent() || text.words() === brought || (aside.length && (isBatch() || text.isEmpty()))) back();
    else if (text.isEmpty()) { goal = 'each'; asked.touch(); }
    draw();
    if (held) desk.canvas.focus();
  }

  /** Another board, or other pictures: words that were sent have had their day, words that were not stay. */
  function follow({ open, view }: AppState): void {
    const [slug, chosen] = [open?.slug ?? '', view.chosen.join()];
    if (slug !== seen.slug) {
      fold();
      if ((!text.isEmpty() || area) && !asked.isSent()) kept.set(seen.slug, [text.words(), text.stood(), area, goal, aside]);
      seen.slug = slug;
      past = '';
      if (open) text.names.follow(open);
      const [words, stood, part, to, before] = kept.get(slug) ?? ['', null, null, 'each' as const, []];
      put(words, stood, part, to);
      aside = before;
      kept.delete(slug);
      if (open) table.start(open);
    } else if (open) text.follow(open);
    if (chosen === seen.chosen) return;
    seen.chosen = chosen;
    // A list is about no picture.
    if (!isBatch()) writing.stop();
    const left = about.filter((id) => open?.items.some(({ variants }) => variants.some((one) => one.id === id && isShown(one, view.rejected))));
    // Nobody chose anything: what is missing was taken away, e.g. in another window.
    const isTaken = isOpen && about.length > 0 && left.join() === chosen;
    // What is new stays new: only its example is another one.
    if (!isTaken) { about = []; sure = false; if (goal === 'one') goal = 'each'; }
    if ((asked.isSent() && !isTaken) || text.isEmpty()) fold();
  }

  function many(items?: Id[]): void {
    const state = store.get();
    if (!state.open) return;
    follow(state);
    table.start(state.open, items);
    const { template } = state.open.board;
    putAside();
    put(hasMark(template) ? template : DEFAULT_TEMPLATE);
    given = text.words();
    text.share();
    unfold(!isTouch());
    table.show();
  }

  /** Out of the batch. What was typed into the shared sentence stays, and the board has the sentence back that it had before. */
  function single(): void {
    writing.stop();
    const [stood, own] = [text.stood(), typedInto()];
    if (own) put(own.words, stood, own.part, own.goal); else back(stood);
    text.share();
    asked.touch();
    draw();
    field.input.focus();
  }

  /** `asIs`: whatever has to be written is written, or the person wants it without. */
  function send(asIs = false): void {
    const { open, project } = store.get();
    if (!open || !project?.writer || writing.isBusy()) return;
    text.share();
    draw();
    if (!text.isEmpty() && !asked.isUnderWay() && !store.planRequest(askNow(store.get())).problem) {
      if (!asIs && !asked.isSent() && writing.first()) writing.begin(true);
      else {
        if (!isBatch()) past = text.words();
        asked.send();
        if (goal === 'new' && !isBatch()) goOn();
      }
    }
    draw();
  }

  /** The words are on their way. The field is free for the next item, made the same way, at once: letters that are typed right behind Enter belong to that one. */
  function goOn(): void {
    put('', null, null, 'new');
    asked.goOn();
  }

  /**
   * The request stands, also when its line cannot be handed over: asked for once more, everything would be drawn twice. What was typed or set
   * meanwhile stays.
   */
  function made(ask: Ask, words: string, isLast: boolean): void {
    text.share();
    aside = aside.filter((one) => one.words !== words);
    if (!isLast) return;
    writing.forget();
    const isAboutThem = ask.kind === 'again' && isOpen && idsOf(foundIn(store.get())).join() === ask.pictures.join();
    if (!isAboutThem) back();
    if (ask.kind === 'again') return;
    table.start(store.get().open!);
    fold();
  }

  function ended({ goesOn, request, ask, words, slug }: Readonly<Work>): void {
    text.share();
    // Nothing came of it, and the field has let go of it: nobody shall have to type it once more.
    if (goesOn && request === null) {
      const to: Goal = ask.kind !== 'again' ? 'new' : ask.together ? 'one' : 'each';
      const mine: Aside = { words, part: null, goal: to, isUnsent: true };
      const there = kept.get(slug);
      if (slug !== seen.slug) kept.set(slug, there ? [there[0], there[1], there[2], there[3], [...others(there[4], mine), mine]] : [words, null, null, to, []]);
      else if (text.isEmpty()) put(words, null, null, to);
      else if (text.words() !== words) aside = [...others(aside, mine), mine];
    }
    draw();
  }

  const takesCells = () => !field.input.readOnly && (isBatch() || text.isEmpty());
  /** What was asked for is not asked for twice by a key. A mark without a value gets it first. */
  const enter = () => { if (!asked.isSent() && !card.askFor(text.own())) send(); };
  /** What stands there is a new item, whatever the buttons say, and the box goes on to the next. What was sent already is only put away. */
  const next = () => {
    if (field.input.readOnly) return;
    if (isBatch() || (goal !== 'new' && areaOf(idsOf(foundIn(store.get()))))) { enter(); return; }
    // The same words as those of a new item that is on its way are no longer that one: the field has let go of it.
    if (asked.isSent() || (goal !== 'new' && asked.isUnderWay())) { goOn(); draw(); return; }
    goal = 'new';
    sure = true;
    changed();
    enter();
  };
  const recall = () => {
    if (!past || field.input.readOnly || isBatch()) return false;
    put(past, null, area, goal);
    recalled = text.words();
    draw();
    return true;
  };
  listenToPrompt(desk, { el, input: field.input, isOpen: () => isOpen, fold, send: enter, next, recall, isFresh: asked.isFresh, isTakenBack: asked.isTakenBack, takesCells });

  return {
    el, fold, many, isOpen: () => isOpen, isInUse: () => isOpen || !(text.isEmpty() || isBatch() || asked.isSent()),
    openFor(next) {
      store.setView({ chosen: [next.picture] });
      this.open();
      // Words that were typed before the part was outlined are about it now, and those that an AI still writes are not.
      writing.stop();
      area = next;
      goal = 'each';
      brought = null;
      draw();
    },
    open(next, how) {
      const state = store.get();
      if (!state.open) return;
      follow(state);
      // Whoever wants something of these pictures does not want the list that stands here.
      if (next !== undefined) putAside();
      if (next !== undefined || asked.isSent() || (isBatch() && foundIn(state).length)) put(next ?? '');
      if (next) brought = text.words();
      const [first] = foundIn(state);
      if (how?.together !== undefined) goal = how.together ? 'one' : 'each';
      if (how?.isNew !== undefined && (how.isNew || goal === 'new')) goal = how.isNew ? 'new' : 'each';
      if (how?.area !== undefined) area = how.area !== null && first ? { picture: first.variant.id, file: how.area } : null;
      text.share();
      unfold();
    },
    update(state) { follow(state); draw(); },
  };
}
