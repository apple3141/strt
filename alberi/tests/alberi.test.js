// Unit tests for the game logic. Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const Alberi = require('../alberi.js');

// A fixed 5×5 puzzle with exactly one solution (generated with seed 7):
// trees at (0,3) (1,0) (2,2) (3,4) (4,1).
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

test('the known solution is valid', () => {
  assert.deepEqual(Alberi.getConflicts(PUZZLE, SOLUTION), []);
  assert.equal(Alberi.isSolved(PUZZLE, SOLUTION), true);
});

test('the sample puzzle has exactly one solution', () => {
  assert.equal(Alberi.countSolutions(PUZZLE, 10), 1);
  assert.deepEqual(Alberi.solve(PUZZLE), SOLUTION);
});

test('an incomplete board is not solved', () => {
  assert.equal(Alberi.isSolved(PUZZLE, SOLUTION.slice(0, 4)), false);
});

test('two trees in the same row are a conflict', () => {
  const trees = [{ row: 0, col: 0 }, { row: 0, col: 3 }];
  assert.equal(Alberi.getConflicts(PUZZLE, trees).length, 2);
});

test('two trees in the same column are a conflict', () => {
  const trees = [{ row: 0, col: 4 }, { row: 3, col: 4 }];
  assert.equal(Alberi.getConflicts(PUZZLE, trees).length, 2);
});

test('two trees in the same region are a conflict', () => {
  // (2,0) and (4,2) are both in region 4, in different rows and columns, not touching.
  const trees = [{ row: 2, col: 0 }, { row: 4, col: 2 }];
  assert.equal(Alberi.getConflicts(PUZZLE, trees).length, 2);
});

test('diagonally adjacent trees are a conflict', () => {
  const trees = [{ row: 1, col: 2 }, { row: 2, col: 3 }];
  assert.equal(Alberi.getConflicts(PUZZLE, trees).length, 2);
});

test('only the affected trees are reported as conflicts', () => {
  const trees = [{ row: 0, col: 0 }, { row: 0, col: 2 }, { row: 2, col: 4 }];
  assert.deepEqual(Alberi.getConflicts(PUZZLE, trees), [
    { row: 0, col: 0 },
    { row: 0, col: 2 },
  ]);
});

