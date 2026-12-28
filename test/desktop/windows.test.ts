/** The program file for Windows: its icon, its name and its version, put there without Windows. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ico } from '../../desktop/ico.mjs';
import { dress } from '../../desktop/resources.mjs';
import { encodePng } from '../../dev/png.mjs';

const [STEP, STORED] = [4096, 512];
const [POINTER, ICON, GROUP, VERSION, MANIFEST] = [1, 3, 14, 16, 24];
interface Resource { kind: number; number: number; language: number; data: Buffer }

/** The tree of resources as another program would write it: one table behind the other, each thing by itself. */
function tree(list: Resource[], address: number): Buffer {
  const [root, inner] = [16 + list.length * 8, 24];
  const [leaves, things] = [root + list.length * inner * 2, root + list.length * (inner * 2 + 16)];
  const out = Buffer.alloc(things + list.reduce((sum, { data }) => sum + data.length, 0));
  out.writeUInt16LE(list.length, 14);
  let place = things;
  for (const [n, { kind, number, language, data }] of list.entries()) {
    const [second, third, leaf] = [root + n * inner * 2, root + n * inner * 2 + inner, leaves + n * 16];
    for (const [at, id, to] of [[16 + n * 8, kind, second + 0x80000000], [second + 16, number, third + 0x80000000], [third + 16, language, leaf]] as const) { out.writeUInt32LE(id, at); out.writeUInt32LE(to, at + 4); }
    for (const at of [second, third]) out.writeUInt16LE(1, at + 14);
    out.writeUInt32LE(address + place, leaf);
    out.writeUInt32LE(data.length, leaf + 4);
    data.copy(out, place);
    place += data.length;
  }
  return out;
}

/** A program with some code, resources, and the list behind them. */
function program(resources: Resource[], last = '.reloc'): Buffer {
  const parts = [['.text', Buffer.from('the code')], ['.rsrc', tree(resources, STEP * 2)], [last, Buffer.from('what is corrected')]] as const;
  const [start, optional] = [0x80, 0x80 + 24];
  const head = Buffer.alloc(STORED * 2);
  head.write('MZ');
  head.writeUInt32LE(start, 0x3c);
  head.write('PE\0\0', start, 'latin1');
  for (const [at, value] of [[start + 6, parts.length], [start + 20, 240], [optional, 0x20b]] as const) head.writeUInt16LE(value, at);
  for (const [at, value] of [[optional + 32, STEP], [optional + 36, STORED]] as const) head.writeUInt32LE(value, at);
  const bodies: Buffer[] = [];
  let [address, place] = [STEP, head.length];
  for (const [n, [name, data]] of parts.entries()) {
    const stored = Buffer.concat([data, Buffer.alloc(STORED - (data.length % STORED))]);
    const at = optional + 240 + n * 40;
    head.write(name, at, 'latin1');
    for (const [more, value] of [[8, data.length], [12, address], [16, stored.length], [20, place]] as const) head.writeUInt32LE(value, at + more);
    const directory = ({ '.rsrc': 2, '.reloc': 5 } as Record<string, number>)[name];
    if (directory) { head.writeUInt32LE(address, optional + 112 + directory * 8); head.writeUInt32LE(data.length, optional + 116 + directory * 8); }
    bodies.push(stored);
    place += stored.length;
    address += Math.ceil(data.length / STEP) * STEP;
  }
  head.writeUInt32LE(address, optional + 56);
  return Buffer.concat([head, ...bodies]);
}

/** Reads it the way Windows does: by the addresses in the head, and never by the names of the parts. */
function look(file: Buffer) {
  const optional = file.readUInt32LE(0x3c) + 24;
  const sections = Array.from({ length: file.readUInt16LE(optional - 18) }, (_, n) => {
    const at = optional + 240 + n * 40;
    return { size: file.readUInt32LE(at + 8), address: file.readUInt32LE(at + 12), stored: file.readUInt32LE(at + 16), place: file.readUInt32LE(at + 20) };
  });
  const at = (address: number) => { const one = sections.find((part) => address >= part.address && address < part.address + part.size)!; return one.place + address - one.address; };
  const [root, list] = [file.readUInt32LE(optional + 112 + 16), file.readUInt32LE(optional + 112 + 40)];
  const found: Resource[] = [];
  const walk = (place: number, path: number[]) => {
    for (let n = 0; n < file.readUInt16LE(at(root) + place + 14); n++) {
      const [id, to] = [file.readUInt32LE(at(root) + place + 16 + n * 8), file.readUInt32LE(at(root) + place + 20 + n * 8)];
      if (to >= 0x80000000) { walk(to - 0x80000000, [...path, id]); continue; }
      const from = at(file.readUInt32LE(at(root) + to));
      const [kind = 0, number = 0, language = 0] = [...path, id];
      found.push({ kind, number, language, data: file.subarray(from, from + file.readUInt32LE(at(root) + to + 4)) });
    }
  };
  walk(0, []);
  return { sections, found, list: file.toString('latin1', at(list), at(list) + 17), whole: file.readUInt32LE(optional + 56) };
}
const get = (file: Buffer, kind: number) => look(file).found.filter((one) => one.kind === kind);

