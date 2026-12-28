/** Pictures of the board whose file is not there, see BoardFull.missing: which they are, and what a person reads about them. */
import type { BoardFull, Id, Item, Missing, Request, Shot, Variant } from '../shared/types.ts';
import { insideOf } from './ids.ts';
import { called, sentWith } from './status.ts';
import { listed } from './text.ts';

export interface Lacking { item: Item; variant: Variant; missing: Missing }

/** Every file in `images/` that something on the board needs: its pictures, and the outlined parts of requests of this machine that are still open. Git knows nothing of those. */
export function filesIn(items: readonly Item[], requests: readonly Request[], elsewhere: readonly Id[] = []): string[] {
  const outlined = requests.filter(({ id }) => !elsewhere.includes(id)).flatMap(({ shots }) =>
    shots.flatMap(({ state, area }) => (area && (state === 'waiting' || state === 'failed') ? [area, insideOf(area)] : [])));
  return [...new Set([...items.flatMap(({ variants }) => variants.map(({ file }) => file)), ...outlined])];
}

/** Files of styles that these requests of this machine still take along, as "mem/a.png". The library may name one of them no more. */
export function filesOfStyles(requests: readonly Request[], elsewhere: readonly Id[] = []): string[] {
  const open = requests.filter(({ id, styleId }) => styleId !== null && !elsewhere.includes(id));
  return open.flatMap(({ styleId, shots }) => shots.filter(({ state }) => state === 'waiting' || state === 'failed')
    .flatMap(({ samples = [], base }) => [...samples, ...(base === undefined ? [] : [base])].map((file) => `${styleId}/${file}`)));
}

export const missingOf = ({ missing }: Pick<BoardFull, 'missing'>, file: string): Missing | null => missing.find((one) => one.file === file) ?? null;

/** Those of these pictures whose file is not there, each once, in this order. */
export function lacking(full: Pick<BoardFull, 'items' | 'missing'>, ids: readonly Id[]): Lacking[] {
  // Asked with every letter that is typed, and hardly ever is anything missing.
  if (!full.missing.length) return [];
  // In one go: with a whole folder gone there are as many of them as there are pictures.
  const lost = new Map(full.missing.map((one) => [one.file, one]));
  const found = new Map<Id, Lacking>();
  for (const item of full.items) for (const variant of item.variants) {
    const missing = lost.get(variant.file);
    if (missing && !found.has(variant.id)) found.set(variant.id, { item, variant, missing });
  }
  return [...new Set(ids)].flatMap((id) => found.get(id) ?? []);
}

/** "bản 2 của “Gấu bông”", with the number that the canvas and the log give it. */
export const nameOf = (full: BoardFull, { item, variant }: Pick<Lacking, 'item' | 'variant'>): string => `bản ${item.variants.indexOf(variant) + 1} của ${called(full, item)}`;
const namesOf = (full: BoardFull, those: Lacking[]): string => listed(those.map((one) => nameOf(full, one)), 'ảnh khác', 3);
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const canBeBack = ({ missing }: Lacking): boolean => missing.original !== null;
const on = ({ length }: Lacking[]): string => (length > 1 ? 'trên các ảnh đó' : 'trên ảnh đó');

/** Why something cannot be done with these pictures, or null when all their files are there. `doing`: "lưu PNG", "sửa". */
export function lackText(full: BoardFull, ids: readonly Id[], doing: string): string | null {
  const those = lacking(full, ids);
  if (!those.length) return null;
  const way = those.some(canBeBack) ? `Bấm Khôi phục ảnh ${on(those)} rồi làm lại.`
    : `File có thể đang tải về, có file thì ảnh tự hiện. Không thấy về thì nhấn N ${on(those)} để vẽ bản khác.`;
  return `${capital(namesOf(full, those))} thiếu file ảnh nên chưa ${doing} được. ${way}`;
}

/** What to know about pictures that somebody has just settled on: that stands, and nothing of it has to be done once more. */
export function settledText(full: BoardFull, ids: readonly Id[]): string | null {
  const those = lacking(full, ids);
  if (!those.length) return null;
  const way = those.some(canBeBack) ? `Bấm Khôi phục ảnh ${on(those)}.` : `Nhấn N ${on(those)} để vẽ bản khác.`;
  return `Đã chốt, nhưng ${namesOf(full, those)} thiếu file ảnh nên chưa xuất được. ${way}`;
}

/** The same on the picture itself. */
export function lostText({ file, original }: Missing): string {
  const what = `Thiếu file ${file} trong thư mục images của board.`;
  return original === null ? `${what} File có thể đang tải về, có file thì ảnh tự hiện. Không thấy về thì nhấn N để vẽ bản khác.`
    : `${what} Làm chung với người khác thì file có thể đang tải về, đợi một lát. Không thấy về thì bấm Khôi phục ảnh, board cắt lại từ ảnh AI đã trả về.`;
}

/** Its outlined part as it goes along, and as it is put into the original afterwards: without either of them nothing comes of it. */
const areaLack = (full: BoardFull, { area }: Shot): Missing[] => (area ? [area, insideOf(area)].flatMap((file) => missingOf(full, file) ?? []) : []);
/** All that a call of the image tool sends along from the board, or needs once its picture is there, and that is not there. */
export const lackingFor = (full: BoardFull, shot: Shot): Missing[] => (full.missing.length ? [...lacking(full, sentWith(shot)).map(({ missing }) => missing), ...areaLack(full, shot)] : []);

/**
 * Why nobody can draw this for now, although it is asked for again: written into the request, so it holds whoever reads it later. Null: nothing is missing.
 * `lost`: pictures of its style whose file is not there.
 */
export function lackReason(full: BoardFull, shot: Shot, lost: readonly string[] = []): string | null {
  // Another base would be of no help: this one is a part of the request.
  if (shot.base !== undefined && lost.includes(shot.base)) return 'Thiếu file khuôn chung của ảnh này. Có lại file đó thì thử lại được, hoặc bỏ chờ rồi tạo yêu cầu mới.';
  if (!full.missing.length) return null;
  const those = lacking(full, sentWith(shot));
  if (those.length) return `Thiếu file ảnh gửi kèm: ${namesOf(full, those)}. Có lại file đó thì thử lại được.`;
  return areaLack(full, shot).length ? 'Không còn file của vùng đã khoanh. Mở Sửa ảnh, khoanh lại vùng đó rồi nhờ vẽ lại.' : null;
}

/** So many files are named in one row of the log. */
const MOST = 5;
/** For the log of the makers, without any path. */
export function causeOf(missing: readonly Missing[]): string {
  const is = (isThere: boolean) => (isThere ? 'còn' : 'không');
  const shown = missing.slice(0, MOST).map(({ file, hasSmall, original }) => `${file} (ảnh nhỏ: ${is(hasSmall)}, ảnh gốc: ${is(original !== null)})`);
  return `thiếu ${shown.join('; ')}${missing.length > MOST ? ` và ${missing.length - MOST} file khác` : ''}`;
}
