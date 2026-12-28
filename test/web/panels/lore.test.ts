/** The window with the skills and notes, in a real browser: finding, reading and choosing what goes along whenever an AI writes. */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { act, isShown, js, open, page, press, see, settled, words } from './page.ts';

const line = (id: string) => `.lore-line[data-id="${id}"]`;
const openWindow = async () => {
  await js(`{ const { openLore } = await import('/web/panels/lore.js'); openLore(desk); }`);
  await see(`document.querySelector('dialog.lore')?.open`, 'the window');
};
/** `change`: code that prepares what is on the disk. */
const begin = async (change = '0', query = 'keys=gemini', width = 1440, height = 900) => {
  await open(query, width, height);
  await js(`{ window.lore = (await import('/web/dev/world.js')).lore; ${change}; 0 }`);
  await openWindow();
  await see(`${isShown('.lore-line')} || ${isShown('.lore-nothing')}`, 'what was found');
};
const many = (n: number) => `disk.lore.push(...Array.from({ length: ${n} }, (_, n) => lore('m' + n, { name: 'skill-' + n, about: n % 40 ? 'Writes code of kind ' + n : 'Cách vẽ thứ ' + n, from: ['claude', 'claude', 'chatgpt'][n % 3] })))`;
const text = async (at = 'dialog.lore') => (await words(at)).join(' ');
const names = () => words('.lore-name');
const isOn = (id: string) => js<boolean>(`document.querySelector('${line(id)} .lore-tick').checked`);
const lent = () => js<string[]>(`disk.lore.filter(({ isOn }) => isOn).map(({ id }) => id)`);
const focused = () => js<string | null>(`document.activeElement.closest('.lore-line')?.dataset.id ?? null`);
const reads = (id: string, what: string) => see(`document.querySelector('.lore-text')?.textContent.includes(${JSON.stringify(what)}) && document.querySelector('${line(id)}').classList.contains('on')`, `the text of ${id}`);

act('what was chosen stands on top, then the project, then each program, and it says what happens to it', async () => {
  await begin();
  assert.deepEqual(await words('.lore-group h3'), ['Bạn đã chọn từ trước', 'Của project này', 'ChatGPT', 'Claude', 'Gemini', 'Dùng chung cho mọi AI', 'Bạn thêm vào']);
  assert.deepEqual(await words(`${line('tidy')} .lore-words`), ['Ghi nhớ của project Người chơi nhìn món ở cỡ rất nhỏ, nên mỗi món cần một nét dễ nhận ra. Ghi nhớ của Claude · 340 ký tự']);
  const all = await text();
  assert.match(all, /Skill là bài hướng dẫn cho AI.*đi kèm mỗi lần bạn nhờ AI viết mô tả\. Không chọn mục nào cũng được/);
  assert.match(all, /sẽ gửi tới Gemini\..*tên khách hàng.*ghi thêm.*cũng đi theo.*không gửi mục chưa đánh dấu.*không thấy bạn chọn gì/);
  assert.match(all, /Đang kèm 1 mục, khoảng 1\.200 ký tự\./);
  assert.equal(await js('document.activeElement.getAttribute("aria-label")'), 'Tìm skill và ghi nhớ');
});

act('the AI that writes is named, whoever it is', async () => {
  await begin(`store.setView({ writer: 'claude' })`, 'keys=claude,gemini');
  assert.match(await text('#lore-sent'), /gửi tới Claude\./);
  await js(`store.setView({ writer: 'gemini' })`);
  await see(`document.querySelector('#lore-sent').textContent.includes('gửi tới Gemini.')`, 'the other one');
});

act('a tick is kept at once, and nothing moves by it', async () => {
  await begin();
  const before = await names();
  await page.click(`${line('mau')} .lore-tick`);
  await see(`disk.lore.find(({ id }) => id === 'mau').isOn`, 'it on the server');
  await page.click(`${line('ve-do-choi')} .lore-tick`);
  await see(`!disk.lore.find(({ id }) => id === 've-do-choi').isOn`, 'the other one gone');
  assert.deepEqual([await names(), await isOn('mau'), await isOn('ve-do-choi')], [before, true, false]);
  assert.match(await text('.lore-foot'), /Đang kèm 1 mục, khoảng 2\.400 ký tự/);
});

