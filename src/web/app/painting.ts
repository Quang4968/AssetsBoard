/** ChatGPT on this machine as the one who draws: how it is, what it is asked for, and what of that it draws no more. */
import { coming } from '../../core/request.ts';
import type { AppState, Painter, Store } from '../../shared/types.ts';
import type { Connection } from './api.ts';
import { hasMore, type State } from './state.ts';

export interface Painting extends Pick<Store, 'paint' | 'lookAtPainter' | 'signIn' | 'getApp'> {
  /** The server told how it is. */
  hear(painter: Painter): void;
  /**
   * What the open board waits for is compared with what is being drawn. To be called once all pictures that lay in the inbox are taken in: until then one
   * that is drawn already still looks like one that waits.
   */
  compare(): void;
  stop(): void;
}

/** "ChatGPT đang vẽ, còn 6 ảnh", or why nothing goes on for now. Null while it draws nothing. */
function telling({ open, painter }: Pick<AppState, 'open' | 'painter'>): string | null {
  const drawing = new Set(painter?.drawing);
  if (!drawing.size) return null;
  if (painter!.waits) return painter!.waits;
  const here = open ? coming(open).filter(({ shot }) => drawing.has(shot.file)).length : 0;
  return here ? `ChatGPT đang vẽ, còn ${here} ảnh` : 'ChatGPT đang vẽ cho board khác';
}

export function createPainting({ state, api }: { state: State; api: Connection }): Painting {
  let seen: Pick<AppState, 'open' | 'painter'> = { open: null, painter: null };
  let looked = -Infinity;
  const deaf = state.subscribe(({ open, painter, left }) => {
    // Asked for again, given up, or here by now.
    const still = left.filter((id) => open?.requests.some((one) => one.id === id && hasMore(open, one)));
    if (still.length !== left.length) state.set({ left: still });
    if (open === seen.open && painter === seen.painter) return;
    seen = { open, painter };
    state.working('painter', telling(seen));
  });
  const hear = (painter: Painter) => state.set({ painter });

  function compare(): void {
    const { open, painter } = state.get();
    if (!open || !painter) return;
    const drawing = new Set(painter.drawing);
    const isLeft = (shots: { file: string; state: string }[]) => shots.some((shot) => shot.state === 'waiting' && !drawing.has(shot.file));
    const left = open.requests.filter((one) => one.by && !open.elsewhere.includes(one.id) && isLeft(one.shots) && hasMore(open, one)).map(({ id }) => id);
    state.set({ left });
  }

  return {
    hear, compare, stop: deaf,
    async paint(ids) {
      const { open, painter, left } = state.get();
      if (!open || !painter) return;
      state.set({ left: left.filter((id) => !ids.includes(id)) });
      // Nobody draws them then, and the person has to know that also when this word about it is gone.
      try { hear(await api.draw(open.slug, ids, painter.pays)); } catch (error) { compare(); throw error; }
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
