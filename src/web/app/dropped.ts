/** The files a person drops or chooses, with those in folders, and what each of them is called in a library. */
import { nameFor } from '../../core/library.ts';

/** `name`: see Sample in shared/types.ts. */
export interface Brought { file: File; name: string }

/** What a picture can be. Beside it lie others that nobody means, like the .meta files of Unity. */
const PICTURES = /\.(?:png|jpe?g|webp|gif|bmp|avif)$/i;
export const isImage = ({ name, type }: File): boolean => PICTURES.test(name) || (!/\.\w+$/.test(name) && type.startsWith('image/'));

/** Whether a folder is among what is dropped. While it is still held over the page nobody can tell. */
export const hasFolder = ({ items }: Pick<DataTransfer, 'items'>): boolean => [...items].some((one) => one.webkitGetAsEntry?.()?.isDirectory);

/** Of files that were chosen. The browser says where each of them lay when it was a whole folder. */
export const named = (files: Iterable<File>): Brought[] => [...files].map((file) => ({ file, name: nameFor(file.webkitRelativePath || file.name) }));

/** Everything that is dropped, folders with all that is in them. What cannot be read, e.g. a folder that is gone meanwhile, is left out. */
export async function filesIn(data: Pick<DataTransfer, 'items' | 'files'>): Promise<Brought[]> {
  // Once the page has waited for anything the browser hands out nothing more.
  const entries = [...data.items].flatMap((one) => (one.kind === 'file' ? [one.webkitGetAsEntry?.() ?? null] : []));
  const plain = [...data.files];
  if (!entries.length || entries.includes(null)) return named(plain);
  const found: Brought[] = [];
  const walk = async (entry: FileSystemEntry): Promise<void> => {
    if (entry.name.startsWith('.')) return;
    if (entry.isDirectory) { for (const one of await inside(entry as FileSystemDirectoryEntry)) await walk(one); return; }
    const file = await new Promise<File | null>((done) => { (entry as FileSystemFileEntry).file(done, () => done(null)); });
    if (file) found.push({ file, name: nameFor(entry.fullPath) });
  };
  for (const entry of entries) await walk(entry!);
  return found;
}

/** All that lies in a folder. The browser hands out a hundred at a time. */
async function inside(folder: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = folder.createReader();
  const all: FileSystemEntry[] = [];
  for (;;) {
    const some = await new Promise<FileSystemEntry[]>((done) => { reader.readEntries(done, () => done([])); });
    if (!some.length) return all;
    all.push(...some);
  }
}
