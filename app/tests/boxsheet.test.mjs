// THE SHARED BOX SHEET (src/boxsheet.ts). A box's Cards, Sprues and
// Instructions tabs, and two boxes compared, were the Reference's own until
// OTTO asked for them on the Collection page (2026-12-02: "add the box card
// lists like we do in reference to this page so people can also view the
// contents of the box like they do in the reference app"). Both pages now draw
// the one module; these pins keep it that way, since a second copy would drift
// the first time either changed.
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
const check = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) { pass++; console.log(`  ok   ${name}`); }
  else { fail++; console.log(`  FAIL ${name}\n       want ${w}, got ${g}`); }
};
const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const bs = read('../src/boxsheet.ts');
const ref = read('../src/reference.ts');
const sheet = read('../src/cardsheet.ts');
const col = read('../src/collectionpage.ts');
const colCss = read('../src/collectionpage.css');

console.log('The shared box sheet\n');

// ---------- one module draws it ----------
check('boxsheet.ts draws a box and a comparison',
  ['export function boxDetail(', 'export function compareDetail(', 'export function useBoxData('].map((s) => bs.includes(s)), [true, true, true]);
check('it keeps the Cards, Sprues and Instructions tabs',
  ['data-dtab="cards"', 'data-dtab="sprues"', 'data-dtab="pdfs"'].map((s) => bs.includes(s)), [true, true, true]);
check('the Reference no longer keeps its own copy',
  [/function boxDetail\(/.test(ref), /function spruesPanel\(/.test(ref), /function compareDetail\(/.test(ref), /let boxExclusive/.test(ref)], [false, false, false, false]);
check('the Reference draws from boxsheet.ts and hands it the data',
  [/from '\.\/boxsheet'/.test(ref), ref.includes('useBoxData(data);'), ref.includes("if (v.kind === 'box') return boxDetail(v.key);")], [true, true, true]);

// ---------- the Collection opens it ----------
check('cardsheet.ts opens a box and a comparison through boxsheet.ts',
  [/from '\.\/boxsheet'/.test(sheet), sheet.includes("if (v.kind === 'box') return boxDetail(v.key);"),
    sheet.includes("if (v.kind === 'compare') return compareDetail(v.key);"), sheet.includes('export function openBoxSheet(')], [true, true, true, true]);
check('and answers the sheet as the Reference does: the Exclusive tick, the pickers, a tile, a box link',
  ["f.id.startsWith('ref-box-excl')", "f.classList.contains('inv-cmp-pick')", 'handleTileTap(t)', "closest<HTMLElement>('[data-box]')", "closest<HTMLElement>('[data-card]')"]
    .map((s) => sheet.includes(s)), [true, true, true, true, true]);
check('cardsheet.ts hands the box sheet its data', sheet.includes('useBoxData(d);'), true);
check('the Collection imports the box sheet opener', /import \{[^}]*\bopenBoxSheet\b[^}]*\} from '\.\/cardsheet';/.test(col), true);
check('the box picture opens it: one named button over the tile, and no Contents button (OTTO, 2026-12-02)',
  [col.includes(`<button type="button" class="cl-box-hit" data-act="box-open" data-key="\${esc(b.key)}" aria-label="Show what's in \${esc(name)}"></button>`),
    col.includes("case 'box-open': openBoxSheet(el.dataset.key!); return;"), /cl-box-open|>Contents</.test(col)], [true, true, false]);
check('the text plate lets taps through to it, all but the − and +',
  [colCss.includes('.cl-boxcard .box-body { pointer-events: none; }'), colCss.includes('.cl-boxcard .cl-box-own { pointer-events: auto; }'),
    colCss.includes('.cl-box-hit { position: absolute; inset: 0; z-index: 3;')], [true, true, true]);
check('the − and + still only count: their own data-act sits nearer the tap',
  /data-act="box-step"[^>]*data-d="-1"/.test(col) && /data-act="box-step"[^>]*data-d="1"/.test(col), true);
check('a box tile shows it can be tapped', /\.cl-boxcard \{ cursor: pointer; \}/.test(colCss), true);
check('the Collection loads the Reference styles the sheet needs', col.includes("import './reference.css';"), true);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
