#!/usr/bin/env node
// Plays the Codex of the ChatGPT app without ChatGPT: speaks the same lines over stdin and stdout, and draws like dev/fake-agent.mjs.
//   node dev/fake-codex.mjs <scenario.json> app-server
// The scenario is read anew for every question, so whoever watches can change it meanwhile. All of it can be left out:
//   account   who is signed in on this machine: { type, email, planType, workspaceName }, or null for nobody. It knows whoever was there when it started, and
//             whoever signs in through it
//   used      percent of the plan that is gone; spent: true when nothing is left; credits: true when some were bought
//   limits    what comes in place of these numbers: 'refused', 'offline' or 'odd' for an error, 'company' when the workspace has used up what it may, 'none' when
//             OpenAI names neither a number nor whether anything is left
//   sparse    true: news about the limits hold only what is another now, as the protocol allows
//   start     'fails': it does not start at all; deaf: true when it answers nothing; stubborn: true when it does not end as long as it is only asked to
//   unplugged true: there is no line to OpenAI when it starts, so it cannot even say who is signed in
//   models    names of the models, the first one is the usual one; barred: those that this account may not use after all; inWords: true when that is told in a
//             sentence only
//   servers   names of the programs the person has set up for their own conversations
//   signIn    'fails' when the person gives up in the browser, 'never' when they leave the page alone, 'strange' for an address that is none of OpenAI's
//   draw      one of the ways below, or an object with one for each word that the prompt may hold: { "Voi": "refuse", "": "well" }
//   write     how it answers in words: 'well', 'odd' for words that hold nothing of what was asked, 'nothing' when it refuses, which looks like an end as any
//             other, or one of the ways below that end without an answer
//   old       true: one from before conversations without tools
//   delay     ms that a picture takes; hold: true and none is finished until that is taken back
// Everything it is asked is written to <scenario>.log, a line for each.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { drawShot, redraw } from './fake-agent.mjs';
import { decodePng } from './png.mjs';

const [path] = process.argv.slice(2);
const read = () => { try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return {}; } };
if (read().start === 'fails') { console.error('Error: this Codex does not start'); process.exit(1); }
if (read().stubborn) { process.on('SIGTERM', () => {}); setInterval(() => {}, 1000); }
const PLUS = { type: 'chatgpt', email: 'lan@example.test', planType: 'plus' };
const whoIsThere = () => { const { account = PLUS } = read(); return account; };
let account = whoIsThere();
const say = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
const note = (method, params) => say({ method, params });
const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });
const COUNTS = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
/** Conversations that still go on, and the page to sign in that is open. */
const turns = new Map();
let signing = null;
let count = 0;

const REFUSED = 'image generation failed: http 400 Bad Request: Some("{\\n  \\"error\\": {\\n    \\"message\\": \\"Your request was rejected by the safety system.\\",\\n    \\"code\\": \\"moderation_blocked\\"\\n  }\\n}")';
const failed = (codexErrorInfo, message = 'no') => ({ status: 'failed', error: { message, codexErrorInfo, additionalDetails: null } });

/** The picture that the words ask for: as many things as they say, each in its cell. Beside a picture with an outlined part only that part is new. */
function draw({ prompt, referenced_image_paths: refs = [] }, turn) {
  const [, many = 'one', columns = 1, rows = 1] = /exactly (\w+) separate items in a grid of (\d+) columns? and (\d+) rows?/.exec(prompt) ?? [];
  const [width, height] = many === 'one' || columns === rows ? [512, 512] : [768, 512];
  const shot = { file: `s${String(turn).padStart(2, '0')}.png`, width, height, columns: Number(columns), rows: Number(rows), items: Array.from({ length: COUNTS.indexOf(many) }, (_, n) => `${prompt.slice(0, 40)} ${n}`) };
  const inside = refs[1]?.replace(/\.png$/, '-trong.png');
  return /outlined in bright pink/.test(prompt) && existsSync(inside) ? redraw(decodePng(readFileSync(refs[0])), decodePng(readFileSync(inside)), shot) : drawShot(shot);
}

const wayFor = (prompt) => { const { draw: way = 'well' } = read(); return typeof way === 'string' ? way : way[Object.keys(way).find((word) => prompt.includes(word))] ?? 'well'; };

