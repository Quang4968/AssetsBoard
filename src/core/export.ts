/** File names and sizes of the exported pictures, and what to look at before they are written. */
import type { BoardFull, ExportLine, ExportPlan, ExportPreset, ExportProblem, Id, Item, Variant } from '../shared/types.ts';
import { called, picks } from './board.ts';
import { isSafeName, plainSlug } from './ids.ts';
import { lacking } from './missing.ts';
import { fold, listed } from './text.ts';

const MARK = /\{([^{}]*)\}/g;
const KNOWN = ['ma', 'ten', 'bo', 'so', 'so2'];
/** One sentence per file name, but not a screen full of them. */
const MOST_NAMES = 5;
/** A picture that lacks a few pixels is not worth another one: what fits on a sheet may be a little smaller than CELL_SIDE. */
const NEARLY = 0.95;
export const isSmall = ({ size, longest }: Pick<ExportLine, 'size' | 'longest'>): boolean => size !== null && longest < size * NEARLY;
/** About the longest side in px of an item that is drawn alone (measured 926 to 1133). */
const ALONE_SIDE = 900;

/**
 * Every settled variant with its file name and size. `problems` block the export: a missing code, two pictures with one name
 * (case ignored), a name Windows cannot hold, a picture whose own file is not there. `hints` do not.
 */
export function planExport(full: BoardFull): ExportPlan {
  const preset = full.board.export;
  const pattern = preset.pattern.trim().replace(/\.png$/i, '');
  const board = plainSlug(full.board.name) || full.slug;
  const fileOf = (item: Item, slot: number) => `${fileName(pattern, board, item, slot)}.png`;
  const lines = full.items.flatMap((item) => picks(item).map((variant): ExportLine => {
    const size = preset.useSize ? item.size : null;
    return { itemId: item.id, variantId: variant.id, file: fileOf(item, variant.slot ?? 1), size, longest: longestOf(variant, size, preset) };
  }));
  const marks = new Set([...pattern.matchAll(MARK)].map(([, mark]) => markOf(mark!)));
  return { lines, problems: problemsOf(full, pattern, marks, lines), hints: hintsOf(full, lines, fileOf) };
}

/**
 * What a file shows and how it was exported, as the `from` of `Api.putExport`: the same words as long as the board would draw the same
 * picture. So it names the size the picture really gets. Letters, digits, `-`, `_` and `.` only.
 */
export function originOf({ variantId, size, longest }: ExportLine, { square, margin }: ExportPreset): string {
  // The square is as large as asked for, also around a picture that does not fill it.
  return square ? `${variantId}.${size ?? longest}.${margin}` : `${variantId}.${longest}`;
}

const markOf = (text: string): string => fold(text).replace(/[\s_]/g, '');

function fileName(pattern: string, board: string, item: Item, slot: number): string {
  const number = String(item.start + slot - 1);
  const values = new Map([['ma', item.code.trim()], ['ten', plainSlug(item.name)], ['bo', board], ['so', number], ['so2', number.padStart(2, '0')]]);
  return pattern.replace(MARK, (whole, mark: string) => values.get(markOf(mark)) ?? whole);
}

/** A picture never grows. In a square it must fill what the empty border leaves of it. */
function longestOf({ width, height }: Variant, size: number | null, { square, margin }: ExportPreset): number {
  const own = Math.ceil(Math.max(width, height) / (square ? 1 - (2 * margin) / 100 : 1));
  return size === null ? own : Math.min(size, own);
}

const about = (itemId: Id | null, text: string): ExportProblem => ({ text, itemId });

