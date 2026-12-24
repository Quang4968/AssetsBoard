/** A file that cannot be opened, and the words and buttons in frames at every zoom. */
import assert from 'node:assert/strict';
import { act, js, open, page, rectOf, see, tile } from '../page.ts';
import { look, rest } from './motions.ts';

/** A picture of the test's own, whose file is there when `there` says so. Every pause is over at once and noted in `pauses`. */
const own = () => js(`{ const { makePicture } = await import('/web/canvas/picture.js');
  const g = new OffscreenCanvas(9, 9); g.getContext('2d').fillRect(0, 0, 9, 9);
  const good = URL.createObjectURL(await g.convertToBlob());
  Object.assign(window, { pauses: [], heard: [], there: false });
  const real = window.setTimeout;
  window.setTimeout = (run, ms) => { if (ms < 4000) return real(run, ms); pauses.push(ms); return pauses.length % 7 ? real(run) : 0; };
  window.mine = makePicture(() => (there ? good : 'data:image/png,nothing'), (lack) => { if (heard.at(-1) !== lack) heard.push(lack); });
  document.body.append(mine.el); }`);

act('a file that cannot be opened is tried again after 4 seconds, then half as often each time, at least once a minute', async () => {
  await open();
  await own();
  await js(`mine.load('thumbs')`);
  await see('pauses.length === 7', 'it goes on');
  assert.deepEqual(await js('[pauses, heard]'), [[4000, 8000, 16_000, 32_000, 60_000, 60_000, 60_000], ['both']]);
  await js(`there = true; mine.rest(); mine.load('thumbs')`);
  await see('mine.el.naturalWidth === 9', 'the file has come');
  assert.deepEqual(await js('heard'), ['both', null]);
  await js(`there = false; pauses.length = 0; mine.load('images')`);
  await see('pauses.length === 7', 'the whole one is not there');
  assert.deepEqual(await js('[pauses[0], pauses[1], heard.at(-1), mine.el.naturalWidth]'), [4000, 8000, 'whole', 9], 'from the beginning, the small one stays');
});

act('nothing is tried again for a picture nobody can see', async () => {
  await open();
  await own();
  await js(`window.setTimeout = ((real) => (run, ms) => (ms < 4000 ? real(run, ms) : real(run, 60)))(window.setTimeout); window.asked = 0;
    mine.el.addEventListener('error', () => { asked++; }); mine.load('thumbs')`);
  await see('asked > 3', 'it is tried');
  await js('mine.rest()');
  await page.sleep(60);
  const before = await js('asked');
  await page.sleep(250);
  assert.equal(await js('asked'), before);
});

act('words in frames that wait are as large as others on the screen, buttons and lines come where there is room', async () => {
  await open();
  const [waits, failed] = await js<string[]>(`['waiting', 'failed'].map((one) => document.querySelector('.tile.' + one).dataset.id)`);
  // One on the other, so that all of them are in sight at 800% too.
  await js(`store.place({ ${[waits, failed, 'v3x0'].map((id, n) => `'${id}': [${n * 4}, 3000]`)} }); store.setView({ chosen: ['v3x0'] })`);
  await look([waits!, failed!, 'v3x0'], 1);
  /** Px of the screen: the frame and the letters in it, and whether its button and the line below a chosen picture are there. */
  const at = async (zoom: number) => {
    await js(`desk.canvas.zoomTo(${zoom})`);
    await rest();
    // The size of the words is made exact once nothing moves.
    await page.sleep(150);
    return js<{ frame: number; words: number[]; button: boolean; line: boolean }>(`(() => { const near = (at) => document.querySelector(at)?.checkVisibility() === true;
      return { frame: ${rectOf(tile(waits!))}.width, button: near('.tile.failed .btn'), line: near('#tile-v3x0 .tile-foot'),
        words: ['${waits}', '${failed}'].map((id) => document.querySelector('#tile-' + CSS.escape(id) + ' .tile-words')).filter((one) => one.checkVisibility()).map((one) => parseFloat(getComputedStyle(one).fontSize) * ${zoom}) }; })()`);
  };
  for (const zoom of [0.1, 0.3, 0.4, 0.56, 0.6, 0.79, 0.81, 1, 3, 8]) {
    const { frame, words, button, line } = await at(zoom);
    const says = `${zoom}: a frame of ${frame} px, letters of ${words}`;
    assert.deepEqual([words.length, button, line], [frame < 56 ? 0 : 2, frame >= 96, frame > 134], says);
    assert.ok(words.every((px) => px <= 12.01 && px >= (frame < 96 ? 8 : 11.9)), says);
  }
});

act('no errors in the page', async () => { assert.deepEqual(page.errors, []); });