test('a puzzle without a solution is detected', () => {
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

test('the random number generator is reproducible with the same seed', () => {
  const a = Alberi.generatePuzzle(7, Alberi.createRng(42));
  const b = Alberi.generatePuzzle(7, Alberi.createRng(42));
  assert.deepEqual(a, b);
});

for (const size of [4, 5, 6, 7, 8, 9, 10]) {
  test(`generated ${size}×${size} puzzles are valid and unique`, () => {
    for (let seed = 1; seed <= 15; seed++) {
      const puzzle = Alberi.generatePuzzle(size, Alberi.createRng(seed));
      const regionIds = new Set(puzzle.regions.flat());
      assert.equal(regionIds.size, size, 'as many regions as rows');
      assert.ok(Alberi.regionsAreConnected(puzzle), 'regions are connected');
      assert.ok(Alberi.isSolved(puzzle, puzzle.solution), 'included solution is valid');
      assert.equal(Alberi.countSolutions(puzzle, 2), 1, 'exactly one solution');
    }
  });
}

test('boards that are too small are rejected', () => {
  assert.throws(() => Alberi.generatePuzzle(3));
});

// --- Puzzle IDs for sharing ---

test('a puzzle has a fixed ID (shared links stay valid)', () => {
  // This ID must never change, otherwise old links stop working.
  assert.equal(Alberi.puzzleToId(PUZZLE), '52Cxr1dr7Y');
});

test('the ID yields the same puzzle again', () => {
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

test('renumbered regions give the same ID', () => {
  const swap = { 0: 4, 1: 3, 2: 2, 3: 1, 4: 0 };
  const renamed = {
    size: 5,
    regions: PUZZLE.regions.map((row) => row.map((id) => swap[id])),
  };
  assert.equal(Alberi.puzzleToId(renamed), Alberi.puzzleToId(PUZZLE));
});

for (const size of [4, 5, 6, 7, 8, 9, 10]) {
  test(`IDs of ${size}×${size} puzzles round-trip`, () => {
    for (let seed = 1; seed <= 10; seed++) {
      const generated = Alberi.generatePuzzle(size, Alberi.createRng(seed));
      const id = Alberi.puzzleToId(generated);
      assert.match(id, /^[0-9a-zA-Z]+$/, 'only letters and digits (URL-safe)');
      const loaded = Alberi.puzzleFromId(id);
      assert.ok(loaded, `ID ${id} is read`);
      assert.equal(loaded.size, size);
      assert.equal(Alberi.puzzleToId(loaded), id);
      assert.ok(Alberi.isSolved(loaded, generated.solution), 'the solution still fits');
    }
  });
}

test('invalid IDs are rejected', () => {
  const invalid = [
    undefined,
    '',
    '5',
    '5-abc', // invalid characters
    '3abc', // too small
    'b0000', // too large (11)
    '52Cxr1dr7Y0', // number too large for a 5×5 board
    '52Cxr1dr7Z', // board corrupted: regions no longer fit
    '5dxPbmeCKi', // valid board, but 7 solutions
    '50', // only one region
  ];
  for (const id of invalid) {
    assert.equal(Alberi.puzzleFromId(id), null, `ID ${JSON.stringify(id)}`);
  }
});

// --- Two-tree variant ---

test('two trees per row, column and region are allowed in the two-tree variant', () => {
  const puzzle = { ...PUZZLE, trees: 2 };
  // (0,3) and (0,0): same row, not touching – fine with two trees, a conflict with one.
  const pair = [{ row: 0, col: 0 }, { row: 0, col: 3 }];
  assert.deepEqual(Alberi.getConflicts(puzzle, pair), []);
  assert.equal(Alberi.getConflicts(PUZZLE, pair).length, 2);
});

test('a third tree in a row is a conflict in the two-tree variant', () => {
  const puzzle = { ...PUZZLE, trees: 2 };
  const trees = [{ row: 0, col: 0 }, { row: 0, col: 2 }, { row: 0, col: 4 }];
  assert.equal(Alberi.getConflicts(puzzle, trees).length, 3);
});

test('touching trees are a conflict in the two-tree variant', () => {
  const puzzle = { ...PUZZLE, trees: 2 };
  const trees = [{ row: 1, col: 1 }, { row: 2, col: 2 }];
  assert.equal(Alberi.getConflicts(puzzle, trees).length, 2);
});

test('the two-tree variant is only offered from 8×8 to 10×10', () => {
  assert.throws(() => Alberi.generatePuzzle(7, Alberi.createRng(1), 2));
  assert.throws(() => Alberi.generatePuzzle(11, Alberi.createRng(1), 2));
});

for (const size of [8, 9, 10]) {
  test(`generated two-tree ${size}×${size} puzzles are valid, unique and shareable`, () => {
    for (let seed = 1; seed <= 6; seed++) {
      const puzzle = Alberi.generatePuzzle(size, Alberi.createRng(seed), 2);
      assert.equal(puzzle.trees, 2);
      assert.equal(new Set(puzzle.regions.flat()).size, size, 'as many regions as rows');
      assert.ok(Alberi.regionsAreConnected(puzzle), 'regions are connected');
      assert.equal(puzzle.solution.length, 2 * size);
      assert.ok(Alberi.isSolved(puzzle, puzzle.solution), 'included solution is valid');
      assert.equal(Alberi.countSolutions(puzzle, 2), 1, 'exactly one solution');

      const id = Alberi.puzzleToId(puzzle);
      assert.match(id, /^2[89a][0-9a-zA-Z]+$/);
      const loaded = Alberi.puzzleFromId(id);
      assert.ok(loaded, `ID ${id} is read`);
      assert.equal(loaded.trees, 2);
      assert.ok(Alberi.isSolved(loaded, puzzle.solution), 'the solution still fits');
      // Read as a classic puzzle (without the prefix), the same board is not valid.
      assert.equal(Alberi.puzzleFromId(id.slice(1)), null);
    }
  });
}

test('invalid two-tree IDs are rejected', () => {
  for (const id of ['2', '25', '2b0000', '252Cxr1dr7Y']) {
    assert.equal(Alberi.puzzleFromId(id), null, `ID ${JSON.stringify(id)}`);
  }
});

// --- Difficulty rating ---

test('the sample puzzle is rated very easy and solved by logic', () => {
  const rating = Alberi.rateDifficulty(PUZZLE);
  assert.equal(rating.level, 'very-easy');
  assert.equal(rating.solved, true);
  assert.deepEqual(rating.trees, SOLUTION);
});

for (const [trees, sizes] of [[1, [5, 8, 10]], [2, [8, 10]]]) {
  for (const size of sizes) {
    test(`the rating solves ${trees}-tree ${size}×${size} puzzles correctly`, () => {
      for (let seed = 1; seed <= 4; seed++) {
        const puzzle = Alberi.generatePuzzle(size, Alberi.createRng(seed), trees);
        const rating = Alberi.rateDifficulty(puzzle);
        assert.ok(Alberi.LEVELS.includes(rating.level));
        assert.equal(rating.solved, true, 'solved without guessing');
        // Every deduction must be right: the trees found are the solution.
        assert.deepEqual(rating.trees, puzzle.solution);
      }
    });
  }
}

test('there are five difficulty levels', () => {
  assert.deepEqual(Alberi.LEVELS, ['very-easy', 'easy', 'medium', 'hard', 'very-hard']);
});

test('the score limits of the levels follow each other without gaps', () => {
  for (const trees of [1, 2]) {
    let low = 0;
    for (const level of Alberi.LEVELS) {
      const range = Alberi.levelRange(level, trees);
      assert.equal(range.low, low, `${level} with ${trees} tree(s) starts where the level before ends`);
      assert.ok(range.high > range.low);
      low = range.high;
    }
    assert.equal(low, Infinity, 'the hardest level has no limit');
  }
  assert.deepEqual(Alberi.levelRange('easy', 1), { low: 5, high: 15 });
  assert.deepEqual(Alberi.levelRange('easy', 2), { low: 20, high: 60 });
});

test('the rating spreads classic puzzles over all five levels', () => {
  const levels = new Set();
  for (const size of [5, 6, 7, 8, 9, 10]) {
    for (let seed = 1; seed <= 40; seed++) {
      levels.add(Alberi.rateDifficulty(Alberi.generatePuzzle(size, Alberi.createRng(seed))).level);
    }
  }
  assert.deepEqual([...levels].sort(), [...Alberi.LEVELS].sort());
});

test('the rating reports a score and the steps per technique', () => {
  const rating = Alberi.rateDifficulty(Alberi.generatePuzzle(10, Alberi.createRng(3), 2));
  assert.ok(rating.score > 0);
  assert.ok(Object.values(rating.steps).every((n) => Number.isInteger(n) && n >= 0));
});

test('a puzzle of the wanted difficulty can be searched for', () => {
  for (const [size, trees, level] of [
    [6, 1, 'very-easy'],
    [8, 1, 'easy'],
    [8, 1, 'medium'],
    [7, 1, 'hard'],
    [8, 1, 'very-hard'],
    [8, 2, 'very-easy'],
    [9, 2, 'hard'],
    [9, 2, 'very-hard'],
  ]) {
    const found = Alberi.searchPuzzle(size, trees, level, Alberi.createRng(5), 1000);
    assert.equal(found.matched, true, `${level} ${size}×${size} with ${trees} tree(s)`);
    assert.equal(found.rating.level, level);
    assert.deepEqual(found.rating, Alberi.rateDifficulty(found.puzzle));
    assert.equal(Alberi.countSolutions(found.puzzle, 2), 1);
  }
});

test('the search can be continued and returns the closest puzzle if none matches', () => {
  const rng = Alberi.createRng(9);
  let best = null;
  for (let part = 0; part < 3; part++) best = Alberi.searchPuzzle(5, 1, 'hard', rng, 5, best);
  // 5×5 puzzles are practically never hard: the hardest one found is returned.
  assert.equal(best.matched, false);
  assert.notEqual(best.rating.level, 'hard');
  assert.ok(best.puzzle.size === 5);
});

// --- Saved boards ---

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
  };
}

test('a board in progress is saved and loaded again', () => {
  const storage = memoryStorage();
  const cells = PUZZLE.regions.map((row) => row.map(() => 0));
  cells[0][3] = 2;
  cells[1][1] = 1;
  cells[4][4] = 3;
  Alberi.saveBoard(storage, '52Cxr1dr7Y', { cells, elapsed: 61234, undo: [[0, 3, 0], [1, 1, 0]] });
  assert.deepEqual(Alberi.loadBoard(storage, '52Cxr1dr7Y', 5), {
    cells,
    elapsed: 61234,
    undo: [[0, 3, 0], [1, 1, 0]],
  });
  assert.equal(Alberi.loadBoard(storage, 'other', 5), null);
});

test('a saved board is removed with null', () => {
  const storage = memoryStorage();
  const cells = PUZZLE.regions.map((row) => row.map(() => 1));
  Alberi.saveBoard(storage, 'a', { cells, elapsed: 5, undo: [] });
  Alberi.saveBoard(storage, 'a', null);
  assert.equal(Alberi.loadBoard(storage, 'a', 5), null);
});

test('only the most recent boards are kept', () => {
  const storage = memoryStorage();
  const cells = PUZZLE.regions.map((row) => row.map(() => 1));
  const realNow = Date.now;
  try {
    for (let i = 0; i < Alberi.MAX_SAVED_BOARDS + 5; i++) {
      Date.now = () => 1000 + i;
      Alberi.saveBoard(storage, `id${i}`, { cells, elapsed: i, undo: [] });
    }
  } finally {
    Date.now = realNow;
  }
  const kept = Object.keys(JSON.parse(storage.getItem(Alberi.BOARDS_KEY)));
  assert.equal(kept.length, Alberi.MAX_SAVED_BOARDS);
  assert.equal(Alberi.loadBoard(storage, 'id0', 5), null, 'the oldest board is gone');
  assert.ok(Alberi.loadBoard(storage, `id${Alberi.MAX_SAVED_BOARDS + 4}`, 5), 'the newest board is kept');
});

test('solved boards are kept separately and do not push out boards in progress', () => {
  const storage = memoryStorage();
  const cells = PUZZLE.regions.map((row) => row.map(() => 0));
  SOLUTION.forEach(({ row, col }) => { cells[row][col] = 2; });
  const realNow = Date.now;
  try {
    Date.now = () => 1;
    Alberi.saveBoard(storage, 'open', { cells, elapsed: 7, undo: [[0, 0, 1]] });
    for (let i = 0; i < Alberi.MAX_SOLVED_BOARDS + 2; i++) {
      Date.now = () => 1000 + i;
      Alberi.saveBoard(storage, `solved${i}`, { cells, elapsed: 80000, undo: [[0, 0, 1]], solved: true });
    }
  } finally {
    Date.now = realNow;
  }
  assert.ok(Alberi.loadBoard(storage, 'open', 5), 'the board in progress is still there');
  assert.equal(Alberi.loadBoard(storage, 'solved0', 5), null, 'the oldest solved board is gone');
  assert.equal(Object.keys(JSON.parse(storage.getItem(Alberi.BOARDS_KEY))).length, Alberi.MAX_SOLVED_BOARDS + 1);
  assert.deepEqual(Alberi.loadBoard(storage, `solved${Alberi.MAX_SOLVED_BOARDS}`, 5), { cells, elapsed: 80000, undo: [] });
});

test('broken or unfitting saved boards are ignored', () => {
  const storage = memoryStorage();
  storage.setItem(Alberi.BOARDS_KEY, '{oops');
  assert.equal(Alberi.loadBoard(storage, 'a', 5), null);
  storage.setItem(Alberi.BOARDS_KEY, JSON.stringify({ a: { cells: '0123', elapsed: 3 } }));
  assert.equal(Alberi.loadBoard(storage, 'a', 5), null, 'wrong size');
  storage.setItem(Alberi.BOARDS_KEY, JSON.stringify({ a: { cells: '9'.repeat(25) } }));
  assert.equal(Alberi.loadBoard(storage, 'a', 5), null, 'invalid cell values');
  storage.setItem(Alberi.BOARDS_KEY, JSON.stringify({ a: { cells: '0'.repeat(25), elapsed: -4, undo: [[9, 0, 1], [1, 1, 2], 'x'] } }));
  assert.deepEqual(Alberi.loadBoard(storage, 'a', 5).undo, [[1, 1, 2]], 'invalid undo steps are dropped');
  assert.equal(Alberi.loadBoard(storage, 'a', 5).elapsed, 0);
  assert.equal(Alberi.loadBoard(null, 'a', 5), null, 'no storage');
  assert.equal(Alberi.saveBoard(null, 'a', null), false);
});

// --- Torus ("Free play kamel mod 1") ---

test('on a torus, trees touch across the edges and corners', () => {
  const flat = { size: 5, regions: PUZZLE.regions.map((_, r) => PUZZLE.regions.map(() => r)) };
  const torus = { ...flat, torus: true };
  const pairs = [
    [{ row: 1, col: 0 }, { row: 2, col: 4 }], // left and right edge
    [{ row: 0, col: 1 }, { row: 4, col: 2 }], // top and bottom edge
    [{ row: 0, col: 0 }, { row: 4, col: 4 }], // opposite corners
  ];
  for (const pair of pairs) {
    assert.equal(Alberi.getConflicts(flat, pair).length, 0);
    assert.equal(Alberi.getConflicts(torus, pair).length, 2);
  }
  assert.equal(Alberi.getConflicts(torus, [{ row: 0, col: 0 }, { row: 1, col: 3 }]).length, 0);
});

test('on a torus, regions may cross the edge', () => {
  const regions = [
    [0, 1, 1, 0],
    [2, 1, 1, 2],
    [2, 3, 3, 2],
    [0, 3, 3, 0],
  ];
  assert.equal(Alberi.regionsAreConnected({ size: 4, regions }), false);
  assert.equal(Alberi.regionsAreConnected({ size: 4, regions, torus: true }), true);
});

test('torus boards are offered wherever trees fit at all', () => {
  // With one region per row, only the tree rules count.
  const anyPlacement = (size, trees) => Alberi.countSolutions({
    size, trees, torus: true, regions: Array.from({ length: size }, (_, r) => new Array(size).fill(r)),
  }, 1);
  for (const trees of [1, 2]) {
    const { min, max } = Alberi.TORUS_SIZES[trees];
    for (let size = 4; size < min; size++) assert.equal(anyPlacement(size, trees), 0, `${size}×${size}, ${trees}`);
    for (let size = min; size <= max; size++) assert.equal(anyPlacement(size, trees), 1, `${size}×${size}, ${trees}`);
    assert.throws(() => Alberi.generatePuzzle(min - 1, Alberi.createRng(1), trees, true));
  }
});

for (const [trees, size] of [[1, 5], [1, 6], [1, 7], [1, 8], [1, 9], [1, 10], [2, 9], [2, 10]]) {
  test(`generated ${trees}-tree ${size}×${size} torus puzzles are valid, unique and shareable`, () => {
    let crossing = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const puzzle = Alberi.generatePuzzle(size, Alberi.createRng(seed), trees, true);
      assert.equal(puzzle.torus, true);
      assert.equal(new Set(puzzle.regions.flat()).size, size);
      assert.ok(Alberi.regionsAreConnected(puzzle));
      if (!Alberi.regionsAreConnected({ ...puzzle, torus: false })) crossing++;
      assert.ok(Alberi.isSolved(puzzle, puzzle.solution));
      assert.equal(Alberi.countSolutions(puzzle, 2), 1);

      const id = Alberi.puzzleToId(puzzle);
      assert.match(id, trees === 2 ? /^t2[9a]/ : /^t[5-9a]/);
      const loaded = Alberi.puzzleFromId(id);
      assert.equal(loaded.torus, true);
      assert.equal(Alberi.puzzleToId(loaded), id);
      assert.ok(Alberi.isSolved(loaded, puzzle.solution));
    }
    assert.ok(crossing > 0, 'some regions cross the edge');
  });
}

test('the rating solves torus puzzles correctly', () => {
  for (const [size, trees] of [[7, 1], [9, 1], [9, 2]]) {
    for (let seed = 1; seed <= 5; seed++) {
      const puzzle = Alberi.generatePuzzle(size, Alberi.createRng(seed), trees, true);
      const rating = Alberi.rateDifficulty(puzzle);
      assert.equal(rating.solved, true);
      assert.deepEqual(rating.trees, puzzle.solution);
    }
  }
});

test('torus puzzles of a wanted difficulty can be searched for', () => {
  const found = Alberi.searchPuzzle(8, 1, 'hard', Alberi.createRng(3), 400, null, true);
  assert.equal(found.matched, true);
  assert.equal(found.puzzle.torus, true);
});

test('invalid torus IDs are rejected', () => {
  for (const id of ['t', 't2', 't5', 't29', 't40', 't28abc', 't52Cxr1dr7Z', 'tt52Cxr1dr7Y']) {
    assert.equal(Alberi.puzzleFromId(id), null, id);
  }
});

// --- Browser cache ---

test('index.html loads alberi.js with the current version tag', () => {
  // Browsers cache alberi.js. When the file changes, the tag in index.html must
  // change too, otherwise the new page runs with the old script.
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
    `alberi/index.html must contain: <script src="alberi.js?v=${hash}"></script>`
  );
});

