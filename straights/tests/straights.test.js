// Unit tests for the game logic. Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Straights = require('../straights.js');

// A fixed puzzle (generated with generatePuzzle('medium', createRng(7))).
// "##" = black, "#1" = black with digit 1, "." = empty, digit = given.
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
    regions: null,
  };
}

const PUZZLE = parse(LAYOUT);

test('the sample puzzle has exactly one solution', () => {
  assert.equal(Straights.countSolutions(PUZZLE, 10), 1);
  assert.deepEqual(Straights.solve(PUZZLE), SOLUTION);
});

test('the known solution is valid', () => {
  assert.deepEqual(Straights.getConflicts(PUZZLE, SOLUTION), []);
  assert.equal(Straights.isSolved(PUZZLE, SOLUTION), true);
});

test('the sample puzzle can be solved without guessing', () => {
  assert.equal(Straights.solvableWithoutGuessing(PUZZLE), true);
});

test('an incomplete board is not solved and has no conflicts', () => {
  const values = SOLUTION.slice();
  values[1] = 0;
  assert.equal(Straights.isSolved(PUZZLE, values), false);
  assert.deepEqual(Straights.getConflicts(PUZZLE, values), []);
});

test('duplicate digits in a row are a conflict', () => {
  const values = new Array(81).fill(0);
  values[1] = 6; // row 0 has the given 6 in column 5
  values[5] = 6;
  assert.deepEqual(Straights.getConflicts(PUZZLE, values), [1, 5]);
});

test('digits in black cells count for their row and column', () => {
  const values = new Array(81).fill(0);
  values[64] = 1; // row 7 has the black cell with the 1 in column 0
  assert.deepEqual(Straights.getConflicts(PUZZLE, values), [63, 64]);
});

test('a full compartment that is not a straight is a conflict', () => {
  const black = new Array(81).fill(true);
  black[0] = black[1] = black[2] = false; // a horizontal compartment of three cells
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

test('compartments are found horizontally and vertically', () => {
  const black = new Array(81).fill(true);
  black[0] = black[1] = black[9] = false;
  const comps = Straights.getCompartments(black).map(c => c.cells);
  assert.deepEqual(comps, [[0, 1], [0, 9], [9], [1]]);
});

test('a puzzle without a solution is detected', () => {
  const black = new Array(81).fill(true);
  black[0] = black[1] = false;
  const givens = new Array(81).fill(0);
  givens[0] = 1;
  givens[1] = 5; // 1 and 5 are not a straight
  const puzzle = { black, givens };
  assert.equal(Straights.countSolutions(puzzle, 2), 0);
  assert.equal(Straights.solve(puzzle), null);
});

// --- Generator ---

for (const difficulty of ['easy', 'medium', 'hard']) {
  test(`generator (${difficulty}) creates uniquely solvable puzzles`, () => {
    for (let seed = 1; seed <= 5; seed++) {
      const p = Straights.generatePuzzle(difficulty, Straights.createRng(seed));
      assert.equal(p.black.length, 81);
      assert.equal(Straights.countSolutions(p, 2), 1, `seed ${seed}`);
      assert.deepEqual(Straights.solve(p), p.solution, `seed ${seed}`);
      assert.equal(Straights.isSolved(p, p.solution), true, `seed ${seed}`);
      if (difficulty !== 'hard') {
        assert.equal(Straights.solvableWithoutGuessing(p), true, `seed ${seed}`);
      }
      // The pattern of black cells is point-symmetric.
      for (let i = 0; i < 81; i++) assert.equal(p.black[i], p.black[80 - i]);
    }
  });
}

test('easy puzzles have more givens than medium ones', () => {
  const count = p => p.givens.filter((g, i) => g && !p.black[i]).length;
  for (let seed = 1; seed <= 5; seed++) {
    const easy = Straights.generatePuzzle('easy', Straights.createRng(seed));
    const medium = Straights.generatePuzzle('medium', Straights.createRng(seed));
    assert.ok(count(easy) > count(medium), `seed ${seed}`);
  }
});

test('the generator is reproducible with a fixed seed', () => {
  const a = Straights.generatePuzzle('medium', Straights.createRng(42));
  const b = Straights.generatePuzzle('medium', Straights.createRng(42));
  assert.deepEqual(a, b);
});

// --- Puzzle IDs ---

test('ID of the sample puzzle', () => {
  assert.equal(Straights.puzzleToId(PUZZLE), ID);
  assert.deepEqual(Straights.puzzleFromId(ID), PUZZLE);
});

test('generated puzzles round-trip through the ID', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const p = Straights.generatePuzzle('medium', Straights.createRng(seed));
    const id = Straights.puzzleToId(p);
    assert.match(id, /^9[0-9a-zA-Z]+$/);
    assert.deepEqual(Straights.puzzleFromId(id), { black: p.black, givens: p.givens, regions: null });
  }
});

