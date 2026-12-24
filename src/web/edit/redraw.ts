/** Asks for the chosen part of the picture to be drawn anew by the image tool. */
import type { Pixels } from '../../shared/types.ts';
import { distanceTo } from '../image/distance.ts';
import { trimmed } from '../image/frame.ts';
import { lineOf, seamOf } from '../image/graft.ts';
import { blank, crop, hasTransparency, type Box } from '../image/pixels.ts';
import { flat, sheetOf } from './letters.ts';
import type { Area, Look } from './look.ts';
import { bodyOf } from './mask.ts';
import type { Studio } from './studio.ts';

/** The prompt calls this pink by its name. On a thing that is as pink the white beside the line shows where it runs. */
const [PINK, WHITE] = [[255, 59, 107, 255], [255, 255, 255, 255]];
const NONE = 'Chưa có vùng nào. Khoanh quanh chỗ cần vẽ lại, rồi bấm lại nút này.';
/** So far a part goes on behind the border, as a share of the longest side of the picture. */
const BEYOND = 0.25;
const GONE = 'Vùng khoanh nằm ngoài hình. Khoanh lại chỗ cần vẽ, rồi bấm lại nút này.';
const CHANGED = 'Ảnh hoặc vùng khoanh vừa được sửa thêm nên chưa nhờ vẽ lại. Bấm lại nút này khi sửa xong.';

/** A picture and which of its pixels belong to the part that shall be drawn anew: 1 for each that does. */
export interface Asked { picture: Pixels; part: Uint8Array }

/** Outlines the area on a copy of the picture, keeps both, and goes on in the box at the bottom, where the person says what shall be there. */
export async function askForArea({ desk, picture: opened, work, table, made, say, close }: Studio): Promise<void> {
  const look = work.now();
  const dialog = table.el.closest('dialog')!;
  if (!look.area) { say(NONE); return; }
  // What was done to the picture so far becomes a version of its own, and it is that one of which a part is drawn anew.
  const isOther = work.isChanged();
  const asked = isOther ? asSaved(look) : { picture: look.picture, part: partOf(look.area) };
  if (!asked?.part.includes(1)) { say(GONE); return; }
  say('Đang chuẩn bị ảnh có vùng khoanh');
  const { store, prompt } = desk;
  const { outlined, inside } = outline(asked);
  /** The person may go on while the pictures are written. What they do then is lost with the window, and is no part of what was prepared. */
  const isStill = () => { if (dialog.open && work.now() !== look) say(CHANGED); return dialog.open && work.now() === look; };
  const file = await store.keepArea(outlined, inside);
  if (!isStill()) return;
  const picture = isOther ? await store.addTouchedUp(opened, asked.picture, false) : opened;
  if (!isStill()) { if (isOther) made(picture); return; }
  // A window that closes gives the keyboard back to the canvas. The box takes it after that.
  dialog.addEventListener('close', () => prompt.openFor({ picture, file }), { once: true });
  close();
}

/** Every pixel that belongs to the area by half or more. What the wand left out inside of it, like the stitches on a bow, belongs to it as well. */
export const partOf = ({ mask }: Pick<Area, 'mask'>): Uint8Array => Uint8Array.from(bodyOf(mask).data, (share) => (share > 127 ? 1 : 0));

/**
 * The look as it will be when it is saved: with its letters in it, and trimmed. Null when nothing is left of it. `lay` puts the letters in, `sheet` says
 * how large the picture is with them.
 */
export function asSaved(look: Look, lay = flat, sheet = sheetOf): Asked | null {
  const whole = lay(look);
  const box = trimmed(whole);
  if (!box) return null;
  // Letters that reach over an edge make room there: the picture begins farther in.
  const { left, top } = sheet(look);
  const own = { left: box.left + left, top: box.top + top, right: box.right + left, bottom: box.bottom + top };
  return { picture: crop(whole, box), part: framed(partOf(look.area!), look.picture, own) };
}
/** What of the part is in this frame, which can be larger than the picture. */
function framed(part: Uint8Array, { width, height }: Pixels, { left, top, right, bottom }: Box): Uint8Array {
  const made = new Uint8Array((right - left) * (bottom - top));
  for (let y = Math.max(0, top); y < Math.min(height, bottom); y++) {
    for (let x = Math.max(0, left); x < Math.min(width, right); x++) made[(y - top) * (right - left) + x - left] = part[y * width + x]!;
  }
  return made;
}

/**
 * A copy of the picture with a line around the part, and the part alone. Between the line and what was chosen lies the seam where old and new run into
 * each other, and it counts as part. Where the line would leave the picture, both copies get the same room on all sides.
 *
 * A picture ends where its item does. So a part that reaches the border goes on behind it: there is the place for a hat, or for a longer handle.
 */
export function outline({ picture, part }: Asked): { outlined: Pixels; inside: Pixels } {
  const longest = Math.max(picture.width, picture.height);
  const [seam, line] = [seamOf(longest), lineOf(longest)];
  const rim = Math.ceil(line / 3);
  const beyond = isNearBorder(part, picture, seam) && hasTransparency(picture) ? Math.round(longest * BEYOND) : 0;
  const room = isNearBorder(part, picture, seam + line + rim) ? beyond + seam + line + rim + 1 : 0;
  const frame = { left: -room, top: -room, right: picture.width + room, bottom: picture.height + room };
  const outlined = crop(picture, frame);
  const { width, height } = outlined;
  const away = distanceTo(framed(part, picture, frame), width, height);
  const whole = away.map((far) => (far <= seam ? 1 : 0));
  if (beyond) goOn(whole, { width, height }, room, beyond);
  const inside = blank(width, height);
  const from = distanceTo(Uint8Array.from(whole), width, height);
  const deep = distanceTo(Uint8Array.from(whole, (has) => 1 - has), width, height);
  for (let n = 0; n < from.length; n++) {
    if (whole[n]) inside.data[n * 4 + 3] = 255;
    if (from[n]! > 0 && from[n]! <= line) outlined.data.set(PINK, n * 4);
    else if (from[n]! <= line + rim && deep[n]! <= rim) outlined.data.set(WHITE, n * 4);
  }
  return { outlined, inside };
}
/** In the `room` around the picture the part gets every pixel that is at most so many px away from it, and nearer to it than to the rest of the picture. */
function goOn(whole: Float32Array, { width, height }: Pick<Pixels, 'width' | 'height'>, room: number, beyond: number): void {
  const isOn = (n: number) => {
    const [x, y] = [n % width, Math.floor(n / width)];
    return x >= room && y >= room && x < width - room && y < height - room;
  };
  const farFrom = (is: number) => distanceTo(Uint8Array.from(whole, (has, n) => (has === is && isOn(n) ? 1 : 0)), width, height);
  const [mine, others] = [farFrom(1), farFrom(0)];
  for (let n = 0; n < whole.length; n++) if (!isOn(n) && mine[n]! <= beyond && mine[n]! < others[n]!) whole[n] = 1;
}
/** Some of the part is no more than so many px away from the border. */
function isNearBorder(part: Uint8Array, { width, height }: Pixels, most: number): boolean {
  for (let y = 0, i = 0; y < height; y++) {
    const isRow = y <= most || height - 1 - y <= most;
    for (let x = 0; x < width; x++, i++) if (part[i] && (isRow || x <= most || width - 1 - x <= most)) return true;
  }
  return false;
}