// --- Timer display ---

test('durations are shown as m:ss or h:mm:ss', () => {
  assert.equal(Alberi.formatDuration(0), '0:00');
  assert.equal(Alberi.formatDuration(999), '0:00');
  assert.equal(Alberi.formatDuration(1000), '0:01');
  assert.equal(Alberi.formatDuration(65 * 1000), '1:05');
  assert.equal(Alberi.formatDuration(59 * 60 * 1000 + 59 * 1000), '59:59');
  assert.equal(Alberi.formatDuration(3600 * 1000), '1:00:00');
  assert.equal(Alberi.formatDuration((2 * 3600 + 3 * 60 + 4) * 1000), '2:03:04');
  assert.equal(Alberi.formatDuration(-5), '0:00');
});

test('durations in words for sharing', () => {
  const words = (seconds) => Alberi.durationInWords(seconds * 1000);
  assert.equal(words(0.4), '1 second');
  assert.equal(words(45), '45 seconds');
  assert.equal(words(60), '1 minute');
  assert.equal(words(80), '1 minute 20');
  assert.equal(words(125), '2 minutes 5');
  assert.equal(words(3600), '1 hour');
  assert.equal(words(2 * 3600 + 60 + 9), '2 hours 1 minute');
});

test('the share text contains the time and the link', () => {
  assert.equal(
    Alberi.shareText(80000, 'https://example.org/alberi/52Cxr1dr7Y'),
    'Hey, I solved this Alberi in 1 minute 20, try it yourself: https://example.org/alberi/52Cxr1dr7Y'
  );
});

