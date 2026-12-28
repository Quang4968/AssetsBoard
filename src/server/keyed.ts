/** Gemini and Claude over the web, each with a key of the person's own: one question, one answer, and nothing stays there that need not. */
import type { Question } from './chatgpt.ts';
import { clock, Trouble } from './trouble.ts';

export interface Asker {
  /** The answer, JSON by the schema of the question. Fails with Trouble. */
  ask(call: typeof fetch, key: string, question: Question, signal: AbortSignal): Promise<string>;
  /** Fails when this key opens nothing. It costs nothing. */
  check(call: typeof fetch, key: string): Promise<void>;
}

/** ms. An answer takes some seconds. */
const LATE = 90_000;
const QUICK = 15_000;

interface Answer { status: number; json: any }
/** `who`: how a person calls it. */
async function send(who: string, call: typeof fetch, address: string, headers: Record<string, string>, body: object | null, signal: AbortSignal): Promise<Answer> {
  try {
    const response = await call(address, { method: body ? 'POST' : 'GET', headers: { ...(body && { 'content-type': 'application/json' }), ...headers }, ...(body && { body: JSON.stringify(body) }), signal, redirect: 'error' });
    // Also the end of it may be late, or never come.
    const text = await response.text();
    let json: unknown = null;
    try { json = JSON.parse(text); } catch { /* a page of something on the way */ }
    // Google sends what went wrong as a list of one.
    return { status: response.status, json: Array.isArray(json) ? json[0] : json };
  } catch (error) {
    if (signal.aborted && (signal.reason as Error | undefined)?.name !== 'TimeoutError') throw signal.reason;
    throw new Trouble(signal.aborted ? `${who} trả lời quá lâu. Thử lại lần nữa.` : `Chưa nối được với ${who}. Kiểm tra mạng rồi thử lại.`, 'one', signal.aborted ? 'late' : 'offline');
  }
}
const within = (signal: AbortSignal | null, ms: number): AbortSignal => (signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms));
const isBusy = (status: number): boolean => status >= 500;
const busy = (who: string): Trouble => new Trouble(`${who} đang quá tải. Đợi một lát rồi thử lại.`, 'one', 'busy');
const hurried = (who: string): Trouble => new Trouble(`${who} đang bị hỏi dồn. Đợi một phút rồi thử lại.`, 'one', 'hurried');
/** What the makers say themselves is in English and meant for developers: only its code goes along, for whoever helps. */
const strange = (who: string, status: number, kind: unknown): Trouble => new Trouble(`${who} không trả lời được (${status}${typeof kind === 'string' && /^\w{1,40}$/.test(kind) ? ` ${kind}` : ''}). Thử lại lần nữa.`, 'one', 'strange');

