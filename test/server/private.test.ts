/** What is taken out of a text before it leaves this machine, and what stays because it helps to find a fault. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHider, plainly } from '../../src/server/private.ts';
import { timeOf } from '../speed.ts';

const mac = createHider([['/Users/lan/Game Tết', 'dự án:'], ['/Applications/Asset Board.app/Contents/Resources/app/board', 'app:'], ['http://127.0.0.1:20311', 'trang:'], ['/Users/lan', '~']]);
const windows = createHider([['C:\\Users\\Lan Nguyen\\Games\\Candy', 'dự án:'], ['C:\\Users\\Lan Nguyen', '~']]);

test('what lies in the project or in the app keeps its place there', () => {
  for (const [text, want] of [
    ["ENOENT: no such file or directory, open '/Users/lan/Game Tết/asset-board/boards/x/a.png'", "ENOENT: no such file or directory, open 'dự án:/asset-board/boards/x/a.png'"],
    ['at put (file:///Applications/Asset%20Board.app/Contents/Resources/app/board/server/disk.js:120:11)', 'at put (app:/server/disk.js:120:11)'],
    ['at http://127.0.0.1:20311/web/app/edits.js:12:3', 'at trang:/web/app/edits.js:12:3'],
    ['at node:internal/fs/promises:639:25', 'at node:internal/fs/promises:639:25'],
  ] as const) assert.equal(mac(text), want);
  assert.equal(windows("open 'C:\\Users\\Lan Nguyen\\Games\\Candy\\asset-board\\a.png'"), "open 'dự án:\\asset-board\\a.png'");
  assert.equal(windows('not found: C:/Users/Lan Nguyen/Games/Candy/asset-board/refs/a.png'), 'not found: dự án:/asset-board/refs/a.png', 'as an agent writes it');
});

test('any other path loses its folders, however it is written', () => {
  const name = /Kh[aá]ch|mật|Lan|lan|nas|Disk/;
  for (const text of [
    "open '/Users/lan/Khách ABC/Dự án mật/x y.png'", '/Volumes/Khách ABC/Dự án mật/ref 1.png', '“/Volumes/Khách/mật/x.png”', '[/Volumes/Khách/x.png]', 'path:/Volumes/Khách/x.png',
    'smb://nas/Khách/x.png', "'/Volumes/Lan's Disk/Khách ABC/x.png'", '~/Khách/x.png', 'lan.nguyen@example.com', 'Máy “Lans-MacBook-Pro.local” đang sửa project này',
  ]) assert.doesNotMatch(mac(text), name, text);
  for (const text of ["open 'C:\\Users\\Lan Nguyen\\Khach-ABC\\x.png'", 'D:\\Khach ABC\\mật\\x.png', '\\\\nas\\Khach\\x.png', 'C:/Khach ABC/x.png']) assert.doesNotMatch(windows(text), /Khach|mật|Lan|nas/, text);
});

test('the number that OpenAI has for an account is taken out as well', () => {
  assert.equal(mac('Rate limit reached for gpt-image-2 in organization org-AbCdEfGh1JkLmNoPqRsTuVwX on tokens per min'), 'Rate limit reached for gpt-image-2 in organization (tài khoản) on tokens per min');
  for (const text of ['user-avatar-frame-gold-large', 'org-chart-icon', 'proj_icon']) assert.equal(mac(text), text, 'the name of an item');
});

test('words that a person typed stay as they are', () => {
  for (const text of ['gấu / thỏ / voi', 'và/hoặc nơ đỏ, tỉ lệ 1/2', 'Gấu bông như @Gấu 1', '20/30 px, 3:4', '1 / 2 / 3', 'nửa đen/nửa trắng (trái/phải)']) assert.equal(mac(text), text);
});

test('a picture that somebody has pasted as text, or that a tool has put into its error, holds nobody up', () => {
  for (const [name, part] of [['of a picture', '/9j/4AAQSkZJRgABAQ'], ['without any sign', 'a'], ['with dots', 'a.'], ['with slashes', '/a'], ['with quotes', '"/a '], ['with @', 'a@']] as const) {
    const time = timeOf(() => mac(part.repeat(200_000 / part.length)));
    assert.ok(time < 1000, `${name}: ${Math.round(time)} ms`);
  }
});

test('of what another program says only the beginning gets into the log, without quotes and ids', () => {
  assert.equal(plainly('Decode error for https://x.test/a: missing `y`; content-type=application/json; body={"user_id":"user-AbC123def456"}'), 'Decode error for (địa chỉ) missing `y`');
  assert.equal(plainly('I cannot draw “món bí mật” for account 7f3b2c1d-aaaa-bbbb-cccc-1234567890ab'), 'I cannot draw "…" for account …');
  assert.ok(plainly('a '.repeat(900)).length <= 200);
});