/** What it writes: the words of the person with some of its own, a note for each item, or words for each picture on a sheet. */
function written(text) {
  if (read().write === 'odd') return 'Sure! Here is what I would do.';
  const [, list] = /The items:\n(\[[^]*\])\s*$/.exec(text) ?? [];
  if (list) return JSON.stringify({ items: JSON.parse(list).map(({ id, name, note }) => ({ id, note: `${note || name.toLowerCase()}, tròn và bóng` })) });
  const [, names] = /The names of the files:\n([^]*)$/.exec(text) ?? [];
  if (names) {
    const about = [...names.matchAll(/^(\d+)\. (".*")$/gm)].map(([, id, name]) => ({ id, note: `${JSON.parse(name).replace(/[/_\d]+/g, ' ').trim()}, tròn, vàng` }));
    const rules = [{ id: 'rules', note: 'Soft rounded shapes, thin brown outline, warm light from the upper left.' }, { id: 'meaning', note: 'Hình tròn mềm, viền nâu mảnh, sáng từ trên trái.' }];
    return JSON.stringify({ items: [...about, ...(text.includes('with the ids "rules"') ? rules : [])] });
  }
  const [, words = ''] = /The words of the artist:\n([^]*)$/.exec(text) ?? [];
  return JSON.stringify({ text: `${words.trim()}, tròn và bóng` });
}

