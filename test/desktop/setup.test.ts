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

/** Versions that lie on machines already look for these, and nobody can change them any more, see src/server/updates.ts and desktop/replace.mjs. */
test('what an update from inside the app relies on is as it was: names, keys of the registry, the lock and the list', () => {
  for (const line of ['!define NAME "Asset Board"', '!define EXE "${NAME}.exe"', '!define FILES "asset-board-files.txt"', '!define KEY "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\AssetBoard"',
    '!define RUNS "$APPDATA\\${NAME}\\lockfile"', 'InstallDir "$LOCALAPPDATA\\Programs\\${NAME}"', 'InstallDirRegKey HKCU "${KEY}" "InstallLocation"', 'RequestExecutionLevel user']) assert.ok(script.includes(line), line);
  const install = inside('Section "" MAIN');
  for (const line of ['File "/oname=${FILES}" "${LIST}"', 'WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"', 'WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"']) assert.ok(install.includes(line), line);
  const release = inside('Function ${UN}Release');
  assert.ok(release.includes(`ExecWait '"$INSTDIR\\${'${EXE}'}" --close'`), 'the app that runs is asked to close');
  // The list has two bytes for each letter, and a folder has a \ at its end.
  const remove = inside('Function ${UN}Remove');
  assert.ok(remove.includes('FileReadUTF16LE $1 $2') && remove.includes('${If} $3 == "\\"'));
  const packed = readFileSync(join(import.meta.dirname, '../../desktop/windows.mjs'), 'utf8');
  assert.match(packed, /`\\uFEFF\$\{list\(\)\}`, 'utf16le'/);
});

test('an installer that was started without any option opens the app at its end, and a silent one does not', () => {
  const lines = inside('Function .onInstSuccess');
  assert.deepEqual(lines.slice(0, 3), ['${If} ${Silent}', 'Return', '${EndIf}']);
  const starts = lines.filter((line) => line.startsWith('Exec '));
  assert.equal(starts.length, 2, 'as the person, and by way of the desktop when an administrator has started it');
  for (const line of starts) assert.ok(line.includes('"$INSTDIR\\${EXE}"'), line);
  assert.ok(!script.some((line) => /^SilentInstall\b/.test(line)), 'it is never silent by itself');
});

test('a new version whose program a virus scanner took away makes room for the old one again, and the person reads why', () => {
  const lines = inside('Section "" MAIN');
  const [moved, missing, cleared] = ['Call Move', '${IfNot} ${FileExists} "$INSTDIR\\${EXE}"', 'Call Clear'].map((line) => lines.indexOf(line));
  // The old version is gone for good behind the last of these.
  assert.ok(moved! < missing! && missing! < cleared!, `${[moved, missing, cleared]}`);
  assert.deepEqual(lines.slice(missing! + 1, missing! + 3), ['Rename "$INSTDIR" "$INSTDIR.new"', 'Rename "$INSTDIR.old" "$INSTDIR"']);
  assert.match(lines[missing! + 3]!, /^Abort "Phần mềm diệt virus/);
});
