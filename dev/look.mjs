// Drives a headless Chrome without any package, to look at the pages and to test them.
//   node dev/look.mjs <url> <out.png> [--size 1280x800] [--dark] [--eval "js"] [--wait 500]
//   import { launch } from './look.mjs'; const page = await launch(url, { width: 1280, height: 800 });
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const CHROME = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((path) => path && existsSync(path));
const MODS = { alt: 1, ctrl: 2, meta: 4, shift: 8 };
const KEYS = { Enter: 13, Escape: 27, Tab: 9, Backspace: 8, Delete: 46, ' ': 32, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
/** A machine of GitHub has two slow cores: everything waited for may take longer there. */
export const SLOW = process.env.CI ? 4 : 1;

/** ms. Nobody waits longer for one answer. A window that nobody sees may never draw the picture it is asked for. */
const PATIENCE = 60_000;

/** The debugging line of a program, by the address it gives out. `waiting`: event name -> listener. */
export async function connect(address) {
  const socket = new WebSocket(address);
  await new Promise((done, fail) => { socket.onopen = done; socket.onerror = () => fail(new Error(`nobody answers at ${address}`)); });
  let last = 0;
  const pending = new Map(); const waiting = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) { const { done, fail } = pending.get(message.id) ?? {}; pending.delete(message.id); return message.error ? fail?.(new Error(message.error.message)) : done?.(message.result); }
    waiting.get(message.method)?.(message.params);
  };
  // Whoever still waits for an answer hears that none will come.
  socket.onclose = () => { for (const { fail } of pending.values()) fail(new Error('the program is gone')); pending.clear(); };
  const send = (method, params = {}, sessionId) => new Promise((done, fail) => {
    if (socket.readyState !== WebSocket.OPEN) { fail(new Error(`${method}: the program is gone`)); return; }
    const id = ++last;
    const late = setTimeout(() => { pending.delete(id); fail(new Error(`${method}: no answer`)); }, PATIENCE);
    const over = (then) => (value) => { clearTimeout(late); then(value); };
    pending.set(id, { done: over(done), fail: over(fail) });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });
  return { send, waiting, close: () => socket.close() };
}

/** A headless Chrome with an empty profile. */
async function startChrome() {
  if (!CHROME) throw new Error('no Chrome or Edge found, set CHROME');
  const profile = mkdtempSync(join(tmpdir(), 'look-'));
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--mute-audio', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  // A script that breaks on its way leaves no browser behind.
  process.once('exit', () => chrome.kill());
  const address = await new Promise((done, fail) => {
    let text = '';
    const late = setTimeout(() => fail(new Error('Chrome did not start')), 20000);
    chrome.stderr.on('data', (data) => { text += data; const found = /listening on (ws:\S+)/.exec(text); if (found) { clearTimeout(late); done(found[1]); } });
    chrome.on('exit', () => fail(new Error('Chrome ended')));
  });
  return {
    address,
    async end() { const ended = new Promise((done) => chrome.on('exit', done)); chrome.kill(); await Promise.race([ended, new Promise((done) => { setTimeout(done, 3000).unref(); })]); chrome.stderr.destroy(); rmSync(profile, { recursive: true, force: true, maxRetries: 12, retryDelay: 100 }); },
  };
}

/**
 * `program`: one that runs already and shows a page, e.g. { address: 'ws://…' }. Its window keeps its size, and it goes on when the page is closed. Without it: a Chrome of its own.
 * @returns a page: go, eval, until, shot, click, move, drag, wheel, pinch, key, type, files, size, theme, sleep, errors, close; send(method, params) and waiting (event name -> listener) for anything else Chrome can do
 */
