/** The local server of Asset Board: serves the page and reads and writes the files of one project. */
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import type { HostStart } from '../shared/types.ts';
import { createAgy } from './agy.ts';
import { createApi, isFile } from './api.ts';
import { createChatGpt } from './chatgpt.ts';
import type { Program } from './codex.ts';
import { createDesk } from './desk.ts';
import { answerTo, broken, codeOf, Refusal } from './errors.ts';
import { readAddress, readBody, sendBytes, sendJson, type Address } from './http.ts';
import { JSON_LIMIT } from './json.ts';
import { createKeys } from './keys.ts';
import { PICTURE_LIMIT, pictureType } from './pictures.ts';
import { createLores, type LoreOptions } from './lore.ts';
import { createHider } from './private.ts';
import { openProject } from './project.ts';
import { createReports, type ReportsOptions } from './reports.ts';
import { programOf, readPage } from './static.ts';
import { sleep } from './tasks.ts';
import type { Updates } from './updates.ts';
import { createWriters, type WritersOptions } from './writers.ts';

export interface ServerOptions {
  /** Absolute path of the project folder. The server touches no file outside its `asset-board/` folder, but for what `chatgpt`, `reports` and `writers` need. */
  project: string;
  /** Folder the build made. Default: the one this file is in. Only web/, core/ and shared/ of it are served; the page is /web/index.html. */
  dist?: string;
  /** Default: the same one for a project each time, or any free one when another program has that. 0: any free one. */
  port?: number;
  /** `token` of an earlier run on this project, so that a page that is still open goes on. Default: a new one. */
  token?: string;
  /** Who may show the page in a frame, for the header `frame-ancestors`, e.g. ['vscode-webview:']. Default: nobody but the page itself. */
  frameAncestors?: string[];
  /** Opens a folder in Finder or Explorer. Leave it out when the host does that itself after the message `reveal`. */
  openFolder?: (path: string) => void;
  /**
   * Lets the board ask ChatGPT on this machine to draw, with the account that is signed in there. Default: it does not, and nothing leaves this machine.
   * Only for a program on the person's own machine and with their own account: OpenAI does not permit this sign-in for anything that is sold, or that others
   * use from elsewhere, and no picture may be drawn this way on a machine that several share.
   * `openAddress` opens a page in the person's browser: the one to sign in, or to get the app. `isUsual`: ChatGPT draws unless the person chooses otherwise.
   * `program`: a stand-in for Codex, for tests.
   */
  chatgpt?: { openAddress: (address: string) => void; isUsual?: boolean; program?: Program };
  /**
   * Tells whoever makes this app what is decided in it and what goes wrong, once the person at this machine has agreed. Default: it does not, and nobody is
   * asked. No picture, account or path is ever in it.
   */
  reports?: ReportsOptions;
  /**
   * Lets an AI write what a picture is drawn from: ChatGPT as above, or Gemini and Claude, each through what is on this machine or with a key of the person's own. To
   * each the person can lend skills and notes that AIs have on this machine. Default: nobody writes, and nothing outside of the project is read. `folder`: one of
   * this program alone, for the keys, for what was chosen and for the program that asks Gemini.
   */
  writers?: WritersOptions & Pick<LoreOptions, 'home'>;
  /** Lets the page tell of new versions of this app and install them, see updates.ts. Default: it says nothing about them. Only for a program that can replace itself. */
  updates?: Pick<Updates, 'state' | 'step' | 'listen'>;
  log?: (line: string) => void;
}

export interface RunningServer {
  /** http://127.0.0.1:<port> */
  origin: string;
  /** Needed for every call. Never written to a file or a log. */
  token: string;
  /** Address for the frame, token included in the part after `#`. */
  address(start?: { theme?: 'light' | 'dark'; board?: string }): string;
  /** So many pictures are still to come from ChatGPT. They are drawn no further once the server stops. */
  drawing(): number;
  /** Whether anything is told to whoever makes this app once the person has agreed, see `reports`. */
  tells: boolean;
  /** Something went wrong in the program around the server. It is told like everything else that does, see `reports`. */
  failed(what: string, error: unknown): void;
  /** ChatGPT draws right now. While it only waits, for a line or for room on the disk, the machine may as well fall asleep. */
  isDrawing(): boolean;
  /** Lets a page that is closing right now save its last changes, then gives the project free for others. */
  stop(): Promise<void>;
}

const PAGE = '/web/index.html';
/** A page that is closed together with the server sends its last changes in this time, in ms. */
const LAST_WORDS = 300;
const TOO_MUCH = 'Có quá nhiều thay đổi cùng lúc (hơn 5 MB) nên chưa lưu được. Hãy chia bớt món sang board khác.';
const TOO_LARGE = 'Ảnh lớn hơn 40 MB nên chưa lưu được. Hãy thu nhỏ ảnh rồi thử lại.';
const NO_ENTRY = 'Asset Board không nhận ra cửa sổ này nữa. Hãy đóng Asset Board rồi mở lại.';
const NOT_HERE = 'Asset Board chỉ mở được từ phần mềm đã khởi động nó.';

