/** A part of the picture that is moved: lifted off once, and laid down anew from what was lifted however often it is moved, turned or scaled. */
import type { Frame, Pixels } from '../../shared/types.ts';
import { bounds, crop } from '../image/pixels.ts';
import { lay } from './lay.ts';
import { laterSource, type Look, type Mask, type Piece } from './look.ts';
import { bodyOf, boxOf, withRim } from './mask.ts';
import { room, UPRIGHT, warp, type Part, type Pose, type Size } from './warp.ts';

/** Takes the chosen part off the picture, or a copy of it. Null when there is nothing in it. */
export function lift({ picture, area }: Pick<Look, 'picture' | 'area'>, isCopy = false): Piece | null {
  // What lies in the holes of a wand's area goes along, see flood.ts, and so does the rim it stopped short of: a thin line would stay where the part was.
  const mask = area && withRim(area.mask, bodyOf(area.mask), 2);
  const box = mask && boxOf(mask);
  if (!box) return null;
  // One empty pixel on every side keeps its edge soft.
  const [left, top, width, height] = [box.left - 1, box.top - 1, box.right - box.left + 2, box.bottom - box.top + 2];
  const part = crop(picture, { left, top, right: left + width, bottom: top + height });
  const cover: Mask = { data: new Uint8ClampedArray(width * height), width, height };
  for (let y = box.top; y < box.bottom; y++) cover.data.set(mask.data.subarray(y * mask.width + box.left, y * mask.width + box.right), (y - top) * width + 1);
  const ground = isCopy ? picture : { ...picture, data: picture.data.slice() };
  let isEmpty = true;
  for (let i = 0; i < cover.data.length; i++) {
    const alpha = part.data[i * 4 + 3]!;
    const taken = Math.round((alpha * cover.data[i]!) / 255);
    part.data[i * 4 + 3] = taken;
    if (!taken) continue;
    isEmpty = false;
    if (!isCopy) ground.data[((top + Math.floor(i / width)) * picture.width + left + (i % width)) * 4 + 3] = alpha - taken;
  }
  return isEmpty ? null : { ...UPRIGHT, picture: part, mask: cover, ground, isCopy, middle: { x: left + width / 2, y: top + height / 2 }, dx: 0, dy: 0 };
}

/** A part in its pose. `sheet`: what it would fill as a whole, `frame`: how much of that was drawn. */
interface Drawn { pose: Pose; sheet: Size; frame: Frame; part: Part }
/** As they were drawn last: while a part is only carried around it stays the same. */
const drawn = new WeakMap<Pixels, Drawn>();
const wholeOf = ({ width, height }: Size): Frame => ({ left: 0, top: 0, right: width, bottom: height });
/** What lies in both. Empty when there is nothing. */
function common(a: Frame, b: Frame): Frame {
  const [left, top] = [Math.max(a.left, b.left), Math.max(a.top, b.top)];
  return { left, top, right: Math.max(left, Math.min(a.right, b.right)), bottom: Math.max(top, Math.min(a.bottom, b.bottom)) };
}

/** `needed`: how much of its sheet will be looked at. A part that was made larger lies outside of the picture for the most, and drawing all of it takes a while. */
function inPose({ picture, mask, scale, turn, isFlippedX, isFlippedY }: Piece, needed: (sheet: Size) => Frame): Drawn {
  const pose: Pose = { scale, turn, isFlippedX, isFlippedY };
  const known = drawn.get(picture);
  const old = known && (Object.keys(pose) as (keyof Pose)[]).every((name) => known.pose[name] === pose[name]) ? known : null;
  const { width, height } = room(picture, pose);
  // As even or odd as before: then its corner lies on a whole pixel.
  const sheet = { width: width + ((width + picture.width) % 2), height: height + ((height + picture.height) % 2) };
  const need = needed(sheet);
  const isIn = ({ left, top, right, bottom }: Frame) => need.left >= left && need.top >= top && need.right <= right && need.bottom <= bottom;
  if (old && (need.left === need.right || need.top === need.bottom || isIn(old.frame))) return old;
  // It has this pose for the second time, so now it is carried, and every part of it may come into sight.
  const frame = old ? wholeOf(sheet) : need;
  const made = { pose, sheet, frame, part: warp({ picture, mask }, pose, sheet, frame) };
  drawn.set(picture, made);
  return made;
}

/** The picture with the part where it is now, and the area that went along with it. */
export function laid(piece: Piece): Pick<Look, 'picture' | 'area' | 'piece'> {
  const { ground, middle, dx, dy, isCopy } = piece;
  const { width, height } = ground;
  const cornerOf = (size: Size) => ({ left: middle.x - size.width / 2, top: middle.y - size.height / 2 });
  /** The picture as the sheet of the part has it. */
  const onSheet = (sheet: Size): Frame => { const { left, top } = cornerOf(sheet); return { left: -left - dx, top: -top - dy, right: width - left - dx, bottom: height - top - dy }; };
  const { part, sheet, frame } = inPose(piece, (whole) => common(wholeOf(whole), onSheet(whole)));
  const [left, top] = [frame.left - onSheet(sheet).left, frame.top - onSheet(sheet).top];
  const picture = { data: ground.data.slice(), width, height };
  lay(picture, part, left, top, isCopy ? null : { mask: piece.mask, ...cornerOf(piece.mask) });

  const mask: Mask = { data: new Uint8ClampedArray(width * height), width, height };
  const [from, to] = [Math.max(0, -left), Math.min(part.picture.width, width - left)];
  for (let y = Math.max(0, -top); from < to && y < Math.min(part.picture.height, height - top); y++) {
    mask.data.set(part.mask!.data.subarray(y * part.picture.width + from, y * part.picture.width + to), (top + y) * width + left + from);
  }
  return { picture, area: { mask, seeds: [], before: null }, piece };
}

/** No side of a picture gets longer than this to make room. */
const LONGEST = 2048;
/**
 * Room for a part that lies over the edge of the picture, where it would be cut off. As much on both sides: so nothing moves away under the hand.
 * What nobody needs of it goes when the picture is saved. Null: there is room for all of it.
 */
export function widened({ words, sources, piece }: Look): Partial<Look> | null {
  const part = piece && inPose(piece, wholeOf).part.picture;
  const box = part && bounds(part, 0);
  if (!box) return null;
  const { ground, middle, dx, dy } = piece;
  const over = (from: number, to: number, side: number) => Math.min(Math.max(0, -from, to - side), Math.max(0, Math.floor((LONGEST - side) / 2)));
  const [left, top] = [middle.x - part.width / 2 + dx, middle.y - part.height / 2 + dy];
  const [x, y] = [over(left + box.left, left + box.right, ground.width), over(top + box.top, top + box.bottom, ground.height)];
  if (!x && !y) return null;
  const frame = { left: -x, top: -y, right: ground.width + x, bottom: ground.height + y };
  return {
    ...laid({ ...piece, ground: crop(ground, frame), middle: { x: middle.x + x, y: middle.y + y } }),
    words: words.map((line) => ({ ...line, x: line.x + x, y: line.y + y })),
    sources: sources.map((one) => laterSource(one.name, () => crop(one.picture, frame))),
  };
}
