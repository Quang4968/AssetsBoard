/** The library of a style on the page: pictures that are added to it and taken off, the base of the board, and what an AI says about them. */
import { LETTERS } from '../../core/defaults.ts';
import { byName, newLibrary, spread } from '../../core/library.ts';
import { same } from '../../core/merge.ts';
import type { Queue } from '../../core/queue.ts';
import { MAX_REFS, MOST_LIBRARY } from '../../shared/types.ts';
import type { Api, Id, Library, Pictures, Sample, Store, StyleSet } from '../../shared/types.ts';
import { readPicture } from './api.ts';
import { isImage } from './dropped.ts';
import type { Edits } from './edits.ts';
import type { Saving } from './saving.ts';
import { READ_ONLY, refusal, sentence, styleOf, styleWith, type State } from './state.ts';

/** px of the longest side. An example is only looked at for its style. What everything new is drawn from has to keep its details. */
const SAMPLE_SIDE = 512;
const BASE_SIDE = 1024;
/** So many pictures go into the state together. A page that is closed in between loses little: the same folder can be dropped once more. */
const TOGETHER = 20;
const short = (name: string): string => [...name].slice(0, LETTERS.name).join('').trim();
const FULL = `Kho đã đủ ${MOST_LIBRARY} ảnh. Bỏ bớt rồi thêm lại.`;
export const REFS_FULL = `Đã đủ ${MAX_REFS} ảnh luôn đi kèm. Bỏ bớt một ảnh rồi thử lại.`;

export interface LibraryPart extends Pick<Store, 'addSamples' | 'removeSamples' | 'describeSample' | 'alwaysAlong' | 'useBase' | 'bringBase' | 'lookAtLibrary' | 'takeRules'> {
  /** The same as addSamples for somebody who has the turn already: waiting for it once more they would wait for themselves. */
  addNow: Store['addSamples'];
}
/** `inTurn`: the queue of byhand.ts, so that pictures of a style are never added from two sides at once. */
interface Parts { state: State; saving: Saving; edits: Edits; api: Api; pictures: Pictures; inTurn: Queue }

