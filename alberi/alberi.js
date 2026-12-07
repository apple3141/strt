/*
 * Alberi – game logic (one-tree variant).
 *
 * Rules: every row, every column and every region contains exactly one tree.
 * Two trees must not touch, not even diagonally.
 *
 * A puzzle is an object { size, regions }, where regions[row][col] is the
 * number of the region (0 to size-1). Trees are passed as a list of
 * { row, col }.
 *
 * The file works in the browser (as the global object `Alberi`) and in
 * Node.js (via require), so the logic can be tested without a browser.
 */
(function (root) {
  'use strict';

  /** Deterministic random number generator (mulberry32), so tests are reproducible. */
  function createRng(seed) {
    let state = seed >>> 0;
    return function () {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(list, rng) {
    const result = list.slice();
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  function touches(a, b) {
    return Math.abs(a.row - b.row) <= 1 && Math.abs(a.col - b.col) <= 1;
  }

  /**
   * Returns all trees that break a rule: same row, same column, same region,
   * or touching another tree.
   */
  function getConflicts(puzzle, trees) {
    const conflicts = [];
    for (let i = 0; i < trees.length; i++) {
      const a = trees[i];
      const clash = trees.some(function (b, j) {
        return (
          i !== j &&
          (a.row === b.row ||
            a.col === b.col ||
            puzzle.regions[a.row][a.col] === puzzle.regions[b.row][b.col] ||
            touches(a, b))
        );
      });
      if (clash) conflicts.push(a);
    }
    return conflicts;
  }

  /** Solved when exactly `size` trees are placed and none of them breaks a rule. */
  function isSolved(puzzle, trees) {
    return trees.length === puzzle.size && getConflicts(puzzle, trees).length === 0;
  }

  /**
   * Searches for solutions, at most `limit` of them. Each solution is a list of
   * trees { row, col }, one per row.
   */
  function findSolutions(puzzle, limit) {
    const size = puzzle.size;
    const max = limit || Infinity;
    const usedCols = new Array(size).fill(false);
    const usedRegions = new Array(size).fill(false);
    const cols = [];
    const solutions = [];

    function place(row) {
      if (row === size) {
        solutions.push(
          cols.map(function (col, r) {
            return { row: r, col: col };
          })
        );
        return;
      }
      for (let col = 0; col < size && solutions.length < max; col++) {
        const region = puzzle.regions[row][col];
        if (usedCols[col] || usedRegions[region]) continue;
        if (row > 0 && Math.abs(col - cols[row - 1]) <= 1) continue;
        usedCols[col] = usedRegions[region] = true;
        cols[row] = col;
        place(row + 1);
        usedCols[col] = usedRegions[region] = false;
      }
    }

    place(0);
    return solutions;
  }

  /** Counts the solutions, up to `limit` (use 2 to check for uniqueness). */
  function countSolutions(puzzle, limit) {
    return findSolutions(puzzle, limit).length;
  }

  /** Finds one solution or null. */
  function solve(puzzle) {
    return findSolutions(puzzle, 1)[0] || null;
  }

  /** Random valid tree placement: one per row and column, no two touching. */
  function randomTreePlacement(size, rng) {
    const cols = [];
    const used = new Array(size).fill(false);

    function place(row) {
      if (row === size) return true;
      const order = shuffle(
        Array.from({ length: size }, function (_, i) {
          return i;
        }),
        rng
      );
      for (const col of order) {
        if (used[col]) continue;
        if (row > 0 && Math.abs(col - cols[row - 1]) <= 1) continue;
        used[col] = true;
        cols[row] = col;
        if (place(row + 1)) return true;
        used[col] = false;
      }
      return false;
    }

    if (!place(0)) return null;
    return cols.map(function (col, row) {
      return { row: row, col: col };
    });
  }

  /** Grows a connected region from each tree. */
  function growRegions(size, trees, rng) {
    const regions = Array.from({ length: size }, function () {
      return new Array(size).fill(-1);
    });
    trees.forEach(function (tree, id) {
      regions[tree.row][tree.col] = id;
    });
    const steps = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    let unassigned = size * size - trees.length;

    while (unassigned > 0) {
      const candidates = [];
      for (let row = 0; row < size; row++) {
        for (let col = 0; col < size; col++) {
          if (regions[row][col] !== -1) continue;
          for (const [dr, dc] of steps) {
            const r = row + dr;
            const c = col + dc;
            if (r >= 0 && r < size && c >= 0 && c < size && regions[r][c] !== -1) {
              candidates.push({ row: row, col: col, region: regions[r][c] });
            }
          }
        }
      }
      const pick = candidates[Math.floor(rng() * candidates.length)];
      regions[pick.row][pick.col] = pick.region;
      unassigned--;
    }
    return regions;
  }

  const EDGE_STEPS = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  /**
   * Tries to rule out a second solution: a cell on which the wrong solution
   * has a tree moves to an adjacent region.
   * Returns false if no such move is possible.
   */
  function breakAlternative(puzzle, solution, alternative, rng) {
    const size = puzzle.size;
    const isSolutionTree = function (row, col) {
      return solution[row].col === col;
    };
    const cells = shuffle(
      alternative.filter(function (tree) {
        return !isSolutionTree(tree.row, tree.col);
      }),
      rng
    );
    for (const cell of cells) {
      const own = puzzle.regions[cell.row][cell.col];
      for (const [dr, dc] of shuffle(EDGE_STEPS, rng)) {
        const r = cell.row + dr;
        const c = cell.col + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const other = puzzle.regions[r][c];
        if (other === own) continue;
        puzzle.regions[cell.row][cell.col] = other;
        if (regionsAreConnected(puzzle)) return true;
        puzzle.regions[cell.row][cell.col] = own;
      }
    }
    return false;
  }

  /**
   * Generates a puzzle with exactly one solution.
   * Returns { size, regions, solution }.
   */
  function generatePuzzle(size, rng) {
    if (size < 4) throw new Error('Minimum size is 4 (smaller boards have no solution).');
    const random = rng || Math.random;
    for (;;) {
      const solution = randomTreePlacement(size, random);
      const puzzle = { size: size, regions: growRegions(size, solution, random) };
      for (let attempt = 0; attempt < size * size; attempt++) {
        const found = findSolutions(puzzle, 2);
        if (found.length === 1) {
          return { size: size, regions: puzzle.regions, solution: solution };
        }
        const alternative = found.find(function (candidate) {
          return candidate.some(function (tree) {
            return solution[tree.row].col !== tree.col;
          });
        });
        if (!breakAlternative(puzzle, solution, alternative, random)) break;
      }
    }
  }

  /** Checks whether every region is connected (via edges only). */
  function regionsAreConnected(puzzle) {
    const size = puzzle.size;
    const seen = Array.from({ length: size }, function () {
      return new Array(size).fill(false);
    });
    const regionsSeen = new Set();
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        if (seen[row][col]) continue;
        const id = puzzle.regions[row][col];
        if (regionsSeen.has(id)) return false;
        regionsSeen.add(id);
        const stack = [[row, col]];
        seen[row][col] = true;
        while (stack.length) {
          const [r, c] = stack.pop();
          for (const [nr, nc] of [
            [r + 1, c],
            [r - 1, c],
            [r, c + 1],
            [r, c - 1],
          ]) {
            if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
            if (seen[nr][nc] || puzzle.regions[nr][nc] !== id) continue;
            seen[nr][nc] = true;
            stack.push([nr, nc]);
          }
        }
      }
    }
    return true;
  }

  /*
   * Puzzle IDs for sharing.
   *
   * The ID contains the puzzle itself (not just a random seed), so shared
   * links stay valid even after changes to the generator:
   *   1st character: size in base 36 ("4" … "9", "a" = 10)
   *   rest:          region number of every cell (row by row) as a number in
   *                  base `size`, written in base 62 (0-9, a-z, A-Z)
   * Regions are renumbered in order of first appearance beforehand, so the
   * same puzzle always gets the same ID.
   */
  const ID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const MIN_SIZE = 4;
  const MAX_SIZE = 10;

  function normalizeRegions(regions) {
    const mapping = new Map();
    return regions.map(function (row) {
      return row.map(function (id) {
        if (!mapping.has(id)) mapping.set(id, mapping.size);
        return mapping.get(id);
      });
    });
  }

  /** Returns the ID of a puzzle, e.g. "5…" for a 5×5 puzzle. */
  function puzzleToId(puzzle) {
    const size = puzzle.size;
    const base = BigInt(size);
    let value = 0n;
    for (const row of normalizeRegions(puzzle.regions)) {
      for (const id of row) value = value * base + BigInt(id);
    }
    let digits = '';
    do {
      digits = ID_ALPHABET[Number(value % 62n)] + digits;
      value /= 62n;
    } while (value > 0n);
    return size.toString(36) + digits;
  }

  /**
   * Reads a puzzle from an ID. Returns { size, regions }, or null if the ID
   * is invalid or does not describe a puzzle with exactly one solution.
   */
  function puzzleFromId(id) {
    if (typeof id !== 'string' || !/^[0-9a-zA-Z]{2,80}$/.test(id)) return null;
    const size = parseInt(id[0], 36);
    if (!(size >= MIN_SIZE && size <= MAX_SIZE)) return null;

    let value = 0n;
    for (const char of id.slice(1)) value = value * 62n + BigInt(ID_ALPHABET.indexOf(char));

    const base = BigInt(size);
    const cells = new Array(size * size);
    for (let i = cells.length - 1; i >= 0; i--) {
      cells[i] = Number(value % base);
      value /= base;
    }
    if (value !== 0n) return null; // number too large for this board

    const regions = [];
    for (let row = 0; row < size; row++) regions.push(cells.slice(row * size, (row + 1) * size));
    const puzzle = { size: size, regions: regions };

    if (new Set(cells).size !== size) return null; // not exactly `size` regions
    if (!regionsAreConnected(puzzle)) return null;
    if (puzzleToId(puzzle) !== id) return null; // accept only the canonical spelling
    if (countSolutions(puzzle, 2) !== 1) return null;
    return puzzle;
  }

  /** Formats a duration in milliseconds as "m:ss" or "h:mm:ss". */
  function formatDuration(ms) {
    const total = Math.floor(Math.max(0, ms) / 1000);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = String(total % 60).padStart(2, '0');
    if (hours > 0) return hours + ':' + String(minutes).padStart(2, '0') + ':' + seconds;
    return minutes + ':' + seconds;
  }

  const Alberi = {
    formatDuration: formatDuration,
    puzzleToId: puzzleToId,
    puzzleFromId: puzzleFromId,
    createRng: createRng,
    getConflicts: getConflicts,
    isSolved: isSolved,
    findSolutions: findSolutions,
    countSolutions: countSolutions,
    solve: solve,
    generatePuzzle: generatePuzzle,
    regionsAreConnected: regionsAreConnected,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Alberi;
  } else {
    root.Alberi = Alberi;
  }
})(this);
