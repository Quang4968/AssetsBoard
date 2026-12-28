/** The open box with all that can stand in it at once: a base, pictures from the library, the row of the AI, a note, pictures of the board, a table. In a low window and in an ordinary one. */
import assert from 'node:assert/strict';
import { act, begin, js, many, page } from './librarypage.ts';

/** Parts of the box that lie on each other or stick out of it, a last row that is cut off, and buttons that something else covers. */
const wrong = () => js<string[]>(`await (async () => {
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const box = document.querySelector('.prompt');
  const all = box.getBoundingClientRect();
  const found = [];
  if (all.top < document.querySelector('.top').getBoundingClientRect().bottom) found.push('the box lies on the bars');
  if (box.scrollHeight > box.clientHeight) found.push('the box scrolls');
  const called = (one) => one.className + ' “' + (one.textContent || one.title).trim().slice(0, 30) + '”';
  const rows = [...document.querySelector('.prompt-full').children].filter((one) => one.checkVisibility() && one.offsetHeight > 0);
  rows.forEach((one, n) => { if (n && one.getBoundingClientRect().top < rows[n - 1].getBoundingClientRect().bottom - .5) found.push(called(one) + ' lies on the row above'); });
  const parts = [...box.querySelectorAll('.prompt-top button, .prompt-top .few, .prompt-lot > .cut, .prompt-note button, .prompt-writer button, .prompt-foot button')].filter((one) => one.checkVisibility());
  for (const one of parts) {
    const r = one.getBoundingClientRect();
    if (r.left < all.left || r.right > all.right || r.bottom > Math.min(all.bottom, innerHeight)) found.push(called(one) + ' sticks out');
    for (const other of parts) {
      const o = other.getBoundingClientRect();
      if (one !== other && !one.contains(other) && !other.contains(one) && r.left < o.right - .5 && o.left < r.right - .5 && r.top < o.bottom - .5 && o.top < r.bottom - .5) found.push(called(one) + ' lies on ' + called(other));
    }
  }
  const go = document.querySelector('.prompt-go');
  go.style.pointerEvents = 'auto';
  const r = go.getBoundingClientRect();
  if (![.1, .5, .9].every((across) => go.contains(document.elementFromPoint(r.x + r.width * across, r.y + r.height / 2)))) found.push('something lies over the button that sends');
  go.style.pointerEvents = '';
  return [...new Set(found)];
})()`);
const seen = () => js<string[]>(`['.prompt-library', '.prompt-from', '.prompt-lot', '.prompt-note > div', '.prompt-writer', '.many', '.prompt-go'].filter((at) => document.querySelector(at).checkVisibility())`);
const shows = () => js<string>(`document.querySelector('.prompt-library').innerText.trim()`);
const LINES = Array.from({ length: 6 }, (_, n) => `dòng ${n + 1}`).join('\n');

for (const [width, height] of [[560, 420], [560, 600], [1280, 800]] as const) for (const theme of ['light', 'dark']) {
  act(`${width}x${height} ${theme}: nothing lies on anything else, and the button that sends is always free`, async () => {
    await begin(`items=40&keys=gemini&theme=${theme}`, { names: ['Nu/ao_dai_do', 'kiem_go', 'mu_len: mũ, đỏ', ...many(9)], refs: 1, bases: [3], base: 3 }, [width, height]);
    const look = async (name: string) => { if (process.env.SHOTS) await page.shot(`${process.env.SHOTS}/${width}x${height}-${theme}-${name}.png`); };
    const small = width < 700;
    await js(`desk.prompt.open('áo dài đỏ, đội mũ')`);
    assert.deepEqual([await wrong(), await seen()], [[], ['.prompt-library', '.prompt-writer', '.prompt-go']], 'something new');
    assert.equal(await shows(), small ? '3 ảnh' : '', 'in a small window their number stands there in place of the pictures');
    await look('new');
    await js(`desk.prompt.open(${JSON.stringify(`áo dài đỏ\nD:\\Game\\Nhan vat\n${LINES}`)})`);
    assert.deepEqual([await wrong(), await seen()], [[], ['.prompt-library', '.prompt-note > div', '.prompt-writer', '.prompt-go']], 'with a path, and many lines');
    await look('path');
    await js(`store.setView({ chosen: ['v1x0'] }); desk.prompt.open('tạo một nhân vật nam, áo dài đỏ')`);
    assert.deepEqual([await wrong(), await seen()], [[], ['.prompt-library', '.prompt-from', '.prompt-note > div', '.prompt-writer', '.prompt-go']], 'about a picture');
    await look('again');
    await js(`store.setView({ chosen: ['v1x0', 'v2x0'] }); desk.prompt.open('áo dài đỏ', { isNew: true })`);
    assert.deepEqual([await wrong(), (await seen()).slice(0, 2)], [[], ['.prompt-library', '.prompt-from']], 'like two pictures');
    await look('like');
    await js(`store.setView({ chosen: Array.from({ length: 8 }, (_, n) => 'v' + n + 'x0') }); desk.prompt.open('đỏ hơn', { isNew: false })`);
    assert.deepEqual(await wrong(), [], 'eight pictures');
    await look('eight');
    await js(`desk.prompt.many(store.get().open.items.map(({ id }) => id))`);
    assert.deepEqual([await wrong(), await seen()], [[], ['.prompt-library', '.prompt-lot', '.prompt-writer', '.many', '.prompt-go']], 'a batch');
    assert.deepEqual(await js(`(({ innerText, scrollWidth, clientWidth }) => [innerText, scrollWidth <= clientWidth])(document.querySelector('.prompt-lot > .cut'))`),
      [small ? 'Cả loạt: 40 món' : 'Cả loạt: một câu chung cho 40 món', true], 'how many items it is can be read');
    await look('batch');
    await js(`document.querySelector('#prompt-text').select()`);
    await page.type('<male>, <mô tả>');
    assert.deepEqual([await wrong(), (await seen()).includes('.prompt-note > div')], [[], true], 'a batch without the name');
    await look('male');
  });
}
