/** ChatGPT on this machine as the one who draws: how it is, what it is asked for, and what of that it draws no more. */
import { coming } from '../../core/request.ts';
import type { AppState, Id, Painter, Request, Store } from '../../shared/types.ts';
import type { Connection } from './api.ts';
import { hasMore, type State } from './state.ts';

export interface Painting extends Pick<Store, 'paint' | 'lookAtPainter' | 'signIn' | 'getApp'> {
  /** The server told how it is. */
  hear(painter: Painter): void;
  /** These are about to be handed to it with `paint`: until then nobody draws them, and that is no news. */
  expect(ids: Id[]): void;
  /**
   * What the open board waits for is compared with what is being drawn. To be called once all pictures that lay in the inbox are taken in: until then one
   * that is drawn already still looks like one that waits.
   */
  compare(): void;
  stop(): void;
}

type Seen = Pick<AppState, 'open' | 'painter' | 'connected'>;

/** "ChatGPT đang vẽ, còn 6 ảnh", or why nothing goes on for now. Null while it draws nothing, and while nobody can say. */
function telling({ open, painter, connected }: Seen): string | null {
  const drawing = new Set(painter?.drawing);
  if (!drawing.size || !connected) return null;
  if (painter!.waits) return painter!.waits;
  const here = open ? coming(open).filter(({ shot }) => drawing.has(shot.file)).length : 0;
  return here ? `ChatGPT đang vẽ, còn ${here} ảnh` : 'ChatGPT đang vẽ cho board khác';
}

export function createPainting({ state, api }: { state: State; api: Connection }): Painting {
  let seen: Seen = { open: null, painter: null, connected: true };
  let looked = -Infinity;
  /** Requests that nobody draws. One that is given up stays in here: an undo may bring it back. */
  const dropped = new Set<Id>();
  const expected = new Set<Id>();

  const idle = ({ shots }: Request, { drawing }: Painter): boolean => shots.some(({ state: its, file }) => its === 'waiting' && !drawing.includes(file));
  const isOurs = ({ by, id }: Request): boolean => by === 'chatgpt' && !state.get().open!.elsewhere.includes(id);

  /** Those of them that the person may want to go on with. */
  function settle(): void {
    const { open, painter, left } = state.get();
    const next = open && painter ? open.requests.filter((one) => dropped.has(one.id) && isOurs(one) && hasMore(open, one) && idle(one, painter)).map(({ id }) => id) : [];
    if (next.join() !== left.join()) state.set({ left: next });
  }

  const deaf = state.subscribe(({ open, painter, connected }) => {
    if (open === seen.open && painter === seen.painter && connected === seen.connected) return;
    seen = { open, painter, connected };
    // Taken back before it was handed over: whoever makes it anew has to hand it over as well.
    for (const id of expected) if (open?.requests.some((one) => one.id === id && !one.shots.some(({ state: its }) => its === 'waiting'))) { expected.delete(id); dropped.add(id); }
    settle();
    state.working('painter', telling(seen));
  });
  const hear = (painter: Painter) => state.set({ painter });

  return {
    hear, stop: deaf,
    expect(ids) { for (const id of ids) { expected.add(id); dropped.delete(id); } settle(); },
    compare() {
      const { open, painter } = state.get();
      if (!open || !painter) return;
      for (const one of open.requests) if (isOurs(one) && !expected.has(one.id)) { if (idle(one, painter)) dropped.add(one.id); else dropped.delete(one.id); }
      settle();
    },
    async paint(ids, terms) {
      const { open } = state.get();
      if (!open) return;
      // Nobody draws them when this fails, and the person has to know that also when this word about it is gone.
      try { hear(await api.draw(open.slug, ids, terms)); } catch (error) { for (const id of ids) dropped.add(id); throw error; } finally { for (const id of ids) expected.delete(id); settle(); }
    },
    async lookAtPainter(within = 0) {
      if (performance.now() - looked < within) return;
      hear(await api.painter());
      looked = performance.now();
    },
    async signIn() { hear(await api.signIn()); },
    getApp: api.getApp,
  };
}
