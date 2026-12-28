/** Something new in the kind of a picture, one after the other: the control that says so, the box that goes on by itself, and the way back from each of it. */
import assert from 'node:assert/strict';
import { jobFor } from '../../../src/core/writing.ts';
import { readWish } from '../../../src/server/writing.ts';
import { act, ASKED, begin, choose, goTo, hold, into, isOpen, isWriting, js, last, letGo, page, press, requests, see, text, type, words } from './promptpage.ts';

const LINE = '.prompt-line';
const NEXT = 'Món kế tiếp là gì? Nhấn ↑ để lấy lại câu vừa gửi';
const GONE = 'Đã nhờ vẽ, ảnh sẽ về trên canvas. Gõ tiếp món kế.';
const COMMAND = { mods: process.platform === 'darwin' ? 'meta' : 'ctrl' };
const copied = (count: number) => see(`copied.length === ${count}`, `request ${count}`);
/** What the last requests were, the newest last: the words, what they start from, what went along, and the name of the item. */
const made = (count: number) => js<[string, string | null, string[], string][]>(`store.get().open.requests.slice(-${count}).map(({ shots: [{ wish, from, named, items: [id] }] }) =>
  [wish, from, named, store.get().open.items.find((item) => item.id === id)?.name])`);
const goal = async () => (await js<string[]>(`[...document.querySelectorAll('.prompt-from .seg [aria-pressed="true"]')].filter((one) => one.checkVisibility()).map((one) => one.textContent)`)).join();
const chosen = () => js<string[]>('store.get().view.chosen');
const hint = () => js<string>(`document.querySelector('#prompt-text').placeholder`);
const note = async () => (await words('.prompt-note')).join();
const items = () => js<number>('store.get().open.items.length');
/** With M on this picture. */
const like = async (id: string) => { await choose(id); await js('desk.canvas.focus()'); await page.key('m'); };
/** The next request comes to nothing. */
const refuse = () => js(`disk.before = (call) => { if (call.startsWith('saveRequest')) throw new Error('Ổ đĩa đầy.'); }`);

act('with M a picture is only an example: each sentence is an item of its own, and the box goes on', async () => {
  const before = await items();
  await like('v1x0');
  assert.deepEqual([await isOpen(), await goal(), await text(), await hint()], [true, 'Món mới', '', 'Tả món mới, ảnh đang chọn chỉ đi kèm làm mẫu. Ví dụ: kiếm băng, lưỡi xanh trong']);
  assert.match((await words('.prompt-from'))[0]!, /^và lấy mẫu từ: Bản mới Món mới$/);
  await page.type('kiếm lửa, cán vàng');
  assert.deepEqual(await last(), ['Món mới, 2 ảnh, khoảng 2 phút', 'Chép yêu cầu']);
  await page.key('Enter');
  await copied(1);
  assert.deepEqual([await isOpen(), await text(), await isWriting(), await chosen(), await goal(), await hint(), (await last())[0]], [true, '', true, ['v1x0'], 'Món mới', NEXT, GONE]);
  await page.type('kiếm băng, lưỡi xanh');
  assert.equal((await last())[0], 'Món mới, 2 ảnh, khoảng 2 phút');
  await page.key('Enter');
  await copied(2);
  assert.deepEqual(await made(2), [['kiếm lửa, cán vàng', null, ['v1x0'], 'Kiếm lửa'], ['kiếm băng, lưỡi xanh', null, ['v1x0'], 'Kiếm băng']]);
  assert.equal(await items(), before + 2);
});

act('the same with a press on Món mới, and with several pictures', async () => {
  await choose('v1x0', 'v2x0');
  await page.key('r');
  assert.deepEqual([await goal(), await words('.prompt-from .seg button')], ['Từng ảnh', ['Từng ảnh', 'Gộp thành một', 'Món mới']]);
  await page.type('kiếm lửa');
  await press('Món mới');
  assert.deepEqual([await goal(), await text(), await isWriting()], ['Món mới', 'kiếm lửa', true]);
  await page.key('Enter');
  await copied(1);
  assert.deepEqual([await made(1), await text(), await goal()], [[['kiếm lửa', null, ['v1x0', 'v2x0'], 'Kiếm lửa']], '', 'Món mới']);
});

act('letters that are typed while the first request is on its way belong to the next sentence only', async () => {
  await like('v1x0');
  await page.type('kiếm lửa');
  await hold();
  await page.key('Enter');
  await type('rìu');
  await see('window.release', 'the request on its way');
  assert.equal(await text(), 'rìu');
  await letGo();
  await copied(1);
  assert.equal(await text(), 'rìu');
  await page.key('Enter');
  await copied(2);
  assert.deepEqual((await made(2)).map(([wish]) => wish), ['kiếm lửa', 'rìu']);
});

