/** Reading and writing the JSON files of a project. Used by the server for every file it reads and every body it accepts. */
import { FORMAT, MAX_REFS, REQUEST_FORMAT } from '../shared/types.ts';
import type { Board, ExportPreset, Id, Item, Layout, Request, Shot, Spot, StyleSet, Variant } from '../shared/types.ts';
import { DEFAULT_EXPORT, DEFAULT_TEMPLATE, DEFAULT_VARIANTS, LIMITS } from './defaults.ts';
import { isSafeName } from './ids.ts';
import { layoutOf } from './layout.ts';
import { isRank, LAST_RANK } from './rank.ts';
import { settleSlots } from './slots.ts';

/** The file cannot be used. `newer`: it was written by a newer version, so it must not be overwritten. */
export class FormatError extends Error {
  readonly newer: boolean;
  constructor(message: string, newer = false) { super(message); this.name = 'FormatError'; this.newer = newer; }
}

type Raw = Record<string, unknown>;
type Range = readonly [number, number];

const NEVER = '1970-01-01T00:00:00.000Z';
const COUNT: Range = [1, 1_000_000];
/** So far from the middle a picture may lie on the canvas, in px. */
const FARTHEST = 1_000_000;

const isObject = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown, otherwise = ''): string => (typeof value === 'string' ? value : otherwise);
const filled = (value: unknown, otherwise: string): string => (typeof value === 'string' && value.trim() ? value : otherwise);
const flag = (value: unknown, otherwise: boolean): boolean => (typeof value === 'boolean' ? value : otherwise);
const words = (value: unknown): Record<string, string> =>
  Object.fromEntries(Object.entries(isObject(value) ? value : {}).filter((one): one is [string, string] => typeof one[1] === 'string'));
const time = (value: unknown): string => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : NEVER);
const oneOf = <T extends string>(value: unknown, known: readonly T[], otherwise: T): T => known.find((one) => one === value) ?? otherwise;
const whole = <T>(value: unknown, [least, most]: Range, otherwise: T): number | T =>
  (typeof value === 'number' && Number.isInteger(value) && value >= least && value <= most ? value : otherwise);

const isId = (value: unknown): value is Id => typeof value === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(value) && isSafeName(value) && !(value in Object.prototype);
const isRequestId = (value: unknown): value is Id => typeof value === 'string' && /^R\d{3,}[a-z]{0,4}$/.test(value);
const isShotFile = (value: unknown): value is string => typeof value === 'string' && /^R\d{3,}[a-z]{0,4}-s\d{2,}\.png$/.test(value);
/** A back tick would end the name in the text for the agent, and what stands behind it would read like an order. */
const isPicture = (value: unknown): value is string => typeof value === 'string' && isSafeName(value) && value.endsWith('.png') && !value.includes('`');
const isSpot = (value: unknown): value is Spot => Array.isArray(value) && value.length === 2 && value.every((n) => Number.isFinite(n) && Math.abs(n) <= FARTHEST);

const broken = (what: string): FormatError => new FormatError(`${what} Lấy lại bản cũ của file rồi mở lại.`);

function must<T>(value: unknown, fits: (value: unknown) => value is T, what: string): T {
  if (fits(value)) return value;
  throw broken(value === undefined ? `File thiếu ${what}.` : `File có ${what} không dùng được: ${JSON.stringify(value).slice(0, 60)}.`);
}

function unpack(json: unknown, newest = FORMAT): Raw {
  if (!isObject(json)) throw broken('File hỏng hoặc không phải của Asset Board.');
  const { format } = json;
  if (typeof format !== 'number' || !Number.isInteger(format) || format < 1) throw broken('File hỏng hoặc không phải của Asset Board.');
  if (format > newest) throw new FormatError('File được lưu bằng Asset Board bản mới hơn. Cập nhật Asset Board rồi mở lại.', true);
  return json;
}

/** The first one of each key. */
function once<T>(values: T[], key: (value: T) => string): T[] {
  const seen = new Set<string>();
  return values.filter((value) => !seen.has(key(value)) && seen.add(key(value)));
}

// Each reader checks types and ranges, fills missing fields with defaults, drops unknown fields, and throws FormatError
// (with a sentence for the person) when an id, a file name or the format number is unusable.
export function readBoard(json: unknown): Board {
  const raw = unpack(json);
  return {
    format: FORMAT,
    id: must(raw.id, isId, 'id của board'),
    name: filled(raw.name, 'Board chưa đặt tên'),
    styleId: isId(raw.styleId) ? raw.styleId : null,
    variants: whole(raw.variants, LIMITS.variants, DEFAULT_VARIANTS),
    mode: oneOf(raw.mode, ['sheet', 'single'], 'sheet'),
    order: oneOf(raw.order, ['item', 'origin', 'tidy', 'grid', 'row', 'column', 'own'], 'item'),
    template: filled(raw.template, DEFAULT_TEMPLATE),
    export: readPreset(raw.export),
  };
}

function readPreset(json: unknown): ExportPreset {
  const raw = isObject(json) ? json : {};
  return {
    pattern: filled(raw.pattern, DEFAULT_EXPORT.pattern),
    useSize: flag(raw.useSize, DEFAULT_EXPORT.useSize),
    square: flag(raw.square, DEFAULT_EXPORT.square),
    margin: whole(raw.margin, LIMITS.margin, DEFAULT_EXPORT.margin),
    overview: flag(raw.overview, DEFAULT_EXPORT.overview),
  };
}

