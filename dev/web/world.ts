/** A project in memory with its server, for the tests of the store and for looking at the screens alone. It checks what a page sends the way the real one does. */
import { newBoard } from '../../src/core/board.ts';
import { readBoard, readItem, readLayout, readLibrary, readRequest, readStyle } from '../../src/core/files.ts';
import { withPlaces } from '../../src/core/places.ts';
import { between, byRank } from '../../src/core/rank.ts';
import { byNumber } from '../../src/core/request.ts';
import { FORMAT } from '../../src/shared/types.ts';
import type { Artist, Board, BoardFull, Id, InboxFile, Item, Keyed, Layout, Library, Local, LocalStep, Look, Lore, Missing, Painter, Report, Reports, Request, ServerEvent, Shot, StyleSet, Terms, Update, UpdateStep, Variant, Wish, Writer, Written } from '../../src/shared/types.ts';
import { ApiError, NeverMind, type Connection } from '../../src/web/app/api.ts';

export const NOW = '2026-12-23T09:00:00.000Z';

export const item = (id: Id, patch: Partial<Item> = {}): Item =>
  ({ format: FORMAT, id, rank: '', code: id, name: `Món ${id}`, note: '', wanted: 1, size: null, start: 1, variants: [], ...patch });
export const variant = (id: Id, patch: Partial<Variant> = {}): Variant => ({
  id, file: `${id}.png`, width: 400, height: 200, state: 'new', slot: null, requestId: null, model: null, parent: null, check: false, createdAt: NOW, ...patch,
});
export const shot = (file: string, items: Id[], patch: Partial<Shot> = {}): Shot => ({
  file: `${file}.png`, items, columns: items.length, rows: 1, width: 1024, height: 1024, prompt: 'p', from: null, also: [], named: [], wish: '', fill: {}, area: null, extra: false, state: 'waiting', reason: null, ...patch,
});
export const request = (id: Id, shots: Shot[], patch: Partial<Request> = {}): Request => ({ format: FORMAT, id, mode: 'sheet', styleId: null, createdAt: NOW, shots, ...patch });
export const painter = (patch: Partial<Painter> = {}): Painter =>
  ({ state: 'ready', account: 'lan@example.test', plan: 'plus', company: null, who: 'lan@example.test plus -', pays: 'plan', used: 21, back: null, drawing: [], waits: null, ...patch });
export const lore = (id: Id, patch: Partial<Lore & { text: string }> = {}): Lore & { text?: string } =>
  ({ id, from: 'claude', kind: 'skill', name: id, about: `Cách dùng ${id}`, of: null, isHere: false, place: `~/.claude/skills/${id}/SKILL.md`, size: 1200, isCut: false, isOn: false, ...patch });
export const local = (patch: Partial<Local> = {}): Local => ({ state: 'missing', done: null, back: null, asked: null, ...patch });
export const style = (id: Id, patch: Partial<StyleSet> = {}): StyleSet => ({ format: FORMAT, id, name: id, rules: 'soft', refs: [], ...patch });

interface Folder {
  board: Board;
  items: Map<Id, Item>;
  requests: Map<Id, { request: Request; text: string }>;
  layout: Layout;
  /** `images/x.png` and `thumbs/x.png` */
  pictures: Map<string, Blob>;
  inbox: Map<string, { data: Blob; modified: number; broken?: true }>;
  elsewhere: Id[];
  /** What the server says of its files. It is not worked out from `pictures`: most tests have none. */
  missing: Missing[];
}
/** `places`: only these are known; without it every picture has a place already. */
interface Start { slug: string; name?: string; items?: Item[]; requests?: Request[]; board?: Partial<Board>; elsewhere?: Id[]; places?: Layout['places'] }

