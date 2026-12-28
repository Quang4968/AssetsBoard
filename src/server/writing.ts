/** Has an AI write what pictures are drawn from: gathers what it has to know from the board, the style, and what the person lends to it. */
import { isOutline, isSafeName } from '../core/ids.ts';
import { BadWords, jobFor, readNotes, readWords, wrongIn } from '../core/writing.ts';
import type { Id, Terms, Wish, Writer, Written } from '../shared/types.ts';
import { broken, Refusal } from './errors.ts';
import type { Lores } from './lore.ts';
import { pictureType } from './pictures.ts';
import type { OpenProject } from './project.ts';
import { each } from './tasks.ts';
import type { Writers } from './writers.ts';

/** Bytes. A larger reference picture stays here: the rules of the style say what matters. */
const LARGE = 4_000_000;
/** Letters. More than that is no description, but something that was pasted by mistake. */
const LONGEST = 20_000;
const ids = (value: unknown): value is Id[] => Array.isArray(value) && value.every((one) => typeof one === 'string');

/** What a page has sent, if it makes sense. */
export function readWish(value: unknown): Wish {
  const { kind, words, pictures, together, area, items } = Object(value) as Record<string, unknown>;
  if (kind === 'notes' && ids(items)) return { kind, items };
  if (kind === 'words' && typeof words === 'string' && ids(pictures)) {
    if (words.length > LONGEST) throw new Refusal(413, `Mô tả dài hơn ${LONGEST.toLocaleString('vi')} ký tự nên chưa nhờ AI viết được. Rút ngắn lại rồi thử lần nữa.`);
    return { kind, words, pictures, together: together === true, area: typeof area === 'string' && isSafeName(area) && isOutline(area) ? area : null };
  }
  throw broken();
}

export async function write({ read, disk }: OpenProject, writers: Writers, lores: Lores, slug: string, by: Writer['id'], wish: Wish, terms: Terms | null, signal: AbortSignal): Promise<Written> {
  const [{ full, styles }, lent] = await Promise.all([read(slug), lores.lent()]);
  const style = styles.find(({ id }) => id === full.board.styleId) ?? null;
  const job = jobFor(full, style, wish, lent);
  if (!job) throw new Refusal(404, 'Món cần tả chưa có tên, hoặc không còn trên board, nên AI không biết tả gì. Điền tên rồi thử lại.');
  const files = new Map(full.items.flatMap(({ variants }) => variants.map(({ id, file }) => [id, file])));
  const { about, outlined, style: refs } = job.pictures;
  const places = [...(outlined ? [['boards', slug, 'images', outlined]] : about.map((id) => ['boards', slug, 'thumbs', files.get(id)!])), ...refs.map((file) => ['styles', style!.id, 'refs', file])];
  // A file that somebody has put there by hand can be anything, whatever its name says.
  const pictures = await each(places, (place) => disk.read(place, LARGE).then((data) => (data && pictureType(data) === 'image/png' ? data : null), () => null));
  // The words speak of so many pictures: when one is missing they would speak of others.
  const isWhole = pictures.every((one) => one !== null);
  const seen = isWhole ? { text: job.text, pictures: pictures as Buffer[] } : { text: job.blind, pictures: [] };
  const answer = await writers.ask(by, { system: job.system, ...seen, blind: job.blind, schema: job.schema, wrong: (one) => wrongIn(one, wish, job) }, full.board.name, terms, signal);
  try {
    return wish.kind === 'words' ? { kind: 'words', text: readWords(answer, wish.words), lent: lent.length } : { kind: 'notes', notes: readNotes(answer, wish.items), lent: lent.length };
  } catch (error) { if (error instanceof BadWords) throw new Refusal(502, error.message); throw error; }
}
