// Tests für den Mandelbrot-Rechenkern. Ausführen mit: node --test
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

// --- Rechnung ---

test('Punkte in der Menge ergeben -1', () => {
  for (const [x, y] of [[0, 0], [-1, 0], [-0.1, 0.1], [0.25, 0], [-1.75, 0], [-0.12, 0.75]]) {
    assert.equal(M.escape(x, y, 1000), -1, `${x} ${y}`);
  }
});

test('Punkte außerhalb entkommen mit positiver Iterationszahl', () => {
  for (const [x, y] of [[1, 1], [0.5, 0], [-2.1, 0], [0.3, 0.6], [100, 100]]) {
    const mu = M.escape(x, y, 1000);
    assert.ok(mu >= 0, `${x} ${y}: ${mu}`);
  }
  // Je näher am Rand, desto mehr Iterationen.
  assert.ok(M.escape(0.26, 0, 1000) > M.escape(0.3, 0, 1000));
  assert.ok(M.escape(0.3, 0, 1000) > M.escape(1, 0, 1000));
});

test('WebAssembly rechnet genau wie JavaScript', async () => {
  const wasm = await loadWasm();
  for (let i = 0; i < 2000; i++) {
    const x = -2.2 + (i % 50) * 0.06 + 0.0013;
    const y = -1.3 + Math.floor(i / 50) * 0.065 + 0.0007;
    assert.equal(wasm.escape(x, y, 500), M.escape(x, y, 500), `${x} ${y}`);
  }
});

test('WebAssembly und JavaScript erzeugen dasselbe Bild', async () => {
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

  // Mitte der Startansicht (-0.75 + 0i) liegt in der Menge: schwarz.
  assert.equal(fromWasm[(h / 2) * w + w / 2], 0xff000000);
  // Ecke liegt außerhalb: eine Palettenfarbe, voll deckend.
  assert.notEqual(fromWasm[0], 0xff000000);
  assert.equal(fromWasm[0] >>> 24, 255);
});

test('Speicher wächst mit der Bildgröße', async () => {
  const wasm = await loadWasm();
  M.ensureMemory(wasm.memory, 1000, 700);
  assert.ok(wasm.memory.buffer.byteLength >= M.IMAGE_OFFSET + 1000 * 700 * 4);
});

// --- Ansicht ---

test('Startansicht zeigt die ganze Menge', () => {
  const v = M.homeView(300, 200);
  const tl = M.pixelToPoint(v, 300, 200, 0, 0);
  const br = M.pixelToPoint(v, 300, 200, 300, 200);
  assert.ok(tl.x <= -2.5 && br.x >= 1);
  assert.ok(tl.y <= -1.25 && br.y >= 1.25);
});

test('Zoomen hält den Punkt unter dem Mauszeiger fest', () => {
  const v = M.homeView(300, 200);
  const before = M.pixelToPoint(v, 300, 200, 40, 170);
  const z = M.zoomAt(v, 300, 200, 40, 170, 3.7);
  const after = M.pixelToPoint(z, 300, 200, 40, 170);
  assert.ok(Math.abs(before.x - after.x) < 1e-12);
  assert.ok(Math.abs(before.y - after.y) < 1e-12);
  assert.ok(Math.abs(z.scale * 3.7 - v.scale) < 1e-15);
});

test('Iterationszahl steigt mit dem Zoom', () => {
  assert.equal(M.autoIterations(1), 200);
  assert.ok(M.autoIterations(1e6) > M.autoIterations(1e3));
  assert.ok(M.autoIterations(1e300) <= 20000);
});

test('Palette ist voll deckend', () => {
  const p = M.makePalette();
  assert.equal(p.length, M.PALETTE_SIZE);
  for (const c of p) assert.equal(c >>> 24, 255);
});

// --- Browser-Cache ---

test('index.html lädt mandelbrot.js mit aktueller Versionskennung', () => {
  const hash = sha('mandelbrot.js');
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  assert.ok(
    html.includes(`<script src="mandelbrot.js?v=${hash}"></script>`),
    `In mandelbrot/index.html muss stehen: <script src="mandelbrot.js?v=${hash}"></script>`
  );
});

test('mandelbrot.js lädt mandelbrot.wasm mit aktueller Versionskennung', () => {
  const hash = sha('mandelbrot.wasm');
  assert.equal(
    M.WASM_VERSION, hash,
    `In mandelbrot/mandelbrot.js muss stehen: const WASM_VERSION = '${hash}';`
  );
});
