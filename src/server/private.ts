/** Takes out of a text what is nobody's business outside of this machine: accounts, addresses, names of machines, and where files lie. What is left still helps to find a fault. */

/** The part before the @, and before the :// below, has an end to its length: in a picture that was pasted as text it would be looked for from every sign to the very end. */
const MAIL = /[^\s<>"'`(),;:@]{1,64}@[^\s<>"'`(),;:@]+\.[a-z]{2,}/gi;
const ADDRESS = /\b[a-z][\w+.-]{0,30}:\/\/[^\s"'`<>()]+/gi;
/** What OpenAI calls a person, a company or a project of theirs, in the middle of an error. */
const ACCOUNT = /\b(?:org|user|proj)[-_][a-z\d]{20,}\b/gi;
/** Another machine that has the project open. Macs are called after whoever owns them. */
const MACHINE = /Máy “[^”]*”/g;
/** A path in quotes: up to the last folder before the quote that ends it. A name may hold such a sign itself. */
const QUOTED = /(["'`])(?:[a-z]:[\\/]|~?[\\/])(?:(?!\1(?:$|[\s,;:.)\]]))[^\n])*[\\/]/gim;
/** Anywhere else, blanks included: up to the last folder in the line. What stands behind a name of ours stays, and so does the / between two words. */
const BARE = /(?<![\p{L}\p{N}_.~/\\-]|trang:|dự án:|app:)(?:[a-z]:[\\/]|~?[\\/])(?=\S)[^"'`“”‘’():;,\n]*[\\/]/gimu;

/** `places`: folders and addresses that have a name of their own here, `trang:`, `dự án:` or `app:`. They keep what comes behind it. */
export function createHider(places: [place: string, name: string][]): (text: string) => string {
  const known = places
    // On Windows an agent writes its paths with the other sign.
    .flatMap(([place, name]) => [...new Set([place, place.replaceAll('\\', '/')])].flatMap((one) => [one, encodeURI(one)]).flatMap((one) => [`file:///${one}`, `file://${one}`, one].map((whole) => [whole, name] as const)))
    .filter(([place]) => place.length > 1)
    // The longest first: the project may lie in the home folder.
    .sort(([a], [b]) => b.length - a.length);
  return (text) => known.reduce((words, [place, name]) => words.replaceAll(place, name), text)
    .replace(MACHINE, 'Máy khác').replace(MAIL, '(e-mail)').replace(ACCOUNT, '(tài khoản)').replace(ADDRESS, '(địa chỉ)').replace(QUOTED, '$1…/').replace(BARE, '…/');
}

/** Where no folder has a name of its own. */
export const nowhere = createHider([]);
/** For the log, whatever another program or a server has said: no more than its first words, and nothing of whom it is about or of what they typed. */
export const plainly = (words: string): string =>
  nowhere(words.split(/[;,]?\s*(?:body|content-type)=/i, 1)[0]!).replace(/"[^"]*"|“[^”]*”/g, '"…"').replace(/\b[\w-]*\d[\w-]{11,}\b/g, '…').replace(/\s+/g, ' ').trim().slice(0, 200);
