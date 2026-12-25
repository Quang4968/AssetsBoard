/** The window in which one picture is touched up. Whatever is done there becomes a new version, the picture itself stays as it is. */
import { pictureOf } from '../../core/request.ts';
import type { Id } from '../../shared/types.ts';
import { isGone } from '../app/api.ts';
import type { Desk } from '../app/desk.ts';
import { cause, sentence } from '../app/state.ts';
import { missingText } from '../canvas/picture.ts';
import { areaButtons, areaTools } from './area.ts';
import { strokeTools } from './brush.ts';
import { listenToEditKeys } from './keys.ts';
import { wordTool } from './letters.ts';
import type { Look } from './look.ts';
import { moveTool } from './move.ts';
import { firstLook } from './open.ts';
import { otherWay, save, type Home } from './save.ts';
import { sidePart } from './side.ts';
import { sideways } from './sideways.ts';
import type { News, Row, Studio, Tool, ToolName } from './studio.ts';
import { createTable } from './table.ts';
import { question } from './windowask.ts';
import { forget, keepAside, keptOf } from './windowkept.ts';
import { windowRail } from './windowrail.ts';
import { windowSaid } from './windowsaid.ts';
import { openShell, type Shell } from './windowshell.ts';
import { createWork } from './work.ts';

/** Resolves when the picture is there to be worked on. Null: it cannot be opened, or was closed before that. */
export async function openEditor(desk: Desk, id: Id, ready?: 'area'): Promise<Studio | null> {
  const { store } = desk;
  const { open } = store.get();
  const found = open && pictureOf(open, id);
  if (!found) return null;
  const { item: { id: itemId, name, variants }, variant } = found;
  const version = variants.indexOf(variant) + 1;
  const called = name.trim() || 'Món chưa có tên';
  const shell = openShell(desk, variant, `Sửa ảnh: ${called}${version > 1 ? `, bản ${version}` : ''}`);
  try {
    const look = await firstLook(store, id);
    return shell.life.aborted ? null : lay({ desk, id, home: { slug: open.slug, itemId, name: called }, shell, look, ready });
  } catch (error) {
    if (!shell.life.aborted) store.notify('error', isGone(error) ? missingText(variant.file) : sentence(error));
    shell.close();
    return null;
  }
}

interface Parts { desk: Desk; id: Id; home: Home; shell: Shell; look: Look; ready?: 'area' }

