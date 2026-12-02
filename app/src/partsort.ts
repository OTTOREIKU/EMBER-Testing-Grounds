// SORTING, SEARCHING AND COMPARING IN THE PART PICKER (player feedback, OTTO
// 2026-11-25: "Would be useful to be able to sort the parts", "split the part
// number and part name into two separate columns for sorting", "being able to
// search by keywords in parts", and in the compare view "an overview of which
// one has higher or lower numbers than the other ... cost, armour, structure,
// parry, dodge, electronic, and maneuver for chassis").
//
// Kept apart from partpicker.ts, which is DOM, so the rules here can be tested
// on the real card data (tests/partsort.test.mjs) and every app that opens the
// shared picker (Collection, Tabletop, Pad) sorts and searches the same way.
import type { Card } from './types';
import { cardName } from './data';

// ---------- the part number ----------

// The model code a Part's printed name starts with: "PL1 Standard Chassis",
// "RT-15/EC Aurora ECM Core", "Lm382 Dual ...", "G/AC-6 Rocket Launcher". A
// code is one word with a digit in it, before the rest of the name. A name
// with no such word ("Support Arm", "“HALO” Melee Cooperation System") has no
// number, and keeps its whole name.
const CODE = /^(?=\S*\d)[A-Za-z0-9][A-Za-z0-9\-/.]*$/;
// "Type 77 Bulwark", "Type 55 Shield + ...": the code is two words.
const TYPE_CODE = /^(Type \d+[A-Za-z]*)\s+(.+)$/;

function oneLine(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

export interface SplitName { no: string; name: string }

export function splitName(c: Card): SplitName {
  const full = oneLine(cardName(c));
  // A pilot's printed code is its id (LPA-23, FPA-06-2, ZPA-35); the name is
  // the call sign.
  if (c.category === 'pilot') return { no: /\d/.test(c.id) ? c.id : '', name: full };
  const t = TYPE_CODE.exec(full);
  if (t) return { no: t[1], name: t[2] };
  const sp = full.indexOf(' ');
  if (sp > 0) {
    const first = full.slice(0, sp);
    if (CODE.test(first)) {
      // "RL-08M II Armored Chassis", "RT-09M II Volcano M II ...": the Mark
      // is part of the model, and without it two different cards share a
      // number.
      const rest = full.slice(sp + 1);
      const mark = /^(I{1,3}|IV|V|VI)\s+(.+)$/.exec(rest);
      return mark ? { no: `${first} ${mark[1]}`, name: mark[2] } : { no: first, name: rest };
    }
  }
  return { no: '', name: full };
}

// ---------- keywords ----------

// The words a player would search a card by: its keywords and its actions'
// keywords, in English where we have it, and the actions' names.
export function cardKeywords(c: Card): string[] {
  const out = new Set<string>();
  const add = (k: { key?: string; en?: string; inline?: string }): void => {
    for (const v of [k.en, k.inline]) {
      const s = oneLine(v ?? '');
      if (s) out.add(s);
    }
  };
  for (const k of c.keywords ?? []) add(k);
  for (const a of c.actions ?? []) for (const k of a.keywords ?? []) add(k);
  return [...out];
}

function actionNames(c: Card): string[] {
  return (c.actions ?? []).map((a) => oneLine(a.name?.en ?? '')).filter(Boolean);
}

// What a search found: whether the card matches, and, when it was not the
// name or number, which keyword or action it matched, so the row can say why
// it is in the list.
export interface SearchHit { ok: boolean; via: string }

export function searchCard(c: Card, query: string): SearchHit {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return { ok: true, via: '' };
  const { no, name } = splitName(c);
  const head = `${no} ${name} ${c.id}`.toLowerCase();
  const kws = cardKeywords(c);
  const acts = actionNames(c);
  const extra = [...kws, ...acts];
  const hay = `${head} ${extra.join(' ')}`.toLowerCase();
  // Every word must be found somewhere on the card: "volley arc" finds a card
  // with both Volley X and Fire in arc.
  if (!words.every((w) => hay.includes(w))) return { ok: false, via: '' };
  if (words.every((w) => head.includes(w))) return { ok: true, via: '' };
  const hits = extra.filter((k) => words.some((w) => k.toLowerCase().includes(w)));
  return { ok: true, via: [...new Set(hits)].slice(0, 2).join(', ') };
}

// ---------- the stats ----------

export type StatKey = 'score' | 'armor' | 'structure' | 'parray' | 'dodge' | 'electronic' | 'move';

// The Reference's own labels (refcards.ts STAT_FIELDS), so the picker and the
// card sheet name a number the same way. Cost leads, as the player listed it.
export const STATS: { key: StatKey; label: string; short: string }[] = [
  { key: 'score', label: 'Points', short: 'Pts' },
  { key: 'armor', label: 'Armor', short: 'Arm' },
  { key: 'structure', label: 'Structure', short: 'Str' },
  { key: 'parray', label: 'Parry', short: 'Par' },
  { key: 'dodge', label: 'Dodge', short: 'Dod' },
  { key: 'electronic', label: 'Electronic', short: 'Ele' },
  { key: 'move', label: 'Move', short: 'Mov' },
];

export function statOf(c: Card, k: StatKey): number {
  const v = c[k];
  return typeof v === 'number' ? v : 0;
}

// Move is only a Chassis number; anywhere else it is always 0 and only noise.
export function statApplies(k: StatKey, cards: Card[]): boolean {
  if (k === 'move') return cards.some((c) => c.type === 'chasis');
  return true;
}

// ---------- sorting ----------

export type SortKey = 'default' | 'no' | 'name' | StatKey;
export interface SortState { key: SortKey; dir: 1 | -1 }

// Which way a column sorts on its first click: names A to Z and points
// cheapest first, every other stat biggest first.
export function firstDir(k: SortKey): 1 | -1 {
  return k === 'default' || k === 'no' || k === 'name' || k === 'score' ? 1 : -1;
}

const natural = (a: string, b: string): number => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });

