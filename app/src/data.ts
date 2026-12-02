import type { CustomMap } from './mapeditor';
import type { Card, CardAction, ExtraTickCheck, LangText, MechLoadout, PartState, Side, TerrainData } from './types';
import { mechLayerOrder } from './types';

// A squad is numbered, not factioned. The internal id stays a colour word so
// saved games keep loading, but nothing displays it: the number
// below is what a player sees, and the colour comes from the squad's faction.
export const SQUAD_ORDER: Side[] = ['s1', 's2'];

export function squadNumber(side: Side): number {
  const at = SQUAD_ORDER.indexOf(side);
  return at < 0 ? 1 : at + 1;
}

export function squadName(side: Side, custom?: string): string {
  return custom?.trim() || `Squad ${squadNumber(side)}`;
}

// Display only. The names live in GameState, but the board, the roster and the
// unit panel all render squad labels without a state reference, and threading
// one through fifty call sites to print a word is not worth it. main.ts
// refreshes this whenever the state changes.
let currentSquadNames: Partial<Record<Side, string>> = {};

export function setSquadNames(names: Partial<Record<Side, string>> | undefined): void {
  currentSquadNames = names ?? {};
}

export function squadLabel(side: Side): string {
  return squadName(side, currentSquadNames[side]);
}

export interface BoxDef {
  key: string;
  id: number;
  name: LangText;
  faction?: string[];
  hasImage?: boolean;
  // From box_status.json: whether the box has ever been produced and sold.
  // Undefined means nobody has checked, which is not the same as false.
  released?: boolean;
  product?: string;
  // Kept in the data but never listed: something nobody can buy again, such as
  // the Kickstarter Game Pack. Its cards stay and still name it, so a card that
  // came from one is still explained.
  hidden?: boolean;
}

// What a box's sprues build, from the assembly PDFs (box_sprues.json): the
// Sprues and Instructions tabs of the box sheet. Optional per box; a box with
// no entry has simply not been catalogued yet.
export interface SpruesBuild {
  code: string;
  name: string;
  slot: string;
  card: string | null;
  count: number | null;
  page?: number | null;
  _count?: string;
  // On the sprues but no card or build page in the box (GA-3 on Cavalry's CE
  // sprue); listed with an Extra tag and left out of the counts.
  extra?: boolean;
  _extra?: string;
}

export interface SpruesChoice {
  pick: number | 'any';
  of: string[];
  source: 'printed' | 'derived';
  why: string;
  // How many times the pick is made; a build's own count leaves these out.
  count?: number;
}

export interface BoxPdf {
  label: string;
  file: string;
  by: string;
  url: string;
}

export interface BoxSprues {
  sprues: Record<string, number>;
  builds: SpruesBuild[];
  choices: SpruesChoice[];
  looks: string[];
  misprints: string[];
  pdfs: BoxPdf[];
  cameWith?: Record<string, string>;
  // For a box shared between factions and catalogued one side at a time.
  sideNote?: string;
  // The 2019 backer-only parts some copies came with: their own section on the
  // box sheet, never written into containedIn, so collection tools count retail only.
  crowdfunding?: BoxCrowdfunding;
}

export interface BoxCrowdfunding {
  note: string;
  sprues: Record<string, number>;
  cards: Record<string, number>;
  builds: SpruesBuild[];
  pdfs: BoxPdf[];
}

interface BoxSpruesFile {
  boxes?: Record<string, BoxSprues>;
  newBoxes?: BoxDef[];
}

interface BoxStatus {
  boxes?: Record<string, { released?: boolean; product?: string; hasImage?: boolean; hidden?: boolean }>;
}

interface QrIds {
  cards?: Record<string, number>;
}

// ---------- faction resolution ----------

export const BASE_FACTIONS = ['RDL', 'UN', 'GOF'] as const;

// Looked up with ids that come from outside (a recorded game's faction, read
// back from the server), so it holds its own five keys and nothing inherited:
// on a plain object 'constructor' or 'toString' would find a function, and the
// page that went on to print it would throw.
export const FACTION_LABEL: Record<string, string> = Object.assign(Object.create(null) as Record<string, string>, {
  RDL: 'RDL',
  UN: 'UN',
  GOF: 'GoF',
  PD: 'PD',
  COLLABORATION: 'Collab',
});

function normaliseBoxes(cards: Card[]): void {
  for (const c of cards) {
    const box = (c as { box?: string }).box;
    if (!box || c.containedIn?.length) continue;
    c.containedIn = [{ box, quantityPerBox: 1 }];
  }
}

function buildFactionIndex(cards: Card[], boxes: BoxDef[]): Map<string, string | null> {
  const boxFaction = new Map(boxes.map((b) => [b.key, b.faction ?? []]));
  const out = new Map<string, string | null>();
  for (const c of cards) {
    if (c.faction) {
      out.set(c.id, c.faction.toUpperCase());
      continue;
    }
    const keys = (c.containedIn ?? []).map((e) => e.box).filter(Boolean) as string[];
    const single = new Set<string>();
    const any = new Set<string>();
    for (const k of keys) {
      const f = boxFaction.get(k);
      if (!f || !f.length) continue;
      f.forEach((x) => any.add(x));
      if (f.length === 1) single.add(f[0]);
    }
    const resolved = single.size ? single : any;
    out.set(c.id, resolved.size === 1 ? [...resolved][0] : null);
  }
  return out;
}

// Where this deployment keeps /data and /assets, as a prefix.
//
// The build uses `base: './'`, so BASE_URL compiles to the literal "./" - right
// for a page at the site root, wrong for one served from a FOLDER (the pad at
// /pad/), which would look for /pad/data/... and 404. Such a page declares its
// own way back up before loading any module; everything else keeps the exact
// behaviour it always had.
//
// Deliberately NOT `new URL('../', import.meta.url)`: Vite REWRITES that at
// build AND dev time into an absolute /@fs/... path, which is worse than the
// problem it solves.
declare global {
  // eslint-disable-next-line no-var
  var __EMBER_BASE__: string | undefined;
}
// Exported for the one reader that wants the site ROOT rather than a folder
// under it: updates.ts fetches version.json from there, and a page served
// from a folder (the pad) would otherwise look for it beside itself.
export const BASE = globalThis.__EMBER_BASE__ ?? import.meta.env.BASE_URL;

export function assetUrl(path: string): string {
  return `${BASE}assets/${path}`;
}

export function dataUrl(file: string): string {
  return `${BASE}data/${file}`;
}

export function boxCoverUrl(id: number): string {
  return assetUrl(`box_cover/${id}.webp`);
}

export function factionArtUrl(key: string): string {
  return assetUrl(`factions/${key}.jpg`);
}

export interface FactionDef {
  key: string;
  name: string;
  short: string;
  supplier?: string;
  hook?: string;
  text: string;
  // PD and the White Dwarf collaboration have no published lore or key art, so
  // their write-ups are ours and must not be credited to the publisher.
  ours?: boolean;
  // Whether key art exists for the faction. A flag rather than an onerror,
  // matching BoxDef.hasImage: the art is lazy-loaded inside a scroll container,
  // so a missing file never requests and never fires an error to react to.
  // Absent means yes, so the three lore factions need no entry.
  art?: boolean;
  // Kept in the data but not listed in the Factions tab. PD and the White Dwarf
  // are real factions for squad building but have no lore or art, so they sat
  // oddly beside three illustrated write-ups; the entries stay ready for
  // whatever presentation replaces it.
  hidden?: boolean;
}

export interface KeywordDef {
  key: string;
  zh?: { name?: string; value?: string };
  en?: { name?: string; value?: string };
  jp?: { name?: string; value?: string };
  // Other English names the publisher prints for the same keyword: the RDL
  // ML-32 prints 曲射 as "Indirect Fire" where the rulebook, the parts lists
  // and the UN and GoF cards say "Fire in arc" (OTTO, 2026-09-29). Each one
  // finds the entry by name and links in card text.
  aliases?: string[];
}

export interface MechanicDef {
  id: string;
  name: string;
  // The basic view: what the mechanic is, then the rules a player needs most,
  // with no rule numbers or FAQ rows. `text` is the full breakdown behind
  // Advanced (OTTO, 2026-09-25: the audited text was too much for a new player).
  basic?: string;
  points?: string[];
  ref?: string;
  match: string[];
  text: string;
}

// The physical tokens, for the Reference's Rules tab (data/tokens.json; OTTO,
// 2026-10-01: "include them in the reference app so players can see what they
// look like when they are playing on an actual table"). Reference only: the
// board, the Match Centre and the pad's play screens draw tokens their own way
// and read none of this.
//
// A token the engine also tracks names its StatusDef (types.ts STATUSES) and
// takes its name, its text and its pictures from there, so each rule is
// written once. Two statuses that are the two faces of one piece (a Command
// Token ready, and spent) are one entry naming both.
export interface TokenFace {
  // A file in assets/tokens/print, without its extension.
  art: string;
  // What that face means: "Available", "Consumed". Empty when there is one.
  label: string;
}