export interface World {
  boards: Map<string, Folder>;
  styles: Map<Id, StyleSet>;
  refs: Map<string, Blob>;
  libraries: Map<Id, Library>;
  /** By style: pictures of it that are not there. */
  lost: Record<Id, string[]>;
  /** What lies in `trash/`, by name. */
  trash: Map<string, Blob>;
  /** What an AI sees on the next sheet of a library. */
  look: (files: string[], wantsRules: boolean) => Look;
  /** What the program around the server knows of a newer version. Null: it does not bring itself up to date. */
  update: Update | null;
  /** Every step it was told to take. */
  steps: UpdateStep[];
  exports: Map<string, string>;
  /** Single files that were saved, by their path. */
  singles: Map<string, string>;
  /** What the board wrote last under each of these names, and what it showed. */
  origins: Map<string, { text: string; from: string }>;
  /** Files with a conflict in them: `boards/a`, `boards/a/layout`, `boards/a/items/i1`, `boards/a/requests/R001` or `styles/mem`. */
  torn: Set<string>;
  writer: boolean;
  /** ChatGPT on this machine. Null: this server does not ask it. */
  painter: Painter | null;
  usual: Artist;
  /** The AIs that may write, with the ends of their keys. Null: this server has none of it. `lore`: what of this machine can be lent to them, each with its text. */
  writers: Writer[] | null;
  lore: (Lore & { text?: string })[];
  /** Gemini and Claude on this machine, and what a step makes of them. */
  locals: Record<Keyed, Local>;
  step: (id: Keyed, step: LocalStep, now: Local) => Local;
  /** Every wish that came here, and what is made of the next one. */
  wishes: { by: Writer['id']; wish: Wish; terms: Terms | null }[];
  write: (wish: Wish, full: BoardFull) => Written;
  /** Null: nobody would get any. `told`: every row that came here. */
  reports: Reports | null;
  told: Report[];
  /** Whether a new line is greeted at once. */
  greets: boolean;
  /** Every call that reached the server, in order. */
  log: string[];
  /** Sees each call before it is answered: throw to refuse it, return a promise to keep it waiting. */
  before: (call: string) => unknown;
  /** The same when the work is done and only the answer is missing. */
  after: (call: string) => unknown;
  emit(event: ServerEvent): void;
  /** Tells each page what the others changed since the last time. */
  tell(): void;
  /** No page has had a line to the server for a while. */
  lose(): void;
  /** Puts a file in an inbox without a word to any page. */
  drop(slug: string, file: string, content: string, broken?: true): InboxFile;
  /** One page's way to this project. */
  api(): Connection;
}

