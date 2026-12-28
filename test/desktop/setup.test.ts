/** The installer for Windows, as far as its script tells: how a person gets out of its windows, and what these say. It runs on Windows only. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const script = readFileSync(join(import.meta.dirname, '../../desktop/setup.nsi'), 'utf8').split(/\r?\n/).map((line) => line.trim());
/** The lines of a function or a section, by the line it begins with. */
function inside(start: string): string[] {
  const at = script.indexOf(start);
  return script.slice(at + 1, script.findIndex((line, n) => n > at && /^(Function|Section)End$/.test(line)));
}

test('the window of the uninstaller closes by itself once the program is gone: the button that would close it then is hidden', () => {
  assert.ok(script.includes('!define MUI_PAGE_CUSTOMFUNCTION_SHOW un.Plain'));
  // NSIS takes AutoCloseWindow for the installer only.
  assert.ok(inside('Section "Uninstall"').includes('SetAutoClose true'));
});

test('the uninstaller says of the program where it lies, and not of the boards that the sentence above it is about', () => {
  const [, label = ''] = script.map((line) => /^!define MUI_UNCONFIRMPAGE_TEXT_LOCATION "(.*)"$/.exec(line)).find(Boolean) ?? [];
  assert.match(label, /^Chương trình/);
  // The page has room for so many letters and cuts off the rest.
  assert.ok(label.length <= 16, label);
});

test('a new version whose program a virus scanner took away makes room for the old one again, and the person reads why', () => {
  const lines = inside('Section "" MAIN');
  const [moved, missing, cleared] = ['Call Move', '${IfNot} ${FileExists} "$INSTDIR\\${EXE}"', 'Call Clear'].map((line) => lines.indexOf(line));
  // The old version is gone for good behind the last of these.
  assert.ok(moved! < missing! && missing! < cleared!, `${[moved, missing, cleared]}`);
  assert.deepEqual(lines.slice(missing! + 1, missing! + 3), ['Rename "$INSTDIR" "$INSTDIR.new"', 'Rename "$INSTDIR.old" "$INSTDIR"']);
  assert.match(lines[missing! + 3]!, /^Abort "Phần mềm diệt virus/);
});