act('of quick ticks none gets lost, however slow the server is', async () => {
  await begin(`{ let n = 0; disk.before = (call) => (call.startsWith('lend') ? new Promise((done) => setTimeout(done, n++ ? 5 : 250)) : undefined); }`);
  await js(`for (const id of ['tidy', 'openai-anh', 'mau', 'pdf', 'mau']) document.querySelector('.lore-line[data-id="' + id + '"] .lore-tick').click()`);
  assert.match(await text('.lore-foot'), /Đang kèm 4 mục/, 'all of them show at once');
  await see(`disk.lore.filter(({ isOn }) => isOn).length === 4`, 'all of them on the server');
  assert.deepEqual(await lent(), ['ve-do-choi', 'tidy', 'openai-anh', 'pdf']);
  assert.ok(await js<number>(`disk.log.filter((call) => call.startsWith('lend')).length`) <= 2, 'what came meanwhile goes in one');
});

act('a tick that is taken back while the server still writes it down stays taken back', async () => {
  await begin(`disk.before = (call) => (call.startsWith('lend') ? new Promise((done) => { window.go = done; }) : undefined)`);
  await page.click(`${line('mau')} .lore-tick`);
  await see('window.go', 'the first one on its way');
  await page.click(`${line('mau')} .lore-tick`);
  await js('{ const first = go; window.go = null; first(); }');
  await see('window.go', 'the second one on its way');
  await js('go()');
  await see(`disk.lore.every(({ id, isOn }) => id !== 'mau' || !isOn)`, 'it is not on the server');
  assert.deepEqual([await isOn('mau'), await lent()], [false, ['ve-do-choi']]);
});

act('a tick that could not be kept goes back and says why; the next one clears that away', async () => {
  await begin(`disk.before = (call) => { if (call.startsWith('lend')) throw new Error('Không ghi được. Ổ đĩa đầy.'); }`);
  await page.click(`${line('mau')} .lore-tick`);
  await see(isShown('.lore-foot .bad-text'), 'the reason');
  assert.match(await text('.lore-foot'), /Không ghi được\. Ổ đĩa đầy\./);
  await see(`!document.querySelector('${line('mau')} .lore-tick').checked`, 'the box as it is');
  await js(`disk.before = () => undefined`);
  await page.click(`${line('mau')} .lore-tick`);
  await see(`disk.lore.find(({ id }) => id === 'mau').isOn`, 'it on the server');
  assert.deepEqual([await isOn('mau'), await js(isShown('.lore-foot .bad-text'))], [true, false]);
});

act('one is read word for word without a tick, with the place of its file and what stays here', async () => {
  await begin();
  assert.match(await text('.lore-reader'), /Bấm vào một mục để đọc nguyên văn/);
  await page.click(`${line('tidy')} .lore-words`);
  await reads('tidy', 'Người chơi nhìn món');
  assert.deepEqual([await isOn('tidy'), await js(isShown('.lore-cut')), await text('.lore-place')], [false, false, 'File: ~/.claude/projects/game/memory/nho.md']);
  await page.click(`${line('ve-do-choi')} .lore-words`);
  await reads('ve-do-choi', 'Tả chất vải trước, rồi tới đường may.\nMàu ấm, ít bão hoà.');
  await page.click(`${line('pdf')} .lore-words`);
  await reads('pdf', 'Use this skill');
  assert.match(await text('.lore-cut'), /chỉ phần dưới đây được gửi/);
  await page.click('.lore-full footer input');
  await see(`disk.lore.find(({ id }) => id === 'pdf').isOn`, 'chosen from there');
  assert.equal(await isOn('pdf'), true);
});

