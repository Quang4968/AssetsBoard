/** The menu bar of the app, and the menu of a text field. What the page does by keys it goes on doing itself: it gets every key first. */
import { app, Menu } from 'electron';
import { homedir } from 'node:os';

export const isMac = process.platform === 'darwin';

const LINE = { type: 'separator' };
/** Shows the window about new versions, by the button for it in the window with the keys, and says whether it came. */
const SHOW_UPDATE = `document.querySelector('.help-button')?.click(); document.querySelector('.help-update')?.click(); document.querySelector('dialog.update') !== null`;
/** Its button, not its key: that one would end up in the text of whoever is writing. */
const SHOW_KEYS = `document.querySelector('.help-button')?.click()`;
/** In the window with the keys stands the button for what is told to whoever makes this app, where anything is. */
const SHOW_REPORTS = `${SHOW_KEYS}; document.querySelector('.help-reports')?.click()`;
/** A slider or a tick has the keyboard as well, but no text. */
const IS_WRITING = `Boolean(document.activeElement?.matches('textarea, [contenteditable], input:not([type="range"], [type="checkbox"], [type="color"], [type="file"])'))`;

/** Fails too when the page is broken: it may be the very version that has to be replaced. */
export const showUpdate = async (contents) => { if (!await contents.executeJavaScript(SHOW_UPDATE)) throw new Error('the page shows no window about new versions'); };

/** Presses a key in the page, as if the person had done it. */
const press = (contents, keyCode, ...modifiers) => { for (const type of ['keyDown', 'keyUp']) contents.sendInputEvent({ type, keyCode, modifiers }); };

/** A line that means the text while somebody writes and the canvas otherwise. `edits`: what the browser does with text. */
const both = (label, keys, edits, keyCode, ...modifiers) => ({
  // On Windows the page and its fields do all of these keys by themselves, so there the line only shows them. A Mac does not look at this.
  label, accelerator: keys, registerAccelerator: false,
  async click(_item, win, { triggeredByAccelerator }) {
    if (!win) return;
    // The page had these keys already and did not want them: they are for the text. On Windows a line chosen with the keyboard says the same of itself.
    if ((isMac && triggeredByAccelerator) || await win.webContents.executeJavaScript(IS_WRITING)) win.webContents[edits]();
    else press(win.webContents, keyCode, isMac ? 'meta' : 'control', ...modifiers);
  },
});

/** As a line of the menu, where a single & would be swallowed. */
const short = (folder) => (folder.startsWith(`${homedir()}/`) ? `~${folder.slice(homedir().length)}` : folder).replaceAll('&', '&&');

export function showMenu({ folder, home, recent, open, choose, reveal, reload, tells, lookForUpdate }) {
  const others = recent.filter((one) => one !== folder);
  const [about, quit] = [{ role: 'about', label: `Giới thiệu ${app.name}` }, { role: 'quit', label: `Thoát ${app.name}` }];
  // Only where there is anything to look at, see updates in main.mjs.
  const update = lookForUpdate ? [{ label: 'Kiểm tra bản mới…', click: () => { void lookForUpdate(); } }] : [];
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    // Windows has neither a menu of the app itself nor one of its windows: what is needed of them stands under "Tệp" and "Trợ giúp".
    ...(isMac ? [{ label: app.name, submenu: [
      about, ...update, LINE,
      { role: 'hide', label: `Ẩn ${app.name}` }, { role: 'hideOthers', label: 'Ẩn các app khác' }, { role: 'unhide', label: 'Hiện tất cả' }, LINE,
      quit,
    ] }] : []),
    { label: 'Tệp', submenu: [
      { label: 'Mở thư mục khác…', accelerator: 'CommandOrControl+O', click: () => { void choose(); } },
      { label: 'Mở gần đây', enabled: others.length > 0, submenu: others.map((one) => ({ label: short(one), click: () => { void open(one); } })) },
      { label: 'Mở thư mục Asset Board', enabled: folder !== home, click: () => { void open(home); } }, LINE,
      { label: `Hiện thư mục đang mở trong ${isMac ? 'Finder' : 'File Explorer'}`, click: reveal }, LINE,
      // Alt+F4 is done by Windows, the line only shows it.
      isMac ? { role: 'close', label: 'Đóng' } : { ...quit, accelerator: 'Alt+F4', registerAccelerator: false },
    ] },
    { label: 'Sửa', submenu: [
      both('Hoàn tác', 'CommandOrControl+Z', 'undo', 'Z'), both('Làm lại', isMac ? 'Shift+Command+Z' : 'Control+Y', 'redo', 'Z', 'shift'), LINE,
      { role: 'cut', label: 'Cắt' }, { role: 'copy', label: 'Chép' }, { role: 'paste', label: 'Dán' }, both('Chọn hết', 'CommandOrControl+A', 'selectAll', 'A'),
    ] },
    { label: 'Xem', submenu: [
      { label: 'Tải lại', accelerator: 'CommandOrControl+R', click: () => { void reload(); } }, LINE,
      // Not the role: macOS would show that line twice.
      { label: 'Toàn màn hình', accelerator: isMac ? 'Control+Command+F' : 'F11', click: (_item, win) => { win?.setFullScreen(!win.isFullScreen()); } },
    ] },
    ...(isMac ? [{ label: 'Cửa sổ', role: 'window', submenu: [
      { role: 'minimize', label: 'Thu nhỏ' }, { role: 'zoom', label: 'Phóng to' }, LINE, { role: 'front', label: 'Đưa tất cả lên trước' },
    ] }] : []),
    { label: 'Trợ giúp', role: 'help', submenu: [
      { label: 'Phím tắt', click: (_item, win) => { void win?.webContents.executeJavaScript(SHOW_KEYS); } },
      ...(tells ? [{ label: 'Dữ liệu gửi về nhóm làm app…', click: (_item, win) => { void win?.webContents.executeJavaScript(SHOW_REPORTS); } }] : []),
      ...(isMac ? [] : [LINE, ...update, about]),
    ] },
  ]));
}

/** Without a browser around it a text field has no menu of its own. Where the page has one, on the canvas, this one does not come. */
export function offerTextMenu(contents) {
  contents.on('context-menu', (_event, { isEditable, selectionText, editFlags }) => {
    if (!isEditable && !selectionText.trim()) return;
    Menu.buildFromTemplate([
      { role: 'cut', label: 'Cắt', enabled: editFlags.canCut, visible: isEditable }, { role: 'copy', label: 'Chép', enabled: editFlags.canCopy },
      { role: 'paste', label: 'Dán', enabled: editFlags.canPaste, visible: isEditable }, { ...LINE, visible: isEditable },
      { role: 'selectAll', label: 'Chọn hết', enabled: editFlags.canSelectAll, visible: isEditable },
    ]).popup();
  });
}
