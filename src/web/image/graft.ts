/**
 * Puts the part of a picture that was drawn anew into the old one. The image tool redraws all of it a little: here everything but that part stays as it
 * was.
 */
import { compare, type Tone } from './alike.ts';
import { bent } from './bend.ts';
import { distanceTo } from './distance.ts';
import { findBend } from './follow.ts';
import { findLie } from './lie.ts';
import type { Pixels } from './pixels.ts';
import { bounds, crop, HAZE, join, withAir, type Box } from './pixels.ts';
import { placed } from './resize.ts';

/** On a picture with this longest side: how wide the line around the part is, and the seam just inside of it, where old and new run into each other. */
export const lineOf = (longest: number): number => Math.max(3, Math.round(longest * 0.007));
export const seamOf = (longest: number): number => Math.max(4, Math.round(longest * 0.012));
/** This share of the seam, beside the line, stays old: a tool that draws the line as well does not keep to it to the pixel. */
const OLD = 0.35;

/**
 * Up to here both show the same thing, see `compare`: on the whole, and near the part, where they have to meet. Turned by 3 degrees, bent by 2% or with
 * colours 14% off a picture has at most 0.002 near the part once it was followed. In other versions of the same thing a seam is seen from 0.005 on, and
 * other things have at least 0.015. What the tool changed far away is not taken over, so on the whole both may differ more.
 */
const [OFF, OFF_NEAR] = [0.02, 0.0045];
/** What lies near the part has most to say, there both have to meet. What is far away has this much, and near is this share of the longest side. */
const [FAR, NEAR] = [0.15, 0.15];

/**
 * `came`: the new picture, as large and wherever it was drawn. `inside`: solid where the part is, with the old picture in its middle. Outside of the part
 * the result is the same as the old one, byte for byte, and as large, but for what was drawn beyond a border at which the part goes on. The new one
 * itself when the part is all of the item. Null when it does not show the same thing around the part.
 */
export function graft(old: Pixels, came: Pixels, inside: Pixels): Pixels | null {
  const { width, height } = inside;
  const room = (width - old.width) / 2;
  // They have the same room on all sides, or belong to different pictures.
  if (room < 0 || room % 1 || height !== old.height + 2 * room) return null;
  const own: Box = { left: room, top: room, right: room + old.width, bottom: room + old.height };
  const from = crop(old, { left: -room, top: -room, right: old.width + room, bottom: old.height + room });
  const longest = Math.max(old.width, old.height);
  const part = new Uint8Array(width * height).map((_, n) => (inside.data[n * 4 + 3]! > 127 ? 1 : 0));
  if (!part.includes(1)) return null;
  const away = distanceTo(part, width, height);
  // Where the line was drawn nobody is asked: the tool may have drawn it as well.
  const line = 2 * lineOf(longest);
  const says = away.map((far) => (far <= line ? 0 : FAR + (1 - FAR) * Math.exp(-((far / (NEAR * longest)) ** 2))));
  // All of the item was outlined: there is nothing that has to stay, and nothing to go by.
  if (!says.some((counts, n) => counts > 0 && from.data[n * 4 + 3]! > HAZE)) return came;
  const lie = findLie(from, came, says);
  if (!lie) return null;
  const flat = placed(came, lie, width, height);
  const made = bent(flat, findBend(from, flat, says));
  const alike = compare(from, made, says);
  if (!alike || alike.off > OFF || alike.offNear > OFF_NEAR) return null;
  return grown(laidIn(from, made, part, alike.tone), own);
}

/** The frame the old picture had, or a larger one where something was drawn beyond it. */
function grown(picture: Pixels, own: Box): Pixels {
  const { width } = picture;
  const beyond = crop(picture, { left: 0, top: 0, right: width, bottom: picture.height }, (n) => {
    const [x, y] = [n % width, Math.floor(n / width)];
    return x < own.left || x >= own.right || y < own.top || y >= own.bottom;
  });
  const more = bounds(beyond);
  return crop(picture, more ? join(own, withAir(more)) : own);
}

/** The new picture where the part is, in the tone of the old one, and between both a seam that goes softly from one to the other. */
function laidIn(old: Pixels, made: Pixels, part: Uint8Array, tone: Tone): Pixels {
  const { width, height } = old;
  const seam = seamOf(Math.max(width, height));
  const deep = distanceTo(part.map((is) => 1 - is), width, height);
  const data = old.data.slice();
  for (let n = 0, i = 0; n < part.length; n++, i += 4) {
    if (!part[n]) continue;
    const way = Math.min(1, (deep[n]! / (seam + 1) - OLD) / (1 - OLD));
    if (way <= 0) continue;
    const share = way * way * (3 - 2 * way);
    const [from, to] = [old.data[i + 3]! * (1 - share), made.data[i + 3]! * share];
    const alpha = from + to;
    for (let c = 0; c < 3; c++) data[i + c] = alpha ? (old.data[i + c]! * from + (made.data[i + c]! * tone[c]![0] + tone[c]![1]) * to) / alpha : 0;
    data[i + 3] = alpha;
  }
  return { data, width, height };
}
