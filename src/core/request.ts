/** Turns what a person asks for into calls of an image tool. The text that a chat agent follows for that is in handover.ts. */
import { MAX_PICTURES, MINUTES_PER_SHOT } from '../shared/types.ts';
import type { Ask, BoardFull, Id, Item, Picked, Request, RequestPlan, Shot, ShotMode, StyleSet, TableRow, Variant } from '../shared/types.ts';
import { formatOf } from './files.ts';
import { numberOf } from './handover.ts';
import { newLetters } from './ids.ts';
import { CELL_SIDE, layoutOf, sheets, type Layout } from './layout.ts';
import { baseOf, NO_SHELF, pick, type Shelf } from './library.ts';
import { lackReason, lackText } from './missing.ts';
import { countOf, hasMark, itemText, plain, said, sheetPrompt, singlePrompt, styleRefs, withFewer, type Own } from './prompt.ts';
import { unordered, withoutPlaces } from './reading.ts';
import { called, isDone, isLost, isNeeded, likeOf, pictureOf, sourcesOf } from './status.ts';
import { rowOf } from './table.ts';
import { listed, oneLine } from './text.ts';
import { bare, filled, fillings, findsAll, fits, namedIn, ownMarks, unfilled } from './words.ts';

export { chatLine, requestText, shortName, shotOf } from './handover.ts';
export { isNeeded, pictureOf } from './status.ts';

/** What one version of everything needs: a call of the tool for each. */
/** So many calls make one request at most: whoever fills in many values easily asks for thousands without knowing. */
const MOST_SHOTS = 300;
type Wanted = Pick<Shot, 'items' | 'from' | 'also' | 'wish' | 'fill' | 'area' | 'extra' | 'samples' | 'base'> & { like: Id[] };
type Drawing = Layout & Wanted & Pick<Shot, 'prompt' | 'named'>;

/** What the request would cost, its items in board order. `problem` (a sentence) when it cannot be made. `shelf`: the library of `style`. */
export function planRequest(full: BoardFull, ask: Ask, style: StyleSet | null, shelf: Shelf = NO_SHELF): RequestPlan {
  const variants = versionsOf(full, ask);
  const { wanted, picked, base } = withLibrary(full, ask, style, shelf, wantedOf(full, ask));
  const drawn = new Set(wanted.flatMap((one) => one.items));
  const items = full.items.flatMap(({ id }) => (drawn.has(id) ? [id] : []));
  const pictures = wanted.reduce((sum, one) => sum + Math.max(1, one.items.length), 0) * variants;
  const shots = wanted.length * variants;
  const problem = obstacle(full, ask, wanted, style, shelf);
  return { items, shots, pictures, minutes: shots * MINUTES_PER_SHOT, problem, ...(picked.length && { samples: picked }), ...(base && { base }) };
}

const versionsOf = ({ board }: BoardFull, { versions }: Ask): number => versions ?? board.variants;
/** The words an ask is made in. */
const wordsIn = ({ board }: BoardFull, ask: Ask): string => (ask.kind === 'items' ? board.template : ask.kind === 'new' ? ask.text : ask.wish).trim();

/** With every value once before anything comes a second time. `item`: the one that was made for the words of `ask`, when it asks for a new one. */
function wantedOf(full: BoardFull, ask: Ask, item?: Id): Wanted[] {
  const plainly = { from: null, also: [], wish: '', fill: {}, area: null, extra: false, like: [] };
  const words = wordsIn(full, ask);
  const ways = fillings(words, ask.values);
  const wishes = ways.map((way) => filled(words, way));
  if (ask.kind === 'new') {
    const like = [...new Set(ask.like)].filter((id) => pictureOf(full, id));
    return said(words) ? wishes.map((wish) => ({ ...plainly, items: item ? [item] : [], wish, like })) : [];
  }
  if (ask.kind === 'items') {
    const chosen = full.items.filter(({ id }) => ask.items.includes(id));
    const done = new Set(chosen.filter(isDone).map(({ id }) => id));
    const drawings = groups(full, chosen.map(({ id }) => id));
    return ways.flatMap((fill) => drawings.map((items) => ({ ...plainly, items, fill, extra: items.some((id) => done.has(id)) })));
  }
  const found = ask.pictures.flatMap((id) => { const place = pictureOf(full, id); return place ? [{ id, itemId: place.item.id }] : []; });
  const [first, ...others] = found;
  if (ask.together && first && others.length) return wishes.map((wish) => ({ ...plainly, items: [first.itemId], from: first.id, also: others.map(({ id }) => id), wish }));
  const area = found.length === 1 ? ask.area ?? null : null;
  return wishes.flatMap((wish) => found.map(({ id, itemId }) => ({ ...plainly, items: [itemId], from: id, wish, area })));
}

