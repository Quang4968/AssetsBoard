/** The real store on a project in memory, with drawn pictures and an agent that answers: for looking at the screens alone. Not part of the product. */
import { newLetters } from '../../src/core/ids.ts';
import type { Id, Item, Keyed, Local, Painter, Request, ServerEvent, Shot, Store, Update, Variant } from '../../src/shared/types.ts';
import { createStore } from '../../src/web/app/store.ts';
import { insideOf } from '../../src/core/ids.ts';
import type { Host } from '../../src/shared/types.ts';
import { createPictures } from '../../src/web/image/pictures.ts';
import { item, local, lore, painter, request, shot, style, variant, world, type World } from './world.ts';

const THINGS: [name: string, note: string, shape: [number, number]][] = [
  ['Gấu bông', 'nâu, đeo nơ xanh, ngồi', [310, 400]], ['Lọ thuỷ tinh', 'trong, hơi xanh', [250, 380]], ['Tách sứ', 'trắng, viền vàng', [400, 300]], ['Phới đánh trứng', 'dây thép, cán gỗ', [380, 400]],
  ['Khăn len', 'kem, có tua', [400, 370]], ['Giày vải', 'trắng, dây màu kem', [400, 340]], ['Kính mắt', 'gọng đồi mồi', [400, 220]], ['Đèn bàn', 'chụp vàng, chân gỗ', [300, 400]],
  ['Xe gỗ', 'cam, thùng xanh', [400, 280]], ['Chùm chìa khoá', 'đồng thau, bốn chiếc', [320, 400]], ['Máy ảnh cũ', 'bọc da xanh', [400, 330]], ['Ấm nước', 'men xanh lá, quai gỗ', [390, 400]],
];
const NEW = ['Đồng hồ quả quýt', 'Chậu xương rồng', 'Radio cũ', 'Ô gấp', 'Vali da', 'Lồng đèn'];

export interface FakeOptions { board?: 'some' | 'empty' | 'none'; items?: number; theme?: 'light' | 'dark'; reading?: boolean; painter?: Painter['state'] | null; reports?: 'asked' | 'on' | 'off' | null; keys?: string | null;
  /** Who is asked on this machine, and how the ones there are. */
  here?: string; locals?: Partial<Record<Keyed, Local['state'] | null>>;
  /** What is known of a new version of the app. Null: it is no app that can replace itself. */
  update?: Update['state'] | null }
export interface Fake {
  store: Store & { flush(): Promise<void>; stop(): void };
  disk: World;
  /** Draws every picture that is waited for. `fail`: so many of them are refused. `strays`: where only an outlined part was asked for, it draws something else. */
  agent(options?: { fail?: number; pause?: number; strays?: boolean }): Promise<void>;
  emit(event: ServerEvent): void;
}

/** A thing with a light and a dark side, on nothing. */
function drawThing(g: OffscreenCanvasRenderingContext2D, seed: number, x: number, y: number, w: number, h: number): void {
  const hue = (seed * 67) % 360;
  g.save();
  g.translate(x + w / 2, y + h / 2);
  const paint = g.createLinearGradient(-w / 3, -h / 2, w / 3, h / 2);
  paint.addColorStop(0, `hsl(${hue} 52% 68%)`);
  paint.addColorStop(1, `hsl(${hue} 48% 40%)`);
  g.fillStyle = paint;
  g.strokeStyle = `hsl(${hue} 45% 28%)`;
  g.lineWidth = Math.max(2, w / 60);
  g.beginPath();
  const kind = seed % 4;
  if (kind === 0) { g.ellipse(0, h * 0.1, w * 0.46, h * 0.38, 0, 0, 7); g.moveTo(-w * 0.1, -h * 0.34); g.ellipse(-w * 0.26, -h * 0.34, w * 0.16, h * 0.14, 0, 0, 7); g.moveTo(w * 0.42, -h * 0.34); g.ellipse(w * 0.26, -h * 0.34, w * 0.16, h * 0.14, 0, 0, 7); }
  if (kind === 1) { g.moveTo(-w * 0.2, -h * 0.48); g.lineTo(w * 0.2, -h * 0.48); g.bezierCurveTo(w * 0.14, -h * 0.2, w * 0.48, -h * 0.1, w * 0.46, h * 0.2); g.bezierCurveTo(w * 0.42, h * 0.52, -w * 0.42, h * 0.52, -w * 0.46, h * 0.2); g.bezierCurveTo(-w * 0.48, -h * 0.1, -w * 0.14, -h * 0.2, -w * 0.2, -h * 0.48); }
  if (kind === 2) g.roundRect(-w * 0.48, -h * 0.46, w * 0.96, h * 0.92, Math.min(w, h) * 0.18);
  if (kind === 3) { g.moveTo(0, -h * 0.48); g.lineTo(w * 0.47, h * 0.3); g.quadraticCurveTo(w * 0.4, h * 0.5, 0, h * 0.47); g.quadraticCurveTo(-w * 0.4, h * 0.5, -w * 0.47, h * 0.3); g.closePath(); }
  g.fill('evenodd');
  g.stroke();
  g.fillStyle = '#ffffff55';
  g.beginPath();
  g.ellipse(-w * 0.16, -h * 0.04, w * 0.09, h * 0.12, 0.5, 0, 7);
  g.fill();
  g.restore();
}
const drawn = async (w: number, h: number, draw: (g: OffscreenCanvasRenderingContext2D) => void): Promise<Blob> => {
  const canvas = new OffscreenCanvas(w, h);
  draw(canvas.getContext('2d')!);
  return canvas.convertToBlob({ type: 'image/png' });
};

