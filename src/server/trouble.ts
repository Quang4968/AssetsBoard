/** Why ChatGPT, or another AI, gives no picture or no words, as sentences for the person. */

/** What a conversation with Codex ended with. */
export interface TurnError { message?: string; codexErrorInfo?: string | Record<string, { httpStatusCode?: number | null } | unknown> | null }

/** one: only this picture. all: nobody else gets one for now either. model: another model may do it. wait: it comes to nothing just now, and later the very same may go well. */
export type Reach = 'one' | 'all' | 'model' | 'wait';

export class Trouble extends Error {
  readonly reach: Reach;
  /** One word for the log. What OpenAI, Codex or the model said is not for there: that may hold what the person has typed, or who they are. */
  readonly kind: string;
  /** OpenAI does not take the sign-in any more. */
  readonly isSignedOut: boolean;
  constructor(sentence: string, reach: Reach = 'one', kind = '', isSignedOut = false) {
    super(sentence);
    this.name = 'Trouble';
    this.reach = reach;
    this.kind = kind;
    this.isSignedOut = isSignedOut;
  }
}

/** 15:34, or 15:34 ngày 28/12 when that is not today. */
export function clock(iso: string, now = new Date()): string {
  const at = new Date(iso);
  const time = `${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')}`;
  return at.toDateString() === now.toDateString() ? time : `${time} ngày ${at.getDate()}/${at.getMonth() + 1}`;
}

export const spent = (back: string | null): Trouble => new Trouble(`Hết lượt của ChatGPT${back ? `, có lại lúc ${clock(back)}` : ''}.`, 'all', 'spent');
export const capped = (): Trouble =>
  new Trouble('Tài khoản công ty đã hết hạn mức ChatGPT. Nhờ người quản lý tài khoản nạp thêm hoặc nâng hạn mức.', 'all', 'capped');
/** It would go on, but for something the person has not agreed to. */
export const dearer = (): Trouble => new Trouble('Đã hết lượt trong gói ChatGPT nên tạm dừng: làm tiếp sẽ trừ vào credit đã mua.', 'all', 'dearer');
export const someoneElse = (): Trouble => new Trouble('ChatGPT trên máy này vừa đổi sang tài khoản khác nên tạm dừng. Bấm lại lần nữa để xem tài khoản mới rồi đồng ý.', 'all', 'another account');
export const forFree = (): Trouble => new Trouble('Tài khoản ChatGPT trên máy này đang dùng gói miễn phí nên chưa vẽ ảnh ở đây được.', 'all', 'free');
export const signedOut = (): Trouble => new Trouble('ChatGPT cần bạn đăng nhập lại.', 'all', 'signed out', true);
export const absent = (): Trouble => new Trouble('Không thấy ChatGPT trên máy này nữa. Mở app ChatGPT rồi vẽ lại.', 'all', 'absent');
export const offline = (): Trouble => new Trouble('Mất kết nối với ChatGPT, có mạng lại sẽ tự vẽ tiếp', 'wait', 'offline');

