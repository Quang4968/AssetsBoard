/** An AI writes what a picture is drawn from: what it is told, what comes back to the page, and what goes wrong with each of the three. */
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import type { ServerOptions } from '../../src/server/server.ts';
import type { Lore, Report, Terms, Wish, Writer, Written } from '../../src/shared/types.ts';
import { asked, codex, item, pageOf, png, serve, sleep, tempFolder, variant } from './help.ts';

interface Call { address: string; key: string; headers: Record<string, string>; body: any; signal: AbortSignal | undefined }
type Reply = { status?: number; json?: unknown } | ReadableStream | Error | 'never';
const KEY = 'AIzaSy-this.is_a-test-key-0123456789';
const CLAUDE_KEY = 'sk-ant-this-is_a-test-key-0123456789';
const gemini = (text: string, status = 'completed') => ({ json: { status, steps: [{ type: 'thought', content: [{ type: 'text', text: 'hmm' }] }, { type: 'model_output', content: [{ type: 'text', text }] }] } });
const claude = (text: string, stop_reason = 'end_turn') => ({ json: { stop_reason, content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }] } });

/** A server with a board of two items, on a machine with one skill. `reply` stands for the web; `calls` is all that went out. */
async function machine(t: TestContext, reply: (call: Call) => Reply = () => ({ json: {} }), scenario?: object, more: Partial<ServerOptions> = {}) {
  const home = tempFolder(t);
  mkdirSync(join(home, '.claude/skills/ve'), { recursive: true });
  writeFileSync(join(home, '.claude/skills/ve/SKILL.md'), '---\nname: ve\ndescription: x\n---\nBo tròn mọi góc.');
  const calls: Call[] = [];
  const web = (async (address: string, { headers = {}, body, signal }: { headers?: Record<string, string>; body?: string; signal?: AbortSignal } = {}) => {
    const call = { address, headers, key: headers['x-goog-api-key'] ?? headers['x-api-key'] ?? '', body: body ? JSON.parse(body) : null, signal };
    calls.push(call);
    const answer = reply(call);
    if (answer instanceof Error) throw answer;
    if (answer === 'never') return new Promise((_, fail) => { signal!.addEventListener('abort', () => fail(signal!.reason as Error)); });
    if (answer instanceof ReadableStream) return new Response(answer);
    return new Response(JSON.stringify(answer.json ?? {}), { status: answer.status ?? 200 });
  }) as unknown as typeof fetch;
  const it = scenario ? codex(t, scenario) : null;
  const server = await serve(t, undefined, {
    writers: { folder: join(home, 'app'), home, fetch: web }, ...(it && { chatgpt: { openAddress: () => {}, program: it.program } }), ...more,
  });
  const page = pageOf(server);
  await page.ok('PUT', '/api/styles/mem-abcd', { format: 1, id: 'mem-abcd', name: 'Mềm', rules: 'soft pastel, brown outline', refs: ['a.png'] });
  const { slug } = await page.create('Đồ chơi', 'mem-abcd');
  await page.ok('PUT', '/api/styles/mem-abcd/refs/a.png', png());
  await page.ok('PUT', `/api/boards/${slug}/thumbs/v1.png`, png());
  await page.ok('PUT', `/api/boards/${slug}/items`, [item('Gấu bông', { id: 'gau', note: 'nâu', variants: [variant('v1')] }), item('Voi', { id: 'voi' })]);
  const write = (by: Writer['id'], wish: Wish, terms?: Terms) => page.call('POST', `/api/boards/${slug}/write`, { by, wish, terms });
  return { home, calls, server, page, slug, write, it, keep: (id: string, key: string | null) => page.call('PUT', `/api/writers/${id}`, { key }) };
}
const words = (text: string, pictures: string[] = []): Wish => ({ kind: 'words', words: text, pictures, together: false });

