/** Brings finished pictures from the inbox to their places on the board, one file at a time. */
import { called } from '../../core/board.ts';
import { pictureId, shotOf } from '../../core/request.ts';
import type { Api, Id, InboxFile, Pictures, Request, Shot, ShotState, TakenIn } from '../../shared/types.ts';
import { isGone, isSilent, RETRY } from './api.ts';
import type { Disk } from './disk.ts';
import type { Arrival, Edits } from './edits.ts';
import { joined, newBatch, strangers, summary, type Batch } from './news.ts';
import { onlyPart } from './onlypart.ts';
import type { Saving } from './saving.ts';
import { cause, sentence, type State } from './state.ts';

export interface Intake {
  /** A file has just arrived. */
  add(file: InboxFile): void;
  /** Looks for what is already there. Resolves when nothing more can be taken in for now. */
  scan(): Promise<void>;
  /** Starts no further file. Resolves when the one at work is done. */
  hold(): Promise<void>;
  /** Goes on, with the board that is open now. */
  release(): void;
  stop(): void;
}

interface Parts { state: State; disk: Disk; saving: Saving; edits: Edits; api: Api; pictures: Pictures }

const LONGEST_REASON = 500;
const NO_REASON = 'Công cụ tạo ảnh không nói lý do.';
const IN_TRASH = 'Ảnh gốc nằm trong thư mục asset-board/trash của project.';
const BROKEN = `Không dùng được file ảnh vừa về: nó bị hỏng, ghi dở, hoặc lớn hơn 40 MB. ${IN_TRASH}`;
const byName = new Intl.Collator('en', { numeric: true });
/** The same name written again is another file. */
const stamp = ({ file, modified }: InboxFile) => `${file} ${modified}`;
/** Another window, or a hand in the folder, was faster. */
const goneIsFine = (error: unknown) => { if (isGone(error)) return null; throw error; };