const ruledOut = (puzzle, trees) =>
  Alberi.cellsRuledOut(puzzle, trees).map(({ row, col }) => `${row}${col}`).join(' ');
const boardOf = (size, more) => ({
  size, regions: Array.from({ length: size }, (_, r) => new Array(size).fill(r)), ...more,
});

test('auto-fill: cells next to a tree and in its row and column are ruled out', () => {
  assert.equal(ruledOut(boardOf(5), []), '');
  assert.equal(ruledOut(boardOf(5), [{ row: 1, col: 1 }]), '00 01 02 10 12 13 14 20 21 22 31 41');
});

test('auto-fill: the rest of a region is ruled out once it has all its trees', () => {
  // Region 0 also has the cells (4, 3) and (4, 4), away from the tree at (0, 0).
  const regions = [
    [0, 1, 1, 1, 1],
    [0, 1, 2, 2, 2],
    [0, 3, 3, 3, 2],
    [0, 4, 4, 3, 3],
    [0, 0, 0, 0, 0],
  ];
  const tree = [{ row: 0, col: 0 }];
  assert.equal(ruledOut({ size: 5, regions }, tree), '01 02 03 04 10 11 20 30 40 41 42 43 44');
  assert.equal(ruledOut({ size: 5, regions, trees: 2 }, tree), '01 10 11');
  assert.equal(
    ruledOut({ size: 5, regions, trees: 2 }, [...tree, { row: 4, col: 3 }]),
    '01 10 11 20 30 32 33 34 40 41 42 44'
  );
});

