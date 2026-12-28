/**
 * Listens to what a person does on the page and what goes wrong there, and hands it to the server, which sends it on when the person has agreed, see
 * server/reports.ts. It stands around the store: no part of the store knows of it.
 */
import { aboutPicture, aboutRequest, arrived, boardChanged, decided, editedItem, vanished, type About, type Told } from '../../core/decisions.ts';
import { causeOf, lacking } from '../../core/missing.ts';
import { pictureOf } from '../../core/request.ts';
import type { AppState, Id, Painter, Report, Store, UpdateStep, Writer } from '../../shared/types.ts';
import { WHO } from '../panels/promptwords.ts';
import { NeverMind } from './api.ts';

/** ms: until what was done is handed over, until typing counts as over, and how long an error waits for the sentence the person gets for it. */
const TIMES = { soon: 2000, typed: 4000, sentence: 300 };
/** The intake tells of pictures that were refused. They are told one by one already, with the words they were asked for with. */
const OF_PICTURES = /Không ra ảnh cho/;
/** They were asked who shall draw, or what it may cost, and put the window away. */
const LEFT = 'Đóng cửa sổ hỏi ChatGPT';
const PAINTER: Partial<Record<Painter['state'], string>> = {
  missing: 'chưa có app ChatGPT', old: 'app ChatGPT không dùng được', out: 'chưa đăng nhập', signing: 'đang đăng nhập', offline: 'không có mạng', free: 'gói miễn phí',
  spent: 'hết lượt', capped: 'công ty hết hạn mức', ready: 'nối được',
};
/** What a step towards a new version of the app is called. The first and the last are only told when they fail. */
const UPDATES: Record<UpdateStep, string> = { look: 'Kiểm tra bản mới', get: 'Tải bản mới', install: 'Cài bản mới', page: 'Mở trang tải về' };

/** What is decided on the page alone, where no call of the store could tell of it. */
const alone = new Set<(what: string) => void>();
export const tellOf = (what: string): void => { for (const hear of alone) hear(what); };

interface Errors { onBug(heard: (error: unknown) => void): void }

