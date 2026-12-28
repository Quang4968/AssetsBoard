/**
 * Everything the parts of Asset Board agree on: the files on disk, the HTTP protocol between page and server,
 * the messages between page and host, and the store the screens read. Data only, no logic.
 */

/** Version of the files on disk. A newer number is refused, never rewritten. */
export const FORMAT = 1;
/** The highest one of a request, see formatOf in core/files.ts: a version from before there were named pictures (2), ChatGPT (3) or a base (4) would write it without them. */
export const REQUEST_FORMAT = 4;
/** Version of the contract between the module and the app that hosts it. */
export const CONTRACT = 1;

/** All files live under this folder of the project. */
export const HOME = 'asset-board';
export const BOARD_EXT = '.assetboard';
/** Pictures the image tool takes along with one call: those of the style, and those of the board a new one is drawn from. */
export const MAX_PICTURES = 4;
/** Reference pictures of one style. One of the four stays free for the picture a new version starts from. */
export const MAX_REFS = 3;
/** Pictures in the library of one style. */
export const MOST_LIBRARY = 300;
/** Items drawn on one sheet. */
export const SHEET_ITEMS = 6;
/** Minutes one picture takes, on a sharing machine as with ChatGPT (measured 41 to 61 s). */
export const MINUTES_PER_SHOT = 1;
/** Pictures that ChatGPT draws at the same time. Twelve at once took no longer than one (measured 45 to 60 s). */
export const AT_ONCE = 6;

export type Id = string;

// ---------------------------------------------------------------- files on disk

/** `asset-board/styles/<id>/style.json`, pictures beside it in `refs/`. */
export interface StyleSet {
  format: number;
  id: Id;
  name: string;
  /** English sentence(s) added to every prompt. */
  rules: string;
  /** File names inside `refs/`, at most MAX_REFS. A file that is taken off this list stays on the disk: a request may still name it. */
  refs: string[];
}

/**
 * `asset-board/styles/<id>/library.json`: a whole set of pictures in this style, of which a few go along with each new one. A file of its own: 0.4.0 drops what it does
 * not know from style.json.
 */
export interface Library {
  format: number;
  /** The id of its style. */
  id: Id;
  /** By the id of a board: the picture that everything new on it is drawn from. File names in `refs/` of the style. */
  base: Record<Id, string>;
  /** By file name. */
  pictures: Sample[];
}
export interface Sample {
  /** In `refs/` of the style, called after its pixels. A file that leaves the list stays on the disk: a request may still name it. */
  file: string;
  /** Where it came from: its folders and its name, without the ending. */
  name: string;
  /** What it shows, in a few words, by an AI or the person. Empty until somebody has looked. */
  words: string;
  /** It is or was a base. It is not picked as an example. */
  isBase?: true;
}

/** item: item by item, in each every picture with its new versions right behind it. origin: new versions to the right of what they come from. tidy: straightened where they lie. */
export type Arrangement = 'item' | 'origin' | 'tidy' | 'grid' | 'row' | 'column';

/** `asset-board/boards/<slug>/<slug>.assetboard` */
export interface Board {
  format: number;
  id: Id;
  name: string;
  styleId: Id | null;
  /** Pictures asked for per item and request. */
  variants: number;
  mode: ShotMode;
  /** How everything on the canvas is put in order whenever pictures are asked for. own: not at all, somebody has laid it out themselves. */
  order: Arrangement | 'own';
  /** Sentence with `<ten>`, `<mo_ta>` marks that starts every prompt. It can name pictures as `@[id]` and hold marks of the person's own. */
  template: string;
  export: ExportPreset;
}

export interface ExportPreset {
  /** File name without extension: `{ma}`, `{ten}`, `{bo}` (the board's name), `{so}` (item.start + slot - 1), `{so2}` (the same with two digits). */
  pattern: string;
  /** true: shrink each picture so its longest side is the item's `size`. A smaller picture stays as it is. */
  useSize: boolean;
  /** true: centre the picture on a square canvas. */
  square: boolean;
  /** Empty border of the square canvas, in percent of its side. */
  margin: number;
  /** Also write one overview picture with every exported item. */
  overview: boolean;
}

/** `asset-board/boards/<slug>/items/<id>.json`: one small file per item keeps merges small. */
export interface Item {
  format: number;
  id: Id;
  /** Place on the board, see core/rank.ts. Two people can add and move rows without touching a file in common. */
  rank: string;
  /** The game's own code or number for the item, may be empty. */
  code: string;
  name: string;
  /** What makes this item different: colour, material, pose. */
  note: string;
  /** How many pictures the game needs of it. */
  wanted: number;
  /** Longest side in px when exported; null keeps the picture's own size. */
  size: number | null;
  /** Number of its first exported picture: 1, or higher when the game already has pictures of this item. */
  start: number;
  variants: Variant[];
}

/** `asset-board/boards/<slug>/layout.json`: where the pictures lie on the canvas. A file of its own, so that moving them touches no item. */
export interface Layout {
  format: number;
  /** The id of its board. */
  id: Id;
  /**
   * By the id of the picture, which it has already while it is being drawn. One that left the board keeps its place: it may
   * come back with an undo.
   */
  places: Record<Id, Spot>;
  /** Two people have moved the same pictures, and Git has made one file of both: that is the order of neither. Whoever reads it next puts it right. */
  isMixed?: true;
}
/** Left top corner of a picture's frame, in whole px of the canvas. */
export type Spot = [x: number, y: number];

/** picked: settled on, it will be exported. rejected: turned down, the canvas hides it. */
export type VariantState = 'new' | 'picked' | 'rejected';

export interface Variant {
  id: Id;
  /** File name in `images/`, same name in `thumbs/`. */
  file: string;
  width: number;
  height: number;
  state: VariantState;
  /**
   * Number of a picked picture, null for others: the lowest one that no picked picture of the item has, so that a picture
   * picked instead of another takes its place and its file name. When a picked picture goes and no more are left than the
   * item needs, one with a number above `wanted` moves down too, so it does not matter which of the two was clicked first.
   * Exported number = item.start + slot - 1.
   */
  slot: number | null;
  /** Request that made it; null for one that a person brought, or made out of `parent`. */
  requestId: Id | null;
  /** Model the tool reported, when known. */
  model: string | null;
  /** The variant it was redone from. */
  parent: Id | null;
  /**
   * Somebody should look at it: the cut was uncertain (no transparency, or a sheet that did not split into the expected number), or only a part was asked
   * for and all of it is new, see Shot.area.
   */
  check: boolean;
  /** For a picture from the inbox the time of its file, so that two windows that take it in write the same. */
  createdAt: string;
}

