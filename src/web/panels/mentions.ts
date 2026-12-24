/** The list that `@` opens over the box: the pictures of the board, found by what is typed behind it. And the keys that take a whole name away again. */
import type { Id } from '../../shared/types.ts';
import { h, keyed, setText, type Part } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import type { MarkField } from './marks.ts';
import { choicesOf, fitting, queryAt, type Choice, type Names, type Query } from './names.ts';
import { isHalfWord } from './prompthands.ts';

export interface Mentions {
  /** The text, the board or the window is another one. `isWritten`: a hand wrote something in the field. Only that opens the list. */
  follow(isWritten: boolean): void;
  close(): void;
}

/** Height of a line, and what is above the first and below the last one, as in prompt.css. */
const LINE = 38;
const PAD = 6;
const FRAME = 2;
const TALLEST = 230;
/** With less than so many lines in sight it goes where there is more room. */
const FEW = 3;
/** So many lines more than can be seen are drawn, above and below. */
const SPARE = 3;
/** Away from what it belongs to, and from the edge of the page. The names stand under the letters of the field. */
const GAP = 6;
const EDGE = 8;
const ASIDE = 11;
/** No blank goes between a name and one of these. */
const CLINGS = /[,.;:!?)\]]/;

const idOf = (picture: Id): string => `mention-${picture}`;

