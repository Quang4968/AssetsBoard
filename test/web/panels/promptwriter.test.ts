/** An AI that writes the words, right in the open box: what the person sees of it, what stays theirs, and that nothing is written or sent twice. */
import assert from 'node:assert/strict';
import { act, ASKED, asked, begin, choose, goTo, into, isOpen, isWriting, js, last, page, press, requests, see, text, undo, values, words } from './promptpage.ts';

const ROW = '.prompt-writer';
const KEYS = 'keys=gemini';
const MINE = 'gấu bông';

// The windows that connect an AI and for what is lent have tests of their own. Here they only say that they were asked for, and `links` answers.
await page?.send('Fetch.enable', { patterns: ['link', 'lore'].map((name) => ({ urlPattern: `*/panels/${name}.js` })) });
page?.waiting.set('Fetch.requestPaused', async ({ requestId, request: { url } }: { requestId: string; request: { url: string } }) => {
  const code = (await (await fetch(url)).text()).replace(/export (function|const) (linkTo|openLore)\b/g, '$1 their_$2');
  const own = url.includes('link') ? `export const linkTo = async (desk, id) => { (window.linkedTo ??= []).push(id); if (window.links) { await desk.store.useWay(id, 'here'); desk.store.setView({ writer: id }); } return Boolean(window.links); };`
    : 'export const openLore = () => { window.loreOpened = (window.loreOpened ?? 0) + 1; };';
  await page.send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'text/javascript' }], body: Buffer.from(`${code}\n${own}`).toString('base64') });
});

const menu = () => page.click('[aria-label="Chọn AI viết"]');
/** The AI takes its time over every answer from now on, until `answer`. */
const slow = () => js(`disk.before = (call) => (call.startsWith('write ') ? new Promise((done) => { window.answer = () => { delete window.answer; done(); }; }) : undefined)`);
const atIt = () => see('window.answer', 'the AI is at it');
const answer = () => js('answer()');
const fails = (sentence: string, status = 502) => js(`{ const { ApiError } = await import('/web/app/api.js'); disk.before = (call) => { if (call.startsWith('write ')) throw new ApiError(${status}, ${JSON.stringify(sentence)}); }; }`);
const works = () => js('disk.before = () => undefined');
const says = async () => (await words(`${ROW} p`)).filter(Boolean);
const wishes = () => js<{ by: string; wish: { kind: string; words?: string; pictures?: string[]; items?: string[]; together?: boolean } }[]>('disk.wishes');
const written = () => see(`document.querySelector('#prompt-text').value.endsWith('tròn và bóng')`, 'the new words');
const isLocked = () => js<boolean>(`document.querySelector('#prompt-text').readOnly`);
const notes = () => js<string[]>('store.get().open.items.map(({ note }) => note)');
const first = () => js('store.setView({ writesFirst: true })');
const copied = (count: number) => see(`copied.length === ${count}`, `request ${count}`);
const typeNew = async (what = MINE) => { await begin(); await page.type(what); };

act('where no AI may write nothing speaks of it', async () => {
  await typeNew();
  assert.deepEqual([await words(ROW), await js(`disk.log.includes('writers')`)], [[], false]);
});

act('one press and better words stand in the field; the own ones are a press away, and so are those of the AI', async () => {
  await choose('v1x0');
  await begin();
  await page.type('đổi nơ');
  await slow();
  await press('Nhờ Gemini viết rõ hơn');
  await atIt();
  assert.deepEqual([await says(), await isLocked(), await text()], [['Gemini đang viết…'], true, 'đổi nơ']);
  await page.key('x');
  await page.key('Enter');
  await answer();
  await written();
  assert.deepEqual([await says(), await isLocked(), await text(), await isWriting()], [['Gemini đã viết theo bộ TidySort.'], false, 'đổi nơ, tròn và bóng', true]);
  assert.deepEqual((await wishes()).map(({ by, wish }) => [by, wish]), [['gemini', { kind: 'words', words: 'đổi nơ', pictures: ['v1x0'], together: false, area: null }]]);
  await press('Lấy lại câu của tôi');
  assert.deepEqual([await text(), await says()], ['đổi nơ', ['Đây là câu của bạn.']]);
  await press('Dùng câu của Gemini');
  assert.equal(await text(), 'đổi nơ, tròn và bóng');
  await page.type('!');
  assert.deepEqual([await says(), await words(`${ROW} .prompt-ask`)], [[], ['Nhờ Gemini viết rõ hơn']]);
}, KEYS);

act('when a change to the words of the AI is taken back the own ones are a press away again', async () => {
  await typeNew();
  await press('Nhờ Gemini viết rõ hơn');
  await written();
  await page.type(', cười');
  assert.deepEqual(await says(), []);
  await undo();
  assert.deepEqual([await text(), await says()], [`${MINE}, tròn và bóng`, ['Gemini đã viết theo bộ TidySort.']]);
  await press('Lấy lại câu của tôi');
  assert.equal(await text(), MINE);
}, KEYS);