/** The words of a drawing: what was typed for it, else the board's sentence with these values. */
const saidIn = ({ board }: BoardFull, { wish, fill }: Pick<Shot, 'wish' | 'fill'>): string => wish || filled(board.template, fill);
/** What goes along with a drawing before the pictures of the style. Those that its words name come behind those it starts from. One that is chosen and named counts once. */
function ownOf(full: BoardFull, one: Pick<Wanted, 'from' | 'also' | 'wish' | 'fill' | 'area' | 'like' | 'samples' | 'base'>): Own {
  const from = sourcesOf(one);
  const named = namedIn(saidIn(full, one)).filter((id) => !from.includes(id));
  return { base: one.base !== undefined, from, area: one.area !== null, named, like: one.like.filter((id) => !named.includes(id)), ...(one.samples && { refs: one.samples.length }) };
}

/** What a drawing is about, in words: by them the library is searched, and not by the folders of a path. The same before and after the item for typed words is made, or the box would show other pictures. */
function queriesOf(full: BoardFull, { items, from, wish, fill }: Wanted): string[] {
  const clean = (...texts: string[]) => bare(texts.map(withoutPlaces).filter(Boolean).join(', '), full);
  if (wish && from === null) return [clean(wish)];
  return items.flatMap((id) => full.items.find((one) => one.id === id) ?? []).map(({ name, note }) => clean(name, note, wish, ...Object.values(fill)));
}

/**
 * The same drawings with what of the library goes along with each, chosen now and for good, see Shot.samples. Nothing is said about it where nothing of a library goes
 * along: such a request is as it was before there were any. A redraw has no base: its own picture says what it looks like.
 */
function withLibrary(full: BoardFull, ask: Ask, style: StyleSet | null, shelf: Shelf, all: Wanted[]): { wanted: Wanted[]; picked: Picked[]; base: string | null } {
  if (!style || !shelf.library) return { wanted: all, picked: [], base: null };
  const base = baseOf(shelf, full.board.id);
  const found = new Map<string, Picked>();
  const wanted = all.map((one): Wanted => {
    const mine = one.from === null && base ? { base } : {};
    const own = countOf(ownOf(full, { ...one, ...mine }));
    // The base may be one of those that always go along. Then it is there already.
    const refs = styleRefs(style, own).filter((file) => file !== mine.base && !shelf.lost.includes(file));
    const some = pick(style, shelf, queriesOf(full, one), Math.max(0, MAX_PICTURES - own - refs.length), ask.samples);
    for (const each of some) if (!found.has(each.file)) found.set(each.file, each);
    return some.length || mine.base ? { ...one, ...mine, samples: [...refs, ...some.map(({ file }) => file)] } : one;
  });
  return { wanted, picked: [...found.values()], base: wanted.some((one) => one.base) ? base : null };
}

/** Which items are drawn on one picture, from the top of the board down. */
function groups({ board, items }: BoardFull, ids: Id[]): Id[][] {
  const large = new Set(items.filter(({ size }) => board.mode === 'single' || (size ?? 0) > CELL_SIDE).map(({ id }) => id));
  const alone = ids.filter((id) => large.has(id)).map((id) => [id]);
  return [...sheets(ids.filter((id) => !large.has(id))), ...alone].sort((a, b) => ids.indexOf(a[0]!) - ids.indexOf(b[0]!));
}