test('a key is tried before it is kept, and never leaves the server again', async (t) => {
  const m = await machine(t, ({ key }) => (key === KEY ? { json: { models: [] } } : { status: 401, json: { error: { code: 'authentication', message: 'bad key' } } }));
  assert.deepEqual(await m.page.ok('GET', '/api/writers'), [{ id: 'gemini', way: null, key: null }, { id: 'claude', way: null, key: null }]);
  const no = await m.keep('gemini', 'AIza-somebody-elses-key-0123456789');
  assert.deepEqual([no.status, no.json.error], [424, 'Google không nhận khoá Gemini này. Chép lại khoá trong Google AI Studio, hoặc tạo khoá mới. Khoá vừa tạo thì đợi một phút rồi thử lại.']);
  const sent = m.calls.length;
  assert.match((await m.keep('gemini', 'chép nhầm một đoạn văn')).json.error, /không giống một khoá/);
  for (const [id, key] of [['gemini', CLAUDE_KEY], ['claude', KEY], ['claude', 'sk-proj-of-openai-0123456789']] as const) assert.match((await m.keep(id, key)).json.error, /khoá của hãng khác/);
  assert.equal(m.calls.length, sent, 'what else was on the clipboard goes nowhere, least of all a key to another company');
  assert.deepEqual((await m.keep('gemini', ` ${KEY}\n`)).json, [{ id: 'gemini', way: 'key', key: '6789' }, { id: 'claude', way: null, key: null }]);
  assert.match(m.calls.at(-1)!.address, /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models/);
  const file = join(m.home, 'app/keys.json');
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { gemini: KEY });
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o077, 0, 'only this person can read it');
  assert.deepEqual((await m.keep('gemini', null)).json[0], { id: 'gemini', way: null, key: null });
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), {});
  assert.equal((await m.keep('chatgpt', KEY)).status, 400);
});

test('the page where a key is made opens in the browser, and no other page does', async (t) => {
  const opened: string[] = [];
  const it = codex(t, {});
  const page = pageOf(await serve(t, undefined, { writers: { folder: tempFolder(t), home: tempFolder(t) }, chatgpt: { openAddress: (address) => { opened.push(address); }, program: it.program } }));
  for (const id of ['gemini', 'claude', 'chatgpt', 'https://example.test']) await page.call('POST', `/api/writers/${encodeURIComponent(id)}/page`);
  assert.deepEqual(opened, ['https://aistudio.google.com/apikey', 'https://platform.claude.com/keys/api-keys']);
});

