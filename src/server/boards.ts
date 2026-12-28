/** Boards as files: a folder per board, a small file per item and request, so that two people's work joins easily in Git. */
import { newBoard } from '../core/board.ts';
import { oneName, slugify } from '../core/ids.ts';
import { filesIn, filesOfStyles } from '../core/missing.ts';
import { beforeTrash, originalOf } from '../core/originals.ts';
import { byRank } from '../core/rank.ts';
import { byNumber, shotOf } from '../core/request.ts';
import type { Board, BoardFull, BoardSummary, Id, Item, Layout, Missing, Request } from '../shared/types.ts';
import { BOARD_EXT, FORMAT, HOME } from '../shared/types.ts';
import type { Disk } from './disk.ts';
import { answerTo, Refusal } from './errors.ts';
import type { Exports } from './exports.ts';
import { BOARD, ITEM, LAYOUT, LIBRARY, Outdated, REQUEST, STYLE, type Json, type Kind } from './json.ts';
import type { Versions } from './seen.ts';
import { libraryPlace } from './styles.ts';
import { each } from './tasks.ts';

/** Where the pictures of a board lie on its canvas. */
export const LAYOUT_FILE = 'layout.json';

/** `page`: the one that changes something. */
export interface Boards {
  /** Folders that hold a board. */
  slugs(): Promise<string[]>;
  summaries(): Promise<BoardSummary[]>;
  /** Takes note in `versions` of every file that is in it. */
  load(slug: string, versions: Versions): Promise<BoardFull>;
  /** Of the files in `images/` that this board needed when it was last read, those that are not there now, sorted. Null when nobody can say. */
  lacking(slug: string): Promise<string[] | null>;
  /** Pictures of styles that requests still take along, as "mem/a.png": of every board as it was last read, and what was saved since. */
  along(): ReadonlySet<string>;
  /** Returns the folder it made. */
  create(page: string, name: string, styleId: Id | null): Promise<string>;
  save(page: string, slug: string, board: Board): Promise<void>;
  remove(slug: string): Promise<void>;
  saveItems(page: string, slug: string, items: Item[]): Promise<void>;
  removeItems(page: string, slug: string, ids: Id[]): Promise<void>;
  saveLayout(page: string, slug: string, layout: Layout): Promise<void>;
  saveRequest(page: string, slug: string, request: Request, text: string): Promise<void>;
  /** Boards drawn in this style. */
  using(styleId: Id): Promise<string[]>;
  /** Refuses (404) when there is no such board. */
  mustExist(slug: string): Promise<void>;
  /** See Api.putExport. */
  putExport(slug: string, file: string, png: Buffer, from: string): Promise<{ changed: boolean; kept: boolean; moved: boolean; path: string }>;
  /** The PNG files in its export folder. */
  exported(slug: string): Promise<string[]>;
}

