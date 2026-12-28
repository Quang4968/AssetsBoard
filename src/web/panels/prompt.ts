/** The box at the bottom: a person says there what shall be drawn. A new item, new versions of the chosen pictures, or a whole list of items. */
import { isShown } from '../../core/board.ts';
import { DEFAULT_TEMPLATE } from '../../core/defaults.ts';
import { hasMark } from '../../core/prompt.ts';
import { unfilled } from '../../core/words.ts';
import type { AppState, Ask, Id } from '../../shared/types.ts';
import { h } from '../app/dom.ts';
import type { Desk, PromptView } from '../app/desk.ts';
import type { Panel } from './kit.ts';
import { manyTable } from './many.ts';
import { mentionList } from './mentions.ts';
import { footRow } from './promptfoot.ts';
import { listenToPrompt } from './prompthands.ts';
import { promptLine } from './promptline.ts';
import { foundIn, type Found } from './promptpictures.ts';
import { createAskedFor } from './promptsent.ts';
import { promptText } from './prompttext.ts';
import { topRow } from './prompttop.ts';
import { example } from './promptwords.ts';
import { valuesCard } from './values.ts';

/** The keyboard is on the screen and covers half of it. It comes when the person taps the text. */
const isTouch = (): boolean => matchMedia('(pointer: coarse)').matches;
const idsOf = (found: Found[]): Id[] => found.map(({ variant }) => variant.id);

/** Of this picture only the outlined part is drawn anew. */
type Outline = { picture: Id; file: string } | null;

type Aside = [words: string, part: Outline] | null;

