/** Phrases more than one panel uses. */
import type { Way } from '../app/way.ts';

export const minutes = (n: number) => (n < 60 ? `khoảng ${n} phút` : `khoảng ${Math.floor(n / 60)} giờ${n % 60 ? ` ${n % 60} phút` : ''}`);

/** 14:05 for today, 22/12 14:05 before that. */
export function moment(iso: string, now = new Date()): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const two = (n: number) => String(n).padStart(2, '0');
  const time = `${two(at.getHours())}:${two(at.getMinutes())}`;
  return at.toDateString() === now.toDateString() ? time : `${at.getDate()}/${at.getMonth() + 1} ${time}`;
}

/** What a button is called that has an unfinished request drawn after all, or `n` of them at once. */
export function again(way: Way, n = 1): string {
  const all = n > 1 ? `cả ${n} ` : '';
  return { chatgpt: n > 1 ? `Vẽ tiếp ${all}yêu cầu` : 'Vẽ tiếp', chat: `Gửi lại ${all}vào chat`, copy: `Chép lại ${all}yêu cầu` }[way];
}

/** What that does with the pictures that are here already. */
export const onlyMissing = (way: Way): string =>
  `${{ chatgpt: 'Vẽ tiếp chỉ vẽ', chat: 'Gửi lại chỉ xin', copy: 'Chép lại chỉ xin' }[way]} những ảnh còn thiếu, ảnh đã về giữ nguyên.`;

/** The same for a request that was only just made and the others that are open, `n` in all. */
export const together = (way: Way, n: number): string => ({ chatgpt: `Vẽ cả ${n} yêu cầu`, chat: `Gửi cả ${n} vào chat`, copy: `Chép cả ${n} yêu cầu` }[way]);
