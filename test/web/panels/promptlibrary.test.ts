/** What of a library goes along with what stands in the box: it can be seen before anything is sent, said otherwise, and it is just what the request holds. */
import assert from 'node:assert/strict';
import { act, begin, file, js, many, menu, page, press, said, see, STYLE, tile, words } from './librarypage.ts';

const NAMES = ['Nu/ao_dai_do', 'kiem_go', 'mu_len: mũ, đỏ', 'ban', 'cô gái', 'anh ấy'];
const isThere = () => js<boolean>(`document.querySelector('.prompt-library').checkVisibility()`);
/** The names of the pictures on the button, the base first with a star. */
const shown = () => js<string[]>(`{ const names = new Map(store.get().project.libraries[0].pictures.map(({ file, name }) => [store.api.refUrl('${STYLE}', file), name]));
  [...document.querySelectorAll('.prompt-library img')].filter((one) => one.checkVisibility()).map((one) => (one.closest('.prompt-base') ? '*' : '') + names.get(one.getAttribute('src'))); }`);
const type = async (text: string) => { await page.click('.prompt-line'); await page.type(text); };
/** Opens the menu and clicks the line with these words, whatever stands behind them. */
const pick = async (line: string) => {
  await page.click('.prompt-library');
  await page.click(...await js<[number, number]>(`(() => { const r = [...document.querySelectorAll('.menu:not([hidden]) button')].find((one) => one.querySelector('.cut').textContent === ${JSON.stringify(line)}).getBoundingClientRect(); return [r.x + 30, r.y + r.height / 2]; })()`));
};
const last = () => js<{ samples?: string[]; base?: string }>(`(({ samples, base }) => ({ samples, base }))(store.get().open.requests.at(-1).shots[0])`);

act('the pictures that fit the typed words stand there with the reason, and just those go along', async () => {
  await begin('', { names: NAMES, refs: 2 });
  await type('áo dài');
  assert.deepEqual(await shown(), ['Nu/ao_dai_do', 'cô gái'], 'two places are left, and what fits nothing is a typical one');
  await page.type(' và mũ đỏ');
  assert.deepEqual(await shown(), ['Nu/ao_dai_do', 'mu_len']);
  assert.equal(await js(`document.querySelector('.prompt-library').title`), 'Từ kho: “Nu/ao_dai_do” (có: áo dài, đỏ), “mu_len” (có: mũ, đỏ). Bấm để đổi');
  await page.click('.prompt-library');
  assert.deepEqual(await menu(), ['Chọn khuôn chung…', 'Đổi “Nu/ao_dai_do” (có: áo dài, đỏ)', 'Đổi “mu_len” (có: mũ, đỏ)', 'Chọn ảnh kèm từ kho…', 'Không kèm ảnh từ kho']);
  await page.key('Escape');
  await press('Chép yêu cầu', '.prompt');
  await see(`store.get().open.requests.at(-1).shots[0].samples`, 'the request');
  assert.deepEqual((await last()).samples!.slice(-2), [file(0), file(2)]);
});

act('one is changed for the next, one is pinned, all of them are left out, and the board chooses by itself again', async () => {
  await begin('', { names: NAMES, refs: 2 });
  await type('áo dài đỏ');
  assert.deepEqual(await shown(), ['Nu/ao_dai_do', 'mu_len']);
  await pick('Đổi “Nu/ao_dai_do”');
  assert.equal((await shown()).includes('Nu/ao_dai_do'), false);
  await pick('Chọn ảnh kèm từ kho…');
  await see(`document.querySelector('dialog.library.choosing')?.open`, 'the window to choose one');
  assert.deepEqual(await words('.library .title'), ['Chọn ảnh kèm từ kho']);
  await page.click(tile(1));
  assert.equal((await shown())[0], 'kiem_go');
  await page.click('.prompt-library');
  assert.ok((await menu()).includes('Đổi “kiem_go” (bạn đã chọn)'));
  await press('Không kèm ảnh từ kho', '.menu');
  assert.deepEqual([await shown(), await words('.prompt-library')], [[], ['Kho: tắt']]);
  await press('Chép yêu cầu', '.prompt');
  await see(`store.get().open.requests.length === 2`, 'the request');
  assert.deepEqual(await last(), {}, 'it says nothing about a library at all');
  await type('áo dài đỏ');
  await page.click('.prompt-library');
  assert.ok((await menu()).includes('✓ Không kèm ảnh từ kho'), 'the next item goes the same way as the first');
  await press('Để board tự chọn lại', '.menu');
  await pick('Không kèm ảnh từ kho');
  assert.deepEqual(await shown(), ['Nu/ao_dai_do', 'mu_len']);
});

