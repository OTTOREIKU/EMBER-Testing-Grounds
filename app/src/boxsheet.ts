// A BOX'S SHEET: its Cards, Sprues and Instructions tabs, and two boxes
// compared. Moved out of reference.ts (OTTO, 2026-12-02: "add the box card
// lists like we do in reference to this page so people can also view the
// contents of the box like they do in the reference app") so the Collection
// page opens the very same sheet through cardsheet.ts. The Reference and
// cardsheet.ts each mount it in their own #ref-detail and answer its clicks;
// this file only draws it and keeps the two choices the sheet carries.
// Needs reference.css on the page.
import { assetUrl, boxCoverUrl, cardName, FACTION_LABEL, isListedBox, type BoxSprues, type GameData, type SpruesBuild } from './data';
import type { Card } from './types';
import { printsWide } from './images';
import { esc } from './refcards';
import { boxPicker, compareGrid, exclusiveToggle, isExclusiveTo, sharedCount } from './boxcompare';
import { renderTiles, type Tile } from './boxtiles';

let data: GameData;
export function useBoxData(d: GameData): void {
  data = d;
}

// The Boxes tab's two doors, asked for at the table. `boxExclusive` is the
// inventory's own "Exclusive" tick: on a box's sheet it keeps only the
// cards no other listed box ships, and on the comparison it does the same to
// both columns. `cmpPair` is which two boxes are being compared.
let boxExclusive = false;
const cmpPair: [string, string] = ['', ''];

export function setBoxExclusive(on: boolean): void {
  boxExclusive = on;
}

// The pair the Compare sheet shows: [left, right]. The pickers set a side.
export function comparePair(): [string, string] {
  return cmpPair;
}

// ---------- boxes ----------

const BOX_GROUPS: { label: string; match: (c: Card) => boolean }[] = [
  { label: 'Torso', match: (c) => c.type === 'torso' },
  { label: 'Chassis', match: (c) => c.type === 'chasis' },
  { label: 'Left arm', match: (c) => c.type === 'leftHand' },
  { label: 'Right arm', match: (c) => c.type === 'rightHand' },
  { label: 'Backpack', match: (c) => c.type === 'backpack' },
  { label: 'Pilots', match: (c) => c.category === 'pilot' },
  { label: 'Drones', match: (c) => c.category === 'drone' },
  { label: 'Projectiles', match: (c) => c.category === 'projectile' },
  { label: 'Tactics', match: (c) => c.category === 'tactics_or_upgrade' },
];

// quantityPerBox 0 means the card ships with the box without being a counted
// copy: Discard Cards sit under their parent Part Card (4.17), and alternate
// modes such as White Dwarf's Cruise Mode are the same physical card. They are
// in the box, so they are listed, just never counted as extra copies.
export function boxContents(key: string): { card: Card; n: number; discardOf?: string }[] {
  return data.cards
    .map((card) => ({ card, entry: (card.containedIn ?? []).find((e) => e.box === key) }))
    .filter((x) => !!x.entry)
    .map((x) => ({ card: x.card, n: x.entry!.quantityPerBox ?? 0 }));
}

export function boxCardCount(key: string): { cards: number; pieces: number } {
  const items = boxContents(key);
  return { cards: items.length, pieces: items.reduce((s, i) => s + i.n, 0) };
}

