/** What the app remembers from one start to the next: the folders that were open, and where its window was. */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** So many folders stand in the menu. */
const MOST = 8;

export function openSettings(file) {
  let { folders, window } = read(file);

  function write(next) {
    ({ folders, window } = { folders, window, ...next });
    // Not worth an error: the next start only does not know it.
    try {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(`${file}.tmp`, JSON.stringify({ folders, window }, null, 2));
      renameSync(`${file}.tmp`, file);
    } catch { /* a full disk, or no right to write there */ }
  }

  return {
    /** The last one first. */
    recent: () => folders,
    window: () => window,
    open(folder) { write({ folders: [folder, ...folders.filter((one) => one !== folder)].slice(0, MOST) }); },
    forget(folder) { write({ folders: folders.filter((one) => one !== folder) }); },
    keepWindow(place) { write({ window: place }); },
  };
}

/** A file that is missing or spoilt is like a first start. */
function read(file) {
  try {
    const { folders, window } = JSON.parse(readFileSync(file, 'utf8'));
    const { x, y, width, height } = window?.bounds ?? {};
    const isPlace = [x, y, width, height].every(Number.isFinite);
    return { folders: Array.isArray(folders) ? folders.filter((one) => typeof one === 'string') : [], window: isPlace ? window : null };
  } catch { return { folders: [], window: null }; }
}