export interface TokenFamily {
  id: string;
  name: string;
  // The rulebook section that defines the family, bare: "2.5.1".
  ref?: string;
  text: string;
  // Where a piece of this family sits, said on each of its tokens.
  note?: string;
}

export interface TableToken {
  id: string;
  family: string;
  name?: string;
  status?: string | string[];
  // The outline drawn when no picture is held, and how large a held one is.
  shape?: string;
  // What the outline says under it. "No picture yet" unless the piece itself
  // does not exist in print (Hindered).
  caption?: string;
  faces?: TokenFace[];
  text?: string;
  note?: string;
  ref?: string;
  // Mechanics entries to read with it (mechanics.json ids).
  see?: string[];
}

export interface TokenData {
  families: TokenFamily[];
  tokens: TableToken[];
}

// Games against the computer (data/solo.json; Project-Documents/
// AI-OPPONENT-PLAN.md). A squad is an importSquad payload and nothing more, so
// the table it builds is the table any player could build by hand; `points` is
// what it must total on the current list, which a test holds it to. A scenario
// names a shipped map and a Main Task by id, and says which squad sits where.
export interface SoloSquad {
  name: string;
  faction?: string;
  points?: number;
  mechs: { name?: string; loadout: MechLoadout }[];
  drones: { cardId: string; backpack?: string }[];
  // Its Tactics Cards, by id: a squad of the player's own brings the ones it
  // was saved with (the shipped games' lists bring none).
  tactics?: string[];
}

export interface SoloScenario {
  id: string;
  map: string;
  mission: string;
  rounds: number;
  secondaries: boolean;
  tactics: boolean;
  seats: Record<Side, string>;
  // The table edge each seat deploys from, when the scenario fixes it. Absent,
  // the First Player picks as in any game (3.1.2).
  edges?: Record<Side, 'black' | 'white'>;
}

export interface SoloData {
  squads: Record<string, SoloSquad>;
  scenarios: SoloScenario[];
}

// A Season Rule (Supplementary Rules, section 8). The publisher runs these as a
// trial beside the main rules, never as part of them, so the Reference shows
// each one apart and marked optional (OTTO, 2026-09-30: "We definitely want to
// make sure users realize that some changes are optional"). `main` and `season`
// are the two values side by side under `what`; `rule` is the Rules entry it
// changes, which carries a callout to it; `see` are entries worth reading with it.
export interface SeasonRule {
  id: string;
  name: string;
  kind: 'action' | 'rule';
  ref: string;
  basic: string;
  what: string;
  main: string;
  season: string;
  points: string[];
  rule?: string;
  see?: string[];
  match?: string[];
  // What the rule changes in play, on a table that turned its season on
  // (season.ts): a Common Action's size, or how many Smoke Screens leave each
  // Connected group in the End Phase.
  effect?: { action?: string; size?: string; smokePerGroup?: number };
}

// One season's rules, from data/mechanics.json `seasons`: `id` is the revision
// they came with, `about` what is said before them wherever they are listed.
export interface SeasonDef {
  id: string;
  label: string;
  ref: string;
  about: string;
  rules: SeasonRule[];
}

export interface MissionFamily {
  id: string;
  name: string;
  nameKo?: string;
  text: string;
  faq?: { q: string; a: string }[];
}

export interface MissionCard {
  id: string;
  family: string;
  name: string;
  nameKo?: string;
  setup: string;
  scoring: string;
  vp?: number;
  // The first Round this Task can pay out, and whether it pays every Round or
  // once at the end. Both are read off the printed English on the card.
  fromRound?: number;
  cadence?: 'per-round' | 'at-end';
  zones?: string[];
  scoringZone?: string;
  deployment?: string;
  inRulebook?: boolean;
}

export interface MissionData {
  families: MissionFamily[];
  cards: MissionCard[];
}

export interface PhaseDef {
  id: string;
  name: string;
  order: number;
  ref?: string;
  who?: string;
  can: string[];
  cannot: string[];
}

export interface TimingDef {
  id: string;
  name: string;
  order: number;
  text: string;
}

export interface StanceDef {
  id: string;
  name: string;
  short: string;
  ref?: string;
  effect: string;
  good: string;
  cost: string;
}

// Rulebook 5.4.1. A Card the size of one Large Grid, laid on the board to give
// that Grid an effect. Reference data only: nothing on the board reads it yet.
export interface EnvironmentCard {
  id: string;
  name: string;
  text: string;
  // Who the effect reaches. Every card but High Temperature is written to catch
  // GROUND Units only, which is the whole point of most of them.
  affects: 'ground' | 'all';
  // Fragile Platform removes itself the moment it fires.
  oneShot?: boolean;
}

export interface EnvironmentData {
  rule: string;
  cards: EnvironmentCard[];
}

export interface SecondaryTask {
  id: string;
  name: string;
  nameKo?: string;
  token?: string | null;
  setup: string;
  scoring: string;
  vp?: number;
  // How the card scores, and who names its target, both read off the printed
  // card text so the End Phase can settle it without a human reading prose.
  kind?: 'destroy-designated' | 'survive-designated' | 'per-kill' | 'per-kill-by-unit' | 'no-mech-lost' | 'hold-zone';
  designate?: 'none' | 'own-mech' | 'enemy-mech' | 'enemy-own-mech' | 'zone';
  inRulebook?: boolean;
}

export interface ZoneDef {
  id: string;
  name: string;
  cells: string[];
}

export interface DeploymentDef {
  id: string;
  name: string;
  note?: string;
  black: { from: string; to: string };
  white: { from: string; to: string };
}

export interface ZoneData {
  zones: ZoneDef[];
  deployments: DeploymentDef[];
  missionDeployment: Record<string, string>;
}

const NO_ZONES: ZoneData = { zones: [], deployments: [], missionDeployment: {} };

// Grid refs reach A-R / 1-18: 18 Large Grids is the largest board we ship, so
// the parser accepts any ref that could name a Grid on ANY board and leaves
// "is that Grid on THIS board" to the caller, which is the only place that
// knows the board's size. Parsing to the maximum keeps a map's authored zones
// readable whatever size it was drawn at.
export function parseGridRef(ref: string): { col: number; row: number } | null {
  const m = /^([A-Ra-r])(\d{1,2})$/.exec(ref.trim());
  if (!m) return null;
  const col = m[1].toUpperCase().charCodeAt(0) - 65;
  const row = Number(m[2]) - 1;
  if (col < 0 || col > 17 || row < 0 || row > 17) return null;
  return { col, row };
}

export interface PlayData {
  phases: PhaseDef[];
  timings: TimingDef[];
  timingNotes?: { ref?: string; lines: string[] };
  stances: StanceDef[];
  stanceNotes?: { ref?: string; lines: string[] };
}

export interface CommonAction extends CardAction {
  slots: string[];
  silence?: boolean;
  requires?: string;
  phase?: string;
}

export interface ExtraTickGrant {
  actionId: string;
  card: string;
  label: string;
  timing: string;
  condition: string;
  check?: ExtraTickCheck;
}

interface AmmoOverrides {
  actions?: Record<string, number>;
}

// The generated cards.json records no Ammo for almost every Drone action, so the
// printed counts are patched back in here (see data/ammo_overrides.json).
function applyAmmo(cards: Card[], patch: AmmoOverrides): void {
  const byId = patch.actions ?? {};
  for (const c of cards) {
    for (const a of c.actions ?? []) {
      const n = byId[a.id];
      if (typeof n === 'number') a.storage = n;
    }
  }
}

interface ActionOverrides {
  // `remove: true` takes the action off its card. The publisher's GoF 1.021
  // list folded the four Command Coordination actions into a keyword on the
  // weapon, and carrying both let a player pay a Tick for what the keyword
  // gives free.
  actions?: Record<string, Partial<CardAction> & { remove?: boolean }>;
}