act('it says whose style the words follow, and beforehand when there is none to follow', async () => {
  const NONE = 'Chưa chọn phong cách nên Gemini chưa biết game trông thế nào.';
  const [ONE, OTHER] = ['mem-abcd', 'phang-abcd'];
  await js(`store.setBoard({ styleId: null })`);
  await begin();
  assert.deepEqual(await says(), [], 'nobody has asked for anything yet');
  await page.type(MINE);
  assert.deepEqual(await says(), [NONE]);
  await press('Nhờ Gemini viết rõ hơn');
  await written();
  assert.deepEqual(await says(), ['Gemini đã viết lại, chưa theo bộ phong cách nào.']);
  await js(`store.setBoard({ styleId: '${ONE}' })`);
  await press('Nhờ Gemini viết bản khác');
  await see(`document.querySelector('${ROW}').innerText.includes('theo bộ TidySort.')`, 'words that follow it');
  await js(`store.setBoard({ styleId: '${OTHER}' }); store.editStyle('${OTHER}', { name: 'Phẳng' })`);
  assert.deepEqual(await says(), ['Gemini đã viết theo bộ TidySort, chưa theo Phẳng.']);
  await js(`store.editStyle('${OTHER}', { rules: ' ' })`);
  await page.type('!');
  assert.deepEqual(await says(), ['Bộ Phẳng chưa có quy tắc hay ảnh mẫu nên Gemini chưa biết game trông thế nào.']);

  await choose('v1x0');
  await page.key('Escape');
  await begin();
  await page.type('đổi nơ');
  assert.deepEqual(await says(), [], 'the picture that is chosen shows it');
  await press('Nhờ Gemini viết rõ hơn');
  await written();
  assert.deepEqual(await says(), ['Gemini đã viết lại.']);
}, KEYS);

act('words that were written while the style was still empty are not said to follow it once it is filled in', async () => {
  await js(`store.setBoard({ styleId: 'phang-abcd' }); store.editStyle('phang-abcd', { name: 'Phẳng', rules: '' })`);
  await typeNew();
  await press('Nhờ Gemini viết rõ hơn');
  await written();
  await js(`store.editStyle('phang-abcd', { rules: 'flat' })`);
  assert.deepEqual(await says(), ['Gemini đã viết lại, chưa theo bộ phong cách nào.']);
  await press('Nhờ Gemini viết bản khác');
  await see(`document.querySelector('${ROW}').innerText.includes('Gemini đã viết theo bộ Phẳng.')`, 'words that follow it');
}, KEYS);

act('a style that was chosen and cannot be found is not taken for none', async () => {
  await js(`disk.styles.delete('mem-abcd'); disk.emit({ type: 'changed', slug: '' })`);
  await see(`store.get().project.styles.length === 1`, 'the style is gone');
  await typeNew();
  assert.deepEqual([await says(), (await last())[0]], [['Không tìm thấy bộ phong cách nên Gemini chưa biết game trông thế nào.'], 'Không tìm thấy bộ phong cách của board này. Chọn lại bộ phong cách rồi tạo ảnh.']);
}, KEYS);

act('beside the reason why nothing was written stands nothing else that could pass for it', async () => {
  await js(`store.setBoard({ styleId: null })`);
  await typeNew();
  await fails('Gemini không viết được. Thử lại lần nữa.');
  await press('Nhờ Gemini viết rõ hơn');
  await see(`document.querySelector('${ROW} [role=alert]').textContent`, 'the reason');
  assert.deepEqual(await says(), ['Gemini không viết được. Thử lại lần nữa.']);
}, KEYS);

act('asked once more it begins with what the person has said, not with what became of it', async () => {
  await typeNew();
  await press('Nhờ Gemini viết rõ hơn');
  await written();
  await js(`disk.write = ({ words }) => ({ kind: 'words', text: words + ', bằng len, tròn và bóng', lent: 0 })`);
  await press('Nhờ Gemini viết bản khác');
  await see(`document.querySelector('#prompt-text').value.includes('len')`, 'the second version');
  assert.deepEqual([(await wishes()).map(({ wish }) => wish.words), await text()], [[MINE, MINE], 'gấu bông, bằng len, tròn và bóng']);
  await press('Lấy lại câu của tôi');
  assert.equal(await text(), MINE);
}, KEYS);

act('the own words are still a press away after a look at another board or at the list of items', async () => {
  await typeNew();
  await press('Nhờ Gemini viết rõ hơn');
  await written();
  await goTo('phong-ngu');
  await goTo('do-choi');
  await js('desk.prompt.many()');
  await page.key('Escape');
  await begin();
  assert.deepEqual([await text(), await says()], [`${MINE}, tròn và bóng`, ['Gemini đã viết theo bộ TidySort.']]);
  await press('Lấy lại câu của tôi');
  assert.equal(await text(), MINE);
}, KEYS);

