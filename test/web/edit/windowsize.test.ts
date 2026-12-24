/** The window in every size it can have: nothing is cut off, nothing lies over the picture without need, and what has no room scrolls. */
import assert from 'node:assert/strict';
import { act, click, COMMAND, drawn, isAsking, js, key, page, press, see, start, stroke, take, words, wrong } from './windowpage.ts';

interface Box { left: number; top: number; right: number; bottom: number; width: number; height: number }
const box = (at: string) => js<Box>(`document.querySelector('${at}').getBoundingClientRect().toJSON()`);
const chooseAll = async () => { await page.key('a', COMMAND); await drawn(); };
const size = async (width: number, height: number) => { await page.size(width, height); await drawn(); await drawn(); };
const SIZES = [[1920, 1200], [1440, 900], [1180, 760], [1000, 640], [760, 600], [560, 800], [560, 420], [480, 800], [480, 420]] as const;
const ROW = '.edit-buttons';
/** So much of it lies beyond the right edge. */
const beyond = (at: string) => js<number>(`(() => { const e = document.querySelector('${at}'); return e.scrollWidth - e.clientWidth - e.scrollLeft; })()`);

act('from 480 x 420 to 1920 x 1200 the head, the foot and all tools are there whole, and the table has room', async () => {
  await start();
  await stroke();
  for (const [width, height] of SIZES) {
    await size(width, height);
    const cut = await js<string[]>(`[...document.querySelectorAll('.edit-head button, .edit-rail button, .edit-foot > *')].filter((one) => {
      const [r, all] = [one, one.closest('.edit-head, .edit-rail, .edit-foot')].map((el) => el.getBoundingClientRect());
      const isOut = r.left < all.left || r.right > all.right || r.top < all.top || r.bottom > all.bottom;
      return one.checkVisibility() && r.width && (isOut || one.scrollWidth > one.clientWidth + 1);
    }).map((one) => one.className + ' ' + one.textContent)`);
    const { width: across, height: down } = await box('.edit-table');
    assert.deepEqual([cut, across >= 400 && down >= 200], [[], true], `${width} × ${height}: ${across} × ${down}`);
  }
});

act('the buttons for the area leave the picture free. Where two lines of them would not, they are one that scrolls', async () => {
  await start();
  await chooseAll();
  for (const [width, height] of SIZES) {
    await size(width, height);
    const [row, picture, table] = [await box(ROW), await box('.edit-sheet'), await box('.edit-table')];
    const what = `${width} × ${height}: the row from ${row.top} to ${row.bottom}, the picture down to ${picture.bottom}`;
    const isOneLine = table.width <= 440 || table.height <= 420;
    assert.ok(row.left >= table.left && row.right <= table.right && row.bottom <= table.bottom, what);
    assert.ok(row.top >= picture.bottom || (table.height < 300 && picture.bottom - row.top < 45), what);
    if (isOneLine) assert.ok(row.height <= 42, what); else assert.equal(await beyond(ROW), 0, what);
  }
});

act('in a narrow window a wheel over these buttons moves them and not the picture, and the last one can be pressed', async () => {
  await start(undefined, undefined, [480, 420]);
  await chooseAll();
  const [{ left, right, top, height }, before] = [await box(ROW), await box('.edit-sheet')];
  const fades = () => js<string[]>(`[...document.querySelector('${ROW}').classList].filter((one) => ['before', 'after'].includes(one))`);
  assert.deepEqual([await beyond(ROW) > 100, await fades()], [true, ['after']]);
  for (const [dx, dy] of [[0, 60], [50, 0]] as const) await page.wheel((left + right) / 2, top + height / 2, dx, dy);
  await see(`document.querySelector('${ROW}').scrollLeft === 110`, 'both kinds of wheel move it');
  await drawn();
  assert.deepEqual([(await box('.edit-sheet')).left, (await box('.edit-sheet')).top, await fades()], [before.left, before.top, ['after', 'before']]);
  await page.wheel((left + right) / 2, top + height / 2, 0, -20, { mods: 'ctrl' });
  await drawn();
  assert.ok((await box('.edit-sheet')).width > before.width, 'a pinch there zooms the picture, not the page');
  await press('Bỏ chọn', ROW);
  await drawn();
  assert.equal(await js(`document.querySelector('${ROW}').hidden`), true);
});

act('the settings of all tools begin at the same place. What has no room fades out, and comes with a wheel or with Tab', async () => {
  await start(undefined, undefined, [560, 800]);
  const begins = new Set<number>();
  for (const name of ['v', 'l', 'w', 'b', 's', 'e', 'y', 't', 'i']) {
    await take(name);
    begins.add(await js<number>(`document.querySelector('.edit-own:not([hidden])').children[1].getBoundingClientRect().left`));
  }
  assert.equal(begins.size, 1, `${[...begins]}`);
  await take('b');
  const isFading = (side: string) => js<boolean>(`document.querySelector('.edit-bar').classList.contains('${side}')`);
  assert.deepEqual([await isFading('before'), await isFading('after')], [false, true]);
  await page.wheel(300, 78, 0, 90);
  await drawn();
  assert.deepEqual([await isFading('before'), await js(`document.querySelector('.edit-bar').scrollLeft`)], [true, 90]);
  await js(`[...document.querySelectorAll('.edit-own:not([hidden]) input')].at(-2).focus()`);
  await page.key('Tab');
  await drawn();
  assert.deepEqual([await isFading('after'), await beyond('.edit-bar') <= 1], [false, true], 'the last one is in sight');
});

act('the grounds to choose from stand in one line, below the picture as in the game and in the foot', async () => {
  await start();
  for (const [width, height] of [[1440, 900], [760, 600], [560, 800]] as const) {
    await size(width, height);
    for (const at of ['.edit-side [aria-label="Nền xem thử"]', '.edit-foot [role="group"]']) {
      const lines = await js<number>(`new Set([...document.querySelectorAll('${at} button')].map((one) => Math.round(one.getBoundingClientRect().top))).size`);
      assert.equal(lines, 1, `${at} at ${width} × ${height}`);
    }
  }
});

act('also in the smallest window the question and what went wrong can be read whole', async () => {
  await start(undefined, undefined, [480, 420]);
  await stroke();
  await js(`disk.before = (call) => { if (call.startsWith('putPicture')) throw new Error('Ổ đĩa đã đầy, hãy xoá bớt file rồi thử lại.'); }`);
  await press('Lưu thành bản mới', '.edit-foot');
  await see(`!document.querySelector('.edit-line.wrong').hidden`, 'it says so');
  const [line, table] = [await box('.edit-line.wrong'), await box('.edit-table')];
  assert.ok(line.left >= table.left && line.right <= table.right && line.bottom < table.bottom, `${line.left} to ${line.right}`);
  await click('.edit-line.wrong [aria-label="Đóng dòng này"]');
  assert.equal(await wrong(), null);
  await page.key('Escape');
  const ask = await box('.edit-ask');
  assert.deepEqual([await isAsking(), ask.left >= 0 && ask.right <= 480 && ask.top >= 0 && ask.bottom <= 420, (await words('.edit-ask button')).length], [true, true, 3]);
  await key('down', 'Escape');
});
