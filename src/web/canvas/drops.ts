/** What a person brings to the canvas: files dropped on it or chosen from the disk, and pasted pictures and lists. */
import { coming, pictureOf } from '../../core/request.ts';
import { TILE } from '../../core/places.ts';
import { listed } from '../../core/text.ts';
import type { Id, Spot } from '../../shared/types.ts';
import { h, isPicture, isWindowOpen, isWriting } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { READ_ONLY } from '../app/state.ts';

/** Pictures go on, everything else is named. */
function take({ store, act }: Desk, files: File[], at: Spot, onto?: Id): void {
  const pictures = files.filter(({ type }) => type.startsWith('image/'));
  const others = files.filter((file) => !pictures.includes(file)).map(({ name }) => name);
  if (others.length) store.notify('info', `Không thêm được ${listed(others, 'file khác', 3)} vì đó không phải ảnh.`);
  if (pictures.length) void act.bring(pictures, at, onto);
}

/** Lets the person choose pictures from the disk for a point of the canvas. */
export function chooseFiles(desk: Desk, at: Spot): void {
  const input = h('input', {
    type: 'file', accept: 'image/*', multiple: true, hidden: true, 'aria-label': 'Chọn ảnh từ máy',
    onchange: () => { input.remove(); take(desk, [...input.files!], at); }, oncancel: () => input.remove(),
  });
  desk.root.append(input);
  input.click();
}

/** A list of items: cells of a table, or a line for each. One line alone is a word that lay in the clipboard. */
const isList = (text: string): boolean => text.includes('\t') || text.split(/[\r\n]+/).filter((line) => line.trim()).length > 1;

export function listenToDrops(desk: Desk, canvas: HTMLElement): void {
  const { store } = desk;
  const carriesFiles = ({ dataTransfer }: DragEvent) => Boolean(dataTransfer?.types.includes('Files'));
  const isHere = ({ target }: Event) => target instanceof Node && canvas.contains(target);
  const tileOf = ({ target }: Event) => (target instanceof Element ? target.closest<HTMLElement>('.tile') : null);
  /** Text that is dragged may go into a field. Whatever else nobody takes the browser would open in place of the page. */
  const isOurs = (event: DragEvent) => !event.defaultPrevented && (carriesFiles(event) || !isWriting(event.target));

  /** The picture whose item gets what is dropped now. */
  let receiver: HTMLElement | null = null;
  const aim = (tile: HTMLElement | null) => {
    if (tile !== receiver) receiver?.classList.remove('receiving');
    receiver = tile;
    receiver?.classList.add('receiving');
  };

  // Of what is new under the pointer the browser says only that it was entered. Whoever lets go right then has dropped it there.
  for (const name of ['dragenter', 'dragover'] as const) window.addEventListener(name, (event) => {
    if (!isOurs(event)) return;
    event.preventDefault();
    const takes = carriesFiles(event) && isHere(event) && store.get().project?.writer === true;
    event.dataTransfer!.dropEffect = takes ? 'copy' : 'none';
    aim(takes ? tileOf(event) : null);
  });
  window.addEventListener('dragleave', ({ relatedTarget: to }) => { if (!(to instanceof Node && receiver?.contains(to))) aim(null); });
  // A drag that was given up may end without a word. The pointer only moves on the page once it is over.
  window.addEventListener('pointermove', () => { if (receiver) aim(null); });
  window.addEventListener('drop', (event) => {
    aim(null);
    if (!isOurs(event)) return;
    event.preventDefault();
    if (!carriesFiles(event) || !isHere(event)) return;
    const files = [...event.dataTransfer!.files];
    if (files.length) take(desk, files, desk.canvas.spotAt(event), tileOf(event)?.dataset.id);
    else store.notify('info', 'Không đọc được file vừa thả. Hãy lưu ảnh về máy rồi thả từ thư mục.');
  });

  /** A chosen picture, when all chosen ones are of one item. */
  const chosenOne = (): Id | undefined => {
    const { open, view: { chosen } } = store.get();
    const awaited = open ? coming(open) : [];
    const items = new Set(chosen.map((id) => pictureOf(open!, id)?.item.id ?? awaited.find((one) => one.id === id)?.itemId));
    return items.size === 1 ? chosen[0] : undefined;
  };

  document.addEventListener('paste', (event) => {
    const { clipboardData: data } = event;
    const { open, project } = store.get();
    // A field keeps what is pasted into it, and the box knows a list by itself.
    if (event.defaultPrevented || !data || !open || (isWriting(event.target) && !isPicture(data)) || isWindowOpen() || desk.menus.isOpen()) return;
    const text = data.getData('text/plain');
    if (isPicture(data)) {
      event.preventDefault();
      const [x, y] = desk.canvas.middle();
      take(desk, [...data.files], [x - TILE / 2, y - TILE / 2], chosenOne());
    } else if (isList(text)) {
      event.preventDefault();
      if (project?.writer) store.setView({ pasting: text }); else store.notify('info', READ_ONLY);
    }
  });
}
