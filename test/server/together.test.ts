/** Two people with a machine each share a board through Git: one asks for pictures in two colours, the other one works on the same picture by hand. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { answer } from '../../dev/fake-agent.mjs';
import { covered } from '../../src/core/box.ts';
import { tilesOf } from '../../src/core/places.ts';
import type { Pixels } from '../../src/shared/types.ts';
import { git, serve, tempFolder, until } from './help.ts';
import { open } from './window.ts';

const PIXEL: Pixels = { data: new Uint8ClampedArray(4), width: 1, height: 1 };
type Window = Awaited<ReturnType<typeof open>>;
const full = ({ store }: Window) => store.get().open!;
const variants = (at: Window) => full(at).items.flatMap((item) => item.variants);
/** Pairs of pictures of which one covers the other by more than a corner. */
const hidden = (at: Window) => { const all = tilesOf(full(at)); return all.flatMap((a, n) => all.slice(n + 1).filter((b) => covered(a, b) > 0.25).map((b) => `${a.id} ${b.id}`)); };

/** The project of a person, and what is done with it in Git. */
function clone(at: string, name: string) {
  git(at, 'clone', '-q', 'chung.git', name);
  const folder = join(at, name);
  const commit = () => { git(folder, 'add', '-A', 'asset-board'); git(folder, 'commit', '-q', '-m', 'board'); };
  const share = () => { commit(); git(folder, 'push', '-q', 'origin', 'HEAD:main'); };
  /** Where Git gives up the server joins both sides, and only the commit is left to do. */
  const pull = async () => {
    try { git(folder, 'pull', '-q', '--no-rebase', '--no-edit', 'origin', 'main'); } catch {
      const left = () => git(folder, 'diff', '--name-only', '--diff-filter=U').trim().split('\n');
      await until(() => left().every((path) => !readFileSync(join(folder, path), 'utf8').includes('<<<<<<< ')));
    }
  };
  return { folder, commit, share, pull };
}

test('both have all of it afterwards, at the same places, and the agent of the one who asked draws what the text names', async (t: TestContext) => {
  const at = tempFolder(t);
  git(at, 'init', '-q', '--bare', '-b', 'main', 'chung.git');
  const [ours, theirs] = [clone(at, 'an'), clone(at, 'binh')];
  const an = await open(t, await serve(t, ours.folder));
  await an.store.createBoard('Đồ chơi');
  an.store.setBoard({ variants: 1 });
  await an.store.dropPictures(null, ['gau.png', 'tho.png'].map((name) => new File([name], name)));
  await an.store.flush();
  ours.share();
  await theirs.pull();
  const binh = await open(t, await serve(t, theirs.folder));
  const [bear, rabbit] = variants(an).map(({ id }) => id) as [string, string];

  const { request } = await an.store.makeRequest({ kind: 'again', pictures: [bear], wish: `nơ <màu> như @[${rabbit}]`, together: false, values: { màu: ['đỏ', 'vàng'] } });
  an.store.togglePick([bear]);
  await an.store.flush();
  const hand = await binh.store.addTouchedUp(bear, PIXEL, true);
  await binh.store.flush();
  theirs.commit();
  ours.share();
  await theirs.pull();

  // The page of Bình is open and hears of it.
  await until(() => full(binh).requests.length === 1 && hidden(binh).length === 0);
  assert.deepEqual([full(binh).elsewhere, full(binh).problems, tilesOf(full(binh)).length], [[request], [], 5]);
  await binh.store.flush();
  theirs.share();
  await ours.pull();
  await until(() => variants(an).some(({ id }) => id === hand));
  const [here, there] = [full(an), full(binh)];
  assert.deepEqual([here.layout.places, here.items, hidden(an)], [there.layout.places, there.items, []]);
  assert.deepEqual(variants(an).map(({ id, state, parent }) => [id, state, parent]), [[bear, 'picked', null], [hand, 'new', bear], [rabbit, 'new', null]]);

  // Drawn on the machine of An, where the text for the agent is.
  const text = readFileSync(join(ours.folder, `asset-board/boards/do-choi/requests/${request}.md`), 'utf8');
  assert.match(text, /change only this: nơ vàng như reference image 2\..*Reference image 2 shows another thing/);
  assert.deepEqual([...text.matchAll(/chỉ gửi 2 ảnh sau, đúng thứ tự: `[^`]*\/(\w+)\.png`, `[^`]*\/(\w+)\.png`/g)].map(([, one, two]) => [one, two]), [[bear, rabbit], [bear, rabbit]]);
  assert.equal((await answer(ours.folder, { slug: 'do-choi' })).length, 2);
  await until(() => variants(an).length === 5);
  assert.deepEqual([hidden(an), here.requests[0]!.shots.map(({ wish }) => wish)], [[], [`nơ đỏ như @[${rabbit}]`, `nơ vàng như @[${rabbit}]`]]);
});
