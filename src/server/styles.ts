/** Style sets as files: `styles/<id>/style.json` with its reference pictures beside it in `refs/`. */
import type { Id, StyleSet } from '../shared/types.ts';
import type { Disk } from './disk.ts';
import { answerTo } from './errors.ts';
import { STYLE, type Json } from './json.ts';
import type { Versions } from './seen.ts';
import { each } from './tasks.ts';

export interface Styles {
  /** Folders of styles, readable or not. */
  ids(): Promise<Id[]>;
  /** Those that can be read, by name. Takes note of their files in `versions`. */
  list(versions: Versions): Promise<StyleSet[]>;
  has(id: Id): Promise<boolean>;
  /** `page`: the one that changes it. */
  save(page: string, style: StyleSet): Promise<void>;
}

export function createStyles(disk: Disk, json: Json, log: (line: string) => void): Styles {
  const place = (id: Id) => ['styles', id, 'style.json'];
  const ids = async () => (await disk.list('styles')).filter((entry) => entry.isFolder).map(({ name }) => name);
  return {
    ids,
    async list(versions) {
      const found = await each(await ids(), async (id) => {
        // The board that uses an unreadable style tells the person about it.
        const file = await json.read(place(id), STYLE).catch((error) => { log(`style ${id}: ${answerTo(error).sentence}`); return null; });
        if (file?.value.id !== id) return null;
        versions.set(place(id).join('/'), file.version);
        return file.value;
      });
      return found.filter((style) => style !== null).sort((a, b) => a.name.localeCompare(b.name, 'vi') || (a.id < b.id ? -1 : 1));
    },
    has: async (id) => (await disk.find(place(id))) !== null,
    save: (page, style) => json.write(page, place(style.id), STYLE, style),
  };
}