test('invalid IDs are rejected', () => {
  const invalid = [
    undefined,
    '',
    '9',
    '8' + ID.slice(1), // wrong prefix
    ID + 'x', // number too large for a 9×9 board
    ID.replace('-', '').slice(0, 20), // truncated: puzzle no longer unique
    '9-abc', // invalid characters
    '90', // empty white board: many solutions
  ];
  for (const id of invalid) {
    assert.equal(Straights.puzzleFromId(id), null, `ID ${JSON.stringify(id)}`);
  }
});

// --- Hints ---

/** Plays a puzzle using hints only and counts the techniques used. */
function playWithHints(puzzle) {
  const values = puzzle.givens.map((g, i) => (puzzle.black[i] ? 0 : g));
  const notes = new Array(81).fill(0);
  const used = {};
  for (let step = 0; step < 2000; step++) {
    const hint = Straights.getHint(puzzle, values, notes, puzzle.solution);
    if (!hint) return { values, used };
    used[hint.technique] = (used[hint.technique] || 0) + 1;
    assert.ok(hint.text.length > 0);
    assert.ok(hint.focus.length > 0);
    if (hint.place) values[hint.place.cell] = hint.place.digit;
    if (hint.eliminate) for (const e of hint.eliminate) notes[e.cell] = e.keep;
  }
  throw new Error('Hints never reach the end');
}

test('hints solve easy and medium puzzles without revealing cells', () => {
  for (const difficulty of ['easy', 'medium']) {
    for (let seed = 1; seed <= 5; seed++) {
      const p = Straights.generatePuzzle(difficulty, Straights.createRng(seed));
      const { values, used } = playWithHints(p);
      assert.equal(Straights.isSolved(p, values), true);
      assert.equal(used['No simple reasoning found'], undefined, `${difficulty} ${seed}`);
    }
  }
});

test('hints also lead to the solution for hard puzzles', () => {
  for (let seed = 1; seed <= 5; seed++) {
    const p = Straights.generatePuzzle('hard', Straights.createRng(seed));
    assert.equal(Straights.isSolved(p, playWithHints(p).values), true);
  }
});

test('hints never eliminate the correct digit and only place correct digits', () => {
  for (let seed = 1; seed <= 5; seed++) {
    const p = Straights.generatePuzzle('hard', Straights.createRng(seed));
    const values = p.givens.map((g, i) => (p.black[i] ? 0 : g));
    const notes = new Array(81).fill(0);
    for (;;) {
      const hint = Straights.getHint(p, values, notes);
      if (!hint) break;
      if (hint.place) {
        assert.equal(hint.place.digit, p.solution[hint.place.cell]);
        values[hint.place.cell] = hint.place.digit;
      }
      for (const e of hint.eliminate || []) {
        assert.equal(e.remove & (1 << p.solution[e.cell]), 0, hint.text.join(' '));
        notes[e.cell] = e.keep;
      }
    }
  }
});

test('hint detects a wrong digit', () => {
  const values = PUZZLE.givens.map((g, i) => (PUZZLE.black[i] ? 0 : g));
  values[1] = SOLUTION[1] === 1 ? 2 : 1;
  const hint = Straights.getHint(PUZZLE, values, new Array(81).fill(0));
  assert.equal(hint.technique, 'Mistake');
  assert.deepEqual(hint.clear, [1]);
});

