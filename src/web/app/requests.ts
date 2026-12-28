/** Asking for pictures, whoever draws them. */
import { same } from '../../core/merge.ts';
import { createQueue } from '../../core/queue.ts';
import { cancel, chatLine, coming, itemFor, makeRequest, planRequest, resume } from '../../core/request.ts';
import { AT_ONCE, MINUTES_PER_SHOT } from '../../shared/types.ts';
import type { Ask, Asked, BoardFull, Id, Request, Store } from '../../shared/types.ts';
import type { Disk } from './disk.ts';
import type { Edits } from './edits.ts';
import type { Intake } from './intake.ts';
import type { Painting } from './painting.ts';
import type { Saving } from './saving.ts';
import { NO_BOARD, refusal, styleOf, styleWith, type State } from './state.ts';
import { wayOf } from './way.ts';

export type Requests = Pick<Store, 'planRequest' | 'makeRequest' | 'resumeRequests' | 'stopRequest'>;

interface Parts { state: State; disk: Disk; saving: Saving; edits: Edits; intake: Intake; painting: Painting; now: () => string }

const ELSEWHERE = 'Yêu cầu này tạo ở máy khác nên ảnh sẽ về máy đó. Muốn có ảnh ở đây thì tạo yêu cầu mới.';
const COMPLETE = 'Yêu cầu này không còn chờ ảnh nào. Hãy tạo yêu cầu mới.';
const NEEDLESS = 'Không cần vẽ thêm ảnh nào của yêu cầu này: các món còn lại đã chốt đủ ảnh hoặc không còn trên board.';
const TAKEN_BACK = 'Món mới vừa được bỏ khỏi board nên chưa tạo yêu cầu nào.';
const HELD_BACK = 'Chưa ghi lại được yêu cầu vì có thay đổi chưa lưu được. Sửa điều thông báo kia nói rồi thử lại.';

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
  const waits = ({ shots }: Request) => shots.some((shot) => shot.state === 'waiting');

  /** Saves what is unsaved, writes the new request and shows it. One that could not be written leaves nothing behind. */
  async function add(build: (open: BoardFull) => Request, show: (request: Request) => void): Promise<Asked> {
    await saving.flush();
    const request = build(state.get().open!);
    await saving.request(request, () => show(request));
    return { line: line([request.id]), request: request.id };
  }

  /** Who shall draw what is asked for now, see Request.by. */
  const artist = (): Request['by'] => (wayOf(state.get()) === 'chatgpt' ? 'chatgpt' : undefined);

  const plan = (ask: Ask) => {
    const { open } = state.get();
    if (!open) return { items: [], shots: 0, pictures: 0, minutes: 0, problem: NO_BOARD };
    const it = planRequest(open, ask, styleOf(state.get()));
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
      return makeRequest(open, ask, styleOf(state.get()), now(), item, artist());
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

  async function again(ids: Id[], ready?: () => Promise<void>): Promise<string> {
    await ready?.();
    // What has come by now, or was changed elsewhere, must not be drawn a second time.
    await intake.scan();
    await saving.flush();
    const { requests, elsewhere, ...open } = state.get().open!;
    const own = requests.filter(({ id }) => ids.includes(id) && !elsewhere.includes(id));
    // What nobody needs any more is given up on the way, and has to be saved as well.
    const next = own.map((one) => resume(one, { ...open, requests, elsewhere }, styleWith(state.get(), one.styleId), artist()))
      .filter((one, at) => waits(one) || !same(one, own[at]));
    if (!next.length) throw refusal(own.length ? COMPLETE : ELSEWHERE);
    const asked = new Map(next.map((one) => [one.id, one]));
    painting.expect(next.filter(({ by }) => by).map(({ id }) => id));
    edits.put({ ...open, elsewhere, requests: requests.map((one) => asked.get(one.id) ?? one) });
    await saving.flush();
    const written = ids.filter((id) => next.some((one) => one.id === id && waits(one)));
    if (!written.length) throw refusal(NEEDLESS);
    if (!disk.holds(written)) throw refusal(HELD_BACK);
    return line(written);
  }

  return {
    planRequest: plan,
    makeRequest(ask, ready) {
      const asking = once(JSON.stringify(ask), () => make(ask, ready));
      edits.coming(asking);
      return asking;
    },
    resumeRequests: (ids, ready) => once(ids.join(), () => again(ids, ready)),
    stopRequest(id) {
      const { open } = state.get();
      const mine = open ? coming(open).filter(({ request }) => request.id === id) : [];
      if (!edits.giveUp(id)) return;
      state.askedNoMore(id);
      state.notify('info', `Đã bỏ chờ ${mine.length} ảnh.${mine[0]?.request.by ? '' : ' Nếu đã gửi vào chat thì ảnh vẫn có thể về.'}`, { undoes: true });
    },
  };
}
