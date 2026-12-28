/** How far a question is in the Claude app. Claude on this machine does not begin by itself: the person has to send it there. */
import type { Store } from '../../shared/types.ts';
import { keepLooking } from './kit.ts';

/** sent: it waits for the person there. read: Claude is at it. late: it takes longer than it should. */
export type InApp = 'sent' | 'read' | 'late';

/** ms between two looks, and until something seems to keep Claude, e.g. a question to the person. */
const [SOON, LATE] = [1500, 60_000];

/** `tell` hears of it at once, and whenever it is another now. Returns what ends it. */
export function followInApp(store: Store, tell: (now: InApp) => void): () => void {
  let isOver = false;
  let last: InApp = 'sent';
  let since: number | null = null;
  const look = async () => {
    // When that fails there will be another look, or the question fails as well.
    await store.lookAtLocal('claude').catch(() => undefined);
    if (isOver) return;
    since = store.get().locals.claude?.asked === 'read' ? since ?? performance.now() : null;
    const now = since === null ? 'sent' : performance.now() - since > LATE ? 'late' : 'read';
    if (now !== last) tell(last = now);
  };
  tell(last);
  const rest = keepLooking(look, () => SOON);
  return () => { isOver = true; rest(); };
}
