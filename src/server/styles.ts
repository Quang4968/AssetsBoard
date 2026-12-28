/** Style sets as files: `styles/<id>/style.json` with its library beside it in `library.json`, and the pictures of both in `refs/`. */
import { oneName } from '../core/ids.ts';
import type { Id, Library, Project, StyleSet } from '../shared/types.ts';
import type { Disk } from './disk.ts';
import { answerTo, Refusal } from './errors.ts';
import { LIBRARY, STYLE, type Json } from './json.ts';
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
  /** The libraries that can be read, of those styles that have one, and the styles where it cannot be. */
  libraries(versions: Versions): Promise<Pick<Project, 'libraries' | 'unread'>>;
  /** Refuses (404) when there is no such style. */
  saveLibrary(page: string, library: Library): Promise<void>;
  /** See Project.lost. `along`: those that requests name, see boards.ts. */
  lost(styles: readonly StyleSet[], libraries: readonly Library[], along: ReadonlySet<string>): Promise<Project['lost']>;
}

/** Of a library. The board that uses its style reads it too, see boards.ts. */
export const libraryPlace = (id: Id): string[] => ['styles', id, 'library.json'];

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
    async libraries(versions) {
      const unread: Id[] = [];
      const found = await each(await ids(), async (id) => {
        const file = await json.read(libraryPlace(id), LIBRARY).catch((error) => { log(`library ${id}: ${answerTo(error).sentence}`); unread.push(id); return null; });
        if (!file) return null;
        versions.set(libraryPlace(id).join('/'), file.version);
        // The folder says whose it is, also when somebody has copied it and gave only the style another id.
        return { ...file.value, id };
      });
      return { libraries: found.filter((library) => library !== null).sort((a, b) => (a.id < b.id ? -1 : 1)), unread: unread.sort() };
    },
    async saveLibrary(page, library) {
      if (!(await disk.find(place(library.id)))) throw new Refusal(404, 'Không thấy bộ phong cách này nữa. Hãy đóng Asset Board rồi mở lại.');
      await json.write(page, libraryPlace(library.id), LIBRARY, library);
    },
    async lost(styles, libraries, along) {
      const found = await each([...styles], async ({ id, refs }): Promise<[Id, string[]]> => {
        const library = libraries.find((one) => one.id === id);
        const named = [...new Set([...refs, ...library?.pictures.map(({ file }) => file) ?? [], ...Object.values(library?.base ?? {}),
          ...[...along].flatMap((place) => (place.startsWith(`${id}/`) ? [place.slice(id.length + 1)] : []))])];
        if (!named.length) return [id, []];
        // A folder that cannot be looked into for now says nothing about what is in it.
        const names = await disk.names('styles', id, 'refs').catch((error) => { log(`refs ${id}: ${answerTo(error).sentence}`); return null; });
        const there = new Set(names?.map(oneName));
        return [id, names ? named.filter((file) => !there.has(oneName(file))).sort() : []];
      });
      return Object.fromEntries(found.filter(([, files]) => files.length));
    },
  };
}
