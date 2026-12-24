/** What was closed without saving, for as long as the page is there. Nothing takes the place of what nobody has brought back yet. */
import type { Id } from '../../shared/types.ts';
import type { Look } from './look.ts';

/** So many bytes in all. Then the oldest goes. A picture of 1024 px takes 4 MB. */
const MOST = 200 * 1024 * 1024;
interface Kept { picture: Id; look: Partial<Look>; bytes: number }
/** The last one at the end. */
let kept: Kept[] = [];

/** `first`: the look the window opened with. The next one opens with the same other pictures, so only changed ones are kept. */
export function keepAside(picture: Id, { picture: now, area, words, sources }: Look, first: Look): void {
  const others = sources === first.sources ? [] : sources;
  const bytes = [now, ...others.map(({ made }) => made)].reduce((sum, one) => sum + (one?.data.byteLength ?? 0), 0);
  kept.push({ picture, look: { picture: now, area, words, ...(others.length && { sources }) }, bytes });
  for (let all = kept.reduce((sum, one) => sum + one.bytes, 0); all > MOST && kept.length > 1;) all -= kept.shift()!.bytes;
}
/** What was done to this picture, the last time first. */
export const keptOf = (picture: Id): Partial<Look>[] => kept.filter((one) => one.picture === picture).map(({ look }) => look).reverse();
/** The page still has something that nobody has saved. */
export const isAnyKept = (): boolean => kept.length > 0;
/** It is saved by now, or in what was kept after it. */
export const forget = (look: Partial<Look>): void => { kept = kept.filter((one) => one.look !== look); };
