// Unit-Tests für die Spiellogik. Ausführen mit: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Straights = require('../straights.js');

// Ein festes Rätsel (erzeugt mit generatePuzzle('mittel', createRng(7))).
// "##" = schwarz, "#1" = schwarz mit Ziffer 1, "." = leer, Ziffer = Vorgabe.
const ID = '9dihcCyrAFnbO4ScS86GFQzzIismurX6efeD5njK2HZcXcHDWZrASP3RBDM6';
const LAYOUT = `
  ## . . . . 6 . . .
  .  . . . 8 . . . ##
  .  . . ## . ## . . ##
  .  ## . . . ## . 6 ##
  .  ## 3 . . . . ## .
  ## . . ## . . . ## 4
  ## . 1 ## . ## 7 . .
  #1 . 9 . . . 2 . .
  .  . . . . 3 . . ##`;
const SOLUTION = [
  0, 9, 5, 3, 7, 6, 8, 4, 2,
  6, 7, 4, 2, 8, 5, 9, 3, 0,
  9, 8, 7, 0, 1, 0, 4, 5, 0,
  7, 0, 2, 4, 3, 0, 5, 6, 0,
  8, 0, 3, 5, 4, 2, 1, 0, 7,
  0, 5, 6, 0, 2, 1, 3, 0, 4,
  0, 2, 1, 0, 9, 0, 7, 8, 6,
  1, 3, 9, 8, 6, 4, 2, 7, 5,
  2, 4, 8, 7, 5, 3, 6, 9, 0,
];

function parse(layout) {
  const tokens = layout.trim().split(/\s+/);
  return {
    black: tokens.map(t => t.startsWith('#')),
    givens: tokens.map(t => (t === '.' || t === '##' ? 0 : Number(t.replace('#', '')))),
  };
}

const PUZZLE = parse(LAYOUT);

test('das Beispielrätsel hat genau eine Lösung', () => {
  assert.equal(Straights.countSolutions(PUZZLE, 10), 1);
  assert.deepEqual(Straights.solve(PUZZLE), SOLUTION);
});

test('die bekannte Lösung ist gültig', () => {
  assert.deepEqual(Straights.getConflicts(PUZZLE, SOLUTION), []);
  assert.equal(Straights.isSolved(PUZZLE, SOLUTION), true);
});

test('das Beispielrätsel ist ohne Raten lösbar', () => {
  assert.equal(Straights.solvableWithoutGuessing(PUZZLE), true);
});

test('unvollständiges Feld ist nicht gelöst und ohne Konflikte', () => {
  const values = SOLUTION.slice();
  values[1] = 0;
  assert.equal(Straights.isSolved(PUZZLE, values), false);
  assert.deepEqual(Straights.getConflicts(PUZZLE, values), []);
});

test('doppelte Ziffern in einer Zeile sind ein Konflikt', () => {
  const values = new Array(81).fill(0);
  values[1] = 6; // Zeile 0 enthält die Vorgabe 6 in Spalte 5
  values[5] = 6;
  assert.deepEqual(Straights.getConflicts(PUZZLE, values), [1, 5]);
});

test('Ziffern schwarzer Felder zählen für Zeile und Spalte mit', () => {
  const values = new Array(81).fill(0);
  values[64] = 1; // Zeile 7 hat das schwarze Feld mit der 1 in Spalte 0
  assert.deepEqual(Straights.getConflicts(PUZZLE, values), [63, 64]);
});

test('ein voller Abschnitt ohne Straße ist ein Konflikt', () => {
  const black = new Array(81).fill(true);
  black[0] = black[1] = black[2] = false; // ein waagerechter Abschnitt aus drei Feldern
  const puzzle = { black, givens: new Array(81).fill(0) };
  const values = new Array(81).fill(0);
  values[0] = 1;
  values[1] = 2;
  values[2] = 4;
  assert.deepEqual(Straights.getConflicts(puzzle, values), [0, 1, 2]);
  values[2] = 3;
  assert.deepEqual(Straights.getConflicts(puzzle, values), []);
  assert.equal(Straights.isSolved(puzzle, values), true);
});

test('Abschnitte werden waagerecht und senkrecht erkannt', () => {
  const black = new Array(81).fill(true);
  black[0] = black[1] = black[9] = false;
  const comps = Straights.getCompartments(black).map(c => c.cells);
  assert.deepEqual(comps, [[0, 1], [0, 9], [9], [1]]);
});