test('Gemini gets the words, the pictures and the style, and only the skills that were chosen', async (t) => {
  const m = await machine(t, ({ body }) => (body ? gemini(JSON.stringify({ text: 'gấu bông đỏ, tròn và mềm' })) : {}));
  await m.keep('gemini', KEY);
  const first = await m.write('gemini', words('đổi sang màu đỏ', ['v1']));
  assert.deepEqual(first.json, { kind: 'words', text: 'gấu bông đỏ, tròn và mềm', lent: 0 } satisfies Written);
  const { address, headers, body } = m.calls.at(-1)!;
  assert.deepEqual([address, headers['x-goog-api-key'], body.store, body.model], ['https://generativelanguage.googleapis.com/v1beta/interactions', KEY, false, 'gemini-helium']);
  assert.deepEqual(body.input.map(({ type, mime_type: mime }: { type: string; mime_type?: string }) => mime ?? type), ['text', 'image/png', 'image/png'], 'the bear, and the picture of the style');
  assert.match(body.input[0].text, /soft pastel, brown outline[^]*Gấu bông, nâu[^]*đổi sang màu đỏ$/);
  assert.doesNotMatch(JSON.stringify(body), /Bo tròn/, 'nothing was lent');
  assert.deepEqual(body.response_format.schema.required, ['text']);
  const [skill] = await m.page.ok<Lore[]>('GET', '/api/lore');
  await m.page.ok('PUT', '/api/lore/on', { ids: [skill!.id] });
  assert.equal((await m.write('gemini', words('voi'))).json.lent, 1);
  assert.match(m.calls.at(-1)!.body.input[0].text, /<lent>\n# Skill: ve\n\nBo tròn mọi góc\.\n<\/lent>/);
});

test('a file that is only called like a picture goes nowhere, and the words go without it', async (t) => {
  const m = await machine(t, ({ body }) => (body ? gemini('{"text":"voi xám"}') : {}));
  await m.keep('gemini', KEY);
  writeFileSync(join(m.server.project, 'asset-board/styles/mem-abcd/refs/a.png'), 'mật khẩu của nhóm');
  assert.equal((await m.write('gemini', words('voi'))).json.text, 'voi xám');
  const { input } = m.calls.at(-1)!.body;
  assert.equal(input.length, 1);
  assert.doesNotMatch(input[0].text, /picture shows/);
});

test('Claude gets the same in its own way', async (t) => {
  const m = await machine(t, ({ body }) => (body ? claude(JSON.stringify({ items: [{ id: 'voi', note: 'xám, tai to' }, { id: 'la', note: 'không ai hỏi' }, { id: 'gau', note: '' }] })) : {}));
  await m.keep('claude', CLAUDE_KEY);
  const { json } = await m.write('claude', { kind: 'notes', items: ['gau', 'voi'] });
  assert.deepEqual(json, { kind: 'notes', notes: [{ id: 'voi', note: 'xám, tai to' }], lent: 0 }, 'only what was asked for and answered');
  const { address, headers, body } = m.calls.at(-1)!;
  assert.deepEqual([address, headers['x-api-key'], headers['anthropic-version'], body.model], ['https://api.anthropic.com/v1/messages', CLAUDE_KEY, '2026-10-21', 'claude-opus-5-6']);
  assert.deepEqual([body.output_config.format.type, body.temperature, body.thinking], ['json_schema', undefined, undefined]);
  assert.deepEqual(body.messages[0].content.map(({ type }: { type: string }) => type), ['image', 'text']);
  assert.match(body.messages[0].content.at(-1).text, /"id": "gau",\s+"name": "Gấu bông",\s+"note": "nâu"/);
});

test('ChatGPT is asked with the account the person has agreed to, without tools and without anything of their own set-up', async (t) => {
  const m = await machine(t, undefined, { models: ['gpt-6.3-astra', 'gpt-6.1-terra', 'gpt-6-luna'] });
  const { who, pays } = await m.page.ok<{ who: string; pays: Terms['pays'] }>('GET', '/api/painter');
  assert.deepEqual((await m.page.ok<Writer[]>('GET', '/api/writers')).map(({ id }) => id), ['chatgpt', 'gemini', 'claude']);
  const { json } = await m.write('chatgpt', words('gấu bông'), { who, pays });
  assert.deepEqual(json, { kind: 'words', text: 'gấu bông, tròn và bóng', lent: 0 });
  const log = asked(m.it!.path);
  const { params: thread } = log.find(({ method }) => method === 'thread/start')!;
  assert.deepEqual([thread.isolatedDynamicTools, thread.environments, thread.ephemeral, thread.model, thread.baseInstructions], [true, [], true, 'gpt-6.1-terra', '']);
  const { params: turn } = log.find(({ method }) => method === 'turn/start')!;
  assert.deepEqual([turn.input.map(({ type }: { type: string }) => type), turn.outputSchema.required], [['image', 'text'], ['text']]);
  assert.match((await m.write('chatgpt', words('gấu'), { who: 'somebody else', pays })).json.error, /đổi sang tài khoản khác/);
  assert.match((await m.write('chatgpt', words('gấu'))).json.error, /tài khoản khác/, 'nobody has agreed to anything');
  m.it!.set({ spent: true, credits: true });
  await m.page.ok('GET', '/api/painter');
  assert.match((await m.write('chatgpt', words('gấu'), { who, pays })).json.error, /trừ vào credit/, 'nobody has agreed to pay with these');
  m.it!.set({ spent: false, credits: false });
  await m.page.ok('GET', '/api/painter');
  for (const [write, says] of [['odd', /không đúng dạng/], ['limit', /^Hết lượt của ChatGPT.*chọn AI khác/], ['busy', /đang bận/], ['offline', /Chưa nối được/]] as const) {
    m.it!.set({ write });
    assert.match((await m.write('chatgpt', words('gấu'), { who, pays })).json.error, says, write);
  }
  m.it!.set({ write: 'well', old: true });
  assert.match((await m.write('chatgpt', words('gấu'), { who, pays })).json.error, /bản cũ/, 'it would send along what the person has set up for themselves');
  assert.equal(asked(m.it!.path).filter(({ method }) => method === 'turn/start').length, 5, 'so it is not even asked');
});

test('what goes wrong is told in a sentence, and nothing of what the makers say themselves', async (t) => {
  let now: Reply = {};
  const m = await machine(t, ({ body }) => (body ? now : {}));
  for (const [id, key] of [['gemini', KEY], ['claude', CLAUDE_KEY]] as const) await m.keep(id, key);
  const why = async (by: Writer['id'], answer: Reply, typed = 'voi') => { now = answer; const { status, json } = await m.write(by, words(typed)); return `${status} ${json.error}`; };
  const error = (code: string) => ({ error: { code, type: code, message: 'Internal details for lan@example.test' } });
  assert.match(await why('gemini', { status: 429, json: error('quota_exceeded') }), /^502 Hết lượt Gemini của hôm nay, có lại lúc \d+:\d\d.*chọn AI khác để viết/);
  assert.match(await why('gemini', { status: 429, json: error('rate_limit_exceeded') }), /Gemini đang bị hỏi dồn/);
  assert.match(await why('gemini', { status: 503, json: error('service_unavailable') }), /Gemini đang quá tải/);
  assert.match(await why('gemini', { status: 402, json: error('payment_required') }), /hết tiền/);
  assert.match(await why('gemini', { status: 403, json: error('permission_denied') }), /xác minh/);
  assert.match(await why('gemini', { status: 400, json: error('invalid_request') }), /không trả lời được \(400 invalid_request\)/);
  assert.match(await why('gemini', new TypeError('fetch failed')), /Chưa nối được với Gemini/);
  assert.match(await why('gemini', { json: { status: 'completed', steps: [] } }), /Gemini không viết gì cả/);
  assert.match(await why('gemini', gemini('{"text":"vo', 'incomplete')), /Gemini chưa viết xong/);
  assert.match(await why('gemini', gemini('no JSON')), /không đúng dạng/);
  assert.match(await why('gemini', gemini('{"text":""}')), /^502 AI không viết gì cả/);
  assert.match(await why('claude', { status: 403, json: error('permission_error') }), /quyền của khoá/);
  assert.match(await why('claude', { status: 401, json: error('authentication_error') }), /^424 Anthropic không nhận khoá/, 'which the page knows by its number, and offers the window for that');
  assert.match(await why('claude', { status: 402, json: error('billing_error') }), /chưa có tiền/);
  assert.match(await why('claude', { status: 400, json: { error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } } }), /chưa có tiền/);
  assert.match(await why('claude', { status: 400, json: { error: { type: 'invalid_request_error', message: 'You have reached your specified API usage limits.' } } }), /hạn mức chi/, 'a limit the company has set itself');
  assert.match(await why('claude', { status: 429, json: error('rate_limit_error') }), /Claude đang bị hỏi dồn/);
  assert.match(await why('claude', { status: 429, json: { error: { type: 'rate_limit_error', details: { error_code: 'enforced_spend_limit_reached' } } } }), /hạn mức chi/);
  assert.match(await why('claude', { status: 529, json: error('overloaded_error') }), /Claude đang quá tải/);
  assert.match(await why('claude', claude('', 'refusal')), /từ chối/);
  assert.match(await why('claude', claude('{"text":', 'max_tokens')), /chưa viết xong/);
  assert.match(await why('claude', claude('', 'schema_enforcement_failed')), /chưa viết xong/);
  await m.keep('claude', null);
  assert.equal(await why('claude', {}), '424 Chưa có khoá để hỏi AI này. Bấm “Cách nối Claude…” để thêm khoá.', 'the button of this name stands beside it');
  assert.equal((await m.write('gemini', { kind: 'notes', items: ['gone'] })).status, 404);
  assert.match(await why('gemini', {}, 'a'.repeat(20_001)), /^413 Mô tả dài hơn 20\.000 ký tự .*Rút ngắn lại/, 'and nothing about a program that has to be opened anew');
  assert.equal((await m.page.call('POST', `/api/boards/${m.slug}/write`, { by: 'somebody', wish: words('x') })).status, 400);
  assert.equal((await m.page.call('POST', `/api/boards/${m.slug}/write`, { by: 'gemini', wish: { kind: 'words' } })).status, 400);
});

