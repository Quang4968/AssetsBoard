/** A picture that was asked for because of one outlined part, see Shot.area: only that part counts, and goes into the original. */
import { insideOf } from '../../core/ids.ts';
import { pictureOf } from '../../core/request.ts';
import type { Api, Pictures, Shot, TakenIn } from '../../shared/types.ts';
import { isGone, readPicture } from './api.ts';
import type { State } from './state.ts';

interface Parts { state: State; api: Api; pictures: Pictures }

/** `taken`: the picture as it came. It stays like that, and somebody should look at it, where the two do not fit or a file is gone. */
export async function onlyPart({ state, api, pictures }: Parts, slug: string, { from, area }: Shot, taken: TakenIn): Promise<TakenIn> {
  const [cut] = taken.cuts;
  if (!cut) return taken;
  const file = pictureOf(state.get().open!, from ?? '')?.variant.file;
  const read = (name: string) => readPicture(api.pictureUrl(slug, 'images', name)).catch((error: unknown) => { if (isGone(error)) return null; throw error; });
  const [original, inside] = file ? await Promise.all([file, insideOf(area!)].map(read)) : [];
  const graft = () => pictures.graft(original!, cut.png, inside!);
  // Twice, as when it was taken in. After that it is a file nobody can open.
  const made = original && inside ? await graft().catch(graft).catch(() => null) : null;
  return { ...taken, cuts: [made ?? cut], check: !made };
}
