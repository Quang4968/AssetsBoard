/** Where one part of the page goes by what another one knows: the menu of a picture and the base, the library and the AI that writes, the base and what was asked for, an outlined part and something new. */
import assert from 'node:assert/strict';
import { click, tile } from '../page.ts';
import { act, begin, file, js, many, page, see, words } from './librarypage.ts';

const go = () => js<string>(`document.querySelector('.prompt-go').textContent`);
const NO_STYLE = 'chưa biết game trông thế nào';

act('the line of the menu makes the picture the base of this board, and no example', async () => {
  await begin('', { names: ['a'], refs: 1 });
  await click(tile('v1x0'), { button: 'right' });
  const line = `[...document.querySelectorAll('.menu:not([hidden]) button')].find((one) => one.textContent.includes('Dùng làm khuôn chung'))`;
  await see(`Boolean(${line})`, 'the line');
  await js(`${line}.click()`);
  await see(`store.get().project.libraries[0].base[store.get().open.board.id]`, 'the base');
  assert.deepEqual(await js(`(({ libraries: [{ pictures, base }], styles: [{ refs }] }) => [pictures.length, pictures.find(({ file }) => file === Object.values(base)[0]).isBase, refs.length])(store.get().project)`), [2, true, 1]);
});

act('a style that has nothing but a library is no empty style for whoever writes', async () => {
  for (const names of [many(6), []]) {
    await begin('keys=gemini', { names, refs: 0 });
    await js(`store.editStyle('mem-abcd', { rules: '' }); desk.prompt.open('gấu trúc')`);
    assert.equal((await words('.prompt-writer')).join().includes(NO_STYLE), !names.length, `${names.length} pictures`);
  }
});

act('with another base the same words are something else, also while the first request is still being written', async () => {
  await begin('', { names: ['cô gái', 'anh ấy'], refs: 1, bases: [0, 1], base: 0 });
  await js(`disk.before = (call) => (call.startsWith('saveRequest') ? new Promise((done) => { window.release = done; }) : undefined)`);
  await page.click('.prompt-line');
  await page.type('áo đỏ');
  await page.key('Enter');
  await see('window.release', 'the request on its way');
  assert.equal(await go(), 'Đang soạn');
  await js(`store.useBase('${file(1)}')`);
  await see(`document.querySelector('.prompt-go').textContent !== 'Đang soạn'`, 'that this was not asked for yet');
  await js(`store.useBase('${file(0)}')`);
  await see(`document.querySelector('.prompt-go').textContent === 'Đang soạn'`, 'the first one again');
  await js('disk.before = () => undefined; release()');
});

act('the outline waits while something new is meant, and is back when it is not', async () => {
  await begin('', { names: ['a'], refs: 1 });
  const isShown = () => js<boolean>(`document.querySelector('.prompt-area').checkVisibility()`);
  await js(`{ const { pictures } = disk.boards.get('do-choi'); pictures.set('images/v0x1-trong.png', pictures.get('images/v0x1.png')); desk.prompt.openFor({ picture: 'v1x0', file: 'v0x1.png' }); }`);
  assert.equal(await isShown(), true);
  await js(`desk.act.newLike(['v1x0'])`);
  assert.equal(await isShown(), false);
  await js(`desk.prompt.open(undefined, { isNew: false })`);
  assert.equal(await isShown(), true);
});

act('a picture that was chosen for one item is seen on the button before the next one is typed, and the title says how long it goes along', async () => {
  await begin('', { names: ['ao_dai', 'khien'], refs: 1 });
  await page.click('.prompt-line');
  await page.type('áo');
  await page.click('.prompt-library');
  await js(`[...document.querySelectorAll('.menu:not([hidden]) button')].find((one) => one.innerText.trim() === 'Chọn ảnh kèm từ kho…').click()`);
  await js(`document.querySelector('.library-tile[data-file="${file(1)}"]').click()`);
  await js(`{ const field = document.querySelector('#prompt-text'); field.focus(); field.select(); }`);
  await page.key('Backspace');
  assert.equal(await js(`[...document.querySelectorAll('.prompt-samples img')].filter((one) => one.checkVisibility()).length`), 1);
  assert.equal(await js(`document.querySelector('.prompt-library').title`), 'Từ kho: “khien” (bạn đã chọn). Ảnh bạn đã chọn đi kèm cả các món sau, tới khi bấm “Để board tự chọn lại”. Bấm để đổi');
});
