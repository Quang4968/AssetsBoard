/** The box at the bottom: a person says there what shall be drawn. A new item, new versions of the chosen pictures, or a whole list of items. */
import { isShown } from '../../core/board.ts';
import { DEFAULT_TEMPLATE } from '../../core/defaults.ts';
import { hasMark } from '../../core/prompt.ts';
import type { AppState, Ask, BoardFull, Id } from '../../shared/types.ts';
import { h } from '../app/dom.ts';
import type { Desk, PromptView } from '../app/desk.ts';
import type { Panel } from './kit.ts';
import { manyTable } from './many.ts';
import { markField } from './marks.ts';
import { footRow } from './promptfoot.ts';
import { listenToPrompt } from './prompthands.ts';
import { promptLine } from './promptline.ts';
import { foundIn, type Found } from './promptpictures.ts';
import { topRow } from './prompttop.ts';
import { example } from './promptwords.ts';

/** What is being asked for: the words, and the requests that were there before it. */
interface Work { ask: Ask; text: string; before: Set<Id> }

/** The keyboard is on the screen and covers half of it. It comes when the person taps the text. */
const isTouch = (): boolean => matchMedia('(pointer: coarse)').matches;
const idsOf = (found: Found[]): Id[] => found.map(({ variant }) => variant.id);

