/**
 * What Gemini is asked through the Antigravity CLI, and what is to be read in what it says. That program takes no schema for an answer, and when something goes wrong it
 * tells so in the middle of the text and ends like any other time.
 */
import { trimLent } from '../core/writing.ts';
import { FULL } from './agyprogram.ts';
import type { Question } from './chatgpt.ts';
import { codeOf } from './errors.ts';
import { LineError } from './line.ts';
import { clock, Trouble } from './trouble.ts';

/** Bytes. Of a longer text the end is lost on the way, and nobody is told: https://github.com/google-antigravity/antigravity-cli/issues/979 */
const MOST_TEXT = 180_000;
/** Bytes of all pictures. In place of those that are too many for it Google gets a line of text. */
const MOST_PICTURES = 18_000_000;
/** So many beginnings of an object are tried in an answer. */
const TRIES = 100;

/** The question in the parts that the program takes. Fails with Trouble when it is too long. */
export function partsOf({ system, text, schema, pictures }: Question): object[] {
  let [count, bytes] = [0, 0];
  // The last ones show the style, and its rules are in the text as well.
  while (count < pictures.length && (bytes += pictures[count]!.length) <= MOST_PICTURES) count++;
  const head = [
    system, `Answer with one JSON object that fits this schema, and with nothing else: ${JSON.stringify(schema)}`,
    count < pictures.length && `Of the ${pictures.length} pictures that are spoken of below only the first ${count} go along. The others were too large.`, '',
  ].filter((one) => one !== false).join('\n\n');
  const rest = trimLent(text, MOST_TEXT - Buffer.byteLength(head));
  if (rest === null) throw new Trouble('Nội dung gửi đi dài quá nên Gemini trên máy này không đọc hết được. Rút ngắn mô tả, hoặc chọn ít món hơn, rồi thử lại.', 'one', 'too long');
  return [{ type: 'text', text: head + rest }, ...pictures.slice(0, count).map((data) => ({ type: 'image', mimeType: 'image/png', data: data.toString('base64') }))];
}

/** The first object in a text that has all that the schema asks for, as JSON. A model likes to say something before it, or to put a frame around it. */
export function answerIn(said: string, schema: object): string | null {
  const { required = [] } = schema as { required?: string[] };
  let from = said.indexOf('{');
  for (let tries = 0; from >= 0 && tries < TRIES; tries++, from = said.indexOf('{', from + 1)) {
    const piece = objectAt(said, from);
    try {
      const value = JSON.parse(piece ?? '');
      if (required.every((name) => name in value)) return piece;
    } catch { /* no object begins there */ }
  }
  return null;
}
/** Up to the bracket that closes the one there. Those between quotes do not count. */
function objectAt(text: string, from: number): string | null {
  let depth = 0;
  for (const { 0: sign, index } of text.slice(from).matchAll(/"(?:[^"\\]|\\.)*"|[{}]/gs)) {
    if (sign === '{') depth++;
    if (sign === '}' && --depth === 0) return text.slice(from, from + index + 1);
  }
  return null;
}

/** The button for the window where it is fetched and where the person signs in. The page shows it beside such a sentence, see UNLINKED in errors.ts. */
const THERE = 'Bấm “Cách nối Gemini…” để';
/**
 * Why there is no answer. A `kind` that is also the name of a state, see Local, means that Gemini is in that state now. The first sign that fits counts. What says "too much"
 * also comes when Google takes the words for those of a program that it does not want, and then it is no use to wait.
 */
