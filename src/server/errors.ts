/** What goes wrong, as a status and a sentence for the person. */
import { FormatError } from '../core/files.ts';
import { Trouble } from './trouble.ts';

/** The server says no. `message` is for the person: it never holds an address, a key or what someone sent. */
export class Refusal extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.name = 'Refusal'; this.status = status; }
}

/** What a page sent makes no sense: the page is broken, or it is no page of ours. */
export const broken = () => new Refusal(400, 'Dữ liệu gửi lên bị hỏng nên chưa lưu được. Hãy đóng Asset Board rồi mở lại.');

export const codeOf = (error: unknown): string => String((error as { code?: unknown } | null)?.code ?? '');
export const isMissing = (error: unknown): boolean => ['ENOENT', 'ENOTDIR'].includes(codeOf(error));

const AGAIN = 'Hãy thử lại; vẫn lỗi thì đóng Asset Board rồi mở lại.';
const HELD = 'Không mở được file trong thư mục asset-board: phần mềm khác đang dùng file, hoặc máy không cho quyền. '
  + 'Hãy đóng phần mềm đó rồi thử lại.';
const FULL = 'Ổ đĩa đã đầy nên chưa lưu được. Hãy xoá bớt file trên máy rồi thử lại.';
/** What Windows says of a disk, a network or a cloud that does not answer. It has no word of its own for most of that. */
const AWAY = 'Ổ đĩa hoặc ổ mạng chứa project không trả lời. Kiểm tra ổ đĩa, kết nối mạng hoặc OneDrive rồi thử lại.';
/** With its guard against ransomware on, Windows says "no such file" to a program it does not know, in a folder that is there. */
export const shut = () => new Refusal(403, 'Windows đang chặn Asset Board lưu vào thư mục này (Controlled folder access). Cho phép Asset Board trong Windows Security, hoặc mở project ở thư mục khác.');
const DISK: Record<string, string> = {
  EACCES: HELD, EPERM: HELD, EBUSY: HELD, ENOSPC: FULL, EDQUOT: FULL,
  UNKNOWN: AWAY, ETIMEDOUT: AWAY, ECONNRESET: AWAY, ENETUNREACH: AWAY, EHOSTUNREACH: AWAY,
  EROFS: 'Project này nằm ở nơi chỉ cho xem nên không lưu được. Hãy mở bản project nằm trên máy.',
  ENOENT: 'Không thấy thư mục của project nữa, có thể nó vừa bị đổi tên hoặc chuyển chỗ. Hãy mở lại project.',
};

/**
 * Trouble that a person puts right in the window where an AI is connected, by its kind: the states in which the one on this machine cannot be asked, see Local, a key that is
 * not taken, and an account or a key that is not let in, so that it takes another one.
 */
const UNLINKED = ['missing', 'getting', 'apart', 'absent', 'old', 'broken', 'out', 'signing', 'key', 'forbidden', 'closed', 'unverified', 'no Gemini'];

/** The answer to a request that failed. `expected`: no need to look for a fault in the program. */
export function answerTo(error: unknown): { status: number; sentence: string; expected: boolean } {
  if (error instanceof Refusal) return { status: error.status, sentence: error.message, expected: true };
  if (error instanceof Trouble) return { status: UNLINKED.includes(error.kind) ? 424 : 502, sentence: error.message, expected: true };
  if (error instanceof FormatError) return { status: error.newer ? 409 : 400, sentence: error.message, expected: true };
  const code = codeOf(error);
  if (DISK[code]) return { status: 500, sentence: DISK[code], expected: true };
  if (code) return { status: 500, sentence: `Có lỗi khi đọc hoặc ghi file trong thư mục asset-board (${code}). ${AGAIN}`, expected: false };
  return { status: 500, sentence: `Asset Board gặp lỗi ngoài dự kiến. ${AGAIN}`, expected: false };
}