act('named pictures, marks with their values, the number of versions and the chosen pictures stay', async () => {
  await choose('v1x0');
  await begin();
  await page.type('giống @Gấu bông 1, nơ <màu>');
  await into(0);
  await page.type('đỏ');
  await press('1 bản');
  await press('3 bản');
  await press('Nhờ Gemini viết rõ hơn');
  await written();
  assert.equal((await wishes())[0]!.wish.words, 'giống @[v0x0], nơ <màu>');
  assert.equal(await text(), 'giống @Gấu bông 1, nơ <màu>, tròn và bóng');
  assert.deepEqual([await values(), (await last())[0]], [['<màu> | >đỏ | '], '3 ảnh, khoảng 3 phút']);
  await press('Chép yêu cầu');
  await copied(1);
  assert.deepEqual((await asked()).map(({ from, wish }) => [from, wish]), Array(3).fill(['v1x0', 'giống @[v0x0], nơ đỏ, tròn và bóng']));
}, KEYS);

act('stopped, folded, with other pictures or on another board: the words stay as they were typed, and nobody hears of it', async () => {
  for (const leave of ['Dừng', 'Escape', 'pictures', 'board']) {
    await choose('v1x0');
    await js(`desk.prompt.open('')`);
    await page.type('đổi nơ');
    await slow();
    await press('Nhờ Gemini viết rõ hơn');
    await atIt();
    if (leave === 'Dừng') await press('Dừng'); else if (leave === 'Escape') await page.key('Escape'); else if (leave === 'pictures') await choose('v2x0'); else { await goTo('phong-ngu'); await goTo('do-choi'); }
    await answer();
    if (!await isOpen()) await js('desk.prompt.open()');
    await page.sleep(80);
    assert.deepEqual([await text(), await says(), await isLocked(), await js('store.get().notices.length')], ['đổi nơ', [], false, 0], leave);
  }
}, KEYS);

act('when it fails the reason stands in the row and the words are there; what has to do with the connection can be put right from there', async () => {
  await typeNew();
  await fails('Gemini đang quá tải nên khoá chưa dùng được. Đợi một lát rồi thử lại.');
  await press('Nhờ Gemini viết rõ hơn');
  await see(`document.querySelector('${ROW} [role=alert]').textContent`, 'the reason');
  assert.deepEqual([await says(), await text(), await words('.prompt-wrong button')], [['Gemini đang quá tải nên khoá chưa dùng được. Đợi một lát rồi thử lại.'], MINE, []], 'whatever the sentence speaks of');
  await fails('Google cần bạn đăng nhập lại.', 424);
  await press('Nhờ Gemini viết rõ hơn');
  await press('Cách nối Gemini…');
  assert.deepEqual([await says(), await js('linkedTo')], [['Google cần bạn đăng nhập lại.'], ['gemini']], 'put away nothing has changed');
  await js('window.links = true');
  await press('Cách nối Gemini…');
  await see(`!document.querySelector('.prompt-wrong').checkVisibility()`, 'the reason is gone');
  await press('Nhờ Gemini viết rõ hơn');
  await see(`document.querySelector('.prompt-wrong').checkVisibility()`, 'the reason again');
  await page.key('x');
  assert.deepEqual(await says(), []);
}, KEYS);

act('a new item is called after what the person typed, not after what the AI has made of it, unless it became something else', async () => {
  await js(`disk.write = () => ({ kind: 'words', text: 'Một quả lê vàng căng tròn, cuống nâu ngắn', lent: 0 }); disk.painter = null`);
  const made = async (change: () => Promise<unknown>) => {
    await typeNew('lê vàng có lá');
    await press('Nhờ Gemini viết rõ hơn');
    await see(`document.getElementById('prompt-text').value.startsWith('Một quả lê')`, 'the words of the AI');
    await change();
    const { length } = await js<unknown[]>('store.get().open.items');
    await js(`document.querySelector('.prompt-go').click()`);
    await see(`store.get().open.items.length === ${length + 1}`, 'the new item');
    return js<string>('store.get().open.items.at(-1).name');
  };
  assert.equal(await made(async () => {}), 'Lê vàng có lá');
  assert.equal(await made(() => page.type(', có đốm')), 'Lê vàng có lá', 'a few words more');
  assert.equal(await made(() => js(`document.getElementById('prompt-text').select()`).then(() => page.type('voi bông'))), 'Voi bông');
}, KEYS);

act('with a part of the picture outlined the AI hears that only this part is meant', async () => {
  await js(`{ const { pictures } = disk.boards.get('do-choi'); for (const name of ['vung-k3v9.png', 'vung-k3v9-trong.png']) pictures.set('images/' + name, pictures.get('images/v1x0.png')); }`);
  await js(`{ store.setView({ chosen: ['v1x0'] }); desk.prompt.openFor({ picture: 'v1x0', file: 'vung-k3v9.png' }); }`);
  await page.type('nơ đỏ');
  await press('Nhờ Gemini viết rõ hơn');
  await see('disk.wishes.length === 1', 'the question');
  assert.equal((await wishes())[0]!.wish.kind === 'words' && (await js<string>('disk.wishes[0].wish.area')), 'vung-k3v9.png');
}, KEYS);

