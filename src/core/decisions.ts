/**
 * What a person decided, told from a board before and after a step: what they settled on or turned down, what they asked for, and in which words. For whoever
 * makes this app, see server/reports.ts. Nothing in here changes a board.
 */
import type { Arrangement, BoardFull, Id, Item, Report, Request, Shot, StyleSet, Variant } from '../shared/types.ts';
import { askedWith, pictureId, shotBehind } from './request.ts';
import { isSample } from './library.ts';
import { causeOf, lackingFor, missingOf } from './missing.ts';
import { likeOf } from './status.ts';
import { listed } from './text.ts';
import { labelsOf, spoken } from './words.ts';

/** All of a report but when it was. */
export type Told = Omit<Report, 'at'>;

export interface About {
  styles: StyleSet[];
  now: string;
  /** Behind every row, e.g. that it was an undo. */
  note?: string;
}

const NAMES = { code: 'mã', name: 'tên', note: 'mô tả', wanted: 'số ảnh cần', size: 'cỡ xuất', start: 'số bắt đầu' } as const;
const artistOf = (request: Pick<Request, 'by'> | undefined): string => (request?.by === 'chatgpt' ? 'ChatGPT' : 'iVisual');
const seconds = (from: string, to: string): number => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 1000));
const joined = (...parts: (string | false | undefined | null)[]): string | undefined => parts.filter(Boolean).join(', ') || undefined;
const named = (items: Item[]): string => listed(items.map(({ name, code }) => name.trim() || code.trim() || 'chưa đặt tên'), 'món khác', 10);
const styleName = (styles: StyleSet[], id: Id | null): string | undefined => styles.find((style) => style.id === id)?.name;
/** Words as a person reads them. To name every picture of a large board takes a while, and hardly any words name one. */
const readable = (full: BoardFull, text: string): string => (text.includes('@[') ? spoken(text, labelsOf(full)) : text);

/** An item, and one of its pictures: how it came to be, and how long somebody took to decide about it. */
export function aboutPicture(full: BoardFull, item: Item, variant: Variant, { styles, now, note }: About): Omit<Told, 'kind' | 'what'> {
  const request = full.requests.find(({ id }) => id === variant.requestId);
  const shot = shotBehind(full, variant);
  const byHand = variant.requestId === null;
  return {
    board: full.board.name, item: item.name, code: item.code, style: styleName(styles, request ? request.styleId : full.board.styleId),
    ...(!byHand && { artist: artistOf(request) }), words: shot ? readable(full, askedWith(item, shot)) : undefined, count: 1, after: seconds(variant.createdAt, now),
    more: joined(
      `ảnh ${item.variants.indexOf(variant) + 1} trong ${item.variants.length}`, byHand && (variant.parent ? 'sửa bằng tay' : 'ảnh có sẵn'),
      shot?.area && 'vẽ lại một vùng', shot?.from && !shot.area && 'vẽ lại từ ảnh khác', variant.check && 'board ngờ cắt sai', missingOf(full, variant.file) && 'thiếu file ảnh', note,
    ),
  };
}

/** A request: what kind, for how many pictures, and in which words. `shots`: those it is about. */
export function aboutRequest(full: BoardFull, request: Request, { styles, note }: About, shots: Shot[] = request.shots): Omit<Told, 'kind' | 'what'> {
  const [first] = shots;
  const ids = new Set(shots.flatMap(({ items }) => items));
  const items = full.items.filter(({ id }) => ids.has(id));
  const words = first?.wish || full.board.template;
  const kind = first?.area ? 'vẽ lại một vùng' : first?.from ? 'vẽ lại từ ảnh' : first && likeOf(first).length ? 'món mới theo ảnh mẫu' : first?.wish ? 'món mới' : 'cả loạt';
  const samples = first?.samples?.filter(isSample).length ?? 0;
  return {
    board: full.board.name, item: named(items), style: styleName(styles, request.styleId), artist: artistOf(request), words: readable(full, words),
    count: shots.reduce((sum, shot) => sum + shot.items.length, 0),
    more: joined(kind, `${shots.length} lượt vẽ`, first && Object.keys(first.fill).length > 0 && 'có điền giá trị', first?.base && 'theo khuôn chung', samples > 0 && `kèm ${samples} ảnh từ kho`, note),
  };
}

const JUDGED = { picked: 'Chốt ảnh', rejected: 'Loại ảnh' } as const;
const judged = (was: Variant, is: Variant): string => (is.state === 'new' ? (was.state === 'picked' ? 'Bỏ chốt' : 'Lấy lại ảnh đã loại') : JUDGED[is.state]);

/** Every picture of a board, and its item. */
const placesIn = (full: BoardFull) => new Map(full.items.flatMap((item) => item.variants.map((variant) => [variant.id, { item, variant }] as const)));