export function createIntake({ state, disk, saving, edits, api, pictures }: Parts): Intake {
  const queue = new Map<string, InboxFile>();
  /** What could not be taken in and must not hold up the others. It is tried again after the next look, so also once the board was read again. */
  const aside = new Set<string>();
  let looks = 0;
  /** Files without a request that the person was told about, and the notice that did it. */
  const named = new Set<string>();
  let wondered = '';
  let running: Promise<void> | null = null;
  let asked = false;
  let held = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  let trouble = '';
  let told: { text: string; batch: Batch } | null = null;

  /** The board that pictures go to for now. */
  function target() {
    const { open, project } = state.get();
    return held || !project?.writer ? null : open;
  }
  const isShown = (text: string) => state.get().notices.some((notice) => notice.text === text);

  /** Files that can be taken in now, in the order of their names. */
  function waiting(): InboxFile[] {
    const { requests } = target() ?? { requests: [] };
    const ready = [...queue.values()].filter((file) => shotOf(requests, file.file) && !aside.has(stamp(file)));
    return ready.sort((a, b) => byName.compare(a.file, b.file));
  }

  async function start(): Promise<void> {
    asked = true;
    while (asked) { running ??= run().finally(() => { running = null; }); await running; }
  }

  async function run(): Promise<void> {
    const batch = newBatch();
    let problem: unknown = null;
    for (;;) {
      asked = false;
      const files = waiting();
      const file = files[0];
      if (!file) break;
      state.working('intake', `Đang nhận ảnh, còn ${files.length}`);
      const look = looks;
      try {
        if (await take(file, batch)) { if (queue.get(file.file)?.modified === file.modified) queue.delete(file.file); }
        // What it lacked may have come while it was at work.
        else if (look === looks) aside.add(stamp(file));
      } catch (error) {
        problem = error;
        if (saving.failing() || isSilent(error)) break;
        aside.add(stamp(file));
      }
    }
    state.working('intake', null);
    report(batch);
    if (problem) later(problem); else calm();
  }

  /** False when it has to be looked at again, because a file of the board that it belongs to cannot be read or written for now. */
  async function take(file: InboxFile, batch: Batch): Promise<boolean> {
    const { slug, requests } = state.get().open!;
    const { request, shot, error } = shotOf(requests, file.file)!;
    let why: string | undefined;
    if (shot.state !== 'done') {
      why = error ? NO_REASON : BROKEN;
      if (!file.broken) {
        const content = await api.readInbox(slug, file.file).catch(goneIsFine);
        if (!content) return true;
        why = error ? reasonIn(await content.text()) : await cut(slug, request, shot, content, file, batch);
      }
      // The person gave up on a cancelled one, so why it failed is no news.
      if (why && shot.state !== 'cancelled') refuse(shot, why, batch);
    }
    // The file goes last, and only when the disk holds what came out of it: up to here a crash loses nothing.
    await saving.flush();
    // Its request may not have heard of it: for now the file of the request itself, or of an item on the picture, cannot be read.
    const now = shotOf(state.get().open?.requests ?? [], file.file)?.shot.state;
    const heard = now === 'done' || (why && (now === 'failed' || now === 'cancelled'));
    if (!heard || !disk.holds([request.id, ...shot.items])) return false;
    await api.clearInbox(slug, file.file).catch(goneIsFine);
    return true;
  }

  /**
   * Gives every item on the picture its own cut, or says why there is nothing to give. The shot is not done as long as the file
   * of one of its items cannot be read, e.g. after a merge in Git: the picture stays until that item can have its part.
   */
  async function cut(slug: string, request: Request, shot: Shot, picture: Blob, { modified }: InboxFile, batch: Batch): Promise<string | undefined> {
    const split = () => pictures.takeIn(picture, shot.columns, shot.rows, shot.items.length);
    let taken: TakenIn;
    // Twice: a worker that broke down says nothing about the picture, and the next call gets a new one.
    try { taken = await split().catch(split); } catch (error) { return `Không đọc được ảnh vừa về. ${sentence(error)} ${IN_TRASH}`; }
    if (shot.area) taken = await onlyPart({ state, api, pictures }, slug, shot, taken);
    const cells = shot.items.flatMap((itemId, cell) => {
      const found = taken.cuts[cell];
      return found ? [{ itemId, id: pictureId(request, shot, cell), ...found }] : [];
    });
    if (!cells.length) return `Không tách được món nào từ ảnh vừa về. ${IN_TRASH}`;

    const written = new Set<Id>();
    const isReady = ({ itemId, id }: { itemId: Id; id: Id }) => !isUnreadable(itemId) && edits.expects(itemId, id);
    // Each chosen anew: items come and go while the pictures before it are written.
    for (let next = cells.find(isReady); next; next = cells.find((cell) => !written.has(cell.id) && isReady(cell))) {
      await api.putPicture(slug, 'images', `${next.id}.png`, next.png);
      await api.putPicture(slug, 'thumbs', `${next.id}.png`, next.thumb);
      written.add(next.id);
    }
    const createdAt = new Date(modified).toISOString();
    const made = { state: 'new', slot: null, requestId: request.id, model: null, parent: shot.from, check: taken.check, createdAt } as const;
    const added = cells.filter(isReady).map(({ itemId, id, width, height }): Arrival => ({ itemId, variant: { id, file: `${id}.png`, width, height, ...made } }));
    edits.arrive(added);
    // One for an item that was taken off the board waits in the steps, and nobody sees it.
    const shown = added.filter(({ itemId }) => state.get().open!.items.some(({ id }) => id === itemId));
    batch.pictures += shown.length;
    for (const { itemId } of shown) batch.items.add(itemId);
    if (cells.some(({ itemId }) => isUnreadable(itemId))) return undefined;

    mark(shot.file, 'done', null);
    batch.done.add(shot.file);
    const missing = shot.items.length - cells.length;
    if (missing) batch.short.push({ who: namesOf(shot.items), missing });
    return undefined;
  }

  const reasonIn = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, LONGEST_REASON) || NO_REASON;
  const isUnreadable = (id: Id) => Boolean(state.get().open?.unreadable.includes(id));
  const namesOf = (ids: Id[]) => {
    const open = state.get().open!;
    return ids.map((id) => { const item = open.items.find((one) => one.id === id); return item ? called(open, item) : 'món đã bỏ'; });
  };

  function refuse(shot: Shot, reason: string, batch: Batch): void {
    mark(shot.file, 'failed', reason);
    batch.refused.set(shot.file, { who: namesOf(shot.items), reason });
  }

  function mark(file: string, to: ShotState, reason: string | null): void {
    const open = state.get().open!;
    const has = ({ shots }: Request) => shots.some((shot) => shot.file === file);
    const marked = (shot: Shot) => (shot.file === file ? { ...shot, state: to, reason } : shot);
    edits.put({ ...open, requests: open.requests.map((request) => (has(request) ? { ...request, shots: request.shots.map(marked) } : request)) });
  }

  function report(batch: Batch): void {
    if (!batch.pictures && !batch.short.length && !batch.refused.size) return;
    // Pictures come a minute apart. What is still on screen of the last ones goes into the same notice.
    const last = told && isShown(told.text) ? told : null;
    const whole = last ? joined(last.batch, batch) : batch;
    if (last) state.withdraw(last.text);
    tell(whole);
  }

  function tell(batch: Batch): void {
    told = { text: summary(batch), batch };
    // What went wrong stays: the person may be away.
    state.notify(batch.short.length || batch.refused.size ? 'error' : 'done', told.text);
  }

  /** What was refused is no news any more once it is asked for again or given up. The pictures that come then are told by themselves. */
  const unheard = state.subscribe(({ open }) => {
    if (!told?.batch.refused.size || !open) return;
    const { text, batch } = told;
    const refused = new Map([...batch.refused].filter(([file]) => shotOf(open.requests, file)?.shot.state === 'failed'));
    if (refused.size === batch.refused.size) return;
    const wasShown = isShown(text);
    state.withdraw(text);
    told = null;
    if (wasShown && (refused.size || batch.short.length)) tell({ ...batch, refused });
  });

  /** Files whose name fits no request are named once. While a file of the board cannot be read, it may be the request they belong to. */
  function wonder(): void {
    const open = target();
    if (!open || open.problems.length) return;
    const strange = [...queue.values()].filter(({ file }) => !shotOf(open.requests, file));
    const fresh = strange.filter((file) => !named.has(stamp(file)));
    if (strange.length && !fresh.length) return;
    const list = isShown(wondered) ? strange : fresh;
    state.withdraw(wondered);
    if (!list.length) return;
    for (const file of fresh) named.add(stamp(file));
    wondered = strangers(list.map(({ file }) => file), open.slug);
    // It stays: nothing comes of these files until the person does something.
    state.notify('error', wondered);
  }

  function later(problem: unknown): void {
    // The saver has told the person already, and the intake is called again when it works.
    if (saving.failing()) return;
    clearTimeout(timer);
    timer = setTimeout(() => void scan(), RETRY[Math.min(failures, RETRY.length - 1)]);
    if (failures++) return;
    trouble = `Chưa nhận được ảnh vừa về. ${cause(problem)} Ảnh vẫn còn trong project, Asset Board đang tự thử lại.`;
    state.notify('error', trouble);
  }

  function calm(): void {
    failures = 0;
    if (trouble) state.withdraw(trouble);
    trouble = '';
  }

  async function scan(): Promise<void> {
    const open = target();
    if (!open) return;
    clearTimeout(timer);
    const before = [...queue.keys()];
    try {
      const files = await api.inbox(open.slug);
      if (state.get().open?.slug !== open.slug) return;
      const there = new Set(files.map(({ file }) => file));
      for (const file of before) if (!there.has(file)) queue.delete(file);
      for (const file of files) queue.set(file.file, file);
    } catch (error) { later(error); return; }
    aside.clear();
    looks++;
    await start();
    wonder();
  }

  return {
    scan,
    add(file) {
      queue.set(file.file, file);
      // Its request may have been made in another window a moment ago. Reading the board again ends with a look at all that is here.
      if (shotOf(state.get().open?.requests ?? [], file.file)) void start(); else saving.reread(true);
    },
    async hold() { held = true; clearTimeout(timer); while (running) await running; },
    release() { held = false; queue.clear(); calm(); },
    stop() { held = true; clearTimeout(timer); unheard(); },
  };
}
