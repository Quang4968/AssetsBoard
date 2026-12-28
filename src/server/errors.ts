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
const DISK: Record<string, string> = {
  EACCES: HELD, EPERM: HELD, EBUSY: HELD, ENOSPC: FULL, EDQUOT: FULL,
  EROFS: 'Project này nằm ở nơi chỉ cho xem nên không lưu được. Hãy mở bản project nằm trên máy.',
  ENOENT: 'Không thấy thư mục của project nữa, có thể nó vừa bị đổi tên hoặc chuyển chỗ. Hãy mở lại project.',
};

/** The answer to a request that failed. `expected`: no need to look for a fault in the program. */
export function answerTo(error: unknown): { status: number; sentence: string; expected: boolean } {
  if (error instanceof Refusal) return { status: error.status, sentence: error.message, expected: true };
  if (error instanceof Trouble) return { status: 502, sentence: error.message, expected: true };
  if (error instanceof FormatError) return { status: error.newer ? 409 : 400, sentence: error.message, expected: true };
  const code = codeOf(error);
  if (DISK[code]) return { status: 500, sentence: DISK[code], expected: true };
  if (code) return { status: 500, sentence: `Có lỗi khi đọc hoặc ghi file trong thư mục asset-board (${code}). ${AGAIN}`, expected: false };
  return { status: 500, sentence: `Asset Board gặp lỗi ngoài dự kiến. ${AGAIN}`, expected: false };
}