export function readItem(json: unknown): Item {
  const raw = unpack(json);
  return {
    format: FORMAT,
    id: must(raw.id, isId, 'id của món'),
    rank: isRank(raw.rank) ? raw.rank : LAST_RANK,
    code: text(raw.code),
    name: text(raw.name),
    note: text(raw.note),
    wanted: whole(raw.wanted, LIMITS.wanted, 1),
    size: whole(raw.size, LIMITS.size, null),
    start: whole(raw.start, LIMITS.start, 1),
    variants: settleSlots(once(list(raw.variants).map(readVariant), (variant) => variant.id)),
  };
}

function readVariant(json: unknown): Variant {
  const raw = isObject(json) ? json : {};
  return {
    id: must(raw.id, isId, 'id của ảnh'),
    file: must(raw.file, isPicture, 'tên file ảnh'),
    width: whole(raw.width, COUNT, 1024),
    height: whole(raw.height, COUNT, 1024),
    state: oneOf(raw.state, ['new', 'picked', 'rejected'], 'new'),
    slot: whole(raw.slot, COUNT, null),
    requestId: isRequestId(raw.requestId) ? raw.requestId : null,
    model: typeof raw.model === 'string' ? raw.model : null,
    parent: isId(raw.parent) ? raw.parent : null,
    check: flag(raw.check, false),
    createdAt: time(raw.createdAt),
  };
}

/**
 * Most requests can still be read by an older version. Not one that ChatGPT was asked for (3), nor one with named pictures, filled marks or an outlined part
 * (2): it would write them without that.
 */
export const formatOf = (shots: Shot[], by?: Request['by']): number =>
  (by ? REQUEST_FORMAT : shots.some(({ named, fill, area }) => named.length || Object.keys(fill).length || area) ? 2 : FORMAT);

export function readRequest(json: unknown): Request {
  const raw = unpack(json, REQUEST_FORMAT);
  const shots = once(list(raw.shots).map(readShot), (shot) => shot.file);
  const by = raw.by === 'chatgpt' ? raw.by : undefined;
  return {
    format: formatOf(shots, by),
    id: must(raw.id, isRequestId, 'số yêu cầu'),
    mode: oneOf(raw.mode, ['sheet', 'single'], 'sheet'),
    styleId: isId(raw.styleId) ? raw.styleId : null,
    ...(by && { by }),
    createdAt: time(raw.createdAt),
    shots,
  };
}

function readShot(json: unknown): Shot {
  const raw = isObject(json) ? json : {};
  const file = must(raw.file, isShotFile, 'tên ảnh trong yêu cầu');
  const items = list(raw.items).map((id) => must(id, isId, `id của món trong ảnh ${file}`));
  if (!items.length) throw broken(`File không ghi ảnh ${file} vẽ món nào.`);
  const usual = layoutOf(items.length);
  const columns = whole(raw.columns, COUNT, 0);
  const rows = whole(raw.rows, COUNT, 0);
  const fits = columns * rows >= items.length;
  return {
    file,
    items,
    columns: fits ? columns : usual.columns,
    rows: fits ? rows : usual.rows,
    width: whole(raw.width, COUNT, usual.width),
    height: whole(raw.height, COUNT, usual.height),
    prompt: text(raw.prompt),
    from: isId(raw.from) ? raw.from : null,
    also: once(list(raw.also).filter(isId), (id) => id),
    named: once(list(raw.named).filter(isId), (id) => id),
    wish: text(raw.wish),
    fill: words(raw.fill),
    area: isPicture(raw.area) ? raw.area : null,
    extra: flag(raw.extra, false),
    state: oneOf(raw.state, ['waiting', 'done', 'failed', 'cancelled'], 'waiting'),
    reason: typeof raw.reason === 'string' ? raw.reason : null,
  };
}

/** A place that cannot be used is left out: the picture gets another one. */
export function readLayout(json: unknown): Layout {
  const raw = unpack(json);
  const places = Object.entries(isObject(raw.places) ? raw.places : {})
    .flatMap(([id, at]): [Id, Spot][] => (isId(id) && isSpot(at) ? [[id, [Math.round(at[0]), Math.round(at[1])]]] : []));
  return { format: FORMAT, id: must(raw.id, isId, 'id của board'), places: Object.fromEntries(places.sort(([a], [b]) => (a < b ? -1 : 1))), ...(raw.isMixed === true && { isMixed: true }) };
}

export function readStyle(json: unknown): StyleSet {
  const raw = unpack(json);
  return {
    format: FORMAT,
    id: must(raw.id, isId, 'id của bộ phong cách'),
    name: filled(raw.name, 'Bộ phong cách chưa đặt tên'),
    rules: text(raw.rules),
    refs: once(list(raw.refs).map((file) => must(file, isPicture, 'tên file ảnh mẫu')), (file) => file.toLowerCase()).slice(0, MAX_REFS),
  };
}

/**
 * The same text for the same value on every machine: keys in the order of shared/types.ts, 2 spaces, LF, newline at the end.
 * The empty line between two fields lets Git join the work of two people who changed neighbours. So it is between two places of a
 * layout, each on a line of its own.
 */
export function writeJson(value: Board | Item | Layout | Request | StyleSet): string {
  if ('places' in value) {
    const { format, id, places, isMixed } = readLayout(value);
    const lines = Object.entries(places).map(([picture, [x, y]]) => `    ${JSON.stringify(picture)}: [${x}, ${y}]`);
    return `{\n  "format": ${format},\n\n  "id": ${JSON.stringify(id)},\n\n  "places": {${lines.length ? `\n${lines.join(',\n\n')}\n  ` : ''}}${isMixed ? ',\n\n  "isMixed": true' : ''}\n}\n`;
  }
  // The readers build their fields in that order.
  const same = 'template' in value ? readBoard(value) : 'shots' in value ? readRequest(value) : 'refs' in value ? readStyle(value) : readItem(value);
  return `${JSON.stringify(same, null, 2).replace(/,\n {2}(?=")/g, ',\n\n  ')}\n`;
}