const isJson = (name: string) => name.endsWith('.json');
const gone = () => new Refusal(404, 'Không thấy board này nữa, có thể nó đã bị bỏ hoặc đổi chỗ. Hãy mở board khác.');

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function createBoards(disk: Disk, json: Json, exports: Exports): Boards {
  const namesIn = async (...parts: string[]) => (await disk.list(...parts)).filter((entry) => !entry.isFolder).map(({ name }) => name);

  /**
   * The board file of a folder comes first. It counts whatever it is called, for people rename and copy folders and take them
   * back from the trash. Of several, e.g. after a copy inside the folder, the one called like the folder counts.
   */
  async function filesOf(slug: string): Promise<string[]> {
    const own = slug + BOARD_EXT;
    const names = (await namesIn('boards', slug)).filter((name) => name.endsWith(BOARD_EXT));
    return names.sort((a, b) => Number(b === own) - Number(a === own) || compare(a, b));
  }

  async function placeOf(slug: string): Promise<string[]> {
    const [name] = await filesOf(slug);
    if (!name) throw gone();
    return ['boards', slug, name];
  }
  const mustExist = async (slug: string): Promise<void> => { await placeOf(slug); };
  /** Another board may have been made under this name meanwhile: there is nothing to join with that one. */
  async function mustBe(slug: string, id: Id): Promise<void> {
    const there = await read(slug).catch(() => null);
    if (there && there.id !== id) throw gone();
  }

  /** Git leaves a folder behind when a board is removed elsewhere, because of the files it does not know. */
  async function slugs(): Promise<string[]> {
    const folders = (await disk.list('boards')).filter((entry) => entry.isFolder).map(({ name }) => name);
    // What cannot be looked into stays in the list: opening the board says why.
    const found = await each(folders, (slug) => filesOf(slug).then((names) => names.length > 0, () => true));
    return folders.filter((_, i) => found[i]);
  }

  const read = async (slug: string): Promise<Board | null> => (await json.read(await placeOf(slug), BOARD))?.value ?? null;

  /** Every file of one kind. Those that cannot be read become sentences in `problems`, and their ids are `lost`. */
  async function readAll<T extends Item | Request>(slug: string, folder: string, kind: Kind<T>, versions: Versions, problems: string[]) {
    const lost: Id[] = [];
    const found = await each((await namesIn('boards', slug, folder)).filter(isJson).sort(), async (name) => {
      const parts = ['boards', slug, folder, name];
      try {
        const file = await json.read(parts, kind);
        if (file) versions.set(parts.join('/'), file.version);
        return file?.value ?? null;
      } catch (error) {
        problems.push(answerTo(error).sentence);
        lost.push(name.slice(0, -'.json'.length));
        return null;
      }
    });
    return { values: found.filter((value) => value !== null), lost };
  }

  /** The files that each board needs in `images/`, as of the last look at its items and of what was saved since. */
  const needed = new Map<string, Set<string>>();
  /** The same of its styles, see `along`. */
  const taken = new Map<string, Set<string>>();
  const need = (slug: string, files: string[], ofStyles: string[] = []) => {
    for (const file of files) needed.get(slug)?.add(file);
    for (const file of ofStyles) taken.get(slug)?.add(file);
  };

  async function lacking(slug: string): Promise<string[] | null> {
    const files = [...needed.get(slug) ?? []];
    if (!files.length) return [];
    try {
      const there = new Set((await disk.names('boards', slug, 'images')).map(oneName));
      return files.filter((file) => !there.has(oneName(file))).sort();
    } catch { return null; }
  }

  /** One look at the names, and only when some are not there two more. A folder that cannot be listed is no reason to call a picture missing, or to keep the board closed. */
  async function missingIn(slug: string, items: Item[], requests: Request[]): Promise<Missing[]> {
    const files = await lacking(slug);
    if (!files?.length) return [];
    const gone = new Set(files);
    const variants = new Map(items.flatMap((item) => item.variants.filter(({ file }) => gone.has(file)).map((variant) => [variant.file, variant] as const)));
    const makers = new Set([...variants.values()].map(({ requestId }) => requestId));
    const those = requests.filter(({ id }) => makers.has(id));
    const [small, trash] = await Promise.all([
      disk.names('boards', slug, 'thumbs').then((names) => new Set(names.map(oneName)), () => new Set<string>()),
      those.length ? disk.marks(['trash'], (name) => those.some((one) => shotOf([one], beforeTrash(name)))).catch(() => new Map()) : new Map(),
    ]);
    return files.map((file) => {
      const variant = variants.get(file);
      return { file, hasSmall: small.has(oneName(file)), original: variant ? originalOf(those, variant, trash) : null };
    });
  }

  const layoutFile = (slug: string) => ['boards', slug, LAYOUT_FILE];
  /** Without the file, or when it cannot be read (`lost`), nothing has a place: the page finds one for each picture. */
  async function readPlaces(slug: string, id: Id, versions: Versions, problems: string[]): Promise<{ layout: Layout; lost: Id[] }> {
    const none: Layout = { format: FORMAT, id, places: {} };
    try {
      const file = await json.read(layoutFile(slug), LAYOUT);
      if (file) versions.set(layoutFile(slug).join('/'), file.version);
      return { layout: file ? { ...file.value, id } : none, lost: [] };
    } catch (error) { problems.push(answerTo(error).sentence); return { layout: none, lost: [id] }; }
  }

  async function load(slug: string, versions: Versions): Promise<BoardFull> {
    const [name, ...spare] = await filesOf(slug);
    const file = name ? await json.read(['boards', slug, name], BOARD) : null;
    if (!file) throw gone();
    versions.set(['boards', slug, name].join('/'), file.version);
    const problems: string[] = [];
    if (spare.length) {
      problems.push(`Thư mục ${HOME}/boards/${slug} có ${spare.length + 1} file board. Đang dùng ${name}, không dùng ${spare.join(', ')}. `
        + 'Giữ lại một file, chuyển file kia ra chỗ khác.');
    }
    const items = await readAll(slug, 'items', ITEM, versions, problems);
    const requests = await readAll(slug, 'requests', REQUEST, versions, problems);
    const { layout, lost } = await readPlaces(slug, file.value.id, versions, problems);
    const { styleId } = file.value;
    if (styleId) await json.read(['styles', styleId, 'style.json'], STYLE).catch((error) => { problems.push(answerTo(error).sentence); });
    if (styleId) {
      await json.read(libraryPlace(styleId), LIBRARY).catch((error) => {
        const { sentence } = answerTo(error);
        // Of a file that is held nobody has said yet which one it is.
        problems.push(error instanceof Refusal ? sentence : `${LIBRARY.word} “${styleId}” chưa mở được (${[HOME, ...libraryPlace(styleId)].join('/')}). ${sentence}`);
      });
    }
    // The text for the agent is not in Git, so a request without one was made on another machine.
    const here = new Set(await namesIn('boards', slug, 'requests'));
    const elsewhere = requests.values.map(({ id }) => id).filter((id) => !here.has(`${id}.md`));
    needed.set(slug, new Set(filesIn(items.values, requests.values, elsewhere)));
    taken.set(slug, new Set(filesOfStyles(requests.values, elsewhere)));
    const [missing] = await Promise.all([
      missingIn(slug, items.values, requests.values),
      // A list that cannot be read is no reason to keep the board closed: the next export says what is wrong with it.
      exports.look(slug).catch(() => undefined),
    ]);
    return {
      slug, board: file.value, items: items.values.sort(byRank), requests: requests.values.sort(byNumber), layout, problems: problems.sort(),
      unreadable: [...items.lost, ...lost].sort(), elsewhere, missing,
    };
  }

  /** Does what can be done, then says why the rest could not. What the page can settle by itself comes first. */
  async function eachFile<T>(list: T[], act: (one: T) => Promise<void>): Promise<void> {
    const failures: unknown[] = [];
    await each(list, (one) => act(one).catch((error: unknown) => { failures.push(error); }));
    if (failures.length) throw failures.find((error) => error instanceof Outdated) ?? failures[0];
  }

  const itemFile = (slug: string, id: Id) => ['boards', slug, 'items', `${id}.json`];

  return {
    slugs, load, lacking, mustExist, along: () => new Set([...taken.values()].flatMap((files) => [...files])),
    async summaries() {
      const found = await each(await slugs(), async (slug): Promise<BoardSummary> => {
        const board = await read(slug).catch(() => null);
        const items = await namesIn('boards', slug, 'items').catch(() => []);
        return { slug, name: board?.name ?? slug, items: items.filter(isJson).length };
      });
      return found.sort((a, b) => a.name.localeCompare(b.name, 'vi') || compare(a.slug, b.slug));
    },
    async using(styleId) {
      const all = await slugs();
      const found = await each(all, (slug) => read(slug).catch(() => null));
      return all.filter((_, i) => found[i]?.styleId === styleId);
    },
    async create(page, name, styleId) {
      const slug = slugify(name, (await disk.list('boards')).map((entry) => entry.name));
      await json.put(page, ['boards', slug, slug + BOARD_EXT], newBoard(name, styleId));
      return slug;
    },
    async save(page, slug, board) {
      await mustBe(slug, board.id);
      await json.write(page, await placeOf(slug), BOARD, board);
    },
    async remove(slug) { await disk.trash(['boards', slug]); needed.delete(slug); taken.delete(slug); },
    async saveItems(page, slug, items) {
      await mustExist(slug);
      const once = new Map(items.map((item) => [item.id, item]));
      need(slug, filesIn(items, []));
      await eachFile([...once.values()], (item) => json.write(page, itemFile(slug, item.id), ITEM, item));
    },
    async removeItems(page, slug, ids) {
      await mustExist(slug);
      await eachFile(ids, (id) => json.trash(page, itemFile(slug, id), ITEM));
    },
    async saveLayout(page, slug, layout) {
      await mustExist(slug);
      await mustBe(slug, layout.id);
      await json.write(page, layoutFile(slug), LAYOUT, layout);
    },
    async saveRequest(page, slug, request, text) {
      await mustExist(slug);
      const file = ['boards', slug, 'requests', `${request.id}.json`];
      await json.check(page, file, REQUEST);
      need(slug, filesIn([], [request]), filesOfStyles([request]));
      // The text goes first: a request on the board always has something for the agent to read.
      await disk.write(['boards', slug, 'requests', `${request.id}.md`], text);
      await json.write(page, file, REQUEST, request);
      await disk.folder(['boards', slug, 'inbox']);
    },
    async putExport(slug, file, png, from) {
      await mustExist(slug);
      return exports.put(slug, file, png, from);
    },
    async exported(slug) {
      await mustExist(slug);
      return (await namesIn('exports', slug)).filter((name) => /\.png$/i.test(name)).sort();
    },
  };
}
