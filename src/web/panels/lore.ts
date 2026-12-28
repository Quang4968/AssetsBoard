/** The window with the skills and notes that the person can lend to whoever writes: what there is, what it says word for word, and what goes along. */
import { MOST } from '../../core/lore.ts';
import { createQueue } from '../../core/queue.ts';
import { listed } from '../../core/text.ts';
import type { Id, Lore } from '../../shared/types.ts';
import type { Desk } from '../app/desk.ts';
import { h, setText } from '../app/dom.ts';
import { sentence } from '../app/state.ts';
import { writerOf } from '../app/way.ts';
import { ask } from './ask.ts';
import { cardHead } from './kit.ts';
import { pasteText, webHelp, type Draft } from './loreadd.ts';
import { loreList } from './lorelist.ts';
import { loreReader } from './lorereader.ts';
import { saySum, sumOf } from './lorewords.ts';
import { WHO } from './promptwords.ts';

const WHAT = 'Skill là bài hướng dẫn cho AI làm một việc, ghi nhớ là điều AI đã ghi lại về bạn. Đánh dấu vài mục nói về vẽ: chúng đi kèm mỗi lần bạn nhờ AI viết mô tả. Không chọn mục nào cũng được.';
const NEVER = 'Asset Board không gửi mục chưa đánh dấu, không đọc đoạn chat hay thông tin đăng nhập. Người khác trong project không thấy bạn chọn gì.';
const TAKES = '.md,.txt,.zip,.skill';
/** Below this the text takes the place of the list, see lore.css. */
const SMALL = '(max-width: 760px)';
/** ms that the keyboard rests on a line before its text is fetched. */
const REST = 120;

