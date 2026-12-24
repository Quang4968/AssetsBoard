/** Phrases more than one panel uses. */
import type { Host } from '../../shared/types.ts';

export const minutes = (n: number) => (n < 60 ? `khoảng ${n} phút` : `khoảng ${Math.floor(n / 60)} giờ${n % 60 ? ` ${n % 60} phút` : ''}`);

/** 14:05 for today, 22/12 14:05 before that. */
export function moment(iso: string, now = new Date()): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const two = (n: number) => String(n).padStart(2, '0');
  const time = `${two(at.getHours())}:${two(at.getMinutes())}`;
  return at.toDateString() === now.toDateString() ? time : `${at.getDate()}/${at.getMonth() + 1} ${time}`;
}

/** How a request gets to the agent: straight into the chat box, or by the clipboard. The first word of a sentence. */
export const handed = ({ askAgent }: Host['can']): string => (askAgent ? 'Gửi' : 'Chép');

/** What a button is called that hands an unfinished request over once more, or `n` of them in one line. */
export function again({ askAgent }: Host['can'], n = 1): string {
  const all = n > 1 ? `cả ${n} ` : '';
  return askAgent ? `Gửi lại ${all}vào chat` : `Chép lại ${all}yêu cầu`;
}

/** The same for a request that was only just made and the others that are open, `n` in all. */
export const together = ({ askAgent }: Host['can'], n: number): string => (askAgent ? `Gửi cả ${n} vào chat` : `Chép cả ${n} yêu cầu`);
