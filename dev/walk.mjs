// What the walks share: an empty project, the real server, pages in a headless Chrome, and what the files on the disk say.
//   <Asset Board.app> the packed app, or the Asset Board.exe of an installed one, only for flow-app.mjs
//   --dist <folder>   the build to walk through, with its dev pages or without (dist/)
//   --shots <folder>  a picture of the page after each step
//   --keep            leaves the project where it is
//   --go-on           goes on after a step that failed
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { EYES, hands } from './hands.mjs';
import { launch, SLOW } from './look.mjs';

export { LOCK } from '../src/server/lock.ts';

const [text, flag] = [{ type: 'string' }, { type: 'boolean' }];
const { values: options, positionals: [app] } = parseArgs({ allowPositionals: true, options: { dist: text, shots: text, keep: flag, 'go-on': flag } });
/** The packed app that was named, if any. It brings its own build along. */
export const packed = app && resolve(app);
const dist = resolve(options.dist ?? (packed ? join(packed, packed.endsWith('.exe') ? '../resources/app/board' : 'Contents/Resources/app/board') : join(import.meta.dirname, '../dist')));
if (!existsSync(join(dist, 'server/server.js'))) { console.error(`nothing is built in ${dist}, run: node ${packed ? 'desktop/mac.mjs --app --out <folder>' : 'build.mjs'}`); process.exit(2); }
const { startServer } = await import(pathToFileURL(join(dist, 'server/server.js')).href);

