/** A table pasted from Google Sheets, Excel, a CSV file or a plain list, turned into items. */
import type { TableRow } from '../shared/types.ts';
import { AMOUNT, readCells } from './cells.ts';
import { LIMITS, within } from './defaults.ts';
import { listed, oneLine } from './text.ts';
import { isCounter, readTitles, WORKING, type Field, type Fields } from './titles.ts';

const MOST_ROWS = 500;
/** People often copy a title above the table: the header may stand this far down. */
const HEADER_WITHIN = 5;
/** Words of a name that is made from a sentence. */
const LONGEST_NAME = 6;

type NumberField = 'wanted' | 'size' | 'start';
interface Line { number: number; cells: string[] }

const LABELS: Record<NumberField, string> = { wanted: 'số ảnh cần', size: 'cỡ', start: 'số file bắt đầu' };

/**
 * One item in the person's own words: "Gấu bông, nâu, đeo nơ" is a bear with a note, and so is "Gấu bông. Màu nâu.". Without such a beginning
 * the first words are the name, and the note says all of it.
 */
export function rowOf(text: string): TableRow {
  const whole = oneLine(text).replace(/^[\s,;:.–—-]+/, '');
  const [sentence = '', ...others] = whole.split(/[.!?…]+(?:\s+|$)/);
  const [first, rest] = halves(sentence);
  const words = first.split(' ');
  const [name, note] = words.length > LONGEST_NAME ? [words.slice(0, LONGEST_NAME - 1).join(' '), whole] : [first, [rest, ...others].filter(Boolean).join('. ')];
  return { code: '', name: name.charAt(0).toUpperCase() + name.slice(1), note, wanted: 1, size: null, start: 1 };
}

/** `problems` are sentences for the person, e.g. a line without a name. Rows that can be used are always returned. */
export function readTable(text: string): { rows: TableRow[]; problems: string[] } {
  const { lines, fields, titles } = tableIn(text.replace(/[\uFEFF\u200B]/g, '').replace(/\r\n?/g, '\n').normalize('NFC'));
  const problems = lines.length && !fields.includes('name') ? ['Bảng này không có cột tên món. Đặt tiêu đề cột đó là “Tên” rồi dán lại.'] : [];
  const unused = unusedIn(lines, fields, titles);
  if (unused.length) problems.push(`Không dùng cột ${listed(unused, 'cột khác')}. Tiêu đề dùng được: ${WORKING}.`);
  if (lines.length && !fields.includes('name')) return { rows: [], problems };
  const rows: TableRow[] = [];
  const nameless: number[] = [];
  const wrong: Record<NumberField, number[]> = { wanted: [], size: [], start: [] };
  let left = 0;
  for (const { number, cells } of lines) {
    const all = (field: Field, glue = ' ') => cells.filter((_, i) => fields[i] === field).join(glue);
    const count = <T>(field: NumberField, otherwise: T): number | T => {
      const found = amount(all(field), field === 'size');
      const value = found === null || (field === 'size' && found < LIMITS.size[0]) ? otherwise : within(found, LIMITS[field]);
      if (all(field) && (found === null || value !== found)) wrong[field].push(number);
      return value;
    };
    const name = oneLine(all('name'), ' ');
    const something = cells.some((cell, i) => cell && fields[i]);
    if (!name && something) nameless.push(number);
    if (!name) continue;
    if (rows.length === MOST_ROWS) { left++; continue; }
    const texts = { code: oneLine(all('code'), ' '), name, note: oneLine(all('note', '\n')) };
    rows.push({ ...texts, wanted: count('wanted', 1), size: count('size', null), start: count('start', 1) });
  }

  const at = (numbers: number[]) => `Dòng ${listed(numbers.map(String), 'dòng khác', 8)}`;
  if (nameless.length) problems.push(`${at(nameless)} không có tên nên bị bỏ qua.`);
  for (const field of ['wanted', 'size', 'start'] as const) {
    if (!wrong[field].length) continue;
    const [least, most] = LIMITS[field];
    problems.push(`${at(wrong[field])}: ${LABELS[field]} phải là số từ ${least} đến ${most}. Đã thay bằng giá trị dùng được, hãy xem lại.`);
  }
  if (left) problems.push(`Mỗi lần thêm được nhiều nhất ${MOST_ROWS} món. Còn ${left} món phía sau, hãy dán tiếp phần đó.`);
  if (text.trim() && !rows.length && !nameless.length) problems.push('Không tìm thấy món nào trong phần vừa dán.');
  return { rows, problems };
}

/** What a sentence calls the columns that hold something nobody reads. Only for a table that names its columns. */
function unusedIn(lines: Line[], fields: Fields, titles: string[]): string[] {
  const width = titles.length && Math.max(0, ...lines.map(({ cells }) => cells.length));
  return Array.from({ length: width }, (_, i) => {
    const title = oneLine(titles[i] ?? '', ' ');
    const lost = !fields[i] && !isCounter(title) && lines.some(({ cells }) => cells[i]);
    return lost ? [title ? `“${title}”` : `thứ ${i + 1} (chưa có tiêu đề)`] : [];
  }).flat();
}

