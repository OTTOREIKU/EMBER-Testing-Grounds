// The Pad's My collection opens the full My Collection page, and the page
// offers a way back to the Pad (OTTO, 2026-12-02). The return module is run
// for real (TypeScript transpile, tiny stand-in DOM); the Pad and page wiring is
// checked in the source.
import { readFileSync } from 'node:fs';
import ts from 'typescript';

let pass = 0, fail = 0;
const check = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) { pass++; console.log(`  ok   ${name}`); }
  else { fail++; console.log(`  FAIL ${name}\n       want ${w}, got ${g}`); }
};
console.log('My Collection from the Pad, and back\n');

// Plain TypeScript transpile (the module has no imports but its stylesheet),
// imported from memory: runs on any machine, no esbuild binary, no temp file.
const srcTs = readFileSync(new URL('../src/returnto.ts', import.meta.url), 'utf8').replace("import './returnto.css';", '');
const js = ts.transpileModule(srcTs, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText;
const m = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

// Where the page sends the player back to.
check('?from=pad goes back to the Pad', m.returnTo('?from=pad')?.href, '../pad/');
check('no marker: no way back shown', m.returnTo(''), null);
check('other params alone: none', m.returnTo('?squad=abc'), null);
check('with a squad too: still the Pad', m.returnTo('?squad=abc&from=pad')?.key, 'pad');
check('unknown place ignored', m.returnTo('?from=https://evil.example'), null);
check('object keys are not places', m.returnTo('?from=constructor'), null);
check('case matters (only what the Pad sends)', m.returnTo('?from=PAD'), null);

// The header's home chip.
check('chip: main landing by default', m.homeChipHtml(null), '<a class="ui-home" href="../"><b>‹</b>EMBER</a>');
const chip = m.homeChipHtml(m.returnTo('?from=pad'));
check('chip: back to the Pad', [chip.includes('href="../pad/"'), chip.includes('<b>‹</b>PAD</a>')], [true, true]);

// The bar, put in front of the page root once.
const bar = m.returnBarHtml(m.returnTo('?from=pad'));
check('bar links to the Pad', bar.startsWith('<a class="cl-return" href="../pad/"'), true);
check('bar reads Back to the Pad', bar.includes('<span>Back to the Pad</span>'), true);
let inserted = [];
const doc = { querySelector: (s) => (s === '.cl-return' && inserted.length ? {} : null) };
const root = { ownerDocument: doc, insertAdjacentHTML: (where, html) => inserted.push([where, html]) };
m.mountReturnBar(root, null);
check('no bar without the marker', inserted.length, 0);
m.mountReturnBar(root, m.returnTo('?from=pad'));
m.mountReturnBar(root, m.returnTo('?from=pad'));
check('bar mounted once, before the root', inserted.map((x) => x[0]), ['beforebegin']);

// The wiring.
const pad = readFileSync(new URL('../pad/pad.ts', import.meta.url), 'utf8');
const lobby = pad.slice(pad.indexOf('function lobbyHtml('), pad.indexOf('function lobbyLists('));
check('Pad lobby button opens the new page', lobby.includes('data-act="open-collection">My collection</button>'), true);
check('Pad lobby no longer opens the old panel', lobby.includes('data-act="inventory"'), false);
check('Pad goes to /collection/?from=pad', /case 'open-collection':\s*\n\s*location\.href = '\.\.\/collection\/\?from=pad';/.test(pad), true);
check('in a table, Edit still opens the panel', pad.includes(`<button class="pad-chip" data-act="inventory">Edit</button>`), true);
const page = readFileSync(new URL('../src/collectionpage.ts', import.meta.url), 'utf8');
check('page reads the marker', page.includes('const cameFrom = returnTo(location.search);'), true);
check('page mounts the bar', page.includes('mountReturnBar(root, cameFrom);'), true);
check('page header uses the chip', [page.includes('${homeChipHtml(cameFrom)}'), page.includes('<a class="ui-home" href="../"><b>‹</b>EMBER</a>')], [true, false]);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
