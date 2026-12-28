/** The page on the server, both as they are: an old board, and several windows on one project. */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { suite, test, type TestContext } from 'node:test';
import { answer } from '../../dev/fake-agent.mjs';
import { tilesOf } from '../../src/core/places.ts';
import { LOCK } from '../../src/server/lock.ts';
import type { BoardFull } from '../../src/shared/types.ts';
import { png, serve, sleep, tempFolder, tree, until } from './help.ts';
import { open } from './window.ts';

const NOW = '2026-12-20T09:00:00.000Z';
/** As the first version of Asset Board wrote it: an empty line between two fields. */
const text = (value: object) => `${JSON.stringify(value, null, 2).replace(/,\n {2}(?=")/g, ',\n\n  ')}\n`;
const picture = (id: string, more: object = {}) => ({
  id, file: `${id}.png`, width: 412, height: 380, state: 'new', slot: null, requestId: 'R001kqvm', model: null, parent: null, check: false, createdAt: NOW, ...more,
});
const row = (id: string, n: number, variants: object[]) =>
  ({ format: 1, id, rank: `n${n}`, code: String(60 + n), name: `Món ${id}`, note: 'gỗ', wanted: 1, size: 224, start: 1, variants });
/** As it was before there were `also`, `wish` and `extra`, or `named`, `fill` and `area`. */
const shot = (name: string, items: string[], state: string, from: string | null = null) => ({
  file: `${name}.png`, items, columns: items.length, rows: 1, width: 96 * items.length, height: 96,
  prompt: 'a toy', from, state, reason: state === 'failed' ? 'Hết lượt' : null,
});
const asked = (id: string, shots: object[]) => ({ format: 1, id, mode: 'sheet', styleId: 'mem', createdAt: NOW, shots });

/** A project from the days of the table: no layout, and no word of it anywhere. */
function oldProject(t: TestContext): string {
  const project = tempFolder(t);
  const rows = [
    row('gau', 0, [picture('gau1', { state: 'picked', slot: 1 }), picture('gau2'), picture('gau3', { state: 'rejected' })]),
    row('xe', 1, [picture('xe1'), picture('xe2', { parent: 'xe1', requestId: 'R002kqvm' })]),
    row('vit', 2, [picture('vit1', { requestId: null, width: 900, height: 120 })]), row('coc', 3, []), row('den', 4, []),
  ];
  const first = [shot('R001kqvm-s01', ['gau', 'xe'], 'done'), shot('R001kqvm-s02', ['coc'], 'failed')];
  const second = [shot('R002kqvm-s01', ['xe'], 'done', 'xe1'), shot('R002kqvm-s02', ['coc', 'den'], 'waiting')];
  const drawn = ['gau1', 'gau2', 'gau3', 'xe1', 'xe2', 'vit1'].flatMap((id) => [`images/${id}.png`, `thumbs/${id}.png`]);
  const files: Record<string, string | Buffer> = {
    '.gitignore': '/.lock\n/trash/\n/boards/*/inbox/\n/boards/*/requests/*.md\n/exports/*/tong-quan-*.png\n*.tmp\n',
    'styles/mem/style.json': text({ format: 1, id: 'mem', name: 'Mềm', rules: 'soft', refs: [] }),
    'boards/do-choi/do-choi.assetboard': text({
      format: 1, id: 'k3v9x0a1b2', name: 'Đồ chơi', styleId: 'mem', variants: 2, mode: 'sheet', template: '<ten>, <mo_ta>',
      export: { pattern: '{ma}-{so}', useSize: true, square: false, margin: 4, overview: true },
    }),
    ...Object.fromEntries(rows.map((one) => [`boards/do-choi/items/${one.id}.json`, text(one)])),
    'boards/do-choi/requests/R001kqvm.json': text(asked('R001kqvm', first)),
    'boards/do-choi/requests/R002kqvm.json': text(asked('R002kqvm', second)),
    'boards/do-choi/requests/R002kqvm.md': '# Yêu cầu R002kqvm\n',
    ...Object.fromEntries(drawn.map((path) => [`boards/do-choi/${path}`, png()])),
  };
  for (const [path, data] of Object.entries(files)) {
    mkdirSync(join(project, 'asset-board', path, '..'), { recursive: true });
    writeFileSync(join(project, 'asset-board', path), data);
  }
  return project;
}

const LAYOUT = 'asset-board/boards/do-choi/layout.json';
/** What is in each file, and when it was written. Whoever writes at the moment leaves a mark that goes with him. */
const snapshot = (project: string) => Object.fromEntries(tree(project).filter((path) => !path.endsWith(`/${LOCK}`) && !path.endsWith('/'))
  .map((path) => [path, `${statSync(join(project, path)).mtimeMs} ${readFileSync(join(project, path)).toString('base64')}`]));