act('the command key with Enter makes a new item whatever the buttons say, and goes on', async () => {
  await choose('v1x0');
  await page.key('r');
  await page.type('rương gỗ');
  assert.equal(await goal(), 'Bản mới');
  await page.key('Enter', COMMAND);
  await copied(1);
  assert.deepEqual([await made(1), await text(), await goal(), await isOpen()], [[['rương gỗ', null, ['v1x0'], 'Rương gỗ']], '', 'Món mới', true]);
  // Ctrl and Alt together are AltGr.
  await press('Bản mới');
  await page.type('to hơn');
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: 3 });
  await copied(2);
  assert.deepEqual([(await made(1))[0]!.slice(0, 2), await text()], [['to hơn', 'v1x0'], 'to hơn'], 'a version, as with Enter alone');
});

act('after a version was sent it only clears the field for the next item, also while that one is on its way', async () => {
  for (const isSlow of [false, true]) {
    await js(`copied.length = 0; delete window.release; desk.prompt.fold()`);
    await choose('v1x0');
    await page.key('r');
    await page.type('to hơn');
    const before = await requests();
    if (isSlow) await hold();
    await page.key('Enter');
    await see(isSlow ? 'window.release' : 'copied.length === 1', 'the request');
    await page.key('Enter', COMMAND);
    assert.deepEqual([await text(), await goal(), await isOpen()], ['', 'Món mới', true], String(isSlow));
    if (isSlow) { await letGo(); await copied(1); }
    await page.sleep(100);
    assert.deepEqual([await requests(), await text(), await goal()], [before + 1, '', 'Món mới'], String(isSlow));
    await page.type('rương');
    await page.key('Enter');
    await copied(2);
    assert.deepEqual((await made(2)).map(([wish, from, named]) => [wish, from, named]), [['to hơn', 'v1x0', []], ['rương', null, ['v1x0']]], String(isSlow));
    await page.key('Escape');
  }
});

act('with an empty field it only turns the choice, and with nothing chosen it begins a row of items', async () => {
  const before = await requests();
  await choose('v1x0');
  await page.key('r');
  await page.key('Enter', COMMAND);
  assert.deepEqual([await goal(), await requests(), await isOpen()], ['Món mới', before, true]);
  await page.key('Escape');
  await choose();
  await begin();
  await page.type('kiếm');
  await page.key('Enter', COMMAND);
  await copied(1);
  assert.deepEqual([await isOpen(), await text(), await hint()], [true, '', NEXT]);
  await page.type('khiên');
  await page.key('Enter');
  await copied(2);
  assert.deepEqual([await isOpen(), await made(2)], [true, [['kiếm', null, [], 'Kiếm'], ['khiên', null, [], 'Khiên']]]);
  await page.key('Escape');
  await begin();
  await page.type('cung');
  await page.key('Enter');
  await copied(3);
  await see('!desk.prompt.isOpen()', 'without it the box folds as ever');
});

act('in a batch and with a part outlined it is Enter', async () => {
  await js('desk.prompt.many()');
  await page.key('Enter', COMMAND);
  await copied(1);
  assert.equal(await js(`store.get().open.requests.at(-1).shots[0].wish`), '');
  await js(`{ const { pictures } = disk.boards.get('do-choi'); pictures.set('images/v0x1-trong.png', pictures.get('images/v0x1.png')); desk.prompt.openFor({ picture: 'v0x0', file: 'v0x1.png' }); }`);
  await page.type('nơ đỏ');
  await page.key('Enter', COMMAND);
  await copied(2);
  assert.deepEqual([await js(`store.get().open.requests.at(-1).shots[0].area`), await text(), await last()], ['v0x1.png', 'nơ đỏ', ASKED]);
});

act('a mark without a value gets it first, and the values are still there for the next item', async () => {
  const before = await requests();
  await like('v1x0');
  await page.type('kiếm <màu>');
  await page.key('Enter');
  assert.deepEqual([await requests(), await isWriting()], [before, false]);
  await page.type('đỏ');
  await js(`document.querySelector('#prompt-text').focus()`);
  await page.key('Enter');
  await copied(1);
  assert.equal(await text(), '');
  await page.type('khiên <màu>');
  await page.key('Enter');
  await copied(2);
  assert.deepEqual((await made(2)).map(([wish]) => wish), ['kiếm đỏ', 'khiên đỏ']);
});