test('an answer that begins and never ends was too slow, and one that breaks off had no line', async (t) => {
  const { timeout } = AbortSignal;
  t.after(() => { AbortSignal.timeout = timeout; });
  AbortSignal.timeout = (ms) => timeout.call(AbortSignal, ms === 90_000 ? 200 : ms);
  let breaks = false;
  const begun = ({ signal }: Call) => new ReadableStream({
    start(out) {
      out.enqueue(new TextEncoder().encode('{"status":'));
      if (breaks) out.error(new TypeError('terminated')); else signal!.addEventListener('abort', () => out.error(signal!.reason));
    },
  });
  const m = await machine(t, (call) => (call.body ? begun(call) : {}));
  for (const [id, name] of [['gemini', 'Gemini'], ['claude', 'Claude']] as const) {
    await m.keep(id, id === 'claude' ? CLAUDE_KEY : KEY);
    breaks = false;
    assert.equal((await m.write(id, words('voi'))).json.error, `${name} trả lời quá lâu. Thử lại lần nữa.`);
    breaks = true;
    assert.equal((await m.write(id, words('voi'))).json.error, `Chưa nối được với ${name}. Kiểm tra mạng rồi thử lại.`);
  }
});

test('Google says what is wrong in several ways, and each gets the sentence that helps', async (t) => {
  let now: Reply = {};
  const m = await machine(t, ({ body }) => (body ? now : {}));
  await m.keep('gemini', KEY);
  const why = async (status: number, error: object, wrap = false) => { now = { status, json: wrap ? [{ error }] : { error } }; return (await m.write('gemini', words('voi'))).json.error as string; };
  const invalid = { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] };
  assert.match(await why(400, invalid, true), /^Google không nhận khoá Gemini này\./, 'in a list, with a number for a code');
  assert.match(await why(401, { code: 401, message: 'x', status: 'UNAUTHENTICATED' }, true), /tạo khoá mới\. Khoá vừa tạo thì đợi một phút/);
  assert.match(await why(403, { code: 403, message: 'x', status: 'PERMISSION_DENIED' }, true), /^Google chưa cho khoá Gemini này trả lời\. Tạo khoá mới/, 'an old key without limits is turned down');
  assert.match(await why(400, { code: 'failed_precondition', message: 'x' }), /^Google chưa cho khoá/);
  assert.match(await why(429, { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'x', details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }] }), /^Hết lượt Gemini của hôm nay/);
  assert.match(await why(429, { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'x' }), /hỏi dồn/);
  for (const code of ['safety', 'prohibited_content', 'recitation', 'jailbreak', 'blocklist', 'https://ai.google.dev/errors/image_safety']) {
    assert.equal(await why(400, { code, message: 'x' }), 'Gemini không viết vì lời mô tả hoặc ảnh có nội dung họ không cho phép. Đổi lời rồi thử lại.', code);
  }
  assert.match(await why(400, { code: 400, status: 'INVALID_ARGUMENT', message: 'x' }, true), /\(400 INVALID_ARGUMENT\)/);
  now = { json: { status: 'failed', errors: [{ code: 'safety', message: 'x' }] } };
  assert.match((await m.write('gemini', words('voi'))).json.error, /không cho phép/, 'also when it is told inside of an answer');
  now = { json: { status: 'failed' } };
  assert.match((await m.write('gemini', words('voi'))).json.error, /Gemini không trả lời được \(200\)/);
});

