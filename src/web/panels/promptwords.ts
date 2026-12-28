/** What the box at the bottom says. */
import type { Ask, Lore, RequestPlan, Writer } from '../../shared/types.ts';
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

/** What is lent to them: "Kèm 2 skill, ghi nhớ" */
export function lentWords(lore: readonly Lore[] | null): string {
  const count = (kind: Lore['kind']) => lore?.filter((one) => one.isOn && one.kind === kind).length ?? 0;
  const [skills, notes] = [count('skill'), count('notes')];
  const words = [skills && `${skills} skill`, notes && (notes > 1 ? `${notes} ghi nhớ` : 'ghi nhớ')].filter(Boolean).join(', ');
  return words ? `Kèm ${words}` : 'Thêm skill, ghi nhớ';
}
