/** What the tests of the cards, notices and windows ask of the page. */
import { js, open as openPage, page, visible } from '../page.ts';

export { act, js, page, press, see, words } from '../page.ts';

// A ResizeObserver that keeps itself busy says so only here.
await page?.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.loops = []; addEventListener("error", ({ message }) => loops.push(message));' });

export const open = (query = '', width = 1440, height = 900) => openPage(query, [width, height]);
export const isShown = (at: string) => `${visible(at)}.length > 0`;
/** Two frames later whatever watches sizes has had its turn. */
export const settled = () => js('await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(1))))');
/** Pastes a picture where the keyboard is. */
export const paste = () => js(`{ const clip = new DataTransfer();
  const g = new OffscreenCanvas(60, 60); g.getContext('2d').fillRect(9, 9, 40, 40);
  clip.items.add(new File([await g.convertToBlob()], 'image.png', { type: 'image/png' }));
  document.activeElement.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: clip })); }`);
