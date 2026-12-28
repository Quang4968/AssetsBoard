/** What this program keeps for itself, outside of the project: only the person at this machine can read it. */
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { patiently } from './tasks.ts';

/** Whole or not at all, also when the program ends in the middle of it. */
export async function writeOwn(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(`${path}.tmp`, text, { mode: 0o600 });
  await patiently(() => rename(`${path}.tmp`, path));
}
