/** Helpers for work that takes time. */
import { codeOf } from './errors.ts';

export const sleep = (ms: number): Promise<void> => new Promise((done) => { setTimeout(done, ms); });

/** Promise.all over a list, a few at a time: a process may only hold so many files open. After a failure the rest is still done, then it throws. */
export async function each<T, R>(list: readonly T[], run: (value: T) => Promise<R>, most = 16): Promise<R[]> {
  const results: R[] = new Array(list.length);
  let next = 0;
  let failure: { error: unknown } | null = null;
  const worker = async () => {
    while (next < list.length) {
      const at = next++;
      try { results[at] = await run(list[at]!); } catch (error) { failure ??= { error }; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(most, list.length) }, worker));
  if (failure) throw (failure as { error: unknown }).error;
  return results;
}

const HELD = ['EPERM', 'EBUSY', 'EACCES'];
/** ms. A new file is held the longest, and a whole folder with it, by a scanner or by OneDrive that sends it off. To read one there is no need to wait so long. */
export const SLOW = 5000;
/** On Windows a file may be held for a moment, by a virus scanner, a preview or whoever replaces it: then it is tried again, for up to a second or `ms`. */
export async function patiently<T>(run: () => Promise<T>, ms = 1000, windows = process.platform === 'win32'): Promise<T> {
  for (const end = Date.now() + ms; ;) {
    try { return await run(); } catch (error) { if (!windows || !HELD.includes(codeOf(error)) || Date.now() > end) throw error; }
    await sleep(50);
  }
}