export async function launch(url, { width = 1280, height = 800, scale = 1, dark = false, program } = {}) {
  const { address, end } = program ?? await startChrome();
  const { send: ask, waiting, close } = await connect(address);
  const errors = [];
  waiting.set('Runtime.exceptionThrown', ({ exceptionDetails: { exception, text } }) => { errors.push(exception?.description ?? text); });
  waiting.set('Runtime.consoleAPICalled', ({ type, args }) => { if (type === 'error') errors.push(args.map((a) => a.value ?? a.description).join(' ')); });
  // With two windows a refused write (409, 412) is an answer like any other; Chrome still calls it an error.
  waiting.set('Log.entryAdded', ({ entry }) => { if (entry.level === 'error' && !/status of (409|412)/.test(entry.text)) errors.push(`${entry.text} ${entry.url ?? ''}`); });
  const findPage = async () => (await ask('Target.getTargets')).targetInfos.find((t) => t.type === 'page');
  let found = await findPage();
  // An app opens its window a moment after its line.
  for (const end = Date.now() + 10000; !found; found = await findPage()) { if (Date.now() > end) throw new Error('the program shows no page'); await sleep(20); }
  const { sessionId } = await ask('Target.attachToTarget', { targetId: found.targetId, flatten: true });
  const send = (method, params) => ask(method, params, sessionId);
  await Promise.all(['Page', 'Runtime', 'Log', 'DOM'].map((name) => send(`${name}.enable`)));
  const mods = (names = []) => [names].flat().reduce((sum, name) => sum + MODS[name], 0);
  const mouse = (type, x, y, more = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'none', ...more });
  const page = {
    errors, sleep, send, waiting,
    size: (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: scale, mobile: false }),
    /** Things also move on a machine that has that switched off, like the ones of GitHub. */
    theme: (isDark) => send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: isDark ? 'dark' : 'light' }, { name: 'prefers-reduced-motion', value: 'no-preference' }] }),
    async go(to) { const loaded = new Promise((done) => waiting.set('Page.loadEventFired', done)); await send('Page.navigate', { url: to }); await loaded; await sleep(150); },
    /** Runs an expression in the page (await allowed) and returns its value. */
    async eval(code) {
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true, replMode: true, userGesture: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    },
    /** Waits until the expression is truthy. */
    async until(code, ms = 5000) { const end = Date.now() + ms * SLOW; for (;;) { const value = await page.eval(code); if (value) return value; if (Date.now() > end) throw new Error(`timed out: ${code}`); await sleep(50); } },
    async shot(path, clip) { const { data } = await send('Page.captureScreenshot', { format: 'png', ...(clip && { clip: { scale: 1, ...clip } }) }); writeFileSync(path, Buffer.from(data, 'base64')); return path; },
    async move(x, y, o = {}) { await mouse('mouseMoved', x, y, { modifiers: mods(o.mods), buttons: o.buttons ?? 0 }); },
    /** At a point, or in the middle of the first element a selector finds. */
    async click(x, y, o = {}) {
      if (typeof x === 'string') { const at = await page.eval(`(() => { const e = document.querySelector(${JSON.stringify(x)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`); if (!at) throw new Error(`nothing matches ${x}`); o = y ?? {}; [x, y] = at; }
      const more = { button: o.button ?? 'left', clickCount: o.count ?? 1, modifiers: mods(o.mods) };
      await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, more); await mouse('mouseReleased', x, y, more); await sleep(o.wait ?? 60);
    },
    async drag(x1, y1, x2, y2, o = {}) {
      const button = o.button ?? 'left'; const buttons = { left: 1, right: 2, middle: 4 }[button];
      await mouse('mouseMoved', x1, y1); await mouse('mousePressed', x1, y1, { button, buttons, clickCount: 1, modifiers: mods(o.mods) });
      for (let i = 1; i <= 8; i++) await mouse('mouseMoved', x1 + ((x2 - x1) * i) / 8, y1 + ((y2 - y1) * i) / 8, { button, buttons, modifiers: mods(o.mods) });
      await mouse('mouseReleased', x2, y2, { button, clickCount: 1, modifiers: mods(o.mods) }); await sleep(60);
    },
    async wheel(x, y, dx, dy, o = {}) { await mouse('mouseWheel', x, y, { deltaX: dx, deltaY: dy, modifiers: mods(o.mods) }); await sleep(60); },
    /** A trackpad pinch reaches a page as a wheel event with ctrl. */
    async pinch(x, y, dy) { await page.wheel(x, y, 0, dy, { mods: 'ctrl' }); },
    /** 'Enter', 'a', 'ArrowDown'... with mods: 'shift' | ['meta', 'shift'] */
    async key(key, o = {}) {
      const code = KEYS[key] ?? key.toUpperCase().charCodeAt(0);
      const text = key === 'Enter' ? '\r' : key.length === 1 && !mods(o.mods) ? key : undefined;
      const event = { key, code: key.length === 1 && /[a-z]/i.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : key === ' ' ? 'Space' : key, windowsVirtualKeyCode: code, modifiers: mods(o.mods) };
      await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', text, ...event });
      if (!o.hold) await send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
      await sleep(40);
    },
    async type(text) { await send('Input.insertText', { text }); await sleep(40); },
    /** Puts files into the <input type="file"> a selector finds. */
    async files(selector, paths) { const { root } = await send('DOM.getDocument'); const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector }); await send('DOM.setFileInputFiles', { nodeId, files: paths }); await sleep(60); },
    async close() { close(); await end?.(); },
  };
  if (!program) await page.size(width, height);
  await page.theme(dark);
  // The clipboard belongs to the person at this machine: what the page copies is kept in `copied` instead.
  const standIn = `window.copied = [];
    navigator.clipboard && (navigator.clipboard.writeText = async (text) => { window.copied.push(text); });
    document.execCommand = (name) => { if (name === 'copy') window.copied.push(String(getSelection())); return true; };`;
  await send('Page.addScriptToEvaluateOnNewDocument', { source: standIn });
  // The page of a program may be there already.
  await page.eval(standIn);
  if (url) await page.go(url);
  return page;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const option = (name, otherwise) => (args.includes(name) ? args[args.indexOf(name) + 1] : otherwise);
  const [width, height] = option('--size', '1280x800').split('x').map(Number);
  const page = await launch(args[0], { width, height, dark: args.includes('--dark') });
  if (args.includes('--eval')) console.log(await page.eval(option('--eval')));
  await sleep(Number(option('--wait', 300)));
  await page.shot(args[1]);
  if (page.errors.length) console.log(`errors in the page:\n${page.errors.join('\n')}`);
  await page.close();
}
