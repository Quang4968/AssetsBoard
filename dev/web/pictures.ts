/** Cuts chosen pictures and shows every cut on white, dark and a warm colour. ?theme=dark. `pictures` and `results` are on window. */
import type { Cut, TakenIn } from '../../src/shared/types.ts';
import { h } from '../../src/web/app/dom.ts';
import { createPictures } from '../../src/web/image/pictures.ts';

interface Result { name: string; taken: TakenIn | null; error: string | null; milliseconds: number }

const BACKS = ['#ffffff', '#18181a', '#c47846'];
document.documentElement.dataset.theme = new URLSearchParams(location.search).get('theme') === 'dark' ? 'dark' : 'light';
const pictures = createPictures();
const results: Result[] = [];
let run = 0;

const named = (label: string, input: HTMLElement) => h('label', {}, h('span', { class: 'label' }, label), input);
const number = (id: string, value: number) => h('input', { id, class: 'field', type: 'number', min: 1, max: 12, value, onchange: cutAll });
const files = h('input', { id: 'files', type: 'file', accept: 'image/*', multiple: true, onchange: cutAll });
const [columns, rows, used] = [number('columns', 3), number('rows', 2), number('used', 6)];
const overview = h('button', { id: 'overview', type: 'button', class: 'btn', onclick: showOverview }, 'Xem ảnh tổng');
const list = h('div', { id: 'list' });
const bar = h('div', { class: 'bar' }, named('Ảnh', files), named('Số cột', columns), named('Số hàng', rows), named('Số món', used), overview);
document.getElementById('app')!.append(bar, list);

async function cutAll(): Promise<void> {
  const mine = ++run;
  results.length = 0;
  list.replaceChildren();
  for (const file of files.files ?? []) {
    const start = performance.now();
    const result: Result = { name: file.name, taken: null, error: null, milliseconds: 0 };
    try {
      result.taken = await pictures.takeIn(file, Number(columns.value), Number(rows.value), Number(used.value));
    } catch (error) { result.error = (error as Error).message; }
    if (mine !== run) return;
    result.milliseconds = performance.now() - start;
    results.push(result);
    list.append(show(result));
  }
}

function show({ name, taken, error, milliseconds }: Result): HTMLElement {
  if (!taken) return h('section', { class: 'sheet' }, h('h2', {}, name), h('p', { class: 'bad' }, error));
  const title = `${name}, ${Math.round(milliseconds)} ms, ${taken.transparent ? 'nền trong suốt' : 'nền không trong suốt'}`;
  return h('section', { class: 'sheet' },
    h('h2', {}, title, taken.check && h('span', { class: 'warn' }, ' ⚠ cần xem lại')),
    h('div', { class: 'cells' }, taken.cuts.map((cut, n) => showCut(cut, n, taken.check))));
}

function showCut(cut: Cut | null, n: number, check: boolean): HTMLElement {
  if (!cut) return h('div', { class: 'cell' }, h('div', { class: 'none' }, 'Trống'), h('p', { class: 'small muted' }, `Ô ${n + 1}`));
  const looks = BACKS.map((background) => h('div', { style: `background: ${background}` }, h('img', { src: URL.createObjectURL(cut.png), alt: '' })));
  const text = `Ô ${n + 1}: ${cut.width} × ${cut.height} px, ${Math.round(cut.png.size / 1024)} KB`;
  return h('div', { class: 'cell' }, h('div', { class: 'looks' }, looks), h('p', { class: 'small muted' }, text, check && h('span', { class: 'warn' }, ' ⚠')));
}

async function showOverview(): Promise<void> {
  const cuts = results.flatMap(({ name, taken }) => (taken?.cuts ?? []).map((cut, n) => ({ cut, label: `${name} ô ${n + 1}` })));
  const entries = cuts.flatMap(({ cut, label }) => (cut ? [{ png: cut.png, label, width: cut.width, height: cut.height }] : []));
  const picture = await pictures.overview(entries, 'Ảnh tổng');
  list.prepend(h('section', { class: 'sheet large' }, h('h2', {}, 'Ảnh tổng'), h('img', { src: URL.createObjectURL(picture), alt: '' })));
}

Object.assign(window, { pictures, results });
