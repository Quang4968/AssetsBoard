// Turns src/ into dist/ without any package: TypeScript types are stripped by Node itself.
// --dev also builds dev/web/ into dist/web/dev/ (pages to look at the screens alone).
import { stripTypeScriptTypes } from 'node:module';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { pack } from './connector/pack.mjs';

process.removeAllListeners('warning'); // stripTypeScriptTypes is still marked experimental
const root = import.meta.dirname;
const args = process.argv.slice(2);
const out = args.includes('--out') ? args[args.indexOf('--out') + 1] : join(root, 'dist');
const { version, reports, updates } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

/** `./a.ts` in an import becomes `./a.js`, the name the file has in dist/. */
const imports = (code) => code.replace(/(\bfrom\s*|\bimport\s*\(?\s*|new URL\(\s*)(['"])(\.{1,2}\/[^'"]+)\.ts\2/g, '$1$2$3.js$2');

function isBuild(folder) {
  try { return JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')).name === 'asset-board' && !existsSync(join(folder, 'src')); } catch { return false; }
}

let count = 0;
function part(from, to, fix = (code) => code) {
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const source = join(from, entry.name);
    const target = join(to, relative(from, source));
    if (entry.isDirectory()) { part(source, target, fix); continue; }
    if (entry.name.startsWith('.')) continue;
    mkdirSync(dirname(target), { recursive: true });
    if (source.endsWith('.ts')) writeFileSync(target.replace(/\.ts$/, '.js'), fix(imports(stripTypeScriptTypes(readFileSync(source, 'utf8'), { mode: 'strip' }))));
    else cpSync(source, target);
    count++;
  }
}

if (existsSync(out) && readdirSync(out).length && !isBuild(out)) {
  console.error(`${out} is not an earlier build of asset-board, so it is not emptied. Choose another folder.`);
  process.exit(1);
}
rmSync(out, { recursive: true, force: true, maxRetries: 5 });
// First, so that a build that breaks off halfway is still known as one.
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'package.json'), `${JSON.stringify({ name: 'asset-board', version, private: true, type: 'module', engines: { node: '>=22' }, reports, updates }, null, 2)}\n`);
for (const name of ['shared', 'core', 'server', 'web']) part(join(root, 'src', name), join(out, name));
mkdirSync(join(out, 'connector'));
writeFileSync(join(out, 'connector/Asset-Board.mcpb'), pack());
if (args.includes('--dev')) part(join(root, 'dev/web'), join(out, 'web/dev'), (code) => code.replaceAll("'../../src/", "'../../"));
console.log(`built ${count} files into ${relative(root, out) || out}/`);
