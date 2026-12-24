/** What was made of the picture leaves the window: as a new version of it. Where the picture or the whole board is gone by then there are other ways out. */
import { called } from '../../core/board.ts';
import { pictureOf } from '../../core/request.ts';
import type { Id, Store } from '../../shared/types.ts';
import { refusal } from '../app/state.ts';
import { encodePng } from '../image/png.ts';
import { flat } from './letters.ts';
import type { Studio } from './studio.ts';

const GONE = 'Board này không còn mở được, có thể vừa bị xoá ở nơi khác.';

/** How a sentence calls a version that was just made. */
export function newVersion({ get }: Store, id: Id): string {
  const { open } = get();
  const found = open && pictureOf(open, id);
  return found ? `bản ${found.item.variants.indexOf(found.variant) + 1} của ${called(open, found.item)}` : 'bản mới';
}

export async function save({ desk: { store, canvas }, picture, work, close }: Studio): Promise<void> {
  const { open } = store.get();
  if (!open) throw refusal(GONE);
  const wasSettled = pictureOf(open, picture)?.variant.state === 'picked';
  const id = await store.addTouchedUp(picture, flat(work.now()), true);
  close();
  store.setView({ chosen: [id] });
  canvas.reveal([picture, id]);
  store.notify('done', `Đã lưu thành ${newVersion(store, id)}. ${wasSettled ? 'Bản này được chốt thay ảnh gốc.' : 'Ảnh gốc giữ nguyên.'}`, { undoes: true });
}

/** Where the picture was when the window opened. `name`: of its item. */
export interface Home { slug: string; itemId: Id; name: string }

/** What can still be done with the work when it can be no version of its picture any more. Null: it can, or nothing can be saved from here for now. */
export function otherWay({ desk: { store, act }, picture }: Studio, { slug, itemId, name }: Home): { label: string; save(studio: Studio): Promise<void> } | null {
  const { open, project } = store.get();
  if (!project?.writer || (open && pictureOf(open, picture))) return null;
  if (!open) return { label: 'Lưu thành file PNG', async save({ work, close }) { await act.saveFile(slug, name, flat(work.now())); close(); } };
  const item = open.items.find(({ id }) => id === itemId);
  return { label: item ? `Lưu vào ${called(open, item)}` : 'Lưu thành món mới', save: (studio) => bringTo(studio, item?.id ?? null, name) };
}

/** As another picture of this item. Null: as an item of its own, called like the one that is gone. */
async function bringTo({ desk: { store, canvas }, work, close }: Studio, itemId: Id | null, name: string): Promise<void> {
  const all = () => store.get().open?.items.flatMap(({ variants }) => variants.map(({ id }) => id)) ?? [];
  const before = new Set(all());
  await store.dropPictures(itemId, [new File([await encodePng(flat(work.now()))], `${name}.png`, { type: 'image/png' })]);
  const made = all().find((id) => !before.has(id));
  if (!made) throw refusal('Board chưa nhận được ảnh này.');
  close();
  store.setView({ chosen: [made] });
  canvas.reveal([made]);
}
