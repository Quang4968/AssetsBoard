// Tries Gemini on this machine with the real program of Google, the Antigravity CLI (agy), in a temporary folder and without the rest of the board. Only for somebody who
// sits at it, with their own account. Without an option it only says what it would do. With one it says so too, and begins when Enter is pressed.
//   node dev/try-agy.mjs --look       finds the program, starts it and says how it is. Nothing is asked
//   node dev/try-agy.mjs --get        the same, but fetches the program first
//   node dev/try-agy.mjs --sign-in    the same, and opens the page of Google when nobody is signed in
//   node dev/try-agy.mjs --ask        the same, and puts one short question with one small picture
//   --ours     only the copy that was fetched here counts, not one that the person has. --remove: takes that away in the end. --yes: nobody has to press Enter
//   --play <scenario.json>    with dev/fake-agy.mjs in place of the real one, to try this script itself
// What it prints holds times, states, numbers, kinds of trouble and the words of Gemini, never an account.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { jobFor } from '../src/core/writing.ts';
import { createAgy } from '../src/server/agy.ts';
import { createPrograms } from '../src/server/agyprogram.ts';
import { fakeGoogle, programFor } from './fake-google.mjs';
import { encodePng } from './png.mjs';

const flag = { type: 'boolean' };
const { values: does } = parseArgs({ options: { look: flag, get: flag, 'sign-in': flag, ask: flag, ours: flag, remove: flag, yes: flag, play: { type: 'string' } } });
const { version } = JSON.parse(readFileSync(join(import.meta.dirname, '../package.json'), 'utf8'));
const isWindows = process.platform === 'win32';
const folder = join(tmpdir(), 'asset-board-thu-gemini');
const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });

const steps = [
  does.get && `Tải Antigravity CLI bản Google đang phát hành, khoảng ${isWindows ? 330 : 110} MB, vào ${folder}. Không cài gì vào máy.`,
  `Tìm Antigravity CLI ${does.ours ? 'đã tải' : 'trên máy này, bản của bạn trước, rồi bản đã tải'} vào ${folder}. Xem số phiên bản và chữ ký của Google.`,
  'Khởi động nó như Asset Board sẽ làm và xem đã đăng nhập chưa. Chưa hỏi Gemini câu nào. MCP server bạn đã cài cho Antigravity cũng chạy theo.',
  does['sign-in'] && 'Nếu chưa đăng nhập: chương trình đó mở trang của Google trong trình duyệt. Bạn tự đăng nhập ở đó, script này không thấy gì của tài khoản.',
  does.ask && 'Gửi Gemini đúng một câu hỏi ngắn kèm một ảnh nhỏ tự vẽ (hình tròn đỏ có chấm trắng). Câu này trừ vào lượt của tài khoản.',
  does.ask && 'Tắt chương trình rồi nhờ chính nó xoá hội thoại vừa tạo.',
  does.remove && `Xoá ${folder}.`,
].filter(Boolean);
console.log(`Sẽ làm lần lượt:\n${steps.map((one, n) => `  ${n + 1}. ${one}`).join('\n')}\n`);
if (![does.look, does.get, does['sign-in'], does.ask].some(Boolean)) { console.log('Chưa làm gì cả. Thêm --look, --get, --sign-in hoặc --ask vào sau lệnh để bắt đầu.'); process.exit(0); }
if (!does.yes) {
  if (!process.stdin.isTTY) { console.log('Chưa làm gì cả. Chạy trong Terminal rồi nhấn Enter, hoặc thêm --yes.'); process.exit(1); }
  const keys = createInterface({ input: process.stdin, output: process.stdout });
  await keys.question('Nhấn Enter để bắt đầu, Ctrl+C để thôi. ');
  keys.close();
}

const start = Date.now();
const say = (words) => console.log(`${((Date.now() - start) / 1000).toFixed(1).padStart(6)} s  ${words}`);
const lines = [];
const log = (line) => { lines.push(line); say(line); };
mkdirSync(folder, { recursive: true });
const home = does.ours || does.play ? join(folder, 'home') : undefined;
const program = does.play && [process.execPath, join(import.meta.dirname, 'fake-agy.mjs'), resolve(does.play)];
const web = does.play ? fakeGoogle({ program: programFor(resolve(does.play)) }).fetch : fetch;
const gemini = createAgy({ version, folder, home, fetch: web, log, ...(program && { program }), times: { idle: 1500, settle: 1500, kept: 0, fresh: 0, calm: 5000 } });

let failed = false;
const tell = ({ kind, message }) => { failed = true; say(`không được (${kind}): ${message}`); };
/** Looks until `isOver`, and says what changes. */
async function follow(isOver) {
  for (let last = ''; ;) {
    const now = await gemini.look().catch(tell);
    if (!now) return null;
    const what = now.state === 'getting' ? `getting ${Math.floor(now.done / 10) * 10}%` : `${now.state}${now.back ? `, có lại lúc ${now.back}` : ''}`;
    if (what !== last) say(`trạng thái: ${last = what}`);
    if (isOver(now)) return now;
    await sleep(300);
  }
}

