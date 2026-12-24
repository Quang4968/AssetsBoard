/**
 * Places on the board as short texts that sort like the rows. There is always room for another between two, so adding or
 * moving a row writes that row's file and no other.
 *
 * A rank is a whole number, and for a place between two of them a fraction behind it: `n0`, `n1`, `n1i`, `n2` ... `nz`, `o10`.
 * Its letter tells how many digits the number has, so that the texts sort like the numbers: n, o, p... from 0 up, m, l, k... below.
 */
import type { Item } from '../shared/types.ts';
import { newId } from './ids.ts';

const BASE = 36;
const ZERO = 'n'.charCodeAt(0);

function whole(n: number): string {
  const digits = (n < 0 ? -n - 1 : n).toString(BASE);
  const { length } = digits;
  if (n >= 0) return String.fromCharCode(ZERO + length - 1) + digits;
  return String.fromCharCode(ZERO - length) + (BASE ** length + n).toString(BASE).padStart(length, '0');
}

/** The number in a rank and the fraction behind it, null for any other text. A fraction never ends in 0: nothing would fit in front of it. */
function read(rank: string): { n: number; rest: string } | null {
  const step = rank.charCodeAt(0) - ZERO;
  const length = step < 0 ? -step : step + 1;
  const n = parseInt(rank.slice(1, length + 1), BASE) - (step < 0 ? BASE ** length : 0);
  const rest = rank.slice(length + 1);
  return Number.isSafeInteger(n) && whole(n) + rest === rank && /^([0-9a-z]*[1-9a-z])?$/.test(rest) ? { n, rest } : null;
}

function parts(rank: string) {
  const found = read(rank);
  if (!found) throw new Error(`"${rank}" is no rank`);
  return found;
}

export const isRank = (value: unknown): value is string => typeof value === 'string' && read(value) !== null;
/** For a row whose own rank cannot be used: no board grows so long that a row comes behind it. */
export const LAST_RANK = whole(BASE ** 4);

/** A rank after `a` and before `b`; null stands for the very top or the very end. `a` must be smaller than `b`. */
export function between(a: string | null, b: string | null): string {
  const from = a === null ? null : parts(a);
  const to = b === null ? null : parts(b);
  if (!from || !to) return whole(from ? from.n + 1 : to ? to.n - 1 : 0);
  if (a! >= b!) throw new Error(`there is no rank between "${a}" and "${b}"`);
  const middle = whole(Math.ceil((from.n + to.n) / 2));
  if (a! < middle && middle < b!) return middle;
  return whole(from.n) + half(from.rest, from.n === to.n ? to.rest : null);
}

/** The shortest fraction near the middle of two: '' is 0, null is 1. */
function half(a: string, b: string | null): string {
  let same = 0;
  while (b && (a[same] ?? '0') === b[same]) same++;
  if (same) return b!.slice(0, same) + half(a.slice(same), b!.slice(same));
  const low = parseInt(a[0] ?? '0', BASE);
  const high = b === null ? BASE : parseInt(b[0]!, BASE);
  if (high - low > 1) return ((low + high) >> 1).toString(BASE);
  return b !== null && b.length > 1 ? b[0]! : low.toString(BASE) + half(a.slice(1), null);
}

/** So many ranks between two, spread evenly so that they stay short. */
export function ranksBetween(a: string | null, b: string | null, count: number): string[] {
  if (count < 1) return [];
  const middle = between(a, b);
  const before = (count - 1) >> 1;
  return [...ranksBetween(a, middle, before), middle, ...ranksBetween(middle, b, count - 1 - before)];
}

/**
 * So many ranks one after the other, all of them after `last`. They stay short however many rows there are. All share a beginning
 * made by chance: when two people add a list at the same time, one list comes behind the other and they do not mix.
 */
export function ranksAfter(last: string | null, count: number): string[] {
  const start = between(last, null) + newId().slice(0, 2);
  const { length } = (count - 1).toString(BASE);
  return Array.from({ length: count }, (_, i) => `${start}${i.toString(BASE).padStart(length, '0')}1`);
}

/** The order of rows. Two people may have given the same rank to different items: then the id decides, the same way on every machine. */
export const byRank = (a: Pick<Item, 'rank' | 'id'>, b: Pick<Item, 'rank' | 'id'>): number =>
  (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
