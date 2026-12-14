import { boardTheme, clampBoardArt, clampGridColour, DEFAULT_GRID_COLOUR, themeHasArt, themesFor } from './boards';
import { cleanLook, themeForGrids, type BoardLook } from './boardlook';
import { openColourPicker } from './colourpicker';

// The board look picker: art, its strength, and the grid. One dialog shared by
// the free table and the Match Centre, so both offer the same thing and a guest
// at a shared table can reach it (it is a display setting, not table setup).
export interface BoardLookDialogOpts {
  grids: number;
  look: BoardLook;
  // Every change, including each tick of a drag. Paint with this.
  onInput: (look: BoardLook) => void;
  // A change has landed. Keep it with this.
  onDone: (look: BoardLook) => void;
}

const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

export function openBoardLookDialog(opts: BoardLookDialogOpts): void {
  document.getElementById('board-look-dialog')?.remove();
  let look = cleanLook(opts.look);
  const dlg = document.createElement('div');
  dlg.id = 'board-look-dialog';
  dlg.innerHTML = `<div class="scn-panel">
      <button class="dlg-close" data-close title="Close">✕</button>
      <div class="inv-head"><b>Board look</b></div>
      <p class="dim">How the board looks on this device. It is yours alone: the other player keeps their own.</p>
      <div class="map-board">
        <div class="map-board-row">
          <label for="board-select">Board art</label>
          <select id="board-select">${
            themesFor(opts.grids).map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')
          }</select>
        </div>
        <div class="map-board-row">
          <label for="board-art">Board opacity</label>
          <input id="board-art" type="range" min="20" max="100" step="5">
          <span id="board-art-val" class="map-board-val"></span>
        </div>
        <div class="map-board-row">
          <label for="grid-colour">Grid colour</label>
          <button id="grid-colour" type="button" class="cp-trigger">
            <span class="cp-trigger-dot"></span><span class="cp-trigger-hex"></span>
          </button>
          <button id="grid-colour-reset" class="map-board-reset">Reset</button>
        </div>
        <div class="map-board-row">
          <label for="grid-always">Always show grid</label>
          <input id="grid-always" type="checkbox">
          <span class="map-board-hint">Draws the grid over a board that has one printed on it.</span>
        </div>
      </div>
    </div>`;

  const q = <T extends Element>(s: string): T => dlg.querySelector<T>(s)!;
  const sel = q<HTMLSelectElement>('#board-select');
  const range = q<HTMLInputElement>('#board-art');
  const val = q<HTMLSpanElement>('#board-art-val');
  const trigger = q<HTMLButtonElement>('#grid-colour');
  const dot = trigger.querySelector<HTMLElement>('.cp-trigger-dot')!;
  const hex = trigger.querySelector<HTMLElement>('.cp-trigger-hex')!;
  const always = q<HTMLInputElement>('#grid-always');

  const input = (next: Partial<BoardLook>): void => {
    look = cleanLook({ ...look, ...next });
    opts.onInput(look);
  };
  const done = (): void => opts.onDone(look);

  // The list only holds boards that fit this size, so the value shown is the
  // one actually painted (the 16x16 official board when "official" was kept).
  const showArt = (): void => {
    const has = themeHasArt(boardTheme(themeForGrids(look.theme, opts.grids)));
    range.value = String(Math.round(clampBoardArt(look.art) * 100));
    val.textContent = has ? `${range.value}%` : 'no art';
    range.disabled = !has;
    range.closest('.map-board-row')!.classList.toggle('is-off', !has);
  };
  const showColour = (): void => {
    dot.style.background = look.gridColour;
    hex.textContent = look.gridColour;
  };

  sel.value = themeForGrids(look.theme, opts.grids);
  sel.addEventListener('change', () => { input({ theme: sel.value }); showArt(); done(); });
  // 'input' and not 'change': the point of a dimmer is watching the board move.
  range.addEventListener('input', () => {
    input({ art: Number(range.value) / 100 });
    val.textContent = `${range.value}%`;
  });
  range.addEventListener('change', done);

  let closePicker: (() => void) | null = null;
  trigger.addEventListener('click', () => {
    if (closePicker) { closePicker(); closePicker = null; return; }
    closePicker = openColourPicker({
      anchor: trigger,
      value: look.gridColour,
      onInput: (h) => { input({ gridColour: clampGridColour(h) }); showColour(); },
      onDone: done,
      onClose: () => { closePicker = null; },
    });
  });
  q('#grid-colour-reset').addEventListener('click', () => {
    closePicker?.();
    input({ gridColour: DEFAULT_GRID_COLOUR });
    showColour();
    done();
  });
  always.checked = look.alwaysGrid;
  always.addEventListener('change', () => { input({ alwaysGrid: always.checked }); done(); });

  const close = (): void => { closePicker?.(); dlg.remove(); };
  dlg.addEventListener('click', (ev) => { if (ev.target === dlg) close(); });
  q('[data-close]').addEventListener('click', close);
  showArt();
  showColour();
  document.body.appendChild(dlg);
}
