// The packed app the way a person has it: its very first start, a whole job, the menu, another folder, quitting in the middle of something, and
// the starts after that. Looks at the files on the disk and at the log of the app.
//   npm run flow:mac, or: node dev/flow-app.mjs <path of Asset Board.app, on Windows of Asset Board.exe> [--shots <folder>] [--keep] [--go-on]
// Nobody sees it: its window stays hidden, it has a home folder and settings of its own, so no skill or note of a real person is
// ever read, and whatever it would ask a person or put on the screen goes to stand-ins in its main process. ChatGPT is dev/fake-codex.mjs, Gemini is
// played here, its program is dev/fake-agy.mjs, the sheet of whoever makes this app is dev/fake-drive.mjs, and the place its new versions come from is
// dev/fake-updates.mjs. On a Mac a copy of the app replaces itself in the end; the one in the Applications folder of this machine is never touched.
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { answer } from './fake-agent.mjs';
import { connect as connectClaude } from './fake-claude.mjs';
import { fakeDrive } from './fake-drive.mjs';
import { fakeGoogle, programFor } from './fake-google.mjs';
import { aboutOf, fakeUpdates, newKeys, signed } from './fake-updates.mjs';
import { COMMAND } from './hands.mjs';
import { connect, launch, SLOW } from './look.mjs';
import { encodePng } from './png.mjs';
import { begin, check, files, LOCK, packed, same, table } from './walk.mjs';

if (!packed) { console.error('usage: node dev/flow-app.mjs <Asset Board.app or .exe> [--shots <folder>] [--keep] [--go-on]'); process.exit(2); }

/** ms, three times what all of it takes on a busy machine. An app that hangs answers nothing any more, and nobody would hear that it failed. */
const LIMIT = 420_000 * SLOW;
setTimeout(() => { console.error(`✗ app: not at its end after ${LIMIT / 1000} s`); process.exit(1); }, LIMIT).unref();

const NAME = 'Asset Board';
const isWindows = process.platform === 'win32';
const w = await begin('app');
const [home, data] = ['home', 'data'].map((name) => join(w.work, name));
for (const folder of [home, data]) mkdirSync(folder);
/** The folder the app makes for itself, and the one of a game. Each has a board with pictures. */
const [own, game] = [join(home, NAME), w.project];
const [toys, kitchen] = ['do-choi', 'nha-bep'];
/** A question with two ways out. Windows has them the other way round, see ask() in desktop/main.mjs. */
const asks = (question) => ['asks', question, ...(isWindows ? ['Vẫn đóng', 'Quay lại'] : ['Quay lại', 'Vẫn đóng'])];
const UNSAVED = asks('Còn thay đổi chưa lưu');

const scenario = join(w.work, 'scenario.json');
const codex = [process.execPath, join(import.meta.dirname, 'fake-codex.mjs'), scenario];
const behave = (how) => writeFileSync(scenario, JSON.stringify(how));
behave({});

const drive = await fakeDrive();
/** What has come into the sheet so far, as "Việc: Món". */
const told = () => drive.rows('Quyết định').map((row) => (row['Món'] ? `${row['Việc']}: ${row['Món']}` : row['Việc']));

/** Where new versions come from. The one that runs is the newest, until the last steps. */
const updates = await fakeUpdates();
const signer = newKeys();
const offer = (version, file, change) => { updates.latest = signed(aboutOf(version, file, change), signer.privateKey); };
/** The app that is started, and what else it is told. */
let program = packed;
let more = [];
const versionOf = (app) => JSON.parse(readFileSync(join(app, isWindows ? '../resources/app/package.json' : 'Contents/Resources/app/package.json'), 'utf8')).version;
offer(versionOf(packed), Buffer.from('the one that runs'));

const KEY = 'AIzaSy-key-of-the-app-0123456789xyz7';
/** Where the program of Google lies that asks Gemini without a key. Its scenario is never written, so all goes well with it. */
const google = fakeGoogle({ program: programFor(join(w.work, 'agy.json')) });
const HOSTS = { registry: 'cdn.agentclientprotocol.com', 'antigravity-public': 'storage.googleapis.com' };
/** Google. Gemini knows one key, and adds something to the words of the person. */
const gemini = createServer(async (request, response) => {
  const host = HOSTS[request.url.split('/')[1]];
  if (host) {
    const { status, headers, body: file } = await google.fetch(`https://${host}${request.url}`);
    Readable.fromWeb(file).pipe(response.writeHead(status, Object.fromEntries(headers)));
    return;
  }
  let body = '';
  for await (const part of request) body += part;
  const say = (status, json) => response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(json));
  if (request.headers['x-goog-api-key'] !== KEY) { say(401, {}); return; }
  if (!body) { say(200, { models: [] }); return; }
  const [, words] = /The words of the artist:\n([^]*)$/.exec(JSON.parse(body).input[0].text);
  say(200, { status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify({ text: `${words.trim()}, vải nhung` }) }] }] });
});
await new Promise((done) => { gemini.listen(0, '127.0.0.1', done); });
const web = `http://127.0.0.1:${gemini.address().port}`;

// ---------------------------------------------------------------- the app

const ELECTRON = `process.getBuiltinModule('node:module').createRequire('/')('electron')`;