/** Why this cannot be asked for, or null. */
function obstacle(full: BoardFull, ask: Ask, wanted: Wanted[], style: StyleSet | null, { lost, isUnread }: Shelf): string | null {
  const { template, styleId } = full.board;
  if (styleId && !style) return 'Không tìm thấy bộ phong cách của board này. Chọn lại bộ phong cách rồi tạo ảnh.';
  if (ask.kind === 'again' && !wanted.length) return 'Ảnh này không còn trên board. Chọn ảnh khác rồi vẽ lại.';
  // A value may be signs only.
  const isSilent = ask.kind !== 'items' && !(wanted.length && wanted.every(({ wish }) => said(wish)));
  if (isSilent) return ask.kind === 'new' ? 'Gõ mô tả món cần vẽ rồi tạo ảnh.' : 'Gõ điều muốn đổi rồi tạo ảnh.';
  const [open] = unfilled(wordsIn(full, ask), ask.values);
  if (open) return `Điền giá trị cho <${open}> rồi tạo ảnh.`;
  if (!wanted.every((one) => findsAll(saidIn(full, one), (id) => pictureOf(full, id) !== null))) {
    return 'Có ảnh được nhắc bằng @ không còn trên board. Xoá chỗ nhắc đó rồi gõ lại.';
  }
  const lack = lackText(full, wanted.flatMap((one) => [...sourcesOf(one), ...ownOf(full, one).named, ...one.like]), 'vẽ từ ảnh đó');
  if (lack) return lack;
  if (wanted.some(({ base }) => base !== undefined && lost.includes(base))) return 'Không thấy file của khuôn chung. Chọn khuôn khác hoặc tắt khuôn chung rồi tạo ảnh.';
  // Whether everything new on this board is drawn from a base stands in there, and it would be paid for in vain. A redraw needs none.
  if (isUnread && ask.kind !== 'again') return 'Chưa đọc được kho ảnh mẫu của bộ phong cách nên chưa biết khuôn chung của board. Xem thông báo lỗi ở trên, đọc lại được rồi thì tạo ảnh.';
  const many = wanted.find((one) => countOf(ownOf(full, one)) > MAX_PICTURES);
  if (many) return tooMany(ownOf(full, many));
  const shots = wanted.length * versionsOf(full, ask);
  if (shots > MOST_SHOTS) return `Một lần gửi được nhiều nhất ${MOST_SHOTS} lượt vẽ, đang là ${shots}. Bớt giá trị, bớt món hoặc bớt số bản rồi tạo ảnh.`;
  if (ask.kind !== 'items') return null;
  if (!full.items.length) return 'Board chưa có món nào. Thêm món rồi tạo ảnh.';
  if (!hasMark(template)) return 'Câu mô tả gửi cho mỗi món phải có <tên>, nếu không thì món nào cũng ra ảnh giống nhau.';
  if (!wanted.length) return 'Chưa chọn món nào. Đánh dấu món cần tạo ảnh.';
  const ids = new Set(wanted.flatMap(({ items }) => items));
  const blank = full.items.filter((item) => ids.has(item.id) && !itemText(template, item)).map((item) => called(full, item));
  return blank.length ? `Chưa biết vẽ gì cho ${listed(blank, 'món khác')}. Điền tên hoặc mô tả rồi tạo ảnh.` : null;
}

function tooMany(own: Own): string {
  const { base, from, named, like } = own;
  if (from.length + like.length < 2) return `Ở đây nhắc được nhiều nhất ${MAX_PICTURES - countOf(own) + named.length} ảnh bằng @, đang nhắc ${named.length}. Bỏ bớt rồi thử lại.`;
  const [has, less] = named.length ? ['có', 'Bỏ chọn hoặc nhắc bớt ảnh'] : ['chọn', 'Bỏ chọn bớt'];
  // The base is no picture they have chosen here, so it is not among those they count.
  const beside = base ? 1 : 0;
  return `Mỗi ảnh mới kèm được nhiều nhất ${MAX_PICTURES - beside} ảnh làm mẫu${base ? ' cạnh khuôn chung' : ''}, đang ${has} ${countOf(own) - beside}. ${less} rồi thử lại.`;
}