act('the menu says how each one is asked; one that is not connected is connected first, and one that is takes over at once', async () => {
  await typeNew();
  await menu();
  assert.deepEqual(await words('.menu button'), ['ChatGPT trên máy này', 'Gemini, dùng khoá', 'Claude, chưa nối', 'Viết xong vẽ luôn', 'Skill và ghi nhớ dùng kèm…', 'Cách nối Gemini…']);
  await press('Claude, chưa nối');
  await see('window.linkedTo?.length === 1', 'the window that connects');
  assert.deepEqual([await js('store.get().view.writer'), await words(`${ROW} .prompt-ask`)], [null, ['Nhờ Gemini viết rõ hơn']]);
  await js('window.links = true');
  await menu();
  await press('Claude, chưa nối');
  await see(`store.get().view.writer === 'claude'`, 'Claude writes');
  await press('Nhờ Claude viết rõ hơn');
  await written();
  assert.deepEqual((await wishes()).map(({ by }) => by), ['claude']);
  for (const [line, id] of [['Gemini, dùng khoá', 'gemini'], ['Claude trên máy này', 'claude'], ['ChatGPT trên máy này', 'chatgpt']] as const) {
    await menu();
    await press(line);
    assert.equal(await js('store.get().view.writer'), id);
  }
  assert.deepEqual(await js('linkedTo'), ['claude', 'claude'], 'nobody is asked for what is there already');
  await menu();
  assert.equal((await words('.menu button')).some((line) => line.startsWith('Cách nối')), false, 'ChatGPT has a window of its own');
}, `${KEYS}&painter=ready`);

act('how it is connected can be looked at and changed from the menu, also when all is well', async () => {
  await typeNew();
  await menu();
  await press('Cách nối Gemini…');
  assert.deepEqual([await js('linkedTo'), await text()], [['gemini'], MINE]);
}, KEYS);

act('with nobody to ask the press opens the window that connects first; put away nothing happens', async () => {
  await typeNew();
  await press('Nhờ Gemini viết rõ hơn');
  await see('window.linkedTo?.length === 1', 'the window that connects');
  assert.deepEqual([await text(), await says(), await wishes(), await isLocked()], [MINE, [], [], false]);
  await js('window.links = true');
  await press('Nhờ Gemini viết rõ hơn');
  await written();
}, 'keys=');

/** Claude on this machine writes. */
const HERE = 'keys=&here=claude';
const reads = () => js(`disk.locals.claude = { ...disk.locals.claude, asked: 'read' }`);
/** It comes with a look, and there is one every two seconds, or less often on a machine that has much to do. */
const row = (what: string) => see(`document.querySelector('${ROW} p').textContent === ${JSON.stringify(what)}`, what, 15_000);
const halt = () => words(`${ROW} .prompt-halt button`);

act('while Claude writes in its own app the row says what to do there, then that Claude is at it, and the app is a press away', async () => {
  await typeNew();
  await slow();
  await press('Nhờ Claude viết rõ hơn');
  await atIt();
  await row('Bấm gửi câu có sẵn trong app Claude.');
  assert.deepEqual([await halt(), await isLocked()], [['Mở lại Claude', 'Dừng'], true]);
  await press('Mở lại Claude');
  assert.equal(await js(`disk.log.includes('stepTo claude open')`), true);
  await reads();
  await row('Claude đang viết…');
  assert.deepEqual(await halt(), ['Mở lại Claude', 'Dừng']);
  await js(`{ const now = performance.now.bind(performance); performance.now = () => now() + 61_000; }`);
  await row('Claude đang viết… Lâu quá thì xem app Claude, có thể nó đang hỏi bạn.');
  await answer();
  await written();
  assert.deepEqual([await says(), await halt()], [['Claude đã viết theo bộ TidySort.'], []]);
  const looks = () => js<number>(`disk.log.filter((call) => call === 'local claude').length`);
  const last = await looks();
  await page.sleep(2100);
  assert.equal(await looks(), last, 'nobody looks into it any more');
}, HERE);

act('as long as the Claude app is not open nobody is told to send a sentence that does not stand there', async () => {
  await typeNew();
  await slow();
  await press('Nhờ Claude viết rõ hơn');
  await atIt();
  await row('Vào app Claude, thấy câu gõ sẵn ở đó thì bấm gửi.');
  assert.deepEqual([await halt(), await js(`document.querySelector('${ROW} p').classList.contains('muted')`)], [['Mở lại Claude', 'Dừng'], false], 'there is something to do for the person');
  await js(`disk.locals.claude = { ...disk.locals.claude, state: 'ready' }`);
  await row('Bấm gửi câu có sẵn trong app Claude.');
  await js(`disk.locals.claude = { ...disk.locals.claude, state: 'asleep' }`);
  await row('Vào app Claude, thấy câu gõ sẵn ở đó thì bấm gửi.');
}, `${HERE}&claude=asleep`);

act('what Claude did with the question before is not taken for the next one, and Stop ends it', async () => {
  await typeNew();
  await reads();
  await js(`store.lookAtLocal('claude')`);
  await js(`disk.before = (call) => (/^(write|local) /.test(call) ? new Promise((done) => { window.answer = done; }) : undefined)`);
  await press('Nhờ Claude viết rõ hơn');
  await row('Bấm gửi câu có sẵn trong app Claude.');
  await press('Dừng');
  assert.deepEqual([await says(), await text(), await isLocked(), await js('store.get().notices.length')], [[], MINE, false, 0]);
}, HERE);

