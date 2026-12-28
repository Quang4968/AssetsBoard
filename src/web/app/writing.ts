/** The AIs that write what a picture is drawn from: who can be asked, what is lent to them, and what they answer. */
import { same } from '../../core/same.ts';
import type { Id, Keyed, Local, Store } from '../../shared/types.ts';
import { ApiError, type Connection } from './api.ts';
import type { Edits } from './edits.ts';
import type { Saving } from './saving.ts';
import type { State } from './state.ts';

export type Writing = Pick<Store, 'lookAtWriters' | 'write' | 'editNotes' | 'keepKey' | 'useWay' | 'lookAtLocal' | 'stepTo' | 'lend' | 'bringLore' | 'dropLore'>;

export function createWriting({ state, saving, edits, api }: { state: State; saving: Saving; edits: Edits; api: Connection }): Writing {
  /** The saver tells the person when that fails. */
  const settle = () => saving.flush().catch(() => undefined);
  const lookAtLore = async () => state.set({ lore: await api.lore() });
  /** So many steps were taken. A look that began before the last one says how it was, and not how it is. */
  let steps = 0;
  /** Whoever watches it looks every second or two. The page is only drawn anew when something is another now. */
  const knows = (id: Keyed, local: Local) => { const { locals } = state.get(); if (!same(locals[id], local)) state.set({ locals: { ...locals, [id]: local } }); };
  return {
    async lookAtWriters() {
      const [writers, lore] = await Promise.all([api.writers(), api.lore()]);
      state.set({ writers, lore });
    },
    async write(by, wish, terms, signal) {
      const { slug } = state.demand();
      // The server reads the items from their files.
      await saving.flush();
      const came = await api.write(slug, by, wish, terms, signal);
      // Somebody may have written a note by hand meanwhile, and nobody has told this page yet.
      if (came.kind === 'notes') { saving.reread(true); await settle(); }
      return came;
    },
    // At once, so that nobody writes there in between.
    editNotes(notes) { edits.editNotes(notes); void settle(); },
    async keepKey(id, key) { state.set({ writers: await api.keepKey(id, key) }); },
    async useWay(id, way) { state.set({ writers: await api.useWay(id, way) }); },
    async lookAtLocal(id) { const before = steps; const local = await api.local(id); if (steps === before) knows(id, local); },
    async stepTo(id, step) { const local = await api.stepTo(id, step); steps++; knows(id, local); },
    async lend(ids) {
      const on = new Set<Id>(ids);
      const { lore } = state.get();
      state.set({ lore: lore?.map((one) => (one.isOn === on.has(one.id) ? one : { ...one, isOn: on.has(one.id) })) ?? null });
      try { await api.lend(ids); } catch (error) { await lookAtLore().catch(() => { state.set({ lore }); }); throw error; }
    },
    async bringLore(file) {
      try { await api.bringLore(file.name, file); } catch (error) { throw new ApiError((error as ApiError).status, `${file.name}: ${(error as Error).message}`, error); }
      finally { await lookAtLore(); }
    },
    async dropLore(id) { await api.dropLore(id); await lookAtLore(); },
  };
}
