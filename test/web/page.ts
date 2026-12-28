/**
 * The whole page in a real browser, on the project in memory of dev/web: what only presses, drags, keys and the size of a window can show.
 * Skipped where there is no Chrome.
 */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

export const root = join(import.meta.dirname, '../..');
/** Where the page comes from. What lies in there has an address below that of the page. */
export const dist = mkdtempSync(join(tmpdir(), 'asset-board-page-'));
execFileSync(process.execPath, [join(root, 'build.mjs'), '--dev', '--out', dist]);
const server = spawn(process.execPath, [join(root, 'dev/serve.mjs'), '0'], { env: { ...process.env, DIST: dist }, stdio: ['ignore', 'pipe', 'inherit'] });
const address = String((await once(server.stdout, 'data'))[0]).trim();
const { launch } = await import(new URL('../../dev/look.mjs', import.meta.url).href);
export const page = await launch(undefined, { width: 1440, height: 900 }).catch((error: Error) => { console.log(error.message); return null; });
// A page that is left while something is still to be saved asks whether it may go, and nothing goes on until somebody answers.
page?.waiting.set('Page.javascriptDialogOpening', () => void page.send('Page.handleJavaScriptDialog', { accept: true }));
after(async () => { server.kill(); await page?.close(); rmSync(dist, { recursive: true, force: true, maxRetries: 12 }); });

export const js = <T>(code: string): Promise<T> => page.eval(code);
/** Waits until it is so: much is drawn with the next frame. */
export const see = (code: string, what: string, ms = 5000) => page.until(code, ms).catch(() => assert.fail(`${what}, never true: ${code}`));

/** Opens the page anew. `query`: see dev/web/screens.ts, e.g. `board=empty` or `items=300&reading`. */
export async function open(query = '', [width, height] = [1440, 900]): Promise<void> {
  await page.size(width, height);
  // Otherwise it opens the board of the test before, the way that one was looked at.
  await js(`history.replaceState(null, ''); try { localStorage.clear(); } catch { /* the first page has no address and no storage */ }`);
  await page.go(`${address}?${query}`);
  await see('window.ready === true', 'the page is there', 20_000);
}
/** A test that fails too when something went wrong inside the page. */
export const act = (name: string, run: () => Promise<void>) => test(name, { skip: !page }, async () => {
  page.errors.length = 0;
  await run();
  assert.deepEqual(page.errors, []);
});

type Point = [x: number, y: number];
export const rectOf = (at: string) => `document.querySelector(${JSON.stringify(at)}).getBoundingClientRect()`;
export const middle = (at: string) => js<Point>(`(() => { const r = ${rectOf(at)}; return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
export const click = async (at: string, more = {}) => { await page.click(...await middle(at), more); };
export const tile = (id: string) => `.tile[data-id="${id}"]`;
/** What of all these can be seen, as code for the page. */
export const visible = (at: string) => `[...document.querySelectorAll(${JSON.stringify(at)})].filter((one) => one.checkVisibility())`;
/** The words of what can be seen, one text for each element. */
export async function words(at: string): Promise<string[]> {
  // What the browser has put off drawing has no words yet, like the rows of a long list on a busy machine.
  await js('await new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); })');
  return js(`${visible(at)}.map((one) => one.innerText.replace(/\\s+/g, ' ').trim())`);
}
/** Clicks the button with these words or this name. */
export async function press(label: string, within = 'body'): Promise<void> {
  const button = `${visible(`${within} button`)}.find((one) => !one.disabled && [one.innerText.trim(), one.getAttribute('aria-label'), one.title].includes(${JSON.stringify(label)}))`;
  await see(`Boolean(${button})`, `a button “${label}” in ${within}`);
  await page.click(...await js<Point>(`(() => { const one = ${button}; one.scrollIntoView({ block: 'nearest' }); const r = one.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`));
}
/** What the last notice says. */
export const said = () => js<string>('store.get().notices.at(-1)?.text');
