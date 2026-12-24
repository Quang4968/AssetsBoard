/** A picture in memory. Everything that works on it is a pure function, so tests run without a browser. */

/** Four bytes per pixel: red, green, blue, alpha. Colours are not multiplied with alpha. */
export interface Pixels { data: Uint8ClampedArray; width: number; height: number }

/** `right` and `bottom` are the first column and row outside. */
export interface Box { left: number; top: number; right: number; bottom: number }

/** Alpha up to here is nothing: image tools leave a haze of 1 to 2 on an empty background and up to 4 around an item. */
export const HAZE = 4;

export function blank(width: number, height: number): Pixels { return { data: new Uint8ClampedArray(width * height * 4), width, height }; }

/** True when the background is see-through: half of the outermost pixels are empty, or a fair part of a picture that an item fills to all sides. */
export function hasTransparency({ data, width, height }: Pixels): boolean {
  let empty = 0;
  let edge = 0;
  for (let y = 0, i = 3; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      if (data[i]! > HAZE) continue;
      empty++;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) edge++;
    }
  }
  return edge > width + height - 2 || empty > width * height * 0.02;
}

/** The box around everything that can be seen. Pixels with fewer than `company` visible neighbours are dirt and do not count. */
export function bounds(picture: Pixels, company = 2): Box | null {
  const { data, width, height } = picture;
  const seen = (x: number, y: number) => (x >= 0 && x < width && y >= 0 && y < height && data[(y * width + x) * 4 + 3]! > HAZE ? 1 : 0);
  const box = { left: width, top: height, right: 0, bottom: 0 };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Inside the box already found nothing can change.
      if (x >= box.left && x < box.right - 1 && y < box.bottom) { x = box.right - 2; continue; }
      if (!seen(x, y)) continue;
      const row = (v: number) => seen(x - 1, v) + seen(x, v) + seen(x + 1, v);
      if (row(y - 1) + row(y) + row(y + 1) - 1 < company) continue;
      box.left = Math.min(box.left, x); box.right = Math.max(box.right, x + 1); box.top = Math.min(box.top, y); box.bottom = y + 1;
    }
  }
  if (box.right) return box;
  return company ? bounds(picture, 0) : null;
}

/** Copies a box out of a picture. What lies outside the picture, or what `keep` refuses, stays empty. */
export function crop(picture: Pixels, box: Box, keep?: (pixel: number) => boolean): Pixels {
  const cut = blank(box.right - box.left, box.bottom - box.top);
  const from = new Uint32Array(picture.data.buffer, picture.data.byteOffset, picture.width * picture.height);
  const to = new Uint32Array(cut.data.buffer);
  const right = Math.min(box.right, picture.width);
  for (let y = Math.max(box.top, 0); y < Math.min(box.bottom, picture.height); y++) {
    for (let x = Math.max(box.left, 0); x < right; x++) {
      const pixel = y * picture.width + x;
      if (!keep || keep(pixel)) to[(y - box.top) * cut.width + x - box.left] = from[pixel]!;
    }
  }
  return cut;
}

/** The box around two boxes. */
export function join(a: Box, b: Box): Box {
  return { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) };
}

/** One empty pixel on every side keeps the edge smooth when the picture is scaled later. */
export function withAir({ left, top, right, bottom }: Box): Box { return { left: left - 1, top: top - 1, right: right + 1, bottom: bottom + 1 }; }
