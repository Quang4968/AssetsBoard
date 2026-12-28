/** What a person does with pictures, items and requests, from the canvas, a menu, a key or a card. The store says no by itself while the project is read only. */
import { called, isShown, picks } from '../../core/board.ts';
import { tilesOf } from '../../core/places.ts';
import { coming, pictureOf, wordsOf } from '../../core/request.ts';
import { sourcesOf } from '../../core/status.ts';
import { isLeftOut } from '../../core/tally.ts';
import { listed } from '../../core/text.ts';
import type { BoardFull, Id, Item, Spot, Terms } from '../../shared/types.ts';
import { openEditor } from '../edit/window.ts';
import { openCompare } from '../panels/compare.ts';
import { connect } from '../panels/connect.ts';
import { NeverMind, readPicture } from './api.ts';
import { chooseItem } from './choose.ts';
import type { Actions, Desk } from './desk.ts';
import { READ_ONLY, sentence, styleOf } from './state.ts';
import { wayOf } from './way.ts';

export function createActions(desk: Desk): Actions {
  const { store } = desk;
  /** What is being asked for right now. Pressed twice, its line goes to the chat once. */
  const asking = new Set<string>();
  const now = () => store.get().open;
  const writes = () => store.get().project?.writer === true;
  /** For what begins with looking and ends with a change: the store is only asked at the end, and the work would be in vain. */
  const mayBegin = () => { if (!writes()) store.notify('info', READ_ONLY); return writes(); };
  const there = (open: BoardFull, ids: Id[]) => ids.flatMap((id) => pictureOf(open, id) ?? []);
  const itemsOf = (open: BoardFull, ids: Id[]): Item[] => [...new Set(there(open, ids).map(({ item }) => item))];
  const fail = (error: unknown) => store.notify('error', sentence(error));

  const tellSaved = ({ folder, files }: { folder: string; files: string[] }) => {
    const { can, project } = store.get();
    const opens = can.reveal || project?.opens === true;
    store.notify('done', `Đã lưu ${listed(files, 'ảnh khác', 3)}${opens ? '' : ` vào ${folder}`}.`, { folder });
  };

  /**
   * On which terms ChatGPT draws what is about to be asked for. Null when somebody else shall draw. Begun with the press and not when its turn comes: a second
   * press meanwhile gets the same answer, and the person is asked once.
   */
  function termsFor(): Promise<Terms | null> {
    const find = async () => {
      if (wayOf(store.get()) !== 'chatgpt') return null;
      const answer = await connect(desk);
      if (!answer) throw new NeverMind();
      return answer === 'chat' ? null : answer;
    };
    const terms = find();
    // Whoever needs them hears of it when that fails.
    terms.catch(() => undefined);
    return terms;
  }

  /**
   * Hands the line of these requests over and says how. `what`: how the person is told of it. ChatGPT needs no line but the `terms`, and what it does is told as
   * long as it is at it.
   */
  async function hand(line: string, what: string, asks: Id[], terms: Terms | null): Promise<void> {
    if (terms) { await store.paint(asks, terms); return; }
    const how = await store.sendToChat(line);
    const left = isLeftOut(now(), line, store.get());
    // With all of them in the line there is nothing more to offer.
    if (!left) for (const { id, offersAll } of store.get().notices) if (offersAll) store.dismiss(id);
    if (how === 'sent') store.notify('done', `Đã đưa ${what} vào ô chat. Bấm gửi ở đó, ảnh sẽ về các ô chờ.`, { asks });
    // The chat box keeps every line it was given, the clipboard only this one.
    else store.notify('done', `Đã chép ${what}. Dán vào chat của iVisual rồi gửi, ảnh sẽ về các ô chờ.`, { asks, ...(left && { offersAll: true }) });
  }

  function showNew(made: Id[], areVersions: boolean): void {
    if (desk.canvas.makeRoom(made) || desk.crop.isOn()) return;
    // New versions come beside what is on screen: as many as there is room for, the first one always. Everything else is shown whole.
    if (areVersions) for (const some of [made, made.slice(0, 1)]) desk.canvas.reveal(some); else desk.canvas.look(made);
  }

  return {
    settle(pictures) {
      const open = now();
      if (!open) return;
      // An item that needs one picture lets go of the one it had: the person did not touch that one, so they are told.
      const settles = !there(open, pictures).every(({ variant }) => variant.state === 'picked');
      const single = settles && writes() ? itemsOf(open, pictures).filter(({ wanted }) => wanted === 1) : [];
      const traded = single.filter((item) => picks(item).some(({ id }) => !pictures.includes(id)));
      // Of several versions only the last one named is settled on.
      const crowded = single.filter(({ variants }) => variants.filter(({ id }) => pictures.includes(id)).length > 1);
      store.togglePick(pictures);
      const tell = (items: Item[], what: string) => {
        if (items.length) store.notify('info', `${items.length > 1 ? `${items.length} món` : called(open, items[0]!)} chỉ cần một ảnh nên ${what}.`, { undoes: true });
      };
      if (crowded.length) tell(crowded, `chỉ chốt một bản${crowded.length > 1 ? ' cho mỗi món' : ''}`);
      else tell(traded, `${traded.length > 1 ? 'các ' : ''}bản chốt trước được bỏ chốt`);
    },
    turnDown(pictures) {
      const { open, view } = store.get();
      if (!open) return;
      const gone = there(open, pictures).filter(({ variant }) => variant.state !== 'rejected').length;
      store.toggleReject(pictures);
      if (gone && !view.rejected && writes()) store.notify('info', `Đã bỏ ${gone} ảnh khỏi canvas.`, { undoes: true });
    },
    again(pictures) {
      store.setView({ chosen: pictures });
      desk.prompt.open();
      desk.canvas.reveal(pictures);
    },
    more(pictures) { const open = now(); if (open) desk.prompt.many(itemsOf(open, pictures).map(({ id }) => id)); },
    words(picture) {
      const open = now();
      if (!open) return;
      const words = wordsOf(open, picture);
      // One that could not be drawn is asked for in other words: as a new version of what it was to be drawn from, or as something new.
      const lost = coming(open).find(({ id }) => id === picture)?.shot;
      const from = lost ? sourcesOf(lost).filter((id) => pictureOf(open, id)) : [picture];
      store.setView({ chosen: from });
      desk.prompt.open(words, ...(lost ? [{ together: from.length > 1, area: from.length === 1 ? lost.area : null }] : []));
      desk.canvas.reveal([picture]);
    },
    async asModel(pictures) {
      const { open } = store.get();
      const style = styleOf(store.get());
      if (!open) return;
      store.setView({ right: 'style' });
      if (!style) { store.notify('info', 'Board chưa dùng bộ phong cách nào. Tạo một bộ trước rồi thêm ảnh mẫu.'); return; }
      try {
        const files = await Promise.all(there(open, pictures).map(async ({ variant: { file } }) =>
          new File([await readPicture(store.api.pictureUrl(open.slug, 'images', file))], file, { type: 'image/png' })));
        await store.addRefs(style.id, files);
      } catch (error) { fail(error); }
    },
    edit(picture, ready) { if (mayBegin()) { store.setView({ chosen: [picture] }); void openEditor(desk, picture, ready); } },
    crop(picture) { if (mayBegin()) { store.setView({ chosen: [picture] }); desk.crop.start(picture); } },
    compare(pictures) {
      const open = now();
      if (!open) return;
      const [one, other] = there(open, pictures);
      const parent = one && !other ? pictureOf(open, one.variant.parent ?? '') : null;
      const pair = other ? [one!, other] : one && parent ? [parent, one] : null;
      if (pair) openCompare(desk, pair[0]!.variant.id, pair[1]!.variant.id);
      else store.notify('info', 'Ảnh này không có ảnh gốc để so. Chọn hai ảnh rồi nhấn V.');
    },
    async savePngs(pictures) {
      try { tellSaved(await store.savePngs(pictures)); } catch (error) { fail(error); }
    },
    async saveFile(slug, name, picture) { tellSaved(await store.saveFile(slug, name, picture)); },
    give(pictures, to) {
      const open = now();
      if (!open || !writes()) return;
      const [first, ...others] = itemsOf(open, pictures);
      const count = (n: number) => (n > 1 ? `${n} ảnh` : 'ảnh');
      const give = (id: Id) => {
        const before = now();
        // Some may be with that item already, or gone by now.
        const moved = before ? there(before, pictures).filter(({ item }) => item.id !== id).length : 0;
        store.movePictures(pictures, id);
        const item = now()?.items.find((one) => one.id === id);
        if (item && now() !== before) store.notify('info', `Đã chuyển ${count(moved)} sang ${called(now()!, item)}.`, { undoes: true });
      };
      if (to) give(to);
      else chooseItem(desk.root, store, { title: `Chuyển ${count(there(open, pictures).length)} sang món nào?`, except: others.length ? undefined : first?.id }, give);
    },
    family(picture) {
      const open = now();
      const tiles = open ? tilesOf(open) : [];
      const found = new Set([picture]);
      for (let before = 0; before < found.size;) {
        before = found.size;
        for (const { id, from } of tiles) {
          if (from.some((one) => found.has(one))) found.add(id);
          if (found.has(id)) for (const one of from) found.add(one);
        }
      }
      return tiles.filter(({ id }) => found.has(id)).map(({ id }) => id);
    },
    async bring(files, at, onto) {
      const open = now();
      if (!open || !files.length) return;
      const item = onto && (pictureOf(open, onto)?.item.id ?? coming(open).find(({ id }) => id === onto)?.itemId);
      const own = () => now()?.items.flatMap(({ variants }) => variants.filter(({ requestId }) => requestId === null).map(({ id }) => id)) ?? [];
      const drop = async (to: Id | null, where?: Spot) => {
        const before = new Set(own());
        const { chosen } = store.get().view;
        try { await store.dropPictures(to, files, where); } catch (error) { fail(error); }
        const came = own().filter((id) => !before.has(id));
        // Another board may be open by now, or the person has gone on with other pictures.
        if (!came.length || now()?.slug !== open.slug || store.get().view.chosen !== chosen) return;
        // The words in the open box are about the pictures that are chosen, and an empty one would fold under the hands.
        if (!desk.prompt.isOpen()) store.setView({ chosen: came });
        desk.canvas.reveal(came);
      };
      if (item) { await drop(item); return; }
      if (!open.items.length || !writes()) { await drop(null, at); return; }
      const many = files.length > 1;
      chooseItem(desk.root, store, {
        title: many ? `${files.length} ảnh này là của món nào?` : 'Ảnh này là của món nào?',
        other: { text: many ? 'Mỗi ảnh là một món mới' : 'Thêm thành món mới', act: () => void drop(null, at) },
      }, (to) => void drop(to, at));
    },
    async ask(ask, stands) {
      const key = JSON.stringify(ask);
      if (asking.has(key)) return false;
      asking.add(key);
      // Before anything is made: a request that nobody can draw would only be in the way.
      const terms = store.planRequest(ask).problem ? null : termsFor();
      try {
        const { line, request } = await store.makeRequest(ask, async () => { await terms; });
        stands?.(request);
        // An undo that waited for it comes right behind it, and then the chat shall draw nothing.
        await Promise.resolve();
        if (!now()?.requests.some(({ id, shots }) => id === request && shots.some(({ state }) => state === 'waiting'))) return true;
        const made = coming(now()!).filter((one) => one.request.id === request).map(({ id }) => id);
        // Whatever the canvas makes of it: the request stands, and whoever draws has to hear of it.
        try { showNew(made, ask.kind === 'again'); } catch (error) { console.error(error); }
        // The request is there now. When its line gets nowhere the person is told that, and asking once more would make another one.
        await hand(line, 'yêu cầu', [request], await terms).catch(fail);
        return true;
      } catch (error) { if (!(error instanceof NeverMind)) fail(error); return false; } finally { asking.delete(key); }
    },
    async askAgain(requests) {
      const key = requests.join();
      if (asking.has(key)) return;
      asking.add(key);
      const what = requests.length > 1 ? `cả ${requests.length} yêu cầu` : 'lại yêu cầu';
      const terms = termsFor();
      try {
        const line = await store.resumeRequests(requests, async () => { await terms; });
        await hand(line, what, requests, await terms);
      } catch (error) { if (!(error instanceof NeverMind)) fail(error); } finally { asking.delete(key); }
    },
    show(id) {
      const open = now();
      const { view } = store.get();
      const mine = open ? tilesOf(open).filter(({ item, variant }) => item.id === id && isShown(variant, view.rejected)).map((tile) => tile.id) : [];
      if (!mine.length) { store.setView({ left: 'items', item: id }); return; }
      store.setView({ chosen: mine });
      desk.canvas.look(mine);
    },
    remove(id) {
      const open = now();
      const item = open?.items.find((one) => one.id === id);
      if (!open || !item) return;
      store.removeItems([id]);
      if (writes()) store.notify('info', `Đã xoá ${called(open, item)}.`, { undoes: true });
    },
  };
}