/** Where the words begin to say what a thing shall be like: "như @…", "cùng kiểu với @…". */
const LIKE = /(?:^|\s+)(?:(?:cùng|theo|giống|như|kiểu|với|bằng|của|trông|nhìn|hệt|y)\s+)*(?=@\[)/iu;

/**
 * The item for what a person typed, in clean words: its picture is drawn from the typed ones, see Shot.wish. "Tạo một nhân vật nam" is called "Nhân vật nam", and nothing
 * after a folder. A mark that has one value says that one, of several nobody knows which. It is exported in the size of what it shall be like.
 */
export function itemFor(full: BoardFull, { text, values, idea, like = [] }: Extract<Ask, { kind: 'new' }>): TableRow {
  const [first = {}, ...others] = fillings(text, values);
  const sure = Object.fromEntries(Object.entries(first).filter(([mark, value]) => others.every((way) => way[mark] === value)));
  const words = unordered(withoutPlaces(filled(text, sure)));
  const whole = bare(words, full);
  const [example] = like.flatMap((id) => pictureOf(full, id) ?? []);
  const row = { ...rowOf(whole || ownMarks(text).join(', ')), size: example?.item.size ?? null };
  if (idea) return { ...row, name: itemFor(full, { kind: 'new', text: idea, values }).name || row.name, note: oneLine(whole) };
  // "Gấu trúc như @Gấu bông 1" is a panda. The other one only says how it shall look, and that goes into the note.
  const { name } = rowOf(bare(words.split(LIKE, 1)[0]!, full));
  return name && name !== row.name ? { ...row, name, note: oneLine(whole) } : row;
}

/** `item`: the one that was made for the words of `ask`, when it asks for a new one. `by`: see Request. `shelf`: the library of `style`. */
export function makeRequest(full: BoardFull, ask: Ask, style: StyleSet | null, now: string, item?: Id, by?: Request['by'], shelf: Shelf = NO_SHELF): Request {
  const { wanted } = withLibrary(full, ask, style, shelf, wantedOf(full, ask, item));
  const problem = obstacle(full, ask, wanted, style, shelf);
  if (problem) throw new Error(problem);
  const version = wanted.map((one): Drawing => {
    const layout = layoutOf(one.items.length);
    return { ...layout, ...one, ...told(full, style, { ...layout, ...one })! };
  });
  // Every item once before any item twice: the quota may end on the way.
  return build(full, style, ask.kind === 'items' ? full.board.mode : 'single', Array.from({ length: versionsOf(full, ask) }, () => version).flat(), now, by);
}

/**
 * The prompt in the words the items have now, and the pictures these words name. Null when nobody can say it anew: an item has left the board or
 * says nothing, or the board's sentence of now asks for other values or names pictures that cannot go along.
 */
function told(full: BoardFull, style: StyleSet | null, one: Omit<Drawing, 'prompt' | 'named' | 'extra'>): Pick<Shot, 'prompt' | 'named'> | null {
  const { items, wish, fill, columns, rows } = one;
  const { template } = full.board;
  const found = items.map((id) => full.items.find(({ id: other }) => other === id));
  // Beside a wish they only say what the item is. The pictures of the board's sentence do not go along then, and nobody gave it values.
  const sentence = wish ? bare(template, full) : filled(template, fill);
  const words = found.map((item) => (item ? itemText(sentence, item) || (wish && plain(item.name)) : ''));
  if (!found.every(Boolean) || !(wish || (words.every(Boolean) && fits(template, fill)))) return null;
  const own = ownOf(full, one);
  if (countOf(own) > MAX_PICTURES || !own.named.every((id) => pictureOf(full, id))) return null;
  return { named: [...own.named, ...own.like], prompt: words.length > 1 ? sheetPrompt(words, { columns, rows }, style, own) : singlePrompt(words[0] ?? '', style, own, wish) };
}

function build(full: BoardFull, style: StyleSet | null, mode: ShotMode, drawings: Drawing[], now: string, by: Request['by']): Request {
  const id = nextId(full);
  const shots = drawings.map(({ items, columns, rows, width, height, prompt, from, also, named, wish, fill, area, extra, samples, base }, i): Shot => {
    const file = `${id}-s${String(i + 1).padStart(2, '0')}.png`;
    const library = { ...(samples && { samples }), ...(base !== undefined && { base }) };
    return { file, items, columns, rows, width, height, prompt, from, also, named, wish, fill, area, extra, ...library, state: 'waiting', reason: null };
  });
  return { format: formatOf(shots, by), id, mode, styleId: style?.id ?? null, ...(by && { by }), createdAt: now, shots };
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
/** The order of requests. Two people may both have made the next number: then the older one comes first. */
export const byNumber = (a: Request, b: Request): number => numberOf(a.id) - numberOf(b.id) || compare(a.createdAt, b.createdAt) || compare(a.id, b.id);

/**
 * One above the highest so far. Pictures count too: the file of their request may be unreadable for now. The letters behind
 * it are chance: somebody else may make the same number before both share their work, or an older board of this name had it.
 */
function nextId({ requests, items }: BoardFull): Id {
  let highest = 0;
  for (const { id } of requests) highest = Math.max(highest, numberOf(id));
  for (const { variants } of items) for (const { requestId } of variants) highest = Math.max(highest, numberOf(requestId));
  return `R${String(highest + 1).padStart(3, '0')}${newLetters(4)}`;
}

/** Its old prompt speaks of an example that has left the board, and only with the style another one can be made. */
const NO_STYLE = 'Chưa đọc được bộ phong cách của yêu cầu này nên chưa vẽ lại được. Có lại bộ phong cách đó thì thử lại được.';

const isOpen = ({ state }: Shot): boolean => state === 'waiting' || state === 'failed';

/** The id a picture will have on the board, known before it is drawn. Taking it in twice, after a crash or in a second window, adds nothing twice. */
export const pictureId = ({ createdAt }: Pick<Request, 'createdAt'>, { file }: Pick<Shot, 'file'>, cell: number): Id =>
  `${file.replace(/\.png$/, '')}-${cell + 1}-${Date.parse(createdAt).toString(36)}`;

/** A picture that is still to come, or that the tool could not make. */
export interface Coming {
  /** The id it will have. */
  id: Id;
  itemId: Id;
  request: Request;
  shot: Shot;
  /** Why it failed; null while it is on its way. */
  failed: string | null;
  /** Its request was made on another machine: it comes there first. */
  elsewhere: boolean;
}

/** Every picture to come for an item that is on the board, in the order of the requests. Of those that failed only the ones that are still needed. */
export function coming(full: BoardFull): Coming[] {
  const { items, requests, elsewhere } = full;
  if (!requests.some(({ shots }) => shots.some(isOpen))) return [];
  const there = new Set(items.map(({ id }) => id));
  const came = new Set(items.flatMap(({ variants }) => variants.map(({ id }) => id)));
  return requests.flatMap((request) => request.shots.filter(isOpen).flatMap((shot) => shot.items.flatMap((itemId, cell): Coming[] => {
    const id = pictureId(request, shot, cell);
    const failed = shot.state === 'failed' ? shot.reason?.trim() || 'Không rõ lý do.' : null;
    if (!there.has(itemId) || came.has(id) || (failed && !isLost(full, request, shot, itemId))) return [];
    return [{ id, itemId, request, shot, failed, elsewhere: elsewhere.includes(request.id) }];
  })));
}

/** The call of the tool that made a picture, or null for one that a person brought, or whose request is not here. */
export function shotBehind({ requests }: Pick<BoardFull, 'requests'>, { id, requestId }: Pick<Variant, 'id' | 'requestId'>): Shot | null {
  const request = requests.find((one) => one.id === requestId);
  // The id begins like the file. This is asked of every picture of a board, so the others are left out at once.
  const near = request?.shots.filter(({ file }) => id.startsWith(file.slice(0, -'.png'.length))) ?? [];
  return near.find((shot) => shot.items.some((_, cell) => pictureId(request!, shot, cell) === id)) ?? null;
}

/** Only a part of its source was drawn anew, see Shot.area, and the rest is that source as it was. */
export const isPartAnew = (full: Pick<BoardFull, 'requests'>, variant: Variant): boolean => !variant.check && Boolean(shotBehind(full, variant)?.area);

/** The words of a call: what was typed for it, else name and note of the item and the values. A picture they name stands as `@[id]`. */
export const askedWith = ({ name, note }: Pick<Item, 'name' | 'note'>, { wish, fill }: Pick<Shot, 'wish' | 'fill'>): string =>
  wish || [name, note, ...Object.values(fill)].map((text) => text.trim()).filter(Boolean).join(', ');
/** The words a picture was asked for with, also one that is still to come or could not be drawn. */
export function wordsOf(full: BoardFull, id: Id): string {
  const found = pictureOf(full, id);
  if (found) return askedWith(found.item, shotBehind(full, found.variant) ?? { wish: '', fill: {} });
  const one = coming(full).find((other) => other.id === id);
  const item = full.items.find((other) => other.id === one?.itemId);
  return one && item ? askedWith(item, one.shot) : '';
}

/**
 * Failed shots wait again, and everything that waits is told in the words its items have now. What nobody needs any more is given up.
 * Items and layout stay as they are: a late picture must still fit. `style`: the one of the request. `by`: who shall go on with it. `drawing`: files of the shots that
 * are drawn right now, and are left alone. `lost`: pictures of the style whose file is not there: an example is left out, without the base nothing can be drawn.
 */
export function resume(
  { by: _last, ...request }: Request, full: BoardFull, style: StyleSet | null, by?: Request['by'], { drawing = [], lost = [] }: { drawing?: readonly string[]; lost?: readonly string[] } = {},
): Request {
  // While its style cannot be found, only the old prompt knows what the style said.
  const isAway = request.styleId !== null && !style;
  const next = (shot: Shot): Shot => {
    // An example that has left the board holds nothing back.
    const now = { ...shot, like: likeOf(shot).filter((id) => pictureOf(full, id)) };
    // The board's sentence of now may name more pictures than before. They go first.
    const there = shot.samples?.filter((file) => !lost.includes(file));
    const samples = there?.slice(0, Math.max(0, MAX_PICTURES - countOf(ownOf(full, now))));
    const anew = isAway ? null : told(full, style, { ...now, ...(samples && { samples }) });
    // Also when nobody can tell it anew, e.g. because one item of a sheet has gone: what is not there can never go along.
    const fewer = there && !isAway && there.length < shot.samples!.length ? { samples: there, prompt: withFewer(shot.prompt, shot.samples!.length, there.length, countOf(ownOf(full, now))) } : {};
    const again: Shot = anew ? { ...shot, ...anew, ...(samples && { samples }) } : { ...shot, ...fewer };
    if (!isNeeded(full, request, again)) return { ...shot, state: 'cancelled' };
    // Without its style nobody knows where the base is either.
    const lack = drawing.includes(shot.file) ? null : lackReason(full, again, isAway && shot.base !== undefined ? [shot.base] : lost)
      ?? (isAway && now.like.length < likeOf(shot).length ? NO_STYLE : null);
    if (lack) return { ...again, state: 'failed', reason: lack };
    return { ...again, state: 'waiting', reason: null, ...(shot.state === 'failed' && { tries: (shot.tries ?? 0) + 1 }) };
  };
  const shots = request.shots.map((shot) => (isOpen(shot) ? next(shot) : shot));
  return { ...request, format: formatOf(shots, by), ...(by && { by }), shots };
}

/** The person gives up on every picture that has not come, failed or not. */
export function cancel(request: Request): Request {
  return { ...request, shots: request.shots.map((shot) => (isOpen(shot) ? { ...shot, state: 'cancelled' } : shot)) };
}

/** The way back. What had failed by then has failed again, and can be asked for again. */
export function reopen(request: Request): Request {
  const back = (shot: Shot): Shot => ({ ...shot, state: shot.reason === null ? 'waiting' : 'failed' });
  return { ...request, shots: request.shots.map((shot) => (shot.state === 'cancelled' ? back(shot) : shot)) };
}

/** Everything that was still to come of these requests in `before` has been given up since, or has come. At least one was given up. */
export function isGivenUp(before: BoardFull, now: BoardFull, ids: readonly Id[]): boolean {
  const shotsIn = ({ requests }: BoardFull) => requests.filter(({ id }) => ids.includes(id)).flatMap(({ shots }) => shots);
  const files = new Set(shotsIn(before).filter(isOpen).map(({ file }) => file));
  const since = shotsIn(now).filter(({ file }) => files.has(file));
  return since.some(({ state }) => state === 'cancelled') && !since.some(isOpen);
}
