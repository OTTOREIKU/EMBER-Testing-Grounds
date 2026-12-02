// The pad — a phone-first record sheet for a live, in-person table.
//
// ONE SCREEN AT THE TABLE. The 2026-09-06 study found the old pad was a hub
// with spokes: a room screen with three buttons, and Sheet, Tasks and Add
// squad each ending in Back. This version has no hub. Once a table is open
// the phone shows the table bar (round, both scores, who is here), one strip
// of units for whichever squad the dock points at, and that unit's sheet - and
// a fixed five-item dock along the bottom: Yours, Theirs, Tasks, Find, More.
// Tasks, Find and More are panels that slide OVER the sheet and close back
// onto it; nothing on this page is a page you have to come back from.
//
// WHAT THIS PAGE DELIBERATELY DOES NOT DO: import match.ts. That module has no
// exports and runs side effects the moment it loads - it grabs #mc, builds a
// Relay, a HUD and a board, and boots the whole card database.
//
// It DOES reuse EmberApi and Relay verbatim: both are DOM-free, and the session
// cookie is set on the apex domain at path '/', so a player already signed in
// on the board is already signed in here.
//
// AND IT DRAWS EVERY CARD WITH THE REFERENCE'S OWN RENDERERS. The detail sheet
// here is the reference page's #ref-detail, markup and stylesheet both; the
// tiles in Find are the reference's cardRow tiles; a Part's actions open on
// the sheet through the same actionBlock the reference prints. Nothing on the
// pad restyles a card. If a card looks different here, the bug is here.
import './pad.css';
// The reference page's stylesheet, because the renderers are written for it.
// Safe beside pad.css: its body rules are scoped to `body.ref-body`. Its
// :root tokens match pad.css's except --radius and --radius-sm (6/4 there,
// 8/6 here), so which stylesheet loads last decides those two.
import '../src/reference.css';
// The picker's own chrome and the app dialogs, extracted out of styles.css so
// a phone can open one without downloading 3400 lines of desktop board layout.
import '../src/partpicker.css';
// The attack window's own stylesheet, shared with the board and the Match
// Centre: the pad draws the same window.
import '../src/combat.css';
import { EmberApi, ApiError, type Account, type RegistrationInfo } from '../src/api';
import { Relay, type NetView, type RolledDie } from '../src/net';
import { ammoAvailable, applyRemote, check, gameRunning, heldCommands, readyCommands, rebootWhy, onBeforeApply, onPerformed, onRefused, perform, taskDesignations, type Command } from '../src/commands';
import { glueAfter, idleWorldFor } from '../src/glue';
import { askDesignation, askLinkSupport, askRemoteAccess, askTokenCleanup, designationsFor, activeOpp, continueAllowed, finishIfBothReady, guideAct, guideOnRemote, guidedOn, performButton, startGuided, startIfBothReady, turnHtml, type GuideApi } from './guided';
import { countHits, normaliseSetup, tasksLocked } from '../src/setup';
import { attackActive, attackFinished, attackOnCommand, attackWatching, beginAttack, initAttack, isAttackAction, mountAttack, refreshSplit, sweepView, syncMirror, type TableVerdict } from './attack';
import { registerOffline } from '../src/offline';
import { askTablePool, askTableRoll, askTargetPart } from './tabledice';
import type { RollGroup } from '../src/combat';
import { beginBlastScan, beginElectronic, beginElectronicAll, beginFreeScan, beginTerminal, beginTrace, ewActive, ewWatching, initEw, mountEw, syncContest } from './ew';
import { clearHistory, historyDepth, historyEntries, undoLast, recordSnapshot, snapshotBack, type Snapshot } from '../src/history';
import { labelFor, namesFrom, type LedgerNames } from '../src/ledger';
import { alive, setLocalSeat } from '../src/loop';
import { offerCoordination } from '../src/commandpick';
import { actionIconUrl, BASE_FACTIONS, battlefieldCardUrl, cardName, discardFaceOf, environmentAllowance, environmentImageUrl, FACTION_LABEL, parseGridRef, isDiscardCard, isListedBox, isMine, loadData, mechArtLayers, missionImageUrl, secondaryImageUrl, stancePrintUrl, statIconIsPlated, statIconUrl, tabImageUrl, tokenFace, tokenPrintUrl, traitName, type GameData } from '../src/data';
import { importSquadFile } from '../src/importer';
import { barcodeSvg } from '../src/barcode';
import { deleteMechPreset, isBuiltInPreset, loadMechPresets, saveMechPreset, type MechPreset } from '../src/presets';
import { deleteSquad, isBuiltInSquad, loadoutFaction as loadoutFactionOf, loadoutPoints as loadoutPointsOf, loadSquads, savedSquadPoints as savedSquadPointsOf, saveSquad, type SavedSquad } from '../src/squadstore';
import { openAccount } from '../src/account';
import { installDiagnostics, noteCommand, noteRefusal } from '../src/diagnostics';
import { openBoardReport } from '../src/reportui';
import { bindLibrary, onLibrary } from '../src/library';
import { hiddenBuiltIns, restoreBuiltIns } from '../src/builtins';
import { actionBlock, cardRow, fillPortraits, keywordCard, kwLabel, linkKeywords, rulesSections, rulesTab, sheetHtml as refSheetHtml, sheetLabel as refSheetLabel, traitBlock, useCardData } from '../src/refcards';
import { applyChangelogFilter, decorateSheetHead, drawsAdvanced, holdDetailHeight, noteSheetLeft, revealLog, runSheetClick, runSheetFocus, runSheetInput, runSheetKey, showDetailTab, type SheetKind, type SheetNav } from '../src/refsheet';
import { found, matchCard, matchKeyword, matchMission, matchSecondary, nmCard, nmKeyword, nmMission, nmSecondary, norm } from '../src/refsearch';
import { mountCardImage, mountCardImageCopy, warmAllImagesWhenIdle } from '../src/images';
import { runFirstVisitPreload } from '../src/preload';
import { ICON_GEAR, ICON_ORDER, squadColour } from '../src/icons';
import { BUILD_SLOTS, buildDefaultName, confirmLegalBuild, mechBuilderHtml, openMechSlot, slotPool, type BuildSlot } from '../src/mechbuilder';
import { groupByFaction, openPartPicker } from '../src/partpicker';
import { bindCollection, builtOnlyOn, collectionOn, copiesOf, hasAny, loadCollection, onCollection, remaining, saveCollection, setBuiltOnly, setCollectionOn, shortfalls, type Collection } from '../src/collection';
import { alertDialog, choiceDialog, confirmDialog, openDialog, pickManyDialog, promptDialog } from '../src/dialog';
import { cardFitsSquadFaction, isLaunchedUnit, legalLoadCards, legalSlotCards, squadFactionOf, unitFitsSquad, type SquadUnits } from '../src/buildrules';
import { orderSheetHtml } from './order';
import { checkForUpdates, syncUpdateNotice, watchForUpdates } from '../src/updates';
import { configureNotices, explainOnHold, notify, redrawNotice, speakInPlace, type NoticeKind } from '../src/notices';
import { boxHands, normaliseTasks, taskItemsFor, type TaskState } from '../src/tasks';
import { gameEndsThisRound, lowValueOf, previewScore, vipFallen } from '../src/scoring';
import { tacticFitsPhase, tacticSpec, tacticTargets, tacticUsedRound, tacticWindowWhy, type TacticCtx } from '../src/tactics';
import { coordinationFor, launchableCards, overwatchOf, martyrdomOwed, repairSpec, effectLowProfileCould, interceptorsAgainst, projectileDelivery, loanedParts, formSwitch, transformOffer, fliesToTarget, jumpsToTarget,explosionCamo, detonationBar, detonationPriority, keptWithoutTarget, blastScanState, bitPortOf, bitsToRecover, conditionalGrants, stationaryBonus, explosionScope, linkShockOf, tetheredBy, freehandSlots, linkSupportOf, roundEndLinkAuras, stabiliseAsk, stabiliseRowLabel, STABILISE_KEEP_LABEL, targetStatusGrant, tokenCleanupOf, immediateDetonation, smokePlacement, squadAllegiance, twoHandedUse, volleyFor } from '../src/units';
import { shockWalk } from '../src/turn';
import { gameResult } from '../src/tasks';
import { GameTrack, gameReport, matchKey, squadWiped } from '../src/gamelog';
import { isSilentAction, actionSilenceDenier, auraReach, auraEffectsOf, auraActionOf, auraCanReach, auraReachable, inAuraReach, aurasAtRoll, type AuraAtRoll, actionRange, manifestationRange, targetStatusTargets, activatesCamo, hasHighlight, electronicAll, electronicAllTargets, electronicTargetWhy, isScanAction, scannable, actionPartWhy, autoParryValue, cruising, chargeChoices, chargeableSlots, electronicDash, electronicValue, guidedActions, initiativeFor, interceptCapacity, interceptOwedAt, isCarrier, isDeployable, isElectronicAttack, maneuverRange, maxLink, migrateState, parryParts, ownCards, pilotCard, structureOf, tokenCards, discardSlots, commonActionStop, commonPartKey } from '../src/units';
import { canManeuver, canPerform, costOf, lengthOf, LENGTH_NAME, markAction, markExtra, markManeuver, spendAction, spendManeuver, tickBarState, timingOf } from '../src/ticks';
import { actionIdleWhy, cardFitsSquad, extrasFor, factionProblems, squadPoints, startOpts } from '../src/units';
import { tickBar, type CapsuleShort } from '../src/glyphs';
import { newOpportunity, newScriptState, PHASES, SCALES, statusCount, statusesFor, statusStacks, STATUSES, TIMINGS, tokenFaces } from '../src/types';
import type { Card, CardAction, DieColor, GameState, ImportedSquad, MechLoadout, Opportunity, PartSlot, PartState, Side, Stance, Token } from '../src/types';
import { syncSeason, tableSeason } from '../src/season';
import { handCommand, handCount, handIds, saltFor } from '../src/tactichand';
import { actionGroupOf, rangeMeta, seasonShort } from './padbits';
import { setupWindowHtml, type SetupExtras } from './setupwin';

const root = document.getElementById('pad-root')!;
const api = new EmberApi();

// THE PAD HOLDS A REAL GameState.
//
// It has no board and never draws a coordinate, but the command layer is the
// whole point of reusing this engine: `importSquad` here is the same command,
// checked by the same check(), that the tabletop sends. Inventing a lighter
// shape would mean re-implementing validation the engine already does, and it
// would stop the pad ever syncing with a board client.
//
// Units are parked wherever the engine puts them and their col/row is never
// read. Do NOT try to strip those fields: the wire format, the fingerprint and
// migrateState all assume a Token has them.
function freshTable(): GameState {
  return {
    v: 3,
    map: '',
    tokens: [],
    nextUid: 1,
    round: { n: 1, phase: 0, firstPlayer: 's1' },
    commandTokens: { s1: 0, s2: 0 },
    markers: [],
    smoke: [],
    removedTerrain: [],
    tactics: { s1: [], s2: [] },
    tacticsPlayed: { s1: [], s2: [] },
    // A record sheet beside a physical game: the engine leaves everything that
    // reads a position to the table.
    noBoard: true,
  };
}

let table: GameState = freshTable();

// A NEW table starts empty, and something has to say so.
//
// `table` is module state and the relay never clears it: leaving a room and
// opening another one carried the previous table's units into it. Called from
// the places a player changes tables, rather than from onChange - a reconnect
// to the SAME room also fires onChange, and resetting there would wipe the
// host's board before it could republish it.
function resetTable(): void {
  table = freshTable();
  picks.s1 = null;
  picks.s2 = null;
  resetSheetViews();
  side = null;
  panel = null;
  targetFor = null;
  declaring = null;
  looks = [];
  // The ledger belongs to the table that made it. Undoing into a game that is
  // no longer on the screen would restore a board nobody is playing.
  clearHistory();
}
let data: GameData | null = null;
// The other phone's board, when it arrived before the card data (onCheckpoint).
let waitingBoard: unknown = null;
let dataError: string | null = null;

// A snapshot read back in, MIGRATED the way the Match Centre migrates its
// checkpoints, so a table saved on last month's build reloads with this
// month's fields - with one correction. migrateState always normalises a
// `script`, and a script is the GUIDED game: with one present, advancePhase
// demands the designation loop be finished and both players ready, which a
// record sheet with no board can never satisfy. That is exactly what stopped
// two playtesters at "Both players press Continue". A table that arrived
// without a script stays without one; a table opened from the board keeps its.
function migrated(raw: unknown): GameState | null {
  const m = data ? migrateState(raw, data) : null;
  if (!m) return null;
  const had = !!raw && typeof raw === 'object' && !!(raw as { script?: unknown }).script;
  if (!had) m.script = undefined;
  // A checkpoint written by an earlier pad build can carry a script that was
  // never anything but the normaliser's blank: nobody designated, nobody
  // passed, no round was ever scripted. That blank is the fabricated one, so
  // it goes too - which is what lets a table already open when this shipped
  // turn its phase without reloading.
  else if (m.script && JSON.stringify(m.script) === JSON.stringify(newScriptState(m.round.firstPlayer))) m.script = undefined;
  return m;
}

const relay = new Relay(api.base, {
  onRolled: () => {},
  // The other phone's commands land on the shared table. applyRemote is the
  // same door the board uses, so a squad imported over there appears here -
  // and an edit to one of OUR units, or to the score, is announced, because
  // the player holding this phone may be looking at a different sheet.
  onCommand: (cmd) => {
    if (!data) return;
    const landed = applyRemote(data, table, cmd as Command).ok;
    glueAfter(data, table, cmd as Command);
    attackOnCommand(cmd as Command);
    if (landed) trackAfter();
    if (!catchingUp) {
      if (landed) toastRemote(cmd as Command);
      guideOnRemote(guide, cmd as Command);
      // The other player's Continue may have completed the pair - for the
      // phase turn, for starting a guided game, or for ending deployment.
      if ((cmd as Command).kind === 'setReady') {
        if (wantsGuided() && !guidedOn(table)) startIfBothReady(guide);
        else if (guidedOn(table)) { finishIfBothReady(guide); maybeAdvance(); }
        else maybeAdvance();
      }
      // The other phone turned the round: this phone's Valkyries ask about
      // Appease, as afterAdvance does for the phone that turned it.
      if ((cmd as Command).kind === 'advancePhase' && table.round.phase === 0 && !gameOver()) void askAppease();
    }
    render();
    queueMartyrs();
  },
  // A late joiner is handed the whole table. It arrives as `unknown` because
  // net.ts refuses to care what a board is - and it is MIGRATED, exactly as the
  // Match Centre migrates its checkpoints: a raw cast silently drops any field
  // migrateState knows about that the sender's build did not.
  // A board that will not migrate is never drawn raw: its fields are only
  // trusted once migrateState has checked them. Before the card data has loaded
  // it waits for it; a board no build can read is dropped.
  onCheckpoint: (s) => {
    const m = migrated(s);
    if (m) {
      // An arriving board carries no Timing Dial for a squad that has not
      // revealed (net.ts strips them), so this phone's own would be blanked.
      // They are its secret until the reveal, and go back on as the board
      // page puts its own back.
      const seat = view.seat;
      if (seat && !table.script?.revealed.includes(seat)) {
        for (const t of table.tokens) {
          if (t.side !== seat || t.timing === undefined) continue;
          const u = m.tokens.find((x) => x.uid === t.uid);
          if (u) u.timing = t.timing;
        }
      }
      table = m;
    } else if (!data) waitingBoard = s;
    render();
  },
  onCatchUp: (active) => {
    catchingUp = active;
    if (!active) render();
  },
  onClosed: () => {
    if (closedRoom) forgetRoom(closedRoom);
    // The relay has already put the lobby on screen by the time this runs, so
    // the lobby's own line says it: the notice line lives on the table only.
    error = 'The other player closed the table.';
    render();
  },
  // The host republishes the table when the server has dropped its history.
  onNeedCheckpoint: () => relay.publishCheckpoint(),
  onChange: (v) => {
    view = v;
    // WITHOUT THIS, perform() IS NOT STRICT.
    //
    // `strict` is `!!state.script?.strict || !!getLocalSeat()`, so a pad that
    // never named its seat APPLIED commands its own check() had refused and
    // then published them. It also seat-stamps attributed commands, which is
    // what stops a guest's table command being silently dropped by the server.
    setLocalSeat(v.room ? v.seat : null);
    // Every change while seated refreshes the row on the lobby, so the hour
    // the relay allows is counted from the last time we were actually there.
    if (v.room) {
      closedRoom = v.room.id;
      rememberRoom();
      if (setupPending && v.host) {
        setupPending = false;
        panel = 'setup';
      }
    }
    // A relay failure that is really an expired session looks EXACTLY like a
    // dropped connection: the upgrade is answered 401, the browser cannot tell
    // the difference, and net.ts retries forever saying "Connection lost". So
    // when it keeps failing, ask the API who we are.
    if (v.status === 'offline' && account) void recheckSession();
    render();
  },
  snapshot: () => table,
});

// Everything performed here mirrors, exactly as on the board and in the Match
// Centre. This REPLACES publishing by hand at the call site.
onPerformed((cmd) => relay.publish(cmd));

// The errors a problem report carries, caught as the board pages catch them.
installDiagnostics(window);

// The ledger's name resolver. Built once and cached because labelFor is called
// for EVERY command and must not rescan the card list each time - and the sheet
// borrows it to name an Ammo pool by the Action that spends it.
let ledgerNames: LedgerNames | undefined;
function names(): LedgerNames | undefined {
  if (!ledgerNames && data) ledgerNames = namesFrom(data);
  return ledgerNames;
}

// The undo ledger. onBeforeApply fires for the other player's commands too, so
// the history holds the whole table's story rather than half of it.
onBeforeApply((s, cmd) => {
  // What is being applied, for a problem report's errors (src/diagnostics.ts).
  noteCommand(cmd.kind);
  const meta = labelFor(cmd, s, names());
  recordSnapshot(s, cmd.kind, { human: meta.label, seat: meta.seat, role: meta.role });
});

// A strict refusal is the engine teaching a rule, which is the whole point of
// this app - so it is shown, never swallowed. And kept for a report.
onRefused((why) => {
  noteRefusal(why);
  refuse(why);
});

// 'collection' is the lobby's own page for the player's collection, the same
// panel the table's More opens, reachable before any game so a shelf can be
// set up ahead of sitting down with someone.
type Screen = 'signin' | 'register' | 'lobby' | 'collection' | 'table';
// The panels that slide over the sheet. Null is the resting state: the sheet.
type Panel = 'tasks' | 'find' | 'more' | 'build' | 'setup' | 'gsetup' | 'target' | 'combat' | 'inventory' | 'aura' | null;
type FindScope = 'all' | 'table' | 'parts' | 'units' | 'pilots' | 'tactics' | 'keywords' | 'tasks' | 'rules';

let account: Account | null = null;
let view: NetView = relay.state;
// The last room this pad sat in, so a `closed` from the server - which arrives
// after the view has already lost the room - can name what to forget.
let closedRoom: string | null = null;
let screen: Screen = 'signin';
let busy = false;
let error: string | null = null;
let recheckAt = 0;
let catchingUp = false;
// Which squad the strip is showing. Null means your own, which is what the
// Yours dock item sets; Theirs sets the other seat. Kept as a side rather than
// a dock label so a seat change on reconnect cannot leave it pointing at the
// wrong squad.
let side: Side | null = null;
// Which unit the sheet is showing. A uid rather than an index: units arrive and
// leave, and an index would quietly slide onto a different Mech.
// The unit each side's sheet is on. Two on a wide screen, one at a time on
// a phone, and a side remembers its own pick when the other is looked at.
const picks: Record<Side, number | null> = { s1: null, s2: null };
// Which Part row is open on the sheet, showing its Actions. One at a time: the
// sheet is a list, and two open rows push the tokens off the screen.
// WHAT IS OPEN ON A SHEET BELONGS TO THAT SHEET. These were single values, so
// folding the Actions on P1 folded them on P2, and on a wide screen opening one
// player's Torso opened the other's (OTTO, 2026-09-21). One record per side:
// `drawSide` is the sheet being drawn, `actSide` the sheet a tap came from.
interface SheetView { slot: string | null; action: string | null; tokPick: boolean; tokManage: string | null; acts: boolean }
let drawSide: Side = 's1';
let actSide: Side = 's1';
// Which action in the unit's action list is open, by action id.
let panel: Panel = null;
// The host is shown the table setup once, when the room comes up.
let setupPending = false;
// Which picker the Tasks panel has open, if any.
let picking: 'main' | 'secondary' | 'environment' | null = null;
// Whose Secondary the picker is choosing. Only ever the other squad's solo,
// where one phone keeps both.
let pickFor: Side = 's1';
// The Secondary picker was opened from the Guided strip, so a pick goes back
// to the game instead of staying on Tasks.
let pickFromGuide = false;
// Whether the token picker is open. A flag rather than a <details>: the sheet
// redraws on every relay change, and an open <details> would snap shut.
// The worn token being inspected, if any. Tapping a worn token opens the
// token's own rule text with the Remove a deliberate second tap.
// The search. `q` lives here and not in the input, so a redraw mid-word keeps
// what was typed; the input is only ever written back from it.
// `rules`: the Rules scope's own filter, the Reference's (refcards.ts rulesTab).
const find: { q: string; scope: FindScope; rules?: string } = { q: '', scope: 'all' };
// The Collection panel's search for a card to record built pieces of.
let invSearch = '';

// SOLO. A player at a table on their own, or one keeping the sheet for both
// squads because only one of them has a phone out. Same screen, with the two
// constraints of a SHARED table lifted: the server refuses a command sent as
// the other squad, so in a room you may only touch your own units; solo has
// no server, so the player keeps the whole table's sheet and the table is
// kept on this phone.
let solo = false;
// Which squad a squad is being added to. Only meaningful solo: in a room a
// squad can only ever be your own.
let squadSide: Side = 's1';

// A squad sent from My Collection's "Use in Pad" (/pad/?squad=id). It joins
// the first table this page opens - straight away if one is already open,
// otherwise once the player starts or joins one - and only once. The address
// is cleaned at once, so a reload does not bring it twice.
let handedSquad: string | null = new URLSearchParams(location.search).get('squad');
if (handedSquad) history.replaceState(null, '', location.pathname + location.hash);

function applyHandedSquad(): void {
  const id = handedSquad;
  handedSquad = null;
  const sq = id ? loadSquads().find((s) => s.id === id) : undefined;
  if (!sq || !data) return;
  if (sendSquad(sq.name, sq.mechs, sq.drones)) {
    // The hand comes with the squad (5.4), as the saved-squads row does it.
    if (sq.tactics?.length) {
      const seat = solo ? squadSide : mySeat();
      const merged = [...new Set([...handOf(seat), ...sq.tactics.filter((t) => data!.byId.get(t))])];
      sendHand(seat, merged);
    }
    toast(`${sq.name} added from My Collection.`);
  }
  render();
}

const SOLO_KEY = 'ember.pad.solo';
const GAMES_KEY = 'ember.pad.games';
const ROOMS_KEY = 'ember.pad.rooms';
const NOTES_KEY = 'ember.pad.notes';
const RECENT_KEY = 'ember.pad.recent';
const ACTS_KEY = 'ember.pad.acts';
const FOLDS_KEY = 'ember.pad.folds';
// The More panel's folds (saved units, saved squads), closed until opened and
// remembered on this phone.
let folds: Record<string, boolean> = (() => { try { return JSON.parse(stored(FOLDS_KEY) ?? '{}') as Record<string, boolean>; } catch { return {}; } })();
function foldOpen(key: string): boolean { return !!folds[key]; }
// The sheet's Actions fold, remembered on this phone; open until closed.
// The Actions fold, per side. The old single 'open' / 'closed' still reads, as
// both sides' starting state.
const sheetView: Record<Side, SheetView> = (() => {
  const raw = stored(ACTS_KEY);
  let acts: Partial<Record<Side, boolean>> = {};
  if (raw === 'closed') acts = { s1: false, s2: false };
  else if (raw && raw !== 'open') { try { acts = JSON.parse(raw) as Partial<Record<Side, boolean>>; } catch { acts = {}; } }
  const mk = (side: Side): SheetView => ({ slot: null, action: null, tokPick: false, tokManage: null, acts: acts[side] !== false });
  return { s1: mk('s1'), s2: mk('s2') };
})();
function resetSheetViews(): void {
  for (const v of [sheetView.s1, sheetView.s2]) { v.slot = null; v.action = null; v.tokPick = false; v.tokManage = null; }
}
// The server reaps an idle room after an hour, so a code older than that is a
// code for a table that is not there. Same window the Match Centre uses.
const ROOM_WINDOW_MS = 60 * 60 * 1000;
// A Black Box nobody this pad records for could carry (boxTakers).
const NO_BOX_TAKER = 'No unit you record for has a free Freehand Part to carry it (5.3.1).';

// localStorage can throw outright in a private window, so every touch of it
// is guarded, and a phone with site data blocked tracks for this session only.
function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, v: string | null): void {
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, v);
  } catch {
    // Kept in memory for the session, which is better than refusing.
  }
}

// SAVED GAMES. A solo game is a record on this phone that a player can leave
// and come back to, the way a room is a record on the server: more than one
// game in a day, each kept until it is deleted. The earlier single slot is
// carried into the list the first time it is read.
type SavedGame = { id: string; name: string; at: number; table: GameState };
let soloId: string | null = null;

function readJson<T>(key: string): T | null {
  try {
    const raw = stored(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function savedGames(): SavedGame[] {
  const list = readJson<unknown>(GAMES_KEY);
  const games = Array.isArray(list)
    ? list.filter((g): g is SavedGame => !!g && typeof g.id === 'string' && typeof g.at === 'number' && !!g.table && typeof g.table === 'object')
    : [];
  const old = readJson<GameState>(SOLO_KEY);
  if (old && typeof old === 'object' && !games.length) {
    games.push({ id: `g${Date.now().toString(36)}`, name: 'Tracked game', at: Date.now(), table: old });
    store(GAMES_KEY, JSON.stringify(games));
    store(SOLO_KEY, null);
  }
  return games;
}

function writeGames(games: SavedGame[]): void {
  store(GAMES_KEY, JSON.stringify(games.slice(0, 30)));
}

// What a saved game is called in the list: the two squads, or the round it
// reached, or simply that it is empty. Recomputed on every save so a squad
// added later names the game.
function gameName(): string {
  const me = mySeat();
  const mine = unitsOf(me).map((t) => t.label);
  const theirs = unitsOf(otherSeat()).map((t) => t.label);
  if (!mine.length && !theirs.length) return 'Empty table';
  const side = (u: string[]) => (u.length ? (u.length > 2 ? `${u[0]} +${u.length - 1}` : u.join(', ')) : 'nobody');
  return `${side(mine)} vs ${side(theirs)}`;
}

function saveSolo(): void {
  if (!solo || !soloId) return;
  const games = savedGames().filter((g) => g.id !== soloId);
  games.unshift({ id: soloId, name: gameName(), at: Date.now(), table });
  writeGames(games);
}

function deleteGame(id: string): void {
  writeGames(savedGames().filter((g) => g.id !== id));
}

// THE TABLES RECENTLY SAT AT. The relay keeps a room open for an hour after
// its last activity and lets a player back in by code, so leaving a table is
// not closing it: the code is kept here and offered on the lobby until the
// hour is up, unless the host closes the table or the row is dismissed.
type RecentRoom = { id: string; at: number; host: boolean; with: string | null };

function recentRooms(): RecentRoom[] {
  const list = readJson<unknown>(ROOMS_KEY);
  const rooms = Array.isArray(list)
    ? list.filter((r): r is RecentRoom => !!r && typeof r.id === 'string' && typeof r.at === 'number')
    : [];
  return rooms.filter((r) => Date.now() - r.at < ROOM_WINDOW_MS);
}

function rememberRoom(): void {
  const room = view.room;
  if (!room) return;
  const other = room.seats[otherSeat()];
  const rooms = recentRooms().filter((r) => r.id !== room.id);
  rooms.unshift({ id: room.id, at: Date.now(), host: view.host, with: other ?? null });
  store(ROOMS_KEY, JSON.stringify(rooms.slice(0, 10)));
}

function forgetRoom(id: string): void {
  store(ROOMS_KEY, JSON.stringify(recentRooms().filter((r) => r.id !== id)));
}

function ago(at: number): string {
  const m = Math.max(0, Math.round((Date.now() - at) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(at).toLocaleDateString();
}

// THE ONE THING ON THIS PAGE THAT NEVER TRAVELS. A scratch list per player. It
// is not a command, it is not in GameState, and it is not sent.
let notes = stored(NOTES_KEY) ?? '';

// What was opened from Find lately, so the empty search is already useful.
type Recent = { kind: 'card' | 'keyword'; key: string };
let recents: Recent[] = (() => {
  try {
    const raw = stored(RECENT_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? list.filter((r): r is Recent => !!r && (r.kind === 'card' || r.kind === 'keyword') && typeof r.key === 'string') : [];
  } catch {
    return [];
  }
})();

function remember(r: Recent): void {
  recents = [r, ...recents.filter((x) => !(x.kind === r.kind && x.key === r.key))].slice(0, 8);
  store(RECENT_KEY, JSON.stringify(recents));
}

// WHAT HAS BEEN TYPED LIVES HERE, NOT IN THE DOM. Every field mirrors itself in
// on `input` and is written back out as a `value` attribute, so a redraw is
// never destructive, whatever causes it.
const form = { user: '', pass: '', ruser: '', rpass: '', code: '', join: '' };
// Whether the door is open and whether it wants a code, read from the server
// at startup. The server enforces it regardless; this only shapes the form.
let reg: RegistrationInfo | null = null;

async function recheckSession(): Promise<void> {
  const now = Date.now();
  if (now - recheckAt < 15000) return;
  recheckAt = now;
  const who = await api.refresh();
  if (!who && account) {
    account = null;
    screen = 'signin';
    error = 'Your session ended. Sign in again to get back to the table.';
    relay.leave();
    render();
  }
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

// ---------- the screens before a table ----------

// The landing page's status line sits between the top brackets; the right end
// says whether this phone is talking to the server. The wordmark carries the
// username once signed in, and nothing else.
function head(): string {
  const link = !navigator.onLine ? 'OFFLINE' : account ? 'LINK <b>OK</b>' : 'LOCAL';
  return `<div class="pad-sysline"><span class="pad-sysline-l"><a class="ui-home" href="../"><b>‹</b>EMBER</a>PAD // TG-02</span><span>${link}</span></div>
  <div class="pad-head">
    <span class="pad-mark">Ember Pad</span>
    ${account ? `<span class="pad-sub">${esc(account.username)}</span>` : ''}
  </div>`;
}

function errHtml(): string {
  return error ? `<p class="pad-err">${esc(error)}</p>` : '';
}

function signinHtml(): string {
  return `${head()}
    <div class="pad-card">
      <h1 class="pad-h">Sign in</h1>
      ${errHtml()}
      <label class="pad-field">
        <span class="pad-label">Username</span>
        <input class="pad-input" id="pad-user" value="${esc(form.user)}" autocomplete="username" autocapitalize="none" autocorrect="off" />
      </label>
      <label class="pad-field">
        <span class="pad-label">Password</span>
        <input class="pad-input" id="pad-pass" type="password" autocomplete="current-password" />
      </label>
      <button class="pad-btn primary" data-act="signin"${busy ? ' disabled' : ''}>${busy ? 'Signing in…' : 'Sign in'}</button>
      <button class="pad-link" data-act="to-register">I need an account</button>
      <div class="pad-or">or without an account</div>
      <button class="pad-btn" data-act="solo">Offline Game</button>
    </div>
    ${lobbyLists()}`;
}

function registerHtml(): string {
  const closed = reg?.mode === 'closed';
  const inviteNeeded = reg?.inviteRequired ?? true;
  if (closed) {
    return `${head()}
    <div class="pad-card">
      <h1 class="pad-h">Create an account</h1>
      <p class="pad-lead">New accounts are closed at the moment.</p>
      <button class="pad-link" data-act="to-signin">I already have one</button>
    </div>`;
  }
  return `${head()}
    <div class="pad-card">
      <h1 class="pad-h">Create an account</h1>
      ${errHtml()}
      <label class="pad-field">
        <span class="pad-label">Username</span>
        <input class="pad-input" id="pad-ruser" value="${esc(form.ruser)}" autocomplete="username" autocapitalize="none" autocorrect="off" />
      </label>
      <label class="pad-field">
        <span class="pad-label">Password</span>
        <input class="pad-input" id="pad-rpass" type="password" autocomplete="new-password" />
      </label>
      ${inviteNeeded ? `<label class="pad-field">
        <span class="pad-label">Invite code</span>
        <input class="pad-input code" id="pad-code" value="${esc(form.code)}" autocapitalize="characters" autocorrect="off" spellcheck="false" />
      </label>` : ''}
      <button class="pad-btn primary" data-act="register"${busy ? ' disabled' : ''}>${busy ? 'Creating…' : 'Create account'}</button>
      <button class="pad-link" data-act="to-signin">I already have one</button>
    </div>`;
}

// The collection as a door screen: the table's panel inside a lobby card.
function collectionHtml(): string {
  return `${head()}
    <div class="pad-card pad-card-panel">
      ${data ? inventoryPanel() : `<div class="pad-panel-in">${panelHead('Collection')}<p class="pad-status">Loading the card database…</p></div>`}
    </div>`;
}

function lobbyHtml(): string {
  const connecting = view.status === 'connecting';
  return `${head()}
    <div class="pad-card">
      <h1 class="pad-h">At the table</h1>
      ${errHtml()}
      <button class="pad-btn primary" data-act="host"${busy || connecting ? ' disabled' : ''}>Open a table</button>
      <div class="pad-or">or join one</div>
      <label class="pad-field">
        <span class="pad-label">Table code</span>
        <input class="pad-input code" id="pad-join-code" value="${esc(form.join)}"
               autocapitalize="characters" autocorrect="off" spellcheck="false" inputmode="text" maxlength="7" />
      </label>
      <button class="pad-btn" data-act="join"${busy || connecting ? ' disabled' : ''}>Join table</button>
      ${connecting ? '<p class="pad-status">Connecting…</p>' : ''}

      <div class="pad-or">or on your own</div>
      <button class="pad-btn" data-act="solo">Track a new game</button>

      <div class="pad-or">before you play</div>
      <button class="pad-btn" data-act="open-collection">My collection</button>
    </div>
    ${lobbyLists()}
    <div class="pad-foot">
      <button class="pad-btn" data-act="account">Account</button>
    </div>`;
}

// The tables to go back to: rooms the relay still holds, and games kept on
// this phone. A row opens it; the small cross forgets it - a room is only
// forgotten here, a game is deleted, and the confirm says which.
function lobbyLists(): string {
  const rooms = account ? recentRooms() : [];
  const games = savedGames();
  if (!rooms.length && !games.length) return '';
  const roomRows = rooms.map((r) => `<div class="pad-seat pad-resume">
      <button class="pad-resume-b" data-act="rejoin" data-id="${esc(r.id)}">
        <span class="pad-seat-name mono">${esc(r.id)}</span>
        <span class="pad-seat-sub">${r.with ? `with ${esc(r.with)}` : 'waiting for a player'} · ${r.host ? 'yours' : 'joined'} · ${ago(r.at)}</span>
      </button>
      <span class="ui-go" aria-hidden="true">›</span>
      <button class="ui-x" data-act="room-x" data-id="${esc(r.id)}" aria-label="Forget this table">✕</button>
    </div>`).join('');
  const gameRows = games.map((g) => `<div class="pad-seat pad-resume">
      <button class="pad-resume-b" data-act="resume" data-id="${esc(g.id)}">
        <span class="pad-seat-name">${esc(g.name)}</span>
        <span class="pad-seat-sub">Round ${Number(g.table.round?.n ?? 1) || 1} · ${ago(g.at)}</span>
      </button>
      <span class="ui-go" aria-hidden="true">›</span>
      <button class="ui-x" data-act="game-x" data-id="${esc(g.id)}" aria-label="Delete this game">✕</button>
    </div>`).join('');
  return `<div class="pad-card">
      ${rooms.length ? `<p class="pad-label pad-sec" style="margin-top:0">Recent tables</p>${roomRows}` : ''}
      ${games.length ? `<p class="pad-label pad-sec"${rooms.length ? '' : ' style="margin-top:0"'}>Saved games</p>${gameRows}` : ''}
    </div>`;
}

// ---------- who is who ----------

function mySeat(): Side {
  return (view.seat ?? 's1') as Side;
}

function otherSeat(): Side {
  return mySeat() === 's1' ? 's2' : 's1';
}

// The squad the strip and sheet are showing.
function shownSide(): Side {
  return side ?? mySeat();
}

// Whether this pad may record for a unit at all. In a room that is your own
// squad and nothing else - check() refuses another squad's unit and the server
// refuses another squad's seat. Solo has neither, so everything on the table is
// yours to keep.
function canCommand(t: Token): boolean {
  return solo || t.side === mySeat();
}

function unitsOf(s: Side): Token[] {
  return table.tokens.filter((t) => t.side === s);
}

// ---------- the destroyed ----------
//
// A destroyed unit stays on the strip for the rest of the round it died in
// (its records are still being written), then leaves it at the round turn -
// the End Phase's own Remove Units step (3.7.1). It stays in the state and is
// listed under More. The round it was first seen dead is remembered here, on
// this phone: a reload shows every dead unit for the round it reloads in.
const deadSince = new Map<number, number>();

function isDead(u: Token): boolean {
  return (u.partStates[u.kind === 'mech' ? 'torso' : 'main'] ?? 'intact') === 'destroyed';
}

function noteDead(): void {
  for (const u of table.tokens) {
    if (isDead(u)) { if (!deadSince.has(u.uid)) deadSince.set(u.uid, table.round.n); }
    else deadSince.delete(u.uid);
  }
}

// Off the strip: dead since an earlier round.
function swept(u: Token): boolean {
  return isDead(u) && (deadSince.get(u.uid) ?? table.round.n) < table.round.n;
}

function stripUnits(s: Side): Token[] {
  return unitsOf(s).filter((u) => !swept(u));
}

// Same card, same side: a volley reads as one chip until it is opened. A
// group holding the unit on the sheet opens by itself - and stays open
// against the head, which is what made a launched volley look stuck: every
// tap toggled openGroup while the member on the sheet forced it open again.
// closedGroup is the player's "no": it beats the member rule until the next
// selection.
let openGroup: string | null = null;
let closedGroup: string | null = null;

function groupKey(u: Token): string | null {
  return u.kind === 'mech' ? null : `${u.side}:${u.cardId}`;
}

// The unit header's three options, opened from its gear (the 'unit-menu' act).

function renameUnit(t: Token): void {
  void (async () => {
    const next = await promptDialog({
      title: `Rename ${t.label}`,
      value: t.label,
      confirmLabel: 'Rename',
    });
    if (next === null) return;
    // NOT tidyUnitLabel: that strips the colour a squad file prefixes its
    // units with, and a callsign a player typed is theirs as typed - a
    // playtest's "Blue Two" came back as "Two". Whitespace only.
    const label = next.replace(/\s+/g, ' ').trim().slice(0, 40);
    if (label && label !== t.label) send({ kind: 'renameUnit', seat: t.side, uid: t.uid, label });
  })();
}

function saveBuild(t: Token): void {
  if (t.kind !== 'mech') return;
  void promptDialog({
    title: 'Save this build',
    body: 'The Mech\'s Parts and Pilot, as a saved unit. Reusing a name overwrites it.',
    value: t.label,
    placeholder: 'Build name',
    confirmLabel: 'Save',
  }).then((name) => {
    if (!name) return;
    saveMechPreset(name, t.mech ?? {}, Date.now());
    toast(`Build "${name.trim()}" saved.`);
    render();
  });
}

function removeUnit(t: Token): void {
  void (async () => {
    const ok = await choiceDialog({
      title: `Remove ${t.label}?`,
      body: 'It leaves the table and its records with it.',
      choices: [{ id: 'yes', label: 'Remove', primary: true }, { id: 'no', label: 'Keep it', cancel: true }],
      stacked: true,
    });
    if (ok !== 'yes') return;
    if (send({ kind: 'despawn', seat: t.side, uid: t.uid, targetUid: t.uid })) { picks[t.side] = null; render(); }
  })();
}

// Stabilize System (6.1), asked the same way on every page (units.ts
// stabiliseAsk): every Square or Hexagon Token worn, face included, since
// either face may go; keeping them all when a Link is missing (FAQ J4, J8);
// and a Cancel that cancels. It used to ask only when two kinds were worn and
// otherwise take the one Token without a word, it was the sheet's Link +
// (which is now a plain Recover), and a tap outside the question still
// Stabilized. `pay`: the Guided Common Action's performAction, sent only once
// the player has answered; what follows chains to it for Undo.
function stabilise(t: Token, pay?: () => boolean): void {
  if (!data) return;
  const ask = stabiliseAsk(data, t);
  void (async () => {
    let cmd: Command = { kind: 'stabilise', seat: t.side, uid: t.uid, keepTokens: true };
    let label: string | null = null;
    if (ask.picks.length) {
      const pick = await choiceDialog({
        title: 'Stabilize System',
        body: ask.body,
        choices: [
          ...ask.picks.map((p) => ({ id: p.id, label: stabiliseRowLabel(p) })),
          ...(ask.keep ? [{ id: '__keep', label: STABILISE_KEEP_LABEL }] : []),
          { id: '__cancel', label: 'Cancel', cancel: true },
        ],
        stacked: true,
      });
      if (pick === null || pick === '__cancel') return;
      const p = ask.picks.find((x) => x.id === pick);
      if (p) {
        cmd = { kind: 'stabilise', seat: t.side, uid: t.uid, statusId: p.statusId, ...(p.face ? { face: p.face } : {}) };
        label = p.label;
      }
    }
    // Judged before anything is paid, so a refusal costs nothing.
    const v = check(data!, table, cmd);
    if (!v.ok) {
      refuse(v.why);
      return;
    }
    if (pay && !pay()) return;
    if (send({ ...cmd, ...(pay ? { chain: 'join' as const } : {}) })) {
      toast(label ? `Stabilize System: ${label} removed${ask.keep ? `, Link ${t.link ?? 0}` : ''}.` : `Stabilize System: Link ${t.link ?? 0}.`);
    }
  })();
}

// Strengthen Link, a Link Beacon and System Cleanup on a Freeform table, which
// pays no Ticks: the same questions the Guided router asks (guided.ts).
async function linkSupportFrom(by: Token, actionId: string): Promise<void> {
  const a = data ? tokenCards(data, by).flatMap((c) => c.card.actions ?? []).find((x) => x.id === actionId) : undefined;
  const rule = a ? linkSupportOf(a) : undefined;
  if (!a || !rule) return;
  const to = await askLinkSupport(guide, by, a, rule);
  if (!to?.length) return;
  let sent = 0;
  for (const x of to) {
    for (let i = 0; i < rule.amount; i++) {
      if (send({ kind: 'recoverLink', seat: by.side, uid: by.uid, targetUid: x.uid, actionId: a.id, ...(sent ? { chain: 'join' as const } : {}) })) sent++;
    }
  }
  if (sent) toast(`${a.name.en ?? 'Link'}: Link restored to ${to.map((x) => x.label).join(', ')}.`);
}

async function tokenCleanupFrom(by: Token, actionId: string): Promise<void> {
  const a = data ? tokenCards(data, by).flatMap((c) => c.card.actions ?? []).find((x) => x.id === actionId) : undefined;
  const rule = a ? tokenCleanupOf(a) : undefined;
  if (!a || !rule) return;
  const got = await askTokenCleanup(guide, by, a, rule);
  if (!got) return;
  const paid = spendFree(by, actionId);
  if (send({ kind: 'removeStatus', seat: by.side, uid: by.uid, targetUid: got.unit.uid, statusId: got.pick.statusId, ...(got.pick.face ? { face: got.pick.face } : {}), ...(paid ? { chain: 'join' as const } : {}) })) {
    toast(`${a.name.en ?? 'Cleanup'}: ${got.pick.label} removed from ${got.unit.label}.`);
  }
}

// ZHDR-303 N503 "Valkyrie", 安抚 Appease: "At the end of each Round, all Ally
// Mechs within range recover 1 Link." A board applies it as the round turns
// (commands.ts advancePhase); a table with no board cannot measure the reach,
// so as a round turns the phone holding the Valkyrie asks which Ally Mechs
// stood within it, each ticked to start. Solo asks for both sides. A Mech in
// Shutdown takes the Link and stays down until it Reboots (FAQ L3).
async function askAppease(): Promise<void> {
  if (!data || !table.noBoard) return;
  const d = data;
  const valkyries = table.tokens.filter((x) => (solo || x.side === mySeat()) && roundEndLinkAuras(d, x).length > 0);
  for (const v of valkyries) {
    const a = roundEndLinkAuras(d, v)[0];
    const allies = table.tokens.filter((x) => x.kind === 'mech' && x.side === v.side && x.deployed !== false
      && !isDead(x) && (x.link ?? 0) < maxLink(d, x));
    if (!allies.length) continue;
    // The ticks start from the aura's In reach record, and the answer is the
    // record from then on (OTTO, 2026-09-29).
    const ids = await pickManyDialog({
      title: `${a.name.en ?? 'Appease'}: ${v.label}`,
      body: `The round has ended. Every Ally Mech within Range ${a.range ?? 0} of ${v.label} recovers 1 Link, even one in Shutdown (FAQ L3). Tick each one that stood within it.`,
      rows: allies.map((x) => ({ id: String(x.uid), label: x.label, note: `Link ${x.link ?? 0}/${maxLink(d, x)}${x.stance === 'shutdown' ? ', Shutdown' : ''}`, on: inAuraReach(v, a.id, x) })),
      confirmLabel: 'Restore Link',
      allowNone: true,
    });
    if (!ids) continue;
    for (const x of allies) {
      const now = ids.includes(String(x.uid));
      if (now !== inAuraReach(v, a.id, x) && auraCanReach(v, a, x)) send({ kind: 'setAuraReach', ...sourceFor(x), sourceUid: v.uid, actionId: a.id, targetUid: x.uid, on: now });
    }
    if (!ids.length) continue;
    ids.forEach((id, i) => {
      send({ kind: 'recoverLink', seat: v.side, uid: v.uid, targetUid: Number(id), actionId: a.id, ...(i ? { chain: 'join' as const } : {}) });
    });
  }
}

function unitOf(uid: number | null): Token | null {
  return table.tokens.find((x) => x.uid === uid) ?? null;
}

// The unit the sheet should show: whatever was chosen on this side, else the
// first of the side.
function unitFor(s: Side): Token | null {
  const chosen = unitOf(picks[s]);
  // A swept unit opened from the destroyed list still shows its sheet.
  if (chosen && chosen.side === s) return chosen;
  return stripUnits(s)[0] ?? null;
}

function shownUnit(): Token | null {
  return unitFor(shownSide());
}

// Two sheets side by side from 960px: yours left, theirs right.
function wide(): boolean {
  return window.matchMedia('(min-width: 960px)').matches;
}

// Which side's sheet an element sits in - the column on a wide screen, the
// shown side otherwise (panels and the bar belong to the shown side).
function columnSide(el: Element): Side {
  if (!wide()) return shownSide();
  if (el.closest('#pad-sheet2, #pad-strip2')) return otherSeat();
  if (el.closest('#pad-sheet, #pad-strip')) return mySeat();
  return shownSide();
}

// The first real card of a squad decides its colour, the way the board tints a
// squad: a squad with no single allegiance takes the neutral.
// A seat's squad as the shared build rules read it (buildrules.ts): its mechs'
// loadouts and every other unit's cards, a Carrier's Load included.
function seatUnits(s: Side): SquadUnits {
  const ts = table.tokens.filter((t) => t.side === s);
  return {
    mechs: ts.flatMap((t) => (t.kind === 'mech' && t.mech ? [t.mech] : [])),
    drones: ts.filter((t) => t.kind !== 'mech').flatMap((t) => [t.cardId, ...(t.droneBackpack ? [t.droneBackpack] : [])]),
  };
}

// Whether a whole mech may join the seat's squad, and why not (rules 2 and 3
// of buildrules.ts). Null when it may.
function mechRefusal(d: GameData, s: Side, m: MechLoadout): string | null {
  const units = seatUnits(s);
  if (unitFitsSquad(d, units, m)) return null;
  const pilot = m.pilot ? d.byId.get(m.pilot) : undefined;
  if (pilot && units.mechs.some((x) => x.pilot === pilot.id)) return `${cardName(pilot)} already flies a mech in this squad. Each pilot flies one mech.`;
  const sf = squadFactionOf(d, units);
  return `This squad is ${sf ?? 'one faction'}, and that mech is not. A squad holds one faction, plus PD and Collaboration mercenaries.`;
}

function sideFaction(s: Side): string | null {
  if (!data) return null;
  const t = unitsOf(s)[0];
  if (!t) return null;
  const core = tokenCards(data, t).find((x) => x.slot === 'torso' || x.slot === 'main')?.card;
  return core ? data.factionOf(core) : null;
}

// A side's own colour, not its faction's: two squads of one faction must still
// read as two sides (OTTO, 2026-10-09).
function sideColour(s: Side): string {
  return `var(--side-${s})`;
}

// ---------- folding the strip (OTTO, 2026-09-29) ----------
//
// The Planning dials for a squad fill the strip to its cap and leave half a
// screen for the sheet a player wants to read before choosing. The strip's
// head is its fold: one tap folds the step to that one line, the next opens
// it. What it folds is the step's body only; a reaction owed, which sits above
// the head, stays in view. A new step (a different head) opens it by itself,
// so no instruction hides behind a fold made for the last one.
let turnFold: string | null = null;

function foldableTurn(html: string): string {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const was = tpl.content.querySelector('.pad-turn-h');
  if (!was) { turnFold = null; return html; }
  const key = (was.textContent ?? '').trim();
  if (turnFold !== null && turnFold !== key) turnFold = null;
  const folded = turnFold !== null;
  // The head becomes a real button, so a keyboard opens it too.
  const head = document.createElement('button');
  head.className = was.className;
  head.type = 'button';
  head.dataset.act = 'turn-fold';
  head.setAttribute('aria-expanded', String(!folded));
  while (was.firstChild) head.appendChild(was.firstChild);
  was.replaceWith(head);
  if (folded) while (head.nextSibling) head.nextSibling.remove();
  return tpl.innerHTML;
}

function pendingGuidedHtml(): string {
  const empty = (['s1', 's2'] as Side[]).filter((s) => !table.tokens.some((t) => t.side === s));
  const waiting = view.room && readiness().me;
  return `<div class="pad-turn-h mine"><b>Guided game</b><span>not started</span></div>
    ${empty.length ? `<p class="pad-turn-note">${esc(empty.length > 1 ? 'Neither side has a squad yet.'
      : empty[0] === mySeat() ? 'You have no squad yet.'
      : `${view.room?.seats[empty[0]] ?? 'The other side'} has no squad yet.`)}</p>` : ''}
    <div class="pad-chips">
      <button class="pad-chip on" data-act="g-start"${waiting ? ' disabled' : greyWhy(!table.tokens.length, 'Add the squads first.')}>${waiting ? 'Waiting for the other player…' : 'Start the guided game'}</button>
      <button class="pad-chip" data-act="open-setup">Setup</button>
    </div>`;
}

// A seat by number. "Yours" and "Theirs" read wrong the moment one phone
// tracks both squads, or a sentence needed a subject (OTTO, 2026-09-21).
function seatTag(s: Side): string {
  return s === 's1' ? 'P1' : 'P2';
}

// The player's name at a table, Player 1 / Player 2 otherwise.
function sideName(s: Side): string {
  const room = view.room;
  if (room?.seats[s]) return room.seats[s]!;
  return s === 's1' ? 'Player 1' : 'Player 2';
}

// For a chip or a label with no room to spare: the name while it is short,
// the seat tag otherwise.
function shortSide(s: Side): string {
  const name = view.room?.seats[s];
  return name && name.length <= 8 ? name : seatTag(s);
}

// A side as the SUBJECT of a sentence: the player's name in a room, Player 1
// or Player 2 otherwise. It used the squad's own name when tracking solo
// ("RAID-RDL-Starter goes first"), which read as a unit rather than a
// player (OTTO, 2026-09-21).
function actorName(s: Side): string {
  return sideName(s);
}

// ---------- squads ----------
//
// Three doors, all ending at the same `importSquad` command so the other pad
// receives the squad however it was built here: a Watermelon file (JSON or the
// builder's PNG), a built-in or saved preset, or a Mech built here.

// ---------- swapping a squad before the game (player feedback, 2026-11-25) ----------
//
// A squad picked by mistake had no way off the table short of removing each
// unit from its sheet, or starting the game again. Picking a squad for a side
// that already has one now asks whether to replace it or add to it, and the
// Squads section has a Remove this squad button. Both go only while squads may
// still change (squadsLocked), and the removal and the new squad are one Undo.

// The units a side brought: no Projectile, no carried Load.
function sideUnits(seat: Side): Token[] {
  return table.tokens.filter((x) => x.side === seat && x.kind !== 'projectile' && x.parentUid === undefined);
}

// Every token of the side off the table, carried ones first, and its Tactics
// hand emptied. `joined`: the first command joins the one before it for Undo.
function clearSide(seat: Side, joined = false): boolean {
  const gone = table.tokens.filter((x) => x.side === seat)
    .sort((a, b) => Number(b.parentUid !== undefined) - Number(a.parentUid !== undefined));
  let chain = joined;
  for (const t of gone) {
    if (!table.tokens.some((x) => x.uid === t.uid)) continue;
    if (!send({ kind: 'despawn', seat, uid: t.uid, targetUid: t.uid, ...(chain ? { chain: 'join' as const } : {}) })) return false;
    chain = true;
  }
  if (handOf(seat).length) send({ ...handCommand(seat, [], roomKey()), ...(chain ? { chain: 'join' as const } : {}) });
  picks[seat] = null;
  return true;
}

// Asked before a whole squad joins a side that already has units.
async function replaceOrAdd(seat: Side, name: string): Promise<'replace' | 'add' | null> {
  if (!sideUnits(seat).length) return 'add';
  const pick = await choiceDialog({
    title: `${sideName(seat)} already has a squad`,
    body: `Replace it with ${name}, or add ${name}'s units to it?`,
    choices: [
      { id: 'replace', label: `Replace with ${name}`, primary: true },
      { id: 'add', label: 'Add to it' },
      { id: 'no', label: 'Cancel', cancel: true },
    ],
    stacked: true,
  });
  return pick === 'replace' || pick === 'add' ? pick : null;
}

function sendSquad(name: string, mechs: { name?: string; loadout: MechLoadout }[],
                   drones: { cardId: string; backpack?: string }[], chain = false): boolean {
  if (!data) return false;
  const seat = solo ? squadSide : mySeat();
  const cmd: Command = { kind: 'importSquad', seat, name, mechs, drones, ...(chain ? { chain: 'join' as const } : {}) };
  const firstUid = table.nextUid;
  // No relay.publish here: onPerformed above sends it, and only once it has
  // actually applied.
  const verdict = perform(data, table, cmd);
  if (!verdict.ok) {
    refuse(verdict.why ?? 'That squad could not join.');
    return false;
  }
  saveSolo();
  // A file or a saved build arrives whole, past the pickers' filter: what the
  // shelf in use does not hold is named, and the squad joins all the same.
  const shelf = shelfFor();
  if (shelf) {
    const short = shortfalls(data, shelf, shelfTokens(), table.tokens.filter((t) => t.uid >= firstUid));
    if (short.length) toast(`Not in the collection: ${short.map((s) => `${cardName(s.card)} (${s.short} short)`).join(', ')}.`, 'warn');
  }
  // The squad that just joined is the one to look at.
  side = seat;
  picks.s1 = null;
  picks.s2 = null;
  return true;
}

async function importFromFile(file: File): Promise<void> {
  if (!data) return;
  let squad: ImportedSquad;
  try {
    squad = await importSquadFile(file, data.byId);
  } catch (err) {
    refuse((err as Error).message || 'That file could not be read.');
    return;
  }
  const how = await replaceOrAdd(solo ? squadSide : mySeat(), squad.name);
  if (!how) return;
  if (how === 'replace' && !clearSide(solo ? squadSide : mySeat())) return;
  const ok = sendSquad(
    squad.name,
    squad.mechs.map((m) => ({ name: m.name, loadout: m.loadout })),
    squad.drones,
    how === 'replace',
  );
  if (!ok) return;
  // The hand comes with the squad, merged into whatever the side already
  // holds; a duplicate would be refused whole (FAQ P2).
  if (squad.tactics?.length) {
    const seat = solo ? squadSide : mySeat();
    const merged = [...new Set([...handOf(seat), ...squad.tactics])];
    send({ ...handCommand(seat, merged, roomKey()), chain: 'join' });
  }
  // NEVER swallow unknownIds. A squad built in the community builder can name a
  // Part we do not ship; dropping those in silence hands a player a squad
  // quietly missing a weapon.
  if (squad.unknownIds.length) {
    const n = squad.unknownIds.length;
    toast(`${squad.name} joined, but ${n} part${n === 1 ? '' : 's'} could not be matched and ${n === 1 ? 'was' : 'were'} left out: `
      + `${squad.unknownIds.slice(0, 6).join(', ')}${n > 6 ? '…' : ''}`, 'warn');
  } else {
    toast(`${squad.name} joined.`);
  }
  error = null;
  panel = null;
  render();
}

// ---------- the sheet ----------
//
// WHO MAY RECORD WHAT. The relay server refuses any command whose inner `seat`
// is not the sender's own, and applyPenetration's seat is the ATTACKER's - it
// stamps `lastDamagedBy`, which decides who is owed the Integrity-Loss kill
// (FAQ P4). So damage is recorded by the player who DEALT it, through the
// table's setPartState under our own seat, and the self controls (Link, Stance,
// Ammo, Charge) sit only on units this pad commands. Do NOT "fix" this by
// letting a player mark their own damage through applyPenetration.

const SLOTS: PartSlot[] = ['torso', 'chasis', 'leftHand', 'rightHand', 'backpack'];
const SLOT_LABEL: Record<string, string> = {
  torso: 'Torso', chasis: 'Chassis', leftHand: 'Left hand', rightHand: 'Right hand', backpack: 'Backpack',
  main: 'Unit', pilot: 'Pilot',
};
const STANCES: Stance[] = ['offensive', 'defensive', 'mobility', 'shutdown'];
const STANCE_LABEL: Record<Stance, string> = {
  offensive: 'Offensive', defensive: 'Defensive', mobility: 'Mobility', shutdown: 'Shutdown',
};
const KIND_LABEL: Record<Token['kind'], string> = { mech: 'Mech', drone: 'Drone', projectile: 'Projectile' };
const STATUS_BY_ID = new Map(STATUSES.map((s) => [s.id, s]));
const STATE_MARK: Record<PartState, string> = { intact: '●', damaged: '◐', destroyed: '✕' };
const STATE_LABEL: Record<PartState, string> = { intact: 'intact', damaged: 'damaged', destroyed: 'destroyed' };

// The printed Stance token behind its name, so the dial reads the way the one
// on the base does.
function stanceBtn(s: Stance, on: boolean, attr: string): string {
  return `<button class="pad-stance${on ? ' on' : ''}" ${attr}>
    <img src="${esc(stancePrintUrl(s))}" alt="" />
    <span>${STANCE_LABEL[s]}</span>
  </button>`;
}

// The actor a token edit travels under. These are BOOKKEEPING edits, not
// attacks - no kill credit rides on applyStatus - so the only constraint that
// matters is whose seat the wire will accept: in a room the relay accepts only
// OUR seat, so the actor is one of our units whatever the target.
function sourceFor(target: Token): { seat: Side; uid: number } {
  if (solo) return { seat: target.side, uid: target.uid };
  const me = mySeat();
  const own = table.tokens.find((x) => x.side === me);
  return own ? { seat: me, uid: own.uid } : { seat: target.side, uid: target.uid };
}

// Sends a command and redraws. Every tap on the sheet comes through here, so
// the refusal path and the redraw cannot be forgotten at a call site.
//
// CHECKED HERE RATHER THAN LEFT TO perform(): perform() is only strict when a
// local seat is set, which happens in a room. Solo would otherwise APPLY
// commands its own check() had refused. Asking first makes both modes behave
// the same, and the engine gets to teach the rule either way.
function send(cmd: Command): boolean {
  if (!data) return false;
  error = null;
  const verdict = check(data, table, cmd);
  if (!verdict.ok) {
    refuse(verdict.why);
    return false;
  }
  perform(data, table, cmd);
  glueAfter(data, table, cmd);
  // An attack or a launch paid here holds its Command Coordination until it
  // is over (playtest 2.6).
  if (cmd.kind === 'performAction') holdCoordination(unitOf(cmd.uid), cmd.actionId);
  seedTaskItems();
  saveSolo();
  trackAfter();
  render();
  queueMartyrs();
  return true;
}

// COMMAND COORDINATION AFTER AN ATTACK OR A LAUNCH (PAD playtest 2.6). The
// Match Centre holds an attacking Action's Coordination until the attack is
// over (matchhud.ts settleHeldCoordination; FAQ 1.04 C8/C9); the pad offered
// Coordination only after Actions it routed itself (guided.ts performRouted),
// and an attack, a Melee Action under the P7 core's grant (172_B) or a
// launch (the Swift launcher, the Mortar) never goes that way. So the MR21 and
// MR24 Railguns, the launchers and the P7's Melee never offered it at all.
// Held here when the Action is paid, offered once nothing else is on screen.
let coordHeld: { uid: number; upTo: number; round: number; phase: number } | null = null;
let coordRunning = false;

function holdCoordination(t: Token | null | undefined, actionId: string): void {
  if (!data || !t || t.kind !== 'mech') return;
  const a = actionOfUnit(t, actionId);
  if (!a || (a.type !== 'Firing' && a.type !== 'Melee' && a.type !== 'Projectile')) return;
  const upTo = coordinationFor(data, t, a);
  if (upTo > 0) coordHeld = { uid: t.uid, upTo, round: table.round.n, phase: table.round.phase };
}

// What a held Coordination comes to now: 'wait' while the attack or a
// question is still on screen, 'skip' (with the reason) when it lapsed or has
// nothing to hand out, 'offer' when it is due.
function coordinationDue(): { now: 'none' | 'wait' | 'skip' | 'offer'; why?: string } {
  const p = coordHeld;
  if (!p || !data) return { now: 'none' };
  if (coordRunning || catchingUp || panel === 'combat' || panel === 'target' || document.querySelector('.dlg-back')) return { now: 'wait' };
  const t = unitOf(p.uid);
  if (!t || !alive(t)) return { now: 'skip' };
  if (table.round.n !== p.round || table.round.phase !== p.phase) return { now: 'skip' };
  if (guidedOn(table)) {
    // C7: a Riposte the defender still owes is answered first.
    if ((table.script?.reactions ?? []).some((r) => r.kind === 'riposte' && r.fromUid === p.uid)) return { now: 'wait' };
    // C8: a Riposte ends the attacker's Opportunity at once, and with it the
    // Coordination that would have come after the attack.
    if (table.script?.opp?.uid !== p.uid) return { now: 'skip', why: `${t.label}'s Action Opportunity ended before its Command Coordination came due, so the Coordination is skipped (FAQ C8).` };
  }
  if (t.stance === 'shutdown') return { now: 'skip' };
  if (readyCommands(t) <= 0) return { now: 'skip', why: `${t.label} has Command Coordination ${p.upTo}, but no face-up Command Token left to issue: keep one back in the Command Phase to use it (4.15.3).` };
  const able = table.tokens.some((d) => d.side === t.side && d.kind === 'drone' && alive(d) && d.deployed !== false && heldCommands(d) === 0);
  if (!able) return { now: 'skip', why: `${t.label} has Command Coordination ${p.upTo}, but no Ally Drone on the table can take a Command (4.15.2).` };
  return { now: 'offer' };
}

function settleCoordination(): void {
  const due = coordinationDue();
  if (due.now === 'none' || due.now === 'wait') return;
  const p = coordHeld!;
  coordHeld = null;
  if (due.now === 'skip') {
    if (due.why) toast(due.why, 'event');
    return;
  }
  const t = unitOf(p.uid)!;
  coordRunning = true;
  void offerCoordination(data!, table, t, p.upTo, (mechUid, targetUid) => {
    send({ kind: 'coordinateCommand', seat: t.side, uid: mechUid, targetUid });
  }, (_drone, text) => toast(text, 'event'), () => { send({ kind: 'endSwarm', seat: t.side }); }).finally(() => {
    coordRunning = false;
    render();
  });
}

// Martyrdom (ZHDR-302) and the AS3-B's Self-Destruct: a unit that detonates as
// it is destroyed, whether an attack or a tap destroyed it. The pad had no
// prompt at all (audit Phase 6, D5). Its owner's phone runs the blast through
// the detonation window, the table judging the Range; asked once per unit.
const martyrAsked = new Set<number>();
function queueMartyrs(): void {
  if (!data || catchingUp) return;
  let added = false;
  for (const m of martyrdomOwed(data, table.tokens)) {
    const u = unitOf(m.uid);
    if (!u || martyrAsked.has(m.uid) || (!solo && u.side !== mySeat())) continue;
    martyrAsked.add(m.uid);
    detonateQueue.push({ uid: m.uid, actionId: m.actionId, martyr: true });
    added = true;
  }
  if (added) nextDetonation();
}

// The Main Task's Items (its Zones, Terminals or Black Boxes). A page with a
// board seeds them when the mission is set; the pad only ever sent the mission,
// so the table had no Items and nothing about Control, Terminals or Black
// Boxes could ever score. Seeded here after any command, whenever the Items on
// the table are not the ones the mission calls for - which also covers a Main
// Task that arrives through the draw. The rest of the TaskState rides along.
function seedTaskItems(): void {
  if (!data) return;
  const m = missionOf();
  if (!m) return;
  const want = taskItemsFor(data.zoneData.zones, m).items;
  const tasks = normaliseTasks(table.tasks);
  const same = tasks.items.length === want.length && want.every((w) => tasks.items.some((i) => i.id === w.id));
  if (same) return;
  perform(data, table, { kind: 'configureTable', seat: mySeat(), tasks: { ...tasks, items: want } });
}

// ---------- guided play ----------
//
// The scripted game, on this phone. guided.ts draws the turn strip and sends
// the step's commands; this is what it borrows from the pad.
// Freeform or Guided is the TABLE'S setting (guidedPlay), not this phone's:
// the player who joined used to see Freeform while the host sat ready for a
// Guided game, and had to guess to pick it themselves.
function wantsGuided(): boolean {
  return !!table.guidedPlay;
}
// The Opportunity the sheet was last brought to, so a player who looks at
// another unit mid-Opportunity is not dragged back on every render.
let shownOpp: number | null = null;

const guide: GuideApi = {
  get data() { return data!; },
  state: () => table,
  me: () => mySeat(),
  get solo() { return solo; },
  inRoom: () => !!view.room,
  send: (cmd) => send(cmd),
  toast: (text, kind) => toast(text, kind),
  rollHits,
  render: () => render(),
  selectUnit: (uid) => { const t = unitOf(uid); if (t) { picks[t.side] = uid; side = t.side; } },
  sideName: (s) => sideName(s),
  actorName: (s) => actorName(s),
  esc,
  pressContinue: () => pressContinue(),
  readiness: () => readiness(),
  check: (cmd) => check(data!, table, cmd),
  endGame: () => { void endGame(); },
  detonate: (uid, actionId, joined) => { const t = unitOf(uid); if (t) void detonate(t, actionId, joined); },
  stabilise: (uid, pay) => { const t = unitOf(uid); if (t) stabilise(t, pay); },
  pickDiscard: async (uid) => { const t = unitOf(uid); return t ? pickDiscard(t) : null; },
  settleTasks: () => awardRound(),
  tactics: (side) => ({
    playable: guidedOn(table)
      ? handOf(side).filter((id) => tacticFitsPhase(id, PHASES[table.round.phase] ?? '')).map((id) => ({ id, name: data ? cardName(data.byId.get(id)!) : id, why: tacticWhy(side, id) }))
      : [],
    play: (id) => { void playTactic(side, id); },
  }),
  // The combat panel opens first so the exchange has somewhere to draw, the
  // way askTableAndElectronic opens it for an Electronic Attack.
  trace: (uid, actionId, attackerUid) => {
    const t = unitOf(uid);
    const from = unitOf(attackerUid);
    if (!t || !from) return;
    panel = 'combat';
    render();
    if (!beginTrace(t, actionId, from)) { panel = null; render(); }
  },
  terminal: (uid, actionId, itemId, zoneName) => {
    const t = unitOf(uid);
    if (t) openTerminalRoll(t, actionId, itemId, zoneName, true);
  },
  attack: (uid, actionId, opts) => {
    const t = unitOf(uid);
    if (!t) return;
    // Every enemy in Range picks nobody: the table says which are in Range.
    const act = opts?.electronic ? actionOfUnit(t, actionId) : undefined;
    if (act && electronicAll(act)) { void askTableAndElectronicAll(t, act); return; }
    targetFor = { uid, actionId, mode: opts?.electronic ? 'electronic' : 'attack', granted: opts?.granted, only: opts?.only, resumed: opts?.resumed };
    panel = 'target';
    render();
  },
  launch: (uid, actionId, cardId) => {
    const t = unitOf(uid);
    if (t) void launchFrom(t, actionId, cardId);
  },
  recover: (uid, actionId) => {
    const t = unitOf(uid);
    if (t) void recoverFrom(t, actionId);
  },
  overwatch: (uid, actionId) => {
    const t = unitOf(uid);
    if (t) void callOverwatch(t, actionId);
  },
};

// The KK9's Overwatch Strike (LHDR-KK9_B; FAQ K15; audit Phase 5, F8): the
// enemy it designates, within Range as the table judges it, then the Ally Mech
// that fires. Guided pays the KK9's Action and records the call, and the Mech's
// shot is its reaction row; Freeform calls it and opens the shot at once.
async function callOverwatch(t: Token, actionId: string): Promise<void> {
  if (!data) return;
  const a = actionOfUnit(t, actionId);
  if (!a) return;
  const what = a.name.en || a.id;
  const foes = table.tokens.filter((x) => x.side !== t.side && x.deployed !== false && (x.partStates[x.kind === 'mech' ? 'torso' : 'main'] ?? 'intact') !== 'destroyed');
  const mechs = table.tokens.filter((x) => x.side === t.side && x.kind === 'mech' && x.deployed !== false && (x.partStates.torso ?? 'intact') !== 'destroyed' && x.stance !== 'shutdown');
  // The reading its chip is greyed by (units.ts actionIdleWhy), in the same
  // words; that reading leaves a board's table to its own door, and a room's
  // table may have one, so the two checks stand here too (review 2026-09-29).
  const none = actionIdleWhy(data, t, a, idleWorldFor(data, table))
    ?? (!foes.length ? 'No enemy is on the table.' : !mechs.length ? 'No Ally Mech can fire.' : null);
  if (none) { toast(none, 'refused'); return; }
  const aim = await choiceDialog({
    title: `${what}: which enemy?`,
    body: `Within Range ${a.range ?? 0} of ${t.label}, on the table.`,
    choices: [...foes.map((x) => ({ id: String(x.uid), label: x.label })), { id: '__cancel', label: 'Cancel', cancel: true }],
    stacked: true,
  });
  const foe = foes.find((x) => String(x.uid) === aim);
  if (!foe) return;
  const who = await choiceDialog({
    title: `${what}: which Ally Mech fires?`,
    body: `It performs 1 Firing Action against ${foe.label} at once, of any length, and it costs no Ticks (FAQ K15). Then ${t.label} is removed.`,
    choices: [...mechs.map((x) => ({ id: String(x.uid), label: x.label })), { id: '__cancel', label: 'Cancel', cancel: true }],
    stacked: true,
  });
  const mech = mechs.find((x) => String(x.uid) === who);
  if (!mech) return;
  const call = { kind: 'overwatch' as const, seat: t.side, uid: t.uid, actionId, targetUid: foe.uid, mechUid: mech.uid };
  if (guidedOn(table)) {
    if (!send({ kind: 'performAction', seat: t.side, uid: t.uid, actionId })) return;
    if (send({ ...call, chain: 'join' })) toast(`${t.label} calls an ${what} on ${foe.label}: ${mech.label} fires from its row, and ${t.label} is removed.`);
    return;
  }
  if (!send(call)) return;
  const guns = tokenCards(data, mech)
    .filter((x) => x.slot !== 'pilot' && (mech.partStates[x.slot as PartSlot | 'main'] ?? 'intact') !== 'destroyed')
    .flatMap(({ card }) => card.actions ?? [])
    .filter((x) => x.type === 'Firing');
  if (!guns.length) { toast(`${mech.label} has no Firing Action left to make.`, 'refused'); return; }
  const gun = guns.length === 1 ? guns[0].id : await choiceDialog({
    title: `${mech.label}: Overwatch Strike`,
    body: `1 Firing Action against ${foe.label}, and against no one else.`,
    choices: guns.map((x) => ({ id: x.id, label: x.name.en ?? x.id })),
    stacked: true,
  });
  if (!gun) return;
  targetFor = { uid: mech.uid, actionId: gun, mode: 'attack', granted: true, only: foe.uid };
  panel = 'target';
  render();
}

// ---------- the attack window ----------
//
// What attack.ts borrows from the pad. The window itself is the shared
// AttackHelper; see attack.ts for what the table is asked before it opens.
// What the target pick is for: an attack, an Interception (aerial enemies
// only), or an Electronic Attack (the counter-roll). `granted` marks a
// Riposte's free Melee.
type PickMode = 'attack' | 'intercept' | 'electronic';
// `only`: the one target the rules allow (a Riposte answers the attacker, FAQ C1).
// `resumed`: the attack behind a won free Scan (FAQ I12), whose Action was
// paid at the designation, so it is not paid again.
type TargetRequest = { uid: number; actionId: string; mode: PickMode; granted?: boolean; only?: number; resumed?: boolean };
let targetFor: TargetRequest | null = null;
// The aura whose In reach list is open.
let auraFor: { uid: number; actionId: string } | null = null;

initAttack({
  get data() { return data!; },
  state: () => table,
  me: () => mySeat(),
  get solo() { return solo; },
  inRoom: () => !!view.room,
  send: (cmd) => send(cmd),
  check: (cmd) => check(data!, table, cmd),
  toast: (text, kind) => toast(text, kind),
  render: () => render(),
  openCombat: () => { if (panel !== 'combat') { panel = 'combat'; render(); } },
  combatOpen: () => panel === 'combat',
  closeCombat: () => {
    if (panel === 'combat') { panel = null; render(); }
    // "Undo the whole attack": back to the table as it stood before the
    // Action was paid, one snapshot at a time, now that the window is shut.
    if (undoAttackTo !== null) {
      const to = undoAttackTo;
      undoAttackTo = null;
      let n = 0;
      while (historyDepth() > to && undoLast(table)) n++;
      if (n) { relay.publishCheckpoint(); saveSolo(); error = null; toast('The attack was undone.'); render(); }
    }
    attackDepth = null;
    if (detonating) void continueDetonation();
  },
  // Closing a live attack costs something, and the window used to close
  // without a word: a Guided Action stayed spent and the only way back was
  // knowing to Undo afterwards. Solo, the whole attack can be taken back from
  // here. In a room it cannot - the dice were rolled in front of the other
  // player - so there the choice is to keep going or to abandon it.
  confirmCancel: async () => {
    const canUndo = !view.room && attackDepth !== null && historyDepth() > attackDepth;
    const pick = await choiceDialog({
      title: 'Leave this attack?',
      body: guidedOn(table) ? 'The Action stays spent.' : undefined,
      choices: [
        { id: 'keep', label: 'Keep going', primary: true },
        ...(canUndo ? [{ id: 'undo', label: 'Undo the whole attack' }] : []),
        { id: 'abandon', label: 'Abandon it', cancel: true },
      ],
      stacked: true,
    });
    if (pick === 'undo') { undoAttackTo = attackDepth; return true; }
    return pick === 'abandon';
  },
  rollDice: async (pool, label, brief) => {
    const dice = data?.dice;
    // Table rolls: the pad says what to pick up and what to watch for, and
    // the table rolls. Entering the faces is there for help with the sums.
    if (table.tableDice && dice) {
      // A reroll carries no brief: it is only ever made by a player who is
      // already entering their dice, so it goes straight to the faces.
      if (!brief) {
        let faces = await askTableRoll(dice, pool, label);
        while (faces === null) faces = await askTableRoll(dice, pool, label);
        if (view.room && view.seat) send({ kind: 'noteRoll', seat: mySeat(), what: label ?? 'dice' });
        return { dice: faces, handsOff: false };
      }
      const answer = await askTablePool(dice, pool, label, brief.watch, brief.blocks);
      if (view.room && view.seat) send({ kind: 'noteRoll', seat: mySeat(), what: label ?? 'dice' });
      return answer === 'rolled' ? { dice: [], handsOff: true } : { dice: answer, handsOff: false };
    }
    return { dice: await rollDice(pool, label, 'pool'), handsOff: false };
  },
  // The Black Die at the table: which of the target's Parts did it name?
  blackDie: () => (table.tableDice && data?.dice ? (defender) => {
    const d = data!;
    const parts = tokenCards(d, defender).filter(({ slot }) => slot !== 'pilot').map(({ slot, card }) => ({
      slot: String(slot),
      label: SLOT_LABEL[slot] ?? String(slot),
      name: cardName(card),
      state: defender.partStates[slot as PartSlot | 'main'] ?? 'intact',
    }));
    return askTargetPart(d.dice!, defender.label, parts);
  } : null),
  // The Scan opens in the Counter-roll window beside the split; the table
  // judges the reach, as it judges the attack's.
  freeScan: (attacker, target, action) => beginFreeScan(attacker, action.id, target, false, true),
});

initEw({
  get data() { return data!; },
  state: () => table,
  me: () => mySeat(),
  get solo() { return solo; },
  inRoom: () => !!view.room,
  send: (cmd) => send(cmd),
  toast: (text, kind) => toast(text, kind),
  render: () => render(),
  openCombat: () => { if (panel !== 'combat') { panel = 'combat'; render(); } },
  // Kept open while an attack is in hand: a Multi-Target's free Scan runs
  // beside its split (audit Phase 7, P7C 4).
  closeCombat: () => { if (panel === 'combat' && !attackActive()) { panel = null; render(); } },
  rollFaces: (n, label, groups) => rollFaces(n, label, groups),
});

// An Interception: the table judges Range to the projectile, the Token is
// spent, and the window opens with line of sight given (4.9).
// The pick and the Target panel's Intercept say the table sees it in Range
// with a line clear of smoke (4.9, 4.16, FAQ F3), which a dialog used to ask.
// A unit marked In smoke is greyed in the list instead (interceptSmokeWhy),
// since it can neither be Intercepted nor Intercept.
async function askTableAndIntercept(by: Token, actionId: string, target: Token): Promise<void> {
  const smoked = interceptSmokeWhy(by, target);
  if (smoked) { toast(smoked, 'refused'); return; }
  // Where "Undo the whole attack" takes it back to, as a declared attack's does.
  attackDepth = historyDepth();
  if (!send({ kind: 'spendIntercept', seat: by.side, uid: by.uid, actionId })) return;
  panel = 'combat';
  render();
  if (!beginAttack(by, actionId, target, { protection: 0, backAttack: false, intercept: true })) { panel = null; render(); }
}

// The table's "In smoke" record decides an Interception (audit Phase 4, G12):
// a unit in a Smoke Screen can neither be Intercepted nor Intercept (4.16).
function interceptSmokeWhy(by: Token, target: Token): string | null {
  if (statusCount(by.statuses, 'smoke') > 0) return `${by.label} is marked In smoke, and a unit in a Smoke Screen cannot Intercept (4.16).`;
  if (statusCount(target.statuses, 'smoke') > 0) return `${target.label} is marked In smoke, and a unit in a Smoke Screen cannot be Intercepted (4.16).`;
  return null;
}

// An Electronic Attack: only Range matters (4.11.1), judged on the table; a
// Guided game pays the Action first.
// A lent Load's Action routed into the attack window, the counter-roll or a
// launch (audit Phase 5 follow-up): the Part it comes from, "actionId@carrier",
// so the payment records the loan as its own Part (FAQ O7) and the Freeform bar
// charges it. Set by the lent door, read once by the payment.
let lentPart: { uid: number; actionId: string; key: string } | null = null;
function lentPay(t: Token, actionId: string): { partKey?: string } {
  const l = lentPart;
  if (!l || l.uid !== t.uid || l.actionId !== actionId) return {};
  lentPart = null;
  return { partKey: l.key };
}

// The key a Punch/Kick or a Crawl is paid under, the first of its Parts still
// free, so a second one by another Part is its own Action (ruled R3; audit
// Phase 7, P7B 9): read against the engine's Opportunity in a guided game and
// the sheet's own bar on a free table. Undefined for any other Action.
function commonKey(t: Token, a: CardAction | undefined): string | undefined {
  if (!data || !a || (a.id !== 'COMMON_PUNCH_MELEE' && a.id !== 'COMMON_CRAWL')) return undefined;
  const opp = guidedOn(table) ? (table.script?.opp?.uid === t.uid ? table.script.opp : null) : freeTicksOn(t) ? freeOpp(t) : null;
  const key = commonPartKey(data, t, a, opp?.performed ?? []);
  return key === a.id ? undefined : key;
}

// The Action as this unit carries it, or the Common one.
function actionOfUnit(t: Token, actionId: string): CardAction | undefined {
  return tokenCards(data!, t).flatMap((c) => c.card.actions ?? []).find((x) => x.id === actionId)
    ?? data!.commonActions.find((x) => x.id === actionId) as CardAction | undefined
    // A lent Load's Action, the table judging the Contact (audit Phase 5, G4).
    ?? loanedParts(data!, table.tokens, t, { anywhere: true }).flatMap((l) => l.card.actions ?? []).find((x) => x.id === actionId);
}

// Scream and the Scan Battlefield: "all Enemy ... within range". The table
// judges Range, so it is asked which of the enemies the card can name are in
// it; then the Action is paid and one Counter-roll per enemy runs in turn
// (audit Phase 3, D2 and A4).
async function askTableAndElectronicAll(attacker: Token, a: CardAction): Promise<void> {
  const pool = electronicAllTargets(data!, table.tokens, attacker, a, true);
  if (!pool.length) {
    // The reading its chip is greyed by (units.ts actionIdleWhy).
    toast(actionIdleWhy(data!, attacker, a, idleWorldFor(data!, table)) ?? `No enemy unit ${a.name.en ?? a.id} can target is on the table.`, 'refused');
    return;
  }
  const picked = await pickManyDialog({
    title: `${attacker.label}: ${a.name.en ?? a.id}`,
    body: `Every enemy within Range ${a.range ?? 0}, on the table. Each rolls its own Electronic Counter-roll, in turn.`,
    rows: pool.map((u) => ({ id: String(u.uid), label: u.label, on: true })),
    confirmLabel: 'Roll against these',
  });
  if (!picked?.length) return;
  const targets = picked.map((id) => unitOf(Number(id))).filter((u): u is Token => !!u);
  const lentAll = lentPay(attacker, a.id);
  if (guidedOn(table) && !send({ kind: 'performAction', seat: attacker.side, uid: attacker.uid, actionId: a.id, ...bothHands(attacker, a.id), ...lentAll })) return;
  spendFree(attacker, a.id, lentAll.partKey);
  panel = 'combat';
  render();
  if (!beginElectronicAll(attacker, a.id, targets, guidedOn(table))) { panel = null; render(); return; }
  freeformSilence(attacker, a);
}

// A Remote Access's Counter-roll against a Terminal, already paid: the combat
// panel opens first so the exchange has somewhere to draw (ruling I25).
// `joined`: the payment was a Guided performAction, so the roll's opening
// chains to it for Undo.
function openTerminalRoll(t: Token, actionId: string, itemId: string, zoneName: string, joined: boolean): void {
  const item = normaliseTasks(table.tasks).items.find((i) => i.id === itemId);
  if (!item) return;
  panel = 'combat';
  render();
  if (!beginTerminal(t, actionId, item, zoneName, joined)) { panel = null; render(); }
}

// Only Range matters, terrain and line of sight ignored (4.11.1): the pick and
// the Target panel's Counter-roll say the table sees it in Range, which a
// dialog ("In range / Not this target") used to ask.
async function askTableAndElectronic(attacker: Token, actionId: string, defender: Token): Promise<void> {
  const lent = lentPay(attacker, actionId);
  if (guidedOn(table) && !send({ kind: 'performAction', seat: attacker.side, uid: attacker.uid, actionId, ...bothHands(attacker, actionId), ...lent })) return;
  spendFree(attacker, actionId, lent.partKey);
  panel = 'combat';
  render();
  if (!beginElectronic(attacker, actionId, defender, guidedOn(table))) { panel = null; render(); return; }
  freeformSilence(attacker, actionOfUnit(attacker, actionId));
}

// How deep the undo history stood when the attack in hand began, and where
// "Undo the whole attack" should take it back to once the window has shut.
let attackDepth: number | null = null;
let undoAttackTo: number | null = null;

// Freeform keeps no Action Opportunity, so it sends no performAction and the
// engine never judges Silence there: 4.12.3's two consequences are asked by
// the door itself. A non-Silent Action takes the Low Profile Token, and a
// camouflaged unit Reveals, its Manifestation made on the table. Freeform did
// neither (audit Phase 3, B3, C3); a Guided game's performAction does both.
function freeformSilence(t: Token, a: CardAction | undefined): void {
  if (guidedOn(table) || !a || activatesCamo(a)) return;
  const now = unitOf(t.uid) ?? t;
  if (!(now.statuses ?? []).some((x) => x === 'lowProfile' || x === 'camouflage')) return;
  if (isSilentAction(data!, table.tokens, now, a)) return;
  // An aura that takes a printed Silence away (ZHDR-206_A) is read off the
  // table's In reach record, never the placeholder cells, and named in the
  // line; its Undo is there if the record was stale (OTTO, 2026-09-29).
  const aura = actionSilenceDenier(data!, table.tokens, now, a);
  loseSilence(now, a, aura ? `${aura.source.label}'s ${aura.label}` : undefined);
}

// Both consequences, done at once and said in ONE line, so the Low Profile
// line is not written over by the Reveal's: "Keep it hidden" (a house rule) is
// the line's Undo, where a dialog used to ask (OTTO's pick 5).
function loseSilence(t: Token, a: CardAction, by?: string): void {
  const name = a.name.en ?? a.id;
  const cause = by ? `${by} takes the Silence of ${name}` : `${name} has no Silence`;
  const shed = (t.statuses ?? []).includes('lowProfile')
    && send({ kind: 'removeStatus', seat: t.side, uid: t.uid, targetUid: t.uid, statusId: 'lowProfile' });
  const now = unitOf(t.uid) ?? t;
  if (!(now.statuses ?? []).includes('camouflage')) {
    if (shed) toast(`${now.label}: ${cause}, so its Low Profile Token comes off.`, 'warn');
    return;
  }
  const range = manifestationRange(data!, now);
  if (send({ kind: 'reveal', seat: now.side, uid: now.uid })) {
    toast(`${now.label} breaks camouflage: ${cause}${shed ? ', and its Low Profile Token comes off' : ''}.${range > 0 ? ` Make its Manifestation Movement on the table, within Range ${range}.` : ''}`, 'table', true);
  }
}

// The free Scan a camouflaged target earns (4.12.2, FAQ I12; audit Phase 3,
// A2). The Action is paid at the designation. A won Scan owes the target's
// player its Reveal and the attacker the attack, which resumes from the strip
// without paying again; a lost one ends the attack with the Tick spent (I11).
// The Scan reaches as far as the attack does (I18), judged on the table.
// The target list tags such a unit "Scan first"; the pick opens one step in
// the Target panel that says what follows, and its Scan button pays.
async function scanFirst(attacker: Token, actionId: string, defender: Token): Promise<void> {
  // A Punch/Kick names its Part here too (ruled R3; audit Phase 7, P7B 9).
  const part = commonKey(attacker, actionOfUnit(attacker, actionId));
  if (guidedOn(table) && !send({ kind: 'performAction', seat: attacker.side, uid: attacker.uid, actionId, ...bothHands(attacker, actionId), ...(part ? { partKey: part } : {}) })) return;
  spendFree(attacker, actionId, part);
  panel = 'combat';
  render();
  if (!beginFreeScan(attacker, actionId, defender, guidedOn(table))) { panel = null; render(); }
}

// ---------- who stands inside an aura (OTTO, 2026-09-29) ----------
//
// No board measures an aura's Range here, so the table says who stands inside
// (units.ts, "Who stands inside an aura"). The count sits on the aura's own
// Action row and opens its In reach list, which offers only the units the aura
// can touch; an attack shows the auras that change its numbers, lit as the
// record stands, so a stale tick is caught where it matters. Either player may
// tick, as either may place a Token.

function reachChip(t: Token, a: CardAction, working: boolean): string {
  if (!data || !table.noBoard || !working || !auraEffectsOf(a).length) return '';
  const n = auraReachable(table.tokens, t, a).filter((u) => inAuraReach(t, a.id, u)).length;
  return `<button class="pad-reach${n ? '' : ' zero'}" data-act="aura-open" data-uid="${t.uid}" data-id="${esc(a.id)}">${n} in reach</button>`;
}

function auraPanel(): string {
  const src = auraFor ? unitOf(auraFor.uid) : null;
  const a = src && data && auraFor ? auraActionOf(data, src, auraFor.actionId) : undefined;
  if (!src || !a || !data) return `<div class="pad-panel-in">${panelHead('Aura')}<p class="pad-status">That aura is no longer on the table.</p></div>`;
  const units = auraReachable(table.tokens, src, a);
  const ally = auraEffectsOf(a).some((e) => !e.enemy);
  return `<div class="pad-panel-in">${panelHead(a.name.en ?? a.id)}
    <p class="pad-lead">${esc(`Aura, Range ${auraReach(data, src, a)}. Tick who stands inside it on the table${ally ? `; ${src.label} itself always counts` : ''}.`)}</p>
    ${units.length ? units.map((u) => {
      const on = inAuraReach(src, a.id, u);
      return `<button class="pad-seat${on ? ' in' : ''}" data-act="aura-tick" data-uid="${u.uid}" aria-pressed="${on}"><span class="pad-seat-name">${esc(u.label)}</span><span class="pad-seat-tag">${on ? 'In reach' : esc(KIND_LABEL[u.kind])}</span></button>`;
    }).join('') : '<p class="pad-note">No unit it could reach is on the table.</p>'}
  </div>`;
}

// The auras that change this exchange's numbers (units.ts aurasAtRoll), lit as
// the record stands; only where no board measures them.
function auraChips(attacker: Token, defender: Token, a: CardAction | undefined, electronic: boolean): AuraAtRoll[] {
  return data && table.noBoard ? aurasAtRoll(data, table.tokens, attacker, defender, a, electronic) : [];
}

function auraRow(chips: AuraAtRoll[]): string {
  if (!chips.length) return '';
  return `<p class="pad-label pad-sec">Auras</p>
    <div class="pad-chips">${chips.map((c) => {
      const on = inAuraReach(c.src, c.act.id, c.unit);
      return `<button class="pad-chip${on ? ' on' : ''}" data-act="aura-at" data-src="${c.src.uid}" data-id="${esc(c.act.id)}" data-uid="${c.unit.uid}" aria-pressed="${on}">${esc(c.act.name.en ?? c.act.id)}<small>${esc(c.text)}</small></button>`;
    }).join('')}</div>`;
}

// ---------- declaring an attack (the Target panel's second step) ----------
//
// Picking the target used to set off up to nine dialogs in a row before any
// die was rolled (notices audit, 2026-09-28): the Shock walk, the shot, the
// arc, Grace Note, Stationary, Low Profile, [Two-Handed] and the Charge. They
// are one panel now (OTTO, 2026-09-29): every question that applies, each set
// to the answer its dialog led with, and one Attack, so the common case is
// the target and one tap. The shot's "outside the Forward Arc" and "Melee
// Locked" answers are gone: all they did was refuse the attack the player had
// just said it could not make.
// A Scan first, an Electronic Attack and an Interception ask nothing, but stop
// here too, one tap from the roll: their pick used to pay at once, so a
// mis-tapped row cost the Action (review, 2026-09-29).
interface DeclareRow {
  key: string;
  label: string;
  options: { id: string; label: string }[];
  // What the answer changes, said under the question.
  note?: string;
  // An answer the others rule out, with why (a Shock walk is Movement).
  grey?: Record<string, string>;
}
type DeclareKind = 'attack' | 'scan' | 'electronic' | 'intercept';
// `req`: the one request it answers. The dock, Escape or another Action's chip
// leave it behind, and one left behind is dropped, never committed against
// the wrong Action or a table since reset (review, 2026-09-29).
interface Declaring { kind: DeclareKind; req: TargetRequest; uid: number; actionId: string; defenderUid: number; granted: boolean; resumed: boolean; answers: Record<string, string> }
let declaring: Declaring | null = null;

// The Charge Token this Action could consume (4.14): a face-up one on the
// Part the Action comes from, when its text marks a [Charged] effect.
// A granted attack asks too: the KK9's Overwatch Strike hands a Mech a Firing
// Action, and 4.14 makes no exception for it (ruled R8; audit Phase 7, P7A 11).
function chargeSlotFor(attacker: Token, a: CardAction | undefined, actionId: string): { slot: string | number; label: string } | undefined {
  if (!a || !/\[Charged\]|\[充能\]/i.test(`${a.description?.en ?? ''} ${a.description?.zh ?? ''}`)) return undefined;
  return chargeableSlots(data!, attacker).find((x) => x.charged
    && tokenCards(data!, attacker).some((c) => String(c.slot) === String(x.slot) && (c.card.actions ?? []).some((y) => y.id === actionId)));
}

// What the table is asked about this attack, in the order the dialogs asked it.
function declareRows(attacker: Token, a: CardAction | undefined, defender: Token, d: Declaring): DeclareRow[] {
  const rows: DeclareRow[] = [];
  // Shock Attack X: "Before performing this Action, may move X grids." The
  // walk is Movement, so it spoils [Stationary] (audit Phase 4, E1). Made on
  // the table first; the line of sight below is judged from where it ends. The
  // walk as turn.ts reads it for every door (shockWalk).
  const shock = a && !d.resumed ? shockWalk(table, attacker, a) : 0;
  if (a && shock > 0) {
    // Led with the walk, as its dialog did: left unanswered, the row must not
    // pay a Stationary bonus the walk spoiled (review, 2026-09-29).
    rows.push({ key: 'shock', label: `Shock Attack ${shock}`, options: [{ id: 'moved', label: `Moved first, up to ${shock}` }, { id: 'no', label: 'Straight to it' }] });
  }
  const walked = rows[0]?.key === 'shock' && declared(rows[0], d) === 'moved';
  // A line of sight may pass a Terrain Object or a Unit, each giving +2 White,
  // both +4 (4.4.2). Melee claims no Protection, and with an Aerial Unit at
  // either end the line cannot be obstructed (4.5.2), so neither is asked.
  if (!(a?.type === 'Melee' || attacker.aerial || defender.aerial)) {
    rows.push({ key: 'sight', label: 'Line of sight', options: [{ id: '0', label: 'Clear' }, { id: '2t', label: 'Behind terrain +2' }, { id: '2u', label: 'Behind a unit +2' }, { id: '4', label: 'Both +4' }] });
  }
  // Named once, in the line above the questions, so the labels stay short.
  rows.push({ key: 'rear', label: 'Rear arc', options: [{ id: 'no', label: 'No' }, { id: 'yes', label: 'Yes, a back attack' }] });
  // What the board would have measured, asked instead (audit 2026-09-25): the
  // pad stands every unit on a placeholder cell. Only where the Action can
  // use the answer.
  if (a?.type === 'Firing' && attacker.kind === 'mech' && pilotCard(data!, attacker)?.id === 'LPA-23-2') {
    rows.push({ key: 'grace', label: 'Grace Note: within 3 grids', options: [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }] });
  }
  if (a && !guidedOn(table) && (stationaryBonus(a) || conditionalGrants(a).some((g) => g.when === 'stationary'))) {
    // A turn on the spot is Movement too (FAQ E3; audit Phase 4, E9).
    rows.push({
      key: 'still', label: 'Stationary this Opportunity',
      options: [{ id: 'still', label: 'Not moved or turned' }, { id: 'moved', label: 'Moved or turned' }],
      grey: walked ? { still: 'The Shock walk was Movement.' } : undefined,
    });
  }
  // Low Profile from an effect, which no board can read off positions (J12;
  // audit Phase 6, C4).
  if (a?.type === 'Firing' && effectLowProfileCould(data!, table.tokens, defender)) {
    rows.push({ key: 'lowprof', label: 'Low Profile from an effect', options: [{ id: 'no', label: 'No' }, { id: 'yes', label: 'Yes' }] });
  }
  // FAQ A16: [Two-Handed] may be declined. A granted attack (a Riposte, the
  // Overwatch Strike) too: its window applies the designation all the same,
  // and this row is the only place to decline it (audit Phase 7, P7A 11).
  const hands = a ? twoHandedUse(data!, attacker, a, boxHands(table.tasks, attacker.uid)) : null;
  if (hands) {
    rows.push({
      key: 'hands', label: 'Two-Handed', note: `${hands.note.replace(/^\[Two-Handed\]: /, '')}.`,
      options: [{ id: 'both', label: 'Both hands' }, { id: 'one', label: 'One-handed' }],
    });
  }
  // 4.14: a [Charged] effect applies only if the Token is consumed, and an
  // either/or line is spent on ONE arm (R7MG 556_A; audit Phase 2, C3/E9).
  const charged = chargeSlotFor(attacker, a, d.actionId);
  if (charged && a) {
    const arms = chargeChoices(a);
    rows.push({
      key: 'charge', label: `Charge on ${charged.label}`,
      options: arms.length
        ? [...arms.map((x) => ({ id: `arm:${x.id}`, label: `Consume: ${x.label}` })), { id: 'no', label: 'Keep it' }]
        : [{ id: 'yes', label: 'Consume it' }, { id: 'no', label: 'Keep it' }],
    });
  }
  return rows;
}

// A row's answer: the one chosen, or the one its dialog led with; never one
// the other answers rule out.
function declared(row: DeclareRow, d: Declaring): string {
  const want = d.answers[row.key] ?? row.options[0].id;
  if (!row.grey?.[want]) return want;
  return row.options.find((o) => !row.grey?.[o.id])?.id ?? want;
}

function declarePanel(d: Declaring): string {
  const t = unitOf(d.uid);
  const foe = unitOf(d.defenderUid);
  if (!t || !foe) return `<div class="pad-panel-in">${panelHead('Attack')}<p class="pad-status">That unit is gone.</p></div>`;
  const printed = actionOfUnit(t, d.actionId);
  if (d.kind !== 'attack') return declareStartPanel(d, t, foe, printed);
  const rows = declareRows(t, printed, foe, d);
  // The reach follows the Two-Handed answer: both hands may add Range.
  const handsRow = rows.find((r) => r.key === 'hands');
  const a = printed && handsRow && declared(handsRow, d) === 'both'
    ? twoHandedUse(data!, t, printed, boxHands(table.tasks, t.uid))?.action ?? printed
    : printed;
  const melee = a?.type === 'Melee';
  const extended = melee && (a?.range ?? 0) > 0;
  // A Melee Action's "--" is the Adjacent Grids; one printing a Range is
  // Extended Melee. Both need line of sight (4.6, 4.6.2, p.59; audit Phase 4,
  // D4; Phase 7, P7B 1), which the table judges.
  const range = melee
    ? (extended ? `Extended Melee, Range ${a!.range}` : 'Adjacent Grids')
    : a?.range !== undefined ? `Range ${actionRange(data!, table.tokens, t, a)}` : 'Range as printed';
  // The table's "In smoke" record, said where it decides the shot (audit
  // Phase 4, G12): no line of sight into or out of a Smoke Screen's Grid for a
  // Firing Action, an Aerial unit no exception (FAQ F1, F2).
  const smoked = a?.type === 'Firing' ? [t, foe].filter((u) => statusCount(u.statuses, 'smoke') > 0) : [];
  return `<div class="pad-panel-in">${panelHead(a?.name.en ?? 'Attack')}
    <p class="pad-lead">${esc(t.label)} attacks ${esc(foe.label)} · ${esc(range)}, judged on the table.</p>
    ${smoked.length ? `<p class="pad-note">${esc(smoked.map((u) => u.label).join(' and '))} ${smoked.length === 1 ? 'is' : 'are'} marked In smoke: no line of sight for a Firing Action.</p>` : ''}
    ${rows.map((r) => {
      const now = declared(r, d);
      return `<p class="pad-label pad-sec">${esc(r.label)}</p>
      ${r.note ? `<p class="pad-note pad-decl-note">${esc(r.note)}</p>` : ''}
      <div class="pad-chips">${r.options.map((o) => `<button class="pad-chip${o.id === now ? ' on' : ''}" data-act="decl" data-key="${esc(r.key)}" data-val="${esc(o.id)}"${greyWhy(!!r.grey?.[o.id], r.grey?.[o.id] ?? '')}>${esc(o.label)}</button>`).join('')}</div>`;
    }).join('')}
    ${auraRow(auraChips(t, foe, a, false))}
    <div class="pad-chips pad-decl-go">
      <button class="pad-btn primary" data-act="decl-go">Attack</button>
      <button class="pad-btn" data-act="decl-back">Another target</button>
    </div>
  </div>`;
}

// The one-tap kinds: what follows the pick, and the button that pays for it.
function declareStartPanel(d: Declaring, t: Token, foe: Token, a: CardAction | undefined): string {
  // "--" as printed: Punch/Kick carries its Range 0 now, and read "Range 0"
  // here like every Part "--" Melee (audit Phase 7, P7B 13). Otherwise the
  // effective Range, as the attack's own panel reads it: the free Scan reaches
  // as far as the attack (FAQ I18), which 032_A's [Stationary] makes 8, and
  // KeyHole's Amplify adds 1 to an Electronic Attack (audit Phase 7, P7C 12).
  const range = a?.range === 0 ? 'Range --' : a?.range !== undefined ? `Range ${actionRange(data!, table.tokens, t, a)}` : 'Range as printed';
  const lead = d.kind === 'scan'
    ? `${foe.label} is in Optical Camouflage, so ${t.label} Scans it first (${range}, judged on the table). Won, it is Revealed and the attack goes on; lost, the attack ends and the Action is spent.`
    : d.kind === 'intercept'
      ? `${t.label} intercepts ${foe.label}: in Range at its start or its landing, with a line clear of smoke, judged on the table.`
      : `${t.label} against ${foe.label} · ${range}, judged on the table.`;
  const smoke = d.kind === 'intercept' ? interceptSmokeWhy(t, foe) : null;
  const go = d.kind === 'scan' ? 'Scan' : d.kind === 'intercept' ? 'Intercept' : 'Counter-roll';
  return `<div class="pad-panel-in">${panelHead(a?.name.en ?? (d.kind === 'intercept' ? 'Intercept' : 'Attack'))}
    <p class="pad-lead">${esc(lead)}</p>
    ${d.kind === 'intercept' ? '' : auraRow(auraChips(t, foe, a, true))}
    <div class="pad-chips pad-decl-go">
      <button class="pad-btn primary" data-act="decl-go"${greyWhy(!!smoke, smoke ?? '')}>${go}</button>
      <button class="pad-btn" data-act="decl-back">Another target</button>
    </div>
  </div>`;
}

// Picking the target opens its declaration in the same panel: an attack's
// questions, or for a camouflaged target (Scanned first, 4.12.2, FAQ I12), an
// Electronic Attack or an Interception, what follows and one button.
function pickTarget(req: TargetRequest, attacker: Token, defender: Token): void {
  const scan = req.mode === 'attack' && !req.granted && !req.resumed && (defender.statuses ?? []).includes('camouflage');
  const kind: DeclareKind = req.mode === 'intercept' ? 'intercept' : req.mode === 'electronic' ? 'electronic' : scan ? 'scan' : 'attack';
  declaring = { kind, req, uid: attacker.uid, actionId: req.actionId, defenderUid: defender.uid, granted: !!req.granted, resumed: !!req.resumed, answers: {} };
  render();
}

// Attack: the answers become the verdict, the Action is paid, the window opens.
function commitDeclared(): void {
  const d = declaring;
  if (!d || !data) return;
  if (d.req !== targetFor) { declaring = null; render(); return; }
  const attacker = unitOf(d.uid);
  const defender = unitOf(d.defenderUid);
  declaring = null;
  targetFor = null;
  panel = null;
  render();
  if (!attacker || !defender) return;
  if (d.kind === 'scan') { void scanFirst(attacker, d.actionId, defender); return; }
  if (d.kind === 'intercept') { void askTableAndIntercept(attacker, d.actionId, defender); return; }
  if (d.kind === 'electronic') { void askTableAndElectronic(attacker, d.actionId, defender); return; }
  const a = actionOfUnit(attacker, d.actionId);
  const rows = declareRows(attacker, a, defender, d);
  const ans = (key: string): string | undefined => {
    const r = rows.find((x) => x.key === key);
    return r ? declared(r, d) : undefined;
  };
  const sight = ans('sight') ?? '0';
  const still = ans('still');
  const grace = ans('grace');
  const lowprof = ans('lowprof');
  const charge = ans('charge');
  const verdict: TableVerdict = {
    chargeSpent: !!charge && charge !== 'no',
    ...(charge?.startsWith('arm:') ? { chargeChoice: charge.slice(4) } : {}),
    protection: sight === '4' ? 4 : sight.startsWith('2') ? 2 : 0,
    protectionFrom: sight === '4' ? 'both' : sight === '2u' ? 'unit' : sight === '2t' ? 'terrain' : undefined,
    backAttack: ans('rear') === 'yes',
    ...(grace !== undefined ? { graceNote: grace === 'yes' } : {}),
    ...(still !== undefined ? { stationary: still === 'still' } : {}),
    ...(ans('hands') === 'one' ? { twoHanded: 'declined' as const } : {}),
    ...(lowprof !== undefined ? { effectLowProfile: lowprof === 'yes' } : {}),
  };
  payAndOpenAttack(attacker, d.actionId, defender, verdict, {
    granted: d.granted, resumed: d.resumed, shocked: ans('shock') === 'moved',
    chargeSlot: verdict.chargeSpent ? chargeSlotFor(attacker, a, d.actionId) : undefined,
  });
}

// The attack declared: in a guided game the Action is paid for first, and a
// refusal is the engine's answer with the window shut; Freeform opens it
// outright.
function payAndOpenAttack(
  attacker: Token, actionId: string, defender: Token, verdict: TableVerdict,
  o: { granted: boolean; resumed: boolean; shocked: boolean; chargeSlot?: { slot: string | number } },
): void {
  const a = actionOfUnit(attacker, actionId);
  attackDepth = historyDepth();
  const lent = lentPay(attacker, actionId);
  // A Punch/Kick names its Part (ruled R3); a granted one costs no Ticks.
  const part = o.granted ? undefined : commonKey(attacker, a);
  if (guidedOn(table) && !o.resumed && !send({ kind: 'performAction', seat: attacker.side, uid: attacker.uid, actionId, ...(o.granted ? { granted: true } : verdict.twoHanded ? {} : bothHands(attacker, actionId)), ...lent, ...(part ? { partKey: part } : {}) })) return;
  // Freeform takes the same cost off the bar. A granted attack (a Riposte)
  // costs no Ticks, and a resumed one was paid before its Scan.
  if (!o.granted && !o.resumed) spendFree(attacker, actionId, lent.partKey ?? part);
  // The walk recorded as this Action's own Movement, now the Action is paid:
  // a free move rides only an Action already performed. Checked first, so a
  // granted Riposte, which owes no Movement, records nothing and shows no error.
  if (o.shocked && guidedOn(table)) {
    const walk: Command = { kind: 'maneuver', seat: attacker.side, uid: attacker.uid, to: { col: 0, row: 0 }, free: true, actionId, chain: 'join' };
    if (check(data!, table, walk).ok) send(walk);
  }
  if (verdict.chargeSpent && o.chargeSlot) send({ kind: 'setCharge', seat: attacker.side, uid: attacker.uid, slot: String(o.chargeSlot.slot), on: false, ...(guidedOn(table) ? { chain: 'join' as const } : {}) });
  panel = 'combat';
  render();
  if (!beginAttack(attacker, actionId, defender, verdict)) { panel = null; render(); return; }
  freeformSilence(attacker, a);
}

// A target at a glance, for picking one: its Stance, the Tokens it wears
// (Fragile is what a combo is looking for) and what it has already lost.
function targetState(u: Token): string {
  const out: string[] = [];
  if (u.kind === 'mech' && u.stance) out.push(u.stance.charAt(0).toUpperCase() + u.stance.slice(1));
  for (const { def, n } of statusStacks(u.statuses)) out.push(n > 1 ? `${def.label} ×${n}` : def.label);
  const states = Object.values(u.partStates ?? {});
  const gone = states.filter((x) => x === 'destroyed').length;
  const hurt = states.filter((x) => x === 'damaged').length;
  if (gone) out.push(`${gone} destroyed`);
  if (hurt) out.push(`${hurt} damaged`);
  return out.join(' · ');
}

function targetPanel(): string {
  if (declaring && declaring.req !== targetFor) declaring = null;
  if (declaring) return declarePanel(declaring);
  const t = targetFor ? unitOf(targetFor.uid) : null;
  if (!t) return `<div class="pad-panel-in">${panelHead('Target')}<p class="pad-status">Nothing to attack with.</p></div>`;
  // Its own Parts, the Common Actions, or a lent Load's.
  const a = actionOfUnit(t, targetFor!.actionId);
  const mode = targetFor?.mode;
  const enemies = table.tokens.filter((u) => u.side !== t.side && u.deployed !== false
    && (u.partStates[u.kind === 'mech' ? 'torso' : 'main'] ?? 'intact') !== 'destroyed'
    && !(mode === 'attack' && a?.type === 'Melee' && u.aerial && !u.mine)
    // An Interception answers a projectile or a flyer (4.9): a Projectile
    // counts as Aerial while it is Launched, whatever it is (4.7.2), and with
    // no board the table says which one was (audit Phase 5, B1). An
    // Electronic Value of "-" cannot Respond (4.11.2).
    && !(mode === 'intercept' && !u.aerial && u.kind !== 'projectile' && !interceptOwedAt(table, t.uid, targetFor?.actionId ?? '', u.uid))
    && !(mode === 'electronic' && electronicDash(data!, u))
    // The unit types the card prints ("Mech/Drone", "Drone/Projectile"), and
    // for a Scan only a unit it could change: it offered every enemy (audit
    // Phase 3, D5 and A5).
    && !(mode === 'electronic' && a && (electronicTargetWhy(a, u) || (isScanAction(a) && !scannable(u))))
    && (targetFor?.only === undefined || u.uid === targetFor.only)
    // PDRH-202_B Link Shock: only a unit this one Tethers.
    && !(mode === 'attack' && a && linkShockOf(a) && !tetheredBy(t, u)));
  // HIGHLIGHT (6.2.1): a Firing Action that can target a Highlighted enemy must
  // target it (FAQ J18: Firing only). The table judges who it can target, so
  // the rule is stated and the Highlighted listed first (audit Phase 3, E1).
  // No board: an aura's Low Profile is the table's to say, so it is not read
  // off placeholder cells (audit Phase 6, C4).
  const lit = mode === 'attack' && a?.type === 'Firing' ? enemies.filter((u) => hasHighlight(data!, table.tokens, u, { shooter: t, noBoard: true })) : [];
  if (lit.length) enemies.sort((x, y) => Number(lit.includes(y)) - Number(lit.includes(x)));
  return `<div class="pad-panel-in">${panelHead(mode === 'intercept' ? 'Intercept' : a?.name.en ?? 'Attack')}
    <p class="pad-lead">${esc(t.label)} · pick the target.</p>
    ${a?.speed === 'auto' ? `<p class="pad-note">An Automatic Action takes the nearest enemy in Range${a.type === 'Firing' || a.type === 'Melee' ? ', in sight and in its Forward Arc' : ''}${a.type === 'Firing' ? ', a Highlighted one first' : ''}${isElectronicAttack(a) ? ', measured from a Repeater too' : ''}. With none, it may take the nearest Breakable Terrain (3.5.2, FAQ O9).</p>` : ''}
    ${lit.length ? `<p class="pad-note">${esc(lit.map((u) => u.label).join(', '))} ${lit.length === 1 ? 'has' : 'have'} Highlight: if this Firing Action can target ${lit.length === 1 ? 'it' : 'one of them'} on the table, it must (6.2.1).</p>` : ''}
    ${enemies.length
      ? enemies.map((u) => {
        // A camouflaged target is Scanned first (4.12.2), so the row says so
        // and the pick starts the Scan; an Interception greys what smoke forbids.
        const scan = mode === 'attack' && !targetFor?.granted && !targetFor?.resumed && (u.statuses ?? []).includes('camouflage');
        const smoke = mode === 'intercept' ? interceptSmokeWhy(t, u) : null;
        return `<button class="pad-seat" data-act="pick-target" data-uid="${u.uid}"${greyWhy(!!smoke, smoke ?? '')}>
          <span class="pad-seat-name">${esc(u.label)}${targetState(u) ? `<small class="pad-seat-toks">${esc(targetState(u))}</small>` : ''}</span><span class="pad-seat-tag">${scan ? 'Scan first' : esc(KIND_LABEL[u.kind])}</span></button>`;
      }).join('')
      : `<p class="pad-note">${table.tokens.some((u) => u.side !== t.side && u.deployed !== false) ? 'No enemy unit on the table can be picked for this.' : 'No enemy unit on the table.'}</p>`}
  </div>`;
}

// A Passive that detonates on a trigger the table judges: it rolls dice or
// says Explosion / Detonation in its text.
function blastsOnItsOwn(a: CardAction): boolean {
  return !!((a.yellowDice ?? 0) || (a.redDice ?? 0)) || /detonat|explosion|引爆|爆炸/i.test(`${a.description?.en ?? ''} ${a.description?.zh ?? ''}`);
}

// A launch: the Action is paid in a Guided game, then one `launch` per
// projectile in the volley (4.7.1), each spending its Ammo Token (4.13). The
// projectiles land on the placeholder cell; the table places them.
// 292_A's other half: an empty Bit Port Recovers a Bit, and its Token comes
// back (ruling I23). With no board the table says which Bit, so any of this
// squad's may be named; the Action is paid first, the way a launch is (audit
// Phase 5, H1).
async function recoverFrom(t: Token, actionId: string): Promise<void> {
  if (!data) return;
  const action = tokenCards(data, t).flatMap((c) => c.card.actions ?? []).find((x) => x.id === actionId);
  if (!action) return;
  const bits = bitsToRecover(data, table.tokens, t, action, true);
  if (!bits.length) return;
  const pick = bits.length === 1 ? String(bits[0].uid) : await choiceDialog({
    title: 'Which Bit comes back?',
    choices: bits.map((b) => ({ id: String(b.uid), label: b.label })),
  });
  if (pick === null) return;
  if (guidedOn(table) && !send({ kind: 'performAction', seat: t.side, uid: t.uid, actionId })) return;
  const paid = guidedOn(table) || spendFree(t, actionId);
  send({ kind: 'recoverBit', seat: t.side, uid: t.uid, actionId, targetUid: Number(pick), ...(paid ? { chain: 'join' as const } : {}) });
}

async function launchFrom(t: Token, actionId: string, cardId: string): Promise<void> {
  if (!data) return;
  // Its own Parts, or a lent Load's (actionOfUnit).
  const action = actionOfUnit(t, actionId);
  if (!action) return;
  // Volley X: the repeats are optional (4.7.3 step 3), so a volley may be
  // smaller than printed. Asked BEFORE the Action is paid, so backing out is
  // free, and never for more than the Ammo left.
  // Every magazine that can pay, the Pod's and then an Ammunition Pack's under
  // 086_B, the same count launch() itself works to (audit Phase 2, C6).
  const ammo = ammoAvailable(data, table, t, actionId);
  // volleyFor: Opal's Projectile Actions at Projectile Timing count as
  // Volley 2 (UN parts list 1.04). The running Opportunity, guided or free.
  const opp = guidedOn(table) ? (table.script?.opp?.uid === t.uid ? table.script.opp : null) : freeTicksOn(t) ? freeOpp(t) : null;
  const volley = volleyFor(data, t, action, opp);
  const most = Math.min(volley, ammo ?? Infinity);
  let count = Math.max(1, most);
  if (most > 1) {
    const pick = await choiceDialog({
      title: `${action.name.en || 'Volley'} · Volley ${volley}`,
      body: 'How many are launched?',
      choices: Array.from({ length: most }, (_, i) => most - i).map((k, i) => ({ id: String(k), label: String(k), primary: i === 0 })),
    });
    if (pick === null) return;
    count = Number(pick);
  }
  const lent = lentPay(t, actionId);
  if (guidedOn(table) && !send({ kind: 'performAction', seat: t.side, uid: t.uid, actionId, ...bothHands(t, actionId), ...lent })) return;
  const card = data.byId.get(cardId);
  const before = new Set(table.tokens.map((x) => x.uid));
  let n = 0;
  // Every launch after the first command of the tap joins it: the Action
  // that paid (Guided), the Ticks it took off the bar (Freeform), or else the
  // volley's first shot.
  const paid = guidedOn(table) || spendFree(t, actionId, lent.partKey);
  for (let i = 0; i < count; i++) {
    if (!send({ kind: 'launch', seat: t.side, uid: t.uid, actionId, cardId, to: { col: 0, row: 0 }, facing: t.facing, ...(paid || i > 0 ? { chain: 'join' as const } : {}) })) break;
    n++;
  }
  // Counted off the table: a Missile Group lands as several Units (6.2).
  const units = table.tokens.filter((x) => !before.has(x.uid)).length;
  if (n) toast(`${t.label}: ${card ? cardName(card) : 'projectile'}${units > 1 ? ` ×${units}` : ''} launched.`);
  // 4.9: a Launch owes Interception from every enemy in Range of the launch
  // or its Landing Point. The table judges the Range, so the pad names who
  // could owe one, and asks before an Immediate Detonation (audit Phase 5, B7).
  const guards = n && projectileDelivery(action) === 'launch' ? interceptorsAgainst(data, table.tokens, t.side) : [];
  if (guards.length) toast(`Interception may be owed (4.9): ${guards.map((g) => g.label).join(', ')}, if in Range of ${t.label} or the Landing Point.`, 'table');
  // 4.7.4: an Immediate Projectile detonates as it lands, so its Detonation
  // opens here, one landed Projectile after another.
  const now = card ? immediateDetonation(card) : null;
  if (now) {
    const landed = table.tokens.filter((x) => !before.has(x.uid) && x.cardId === cardId).map((x) => x.uid);
    detonateQueue = landed.map((uid) => ({ uid, actionId: now.id, joined: n > 0, ask: guards.length > 0 }));
    nextDetonation();
  }
}

// Immediate Projectiles waiting their turn to detonate (a volley of grenades).
// `joined`: the detonation is part of the tap that launched it, so its
// first command chains to the launch for Undo.
// `ask`: an enemy that could Intercept it was in play, so the table says
// whether it came through first (4.9; audit Phase 5, B7).
// `martyr`: a unit detonating as it is destroyed, which is dead by then.
let detonateQueue: { uid: number; actionId: string; joined?: boolean; ask?: boolean; martyr?: boolean }[] = [];
function nextDetonation(): void {
  if (detonating) return;
  const next = detonateQueue.shift();
  if (!next) return;
  const proj = unitOf(next.uid);
  if (!proj || (isDead(proj) && !next.martyr)) { nextDetonation(); return; }
  if (!next.ask) { void detonate(proj, next.actionId, next.joined); return; }
  void choiceDialog({
    title: `${proj.label}: Interception first`,
    body: 'It detonates as it lands, once any Interception it triggered is resolved on the table (4.7.4, 4.9).',
    choices: [{ id: 'yes', label: 'It came through', primary: true }, { id: 'no', label: 'It was shot down' }],
    stacked: true,
  }).then((pick) => {
    if (pick === 'no') {
      if (send({ kind: 'despawn', seat: proj.side, uid: proj.uid, targetUid: proj.uid, ...(next.joined ? { chain: 'join' as const } : {}) })) toast(`${proj.label} was shot down before its Detonation (4.9).`);
      nextDetonation();
      return;
    }
    void detonate(proj, next.actionId, next.joined);
  });
}

// Under More: every destroyed unit, folded, the ones already off the strip
// first. A row opens the unit's sheet.
function destroyedList(): string {
  const dead = table.tokens.filter(isDead);
  if (!dead.length) return '';
  const row = (u: Token) => `<button class="pad-seat" data-act="unit" data-uid="${u.uid}">
      <span class="pad-seat-name">${esc(u.label)}</span>
      <span class="pad-seat-tag">${esc(sideName(u.side))}${swept(u) ? '' : ' · this round'}</span></button>`;
  return `<details class="pad-fold"><summary class="pad-label pad-sec">Destroyed<b>${dead.length}</b></summary>
    ${[...dead.filter(swept), ...dead.filter((u) => !swept(u))].map(row).join('')}</details>`;
}

// The window's panel: one root the helper mounts into and keeps across
// redraws. Its markup never changes, so paint() never replaces the root.
function combatPanel(): string {
  return `<div class="pad-panel-in pad-combat"><div id="combat-body"></div><div id="ew-body"></div></div>`;
}

// n Yellow dice: the server's in a room, so both phones watch the same faces
// land; this phone's own solo. The Hits per die come from the printed faces.
// Every roll the pad makes comes through here, as die FACES. Three sources:
// the table's own dice read off and entered (the Dice setting), the server's
// in a room - a client that generates its own faces could simply choose them -
// and the pad's otherwise. A room still notes the roll when the dice were the
// table's, so Undo is sealed the same way whoever threw them.
async function rollDice(pool: Record<string, number>, label: string | undefined, kind: 'pool' | 'hits', groups?: RollGroup[]): Promise<RolledDie[]> {
  const dice = data?.dice;
  // The first-player roll and the Electronic Counter-roll come through here,
  // and the pad needs their numbers to go on - who plays first, who won the
  // contest - so at the table these are entered rather than left hands-off.
  // Backing out asks again: the roll cannot be skipped.
  if (table.tableDice && dice) {
    let entered = await askTableRoll(dice, pool, label, groups);
    while (entered === null) entered = await askTableRoll(dice, pool, label, groups);
    if (view.room && view.seat) send({ kind: 'noteRoll', seat: mySeat(), what: label ?? 'dice' });
    return entered;
  }
  if (view.room && view.seat) {
    const rolled = await relay.rollDice(pool, label, kind);
    send({ kind: 'noteRoll', seat: mySeat(), what: label ?? 'dice' });
    return rolled;
  }
  return Object.entries(pool).flatMap(([color, n]) =>
    Array.from({ length: n ?? 0 }, () => ({ color, face: Math.floor(Math.random() * (dice?.dice[color as DieColor]?.sides ?? 6)) })));
}

// Yellow dice, as face indices.
async function rollFaces(n: number, label: string, groups?: RollGroup[]): Promise<number[]> {
  try {
    return (await rollDice({ yellow: n }, label, 'hits', groups)).map((d) => d.face);
  } catch {
    toast('The server did not answer the roll.', 'system');
    return [];
  }
}

// Yellow dice, as the Hits each one shows: the first-player roll.
async function rollHits(n: number, label: string): Promise<number[]> {
  const yellow = data?.dice?.dice.yellow;
  const idx = await rollFaces(n, label);
  if (!yellow) return idx.map(() => 1);
  return idx.map((i) => countHits([yellow.faces[i] ?? []]));
}

// The damage ladder, freeplay's rule exactly: a Part with no Structure has no
// Damaged step and goes straight to Destroyed, and the cycle wraps so a state
// set by mistake costs one more tap rather than an Undo.
function nextState(t: Token, slot: PartSlot | 'main'): PartState {
  const st = t.partStates[slot] ?? 'intact';
  if (st === 'intact') return structureOf(data!, t, slot) > 0 ? 'damaged' : 'destroyed';
  if (st === 'damaged') return 'destroyed';
  return 'intact';
}

// A token as it is PRINTED. tokenFace picks the face the board would draw - a
// decaying token flips green/yellow to red - so the pad and the board show a
// unit wearing the same thing.
function tokenArt(id: string, expiring: boolean): string {
  const def = STATUS_BY_ID.get(id);
  const face = tokenFace(id, def?.decay, expiring);
  return face.art ? tokenPrintUrl(face.art) : '';
}

// ---------- the table bar ----------

// WHO HAS PRESSED CONTINUE. The Match Centre's phase turn is a two-player
// agreement, and OTTO wants the pad's to be one too: one player reading a
// card is not a player who agreed to move on. The engine's own agreement
// lives inside the guided script, which a record sheet has no way to satisfy
// (it would also wait for a designation loop nobody runs here), so the pad
// runs the same agreement itself on `state.ready`, which setReady writes and
// advancePhase clears. Solo has nobody to agree with and turns the phase.
function roundLimit(): number {
  return table.roundLimit ?? 5;
}

// Past the last round's End Phase the game is over: the round counter stands
// one past the limit, which travels with the table, so both phones agree.
// Over: past the last round, a squad conceded (ruling I1), or VIP's fallen
// Commander once that round is scored (ruling I2; audit Phase 6, B2, B8).
// A strict guided game runs its phases in order: the engine refuses a jump
// back or a reset there, so the controls say so in their place (audit Phase
// 6, B5).
function strictLock(): string | null {
  return table.script?.strict && normaliseSetup(table.setup)?.stage === 'done'
    ? 'A strict game runs its phases in order. Use Undo to take a step back.'
    : null;
}

// A squad gives up. FAQ P21 has a game run its rounds even with one side wiped
// out, so this is the table's one early end (ruling I1; audit Phase 6, B8).
async function concedeGame(): Promise<void> {
  const choices = solo
    ? [
        { id: 's1', label: `${sideName('s1')} concedes` },
        { id: 's2', label: `${sideName('s2')} concedes` },
        { id: '', label: 'Keep playing', cancel: true },
      ]
    : [{ id: mySeat(), label: 'Concede', danger: true }, { id: '', label: 'Keep playing', cancel: true }];
  const pick = await choiceDialog({
    title: 'Concede the game?',
    body: 'The squad that gives up loses and the other wins, whatever the score. Losing every unit does not end a game (FAQ P21), so this is the one way to stop early.',
    choices,
    stacked: true,
  });
  if (pick !== 's1' && pick !== 's2') return;
  if (send({ kind: 'concede', seat: pick })) toast(`${sideName(pick)} conceded. The game is over.`);
}

function gameOver(): boolean {
  if (table.round.n > roundLimit()) return true;
  if (normaliseTasks(table.tasks).conceded) return true;
  return !!data && vipFallen(data, table) && roundScored();
}

// This round's Tasks settled: the Guided End step, or the Freeform Award's key.
function roundScored(): boolean {
  return (table.script?.endDone ?? []).includes(`${table.round.n}:end:tasks`)
    || normaliseTasks(table.tasks).scored.includes(`pad-round:${table.round.n}`);
}

// The round's Award, from the Tasks sheet and from the Guided End Phase's
// Check Tasks, which ticked the step and threw the score away (audit Phase 6,
// D7). The round limit or a fallen VIP Commander settles the end-of-game
// Tasks too (ruling I2). True when nothing was owed or it was paid.
function awardRound(): boolean {
  if (!data) return false;
  const got = previewScore(data, table, gameEndsThisRound(data, table), { settle: false, zoneCells: () => [] });
  if (!got.lines.length) return true;
  return send({ kind: 'award', seat: mySeat(), vp: { s1: got.s1, s2: got.s2 }, keys: [...got.lines.map((l) => l.key).filter((k): k is string => !!k), `pad-round:${table.round.n}`] });
}

function scaleOf(): { name: string; points: number } {
  const s = SCALES.find((x) => x.id === (table.scale ?? 'standard')) ?? SCALES[1];
  return { name: s.name, points: s.points };
}

// The phase turn. ENTERING the End Phase runs its Remove Units and Token
// Management (3.7.1, 3.7.2), so the round's Award on the Tasks sheet comes
// after both, in the book's order (audit Phase 6, B3).
function advanceCmd(seat: Side): Command {
  return { kind: 'advancePhase', seat, sweep: table.round.phase === PHASES.length - 2 };
}

function afterAdvance(): void {
  toast(gameOver() ? 'Game over.' : `${PHASES[table.round.phase]} Phase, round ${table.round.n}.`);
  // A round has just ended: the Valkyrie's Appease (askAppease).
  if (table.round.phase === 0 && !gameOver()) void askAppease();
}

function readiness(): { me: boolean; them: boolean } {
  const r = table.ready ?? {};
  return { me: !!r[mySeat()], them: !!r[otherSeat()] };
}

// Turns the phase once BOTH are ready - from ONE seat only. Both pads see the
// pair complete, one on its own press and one on the other's arriving, and
// two advancePhase commands would turn the phase twice. Seat 1 is the one
// that sends; seat 2's press is a setReady that seat 1 answers.
function maybeAdvance(): void {
  if (!view.room) return;
  if (wantsGuided() && !guidedOn(table)) return;
  if (guidedOn(table) && !continueAllowed(guide)) return;
  const rd = readiness();
  if (!rd.me || !rd.them || mySeat() !== 's1') return;
  if (send(advanceCmd('s1'))) afterAdvance();
}

function pressContinue(): void {
  if (gameOver()) return;
  if (guidedOn(table) && !continueAllowed(guide)) return;
  if (!view.room) {
    if (send(advanceCmd(mySeat()))) afterAdvance();
    return;
  }
  const me = mySeat();
  if (readiness().me) {
    // A second tap takes the readiness back, for the player who pressed
    // early and then found a Token to place.
    if (send({ kind: 'setReady', seat: me, ready: false })) toast('Not ready yet.');
    return;
  }
  if (!send({ kind: 'setReady', seat: me, ready: true })) return;
  if (!readiness().them) toast(`Waiting for ${sideName(otherSeat())} to continue.`);
  maybeAdvance();
}

function barHtml(): string {
  const room = view.room;
  const me = mySeat();
  const them = otherSeat();
  const vp = normaliseTasks(table.tasks).vp;
  let who: string;
  if (view.status === 'offline' && room) who = '<span class="pad-bar-warn">Reconnecting…</span>';
  else if (catchingUp) who = '<span class="pad-bar-dim">Catching up…</span>';
  else if (room) {
    // SOLO or MULTI and nothing more (OTTO, 2026-10-17), to make room for the
    // ORDER chip without cutting the text off. The other player's name is on
    // the dock and the room's code in the More panel; the dot still says
    // whether they are here.
    const name = room.seats[them];
    who = `<span class="pad-dot${room.online[them] ? ' on' : ''}"></span><span class="pad-bar-name" title="${esc(name ?? room.id)}">Multi</span>`;
  } else who = '<span class="pad-bar-name pad-bar-dim">Solo</span>';
  const r = table.round;
  const rd = readiness();
  if (gameOver()) {
    return `<a class="ui-home" href="../"><b>‹</b>EMBER</a>
    <div class="pad-bar-l" data-act="dock" data-dock="more" role="button">${who}</div>
    <button class="pad-bar-round over" data-act="dock" data-dock="tasks"><b>Game over</b><small>${roundLimit()} rounds</small></button>
    <button class="pad-bar-vp" data-act="dock" data-dock="tasks" title="Tasks and score">
      <b style="color:${sideColour(me)}">${vp[me]}</b><span>:</span><b style="color:${sideColour(them)}">${vp[them]}</b>
    </button>`;
  }
  // A table on the Season Rules says so under the phase, in the Season's blue,
  // so a Stabilize System costing 2 Ticks is never a surprise. Short ("S1.04")
  // and on a line of its own with the Continue hint: beside the phase it
  // pushed the chip, and the score after it, off the side of a phone (player
  // feedback, 2026-11-25).
  const season = data ? tableSeason(data, table) : undefined;
  // In a room the chip is the Continue of a two-player agreement, and says
  // where the agreement stands; solo it simply turns the phase.
  const guided = guidedOn(table);
  const stalled = guided && !continueAllowed(guide);
  const state = stalled ? ' off' : !room ? '' : rd.me && !rd.them ? ' wait' : rd.them && !rd.me ? ' go' : '';
  // Solo Guided says Continue too: the strip's notes point here.
  const hint = !room ? (guided && !stalled ? '<em>Continue</em>' : '') : rd.me && !rd.them
    ? `<em>waiting for ${esc(sideName(them))}</em>`
    : rd.them && !rd.me ? `<em>${esc(sideName(them))} is ready</em>` : '<em>Continue</em>';
  const seasonTag = season
    ? `<span class="pad-bar-season" title="${esc(season.label)} rules: optional, not the main rules">${esc(seasonShort(season.label))}</span>`
    : '';
  const sub = seasonTag || hint ? `<span class="pad-bar-sub">${seasonTag}${hint}</span>` : '';
  const roundLabel = `<b>R${r.n}<i>/${roundLimit()}</i></b><span class="pad-bar-rt"><small>// ${esc(PHASES[r.phase] ?? '')}</small>${sub}</span>`;
  // The way on is this chip, which a Guided player did not always find (OTTO,
  // 2026-09-29): while a tap turns the phase it wears the site's go chevron
  // (ui.css .ui-go), and loses it while the step on the sheet holds it.
  const go = guided && !stalled ? '<span class="ui-go" aria-hidden="true">›</span>' : '';
  const orderChip = `<button class="pad-bar-order" data-act="order" aria-label="Turn order" title="Turn order">${ICON_ORDER}<span>Order</span></button>`;
  return `<a class="ui-home" href="../"><b>‹</b>EMBER</a>
    <div class="pad-bar-l" data-act="dock" data-dock="more" role="button">${who}</div>
    ${orderChip}
    <button class="pad-bar-round${state}" data-act="phase"${stalled ? greyWhy(true, 'Finish the step on the sheet first.') : ` title="${room ? (rd.me ? 'Waiting for the other player. Tap again to take it back.' : 'Ready to move on') : 'Next phase'}"`}>
      ${roundLabel}${go}
    </button>
    <button class="pad-bar-vp" data-act="dock" data-dock="tasks" title="Tasks and score">
      <b style="color:${sideColour(me)}">${vp[me]}</b><span>:</span><b style="color:${sideColour(them)}">${vp[them]}</b>
    </button>`;
}

// A card that performs Two-Handed at a shorter length is charged that length,
// which the printed capsule does not show: said on the row when it differs.
function twoHandedLength(t: Token, a: CardAction): string {
  if (!data) return '';
  const used = twoHandedUse(data, t, a, boxHands(table.tasks, t.uid))?.action;
  const len = used ? lengthOf(used) : undefined;
  return len && len !== lengthOf(a) ? `Two-Handed: ${LENGTH_NAME[len]}` : '';
}

// ---------- the turn order (OTTO, 2026-10-17/22; order.ts) ----------

// The bar's ORDER chip and the Guided strip's track open it. A row is the way
// to that unit's sheet, as a tab on the strip is.
function openOrder(): void {
  if (!data) return;
  const inner = orderSheetHtml(data, table, guidedOn(table), { esc, sideName })
    + '<button class="dlg-close" data-close aria-label="Close">✕</button>';
  openDialog(inner, (panel, close) => {
    panel.querySelectorAll<HTMLElement>('[data-act="order-unit"]').forEach((row) =>
      row.addEventListener('click', () => {
        const u = unitOf(Number(row.dataset.uid));
        close();
        if (!u) return;
        picks[u.side] = u.uid;
        selectSide(u.side);
      }),
    );
  }, undefined, 'dlg-sheet pad-order-sheet');
}

// ---------- the unit strip ----------

function stripHtml(s: Side = shownSide()): string {
  const units = stripUnits(s);
  const t = unitFor(s);
  const colour = sideColour(s);
  if (!units.length) {
    return `<span class="pad-strip-empty">${s === mySeat() ? 'No units yet' : `${esc(sideName(s))} has no units yet`}</span>`;
  }
  const chip = (u: Token, sub = false) => `<button class="pad-tab${sub ? ' sub' : ''}${u.uid === t?.uid ? ' on' : ''}${isDead(u) ? ' dead' : ''}" style="--side:${colour}"
      data-act="unit" data-uid="${u.uid}"><span class="pad-tab-dot"></span>${esc(chipName(u))}</button>`;
  // Several of one card fold into one chip; it opens in place, and stays open
  // while one of its members is the sheet.
  const groups = new Map<string, Token[]>();
  for (const u of units) { const k = groupKey(u); if (k) groups.set(k, [...(groups.get(k) ?? []), u]); }
  const drawn = new Set<string>();
  return units.map((u) => {
    const k = groupKey(u);
    const g = k ? groups.get(k) ?? [] : [];
    if (!k || g.length < 2) return chip(u);
    if (drawn.has(k)) return '';
    drawn.add(k);
    const open = openGroup === k || (closedGroup !== k && g.some((m) => m.uid === t?.uid));
    const alive = g.filter((m) => !isDead(m)).length;
    const card = data?.byId.get(u.cardId);
    const head = `<button class="pad-tab group${open ? ' open' : ''}${!alive ? ' dead' : ''}" style="--side:${colour}" data-act="group" data-key="${esc(k)}" aria-expanded="${open}">
      <span class="pad-tab-dot"></span>${esc(card ? cardName(card) : u.label)}<b>×${g.length}</b><i>${open ? '▴' : '▾'}</i></button>`;
    return head + (open ? g.map((m) => chip(m, true)).join('') : '');
  }).join('');
}

// A Mech on the strip goes by its PILOT: two Mechs on the same Torso share a
// name, two pilots never do. The sheet's own title stays the unit's label.
function chipName(u: Token): string {
  if (u.kind !== 'mech' || !data) return u.label;
  const pilot = pilotCard(data, u);
  return pilot ? cardName(pilot) : u.label;
}

// ---------- the sheet ----------

function sheetHtml(s: Side = shownSide()): string {
  drawSide = s;
  if (!data) {
    return `<div class="pad-sheet-in"><p class="pad-status">${dataError ? esc(dataError) : 'Loading the card database…'}</p></div>`;
  }
  const t = unitFor(s);
  const top = `${errHtml()}`;
  if (!t) {
    const mineSide = solo || s === mySeat();
    return `<div class="pad-sheet-in">${top}
      <div class="pad-empty">
        <p class="pad-lead">${mineSide ? 'Nothing on this side of the table yet.' : `Waiting for ${esc(actorName(s))} to add a squad.`}</p>
        ${mineSide ? `<button class="pad-btn primary" data-act="add-squad" data-side="${s}">Add a squad</button>` : ''}
      </div>
    </div>`;
  }
  const mine = canCommand(t);
  const yours = t.side === mySeat();
  const link = t.link ?? 0;
  // A Mech whose Torso is destroyed is out of the game (4.4.4): no Link to
  // spend, no Stance to hold, no Ammo or Charge to track. The Parts stay, for
  // the record, and the damage marks still work.
  const wrecked = (t.partStates[t.kind === 'mech' ? 'torso' : 'main'] ?? 'intact') === 'destroyed';
  const isMech = t.kind === 'mech' && !wrecked;
  return `<div class="pad-sheet-in">${top}
    ${unitHead(t, yours)}
    ${isMech ? `<div class="pad-row">
      <span class="pad-label">Link</span>
      <div class="pad-count">
        ${mine ? `<button class="pad-step" data-act="link-down" aria-label="Spend 1 Link"${link > 0 ? greyIf({ kind: 'drainLink', seat: t.side, uid: t.uid, targetUid: t.uid, n: 1 }) : greyWhy(true, 'No Link left to spend.')}>−</button>` : ''}
        <span class="pad-num">${link}<span class="pad-of"> / ${maxLink(data, t)}</span></span>
        ${mine ? `<button class="pad-step" data-act="link-up" aria-label="Recover 1 Link"${greyIf({ kind: 'recoverLink', seat: t.side, uid: t.uid, targetUid: t.uid })}>+</button>` : ''}
      </div>
    </div>` : ''}
    ${mine && isMech && t.stance === 'shutdown' ? (() => {
      // Not yet its moment: the Reboot buttons stay, greyed, and a long press
      // says when it comes (notices, 2026-09-29). A paragraph stood in their
      // place on every shut-down Mech's sheet.
      const wait = rebootWhy(table, t);
      return `<div class="pad-row wrap">
      <span class="pad-label">Reboot to</span>
      <div class="pad-stances">${STANCES.filter((x) => x !== 'shutdown').map((x) => stanceBtn(x, false, `data-act="reboot" data-stance="${x}"${wait ? greyWhy(true, wait) : ''}`)).join('')}</div>
    </div>`;
    })() : ''}
    ${mine && isMech && t.stance !== 'shutdown' ? `<div class="pad-row wrap">
      <span class="pad-label">Stance</span>
      <div class="pad-stances">${STANCES.filter((x) => x !== 'shutdown').map((x) => stanceBtn(x, t.stance === x, `data-act="stance" data-stance="${x}"${t.stance !== x ? greyIf({ kind: 'setStance', seat: t.side, uid: t.uid, stance: x }) : ''}`)).join('')}${
        // Shutdown is never chosen (3.4.2): a Mech falls into it at 0 Link or by a
        // card that forces it. A free table records what happened on the table,
        // so it can mark one by hand, as the forcing card's own command. A guided
        // game reaches it only by the rules.
        guidedOn(table) ? '' : stanceBtn('shutdown', false, `data-act="shutdown" data-stance="shutdown"${greyIf({ kind: 'forceShutdown', seat: t.side, uid: t.uid, targetUid: t.uid })}`)}</div>
    </div>` : ''}
    ${mine && isMech && t.stance !== 'shutdown' && !guidedOn(table) ? `<div class="pad-row wrap">
      <span class="pad-label">Timing · this phone</span>
      <div class="pad-chips pad-dials">${TIMINGS.map((tm) => {
        const init = initiativeFor(data!, t, tm.id);
        // setTiming is a SECRET command (never published): on a free table the
        // dial is this phone's own note, set in the Planning Phase (3.3). The
        // physical dial on the table is what the other player reads.
        const ic = actionIconUrl(tm.pilotKey);
        return `<button class="pad-chip pad-dial${t.timing === tm.id ? ' on' : ''}" data-act="timing" data-timing="${tm.id}"${greyWhy(table.round.phase !== 1, 'Dials are set in the Planning Phase.')}>${ic ? `<img src="${ic}" alt="">` : ''}${tm.short}${init !== undefined ? ` ${init}` : ''}</button>`;
      }).join('')}</div>
    </div>` : ''}

    ${statStrip(t)}
    ${isMech ? ticksRow(t, mine) : ''}
    ${(() => { const list = actionList(t, mine && !wrecked); return list ? `<details class="pad-fold pad-acts-fold"${sheetView[drawSide].acts ? ' open' : ''}><summary class="pad-label pad-sec">Actions</summary>${list}</details>` : ''; })()}

    <p class="pad-label pad-sec">Parts</p>
    ${partRows(t)}

    ${mine && !wrecked && ammoRows(t) ? `<p class="pad-label pad-sec">Ammo</p>${ammoRows(t)}` : ''}
    ${mine && !wrecked && interceptRows(t) ? `<p class="pad-label pad-sec">Intercept</p>${interceptRows(t)}` : ''}
    ${mine && !wrecked && !guidedOn(table) && loadRow(t) ? `<p class="pad-label pad-sec">Load</p>${loadRow(t)}` : ''}
    ${mine && !wrecked && chargeRow(t) ? `<p class="pad-label pad-sec">Charge</p>${chargeRow(t)}` : ''}

    <p class="pad-label pad-sec">Tokens</p>
    ${tokenRow(t)}
  </div>`;
}

// ---------- the unit's numbers, added up the way the rules add them ----------
//
// The cards give the numbers per Part; the table asks for the unit's. Dodge is
// the Blue dice a Mobility Stance defence rolls: the sum over intact Parts.
// Parry is the sum of what the surviving Parts can Parry with. Electronic
// and Move come through the engine's own readers, so a transformed Torso or
// a Mobility doubling reads here exactly as it does in combat. Armor stays on
// the Part rows, because a hit lands on a Part.
function statStrip(t: Token): string {
  const d = data!;
  const cards = tokenCards(d, t).filter((c) => c.slot !== 'pilot');
  // Points count the Load a Carrier brought; Structure and Dodge are the
  // Drone's own, and a Carrier gains none of its Load's (O4; p.94).
  const live = ownCards(d, t).filter((c) => c.slot !== 'pilot' && (t.partStates[c.slot as PartSlot | 'main'] ?? 'intact') !== 'destroyed');
  const chip = (field: string, value: number | string, label: string) => {
    const ic = statIconUrl(field);
    const mark = ic
      ? statIconIsPlated(field) ? `<img class="stat-plate" src="${ic}" alt="">` : `<span class="stat-mark" style="--src:url(${ic})"></span>`
      : '';
    const zero = Number(value) === 0 ? ' zero' : '';
    return `<div class="ds">${mark}<span class="dsv"><b class="${field === 'structure' ? `boxed${zero}` : zero.trim()}">${value}</b><i>${esc(label)}</i></span></div>`;
  };
  const points = cards.reduce((n, c) => n + (c.card.score ?? 0), 0) + (t.kind === 'mech' ? (pilotCard(d, t)?.score ?? 0) : 0);
  const structure = live.reduce((n, c) => n + ((t.partStates[c.slot as PartSlot | 'main'] ?? 'intact') === 'intact' ? (c.card.structure ?? 0) : 0), 0);
  const dodge = live.reduce((n, c) => n + (c.card.dodge ?? 0), 0);
  // A Drone's Parry is automatic in Melee (4.6.3), so it is the card's own
  // number; parryParts answers for a Mech's Parts only, and read 0 here for
  // ZHDR-201/202/203/302 (audit 2026-09-25).
  const parry = t.kind === 'mech'
    ? parryParts(d, t, { melee: true, backAttack: false }).reduce((n, p) => n + p.value, 0)
    : autoParryValue(d, t, { melee: true, backAttack: false });
  // A Drone is one Part, so its Armor is the unit's and belongs here; a
  // Mech's stays on each Part row (player feedback, 2026-11-25).
  const armor = t.kind === 'mech' ? null : live.reduce((n, c) => n + (c.card.armor ?? 0), 0);
  return `<div class="ref-stats pad-stats${armor === null ? '' : ' pad-stats-7'}">
    ${chip('score', points, 'Points')}
    ${armor === null ? '' : chip('armor', armor, 'Armor')}
    ${chip('structure', structure, 'Structure')}
    ${chip('dodge', dodge, 'Dodge')}
    ${chip('parray', parry, 'Parry')}
    ${chip('electronic', electronicValue(d, t), 'Electronic')}
    ${chip('move', maneuverRange(d, t), 'Move')}
  </div>`;
}

// EVERY action the unit has, in one list, grouped the way the Timing Dial is
// read - Swift, Melee, Projectile, Firing, Movement, Tactical - with the ones
// the dial never sets (Automatic, Command, Passive) last. Each row is the
// reference's own action block with its body folded; a tap unfolds it. What
// the unit cannot do right now (a destroyed Part, no Ammo, Shutdown) is
// dimmed and says why, in the engine's words.
// The pad takes a free hand whenever the unit has one for the Action - the
// window resolves the attack that way - so the payment is told the same, and
// a card that performs Two-Handed at a shorter length is charged that length.
function bothHands(t: Token, actionId: string): { twoHanded?: true } {
  if (!data) return {};
  const a = actionOfUnit(t, actionId);
  return a && twoHandedUse(data, t, a, boxHands(table.tasks, t.uid)) ? { twoHanded: true } : {};
}

// ---------- the Ticks on a free table (3.4.5) ----------
//
// Freeform plays on the physical table, so each Mech keeps its own Ticks on
// the Mech (Token.freeTicks), marked here and nowhere else. The chips that
// perform an Action spend its cost, Moved spends the X, and a tap on the bar
// corrects whatever the table did by hand. It WARNS and never blocks, as
// Freeform does everywhere. A guided game counts the same Ticks on script.opp
// and refuses what does not fit, so none of this runs there.
function freeTicksOn(t: Token): boolean {
  return !!data && t.kind === 'mech' && !guidedOn(table) && (t.partStates.torso ?? 'intact') !== 'destroyed';
}

// The Mech's Opportunity as the engine's own rules read it: the marks, the
// Extra Ticks its Parts grant now, and the dial this phone set.
function freeOpp(t: Token): Opportunity {
  return { ...newOpportunity(t.uid, t.timing), ...(t.freeTicks ?? {}), extras: data ? extrasFor(data, t) : [] };
}

function storeTicks(t: Token, o: Opportunity | null): boolean {
  const ticks = o
    ? { maneuver: o.maneuver, action: o.action, maneuvered: o.maneuvered, moved: o.moved, started: o.started, performed: o.performed, spentExtras: o.spentExtras }
    : null;
  return send({ kind: 'setFreeTicks', seat: t.side, uid: t.uid, ticks });
}

// Why an Action does not fit the Ticks left, in a word or two, or null. It
// sits in the row's own meta line, so it reads as a fact about the row. The
// pad takes a free hand whenever the unit has one, so a Two-Handed card is
// priced at the length it is performed at, exactly as bothHands pays it in a
// guided game.
function fitShort(t: Token, o: Opportunity, a: CardAction, key: string): string | null {
  if (!data || !costOf(a)) return null;
  const priced = twoHandedUse(data, t, a, boxHands(table.tasks, t.uid))?.action ?? a;
  const v = canPerform(o, priced, key, startOpts(data, table.tokens, t, priced));
  if (v.ok) return null;
  const cost = costOf(priced);
  switch (v.code) {
    case 'noTicks': return 'No Ticks left';
    case 'noExtra': case 'lapsed': return 'No Extra Tick for it';
    case 'reboot': case 'dial': return 'Not the dial\'s Timing';
    case 'repeat': return 'Already used';
    case 'long': return 'Needs the Maneuver Tick';
    case 'cost': return cost ? `Needs ${cost.action} Action Tick${cost.action === 1 ? '' : 's'}` : 'Not enough Ticks';
    default: return 'Does not fit';
  }
}

// Which of an Action's Ticks this Mech is short of, for its capsule. Only a
// shortage of Ticks shows there. An Action refused for another reason (the
// dial, a Part already used) keeps its capsule and only greys its button.
function capShort(t: Token, o: Opportunity, a: CardAction, key: string): CapsuleShort | undefined {
  if (!data) return undefined;
  const priced = twoHandedUse(data, t, a, boxHands(table.tasks, t.uid))?.action ?? a;
  const cost = costOf(priced);
  if (!cost) return undefined;
  const v = canPerform(o, priced, key, startOpts(data, table.tokens, t, priced));
  if (v.ok || !v.code || !['noTicks', 'noExtra', 'lapsed', 'long', 'cost'].includes(v.code)) return undefined;
  const maneuver = cost.maneuver > 0 && !canManeuver(o).ok;
  const actions = Math.max(0, cost.action - o.action);
  return maneuver || actions ? { maneuver, actions } : undefined;
}

// A row's performer chips when its Action cannot be taken now: greyed and
// inert, with the reason on hover rather than on the screen. The pad's players
// know the rules; a greyed button says enough.
function inert(html: string, why: string): string {
  // Already greyed (a Recover with no Bit, Guided's own Perform): its reason stands.
  if (html.includes('aria-disabled="true"')) return html;
  return html.replace(/<button class="pad-chip on pad-perform"/g, `<button class="pad-chip on pad-perform"${greyWhy(true, why)}`);
}

// Whether the engine would take a command, so a control it would refuse is
// drawn greyed instead of answering a tap with a refusal.
function can(cmd: Command): boolean {
  return !!data && check(data, table, cmd).ok;
}

// GREYED, AND HELD IT SAYS WHY (OTTO's pick 2, 2026-09-28): a tap does
// nothing, like the Link "+" at full Link; a long press puts the engine's own
// reason in the notice line (notices.ts explainOnHold). LOOKED disabled
// (aria-disabled), because a disabled button hears no pointer and could never
// be held.
function greyIf(cmd: Command): string {
  if (!data) return ' aria-disabled="true"';
  const v = check(data, table, cmd);
  return v.ok ? '' : greyWhy(true, v.why ?? 'Not now.');
}

function greyWhy(off: boolean, why: string): string {
  return off ? ` aria-disabled="true"${why ? ` data-why="${esc(why)}"` : ''}` : '';
}

// An Action performed from the sheet takes its cost off the bar. One that does
// not fit marks nothing: its button is greyed, so this is reached only from a
// flow that began before the Ticks changed. True when a mark was sent, so the
// Action's own command can join it as one Undo.
function spendFree(t: Token, actionId: string, key: string = actionId): boolean {
  if (!freeTicksOn(t)) return false;
  const a = actionOfUnit(t, actionId);
  if (!a || !costOf(a)) return false;
  const o = freeOpp(t);
  if (fitShort(t, o, a, key)) return false;
  const priced = twoHandedUse(data!, t, a, boxHands(table.tasks, t.uid))?.action ?? a;
  const paid = storeTicks(t, spendAction(o, priced, key, startOpts(data!, table.tokens, t, priced)));
  // Freeform's payment, so its attacks and launches hold Coordination too.
  if (paid) holdCoordination(t, actionId);
  return paid;
}

// For a flow that pays through a `pay` hook (Stabilize): the spend when the
// Action fits, and nothing when it does not, so the Action's own command never
// joins an unrelated earlier step.
function freePay(t: Token, actionId: string, key: string = actionId): (() => boolean) | undefined {
  if (!freeTicksOn(t)) return undefined;
  const a = actionOfUnit(t, actionId);
  if (!a || !costOf(a)) return undefined;
  if (fitShort(t, freeOpp(t), a, key)) return undefined;
  return () => spendFree(t, actionId, key);
}

// The bar, just above the Actions: the book's capsule on its side (p.31), on a
// line of its own under its label. On a free table Moved and New sit beside it
// in fixed places, greyed when there is nothing for them to do, so nothing on
// the line moves as the Ticks are spent. In a guided game the engine's own
// Opportunity draws it on the acting Mech, and the X is Moved (M).
function ticksRow(t: Token, mine: boolean): string {
  if (guidedOn(table)) {
    const opp = table.script?.opp;
    if (!opp || opp.uid !== t.uid) return '';
    // Only while the engine would take it, as the Moved (M) chip reads it:
    // Immobilized refuses a turn too (6.3.2; audit Phase 7, P7B 7).
    const mayMove = mine && canManeuver(opp).ok && t.stance !== 'shutdown'
      && check(data!, table, { kind: 'maneuver', seat: t.side, uid: t.uid, to: { col: 0, row: 0 } }).ok;
    return `<div class="pad-row wrap pad-ticks-row">
        <span class="pad-label">Ticks</span>
        <div class="pad-ticks">${tickBar(tickBarState(opp), mayMove ? { maneuverAct: 'g-moved' } : {})}</div>
      </div>`;
  }
  const o = freeOpp(t);
  const chips = mine
    // Moved is the Maneuver row's button now (player feedback, 2026-11-25).
    ? `<button class="pad-chip" data-act="tick-new"${greyWhy(!t.freeTicks, 'Every Tick is still fresh.')}>New</button>`
    : '';
  return `<div class="pad-row wrap pad-ticks-row">
      <span class="pad-label">Ticks</span>
      <div class="pad-ticks">${tickBar(tickBarState(o), mine ? { act: 'tick' } : {})}${chips}</div>
    </div>`;
}

// A row with a cost and no tool of its own - a Sprint, a Tactical resolved on
// the table - still has to take its Ticks off the bar.
function useChip(t: Token, a: CardAction, key: string): string {
  return `<button class="pad-chip on pad-perform" data-act="use-action" data-uid="${t.uid}" data-id="${esc(a.id)}" data-key="${esc(key)}">${timingOf(a) === 'movement' ? 'Move' : 'Use'}</button>`;
}

function actionList(t: Token, mine: boolean): string {
  const d = data!;
  const acts = guidedActions(d, t);
  if (!acts.length) return '';
  // An Action with nothing to do greys its chips, with the reason on a long
  // press, where it used to be refused after the tap (units.ts actionIdleWhy,
  // the same reading the tabletop and the Match Centre grey by).
  const idleWorld = idleWorldFor(d, table);
  // Read once for the whole list: what each row would cost against the Ticks
  // this Mech has left, on a free table only.
  const fo = mine && freeTicksOn(t) ? freeOpp(t) : null;
  const groupOf = (a: CardAction) => {
    const tm = timingOf(a);
    const i = tm ? TIMINGS.findIndex((x) => x.id === tm) : -1;
    return actionGroupOf(a, tm ? { index: i < 0 ? 90 : i, name: TIMINGS[i]?.name ?? tm } : undefined);
  };
  const rank = (a: (typeof acts)[number]) =>
    groupOf(a.action).rank * 10 + (['short', 'medium', 'long'].indexOf(lengthOf(a.action) ?? 'long') + 1);
  const sorted = [...acts].sort((x, y) => rank(x) - rank(y));
  let lastGroup = '';
  const rows: string[] = [];
  // The Maneuver (a Mech's, above Swift) or the Move (a Drone's, first of its
  // Command Actions), drawn as an Action row of its own (player feedback,
  // 2026-11-25). It used to be only the Moved chip by the Ticks or the strip.
  const move = moveRow(t, mine);
  let moved = !move;
  const addMove = () => {
    if (moved || !move) return;
    if (lastGroup !== move.group) rows.push(`<p class="pad-label pad-sec pad-act-group">${esc(move.group)}</p>`);
    rows.push(move.html);
    lastGroup = move.group;
    moved = true;
  };
  if (move && move.rank < 0) addMove();
  for (const g of sorted) {
    const { name: group, rank: gr } = groupOf(g.action);
    if (move && !moved && gr >= move.rank) addMove();
    if (group !== lastGroup) {
      rows.push(`<p class="pad-label pad-sec pad-act-group">${esc(group)}</p>`);
      lastGroup = group;
    }
    const open = sheetView[drawSide].action === g.action.id;
    // The Part by NAME as well as slot: two arms can print the same "Single
    // Shot", and the Laser and the Ion one are told apart by the weapon.
    // A Drone's or Projectile's one Part ("Unit") is not named: it said
    // nothing (player feedback, 2026-11-25). The Range takes the length's
    // place: the capsule on the bar already shows the length, and the Range
    // was only seen by opening the row.
    const meta = [
      g.slot === 'main' ? '' : SLOT_LABEL[g.slot] ?? g.slot,
      t.kind === 'mech' && g.slot !== 'pilot' ? cardName(g.card) : '',
      rangeMeta(g.action.range, actionRange(d, table.tokens, t, g.action)),
      twoHandedLength(t, g.action),
      g.ammoLeft !== undefined ? `Ammo ${g.ammoLeft}` : '',
      g.intercept ? `Intercept ${g.intercept.left}` : '',
      g.charge ? (g.charge.charged ? 'Charged' : 'No Charge') : '',
    ].filter(Boolean).join(' · ');
    // A blast a Passive fires off the table (a Mine's Trigger, the Explosive
    // Wall's Self-Destruct) is not an Action of anyone's Opportunity, so it has
    // the same Trigger button in a Guided game as in Freeform. A Mine added
    // during setup is never 'deployed' (Mines are laid, not deployed), so that
    // flag is not consulted: whether it sits on the table is the table's call.
    const blast = mine && g.available && t.kind === 'projectile' && g.action.type === 'Passive' && blastsOnItsOwn(g.action);
    const perform = blast
      ? `<button class="pad-chip on pad-perform" data-act="detonate" data-id="${esc(g.action.id)}">Trigger</button>`
      : guidedOn(table)
      ? performButton(guide, t, g.action, g.partKey)
      // A Projectile's Detonation, and a Passive that IS a blast: a Mine's
      // Trigger and the Explosive Wall's Self-Destruct print dice or an
      // Explosion and fire off the table (a Ground Unit entering the Grid, the
      // Wall being destroyed). The table says when; the pad resolves it.
      // A Link Beacon restores Link and stays (4.7.5): never a Detonation.
      : (mine && g.available && linkSupportOf(g.action)
        ? `<button class="pad-chip on pad-perform" data-act="link-support" data-uid="${t.uid}" data-id="${esc(g.action.id)}">Restore Link</button>`
        : mine && g.available && t.kind === 'projectile' && (g.action.type !== 'Passive' || blastsOnItsOwn(g.action))
        ? `<button class="pad-chip on pad-perform" data-act="detonate" data-id="${esc(g.action.id)}">${g.action.type === 'Passive' ? 'Trigger' : 'Detonate'}</button>`
        // Freeform's Transform and the Bit's Stance Change (audit Phase 5,
        // H5): Guided routes them through its own Action row.
        : mine && g.available && transformOffer(d, t, g.action)
        ? `<button class="pad-chip on pad-perform" data-act="transform" data-uid="${t.uid}" data-id="${esc(g.action.id)}">Transform</button>`
        : mine && g.available && formSwitch(g.action)
        ? `<button class="pad-chip on pad-perform" data-act="form-switch" data-uid="${t.uid}" data-id="${esc(g.action.id)}">Change Stance</button>`
        // The KK9's Overwatch Strike (FAQ K15): its own door, Guided or not.
        : mine && g.available && overwatchOf(g.action)
        ? `<button class="pad-chip on pad-perform" data-act="overwatch" data-uid="${t.uid}" data-id="${esc(g.action.id)}">Call the strike</button>`
        // Auto Mine Laying, a Passive the table records (audit Phase 5, C5).
        : mine && g.available && projectileDelivery(g.action) === 'lay' && Array.isArray(g.card.projectile) && g.card.projectile.length
        ? `<button class="pad-chip on pad-perform" data-act="lay-mine" data-uid="${t.uid}" data-id="${esc(g.action.id)}" data-projectile="${esc(g.card.projectile[0])}">Lay a Mine</button>`
        : mine && g.available && isAttackAction(g.action)
        ? `<button class="pad-chip on pad-perform" data-act="attack" data-uid="${t.uid}" data-id="${esc(g.action.id)}">Attack</button>`
        : mine && g.available && isElectronicAttack(g.action)
          ? `<button class="pad-chip on pad-perform" data-act="attack" data-mode="electronic" data-uid="${t.uid}" data-id="${esc(g.action.id)}">Electronic</button>`
          : mine && g.available && targetStatusGrant(g.action)
            // Target Tag and its like: a Tactic that puts a Token on a chosen
            // unit. Freeform pays no Ticks, so the button only asks who.
            ? `<button class="pad-chip on pad-perform" data-act="tag" data-uid="${t.uid}" data-id="${esc(g.action.id)}">Use</button>`
          : mine && g.available && tokenCleanupOf(g.action)
            ? `<button class="pad-chip on pad-perform" data-act="token-cleanup" data-uid="${t.uid}" data-id="${esc(g.action.id)}">Remove a Token</button>`
          // An empty Bit Port Recovers instead (292_A; ruling I23), greyed
          // while no Bit of this squad is on the table.
          : mine && g.available && bitPortOf(g.action) && g.ammoLeft === 0
            ? (bitsToRecover(d, table.tokens, t, g.action, true).length
              ? `<button class="pad-chip on pad-perform" data-act="recover-bit" data-id="${esc(g.action.id)}">Recover</button>`
              : inert(`<button class="pad-chip on pad-perform">Recover</button>`, 'No Bit on the table'))
          : mine && g.available && g.projectiles.length
            ? g.projectiles.map((p) => `<button class="pad-chip on pad-perform" data-act="launch" data-id="${esc(g.action.id)}" data-projectile="${esc(p.id)}">Launch${g.projectiles.length > 1 ? ` ${esc(cardName(p))}` : ''}</button>`).join('')
            : fo && g.available && costOf(g.action)
              ? useChip(t, g.action, g.partKey ?? g.action.id)
              : '');
    // Not on the Ticks left: the button greys out (the reason on hover) and the
    // capsule shows which of its Ticks are gone. Nothing is added to the text.
    const key = g.partKey ?? g.action.id;
    const nofit = fo && g.available ? fitShort(t, fo, g.action, key) : null;
    const short = nofit && fo ? capShort(t, fo, g.action, key) : undefined;
    const idle = mine && g.available ? actionIdleWhy(d, t, g.action, idleWorld) : null;
    const grey = idle ?? nofit;
    const reach = reachChip(t, g.action, g.available);
    rows.push(`<div class="pad-act${open ? ' open' : ''}${g.available ? '' : ' off'}" data-act="open-action" data-id="${esc(g.action.id)}" role="button" aria-expanded="${open}">
      ${actionBlock(g.card, g.action, short)}
      <div class="pad-act-meta${reach ? ' has-reach' : ''}"><span>${esc(meta)}${!g.available && g.reason ? ` · <em>${esc(g.reason)}</em>` : ''}</span>${reach}${perform ? `<span class="pad-act-go">${grey ? inert(perform, grey) : perform}</span>` : ''}</div>
    </div>`);
  }
  // A Carrier's Load lends its Actions only while it is in Contact (FAQ O3),
  // which a table with no board judges: each is listed, marked, and asked
  // when used. The pad listed none (audit Phase 5, G4).
  if (table.noBoard && t.kind === 'mech') {
    for (const loan of loanedParts(d, table.tokens, t, { anywhere: true })) {
      for (const a of loan.card.actions ?? []) {
        if (a.type === 'Passive' || a.speed === 'passive') continue;
        const key = `${a.id}@${loan.from.uid}`;
        const open = sheetView[drawSide].action === key;
        // Greyed on the Ticks left exactly as the Mech's own Actions are, under
        // the key the payment records the loan by (lentPay): it stayed live
        // after the Ticks were spent (playtest 2.5).
        const nofit = fo ? fitShort(t, fo, a, key) : null;
        const short = nofit && fo ? capShort(t, fo, a, key) : undefined;
        const chip = `<button class="pad-chip on pad-perform" data-act="lent-use" data-uid="${t.uid}" data-id="${esc(a.id)}" data-key="${esc(key)}">Use</button>`;
        const go = mine ? (nofit ? inert(chip, nofit) : chip) : '';
        rows.push(`<div class="pad-act${open ? ' open' : ''}" data-act="open-action" data-id="${esc(key)}" role="button" aria-expanded="${open}">
      ${actionBlock(loan.card, a, short)}
      <div class="pad-act-meta">${esc(`Lent by ${loan.from.label} · if in Contact`)}${go ? `<span class="pad-act-go">${go}</span>` : ''}</div>
    </div>`);
      }
    }
  }
  addMove();
  rows.push(...commonRows(t, mine));
  return `<div class="pad-acts">${rows.join('')}</div>`;
}

// A Mech's Maneuver or a Drone's Move as an Action row: the Movement bar, the
// distance, and the button that records it where one did before (the Guided
// Moved, a free table's Maneuver Tick). The table moves the model.
function moveRow(t: Token, mine: boolean): { group: string; rank: number; html: string } | null {
  if (!data || (t.kind !== 'mech' && t.kind !== 'drone')) return null;
  const mech = t.kind === 'mech';
  const card = mech
    ? tokenCards(data, t).find((c) => c.slot === 'chasis')?.card ?? tokenCards(data, t)[0]?.card
    : data.byId.get(t.cardId);
  if (!card) return null;
  const n = maneuverRange(data, t);
  const id = mech ? '__MANEUVER' : '__MOVE';
  const grids = `${n} Grid${n === 1 ? '' : 's'}`;
  const a: CardAction = {
    id, type: 'Moving', range: n,
    name: { en: mech ? 'Maneuver' : 'Move' },
    description: { en: mech
      ? `Spend the Maneuver Tick to move up to ${grids}. A Long Action needs the Maneuver Tick too, so a Mech that Maneuvers cannot also perform one.`
      : `A Commanded Drone may move up to ${grids} instead of performing a Command Action. A Drone never moves in the Automatic Phase.` },
  };
  let button = '';
  if (guidedOn(table)) {
    const opp = table.script?.opp;
    const mayMove = mine && !!opp && opp.uid === t.uid && (!mech || canManeuver(opp).ok) && t.stance !== 'shutdown'
      && check(data, table, { kind: 'maneuver', seat: t.side, uid: t.uid, to: { col: 0, row: 0 } }).ok;
    if (mayMove) button = `<button class="pad-chip on pad-perform" data-act="g-moved">${mech ? 'Maneuvered' : 'Moved'}</button>`;
  } else if (mine && mech && freeTicksOn(t)) {
    const o = freeOpp(t);
    const chip = '<button class="pad-chip on pad-perform" data-act="tick-moved">Maneuvered</button>';
    button = canManeuver(o).ok ? chip : inert(chip, canManeuver(o).why ?? 'The Maneuver Tick is spent.');
  }
  const open = sheetView[drawSide].action === id;
  const html = `<div class="pad-act pad-act-move${open ? ' open' : ''}" data-act="open-action" data-id="${id}" role="button" aria-expanded="${open}">
      ${actionBlock(card, a)}
      <div class="pad-act-meta"><span>${esc(`Move ${n}${mech ? ' · Maneuver Tick' : ' · instead of a Command Action'}`)}</span>${button ? `<span class="pad-act-go">${button}</span>` : ''}</div>
    </div>`;
  return mech ? { group: 'Maneuver', rank: -1, html } : { group: 'Command Actions', rank: 95, html };
}

// The Common Actions (6.1) plus Remote Access (5.3.3): every Mech has them
// beside what its Parts print, folded under their own heading, closed until
// opened. Only what this Mech can ever use is listed: Charge needs a Part
// with a Charge Icon, Discard a Handheld Part, Reveal the Optical Camouflage
// State, Remote Access a Terminal on the table - a Mech without them never
// sees the row. A destroyed Part dims a row rather than hiding it. The pad
// does not pay Ticks on a free table, so there a row only offers what has a
// tool - the attack window for the Punch, the counter-roll for the Scan, the
// Link for Stabilize, the reveal for Reveal.
// The card in a slot, by name, for a question that lists Parts.
function partName(t: Token, slot: string): string {
  const id = t.mech?.[slot as PartSlot];
  const card = id ? data?.byId.get(id) : undefined;
  return card ? cardName(card) : slot;
}

// |Discard| (6.1, 4.17): a Handheld Part goes to its Discard Card. In a guided
// game the Discard Action's own command turns it over; on a free table the flip
// is the engine's `disarm`, aimed at the Mech's own Part - the same procedure
// the book gives a forced Disarm. The Parts offered are the engine's reading
// (units.ts discardSlots): a Repaired one still acts (FAQ J23; ruled R4, audit
// Phase 7, P7A 10).
async function pickDiscard(t: Token): Promise<string | null> {
  if (!data) return null;
  const held = discardSlots(data, t);
  if (!held.length) {
    // The reading its chip is greyed by (units.ts actionIdleWhy).
    const discard = data.commonActions.find((x) => x.id === 'COMMON_DISCARD');
    toast((discard && actionIdleWhy(data, t, discard, idleWorldFor(data, table))) ?? `${t.label} holds nothing it can Discard.`, 'refused');
    return null;
  }
  // Always asked, even with one Part to name: a Discard is not taken back by
  // tapping again, the way a Charge Token is.
  return choiceDialog({ title: 'Discard', choices: [...held.map((x) => ({ id: String(x.slot), label: `${SLOT_LABEL[x.slot] ?? x.slot} · ${cardName(x.card)}` })), { id: '__no', label: 'Cancel', cancel: true }], stacked: true })
    .then((pick) => (pick === '__no' ? null : pick));
}

async function discardPart(t: Token): Promise<void> {
  const slot = await pickDiscard(t);
  if (slot === null) return;
  // Keyed to the hand discarded, so the other hand may Discard too: under the
  // bare key the chip greyed as used after one (audit Phase 7, P7A 12).
  const paid = spendFree(t, 'COMMON_DISCARD', `COMMON_DISCARD@${slot}`);
  send({ kind: 'disarm', seat: t.side, uid: t.uid, targetUid: t.uid, slot, ...(paid ? { chain: 'join' as const } : {}) });
}

function commonRows(t: Token, mine: boolean): string[] {
  const d = data!;
  if (t.kind !== 'mech' || !t.mech) return [];
  if ((t.partStates.torso ?? 'intact') === 'destroyed') return [];
  const torso = d.byId.get(t.mech.torso ?? '');
  const rows: string[] = [];
  const relevant = (a: CardAction): boolean => {
    if (a.id === 'COMMON_CHARGE') return chargeableSlots(d, t).length > 0;
    if (a.id === 'COMMON_DISCARD') return tokenCards(d, t).some(({ slot, card }) => slot !== 'pilot' && !!discardFaceOf(d, card));
    if (a.id === 'COMMON_REVEAL') return (t.statuses ?? []).includes('camouflage');
    if (a.id === 'COMMON_REMOTE_ACCESS') return missionOf()?.family === 'terminal';
    return true;
  };
  const acts = d.commonActions.filter((a) => a.type !== 'Passive' && relevant(a));
  if (!acts.length) return [];
  const fo = mine && freeTicksOn(t) ? freeOpp(t) : null;
  const idleWorld = idleWorldFor(d, table);
  for (const a of acts) {
    const slots = (a as { slots?: string[] }).slots ?? [];
    // The engine's own reading (units.ts actionPartWhy): a Repaired Part still
    // acts (FAQ J23) and in Cruise Mode only the Torso does, neither of which
    // the old "any listed slot intact" test knew. Shutdown, and Immobilized
    // for the Crawl, take the chip off as they take a Part Action's (audit
    // Phase 7, P7B 7).
    const reason = commonActionStop(t, a) ?? actionPartWhy(d, t, a) ?? undefined;
    const available = !reason;
    // A Punch/Kick or a Crawl is paid under its Part (ruled R3; P7B 9).
    const key = commonKey(t, a) ?? a.id;
    const open = sheetView[drawSide].action === a.id;
    const tm = timingOf(a);
    // The Charge and the Discard are performed by the Part they act on, so the
    // row names those Parts rather than every slot the Action lists (audit
    // Phase 7, P7A 13).
    const performers = a.id === 'COMMON_CHARGE' ? chargeableSlots(d, t).map((x) => String(x.slot))
      : a.id === 'COMMON_DISCARD' ? discardSlots(d, t).map((x) => String(x.slot)) : slots;
    const meta = [
      performers.map((s) => SLOT_LABEL[s as PartSlot] ?? s).join(' / '),
      tm ? (TIMINGS.find((x) => x.id === tm)?.name ?? tm) : '',
      // The Range, not the length the capsule shows (player feedback, 2026-11-25).
      rangeMeta(a.range, actionRange(d, table.tokens, t, a)),
    ].filter(Boolean).join(' · ');
    const perform = guidedOn(table)
      ? performButton(guide, t, a, a.id)
      : (mine && available && a.type === 'Melee'
        ? `<button class="pad-chip on pad-perform" data-act="attack" data-uid="${t.uid}" data-id="${esc(a.id)}">Attack</button>`
        : mine && available && a.id === 'COMMON_SCAN'
          ? `<button class="pad-chip on pad-perform" data-act="attack" data-mode="electronic" data-uid="${t.uid}" data-id="${esc(a.id)}">Electronic</button>`
          : mine && available && a.id === 'COMMON_STABILIZE'
            ? `<button class="pad-chip on pad-perform" data-act="stabilise">Stabilize</button>`
            : mine && available && a.id === 'COMMON_REVEAL'
              ? `<button class="pad-chip on pad-perform" data-act="reveal">Reveal</button>`
              // Charge and Discard act on a PART, so the row asks which one. The
              // Charge strip lower on the sheet still flips a token by hand, but
              // nothing tied it to this Action and the row looked inert.
              // Greyed below, with the reason, when every Part is Charged.
              : mine && available && a.id === 'COMMON_CHARGE'
                ? `<button class="pad-chip on pad-perform" data-act="charge-pick">Charge</button>`
                : mine && available && a.id === 'COMMON_DISCARD'
                  ? `<button class="pad-chip on pad-perform" data-act="discard-pick">Discard</button>`
                  // Remote Access asks which Terminal and how the roll went,
                  // then records it (audit Phase 6, E3).
                  : mine && available && a.id === 'COMMON_REMOTE_ACCESS'
                    ? `<button class="pad-chip on pad-perform" data-act="remote-access">Access</button>`
                  : fo && available && costOf(a)
                    ? useChip(t, a, key)
                    : '');
    const nofit = fo && available ? fitShort(t, fo, a, key) : null;
    const short = nofit && fo ? capShort(t, fo, a, key) : undefined;
    const idle = mine && available ? actionIdleWhy(d, t, a, idleWorld) : null;
    const grey = idle ?? nofit;
    rows.push(`<div class="pad-act${open ? ' open' : ''}${available ? '' : ' off'}" data-act="open-action" data-id="${esc(a.id)}" role="button" aria-expanded="${open}">
      ${torso ? actionBlock(torso, a, short) : ''}
      <div class="pad-act-meta">${esc(meta)}${reason ? ` · <em>${esc(reason)}</em>` : ''}${perform ? `<span class="pad-act-go">${grey ? inert(perform, grey) : perform}</span>` : ''}</div>
    </div>`);
  }
  return [`<details class="pad-fold pad-common-fold" data-fold="common-${drawSide}"${foldOpen(`common-${drawSide}`) ? ' open' : ''}>
      <summary><span class="pad-label pad-sec pad-act-group">Common Actions</span><b>${acts.length}</b></summary>
      ${rows.join('')}
    </details>`];
}

// The unit as it LOOKS: its Parts stacked into one picture by the one builder
// every tool shares (data.ts mechArtLayers), with the pilot's portrait beside
// it and the name between.
function unitArt(t: Token): string {
  const layers = t.kind === 'mech' && t.mech ? mechArtLayers(t.mech, t.partStates) : [];
  if (!layers.length && t.cardId) layers.push(tabImageUrl(t.cardId));
  if (!layers.length) return '';
  return `<span class="pad-mech-art" aria-hidden="true">${layers.map((h) => `<img src="${esc(h)}" alt="" />`).join('')}</span>`;
}

function unitHead(t: Token, yours: boolean): string {
  const cards = tokenCards(data!, t);
  const core = cards.find((c) => c.slot === 'torso' || c.slot === 'main')?.card;
  const fac = core ? data!.factionOf(core) : null;
  const pilot = t.kind === 'mech' ? pilotCard(data!, t) : undefined;
  const line = [sideName(t.side), KIND_LABEL[t.kind], t.kind === 'mech' ? STANCE_LABEL[t.stance] ?? t.stance : ''].filter(Boolean).join(' · ');
  return `<div class="pad-uhead card-framed${t.kind === 'mech' ? ' mech' : ''}"${fac ? ` data-fac="${esc(fac)}"` : ''}>
    ${unitArt(t)}
    <div class="pad-uhead-t">
      <h1 class="pad-h">${esc(t.label)}</h1>
      <p class="pad-lead">${esc(line)}</p>
      <div class="pad-codeline">${barcodeSvg(t.label, 'pad-code')}${canCommand(t) ? `<button class="pad-gear" data-act="unit-menu" aria-label="Rename, save or remove">${ICON_GEAR}</button>` : ''}</div>
    </div>
    ${pilot ? `<button class="pilot-thumb pad-uhead-pilot" data-act="card" data-id="${esc(pilot.id)}" data-portrait="${esc(pilot.id)}" aria-label="Read ${esc(cardName(pilot))}"></button>` : ''}
  </div>`;
}

// The Parts, one row each, as the reference draws a card: the faction glow and
// the Part's own art ghosted behind the name. The row OPENS to show the Part's
// Actions through the reference's own action renderer; the mark at its right
// cycles the damage state; the `i` opens the whole card.
function partRows(t: Token): string {
  const cards = tokenCards(data!, t);
  const rows: string[] = [];
  if (t.kind === 'mech') {
    const pilot = cards.find((c) => c.slot === 'pilot')?.card;
    if (pilot) rows.push(pilotRow(pilot));
  }
  const slots: (PartSlot | 'main')[] = t.kind === 'mech' ? SLOTS : ['main', 'backpack'];
  for (const slot of slots) {
    const card = cards.find((c) => c.slot === slot)?.card;
    if (card) rows.push(partRow(t, slot, card));
  }
  return rows.join('');
}

function partRow(t: Token, slot: PartSlot | 'main', card: Card): string {
  const st = t.partStates[slot] ?? 'intact';
  const fac = data!.factionOf(card);
  const open = sheetView[drawSide].slot === slot;
  const stats: string[] = [];
  if (card.armor) stats.push(`A${card.armor}`);
  if (card.structure) stats.push(`S${card.structure}`);
  if (card.move) stats.push(`M${card.move}`);
  return `<div class="pad-prow${open ? ' open' : ''}">
    <div class="pad-part-row">
      <button class="pad-part card-framed pt-${st}"${fac ? ` data-fac="${esc(fac)}"` : ''} data-act="open" data-slot="${slot}" aria-expanded="${open}">
        <span class="ref-art" data-partart="${esc(card.id)}" aria-hidden="true"></span>
        <span class="pad-part-slot">${SLOT_LABEL[slot]}</span>
        <span class="pad-part-name">${esc(cardName(card))}</span>
        ${stats.length ? `<span class="pad-part-stats mono">${stats.join(' ')}</span>` : ''}
      </button>
      <button class="pad-part-state pt-${st}" data-act="hit" data-slot="${slot}" aria-label="${esc(cardName(card))} is ${STATE_LABEL[st]}. Mark the next state">${STATE_MARK[st]}</button>
      <button class="pad-part-info" data-act="card" data-id="${esc(card.id)}" aria-label="Read ${esc(cardName(card))}">i</button>
    </div>
    ${repairedRow(t, slot, st)}
    ${open ? `<div class="pad-part-open">${partOpen(card, st)}</div>` : ''}
  </div>`;
}

// SH-15 Damage Control's Repaired Token, on the Part it goes on (J21, J23).
// Freeform had no way to record one, and tapping the Part back to intact gave
// it back its Integrity and a Defense Roll (audit Phase 6, C7). Guided takes it
// from the Action's own row.
function repairerOf(t: Token): CardAction | undefined {
  if (!data || t.kind !== 'mech') return undefined;
  return tokenCards(data, t).flatMap(({ card }) => card.actions ?? []).find((a) => { const r = repairSpec(a); return !!r?.repair && !r.ally; });
}

function repairedRow(t: Token, slot: PartSlot | 'main', st: PartState): string {
  if ((t.repairedSlots ?? []).includes(slot)) return '<p class="pad-note pad-part-rep">Repaired: it acts again, but stays destroyed for Integrity.</p>';
  if (st !== 'destroyed' || guidedOn(table) || !repairerOf(t)) return '';
  return `<div class="pad-chips pad-part-rep"><button class="pad-chip" data-act="repair-part" data-slot="${slot}">Repaired</button></div>`;
}

// What an open Part row shows: its Actions, exactly as the reference prints
// them, and the keywords on the card as links into the glossary.
function partOpen(card: Card, st: PartState): string {
  const acts = (card.actions ?? []).map((a) => actionBlock(card, a)).join('');
  const kws = [...new Set((card.keywords ?? []).map(kwLabel).filter(Boolean))]
    .map((label) => `<a class="kw-link" data-kw="${esc(label)}">${esc(label)}</a>`)
    .join('');
  const text = card.description?.en?.trim() && !/[぀-ヿ一-鿿]/.test(card.description.en) ? card.description.en : '';
  return `${acts || '<p class="ref-note">No Actions on this Part.</p>'}
    ${text ? `<div class="ref-cardtext"><p>${linkKeywords(text).replace(/\n/g, '<br>')}</p></div>` : ''}
    ${kws ? `<div class="ref-kwlinks">${kws}</div>` : ''}`;
}

// The pilot, as a row with the portrait the reference's tiles carry. Opens to
// the Pilot Trait, through the reference's own block.
function pilotRow(pilot: Card): string {
  const open = sheetView[drawSide].slot === 'pilot';
  const fac = data!.factionOf(pilot);
  return `<div class="pad-prow${open ? ' open' : ''}">
    <div class="pad-part-row">
      <button class="pad-part pad-part-pilot card-framed"${fac ? ` data-fac="${esc(fac)}"` : ''} data-act="open" data-slot="pilot" aria-expanded="${open}">
        <span class="pilot-thumb pad-pilot-thumb" data-portrait="${esc(pilot.id)}"></span>
        <span class="pad-part-slot">Pilot</span>
        <span class="pad-part-name">${esc(cardName(pilot))}</span>
        ${pilot.trait ? `<span class="pad-part-stats">${esc(traitName(pilot))}</span>` : ''}
      </button>
      <button class="pad-part-info" data-act="card" data-id="${esc(pilot.id)}" aria-label="Read ${esc(cardName(pilot))}">i</button>
    </div>
    ${open ? `<div class="pad-part-open">${traitBlock(pilot) || '<p class="ref-note">No trait on this pilot.</p>'}</div>` : ''}
  </div>`;
}

function tokenRow(t: Token): string {
  // statusStacks counts what the unit is ACTUALLY wearing, including a token
  // whose definition does not list this unit's kind. The PICKER keeps the
  // statusesFor filter, because that list is about what may be put ON.
  const worn = statusStacks(t.statuses);
  // One chip per face shown: a red and a yellow of one Token are two, one of
  // which survives the End Phase. A mixed stack was painted red whole (audit
  // Phase 6, C9).
  const chips = worn.flatMap(({ def, n }) => {
    const faces = tokenFaces(t, def.id);
    return (faces.length ? faces : [{ face: 'green' as const, n }]).map((f) => {
      const red = f.face === 'red';
      const art = tokenArt(def.id, red);
      return `<button class="pad-tok${sheetView[drawSide].tokManage === def.id ? ' on' : ''}${red ? ' red' : ''}" data-act="tok" data-tok="${esc(def.id)}" title="${esc(def.label)}">
      ${art ? `<img src="${esc(art)}" alt="${esc(def.label)}" />` : `<span class="pad-tok-txt">${esc(def.icon)}</span>`}
      ${f.n > 1 ? `<span class="pad-tok-n">${f.n}</span>` : ''}
    </button>`;
    });
  }).join('');
  const tokPick = sheetView[drawSide].tokPick;
  const tokManage = sheetView[drawSide].tokManage;
  const managed = tokManage ? worn.find((w) => w.def.id === tokManage)?.def : null;
  // The picker: the stance buttons' look, art over the name, three across,
  // under a mono header saying what it does and for whom (OTTO chose it from
  // a gallery, 2026-09-24). A Token with no printed art gets a badge in its
  // own shape with its code, so every icon in the grid lines up. Its own class,
  // not .pad-tok: the hold that opens a WORN Token's rule matches
  // .pad-tok[data-tok], and used to fire on these too.
  // A Guided game puts a unit into Optical Camouflage only through the
  // Action that Activates it, which the engine now asks for (ruled R1; audit
  // Phase 7, P7C 1): the tile skipped 096_B's two Ticks.
  const add = statusesFor(t.kind).filter((d) => d.handPlaced !== false && !(d.id === 'camouflage' && guidedOn(table))).map((d) => {
    const art = tokenArt(d.id, false);
    return `<button class="pad-toktile" data-act="tok-add" data-tok="${esc(d.id)}">
      ${art ? `<img src="${esc(art)}" alt="" />` : `<span class="pad-tokbadge" data-shape="${esc(d.shape)}">${esc(d.icon)}</span>`}
      <span class="pad-toktile-name">${esc(d.label)}</span>
    </button>`;
  }).join('');
  // The Tether chips (PDLH-202), which the pad never showed. The table judges
  // the distance here, so each carries its own "Tether ends" (audit Phase 4,
  // H1); a partner gone from the table ends it without being asked.
  const tethers = (t.tether ?? []).map((l) => {
    const who = esc(table.tokens.find((x) => x.uid === l.uid)?.label ?? 'a unit no longer on the table');
    return `<div class="pad-tether">
      <span>${l.role === 'initiator' ? `Tether ${l.range} · holding ${who}` : `Tethered ${l.range} · held by ${who}`}</span>
      <button class="pad-chip" data-act="tether-end" data-other="${l.uid}">Tether ends</button>
    </div>`;
  }).join('');
  return `<div class="pad-toks">
      ${chips}
      <button class="pad-tok pad-tok-add${tokPick ? ' on' : ''}" data-act="tok-open" aria-label="Place a Token">+</button>
    </div>
    ${tethers}
    ${managed ? `<div class="pad-tokpop pad-tokinfo">
      <div class="pad-tokinfo-head">
        <b>${esc(managed.label)}</b>
        <button class="pad-chip" data-act="tok-drop" data-tok="${esc(managed.id)}">Take the Token off</button>
        <button class="pad-chip" data-act="tok-close">Close</button>
      </div>
      <p class="pad-tokinfo-rule">${linkKeywords(managed.rule)}</p>
    </div>` : ''}
    ${tokPick ? `<div class="pad-tokpop pad-tokpick">
      <div class="pad-tokpick-head"><span>Place a Token</span><span>${esc(t.label)}</span></div>
      <div class="pad-tokgrid">${add}</div>
    </div>` : ''}`;
}

// Ammo is keyed by the Action that spends it, and only the pools a unit
// actually tracks are listed.
// In Guided play the count is a record, not a control: performing the Action
// spends it (4.13), a Resupply or Undo gives it back, and a hand-tapped − after
// the Action had already spent it was a double spend (audit Phase 2, E8).
// Freeform, which has no script to spend anything, keeps the steppers.
function ammoRows(t: Token): string {
  const record = guidedOn(table);
  return Object.entries(t.ammo ?? {}).map(([id, n]) => `<div class="pad-row">
      <span class="pad-part-name">${esc(names()?.action?.(t.uid, id) ?? id)}</span>
      <div class="pad-count">
        ${record ? '' : `<button class="pad-step" data-act="ammo-down" data-id="${esc(id)}"${greyIf({ kind: 'spendAmmo', seat: t.side, uid: t.uid, actionId: id })}>−</button>`}
        <span class="pad-num">${n}</span>
        ${record ? '' : `<button class="pad-step" data-act="ammo-up" data-id="${esc(id)}"${greyIf({ kind: 'restoreAmmo', seat: t.side, uid: t.uid, actionId: id, amount: 1 })}>+</button>`}
      </div>
    </div>`).join('');
}

// Interception Tokens (4.9), one pool per Action that carries them. Spent
// only: the rule never gives them back, and Undo covers a slip.
function interceptRows(t: Token): string {
  const cards = tokenCards(data!, t);
  return Object.entries(t.intercept ?? {}).map(([id, n]) => {
    const action = cards.flatMap((c) => c.card.actions ?? []).find((a) => a.id === id);
    const cap = action ? interceptCapacity(action) : undefined;
    // Greyed where the engine refuses: never restored at a table (4.9, M27),
    // and never spent under Fire Control Interference or from a destroyed
    // Part (audit Phase 5, B8 and B9).
    const spend = can({ kind: 'spendIntercept', seat: t.side, uid: t.uid, actionId: id });
    const restore = can({ kind: 'restoreIntercept', seat: t.side, uid: t.uid, actionId: id });
    return `<div class="pad-row">
      <span class="pad-part-name">${esc(names()?.action?.(t.uid, id) ?? id)}</span>
      <div class="pad-count">
        <button class="pad-step" data-act="intercept-down" data-id="${esc(id)}"${greyWhy(!(n > 0 && spend), n > 0 ? 'Not now.' : 'No Interception Tokens left.')}>−</button>
        <span class="pad-num">${n}${cap !== undefined ? `<span class="pad-of"> / ${cap}</span>` : ''}</span>
        <button class="pad-step" data-act="intercept-up" data-id="${esc(id)}"${greyWhy((cap !== undefined && n >= cap) || !restore, cap !== undefined && n >= cap ? 'Already full.' : 'Interception Tokens are never restored.')}>+</button>
        <button class="pad-chip on pad-perform" data-act="intercept" data-id="${esc(id)}"${greyWhy(!(n > 0 && spend && t.stance !== 'shutdown'), t.stance === 'shutdown' ? 'A Shutdown Mech cannot Intercept.' : n > 0 ? 'Not now.' : 'No Interception Tokens left.')}>Intercept</button>
      </div>
    </div>`;
  }).join('');
}

// Only the Parts that have an Action spending a Charge Token (4.14).
// Guided play charges a Part through the Charge Action and spends it through a
// [Charged] Action, so the chips only show which Parts hold one (audit Phase
// 2, E8). Freeform flips them by hand.
function chargeRow(t: Token): string {
  const slots = chargeableSlots(data!, t);
  if (!slots.length) return '';
  const record = guidedOn(table);
  return `<div class="pad-chips">${slots.map((s) => `<button class="pad-chip${s.charged ? ' on' : ''}"
    data-act="charge" data-slot="${esc(s.slot)}" data-on="${s.charged ? '0' : '1'}"${record ? greyWhy(true, 'Charged by the Charge Action, spent by a [Charged] Action') : greyIf({ kind: 'setCharge', seat: t.side, uid: t.uid, slot: String(s.slot), on: !s.charged })}>${esc(s.label)}</button>`).join('')}</div>`;
}

// ---------- the dock ----------

function dockHtml(): string {
  const me = mySeat();
  const them = otherSeat();
  const lit: string = panel ?? (shownSide() === me ? 'yours' : 'theirs');
  const item = (id: string, label: string, extra = '') =>
    `<button class="pad-dock-b${lit === id ? ' on' : ''}" data-act="dock" data-dock="${id}" aria-pressed="${lit === id}">${extra}<span>${esc(label)}</span></button>`;
  const dot = (s: Side) => `<span class="pad-dock-dot" style="background:${sideColour(s)}"></span>`;
  return item('yours', seatTag(me), dot(me))
    + item('theirs', seatTag(them), dot(them))
    + item('tasks', 'Tasks')
    + item('find', 'Find')
    + item('more', 'More');
}

// ---------- the panels ----------

function panelHtml(): string {
  if (!data) return `<div class="pad-panel-in"><p class="pad-status">Loading the card database…</p></div>`;
  if (panel === 'setup') return setupPanel();
  if (panel === 'gsetup') return setupWinPanel();
  if (panel === 'target') return targetPanel();
  if (panel === 'aura') return auraPanel();
  if (panel === 'combat') return combatPanel();
  if (panel === 'tasks') return tasksPanel();
  if (panel === 'find') return findPanel();
  if (panel === 'build') return buildPanel();
  if (panel === 'inventory') return inventoryPanel();
  return morePanel();
}

function panelHead(title: string): string {
  return `<div class="pad-panel-head">
    <h2 class="pad-h">${esc(title)}</h2>
    <button class="dlg-close pad-panel-x" data-act="close-panel" aria-label="Close">✕</button>
  </div>`;
}

// ---------- table setup ----------
//
// Rounds and battle scale, both configureTable fields the table already
// carries, so a guest sees the host's choice and either may change it.

function setupPanel(): string {
  const limit = roundLimit();
  const rounds = [...new Set([3, 4, 5, 6, limit])].sort((a, b) => a - b);
  return `<div class="pad-panel-in">${panelHead(view.room ? 'Table' : 'Game')}
    ${errHtml()}
    <p class="pad-label pad-sec" style="margin-top:0">Rounds</p>
    <div class="pad-chips">${rounds.map((n) => `<button class="pad-chip${n === limit ? ' on' : ''}" data-act="set-rounds" data-n="${n}"${n === limit ? '' : greyIf({ kind: 'configureTable', seat: mySeat(), roundLimit: n })}>${n}</button>`).join('')}</div>
    <p class="pad-label pad-sec">Points</p>
    <div class="pad-chips">${SCALES.map((s) => `<button class="pad-chip${(table.scale ?? 'standard') === s.id ? ' on' : ''}" data-act="set-scale" data-id="${s.id}"${(table.scale ?? 'standard') === s.id ? '' : greyIf({ kind: 'configureTable', seat: mySeat(), scale: s.id })}>${s.points}<span class="fc-n">${esc(s.name)}</span></button>`).join('')}</div>
    <p class="pad-label pad-sec">Play</p>
    <div class="pad-chips">
      <button class="pad-chip${wantsGuided() || guidedOn(table) ? '' : ' on'}" data-act="set-mode" data-mode="free"${guidedOn(table) ? ' disabled' : ''}>Freeform</button>
      <button class="pad-chip${wantsGuided() || guidedOn(table) ? ' on' : ''}" data-act="set-mode" data-mode="guided"${guidedOn(table) ? ' disabled' : ''}>Guided</button>
    </div>
    ${rulesRow()}
    <p class="pad-label pad-sec">Dice</p>
    <div class="pad-chips">
      <button class="pad-chip${table.tableDice ? ' on' : ''}" data-act="set-dice" data-dice="table" aria-pressed="${!!table.tableDice}">Table rolls</button>
      <button class="pad-chip${table.tableDice ? '' : ' on'}" data-act="set-dice" data-dice="pad" aria-pressed="${!table.tableDice}">Pad rolls</button>
    </div>
    <p class="pad-label pad-sec">Layout</p>
    <div class="pad-chips">${data!.terrain.maps.map((m) => `<button class="pad-chip${table.map === m.id ? ' on' : ''}" data-act="set-layout" data-id="${esc(m.id)}"${table.map === m.id ? '' : greyIf({ kind: 'configureTable', seat: mySeat(), map: m.id })}>${esc(m.name.en || m.id)}</button>`).join('')}<button class="pad-chip${table.map ? '' : ' on'}" data-act="set-layout" data-id=""${!table.map ? '' : greyIf({ kind: 'configureTable', seat: mySeat(), map: '' })}>None</button></div>
    <div class="pad-foot">
      <button class="pad-btn primary" data-act="${wantsGuided() && !guidedOn(table) ? 'g-start' : 'close-panel'}">${
        wantsGuided() && !guidedOn(table) ? (view.room && readiness().me ? 'Waiting for the other player…' : 'Start the guided game') : 'Start'}</button>
    </div>
    ${overrideHtml()}
  </div>`;
}

// The rules the table plays by (OTTO, 2026-09-30: "a settings for enabling or
// disabling. In PAD this would be another button in the setup of the game"):
// the main rules, or a season of the publisher's Season Rules, which are
// optional and never part of the main rules, so the Season chip says so in the
// Season's blue and names what it changes. The HOST's, fixed once the game is
// under way (the engine refuses it after; greyIf shows why).
function rulesRow(): string {
  const on = tableSeason(data!, table);
  const chip = (id: string, label: string, cls = ''): string => {
    const picked = (table.season ?? '') === id;
    // `data-pickseason`, never `data-season`: that one is a Season Rule LINK to
    // the shared router (refsheet.ts), which is asked before this button and
    // swallowed the tap (OTTO, 2026-09-30, "I cannot tell ... selected or not").
    return `<button class="pad-chip${cls}${picked ? ' on' : ''}" data-act="set-season" data-pickseason="${esc(id)}" aria-pressed="${picked}"${
      picked ? '' : greyIf({ kind: 'configureTable', seat: mySeat(), season: id || null })}>${esc(label)}</button>`;
  };
  return `<p class="pad-label pad-sec">Rules</p>
    <div class="pad-chips">${chip('', 'Main rules')}${[...(data!.seasons ?? [])].reverse().map((s) => chip(s.id, s.label, ' season')).join('')}</div>
    ${on ? `<p class="pad-note pad-season-note"><b>${esc(on.label)}, optional:</b> ${on.rules.map((r) => esc(r.basic)).join(' ')}</p>` : ''}`;
}

// A running Guided game, corrected or left behind. Both are the HOST's: a
// correction changes what both players agreed to, and leaving Guided cannot be
// taken back. The other player is only told the state.
function overrideHtml(): string {
  if (!guidedOn(table)) return '';
  const host = solo || view.host;
  const on = !!table.unlocked;
  if (!host) return on ? '<p class="pad-note">The host has unlocked the game: the Tasks, the layout and the squads can be changed.</p>' : '';
  return `<p class="pad-label pad-sec">Override</p>
    <button class="pad-btn${on ? ' primary' : ''}" data-act="unlock" data-on="${on ? '0' : '1'}" aria-pressed="${on}">${on ? 'Unlocked · tap to lock' : 'Unlock'}</button>
    ${on ? '<p class="pad-note">The Main Task, the layout and the squads can now be changed, though Guided play normally settles them. Lock it again when the correction is made.</p>' : ''}
    <button class="pad-btn" data-act="leave-guided">Switch to Freeform</button>`;
}

// ---------- tasks ----------
//
// The pad shows which Task each squad is playing and the card itself; the
// players read it and keep their own VP. Everything that tried to derive a
// score from a board the pad does not have was doing arithmetic on guesses.

function missionOf() {
  return data && table.mission ? data.missions.cards.find((c) => c.id === table.mission) : undefined;
}

function secondaryOf(s: Side) {
  const id = normaliseTasks(table.tasks).secondary[s];
  return id && data ? data.secondary.find((c) => c.id === id) : undefined;
}

function taskCard(attr: string, art: string, name: string, text: string, tag: string): string {
  return `<button class="pad-task" ${attr}>
    <img class="pad-task-art" src="${esc(art)}" alt="" loading="lazy" />
    <span class="pad-task-body">
      <span class="pad-task-name">${esc(name)}</span>
      ${text ? `<span class="pad-task-text">${esc(text)}</span>` : ''}
    </span>
    <span class="pad-task-tag">${esc(tag)}</span>
  </button>`;
}

// What a side's Tasks were pointed at when they were designated: the enemy
// Mech a Bounty names, a Leader, a Tactical Zone. Chosen once in setup and
// not shown again anywhere, so a player could not check it mid-game.
// Three Main Task cards dealt; each squad discards one on Tasks (3.1.3).
function drawThree(): void {
  if (!data) return;
  const pool = [...data.missions.cards.map((c) => c.id)];
  const three: string[] = [];
  while (three.length < 3 && pool.length) three.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  send({ kind: 'configureTable', seat: mySeat(), tasks: { ...normaliseTasks(table.tasks), draw: three, drawDiscards: {} } });
}

// The three Main Tasks dealt (3.1.3), each squad discarding one: the Tasks tab
// and the Game setup window show the same list.
function drawCardsHtml(): string {
  const tasks = normaliseTasks(table.tasks);
  const draw = tasks.draw ?? [];
  const disc = tasks.drawDiscards ?? {};
  const me = mySeat();
  return `<div class="pad-tasklist">${draw.map((id) => {
      const c = data!.missions.cards.find((x) => x.id === id);
      if (!c) return '';
      const by = disc.s1 === id ? 's1' : disc.s2 === id ? 's2' : null;
      const canDiscard = !by && (solo ? true : !disc[me]);
      return `<div class="pad-task${by ? ' discarded' : ''}">
        <img class="pad-task-art" src="${esc(missionImageUrl(c.id))}" alt="" loading="lazy" data-mission="${esc(c.id)}" />
        <span class="pad-task-body"><span class="pad-task-name">${esc(c.name)}</span>${by ? `<span class="pad-task-text">discarded by ${esc(sideName(by))}</span>` : ''}</span>
        ${canDiscard ? `<button class="pad-chip" data-act="discard-task" data-id="${esc(c.id)}">Discard${solo && disc.s1 ? ` (${esc(sideName('s2'))})` : ''}</button>` : ''}
      </div>`;
    }).join('')}</div>
    ${mainTaskLocked() ? '<p class="pad-note">The Main Task is settled once the table edge is picked (3.1.2), so this draw cannot finish.</p>' : ''}`;
}

// ---------- the Game setup window (pad/setupwin.ts; OTTO's pick B, 2026-11-25) ----------
//
// While a Guided game is being set up (from choosing Guided until Begin Round
// 1) the window is what the pad shows when no other panel is open. Closing it,
// or tapping a player tab, puts it away for this game until the strip's
// "Setup steps" chip or a setup button on the strip brings it back.
let setupClosedFor: string | null = null;
let setupMainPick = false;
const setupSecOpen: Partial<Record<Side, boolean>> = {};

function setupRunning(): boolean {
  if (!data) return false;
  if (wantsGuided() && !guidedOn(table)) return true;
  if (!guidedOn(table)) return false;
  const su = normaliseSetup(table.setup);
  return !!su && su.stage !== 'done';
}

function setupExtras(): SetupExtras {
  const season = data ? tableSeason(data, table) : undefined;
  const squadLine = (sd: Side) => {
    const n = sideUnits(sd).length;
    return n ? `${sideName(sd)} · ${table.sideNames?.[sd] ?? `${n} unit${n === 1 ? '' : 's'}`} · ${sidePoints(sd)} pts` : `${sideName(sd)} · no squad yet`;
  };
  const waiting = !!view.room && readiness().me;
  const squadsBody = `<p class="ah-note">Each side adds its squad: a saved squad, a squad file or Mechs built here. A squad added by mistake can be replaced until deployment ends.</p>
    ${(['s1', 's2'] as Side[]).map((sd) => {
      const n = sideUnits(sd).length;
      const canAdd = solo || sd === mySeat();
      return `<div class="pad-turn-row"><span class="pad-turn-name">${esc(shortSide(sd))}</span>
        <span class="pad-turn-val">${n ? `${esc(table.sideNames?.[sd] ?? `${n} units`)} · ${sidePoints(sd)} pts` : '—'}</span>
        ${canAdd ? `<button class="pad-chip" data-act="add-squad" data-side="${sd}">${n ? 'Change' : 'Add a squad'}</button>` : ''}</div>`;
    }).join('')}
    <button class="ah-primary" data-act="g-start"${waiting ? ' disabled' : greyWhy(!table.tokens.length, 'Add the squads first.')}>${waiting ? 'Waiting for the other player…' : 'Start the guided game'}</button>
    <button class="ah-alt" data-act="open-setup">Rounds, points and rules</button>`;
  const draw = normaliseTasks(table.tasks).draw ?? [];
  const mainBody = draw.length
    ? `<p class="ah-note">Three dealt (3.1.3). ${solo ? `Discard one for ${esc(sideName('s1'))}, then one for ${esc(sideName('s2'))}` : 'Each player discards one'}; the last one is played.</p>
       ${drawCardsHtml()}
       <button class="ah-alt" data-act="draw-cancel">Cancel the draw</button>`
    : setupMainPick || !table.mission
      ? (setupMainPick
        ? `<p class="ah-note">Tap the card the table is playing.</p>
           <div class="pad-tasklist">${data!.missions.cards.map((c) =>
             taskCard(`data-act="pick-task" data-kind="mission" data-id="${esc(c.id)}"`, missionImageUrl(c.id), c.name, c.scoring, `${c.vp ?? 0} VP`)).join('')}</div>
           <button class="ah-alt" data-act="ws-choose-main">${table.mission ? 'Keep the current one' : 'Draw instead'}</button>`
        : `<p class="ah-note">Deal three and each squad discards one, or choose the card the table is playing (3.1.3).</p>
           <button class="ah-primary" data-act="ws-draw">Draw 3</button>
           <button class="ah-alt" data-act="ws-choose-main">Choose one</button>`)
      : '';
  const secondaryCards = (sd: Side) => {
    const theirs = normaliseTasks(table.tasks).secondary[sd === 's1' ? 's2' : 's1'];
    return `<div class="pad-tasklist">${data!.secondary.map((c) =>
      taskCard(`data-act="pick-task" data-kind="secondary" data-for="${sd}" data-id="${esc(c.id)}"${c.id === theirs ? ' disabled' : ''}`, secondaryImageUrl(c.id), c.name, c.scoring ?? '', c.id === theirs ? 'theirs' : `${c.vp ?? 0} VP`)).join('')}</div>`;
  };
  return {
    pending: wantsGuided() && !guidedOn(table),
    headline: `Guided · ${scaleOf().points} pts · ${roundLimit()} rounds${season ? ` · ${seasonShort(season.label)}` : ''}`,
    squadLine,
    squadsBody,
    mainBody,
    mainPicking: setupMainPick,
    secondaryCards,
    secondaryOpen: (sd) => !!setupSecOpen[sd],
  };
}

function setupWinPanel(): string {
  return setupWindowHtml(guide, setupExtras());
}

// The engine freezes the Main Task once the table edges are picked (FAQ P1).
function mainTaskLocked(): boolean {
  return tasksLocked(normaliseSetup(table.setup)) && !table.unlocked;
}

// Whatever a side's Task still needs named, asked one after another. Each
// answer takes one off the list; backing out of a question stops the asking
// and leaves the Choose button on the Tasks card.
async function askOwed(forSide: Side): Promise<void> {
  let left = designationsFor(guide, forSide);
  while (left.length) {
    await askDesignation(guide, left[0]);
    const now = designationsFor(guide, forSide);
    if (now.length >= left.length) break;
    left = now;
  }
}

function designated(s: Side): string {
  const tasks = normaliseTasks(table.tasks);
  // One row per thing the Task was pointed at: a small label, the name, and
  // for a unit a View button that goes to its sheet.
  const row = (label: string, value: string, tail = '') =>
    `<div class="pad-desig"><span class="pad-desig-k">${esc(label)}:</span><span class="pad-desig-v">${esc(value)}</span>${tail}</div>`;
  const unitRow = (label: string, uid: number | undefined): string => {
    const u = uid === undefined ? undefined : unitOf(uid);
    return u ? row(label, u.label, `<button class="pad-chip" data-act="view-unit" data-uid="${u.uid}">View</button>`) : '';
  };
  // The Commanders are the MAIN Task's (VIP: Assassination), so they sit on
  // its card, not here.
  const rows: string[] = [unitRow('Target', tasks.secTarget[s])];
  const zoneId = tasks.zone[s];
  if (zoneId) {
    // By the zone's printed name, not its id.
    const zone = (table.zones?.length ? table.zones : data?.zoneData.zones ?? []).find((z) => z.id === zoneId)?.name ?? zoneId;
    // A hold-zone Task pays on who stands in the zone at the end. The pad has
    // no board to read that from, so it is SAID, like a Black Box's zone.
    const card = secondaryOf(s);
    const held = !!tasks.zoneHeld?.[s];
    rows.push(row('Zone', zone, card?.kind === 'hold-zone'
      ? `<button class="pad-chip${held ? ' on' : ''}" data-act="zone-held" data-side="${s}" data-held="${held ? '0' : '1'}" aria-pressed="${held}">Held</button>`
      : ''));
  }
  // Still to be named, and by whom. The button is there for whoever may answer
  // on this phone; across a table the other player's choice is only reported.
  const owed = data ? taskDesignations(data, table).filter((d) => d.side === s && d.what !== 'leader') : [];
  const mineToName = owed.some((d) => solo || d.by === mySeat());
  const ask = !owed.length ? ''
    : mineToName
      ? `<button class="pad-chip on" data-act="designate" data-side="${s}">Choose: ${esc(owed.map((d) => d.label).join(', '))}</button>`
      : `<p class="pad-note">${esc(sideName(owed[0].by))} chooses: ${esc(owed.map((d) => d.label).join(', '))}</p>`;
  return `${rows.join('')}${ask}`;
}

// What the MAIN Task was pointed at: each squad's Commander under VIP:
// Assassination, always in seat order so the two never swap places.
function mainDesignated(): string {
  if (!data || missionOf()?.family !== 'vip') return '';
  const tasks = normaliseTasks(table.tasks);
  const owed = taskDesignations(data, table).filter((d) => d.what === 'leader');
  return (['s1', 's2'] as Side[]).map((s) => {
    const u = tasks.leader[s] === undefined ? undefined : unitOf(tasks.leader[s]!);
    const label = `${shortSide(s)} Commander`;
    if (u) {
      return `<div class="pad-desig"><span class="pad-desig-k">${esc(label)}:</span><span class="pad-desig-v">${esc(u.label)}</span><button class="pad-chip" data-act="view-unit" data-uid="${u.uid}">View</button></div>`;
    }
    const mine = owed.find((d) => d.side === s);
    if (!mine) return '';
    return solo || mine.by === mySeat()
      ? `<button class="pad-chip on" data-act="designate-leader" data-side="${s}">Choose: ${esc(label)}</button>`
      : `<p class="pad-note">${esc(sideName(mine.by))} chooses: ${esc(label)}</p>`;
  }).join('');
}

// The Task Items as the table has them, and what this round would pay. The
// pad has no board, so Control, Terminals and where a Black Box is carried are
// SAID (claimItem, takeBlackBox); kills are already counted as attacks
// resolve. The arithmetic is scoring.ts, the same one every page uses.
function scoreSheet(tasks: TaskState): string {
  const m = missionOf();
  // No Main Task is no reason to hide the sheet: the Secondaries and the kills
  // score without one.
  if (!data) return '';
  const me = mySeat();
  const them = otherSeat();
  const zoneName = (id: string) => data!.zoneData.zones.find((z) => z.id === id)?.name ?? id;
  const wantsZone = (m as { scoringZone?: string } | undefined)?.scoringZone;
  const claimChips = (itemId: string, held: Side | null | undefined) => `<span class="pad-chips">
      <button class="pad-chip${!held ? ' on' : ''}" data-act="claim" data-item="${esc(itemId)}" data-side="">None</button>
      <button class="pad-chip${held === me ? ' on' : ''}" data-act="claim" data-item="${esc(itemId)}" data-side="${me}">${esc(shortSide(me))}</button>
      <button class="pad-chip${held === them ? ' on' : ''}" data-act="claim" data-item="${esc(itemId)}" data-side="${them}">${esc(shortSide(them))}</button>
    </span>`;
  const rows = tasks.items.map((i) => {
    if (i.kind !== 'blackbox') {
      return `<div class="pad-item"><span class="pad-item-name">${esc(zoneName(i.zone))}<small>${i.kind === 'control' ? 'Control' : 'Terminal'}</small></span>${claimChips(i.id, i.kind === 'control' ? i.control : i.accessed)}</div>`;
    }
    const bearer = i.bearerUid !== undefined ? unitOf(i.bearerUid) : null;
    return `<div class="pad-item"><span class="pad-item-name">Black Box · ${esc(zoneName(i.zone))}<small>${bearer ? esc(`${bearer.label} · ${sideName(bearer.side)}`) : 'On the table'}</small></span>
      <span class="pad-chips">
        ${bearer
          ? `${wantsZone ? `<button class="pad-chip${i.accessed === bearer.side ? ' on' : ''}" data-act="claim" data-item="${esc(i.id)}" data-side="${i.accessed === bearer.side ? '' : bearer.side}">In ${esc(wantsZone)}</button>` : ''}
             <button class="pad-chip" data-act="box-drop" data-item="${esc(i.id)}">Dropped</button>`
          : `<button class="pad-chip" data-act="box-take" data-item="${esc(i.id)}"${greyWhy(!boxTakers().length, NO_BOX_TAKER)}>Picked up</button>`}
      </span></div>`;
  }).join('');
  // The round limit, or a fallen VIP Commander (ruling I2).
  const last = gameEndsThisRound(data, table);
  const got = previewScore(data, table, last, { settle: false, zoneCells: () => [] });
  // Scored once a round. A Guided game writes the End step; a Freeform one has
  // no script, so the Award carries a key for the round and it is read back
  // off the same `scored` list the scorers use - shared, so both phones agree.
  // Once the game is over nothing more is scored: the Game over chip opened
  // this sheet on a "Round 6" that paid Control again (audit Phase 6, B3).
  const paid = roundScored() || gameOver();
  const lines = got.lines.map((l) => `<div class="pad-score-line"><b style="color:${sideColour(l.side)}">${l.vp > 0 ? '+' : ''}${l.vp}</b><span>${esc(sideName(l.side))} · ${esc(l.why)}</span></div>`).join('');
  return `${rows ? `<p class="pad-label pad-sec">Task Items</p>${rows}` : ''}
    <p class="pad-label pad-sec">Round ${table.round.n}${paid ? ' · scored' : ''}</p>
    ${paid ? '' : lines || '<p class="pad-note">Nothing scores yet.</p>'}
    ${got.lines.length && !paid ? `<button class="pad-btn primary" data-act="award">Award ${got[me]} : ${got[them]}</button>` : ''}`;
}

// A Part tapped to its next state. Into Destroyed, the table says who did it,
// so the kill is credited to that unit: it went to the other squad as nobody,
// so Weapons Test never counted a tapped kill and an own kill broke Mercy
// (audit Phase 6, D8). A worse Part is a Penetration written down, and a bearer
// drops its Black Boxes, placed on the table by the attacker (5.3.1, P3; F11).
async function tapPart(t: Token, slot: PartSlot | 'main'): Promise<void> {
  const was = t.partStates[slot] ?? 'intact';
  const next = nextState(t, slot);
  let by: number | undefined;
  if (next === 'destroyed' && was !== 'destroyed') {
    const who = table.tokens.filter((u) => u.uid !== t.uid && u.deployed !== false && !isDead(u));
    const pick = await choiceDialog({
      title: 'Destroyed by?',
      body: `${t.label}'s ${SLOT_LABEL[slot] ?? slot} is destroyed. Which unit did it? The kill is theirs (FAQ P4).`,
      choices: [
        ...who.filter((u) => u.side !== t.side).map((u) => ({ id: String(u.uid), label: `${u.label} · ${sideName(u.side)}` })),
        ...who.filter((u) => u.side === t.side).map((u) => ({ id: String(u.uid), label: `${u.label} · ${sideName(u.side)} (its own squad)` })),
        { id: 'none', label: 'Not recorded' },
        { id: '__no', label: 'Cancel', cancel: true },
      ],
      stacked: true,
    });
    if (pick === null || pick === '__no') return;
    if (pick !== 'none') by = Number(pick);
  }
  if (!send({ kind: 'setPartState', seat: mySeat(), uid: t.uid, slot: slot as PartSlot, state: next, ...(by !== undefined ? { by } : {}) })) return;
  const rank = { intact: 0, damaged: 1, destroyed: 2 } as const;
  if (rank[next] > rank[was]) dropBoxesOf(t);
}

// A Penetrated bearer's Boxes, off it and onto the table, joined to the tap
// that recorded the Penetration as one Undo. The claim goes first, so a later
// carrier does not inherit it.
function dropBoxesOf(t: Token): void {
  const held = normaliseTasks(table.tasks).items.filter((i) => i.kind === 'blackbox' && i.bearerUid === t.uid);
  for (const box of held) {
    if (box.accessed) send({ kind: 'claimItem', seat: mySeat(), itemId: box.id, side: null, chain: 'join' });
    // Recorded by whoever keeps the sheet, under one of their own units: a
    // drop is actor-optional, but an actor of the other squad was refused
    // (ruled R6; audit Phase 7, P7D 3).
    send({ kind: 'dropBlackBox', ...sourceFor(t), itemId: box.id, to: { col: t.col, row: t.row }, chain: 'join' });
  }
  if (held.length) {
    toast(`${t.label} was Penetrated carrying ${held.length === 1 ? 'a Black Box, which drops' : `${held.length} Black Boxes, which drop`} in Contact with its base. The attacker places ${held.length === 1 ? 'it' : 'them'} on the table (5.3.1).`, 'table');
  }
}

// Who could carry a Black Box: a unit with a free Freehand Part (5.3.1). The
// "Picked up" button is greyed by it and the tap reads it again. In a room
// only this pad's own squad: the pick-up is its bearer's command, and one
// sent for the other squad is refused (ruled R6; audit Phase 7, P7D 3).
function boxTakers(): { u: Token; hands: ReturnType<typeof freehandSlots> }[] {
  if (!data) return [];
  const tasks = normaliseTasks(table.tasks);
  return table.tokens.filter((u) => u.kind !== 'projectile' && u.deployed !== false && !isDead(u) && canCommand(u))
    .map((u) => ({ u, hands: freehandSlots(data!, u, boxHands(tasks, u.uid), [], true) }))
    .filter((x) => x.hands.length);
}
// Who carries a Black Box: a unit with a free Freehand Part (5.3.1).
async function takeBox(itemId: string): Promise<void> {
  if (!data) return;
  const able = boxTakers();
  if (!able.length) { toast(NO_BOX_TAKER, 'refused'); return; }
  const who = await choiceDialog({ title: 'Black Box', choices: able.map((x) => ({ id: String(x.u.uid), label: `${x.u.label} · ${sideName(x.u.side)}` })), stacked: true });
  if (who === null) return;
  const pick = able.find((x) => String(x.u.uid) === who)!;
  const slot = pick.hands.length === 1 ? String(pick.hands[0].slot)
    : await choiceDialog({ title: pick.u.label, choices: pick.hands.map((h) => ({ id: String(h.slot), label: h.label })), stacked: true });
  if (slot === null) return;
  send({ kind: 'takeBlackBox', seat: pick.u.side, uid: pick.u.uid, itemId, slot });
}

function tasksPanel(): string {
  const me = mySeat();
  const them = otherSeat();
  const tasks = normaliseTasks(table.tasks);
  const mission = missionOf();

  if (picking === 'main') {
    return `<div class="pad-panel-in">${panelHead('Main Task')}
      <p class="pad-lead">Tap the card the table is playing.</p>
      <div class="pad-tasklist">${data!.missions.cards.map((c) =>
        taskCard(`data-act="pick-task" data-kind="mission" data-id="${esc(c.id)}"`, missionImageUrl(c.id), c.name, c.scoring, `${c.vp ?? 0} VP`)).join('')}</div>
      <button class="pad-btn" data-act="pick-cancel">Cancel</button>
    </div>`;
  }
  if (picking === 'environment') {
    return `<div class="pad-panel-in">${panelHead('Environment Card')}
      <div class="pad-tasklist">${data!.environments.cards.map((c) =>
        taskCard(`data-act="pick-task" data-kind="environment" data-id="${esc(c.id)}"`, environmentImageUrl(c.id), c.name, c.text, '')).join('')}</div>
      <button class="pad-btn" data-act="pick-cancel">Cancel</button>
    </div>`;
  }
  if (picking === 'secondary') {
    // The box holds one of each, so the other squad's card is theirs (ruling
    // I17): shown, and greyed.
    const theirs = normaliseTasks(table.tasks).secondary[pickFor === 's1' ? 's2' : 's1'];
    return `<div class="pad-panel-in">${panelHead('Secondary Task')}
      <p class="pad-lead">${esc(sideName(pickFor))}.</p>
      <div class="pad-tasklist">${data!.secondary.map((c) =>
        taskCard(`data-act="pick-task" data-kind="secondary" data-id="${esc(c.id)}"${c.id === theirs ? ' disabled' : ''}`, secondaryImageUrl(c.id), c.name, c.scoring ?? '', c.id === theirs ? 'theirs' : `${c.vp ?? 0} VP`)).join('')}</div>
      <button class="pad-btn" data-act="pick-cancel">Cancel</button>
    </div>`;
  }

  const draw = tasks.draw ?? [];
  const disc = tasks.drawDiscards ?? {};
  // Three dealt, each squad discards one, the last is played (3.1.3). Solo
  // takes both discards on one phone.
  const drawHtml = draw.length ? `<p class="pad-label pad-sec">Main Task</p>
    ${drawCardsHtml()}
    <button class="pad-btn" data-act="draw-cancel">Cancel the draw</button>` : '';

  const layout = data!.terrain.maps.find((m) => m.id === table.map);
  const layoutHtml = `<p class="pad-label pad-sec">Layout</p>
    ${layout
      ? `<div class="pad-task chosen">
          <img class="pad-task-card" src="${esc(battlefieldCardUrl(layout.id))}" alt="${esc(layout.name.en || layout.id)}" data-battlefield="${esc(layout.id)}" />
          <span class="pad-task-row"><span class="pad-task-name">${esc(layout.name.en || layout.id)}</span><button class="pad-chip" data-act="open-setup">change</button></span>
        </div>`
      : '<button class="pad-btn" data-act="open-setup">Choose</button>'}`;

  // Environment Cards (5.4.1): placed on Grids while the battlefield is set
  // up, no more than the layout allows. The pad records which card covers
  // which Grid; the table places them.
  const placed = table.environments ?? [];
  const cap = environmentAllowance(data!, table);
  const envName = (id: string) => data!.environments.cards.find((c) => c.id === id)?.name ?? id;
  const envHtml = `<p class="pad-label pad-sec">Environment Cards <b>${placed.length}/${cap}</b></p>
    ${placed.length ? `<div class="pad-chips" style="margin-bottom:8px">${placed.map((e) => `<span class="pad-chip pad-env">${esc(envName(e.card))} · ${String.fromCharCode(65 + e.col)}${e.row + 1}<button class="ui-x" data-act="env-lift" data-at="${e.col},${e.row}" aria-label="Take ${esc(envName(e.card))} off">✕</button></span>`).join('')}</div>` : ''}
    ${placed.length < cap ? '<button class="pad-btn" data-act="pick-env">Place a card</button>' : ''}`;

  const slot = (label: string, card: { id: string; name: string } | undefined,
                art: (id: string) => string, imgAttr: string, act: string | null, pointed = '') => `
    <p class="pad-label pad-sec">${esc(label)}</p>
    ${card
      ? `<div class="pad-task chosen">
          <span class="pad-task-row">
            <span class="pad-task-name">${esc(card.name)}</span>
            ${act ? `<button class="pad-chip" data-act="${act}">change</button>` : ''}
          </span>
          ${pointed}
          <img class="pad-task-card" src="${esc(art(card.id))}" alt="${esc(card.name)}" ${imgAttr} />
        </div>`
      : act
        ? `<button class="pad-btn" data-act="${act}">Choose</button>`
        : '<p class="pad-note">Not chosen.</p>'}`;

  const vpSide = (s: Side, label: string) => `<div class="pad-vp-side">
      <button class="pad-step" data-act="vp" data-by="-1" data-side="${s}" aria-label="${esc(label)}: one less">−</button>
      <span class="pad-vp-n" style="color:${sideColour(s)}">${tasks.vp[s]}</span>
      <button class="pad-step" data-act="vp" data-by="1" data-side="${s}" aria-label="${esc(label)}: one more">+</button>
      <span class="pad-label">${esc(label)}</span>
    </div>`;

  const result = complete() ? gameResult(tasks, table.tokens, data ? lowValueOf(data) : undefined) : null;
  const st = logged?.game === gameId() ? logged : null;
  const recordHtml = !result ? '' : `<p class="pad-label pad-sec">Game over</p>
    <p class="pad-lead">${result.winner ? `${esc(sideName(result.winner))} wins: ${esc(result.why)}.` : `A draw: ${esc(result.why)}.`}</p>
    <p class="pad-note">${esc(logNote(st))}</p>
    ${st?.state === 'failed' ? '<button class="pad-btn primary" data-act="relog">Try again</button>' : ''}`;
  return `<div class="pad-panel-in">${panelHead('Tasks')}
    ${errHtml()}
    ${recordHtml}
    <div class="pad-vp">${vpSide(me, shortSide(me))}${vpSide(them, shortSide(them))}</div>
    ${scoreSheet(tasks)}
    ${layoutHtml}
    ${envHtml}
    ${drawHtml || (mission
      ? slot('Main Task', mission, missionImageUrl, `data-mission="${esc(mission.id)}"`, mainTaskLocked() ? null : 'pick-main', mainDesignated())
      : `<p class="pad-label pad-sec">Main Task</p>
         ${mainTaskLocked()
           // Offering a draw the engine will refuse to finish is how a table got
           // stuck on "discard" with no way to a Main Task.
           ? '<p class="pad-note">Not chosen. The Main Task is settled once the table edges are picked (FAQ P1).</p>'
           : '<div class="pad-chips"><button class="pad-chip on" data-act="draw-tasks">Draw 3</button><button class="pad-chip" data-act="pick-main">Choose</button></div>'}`)}
    ${slot(`${sideName(me)} · Secondary`, secondaryOf(me), secondaryImageUrl, secondaryOf(me) ? `data-secondary="${esc(secondaryOf(me)!.id)}"` : '', 'pick-sec', designated(me))}
    ${slot(`${sideName(them)} · Secondary`, secondaryOf(them), secondaryImageUrl, secondaryOf(them) ? `data-secondary="${esc(secondaryOf(them)!.id)}"` : '', solo ? 'pick-sec-them' : null, designated(them))}
    <p class="pad-label pad-sec">Notes</p>
    <textarea class="pad-input" id="pad-notes" rows="3" placeholder="Notes"></textarea>
  </div>`;
}

// ---------- more ----------

// A running game whose deployment has closed takes no more units (the rule
// lives in importSquad's check; this only reads the same setup stage).
function squadsClosed(): boolean {
  return normaliseSetup(table.setup)?.stage === 'done' && !table.unlocked;
}

// Squads may change until the game is under way (player feedback,
// 2026-11-25): a Guided game closes them when deployment ends (3.1.4, which
// the engine holds too); a Freeform table once the first phase has turned.
// Freeform keeps a way round it, since nothing there enforces the setup.
let squadsUnlocked: string | null = null; // the game it was unlocked for
function squadsLocked(): string | null {
  if (squadsClosed()) return 'The squads are set: deployment is finished (3.1.4). End the game to change them.';
  if (squadsUnlocked === gameId() || normaliseSetup(table.setup) || wantsGuided() || gameOver()) return null;
  if (table.round.n > 1 || table.round.phase > 0) return 'The game is under way, so the squads are set.';
  return null;
}

function morePanel(): string {
  const room = view.room;
  const me = mySeat();
  const hist = historyEntries().slice(-5).reverse();
  const seats = room ? (['s1', 's2'] as const).map((s) => {
    const name = room.seats[s];
    const online = room.online[s];
    const mine = view.seat === s;
    if (!name) {
      return `<div class="pad-seat"><span class="pad-dot"></span>
        <span class="pad-seat-name pad-bar-dim">Waiting for a player…</span></div>`;
    }
    return `<div class="pad-seat${mine ? ' me' : ''}">
      <span class="pad-dot${online ? ' on' : ''}"></span>
      <span class="pad-seat-name">${esc(name)}</span>
      <span class="pad-seat-tag">${mine ? 'you' : online ? 'here' : 'away'}</span>
    </div>`;
  }).join('') : '';
  const r = table.round;
  return `<div class="pad-panel-in">${panelHead(room ? 'Table' : 'Tracking solo')}
    ${errHtml()}
    ${room ? `<div class="pad-room">${esc(room.id)}</div>
      ${seats}` : ''}

    <p class="pad-label pad-sec">Round</p>
    <div class="pad-row">
      <span class="pad-label">${roundLimit()} rounds · ${scaleOf().points} points</span>
      <button class="pad-chip" data-act="open-setup">Change</button>
    </div>
    <div class="pad-row">
      <span class="pad-num">${gameOver() ? 'Over' : `R${r.n}`}<span class="pad-of pad-phase"> // ${gameOver() ? 'final' : esc(PHASES[r.phase] ?? '')}</span></span>
      <div class="pad-chips">
        <button class="pad-chip" data-act="phase-back"${greyWhy(!(r.phase > 0 && !strictLock()), strictLock() ?? 'This is the first phase of the round.')}>Back a phase</button>
        ${gameOver() ? '' : `<button class="pad-chip on" data-act="phase">${room ? (readiness().me ? 'Waiting…' : 'Continue') : 'Next phase'}</button>`}
      </div>
    </div>
    ${gameUnderway() && !complete() ? `<button class="pad-btn primary" data-act="game-over" style="margin-top:8px">Game over</button><p class="pad-note" data-note="log-plan">${esc(logPlanNote())}</p>` : ''}
    <button class="pad-btn" data-act="rounds-reset" style="margin-top:8px"${greyWhy(!!strictLock(), strictLock() ?? '')}>Start the rounds over</button>
    ${gameUnderway() && !gameOver() ? '<button class="pad-btn" data-act="concede" style="margin-top:8px">Concede the game</button>' : ''}

    <p class="pad-label pad-sec">Squads</p>
    ${solo ? `<div class="pad-chips pad-squad-pick" style="margin-bottom:8px">
      <button class="pad-chip${squadSide === 's1' ? ' on' : ''}" data-act="squad-side" data-side="s1">P1</button>
      <button class="pad-chip${squadSide === 's2' ? ' on' : ''}" data-act="squad-side" data-side="s2">P2</button>
      <span class="pad-squad-pts">${sidePoints(squadSide)} pts</span>
    </div>` : `<p class="pad-label" style="margin-bottom:8px">${sidePoints(mySeat())} pts on the table</p>`}
    ${squadProblemsHtml(solo ? squadSide : mySeat())}
    ${squadsLocked()
      // 3.1.4: a squad joins before deployment is finished. The engine refused
      // the add and said so in an error line that was easy to miss, while the
      // buttons went on looking usable.
      ? `<p class="pad-note" data-note="squads-locked">${esc(squadsLocked()!)}</p>${squadsClosed() ? '' : '<button class="pad-link" data-act="squads-unlock">Change them anyway</button>'}`
      : `<button class="pad-btn primary" data-act="file">Squad file…</button>
    <button class="pad-btn" data-act="build">Build a Mech</button>
    <button class="pad-btn" data-act="drone">Add a Drone</button>
    ${sideUnits(solo ? squadSide : mySeat()).length ? '<button class="pad-btn" data-act="clear-side">Remove this squad</button>' : ''}`}
    <button class="pad-btn" data-act="projectile">Add a Projectile</button>
    ${collectionRows()}
    <p class="pad-label pad-sec">Tactics Cards</p>
    ${tacticsHtml(solo ? squadSide : mySeat())}
    ${savedHtml()}

    ${attackActive() || attackWatching() || ewActive() || ewWatching() ? `<p class="pad-label pad-sec">Attack</p><button class="pad-btn" data-act="dock" data-dock="combat">Open the attack window</button>` : ''}
    ${destroyedList()}
    <p class="pad-label pad-sec">History</p>
    ${hist.length ? `<div class="pad-hist">${hist.map((h) => `<div class="pad-hist-row"><span>${esc(h.human ?? h.kind)}</span><small>R${h.round}</small></div>`).join('')}</div>` : '<p class="pad-note">Nothing recorded yet.</p>'}
    <button class="pad-btn" data-act="undo"${historyDepth() ? '' : ' disabled'}>Undo the last thing</button>

    <p class="pad-label pad-sec">Rules</p>
    <div class="pad-chips">
      <button class="pad-chip" data-act="find-scope" data-scope="rules">Phases, timings, stances, tokens</button>
      <button class="pad-chip" data-act="find-scope" data-scope="keywords">Glossary</button>
    </div>

    <div class="pad-foot">
      <button class="pad-btn" data-act="report">Report a problem</button>
      ${room
        ? `<button class="pad-btn" data-act="leave">Leave the table</button>
           ${view.host ? '<button class="pad-btn danger" data-act="close-room">Close the table for everyone</button>' : ''}`
        : `<button class="pad-btn" data-act="solo-leave">Leave the game</button>
           <button class="pad-btn danger" data-act="solo-end">Delete this game</button>`}
      ${account
        ? `<button class="pad-btn" data-act="account">Account</button>
           <p class="pad-note">Signed in as ${esc(account.username)}${room ? ` · seat ${me === 's1' ? '1' : '2'}` : ''}</p>`
        : `<button class="pad-btn" data-act="solo-to-signin">Sign in</button>
           <p class="pad-note">Not signed in</p>`}
    </div>
  </div>`;
}

// ---------- the mech builder ----------
//
// The BOARD'S picker, not a phone copy of it. openPartPicker already knows how
// to group by faction, show the art, pin two cards against each other and warn
// when a Part would break a Mech's single-faction rule (5.1). What the pad
// supplies is the slot list around it.

// The slot list, the points, the faction rule and the rows are the SHARED
// builder's (src/mechbuilder.ts), the same one the tabletop's Add tab mounts.
// What the pad supplies is its shelf and what Add does.
let build: MechLoadout = {};

function openBuildSlot(slot: BuildSlot): void {
  const d = data;
  if (!d) return;
  openMechSlot({
    data: d,
    loadout: build,
    slot,
    // The build rules (buildrules.ts): one faction per mech and, when the
    // build is going into this seat's squad rather than being a saved preset
    // under edit, the squad's faction and its free pilots.
    cards: legalSlotCards(d, build, slot, editing ? undefined : seatUnits(solo ? squadSide : mySeat()), slotPool(d, slot, build[slot.key])),
    // What the other slots of this build already took comes off the shelf too;
    // the slot being filled does not, so a card can be re-picked.
    remaining: (c) => {
      const left = leftOf(c);
      if (left === null) return null;
      const taken = BUILD_SLOTS.filter((s) => s.key !== slot.key && build[s.key] === c.id).length;
      return Math.max(0, left - taken);
    },
    onPick: (card) => {
      build = { ...build, [slot.key]: card.id };
      render();
    },
  });
}

// ---------- Detonation (4.7.5, 4.7.6) ----------
//
// A Projectile's Delayed Action, the Match Centre's detonation resolver with
// the table naming who is within range. Damage goes through the attack window
// as Explosion damage, one target after another; an effect card applies its
// Token; a smoke card is placed on the table. The Projectile is destroyed at
// the end (4.7.5).
// `hit` is every unit this blast has already reached: one Detonation touches
// a unit once, so it drops off the list instead of being pickable again.
// `scanned`: camouflaged targets its Scan was tried on; `scanning`: the list
// waits for that Scan, and any Manifestation it won, to finish (A3).
let detonating: { uid: number; actionId: string; single?: boolean; fired?: boolean; hit?: number[]; scanned?: number[]; scanning?: boolean } | null = null;

function detonationText(a: CardAction): string {
  const en = a.description?.en?.trim();
  if (en && !/[぀-ヿ一-鿿]/.test(en)) return en;
  return data?.actionTranslation(a.id)?.english?.trim() || a.description?.zh?.trim() || '';
}

// `joined`: a command already went out in this tap (the launch, or the paid
// Delayed Action), so the smoke's removal chains to it for Undo.
async function detonate(proj: Token, actionId: string, joined = false): Promise<void> {
  if (!data) return;
  const a = tokenCards(data, proj).flatMap((c) => c.card.actions ?? []).find((x) => x.id === actionId);
  if (!a) return;
  const smoke = smokePlacement(a);
  if (smoke) {
    toast(`${proj.label}: ${smoke.count} Smoke Screen${smoke.count === 1 ? '' : 's'} on the table.`, 'table');
    send({ kind: 'despawn', seat: proj.side, uid: proj.uid, targetUid: proj.uid, ...(joined ? { chain: 'join' as const } : {}) });
    await askInSmoke(proj.uid);
    nextDetonation();
    return;
  }
  detonating = { uid: proj.uid, actionId };
  await continueDetonation();
}

// Once the Screens are on the table: which units now stand in one, marked In
// smoke in one go rather than a unit at a time (OTTO, 2026-09-29). A unit
// already marked is left as it is, and so not offered. The marks join the
// smoke in the History, so one Undo takes the lot back.
async function askInSmoke(gone: number): Promise<void> {
  const units = table.tokens.filter((u) => u.uid !== gone && u.deployed !== false && !isDead(u) && statusCount(u.statuses, 'smoke') === 0);
  if (!units.length) return;
  const ids = await pickManyDialog({
    title: 'Are any units now in smoke?',
    body: 'Pick each unit that stands in a Smoke Screen on the table.',
    rows: units.map((u) => ({ id: String(u.uid), label: u.label, note: sideName(u.side), on: false })),
    confirmLabel: 'Mark In smoke',
    cancelLabel: 'None are',
  });
  for (const id of ids ?? []) {
    const u = unitOf(Number(id));
    if (u) send({ kind: 'applyStatus', ...sourceFor(u), targetUid: u.uid, statusId: 'smoke', chain: 'join' });
  }
}

// Asks for the next unit the blast reaches; the window's close brings the
// question back until Done, which destroys the Projectile.
async function continueDetonation(): Promise<void> {
  const d = detonating;
  if (!d || !data) return;
  const proj = unitOf(d.uid);
  const a = proj ? tokenCards(data, proj).flatMap((c) => c.card.actions ?? []).find((x) => x.id === d.actionId) : undefined;
  if (!proj || !a) { detonating = null; return; }
  // A single-target card is done once its one attack has closed.
  if (d.single && d.fired) {
    detonating = null;
    if (send({ kind: 'despawn', seat: proj.side, uid: proj.uid, targetUid: proj.uid })) toast(`${proj.label} detonated and is destroyed (4.7.5).`);
    nextDetonation();
    return;
  }
  const name = a.name.en || d.actionId;
  const damaging = !!((a.yellowDice ?? 0) || (a.redDice ?? 0));
  const scope = explosionScope(a, data.actionTranslation(a.id)?.english ?? undefined);
  const effectStatus = damaging ? null : (/interfer|jam|stun/i.test(`${name} ${detonationText(a)}`) ? 'fci' : null);
  // Range 0 is the Projectile's own Grid, and reads better said that way.
  const reach = a.range ? `within Range ${a.range}` : 'in its Grid';
  const units = table.tokens.filter((x) => x.uid !== proj.uid && x.deployed !== false && !isDead(x) && !(d.hit ?? []).includes(x.uid));
  // p.71 (A3): a camouflaged target is Scanned first, the Projectile the
  // Initiator, or cannot be picked at all; a Scanned one waits until it has
  // appeared, and a failed Scan leaves only Done.
  const reactions = table.script?.reactions ?? [];
  const camoOf = (x: Token) => (damaging ? explosionCamo(data!, proj, a, x) : null);
  const scanTag = (x: Token): { tag: string; off: boolean } => {
    const camo = camoOf(x);
    if (!camo) return { tag: '', off: false };
    if ('why' in camo) return { tag: ' · hidden', off: true };
    const st = (d.scanned ?? []).includes(x.uid) ? blastScanState(reactions, proj, x) : null;
    return st === 'appearing' ? { tag: ' · appearing', off: true } : st === 'failed' ? { tag: ' · Scan failed', off: true } : { tag: ' · Scan first', off: false };
  };
  // The card's own target rule (4.7.5; A5). The table judges the Range, so a
  // Unit Type taken first is named rather than applied.
  const barOf = (x: Token) => (damaging ? detonationBar(table.tokens, proj, a, units, x, { tableJudges: true }) : '');
  const first = damaging && scope !== 'all' ? detonationPriority(a) : null;
  // The order the table keeps by hand (Supplementary Rules 1.04, 1.9): a
  // Pholcus's blast before the Mines its jump sets off, and two squads' Mines
  // in turn from this round's First Player. The pad cannot see which went off
  // together, so it says the rule rather than keeping the order.
  const order = !damaging ? ''
    : jumpsToTarget(a) && !proj.unfoldBlast ? ' It jumps into that unit\'s Grid first: a Mine there goes off after this blast, and one this blast destroys does not (Supplementary Rules 1.04, 1.9).'
    : proj.mine ? ` If both squads' Mines went off together, ${sideName(table.round.firstPlayer)} resolves one first as this round's First Player, then the squads take turns (Supplementary Rules 1.04, 1.9).`
    : '';
  const pick = await choiceDialog({
    title: `${name} · ${proj.label}`,
    body: damaging
      ? scope === 'all' ? `Every unit ${reach}, allies too, takes a separate attack (4.7.6). Name each one.${order}` : `One target ${reach}.${first ? ` ${first} first, if one is in Range (4.7.5).` : ''}${order}`
      : effectStatus ? `Each unit ${reach} the card affects gains the Token.` : `${detonationText(a) || 'See the card.'} Apply it on the table.`,
    choices: [
      ...units.map((x) => {
        const st = scanTag(x);
        const bar = barOf(x);
        return { id: String(x.uid), label: `${x.side === proj.side ? 'Ally' : 'Enemy'} · ${x.label}${bar ? ` · ${bar}` : st.tag}`, disabled: st.off || !!bar };
      }),
      // The PK3 with nothing to take stays (GoF 1.021; A6).
      ...(damaging && keptWithoutTarget(a) ? [{ id: '__stay', label: 'No target in Range: it stays' }] : []),
      { id: '__done', label: 'Done, the Projectile is destroyed', primary: true },
      { id: '__keep', label: 'Cancel', cancel: true },
    ],
    stacked: true,
  });
  if (pick === null || pick === '__keep') { detonating = null; return; }
  if (pick === '__stay') {
    detonating = null;
    toast(`${proj.label} has no target in Range and stays (GoF 1.021).`);
    nextDetonation();
    return;
  }
  if (pick === '__done') {
    detonating = null;
    if (send({ kind: 'despawn', seat: proj.side, uid: proj.uid, targetUid: proj.uid })) toast(`${proj.label} detonated and is destroyed (4.7.5).`);
    nextDetonation();
    return;
  }
  const hit = unitOf(Number(pick));
  if (!hit) { void continueDetonation(); return; }
  // The Scan first (A3). The list waits for it, and for the Manifestation a
  // won Scan owes, then comes back through render(); a failed one leaves the
  // unit greyed and Done, which destroys the Projectile.
  if (damaging && camoOf(hit)) {
    detonating = { ...d, scanned: [...(d.scanned ?? []), hit.uid], scanning: true };
    if (!beginBlastScan(proj, hit)) {
      detonating = { ...detonating, scanning: false };
      void continueDetonation();
    }
    return;
  }
  // A Missile flies to its target first, and the flight is Intercepted at
  // either end (4.9; A2). With no board the table resolves that and says
  // whether it came through. A Missile Group's pick is recorded, so the rest
  // of the group follow it (p.94; ruling I12).
  if (damaging && fliesToTarget(a)) {
    if (proj.group !== undefined) send({ kind: 'flyToTarget', seat: proj.side, uid: proj.uid, actionId: a.id, targetUid: hit.uid });
    const through = await choiceDialog({
      title: `${proj.label} flies to ${hit.label}`,
      body: 'Its flight is Intercepted by the enemy units in Range of either end (4.9).',
      choices: [{ id: 'yes', label: 'It came through', primary: true }, { id: 'no', label: 'It was shot down', cancel: true }],
    });
    if (through !== 'yes') {
      detonating = null;
      if (send({ kind: 'despawn', seat: proj.side, uid: proj.uid, targetUid: proj.uid })) toast(`${proj.label} was shot down before its Explosion (4.9).`);
      nextDetonation();
      return;
    }
  }
  if (damaging) {
    detonating = { ...d, single: scope !== 'all', fired: true, hit: [...(d.hit ?? []), hit.uid] };
    panel = 'combat';
    render();
    if (!beginAttack(proj, d.actionId, hit, { protection: 0, backAttack: false, explosion: true })) { panel = null; detonating = null; render(); }
    return;
  }
  if (effectStatus) send({ kind: 'applyStatus', seat: proj.side, uid: proj.uid, targetUid: hit.uid, statusId: effectStatus });
  else toast(`${hit.label}: ${name}, applied on the table.`);
  detonating = { ...d, hit: [...(d.hit ?? []), hit.uid] };
  void continueDetonation();
}

// ---------- the game's log ----------
//
// OTTO, 2026-10-10: for a player who switched game logging on (the account
// screen), a finished Pad game is logged by itself, nothing asked. A Pad game
// is finished at the final round's End Phase, when a squad has no Mech left,
// or when the table says so with Game over; a game stopped before any of those
// is not logged. gamelog.ts builds it; both phones of a room log one game.
let track: GameTrack | null = null;
let trackFor: string | null = null;
// Game over pressed for this game (gameId).
let calledFor: string | null = null;
let logged: { game: string; state: 'off' | 'signedout' | 'sending' | 'done' | 'failed'; why?: string } | null = null;
let logging: Promise<void> | null = null;

function recordKey(): string {
  return view.room?.id ?? soloId ?? 'table';
}

// This game: the table, and how its battle began.
function gameId(): string {
  return `${recordKey()}|${track?.openingBasis ?? ''}`;
}

function trackAfter(): void {
  if (!data || catchingUp) return;
  const key = recordKey();
  if (!track || trackFor !== key) {
    track = GameTrack.resume(key);
    trackFor = key;
  }
  track.observe(table);
  track.keep(key);
  logIfComplete();
}

function complete(): 'rounds' | 'wiped' | 'conceded' | 'called' | null {
  if (normaliseTasks(table.tasks).conceded) return 'conceded';
  if (finished()) return 'rounds';
  if (squadWiped(table)) return 'wiped';
  return calledFor !== null && calledFor === gameId() ? 'called' : null;
}

function logIfComplete(retry = false): void {
  const ended = complete();
  if (!ended || !data) return;
  const game = gameId();
  if (logged?.game === game && !(retry && logged.state === 'failed')) return;
  if (!account) { logged = { game, state: 'signedout' }; return; }
  if (!api.logs('games')) { logged = { game, state: 'off' }; return; }
  logged = { game, state: 'sending' };
  logging = recordMatch(ended).then((why) => {
    logged = why ? { game, state: 'failed', why } : { game, state: 'done' };
    logging = null;
    render();
  });
}

function logNote(st: typeof logged): string {
  switch (st?.state) {
    case 'done': return 'Logged to your account.';
    case 'sending': return 'Logging the game…';
    case 'failed': return `Not logged: ${st.why ?? 'the server did not answer.'}`;
    case 'signedout': return 'Sign in to log your games.';
    case 'off': return 'Game logging is off. It can be switched on from your account.';
    default: return '';
  }
}

// A game is under way: a Guided one past deployment, or a table with no
// Guided setup (Freeform, or a Guided game switched to Freeform, which drops
// the setup) with a Mech on each side. Game over and Concede are offered on
// this. They used to need the Guided setup, so a Freeform table, and a game
// switched to Freeform, had no way to end and be logged short of the round
// limit or a wiped squad (PAD playtest 2.7).
function gameUnderway(): boolean {
  // A table waiting to start its Guided game has not begun.
  if (wantsGuided() && !guidedOn(table)) return false;
  return gameRunning(table);
}

// What will happen to this game's log, said BEFORE it ends (playtest 2.7).
function logPlanNote(): string {
  if (!account) return 'Not signed in, so this game will not be logged.';
  if (!api.logs('games')) return 'Game logging is off, so this game will not be logged. It can be switched on from your account.';
  return 'Logged to your account when the game ends: after the last round, when a squad is wiped, on a concession, or when Game over is pressed.';
}

// Leaving a game that has started but not ended: it is never logged, so the
// player is told and offered Game over first (playtest 2.7). True to go on.
async function leaveOk(): Promise<boolean> {
  if (!data || !gameUnderway() || complete()) return true;
  if (!account || !api.logs('games')) return true;
  const tasks = normaliseTasks(table.tasks);
  const started = table.round.n > 1 || table.round.phase > 0 || tasks.vp.s1 > 0 || tasks.vp.s2 > 0;
  if (!started) return true;
  const pick = await choiceDialog({
    title: 'This game has not ended',
    body: 'A game is only logged to your account once it ends. If it is over, press Game over first to log it.',
    choices: [
      { id: 'over', label: 'Game over, log it', primary: true },
      { id: 'leave', label: 'Leave without logging' },
      { id: 'stay', label: 'Stay', cancel: true },
    ],
    stacked: true,
  });
  if (pick === 'over') { await callGameOver(); return false; }
  return pick === 'leave';
}

// GAME OVER (OTTO, 2026-10-10: "probably at the top of the group of buttons it
// will sit near"): a table that stops before the rules' end says the game is
// over, on the score the Pad has.
async function callGameOver(): Promise<void> {
  if (!data) return;
  const tasks = normaliseTasks(table.tasks);
  const res = gameResult(tasks, table.tokens, lowValueOf(data));
  const sure = await confirmDialog({
    title: 'Game over?',
    body: `${sideName('s1')} ${tasks.vp.s1} VP, ${sideName('s2')} ${tasks.vp.s2} VP: ${res.winner ? `${sideName(res.winner)} wins` : 'a draw'}. Correct the score on the Tasks sheet first if it is not right.`,
    confirmLabel: 'Game over',
  });
  if (!sure) return;
  trackAfter();
  calledFor = gameId();
  logIfComplete();
  render();
}

// A game is finished when the rounds have run out (Freeform turns the round
// past the limit) or, in a Guided game, when the last round's End steps are
// all done - endMatch then wipes the tasks and the score, so the record is
// offered before it.
function finished(): boolean {
  if (gameOver()) return true;
  // The last round, or VIP's fallen Commander (ruling I2).
  if (!guidedOn(table) || !data || !gameEndsThisRound(data, table)) return false;
  const done = table.script?.endDone ?? [];
  return ['remove', 'tokens', 'tasks'].every((id) => done.includes(`${table.round.n}:end:${id}`));
}

// Guided's "End the game": the record first, when there is an account and
// it has not been kept yet, then the engine's endMatch.
async function endGame(): Promise<void> {
  const me = mySeat();
  // Ending clears the score, so a finished game's log goes first (it went by
  // itself as the game finished, unless it is still on its way).
  logIfComplete();
  if (logging) await logging;
  calledFor = null;
  send({ kind: 'endMatch', seat: me });
}

async function recordMatch(ended: 'rounds' | 'wiped' | 'conceded' | 'called'): Promise<string | null> {
  if (!data) return 'Still loading.';
  if (!account) return 'Sign in to log your games.';
  const room = view.room?.id ?? null;
  try {
    await api.recordGame(gameReport(data, table, track, {
      source: 'pad',
      mode: room ? 'online' : 'hotseat',
      mySeat: room ? mySeat() : null,
      gameKey: room && track ? await matchKey(room, track, table) : null,
      ended,
      hands: { s1: handOf('s1'), s2: handOf('s2') },
      rounds: Math.min(table.round.n, roundLimit()),
    }));
    return null;
  } catch (err) {
    return `${(err as ApiError).message} The game itself is unaffected.`;
  }
}

// ---------- Tactics Cards (5.4) ----------
//
// The hand is table state (`tactics` per side), set at any time from More; a
// card is played from More or, in a Guided game, from the turn strip when its
// phase is on. One per squad per round; the engine holds the rule.

function tacticCtx(): TacticCtx {
  return { maxLink: (t) => (data ? pilotCard(data, t)?.LV ?? 0 : 0), cruising: (t) => (data ? cruising(data, t) : false) };
}

// The hand this phone can see (src/tactichand.ts): the whole of a plain one; of
// a sealed one across a room, only this phone's own cards (1.11).
function handOf(side: Side): string[] {
  return handIds(table, side, roomKey());
}

// The room a sealed hand is kept for; none at an Offline Game, where the
// screen is the secrecy and the hand stays plain.
function roomKey(): string | null {
  return solo ? null : view.room?.id ?? null;
}

// Sets a seat's hand: sealed in a room, plain offline.
function sendHand(seat: Side, ids: string[]): boolean {
  return send(handCommand(seat, ids, roomKey()));
}

function playedThisRound(side: Side): boolean {
  return (table.tacticsPlayed?.[side] ?? []).some((e) => e.startsWith(`${table.round.n}:`));
}

// Why a card the hand holds cannot be played now, in the words the engine
// would refuse it with; null when it can (audit Phase 6, H1).
function tacticWhy(side: Side, id: string): string | null {
  const usedIn = tacticUsedRound(table, side, id);
  if (usedIn !== null) return `Used in round ${usedIn}, and discarded for the game (FAQ P2)`;
  if (playedThisRound(side)) return 'Only 1 Tactics Card per round (5.4.2)';
  // A Guided game knows its Opportunities, so the moment the card's text names
  // is judged too (5.4.2; audit Phase 6, H2).
  const spec = tacticSpec(id);
  if (guidedOn(table) && spec) {
    const moment = tacticWindowWhy(spec, table, side);
    if (moment) return moment;
  }
  // Nobody it could be played on: greyed with the words the tap used to be
  // refused with (notices, 2026-09-29). Both the sheet's Play and the Guided
  // strip read this.
  if (spec && !tacticTargets(spec, table, side, tacticCtx()).length) return `${spec.name}: ${spec.none}`;
  return null;
}

function openTacticPicker(side: Side): void {
  const d = data;
  if (!d) return;
  const held = new Set(handOf(side));
  const pool = d.cards
    .filter((c) => c.category === 'tactics_or_upgrade' && !isDiscardCard(c) && !held.has(c.id))
    .sort((a, b) => cardName(a).localeCompare(cardName(b)));
  openPartPicker({
    data: d,
    slotLabel: 'Tactics Card',
    groups: groupByFaction(d, pool),
    lockedFaction: null,
    badge: (c) => tacticSpec(c.id)?.timing ?? '',
    // A hand is not on the table, so the copies both hands hold come off by hand.
    remaining: (c) => {
      const shelf = shelfFor();
      if (!shelf || !hasShelfData(c)) return null;
      const held = (['s1', 's2'] as const).reduce((n, s) => n + handOf(s).filter((id) => id === c.id).length, 0);
      return Math.max(0, copiesOf(d, shelf, c) - held);
    },
    actions: [{ label: 'Add to hand', run: (card) => { sendHand(side, [...handOf(side), card.id]); render(); } }],
  });
}

function tacticsHtml(side: Side): string {
  const d = data;
  if (!d) return '';
  const held = handOf(side);
  const phase = PHASES[table.round.phase] ?? '';
  const rows = held.map((id) => {
    const card = d.byId.get(id);
    const spec = tacticSpec(id);
    if (!card) return '';
    const fits = !guidedOn(table) || tacticFitsPhase(id, phase);
    const thisOne = (table.tacticsPlayed?.[side] ?? []).includes(`${table.round.n}:${id}`);
    const usedIn = tacticUsedRound(table, side, id);
    const why = tacticWhy(side, id);
    const off = !!why || !fits;
    return `<div class="pad-row">
      <span class="pad-part-name">${esc(cardName(card))}<small class="pad-of"> · ${esc(spec?.timing ?? '')}</small></span>
      <div class="pad-chips">
        ${spec ? `<button class="pad-chip${off ? '' : ' on'}" data-act="tactic-play" data-side="${side}" data-id="${esc(id)}"${greyWhy(off, why ?? 'Not now.')}>${thisOne ? 'Played' : usedIn !== null ? `Used, round ${usedIn}` : 'Play'}</button>` : ''}
        <button class="pad-chip" data-act="tactic-drop" data-side="${side}" data-id="${esc(id)}">✕</button>
      </div>
    </div>`;
  }).join('');
  return `${rows}<button class="pad-btn" data-act="tactic-add" data-side="${side}">Add a Tactics Card</button>`;
}

// The card's questions, as dialogs: which unit when several qualify, which
// option when the card offers a choice. The free Maneuver a card grants is
// made on the table.
async function playTactic(side: Side, cardId: string): Promise<void> {
  const spec = tacticSpec(cardId);
  if (!data || !spec) return;
  const ctx = tacticCtx();
  const targets = tacticTargets(spec, table, side, ctx);
  if (!targets.length) { toast(`${spec.name}: ${spec.none}`, 'refused'); return; }
  let t = targets[0];
  if (targets.length > 1) {
    const pick = await choiceDialog({ title: spec.name, body: spec.prompt, choices: targets.map((x) => ({ id: String(x.uid), label: x.label })), stacked: true });
    if (pick === null) return;
    t = targets.find((x) => String(x.uid) === pick) ?? t;
  }
  let choice: string | undefined;
  if (spec.choices) {
    const opts = spec.choices(t, table, ctx);
    if (!opts.length) { toast(`${spec.name}: ${spec.none}`, 'refused'); return; }
    if (opts.length === 1) choice = opts[0].id;
    else {
      const pick = await choiceDialog({ title: spec.choiceTitle ?? spec.name, body: t.label, choices: opts.map((o) => ({ id: o.id, label: o.note ? `${o.label} · ${o.note}` : o.label })), stacked: true });
      if (pick === null) return;
      choice = pick;
    }
  }
  // A sealed card is shown with the salt that proves it (1.11).
  const salt = saltFor(table, side, cardId, roomKey());
  if (!send({ kind: 'playTactic', seat: side, uid: t.uid, cardId, pick: choice, ...(salt ? { salt } : {}) })) return;
  toast(t.log?.at(-1)?.text ?? `${sideName(side)} plays ${spec.name}.`);
  if (spec.maneuver) {
    // The granted Maneuver is recorded (facing and the Opportunity's books)
    // and made on the table.
    if (guidedOn(table)) send({ kind: 'maneuver', seat: side, uid: t.uid, to: { col: 0, row: 0 }, facing: t.facing, granted: true, chain: 'join' });
    toast(`${t.label}: Maneuver on the table.`);
  }
}

// The Parts a carrier may carry, as a picker; `run` gets the chosen one.
function openLoadPicker(carrier: Card, seat: Side, run: (load: Card) => void): void {
  const d = data;
  if (!d) return;
  const parts = legalLoadCards(d, seatUnits(seat))
    .sort((a, b) => cardName(a).localeCompare(cardName(b)));
  openPartPicker({
    data: d,
    slotLabel: `Load for ${cardName(carrier)}`,
    groups: groupByFaction(d, parts),
    lockedFaction: d.factionOf(carrier) ?? sideFaction(seat),
    remaining: leftOf,
    actions: [{ label: 'Carry this', run }],
  });
}

// A carrier's Load on the sheet: on a free table it comes and goes at will;
// a scripted game fixes it at setup, so the row is not drawn there (setLoad
// refuses it too).
function loadRow(t: Token): string {
  const d = data;
  if (!d || t.kind !== 'drone') return '';
  const own = d.byId.get(t.cardId);
  if (!own || !isCarrier(own)) return '';
  const held = t.droneBackpack ? d.byId.get(t.droneBackpack) : undefined;
  return `<div class="pad-row">
    <span class="pad-part-name">${held ? esc(cardName(held)) : 'No Load'}</span>
    <div class="pad-chips">
      ${held ? '<button class="pad-chip" data-act="load-off">Take off</button>' : ''}
      <button class="pad-chip" data-act="load-pick">${held ? 'Change' : 'Add a Load'}</button>
    </div>
  </div>`;
}

// ---------- saved units and squads ----------
//
// The same two libraries the board keeps (presets.ts, squadstore.ts): the
// shipped starters and what the player saved, on this device and on the
// account. A saved entry can be removed here; the shipped ones cannot.

// A saved build's points and faction, and a saved squad's points: the shared
// readers (squadstore.ts), which the board's roster lists them by too.
function loadoutPoints(m: MechLoadout): number {
  return data ? loadoutPointsOf(data, m) : 0;
}
function loadoutFaction(m: MechLoadout): string | null {
  return data ? loadoutFactionOf(data, m) : null;
}
function savedSquadPoints(sq: SavedSquad): number {
  return data ? savedSquadPointsOf(data, sq) : 0;
}

// What a side has brought: every unit's Parts and pilot, plus its hand.
// The shared reader: this copy used to add the Pilot a second time, since
// tokenCards already lists it (audit Phase 6, G1).
function sidePoints(s: Side): number {
  // A sealed hand this phone cannot see still counts, at 30 a card (1.11).
  const seen = handOf(s);
  return data ? squadPoints(data, table.tokens, s, seen, handCount(table, s) - seen.length) : 0;
}

// What is wrong with a squad, in the squad panel's words: a mixed squad or
// Mech, one Pilot twice, a Mech that could not be deployed, a Low Value Unit
// in the list, and a total over the limit. The pad checked none of it, so a
// file or a saved squad arrived unchecked (audit Phase 6, G5).
function squadProblemsHtml(side: Side): string {
  if (!data) return '';
  const lines = factionProblems(data, table.tokens.filter((t) => t.side === side)).map((p) => p.detail);
  const pts = sidePoints(side);
  const cap = scaleOf().points;
  if (pts > cap) lines.push(`${pts} points is over the ${cap} a ${scaleOf().name} game allows (5.1).`);
  return lines.map((l) => `<p class="pad-note">${esc(l)}</p>`).join('');
}

function savedHtml(): string {
  const units = loadMechPresets();
  const squads = loadSquads();
  // Tinted with the faction, the way the strip tints a squad; points on the
  // right, so a build can be weighed before it is added.
  const row = (act: string, del: string, id: string, name: string, tag: string, points: number, faction: string | null) => `<div class="pad-saved">
      <button class="pad-seat pad-saved-row" data-act="${act}" data-id="${esc(id)}" style="--fac:${squadColour(faction)}">
        <span class="pad-seat-name">${esc(name)}</span>
        <span class="pad-seat-tag">${tag}</span>
        <span class="pad-saved-pts">${points}</span>
        <span class="ui-go" aria-hidden="true">›</span>
      </button>
      <button class="pad-chip pad-saved-x" data-act="${del}" data-id="${esc(id)}" aria-label="Remove ${esc(name)}">✕</button>
    </div>`;
  // Two folds, closed until opened and remembered: a long library must not
  // stretch the panel, and a nested scroll on a phone is worse than a fold.
  const fold = (key: string, title: string, n: number, body: string) => `<details class="pad-fold pad-lib-fold" data-fold="${key}"${foldOpen(key) ? ' open' : ''}>
      <summary><span class="pad-label pad-sec">${title}</span><b>${n}</b></summary>
      ${body}
    </details>`;
  const seat = solo ? squadSide : mySeat();
  const anyUnits = table.tokens.some((x) => x.side === seat && x.kind !== 'projectile' && x.parentUid === undefined);
  const hidden = hiddenBuiltIns().length;
  // Once the game is under way the lists are hidden: a squad picked there
  // joined mid-game on a Freeform table (player feedback, 2026-11-25). Saving
  // the squad on the table stays.
  if (squadsLocked()) {
    return anyUnits ? '<p class="pad-label pad-sec">Saved squads</p><button class="pad-btn" data-act="save-squad">Save this squad</button>' : '';
  }
  return `${fold('units', 'Saved units', units.length,
      units.length ? units.map((m) => row('preset', 'preset-del', m.id, m.name, m.saved ? 'saved' : 'default', loadoutPoints(m.mech), loadoutFaction(m.mech))).join('') : '<p class="pad-label">None yet. Save a Mech from its sheet.</p>')}
    ${fold('squads', 'Saved squads', squads.length,
      (squads.length ? squads.map((s) => row('squad', 'squad-del', s.id, s.name, `${s.mechs.length}M ${s.drones.length}D${s.tactics?.length ? ` ${s.tactics.length}T` : ''}${s.saved ? '' : ' · default'}`, savedSquadPoints(s), s.mechs[0] ? loadoutFaction(s.mechs[0].loadout) : null)).join('') : '<p class="pad-label">None yet.</p>')
      + (anyUnits ? '<button class="pad-btn" data-act="save-squad" style="margin-top:8px">Save this squad</button>' : ''))}
    ${hidden ? `<button class="pad-link" data-act="restore-builtins">Show the built-in starters again (${hidden})</button>` : ''}`;
}

// ---------- the collection ----------
//
// Off by default: every picker lists every card, as it always has. Switched
// on, the pickers hide what this phone's collection has none of. In a room a
// seat may open its shelf to the table; the other player then builds from it
// when they have not switched on a collection of their own.

// The shelf a picker on this phone draws from, or null for no limit.
function shelfFor(): Collection | null {
  const mine = loadCollection();
  if (collectionOn() && hasAny(mine)) return mine;
  const theirs = view.room ? table.inventory?.[otherSeat()] : undefined;
  if (theirs) return { boxes: theirs.boxes, cards: theirs.cards, updatedAt: 0, builtOnly: !!theirs.builtOnly };
  return null;
}

// Whether the shelf in use is this phone's own, unshared, in a room: then only
// this seat's units come off it, since the other squad was built elsewhere.
// A shared shelf, or solo tracking, feeds both squads and counts both.
function shelfTokens(): Token[] {
  const mine = loadCollection();
  const own = collectionOn() && hasAny(mine);
  if (view.room && own && !table.inventory?.[mySeat()]) return table.tokens.filter((t) => t.side === mySeat());
  return table.tokens;
}

function hasShelfData(c: Card): boolean {
  const shelf = shelfFor();
  return !!shelf && ((c.containedIn ?? []).length > 0 || (shelf.cards[c.id] ?? 0) > 0);
}

function leftOf(c: Card): number | null {
  const shelf = shelfFor();
  if (!shelf || !data) return null;
  return remaining(data, shelf, shelfTokens(), c);
}

// A shelf already open to the table follows its edits.
function reshare(col: Collection): void {
  if (!view.room || !table.inventory?.[mySeat()]) return;
  send({ kind: 'setInventory', seat: mySeat(), shared: true, boxes: col.boxes, cards: col.cards, builtOnly: !!col.builtOnly });
}

// The two switches, side by side wherever the collection is offered.
// "Only built pieces" implies building from the collection, so turning it on
// turns that on too.
function collectionChips(on: boolean): string {
  const built = builtOnlyOn();
  return `<button class="pad-chip${on ? ' on' : ''}" data-act="inv-toggle" aria-pressed="${on}">Build from collection</button>
      <button class="pad-chip${on && built ? ' on' : ''}" data-act="inv-built-only" aria-pressed="${on && built}">Only built pieces</button>`;
}

function collectionSummary(col: Collection): string {
  const boxes = Object.values(col.boxes).reduce((a, b) => a + b, 0);
  const singles = Object.values(col.cards).reduce((a, b) => a + b, 0);
  if (!boxes && !singles) return 'Nothing recorded yet';
  const parts = [];
  if (boxes) parts.push(`${boxes} box${boxes === 1 ? '' : 'es'}`);
  if (singles) parts.push(`${singles} built piece${singles === 1 ? '' : 's'}`);
  return parts.join(' · ');
}

// The More panel's Collection rows.
function collectionRows(): string {
  const col = loadCollection();
  const on = collectionOn();
  const room = view.room;
  const shared = !!table.inventory?.[mySeat()];
  const theirs = room ? table.inventory?.[otherSeat()] : undefined;
  return `<p class="pad-label pad-sec">Collection</p>
    <div class="pad-row">
      <span class="pad-label">${esc(collectionSummary(col))}</span>
      <button class="pad-chip" data-act="inventory">Edit</button>
    </div>
    <div class="pad-chips">
      ${collectionChips(on)}
      ${room ? `<button class="pad-chip${shared ? ' on' : ''}" data-act="inv-share" aria-pressed="${shared}"${hasAny(col) || shared ? '' : ' disabled'}>Open it to the table</button>` : ''}
    </div>
    ${on && !hasAny(col) ? '<p class="pad-label">Nothing is recorded, so every card still shows.</p>' : ''}
    ${theirs && !(on && hasAny(col)) ? `<p class="pad-label">${esc(sideName(otherSeat()))} has opened their collection to you; the pickers draw from it.</p>` : ''}`;
}

function invFoundHtml(): string {
  const d = data;
  if (!d) return '';
  const q = invSearch.trim().toLowerCase();
  if (!q) return '';
  const order = [...BASE_FACTIONS, 'PD', 'COLLABORATION'];
  const rank = (c: Card) => { const i = order.indexOf(d.factionOf(c) ?? ''); return i < 0 ? order.length : i; };
  // A card already recorded has its own row with steppers just below, so the
  // search offers only what is not in the list yet.
  const have = loadCollection().cards;
  const found = d.cards
    .filter((c) => !isDiscardCard(c) && !(have[c.id] > 0) && (cardName(c).toLowerCase().includes(q) || c.id.includes(q)))
    .sort((a, b) => rank(a) - rank(b) || cardName(a).localeCompare(cardName(b)))
    .slice(0, 8);
  if (!found.length) return '<p class="pad-label">No card by that name.</p>';
  return found.map((c) => `<div class="pad-row">
      <span class="pad-part-name" data-card="${esc(c.id)}">${esc(cardName(c))}<span class="pad-inv-tag">${esc(FACTION_LABEL[d.factionOf(c) ?? ''] ?? '')}</span></span>
      <div class="pad-chips"><button class="pad-chip" data-act="inv-card" data-id="${esc(c.id)}" data-d="1">Add one</button></div>
    </div>`).join('');
}

function inventoryPanel(): string {
  const d = data!;
  const col = loadCollection();
  const on = collectionOn();
  const boxes = d.boxes.filter(isListedBox).sort((a, b) => (a.name.en || a.key).localeCompare(b.name.en || b.key));
  // By faction, the mercenaries after the three armies, then anything the data
  // has not placed; within a faction what is owned comes first.
  const order = [...BASE_FACTIONS, 'PD', 'COLLABORATION'];
  const rank = (f: string) => { const i = order.indexOf(f); return i < 0 ? (f ? order.length : order.length + 1) : i; };
  const facOf = (b: typeof boxes[number]) => (b.faction ?? [])[0] ?? '';
  const facLabel = (f: string) => (f ? (FACTION_LABEL[f] ?? f) : 'Faction not recorded');
  const grouped = <T,>(items: T[], fac: (x: T) => string, first: (x: T) => boolean, draw: (x: T) => string): string => {
    const facs = [...new Set(items.map(fac))].sort((a, b) => rank(a) - rank(b));
    return facs.map((f) => {
      const members = items.filter((x) => fac(x) === f).sort((a, b) => Number(first(b)) - Number(first(a)));
      return `<p class="pad-label pad-inv-fac">${esc(facLabel(f))}</p><div class="pad-inv-group">${members.map(draw).join('')}</div>`;
    }).join('');
  };
  const boxRow = (b: typeof boxes[number]) => {
    const n = col.boxes[b.key] ?? 0;
    return `<div class="pad-row pad-inv-row${n ? ' owned' : ''}">
      <span class="pad-part-name">${esc(b.name.en || b.name.zh || b.key)}</span>
      <div class="pad-chips pad-inv-count">
        ${n ? `<button class="pad-chip pad-inv-all" data-act="inv-box-all" data-key="${esc(b.key)}" title="Add everything in this box as built pieces">Build all</button>` : ''}
        <button class="pad-chip" data-act="inv-box" data-key="${esc(b.key)}" data-d="-1" aria-label="One fewer"${n ? '' : ' disabled'}>−</button>
        <span class="pad-inv-n">${n}</span>
        <button class="pad-chip" data-act="inv-box" data-key="${esc(b.key)}" data-d="1" aria-label="One more">+</button>
      </div>
    </div>`;
  };
  const singles = Object.entries(col.cards)
    .map(([id, n]) => ({ card: d.byId.get(id), id, n }))
    .filter((e) => e.card)
    .sort((a, b) => cardName(a.card).localeCompare(cardName(b.card)));
  return `<div class="pad-panel-in">${panelHead('Collection')}
    ${errHtml()}
    <p class="pad-label" style="margin-top:0">${esc(collectionSummary(col))}${account ? ' · saved to your account' : ''}</p>
    <div class="pad-chips" style="margin-bottom:8px">
      ${collectionChips(on)}
    </div>

    <p class="pad-label pad-sec">Built pieces</p>
    <input class="pad-input" id="pad-inv-q" type="search" placeholder="Find a card to record…" value="${esc(invSearch)}" autocomplete="off">
    <div id="pad-inv-found">${invFoundHtml()}</div>
    ${singles.length ? grouped(singles, (e) => d.factionOf(e.card!) ?? '', () => true, (e) => `<div class="pad-row pad-inv-row owned">
      <span class="pad-part-name" data-card="${esc(e.id)}">${esc(cardName(e.card))}</span>
      <div class="pad-chips pad-inv-count">
        <button class="pad-chip" data-act="inv-card" data-id="${esc(e.id)}" data-d="-1" aria-label="One fewer">−</button>
        <span class="pad-inv-n">${e.n}</span>
        <button class="pad-chip" data-act="inv-card" data-id="${esc(e.id)}" data-d="1" aria-label="One more">+</button>
      </div>
    </div>`) : '<p class="pad-label">None recorded. Boxes count in full until a card gets a built count.</p>'}

    <p class="pad-label pad-sec">Boxes</p>
    ${grouped(boxes, facOf, (b) => (col.boxes[b.key] ?? 0) > 0, boxRow)}
    ${hasAny(col) ? '<button class="pad-btn danger" data-act="inv-clear" style="margin-top:12px">Clear the collection</button>' : ''}
    <button class="pad-btn" data-act="inv-back" style="margin-top:8px">Back</button>
  </div>`;
}

// A Drone, or a Projectile (missiles, mines, beacons, walls - everything a
// unit deploys or fires), joins on its own: one card, the same importSquad the
// Mech builder sends. A carrier may take its Load on the way in, through a
// second picker over the Parts that can be one (the board's Load door).
function openDronePicker(kind: 'drone' | 'projectile'): void {
  const d = data;
  if (!d) return;
  const seat = solo ? squadSide : mySeat();
  // Only what the squad may take (buildrules.ts, OTTO 2026-11-16: "Block
  // everywhere"): its own faction and the mercenaries.
  const sf = squadFactionOf(d, seatUnits(seat));
  const pool = d.cards
    .filter((c) => c.category === kind && !isDiscardCard(c))
    .filter((c) => cardFitsSquadFaction(d, sf, c))
    .sort((a, b) => cardName(a).localeCompare(cardName(b)));
  const add = (card: Card, load?: string): void => {
    if (sendSquad(cardName(card), [], [{ cardId: card.id, backpack: load }])) {
      error = null;
      panel = null;
      toast(`${cardName(card)} added.`);
    }
    render();
  };
  openPartPicker({
    data: d,
    slotLabel: kind === 'drone' ? 'Drone' : 'Projectile',
    groups: groupByFaction(d, pool),
    // Each card judged against the squad, the tabletop's own check: locking the
    // list to the first unit's faction dimmed every mercenary (audit Phase 6,
    // G5).
    lockedFaction: null,
    // A launched Drone stays on offer here, marked, so a player can track one
    // on the table (OTTO, 2026-11-17); the squad builders leave it out.
    badge: (c) => (kind === 'projectile' ? (isMine(c) ? 'Mine' : isDeployable(c) ? 'Deployable' : '') : isCarrier(c) ? 'Carrier' : isLaunchedUnit(d, c) ? 'Launched' : ''),
    remaining: leftOf,
    actions: [{
      label: 'Add to squad',
      run: (card) => {
        if (!isCarrier(card)) { add(card); return; }
        // A carrier may take its Load on the way in.
        void choiceDialog({
          title: cardName(card),
          choices: [{ id: 'load', label: 'Add with a Load', primary: true }, { id: 'bare', label: 'Add without a Load' }, { id: 'no', label: 'Cancel', cancel: true }],
          stacked: true,
        }).then((pick) => {
          if (pick === 'bare') add(card);
          else if (pick === 'load') openLoadPicker(card, seat, (load) => add(card, load.id));
        });
      },
    }],
  });
}

function buildPanel(): string {
  const d = data!;
  return `<div class="pad-panel-in">${panelHead(editing ? 'Edit a saved unit' : 'Build a Mech')}
    ${errHtml()}
    ${mechBuilderHtml(d, build, {
      name: buildName.trim() || buildDefaultName(d, build) || 'Unnamed',
      ...(solo ? { note: `for ${squadSide === 's1' ? 'P1' : 'P2'}` } : {}),
    })}
    <div class="pad-melon">
      <a class="pad-btn pad-melon-link" href="https://watermelon02.github.io/builder-web/" target="_blank" rel="noopener">${MELON_ICON}Squad Builder</a>
      <button class="pad-btn" data-act="build-import">Import a build</button>
    </div>
    <div class="pad-foot">
      <button class="pad-btn primary" data-act="build-add"${build.torso ? '' : ' disabled'}>Add to squad</button>
      ${editing ? `<button class="pad-btn" data-act="build-overwrite"${buildChanged() && build.torso ? '' : ' disabled'}>Overwrite</button>` : ''}
      <button class="pad-btn" data-act="build-back">Back</button>
    </div>
  </div>`;
}

// The builder site's mark, the same one the board's Squad Builder link wears.
const MELON_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="M2,6A10,10 0 0,0 22,6Z M3.5,6A8.5,8.5 0 0,0 20.5,6Z"/><path fill-rule="evenodd" d="M4.4,6A7.6,7.6 0 0,0 19.6,6Z"/></svg>';

// One Mech out of a builder export (.json or the squad .png) into the six
// slots, to edit, save or add. A file holding several asks which.
async function importBuild(file: File): Promise<void> {
  if (!data) return;
  let squad: ImportedSquad;
  try {
    squad = await importSquadFile(file, data.byId);
  } catch (err) {
    refuse((err as Error).message || 'That file could not be read.');
    return;
  }
  if (!squad.mechs.length) { refuse('That file holds no Mech.'); return; }
  let at = 0;
  if (squad.mechs.length > 1) {
    const pick = await choiceDialog({
      title: squad.name,
      choices: squad.mechs.map((m, i) => {
        const torso = m.loadout.torso ? data!.byId.get(m.loadout.torso) : undefined;
        return { id: String(i), label: m.name || (torso ? cardName(torso) : `Mech ${i + 1}`) };
      }),
      stacked: true,
    });
    if (pick === null) return;
    at = Number(pick);
  }
  build = { ...squad.mechs[at].loadout };
  if (squad.unknownIds.length) notify({ kind: 'warn', text: `Left out, not in the card data: ${squad.unknownIds.join(', ')}.` });
  render();
}

// ---------- find ----------
//
// One search over everything a player at the table asks for: the Parts on the
// table, the glossary, the card database, the Task cards and the rules. The
// results are the reference's own tiles, drawn by the reference's renderers,
// so a card looks the same here as it does there, and every tile opens the
// same detail sheet.

const SCOPES: { id: FindScope; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'table', label: 'On the table' },
  { id: 'parts', label: 'Parts' },
  { id: 'units', label: 'Units' },
  { id: 'pilots', label: 'Pilots' },
  { id: 'tactics', label: 'Tactics' },
  { id: 'keywords', label: 'Keywords' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'rules', label: 'Rules' },
];

// The input is written WITHOUT its value: the query lives in `find.q`, and the
// field is set from it after the paint. A value attribute here would change
// the panel's markup on every keystroke, and a redraw would replace the field
// under the thumb typing into it.
function findPanel(): string {
  return `<div class="pad-panel-in pad-find">
    <div class="pad-find-head">
      <input class="pad-input" id="pad-find-q" type="search" placeholder="Parts, keywords, tasks, rules…" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" />
      <button class="dlg-close pad-panel-x" data-act="close-panel" aria-label="Close">✕</button>
    </div>
    <div class="ref-tabs pad-find-scopes" id="pad-find-scopes"></div>
    <div class="pad-find-body" id="pad-find-body"></div>
  </div>`;
}

type FindGroup = { id: FindScope; label: string; total: number; tiles: string[] };

function findGroups(q: string, scope: FindScope): FindGroup[] {
  const d = data!;
  const groups: FindGroup[] = [];
  const cap = scope === 'all' ? 6 : 400;
  const want = (id: FindScope) => scope === 'all' || scope === id;
  const alpha = (a: Card, b: Card) => cardName(a).localeCompare(cardName(b));

  // Recents lead an empty search: what was just read is what is wanted again.
  if (!q && scope === 'all' && recents.length) {
    const tiles = recents.map((r) => {
      if (r.kind === 'card') {
        const c = d.byId.get(r.key);
        return c ? cardRow(c) : '';
      }
      const k = d.keyword(r.key);
      return k ? keywordCard(k) : '';
    }).filter(Boolean);
    if (tiles.length) groups.push({ id: 'all', label: 'Recent', total: tiles.length, tiles });
  }

  if (want('table')) {
    const tiles: string[] = [];
    for (const t of table.tokens) {
      for (const { slot, card } of tokenCards(d, t)) {
        if (q && !matchCard(card, q) && !norm(t.label).includes(q)) continue;
        tiles.push(`<div class="pad-find-on"><span class="pad-find-cap"><b style="color:${sideColour(t.side)}">${esc(t.label)}</b> · ${SLOT_LABEL[slot] ?? slot}</span>${cardRow(card)}</div>`);
      }
    }
    if (tiles.length) groups.push({ id: 'table', label: 'On the table', total: tiles.length, tiles: tiles.slice(0, cap) });
  }

  if (want('keywords') && (q || scope === 'keywords')) {
    const kws = found(d.keywords, q, matchKeyword, nmKeyword);
    if (kws.length) groups.push({ id: 'keywords', label: 'Keywords', total: kws.length, tiles: kws.slice(0, cap).map((k) => keywordCard(k)) });
  }

  const pools: [FindScope, string, (c: Card) => boolean][] = [
    ['parts', 'Parts', (c) => c.category === 'mech_part'],
    ['units', 'Units', (c) => c.category === 'drone' || c.category === 'projectile'],
    ['pilots', 'Pilots', (c) => c.category === 'pilot'],
    ['tactics', 'Tactics', (c) => c.category === 'tactics_or_upgrade'],
  ];
  for (const [id, label, pick] of pools) {
    if (!want(id) || (!q && scope !== id)) continue;
    // Reference-only cards are for the Reference, not the table.
    const pool = found(d.cards.filter((c) => !c.referenceOnly && pick(c)), q, matchCard, nmCard, alpha);
    if (pool.length) groups.push({ id, label, total: pool.length, tiles: pool.slice(0, cap).map((c) => cardRow(c)) });
  }

  if (want('tasks') && (q || scope === 'tasks')) {
    const mains = found(d.missions.cards, q, matchMission, nmMission);
    const secs = found(d.secondary, q, matchSecondary, nmSecondary);
    const tiles = [
      ...mains.map((m) => taskCard(`data-mission="${esc(m.id)}"`, missionImageUrl(m.id), m.name, m.scoring, `Main · ${m.vp ?? 0} VP`)),
      ...secs.map((s) => taskCard(`data-secondary="${esc(s.id)}"`, secondaryImageUrl(s.id), s.name, s.scoring ?? '', `Secondary · ${s.vp ?? 0} VP`)),
    ];
    if (tiles.length) groups.push({ id: 'tasks', label: 'Tasks', total: tiles.length, tiles: tiles.slice(0, cap) });
  }

  // The Rules are the Reference's own (refcards.ts, OTTO 2026-09-30: "import the
  // look and style of the reference app into pad so future updates will
  // appear"). The pad drew its own tiles and fell behind every change since:
  // the two-layer Mechanics entries, the printed tokens, the Season Rules, the
  // dice. As its own scope the tab is drawn whole (findBodyHtml); searching
  // everything lists its tiles, Mechanics first.
  if (want('rules') && (q || scope === 'rules')) {
    const secs = rulesSections(q);
    const order = ['mechanics', 'season', 'phases', 'timings', 'stances', 'tokens', 'dice'];
    const tiles = order.flatMap((id) => secs.find((x) => x.id === id)?.tiles ?? []);
    const total = secs.reduce((n, x) => n + x.n, 0);
    if (total) groups.push({ id: 'rules', label: 'Rules', total, tiles: tiles.slice(0, cap) });
  }
  return groups;
}

// The Reference's own tab strip (reference.css .ref-tabs): equal buttons in
// rows, the open one filled, and while a search is live every scope wears its
// count and one with nothing dims (OTTO, 2026-09-30: the pad's chips scrolled
// sideways where the Reference's sit evenly in two rows).
function findScopesHtml(): string {
  const q = norm(find.q.trim());
  const counts = new Map<string, number>();
  if (q) for (const g of findGroups(q, 'all')) counts.set(g.id, (counts.get(g.id) ?? 0) + g.total);
  return SCOPES.map((s) => {
    const n = counts.get(s.id) ?? 0;
    const live = !!q && s.id !== 'all';
    return `<button class="${find.scope === s.id ? 'active' : ''}${live && !n ? ' no-match' : ''}" data-act="find-scope" data-scope="${s.id}">${esc(s.label)}${
      live ? `<span class="tab-n">${n}</span>` : ''}</button>`;
  }).join('');
}

function findBodyHtml(groups: FindGroup[]): string {
  const q = norm(find.q.trim());
  // The Rules scope IS the Reference's Rules tab: its filter row, its sections,
  // and its way into the master changelog and the Season Rules.
  if (find.scope === 'rules') return rulesTab(q, find.rules);
  if (!groups.length) {
    return `<p class="ref-count">${q ? 'No matches.' : find.scope === 'all' ? 'Type to search, or pick a scope.' : 'Nothing here.'}</p>`;
  }
  return groups.map((g) => `<div class="ref-group">
      <div class="ref-group-head">${esc(g.label)} <span class="fc-n">${g.total}</span></div>
      <div class="pad-find-tiles">${g.tiles.join('')}</div>
      ${g.total > g.tiles.length ? `<button class="pad-btn" data-act="find-scope" data-scope="${g.id}">All ${g.total} in ${esc(g.label)}</button>` : ''}
    </div>`).join('');
}

// Repaints the search's two live regions without touching the input.
function paintFind(): void {
  if (panel !== 'find' || !data) return;
  const groups = findGroups(norm(find.q.trim()), find.scope);
  paint('pad-find-scopes', findScopesHtml());
  if (paint('pad-find-body', findBodyHtml(groups))) {
    const body = document.getElementById('pad-find-body');
    if (body) fillPortraits(body, true);
  }
  const input = document.getElementById('pad-find-q') as HTMLInputElement | null;
  if (input && input.value !== find.q) input.value = find.q;
}

// ---------- the detail sheet: the reference's own ----------
//
// The markup is reference.html's #ref-detail, verbatim, and reference.css
// styles it by those ids, so a card here IS the card there. The navigation is
// the reference's too: a keyword opened from a card goes BACK to that card.

// `log`: opened from the master changelog, so its own Changelog shows open.
// `advanced`: how the reader left a Rules entry's Advanced, once the sheet has
// been covered (refsheet.ts), exactly as the Reference keeps it.
type Look = { kind: SheetKind; key: string; tab?: string; scroll?: number; log?: boolean; advanced?: boolean };
let looks: Look[] = [];

const detail = () => document.getElementById('ref-detail');
const detailScroller = () => detail()?.querySelector('.ref-detail-inner') as HTMLElement | null;

// The sheets the Reference opens, drawn by the same code (refcards.ts): a card,
// a keyword, the master changelog, a Rules entry, a Season Rule.
function lookHtml(v: Look): string | null {
  if (!data) return null;
  return refSheetHtml(v.kind, v.key, { advanced: drawsAdvanced(v) });
}

function lookLabel(v: Look): string {
  if (!data) return v.key;
  return refSheetLabel(v.kind, v.key);
}

// The pad's navigation, as the Reference's shared router drives it (refsheet.ts).
const padNav: SheetNav = {
  open: (kind, key, opts) => openLook(kind, key, opts),
  top: () => (detail()?.hidden === false ? looks[looks.length - 1] : undefined),
  retarget: (key) => {
    const top = looks[looks.length - 1];
    if (!top) return;
    top.key = key;
    const html = lookHtml(top);
    if (html !== null) paintDetail(html, 0);
  },
};

function openLook(kind: Look['kind'], rawKey: string, opts: { log?: boolean } = {}): void {
  if (!data) return;
  const key = kind === 'keyword' ? data.keyword(rawKey)?.key ?? rawKey : rawKey;
  const v: Look = { kind, key, ...(opts.log ? { log: true } : {}) };
  const html = lookHtml(v);
  if (html === null) return;
  const sheet = detail();
  if (!sheet) return;
  if (sheet.hidden) looks = [];
  else {
    const top = looks[looks.length - 1];
    if (top && top.kind === kind && top.key === key) return;
    const under = looks[looks.length - 2];
    if (under && under.kind === kind && under.key === key) return backLook();
    if (top) {
      top.scroll = detailScroller()?.scrollTop ?? 0;
      noteSheetLeft(top);
    }
  }
  looks.push(v);
  if (kind === 'card' || kind === 'keyword') remember({ kind, key });
  paintDetail(html, 0);
  if (v.log) revealLog();
}

function backLook(): void {
  if (looks.length < 2) return closeLook();
  looks.pop();
  const prev = looks[looks.length - 1];
  const html = lookHtml(prev);
  if (html === null) return closeLook();
  paintDetail(html, prev.scroll ?? 0);
  if (prev.tab) showTab(prev.tab);
}

function closeLook(): void {
  const sheet = detail();
  if (sheet) sheet.hidden = true;
  looks = [];
}

// Switching tabs is pure DOM and never a re-render: repainting would remount
// the card image and throw away the scroll position.
function showTab(which: string): void {
  const top = looks[looks.length - 1];
  if (top) top.tab = which;
  const content = document.getElementById('ref-detail-content');
  if (!content) return;
  // The Reference's switch, which also holds the sheet's size across tabs.
  showDetailTab(content, which);
}

function paintDetail(html: string, scrollTop: number): void {
  const sheet = detail();
  const content = document.getElementById('ref-detail-content');
  if (!sheet || !content) return;
  content.innerHTML = html;
  // The head as the Reference draws it: the kicker, the name, the barcode.
  decorateSheetHead(content);
  // The card image is MOUNTED rather than written as an <img>: images.ts holds
  // the retry and the cards that have no scan. The thumbnail on the Card tab
  // and the full one on the Photo tab hold the same scan and need DIFFERENT
  // mounts - the cache holds one element per id, so the thumb takes a copy.
  content.querySelectorAll<HTMLElement>('[data-img]').forEach((slot) => {
    const isThumb = !!slot.closest('.dthumb');
    // A card with no scan shows its placeholder, exactly as on the reference.
    (isThumb ? mountCardImageCopy : mountCardImage)(slot, slot.dataset.img!, isThumb ? 'dthumb-img' : 'ref-cardimg', {
      label: slot.dataset.imgLabel ?? '',
      wide: slot.dataset.imgWide === '1',
    });
  });
  fillPortraits(content, false);
  // The master changelog's filter goes on before the scroll comes back.
  if (content.querySelector('.cl-list')) applyChangelogFilter(content);
  sheet.hidden = false;
  const scroller = detailScroller();
  if (scroller) scroller.scrollTop = scrollTop;
  // A fresh sheet starts with no height floor, as on the Reference.
  content.style.removeProperty('--dpanel-h');
  delete content.dataset.panelMax;
  holdDetailHeight(content);
  const back = document.getElementById('ref-detail-back') as HTMLButtonElement | null;
  const prev = looks.length >= 2 ? looks[looks.length - 2] : null;
  if (back) {
    back.hidden = !prev;
    const label = prev ? `Back to ${lookLabel(prev)}` : 'Back';
    back.title = label;
    back.setAttribute('aria-label', label);
  }
}

// Any card worth reading at full size: a Task card's zones and scoring are too
// small in a row. The reference's own lightbox, markup and all.
function showImage(src: string, label: string): void {
  document.querySelector('.mis-lightbox')?.remove();
  const box = document.createElement('div');
  box.className = 'mis-lightbox';
  box.innerHTML = `<div class="mis-lightbox-inner">
      <button class="mis-close" title="Close">✕</button>
      <img src="${esc(src)}" alt="${esc(label)} card">
      <p>${esc(label)}</p>
    </div>`;
  box.addEventListener('click', (ev) => {
    if (ev.target === box || (ev.target as HTMLElement).closest('.mis-close')) box.remove();
  });
  document.body.appendChild(box);
}

// ---------- toasts ----------
//
// What the OTHER phone did, said in a line at the bottom of the screen: the
// player holding this one may be reading a different sheet. Each carries an
// Undo, because the table's undo is a checkpoint either phone may publish.

// Set by a long press on a worn Token, and consumed by the click the browser
// fires when the finger lifts, so the hold does not also age the Token.
let heldTok = false;
// A saved unit opened in the builder by a HOLD on its row: the preset, and its
// loadout as it was opened, so Overwrite lights only once something changed.
let editing: { id: string; name: string; was: MechLoadout } | null = null;
let heldSaved = false;
// The name the build carries: a saved unit's when editing, else what Rename
// set, else the Torso's card name when it is added.
let buildName = '';
function buildChanged(): boolean {
  if (!editing) return false;
  // Parts and pilot only: a rename saves itself the moment it is set.
  return BUILD_SLOTS.some((s) => (build[s.key] ?? '') !== (editing!.was[s.key] ?? ''));
}

// EVERY MESSAGE ON THE TABLE goes to the one notice line above the dock
// (src/notices.ts; OTTO's picks, 2026-09-28). What kind it is decides what the
// line does with it: a confirmation ('done') is not shown at all, since the
// History panel already lists the move; a step for the physical table stays
// until tapped away. The red banner is left to the sign-in screens' forms.
function toast(text: string, kind: NoticeKind = 'done', undoable = false): void {
  notify({ kind, text, ...(undoable ? { undo: undoWhileLast() } : {}) });
}

function refuse(why: string | undefined): void {
  notify({ kind: 'refused', text: why ?? 'That cannot be done.' });
}

// Undo on the line takes back ONLY the move it announced: it is offered while
// that move is still the newest in the history, and gone once anything else
// has happened (the old toast's Undo undid whatever came last).
function undoWhileLast(): () => boolean {
  const at = snapshotBack(0)?.seq;
  return () => at !== undefined && snapshotBack(0)?.seq === at;
}

// Which remote commands are worth announcing: anything done TO one of our
// units, and anything about the table as a whole. The other player's edits to
// their own units are theirs to make and show on their tab.
function toastRemote(cmd: Command): void {
  const c = cmd as Command & { uid?: number; targetUid?: number };
  const tableWide = new Set(['award', 'pickSecondary', 'configureTable', 'advancePhase', 'setPhase', 'resetRounds', 'importSquad']);
  if (cmd.kind === 'setReady') {
    const ready = (cmd as { ready?: boolean }).ready;
    toast(ready ? `${sideName(otherSeat())} is ready to move on.` : `${sideName(otherSeat())} is not ready yet.`, 'event');
    return;
  }
  const target = table.tokens.find((x) => x.uid === (c.targetUid ?? c.uid));
  if (!tableWide.has(cmd.kind) && !(target && target.side === mySeat())) return;
  // Suppression moves one of OUR Mechs to another Stance without a word from
  // us, so it is said plainly rather than as the ledger's "X: Suppression"
  // (playtest 2.3).
  if (cmd.kind === 'suppress' && target) {
    const by = table.tokens.find((x) => x.uid === c.uid);
    toast(`${target.label} was targeted by ${by ? `${by.label}'s ` : 'a '}Suppression attack and is now in Defensive Stance.`, 'event', true);
    return;
  }
  toast(labelFor(cmd, table, names()).label, 'event', true);
}

function undo(): void {
  // One tap, one Undo: steps sent as part of the one before (`chain: 'join'`,
  // stored as the ledger role 'join') come back together, as far as the
  // gesture's first command. A smoke launch used to undo only the grenade's
  // removal and keep its Ammo spent. Everything else is still one step.
  let undone: Snapshot | null = null;
  for (let snap = undoLast(table); snap; snap = snap.role === 'join' ? undoLast(table) : null) undone = snap;
  if (!undone) return;
  // THE UNDO HAS TO TRAVEL. The history stack is local, so stepping back here
  // would otherwise leave the other pad holding the version with the mistake
  // still in it. There is no "undo" command to publish - the pad states the
  // result instead: this IS the table now.
  relay.publishCheckpoint();
  saveSolo();
  error = null;
  toast(`Undid ${undone.human ?? undone.label}.`);
  render();
}

// ---------- render ----------
//
// REGIONS, NOT A SCREEN. The table screen is a fixed skeleton whose regions
// are each repainted only when their markup changes, so a relay ping does not
// rebuild the sheet under a thumb, a scroll position survives a token being
// placed, and the eye keeps its place. The screens before a table are small
// and are still drawn whole.

const painted = new Map<string, string>();

function paint(id: string, html: string): boolean {
  const el = document.getElementById(id);
  if (!el) return false;
  if (painted.get(id) === html) return false;
  el.innerHTML = html;
  painted.set(id, html);
  // Rewriting a container replaces every region inside it with a fresh,
  // empty element, so what the cache remembers for those ids is stale: the
  // Find panel's scope bar came back blank whenever it was reopened with the
  // same scope, because its html "had not changed".
  for (const k of [...painted.keys()]) {
    if (k !== id && el.querySelector(`#${k}`)) painted.delete(k);
  }
  return true;
}

// The strip, the sheet, the panel and the toasts share ONE box between the
// bar and the dock, so a panel covers exactly that box however tall the bar
// and dock come out - on a phone both grow with the notch and the home
// indicator, and a panel sized from fixed heights sat over the dock.
const SKELETON = `<header class="pad-bar" id="pad-bar"></header>
  <div class="pad-mid" id="pad-mid">
    <div class="pad-turn" id="pad-turn" hidden></div>
    <div class="pad-strip" id="pad-strip"></div>
    <main class="pad-sheet" id="pad-sheet"></main>
    <div class="pad-strip pad-strip-2" id="pad-strip2"></div>
    <main class="pad-sheet pad-sheet-2" id="pad-sheet2"></main>
    <div class="pad-panel" id="pad-panel" hidden></div>
    <div class="pad-notice" id="pad-notice" hidden></div>
  </div>
  <nav class="pad-dock" id="pad-dock"></nav>
  <div id="ref-detail" hidden>
    <div class="ref-detail-inner">
      <div class="ref-detail-tools">
        <button id="ref-detail-back" data-act="look-back" title="Back" hidden>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
               stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M19 12H5" /><path d="m12 19-7-7 7-7" />
          </svg>
        </button>
        <button id="ref-detail-close" data-act="look-close" title="Close">✕</button>
      </div>
      <div id="ref-detail-content"></div>
    </div>
  </div>`;

// A Detonation waiting on its Scan (A3), picked up again once the Counter-roll
// has closed, on this phone or at the table, and any Manifestation it won has
// been made.
function resumeBlastScan(): void {
  const d = detonating;
  if (!d?.scanning || ewActive() || (table.script ?? table.duel)?.counter) return;
  if ((table.script?.reactions ?? []).some((r) => r.kind === 'manifest' && r.fromUid === d.uid)) return;
  detonating = { ...d, scanning: false };
  void continueDetonation();
}

function render(): void {
  resumeBlastScan();
  // The update notice follows the screen: re-placed after a door screen is
  // redrawn, taken away when a table opens (src/updates.ts).
  queueMicrotask(syncUpdateNotice);
  // The table's Season Rules resize their Actions before anything is drawn
  // (src/season.ts): Stabilize System costs 2 Action Ticks in Season 1.04.
  if (data) syncSeason(data, table);
  if (data) noteDead();
  // The relay is the authority on where we are once signed in: a reconnect
  // that lands us back in a room must not leave the lobby showing.
  // Solo stands on its own: it never touches the server, so it needs no
  // account, and a signed-out phone lands back on the sign-in screen when
  // the game is left.
  const atTable = !!view.room || solo;
  if (atTable && (account || solo)) screen = 'table';
  else if (screen === 'table' || ((screen === 'lobby' || screen === 'collection') && !account)) screen = account ? 'lobby' : 'signin';
  if (screen === 'table' && data && handedSquad) queueMicrotask(applyHandedSquad);

  if (screen !== 'table') {
    // Back on the door screens, so a new build published mid-game is offered
    // now rather than mid-sheet; the watcher itself is gated the same way.
    if (root.className === 'table') void checkForUpdates();
    root.className = '';
    painted.clear();
    looks = [];
    root.innerHTML = screen === 'signin' ? signinHtml() : screen === 'register' ? registerHtml() : screen === 'collection' ? collectionHtml() : lobbyHtml();
    // A typed password goes back on as the field's VALUE, never as an
    // attribute in the markup above: written there it sat in the page's HTML
    // for anything that reads the DOM (security audit W7, 2026-10-01).
    for (const [id, typed] of [['pad-pass', form.pass], ['pad-rpass', form.rpass]] as const) {
      const box = document.getElementById(id) as HTMLInputElement | null;
      if (box) box.value = typed;
    }
    return;
  }

  if (root.className !== 'table' || !document.getElementById('pad-bar')) {
    root.className = 'table';
    root.innerHTML = SKELETON;
    painted.clear();
    looks = [];
  }
  // A guided Opportunity opening on one of our units brings that unit's
  // sheet up, once, so the action list is the one with the Perform buttons.
  const act = data ? activeOpp(guide) : null;
  if (act && act.mine && act.uid !== shownOpp) {
    shownOpp = act.uid;
    const u = unitOf(act.uid);
    if (u) { picks[u.side] = u.uid; side = u.side; sheetView[u.side].action = null; }
  } else if (!act) shownOpp = null;
  shareDials();
  queueMicrotask(dealCommands);
  queueMicrotask(settleCoordination);
  // The Game setup window is what shows while a Guided game is set up and
  // nothing else is open, unless it was put away for this game.
  if (setupRunning() && panel === null && setupClosedFor !== gameId()) panel = 'gsetup';
  if (panel === 'gsetup' && !setupRunning()) panel = null;
  paint('pad-bar', barHtml());
  const turn = document.getElementById('pad-turn');
  if (turn) {
    // Guided was chosen but not started: squads and cards are still being
    // added from More, and the Start button used to live only in the Setup
    // panel, two taps away each time. The strip keeps it in reach.
    const pending = !!data && wantsGuided() && !guidedOn(table);
    const on = (!!data && guidedOn(table)) || pending;
    turn.hidden = !on;
    if (on) {
      const reopen = setupRunning() && panel !== 'gsetup'
        ? '<div class="pad-chips pad-setup-reopen"><button class="pad-chip" data-act="setup-open">Setup steps</button></div>' : '';
      paint('pad-turn', foldableTurn(pending ? pendingGuidedHtml() : turnHtml(guide)) + reopen);
      turn.classList.toggle('folded', turnFold !== null);
    }
  }
  const two = !!data && wide();
  const left = two ? mySeat() : shownSide();
  const mountSheet = (id: string, s: Side | null) => {
    if (paint(id, s ? sheetHtml(s) : '')) {
      const sheet = document.getElementById(id);
      if (sheet) {
        fillPortraits(sheet, true);
        for (const img of sheet.querySelectorAll<HTMLImageElement>('.pad-mech-art img')) {
          img.addEventListener('error', () => img.remove(), { once: true });
        }
      }
    }
  };
  paint('pad-strip', stripHtml(left));
  mountSheet('pad-sheet', left);
  paint('pad-strip2', two ? stripHtml(otherSeat()) : '');
  mountSheet('pad-sheet2', two ? otherSeat() : null);
  paint('pad-dock', dockHtml());
  // The other phone's attack, mirrored here; a view this phone no longer
  // drives, taken back.
  if (data && panel !== 'combat' && !attackActive()) { syncMirror(); sweepView(); }
  if (data && panel !== 'combat' && !ewActive()) syncContest();
  const p = document.getElementById('pad-panel')!;
  p.hidden = !panel;
  if (panel === 'combat') {
    if (paint('pad-panel', combatPanel())) {
      const body = document.getElementById('combat-body');
      if (body) mountAttack(body);
      const ew = document.getElementById('ew-body');
      if (ew) mountEw(ew);
    }
    if (data) { syncMirror(); sweepView(); syncContest(); refreshSplit(); }
    guardEmptyCombat();
  } else if (panel) {
    if (paint('pad-panel', panelHtml())) {
      fillPortraits(p, true);
      if (panel === 'find') {
        paintFind();
        document.getElementById('pad-find-q')?.focus();
      }
    } else if (panel === 'find') paintFind();
    const ta = document.getElementById('pad-notes') as HTMLTextAreaElement | null;
    if (ta && ta.value !== notes) ta.value = notes;
  }
  redrawNotice();
}

// THE EMPTY COMBAT PANEL (OTTO's playtest, 2026-11-18: "One EC roll caused
// everything on the PAD screen to vanish, except the bottom tabs"). The attack
// and the Counter-roll windows share one panel, and some of their close paths
// put the window away without closing the panel, which then covers the sheet
// with nothing. Every caller opens the panel a moment BEFORE its window starts
// (panel = 'combat'; render(); begin...()), so an empty panel is only closed
// once it has stayed empty past that moment.
function combatIdle(): boolean {
  return !attackActive() && !attackWatching() && !attackFinished() && !ewActive() && !ewWatching();
}
let emptyCheck = 0;
function guardEmptyCombat(): void {
  if (emptyCheck || panel !== 'combat' || !data || !combatIdle()) return;
  emptyCheck = window.setTimeout(() => {
    emptyCheck = 0;
    if (panel === 'combat' && combatIdle()) { panel = null; render(); }
  }, 400);
}

// FREEFORM DIALS, SHOWN (OTTO's playtest, 2026-11-18: in Freeform "the order
// menu didn't show us the timings of the other player"). A Freeform dial is a
// secret note on its own phone; once the Planning Phase is over each phone in
// a room shows its own squad's, once a round, so both turn orders match.
let dialsShown = '';
// A Freeform table's Command Tokens, dealt by the pad as each Command Phase
// opens (OTTO, 2026-11-19), so HALO, Command Coordination and Target Tracing
// have something to pay with. One phone deals for the table: the host in a
// room, or the one phone of an Offline Game. A Mech that has commanded a Drone
// on the table has its token tapped off by its player.
function dealCommands(): void {
  if (!data || catchingUp || guidedOn(table) || wantsGuided() || table.round.phase !== 0) return;
  if (!solo && !(view.room && view.host)) return;
  if (table.commandsDealt === table.round.n) return;
  const cmd: Command = { kind: 'dealCommands', seat: solo ? 's1' : mySeat() };
  if (check(data, table, cmd).ok && send(cmd)) toast('Command Tokens dealt for the Command Phase. Tap one off a Mech when it commands a Drone.', 'event');
}

function shareDials(): void {
  if (!data || catchingUp || !view.room || !view.seat || guidedOn(table) || table.round.phase < 2) return;
  const seat = mySeat();
  const dials = table.tokens.filter((t) => t.side === seat && t.kind === 'mech').map((t) => ({ uid: t.uid, timing: t.timing }));
  if (!dials.some((d) => d.timing)) return;
  const key = `${view.room.id}:${table.round.n}:${JSON.stringify(dials)}`;
  if (dialsShown === key) return;
  // Marked before the send: the send redraws, and that redraw lands here. A
  // refusal is not retried on every redraw, which would repeat its notice.
  dialsShown = key;
  const cmd: Command = { kind: 'showTimings', seat, dials };
  if (check(data, table, cmd).ok) send(cmd);
}

// ---------- wiring: one delegated handler ----------
//
// Installed ONCE, on the root, and reading `data-act` off whatever was tapped.
// The regions above are repainted piecemeal, so per-element listeners would
// have to be re-attached region by region; delegation needs nothing. The
// reference's renderers write their own anchors - data-kw, data-card,
// data-dtab, data-mission - and this answers those too, which is the whole
// bridge: every piece of printed text on a card is a way into the rulebook.

function openPanel(which: Panel): void {
  panel = panel === which ? null : which;
  error = null;
  picking = null;
  render();
}

function selectSide(s: Side): void {
  side = s;
  panel = null;
  // Nothing is closed: each side keeps what it had open, so flicking between
  // P1 and P2 comes back to the sheet as it was left.
  render();
}

function moveUnit(by: number): void {
  const units = unitsOf(shownSide());
  const t = shownUnit();
  if (!t || units.length < 2) return;
  const i = units.findIndex((u) => u.uid === t.uid);
  const next = units[(i + by + units.length) % units.length];
  picks[next.side] = next.uid;
  // A different unit: only ITS side's sheet starts afresh.
  { const w = sheetView[next.side]; w.slot = null; w.action = null; w.tokPick = false; w.tokManage = null; }
  render();
}

function act(el: HTMLElement, ev: Event): void {
  const a = el.dataset.act!;
  if (screen === 'table') actSide = columnSide(el);
  const v = sheetView[actSide];
  const t = screen === 'table' ? unitFor(columnSide(el)) : null;
  switch (a) {
    // ----- before a table -----
    case 'to-register': error = null; screen = 'register'; render(); return;
    case 'to-signin': error = null; screen = 'signin'; render(); return;
    case 'signin':
      void run(async () => {
        account = await api.login(form.user, form.pass);
        form.pass = '';
        screen = 'lobby';
      });
      return;
    case 'register':
      void run(async () => {
        account = await api.register(form.ruser, form.rpass, form.code.trim());
        form.rpass = '';
        screen = 'lobby';
      });
      return;
    case 'report': {
      // REPORT A PROBLEM, as the board and the Match Centre have it (OTTO,
      // 2026-10-05: "a report button and functionality is missing entirely
      // from PAD"): the same form and the same file, the table the pad holds
      // and its recent moves, and the connection's own report. There is no
      // board to draw, so no picture is offered.
      const r = table.round;
      const at = `Round ${r.n} · ${PHASES[r.phase] ?? ''} Phase`;
      openBoardReport({
        lead: view.room ? `The pad · ${at} · table ${view.room.id}` : screen === 'table' ? `The pad · ${at} · tracking a game` : 'The pad · not at a table',
        state: table,
        seat: view.seat ?? null,
        net: relay.diagnostics(),
      });
      return;
    }
    case 'account':
      // The account is the shared screen's (src/account.ts): the board and the
      // Match Centre open the same one. A session ended there leaves the
      // table, as signing out here always did, and only once the server has
      // ended it: a sign-out that fails keeps the player signed in and seated.
      openAccount({
        api,
        onGone: () => {
          relay.leave();
          solo = false;
          account = null;
          screen = 'signin';
          render();
        },
      });
      return;
    case 'host': error = null; resetTable(); setupPending = true; relay.host(); render(); return;
    case 'join': {
      const code = form.join.trim().toUpperCase();
      if (!code) {
        error = 'Type the code the other player read out, or track solo instead.';
        render();
        return;
      }
      error = null;
      resetTable();
      relay.join(code);
      render();
      return;
    }
    case 'solo': {
      resetTable();
      solo = true;
      soloId = `g${Date.now().toString(36)}`;
      error = null;
      panel = 'setup';
      saveSolo();
      render();
      return;
    }
    case 'resume': {
      const g = savedGames().find((x) => x.id === el.dataset.id);
      if (!g) return;
      resetTable();
      solo = true;
      soloId = g.id;
      table = migrated(g.table) ?? g.table;
      error = null;
      toast(`Picked up ${g.name}.`);
      render();
      return;
    }
    case 'solo-leave':
    case 'solo-to-signin':
      void leaveOk().then((go) => {
        if (!go) return;
        saveSolo();
        solo = false;
        soloId = null;
        resetTable();
        screen = account ? 'lobby' : 'signin';
        error = null;
        render();
      });
      return;
    case 'game-x':
    case 'solo-end':
      void (async () => {
        const id = a === 'game-x' ? el.dataset.id! : soloId;
        if (!id) return;
        const g = savedGames().find((x) => x.id === id);
        const sure = await confirmDialog({
          title: `Delete ${g?.name ?? 'this game'}?`,
          confirmLabel: 'Delete it',
          danger: true,
        });
        if (!sure) return;
        deleteGame(id);
        if (id === soloId) {
          solo = false;
          soloId = null;
          resetTable();
          screen = 'lobby';
        }
        render();
      })();
      return;
    case 'rejoin':
      error = null;
      resetTable();
      relay.join(el.dataset.id!);
      render();
      return;
    case 'room-x': forgetRoom(el.dataset.id!); render(); return;
    case 'leave':
      void leaveOk().then((go) => { if (go) { relay.leave(); resetTable(); screen = 'lobby'; render(); } });
      return;
    case 'close-room':
      void (async () => {
        if (!(await leaveOk())) return;
        const id = view.room?.id;
        const sure = await confirmDialog({
          title: 'Close the table for everyone?',
          confirmLabel: 'Close it',
          danger: true,
        });
        if (!sure) return;
        relay.closeRoom();
        if (id) forgetRoom(id);
        relay.leave();
        resetTable();
        screen = 'lobby';
        render();
      })();
      return;

    // ----- the dock and the bar -----
    case 'dock': {
      const which = el.dataset.dock!;
      // A player tab puts the Game setup window away for this game.
      if ((which === 'yours' || which === 'theirs') && setupRunning()) setupClosedFor = gameId();
      if (which === 'yours') selectSide(mySeat());
      else if (which === 'theirs') selectSide(otherSeat());
      else openPanel(which as Panel);
      return;
    }
    case 'claim': {
      const side = (el.dataset.side || null) as Side | null;
      send({ kind: 'claimItem', seat: mySeat(), itemId: el.dataset.item!, side });
      return;
    }
    case 'box-take': void takeBox(el.dataset.item!); return;
    case 'box-drop': {
      const box = normaliseTasks(table.tasks).items.find((i) => i.id === el.dataset.item);
      const bearer = box?.bearerUid !== undefined ? unitOf(box.bearerUid) : null;
      if (!box || !bearer) return;
      // Off the Box first, so a later carrier does not inherit the claim.
      const unclaimed = !!box.accessed && send({ kind: 'claimItem', seat: mySeat(), itemId: box.id, side: null });
      // Under one of this pad's own units in a room, as any bookkeeping is
      // (ruled R6; audit Phase 7, P7D 3).
      send({ kind: 'dropBlackBox', ...sourceFor(bearer), itemId: box.id, to: { col: bearer.col, row: bearer.row }, ...(unclaimed ? { chain: 'join' as const } : {}) });
      return;
    }
    case 'award':
      awardRound();
      return;
    case 'close-panel':
      if (screen === 'collection') { screen = 'lobby'; error = null; render(); return; }
      if (panel === 'gsetup') setupClosedFor = gameId();
      panel = null; picking = null; error = null; declaring = null; render(); return;
    case 'open-setup': panel = 'setup'; render(); return;
    case 'set-mode': send({ kind: 'configureTable', seat: mySeat(), guidedPlay: el.dataset.mode === 'guided' }); return;
    case 'set-dice': send({ kind: 'configureTable', seat: mySeat(), tableDice: el.dataset.dice === 'table' }); return;
    case 'set-season': send({ kind: 'configureTable', seat: mySeat(), season: el.dataset.pickseason || null }); return;
    case 'attack': {
      const t = unitOf(Number(el.dataset.uid));
      if (!t) return;
      targetFor = { uid: t.uid, actionId: el.dataset.id!, mode: (el.dataset.mode as PickMode) ?? 'attack' };
      panel = 'target';
      render();
      return;
    }
    case 'intercept': {
      if (!t) return;
      targetFor = { uid: t.uid, actionId: el.dataset.id!, mode: 'intercept' };
      panel = 'target';
      render();
      return;
    }
    case 'pick-target': {
      const t = targetFor ? unitOf(targetFor.uid) : null;
      const d = unitOf(Number(el.dataset.uid));
      if (!t || !d || !targetFor) return;
      // Declared in this same panel; Another target returns to the list.
      pickTarget(targetFor, t, d);
      return;
    }
    case 'decl':
      if (declaring) { declaring.answers[el.dataset.key!] = el.dataset.val!; render(); }
      return;
    case 'decl-go': commitDeclared(); return;
    case 'decl-back': declaring = null; render(); return;
    case 'aura-open':
      auraFor = { uid: Number(el.dataset.uid), actionId: el.dataset.id! };
      panel = 'aura';
      render();
      return;
    case 'aura-tick': {
      const src = auraFor ? unitOf(auraFor.uid) : null;
      const u = unitOf(Number(el.dataset.uid));
      if (!src || !u || !auraFor) return;
      send({ kind: 'setAuraReach', ...sourceFor(u), sourceUid: src.uid, actionId: auraFor.actionId, targetUid: u.uid, on: !inAuraReach(src, auraFor.actionId, u) });
      return;
    }
    case 'aura-at': {
      const src = unitOf(Number(el.dataset.src));
      const u = unitOf(Number(el.dataset.uid));
      const id = el.dataset.id;
      if (!src || !u || !id) return;
      send({ kind: 'setAuraReach', ...sourceFor(u), sourceUid: src.uid, actionId: id, targetUid: u.uid, on: !inAuraReach(src, id, u) });
      return;
    }
    case 'g-start':
      if (!table.tokens.length) {
        // From the Game panel with no squads yet: the setup window's first
        // step is where they are added.
        if (setupRunning() && panel !== 'gsetup') { setupClosedFor = null; panel = 'gsetup'; render(); return; }
        toast('Add the squads first.', 'refused');
        return;
      }
      startGuided(guide);
      panel = null;
      render();
      return;
    case 'g-main':
      // From the Guided strip: the Game setup window does the draw or the
      // choosing in place; it used to send the player to the Tasks tab, away
      // from the table edge that comes next (player feedback, 2026-11-25).
      if (setupRunning()) {
        setupClosedFor = null;
        panel = 'gsetup';
        if (el.dataset.how === 'draw') { setupMainPick = false; drawThree(); }
        else setupMainPick = true;
        render();
        return;
      }
      panel = 'tasks';
      if (el.dataset.how === 'draw') { pickFromGuide = false; drawThree(); return; }
      pickFromGuide = true;
      picking = 'main';
      render();
      return;
    case 'g-secondary':
      if (setupRunning()) {
        setupClosedFor = null;
        panel = 'gsetup';
        setupSecOpen[(el.dataset.side as Side) ?? mySeat()] = true;
        render();
        return;
      }
      pickFromGuide = true;
      picking = 'secondary';
      pickFor = (el.dataset.side as Side) ?? mySeat();
      panel = 'tasks';
      render();
      return;
    case 'setup-open': setupClosedFor = null; panel = 'gsetup'; render(); return;
    case 'setup-close': setupClosedFor = gameId(); panel = null; render(); return;
    case 'ws-draw': setupMainPick = false; drawThree(); return;
    case 'ws-choose-main':
    case 'ws-main-change':
      setupMainPick = a === 'ws-main-change' ? true : !setupMainPick;
      render();
      return;
    case 'ws-sec-change': setupSecOpen[el.dataset.side as Side] = true; render(); return;
    case 'set-rounds': send({ kind: 'configureTable', seat: mySeat(), roundLimit: Number(el.dataset.n) }); return;
    case 'set-scale': send({ kind: 'configureTable', seat: mySeat(), scale: el.dataset.id as GameState['scale'] }); return;
    case 'phase': pressContinue(); return;
    case 'order': openOrder(); return;
    case 'turn-fold':
      turnFold = turnFold === null ? (el.textContent ?? '').trim() : null;
      render();
      return;
    case 'phase-back': {
      const r = table.round;
      if (r.phase > 0) send({ kind: 'setPhase', seat: mySeat(), phase: r.phase - 1 });
      else toast('The round starts here. Use the rounds reset to go back further.', 'refused');
      return;
    }
    case 'concede':
      void concedeGame();
      return;
    case 'rounds-reset':
      void (async () => {
        const sure = await confirmDialog({ title: 'Start the rounds over?', body: 'Round 1, Command Phase.', confirmLabel: 'Start over' });
        if (!sure) return;
        // The same game played on (the score stands): a Game over said before
        // is taken back.
        calledFor = null;
        send({ kind: 'resetRounds', seat: mySeat() });
      })();
      return;

    // ----- the strip and the sheet -----
    case 'group': {
      const k = el.dataset.key ?? null;
      const wasOpen = el.getAttribute('aria-expanded') === 'true';
      openGroup = wasOpen ? null : k;
      closedGroup = wasOpen ? k : null;
      render();
      return;
    }
    case 'unit':
      // From the destroyed list the unit may sit on the other side.
      // Only the sheet the unit belongs to starts afresh; the other keeps
      // whatever it had open.
      { const u = unitOf(Number(el.dataset.uid)); if (u) { picks[u.side] = u.uid; side = u.side; }
        const w = sheetView[u?.side ?? actSide]; w.slot = null; w.action = null; w.tokPick = false; w.tokManage = null; }
      closedGroup = null;
      error = null;
      render();
      return;
    case 'open':
      v.slot = v.slot === el.dataset.slot ? null : el.dataset.slot!;
      render();
      return;
    case 'open-action':
      v.action = v.action === el.dataset.id ? null : el.dataset.id!;
      render();
      return;
    case 'card':
      openLook('card', el.dataset.id!);
      return;
    // The unit header's gear: its three options in a sheet from the bottom.
    // Save is a Mech's only - a build is a Mech's Parts and Pilot.
    case 'unit-menu': {
      if (!t) return;
      const unit = t;
      void choiceDialog({
        title: unit.label,
        sheet: true,
        stacked: true,
        choices: [
          { id: 'rename', label: 'Rename' },
          ...(unit.kind === 'mech' ? [{ id: 'save', label: 'Save' }] : []),
          { id: 'remove', label: 'Remove', danger: true },
        ],
      }).then((pick) => {
        if (pick === 'rename') renameUnit(unit);
        else if (pick === 'save') saveBuild(unit);
        else if (pick === 'remove') removeUnit(unit);
      });
      return;
    }
    case 'hit': {
      if (!t) return;
      // A TAP CYCLES, as freeplay's inspector does. The hit was resolved on the
      // table and the player is writing it down, so a wrong tap costs one more
      // tap rather than an Undo. The seat is OURS - who recorded it - because
      // setPartState is a table command and the relay refuses any other.
      const slot = el.dataset.slot as PartSlot | 'main';
      void tapPart(t, slot);
      return;
    }
    case 'stance': if (t) send({ kind: 'setStance', seat: t.side, uid: t.uid, stance: el.dataset.stance as Stance }); return;
    // A free table's Shutdown, marked by hand: the Reboot row replaces the Stances.
    case 'shutdown': if (t) send({ kind: 'forceShutdown', seat: t.side, uid: t.uid, targetUid: t.uid }); return;
    case 'reboot': if (t) send({ kind: 'reboot', seat: t.side, uid: t.uid, stance: el.dataset.stance as Stance }); return;
    // The Ticks bar (3.4.5), on a free table: a tap marks one Tick or takes it
    // back, in the book's order.
    case 'tick': {
      if (!t || !freeTicksOn(t)) return;
      const o = freeOpp(t);
      const which = el.dataset.tick ?? '';
      const next = which === 'm' ? markManeuver(o)
        : which.startsWith('a') ? markAction(o, Number(which.slice(1)))
          : which.startsWith('x:') ? markExtra(o, which.slice(2))
            : null;
      // A gone X is drawn as no button at all, so a refusal here has nothing
      // to say that the bar does not already show.
      if (!next || 'why' in next) return;
      storeTicks(t, next);
      return;
    }
    case 'tick-moved': {
      if (!t || !freeTicksOn(t)) return;
      const o = freeOpp(t);
      // Drawn greyed whenever the X cannot be spent, so this never refuses aloud.
      if (!canManeuver(o).ok) return;
      storeTicks(t, spendManeuver(o));
      return;
    }
    case 'tick-new': if (t && freeTicksOn(t)) storeTicks(t, null); return;
    // A row with a cost and no tool: its Ticks come off the bar, and the table
    // does the rest.
    // H5: the Transform (287/288) and the Bit's Stance Change, Freeform.
    case 'transform': {
      const by = unitOf(Number(el.dataset.uid));
      const a = by ? actionOfUnit(by, el.dataset.id!) : undefined;
      const mode = by && a && data ? transformOffer(data, by, a) : null;
      if (!by || !a || !mode) return;
      const paid = spendFree(by, a.id);
      send({ kind: 'transformPart', seat: by.side, uid: by.uid, slot: mode.slot, cardId: mode.into.id, ...(paid ? { chain: 'join' as const } : {}) });
      return;
    }
    case 'form-switch': {
      const by = unitOf(Number(el.dataset.uid));
      const a = by ? actionOfUnit(by, el.dataset.id!) : undefined;
      const forms = a ? (formSwitch(a) ?? []).filter((id) => id !== by!.cardId && data?.byId.get(id)) : [];
      if (!by || !a || !forms.length) return;
      void (async () => {
        const pick = forms.length === 1 ? forms[0] : await choiceDialog({ title: a.name.en ?? a.id, choices: forms.map((id) => ({ id, label: cardName(data!.byId.get(id)!) })), stacked: true });
        if (!pick) return;
        const paid = spendFree(by, a.id);
        if (send({ kind: 'switchForm', seat: by.side, uid: by.uid, actionId: a.id, cardId: pick, ...(paid ? { chain: 'join' as const } : {}) })) toast(`${by.label} switches Stance: make its one Movement on the table.`);
      })();
      return;
    }
    case 'overwatch': {
      const by = unitOf(Number(el.dataset.uid));
      if (by) void callOverwatch(by, el.dataset.id!);
      return;
    }
    // C5: a Mine Laid on the route just walked (FAQ M7), 1 Move Range each.
    case 'lay-mine': {
      const by = unitOf(Number(el.dataset.uid));
      if (by) send({ kind: 'layMine', seat: by.side, uid: by.uid, actionId: el.dataset.id!, cardId: el.dataset.projectile!, to: { col: 0, row: 0 } });
      if (by) toast(`${by.label} Lays a Mine on its route: place it on the table, 1 Move Range spent (FAQ M7).`, 'table');
      return;
    }
    // G4: a lent Action, asked first: only while the Carrier is in Contact.
    case 'lent-use': {
      const by = unitOf(Number(el.dataset.uid));
      const key = el.dataset.key ?? '';
      const actionId = el.dataset.id!;
      const carrier = unitOf(Number(key.split('@')[1]));
      if (!by || !carrier) return;
      void (async () => {
        const pick = await choiceDialog({
          title: `${carrier.label} lends this Action`,
          body: `Only while ${carrier.label} is in Contact with ${by.label} (FAQ O3).`,
          choices: [{ id: 'yes', label: 'In Contact', primary: true }, { id: 'no', label: 'Not in Contact', cancel: true }],
          stacked: true,
        });
        if (pick !== 'yes') return;
        // An attack, an Electronic Attack or a launch goes to its own tool, the
        // loan riding along as the Part it pays for (audit Phase 5 follow-up).
        const loan = loanedParts(data!, table.tokens, by, { anywhere: true }).find((l) => l.from.uid === carrier.uid);
        const a = loan ? (loan.card.actions ?? []).find((x) => x.id === actionId) : undefined;
        if (a && (a.type === 'Firing' || a.type === 'Melee' || isElectronicAttack(a) || isScanAction(a))) {
          lentPart = { uid: by.uid, actionId, key };
          const electronic = a.type !== 'Firing' && a.type !== 'Melee';
          if (electronic && electronicAll(a)) { void askTableAndElectronicAll(by, a); return; }
          targetFor = { uid: by.uid, actionId, mode: electronic ? 'electronic' : 'attack' };
          panel = 'target';
          render();
          return;
        }
        const shots = loan && a && Array.isArray(loan.card.projectile) ? launchableCards(data!, table.tokens, by, actionId, true) ?? [] : [];
        if (a && shots.length) {
          const cardId = shots.length === 1 ? shots[0] : await choiceDialog({
            title: a.name.en ?? a.id,
            choices: shots.map((id) => ({ id, label: cardName(data!.byId.get(id)!) })),
            stacked: true,
          });
          if (!cardId) return;
          lentPart = { uid: by.uid, actionId, key };
          void launchFrom(by, actionId, cardId);
          return;
        }
        if (guidedOn(table)) {
          if (send({ kind: 'performAction', seat: by.side, uid: by.uid, actionId, partKey: key })) toast(`${by.label}: resolve it on the table.`);
        } else {
          spendFree(by, actionId, key);
          toast(`${by.label}: resolve it on the table.`);
        }
      })();
      return;
    }
    case 'use-action': {
      // The bar above shows the mark; nothing else needs saying.
      const by = unitOf(Number(el.dataset.uid));
      if (by) spendFree(by, el.dataset.id!, el.dataset.key || el.dataset.id!);
      return;
    }
    // The Actions list's Stabilize chip: the Action, with its Token question.
    case 'stabilise': if (t) stabilise(t, freePay(t, 'COMMON_STABILIZE')); return;
    // The Link row's +: a plain Recover, capped at the pilot's Link Value and
    // taken in Shutdown too (FAQ L3), for a Link the table restored - an
    // ally's Strengthen Link, a Link Beacon, Appease, Aster in Freeform. It
    // never touches a Token: it used to be Stabilize System, which is why a
    // lone Fire Control Interference vanished on a press of +.
    case 'link-up': if (t) send({ kind: 'recoverLink', seat: t.side, uid: t.uid, targetUid: t.uid }); return;
    case 'link-support': { const by = unitOf(Number(el.dataset.uid)); if (by) void linkSupportFrom(by, el.dataset.id!); return; }
    case 'token-cleanup': { const by = unitOf(Number(el.dataset.uid)); if (by) void tokenCleanupFrom(by, el.dataset.id!); return; }
    // |Reveal| has no Silence, so a Low Profile Token comes off with the
    // Reveal (4.12.3), as a Guided game's performAction takes it; Freeform
    // kept it (audit Phase 7, P7C 9).
    case 'reveal': if (t) {
      const paid = spendFree(t, 'COMMON_REVEAL');
      const shed = (t.statuses ?? []).includes('lowProfile')
        && send({ kind: 'removeStatus', seat: t.side, uid: t.uid, targetUid: t.uid, statusId: 'lowProfile', ...(paid ? { chain: 'join' as const } : {}) });
      send({ kind: 'reveal', seat: t.side, uid: t.uid, ...(paid || shed ? { chain: 'join' as const } : {}) });
    } return;
    case 'link-down': if (t) send({ kind: 'drainLink', seat: t.side, uid: t.uid, targetUid: t.uid, n: 1 }); return;
    case 'ammo-down': if (t) send({ kind: 'spendAmmo', seat: t.side, uid: t.uid, actionId: el.dataset.id! }); return;
    case 'ammo-up': if (t) send({ kind: 'restoreAmmo', seat: t.side, uid: t.uid, actionId: el.dataset.id!, amount: 1 }); return;
    case 'intercept-down': if (t) send({ kind: 'spendIntercept', seat: t.side, uid: t.uid, actionId: el.dataset.id! }); return;
    case 'intercept-up': if (t) send({ kind: 'restoreIntercept', seat: t.side, uid: t.uid, actionId: el.dataset.id! }); return;
    case 'load-off': if (t) send({ kind: 'setLoad', seat: t.side, uid: t.uid }); return;
    case 'timing': {
      if (!t) return;
      const tm = el.dataset.timing as Token['timing'];
      send({ kind: 'setTiming', seat: t.side, uid: t.uid, timing: t.timing === tm ? undefined : tm });
      return;
    }
    case 'load-pick': {
      const own = t && data ? data.byId.get(t.cardId) : undefined;
      if (!t || !own) return;
      openLoadPicker(own, t.side, (load) => { send({ kind: 'setLoad', seat: t.side, uid: t.uid, cardId: load.id }); render(); });
      return;
    }
    case 'tag': {
      const by = unitOf(Number(el.dataset.uid));
      const a = by && data ? tokenCards(data, by).flatMap((c) => c.card.actions ?? []).find((x) => x.id === el.dataset.id) : undefined;
      const grant = a ? targetStatusGrant(a) : null;
      if (!by || !a || !grant) return;
      void (async () => {
        // The shared reader: no Low Value Unit, and no camouflaged unit for a
        // Highlight (FAQ I1, J3; audit Phase 3, E2). The table judges Range.
        const units = targetStatusTargets(data!, table.tokens, by, a, grant).filter((x) => !isDead(x));
        if (!units.length) { toast(`${a.name.en ?? 'This Action'}: there is no unit to target.`, 'refused'); return; }
        const pick = await choiceDialog({
          title: a.name.en ?? 'Target',
          body: a.range ? `One target within Range ${a.range}, in line of sight.` : 'One target.',
          choices: units.map((x) => ({ id: String(x.uid), label: `${x.side === by.side ? 'Ally' : 'Enemy'} · ${x.label}` })),
          stacked: true,
        });
        if (pick === null) return;
        const paid = spendFree(by, a.id);
        send({ kind: 'applyStatus', seat: by.side, uid: by.uid, targetUid: Number(pick), statusId: grant.statusId, stacks: grant.stacks, ...(paid ? { chain: 'join' as const } : {}) });
      })();
      return;
    }
    case 'charge-pick': {
      if (!t || !data) return;
      const open = chargeableSlots(data, t).filter((x) => !x.charged);
      if (!open.length) return;
      void (async () => {
        const slot = open.length === 1 ? String(open[0].slot)
          : await choiceDialog({ title: 'Charge', choices: open.map((x) => ({ id: String(x.slot), label: `${x.label} · ${partName(t, String(x.slot))}` })), stacked: true });
        if (slot === null) return;
        // A Charge is its Part's own Action (FAQ H6/H7), keyed by the slot.
        const paid = spendFree(t, 'COMMON_CHARGE', `COMMON_CHARGE@${slot}`);
        send({ kind: 'setCharge', seat: t.side, uid: t.uid, slot, on: true, ...(paid ? { chain: 'join' as const } : {}) });
      })();
      return;
    }
    case 'discard-pick': {
      if (!t || !data) return;
      void discardPart(t);
      return;
    }
    case 'repair-part': {
      const act = t ? repairerOf(t) : undefined;
      if (!t || !act) return;
      const paid = spendFree(t, act.id);
      send({ kind: 'repairPart', seat: t.side, uid: t.uid, slot: el.dataset.slot!, mode: 'repaired', ...(paid ? { chain: 'join' as const } : {}) });
      return;
    }
    case 'remote-access': {
      const a = t && data ? actionOfUnit(t, 'COMMON_REMOTE_ACCESS') : undefined;
      if (!t || !data || !a) return;
      // Paid, then rolled in the window like every other Counter-roll: the
      // dice follow the Dice setting (ruling I25).
      void askRemoteAccess(data, table, t, a, toast).then((got) => {
        if (!got) return;
        const paid = spendFree(t, 'COMMON_REMOTE_ACCESS');
        // It has no Silence: a camouflaged Mech Reveals and a Low Profile
        // Token comes off (4.12.3), as the attack doors here and a Guided
        // game's performAction have it; Freeform did neither (audit Phase 7,
        // P7C 9).
        freeformSilence(t, a);
        openTerminalRoll(t, 'COMMON_REMOTE_ACCESS', got.itemId, got.name, !!paid);
      });
      return;
    }
    case 'charge': if (t) send({ kind: 'setCharge', seat: t.side, uid: t.uid, slot: el.dataset.slot!, on: el.dataset.on === '1' }); return;
    case 'tok-open':
      v.tokPick = !v.tokPick; v.tokManage = null; render();
      // The list opens under the Tokens row, usually below the fold: bring it
      // into view rather than leaving the player to go and find it.
      // render() is synchronous, so the list is already in the page here.
      if (v.tokPick) {
        document.querySelector('.pad-tokpop')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        // A smooth scroll is only a request: where the browser does not animate
        // (reduced motion, a background tab) it can simply not happen, so the
        // list is put in view outright if it still is not.
        window.setTimeout(() => {
          const pop = document.querySelector('.pad-tokpop');
          const r = pop?.getBoundingClientRect();
          if (pop && r && (r.bottom > window.innerHeight || r.top < 0)) pop.scrollIntoView({ block: 'nearest' });
        }, 450);
      }
      return;
    case 'tok-close': v.tokManage = null; render(); return;
    case 'tok': {
      // A TAP AGES THE TOKEN, one step down the End Phase's ladder; a hold
      // opens its rule (the pointer handlers below set tokManage and swallow
      // the click that follows the hold).
      if (heldTok) { heldTok = false; return; }
      if (!t) return;
      const id = el.dataset.tok!;
      const def = STATUS_BY_ID.get(id);
      const red = (t.expiring ?? []).includes(id);
      const gone = red || def?.decay !== 'yellow';
      v.tokManage = null;
      if (send({ kind: 'ageStatus', ...sourceFor(t), targetUid: t.uid, statusId: id })) {
        toast(gone ? `${def?.label ?? id} comes off.` : `${def?.label ?? id} turns red.`, 'warn', true);
      }
      return;
    }
    case 'tok-add':
      if (!t) return;
      v.tokPick = false;
      send({ kind: 'applyStatus', ...sourceFor(t), targetUid: t.uid, statusId: el.dataset.tok! });
      return;
    case 'tok-drop':
      if (!t) return;
      v.tokManage = null;
      send({ kind: 'removeStatus', ...sourceFor(t), targetUid: t.uid, statusId: el.dataset.tok! });
      return;
    case 'tether-end': {
      if (!t) return;
      // Sent from whichever end is this player's own unit: either player may
      // say the Tether ended, and a command names the sender's own unit.
      const other = Number(el.dataset.other);
      const me = solo ? t.side : mySeat();
      const mine = t.side === me ? t : table.tokens.find((x) => x.uid === other && x.side === me);
      if (!mine) return;
      send({ kind: 'cutTether', seat: mine.side, uid: mine.uid, targetUid: mine.uid === t.uid ? other : t.uid });
      return;
    }
    case 'add-squad':
      if (solo) squadSide = (el.dataset.side as Side) ?? squadSide;
      panel = 'more';
      render();
      return;

    // ----- tasks -----
    case 'vp': {
      const by = Number(el.dataset.by);
      const who = el.dataset.side as Side;
      // The VP only: as an Award it marked the owed kills paid and, in a
      // Guided game, the round's Tasks settled (audit Phase 6, D3).
      send({ kind: 'adjustVp', seat: mySeat(), side: who, by });
      return;
    }
    case 'pick-main': picking = 'main'; render(); return;
    case 'draw-tasks': drawThree(); return;
    case 'draw-cancel': {
      // Out of a draw that cannot finish (or is simply not wanted).
      const { draw: _d, drawDiscards: _dd, ...rest } = normaliseTasks(table.tasks);
      send({ kind: 'configureTable', seat: mySeat(), tasks: rest });
      return;
    }
    case 'discard-task': {
      const cur = normaliseTasks(table.tasks);
      const draw = cur.draw ?? [];
      const disc = { ...(cur.drawDiscards ?? {}) };
      // In a room each squad discards its own; solo the first discard is
      // yours and the second is theirs.
      const who: Side = solo ? (disc.s1 ? 's2' : 's1') : mySeat();
      disc[who] = el.dataset.id!;
      const left = draw.filter((id) => id !== disc.s1 && id !== disc.s2);
      if (disc.s1 && disc.s2 && left.length === 1) {
        const { draw: _d, drawDiscards: _dd, ...rest } = cur;
        send({ kind: 'configureTable', seat: mySeat(), mission: left[0], tasks: rest });
      } else {
        send({ kind: 'configureTable', seat: mySeat(), tasks: { ...cur, drawDiscards: disc } });
      }
      return;
    }
    case 'set-layout': send({ kind: 'configureTable', seat: mySeat(), map: el.dataset.id ?? '' }); return;
    case 'designate': void askOwed(el.dataset.side as Side); return;
    case 'unlock': send({ kind: 'configureTable', seat: mySeat(), unlocked: el.dataset.on === '1' }); return;
    case 'leave-guided':
      void confirmDialog({
        title: 'Switch to Freeform?',
        body: 'The turn strip and its rules go. The units, damage, Tokens, Tasks, score and round stay as they are. This cannot be switched back.',
        confirmLabel: 'Switch to Freeform',
      }).then((go) => { if (go && send({ kind: 'leaveGuided', seat: mySeat() })) { panel = null; render(); } });
      return;
    case 'designate-leader': {
      const i = data ? taskDesignations(data, table).findIndex((d) => d.what === 'leader' && d.side === el.dataset.side) : -1;
      if (i >= 0) void askDesignation(guide, i);
      return;
    }
    case 'zone-held': send({ kind: 'claimZone', seat: mySeat(), side: el.dataset.side as Side, held: el.dataset.held === '1' }); return;
    case 'view-unit': {
      // To the unit's own sheet, on whichever side it stands.
      const u = unitOf(Number(el.dataset.uid));
      if (!u) return;
      picks[u.side] = u.uid;
      side = u.side;
      panel = null;
      picking = null;
      render();
      return;
    }
    case 'pick-sec': pickFromGuide = false; picking = 'secondary'; pickFor = mySeat(); render(); return;
    case 'pick-sec-them': pickFromGuide = false; picking = 'secondary'; pickFor = otherSeat(); render(); return;
    case 'pick-cancel': picking = null; render(); return;
    case 'pick-env': error = null; picking = 'environment'; render(); return;
    case 'env-lift': {
      const [col, row] = el.dataset.at!.split(',').map(Number);
      send({ kind: 'setEnvironment', seat: mySeat(), at: { col, row }, card: null });
      return;
    }
    case 'pick-task': {
      const id = el.dataset.id!;
      picking = null;
      // The Game setup window names the side a Secondary is for on the card.
      if (el.dataset.for === 's1' || el.dataset.for === 's2') pickFor = el.dataset.for;
      if (el.dataset.kind === 'mission') {
        setupMainPick = false;
        if (!send({ kind: 'configureTable', seat: mySeat(), mission: id })) return;
        if (pickFromGuide) { pickFromGuide = false; panel = null; render(); }
        // VIP: Assassination needs each squad's Commander named; asked at once,
        // like a Secondary's target, for whichever this phone may answer.
        void (async () => {
          const mine = () => (data ? taskDesignations(data, table) : []).map((d, i) => ({ d, i }))
            .filter(({ d }) => d.what === 'leader' && (solo || d.by === mySeat()));
          let left = mine();
          while (left.length) {
            await askDesignation(guide, left[0].i);
            const now = mine();
            if (now.length >= left.length) break;
            left = now;
          }
        })();
        return;
      }
      if (el.dataset.kind === 'environment') {
        // The Grid it covers, as the table reads it: a letter and a number.
        void promptDialog({
          title: data!.environments.cards.find((c) => c.id === id)?.name ?? 'Environment Card',
          body: 'Which Grid does it cover?',
          placeholder: 'C7',
          confirmLabel: 'Place',
        }).then((ref) => {
          if (ref === null) { render(); return; }
          const at = parseGridRef(ref);
          if (!at) { refuse('That is not a Grid. Type a letter and a number, such as C7.'); render(); return; }
          send({ kind: 'setEnvironment', seat: mySeat(), at, card: id });
        });
        return;
      }
      if (!send({ kind: 'pickSecondary', seat: pickFor, cardId: id })) return;
      setupSecOpen[pickFor] = false;
      // Picked from the turn strip: back to the game, and whatever the Task
      // needs named (a Bounty's Mech, a Leader, a Zone) is asked at once rather
      // than left behind a second Choose button.
      if (pickFromGuide) {
        pickFromGuide = false;
        panel = null;
        render();
      }
      // Freeform too: a Task that names a Mech or a Zone had nowhere to name
      // it outside a Guided game, so Behead could be chosen and never aimed.
      void askOwed(pickFor);
      return;
    }

    // ----- more -----
    case 'squad-side': squadSide = el.dataset.side as Side; render(); return;
    case 'file': {
      // Built on demand rather than living in the template: the panel is
      // repainted on relay changes, which would orphan a picker mid-selection.
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,.png,application/json,image/png';
      input.addEventListener('change', () => {
        const f = input.files?.[0];
        if (f) void importFromFile(f);
      });
      input.click();
      return;
    }
    case 'build': error = null; build = {}; editing = null; buildName = ''; panel = 'build'; render(); return;
    case 'build-rename':
      void promptDialog({
        title: 'Name',
        ...(editing ? {} : { body: 'The name the Mech takes when it is added.' }),
        value: buildName.trim() || (build.torso && data ? cardName(data.byId.get(build.torso)!) : ''),
        placeholder: 'Name',
        confirmLabel: 'Set',
      }).then((name) => {
        if (name === null) return;
        buildName = name;
        // Editing a saved unit: the new name is saved on the spot, with the
        // Parts AS SAVED (not the ones on screen). A rename alone was easy to
        // make and then walk away from without pressing Overwrite.
        const trimmed = name.trim();
        if (editing && trimmed && trimmed.toLowerCase() !== editing.name.toLowerCase()) {
          saveMechPreset(trimmed, editing.was, Date.now());
          deleteMechPreset(editing.id);
          const renamed = loadMechPresets().find((m: MechPreset) => m.name.toLowerCase() === trimmed.toLowerCase());
          editing = { id: renamed?.id ?? editing.id, name: trimmed, was: { ...editing.was } };
          toast(`Renamed to ${trimmed}.`);
        }
        render();
      });
      return;
    case 'build-overwrite': {
      if (!editing || !buildChanged() || !build.torso) return;
      // The saved unit takes the new Parts under its own name; a DEFAULT one
      // is shadowed by a saved copy of the same name, which is how the store
      // reworks a shipped build.
      // The name was settled by Rename; Overwrite carries the Parts and pilot.
      saveMechPreset(editing.name, build, Date.now());
      toast(`${editing.name} saved.`);
      editing = null;
      build = {};
      buildName = '';
      panel = 'more';
      render();
      return;
    }
    case 'build-import': {
      // Built on demand, like the squad file's: the panel repaints on relay
      // changes, which would orphan an input living in the template.
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,.png,application/json,image/png';
      input.addEventListener('change', () => {
        const f = input.files?.[0];
        if (f) void importBuild(f);
      });
      input.click();
      return;
    }
    // The lobby's My collection opens the full My Collection page, which
    // offers a way back here (OTTO, 2026-12-02). In a table the More panel's
    // Edit still opens the collection panel, so a game is never left.
    case 'open-collection':
      location.href = '../collection/?from=pad';
      return;
    case 'inventory':
      error = null; invSearch = '';
      if (screen === 'lobby') screen = 'collection'; else panel = 'inventory';
      render();
      return;
    case 'inv-back':
      error = null;
      if (screen === 'collection') screen = 'lobby'; else panel = 'more';
      render();
      return;
    case 'inv-clear':
      void confirmDialog({
        title: 'Clear the collection?',
        body: 'Every box count and built piece is removed, here and on your account.',
        confirmLabel: 'Clear it',
        cancelLabel: 'Keep it',
      }).then((go) => {
        if (!go) return;
        const empty: Collection = { boxes: {}, cards: {}, updatedAt: 0 };
        saveCollection(empty);
        reshare(empty);
        render();
      });
      return;
    case 'inv-toggle': {
      // Three states, in order: nothing, the collection, the collection's
      // built pieces only. Switching the collection off drops the third too,
      // so the next switch-on is the plain collection - the remembered
      // "built only" used to come back with it.
      const next = !collectionOn();
      setCollectionOn(next);
      if (!next && builtOnlyOn()) setBuiltOnly(false);
      reshare(loadCollection());
      render();
      return;
    }
    case 'inv-built-only': {
      const next = !(collectionOn() && builtOnlyOn());
      setBuiltOnly(next);
      if (next && !collectionOn()) setCollectionOn(true);
      // A shelf already open to the table follows the switch.
      reshare(loadCollection());
      render();
      return;
    }
    case 'inv-share': {
      const shared = !!table.inventory?.[mySeat()];
      const col = loadCollection();
      send(shared
        ? { kind: 'setInventory', seat: mySeat(), shared: false }
        : { kind: 'setInventory', seat: mySeat(), shared: true, boxes: col.boxes, cards: col.cards, builtOnly: !!col.builtOnly });
      return;
    }
    case 'inv-box': {
      const col = loadCollection();
      const key = el.dataset.key!;
      const n = Math.max(0, Math.min(9, (col.boxes[key] ?? 0) + Number(el.dataset.d)));
      if (n) col.boxes[key] = n; else delete col.boxes[key];
      saveCollection(col);
      reshare(col);
      render();
      return;
    }
    case 'inv-box-all': {
      // Every card the box ships, as built pieces, times the boxes owned: the
      // starting point for a player who built the lot, trimmed from there.
      if (!data) return;
      const col = loadCollection();
      const key = el.dataset.key!;
      const boxes = Math.max(1, col.boxes[key] ?? 0);
      let added = 0;
      for (const c of data.cards) {
        if (isDiscardCard(c)) continue;
        const entry = (c.containedIn ?? []).find((e) => e.box === key);
        if (!entry) continue;
        const n = Math.max(1, entry.quantityPerBox) * boxes;
        if ((col.cards[c.id] ?? 0) >= n) continue;
        col.cards[c.id] = Math.min(99, n);
        added++;
      }
      saveCollection(col);
      reshare(col);
      toast(added ? `${added} card${added === 1 ? '' : 's'} added as built.` : 'Already all there.');
      render();
      return;
    }
    case 'inv-card': {
      const col = loadCollection();
      const id = el.dataset.id!;
      const n = Math.max(0, Math.min(99, (col.cards[id] ?? 0) + Number(el.dataset.d)));
      if (n) col.cards[id] = n; else delete col.cards[id];
      saveCollection(col);
      reshare(col);
      // Added from the search: the search stays, so several can be added in a
      // row, and the field keeps the caret through the redraw.
      const fromSearch = !!el.closest('#pad-inv-found');
      render();
      if (fromSearch) {
        const q = document.getElementById('pad-inv-q') as HTMLInputElement | null;
        if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
      }
      return;
    }
    case 'drone': error = null; openDronePicker('drone'); return;
    case 'projectile': error = null; openDronePicker('projectile'); return;
    case 'tactic-add': error = null; openTacticPicker(el.dataset.side as Side); return;
    case 'relog':
      logIfComplete(true);
      render();
      return;
    case 'game-over':
      void callGameOver();
      return;
    case 'tactic-drop': {
      const side = el.dataset.side as Side;
      sendHand(side, handOf(side).filter((id) => id !== el.dataset.id));
      return;
    }
    case 'tactic-play': void playTactic(el.dataset.side as Side, el.dataset.id!); return;
    case 'detonate': if (t) void detonate(t, el.dataset.id!); return;
    case 'launch': {
      if (!t) return;
      // Not data-card: that attribute is the sheet's card-look hook.
      void launchFrom(t, el.dataset.id!, el.dataset.projectile!);
      return;
    }
    case 'build-back': editing = null; buildName = ''; error = null; panel = 'more'; render(); return;
    case 'build-slot': {
      const s = BUILD_SLOTS.find((x) => x.key === el.dataset.slot);
      if (s) openBuildSlot(s);
      return;
    }
    case 'build-clear': {
      const key = el.dataset.slot as keyof MechLoadout;
      if (!BUILD_SLOTS.some((x) => x.key === key)) return;
      build = { ...build };
      delete build[key];
      render();
      return;
    }
    case 'build-add': {
      const d = data;
      if (!d) return;
      // The shared build rules (mechbuilder.ts, buildrules.ts): a missing
      // Torso, Chassis or Arm is refused, and so is a mixed faction, a mech
      // of another faction than the squad, or a pilot already flying in it.
      void confirmLegalBuild(d, build, 'Add it anyway').then(async (ok) => {
        if (!ok) return;
        const why = mechRefusal(d, solo ? squadSide : mySeat(), build);
        if (why) { await alertDialog({ title: "That mech can't join", body: why }); return; }
        const torso = build.torso ? d.byId.get(build.torso) : undefined;
        const label = buildName.trim();
        if (sendSquad(label || (torso ? cardName(torso) : 'Mech'), [{ ...(label ? { name: label } : {}), loadout: build }], [])) {
          build = {};
          buildName = '';
          editing = null;
          error = null;
          panel = null;
          toast('Mech added.');
        }
        render();
      });
      return;
    }
    case 'preset': {
      if (heldSaved) { heldSaved = false; return; }
      const preset = loadMechPresets().find((m: MechPreset) => m.id === el.dataset.id);
      if (!preset || !data) return;
      const why = mechRefusal(data, solo ? squadSide : mySeat(), preset.mech);
      if (why) { void alertDialog({ title: `${preset.name} can't join`, body: why }); return; }
      if (sendSquad(preset.name, [{ name: preset.name, loadout: preset.mech }], [])) {
        error = null;
        panel = null;
        toast(`${preset.name} added.`);
      }
      render();
      return;
    }
    case 'squad': {
      const sq = loadSquads().find((s) => s.id === el.dataset.id);
      if (!sq || !data) return;
      const seat = solo ? squadSide : mySeat();
      void replaceOrAdd(seat, sq.name).then((how) => {
        if (!how || !data) return;
        if (how === 'replace' && !clearSide(seat)) { render(); return; }
        if (sendSquad(sq.name, sq.mechs, sq.drones, how === 'replace')) {
          // The hand comes with the squad (5.4), merged the way a file import is.
          if (sq.tactics?.length) {
            const merged = [...new Set([...handOf(seat), ...sq.tactics.filter((id) => data!.byId.get(id))])];
            send({ ...handCommand(seat, merged, roomKey()), chain: 'join' });
          }
          error = null;
          panel = null;
          toast(how === 'replace' ? `${sq.name} replaced the squad.` : `${sq.name} added.`);
        }
        render();
      });
      return;
    }
    case 'clear-side': {
      const seat = solo ? squadSide : mySeat();
      if (!sideUnits(seat).length || squadsLocked()) return;
      void confirmDialog({
        title: `Remove ${sideName(seat)}'s squad?`,
        body: 'Every unit on this side leaves the table, with its Tactics Cards. Undo brings them back.',
        confirmLabel: 'Remove',
        cancelLabel: 'Keep',
      }).then((go) => {
        if (!go) return;
        if (clearSide(seat)) toast('Squad removed.');
        render();
      });
      return;
    }
    case 'squads-unlock': squadsUnlocked = gameId(); render(); return;
    case 'preset-del':
    case 'squad-del': {
      const id = el.dataset.id!;
      const isSquad = a === 'squad-del';
      const name = isSquad ? loadSquads().find((s) => s.id === id)?.name : loadMechPresets().find((m) => m.id === id)?.name;
      if (!name) return;
      const builtIn = isSquad ? isBuiltInSquad(id) : isBuiltInPreset(id);
      void confirmDialog({
        title: `Remove "${name}"?`,
        body: builtIn
          ? 'The built-in starter is put away, here and on your account. A link under the lists brings the starters back.'
          : isSquad ? 'The saved squad is removed from this device and your account.' : 'The saved build is removed from this device and your account.',
        confirmLabel: 'Remove',
        cancelLabel: 'Keep',
      }).then((go) => {
        if (!go) return;
        if (isSquad) deleteSquad(id); else deleteMechPreset(id);
        render();
      });
      return;
    }
    case 'restore-builtins': restoreBuiltIns(); render(); return;
    case 'save-squad': {
      if (!data) return;
      const seat = solo ? squadSide : mySeat();
      const units = table.tokens.filter((x) => x.side === seat && x.kind !== 'projectile' && x.parentUid === undefined);
      const mechs = units.filter((x) => x.kind === 'mech' && (x.mech?.torso || x.mech?.chasis)).map((x) => ({ name: x.label, loadout: { ...x.mech } }));
      const drones = units.filter((x) => x.kind === 'drone').map((x) => ({ cardId: x.cardId, backpack: x.droneBackpack }));
      if (!mechs.length && !drones.length) { refuse('Nothing on this side to save yet.'); return; }
      // The hand is part of the squad (5.4): saved with it, or it reloads cheaper.
      const tactics = handOf(seat).filter((id) => !!data!.byId.get(id));
      void promptDialog({
        title: 'Save this squad',
        body: `${mechs.length} mech${mechs.length === 1 ? '' : 's'}, ${drones.length} drone${drones.length === 1 ? '' : 's'}${tactics.length ? ` and ${tactics.length} Tactics Card${tactics.length === 1 ? '' : 's'}` : ''}. Reusing a name overwrites it.`,
        value: /^Player [12]$/.test(sideName(seat)) ? '' : sideName(seat),
        placeholder: 'Squad name',
        confirmLabel: 'Save',
      }).then((name) => {
        if (!name) return;
        saveSquad(name, mechs, drones, Date.now(), tactics);
        toast(`Squad "${name.trim()}" saved.`);
        render();
      });
      return;
    }
    case 'undo': undo(); return;

    // ----- find -----
    case 'find-scope':
      find.scope = el.dataset.scope as FindScope;
      if (panel !== 'find') {
        panel = 'find';
        render();
      } else paintFind();
      return;

    // ----- the detail sheet -----
    case 'look-back': backLook(); return;
    case 'look-close': closeLook(); return;
  }
  if (a.startsWith('g-') && data) guideAct(guide, a, el);
  void ev;
}

function installEvents(): void {
  root.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement;
    // The detail's own tabs, answered before anything else: they are buttons
    // inside a panel full of keyword links, and they navigate nowhere.
    const dtab = target.closest<HTMLElement>('[data-dtab]');
    if (dtab) { ev.preventDefault(); showTab(dtab.dataset.dtab!); return; }
    // Every other link the Reference's sheets and tabs carry, answered as the
    // Reference answers it (refsheet.ts): the master changelog and its menu, a
    // Rules entry, a Season Rule, a keyword, a card named in the text.
    if (runSheetClick(ev, padNav)) return;
    // The Rules scope's own filter row and its Season Rules bar.
    const rulesPick = target.closest<HTMLElement>('#pad-find-body [data-rules]');
    if (rulesPick) {
      ev.preventDefault();
      find.rules = rulesPick.dataset.rules || undefined;
      paintFind();
      return;
    }
    const kwItem = target.closest<HTMLElement>('[data-kwitem]');
    if (kwItem) { ev.preventDefault(); openLook('keyword', kwItem.dataset.kwitem!); return; }
    const mis = target.closest<HTMLElement>('[data-mission]');
    if (mis && data) {
      ev.preventDefault();
      const m = data.missions.cards.find((x) => x.id === mis.dataset.mission);
      showImage(missionImageUrl(mis.dataset.mission!), m?.name ?? mis.dataset.mission!);
      return;
    }
    const bf = target.closest<HTMLElement>('[data-battlefield]');
    if (bf && data) {
      ev.preventDefault();
      const m = data.terrain.maps.find((x) => x.id === bf.dataset.battlefield);
      showImage(battlefieldCardUrl(bf.dataset.battlefield!), m?.name.en ?? bf.dataset.battlefield!);
      return;
    }
    const sec = target.closest<HTMLElement>('[data-secondary]');
    if (sec && data) {
      ev.preventDefault();
      const s = data.secondary.find((x) => x.id === sec.dataset.secondary);
      showImage(secondaryImageUrl(sec.dataset.secondary!), s?.name ?? sec.dataset.secondary!);
      return;
    }
    // The pad has no Boxes page, so a box link is a dead end here and is left
    // inert rather than opening nothing.
    if (target.closest('[data-box]')) { ev.preventDefault(); return; }
    const card = target.closest<HTMLElement>('[data-card]');
    if (card?.dataset.card) { ev.preventDefault(); openLook('card', card.dataset.card); return; }
    const el = target.closest<HTMLElement>('[data-act]');
    // A Token's box closes on any tap outside it and its strip.
    // Whichever sheet has a Token's box open: a tap outside it closes it.
    if ((sheetView.s1.tokManage || sheetView.s2.tokManage) && !target.closest('.pad-tokinfo, .pad-toks')) { sheetView.s1.tokManage = sheetView.s2.tokManage = null; render(); }
    // The Actions fold remembers its state on this phone.
    if (target.closest('.pad-acts-fold > summary')) {
      const d = target.closest<HTMLDetailsElement>('.pad-acts-fold')!;
      window.setTimeout(() => { sheetView[columnSide(d)].acts = d.open; store(ACTS_KEY, JSON.stringify({ s1: sheetView.s1.acts, s2: sheetView.s2.acts })); }, 0);
    }
    if (target.closest('.pad-fold[data-fold] > summary')) {
      const d = target.closest<HTMLDetailsElement>('.pad-fold[data-fold]')!;
      window.setTimeout(() => { folds = { ...folds, [d.dataset.fold!]: d.open }; store(FOLDS_KEY, JSON.stringify(folds)); }, 0);
    }
    if (el && !(el as HTMLButtonElement).disabled && el.getAttribute('aria-disabled') !== 'true') act(el, ev);
    // Tapping the dark around the detail closes it, as on the reference.
    else if (target.id === 'ref-detail') closeLook();
  });

  root.addEventListener('input', (ev) => {
    const el = ev.target as HTMLInputElement;
    switch (el.id) {
      case 'pad-user': form.user = el.value; return;
      case 'pad-pass': form.pass = el.value; return;
      case 'pad-ruser': form.ruser = el.value; return;
      case 'pad-rpass': form.rpass = el.value; return;
      case 'pad-code': form.code = el.value; return;
      case 'pad-join-code': form.join = el.value; return;
      case 'pad-find-q': find.q = el.value; paintFind(); return;
      case 'pad-inv-q': invSearch = el.value; paint('pad-inv-found', invFoundHtml()); return;
      // Written straight through without a redraw: this is a textarea someone
      // is typing into, and re-rendering would move the caret to the end.
      case 'pad-notes': notes = el.value; store(NOTES_KEY, notes); return;
    }
  });

  root.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && (ev.target as HTMLElement).id === 'pad-join-code') {
      (root.querySelector('[data-act="join"]') as HTMLButtonElement | null)?.click();
    }
  });

  // A HOLD on a worn Token opens its rule. Timed from pointerdown and cancelled
  // by a lift or a move, so a scroll that starts on a Token is still a scroll.
  let holdTimer: number | undefined;
  let holdAt: { x: number; y: number } | null = null;
  root.addEventListener('pointerdown', (ev) => {
    const tok = (ev.target as HTMLElement).closest<HTMLElement>('.pad-tok[data-tok]');
    // A hold on a saved unit opens it in the builder (a tap adds it).
    const saved = (ev.target as HTMLElement).closest<HTMLElement>('.pad-saved-row[data-act="preset"]');
    window.clearTimeout(holdTimer);
    if (saved) {
      holdAt = { x: ev.clientX, y: ev.clientY };
      holdTimer = window.setTimeout(() => {
        heldSaved = true;
        const preset = loadMechPresets().find((m: MechPreset) => m.id === saved.dataset.id);
        if (!preset) return;
        editing = { id: preset.id, name: preset.name, was: { ...preset.mech } };
        build = { ...preset.mech };
        buildName = preset.name;
        error = null;
        panel = 'build';
        render();
      }, 450);
      return;
    }
    if (!tok) return;
    holdAt = { x: ev.clientX, y: ev.clientY };
    holdTimer = window.setTimeout(() => {
      heldTok = true;
      // A second hold on the same Token puts its box away.
      { const w = sheetView[columnSide(tok)]; w.tokManage = w.tokManage === tok.dataset.tok ? null : tok.dataset.tok!; w.tokPick = false; }
      
      render();
    }, 450);
  });
  for (const ev of ['pointerup', 'pointercancel', 'pointermove'] as const) {
    root.addEventListener(ev, (e) => {
      if (ev === 'pointermove') {
        const pe = e as PointerEvent;
        if (pe.buttons === 0) return;
        // A finger drifts a few pixels while holding; only a real move cancels.
        if (holdAt && Math.hypot(pe.clientX - holdAt.x, pe.clientY - holdAt.y) < 10) return;
      }
      window.clearTimeout(holdTimer);
    });
  }
  root.addEventListener('contextmenu', (ev) => {
    if ((ev.target as HTMLElement).closest('.pad-tok, .pad-saved-row')) ev.preventDefault();
  });

  // The master changelog's menu and search, as on the Reference.
  document.addEventListener('focusin', runSheetFocus);
  document.addEventListener('input', runSheetInput);
  document.addEventListener('keydown', (ev) => {
    if (runSheetKey(ev)) return;
    if (ev.key !== 'Escape') return;
    const box = document.querySelector('.mis-lightbox');
    if (box) { box.remove(); return; }
    if (detail() && !detail()!.hidden) { closeLook(); return; }
    if (panel) { panel = null; render(); }
  });

  // A sideways swipe on the sheet moves along the strip, the way a player
  // flips between record sheets on the table. Mostly-horizontal and long
  // enough that a scroll never counts.
  let touch: { x: number; y: number } | null = null;
  root.addEventListener('touchstart', (ev) => {
    const t = ev.touches[0];
    touch = (ev.target as HTMLElement).closest('#pad-sheet, #pad-strip') && t ? { x: t.clientX, y: t.clientY } : null;
  }, { passive: true });
  root.addEventListener('touchend', (ev) => {
    if (!touch) return;
    const t = ev.changedTouches[0];
    const dx = t.clientX - touch.x;
    const dy = t.clientY - touch.y;
    touch = null;
    if (Math.abs(dx) < 70 || Math.abs(dy) > 45 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (panel || (detail() && !detail()!.hidden)) return;
    moveUnit(dx < 0 ? 1 : -1);
  }, { passive: true });
}

// Every network action funnels through here so the busy flag, the error line
// and the redraw are impossible to forget at a call site.
async function run(fn: () => Promise<void>): Promise<void> {
  if (busy) return;
  busy = true;
  error = null;
  render();
  try {
    await fn();
  } catch (err) {
    const e = err as ApiError;
    error = e.offline
      ? 'Cannot reach the server. Check the signal and try again.'
      : (e.issues?.length ? e.issues.join(' ') : e.message) || 'That did not work.';
  } finally {
    busy = false;
    render();
  }
}

// ---------- boot ----------

void (async () => {
  installEvents();
  // The table's one notice line: terse, as a table companion should be, and
  // its Undo is the pad's own.
  configureNotices({ host: () => document.getElementById('pad-notice'), voice: 'terse', onUndo: () => undo() });
  explainOnHold(root);
  // Rule numbers stay in the Reference (pick 4): the look sheet, Find and a
  // card's rulebook blocks keep theirs, and the rest of the page, its dialogs
  // included, reads the words.
  speakInPlace(document.body, { keep: '#ref-detail, .pad-find, .ref-mech' });
  // The collection follows the account: pulled when one appears, pushed after
  // every change. The panel and the pickers redraw when it moves.
  bindCollection(api);
  onCollection(() => { if (screen === 'table' || screen === 'collection') render(); });
  // The saved units and squads follow the account the same way.
  bindLibrary(api);
  onLibrary(() => { if (screen === 'table') render(); });
  // refresh() never throws: an unreachable server reads as signed out, which is
  // the right first screen either way. The registration mode rides beside the
  // session check: the register screen needs the answer before it draws.
  const [who, mode] = await Promise.all([api.refresh(), api.registration().catch(() => null)]);
  account = who;
  reg = mode;
  screen = account ? 'lobby' : 'signin';
  render();
  // The "new version" notice, only on the door screens: a sheet mid-game is
  // not the place to be asked to reload, and the check runs again on the way
  // back out of a game.
registerOffline();
  // Before a table only, in the front door's status line where LINK OK / LOCAL
  // sits - the landing page's form (OTTO, 2026-09-25). Nothing before a table
  // can be lost, so no Later. The door screens are redrawn whole, so render()
  // re-places it after every paint and takes it away when a table opens.
  watchForUpdates({
    when: () => screen !== 'table',
    compact: true,
    place: (notice) => document.querySelector('#pad-root:not(.table) .pad-sysline span:last-child')?.replaceWith(notice),
  });

  // The card database loads AFTER the first paint, deliberately. Signing in and
  // opening a table need none of it, and a phone on venue signal should not
  // stare at a blank screen waiting for the catalogue.
  try {
    data = await loadData();
    // The shared card renderers keep their own reference to it. No boxRow is
    // lent: the pad has no Boxes tab to open.
    useCardData(data);
    if (waitingBoard) {
      const m = view.room ? migrated(waitingBoard) : null;
      waitingBoard = null;
      if (m) table = m;
    }
  } catch {
    dataError = 'The card database could not be loaded. Check the signal and reload.';
  }
  render();
  // The same first-visit download the tabletop and the reference run: every
  // card image once, behind a progress bar with Skip, then the idle warm tops
  // up on later visits. Recorded once per browser, so a phone that already saw
  // it on another page is not asked again. After the catalogue, so the door
  // screens are usable while it runs.
  void runFirstVisitPreload().then(() => warmAllImagesWhenIdle());
})();
