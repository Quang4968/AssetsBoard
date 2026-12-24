/** The ways out of the page: the chat box, the clipboard, and Finder or Explorer. */
import type { Api, Host, Store } from '../../shared/types.ts';
import { h } from './dom.ts';
import { refusal, sentence, type State } from './state.ts';

/** What a person is told when the clipboard does not take a line. The line follows. */
export const BY_HAND = 'Chưa tự chép được. Hãy chọn dòng này, chép rồi dán vào chat của iVisual: ';

export function createChat(state: State, host: Host, api: Pick<Api, 'openFolder'>): Pick<Store, 'sendToChat' | 'reveal'> & { stop(): void } {
  return {
    stop: host.listen(({ type }) => { if (type === 'can') state.set({ can: host.can }); }),
    async sendToChat(text) {
      if (host.can.askAgent) { host.post({ source: 'ikame-asset-board', type: 'askAgent', text, files: [] }); return 'sent'; }
      if (await copy(text)) return 'copied';
      const why = `${BY_HAND}${text}`;
      state.notify('error', why);
      throw refusal(why);
    },
    reveal(path) {
      if (host.can.reveal) host.post({ source: 'ikame-asset-board', type: 'reveal', path });
      else api.openFolder(path).catch((error: unknown) => state.notify('error', sentence(error)));
    },
  };
}

/** Puts text on the clipboard. A frame may need leave for that; the old way does not. */
export const copy = (text: string): Promise<boolean> => Promise.resolve().then(() => navigator.clipboard.writeText(text)).then(() => true, () => copyByHand(text));

function copyByHand(text: string): boolean {
  const before = document.activeElement;
  const area = h('textarea', { readonly: true, 'aria-hidden': 'true', tabindex: -1, value: text });
  Object.assign(area.style, { position: 'fixed', top: '0', left: '-9999px' });
  // Everything behind an open window is out of reach, also for a selection.
  ([...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body).append(area);
  area.select();
  let done = false;
  try { done = document.execCommand('copy'); } catch (error) { console.error(error); }
  area.remove();
  if (before instanceof HTMLElement) before.focus();
  return done;
}
