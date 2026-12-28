/** What the image tool had drawn lies in `asset-board/trash/` of the machine that took it in. From there a picture whose file is gone can be cut out once more. */
import type { BoardFull, Id, Request, Shot, Variant } from '../shared/types.ts';
import { shotOf } from './handover.ts';
import { lacking } from './missing.ts';
import { isPartAnew, pictureId, shotBehind } from './request.ts';

/** The name a file had before it went to the trash: 20261228-095512-R001kqvm-s01.png, or 20261228-095512-2-R006… when that was taken, see Disk.trash. */
export const beforeTrash = (name: string): string => name.replace(/^\d{8}-\d{6}-(?:\d+-)?/, '');

/** ms. A picture carries the time of its file, and the trash keeps that time. Some drives count in steps of two seconds. */
const NEAR = 2000;

/**
 * Which file of the trash this picture was cut from. `trash`: name and time of each. The name alone does not tell: a broken file, one that was refused and a second one that
 * came too late lie there under the same.
 */
export function originalOf(requests: readonly Request[], variant: Variant, trash: ReadonlyMap<string, { modified: number }>): string | null {
  const request = requests.find(({ id }) => id === variant.requestId);
  const shot = request && shotBehind({ requests: [request] }, variant);
  if (!shot) return null;
  const came = Date.parse(variant.createdAt);
  let best: { name: string; away: number } | null = null;
  for (const [name, { modified }] of trash) {
    // The time first: with a whole folder gone every picture is held against every file of the trash.
    const away = Math.abs(modified - came);
    if (away > NEAR || away >= (best?.away ?? Infinity)) continue;
    const found = shotOf([request], beforeTrash(name));
    if (found?.shot === shot && !found.error) best = { name, away };
  }
  return best?.name ?? null;
}

/** One original, and which of its cells are what pictures. */
export interface Work { original: string; shot: Shot; cells: { cell: number; variant: Variant }[] }

/**
 * What has to be cut anew to have these pictures back: each original once, with all that is missing of it, those first that another one is put into. A picture may
 * have gone to another item meanwhile. Its id tells the cell.
 */
export function toRestore(full: BoardFull, ids: readonly Id[]): Work[] {
  const all = lacking(full, full.items.flatMap(({ variants }) => variants.map(({ id }) => id)));
  const works = new Map<string, Work>();
  const add = (id: Id): void => {
    const original = all.find(({ variant }) => variant.id === id)?.missing.original;
    if (!original || works.has(original)) return;
    const variants = all.filter(({ missing }) => missing.original === original).map(({ variant }) => variant);
    const shot = shotBehind(full, variants[0]!);
    const request = full.requests.find((one) => one.id === variants[0]!.requestId);
    if (!shot || !request) return;
    const work = { original, shot, cells: variants.map((variant) => ({ variant, cell: shot.items.findIndex((_, cell) => pictureId(request, shot, cell) === variant.id) })) };
    if (shot.from !== null && variants.some((variant) => isPartAnew(full, variant))) add(shot.from);
    works.set(original, work);
  };
  for (const id of ids) add(id);
  return [...works.values()];
}
