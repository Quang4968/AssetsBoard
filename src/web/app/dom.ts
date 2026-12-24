/** Small helpers to build and update the page without a framework. */

export type Child = Node | string | number | null | undefined | false;
type Handler = (event: any) => void;
export type Props = { class?: string; style?: string; title?: string; hidden?: boolean; disabled?: boolean; dataset?: Record<string, string>; [name: string]: unknown };

/** h('button', { class: 'btn', onclick }, 'Lưu'). `on...` are listeners, true/false toggles an attribute, everything else is an attribute. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null) continue;
    if (name.startsWith('on')) el.addEventListener(name.slice(2), value as Handler);
    else if (name === 'dataset') Object.assign(el.dataset, value);
    else if (name === 'value') (el as HTMLInputElement).value = String(value);
    else if (name === 'checked') (el as HTMLInputElement).checked = Boolean(value);
    else if (typeof value === 'boolean' && !name.startsWith('aria-')) el.toggleAttribute(name, value);
    else el.setAttribute(name, String(value));
  }
  el.append(...children.flat().filter((c): c is Node | string | number => c !== null && c !== undefined && c !== false).map((c) => (typeof c === 'number' ? String(c) : c)));
  return el;
}

const PATHS = {
  undo: 'M7 4 3.5 7.5 7 11M4 7.5h7a4 4 0 0 1 0 8H8', redo: 'm11 4 3.5 3.5L11 11M14 7.5H7a4 4 0 0 0 0 8h3', fit: 'M3 6.5V3h3.5M15 6.5V3h-3.5M3 11.5V15h3.5M15 11.5V15h-3.5',
  plus: 'M9 3.5v11M3.5 9h11', search: 'M8 13A5 5 0 1 0 8 3a5 5 0 0 0 0 10ZM11.7 11.7 15 15', close: 'm4.5 4.5 9 9M13.5 4.5l-9 9', check: 'm3.5 9.5 3.5 3.5 7.5-8',
  trash: 'M3.5 5h11M7 5V3h4v2M5 5l.7 10h6.6L13 5M7.5 7.5v5M10.5 7.5v5', copy: 'M6.5 6.5h8v8h-8zM11.5 6.5v-3h-8v8h3', image: 'M3 4h12v10H3zM3 12l3.5-3.5 3 3 2-2L15 13M11.5 7h.01', folder: 'M2.5 5V14h13V6H9L7.5 4h-5z', 
  table: 'M3 4h12v10H3zM3 7.5h12M7 7.5V14', down: 'm5 7 4 4 4-4', left: 'M11 4 6 9l5 5', right: 'm7 4 5 5-5 5', pencil: 'M3.5 14.5 4.5 11 12 3.5l2.5 2.5L7 13.5zM10.5 5 13 7.5',
  refresh: 'M14.5 8A5.5 5.5 0 1 0 14 11.5M14.5 4v4h-4', alert: 'M9 3 2.5 14.5h13zM9 7.5V11M9 12.8h.01', export: 'M9 11V3M6 5.5 9 2.5l3 3M3.5 10v4.5h11V10', eye: 'M2 9s2.5-4.5 7-4.5S16 9 16 9s-2.5 4.5-7 4.5S2 9 2 9ZM9 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  panel: 'M3 3.5h12v11H3zM7 3.5v11', flow: 'M3 7h4v4H3zM11 3h4v4h-4zM11 11h4v4h-4zM7 9h2M9 5v8M9 5h2M9 13h2', help: 'M9 15.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM7.2 7.2a1.8 1.8 0 1 1 2.6 1.6c-.6.3-.8.7-.8 1.4M9 12.5h.01',
  move: 'M3 9h11M10 5l4 4-4 4', board: 'M3 4h12v10H3zM3 7.5h12', backdrop: 'M3 15 15 3M3 9l6-6M9 15l6-6',
  reject: 'M9 15.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM4.5 4.5l9 9', grid: 'M3 3h5v5H3zM10 3h5v5h-5zM3 10h5v5H3zM10 10h5v5h-5z', clock: 'M9 15.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM9 5.5V9l2.5 1.5',
} as const;
export type IconName = keyof typeof PATHS;

export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 18 18');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}

/** A button with an icon only. The label is its tooltip and its name for screen readers. */
export function iconButton(name: IconName, label: string, onclick: Handler, props: Props = {}): HTMLButtonElement {
  return h('button', { type: 'button', class: 'icon-btn', title: label, 'aria-label': label, onclick, ...props }, icon(name));
}

export interface Part<T> { el: Element; update(value: T): void; remove?(): void }
const parts = new WeakMap<Element, Map<string, Part<any>>>();

/** Keeps the children of `parent` in step with `values`: existing parts are updated and moved, never rebuilt. */
export function keyed<T>(parent: Element, values: readonly T[], key: (value: T) => string, make: (value: T) => Part<T>): void {
  let known = parts.get(parent);
  if (!known) parts.set(parent, (known = new Map()));
  const next = new Set(values.map(key));
  for (const [id, part] of known) {
    if (next.has(id)) continue;
    part.remove?.();
    part.el.remove();
    known.delete(id);
  }
  let before: Element | null = null;
  for (const value of values) {
    const id = key(value);
    let part = known.get(id);
    if (!part) known.set(id, (part = make(value)));
    part.update(value);
    const place: Element | null = before ? before.nextElementSibling : parent.firstElementChild;
    if (place !== part.el) parent.insertBefore(part.el, place);
    before = part.el;
  }
}

/** Sets text only when it differs, so a caret or a selection elsewhere stays put. */
export function setText(el: Element, text: string): void { if (el.textContent !== text) el.textContent = text; }
/** Sets an input's value unless the person is typing in it. */
export function setValue(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string): void { if (el.value !== value && document.activeElement !== el) el.value = value; }

/** Is the person writing somewhere? Then keys and pasted text belong to that field. */
export function isWriting(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target.matches('textarea, select, input:not([type="checkbox"], [type="button"], [type="submit"], [type="file"])');
}
export const isWindowOpen = (): boolean => document.querySelector('dialog[open]') !== null;

/**
 * Cells copied from a spreadsheet carry a picture of themselves, a file copied in Finder carries its name: the first is a
 * list of items, the second a picture.
 */
export function isPicture(data: Pick<DataTransfer, 'files' | 'types' | 'getData'>): boolean {
  const text = data.getData('text/plain');
  return data.files.length > 0 && !(text && (text.includes('\t') || data.types.includes('text/html')));
}