/** The pictures somebody decided about. Those of an item that came or went are told with it. */
function pictures(before: BoardFull, after: BoardFull, about: About): Told[] {
  const [were, are] = [placesIn(before), placesIn(after)];
  const [known, kept] = [before, after].map(({ items }) => new Set(items.map(({ id }) => id))) as [Set<Id>, Set<Id>];
  // An undo takes away what a person had made or brought, and gives it back.
  const gone = [...were.values()].filter(({ item, variant }) => kept.has(item.id) && !are.has(variant.id))
    .map(({ item, variant }): Told => ({ kind: 'decision', what: 'Bỏ ảnh vừa thêm', ...aboutPicture(before, item, variant, about) }));
  return [...gone, ...after.items.flatMap((item) => item.variants.flatMap((variant): Told[] => {
    const was = were.get(variant.id);
    if (!known.has(item.id) || (was?.variant === variant && was.item.id === item.id)) return [];
    const row = aboutPicture(after, item, variant, about);
    if (!was) return [{ kind: 'decision', what: 'Đưa ảnh vừa bỏ trở lại', ...row }];
    const moved: Told[] = was.item.id === item.id ? [] : [{ kind: 'decision', what: 'Chuyển ảnh sang món khác', ...row, more: joined(`từ ${was.item.name || 'món khác'}`, row.more) }];
    return was.variant.state === variant.state ? moved : [{ kind: 'decision', what: judged(was.variant, variant), ...row }, ...moved];
  }))];
}

/** The items that were put on the board or taken off it, and what was changed about the others. */
function items(before: BoardFull, after: BoardFull, { note }: About): Told[] {
  const [were, are] = [before, after].map((full) => new Map(full.items.map((item) => [item.id, item]))) as [Map<Id, Item>, Map<Id, Item>];
  const [added, gone] = [after.items.filter(({ id }) => !were.has(id)), before.items.filter(({ id }) => !are.has(id))];
  const row = (what: string, those: Item[]): Told[] => {
    const count = those.reduce((sum, { variants }) => sum + variants.length, 0);
    return those.length ? [{ kind: 'decision', what, board: after.board.name, item: named(those), count: those.length, more: joined(count > 0 && `có ${count} ảnh`, note) }] : [];
  };
  const edited = after.items.flatMap((item): Told[] => { const was = were.get(item.id); return was ? editedItem(after, was, item, note) : []; });
  return [...row('Thêm món', added), ...row('Xoá món', gone), ...edited];
}

/** What the person changed about one item. Its place on the board is no news. */
export function editedItem(full: BoardFull, was: Item, item: Item, note?: string): Told[] {
  const keys = (Object.keys(NAMES) as (keyof typeof NAMES)[]).filter((key) => was[key] !== item[key]);
  if (!keys.length) return [];
  const changes = keys.map((key) => `${NAMES[key]}: ${was[key] || 'trống'} → ${item[key] || 'trống'}`);
  return [{ kind: 'decision', what: 'Sửa món', board: full.board.name, item: item.name, code: item.code, more: joined(...changes, note) }];
}

const isOpen = ({ state }: Shot) => state === 'waiting' || state === 'failed';

/** What was asked for, given up, or asked for once more. */
function requests(before: BoardFull, after: BoardFull, about: About): Told[] {
  const were = new Map(before.requests.map((request) => [request.id, request]));
  return after.requests.flatMap((request): Told[] => {
    const was = were.get(request.id);
    if (was === request) return [];
    if (!was) return [{ kind: 'decision', what: 'Nhờ vẽ', ...aboutRequest(after, request, about) }];
    const turned = (from: (shot: Shot) => boolean, to: Shot['state']) => request.shots.filter((shot, n) => shot.state === to && was.shots[n] && was.shots[n].state !== to && from(was.shots[n]));
    const [givenUp, again] = [turned(isOpen, 'cancelled'), turned(({ state }) => state === 'failed' || state === 'cancelled', 'waiting')];
    return [
      ...(givenUp.length ? [{ kind: 'decision', what: 'Bỏ chờ ảnh', ...aboutRequest(after, request, about, givenUp), after: seconds(request.createdAt, about.now) } as const] : []),
      ...(again.length ? [{ kind: 'decision', what: 'Nhờ vẽ lại ảnh chưa ra', ...aboutRequest(after, request, about, again) } as const] : []),
    ];
  });
}

const ORDERS: Record<Arrangement, string> = { item: 'theo món', origin: 'theo ảnh gốc', tidy: 'gọn tại chỗ', grid: 'lưới', row: 'một hàng', column: 'một cột' };

