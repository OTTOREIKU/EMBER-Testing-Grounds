import {
  BOARD_THEMES, boardTheme, clampBoardArt, clampGridColour, DEFAULT_BOARD, DEFAULT_GRID_COLOUR,
} from './boards';

// How the board LOOKS on this device: its art, how strongly the art is
// painted, and the grid colour. A player's own display choice, like a volume
// knob, so it is kept per browser and never travels with the game.
//
// It used to ride in GameState, and that is why a player report (2026-12-14:
// "always just a blank grid and never the actual board art no matter what
// setting I try") was true in three places:
//   1. The Match Centre (online games and games against the computer) never
//      painted any art at all: nothing there read the setting.
//   2. On a shared table, every board the other player sent replaced ours, so
//      the guest's choice was thrown away and the host's never arrived (it was
//      saved locally, not sent).
//   3. A guest could not open the picker at all: it sat inside Manage maps,
//      which is a host-only control.
export const LOOK_KEY = 'ember-board-look-v1';

export interface BoardLook {
  theme: string;
  art: number;
  gridColour: string;
  alwaysGrid: boolean;
}

export interface LookStore {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

// Anything that came out of storage or an old save, made safe to paint.
export function cleanLook(raw: unknown): BoardLook {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const id = typeof r.theme === 'string' ? r.theme : DEFAULT_BOARD;
  return {
    theme: boardTheme(id).id,
    art: clampBoardArt(r.art),
    gridColour: clampGridColour(r.gridColour),
    alwaysGrid: r.alwaysGrid === true,
  };
}

// The look this browser keeps. With nothing kept yet, a table save that still
// carries the old in-state fields seeds it, so nobody who already picked a
// board loses it with this change.
export function loadBoardLook(
  store: LookStore | null,
  legacy?: { boardTheme?: string; boardArt?: number; gridColour?: string; alwaysGrid?: boolean } | null,
): BoardLook {
  try {
    const raw = store?.getItem(LOOK_KEY);
    if (raw) return cleanLook(JSON.parse(raw));
  } catch { /* unreadable: fall through to the seed */ }
  if (legacy) {
    return cleanLook({
      theme: legacy.boardTheme, art: legacy.boardArt, gridColour: legacy.gridColour, alwaysGrid: legacy.alwaysGrid,
    });
  }
  return cleanLook(null);
}

export function saveBoardLook(store: LookStore | null, look: BoardLook): void {
  try {
    store?.setItem(LOOK_KEY, JSON.stringify(cleanLook(look)));
  } catch { /* private mode or full: the look still applies for this visit */ }
}

// The theme actually painted on a board of this size. A printed board only
// fits the size it was printed at, so asking for "the official board" on the
// other size gets the official board of THAT size; on a size the publisher
// never printed (18x18) it falls back to the plain board. Drawn themes fit any
// size and are returned as they are.
export function themeForGrids(id: string | null | undefined, grids: number): string {
  const t = boardTheme(id);
  if (!t.grids || t.grids === grids) return t.id;
  const printed = BOARD_THEMES.find((x) => x.image && x.grids === grids);
  return printed ? printed.id : DEFAULT_BOARD;
}

// The setters a Board exposes, named so the tests can hand in a recorder.
export interface LookTarget {
  setGridColour(c: string): void;
  setAlwaysGrid(on: boolean): void;
  setBoardTheme(id: string): void;
  setBoardArt(v: number): void;
}

// Paints a look onto a board. Order matters: the grid settings go first because
// setBoardTheme rebuilds the grid from what the board already holds, and the
// art node only exists after that rebuild, so it is dimmed last.
export function paintLook(board: LookTarget, look: BoardLook, grids: number): string {
  const id = themeForGrids(look.theme, grids);
  board.setGridColour(look.gridColour);
  board.setAlwaysGrid(look.alwaysGrid);
  board.setBoardTheme(id);
  board.setBoardArt(look.art);
  return id;
}

export const DEFAULT_LOOK: BoardLook = {
  theme: DEFAULT_BOARD, art: 1, gridColour: DEFAULT_GRID_COLOUR, alwaysGrid: false,
};