/** So much of what ChatGPT says itself is shown. */
const LONGEST = 200;
const REFUSED = /moderation_blocked|safety system|content policy/i;
const NO_LINE = /error sending request|routing discovery failed|connection|network|timed? ?out|dns|stream (disconnected|closed)/i;
/** So the image tool begins. The words of the model itself may well be about a "Cartoon Network", and to ask for that again comes to nothing for ever. */
const BY_TOOL = /^\W*image generation failed\b/i;
/** Codex has a word for a model that this account may not use, and OpenAI often says it in a sentence only. */
const NOT_FOR_YOU = /not supported when using codex|\bmodel\b.{0,80}\b(?:is not supported|does not exist|do(?:es)? not have access)/i;
const NOT_LET_IN = /\b401\b|unauthori[sz]ed|authentication/i;
/** A path, an address or an e-mail. A reason is written into the request, and with that it goes into Git. */
const PRIVATE = /(^|[\s"'`(])(\/|~\/|[a-z]:[\\/])\S|https?:\/\/|\S@\S/i;
/** `inside` takes the backslashes out, and with them what tells a path on Windows. */
const ON_WINDOWS = /(^|[^a-z])[a-z]:\\|\\{2,}[\w.-]+\\+[^\\"nrt]/i;

export const isOffline = (words: string): boolean => NO_LINE.test(words);
export const isNotLetIn = (words: string): boolean => NOT_LET_IN.test(words);

/** `kind`: the word that Codex has for it, empty when it has none. */
function partsOf(error: TurnError | null | undefined): { kind: string; message: string; isSignedOut: boolean } {
  const { codexErrorInfo: info, message = '' } = error ?? {};
  const [kind = '', about] = typeof info === 'string' ? [info] : Object.entries(info ?? {})[0] ?? [];
  return { kind, message, isSignedOut: kind === 'unauthorized' || (about as { httpStatusCode?: number | null } | undefined)?.httpStatusCode === 401 };
}
const NOT_ALLOWED = 'Tài khoản này không dùng được model mà Asset Board chọn.';
const BUSY = ['serverOverloaded', 'rateLimitExceeded', 'internalServerError'];

/** What the picture was to be. `things`: so many items on it. `isTyped`: in words a person typed for just this picture, which stand in no list. */
export interface About { things: number; isTyped: boolean }

/** `said`: the last words of the model. Told to do so it hands on what the image tool said, and that can be a whole answer of a server. */
export function noPicture(error: TurnError | null | undefined, said: string, { things, isTyped }: About = { things: 1, isTyped: false }): Trouble {
  const { kind, message, isSignedOut } = partsOf(error);
  if (isSignedOut) return signedOut();
  if (/usageLimit|spendLimit/i.test(kind)) return spent(null);
  if (kind === 'modelNotFound' || NOT_FOR_YOU.test(message)) return new Trouble(NOT_ALLOWED, 'model', kind);
  if (BUSY.includes(kind)) return new Trouble('ChatGPT đang bận, lát nữa tự vẽ tiếp', 'wait', kind);
  if (REFUSED.test(said) || REFUSED.test(message)) {
    const why = 'nhắc tới nhân vật, nhãn hiệu có bản quyền hoặc nội dung họ không cho phép';
    if (things > 1) return new Trouble(`ChatGPT từ chối vẽ tờ này, thường vì một trong ${things} món ${why}. Đổi mô tả món đó rồi vẽ lại.`, 'one', 'refused');
    return new Trouble(`ChatGPT từ chối vẽ, thường vì mô tả ${why}. ${isTyped ? 'Bấm chuột phải vào ô đó, chọn Lấy lại câu mô tả, sửa rồi vẽ lại.' : 'Đổi mô tả rồi vẽ lại.'}`, 'one', 'refused');
  }
  if (/^(http|response)/.test(kind) || (BY_TOOL.test(said) && isOffline(said))) return offline();
  const words = inside(said) || inside(message);
  if (!words) return new Trouble('ChatGPT dừng lại mà không có ảnh.', 'one', kind || 'nothing');
  return new Trouble(PRIVATE.test(words) || ON_WINDOWS.test(said) || ON_WINDOWS.test(message) ? 'ChatGPT không vẽ được ảnh này.' : `ChatGPT không vẽ được ảnh này: ${words}`, 'one', kind || 'words');
}

/** The same when it was only to write something. */
export function noWords(error: TurnError | null | undefined): Trouble {
  const { kind, message, isSignedOut } = partsOf(error);
  if (isSignedOut) return signedOut();
  if (/usageLimit|spendLimit/i.test(kind)) return new Trouble('Hết lượt của ChatGPT nên chưa viết được. Đợi có lượt lại, hoặc chọn AI khác để viết.', 'all', 'spent');
  if (kind === 'modelNotFound' || NOT_FOR_YOU.test(message)) return new Trouble(NOT_ALLOWED, 'model', kind);
  // A model that refuses comes to its end like any other and just says nothing.
  if (!kind || /Policy/.test(kind) || REFUSED.test(message)) return new Trouble('ChatGPT không viết gì cả, thường vì mô tả có nội dung họ không cho phép. Đổi lời rồi thử lại.', 'one', kind || 'nothing');
  if (BUSY.includes(kind)) return new Trouble('ChatGPT đang bận. Đợi một lát rồi thử lại.', 'one', kind);
  if (/^(http|response)/.test(kind)) return noLine();
  return new Trouble('ChatGPT không viết được. Thử lại lần nữa.', 'one', kind);
}
/** For words nobody waits and tries again by themselves. */
export const noLine = (): Trouble => new Trouble('Chưa nối được với ChatGPT. Kiểm tra mạng rồi thử lại.', 'one', 'offline');
export const noWriter = (): Trouble => new Trouble('Tài khoản ChatGPT này không có model nào hợp để viết mô tả. Chọn AI khác để viết.', 'one', 'no model');

/** The sentence in an answer of a server, or the words as they are. */
function inside(text: string): string {
  const [, message = text] = /\\*"message\\*"\s*:\s*\\*"(.+?)\\*"/.exec(text) ?? [];
  const words = message.replace(/\\+[nrt]/g, ' ').replace(/\\+/g, '').replace(/\s+/g, ' ').trim();
  return words.length > LONGEST ? `${words.slice(0, LONGEST)}…` : words;
}
