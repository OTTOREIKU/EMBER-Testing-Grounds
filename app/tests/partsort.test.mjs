// SORTING, SEARCHING AND COMPARING IN THE PART PICKER (src/partsort.ts), from
// the player feedback OTTO passed on 2026-11-25: sort the parts, the part
// number and the name as columns of their own, keyword search, and a
// higher/lower overview when two cards are compared. Also pins the squad list
// on the Collection page, which squashed its tiles once there were many.
// Runs on the real card data, through the same bundle the engine tests use.
import { readFileSync } from 'node:fs';
import { loadEngine } from './_engine.mjs';

let pass = 0, fail = 0;
const check = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) { pass++; console.log(`  ok   ${name}`); }
  else { fail++; console.log(`  FAIL ${name}\n       want ${w}, got ${g}`); }
};
const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');

const { M, data } = await loadEngine('partsort', ["export * as PS from '../src/partsort';"]);
const PS = M.PS;
const card = (id) => data.byId.get(id);
const split = (id) => PS.splitName(card(id));

console.log('Part picker: sort, search, compare\n');

// ---------- the part number, split off the name ----------
check('PL1 Standard Chassis', split('179'), { no: 'PL1', name: 'Standard Chassis' });
check('a code with a slash (RT-15/EC)', split('018'), { no: 'RT-15/EC', name: 'Aurora ECM Core' });
check('a mixed-case code (Lm382)', split('561').no, 'Lm382');
check('"Type 77" is a two-word code', split('034'), { no: 'Type 77', name: 'Bulwark' });
check('the Mark is part of the number (RL-08M II)', split('281'), { no: 'RL-08M II', name: 'Armored Chassis' });
check('RL-08M and RL-08M II are told apart', split('281').no !== split('249').no, true);
check('a name with no code keeps it whole', split('ZHLA-303'), { no: '', name: 'Support Arm' });
check('a name starting with a quote has no code', split('ZYBP-302').no, '');
check('a pilot\'s number is its printed code', split('LPA-19'), { no: 'LPA-19', name: 'Quartz' });
check('a pilot called "Ranger-1" keeps its call sign whole', split('ZPA-43').name, 'Ranger-1');
check('line breaks in the data are folded into spaces', split('181').name.includes('\n'), false);
// Every part with a code must read back as "<no> <name>" = its full name.
const parts = data.cards.filter((c) => c.category === 'mech_part');
const broken = parts.filter((c) => {
  const s = PS.splitName(c);
  const full = (c.name.en || c.name.zh || c.id).replace(/\s+/g, ' ').trim();
  return (s.no ? `${s.no} ${s.name}` : s.name) !== full;
}).map((c) => c.id);
check('every Part splits without losing a word', broken, []);
const numbered = parts.filter((c) => PS.splitName(c).no).length;
check('most Parts have a number (over 80%)', numbered / parts.length > 0.8, true);

// ---------- keyword search ----------
const hit = (id, q) => PS.searchCard(card(id), q);
check('a keyword finds a card (Volley on ML-34)', hit('004', 'volley').ok, true);
check('…and says which keyword it was', hit('004', 'volley').via.toLowerCase().includes('volley'), true);
check('a name hit needs no keyword note', hit('004', 'quad missile').via, '');
check('the part number finds a card', hit('179', 'pl1').ok, true);
check('the card id still finds a card', hit('ZYBP-101', 'zybp-101').ok, true);
check('every word must be on the card', hit('004', 'volley stealth').ok, false);
check('a stealth search finds the Cloak', hit('ZYBP-201', 'stealth').ok, true);
check('an action keyword counts (Sprint on PL1)', hit('179', 'sprint').ok, true);
check('nothing typed matches everything', hit('179', '  ').ok, true);

// ---------- sorting ----------
const chassis = parts.filter((c) => c.type === 'chasis');
const ids = (list) => list.map((c) => c.id);
const byArmor = PS.sortCards(chassis, { key: 'armor', dir: -1 });
check('sort by Armor, highest first', byArmor.every((c, i) => !i || (byArmor[i - 1].armor ?? 0) >= (c.armor ?? 0)), true);
const byPts = PS.sortCards(chassis, { key: 'score', dir: 1 });
check('sort by Points, cheapest first', byPts.every((c, i) => !i || (byPts[i - 1].score ?? 0) <= (c.score ?? 0)), true);
const byNo = PS.sortCards(parts, { key: 'no', dir: 1 });
const lastNumbered = byNo.findLastIndex((c) => PS.splitName(c).no);
const firstBlank = byNo.findIndex((c) => !PS.splitName(c).no);
check('cards with no number go last', firstBlank === -1 || firstBlank > lastNumbered, true);
const byNoDown = PS.sortCards(parts, { key: 'no', dir: -1 });
check('…whichever way the column runs', !PS.splitName(byNoDown[0]).no ? false : true, true);
const rl = PS.sortCards(['020', '249', '507'].map(card), { key: 'no', dir: 1 }).map((c) => PS.splitName(c).no);
check('numbers sort naturally (RL-06, RL-06MS, RL-08M)', rl, ['RL-06', 'RL-06MS', 'RL-08M']);
check("'default' keeps the caller's order", ids(PS.sortCards(chassis, { key: 'default', dir: 1 })), ids(chassis));
check('sorting does not change the list it was given', ids(chassis), ids(parts.filter((c) => c.type === 'chasis')));
check('first click: names A-Z, points cheapest, stats highest', ['name', 'score', 'armor'].map(PS.firstDir), [1, 1, -1]);

// ---------- comparing two cards ----------
// PL1 Standard Chassis (179) against PLK400 Centaur (181).
const diff = PS.compareStats(card('179'), card('181'));
const by = Object.fromEntries(diff.map((d) => [d.key, d]));
check('cost leads the comparison', diff[0].key, 'score');
check('more Points reads as worse', [by.score.text, by.score.verdict], ['Higher Points', 'worse']);
check('more Armor reads as better', [by.armor.text, by.armor.verdict], [card('181').armor > card('179').armor ? 'Higher Armor' : 'Lower Armor', card('181').armor > card('179').armor ? 'better' : 'worse']);
check('Move is compared between chassis', !!by.move, true);
check('Move is left out for two torsos', PS.compareStats(card('012'), card('016')).some((d) => d.key === 'move'), false);
check('a stat neither card has is left out (Parry on two chassis with none)', by.parray === undefined, card('179').parray === 0 && card('181').parray === 0);
check('equal numbers read as the same', PS.compareStats(card('179'), card('179')).every((d) => d.verdict === 'same'), true);

// ---------- the picker uses it ----------
const pp = read('../src/partpicker.ts');
check('the picker searches through searchCard', pp.includes('searchCard('), true);
check('the picker sorts through sortCards', pp.includes('sortCards('), true);
check('the picker draws the number column', pp.includes('pp-no'), true);
check('the picker draws the comparison strip', pp.includes('compareStats('), true);
check('the sort is remembered per viewer, guarded', /try \{ localStorage\.setItem\(SORT_KEY/.test(pp), true);

// ---------- the Collection squad list ----------
const css = read('../src/collectionpage.css');
check('squad tiles never shrink to fit the list', /\.cl-hangar > \.cl-list > \* \{ flex-shrink: 0; \}/.test(css), true);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