// ---------------------------------------------------------------- Gemini

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
/** Quick, good with words, and open to keys that cost nothing. Names come and go: when one is gone the next is asked. */
const GEMINIS = ['gemini-helium', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'];
const geminiKey = (key: string) => ({ 'x-goog-api-key': key, 'api-revision': '2026-05-20' });

/** Google counts the days in California. */
function newDay(now = new Date()): string {
  const [hours = 0, minutes = 0] = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Los_Angeles', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now).split(':').map(Number);
  return clock(new Date(now.getTime() + (24 * 60 - hours * 60 - minutes) * 60_000).toISOString(), now);
}
/** Why its filters stop a question or an answer, see https://aistudio.google.com/docs/api-errors. The code may stand at the end of an address. */
const BLOCKED = /(?:^|\W)(?:image_)?(?:safety|jailbreak|recitation|prohibited_content|spii|blocklist|content_blocked)$/i;
/** `error`: `code` is a word, or a number with the word in `status`. A key that is wrong or of an old kind is told in several ways. */
function noGemini({ status, json }: Answer, error = json?.error): Trouble {
  const code = [error?.code, error?.status].find((one) => typeof one === 'string') ?? '';
  const all = JSON.stringify(error ?? '');
  if (status === 401 || (status === 400 && /api[ _]key/i.test(all))) return new Trouble('Google không nhận khoá Gemini này. Chép lại khoá trong Google AI Studio, hoặc tạo khoá mới. Khoá vừa tạo thì đợi một phút rồi thử lại.', 'one', 'key');
  if (BLOCKED.test(code)) return new Trouble('Gemini không viết vì lời mô tả hoặc ảnh có nội dung họ không cho phép. Đổi lời rồi thử lại.', 'one', 'refused');
  if (status === 402) return new Trouble('Tài khoản Gemini trả trước đã hết tiền. Nạp thêm trong Google AI Studio rồi thử lại.', 'one', 'unpaid');
  // Google turns down old keys without limits as well, and those that were found lying around somewhere.
  if (status === 403 || /^failed_precondition$/i.test(code)) return new Trouble('Google chưa cho khoá Gemini này trả lời. Tạo khoá mới trong Google AI Studio; vẫn vậy thì xem ở đó project có cần xác minh không.', 'one', 'forbidden');
  if (status === 429) return /quota_exceeded|PerDay/.test(all) ? new Trouble(`Hết lượt Gemini của hôm nay, có lại lúc ${newDay()}. Cần ngay thì chọn AI khác để viết.`, 'one', 'spent') : hurried('Gemini');
  return isBusy(status) ? busy('Gemini') : strange('Gemini', status, code);
}

export const askGemini: Asker = {
  async ask(call, key, { system, text, schema, pictures }, signal) {
    let answer: Answer = { status: 404, json: null };
    for (const model of GEMINIS) {
      answer = await send('Gemini', call, `${GEMINI}/interactions`, geminiKey(key), {
        model, system_instruction: system, store: false, generation_config: { thinking_level: 'low' },
        input: [{ type: 'text', text }, ...pictures.map((data) => ({ type: 'image', mime_type: 'image/png', data: data.toString('base64') }))],
        response_format: { type: 'text', mime_type: 'application/json', schema },
      }, within(signal, LATE));
      if (answer.status !== 404) break;
    }
    if (answer.status !== 200) throw noGemini(answer);
    const { status, errors } = Object(answer.json) as { status?: string; errors?: unknown };
    if (status === 'incomplete') throw new Trouble('Gemini chưa viết xong. Thử lại lần nữa.', 'one', 'unfinished');
    if (status !== 'completed') throw noGemini(answer, Array.isArray(errors) ? errors[0] : undefined);
    const steps: { type?: string; content?: { type?: string; text?: string }[] }[] = Array.isArray(answer.json?.steps) ? answer.json.steps : [];
    const said = steps.filter(({ type }) => type === 'model_output').flatMap(({ content }) => (Array.isArray(content) ? content : [])).map((part) => (part.type === 'text' ? part.text ?? '' : '')).join('');
    if (!said) throw new Trouble('Gemini không viết gì cả, có thể vì mô tả có nội dung họ không cho phép. Đổi lời rồi thử lại.', 'one', 'nothing');
    return said;
  },
  async check(call, key) {
    const answer = await send('Gemini', call, `${GEMINI}/models?pageSize=1`, geminiKey(key), null, within(null, QUICK));
    if (answer.status !== 200) throw noGemini(answer);
  },
};

// ---------------------------------------------------------------- Claude

const CLAUDE = 'https://api.anthropic.com/v1';
/** The first one is closed to companies that let nothing be kept, and to some until their administrator opens it. */
const CLAUDES = ['claude-opus-5-6', 'claude-opus-5-5'];
const claudeKey = (key: string) => ({ 'x-api-key': key, 'anthropic-version': '2026-10-21' });
/** Thinking counts as well. */
const ROOM = 16_000;

function noClaude({ status, json }: Answer): Trouble {
  const { type, message = '', details } = Object(json?.error) as { type?: string; message?: string; details?: { error_code?: string } };
  if (status === 401) return new Trouble('Anthropic không nhận khoá Claude này. Chép lại khoá trong Claude Console, hoặc tạo khoá mới.', 'one', 'key');
  if (status === 402 || type === 'billing_error' || /credit balance/i.test(message)) return new Trouble('Tài khoản Claude API chưa có tiền. Nạp trong Claude Console rồi thử lại.', 'one', 'unpaid');
  if (status === 403) return new Trouble('Khoá Claude này không được phép trả lời ở đây. Xem lại quyền của khoá trong Claude Console.', 'one', 'forbidden');
  // A limit that the company has set itself is told in words only.
  if (details?.error_code === 'enforced_spend_limit_reached' || /usage limit|spend(?:ing)? limit/i.test(message)) return new Trouble('Tài khoản Claude API đã chạm hạn mức chi. Nâng hạn mức trong Claude Console, hoặc đợi sang tháng.', 'one', 'spent');
  if (status === 429) return hurried('Claude');
  return isBusy(status) ? busy('Claude') : strange('Claude', status, type);
}

export const askClaude: Asker = {
  async ask(call, key, { system, text, schema, pictures }, signal) {
    let answer: Answer = { status: 404, json: null };
    for (const model of CLAUDES) {
      answer = await send('Claude', call, `${CLAUDE}/messages`, { ...claudeKey(key), 'anthropic-beta': 'server-side-fallback-2026-07-01' }, {
        model, max_tokens: ROOM, system,
        messages: [{ role: 'user', content: [...pictures.map((data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: data.toString('base64') } })), { type: 'text', text }] }],
        output_config: { effort: 'low', format: { type: 'json_schema', schema } },
        // What one model turns down for no good reason another one may take.
        fallbacks: 'default',
      }, within(signal, LATE));
      if (answer.status !== 404 && !/data retention/i.test(answer.json?.error?.message)) break;
    }
    if (answer.status !== 200) throw noClaude(answer);
    const { stop_reason: end, content } = Object(answer.json) as { stop_reason?: string; content?: { type?: string; text?: string }[] };
    if (end === 'refusal') throw new Trouble('Claude từ chối viết mô tả này. Đổi lời rồi thử lại.', 'one', 'refused');
    const said = (Array.isArray(content) ? content : []).findLast(({ type }) => type === 'text')?.text;
    if (end !== 'end_turn' || !said) throw new Trouble('Claude chưa viết xong. Thử lại lần nữa.', 'one', 'unfinished');
    return said;
  },
  async check(call, key) {
    const answer = await send('Claude', call, `${CLAUDE}/models?limit=1`, claudeKey(key), null, within(null, QUICK));
    if (answer.status !== 200) throw noClaude(answer);
  },
};