/** sheet: up to SHEET_ITEMS items on one picture. single: one item per picture. */
export type ShotMode = 'sheet' | 'single';
/** failed: the tool refused or the picture was unusable, can be asked for again. cancelled: the person gave up on it. */
export type ShotState = 'waiting' | 'done' | 'failed' | 'cancelled';
/** Who draws. chat: the agent that gets the text of a request from the person. chatgpt: ChatGPT on this machine, which the board asks by itself. */
export type Artist = 'chat' | 'chatgpt';

/** `asset-board/boards/<slug>/requests/R001kqvm.json`, with the text for the agent beside it in `R001kqvm.md`. */
export interface Request {
  /** Higher than FORMAT where an older version would lose something of it. */
  format: number;
  /** R001 and up per board, with four letters behind it (R001kqvm): two people may both make the next one before they share their work. People see R001. */
  id: Id;
  mode: ShotMode;
  /** The style it was made with. Its rules are in the prompts, so its pictures go with them even when the board changes its style meanwhile. */
  styleId: Id | null;
  /** Set when ChatGPT was asked last. Then its text is no work for a chat agent. */
  by?: 'chatgpt';
  createdAt: string;
  shots: Shot[];
}

/** One call of the image tool. */
export interface Shot {
  /** File name the agent must write in `inbox/`, e.g. `R001kqvm-s01.png`. */
  file: string;
  /** Item per cell, left to right then top to bottom. */
  items: Id[];
  columns: number;
  rows: number;
  width: number;
  height: number;
  prompt: string;
  /** The variant it is a new version of. Its picture is sent along. */
  from: Id | null;
  /** More variants whose pictures are sent along, behind the one of `from`: one new picture is made out of all of them. */
  also: Id[];
  /**
   * Variants that its words name with `@`, and behind them those that a new item shall be like, see Ask.like: likeOf in core/status.ts tells them apart. Their pictures
   * are sent along as well, behind those of `from` and `also`.
   */
  named: Id[];
  /** What the person typed for this very picture, a named picture as `@[id]`. Empty when it was asked for in the words of the board's template. */
  wish: string;
  /** What stood for the marks a person made up in the template, e.g. { "màu": "đỏ" } for `<màu>`. */
  fill: Record<string, string>;
  /** File in `images/` that shows the picture of `from` with one part outlined: only that part shall be drawn anew. */
  area: string | null;
  /** An item on it had all the settled pictures it needs when this one was asked for: the person wants to see another all the same. */
  extra: boolean;
  /**
   * The pictures of the style that go along, behind those of the board: file names in its `refs/`. Without it as many of StyleSet.refs as find room. A version that
   * does not know it draws with those, which does no harm.
   */
  samples?: string[];
  /** The picture of the style that this one is drawn from, the first of all that go along. Then `samples` is there too. */
  base?: string;
  state: ShotState;
  /** Why it failed, in the tool's own words. */
  reason: string | null;
  /** So often it was asked for again after it had failed. Not there for 0. Tells two tries that end the same way apart, see Report.once. */
  tries?: number;
}

// ---------------------------------------------------------------- HTTP, page to server

export interface BoardSummary { slug: string; name: string; items: number }

export interface BoardFull {
  slug: string;
  board: Board;
  /** From top to bottom: by rank, then by id. */
  items: Item[];
  requests: Request[];
  layout: Layout;
  /** Files that could not be read (e.g. a Git conflict), as sentences for the person. */
  problems: string[];
  /** Items whose file cannot be read for now. Their pictures wait. The id of the board among them stands for the file of its layout. */
  unreadable: Id[];
  /** Requests made on another machine: their text is not here, and their pictures come to that machine. */
  elsewhere: Id[];
  /** Sorted by file. Also outlined parts that an open request of this machine sends along. In no file: the server looks each time. */
  missing: Missing[];
}

/** A file in `images/` that the board names and that is not there. It may still be on its way, e.g. with a pull in Git. */
export interface Missing {
  file: string;
  /** The small one, in `thumbs/`, is there. */
  hasSmall: boolean;
  /** What the image tool had drawn, as it is called in `asset-board/trash/` of this machine: the picture can be cut out of it once more. Null when it is not there. */
  original: string | null;
}

/** GET /api/project */
export interface Project {
  /** Absolute path of the project folder, with forward slashes. */
  root: string;
  name: string;
  boards: BoardSummary[];
  styles: StyleSet[];
  /** Of those styles that have one. */
  libraries: Library[];
  /** Styles whose library is there and cannot be read for now, e.g. because of a conflict in Git: whether a board has a base stands in there. */
  unread: Id[];
  /** By style: pictures that it, its library or a request that is still open names and whose file is not there. */
  lost: Record<Id, string[]>;
  /** false: another window writes this project, everything here is read only. */
  writer: boolean;
  /** Key that only reads: used in the address of pictures and events. */
  readKey: string;
  /** This server can open a folder of the project in Finder or Explorer by itself. */
  opens: boolean;
  /** This server may ask ChatGPT on this machine to draw. */
  paints: boolean;
  /** This server can have an AI write what a picture is drawn from. */
  writes: boolean;
  /** Who draws as long as the person has not chosen. */
  usual: Artist;
  /** Whether what is decided and what goes wrong is told to whoever makes this app. Null where nobody would get it. */
  reports: Reports | null;
}

export interface Reports {
  /** null: the person was not asked yet. Until they agree nothing is kept and nothing is sent. */
  isOn: boolean | null;
  /** Letters by chance that stand for this machine in every row. */
  machine: string;
}

/**
 * One row for whoever makes this app: something a person decided, or something that went wrong. Words as the person reads them. Never a picture, an account
 * or a path. The server puts to it what is the same for all: the machine, the version, the project.
 */
