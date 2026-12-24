/** Splits copied text into rows of cells. */

interface Cell { value: string; end: number }

/** A cell that holds an amount: "2", "2 ảnh", "224 px", "224x200", "1.024". */
export const AMOUNT = /^\d[\d.,]*\s*([x×*]\s*\d[\d.,]*)?\s*(px|ảnh|bản)?$/i;

/** `separator` is a tab for cells copied from a spreadsheet, `,` or `;` for a CSV file. Line breaks are LF. */
export function readCells(text: string, separator: string): string[][] {
  const rows: string[][] = [[]];
  for (let at = 0; ; at++) {
    const cell = quoted(text, at, separator) ?? plain(text, at, separator);
    rows.at(-1)!.push(cell.value);
    at = cell.end;
    if (at >= text.length) return rows;
    if (text[at] === '\n') rows.push([]);
  }
}

function plain(text: string, from: number, separator: string): Cell {
  let end = from;
  while (end < text.length && text[end] !== separator && text[end] !== '\n') end++;
  return { value: text.slice(from, end), end };
}

/** A cell in quotes can hold separators, line breaks and doubled quotes. Null when the quote is only a sign in the text, as in `"Gấu" nâu`. */
function quoted(text: string, from: number, separator: string): Cell | null {
  const open = skipSpaces(text, from);
  if (text[open] !== '"') return null;
  let close = text.indexOf('"', open + 1);
  while (close >= 0 && text[close + 1] === '"') close = text.indexOf('"', close + 2);
  if (close < 0) return null;
  const end = skipSpaces(text, close + 1);
  const value = text.slice(open + 1, close).replaceAll('""', '"');
  // No spreadsheet cell holds a tab: such a "cell" is two loose quotes with whole columns between them.
  const whole = end >= text.length || text[end] === '\n' || text[end] === separator;
  return whole && !(separator === '\t' && value.includes('\t')) ? { value, end } : null;
}

function skipSpaces(text: string, from: number): number {
  let at = from;
  while (text[at] === ' ') at++;
  return at;
}
