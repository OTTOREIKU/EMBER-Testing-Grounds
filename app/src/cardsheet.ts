// THE REFERENCE'S CARD SHEET, for a page that is neither the Reference nor the
// pad (OTTO, 2026-11-11: "tie in our card database from the reference ... so
// you can see the most up to date data on the card like we use on the
// reference app. This way we are slowly tying all of the apps together").
//
// The markup is the Reference's #ref-detail, the cards and keywords are drawn
// by refcards.ts and the links behave as refsheet.ts makes them behave, so a
// card read here IS the card on the Reference: the same rules text, keywords,
// changelog and photo. This file only keeps the stack of what is open (Back
// returns from a keyword to the card it was opened from) and mounts the sheet.
// The pad does the same with its own copy of these few lines; it can move onto
// this one when it is next touched. Needs reference.css on the page.
//
// A box's sheet opens here too (boxsheet.ts, OTTO, 2026-12-02: the Collection's
// Boxes tab shows "the contents of the box like they do in the reference app"),
// answered as the Reference answers it: its Exclusive tick and the Compare
// pickers redraw it in place, a card tile opens the card, a box link the box.
import type { GameData } from './data';
import { fillPortraits, sheetHtml, sheetLabel, useCardData } from './refcards';
import {
  applyChangelogFilter, decorateSheetHead, drawsAdvanced, holdDetailHeight, noteSheetLeft, revealLog,
  runSheetClick, runSheetFocus, runSheetInput, runSheetKey, showDetailTab, type SheetKind, type SheetNav,
} from './refsheet';
import { mountCardImage, mountCardImageCopy } from './images';
import { boxDetail, comparePair, compareDetail, setBoxExclusive, useBoxData } from './boxsheet';
import { handleTileTap, watchTileImages } from './boxtiles';

type Kind = SheetKind | 'box' | 'compare';
type Look = { kind: Kind; key: string; tab?: string; scroll?: number; log?: boolean; advanced?: boolean };
let looks: Look[] = [];
let ready = false;

const sheet = (): HTMLElement | null => document.getElementById('ref-detail');
const content = (): HTMLElement | null => document.getElementById('ref-detail-content');
const scroller = (): HTMLElement | null => sheet()?.querySelector<HTMLElement>('.ref-detail-inner') ?? null;

// This file's own sheets first; the ones the pad opens too come from refcards.ts.
function viewHtml(v: Look): string | null {
  if (v.kind === 'box') return boxDetail(v.key);
  if (v.kind === 'compare') return compareDetail(v.key);
  return sheetHtml(v.kind, v.key, { advanced: drawsAdvanced(v) });
}

function label(v: Look): string {
  if (v.kind === 'box') return dataRef?.boxes.find((b) => b.key === v.key)?.name.en || v.key;
  if (v.kind === 'compare') return 'Compare boxes';
  return sheetLabel(v.kind, v.key);
}

// Redraws the open sheet in place, on the tab it was showing: the Exclusive
// tick and the Compare pickers change what the same sheet shows.
function repaint(): void {
  const top = looks[looks.length - 1];
  if (!top || sheet()?.hidden !== false) return;
  const html = viewHtml(top);
  if (html === null) return;
  const sc = scroller();
  const at = sc?.scrollTop ?? 0;
  const tab = content()?.querySelector<HTMLElement>('[data-dtab].on')?.dataset.dtab;
  paint(html, at);
  const c = content();
  if (tab && c) { showDetailTab(c, tab); if (sc) sc.scrollTop = at; }
}

let dataRef: GameData | null = null;

const nav: SheetNav = {
  open: (kind, key, opts) => { open(kind, key, opts); },
  top: () => (sheet()?.hidden === false ? looks[looks.length - 1] : undefined),
  retarget: (key) => {
    const top = looks[looks.length - 1];
    if (!top) return;
    top.key = key;
    const html = viewHtml(top);
    if (html !== null) paint(html, 0);
  },
};