export interface Report {
  kind: 'decision' | 'error';
  at: string;
  /** What was done, or where it went wrong. */
  what: string;
  board?: string;
  item?: string;
  code?: string;
  /** Name of the style. */
  style?: string;
  /** Who drew, or is to draw. */
  artist?: string;
  /** What was typed. */
  words?: string;
  /** Pictures or items it is about. */
  count?: number;
  /** Seconds: from the moment a picture came until somebody decided about it, or from the request until it came. */
  after?: number;
  more?: string;
  /** Of an error: the sentence the person saw, what was behind it, and what they had done last. */
  shown?: string;
  cause?: string;
  doing?: string;
  /** Every window that sees it tells it, and only the first one counts. It stands for just this happening, and never gets into a row. */
  once?: string;
}

/**
 * Something an AI on this machine knows and the person can lend to whoever writes the prompts: a skill, or what was noted down about them or a project. Nothing of
 * it goes anywhere unless they have chosen it.
 */
export interface Lore {
  /** Stands for its file. */
  id: Id;
  /** Whose it is. shared: of every program on this machine. own: the person brought it. */
  from: 'claude' | 'chatgpt' | 'gemini' | 'shared' | 'own';
  kind: 'skill' | 'notes';
  name: string;
  /** What it says of itself. */
  about: string;
  /** The plugin or the project it belongs to, null for the person's own. */
  of: string | null;
  /** It belongs to the project that is open. */
  isHere: boolean;
  /** Where its file is, with ~ for the home folder. */
  place: string;
  /** Letters that go along. `isCut`: it has more, and they stay here. */
  size: number;
  isCut: boolean;
  isOn: boolean;
}

/** ChatGPT on this machine, as far as the server knows it. */
export interface Painter {
  /**
   * looking: nobody has asked yet, or the answer is on its way. missing: there is no ChatGPT app. old: there is one that cannot be asked from outside.
   * out: nobody is signed in, or OpenAI does not take that sign-in any more. signing: the page to sign in is open in the browser. offline: OpenAI cannot be
   * reached. free: the plan of this account draws nothing here. spent: nothing is left until `back`. capped: nothing is left of what the company allows, and
   * only whoever runs its account can change that. ready: it draws.
   */
  state: 'looking' | 'missing' | 'old' | 'out' | 'signing' | 'offline' | 'free' | 'spent' | 'capped' | 'ready';
  /** The address the person signed in with, null when it is not known. */
  account: string | null;
  /** As OpenAI calls it, e.g. `plus`. */
  plan: string | null;
  /** The company whose account it is, null for one of the person's own. The same address may have both. */
  company: string | null;
  /** Stands for all three. What was agreed to for one account says nothing about another. Null while nobody is known to be signed in. */
  who: string | null;
  /** What the next picture costs: some of what the plan allows for, credits that were bought beside it, or money, by the price of the API. */
  pays: Pays;
  /** Percent of what the plan allows for now, and when it begins anew. */
  used: number | null;
  back: string | null;
  /** Files of the shots that are being drawn or wait for their turn, on every board of the project. */
  drawing: string[];
  /** Why nothing new is begun for now, as a sentence. It goes on by itself. */
  waits: string | null;
}
/** An AI that can write what a picture is drawn from. chatgpt: the one that draws as well, as Painter says. */
export interface Writer {
  id: 'chatgpt' | 'gemini' | 'claude';
  /**
   * How it is asked. here: the one on this machine writes, with the account of the person, and no key is needed, see Local. key: over the web, with a key of the
   * person's own. Null: nobody has said yet which of the two. ChatGPT is always the one here.
   */
  way: 'here' | 'key' | null;
  /** The end of the key, to tell it from another one. Null when there is none, and for ChatGPT. */
  key: string | null;
}
export type Keyed = Exclude<Writer['id'], 'chatgpt'>;
/**
 * Gemini or Claude on this machine, as far as the server knows. Gemini answers through the Antigravity CLI of Google, which the server starts by itself. Claude answers in
 * the Claude app: Anthropic wants no other program to ask with the account of a person, so the person sends the question there, and Claude fetches it from the board
 * through a connector and brings the words back.
 */
export interface Local {
  /**
   * looking: nobody has asked yet. missing: the program is not here. getting: it is being fetched, `done` percent of it. old: it is there, but too old. out: nobody is
   * signed in. signing: the page to sign in is open in the browser. apart: the Claude app is here and has no connector to the board. asleep: it has one, but is not
   * running. offline: its maker cannot be reached. spent: nothing is left of the plan until `back`. ready: it writes.
   */
  state: 'looking' | 'missing' | 'getting' | 'old' | 'out' | 'signing' | 'apart' | 'asleep' | 'offline' | 'spent' | 'ready';
  done: number | null;
  back: string | null;
  /** Of what is being asked through the Claude app. sent: the person still has to send the sentence there. read: Claude has fetched the question and is at it. */
  asked: 'sent' | 'read' | null;
}
/**
 * What the person has the server do about it. get: fetches the program, or opens the page where the app can be got. signIn: opens the page to sign in. join: hands the
 * connector to the Claude app, which asks the person whether they want it. open: brings the Claude app up once more, with the sentence for what is being asked.
 */
export type LocalStep = 'get' | 'signIn' | 'join' | 'open';
/**
 * words: better words in place of those that were typed, about these pictures or about something new. `area`: see Ask. `isNew`: the pictures are examples for something new.
 * notes: what each of these items looks like.
 */
export type Wish = { kind: 'words'; words: string; pictures: Id[]; together: boolean; area?: string | null; isNew?: true } | { kind: 'notes'; items: Id[] };
/** What came of it. `lent`: how many skills and notes went along. */
export type Written = { lent: number } & ({ kind: 'words'; text: string } | { kind: 'notes'; notes: { id: Id; note: string }[] });
/** unknown: OpenAI does not say how much is left of the plan. Once it does, and nothing is left, whoever agreed to this is asked anew. */
export type Pays = 'plan' | 'unknown' | 'credits' | 'api';
/** What a person agrees to: whose account draws, and what a picture costs there. */
export interface Terms { who: string; pays: Pays }