/** The way the image tool answers when only an outlined part was asked for: all of it is larger, moved and in colours that are off, and a new thing is in the part. */
async function redrawn(original: Blob, inside: Blob, width: number, height: number, turn: number): Promise<Blob> {
  const [old, part] = await Promise.all([createImageBitmap(original), createImageBitmap(inside)]);
  const scale = Math.min((0.8 * width) / old.width, (0.8 * height) / old.height) * 1.03;
  const lay = (g: OffscreenCanvasRenderingContext2D) => g.setTransform(scale, 0, 0, scale, width / 2 + 17, height / 2 - 11 + 5 * (turn % 4));
  const thing = new OffscreenCanvas(width, height).getContext('2d')!;
  lay(thing);
  thing.drawImage(part, -part.width / 2, -part.height / 2);
  // Dots, in the part only.
  thing.globalCompositeOperation = 'source-in';
  thing.fillStyle = `hsl(${turn * 70} 75% 55%)`;
  thing.beginPath();
  for (let y = -part.height; y < part.height; y += 22) for (let x = -part.width; x < part.width; x += 22) { thing.moveTo(x + 6, y); thing.arc(x, y, 6, 0, 7); }
  thing.fill();
  return drawn(width, height, (g) => {
    lay(g);
    g.filter = 'brightness(1.05) saturate(0.9)';
    g.drawImage(old, -old.width / 2, -old.height / 2);
    g.filter = 'none';
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-atop';
    g.drawImage(thing.canvas, 0, 0);
  });
}

/** A newer version, and what the two above this one have brought. */
const newer = (state: Update['state']): Update => ({
  version: '0.5.0', system: 'mac', state, done: state === 'getting' ? 45 : null, trouble: null, isByHand: false, isMoving: false, isFresh: false,
  next: state === 'none' || state === 'looking' ? null : { version: '0.6.0', size: 91_005_996, news: [
    { version: '0.6.0', lines: ['Kéo một ảnh ra khỏi board là lưu được ngay thành file.', 'Tìm món theo màu.', 'Board có 2000 ảnh mở nhanh hơn hai lần.'] },
    { version: '0.5.1', lines: ['Sửa lỗi ô mô tả mất chữ khi đổi cỡ cửa sổ.'] },
  ] },
});

