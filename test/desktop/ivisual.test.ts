/** The package for the people of iVisual: what lies in it, and that it runs from there alone, in both ways that tich-hop.md names. */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { suite, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import type { startServer } from '../../src/server/server.ts';
import { packageOf } from '../../desktop/ivisual.mjs';
import { later, tempFolder } from '../server/help.ts';

const ROOT = join(import.meta.dirname, '../..');
const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const make = (out: string) => { execFileSync(process.execPath, [join(ROOT, 'desktop/ivisual.mjs'), '--out', out]); return join(out, packageOf(version)); };

suite('the package for iVisual', () => {
  test('it holds the module and its guides and nothing else, starts from there in both ways, and is the same each time', async (t) => {
    const folder = tempFolder(t);
    const app = join(folder, 'Ứng dụng của họ');
    const zip = make(join(folder, 'one'));
    assert.ok(readFileSync(zip).equals(readFileSync(make(join(folder, 'two')))));
    mkdirSync(app);
    execFileSync('tar', ['-xf', zip, '-C', app]);
    const board = join(app, 'asset-board');
    assert.deepEqual(readdirSync(app).sort(), ['asset-board', 'gui-ve-drive.md', 'nho-ai-viet.md', 'tich-hop.md']);
    assert.deepEqual(readdirSync(board).sort(), ['connector', 'core', 'package.json', 'server', 'shared', 'web']);
    assert.equal(existsSync(join(board, 'web/dev')), false);
    assert.equal(JSON.parse(readFileSync(join(board, 'package.json'), 'utf8')).version, version);
    // No link leads to a file that is not there, or into the repository, which not everybody can see.
    const links = readdirSync(app).filter((name) => name.endsWith('.md')).flatMap((name) => [...readFileSync(join(app, name), 'utf8').matchAll(/\]\(([^)]+)\)/g)].map(([, to]) => to!));
    assert.ok(links.includes('nho-ai-viet.md'));
    assert.deepEqual(links.filter((to) => (/^https:/.test(to) ? to.includes('AssetsBoard') : !to.startsWith('#') && !existsSync(join(app, to.split('#')[0]!)))), []);

    const project = join(folder, 'game');
    mkdirSync(project);
    const looks = async (address: string) => {
      const answer = await fetch(address);
      assert.match(answer.headers.get('content-security-policy') ?? '', /frame-ancestors[^;]* vscode-webview: vscode-file:/);
      assert.match(await answer.text(), /<title>Asset Board/);
    };
    const module: { startServer: typeof startServer } = await import(pathToFileURL(join(board, 'server/server.js')).href);
    const server = await module.startServer({ project, frameAncestors: ['vscode-webview:', 'vscode-file:'] });
    later(t, () => server.stop());
    await looks(server.address());
    await server.stop();

    const child = spawn(process.execPath, [join(board, 'server/main.js'), '--project', project, '--frame-ancestors', 'vscode-webview: vscode-file:', '--with-parent'], { stdio: ['pipe', 'pipe', 'inherit'] });
    later(t, () => { child.kill(); });
    const [line] = await once(createInterface(child.stdout), 'line');
    await looks(JSON.parse(line).address);
    child.stdin.end();
    assert.deepEqual(await once(child, 'exit'), [0, null]);
  });
});
