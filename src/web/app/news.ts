/** What the person is told about the files that came into the inbox. */
import { listed } from '../../core/text.ts';
import { HOME } from '../../shared/types.ts';
import type { Id } from '../../shared/types.ts';

/** What one run of the intake brought, for its one notice. Shots are named by their file. */
export interface Batch {
  pictures: number;
  items: Set<Id>;
  /** Shots whose picture came. */
  done: Set<string>;
  /** Sheets with fewer things than asked for, and the items on them. */
  short: { who: string[]; missing: number }[];
  /** By shot, so that each is told once, however often it was looked at. */
  refused: Map<string, { who: string[]; reason: string }>;
}

export const newBatch = (): Batch => ({ pictures: 0, items: new Set(), done: new Set(), short: [], refused: new Map() });

/** Both in one, `b` being the later. A shot that was refused and came after all is no longer news. */
export const joined = (a: Batch, b: Batch): Batch => ({
  pictures: a.pictures + b.pictures, items: new Set([...a.items, ...b.items]), done: new Set([...a.done, ...b.done]),
  short: [...a.short, ...b.short], refused: new Map([...[...a.refused].filter(([shot]) => !b.done.has(shot)), ...b.refused]),
});

export function summary({ pictures, items, short, refused }: Batch): string {
  const byReason = Map.groupBy(refused, ([, { reason }]) => reason);
  return [
    ...(pictures ? [`Đã nhận ${pictures} ảnh cho ${items.size} món.`] : []),
    ...(short.length ? [lacking(short)] : []),
    ...[...byReason].map(([reason, shots]) => {
      const who = new Set(shots.flatMap(([, one]) => one.who));
      return `Không ra ảnh cho ${listed([...who], 'món khác', 4)}: ${reason}`;
    }),
  ].join(' ');
}

/** Which thing is missing nobody can tell: when the model closed the gap, the pictures behind it all went to another item. */
function lacking(short: Batch['short']): string {
  const who = new Set(short.flatMap((one) => one.who));
  const missing = short.reduce((sum, one) => sum + one.missing, 0);
  return `Thiếu ${missing} ảnh trong các món vẽ chung: ${listed([...who], 'món khác', 4)}. Ảnh của chúng có thể nằm nhầm chỗ, hãy xem lại rồi chuyển về đúng món.`;
}

/** Files that belong to no request of the board. */
export const strangers = (files: string[], slug: string): string =>
  `${files.length} file không khớp yêu cầu nào của board này nên chưa vào món nào: `
  + `${listed(files.map((file) => `“${file}”`), 'file khác', 3)}. `
  + `Ảnh cần dùng thì kéo từ thư mục ${HOME}/boards/${slug}/inbox thả vào board, không cần thì xoá file đi.`;
