/**
 * A stand-in for Google around drive/nhan.gs: the script runs as it is, on sheets in memory, behind a web address that answers the way a web app of Google does,
 * through another address. As far as the script goes it behaves like the real thing: what lies outside of a sheet cannot be written, and a text that begins
 * with = is a formula.
 */
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import vm from 'node:vm';

const SCRIPT = join(import.meta.dirname, '../drive/nhan.gs');

function sheet(name, id) {
  const [cells, formats] = [[], []];
  let [rows, columns] = [1000, 26];
  const isFull = (value) => value !== '' && value !== undefined;
  const place = (top, left, height, width) => {
    if (top < 1 || left < 1 || height < 1 || width < 1 || top + height - 1 > rows || left + width - 1 > columns) throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
    const put = (grid, values) => {
      if (values.length !== height || values.some((row) => row.length !== width)) throw new Error('The number of rows or columns in the data does not match the range.');
      values.forEach((row, r) => { row.forEach((value, c) => { (grid[top - 1 + r] ??= [])[left - 1 + c] = value; }); });
    };
    const it = {
      getValues: () => Array.from({ length: height }, (_, r) => Array.from({ length: width }, (_, c) => cells[top - 1 + r]?.[left - 1 + c] ?? '')),
      setValues(values) { put(cells, values.map((row) => row.map((value) => (typeof value === 'string' && value.startsWith('=') ? { formula: value } : value)))); return it; },
      setNumberFormats(values) { put(formats, values); return it; },
      setFontWeight: () => it,
    };
    return it;
  };
  return {
    name, cells, formats,
    getSheetId: () => id, getRange: place, setFrozenRows() {}, setColumnWidth() {}, setRowHeightsForced() {},
    getLastRow: () => cells.findLastIndex((row) => row?.some(isFull)) + 1, getMaxRows: () => rows,
    getLastColumn: () => Math.max(0, ...cells.map((row) => (row ?? []).findLastIndex(isFull) + 1)), getMaxColumns: () => columns,
    insertRowsAfter(after, count) { if (after !== rows) throw new Error('only at the end'); rows += count; },
    insertColumnsAfter(after, count) { if (after !== columns) throw new Error('only at the end'); columns += count; },
    deleteColumns(from, count) { if (from + count - 1 !== columns) throw new Error('only at the end'); columns -= count; },
  };
}

/** The services of Google that the script asks for. */
function services() {
  const [sheets, properties, cache] = [[], new Map(), new Map()];
  let count = 0;
  const book = {
    getId: () => 'book-1', setSpreadsheetTimeZone() {}, getSheets: () => [...sheets], getSheetByName: (name) => sheets.find((one) => one.name === name) ?? null,
    insertSheet(name) { const made = sheet(name, 100 + count++); sheets.push(made); return made; },
  };
  let isLocked = false;
  return {
    sheets,
    globals: {
      SpreadsheetApp: { getActiveSpreadsheet: () => book, openById(id) { if (id !== 'book-1') throw new Error('No item with the given ID could be found.'); return book; }, flush() {} },
      PropertiesService: { getScriptProperties: () => ({ getProperty: (key) => properties.get(key) ?? null, setProperty: (key, value) => { properties.set(key, value); } }) },
      CacheService: { getScriptCache: () => ({ get: (key) => cache.get(key) ?? null, put: (key, value) => { cache.set(key, value); } }) },
      LockService: { getScriptLock: () => ({ waitLock() { if (isLocked) throw new Error('Lock timeout'); isLocked = true; }, releaseLock() { isLocked = false; } }) },
      ContentService: { MimeType: { JSON: 'application/json' }, createTextOutput: (text) => ({ text, setMimeType() { return this; } }) },
      Logger: { log() {} },
    },
  };
}

/** `isSetUp`: caiDat was run. The rest is told in fake-drive.d.mts. */
export async function fakeDrive({ isSetUp = true, port = 0 } = {}) {
  const { sheets, globals } = services();
  const script = vm.createContext(globals);
  vm.runInContext(readFileSync(SCRIPT, 'utf8'), script);
  if (isSetUp) script.caiDat();
  const drive = { trouble: null, calls: [] };
  const answers = new Map();
  const server = createServer((request, response) => {
    const { pathname, searchParams } = new URL(request.url, 'http://localhost');
    let body = '';
    request.on('data', (part) => { body += part; });
    request.on('end', () => {
      if (pathname === '/echo') { response.writeHead(200, { 'content-type': 'application/json' }).end(answers.get(searchParams.get('n')) ?? '{}'); return; }
      if (pathname !== '/exec') { response.writeHead(404).end(); return; }
      if (request.method === 'POST') drive.calls.push(body);
      if (drive.trouble === 'silent') { request.socket.destroy(); return; }
      if (drive.trouble === 'slow') return;
      if (drive.trouble === 'page') { response.writeHead(200, { 'content-type': 'text/html' }).end('<!DOCTYPE html><title>Sign in</title>'); return; }
      const { text } = request.method === 'POST' ? script.doPost({ postData: { contents: body, type: request.headers['content-type'] } }) : script.doGet();
      if (drive.trouble === 'lost') { request.socket.destroy(); return; }
      const n = String(answers.size + 1);
      answers.set(n, text);
      response.writeHead(302, { location: `http://127.0.0.1:${server.address().port}/echo?n=${n}` }).end();
    });
  });
  await new Promise((done) => { server.listen(port, '127.0.0.1', done); });
  /** The rows of a tab as objects, by the titles of its columns. */
  drive.rows = (name) => {
    const [titles = [], ...rows] = sheets.find((one) => one.name === name)?.cells ?? [];
    return rows.map((row) => Object.fromEntries(titles.map((title, n) => [title, row[n] ?? ''])));
  };
  drive.sheets = sheets;
  drive.script = script;
  drive.address = `http://127.0.0.1:${server.address().port}/exec`;
  drive.stop = () => new Promise((done) => { server.close(done); server.closeAllConnections(); });
  return drive;
}