export function promptBox(desk: Desk): Panel & PromptView {
  const { store } = desk;
  let isOpen = false;
  let together = false;
  /** Lines of the card with the values. */
  let lines = 0;
  /** So many versions of each value. It holds while a mark of the person's own is in the text, in place of the number of the board. */
  let versions = 1;
  /** The part the words are about. It goes where they go, and once they were sent and put away it has had its day as well. */
  let area: Outline = null;
  let seen = { slug: '', chosen: '' };
  /** The pictures the words are about. When all of them are gone, e.g. in another window, the words wait for others and make no new item. */
  let about: Id[] = [];
  /** Words that were typed and not sent when something else took their place: the list of items, or a sentence of before. They are back when that is sent or put away. */
  let aside: Aside = null;
  /** The same for boards which are not open now. With each the sentence its board had before, and what was put aside there. */
  const kept = new Map<string, [words: string, stood: string | null, part: Outline, aside: Aside]>();

  /** The sentence of a picture that was brought back. Put away as it came, it has had its day: the next picture gets no words nobody typed for it. */
  let brought: string | null = null;

  const text = promptText(store, (adds) => { asked.touch(); if (text.isEmpty()) about = []; draw(adds); }, () => asked.needsSentence());
  const { field, isBatch } = text;
  const put = (words: string, stood: string | null = null, part: Outline = null) => { asked.begin(); text.put(words, stood); brought = null; versions = 1; about = []; area = part; };
  const putAside = () => { if ((!text.isEmpty() || area) && text.words() !== brought && !asked.isSent() && !isBatch()) aside = [text.words(), area]; };
  const back = () => { const [words, part] = aside ?? ['', null]; aside = null; put(words, null, part); };

  /** The person set something beside the text. */
  const changed = () => { brought = null; asked.touch(); draw(); };
  const line = promptLine(desk, () => unfold(), () => many());
  const top = topRow(desk, { fold: () => fold(), join(on) { together = on; changed(); }, whole() { area = null; changed(); } });
  const table = manyTable(desk, changed);
  const card = valuesCard(changed, () => field.input.focus());
  const foot = footRow(desk, { send: () => send(), repeat(count) { versions = count; changed(); } });
  const full = h('div', { class: 'prompt-full', hidden: true }, top.el, field.el, card.el, table.el, foot.el);
  const el = h('section', { class: 'prompt', 'aria-label': 'Mô tả ảnh cần vẽ' }, line.el, full);
  const mentions = mentionList(desk, el, field, text.names);
  const asked = createAskedFor(desk, { made, ended() { text.share(); draw(); } });

  function askNow(state: AppState): Ask {
    const own = text.own();
    const more = own.length ? { values: valuesOf(own), versions } : {};
    if (isBatch()) return { kind: 'items', items: table.ticked(), ...more };
    const pictures = idsOf(foundIn(state));
    if (!pictures.length && !about.length) return { kind: 'new', text: text.words(), ...more };
    return { kind: 'again', pictures, wish: text.words(), together: together && pictures.length > 1, area: areaOf(pictures), ...more };
  }
  /** A value may name a picture with an `@`, like the text itself. */
  const valuesOf = (marks: string[]) => Object.fromEntries(Object.entries(card.of(marks)).map(([mark, values]) => [mark, values.map(text.names.stored)]));
  /** Another picture was chosen since: then it is about the whole of that one. */
  const areaOf = ([picture, ...others]: Id[]) => (area && picture === area.picture && !others.length ? area.file : null);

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
    if (!isOpen) { line.update(field.input.value, found); return; }
    const { input } = field;
    const part = areaOf(idsOf(found));
    const hint = example(found.length, together, part !== null);
    if (input.placeholder !== hint) input.placeholder = hint;
    input.readOnly = !project.writer;
    table.el.hidden = !batch;
    if (batch) table.update(open, project.writer);
    const own = text.own();
    if (!own.length) versions = 1;
    card.el.hidden = !own.length;
    // The box gets taller, and what the words are about shall not lie under it.
    if (own.length > lines && about.length) desk.canvas.reveal(about);
    lines = own.length;
    card.update(own, project.writer);
    const ask = askNow(state);
    asked.note(ask, text.words());
    top.update(state, found, together, part, ask, text.words());
    // An empty table says itself what to do.
    const says = !text.isEmpty() && !(batch && table.isEmpty());
    const lacks = unfilled(text.words(), ask.values).length > 0;
    foot.update(state, ask, store.planRequest(ask), { asked: says, lacks, busy: asked.isUnderWay(), sent: asked.isSent() });
    // The line or button that had the keyboard is gone.
    if (held && !el.contains(document.activeElement)) input.focus({ preventScroll: true });
    mentions.follow(isWritten);
  }

  function unfold(types = true): void {
    desk.crop.leave();
    isOpen = true;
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
    const held = el.contains(document.activeElement);
    isOpen = false;
    about = [];
    mentions.close();
    if (asked.isSent() || text.words() === brought || (aside && (isBatch() || text.isEmpty()))) back();
    draw();
    if (held) desk.canvas.focus();
  }

  /** Another board, or other pictures: words that were sent have had their day, words that were not stay. */
  function follow({ open, view }: AppState): void {
    const [slug, chosen] = [open?.slug ?? '', view.chosen.join()];
    if (slug !== seen.slug) {
      fold();
      if ((!text.isEmpty() || area) && !asked.isSent()) kept.set(seen.slug, [text.words(), text.stood(), area, aside]);
      seen.slug = slug;
      if (open) text.names.follow(open);
      const [words, stood, part, before] = kept.get(slug) ?? ['', null, null, null];
      put(words, stood, part);
      aside = before;
      kept.delete(slug);
      if (open) table.start(open);
    } else if (open) text.follow(open);
    if (chosen === seen.chosen) return;
    seen.chosen = chosen;
    const left = about.filter((id) => open?.items.some(({ variants }) => variants.some((one) => one.id === id && isShown(one, view.rejected))));
    // Nobody chose anything: what is missing was taken away, e.g. in another window.
    const isTaken = isOpen && about.length > 0 && left.join() === chosen;
    if (!isTaken) { about = []; together = false; }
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
    text.share();
    unfold(!isTouch());
    table.show();
  }

  function send(): void {
    const { open, project } = store.get();
    if (!open || !project?.writer) return;
    text.share();
    draw();
    if (!text.isEmpty() && !asked.isUnderWay() && !store.planRequest(askNow(store.get())).problem) asked.send();
    draw();
  }

  /**
   * The request stands, also when its line cannot be handed over: asked for once more, everything would be drawn twice. What was typed or set
   * meanwhile stays.
   */
  function made(ask: Ask, words: string, isLast: boolean): void {
    text.share();
    if (aside?.[0] === words) aside = null;
    if (!isLast) return;
    const isAboutThem = ask.kind === 'again' && isOpen && idsOf(foundIn(store.get())).join() === ask.pictures.join();
    if (!isAboutThem) back();
    if (ask.kind === 'again') return;
    table.start(store.get().open!);
    fold();
  }

  const takesCells = () => !field.input.readOnly && (isBatch() || text.isEmpty());
  /** What was asked for is not asked for twice by a key. A mark without a value gets it first. */
  const enter = () => { if (!asked.isSent() && !card.askFor(text.own())) send(); };
  listenToPrompt(desk, { el, input: field.input, isOpen: () => isOpen, fold, send: enter, isFresh: asked.isFresh, isTakenBack: asked.isTakenBack, takesCells });

  return {
    el, fold, many, isOpen: () => isOpen, isInUse: () => isOpen || !(text.isEmpty() || isBatch() || asked.isSent()),
    openFor(next) {
      store.setView({ chosen: [next.picture] });
      this.open();
      // Words that were typed before the part was outlined are about it now.
      area = next;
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
      if (how) { together = how.together; area = how.area !== null && first ? { picture: first.variant.id, file: how.area } : null; }
      text.share();
      unfold();
    },
    update(state) { follow(state); draw(); },
  };
}
