#!/usr/bin/env node
// Plays the Antigravity CLI of Google without Google: speaks the same lines over stdin and stdout.
//   node dev/fake-agy.mjs <scenario.json> --version
//   node dev/fake-agy.mjs <scenario.json> acp --agent <name>
//   node dev/fake-agy.mjs <scenario.json> conversations clean --yes <id>...
// The scenario is read anew for every question, so whoever watches can change it meanwhile. All of it can be left out:
//   version   what it says of itself; 'editor' when it is the editor that has the same name
//   start     'fails': it does not start at all; deaf: true when it answers nothing; stubborn: true when it neither ends nor stops a question as long as it is only asked to
//   helper    true: it has started a program of its own, which does not end by itself
//   account   who is signed in. false: nobody is, and its page to sign in waits until somebody is. One that was signed out does not count any more
//   signIn    'stopped' when the person closes that page, 'blind' when there is no browser, 'closed' when Google does not let the account in
//   offline   true: it has no line to Google when a conversation begins; opens: one of ERRORS when none begins at all, 'dead' when it ends over that
//   models    names of the models; options: true when they stand among the options of a conversation, as in newer versions of the protocol
//   gone      beginnings of names: those models are not there any more when they are asked
//   write     how it answers: one of the ways below, or one of ERRORS
//   delay     ms that an answer takes; hold: true and none is finished until that is taken back; slow: true and no conversation begins until then
//   cleans    false: it cannot remove a conversation
// Everything it is asked is written to <scenario>.log, a line for each. Of a large picture only the size.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const [path, ...args] = process.argv.slice(2);
const read = () => { try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return {}; } };
const small = (key, value) => (key === 'data' && value.length > 1000 ? `${value.length} letters` : value);
const note = (method, params, more = {}) => appendFileSync(`${path}.log`, `${JSON.stringify({ pid: process.pid, method, params, ...more }, small)}\n`);
const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });

