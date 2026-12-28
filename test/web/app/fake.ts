/** The page of the store tests: the picture worker, the host and the browser around it. The project it works on is in dev/web/world.ts. */
import { afterEach } from 'node:test';
import type { Cut, Host, HostMessage, HostStart, Id, PageMessage, Pictures } from '../../../src/shared/types.ts';
import { createStore } from '../../../src/web/app/store.ts';
import { NOW, type World } from '../../../dev/web/world.ts';

export * from '../../../dev/web/world.ts';

/** Lets everything that waits only for promises, or for a file in memory, run to its end. */
export async function settle(rounds = 30): Promise<void> { for (let n = 0; n < rounds; n++) await new Promise((done) => { setImmediate(done); }); }

/** What the browser keeps, emptied by every call. */
export function freshStorage(): void {
  for (const name of ['sessionStorage', 'localStorage']) {
    const kept = new Map<string, string>();
    const value = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, text: string) => { kept.set(key, text); } };
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
}
freshStorage();

/** A picture is a text with one sign per cell: `x` a thing, `.` nothing, and a `?` at the end when the cut is uncertain. */
export const pictures: Pictures = {
  async takeIn(picture, columns, rows, used) {
    const text = await picture.text();
    if (text === 'broken') throw new Error('File ảnh bị hỏng.');
    const cut = (cell: number): Cut => ({ png: new Blob([`${text} ${cell}`]), thumb: new Blob([`small ${text} ${cell}`]), width: 300 + cell, height: 200 });
    const cuts = Array.from({ length: columns * rows }, (_, cell) => (cell < used && text[cell] === 'x' ? cut(cell) : null));
    return { cuts, transparent: true, check: text.endsWith('?') };
  },
  async normalise(picture, longest) {
    const text = await picture.text();
    if (text === 'broken') throw new Error('Đây không phải file ảnh.');
    return { png: new Blob([`${text} ${longest}`]), thumb: new Blob([`small ${text}`]), width: longest, height: 100 };
  },
  /** The signs of the text are its pixels. */
  open: async (picture) => { const data = new Uint8ClampedArray(await picture.arrayBuffer()); return { data, width: data.length, height: 1 }; },
  cut: async (picture, { left, top, right, bottom }) =>
    ({ png: new Blob([`${await picture.text()} ${left},${top},${right},${bottom}`]), thumb: new Blob(['small']), width: right - left, height: bottom - top }),
  finish: async ({ data, width, height }, whole = false) => ({ png: new Blob([`${new TextDecoder().decode(data)} ${whole ? 'whole' : 'trimmed'}`]), thumb: new Blob(['small']), width, height }),
  /** The part comes behind the original. A picture that says `other` does not fit. */
  graft: async (original, came, inside) => {
    const [old, next, part] = await Promise.all([original.text(), came.text(), inside.text()]) as [string, string, string];
    return next.includes('other') ? null : { png: new Blob([`${old} + ${next} in ${part}`]), thumb: new Blob(['small']), width: old.length, height: 1 };
  },
  exportPicture: async (png, { size, square, margin }) => new Blob([`${await png.text()} ${size} ${square} ${margin}`]),
  /** The text itself stands for its pixels: the same text gets the same letters. One sign alone is too small. */
  sample: async (picture, longest) => {
    const text = await picture.text();
    if (text === 'broken') throw new Error('Đây không phải file ảnh.');
    const mark = [...text].reduce((sum, sign) => (sum * 31 + sign.charCodeAt(0)) % 0xffffffff, 7).toString(16).padStart(20, '0');
    return text.length < 2 ? null : { png: new Blob([`${text} ${longest}`]), mark };
  },
  contact: async (pictures) => {
    const all = await Promise.all(pictures.map((one) => one.text()));
    if (all.includes('broken')) throw new Error('Đây không phải file ảnh.');
    return new Blob([all.join('|')]);
  },
  overview: async (entries, title) => new Blob([[title, ...entries.map(({ label, width, height }) => `${label} ${width}x${height}`)].join('\n')]),
};

/** `renewed`: how often the page wanted to be loaded anew. */
export interface FakeHost extends Host { posted: PageMessage[]; renewed: number; say(message: HostMessage): void }

export function host(start: Partial<HostStart> = {}): FakeHost {
  const listeners = new Set<(message: HostMessage) => void>();
  const posted: PageMessage[] = [];
  return {
    start: { token: 't', ...start }, can: { askAgent: false, reveal: false }, posted, renewed: 0,
    post(message) { posted.push(message); },
    listen(on) { listeners.add(on); return () => { listeners.delete(on); }; },
    renew() { this.renewed++; },
    say(message) { for (const on of listeners) on(message); },
  };
}

/** A browser around the page, as far as the store looks at it. To be there before the page is. It ends with the test. */
export function browser() {
  const sight = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const frame = new EventTarget();
  Object.defineProperty(globalThis, 'document', { value: sight, configurable: true });
  Object.defineProperty(globalThis, 'window', { value: frame, configurable: true });
  return {
    see(state: 'visible' | 'hidden') { sight.visibilityState = state; sight.dispatchEvent(new Event('visibilitychange')); },
    /** Whether the browser would ask before it closes the page. */
    leave() { const event = new Event('beforeunload', { cancelable: true }); frame.dispatchEvent(event); return event.defaultPrevented; },
    /** The page is gone in a moment. */
    close() { frame.dispatchEvent(new Event('pagehide')); },
  };
}

const stops: (() => void)[] = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  for (const name of ['document', 'window']) Reflect.deleteProperty(globalThis, name);
  freshStorage();
});

export interface Options { start?: Partial<HostStart>; work?: Partial<Pictures>; frame?: FakeHost }

/** A page on this project that has not started yet. It ends with the test. */
export function page(disk: World, { start, work, frame = host(start) }: Options = {}) {
  const store = createStore({ api: disk.api(), pictures: { ...pictures, ...work }, host: frame, now: () => NOW });
  stops.push(store.stop);
  const { get } = store;
  return {
    disk, store, frame,
    row: (id: Id) => get().open?.items.find((one) => one.id === id),
    texts: () => get().notices.map(({ text }) => text),
    /** The state of each shot, with the reason when there is one. */
    shots: () => get().open!.requests.flatMap(({ shots }) => shots.map(({ state, reason }) => (reason ? `${state}: ${reason}` : state))),
  };
}

/** The same, started and at rest. The log begins after that. */
export async function open(disk: World, options?: Options) {
  const one = page(disk, options);
  await one.store.start();
  await settle();
  disk.log.length = 0;
  return one;
}

/** The project as a window sees it that may only look, because another server writes it. */
export function reader(disk: World): World {
  const only = <T extends object>(what: T): T => ('writer' in what ? { ...what, writer: false } : what);
  return {
    ...disk,
    api() {
      const api = disk.api();
      return { ...api, project: async () => only(await api.project()), events: (listen, lost) => api.events((event) => listen(only(event)), lost) };
    },
  };
}

/** The agent leaves a file and the server tells the page. */
export async function bring(disk: World, file: string, content: string, slug = 'a'): Promise<void> {
  disk.emit({ type: 'inbox', slug, file: disk.drop(slug, file, content) });
  await settle();
}

/** Somebody else changes files, e.g. by a pull, and the server tells the page. */
export async function outside(disk: World, change: () => void, slug = 'a'): Promise<void> {
  change();
  disk.emit({ type: 'changed', slug });
  await settle();
}
