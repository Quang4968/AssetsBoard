/** The list of a library is there before its files, as after a pull in Git: once they come, every place that shows one of them shows it, without the page being loaded anew. */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { png } from '../../server/help.ts';
import { dist } from '../page.ts';
import { act, begin, file, js, openWindow, page, see, STYLE } from './librarypage.ts';

/** Where a picture of the style stands, and whether it can be seen. */
const shown = () => js<Record<string, boolean>>(`Object.fromEntries([...document.querySelectorAll('img')].filter((one) => one.src.includes('/late/')).map((one) => [[
  one.closest('.library-tile') ? 'window' : one.closest('.library-look') ? 'side' : one.closest('.library-based') ? 'base in the card' : one.closest('.refs') ? 'reference in the card' : one.closest('.library-few') ? 'few in the card'
    : one.closest('.prompt-base') ? 'base in the box' : one.closest('.prompt-samples') ? 'sample in the box' : one.closest('.prompt-refs') ? 'reference in the box' : '?', one.src.split('/').at(-1)].join(' '), one.complete && one.naturalWidth > 0]))`);

act('pictures that come later are seen in the box, in the card and in the open window', async () => {
  await begin('', { names: ['ao_dai', 'mu', 'kiem', 'khien'], refs: 0, bases: [0], base: 0 });
  await js(`store.api.refUrl = (style, file) => '/late/' + file;
    disk.styles.set('${STYLE}', { ...disk.styles.get('${STYLE}'), refs: ['${file(3)}'] }); disk.lost = { '${STYLE}': ${JSON.stringify([0, 1, 2, 3].map(file))} }; disk.emit({ type: 'changed', slug: 'do-choi' });`);
  await see(`store.get().project.lost['${STYLE}']?.length === 4 && store.get().project.styles[0].refs.length === 1`, 'that they are missing');
  await js(`desk.prompt.open('áo dài'); store.setView({ right: 'style' })`);
  await openWindow();
  await js(`document.querySelector('.library-tile[data-file="${file(1)}"]').click()`);
  await see(`[...document.querySelectorAll('img')].filter((one) => one.src.includes('/late/')).length >= 8 && [...document.querySelectorAll('img')].filter((one) => one.src.includes('/late/')).every((one) => one.complete)`, 'that they were looked for');
  const before = await shown();
  assert.deepEqual(new Set(Object.values(before)), new Set([false]));
  mkdirSync(join(dist, 'late'), { recursive: true });
  for (const n of [0, 1, 2, 3]) writeFileSync(join(dist, 'late', file(n)), png());
  await js(`disk.lost = {}; disk.emit({ type: 'changed', slug: 'do-choi' })`);
  await see(`!store.get().project.lost['${STYLE}']`, 'that they are here');
  await see(`[...document.querySelectorAll('img')].filter((one) => one.src.includes('/late/')).every((one) => one.complete && one.naturalWidth > 0)`, 'all of them').catch(async () => assert.fail(JSON.stringify(await shown(), null, 1)));
  const now = await shown();
  for (const place of Object.keys(before)) assert.equal(now[place], true, place);
  for (const place of ['window', 'side', 'base in the card', 'reference in the card', 'base in the box', 'reference in the box']) assert.ok(Object.keys(before).some((one) => one.startsWith(place)), `${place} was looked at`);
  // Each of them was an error of the page as long as its file was not there.
  page.errors.splice(0);
});