/** The rules an AI proposes for a style after it has seen its library: in English for the image tool, and the same in a sentence or two for the person. */
export interface Proposal { rules: string; meaning: string }
/** What an AI saw on one sheet of a library. `proposal`: null when it was not asked for, or wrote nothing that can be used. */
export interface Look { words: { file: string; words: string }[]; proposal: Proposal | null }

/** A newer version of this app, as far as the program around the server knows. Only the packed app has it, see ServerOptions.updates. */
export interface Update {
  /** The number of the program that runs. */
  version: string;
  system: 'mac' | 'windows';
  /** none: nothing newer is known. there: it can be fetched. getting: it is on its way, `done` percent of it. ready: it lies here, checked. installing: the app is about to close. */
  state: 'none' | 'looking' | 'there' | 'getting' | 'ready' | 'installing';
  /** The newer one. `news`: what each version above this one has brought, the newest first. */
  next: { version: string; size: number; news: { version: string; lines: string[] }[] } | null;
  done: number | null;
  /** Why the last step came to nothing, as a sentence. */
  trouble: string | null;
  /** That is about an install which was begun and did not come to its end: this is still the old version. */
  isUndone?: true;
  /** This copy cannot be replaced by itself, and `trouble` says why. */
  isByHand: boolean;
  /** The new one will lie in the Applications folder and not where this one is. */
  isMoving: boolean;
  /** This is the first start of this version after an update from in here. */
  isFresh: boolean;
}
/** look: asks whether there is one. get: fetches it. install: closes the app and opens the new one. page: opens the page with the files in the browser. */
export type UpdateStep = 'look' | 'get' | 'install' | 'page';

export interface InboxFile {
  file: string;
  size: number;
  modified: number;
  /** Nobody can use it: for 45 s it has been no whole picture or an empty text, or it is larger than 40 MB. */
  broken?: true;
}

/** Lines of GET /api/events (server-sent events, one JSON object per message). */
export type ServerEvent =
  /** `program`: the build whose pages the server hands out. A page that hears of another one is out of date. `painter`: where Project.paints is true. `update`: only in the packed app. */
  | { type: 'hello'; writer: boolean; program?: string; painter?: Painter; update?: Update }
  /** A finished picture or a status text arrived in a board's inbox. */
  | { type: 'inbox'; slug: string; file: InboxFile }
  /** Files changed outside the page (Git, another window), or the style the board uses: load the board and the project again. An empty slug: only the project. */
  | { type: 'changed'; slug: string }
  | { type: 'writer'; writer: boolean }
  /** Something about ChatGPT, or about what it draws, is another now. */
  | { type: 'painter'; painter: Painter }
  | { type: 'update'; update: Update };

/**
 * The page's only way to the server. Every call throws ApiError when the server says no.
 *
 * GET    /api/project
 * GET    /api/events?k=<read key>&page=<page id>
 * POST   /api/boards                         {name, styleId}           -> BoardFull
 * GET    /api/boards/:slug                                             -> BoardFull
 * PUT    /api/boards/:slug                   Board
 * DELETE /api/boards/:slug                                             (moved to asset-board/trash/)
 * PUT    /api/boards/:slug/items             Item[]                    (one file each)
 * DELETE /api/boards/:slug/items             Id[]
 * PUT    /api/boards/:slug/layout            Layout
 * PUT    /api/boards/:slug/requests/:id      {request, text}
 * GET    /api/boards/:slug/inbox                                       -> InboxFile[]
 * GET    /api/boards/:slug/inbox/:file                                 -> bytes
 * DELETE /api/boards/:slug/inbox/:file                                 (after it was taken in)
 * PUT    /api/boards/:slug/images/:file      PNG bytes
 * PUT    /api/boards/:slug/thumbs/:file      PNG bytes
 * PUT    /api/boards/:slug/exports/:file?from=<what it shows>  PNG bytes  -> {changed, kept, moved: boolean, path: string}
 * GET    /api/boards/:slug/exports                                     -> string[], the PNG files there
 * DELETE /api/boards/:slug/exports/:file                               (moved to asset-board/trash/)
 * PUT    /api/boards/:slug/png/:file         PNG bytes                 -> {file: string, path: string}, under another name when that one is taken
 * PUT    /api/styles/:id                     StyleSet
 * PUT    /api/styles/:id/refs/:file          PNG bytes
 * PUT    /api/styles/:id/library             Library
 * POST   /api/styles/:id/look                {by, files, sheet, wantsRules, terms}  -> Look  (`sheet`: a PNG in base64; only where Project.writes is true)
 * POST   /api/open                           {path}                    (opens a folder, only where Project.opens is true)
 * GET    /api/painter                                                  -> Painter, asked anew  (this and the next three only where Project.paints is true)
 * POST   /api/painter/signin                                           -> Painter  (opens the page to sign in, in the person's browser)
 * POST   /api/painter/app                                              (opens the page where the ChatGPT app can be got)
 * PUT    /api/reports                        Report[]                  (this and the next one only where Project.reports is there)
 * PUT    /api/reports/on                     {isOn}
 * POST   /api/boards/:slug/draw              {requests, terms}         -> Painter  (has ChatGPT draw what these requests wait for)
 * POST   /api/boards/:slug/write             {by, wish, terms}         -> Written  (this one and all below only where Project.writes is true)
 * GET    /api/writers                                                  -> Writer[]
 * PUT    /api/writers/:id                    {key} or {way}            -> Writer[]  (tries the key first; null forgets the one that is there)
 * POST   /api/writers/:id/page                                         (opens the page where its keys are made, in the person's browser)
 * GET    /api/writers/:id/here                                         -> Local, asked anew
 * POST   /api/writers/:id/here               {step}                    -> Local
 * GET    /api/lore                                                     -> Lore[]
 * GET    /api/lore/:id                                                 -> {text}, just what goes along of it
 * PUT    /api/lore/on                        {ids}
 * POST   /api/lore?name=                     bytes of a text or a zip  -> {id}
 * DELETE /api/lore/:id                                                 (only what the person brought)
 * POST   /api/update                         {step}                    (only in the packed app; answers at once, the event `update` tells what comes of it)
 * GET    /img/<path under asset-board/>?k=<read key>                   -> picture, for <img>
 *
 * Every /api call carries `Authorization: Bearer <token>` and `X-Page: <page id>`; a write is announced as `changed`
 * to every other page. An error answers {error: string} with a sentence the person can read.
 *
 * Status 412: the board, layout, item, request or style file is not the one this page read or wrote last, and it was left alone.
 * The page reads again, joins both (core/merge.ts) and saves what is still different; an answer once received counts as read.
 * Status 409: the file cannot be read.
 * Status 424: an AI cannot be asked the way it is connected, see Writer.way: nobody has chosen one, nobody is signed in there, or its key is not taken. The page
 * offers the window where that is put right.
 */
