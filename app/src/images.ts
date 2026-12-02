import { assetUrl, cardImageUrl, originalCardImageUrl, partImageUrl } from './data';
import type { Card } from './types';

const CARD_CACHE_MAX = 40;

const cache = new Map<string, HTMLImageElement>();
const warmed = new Set<string>();
let warmState: { total: number; done: number; running: boolean } = { total: 0, done: 0, running: false };

export function warmProgress(): { total: number; done: number; running: boolean } {
  return { ...warmState };
}

// Set by cancelWarm() so a player who skips the first-run download is not left
// pulling 37MB in the background on a connection they are paying for.
let cancelled = false;

export function cancelWarm(): void {
  cancelled = true;
}

export interface WarmTick {
  done: number;
  total: number;
  bytes: number;
}

export async function warmAllImages(
  concurrency = 6,
  onProgress?: (tick: WarmTick) => void,
): Promise<WarmTick> {
  if (warmState.running) return { ...warmProgress(), bytes: 0 };
  cancelled = false;
  warmState.running = true;
  let list: string[] = [];
  try {
    const r = await fetch(assetUrl('manifest.json'));
    if (r.ok) list = ((await r.json()) as { images?: string[] }).images ?? [];
  } catch {
    list = [];
  }
  list = list.filter((p) => !warmed.has(p) && p !== 'manifest.json');
  warmState = { total: list.length, done: 0, running: true };
  let bytes = 0;
  const tick = (): WarmTick => ({ done: warmState.done, total: warmState.total, bytes });
  onProgress?.(tick());
  if (!list.length) {
    warmState.running = false;
    return tick();
  }

  const queue = list.slice();
  const one = async (): Promise<void> => {
    const p = queue.shift();
    if (!p) return;
    try {
      const res = await fetch(assetUrl(p), { priority: 'low' } as RequestInit);
      if (res.ok) {
        // Marked only once it is really in the HTTP cache, so a cancelled run
        // does not make a later pass skip files it never fetched.
        bytes += (await res.arrayBuffer()).byteLength;
        warmed.add(p);
      }
    } catch (err) {
      void err;
    }
    warmState.done++;
    onProgress?.(tick());
  };
  const worker = async (): Promise<void> => {
    while (queue.length && !cancelled) await one();
  };
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  warmState.running = false;
  return tick();
}

interface NetInfo {
  saveData?: boolean;
  effectiveType?: string;
}

export function warmDecision(): { warm: boolean; reason: string } {
  const net = (navigator as Navigator & { connection?: NetInfo }).connection;
  if (!net) return { warm: true, reason: 'connection unknown, warming' };
  if (net.saveData) return { warm: false, reason: 'data saver is on' };
  if (net.effectiveType && /^(slow-2g|2g|3g)$/.test(net.effectiveType)) {
    return { warm: false, reason: `connection reports ${net.effectiveType}` };
  }
  return { warm: true, reason: `connection reports ${net.effectiveType ?? 'fast'}` };
}

export function warmAllImagesWhenIdle(): void {
  const decision = warmDecision();
  if (!decision.warm) {
    warmState = { total: 0, done: 0, running: false };
    return;
  }
  const start = () => {
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback;
    if (idle) idle(() => void warmAllImages());
    else setTimeout(() => void warmAllImages(), 400);
  };
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
}

export function loadCardImage(id: string): HTMLImageElement {
  const existing = cache.get(id);
  if (existing) {
    cache.delete(id);
    cache.set(id, existing);
    return existing;
  }
  const img = new Image();
  img.src = cardImageUrl(id);
  cache.set(id, img);
  while (cache.size > CARD_CACHE_MAX) {
    const oldest = cache.keys().next().value as string | undefined;
    if (oldest === undefined) break;
    const dropped = cache.get(oldest);
    cache.delete(oldest);
    if (dropped && !dropped.isConnected) dropped.removeAttribute('src');
  }
  return img;
}

export function isCardImageReady(id: string): boolean {
  const img = cache.get(id);
  return !!img && img.complete && img.naturalWidth > 0;
}

// A card with no official image shows its outline with its name in the middle,
// and nothing else (OTTO, 2026-09-28). It is drawn where the scan would be and
// never stored, so every tool that counts the scans we hold still sees the gap.
// Drones and Projectiles print on their side, so theirs lies the same way.
export interface CardPlaceholder {
  label: string;
  wide?: boolean;
  // With the card's id, a part picture stands in where we have one.
  id?: string;
}

// A cover image that fails to load takes its frame with it. That used to be an
// inline onerror on each <img>, which the pages' Content-Security-Policy now
// refuses to run, so one capturing listener does it for every image marked
// data-gone (the frame to remove) and, where the card was styled around the
// cover, data-uncover (the ancestor that loses its has-cover class). Error
// events do not bubble, hence the capture.
let fallbacksWatched = false;
export function watchImageFallbacks(): void {
  if (fallbacksWatched || typeof document === 'undefined') return;
  fallbacksWatched = true;
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.dataset.gone) return;
    if (img.dataset.uncover) img.closest(img.dataset.uncover)?.classList.remove('has-cover');
    img.closest(img.dataset.gone)?.remove();
  }, true);
}

