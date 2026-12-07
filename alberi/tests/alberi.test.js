// Unit-Tests für die Spiellogik. Ausführen mit: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const Alberi = require('../alberi.js');

// Ein festes 5×5-Rätsel mit genau einer Lösung (erzeugt mit Startwert 7):
// Bäume bei (0,3) (1,0) (2,2) (3,4) (4,1).
const PUZZLE = {
  size: 5,
  regions: [
    [1, 1, 1, 0, 0],
    [1, 1, 1, 0, 0],
    [4, 1, 2, 0, 3],
    [4, 4, 4, 4, 3],
    [4, 4, 4, 4, 3],
  ],
};
const SOLUTION = [
  { row: 0, col: 3 },
  { row: 1, col: 0 },
  { row: 2, col: 2 },
  { row: 3, col: 4 },
  { row: 4, col: 1 },
];

test('die bekannte Lösung ist gültig', () => {
  assert.deepEqual(Alberi.getConflicts(PUZZLE, SOLUTION), []);
  assert.equal(Alberi.isSolved(PUZZLE, SOLUTION), true);
});

test('das Beispielrätsel hat genau eine Lösung', () => {
  assert.equal(Alberi.countSolutions(PUZZLE, 10), 1);
  assert.deepEqual(Alberi.solve(PUZZLE), SOLUTION);
});

test('unvollständiges Feld ist nicht gelöst', () => {
  assert.equal(Alberi.isSolved(PUZZLE, SOLUTION.slice(0, 4)), false);
});

test('zwei Bäume in derselben Zeile sind ein Konflikt', () => {
  const trees = [{ row: 0, col: 0 }, { row: 0, col: 3 }];
  assert.equal(Alberi.getConflicts(PUZZLE, trees).length, 2);
});

test('zwei Bäume in derselben Spalte sind ein Konflikt', () => {
  const trees = [{ row: 0, col: 4 }, { row: 3, col: 4 }];
  assert.equal(Alberi.getConflicts(PUZZLE, trees).length, 2);
});

test('zwei Bäume im selben Bereich sind ein Konflikt', () => {
  // (2,0) und (4,2) liegen beide in Bereich 4, in verschiedenen Zeilen und Spalten, ohne Berührung.
  const trees = [{ row: 2, col: 0 }, { row: 4, col: 2 }];
  assert.equal(Alberi.getConflicts(PUZZLE, trees).length, 2);
});

test('diagonal angrenzende Bäume sind ein Konflikt', () => {
  const trees = [{ row: 1, col: 2 }, { row: 2, col: 3 }];
  assert.equal(Alberi.getConflicts(PUZZLE, trees).length, 2);
});

test('nur die betroffenen Bäume werden als Konflikt gemeldet', () => {
  const trees = [{ row: 0, col: 0 }, { row: 0, col: 2 }, { row: 2, col: 4 }];
  assert.deepEqual(Alberi.getConflicts(PUZZLE, trees), [
    { row: 0, col: 0 },
    { row: 0, col: 2 },
  ]);
});

test('ein Rätsel ohne Lösung wird erkannt', () => {
  const puzzle = {
    size: 4,
    regions: [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [1, 1, 2, 2],
      [1, 1, 3, 3],
    ],
  };
  assert.equal(Alberi.countSolutions(puzzle, 2), 0);
  assert.equal(Alberi.solve(puzzle), null);
});

test('der Zufallsgenerator ist mit gleichem Startwert reproduzierbar', () => {
  const a = Alberi.generatePuzzle(7, Alberi.createRng(42));
  const b = Alberi.generatePuzzle(7, Alberi.createRng(42));
  assert.deepEqual(a, b);
});

for (const size of [4, 5, 6, 7, 8, 9, 10]) {
  test(`erzeugte ${size}×${size}-Rätsel sind gültig und eindeutig`, () => {
    for (let seed = 1; seed <= 15; seed++) {
      const puzzle = Alberi.generatePuzzle(size, Alberi.createRng(seed));
      const regionIds = new Set(puzzle.regions.flat());
      assert.equal(regionIds.size, size, 'genau so viele Bereiche wie Zeilen');
      assert.ok(Alberi.regionsAreConnected(puzzle), 'Bereiche sind zusammenhängend');
      assert.ok(Alberi.isSolved(puzzle, puzzle.solution), 'mitgelieferte Lösung ist gültig');
      assert.equal(Alberi.countSolutions(puzzle, 2), 1, 'genau eine Lösung');
    }
  });
}

