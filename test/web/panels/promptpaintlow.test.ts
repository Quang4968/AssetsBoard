/** The open box in low and narrow windows where ChatGPT draws: one more button stands in the last row, and with an AI that writes one more row. Whatever stands there, the button that sends is whole. */
import assert from 'node:assert/strict';
import { js, open, page } from '../page.ts';
import { act } from './promptpage.ts';

const wrong = () => js<string[]>(`await (async () => {
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const [top, box, go] = ['.top', '.prompt', '.prompt-go'].map((at) => document.querySelector(at));
  const [bars, all, button] = [top, box, go].map((one) => one.getBoundingClientRect());
  const picks = [...document.querySelectorAll('.prompt-foot .dd')].filter((one) => one.checkVisibility()).map((one) => one.getBoundingClientRect());
  return [box.scrollHeight > box.clientHeight && 'the box scrolls by ' + (box.scrollHeight - box.clientHeight), all.top < bars.bottom && 'it lies on the bars', button.bottom > Math.min(all.bottom, innerHeight) && 'the button is cut off',
    picks.some((one) => one.top > button.bottom || one.bottom < button.top) && 'the last row has two lines', picks.some((one) => one.right > button.left + 1 || one.width < 50) && 'a choice is squeezed'].filter(Boolean); })()`);
/** Height of the note that can be seen, 0 when it is out of sight. */
const note = () => js<number>(`(() => { const [frame, one] = ['.prompt-note', '.prompt-note > div'].map((at) => document.querySelector(at)); const [f, r] = [frame, one].map((each) => each.getBoundingClientRect());
  return one.checkVisibility() && r.left < f.right ? Math.round(Math.min(f.bottom, r.bottom) - r.top) : 0; })()`);

for (const [width, height] of [[560, 420], [560, 600], [700, 420]] as const) for (const query of ['', '&keys=', '&keys=gemini,claude']) {
  act(`${width}x${height}${query}: a batch without a style, with a mark that is no name, and with values`, async () => {
    await open(`board=empty&painter=ready${query}`, [width, height]);
    await js(`store.addItems([1, 2, 3].map((n) => ({ code: String(n), name: 'Món ' + n, note: 'rêu', wanted: 1, size: null, start: 1 }))); desk.prompt.many()`);
    assert.deepEqual(await wrong(), [], 'the sentence as it is');
    const type = async (words: string) => { await js(`document.querySelector('#prompt-text').select()`); await page.type(words); };
    await type('<male>, <mô tả>, tóc ngắn');
    assert.deepEqual(await wrong(), [], 'a mark that is no name');
    assert.ok(await note() >= 17, `the line that explains it: ${await note()} px`);
    await type('<tên>, <mô tả>, <màu>');
    assert.deepEqual(await wrong(), [], 'values');
    assert.ok(await js<boolean>(`['.marks', '.values', '.many'].every((at) => document.querySelector(at).clientHeight >= 40)`), 'something of each is there');
  });
}

act('560x420: of several errors one is seen, on two lines, and the text that is typed lies free', async () => {
  await js(`store.setView({ chosen: ['v1x0'] }); desk.prompt.open('đổi nơ sang màu đỏ')`);
  await js(`store.notify('error', 'Cũ hơn.'); store.notify('error', 'ChatGPT từ chối vẽ món này, thường vì mô tả nhắc tới nhân vật, nhãn hiệu có bản quyền hoặc nội dung họ không cho phép. Đổi mô tả món đó rồi vẽ lại. Xem lại từng món trong danh sách bên trái.')`);
  const seen = () => js<string[]>(`[...document.querySelectorAll('.notice')].filter((one) => one.checkVisibility()).map((one) => one.innerText.slice(0, 7))`);
  assert.deepEqual(await seen(), ['ChatGPT']);
  assert.ok(await js<boolean>(`(() => { const r = document.querySelector('#prompt-text').getBoundingClientRect(); return [.05, .5, .95].every((n) => document.elementFromPoint(r.x + r.width * n, r.y + 4)?.closest('.marks')); })()`), 'the field');
  assert.match(await js<string>(`document.querySelector('.notice:last-child .notice-text').title`), /bên trái\.$/);
  await js(`store.dismiss(store.get().notices.at(-1).id)`);
  await page.until(`document.querySelectorAll('.notice').length === 1`);
  assert.deepEqual(await seen(), ['Cũ hơn.']);
}, '', [560, 420]);