/** What holds for the whole board. */
export function boardChanged({ board: was }: BoardFull, { board: is }: BoardFull, { styles, note }: About): Told[] {
  if (was === is) return [];
  const row = (what: string, more: Partial<Told>): Told => ({ kind: 'decision', what, board: is.name, ...more, more: joined(more.more, note) });
  return [
    ...(was.styleId !== is.styleId ? [row('Đổi phong cách', { style: styleName(styles, is.styleId) ?? 'không dùng', more: `trước đó: ${styleName(styles, was.styleId) ?? 'không dùng'}` })] : []),
    ...(was.template !== is.template ? [row('Sửa câu mô tả chung', { words: is.template })] : []),
    ...(was.mode !== is.mode ? [row('Đổi cách vẽ', { more: is.mode === 'single' ? 'mỗi món một lượt' : 'nhiều món chung một tờ' })] : []),
    ...(was.variants !== is.variants ? [row('Đổi số bản mỗi món', { count: is.variants })] : []),
    ...(was.order !== is.order ? [row(is.order === 'own' ? 'Tắt tự xếp canvas' : was.order === 'own' ? 'Bật tự xếp canvas' : 'Đổi cách tự xếp canvas', { more: is.order === 'own' ? undefined : ORDERS[is.order] })] : []),
  ];
}

/** Everything a step decided. Of two different boards nothing can be told. */
export function decided(before: BoardFull | null, after: BoardFull | null, about: About): Told[] {
  if (!before || !after || before === after || before.board.id !== after.board.id) return [];
  return [...pictures(before, after, about), ...items(before, after, about), ...requests(before, after, about), ...boardChanged(before, after, about)];
}

/** When the file of a picture came. The board may have been closed then, and only now takes it in. */
function cameAt(full: BoardFull, request: Request, shot: Shot): string | undefined {
  const ids = new Set(shot.items.map((_, cell) => pictureId(request, shot, cell)));
  return full.items.flatMap(({ variants }) => variants.filter(({ id }) => ids.has(id)).map(({ createdAt }) => createdAt)).sort().at(-1);
}

/** What came of the requests of this machine since: pictures, or why there are none. A row for each call of the image tool. */
export function arrived(before: BoardFull | null, after: BoardFull | null, about: About): Told[] {
  if (!before || !after || before === after || before.board.id !== after.board.id) return [];
  const were = new Map(before.requests.map((request) => [request.id, request]));
  return after.requests.flatMap((request): Told[] => {
    const was = were.get(request.id);
    if (!was || was === request || after.elsewhere.includes(request.id)) return [];
    return request.shots.flatMap((shot, n): Told[] => {
      if (was.shots[n]?.state !== 'waiting' || !(shot.state === 'done' || shot.state === 'failed')) return [];
      const row = { ...aboutRequest(after, request, about, [shot]), once: `${after.board.id} ${shot.file} ${shot.state} ${request.createdAt} ${shot.tries ?? 0}` };
      if (shot.state === 'failed') {
        const lack = lackingFor(after, shot);
        return [{ kind: 'error', what: 'Vẽ ảnh', ...row, shown: shot.reason ?? undefined, ...(lack.length && { cause: causeOf(lack) }) }];
      }
      const came = cameAt(after, request, shot);
      return [{ kind: 'decision', what: 'Ảnh về', ...row, ...(came && { after: seconds(request.createdAt, came) }) }];
    });
  });
}

/** Pictures whose file went away while the board was open, or that lacked it when it was opened. One row, however many. */
export function vanished(before: BoardFull | null, after: BoardFull | null, { now }: About): Told[] {
  if (!after?.missing.length || before?.missing === after.missing) return [];
  const isSame = before?.board.id === after.board.id;
  const were = isSame ? new Set(before.items.flatMap(({ variants }) => variants.map(({ file }) => file))) : null;
  const known = new Set(isSame ? before.missing.map(({ file }) => file) : []);
  // One that came with its item a moment ago, and without its file, is on its way with Git.
  const lost = after.missing.filter(({ file }) => !known.has(file) && (!were || were.has(file)));
  if (!lost.length) return [];
  const files = new Set(lost.map(({ file }) => file));
  const those = after.items.flatMap((item) => item.variants.filter(({ file }) => files.has(file)).map((variant) => ({ item, variant })));
  const what = isSame ? 'Mất file ảnh' : 'Thiếu file ảnh lúc mở board';
  const first = those.map(({ variant }) => variant.createdAt).sort()[0];
  return [{
    kind: 'error', what, board: after.board.name, item: named([...new Set(those.map(({ item }) => item))]) || undefined, count: lost.length,
    ...(isSame && first && { after: seconds(first, now) }), cause: causeOf(lost),
    // When one goes is what we want to know. A board that lacks some says so once a day, and not with every start.
    once: [after.board.id, what, ...files, now.slice(0, isSame ? 16 : 10)].join(' '),
  }];
}