act('one that cannot be read says why, and can be read again; a late text never stands under another name', async () => {
  await begin(`disk.before = (call) => { if (call === 'readLore mau') throw new Error('Không thấy file này nữa.'); }`);
  await page.click(`${line('mau')} .lore-words`);
  await see(isShown('.lore-reader .lore-problem'), 'the reason');
  assert.match(await text('.lore-reader'), /Không thấy file này nữa/);
  await js(`disk.before = () => undefined`);
  await press('Đọc lại', '.lore-reader');
  await reads('mau', 'Gợi ý màu');
  await js(`disk.before = (call) => (call === 'readLore pdf' ? new Promise((done) => { window.late = done; }) : undefined)`);
  await page.click(`${line('pdf')} .lore-words`);
  await see('Boolean(window.late)', 'the slow one asked for');
  await page.click(`${line('tidy')} .lore-words`);
  await reads('tidy', 'Người chơi');
  await js('late()');
  await settled();
  assert.match(await text('.lore-text'), /^Người chơi/);
});

act('a search finds words with and without marks, in every group, and says when there is nothing', async () => {
  await begin(many(300));
  await page.type('ve thu 280');
  assert.deepEqual(await names(), ['skill-280']);
  assert.match(await text('.lore-scroll'), /1 mục khớp/);
  await js(`{ const field = document.querySelector('.lore-tools .field'); field.value = 'khủng long'; field.dispatchEvent(new Event('input')); }`);
  assert.deepEqual(await names(), []);
  assert.match(await text('.lore-scroll'), /Không có mục nào khớp/);
  await js(`{ const field = document.querySelector('.lore-tools .field'); field.value = ''; field.dispatchEvent(new Event('input')); }`);
  assert.ok((await names()).length > 10);
});

act('of a long group the ones about pictures are there, the others come with one press and go with another', async () => {
  await begin(many(99));
  const claude = async () => (await names()).filter((name) => /^skill-\d+$/.test(name)).length;
  const before = await claude();
  assert.ok(before <= 16, `${before} lines of 99`);
  assert.ok((await names()).includes('skill-40'), 'the one that speaks of drawing');
  await press('Xem thêm 62 mục của nhóm Claude', 'dialog.lore');
  assert.equal(await claude(), before + 62);
  assert.match(String(await focused()), /^m\d+$/, 'the keyboard is at the first new one');
  await press('Thu gọn', 'dialog.lore');
  assert.equal(await claude(), before);
});

act('300 of them open and are searched without a wait', async () => {
  await open('keys=gemini');
  await js(`{ window.lore = (await import('/web/dev/world.js')).lore; ${many(300)}; 0 }`);
  const [opened, whole, searched] = await js<number[]>(`await (async () => {
    const { openLore } = await import('/web/panels/lore.js');
    const time = async (run) => { const from = performance.now(); await run(); document.querySelector('dialog.lore').offsetHeight; return performance.now() - from; };
    const all = [await time(async () => { openLore(desk); while (!document.querySelector('.lore-line')) await new Promise((done) => setTimeout(done)); })];
    all.push(await time(() => { for (const more of document.querySelectorAll('.lore-more:not([hidden])')) more.click(); }));
    const field = document.querySelector('.lore-tools .field');
    let worst = 0;
    for (const words of ['w', 'wr', 'writes', 'writes 1', 'v', 've', '']) worst = Math.max(worst, await time(() => { field.value = words; field.dispatchEvent(new Event('input')); }));
    return [...all, worst];
  })()`);
  console.log(`300 entries: ${Math.round(opened!)} ms to open, ${Math.round(whole!)} ms to unfold all, at most ${Math.round(searched!)} ms for a search`);
  assert.ok(opened! < 1500 && whole! < 1500 && searched! < 1000);
});