/** Whose program it is. Nobody has published yet whether the newest ones are still signed. */
function signature(path) {
  if (isWindows) {
    const shell = join(process.env.SystemRoot ?? 'C:/Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe');
    const look = `$s = Get-AuthenticodeSignature -LiteralPath '${path.replaceAll("'", "''")}'; "$($s.Status), $($s.SignerCertificate.Subject)"`;
    return spawnSync(shell, ['-NoProfile', '-Command', look], { encoding: 'utf8' }).stdout?.trim() || 'không xem được';
  }
  const [isValid, about] = [['--verify', '--strict'], ['-dv', '--verbose=2']].map((how) => spawnSync('/usr/bin/codesign', [...how, path], { encoding: 'utf8' }));
  return `${isValid.status === 0 ? 'đúng' : 'KHÔNG đúng'}, ${/^Authority=.*/m.exec(about.stderr)?.[0] ?? 'không ghi của ai'}`;
}
/** Of the program itself, in MB. What it has started counts for itself. */
function memory() {
  if (isWindows) return null;
  const rows = execFileSync('/bin/ps', ['-axo', 'ppid=,rss=,comm='], { encoding: 'utf8' }).split('\n').map((row) => row.trim().split(/\s+/));
  const own = rows.filter(([parent, , name]) => Number(parent) === process.pid && !/\bps$/.test(name));
  return own.length ? Math.round(own.reduce((sum, [, size]) => sum + Number(size), 0) / 1024) : null;
}

/** 128 px: a red disc with white dots. */
function picture() {
  const size = 128;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (Math.hypot(x - 64, y - 64) > 56) continue;
      pixels.set(Math.hypot((x % 32) - 16, (y % 32) - 16) < 6 ? [255, 255, 255, 255] : [214, 40, 52, 255], (y * size + x) * 4);
    }
  }
  return encodePng(pixels, size, size);
}
/** What the board itself would ask about it. That it is red and has white dots stands nowhere in the words: whoever names that has seen the picture. */
function question() {
  const item = { id: 'bong', name: 'Quả bóng', note: '', variants: [{ id: 'v1', file: 'v1.png' }] };
  const words = 'giữ nguyên như trong ảnh, ghi rõ đó là màu gì và hoạ tiết gì, rồi thêm một cái nơ xanh';
  const { system, text, schema } = jobFor({ board: { name: 'Đồ chơi' }, items: [item] }, null, { kind: 'words', words, pictures: ['v1'], together: false }, []);
  return { system, text, schema, pictures: [picture()] };
}

try {
  if (does.get) { await gemini.step('get'); await follow(({ state }) => state !== 'getting'); }
  const { all, isOld } = await createPrograms({ folder: join(folder, 'program'), home, fetch: web, ...(program && { program }) }).find();
  for (const one of all) say(`agy ${one.version}, ${one.isOurs ? 'bản tải về đây' : 'bản của bạn'}, lệnh: ${one.args.join(' ')}, chữ ký: ${program ? 'bản đóng thế' : signature(one.program[0])}`);
  if (!all.length) say(isOld ? 'Chỉ có bản cũ hơn 1.6.2.' : 'Không thấy agy.');
  let now = failed && !all.length ? null : await follow(({ state }) => state !== 'looking');
  if (now?.state === 'out' && does['sign-in']) {
    await gemini.step('signIn');
    say('Đăng nhập ở trang vừa mở trong trình duyệt. Script chờ tối đa 5 phút.');
    now = await follow(({ state }) => state !== 'signing');
  }
  const size = now?.state === 'ready' ? memory() : null;
  if (size) say(`bộ nhớ của agy: ${size} MB`);
  if (does.ask && now?.state !== 'ready') tell({ kind: now?.state ?? 'trouble', message: 'Chưa hỏi được Gemini.' });
  else if (does.ask) {
    const from = Date.now();
    const said = await gemini.ask(question(), 'Đồ chơi', new AbortController().signal).catch(tell);
    if (said) {
      const { text } = JSON.parse(said);
      say(`trả lời sau ${Date.now() - from} ms: ${text}`);
      say(/đỏ/i.test(text) && /trắng/i.test(text) ? 'có nhắc màu đỏ và màu trắng, hai điều chỉ có trong ảnh: Gemini xem được ảnh' : 'KHÔNG nhắc đủ màu đỏ và màu trắng, hai điều chỉ có trong ảnh: có thể Gemini chưa xem được ảnh');
    }
    const [, tokens] = /(\d+) tokens read/.exec(lines.join('\n')) ?? [];
    // The usual agent brings 12,000 and more along for its tools.
    if (tokens) say(tokens < 5000 ? `đọc ${tokens} token: đúng là agent của Asset Board, không có công cụ nào` : `ĐỌC TỚI ${tokens} TOKEN: có thể agent của Asset Board không được dùng. Đừng hỏi thêm, báo lại số này.`);
    const isTidy = () => lines.some((line) => /conversation/.test(line));
    for (let n = 0; n < 200 && !isTidy(); n++) await sleep(300);
    if (!isTidy()) say('Không thấy dòng nào về việc xoá hội thoại.');
  }
} finally {
  await gemini.stop();
  if (does.remove) rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  else say(`Thư mục tạm còn ở ${folder}. Thêm --remove để xoá.`);
}
console.log(failed ? '\nCó chỗ chưa được. Chép tất cả các dòng trên gửi lại.' : '\nXong. Chép tất cả các dòng trên gửi lại.');
process.exit(failed ? 1 : 0);
