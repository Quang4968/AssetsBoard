/**
 * Nhận quyết định và lỗi mà Asset Board gửi về, ghi thành từng dòng trong bảng tính này.
 *
 * Cài một lần, làm theo docs/gui-ve-drive.md:
 *   1. Dán cả file này vào Tiện ích mở rộng > Apps Script của bảng tính, bấm Lưu.
 *   2. Chọn hàm caiDat rồi bấm Chạy, cho phép khi Google hỏi.
 *   3. Triển khai > Tạo bản triển khai mới > Ứng dụng web. Thực thi dưới tên: Tôi. Ai có quyền truy cập: Bất kỳ ai.
 *
 * Ai có địa chỉ của ứng dụng web chỉ thêm được dòng mới. Địa chỉ đó không đọc, sửa hay xoá được gì.
 */

/** Letters in one cell, rows in one call, and rows in one day: whoever got hold of the address shall not fill the sheet at one go. */
const [LONGEST, MOST, A_DAY] = [3000, 500, 20000];
const FORMATS = { at: 'yyyy-mm-dd hh:mm:ss', count: '0', after: '0' };

/**
 * The tabs, and under which title each part of a report goes. The titles are what counts: whoever looks after the sheet may move columns, add some of their own,
 * and rename or sort a tab. What a newer app sends beside these goes under "Khác", so nothing is lost and this file can stay as it is.
 */
const TABS = {
  decision: {
    name: 'Quyết định',
    columns: [
      ['Lúc', 'at'], ['Máy', 'machine'], ['Dự án', 'project'], ['Board', 'board'], ['Việc', 'what'], ['Món', 'item'], ['Mã món', 'code'], ['Phong cách', 'style'],
      ['Người vẽ', 'artist'], ['Mô tả đã gõ', 'words'], ['Số ảnh', 'count'], ['Sau (giây)', 'after'], ['Chi tiết', 'more'],
      ['Bản app', 'version'], ['Hệ máy', 'system'], ['Phiên', 'session'], ['Khác', null], ['Mã', 'id'],
    ],
  },
  error: {
    name: 'Lỗi',
    columns: [
      ['Lúc', 'at'], ['Máy', 'machine'], ['Dự án', 'project'], ['Board', 'board'], ['Người dùng thấy', 'shown'], ['Nguyên nhân', 'cause'], ['Ở đâu', 'what'], ['Vừa làm', 'doing'],
      ['Món', 'item'], ['Phong cách', 'style'], ['Người vẽ', 'artist'], ['Mô tả đã gõ', 'words'], ['Số ảnh', 'count'], ['Sau (giây)', 'after'], ['Chi tiết', 'more'],
      ['Bản app', 'version'], ['Hệ máy', 'system'], ['Phiên', 'session'], ['Khác', null], ['Mã', 'id'],
    ],
  },
};

/** Chạy hàm này một lần sau khi dán. Chạy lại cũng không mất gì. */
function caiDat() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  // A web app does not know which sheet it belongs to.
  remembered().setProperty('book', book.getId());
  book.setSpreadsheetTimeZone('Asia/Ho_Chi_Minh');
  for (const kind of Object.keys(TABS)) tabOf(book, kind);
  Logger.log('Xong bước 4. Giờ bấm Triển khai > Tạo bản triển khai mới > Ứng dụng web.');
}

/** Opened in a browser it only says that it is there. */
function doGet() {
  const isSetUp = Boolean(remembered().getProperty('book'));
  return answer(isSetUp ? { ok: true, app: 'Asset Board' } : { ok: false, error: NOT_SET_UP });
}

function doPost(e) {
  try {
    const { events } = JSON.parse(e.postData.contents);
    if (!Array.isArray(events) || events.length > MOST) throw new Error(`Cần một danh sách nhiều nhất ${MOST} dòng.`);
    const id = remembered().getProperty('book');
    if (!id) throw new Error(NOT_SET_UP);
    const lock = LockService.getScriptLock();
    // Two apps that send at the same moment would write into the same rows.
    lock.waitLock(25000);
    try {
      const [cache, today] = [CacheService.getScriptCache(), `rows ${new Date().toISOString().slice(0, 10)}`];
      const before = Number(cache.get(today)) || 0;
      if (before + events.length > A_DAY) throw new Error('Hôm nay đã nhận đủ số dòng cho phép.');
      const book = SpreadsheetApp.openById(id);
      const those = events.filter((one) => one && typeof one === 'object');
      let added = 0;
      for (const kind of Object.keys(TABS)) added += add(book, kind, those.filter((one) => (one.kind === 'error' ? 'error' : 'decision') === kind));
      SpreadsheetApp.flush();
      cache.put(today, String(before + added), 21600);
      return answer({ ok: true, added });
    } finally { lock.releaseLock(); }
  } catch (error) { return answer({ ok: false, error: String((error && error.message) || error) }); }
}