const saved = (project: string) => (JSON.parse(readFileSync(join(project, LAYOUT), 'utf8')) as BoardFull['layout']).places;

function overlaps(full: BoardFull): string[] {
  const all = tilesOf(full).filter(({ variant }) => variant?.state !== 'rejected');
  return all.flatMap((a, n) => all.slice(n + 1).filter((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).map((b) => `${a.id} ${b.id}`));
}

suite('windows', { concurrency: true }, () => {
  test('a board from before the canvas opens, finds places, saves them once, and no other file is touched', async (t) => {
    const project = oldProject(t);
    const before = snapshot(project);
    assert.equal(Object.keys(before).some((path) => path.includes('layout')), false);
    const server = await serve(t, project);
    const { store, places, texts } = await open(t, server);
    const { open: full } = store.get();
    assert.deepEqual([full!.items.length, full!.problems, texts()], [5, [], []]);
    assert.deepEqual(full!.requests[1]!.shots.map(({ also, wish, extra, named, fill, area }) => [also, wish, extra, named, fill, area]), Array(2).fill([[], '', false, [], {}, null]));
    // Six pictures and one place each for three that are to come: the one that failed is still needed.
    assert.deepEqual([Object.keys(places()).length, overlaps(full!)], [9, []]);
    await until(() => existsSync(join(project, LAYOUT)));
    const first = snapshot(project);
    assert.deepEqual(saved(project), places());
    assert.deepEqual(Object.keys(first).filter((path) => first[path] !== before[path]), [LAYOUT]);

    // A second window has nothing to add, nor has anybody after some looks at the folder.
    const second = await open(t, server);
    await sleep(1500);
    assert.deepEqual([second.places(), snapshot(project)], [places(), first]);
    // Nor when the project is opened again later.
    for (const page of [store, second.store]) page.stop();
    await server.stop();
    const again = await open(t, await serve(t, project));
    await sleep(700);
    assert.deepEqual([again.places(), snapshot(project)], [places(), first]);
    assert.deepEqual(tree(project).filter((path) => !(path in first)), [`asset-board/${LOCK}`].filter((path) => existsSync(join(project, path))));
  });

  test('two windows that move pictures, and one on another server that may only look, all end with the same places', async (t) => {
    const project = oldProject(t);
    const server = await serve(t, project);
    const [an, binh] = [await open(t, server), await open(t, server)];
    await until(() => existsSync(join(project, LAYOUT)));
    const looks = await open(t, await serve(t, project));
    assert.equal(looks.store.get().project!.writer, false);
    const all = [an, binh, looks];
    /** What each window shows, and what the file holds. */
    const now = () => [...all.map(({ places }) => places()), saved(project)].map((one) => JSON.stringify(Object.entries(one).sort()));
    const everywhere = async (what: string, holds: (places: BoardFull['layout']['places']) => boolean) => {
      const isSettled = () => all.every(({ places }) => holds(places())) && new Set(now()).size === 1;
      await until(isSettled, 15_000).catch(() => assert.fail(`${what}: ${now().join('\n')}`));
    };
    await everywhere('at the start', () => true);

    // At the same time, each its own.
    an.store.place({ gau1: [1000, 1000] });
    binh.store.place({ xe1: [-1000, 1000], vit1: [-1000, 1300] });
    await everywhere('different pictures', (at) => String([at.gau1, at.xe1, at.vit1]) === '1000,1000,-1000,1000,-1000,1300');
    an.store.place({ gau1: [1, 1] });
    binh.store.place({ gau1: [2, 2] });
    await everywhere('the same picture', (at) => ['1,1', '2,2'].includes(String(at.gau1)));

    // Asked for in one window, moved there at once, drawn by the agent: the same place everywhere.
    const { request } = await an.store.makeRequest({ kind: 'items', items: ['vit'] });
    const coming = () => tilesOf(an.store.get().open!).filter((tile) => tile.coming?.request.id === request).map(({ id }) => id);
    const [first, second] = coming();
    an.store.place({ [first!]: [3000, 3000] });
    await everywhere('a picture to come', (at) => String(at[first!]) === '3000,3000' && at[second!] !== undefined);
    const kept = an.places()[second!];
    await answer(project, { slug: 'do-choi' });
    const has = ({ store }: typeof an, id: string) => store.get().open!.items.some(({ variants }) => variants.some((one) => one.id === id));
    await until(() => all.every((page) => has(page, first!) && has(page, second!)), 15_000);
    await everywhere('the pictures that came', (at) => String(at[first!]) === '3000,3000' && String(at[second!]) === String(kept));
    assert.deepEqual(all.map(({ store }) => overlaps(store.get().open!)), [[], [], []]);
    assert.deepEqual(all.flatMap(({ texts }) => texts()).filter((said) => !said.startsWith('Đã nhận')), []);
  });
});