act('when nothing came of it the words are back, and nothing that was typed meanwhile is lost for them', async () => {
  await like('v1x0');
  await page.type('kiếm lửa');
  await refuse();
  await page.key('Enter');
  await see(`document.querySelector('#prompt-text').value === 'kiếm lửa'`, 'the words are back');
  assert.deepEqual([await goal(), await isOpen(), await js('store.get().notices.at(-1).kind')], ['Món mới', true, 'error']);
  // Typed meanwhile, and one more that comes to nothing.
  await js(`disk.before = (call) => { if (call.startsWith('saveRequest')) return new Promise((done, fail) => { (window.stops ??= []).push(() => fail(new Error('Ổ đĩa đầy.'))); }); }`);
  await page.key('Enter');
  await page.type('rìu');
  await page.key('Enter');
  await page.type('cung');
  await see('window.stops?.length === 1', 'the first is on its way');
  await js('stops[0]()');
  await see('window.stops.length === 2', 'the second');
  await js('stops[1]()');
  await page.sleep(150);
  assert.equal(await text(), 'cung');
  await js(`document.querySelector('#prompt-text').select()`);
  await page.key('Backspace');
  await page.key('Escape');
  assert.deepEqual(await words(LINE), ['kiếm lửa'], 'each is an item of its own');
  await begin();
  assert.deepEqual([await goal(), await words('.prompt-note')], ['Món mới', ['Chưa gửi được: “rìu”. Lấy lại']]);
});

act('on another board by then, the words wait for their own', async () => {
  await like('v1x0');
  await page.type('kiếm lửa');
  await js(`disk.before = (call) => { if (call.startsWith('saveRequest')) return new Promise((done, fail) => { window.stop = () => fail(new Error('Ổ đĩa đầy.')); }); }`);
  await page.key('Enter');
  await see('window.stop', 'the request on its way');
  await js(`void store.openBoard('phong-ngu')`);
  await js('stop(); disk.before = () => undefined');
  await see(`store.get().open.slug === 'phong-ngu'`, 'the other board');
  await page.sleep(100);
  assert.equal(await text(), '');
  await goTo('do-choi');
  assert.equal(await text(), 'kiếm lửa');
});

act('undo in the field that has gone on takes back the request and its item and nothing before them, also when it is held down', async () => {
  await js(`store.editItem('i0', { note: 'trước đó' })`);
  const before = await items();
  await like('v1x0');
  await page.type('kiếm lửa');
  await page.key('Enter');
  await copied(1);
  const isGivenUp = () => js<boolean>(`store.get().open.requests.at(-1).shots.every(({ state }) => state === 'cancelled')`);
  await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 4, autoRepeat: true });
  assert.equal(await isGivenUp(), false, 'held down it does nothing');
  await page.key('z', { mods: 'meta' });
  assert.deepEqual([await isGivenUp(), await items(), (await last())[0]], [true, before + 1, '']);
  await page.key('z', { mods: ['meta', 'shift'] });
  assert.deepEqual([await isGivenUp(), (await last())[0]], [false, GONE]);
  for (let n = 0; n < 5; n++) await page.key('z', { mods: 'meta' });
  assert.deepEqual([await isGivenUp(), await items(), await js(`store.get().open.items[0].note`)], [true, before, 'trước đó']);
});

act('after a letter undo is that of the field', async () => {
  const before = await items();
  await like('v1x0');
  await page.type('kiếm lửa');
  await page.key('Enter');
  await copied(1);
  await type('ab');
  await page.key('z', { mods: 'meta' });
  assert.deepEqual([await items(), await js(`store.get().open.requests.at(-1).shots[0].state`)], [before + 1, 'waiting']);
});

act('↑ in the empty field brings the last sentence back, and it is an item of its own', async () => {
  await like('v1x0');
  await page.key('ArrowUp');
  assert.equal(await text(), '', 'nothing was sent yet');
  await page.type('kiếm lửa');
  await page.key('Enter');
  await copied(1);
  await page.key('ArrowUp');
  assert.deepEqual([await text(), await js(`document.querySelector('#prompt-text').selectionStart`), await goal(), (await last())[0]], ['kiếm lửa', 8, 'Món mới', 'Món mới, 2 ảnh, khoảng 2 phút']);
  await page.key('ArrowUp');
  assert.equal(await text(), 'kiếm lửa', 'in a text the arrow is the browser’s');
  await page.key('Enter');
  await copied(2);
  assert.deepEqual((await made(2)).map(([wish, , , name]) => [wish, name]), Array(2).fill(['kiếm lửa', 'Kiếm lửa']));
  await goTo('phong-ngu');
  await begin();
  await page.key('ArrowUp');
  assert.equal(await text(), '', 'a sentence stays with its board');
});