test('hint detects notes without the correct digit', () => {
  const values = PUZZLE.givens.map((g, i) => (PUZZLE.black[i] ? 0 : g));
  const notes = new Array(81).fill(0);
  notes[1] = 1 << (SOLUTION[1] === 1 ? 2 : 1);
  const hint = Straights.getHint(PUZZLE, values, notes);
  assert.equal(hint.technique, 'Mistake in your notes');
  assert.deepEqual(hint.clearNotes, [1]);
});

test('hint: single candidate', () => {
  // Everything filled except (R1, C3): row 1 and column 3 leave only the 5.
  const values = SOLUTION.map((d, i) => (PUZZLE.black[i] ? 0 : d));
  values[2] = 0;
  const hint = Straights.getHint(PUZZLE, values, new Array(81).fill(0));
  assert.equal(hint.technique, 'Single candidate');
  assert.deepEqual(hint.place, { cell: 2, digit: 5 });
  assert.deepEqual(hint.text, [
    'Row 1 already contains 2, 3, 4, 6, 7, 8 and 9.',
    'Column 3 also contains the 1.',
    'So (R1, C3) can only be 5.',
  ]);
});

test('hint: narrowing the straight names the eliminated digits', () => {
  // A compartment of three cells with a 7: only straights 5–7, 6–8, 7–9 are possible.
  const black = new Array(81).fill(true);
  black[0] = black[1] = black[2] = false;
  const puzzle = { black, givens: new Array(81).fill(0) };
  puzzle.givens[0] = 7;
  const values = puzzle.givens.slice();
  const hint = Straights.getHint(puzzle, values, new Array(81).fill(0), [7, 8, 9].concat(new Array(78).fill(0)));
  assert.equal(hint.technique, 'Narrowing the straight');
  assert.deepEqual(hint.eliminate.map(e => e.cell), [1, 2]);
  for (const e of hint.eliminate) assert.equal(e.remove, 0b11110); // 1 to 4
});

test('no hint for a solved puzzle', () => {
  const values = SOLUTION.map((d, i) => (PUZZLE.black[i] ? 0 : d));
  assert.equal(Straights.getHint(PUZZLE, values, new Array(81).fill(0)), null);
});

// --- Jigsaw variant ---

// A fixed jigsaw puzzle (made by an earlier version of the generator).
// This ID must never change, otherwise shared links stop working.
const JIGSAW_ID =
  'jmklUdAsvqovfFdOkPMiURFPpf07vIcnDSKJoBOF09D7QkgAlf44EEG1RXK7ukqjD0d8fz0OuigYxttaaSRPVdQRgB8Z4YzMztMe';

test('the sample jigsaw puzzle loads from its ID and has exactly one solution', () => {
  const p = Straights.puzzleFromId(JIGSAW_ID);
  assert.ok(p);
  assert.equal(p.regions.length, 81);
  assert.equal(Straights.countSolutions(p, 10), 1);
  assert.equal(Straights.puzzleToId(p), JIGSAW_ID);
});

test('random regions are nine connected regions of nine cells', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const regions = Straights.randomRegions(Straights.createRng(seed));
    const sizes = new Array(9).fill(0);
    for (const r of regions) sizes[r]++;
    assert.deepEqual(sizes, new Array(9).fill(9));
    assert.ok(Straights.regionsAreConnected(regions));
  }
});

test('duplicate digits in a region are a conflict', () => {
  const p = Straights.puzzleFromId(JIGSAW_ID);
  // Cells 1 and 9 are in the same region, but in different rows and columns.
  assert.equal(p.regions[1], p.regions[9]);
  const values = p.givens.map((g, i) => (p.black[i] ? 0 : g));
  values[1] = values[9] = 5;
  assert.deepEqual(Straights.getConflicts(p, values).filter(i => i === 1 || i === 9), [1, 9]);
});

test('digits in black cells count for their region', () => {
  const black = new Array(81).fill(true);
  black[1] = false; // a single white cell
  const regions = Straights.randomRegions(Straights.createRng(1));
  const blackInRegion = regions.findIndex((r, i) => i !== 1 && r === regions[1]);
  const givens = new Array(81).fill(0);
  givens[blackInRegion] = 4;
  const puzzle = { black, givens, regions };
  const values = new Array(81).fill(0);
  values[1] = 4;
  assert.ok(Straights.getConflicts(puzzle, values).includes(1));
});