test('auto-fill: on a torus also across the edge', () => {
  assert.equal(ruledOut(boardOf(5), [{ row: 0, col: 0 }]), '01 02 03 04 10 11 20 30 40');
  assert.equal(ruledOut(boardOf(5, { torus: true }), [{ row: 0, col: 0 }]), '01 02 03 04 10 11 14 20 30 40 41 44');
});

test('auto-fill: with two trees, rows and columns only once both are placed', () => {
  const board = boardOf(8, { trees: 2 });
  assert.equal(ruledOut(board, [{ row: 0, col: 0 }]), '01 10 11');
  assert.equal(ruledOut(board, [{ row: 0, col: 0 }, { row: 0, col: 4 }]), '01 02 03 05 06 07 10 11 13 14 15');
});

test('auto-fill never rules out a tree of the solution', () => {
  for (const [size, trees, torus] of [[7, 1, false], [8, 1, true], [8, 2, false], [9, 2, true]]) {
    const puzzle = Alberi.generatePuzzle(size, Alberi.createRng(size), trees, torus);
    const all = puzzle.solution.map(({ row, col }) => `${row}${col}`);
    for (let n = 0; n <= all.length; n++) {
      const out = ruledOut(puzzle, puzzle.solution.slice(0, n)).split(' ');
      assert.ok(!all.some((cell) => out.includes(cell)), `${size}, ${trees}, ${torus}, ${n}`);
    }
    assert.equal(ruledOut(puzzle, puzzle.solution).split(' ').length, size * size - all.length);
  }
});