act('the same words typed once more are another item', async () => {
  await like('v1x0');
  for (const count of [1, 2]) {
    await page.type('kiếm lửa');
    await page.key('Enter');
    await copied(count);
  }
  assert.equal((await made(2)).length, 2);
});

act('the same words sent again while the first are still on their way stay in the field until they can go', async () => {
  await like('v1x0');
  await hold();
  await page.type('kiếm lửa');
  await page.key('Enter', COMMAND);
  await see('window.release', 'the request on its way');
  await page.type('kiếm lửa');
  await page.key('Enter', COMMAND);
  assert.equal(await text(), 'kiếm lửa');
  await letGo();
  await copied(1);
  await page.key('Enter', COMMAND);
  await copied(2);
  assert.equal(await text(), '');
});

act('↑ after a part was outlined brings the sentence for that part', async () => {
  await like('v1x0');
  await page.type('nơ đỏ');
  await page.key('Enter');
  await copied(1);
  await page.key('Escape');
  await js(`{ const { pictures } = disk.boards.get('do-choi'); pictures.set('images/v0x1-trong.png', pictures.get('images/v0x1.png')); desk.prompt.openFor({ picture: 'v0x0', file: 'v0x1.png' }); }`);
  await page.key('ArrowUp');
  assert.equal(await text(), 'nơ đỏ');
  await page.key('Enter');
  await copied(2);
  assert.equal(await js(`store.get().open.requests.at(-1).shots[0].area`), 'v0x1.png');
});

act('a sentence of an AI that was brought back and changed is called after what it says now', async () => {
  await js('store.setView({ writesFirst: true })');
  await like('v1x0');
  await page.type('kiếm lửa');
  await page.key('Enter');
  await see(`copied.length === 1`, 'written and sent');
  await page.key('ArrowUp');
  assert.equal(await text(), 'kiếm lửa, tròn và bóng');
  await js(`document.querySelector('#prompt-text').setSelectionRange(0, 8)`);
  await page.type('rìu băng');
  await js('store.setView({ writesFirst: false })');
  await page.key('Enter');
  await copied(2);
  assert.deepEqual(await made(2), [['kiếm lửa, tròn và bóng', null, ['v1x0'], 'Kiếm lửa'], ['rìu băng, tròn và bóng', null, ['v1x0'], 'Rìu băng']]);
  assert.deepEqual(await js('disk.wishes.map(({ wish }) => wish)'), [{ kind: 'words', words: 'kiếm lửa', pictures: ['v1x0'], together: false, isNew: true }]);
}, 'keys=gemini');

act('an AI that writes for something new hears that it is new: from the choice in the box to the text it gets', async () => {
  await like('v1x0');
  await page.type('kiếm lửa\nD:\\Game\\Nhan vat');
  const ask = async (n: number) => { await press('Nhờ Gemini viết rõ hơn'); await see(`disk.wishes.length === ${n}`, 'the wish'); return js<string>('JSON.stringify(disk.wishes.at(-1).wish)'); };
  const told = async (sent: string) => jobFor(await js('store.get().open'), null, readWish(JSON.parse(sent)), [])!;
  const fresh = await told(await ask(1));
  assert.match(fresh.system, /wants a new and different item of the same set/);
  assert.match(fresh.text, /\nThe items of the set: [^]*\nThe words of the artist:\nkiếm lửa$/);
  await see(`document.querySelector('#prompt-text').value.endsWith('tròn và bóng')`, 'the new words');
  await press('Bản mới');
  await page.type(' hơn');
  const other = await told(await ask(2));
  assert.match(other.system, /wants new versions of them/);
  assert.doesNotMatch(other.text, /of the set/);
}, 'keys=gemini');

act('words that are only a path are nothing an AI could go by', async () => {
  await like('v1x0');
  await page.type('D:\\Game\\Nhan vat');
  const isOff = () => js<boolean>(`document.querySelector('.prompt-ask .btn').disabled`);
  assert.equal(await isOff(), true);
  await page.type(', kiếm');
  assert.equal(await isOff(), false);
}, 'keys=gemini');

act('M and R on words that wait turn the choice and leave the words', async () => {
  await like('v1x0');
  await page.type('kiếm lửa');
  await page.key('Escape');
  await page.key('r');
  assert.deepEqual([await text(), await goal()], ['kiếm lửa', 'Bản mới']);
  await page.key('Escape');
  await page.key('m');
  assert.deepEqual([await text(), await goal()], ['kiếm lửa', 'Món mới']);
  await choose('v2x0');
  assert.deepEqual([await text(), await goal(), await isOpen()], ['kiếm lửa', 'Món mới', true], 'only the example is another one');
  await page.key('Escape');
  await js('desk.canvas.focus()');
  await page.key('/');
  assert.equal(await goal(), 'Món mới', 'the slash leaves it as it is');
  await goTo('phong-ngu');
  await goTo('do-choi');
  await choose('v1x0');
  await begin();
  assert.deepEqual([await text(), await goal()], ['kiếm lửa', 'Món mới']);
});

