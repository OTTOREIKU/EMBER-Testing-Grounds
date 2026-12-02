// An out-of-date card image says so (OTTO, 2026-12-01). A player reported that
// the P7 "Warrior" Battle Core's Card tab and Photo did not match: the photo is
// the card as first printed (N4 Data Link, Melee Synergy) and GoF 1.021 gave it
// Designated Defense and Swarm Tactics. Every card whose printed face a later
// list changed is now shown, everywhere, as a framed copy of its image with a
// red border and an OUTDATED / CARD IMAGE band across the top (OTTO, same day:
// "use this anywhere the card shows the image"). Which cards: data.ts
// outdatedImageSince, from data/changelog.json. The copies:
// tools/outdated_images.py into assets/cards/en-outdated/, served by cardImageUrl.
import { readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { installDom } from './_combatdrive.mjs';

let pass = 0, fail = 0;
const check = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) { pass++; console.log(`  ok   ${name}`); }
  else { fail++; console.log(`  FAIL ${name}\n       want ${w}, got ${g}`); }
};

console.log('Outdated card images are labelled\n');

installDom();
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const entry = new URL('./_outdatedimage.entry.ts', import.meta.url);
const out = new URL('./_outdatedimage.bundle.mjs', import.meta.url);
writeFileSync(entry, "export { loadData, outdatedImageSince, cardImageUrl, isOutdatedImage, originalCardImageUrl } from '../src/data';\nexport * as R from '../src/refcards';\nexport { squadHasOutdatedCard } from '../src/squadimage';\n");
await build({
  entryPoints: [fileURLToPath(entry)], outfile: fileURLToPath(out),
  bundle: true, format: 'esm', platform: 'browser', logLevel: 'silent',
  define: { 'import.meta.env.BASE_URL': '"/"' },
});
const M = await import(`${out.href}?t=${Date.now()}`);
rmSync(entry); rmSync(out);
const data = await M.loadData();
M.R.useCardData(data);
const log = data.changelog;
const since = (id) => M.outdatedImageSince(log, id);
const detail = (id) => M.R.cardDetail(data.byId.get(id));

// ---------- the reported card ----------
check('P7 Warrior (172): image predates GoF 1.021', since('172'), '1.021');
check('172 image is the framed copy', M.cardImageUrl('172').endsWith('cards/en-outdated/172.webp'), true);
check('172 Photo tab says which list changed it', detail('172').includes('The GoF 1.021 list has changed it since'), true);
check('172 Photo tab has the Hide outdated border button', detail('172').includes('data-oldimg-toggle="172"') && detail('172').includes('Hide outdated border'), true);
check('the button shows the published original', M.originalCardImageUrl('172').endsWith('cards/en/172.webp'), true);
check('an up-to-date card keeps its own image', M.cardImageUrl('001').endsWith('cards/en/001.webp'), true);

// ---------- what does NOT count ----------
const pointsOnly = Object.entries(log.cards).find(([, es]) => es.every((e) => e.field === 'score'));
check('a points-only change exists to test', !!pointsOnly, true);
if (pointsOnly) {
  check(`points-only card (${pointsOnly[0]}) is not flagged`, since(pointsOnly[0]), null);
  check(`points-only card (${pointsOnly[0]}) keeps its own image`, M.isOutdatedImage(pointsOnly[0]), false);
  check(`points-only card (${pointsOnly[0]}) has no outdated line`, detail(pointsOnly[0]).includes('ref-oldimg-why'), false);
}
check('a card new to a list (IGX750) is not flagged', since('IGX750'), null);
check('a card with no changelog (001) is not flagged', since('001'), null);
check('no changelog at all is safe', M.outdatedImageSince(undefined, '172'), null);

// ---------- the 1.02 rows: printed stats the lists later moved ----------
check('SPHX-3 (040) printed Parry 0, lists say 1: flagged since 1.02', since('040'), '1.02');
check('040 wording names the lists, not a version', detail('040').includes("The publisher's lists have changed it since"), true);