test('a page that has been open longer than the server still gets its words from ChatGPT', async (t) => {
  const m = await machine(t, undefined, { models: ['gpt-6.1-terra'], unplugged: true });
  const terms: Terms = { who: 'lan@example.test plus -', pays: 'plan' };
  assert.match((await m.write('chatgpt', words('voi'), terms)).json.error, /^Chưa nối được với ChatGPT/);
  m.it!.set({ unplugged: false });
  assert.equal((await m.write('chatgpt', words('voi'), terms)).json.text, 'voi, tròn và bóng', 'and nobody has to sign in anew for that');
});

test('a model that is gone makes way for the next one', async (t) => {
  const m = await machine(t, ({ body }) => (!body ? {} : body.model === 'gemini-helium' ? { status: 404, json: { error: { code: 'model_not_found' } } } : gemini('{"text":"voi xám"}')));
  await m.keep('gemini', KEY);
  assert.equal((await m.write('gemini', words('voi'))).json.text, 'voi xám');
  const closed = { type: 'invalid_request_error', message: 'In order to access this model, your organization or workspace must have data retention enabled.' };
  const other = await machine(t, ({ body }) => (!body ? {} : body.model === 'claude-opus-5-6' ? { status: 400, json: { error: closed } } : claude('{"text":"voi xám"}')));
  await other.keep('claude', CLAUDE_KEY);
  assert.equal((await other.write('claude', words('voi'))).json.text, 'voi xám', 'and so does one that is closed to a company that lets nothing be kept');
});

test('a page that goes away does not leave an AI writing, and nobody hears of a fault', async (t) => {
  const folder = tempFolder(t);
  const m = await machine(t, ({ body }) => (body ? 'never' : {}), undefined, { reports: { address: 'http://127.0.0.1:9/exec', folder } });
  await m.page.ok('PUT', '/api/reports/on', { isOn: true });
  await m.keep('gemini', KEY);
  const leave = new AbortController();
  const { origin, token } = m.server;
  const asking = fetch(`${origin}/api/boards/${m.slug}/write`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ by: 'gemini', wish: words('voi') }), signal: leave.signal });
  asking.catch(() => undefined);
  const call = () => m.calls.find(({ body }) => body);
  for (let n = 0; n < 400 && !call(); n++) await sleep(5);
  assert.equal(call()!.signal!.aborted, false);
  leave.abort();
  for (let n = 0; n < 400 && !call()!.signal!.aborted; n++) await sleep(5);
  assert.equal(call()!.signal!.aborted, true);
  m.server.failed('Sau đó', new Error('x'));
  await m.server.stop();
  // What would be told lies there until it is sent.
  const told = readdirSync(join(folder, 'waiting')).flatMap((name) => JSON.parse(readFileSync(join(folder, 'waiting', name), 'utf8')) as Report[]);
  assert.deepEqual(told.map(({ what }) => what), ['Sau đó'], 'what came after it, and nothing about the call that was given up');
});