// Per-action corrections keyed by action id, for fields the community database
// got wrong or never recorded — a Firing action with no range, a timing filed
// under the generic Tactic. Source is the publisher's parts lists; see
// data/action_overrides.json.
function applyActionFixes(cards: Card[], patch: ActionOverrides): void {
  const byId = patch.actions ?? {};
  for (const c of cards) {
    for (const a of [...(c.actions ?? [])]) {
      const fix = byId[a.id];
      if (!fix) continue;
      if (fix.remove === true) {
        c.actions = (c.actions ?? []).filter((x) => x !== a);
        continue;
      }
      for (const [k, v] of Object.entries(fix)) {
        if (k.startsWith('_')) continue;
        // A name or description patch only ever supplies `en`; replacing the
        // object outright would throw away the Chinese the card already has,
        // which several readers still match on (the zh regexes in units.ts) and
        // which the reference shows beside the English.
        if (k === 'name' && v && typeof v === 'object') a.name = { ...a.name, ...v };
        else if (k === 'description' && v && typeof v === 'object') a.description = { ...a.description, ...v };
        else (a as unknown as Record<string, unknown>)[k] = v;
      }
    }
  }
  // An Action the bundle never had: an entry whose id no card carries, with
  // `_addTo` naming the card, is appended to it. PRDR-103 and PRDR-104 print
  // Emergency Smoke as their Action D on the PD 1.02 list (FAQ D10), and the
  // bundle stops at _C (audit Phase 2, C11).
  for (const [id, fix] of Object.entries(byId)) {
    const to = (fix as { _addTo?: string })._addTo;
    if (!to || fix.remove === true) continue;
    const card = cards.find((c) => c.id === to);
    if (!card || (card.actions ?? []).some((a) => a.id === id)) continue;
    const fresh: Record<string, unknown> = { id };
    for (const [k, v] of Object.entries(fix)) if (!k.startsWith('_')) fresh[k] = v;
    card.actions = [...(card.actions ?? []), fresh as unknown as CardAction];
  }
}

interface StatOverrides {
  cards?: Record<string, Partial<Card>>;
}

// A few printed stats are wrong in the community database, so the scanned values
// are patched back in here (see data/stat_overrides.json).
function applyStats(cards: Card[], patch: StatOverrides): void {
  const byId = patch.cards ?? {};
  for (const c of cards) {
    const fix = byId[c.id];
    if (!fix) continue;
    // `name` and `description` are per-language objects, and a patch only ever
    // supplies `en`. Object.assign would drop the Chinese with them, which
    // several readers in units.ts still match on and which mechBlocks is fed
    // separately, so those two merge and everything else replaces.
    const { name, description, ...rest } = fix;
    Object.assign(c, rest);
    if (name) c.name = { ...c.name, ...name };
    if (description) c.description = { ...c.description, ...description };
  }
}

export interface OverloadGrant {
  actionId: string;
  card: string;
  label: string;
}

interface CommonActionData {
  actions?: CommonAction[];
  extraTicks?: ExtraTickGrant[];
  overload?: OverloadGrant[];
}

const NO_COMMON: CommonActionData = { actions: [], extraTicks: [], overload: [] };

// A SHIPPED authored map: the editor's own document plus an id and a name. It
// carries its own board size, zones, objective spots and per-Task layers, which
// is what lets a map reach multiplayer at all -- it lives in data/ rather than
// in one browser's localStorage, so every client resolves the identical board.
export interface BoardMapDef extends CustomMap {
  id: string;
  name: LangText;
}

// dice.json's own shape, plus the offset rules it carries alongside the faces.
// `DiceData` in types.ts covers the faces for the board's tray; this adds the
// prose the reference needs and that nothing else reads.
export interface DiceReference {
  dice: Record<string, { sides: number; color: string; role: string; faces: { type: string; hollow?: boolean; part?: string }[][] }>;
  offsetRules: Record<string, string>;
}

export interface GameData {
  cards: Card[];
  byId: Map<string, Card>;
  terrain: TerrainData;
  // Authored maps shipped with the app. Terrain-only layouts stay in
  // `terrain.maps`; these are the ones with zones and Task layers.
  boardMaps: BoardMapDef[];
  boxes: BoxDef[];
  // Keyed by box key; see BoxSprues.
  sprues: Record<string, BoxSprues>;
  factionOf(card: Card): string | null;
  keywords: KeywordDef[];
  keyword(nameOrKey: string): KeywordDef | undefined;
  mechanics: MechanicDef[];
  mechanicsFor(...text: (string | undefined)[]): MechanicDef[];
  // The Season Rules, oldest season first (mechanics.json `seasons`).
  seasons: SeasonDef[];
  actionTranslation(actionId: string): { english: string | null; confidence: string; note?: string } | undefined;
  // The same thing for a card's OWN text, for the handful whose description.en
  // is a copy of the Chinese rather than a translation of it.
  cardTranslation(cardId: string): { english: string | null; confidence: string; note?: string } | undefined;
  missions: MissionData;
  environments: EnvironmentData;
  secondary: SecondaryTask[];
  zoneData: ZoneData;
  play: PlayData;
  // The physical dice: five colours, 38 faces between them, and the three rules
  // that say what an icon does once it is rolled. Null only if the file failed
  // to load, which the Dice section treats as "nothing to show" rather than an
  // error - the rest of the reference must still open.
  dice: DiceReference | null;
  commonActions: CommonAction[];
  extraTicks: ExtraTickGrant[];
  overload: OverloadGrant[];
  factions: FactionDef[];
  // How each card has changed across the publisher's list revisions, for the
  // Reference's Changelog section (data/changelog.json).
  changelog: ChangelogData;
  // Every physical token, for the Reference (data/tokens.json).
  tableTokens: TokenData;
  // The games against the computer a page may offer (data/solo.json).
  solo: SoloData;
}

// ONE change to one card between two of the publisher's list revisions
// (data/changelog.json, built by Project-Documents/PartsLists/tools/
// make_changelog.py from the list diffs). A number moves `from` -> `to`; a
// text change lists the lines the card gained, lost and reworded; `kind` names
// the rest (a rename, an Action added or removed, a card left off a list).
export interface ChangeEntry {
  v: string;
  field?: string;
  action?: string;
  kind?: string;
  from?: string | number | null;
  to?: string | number | null;
  gains?: string[];
  loses?: string[];
  changed?: [string, string][];
  name?: string;
  list?: string;
  note?: string;
}

// One hand-written line on a Rules entry or a glossary keyword. `tags` are the
// short keys the master changelog shows beside its name (CHANGED, CLARIFIED,
// REVERSED, RETIRED, OPTIONAL, NEW, NAME).
export interface RuleChange {
  v: string;
  source: string;
  text: string;
  tags?: string[];
}

export interface ChangelogData {
  // `source` says what the revision's card rows come from, beside its chip;
  // "{faction}" stands for the card's faction.
  versions: { id: string; label: string; source?: string; note?: string }[];
  cards: Record<string, ChangeEntry[]>;
  // A Rules entry's changes, by mechanics.json id: one plain sentence each and
  // where it comes from (a FAQ entry, the Supplement), shown at the top of the
  // entry's Advanced section.
  rules: Record<string, RuleChange[]>;
  // The same for a glossary keyword, by its key (the Chinese name), shown in a
  // closed Changelog bar under the keyword's text.
  keywords: Record<string, RuleChange[]>;
}

interface KeywordOverrides {
  overrides?: Record<string, Partial<KeywordDef>>;
}

interface ActionTranslations {
  translations?: Record<string, { english: string | null; confidence: string; note?: string }>;
  cards?: Record<string, { english: string | null; confidence: string; note?: string }>;
}

interface NameOverrides {
  cards?: Record<string, { en: string }>;
  actions?: Record<string, { en: string }>;
  // `en` is the trait DESCRIPTION and `name` is the trait NAME, and an entry may
  // carry either alone: 20 of the 22 publisher names correct nothing but the
  // name, and XPA-62 corrects nothing but the text. Both optional for that
  // reason — see the merge below, which is guarded per field.
  traits?: Record<string, { en?: string; name?: string }>;
  boxes?: Record<string, { en: string }>;
}

interface FactionOverrides {
  cards?: Record<string, { faction: string }>;
}

interface BoxContentsOverrides {
  boxes?: Record<string, { cards?: Record<string, number> }>;
}

// Each listed box is authoritative: strip it from every card first, then re-add
// only what the override names, so a wrongly grouped set is corrected in both
// directions rather than merely gaining entries.
function applyBoxContents(cards: Card[], patch: BoxContentsOverrides): void {
  const boxes = patch.boxes ?? {};
  const keys = new Set(Object.keys(boxes));
  if (!keys.size) return;
  const byId = new Map(cards.map((c) => [c.id, c]));
  for (const c of cards) {
    if (!c.containedIn?.length) continue;
    c.containedIn = c.containedIn.filter((e) => !keys.has(e.box));
  }
  for (const [box, def] of Object.entries(boxes)) {
    for (const [id, n] of Object.entries(def.cards ?? {})) {
      const card = byId.get(id);
      if (!card) continue;
      card.containedIn = [...(card.containedIn ?? []), { box, quantityPerBox: n }];
    }
  }
}