/** Runs in the main process. Whatever would come up on the screen becomes a line in a file, which is still there when the app is not. */
function standIn({ app, BrowserWindow, dialog, Menu, net, session, shell }, path, answers, web) {
  const { appendFileSync } = process.getBuiltinModule('node:fs');
  const note = (...what) => appendFileSync(path, `${JSON.stringify(what)}\n`);
  globalThis.answers = answers;
  // The page keeps its key to itself. Whoever wants to ask the server something here needs it too.
  void app.whenReady().then(() => session.defaultSession.webRequest.onBeforeSendHeaders(({ requestHeaders: { Authorization } }, go) => { globalThis.key = Authorization ?? globalThis.key; go({}); }));
  dialog.showMessageBox = async (...given) => {
    const { message, buttons, cancelId = 0 } = given.at(-1);
    note('asks', message, ...buttons);
    const at = buttons.indexOf(answers.shift());
    return { response: at < 0 ? cancelId : at };
  };
  dialog.showOpenDialog = async (...given) => {
    note('asks for a folder, first', given.at(-1).defaultPath ?? '');
    const folder = answers.shift();
    return { canceled: !folder, filePaths: folder ? [folder] : [] };
  };
  dialog.showErrorBox = (title, text) => note('fails', title, text);
  shell.openPath = async (folder) => { note('opens', folder); return ''; };
  shell.openExternal = async (address) => { note('opens in the browser', new URL(address).host); };
  // The way of the browser to the web, only not to Google. Anywhere else but on this machine it does not lead at all.
  const hosts = /^https:\/\/(?:generativelanguage\.googleapis\.com|storage\.googleapis\.com|cdn\.agentclientprotocol\.com)(?=\/)/;
  const { fetch } = net;
  net.fetch = async (address, more) => {
    const to = String(address).replace(hosts, web);
    if (new URL(to).hostname !== '127.0.0.1') { note('wants to go to', new URL(to).host); throw new Error('no way out of the walk'); }
    return fetch.call(net, to, more);
  };
  app.showAboutPanel = () => note('tells about itself');
  BrowserWindow.prototype.setFullScreen = (isFull) => note('full screen', isFull);
  Menu.prototype.popup = function popup() { note('menu', ...this.items.filter(({ visible, type }) => visible && type !== 'separator').map(({ label }) => label)); };
}

const notes = join(w.work, 'notes.txt');
let known = 0;
/** What the app asked and opened since the last time is just this. */
async function noted(want, what, ms) {
  const all = () => (existsSync(notes) ? readFileSync(notes, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : []);
  await w.becomes(() => all().slice(known), want, what, ms);
  known += want.length;
}

/** A walk that breaks on its way leaves no app behind, also not the one that macOS has opened for another. */
const ours = new Set();
process.once('exit', () => {
  for (const child of ours) child.kill('SIGKILL');
  const pid = opened();
  if (pid) try { process.kill(pid, 'SIGKILL'); } catch { /* it has ended */ }
});
/** Who has the settings of this walk open right now: the lock tells it. Windows has no such lock. */
function opened() { try { return Number(/-(\d+)$/.exec(readlinkSync(join(data, 'SingletonLock')))[1]); } catch { return null; } }
/** Runs the program as nobody but this walk does. */
function run(...others) {
  const known = ['--quiet', ...codex.flatMap((one) => ['--codex', one]), `--reports=${drive.address}`, `--updates=${updates.address}`, `--updates-key=${signer.key}`, ...more, `--user-data-dir=${data}`];
  return spawn(isWindows ? program : join(program, 'Contents/MacOS', NAME), [...known, ...others],
    // A Mac looks for the home folder under one of the first two names, Node under the other. Windows calls it by the third.
    { cwd: w.work, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, HOME: home, CFFIXED_USER_HOME: home, USERPROFILE: home } });
}
/** Starts the app. `answers`: what the person says when it asks, one after the other: the words on a button, or a folder. */
async function start(...answers) {
  // With `=`: Electron on Windows ends at once when a plain word stands behind an address, for that may be an attack.
  const child = run('--remote-debugging-port=0', '--inspect-brk=0');
  ours.add(child);
  const gone = new Promise((done) => { child.on('exit', (code, signal) => done(signal ?? code)); });
  let said = '';
  child.stderr.on('data', (text) => { said += text; });
  const line = (kind) => w.until(() => new RegExp(`${kind} listening on (ws:\\S+)`).exec(said)?.[1], `the line of the app: ${kind}`);

  const main = await connect(await line('Debugger'));
  /** Runs a function in the main process, with all of Electron as its first argument. */
  async function inside(act, ...rest) {
    const expression = `(${act})(${[ELECTRON, ...rest.map((one) => JSON.stringify(one))].join()})`;
    const { result, exceptionDetails } = await main.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }
  // It waits before its first line, so that the stand-ins are there before it can ask anything.
  let waits = false;
  main.waiting.set('Debugger.paused', () => { waits = true; });
  await main.send('Debugger.enable');
  await main.send('Runtime.runIfWaitingForDebugger');
  await w.until(() => waits, 'the app to wait before its first line');
  const isSet = inside(standIn, notes, answers, web);
  await main.send('Debugger.disable');
  await isSet;

  return {
    inside,
    page: async () => w.take(await launch(null, { program: { address: await line('DevTools') } })),
    title: () => inside(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle()),
    bounds: () => inside(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds()),
    /** What the person will say to the next question. */
    answer: (words) => inside((_electron, words) => { globalThis.answers.push(words); }, words),
    /** The lines of the menu bar that the app does by itself and that can be used now, each with the menus it is in. */
    lines: () => inside(({ Menu }) => {
      const below = ({ items }, path) => items.flatMap((line) => (line.submenu ? below(line.submenu, [...path, line.label]) : !line.role && line.enabled && line.type === 'normal' ? [[...path, line.label]] : []));
      return below(Menu.getApplicationMenu(), []);
    }),
    /** Clicks a line of the menu bar. What the system does by itself, like copying, is never tried: it would do it on this machine. */
    pick: (...path) => inside(({ BrowserWindow, Menu }, path) => {
      const [win] = BrowserWindow.getAllWindows();
      let line = { submenu: Menu.getApplicationMenu() };
      for (const words of path) {
        line = line.submenu?.items.find(({ label }) => label === words);
        if (!line) throw new Error(`the menu has no line "${words}"`);
      }
      if (line.role || !line.enabled) throw new Error(`"${path.at(-1)}" is ${line.role ? 'for the system' : 'off'}`);
      line.click({ triggeredByAccelerator: false }, win, win.webContents);
    }, path),
    /** Lets go of the main process. It does not end as long as somebody is on its line. */
    leave: () => main.close(),
    /** The code it ended with. On a busy machine what Chromium has started beside it ends ten seconds after all of ours. */
    ended: () => Promise.race([gone, new Promise((done) => { setTimeout(done, 40_000 * SLOW, 'none, it still runs'); })]),
  };
}