const NOT_SET_UP = 'Chưa chạy hàm caiDat trong Apps Script.';
const remembered = () => PropertiesService.getScriptProperties();
/** A script cannot answer with another status than 200: whoever asks has to look at `ok`. */
const answer = (what) => ContentService.createTextOutput(JSON.stringify(what)).setMimeType(ContentService.MimeType.JSON);

/** Adds the rows that are not there yet: one whose answer got lost is sent once more. Returns how many. */
function add(book, kind, events) {
  if (!events.length) return 0;
  const { columns } = TABS[kind];
  const tab = tabOf(book, kind);
  const { at, isOld } = placesOf(tab, columns);
  const [first, id] = [at[0], at[at.length - 1]];
  const all = tab.getLastRow() - 1;
  const down = (column) => (all > 0 ? tab.getRange(2, column, all, 1).getValues().map(([value]) => String(value)) : []);
  const [times, ids] = [down(first), down(id)];
  // Below the last row of ours there may be boxes to tick, or a sum. Without its two marks nobody can tell where our rows end.
  let end = isOld ? Math.max(all, 0) : 0;
  if (!isOld) for (let n = 0; n < ids.length; n++) if (ids[n] || times[n]) end = n + 1;
  const known = new Set(ids);
  const fresh = events.filter((one) => one.id && !known.has(String(one.id)) && known.add(String(one.id)));
  if (!fresh.length) return 0;
  const top = end + 2;
  const lacking = top + fresh.length - 1 - tab.getMaxRows();
  if (lacking > 0) tab.insertRowsAfter(tab.getMaxRows(), lacking);
  const rows = fresh.map((one) => rowOf(one, columns));
  for (const [from, to] of runsOf(at)) {
    const place = tab.getRange(top, at[from], fresh.length, to - from + 1);
    // As text, or the code 0101 of an item would become the number 101.
    place.setNumberFormats(fresh.map(() => columns.slice(from, to + 1).map(([, key]) => FORMATS[key] || '@')));
    place.setValues(rows.map((row) => row.slice(from, to + 1)));
  }
  // What was behind an error has many lines, and a row would grow with them.
  tab.setRowHeightsForced(top, fresh.length, 21);
  return fresh.length;
}

/**
 * In which column of the sheet each of ours is, by its title. One that somebody removed comes back at the right end. `isOld`: neither of the two that every row
 * has was there any more, though there are rows.
 */
function placesOf(tab, columns) {
  const wide = tab.getLastColumn();
  const titles = wide ? tab.getRange(1, 1, 1, wide).getValues()[0].map((title) => String(title).trim()) : [];
  const [hasTime, hasId] = [columns[0], columns[columns.length - 1]].map(([title]) => titles.includes(title));
  for (const [title] of columns) {
    if (titles.includes(title)) continue;
    titles.push(title);
    if (titles.length > tab.getMaxColumns()) tab.insertColumnsAfter(tab.getMaxColumns(), 1);
    tab.getRange(1, titles.length, 1, 1).setValues([[title]]).setFontWeight('bold');
  }
  return { at: columns.map(([title]) => titles.indexOf(title) + 1), isOld: !hasTime && !hasId };
}

/** Columns that stand side by side in the sheet as well are written at once: from the first to the last of each run. */
function runsOf(at) {
  const runs = [];
  at.forEach((column, n) => { if (n && column === at[n - 1] + 1) runs[runs.length - 1][1] = n; else runs.push([n, n]); });
  return runs;
}

function rowOf(one, columns) {
  const known = columns.map(([, key]) => key);
  const others = Object.keys(one).filter((key) => key !== 'kind' && !known.includes(key));
  const rest = others.length ? JSON.stringify(Object.fromEntries(others.map((key) => [key, one[key]]))) : '';
  return columns.map(([, key]) => cell(key, key === null ? rest : one[key]));
}

function cell(key, value) {
  if (value === undefined || value === null) return '';
  if (key === 'at') { const at = new Date(value); return isNaN(at) ? '' : at; }
  if (typeof value === 'number') return value;
  const text = (typeof value === 'string' ? value : JSON.stringify(value)).slice(0, LONGEST);
  // Anybody who has the address can write here, and what begins like this could be taken for a formula that reads the sheet.
  return /^[=+\-@']/.test(text) ? ` ${text}` : text;
}

/** The tab, also when somebody has called it otherwise since, and made anew when it was removed. */
function tabOf(book, kind) {
  const { name, columns } = TABS[kind];
  const id = remembered().getProperty(kind);
  const there = book.getSheets().find((one) => String(one.getSheetId()) === id) || book.getSheetByName(name);
  const tab = there || book.insertSheet(name);
  if (String(tab.getSheetId()) !== id) remembered().setProperty(kind, String(tab.getSheetId()));
  if (there) return there;
  tab.getRange(1, 1, 1, columns.length).setValues([columns.map(([title]) => title)]).setFontWeight('bold');
  tab.setFrozenRows(1);
  // Otherwise a time does not fit, and only ##### is seen.
  tab.setColumnWidth(1, 150);
  // Empty cells count for how much a sheet may hold.
  tab.deleteColumns(columns.length + 1, tab.getMaxColumns() - columns.length);
  return tab;
}
