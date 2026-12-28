/**
 * Puts an icon, a name and a version into a program file for Windows (PE, 64 bit). Windows has calls for that, a Mac has none. Everything else the file holds as
 * resources, like its mouse pointers, stays as it is.
 */
const [ICON, GROUP, VERSION] = [3, 14, 16];
const ENGLISH = 1033;

const up = (size, step) => Math.ceil(size / step) * step;
const filled = (data, step) => Buffer.concat([data, Buffer.alloc(up(data.length, step) - data.length)]);

/** Where things stand in the head of the file. */
function head(file) {
  const start = file.readUInt32LE(0x3c);
  const optional = start + 24;
  if (file.toString('latin1', start, start + 4) !== 'PE\0\0' || file.readUInt16LE(optional) !== 0x20b) throw new Error('This is no program for 64 bit Windows.');
  const directories = optional + 112;
  const first = optional + file.readUInt16LE(start + 20);
  const sections = Array.from({ length: file.readUInt16LE(start + 6) }, (_, n) => {
    const at = first + n * 40;
    return { at, name: file.toString('latin1', at, at + 8).replace(/\0+$/, ''), size: file.readUInt32LE(at + 8), address: file.readUInt32LE(at + 12), stored: file.readUInt32LE(at + 16), place: file.readUInt32LE(at + 20) };
  });
  return { optional, directories, sections, step: file.readUInt32LE(optional + 32), storedStep: file.readUInt32LE(optional + 36) };
}

/** A flat list of what stands in the tree: kind, number, language. */
function read(part, address) {
  const list = [];
  const walk = (at, path) => {
    if (part.readUInt16LE(at + 12)) throw new Error('A resource with a name instead of a number is not expected here.');
    for (let n = 0; n < part.readUInt16LE(at + 14); n++) {
      const [id, to] = [part.readUInt32LE(at + 16 + n * 8), part.readUInt32LE(at + 20 + n * 8)];
      if (to >= 0x80000000) { walk(to - 0x80000000, [...path, id]); continue; }
      const from = part.readUInt32LE(to) - address;
      const [kind, number, language] = [...path, id];
      list.push({ kind, number, language, data: Buffer.from(part.subarray(from, from + part.readUInt32LE(to + 4))) });
    }
  };
  walk(0, []);
  return list;
}

/** The other way round. The tree comes first, then what says where each thing lies, then the things. `address`: where all of it lies once the program runs. */
function write(list, address) {
  const by = (key, some) => [...new Map(some.map((one) => [one[key], some.filter((other) => other[key] === one[key])]))].sort(([a], [b]) => a - b);
  const tables = [];
  const leaves = [];
  let size = 0;
  /** Two passes over the same tree would have to agree: so each table only keeps what it points to, and the numbers come at the end. */
  const table = (some, [key, ...deeper]) => {
    const one = { at: size, entries: [] };
    tables.push(one);
    const groups = by(key, some);
    size += 16 + groups.length * 8;
    for (const [id, inside] of groups) one.entries.push({ id, to: deeper.length ? table(inside, deeper) : leaf(inside[0]) });
    return one;
  };
  const leaf = ({ data }) => { const one = { data, isLeaf: true }; leaves.push(one); return one; };
  table(list, ['kind', 'number', 'language']);
  let place = size;
  for (const one of leaves) { one.at = place; place += 16; }
  for (const one of leaves) { place = up(place, 8); one.lies = place; place += one.data.length; }
  const out = Buffer.alloc(place);
  for (const { at, entries } of tables) {
    out.writeUInt16LE(entries.length, at + 14);
    for (const [n, { id, to }] of entries.entries()) { out.writeUInt32LE(id, at + 16 + n * 8); out.writeUInt32LE(to.isLeaf ? to.at : to.at + 0x80000000, at + 20 + n * 8); }
  }
  for (const { at, lies, data } of leaves) { out.writeUInt32LE(address + lies, at); out.writeUInt32LE(data.length, at + 4); data.copy(out, lies); }
  return out;
}