test('linked undo steps are saved, other fourth entries are dropped', () => {
  const storage = memoryStorage();
  const cells = PUZZLE.regions.map((row) => row.map(() => 1));
  Alberi.saveBoard(storage, 'a', { cells, elapsed: 1, undo: [[0, 0, 0], [0, 1, 0, 1], [0, 2, 0, 7]] });
  assert.deepEqual(Alberi.loadBoard(storage, 'a', 5).undo, [[0, 0, 0], [0, 1, 0, 1]]);
});

test('reduce: rows and columns with all their trees are removed', () => {
  const board = { size: 5, regions: PUZZLE.regions };
  const all = [0, 1, 2, 3, 4];
  assert.deepEqual(Alberi.remainingLines(board, []), { rows: all, cols: all });
  for (let n = 0; n < SOLUTION.length; n++) {
    const placed = SOLUTION.slice(0, n);
    const { rows, cols } = Alberi.remainingLines(board, placed);
    assert.deepEqual(rows, all.filter((r) => !placed.some((t) => t.row === r)));
    assert.deepEqual(cols, all.filter((c) => !placed.some((t) => t.col === c)));
  }
  const end = Alberi.remainingLines(board, SOLUTION);
  assert.equal(end.rows.length, 1);
  assert.equal(end.cols.length, 1);
  assert.ok(SOLUTION.some((t) => t.row === end.rows[0] && t.col === end.cols[0]), 'a tree is left');
});

