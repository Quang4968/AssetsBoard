/** The page's only way to the server. */
import { newId } from '../../core/ids.ts';
import type { Api, BoardFull, InboxFile, Local, Look, Lore, Painter, Project, ServerEvent, Writer, Written } from '../../shared/types.ts';

/** Something was refused, by the server or before it was asked. `message` is a sentence for the person. status 0: the server did not answer. */
export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string, cause?: unknown) { super(message, { cause }); this.name = 'ApiError'; this.status = status; }
}

/** The person thought better of it. Nothing was made, and there is nothing to tell. */
export class NeverMind extends ApiError { constructor() { super(400, 'never mind'); this.name = 'NeverMind'; } }

/** The server did not answer. */
export const isSilent = (error: unknown): boolean => error instanceof ApiError && error.status === 0;
/** There is no such file any more. */
export const isGone = (error: unknown): boolean => error instanceof ApiError && error.status === 404;
/** The file is there and cannot be read, e.g. because of a conflict in Git. */
export const isTorn = (error: unknown): boolean => error instanceof ApiError && error.status === 409;
export const isLost = (error: unknown): boolean => isGone(error) || isTorn(error);
/** An AI cannot be asked the way it is connected. */
export const isUnlinked = (error: unknown): boolean => error instanceof ApiError && error.status === 424;

/** The calls, and whether the server is there at all: `lost` hears when it is not, and the next `hello` says that it is back. */
export interface Connection extends Api { events(listen: (event: ServerEvent) => void, lost?: () => void): () => void }

/** Waits between tries, in ms. The last one repeats. */
export const RETRY = [1000, 2000, 5000, 10_000];
const TIMEOUT = 30_000;
/** An AI takes its time, and Claude on this machine waits for the person besides. The server gives up after ten minutes or somewhat more and says why: that has to come first. */
const LONG = 1_200_000;
/** Its program takes its time as well, above all when it starts for the first time, and nobody thinks better of that. */
const PATIENT = new AbortController().signal;
/** ms without the line of events until the server counts as lost. When it is there, a browser has the line back after about three seconds. */
const PATIENCE = 5000;
/** A `keepalive` request arrives even when the page closes right after it, but browsers hold only 64 KB of them at a time. */
const KEEPALIVE = 60_000;
const SILENT = 'Không kết nối được với Asset Board. Hãy thử lại; vẫn không được thì đóng rồi mở lại.';
const broken = (status: number) => `Asset Board gặp lỗi (mã ${status}). Hãy thử lại; vẫn lỗi thì đóng rồi mở lại.`;

/** `quick`: a small write that must not be lost with the page. `never`: tells that nobody wants the answer any more. */
async function ask(address: string, options: RequestInit = {}, quick = false, never?: AbortSignal): Promise<Response> {
  const send = (keepalive: boolean) => fetch(address, { ...options, keepalive, signal: never ? AbortSignal.any([never, AbortSignal.timeout(LONG)]) : AbortSignal.timeout(TIMEOUT) });
  // The browser refuses a quick write at once when others already fill the 64 KB; then it goes the ordinary way.
  const again = (error: unknown) => { if (quick && error instanceof TypeError) return send(false); throw error; };
  const response = await send(quick).catch(again).catch((error: unknown) => { throw never?.aborted ? new NeverMind() : new ApiError(0, SILENT, error); });
  if (!response.ok) throw new ApiError(response.status, await reason(response) ?? broken(response.status));
  return response;
}

/** The server's own sentence, or null when the answer holds none. */
async function reason(response: Response): Promise<string | null> {
  const answer = await response.json().catch(() => null) as { error?: unknown } | null;
  return typeof answer?.error === 'string' && answer.error ? answer.error : null;
}

/** An answer can also break off halfway. */
const read = <T>(body: Promise<T>): Promise<T> => body.catch((error: unknown) => { throw new ApiError(0, SILENT, error); });

