// The way back from My Collection to the app that opened it (OTTO, 2026-12-02:
// "when we are in PAD and hit my collection it takes us to the old collection
// page ... It should have some sort of back/return popup however so the user
// can get back to their pad landing rather than go all the way back to the
// main landing page again").
//
// The Pad opens the page as /collection/?from=pad. The address keeps the
// marker (a reload keeps the way back), and only the places listed here are
// honoured, so a hand-made ?from= cannot point the link anywhere else.
import './returnto.css';

export interface ReturnTo {
  key: string;
  href: string;   // where the back link goes, relative to /collection/
  chip: string;   // the header's home chip ("‹ PAD")
  bar: string;    // the return bar's words
}

const PLACES: Record<string, ReturnTo> = {
  pad: { key: 'pad', href: '../pad/', chip: 'PAD', bar: 'Back to the Pad' },
};

export function returnTo(search: string): ReturnTo | null {
  const k = new URLSearchParams(search).get('from');
  return k && Object.prototype.hasOwnProperty.call(PLACES, k) ? PLACES[k] : null;
}

// The header's home chip: home to the main landing, or back to the app the
// player came from.
export function homeChipHtml(r: ReturnTo | null): string {
  return r
    ? `<a class="ui-home" href="${r.href}" data-return="${r.key}"><b>‹</b>${r.chip}</a>`
    : '<a class="ui-home" href="../"><b>‹</b>EMBER</a>';
}

// The return bar over the page: always the first thing on it, on every tab and
// on the phone's open-squad screen too.
export function returnBarHtml(r: ReturnTo): string {
  return `<a class="cl-return" href="${r.href}" data-return="${r.key}"><b>‹</b><span>${r.bar}</span><em>You opened My Collection from the ${r.chip === 'PAD' ? 'Pad' : r.chip}</em></a>`;
}

// Puts the bar in front of the page's root once. The page re-renders inside
// its root, so the bar is never redrawn or lost.
export function mountReturnBar(root: HTMLElement, r: ReturnTo | null): void {
  if (!r || root.ownerDocument.querySelector('.cl-return')) return;
  root.insertAdjacentHTML('beforebegin', returnBarHtml(r));
}
