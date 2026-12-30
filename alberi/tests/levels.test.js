// Unit tests for the fixed levels and the progress rules. Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Alberi = require('../alberi.js');
const Levels = require('../levels.js');

const { LEVELS } = Levels;

test('there are 10 levels with 10 puzzles each: 1–5 standard, 6–10 extended', () => {
  assert.equal(LEVELS.length, 10);
  LEVELS.forEach((level, index) => {
    assert.equal(level.puzzles.length, 10, `level ${index + 1}`);
    assert.equal(level.trees, index < 5 ? 1 : 2, `level ${index + 1}`);
  });
});

test('every level puzzle is valid, unique and fits its level', () => {
  const seen = new Set();
  LEVELS.forEach((level, index) => {
    for (const id of level.puzzles) {
      assert.ok(!seen.has(id), `${id} appears only once`);
      seen.add(id);
      const puzzle = Alberi.puzzleFromId(id);
      assert.ok(puzzle, `level ${index + 1}: ID ${id} is a puzzle with exactly one solution`);
      assert.equal(puzzle.size, level.size);
      assert.equal(puzzle.trees || 1, level.trees);
    }
  });
});

test('within a level the puzzles get harder', () => {
  LEVELS.forEach((level, index) => {
    const scores = level.puzzles.map((id) => Alberi.rateDifficulty(Alberi.puzzleFromId(id)).score);
    assert.deepEqual(scores, [...scores].sort((a, b) => a - b), `level ${index + 1}`);
  });
});

// Solved IDs: the first `counts[i]` puzzles of level i.
function solvedWith(counts) {
  const solved = new Set();
  counts.forEach((count, index) => {
    LEVELS[index].puzzles.slice(0, count).forEach((id) => solved.add(id));
  });
  return solved;
}

test('medals: bronze from 5, silver from 8, gold for 10 solved puzzles', () => {
  const expected = ['none', 'none', 'none', 'none', 'none', 'bronze', 'bronze', 'bronze', 'silver', 'silver', 'gold'];
  expected.forEach((medal, count) => assert.equal(Levels.medalFor(count), medal, `${count} solved`));
  assert.equal(Levels.levelMedal(0, solvedWith([8])), 'silver');
});

test('level 1 is open; the next level opens with 8 solved puzzles', () => {
  const none = new Set();
  assert.equal(Levels.isUnlocked(0, none), true);
  assert.equal(Levels.isUnlocked(1, none), false);
  assert.equal(Levels.isUnlocked(1, solvedWith([7])), false);
  assert.equal(Levels.isUnlocked(1, solvedWith([8])), true);
  assert.equal(Levels.isUnlocked(2, solvedWith([10, 5])), false);
  assert.equal(Levels.isUnlocked(2, solvedWith([10, 8])), true);
});

test('the overall medal is the lowest medal over all levels', () => {
  assert.equal(Levels.overallMedal(new Set()), 'none');
  assert.equal(Levels.overallMedal(solvedWith([10, 10, 10, 10, 10, 10, 10, 10, 10, 4])), 'none');
  assert.equal(Levels.overallMedal(solvedWith([10, 10, 10, 10, 10, 10, 10, 10, 10, 5])), 'bronze');
  assert.equal(Levels.overallMedal(solvedWith([8, 9, 8, 8, 10, 8, 8, 8, 8, 8])), 'silver');
  assert.equal(Levels.overallMedal(solvedWith(new Array(10).fill(10))), 'gold');
});

test('a level puzzle is found by its ID', () => {
  assert.deepEqual(Levels.findPuzzle(LEVELS[6].puzzles[3]), { level: 6, puzzle: 3 });
  assert.equal(Levels.findPuzzle('52Cxr1dr7Y'), null);
});

// Browsers cache the scripts: after a change, the tag in the page must change too.
function versionTag(file) {
  return crypto
    .createHash('sha256')
    .update(fs.readFileSync(path.join(__dirname, '..', file)))
    .digest('hex')
    .slice(0, 10);
}

for (const [page, script, file] of [
  ['alberi/index.html', 'levels.js', 'levels.js'],
  ['alberi/index.html', 'celebrate.js', 'celebrate.js'],
  ['index.html', 'alberi/levels.js', 'levels.js'],
]) {
  test(`${page} loads ${script} with the current version tag`, () => {
    const html = fs.readFileSync(path.join(__dirname, '..', '..', page), 'utf8');
    const tag = `<script src="${script}?v=${versionTag(file)}"></script>`;
    assert.ok(html.includes(tag), `${page} must contain: ${tag}`);
  });
}

// --- Saved progress ---

function memoryStorage(initial) {
  const data = new Map(Object.entries(initial || {}));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
  };
}

test('progress is saved and loaded again', () => {
  const storage = memoryStorage();
  assert.deepEqual(Levels.loadProgress(storage), { solved: {} });
  const progress = { solved: { [LEVELS[0].puzzles[0]]: 12345 } };
  assert.equal(Levels.saveProgress(storage, progress), true);
  assert.deepEqual(Levels.loadProgress(storage), progress);
});

test('missing or broken progress starts from scratch', () => {
  assert.deepEqual(Levels.loadProgress(null), { solved: {} });
  assert.deepEqual(Levels.loadProgress(memoryStorage({ [Levels.PROGRESS_KEY]: '{oops' })), { solved: {} });
  assert.deepEqual(Levels.loadProgress(memoryStorage({ [Levels.PROGRESS_KEY]: '{"solved":5}' })), { solved: {} });
  assert.equal(Levels.saveProgress(null, { solved: {} }), false);
});

test('the summary gives the overall medal and the number of solved puzzles', () => {
  assert.deepEqual(Levels.summary(new Set()), { medal: 'none', solved: 0, total: 100 });
  assert.deepEqual(Levels.summary(solvedWith(new Array(10).fill(8))), { medal: 'silver', solved: 80, total: 100 });
});
