/** Pictures the person brings: onto an item, or as references of a style. And the styles themselves. */
import { called, isDone, newStyle } from '../../core/board.ts';
import { frameOf, TILE } from '../../core/places.ts';
import { newId, newLetters, slugify } from '../../core/ids.ts';
import { nameFor } from '../../core/library.ts';
import { same } from '../../core/merge.ts';
import type { Queue } from '../../core/queue.ts';
import { listed } from '../../core/text.ts';
import { MAX_REFS } from '../../shared/types.ts';
import type { Api, Id, Layout, Pictures, Spot, Store, StyleSet, TableRow, Variant } from '../../shared/types.ts';
import type { Edits } from './edits.ts';
import type { LibraryPart } from './library.ts';
import type { Saving } from './saving.ts';
import { sentence, styleOf, styleWith, type State } from './state.ts';

const ITEM_SIDE = 2048;
const REF_SIDE = 1024;
/** Between several pictures that are put down at once. */
const GAP = 12;
/** Pictures that become items of their own lie in lines, with room for the names. */
const PER_LINE = 6;
const ACROSS = TILE + 26;
const DOWN = TILE + 56;
/** An id has at most 40 signs, and five go to the end that makes it its own. */
const STYLE_SLUG = 35;
const NO_PLACE = 'món đó không còn trên board, hoặc file của nó tạm không đọc được. Hãy xem lại món rồi thêm lần nữa.';
const STYLE_KEPT = 'Board này vẫn giữ bộ cũ, vì có thể bộ đó chỉ tạm chưa đọc được. Muốn dùng bộ mới ở đây thì chọn nó trong thẻ Bộ phong cách.';

export type ByHand = Pick<Store, 'dropPictures' | 'createStyle' | 'editStyle' | 'addRefs' | 'removeRef'>;
/** `inTurn`: a second handful waits for the first, so that it finds the free places right. `library`: takes the pictures that find no room among the references. */
interface Parts { state: State; saving: Saving; edits: Edits; api: Api; pictures: Pictures; now: () => string; inTurn: Queue; library: Pick<LibraryPart, 'addNow'> }

/** So many of `all` pictures find no room among the references. */
export function goesOn(rest: number, all: number): string {
  return `Ảnh mẫu đã đủ ${MAX_REFS} nên ${rest < all ? `${rest} ảnh còn lại` : rest > 1 ? `${rest} ảnh này` : 'ảnh này'} vào kho ảnh mẫu.`;
}

