/** The window that holds the page: what it said at the start, what it can do, and the messages both ways. */
import type { Host, HostMessage, HostStart, PageMessage } from '../../shared/types.ts';

const KEPT = 'asset-board.start';
const START = /[#&]ikame=([\w=-]+)/;
/** ms. So often a page that is out of date looks whether it can load itself anew. */
const LOOK = 1000;

/** `waitFor`: tells whether somebody has something in hand that would be gone with the page. As long as that is so it is not loaded anew. */
export interface OwnHost extends Host { waitFor(isInHand: () => boolean): void }

/** Reads and removes the start data in the address, then listens to the window that holds the page. */
export function connectHost(): OwnHost {
  const framed = window.parent !== window;
  const start = readStart();
  const listeners = new Set<(message: HostMessage) => void>();
  let can = { askAgent: false, reveal: false };
  /** Where the host lives, known as soon as it has spoken. Only `ready`, which asks it to, goes to whoever is there. */
  let home: string | null = null;
  /** What could not be told before that: the last `dirty`. Everything else waits for `can` anyway. */
  let untold: PageMessage | null = null;

  /** By name, so that no other window reads along. A host whose name cannot be written to, like the "null" of a sandboxed frame, is reached all the same. */
  const send = (message: PageMessage, to: string) => {
    try { window.parent.postMessage(message, to); } catch { window.parent.postMessage(message, '*'); }
  };
  if (framed) window.addEventListener('message', ({ source, origin, data }: MessageEvent<HostMessage | null>) => {
    if (source !== window.parent || data?.source !== 'ikame-host') return;
    home = origin;
    if (untold) { send(untold, home); untold = null; }
    if (data.type === 'can') can = { askAgent: data.askAgent === true, reveal: data.reveal === true };
    else if (data.type === 'theme' && isTheme(data.theme)) keep({ ...start, theme: data.theme });
    else return;
    for (const on of [...listeners]) on(data);
  });
  // The browser forgets what had the keyboard as soon as the host puts it into a field of its own, like the chat box.
  let held: HTMLElement | null = null;
  window.addEventListener('focusin', ({ target }) => { held = target as HTMLElement; });
  // After a press on a place that takes no keyboard nothing has it, and that is how it comes back.
  window.addEventListener('click', () => { if (document.activeElement === document.body) held = null; }, { capture: true });
  window.addEventListener('focus', () => { if (document.activeElement === document.body && held?.checkVisibility()) held.focus({ preventScroll: true }); });
  // Only the part after # differs, so the browser loads nothing by itself, and a new key or another board would never be read.
  // What is not saved yet goes first: otherwise the browser asks whether to leave, or stays without a word.
  let [unsaved, isLeaving] = [false, false];
  const leave = () => { if (isLeaving && !unsaved) location.reload(); };
  let inHand = () => false;
  const renew = () => { if (unsaved || inHand()) setTimeout(renew, LOOK); else location.reload(); };
  window.addEventListener('hashchange', () => {
    const next = START.exec(location.hash);
    if (!next) return;
    // Another key is the one of another server: with the old one nothing can be saved any more, so there is nothing to wait for.
    if (decode(next[1]!)?.token !== start.token) { location.reload(); return; }
    isLeaving = true;
    leave();
  });

  return {
    start,
    get can() { return can; },
    post(message) {
      if (message.type === 'dirty') { unsaved = message.dirty; leave(); }
      if (!framed) return;
      if (message.type === 'ready') send(message, '*'); else if (home) send(message, home); else untold = message;
    },
    listen(on) { listeners.add(on); return () => { listeners.delete(on); }; },
    renew,
    waitFor(isInHand) { inHand = isInHand; },
  };
}

/** From the address the first time. A reload of the frame finds the address without it and takes what this tab kept. */
function readStart(): HostStart {
  const found = START.exec(location.hash);
  if (found) history.replaceState(history.state, '', location.pathname + location.search);
  const start = found && decode(found[1]!);
  if (start) keep(start);
  return start ?? kept() ?? { token: '' };
}

function decode(text: string): HostStart | null {
  try {
    const bytes = Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
    return check(JSON.parse(new TextDecoder().decode(bytes)));
  } catch (error) { console.error('The start data in the address cannot be read.', error); return null; }
}

const isTheme = (value: unknown): value is 'light' | 'dark' => value === 'light' || value === 'dark';

function check(value: unknown): HostStart | null {
  const { token, theme, board } = (value ?? {}) as Partial<HostStart>;
  if (typeof token !== 'string' || !token) return null;
  return { token, ...(isTheme(theme) && { theme }), ...(typeof board === 'string' && board && { board }) };
}

/** Without the board: the host asks for it once, and a reload goes back to the one the person was working on (prefs.ts). */
function keep({ token, theme }: HostStart): void {
  try { sessionStorage.setItem(KEPT, JSON.stringify({ token, theme })); } catch { /* storage is blocked in this frame: a reload then needs the host */ }
}

function kept(): HostStart | null {
  try { return check(JSON.parse(sessionStorage.getItem(KEPT) ?? 'null')); } catch { return null; }
}
