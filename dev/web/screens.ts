/**
 * The whole page on a project in memory: ?board=some|empty|none, &items=300, &theme=dark, &reading, &painter=ready (or another state of Painter: then ChatGPT
 * may be asked), &reports=asked|on|off (whether whoever makes this app is told what is decided), &keys=gemini,claude (AIs may write: those named have a key, and
 * ChatGPT needs a painter; `keys=` for none). With keys also &here=gemini,claude (those are asked on this machine), &gemini=out, &claude=apart (how the one there is,
 * see Local) and &link=gemini (the window that connects it is open). &update=there (or another state of Update: the app can replace itself). `store`, `desk`, `disk` and `agent` are on window; agent() draws what is waited for,
 * agent({ fail: 1 }) refuses the first one.
 */
import type { Keyed, Local, Painter, Update } from '../../src/shared/types.ts';
import { createDesk } from '../../src/web/app/desk.ts';
import { mountCanvas } from '../../src/web/canvas/canvas.ts';
import { linkTo } from '../../src/web/panels/link.ts';
import { mountPanels } from '../../src/web/panels/panels.ts';
import { fakeProject, type FakeOptions } from './fake.ts';

const query = new URLSearchParams(location.search);
const theme = query.get('theme') === 'dark' ? 'dark' : 'light';
document.documentElement.dataset.theme = theme;
const stateOf = (id: Keyed) => query.get(id) as Local['state'] | null;
const fake = await fakeProject({
  board: (query.get('board') ?? 'some') as FakeOptions['board'], items: Number(query.get('items') ?? 18), theme, reading: query.has('reading'), painter: query.get('painter') as Painter['state'] | null,
  reports: query.get('reports') as FakeOptions['reports'], keys: query.get('keys'), here: query.get('here') ?? '', locals: { gemini: stateOf('gemini'), claude: stateOf('claude') }, update: query.get('update') as Update['state'] | null,
});
const desk = createDesk(document.getElementById('app')!, fake.store);
mountCanvas(desk);
mountPanels(desk);
await fake.store.start();
const link = query.get('link') as Keyed | null;
if (link) void linkTo(desk, link);
Object.assign(window, { ...fake, desk, ready: true });
