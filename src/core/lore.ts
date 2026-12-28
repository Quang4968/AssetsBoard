/**
 * What an AI on this machine knows and a person lends to whoever writes the prompts: skills, and what was noted down about them and their projects. Both are
 * texts with a few lines about themselves at the top. They were written for other tools, so what they say is only read and never obeyed.
 */
import { oneLine } from './text.ts';

/** Letters of one text that go along. The programs it was made for stop about there as well. */
export const LONGEST = 24_000;
/** Letters of all of them. */
export const MOST = 80_000;
/** So much of what a text says of itself is shown. */
const ABOUT = 300;

/** `name` and `about` are empty when it does not say. `isClosed`: whoever made it does not allow it to be given to others. */
export interface Head { name: string; about: string; isClosed: boolean; body: string }

const BLOCK = /^\uFEFF?---[ \t]*\r?\n([^]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
const FIELD = /^([A-Za-z][\w-]*):(?:[ \t]+(.*))?$/;
/** The value stands on the lines below. */
const BELOW = /^[>|][+-]?\d?$/;

/** The lines between two `---` at the top say `name: …` and `description: …`, the rest is the text itself. */
export function headOf(text: string): Head {
  const [all = '', lines = ''] = BLOCK.exec(text) ?? [];
  const fields = new Map<string, string[]>();
  let last: string[] = [];
  for (const line of lines.split(/\r?\n/)) {
    const [, field, value = ''] = FIELD.exec(line) ?? [];
    if (field) fields.set(field.toLowerCase(), (last = BELOW.test(value.trim()) ? [] : [value])); else if (/^\s+\S/.test(line)) last.push(line);
  }
  const say = (field: string) => unquoted(oneLine((fields.get(field) ?? []).join(' '), ' '));
  const body = text.slice(all.length).replace(/^\uFEFF/, '').trim();
  return { name: shortened(say('name')), about: shortened(say('description') || firstOf(body)), isClosed: isClosed(say('license')), body };
}

/** Whether a licence keeps a text to the programs of its maker. */
export const isClosed = (license: string): boolean => /\bproprietary\b|\ball rights reserved\b/i.test(license);

function unquoted(text: string): string {
  const [, sign, inside] = /^(["'])(.*)\1$/.exec(text) ?? [];
  return sign === '"' ? inside!.replace(/\\(["\\])/g, '$1') : sign ? inside!.replaceAll(`''`, `'`) : text;
}
/** What it begins with, when it says nothing of itself. */
const firstOf = (body: string): string => oneLine(body.split(/\r?\n/).map((line) => line.replace(/^#+\s*/, '')).find((line) => /[\p{L}\p{N}]/u.test(line)) ?? '', ' ');
const shortened = (text: string): string => (text.length > ABOUT ? `${text.slice(0, ABOUT).replace(/\s+\S*$|[\uD800-\uDBFF]$/, '')}…` : text);

const LINK = /(?:^|[\s(`'"[])((?:\.\/)?(?:[\w-][\w.-]*\/)*[\w-][\w.-]*\.(?:md|txt))(?=$|[\s)`'"#\],;:.])/gim;
/** Texts beside it that a skill points to, each once, as they are written there. None of them leads out of its folder. */
export const linksIn = (body: string): string[] => [...new Set([...body.matchAll(LINK)].map(([, path]) => path!.replace(/^\.\//, '')))].filter((path) => !/(^|\/)SKILL\.md$/i.test(path));

/** As much of a text as goes along: it ends with a whole line, or at least with a whole sign, as half an emoji is no text that can be sent. */
export function cut(text: string, most = LONGEST): string {
  if (text.length <= most) return text;
  const end = text.lastIndexOf('\n', most);
  return text.slice(0, end > most / 2 ? end : most).replace(/[\uD800-\uDBFF]$/, '').trimEnd();
}