act('a base stands first for something new, is switched here, and is not there for a new version', async () => {
  await begin('', { names: NAMES, refs: 1, bases: [4, 5], base: 4 });
  await type('áo dài');
  assert.equal((await shown())[0], '*cô gái');
  await page.click('.prompt-library');
  assert.deepEqual((await menu()).slice(0, 4), ['Khuôn chung: anh ấy', '✓ Khuôn chung: cô gái', 'Không dùng khuôn chung', 'Chọn khuôn chung khác…']);
  await press('Khuôn chung: anh ấy', '.menu');
  assert.equal((await shown())[0], '*anh ấy');
  await pick('Không dùng khuôn chung');
  assert.equal((await shown()).some((name) => name.startsWith('*')), false);
  await pick('Khuôn chung: cô gái');
  await press('Chép yêu cầu', '.prompt');
  await see(`store.get().open.requests.at(-1).shots[0].base`, 'the request');
  assert.deepEqual([(await last()).base, await js('store.get().open.requests.at(-1).format')], [file(4), 4]);
  await js(`store.setView({ chosen: ['v1x0'] })`);
  await type('đổi sang màu đỏ');
  assert.equal((await shown()).some((name) => name.startsWith('*')), false);
  await page.click('.prompt-library');
  assert.equal((await menu()).some((line) => line.includes('huôn chung')), false);
});

act('one new item after the other, like a picture of the board: base, library and what was said about it stay for the next', async () => {
  await begin('', { names: NAMES, refs: 1, bases: [4], base: 4 });
  await js(`store.setView({ chosen: ['v1x0'] }); desk.canvas.focus()`);
  await page.key('m');
  await page.type('áo dài đỏ');
  assert.deepEqual(await shown(), ['*cô gái', 'Nu/ao_dai_do']);
  await pick('Đổi “Nu/ao_dai_do”');
  assert.deepEqual(await shown(), ['*cô gái', 'mu_len']);
  await js(`document.querySelector('#prompt-text').focus()`);
  await page.key('Enter');
  await see(`copied.length === 1 && document.querySelector('#prompt-text').value === ''`, 'the first');
  await page.type('mũ và áo dài');
  assert.deepEqual(await shown(), ['*cô gái', 'mu_len']);
  await page.key('Enter');
  await see(`copied.length === 2`, 'the second');
  assert.deepEqual(await js(`store.get().open.requests.slice(-2).map(({ shots: [{ from, named, base, samples }] }) => [from, named, base, samples.slice(-1)])`),
    [1, 2].map(() => [null, ['v1x0'], file(4), [file(2)]]));
});

act('where there is no room for a chosen one the person hears why, and without anything to say the button is not there', async () => {
  await begin('', { names: NAMES, refs: 3, bases: [4], base: 4 });
  await type('áo dài');
  assert.deepEqual(await shown(), ['*cô gái'], 'the base and three examples are four');
  await pick('Chọn ảnh kèm từ kho…');
  await page.click(tile(1));
  assert.match(await said(), /^Lần này đã đủ 4 ảnh đi kèm nên ảnh vừa chọn chưa có chỗ/);
  await begin('', { names: NAMES, refs: 3 });
  await js(`store.setView({ chosen: ['v1x0'] })`);
  await type('đỏ');
  assert.equal(await isThere(), false, 'three examples and the picture itself are four');
  await begin('', { names: ['a'], refs: 3, lost: [0] });
  await type('a');
  assert.equal(await isThere(), false);
});

act('one that is chosen before anything is typed waits for the words', async () => {
  await begin('', { names: NAMES, refs: 1, bases: [4], base: 4 });
  await page.click('.prompt-line');
  await pick('Chọn ảnh kèm từ kho…');
  await page.click(tile(3));
  assert.equal(await js('store.get().notices.length'), 0, 'nobody can say yet that there is no room');
  await page.type('áo');
  assert.deepEqual((await shown()).slice(0, 2), ['*cô gái', 'ban']);
});

act('a batch shows the first few and how many more, and in a small window their number stands there', async () => {
  await begin('', { names: many(30), refs: 1 });
  await js(`desk.prompt.many(['i12', 'i13', 'i14', 'i15', 'i16', 'i17'])`);
  await js(`store.setBoard({ mode: 'single' })`);
  await see(`document.querySelectorAll('.prompt-samples img').length >= 3`, 'the pictures');
  await begin('', { names: NAMES, refs: 1, bases: [4], base: 4 }, [560, 420]);
  await type('áo dài đỏ');
  assert.deepEqual([await shown(), await words('.prompt-library')], [[], ['3 ảnh']]);
  const { go, top } = await js<{ go: number; top: number }>(`({ go: innerHeight - document.querySelector('.prompt-go').getBoundingClientRect().bottom, top: document.querySelector('.prompt').getBoundingClientRect().top })`);
  assert.ok(go > 0 && top > 0, 'the button that sends is in sight');
});

act('what the person has said holds for this board and this style only', async () => {
  await begin('', { names: NAMES, refs: 2 });
  await type('áo dài đỏ');
  await pick('Không kèm ảnh từ kho');
  await js(`store.setBoard({ styleId: 'phang-abcd' })`);
  assert.equal(await isThere(), false);
  await js(`store.setBoard({ styleId: '${STYLE}' })`);
  assert.deepEqual(await words('.prompt-library'), ['Kho: tắt']);
});
