// AIs that work together, from a short idea to the picture: Gemini writes, ChatGPT draws, with a skill of Claude that lies on this machine. A key that is wrong and
// one that is right, many items at once, one press for both, and what never gets into the project. ChatGPT is dev/fake-codex.mjs, Gemini and Claude are played
// here, and the home folder is made up: nothing goes to anybody and nothing of this machine is read.
//   npm run flow, or: node build.mjs --dev && node dev/flow-writing.mjs [--dist <folder>] [--shots <folder>] [--keep] [--go-on]
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { begin, check, same, table } from './walk.mjs';

const w = await begin('writing');
const slug = 'do-choi';
const home = join(w.work, 'home');
const app = join(w.work, 'app');
const KEY = 'AIzaSy-key-of-the-walk-0123456789xyz7';
const put = (path, text) => { mkdirSync(dirname(join(home, path)), { recursive: true }); writeFileSync(join(home, path), text); };
put('.claude/skills/do-choi-mem/SKILL.md', '---\nname: Đồ chơi mềm\ndescription: Cách tả thú bông, vải và đường may\n---\nLuôn tả đường may to và chất vải nhung.');
put('.claude/CLAUDE.md', 'Khách hàng là chị Hoa, đừng nhắc tên chị.');
put('.gemini/config/skills/mau/SKILL.md', '---\nname: Bảng màu ấm\ndescription: Màu cho đồ trong nhà\n---\nMàu ấm, ít bão hoà.');
put('.codex/AGENTS.md', 'Chỉ dùng cho code.');

const scenario = join(w.work, 'scenario.json');
writeFileSync(scenario, '{}');
const asked = (method) => (existsSync(`${scenario}.log`) ? readFileSync(`${scenario}.log`, 'utf8').trim().split('\n').map((line) => JSON.parse(line)).filter((line) => line.method === method) : []);
/** The words of every picture that ChatGPT was asked for. */
const drawn = () => asked('turn/start').map(({ params: { input } }) => input.at(-1).text).filter((text) => text.includes('imagegen')).map((text) => JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)).prompt);

/** What went to Gemini. `answers`: how it behaves from now on. */
const calls = [];
let answers = 'well';
const wrote = (text) => {
  const [, list] = /The items:\n(\[[^]*\])\s*$/.exec(text) ?? [];
  if (list) return { items: JSON.parse(list).map(({ id, name, note }) => ({ id, note: `${note || name.toLowerCase()}, vải nhung, đường may to` })) };
  return { text: `${/The words of the artist:\n([^]*)$/.exec(text)[1].trim()}, vải nhung, đường may to` };
};
async function web(address, { headers = {}, body } = {}) {
  const say = (json, status = 200) => new Response(JSON.stringify(json), { status });
  if (!String(address).startsWith('https://generativelanguage.googleapis.com/')) throw new Error(`the walk does not go to ${address}`);
  if (headers['x-goog-api-key'] !== KEY) return say([{ error: { code: 400, message: 'API key not valid.', details: [{ reason: 'API_KEY_INVALID' }] } }], 400);
  if (!body) return say({ models: [] });
  const { system_instruction: system, input } = JSON.parse(body);
  const text = input.find(({ type }) => type === 'text').text;
  calls.push({ system, text, pictures: input.filter(({ type }) => type === 'image').length });
  if (answers === 'spent') return say({ error: { code: 'quota_exceeded', message: 'no' } }, 429);
  return say({ status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(wrote(text)) }] }] });
}

const opened = [];
const openAddress = (address) => { opened.push(address); };
const serve = () => w.serve({
  chatgpt: { isUsual: true, program: [process.execPath, join(import.meta.dirname, 'fake-codex.mjs'), scenario], openAddress },
  writers: { folder: app, home, fetch: web, openAddress },
});
let server = await serve();
let page = await w.open(server);
const words = () => page.eval(`document.getElementById('prompt-text').value`);
const window = () => page.texts('dialog[open] .title');
const pickLine = async (line) => { await page.press('Chọn AI viết', '.prompt'); await page.press(line, '.menu'); };
const lately = () => calls.at(-1);
/** The browser notes down every call that the server refuses. Only this one was to be refused. */
const refused = (path) => { const [error = '', ...others] = page.errors.splice(0); check(error.includes(path) && !others.length, `errors in the page: ${[error, ...others].join(' | ')}`); };

