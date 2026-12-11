// The DOM furniture over the canvas: toolbar with the add-photo button, yarn
// swatches and remove; a drop veil for drag & drop; paste from the clipboard.

import { PALETTES } from './knit';
import { type SearchResult, searchImages, fetchAsBlobUrl } from './search';

export interface UiCallbacks {
  /** Add image files. `at` is the drop point in client coordinates, null = centre. */
  onFiles(files: File[], at: { clientX: number; clientY: number } | null): void;
  onRemove(): void;
  onBaseColor(hex: string): void;
  onCropToggle(): void;
  onKnitToggle(): void;
  onPalette(index: number): void;
  onStitch(cols: number): void;
  onAddText(): void;
  onTextInput(value: string): void;
  onTextColor(hex: string): void;
  onTextSize(size: number): void;
  onAddImage(url: string, at: { clientX: number; clientY: number } | null): void;
  onExport(): void;
}

export interface Ui {
  setHasSelection(has: boolean): void;
  setCanSave(has: boolean): void;
  setBaseColor(hex: string): void;
  setCropMode(on: boolean): void;
  setKnitMode(on: boolean): void;
  setPalette(index: number): void;
  setTextEditor(info: { text: string; size: number; colour: string } | null): void;
  showToast(msg: string): void;
  openSearch(): void;
}

const SWATCHES = ['#b8232f', '#2a6b45', '#e6d8b8', '#d99a2b', '#2e7f74', '#7a4a7e'];

