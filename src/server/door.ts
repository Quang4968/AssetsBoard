/**
 * The door for the connector of the Claude app, see connector/: a small file in the home folder says where this server is, with a key that opens nothing but what stands
 * here. The connector asks what waits to be written and brings the words back. As long as the app runs it also keeps a line open, and so the board knows that it is there.
 */
import { randomBytes } from 'node:crypto';
import { mkdir, readdir, readFile, rm } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { broken, Refusal } from './errors.ts';
import { readBody, sendJson, type Address } from './http.ts';
import { createKeys } from './keys.ts';
import { isRunning } from './lock.ts';
import { writeOwn } from './own.ts';
import { patiently } from './tasks.ts';

/** What the model has written for one of the things that it was asked about. */
export interface Text { id: string; text: string }
export interface View { type: 'image/png' | 'image/jpeg'; data: Buffer }
/** A question that waits for the app. */
export interface Waiting {
  /** Four signs. The person sees them too, so nobody takes one question for another. */
  code: string;
  /** In a few words for the model, for when several wait. */
  about: string;
  since: Date;
  /** What the model gets. */
  text: string;
  pictures: View[];
  isRead: boolean;
  /** The model has fetched it. */
  read(): void;
  /** What the model has to correct, in words for it. Null: its texts are taken. */
  take(texts: Text[]): string | null;
}
export interface Door {
  /** Tells the connectors where this server is. */
  open(port: number): Promise<void>;
  answer(request: IncomingMessage, response: ServerResponse, address: Address): Promise<void>;
  /** A connector is there. */
  isIn(): boolean;
  /** None is there, but one has knocked that this server cannot talk with. */
  isOld(): boolean;
  close(): Promise<void>;
}
/** `changed`: one has come, the last one has gone, or one has knocked that is too old. */
interface DoorOptions { home: string; waiting: ReadonlyMap<string, Waiting>; changed(): void; log(line: string): void }

/** The way both talk with each other. Nothing brings a new connector to a person by itself, so one from before may be there for years. */
const WAY = '1';
const OLD = 'This connector does not fit the Asset Board that is open, and has to be installed again. Tell the person to go back to Asset Board, which says what to do.';
const TAKEN = 'It is in Asset Board now. Tell the artist so in one short sentence, in their language.';
const done = (code: string): string => `Request ${code} is done: its words are in Asset Board already, and nothing has changed there now. `
  + 'If you have other words for it, give them to the artist here in the chat, so that they can copy them.';
const NOT_FOR_YOU = 'Chỗ này chỉ dành cho phần nối với app Claude.';
/** Bytes of what a model sends, and texts in it. Nobody has asked for more. */
const [LARGE, MANY] = [1_000_000, 1000];
/** ms between two signs of life on a line. */
const BEAT = 20_000;

export function createDoor({ home, waiting, changed, log }: DoorOptions): Door {
  const keys = createKeys();
  /** Goes back with each answer, and stands nowhere else but in the file: by that the connector knows a board from a program that has the port of one that was cut off. */
  const proof = randomBytes(32).toString('base64url');
  const folder = join(home, '.asset-board/doors');
  const file = join(folder, `${randomBytes(6).toString('hex')}.json`);
  /** The app starts several connectors: one for its chats, and others for what else it does. */
  const lines = new Set<ServerResponse>();
  /** The codes of what was answered. Some models send the same twice, or once more when the person asks for something else in the chat. */
  const answered = new Set<string>();
  let isOld = false;
  const beats = setInterval(() => { for (const line of lines) line.write(':\n\n'); }, BEAT);
  beats.unref();

  function hold(line: ServerResponse, query: URLSearchParams): void {
    line.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    line.write(':\n\n');
    lines.add(line);
    isOld = false;
    const [version, who] = ['version', 'who'].map((name) => (query.get(name) ?? '').replace(/[^\w. -]/g, '').slice(0, 40));
    log(`claude: connector ${version} is there, started by ${who}`);
    const gone = () => { if (lines.delete(line) && !lines.size) changed(); };
    line.on('close', gone).on('error', gone);
    if (lines.size === 1) changed();
  }

  return {
    isIn: () => lines.size > 0, isOld: () => isOld && !lines.size,
    async open(port) {
      await mkdir(folder, { recursive: true, mode: 0o700 });
      // A server that was cut off has left its file behind. It does no harm, but nobody else would ever take it away.
      for (const name of await readdir(folder)) {
        const left = Object(await readFile(join(folder, name), 'utf8').then(JSON.parse).catch(() => null)) as { pid?: unknown };
        if (!isRunning(left.pid)) await rm(join(folder, name), { force: true });
      }
      await writeOwn(file, JSON.stringify({ port, token: keys.token, proof, pid: process.pid }));
    },
    async answer(request, response, { parts: [area, code, ...rest], query }) {
      const { method, headers } = request;
      if (!keys.isToken(headers.authorization)) throw new Refusal(401, NOT_FOR_YOU);
      response.setHeader('x-proof', proof);
      if (headers['x-way'] !== WAY) { isOld = true; changed(); sendJson(response, 409, { said: OLD }); return; }
      if (method === 'GET' && area === 'line' && !code) { hold(response, query); return; }
      if (area !== 'requests' || rest.length) throw new Refusal(404, NOT_FOR_YOU);
      if (method === 'GET' && !code) { sendJson(response, 200, [...waiting.values()].map(({ code: its, about, since }) => ({ code: its, about, since }))); return; }
      const texts = method === 'PUT' ? textsIn(await readBody(request, LARGE, NOT_FOR_YOU)) : null;
      // The person may have stopped it meanwhile.
      const one = waiting.get(code ?? '');
      if (!one && code && answered.has(code)) { sendJson(response, 410, { said: done(code) }); return; }
      if (!one) throw new Refusal(404, NOT_FOR_YOU);
      if (texts) {
        const wrong = one.take(texts);
        if (!wrong) answered.add(one.code);
        sendJson(response, wrong ? 422 : 200, { said: wrong ?? TAKEN });
        return;
      }
      if (method !== 'GET') throw new Refusal(405, NOT_FOR_YOU);
      one.read();
      sendJson(response, 200, { text: one.text, pictures: one.pictures.map(({ type, data }) => ({ type, data: data.toString('base64') })) });
    },
    async close() {
      clearInterval(beats);
      for (const line of lines) line.end();
      await patiently(() => rm(file, { force: true }));
    },
  };
}

const isText = (one: Partial<Text> | null): boolean => typeof one?.id === 'string' && typeof one.text === 'string';
function textsIn(body: Buffer): Text[] {
  let texts: unknown;
  try { ({ texts } = Object(JSON.parse(body.toString('utf8')))); } catch { /* it is refused below */ }
  if (Array.isArray(texts) && texts.length <= MANY && texts.every(isText)) return texts;
  throw broken();
}
