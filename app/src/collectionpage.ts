// MY COLLECTION (/collection): the player's saved squads, saved units, built
// pieces and boxes on one page of their own (OTTO, 2026-11-11: "expand the 'My
// Collection' into multiple sections ... so players can review their saved
// units and then our tabletop and pad app can all be linked"). Picked from a
// run of mockups the same day: the HANGAR layout on a desktop (squad list on
// the left, the open squad as one bay per mech with its cards laid out) and
// the CARD GRID on a phone (a squad's cards three to a row under each mech).
//
// It owns no data. The squads are squadstore.ts, the units presets.ts, the
// built pieces and boxes collection.ts, and library.ts / collection.ts carry
// them to the account, so a squad saved here is on the pad and the tabletop of
// every device the player signs in on. The Tabletop and the Pad still take a
// squad by its id in the address (?squad=, main.ts and pad.ts), but the page
// no longer links to them from a squad (OTTO, 2026-11-11: "remove the play on
// tabletop and pad buttons"); the squad is simply there when they open.
import './reference.css';
import './partpicker.css';
import './collectionpage.css';
import type { Card, MechLoadout } from './types';
import { boxCoverUrl, cardImageUrl, cardName, faceOf, FACTION_LABEL, isDiscardCard, isListedBox, isModeFace, loadData, mechArtLayers, assetUrl, type GameData } from './data';
import { EmberApi } from './api';
import { bindLibrary, librarySync, onLibrary } from './library';
import { bindCollection, copiesOf, hasAny, loadCollection, onCollection, physicalKey, saveCollection, tracked } from './collection';
import {
  deleteSquad, isBuiltInSquad, loadoutDice, loadoutFaction, loadoutPoints, type UnitDice, loadSquads, savedSquadPoints, squadCap, updateSquad,
  SQUAD_CAPS, type SavedSquad,
} from './squadstore';
import { deleteMechPreset, isBuiltInPreset, loadMechPresets, updateMechPreset, type MechPreset } from './presets';
import { builtInKind, hiddenBuiltIns, restoreBuiltIns } from './builtins';
import { BUILD_SLOTS, buildDefaultName, confirmLegalBuild, mechBuilderHtml, openMechSlot } from './mechbuilder';
import { fillPortraits } from './cardart';
import { openBoxSheet, openCardSheet, useSheetData } from './cardsheet';
import { carryMechEdit, linksOf, linksSummary } from './mechlinks';
import { groupByFaction, openPartPicker } from './partpicker';
import { importSquadFile } from './importer';
import { squadHasOutdatedCard, squadImageName, squadImagePng, type SquadImage } from './squadimage';
import { alertDialog, choiceDialog, confirmDialog, promptDialog } from './dialog';
import { printsWide } from './images';
import { registerOffline } from './offline';
import { homeChipHtml, mountReturnBar, returnTo } from './returnto';
import { isCarrier, MERCENARY_FACTIONS } from './units';
import { cardFitsSquadFaction, isLaunchedUnit, legalLoadCards, legalSlotCards, squadFactionOf, unitFitsSquad, type SquadUnits } from './buildrules';

type Tab = 'squads' | 'units' | 'built' | 'boxes';
type PartsFrom = 'all' | 'own' | 'built';
const TABS: { id: Tab; label: string }[] = [
  { id: 'squads', label: 'Squads' },
  { id: 'units', label: 'Units' },
  { id: 'built', label: 'Built pieces' },
  { id: 'boxes', label: 'Boxes' },
];
const SLOTS: (keyof MechLoadout)[] = ['torso', 'chasis', 'leftHand', 'rightHand', 'backpack', 'pilot'];
const SLOT_LABEL: Record<string, string> = Object.fromEntries(BUILD_SLOTS.map((s) => [s.key, s.label]));
const PREF = 'ember-collection-page-v1';

const root = document.getElementById('cl-root')!;
// Opened from the Pad (?from=pad): the home chip and a bar over the page go
// back there instead of the main landing (src/returnto.ts).
const cameFrom = returnTo(location.search);
mountReturnBar(root, cameFrom);
const api = new EmberApi();
let data: GameData | null = null;
let loadError = '';

// What the viewer was looking at, kept per browser so a reload opens where
// they left off. Never anything that must survive: the stores hold that.
const view = {
  tab: 'squads' as Tab,
  squad: '',
  capFilter: 0,
  // The squad list's and the units' faction filters (OTTO, 2026-11-12), '' for all.
  facFilter: '',
  unitFac: '',
  // The phone shows a squad full screen; the desktop beside its list.
  phoneOpen: false,
  piecesQuery: '',
  // The Built pieces tab's filters (OTTO, 2026-11-16): faction, part type,
  // and which states show.
  piecesFac: '',
  piecesType: '',
  piecesShow: 'all' as 'all' | 'built' | 'todo',
  boxFaction: '',
  // Which parts the builder offers (a player on a phone, 2026-11-15: "an
  // option of built parts only"): every card, what the boxes and built pieces
  // hold, or the built pieces alone. Kept per browser.
  partsFrom: 'all' as PartsFrom,
  // The unit open in the builder drawer: a copy, saved only on Save.
  // `target` is set when the drawer was opened from a squad's "Add a mech":
  // the mech goes into that squad (or a new one by that name) on Add.
  // `edit` is set when the drawer edits a mech INSIDE a squad: that squad and
  // its place in it. `was` is the build as it opened, so the save can carry the
  // change to every other place holding the same build (mechlinks.ts).
  unit: null as null | {
    id: string; name: string; mech: MechLoadout; builtIn: boolean; was?: MechLoadout;
    target?: { squad?: string; newName?: string };
    edit?: { squad: string; index: number };
  },
};
try {
  const raw = JSON.parse(localStorage.getItem(PREF) ?? '{}') as Partial<typeof view>;
  if (raw.tab && TABS.some((t) => t.id === raw.tab)) view.tab = raw.tab;
  if (typeof raw.squad === 'string') view.squad = raw.squad;
  if (typeof raw.capFilter === 'number') view.capFilter = raw.capFilter;
  if (typeof raw.facFilter === 'string') view.facFilter = raw.facFilter;
  if (typeof raw.unitFac === 'string') view.unitFac = raw.unitFac;
  if (raw.partsFrom === 'own' || raw.partsFrom === 'built') view.partsFrom = raw.partsFrom;
} catch {
  // Storage blocked or garbled: the defaults.
}
function remember(): void {
  try {
    localStorage.setItem(PREF, JSON.stringify({ tab: view.tab, squad: view.squad, capFilter: view.capFilter, facFilter: view.facFilter, unitFac: view.unitFac, partsFrom: view.partsFrom }));
  } catch {
    // Storage blocked: the page still works, it just forgets.
  }
}

const phoneQuery = window.matchMedia('(max-width: 860px)');
const isPhone = (): boolean => phoneQuery.matches;

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const FAC_SHORT: Record<string, string> = { RDL: 'RDL', UN: 'UN', GOF: 'GoF', PD: 'PD', COLLABORATION: 'Collab' };
const facTag = (f: string | null): string => (f ? `<span class="cl-fac" data-fac="${esc(f)}">${esc(FAC_SHORT[f] ?? f)}</span>` : '');

// ---------- reading a squad ----------

interface SquadView {
  sq: SavedSquad;
  points: number;
  cap: number;
  faction: string | null;
  factions: string[];
  builtIn: boolean;
}

function squadFaction(d: GameData, sq: SavedSquad): { main: string | null; all: string[] } {
  const all = new Set<string>();
  for (const m of sq.mechs) {
    const f = loadoutFaction(d, m.loadout);
    if (f) all.add(f);
  }
  for (const dr of sq.drones) {
    const c = d.byId.get(dr.cardId);
    const f = c ? d.factionOf(c) : null;
    if (f) all.add(f);
  }
  // Mercenaries (PD, the Collaboration) join any squad, so they never set its
  // faction while a real allegiance is there (units.ts MERCENARY_FACTIONS; OTTO,
  // 2026-11-16: "PD parts (mechs/drones) are allowed to be mixed in with any of
  // the factions").
  const own = [...all].filter((f) => !MERCENARY_FACTIONS.includes(f));
  const first = sq.mechs.map((m) => loadoutFaction(d, m.loadout)).find((f) => f && !MERCENARY_FACTIONS.includes(f));
  return { main: first ?? own[0] ?? [...all][0] ?? null, all: [...all] };
}

// THE BUILD RULES (buildrules.ts, shared with the Tabletop and the Pad): one
// faction per mech, one faction per squad plus mercenaries (PD, the
// Collaboration), one pilot per mech and never the same pilot twice in a
// squad. A player, 2026-11-16: "I've added my first unit (UN for instance),
// I'm given the options for GOF and RDL when I go to add my second unit."
// What a squad is offered (parts for a mech built or edited in it, saved
// units, drones) follows them. `skipMech` leaves out the mech being edited,
// so a squad's only mech is not held to itself.
function squadUnits(sqId: string | undefined, skipMech?: number): SquadUnits | undefined {
  const sq = sqId ? findSquad(sqId) : undefined;
  if (!sq) return undefined;
  return { mechs: sq.mechs.filter((_, i) => i !== skipMech).map((m) => m.loadout), drones: sq.drones.map((x) => x.cardId) };
}
function squadOwnFaction(d: GameData, sqId: string | undefined, skipMech?: number): string | null {
  const u = squadUnits(sqId, skipMech);
  return u ? squadFactionOf(d, u) : null;
}

// The faction the drawer's build is held to: the squad it is being built for
// or edited in. A unit built on the Units tab is held to nothing.
function drawerFaction(d: GameData, u: NonNullable<typeof view.unit>): string | null {
  if (u.edit) return squadOwnFaction(d, u.edit.squad, u.edit.index);
  return squadOwnFaction(d, u.target?.squad);
}
const factionWords = (f: string): string => `${FAC_SHORT[f] ?? f} and mercenary (PD, Collaboration)`;

function squadViews(d: GameData): SquadView[] {
  return loadSquads()
    .map((sq) => {
      const points = savedSquadPoints(d, sq);
      const f = squadFaction(d, sq);
      return { sq, points, cap: squadCap(sq, points), faction: f.main, factions: f.all, builtIn: isBuiltInSquad(sq.id) };
    })
    // The player's own first, newest on top; the shipped starters after.
    .sort((a, b) => Number(a.builtIn) - Number(b.builtIn) || b.sq.saved - a.sq.saved || a.sq.name.localeCompare(b.sq.name));
}

// What the squad's header says about it: the cap, mixed factions, a mech
// missing a core Part or its pilot. Warned, never blocked (the house rule).
function squadIssues(d: GameData, v: SquadView): string[] {
  const out: string[] = [];
  if (v.points > v.cap) out.push(`${v.points - v.cap}p over ${v.cap}`);
  const own = v.factions.filter((f) => !MERCENARY_FACTIONS.includes(f));
  if (own.length > 1) out.push(`mixes ${own.map((f) => FAC_SHORT[f] ?? f).join(' + ')}`);
  for (const m of v.sq.mechs) {
    if (!m.loadout.torso || !m.loadout.chasis || !(m.loadout.leftHand || m.loadout.rightHand)) { out.push('a mech is missing a core part'); break; }
  }
  if (v.sq.mechs.some((m) => !m.loadout.pilot)) out.push('a mech has no pilot');
  void d;
  return out;
}

function mechName(d: GameData, m: { name?: string; loadout: MechLoadout }): string {
  return m.name?.trim() || buildDefaultName(d, m.loadout) || 'Unnamed mech';
}

// ---------- drawing pieces ----------

// The mech's picture from its Parts, back to front: the board's own stack
// (data.ts mechArtLayers). A Part with no layer art simply drops out.
function mechArt(m: MechLoadout, cls = ''): string {
  const layers = mechArtLayers(m);
  return `<div class="cl-mech ${cls}">${layers.map((u) => `<img class="cl-layer" src="${esc(u)}" alt="" loading="lazy">`).join('')}</div>`;
}