const SIGNS: [sign: RegExp, kind: string, sentence: string][] = [
  [/VALIDATION_REQUIRED|verify your account/i, 'unverified', 'Google muốn bạn xác minh tài khoản trước. Mở app Antigravity hoặc trang tài khoản Google để xác minh, xong rồi thử lại.'],
  [/disabled in this account/i, 'closed', 'Google đã tắt Antigravity của tài khoản này nên Gemini trên máy không viết được. Dùng khoá Gemini, hoặc chọn AI khác để viết.'],
  [/not eligible for|SUBSCRIPTION_REQUIRED|not currently available in your subscription|sign in with another account/i, 'forbidden', 'Tài khoản Google này chưa dùng được Antigravity, có thể vì tuổi, quốc gia hoặc gói của công ty. Đăng nhập tài khoản khác, hoặc dùng khoá Gemini.'],
  [/prepaid (?:balance|AI credits)|spending limit/i, 'capped', 'Công ty của bạn đã hết tiền hoặc chạm hạn mức cho Antigravity. Nhờ người quản lý tài khoản nạp thêm, hoặc chọn AI khác để viết.'],
  [/no longer supported/i, 'old', `Google không nhận bản Antigravity CLI trên máy này nữa. ${THERE} tải bản mới.`],
  [/blocked by (?:Gemini's filters|content safety)/i, 'refused', 'Gemini không viết vì lời mô tả hoặc ảnh có nội dung họ không cho phép. Đổi lời rồi thử lại.'],
  [/RESOURCE_EXHAUSTED|code 429/, 'hurried', 'Gemini đang bị hỏi dồn, hoặc không nhận câu này. Đợi một phút rồi thử lại. Vẫn vậy thì bỏ bớt skill và ghi nhớ dùng kèm.'],
  [/UNAUTHENTICATED|code 401|not logged in|Authentication (?:required|expired)/i, 'out', `Google cần bạn đăng nhập lại. ${THERE} đăng nhập.`],
  [/NOT_FOUND|code 404|unknown model|\bmodel\b.{0,80}\b(?:unavailable|not available)/i, 'no model', 'Gemini vừa trục trặc. Bấm lại lần nữa.'],
  [/PERMISSION_DENIED|code 403/, 'forbidden', 'Google chưa cho tài khoản này dùng Gemini trên máy. Đăng nhập tài khoản khác, hoặc dùng khoá Gemini.'],
  [/UNAVAILABLE|code 50\d|high traffic/, 'busy', 'Gemini đang quá tải. Đợi một lát rồi thử lại.'],
  [/network issue|request failed:|stream idle timeout|no such host|TLS handshake|connection (?:reset|refused)|\bEOF\b/i, 'offline', 'Chưa nối được với Gemini. Kiểm tra mạng rồi thử lại.'],
];
const SPENT = /(?:quota|usage)(?: limit)? reached|QUOTA_EXHAUSTED/i;
/** e.g. 4h33m33s */
const LEFT = /Resets in ((?:\d+(?:\.\d+)?(?:ns|us|µs|μs|ms|h|m|s))+)/;
const UNITS: Record<string, number> = { h: 3_600_000, m: 60_000, s: 1000, ms: 1 };

/** When the plan goes on, if it says so. */
export function backIn(said: string, now = new Date()): string | null {
  const [, left = ''] = LEFT.exec(said) ?? [];
  const ms = [...left.matchAll(/([\d.]+)(ms|us|µs|μs|ns|h|m|s)/g)].reduce((sum, [, count, unit]) => sum + Number(count) * (UNITS[unit!] ?? 0), 0);
  return ms ? new Date(now.getTime() + ms).toISOString() : null;
}
export const spentUntil = (back: string | null): Trouble =>
  new Trouble(`Hết lượt Gemini của tài khoản này${back ? `, có lại lúc ${clock(back)}` : ''}. Cần ngay thì chọn AI khác để viết.`, 'one', 'spent');

/** Only for a text without an answer: a good one may well speak of a broken connection. `end`: how the conversation has ended. */
export function troubleIn(said: string, end = 'end_turn', now = new Date()): Trouble {
  if (SPENT.test(said)) return spentUntil(backIn(said, now));
  const [, kind, sentence] = SIGNS.find(([sign]) => sign.test(said)) ?? [];
  if (kind) return new Trouble(sentence!, 'one', kind, kind === 'out');
  if (end === 'refusal') return troubleIn("blocked by Gemini's filters");
  if (end !== 'end_turn') return new Trouble('Gemini chưa viết xong. Thử lại lần nữa.', 'one', 'unfinished');
  if (!said.trim()) return new Trouble('Gemini không viết gì cả, có thể vì mô tả có nội dung họ không cho phép. Đổi lời rồi thử lại.', 'one', 'nothing');
  return said.includes('⚠') ? new Trouble('Gemini không viết được. Thử lại lần nữa.', 'one', 'strange') : new Trouble('Gemini trả lời không đúng dạng cần thiết. Thử lại lần nữa.', 'one', 'no JSON');
}

/** What the person hears who asks while Gemini cannot answer, by the state that it is in. */
export function notNow(state: 'missing' | 'old' | 'broken' | 'out' | 'getting' | 'signing' | 'offline'): Trouble {
  const sentences = {
    missing: `Máy này chưa có Gemini. ${THERE} tải về.`, old: `Chương trình Gemini trên máy này đã cũ. ${THERE} tải bản mới.`, out: `Gemini cần bạn đăng nhập Google. ${THERE} đăng nhập.`,
    broken: 'Chương trình Gemini trên máy này không khởi động được. Thử lại lần nữa, hoặc tải bản mới. Tải rồi mà vẫn vậy thì dùng khoá Gemini.',
    getting: 'Đang tải Gemini về máy này. Tải xong rồi bấm lại.', signing: 'Đang chờ bạn đăng nhập Google trong trình duyệt. Xong rồi bấm lại.', offline: 'Chưa nối được với Gemini. Kiểm tra mạng rồi thử lại.',
  };
  return new Trouble(sentences[state], 'one', state, state === 'out');
}

/** The same for what went wrong on the line to that program. `isAsked`: there was a question. */
export function troubleOf(error: unknown, isAsked: boolean): Trouble {
  if (error instanceof Trouble) return error;
  if ((error as Error | null)?.name === 'TimeoutError') return new Trouble('Gemini trả lời quá lâu. Thử lại lần nữa.', 'one', 'late');
  if (FULL.includes(codeOf(error))) return new Trouble('Ổ đĩa đã đầy nên Gemini chưa viết được. Xoá bớt file trên máy rồi thử lại.', 'one', 'no room');
  if (!(error instanceof LineError)) return new Trouble('Gemini không viết được. Thử lại lần nữa.', 'one', codeOf(error) || 'unexpected');
  if (error.code === -32000) return notNow('out');
  if (error.kind === 'silent') return notNow('offline');
  if (error.kind === 'gone') return isAsked ? new Trouble('Gemini vừa bị tắt giữa chừng. Thử lại lần nữa.', 'one', 'gone') : notNow('broken');
  return troubleIn(`⚠ ${error.message}`);
}
