/** Runs beside the page: opens pictures, hands them to the pure functions, writes PNG files. One call after another. */
import type { Cut, Pictures } from '../../shared/types.ts';
import { planContact } from './contact.ts';
import { framed, tidy } from './frame.ts';
import { graft } from './graft.ts';
import { markOf } from './mark.ts';
import type { Words } from './overview.ts';
import { layOver, place, planOverview } from './overview.ts';
import type { Pixels } from './pixels.ts';
import { blank, bounds, crop } from './pixels.ts';
import { encodePng } from './png.ts';
import { fit, resize } from './resize.ts';
import { takeApart } from './takein.ts';

export interface Call { id: number; name: keyof Pictures; args: unknown[] }
export interface Answer { id: number; value?: unknown; error?: string }

/** Longest side of a picture that is opened or made. */
const LARGEST = 8192;
const THUMB = 256;
/** Longest side of what is left of a picture without its empty border. Below that nobody can see what it is, and an image tool can learn nothing from it. */
const TOO_SMALL = 48;
const PAPER = '#f4f3ef';
const TITLE_INK = '#2b2926';
const LABEL_INK = '#57534e';

/** Something the person can do something about. The message is the sentence they read. */
class PictureError extends Error {}

const work: Pictures = {
  async takeIn(picture, columns, rows, used) {
    const { cuts, transparent, doubts } = takeApart(await decode(picture), columns, rows, used);
    const made: (Cut | null)[] = [];
    for (const cut of cuts) made.push(cut && (await asCut(cut)));
    return { cuts: made, transparent, check: doubts.length > 0 };
  },
  async normalise(picture, longest) {
    const cut = tidy(await decode(picture), longest);
    if (!cut) throw new PictureError('Ảnh này trống, không có gì để dùng.');
    return asCut(cut);
  },
  open: decode,
  async cut(picture, frame) {
    const part = crop(await decode(picture), frame);
    if (!bounds(part)) throw new PictureError('Trong khung cắt không có gì. Kéo khung vào chỗ có hình rồi cắt lại.');
    return asCut(part);
  },
  async finish(picture, whole) {
    const cut = whole ? picture : tidy(picture, LARGEST);
    if (!cut) throw new PictureError('Ảnh đã xoá hết, không còn gì để lưu.');
    return asCut(cut);
  },
  async graft(original, came, inside) {
    const made = graft(await decode(original), await decode(came), await decode(inside));
    return made && asCut(made);
  },
  async exportPicture(png, options) {
    if (options.size && options.size > LARGEST) throw new PictureError(`Cỡ ${options.size} px lớn quá, tối đa ${LARGEST} px.`);
    return asPng(framed(await decode(png), options));
  },
  async overview(entries, title) {
    const plan = planOverview(entries, title, measure);
    const sheet = paper(plan.width, plan.height);
    for (const [n, { png }] of entries.entries()) {
      const picture = await decode(png);
      const { left, top, width, height } = place(picture, plan.spots[n]!);
      layOver(sheet, resize(picture, width, height), left, top);
    }
    write(sheet, plan.title, TITLE_INK);
    for (const label of plan.labels) write(sheet, label, LABEL_INK);
    return asPng(sheet);
  },
  async sample(picture, longest) {
    const cut = tidy(await decode(picture), longest);
    return cut && Math.max(cut.width, cut.height) >= TOO_SMALL ? { png: await asPng(cut), mark: markOf(cut) } : null;
  },
  async contact(pictures) {
    const small: Pixels[] = [];
    // One after the other: thirty whole pictures at once would fill the memory.
    for (const one of pictures) { const picture = await decode(one); const { width, height } = fit(picture.width, picture.height, THUMB); small.push(resize(picture, width, height)); }
    const plan = planContact(small);
    const sheet = paper(plan.width, plan.height);
    for (const [n, one] of small.entries()) { const { left, top, width, height } = plan.spots[n]!; layOver(sheet, resize(one, width, height), left, top); }
    for (const number of plan.numbers) write(sheet, number, TITLE_INK);
    return asPng(sheet);
  },
};

// ---------------------------------------------------------------- files

