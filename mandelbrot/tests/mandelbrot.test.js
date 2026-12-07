// Tests for the Mandelbrot engine. Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const M = require('../mandelbrot.js');

const dir = path.join(__dirname, '..');
const sha = (file) =>
  crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, file))).digest('hex').slice(0, 10);

let wasmPromise;
function loadWasm() {
  wasmPromise = wasmPromise || M.instantiate(fs.readFileSync(path.join(dir, 'mandelbrot.wasm')));
  return wasmPromise;
}

// --- Computation ---

test('points inside the set return -1', () => {
  for (const [x, y] of [[0, 0], [-1, 0], [-0.1, 0.1], [0.25, 0], [-1.75, 0], [-0.12, 0.75]]) {
    assert.equal(M.escape(x, y, 1000), -1, `${x} ${y}`);
  }
});

test('points outside escape with a positive iteration count', () => {
  for (const [x, y] of [[1, 1], [0.5, 0], [-2.1, 0], [0.3, 0.6], [100, 100]]) {
    const mu = M.escape(x, y, 1000);
    assert.ok(mu >= 0, `${x} ${y}: ${mu}`);
  }
  // The closer to the boundary, the more iterations.
  assert.ok(M.escape(0.26, 0, 1000) > M.escape(0.3, 0, 1000));
  assert.ok(M.escape(0.3, 0, 1000) > M.escape(1, 0, 1000));
});

test('WebAssembly computes exactly the same as JavaScript', async () => {
  const wasm = await loadWasm();
  for (let i = 0; i < 2000; i++) {
    const x = -2.2 + (i % 50) * 0.06 + 0.0013;
    const y = -1.3 + Math.floor(i / 50) * 0.065 + 0.0007;
    assert.equal(wasm.escape(x, y, 500), M.escape(x, y, 500), `${x} ${y}`);
  }
});

test('WebAssembly and JavaScript produce the same image', async () => {
  const wasm = await loadWasm();
  const w = 120;
  const h = 80;
  const v = M.homeView(w, h);
  const x0 = v.cx - (w / 2) * v.scale;
  const y0 = v.cy - (h / 2) * v.scale;
  M.ensureMemory(wasm.memory, w, h);
  const palette = M.makePalette();
  new Uint32Array(wasm.memory.buffer, 0, M.PALETTE_SIZE).set(palette);
  wasm.render(w, 0, h, x0, y0, v.scale, 300, 24);
  const fromWasm = new Uint32Array(wasm.memory.buffer, M.IMAGE_OFFSET, w * h).slice();

  const mem = new Uint32Array(M.IMAGE_OFFSET / 4 + w * h);
  mem.set(palette);
  M.renderJS(mem, w, 0, h, x0, y0, v.scale, 300, 24);
  assert.deepEqual(fromWasm, mem.slice(M.IMAGE_OFFSET / 4));

  // The center of the initial view (-0.75 + 0i) is inside the set: black.
  assert.equal(fromWasm[(h / 2) * w + w / 2], 0xff000000);
  // The corner is outside: a palette color, fully opaque.
  assert.notEqual(fromWasm[0], 0xff000000);
  assert.equal(fromWasm[0] >>> 24, 255);
});

test('memory grows with the image size', async () => {
  const wasm = await loadWasm();
  M.ensureMemory(wasm.memory, 1000, 700);
  assert.ok(wasm.memory.buffer.byteLength >= M.IMAGE_OFFSET + 1000 * 700 * 4);
});

// --- View ---

test('initial view shows the whole set', () => {
  const v = M.homeView(300, 200);
  const tl = M.pixelToPoint(v, 300, 200, 0, 0);
  const br = M.pixelToPoint(v, 300, 200, 300, 200);
  assert.ok(tl.x <= -2.5 && br.x >= 1);
  assert.ok(tl.y <= -1.25 && br.y >= 1.25);
});

test('zooming keeps the point under the cursor in place', () => {
  const v = M.homeView(300, 200);
  const before = M.pixelToPoint(v, 300, 200, 40, 170);
  const z = M.zoomAt(v, 300, 200, 40, 170, 3.7);
  const after = M.pixelToPoint(z, 300, 200, 40, 170);
  assert.ok(Math.abs(before.x - after.x) < 1e-12);
  assert.ok(Math.abs(before.y - after.y) < 1e-12);
  assert.ok(Math.abs(z.scale * 3.7 - v.scale) < 1e-15);
});

test('iteration count grows with the zoom', () => {
  assert.equal(M.autoIterations(1), 200);
  assert.ok(M.autoIterations(1e6) > M.autoIterations(1e3));
  assert.ok(M.autoIterations(1e300) <= 20000);
});

