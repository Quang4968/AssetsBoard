/** Pictures whose file is gone: reading one with a word about it, and cutting it anew out of what the image tool had drawn. */
import { causeOf, lacking, lackText, missingOf, nameOf } from '../../core/missing.ts';
import { toRestore, type Work } from '../../core/originals.ts';
import { createQueue } from '../../core/queue.ts';
import { isPartAnew } from '../../core/request.ts';
import { listed } from '../../core/text.ts';
import type { Api, Cut, Id, Pictures, Store, Variant } from '../../shared/types.ts';
import { ApiError, isGone, readPicture } from './api.ts';
import type { Edits } from './edits.ts';
import { onlyPart } from './onlypart.ts';
import type { Saving } from './saving.ts';
import { refusal, sentence, type State } from './state.ts';

export interface Restoring extends Pick<Store, 'restorePictures'> {
  /** The whole file of a picture. When it is known to be missing the server is not asked. `doing`: see lackText in core/missing.ts. */
  read(slug: string, variant: Variant, doing: string): Promise<Blob>;
}
interface Parts { state: State; saving: Saving; edits: Edits; api: Api; pictures: Pictures }

const NO_ORIGINAL = 'Máy này không còn gì để khôi phục ảnh đó. Còn file ở chỗ khác thì thả nó vào canvas, không thì nhấn N để vẽ bản khác.';
const GONE = 'Ảnh AI đã trả về không còn trong thư mục asset-board/trash.';
const NOTHING = 'Cắt lại ảnh AI đã trả về nhưng không thấy món này.';
const NO_SOURCE = 'Ảnh này được ghép vào một ảnh khác, mà file của ảnh đó hoặc của vùng đã khoanh không còn.';
/** It was there a moment ago or never: an answer of its own, so that nobody takes it for a file that may just be on its way. */
const KNOWN = 410;

export function createRestoring({ state, saving, edits, api, pictures }: Parts): Restoring {
  /** One press restores a whole sheet. A second one waits, and finds nothing left to do. */
  const inTurn = createQueue();

  /** Why the file of this picture cannot be read, when the board knows of it. Another board may be open by now. */
  function lackOf(slug: string, { id, file }: Variant, doing: string): ApiError | null {
    const { open } = state.get();
    const missing = open?.slug === slug ? missingOf(open, file) : null;
    const text = missing && lackText(open!, [id], doing);
    return text ? new ApiError(KNOWN, text, causeOf([missing])) : null;
  }

  async function read(slug: string, variant: Variant, doing: string): Promise<Blob> {
    const lack = lackOf(slug, variant, doing);
    if (lack) throw lack;
    try { return await readPicture(api.pictureUrl(slug, 'images', variant.file)); } catch (error) {
      if (!isGone(error)) throw error;
      // The page has not heard of it yet, e.g. on a network drive, where nothing tells of changes.
      await lookAgain();
      throw lackOf(slug, variant, doing) ?? error;
    }
  }

  async function lookAgain(): Promise<void> {
    saving.reread(true);
    await saving.flush().catch(() => undefined /* the saver tells the person */);
  }

  /** Cuts one original anew, just as the intake did it, and puts the files back under their names. `bad`: hears which picture did not come back, and why. */
  async function cutAnew(slug: string, { original, shot, cells }: Work, back: (variant: Variant, cut: Cut) => void, bad: (variant: Variant, error: unknown) => void): Promise<void> {
    let cuts: (Cut | null)[];
    try {
      const picture = await readPicture(api.trashUrl(original)).catch((error: unknown) => { throw isGone(error) ? refusal(GONE) : error; });
      const split = () => pictures.takeIn(picture, shot.columns, shot.rows, shot.items.length);
      let taken = await split().catch(split);
      if (taken.cuts[0] && cells.some(({ variant }) => isPartAnew(state.get().open!, variant))) {
        taken = await onlyPart({ state, api, pictures }, slug, shot, taken);
        // The whole picture of the image tool under this name would be another picture than the one the person knows.
        if (taken.check) throw refusal(NO_SOURCE);
      }
      ({ cuts } = taken);
    } catch (error) { for (const { variant } of cells) bad(variant, error); return; }
    for (const { cell, variant } of cells) {
      try {
        const cut = cuts[cell];
        if (!cut) throw refusal(NOTHING);
        await api.putPicture(slug, 'images', variant.file, cut.png);
        await api.putPicture(slug, 'thumbs', variant.file, cut.thumb);
        back(variant, cut);
      } catch (error) { bad(variant, error); }
    }
  }

  async function restore(ids: Id[]): Promise<number> {
    const open = state.demand();
    const works = toRestore(open, ids);
    if (!works.length) {
      const those = lacking(open, ids);
      if (!those.length) return 0;
      throw refusal(NO_ORIGINAL, causeOf(those.map(({ missing }) => missing)));
    }
    const sizes = new Map<Id, Pick<Variant, 'width' | 'height'>>();
    const why = new Map<string, { names: string[]; error: unknown }>();
    const names = new Map(lacking(open, works.flatMap(({ cells }) => cells.map(({ variant }) => variant.id))).map((one) => [one.variant.id, nameOf(open, one)]));
    const bad = ({ id }: Variant, error: unknown) => {
      const text = sentence(error);
      const known = why.get(text) ?? { names: [], error };
      known.names.push(names.get(id)!);
      why.set(text, known);
    };
    try {
      for (const [n, work] of works.entries()) {
        state.working('restore', `Đang khôi phục ảnh, còn ${works.length - n}`);
        await cutAnew(open.slug, work, ({ id }, { width, height }) => { sizes.set(id, { width, height }); }, bad);
      }
    } finally {
      state.working('restore', null);
      await lookAgain();
    }
    // Only now: whoever reads a board anew takes the size of a picture as the file has it.
    if (resize(sizes)) await saving.flush().catch(() => undefined);
    const trouble = [...why].map(([text, { names: those }]) => `Chưa khôi phục được ${listed(those, 'ảnh khác', 3)}. ${text}`).join(' ');
    if (!sizes.size) throw refusal(trouble, [...why.values()][0]!.error);
    if (trouble) state.notify('error', trouble);
    return sizes.size;
  }

  /** A later version of this app may cut a little differently. That is no step of the person's: there is nothing to take back. */
  function resize(sizes: Map<Id, Pick<Variant, 'width' | 'height'>>): boolean {
    const { open } = state.get();
    const isOther = ({ id, width, height }: Variant) => { const now = sizes.get(id); return now !== undefined && (now.width !== width || now.height !== height); };
    if (!open?.items.some(({ variants }) => variants.some(isOther))) return false;
    edits.put({ ...open, items: open.items.map((item) => (item.variants.some(isOther)
      ? { ...item, variants: item.variants.map((variant) => (isOther(variant) ? { ...variant, ...sizes.get(variant.id)! } : variant)) } : item)) });
    return true;
  }

  return { read, restorePictures: (ids) => state.during(inTurn(() => restore(ids))) };
}