export function boxDetail(key: string): string | null {
  const box = data.boxes.find((b) => b.key === key);
  if (!box) return null;
  const listed = data.boxes.filter(isListedBox);
  const all = boxContents(key);
  const exclusive = all.filter((i) => isExclusiveTo(data.cards, listed, i.card.id, key));
  const sp = data.sprues[key];
  const cf = sp?.crowdfunding;
  // Backer parts ship in no retail box, so they never join the list: they have
  // a collapsed section of their own at the bottom (cfSection).
  const backer = cf
    ? Object.entries(cf.cards).flatMap(([id, n]) => {
        const card = data.byId.get(id);
        return card ? [{ card, n }] : [];
      })
    : [];
  const items: { card: Card; n: number; discardOf?: string }[] = all;
  // The Exclusive tick dims rather than hides, as on the Sprues tab (OTTO,
  // 2026-11-03): what else the box holds is still worth seeing.
  const exclIds = new Set(exclusive.map((i) => i.card.id));
  const exclLook = (id: string): '' | 'excl' | 'dim' => (!boxExclusive ? '' : exclIds.has(id) ? 'excl' : 'dim');
  const { cards, pieces } = boxCardCount(key);
  const used = new Set<string>();
  const groups = BOX_GROUPS.map((g) => {
    const hit = items.filter((i) => !used.has(i.card.id) && g.match(i.card));
    hit.forEach((i) => used.add(i.card.id));
    return { label: g.label, hit: hit.sort((a, b) => cardName(a.card).localeCompare(cardName(b.card))) };
  }).filter((g) => g.hit.length);
  const rest = items.filter((i) => !used.has(i.card.id));
  if (rest.length) groups.push({ label: 'Other', hit: rest });

  // A Discard Card is the same Part after its hand-held kit is dropped, and it
  // ships under that Part (rulebook 1.x/5.x). Listed as a sibling it reads as a
  // second, unrelated weapon - which is exactly how it read to OTTO - so it
  // rides behind its parent's tile instead, with a button to flip it forward.
  const discardName = (n: string): string | null => {
    const m = /^(.*?)\s*[（(]\s*D\s*[)）]\s*[）)]?\s*$/.exec(n);
    return m ? m[1].trim() : null;
  };
  for (const g of groups) {
    const out: typeof g.hit = [];
    const taken = new Set<string>();
    for (const i of g.hit) {
      if (taken.has(i.card.id)) continue;
      out.push(i);
      taken.add(i.card.id);
      // Pull this card's discard face up directly beneath it, wherever the
      // alphabet had put it.
      const mine = cardName(i.card).trim().toLowerCase();
      for (const j of g.hit) {
        if (taken.has(j.card.id)) continue;
        const base = discardName(cardName(j.card));
        if (base && base.toLowerCase() === mine) {
          out.push({ ...j, discardOf: i.card.id });
          taken.add(j.card.id);
        }
      }
    }
    g.hit = out;
  }

  const facs = (box.faction ?? [])
    .map((f) => `<span class="tag" data-fac="${esc(f)}">${esc(FACTION_LABEL[f] ?? f)}</span>`)
    .join('');
  // Only alternate MODES are still counted as "same card"; a discard face is
  // now shown as part of its parent's row rather than tallied as a curiosity.
  const kids = new Set(groups.flatMap((g) => g.hit.filter((i) => i.discardOf).map((i) => i.card.id)));
  const sameCard = items.filter((i) => !i.n && !kids.has(i.card.id)).length;
  // One tile per card (boxtiles.ts), its discard face riding on it.
  const cardTiles = (): Tile[] =>
    groups.flatMap((g) =>
      g.hit
        .filter((i) => !i.discardOf)
        .map((i) => {
          const discard = g.hit.find((j) => j.discardOf === i.card.id)?.card.id;
          const look = exclLook(i.card.id);
          return {
          card: i.card.id,
          name: cardName(i.card),
          n: i.n,
          faction: data.factionOf(i.card) ?? '',
          slot: g.label,
          wide: printsWide(i.card),
          discard,
          mode: !i.n,
          look: look === 'dim' && discard && exclIds.has(discard) ? 'excl' : look,
        };
        }),
    );
  const shown = groups.length ? renderTiles(cardTiles(), box.faction ?? []) : '';
  // The backer parts' own section (OTTO, 2026-11-04: no Backer tag in there,
  // the section's heading already says what they are).
  const backerTiles = (): Tile[] =>
    backer
      .filter((b) => !discardName(cardName(b.card)))
      .map((b) => ({
        card: b.card.id,
        name: cardName(b.card),
        n: b.n,
        faction: data.factionOf(b.card) ?? '',
        slot: BOX_GROUPS.find((g) => g.match(b.card))?.label ?? 'Other',
        wide: printsWide(b.card),
        discard: backer.find((j) => discardName(cardName(j.card))?.toLowerCase() === cardName(b.card).trim().toLowerCase())?.card.id,
      }));
  const backerSection = cf
    ? cfSection(
        sp!,
        renderTiles(backerTiles(), []),
      )
    : '';
  const cardsPanel = `<div class="ref-box-tools">
      ${boxTools(sp, 'cards', `${exclusive.length} of ${all.length}`)}
      ${isListedBox(box) ? `<button class="inv-cmp-btn" data-compare="${esc(box.key)}">Compare with another box</button>` : ''}
    </div>
    ${shown || '<p class="ref-note">No cards in the data list this box.</p>'}${
      boxExclusive && !exclusive.length ? '<p class="ref-note">Every card in this box also ships in another box.</p>' : ''
    }${backerSection}`;
  return `<h2>${esc(box.name.en || box.name.zh || box.key)}</h2>
    <p class="ref-meta">${esc(
      `${cards} card${cards === 1 ? '' : 's'} · ${pieces} copies${sameCard ? ` · ${sameCard} alternate face${sameCard === 1 ? '' : 's'}` : ''}`,
    )}</p>
    ${facs ? `<div class="ref-kwlinks">${facs}</div>` : ''}
    ${
      box.released === false
        ? '<p class="ref-note ref-unsold">No shop has been seen selling this box, so its cards are listed here but cannot be bought yet.</p>'
        : ''
    }
    ${box.hasImage ? `<div class="box-cover"><img src="${boxCoverUrl(box.id)}" alt="" loading="lazy" data-gone=".box-cover"></div>` : ''}
    <div class="dtabs" role="tablist">
      <button data-dtab="cards" class="on" role="tab" aria-selected="true">Cards</button>
      <button data-dtab="sprues" role="tab" aria-selected="false">Sprues</button>
      <button data-dtab="pdfs" role="tab" aria-selected="false">Instructions</button>
    </div>
    <div class="dpanel" data-dpanel="cards">${cardsPanel}</div>
    <div class="dpanel" data-dpanel="sprues" hidden>${spruesPanel(sp, key)}</div>
    <div class="dpanel" data-dpanel="pdfs" hidden>${pdfsPanel(sp)}</div>`;
}

