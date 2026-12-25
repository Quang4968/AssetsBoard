// Type check. TypeScript is not a dependency: set TYPESCRIPT to a typescript.js, or have VS Code installed.
import { existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const found = [
  process.env.TYPESCRIPT,
  '/Applications/Visual Studio Code.app/Contents/Resources/app/extensions/node_modules/typescript/lib/typescript.js',
  join(process.env.LOCALAPPDATA ?? '', 'Programs/Microsoft VS Code/resources/app/extensions/node_modules/typescript/lib/typescript.js'),
].find((path) => path && existsSync(path));
if (!found) { console.log('no TypeScript found, type check skipped'); process.exit(0); }
const ts = createRequire(import.meta.url)(found);
const root = import.meta.dirname;
// Types of Node, when some npm cache on this machine has them.
const cache = join(process.env.npm_config_cache ?? join(homedir(), '.npm'), '_npx');
const nodeTypes = [process.env.NODE_TYPES, ...(existsSync(cache) ? readdirSync(cache).map((d) => join(cache, d, 'node_modules/@types/node')) : [])].find((path) => path && existsSync(path));
const config = ts.parseJsonConfigFileContent(ts.readConfigFile(join(root, 'tsconfig.json'), ts.sys.readFile).config, ts.sys, root);
const only = process.argv.slice(2);
if (nodeTypes) Object.assign(config.options, { types: ['node'], typeRoots: [dirname(nodeTypes)] });
else {
  config.fileNames = config.fileNames.filter((name) => /[\\/]src[\\/](core|shared|web)[\\/]/.test(name));
  console.log('no @types/node found: src/server, dev and the tests are left out');
}
const program = ts.createProgram(config.fileNames, config.options);
const problems = ts.getPreEmitDiagnostics(program).filter((d) => !only.length || only.some((part) => d.file?.fileName.includes(part)));
if (problems.length) console.log(ts.formatDiagnostics(problems, { getCanonicalFileName: (f) => f, getCurrentDirectory: () => root, getNewLine: () => '\n' }));
console.log(`${problems.length} type problem(s), TypeScript ${ts.version}`);
process.exit(problems.length ? 1 : 0);