const NO_MISSIONS: MissionData = { families: [], cards: [] };
const NO_ENVIRONMENTS: EnvironmentData = { rule: '5.4.1', cards: [] };
const NO_PLAY: PlayData = { phases: [], timings: [], stances: [] };

interface TacticEntry {
  name: string;
  faction?: string;
  timing?: string;
  text: string;
}

function applyTactics(cards: Card[], table: Record<string, TacticEntry>): void {
  for (const c of cards) {
    const t = table[c.id];
    if (!t) continue;
    c.name = { ...c.name, en: t.name };
    if (t.faction) c.faction = t.faction;
    if (!(c.actions ?? []).length) {
      c.actions = [
        {
          id: `${c.id}_T`,
          name: { en: t.timing ?? 'Tactics Card' },
          type: 'Tactic',
          description: { en: t.text },
        } as CardAction,
      ];
    }
  }
}

export async function loadData(): Promise<GameData> {
  const [cards, terrain, boardMaps, boxes, rawKeywords, patch, boxStatus, qrIds, mech, diceRef, xlate, names, missions, environments, tactics, play, secondary, zoneData, facPatch, boxPatch, common, ammoPatch, statPatch, actionPatch, factionData, extraCards, changelog, tokenData, soloData, spruesData] = await Promise.all([
    fetch(dataUrl('cards.json')).then((r) => r.json() as Promise<Card[]>),
    fetch(dataUrl('terrain_layouts.json')).then((r) => r.json() as Promise<TerrainData>),
    // Optional, and empty until a map is authored and committed: a missing or
    // malformed file must never stop the app loading.
    fetch(dataUrl('board_maps.json'))
      .then((r) => (r.ok ? (r.json() as Promise<{ maps?: BoardMapDef[] }>) : { maps: [] }))
      .catch(() => ({ maps: [] as BoardMapDef[] })),
    fetch(dataUrl('boxes.json')).then((r) => r.json() as Promise<BoxDef[]>),
    fetch(dataUrl('keywords.json')).then((r) => r.json() as Promise<KeywordDef[]>),
    fetch(dataUrl('keyword_overrides.json'))
      .then((r) => (r.ok ? (r.json() as Promise<KeywordOverrides>) : { overrides: {} }))
      .catch(() => ({ overrides: {} }) as KeywordOverrides),
    fetch(dataUrl('box_status.json'))
      .then((r) => (r.ok ? (r.json() as Promise<BoxStatus>) : { boxes: {} }))
      .catch(() => ({ boxes: {} }) as BoxStatus),
    fetch(dataUrl('qr_ids.json'))
      .then((r) => (r.ok ? (r.json() as Promise<QrIds>) : { cards: {} }))
      .catch(() => ({ cards: {} }) as QrIds),
    fetch(dataUrl('mechanics.json'))
      .then((r) => (r.ok ? (r.json() as Promise<{ mechanics: MechanicDef[]; seasons?: SeasonDef[] }>) : { mechanics: [] }))
      .catch(() => ({ mechanics: [] as MechanicDef[] })) as Promise<{ mechanics: MechanicDef[]; seasons?: SeasonDef[] }>,
    fetch(dataUrl('dice.json'))
      .then((r) => (r.ok ? (r.json() as Promise<DiceReference>) : null))
      .catch(() => null),
    fetch(dataUrl('action_translations.json'))
      .then((r) => (r.ok ? (r.json() as Promise<ActionTranslations>) : { translations: {} }))
      .catch(() => ({ translations: {} }) as ActionTranslations),
    fetch(dataUrl('name_overrides.json'))
      .then((r) => (r.ok ? (r.json() as Promise<NameOverrides>) : ({} as NameOverrides)))
      .catch(() => ({}) as NameOverrides),
    fetch(dataUrl('missions.json'))
      .then((r) => (r.ok ? (r.json() as Promise<MissionData>) : NO_MISSIONS))
      .catch(() => NO_MISSIONS),
    fetch(dataUrl('environments.json'))
      .then((r) => (r.ok ? (r.json() as Promise<EnvironmentData>) : NO_ENVIRONMENTS))
      .catch(() => NO_ENVIRONMENTS),
    fetch(dataUrl('tactics.json'))
      .then((r) => (r.ok ? (r.json() as Promise<{ tactics?: Record<string, TacticEntry> }>) : { tactics: {} }))
      .catch(() => ({ tactics: {} })),
    fetch(dataUrl('play.json'))
      .then((r) => (r.ok ? (r.json() as Promise<PlayData>) : NO_PLAY))
      .catch(() => NO_PLAY),
    fetch(dataUrl('secondary.json'))
      .then((r) => (r.ok ? (r.json() as Promise<{ cards?: SecondaryTask[] }>) : { cards: [] }))
      .catch(() => ({ cards: [] as SecondaryTask[] })),
    fetch(dataUrl('zones.json'))
      .then((r) => (r.ok ? (r.json() as Promise<ZoneData>) : NO_ZONES))
      .catch(() => NO_ZONES),
    fetch(dataUrl('faction_overrides.json'))
      .then((r) => (r.ok ? (r.json() as Promise<FactionOverrides>) : ({} as FactionOverrides)))
      .catch(() => ({}) as FactionOverrides),
    fetch(dataUrl('box_contents_overrides.json'))
      .then((r) => (r.ok ? (r.json() as Promise<BoxContentsOverrides>) : ({} as BoxContentsOverrides)))
      .catch(() => ({}) as BoxContentsOverrides),
    fetch(dataUrl('common_actions.json'))
      .then((r) => (r.ok ? (r.json() as Promise<CommonActionData>) : NO_COMMON))
      .catch(() => NO_COMMON),
    fetch(dataUrl('ammo_overrides.json'))
      .then((r) => (r.ok ? (r.json() as Promise<AmmoOverrides>) : ({} as AmmoOverrides)))
      .catch(() => ({}) as AmmoOverrides),
    fetch(dataUrl('stat_overrides.json'))
      .then((r) => (r.ok ? (r.json() as Promise<StatOverrides>) : ({} as StatOverrides)))
      .catch(() => ({}) as StatOverrides),
    fetch(dataUrl('action_overrides.json'))
      .then((r) => (r.ok ? (r.json() as Promise<ActionOverrides>) : ({} as ActionOverrides)))
      .catch(() => ({}) as ActionOverrides),
    fetch(dataUrl('factions.json'))
      .then((r) => (r.ok ? (r.json() as Promise<{ factions?: FactionDef[] }>) : { factions: [] }))
      .catch(() => ({ factions: [] as FactionDef[] })),
    fetch(dataUrl('cards_extra.json'))
      .then((r) => (r.ok ? (r.json() as Promise<{ cards?: Card[] }>) : { cards: [] }))
      .catch(() => ({ cards: [] as Card[] })),
    // Optional like the others: without it a card simply shows no Changelog.
    fetch(dataUrl('changelog.json'))
      .then((r) => (r.ok ? (r.json() as Promise<Partial<ChangelogData>>) : ({} as Partial<ChangelogData>)))
      .catch(() => ({}) as Partial<ChangelogData>),
    // Optional too: without it the Reference lists the tokens the engine
    // tracks and nothing else.
    fetch(dataUrl('tokens.json'))
      .then((r) => (r.ok ? (r.json() as Promise<Partial<TokenData>>) : ({} as Partial<TokenData>)))
      .catch(() => ({}) as Partial<TokenData>),
    // Optional too: without it no page offers a game against the computer.
    fetch(dataUrl('solo.json'))
      .then((r) => (r.ok ? (r.json() as Promise<Partial<SoloData>>) : ({} as Partial<SoloData>)))
      .catch(() => ({}) as Partial<SoloData>),
    // Optional too: without it a box sheet shows its cards and nothing else.
    fetch(dataUrl('box_sprues.json'))
      .then((r) => (r.ok ? (r.json() as Promise<BoxSpruesFile>) : ({} as BoxSpruesFile)))
      .catch(() => ({}) as BoxSpruesFile),
  ]);

  // Boxes of our own that boxes.json, being extracted, will never have (none at
  // the moment). Added before the status loop so they take their box_status
  // entry like any other box.
  for (const nb of spruesData.newBoxes ?? []) {
    if (!boxes.some((b) => b.key === nb.key)) boxes.push(nb);
  }

  // Cards the community bundle does not have. cards.json is regenerated from
  // that bundle, so a card added there by hand would vanish on the next
  // regeneration; this file is the same escape hatch the override files are.
  // An id already present wins from cards.json and the extra is dropped, so the
  // file can never quietly redefine a real card - use stat_overrides for that.
  for (const extra of extraCards.cards ?? []) {
    if (cards.some((c) => c.id === extra.id)) continue;
    cards.push(extra);
  }

  cleanCardText(cards);
  applyTactics(cards, tactics.tactics ?? {});
  normaliseBoxes(cards);
  applyBoxContents(cards, boxPatch);
  applyAmmo(cards, ammoPatch);
  applyActionFixes(cards, actionPatch);
  applyStats(cards, statPatch);

  for (const b of boxes) {
    const bn = names.boxes?.[b.key];
    if (bn) b.name = { ...b.name, en: bn.en };
    const st = boxStatus.boxes?.[b.key];
    if (st) {
      b.released = st.released;
      b.product = st.product;
      b.hidden = st.hidden;
      // Covers we have sourced ourselves; boxes.json only knows the ones the
      // builder bundle shipped with.
      if (st.hasImage) b.hasImage = true;
    }
  }

  for (const c of cards) {
    // A numeric id is already the QR number; a serial-style one needs the
    // lookup, and only where it has been verified against the publisher.
    c.qrId = /^\d+$/.test(c.id) ? Number(c.id) : qrIds.cards?.[c.id];
    const cn = names.cards?.[c.id];
    if (cn) c.name = { ...c.name, en: cn.en };
    const tn = names.traits?.[c.id];
    // PER FIELD, not per entry. This used to assign `en: tn.en` for any entry
    // at all, which blanked the English description of every pilot whose
    // override corrects only the NAME — 20 of the 22 publisher names do.
    if (tn?.en) c.traitDescription = { ...c.traitDescription, en: tn.en };
    if (tn?.name) c.traitNameEn = tn.name;
    for (const a of c.actions ?? []) {
      const an = names.actions?.[a.id];
      if (an) a.name = { ...a.name, en: an.en };
    }
  }
  const byId = new Map(cards.map((c) => [c.id, c]));

  const overrides = patch.overrides ?? {};
  const keywords = rawKeywords.map((k) => {
    const o = overrides[k.key];
    return o ? { ...k, ...o, en: { ...k.en, ...o.en } } : k;
  });
  const haveKeys = new Set(keywords.map((k) => k.key));
  for (const [key, def] of Object.entries(overrides)) {
    if (!haveKeys.has(key)) keywords.push({ key, ...def } as KeywordDef);
  }
  for (const k of keywords) {
    for (const lang of ['en', 'zh', 'jp'] as const) {
      const entry = k[lang];
      if (entry?.name) entry.name = cleanName(entry.name);
      if (entry?.value) entry.value = cleanRulesText(entry.value);
    }
  }

  const index = new Map<string, KeywordDef>();
  const add = (key: string | undefined, def: KeywordDef) => {
    if (key) index.set(key.trim().toLowerCase(), def);
  };
  for (const k of keywords) {
    add(k.key, k);
    add(k.zh?.name, k);
    add(k.en?.name?.replace(/^[•·\s]+/, ''), k);
    add(k.jp?.name, k);
    for (const a of k.aliases ?? []) add(a, k);
  }
  const keyword = (nameOrKey: string): KeywordDef | undefined => {
    if (!nameOrKey) return undefined;
    const raw = nameOrKey.trim().replace(/^[•·\s]+/, '').toLowerCase();
    return index.get(raw) ?? index.get(raw.replace(/\d+/g, 'x')) ?? index.get(raw.replace(/\d+/g, ''));
  };

  const mechanics = mech.mechanics ?? [];
  const mechanicsFor = (...text: (string | undefined)[]): MechanicDef[] => {
    const hay = text.filter(Boolean).join(' ').toLowerCase();
    if (!hay) return [];
    return mechanics.filter((m) => m.match.some((p) => hay.includes(p.toLowerCase())));
  };

  const translations = xlate.translations ?? {};
  const actionTranslation = (actionId: string) => translations[actionId];
  const cardXlate = xlate.cards ?? {};
  const cardTranslation = (cardId: string) => cardXlate[cardId];

  const factionIndex = buildFactionIndex(cards, boxes);
  for (const [id, o] of Object.entries(facPatch.cards ?? {})) {
    if (o?.faction) factionIndex.set(id, o.faction.toUpperCase());
  }
  const factionOf = (card: Card): string | null => factionIndex.get(card.id) ?? null;

  // Which card images are out of date (cardImageUrl serves their framed copy).
  {
    const log = { versions: changelog.versions ?? [], cards: changelog.cards ?? {} };
    setOutdatedImages(Object.keys(log.cards).filter((id) => outdatedImageSince(log, id)));
  }

  return {
    cards,
    byId,
    terrain,
    // Only well-formed entries survive: a hand-edited file must not be able to
    // put a nameless or idless map in the picker.
    boardMaps: (boardMaps.maps ?? []).filter((m) => m && typeof m.id === 'string' && m.id),
    boxes,
    sprues: spruesData.boxes ?? {},
    factionOf,
    keywords,
    keyword,
    mechanics,
    mechanicsFor,
    seasons: mech.seasons ?? [],
    actionTranslation,
    cardTranslation,
    missions: { families: missions.families ?? [], cards: missions.cards ?? [] },
    environments: { rule: environments.rule ?? '5.4.1', cards: environments.cards ?? [] },
    secondary: secondary.cards ?? [],
    zoneData: {
      zones: zoneData.zones ?? [],
      deployments: zoneData.deployments ?? [],
      missionDeployment: zoneData.missionDeployment ?? {},
    },
    dice: diceRef && diceRef.dice ? diceRef : null,
    play: {
      phases: play.phases ?? [],
      timings: play.timings ?? [],
      timingNotes: play.timingNotes,
      stances: play.stances ?? [],
      stanceNotes: play.stanceNotes,
    },
    commonActions: common.actions ?? [],
    extraTicks: common.extraTicks ?? [],
    overload: common.overload ?? [],
    factions: factionData.factions ?? [],
    changelog: { versions: changelog.versions ?? [], cards: changelog.cards ?? {}, rules: changelog.rules ?? {}, keywords: changelog.keywords ?? {} },
    // Only well-formed entries survive, as the board maps do above.
    tableTokens: {
      families: (tokenData.families ?? []).filter((f) => f && typeof f.id === 'string' && typeof f.name === 'string'),
      tokens: (tokenData.tokens ?? []).filter((t) => t && typeof t.id === 'string' && typeof t.family === 'string'),
    },
    // A scenario is kept only when it is whole and both its squads are in the
    // file: a page offering one must be able to start it.
    solo: (() => {
      const squads: Record<string, SoloSquad> = {};
      for (const [k, v] of Object.entries(soloData.squads ?? {})) {
        if (v && typeof v.name === 'string' && Array.isArray(v.mechs) && Array.isArray(v.drones)) squads[k] = v;
      }
      const scenarios = (soloData.scenarios ?? []).filter((x) => x && typeof x.id === 'string'
        && typeof x.map === 'string' && typeof x.mission === 'string' && Number.isInteger(x.rounds)
        && !!x.seats && !!squads[x.seats.s1] && !!squads[x.seats.s2]);
      return { squads, scenarios };
    })(),
  };
}