function mount(): void {
  if (ready) return;
  ready = true;
  const el = document.createElement('div');
  el.id = 'ref-detail';
  el.hidden = true;
  el.innerHTML = `<div class="ref-detail-inner">
      <div class="ref-detail-tools">
        <button id="ref-detail-back" data-sheet="back" title="Back" hidden>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5" /><path d="m12 19-7-7 7-7" /></svg>
        </button>
        <button id="ref-detail-close" data-sheet="close" title="Close">✕</button>
      </div>
      <div id="ref-detail-content"></div>
    </div>`;
  document.body.appendChild(el);
  el.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (t === el) return close();
    const own = t.closest<HTMLElement>('[data-sheet]');
    if (own) return own.dataset.sheet === 'back' ? back() : close();
    const dtab = t.closest<HTMLElement>('[data-dtab]');
    if (dtab) {
      ev.preventDefault();
      const top = looks[looks.length - 1];
      if (top) top.tab = dtab.dataset.dtab!;
      const c = content();
      if (c) showDetailTab(c, dtab.dataset.dtab!);
      return;
    }
    if (runSheetClick(ev, nav)) return;
    // The box sheet's own links, in the Reference's order (reference.ts).
    const cmp = t.closest<HTMLElement>('[data-compare]');
    if (cmp) {
      ev.preventDefault();
      const pair = comparePair();
      const left = cmp.dataset.compare || pair[0];
      open('compare', `${left}|${pair[1] !== left ? pair[1] : pair[0]}`);
      return;
    }
    if (handleTileTap(t)) { ev.preventDefault(); return; }
    if (t.closest('[data-cfchip]')) {
      const sec = t.closest('.dpanel')?.querySelector<HTMLDetailsElement>('.bs-cf-sec');
      if (sec) { sec.open = true; sec.scrollIntoView({ block: 'nearest' }); }
      return;
    }
    const box = t.closest<HTMLElement>('[data-box]');
    if (box) { ev.preventDefault(); open('box', box.dataset.box!); return; }
    const card = t.closest<HTMLElement>('[data-card]');
    if (card) open('card', card.dataset.card!);
  });
  el.addEventListener('change', (ev) => {
    const f = ev.target as HTMLElement;
    if (f.id.startsWith('ref-box-excl') || f.id === 'ref-cmp-excl') {
      setBoxExclusive((f as HTMLInputElement).checked);
      repaint();
      return;
    }
    if (f.classList.contains('inv-cmp-pick')) {
      const sel = f as HTMLSelectElement;
      comparePair()[Number(sel.dataset.side) as 0 | 1] = sel.value;
      const top = looks[looks.length - 1];
      if (top?.kind === 'compare') { top.key = comparePair().join('|'); repaint(); }
    }
  });
  el.addEventListener('input', runSheetInput);
  el.addEventListener('focusin', runSheetFocus);
  document.addEventListener('keydown', (ev) => {
    if (sheet()?.hidden !== false) return;
    if (runSheetKey(ev)) return;
    if (ev.key === 'Escape') { ev.stopPropagation(); close(); }
  }, true);
}

function paint(html: string, scrollTop: number): void {
  const s = sheet();
  const c = content();
  if (!s || !c) return;
  c.innerHTML = html;
  decorateSheetHead(c);
  c.querySelectorAll<HTMLElement>('[data-img]').forEach((slot) => {
    const isThumb = !!slot.closest('.dthumb');
    (isThumb ? mountCardImageCopy : mountCardImage)(slot, slot.dataset.img!, isThumb ? 'dthumb-img' : 'ref-cardimg', {
      label: slot.dataset.imgLabel ?? '',
      wide: slot.dataset.imgWide === '1',
    });
  });
  fillPortraits(c, false);
  if (c.querySelector('.cl-list')) applyChangelogFilter(c);
  s.hidden = false;
  const sc = scroller();
  if (sc) sc.scrollTop = scrollTop;
  c.style.removeProperty('--dpanel-h');
  delete c.dataset.panelMax;
  holdDetailHeight(c);
  const b = document.getElementById('ref-detail-back') as HTMLButtonElement | null;
  const prev = looks.length >= 2 ? looks[looks.length - 2] : null;
  if (b) {
    b.hidden = !prev;
    const name = prev ? `Back to ${label(prev)}` : 'Back';
    b.title = name;
    b.setAttribute('aria-label', name);
  }
}

function open(kind: Kind, key: string, opts: { log?: boolean } = {}): boolean {
  const v: Look = { kind, key, ...(opts.log ? { log: true } : {}) };
  const html = viewHtml(v);
  if (html === null) return false;
  const s = sheet();
  if (!s) return false;
  if (s.hidden) looks = [];
  else {
    const top = looks[looks.length - 1];
    if (top && top.kind === kind && top.key === key) return true;
    const under = looks[looks.length - 2];
    if (under && under.kind === kind && under.key === key) { back(); return true; }
    if (top) {
      top.scroll = scroller()?.scrollTop ?? 0;
      noteSheetLeft(top);
    }
  }
  looks.push(v);
  paint(html, 0);
  if (v.log) revealLog();
  return true;
}

function back(): void {
  if (looks.length < 2) return close();
  looks.pop();
  const prev = looks[looks.length - 1];
  const html = viewHtml(prev);
  if (html === null) return close();
  paint(html, prev.scroll ?? 0);
  if (prev.tab) { const c = content(); if (c) showDetailTab(c, prev.tab); }
}

function close(): void {
  const s = sheet();
  if (s) s.hidden = true;
  looks = [];
}

// Called once the page's data has loaded; refcards draws from it.
export function useSheetData(d: GameData): void {
  useCardData(d);
  useBoxData(d);
  dataRef = d;
  watchTileImages();
  mount();
}

// Opens a card's sheet, as tapping it on the Reference does. False when the
// card is not in the database (the page then shows its picture instead).
export function openCardSheet(id: string): boolean {
  mount();
  return open('card', id);
}

// Opens a box's sheet (Cards, Sprues, Instructions), as tapping a box on the
// Reference's Boxes tab does. False when the box is not in the data.
export function openBoxSheet(key: string): boolean {
  mount();
  return open('box', key);
}