act('of many items each part is sent by itself in the Claude app, and the row says so and how far it is', async () => {
  await js('desk.prompt.many(store.get().open.items.map(({ id }) => id))');
  await slow();
  await press('Nhờ Claude tả 60 món');
  await atIt();
  await row('Bấm gửi câu có sẵn trong app Claude. 60 món nên phải gửi 2 lần.');
  await reads();
  await row('Claude đang tả, 0/60');
  await answer();
  await atIt();
  await row('Đã tả 40/60. Bấm gửi câu mới trong app Claude để tả tiếp.');
  await reads();
  await row('Claude đang tả, 40/60');
  await answer();
  await see(`store.get().notices.at(-1)?.text === 'Claude đã viết mô tả của 60 món vào bảng.'`, 'the notice');
}, `${HERE}&items=60`);

act('a part that fails for want of a connection keeps what came before, and offers the window', async () => {
  await js('desk.prompt.many(store.get().open.items.map(({ id }) => id))');
  await slow();
  await press('Nhờ Claude tả 45 món');
  await atIt();
  await fails('Không thấy phần nối trong app Claude nữa.', 424);
  await js('answer()');
  await see(`document.querySelector('.prompt-wrong').checkVisibility()`, 'the reason');
  assert.deepEqual([await says(), await words('.prompt-wrong button')], [['Mới tả được 40/45 món. Không thấy phần nối trong app Claude nữa.'], ['Cách nối Claude…']]);
}, `${HERE}&items=45`);

act('what is lent stands at the right, and opens its window', async () => {
  await typeNew();
  assert.deepEqual(await words('.prompt-lent'), ['Kèm 1 skill']);
  await js(`store.lend(['ve-do-choi', 'mau', 'tidy'])`);
  await see(`document.querySelector('.prompt-lent').textContent === 'Kèm 2 skill, ghi nhớ'`, 'what is lent');
  await js('store.lend([])');
  await press('Thêm skill, ghi nhớ');
  await menu();
  await press('Skill và ghi nhớ dùng kèm…');
  assert.equal(await js('loreOpened'), 2);
}, KEYS);

act('nothing typed is nothing to write; who can write is asked once, and a failure of that is silent', async () => {
  await js(`disk.before = (call) => { if (call === 'writers') throw new Error('x'); }`);
  await begin();
  const isOff = () => js<boolean>(`document.querySelector('.prompt-ask button').disabled`);
  assert.deepEqual([await isOff(), await words(`${ROW} .prompt-ask`), await js('store.get().notices.length')], [true, ['Nhờ Gemini viết rõ hơn'], 0]);
  await works();
  for (let n = 0; n < 3; n++) { await page.key('Escape'); await begin(); }
  assert.equal(await js(`disk.log.filter((call) => call === 'writers').length`), 2, 'once more after the failure, and no more');
  await js('desk.prompt.many()');
  assert.deepEqual([await isOff(), await words(`${ROW} .prompt-ask`)], [false, ['Nhờ Gemini tả 4 món']]);
  await page.click('[aria-label="Chọn hết"]');
  assert.deepEqual([await isOff(), await words(`${ROW} .prompt-ask`)], [true, ['Nhờ Gemini tả món']]);
}, KEYS);

act('what was connected or chosen in another window is known here when the person comes back, and nobody looks while they are at it themselves', async () => {
  const elsewhere = (way: string | null, ...on: string[]) => js(`disk.writers = disk.writers.map((one) => (one.id === 'claude' ? { ...one, way: ${JSON.stringify(way)}, key: ${way && "'xyz7'"} } : one));
    disk.lore = disk.lore.map((one) => ({ ...one, isOn: ${JSON.stringify(on)}.includes(one.id) }))`);
  const back = () => js(`dispatchEvent(new Event('focus'))`);
  const says = (button: string, lent: string) => see(`[...document.querySelectorAll('.prompt-ask, .prompt-lent')].map((one) => one.innerText.trim()).join() === '${button},${lent}'`, `${button}, ${lent}`);
  await typeNew();
  await says('Nhờ Gemini viết rõ hơn', 'Kèm 1 skill');
  await elsewhere('key', 've-do-choi', 'mau', 'tidy');
  await back();
  await says('Nhờ Claude viết rõ hơn', 'Kèm 2 skill, ghi nhớ');
  await page.key('Escape');
  await elsewhere(null);
  await back();
  await begin();
  await says('Nhờ Gemini viết rõ hơn', 'Thêm skill, ghi nhớ');
  await js(`desk.root.append(document.createElement('dialog')); desk.root.lastElementChild.showModal(); disk.log.length = 0`);
  await back();
  assert.deepEqual(await js('disk.log'), []);
}, 'keys=');