test('ein Rätsel ohne Lösung wird erkannt', () => {
  const black = new Array(81).fill(true);
  black[0] = black[1] = false;
  const givens = new Array(81).fill(0);
  givens[0] = 1;
  givens[1] = 5; // 1 und 5 sind keine Straße
  const puzzle = { black, givens };
  assert.equal(Straights.countSolutions(puzzle, 2), 0);
  assert.equal(Straights.solve(puzzle), null);
});

// --- Generator ---

for (const difficulty of ['leicht', 'mittel', 'schwer']) {
  test(`Generator (${difficulty}) erzeugt eindeutig lösbare Rätsel`, () => {
    for (let seed = 1; seed <= 5; seed++) {
      const p = Straights.generatePuzzle(difficulty, Straights.createRng(seed));
      assert.equal(p.black.length, 81);
      assert.equal(Straights.countSolutions(p, 2), 1, `Startwert ${seed}`);
      assert.deepEqual(Straights.solve(p), p.solution, `Startwert ${seed}`);
      assert.equal(Straights.isSolved(p, p.solution), true, `Startwert ${seed}`);
      if (difficulty !== 'schwer') {
        assert.equal(Straights.solvableWithoutGuessing(p), true, `Startwert ${seed}`);
      }
      // Muster der schwarzen Felder ist punktsymmetrisch.
      for (let i = 0; i < 81; i++) assert.equal(p.black[i], p.black[80 - i]);
    }
  });
}

test('leichte Rätsel haben mehr Vorgaben als mittlere', () => {
  const count = p => p.givens.filter((g, i) => g && !p.black[i]).length;
  for (let seed = 1; seed <= 5; seed++) {
    const easy = Straights.generatePuzzle('leicht', Straights.createRng(seed));
    const medium = Straights.generatePuzzle('mittel', Straights.createRng(seed));
    assert.ok(count(easy) > count(medium), `Startwert ${seed}`);
  }
});

test('Generator ist mit festem Startwert reproduzierbar', () => {
  const a = Straights.generatePuzzle('mittel', Straights.createRng(42));
  const b = Straights.generatePuzzle('mittel', Straights.createRng(42));
  assert.deepEqual(a, b);
});

// --- Rätsel-IDs ---

test('ID des Beispielrätsels', () => {
  assert.equal(Straights.puzzleToId(PUZZLE), ID);
  assert.deepEqual(Straights.puzzleFromId(ID), PUZZLE);
});

test('erzeugte Rätsel überstehen den Weg über die ID', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const p = Straights.generatePuzzle('mittel', Straights.createRng(seed));
    const id = Straights.puzzleToId(p);
    assert.match(id, /^9[0-9a-zA-Z]+$/);
    assert.deepEqual(Straights.puzzleFromId(id), { black: p.black, givens: p.givens });
  }
});

test('ungültige IDs werden abgelehnt', () => {
  const invalid = [
    undefined,
    '',
    '9',
    '8' + ID.slice(1), // falsche Kennung
    ID + 'x', // Zahl zu groß für ein 9×9-Feld
    ID.replace('-', '').slice(0, 20), // abgeschnitten: Rätsel nicht mehr eindeutig
    '9-abc', // unerlaubte Zeichen
    '90', // leeres weißes Feld: viele Lösungen
  ];
  for (const id of invalid) {
    assert.equal(Straights.puzzleFromId(id), null, `ID ${JSON.stringify(id)}`);
  }
});

// --- Browser-Cache ---

test('index.html lädt straights.js mit aktueller Versionskennung', () => {
  // Browser speichern straights.js zwischen. Ändert sich die Datei, muss sich die
  // Kennung in index.html ändern, sonst läuft die neue Seite mit altem Skript.
  const dir = path.join(__dirname, '..');
  const hash = crypto
    .createHash('sha256')
    .update(fs.readFileSync(path.join(dir, 'straights.js')))
    .digest('hex')
    .slice(0, 10);
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  assert.ok(
    html.includes(`<script src="straights.js?v=${hash}"></script>`),
    `In straights/index.html muss stehen: <script src="straights.js?v=${hash}"></script>`
  );
});

// --- Zeitanzeige ---

test('Dauer wird als m:ss bzw. h:mm:ss angezeigt', () => {
  assert.equal(Straights.formatDuration(0), '0:00');
  assert.equal(Straights.formatDuration(65 * 1000), '1:05');
  assert.equal(Straights.formatDuration(3600 * 1000), '1:00:00');
});