// ---------- the Sprues and Instructions tabs ----------
//
// From box_sprues.json, read off the assembly PDFs. The Cards tab answers
// "what cards come in this box"; the Sprues tab answers the builder's question,
// "what can I make from this plastic, and where do I have to choose".

// A box's 2019 backer-only parts (box_sprues.json `crowdfunding`) sit in a
// collapsed section at the bottom of each tab, never mixed into the retail box
// (OTTO picked this of four mockups, 2026-11-04). The chip in the tools row
// says they are there and opens the section.
function cfChip(sp: BoxSprues | undefined): string {
  const cf = sp?.crowdfunding;
  return cf ? `<button type="button" class="bs-cf-chip" data-cfchip title="${esc(cf.note)}">+${cf.builds.length} backer parts</button>` : '';
}

function cfSection(sp: BoxSprues, body: string): string {
  return `<details class="bs-cf-sec"><summary>Crowdfunding (2019 backers) <span class="fc-n">${sp.crowdfunding!.builds.length} parts</span></summary>
    <p class="ref-note">${esc(sp.crowdfunding!.note)}</p>${body}</details>`;
}

// The tools row a tab opens with: the Exclusive tick and its count where the
// tab has one, then the backer chip.
function boxTools(sp: BoxSprues | undefined, tab: string, counter = ''): string {
  const excl = tab !== 'pdfs';
  return `${excl ? exclusiveToggle(tab === 'cards' ? 'ref-box-excl' : 'ref-box-excl-sprues', boxExclusive) : ''}${
    counter ? `<span class="fc-n">${esc(counter)}</span>` : ''
  }${cfChip(sp)}`;
}

const BUILD_GROUPS: { slot: string; label: string }[] = [
  { slot: 'torso', label: 'Torso' },
  { slot: 'chassis', label: 'Chassis' },
  { slot: 'leftArm', label: 'Left arm' },
  { slot: 'rightArm', label: 'Right arm' },
  { slot: 'backpack', label: 'Backpack' },
  { slot: 'drone', label: 'Drones' },
  { slot: 'projectile', label: 'Projectiles' },
];

function spruesPanel(sp: BoxSprues | undefined, key: string): string {
  if (!sp) return "<p class=\"ref-note\">This box's sprues have not been catalogued yet.</p>";
  const byCode = new Map(sp.builds.map((b) => [b.code, b]));
  const listed = data.boxes.filter(isListedBox);
  // The Exclusive tick here dims rather than hides: the list is what the
  // plastic builds, and a build is still on the sprue whether or not another
  // box ships its card too.
  const look = (card: string | null): Tile['look'] =>
    !boxExclusive ? '' : card && isExclusiveTo(data.cards, listed, card, key) ? 'excl' : 'dim';
  const boxFac = data.boxes.find((b) => b.key === key)?.faction ?? [];
  const slotLabel = (slot: string): string => BUILD_GROUPS.find((g) => g.slot === slot)?.label ?? 'Other';
  // A Part's discard face rides on its tile here too, so the flip button works
  // on this tab as on Cards: the box's own "(D)" card named after the Part.
  const inBox = [...boxContents(key).map((i) => i.card), ...Object.keys(sp.crowdfunding?.cards ?? {}).flatMap((id) => data.byId.get(id) ?? [])];
  const discardFor = (card: Card): string | undefined => {
    const nm = cardName(card).trim().toLowerCase();
    return inBox.find((c) => /^(.*?)\s*[（(]\s*D\s*[)）]\s*[）)]?\s*$/.exec(cardName(c))?.[1].trim().toLowerCase() === nm)?.id;
  };
  const buildTile = (b: SpruesBuild): Tile => {
    const card = b.card ? data.byId.get(b.card) : undefined;
    return {
      discard: card && discardFor(card),
      card: b.card,
      code: b.code,
      name: card ? cardName(card) : `${b.code} ${b.name}`,
      n: b.count,
      faction: (card && data.factionOf(card)) || boxFac[0] || '',
      slot: slotLabel(b.slot),
      wide: !!card && printsWide(card),
      extra: !!b.extra,
      look: look(b.card),
    };
  };
  // A build's count is what you always get; an either/or is ONE unit of its
  // own, counted once, so a slot's total is how many models you actually end up
  // with (OTTO, 2026-10-30: the shared pieces were being counted under both).
  const spTiles = (): Tile[] => [
    ...sp.builds.filter((b) => b.count !== 0).map(buildTile),
    ...sp.choices
      .filter((c) => c.pick === 1 && byCode.has(c.of[0]))
      .map((c) => {
        const or = c.of.map((code) => buildTile(byCode.get(code)!));
        return { ...or[0], card: null, n: c.count ?? 1, or };
      }),
  ];
  const shown = renderTiles(spTiles(), boxFac, true);

  const came = sp.cameWith
    ? `<p class="ref-note bs-came">Came with: ${Object.entries(sp.cameWith)
        .map(([k, v]) => {
          const b = data.boxes.find((x) => x.key === k);
          return `<a class="kw-link" data-box="${esc(k)}">${esc(b?.name.en || k)}</a> (${esc(v)})`;
        })
        .join(', ')}</p>`
    : '';

  const side = sp.sideNote ? `<p class="ref-note bs-came">${esc(sp.sideNote)}</p>` : '';
  const tools = `<div class="ref-box-tools">${boxTools(sp, 'sprues')}</div>`;
  const section = sp.crowdfunding
    ? cfSection(
        sp,
        renderTiles(sp.crowdfunding.builds.map(buildTile), []),
      )
    : '';
  return `${tools}${side}${came}${shown}${section}`;
}