export function cardName(c: Card | undefined): string {
  if (!c) return '?';
  return c.name.en || c.name.zh || c.id;
}

// The pilot trait's name AS PRINTED FOR A READER: the publisher's English where
// we have it, the card's Chinese where we do not, never blank. Written once and
// beside cardName for the same reason cardName is written once — five surfaces
// print this (panel, reference summary, reference detail, inventory compare,
// part picker) and a per-page fallback is how two of them end up disagreeing.
//
// XPA-62 is the one trait-bearing pilot with no publisher English, so the
// Chinese arm is live rather than defensive.
//
// NOT for mechanicsFor. See Card.traitNameEn in types.ts: the matcher keys on
// the Chinese, and it is handed `c.trait` at every call site on purpose.
export function traitName(c: Card | undefined): string {
  return (c?.traitNameEn || c?.trait || '').trim();
}

function cleanName(s: string): string {
  return s
    .replace(/\s+/g, ' ')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/\s+\)/g, ')')
    .replace(/\(\s+/g, '(')
    .trim();
}

// Misspellings in the generated card text. cards.json is rebuilt from the
// community bundle, so a correction made there would vanish on the next
// extract; fixing them on load survives that. Each one is checked against the
// printed card scan before it goes in.
// Printed slips, not edition differences. Each term below is spelled one way on
// almost every card and another way on one or two, so the odd one out is a
// misprint rather than a distinct rule. The majority spelling wins, except for
// Anti-Armor, where card 074 settles it by carrying the term in its own name.
const TYPOS: [RegExp, string][] = [
  [/Anti-Aromor/g, 'Anti-Armor'],
  [/Anti-armor/g, 'Anti-Armor'],
  [/DIrect Fire/g, 'Direct Fire'],
  [/\[On hit\]/g, '[On Hit]'],
  [/\[Two-handed\]/g, '[Two-Handed]'],
];