for (const difficulty of ['easy', 'medium', 'hard']) {
  test(`jigsaw generator (${difficulty}) creates uniquely solvable puzzles`, () => {
    for (let seed = 1; seed <= 3; seed++) {
      const p = Straights.generatePuzzle(difficulty, Straights.createRng(seed), { jigsaw: true });
      assert.ok(Straights.regionsAreConnected(p.regions));
      assert.equal(Straights.countSolutions(p, 2), 1, `seed ${seed}`);
      assert.equal(Straights.isSolved(p, p.solution), true, `seed ${seed}`);
      if (difficulty !== 'hard') assert.equal(Straights.solvableWithoutGuessing(p), true, `seed ${seed}`);
      const id = Straights.puzzleToId(p);
      assert.match(id, /^j[0-9a-zA-Z]+$/);
      assert.ok(Straights.puzzleFromId(id), `seed ${seed}`);
    }
  });
}

test('hints solve easy and medium jigsaw puzzles without revealing cells', () => {
  for (const difficulty of ['easy', 'medium']) {
    for (let seed = 1; seed <= 3; seed++) {
      const p = Straights.generatePuzzle(difficulty, Straights.createRng(seed), { jigsaw: true });
      const { values, used } = playWithHints(p);
      assert.equal(Straights.isSolved(p, values), true);
      assert.equal(used['No simple reasoning found'], undefined, `${difficulty} ${seed}`);
    }
  }
});

test('jigsaw hints never eliminate the correct digit', () => {
  for (let seed = 1; seed <= 3; seed++) {
    const p = Straights.generatePuzzle('hard', Straights.createRng(seed), { jigsaw: true });
    const values = p.givens.map((g, i) => (p.black[i] ? 0 : g));
    const notes = new Array(81).fill(0);
    for (;;) {
      const hint = Straights.getHint(p, values, notes, p.solution);
      if (!hint) break;
      if (hint.place) {
        assert.equal(hint.place.digit, p.solution[hint.place.cell]);
        values[hint.place.cell] = hint.place.digit;
      }
      for (const e of hint.eliminate || []) {
        assert.equal(e.remove & (1 << p.solution[e.cell]), 0, hint.text.join(' '));
        notes[e.cell] = e.keep;
      }
    }
  }
});

test('invalid jigsaw IDs are rejected', () => {
  const invalid = [
    'j0', // all cells in region 0
    JIGSAW_ID.slice(0, -1), // truncated
    JIGSAW_ID + '0', // number too large
  ];
  for (const id of invalid) {
    assert.equal(Straights.puzzleFromId(id), null, `ID ${JSON.stringify(id)}`);
  }
});

// --- Difficulty rating ---

test('rating solves the puzzle and counts the available hints in every step', () => {
  const p = Straights.generatePuzzle('medium', Straights.createRng(2));
  const { steps, summary } = Straights.rateDifficulty(p, p.solution);
  assert.ok(steps.length > 10);
  assert.equal(summary.steps, steps.length);
  assert.equal(summary.placements + summary.eliminations, steps.length);
  const whiteEmpty = p.givens.filter((g, i) => !p.black[i] && !g).length;
  assert.equal(summary.placements, whiteEmpty); // every empty cell gets exactly one placement
  for (const step of steps) {
    assert.ok(step.options >= 1);
    assert.ok(step.simplestOptions >= 1 && step.simplestOptions <= step.options);
    const total = Object.values(step.techniques).reduce((a, b) => a + b, 0);
    assert.equal(total, step.options);
  }
});

test('the applied hint is always the simplest one available', () => {
  const p = Straights.generatePuzzle('medium', Straights.createRng(4), { jigsaw: true });
  const levels = Object.fromEntries(Straights.TECHNIQUES.map(t => [t.name, t.level]));
  for (const step of Straights.rateDifficulty(p, p.solution).steps) {
    for (const name of Object.keys(step.techniques)) assert.ok(levels[name] >= step.level, name);
  }
});