/** Everything in the window, now that there is something to work on. */
function lay({ desk, id, home, shell, look, ready }: Parts): Studio {
  const { store } = desk;
  const { life, head, foot } = shell;
  const listeners: ((what: News) => void)[] = [];
  const news = new Set<News>();
  let frame = 0;
  const tell = (what: News) => {
    news.add(what);
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      const all = [...news];
      news.clear();
      for (const one of all) { for (const listen of listeners) listen(one); hear(one); }
    });
  };
  const hear = (what: News) => { if (what === 'scale') foot.zoom(table.scale()); else if (what !== 'live' && !life.aborted) update(); };

  let colour = '#8a4b2a';
  let name: ToolName = ready ? 'lasso' : 'brush';
  let isSaving = false;
  /** What was brought back of what had been closed without saving, and the look that came of it. */
  const back = new Map<Partial<Look>, Look>();
  /** Saved, or closed by whoever knows what becomes of it: nothing of it has to be kept. */
  let isDone = false;
  const came: Id[] = [];

  const work = createWork(look, () => { store.setUnsaved(work.isChanged()); table.update(); tell('look'); });
  const table = createTable({ work, tool: () => tools.get(name)!, tell });
  const focus = () => table.el.focus({ preventScroll: true });
  const said = windowSaid(focus);
  const studio: Studio = {
    desk, picture: id, isForArea: ready === 'area', work, table, tool: () => name, colour: () => colour, shown: table.shown,
    use(next) { if (next === name) return; table.letGo(); tools.get(name)!.leave?.(); name = next; tools.get(name)!.take?.(); table.redraw(); tell('tool'); },
    paint(next) { if (next !== colour) { colour = next; tell('colour'); } },
    listen(on) { listeners.push(on); }, made(one) { came.push(one); },
    say: said.say, fail: (error) => said.fail(cause(error)),
    close() { isDone = true; shell.close(); },
  };
  const tools = new Map<ToolName, Tool>([moveTool(studio), ...areaTools(studio), ...strokeTools(studio), wordTool(studio)].map((tool) => [tool.name, tool]));
  const row: Row = areaButtons(studio);
  row.el.classList.add('edit-buttons');
  sideways(row.el);
  const side = sidePart(studio);
  const { rail, bar, update: show } = windowRail(tools, studio.use);
  const place = () => { const { open } = store.get(); return open && pictureOf(open, id); };

  function update(): void {
    head.update({ undo: work.canUndo(), redo: work.canRedo() });
    const there = place();
    foot.update({ size: work.now().picture, isSettled: there ? there.variant.state === 'picked' : null, canSave: work.isChanged() && !isSaving, isSaving });
    show(name);
    for (const tool of tools.values()) tool.update();
    row.update();
    side.update();
  }

  /** All that was brought back and is still in the work is in good hands from now on. What was undone again is not. */
  const settle = () => { for (const [kept, look] of back) if (work.comesFrom(look)) forget(kept); };

  async function keep(how = save): Promise<void> {
    // Another finger may press the button while a hand is at a stroke.
    if (!isSaving) table.finish();
    if (isSaving || !work.isChanged()) return;
    said.fail(null);
    shell.still(isSaving = true);
    update();
    try {
      await how(studio);
      settle();
    } catch (error) {
      shell.still(isSaving = false);
      update();
      focus();
      const other = otherWay(studio, home);
      said.fail(`Chưa lưu được. ${cause(error)} Phần vừa sửa vẫn còn ở đây.`, other ? { label: other.label, act: () => void keep(other.save) } : undefined);
    }
  }
  /** As a person closes it: what was done and not saved is asked about. */
  const leave = () => { table.finish(); if (work.isChanged()) ask.ask(); else studio.close(); };
  const ask = question({ keep: () => void keep(), drop: shell.close });
  const peek = (on: boolean) => { table.peek(on); head.peeks(table.isPeeking()); };

  shell.act({
    peek, leave, fit: table.fit, keep: () => void keep(),
    undo() { table.letGo(); work.undo(); }, redo() { table.letGo(); work.redo(); },
  });
  life.addEventListener('abort', store.subscribe(update));
  life.addEventListener('abort', () => {
    if (!isDone && work.isChanged()) { settle(); keepAside(id, work.now(), look); }
    store.setUnsaved(false);
    if (!came.length) return;
    store.setView({ chosen: came });
    desk.canvas.reveal([id, ...came]);
  });
  listenToEditKeys(life, { studio, tools: [...tools.values()], row, table, peek, keep: () => void keep(), leave, isBusy: () => isSaving, isAsking: ask.isOpen, stay: ask.stay });

  table.el.append(row.el, said.el);
  shell.fill(bar, rail, table.el, side.el, ask.el);
  update();
  // From here on the table tells of every other scale.
  foot.zoom(table.scale());
  focus();
  offer();
  return studio;

  /** What was closed without saving, the last time first. It stays until it is taken or closed, whatever is done meanwhile. */
  function offer(): void {
    const next = keptOf(id).find((one) => !back.has(one));
    if (!next) { said.offer(null); return; }
    const text = back.size ? 'Trước đó còn một lần sửa dở nữa.' : 'Lần trước sửa dở, chưa lưu.';
    said.offer(text, { label: 'Lấy lại', act() { table.finish(); work.step(next); back.set(next, work.now()); offer(); } });
  }
}