/** `titles`: of every column, when the table has a line that names them. */
function tableIn(text: string): { lines: Line[]; fields: Fields; titles: string[] } {
  const tabs = text.includes('\t');
  for (const separator of tabs ? ['\t'] : [';', ',']) {
    const lines = linesIn(text, separator);
    const top = lines.slice(0, HEADER_WITHIN).findIndex(({ cells }) => readTitles(cells));
    const titles = lines[top]?.cells ?? [];
    const fields = readTitles(titles);
    // One column needs no separator: that is a list with a title.
    if (!fields || (!tabs && fields.length === 1)) continue;
    const below = lines.slice(top + 1);
    return { lines: tabs ? below : below.map((line) => rejoin(line, fields, separator)), fields, titles };
  }
  const lines = linesIn(text, '\t');
  const fields = guess(lines);
  if (fields.filter(Boolean).length > 1) return { lines, fields, titles: [] };
  const list = lines.map(({ number, cells }) => ({ number, cells: [cells[fields.indexOf('name')]] }));
  const items = list.length && readTitles(list[0]!.cells) ? list.slice(1) : list;
  return { lines: items.map(({ number, cells }) => ({ number, cells: listItem(cells[0]!) })), fields: ['code', 'name', 'note'], titles: [] };
}

/** Lines with something in them. A cell with only a dash says "nothing", and lists copied from Word have a cell for each bullet or "1.". */
function linesIn(text: string, separator: string): Line[] {
  return readCells(text, separator)
    .map((cells, i) => ({ number: i + 1, cells: cells.map((cell) => cell.trim().replace(/^([-–—•▪◦●○·*+]*|\d{1,3}[.)])$/, '')) }))
    .filter(({ cells }) => cells.some(Boolean));
}

/** More cells than columns come from commas nobody put in quotes: they belong to the description. */
function rejoin({ number, cells }: Line, fields: Fields, separator: string): Line {
  const extra = cells.findLastIndex(Boolean) + 1 - fields.length;
  if (extra <= 0) return { number, cells };
  const at = Math.max(0, fields.indexOf(fields.includes('note') ? 'note' : 'name'));
  return { number, cells: [...cells.slice(0, at), cells.slice(at, at + extra + 1).join(`${separator} `), ...cells.slice(at + extra + 1)] };
}

const NUMBER = /^\d+$/;
const CODE = /^(?=.*[\d_])[\p{L}\d._-]{1,16}$/u;

/** Columns of a table without a header: code, name, note, number of pictures, size. Columns that are empty all the way down do not count. */
function guess(lines: Line[]): Fields {
  const width = Math.max(0, ...lines.map(({ cells }) => cells.length));
  const columns = Array.from({ length: width }, (_, i) => lines.map(({ cells }) => cells[i]).filter(Boolean));
  const fields: Fields = columns.map(() => null);
  const used = [...columns.keys()].filter((i) => columns[i].length);
  const every = (i: number, looks: RegExp) => columns[i].every((cell) => looks.test(cell));
  // Two columns of numbers in front of the names: the first one counts the lines.
  if (used.length > 2 && every(used[0], NUMBER) && every(used[1], NUMBER)) used.shift();
  if (used.length > 1 && every(used[0], CODE)) fields[used.shift()!] = 'code';
  if (used.length) fields[used.shift()!] = 'name';
  for (const i of used) {
    const few = Math.max(...columns[i].map((cell) => amount(cell, true) ?? 0)) <= LIMITS.wanted[1];
    if (!every(i, AMOUNT)) fields[i] = 'note';
    else if (few && !fields.includes('wanted') && !fields.includes('size')) fields[i] = 'wanted';
    else if (!fields.includes('size')) fields[i] = 'size';
  }
  return fields;
}

/** One line of a list as code, name and note: "Gấu bông, nâu", "Gấu bông - nâu", "Gấu bông: nâu". A number of its own in front is the code. */
function listItem(text: string): string[] {
  const [name, note] = halves(text.replace(/^([-–—•▪◦●○·*+]|\d{1,3}[.)](?!\d))\s*/, ''));
  return NUMBER.test(name) && note ? [name, ...halves(note)] : ['', name, note];
}

/** Up to the first line break, comma, colon or dash between spaces. 1,5 and 1:24 and what stands in brackets stay whole. */
function halves(text: string): [string, string] {
  const cut = /\n|[,;:](?!\d)|(?<!\d)[,;:]|\s[-–—]\s/.exec(text.replace(/\([^()]*\)/g, (part) => '_'.repeat(part.length)));
  return cut ? [text.slice(0, cut.index).trim(), text.slice(cut.index + cut[0].length).trim()] : [text.trim(), ''];
}

/** The first number in the text, or the largest: "224 px", "224x200", "1.024", "2 ảnh". */
function amount(text: string, largest: boolean): number | null {
  const numbers = text.match(/\d{1,3}([.,]\d{3})+(?!\d)|\d+/g)?.map((number) => Number(number.replace(/[.,]/g, '')));
  return numbers ? (largest ? Math.max(...numbers) : numbers[0]) : null;
}