export interface Api {
  project(): Promise<Project>;
  createBoard(name: string, styleId: Id | null): Promise<BoardFull>;
  loadBoard(slug: string): Promise<BoardFull>;
  saveBoard(slug: string, board: Board): Promise<void>;
  deleteBoard(slug: string): Promise<void>;
  saveItems(slug: string, items: Item[]): Promise<void>;
  deleteItems(slug: string, ids: Id[]): Promise<void>;
  saveLayout(slug: string, layout: Layout): Promise<void>;
  saveRequest(slug: string, request: Request, text: string): Promise<void>;
  inbox(slug: string): Promise<InboxFile[]>;
  readInbox(slug: string, file: string): Promise<Blob>;
  clearInbox(slug: string, file: string): Promise<void>;
  putPicture(slug: string, folder: 'images' | 'thumbs', file: string, png: Blob): Promise<void>;
  /**
   * `from` names the picture and the way it was exported. A file that a person changed by hand since the board wrote it stays
   * as it is (`kept`) while `from` is the same; when another picture takes its name, the old file goes to the trash first (`moved`).
   */
  putExport(slug: string, file: string, png: Blob, from: string): Promise<{ changed: boolean; kept: boolean; moved: boolean; path: string }>;
  exported(slug: string): Promise<string[]>;
  dropExport(slug: string, file: string): Promise<void>;
  /** One picture as a file to take along. What is there is never written over: somebody may be working on it. */
  savePng(slug: string, file: string, png: Blob): Promise<{ file: string; path: string }>;
  saveStyle(style: StyleSet): Promise<void>;
  putRef(styleId: Id, file: string, png: Blob): Promise<void>;
  saveLibrary(library: Library): Promise<void>;
  /** `sheet`: these pictures on one, each with its number from 1 on, in this order. Fails like `write`. */
  lookAtLibrary(styleId: Id, by: Writer['id'], files: string[], sheet: Blob, wantsRules: boolean, terms: Terms | null, signal: AbortSignal): Promise<Look>;
  /** The path is relative to the project folder, like in the message `reveal`. */
  openFolder(path: string): Promise<void>;
  painter(): Promise<Painter>;
  signIn(): Promise<Painter>;
  getApp(): Promise<void>;
  /**
   * The pictures come through the inbox, like those of the chat agent. What is drawn already is not begun once more. `terms`: what the person has agreed to.
   * With another account, or when it would cost more, nothing more is begun.
   */
  /** For whoever makes this app. Kept only when the person has agreed. */
  report(rows: Report[]): Promise<void>;
  agree(isOn: boolean): Promise<void>;
  draw(slug: string, requests: Id[], terms: Terms): Promise<Painter>;
  /** Fails with NeverMind once `signal` says that nobody wants it any more. `terms`: for ChatGPT alone. */
  write(slug: string, by: Writer['id'], wish: Wish, terms: Terms | null, signal: AbortSignal): Promise<Written>;
  writers(): Promise<Writer[]>;
  /** The key is tried first. Null: the one that is there is forgotten. */
  keepKey(id: Keyed, key: string | null): Promise<Writer[]>;
  /** Opens the page where keys for this AI are made, in the person's browser. */
  openKeyPage(id: Keyed): Promise<void>;
  useWay(id: Keyed, way: 'here' | 'key'): Promise<Writer[]>;
  local(id: Keyed): Promise<Local>;
  stepTo(id: Keyed, step: LocalStep): Promise<Local>;
  lore(): Promise<Lore[]>;
  readLore(id: Id): Promise<string>;
  /** These and no others go along from now on. */
  lend(ids: Id[]): Promise<void>;
  /** `name`: of the file. It is lent from then on. */
  bringLore(name: string, data: Blob): Promise<void>;
  dropLore(id: Id): Promise<void>;
  stepUpdate(step: UpdateStep): Promise<void>;
  /** Address for an <img>. */
  pictureUrl(slug: string, folder: 'images' | 'thumbs', file: string): string;
  refUrl(styleId: Id, file: string): string;
  /** Of a picture in `asset-board/trash/`. */
  trashUrl(file: string): string;
  events(listen: (event: ServerEvent) => void): () => void;
}

// ---------------------------------------------------------------- pictures

/** A picture in memory, four bytes per pixel: red, green, blue, alpha. Colours are not multiplied with alpha. */
export interface Pixels { data: Uint8ClampedArray; width: number; height: number }
/** Part of a picture in its pixels. `right` and `bottom` are the first column and row outside. */
export interface Frame { left: number; top: number; right: number; bottom: number }

/** One object cut out of a picture, trimmed to its pixels. */
export interface Cut { png: Blob; thumb: Blob; width: number; height: number }

export interface TakenIn {
  /** One entry per cell, null where nothing was found. */
  cuts: (Cut | null)[];
  /** The file had real transparency. */
  transparent: boolean;
  /** True when someone should look at the cut. */
  check: boolean;
}

export interface OverviewEntry { png: Blob; label: string; width: number; height: number }