function cleanRulesText(s: string): string {
  for (const [re, fix] of TYPOS) s = s.replace(re, fix);
  return s
    .replace(/\r\n?/g, '\n')
    .replace(/。/g, '.')
    .replace(/([.!?])[.!?]+/g, '$1')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/，/g, ', ')
    .replace(/：/g, ': ')
    .replace(/；/g, '; ')
    .replace(/！/g, '!')
    .replace(/？/g, '?')
    .replace(/[·•][ \t]*[·•]/g, '·')
    .replace(/\|([^|\n]{1,40})\|/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+([.,;:!?])/g, '$1')
    .replace(/([;,:])([A-Za-z])/g, '$1 $2')
    .replace(/([a-z0-9)])\.([A-Z])/g, '$1. $2')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[·•][ \t]*$/g, '')
    .replace(/[ \t]+$/g, '')
    .trim();
}

function cleanCardText(cards: Card[]): void {
  for (const c of cards) {
    for (const k of ['en', 'zh', 'jp'] as const) {
      if (c.name[k]) c.name[k] = cleanName(c.name[k]!);
      if (c.description?.[k]) c.description[k] = cleanRulesText(c.description[k]!);
    }
    for (const a of c.actions ?? []) {
      for (const k of ['en', 'zh', 'jp'] as const) {
        if (a.name[k]) a.name[k] = cleanName(a.name[k]!);
        if (a.description?.[k]) a.description[k] = cleanRulesText(a.description[k]!);
      }
    }
    if (c.traitDescription) {
      for (const k of ['en', 'zh', 'jp'] as const) {
        if (c.traitDescription[k]) c.traitDescription[k] = cleanRulesText(c.traitDescription[k]!);
      }
    }
  }
}

export function rulesLines(text: string | undefined): string[] {
  if (!text) return [];
  return text
    .split('\n')
    .map((l) => l.replace(/^[·•\s]+/, '').trim())
    .filter(Boolean);
}

// A box worth listing. UNSALE is not a product at all, and `hidden` marks one
// nobody can buy again, such as the Kickstarter Game Pack. Both keep their cards
// and are still named on them; they simply never pad a list of boxes.
export function isListedBox(b: BoxDef): boolean {
  return b.key !== 'UNSALE' && !b.hidden;
}

// Cards we hold no scan for, but whose part the publisher pictures on its own
// card page (obsidianprotocol.net, the `pic` of the card's record). Shown in
// place of the missing scan as a part picture, never dressed up as the card.
// Sources: assets/parts/SOURCES.md. The full gap list:
// Project-Documents/research/box-catalogue/MISSING-CARD-ART.md.
const PART_IMAGES: Record<string, string> = {
  'PDAM-007': 'parts/part-PDAM-007.webp',
  'PDBP-202': 'parts/part-PDBP-202.webp',
  'PDBP-203': 'parts/part-PDBP-203.webp',
  'PDBP-204': 'parts/part-PDBP-204.webp',
  'PDCH-201': 'parts/part-PDCH-201.webp',
  'PDLH-201': 'parts/part-PDLH-201.webp',
  'PDRH-201': 'parts/part-PDRH-201.webp',
  'PDTR-201': 'parts/part-PDTR-201.webp',
  'XPA-62': 'parts/part-XPA-62.webp',
  '070': 'parts/part-070.webp',
  '523': 'parts/part-523.webp',
  '560': 'parts/part-560.webp',
  '524': 'parts/part-524.webp',
};

export function partImageUrl(id: string): string | null {
  const p = PART_IMAGES[id];
  return p ? assetUrl(p) : null;
}

// Cards whose printed image a later list made wrong get the FRAMED copy: the
// same picture with a red border and an OUTDATED / CARD IMAGE band across the
// top (OTTO, 2026-12-01: "use this anywhere the card shows the image"). Every
// page reaches card images through this one function, so the Reference,
// Collection, part picker, tabletop, Pad and squad picture all show it. The
// copies are made by tools/outdated_images.py from the same rule as
// outdatedImageSince; loadData fills the set.
const outdatedImages = new Set<string>();
export function setOutdatedImages(ids: Iterable<string>): void {
  outdatedImages.clear();
  for (const id of ids) outdatedImages.add(id);
}
export function isOutdatedImage(id: string): boolean {
  return outdatedImages.has(id);
}

export function cardImageUrl(id: string): string {
  return assetUrl(`cards/${outdatedImages.has(id) ? 'en-outdated' : 'en'}/${id}.webp`);
}

// The picture as published, without the OUTDATED frame: the Reference's
// "Hide outdated border" button shows it (OTTO, 2026-12-01).
export function originalCardImageUrl(id: string): string {
  return assetUrl(`cards/en/${id}.webp`);
}

// IS THE CARD IMAGE OUT OF DATE? (OTTO, 2026-12-01, after a player report on
// the P7 Warrior: "Card and Photo do not match".) Our card images are the
// publisher's preview export of the cards as first printed, and the changelog
// records every printed thing a later list changed (its 1.02 rows are the
// printed stats the lists have since moved). So the image is out of date when
// the card has any changelog row other than a price (points are never printed
// on a card) or the card being new to a list (nothing printed is wrong then).
// Returns the earliest such revision's id, or null. Temporary: it goes away
// once we draw our own card faces from the current data.
export function outdatedImageSince(log: { versions: { id: string }[]; cards: Record<string, ChangeEntry[]> } | undefined, id: string): string | null {
  const rows = (log?.cards?.[id] ?? []).filter((e) => e.field !== 'score' && e.kind !== 'added');
  if (!rows.length) return null;
  const order = (log?.versions ?? []).map((v) => v.id);
  return rows.map((e) => e.v).sort((a, b) => order.indexOf(a) - order.indexOf(b))[0];
}

const ACTION_ICONS = new Set(['firing', 'melee', 'moving', 'projectile', 'tactic', 'passive', 'swift']);

export function actionIconUrl(type: string | undefined): string | null {
  if (!type) return null;
  const key = type.toLowerCase();
  return ACTION_ICONS.has(key) ? assetUrl(`tokens/tab/icon_${key}.webp`) : null;
}

const STAT_ICONS: Record<string, string> = {
  armor: 'armor',
  structure: 'armor',
  dodge: 'dodge',
  parray: 'parray',
  electronic: 'electronic',
  move: 'swift',
  LV: 'LV',
  swift: 'swift',
  melee: 'melee',
  projectile: 'projectile',
  firing: 'firing',
  moving: 'moving',
  tactic: 'tactic',
};

export function statIconUrl(field: string): string | null {
  const name = STAT_ICONS[field];
  return name ? assetUrl(`tokens/tab/icon_${name}.webp`) : null;
}

// ---------- WHICH ICONS CAN BE MASKED, AND WHY IT MATTERS ----------
//
// Measured off the files, not assumed. Every icon here is RGBA, but the ALPHA
// CHANNEL splits them into two kinds:
//
//   armor, dodge, electronic, parray  ->  alpha fills 97-98% of its own
//       bounding box. The artwork has the printed BOX baked into it, and the
//       glyph is drawn on that box in ink. Masking one paints a solid square,
//       which is exactly what it did: four stat cells showed as blank plates.
//       These are drawn as IMAGES. They need no plate of ours because they
//       already carry the card's own, and they already match the print.
//
//   everything else  ->  alpha is the glyph silhouette (33-65% of its box), so
//       masking gives the shape and it can take any colour at any size.
//
// The measurement that misled an earlier pass: reading the mean luminance of
// the OPAQUE pixels averages the baked plate in with the ink, so a dark glyph
// on a white plate reads as "near-white artwork". Judge the alpha, not the
// colour.
export const PLATED_ICONS = new Set(['armor', 'dodge', 'electronic', 'parray']);

export function statIconIsPlated(field: string): boolean {
  const name = STAT_ICONS[field];
  return !!name && PLATED_ICONS.has(name);
}

export const TOKEN_PRINT: Record<string, string[]> = {
  fci: ['fci-yellow', 'fci-red'],
  fragile: ['fragile-yellow', 'fragile-red'],
  immobilized: ['immobilized-yellow', 'immobilized-red'],
  highlight: ['highlight-yellow', 'highlight-red'],
  lowProfile: ['lowProfile-green', 'lowProfile-red'],
  targetTracer: ['targetTracer-yellow', 'targetTracer-red'],
  // The same printed token as Target Tracer (追击标记); GoF 1.021 names it
  // apart for ZHLA-302 (types.ts, the pursuit StatusDef).
  pursuit: ['targetTracer-yellow', 'targetTracer-red'],
  repaired: ['repaired'],
  // Round tokens: one printed face each. Ammo and Charge are only ever added
  // and removed here, and a spent Interception is drawn dimmed rather than
  // flipped, so the back face — solid black on the real token — is never seen.
  interception: ['interception'],
  ammo: ['ammo'],
  charge: ['charge-green'],
  // Command is the one Round token whose back face IS seen, and often: 4.15
  // issues it to a Drone face-down and flips a Mech's own one face-down when an
  // Action consumes it. The two faces are modelled as two statuses rather than
  // one with a flag, so the strip and the popout draw them without knowing the
  // rule. `command-used` is the front blacked out, which is how the real backs
  // are printed.
  command: ['command'],
  commandUsed: ['command-used'],
};