async function decode(picture: Blob): Promise<Pixels> {
  const told = await sizeInPng(picture);
  if (told) refuseLarge(told.width, told.height);
  // Without these options the browser multiplies colours with alpha and bends them to a colour profile.
  const bitmap = await createImageBitmap(picture, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).catch(() => {
    throw new PictureError('File này không phải ảnh, hoặc đã hỏng. Hãy dùng ảnh PNG, JPG hoặc WebP.');
  });
  try {
    refuseLarge(bitmap.width, bitmap.height);
    return read(bitmap);
  } finally { bitmap.close(); }
}

/** A PNG tells its size in the first bytes, so a huge one is refused before it fills the memory. */
async function sizeInPng(picture: Blob): Promise<{ width: number; height: number } | null> {
  const start = new DataView(await picture.slice(0, 24).arrayBuffer());
  return start.byteLength === 24 && start.getUint32(0) === 0x89504e47 ? { width: start.getUint32(16), height: start.getUint32(20) } : null;
}

function refuseLarge(width: number, height: number): void {
  if (Math.max(width, height) <= LARGEST) return;
  throw new PictureError(`Ảnh ${width} × ${height} px lớn quá, mỗi cạnh tối đa ${LARGEST} px. Hãy thu nhỏ ảnh rồi thử lại.`);
}

/** A canvas is the only way to the pixels. With 16 bits per colour it gives them back exactly, also where they are nearly see-through. */
function read(bitmap: ImageBitmap): Pixels {
  const { width, height } = bitmap;
  const picture = blank(width, height);
  const strip = Math.min(256, height);
  const context = canvas(width, strip, { colorType: 'float16' });
  for (let top = 0; top < height; top += strip) {
    context.clearRect(0, 0, width, strip);
    context.drawImage(bitmap, 0, -top);
    picture.data.set(context.getImageData(0, 0, width, Math.min(strip, height - top)).data, top * width * 4);
  }
  return picture;
}

async function asPng(picture: Pixels): Promise<Blob> { return new Blob([await encodePng(picture)], { type: 'image/png' }); }

async function asCut(picture: Pixels): Promise<Cut> {
  const { width, height } = picture;
  const small = fit(width, height, THUMB);
  return { png: await asPng(picture), thumb: await asPng(resize(picture, small.width, small.height)), width, height };
}

// ---------------------------------------------------------------- letters

function canvas(width: number, height: number, options: object = {}): OffscreenCanvasRenderingContext2D {
  const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true, ...options });
  if (!context) throw new Error(`no canvas of ${width} x ${height}`);
  return context;
}

const ruler = canvas(1, 1);
const font = (size: number, bold: boolean) => `${bold ? 600 : 400} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
function measure(text: string, size: number, bold: boolean): number { ruler.font = font(size, bold); return ruler.measureText(text).width; }

function paper(width: number, height: number): Pixels {
  ruler.fillStyle = PAPER;
  ruler.fillRect(0, 0, 1, 1);
  const sheet = blank(width, height);
  new Uint32Array(sheet.data.buffer).fill(new Uint32Array(ruler.getImageData(0, 0, 1, 1).data.buffer)[0]!);
  return sheet;
}

function write(sheet: Pixels, { text, size, bold, left, top }: Words, ink: string): void {
  // Room on all sides: letters lean out of their box, and Vietnamese ones carry marks above and below.
  const room = Math.ceil(size / 2);
  const context = canvas(Math.ceil(measure(text, size, bold)) + 2 * room, 2 * size);
  context.font = font(size, bold);
  context.fillStyle = ink;
  context.fillText(text, room, Math.round(1.35 * size));
  const { width, height } = context.canvas;
  layOver(sheet, { data: context.getImageData(0, 0, width, height).data, width, height }, left - room, top - Math.round(0.25 * size));
}

// ---------------------------------------------------------------- calls

let queue = Promise.resolve();
self.onmessage = ({ data: { id, name, args } }: MessageEvent<Call>) => {
  queue = queue.then(async () => {
    const answer: Answer = { id };
    try {
      answer.value = await (work[name] as (...args: unknown[]) => Promise<unknown>)(...args);
    } catch (error) {
      if (error instanceof PictureError) answer.error = error.message;
      else { console.error(error); answer.error = 'Không xử lý được ảnh này. Hãy thử lại, nếu vẫn không được thì dùng ảnh khác.'; }
    }
    // The pixels of a picture move over, they are not copied.
    const { data } = name === 'open' && !answer.error ? answer.value as Pixels : {};
    self.postMessage(answer, { transfer: data ? [data.buffer] : [] });
  });
};
