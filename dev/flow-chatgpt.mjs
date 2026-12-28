// Pictures by ChatGPT, from the first press to the last: signing in, a batch, one that is refused, nothing left, a line that breaks, and Asset Board closed in the
// middle. The other side is dev/fake-codex.mjs, so nothing is drawn by anybody but this machine.
//   npm run flow, or: node build.mjs --dev && node dev/flow-chatgpt.mjs [--dist <folder>] [--shots <folder>] [--keep] [--go-on]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { COMMAND } from './hands.mjs';
import { begin, check, files, same, table } from './walk.mjs';

const w = await begin('chatgpt');
const slug = 'do-choi';
const scenario = join(w.work, 'scenario.json');
let now = {};
/** How ChatGPT behaves from now on. */
const be = (more) => { now = { ...now, ...more }; writeFileSync(scenario, JSON.stringify(now)); };
be({ account: null });
const opened = [];
const program = [process.execPath, join(import.meta.dirname, 'fake-codex.mjs'), scenario];
const serve = () => w.serve({ chatgpt: { isUsual: true, program, openAddress: (address) => { opened.push(address); } } });
const asked = (method) => (existsSync(`${scenario}.log`) ? readFileSync(`${scenario}.log`, 'utf8').trim().split('\n').map((line) => JSON.parse(line)).filter((line) => line.method === method) : []);
/** So many pictures ChatGPT was asked for. */
const drawings = () => asked('turn/start').length;

let server = await serve();
let page = await w.open(server);
const window = () => page.texts('dialog.connect .title');
const shows = (title) => w.becomes(window, title ? [title] : [], 'the window');
const line = async () => (await page.texts('.working')).join();
const states = () => w.request(slug, 1).shots.map(({ state }) => state);
const add = async (...rows) => {
  await page.click(...await page.bare());
  await page.paste({ text: table([['Mã', 'Tên', 'Mô tả'], ...rows]) });
  await page.press(`Thêm ${rows.length} món`, 'dialog');
  await page.shown('.many');
};
const PLUS = { type: 'chatgpt', email: 'lan@example.test', planType: 'plus' };

await w.step('nobody is signed in: the window says so, and nothing is made before that is settled', async () => {
  await page.tap('#first-board');
  await page.type('Đồ chơi');
  await page.key('Enter');
  await w.until(async () => (await page.texts('.canvas-hint')).join().includes('Đồ chơi'), 'the empty board');
  await add(...['Gấu bông', 'Thỏ', 'Voi', 'Xe gỗ', 'Vịt', 'Trống', 'Diều', 'Thuyền'].map((name, n) => [String(501 + n), name, 'gỗ']));
  await page.press('Vẽ bằng ChatGPT', '.prompt');
  await shows('ChatGPT chưa đăng nhập');
  same([files(w.board(slug, 'requests')), drawings()], [[], 0], 'requests');
});

await w.step('signing in happens in the browser, and the window knows when it is done', async () => {
  await page.press('Đăng nhập ChatGPT', 'dialog');
  await shows('Đang chờ bạn đăng nhập');
  check(opened.length === 1 && new URL(opened[0]).host === 'auth.openai.com', `what was opened: ${opened}`);
  be({ account: PLUS });
  await shows('Đã nối với ChatGPT');
  const text = (await page.texts('dialog.connect')).join();
  check(text.includes('lan@example.test, gói Plus') && text.includes('Đã dùng 21%'), `the window does not say whose account that is: ${text}`);
  same(drawings(), 0, 'pictures that were asked for before the person has agreed to the account');
});

await w.step('one press later all of it is drawn, and lies in its places', async () => {
  be({ delay: 400 });
  await page.press('Vẽ bằng tài khoản này', 'dialog');
  await shows(null);
  await w.until(async () => /^ChatGPT đang vẽ, còn \d+ ảnh$/.test(await line()), 'the line that says so');
  await w.becomes(page.loaded, 16, 'pictures on the canvas');
  await w.becomes(line, '', 'the line');
  // What is on the canvas is on the disk a moment later.
  await w.becomes(() => [w.request(slug, 1).by, new Set(states()).size, states()[0]], ['chatgpt', 1, 'done'], 'the request');
  check(w.request(slug, 1).text.includes('Không còn ảnh nào phải tạo'), 'a chat agent would draw it as well');
  await w.becomes(() => files(w.board(slug, 'inbox')), [], 'what is left in the inbox');
  check(w.variants(slug).every((one) => !one.check), 'some cut is in doubt');
});

await w.step('the next time nothing is asked: a new version of one picture, with a wish', async () => {
  const [bear] = w.variants(slug);
  await page.choose(bear.id);
  await page.key('r');
  await page.shown('.prompt[data-open]');
  await page.type('đeo nơ đỏ');
  await page.press('Vẽ bằng ChatGPT', '.prompt');
  // The others have made room for them, and what is far out of sight is not loaded.
  const fresh = await w.until(() => { const all = w.variants(slug).filter(({ parent }) => parent === bear.id); return all.length === 2 && all; }, 'the new versions on the disk');
  for (const { id } of fresh) await w.becomes(() => page.loaded(`.tile[data-id="${id}"]`), 1, `the picture ${id} on the canvas`);
  const { input: [{ text }] } = asked('turn/start').at(-1).params;
  const { referenced_image_paths: sent, prompt } = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  check(prompt.includes('đeo nơ đỏ') && sent.length === 1 && sent[0].endsWith(`images/${bear.file}`), `what went along: ${text}`);
});

