/** Lines of the table beside the pasted text. */
import type { BoardFull, TableRow } from '../../shared/types.ts';
import { h, setText, type Part } from '../app/dom.ts';

export interface Line {
  key: string;
  row: TableRow;
  /** The board already has an item with this code or this name. */
  known: boolean;
  on: boolean;
}

/** Case does not matter, accents do: "dưa" and "dừa" are two items. */
const same = (text: string) => text.normalize('NFC').trim().toLowerCase();

/** Ticked unless it is already on the board; `byHand` holds what the person decided otherwise. */
export function tableLines(rows: TableRow[], { items }: BoardFull, byHand: ReadonlyMap<string, boolean>): Line[] {
  const taken = (field: 'code' | 'name') => new Set(items.map((item) => same(item[field])).filter(Boolean));
  const codes = taken('code');
  const names = taken('name');
  const met = new Map<string, number>();
  return rows.map((row) => {
    const what = `${same(row.code)}/${same(row.name)}`;
    const nth = met.get(what) ?? 0;
    met.set(what, nth + 1);
    const key = `${what}/${nth}`;
    const known = codes.has(same(row.code)) || names.has(same(row.name));
    return { key, row, known, on: byHand.get(key) ?? !known };
  });
}

export function tableLine(tick: (on: boolean) => void): Part<Line> {
  const box = h('input', { type: 'checkbox', onchange: () => tick(box.checked) });
  const [code, note] = [h('td', { class: 'cut' }), h('td', { class: 'cut' })];
  const [wanted, size, start] = [h('td', { class: 'number-cell' }), h('td', { class: 'number-cell' }), h('td', { class: 'number-cell start-cell' })];
  const name = h('span', { class: 'cut' });
  const there = h('span', { class: 'known' }, 'đã có');
  const el = h('tr', null, h('td', { class: 'tick-cell' }, box), code, h('td', null, h('span', { class: 'paste-name' }, name, there)), note, wanted, size, start);
  return {
    el,
    update({ row, known, on }) {
      box.checked = on;
      box.setAttribute('aria-label', `Thêm ${row.name || row.code}`);
      el.classList.toggle('off', !on);
      for (const [cell, text] of [[code, row.code], [name, row.name], [note, row.note]] as const) { setText(cell, text); cell.title = text; }
      setText(wanted, String(row.wanted));
      setText(size, row.size ? `${row.size} px` : 'gốc');
      setText(start, String(row.start));
      there.hidden = !known;
    },
  };
}
