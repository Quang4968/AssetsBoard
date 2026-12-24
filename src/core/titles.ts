/** What people call the columns of a table. */
import type { TableRow } from '../shared/types.ts';
import { AMOUNT } from './cells.ts';
import { fold } from './text.ts';

export type Field = keyof TableRow;
export type Fields = (Field | null)[];

/** The surest first: of two columns for one field the earlier title wins. */
const TITLES: Record<Field, string[]> = {
  code: ['mã', 'mã món', 'mã item', 'mã vật phẩm', 'mã đồ vật', 'mã đồ', 'mã số', 'mã ảnh', 'mã file', 'id', 'item id', 'code', 'item code', 'sku'],
  name: ['tên', 'tên món', 'tên món đồ', 'tên item', 'tên vật phẩm', 'tên đồ vật', 'tên đồ', 'tên vật', 'tên gọi', 'tên tiếng việt', 'tên sản phẩm',
    'món', 'món đồ', 'item', 'vật phẩm', 'đồ vật', 'name', 'item name'],
  note: ['mô tả', 'mô tả chi tiết', 'mô tả ngắn', 'miêu tả', 'ghi chú', 'chi tiết', 'đặc điểm', 'màu', 'màu sắc', 'chất liệu',
    'note', 'notes', 'description', 'detail', 'details', 'color', 'colour', 'material'],
  wanted: ['số ảnh', 'số ảnh cần', 'số lượng ảnh', 'số lượng', 'sl', 'sl ảnh', 'số hình', 'số bản', 'số biến thể', 'biến thể',
    'variants', 'qty', 'quantity', 'wanted'],
  size: ['cỡ', 'cỡ ảnh', 'kích thước', 'kích thước ảnh', 'kích cỡ', 'kích cỡ ảnh', 'size', 'px', 'cỡ px', 'size px', 'độ phân giải', 'resolution'],
  start: ['số file bắt đầu', 'số bắt đầu', 'bắt đầu', 'bắt đầu từ', 'từ số', 'start'],
};
const ORDER = ['code', 'name', 'wanted', 'size', 'start', 'note'] as const;
/** One title of each field, for a sentence. */
export const WORKING = 'Mã, Tên, Mô tả, Số ảnh, Cỡ, Số file bắt đầu';

/** A line with one of these names the columns, whatever else is in it: no item is called so. */
const NEVER_AN_ITEM = ['stt', 'id', 'code'];
/** Nor does the text of an item begin with one of these, while "Tên lửa" is an item and "màu đỏ" a description. */
const NEVER_A_BEGINNING = ['mô tả', 'miêu tả', 'ghi chú', 'số lượng', 'số ảnh', 'số file', 'số bắt đầu', 'description', 'note'];
/** Columns that only count the lines. */
export const isCounter = (title: string): boolean => title === '#' || ['stt', 'tt', 'no', 'số thứ tự', 'thứ tự'].includes(bare(title));

/** Case, signs and what stands in brackets say nothing. */
const bare = (cell: string): string => cell.replace(/\([^()]*\)|\[[^[\]]*\]/g, ' ').toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim();
/** Accents may be missing. In a title of one short word they may not be others: "mẫu" is not "màu" and "cờ" is not "cỡ". */
const isTitle = (text: string, title: string): boolean =>
  text === title || (fold(text) === fold(title) && (text === fold(text) || title.includes(' ')));
const beginsWith = (text: string, title: string): boolean => text.startsWith(`${title} `) || (text === fold(text) && text.startsWith(`${fold(title)} `));

/** What each column holds, or null when this line does not name the columns. */
export function readTitles(cells: string[]): Fields | null {
  const texts = cells.map(bare);
  // "Tên / Name" is known by either half.
  const halves = cells.map((cell, i) => [texts[i]!, ...cell.split(/[/|\n]/).map(bare)]);
  const fields: Fields = cells.map(() => null);
  const give = (fits: (i: number, title: string) => boolean) => {
    const free = (i: number, field: Field) => !fields[i] && (field === 'note' || !fields.includes(field));
    for (const field of ORDER) for (const title of TITLES[field]) for (const i of cells.keys()) if (free(i, field) && fits(i, title)) fields[i] = field;
  };

  give((i, title) => halves[i]!.some((half) => isTitle(half, title)));
  const named = fields.includes('name') || texts.some((text) => NEVER_AN_ITEM.includes(text));
  // "Tên trong game" is only known by its beginning, and so could "Tên lửa" be: that counts beside a sure title, and never in a line with numbers.
  const sure = fields.some(Boolean) || texts.some((text) => NEVER_A_BEGINNING.some((title) => beginsWith(text, title)));
  if (sure && !cells.some((cell) => AMOUNT.test(cell))) give((i, title) => beginsWith(texts[i]!, title));
  return named || new Set(fields.filter(Boolean)).size > 1 ? fields : null;
}