/** An .ico file as a program keeps it: each size by itself, and a list of them under the number that Explorer looks for first. */
function iconParts(ico) {
  const count = ico.readUInt16LE(4);
  const group = Buffer.alloc(6 + count * 14);
  ico.copy(group, 0, 0, 6);
  const icons = Array.from({ length: count }, (_, n) => {
    const at = 6 + n * 16;
    ico.copy(group, 6 + n * 14, at, at + 12);
    group.writeUInt16LE(n + 1, 6 + n * 14 + 12);
    const [size, place] = [ico.readUInt32LE(at + 8), ico.readUInt32LE(at + 12)];
    return { kind: ICON, number: n + 1, language: ENGLISH, data: ico.subarray(place, place + size) };
  });
  return [...icons, { kind: GROUP, number: 1, language: ENGLISH, data: group }];
}

/** One block of the version: a length, the length of its value, whether that is text, a key, the value, and more blocks inside. Each begins at a multiple of 4. */
function block(key, value, isText, ...inside) {
  const text = Buffer.from(`${key}\0`, 'utf16le');
  const start = filled(Buffer.concat([Buffer.alloc(6), text]), 4);
  const whole = [start, value];
  for (const one of inside) { const size = whole.reduce((sum, { length }) => sum + length, 0); whole.push(Buffer.alloc(up(size, 4) - size), one); }
  const out = Buffer.concat(whole);
  out.writeUInt16LE(out.length, 0);
  out.writeUInt16LE(isText ? value.length / 2 : value.length, 2);
  out.writeUInt16LE(isText ? 1 : 0, 4);
  return out;
}

/** `version`: like 0.3.0. `words`: what the window with the properties of the file says, by the names Windows has for that. */
function versionBlock(version, words) {
  const [major, minor, patch] = version.split('.').map(Number);
  const numbers = Buffer.alloc(52);
  for (const [n, value] of [0xfeef04bd, 0x10000, major * 0x10000 + minor, patch * 0x10000, major * 0x10000 + minor, patch * 0x10000, 0x3f, 0, 0x40004, 1].entries()) numbers.writeUInt32LE(value, n * 4);
  const none = Buffer.alloc(0);
  const strings = Object.entries({ ...words, FileVersion: version, ProductVersion: version }).map(([name, value]) => block(name, Buffer.from(`${value}\0`, 'utf16le'), true));
  return block('VS_VERSION_INFO', numbers, false,
    block('StringFileInfo', none, true, block('040904b0', none, true, ...strings)),
    block('VarFileInfo', none, true, block('Translation', Buffer.from([0x09, 0x04, 0xb0, 0x04]), false)));
}

/** `file`: the program. `ico`: an icon file. Gives a new file. */
export function dress(file, { ico, version, words }) {
  const { optional, directories, sections, step, storedStep } = head(file);
  const [own, moved] = sections.slice(-2);
  // Electron has always been made like this: the resources, and behind them only the list of what is corrected when the program lies elsewhere in memory.
  if (own.name !== '.rsrc' || moved.name !== '.reloc' || file.length !== moved.place + moved.stored || file.readUInt32LE(directories + 4 * 8)) throw new Error('This program is built in another way than expected.');
  const old = read(file.subarray(own.place, own.place + own.stored), own.address);
  const kept = old.filter(({ kind }) => ![ICON, GROUP, VERSION].includes(kind));
  const data = write([...kept, ...iconParts(ico), { kind: VERSION, number: 1, language: ENGLISH, data: versionBlock(version, words) }], own.address);
  const stored = filled(data, storedStep);
  const out = Buffer.concat([file.subarray(0, own.place), stored, file.subarray(moved.place)]);
  const address = up(own.address + data.length, step);
  out.writeUInt32LE(data.length, own.at + 8);
  out.writeUInt32LE(stored.length, own.at + 16);
  out.writeUInt32LE(address, moved.at + 12);
  out.writeUInt32LE(own.place + stored.length, moved.at + 20);
  out.writeUInt32LE(data.length, directories + 2 * 8 + 4);
  out.writeUInt32LE(address, directories + 5 * 8);
  out.writeUInt32LE(file.readUInt32LE(optional + 8) + stored.length - own.stored, optional + 8);
  out.writeUInt32LE(up(address + moved.size, step), optional + 56);
  // Nobody looks at the sum of a program like this one, and Electron has none either.
  out.writeUInt32LE(0, optional + 64);
  return out;
}