test('palette is fully opaque', () => {
  const p = M.makePalette();
  assert.equal(p.length, M.PALETTE_SIZE);
  for (const c of p) assert.equal(c >>> 24, 255);
});

// --- Browser-Cache ---

test('index.html loads mandelbrot.js with the current version tag', () => {
  const hash = sha('mandelbrot.js');
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  assert.ok(
    html.includes(`<script src="mandelbrot.js?v=${hash}"></script>`),
    `mandelbrot/index.html must contain: <script src="mandelbrot.js?v=${hash}"></script>`
  );
});

test('mandelbrot.js loads mandelbrot.wasm with the current version tag', () => {
  const hash = sha('mandelbrot.wasm');
  assert.equal(
    M.WASM_VERSION, hash,
    `mandelbrot/mandelbrot.js must contain: const WASM_VERSION = '${hash}';`
  );
});

// --- Cycle check ---

// Plain escape time without the cycle check and the quick tests, as a reference.
function naiveEscape(cx, cy, maxIter) {
  let x = 0;
  let y = 0;
  let i = 0;
  while (x * x + y * y <= 256 && i < maxIter) {
    const t = x * x - y * y + cx;
    y = 2 * x * y + cy;
    x = t;
    i++;
  }
  return i >= maxIter ? -1 : i;
}

test('the cycle check does not change which points escape', async () => {
  const wasm = await loadWasm();
  for (let i = 0; i < 4000; i++) {
    const x = -2.1 + (i % 80) * 0.034 + 0.0011;
    const y = -1.2 + Math.floor(i / 80) * 0.048 + 0.0003;
    const inside = naiveEscape(x, y, 2000) < 0;
    assert.equal(M.escape(x, y, 2000) < 0, inside, `${x} ${y}`);
    assert.equal(wasm.escape(x, y, 2000) < 0, inside, `${x} ${y}`);
  }
});

// --- Tiles ---

test('the level for a scale has pixels no larger than the screen pixels', () => {
  for (const scale of [0.01, 0.0035, 1e-5, 3.3e-9, 1e-15]) {
    const level = M.levelFor(scale);
    assert.ok(M.levelStep(level) <= scale * (1 + 1e-12), `${scale}`);
    assert.ok(M.levelStep(level - 1) > scale, `${scale}`);
  }
  assert.equal(M.levelStep(0), 1 / 256);
  assert.equal(M.levelStep(4), 1 / 512);
});

test('visible tiles cover the whole view', () => {
  const view = { cx: -0.7453, cy: -0.1127, scale: 2.1e-6 };
  const level = M.levelFor(view.scale);
  const r = M.visibleTiles(view, 1000, 700, level);
  const first = M.tileRect(view, 1000, 700, level, r.ix0, r.iy0);
  const last = M.tileRect(view, 1000, 700, level, r.ix1, r.iy1);
  assert.ok(first.x <= 0 && first.y <= 0);
  assert.ok(last.x + last.w >= 1000 && last.y + last.h >= 700);
});

test('neighboring tiles meet without gaps or overlaps', () => {
  const view = { cx: 0.2822, cy: -0.0101, scale: 3.7e-7 };
  const level = M.levelFor(view.scale);
  for (let ix = 10; ix < 20; ix++) {
    const a = M.tileRect(view, 800, 600, level, ix, 5);
    const b = M.tileRect(view, 800, 600, level, ix + 1, 5);
    assert.equal(a.x + a.w, b.x);
    assert.equal(a.y, b.y);
  }
});

test('a tile looks the same from WebAssembly and JavaScript', async () => {
  const wasm = await loadWasm();
  const palette = M.makePalette();
  M.ensureMemory(wasm.memory, M.TILE_SIZE, M.TILE_SIZE);
  new Uint32Array(wasm.memory.buffer, 0, M.PALETTE_SIZE).set(palette);
  const jsMem = new Uint32Array(M.IMAGE_OFFSET / 4 + M.TILE_SIZE * M.TILE_SIZE);
  jsMem.set(palette);
  const level = M.levelFor(1e-4);
  const ix = Math.floor(-0.75 / (M.TILE_SIZE * M.levelStep(level)));
  const iy = Math.floor(0.1 / (M.TILE_SIZE * M.levelStep(level)));
  const a = M.renderTile(wasm, null, level, ix, iy, 800, 24);
  const b = M.renderTile(null, jsMem, level, ix, iy, 800, 24);
  assert.equal(a.length, M.TILE_SIZE * M.TILE_SIZE);
  assert.deepEqual(a, b);
});

test('the iteration count grows with the level', () => {
  assert.ok(M.levelIterations(40) > M.levelIterations(20));
  assert.ok(M.levelIterations(-10) >= 200);
});
