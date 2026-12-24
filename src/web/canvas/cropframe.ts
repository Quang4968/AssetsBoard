/** The frame around the part of a picture that shall be cut out. Numbers only, all in whole px of the file. */
import type { Box, Size } from '../../core/box.ts';
import { PAD } from '../../core/places.ts';
import type { Frame, Spot } from '../../shared/types.ts';

type Way = -1 | 0 | 1;
/** What a hand takes hold of: the left side is -1 and the right one 1, the upper one -1 and the lower one 1. A corner is two of them, the whole frame none. */
export type Grip = readonly [across: Way, down: Way];

export interface Pull {
  grip: Grip;
  /** How far the hand went from where it took hold. */
  by: Spot;
  /** Two sides that have the shape to keep. Null: any shape. */
  shape: Size | null;
  /** The middle stays where it is, in place of the other side. */
  isCentred: boolean;
}

/** No part is smaller than this, unless the picture is. */
const LEAST = 8;
/** It begins so far inside of every side of the picture. */
const INSIDE = 0.1;

const between = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value));
const leastOf = ({ w, h }: Size): Size => ({ w: Math.min(LEAST, w), h: Math.min(LEAST, h) });
const framed = (left: number, top: number, { w, h }: Size): Frame => ({ left, top, right: left + w, bottom: top + h });
export const sizeOf = ({ left, top, right, bottom }: Frame): Size => ({ w: right - left, h: bottom - top });
/** Nothing would be cut off. */
export const isWhole = (frame: Frame, { w, h }: Size): boolean => frame.right - frame.left === w && frame.bottom - frame.top === h;

export function firstFrame({ w, h }: Size): Frame {
  const inside = (side: number) => between(Math.round(side * INSIDE), 0, Math.max(0, Math.floor((side - LEAST) / 2)));
  const [x, y] = [inside(w), inside(h)];
  return { left: x, top: y, right: w - x, bottom: h - y };
}

/** The whole frame goes elsewhere, as far as the picture reaches. */
export function moved(frame: Frame, [x, y]: Spot, picture: Size): Frame {
  const size = sizeOf(frame);
  return framed(between(frame.left + Math.round(x), 0, picture.w - size.w), between(frame.top + Math.round(y), 0, picture.h - size.h), size);
}

/** A side or a corner goes elsewhere. */
export function pulled(frame: Frame, { grip: [across, down], by, shape, isCentred }: Pull, picture: Size): Frame {
  const [x, y] = [Math.round(by[0]), Math.round(by[1])];
  if (!x && !y) return frame;
  const { left, top, right, bottom } = frame;
  const { w, h } = sizeOf(frame);
  const twice = isCentred ? 2 : 1;
  const wish = { w: w + across * twice * x, h: h + down * twice * y };
  const [least, most] = [leastOf(picture), { w: room(left, right, isCentred, across, picture.w), h: room(top, bottom, isCentred, down, picture.h) }];
  // A corner with a shape to keep goes as far as the hand did both ways.
  const size = shape ? inShape(Math.max(across && wish.w, down && (wish.h * shape.w) / shape.h), shape, least, most)
    : { w: between(wish.w, least.w, most.w), h: between(wish.h, least.h, most.h) };
  return framed(laid(left, right, isCentred ? 0 : across, size.w, picture.w), laid(top, bottom, isCentred ? 0 : down, size.h, picture.h), size);
}

/** Another shape in the same place, about as large as before. */
export function shaped(frame: Frame, shape: Size, picture: Size): Frame {
  const { w, h } = sizeOf(frame);
  const size = inShape(Math.round(Math.sqrt((w * h * shape.w) / shape.h)), shape, leastOf(picture), picture);
  return framed(laid(frame.left, frame.right, 0, size.w, picture.w), laid(frame.top, frame.bottom, 0, size.h, picture.h), size);
}

/** How long a side can get: to the edge of the picture one way, or both ways from the middle. A side that only follows another one can make way. */
function room(from: number, to: number, isCentred: boolean, way: Way, all: number): number {
  if (isCentred) return Math.min(from + to, 2 * all - from - to);
  return way > 0 ? all - from : way < 0 ? to : all;
}

/** Where a side begins that gets another length. `way`: the end that is pulled at. With none it stays around its middle, as far as the picture allows. */
function laid(from: number, to: number, way: Way, length: number, all: number): number {
  return way > 0 ? from : way < 0 ? to - length : between(Math.round((from + to - length) / 2), 0, all - length);
}

/** About so wide, in whole px and as near to the shape as they allow. */
function inShape(wide: number, { w, h }: Size, least: Size, most: Size): Size {
  const real = between(wide, Math.max(least.w, (least.h * w) / h), Math.min(most.w, (most.h * w) / h));
  return { w: Math.max(1, Math.round(real)), h: Math.max(1, Math.round((real * h) / w)) };
}

/** Where the picture itself lies on the canvas: whole and in the middle of its tile, as the browser fits it in there. */
export function pictureIn({ x, y, w, h }: Box, picture: Size): Box {
  const scale = Math.min((w - 2 * PAD) / picture.w, (h - 2 * PAD) / picture.h);
  const own = { w: picture.w * scale, h: picture.h * scale };
  return { x: x + (w - own.w) / 2, y: y + (h - own.h) / 2, ...own };
}