// The four Stance tokens, the Rectangle that sits on a Mech's base. Not in
// TOKEN_PRINT because a Stance is not a status a unit bears — it is one of four
// exclusive states — so it is looked up directly by name.
export function stancePrintUrl(stance: string): string {
  return tokenPrintUrl(`stance-${stance}`);
}

// The printed background colours, sampled from the token art itself and matching
// the rulebook's token anatomy: colour is DURATION, not identity —
//   green  = indefinite, never auto-transitions
//   yellow = flips to its reverse (red) side at the end of the round
//   red    = removed at the end of the round
// This is why a per-token identity tint is the wrong model to draw with: two
// tokens sharing a colour are telling you they come off at the same time, which
// is the thing a player actually needs to read across a board.
export const TOKEN_DURATION: Record<'green' | 'yellow' | 'red' | 'none', string> = {
  green: '#a8c090',
  yellow: '#fccc18',
  red: '#e43c54',
  // Triangle/round tokens carry no decay at all; Repaired's own printed blue.
  none: '#b4cce4',
};

// Which printed face a token is currently showing. A yellow-side token that has
// been flipped is showing red and comes off at the end of this round, so the
// face IS the rule — reading it is how a player knows what survives the End
// Phase. Returns null when we hold no scan for that token yet.
export function tokenFace(id: string, decay: string | undefined, expiring: boolean): {
  art: string | null;
  colour: string;
} {
  const faces = TOKEN_PRINT[id];
  // A green token never turns: p.97 prints Low Profile's green face only, and
  // FAQ J22 calls it green (audit Phase 6, C5). Its `lowProfile-red` art is a
  // TTS back that no rule uses.
  const side: 'green' | 'yellow' | 'red' | 'none' = decay === 'green' ? 'green' : expiring || decay === 'red' ? 'red' : decay ? 'yellow' : 'none';
  if (!faces) return { art: null, colour: TOKEN_DURATION[side] };
  // A token with a single face (Repaired) shows it whatever the state.
  const want = faces.find((f) => f.endsWith(`-${side}`));
  return { art: want ?? faces[0], colour: TOKEN_DURATION[side] };
}

export function tokenPrintUrl(name: string): string {
  return assetUrl(`tokens/print/${name}.webp`);
}

// The publisher's own quick-reference cards, the ones that come in the box and
// sit beside the board. Kept as a list rather than four loose ids because the
// Rules tab shows them in printed order.
export const HELP_CARDS: { id: string; name: string; note: string }[] = [
  { id: 'game-sequence', name: 'Game Sequence', note: 'The six phases of a round, in order, with what happens in each.' },
  { id: 'action-opportunity', name: 'Action Opportunity', note: 'What a Mech may do when its Timing comes up, and what each Tick buys.' },
  { id: 'common-actions', name: 'Common Actions', note: 'The Actions every Mech has without a Part printing them.' },
  { id: 'action-anatomy', name: 'Anatomy of an Action', note: 'How to read an Action block on a Part Card: type, length, range, keywords.' },
];

export function helpCardUrl(id: string): string {
  return assetUrl(`help/${id}.webp`);
}

export function secondaryImageUrl(id: string): string {
  return assetUrl(`secondary/${id}.webp`);
}

export function missionImageUrl(id: string): string {
  return assetUrl(`missions/${id}.webp`);
}

// The printed card is square and carries its text TWICE, mirrored, so players
// on opposite sides of the table can both read it. The shipped art is the
// upright half only.
// The Battlefield (Layout) Card: the printed map, its terrain legend, and the
// Environment Card allowance in the corner.
// How many Environment Cards this battlefield takes. Rulebook 5.4.1 puts the
// number on the Battlefield Card and nowhere else, and it is 4 on every 12x12
// layout the publisher prints. A custom or scaled map has no card, so it
// inherits that 4 rather than being left uncapped.
export function environmentAllowance(
  data: { terrain: { maps: { id: string; envCards?: number }[] } },
  state: { map?: string },
): number {
  return data.terrain.maps.find((m) => m.id === state.map)?.envCards ?? 4;
}

// The board draws Environment Cards but holds no card data, so it is handed a
// lookup rather than the whole GameData.
export function environmentLookup(
  data: { environments: { cards: { id: string; name: string; text: string }[] } },
): Record<string, { name: string; text: string }> {
  const out: Record<string, { name: string; text: string }> = {};
  for (const c of data.environments.cards) out[c.id] = { name: c.name, text: c.text };
  return out;
}

export function battlefieldCardUrl(id: string): string {
  return assetUrl(`battlefield/${id}.webp`);
}

export function environmentImageUrl(id: string): string {
  return assetUrl(`environments/${id}.webp`);
}

export function tabImageUrl(id: string): string {
  return assetUrl(`tokens/tab/${id}.webp`);
}

export function mechPartUrl(id: string): string {
  return assetUrl(`mech_parts/${id}.webp`);
}

// Parts whose full picture looks wrong stacked on a mech get a build-only
// layer in mech_parts/build/. The Crisis I shield arms (552, 553) reach far out
// to each side, so the built mech shows just the shields beside the torso
// (OTTO, 2026-11-17). The H3-J Chance parts (PD*) came as full-size pictures
// centred on the canvas, so they all piled up in the middle; their build layers
// are scaled, placed by slot and mirrored to face right like the other mechs
// (OTTO, 2026-11-17). The Collaboration backpacks (ZYBP-*) had no mech
// picture at all, so a mech wearing one (MCP7 "Boomerang") showed no backpack;
// theirs are cut from the tab art. Backpacks sit in the top-left corner, clear
// of the arms. Reference and part art keep the full picture.
const BUILD_LAYER = new Set([
  '552', '553',
  'PDCH-201', 'PDTR-201', 'PDBP-202', 'PDBP-203', 'PDBP-204', 'PDLH-201', 'PDRH-201',
  'ZYBP-101', 'ZYBP-102', 'ZYBP-201', 'ZYBP-202', 'ZYBP-301', 'ZYBP-302',
]);
export function mechLayerUrl(id: string): string {
  return BUILD_LAYER.has(id) ? assetUrl(`mech_parts/build/${id}.webp`) : mechPartUrl(id);
}

// THE ONE PLACE A MECH'S PICTURE IS BUILT from its Parts: the image URLs, back
// to front, in mechLayerOrder (types.ts - the left arm is the far arm and goes
// behind, bar the front-mounted exceptions). The board (so the tabletop and the
// Match Centre), the squad panel, the pad and the landing page all draw through
// this, so a change to how a Mech looks lands everywhere at once (OTTO asked
// for exactly that, 2026-09-24). A destroyed arm or backpack drops out of the
// picture, as it does on the table; the core stays, wrecked or not. Empty when
// no Part is fitted, and the caller falls back to the card's tab image.
export function mechArtLayers(mech: MechLoadout, partStates: Partial<Record<string, PartState>> = {}): string[] {
  const out: string[] = [];
  for (const slot of mechLayerOrder(mech)) {
    const id = mech[slot];
    if (!id) continue;
    if (partStates[slot] === 'destroyed' && slot !== 'torso' && slot !== 'chasis') continue;
    out.push(mechLayerUrl(id));
  }
  return out;
}

export function portraitUrl(id: string): string {
  return assetUrl(`tokens/tab/${id}.webp`);
}

// The face a Part is flipped to once it is thrown away (4.17). It is never a
// build choice: it comes with its parent Part and sits under it.
export function isDiscardCard(c: Card): boolean {
  return /\(D\)|（抛弃卡）|抛弃卡/.test(`${c.name.en ?? ''}${c.name.zh ?? ''}`);
}

// The far face of a Part that a RULE flips you onto mid-game rather than one you
// build with: Tether Mode (PDLH-202-T), and any future card written the same
// way. Told apart from a legal build choice by the price, not by the name — the
// White Dwarf prints BOTH its Modes at 72 points, so either is a real squad
// choice, while a face that costs nothing is one you can only arrive at.
//
// Optional-chained where isDiscardCard above is not, deliberately: this one is
// asked about EVERY equipped card after every command, by the Tether sweep, so
// it has to survive a card the bundle handed us without a name.
export function isModeFace(c: Card): boolean {
  return !c.score && /tether mode|cruise mode|\(deployed\)/i.test(c.name?.en ?? '');
}

