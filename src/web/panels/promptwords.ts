/** What the box at the bottom says. */
import type { Ask, RequestPlan } from '../../shared/types.ts';
import { minutes } from './words.ts';

const NEW = 'Gõ mô tả món mới, hoặc gõ <tên> để tạo nhiều món';

/** On the folded box while nothing was typed. `chosen`: so many pictures are chosen. */
export const invitation = (chosen: number): string =>
  (chosen ? `Muốn đổi gì ở ${chosen > 1 ? 'các ' : ''}ảnh này? Nhấn R` : NEW);

/** In the empty field of the open box. */
export function example(chosen: number, together: boolean): string {
  if (!chosen) return NEW;
  if (chosen === 1) return 'Muốn đổi gì ở ảnh này? Ví dụ: đổi nơ sang màu đỏ';
  return together ? 'Tả ảnh mới, các ảnh đã chọn đi kèm làm mẫu' : 'Muốn đổi gì ở các ảnh này?';
}

/** "6 món, 12 ảnh, khoảng 2 phút" */
export const sum = ({ kind }: Ask, plan: RequestPlan): string =>
  `${kind === 'items' ? `${plan.items.length} món, ` : ''}${plan.pictures} ảnh, ${minutes(plan.minutes)}`;
