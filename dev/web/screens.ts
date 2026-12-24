/**
 * The whole page on a project in memory: ?board=some|empty|none, &items=300, &theme=dark, &reading. `store`, `desk`, `disk` and `agent` are on
 * window; agent() draws what is waited for, agent({ fail: 1 }) refuses the first one.
 */
import { createDesk } from '../../src/web/app/desk.ts';
import { mountCanvas } from '../../src/web/canvas/canvas.ts';
import { mountPanels } from '../../src/web/panels/panels.ts';
import { fakeProject, type FakeOptions } from './fake.ts';

const query = new URLSearchParams(location.search);
const theme = query.get('theme') === 'dark' ? 'dark' : 'light';
document.documentElement.dataset.theme = theme;
const fake = await fakeProject({ board: (query.get('board') ?? 'some') as FakeOptions['board'], items: Number(query.get('items') ?? 18), theme, reading: query.has('reading') });
const desk = createDesk(document.getElementById('app')!, fake.store);
mountCanvas(desk);
mountPanels(desk);
await fake.store.start();
Object.assign(window, { ...fake, desk, ready: true });