test('zu kleine Felder werden abgelehnt', () => {
  assert.throws(() => Alberi.generatePuzzle(3));
});

// --- Rätsel-IDs zum Teilen ---

test('ein Rätsel hat eine feste ID (geteilte Links bleiben gültig)', () => {
  // Diese ID darf sich nie ändern, sonst funktionieren alte Links nicht mehr.
  assert.equal(Alberi.puzzleToId(PUZZLE), '52Cxr1dr7Y');
});

test('aus der ID entsteht wieder dasselbe Rätsel', () => {
  const puzzle = Alberi.puzzleFromId('52Cxr1dr7Y');
  assert.deepEqual(puzzle, {
    size: 5,
    regions: [
      [0, 0, 0, 1, 1],
      [0, 0, 0, 1, 1],
      [2, 0, 3, 1, 4],
      [2, 2, 2, 2, 4],
      [2, 2, 2, 2, 4],
    ],
  });
  assert.ok(Alberi.isSolved(puzzle, SOLUTION));
});

test('umbenannte Bereiche ergeben dieselbe ID', () => {
  const swap = { 0: 4, 1: 3, 2: 2, 3: 1, 4: 0 };
  const renamed = {
    size: 5,
    regions: PUZZLE.regions.map((row) => row.map((id) => swap[id])),
  };
  assert.equal(Alberi.puzzleToId(renamed), Alberi.puzzleToId(PUZZLE));
});

for (const size of [4, 5, 6, 7, 8, 9, 10]) {
  test(`IDs von ${size}×${size}-Rätseln funktionieren hin und zurück`, () => {
    for (let seed = 1; seed <= 10; seed++) {
      const generated = Alberi.generatePuzzle(size, Alberi.createRng(seed));
      const id = Alberi.puzzleToId(generated);
      assert.match(id, /^[0-9a-zA-Z]+$/, 'nur Buchstaben und Ziffern (URL-sicher)');
      const loaded = Alberi.puzzleFromId(id);
      assert.ok(loaded, `ID ${id} wird gelesen`);
      assert.equal(loaded.size, size);
      assert.equal(Alberi.puzzleToId(loaded), id);
      assert.ok(Alberi.isSolved(loaded, generated.solution), 'die Lösung passt weiterhin');
    }
  });
}

test('ungültige IDs werden abgelehnt', () => {
  const invalid = [
    undefined,
    '',
    '5',
    '5-abc', // unerlaubte Zeichen
    '3abc', // zu klein
    'b0000', // zu groß (11)
    '52Cxr1dr7Y0', // Zahl zu groß für ein 5×5-Feld
    '52Cxr1dr7Z', // Feld beschädigt: Bereiche passen nicht mehr
    '5dxPbmeCKi', // gültiges Feld, aber 7 Lösungen
    '50', // nur ein Bereich
  ];
  for (const id of invalid) {
    assert.equal(Alberi.puzzleFromId(id), null, `ID ${JSON.stringify(id)}`);
  }
});

// --- Browser-Cache ---

test('index.html lädt alberi.js mit aktueller Versionskennung', () => {
  // Browser speichern alberi.js zwischen. Ändert sich die Datei, muss sich die
  // Kennung in index.html ändern, sonst läuft die neue Seite mit altem Skript.
  const fs = require('node:fs');
  const path = require('node:path');
  const crypto = require('node:crypto');
  const dir = path.join(__dirname, '..');
  const hash = crypto
    .createHash('sha256')
    .update(fs.readFileSync(path.join(dir, 'alberi.js')))
    .digest('hex')
    .slice(0, 10);
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  assert.ok(
    html.includes(`<script src="alberi.js?v=${hash}"></script>`),
    `In alberi/index.html muss stehen: <script src="alberi.js?v=${hash}"></script>`
  );
});

// --- Zeitanzeige ---

test('Dauer wird als m:ss bzw. h:mm:ss angezeigt', () => {
  assert.equal(Alberi.formatDuration(0), '0:00');
  assert.equal(Alberi.formatDuration(999), '0:00');
  assert.equal(Alberi.formatDuration(1000), '0:01');
  assert.equal(Alberi.formatDuration(65 * 1000), '1:05');
  assert.equal(Alberi.formatDuration(59 * 60 * 1000 + 59 * 1000), '59:59');
  assert.equal(Alberi.formatDuration(3600 * 1000), '1:00:00');
  assert.equal(Alberi.formatDuration((2 * 3600 + 3 * 60 + 4) * 1000), '2:03:04');
  assert.equal(Alberi.formatDuration(-5), '0:00');
});
