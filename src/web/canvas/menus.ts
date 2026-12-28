/** The menus of the canvas: of pictures, of the ground beside them, and the ways to put pictures in order. */
import { isDone } from '../../core/board.ts';
import { lacking } from '../../core/missing.ts';
import { coming, pictureOf } from '../../core/request.ts';
import { askable, tally } from '../../core/tally.ts';
import type { Arrangement, Backdrop, Id, VariantState } from '../../shared/types.ts';
import type { Desk } from '../app/desk.ts';
import type { MenuLine } from '../app/menu.ts';
import { wayOf } from '../app/way.ts';
import { again } from '../panels/words.ts';
import { shown } from './chosen.ts';
import { chooseFiles } from './drops.ts';

interface Point { x: number; y: number }

/** `ids`: the chosen pictures, the one under the pointer among them. */
export function pictureMenu(desk: Desk, at: Point, ids: Id[]): void {
  const { store, menus, act } = desk;
  const { open, project } = store.get();
  if (!open) return;
  const there = ids.flatMap((id) => pictureOf(open, id) ?? []);
  if (!there.length) { menus.open(at, requestLines(desk, ids), { label: 'Ảnh đang chờ' }); return; }

  const pictures = there.map(({ variant }) => variant.id);
  const [{ item }] = there as [typeof there[number]];
  const n = pictures.length > 1 ? ` (${pictures.length})` : '';
  const off = !project?.writer;
  const are = (state: VariantState) => there.every(({ variant }) => variant.state === state);
  const isComparable = pictures.length === 2 || (!n && pictureOf(open, there[0]!.variant.parent ?? '') !== null);
  const visible = new Set(shown(store.get()).map(({ id }) => id));
  const family = n ? [] : act.family(pictures[0]!).filter((id) => visible.has(id));
  const tidy: MenuLine[] = [{ text: 'Xếp gọn', icon: 'grid', key: 'A', off, act: () => desk.canvas.arrange('tidy') }, '-'];
  const kin: MenuLine = { text: `Chọn cả nhóm nối nhau (${family.length})`, icon: 'flow', act: () => store.setView({ chosen: family }) };
  const lost = lacking(open, pictures);
  const back = lost.filter(({ missing }) => missing.original).length;
  const restore: MenuLine = {
    text: `Khôi phục ảnh${back > 1 ? ` (${back})` : ''}`, icon: 'restore', off: off || !back, ...(!back && { note: 'không khôi phục được' }), act: () => void act.restore(pictures),
  };
  menus.open(at, [
    ...(ids.length > 1 ? tidy : []),
    ...(lost.length ? [restore, '-' as const] : []),
    { text: `${are('picked') ? 'Bỏ chốt' : 'Chốt'}${n}`, icon: 'check', key: 'K', off, act: () => act.settle(pictures) },
    { text: `${are('rejected') ? 'Lấy lại' : 'Bỏ ảnh'}${n}`, icon: 'reject', key: 'X', off, act: () => act.turnDown(pictures) },
    '-',
    { text: `Vẽ lại từ ảnh này${n}`, icon: 'refresh', key: 'R', off, act: () => act.again(pictures) },
    { text: `Tạo thêm bản mới${n}`, icon: 'plus', key: 'N', off, act: () => act.more(pictures) },
    { text: `Vẽ món mới theo ảnh này${n}`, icon: 'spark', key: 'M', off, act: () => act.newLike(pictures) },
    { text: 'Lấy lại câu mô tả', icon: 'copy', key: 'L', off: Boolean(n), act: () => act.words(pictures[0]!) },
    { text: pictures.length === 2 ? 'So hai ảnh này' : 'So với ảnh gốc', icon: 'compare', key: 'V', off: !isComparable, act: () => act.compare(pictures) },
    '-',
    { text: 'Sửa ảnh', icon: 'brush', key: 'E', off: off || Boolean(n), act: () => act.edit(pictures[0]!) },
    { text: 'Cắt khung', icon: 'crop', key: 'C', off: off || Boolean(n), act: () => act.crop(pictures[0]!) },
    { text: `Dùng làm ảnh mẫu${n}`, icon: 'pencil', off, act: () => void act.asModel(pictures) },
    { text: 'Dùng làm khuôn chung', icon: 'image', off: off || Boolean(n), act: () => void act.asBase(pictures[0]!) },
    { text: `Chuyển sang món khác${n}`, icon: 'move', off, act: () => act.give(pictures) },
    ...(family.length > 1 ? [kin] : []),
    { text: 'Sửa món', icon: 'table', off: there.some((one) => one.item !== item), act: () => store.setView({ left: 'items', item: item.id }) },
    { text: `Lưu PNG${n}`, icon: 'download', off, act: () => void act.savePngs(pictures) },
  ], { label: 'Ảnh' });
}