act('too much for one time: it names what will not go along', async () => {
  await begin(`disk.lore = 'abcde'.split('').map((id) => lore(id, { name: 'Sách ' + id, size: 24000, isCut: true, isOn: id !== 'e' }))`);
  assert.match(await text('.lore-foot'), /Đang kèm 4 mục, khoảng 80\.000 ký tự\. Mỗi lần chỉ gửi được khoảng 80\.000 ký tự: “Sách d” chỉ đi phần đầu\./);
  await page.click(`${line('e')} .lore-tick`);
  assert.match(await text('.lore-foot'), /“Sách d” chỉ đi phần đầu, “Sách e” không đi kèm/);
  await see(`disk.log.includes('lend a,b,c,d,e')`, 'the server to get them in the same order');
  await js(`document.querySelector('.lore-input').files = (() => { const data = new DataTransfer(); data.items.add(new File(['Nét tròn.'], 'net.md')); return data.files; })()`);
  await js(`document.querySelector('.lore-input').dispatchEvent(new Event('change'))`);
  await see(`disk.log.some((call) => /^lend a,b,c,d,e,own/.test(call))`, 'the same order again once there is another one');
});

act('files are added, several at once; one that is refused is named, and the others are there', async () => {
  await begin();
  const folder = mkdtempSync(join(tmpdir(), 'asset-board-lore-'));
  try {
    const file = (name: string, words: string) => { writeFileSync(join(folder, name), words); return join(folder, name); };
    await page.files('.lore-input', [file('khach.md', 'Khách thích màu ấm.'), file('anh.png', 'x'), file('bang.xlsx', 'x'), file('net.txt', 'Nét tròn.')]);
    await see(`document.querySelectorAll('.lore-foot .bad-text:not([hidden])').length && disk.lore.length === 9`, 'both texts and the reasons');
  } finally { rmSync(folder, { recursive: true, force: true }); }
  const foot = await text('.lore-foot');
  assert.match(foot, /anh\.png: Chỉ nhận file chữ.*bang\.xlsx: Chỉ nhận file chữ/);
  assert.match(foot, /Đã thêm “khach” và “net”, đang đi kèm.*Đang kèm 3 mục/);
  await see(`document.querySelector('.lore-text').textContent === 'Nét tròn.'`, 'the last one to be read');
  assert.equal((await lent()).length, 3);
});

act('files are dropped on the window and nowhere behind it; a folder is told how it can come', async () => {
  await begin();
  await js(`{ const data = new DataTransfer(); data.items.add(new File(['Nét tròn.'], 'net.md')); data.items.add(new File([''], 'mem'));
    DataTransferItem.prototype.webkitGetAsEntry = function () { const { name } = this.getAsFile(); return { name, isDirectory: name === 'mem' }; };
    const send = (type) => document.querySelector('.lore-list').dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }));
    window.addEventListener('drop', () => { window.behind = true; });
    send('dragenter'); window.marked = document.querySelector('dialog.lore').classList.contains('dropping'); send('drop'); }`);
  await see(isShown('.lore-foot .bad-text'), 'what is said of the folder');
  assert.match(await text('.lore-foot'), /“mem” là thư mục\. Thêm file SKILL\.md.*Đã thêm “net”/);
  assert.deepEqual(await js(`[marked, Boolean(window.behind), document.querySelector('dialog.lore').classList.contains('dropping')]`), [true, false, false]);
});

