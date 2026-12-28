/** Windows of the real page on real servers, without a browser: the store with the api that it uses there, and what a browser gives them. */
import type { TestContext } from 'node:test';
import type { Id, Pictures, Spot } from '../../src/shared/types.ts';
import { createApi } from '../../src/web/app/api.ts';
import { createStore } from '../../src/web/app/store.ts';
import { createKeys } from '../../src/server/keys.ts';
import type { RunningServer } from '../../src/server/server.ts';
import { host } from '../web/app/fake.ts';
import { later, png } from './help.ts';

/** The address of the server that each key belongs to: a page in a browser has its own, here all of them share one process. */
const homes = new Map<string, string>();
const plain = globalThis.fetch;
globalThis.fetch = (address, options) => {
  if (typeof address !== 'string' || !address.startsWith('/')) return plain(address, options);
  const key = new URLSearchParams(address.split('?')[1]).get('k') ?? new Headers(options?.headers).get('authorization')?.slice('Bearer '.length) ?? '';
  return plain(homes.get(key) + address, options);
};

/** As much of a browser's EventSource as the page looks at. */
class Line {
  static readonly CLOSED = 2;
  readyState = 0;
  onmessage?: (event: { data: string }) => void;
  onerror?: () => void;
  readonly stop = new AbortController();
  constructor(address: string) { void this.read(address).catch(() => undefined).then(() => { if (this.readyState !== 2) { this.readyState = 2; this.onerror?.(); } }); }
  async read(address: string): Promise<void> {
    const { body } = await fetch(address, { signal: this.stop.signal });
    let text = '';
    for await (const part of body!.pipeThrough(new TextDecoderStream())) {
      const blocks = (text + part).split('\n\n');
      text = blocks.pop()!;
      for (const block of blocks) if (block.startsWith('data: ')) this.onmessage?.({ data: block.slice('data: '.length) });
    }
  }
  close() { this.readyState = 2; this.stop.abort(); }
}
Object.defineProperty(globalThis, 'EventSource', { value: Line, configurable: true });

/** Every cell of a picture holds something. */
const cut = async () => ({ png: new Blob([png() as Uint8Array<ArrayBuffer>]), thumb: new Blob([png() as Uint8Array<ArrayBuffer>]), width: 400, height: 300 });
const pictures: Pictures = {
  async takeIn(_, columns, rows, used) {
    const cuts = await Promise.all(Array.from({ length: columns * rows }, (_, n) => (n < used ? cut() : null)));
    return { cuts, transparent: true, check: false };
  },
  normalise: cut, open: async () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }), cut, finish: cut, graft: cut, exportPicture: async (picture) => picture, overview: async () => (await cut()).png,
  sample: async () => ({ png: (await cut()).png, mark: '0'.repeat(20) }), contact: async () => (await cut()).png,
};

/** Opens a window. It is closed after the test, before its server. */
export async function open(t: TestContext, { origin, token }: RunningServer) {
  for (const key of [token, createKeys(token).readKey]) homes.set(key, origin);
  const store = createStore({ api: createApi(token), pictures, host: host({ token }) });
  later(t, store.stop);
  await store.start();
  return {
    store,
    places: (): Record<Id, Spot> => store.get().open!.layout.places,
    texts: () => store.get().notices.map(({ text }) => text),
  };
}