/** Pictures that are still to come belong to a request, and only the whole of it can be asked for again or given up. */
function requestLines({ store, act }: Desk, ids: Id[]): MenuLine[] {
  const state = store.get();
  const { open, project } = state;
  const all = coming(open!);
  const requests = new Set(all.filter(({ id }) => ids.includes(id)).map(({ request }) => request.id));
  const own = askable(tally(open!), state).filter((id) => requests.has(id));
  const places = all.filter(({ request }) => requests.has(request.id)).length;
  const off = !project?.writer;
  return [
    { text: again(wayOf(state), own.length), icon: 'refresh', off: off || !own.length, act: () => void act.askAgain(own) },
    ...(all.some(({ id, failed }) => failed && id === ids[0]) ? [{ text: 'Lấy lại câu mô tả', icon: 'copy', key: 'L', off: ids.length > 1, act: () => act.words(ids[0]!) } as const] : []),
    { text: 'Bỏ chờ', icon: 'close', note: `${places} ảnh`, off, act: () => { for (const id of requests) store.stopRequest(id); } },
  ];
}

export function canvasMenu(desk: Desk, at: Point): void {
  const { store, menus } = desk;
  const now = store.get();
  const { open, view, project } = now;
  if (!open) return;
  const off = !project?.writer;
  const spot = desk.canvas.spotAt({ clientX: at.x, clientY: at.y });
  const turnedDown = open.items.reduce((sum, { variants }) => sum + variants.filter(({ state }) => state === 'rejected').length, 0);
  const unsettled = shown(now).filter(({ item, variant }) => variant?.state === 'new' && !isDone(item)).map(({ id }) => id);
  const flip = (what: 'names' | 'arrows' | 'dots' | 'rejected', words: string) =>
    ({ text: `${view[what] ? 'Ẩn' : 'Hiện'} ${words}`, act: () => store.setView({ [what]: !view[what] }) });
  // Without items there is no list yet: it is pasted first.
  const many = () => { if (open.items.length) desk.prompt.many(); else store.setView({ pasting: '' }); };
  menus.open(at, [
    { text: 'Tạo cả loạt từ danh sách', icon: 'table', off, act: many },
    { text: 'Thêm ảnh từ máy', icon: 'plus', off, act: () => chooseFiles(desk, spot) },
    '-',
    flip('names', 'tên món'), flip('arrows', 'mũi tên'), flip('dots', 'chấm nền'),
    { ...flip('rejected', view.rejected ? 'ảnh đã bỏ' : `ảnh đã bỏ (${turnedDown})`), off: !view.rejected && !turnedDown },
    { text: 'Nền xem thử…', act: () => backdropMenu(desk, at) },
    '-',
    { text: 'Chọn ảnh của món chưa chốt đủ', off: !unsettled.length, act: () => store.setView({ chosen: unsettled }) },
  ], { label: 'Canvas' });
}

const BACKDROPS: Record<Backdrop, string> = { theme: 'Theo giao diện', white: 'Trắng', grey: 'Xám', dark: 'Tối', warm: 'Gỗ ấm' };
function backdropMenu({ store, menus }: Desk, at: Point): void {
  const { backdrop } = store.get().view;
  const line = (one: Backdrop): MenuLine => ({ text: BACKDROPS[one], on: one === backdrop, act: () => store.setView({ backdrop: one }) });
  menus.open(at, (Object.keys(BACKDROPS) as Backdrop[]).map(line), { label: 'Nền xem thử' });
}

const ARRANGEMENTS: [Arrangement, string][] = [
  ['item', 'Theo món'], ['origin', 'Theo ảnh gốc'], ['tidy', 'Gọn tại chỗ'], ['grid', 'Lưới'], ['row', 'Một hàng'], ['column', 'Một cột'],
];
/** The ways to put pictures in order, under a button. */
export function arrangeMenu({ menus, canvas, store }: Desk, button: HTMLElement): void {
  const now = store.get().open?.board.order;
  const lines = ARRANGEMENTS.map(([kind, text]): MenuLine => ({ text, icon: kind === 'origin' ? 'flow' : 'grid', on: kind === now, act: () => canvas.arrange(kind) }));
  menus.open(button, [
    ...lines, '-',
    { text: 'Tự xếp mỗi khi tạo ảnh', on: now !== 'own', act: () => store.setBoard({ order: now === 'own' ? 'item' : 'own' }) },
    { text: 'Trả ảnh về chỗ trước khi tự xếp', icon: 'undo', off: !canvas.mayPutBack(), act: () => canvas.putBack() },
  ]);
}
