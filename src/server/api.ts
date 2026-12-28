/** The calls of the page, one line each, in the order of `Api` in shared/types.ts. */
import { readBoard, readItem, readLayout, readLibrary, readRequest, readStyle } from '../core/files.ts';
import { isOutline, isSafeName } from '../core/ids.ts';
import { HOME } from '../shared/types.ts';
import type { Keyed, LocalStep, Report, Terms, UpdateStep, Writer } from '../shared/types.ts';
import { broken, Refusal } from './errors.ts';
import { isInboxName, isReason } from './inbox.ts';
import { BRING_LIMIT, type Lores } from './lore.ts';
import type { Painting } from './painting.ts';
import { nowhere } from './private.ts';
import type { OpenProject, Reader } from './project.ts';
import type { Reporting } from './reports.ts';
import { PICTURE_LIMIT, pictureType } from './pictures.ts';
import { saveSingle } from './singles.ts';
import type { Updates } from './updates.ts';
import { KEY_PAGES, type Writers } from './writers.ts';
import { lookAtLibrary, readSheet, readWish, write } from './writing.ts';

export interface Call extends Reader {
  query: URLSearchParams;
  json(): Promise<unknown>;
  /** The body as it is, or a refusal with this sentence. */
  bytes(limit: number, tooLarge: string): Promise<Buffer>;
  /** Nobody waits for the answer any more. */
  gone: AbortSignal;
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
const STEPS: readonly LocalStep[] = ['get', 'signIn', 'join', 'open'];
const UPDATE_STEPS: readonly UpdateStep[] = ['look', 'get', 'install', 'page'];

const list = (json: unknown): unknown[] => { if (Array.isArray(json)) return json; throw broken(); };
const name = (value: unknown): string => { if (typeof value === 'string' && isSafeName(value)) return value; throw broken(); };
const png = (file: string): string => { if (/\.png$/i.test(file)) return file; throw new Refusal(415, 'Asset Board chỉ lưu ảnh PNG.'); };
/** What is sent for one thing must not land in the file of another. */
const matching = <T extends { id: string }>(value: T, id: string): T => { if (value.id === id) return value; throw broken(); };

export type AskApi = (method: string, parts: string[], call: Call) => Promise<unknown>;

/** `openAddress`: opens a page in the browser of the person. There whenever `project.painting` is. */
export function createApi(project: OpenProject, openFolder?: (path: string) => void, openAddress: (address: string) => void = () => {}, reports?: Reporting, writing?: { writers: Writers; lores: Lores }, updates?: Pick<Updates, 'step'>): AskApi {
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
  const mine = (): NonNullable<typeof writing> => { if (writing) return writing; throw new Refusal(404, 'Ở đây chưa nhờ AI viết mô tả được.'); };
  const writer = (id: unknown): Writer['id'] => { if (id === 'chatgpt' || id === 'gemini' || id === 'claude') return id; throw broken(); };
  const keyed = (id: unknown): Keyed => { const who = writer(id); if (who === 'chatgpt') throw broken(); return who; };
  const termsIn = (value: unknown): Terms => {
    const { who, pays: price } = Object(value) as { who?: unknown; pays?: unknown };
    const pays = (['plan', 'unknown', 'credits', 'api'] as const).find((one) => one === price);
    if (!pays || typeof who !== 'string') throw broken();
    return { who, pays };
  };
  const drop = (place: string[]) => change(() => disk.trash(place));
  const inInbox = (slug: string, file: string) => { if (isInboxName(file)) return ['boards', slug, 'inbox', file]; throw noFile(); };

  const routes: Route[] = [
    ['GET', 'project', async (call) => ({ ...await summary(call), reports: reports?.state() ?? null, writes: writing !== undefined })],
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
      const [ids, agreed] = [list(requests).map(name), termsIn(terms)];
      const { draw } = painter();
      // Of two windows only the one that writes: the other one would have the same pictures drawn again.
      await change(() => boards.mustExist(slug));
      return draw(slug, ids, agreed);
    }],
    // Skills, notes and keys belong to this machine and not to the project. So these need no lock.
    ['POST', 'boards/:/write', async (call, slug) => {
      const { by, wish, terms } = Object(await call.json()) as { by?: unknown; wish?: unknown; terms?: unknown };
      const { writers, lores } = mine();
      return write(project, writers, lores, slug, writer(by), readWish(wish), terms == null ? null : termsIn(terms), call.gone);
    }],
    ['GET', 'writers', () => mine().writers.list()],
    ['PUT', 'writers/:', async (call, id) => {
      const { key, way } = Object(await call.json()) as { key?: unknown; way?: unknown };
      if (way === 'here' || way === 'key') await mine().writers.use(keyed(id), way);
      else if (key === null || typeof key === 'string') await mine().writers.keep(keyed(id), key);
      else throw broken();
      return mine().writers.list();
    }],
    ['POST', 'writers/:/page', async (_, id) => { mine(); openAddress(KEY_PAGES[keyed(id)]); }],
    ['GET', 'writers/:/here', (_, id) => mine().writers.local(keyed(id)).look()],
    ['POST', 'writers/:/here', async (call, id) => {
      const { step } = Object(await call.json()) as { step?: unknown };
      const known = STEPS.find((one) => one === step);
      if (!known) throw broken();
      return mine().writers.local(keyed(id)).step(known);
    }],
    ['GET', 'lore', () => mine().lores.list()],
    ['GET', 'lore/:', async (_, id) => ({ text: await mine().lores.read(id) })],
    ['PUT', 'lore/on', async (call) => {
      const { ids } = Object(await call.json()) as { ids?: unknown };
      await mine().lores.choose(list(ids).map(name));
    }],
    ['POST', 'lore', async (call) => ({ id: await mine().lores.bring(call.query.get('name') ?? '', await call.bytes(BRING_LIMIT, 'File này lớn hơn 5 MB nên không thêm được.')) })],
    ['DELETE', 'lore/:', (_, id) => mine().lores.drop(id)],
    ['GET', 'painter', () => painter().look()],
    ['POST', 'painter/signin', () => painter().signIn()],
    // The address stands here and not in the call: nobody shall have any other page opened.
    ['POST', 'painter/app', async () => { painter(); openAddress(DOWNLOAD); }],
    ['GET', 'boards/:/inbox', async (_, slug) => { await boards.mustExist(slug); return inbox.list(slug); }],
    ['GET', 'boards/:/inbox/:', async (_, slug, file) => {
      const data = await disk.read(inInbox(slug, file), PICTURE_LIMIT);
      if (!data) throw noFile();
      // The page writes it into the request, and with that it goes into Git.
      if (isReason(file)) return { type: 'text/plain; charset=utf-8', data: Buffer.from(nowhere(data.toString('utf8'))) };
      const type = pictureType(data);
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
    ['PUT', 'styles/:/library', async (call, id) => {
      const library = matching(readLibrary(await call.json()), id);
      return changeThing(call.page, `styles/${id}`, () => styles.saveLibrary(call.page, library));
    }],
    // It writes nothing into the project, so it needs no lock.
    ['POST', 'styles/:/look', async (call, id) => {
      const { by, terms, ...sent } = Object(await call.json()) as { by?: unknown; terms?: unknown };
      const { writers } = mine();
      return lookAtLibrary(project, writers, id, writer(by), readSheet(sent), terms == null ? null : termsIn(terms), call.gone);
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
    // About the program and not about the project: no lock. Nobody waits for the step here: installing stops this very server, which would then wait for its own answer.
    ['POST', 'update', async (call) => {
      const { step } = Object(await call.json()) as { step?: unknown };
      const known = UPDATE_STEPS.find((one) => one === step);
      if (!updates) throw new Refusal(404, 'Ở đây không tự lên bản mới được.');
      if (!known) throw broken();
      updates.step(known);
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