act('the choice does not outlast the words: folded with an empty field a version is meant again', async () => {
  await like('v1x0');
  await page.key('Escape');
  await page.key('/');
  assert.equal(await goal(), 'Bản mới');
  await page.key('Escape');
  await choose('v1x0', 'v2x0');
  await page.key('r');
  await page.type('một cái tủ');
  await press('Gộp thành một');
  await choose('v1x0', 'v3x0');
  assert.equal(await goal(), 'Từng ảnh', 'one out of these, not out of others');
});

act('an example that is taken away elsewhere: it is still a new item, without it', async () => {
  await like('v1x0');
  await page.type('kiếm lửa');
  await js(`{ const { items } = disk.boards.get('do-choi'); items.delete('i1'); disk.emit({ type: 'changed', slug: 'do-choi' }); }`);
  await see(`!store.get().open.items.some(({ id }) => id === 'i1')`, 'the other window');
  assert.deepEqual([await isOpen(), await last()], [true, ['2 ảnh, khoảng 2 phút', 'Chép yêu cầu']]);
  await page.key('Enter');
  await copied(1);
  assert.deepEqual(await made(1), [['kiếm lửa', null, [], 'Kiếm lửa']]);
});

act('words for something new while a picture is to be changed: one line says so, and its button turns the choice', async () => {
  await choose('v1x0');
  await page.key('r');
  await page.type('tạo một nhân vật nam');
  assert.equal(await note(), 'Câu này giống như tả một món mới, không phải sửa ảnh đang chọn. Vẽ thành món mới');
  await press('Bản mới');
  assert.equal(await note(), '', 'they mean it');
  await js(`document.querySelector('#prompt-text').select()`);
  await page.key('Backspace');
  await page.type('tạo một nhân vật nữ');
  await press('Vẽ thành món mới');
  assert.deepEqual([await note(), await goal(), await isWriting(), await text()], ['', 'Món mới', true, 'tạo một nhân vật nữ']);
  await page.key('Enter');
  await copied(1);
  assert.deepEqual(await made(1), [['tạo một nhân vật nữ', null, ['v1x0'], 'Nhân vật nữ']]);
  await page.type('đổi nơ sang đỏ');
  assert.equal(await note(), 'Câu này giống như muốn sửa ảnh đang chọn. Vẽ bản mới');
  await press('Vẽ bản mới');
  assert.deepEqual([await note(), await goal()], ['', 'Bản mới']);
  await page.key('Enter');
  await copied(2);
  assert.deepEqual((await made(1))[0]!.slice(0, 2), ['đổi nơ sang đỏ', 'v1x0']);
});

act('the line holds nothing back: Enter sends what the buttons say', async () => {
  await choose('v1x0');
  await page.key('r');
  await page.type('tạo một nhân vật nam');
  await page.key('Enter');
  await copied(1);
  assert.deepEqual([(await made(1))[0]!.slice(0, 2), await note()], [['tạo một nhân vật nam', 'v1x0'], '']);
});

act('a path alone is not sent, the line says why, and its button leads to the style', async () => {
  const before = await requests();
  await begin();
  await page.type('D:\\Game\\Nhan vat');
  assert.match(await note(), /^AI không mở được thư mục hay file trên máy bạn\. .* Mở bộ phong cách$/);
  assert.equal((await last())[0], 'Gõ mô tả món cần vẽ rồi tạo ảnh.');
  await page.key('Enter');
  await page.sleep(100);
  assert.equal(await requests(), before);
  await press('Mở bộ phong cách');
  assert.equal(await js('store.get().view.right'), 'style');
});

act('in a window that only looks none of it does anything', async () => {
  const before = await requests();
  await like('v1x0');
  await page.key('Enter', COMMAND);
  await page.key('ArrowUp');
  assert.deepEqual([await isOpen(), await text(), await requests()], [true, '', before]);
}, 'reading');

act('two values of one mark and a letter in their field: Enter there stays with the card', async () => {
  await like('v1x0');
  await page.type('kiếm <màu>');
  await into(0);
  await page.type('đỏ');
  const before = await requests();
  await page.key('Enter', COMMAND);
  assert.equal(await requests(), before);
});