const { version = '1.6.4', start, helper, stubborn, cleans = true } = read();
if (args[0] === '--version') { console.log(version === 'editor' ? '1.107.0\n3f0b6d1c9a\narm64' : version); process.exit(0); }
const help = () => note('helper', { pid: spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit' }).pid });
if (args[0] === 'conversations') { if (helper) help(); note('clean', { args }); process.exit(cleans ? 0 : 1); }
if (start === 'fails') { console.error('Error: flags provided but not defined: -agent'); process.exit(2); }
note('start', { args, cwd: process.cwd(), env: Object.keys(process.env).filter((name) => /GEMINI|GOOGLE|AGY/.test(name)) });
if (stubborn) { process.on('SIGTERM', () => {}); setInterval(() => {}, 1000); }
if (helper) help();

/** Without the agent it is the usual one, which has tools. */
const isWriter = (() => { try { return /^tools: \[\]$/m.test(readFileSync(join('.agents/agents', `${args[args.indexOf('--agent') + 1]}.md`), 'utf8')); } catch { return false; } })();

const say = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
const refuse = (code, message) => { throw Object.assign(new Error(message), { code }); };
const ERRORS = {
  spent: 'Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 4h33m33s.',
  hurried: 'RESOURCE_EXHAUSTED (code 429): Resource has been exhausted (e.g. check quota).',
  glitch: 'NOT_FOUND (code 404): Requested entity was not found.',
  filtered: "This request was blocked by Gemini's filters",
  cut: 'There was a network issue connecting to the server, please try again.',
  closed: 'PERMISSION_DENIED (code 403): This service has been disabled in this account for violation of Terms of Service.',
  unverified: 'PERMISSION_DENIED (code 403): Verify your account to continue. {"error":{"code":403,"details":[{"reason":"VALIDATION_REQUIRED"}]}}',
  barred: 'PERMISSION_DENIED (code 403): Your account is not eligible for Antigravity.',
  out: 'UNAUTHENTICATED (code 401): Request had invalid authentication credentials.',
  retired: 'This version of Antigravity is no longer supported. Please update to the latest version.',
  busy: 'UNAVAILABLE (code 503): The service is currently unavailable.',
  odd: 'Agent execution terminated due to error.',
};
const MODELS = ['gemini-4-neon-high', 'gemini-pro-orchestrator-helium-low', 'gemini-helium-high', 'gemini-helium-low', 'gemini-4-hydrogen-low', 'claude-sonnet-5-5-low'];

/** Whoever was signed out here. */
let left;
const isIn = () => { const { account = 'somebody' } = read(); return account !== false && account !== left; };
/** Conversations with their model, and how to stop the question in one. */
const sessions = new Map();
/** Questions of its own that wait for an answer. */
const asked = new Map();
let count = 0;

/** What it writes: the words of the person with some of its own, or a note for each item. */
function written(text) {
  const [, list] = /The items:\n(\[[^]*\])\s*$/.exec(text) ?? [];
  if (list) return JSON.stringify({ items: JSON.parse(list).map(({ id, name, note: own }) => ({ id, note: `${own || name.toLowerCase()}, tròn và bóng` })) });
  const [, words = 'Nơ đỏ'] = /The words of the artist:\n([^]*)$/.exec(text) ?? [];
  return JSON.stringify({ text: `${words.trim()}, tròn và bóng` });
}

/** Asks something itself, like a tool that wants to do something. */
const askBack = (method, params) => new Promise((done) => { const id = `q${++count}`; asked.set(id, done); say({ id, method, params }); });

async function answer(sessionId, prompt) {
  const session = sessions.get(sessionId) ?? refuse(-32002, `Session not found: ${sessionId}`);
  if ([...sessions.values()].some(({ stop }) => stop)) note('two at once', {});
  const stopped = new Promise((done) => { session.stop = () => done('cancelled'); });
  const update = (sessionUpdate, more) => say({ method: 'session/update', params: { sessionId, update: { sessionUpdate, ...more } } });
  const chunk = (text) => update('agent_message_chunk', { messageId: 'm', content: { type: 'text', text } });
  const tool = () => update('tool_call', { toolCallId: 't1', title: 'Write file', kind: 'edit', status: 'in_progress' });
  const end = (stopReason = 'end_turn') => ({ stopReason, usage: { inputTokens: 742, outputTokens: 61, totalTokens: 803 } });
  const text = prompt.find(({ type }) => type === 'text').text;
  update('session_info_update', { title: 'A bow' });
  update('agent_thought_chunk', { content: { type: 'text', text: 'Is {this} it?' } });
  const work = async () => {
    await sleep(read().delay ?? 10);
    while (read().hold) await sleep(10);
    const { write = isWriter ? 'well' : 'tool', gone = [] } = read();
    if (gone.some((name) => session.model?.startsWith(name))) { chunk(`\n⚠ ${ERRORS.glitch}\n`); return end(); }
    if (ERRORS[write]) { chunk(`\n⚠ ${ERRORS[write]}\n`); return end(); }
    const said = written(text);
    switch (write) {
      case 'fenced': chunk(`\`\`\`json\n${said}\n\`\`\``); return end();
      case 'talks': chunk(`Here is {the} object: ${said}\nAnything else {maybe}?`); return end();
      case 'prose': chunk('A red bow, round and shiny.'); return end();
      case 'other': chunk('{"error": "no idea"}'); return end();
      case 'empty': return end();
      case 'refusal': return end('refusal');
      case 'half': chunk(said.slice(0, -8)); return end('max_tokens');
      case 'late': return new Promise(() => {});
      case 'dead': chunk('{"te'); process.exit(2); break;
      // Its tool is never done.
      case 'tool': tool(); return new Promise(() => {});
      // The tool, the answer and the end arrive in one piece.
      case 'tooled': process.stdout.cork(); setImmediate(() => process.stdout.uncork()); tool(); chunk(said); return end();
      case 'asks':
        note('permission', await askBack('session/request_permission', { sessionId, toolCall: { toolCallId: 't1' }, options: [] }));
        note('file', await askBack('fs/read_text_file', { sessionId, path: '/etc/hosts' }));
        break;
      case 'picture': return refuse(-32602, 'Invalid image data');
      default:
    }
    chunk(said.slice(0, 14));
    chunk(said.slice(14));
    return end();
  };
  const ways = [work()];
  if (!stubborn) ways.push(stopped.then(end));
  try { return await Promise.race(ways); } finally { session.stop = null; }
}

const ANSWERS = {
  initialize: () => ({ protocolVersion: 1, agentCapabilities: { loadSession: true, promptCapabilities: { image: true, audio: true, embeddedContext: true }, auth: { logout: {} } }, authMethods: [{ id: 'oauth-personal' }, { id: 'gemini-api-key' }], agentInfo: { name: 'Antigravity ACP Server', version } }),
  async authenticate() {
    if (!isIn()) note('browser', {});
    while (!isIn()) {
      const { signIn } = read();
      if (signIn === 'stopped') refuse(-32800, 'Sign-in was cancelled.');
      if (signIn === 'blind') refuse(-32603, 'No browser is available here (no graphical display is available to open a browser). Run `agy acp --login` in a terminal on this machine, then retry; or use a Gemini API key.');
      if (signIn === 'closed') refuse(-32603, ERRORS.barred);
      await sleep(10);
    }
    return { _meta: { antigravity: { tier: { name: 'Google AI Pro', id: 'g1-pro-tier' } } } };
  },
  logout: () => { ({ account: left = 'somebody' } = read()); return {}; },
  'session/new': async () => {
    while (read().slow) await sleep(10);
    const { offline, opens, models = MODELS, options } = read();
    if (!isIn()) refuse(-32000, 'Authentication required');
    if (opens === 'dead') process.exit(2);
    if (opens) refuse(-32603, ERRORS[opens]);
    const sessionId = randomUUID();
    const all = offline ? [] : models;
    sessions.set(sessionId, { model: all[0], stop: null });
    // What is not there may be left out or be null, as the protocol has it.
    if (options) return { sessionId, models: null, configOptions: [{ id: 'model', type: 'select', currentValue: all[0], options: [{ group: 'all', name: 'All', options: all.map((value) => ({ value, name: value })) }] }] };
    return { sessionId, models: { currentModelId: all[0], availableModels: all.map((modelId) => ({ modelId, name: modelId })) }, configOptions: null };
  },
  'session/set_model': ({ sessionId, modelId }) => { (sessions.get(sessionId) ?? refuse(-32002, `Session not found: ${sessionId}`)).model = modelId; return {}; },
  'session/set_config_option': ({ sessionId, configId, value }) => { if (configId === 'model') sessions.get(sessionId).model = value; return { configOptions: [] }; },
  'session/prompt': ({ sessionId, prompt }) => answer(sessionId, prompt),
  'session/cancel': ({ sessionId }) => { sessions.get(sessionId)?.stop?.(); },
  'session/close': ({ sessionId }) => { sessions.delete(sessionId); return {}; },
};

// An older one says this in the middle of its messages.
process.stdout.write('Open the following link to authenticate the ACP server: https://accounts.google.com/o/oauth2/v2/auth\n');
createInterface({ input: process.stdin }).on('line', async (line) => {
  const { jsonrpc, id, method, params, result, error } = JSON.parse(line);
  if (!method) { asked.get(id)?.(result ?? { error }); asked.delete(id); return; }
  note(method, params, { jsonrpc });
  if (read().deaf) return;
  try {
    const said = await (ANSWERS[method] ?? (() => refuse(-32601, 'Method not found')))(params ?? {});
    if (id !== undefined) say({ id, result: said });
  } catch ({ code = -32603, message }) { if (id !== undefined) say({ id, error: { code, message } }); }
}).on('close', () => { note('end', {}); if (!stubborn) process.exit(0); });