act('a text that was copied becomes one of them; what is missing is asked for, and what was typed is not lost', async () => {
  await begin();
  await press('Dán chữ…', 'dialog.lore');
  await page.type('Khách của Lan');
  await press('Thêm và cho đi kèm', '.lore-paste');
  assert.match(await text('.lore-paste'), /Chưa có chữ nào/);
  await page.type('Nét tròn, màu ấm.');
  await page.key('Escape');
  await see(`!document.querySelector('.lore-paste')`, 'only the small window gone');
  await press('Dán chữ…', 'dialog.lore');
  assert.equal(await js(`document.getElementById('lore-paste-text').value`), 'Nét tròn, màu ấm.');
  await js(`disk.before = (call) => { if (call.startsWith('bringLore')) throw new Error('Ổ đĩa đầy.'); }`);
  await press('Thêm và cho đi kèm', '.lore-paste');
  await see(isShown('.lore-paste .bad-text'), 'why not');
  await js('disk.before = () => undefined');
  await press('Thêm và cho đi kèm', '.lore-paste');
  await see(`!document.querySelector('.lore-paste')`, 'it to be done');
  await see(`document.querySelector('.lore-text').textContent === 'Nét tròn, màu ấm.'`, 'it to be read');
  assert.ok(await js(`disk.log.includes('bringLore Khách của Lan.md')`));
  assert.equal((await lent()).length, 2);
});

act('a tick and a file at the same time: both are kept', async () => {
  await begin(`disk.before = (call) => (/^(lend|bring)/.test(call) ? new Promise((done) => setTimeout(done, 80)) : undefined)`);
  await js(`{ const data = new DataTransfer(); data.items.add(new File(['Nét tròn.'], 'net.md'));
    const tick = (id) => document.querySelector('.lore-line[data-id="' + id + '"] .lore-tick').click();
    tick('mau');
    document.querySelector('.lore-list').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
    tick('tidy'); }`);
  await see(`disk.lore.filter(({ isOn }) => isOn).length === 4`, 'the one from before, two ticks and the file');
});

act('only what the person brought can be taken away, and they are asked before', async () => {
  await begin();
  await page.click(`${line('mau')} .lore-words`);
  await reads('mau', 'Gợi ý');
  const remove = isShown('.lore-full footer .btn');
  assert.equal(await js(remove), false);
  await page.click(`${line('rieng')} .lore-words`);
  await reads('rieng', 'Khách thích');
  await press('Bỏ khỏi Asset Board…', 'dialog.lore');
  await see(`document.querySelector('dialog.ask')?.open`, 'the question');
  assert.match(await text('dialog.ask'), /Bỏ “Ghi chú của Lan”\?.*File gốc của bạn không bị động tới/);
  await press('Thôi', 'dialog.ask');
  assert.equal(await js(`disk.lore.some(({ id }) => id === 'rieng')`), true);
  await press('Bỏ khỏi Asset Board…', 'dialog.lore');
  await press('Bỏ', 'dialog.ask');
  await see(`!document.querySelector('${line('rieng')}') && !document.querySelector('dialog.ask')`, 'it gone');
  assert.match(await text('.lore-reader'), /Bấm vào một mục/);
});

act('with the keyboard: arrows go through the list and show each text, the space bar ticks, Escape closes', async () => {
  await begin(`{ const from = document.createElement('button'); from.id = 'from'; document.body.append(from); from.focus(); }`);
  await page.key('ArrowDown');
  assert.equal(await focused(), 've-do-choi');
  await page.key('ArrowDown');
  assert.equal(await focused(), 'tidy');
  await reads('tidy', 'Người chơi');
  await page.key(' ');
  await see(`disk.lore.find(({ id }) => id === 'tidy').isOn`, 'the tick');
  await page.key('End');
  assert.equal(await focused(), 'rieng');
  await page.key('Home');
  await page.key('ArrowUp');
  assert.equal(await focused(), 've-do-choi', 'it stops at the end');
  assert.equal(await js(`document.querySelectorAll('.lore-list [tabindex="0"]').length`), 1, 'one stop for the Tab key');
  await page.key('Escape');
  await see(`!document.querySelector('dialog.lore')`, 'the window gone');
  assert.equal(await js('document.activeElement.id'), 'from');
});

