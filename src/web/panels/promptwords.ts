/** What the box at the bottom says. */
import { isSetUp, MOST_ITEMS } from '../../core/writing.ts';
import type { Ask, Id, Library, Lore, RequestPlan, StyleSet, Writer } from '../../shared/types.ts';
import type { InApp } from './promptapp.ts';
import { minutes } from './words.ts';

/** What comes of the words where pictures are chosen: a new version of each, one new version out of all of them, or a new item that they are only examples for. */
export type Goal = 'each' | 'one' | 'new';

const NEW = 'Gõ mô tả, @ để nhắc ảnh, <tên> để tạo nhiều món';
/** The button that leaves a batch for one item. The note about a mark of the person's own speaks of it. */
export const SINGLE = 'Gõ mô tả một món';
/** In front of the sentence of a batch, and of what it is for. */
export const LOT = 'Cả loạt: ';

/** On the folded box while nothing was typed. `chosen`: so many pictures are chosen. */
export const invitation = (chosen: number): string =>
  (chosen ? `Muốn đổi gì ở ${chosen > 1 ? 'các ' : ''}ảnh này? Nhấn R. Món mới cùng kiểu: M` : NEW);

/** In the empty field of the open box. `isNext`: one item was sent, and the box waits for the next. */
export function example(chosen: number, goal: Goal, { isPart = false, isNext = false } = {}): string {
  if (isNext) return 'Món kế tiếp là gì? Nhấn ↑ để lấy lại câu vừa gửi';
  if (!chosen) return NEW;
  if (isPart) return 'Trong vùng khoanh cần gì? Ví dụ: nơ màu đỏ, có chấm bi';
  if (goal === 'new') return 'Tả món mới, ảnh đang chọn chỉ đi kèm làm mẫu. Ví dụ: kiếm băng, lưỡi xanh trong';
  if (chosen === 1) return 'Muốn đổi gì ở ảnh này? Ví dụ: đổi nơ sang màu đỏ';
  return goal === 'one' ? 'Tả ảnh mới, các ảnh đã chọn đi kèm làm mẫu' : 'Muốn đổi gì ở các ảnh này?';
}

/** The part that a small window goes without, see prompt.css. */
export const SHARED = 'một câu chung cho ';
/** At the top of the open box while its words are the sentence of so many ticked items. */
export const lotWords = (ticked: number): string =>
  `${LOT}${ticked > 1 ? `${SHARED}${ticked} món` : ticked ? 'đang đánh dấu 1 món' : 'chưa đánh dấu món nào'}`;

/** "6 món, 12 ảnh, khoảng 2 phút" */
export function sum(ask: Ask, plan: RequestPlan): string {
  const what = ask.kind === 'items' ? `${plan.items.length} món, ` : ask.kind === 'new' && ask.like?.length ? 'Món mới, ' : '';
  return `${what}${plan.pictures} ảnh, ${minutes(plan.minutes)}`;
}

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
export function lacksStyle(by: Writer['id'], style: StyleSet | null, isLost: boolean, library: Library | null = null): string {
  if (isSetUp(style, library)) return '';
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