act('the ticked items of a long list are described part by part, as one step that one press takes back', async () => {
  const before = await notes();
  const sentence = await js('store.get().open.board.template');
  await js('desk.prompt.many(store.get().open.items.map(({ id }) => id))');
  await slow();
  await press('Nhờ Gemini tả 45 món');
  await atIt();
  assert.deepEqual(await says(), ['Gemini đang tả, 0/45']);
  await answer();
  await atIt();
  assert.deepEqual([await says(), await notes()], [['Gemini đang tả, 40/45'], before], 'nothing is there before all of it is');
  await answer();
  await see(`store.get().notices.at(-1)?.text === 'Gemini đã viết mô tả của 45 món vào bảng.'`, 'the notice');
  assert.ok((await notes()).every((note) => note.endsWith('tròn và bóng')));
  assert.deepEqual([(await wishes()).map(({ wish }) => wish.items!.length), await text(), await js('store.get().open.board.template')], [[40, 5], sentence, sentence]);
  await press('Hoàn tác', '.notice button');
  assert.deepEqual([await notes(), await js('store.get().canUndo')], [before, false]);
}, `${KEYS}&items=45`);

act('when the notes come back as they were nothing is offered to be taken back', async () => {
  await js(`disk.write = (_, full) => ({ kind: 'notes', lent: 0, notes: full.items.map(({ id, note }) => ({ id, note })) })`);
  await js('desk.prompt.many(store.get().open.items.map(({ id }) => id))');
  await js(`[...document.querySelectorAll('.prompt-ask button')][0].click()`);
  await see(`/đã viết mô tả/.test(store.get().notices.at(-1)?.text)`, 'the notice');
  assert.deepEqual([await js('store.get().notices.at(-1).undoes ?? null'), await js('store.get().canUndo')], [null, false]);
}, `${KEYS}&items=5`);

act('what came before a part failed is kept, and so is a note that was written by hand meanwhile', async () => {
  await js('desk.prompt.many(store.get().open.items.map(({ id }) => id))');
  await slow();
  await press('Nhờ Gemini tả 45 món');
  await atIt();
  await js(`store.editItem('i0', { note: 'của tôi' })`);
  await answer();
  await atIt();
  await fails('Gemini đang quá tải.');
  await js(`disk.before = () => undefined; disk.write = () => { throw new Error('Gemini đang quá tải.'); }; answer()`);
  await see(`document.querySelector('.prompt-wrong').checkVisibility()`, 'the reason');
  assert.deepEqual(await says(), ['Mới tả được 40/45 món. Gemini đang quá tải.']);
  const [own, ...others] = await notes();
  assert.deepEqual([own, others.filter((note) => note.endsWith('bóng')).length, await js('store.get().notices.at(-1).text')], ['của tôi', 39, 'Gemini đã viết mô tả của 39 món vào bảng.']);
}, `${KEYS}&items=45`);

act('when another window has begun to write meanwhile nobody is told of notes that were not taken', async () => {
  const before = await notes();
  await js('desk.prompt.many()');
  await slow();
  await press('Nhờ Gemini tả 4 món');
  await atIt();
  await js(`disk.writer = false; disk.emit({ type: 'writer', writer: false }); answer()`);
  await see('store.get().notices.length > 0', 'why not');
  assert.deepEqual([await notes(), (await js<string[]>('store.get().notices.map(({ text }) => text)')).filter((one) => /đã viết mô tả/.test(one))], [before, []]);
}, KEYS);

act('stopped halfway, the notes that came are kept', async () => {
  await js('desk.prompt.many(store.get().open.items.map(({ id }) => id))');
  await slow();
  await press('Nhờ Gemini tả 45 món');
  await atIt();
  await answer();
  await atIt();
  await choose('v1x0');
  assert.deepEqual(await says(), ['Gemini đang tả, 40/45'], 'a list is about no picture, so another one does not stop it');
  await press('Dừng');
  await see(`store.get().notices.at(-1)?.text === 'Gemini đã viết mô tả của 40 món vào bảng.'`, 'the notice');
  assert.deepEqual([await says(), (await notes()).filter((note) => note.endsWith('bóng')).length], [[], 40]);
}, `${KEYS}&items=45`);

act('written and sent with one Enter: once, however long the key is held, and once more it is only sent', async () => {
  const before = await requests();
  await first();
  await choose('v1x0');
  await begin();
  await page.type('đổi nơ');
  assert.equal((await last())[1], 'Gemini viết, chép yêu cầu');
  await slow();
  await page.key('Enter', { hold: true });
  for (let n = 0; n < 4; n++) await page.key('Enter', { hold: true });
  await atIt();
  await page.click('.prompt-go');
  assert.deepEqual([(await wishes()).length, await requests()], [0, before]);
  await answer();
  await copied(1);
  assert.deepEqual([(await wishes()).length, (await asked()).map(({ wish }) => wish)], [1, Array(2).fill('đổi nơ, tròn và bóng')]);
  assert.deepEqual([await last(), await says(), await text()], [ASKED, [], 'đổi nơ, tròn và bóng']);
  await press('Tạo thêm lần nữa');
  await copied(2);
  assert.deepEqual([(await wishes()).length, await requests()], [1, before + 2]);
}, KEYS);