act('a screen reader hears name, kind and state of a line', async () => {
  await begin();
  const { nodes } = await page.send('Accessibility.getFullAXTree') as { nodes: { role?: { value: string }; name?: { value: string }; properties?: { name: string; value: { value: unknown } }[] }[] };
  const boxes = nodes.filter(({ role }) => role?.value === 'checkbox').map(({ name, properties }) => `${name?.value} ${properties?.find((one) => one.name === 'checked')?.value.value}`);
  assert.ok(boxes.includes('Vẽ đồ chơi mềm Skill của Claude · 1.200 ký tự true'), boxes.join('\n'));
  assert.ok(boxes.includes('Ghi chú của Lan Ghi nhớ · 260 ký tự false'), boxes.join('\n'));
});

act('on a small window the text takes the place of the list, and there is a way back to the same line', async () => {
  await begin('0', 'keys=gemini', 560, 800);
  await page.click(`${line('mau')} .lore-words`);
  await see(isShown('.lore-back'), 'the way back');
  assert.deepEqual([await js(isShown('.lore-list')), await js('document.activeElement.className.includes("lore-back")')], [false, true]);
  assert.equal(await js(`(() => { const d = document.querySelector('dialog.lore'); return d.scrollWidth <= d.clientWidth && d.getBoundingClientRect().bottom <= innerHeight; })()`), true);
  await press('Về danh sách', 'dialog.lore');
  assert.deepEqual([await js(isShown('.lore-list')), await js(isShown('.lore-reader')), await focused()], [true, false, 'mau']);
  await page.key('ArrowUp');
  await settled();
  assert.equal(await js(isShown('.lore-list')), true, 'the arrows do not take the list away');
});

act('with nothing on this machine it says what to do, and how to get something out of the web pages', async () => {
  await begin('disk.lore = []', 'keys=');
  const all = await text();
  assert.match(all, /Trên máy này chưa có skill hay ghi nhớ nào\. Không sao, AI vẫn viết được mô tả/);
  assert.match(all, /Settings > Your Claude, bấm Export.*Settings > Personalization > Memory.*Settings > Personal Intelligence > Memory summary/);
  assert.match(all, /Chưa kèm mục nào/);
  await press('Dán chữ…', 'dialog.lore');
  await page.type('Nét');
  await page.key('Tab');
  await page.type('Nét tròn.');
  await press('Thêm và cho đi kèm', '.lore-paste');
  await see(isShown('.lore-line'), 'the first one');
  assert.equal(await js(isShown('.lore-nothing')), false);
});

act('when the list cannot be read it says why, and looks again when asked', async () => {
  await open('keys=gemini');
  await js(`disk.before = (call) => { if (call === 'lore') throw new Error('Không đọc được thư mục.'); }`);
  await openWindow();
  await see(isShown('.lore-scroll .bad-text'), 'the reason');
  assert.match(await text('.lore-scroll'), /Không đọc được thư mục/);
  await js('disk.before = () => undefined');
  await press('Tìm lại', 'dialog.lore');
  await see(isShown('.lore-line'), 'the list');
  assert.equal(await js(isShown('.lore-scroll .bad-text')), false);
});

act('what could not be added after the window was closed is told on the board', async () => {
  await begin(`disk.before = (call) => (call.startsWith('bringLore') ? new Promise((_, fail) => { window.refuse = () => fail(new Error('Ổ đĩa đầy.')); }) : undefined)`);
  await js(`{ const data = new DataTransfer(); data.items.add(new File(['x'], 'net.md')); document.querySelector('.lore-list').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data })); }`);
  await see('Boolean(window.refuse)', 'it under way');
  await press('Xong', 'dialog.lore');
  await js('refuse()');
  await see(`store.get().notices.some(({ kind, text, isPrivate }) => kind === 'error' && text.includes('Ổ đĩa đầy.') && isPrivate)`, 'the notice, which stays on this machine');
});

act('where no AI may write there is no such window, and two calls open one', async () => {
  await open('');
  await js(`{ const { openLore } = await import('/web/panels/lore.js'); openLore(desk); }`);
  assert.equal(await js(`document.querySelector('dialog.lore') === null`), true);
  await begin();
  await openWindow();
  assert.equal(await js(`document.querySelectorAll('dialog.lore').length`), 1);
});