function cardTile(d: GameData, id: string, label = '', extra = ''): string {
  const c = d.byId.get(id);
  const wide = c ? printsWide(c) : false;
  const name = c ? cardName(c) : id;
  return `<button type="button" class="cl-card${wide ? ' wide' : ''} ${extra}" data-act="zoom" data-id="${esc(id)}" title="${esc(name)}">
    <img class="cl-cardimg" src="${esc(cardImageUrl(id))}" alt="${esc(name)}" loading="lazy" data-name="${esc(name)}">
    ${label ? `<span class="cl-slot">${esc(label)}</span>` : ''}
  </button>`;
}

// One slot of a mech in a squad (OTTO, 2026-11-11: "easier to remove or swap
// out parts of existing mechs inside of a squad"): the card, which opens the
// Reference's sheet for it, and under it Swap, Details and Remove. An empty
// slot is itself the way to fill it.
function bayCard(d: GameData, sqId: string, i: number, k: keyof MechLoadout, id: string | undefined, label: boolean): string {
  const at = `data-id="${esc(sqId)}" data-i="${i}" data-slot="${k}"`;
  if (!id) {
    return `<div class="cl-bc"><button type="button" class="cl-card empty add" data-act="slot-swap" ${at} title="Add a ${esc(SLOT_LABEL[k])}"><span class="cl-plus">+</span><span class="cl-slot">${esc(SLOT_LABEL[k])}</span></button></div>`;
  }
  return `<div class="cl-bc">${cardTile(d, id, label ? SLOT_LABEL[k] : '')}
    <div class="cl-bc-acts">
      <button type="button" data-act="slot-swap" ${at} title="Swap this ${esc(SLOT_LABEL[k])}" aria-label="Swap">${ICON.swap}</button>
      <button type="button" data-act="read" data-id="${esc(id)}" title="Card details, as on the Reference" aria-label="Card details">${ICON.info}</button>
      <button type="button" class="rm" data-act="slot-remove" ${at} title="Remove this ${esc(SLOT_LABEL[k])}" aria-label="Remove">✕</button>
    </div></div>`;
}

// A squad's drones and Tactics Cards: each card with Details and Remove under
// it, the way a mech's slots have, and an empty tile at the end to add one.
// A Carrier's load shows beside it as it was imported or saved elsewhere.
// A mech's blue (Dodge) and yellow (Electronic) dice, summed over its Parts,
// as the cut-out symbols (OTTO, 2026-11-17). Mechs only: a drone's card
// prints its own and nothing changes them.
function diceHtml(x: UnitDice): string {
  const ic = (f: string): string => `<img src="${esc(assetUrl(`tokens/tab/glyph_${f}.png`))}" alt="">`;
  return `<span class="cl-dice" title="Dodge ${x.dodge} blue dice · Electronic ${x.dash ? '–' : x.electronic} yellow dice"><span class="cl-die">${ic('dodge')}${x.dodge}</span><span class="cl-die">${ic('electronic')}${x.dash ? '–' : x.electronic}</span></span>`;
}

function extraCard(d: GameData, id: string, rm: string): string {
  return `<div class="cl-bc">${cardTile(d, id)}
    <div class="cl-bc-acts">
      <button type="button" data-act="read" data-id="${esc(id)}" title="Card details, as on the Reference" aria-label="Card details">${ICON.info}</button>
      <button type="button" class="rm" ${rm} title="Take it out of the squad" aria-label="Remove">✕</button>
    </div></div>`;
}
function addTile(act: string, sqId: string, label: string, wide: boolean): string {
  return `<div class="cl-bc"><button type="button" class="cl-card empty add${wide ? ' wide' : ''}" data-act="${act}" data-id="${esc(sqId)}" title="Add a ${esc(label.toLowerCase())}"><span class="cl-plus">+</span><span class="cl-slot">${esc(label)}</span></button></div>`;
}
// A Carrier Tarantula's Load sits right after it (OTTO, 2026-11-17: "no
// option to give them any Loads"): the Backpack it carries, with Swap,
// Details and Remove like a mech's slot, or an empty "+ Load" tile. Going on
// empty is legal (FAQ O8), so the empty tile is an offer, not a warning.
function loadTile(d: GameData, sqId: string, i: number, load: string | undefined): string {
  const at = `data-id="${esc(sqId)}" data-i="${i}"`;
  if (!load) {
    return `<div class="cl-bc cl-load"><button type="button" class="cl-card empty add" data-act="load-pick" ${at} title="Give this Carrier a Backpack to carry. Optional: it may go on empty."><span class="cl-plus">+</span><span class="cl-slot">Load</span></button></div>`;
  }
  return `<div class="cl-bc cl-load">${cardTile(d, load, 'Load')}
    <div class="cl-bc-acts">
      <button type="button" data-act="load-pick" ${at} title="Swap this Load" aria-label="Swap">${ICON.swap}</button>
      <button type="button" data-act="read" data-id="${esc(load)}" title="Card details, as on the Reference" aria-label="Card details">${ICON.info}</button>
      <button type="button" class="rm" data-act="load-off" ${at} title="Take the Load off" aria-label="Remove">✕</button>
    </div></div>`;
}
function dronesHtml(d: GameData, sq: SavedSquad): string {
  return sq.drones.map((x, i) => {
    const c = d.byId.get(x.cardId);
    const carrier = !!c && isCarrier(c);
    const card = extraCard(d, x.cardId, `data-act="drone-remove" data-id="${esc(sq.id)}" data-i="${i}"`);
    // A Load on a drone that is not a Carrier (an import) still shows, so it
    // can be seen and taken off.
    return card + (carrier || x.backpack ? loadTile(d, sq.id, i, x.backpack) : '');
  }).join('')
    + addTile('drone-add', sq.id, 'Drone', true);
}
function tacticsHtml(d: GameData, sq: SavedSquad): string {
  return (sq.tactics ?? []).map((id) => extraCard(d, id, `data-act="tactic-remove" data-id="${esc(sq.id)}" data-card="${esc(id)}"`)).join('')
    + addTile('tactic-add', sq.id, 'Tactics card', false);
}

// The points gauge: one cell per 50 points of the cap, the last part-filled.
function gauge(points: number, cap: number): string {
  const cells = Math.round(cap / 50);
  const filled = points / 50;
  let h = '';
  for (let i = 0; i < cells; i++) {
    if (i + 1 <= filled) h += '<i class="f"></i>';
    else if (i < filled) h += `<i class="p" style="--part:${Math.round((filled - i) * 100)}%"></i>`;
    else h += '<i></i>';
  }
  const over = points > cap;
  return `<div class="cl-gauge${over ? ' over' : ''}" role="img" aria-label="${points} of ${cap} points">${h}</div>`;
}

function capSeg(current: number, act: string, withAll = false): string {
  const opts: [number, string][] = [...(withAll ? [[0, 'All'] as [number, string]] : []), ...SQUAD_CAPS.map((c) => [c, String(c)] as [number, string])];
  return `<div class="cl-seg" role="group">${opts.map(([c, l]) => `<button type="button" class="${c === current ? 'on' : ''}" data-act="${act}" data-cap="${c}" aria-pressed="${c === current}">${l}</button>`).join('')}</div>`;
}

const ICON = {
  image: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="1.5"/><circle cx="5.8" cy="6" r="1.2"/><path d="M14 10.5l-3.5-3.5L4 13.5"/></svg>',
  edit: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M10.5 2.5l3 3-8 8H2.5v-3z"/></svg>',
  dup: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="5" y="5" width="9" height="9" rx="1.5"/><path d="M11 5V3.5A1.5 1.5 0 009.5 2h-6A1.5 1.5 0 002 3.5v6A1.5 1.5 0 003.5 11H5"/></svg>',
  bin: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4"/></svg>',
  swap: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5h9l-2.5-2.5M13 11H4l2.5 2.5"/></svg>',
  info: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M8 7.2V11M8 5v.01"/></svg>',
  more: '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="3" cy="8" r="1.5"/><circle cx="8" cy="8" r="1.5"/><circle cx="13" cy="8" r="1.5"/></svg>',
};

function syncChip(): string {
  const who = api.user;
  if (!who) {
    return `<a class="cl-sync off" href="../pad/" title="Sign in on the Pad to keep your squads on every device"><span class="dot"></span>On this device only <em>· sign in to sync</em></a>`;
  }
  const s = librarySync();
  if (s.unsent) return `<span class="cl-sync wait"><span class="dot"></span>Saving to your account…</span>`;
  const when = s.updatedAt ? ago(s.updatedAt) : '';
  return `<span class="cl-sync"><span class="dot"></span>Synced to ${esc(who.username)} <em>· desktop + phone${when ? ` · ${when}` : ''}</em></span>`;
}