export function createByHand({ state, saving, edits, api, pictures, now, inTurn, library }: Parts): ByHand {
  /** One file after the other. One that cannot be used does not stop the rest; they are all named in one notice. */
  async function each(files: File[], take: (file: File) => Promise<void>): Promise<void> {
    const bad: string[] = [];
    for (const [at, file] of files.entries()) {
      state.working('files', `Đang thêm ảnh, còn ${files.length - at}`);
      try { await take(file); } catch (error) { bad.push(`${file.name}: ${sentence(error)}`); }
    }
    state.working('files', null);
    if (bad.length) state.notify('error', `Chưa thêm được ${bad.length} trong ${files.length} ảnh. ${bad.slice(0, 3).join(' ')}`, { isPrivate: true });
  }

  function putStyle(next: StyleSet): void {
    const { project } = state.get();
    if (!project) return;
    const known = project.styles.some((style) => style.id === next.id);
    state.set({ project: { ...project, styles: known ? project.styles.map((style) => (style.id === next.id ? next : style)) : [...project.styles, next] } });
    saving.touch();
  }

  /** Other references for a style. False when nothing changes with that. */
  function putRefs(id: Id, change: (refs: string[]) => string[]): boolean {
    const style = styleWith(state.get(), id);
    const refs = style && change(style.refs);
    if (!style || !refs || same(refs, style.refs) || refs.length > MAX_REFS) return false;
    putStyle({ ...style, refs });
    return true;
  }

  /** The state has it already, and the saver tells the person when the disk does not. */
  const settle = () => saving.flush().catch(() => undefined);

  /** All of them go on the board together, as one step. Without an item each one is a new one. */
  async function drop(itemId: Id | null, files: File[], at?: Spot): Promise<void> {
    const { slug } = state.get().open!;
    const made: { file: string; variant: Variant }[] = [];
    await each(files, async (file) => {
      const { png, thumb, width, height } = await pictures.normalise(file, ITEM_SIDE);
      const id = newId();
      const name = `${id}.png`;
      await api.putPicture(slug, 'images', name, png);
      await api.putPicture(slug, 'thumbs', name, thumb);
      const about = { state: 'new', slot: null, requestId: null, model: null, parent: null, check: false, createdAt: now() } as const;
      made.push({ file: file.name, variant: { id, file: name, width, height, ...about } });
    });
    if (!made.length) return;
    const variants = made.map(({ variant }) => variant);
    if (!itemId) {
      edits.bringNew(made.map(({ file }) => named(file)), variants, at ? inLines(variants, at) : {});
      state.notify('done', `Đã thêm ${made.length} món mới.`, { undoes: true });
      return;
    }
    const there = edits.bring(itemId, variants, at ? inARow(variants, at) : {});
    if (!there) state.notify('error', `Chưa thêm được ${listed(made.map(({ file }) => file), 'ảnh khác', 3)}: ${NO_PLACE}`, { isPrivate: true });
    const { open } = state.get();
    const item = open?.items.find(({ id }) => id === itemId);
    // Whoever brings a picture back from another program easily takes it for the settled one.
    if (item) state.notify('done', `Đã thêm ${made.length} ảnh vào ${called(open!, item)}.${isDone(item) ? ' Ảnh đang chốt vẫn như cũ.' : ''}`, { undoes: true });
  }

  async function add(id: Id, files: File[]): Promise<void> {
    const style = styleWith(state.get(), id);
    if (!style) return;
    const free = MAX_REFS - style.refs.length;
    const rest = files.slice(Math.max(0, free));
    if (rest.length) state.notify('info', goesOn(rest.length, files.length));
    // The style first: a folder with pictures alone is no style.
    await settle();
    const came: string[] = [];
    if (free > 0) await each(files.slice(0, free), async (file) => {
      const { png } = await pictures.normalise(file, REF_SIDE);
      const name = `${newId()}.png`;
      await api.putRef(id, name, png);
      if (putRefs(id, (refs) => [...refs, name])) came.push(name);
    });
    if (came.length) edits.beside(() => putRefs(id, (refs) => refs.filter((name) => !came.includes(name))));
    // It has the turn already.
    if (rest.length) await library.addNow(id, rest.map((file) => ({ file, name: nameFor(file.name) })));
    await settle();
  }

  return {
    async dropPictures(itemId, files, at) {
      if (!files.length || !state.editable()) return;
      const job = inTurn(() => drop(itemId, files, at));
      edits.coming(job);
      await state.during(job.then(settle));
    },

    async createStyle(name) {
      if (!state.writable()) return;
      const { open } = state.get();
      // Letters by chance: a style of this name may be there without the page knowing it, e.g. because its file is torn, or on a colleague's machine.
      const style = newStyle(`${slugify(name).slice(0, STYLE_SLUG)}-${newLetters(4)}`, name);
      // A style that cannot be read for now may be back in a moment. Only the person gives it up, by choosing another one.
      const away = Boolean(open?.board.styleId) && !styleOf(state.get());
      putStyle(style);
      if (away) state.notify('info', `Đã tạo bộ “${style.name}”. ${STYLE_KEPT}`);
      else if (open) {
        const use = (styleId: Id | null): boolean => {
          const now = state.get().open;
          if (now) edits.put({ ...now, board: { ...now.board, styleId } });
          return now !== null;
        };
        use(style.id);
        edits.beside(() => use(open.board.styleId));
      }
      await settle();
    },

    editStyle(id, patch) {
      if (!state.writable()) return;
      const style = styleWith(state.get(), id);
      if (style && Object.entries(patch).some(([name, value]) => style[name as keyof StyleSet] !== value)) putStyle({ ...style, ...patch });
    },

    async addRefs(id, files) { if (files.length && state.writable()) await inTurn(() => add(id, files)); },

    async removeRef(id, file) {
      const style = state.writable() && styleWith(state.get(), id);
      if (!style || !style.refs.includes(file)) return;
      // The picture itself stays: a request that is still being drawn, also one of another board, names it.
      const at = style.refs.indexOf(file);
      putRefs(id, (refs) => refs.toSpliced(at, 1));
      edits.beside(() => putRefs(id, (refs) => (refs.includes(file) ? refs : refs.toSpliced(at, 0, file))));
      state.notify('info', 'Đã bỏ một ảnh mẫu khỏi bộ phong cách.', { undoes: true });
      await settle();
    },
  };
}

/** An item called like the file of its picture. In den-ban.png the hyphen stands for a space, in Rô-bốt.png it belongs to the word. */
function named(file: string): TableRow {
  const words = file.replace(/\.[^.]+$/, '');
  const name = words.replace(/[^\x00-\x7F]/.test(words) ? /_+/g : /[_-]+/g, ' ').trim() || 'Ảnh';
  return { code: '', name, note: '', wanted: 1, size: null, start: 1 };
}

function inARow(variants: Variant[], [left, top]: Spot): Layout['places'] {
  let x = left;
  return Object.fromEntries(variants.map((one): [Id, Spot] => { const at: Spot = [Math.round(x), Math.round(top)]; x += frameOf(one).w + GAP; return [one.id, at]; }));
}
const inLines = (variants: Variant[], [left, top]: Spot): Layout['places'] =>
  Object.fromEntries(variants.map(({ id }, n): [Id, Spot] => [id, [Math.round(left + (n % PER_LINE) * ACROSS), Math.round(top + Math.floor(n / PER_LINE) * DOWN)]]));