act('what the words are about is changed while the AI still writes: it stops, and nothing is sent that it was not asked about', async () => {
  const before = await requests();
  await js(`{ const { pictures } = disk.boards.get('do-choi'); for (const name of ['vung-k3v9.png', 'vung-k3v9-trong.png']) pictures.set('images/' + name, pictures.get('images/v1x0.png')); }`);
  await first();
  const outline = () => js(`desk.prompt.openFor({ picture: 'v1x0', file: 'vung-k3v9.png' })`);
  const ways: [string[], () => Promise<unknown>][] = [[['v1x0', 'v2x0'], () => press('Gộp thành một')], [['v1x0'], outline], [['v1x0'], () => page.click('[aria-label="Bỏ vùng khoanh, vẽ lại cả ảnh"]')]];
  for (const [n, [chosen, change]] of ways.entries()) {
    await choose(...chosen);
    if (n < 2) await js(`desk.prompt.open('')`); else await outline();
    if (n < 2) await page.type('đổi nơ');
    await slow();
    await page.key('Enter');
    await atIt();
    await change();
    await answer();
    await page.sleep(80);
    assert.deepEqual([await requests(), await text(), await isLocked(), await says()], [before, 'đổi nơ', false, []], `way ${n + 1}`);
  }
}, KEYS);

act('a double click writes and sends once', async () => {
  const before = await requests();
  await first();
  await typeNew();
  const [x, y] = await js<[number, number]>(`(({ x, y }) => [x + 20, y + 10])(document.querySelector('.prompt-go').getBoundingClientRect())`);
  await slow();
  await page.click(x, y, { wait: 0 });
  await page.click(x, y, { count: 2 });
  await atIt();
  await answer();
  await copied(1);
  await page.sleep(100);
  assert.deepEqual([await requests(), (await wishes()).length], [before + 1, 1]);
  await typeNew();
  await slow();
  const [a, b] = await js<[number, number]>(`(({ x, y }) => [x + 20, y + 10])(document.querySelector('.prompt-ask').getBoundingClientRect())`);
  for (const at of [a, a + 40, a + 80, a + 110]) {
    await page.click(a, b, { wait: 0 });
    await atIt();
    await page.click(at, b, { count: 2 });
    assert.deepEqual(await says(), ['Gemini đang viết…'], 'the second half does not stop it');
    await press('Dừng');
  }
}, KEYS);

act('words that were written already, and own ones that were taken back, are sent as they stand', async () => {
  await first();
  await choose('v1x0');
  await begin();
  await page.type('đổi nơ');
  await press('Nhờ Gemini viết rõ hơn');
  await written();
  assert.equal(await requests(), 1, 'the other button only writes');
  assert.equal((await last())[1], 'Chép yêu cầu');
  await press('Lấy lại câu của tôi');
  assert.equal((await last())[1], 'Chép yêu cầu');
  await page.key('Enter');
  await copied(1);
  assert.deepEqual([(await wishes()).length, (await asked())[0]!.wish], [1, 'đổi nơ']);
  await page.type('!');
  assert.equal((await last())[1], 'Gemini viết, chép yêu cầu');
}, KEYS);

act('when nothing could be written nothing is sent, and the own words can go as they are', async () => {
  const before = await requests();
  await first();
  await typeNew();
  await fails('Gemini đang quá tải.');
  await page.key('Enter');
  await see(`document.querySelector('.prompt-wrong').checkVisibility()`, 'the reason');
  assert.deepEqual([await requests(), await text()], [before, MINE]);
  await press('Vẽ luôn câu của tôi');
  await copied(1);
  assert.deepEqual((await asked())[0]!.wish, MINE);
}, KEYS);

act('of a list only the items without a note are written before it is sent', async () => {
  await first();
  await js(`store.editItem('i14', { note: '' })`);
  await js(`desk.prompt.many(['i14', 'i15'])`);
  assert.equal((await last())[1], 'Gemini viết, chép yêu cầu');
  await page.key('Enter');
  await copied(1);
  assert.deepEqual([(await wishes()).map(({ wish }) => wish.items), (await notes()).slice(14, 16)], [[['i14']], ['radio cũ, tròn và bóng', 'xanh rêu']]);
  await js(`desk.prompt.many(['i14', 'i15'])`);
  assert.equal((await last())[1], 'Chép yêu cầu');
}, KEYS);

act('a sentence that has no place for a description needs none: nobody writes one before it is sent', async () => {
  await first();
  await js(`store.editItem('i14', { note: '' }); store.setBoard({ template: 'cute <tên>' })`);
  await js(`desk.prompt.many(['i14'])`);
  assert.equal((await last())[1], 'Chép yêu cầu');
  await page.key('Enter');
  await copied(1);
  assert.deepEqual(await wishes(), []);
}, KEYS);

act('items that are ticked while the AI writes for the others are described as well before all of it is sent, and those without a tick are not', async () => {
  await first();
  await js(`store.editNotes(['i14', 'i15', 'i16'].map((id) => ({ id, note: '' })))`);
  await js(`desk.prompt.many(['i14', 'i15'])`);
  await slow();
  await page.key('Enter');
  await atIt();
  await js(`document.querySelector('.many tr[data-id="i16"] input').click()`);
  await answer();
  await atIt();
  assert.deepEqual(await says(), ['Gemini đang tả, 2/3']);
  await js(`document.querySelector('.many tr[data-id="i15"] input').click()`);
  await answer();
  await copied(1);
  assert.deepEqual((await wishes()).map(({ wish }) => wish.items), [['i14', 'i15'], ['i16']]);
  assert.deepEqual([await notes().then((all) => all.slice(14, 17).every(Boolean)), (await asked())[0]!.items], [true, ['i14', 'i16']]);
}, KEYS);

