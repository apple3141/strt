// Mandelbrot: gemeinsame Logik für Browser und Tests.
//
// Die eigentliche Rechenarbeit macht mandelbrot.wasm (Quelltext: mandelbrot.wat).
// Zum Vergleich gibt es hier denselben Algorithmus noch einmal in JavaScript.
(function (root) {
  'use strict';

  // Versionskennung von mandelbrot.wasm (erste 10 Zeichen des SHA-256), damit
  // Browser nach einer Änderung nicht die alte Datei aus dem Cache nehmen.
  const WASM_VERSION = '04ef40cde3';

  // Speicheraufteilung, wie in mandelbrot.wat festgelegt.
  const PALETTE_SIZE = 2048;
  const IMAGE_OFFSET = PALETTE_SIZE * 4;
  const PAGE_SIZE = 65536;

  // Startansicht: die ganze Menge, Realteil -2.5 … 1, Imaginärteil -1.25 … 1.25.
  const HOME = { cx: -0.75, cy: 0, width: 3.5, height: 2.5 };

  // Farbverlauf: Stützstellen (Position 0…1, R, G, B), zyklisch.
  const GRADIENT = [
    [0.0, 0, 7, 100],
    [0.16, 32, 107, 203],
    [0.42, 237, 255, 255],
    [0.6425, 255, 170, 0],
    [0.8575, 0, 2, 0],
    [1.0, 0, 7, 100],
  ];

  // Palette als Uint32-Werte im Speicherformat RGBA (little-endian: 0xAABBGGRR).
  function makePalette() {
    const palette = new Uint32Array(PALETTE_SIZE);
    for (let i = 0; i < PALETTE_SIZE; i++) {
      const t = i / PALETTE_SIZE;
      let k = 0;
      while (GRADIENT[k + 1][0] < t) k++;
      const a = GRADIENT[k];
      const b = GRADIENT[k + 1];
      const f = (t - a[0]) / (b[0] - a[0]);
      // weiche Übergänge (smoothstep) statt linearer Knicke
      const s = f * f * (3 - 2 * f);
      const r = Math.round(a[1] + (b[1] - a[1]) * s);
      const g = Math.round(a[2] + (b[2] - a[2]) * s);
      const bl = Math.round(a[3] + (b[3] - a[3]) * s);
      palette[i] = ((255 << 24) | (bl << 16) | (g << 8) | r) >>> 0;
    }
    return palette;
  }

  // --- Dieselbe Rechnung in JavaScript (Gegenstück zu $escape in der .wat) ---

  function escape(cx, cy, maxIter) {
    let t = cx - 0.25;
    let y2 = cy * cy;
    const q = t * t + y2;
    if (q * (q + t) <= 0.25 * y2) return -1;
    t = cx + 1;
    if (t * t + y2 <= 0.0625) return -1;

    let x = 0;
    let y = 0;
    let x2 = 0;
    y2 = 0;
    let i = 0;
    while (x2 + y2 <= 256 && i < maxIter) {
      y = 2 * x * y + cy;
      x = x2 - y2 + cx;
      x2 = x * x;
      y2 = y * y;
      i++;
    }
    if (i >= maxIter) return -1;
    return Math.max(0, i + 1 - Math.log(0.5 * Math.log(x2 + y2)) / 0.6931471805599453);
  }

  // Gegenstück zu "render" in der .wat. mem ist eine Uint32Array-Sicht auf den
  // Speicher (Palette ab 0, Bild ab IMAGE_OFFSET).
  function renderJS(mem, width, rowStart, rowEnd, x0, y0, step, maxIter, density) {
    for (let py = rowStart; py < rowEnd; py++) {
      const cy = y0 + py * step;
      let addr = IMAGE_OFFSET / 4 + py * width;
      for (let px = 0; px < width; px++) {
        const mu = escape(x0 + px * step, cy, maxIter);
        mem[addr++] = mu < 0 ? 0xff000000 : mem[Math.trunc(mu * density) % PALETTE_SIZE];
      }
    }
  }

  // WebAssembly-Modul aus Bytes (ArrayBuffer/Uint8Array) oder einer fetch-Antwort laden.
  async function instantiate(source) {
    const imports = { math: { log: Math.log } };
    let result;
    if (typeof Response !== 'undefined' && source instanceof Response) {
      if (WebAssembly.instantiateStreaming &&
          (source.headers.get('Content-Type') || '').startsWith('application/wasm')) {
        result = await WebAssembly.instantiateStreaming(source, imports);
      } else {
        result = await WebAssembly.instantiate(await source.arrayBuffer(), imports);
      }
    } else {
      result = await WebAssembly.instantiate(source, imports);
    }
    return result.instance.exports;
  }

  // Sorgt dafür, dass der Speicher ein Bild mit width × height Pixeln fasst.
  function ensureMemory(memory, width, height) {
    const needed = IMAGE_OFFSET + width * height * 4;
    const have = memory.buffer.byteLength;
    if (have < needed) memory.grow(Math.ceil((needed - have) / PAGE_SIZE));
  }

  // --- Ansicht ---
  // Eine Ansicht ist { cx, cy, scale }: Bildmitte und Abstand zweier
  // benachbarter Pixel in der komplexen Ebene.

  function homeView(width, height) {
    return {
      cx: HOME.cx,
      cy: HOME.cy,
      scale: Math.max(HOME.width / width, HOME.height / height),
    };
  }

  // Komplexe Koordinaten des Pixels (px, py).
  function pixelToPoint(view, width, height, px, py) {
    return {
      x: view.cx + (px - width / 2) * view.scale,
      y: view.cy + (py - height / 2) * view.scale,
    };
  }

  // Zoomt um factor (> 1 vergrößert), sodass der Punkt unter (px, py) an seinem Platz bleibt.
  function zoomAt(view, width, height, px, py, factor) {
    const p = pixelToPoint(view, width, height, px, py);
    const scale = view.scale / factor;
    return {
      cx: p.x - (px - width / 2) * scale,
      cy: p.y - (py - height / 2) * scale,
      scale: scale,
    };
  }

  // Sinnvolle Iterationszahl: je tiefer der Zoom, desto mehr Iterationen.
  function autoIterations(zoom) {
    const depth = Math.log2(Math.max(1, zoom));
    return Math.min(20000, Math.round(200 + 120 * depth));
  }

  const Mandelbrot = {
    WASM_VERSION: WASM_VERSION,
    PALETTE_SIZE: PALETTE_SIZE,
    IMAGE_OFFSET: IMAGE_OFFSET,
    HOME: HOME,
    makePalette: makePalette,
    escape: escape,
    renderJS: renderJS,
    instantiate: instantiate,
    ensureMemory: ensureMemory,
    homeView: homeView,
    pixelToPoint: pixelToPoint,
    zoomAt: zoomAt,
    autoIterations: autoIterations,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Mandelbrot;
  } else {
    root.Mandelbrot = Mandelbrot;
  }
})(this);
