/** Small controls of the bar and of the right side. Each keeps its element, so that a hand on it is never disturbed. */
import { h, setText } from '../app/dom.ts';

export interface Control<T> { el: HTMLElement; set(value: T): void }

export interface Range { label: string; min: number; max: number; unit?: string }
/**
 * `on` hears of every move, `done` when the hand lets go. With the mouse that can be twice: a slider that comes back to where it was taken says no
 * "change".
 */
export function slider({ label, min, max, unit = '' }: Range, on: (value: number) => void, done?: () => void): Control<number> & { input: HTMLInputElement } {
  const out = h('output', { class: 'muted small' });
  const say = (value: number) => setText(out, `${value}${unit}`);
  const input = h('input', {
    type: 'range', min, max, 'aria-label': label, oninput: () => { say(input.valueAsNumber); on(input.valueAsNumber); },
    onchange: done, onpointerup: done, onpointercancel: done,
  });
  return { el: h('label', { class: 'edit-range' }, h('span', null, label), input, out), input, set(value) { if (input.valueAsNumber !== value) input.value = String(value); say(value); } };
}

export function tick(label: string, on: (isOn: boolean) => void): Control<boolean> {
  const box = h('input', { type: 'checkbox', onchange: () => on(box.checked) });
  return { el: h('label', { class: 'edit-tick' }, box, label), set(value) { box.checked = value; } };
}

export const button = (label: string, onclick: () => void, title?: string): HTMLButtonElement => h('button', { type: 'button', class: 'btn small', title, onclick }, label);

/** Words in a bar that say what to do. */
export const hint = (text = ''): Control<string> => { const el = h('span', { class: 'muted small' }, text); return { el, set: (next) => setText(el, next) }; };

/** Any colour, through the window of the browser. */
export function colourField(on: (colour: string) => void): Control<string> {
  const input = h('input', { type: 'color', title: 'Màu đang dùng', 'aria-label': 'Màu đang dùng', oninput: () => on(input.value) });
  return { el: h('label', { class: 'edit-colour' }, input), set(value) { if (input.value !== value) input.value = value; } };
}

/** One of several, as the browser shows it: a menu of the page would lie under the window. */
export function choice(label: string, on: (at: number) => void): { el: HTMLElement; set(names: string[], at: number): void } {
  const list = h('select', { class: 'dd', 'aria-label': label, onchange: () => on(list.selectedIndex) });
  let drawn = '';
  return {
    el: h('label', { class: 'edit-choice' }, h('span', { class: 'muted small' }, label), list),
    set(names, at) {
      if (names.join('\n') !== drawn) { drawn = names.join('\n'); list.replaceChildren(...names.map((name) => h('option', null, name))); }
      list.selectedIndex = at;
    },
  };
}

/** Buttons of which one holds are one stop for the Tab key. From there the arrows go on to the next one and press it. */
export function group(el: HTMLElement, buttons: readonly HTMLButtonElement[]): { mark(at: number): void } {
  el.addEventListener('keydown', (event) => {
    const at = buttons.indexOf(event.target as HTMLButtonElement);
    const to = { ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: 0, End: -1 }[event.key];
    if (at < 0 || to === undefined || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    event.stopPropagation();
    const next = buttons.at(to % buttons.length)!;
    next.focus();
    next.click();
  });
  return {
    mark(at) { for (const [n, one] of buttons.entries()) { one.setAttribute('aria-pressed', String(n === at)); one.tabIndex = n === at ? 0 : -1; } },
  };
}