function problemsOf(full: BoardFull, pattern: string, marks: Set<string>, lines: ExportLine[]): ExportProblem[] {
  if (!lines.length) return [about(null, 'Chưa chốt ảnh nào nên chưa có gì để xuất. Chốt ảnh ưng ý của từng món trước.')];
  if (!pattern || [...marks].some((mark) => !KNOWN.includes(mark)) || /[{}]/.test(pattern.replace(MARK, ''))) {
    return [about(null, `Mẫu tên file “${pattern}” không dùng được. Chỉ dùng các dấu {ma}, {ten}, {so}, {so2}, {bo}, ví dụ {ma}-{so}.`)];
  }
  const problems: ExportProblem[] = [];
  const items = new Map(full.items.map((item) => [item.id, item]));
  const names = (ids: Iterable<Id>) => listed([...new Set(ids)].map((id) => called(full, items.get(id)!)), 'món khác');
  const without = (mark: string, value: (item: Item) => string) =>
    new Set(marks.has(mark) ? lines.map(({ itemId }) => itemId).filter((id) => !value(items.get(id)!)) : []);

  const noCode = without('ma', (item) => item.code.trim());
  const noName = without('ten', (item) => plainSlug(item.name));
  if (noCode.size) problems.push(about([...noCode][0]!, `Chưa có mã: ${names(noCode)}. Điền mã, hoặc bỏ {ma} khỏi mẫu tên file.`));
  if (noName.size) problems.push(about([...noName][0]!, `Chưa có tên để đặt cho file: ${names(noName)}. Điền tên, hoặc bỏ {ten} khỏi mẫu tên file.`));

  const complete = lines.filter(({ itemId }) => !noCode.has(itemId) && !noName.has(itemId));
  const own = marks.has('ma') ? 'mã' : marks.has('ten') ? 'tên' : null;
  const unsafe = complete.filter(({ file }) => !isSafeName(file)).map(({ file, itemId }) => about(itemId,
    `Windows không nhận tên file “${file}” của ${names([itemId])}. ${own ? `Đổi ${own} của món, hoặc sửa mẫu tên file.` : 'Sửa mẫu tên file.'}`));
  const twins = Map.groupBy(complete, ({ file }) => file.normalize('NFC').toLowerCase());
  const doubled = [...twins.values()].filter((group) => group.length > 1).map((group) => {
    const ids = new Set(group.map(({ itemId }) => itemId));
    const apart = `Đổi ${own}${marks.has('so') || marks.has('so2') ? ' hoặc số file bắt đầu' : ''} của một món.`;
    const how = ids.size > 1 && own ? apart : `Thêm ${ids.size > 1 ? '{ma}' : '{so}'} vào mẫu tên file.`;
    return about(group[0]!.itemId, `${group.length} ảnh trùng tên file “${group[0]!.file}”: ${names(ids)}. ${how}`);
  });
  for (const list of [unsafe, doubled]) {
    problems.push(...list.slice(0, MOST_NAMES));
    if (list.length > MOST_NAMES) problems.push(about(null, `Còn ${list.length - MOST_NAMES} tên file nữa cũng bị như vậy.`));
  }
  // Known now, and not when half of the files are written.
  const lost = lacking(full, lines.map(({ variantId }) => variantId));
  problems.push(...lost.slice(0, MOST_NAMES).map(({ item, variant, missing }): ExportProblem =>
    ({ ...about(item.id, `Bản ${item.variants.indexOf(variant) + 1} của ${called(full, item)} thiếu file ảnh. ${missing.original === null ? 'Nhấn N để vẽ bản khác' : 'Khôi phục ảnh'}, hoặc chốt bản khác.`), pictureId: variant.id })));
  if (lost.length > MOST_NAMES) problems.push(about(null, `Còn ${lost.length - MOST_NAMES} ảnh nữa cũng thiếu file.`));
  return problems;
}

const SMALL = 'Ảnh nhỏ hơn cỡ đã ghi, xuất ra vẫn nhỏ như vậy';

/** One sentence for each kind of thing that is worth a look, with the names of the items. */
function hintsOf(full: BoardFull, lines: ExportLine[], fileOf: (item: Item, slot: number) => string): ExportProblem[] {
  type Found = [item: Item, detail: string][];
  const [many, jumped, onSheet, largest]: [Found, Found, Found, Found] = [[], [], [], []];
  for (const [id, own] of Map.groupBy(lines, ({ itemId }) => itemId)) {
    const item = full.items.find((one) => one.id === id)!;
    const slots = picks(item).map(({ slot }) => slot ?? 1);
    const last = slots.at(-1)!;
    if (slots.length > item.wanted) many.push([item, `chốt ${slots.length}, chỉ cần ${item.wanted}`]);
    // The item needed more pictures when this one was settled. It would not take the place of the file the game has.
    else if (last > item.wanted) {
      const [now, free] = [fileOf(item, last), fileOf(item, 1 + slots.findIndex((slot, i) => slot !== i + 1))];
      if (now !== free) jumped.push([item, `${now}, còn trống ${free}`]);
    }
    const small = Map.groupBy(own.filter(isSmall), ({ variantId }) => (growsAlone(full, item, variantId) ? onSheet : largest));
    for (const [found, few] of small) found.push([item, `${Math.min(...few.map(({ longest }) => longest))} px, cỡ ghi ${item.size} px`]);
  }
  const say = (found: Found, before: string, after: string): ExportProblem[] => {
    const names = listed(found.map(([item, detail]) => `${called(full, item)} (${detail})`), 'món khác');
    return found.length ? [about(found[0]![0].id, `${before}: ${names}. ${after}`)] : [];
  };
  return [
    ...say(many, 'Chốt nhiều hơn số ảnh cần', 'Bỏ chốt ảnh thừa, hoặc tăng số ảnh cần.'),
    ...say(jumped, 'Số trong tên file bị nhảy', 'Bỏ chốt rồi chốt lại ảnh đó thì nó lấy tên còn trống.'),
    ...say(onSheet, SMALL, `Vẽ riêng món đó thì được ảnh lớn hơn, tới khoảng ${ALONE_SIDE} px, hoặc giảm cỡ.`),
    ...say(largest, SMALL, 'Ảnh đã lớn hết mức, hãy giảm cỡ.'),
  ];
}

/** Whether another picture of the item, drawn alone, would be larger: this one was cut from a sheet with several items. Of a person's own nobody can say so. */
function growsAlone({ requests }: BoardFull, item: Item, variantId: Id): boolean {
  const { requestId, width, height } = item.variants.find(({ id }) => id === variantId)!;
  const shots = requests.find(({ id }) => id === requestId)?.shots ?? [];
  const own = shots.filter(({ items }) => items.includes(item.id));
  // It may have come from the row of another item.
  return Math.max(width, height) < ALONE_SIDE && (own.length ? own : shots).some(({ items }) => items.length > 1);
}
