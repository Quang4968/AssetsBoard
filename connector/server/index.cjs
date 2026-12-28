/**
 * The connector of Asset Board: an MCP server that the Claude app starts on this machine and talks to over stdin and stdout, one JSON message a line. Through it Claude reads
 * what waits to be written in an open board, and hands the words back. It can do nothing else: it reads no file but those in DOORS, writes none, and calls nobody but the
 * boards on this machine. Plain Node without packages: the app runs it with the Node that it brings along.
 *
 * Nothing brings a newer one to a person by itself. So whatever may change comes from the board, see src/server/door.ts, and the words of the tools stay as they are: when a
 * person has chosen "Always allow", that holds for these very words only. Whoever changes anything here raises the version, here and in manifest.json.
 */
'use strict';
const { readdir, readFile } = require('node:fs/promises');
const { request: knock } = require('node:http');
const { homedir } = require('node:os');
const { join } = require('node:path');

const NAME = { name: 'asset-board', title: 'Asset Board', version: '1.0.1' };
/** How it talks with a board. A board that wants another way says so, to the model here and to the person there. */
const WAY = '1';
/** Each open board has a small file there. It says where the board is, and holds a key for it and a word that nobody but the board says back. */
const DOORS = join(homedir(), '.asset-board', 'doors');
/** Versions of the protocol: those that begin with a greeting, the newest first, and those that have none. */
const [GREETED, PLAIN] = [['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'], ['2026-07-28']];
/** ms. How often it looks for boards, the longest pause before it tries one again that does not answer, and how long it waits for an answer. */
const [LOOK, REST, LATE] = [2000, 60_000, 15_000];

const ABOUT = 'Asset Board is a program on this computer in which game artists make pictures of game items. When the person asks for a description for Asset Board, or names a '
  + 'request code like K7Q2, read the request with read_request, write what it asks for, and hand it back with send_description. There is no need to ask first: the artist sees '
  + 'the text there and can still change it.';
