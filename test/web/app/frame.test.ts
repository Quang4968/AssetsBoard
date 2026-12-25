/** The page in a real frame. The keyboard goes from the board into the chat box of the host and back again. */
import assert from 'node:assert/strict';
import { act, js, open, page, see } from '../page.ts';

/** The screens page plays the host, with a chat box above and a frame below that holds the page itself. */
async function start(): Promise<void> {
  await open();
  await js(`{ const chat = document.createElement('textarea'); chat.id = 'chat'; const frame = document.createElement('iframe'); frame.src = location.href;
    Object.assign(chat.style, { position: 'fixed', inset: '0 0 auto 0', height: '80px', width: '100%' });
    Object.assign(frame.style, { position: 'fixed', top: '80px', left: '0', width: '100%', height: '820px', border: '0' }); document.body.replaceChildren(chat, frame); }`);
  await see(`document.querySelector('iframe').contentWindow.ready === true`, 'the page in the frame', 20_000);
  await inside(`import('/web/host/host.js').then(({ connectHost }) => { connectHost(); return true; })`);
  // The pictures come to their places first: a click on the way there would hit another one.
  await js(`await new Promise((done) => { let [last, still] = ['', 0];
    const look = () => { const r = document.querySelector('iframe').contentDocument.querySelector('.tile[data-id="v3x0"]')?.getBoundingClientRect(); const now = r ? [r.x, r.y].join() : '';
      still = now && now === last ? still + 1 : 0; last = now; if (still < 6) requestAnimationFrame(look); else done(1); };
    look(); })`);
}
const inside = <T>(code: string) => js<T>(`document.querySelector('iframe').contentWindow.eval(${JSON.stringify(code)})`);
const seen = (code: string, what: string) => see(`document.querySelector('iframe').contentWindow.eval(${JSON.stringify(code)})`, what);
const click = async (at: string, more = {}) => {
  const [x, y] = await inside<[number, number]>(`(() => { const r = document.querySelector(${JSON.stringify(at)}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  await page.click(x, y + 80, more);
};
const HELD = '(({ activeElement: e }) => e.id || e.classList[0] || e.tagName)(document)';
const held = () => inside<string>(HELD);
/** Waits until this has the keyboard. */
const gets = (what: string) => seen(`${HELD} === '${what}'`, `the keyboard is in ${what}`);
const value = (at: string) => inside<string>(`document.querySelector('${at}').value`);
/** The host takes the keyboard, writes something, and gives it to the frame, as docs/tich-hop.md asks for. */
const away = async () => {
  await js(`document.querySelector('#chat').focus()`);
  await page.type('ừ');
  assert.equal(await held(), 'BODY', 'the browser forgets what had the keyboard');
  await js(`document.querySelector('iframe').contentWindow.focus()`);
};

act('the keyboard comes back to the text somebody was writing', async () => {
  await start();
  await click('.prompt button');
  await gets('prompt-text');
  await page.type('cái ');
  for (const word of ['ghế ', 'mây']) { await away(); await gets('prompt-text'); await page.type(word); }
  assert.deepEqual([await value('#prompt-text'), await js(`document.querySelector('#chat').value`)], ['cái ghế mây', 'ừừ']);
  // The person goes there with the mouse.
  await page.click(500, 40);
  await js(`document.querySelector('iframe').contentWindow.focus()`);
  await gets('prompt-text');
});

act('where nothing had the keyboard nothing gets it, and a key is no letter in a field left long ago', async () => {
  await start();
  await inside(`store.setView({ left: 'items' })`);
  await click('#items-find');
  // Between two buttons of the bar.
  await click('.top .sep');
  assert.equal(await held(), 'BODY');
  await inside(`store.setView({ chosen: ['v3x0'] })`);
  await away();
  assert.equal(await held(), 'BODY');
  await page.key('k');
  assert.deepEqual([await value('#items-find'), await inside('store.get().open.items[3].variants[0].state')], ['', 'picked']);
});

act('an open menu closes when the host takes the keyboard, an open window goes on where it was', async () => {
  await start();
  await click('.tile[data-id="v3x0"]', { button: 'right' });
  await seen(`!document.querySelector('.menu').hidden`, 'the menu');
  await away();
  assert.equal(await inside(`document.querySelector('.menu').hidden`), true);
  await page.key('k');
  assert.equal(await inside('store.get().open.items[3].variants[0].state'), 'picked', 'the keys are those of the canvas');

  await inside(`store.setView({ pasting: '' })`);
  await seen(`document.activeElement.id === 'paste-text'`, 'the window');
  await page.type('Chậu ');
  await away();
  await gets('paste-text');
  await page.type('cây');
  assert.equal(await value('#paste-text'), 'Chậu cây');
});