export async function fakeProject({ board = 'some', items: count = 18, theme = 'light', reading = false, painter: state = null, reports = null, keys = null, here = '', locals = {}, update = null }: FakeOptions = {}): Promise<Fake> {
  const pictures = new Map<string, Blob>();
  const thing = async (n: number, k: number, patch: Partial<Variant> = {}): Promise<Variant> => {
    const [, , [w, h]] = THINGS[n % THINGS.length]!;
    const one = variant(`v${n}x${k}`, { width: w * 2, height: h * 2, ...patch });
    // A few dozen drawings are enough also for a very large board.
    const seed = (n % THINGS.length) + 12 * (k % 3);
    const known = pictures.get(`seed ${seed}`) ?? await drawn(w, h, (g) => drawThing(g, seed, 4, 4, w - 8, h - 8));
    pictures.set(`seed ${seed}`, known);
    for (const folder of ['images', 'thumbs']) pictures.set(`${folder}/${one.file}`, known);
    return one;
  };

  const items: Item[] = [];
  const requests: Request[] = [];
  if (board === 'some') {
    for (let n = 0; n < count; n++) {
      const [name, note] = n < 12 || count > 18 ? THINGS[n % THINGS.length]! : [NEW[n - 12]!, ['đồng, dây xích', 'chậu đất', 'vỏ gỗ, núm đồng', 'xanh rêu', 'nâu, khoá đồng', 'giấy đỏ'][n - 12]!];
      const isNew = count <= 18 && n >= 12;
      const variants = isNew ? [] : [await thing(n, 0, n % 3 ? { state: 'picked', slot: 1 } : {}), ...(n < 4 ? [await thing(n, 1, { parent: `v${n}x0` })] : []), ...(n === 10 ? [await thing(n, 1, { check: true }), await thing(n, 2, { state: 'rejected' })] : [])];
      items.push(item(`i${n}`, { code: n % 7 === 6 ? '' : String(501 + n), name: count > 18 && n >= 12 ? `${name} ${n}` : name, note, wanted: n === 4 ? 2 : 1, size: 224, variants }));
    }
    if (count <= 18) requests.push(request('R002kqvm', [
      shot('R002kqvm-s01', ['i12', 'i13'], { columns: 2 }), shot('R002kqvm-s02', ['i12', 'i13'], { columns: 2, state: 'failed', reason: 'Hết lượt tạo ảnh, thử lại sau 13:00' }) as Shot,
    ]));
  }
  const refs = ['a.png', 'b.png', 'c.png'];
  const styles = board === 'some' ? [style('mem-abcd', { name: 'TidySort', rules: 'Soft painterly illustration, warm cozy palette, light from the upper left, no heavy outline, three-quarter view.', refs }), style('phang-abcd', { name: 'Phẳng, viền mảnh', refs: [] })] : [];
  const boards = board === 'none' ? [] : [
    { slug: 'do-choi', name: board === 'empty' ? 'Nhà bếp' : 'Đồ chơi', items, requests, board: { styleId: styles[0]?.id ?? null, variants: 2 } },
    ...(board === 'some' ? [{ slug: 'phong-ngu', name: 'Phòng ngủ', items: Array.from({ length: 5 }, (_, n) => item(`p${n}`, { name: `Món ${n + 1}` })) }] : []),
  ];
  const disk = world(boards, styles);
  for (const [path, blob] of pictures) if (path.includes('/')) disk.boards.get('do-choi')?.pictures.set(path, blob);
  for (const [n, file] of refs.entries()) disk.refs.set(`mem-abcd/${file}`, await drawn(200, 200, (g) => drawThing(g, n + 3, 10, 10, 180, 180)));
  disk.writer = !reading;
  if (reports) disk.reports = { machine: 'KQZTB', isOn: reports === 'asked' ? null : reports === 'on' };
  const back = new Date(Date.now() + 90 * 60_000).toISOString();
  if (state) disk.painter = painter({ state, back });

  if (update) disk.update = newer(update);

  if (keys !== null) {
    const isIn = (names: string, id: string) => names.split(',').includes(id);
    disk.writers = (['chatgpt', 'gemini', 'claude'] as const).filter((id) => id !== 'chatgpt' || state).map((id) => {
      const key = isIn(keys, id) ? `${id[0]}Kz7` : null;
      return { id, way: id === 'chatgpt' || isIn(here, id) ? 'here' : key ? 'key' : null, key };
    });
    for (const id of ['gemini', 'claude'] as const) disk.locals[id] = local({ state: locals[id] ?? (isIn(here, id) ? 'ready' : 'missing'), done: locals[id] === 'getting' ? 45 : null, back: locals[id] === 'spent' ? back : null });
    disk.lore = [
      lore('ve-do-choi', { name: 'Vẽ đồ chơi mềm', about: 'Cách tả thú bông, vải, len và đường may để ảnh trông mềm và ấm.', isHere: true, isOn: true, text: 'Tả chất vải trước, rồi tới đường may.\nMàu ấm, ít bão hoà.' }),
      lore('tidy', { kind: 'notes', name: 'Ghi nhớ của project', about: 'Người chơi nhìn món ở cỡ rất nhỏ, nên mỗi món cần một nét dễ nhận ra.', isHere: true, of: 'game', place: '~/.claude/projects/game/memory/nho.md', size: 340 }),
      lore('openai-anh', { from: 'chatgpt', name: 'Cách viết prompt ảnh của OpenAI', about: 'Structure prompts so that the image model keeps what matters.', place: '~/.codex/skills/.system/imagegen/references/prompting.md', size: 8100 }),
      lore('mau', { from: 'gemini', name: 'Bảng màu ấm', about: 'Gợi ý màu cho đồ trong nhà.', place: '~/.gemini/config/skills/mau/SKILL.md', size: 2400 }),
      lore('pdf', { name: 'pdf', about: 'Use this skill whenever the user wants to do anything with PDF files.', of: 'office', place: '~/.claude/plugins/cache/x/office/1.0.0/skills/pdf/SKILL.md', size: 24_000, isCut: true }),
      lore('chung', { from: 'shared', name: 'Quy ước tên món', about: 'Tên món viết hoa chữ đầu, không kèm số.', place: '~/.agents/skills/chung/SKILL.md', size: 500 }),
      lore('rieng', { from: 'own', kind: 'notes', name: 'Ghi chú của Lan', about: 'Khách thích nét tròn, không viền đậm.', place: '~/Asset Board/lore/rieng.md', size: 260 }),
    ];
  }

  const api = disk.api();
  const refUrls = new Map<string, string>();
  api.refUrl = (styleId, file) => {
    const path = `${styleId}/${file}`;
    const data = disk.refs.get(path);
    if (data && !refUrls.has(path)) refUrls.set(path, URL.createObjectURL(data));
    return refUrls.get(path) ?? '';
  };
  const host: Host = { start: { token: 't', theme }, can: { askAgent: false, reveal: false }, post() {}, listen: () => () => {}, renew() { location.reload(); } };
  const store = createStore({ api, pictures: createPictures(), host });

  return {
    store, disk, emit: disk.emit,
    async agent({ fail = 0, pause = 120, strays = false } = {}) {
      let left = fail;
      for (const [slug, folder] of disk.boards) for (const { request: { shots } } of [...folder.requests.values()]) for (const { file, items: ids, columns, rows, width, height, state, from, area } of shots) {
        if (state !== 'waiting') continue;
        await new Promise((done) => { setTimeout(done, pause); });
        if (left-- > 0) { disk.emit({ type: 'inbox', slug, file: disk.drop(slug, file.replace('.png', '.error.txt'), 'Hết lượt tạo ảnh, thử lại sau 13:00') }); continue; }
        const [w, h] = [width / columns, height / rows];
        const turn = file.charCodeAt(file.length - 5);
        const own = [...folder.items.values()].flatMap(({ variants }) => variants).find(({ id }) => id === from);
        const [original, inside] = [own && folder.pictures.get(`images/${own.file}`), area && folder.pictures.get(`images/${insideOf(area)}`)];
        // An item that has no number of its own looks like any thing.
        const seedOf = (id: Id) => { const number = parseInt(id.replace(/\D/g, ''), 10); return (Number.isNaN(number) ? newLetters(1).charCodeAt(0) : number) + turn; };
        const sheet = original && inside && !strays ? await redrawn(original, inside, width, height, turn) : await drawn(width, height, (g) => ids.forEach((id, n) => drawThing(g, seedOf(id),
          (n % columns) * w + w * 0.16, Math.floor(n / columns) * h + h * 0.16, w * 0.68, h * 0.68)));
        const found = disk.drop(slug, file, '');
        disk.boards.get(slug)!.inbox.set(file, { data: sheet, modified: found.modified });
        disk.emit({ type: 'inbox', slug, file: { ...found, size: sheet.size } });
        if (disk.painter) disk.emit({ type: 'painter', painter: disk.painter });
      }
    },
  };
}