export function printsWide(card: Pick<Card, 'category'>): boolean {
  return card.category === 'drone' || card.category === 'projectile';
}

export function cardPlaceholder(ph: CardPlaceholder, className = ''): HTMLElement {
  const el = document.createElement('div');
  el.className = ['card-ph', ph.wide ? 'wide' : '', className].filter(Boolean).join(' ');
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', `${ph.label}, no card image`);
  const part = ph.id ? partImageUrl(ph.id) : null;
  if (part) {
    el.classList.add('card-part');
    el.setAttribute('aria-label', `${ph.label}, part picture (no card image)`);
    // The publisher's picture of the part itself, with the name and a plain
    // "part picture" line under it, so nobody takes it for the printed card.
    const img = el.appendChild(document.createElement('img'));
    img.src = part;
    img.alt = '';
    el.appendChild(document.createElement('em')).textContent = 'part picture';
  }
  el.appendChild(document.createElement('span')).textContent = ph.label;
  return el;
}

// Without a placeholder a missing scan just leaves the slot empty. A cached
// image that already failed fires no second error, so that case is read off
// the element directly.
function showOrStandIn(slot: HTMLElement, img: HTMLImageElement, className: string, ph?: CardPlaceholder): void {
  const fail = () => {
    if (ph) img.replaceWith(cardPlaceholder(ph, className));
    else img.remove();
  };
  img.onerror = fail;
  slot.replaceChildren(img);
  if (img.complete && !img.naturalWidth) fail();
}

export function mountCardImage(slot: HTMLElement, id: string, className: string, ph?: CardPlaceholder): void {
  const img = loadCardImage(id);
  img.className = className;
  img.alt = '';
  ph = ph && { id, ...ph };
  showOrStandIn(slot, img, className, ph);
}

// THE CACHE HOLDS ONE ELEMENT PER ID, which is the whole point of it: the
// element IS the cache entry, so it keeps its decoded bitmap. That also means
// TWO slots showing the same card cannot both use `mountCardImage` - the second
// `replaceChildren` moves the one element out of the first slot, and the first
// silently empties. The card detail hit exactly that when a thumbnail joined
// the full scan.
//
// So a second view of an already-shown card mounts its own element. The bytes
// are already in the browser's HTTP cache, so this costs a decode and not a
// download, and it is the ONLY safe way to show one card twice at once.
export function mountCardImageCopy(slot: HTMLElement, id: string, className: string, ph?: CardPlaceholder): void {
  const img = new Image();
  img.src = cardImageUrl(id);
  img.className = className;
  img.alt = '';
  ph = ph && { id, ...ph };
  showOrStandIn(slot, img, className, ph);
}

export function preloadCardImages(ids: string[]): void {
  if (!warmDecision().warm) return;
  const queue = ids.slice(0, CARD_CACHE_MAX);
  const schedule =
    (window as unknown as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback ??
    ((cb: () => void) => setTimeout(cb, 60));
  const step = () => {
    for (let i = 0; i < 12 && queue.length; i++) loadCardImage(queue.shift()!);
    if (queue.length) schedule(step);
  };
  schedule(step);
}

// "HIDE OUTDATED BORDER" (OTTO, 2026-12-01): a card whose image a later list
// made wrong is shown framed in red with an OUTDATED band (data.ts
// cardImageUrl); the button on the card popup's Photo tab swaps the popup's
// pictures of that card for the published original, and back. One listener for
// the whole document, so the Reference, the Collection sheet and the Pad all
// get it from the same markup (refcards.ts cardDetail). The images are REPLACED,
// not re-pointed: the cached element (loadCardImage) must keep the framed copy
// for every other view of the card.
let oldToggleWatched = false;
export function watchOutdatedToggle(): void {
  if (oldToggleWatched || typeof document === 'undefined') return;
  oldToggleWatched = true;
  document.addEventListener('click', (e) => {
    const btn = (e.target as Element | null)?.closest?.<HTMLButtonElement>('[data-oldimg-toggle]');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    const id = btn.dataset.oldimgToggle!;
    const showOriginal = btn.getAttribute('aria-pressed') !== 'true';
    const root = btn.closest('.dpanel')?.parentElement ?? document;
    const from = showOriginal ? cardImageUrl(id) : originalCardImageUrl(id);
    const to = showOriginal ? originalCardImageUrl(id) : cardImageUrl(id);
    root.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
      if (img.getAttribute('src') !== from) return;
      const copy = new Image();
      copy.className = img.className;
      copy.alt = img.alt;
      copy.src = to;
      img.replaceWith(copy);
    });
    btn.setAttribute('aria-pressed', String(showOriginal));
    btn.textContent = showOriginal ? 'Show outdated border' : 'Hide outdated border';
  }, true);
}