const css = `
  body { margin: 0; overflow: hidden; background: #071c14; }
  #stage {
    position: fixed;
    inset: 0;
    display: block;
    width: 100%;
    height: 100vh;
    height: 100dvh;
    touch-action: none;
  }
  .ugly-toolbar {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 10px;
    max-width: calc(100vw - 24px);
    padding: 10px 14px;
    border-radius: 16px;
    background: #0f3b2d;
    box-shadow: 0 8px 24px rgba(20, 10, 5, 0.35);
    font: 500 0.9rem/1.1 system-ui, sans-serif;
    color: #f6ecd6;
  }
  .ugly-toolbar button {
    font: inherit;
    color: inherit;
    background: transparent;
    border: 1.5px solid rgba(246, 236, 214, 0.4);
    border-radius: 10px;
    padding: 8px 12px;
    cursor: pointer;
  }
  .ugly-toolbar button:hover:not(:disabled) { border-color: #e2ab2f; color: #e2ab2f; }
  .ugly-toolbar button:disabled { opacity: 0.4; cursor: default; }
  .ugly-toolbar button[aria-pressed="true"] { border-color: #e2ab2f; color: #e2ab2f; }
  /* The big toggle: filled gold while the design shows, filled red while it
     is knitted, so it never hides among the outlined buttons. */
  .ugly-toolbar .knit-primary {
    background: #e2ab2f;
    border-color: #e2ab2f;
    color: #0f3b2d;
    font-weight: 700;
  }
  .ugly-toolbar .knit-primary:hover:not(:disabled) {
    background: #f0c14b;
    border-color: #f0c14b;
    color: #0f3b2d;
  }
  .ugly-toolbar .knit-primary[aria-pressed="true"] {
    background: #b8232f;
    border-color: #b8232f;
    color: #f6ecd6;
  }
  .ugly-toolbar .knit-primary[aria-pressed="true"]:hover:not(:disabled) {
    background: #c93a45;
    border-color: #c93a45;
    color: #f6ecd6;
  }
  .dock {
    /* Full-width and pointer-transparent: a shrink-to-fit fixed box at
       left:50% would cap the toolbar at half the viewport, even on desktop. */
    position: fixed;
    left: 0;
    right: 0;
    bottom: max(12px, env(safe-area-inset-bottom));
    z-index: 30;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    pointer-events: none;
  }
  .dock > * { pointer-events: auto; }
  .yarn-panel {
    position: fixed;
    top: 12px;
    left: 12px;
    z-index: 31;
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-width: min(320px, calc(100vw - 24px));
    padding: 12px 14px;
    border-radius: 16px;
    background: #0f3b2d;
    box-shadow: 0 8px 24px rgba(20, 10, 5, 0.35);
    font: 500 0.85rem/1.2 system-ui, sans-serif;
    color: #f6ecd6;
  }
  .yarn-panel[hidden] { display: none; }
  .yarn-title { font-weight: 700; color: #e2ab2f; }
  .yarn-preset {
    display: flex;
    align-items: center;
    gap: 10px;
    font: inherit;
    color: inherit;
    text-align: left;
    background: transparent;
    border: 1.5px solid rgba(246, 236, 214, 0.4);
    border-radius: 10px;
    padding: 7px 10px;
    cursor: pointer;
  }
  .yarn-preset:hover { border-color: #e2ab2f; }
  .yarn-preset[aria-pressed="true"] { border-color: #e2ab2f; color: #e2ab2f; }
  .yarn-preset .dots { display: flex; gap: 4px; flex: none; }
  .yarn-preset .dots i { display: block; width: 12px; height: 12px; border-radius: 50%; }
  .stitch,
  .slider { display: flex; align-items: center; gap: 8px; padding: 6px 2px 0; }
  .stitch input, .slider input { accent-color: #e2ab2f; flex: 1; }
  .text-panel {
    position: fixed;
    top: 12px;
    left: 12px;
    z-index: 31;
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-width: min(320px, calc(100vw - 24px));
    padding: 12px 14px;
    border-radius: 16px;
    background: #0f3b2d;
    box-shadow: 0 8px 24px rgba(20, 10, 5, 0.35);
    font: 500 0.85rem/1.2 system-ui, sans-serif;
    color: #f6ecd6;
  }
  .text-panel[hidden] { display: none; }
  .text-input {
    font: 600 0.95rem system-ui, sans-serif;
    color: #f6ecd6;
    background: rgba(246, 236, 214, 0.12);
    border: 1.5px solid rgba(246, 236, 214, 0.4);
    border-radius: 10px;
    padding: 8px 10px;
  }
  .text-input:focus { outline: none; border-color: #e2ab2f; }
  .text-colours { display: flex; gap: 7px; }
  .text-colours button {
    width: 24px;
    height: 24px;
    padding: 0;
    border-radius: 50%;
    border: 2px solid rgba(246, 236, 214, 0.5);
    cursor: pointer;
  }
  .text-colours button[aria-pressed="true"] {
    border-color: #e2ab2f;
    box-shadow: 0 0 0 2px #0f3b2d, 0 0 0 4px #e2ab2f;
  }
  .toast {
    position: fixed;
    left: 50%;
    bottom: 96px;
    transform: translateX(-50%);
    z-index: 45;
    background: #b8232f;
    color: #f6ecd6;
    padding: 8px 14px;
    border-radius: 10px;
    font: 600 0.85rem system-ui, sans-serif;
    box-shadow: 0 8px 24px rgba(20, 10, 5, 0.4);
  }
  .toast[hidden] { display: none; }
  .drag-ghost {
    position: fixed;
    z-index: 50;
    width: 96px;
    height: 96px;
    object-fit: cover;
    border-radius: 10px;
    pointer-events: none;
    opacity: 0.9;
    box-shadow: 0 8px 24px rgba(20, 10, 5, 0.4);
  }
  .drag-ghost[hidden] { display: none; }
  .search-card {
    position: fixed;
    top: 44px;
    right: 12px;
    z-index: 31;
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: min(320px, calc(100vw - 24px));
    max-height: calc(100dvh - 60px);
    padding: 12px 14px;
    border-radius: 16px;
    background: #0f3b2d;
    box-shadow: 0 8px 24px rgba(20, 10, 5, 0.35);
    font: 500 0.85rem/1.2 system-ui, sans-serif;
    color: #f6ecd6;
  }
  .search-card[hidden] { display: none; }
  .search-row { display: flex; gap: 6px; }
  .search-row input {
    flex: 1;
    min-width: 0;
    font: 500 0.9rem system-ui, sans-serif;
    color: #f6ecd6;
    background: rgba(246, 236, 214, 0.12);
    border: 1.5px solid rgba(246, 236, 214, 0.4);
    border-radius: 10px;
    padding: 8px 10px;
  }
  .search-row input:focus { outline: none; border-color: #e2ab2f; }
  .search-row button {
    font: inherit;
    color: inherit;
    background: transparent;
    border: 1.5px solid rgba(246, 236, 214, 0.4);
    border-radius: 10px;
    padding: 8px 12px;
    cursor: pointer;
  }
  .search-row button:hover:not(:disabled) { border-color: #e2ab2f; color: #e2ab2f; }
  .search-row button:disabled { opacity: 0.5; cursor: default; }
  .search-row .search-close {
    flex: none;
    width: 34px;
    padding: 8px 0;
    border-radius: 50%;
    font-weight: 700;
    font-size: 1rem;
    line-height: 1;
  }
  .search-bar {
    height: 6px;
    border-radius: 3px;
    background: rgba(246, 236, 214, 0.22);
    overflow: hidden;
  }
  .search-bar[hidden] { display: none; }
  .search-bar-fill {
    width: 45%;
    height: 100%;
    border-radius: 3px;
    background: linear-gradient(90deg, #e2ab2f, #f6ecd6);
    animation: search-slide 1.2s linear infinite;
  }
  @keyframes search-slide {
    0% { margin-left: -40%; }
    100% { margin-left: 100%; }
  }
  .search-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
    overflow-y: auto;
    min-height: 0;
  }
  .search-grid button {
    padding: 0;
    border: 1.5px solid rgba(246, 236, 214, 0.35);
    border-radius: 8px;
    overflow: hidden;
    cursor: grab;
    background: transparent;
  }
  .search-grid button:hover { border-color: #e2ab2f; }
  .search-grid img { display: block; width: 100%; height: 88px; object-fit: cover; }
  .search-empty,
  .search-note { font-size: 0.72rem; opacity: 0.65; }
  .search-empty[hidden] { display: none; }
  .swatches { display: flex; gap: 7px; }
  .swatches .swatch {
    width: 26px;
    height: 26px;
    padding: 0;
    border-radius: 50%;
    border: 2px solid rgba(246, 236, 214, 0.5);
  }
  .swatches .swatch[aria-pressed="true"] {
    border-color: #e2ab2f;
    box-shadow: 0 0 0 2px #0f3b2d, 0 0 0 4px #e2ab2f;
  }
  .ugly-hint { opacity: 0.65; font-size: 0.78rem; }
  @media (max-width: 760px) { .ugly-hint { display: none; } }
  .ugly-toolbar .lbl { margin-left: 6px; }
  @media (max-width: 720px) {
    /* Phones: icons only, so the toolbar stays two short rows at most. */
    .ugly-toolbar .lbl { display: none; }
    .ugly-toolbar { gap: 6px; padding: 8px 10px; }
    .ugly-toolbar button { padding: 8px 9px; }
    .swatches { gap: 5px; }
    .swatches .swatch { width: 22px; height: 22px; }
    .yarn-panel,
    .text-panel {
      left: 12px;
      right: 12px;
      width: auto;
      max-width: none;
      max-height: 46dvh;
      overflow-y: auto;
    }
    .search-card { left: 12px; right: 12px; width: auto; }
  }
  .dropveil {
    position: fixed;
    inset: 0;
    z-index: 40;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(15, 59, 45, 0.55);
  }
  .dropveil[hidden] { display: none; }
  .droptext {
    padding: 18px 26px;
    border-radius: 14px;
    background: #f6ecd6;
    color: #0f3b2d;
    font: 700 1.2rem system-ui, sans-serif;
    box-shadow: 0 10px 30px rgba(20, 10, 5, 0.4);
  }
`;

