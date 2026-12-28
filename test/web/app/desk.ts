/** What the tests of the actions share: the desk of a page whose canvas and box only take note, and as much of a browser as a window needs. */
import { afterEach } from 'node:test';
import { tilesOf } from '../../../src/core/places.ts';
import type { Item, Request } from '../../../src/shared/types.ts';
import { createActions } from '../../../src/web/app/actions.ts';
import type { Desk } from '../../../src/web/app/desk.ts';
import { host, open, settle, style, variant, world, type World } from './fake.ts';

const undos: (() => void)[] = [];
afterEach(() => { for (const undo of undos.splice(0)) undo(); });
/** Puts something of a browser in place for one test. */
export function browser(name: string, value: unknown): void {
  const old = Object.getOwnPropertyDescriptor(globalThis, name);
  undos.push(() => { if (old) Object.defineProperty(globalThis, name, old); else Reflect.deleteProperty(globalThis, name); });
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}

/** As much of an element as the window that asks for an item looks at. */
export class Thing extends EventTarget {
  dataset = {}; style = {}; value = ''; textContent = ''; hidden = false; id = ''; offsetHeight = 0;
  children: Thing[] = [];
  parent: Thing | null = null;
  append(...all: (Thing | string)[]) { for (const one of all) if (one instanceof Thing) this.insertBefore(one, null); else this.textContent += one; }
  insertBefore(one: Thing, before: Thing | null) {
    one.remove();
    this.children.splice(before ? this.children.indexOf(before) : this.children.length, 0, one);
    one.parent = this;
  }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((one) => one !== this); this.parent = null; }
  get firstElementChild() { return this.children[0] ?? null; }
  get nextElementSibling() { const all = this.parent?.children ?? []; return all[all.indexOf(this) + 1] ?? null; }
  setAttribute() {}
  toggleAttribute() {}
  scrollIntoView() {}
  focus() {}
  showModal() {}
  close() { this.dispatchEvent(new Event('close')); }
  /** All that is in it, from top to bottom. */
  inside(): Thing[] { return this.children.flatMap((one) => [one, ...one.inside()]); }
}

/**
 * The desk of a page. `asked`: what was asked of the canvas and the box, in order. `lines`: what went to the chat. `words`: what the window
 * says that asks something, nothing when there is none; `press` clicks the line or button with these words.
 */
export async function deskOn(disk: World) {
  const frame = host();
  frame.can = { askAgent: true, reveal: false };
  const page = await open(disk, { frame });
  const { store } = page;
  const asked: unknown[][] = [];
  const note = (what: string) => (...args: unknown[]) => { asked.push([what, ...args]); };
  const parts = { canvas: { look: note('look'), reveal: note('reveal'), makeRoom(made: string[]) { const does = store.get().open?.board.order !== 'own'; if (does) asked.push(['makeRoom', made]); return does; } }, crop: { isOn: () => false }, prompt: { open: note('open'), many: note('many'), isOpen: () => false }, room: () => 'wide' };
  const root = new Thing();
  const act = createActions({ store, root, ...parts } as unknown as Desk);
  return {
    ...page, act, asked,
    said: () => store.get().notices.map(({ text, undoes, offersAll }) => `${text}${undoes ? ' [undo]' : ''}${offersAll ? ' [all]' : ''}`),
    states: () => store.get().open!.items.flatMap(({ variants }) => variants.map(({ id, state }) => `${id} ${state}`)).join(', '),
    lines: () => frame.posted.flatMap((message) => (message.type === 'askAgent' ? [message.text] : [])),
    tiles: () => tilesOf(store.get().open!),
    words: () => root.inside().map(({ textContent }) => textContent).filter(Boolean),
    async press(text: string) {
      const one = root.inside().find(({ textContent }) => textContent === text)!;
      // A line of the list holds its words in a part of its own.
      for (const at of [one, one.parent!]) at.dispatchEvent(new Event('click'));
      await settle();
    },
  };
}
export const picked = (id: string) => variant(id, { state: 'picked', slot: 1 });
export const board = (items: Item[], requests: Request[] = [], more: { variants?: number; styleId?: string } = {}) =>
  world([{ slug: 'a', items, requests, board: { variants: 1, ...more } }, { slug: 'b' }], [style('mem')]);
export const files = (...names: string[]) => names.map((name) => new File([name], name));