export const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
export const files = (path) => (existsSync(path) ? readdirSync(path).filter((name) => !name.startsWith('.')).sort() : []);
/** Longest side of a PNG file, in px. */
export const longest = (path) => { const data = readFileSync(path); return Math.max(data.readUInt32BE(16), data.readUInt32BE(20)); };
export const check = (is, what) => { if (!is) throw new Error(what); };
/** Of two long lists or objects only what is not the same. */
function apart(a, b) {
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || JSON.stringify(b).length < 200) return [a, b];
  const names = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((name) => JSON.stringify(a[name]) !== JSON.stringify(b[name]));
  return [a, b].map((one) => Object.fromEntries(names.map((name) => [name, one[name]])));
}
function differ(a, b, what) {
  const [found, wanted] = apart(a, b).map((one) => JSON.stringify(one));
  return `${what}\n    expected ${wanted}\n    found    ${found}`;
}
export const same = (a, b, what) => check(JSON.stringify(a) === JSON.stringify(b), differ(a, b, what));
/** Whether two points are at most so far apart, in each direction. */
export const near = (a, b, most) => a.every((n, i) => Math.abs(n - b[i]) <= most);
/** Cells the way Google Sheets copies them. */
export const table = (rows) => rows.map((row) => row.map((cell) => (/[\n\t"]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell)).join('\t')).join('\n');

export async function begin(name) {
  const work = mkdtempSync(join(tmpdir(), `asset-board-${name}-`));
  const shots = options.shots ? resolve(options.shots) : work;
  const project = join(work, 'Game thử'); // a space and an accent, like real folders
  for (const folder of [project, shots]) mkdirSync(folder, { recursive: true });
  const servers = [];
  const pages = [];
  let count = 0;
  let failures = 0;

  const w = {
    work,
    /** The folder that all of these look into. An app can go on to another one. */
    project,
    home: (...parts) => join(w.project, 'asset-board', ...parts),
    board: (slug, ...parts) => w.home('boards', slug, ...parts),
    /** The items of a board as they are on the disk, from the top of the list. */
    items: (slug) => files(w.board(slug, 'items')).map((file) => json(w.board(slug, 'items', file))).sort((a, b) => (a.rank < b.rank ? -1 : 1)),
    variants: (slug) => w.items(slug).flatMap((item) => item.variants),
    item: (slug, called) => w.items(slug).find((item) => item.name === called),
    /** Where each picture lies on the canvas, by its id. Of those that are only expected as well. */
    places(slug) {
      const file = w.board(slug, 'layout.json');
      return existsSync(file) ? Object.fromEntries(Object.entries(json(file).places).sort(([a], [b]) => (a < b ? -1 : 1))) : {};
    },
    /** The n-th request of a board, with the text for the agent as `text`. */
    request(slug, n) {
      const start = `R${String(n).padStart(3, '0')}`;
      const file = files(w.board(slug, 'requests')).find((one) => one.startsWith(start) && one.endsWith('.json'));
      return file ? { ...json(w.board(slug, 'requests', file)), text: readFileSync(w.board(slug, 'requests', file.replace('.json', '.md')), 'utf8') } : null;
    },
    /** The PNG files of an export. */
    exported: (slug) => files(w.home('exports', slug)).filter((file) => file.endsWith('.png')),

    async serve(more = {}) { const server = await startServer({ project, ...more }); servers.push(server); return server; },
    async open(server, start = { theme: 'light' }, size = { width: 1440, height: 900 }) {
      const page = await w.take(await launch(null, size));
      await page.go(server.address(start));
      return page;
    },
    /** Gives a page eyes and hands, and takes it along from step to step. */
    async take(bare) {
      const page = hands(bare);
      pages.push(page);
      await page.send('Page.addScriptToEvaluateOnNewDocument', { source: EYES });
      await page.eval(EYES);
      return page;
    },
    async close(page) { pages.splice(pages.indexOf(page), 1); failures += page.errors.length ? complain(page) : 0; await page.close(); },

    /** Waits for something, and returns it. */
    async until(is, what, ms = 8000) {
      for (const end = Date.now() + ms * SLOW; ;) {
        const value = await is();
        if (value) return value;
        if (Date.now() > end) throw new Error(`waited in vain for: ${what}`);
        await new Promise((done) => { setTimeout(done, 40); });
      }
    },
    /** Waits until `get` gives just this. Otherwise it says what was there in its place. */
    async becomes(get, want, what, ms) {
      let found;
      const isSo = async () => { found = await get(); return JSON.stringify(found) === JSON.stringify(want); };
      await w.until(isSo, what, ms).catch(() => { throw new Error(differ(found, want, what)); });
    },

    /** Each of these pictures lies where `places` says, on the disk and on the canvas of a page. */
    async lieAt(page, slug, places, when) {
      const those = (all) => Object.fromEntries(Object.keys(places).map((id) => [id, all[id]]));
      await w.becomes(() => those(w.places(slug)), places, `places on the disk ${when}`);
      const seen = async () => those(Object.fromEntries((await page.tiles()).map(({ id, at }) => [id, at])));
      await w.becomes(seen, places, `places on the canvas ${when}`);
    },

    async step(what, act) {
      const at = `${name} ${String(++count).padStart(2, '0')}`;
      const file = (more = '') => join(shots, `${at.replace(' ', '-')}${more}.png`);
      const start = Date.now();
      try { await act(); } catch (error) {
        failures++;
        const [line = ''] = /flow[\w-]*\.mjs:\d+/.exec(error.stack) ?? [];
        console.error(`✗ ${at}. ${what}\n  ${error.message}\n  in ${line}`);
        for (const [i, page] of pages.entries()) {
          console.error(`  page ${i + 1}: ${await page.shot(file(`-failed-${i + 1}`)).catch(({ message }) => message)}`);
          const said = await page.texts('.notice, .strip').catch(() => []);
          if (said.length) console.error(`    it says: ${said.join(' | ')}`);
          if (page.errors.length) complain(page);
        }
        if (!options['go-on']) await w.end();
        return;
      }
      if (options.shots) await pages.at(-1)?.shot(file()).catch(({ message }) => console.log(`  ${message}`));
      console.log(`✓ ${at}. ${what} (${Date.now() - start} ms)`);
    },
    async end() {
      for (const page of pages) if (page.errors.length) failures += complain(page);
      for (const page of pages) await page.close();
      for (const server of servers) await server.stop();
      if (failures || options.keep) console.log(`files kept in ${work}`); else rmSync(work, { recursive: true, force: true, maxRetries: 12, retryDelay: 100 });
      console.log(failures ? `${name}: ${failures} thing(s) went wrong` : `${name}: all of it works`);
      process.exit(failures ? 1 : 0);
    },
  };
  /** Errors that nobody saw count as well. */
  const complain = (page) => { console.error(`  errors in the page: ${page.errors.splice(0).join(' | ')}`); return 1; };
  return w;
}