export function listening<S extends Store>(store: S, report: (rows: Report[]) => Promise<void>, errors: Errors, now = () => new Date().toISOString(), times = TIMES): S {
  let waiting: Report[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** What the person did last, for whoever wonders how an error came about. */
  let doing = '';
  /** What is typed letter by letter is told once, when that is over. */
  const typing = new Map<string, () => Told[]>();
  let typed: ReturnType<typeof setTimeout> | undefined;
  let bug: { error: unknown; timer: ReturnType<typeof setTimeout> } | null = null;
  let last: { shown: string; at: number; row?: Told } = { shown: '', at: -Infinity };
  let seen: AppState = store.get();
  let painter = '';
  let isGreeted = false;

  const isOn = () => store.get().project?.reports?.isOn === true;
  const open = () => store.get().open;
  const about = (note?: string): About => ({ styles: store.get().project?.styles ?? [], now: now(), note });
  const did = (what: string, more: Partial<Told> = {}): Told => ({ kind: 'decision', what, board: open()?.board.name, ...more });

  function say(rows: Told[]): void {
    if (!rows.length || !isOn()) return;
    waiting.push(...rows.map((row) => Object.assign(row, { at: now() })));
    timer ??= setTimeout(send, times.soon);
  }
  function send(): void {
    clearTimeout(timer);
    timer = undefined;
    const list = waiting;
    waiting = [];
    // Without a server there is nobody to tell, and the person has other worries.
    if (list.length) report(list).catch(() => undefined);
  }

  /** Whatever was being typed is over. It comes before what the person does next. */
  function rest(): void {
    clearTimeout(typed);
    const those = [...typing.values()];
    typing.clear();
    for (const tell of those) say(tell());
  }
  function type(field: string, begin: () => () => Told[]): void {
    if (!isOn()) return;
    for (const key of typing.keys()) if (key !== field) { rest(); break; }
    if (!typing.has(field)) typing.set(field, begin());
    clearTimeout(typed);
    typed = setTimeout(rest, times.typed);
  }

  /** `shown`: the sentence the person got. The same one soon after is the same trouble: a call that failed, and the notice about it. */
  function wrong(what: string, shown: string | undefined, error?: unknown): void {
    const behind = causesOf(error, shown) || (bug && stackOf(bug.error)) || undefined;
    if (shown && shown === last.shown && performance.now() - last.at < 5 * times.sentence) {
      // Of the two only one may know what was behind it, and which of them comes first is chance.
      if (last.row && behind && !last.row.cause) Object.assign(last.row, { what, cause: behind });
      return;
    }
    if (bug) { clearTimeout(bug.timer); bug = null; }
    const row: Told = { kind: 'error', what, board: open()?.board.name, shown, cause: behind, doing };
    if (shown) last = { shown, at: performance.now(), row };
    say([row]);
  }
  errors.onBug((error) => {
    if (bug) { const { error: one } = bug; clearTimeout(bug.timer); bug = null; say([{ kind: 'error', what: 'Trang', board: open()?.board.name, cause: stackOf(one), doing }]); }
    // Mostly a sentence for the person follows, and both belong together.
    bug = { error, timer: setTimeout(() => wrong('Trang', undefined), times.sentence) };
  });

  /** A step that is over at once: whatever is another now, the person did. */
  const step = <A extends unknown[], T>(act: (...args: A) => T, note?: string) => (...args: A): T => {
    // Nobody waits for what nobody is told.
    if (!isOn()) return act(...args);
    rest();
    const before = open();
    const result = act(...args);
    const rows = decided(before, open(), about(note));
    if (rows.length) doing = rows.at(-1)!.what;
    say(rows);
    return result;
  };
  /** What takes a while. `tell`: what came of it. `before`: the state it began with. `left`: what to call it when the person thought better of it. */
  const work = <A extends unknown[], T>(what: string, act: (...args: A) => Promise<T>, tell?: (result: T, before: AppState, ...args: A) => Told[], left = LEFT) => async (...args: A): Promise<T> => {
    rest();
    doing = what;
    const before = store.get();
    try {
      const result = await act(...args);
      if (tell && isOn()) say(tell(result, before, ...args));
      return result;
    } catch (error) {
      if (error instanceof NeverMind) say([did(left, { more: left === LEFT ? painter || undefined : undefined })]);
      else wrong(what, error instanceof Error ? error.message : String(error), error);
      throw error;
    }
  };
  const picture = (what: string, id: Id, more?: string): Told[] => {
    const full = open();
    const found = full && pictureOf(full, id);
    return found ? [{ kind: 'decision', what, ...aboutPicture(full, found.item, found.variant, about(more)), after: undefined }] : [];
  };
  /** One that was taken back before it was written waits for nothing, and nobody asked for anything. */
  const request = (what: string, ids: Id[]): Told[] => {
    const full = open();
    return full ? full.requests.filter(({ id }) => ids.includes(id)).flatMap((one): Told[] => {
      const shots = one.shots.filter(({ state }) => state === 'waiting');
      return shots.length ? [{ kind: 'decision', what, ...aboutRequest(full, one, about(), shots) }] : [];
    }) : [];
  };
  const styleIn = (id: Id, { project }: AppState = store.get()) => project?.styles.find((style) => style.id === id);
  /** So many pictures of the person's own are on the board now that were not there before: a file that is no picture never gets there. */
  const brought = (before: AppState): number => {
    const known = new Set(before.open?.items.flatMap(({ variants }) => variants.map(({ id }) => id)));
    return open()?.items.flatMap(({ variants }) => variants.filter(({ id, requestId, parent }) => requestId === null && parent === null && !known.has(id))).length ?? 0;
  };
  const refs = (id: Id, state?: AppState): number => styleIn(id, state)?.refs.length ?? 0;
  const samples = (id: Id, { project }: AppState = store.get()): number => project?.libraries.find((one) => one.id === id)?.pictures.length ?? 0;
  /** So many pictures more, or fewer, are in the library of this style than before. */
  const library = (what: string, id: Id, count: number): Told[] => (count > 0 ? [did(what, { style: styleIn(id)?.name, count })] : []);
  const ADDED = 'Thêm vào kho ảnh mẫu';
  /** Which file it is nobody is told. */
  const based = (before: AppState): Told[] => {
    const now = store.get();
    const [is, was] = [now, before].map(({ project, open: board }) => project?.libraries.find((one) => one.id === board?.board.styleId)?.base[board?.board.id ?? '']);
    return is === was ? [] : [did(is ? 'Chọn khuôn chung' : 'Tắt khuôn chung', { style: styleIn(now.open?.board.styleId ?? '')?.name })];
  };
  /** Whoever writes, with the way they are asked where there are two. */
  const writerIn = ({ writers }: AppState, id: Writer['id']): string => {
    const way = id === 'chatgpt' ? null : writers?.find((one) => one.id === id)?.way;
    return `${WHO[id]}${way === 'here' ? ' trên máy' : way === 'key' ? ', khoá' : ''}`;
  };

  /** What is known of the files a notice is about, the way an error carries what was behind it. */
  const lackOf = (ids: Id[]): { cause: string } | undefined => {
    const full = open();
    const those = full ? lacking(full, ids).map(({ missing }) => missing) : [];
    return those.length ? { cause: causeOf(those) } : undefined;
  };

  store.subscribe((state) => {
    const before = seen;
    seen = state;
    // Another window that writes tells what it does itself.
    if (state.project?.writer) say([...vanished(before.open, state.open, about()), ...arrived(before.open, state.open, about())]);
    for (const { id, kind, text, isPrivate, restores } of state.notices) {
      if (kind === 'error' && !isPrivate && !before.notices.some((one) => one.id === id) && !OF_PICTURES.test(text)) wrong('Thông báo', text, restores && lackOf(restores));
    }
    const now = state.painter && PAINTER[state.painter.state];
    if (now && now !== painter) { painter = now; say([did('Nối với ChatGPT', { board: undefined, once: `ChatGPT ${now} ${new Date().toISOString().slice(0, 16)}`, more: now })]); }
    if (isOn() && !isGreeted) {
      isGreeted = true;
      const { boards, styles, usual } = state.project!;
      say([did('Mở app', { more: `${boards.length} board, ${styles.length} bộ phong cách`, artist: (state.view.artist ?? usual) === 'chatgpt' ? 'ChatGPT' : 'iVisual' })]);
    }
  });
  alone.add((what) => say([did(what)]));
  globalThis.window?.addEventListener('pagehide', () => { rest(); send(); });

  return {
    ...store,
    addItems: step(store.addItems), removeItems: step(store.removeItems), togglePick: step(store.togglePick), toggleReject: step(store.toggleReject),
    movePictures: step(store.movePictures), undo: step(store.undo, 'hoàn tác'), redo: step(store.redo, 'làm lại'), stopRequest: step(store.stopRequest),
    editItem(id, patch) {
      const find = () => open()?.items.find((item) => item.id === id);
      type(`item ${id}`, () => { const was = find(); return () => { const is = find(); return was && is ? editedItem(open()!, was, is) : []; }; });
      store.editItem(id, patch);
    },
    setBoard(patch) {
      type('board', () => { const was = open(); return () => (was && open()?.board.id === was.board.id ? boardChanged(was, open()!, about()) : []); });
      store.setBoard(patch);
    },
    editStyle(id, patch) {
      type(`style ${id}`, () => () => { const style = store.get().project?.styles.find((one) => one.id === id); return style ? [did('Sửa phong cách', { style: style.name, words: style.rules })] : []; });
      store.editStyle(id, patch);
    },
    setView(patch) {
      const { artist, writer, writesFirst } = store.get().view;
      store.setView(patch);
      if (patch.artist && patch.artist !== artist) say([did('Đổi người vẽ', { artist: patch.artist === 'chatgpt' ? 'ChatGPT' : 'iVisual' })]);
      if (patch.writer && patch.writer !== writer) say([did('Đổi người viết', { more: writerIn(store.get(), patch.writer) })]);
      if (patch.writesFirst !== undefined && patch.writesFirst !== writesFirst) say([did(`${patch.writesFirst ? 'Bật' : 'Tắt'} viết xong vẽ luôn`)]);
    },
    write: work('Nhờ AI viết mô tả', store.write, ({ lent }, before, by, wish) =>
      [did('Nhờ AI viết mô tả', { count: wish.kind === 'notes' ? wish.items.length : undefined, more: `${writerIn(before, by)}${lent ? `, kèm ${lent} skill hoặc ghi nhớ` : ''}` })], 'Dừng AI đang viết'),
    // The window tells why it did not work, and only there.
    stepTo: (id, step) => work(`Nối với ${WHO[id]}`, store.stepTo)(id, step),

    makeRequest: work('Nhờ vẽ', store.makeRequest, ({ request: id }) => request('Nhờ vẽ', [id])),
    resumeRequests: work('Nhờ vẽ lại ảnh chưa ra', store.resumeRequests, (_line, _before, ids) => request('Nhờ vẽ lại ảnh chưa ra', ids)),
    restorePictures: work('Khôi phục ảnh', store.restorePictures, (count) => (count ? [did('Khôi phục ảnh', { count })] : [])),
    paint: work('Giao cho ChatGPT', store.paint), signIn: work('Đăng nhập ChatGPT', store.signIn, () => [did('Đăng nhập ChatGPT', { board: undefined })]),
    getApp: work('Tải app ChatGPT', store.getApp, () => [did('Tải app ChatGPT', { board: undefined })]),

    cropPicture: work('Cắt khung', store.cropPicture, (id) => picture('Cắt khung', id)),
    addTouchedUp: work('Sửa bằng tay', store.addTouchedUp, (id, _before, _from, _picture, instead) => picture('Sửa bằng tay', id, instead ? 'thay ảnh đang chốt' : undefined)),
    savePngs: work('Lưu PNG', store.savePngs, ({ files }) => [did('Lưu PNG', { count: files.length })]), saveFile: work('Lưu PNG', store.saveFile, () => [did('Lưu PNG', { count: 1 })]),
    dropPictures: work('Thêm ảnh có sẵn', store.dropPictures, (_done, before, item) => {
      const count = brought(before);
      return count ? [did('Thêm ảnh có sẵn', { count, more: item ? 'vào một món' : 'mỗi ảnh một món' })] : [];
    }),

    createStyle: work('Tạo phong cách', store.createStyle, (_done, _before, name) => [did('Tạo phong cách', { style: name })]),
    addRefs: work('Thêm ảnh mẫu', store.addRefs, (_done, before, id) => { const count = refs(id) - refs(id, before); return [...(count > 0 ? [did('Thêm ảnh mẫu', { style: styleIn(id)?.name, count })] : []), ...library(ADDED, id, samples(id) - samples(id, before))]; }),
    removeRef: work('Bỏ ảnh mẫu', store.removeRef, (_done, before, id) => (refs(id) < refs(id, before) ? [did('Bỏ ảnh mẫu', { style: styleIn(id)?.name, count: 1 })] : [])),
    addSamples: work(ADDED, store.addSamples, (_done, before, id) => library(ADDED, id, samples(id) - samples(id, before))),
    removeSamples(id, files) { const before = store.get(); rest(); store.removeSamples(id, files); say(library('Bỏ khỏi kho ảnh mẫu', id, samples(id, before) - samples(id))); },
    useBase(file) { const before = store.get(); rest(); store.useBase(file); say(based(before)); },
    bringBase: work('Chọn khuôn chung', store.bringBase, (_done, before) => based(before)),
    lookAtLibrary: work('Nhờ AI xem kho ảnh mẫu', store.lookAtLibrary, (_done, before, id, by, files) =>
      [did('Nhờ AI xem kho ảnh mẫu', { style: styleIn(id)?.name, count: files.length, more: writerIn(before, by) })], 'Dừng AI đang xem kho ảnh mẫu'),
    takeRules(id, rules) {
      const was = styleIn(id)?.rules;
      rest();
      store.takeRules(id, rules);
      const style = styleIn(id);
      if (style && style.rules !== was) say([did('Dùng quy tắc AI đề xuất', { style: style.name, words: style.rules })]);
    },

    createBoard: work('Tạo board', store.createBoard, (_done, _before, name) => [did('Tạo board', { board: name })]),
    deleteBoard: work('Xoá board', store.deleteBoard, (_done, { project }, slug) => [did('Xoá board', { board: project?.boards.find((one) => one.slug === slug)?.name ?? slug })]),
    openBoard: work('Mở board', store.openBoard),
    runExport: work('Xuất ảnh', store.runExport, ({ written, same, kept }) => [did('Xuất ảnh', { count: written + same + kept.length, more: `mới ${written}, như cũ ${same}, giữ bản sửa tay ${kept.length}` })]),
    dropOldExports: work('Xoá file xuất cũ', store.dropOldExports, (_done, _before, files) => [did('Xoá file xuất cũ', { count: files.length })]),
    stepUpdate: (step) => work(UPDATES[step], store.stepUpdate, (_done, { update }) => (step === 'get' || step === 'install' ? [did(UPDATES[step], { board: undefined, more: update?.next?.version })] : []))(step),
  };
}

const stackOf = (error: unknown): string => (error instanceof Error ? error.stack ?? `${error.name}: ${error.message}` : String(error));
/** What was behind an error, and what behind that. A sentence that stands there already says nothing new. */
function causesOf(error: unknown, shown = ''): string {
  const behind: string[] = [];
  for (let one = (error as { cause?: unknown } | null | undefined)?.cause; one && behind.length < 3; one = (one as { cause?: unknown }).cause) {
    if (one !== shown) behind.push(stackOf(one));
  }
  return behind.join('\n← ');
}

/** Everything that no part of the page has caught, or that it only wrote into the console. */
export const pageErrors: Errors = {
  onBug(heard) {
    addEventListener('error', ({ error, message }) => heard(error ?? message));
    addEventListener('unhandledrejection', ({ reason }) => heard(reason));
    const plain = console.error;
    console.error = (...words: unknown[]) => { plain(...words); for (const one of words) if (one instanceof Error) heard(one); };
  },
};
