// Mandelbrot: shared logic for the browser and the tests.
//
// The actual number crunching is done by mandelbrot.wasm (source: mandelbrot.wat).
// For comparison, the same algorithm is implemented here in JavaScript as well.
// Loaded as a Web Worker, this file computes tiles (see startWorker).
(function (root) {
  'use strict';

  // Version tag of mandelbrot.wasm (first 10 characters of its SHA-256), so that
  // browsers do not keep using a stale cached copy after a change.
  const WASM_VERSION = 'ce74bb5787';

  // Memory layout, as defined in mandelbrot.wat.
  const PALETTE_SIZE = 2048;
  const IMAGE_OFFSET = PALETTE_SIZE * 4;
  const PAGE_SIZE = 65536;

  // Initial view: the whole set, real part -2.5 … 1, imaginary part -1.25 … 1.25.
  const HOME = { cx: -0.75, cy: 0, width: 3.5, height: 2.5 };

  // Color gradient: stops (position 0…1, R, G, B), cyclic.
  const GRADIENT = [
    [0.0, 0, 7, 100],
    [0.16, 32, 107, 203],
    [0.42, 237, 255, 255],
    [0.6425, 255, 170, 0],
    [0.8575, 0, 2, 0],
    [1.0, 0, 7, 100],
  ];

  // Palette as Uint32 values in RGBA memory layout (little-endian: 0xAABBGGRR).
  function makePalette() {
    const palette = new Uint32Array(PALETTE_SIZE);
    for (let i = 0; i < PALETTE_SIZE; i++) {
      const t = i / PALETTE_SIZE;
      let k = 0;
      while (GRADIENT[k + 1][0] < t) k++;
      const a = GRADIENT[k];
      const b = GRADIENT[k + 1];
      const f = (t - a[0]) / (b[0] - a[0]);
      // smooth transitions (smoothstep) instead of linear kinks
      const s = f * f * (3 - 2 * f);
      const r = Math.round(a[1] + (b[1] - a[1]) * s);
      const g = Math.round(a[2] + (b[2] - a[2]) * s);
      const bl = Math.round(a[3] + (b[3] - a[3]) * s);
      palette[i] = ((255 << 24) | (bl << 16) | (g << 8) | r) >>> 0;
    }
    return palette;
  }

  // --- The same computation in JavaScript (counterpart of $escape in the .wat) ---

  function escape(cx, cy, maxIter) {
    let t = cx - 0.25;
    let y2 = cy * cy;
    const q = t * t + y2;
    if (q * (q + t) <= 0.25 * y2) return -1;
    t = cx + 1;
    if (t * t + y2 <= 0.0625) return -1;

    // Cycle check as in the .wat: stop as soon as z repeats a saved value.
    let ox = 0;
    let oy = 0;
    let steps = 0;
    let window = 8;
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
      if (x === ox && y === oy) return -1;
      if (++steps > window) {
        steps = 0;
        window *= 2;
        ox = x;
        oy = y;
      }
    }
    if (i >= maxIter) return -1;
    return Math.max(0, i + 1 - Math.log(0.5 * Math.log(x2 + y2)) / 0.6931471805599453);
  }

  // Counterpart of "render" in the .wat. mem is a Uint32Array view of the
  // memory (palette at 0, image at IMAGE_OFFSET).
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

  // Loads the WebAssembly module from bytes (ArrayBuffer/Uint8Array) or a fetch response.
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

  // Makes sure the memory can hold an image of width × height pixels.
  function ensureMemory(memory, width, height) {
    const needed = IMAGE_OFFSET + width * height * 4;
    const have = memory.buffer.byteLength;
    if (have < needed) memory.grow(Math.ceil((needed - have) / PAGE_SIZE));
  }

  // --- View ---
  // A view is { cx, cy, scale }: the image center and the distance between
  // two neighboring pixels in the complex plane.

  function homeView(width, height) {
    return {
      cx: HOME.cx,
      cy: HOME.cy,
      scale: Math.max(HOME.width / width, HOME.height / height),
    };
  }

  // Complex coordinates of pixel (px, py).
  function pixelToPoint(view, width, height, px, py) {
    return {
      x: view.cx + (px - width / 2) * view.scale,
      y: view.cy + (py - height / 2) * view.scale,
    };
  }

  // Zooms by factor (> 1 zooms in) so that the point under (px, py) stays in place.
  function zoomAt(view, width, height, px, py, factor) {
    const p = pixelToPoint(view, width, height, px, py);
    const scale = view.scale / factor;
    return {
      cx: p.x - (px - width / 2) * scale,
      cy: p.y - (py - height / 2) * scale,
      scale: scale,
    };
  }

  // Reasonable iteration count: the deeper the zoom, the more iterations.
  function autoIterations(zoom) {
    const depth = Math.log2(Math.max(1, zoom));
    return Math.min(20000, Math.round(200 + 120 * depth));
  }

  // --- Tiles ---
  // The plane is cut into square tiles of TILE_SIZE × TILE_SIZE pixels, like an
  // online map. Each zoom level has its own grid: level k has the pixel step
  // 2^(-8 - k/4), so four levels make one doubling of the zoom. Tiles are
  // computed once and kept in a cache, so panning and zooming back reuse them.
  const TILE_SIZE = 128;
  // Pixel step that corresponds to zoom 1 (for the automatic iteration count).
  const ZOOM_REFERENCE = 0.0035;

  function levelStep(level) {
    return Math.pow(2, -8 - level / 4);
  }

  // Coarsest level whose pixels are not larger than the screen pixels.
  function levelFor(scale) {
    return Math.ceil(-4 * (Math.log2(scale) + 8) - 1e-9);
  }

  function levelIterations(level) {
    return autoIterations(ZOOM_REFERENCE / levelStep(level));
  }

  // Range of tile indices of the given level that cover the view.
  function visibleTiles(view, width, height, level) {
    const size = TILE_SIZE * levelStep(level);
    const left = view.cx - (width / 2) * view.scale;
    const top = view.cy - (height / 2) * view.scale;
    return {
      ix0: Math.floor(left / size),
      ix1: Math.floor((left + width * view.scale) / size),
      iy0: Math.floor(top / size),
      iy1: Math.floor((top + height * view.scale) / size),
    };
  }

  // Screen rectangle of a tile, rounded to whole pixels so that neighboring
  // tiles meet without gaps.
  function tileRect(view, width, height, level, ix, iy) {
    const size = TILE_SIZE * levelStep(level);
    const sx = (x) => Math.round((x - view.cx) / view.scale + width / 2);
    const sy = (y) => Math.round((y - view.cy) / view.scale + height / 2);
    const x0 = sx(ix * size);
    const y0 = sy(iy * size);
    return { x: x0, y: y0, w: sx((ix + 1) * size) - x0, h: sy((iy + 1) * size) - y0 };
  }

  // Computes one tile into the image area of the memory and returns a copy of
  // its pixels. Uses the WebAssembly exports if given, otherwise JavaScript.
  function renderTile(wasm, jsMem, level, ix, iy, maxIter, density) {
    const step = levelStep(level);
    const x0 = ix * TILE_SIZE * step;
    const y0 = iy * TILE_SIZE * step;
    if (wasm) {
      wasm.render(TILE_SIZE, 0, TILE_SIZE, x0, y0, step, maxIter, density);
      return new Uint32Array(wasm.memory.buffer, IMAGE_OFFSET, TILE_SIZE * TILE_SIZE).slice();
    }
    renderJS(jsMem, TILE_SIZE, 0, TILE_SIZE, x0, y0, step, maxIter, density);
    return jsMem.slice(IMAGE_OFFSET / 4);
  }

  // --- Web Worker ---
  // The page starts several workers from this same file. Each one loads its own
  // copy of the WebAssembly module and computes tiles on request, so all CPU
  // cores work in parallel and the page itself stays responsive.
  function startWorker(scope) {
    const palette = makePalette();
    const jsMem = new Uint32Array(IMAGE_OFFSET / 4 + TILE_SIZE * TILE_SIZE);
    jsMem.set(palette);
    let wasm = null;
    let loadError = null;
    const ready = (async () => {
      try {
        const response = await fetch('mandelbrot.wasm?v=' + WASM_VERSION);
        if (!response.ok) throw new Error('mandelbrot.wasm: HTTP ' + response.status);
        wasm = await instantiate(response);
        ensureMemory(wasm.memory, TILE_SIZE, TILE_SIZE);
        new Uint32Array(wasm.memory.buffer, 0, PALETTE_SIZE).set(palette);
      } catch (e) {
        loadError = e.message;
      }
      scope.postMessage({ type: 'ready', wasm: !!wasm, error: loadError });
    })();

    scope.onmessage = async (e) => {
      await ready;
      const m = e.data;
      const start = performance.now();
      const pixels = renderTile(m.engine === 'wasm' ? wasm : null, jsMem,
        m.level, m.ix, m.iy, m.maxIter, m.density);
      const reply = { type: 'tile', key: m.key, gen: m.gen, ms: performance.now() - start };
      if (typeof scope.createImageBitmap === 'function') {
        const data = new ImageData(new Uint8ClampedArray(pixels.buffer), TILE_SIZE, TILE_SIZE);
        reply.bitmap = await scope.createImageBitmap(data);
        scope.postMessage(reply, [reply.bitmap]);
      } else {
        reply.pixels = pixels.buffer;
        scope.postMessage(reply, [reply.pixels]);
      }
    };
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
    TILE_SIZE: TILE_SIZE,
    levelStep: levelStep,
    levelFor: levelFor,
    levelIterations: levelIterations,
    visibleTiles: visibleTiles,
    tileRect: tileRect,
    renderTile: renderTile,
  };

  if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) {
    startWorker(root);
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Mandelbrot;
  } else {
    root.Mandelbrot = Mandelbrot;
  }
})(this);