const picture = (size: number) => encodePng(Uint8Array.from(Array.from({ length: size * size }, (_, n) => [255, n % 256, 0, n ? 255 : 128]).flat()), size, size);
const OLD: Resource[] = [
  { kind: POINTER, number: 7, language: 0, data: Buffer.from('a pointer') }, { kind: ICON, number: 1, language: 1033, data: Buffer.from('the icon of Electron') },
  { kind: GROUP, number: 1, language: 1033, data: Buffer.from('its list') }, { kind: VERSION, number: 1, language: 1033, data: Buffer.from('45.8.2') },
  { kind: MANIFEST, number: 1, language: 1033, data: Buffer.from('<assembly/>') },
];
const words = { ProductName: 'Asset Board', FileDescription: 'Asset Board' };

test('the program has the icon, the name and the version of this app, and all else it had', () => {
  const file = dress(program(OLD), { ico: ico([picture(16), picture(48), picture(256)]), version: '1.2.3', words });
  assert.deepEqual([get(file, POINTER), get(file, MANIFEST)].map(([one]) => String(one!.data)), ['a pointer', '<assembly/>']);
  const [group] = get(file, GROUP);
  assert.deepEqual([group!.data.readUInt16LE(4), group!.data[6], group!.data[20], group!.data[34]], [3, 16, 48, 0], 'three sizes, and 256 is written as 0');
  const icons = get(file, ICON);
  assert.deepEqual(icons.map(({ number, data }) => [number, data.length]), [0, 1, 2].map((n) => [group!.data.readUInt16LE(6 + n * 14 + 12), group!.data.readUInt32LE(6 + n * 14 + 8)]), 'the list says which is which, and how large');
  const said = get(file, VERSION)[0]!.data;
  assert.deepEqual([said.length, said.readUInt32LE(40), said.readUInt32LE(48), said.readUInt32LE(52)], [said.readUInt16LE(0), 0xfeef04bd, 1 * 0x10000 + 2, 3 * 0x10000]);
  const text = said.toString('utf16le');
  for (const one of ['ProductName', 'Asset Board', 'FileVersion', '1.2.3']) assert.ok(text.includes(one), one);
  assert.ok(!text.includes('45.8.2'));
});

test('what stands behind the resources moves along when they grow, and Windows still finds it', () => {
  const file = dress(program(OLD), { ico: ico([picture(16), picture(64), picture(256)]), version: '1.2.3', words });
  const { sections, list, whole } = look(file);
  assert.equal(list, 'what is corrected');
  for (const [n, one] of sections.entries()) {
    const next = sections[n + 1];
    assert.equal(next?.address ?? whole, Math.ceil((one.address + one.size) / STEP) * STEP, 'one part begins in memory where the one before ends');
    assert.equal(next?.place ?? file.length, one.place + one.stored, 'and so in the file');
  }
});

test('small sizes of the icon are kept the old way, with their colours and what can be seen through', () => {
  const file = ico([picture(16), picture(256)]);
  const [place, size] = [file.readUInt32LE(18), file.readUInt32LE(14)];
  const small = file.subarray(place, place + size);
  assert.deepEqual([small.readUInt32LE(0), small.readUInt32LE(4), small.readUInt32LE(8), small.length], [40, 16, 32, 40 + 16 * 16 * 4 + 16 * 4]);
  const last = 40 + 15 * 16 * 4;
  assert.deepEqual([...small.subarray(last, last + 8)], [0, 0, 255, 128, 0, 1, 255, 255], 'the first row comes last, and blue comes first');
  assert.equal(file.toString('latin1', file.readUInt32LE(34) + 1, file.readUInt32LE(34) + 4), 'PNG');
});

test('a program that is made in another way is left alone', () => {
  assert.throws(() => dress(program(OLD, '.more'), { ico: ico([picture(16)]), version: '1.2.3', words }), /built in another way/);
  assert.throws(() => dress(Buffer.alloc(2048), { ico: ico([picture(16)]), version: '1.2.3', words }), /no program for 64 bit Windows/);
});
