/** What a board shows when it is opened: all of it, or what it showed when it was left. */
import assert from 'node:assert/strict';
import type { Id } from '../../../src/shared/types.ts';
import { act, js, open, page, see } from '../page.ts';
import { corner, look, places, rest, scale } from './motions.ts';

/** The point of the canvas in the middle of a window, and the zoom. */
const viewOf = (frame = 'window') => js<number[]>(`(({ desk, innerWidth, innerHeight }) =>
  [...desk.canvas.spotAt({ clientX: innerWidth / 2, clientY: innerHeight / 2 }), desk.canvas.scale()])(${frame})`);
/** The same but for what is lost when it is written down. */
const isView = (now: number[], then: number[], what: string) => assert.ok(now.every((one, n) => Math.abs(one - then[n]!) < 0.01), `${what}: ${now}, not ${then}`);
/** Whether every picture lies in what the bars, the cards and the box leave free. */
const IS_WHOLE = `(() => { const edge = (side) => parseFloat(desk.root.style.getPropertyValue('--inset-' + side));
  return document.querySelectorAll('.tile').length === 21 && [...document.querySelectorAll('.tile')].map((one) => one.getBoundingClientRect()).every((r) =>
    r.left >= edge('left') && r.right <= innerWidth - edge('right') && r.top >= edge('top') && r.bottom <= innerHeight - edge('bottom')); })()`;
/** Another address in the same browser, as a new window has it. Whatever is still to be noted is noted before. */
const anew = async ([width, height] = [1440, 900]) => {
  await page.sleep(450);
  await page.size(width, height);
  await page.go(`${await js('location.href')}&again`);
  await see('window.ready === true', 'the page is there', 20_000);
};
const reload = async () => {
  const loaded = new Promise((done) => { page.waiting.set('Page.loadEventFired', done); });
  await page.send('Page.reload');
  await loaded;
  await see('window.ready === true', 'the page is there', 20_000);
};
const goTo = async (slug: string) => { await js(`store.openBoard('${slug}')`); await see(`store.get().open?.slug === '${slug}'`, slug); await rest(); };
/** Moves pictures in another window of the project. */
const elsewhere = (ids: Id[], by: number) => js(`{ const api = disk.api(); const { layout } = await api.loadBoard('do-choi');
  for (const id of ${JSON.stringify(ids)}) layout.places[id] = layout.places[id].map((one) => one + ${by}); await api.saveLayout('do-choi', layout); disk.tell(); }`);

act('a board is found again as it was left, after another board and each time the page is opened', async () => {
  for (const zoom of [0.1, 1.3, 8]) {
    await open();
    await look(['v3x0'], 1);
    await js(`desk.canvas.zoomTo(${zoom})`);
    await rest();
    const left = await viewOf();
    assert.equal(left[2], zoom);
    await goTo('phong-ngu');
    await goTo('do-choi');
    isView(await viewOf(), left, `${zoom} after another board`);
    for (const time of ['first', 'second']) { await anew(); isView(await viewOf(), left, `${zoom} the ${time} time`); }
    await anew([800, 600]);
    isView(await viewOf(), left, `${zoom} in a smaller window`);
  }
});

act('a board that nobody has moved is shown whole, beside a card that opens and in a window of another size', async () => {
  await open();
  await see(IS_WHOLE, 'whole');
  await js(`store.setView({ left: 'items' })`);
  await see(IS_WHOLE, 'beside the list that opens right after');
  await rest();
  await page.sleep(700);
  await js(`store.setView({ right: 'export' })`);
  await see(IS_WHOLE, 'between two cards, also after a while');
  await goTo('phong-ngu');
  await goTo('do-choi');
  await see(IS_WHOLE, 'after another board');
  for (const size of [[900, 700], [1440, 900]] as [number, number][]) { await anew(size); await see(IS_WHOLE, `anew at ${size}`); }
});

act('a board that was moved and then shown whole again is found whole', async () => {
  await open();
  await look(['v3x0'], 1.3);
  await page.sleep(450);
  await page.key('f');
  await see(IS_WHOLE, 'whole again');
  await goTo('phong-ngu');
  await goTo('do-choi');
  await see(IS_WHOLE, 'after another board');
  await anew([1000, 800]);
  await see(IS_WHOLE, 'in a window of another size');
});

act('a card beside a board that was moved leaves it where it is', async () => {
  await open();
  await look(['v3x0'], 1.3);
  await anew();
  const left = await viewOf();
  await js(`store.setView({ left: 'items' })`);
  await page.sleep(400);
  isView(await viewOf(), left, 'beside the list');
});

act('where nothing would be seen any more the whole board is shown', async () => {
  await open();
  await look(['v3x0'], 1);
  await js('desk.canvas.zoomTo(8)');
  await rest();
  const [left, before] = [await viewOf(), await places('v3x0')];
  await goTo('phong-ngu');
  await elsewhere(['v5x0'], 2);
  await goTo('do-choi');
  isView(await viewOf(), left, 'the one that was seen is still there');
  await goTo('phong-ngu');
  await elsewhere(['v3x0'], 500);
  await goTo('do-choi');
  assert.deepEqual(await places('v3x0'), before.map((at) => at.map((one) => one + 500)));
  await see(IS_WHOLE.replace('=== 21', '> 0'), 'it is gone from there');
});

act('two windows of another size keep their own view, a new one begins with the last', async () => {
  await open('one');
  await look(['v3x0'], 1.3);
  const own = await viewOf();
  await page.sleep(450);
  await js(`{ const el = document.createElement('iframe'); el.style = 'position: fixed; top: 0; left: 0; width: 700px; height: 500px; z-index: 99'; el.src = location.href;
    document.body.append(el); await new Promise((done) => { el.onload = done; }); }`);
  await see('frames[0].ready === true', 'the other window', 20_000);
  isView(await viewOf('frames[0]'), own, 'it begins there too');
  await js(`frames[0].desk.canvas.look(['v9x0'], 1)`);
  await page.sleep(900);
  const last = await viewOf('frames[0]');
  assert.equal(last[2], 1);
  await reload();
  isView(await viewOf(), own, 'the first one has its own');
  await anew();
  isView(await viewOf(), last, 'a third one');
});

act('once a board was looked at, the box opens and folds without a change of what is shown', async () => {
  await open();
  await page.sleep(700);
  const [lies, zoom] = [await corner(), await scale()];
  for (const key of ['/', 'Escape']) {
    await page.key(key);
    await page.sleep(400);
    assert.deepEqual([await js('desk.prompt.isOpen()'), await corner(), await scale()], [key === '/', lies, zoom]);
  }
  await js(`await store.openBoard('phong-ngu'); await store.openBoard('do-choi'); desk.prompt.open('')`);
  await see(IS_WHOLE, 'right after it was opened there is room made for the box');
});

act('no errors in the page', async () => { assert.deepEqual(page.errors, []); });