await w.step('refused: the frame says why, its words come back with L, and in other words it is drawn', async () => {
  be({ draw: { 'chuột Mickey': 'refuse', '': 'well' } });
  await page.click(...await page.bare());
  await page.tap('.prompt');
  await page.type('chuột Mickey cầm cốc');
  await page.press('Vẽ bằng ChatGPT', '.prompt');
  const lost = await w.until(async () => (await page.inState('failed'))[0], 'a frame without a picture');
  check(lost.text.includes('ChatGPT từ chối vẽ, ') && lost.text.includes('Lấy lại câu mô tả'), `the frame says: ${lost.text}`);
  await page.choose(lost.id);
  await page.key('l');
  await page.shown('.prompt[data-open]');
  same(await page.eval(`document.getElementById('prompt-text').value`), 'chuột Mickey cầm cốc', 'the words in the box');
  await page.selectAll();
  await page.type('chuột cầm cốc');
  await page.press('Vẽ bằng ChatGPT', '.prompt');
  await w.becomes(() => w.item(slug, 'Chuột cầm cốc')?.variants.length, 2, 'pictures in other words');
  // With each picture ChatGPT also says how much is left. The next step is about that.
  await w.becomes(line, '', 'the line');
});

await w.step('nothing left: every picture is told so, and the next press says when there is something again', async () => {
  be({ draw: 'spent', spent: true });
  const before = drawings();
  await page.click(...await page.bare());
  await add(['601', 'Ô', 'xanh'], ['602', 'Mũ', 'rơm']);
  await page.press('Vẽ bằng ChatGPT', '.prompt');
  const told = async () => (await page.inState('failed')).filter(({ text }) => /Hết lượt của ChatGPT, có lại lúc \d+:\d\d/.test(text)).length;
  await w.becomes(told, 4, 'frames that say so');
  const tried = drawings();
  check(tried - before <= 2, `it was tried ${tried - before} times`);
  await page.press('Thử lại 4 ảnh', '.canvas');
  await shows('ChatGPT đã hết lượt');
  await page.key('Escape');
  await shows(null);
  same(drawings(), tried, 'pictures that were asked for in vain');
  be({ draw: 'well', spent: false });
  await page.press('Thử lại 4 ảnh', '.canvas');
  await w.becomes(told, 0, 'frames that say so');
  await w.becomes(() => w.item(slug, 'Mũ').variants.length, 2, 'pictures of the last item');
  await w.becomes(line, '', 'the line');
});

await w.step('given up while it is drawn: ChatGPT is told to stop, and taken up again the pictures come', async () => {
  be({ draw: 'silent', delay: 0 });
  await page.click(...await page.bare());
  await page.tap('.prompt');
  await page.type('con rối gỗ');
  await page.press('Vẽ bằng ChatGPT', '.prompt');
  await w.until(async () => /^ChatGPT đang vẽ, còn \d+ ảnh$/.test(await line()), 'the line that says so');
  const stops = asked('turn/interrupt').length;
  await page.click(...await page.bare());
  await page.key('z', { mods: COMMAND });
  await w.becomes(line, '', 'the line');
  await w.until(() => asked('turn/interrupt').length > stops, 'the word to stop');
  be({ draw: 'well' });
  const { length } = w.variants(slug);
  await page.key('z', { mods: [COMMAND, 'shift'] });
  await w.becomes(() => w.variants(slug).length, length + 2, 'pictures of the board');
});

await w.step('Asset Board is closed in the middle: afterwards it says what is missing, and draws it when somebody asks for that', async () => {
  be({ draw: 'silent' });
  await page.click(...await page.bare());
  await page.tap('.prompt');
  await page.type('đèn lồng');
  await page.press('Vẽ bằng ChatGPT', '.prompt');
  await w.until(async () => /^ChatGPT đang vẽ, còn \d+ ảnh$/.test(await line()), 'the line that says so');
  const { length } = w.variants(slug);
  await w.close(page);
  await server.stop();
  be({ draw: 'well' });
  const before = drawings();
  server = await serve();
  page = await w.open(server);
  await w.becomes(() => page.texts('.strip'), ['ChatGPT đã dừng, còn 2 ảnh chưa vẽ.Vẽ tiếp'], 'the strip');
  await page.sleep(500);
  same(drawings(), before, 'pictures that nobody asked for');
  await page.press('Vẽ tiếp', '.strips');
  // It is another browser, and nobody has agreed to anything in that one.
  await shows('Đã nối với ChatGPT');
  await page.press('Vẽ bằng tài khoản này', 'dialog');
  await w.becomes(() => w.variants(slug).length, length + 2, 'pictures of the board');
  await w.becomes(() => page.texts('.strip'), [], 'the strip');
});

await w.step('whoever would rather take it to iVisual says so once', async () => {
  await page.click(...await page.bare());
  await page.tap('.prompt');
  await page.type('cái kèn');
  await page.press('Người vẽ', '.prompt');
  await page.press('iVisual, chép rồi dán vào chat', '.menu');
  await page.press('Chép yêu cầu', '.prompt');
  const id = await w.until(async () => /requests\/(R\d+[a-z]*)\.md/.exec(await page.copied())?.[1], 'a line for the chat');
  check(readFileSync(w.board(slug, 'requests', `${id}.md`), 'utf8').includes('cái kèn'), 'the text for the agent does not name it');
  await page.go(server.address({ theme: 'light' }));
  await page.tap('.prompt');
  await page.type('cái trống');
  await w.until(async () => (await page.texts('.prompt-go')).join() === 'Chép yêu cầu', 'the same choice after the page was opened again');
});

await w.end();