/** `box`: the element that the list comes to lie over. */
export function mentionList(desk: Desk, box: HTMLElement, field: MarkField, names: Names): Mentions {
  const { store, root } = desk;
  const { input } = field;
  /** What is being looked for, null while nobody is. */
  let query: Query | null = null;
  let list: Choice[] = [];
  let at = 0;
  /** The picture the person went to in the list. As long as there is none, the one that fits best is the one to take. */
  let own: Id | null = null;
  /** Where the `@` stands whose list was put away with Escape. */
  let shut = -1;
  /** The name that was written just now, with its blank. Null as soon as something else is typed. */
  let written: { from: number; to: number } | null = null;

  const line = ({ one: { id } }: { one: Choice }): Part<{ one: Choice; n: number }> => {
    const picture = h('img', { alt: '', draggable: 'false' });
    const [name, apart, version] = [h('span', { class: 'cut' }), h('span'), h('span', { class: 'mention-version' })];
    const called = h('span', { class: 'mention-called grow' }, name, apart);
    const el = h('li', { role: 'option', id: idOf(id), onclick: () => take(id) }, picture, called, version);
    return {
      el,
      update({ one, n }) {
        const src = store.api.pictureUrl(store.get().open!.slug, 'thumbs', one.file);
        if (picture.getAttribute('src') !== src) picture.src = src;
        setText(name, one.called.slice(0, one.called.length - one.apart.length));
        setText(apart, one.apart);
        called.title = one.called;
        setText(version, `bản ${one.version}`);
        el.style.top = `${PAD + n * LINE}px`;
        el.setAttribute('aria-selected', String(n === at));
        el.setAttribute('aria-posinset', String(n + 1));
        el.setAttribute('aria-setsize', String(list.length));
      },
    };
  };
  /** Only what can be seen. The line to take is always among them: a screen reader is sent to it. */
  const draw = () => {
    const first = Math.floor(el.scrollTop / LINE) - SPARE;
    const last = Math.ceil((el.scrollTop + el.clientHeight) / LINE) + SPARE;
    keyed(el, list.map((one, n) => ({ one, n })).filter(({ n }) => n === at || (n >= first && n <= last)), ({ one }) => one.id, line);
  };
  // A press in it leaves the keyboard in the text.
  const el = h('ul', {
    class: 'mentions', id: 'mentions', role: 'listbox', 'aria-label': 'Ảnh để nhắc tới', hidden: true,
    onscroll: draw, onmousedown: (event: Event) => event.preventDefault(),
  });
  for (const [name, value] of [['aria-autocomplete', 'list'], ['aria-haspopup', 'listbox']] as const) input.setAttribute(name, value);

  const hide = () => {
    el.hidden = true;
    for (const name of ['aria-controls', 'aria-activedescendant']) input.removeAttribute(name);
  };
  const close = () => { query = null; hide(); };

  /** Over the text. In a low window over or under the line that is being typed, wherever a few names can be seen. */
  function place({ from }: Query): void {
    const page = root.getBoundingClientRect();
    const [text, typed] = [field.el.getBoundingClientRect(), field.placeOf(from)];
    const over = (edge: number) => ({ room: edge - GAP - EDGE - page.top, top: (tall: number) => edge - GAP - tall });
    const under = { room: page.bottom - EDGE - GAP - typed.bottom, top: () => typed.bottom + GAP };
    const places = [over(text.top), over(typed.top), under];
    const wish = (lines: number) => lines * LINE + 2 * PAD + FRAME;
    const best = places.find(({ room }) => room >= wish(Math.min(list.length, FEW))) ?? places.toSorted((a, b) => b.room - a.room)[0]!;
    const tall = Math.min(wish(list.length), TALLEST, best.room);
    el.style.height = `${tall}px`;
    el.style.top = `${best.top(tall) - page.top}px`;
    el.style.left = `${Math.max(EDGE, Math.min(text.left - page.left + ASIDE, page.width - EDGE - el.offsetWidth))}px`;
  }

  /** The line to take comes into sight. */
  function reach(): void {
    const room = el.clientHeight - 2 * PAD;
    el.scrollTop = Math.min(at * LINE, Math.max(el.scrollTop, (at + 1) * LINE - room));
    draw();
    input.setAttribute('aria-activedescendant', idOf(list[at]!.id));
  }

  function follow(isWritten: boolean): void {
    const { value, selectionStart: caret, selectionEnd: end, readOnly } = input;
    if (value[shut] !== '@') shut = -1;
    if (!isWritten && !query) return;
    const namings = names.find(value);
    const next = caret === end && !readOnly && document.activeElement === input ? queryAt(value, caret, namings) : null;
    if (next?.from !== shut) shut = -1;
    if (isWritten || query?.typed !== next?.typed) own = null;
    query = shut < 0 ? next : null;
    if (!query) { hide(); return; }
    const { open, view } = store.get();
    const found = fitting(choicesOf(open!, names.labels(), view.chosen), query.typed);
    list = found.list;
    const mine = list.findIndex(({ id }) => id === own);
    at = mine >= 0 ? mine : found.at;
    // The only one that fits stands there already.
    const isWhole = list.length === 1 && namings.some(({ id, from, to }) => id === list[0]!.id && from === next!.from && to === caret);
    if (!list.length || isWhole) { hide(); return; }
    if (!el.isConnected) box.after(el);
    el.hidden = false;
    el.style.setProperty('--lines', String(list.length));
    input.setAttribute('aria-controls', el.id);
    place(query);
    reach();
  }

  /** Writes the name in the place of what was typed. What stands behind it goes on after a blank. */
  function take(id: Id): void {
    const one = list.find((other) => other.id === id);
    if (!query || !one) return;
    const { from, to } = query;
    const { value } = input;
    const end = value[to] === ' ' ? to + 1 : to;
    const name = `@${one.label}${CLINGS.test(value.charAt(to)) ? '' : ' '}`;
    // The same name may stand there for a picture whose item was called so before: that one goes by its new name from now on.
    const [head, tail] = [value.slice(0, from), value.slice(end)].map((part) => names.spoken(names.stored(part))) as [string, string];
    names.learn(one.label, id);
    if (head + tail === value.slice(0, from) + value.slice(end)) field.write(from, end, name); else field.write(0, value.length, head + name + tail);
    const caret = head.length + name.length;
    if (input.selectionEnd !== caret) input.setSelectionRange(caret, caret);
    // Right behind a whole name others may still fit. This one was chosen.
    close();
    written = { from: head.length, to: caret };
  }

  /** Takes a whole name away when the caret is right behind it, or behind the blank that was just written with it. With Delete the one before which it is. */
  function erase(key: string): boolean {
    const { value, selectionStart: caret, selectionEnd: end, readOnly } = input;
    const isBack = key === 'Backspace';
    if (caret !== end || readOnly || !(isBack || key === 'Delete')) return false;
    const isNew = isBack && written?.to === caret;
    const name = isNew ? written : names.find(value).find(({ from, to }) => (isBack ? to : from) === caret);
    if (name) field.write(name.from, name.to, '');
    return Boolean(name);
  }

  /** True when the key was for the list. */
  function hears({ key, repeat }: KeyboardEvent): boolean {
    const step = { ArrowDown: 1, ArrowUp: -1 }[key];
    if (step) { at = (at + step + list.length) % list.length; own = list[at]!.id; reach(); }
    else if (key === 'Enter' || key === 'Tab') { if (!repeat) take(list[at]!.id); }
    else if (key === 'Escape') { shut = query!.from; close(); }
    else return false;
    return true;
  }
  input.addEventListener('keydown', (event) => {
    if (isHalfWord(event) || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (el.hidden ? !erase(event.key) : !hears(event)) return;
    event.preventDefault();
    event.stopPropagation();
  });
  // A comma that is typed right behind a new name takes the place of the blank that came with it.
  input.addEventListener('beforeinput', ({ data }) => {
    const { selectionStart: caret, selectionEnd: end } = input;
    if (written?.to === caret && caret === end && input.value[caret - 1] === ' ' && data?.length === 1 && CLINGS.test(data)) input.setSelectionRange(caret - 1, caret);
  });
  input.addEventListener('input', () => { written = null; });
  input.addEventListener('blur', close);
  document.addEventListener('pointerdown', ({ target }) => { if (query && !el.contains(target as Node) && target !== input) close(); }, { capture: true });
  // The caret went elsewhere, and no letter was typed.
  document.addEventListener('selectionchange', () => { if (query && (input.selectionStart !== query.to || input.selectionEnd !== query.to)) close(); });
  window.addEventListener('resize', () => follow(false));
  return { follow, close };
}