test('reduce: with two trees, a line is removed once both are placed', () => {
  const puzzle = Alberi.generatePuzzle(8, Alberi.createRng(1), 2);
  const sorted = [...puzzle.solution].sort((a, b) => a.row - b.row);
  assert.equal(Alberi.remainingLines(puzzle, sorted.slice(0, 1)).rows.length, 8);
  assert.equal(Alberi.remainingLines(puzzle, sorted.slice(0, 2)).rows.length, 7);
  const almost = Alberi.remainingLines(puzzle, puzzle.solution.slice(1));
  assert.deepEqual(almost, { rows: [puzzle.solution[0].row], cols: [puzzle.solution[0].col] });
});

test('reduce: lines with a conflict stay visible, also for guesses', () => {
  const board = boardOf(6);
  const a = { row: 0, col: 0 };
  const touching = { row: 1, col: 1 };
  assert.equal(Alberi.remainingLines(board, [a]).rows.length, 5);
  assert.equal(Alberi.remainingLines(board, [a, touching]).rows.length, 6);
  assert.equal(Alberi.remainingLines(board, [a], [touching]).rows.length, 6);
  assert.equal(Alberi.remainingLines(board, [a], [{ row: 3, col: 3 }]).rows.length, 5);
});

test('reduce: regions that need only one more tree', () => {
  assert.deepEqual(Alberi.regionsWithOneLeft({ size: 5, regions: PUZZLE.regions }, SOLUTION.slice(0, 2)), []);
  const puzzle = Alberi.generatePuzzle(8, Alberi.createRng(1), 2);
  const trees = [...puzzle.solution].sort(
    (a, b) => puzzle.regions[a.row][a.col] - puzzle.regions[b.row][b.col]
  );
  assert.deepEqual(Alberi.regionsWithOneLeft(puzzle, []), []);
  assert.deepEqual(Alberi.regionsWithOneLeft(puzzle, [trees[0]]), [0]);
  assert.deepEqual(Alberi.regionsWithOneLeft(puzzle, trees.slice(0, 2)), []);
  assert.deepEqual(Alberi.regionsWithOneLeft(puzzle, [trees[0], trees[2], trees[4], trees[5]]), [0, 1]);
});