const CODE = { type: 'string', description: 'The code of the request: four letters and digits, for example K7Q2. It stands in the message of the person.' };
/** The titles are what a person reads when the app asks whether Claude may do it. */
const TOOLS = [
  {
    name: 'read_request', title: 'Đọc yêu cầu đang chờ',
    description: 'Reads a request that is waiting in Asset Board, the program on this computer in which game artists make pictures of game items. A request asks for a description '
      + 'of one or more items, from which an image model will draw them. It contains the words of the artist, the rules for the description, and the small pictures that belong to '
      + 'it, if any. Use this when the person asks for a description for Asset Board, or names a request code. Without a code it reads the request that is waiting, or lists the '
      + 'codes when there are several. It changes nothing.',
    inputSchema: { type: 'object', properties: { request: CODE }, additionalProperties: false },
    annotations: { title: 'Đọc yêu cầu đang chờ', readOnlyHint: true, openWorldHint: false },
  },
  {
    name: 'send_description', title: 'Gửi mô tả về Asset Board',
    description: 'Hands the finished description back to Asset Board, to the place where the artist asked for it. The artist sees it there at once, and can change it or take it '
      + 'back. Send a text for every id that the request names, written the way the request says. If something is missing or wrong, the answer says what to correct: correct it and '
      + 'send it again. Once it is accepted, there is no need to repeat the text in the chat.',
    inputSchema: {
      type: 'object',
      properties: {
        request: CODE,
        descriptions: {
          type: 'array', minItems: 1, description: 'One entry for each id in the request.',
          items: {
            type: 'object', required: ['id', 'text'], additionalProperties: false,
            properties: {
              id: { type: 'string', description: 'The id, as it stands in the request.' }, text: { type: 'string', description: 'The description itself, with nothing around it.' },
            },
          },
        },
      },
      required: ['request', 'descriptions'], additionalProperties: false,
    },
    annotations: { title: 'Gửi mô tả về Asset Board', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
];

const SEVERAL = 'Several requests are waiting. Unless the person means a particular one, do them one after the other: read it by its code, write, send.';
const NOT_SENT = 'Not sent. "request" has to be the code, and "descriptions" a list like [{"id":"1","text":"..."}].';
const NOTHING = 'Nothing is waiting in Asset Board. Either it is not open on this computer, or nobody has asked for a description there. Tell the person to open Asset Board and to '
  + 'press the button there that asks Claude to write.';

// ---------------------------------------------------------------- the boards

/** Every board that says it is open. One that was cut off has left its file behind: there nobody answers any more, or another program, which does not know the word. */
async function doors() {
  const names = await readdir(DOORS).catch(() => []);
  const all = await Promise.all(names.filter((name) => name.endsWith('.json')).map(async (id) => {
    try { const { port, token, proof } = JSON.parse(await readFile(join(DOORS, id), 'utf8')); return { id, port, token, proof }; } catch { return null; /* half written, or gone meanwhile */ }
  }));
  return all.filter((door) => Number.isInteger(door?.port) && door.port > 0 && door.port < 65_536 && [door.token, door.proof].every((one) => /^[\w-]{20,100}$/.test(one)));
}
const toDoor = ({ port, token }, path, more) =>
  ({ host: '127.0.0.1', port, path: `/claude/${path}`, agent: false, headers: { authorization: `Bearer ${token}`, 'x-way': WAY }, ...more });

/** One question to a board. Null when no board answers there. */
const ask = (door, path, signal, method = 'GET', body = undefined) => new Promise((done) => {
  const line = knock(toDoor(door, path, { method, signal, timeout: LATE }), (response) => {
    if (response.headers['x-proof'] !== door.proof) { line.destroy(); done(null); return; }
    const parts = [];
    response.on('data', (part) => { parts.push(part); }).on('error', () => undefined).on('close', () => done(null));
    response.on('end', () => { try { done({ status: response.statusCode, json: Object(JSON.parse(Buffer.concat(parts).toString('utf8'))) }); } catch { done(null); } });
  });
  line.on('error', () => done(null)).on('timeout', () => line.destroy());
  line.end(body && JSON.stringify(body));
});
/** The same question to all boards. */
const askAll = async (...question) => (await Promise.all((await doors()).map((door) => ask(door, ...question)))).filter(Boolean);

/** The app that has started this program, as it calls itself. */
let who = '';
/** By the name of the door: the lines that stay open, so that each board knows the app is there, and how long to leave those alone that did not open. */
const [lines, shut] = [new Map(), new Map()];
function hold(door) {
  const line = knock(toDoor(door, `line?${new URLSearchParams({ version: NAME.version, who })}`), (response) => {
    if (response.statusCode === 200) { shut.delete(door.id); response.resume(); } else line.destroy();
  });
  lines.set(door.id, line);
  line.on('error', () => undefined).on('close', () => {
    lines.delete(door.id);
    const pause = Math.min((shut.get(door.id)?.pause ?? LOOK / 2) * 2, REST);
    shut.set(door.id, { pause, until: Date.now() + pause });
  });
  line.end();
}
async function look() {
  const all = await doors();
  for (const id of shut.keys()) if (!all.some((door) => door.id === id)) shut.delete(id);
  for (const door of all) if (!lines.has(door.id) && !(shut.get(door.id)?.until > Date.now())) hold(door);
}
let looks = null;
/** From the first question for the tools on. Before that it may be a trial only: the app starts a server once more to see how old it is, and ends it again. */
function begin() {
  if (looks) return;
  looks = setInterval(() => void look(), LOOK);
  void look();
}

// ---------------------------------------------------------------- the tools

const say = (text, isError = false) => ({ content: [{ type: 'text', text }], ...(isError && { isError }) });
const codeOf = (value) => String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
/** What waits in these boards, the latest first. */
const waitingIn = (boards) =>
  boards.flatMap(({ status, json }) => (status === 200 && Array.isArray(json) ? json : [])).sort((a, b) => String(b.since).localeCompare(String(a.since)));
const listed = (all) => all.map(({ code, about }) => `- ${code}: ${about}`).join('\n');
/** What a board says that does not go with this connector. */
const saidBy = (boards) => boards.find(({ json }) => json.said)?.json.said;
/** The answer of the board that has this request, or else of one that has something to say to it. */
async function askAbout(code, signal, method, body) {
  const boards = await askAll(`requests/${code}`, signal, method, body);
  return boards.find(({ status }) => status === 200) ?? boards.find(({ status, json }) => json.said && status !== 409) ?? boards.find(({ json }) => json.said);
}
async function gone(code, signal) {
  const others = waitingIn(await askAll('requests', signal));
  const next = others.length ? `\nWaiting now:\n${listed(others)}` : ' Tell them to press the button there once more.';
  return `Request ${code} is not waiting in Asset Board any more. The artist may have stopped it, closed the board or asked again.${next}`;
}

async function readRequest({ request }, signal) {
  let code = codeOf(request);
  if (!code) {
    const boards = await askAll('requests', signal);
    const all = waitingIn(boards);
    if (!all.length) return say(saidBy(boards) ?? NOTHING, true);
    if (all.length > 1) return say(`${SEVERAL}\n${listed(all)}`);
    code = codeOf(all[0].code);
  }
  const found = await askAbout(code, signal);
  if (found?.status !== 200) return say(found?.json.said ?? await gone(code, signal), true);
  const { text, pictures } = found.json;
  return { content: [{ type: 'text', text }, ...pictures.map(({ type, data }) => ({ type: 'image', mimeType: type, data }))] };
}

async function sendDescription({ request, descriptions }, signal) {
  const code = codeOf(request);
  let texts = descriptions;
  // Some models write a list as a text.
  if (typeof texts === 'string') try { texts = JSON.parse(texts); } catch { /* it is told below */ }
  if (!code || !Array.isArray(texts) || !texts.every((one) => typeof one?.text === 'string')) return say(NOT_SENT, true);
  const found = await askAbout(code, signal, 'PUT', { texts: texts.map(({ id, text }) => ({ id: String(id), text })) });
  if (found) return say(found.json.said, found.status !== 200);
  return say(`${await gone(code, signal)}\nGive the artist the text here in the chat instead, so that they can copy it.`, true);
}
const RUNS = new Map([['read_request', readRequest], ['send_description', sendDescription]]);

// ---------------------------------------------------------------- the protocol

class Refused extends Error { constructor(code, message, data) { super(message); Object.assign(this, { code, data }); } }
const META = 'io.modelcontextprotocol/';

async function answer({ method, params }, signal) {
  const { [`${META}protocolVersion`]: version, [`${META}clientInfo`]: client = params?.clientInfo } = Object(params?._meta);
  if (version !== undefined && !PLAIN.includes(version)) throw new Refused(-32022, 'Unsupported protocol version', { supported: PLAIN, requested: version });
  who = client?.name ?? who;
  /** Without a greeting each result says of itself what it is and where it comes from, and a list how long it holds. */
  const whole = (result, holds) => (version === undefined ? result : { resultType: 'complete', ...result, ...holds, _meta: { [`${META}serverInfo`]: NAME } });
  const HOLDS = { ttlMs: 300_000, cacheScope: 'private' };
  const can = { capabilities: { tools: {} }, instructions: ABOUT };
  switch (method) {
    case 'initialize': return { protocolVersion: GREETED.includes(params?.protocolVersion) ? params.protocolVersion : GREETED[0], serverInfo: NAME, ...can };
    case 'server/discover': return whole({ supportedVersions: PLAIN, ...can }, HOLDS);
    case 'ping': return whole({});
    // Never kept: whoever has the list already asks nothing of a connector that has just begun, and then no board knows that it is there.
    case 'tools/list': begin(); return whole({ tools: TOOLS }, { ...HOLDS, ttlMs: 0 });
    case 'tools/call': {
      begin();
      const run = RUNS.get(params?.name);
      if (!run) throw new Refused(-32602, `Unknown tool: ${params?.name}`);
      return whole(await run(Object(params.arguments), signal));
    }
    default: throw new Refused(-32601, `Method not found: ${method}`);
  }
}

/** Nothing but messages may go to stdout. */
const send = (message) => { process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`); };
/** Goes to a file of the app, for whoever helps. Never what a person has written. */
const note = (line) => { process.stderr.write(`[asset-board ${NAME.version}] ${line}\n`); };
/** What is being answered, by the number of the question. */
const running = new Map();

async function hear(line) {
  let message;
  try { message = Object(JSON.parse(line)); } catch { send({ id: null, error: { code: -32700, message: 'Parse error' } }); return; }
  const { id, method, params } = message;
  if (typeof method !== 'string') return;
  if (id === undefined) { if (method === 'notifications/cancelled') running.get(params?.requestId)?.abort(); return; }
  const stop = new AbortController();
  running.set(id, stop);
  const { result, error } = await answer(message, stop.signal).then((result) => ({ result }), (error) => ({ error }));
  running.delete(id);
  // Of what was called off nobody wants to hear any more.
  if (stop.signal.aborted) return;
  if (error && !(error instanceof Refused)) note(`${method}: ${error.stack}`);
  if (!error) send({ id, result });
  else send({ id, error: error instanceof Refused ? { code: error.code, message: error.message, data: error.data } : { code: -32603, message: 'Internal error' } });
}

let rest = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (text) => {
  const all = (rest + text).split('\n');
  rest = all.pop();
  for (const line of all) if (line.trim()) void hear(line);
});
// Whoever has started it is gone. The Claude app never says so: it ends this program, and the boards notice that by their lines.
process.stdin.on('end', () => process.exit(0));
process.stdout.on('error', () => process.exit(0));
note(`started with Node ${process.versions.node}`);