/** Runs in a worker, never blocks the page. */
export interface Pictures {
  /** Splits a finished picture into its objects. cells = columns x rows, used = how many of them hold an item. */
  takeIn(picture: Blob, columns: number, rows: number, used: number): Promise<TakenIn>;
  /** A picture dropped in by hand, or a style reference: decoded, trimmed when it has transparency, re-encoded as PNG. */
  normalise(picture: Blob, longest: number): Promise<Cut>;
  /** The pixels of a picture, exactly as they are in its file. */
  open(picture: Blob): Promise<Pixels>;
  /** A part of a picture, just as large as the frame says. */
  cut(picture: Blob, frame: Frame): Promise<Cut>;
  /** A picture that was worked on, as files. Trimmed when its background is see-through, unless it has to stay `whole`. */
  finish(picture: Pixels, whole?: boolean): Promise<Cut>;
  /**
   * The original with only one part of the new picture in it, see Shot.area. Everything around that part stays pixel for pixel. `inside`: see Store.keepArea.
   * Null when the new picture does not fit: it shows something else around the part.
   */
  graft(original: Blob, came: Blob, inside: Blob): Promise<Cut | null>;
  /** The picture as it is exported. */
  exportPicture(png: Blob, options: { size: number | null; square: boolean; margin: number }): Promise<Blob>;
  /** One PNG with every item in the right relative size and its name below. */
  overview(entries: OverviewEntry[], title: string): Promise<Blob>;
  /** A picture for a library: like normalise, with letters that stand for just these pixels. Null when it is too small to show anything. */
  sample(picture: Blob, longest: number): Promise<{ png: Blob; mark: string } | null>;
  /** Pictures on one sheet, each with its number from 1 on. */
  contact(pictures: Blob[]): Promise<Blob>;
}

// ---------------------------------------------------------------- host

/** What the hosting app puts in the address as `#ikame=<base64url JSON>`; read once, then removed. */
export interface HostStart {
  token: string;
  theme?: 'light' | 'dark';
  /** Slug of the board to open, e.g. when the person opened a .assetboard file. */
  board?: string;
}

/** window.parent.postMessage from the page. `source` is always 'ikame-asset-board'. */
export type PageMessage =
  | { source: 'ikame-asset-board'; type: 'ready'; contract: number }
  | { source: 'ikame-asset-board'; type: 'dirty'; dirty: boolean }
  /** Put this text (and files) in the chat box. */
  | { source: 'ikame-asset-board'; type: 'askAgent'; text: string; files: string[] }
  /** Show a file in Finder or Explorer. The path is relative to the project folder. */
  | { source: 'ikame-asset-board'; type: 'reveal'; path: string };

/** From the host. `source` is always 'ikame-host', anything else is ignored. */
export type HostMessage =
  | { source: 'ikame-host'; type: 'theme'; theme: 'light' | 'dark' }
  /** What this host can do, sent after 'ready'. Without it the page offers the copy button only. */
  | { source: 'ikame-host'; type: 'can'; askAgent?: boolean; reveal?: boolean };

export interface Host {
  start: HostStart;
  can: { askAgent: boolean; reveal: boolean };
  post(message: PageMessage): void;
  listen(on: (message: HostMessage) => void): () => void;
  /** Loads the page anew, once everything is saved and nobody has anything in hand. */
  renew(): void;
}

// ---------------------------------------------------------------- store, what the screens see

/** Items of the list: all / not enough settled pictures / pictures to come or failed / a picture that may be cut wrong. */
export type Filter = 'all' | 'todo' | 'waiting' | 'check';
/** What lies behind the pictures, to see how they stand out. */
export type Backdrop = 'theme' | 'white' | 'grey' | 'dark' | 'warm';
export type LeftCard = 'items' | 'boards';
export type RightCard = 'style' | 'export' | 'waiting';

export interface ViewState {
  /** The list of items: which of them, and the text typed in its search box. */
  filter: Filter;
  search: string;
  /** Pictures chosen on the canvas, by their ids. Those that are still to come can be chosen as well. */
  chosen: Id[];
  /** What the canvas shows beside the pictures: names, arrows from a picture to its new versions, the dotted ground. */
  names: boolean;
  arrows: boolean;
  dots: boolean;
  backdrop: Backdrop;
  /** Pictures that were turned down are there too. */
  rejected: boolean;
  /** Cards at the sides. On a small window one of them at most. */
  left: LeftCard | null;
  right: RightCard | null;
  /** The item whose form stands in the left card in place of the list. */
  item: Id | null;
  /** Text in the paste-a-table window, null while it is closed. */
  pasting: string | null;
  /** Who shall draw, once the person has said so. See app/way.ts for what holds until then. */
  artist: Artist | null;
  /** The same for who writes. */
  writer: Writer['id'] | null;
  /** Whatever is asked for is written by them first, and drawn from that. */
  writesFirst: boolean;
}

export interface Notice {
  id: number;
  kind: 'info' | 'done' | 'error';
  text: string;
  /** The notice has a button that hands over every open request of this machine at once. */
  offersAll?: true;
  /** It tells that these requests were handed over. It goes when one of them is taken back, or when all their pictures are here. */
  asks?: Id[];
  /** The notice has a button that takes back the last step. It goes with the next step. */
  undoes?: true;
  /** Everything was put in order by itself. The notice has a button that puts it back where it lay before. */
  putsBack?: true;
  /** From now on everything stays where it is, see Board.order. The notice has a button to go on with the order it had until then. */
  staysPut?: Arrangement;
  /** The notice has a button that opens this folder, where the page can do that. */
  folder?: string;
  /** The files of these pictures are missing. The notice has a button that restores those that can be, and goes when none of them is missing any more. */
  restores?: Id[];
  /** It names a file of the person's own that is no part of the project: whoever makes this app does not hear of it. */
  isPrivate?: true;
}

export type NoticeMore = Pick<Notice, 'offersAll' | 'asks' | 'undoes' | 'putsBack' | 'staysPut' | 'folder' | 'restores' | 'isPrivate'>;

export interface AppState {
  /** False until the project is loaded. */
  ready: boolean;
  /** Set when the project could not be loaded. */
  failure: string | null;
  theme: 'light' | 'dark';
  /** What the hosting app does for the page. */
  can: Host['can'];
  /** False when the server has not been heard for some seconds: nothing new comes in until it is back. */
  connected: boolean;
  project: Project | null;
  open: BoardFull | null;
  view: ViewState;
  canUndo: boolean;
  canRedo: boolean;
  /** Null where Project.paints is false, and until the server has told. */
  painter: Painter | null;
  /** The AIs that can write what is drawn, and what of this machine can be lent to them. Null until somebody has asked, see Store.lookAtWriters. */
  writers: Writer[] | null;
  lore: Lore[] | null;
  /** Those of them that are on this machine, as they were when somebody last looked. */
  locals: Partial<Record<Keyed, Local>>;
  /** Requests that ChatGPT was asked for and does not draw any more, e.g. because Asset Board was closed meanwhile. */
  left: Id[];
  /** Null where this app does not bring itself up to date, and until the server has told. */
  update: Update | null;
  /** What the module is doing in the background, e.g. taking in pictures. */
  working: string | null;
  notices: Notice[];
}