act('so is an item that joins the list only then', async () => {
  await first();
  await js(`store.editItem('i14', { note: '' })`);
  await js('desk.prompt.many()');
  await slow();
  await page.key('Enter');
  await atIt();
  await js(`store.addItems([{ code: '', name: 'Nến', note: '', wanted: 1, size: null, start: 1 }])`);
  await answer();
  await atIt();
  await answer();
  await copied(1);
  assert.deepEqual([(await notes()).at(-1), (await wishes()).length], ['nến, tròn và bóng', 2]);
}, KEYS);

act('an item that the AI left out is drawn all the same, and it is not asked again and again', async () => {
  await first();
  await js(`store.editNotes([{ id: 'i14', note: '' }, { id: 'i15', note: '' }]); disk.write = () => ({ kind: 'notes', lent: 0, notes: [{ id: 'i14', note: 'gỗ' }] })`);
  await js(`desk.prompt.many(['i14', 'i15'])`);
  await page.key('Enter');
  await copied(1);
  assert.deepEqual([(await wishes()).length, (await asked()).flatMap(({ items }) => items)], [1, ['i14', 'i15', 'i14', 'i15']]);
}, KEYS);

act('ChatGPT writes only for whoever agrees to the account, and has not to be asked again for the drawing', async () => {
  await js(`store.setView({ writer: 'chatgpt' })`);
  await typeNew();
  await press('Nhờ ChatGPT viết rõ hơn');
  await see(`document.querySelector('dialog.connect')?.open`, 'the window');
  assert.deepEqual(await words('dialog.connect button:not(.icon-btn)'), ['Viết bằng tài khoản này']);
  assert.match((await words('dialog.connect'))[0]!, /tên board và món, .*skill và ghi nhớ bạn chọn dùng kèm được gửi tới ChatGPT/);
  await page.key('Escape');
  await see(`!document.querySelector('dialog.connect')`, 'it is put away');
  assert.deepEqual([await wishes(), await says(), await text(), await js('store.get().notices.length')], [[], [], MINE, 0]);
  await press('Nhờ ChatGPT viết rõ hơn');
  await press('Viết bằng tài khoản này');
  await written();
  assert.deepEqual([await js('disk.wishes[0].terms.pays'), await js('store.get().view.artist')], ['plan', null], 'who draws is another question');
  await press('Vẽ bằng ChatGPT');
  await see(`disk.log.some((call) => call.startsWith('draw'))`, 'it is drawn');
  assert.equal(await js(`document.querySelector('dialog.connect')`), null);
}, `${KEYS}&painter=ready`);

act('the button says who does what', async () => {
  await first();
  await typeNew();
  const go = async () => (await last())[1];
  assert.equal(await go(), 'Gemini viết, ChatGPT vẽ');
  await js(`store.setView({ writer: 'chatgpt' })`);
  assert.equal(await go(), 'ChatGPT viết rồi vẽ');
  await js(`store.setView({ artist: 'chat' })`);
  assert.equal(await go(), 'ChatGPT viết, chép yêu cầu');
  await menu();
  await press('Viết xong vẽ luôn');
  assert.deepEqual([await go(), await js('store.get().view.writesFirst')], ['Chép yêu cầu', false]);
}, `${KEYS}&painter=ready`);

act('with the keyboard alone: it goes back to the text when the pressed button is gone', async () => {
  await typeNew();
  await slow();
  await page.key('Tab');
  assert.equal(await js(`document.activeElement.innerText.trim()`), 'Nhờ Gemini viết rõ hơn');
  await page.key('Enter');
  await atIt();
  assert.equal(await isWriting(), true);
  await answer();
  await written();
  assert.equal(await isWriting(), true);
}, KEYS);

act('whoever makes this app hears that the own words were taken back', async () => {
  await js(`{ window.heard = []; const { listening } = await import(performance.getEntriesByType('resource').find(({ name }) => name.endsWith('/app/telling.js')).name);
    listening(store, async (rows) => { heard.push(...rows.map(({ what }) => what)); }, { onBug() {} }, undefined, { soon: 1, typed: 1, sentence: 1 }); }`);
  await typeNew();
  await press('Nhờ Gemini viết rõ hơn');
  await written();
  await press('Lấy lại câu của tôi');
  await press('Dùng câu của Gemini');
  await see(`heard.filter((what) => /câu của/.test(what)).join() === 'Lấy lại câu của mình,Dùng lại câu của AI'`, 'both are told');
}, `${KEYS}&reports=on`);

act('a page that only looks has nothing written', async () => {
  await js(`desk.prompt.open(${JSON.stringify(MINE)})`);
  assert.deepEqual(await js(`[...document.querySelectorAll('.prompt-ask button')].map((one) => one.disabled)`), [true, true]);
}, `${KEYS}&reading`);