async function work(threadId, turnId, text, model, isWords) {
  const over = (end) => { if (turns.delete(threadId)) note('turn/completed', { threadId, turn: { id: turnId, items: [], error: null, status: 'completed', ...end } }); };
  const item = (one) => note('item/completed', { threadId, turnId, item: { id: `item-${++count}`, ...one } });
  const words = (said) => { item({ type: 'agentMessage', text: said }); over({}); };
  const broken = () => note('error', { threadId, turnId, willRetry: true, error: { message: 'Reconnecting... 2/5', codexErrorInfo: { responseStreamDisconnected: { httpStatusCode: null } } } });
  const args = isWords ? {} : JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  note('turn/started', { threadId, turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  await sleep(read().delay ?? 20);
  while (read().hold && turns.has(threadId)) await sleep(10);
  if (!turns.has(threadId)) return;
  const { limitId, primary, ...others } = limitsNow();
  note('account/rateLimits/updated', { rateLimits: { limitId, primary, ...(!read().sparse && others) } });
  if (read().barred?.includes(model)) {
    over(read().inWords ? failed('other', `{"detail":"The '${model}' model is not supported when using Codex with a ChatGPT account."}`) : failed('modelNotFound'));
    return;
  }
  if (isWords) {
    const ends = { limit: 'usageLimitExceeded', busy: 'serverOverloaded', out: { responseStreamDisconnected: { httpStatusCode: 401 } }, offline: { httpConnectionFailed: { httpStatusCode: null } } };
    const { write = 'well' } = read();
    if (write === 'silent') return;
    if (write === 'nothing') { over({}); return; }
    if (ends[write]) over(failed(ends[write])); else words(written(text));
    return;
  }
  const picture = { type: 'imageGeneration', revisedPrompt: args.prompt, transparentBackground: args.transparent_background, failure: null, generationId: null };
  switch (wayFor(args.prompt)) {
    case 'refuse': item({ ...picture, status: 'failed' }); words(REFUSED); return;
    case 'spent': item({ ...picture, status: 'failed', failure: { type: 'usageLimitExceeded', limitId: 'codex', resetsAt: 1798283645 } }); words('limit'); return;
    case 'limit': over(failed('usageLimitExceeded')); return;
    case 'out': over(failed({ responseStreamDisconnected: { httpStatusCode: 401 } })); return;
    case 'busy': over(failed('serverOverloaded')); return;
    case 'offline': over(failed({ httpConnectionFailed: { httpStatusCode: null } })); return;
    case 'unplugged': item({ ...picture, status: 'failed' }); words('image generation failed: error sending request for url (https://chatgpt.com/x)'); return;
    case 'path': words('unable to read referenced image at `/Users/lan/du-an/a.png`: check that the file exists'); return;
    // It tries again by itself: with luck there is a line again, and the picture comes after all, later than anybody waits without one.
    case 'hiccup': broken(); await sleep(50); note('turn/plan/updated', { threadId, turnId, plan: [] }); await sleep(2000); break;
    case 'cut': broken(); return;
    case 'words': words('I would rather talk about it first.'); return;
    case 'network': item({ ...picture, status: 'failed' }); words('I can\'t create the Cartoon Network logo.'); return;
    case 'nothing': over({}); return;
    case 'crash': process.exit(7); return;
    case 'silent': return;
    // Without a file: the picture is only in the answer.
    case 'inline': item({ ...picture, status: 'completed', result: draw(args, ++count).toString('base64') }); words('done'); return;
    default:
  }
  const folder = join(dirname(path), 'generated_images', threadId);
  mkdirSync(folder, { recursive: true });
  const savedPath = join(folder, `exec-${++count}.png`);
  writeFileSync(savedPath, draw(args, count));
  item({ ...picture, status: 'completed', savedPath });
  // The real one takes a long time for its last words.
  await sleep(300);
  words('done');
}

function limitsNow() {
  const { used = 21, spent = false, credits = false, limits } = read();
  if (limits === 'none') return { limitId: 'codex', primary: null, secondary: null, credits: { hasCredits: credits, unlimited: false, balance: '0' }, rateLimitReachedType: null };
  return {
    limitId: 'codex', primary: { usedPercent: spent ? 100 : used, windowDurationMins: 300, resetsAt: 1798283645 }, secondary: { usedPercent: 1, windowDurationMins: 10080, resetsAt: 1798870445 },
    credits: { hasCredits: credits, unlimited: false, balance: '0' }, rateLimitReachedType: limits === 'company' ? 'workspace_member_credits_depleted' : null,
  };
}
const NO_LIMITS = { refused: 'failed to fetch codex rate limits: 401 Unauthorized', offline: 'failed to fetch codex rate limits: error sending request for url (https://chatgpt.com/x)', odd: 'Decode error for https://chatgpt.com/backend-api/wham/usage: missing field `x`; content-type=application/json; body={"user_id":"user-AbC123def456ghi","email":"lan@example.test"}' };

const ANSWERS = {
  initialize: () => ({ userAgent: 'fake', codexHome: dirname(path), platformFamily: 'unix', platformOs: 'macos' }),
  'config/read': () => ({ config: { mcp_servers: Object.fromEntries((read().servers ?? []).map((name) => [name, { command: 'x', enabled: true }])) }, origins: {} }),
  'model/list': () => ({ data: (read().models ?? ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6-luna']).map((id, n) => ({ id, model: id, hidden: false, isDefault: !n, supportedReasoningEfforts: [{ reasoningEffort: 'low' }] })), nextCursor: null }),
  'account/read': () => { if (read().unplugged) throw new Error('workspace routing discovery failed'); return { account: account && { workspaceName: null, ...account }, userId: null, requiresOpenaiAuth: true }; },
  'account/rateLimits/read': () => {
    const { spent = false, limits } = read();
    if (NO_LIMITS[limits]) throw new Error(NO_LIMITS[limits]);
    return { ordinaryUsageAllowed: limits === 'none' ? null : !spent && limits !== 'company', rateLimits: limitsNow() };
  },
  'account/login/start': () => {
    signing = `login-${++count}`;
    const mine = signing;
    void (async () => {
      // The person takes their time in the browser: until the scenario says who they are.
      while (signing === mine && (read().account === null || read().signIn === 'never') && read().signIn !== 'fails') await sleep(20);
      if (signing !== mine) return;
      signing = null;
      account = whoIsThere();
      note('account/login/completed', { loginId: mine, success: read().signIn !== 'fails', error: null });
    })();
    return { type: 'chatgpt', loginId: mine, authUrl: read().signIn === 'strange' ? 'https://example.test/login' : `https://auth.openai.com/oauth/authorize?state=${mine}` };
  },
  'account/login/cancel': () => { signing = null; return { status: 'canceled' }; },
  'thread/start': ({ model, isolatedDynamicTools = false }) => {
    const id = `thread-${process.pid}-${++count}`;
    turns.set(id, { model });
    return { thread: { id }, model, ...(!read().old && { isolatedDynamicTools }) };
  },
  'turn/start': ({ threadId, input, outputSchema }) => {
    const turnId = `turn-${++count}`;
    const { text } = input.find(({ type }) => type === 'text');
    setImmediate(() => void work(threadId, turnId, text, turns.get(threadId)?.model, outputSchema !== undefined));
    return { turn: { id: turnId, items: [], status: 'inProgress', error: null } };
  },
  'turn/interrupt': ({ threadId, turnId }) => { if (turns.delete(threadId)) note('turn/completed', { threadId, turn: { id: turnId, items: [], status: 'interrupted', error: null } }); return {}; },
  'thread/unsubscribe': () => ({ status: 'unsubscribed' }),
};

createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params, error } = JSON.parse(line);
  appendFileSync(`${path}.log`, `${JSON.stringify({ pid: process.pid, method, params, error })}\n`);
  if (id === undefined || !method) return;
  if (read().deaf) return;
  const answer = ANSWERS[method];
  if (answer) try { say({ id, result: answer(params ?? {}) }); } catch (error) { say({ id, error: { code: -32603, message: error.message } }); } else say({ id, error: { code: -32600, message: `Invalid request: unknown variant \`${method}\`` } });
}).on('close', () => { if (!read().stubborn) process.exit(0); });
