// The board look (art, art strength, grid colour) is this device's own setting.
//
// Pins the 2026-12-14 player report: "I cannot get the map to appear, it is
// always just a blank grid and never the actual board art no matter what
// setting I try." Three causes, each pinned below:
//   1. The Match Centre (online games and games against the computer) never
//      painted the art at all.
//   2. On a shared table the other player's board replaced our setting.
//   3. A guest could not reach the picker (it sat in host-only Manage maps).
import { readFileSync, writeFileSync } from 'node:fs';

const src = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const strip = (s) => s.replace(/^import[\s\S]*?from '[^']+';\n/gm, '');

// boards.ts + boardlook.ts as one standalone module, with boards.ts's only
// outside need (assetUrl) stubbed.
const tmp = new URL('./_boardlook.slice.ts', import.meta.url);
writeFileSync(tmp,
  'const assetUrl = (p: string): string => `ASSET:${p}`;\n'
  + strip(src('src/boards.ts')) + '\n' + strip(src('src/boardlook.ts')));
const L = await import(tmp.href);

let pass = 0, fail = 0;
const check = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) { pass++; console.log(`  ok   ${name}`); }
  else { fail++; console.log(`  FAIL ${name}\n       want ${w}, got ${g}`); }
};
const ok = (name, cond) => check(name, !!cond, true);

const memStore = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
};

console.log('\ncleaning a look');
check('nothing at all is the plain board', L.cleanLook(null),
  { theme: 'slate', art: 1, gridColour: L.DEFAULT_LOOK.gridColour, alwaysGrid: false });
check('an unknown board falls back to the plain one', L.cleanLook({ theme: 'nope' }).theme, 'slate');
check('art strength is held in range', L.cleanLook({ art: 7 }).art, 1);
check('and not below the floor', L.cleanLook({ art: 0 }).art, 0.2);
check('a bad grid colour goes back to the default', L.cleanLook({ gridColour: 'red' }).gridColour, L.DEFAULT_LOOK.gridColour);
check('alwaysGrid only by a real true', L.cleanLook({ alwaysGrid: 'yes' }).alwaysGrid, false);

console.log('\nkeeping a look on this device');
{
  const s = memStore();
  check('a fresh browser gets the plain board', L.loadBoardLook(s).theme, 'slate');
  check('an old table save seeds it, so an earlier pick is not lost',
    L.loadBoardLook(s, { boardTheme: 'canopy', boardArt: 0.5 }), { theme: 'canopy', art: 0.5, gridColour: L.DEFAULT_LOOK.gridColour, alwaysGrid: false });
  L.saveBoardLook(s, { theme: 'official', art: 0.6, gridColour: '#ABC', alwaysGrid: true });
  check('a saved look comes back', L.loadBoardLook(s),
    { theme: 'official', art: 0.6, gridColour: '#aabbcc', alwaysGrid: true });
  // Cause 2: a board arriving from the other player carries THEIR old in-state
  // fields. Those must not repaint ours.
  check('the other player\'s board does not override what this device keeps',
    L.loadBoardLook(s, { boardTheme: 'slate', boardArt: 1 }).theme, 'official');
}
{
  const s = memStore({ [L.LOOK_KEY]: '{not json' });
  check('an unreadable entry falls back rather than throwing',
    L.loadBoardLook(s, { boardTheme: 'steel' }).theme, 'steel');
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); } };
  check('a storage that throws still gives a look', L.loadBoardLook(broken).theme, 'slate');
  let threw = false;
  try { L.saveBoardLook(broken, L.DEFAULT_LOOK); } catch { threw = true; }
  check('and saving to it does not break the page', threw, false);
  check('no storage at all is fine too', L.loadBoardLook(null).theme, 'slate');
}

console.log('\nthe printed board follows the map size');
check('official on a 12x12 map', L.themeForGrids('official', 12), 'official');
check('official on a 16x16 map becomes the 16x16 print', L.themeForGrids('official', 16), 'official-large');
check('and the 16x16 print on a 12x12 map becomes the 12x12 one', L.themeForGrids('official-large', 12), 'official');
check('there is no 18x18 print, so the plain board', L.themeForGrids('official', 18), 'slate');
for (const g of [12, 16, 18]) check(`a drawn board is kept at ${g}x${g}`, L.themeForGrids('canopy', g), 'canopy');
check('junk is the plain board', L.themeForGrids(undefined, 12), 'slate');
// Whatever is painted must be on the picker's list for that size, or the
// dropdown shows a value it does not hold.
for (const g of [12, 16, 18]) {
  const offered = L.themesFor(g).map((t) => t.id);
  ok(`every board resolves to one the ${g}x${g} picker offers`,
    L.BOARD_THEMES.every((t) => offered.includes(L.themeForGrids(t.id, g))));
}

console.log('\npainting a look');
{
  const calls = [];
  const rec = new Proxy({}, { get: (_, k) => (v) => calls.push([k, v]) });
  const id = L.paintLook(rec, L.cleanLook({ theme: 'official', art: 0.4, gridColour: '#112233', alwaysGrid: true }), 16);
  check('the painted id is the one that fits', id, 'official-large');
  check('grid first, then the theme rebuild, then the art dimmer', calls.map((c) => c[0]),
    ['setGridColour', 'setAlwaysGrid', 'setBoardTheme', 'setBoardArt']);
  check('with the look\'s values', calls.map((c) => c[1]), ['#112233', true, 'official-large', 0.4]);
}

console.log('\nthe wiring');
const hud = src('src/matchhud.ts');
const render = hud.slice(hud.indexOf('function renderBoard('), hud.indexOf('function renderBoard(') + 8000);
// Cause 1.
ok('the Match Centre paints the look on every board draw',
  /paintBoardLook\(gridsOf\(s\)\)/.test(render));
ok('after the size is set, so the print fits the map',
  render.indexOf('board.setGrids(gridsOf(s))') < render.indexOf('paintBoardLook(gridsOf(s))'));
ok('a new Match Centre board is painted afresh',
  /board = new Board\([^\n]*\n[\s\S]{0,120}boardLookPainted = ''/.test(hud));
ok('the Match Centre has a Board look button that opens the picker',
  /id="btn-look"/.test(hud) && /'#btn-look'\)!\.addEventListener\('click', \(\) => \{\s*if \(hudRef\) openBoardLook\(hudRef\)/.test(hud));

const main = src('src/main.ts');
const apply = main.slice(main.indexOf('function applyBoardTheme('), main.indexOf('function applyBoardTheme(') + 400);
// Cause 2.
ok('the free table paints from this device\'s look, not from the game state',
  /currentLook\(\)/.test(apply) && !/state\.boardTheme/.test(apply));
ok('and repaints when the map size changes',
  /board\.setGrids\(gridsOf\(state\)\);\s*\/\/[^\n]*\n\s*applyBoardTheme\(\)/.test(main));
ok('the picker keeps the look on this device',
  /saveBoardLook\(lookStore\(\), l\)/.test(main) && /saveBoardLook\(lookStore\(\), l\)/.test(hud));
// Cause 3.
const html = src('table/index.html');
ok('the table has a Board look button', /id="btn-boardlook"/.test(html));
const guestList = main.slice(main.indexOf("const guest = !!view.room"), main.indexOf("const guest = !!view.room") + 300);
ok('and a guest is not locked out of it', /btn-mapmanage/.test(guestList) && !/btn-boardlook/.test(guestList));
ok('Manage maps no longer carries a second copy of the picker',
  !/id="board-select"/.test(main));

console.log(`\n  ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