export function world(boards: Start[] = [], styles: StyleSet[] = []): World {
  /** A picture keeps its address, as it does on the real server. */
  const addresses = new WeakMap<Blob, string>();
  /** The open lines of the pages, and the boards that others changed. */
  const lines = new Map<(event: ServerEvent) => void, { page: object; news: Set<string>; lost?: () => void }>();
  let clock = 1000;
  const folder = ({ slug, name = slug, items = [], requests = [], board: own = {}, elsewhere = [], places }: Start): [string, Folder] => {
    const board: Board = { ...newBoard(name, null), id: `id-${slug}`, variants: 3, ...own };
    let last: string | null = null;
    const rows = items.map((one) => { last = one.rank || between(last, null); return { ...one, rank: last }; });
    const full: BoardFull = { slug, board, items: rows, requests, layout: { format: FORMAT, id: board.id, places: places ?? {} }, problems: [], unreadable: [], elsewhere, missing: [] };
    return [slug, {
      board, items: new Map(rows.map((one) => [one.id, one])), requests: new Map(requests.map((one) => [one.id, { request: one, text: '' }])),
      layout: places ? full.layout : withPlaces(full).layout, pictures: new Map(), inbox: new Map(), elsewhere, missing: [],
    }];
  };

  const at = (slug: string) => { const found = it.boards.get(slug); if (!found) throw new ApiError(404, 'Không thấy board này nữa.'); return found; };
  const conflict = (what: string) => `${what} đang có xung đột Git.`;
  const writing = () => { if (it.writers) return it.writers; throw new ApiError(404, 'Ở đây chưa nhờ AI viết mô tả được.'); };

  const call = async <T>(name: string, write: boolean, run: () => T): Promise<T> => {
    it.log.push(name);
    await it.before(name);
    if (write && !it.writer) throw new ApiError(423, 'Một cửa sổ khác đang sửa project này.');
    const result = run();
    await it.after(name);
    return result;
  };

  /** What a page sends is checked and copied, as the server does it. */
  function api(): Connection {
    const page = {};
    /** Each file as this page read or wrote it last. */
    const seen = new Map<string, unknown>();

    /** The page reads all there is below a place. From then on it knows these files and no other. */
    function reading(place: string): (path: string, file: unknown) => boolean {
      for (const path of seen.keys()) if (`${path}/`.startsWith(`${place}/`)) seen.delete(path);
      return (path, file) => { const can = !it.torn.has(path); if (can) seen.set(path, file); return can; };
    }

    function full(slug: string): BoardFull {
      const place = `boards/${slug}`;
      const { board, items, requests, layout, elsewhere, missing } = at(slug);
      const reads = reading(place);
      if (!reads(place, board)) throw new ApiError(409, conflict(`Board “${board.name}”`));
      const problems: string[] = [];
      const readable = <T>(kind: string, files: Map<Id, T>): T[] => [...files].flatMap(([id, file]) => {
        const path = `${place}/${kind}/${id}`;
        if (reads(path, file)) return [file];
        problems.push(conflict(`File ${path}`));
        return [];
      });
      const whole = readable('requests', requests).map(({ request: one }) => one).sort(byNumber);
      const isRead = reads(`${place}/layout`, layout);
      if (!isRead) problems.push(conflict(`File ${place}/layout`));
      return structuredClone({
        slug, board, items: readable('items', items).sort(byRank), requests: whole, problems, elsewhere, missing,
        layout: isRead ? layout : { format: FORMAT, id: board.id, places: {} },
        unreadable: [...[...items.keys()].filter((id) => it.torn.has(`${place}/items/${id}`)), ...(isRead ? [] : [board.id])],
      });
    }

    /** Nothing is written over a file this page does not know as it is. */
    function check(path: string, now: unknown): void {
      if (it.torn.has(path)) throw new ApiError(409, conflict(`File ${path}`));
      if (seen.get(path) !== now) throw new ApiError(412, 'File này vừa được sửa ở chỗ khác.');
    }
    function put<T>(path: string, files: Map<Id, T>, id: Id, value: T): void {
      check(path, files.get(id));
      files.set(id, value);
      seen.set(path, value);
    }
    /** Every one that fits is done, then the call fails: first of all with what the page can settle by itself. */
    function each<T>(list: T[], run: (one: T) => void): void {
      const failures: ApiError[] = [];
      for (const one of list) try { run(one); } catch (error) { failures.push(error as ApiError); }
      if (failures.length) throw failures.find(({ status }) => status === 412) ?? failures[0]!;
    }
    const news = (slugs: string[]) => { for (const line of lines.values()) if (line.page !== page) for (const slug of slugs) line.news.add(slug); };
    const change = <T>(name: string, slug: string, run: () => T) => call(name, true, () => { try { return run(); } finally { news([slug]); } });

    return {
      project: () => call('project', false, () => {
        const reads = reading('styles');
        const usable = [...it.styles.values()].filter((one) => reads(`styles/${one.id}`, one));
        const libraries = [...it.libraries.values()].filter((one) => reads(`styles/${one.id}/library`, one));
        return {
          root: '/du-an/game', name: 'game', writer: it.writer, readKey: 'k', opens: true, paints: it.painter !== null, writes: it.writers !== null, usual: it.usual, reports: structuredClone(it.reports), styles: structuredClone(usable), libraries: structuredClone(libraries), unread: [...it.libraries.keys()].filter((id) => it.torn.has(`styles/${id}/library`)), lost: structuredClone(it.lost),
          boards: [...it.boards].map(([slug, { board, items }]) => ({ slug, name: board.name, items: items.size })),
        };
      }),
      createBoard: (name, styleId) => call(`createBoard ${name} ${styleId}`, true, () => {
        const [slug, made] = folder({ slug: name.toLowerCase().replace(/\W+/g, '-'), name, board: { styleId } });
        it.boards.set(slug, made);
        news([slug]);
        return full(slug);
      }),
      loadBoard: (slug) => call(`loadBoard ${slug}`, false, () => full(slug)),
      saveBoard: (slug, board) => change(`saveBoard ${slug}`, slug, () => {
        const folder = at(slug);
        if (folder.board.id !== board.id) throw new ApiError(404, 'Không thấy board này nữa.');
        check(`boards/${slug}`, folder.board);
        folder.board = readBoard(structuredClone(board));
        seen.set(`boards/${slug}`, folder.board);
      }),
      deleteBoard: (slug) => change(`deleteBoard ${slug}`, slug, () => { at(slug); it.boards.delete(slug); }),
      saveItems: (slug, items) => change(`saveItems ${items.map(({ id }) => id).join()}`, slug, () => {
        each(items, (one) => put(`boards/${slug}/items/${one.id}`, at(slug).items, one.id, readItem(structuredClone(one))));
      }),
      deleteItems: (slug, ids) => change(`deleteItems ${ids.join()}`, slug, () => each(ids, (id) => {
        const { items } = at(slug);
        if (items.has(id)) check(`boards/${slug}/items/${id}`, items.get(id));
        items.delete(id);
        seen.delete(`boards/${slug}/items/${id}`);
      })),
      saveRequest: (slug, value, text) => change(`saveRequest ${value.id}`, slug, () => {
        put(`boards/${slug}/requests/${value.id}`, at(slug).requests, value.id, { request: readRequest(structuredClone(value)), text });
      }),
      saveLayout: (slug, value) => change(`saveLayout ${slug}`, slug, () => {
        const folder = at(slug);
        if (folder.board.id !== value.id) throw new ApiError(404, 'Không thấy board này nữa.');
        check(`boards/${slug}/layout`, folder.layout);
        folder.layout = readLayout(structuredClone(value));
        seen.set(`boards/${slug}/layout`, folder.layout);
      }),
      inbox: (slug) => call('inbox', false, () => [...at(slug).inbox].map(([file, { data, ...rest }]) => ({ file, size: data.size, ...rest }))),
      readInbox: (slug, file) => call(`readInbox ${file}`, false, () => {
        const found = at(slug).inbox.get(file);
        if (!found) throw new ApiError(404, 'Không thấy file này nữa.');
        return found.data;
      }),
      clearInbox: (slug, file) => call(`clearInbox ${file}`, true, () => { at(slug).inbox.delete(file); }),
      putPicture: (slug, where, file, png) => call(`putPicture ${where} ${file}`, true, () => { const folder = at(slug); folder.pictures.set(`${where}/${file}`, png); if (where === 'images') folder.missing = folder.missing.filter((one) => one.file !== file); }),
      putExport: async (slug, file, png, from) => {
        const text = await png.text();
        const path = `asset-board/exports/${slug}/${file}`;
        return call(`putExport ${file}`, true, () => {
          const [now, last] = [it.exports.get(path), it.origins.get(path)];
          // Somebody changed it by hand: it stays, unless another picture takes its name.
          const kept = now !== undefined && now !== text && now !== last?.text && from === last?.from;
          if (!kept) { it.exports.set(path, text); it.origins.set(path, { text, from }); }
          return { changed: !kept && now !== text, kept, moved: !kept && now !== undefined && now !== text && now !== last?.text, path };
        });
      },
      exported: (slug) => call(`exported ${slug}`, false, () => [...it.exports.keys()].flatMap((path) => path.split(`/exports/${slug}/`)[1] ?? [])),
      dropExport: (slug, file) => call(`dropExport ${slug} ${file}`, true, () => { for (const list of [it.exports, it.origins]) list.delete(`asset-board/exports/${slug}/${file}`); }),
      savePng: async (slug, file, png) => {
        const text = await png.text();
        return call(`savePng ${file}`, true, () => {
          for (let n = 1; ; n++) {
            const name = n > 1 ? file.replace('.png', ` (${n}).png`) : file;
            const path = `asset-board/png/${slug}/${name}`;
            if ((it.singles.get(path) ?? text) !== text) continue;
            it.singles.set(path, text);
            return { file: name, path };
          }
        });
      },
      saveStyle: (value) => call(`saveStyle ${value.id}`, true, () => {
        put(`styles/${value.id}`, it.styles, value.id, readStyle(structuredClone(value)));
        news([...it.boards].filter(([, { board }]) => board.styleId === value.id).map(([slug]) => slug));
      }),
      saveLibrary: (value) => call(`saveLibrary ${value.id}`, true, () => {
        put(`styles/${value.id}/library`, it.libraries, value.id, readLibrary(structuredClone(value)));
        news([...it.boards].filter(([, { board }]) => board.styleId === value.id).map(([slug]) => slug));
      }),
      lookAtLibrary: (_styleId, by, files, _sheet, wantsRules, _terms, signal) =>
        Promise.race([new Promise<never>((_, fail) => { signal.addEventListener('abort', () => fail(new NeverMind())); }), call(`look ${by} ${files.length}`, false, () => { writing(); return it.look(files, wantsRules); })]),
      stepUpdate: (step) => call(`update ${step}`, false, () => { it.steps.push(step); }),
      putRef: (styleId, file, png) => call(`putRef ${styleId}`, true, () => { it.refs.set(`${styleId}/${file}`, png); }),
      openFolder: (path) => call(`openFolder ${path}`, false, () => undefined),
      report: (rows) => call('report', false, () => { it.told.push(...structuredClone(rows)); }),
      agree: (isOn) => call(`agree ${isOn}`, false, () => { if (it.reports) it.reports.isOn = isOn; }),
      painter: () => call('painter', false, () => structuredClone(it.painter!)),
      signIn: () => call('signIn', false, () => structuredClone(it.painter = { ...it.painter!, state: 'signing' })),
      getApp: () => call('getApp', false, () => undefined),
      draw: (slug, ids, { pays }) => call(`draw ${slug} ${ids.join()} ${pays}`, true, () => {
        const shots = ids.flatMap((id) => at(slug).requests.get(id)?.request.shots ?? []).filter(({ state }) => state === 'waiting');
        it.painter = { ...it.painter!, drawing: [...new Set([...it.painter!.drawing, ...shots.map(({ file }) => file)])] };
        return structuredClone(it.painter);
      }),
      write: async (slug, by, wish, terms, signal) => {
        const never = new Promise<never>((_, fail) => { signal.addEventListener('abort', () => fail(new NeverMind())); });
        const writer = it.writers?.find(({ id }) => id === by);
        /** How far the question is in the Claude app. */
        const lies = (asked: Local['asked']) => { if (by === 'claude' && writer?.way === 'here') it.locals.claude = { ...it.locals.claude, asked }; };
        lies('sent');
        return Promise.race([never, call(`write ${by} ${wish.kind}`, false, () => {
          writing();
          if (by !== 'chatgpt' && !writer?.way) throw new ApiError(424, 'Chưa nối với AI này.');
          if (by === 'chatgpt' && terms?.who !== it.painter?.who) throw new ApiError(409, 'ChatGPT trên máy này vừa đổi sang tài khoản khác.');
          it.wishes.push(structuredClone({ by, wish, terms }));
          return it.write(wish, full(slug));
        })]).finally(() => lies(null));
      },
      writers: () => call('writers', false, () => structuredClone(writing())),
      keepKey: (id, key) => call(`keepKey ${id}`, false, () => {
        writing();
        if (key !== null && !/^[\w.-]{20,300}$/.test(key.trim())) throw new ApiError(400, 'Đây không giống một khoá. Chép lại khoá rồi dán vào, không kèm chữ nào khác.');
        it.writers = it.writers!.map((one) => (one.id === id ? { ...one, key: key?.trim().slice(-4) ?? null, way: key ? 'key' : one.way === 'key' ? null : one.way } : one));
        return structuredClone(it.writers);
      }),
      openKeyPage: (id) => call(`openKeyPage ${id}`, false, () => { writing(); }),
      useWay: (id, way) => call(`useWay ${id} ${way}`, false, () => { it.writers = writing().map((one) => (one.id === id ? { ...one, way: way === 'here' || one.key ? way : null } : one)); return structuredClone(it.writers); }),
      local: (id) => call(`local ${id}`, false, () => structuredClone(it.locals[id])),
      stepTo: (id, step) => call(`stepTo ${id} ${step}`, false, () => { it.locals[id] = it.step(id, step, it.locals[id]); return structuredClone(it.locals[id]); }),
      lore: () => call('lore', false, () => { writing(); return it.lore.map(({ text: _, ...one }) => structuredClone(one)); }),
      readLore: (id) => call(`readLore ${id}`, false, () => { const one = it.lore.find((each) => each.id === id); if (!one) throw new ApiError(404, 'Không thấy file này nữa. Có thể nó vừa bị xoá hoặc đổi tên.'); return one.text ?? one.about; }),
      lend: (ids) => call(`lend ${ids.join()}`, false, () => { it.lore = it.lore.map((one) => ({ ...one, isOn: ids.includes(one.id) })); }),
      bringLore: async (name, data) => {
        const text = await data.text();
        await call(`bringLore ${name}`, false, () => {
          if (!/\.(md|txt|zip|skill)$/i.test(name)) throw new ApiError(415, 'Chỉ nhận file chữ (.md, .txt) hoặc skill nén (.zip, .skill).');
          it.lore.push({ ...lore(`own${it.lore.length}`), from: 'own', kind: /\.(zip|skill)$/i.test(name) ? 'skill' : 'notes', name: name.replace(/\.\w+$/, ''), about: text.slice(0, 80), place: `~/Asset Board/lore/${name}`, size: text.length, isOn: true, text });
        });
      },
      dropLore: (id) => call(`dropLore ${id}`, false, () => { it.lore = it.lore.filter((one) => one.id !== id || one.from !== 'own'); }),
      pictureUrl(slug, where, file) {
        const data = it.boards.get(slug)?.pictures.get(`${where}/${file}`);
        if (!data) return 'blob:nodedata:gone';
        if (!addresses.has(data)) addresses.set(data, URL.createObjectURL(data));
        return addresses.get(data)!;
      },
      refUrl: (styleId, file) => `/${styleId}/${file}`,
      trashUrl(file) {
        const data = it.trash.get(file);
        if (!data) return 'blob:nodedata:gone';
        if (!addresses.has(data)) addresses.set(data, URL.createObjectURL(data));
        return addresses.get(data)!;
      },
      events(listen, lost) {
        lines.set(listen, { page, news: new Set(), lost });
        void Promise.resolve().then(() => { if (it.greets && lines.has(listen)) listen({ type: 'hello', writer: it.writer, painter: structuredClone(it.painter) ?? undefined, update: structuredClone(it.update) ?? undefined }); });
        return () => { lines.delete(listen); };
      },
    };
  }

  const it: World = {
    boards: new Map(boards.map(folder)), styles: new Map(styles.map((one) => [one.id, one])), refs: new Map(), libraries: new Map(), lost: {}, trash: new Map(), update: null, steps: [], exports: new Map(), singles: new Map(), origins: new Map(), torn: new Set(),
    writer: true, painter: null, usual: 'chatgpt', reports: null, told: [], writers: null, lore: [], wishes: [],
    locals: { gemini: local(), claude: local() }, step: (_, step) => local({ state: step === 'get' ? 'getting' : step === 'signIn' ? 'signing' : 'ready' }),
    write: (wish, full) => (wish.kind === 'words' ? { kind: 'words', text: `${wish.words.trim()}, tròn và bóng`, lent: it.lore.filter(({ isOn }) => isOn).length }
      : { kind: 'notes', lent: 0, notes: full.items.filter(({ id }) => wish.items.includes(id)).map(({ id, name, note }) => ({ id, note: `${note || name.toLowerCase()}, tròn và bóng` })) }), greets: true, log: [], before: () => undefined, after: () => undefined, api,
    look: (files, wantsRules) => ({ words: files.map((file) => ({ file, words: 'tròn, vàng' })), proposal: wantsRules ? { rules: 'Soft shapes, thin brown outline.', meaning: 'Hình tròn mềm, viền nâu mảnh.' } : null }),
    emit(event) { for (const listen of [...lines.keys()]) listen(event); },
    tell() { for (const [listen, { news }] of [...lines]) for (const slug of news) { news.delete(slug); listen({ type: 'changed', slug }); } },
    lose() { for (const { lost } of [...lines.values()]) lost?.(); },
    drop(slug, file, content, broken) {
      const data = new Blob([content]);
      const about = { modified: ++clock, ...(broken && { broken }) };
      at(slug).inbox.set(file, { data, ...about });
      // Whoever drew it is done with it.
      if (it.painter) it.painter = { ...it.painter, drawing: it.painter.drawing.filter((one) => one !== file.replace('.error.txt', '.png')) };
      return { file, size: data.size, ...about };
    },
  };
  return it;
}
