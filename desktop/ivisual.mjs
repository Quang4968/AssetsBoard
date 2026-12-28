/**
 * Packs the module for iVisual into release/Asset-Board-<version>-ivisual.zip: node desktop/ivisual.mjs [--out <folder>]. In it lie asset-board/, which goes into their app as
 * it is, and tich-hop.md, which says how, with the two documents that it speaks of. The same sources give the same bytes with the same Node (another one may squeeze them in
 * another way), by that release.mjs knows whether it is of this version.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { zip } from '../connector/pack.mjs';

const ROOT = join(import.meta.dirname, '..');
export const packageOf = (version) => `Asset-Board-${version}-ivisual.zip`;
const GUIDES = ['tich-hop.md', 'nho-ai-viet.md', 'gui-ve-drive.md'];

/** `board`: a build of what lies in `root`. */
export function moduleOf(board, root = ROOT) {
  const names = readdirSync(board, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => relative(board, join(entry.parentPath, entry.name))).sort();
  // Whoever gets this may have no way into the repository, so what lies only there is named without a link.
  const guides = GUIDES.map((name) => ({ name, data: Buffer.from(readFileSync(join(root, 'docs', name), 'utf8').replace(/\[([^\]]+)\]\(\.\.\/[^)]*\)/g, '$1')) }));
  return zip([...guides, ...names.map((name) => ({ name: `asset-board/${name.split(sep).join('/')}`, data: readFileSync(join(board, name)) }))]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const { values } = parseArgs({ options: { out: { type: 'string' } } });
  const out = resolve(values.out ?? join(ROOT, 'release'));
  const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  // Not dist/: a board may be running from there.
  const work = mkdtempSync(join(tmpdir(), 'asset-board-ivisual-'));
  try {
    execFileSync(process.execPath, [join(ROOT, 'build.mjs'), '--out', join(work, 'board')], { stdio: ['ignore', 'ignore', 'inherit'] });
    const packed = moduleOf(join(work, 'board'));
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, packageOf(version)), packed);
    console.log(`${join(out, packageOf(version))} (${(packed.length / 1_000_000).toFixed(1)} MB)`);
  } finally { rmSync(work, { recursive: true, force: true }); }
}
