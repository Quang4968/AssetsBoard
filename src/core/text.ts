/** Small text helpers shared by names, tables, searches and prompts. */

/** Text without accents and case, to compare what people typed: "Đồ Chơi" and "do choi" are the same. */
export function fold(text: string): string {
  // Ð and ð look like Đ and đ, and old Vietnamese keyboards type them.
  return text.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[đĐðÐ]/g, 'd').toLowerCase();
}

/** One line. Where a line ended, `glue` keeps the two parts of a description apart; a list mark at the start of a line goes. */
export function oneLine(text: string, glue = ', '): string {
  let all = '';
  for (const part of text.split(/[\r\n\u2028\u2029]+/)) {
    const line = part.replace(/^\s*[-•*+]\s+/, '').replace(/\s+/g, ' ').trim();
    if (all && line) all += /[,;:.!?]$/.test(all) ? ' ' : glue;
    all += line;
  }
  return all;
}

/** "a", "a và b", "a, b và c", "a, b, c và 12 món khác". */
export function listed(words: string[], rest: string, most = 5): string {
  const shown = words.slice(0, words.length > most + 1 ? most : words.length);
  const last = shown.length < words.length ? `${words.length - shown.length} ${rest}` : shown.pop() ?? '';
  return shown.length ? `${shown.join(', ')} và ${last}` : last;
}
