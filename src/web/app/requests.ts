/** Asking for pictures, whoever draws them. */
import { causeOf, lacking, lackingFor } from '../../core/missing.ts';
import { same } from '../../core/merge.ts';
import { createQueue } from '../../core/queue.ts';
import { cancel, chatLine, coming, isGivenUp, itemFor, makeRequest, planRequest, resume } from '../../core/request.ts';
import { sentWith } from '../../core/status.ts';
import { AT_ONCE, MINUTES_PER_SHOT } from '../../shared/types.ts';
import type { AppState, Ask, Asked, BoardFull, Id, Missing, Request, Store } from '../../shared/types.ts';
import type { Disk } from './disk.ts';
import type { Edits } from './edits.ts';
import type { Intake } from './intake.ts';
import type { Painting } from './painting.ts';
import type { Saving } from './saving.ts';
import { NO_BOARD, refusal, shelfOf, styleOf, styleWith, type State } from './state.ts';
import { wayOf } from './way.ts';

export type Requests = Pick<Store, 'planRequest' | 'makeRequest' | 'resumeRequests' | 'stopRequest'>;

interface Parts { state: State; disk: Disk; saving: Saving; edits: Edits; intake: Intake; painting: Painting; now: () => string }

const ELSEWHERE = 'Yêu cầu này tạo ở máy khác nên ảnh sẽ về máy đó. Muốn có ảnh ở đây thì tạo yêu cầu mới.';
const COMPLETE = 'Yêu cầu này không còn chờ ảnh nào. Hãy tạo yêu cầu mới.';
const NEEDLESS = 'Không cần vẽ thêm ảnh nào của yêu cầu này: các món còn lại đã chốt đủ ảnh hoặc không còn trên board.';
const TAKEN_BACK = 'Món mới vừa được bỏ khỏi board nên chưa tạo yêu cầu nào.';
const HELD_BACK = 'Chưa ghi lại được yêu cầu vì có thay đổi chưa lưu được. Sửa điều thông báo kia nói rồi thử lại.';

const waits = ({ shots }: Request) => shots.some((shot) => shot.state === 'waiting');
/** Who shall draw what is asked for now, see Request.by. */
const artistIn = (now: AppState): Request['by'] => (wayOf(now) === 'chatgpt' ? 'chatgpt' : undefined);

/** Those of these requests that were made on this machine, as they would go on now, see resume in core/request.ts. */
function resumed(now: AppState, ids: readonly Id[]): Request[] {
  const { open, project, painter } = now;
  return open!.requests.filter(({ id }) => ids.includes(id) && !open!.elsewhere.includes(id))
    .map((one) => resume(one, open!, styleWith(now, one.styleId), artistIn(now), { drawing: painter?.drawing, lost: project?.lost[one.styleId ?? ''] }));
}

/** `pictures`: those whose files are missing. It may be another file as well: an outlined part, or the base of the style. */
export interface HeldBack { reason: string; pictures: Id[]; missing: Missing[] }
/** Why none of these requests can go on, because files are missing that would go along. Null when something of them can, or when they wait for nothing at all. */
export function heldBack(now: AppState, ids: readonly Id[]): HeldBack | null {
  return now.open && backIn(now, resumed(now, ids), now.painter?.drawing);
}
/** `drawing`: files of shots that go on whatever is missing. */
function backIn({ open }: AppState, next: Request[], drawing: readonly string[] = []): HeldBack | null {
  const shots = next.flatMap((one) => one.shots).filter(({ state, file }) => !drawing.includes(file) && (state === 'waiting' || state === 'failed'));
  // What still can go on waits by now, so that a shot that failed is one that lacks something.
  if (!shots.length || shots.some(({ state }) => state === 'waiting')) return null;
  const pictures = lacking(open!, shots.flatMap(sentWith)).map(({ variant }) => variant.id);
  return { reason: shots[0]!.reason!, pictures, missing: shots.flatMap((shot) => lackingFor(open!, shot)) };
}

