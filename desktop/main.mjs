/**
 * Asset Board as an app of its own: one window with the page, and in this process the server that reads and writes the files of one folder.
 *   "Asset Board" [<folder> | --folder <folder>] [--close] [--quiet [--codex <program>]... [--reports=<address>]]
 * --folder: what to open, otherwise the folder of the last time. In Windows a folder may also be dropped on the icon of the app. --close: the one that runs ends
 * as if the person had closed it, for setup.nsi. --quiet: no window is seen, for dev/flow-app.mjs. Only there: --codex, a stand-in for the Codex of the ChatGPT
 * app, once more for each thing that stands before its own arguments, and --reports, one for drive/nhan.gs.
 */
import { app, BrowserWindow, dialog, nativeTheme, net, powerSaveBlocker, screen, session, shell } from 'electron';
import { once } from 'node:events';
import { createWriteStream, existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { startServer } from './board/server/server.js';
import { idle, nobody, shrink } from './claude.mjs';
import { isMac, offerTextMenu, showMenu } from './menu.mjs';
import { openSettings } from './settings.mjs';

const { values: options, positionals } = parseArgs({ args: process.argv.slice(1), options: { folder: { type: 'string' }, close: { type: 'boolean' }, quiet: { type: 'boolean' }, codex: { type: 'string', multiple: true }, reports: { type: 'string' } }, strict: false, allowPositionals: true });
const [asked] = [options.folder, positionals[0]].filter((one) => typeof one === 'string').map((one) => resolve(one));
// Windows keeps the folder that a program works in as it is, and whatever this one starts works there too, like the Claude app, which goes on when this one ends.
// Started by a double click on the program itself that would be its own folder, and no update could replace it.
try { process.chdir(homedir()); } catch { /* a home folder that is not there, e.g. on a network */ }
// Before the app is ready, or its icon would jump in the Dock. Windows does not know this.
if (options.quiet) app.setActivationPolicy?.('accessory');

/** Where boards are kept until a person chooses another folder. Not in Documents: there macOS asks first, and iCloud or OneDrive may take files away. */
const HOME = join(homedir(), 'Asset Board');
/** ms. What only waits for its turn to be saved is saved by then. */
const SOON = 700;
/** ms. A page or a server that has not answered by then has hung. */
const HUNG = 3000;
/** ms. A folder that has not answered by then lies on a disk that is not there any more. */
const GONE = 10_000;
const ASK_FOLDER = 'Chọn thư mục để lưu board và ảnh, ví dụ thư mục của game';
/** The ground of the page, see tokens.css: the window has it before the page is there. */
const GROUND = { light: '#f4f4f4', dark: '#1b1b1b' };

/** The open folder and its server. */
let board = null;
const settings = openSettings(join(app.getPath('userData'), 'settings.json'));
/** What went wrong, for whoever looks into it. Of the last start only. */
const notes = createWriteStream(join(app.getPath('userData'), 'asset-board.log'));
notes.on('error', () => undefined);
/** The address of the page holds its key, and that is for nobody's eyes. */
const bare = (text) => text.replace(/#ikame=[\w=-]+/g, '');
const log = (line) => { notes.write(`${new Date().toISOString()} ${bare(line)}\n`); };
const logError = (error) => { log(error?.stack ?? String(error)); board?.server.failed(isMac ? 'App Mac' : 'App Windows', error); };
process.on('uncaughtException', logError);
process.on('unhandledRejection', logError);

let win = null;

/** Whoever chose the folder of the boards, or one in it, means the folder around them. */
function folderOf(path) {
  const [, around] = /^(.*?[\\/])asset-board(?:[\\/].*)?$/.exec(path) ?? [];
  return around && existsSync(join(around, 'asset-board/boards')) ? resolve(around) : path;
}

/** Whoever has this app and nothing else can have pictures drawn: with the ChatGPT of this machine. */
const chatgpt = { isUsual: true, openAddress: (address) => { void shell.openExternal(address); }, ...(options.quiet && options.codex && { program: options.codex }) };

/** A folder of this app, and the way of the browser to the web: that one knows the proxy of the system. */
const ways = (name) => ({ folder: join(app.getPath('userData'), name), fetch: (address, more) => net.fetch(address, more) });
/** What is still to be told to the makers. */
const reports = { ...ways('reports'), ...(options.quiet && { address: options.reports ?? '' }) };
/** The AIs that write descriptions, and what the person lends to them. A test never looks into the home folder of whoever runs it, and starts no app of theirs. */
const writers = { ...ways('writers'), shrink, idle, comeBack, ...(options.quiet && { home: join(app.getPath('userData'), 'home'), claude: { app: nobody } }) };

async function start(folder) {
  if (folder === HOME) await mkdir(folder, { recursive: true });
  const starting = startServer({ project: folder, openFolder: (path) => { void shell.openPath(path); }, chatgpt, reports, writers, log });
  // A network disk may never answer, and everything else waits for this, even the end.
  const server = await Promise.race([starting, sleep(GONE)]);
  if (server) return { folder, server };
  starting.then((late) => late.stop()).catch(logError);
  throw new Error('Thư mục này không trả lời. Nếu nó nằm trên ổ mạng thì kiểm tra kết nối rồi thử lại.');
}

/** A server that cannot let go of its folder, e.g. because the disk is gone, holds nobody back. */
const stop = ({ server }) => Promise.race([server.stop(), sleep(HUNG)]).catch(logError);

/**
 * Whether the page has saved everything. Asked like this it sends at once what only waits for its turn, and says no as long as something is open, like a
 * picture in the edit window.
 */
const askPage = () => win.webContents.executeJavaScript(`dispatchEvent(new Event('beforeunload', { cancelable: true })) ? 'saved' : 'unsaved'`).catch(() => 'saved');
async function lookAtPage() {
  for (const end = Date.now() + SOON; ;) {
    const found = await Promise.race([askPage(), sleep(HUNG, 'silent')]);
    if (found !== 'unsaved' || Date.now() > end) return found;
    await sleep(50);
  }
}

const QUESTIONS = {
  unsaved: {
    message: 'Còn thay đổi chưa lưu',
    detail: 'Làm tiếp là mất phần chưa lưu. Đang sửa dở một ảnh thì quay lại rồi bấm “Lưu thành bản mới”. Board báo chưa lưu được thì quay lại xem thư mục hoặc ổ đĩa còn đó không.',
  },
  silent: { message: 'Asset Board đang không trả lời', detail: 'Có thể còn phần chưa lưu, ví dụ ảnh đang sửa dở. Quay lại để đợi thêm, hoặc làm tiếp và mất phần đó.' },
};
const drawing = (count) => ({
  message: `ChatGPT đang vẽ, còn ${count} ảnh`,
  detail: 'Làm tiếp là dừng vẽ: ảnh đang vẽ dở sẽ mất mà vẫn tính lượt. Các ảnh còn lại để đó, lần sau mở board này rồi bấm Vẽ tiếp.',
});

async function ask(question, anyway) {
  show();
  // Either way the button that changes nothing stands on the right: a Mac begins there, Windows on the left.
  const buttons = isMac ? ['Quay lại', anyway] : [anyway, 'Quay lại'];
  const back = buttons.indexOf('Quay lại');
  const { response } = await dialog.showMessageBox(win, { type: 'warning', ...question, buttons, defaultId: back, cancelId: back, noLink: true });
  return response !== back;
}

/** Asks before something is lost. `anyway`: the button that goes on all the same. `stops`: the server ends as well, and with it whatever ChatGPT still draws. */
async function mayLeave(anyway, stops = true) {
  const count = stops ? board.server.drawing() : 0;
  if (count && !(await ask(drawing(count), anyway))) return false;
  const found = await lookAtPage();
  if (found === 'saved') return true;
  if (!(await ask(QUESTIONS[found], anyway))) return false;
  // A page that hangs neither closes nor loads anything. Without its process it begins anew.
  if (await lookAtPage() === 'silent') {
    const gone = once(win.webContents, 'render-process-gone');
    win.webContents.forcefullyCrashRenderer();
    await gone;
  }
  return true;
}

/** One thing after the other: two folders that are opened at once would leave a server behind. */
let turn = Promise.resolve();
const inTurn = (job) => (turn = turn.then(job).catch(logError));

/** Opens a folder in place of the one that is open. Whatever goes wrong, that one stays. */
const open = (path) => inTurn(async () => {
  const folder = folderOf(path);
  if (folder === board.folder) { show(); return; }
  let next;
  try { next = await start(folder); } catch (error) {
    await dialog.showMessageBox(win, { type: 'warning', message: 'Không mở được thư mục này', detail: `${folder}\n\n${error.message}`, buttons: ['Đóng'], noLink: true });
    settings.forget(folder);
    refresh();
    return;
  }
  if (!(await mayLeave('Vẫn chuyển'))) { await stop(next); return; }
  const before = board;
  board = next;
  try { await show().loadURL(board.server.address()); } catch (error) {
    board = before;
    await stop(next);
    throw error;
  }
  // The side button of a mouse goes back without asking, here to a page whose server is about to stop.
  win.webContents.navigationHistory.clear();
  refresh();
  await stop(before);
});

/** What it is for, in the words of either system: a Mac shows the message, Windows the title. */
const CHOOSING = { properties: ['openDirectory', 'createDirectory'], buttonLabel: 'Mở', message: ASK_FOLDER, title: ASK_FOLDER };
let isChoosing = false;
async function choose() {
  if (isChoosing) return;
  isChoosing = true;
  const { filePaths: [path] } = await dialog.showOpenDialog(win, { ...CHOOSING, defaultPath: board.folder }).finally(() => { isChoosing = false; });
  if (path) await open(path);
}

const reload = () => inTurn(async () => { if (await mayLeave('Vẫn tải lại', false)) win.webContents.reload(); });

/**
 * A Mac that falls asleep by itself cuts the line to ChatGPT, and whatever is being drawn is lost and paid for. The person has nothing to do meanwhile and may
 * have gone. The screen goes dark as ever.
 */
let awake = null;
/** Whether something is open in the page that is not saved, as of a moment ago: when Windows shuts down it wants the answer at once, see makeWindow. */
let isUnsaved = false;
setInterval(() => {
  if (!isMac && win && !isLeaving) void askPage().then((found) => { isUnsaved = found === 'unsaved'; });
  const isDrawing = board?.server.isDrawing() ?? false;
  if (isDrawing && awake === null) awake = powerSaveBlocker.start('prevent-app-suspension');
  else if (!isDrawing && awake !== null) { powerSaveBlocker.stop(awake); awake = null; }
}, 5000);

/** The title, the menu and what is remembered say which folder is open. */
function refresh() {
  const { folder } = board;
  settings.open(folder);
  // A whole disk, like D:\, has no name of its own.
  win.setTitle(folder === HOME ? app.name : `${basename(folder) || folder} – ${app.name}`);
  win.setRepresentedFilename(folder);
  showMenu({ folder, home: HOME, recent: settings.recent(), open, choose, reload, reveal: () => { void shell.openPath(folder); }, tells: board.server.tells });
}

function show() {
  if (!options.quiet) { if (win.isMinimized()) win.restore(); win.show(); }
  return win;
}

/** The words are there that the person had to go to the Claude app for. When they are busy elsewhere by now, only the icon of this app tells them. */
function comeBack(isAwaited) {
  if (options.quiet || isLeaving) return;
  if (isAwaited) { show(); app.focus({ steal: true }); }
  // Either system may leave it in the background all the same.
  if (!win.isFocused()) win.flashFrame(true);
}

const keepPlace = () => settings.keepWindow({ bounds: win.getNormalBounds(), isMaximized: win.isMaximized() });
/** As it was the last time, unless that screen is gone. */
function lastPlace() {
  const { bounds, isMaximized } = settings.window() ?? {};
  const isSeen = bounds && screen.getAllDisplays().some(({ workArea: { x, y, width, height } }) =>
    bounds.x + bounds.width > x + 100 && bounds.x < x + width - 100 && bounds.y >= y - 20 && bounds.y < y + height - 100);
  return { bounds: isSeen ? bounds : { width: 1440, height: 900 }, isMaximized };
}

function makeWindow() {
  const { bounds, isMaximized } = lastPlace();
  win = new BrowserWindow({
    ...bounds, minWidth: 560, minHeight: 450, show: false, title: app.name, backgroundColor: nativeTheme.shouldUseDarkColors ? GROUND.dark : GROUND.light,
    // Vietnamese words would all be underlined as wrong.
    webPreferences: { spellcheck: false, backgroundThrottling: !options.quiet },
  });
  // Both show it at once, so they wait until there is something to see.
  win.once('ready-to-show', () => { if (isMaximized && !options.quiet) win.maximize(); show(); });
  // Windows draws no window that was never shown, so there it is shown and nothing of it can be seen or clicked.
  if (options.quiet && !isMac) { win.setOpacity(0); win.setIgnoreMouseEvents(true); win.setSkipTaskbar(true); win.showInactive(); }
  const { webContents } = win;
  win.on('page-title-updated', (event) => event.preventDefault());
  win.on('close', (event) => { if (!isLeaving) { event.preventDefault(); void end(); } });
  // The person was asked already, see mayLeave.
  webContents.on('will-prevent-unload', (event) => event.preventDefault());
  // Nothing but the page belongs in here, e.g. no picture that was dropped beside the canvas.
  webContents.on('will-navigate', (event) => { if (new URL(event.url).origin !== board.server.origin) event.preventDefault(); });
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  webContents.on('render-process-gone', (_event, { reason }) => { log(`the page is gone: ${reason}`); if (isLeaving) return; board.server.failed('Trang tự đóng', reason); webContents.reload(); });
  offerTextMenu(webContents);
  if (isMac) return;
  // Alt alone would take the keyboard away to the menu bar. Here it is held while a picture is moved or painted, and some people switch Unikey with it.
  webContents.on('before-input-event', (_event, { key }) => webContents.setIgnoreMenuShortcuts(key === 'Alt'));
  // Windows asks before it shuts down, signs out or restarts for an update, and after a yes the app is ended at once: nothing can be saved or asked then. After
  // a no it names the app and lets the person decide. Whoever goes back finds the question of the app. What is saved already stays in any case.
  win.on('query-session-end', (event) => { if (!isLeaving && (board.server.drawing() || isUnsaved)) { event.preventDefault(); void end(); } });
  win.on('session-end', keepPlace);
}

let [isLeaving, hasEnded] = [false, false];
/** While it asks or waits. Whoever tells the app once more to quit is not asked once more. */
let ending = null;
/** The page first, then the server: so its last changes are saved, and the folder is free for others. */
const end = () => (ending ??= inTurn(async () => {
  if (isLeaving || !(await mayLeave('Vẫn đóng'))) return;
  isLeaving = true;
  keepPlace();
  const closed = once(win, 'closed');
  win.close();
  await Promise.race([closed, sleep(HUNG).then(() => { if (!win.isDestroyed()) win.destroy(); })]);
  await stop(board);
  // What the page remembers for itself, like the place on each board.
  session.defaultSession.flushStorageData();
  hasEnded = true;
  app.quit();
}).finally(() => { ending = null; }));
app.on('before-quit', (event) => { if (!hasEnded) { event.preventDefault(); if (board) void end(); else app.exit(); } });
// end() decides when it is over.
app.on('window-all-closed', () => undefined);

/** The folder that was asked for or the last one. When it cannot be opened, e.g. because its disk is not there, the person chooses. */
async function startSomewhere() {
  for (let folder = asked ? folderOf(asked) : settings.recent()[0] ?? HOME; ;) {
    try { return await start(folder); } catch (error) {
      log(error.message);
      const ways = ['Chọn thư mục khác…', ...(folder === HOME ? [] : ['Mở thư mục Asset Board']), 'Thoát'];
      const { response } = await dialog.showMessageBox({ type: 'warning', message: 'Không mở được thư mục này', detail: `${folder}\n\n${error.message}`, buttons: ways, defaultId: 0, cancelId: ways.length - 1 });
      if (response === ways.length - 1) return null;
      if (response) { folder = HOME; continue; }
      const { filePaths: [path] } = await dialog.showOpenDialog(CHOOSING);
      if (path) folder = folderOf(path);
    }
  }
}

async function run() {
  await app.whenReady();
  app.setAboutPanelOptions({ applicationName: app.name, applicationVersion: app.getVersion(), version: '' });
  session.defaultSession.setPermissionRequestHandler((_contents, permission, answer) => answer(permission === 'clipboard-sanitized-write'));
  board = await startSomewhere();
  if (!board) { app.exit(); return; }
  makeWindow();
  refresh();
  // Told to quit while it was still loading: then it is end() that closed the window.
  await win.loadURL(board.server.address()).catch((error) => { if (!isLeaving) throw error; });
}

/** On Windows every double click starts the app once more, and that one hands over what it was to open and ends. */
app.on('second-instance', (_event, _line, _from, more) => {
  // The window is closed and the server stops: the next one begins as soon as this one is gone.
  if (more?.close) app.quit(); else if (isLeaving) app.relaunch(); else if (win && more?.folder) void open(more.folder); else if (win) show();
});
app.on('activate', () => { if (win && !isLeaving) show(); });
// Not awaited here: Electron is not ready before this file has come to its end.
if (!app.requestSingleInstanceLock({ folder: asked, close: options.close }) || options.close) app.exit();
else run().catch(async (error) => {
  logError(error);
  // Not showErrorBox: on Windows that one has "Error" for a title.
  await dialog.showMessageBox({ type: 'error', message: `${app.name} không mở được`, detail: bare(error.message), buttons: ['Đóng'], noLink: true });
  app.exit(1);
});