/** One line of a pasted table. */
export interface TableRow { code: string; name: string; note: string; wanted: number; size: number | null; start: number }

export interface ExportLine {
  itemId: Id;
  variantId: Id;
  file: string;
  /** What the item asks for, null when its size is not used. */
  size: number | null;
  /** Longest side the picture will really have: less than `size` when it was drawn smaller. In a square: the side it fills together with its margin. */
  longest: number;
}
/** What stands in the way of an export. `itemId`: the item to go to, null when it is not about one. `pictureId`: the picture to go to, in place of the form of its item. */
export interface ExportProblem { text: string; itemId: Id | null; pictureId?: Id }
export interface ExportPlan {
  lines: ExportLine[];
  /** Nothing is written while there is one. */
  problems: ExportProblem[];
  /** Worth a look, e.g. more pictures picked than wanted, pictures smaller than their size. */
  hints: ExportProblem[];
}
/** Counted without the overview: written, same and kept together are all pictures of the export. */
export interface ExportResult {
  written: number;
  same: number;
  folder: string;
  /** Files that somebody changed by hand after an earlier export. They were left as they are. */
  kept: string[];
  /** Files that somebody changed or put there, and whose name another picture has now. They are in the trash. */
  moved: string[];
  /** Other pictures in the folder: of earlier exports, or put there by somebody. */
  old: string[];
}

/** What an ask can have besides, whatever it is about. */
export interface AskMore {
  /** What shall stand for each mark that a person made up, e.g. { "màu": ["đỏ", "vàng"] }: everything is drawn once with every value. */
  values?: Record<string, string[]>;
  /** So many versions, in place of the number the board has. */
  versions?: number;
  /** What the person said about the pictures of the library: these go along, those do not. `isOff`: none of them. */
  samples?: { pinned: string[]; out: string[]; isOff?: true };
}
/** What the person asks for in the box at the bottom. In its words a picture stands as `@[id]`, see core/words.ts. */
export type Ask = AskMore & (
  /** Pictures of these items, in the words of the board's template. */
  | { kind: 'items'; items: Id[] }
  /**
   * New versions of pictures on the canvas, `wish` says what shall be different. `together`: one new picture out of all of them, for the item of
   * the first. `area`: of the one picture only the outlined part, see Shot.area.
   */
  | { kind: 'again'; pictures: Id[]; wish: string; together: boolean; area?: string | null }
  /**
   * An item that is not on the board yet. `idea`: what the person typed before an AI made `text` of it. The item is called after that. `like`: pictures of the board
   * that go along as examples: it shall look as if it belonged to them, and be none of them.
   */
  | { kind: 'new'; text: string; idea?: string; like?: Id[] });
/** `line`: the sentence for the chat. */
export interface Asked { line: string; request: Id }

/** A picture of the library that goes along. `why`: the words it was found by; null: the person pinned it; empty: it is only typical. */
export interface Picked { file: string; why: string[] | null }
/** What a request would do, shown before it is made. `samples`: each once, over all it draws. `base`: the file of the picture it draws from. Both are left out where there is nothing. */
export interface RequestPlan { items: Id[]; shots: number; pictures: number; minutes: number; problem: string | null; samples?: Picked[]; base?: string }

export interface Store {
  /** Loads the project; again after a failure. */
  start(): Promise<void>;
  get(): AppState;
  /** Called after every change, at most once per microtask. */
  subscribe(listen: (state: AppState) => void): () => void;
  api: Pick<Api, 'pictureUrl' | 'refUrl'>;

  // boards
  openBoard(slug: string): Promise<void>;
  createBoard(name: string): Promise<void>;
  renameBoard(name: string): void;
  deleteBoard(slug: string): Promise<void>;
  /** variants, mode, order, template, export, styleId */
  setBoard(patch: Partial<Pick<Board, 'variants' | 'mode' | 'order' | 'template' | 'styleId'>> & { export?: Partial<ExportPreset> }): void;

  // items and pictures, all undoable. Pictures are named by their ids.
  /** Returns the ids of the new items. */
  addItems(rows: TableRow[]): Id[];
  editItem(id: Id, patch: Partial<Pick<Item, 'code' | 'name' | 'note' | 'wanted' | 'size' | 'start'>>): void;
  removeItems(ids: Id[]): void;
  moveItem(id: Id, toIndex: number): void;
  /** Settles on these pictures, or frees them when they all are settled. An item that needs one picture lets go of the one it had. */
  togglePick(pictures: Id[]): void;
  /** Turns these pictures down, or takes them back when they all are. */
  toggleReject(pictures: Id[]): void;
  /** Gives pictures to another item: on a sheet the model may have drawn things in another order. */
  movePictures(pictures: Id[], toItemId: Id): void;
  /** Puts pictures elsewhere on the canvas. `joins`: a small step that follows the last one is one with it, as with the arrow keys. */
  place(places: Record<Id, Spot>, joins?: boolean): void;
  /** The same around pictures that were just asked for: it is a part of that step, and taken back with it. */
  placeAround(places: Record<Id, Spot>): void;
  /** `last`: the very last step or nothing, for a notice that names it. Otherwise one that has nothing left to take back is passed over. */
  undo(last?: boolean): void;
  redo(): void;

  // making pictures
  planRequest(ask: Ask): RequestPlan;
  /**
   * Writes the request files. The places for its pictures are on the canvas from then on. `ready`: what has to be settled before, e.g. whose account draws. As
   * long as that takes an undo is meant for this request, and no other board takes the place of this one. When it fails nothing is made.
   */
  makeRequest(ask: Ask, ready?: () => Promise<void>): Promise<Asked>;
  /**
   * Asks again for the pictures of these requests that failed or never came, in the words the items have now. What no item needs any more is given up. One line for all of
   * them. Empty when the person gave up on all of it meanwhile.
   */
  resumeRequests(ids: Id[], ready?: () => Promise<void>): Promise<string>;
  /** Give up on the pictures of a request that have not come. */
  stopRequest(id: Id): void;
  /** Has ChatGPT draw these requests, which wait for pictures. `terms`: what the person has agreed to. */
  paint(ids: Id[], terms: Terms): Promise<void>;
  /** Asks anew how ChatGPT is, unless that was done less than so many ms ago. `painter` tells. */
  lookAtPainter(within?: number): Promise<void>;
  /** Opens the page to sign in, or the one where the app can be got, in the person's browser. */
  signIn(): Promise<void>;
  getApp(): Promise<void>;