export function promptBox(desk: Desk): Panel & PromptView {
  const { store, act } = desk;
  let isOpen = false;
  /** The request that asked for what stands in the field, word for word. */
  let sent: Id | null = null;
  /** Taken back it is as if nobody had asked. */
  const isSent = () => sent !== null && !store.get().open?.requests.some(({ id, shots }) => id === sent && shots.every(({ state }) => state === 'cancelled'));
  let together = false;
  let busy = false;
  let work: Work | null = null;
  let seen = { slug: '', chosen: '' };
  /** The pictures the words are about. When all of them are gone, e.g. in another window, the words wait for others and make no new item. */
  let about: Id[] = [];
  /** Words that were typed for boards which are not open now, and never sent. With each the sentence its board had before, see `stood`. */
  const kept = new Map<string, [words: string, stood: string | null]>();
  /** The same when the list of items took their place. They are back when it is sent or put away. */
  let aside = '';

  /** The board's own sentence as it was before another one was begun here. Null when none was. */
  let stood: string | null = null;
  const typed = () => {
    sent = null;
    if (!text().trim()) about = [];
    const board = store.get().open?.board;
    // With a mark in it the text speaks of every item: it is the board's own sentence.
    if (board && hasMark(text())) { stood ??= board.template; store.setBoard({ template: text() }); }
    // The new one was given up: the board keeps the one it had.
    else if (stood !== null) { store.setBoard({ template: stood }); stood = null; }
    draw();
  };
  const field = markField({ id: 'prompt-text', marks: /(<[^<>]*>)/, known: hasMark, oninput: typed });
  field.input.setAttribute('aria-label', 'Mô tả ảnh cần vẽ');
  const text = () => field.input.value;
  const isBatch = () => hasMark(text());
  const put = (words: string) => { field.put(words); sent = stood = null; about = []; };
  const back = () => { put(aside); aside = ''; };

  const line = promptLine(desk, () => unfold(), () => many());
  const top = topRow(desk, { fold: () => fold(), join(on) { together = on; draw(); } });
  const table = manyTable(desk, () => draw());
  const foot = footRow(desk, () => void send());
  const full = h('div', { class: 'prompt-full', hidden: true }, top.el, field.el, table.el, foot.el);
  const el = h('section', { class: 'prompt', 'aria-label': 'Mô tả ảnh cần vẽ' }, line.el, full);

  function askNow(state: AppState): Ask {
    if (isBatch()) return { kind: 'items', items: table.ticked() };
    const pictures = idsOf(foundIn(state));
    return pictures.length || about.length ? { kind: 'again', pictures, wish: text(), together: together && pictures.length > 1 } : { kind: 'new', text: text() };
  }

  function draw(): void {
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
    if (!isOpen) { line.update(text(), found); return; }
    const { input } = field;
    const hint = example(found.length, together);
    if (input.placeholder !== hint) input.placeholder = hint;
    input.readOnly = !project.writer;
    table.el.hidden = !batch;
    if (batch) table.update(open, project.writer);
    top.update(state, found, together);
    const ask = askNow(state);
    const plan = store.planRequest(ask);
    const request = open.requests.find(({ id }) => id === sent);
    // Drawn in another way it is another request.
    if (request && plan.shots && (request.styleId !== open.board.styleId || request.shots.length !== plan.shots)) sent = null;
    // An empty table says itself what to do.
    foot.update(state, ask, plan, { asked: Boolean(text().trim()) && !(batch && table.isEmpty()), busy, sent: isSent() });
    // The line or button that had the keyboard is gone.
    if (held && !el.contains(document.activeElement)) input.focus({ preventScroll: true });
  }

  function unfold(types = true): void {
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
    if (isSent() || (aside && (isBatch() || !text().trim()))) back();
    draw();
    if (held) desk.canvas.focus();
  }

  /** Another board, or other pictures: words that were sent have had their day, words that were not stay. */
  function follow({ open, view }: AppState): void {
    const [slug, chosen] = [open?.slug ?? '', view.chosen.join()];
    if (slug !== seen.slug) {
      fold();
      if (text().trim() && !isSent()) kept.set(seen.slug, [text(), stood]);
      seen.slug = slug;
      const [words, before] = kept.get(slug) ?? ['', null];
      put(words);
      stood = before;
      aside = '';
      kept.delete(slug);
      if (open) table.start(open);
    }
    if (chosen === seen.chosen) return;
    seen.chosen = chosen;
    const left = about.filter((id) => open?.items.some(({ variants }) => variants.some((one) => one.id === id && isShown(one, view.rejected))));
    // Nobody chose anything: what is missing was taken away, e.g. in another window.
    const isTaken = isOpen && about.length > 0 && left.join() === chosen;
    if (!isTaken) { about = []; together = false; }
    if ((isSent() && !isTaken) || !text().trim()) fold();
  }

  /** The board's own sentence is the one that stands here. */
  function share(): void { if (isBatch() && store.get().project?.writer) store.setBoard({ template: text() }); }

  function many(items?: Id[]): void {
    const state = store.get();
    if (!state.open) return;
    follow(state);
    table.start(state.open, items);
    const { template } = state.open.board;
    if (text().trim() && !isSent() && !isBatch()) aside = text();
    put(hasMark(template) ? template : DEFAULT_TEMPLATE);
    share();
    unfold(!isTouch());
    table.show();
  }

  async function send(): Promise<void> {
    const { open, project } = store.get();
    if (busy || !open || !project?.writer) return;
    share();
    const ask = askNow(store.get());
    if (!text().trim() || store.planRequest(ask).problem) return;
    busy = true;
    work = { ask, text: text(), before: new Set(open.requests.map(({ id }) => id)) };
    draw();
    try { await act.ask(ask); } finally { busy = false; work = null; draw(); }
  }

  const madeOf = ({ requests, elsewhere }: BoardFull, { before }: Work) => requests.find(({ id }) => !before.has(id) && !elsewhere.includes(id))?.id;
  /** The request stands, also when its line cannot be handed over: asked for once more, everything would be drawn twice. Words typed meanwhile stay. */
  function made({ ask, text: asked }: Work, open: BoardFull, request: Id): void {
    work = null;
    if (aside === asked) aside = '';
    if (text() !== asked) return;
    if (ask.kind === 'again') {
      const isAboutThem = idsOf(foundIn(store.get())).join() === ask.pictures.join();
      if (isOpen && isAboutThem) sent = request; else back();
      return;
    }
    back();
    table.start(open);
    fold();
  }

  const takesCells = () => !field.input.readOnly && (isBatch() || !text().trim());
  listenToPrompt(desk, { el, input: field.input, isOpen: () => isOpen, fold, send: () => { if (!isSent()) void send(); }, isSent, takesCells });

  return {
    el, fold, many, isOpen: () => isOpen,
    open(next) {
      const state = store.get();
      if (!state.open) return;
      follow(state);
      // Whoever wants something of these pictures does not want the list that stands here.
      if (next !== undefined || isSent() || (isBatch() && foundIn(state).length)) put(next ?? '');
      share();
      unfold();
    },
    update(state) {
      const { open } = state;
      follow(state);
      const request = work && open && madeOf(open, work);
      if (request) made(work!, open!, request);
      if (open && isBatch() && hasMark(open.board.template)) {
        // Changed in another window. It stands from now on, and is shown when nobody is typing here.
        if (open.board.template !== text()) stood = null;
        field.set(open.board.template);
      }
      draw();
    },
  };
}
