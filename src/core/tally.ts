/** What is still to come of the requests of a board. */
import type { AppState, BoardFull, Id, Request, Shot } from '../shared/types.ts';
import { isNeeded } from './request.ts';
import { listed } from './text.ts';

export interface Tally {
  request: Request;
  /** Names of the items it is for. */
  items: string[];
  /** Pictures on the board that came with it. */
  came: number;
  /** Pictures that asking again would bring: still to come, and failed. */
  waiting: number;
  failed: number;
  /** Why some failed, each with every item on those pictures: any of them may be what was refused. */
  reasons: string[];
  /** Made on another machine: its pictures come there first, and only there it can be asked for again. */
  elsewhere: boolean;
}

/**
 * Requests that still wait or that failed, the latest first: both can be asked for again or given up. Counted in pictures, a sheet
 * with 6 items brings 6, without the items that do not need theirs any more. A request that waits for nothing else has no count and
 * can only be given up: its pictures may still come, and until then the canvas shows an empty place for them.
 */
export function tally(full: BoardFull): Tally[] {
  const { items, requests, elsewhere, unreadable } = full;
  const rows = new Map(items.map((item) => [item.id, item]));
  const names = (ids: Id[]) => [...new Set(ids)].flatMap((id) => {
    const item = rows.get(id);
    return item ? item.name.trim() || item.code.trim() || 'món chưa có tên' : unreadable.includes(id) ? 'món chưa đọc được' : [];
  });
  const pictures = items.flatMap(({ variants }) => variants);
  return requests.flatMap((request): Tally[] => {
    const { id, shots } = request;
    const needed = (shot: Shot) => shot.items.filter((one) => isNeeded(full, request, { ...shot, items: [one] }));
    const awaited = shots.filter(({ state }) => state === 'waiting');
    const lost = shots.filter((shot) => shot.state === 'failed' && needed(shot).length > 0);
    const [waiting, failed] = [awaited, lost].map((list) => list.flatMap(needed).length);
    if (!waiting && !failed && !awaited.some((shot) => shot.items.some((one) => rows.has(one)))) return [];
    const reasons = [...Map.groupBy(lost, ({ reason }) => reason?.trim() || 'Không rõ lý do')]
      .map(([reason, list]) => `“${reason}” (${listed(names(list.flatMap((shot) => shot.items)), '', Infinity)})`);
    const came = pictures.filter(({ requestId }) => requestId === id).length;
    return [{ request, items: names(shots.flatMap((shot) => shot.items)), came, waiting, failed, reasons, elsewhere: elsewhere.includes(id) }];
  }).reverse();
}

/** What is known of ChatGPT on this machine, and of the requests that it draws no more. */
type AtWork = Pick<AppState, 'painter' | 'left'>;
const NOBODY: AtWork = { painter: null, left: [] };
/**
 * Whether ChatGPT is at work on all of it that is still to come. Not told by the files it names as being drawn: for a moment each picture is drawn already and
 * not on the board yet.
 */
const isUnderWay = ({ request, failed }: Tally, { painter, left }: AtWork): boolean =>
  request.by === 'chatgpt' && painter !== null && !failed && !left.includes(request.id);

/** Those of them that this machine can ask for again, the one made first comes first. What ChatGPT draws right now would only be taken away from it. */
export const askable = (all: Tally[], now: AtWork = NOBODY): Id[] =>
  all.filter((one) => one.waiting + one.failed > 0 && !one.elsewhere && !isUnderWay(one, now)).map(({ request }) => request.id).reverse();

/** Whether a request is open that is not in this line for the chat. A line names the file of each of its requests. */
export const isLeftOut = (open: BoardFull | null, line: string, now: AtWork = NOBODY): boolean =>
  open !== null && askable(tally(open), now).some((id) => !line.includes(`${id}.md`));