  // words by an AI, where Project.writes is true
  /** Asks who can write and what can be lent to them. `writers` and `lore` tell. */
  lookAtWriters(): Promise<void>;
  /** Has this AI write. It changes nothing by itself. `terms`: what the person has agreed to, for ChatGPT alone. Fails with NeverMind once `signal` says so. */
  write(by: Writer['id'], wish: Wish, terms: Terms | null, signal: AbortSignal): Promise<Written>;
  /** What each of these items looks like, all as one step. */
  editNotes(notes: { id: Id; note: string }[]): void;
  /** Tries this key and keeps it on this machine; null: the one that is there is forgotten. */
  keepKey(id: Keyed, key: string | null): Promise<void>;
  openKeyPage(id: Keyed): Promise<void>;
  /** From now on this one is asked in this way. */
  useWay(id: Keyed, way: 'here' | 'key'): Promise<void>;
  /** Asks anew how the one on this machine is, or takes a step with it. `locals` tells. */
  lookAtLocal(id: Keyed): Promise<void>;
  stepTo(id: Keyed, step: LocalStep): Promise<void>;
  /** What goes along of a skill or of notes, word for word. */
  readLore(id: Id): Promise<string>;
  /** These and no others go along from now on. */
  lend(ids: Id[]): Promise<void>;
  /** A text file, or a skill as it is handed on (.zip). It is lent from then on. */
  bringLore(file: File): Promise<void>;
  /** Only what the person brought. */
  dropLore(id: Id): Promise<void>;

  /** Add pictures by hand to an item; null: each becomes a new one, called like its file. `at`: where on the canvas, otherwise beside its other pictures. */
  dropPictures(itemId: Id | null, files: File[], at?: Spot): Promise<void>;

  // one picture by hand
  /** The pixels of a picture of the board, and of a reference picture of a style. */
  openPicture(id: Id): Promise<Pixels>;
  openRef(styleId: Id, file: string): Promise<Pixels>;
  /** Cuts a frame out of a picture. What is in it becomes a new version beside it, which this resolves to. The picture itself stays. */
  cropPicture(id: Id, frame: Frame): Promise<Id>;
  /**
   * What a person made of a picture becomes a new version beside it, as one step. `instead`: when that picture is settled, the new one is settled
   * in its place and gets its number.
   */
  addTouchedUp(id: Id, picture: Pixels, instead: boolean): Promise<Id>;
  /**
   * Keeps a picture with a part of it outlined, for a request that is about that part only. `inside`: as large as the picture, full where the part
   * is and empty elsewhere. Resolves to what Ask.area wants.
   */
  keepArea(outlined: Pixels, inside: Pixels): Promise<string>;
  /** Saves pictures as PNG files with names a person can read. `folder` is for `reveal`. */
  savePngs(ids: Id[]): Promise<{ folder: string; files: string[] }>;
  /** The same for a picture that is on no board, beside those of this board, which may be gone itself. */
  saveFile(slug: string, name: string, picture: Pixels): Promise<{ folder: string; files: string[] }>;
  /** Cuts these pictures anew out of what the image tool had drawn, and whatever else is missing of the same sheets. The number of pictures that are back. */
  restorePictures(ids: Id[]): Promise<number>;
  /** Something is being made that is not on the board yet. As long as that is so the browser asks before the page goes, and the host is told that there is something to save. */
  setUnsaved(isUnsaved: boolean): void;

  // style
  createStyle(name: string): Promise<void>;
  editStyle(id: Id, patch: Partial<Pick<StyleSet, 'name' | 'rules'>>): void;
  addRefs(id: Id, files: File[]): Promise<void>;
  removeRef(id: Id, file: string): Promise<void>;

  // library of a style
  /** `name`: see Sample. What is there already is passed over. It can be stopped, and what came until then stays. */
  addSamples(id: Id, files: { file: File; name: string }[], signal?: AbortSignal): Promise<void>;
  removeSamples(id: Id, files: string[]): void;
  describeSample(id: Id, file: string, words: string): void;
  /** One that is in the library always goes along from now on, see StyleSet.refs. */
  alwaysAlong(id: Id, file: string): void;
  /** Everything new on the open board is drawn from this picture of its style's library. Null: from none. */
  useBase(file: string | null): void;
  /** The same with a picture that is not in the library yet. */
  bringBase(file: File, name: string): Promise<void>;
  /** Has an AI look at these pictures, at most one sheet of them. The words are kept at once. Resolves to the rules it proposes, when it was asked for them. */
  lookAtLibrary(id: Id, by: Writer['id'], files: string[], wantsRules: boolean, terms: Terms | null, signal: AbortSignal): Promise<Proposal | null>;
  /** Rules in place of those that are there, as a step that can be taken back. */
  takeRules(id: Id, rules: string): void;

  // export
  planExport(): ExportPlan;
  runExport(onStep: (done: number, all: number) => void): Promise<ExportResult>;
  /** Moves files of the export folder to the trash: old ones, or ones changed by hand that the board shall write again. */
  dropOldExports(files: string[]): Promise<void>;

  // view
  setView(patch: Partial<ViewState>): void;
  notify(kind: Notice['kind'], text: string, more?: NoticeMore): void;
  dismiss(id: number): void;
  /** Whether whoever makes this app is told what is decided in it and what goes wrong. */
  agree(isOn: boolean): Promise<void>;
  /** Only where AppState.update is there. `update` tells what comes of it. */
  stepUpdate(step: UpdateStep): Promise<void>;
  /** Send text to the chat when the host can, otherwise copy it. Resolves to what happened. */
  sendToChat(text: string): Promise<'sent' | 'copied'>;
  /** Opens a folder of the project. Only where `can.reveal` or `project.opens` is true. */
  reveal(path: string): void;
}