// ---------- the whole set, checked by eye against the images 2026-12-01 ----------
// Every one of these images shows the old values the changelog's `from` names
// (old Action names, old stats, Command Coordination before 1.021 folded it in).
// If a new list flags more cards, look at their images and add them here.
const CHECKED = ['040', '052', '084', '085', '164', '165', '166', '172', '173', '175', '176', '179', '180', '181', '182', '255',
  'ZHAM-001A', 'ZHAM-002', 'ZHAM-003', 'ZHDR-101', 'ZHDR-102', 'ZHDR-103', 'ZHDR-104', 'ZHDR-201', 'ZHDR-202', 'ZHDR-203',
  'ZHDR-301', 'ZHDR-302', 'ZHDR-304', 'ZHLA-101', 'ZHLA-102', 'ZHLA-201', 'ZHLA-201-T', 'ZHLA-301', 'ZHLA-302', 'ZHLA-302-T',
  'ZHLA-304', 'ZHRA-101', 'ZHRA-102', 'ZHRA-103', 'ZHRA-201', 'ZHRA-201-T', 'ZHRA-202', 'ZHRA-202-T', 'ZHRA-301', 'ZHRA-303',
  'ZHRA-304', 'ZPA-38', 'ZPA-40', 'ZYBP-101', 'ZYBP-102', 'ZYBP-202', 'ZYBP-301', 'ZYDR-108'];
const images = new Set(readdirSync(new URL('../../assets/cards/en/', import.meta.url)).map((f) => f.replace(/\.webp$/, '')));
const flagged = Object.keys(log.cards).filter((id) => since(id) && images.has(id)).sort();
check('flagged cards with an image = the set checked by eye', flagged, [...CHECKED].sort());

// ---------- every flagged image has its framed copy, and nothing else does ----------
// Missing or extra: run `python tools/outdated_images.py` from TestingGrounds.
const framed = readdirSync(new URL('../../assets/cards/en-outdated/', import.meta.url)).map((f) => f.replace(/\.webp$/, '')).sort();
check('assets/cards/en-outdated holds exactly the flagged cards', framed, flagged);
check('loadData marked every flagged card', flagged.every((id) => M.isOutdatedImage(id)), true);

// ---------- the squad picture can leave the frame off (OTTO, 2026-12-02) ----------
const sqOf = (ids) => ({ mechs: [{ loadout: { torso: ids[0], chasis: ids[1] } }], drones: [], tactics: [] });
check('a squad with the Warrior has an outdated card', M.squadHasOutdatedCard(data, sqOf(['172', '020'])), true);
check('a squad with no outdated card is not asked', M.squadHasOutdatedCard(data, sqOf(['012', '020'])), false);
check('an outdated drone counts', M.squadHasOutdatedCard(data, { mechs: [], drones: [{ cardId: 'ZHDR-102' }], tactics: [] }), true);
const sqSrc = readFileSync(new URL('../src/squadimage.ts', import.meta.url), 'utf8');
check('squadImagePng switches every card picture on outdatedBorders', /const cardImageUrl = s\.outdatedBorders === false \? originalCardImageUrl : framedCardImageUrl;/.test(sqSrc), true);
const colSrc = readFileSync(new URL('../src/collectionpage.ts', import.meta.url), 'utf8');
check('the Collection asks Keep OUTDATED borders / Original card pictures', colSrc.includes("'Keep OUTDATED borders'") && colSrc.includes("'Original card pictures'"), true);

// ---------- the Warrior's old card back is gone (OTTO, 2026-12-02) ----------
// Command Generation X and Command Coordination X came from the first print's
// Actions; the 1.04 list prints no Back Text for the Warrior.
const warrior = data.byId.get('172');
check('172 carries no card-level keywords', warrior.keywords, []);
check('172 has no card-back text', [warrior.description?.en ?? '', warrior.description?.zh ?? ''], ['', '']);
check('172 Card tab lists no Keywords on this card', detail('172').includes('Keywords on this card'), false);
check('172 Swarm Tactics still links Command Token', detail('172').includes('Command Token'), true);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