export function initUi(cb: UiCallbacks): Ui {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  const toolbar = document.createElement('div');
  toolbar.className = 'ugly-toolbar';

  // Icon + label, so narrow screens can drop the labels and keep one row.
  const tool = (icon: string, label: string): HTMLButtonElement => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('aria-label', label);
    const ic = document.createElement('span');
    ic.textContent = icon;
    const lbl = document.createElement('span');
    lbl.className = 'lbl';
    lbl.textContent = label;
    btn.append(ic, lbl);
    return btn;
  };

  const addBtn = tool('📷', 'Add photo');

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/*';
  fileInput.multiple = true;
  fileInput.hidden = true;

  const swatchWrap = document.createElement('div');
  swatchWrap.className = 'swatches';
  const swatchCaption = document.createElement('div');
  swatchCaption.className = 'yarn-title';
  swatchCaption.textContent = 'Base yarn';
  const swatchButtons: HTMLButtonElement[] = [];
  SWATCHES.forEach((colour, index) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch';
    b.style.background = colour;
    b.setAttribute('aria-label', `Yarn colour ${colour}`);
    b.setAttribute('aria-pressed', index === 0 ? 'true' : 'false');
    b.addEventListener('click', () => {
      cb.onBaseColor(colour);
      swatchButtons.forEach((other, i) => {
        other.setAttribute('aria-pressed', i === index ? 'true' : 'false');
      });
    });
    swatchWrap.appendChild(b);
    swatchButtons.push(b);
  });

  const cropBtn = tool('✂', 'Crop');
  cropBtn.setAttribute('aria-pressed', 'false');
  cropBtn.addEventListener('click', () => cb.onCropToggle());

  const knitBtn = tool('🧶', 'Knit it');
  knitBtn.classList.add('knit-primary');
  knitBtn.setAttribute('aria-pressed', 'false');
  knitBtn.addEventListener('click', () => cb.onKnitToggle());

  const textBtn = tool('Aa', 'Text');
  textBtn.addEventListener('click', () => cb.onAddText());

  const yarnBtn = tool('🎨', 'Yarn');
  yarnBtn.setAttribute('aria-pressed', 'false');

  const panel = document.createElement('div');
  panel.className = 'yarn-panel';
  panel.hidden = true;
  const panelTitle = document.createElement('div');
  panelTitle.className = 'yarn-title';
  panelTitle.textContent = 'Yarn palettes';
  panel.appendChild(panelTitle);
  panel.append(swatchCaption, swatchWrap);
  const presetButtons: HTMLButtonElement[] = [];
  PALETTES.forEach((palette, index) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'yarn-preset';
    b.setAttribute('aria-pressed', index === 0 ? 'true' : 'false');
    const dots = document.createElement('span');
    dots.className = 'dots';
    for (const colour of palette.colors) {
      const dot = document.createElement('i');
      dot.style.background = colour;
      dots.appendChild(dot);
    }
    const label = document.createElement('span');
    label.textContent = palette.name;
    b.append(dots, label);
    b.addEventListener('click', () => {
      cb.onPalette(index);
      presetButtons.forEach((other, i) => {
        other.setAttribute('aria-pressed', i === index ? 'true' : 'false');
      });
    });
    panel.appendChild(b);
    presetButtons.push(b);
  });
  const stitchLabel = document.createElement('label');
  stitchLabel.className = 'stitch';
  const stitchText = document.createElement('span');
  stitchText.textContent = 'stitches';
  const stitchInput = document.createElement('input');
  stitchInput.type = 'range';
  stitchInput.min = '40';
  stitchInput.max = '240';
  stitchInput.step = '4';
  stitchInput.value = '216';
  stitchInput.addEventListener('input', () => cb.onStitch(Number(stitchInput.value)));
  stitchLabel.append(stitchText, stitchInput);
  panel.appendChild(stitchLabel);

  const textPanel = document.createElement('div');
  textPanel.className = 'text-panel';
  textPanel.hidden = true;
  const textInput = document.createElement('input');
  textInput.className = 'text-input';
  textInput.type = 'text';
  textInput.maxLength = 40;
  textInput.placeholder = 'Write the ugly truth…';
  textInput.addEventListener('input', () => cb.onTextInput(textInput.value));
  const textColours = document.createElement('div');
  textColours.className = 'text-colours';
  const TEXT_COLOURS = ['#f6ecd6', '#e2ab2f', '#b8232f', '#1e6b3a', '#ffffff', '#1b262c'];
  const colourButtons: HTMLButtonElement[] = [];
  TEXT_COLOURS.forEach((colour) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.style.background = colour;
    b.setAttribute('aria-label', `Text colour ${colour}`);
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => cb.onTextColor(colour));
    textColours.appendChild(b);
    colourButtons.push(b);
  });
  const textSizeLabel = document.createElement('label');
  textSizeLabel.className = 'slider';
  const textSizeText = document.createElement('span');
  textSizeText.textContent = 'size';
  const textSizeInput = document.createElement('input');
  textSizeInput.type = 'range';
  textSizeInput.min = '24';
  textSizeInput.max = '140';
  textSizeInput.step = '2';
  textSizeInput.value = '64';
  textSizeInput.addEventListener('input', () => cb.onTextSize(Number(textSizeInput.value)));
  textSizeLabel.append(textSizeText, textSizeInput);
  textPanel.append(textInput, textColours, textSizeLabel);

  // --- search card: the serverless "search google" ---
  const searchBtn = tool('🔍', 'Search');
  searchBtn.setAttribute('aria-pressed', 'false');

  // Opened from the page itself (a tap on a bare sweater): the guard stops
  // the very same tap's bubble-phase close handler from shutting it again.
  let openGuard = false;
  const openSearch = (): void => {
    searchCard.hidden = false;
    searchBtn.setAttribute('aria-pressed', 'true');
    openGuard = true;
    searchInput.focus();
  };

  const searchCard = document.createElement('div');
  searchCard.className = 'search-card';
  searchCard.hidden = true;
  const searchForm = document.createElement('form');
  searchForm.className = 'search-row';
  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.placeholder = 'Search images…';
  const searchGo = document.createElement('button');
  searchGo.type = 'submit';
  searchGo.textContent = 'Search';
  const searchClose = document.createElement('button');
  searchClose.type = 'button';
  searchClose.className = 'search-close';
  searchClose.textContent = '×';
  searchClose.setAttribute('aria-label', 'Close search');
  searchForm.append(searchInput, searchGo, searchClose);
  const searchBar = document.createElement('div');
  searchBar.className = 'search-bar';
  searchBar.hidden = true;
  const searchBarFill = document.createElement('div');
  searchBarFill.className = 'search-bar-fill';
  searchBar.appendChild(searchBarFill);
  const searchGrid = document.createElement('div');
  searchGrid.className = 'search-grid';
  const searchEmpty = document.createElement('div');
  searchEmpty.className = 'search-empty';
  searchEmpty.hidden = true;
  searchEmpty.textContent = 'Nothing found — try another word.';
  const searchNote = document.createElement('div');
  searchNote.className = 'search-note';
  searchNote.textContent = 'Wikimedia Commons & Openverse; every image under its own licence.';
  searchCard.append(searchForm, searchBar, searchGrid, searchEmpty, searchNote);

  const closeSearch = (): void => {
    searchCard.hidden = true;
    searchBtn.setAttribute('aria-pressed', 'false');
  };
  searchClose.addEventListener('click', closeSearch);

  searchBtn.addEventListener('click', () => {
    searchCard.hidden = !searchCard.hidden;
    searchBtn.setAttribute('aria-pressed', searchCard.hidden ? 'false' : 'true');
    if (!searchCard.hidden) searchInput.focus();
  });

  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.hidden = true;
  let toastTimer = 0;
  const showToast = (msg: string): void => {
    toast.textContent = msg;
    toast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toast.hidden = true;
    }, 2600);
  };

  const ghost = document.createElement('img');
  ghost.className = 'drag-ghost';
  ghost.hidden = true;
  ghost.alt = '';

  const addResult = async (
    r: SearchResult,
    at: { clientX: number; clientY: number } | null,
    closeOnSuccess = false,
  ): Promise<void> => {
    const url = await fetchAsBlobUrl(r.thumb);
    if (url === null) {
      showToast('That image refuses to be knitted (no CORS).');
      return;
    }
    cb.onAddImage(url, at);
    if (closeOnSuccess) closeSearch();
  };

  const makeResultButton = (r: SearchResult): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = `${r.title} — ${r.source === 'wikimedia' ? 'Wikimedia Commons' : 'Openverse'}`;
    const img = document.createElement('img');
    img.src = r.thumb;
    img.loading = 'lazy';
    img.alt = r.title;
    img.draggable = false;
    b.appendChild(img);
    let startX = 0;
    let startY = 0;
    let dragging = false;
    b.addEventListener('pointerdown', (e) => {
      startX = e.clientX;
      startY = e.clientY;
      dragging = false;
      try {
        b.setPointerCapture(e.pointerId);
      } catch {
        // Inactive pointer.
      }
    });
    b.addEventListener('pointermove', (e) => {
      if (!dragging && Math.hypot(e.clientX - startX, e.clientY - startY) > 6) dragging = true;
      if (dragging) {
        if (ghost.getAttribute('src') !== r.thumb) ghost.src = r.thumb;
        ghost.hidden = false;
        ghost.style.left = `${e.clientX - 48}px`;
        ghost.style.top = `${e.clientY - 48}px`;
      }
    });
    b.addEventListener('pointerup', (e) => {
      ghost.hidden = true;
      if (!dragging) {
        // A plain click: the photo goes on the sweater and the card gets out
        // of the way.
        void addResult(r, null, true);
        return;
      }
      const rect = searchCard.getBoundingClientRect();
      const overCard =
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom;
      if (!overCard) void addResult(r, { clientX: e.clientX, clientY: e.clientY });
    });
    b.addEventListener('pointercancel', () => {
      ghost.hidden = true;
    });
    return b;
  };

  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = searchInput.value.trim();
    if (q === '') return;
    searchGo.disabled = true;
    searchBar.hidden = false;
    searchEmpty.hidden = true;
    searchGrid.replaceChildren();
    void searchImages(q)
      .then((results) => {
        searchGo.disabled = false;
        searchBar.hidden = true;
        for (const r of results) searchGrid.appendChild(makeResultButton(r));
        searchEmpty.hidden = results.length > 0;
      })
      .catch(() => {
        searchGo.disabled = false;
        searchBar.hidden = true;
        searchEmpty.hidden = false;
      });
  });

  const saveBtn = tool('💾', 'Save');
  saveBtn.disabled = true;
  saveBtn.addEventListener('click', () => cb.onExport());

  yarnBtn.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    yarnBtn.setAttribute('aria-pressed', panel.hidden ? 'false' : 'true');
    placeFloating();
  });

  const removeBtn = tool('🗑', 'Remove');
  removeBtn.disabled = true;
  removeBtn.addEventListener('click', () => cb.onRemove());

  const hint = document.createElement('span');
  hint.className = 'ugly-hint';
  hint.textContent = 'drag a photo onto the sweater · Ctrl+V pastes';

  toolbar.append(
    addBtn,
    cropBtn,
    knitBtn,
    textBtn,
    yarnBtn,
    searchBtn,
    saveBtn,
    removeBtn,
    hint,
  );

  const veil = document.createElement('div');
  veil.className = 'dropveil';
  veil.hidden = true;
  const veilText = document.createElement('div');
  veilText.className = 'droptext';
  veilText.textContent = 'Drop it on the sweater 🧶';
  veil.appendChild(veilText);

  const dock = document.createElement('div');
  dock.className = 'dock';
  dock.append(toolbar);
  document.body.append(dock, veil, fileInput, panel, textPanel, searchCard, toast, ghost);

  // On a phone the floating cards stack above the dock; on a desktop they
  // stack down the top-left corner. Either way one above the other, never on
  // top of each other.
  const placeFloating = (): void => {
    const narrow = window.innerWidth <= 720;
    if (narrow) {
      let bottom = dock.offsetHeight + 12;
      for (const p of [panel, textPanel]) {
        if (p.hidden) continue;
        p.style.top = 'auto';
        p.style.bottom = `${bottom}px`;
        bottom += p.offsetHeight + 8;
      }
    } else {
      let top = 12;
      for (const p of [panel, textPanel]) {
        if (p.hidden) continue;
        p.style.top = `${top}px`;
        p.style.bottom = 'auto';
        top += p.offsetHeight + 8;
      }
    }
  };
  window.addEventListener('resize', placeFloating);

  // Tapping the sweater itself closes the floating cards: outside means
  // outside, even when a card is what covers it.
  document.addEventListener('pointerdown', (e) => {
    const t = e.target;
    if (!(t instanceof HTMLElement) || t.id !== 'stage') return;
    if (openGuard) {
      openGuard = false;
      return;
    }
    let changed = false;
    if (!panel.hidden) {
      panel.hidden = true;
      yarnBtn.setAttribute('aria-pressed', 'false');
      changed = true;
    }
    if (!searchCard.hidden) {
      searchCard.hidden = true;
      searchBtn.setAttribute('aria-pressed', 'false');
      changed = true;
    }
    if (changed) placeFloating();
  });

  addBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const files = Array.from(fileInput.files ?? []);
    if (files.length > 0) cb.onFiles(files, null);
    fileInput.value = '';
  });

  // Drag & drop anywhere on the page.
  let dragDepth = 0;
  const hasFiles = (e: DragEvent): boolean =>
    e.dataTransfer !== null && Array.from(e.dataTransfer.types).includes('Files');

  window.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    veil.hidden = false;
  });
  window.addEventListener('dragover', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault(); // required for the drop to fire
  });
  window.addEventListener('dragleave', (e) => {
    if (!hasFiles(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) veil.hidden = true;
  });
  window.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    veil.hidden = true;
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length > 0) cb.onFiles(files, { clientX: e.clientX, clientY: e.clientY });
  });

  // Paste an image from the clipboard.
  window.addEventListener('paste', (e) => {
    const files: File[] = [];
    for (const item of Array.from(e.clipboardData?.items ?? [])) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f !== null) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      cb.onFiles(files, null);
    }
  });

  return {
    setHasSelection(has: boolean) {
      removeBtn.disabled = !has;
    },
    setCanSave(has: boolean) {
      saveBtn.disabled = !has;
    },
    setBaseColor(hex: string) {
      const index = SWATCHES.indexOf(hex);
      swatchButtons.forEach((b, i) => {
        b.setAttribute('aria-pressed', i === index ? 'true' : 'false');
      });
    },
    setCropMode(on: boolean) {
      cropBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    },
    setKnitMode(on: boolean) {
      knitBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      knitBtn.setAttribute('aria-label', on ? 'Knitted' : 'Knit it');
      const lbl = knitBtn.querySelector('.lbl');
      if (lbl !== null) lbl.textContent = on ? 'Knitted' : 'Knit it';
    },
    setPalette(index: number) {
      presetButtons.forEach((b, i) => {
        b.setAttribute('aria-pressed', i === index ? 'true' : 'false');
      });
    },
    setTextEditor(info: { text: string; size: number; colour: string } | null) {
      if (info === null) {
        textPanel.hidden = true;
        placeFloating();
        return;
      }
      textPanel.hidden = false;
      placeFloating();
      if (textInput.value !== info.text) textInput.value = info.text;
      if (textSizeInput.value !== String(info.size)) textSizeInput.value = String(info.size);
      colourButtons.forEach((b, i) => {
        b.setAttribute('aria-pressed', TEXT_COLOURS[i] === info.colour ? 'true' : 'false');
      });
    },
    showToast(msg: string) {
      showToast(msg);
    },
    openSearch() {
      openSearch();
    },
  };
}