export function openLore(desk: Desk): void {
  const { root, store } = desk;
  if (!store.get().project?.writes || root.querySelector('dialog.lore')) return;
  const isSmall = matchMedia(SMALL);
  /** Ticks that the server does not know yet. */
  const pending = new Map<Id, boolean>();
  /** One thing after the other: what is brought is chosen by the server, and a list of ticks that comes late would leave it out. */
  const inTurn = createQueue();
  const draft: Draft = { name: '', text: '' };
  /** Chosen when the window opened. Null while nobody knows yet. */
  let before: ReadonlySet<Id> | null = null;
  let reading: Id | null = null;
  let resting: ReturnType<typeof setTimeout> | undefined;

  const all = (): Lore[] => store.get().lore ?? [];
  const isOn = (one: Lore): boolean => pending.get(one.id) ?? one.isOn;
  /** In the order of the store, so that window and server leave out the same ones when it is too much. */
  const lend = () => store.lend(all().filter(isOn).map(({ id }) => id));

  const say = (kind: 'done' | 'error', lines: string[]) => {
    const text = lines.join('\n');
    if (!dialog.isConnected) { if (text) store.notify(kind, text, kind === 'error' ? { isPrivate: true } : {}); return; }
    for (const el of [told, problem]) { const mine = el === (kind === 'done' ? told : problem); setText(el, mine ? text : ''); el.hidden = !mine || !text; }
  };
  const hush = () => say('done', []);

  const tick = (id: Id, on: boolean) => {
    hush();
    pending.set(id, on);
    draw();
    void inTurn(async () => {
      if (!pending.size) return;
      const sent = [...pending];
      try { await lend(); } catch (error) { say('error', [sentence(error)]); }
      // What was ticked meanwhile goes with the next one.
      for (const [one, was] of sent) if (pending.get(one) === was) pending.delete(one);
      draw();
    });
  };

  /** Tells why some were refused. */
  const add = (files: File[]): Promise<string[]> => inTurn(async () => {
    const known = new Set(all().map(({ id }) => id));
    const refused = new Set<string>();
    for (const file of files) try { await store.bringLore(file); } catch (error) { refused.add(sentence(error)); }
    const added = all().filter(({ id }) => !known.has(id));
    // The server has put them behind all others.
    if (added.length && sumOf(all().filter(isOn)).letters >= MOST) await lend().catch((error: unknown) => refused.add(sentence(error)));
    if (added.length) {
      say('done', [`Đã thêm ${listed(added.map(({ name }) => `“${name}”`), 'mục khác', 3)}, đang đi kèm. Bỏ dấu nếu chưa muốn gửi.`]);
      field.value = '';
      if (!isSmall.matches) reading = added.at(-1)!.id;
      draw();
      if (dialog.isConnected) list.focus(added.at(-1)!.id);
    }
    return [...refused];
  });
  const bring = async (files: File[], folders: string[] = []) => {
    hush();
    const refused = files.length ? await add(files) : [];
    const why = [...folders.map((name) => `“${name}” là thư mục. Thêm file SKILL.md ở trong, hoặc nén cả thư mục thành .zip rồi thêm.`), ...refused];
    if (!why.length) return;
    const done = told.textContent;
    say('error', why);
    if (done) { setText(told, done); told.hidden = false; }
  };
  const drop = (one: Lore) => ask(root, {
    title: `Bỏ “${one.name}”?`, text: ['Asset Board xoá bản đã thêm vào đây. File gốc của bạn không bị động tới.'], button: 'Bỏ',
  }, async () => {
    await inTurn(() => store.dropLore(one.id));
    pending.delete(one.id);
    hush();
    back();
    return () => field.focus();
  });

  const read = (id: Id) => {
    clearTimeout(resting);
    reading = id;
    draw();
    if (isSmall.matches) reader.focus();
  };
  const back = () => {
    const last = reading;
    reading = null;
    draw();
    if (last && all().some(({ id }) => id === last)) list.focus(last);
  };
  /** Whoever goes through the list with the arrows sees each text beside it. */
  const pass = (id: Id) => {
    clearTimeout(resting);
    if (!isSmall.matches && id !== reading && dialog.matches(':has(.lore-tick:focus-visible)')) resting = setTimeout(() => read(id), REST);
  };

  const field = h('input', {
    class: 'field', type: 'text', role: 'searchbox', 'aria-label': 'Tìm skill và ghi nhớ', placeholder: 'Tìm theo tên, mô tả', autocomplete: 'off', spellcheck: 'false',
    oninput: () => { list.el.scrollTop = 0; draw(); },
    onkeydown: (event: KeyboardEvent) => { if (event.key === 'ArrowDown' && !event.isComposing) { event.preventDefault(); list.focus(); } },
  });
  const input = h('input', { type: 'file', accept: TAKES, multiple: true, hidden: true, class: 'lore-input', 'aria-label': 'Chọn file', onchange: () => { void bring([...(input.files ?? [])]); input.value = ''; } });
  const list = loreList({ isOn, tick, read, pass });
  const reader = loreReader(desk, { back, tick: ({ id }, on) => tick(id, on), drop });
  const web = webHelp();
  const sent = h('p', { class: 'small', id: 'lore-sent' });
  const found = h('p', { class: 'muted small', role: 'status' });
  const wait = h('p', { class: 'muted lore-wait' }, h('span', { class: 'spin', 'aria-hidden': 'true' }), 'Đang tìm skill và ghi nhớ trên máy này…');
  const lost = h('div', { class: 'lore-problem', role: 'alert', hidden: true }, h('p', { class: 'bad-text' }), h('button', { type: 'button', class: 'btn', onclick: () => void look() }, 'Tìm lại'));
  const none = h('div', { class: 'lore-nothing', hidden: true }, h('p', null, 'Trên máy này chưa có skill hay ghi nhớ nào.'),
    h('p', { class: 'muted' }, 'Không sao, AI vẫn viết được mô tả. Muốn nó viết đúng ý hơn thì bấm Dán chữ… và ghi vài dòng về phong cách của project, thêm file bạn có, hoặc lấy từ bản web như chỉ dẫn bên dưới.'));
  const told = h('p', { class: 'small ok-text', role: 'status', hidden: true });
  const problem = h('p', { class: 'small bad-text', role: 'alert', hidden: true });
  const sum = h('p', { role: 'status' });
  const more = h('p', { class: 'small warn-text', role: 'status' });

  const draw = () => {
    const state = store.get();
    setText(sent, `Những mục được đánh dấu sẽ gửi tới ${WHO[writerOf(state)]}. Ghi nhớ có thể có tên người hay tên khách hàng, nên đọc trước khi đánh dấu. AI ghi thêm gì vào đó về sau thì phần mới cũng đi theo.`);
    if (!before) return;
    const lines = all();
    const one = lines.find(({ id }) => id === reading) ?? null;
    if (!one) reading = null;
    const count = list.update(lines, before, field.value, reading);
    reader.update(one, one !== null && isOn(one));
    dialog.classList.toggle('reading', one !== null);
    none.hidden = lines.length > 0;
    const isSearch = field.value.trim() !== '' && lines.length > 0;
    found.hidden = !isSearch;
    setText(found, count ? `${count} mục khớp.` : 'Không có mục nào khớp. Thử từ khác, hoặc xoá chữ đang tìm để thấy tất cả.');
    const { text, more: lack } = saySum(lines.filter(isOn));
    setText(sum, text);
    setText(more, lack);
    more.hidden = !lack;
  };
  const look = async () => {
    wait.hidden = false;
    lost.hidden = true;
    try { await store.lookAtWriters(); } catch (error) {
      setText(lost.firstElementChild!, sentence(error));
      lost.hidden = false;
      return;
    } finally { wait.hidden = true; }
    before = new Set(all().filter(isOn).map(({ id }) => id));
    web.open ||= !all().length;
    draw();
  };

  const closed = () => {
    stop();
    clearTimeout(resting);
    dialog.remove();
    // The line of a menu that opened it is gone.
    if (document.activeElement === document.body) desk.canvas.focus();
  };
  const outside = (event: Event) => { if (event.target === dialog) { event.preventDefault(); dialog.close(); } };
  const dialog = h('dialog', { class: 'lore', 'aria-labelledby': 'lore-title', 'aria-describedby': 'lore-what', onclose: closed, onpointerdown: outside },
    cardHead(h('h2', { class: 'title', id: 'lore-title' }, 'Skill và ghi nhớ'), () => dialog.close()),
    h('div', { class: 'lore-intro' }, h('p', { id: 'lore-what' }, WHAT), sent, h('p', { class: 'muted small' }, NEVER)),
    h('div', { class: 'lore-body' },
      h('div', { class: 'lore-from' },
        h('div', { class: 'lore-tools' }, field, input,
          h('button', { type: 'button', class: 'btn', onclick: () => input.click() }, 'Thêm file…'),
          h('button', { type: 'button', class: 'btn', onclick: () => pasteText(root, draft, (file) => { hush(); return add([file]); }) }, 'Dán chữ…')),
        h('div', { class: 'lore-scroll' }, none, web, found, wait, lost, list.el)),
      reader.el),
    h('footer', { class: 'lore-foot' }, h('div', { class: 'grow' }, problem, told, sum, more), h('button', { type: 'button', class: 'btn big main', onclick: () => dialog.close() }, 'Xong')));

  // Every part of the window that is passed says enter and leave: the pointer is gone when as many were left as entered.
  let inside = 0;
  const mark = (by: number) => { inside = by ? Math.max(0, inside + by) : 0; dialog.classList.toggle('dropping', inside > 0); };
  const drag = (name: 'dragenter' | 'dragleave' | 'dragover' | 'drop', act: (data: DataTransfer) => void) =>
    dialog.addEventListener(name, (event) => { if (!event.dataTransfer?.types.includes('Files')) return; event.preventDefault(); event.stopPropagation(); act(event.dataTransfer); });
  drag('dragenter', () => mark(1));
  drag('dragleave', () => mark(-1));
  drag('dragover', (data) => { data.dropEffect = 'copy'; });
  drag('drop', (data) => {
    mark(0);
    const folders = [...data.items].flatMap((one) => { const entry = one.webkitGetAsEntry?.(); return entry?.isDirectory ? [entry.name] : []; });
    void bring([...data.files].filter(({ name }) => !folders.includes(name)), folders);
  });

  root.append(dialog);
  draw();
  dialog.showModal();
  field.focus();
  const stop = store.subscribe(draw);
  void look();
}