export function createLibrary({ state, saving, edits, api, pictures, inTurn }: Parts): LibraryPart {
  /** The saver tells the person when that fails. */
  const settle = () => saving.flush().catch(() => undefined);
  const libraryOf = (id: Id): Library => state.get().project?.libraries.find((one) => one.id === id) ?? newLibrary(id);
  const isLost = (id: Id, file: string): boolean => state.get().project?.lost[id]?.includes(file) ?? false;

  /** False when nothing changes with that. */
  function put(id: Id, change: (library: Library) => Library): boolean {
    const { project } = state.get();
    if (!project || !styleWith(state.get(), id)) return false;
    const old = libraryOf(id);
    const next = change(old);
    if (same(old, next)) return false;
    const has = project.libraries.some((one) => one.id === id);
    state.set({ project: { ...project, libraries: has ? project.libraries.map((one) => (one.id === id ? next : one)) : [...project.libraries, next] } });
    saving.touch();
    return true;
  }
  function putStyle(id: Id, change: (style: StyleSet) => StyleSet): boolean {
    const { project } = state.get();
    const old = styleWith(state.get(), id);
    const next = old && change(old);
    if (!project || !next || same(old, next)) return false;
    state.set({ project: { ...project, styles: project.styles.map((one) => (one.id === id ? next : one)) } });
    saving.touch();
    return true;
  }
  const withPictures = (library: Library, added: readonly Sample[]): Library => {
    const known = new Set(library.pictures.map(({ file }) => file));
    return { ...library, pictures: [...library.pictures, ...added.filter(({ file }) => !known.has(file))].sort((a, b) => (a.file < b.file ? -1 : 1)) };
  };
  /** Nothing is drawn any more from a picture that is taken off. */
  const without = (library: Library, files: ReadonlySet<string>): Library => ({
    ...library, pictures: library.pictures.filter(({ file }) => !files.has(file)), base: Object.fromEntries(Object.entries(library.base).filter(([, file]) => !files.has(file))),
  });

  /** Puts a file into the folder of the style. */
  async function bring(id: Id, name: string, png: Blob): Promise<void> {
    await api.putRef(id, name, png);
    const { project } = state.get();
    // Nobody tells this page what it has done itself.
    if (project && isLost(id, name)) state.set({ project: { ...project, lost: { ...project.lost, [id]: project.lost[id]!.filter((file) => file !== name) } } });
  }

  const addNow: Store['addSamples'] = async (id, files, signal) => {
    if (!styleWith(state.get(), id) || signal?.aborted) return;
    const images = files.filter(({ file }) => isImage(file));
    if (!images.length) { state.notify('info', 'Trong đó không có ảnh PNG, JPG hay WebP nào.'); return; }
    const has = (name: string): boolean => libraryOf(id).pictures.some(({ file }) => file === name);
    /** One whose file is gone needs no room of its own: it can come back into a full library as well. */
    const misses = (): boolean => libraryOf(id).pictures.some(({ file }) => isLost(id, file));
    const room = Math.max(0, MOST_LIBRARY - libraryOf(id).pictures.length);
    if (!room && !misses()) { state.notify('info', FULL); return; }
    const some = images.length > room ? spreadFirst(images, room) : images;
    // The style first: a folder with pictures alone is no style.
    await settle();
    const came: string[] = [];
    const bad: string[] = [];
    let [waiting, bytes, back, twice, small, failed, left] = [[] as Sample[], 0, 0, 0, 0, 0, 0];
    const show = () => { const next = waiting; waiting = []; if (next.length) put(id, (library) => withPictures(library, next)); };
    const fail = (file: File, error: unknown, count = 1) => { failed += count; bad.push(`${file.name}: ${sentence(error)}`); };
    for (const [at, { file, name }] of some.entries()) {
      if (signal?.aborted) break;
      const isFull = came.length >= room;
      if (isFull && !misses()) { left += some.length - at; break; }
      state.working('library', `Đang thêm ảnh vào kho, còn ${isFull ? some.length - at : Math.min(some.length - at, room - came.length)}`);
      let made: Awaited<ReturnType<Pictures['sample']>>;
      try { made = await pictures.sample(file, SAMPLE_SIDE); } catch (error) { fail(file, error); continue; }
      if (!made) { small++; continue; }
      const sample: Sample = { file: `kho-${made.mark}.png`, name: short(name), words: '' };
      const isKnown = has(sample.file) || waiting.some((one) => one.file === sample.file);
      if (isKnown && !isLost(id, sample.file)) { twice++; continue; }
      if (!isKnown && isFull) { left++; continue; }
      // That has nothing to do with this very picture, and the next ones would fail as well.
      try { await bring(id, sample.file, made.png); } catch (error) { fail(file, error, some.length - at); break; }
      // It is in the list already, with the words somebody gave it, and an undo of what was added now leaves it there.
      if (isKnown) { back++; continue; }
      waiting.push(sample);
      came.push(sample.file);
      bytes += made.png.size;
      if (waiting.length >= TOGETHER) show();
    }
    show();
    state.working('library', null);
    if (left && came.length) {
      state.notify('info', `Kho giữ nhiều nhất ${MOST_LIBRARY} ảnh. Có ${images.length.toLocaleString('vi')} ảnh nên board lấy ${came.length} ảnh rải đều trong các thư mục con.`);
    } else if (left) state.notify('info', FULL);
    if (failed) state.notify('error', `Chưa thêm được ${failed} trong ${some.length} ảnh. ${bad.slice(0, 3).join(' ')}`, { isPrivate: true });
    const passed = [twice && `${twice} ảnh đã có trong kho`, small && `${small} ảnh quá nhỏ`].filter(Boolean).join(' và ');
    const size = bytes / 1024 / 1024;
    const done = [
      came.length && `Đã thêm ${came.length} ảnh vào kho ảnh mẫu, ${size < 1 ? 'chưa tới 1' : `khoảng ${Math.round(size)}`} MB.`,
      back && `Đã có lại file cho ${back} ảnh đang thiếu trong kho.`, passed && `Bỏ qua ${passed}.`,
    ].filter(Boolean).join(' ');
    if (came.length) edits.beside(() => put(id, (library) => without(library, new Set(came))));
    if (came.length || back) state.notify('done', done, came.length ? { undoes: true } : {});
    else if (passed) state.notify('info', small ? `Chưa thêm ảnh nào. ${done}` : 'Những ảnh này đã có trong kho.');
    await settle();
  };

  /** One sheet with these pictures. A file that is no picture, e.g. only half there, keeps none of the others from being seen. */
  async function sheetOf(all: { file: string; data: Blob }[]): Promise<{ sheet: Blob; shown: string[] }> {
    const draw = async (some: typeof all) => ({ sheet: await pictures.contact(some.map(({ data }) => data)), shown: some.map(({ file }) => file) });
    try { return await draw(all); } catch (error) {
      const good: typeof all = [];
      for (const one of all) await pictures.contact([one.data]).then(() => good.push(one), () => undefined);
      if (!good.length || good.length === all.length) throw error;
      return draw(good);
    }
  }

  /** What this board is drawn from is this file now, or nothing any more. Returns the way back, or null when nothing has changed. */
  function point(id: Id, board: Id, file: string | null): (() => boolean) | null {
    const { base: { [board]: before }, pictures: all } = libraryOf(id);
    const wasBase = all.find((one) => one.file === file)?.isBase === true;
    const to = (library: Library, next: string | null, change: (one: Sample) => Sample): Library => {
      const { [board]: _last, ...others } = library.base;
      return { ...library, base: { ...others, ...(next !== null && { [board]: next }) }, pictures: library.pictures.map((one) => (one.file === file ? change(one) : one)) };
    };
    if (!put(id, (library) => to(library, file, (one) => ({ ...one, isBase: true })))) return null;
    return () => {
      const { base, pictures: now } = libraryOf(id);
      // Another window was faster, or the one from before has left the library.
      if ((base[board] ?? null) !== file || (before !== undefined && !now.some((one) => one.file === before))) return false;
      return put(id, (library) => to(library, before ?? null, ({ isBase: _is, ...one }) => (wasBase ? { ...one, isBase: true } : one)));
    };
  }
  const tellBase = (name: string) => state.notify('done', `Từ giờ mọi món mới trên board này vẽ theo khuôn chung ${name.trim() ? `“${name.trim()}”` : 'vừa chọn'}.`, { undoes: true });

  return {
    addNow,
    async addSamples(id, files, signal) { if (state.writable()) await inTurn(() => addNow(id, files, signal)); },

    removeSamples(id, files) {
      if (!state.writable()) return;
      const [gone, before] = [new Set(files), libraryOf(id)];
      const taken = before.pictures.filter(({ file }) => gone.has(file));
      // The files stay: a request that is still being drawn names them, and an undo wants them back.
      if (!taken.length || !put(id, (library) => without(library, gone))) return;
      edits.beside(() => put(id, (library) => {
        const back = withPictures(library, taken);
        const points = Object.entries(before.base).filter(([board, file]) => gone.has(file) && !library.base[board]);
        return { ...back, base: { ...back.base, ...Object.fromEntries(points) } };
      }));
      // Otherwise nobody notices before the next pictures have come.
      const { open } = state.get();
      if (open && gone.has(before.base[open.board.id] ?? '')) state.notify('info', 'Ảnh vừa bỏ đang là khuôn chung nên khuôn chung của board này đã tắt.');
      state.notify('info', `Đã bỏ ${taken.length} ảnh khỏi kho ảnh mẫu.`, { undoes: true });
      void settle();
    },

    describeSample(id, file, words) {
      if (state.writable()) put(id, (library) => ({ ...library, pictures: library.pictures.map((one) => (one.file === file && one.words !== words ? { ...one, words } : one)) }));
    },

    alwaysAlong(id, file) {
      const style = state.writable() && styleWith(state.get(), id);
      if (!style || style.refs.includes(file)) return;
      if (style.refs.length >= MAX_REFS) { state.notify('info', REFS_FULL); return; }
      putStyle(id, (now) => ({ ...now, refs: [...now.refs, file] }));
      edits.beside(() => putStyle(id, (now) => ({ ...now, refs: now.refs.filter((one) => one !== file) })));
      void settle();
    },

    useBase(file) {
      const open = state.editable();
      const style = styleOf(state.get());
      const picture = style && file !== null ? libraryOf(style.id).pictures.find((one) => one.file === file) : null;
      if (!open || !style || (file !== null && !picture)) return;
      const back = point(style.id, open.board.id, file);
      if (!back) return;
      edits.beside(back);
      if (picture) tellBase(picture.name); else state.notify('info', 'Đã tắt khuôn chung. Món mới lại vẽ theo mô tả và ảnh mẫu.', { undoes: true });
      void settle();
    },

    async bringBase(file, name) {
      const open = state.editable();
      const style = styleOf(state.get());
      if (!open || !style) return;
      const { id } = style;
      await inTurn(async () => {
        await settle();
        state.working('library', 'Đang thêm khuôn chung');
        try {
          const made = await pictures.sample(file, BASE_SIDE);
          if (!made) { state.notify('info', 'Ảnh này quá nhỏ nên không làm khuôn chung được. Chọn ảnh lớn hơn.'); return; }
          const picture = `kho-${made.mark}.png`;
          const isThere = libraryOf(id).pictures.some((one) => one.file === picture);
          if (!isThere && libraryOf(id).pictures.length >= MOST_LIBRARY) { state.notify('info', FULL); return; }
          if (!isThere || isLost(id, picture)) await bring(id, picture, made.png);
          put(id, (library) => withPictures(library, [{ file: picture, name: short(name), words: '' }]));
          const back = point(id, open.board.id, picture);
          if (!back) return;
          // One step: with the base the picture goes as well, if it came with it.
          edits.beside(() => { const isBack = back(); return isBack && (isThere || put(id, (library) => without(library, new Set([picture])))); });
          tellBase(libraryOf(id).pictures.find((one) => one.file === picture)?.name ?? name);
        } finally { state.working('library', null); }
      });
      await settle();
    },

    async lookAtLibrary(id, by, files, wantsRules, terms, signal) {
      if (!state.get().project?.writer) throw refusal(READ_ONLY);
      // The server goes by the files, and they shall know these pictures.
      await saving.flush();
      let why: unknown;
      const read = await Promise.all(files.map(async (file) => ({ file, data: await readPicture(api.refUrl(id, file)).catch((error: unknown) => { why = error; return null; }) })));
      const there = read.flatMap(({ file, data }) => (data ? [{ file, data }] : []));
      if (!there.length) throw why ?? refusal('Không thấy file ảnh nào của kho trên máy này.');
      const { sheet, shown } = await sheetOf(there);
      signal.throwIfAborted();
      const { words, proposal } = await api.lookAtLibrary(id, by, shown, sheet, wantsRules, terms, signal);
      signal.throwIfAborted();
      const said = new Map(words.map((one) => [one.file, one.words]));
      // What a hand has written stays, also when that was a moment ago.
      put(id, (library) => ({ ...library, pictures: library.pictures.map((one) => (one.words.trim() || !said.get(one.file) ? one : { ...one, words: said.get(one.file)! })) }));
      void settle();
      return proposal;
    },

    takeRules(id, rules) {
      const style = state.writable() && styleWith(state.get(), id);
      if (!style || !putStyle(id, (now) => ({ ...now, rules }))) return;
      edits.beside(() => styleWith(state.get(), id)?.rules === rules && putStyle(id, (now) => ({ ...now, rules: style.rules })));
      state.notify('done', `Đã đổi quy tắc vẽ của bộ “${style.name}”.`, { undoes: true });
      void settle();
    },
  };
}

/** So many of them, evenly spread over their folders, and behind them all others: some of the first may be in the library already, or too small. */
function spreadFirst<T extends { name: string }>(all: readonly T[], count: number): T[] {
  const sorted = [...all].sort((a, b) => (a.name < b.name ? -1 : 1));
  const first = new Set(spread(sorted, count));
  return [...first, ...sorted.filter((one) => !first.has(one))];
}

/** A few that show what is in it. */
export const typical = (library: Library, lost: readonly string[], count: number): Sample[] => spread(byName(library.pictures).filter(({ file }) => !lost.includes(file)), count);