// A Mode face a TETHER is holding open (PDLH-202-T). The flip back is triggered
// by the Tether ending, so the trigger has to name the state it belongs to: a
// Mode face put on by something else must not come off when a leash is cut.
export function isTetherFace(c: Card): boolean {
  return isModeFace(c) && /tether mode|牵引状态|牽引状態/i.test(`${c.name?.en ?? ''}${c.name?.zh ?? ''}`);
}

// ---------- the two faces of one physical card ----------
//
// `throwIndex` is a ONE-WAY edge: the front face names the back, the back names
// nothing. 62 cards carry one and for 61 of them the far face is a Discard Card,
// so this index is a LOOKUP and never a permission — knowing PDLH-202 and
// PDLH-202-T are the same piece of cardboard says nothing about whether a Mech
// may flip between them. transformFaces() is what answers that, and it asks a
// rule.
//
// Keyed off the card array rather than built into GameData, so the tests that
// assemble their own arrays get the same index without a loader.
const faceIndexCache = new WeakMap<Card[], Map<string, string>>();

function faceIndex(cards: Card[]): Map<string, string> {
  const hit = faceIndexCache.get(cards);
  if (hit) return hit;
  const m = new Map<string, string>();
  // Forward edges first, then the reverse ones the data does not carry, so a
  // printed edge always wins over an inferred one.
  for (const c of cards) if (c.throwIndex && c.throwIndex !== c.id) m.set(c.id, c.throwIndex);
  for (const c of cards) {
    if (c.throwIndex && c.throwIndex !== c.id && !m.has(c.throwIndex)) m.set(c.throwIndex, c.id);
  }
  faceIndexCache.set(cards, m);
  return m;
}

export function faceOf(cards: Card[], id: string): string | undefined {
  return faceIndex(cards).get(id);
}

// Every other face this card may legally BECOME at the table. Two data shapes
// feed it and they say different things:
//   * `transformPartIds` — the White Dwarf's Mode set (287/288), listed on both
//     faces and including the card itself. A whole-set declaration.
//   * `throwIndex` — the "other face" pointer, which only counts as a transform
//     when one of the two faces is a runtime Mode. Taken at face value it would
//     make all 61 Discard Cards transformable, which is 4.17 backwards.
export function transformFaces(data: GameData, c: Card): string[] {
  const out = new Set<string>();
  for (const id of c.transformPartIds ?? []) if (id !== c.id && data.byId.get(id)) out.add(id);
  const other = faceOf(data.cards, c.id);
  const far = other ? data.byId.get(other) : undefined;
  if (far && (isModeFace(far) || isModeFace(c))) out.add(far.id);
  return [...out];
}

// The Discard Card a Part flips to when its handheld equipment is dropped
// (4.17), reached through the same throwIndex pointer transformFaces uses --
// but as its OWN lookup, because transformFaces deliberately EXCLUDES discard
// faces (its comment: taking throwIndex at face value "would make all 61
// Discard Cards transformable, which is 4.17 backwards"). Disarm 缴械 is the
// one rule that flips onto a discard face mid-game, and it needs the pointer
// without widening what a player may transform by hand.
//
// Sits INSIDE the isModeFace..zeroCostReason range on purpose: the commands
// test slices exactly that range, and a helper outside it breaks the slice
// the way immobilizedStop once did.
export function discardFaceOf(data: GameData, c: Card): Card | null {
  const other = faceOf(data.cards, c.id);
  const far = other ? data.byId.get(other) : undefined;
  return far && isDiscardCard(far) ? far : null;
}

export function zeroCostReason(c: Card): string | null {
  if (c.score) return null;
  if (isDiscardCard(c)) return 'discard state of a paid part';
  if (isModeFace(c)) return 'alternate mode of a paid part';
  if (c.category === 'projectile') return 'Low Value Unit: Projectiles cost 0';
  if (c.category === 'drone') return 'Low Value Unit: costs 0, gives no VP';
  return null;
}

export function unitSize(c: Card): 1 | 2 | 3 {
  if (c.type === 'large') return 3;
  if (c.type === 'medium') return 2;
  return 1;
}

// The three deployable barricades. The Supplementary Rules 1.04 (1.2) make
// "Barricade" the one Deployable category for them and the two Containers: they
// stand on the ground, block movement, RECEIVE Protection like any unit, and
// can neither move, be moved, nor be Crushed (all three cards print that). They
// give no Unit Protection (4.5.3 grants it to Large Units only, and unitSize()
// reads these as size 1); they block sight and give Terrain Protection by their
// Height instead, the AS3 walls 3 inches and the Turtle Shell 2 (rules.ts
// barricadeHeight). Beacons are ground Deployables too (isBeacon below).
// Everything else projectile-shaped is Aerial (missiles, grenades, mines).
export const BARRICADE_CARDS = new Set(['PDAM-003', 'PDAM-004', '158']);

export function isBarricade(c: Card): boolean {
  return BARRICADE_CARDS.has(c.id);
}

// The one card in the box that becomes another. The folded SGM-2 "Pholcus"
// Projectile is REPLACED by its Drone form in the Delay Phase of the round it
// lands - not optionally, the FAQ says it must (M18.3) - and if the Grid it
// lands in is occupied it detonates on the spot, ally or not (M18.4). Written
// as a table rather than matched off the card text, because the replacement
// names the target card in Chinese only.
export const UNFOLDS_INTO: Record<string, string> = { '156': '167' };

export function unfoldsInto(c: Card): string | undefined {
  return UNFOLDS_INTO[c.id];
}

// The far side of that table: a unit that has already Unfolded.
export function isUnfolded(c: Card): boolean {
  return Object.values(UNFOLDS_INTO).includes(c.id);
}

// Mines and the one card that only looks like one. A GM-35 carries the printed
// keyword on its own; Pholcus carries the SELF-PROPELLED variant, which is a
// different unit entirely - it never triggers on entry, it unfolds and hunts
// (FAQ M18). The two strings share a suffix, so both tests are exact.
const MINE_KEYWORD = '地雷';
const AUTO_MINE_KEYWORD = '自行地雷';

function keywordSet(c: Card): string[] {
  return (c.keywords ?? []).map((k) => (k.inline ?? k.key ?? k.en ?? '').trim());
}

// A Mine detonates when a GROUND Unit enters its Grid (FAQ M6, GM-35 card).
export function isMine(c: Card): boolean {
  return keywordSet(c).includes(MINE_KEYWORD);
}

// Beacons (信标: MES, the three B3s, the Rumba) stand on the ground. The book's
// own Crush example destroys one (p.47 example 3: "a Beacon that cannot perform
// Movement ... is Destroyed"), the GM-35 card says Ground Units "do not need to
// Crush" a Mine, which only makes sense if Deployables are normally Crushed,
// and FAQ M2/M10 leave Beacons out of the Aerial Missiles. Only a Mine keeps the
// Supplement's "units may be placed above them" (E10). They were modelled as
// Aerial, so a Mech walked through them (ruled 2026-09-25, audit Phase 4, C2).
// While LAUNCHED a Beacon still counts as Aerial at both ends for Interception
// (4.7.2); interceptsOwed reads the launch, not this flag.
const BEACON_KEYWORD = '信标';

export function isBeacon(c: Card): boolean {
  return keywordSet(c).includes(BEACON_KEYWORD);
}

// The folded SGM-2 "Pholcus": a Projectile that becomes a Drone (FAQ M18).
export function isAutoMine(c: Card): boolean {
  return keywordSet(c).includes(AUTO_MINE_KEYWORD);
}

// The square TRANSPARENT base. A Flying Unit may land in a mined Grid and sits
// on top of the Mine without setting it off (FAQ M3/M24) - it is not a Ground
// Unit, which is what a Mine's trigger asks about.
export function isFlyingBase(c: Card): boolean {
  return c.flyingOrElevated === 'flying';
}

// The data's two flight classes follow the printed bases (FAQ E1): 'flying' is
// the square transparent base (Ravens) that crosses terrain but must land on
// open ground, 'elevated' is the round base (Dragonfly, the Bits) that is
// Aerial and may sit on terrain or units. No card carries the literal value
// 'aerial'; testing for it alone grounded all five elevated drones.
export function isAerial(c: Card): boolean {
  if (c.category === 'projectile') return !isBarricade(c) && !isBeacon(c);
  return c.flyingOrElevated === 'elevated' || c.flyingOrElevated === 'aerial';
}
