/** What the box at the bottom says. */
import { isSetUp, MOST_ITEMS } from '../../core/writing.ts';
import type { Ask, Id, Lore, RequestPlan, StyleSet, Writer } from '../../shared/types.ts';
import type { InApp } from './promptapp.ts';
import { minutes } from './words.ts';

const NEW = 'Gõ mô tả, @ để nhắc ảnh, <tên> để tạo nhiều món';

/** On the folded box while nothing was typed. `chosen`: so many pictures are chosen. */
export const invitation = (chosen: number): string =>
  (chosen ? `Muốn đổi gì ở ${chosen > 1 ? 'các ' : ''}ảnh này? Nhấn R` : NEW);

/** In the empty field of the open box. */
export function example(chosen: number, together: boolean, isPart = false): string {
  if (!chosen) return NEW;
  if (isPart) return 'Trong vùng khoanh cần gì? Ví dụ: nơ màu đỏ, có chấm bi';
  if (chosen === 1) return 'Muốn đổi gì ở ảnh này? Ví dụ: đổi nơ sang màu đỏ';
  return together ? 'Tả ảnh mới, các ảnh đã chọn đi kèm làm mẫu' : 'Muốn đổi gì ở các ảnh này?';
}

/** "6 món, 12 ảnh, khoảng 2 phút" */
export const sum = ({ kind }: Ask, plan: RequestPlan): string =>
  `${kind === 'items' ? `${plan.items.length} món, ` : ''}${plan.pictures} ảnh, ${minutes(plan.minutes)}`;

/** How people call the AIs that write. */
export const WHO: Record<Writer['id'], string> = { chatgpt: 'ChatGPT', gemini: 'Gemini', claude: 'Claude' };
/** The same in the menu, with the way they are asked. */
export const withWay = ({ id, way }: Writer): string => `${WHO[id]}${way === 'here' ? ' trên máy này' : way === 'key' ? ', dùng khoá' : ', chưa nối'}`;

/** An AI that writes. `done` of `all` items are written, 0 of 0 for the words of the box. `app`: null when nobody has to do anything in the Claude app for it. */
export interface Doing { by: Writer['id']; app: InApp | null; done: number; all: number }
/** What it is doing, or what it waits for. */
export function doing({ by, app, done, all }: Doing): string {
  if (app === 'away') return 'Vào app Claude, thấy câu gõ sẵn ở đó thì bấm gửi.';
  if (app === 'sent') {
    if (done) return `Đã tả ${done}/${all}. Bấm gửi câu mới trong app Claude để tả tiếp.`;
    const times = Math.ceil(all / MOST_ITEMS);
    return `Bấm gửi câu có sẵn trong app Claude.${times > 1 ? ` ${all} món nên phải gửi ${times} lần.` : ''}`;
  }
  const what = `${WHO[by]} ${all ? `đang tả, ${done}/${all}` : 'đang viết…'}`;
  return app === 'late' ? `${what}${all ? '.' : ''} Lâu quá thì xem app Claude, có thể nó đang hỏi bạn.` : what;
}

/** Before an AI writes: that it has no style to go by. Nothing when it has one. `isLost`: the board has one, but it is not here or cannot be read. */
export function lacksStyle(by: Writer['id'], style: StyleSet | null, isLost: boolean): string {
  if (isSetUp(style)) return '';
  const why = style ? `Bộ ${style.name} chưa có quy tắc hay ảnh mẫu` : isLost ? 'Không tìm thấy bộ phong cách' : 'Chưa chọn phong cách';
  return `${why} nên ${WHO[by]} chưa biết game trông thế nào.`;
}
/** Once it has written: in which style that was. `styleId`: the one it went by. `saw`: pictures that were there already show a style as well. */
export function wroteIn({ by, styleId, saw }: { by: Writer['id']; styleId: Id | null; saw: boolean }, style: StyleSet | null, styles: readonly StyleSet[]): string {
  const then = styles.find(({ id }) => id === styleId);
  if (!then) return `${WHO[by]} đã viết lại${saw ? '' : ', chưa theo bộ phong cách nào'}.`;
  return `${WHO[by]} đã viết theo bộ ${then.name}${style && style.id !== styleId ? `, chưa theo ${style.name}` : ''}.`;
}

/** What is lent to them: "Kèm 2 skill, ghi nhớ" */
export function lentWords(lore: readonly Lore[] | null): string {
  const count = (kind: Lore['kind']) => lore?.filter((one) => one.isOn && one.kind === kind).length ?? 0;
  const [skills, notes] = [count('skill'), count('notes')];
  const words = [skills && `${skills} skill`, notes && (notes > 1 ? `${notes} ghi nhớ` : 'ghi nhớ')].filter(Boolean).join(', ');
  return words ? `Kèm ${words}` : 'Thêm skill, ghi nhớ';
}
