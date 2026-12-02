// The squad picture asks a second time for an image that fails to load,
// before drawing the card as a stand-in or leaving a layer out of the mech
// (RDL Testing export, 2026-12-02: five mech layers gone, files all present).
//
// Read as source: the test DOM has no Image. The browser pass (a route that
// fails each mech layer's first request) covered the drawing.
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
const check = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) { pass++; console.log(`  ok   ${name}`); }
  else { fail++; console.log(`  FAIL ${name}\n       want ${w}, got ${g}`); }
};
const src = readFileSync(new URL('../src/squadimage.ts', import.meta.url), 'utf8');

console.log('Squad picture image retry\n');

const body = (name) => {
  const at = src.indexOf(`function ${name}(`);
  return at < 0 ? '' : src.slice(at, src.indexOf('\n}\n', at));
};
const load = body('loadImg');
check('loadImg tries once, then once more after a pause',
  (load.match(/loadImgOnce\(/g) ?? []).length === 2 && /setTimeout\(r, IMG_RETRY_MS\)/.test(load), true);
check('the retry only runs when the first load failed', /if \(first\) return first;/.test(load), true);
check('the retry asks with a fresh query string, keeping any query already there',
  /\$\{url\}\$\{url\.includes\('\?'\) \? '&' : '\?'\}retry=\$\{Date\.now\(\)\}/.test(load), true);
check('the pause is long enough for the offline cache to refresh', Number(/IMG_RETRY_MS = (\d+)/.exec(src)?.[1]) >= 500, true);
check('a single attempt still resolves null on error, never rejects',
  /im\.onerror = \(\) => res\(null\);/.test(body('loadImgOnce')), true);
check('every card and mech layer the picture draws goes through the retrying loader',
  /imgs\.set\(u, await loadImg\(u\)\)/.test(src), true);
check('a stand-in\'s picture candidates, often absent by design, are tried once each',
  /for \(const u of standInPics\(c\.id\)\) \{\s*const im = await loadImgOnce\(u\);/.test(src.replace(/\/\/[^\n]*\n\s*/g, '')), true);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