function pdfsPanel(sp: BoxSprues | undefined): string {
  const cfPdfs = sp?.crowdfunding?.pdfs ?? [];
  const pdfs = sp?.pdfs ?? [];
  // A bare path is a file of ours under assets/ (assets/instructions/*.pdf).
  const href = (url: string): string => (/^https?:\/\//.test(url) ? url : assetUrl(url));
  const pdfList = (list: typeof pdfs): string =>
    `<ul class="box-parts ui-list bs-pdfs">${list
        .map(
          (p) => `<li class="${p.url ? '' : 'bs-nocard'}">
          <span class="bp-name">${p.url ? `<a class="kw-link" href="${esc(href(p.url))}" target="_blank" rel="noopener">${esc(p.label)}</a>` : esc(p.label)}</span>
          <span class="bp-slot">${p.url ? '<span class="tag">PDF</span>' : '<span class="tag bp-tag">not attached yet</span>'}</span></li>`,
        )
        .join('')}</ul>`;
  const files = pdfs.length ? pdfList(pdfs) : '<p class="ref-note">No assembly instructions attached to this box yet.</p>';
  const section = cfPdfs.length ? cfSection(sp!, pdfList(cfPdfs)) : '';
  // Hidden for now: OTTO wants to rework the misprint notes later (2026-11-03).
  // The data stays in box_sprues.json; flip this back on to show them.
  const SHOW_MISPRINTS = false;
  const mis = SHOW_MISPRINTS && sp?.misprints.length
    ? `<h3 class="ref-sub">Known misprints <span class="fc-n">${sp.misprints.length}</span></h3>
      <ul class="bs-mis">${sp.misprints.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>`
    : '';
  const tools = sp?.crowdfunding ? `<div class="ref-box-tools">${boxTools(sp, 'pdfs')}</div>` : '';
  return `${tools}${files}${section}${mis}`;
}

// Two boxes against each other, on a sheet of its own: the inventory's
// comparison, drawn by the same code, with each row opening the card.
export function compareDetail(key: string): string | null {
  const pool = data.boxes.filter(isListedBox).sort((a, b) => a.id - b.id);
  if (pool.length < 2) return null;
  const [a, b] = key.split('|');
  cmpPair[0] = pool.some((x) => x.key === a) ? a : pool[0].key;
  cmpPair[1] = pool.some((x) => x.key === b) && b !== cmpPair[0] ? b : (pool.find((x) => x.key !== cmpPair[0])?.key ?? '');
  const shared = sharedCount(data.cards, pool, cmpPair[0], cmpPair[1]);
  return `<div class="ref-compare">
    <h2>Compare boxes</h2>
    <p class="ref-meta">${shared} card${shared === 1 ? '' : 's'} in both</p>
    ${exclusiveToggle('ref-cmp-excl', boxExclusive, 'inv-cmp-filter')}
    ${compareGrid(data.cards, pool, cmpPair, boxExclusive, {
      picker: (side) => boxPicker(pool, side, cmpPair[side]),
      rowAttr: (id) => `data-card="${esc(id)}"`,
    })}
  </div>`;
}