/** The bytes of a picture, by the address an <img> would use. */
export async function readPicture(address: string): Promise<Blob> { return read((await ask(address)).blob()); }

/** As text in JSON, without the head that names its type. */
const inText = (picture: Blob): Promise<string> => new Promise((done, fail) => {
  const reader = Object.assign(new FileReader(), { onload: () => done(String(reader.result).replace(/^[^,]*,/, '')), onerror: () => fail(reader.error) });
  reader.readAsDataURL(picture);
});

const path = (parts: readonly string[]) => parts.map(encodeURIComponent).join('/');

export function createApi(token: string): Connection {
  const page = newId();
  let readKey = '';
  /** Hears of a call that got no answer. */
  let unanswered = () => {};
  const told = (error: unknown) => { if (isSilent(error)) unanswered(); throw error; };

  function call(method: string, parts: string[], body?: unknown, query = '', never?: AbortSignal): Promise<Response> {
    const address = `/api/${path(parts)}${query}`;
    const headers: Record<string, string> = { Authorization: `Bearer ${token}`, 'X-Page': page };
    if (body instanceof Blob) return ask(address, { method, headers: { ...headers, 'Content-Type': body.type || 'image/png' }, body }).catch(told);
    if (body === undefined) return ask(address, { method, headers }, false, never).catch(told);
    const json = new TextEncoder().encode(JSON.stringify(body));
    // Sending a POST twice would make two boards.
    const quick = method !== 'POST' && json.length < KEEPALIVE;
    return ask(address, { method, headers: { ...headers, 'Content-Type': 'application/json' }, body: json }, quick, never).catch(told);
  }
  const get = async <T>(...parts: string[]): Promise<T> => read((await call('GET', parts)).json() as Promise<T>);
  const send = async (method: string, parts: string[], body?: unknown): Promise<void> => { await call(method, parts, body); };
  const picture = (...parts: string[]) => `/img/${path(parts)}?k=${encodeURIComponent(readKey)}`;

  /**
   * A browser keeps six lines to one server for all its tabs, and this one is never free again. So a page that nobody sees gives
   * it back; when it is seen again, the `hello` of the next line says that there may be news.
   * After a lost connection the browser connects again by itself, but it gives up when the server answers with an error. Then it is tried again here.
   * The server is lost when there has been no line for a while, or no line and no answer to a call either. For a page that nobody sees that means nothing.
   */
  function events(listen: (event: ServerEvent) => void, lost = () => {}): () => void {
    const { document } = globalThis;
    let source: EventSource | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let alarm: ReturnType<typeof setTimeout> | undefined;
    let tries = 0;
    const down = () => { alarm ??= setTimeout(lost, PATIENCE); unanswered = lost; };
    const calm = () => { clearTimeout(alarm); alarm = undefined; unanswered = () => {}; };
    const connect = () => {
      const line = source = new EventSource(`/api/events?k=${encodeURIComponent(readKey)}&page=${encodeURIComponent(page)}`);
      line.onmessage = ({ data }: MessageEvent<string>) => { tries = 0; calm(); listen(JSON.parse(data) as ServerEvent); };
      line.onerror = () => {
        down();
        if (line.readyState !== EventSource.CLOSED) return;
        timer = setTimeout(connect, RETRY[Math.min(tries++, RETRY.length - 1)]);
      };
    };
    const close = () => { clearTimeout(timer); calm(); source?.close(); };
    const look = () => { close(); if (document?.visibilityState !== 'hidden') { down(); connect(); } };
    document?.addEventListener('visibilitychange', look);
    look();
    return () => { document?.removeEventListener('visibilitychange', look); close(); };
  }

  return {
    async project() { const project = await get<Project>('project'); readKey = project.readKey; return project; },
    createBoard: async (name, styleId) => read((await call('POST', ['boards'], { name, styleId })).json()),
    loadBoard: (slug) => get<BoardFull>('boards', slug),
    saveBoard: (slug, board) => send('PUT', ['boards', slug], board),
    deleteBoard: (slug) => send('DELETE', ['boards', slug]),
    saveItems: (slug, items) => send('PUT', ['boards', slug, 'items'], items),
    deleteItems: (slug, ids) => send('DELETE', ['boards', slug, 'items'], ids),
    saveLayout: (slug, layout) => send('PUT', ['boards', slug, 'layout'], layout),
    saveRequest: (slug, request, text) => send('PUT', ['boards', slug, 'requests', request.id], { request, text }),
    inbox: (slug) => get<InboxFile[]>('boards', slug, 'inbox'),
    readInbox: async (slug, file) => read((await call('GET', ['boards', slug, 'inbox', file])).blob()),
    clearInbox: (slug, file) => send('DELETE', ['boards', slug, 'inbox', file]),
    putPicture: (slug, folder, file, png) => send('PUT', ['boards', slug, folder, file], png),
    putExport: async (slug, file, png, from) => read((await call('PUT', ['boards', slug, 'exports', file], png, `?from=${encodeURIComponent(from)}`)).json()),
    exported: (slug) => get<string[]>('boards', slug, 'exports'),
    dropExport: (slug, file) => send('DELETE', ['boards', slug, 'exports', file]),
    savePng: async (slug, file, png) => read((await call('PUT', ['boards', slug, 'png', file], png)).json()),
    saveStyle: (style) => send('PUT', ['styles', style.id], style),
    putRef: (styleId, file, png) => send('PUT', ['styles', styleId, 'refs', file], png),
    saveLibrary: (library) => send('PUT', ['styles', library.id, 'library'], library),
    lookAtLibrary: async (styleId, by, files, sheet, wantsRules, terms, signal) =>
      read<Look>((await call('POST', ['styles', styleId, 'look'], { by, files, sheet: await inText(sheet), wantsRules, terms }, '', signal)).json()),
    openFolder: (path) => send('POST', ['open'], { path }),
    painter: () => get<Painter>('painter'),
    signIn: async () => read((await call('POST', ['painter', 'signin'])).json()),
    getApp: () => send('POST', ['painter', 'app']),
    report: (rows) => send('PUT', ['reports'], rows),
    agree: (isOn) => send('PUT', ['reports', 'on'], { isOn }),
    draw: async (slug, requests, terms) => read((await call('POST', ['boards', slug, 'draw'], { requests, terms })).json()),
    write: async (slug, by, wish, terms, signal) => read<Written>((await call('POST', ['boards', slug, 'write'], { by, wish, terms }, '', signal)).json()),
    writers: () => get<Writer[]>('writers'),
    keepKey: async (id, key) => read<Writer[]>((await call('PUT', ['writers', id], { key })).json()),
    openKeyPage: (id) => send('POST', ['writers', id, 'page']),
    useWay: async (id, way) => read<Writer[]>((await call('PUT', ['writers', id], { way })).json()),
    local: async (id) => read<Local>((await call('GET', ['writers', id, 'here'], undefined, '', PATIENT)).json()),
    stepTo: async (id, step) => read<Local>((await call('POST', ['writers', id, 'here'], { step }, '', PATIENT)).json()),
    lore: () => get<Lore[]>('lore'),
    readLore: async (id) => (await get<{ text: string }>('lore', id)).text,
    lend: (ids) => send('PUT', ['lore', 'on'], { ids }),
    bringLore: async (name, data) => { await call('POST', ['lore'], new Blob([data], { type: 'application/octet-stream' }), `?name=${encodeURIComponent(name)}`); },
    dropLore: (id) => send('DELETE', ['lore', id]),
    stepUpdate: (step) => send('POST', ['update'], { step }),
    pictureUrl: (slug, folder, file) => picture('boards', slug, folder, file),
    refUrl: (styleId, file) => picture('styles', styleId, 'refs', file),
    trashUrl: (file) => picture('trash', file),
    events,
  };
}