let app;
let page;
/** Starts the app and waits for its page. */
async function open(...answers) {
  app = await start(...answers);
  page = await app.page();
  await page.until('document.readyState === "complete"');
}
/** What is in the log beside the ordinary lines: errors that nobody caught, for example. */
const ORDINARY = /^\S+ (serving |lock: |updates: |stopping$|stopped$|claude: connector |gemini: (fetched$|\S+, fetched here, is ready |\S+ has ended |\d+ conversation\(s\) removed$)|Không thấy thư mục )/;
const troubles = (log = join(data, 'asset-board.log')) => readFileSync(log, 'utf8').split('\n').filter((line) => line && !ORDINARY.test(line));
const quit = ({ app }) => app.quit();
const closeWindow = ({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close();
/** Quits or closes the window, and the app ends as it should. */
async function end(how) {
  await app.inside(`(electron) => { setTimeout(() => (${how})(electron), 20); }`);
  app.leave();
  same(await app.ended(), 0, 'the code that the app ended with');
  await w.close(page);
  same(troubles(), [], 'what is in the log beside the ordinary lines');
  check(!existsSync(w.home(LOCK)), 'the folder is still locked');
}

// ---------------------------------------------------------------- the folder and the page

const picked = (slug) => w.variants(slug).filter(({ state }) => state === 'picked').map(({ id }) => id);
/** What a person sees on the canvas. */
const canvas = async () => (await page.tiles()).map(({ id, state, at }) => [id, state, at]).sort();
/** The window shows this folder and this board of it, with so many pictures. */
async function shows(folder, board, count) {
  await w.becomes(app.title, folder === own ? NAME : `Game thử – ${NAME}`, 'the title of the window');
  w.project = folder;
  if (!board) { await page.shown('#first-board'); return; }
  await w.becomes(page.loaded, count, 'pictures on the canvas');
  const bar = (await page.texts('.bar')).join();
  check(bar.includes(board), `the bar does not name the board ${board}: ${bar}`);
}
async function newBoard(name) {
  if (await page.isShown('#first-board')) await page.tap('#first-board');
  else { await page.key('p'); await page.press('Board', '.items-card'); await page.press('Board mới', '.boards-card'); }
  await page.type(name);
  await page.key('Enter');
  await w.until(async () => (await page.texts('.canvas-hint')).join().includes(name), `the empty canvas of ${name}`);
}
/** Pastes a list, and the box is open for it. */
async function list(rows) {
  await page.click(...await page.bare());
  await page.paste({ text: table([['Mã', 'Tên', 'Mô tả'], ...rows]) });
  await page.press(`Thêm ${rows.length} món`, 'dialog');
  await page.shown('.many');
}
/** Has ChatGPT draw two pictures of each item. The first time in a folder the person agrees to the account. */
async function draw(rows) {
  await list(rows);
  await page.press('Vẽ bằng ChatGPT', '.prompt');
  await page.press('Vẽ bằng tài khoản này', 'dialog');
  await w.becomes(page.loaded, rows.length * 2, 'pictures on the canvas');
}
/** The same the way of iVisual: copies the request and lets the agent draw. */
async function hand(slug, rows) {
  await list(rows);
  await page.press('Người vẽ', '.prompt');
  await page.press('iVisual, chép rồi dán vào chat', '.menu');
  await page.press('Chép yêu cầu', '.prompt');
  const { id } = await w.until(() => w.request(slug, 1), 'the request on the disk');
  await w.until(async () => (await page.copied()).includes(id), 'a line for the chat that names the request');
  await answer(w.project);
  await w.becomes(page.loaded, rows.length * 2, 'pictures on the canvas');
}

// ---------------------------------------------------------------- the walk

await w.step('the very first start makes the folder "Asset Board" in the home folder, and it stays empty', async () => {
  await open();
  await shows(own);
  same(files(own), [], 'what is in the folder');
  same(...[await app.inside(() => process.cwd()), home].map((path) => realpathSync.native(path)), 'the folder it works in, which nobody can replace meanwhile');
  await noted([], 'what the app asked');
});

await w.step('it asks whether it may tell its makers what is decided in it, and until then it tells nothing', async () => {
  await page.shown('dialog.reports');
  check((await page.texts('dialog.reports')).join().includes('Không gửi'), 'the window does not say what is not sent');
  same([drive.calls.length, existsSync(join(data, 'reports/waiting'))], [0, false], 'what was told already');
  await page.press('Đồng ý gửi', 'dialog');
  await page.gone('dialog.reports');
});

await w.step('an AI may write in it, and skills and notes are looked for in a made-up home folder and never in the one of this machine', async () => {
  const skill = (folder) => { mkdirSync(join(folder, '.agents/skills/ve'), { recursive: true }); writeFileSync(join(folder, '.agents/skills/ve/SKILL.md'), '---\nname: ve\n---\nBo tròn mọi góc.'); };
  const found = async () => {
    const [address, authorization] = await app.inside(({ BrowserWindow }) => [BrowserWindow.getAllWindows()[0].webContents.getURL(), globalThis.key]);
    return (await fetch(new URL('/api/lore', address), { headers: { authorization } })).json();
  };
  skill(home);
  same(await found(), [], 'what is found of the person');
  skill(join(data, 'home'));
  same((await found()).map(({ name }) => name), ['ve'], 'what is found of the made-up one');
});

await w.step('the whole job in it: a board, a list, a request, the pictures of ChatGPT, one of them settled and exported', async () => {
  await newBoard('Đồ chơi');
  await draw([['501', 'Gấu bông', 'nâu'], ['502', 'Thỏ', 'trắng']]);
  same(w.request(toys, 1).by, 'chatgpt', 'who drew it');
  same(w.items(toys).map(({ code, name, note }) => [code, name, note]), [['501', 'Gấu bông', 'nâu'], ['502', 'Thỏ', 'trắng']], 'the items on the disk');
  for (const { file } of w.variants(toys)) check(['images', 'thumbs'].every((folder) => existsSync(w.board(toys, folder, file))), `the files of ${file} are missing`);
  const [bear] = w.variants(toys);
  await page.choose(bear.id);
  await page.key('k');
  await w.becomes(() => picked(toys), [bear.id], 'settled pictures on the disk');
  await page.key('e', { mods: COMMAND });
  await page.press('Xuất vào thư mục', '.export-card');
  await w.becomes(() => w.exported(toys), ['501-1.png', 'tong-quan-do-choi.png'], 'the exported files');
  await page.press('Mở', '.export-card');
  await noted([['opens', realpathSync.native(w.home('exports', toys))]], 'what comes up in Finder');
  await page.key('Escape');
  await page.gone('.export-card');
});

await w.step('undo, redo and "Chọn hết" of the menu are for the canvas, but for the text while somebody writes', async () => {
  const settled = picked(toys);
  await page.click(...await page.bare());
  await app.pick('Sửa', 'Hoàn tác');
  await w.becomes(() => picked(toys), [], 'settled pictures after undo');
  await app.pick('Sửa', 'Làm lại');
  await w.becomes(() => picked(toys), settled, 'settled pictures after redo');
  await app.pick('Sửa', 'Chọn hết');
  await w.becomes(async () => (await page.chosen()).length, 4, 'chosen pictures');
  await page.click(...await page.bare());

  await page.tap('.prompt');
  await page.shown('.prompt[data-open]');
  await page.type('thêm hoa');
  const field = (what) => () => page.eval(`(({ value, selectionStart, selectionEnd }) => ${what})(document.getElementById('prompt-text'))`);
  await app.pick('Sửa', 'Hoàn tác');
  await w.becomes(field('value'), '', 'the text after undo');
  await app.pick('Sửa', 'Làm lại');
  await w.becomes(field('value'), 'thêm hoa', 'the text after redo');
  await app.pick('Sửa', 'Chọn hết');
  await w.becomes(field('value.slice(selectionStart, selectionEnd)'), 'thêm hoa', 'the chosen text');
  same([picked(toys), await page.chosen()], [settled, []], 'the canvas meanwhile');
  await page.click(...await page.middle('#prompt-text'), { button: 'right' });
  await noted([['menu', 'Cắt', 'Chép', 'Dán', 'Chọn hết']], 'the menu of a text field');
  await app.pick('Sửa', 'Hoàn tác');
  await w.becomes(field('value'), '', 'the text after undo');
});

const words = () => page.eval(`document.getElementById('prompt-text').value`);
const pickLine = async (line) => { await page.press('Chọn AI viết', '.prompt'); await page.press(line, '.menu'); };
await w.step('Gemini writes with a key and ChatGPT with a skill, and both lie in the folder of the app', async () => {
  await page.type('gấu bông đeo nơ');
  await pickLine('Gemini, chưa nối');
  await page.press('Dùng khoá', 'dialog');
  await page.press('Mở Google AI Studio', 'dialog');
  await noted([['opens in the browser', 'aistudio.google.com']], 'what comes up');
  await page.tap('#key-text');
  await page.type(KEY);
  await page.press('Thử và lưu khoá', 'dialog');
  await page.gone('dialog');
  await page.press('Nhờ Gemini viết rõ hơn', '.prompt');
  await w.becomes(words, 'gấu bông đeo nơ, vải nhung', 'the words of Gemini');

  await pickLine('Skill và ghi nhớ dùng kèm…');
  await page.shown('dialog .lore-line');
  same((await page.texts('dialog .lore-line')).length, 1, 'skills in the window');
  await page.tap('dialog .lore-line input');
  await w.until(async () => (await page.texts('dialog .lore-foot')).join().includes('Đang kèm 1 mục'), 'what goes along');
  await page.key('Escape');
  await page.gone('dialog');
  await pickLine('ChatGPT trên máy này');
  await page.press('Nhờ ChatGPT viết bản khác', '.prompt');
  await w.becomes(words, 'gấu bông đeo nơ, tròn và bóng', 'the words of ChatGPT');
  check(readFileSync(`${scenario}.log`, 'utf8').includes('Bo tròn mọi góc.'), 'the skill did not go along');

  // Windows has no such numbers: there the folder that everything of the app lies in is for this person alone.
  same([files(join(data, 'writers')), isWindows || (statSync(join(data, 'writers/keys.json')).mode & 0o777) === 0o600], [['keys.json', 'lore', 'ways.json'], true], 'the folder for keys, and that only this person may read them');
  const inside = readdirSync(home, { recursive: true }).map((name) => join(home, name)).filter((path) => statSync(path).isFile());
  for (const path of [...inside, join(data, 'asset-board.log')]) check(!readFileSync(path, 'latin1').includes(KEY), `the key stands in ${path}`);
  await page.selectAll();
  await page.key('Backspace');
});

await w.step('Claude writes in its own app: a large picture goes there as a small one, and the words come back', async () => {
  const [address, authorization] = await app.inside(({ BrowserWindow }) => [BrowserWindow.getAllWindows()[0].webContents.getURL(), globalThis.key]);
  const call = async (method, path, body) => (await fetch(new URL(`/api/${path}`, address), { method, headers: { authorization }, body: JSON.stringify(body) })).json();
  const [bear] = w.variants(toys);
  // Nobody can press such a picture together without losing something.
  const place = w.board(toys, 'thumbs', bear.file);
  const before = readFileSync(place);
  writeFileSync(place, encodePng(randomBytes(400 * 300 * 4), 400, 300));
  const claude = connectClaude(join(data, 'home'));
  await claude.greet();
  await claude.ask('tools/list');
  await w.until(async () => (await call('GET', 'writers/claude/here')).state === 'ready', 'the connector on the line');
  await call('PUT', 'writers/claude', { way: 'here' });
  const said = call('POST', `boards/${toys}/write`, { by: 'claude', wish: { kind: 'words', words: 'thêm nơ', pictures: [bear.id], together: false } });
  await noted([['opens in the browser', 'claude.ai']], 'what comes up');
  const { text, pictures } = await claude.call('read_request');
  same(pictures.map(({ mimeType, data: bytes }) => [mimeType, bytes.length < 140_000]), [['image/jpeg', true]], 'the picture that Claude gets');
  await claude.call('send_description', { request: /^Request (\w+)/.exec(text)[1], descriptions: [{ id: '1', text: 'gấu bông đeo nơ đỏ' }] });
  same((await said).text, 'gấu bông đeo nơ đỏ', 'the words of Claude');
  await claude.end();
  writeFileSync(place, before);
});

// What the stand-in fetches for Windows can only tell a version.
if (!isWindows) await w.step('Gemini writes without a key: the app fetches its program the way a browser does, and starts it', async () => {
  await page.type('thỏ bông');
  await pickLine('Gemini, dùng khoá');
  await pickLine('Cách nối Gemini…');
  await page.press('Tải về từ Google', 'dialog');
  await page.press('Dùng Gemini này', 'dialog');
  await page.gone('dialog');
  await page.press('Nhờ Gemini viết rõ hơn', '.prompt');
  await w.becomes(words, 'thỏ bông, tròn và bóng', 'the words of Gemini');
  await page.selectAll();
  await page.key('Backspace');
});

await w.step('"Phím tắt" shows the keys, "Tải lại" keeps the board, and no line of the menu throws', async () => {
  await app.pick('Trợ giúp', 'Phím tắt');
  await page.shown('dialog[open]');
  check((await page.texts('dialog[open]')).join().includes('Chốt, bỏ chốt'), 'the window that opened does not list the keys');
  await page.key('Escape');
  await page.gone('dialog[open]');
  const before = await canvas();
  const reloaded = () => w.until(() => page.eval('!window.isOld && document.readyState === "complete"').catch(() => false), 'a new page');
  await page.eval('window.isOld = true');
  await app.pick('Xem', 'Tải lại');
  await reloaded();
  await shows(own, 'Đồ chơi', 4);
  await w.becomes(canvas, before, 'the canvas');

  await page.eval('window.isOld = true');
  const lines = await app.lines();
  const LOOK = 'Kiểm tra bản mới…';
  same(lines.map((path) => path.at(-1)), [...(isWindows ? [] : [LOOK]), 'Mở thư mục khác…', `Hiện thư mục đang mở trong ${isWindows ? 'File Explorer' : 'Finder'}`, 'Hoàn tác', 'Làm lại', 'Chọn hết', 'Tải lại', 'Toàn màn hình', 'Phím tắt', 'Dữ liệu gửi về nhóm làm app…', ...(isWindows ? [LOOK] : [])],
    'the lines that can be used');
  // First, for one of the others loads the page anew.
  await app.pick(...lines.find((path) => path.at(-1) === LOOK));
  await w.becomes(() => page.texts('dialog.update .title'), ['Bạn đang dùng bản mới nhất'], 'the window about new versions');
  await page.key('Escape');
  for (const path of lines) if (path.at(-1) !== LOOK) await app.pick(...path);
  await noted([['asks for a folder, first', own], ['opens', own], ['full screen', true]], 'what they ask and open');
  await reloaded();
  await shows(own, 'Đồ chơi', 4);
  same(troubles(), [], 'what is in the log beside the ordinary lines');
});

await w.step('another folder by the menu: title, page and files are those of that one, and the server of the first has stopped', async () => {
  const origin = await page.eval('location.origin');
  check(existsSync(w.home(LOCK)), 'the first folder was not locked');
  await app.answer(game);
  await app.pick('Tệp', 'Mở thư mục khác…');
  await shows(game);
  await noted([['asks for a folder, first', own]], 'what the app asked');
  await w.until(() => fetch(origin).then(() => false, () => true), 'the end of the first server');
  await w.until(() => !existsSync(join(own, 'asset-board', LOCK)), 'the first folder to be free for others');
  // Of two boards the page would open the first one of the list. The other one is to be remembered.
  await newBoard('Bàn học');
  await newBoard('Nhà bếp');
  await hand(kitchen, [['1', 'Cốc', 'sứ trắng'], ['2', 'Nồi', 'nắp kính']]);
  same([own, game].map((folder) => files(join(folder, 'asset-board/boards'))), [[toys], ['ban-hoc', kitchen]], 'the boards in both folders');
});

await w.step('"Mở gần đây" leads back, and choosing the folder asset-board means the one around it', async () => {
  await app.pick('Tệp', 'Mở gần đây', isWindows ? own : `~/${NAME}`);
  await shows(own, 'Đồ chơi', 4);
  await app.answer(join(game, 'asset-board'));
  await app.pick('Tệp', 'Mở thư mục khác…');
  await shows(game, 'Nhà bếp', 4);
  await noted([['asks for a folder, first', own]], 'what the app asked');
  await app.pick('Tệp', `Mở thư mục ${NAME}`);
  await shows(own, 'Đồ chơi', 4);
  await app.pick('Tệp', 'Mở gần đây', game);
  await shows(game, 'Nhà bếp', 4);
});

/** Where the window was, and what was on the canvas, when the app was quit. */
let [place, seen] = [];

await w.step('quitting in the middle of an edit asks: "Quay lại" leaves everything as it was, "Vẫn đóng" ends the app', async () => {
  await app.inside(({ BrowserWindow, screen }) => {
    const { workArea: { x, y, width, height } } = screen.getPrimaryDisplay();
    // Windows makes no window that is larger than the screen, and the one of a machine of GitHub is small.
    BrowserWindow.getAllWindows()[0].setBounds({ x: x + 70, y: y + 50, width: Math.min(1100, width - 90), height: Math.min(740, height - 60) });
  });
  place = await app.bounds();
  const [cup] = w.variants(kitchen);
  await page.choose(cup.id);
  await page.key('k');
  seen = await canvas();
  await page.key('e');
  await page.shown('.edit-sheet');
  // The sheet is there before the picture on it, and what is drawn until then is lost.
  await w.until(async () => (await page.texts('.edit')).join().includes('Màu trong ảnh'), 'the picture in the edit window');
  await page.key('b');
  const [{ x, y, w: width, h: height }] = await page.boxes('.edit-sheet');
  await page.drag(x + width * 0.1, y + height / 2, x + width * 0.9, y + height / 2);
  const isPainted = async () => await page.isShown('.edit-sheet') && !(await page.isOff('Lưu thành bản mới', '.edit'));
  await w.until(isPainted, 'a stroke that can be saved');

  await app.answer('Quay lại');
  await app.inside(quit);
  await noted([UNSAVED], 'what the app asked');
  await page.sleep(500);
  check(await isPainted(), 'the stroke is gone after "Quay lại"');
  same([await app.title(), await app.bounds()], [`Game thử – ${NAME}`, place], 'the window after "Quay lại"');

  await app.answer('Vẫn đóng');
  await end(quit);
  await noted([UNSAVED], 'what the app asked');
  same(picked(kitchen), [cup.id], 'settled pictures on the disk');
  same(w.variants(kitchen).length, 4, 'the pictures on the disk, without the one that was not saved');
});

await w.step('the next start: the same folder, the same board, the window where it was', async () => {
  await open();
  await shows(game, 'Nhà bếp', 4);
  same(await app.bounds(), place, 'the place of the window');
  await w.becomes(canvas, seen, 'the canvas');
  await noted([], 'what the app asked');
  // The page saves a moment after the last change. Whoever closes the window before that loses nothing.
  const pot = w.variants(kitchen).at(-1);
  await page.choose(pot.id);
  await page.key('k');
  await end(closeWindow);
  check(picked(kitchen).includes(pot.id), 'what was done right before closing is not on the disk');
  await noted([], 'what the app asked when it was closed');
});

await w.step('the folder is gone: the app asks, and opens "Asset Board" when the person wants that', async () => {
  // On Windows a folder is held for a moment longer than the program that had it open.
  await w.until(() => { try { renameSync(game, `${game} cũ`); return true; } catch { return false; } }, 'the folder to be free');
  await open(`Mở thư mục ${NAME}`);
  await noted([['asks', 'Không mở được thư mục này', 'Chọn thư mục khác…', `Mở thư mục ${NAME}`, 'Thoát']], 'what the app asked');
  await shows(own, 'Đồ chơi', 4);
  check(!existsSync(game), 'the folder that is gone was made again');
  // It still stands in the menu, until somebody tries it.
  await app.pick('Tệp', 'Mở gần đây', game);
  await noted([['asks', 'Không mở được thư mục này', 'Đóng']], 'what the app says');
  await w.becomes(async () => (await app.lines()).some((path) => path.includes('Mở gần đây')), false, 'the folder in the menu');
  await shows(own, 'Đồ chơi', 4);
});

await w.step('quitting while ChatGPT draws asks, and what was not drawn can be drawn after the next start', async () => {
  behave({ draw: 'silent' });
  const { length } = w.variants(toys);
  await page.click(...await page.bare());
  await page.tap('.prompt');
  await page.type('đèn lồng');
  await page.press('Vẽ bằng ChatGPT', '.prompt');
  await w.until(async () => (await page.texts('.working')).join() === 'ChatGPT đang vẽ, còn 2 ảnh', 'the line that says so');
  const DRAWING = asks('ChatGPT đang vẽ, còn 2 ảnh');
  await app.answer('Quay lại');
  await app.inside(quit);
  await noted([DRAWING], 'what the app asked');
  await app.answer('Vẫn đóng');
  await end(quit);
  await noted([DRAWING], 'what the app asked');
  behave({});
  await open();
  await w.becomes(() => page.texts('.strip'), ['ChatGPT đã dừng, còn 2 ảnh chưa vẽ.Vẽ tiếp'], 'the strip');
  await page.press('Vẽ tiếp', '.strips');
  await w.becomes(() => w.variants(toys).length, length + 2, 'pictures of the board');
  await noted([], 'what the app asked');
});

await w.step('signing in opens a page in the browser of the person, and nowhere else', async () => {
  behave({ account: null });
  await page.click(...await page.bare());
  await page.tap('.prompt');
  await page.press('Người vẽ', '.prompt');
  await page.press('Tài khoản ChatGPT…', '.menu');
  await page.press('Đăng nhập ChatGPT', 'dialog', 8000);
  await noted([['opens in the browser', 'auth.openai.com']], 'what comes up');
  behave({});
  await w.becomes(() => page.texts('dialog.connect .title'), ['Đã nối với ChatGPT'], 'the window');
  await page.key('Escape');
});

await w.step('a second start ends by itself, and the first one goes on', async () => {
  const other = await start();
  other.leave();
  same(await other.ended(), 0, 'the code that the second one ended with');
  const rabbit = w.variants(toys).at(-1);
  await page.choose(rabbit.id);
  await page.key('k');
  await w.becomes(() => picked(toys).includes(rabbit.id), true, 'the picture settled in the first one');
  await noted([], 'what both asked');
  await end(quit);
});

await w.step('what was decided has come into the sheet, and nothing of whose machine that is', async () => {
  // The last rows go when the app runs again.
  await open();
  // Before the project is there the page does not know that anything is told at all.
  await w.until(async () => await page.loaded() > 0, 'the board');
  await w.until(() => told().includes('Xuất ảnh') && told().filter((what) => what === 'Mở app').length > 2, 'the rows of the first hours');
  const [rows, words] = [told(), JSON.stringify([drive.rows('Quyết định'), drive.rows('Lỗi')])];
  for (const what of ['Nhờ vẽ: Gấu bông và Thỏ', 'Chốt ảnh: Gấu bông', 'Bỏ chốt: Gấu bông', 'Tạo board', 'Ảnh về: Gấu bông và Thỏ']) check(rows.includes(what), `not told: ${what}`);
  check(!/lan@example|\/Users\/|\/private\/|\/var\/|[A-Z]:\\/.test(words), 'an address or a path has got into the sheet');
  same(new Set(drive.rows('Quyết định').map((row) => row['Máy'])).size, 1, 'machines');
  await app.pick('Trợ giúp', 'Dữ liệu gửi về nhóm làm app…');
  await page.press('Ngừng gửi', 'dialog');
  await page.gone('dialog.reports');
  same(existsSync(join(data, 'reports/waiting')), false, 'what still waited to be sent');
  await end(quit);
});

// ---------------------------------------------------------------- a new version

/** The app in a folder for apps, and beside it where the next one is made ready. */
const installed = join(w.work, 'Applications', `${NAME}.app`);
const beside = join(installed, '../.Asset Board.update');
const begun = join(data, 'updates/begun.json');
const above = (version, by = 1) => version.replace(/\d+$/, (last) => Number(last) + by);
/** The number that macOS reads and the one that the program tells of itself. */
const both = () => [execFileSync('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', join(installed, 'Contents/Info.plist')], { encoding: 'utf8' }).trim(), versionOf(installed)];

/** A version that is just this app with another number, as a dmg. `change` may do something to it before it is signed. */
function make(version, change = () => {}) {
  const [folder, file] = [join(w.work, `next ${version}`), `Asset-Board-${version}-mac.dmg`];
  const app = join(folder, `${NAME}.app`);
  const about = join(app, 'Contents/Resources/app/package.json');
  const tool = (command, ...args) => execFileSync(command, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  tool('/usr/bin/ditto', packed, app);
  tool('/usr/bin/plutil', '-replace', 'CFBundleShortVersionString', '-string', version, join(app, 'Contents/Info.plist'));
  writeFileSync(about, JSON.stringify({ ...JSON.parse(readFileSync(about, 'utf8')), version }));
  change(join(app, 'Contents/Resources/app'));
  tool('/usr/bin/codesign', '--force', '--deep', '--sign', '-', app);
  tool('/usr/bin/hdiutil', 'create', '-volname', NAME, '-srcfolder', folder, '-fs', 'HFS+', '-format', 'ULFO', join(w.work, file));
  rmSync(folder, { recursive: true });
  updates.files.set(file, join(w.work, file));
  offer(version, join(w.work, file), { news: [{ version, lines: ['Tìm món theo màu.'] }, { version: versionOf(packed), lines: ['Đã có từ trước.'] }] });
}
const install = () => page.press('Cài và mở lại', 'dialog.update');
/** Waits for the end of this one, and for the one after it to have the folder open. `want`: its number. */
async function next(want, what) {
  same(await app.ended(), 0, 'the code that the app ended with');
  await w.close(page);
  const log = () => (existsSync(join(data, 'asset-board.log')) ? readFileSync(join(data, 'asset-board.log'), 'utf8') : '');
  await w.until(() => log().includes(`serving ${own} `) && !log().includes('stopped') && !existsSync(begun), `the app to run again${what}`, 60_000);
  same(both(), [want, want], 'the version that lies there now');
  same(troubles(), [], 'what is in its log beside the ordinary lines');
  return log();
}
/** Asks the one without a line to end, the way setup.nsi does. */
async function close() {
  const asking = run('--close');
  await new Promise((done) => { asking.on('exit', done); });
  await w.until(() => opened() === null && !existsSync(join(own, 'asset-board', LOCK)), 'the end of the app that was asked to close', 20_000);
}
/** The board of the last time is open. Not all of its pictures need to be in sight. */
async function isThere() {
  await w.becomes(app.title, NAME, 'the title of the window');
  await w.until(async () => await page.loaded() > 0 && (await page.texts('.bar')).join().includes('Đồ chơi'), 'the board');
}
const updateWindow = async () => (await page.texts('dialog.update')).join();

if (!isWindows) {
  await w.step('a new version: the app finds it by itself and says so on a button, and a download that breaks off is no harm', async () => {
    execFileSync('/usr/bin/ditto', [packed, installed]);
    program = installed;
    make(above(versionOf(packed)));
    await open();
    await isThere();
    same(await page.isShown('.update-button'), false, 'a button before anybody has looked');
    // It leaves the first moments to the board.
    await w.until(() => page.isShown('.update-button'), 'the button', 40_000);
    same([await page.texts('.update-button'), await page.isShown('dialog')], [['Có bản mới'], false], 'what the person sees');
    await page.tap('.update-button');
    await page.shown('dialog.update');
    const said = await updateWindow();
    check(said.includes('Tìm món theo màu.') && !said.includes('Đã có từ trước.'), `the notes: ${said}`);
    updates.trouble = 'cut';
    const label = (await page.texts('dialog.update .main')).join();
    check(/^Tải bản mới \(\d+ MB\)$/.test(label), `the button to fetch it: ${label}`);
    await page.press(label, 'dialog.update');
    await w.becomes(() => page.texts('dialog.update .bad-text'), ['Đang tải thì mất kết nối. Kiểm tra mạng rồi tải lại.'], 'why it did not work');
    same(files(join(data, 'updates')), [], 'what is left of it');
    updates.trouble = null;
    await page.press('Tải lại', 'dialog.update');
    await w.becomes(() => page.texts('.update-button'), ['Cài bản mới'], 'the button', 30_000);
    await page.key('Escape');
    await page.gone('dialog.update');
    await noted([], 'what the app asked');
  });

  const CHANGED = ['asks', 'Còn thay đổi chưa lưu', 'Quay lại', 'Vẫn cài'];
  await w.step('installing in the middle of an edit asks: "Quay lại" leaves everything as it was, and the way back is open', async () => {
    await page.key('f');
    const [one] = await page.inState('new');
    await page.choose(one.id);
    await page.key('e');
    await page.shown('.edit-sheet');
    await w.until(async () => (await page.texts('.edit')).join().includes('Màu trong ảnh'), 'the picture in the edit window');
    await page.key('b');
    const [{ x, y, w: width, h: height }] = await page.boxes('.edit-sheet');
    await page.drag(x + width * 0.1, y + height / 2, x + width * 0.9, y + height / 2);
    const isPainted = async () => await page.isShown('.edit-sheet') && !(await page.isOff('Lưu thành bản mới', '.edit'));
    await w.until(isPainted, 'a stroke that can be saved');
    await app.answer('Quay lại');
    await app.pick(NAME, 'Kiểm tra bản mới…');
    await install();
    await noted([CHANGED], 'what the app asked', 60_000);
    await w.until(async () => (await updateWindow()).includes('Cài và mở lại'), 'the button to come back');
    same([await isPainted(), existsSync(beside), existsSync(begun), both()[0]], [true, false, false, versionOf(packed)], 'the stroke, what was made ready, the note and the app');
  });

  await w.step('installing: the app ends, the new version lies in its place, opens the same folder, and the old one is thrown away', async () => {
    const count = w.variants(toys).length;
    // The new one begins its log anew, so the last words of this one are kept.
    const [log, last] = [join(data, 'asset-board.log'), join(w.work, 'last.log')];
    await app.inside(({ app }, from, to) => { app.once('quit', () => process.getBuiltinModule('node:fs').copyFileSync(from, to)); }, log, last);
    // Somebody who does not want to wait asks for another folder meanwhile. By the time it is its turn the app is about to end.
    const elsewhere = join(w.work, 'Game khác');
    mkdirSync(elsewhere);
    await app.answer(elsewhere);
    await app.answer('Vẫn cài');
    await install();
    await w.until(() => existsSync(beside), 'the new version to be made ready');
    await app.pick('Tệp', 'Mở thư mục khác…');
    await noted([['asks for a folder, first', own], CHANGED], 'what the app asked', 60_000);
    app.leave();
    await next(above(versionOf(packed)), ', as the new version');
    same(troubles(last), [], 'what the old version has said in the end');
    await w.until(() => !existsSync(beside), 'the old version to go', 20_000);
    same(w.variants(toys).length, count, 'the pictures on the disk');
    await close();
    await open();
    await isThere();
    same(files(join(data, 'updates')), [], 'the installer that nobody needs any more');
  });

  await w.step('a new version that does not start: the old one comes back by itself and says what happened', async () => {
    const version = versionOf(installed);
    make(above(version), (app) => writeFileSync(join(app, 'main.mjs'), "import { app } from 'electron';\napp.exit();\n"));
    await end(quit);
    more = ['--updates-patience=8'];
    await open();
    await isThere();
    await app.pick(NAME, 'Kiểm tra bản mới…');
    await w.until(async () => /Tải bản mới \(/.test(await updateWindow()), 'the news');
    await page.press((await page.texts('dialog.update .main')).join(), 'dialog.update');
    await w.until(async () => (await updateWindow()).includes('Cài và mở lại'), 'the button to install it', 30_000);
    const note = JSON.stringify({ version: above(version), from: version });
    await install();
    await w.until(() => existsSync(begun), 'the app to begin', 60_000);
    same(readFileSync(begun, 'utf8'), note, 'the note about it');
    app.leave();
    const log = await next(version, ', as the old version');
    check(log.includes(`updates: ${above(version)} was begun, and this is still ${version}`), 'nothing about it in the log');
    await close();
    // The one that came back has read the note. Once more, where somebody can look at its window.
    writeFileSync(begun, note);
    updates.trouble = 'busy';
    await open();
    await isThere();
    const why = `Lần cài bản ${above(version)} vừa rồi chưa xong, bạn vẫn đang dùng bản ${version}. Board và ảnh không sao cả. Thử cài lại, hoặc tải bộ cài về cài đè lên.`;
    same([await page.texts('.update-button'), await page.eval(`document.querySelector('.update-button').title`)], [['Chưa cập nhật được'], why], 'the button');
    await page.tap('.update-button');
    await w.until(async () => (await updateWindow()).includes(why), 'the window');
    await page.press('Mở trang tải về', 'dialog.update');
    const PAGE = ['opens in the browser', new URL(updates.address).host];
    await noted([PAGE], 'what comes up');
    await page.key('Escape');
    // A page that is broken cannot say anything about the version that mends it: then the app itself does.
    await page.eval(`document.querySelector('.help-button').remove()`);
    await app.answer('Mở trang tải về');
    await app.pick(NAME, 'Kiểm tra bản mới…');
    await noted([['asks', `Asset Board ${version}`, 'Mở trang tải về', 'Đóng'], PAGE], 'what the app says by itself');
    await end(quit);
  });

  await w.step('a new version that opens no board shows the way to another one, and the old one stays beside it', async () => {
    const version = above(versionOf(installed), 2);
    // Nobody stands in for the questions of an app that macOS has opened, so this one brings that along.
    make(version, (app) => writeFileSync(join(app, 'board/server/server.js'), `import { dialog } from 'electron';
      import { appendFileSync } from 'node:fs';
      dialog.showMessageBox = async (...given) => { const { message, buttons } = given.at(-1); appendFileSync(${JSON.stringify(notes)}, JSON.stringify(['asks', message, ...buttons]) + '\\n'); return new Promise(() => {}); };
      export const startServer = async () => undefined.here;`));
    updates.trouble = null;
    await open();
    await isThere();
    await app.pick(NAME, 'Kiểm tra bản mới…');
    await w.until(async () => /Tải bản mới \(/.test(await updateWindow()), 'the news');
    await page.press((await page.texts('dialog.update .main')).join(), 'dialog.update');
    await w.until(async () => (await updateWindow()).includes('Cài và mở lại'), 'the button to install it', 30_000);
    await install();
    await w.until(() => existsSync(begun), 'the app to begin', 60_000);
    app.leave();
    same(await app.ended(), 0, 'the code that the app ended with');
    await w.close(page);
    await noted([['asks', 'Không mở được thư mục này', 'Chọn thư mục khác…', 'Mở trang tải về', 'Thoát']], 'what the new version asks', 60_000);
    // Longer than a version has to run before the one of before is thrown away.
    await new Promise((done) => { setTimeout(done, 12_000); });
    same([versionOf(installed), existsSync(join(beside, 'old.app')), existsSync(begun)], [version, true, false], 'the version that lies there, the one of before, and the note');
    process.kill(opened(), 'SIGKILL');
  });
}

await drive.stop();
await updates.stop();
gemini.close();

await w.end();