// Sorted copy. 'default' keeps the caller's order. A card with no part number
// goes after the numbered ones whichever way the column runs; ties keep the
// caller's order, so the list does not shuffle when a column has many equals.
export function sortCards(cards: Card[], s: SortState): Card[] {
  if (s.key === 'default') return cards.slice();
  const at = new Map(cards.map((c, i) => [c, i]));
  const key = s.key;
  return cards.slice().sort((a, b) => {
    let v = 0;
    if (key === 'no') {
      const na = splitName(a).no;
      const nb = splitName(b).no;
      if (!na !== !nb) return na ? -1 : 1;
      v = natural(na, nb);
    } else if (key === 'name') {
      v = natural(splitName(a).name, splitName(b).name);
    } else {
      v = statOf(a, key) - statOf(b, key);
    }
    return v * s.dir || at.get(a)! - at.get(b)!;
  });
}

// ---------- comparing two cards ----------

export interface StatDiff {
  key: StatKey;
  label: string;
  a: number;
  b: number;
  // 'better' / 'worse' for the card being looked at (b) against the one it is
  // held against (a): more of a stat is better, more Points is worse.
  verdict: 'better' | 'worse' | 'same';
  // How it reads: "Higher Armor", "Lower Points".
  text: string;
}

export function compareStats(a: Card, b: Card): StatDiff[] {
  const out: StatDiff[] = [];
  for (const s of STATS) {
    if (!statApplies(s.key, [a, b])) continue;
    const va = statOf(a, s.key);
    const vb = statOf(b, s.key);
    // A stat neither card has says nothing (a pilot's Armor, a backpack's Move).
    if (s.key !== 'score' && !va && !vb) continue;
    const d = vb - va;
    const verdict = d === 0 ? 'same' : (d > 0) === (s.key !== 'score') ? 'better' : 'worse';
    const text = d === 0 ? `Same ${s.label}` : `${d > 0 ? 'Higher' : 'Lower'} ${s.label}`;
    out.push({ key: s.key, label: s.label, a: va, b: vb, verdict, text });
  }
  return out;
}
