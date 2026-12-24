/**
 * Small choices that outlive the page. What this very frame chose comes first: it stays with the frame over a reload,
 * while the browser's storage is shared with other frames, which may show another board.
 */
const key = (name: string) => `asset-board.${name}`;

export function recall(name: string): string | null {
  const own: unknown = globalThis.history?.state?.[key(name)];
  if (typeof own === 'string') return own;
  try { return localStorage.getItem(key(name)); } catch { return null; /* storage is blocked: nothing was kept */ }
}

export function remember(name: string, value: string): void {
  try { history.replaceState({ ...history.state, [key(name)]: value }, ''); } catch { /* no history here: the browser's storage has to do */ }
  try { localStorage.setItem(key(name), value); } catch { /* blocked or full: the choice lasts as long as the frame */ }
}
