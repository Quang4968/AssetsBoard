/** What a person makes out of one picture by hand: a part cut out of it, a version that was touched up, a file to take along. */
import { insideOf, newId, outlineFile, plainSlug } from '../../core/ids.ts';
import { createQueue } from '../../core/queue.ts';
import { causeOf, lacking, lackText } from '../../core/missing.ts';
import { pictureOf } from '../../core/status.ts';
import { listed } from '../../core/text.ts';
import { HOME } from '../../shared/types.ts';
import type { Api, BoardFull, Cut, Id, Item, Pictures, Pixels, Store, Variant } from '../../shared/types.ts';
import { readPicture } from './api.ts';
import type { Edits } from './edits.ts';
import type { Saving } from './saving.ts';
import type { Restoring } from './restoring.ts';
import { refusal, sentence, type State } from './state.ts';

export type Versions = Pick<Store, 'openPicture' | 'openRef' | 'cropPicture' | 'addTouchedUp' | 'keepArea' | 'savePngs' | 'saveFile'>;
interface Parts { state: State; saving: Saving; edits: Edits; api: Api; pictures: Pictures; now: () => string; read: Restoring['read'] }

const GONE = 'Ảnh này không còn trên board nên không làm tiếp được.';
/** As a sentence says it that tells why a file is not there. */
const SAVING = 'lưu PNG';
/** Pictures that are saved as files side by side. */
const AT_ONCE = 3;

/** What a picture is called as a file: gau-bong-2.png is the second version of its item. Items with one and the same name have their code or place with it. */
export function fileOf({ items }: Pick<BoardFull, 'items'>, { item, variant }: { item: Item; variant: Variant }): string {
  const name = plainSlug(item.name);
  const isAlone = name && !items.some((one) => one !== item && plainSlug(one.name) === name);
  const own = isAlone ? '' : plainSlug(item.code) || `mon-${items.indexOf(item) + 1}`;
  return `${[name, own, item.variants.indexOf(variant) + 1].filter(Boolean).join('-')}.png`;
}

const folderOf = (slug: string): string => `${HOME}/png/${slug}`;

export function createVersions({ state, saving, edits, api, pictures, now, read }: Parts): Versions {
  /** A second one waits for the first, so that it finds the free place beside the picture right. */
  const inTurn = createQueue();
  /** The same for a second handful of files, so that what is said of the work is about one of them. */
  const saves = createQueue();
  const found = (id: Id) => {
    const { open } = state.get();
    const place = open && pictureOf(open, id);
    if (!open || !place) throw refusal(GONE);
    return { ...place, slug: open.slug };
  };

  /** The whole file of a picture on the board. */
  const whole = (id: Id, doing: string): Promise<Blob> => { const { slug, variant } = found(id); return read(slug, variant, doing); };

  /** A name under which files could not be written. The next picture takes it, so that none is left there without a picture on the board. */
  let spare: { id: Id; slug: string } | null = null;

  /** The files first: a picture on the board without its file could not be seen. */
  async function put(from: Id, make: () => Promise<Cut>, instead: boolean): Promise<Id> {
    state.demand();
    const { slug } = found(from);
    const { png, thumb, width, height } = await make();
    if (spare?.slug !== slug) spare = { id: newId(), slug };
    const { id } = spare;
    const file = `${id}.png`;
    await api.putPicture(slug, 'images', file, png);
    await api.putPicture(slug, 'thumbs', file, thumb);
    // Another window may have begun to write in between.
    state.demand();
    const variant = { id, file, width, height, state: 'new', slot: null, requestId: null, model: null, parent: from, check: false, createdAt: now() } as const;
    if (!edits.bringVersion(from, variant, instead)) throw refusal(GONE);
    spare = null;
    return id;
  }
  /** Until it is there an undo is meant for it, and no other board takes the place of this one. */
  async function add(from: Id, make: () => Promise<Cut>, instead: boolean): Promise<Id> {
    const job = inTurn(() => put(from, make, instead));
    edits.coming(job);
    const id = await state.during(job);
    await saving.flush().catch(() => undefined /* the saver tells the person */);
    return id;
  }

  /** One that fails does not stop the rest. They are all named, once for each reason. */
  async function saveAll(slug: string, wanted: { file: string; variant: Variant }[]): Promise<string[]> {
    const names: string[] = [];
    const bad = new Map<string, string[]>();
    let [next, left] = [0, wanted.length];
    const tell = () => state.working('png', left ? `Đang lưu ảnh, còn ${left}` : null);
    const worker = async () => {
      while (next < wanted.length) {
        const at = next++;
        const { file, variant } = wanted[at]!;
        try { names[at] = (await api.savePng(slug, file, await read(slug, variant, SAVING))).file; } catch (error) {
          const why = sentence(error);
          bad.set(why, [...(bad.get(why) ?? []), file]);
        }
        left--;
        tell();
      }
    };
    tell();
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
    const saved = names.filter(Boolean);
    const trouble = [...bad].map(([why, files]) => `Chưa lưu được ${listed(files, 'ảnh khác', 3)}. ${why}`).join(' ');
    if (!saved.length) throw refusal(trouble);
    if (trouble) state.notify('error', trouble);
    return saved;
  }

  return {
    openPicture: async (id) => pictures.open(await whole(id, 'mở')),
    openRef: async (styleId, file) => pictures.open(await readPicture(api.refUrl(styleId, file))),
    cropPicture: (id, frame) => add(id, async () => pictures.cut(await whole(id, 'cắt'), frame), false),
    addTouchedUp: (id, picture, instead) => add(id, () => pictures.finish(picture), instead),
    async keepArea(outlined, inside) {
      const { slug } = state.demand();
      const file = outlineFile(newId());
      const keep = async (name: string, picture: Pixels) => api.putPicture(slug, 'images', name, (await pictures.finish(picture, true)).png);
      // The part first: whoever finds the outlined picture finds it too.
      await state.during(keep(insideOf(file), inside).then(() => keep(file, outlined)));
      return file;
    },
    async savePngs(ids) {
      const open = state.demand();
      const { slug } = open;
      // As the board is now. The person may go on meanwhile, also to another board.
      const gone = lacking(open, ids);
      const known = new Set(gone.map(({ variant }) => variant));
      const wanted = [...new Set(ids)].flatMap((id) => {
        const place = pictureOf(open, id);
        return place && !known.has(place.variant) ? [{ file: fileOf(open, place), variant: place.variant }] : [];
      });
      const lack = lackText(open, ids, SAVING);
      if (!wanted.length) throw refusal(lack ?? GONE, lack ? causeOf(gone.map(({ missing }) => missing)) : undefined);
      // The others are saved all the same.
      if (lack) state.notify('error', lack, { restores: gone.map(({ variant }) => variant.id) });
      return { folder: folderOf(slug), files: await saves(() => saveAll(slug, wanted)) };
    },
    async saveFile(slug, name, picture) {
      const { png } = await pictures.finish(picture);
      const { file } = await state.during(api.savePng(slug, `${plainSlug(name) || 'anh'}.png`, png));
      return { folder: folderOf(slug), files: [file] };
    },
  };
}
