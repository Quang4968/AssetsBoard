/** The calls of the page, one line each, in the order of `Api` in shared/types.ts. */
import { readBoard, readItem, readLayout, readRequest, readStyle } from '../core/files.ts';
import { isOutline, isSafeName } from '../core/ids.ts';
import { HOME } from '../shared/types.ts';
import type { Report } from '../shared/types.ts';
import { broken, Refusal } from './errors.ts';
import { isInboxName, isReason } from './inbox.ts';
import type { Painting } from './painting.ts';
import type { OpenProject, Reader } from './project.ts';
import type { Reporting } from './reports.ts';
import { PICTURE_LIMIT, pictureType } from './pictures.ts';
import { saveSingle } from './singles.ts';

export interface Call extends Reader {
  query: URLSearchParams;
  json(): Promise<unknown>;
  /** The body, which must be a PNG. */
  png(): Promise<Buffer>;
}

/** Bytes as an answer. Anything else is sent as JSON. */
export interface FileAnswer { type: string; data: Buffer }
export const isFile = (answer: unknown): answer is FileAnswer => Buffer.isBuffer((answer as FileAnswer | undefined)?.data);

/** `:` stands for a name, handed to `run` in the same order. */
type Route = [method: string, path: string, run: (call: Call, first: string, second: string) => Promise<unknown>];

const OTHER_VERSION = 'Trang này và máy chủ của nó khác phiên bản. Hãy đóng Asset Board rồi mở lại.';
const noFile = () => new Refusal(404, 'Không thấy file này nữa.');
const DOWNLOAD = 'https://chatgpt.com/download/';

const list = (json: unknown): unknown[] => { if (Array.isArray(json)) return json; throw broken(); };
const name = (value: unknown): string => { if (typeof value === 'string' && isSafeName(value)) return value; throw broken(); };
const png = (file: string): string => { if (/\.png$/i.test(file)) return file; throw new Refusal(415, 'Asset Board chỉ lưu ảnh PNG.'); };
/** What is sent for one thing must not land in the file of another. */
const matching = <T extends { id: string }>(value: T, id: string): T => { if (value.id === id) return value; throw broken(); };

export type AskApi = (method: string, parts: string[], call: Call) => Promise<unknown>;