await w.step('Gemini has no key yet: a window says how to get one, tells that a wrong one is wrong, and keeps the right one', async () => {
  await page.tap('#first-board');
  await page.type('Đồ chơi');
  await page.key('Enter');
  await w.until(async () => (await page.texts('.canvas-hint')).join().includes('Đồ chơi'), 'the empty board');
  await page.tap('.prompt');
  await page.type('gấu bông đeo nơ');
  await pickLine('Gemini, cần khoá');
  await w.becomes(window, ['Thêm khoá Gemini'], 'the window');
  await page.press('Mở Google AI Studio', 'dialog');
  same(opened, ['https://aistudio.google.com/apikey'], 'what was opened in the browser');
  await page.tap('#key-text');
  await page.type('AIzaSy-key-of-somebody-else-0123456789');
  await page.press('Thử và lưu khoá', 'dialog');
  await w.until(async () => (await page.texts('#key-problem')).join().includes('Google không nhận khoá Gemini này'), 'why it is no good');
  refused('/api/writers/gemini');
  await page.tap('#key-text');
  await page.selectAll();
  await page.type(KEY);
  await page.press('Thử và lưu khoá', 'dialog');
  await w.becomes(window, [], 'the window');
  await w.until(async () => (await page.texts('.prompt button')).includes('Nhờ Gemini viết rõ hơn'), 'the button with the name of Gemini');
  same(calls.length, 0, 'questions that nobody asked');
});

await w.step('Gemini writes out the short idea, and the own words are one press away', async () => {
  await page.press('Nhờ Gemini viết rõ hơn', '.prompt');
  await w.becomes(words, 'gấu bông đeo nơ, vải nhung, đường may to', 'the words in the box');
  check(!/Hoa|đường may to và|ít bão hoà/.test(lately().system + lately().text), 'something of this machine went along that nobody had chosen');
  await page.press('Lấy lại câu của tôi', '.prompt');
  await w.becomes(words, 'gấu bông đeo nơ', 'the own words');
  await page.press('Dùng câu của Gemini', '.prompt');
  await w.becomes(words, 'gấu bông đeo nơ, vải nhung, đường may to', 'the words of Gemini');
});

await w.step('ChatGPT draws what Gemini has written', async () => {
  await page.press('Vẽ bằng ChatGPT', '.prompt');
  await page.press('Vẽ bằng tài khoản này', 'dialog');
  await w.becomes(page.loaded, 2, 'pictures on the canvas');
  check(drawn().length === 2 && drawn().every((text) => text.includes('gấu bông đeo nơ, vải nhung, đường may to')), `what ChatGPT was asked for: ${drawn()}`);
});

await w.step('a skill of Claude is read, chosen and goes to Gemini from then on, and nothing else does', async () => {
  await page.click(...await page.bare());
  await page.tap('.prompt');
  await page.type('thỏ bông');
  await pickLine('Skill và ghi nhớ dùng kèm…');
  await w.becomes(window, ['Skill và ghi nhớ'], 'the window');
  const lines = await w.until(async () => { const all = await page.texts('dialog .lore-line'); return all.length ? all : null; }, 'the list');
  check(['Đồ chơi mềm', 'Bảng màu ấm', 'CLAUDE.md'].every((name) => lines.some((line) => line.includes(name))), `the list: ${lines.join(' | ')}`);
  await page.eval(`[...document.querySelectorAll('dialog .lore-line')].find((one) => one.innerText.includes('Đồ chơi mềm')).querySelector('input').click()`);
  await w.until(async () => (await page.texts('dialog .lore-foot')).join().includes('Đang kèm 1 mục'), 'what goes along');
  await page.key('Escape');
  await w.becomes(window, [], 'the window');
  await page.press('Nhờ Gemini viết rõ hơn', '.prompt');
  await w.becomes(words, 'thỏ bông, vải nhung, đường may to', 'the words in the box');
  check(lately().text.includes('Luôn tả đường may to và chất vải nhung.'), 'the skill did not go along');
  check(!/Hoa|ít bão hoà|Chỉ dùng cho code/.test(lately().text), 'something went along that nobody had chosen');
});