function ago(t: number): string {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

// ---------- the page ----------

function render(): void {
  const scrollY = window.scrollY;
  if (!data) {
    root.innerHTML = `<div class="cl-page"><p class="cl-loading">${loadError ? esc(loadError) : 'Loading your collection…'}</p></div>`;
    return;
  }
  const d = data;
  const squads = squadViews(d);
  const units = loadMechPresets();
  const col = loadCollection();
  const pieces = Object.values(col.cards).reduce((a, n) => a + n, 0);
  const boxes = Object.values(col.boxes).reduce((a, n) => a + n, 0);
  const counts: Record<Tab, number> = { squads: squads.length, units: units.length, built: pieces, boxes };
  const phone = isPhone();
  const openSquad = squads.find((v) => v.sq.id === view.squad) ?? null;

  // The phone's open squad is its own screen, with its own header.
  if (phone && view.tab === 'squads' && view.phoneOpen && openSquad) {
    // The unit drawer opens over the squad here too: Add a mech, the edit
    // pencil (reported by a player on a phone, 2026-11-15: "the build screen
    // doesn't appear").
    root.innerHTML = `<div class="cl-page cl-phone">${phoneSquadHtml(d, openSquad)}</div>${view.unit ? unitDrawerHtml(d) : ''}`;
    after();
    return;
  }

  const importBtn = (k: 'squad' | 'unit') => `<button type="button" class="cl-btn" data-act="import" data-kind="${k}" title="${k === 'squad' ? 'Add a squad from a squad picture or .json file' : 'Save the mechs in a squad picture or .json file as units'}">Import</button>`;
  const newBtn = view.tab === 'units'
    ? `${importBtn('unit')}<button type="button" class="cl-btn pri" data-act="unit-new">+ New unit</button>`
    : view.tab === 'squads' ? `${importBtn('squad')}<button type="button" class="cl-btn pri" data-act="squad-new">+ New squad</button>` : '';
  const head = `<header class="cl-top">
      ${homeChipHtml(cameFrom)}
      <span class="cl-sys"><b>COL</b> // MY COLLECTION</span>
      <span class="cl-grow"></span>
      ${phone ? '' : syncChip()}
    </header>
    <div class="cl-titlerow">
      <div><div class="cl-eyebrow">YOUR HANGAR</div><h1>My <span>Collection</span></h1></div>
      <span class="cl-grow"></span>${newBtn}
    </div>
    ${phone ? `<div class="cl-phsync">${syncChip()}</div>` : ''}
    <div class="cl-tabwrap">
      <nav class="ref-tabs cl-tabs" role="tablist">${TABS.map((t) => `<button type="button" role="tab" class="${t.id === view.tab ? 'active' : ''}" aria-selected="${t.id === view.tab}" data-act="tab" data-tab="${t.id}">${esc(t.label)}<span class="tab-n">${counts[t.id]}</span></button>`).join('')}</nav>
      ${view.tab === 'units' ? unitFacetsHtml(d, units) : ''}
    </div>`;

  let body = '';
  if (view.tab === 'squads') body = phone ? phoneSquadListHtml(d, squads) : hangarHtml(d, squads, openSquad);
  else if (view.tab === 'units') body = unitsHtml(d, units, squads);
  else if (view.tab === 'built') body = piecesHtml(d);
  else body = boxesHtml(d);

  root.innerHTML = `<div class="cl-page${phone ? ' cl-phone' : ''}"><span class="cl-corner tl"></span><span class="cl-corner tr"></span>${head}${body}</div>${view.unit ? unitDrawerHtml(d) : ''}`;
  after();
  window.scrollTo(0, scrollY);
}

function after(): void {
  fillPortraits(root, true);
  // The squad list is as wide as the tab row above it, so the two line up
  // (OTTO, 2026-11-12: "uniform design so those two spaces would line up").
  // Measured, because the tabs' width follows their counts.
  const tabs = root.querySelector<HTMLElement>('.cl-tabs');
  const page = root.querySelector<HTMLElement>('.cl-page');
  if (tabs && page) page.style.setProperty('--cl-tabs-w', `${Math.ceil(tabs.getBoundingClientRect().width)}px`);
  const search = root.querySelector<HTMLInputElement>('.cl-search[data-act="pieces-q"]');
  if (search && document.activeElement !== search && view.piecesQuery) {
    search.focus();
    search.setSelectionRange(search.value.length, search.value.length);
  }
}

// ---------- squads: the hangar (desktop) ----------

function squadTile(v: SquadView, on: boolean): string {
  const sq = v.sq;
  // The first two only (OTTO, 2026-11-11: more "starts to bunch things up").
  const mechs = sq.mechs.slice(0, 2);
  const n = `${sq.mechs.length} mech${sq.mechs.length === 1 ? '' : 's'}${sq.drones.length ? ` · ${sq.drones.length} drone${sq.drones.length === 1 ? '' : 's'}` : ''}`;
  return `<button type="button" class="cl-tile${on ? ' on' : ''}" data-fac="${esc(v.faction ?? '')}" data-act="squad-open" data-id="${esc(sq.id)}">
    <span class="cl-tile-mechs">${mechs.map((m) => mechArt(m.loadout)).join('')}</span>
    <span class="cl-tile-tx">
      <span class="cl-tile-tags">${facTag(v.faction)}${v.builtIn ? '<span class="cl-tag">starter</span>' : ''}</span>
      <span class="cl-tile-name">${esc(sq.name)}</span>
      <span class="cl-tile-sub">${n}</span>
    </span>
    <span class="cl-tile-ft">${gauge(v.points, v.cap)}<span class="cl-pts${v.points > v.cap ? ' over' : ''}">${v.points}<i>/${v.cap}</i></span></span>
  </button>`;
}

const SQUAD_FACS = ['RDL', 'UN', 'GOF', 'PD', 'COLLABORATION'];
const inFaction = (v: SquadView, f: string): boolean => v.faction === f || v.factions.includes(f);
const bySize = (squads: SquadView[]): SquadView[] => (view.capFilter ? squads.filter((v) => v.cap === view.capFilter) : squads);

function filtered(squads: SquadView[]): SquadView[] {
  const sized = bySize(squads);
  return view.facFilter ? sized.filter((v) => inFaction(v, view.facFilter)) : sized;
}

// The faction row (OTTO, 2026-11-12: "if there are a ton of squads we can
// click RDL or UN to only show those"): the Reference's facets, counted within
// the game size picked, offering only the factions the player has squads of.
function facetsHtml(squads: SquadView[]): string {
  const sized = bySize(squads);
  const facs = SQUAD_FACS.filter((f) => squads.some((v) => inFaction(v, f)) || view.facFilter === f);
  return facetRow('fac-filter', view.facFilter, sized.length, facs.map((f) => ({ f, n: sized.filter((v) => inFaction(v, f)).length })));
}

// One row of faction buttons, all the same width and filling the row
// (OTTO, 2026-11-12), shared by Squads and Units.
function facetRow(act: string, current: string, all: number, facs: { f: string; n: number }[]): string {
  if (!facs.length) return '';
  // The Reference's own buttons: a faction's colour shows when it is picked.
  const btn = (f: string, label: string, n: number): string => `<button type="button" class="ref-facet${current === f ? ' active' : ''}"${f ? ` data-fac="${esc(f)}"` : ''} data-act="${act}" data-fac-pick="${esc(f)}" aria-pressed="${current === f}">${esc(label)} <span class="fc-n">${n}</span></button>`;
  return `<div class="ref-facets cl-facets" role="group" aria-label="Faction">
    ${btn('', 'All', all)}${facs.map((x) => btn(x.f, FACTION_LABEL[x.f] ?? x.f, x.n)).join('')}
  </div>`;
}

function emptyFilterText(): string {
  const fac = view.facFilter ? `${FAC_SHORT[view.facFilter] ?? view.facFilter} ` : '';
  return view.capFilter ? `No ${fac}squads saved for ${view.capFilter} points yet.` : `No ${fac}squads saved yet.`;
}

function hangarHtml(d: GameData, squads: SquadView[], open: SquadView | null): string {
  const list = filtered(squads);
  const sel = open && list.includes(open) ? open : list[0] ?? null;
  if (sel) view.squad = sel.sq.id;
  const hidden = hiddenBuiltIns().filter((id) => builtInKind(id) === 'squad').length;
  return `<div class="cl-hangar">
    <aside class="cl-list">
      <div class="cl-listhead"><span class="cl-lbl">Game size</span>${capSeg(view.capFilter, 'cap-filter', true)}</div>
      ${facetsHtml(squads)}
      ${list.length ? list.map((v) => squadTile(v, v === sel)).join('') : `<p class="cl-empty">${esc(emptyFilterText())}</p>`}
      ${hidden ? `<button type="button" class="cl-link" data-act="restore" data-kind="squad">Show the built-in starter squads again (${hidden})</button>` : ''}
    </aside>
    <section class="cl-main">${sel ? squadDetailHtml(d, sel) : emptySquadsHtml()}</section>
  </div>`;
}

function emptySquadsHtml(): string {
  return `<div class="cl-blank"><h2>No squad yet</h2><p>Build units on the Units tab, then put them together here. Squads you save on the Pad or the Tabletop show up here too.</p>
    <button type="button" class="cl-btn pri" data-act="squad-new">+ New squad</button></div>`;
}

function squadActions(v: SquadView): string {
  const id = esc(v.sq.id);
  return `<button type="button" class="cl-btn" data-act="squad-image" data-id="${id}" title="Save the squad as one picture, with the squad inside it to import">${ICON.image} Save image</button>
    <button type="button" class="cl-btn" data-act="squad-rename" data-id="${id}">${ICON.edit} Rename</button>
    <button type="button" class="cl-btn icon" data-act="squad-dup" data-id="${id}" title="Duplicate" aria-label="Duplicate">${ICON.dup}</button>
    <button type="button" class="cl-btn icon" data-act="squad-del" data-id="${id}" title="${v.builtIn ? 'Put away' : 'Delete'}" aria-label="Delete">${ICON.bin}</button>`;
}

function squadDetailHtml(d: GameData, v: SquadView): string {
  const sq = v.sq;
  const issues = squadIssues(d, v);
  const dronePts = sq.drones.reduce((n, x) => n + (d.byId.get(x.cardId)?.score ?? 0) + (x.backpack ? d.byId.get(x.backpack)?.score ?? 0 : 0), 0);
  const tacPts = (sq.tactics ?? []).reduce((n, id) => n + (d.byId.get(id)?.score ?? 0), 0);
  const bays = sq.mechs.map((m, i) => {
    const f = loadoutFaction(d, m.loadout);
    const pilot = m.loadout.pilot ? d.byId.get(m.loadout.pilot) : undefined;
    return `<article class="cl-bay">
      <div class="cl-plate" data-fac="${esc(f ?? '')}">
        <div class="cl-bay-top"><span class="cl-lbl">Mech ${i + 1}</span><span class="cl-pts">${loadoutPoints(d, m.loadout)}<i>p</i></span></div>
        ${mechArt(m.loadout)}
        <div class="cl-bay-foot"><div class="cl-bay-name"><b>${esc(mechName(d, m))}</b><span class="cl-lbl" title="${pilot ? esc(cardName(pilot)) : ''}">${pilot ? `Pilot · ${esc(cardName(pilot))}` : 'No pilot'}</span></div>
        <button type="button" class="cl-ico cl-bay-edit" data-act="mech-edit" data-id="${esc(sq.id)}" data-i="${i}" title="Edit this mech" aria-label="Edit ${esc(mechName(d, m))}">${ICON.edit}</button></div>
        <button type="button" class="ui-x cl-bay-x" data-act="mech-remove" data-id="${esc(sq.id)}" data-i="${i}" title="Take this mech out of the squad" aria-label="Take ${esc(mechName(d, m))} out">✕</button>
      </div>
      <div class="cl-bay-dice">${diceHtml(loadoutDice(d, m.loadout))}</div>
      <div class="cl-bay-cards">${SLOTS.map((k) => bayCard(d, sq.id, i, k, m.loadout[k], true)).join('')}</div>
    </article>`;
  }).join('');
  const drones = `<div class="cl-sec"><span class="cl-lbl">Drones · ${dronePts}p</span></div>
    <div class="cl-row-wide">${dronesHtml(d, sq)}</div>`;
  const tactics = `<div class="cl-sec"><span class="cl-lbl">Tactics cards · ${tacPts}p</span></div>
    <div class="cl-row-tac">${tacticsHtml(d, sq)}</div>`;
  return `<div class="cl-head" data-fac="${esc(v.faction ?? '')}">
      <div class="cl-head-l">
        <div class="cl-head-tags">${facTag(v.faction)}${v.builtIn ? '<span class="cl-tag">starter</span>' : ''}
          ${issues.length ? `<span class="cl-warn">${esc(issues.join(' · '))}</span>` : '<span class="cl-ok">✓ Legal</span>'}</div>
        <h2>${esc(sq.name)}</h2>
        <div class="cl-head-gauge">${gauge(v.points, v.cap)}</div>
        <div class="cl-stats">
          <div><span class="cl-lbl">Points</span><b class="${v.points > v.cap ? 'over' : ''}">${v.points}<i>/${v.cap}</i></b></div>
          <div><span class="cl-lbl">Mechs</span><b>${sq.mechs.length}</b></div>
          <div><span class="cl-lbl">Drones</span><b>${sq.drones.length}</b></div>
          <div><span class="cl-lbl">Free</span><b>${Math.max(0, v.cap - v.points)}<i>p</i></b></div>
          <div class="cl-capbox"><span class="cl-lbl">Built for</span>${capSeg(v.cap, 'squad-cap')}</div>
        </div>
      </div>
      <div class="cl-actions">${squadActions(v)}</div>
    </div>
    ${bays}
    <button type="button" class="cl-addbay" data-act="mech-add" data-id="${esc(sq.id)}">+ Add a mech <em>build a new one or pick a saved unit</em></button>
    ${drones}${tactics}`;
}

// ---------- squads: the phone ----------

function phoneSquadListHtml(d: GameData, squads: SquadView[]): string {
  void d;
  const list = filtered(squads);
  const hidden = hiddenBuiltIns().filter((id) => builtInKind(id) === 'squad').length;
  return `<div class="cl-phlist">
    <div class="cl-listhead"><span class="cl-lbl">Game size</span>${capSeg(view.capFilter, 'cap-filter', true)}</div>
    ${facetsHtml(squads)}
    ${list.length ? list.map((v) => squadTile(v, false)).join('') : squads.length ? `<p class="cl-empty">${esc(emptyFilterText())}</p>` : emptySquadsHtml()}
    ${hidden ? `<button type="button" class="cl-link" data-act="restore" data-kind="squad">Show the built-in starter squads again (${hidden})</button>` : ''}
  </div>`;
}

function phoneSquadHtml(d: GameData, v: SquadView): string {
  const sq = v.sq;
  const issues = squadIssues(d, v);
  const mechs = sq.mechs.map((m, i) => `<div class="cl-div"><span>${esc(mechName(d, m))}</span>${diceHtml(loadoutDice(d, m.loadout))}<b>${loadoutPoints(d, m.loadout)}p</b>
      <button type="button" class="ui-x" data-act="mech-remove" data-id="${esc(sq.id)}" data-i="${i}" aria-label="Take ${esc(mechName(d, m))} out">✕</button></div>
    <div class="cl-phmech" data-fac="${esc(loadoutFaction(d, m.loadout) ?? '')}">${mechArt(m.loadout)}
      <button type="button" class="cl-ico cl-phedit" data-act="mech-edit" data-id="${esc(sq.id)}" data-i="${i}" title="Edit this mech" aria-label="Edit ${esc(mechName(d, m))}">${ICON.edit}</button></div>
    <div class="cl-grid3">${SLOTS.map((k) => bayCard(d, sq.id, i, k, m.loadout[k], false)).join('')}</div>`).join('');
  const drones = `<div class="cl-div"><span>Drones</span><b>${sq.drones.reduce((n, x) => n + (d.byId.get(x.cardId)?.score ?? 0) + (x.backpack ? d.byId.get(x.backpack)?.score ?? 0 : 0), 0)}p</b></div>
    <div class="cl-grid2">${dronesHtml(d, sq)}</div>`;
  const tactics = `<div class="cl-div"><span>Tactics</span><b>${(sq.tactics ?? []).reduce((n, id) => n + (d.byId.get(id)?.score ?? 0), 0)}p</b></div><div class="cl-grid3">${tacticsHtml(d, sq)}</div>`;
  return `<header class="cl-phhead">
      <button type="button" class="ui-home" data-act="phone-back" aria-label="Back to squads"><b>‹</b>SQUADS</button>
      <h2>${esc(sq.name)}</h2>
    </header>
    <div class="cl-phbody" data-fac="${esc(v.faction ?? '')}">
      <div class="cl-phmeta">${facTag(v.faction)}${issues.length ? `<span class="cl-warn">${esc(issues.join(' · '))}</span>` : '<span class="cl-ok">✓ Legal</span>'}<span class="cl-grow"></span>${capSeg(v.cap, 'squad-cap')}</div>
      <div class="cl-phpts"><span class="cl-pts big${v.points > v.cap ? ' over' : ''}">${v.points}<i>/${v.cap}</i></span>${gauge(v.points, v.cap)}</div>
      ${mechs}${drones}${tactics}
    </div>
    <div class="cl-sticky">
      <button type="button" class="cl-btn pri" data-act="mech-add" data-id="${esc(sq.id)}">+ Add a mech</button>
      <button type="button" class="cl-btn icon" data-act="squad-more" data-id="${esc(sq.id)}" aria-label="More">${ICON.more}</button>
    </div>`;
}

// ---------- units ----------

function unitsHtml(d: GameData, units: MechPreset[], squads: SquadView[]): string {
  const sameMech = (a: MechLoadout, b: MechLoadout) => SLOTS.every((k) => (a[k] ?? '') === (b[k] ?? ''));
  const facOf = new Map(units.map((u) => [u.id, loadoutFaction(d, u.mech)]));
  const shown = view.unitFac ? units.filter((u) => facOf.get(u.id) === view.unitFac) : units;
  const tiles = shown
    .slice()
    .sort((a, b) => Number(isBuiltInPreset(a.id)) - Number(isBuiltInPreset(b.id)) || b.saved - a.saved || a.name.localeCompare(b.name))
    .map((u) => {
      const f = loadoutFaction(d, u.mech);
      const pilot = u.mech.pilot ? d.byId.get(u.mech.pilot) : undefined;
      const inSq = squads.filter((v) => v.sq.mechs.some((m) => sameMech(m.loadout, u.mech))).length;
      return `<button type="button" class="cl-unit" data-act="unit-open" data-id="${esc(u.id)}">
        <span class="cl-plate" data-fac="${esc(f ?? '')}">${mechArt(u.mech)}
          <span class="cl-unit-tags">${facTag(f)}${isBuiltInPreset(u.id) ? '<span class="cl-tag">starter</span>' : ''}</span>
          <span class="cl-unit-stats">${diceHtml(loadoutDice(d, u.mech))}<span class="cl-pts">${loadoutPoints(d, u.mech)}<i>p</i></span></span></span>
        <span class="cl-strip">${SLOTS.map((k) => (u.mech[k] ? `<img class="cl-cardimg" src="${esc(cardImageUrl(u.mech[k]!))}" alt="" loading="lazy" data-name="">` : '<i></i>')).join('')}</span>
        <span class="cl-unit-meta"><b>${esc(u.name)}</b><span><span>${pilot ? esc(cardName(pilot)) : 'No pilot'}</span><span>${inSq ? `in ${inSq} squad${inSq === 1 ? '' : 's'}` : 'not in a squad'}</span></span></span>
      </button>`;
    }).join('');
  const hiddenUnits = hiddenBuiltIns().filter((id) => builtInKind(id) === 'unit').length;
  return `<div class="cl-units">${tiles}<button type="button" class="cl-unit new" data-act="unit-new">+ Build a unit</button></div>
    ${hiddenUnits ? `<button type="button" class="cl-link" data-act="restore" data-kind="unit">Show the built-in starter units again (${hiddenUnits})</button>` : ''}`;
}

// The Units tab's faction row. It sits under the tabs and takes their width
// (OTTO, 2026-11-12), so the header draws it.
function unitFacetsHtml(d: GameData, units: MechPreset[]): string {
  const facOf = new Map(units.map((u) => [u.id, loadoutFaction(d, u.mech)]));
  const facs = SQUAD_FACS.filter((f) => units.some((u) => facOf.get(u.id) === f) || view.unitFac === f)
    .map((f) => ({ f, n: units.filter((u) => facOf.get(u.id) === f).length }));
  return facetRow('unit-fac', view.unitFac, units.length, facs);
}

function unitDrawerHtml(d: GameData): string {
  const u = view.unit!;
  const f = loadoutFaction(d, u.mech);
  return `<div class="cl-drawer-back" data-act="unit-close"></div>
  <aside class="cl-drawer" role="dialog" aria-label="Unit builder">
    <button type="button" class="dlg-close" data-act="unit-close" aria-label="Close">✕</button>
    <div class="cl-plate cl-drawer-art" data-fac="${esc(f ?? '')}">${mechArt(u.mech)}</div>
    ${partsFromHtml()}
    ${(() => { const fac = drawerFaction(d, u); return fac ? `<p class="cl-drawer-also cl-facnote">For a ${esc(FAC_SHORT[fac] ?? fac)} squad: only ${esc(factionWords(fac))} parts are offered.</p>` : ''; })()}
    <div class="cl-drawer-body mech-bench">${mechBuilderHtml(d, u.mech, { name: u.name || buildDefaultName(d, u.mech) || (u.target ? 'New mech' : 'New unit') })}</div>
    <div class="cl-drawer-actions">
      ${u.edit ? editActionsHtml(u) : u.target ? `<div class="cl-drawer-for"><span class="cl-lbl">Building for</span><b>${esc(u.target.newName ?? loadSquads().find((s) => s.id === u.target!.squad)?.name ?? 'a squad')}</b></div>
      <button type="button" class="cl-btn pri" data-act="unit-add-target">Add to squad</button>
      <button type="button" class="cl-btn" data-act="unit-add-target" data-keep="1">Add and save as a unit</button>` : `
      ${u.id && !u.builtIn ? (() => { const also = linksSummary(linksOf(loadMechPresets().find((p) => p.id === u.id)?.mech ?? {}, { unit: u.id })); return also ? `<p class="cl-drawer-also">Saving also updates ${esc(also)}.</p>` : ''; })() : ''}
      <button type="button" class="cl-btn pri" data-act="unit-save">${u.builtIn ? 'Save as my unit' : u.id ? 'Save' : 'Save unit'}</button>
      ${u.id ? `<button type="button" class="cl-btn" data-act="unit-to-squad">Add to a squad</button>` : ''}
      ${u.id && !u.builtIn ? `<button type="button" class="cl-btn" data-act="unit-copy">Save as copy</button>` : ''}
      <span class="cl-grow"></span>
      ${u.id ? `<button type="button" class="cl-btn icon" data-act="unit-del" title="${u.builtIn ? 'Put away' : 'Delete'}" aria-label="Delete">${ICON.bin}</button>` : ''}`}
    </div>
  </aside>`;
}

// The drawer's foot while it edits a mech inside a squad: what the save will
// also change, so carrying the edit to the saved unit is never a surprise.
function editActionsHtml(u: NonNullable<typeof view.unit>): string {
  const sq = findSquad(u.edit!.squad);
  const also = linksSummary(linksOf(u.was ?? {}, { squad: u.edit!.squad, index: u.edit!.index }));
  return `<div class="cl-drawer-for"><span class="cl-lbl">Editing in</span><b>${esc(sq?.name ?? 'a squad')}</b></div>
    ${also ? `<p class="cl-drawer-also">Saving also updates ${esc(also)}.</p>` : ''}
    <button type="button" class="cl-btn pri" data-act="mech-save">Save changes</button>
    ${saveAsUnitHtml(u)}
    <button type="button" class="cl-btn" data-act="unit-close">Cancel</button>`;
}

// A mech in a squad kept as a saved unit too (a player, 2026-11-15: "an option
// to save a unit from a squad into your collection"). The build as the drawer
// holds it; once the same build is on the Units tab the button says so.
function saveAsUnitHtml(u: NonNullable<typeof view.unit>): string {
  const held = linksOf(u.mech).units[0];
  return held
    ? `<span class="cl-drawer-also cl-saved-as">On your Units tab as ${esc(held.name)}</span>`
    : `<button type="button" class="cl-btn" data-act="mech-to-unit">Save as a unit</button>`;
}

// ---------- built pieces ----------

// ONE SHELF (OTTO picked design A from the mockups, 2026-11-16: the old tab
// was "a chaotic mess"). Every Part and Drone the player owns appears once,
// grouped by part type, in one of three states: BUILT (a built-pieces count,
// with − and +), IN A BOX (owned through a box, not marked built: dimmed,
// with Mark built) or NOT OWNED (only while searching, to add a single).
// Filtered by faction and part type, as the Reference filters its cards.
// Boxes are never turned into built pieces by themselves: a box carries three
// Backpack cards but its sprue builds one at a time.
const PIECE_TYPES: [string, string][] = [['torso', 'Torso'], ['chasis', 'Chassis'], ['leftHand', 'Left arm'], ['rightHand', 'Right arm'], ['backpack', 'Backpack'], ['drone', 'Drone'], ['other', 'Other']];
const pieceType = (c: Card): string => (c.category === 'drone' ? 'drone' : c.category === 'mech_part' && PIECE_TYPES.some(([t]) => t === c.type) ? c.type! : 'other');
interface Piece { card: Card; key: string; built: number; inBox: number; box: string; fac: string; type: string }

function piecesOf(d: GameData): Piece[] {
  const col = loadCollection();
  const builtCol = { ...col, builtOnly: true };
  const boxCol = { ...col, cards: {}, builtOnly: false };
  const ownedBoxes = new Set(Object.keys(col.boxes).filter((k) => col.boxes[k] > 0));
  const seen = new Set<string>();
  const out: Piece[] = [];
  const take = (c: Card): void => {
    const k = physicalKey(d, c.id);
    if (seen.has(k)) return;
    seen.add(k);
    const built = copiesOf(d, builtCol, c);
    const inBox = copiesOf(d, boxCol, c);
    if (!built && !inBox) return;
    // The entry the steppers change: whichever face holds the count, else this one.
    const other = faceOf(d.cards, c.id);
    const key = (col.cards[c.id] ?? 0) > 0 || !other || !((col.cards[other] ?? 0) > 0) ? c.id : other;
    out.push({ card: c, key, built, inBox, box: (c.containedIn ?? []).find((e) => ownedBoxes.has(e.box))?.box ?? '', fac: d.factionOf(c) ?? '', type: pieceType(c) });
  };
  // Assembled kinds first, then anything else recorded as built (a pilot or a
  // card recorded before this tab narrowed to models).
  d.cards.filter((c) => (c.category === 'mech_part' || c.category === 'drone') && !c.referenceOnly && !isModeFace(c) && !isDiscardCard(c)).forEach(take);
  Object.keys(col.cards).forEach((id) => { const c = d.byId.get(id); if (c && col.cards[id] > 0) take(c); });
  return out;
}

function piecesHtml(d: GameData): string {
  const all = piecesOf(d);
  const q = view.piecesQuery.trim().toLowerCase();
  const byFac = (p: Piece) => !view.piecesFac || p.fac === view.piecesFac;
  const byType = (p: Piece) => !view.piecesType || p.type === view.piecesType;
  const bySearch = (c: Card) => !q || cardName(c).toLowerCase().includes(q) || c.id.toLowerCase().includes(q);
  const byShow = (p: Piece) => view.piecesShow === 'all' || (view.piecesShow === 'built' ? p.built > 0 : p.built === 0);
  const shown = all.filter((p) => byFac(p) && byType(p) && bySearch(p.card) && byShow(p));
  // The filter rows count what the OTHER row leaves, so the numbers add up.
  const facPool = all.filter(byType);
  const facs = ['RDL', 'UN', 'GOF', 'PD', 'COLLABORATION'].filter((f) => facPool.some((p) => p.fac === f) || view.piecesFac === f)
    .map((f) => ({ f, n: facPool.filter((p) => p.fac === f).length }));
  const typePool = all.filter(byFac);
  const types = PIECE_TYPES.filter(([t]) => typePool.some((p) => p.type === t) || view.piecesType === t);
  const typeRow = `<div class="ref-facets cl-facets cl-typefacets" role="group" aria-label="Part type">
    <button type="button" class="ref-facet${view.piecesType ? '' : ' active'}" data-act="pieces-type" data-v="">All parts</button>
    ${types.map(([t, l]) => `<button type="button" class="ref-facet${view.piecesType === t ? ' active' : ''}" data-act="pieces-type" data-v="${t}">${l} <span class="fc-n">${typePool.filter((p) => p.type === t).length}</span></button>`).join('')}</div>`;
  const showSeg = `<div class="cl-seg" role="group">${([['all', 'Everything'], ['built', 'Built'], ['todo', 'Not built yet']] as const).map(([k, l]) => `<button type="button" class="${view.piecesShow === k ? 'on' : ''}" data-act="pieces-show" data-v="${k}" aria-pressed="${view.piecesShow === k}">${l}</button>`).join('')}</div>`;
  // Cards you own none of, while searching: the way to record a single.
  const singles = q
    ? d.cards.filter((c) => (c.category === 'mech_part' || c.category === 'drone') && !c.referenceOnly && !isModeFace(c) && !isDiscardCard(c) && bySearch(c)
      && !all.some((p) => p.key === c.id || physicalKey(d, p.card.id) === physicalKey(d, c.id))
      && (!view.piecesFac || d.factionOf(c) === view.piecesFac) && (!view.piecesType || pieceType(c) === view.piecesType)).slice(0, 12)
    : [];
  // How far along the player is: overall and per owned box.
  const col = loadCollection();
  const filt = all.filter((p) => byFac(p) && byType(p));
  const builtN = filt.filter((p) => p.built > 0).length;
  const pct = filt.length ? Math.round((builtN / filt.length) * 100) : 0;
  const boxes = d.boxes.filter((b) => (col.boxes[b.key] ?? 0) > 0).sort((a, b) => a.id - b.id)
    .map((b) => { const inb = filt.filter((p) => p.box === b.key); return inb.length ? `<span>${esc(b.name.en || b.key)} <b>${inb.filter((p) => p.built > 0).length}/${inb.length}</b></span>` : ''; }).join('');
  const summary = filt.length ? `<div class="cl-pcsum"><span><b>${builtN}</b> of ${filt.length} owned pieces built <i class="cl-pcbar"><i style="width:${pct}%"></i></i></span>${boxes}</div>` : '';
  const tile = (p: Piece): string => {
    const s = p.built > 0 ? 'built' : 'box';
    const badge = s === 'built' ? `<span class="cl-pcbadge built">Built ×${p.built}</span>` : `<span class="cl-pcbadge box">In box ×${p.inBox}</span>`;
    const ft = s === 'built'
      ? `<button type="button" class="cl-step" data-act="piece-step" data-id="${esc(p.key)}" data-d="-1" aria-label="One fewer">−</button><b>×${p.built}</b><button type="button" class="cl-step" data-act="piece-step" data-id="${esc(p.key)}" data-d="1" aria-label="One more">+</button>`
      : `<button type="button" class="cl-btn sm cl-mark" data-act="box-built" data-id="${esc(p.card.id)}">Mark built</button>`;
    return `<div class="cl-piece st-${s}"><div class="cl-pcwrap">${cardTile(d, p.card.id)}${badge}</div><div class="cl-pcname" title="${esc(cardName(p.card))}">${esc(cardName(p.card))}</div><div class="cl-piece-ft">${ft}</div></div>`;
  };
  const single = (c: Card): string => `<div class="cl-piece st-none"><div class="cl-pcwrap">${cardTile(d, c.id)}<span class="cl-pcbadge none">Not owned</span></div><div class="cl-pcname" title="${esc(cardName(c))}">${esc(cardName(c))}</div>
    <div class="cl-piece-ft"><button type="button" class="cl-btn sm cl-mark" data-act="piece-step" data-id="${esc(c.id)}" data-d="1">+ Add single</button></div></div>`;
  const order = (p: Piece) => PIECE_TYPES.findIndex(([t]) => t === p.type);
  const sorted = shown.slice().sort((a, b) => order(a) - order(b) || a.fac.localeCompare(b.fac) || cardName(a.card).localeCompare(cardName(b.card)));
  const groups = PIECE_TYPES.map(([t, l]) => ({ l, ps: sorted.filter((p) => p.type === t) })).filter((g) => g.ps.length);
  const empty = !all.length
    ? '<p class="cl-note">Nothing here yet. Tick the boxes you own on the Boxes tab and their pieces show up here to mark built, or search a card to record a single.</p>'
    : !groups.length && !singles.length ? '<p class="cl-note">Nothing matches these filters.</p>' : '';
  return `<div class="cl-pieces">
    <div class="cl-pcfilters">
      ${facetRow('pieces-fac', view.piecesFac, facPool.length, facs)}
      ${typeRow}
      <div class="cl-pcfind"><input type="search" class="cl-search" data-act="pieces-q" placeholder="Find a card…" value="${esc(view.piecesQuery)}">${showSeg}</div>
    </div>
    ${summary}
    ${groups.map((g) => `<div class="cl-sec"><span class="cl-lbl">${g.l}</span><small class="cl-seccount">${g.ps.filter((p) => p.built > 0).length} built · ${g.ps.length} shown</small></div>
      <div class="cl-piecegrid">${g.ps.map(tile).join('')}</div>`).join('')}
    ${singles.length ? `<div class="cl-sec"><span class="cl-lbl">Not owned · add a single</span></div><div class="cl-piecegrid">${singles.map(single).join('')}</div>` : ''}
    ${empty}
    ${q ? '' : '<p class="cl-note cl-pchint">Bought a piece outside a box? Search for it to add it as a single.</p>'}
  </div>`;
}

// ---------- boxes ----------

// The Reference's own box tiles (reference.ts boxRow, reference.css .box-card;
// OTTO, 2026-11-11: "the boxes tab has the matching boxes styles that we use
// in the reference"): the cover bled behind a dark text plate, the name, the
// card count and the faction tags, with the owned count added to the plate.
// The faction row is the Reference's filter row too.
function boxesHtml(d: GameData): string {
  const col = loadCollection();
  const all = d.boxes.filter(isListedBox).sort((a, b) => a.id - b.id);
  const facs = ['RDL', 'UN', 'GOF', 'PD', 'COLLABORATION'].filter((f) => all.some((b) => (b.faction ?? []).includes(f)));
  const shown = view.boxFaction ? all.filter((b) => (b.faction ?? []).includes(view.boxFaction)) : all;
  const owned = all.reduce((n, b) => n + (col.boxes[b.key] ?? 0), 0);
  const facets = `<button type="button" class="ref-facet${view.boxFaction ? '' : ' active'}" data-act="box-fac" data-fac-pick="">All <span class="fc-n">${all.length}</span></button>`
    + facs.map((f) => {
      const n = all.filter((b) => (b.faction ?? []).includes(f)).length;
      return `<button type="button" class="ref-facet${view.boxFaction === f ? ' active' : ''}" data-fac="${esc(f)}" data-act="box-fac" data-fac-pick="${esc(f)}">${esc(FACTION_LABEL[f] ?? f)} <span class="fc-n">${n}</span></button>`;
    }).join('');
  const tile = (b: (typeof all)[number]): string => {
    const n = col.boxes[b.key] ?? 0;
    const f = (b.faction ?? [])[0];
    const inBox = d.cards.map((c) => (c.containedIn ?? []).find((e) => e.box === b.key)?.quantityPerBox ?? -1).filter((q) => q >= 0);
    const copies = inBox.reduce((a, q) => a + q, 0);
    const tags = (b.faction ?? []).map((x) => `<span class="tag">${esc(FACTION_LABEL[x] ?? x)}</span>`).join('');
    // The box picture opens the box's sheet, the Reference's own (boxsheet.ts
    // via cardsheet.ts; OTTO, 2026-12-02: "so people can also view the contents
    // of the box like they do in the reference app", and no Contents button:
    // the image alone opens it). It is one button laid over the whole tile,
    // under the text plate, which lets taps through to it; only the − and +
    // take their own taps, so they still only count.
    const name = b.name.en || b.key;
    return `<article class="card-framed box-card cl-boxcard${b.hasImage ? ' has-cover' : ''}${n ? ' owned' : ''}"${f ? ` data-fac="${esc(f)}"` : ''}>
      <button type="button" class="cl-box-hit" data-act="box-open" data-key="${esc(b.key)}" aria-label="Show what's in ${esc(name)}"></button>
      ${b.hasImage ? `<div class="box-bleed" aria-hidden="true"><img class="cl-boxcover" src="${esc(boxCoverUrl(b.id))}" alt="" loading="lazy"></div><span class="box-scrim" aria-hidden="true"></span>` : ''}
      <div class="box-body">
        <div class="card-title">${esc(b.name.en || b.key)}</div>
        <div class="box-meta">${inBox.length} card${inBox.length === 1 ? '' : 's'} · ${copies} copies</div>
        <div class="card-badges">${n ? `<span class="tag cl-owned">Owned</span>` : ''}${tags}${b.released === false ? '<span class="tag tag-unsold">not released yet</span>' : ''}
        <span class="cl-box-own">
          <button type="button" class="cl-step" data-act="box-step" data-key="${esc(b.key)}" data-d="-1" aria-label="One fewer"${n ? '' : ' disabled'}>−</button>
          <b>${n}</b>
          <button type="button" class="cl-step" data-act="box-step" data-key="${esc(b.key)}" data-d="1" aria-label="One more">+</button>
        </span></div>
      </div>
    </article>`;
  };
  return `<div class="cl-boxwrap">
    <div class="ref-facets ref-facets-faction">${facets}</div>
    <p class="ref-count">${shown.length} box${shown.length === 1 ? '' : 'es'}${owned ? ` <small>${owned} owned</small>` : ''}</p>
    <div class="cl-boxes">${shown.map(tile).join('')}</div>
  </div>`;
}

// ---------- card reader ----------

function readCard(d: GameData, id: string): void {
  const c = d.byId.get(id);
  if (!c) return;
  const box = document.createElement('div');
  box.className = 'cl-lightbox';
  box.innerHTML = `<div class="cl-lightbox-in${printsWide(c) ? ' wide' : ''}">
      <img class="cl-cardimg" src="${esc(cardImageUrl(id))}" alt="${esc(cardName(c))}" data-name="${esc(cardName(c))}">
      <div class="cl-lightbox-ft"><b>${esc(cardName(c))}</b><span class="cl-pts">${c.score ?? 0}<i>p</i></span></div>
      <button type="button" class="dlg-close" aria-label="Close">✕</button>
    </div>`;
  const close = () => { box.remove(); document.removeEventListener('keydown', key); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
  box.addEventListener('click', (e) => {
    if (e.target === box || (e.target as HTMLElement).closest('.dlg-close')) close();
  });
  document.addEventListener('keydown', key);
  wireImageFallbacks(box);
  document.body.appendChild(box);
}

// ---------- acting ----------

const now = (): number => Date.now();

function findSquad(id: string): SavedSquad | undefined {
  return loadSquads().find((s) => s.id === id);
}

// How many of a card the builder may still use under the "parts to pick from"
// switch, or undefined when every card is offered. The part picker hides a
// card at 0 and keeps a "show the cards you have none of" link under the list.
// "Parts I own" counts boxes and built pieces as the Pad and Tabletop do;
// "Built only" counts the built pieces alone. A Pilot is a card, not a model,
// so it always counts by the boxes. Copies already on this mech's other slots
// are taken off, so two hands cannot both use one built arm.
function partsLimit(d: GameData, mech: MechLoadout = {}, slot?: keyof MechLoadout): ((c: Card) => number | null) | undefined {
  if (view.partsFrom === 'all') return undefined;
  const col = loadCollection();
  if (!hasAny(col)) return undefined;
  const builtCol = { ...col, builtOnly: true };
  return (c) => {
    const builtOnly = view.partsFrom === 'built' && c.category !== 'pilot';
    if (!builtOnly && !tracked(d, col, c)) return null;
    const key = physicalKey(d, c.id);
    const taken = SLOTS.filter((k) => k !== slot && mech[k] && physicalKey(d, mech[k]!) === key).length;
    return Math.max(0, copiesOf(d, builtOnly ? builtCol : col, c) - taken);
  };
}

const withLimit = (f: ((c: Card) => number | null) | undefined): { remaining?: (c: Card) => number | null } => (f ? { remaining: f } : {});

const PARTS_FROM: [PartsFrom, string][] = [['all', 'All parts'], ['own', 'Parts I own'], ['built', 'Built only']];
function partsFromHtml(): string {
  const empty = view.partsFrom !== 'all' && !hasAny(loadCollection());
  return `<div class="cl-partsfrom"><span class="cl-lbl">Pick parts from</span>
    <div class="cl-seg" role="group">${PARTS_FROM.map(([v, l]) => `<button type="button" class="${v === view.partsFrom ? 'on' : ''}" data-act="parts-from" data-v="${v}" aria-pressed="${v === view.partsFrom}">${l}</button>`).join('')}</div>
    ${empty ? '<p class="cl-drawer-also">No boxes or built pieces recorded yet, so every part is listed. Add them on the Boxes and Built pieces tabs.</p>' : ''}</div>`;
}

// Where a squad's next mech comes from (OTTO, 2026-11-11: "add a brand new
// mech or a saved unit to a squad"): built from scratch in the drawer, or one
// of the saved units. "new" opens the builder; a preset goes straight in.
async function pickMech(d: GameData, title: string, sqId?: string): Promise<'new' | MechPreset | null> {
  const fac = squadOwnFaction(d, sqId);
  const all = loadMechPresets();
  const su = squadUnits(sqId);
  const units = su ? all.filter((u) => unitFitsSquad(d, su, u.mech)) : all;
  const left = all.length - units.length;
  const picked = await choiceDialog({
    title,
    body: (units.length ? 'Build a new mech from its parts, or take one of your saved units.' : 'Build a new mech from its parts. Units you save show up here too.')
      + (fac ? ` This is a ${FAC_SHORT[fac] ?? fac} squad, so only ${factionWords(fac)} units are listed.` : '') + (left ? ` ${left} unit${left === 1 ? ' is' : 's are'} hidden: another faction, or a pilot already in this squad.` : ''),
    stacked: true,
    choices: [
      { id: '__new', label: '+ Build a new mech', primary: true },
      ...units.map((u) => ({ id: u.id, label: `${u.name} · ${loadoutPoints(d, u.mech)}p` })),
      { id: 'cancel', label: 'Cancel', cancel: true },
    ],
  });
  if (picked === '__new') return 'new';
  return units.find((u) => u.id === picked) ?? null;
}

function openBuilderFor(target: { squad?: string; newName?: string }): void {
  view.unit = { id: '', name: '', mech: {}, builtIn: false, target };
  render();
}

// A change to one mech inside a squad: the squad saved, and the same build in
// saved units and other squads carried along (mechlinks.ts). A shipped squad
// becomes the player's own copy, so the page follows its new id.
function editSquadMech(sqId: string, index: number, next: MechLoadout, name?: string): void {
  const sq = findSquad(sqId);
  const m = sq?.mechs[index];
  if (!sq || !m) return;
  const t = now();
  const was = { ...m.loadout };
  const saved = updateSquad({ ...sq, mechs: sq.mechs.map((x, k) => (k === index ? { ...x, ...(name ? { name } : {}), loadout: { ...next } } : x)) }, t);
  carryMechEdit(was, next, t, { squad: saved.id, index });
  view.squad = saved.id;
  remember();
  render();
}

async function newSquad(d: GameData): Promise<void> {
  const name = await promptDialog({ title: 'Name the squad', value: '', placeholder: 'Squad name', confirmLabel: 'Next' });
  if (!name?.trim()) return;
  const first = await pickMech(d, `First mech for ${name.trim()}`);
  if (!first) return;
  if (first === 'new') { openBuilderFor({ newName: name.trim() }); return; }
  addToSquad(d, { newName: name.trim() }, first.name, first.mech);
}

// Puts a mech into the squad it was built for, or starts that squad. A new
// squad takes the smallest cap its first mech fits.
function addToSquad(d: GameData, target: { squad?: string; newName?: string }, name: string, mech: MechLoadout): void {
  let saved: SavedSquad | null = null;
  const sq = target.squad ? findSquad(target.squad) : undefined;
  if (sq) {
    saved = updateSquad({ ...sq, mechs: [...sq.mechs, { name, loadout: { ...mech } }] }, now());
  } else {
    const pts = loadoutPoints(d, mech);
    saved = updateSquad({
      id: `sq${now()}`, name: target.newName?.trim() || 'New squad', mechs: [{ name, loadout: { ...mech } }], drones: [],
      cap: SQUAD_CAPS.find((c) => pts <= c) ?? 600, saved: now(),
    }, now());
  }
  view.unit = null;
  view.tab = 'squads';
  view.squad = saved.id;
  view.phoneOpen = true;
  remember();
  render();
}

// Drones and Tactics Cards into a squad (a player, 2026-11-15: "you can't add
// drones to a squad, or tactics cards"). The shared card browser, as the
// Tabletop's roster uses for drones. A Tactics Card goes in once at most (FAQ
// P2), so the ones already held are left off the list. The "parts to pick
// from" switch narrows the drones the way it narrows a mech's parts.
function addDroneOrTactic(d: GameData, sq: SavedSquad, kind: 'drone' | 'tactic'): void {
  const held = new Set(sq.tactics ?? []);
  const cards = d.cards
    .filter((c) => (kind === 'drone' ? c.category === 'drone' : c.category === 'tactics_or_upgrade'))
    .filter((c) => !c.referenceOnly && !isModeFace(c) && !isDiscardCard(c))
    .filter((c) => kind === 'drone' || !held.has(c.id))
    // Launched by a Part, never bought (buildrules.ts rule 5).
    .filter((c) => kind !== 'drone' || !isLaunchedUnit(d, c))
    // Drones are units, so they follow the squad's faction; Tactics Cards are
    // not held to it (the Tabletop's hand takes any).
    .filter((c) => kind !== 'drone' || cardFitsSquadFaction(d, squadOwnFaction(d, sq.id), c))
    .sort((a, b) => cardName(a).localeCompare(cardName(b)));
  const base = kind === 'drone' ? partsLimit(d) : undefined;
  const limit = base
    ? (c: Card): number | null => {
      const n = base(c);
      if (n === null) return null;
      const key = physicalKey(d, c.id);
      return Math.max(0, n - sq.drones.filter((x) => physicalKey(d, x.cardId) === key).length);
    }
    : undefined;
  let id = sq.id;
  openPartPicker({
    data: d,
    slotLabel: kind === 'drone' ? 'Drones' : 'Tactics cards',
    groups: groupByFaction(d, cards),
    // No faction lock: it would hide the PD drones, which any squad may take.
    lockedFaction: null,
    ...withLimit(limit),
    actions: [{
      label: `Add to ${sq.name}`,
      run: (card) => {
        const now_ = findSquad(id);
        if (!now_) return;
        const saved = kind === 'drone'
          ? updateSquad({ ...now_, drones: [...now_.drones, { cardId: card.id }] }, now())
          : updateSquad({ ...now_, tactics: [...new Set([...(now_.tactics ?? []), card.id])] }, now());
        id = saved.id;
        view.squad = saved.id;
        remember();
        render();
      },
    }],
  });
}

// A Carrier's Load: the shared Load list (buildrules.ts legalLoadCards, the
// same one the Pad and the Tabletop use), held to the squad's faction. Under
// the "parts to pick from" switch a Backpack already on a mech or another
// Carrier in this squad uses up a copy.
function pickLoad(d: GameData, sq: SavedSquad, i: number): void {
  const carrier = d.byId.get(sq.drones[i]?.cardId ?? '');
  if (!carrier) return;
  const cards = legalLoadCards(d, squadUnits(sq.id)).sort((a, b) => cardName(a).localeCompare(cardName(b)));
  const base = partsLimit(d);
  const limit = base
    ? (c: Card): number | null => {
      const n = base(c);
      if (n === null) return null;
      const key = physicalKey(d, c.id);
      const onMechs = sq.mechs.filter((m) => m.loadout.backpack && physicalKey(d, m.loadout.backpack) === key).length;
      const onCarriers = sq.drones.filter((x, k) => k !== i && x.backpack && physicalKey(d, x.backpack) === key).length;
      return Math.max(0, n - onMechs - onCarriers);
    }
    : undefined;
  const id = sq.id;
  openPartPicker({
    data: d,
    slotLabel: `Load for ${cardName(carrier)}`,
    groups: groupByFaction(d, cards),
    chosen: sq.drones[i]?.backpack,
    lockedFaction: d.factionOf(carrier) ?? squadOwnFaction(d, sq.id),
    ...withLimit(limit),
    actions: [{
      label: 'Carry this',
      run: (card) => {
        const now_ = findSquad(id);
        if (!now_?.drones[i]) return;
        const drones = now_.drones.map((x, k) => (k === i ? { cardId: x.cardId, backpack: card.id } : x));
        const saved = updateSquad({ ...now_, drones }, now());
        view.squad = saved.id;
        remember();
        render();
      },
    }],
  });
}

// Reads a squad file: a squad picture saved from this page or the squad
// builder site (the squad rides inside it), or its .json (a player,
// 2026-11-15: "an import function for units and squads"). On the Squads tab
// it becomes a new squad; on the Units tab each of its mechs becomes a saved
// unit, skipping any build already there.
function pickFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.png,.json,image/png,application/json';
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

async function importFile(d: GameData, kind: 'squad' | 'unit'): Promise<void> {
  const file = await pickFile();
  if (!file) return;
  let imp: Awaited<ReturnType<typeof importSquadFile>>;
  try {
    imp = await importSquadFile(file, d.byId);
  } catch (e) {
    const why = e instanceof SyntaxError ? 'The file is not a squad file.' : e instanceof Error ? e.message : String(e);
    await alertDialog({ title: 'That file could not be read', body: `${why} Use a squad picture saved from this page or the squad builder site, or its .json file.`, closeLabel: 'OK' });
    return;
  }
  const n = imp.unknownIds.length;
  const leftOut = n ? `${n} card${n === 1 ? '' : 's'} this app does not know ${n === 1 ? 'was' : 'were'} left out.` : '';
  if (kind === 'squad') {
    if (!imp.mechs.length && !imp.drones.length) {
      await alertDialog({ title: 'No units in that file', body: leftOut || 'The file holds no mechs or drones.', closeLabel: 'OK' });
      return;
    }
    const draft: SavedSquad = {
      id: `sq${now()}`,
      name: imp.name?.trim() || 'Imported squad',
      mechs: imp.mechs.map((m) => ({ ...(m.name ? { name: m.name } : {}), loadout: { ...m.loadout } })),
      drones: imp.drones.map((x) => ({ cardId: x.cardId, ...(x.backpack ? { backpack: x.backpack } : {}) })),
      ...(imp.tactics.length ? { tactics: [...imp.tactics] } : {}),
      saved: now(),
    };
    const pts = savedSquadPoints(d, draft);
    const saved = updateSquad({ ...draft, cap: SQUAD_CAPS.find((c) => pts <= c) ?? 1200 }, now());
    view.tab = 'squads';
    view.squad = saved.id;
    view.phoneOpen = true;
    remember();
    render();
    if (leftOut) await alertDialog({ title: 'Squad imported', body: leftOut, closeLabel: 'OK' });
    return;
  }
  if (!imp.mechs.length) {
    await alertDialog({ title: 'No mechs in that file', body: leftOut || 'The file holds no mechs to save as units.', closeLabel: 'OK' });
    return;
  }
  const fresh = imp.mechs.filter((m) => !linksOf(m.loadout).units.length);
  if (!fresh.length) {
    await alertDialog({ title: 'Already saved', body: `Every mech in ${imp.name || 'that file'} is already on your Units tab.`, closeLabel: 'OK' });
    return;
  }
  const skipped = imp.mechs.length - fresh.length;
  const ok = await confirmDialog({
    title: fresh.length === 1 ? 'Save 1 mech as a unit?' : `Save ${fresh.length} mechs as units?`,
    body: [`From ${imp.name || 'the file'}.`, skipped ? `${skipped} already on your Units tab ${skipped === 1 ? 'is' : 'are'} skipped.` : '', leftOut].filter(Boolean).join(' '),
    confirmLabel: 'Save',
  });
  if (!ok) return;
  // A new unit's id is its save time, so each gets its own millisecond.
  const t = now();
  fresh.forEach((m, k) => {
    updateMechPreset({ id: '', name: m.name || buildDefaultName(d, m.loadout) || 'Imported unit', mech: { ...m.loadout }, saved: t + k }, t + k);
  });
  view.tab = 'units';
  remember();
  render();
}

async function squadMore(d: GameData, sq: SavedSquad): Promise<void> {
  const picked = await choiceDialog({
    title: sq.name,
    sheet: true,
    choices: [
      { id: 'image', label: 'Save as image' },
      { id: 'rename', label: 'Rename' },
      { id: 'dup', label: 'Duplicate' },
      { id: 'del', label: isBuiltInSquad(sq.id) ? 'Put away' : 'Delete', danger: true },
    ],
  });
  if (picked === 'image') await saveSquadImage(d, sq);
  else if (picked === 'rename') await renameSquad(sq);
  else if (picked === 'dup') dupSquad(sq);
  else if (picked === 'del') await delSquad(sq);
}

// The squad as one PNG, drawn clean (squadimage.ts), with the squad inside it.
let savingImage = false;
async function saveSquadImage(d: GameData, sq: SavedSquad): Promise<void> {
  if (savingImage) return;
  const v = squadViews(d).find((x) => x.sq.id === sq.id);
  if (!v) return;
  const img: SquadImage = {
    id: sq.id,
    name: sq.name,
    faction: v.faction,
    factionLabel: v.faction ? FAC_SHORT[v.faction] ?? v.faction : '',
    points: v.points,
    cap: v.cap,
    issues: squadIssues(d, v),
    mechs: sq.mechs.map((m) => {
      const pilot = m.loadout.pilot ? d.byId.get(m.loadout.pilot) : undefined;
      return { name: mechName(d, m), pilot: pilot ? cardName(pilot) : '', points: loadoutPoints(d, m.loadout), loadout: m.loadout, layers: mechArtLayers(m.loadout) };
    }),
    drones: sq.drones.map((x) => ({ cardId: x.cardId, ...(x.backpack ? { backpack: x.backpack } : {}) })),
    tactics: sq.tactics ?? [],
    dataVersion: d.changelog.versions[d.changelog.versions.length - 1]?.id ?? '',
  };
  // OUTDATED BORDERS, OR NOT (OTTO, 2026-12-02: "some people might not like to
  // see them"). Asked only when the squad has a card whose picture carries the
  // red OUTDATED frame; the image then draws the published pictures instead.
  if (squadHasOutdatedCard(d, img)) {
    const pick = await choiceDialog({
      title: 'Outdated card images',
      body: 'Some cards in this squad have changed since they were printed, so their pictures are marked OUTDATED. Keep the red OUTDATED border in the image?',
      stacked: true,
      choices: [
        { id: 'keep', label: 'Keep OUTDATED borders', primary: true },
        { id: 'plain', label: 'Original card pictures' },
        { id: 'cancel', label: 'Cancel', cancel: true },
      ],
    });
    if (pick !== 'keep' && pick !== 'plain') return;
    img.outdatedBorders = pick === 'keep';
  }
  savingImage = true;
  document.body.classList.add('cl-busy');
  try {
    const blob = await squadImagePng(d, img);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = squadImageName(sq.name);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  } catch (e) {
    await confirmDialog({ title: 'The image could not be saved', body: e instanceof Error ? e.message : String(e), confirmLabel: 'OK' });
  } finally {
    savingImage = false;
    document.body.classList.remove('cl-busy');
  }
}

async function renameSquad(sq: SavedSquad): Promise<void> {
  const name = await promptDialog({ title: 'Rename squad', value: sq.name, placeholder: 'Squad name', confirmLabel: 'Rename' });
  if (!name?.trim() || name.trim() === sq.name) return;
  const saved = updateSquad({ ...sq, name: name.trim() }, now());
  view.squad = saved.id;
  remember();
  render();
}

function dupSquad(sq: SavedSquad): void {
  const copy = updateSquad({ ...sq, id: `sq${now()}`, name: `${sq.name} (copy)`, mechs: sq.mechs.map((m) => ({ ...m, loadout: { ...m.loadout } })), drones: sq.drones.map((x) => ({ ...x })) }, now());
  view.squad = copy.id;
  remember();
  render();
}

async function delSquad(sq: SavedSquad): Promise<void> {
  const builtIn = isBuiltInSquad(sq.id);
  const ok = await confirmDialog({
    title: builtIn ? `Put away ${sq.name}?` : `Delete ${sq.name}?`,
    body: builtIn ? 'The starter squad is hidden. It can be brought back from the bottom of the list.' : 'The squad is removed from this device and your account. Its units stay on the Units tab.',
    confirmLabel: builtIn ? 'Put away' : 'Delete',
    danger: true,
  });
  if (!ok) return;
  deleteSquad(sq.id);
  view.squad = '';
  view.phoneOpen = false;
  remember();
  render();
}

async function onClick(ev: MouseEvent): Promise<void> {
  const el = (ev.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!el || !data) return;
  const d = data;
  const act = el.dataset.act!;
  const id = el.dataset.id ?? '';
  switch (act) {
    case 'tab':
      view.tab = el.dataset.tab as Tab;
      view.phoneOpen = false;
      remember();
      render();
      window.scrollTo(0, 0);
      return;
    case 'cap-filter':
      view.capFilter = Number(el.dataset.cap);
      remember();
      render();
      return;
    case 'unit-fac':
      view.unitFac = el.dataset.facPick ?? '';
      remember();
      render();
      return;
    case 'fac-filter':
      view.facFilter = el.dataset.facPick ?? '';
      remember();
      render();
      return;
    case 'squad-open':
      view.squad = id;
      if (isPhone()) { view.phoneOpen = true; window.scrollTo(0, 0); }
      remember();
      render();
      return;
    case 'phone-back':
      view.phoneOpen = false;
      render();
      return;
    case 'squad-cap': {
      const sq = findSquad(view.squad);
      if (!sq) return;
      const saved = updateSquad({ ...sq, cap: Number(el.dataset.cap) }, now());
      view.squad = saved.id;
      remember();
      render();
      return;
    }
    case 'squad-new': await newSquad(d); return;
    case 'squad-rename': { const sq = findSquad(id); if (sq) await renameSquad(sq); return; }
    case 'squad-dup': { const sq = findSquad(id); if (sq) dupSquad(sq); return; }
    case 'squad-del': { const sq = findSquad(id); if (sq) await delSquad(sq); return; }
    case 'squad-image': { const sq = findSquad(id); if (sq) await saveSquadImage(d, sq); return; }
    case 'squad-more': { const sq = findSquad(id); if (sq) await squadMore(d, sq); return; }
    case 'restore': restoreBuiltIns(el.dataset.kind === 'unit' ? 'unit' : 'squad'); render(); return;
    case 'mech-add': {
      const sq = findSquad(id);
      if (!sq) return;
      const u = await pickMech(d, `Add a mech to ${sq.name}`, sq.id);
      if (!u) return;
      if (u === 'new') { openBuilderFor({ squad: sq.id }); return; }
      addToSquad(d, { squad: sq.id }, u.name, u.mech);
      return;
    }
    case 'mech-save': {
      const u = view.unit;
      if (!u?.edit) return;
      if (!(await confirmLegalBuild(d, u.mech, 'Save anyway'))) return;
      const { squad, index } = u.edit;
      view.unit = null;
      editSquadMech(squad, index, u.mech, u.name.trim() || undefined);
      return;
    }
    case 'unit-add-target': {
      const u = view.unit;
      if (!u?.target) return;
      if (!(await confirmLegalBuild(d, u.mech, 'Add anyway'))) return;
      const name = u.name.trim() || buildDefaultName(d, u.mech) || 'New mech';
      if (el.dataset.keep) updateMechPreset({ id: '', name, mech: u.mech, saved: now() }, now());
      addToSquad(d, u.target, name, u.mech);
      return;
    }
    case 'mech-remove': {
      const sq = findSquad(id);
      const i = Number(el.dataset.i);
      const m = sq?.mechs[i];
      if (!sq || !m) return;
      if (sq.mechs.length + sq.drones.length <= 1) {
        await choiceDialog({ title: 'That is the last unit', body: 'A squad needs at least one unit. Delete the squad instead if you no longer want it.', choices: [{ id: 'ok', label: 'Got it' }] });
        return;
      }
      const ok = await confirmDialog({ title: `Take ${mechName(d, m)} out of ${sq.name}?`, body: 'The unit stays on the Units tab if it is saved there.', confirmLabel: 'Take out', danger: true });
      if (!ok) return;
      const saved = updateSquad({ ...sq, mechs: sq.mechs.filter((_, k) => k !== i) }, now());
      view.squad = saved.id;
      remember();
      render();
      return;
    }
    // The card itself enlarges its picture; the Details button (and the
    // builder's i) opens the Reference's sheet (OTTO, 2026-11-12).
    case 'zoom': readCard(d, id); return;
    case 'read': if (!openCardSheet(id)) readCard(d, id); return;
    case 'mech-edit': {
      const sq = findSquad(id);
      const i = Number(el.dataset.i);
      const m = sq?.mechs[i];
      if (!sq || !m) return;
      view.unit = { id: '', name: mechName(d, m), mech: { ...m.loadout }, builtIn: false, was: { ...m.loadout }, edit: { squad: sq.id, index: i } };
      render();
      return;
    }
    case 'slot-swap': {
      const sq = findSquad(id);
      const i = Number(el.dataset.i);
      const m = sq?.mechs[i];
      const slot = BUILD_SLOTS.find((s) => s.key === el.dataset.slot);
      if (!sq || !m || !slot) return;
      openMechSlot({
        data: d, loadout: m.loadout, slot, unitName: mechName(d, m),
        cards: legalSlotCards(d, m.loadout, slot, squadUnits(sq.id, i)),
        ...withLimit(partsLimit(d, m.loadout, slot.key)),
        actionLabel: m.loadout[slot.key] ? `Swap in` : `Add ${slot.label}`,
        onPick: (card) => { editSquadMech(sq.id, i, { ...m.loadout, [slot.key]: card.id }); },
      });
      return;
    }
    case 'slot-remove': {
      const sq = findSquad(id);
      const i = Number(el.dataset.i);
      const m = sq?.mechs[i];
      const key = el.dataset.slot as keyof MechLoadout;
      if (!sq || !m || !m.loadout[key]) return;
      const next = { ...m.loadout };
      delete next[key];
      editSquadMech(sq.id, i, next);
      return;
    }
    case 'unit-new':
      view.unit = { id: '', name: '', mech: {}, builtIn: false };
      render();
      return;
    case 'unit-open': {
      const u = loadMechPresets().find((p) => p.id === id);
      if (!u) return;
      view.unit = { id: u.id, name: u.name, mech: { ...u.mech }, builtIn: isBuiltInPreset(u.id) };
      render();
      return;
    }
    case 'unit-close': view.unit = null; render(); return;
    case 'build-slot': {
      const u = view.unit;
      const slot = BUILD_SLOTS.find((s) => s.key === el.dataset.slot);
      if (!u || !slot) return;
      openMechSlot({
        data: d, loadout: u.mech, slot, unitName: u.name,
        cards: legalSlotCards(d, u.mech, slot, u.edit ? squadUnits(u.edit.squad, u.edit.index) : squadUnits(u.target?.squad)),
        ...withLimit(partsLimit(d, u.mech, slot.key)),
        onPick: (card) => { u.mech = { ...u.mech, [slot.key]: card.id }; render(); },
      });
      return;
    }
    case 'build-clear': {
      const u = view.unit;
      const key = el.dataset.slot as keyof MechLoadout;
      if (!u) return;
      const next = { ...u.mech };
      delete next[key];
      u.mech = next;
      render();
      return;
    }
    case 'build-rename': {
      const u = view.unit;
      if (!u) return;
      const name = await promptDialog({ title: 'Name this unit', value: u.name || buildDefaultName(d, u.mech), placeholder: 'Unit name', confirmLabel: 'Rename' });
      if (name?.trim()) { u.name = name.trim(); render(); }
      return;
    }
    case 'card': if (!openCardSheet(id)) readCard(d, id); return;
    case 'unit-save':
    case 'unit-copy': {
      const u = view.unit;
      if (!u) return;
      if (!(await confirmLegalBuild(d, u.mech, 'Save anyway'))) return;
      const name = u.name.trim() || buildDefaultName(d, u.mech) || 'My unit';
      const editing = act === 'unit-save' && !u.builtIn && u.id ? loadMechPresets().find((p) => p.id === u.id) : undefined;
      const t = now();
      const saved = updateMechPreset({ id: act === 'unit-copy' || u.builtIn ? '' : u.id, name: act === 'unit-copy' ? `${name} (copy)` : name, mech: u.mech, saved: t }, t);
      // Editing a saved unit carries the change to every squad holding it.
      if (editing) carryMechEdit(editing.mech, saved.mech, t, { unit: saved.id });
      view.unit = { id: saved.id, name: saved.name, mech: { ...saved.mech }, builtIn: false };
      render();
      return;
    }
    case 'unit-del': {
      const u = view.unit;
      if (!u?.id) return;
      const ok = await confirmDialog({
        title: u.builtIn ? `Put away ${u.name}?` : `Delete ${u.name}?`,
        body: u.builtIn ? 'The starter unit is hidden. It can be brought back from the bottom of the Units tab.' : 'Squads that use this mech keep their own copy of it.',
        confirmLabel: u.builtIn ? 'Put away' : 'Delete',
        danger: true,
      });
      if (!ok) return;
      deleteMechPreset(u.id);
      view.unit = null;
      render();
      return;
    }
    case 'unit-to-squad': {
      const u = view.unit;
      if (!u?.id) return;
      // Only the squads this unit may join: its faction's, or any squad if the
      // unit is a mercenary.
      const all = loadSquads();
      const squads = all.filter((s) => unitFitsSquad(d, squadUnits(s.id)!, u.mech));
      const off = all.length - squads.length;
      const picked = await choiceDialog({
        title: `Add ${u.name} to which squad?`,
        ...(off ? { body: `${off} squad${off === 1 ? ' is' : 's are'} left off: a squad holds one faction plus mercenaries (PD, Collaboration), and a pilot can fly only one mech in it.` } : {}),
        stacked: true,
        choices: [...squads.map((s) => ({ id: s.id, label: s.name })), { id: 'new', label: 'A new squad…' }, { id: 'cancel', label: 'Cancel', cancel: true }],
      });
      if (!picked || picked === 'cancel') return;
      let target: SavedSquad;
      if (picked === 'new') {
        const name = await promptDialog({ title: 'Name the squad', value: '', placeholder: 'Squad name', confirmLabel: 'Create' });
        if (!name?.trim()) return;
        target = updateSquad({ id: `sq${now()}`, name: name.trim(), mechs: [{ name: u.name, loadout: { ...u.mech } }], drones: [], saved: now() }, now());
      } else {
        const sq = squads.find((s) => s.id === picked);
        if (!sq) return;
        target = updateSquad({ ...sq, mechs: [...sq.mechs, { name: u.name, loadout: { ...u.mech } }] }, now());
      }
      view.unit = null;
      view.tab = 'squads';
      view.squad = target.id;
      view.phoneOpen = true;
      remember();
      render();
      return;
    }
    case 'piece-step': {
      const col = loadCollection();
      const n = Math.max(0, Math.min(99, (col.cards[id] ?? 0) + Number(el.dataset.d)));
      if (n) col.cards[id] = n; else delete col.cards[id];
      saveCollection(col);
      render();
      return;
    }
    case 'box-step': {
      const col = loadCollection();
      const key = el.dataset.key!;
      const n = Math.max(0, Math.min(99, (col.boxes[key] ?? 0) + Number(el.dataset.d)));
      if (n) col.boxes[key] = n; else delete col.boxes[key];
      saveCollection(col);
      render();
      return;
    }
    case 'box-open': openBoxSheet(el.dataset.key!); return;
    case 'box-fac': view.boxFaction = el.dataset.facPick ?? ''; render(); return;
    case 'pieces-fac': view.piecesFac = el.dataset.facPick ?? ''; render(); return;
    case 'pieces-type': view.piecesType = el.dataset.v ?? ''; render(); return;
    case 'pieces-show': { const v = el.dataset.v; view.piecesShow = v === 'built' || v === 'todo' ? v : 'all'; render(); return; }
    case 'parts-from': {
      const v = el.dataset.v;
      if (v === 'all' || v === 'own' || v === 'built') view.partsFrom = v;
      remember();
      render();
      return;
    }
    case 'mech-to-unit': {
      const u = view.unit;
      if (!u?.edit) return;
      if (!(await confirmLegalBuild(d, u.mech, 'Save anyway'))) return;
      const name = u.name.trim() || buildDefaultName(d, u.mech) || 'My unit';
      updateMechPreset({ id: '', name, mech: { ...u.mech }, saved: now() }, now());
      render();
      return;
    }
    case 'drone-add': { const sq = findSquad(id); if (sq) addDroneOrTactic(d, sq, 'drone'); return; }
    case 'load-pick': { const sq = findSquad(id); if (sq) pickLoad(d, sq, Number(el.dataset.i)); return; }
    case 'load-off': {
      const sq = findSquad(id);
      const i = Number(el.dataset.i);
      if (!sq?.drones[i]) return;
      const saved = updateSquad({ ...sq, drones: sq.drones.map((x, k) => (k === i ? { cardId: x.cardId } : x)) }, now());
      view.squad = saved.id;
      remember();
      render();
      return;
    }
    case 'tactic-add': { const sq = findSquad(id); if (sq) addDroneOrTactic(d, sq, 'tactic'); return; }
    case 'drone-remove': {
      const sq = findSquad(id);
      const i = Number(el.dataset.i);
      const x = sq?.drones[i];
      if (!sq || !x) return;
      if (sq.mechs.length + sq.drones.length <= 1) {
        await choiceDialog({ title: 'That is the last unit', body: 'A squad needs at least one unit. Delete the squad instead if you no longer want it.', choices: [{ id: 'ok', label: 'Got it' }] });
        return;
      }
      const saved = updateSquad({ ...sq, drones: sq.drones.filter((_, k) => k !== i) }, now());
      view.squad = saved.id;
      remember();
      render();
      return;
    }
    case 'tactic-remove': {
      const sq = findSquad(id);
      if (!sq) return;
      const saved = updateSquad({ ...sq, tactics: (sq.tactics ?? []).filter((t) => t !== el.dataset.card) }, now());
      view.squad = saved.id;
      remember();
      render();
      return;
    }
    case 'import': await importFile(d, el.dataset.kind === 'unit' ? 'unit' : 'squad'); return;
    case 'box-built': {
      const col = loadCollection();
      const card = d.byId.get(id);
      if (!card) return;
      // As many as the boxes hold; the steppers above adjust it.
      if (!(col.cards[id] > 0)) col.cards[id] = Math.max(1, Math.min(99, copiesOf(d, col, card)));
      saveCollection(col);
      render();
      return;
    }
    default:
  }
}

// A card scan or a layer that is not there: the scan gives way to its name on
// a plain face, a missing layer simply drops out of the mech's picture. Caught
// here, since the page's CSP allows no inline handlers.
function wireImageFallbacks(el: HTMLElement): void {
  el.addEventListener('error', (ev) => {
    const img = ev.target as HTMLElement;
    if (!(img instanceof HTMLImageElement)) return;
    if (img.classList.contains('cl-layer')) { img.remove(); return; }
    if (img.classList.contains('cl-boxcover')) {
      // As the Reference does: the bleed goes and the tile drops its cover look.
      img.closest('.box-card')?.classList.remove('has-cover');
      img.closest('.box-bleed')?.nextElementSibling?.remove();
      img.closest('.box-bleed')?.remove();
      return;
    }
    if (img.classList.contains('cl-cardimg')) {
      const ph = document.createElement('span');
      ph.className = 'cl-cardph';
      ph.textContent = img.dataset.name ?? '';
      img.replaceWith(ph);
    }
  }, true);
}

root.addEventListener('click', (ev) => { void onClick(ev); });
root.addEventListener('input', (ev) => {
  const t = ev.target as HTMLInputElement;
  if (t.dataset.act === 'pieces-q') { view.piecesQuery = t.value; render(); }
});
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && view.unit && !document.querySelector('.dlg-back, .cl-lightbox, #ref-detail:not([hidden])')) { view.unit = null; render(); }
});
wireImageFallbacks(root);
phoneQuery.addEventListener('change', () => render());

// Another tab, the pad on this device or a pull from the account: redraw.
onLibrary(() => render());
onCollection(() => render());
api.onChange(() => render());

(async () => {
  render();
  // Opens with no signal too, like the pad: the page and its data are cached.
  registerOffline();
  bindCollection(api);
  bindLibrary(api);
  void api.refresh();
  try {
    data = await loadData();
    useSheetData(data);
  } catch {
    loadError = 'The card database could not be loaded. Check the connection and reload.';
  }
  render();
})();