/** `openAddress`: opens a page in the browser of the person. There whenever `project.painting` is. */
export function createApi(project: OpenProject, openFolder?: (path: string) => void, openAddress: (address: string) => void = () => {}, reports?: Reporting): AskApi {
  const { disk, boards, styles, inbox, exports, painting, summary, load, change, changeThing, createBoard } = project;
  const onBoard = <T>(call: Call, slug: string, run: () => Promise<T>) => changeThing(call.page, `boards/${slug}`, run);
  const picture = (folder: 'images' | 'thumbs'): Route[2] => async (call, slug, file) => {
    const place = ['boards', slug, folder, png(file)];
    const data = await call.png();
    return change(async () => {
      await boards.mustExist(slug);
      if (isOutline(file)) await disk.ignoreNew();
      await disk.write(place, data);
    });
  };
  const painter = (): Painting => { if (painting) return painting; throw new Refusal(404, 'Ở đây không nhờ ChatGPT vẽ được. Hãy chép yêu cầu rồi dán vào chat.'); };
  const drop = (place: string[]) => change(() => disk.trash(place));
  const inInbox = (slug: string, file: string) => { if (isInboxName(file)) return ['boards', slug, 'inbox', file]; throw noFile(); };

  const routes: Route[] = [
    ['GET', 'project', async (call) => ({ ...await summary(call), reports: reports?.state() ?? null })],
    ['POST', 'boards', async (call) => {
      const { name: title, styleId = null } = Object(await call.json()) as { name?: unknown; styleId?: unknown };
      if (typeof title !== 'string' || !title.trim()) throw new Refusal(400, 'Board cần có tên.');
      const style = styleId === null ? null : name(styleId);
      if (style && !(await styles.has(style))) throw new Refusal(404, 'Không thấy bộ phong cách này nữa. Hãy đóng Asset Board rồi mở lại.');
      return createBoard(call, title.trim(), style);
    }],
    ['GET', 'boards/:', load],
    ['PUT', 'boards/:', async (call, slug) => {
      const board = readBoard(await call.json());
      return onBoard(call, slug, () => boards.save(call.page, slug, board));
    }],
    ['DELETE', 'boards/:', (call, slug) => onBoard(call, slug, async () => { await boards.remove(slug); painting?.leave(slug); })],
    ['PUT', 'boards/:/items', async (call, slug) => {
      const items = list(await call.json()).map(readItem);
      return onBoard(call, slug, async () => { await boards.saveItems(call.page, slug, items); painting?.follow(slug); });
    }],
    ['DELETE', 'boards/:/items', async (call, slug) => {
      const ids = list(await call.json()).map(name);
      return onBoard(call, slug, async () => { await boards.removeItems(call.page, slug, ids); painting?.follow(slug); });
    }],
    ['PUT', 'boards/:/layout', async (call, slug) => {
      const layout = readLayout(await call.json());
      return onBoard(call, slug, () => boards.saveLayout(call.page, slug, layout));
    }],
    ['PUT', 'boards/:/requests/:', async (call, slug, id) => {
      const { request, text } = Object(await call.json()) as { request?: unknown; text?: unknown };
      const value = matching(readRequest(request), id);
      if (typeof text !== 'string') throw broken();
      return onBoard(call, slug, async () => { await boards.saveRequest(call.page, slug, value, text); painting?.follow(slug); });
    }],
    ['POST', 'boards/:/draw', async (call, slug) => {
      const { requests, terms } = Object(await call.json()) as { requests?: unknown; terms?: unknown };
      const ids = list(requests).map(name);
      const { who, pays: price } = Object(terms) as { who?: unknown; pays?: unknown };
      const pays = (['plan', 'unknown', 'credits', 'api'] as const).find((one) => one === price);
      if (!pays || typeof who !== 'string') throw broken();
      const { draw } = painter();
      // Of two windows only the one that writes: the other one would have the same pictures drawn again.
      await change(() => boards.mustExist(slug));
      return draw(slug, ids, { who, pays });
    }],
    ['GET', 'painter', () => painter().look()],
    ['POST', 'painter/signin', () => painter().signIn()],
    // The address stands here and not in the call: nobody shall have any other page opened.
    ['POST', 'painter/app', async () => { painter(); openAddress(DOWNLOAD); }],
    ['GET', 'boards/:/inbox', async (_, slug) => { await boards.mustExist(slug); return inbox.list(slug); }],
    ['GET', 'boards/:/inbox/:', async (_, slug, file) => {
      const data = await disk.read(inInbox(slug, file), PICTURE_LIMIT);
      if (!data) throw noFile();
      const type = isReason(file) ? 'text/plain; charset=utf-8' : pictureType(data);
      if (!type) throw new Refusal(415, 'File này không phải ảnh PNG, JPEG hay WebP.');
      return { type, data };
    }],
    ['DELETE', 'boards/:/inbox/:', async (_, slug, file) => drop(inInbox(slug, file))],
    ['PUT', 'boards/:/images/:', picture('images')],
    ['PUT', 'boards/:/thumbs/:', picture('thumbs')],
    ['PUT', 'boards/:/exports/:', async (call, slug, file) => {
      const to = png(file);
      const data = await call.png();
      return change(() => boards.putExport(slug, to, data, call.query.get('from') ?? ''));
    }],
    ['GET', 'boards/:/exports', (_, slug) => boards.exported(slug)],
    ['DELETE', 'boards/:/exports/:', async (_, slug, file) => { const gone = png(file); return change(() => exports.drop(slug, gone)); }],
    ['PUT', 'boards/:/png/:', async (call, slug, file) => {
      const to = png(file);
      const data = await call.png();
      // The board may be gone: what somebody still had in hand is saved all the same.
      return change(() => saveSingle(disk, slug, to, data));
    }],
    ['PUT', 'styles/:', async (call, id) => {
      const style = matching(readStyle(await call.json()), id);
      return changeThing(call.page, `styles/${id}`, () => styles.save(call.page, style));
    }],
    ['PUT', 'styles/:/refs/:', async (call, id, file) => {
      const place = ['styles', id, 'refs', png(file)];
      const data = await call.png();
      return change(() => disk.write(place, data));
    }],
    // Nothing of the project is written with these two, so they need no lock.
    ['PUT', 'reports', async (call) => {
      const rows = list(await call.json());
      if (!rows.every((row) => ['decision', 'error'].includes((row as Report | null)?.kind ?? ''))) throw broken();
      reports?.tell(rows as Report[]);
    }],
    ['PUT', 'reports/on', async (call) => {
      const { isOn } = Object(await call.json()) as { isOn?: unknown };
      if (typeof isOn !== 'boolean') throw broken();
      await reports?.agree(isOn);
    }],
    ['POST', 'open', async (call) => {
      if (!openFolder) throw new Refusal(404, 'Ở đây không tự mở thư mục được. Hãy chép đường dẫn rồi mở bằng tay.');
      const { path } = Object(await call.json()) as { path?: unknown };
      const [home, ...parts] = typeof path === 'string' ? path.split('/') : [];
      if (home !== HOME || !parts.every(isSafeName)) throw broken();
      const folder = await disk.openable(parts);
      if (!folder) throw new Refusal(404, 'Không thấy thư mục này nữa.');
      openFolder(folder);
    }],
  ];

  return (method, parts, call) => {
    const here = routes.flatMap(([verb, path, run]) => { const names = fit(path.split('/'), parts); return names ? [{ verb, run, names }] : []; });
    const route = here.find(({ verb }) => verb === method);
    if (!route) throw new Refusal(here.length ? 405 : 404, OTHER_VERSION);
    return route.run(call, route.names[0] ?? '', route.names[1] ?? '');
  };
}

/** The parts that stand at a `:`, or null when the path is another one. */
function fit(path: string[], parts: string[]): string[] | null {
  if (path.length !== parts.length || !path.every((one, i) => one === ':' || one === parts[i])) return null;
  return parts.filter((_, i) => path[i] === ':');
}