await w.step('one press for both: Gemini writes, then ChatGPT draws', async () => {
  await page.selectAll();
  await page.type('voi bông');
  await pickLine('Viết xong vẽ luôn');
  const [before, asks] = [drawn().length, calls.length];
  await page.press('Gemini viết, ChatGPT vẽ', '.prompt');
  await w.becomes(page.loaded, 4, 'pictures on the canvas');
  same([calls.length - asks, drawn().length - before], [1, 2], 'questions to Gemini and pictures of ChatGPT');
  check(drawn().at(-1).includes('voi bông, vải nhung, đường may to'), `what ChatGPT was asked for: ${drawn().at(-1)}`);
  await page.tap('.prompt');
  await pickLine('Viết xong vẽ luôn');
});

await w.step('a list of items gets a note for each, and one undo takes them all back', async () => {
  await page.click(...await page.bare());
  await page.paste({ text: table([['Mã', 'Tên', 'Mô tả'], ['501', 'Gấu', 'nâu'], ['502', 'Vịt', ''], ['503', 'Ếch', '']]) });
  await page.press('Thêm 3 món', 'dialog');
  await page.shown('.many');
  await page.press('Nhờ Gemini tả 3 món', '.prompt');
  const notes = () => ['Gấu', 'Vịt', 'Ếch'].map((name) => w.item(slug, name)?.note);
  await w.becomes(notes, ['nâu, vải nhung, đường may to', 'vịt, vải nhung, đường may to', 'ếch, vải nhung, đường may to'], 'the notes on the disk');
  await page.press('Hoàn tác', '.notices');
  await w.becomes(notes, ['nâu', '', ''], 'the notes on the disk');
});

await w.step('nothing left with Gemini: it says so, the words stay, and they can be drawn as they are', async () => {
  await page.key('Escape');
  await page.choose(w.variants(slug)[0].id);
  await page.key('r');
  await page.shown('.prompt[data-open]');
  await page.type('đổi nơ sang màu đỏ');
  answers = 'spent';
  await page.press('Nhờ Gemini viết rõ hơn', '.prompt');
  await w.until(async () => /Hết lượt Gemini của hôm nay, có lại lúc/.test((await page.texts('.prompt')).join()), 'why it did not write');
  refused(`/api/boards/${slug}/write`);
  same([await words(), lately().pictures], ['đổi nơ sang màu đỏ', 1], 'the words in the box, and the picture that Gemini has seen');
  await page.press('Vẽ bằng ChatGPT', '.prompt');
  await w.until(() => drawn().at(-1).includes('đổi nơ sang màu đỏ'), 'the picture in the own words');
  answers = 'well';
});

await w.step('key and choice are there the next day, on this machine alone: nothing of either is in the project', async () => {
  await w.close(page);
  await server.stop();
  const inside = (folder) => readdirSync(folder, { recursive: true }).map((name) => join(folder, name)).filter((path) => statSync(path).isFile());
  for (const path of inside(w.project)) check(!/key-of-the-walk|Luôn tả đường may|chị Hoa/.test(readFileSync(path, 'latin1') + readFileSync(path, 'utf8')), `${path} holds something of this person`);
  check(inside(app).some((path) => readFileSync(path, 'utf8').includes(KEY)), 'the key is gone');
  server = await serve();
  page = await w.open(server);
  await page.tap('.prompt');
  await page.type('mèo bông');
  await page.press('Nhờ Gemini viết rõ hơn', '.prompt');
  await w.becomes(words, 'mèo bông, vải nhung, đường may to', 'the words in the box');
  check(lately().text.includes('Luôn tả đường may to và chất vải nhung.'), 'the skill did not go along');
});

await w.end();