test('easy puzzles are rated easier than hard ones', () => {
  for (let seed = 1; seed <= 3; seed++) {
    const easy = Straights.generatePuzzle('easy', Straights.createRng(seed));
    const hard = Straights.generatePuzzle('hard', Straights.createRng(seed));
    const e = Straights.rateDifficulty(easy, easy.solution).summary;
    const h = Straights.rateDifficulty(hard, hard.solution).summary;
    assert.equal(e.reveals, 0);
    assert.ok(e.hardest.level <= 3, `seed ${seed}`);
    assert.ok(h.hardest.level > e.hardest.level, `seed ${seed}`);
  }
});

test('every step compares the available hints with the open cells', () => {
  const p = Straights.generatePuzzle('hard', Straights.createRng(3), { jigsaw: true });
  const { steps, summary } = Straights.rateDifficulty(p, p.solution);
  let narrow = 0;
  for (const step of steps) {
    assert.ok(step.ratio >= 0 && step.ratio <= 1);
    if (step.level < 10) assert.ok(step.ratio > 0);
    assert.equal(step.ratio, Math.min(1, step.options / step.openCells));
    assert.equal(step.narrow, step.level < 10 && step.ratio < 0.1);
    if (step.narrow) narrow++;
  }
  assert.equal(summary.narrowSteps, narrow);
  if (summary.narrowest) {
    const min = Math.min(...steps.filter(s => s.level < 10).map(s => s.ratio));
    assert.equal(summary.narrowest.ratio, min);
  }
  // The last steps are not narrow just because few cells are left.
  assert.ok(!steps[steps.length - 1].narrow);
});

test('position labels follow the hint ratio', () => {
  assert.equal(Straights.positionLabel(1, 30), 'Easy');
  assert.equal(Straights.positionLabel(0.5, 20), 'Easy');
  assert.equal(Straights.positionLabel(0.3, 12), 'Medium');
  assert.equal(Straights.positionLabel(0.15, 6), 'Hard');
  assert.equal(Straights.positionLabel(0.05, 2), 'Very hard');
  assert.equal(Straights.positionLabel(0, 0), 'No hint technique applies');
});

test('assessPosition rates the current position', () => {
  const p = Straights.puzzleFromId(ID);
  const values = p.givens.map((g, i) => (p.black[i] ? 0 : g));
  const notes = new Array(81).fill(0);
  const pos = Straights.assessPosition(p, values, notes);
  const open = values.filter((v, i) => !p.black[i] && !v).length;
  assert.equal(pos.openCells, open);
  assert.equal(pos.options, Straights.getAllHints(p, values, notes).hints.length);
  assert.equal(pos.ratio, Math.min(1, pos.options / open));
  assert.equal(pos.label, Straights.positionLabel(pos.ratio, pos.options));
  assert.ok(pos.simplest && pos.simplest.level >= 1);
  const solved = SOLUTION.map((d, i) => (p.black[i] ? 0 : d));
  assert.equal(Straights.assessPosition(p, solved, notes).label, 'Solved');
});

test('getAllHints contains the hint that getHint returns', () => {
  const p = Straights.puzzleFromId(ID);
  const values = p.givens.map((g, i) => (p.black[i] ? 0 : g));
  const notes = new Array(81).fill(0);
  const hint = Straights.getHint(p, values, notes, SOLUTION);
  const { hints } = Straights.getAllHints(p, values, notes);
  assert.ok(hints.some(h => h.technique === hint.technique && h.text.join() === hint.text.join()));
});

// --- Browser cache ---

test('index.html loads straights.js with the current version tag', () => {
  // Browsers cache straights.js. When the file changes, the tag in index.html must
  // change too, otherwise the new page runs with the old script.
  const dir = path.join(__dirname, '..');
  const hash = crypto
    .createHash('sha256')
    .update(fs.readFileSync(path.join(dir, 'straights.js')))
    .digest('hex')
    .slice(0, 10);
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  assert.ok(
    html.includes(`<script src="straights.js?v=${hash}"></script>`),
    `straights/index.html must contain: <script src="straights.js?v=${hash}"></script>`
  );
});

// --- Timer display ---

test('durations are shown as m:ss or h:mm:ss', () => {
  assert.equal(Straights.formatDuration(0), '0:00');
  assert.equal(Straights.formatDuration(65 * 1000), '1:05');
  assert.equal(Straights.formatDuration(3600 * 1000), '1:00:00');
});
