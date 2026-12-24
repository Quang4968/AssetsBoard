/** Single pictures that a person saved as files, to send them to somebody or to go on with them in another program. */
import { oneName } from '../core/ids.ts';
import { HOME } from '../shared/types.ts';
import type { Disk } from './disk.ts';

/** What is there is never written over: it may have been worked on. The same picture saved twice is one file. */
export async function saveSingle(disk: Disk, slug: string, file: string, png: Buffer): Promise<{ file: string; path: string }> {
  await disk.ignoreNew();
  const there = (await disk.list('png', slug)).map(({ name }) => name);
  for (let n = 1; ; n++) {
    const name = n > 1 ? file.replace(/(?=\.png$)/i, ` (${n})`) : file;
    const old = there.find((one) => oneName(one) === oneName(name));
    if (!old) await disk.write(['png', slug, name], png);
    else if (!(await disk.read(['png', slug, old], Infinity))?.equals(png)) continue;
    return { file: old ?? name, path: [HOME, 'png', slug, old ?? name].join('/') };
  }
}
