// The DOM furniture over the canvas: toolbar with the add-photo button, yarn
// swatches and remove; a drop veil for drag & drop; paste from the clipboard.

import { PALETTES } from './knit';

export interface UiCallbacks {
  /** Add image files. `at` is the drop point in client coordinates, null = centre. */
  onFiles(files: File[], at: { clientX: number; clientY: number } | null): void;
  onRemove(): void;
  onBaseColor(hex: string): void;
  onCropToggle(): void;
  onKnitToggle(): void;
  onPalette(index: number): void;
  onStitch(cols: number): void;
}

export interface Ui {
  setHasSelection(has: boolean): void;
  setBaseColor(hex: string): void;
  setCropMode(on: boolean): void;
  setKnitMode(on: boolean): void;
  setPalette(index: number): void;
}

const SWATCHES = ['#b8232f', '#2a6b45', '#e6d8b8', '#d99a2b', '#2e7f74', '#7a4a7e'];

const css = `
  body { margin: 0; overflow: hidden; background: #f7efe1; }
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
    max-width: 100%;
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
  .dock {
    position: fixed;
    left: 50%;
    bottom: max(12px, env(safe-area-inset-bottom));
    transform: translateX(-50%);
    z-index: 30;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    max-width: calc(100vw - 24px);
  }
  .yarn-panel {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-width: 100%;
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
  .stitch { display: flex; align-items: center; gap: 8px; padding: 6px 2px 0; }
  .stitch input { accent-color: #e2ab2f; flex: 1; }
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

  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.textContent = '📷 Add photo';

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/*';
  fileInput.multiple = true;
  fileInput.hidden = true;

  const swatchWrap = document.createElement('div');
  swatchWrap.className = 'swatches';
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

  const cropBtn = document.createElement('button');
  cropBtn.type = 'button';
  cropBtn.textContent = '✂ Crop';
  cropBtn.disabled = true;
  cropBtn.setAttribute('aria-pressed', 'false');
  cropBtn.addEventListener('click', () => cb.onCropToggle());

  const knitBtn = document.createElement('button');
  knitBtn.type = 'button';
  knitBtn.textContent = '🧶 Knit it';
  knitBtn.setAttribute('aria-pressed', 'false');
  knitBtn.addEventListener('click', () => cb.onKnitToggle());

  const yarnBtn = document.createElement('button');
  yarnBtn.type = 'button';
  yarnBtn.textContent = '🎨 Yarn';
  yarnBtn.setAttribute('aria-pressed', 'false');

  const panel = document.createElement('div');
  panel.className = 'yarn-panel';
  panel.hidden = true;
  const panelTitle = document.createElement('div');
  panelTitle.className = 'yarn-title';
  panelTitle.textContent = 'Yarn palettes';
  panel.appendChild(panelTitle);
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
  stitchInput.max = '120';
  stitchInput.step = '4';
  stitchInput.value = '64';
  stitchInput.addEventListener('input', () => cb.onStitch(Number(stitchInput.value)));
  stitchLabel.append(stitchText, stitchInput);
  panel.appendChild(stitchLabel);

  yarnBtn.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    yarnBtn.setAttribute('aria-pressed', panel.hidden ? 'false' : 'true');
  });

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.textContent = '🗑 Remove';
  removeBtn.disabled = true;
  removeBtn.addEventListener('click', () => cb.onRemove());

  const hint = document.createElement('span');
  hint.className = 'ugly-hint';
  hint.textContent = 'drag a photo onto the sweater · Ctrl+V pastes';

  toolbar.append(addBtn, swatchWrap, cropBtn, knitBtn, yarnBtn, removeBtn, hint);

  const veil = document.createElement('div');
  veil.className = 'dropveil';
  veil.hidden = true;
  const veilText = document.createElement('div');
  veilText.className = 'droptext';
  veilText.textContent = 'Drop it on the sweater 🧶';
  veil.appendChild(veilText);

  const dock = document.createElement('div');
  dock.className = 'dock';
  dock.append(panel, toolbar);
  document.body.append(dock, veil, fileInput);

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
      cropBtn.disabled = !has;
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
      knitBtn.textContent = on ? '🧶 Knitted' : '🧶 Knit it';
    },
    setPalette(index: number) {
      presetButtons.forEach((b, i) => {
        b.setAttribute('aria-pressed', i === index ? 'true' : 'false');
      });
    },
  };
}
