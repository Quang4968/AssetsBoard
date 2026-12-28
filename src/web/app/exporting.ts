/** Writes the settled pictures to the export folder. */
import { originOf, planExport } from '../../core/export.ts';
import { newId, oneName } from '../../core/ids.ts';
import { HOME } from '../../shared/types.ts';
import type { Api, BoardFull, ExportLine, ExportPlan, ExportResult, OverviewEntry, Pictures, Store } from '../../shared/types.ts';
import type { Restoring } from './restoring.ts';
import { NO_BOARD, refusal, sentence, type State } from './state.ts';

const AT_ONCE = 3;

export type Exporting = Pick<Store, 'planExport' | 'runExport' | 'dropOldExports'>;

export function createExporting({ state, api, pictures, read }: { state: State; api: Api; pictures: Pictures; read: Restoring['read'] }): Exporting {
  /** The board of the last export: its old files are the ones the person was shown, also when another board is open by now. */
  let last = '';
  /** Files that somebody had changed, by board, that went to the trash and of which nobody was told yet: an export can break off behind them. */
  const untold = new Map<string, Set<string>>();

  function plan(): ExportPlan {
    const { open } = state.get();
    return open ? planExport(open) : { lines: [], problems: [{ text: NO_BOARD, itemId: null }], hints: [] };
  }

  async function run(onStep: (done: number, all: number) => void): Promise<ExportResult> {
    // The board as it is now: what the person changes meanwhile belongs to the next export.
    const open = state.demand();
    const { slug, board, items } = open;
    const { lines, problems } = planExport(open);
    if (problems.length) throw refusal(problems[0]!.text);
    const { square, margin, overview } = board.export;
    const share = square ? 1 - (2 * margin) / 100 : 1;
    const entries: OverviewEntry[] = [];
    let next = 0;
    let done = 0;
    let written = 0;
    const byHand = new Set<string>();
    const replaced = untold.get(slug) ?? new Set<string>();
    untold.set(slug, replaced);
    let failed = false;

    async function put(line: ExportLine, at: number): Promise<void> {
      const { variant, label } = subject(items, lines, line);
      try {
        const png = await read(slug, variant, 'xuất');
        const picture = await pictures.exportPicture(png, { size: line.size, square, margin });
        const { changed, kept, moved } = await api.putExport(slug, line.file, picture, originOf(line, board.export));
        if (kept) byHand.add(line.file); else if (changed) written++;
        if (moved) replaced.add(line.file);
        // The thing as large as it is in the file, without the border of its square: the overview compares the things.
        const scale = Math.min(1, (line.longest * share) / Math.max(variant.width, variant.height));
        if (overview) entries[at] = { png, label, width: Math.round(variant.width * scale), height: Math.round(variant.height * scale) };
      } catch (error) { throw refusal(`Chưa xuất xong, dừng ở ${line.file} (${label}). ${sentence(error)}`, error); }
    }
    async function worker(): Promise<void> {
      while (next < lines.length && !failed) {
        const at = next++;
        try { await put(lines[at]!, at); if (!failed) onStep(++done, lines.length); } catch (error) { failed = true; throw error; }
      }
    }
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
    const mine = lines.map(({ file }) => file);
    if (overview) {
      const file = `tong-quan-${slug}.png`;
      // Its origin is another one each time: whatever happened to the old one, this one is written.
      const { moved } = await api.putExport(slug, file, await pictures.overview(entries, board.name), newId());
      if (moved) replaced.add(file);
      mine.push(file);
    }
    last = slug;
    const known = new Set(mine.map(oneName));
    const old = (await api.exported(slug)).filter((file) => !known.has(oneName(file)));
    const kept = lines.map(({ file }) => file).filter((file) => byHand.has(file));
    untold.delete(slug);
    return { written, same: lines.length - written - kept.length, folder: `${HOME}/exports/${slug}`, kept, moved: [...replaced].sort(), old };
  }

  return {
    planExport: plan, runExport: run,
    async dropOldExports(files) {
      state.demand();
      for (const file of files) await api.dropExport(last, file);
    },
  };
}

/** The picture of a line, and what the overview calls it: numbered when the item has several. */
function subject(items: BoardFull['items'], lines: ExportLine[], line: ExportLine) {
  const item = items.find(({ id }) => id === line.itemId)!;
  const mine = lines.filter(({ itemId }) => itemId === line.itemId);
  const name = item.name || item.code;
  return { variant: item.variants.find(({ id }) => id === line.variantId)!, label: mine.length > 1 ? `${name} (${mine.indexOf(line) + 1})` : name };
}
