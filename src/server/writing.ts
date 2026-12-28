/**
 * Has an AI write what pictures are drawn from: gathers what it has to know from the board, the style with its library, and what the person lends to it. And has one look at
 * a library.
 */
import { isOutline, isSafeName } from '../core/ids.ts';
import { lookJob, ON_SHEET, readLook, wrongInLook } from '../core/librarylook.ts';
import { shelfIn } from '../core/library.ts';
import { BadWords, jobFor, readNotes, readWords, wrongIn } from '../core/writing.ts';
import type { Id, Look, Terms, Wish, Writer, Written } from '../shared/types.ts';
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
  const { kind, words, pictures, together, area, isNew, items } = Object(value) as Record<string, unknown>;
  if (kind === 'notes' && ids(items)) return { kind, items };
  if (kind === 'words' && typeof words === 'string' && ids(pictures)) {
    if (words.length > LONGEST) throw new Refusal(413, `Mô tả dài hơn ${LONGEST.toLocaleString('vi')} ký tự nên chưa nhờ AI viết được. Rút ngắn lại rồi thử lần nữa.`);
    return { kind, words, pictures, together: together === true, area: typeof area === 'string' && isSafeName(area) && isOutline(area) ? area : null, ...(isNew === true && { isNew: true }) };
  }
  throw broken();
}

export async function write({ read, disk }: OpenProject, writers: Writers, lores: Lores, slug: string, by: Writer['id'], wish: Wish, terms: Terms | null, signal: AbortSignal): Promise<Written> {
  const [{ full, styles, libraries, lost }, lent] = await Promise.all([read(slug), lores.lent()]);
  const style = styles.find(({ id }) => id === full.board.styleId) ?? null;
  const job = jobFor(full, style, wish, lent, shelfIn({ libraries, lost }, full.board.styleId));
  if (!job) throw new Refusal(404, 'Món cần tả chưa có tên, hoặc không còn trên board, nên AI không biết tả gì. Điền tên rồi thử lại.');
  const files = new Map(full.items.flatMap(({ variants }) => variants.map(({ id, file }) => [id, file])));
  const { base, about, outlined, style: refs } = job.pictures;
  const ofStyle = (file: string) => ['styles', style!.id, 'refs', file];
  const places = [...(base ? [ofStyle(base)] : []), ...(outlined ? [['boards', slug, 'images', outlined]] : about.map((id) => ['boards', slug, 'thumbs', files.get(id)!])), ...refs.map(ofStyle)];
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

/** A sheet as a page has sent it: pictures of this library, and one PNG with all of them. */
export interface Sheet { files: string[]; sheet: Buffer; wantsRules: boolean }
export function readSheet(value: unknown): Sheet {
  const { files, sheet, wantsRules } = Object(value) as Record<string, unknown>;
  if (!ids(files) || !files.length || files.length > ON_SHEET || typeof sheet !== 'string') throw broken();
  const data = Buffer.from(sheet, 'base64');
  if (pictureType(data) !== 'image/png') throw broken();
  return { files, sheet: data, wantsRules: wantsRules === true };
}

/** What an AI sees on one sheet of a library. It changes nothing by itself: the page writes the words down, and the person takes the rules or leaves them. */
export async function lookAtLibrary({ sets }: OpenProject, writers: Writers, id: Id, by: Writer['id'], { files, sheet, wantsRules }: Sheet, terms: Terms | null, signal: AbortSignal): Promise<Look> {
  const { styles, libraries } = await sets();
  const style = styles.find((one) => one.id === id);
  const known = new Map(libraries.find((one) => one.id === id)?.pictures.map(({ file, name }) => [file, name]));
  if (!style || !files.every((file) => known.has(file))) throw new Refusal(404, 'Kho ảnh mẫu này vừa đổi ở chỗ khác. Hãy nhờ xem lại.');
  const job = lookJob(files.map((file) => known.get(file)!), wantsRules, style.rules);
  const answer = await writers.ask(by, { ...job, pictures: [sheet], isSheet: true, wrong: (one) => wrongInLook(one, files.length, wantsRules) }, style.name, terms, signal);
  try {
    const { words, proposal } = readLook(answer, files.length, wantsRules);
    return { words: files.flatMap((file, n) => (words[n] ? [{ file, words: words[n] }] : [])), proposal };
  } catch (error) { if (error instanceof BadWords) throw new Refusal(502, error.message); throw error; }
}
