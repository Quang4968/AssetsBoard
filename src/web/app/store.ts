/** The store of the product: puts the parts together. What each of them does stands in its own file. */
import { createQueue } from '../../core/queue.ts';
import type { Artist, Backdrop, Host, Pictures, Store, ViewState, Writer } from '../../shared/types.ts';
import type { Connection } from './api.ts';
import { createBoards } from './boards.ts';
import { createByHand } from './byhand.ts';
import { createChat } from './chat.ts';
import { createDisk } from './disk.ts';
import { createEdits } from './edits.ts';
import { createExporting } from './exporting.ts';
import { createIntake } from './intake.ts';
import { createLibrary } from './library.ts';
import { createPainting } from './painting.ts';
import { recall, remember } from './prefs.ts';
import { createRequests } from './requests.ts';
import { createRestoring } from './restoring.ts';
import { createSaving } from './saving.ts';
import { createState, refusal, type Tastes } from './state.ts';
import { followTheme } from './theme.ts';
import { createVersions } from './versions.ts';
import { createWriting } from './writing.ts';

export interface StoreParts { api: Connection; pictures: Pictures; host: Host; now?: () => string }

const BACKDROPS: readonly Backdrop[] = ['theme', 'white', 'grey', 'dark', 'warm'];
const ARTISTS: readonly Artist[] = ['chat', 'chatgpt'];
const WRITERS: readonly Writer['id'][] = ['chatgpt', 'gemini', 'claude'];
/** What the canvas shows beside the pictures outlives the page, and so does who draws them and who writes. */
const TASTES = ['backdrop', 'names', 'arrows', 'dots', 'artist', 'writer', 'writesFirst'] as const satisfies (keyof ViewState)[];
const tastes = (): Tastes => ({
  backdrop: BACKDROPS.find((one) => one === recall('backdrop')) ?? 'theme',
  names: recall('names') !== 'false', arrows: recall('arrows') !== 'false', dots: recall('dots') !== 'false',
  artist: ARTISTS.find((one) => one === recall('artist')) ?? null, writer: WRITERS.find((one) => one === recall('writer')) ?? null, writesFirst: recall('writesFirst') === 'true',
});

/** Whatever goes wrong inside, a screen gets an ApiError with a sentence it can show. */
const told = <A extends unknown[], T>(act: (...args: A) => Promise<T>) => (...args: A): Promise<T> =>
  act(...args).catch((error: unknown) => { throw refusal(error); });

export function createStore(parts: StoreParts): Store & { flush(): Promise<void>; stop(): void } {
  const { api, pictures, host, now = () => new Date().toISOString() } = parts;
  const theme = followTheme(host, (next) => state.set({ theme: next }));
  const state = createState({ theme: theme.theme, can: host.can }, tastes());
  const disk = createDisk(state, api);
  const saving = createSaving({ state, disk, api, host, renewed: () => boards.renewed(), lost: (error) => boards.lost(error) });
  const edits = createEdits(state, saving);
  const intake = createIntake({ state, disk, saving, edits, api, pictures });
  const painting = createPainting({ state, api });
  const boards = createBoards({ state, disk, saving, edits, intake, painting, api, host });
  const requests = createRequests({ state, disk, saving, edits, intake, painting, now });
  const added = createQueue();
  const library = createLibrary({ state, saving, edits, api, pictures, inTurn: added });
  const byHand = createByHand({ state, saving, edits, api, pictures, now, inTurn: added, library });
  const restoring = createRestoring({ state, saving, edits, api, pictures });
  const versions = createVersions({ state, saving, edits, api, pictures, now, read: restoring.read });
  const exporting = createExporting({ state, api, pictures, read: restoring.read });
  const chat = createChat(state, host, api);
  const writing = createWriting({ state, saving, edits, api });

  return {
    get: state.get, subscribe: state.subscribe, notify: state.notify, dismiss: state.dismiss,
    api: { pictureUrl: api.pictureUrl, refUrl: api.refUrl },

    start: boards.start, flush: saving.flush,
    stop() { boards.stop(); intake.stop(); saving.stop(); theme.stop(); chat.stop(); painting.stop(); state.stop(); },

    openBoard: told(boards.openBoard), createBoard: told(boards.createBoard), deleteBoard: told(boards.deleteBoard),
    renameBoard: boards.renameBoard, setBoard: boards.setBoard,

    addItems: edits.addItems, editItem: edits.editItem, removeItems: edits.removeItems, moveItem: edits.moveItem,
    togglePick: edits.togglePick, toggleReject: edits.toggleReject, movePictures: edits.movePictures, place: edits.place, placeAround: edits.placeAround, undo: edits.undo, redo: edits.redo,

    planRequest: requests.planRequest, stopRequest: requests.stopRequest,
    makeRequest: told(requests.makeRequest), resumeRequests: told(requests.resumeRequests),
    paint: told(painting.paint), lookAtPainter: told(painting.lookAtPainter), signIn: told(painting.signIn), getApp: told(painting.getApp),

    openPicture: told(versions.openPicture), openRef: told(versions.openRef), cropPicture: told(versions.cropPicture),
    addTouchedUp: told(versions.addTouchedUp), keepArea: told(versions.keepArea), savePngs: told(versions.savePngs), saveFile: told(versions.saveFile),

    lookAtWriters: told(writing.lookAtWriters), write: told(writing.write), editNotes: writing.editNotes, keepKey: told(writing.keepKey), openKeyPage: told(api.openKeyPage),
    useWay: told(writing.useWay), lookAtLocal: told(writing.lookAtLocal), stepTo: told(writing.stepTo),
    readLore: told(api.readLore), lend: told(writing.lend), bringLore: told(writing.bringLore), dropLore: told(writing.dropLore),

    setUnsaved: saving.hold,

    dropPictures: told(byHand.dropPictures),
    createStyle: told(byHand.createStyle), editStyle: byHand.editStyle, addRefs: told(byHand.addRefs), removeRef: told(byHand.removeRef),
    addSamples: told(library.addSamples), removeSamples: library.removeSamples, describeSample: library.describeSample, alwaysAlong: library.alwaysAlong,
    useBase: library.useBase, bringBase: told(library.bringBase), lookAtLibrary: told(library.lookAtLibrary), takeRules: library.takeRules,
    restorePictures: told(restoring.restorePictures),

    planExport: exporting.planExport, runExport: told(exporting.runExport), dropOldExports: told(exporting.dropOldExports),

    setView(patch) {
      state.look(patch);
      for (const name of TASTES) if (patch[name] !== undefined) remember(name, String(patch[name]));
    },
    agree: told(async (isOn) => {
      await api.agree(isOn);
      const { project } = state.get();
      if (project?.reports) state.set({ project: { ...project, reports: { ...project.reports, isOn } } });
    }),
    stepUpdate: told(api.stepUpdate),
    sendToChat: chat.sendToChat, reveal: chat.reveal,
  };
}