/** With its port a page keeps its address, and with that whatever the browser remembers for it. Below the ports that systems hand out by themselves. */
const usualPort = (folder: string): number => 20_000 + createHash('sha256').update(folder).digest().readUInt32BE() % 10_000;

export async function startServer(options: ServerOptions): Promise<RunningServer> {
  const folder = resolve(options.project);
  if (!(await stat(folder).catch(() => null))?.isDirectory()) throw new Error(`Không thấy thư mục project: ${folder}`);
  const dist = resolve(options.dist ?? join(import.meta.dirname, '..'));
  const headers = rules(options.frameAncestors);
  const program = await programOf(dist);
  const keys = createKeys(options.token);
  const log = (line: string) => options.log?.(keys.hide(line));
  const { chatgpt } = options;
  const { version = '0', reports: told } = await buildOf(dist);
  const about = { readKey: keys.readKey, opens: Boolean(options.openFolder), usual: chatgpt?.isUsual ? 'chatgpt' : 'chat' } as const;
  const project = openProject(folder, about, log, undefined, undefined, chatgpt && ((changed) => createChatGpt({ ...chatgpt, version, changed, log })));
  const places = [[folder, 'dự án:'], [dist, 'app:'], [homedir(), '~']] as [string, string][];
  const hide = (text: string) => createHider([...places, ...names.map((name): [string, string] => [`http://${name}`, 'trang:'])])(keys.hide(text));
  const to = options.reports?.address ?? told?.address;
  const reports = options.reports && to ? createReports({ ...options.reports, address: to, version, project: folder === homedir() ? 'thư mục nhà' : basename(folder) || folder, hide, log }) : undefined;
  const { writers } = options;
  const openAddress = chatgpt?.openAddress ?? writers?.openAddress ?? (() => {});
  const claude = writers && createDesk({ ...writers, ...writers.claude, connector: join(dist, 'connector/Asset-Board.mcpb'), openAddress, log });
  const gemini = writers && createAgy({ version, fetch, ...writers, folder: join(writers.folder, 'agy'), log, program: writers.agy });
  const writing = writers && { writers: createWriters(writers, project.chatgpt, { claude: claude!, gemini: gemini! }), lores: createLores(folder, { ...writers, folder: join(writers.folder, 'lore') }) };
  const api = createApi(project, options.openFolder, openAddress, reports, writing, options.updates);
  const deaf = options.updates?.listen((update) => project.events.send({ type: 'update', update }));

  let names: string[] = [];
  let ending = false;

  /** Only this machine's own page may ask: a foreign site can reach 127.0.0.1 through the person's browser, but not with these headers. */
  function checkSource({ headers: { host = '', origin } }: IncomingMessage): void {
    if (!names.includes(host.toLowerCase())) throw new Refusal(403, NOT_HERE);
    if (origin !== undefined && !names.some((name) => origin === `http://${name}`)) throw new Refusal(403, NOT_HERE);
  }

  async function answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    checkSource(request);
    if (ending) throw new Refusal(503, 'Asset Board đang đóng.');
    const address = readAddress(request.url);
    const [area, ...rest] = address.parts;
    if (area === 'api') { await answerCall(request, response, { ...address, parts: rest }); return; }
    if (area === 'claude' && claude) { await claude.answer(request, response, { ...address, parts: rest }); return; }
    if (request.method !== 'GET') throw new Refusal(405, NOT_HERE);
    if (area === 'img') { await sendPicture(request, response, { ...address, parts: rest }); return; }
    if (!area) { response.writeHead(302, { location: PAGE }).end(); return; }
    const file = await readPage(dist, address.parts);
    if (!file) throw new Refusal(404, 'Không có trang này.');
    sendBytes(response, file.type, file.data, { 'cache-control': 'no-cache' });
  }

  async function answerCall(request: IncomingMessage, response: ServerResponse, { parts, query }: Address): Promise<void> {
    const { method = '', headers: { authorization, 'x-page': page } } = request;
    const mayAll = keys.isToken(authorization);
    if (method === 'GET' && parts.join('/') === 'events' && (mayAll || keys.isReadKey(query.get('k')))) {
      project.events.join(query.get('page') ?? '', response, { type: 'hello', writer: await project.writer(), program, painter: project.painting?.painter(), update: options.updates?.state() });
      project.inbox.look();
      return;
    }
    if (!mayAll) throw new Refusal(401, NO_ENTRY);
    const gone = new AbortController();
    // The person has stopped it or closed the page: that is no fault, and nobody is told of one.
    response.once('close', () => { if (!response.writableFinished) gone.abort(new Refusal(499, 'Trang không đợi câu trả lời nữa.')); });
    const result = await api(method, parts, {
      page: String(page ?? ''), query, gone: gone.signal,
      sent: (then) => { response.once('finish', () => { if (response.statusCode === 200) then(); }); },
      bytes: (limit, tooLarge) => readBody(request, limit, tooLarge),
      json: async () => parse(await readBody(request, JSON_LIMIT, TOO_MUCH)),
      png: async () => {
        const data = await readBody(request, PICTURE_LIMIT, TOO_LARGE);
        if (pictureType(data) !== 'image/png') throw new Refusal(415, 'File này không phải ảnh PNG nên chưa lưu được.');
        return data;
      },
    });
    if (isFile(result)) sendBytes(response, result.type, result.data); else sendJson(response, 200, result ?? {});
  }

  /** Any picture below `asset-board/`. The browser may keep it but asks each time whether it is still the same. */
  async function sendPicture(request: IncomingMessage, response: ServerResponse, { parts, query }: Address): Promise<void> {
    if (!keys.isReadKey(query.get('k')) && !keys.isToken(request.headers.authorization)) throw new Refusal(401, NO_ENTRY);
    const found = /\.(png|jpe?g|webp)$/i.test(parts.at(-1) ?? '') ? await project.disk.find(parts) : null;
    if (!found) throw new Refusal(404, 'Không thấy ảnh này nữa.');
    const caching = { 'cache-control': 'private, no-cache', etag: `"${found.mark.size}-${found.mark.modified}"` };
    if (request.headers['if-none-match'] === caching.etag) { response.writeHead(304, caching).end(); return; }
    const data = await project.disk.read(parts, PICTURE_LIMIT);
    const type = data && pictureType(data);
    if (!type) throw new Refusal(404, 'File này không phải ảnh.');
    sendBytes(response, type, data, caching);
  }

  const server = createServer((request, response) => {
    for (const [name, value] of Object.entries(headers)) response.setHeader(name, value);
    answer(request, response).catch((error: unknown) => {
      const { status, sentence, expected } = answerTo(error);
      // The path only: the part after `?` may hold a key.
      const call = `${request.method} ${request.url?.split('?')[0]}`;
      log(`${call} ${status}${expected ? '' : ` ${error instanceof Error ? error.stack : error}`}`);
      // What stands behind a sentence about the disk only the server knows.
      if (!expected || codeOf(error)) reports?.failed(`Máy chủ, ${call.replace(' /api/', ' ')}`, error);
      if (response.headersSent) response.destroy(); else sendJson(response, status, { error: sentence });
    });
  });
  // A line that is closed just when the page wants to use it again would look like a server that is gone.
  server.keepAliveTimeout = 60_000;
  const listen = (port: number) => new Promise<void>((done, fail) => {
    server.once('error', fail).listen(port, '127.0.0.1', () => { server.off('error', fail); done(); });
  });
  try { await (options.port === undefined ? listen(usualPort(folder)).catch(() => listen(0)) : listen(options.port)); }
  catch (error) { deaf?.(); await project.stop(); throw error; }
  server.on('error', (error) => log(`server: ${error.stack}`));
  const { port } = server.address() as AddressInfo;
  names = [`127.0.0.1:${port}`, `localhost:${port}`];
  const origin = `http://${names[0]}`;
  log(`serving ${folder} on ${origin}`);
  // Without it the Claude app only does not find the board.
  await claude?.open(port).catch((error: unknown) => log(`claude: ${codeOf(error)}`));

  let stopping: Promise<void> | null = null;
  return {
    origin, token: keys.token,
    address(start = {}) {
      const data: HostStart = { token: keys.token, ...start };
      return `${origin}${PAGE}#ikame=${Buffer.from(JSON.stringify(data)).toString('base64url')}`;
    },
    drawing: () => project.painting?.pictures() ?? 0,
    tells: reports !== undefined,
    failed: (what, error) => reports?.failed(what, error),
    isDrawing: () => project.painting?.isAtWork() ?? false,
    stop() {
      stopping ??= (async () => {
        log('stopping');
        deaf?.();
        if (project.events.recently(1000)) await sleep(LAST_WORDS);
        ending = true;
        const closed = new Promise<void>((done) => { server.close(() => done()); });
        try { await project.stop(); } finally {
          await Promise.allSettled([reports?.stop(), writing?.writers.stop()]);
          // Answers on their way get a moment, then every line is cut.
          const idle = setInterval(() => server.closeIdleConnections(), 20);
          const cut = setTimeout(() => server.closeAllConnections(), 500);
          await closed;
          clearInterval(idle); clearTimeout(cut);
        }
        log('stopped');
      })();
      return stopping;
    },
  };
}

/** What stands beside this build: its number, and where whoever makes it wants to be told, see drive/nhan.gs. */
async function buildOf(dist: string): Promise<{ version?: string; reports?: { address?: string } }> {
  try { return JSON.parse(await readFile(join(dist, 'package.json'), 'utf8')); } catch { return {}; }
}

function parse(body: Buffer): unknown {
  try { return JSON.parse(body.toString('utf8')); } catch { throw broken(); }
}

/** Sent with every answer. No CORS header anywhere: other sites have no business here. */
function rules(ancestors: string[] = []): Record<string, string> {
  for (const one of ancestors) if (!/^[\w.:/*'-]+$/.test(one)) throw new Error(`Not a source for frame-ancestors: ${one}`);
  return {
    'content-security-policy': [
      "default-src 'none'", "script-src 'self'", "worker-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' blob: data:", "connect-src 'self'",
      "base-uri 'none'", "form-action 'none'", `frame-ancestors ${ancestors.join(' ') || "'self'"}`,
    ].join('; '),
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  };
}