export function createRequests({ state, disk, saving, edits, intake, painting, now }: Parts): Requests {
  /** Each takes the next free number. */
  const inTurn = createQueue();
  const writing = new Map<string, Promise<unknown>>();

  /** A second click on the same button gets the line of the first. */
  function once<T>(key: string, job: () => Promise<T>): Promise<T> {
    const known = writing.get(key);
    if (known) return known as Promise<T>;
    const mine = state.during(inTurn(async () => { state.demand(); return job(); })).finally(() => { writing.delete(key); });
    writing.set(key, mine);
    return mine;
  }

  const line = (ids: Id[]) => { const { project, open } = state.get(); return chatLine(project!.root, open!.slug, ids); };

  /** Saves what is unsaved, writes the new request and shows it. One that could not be written leaves nothing behind. */
  async function add(build: (open: BoardFull) => Request, show: (request: Request) => void): Promise<Asked> {
    await saving.flush();
    const request = build(state.get().open!);
    await saving.request(request, () => show(request));
    return { line: line([request.id]), request: request.id };
  }

  const artist = () => artistIn(state.get());

  const plan = (ask: Ask) => {
    const { open } = state.get();
    if (!open) return { items: [], shots: 0, pictures: 0, minutes: 0, problem: NO_BOARD };
    const it = planRequest(open, ask, styleOf(state.get()), shelfOf(state.get()));
    return artist() ? { ...it, minutes: Math.ceil(it.shots / AT_ONCE) * MINUTES_PER_SHOT } : it;
  };

  async function make(ask: Ask, ready?: () => Promise<void>): Promise<Asked> {
    const { problem } = plan(ask);
    if (problem) throw refusal(problem);
    await ready?.();
    const [item] = ask.kind === 'new' ? edits.addItems([itemFor(state.get().open!, ask)]) : [];
    const isGone = (open: BoardFull) => item !== undefined && !open.items.some(({ id }) => id === item);
    const build = (open: BoardFull) => {
      if (isGone(open)) throw refusal(TAKEN_BACK);
      return makeRequest(open, ask, styleOf(state.get()), now(), item, artist(), shelfOf(state.get()));
    };
    const show = (request: Request) => {
      const open = state.get().open!;
      if (request.by) painting.expect([request.id]);
      if (!isGone(open)) { edits.asked(request); return; }
      // Its file is there by now, so it is given up in there.
      edits.put({ ...open, requests: [...open.requests, cancel(request)] });
      throw refusal(TAKEN_BACK);
    };
    try { return await add(build, show); } catch (error) {
      // Tried again it would be there twice.
      if (item) edits.withdraw(item);
      throw error;
    }
  }

  /** `before`: the board when it was pressed. Empty when the person has given up on all of it since. */
  async function again(ids: Id[], before: BoardFull | null, ready?: () => Promise<void>): Promise<string> {
    await ready?.();
    // What has come by now, or was changed elsewhere, must not be drawn a second time.
    await intake.scan();
    // Pictures of its style may have gone since the project was read.
    saving.reread(false);
    await saving.flush();
    const now = state.get();
    const open = now.open!;
    if (before && isGivenUp(before, open, ids)) return '';
    const all = resumed(now, ids);
    // What nobody needs any more is given up on the way, and has to be saved as well.
    const next = all.filter((one) => waits(one) || !same(one, open.requests.find(({ id }) => id === one.id)));
    const lack = backIn(now, all);
    if (!next.length && !lack) throw refusal(all.length ? COMPLETE : ELSEWHERE);
    if (next.length) {
      const asked = new Map(next.map((one) => [one.id, one]));
      painting.expect(next.filter(({ by }) => by).map(({ id }) => id));
      edits.put({ ...open, requests: open.requests.map((one) => asked.get(one.id) ?? one) });
      await saving.flush();
    }
    if (lack) throw refusal(lack.reason, lack.missing.length ? causeOf(lack.missing) : undefined);
    const sent = ids.filter((id) => next.some((one) => one.id === id && waits(one)));
    if (!sent.length) throw refusal(NEEDLESS);
    const left = sent.filter((id) => state.get().open!.requests.some((one) => one.id === id && waits(one)));
    // Given up while it was being written, or all of it has come.
    if (!left.length) return '';
    if (!disk.holds(left)) throw refusal(HELD_BACK);
    return line(left);
  }

  return {
    planRequest: plan,
    makeRequest(ask, ready) {
      const asking = once(JSON.stringify(ask), () => make(ask, ready));
      edits.coming(asking);
      return asking;
    },
    resumeRequests(ids, ready) {
      const { open } = state.get();
      return once(ids.join(), () => again(ids, open, ready));
    },
    stopRequest(id) {
      const { open } = state.get();
      const mine = open ? coming(open).filter(({ request }) => request.id === id) : [];
      if (!edits.giveUp(id)) return;
      state.askedNoMore(id);
      state.notify('info', `Đã bỏ chờ ${mine.length} ảnh.${mine[0]?.request.by ? '' : ' Nếu đã gửi vào chat thì ảnh vẫn có thể về.'}`, { undoes: true });
    },
  };
}
