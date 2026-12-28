/** Why ChatGPT gives no picture, as sentences for the person. */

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

export const spent = (back: string | null): Trouble => new Trouble(`Hết lượt vẽ của ChatGPT${back ? `, có lại lúc ${clock(back)}` : ''}.`, 'all', 'spent');
export const capped = (): Trouble =>
  new Trouble('Tài khoản công ty đã hết hạn mức ChatGPT. Nhờ người quản lý tài khoản nạp thêm hoặc nâng hạn mức.', 'all', 'capped');
/** It would go on, but for something the person has not agreed to. */
export const dearer = (): Trouble => new Trouble('Đã hết lượt trong gói ChatGPT nên tạm dừng: vẽ tiếp sẽ trừ vào credit đã mua.', 'all', 'dearer');
export const someoneElse = (): Trouble => new Trouble('ChatGPT trên máy này vừa đổi sang tài khoản khác nên tạm dừng. Bấm vẽ lại để xem tài khoản mới rồi đồng ý.', 'all', 'another account');
export const forFree = (): Trouble => new Trouble('Tài khoản ChatGPT trên máy này đang dùng gói miễn phí nên chưa vẽ ảnh ở đây được.', 'all', 'free');
export const signedOut = (): Trouble => new Trouble('ChatGPT cần bạn đăng nhập lại.', 'all', 'signed out', true);
export const absent = (): Trouble => new Trouble('Không thấy ChatGPT trên máy này nữa. Mở app ChatGPT rồi vẽ lại.', 'all', 'absent');
export const offline = (): Trouble => new Trouble('Mất kết nối với ChatGPT, có mạng lại sẽ tự vẽ tiếp', 'wait', 'offline');

/** So much of what ChatGPT says itself is shown. */
const LONGEST = 200;
const REFUSED = /moderation_blocked|safety system|content policy/i;
const NO_LINE = /error sending request|connection|network|timed? ?out|dns|stream (disconnected|closed)/i;
/** So the image tool begins. The words of the model itself may well be about a "Cartoon Network", and to ask for that again comes to nothing for ever. */
const BY_TOOL = /^\W*image generation failed\b/i;
const NOT_LET_IN = /\b401\b|unauthori[sz]ed|authentication/i;
/** A path, an address or an e-mail. A reason is written into the request, and with that it goes into Git. */
const PRIVATE = /(^|[\s"'`(])(\/|~\/|[a-z]:\\)\S|https?:\/\/|\S@\S/i;

export const isOffline = (words: string): boolean => NO_LINE.test(words);
export const isNotLetIn = (words: string): boolean => NOT_LET_IN.test(words);

/** What the picture was to be. `things`: so many items on it. `isTyped`: in words a person typed for just this picture, which stand in no list. */
export interface About { things: number; isTyped: boolean }

/** `said`: the last words of the model. Told to do so it hands on what the image tool said, and that can be a whole answer of a server. */
export function noPicture(error: TurnError | null | undefined, said: string, { things, isTyped }: About = { things: 1, isTyped: false }): Trouble {
  const { codexErrorInfo: info, message = '' } = error ?? {};
  const [kind = '', about] = typeof info === 'string' ? [info] : Object.entries(info ?? {})[0] ?? [];
  const status = (about as { httpStatusCode?: number | null } | undefined)?.httpStatusCode;
  if (kind === 'unauthorized' || status === 401) return signedOut();
  if (/usageLimit|spendLimit/i.test(kind)) return spent(null);
  if (kind === 'modelNotFound') return new Trouble('Tài khoản này không dùng được model mà Asset Board chọn.', 'model', kind);
  if (['serverOverloaded', 'rateLimitExceeded', 'internalServerError'].includes(kind)) return new Trouble('ChatGPT đang bận, lát nữa tự vẽ tiếp', 'wait', kind);
  if (REFUSED.test(said) || REFUSED.test(message)) {
    const why = 'nhắc tới nhân vật, nhãn hiệu có bản quyền hoặc nội dung họ không cho phép';
    if (things > 1) return new Trouble(`ChatGPT từ chối vẽ tờ này, thường vì một trong ${things} món ${why}. Đổi mô tả món đó rồi vẽ lại.`, 'one', 'refused');
    return new Trouble(`ChatGPT từ chối vẽ, thường vì mô tả ${why}. ${isTyped ? 'Bấm chuột phải vào ô đó, chọn Lấy lại câu mô tả, sửa rồi vẽ lại.' : 'Đổi mô tả rồi vẽ lại.'}`, 'one', 'refused');
  }
  if (/^(http|response)/.test(kind) || (BY_TOOL.test(said) && isOffline(said))) return offline();
  const words = inside(said) || inside(message);
  if (!words) return new Trouble('ChatGPT dừng lại mà không có ảnh.', 'one', kind || 'nothing');
  return new Trouble(PRIVATE.test(words) ? 'ChatGPT không vẽ được ảnh này.' : `ChatGPT không vẽ được ảnh này: ${words}`, 'one', kind || 'words');
}

/** The sentence in an answer of a server, or the words as they are. */
function inside(text: string): string {
  const [, message = text] = /\\*"message\\*"\s*:\s*\\*"(.+?)\\*"/.exec(text) ?? [];
  const words = message.replace(/\\+[nrt]/g, ' ').replace(/\\+/g, '').replace(/\s+/g, ' ').trim();
  return words.length > LONGEST ? `${words.slice(0, LONGEST)}…` : words;
}
