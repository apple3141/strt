/*
 * Alberi – game logic.
 *
 * Rules: every row, every column and every region contains exactly one tree
 * (classic variant) or exactly two trees (two-tree variant).
 * Two trees must not touch, not even diagonally.
 *
 * A puzzle is an object { size, regions, trees }, where regions[row][col] is
 * the number of the region (0 to size-1) and `trees` is the number of trees
 * per row, column and region (2 for the two-tree variant; missing means 1).
 * Trees are passed as a list of { row, col }.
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

  /** Number of trees per row, column and region (1 = classic, 2 = two-tree variant). */
  function treesPer(puzzle) {
    return puzzle.trees || 1;
  }

  /**
   * Returns all trees that break a rule: more than the allowed number of trees
   * in their row, column or region, or touching another tree.
   */
  function getConflicts(puzzle, trees) {
    const limit = treesPer(puzzle);
    const count = function (key) {
      const counts = new Map();
      trees.forEach(function (tree) {
        const k = key(tree);
        counts.set(k, (counts.get(k) || 0) + 1);
      });
      return counts;
    };
    const rowKey = function (t) {
      return t.row;
    };
    const colKey = function (t) {
      return t.col;
    };
    const regionKey = function (t) {
      return puzzle.regions[t.row][t.col];
    };
    const rows = count(rowKey);
    const cols = count(colKey);
    const regions = count(regionKey);
    return trees.filter(function (a, i) {
      return (
        rows.get(rowKey(a)) > limit ||
        cols.get(colKey(a)) > limit ||
        regions.get(regionKey(a)) > limit ||
        trees.some(function (b, j) {
          return i !== j && touches(a, b);
        })
      );
    });
  }

  /** Solved when exactly `size × trees` trees are placed and none of them breaks a rule. */
  function isSolved(puzzle, trees) {
    return (
      trees.length === puzzle.size * treesPer(puzzle) && getConflicts(puzzle, trees).length === 0
    );
  }

  /** All ways to place `k` trees in one row of `size` cells without two touching (bitmasks). */
  function rowOptions(size, k) {
    const options = [];
    for (let mask = 0; mask < 1 << size; mask++) {
      if (mask & (mask >> 1)) continue;
      if (bitCount(mask) === k) options.push(mask);
    }
    return options;
  }

  function bitCount(mask) {
    let n = 0;
    for (; mask; mask &= mask - 1) n++;
    return n;
  }

  function maskToCols(mask) {
    const cols = [];
    for (let col = 0; mask; col++, mask >>= 1) if (mask & 1) cols.push(col);
    return cols;
  }

  /**
   * Searches for solutions, at most `limit` of them. Each solution is a list of
   * trees { row, col }, sorted by row and column.
   *
   * The search goes row by row. It gives up on a branch early when a column or
   * region can no longer get enough trees in the remaining rows.
   */
  function findSolutions(puzzle, limit) {
    const size = puzzle.size;
    const k = treesPer(puzzle);
    const max = limit || Infinity;
    const options = rowOptions(size, k);
    const regions = puzzle.regions;

    // capacity[region][row]: most trees the region can still get in rows row … size-1.
    const capacity = Array.from({ length: size }, function () {
      return new Array(size + 1).fill(0);
    });
    for (let row = size - 1; row >= 0; row--) {
      for (let region = 0; region < size; region++) {
        let inRow = 0;
        let last = -2;
        for (let col = 0; col < size; col++) {
          if (regions[row][col] === region && col > last + 1) {
            inRow++;
            last = col;
          }
        }
        capacity[region][row] = capacity[region][row + 1] + Math.min(k, inRow);
      }
    }

    const colCount = new Array(size).fill(0);
    const regionCount = new Array(size).fill(0);
    const masks = [];
    const solutions = [];

    function feasible(nextRow) {
      const rowsLeft = size - nextRow;
      const perColumn = Math.ceil(rowsLeft / 2); // a column cannot hold trees in adjacent rows
      for (let i = 0; i < size; i++) {
        if (k - colCount[i] > perColumn) return false;
        if (k - regionCount[i] > capacity[i][nextRow]) return false;
      }
      return true;
    }

    function place(row) {
      if (row === size) {
        const trees = [];
        masks.forEach(function (mask, r) {
          maskToCols(mask).forEach(function (col) {
            trees.push({ row: r, col: col });
          });
        });
        solutions.push(trees);
        return;
      }
      const blocked = row > 0 ? masks[row - 1] | (masks[row - 1] << 1) | (masks[row - 1] >> 1) : 0;
      for (let o = 0; o < options.length && solutions.length < max; o++) {
        const mask = options[o];
        if (mask & blocked) continue;
        const cols = maskToCols(mask);
        let ok = true;
        for (const col of cols) {
          if (++colCount[col] > k) ok = false;
          if (++regionCount[regions[row][col]] > k) ok = false;
        }
        if (ok && feasible(row + 1)) {
          masks[row] = mask;
          place(row + 1);
        }
        for (const col of cols) {
          colCount[col]--;
          regionCount[regions[row][col]]--;
        }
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

  /** Random valid tree placement: `k` per row and column, no two touching. */
  function randomTreePlacement(size, k, rng) {
    const options = rowOptions(size, k);
    const colCount = new Array(size).fill(0);
    const masks = [];

    function place(row) {
      if (row === size) return true;
      const perColumn = Math.ceil((size - row - 1) / 2);
      const blocked = row > 0 ? masks[row - 1] | (masks[row - 1] << 1) | (masks[row - 1] >> 1) : 0;
      for (const mask of shuffle(options, rng)) {
        if (mask & blocked) continue;
        const cols = maskToCols(mask);
        cols.forEach(function (col) {
          colCount[col]++;
        });
        const ok = colCount.every(function (n) {
          return n <= k && k - n <= perColumn;
        });
        if (ok) {
          masks[row] = mask;
          if (place(row + 1)) return true;
        }
        cols.forEach(function (col) {
          colCount[col]--;
        });
      }
      return false;
    }

    if (!place(0)) return null;
    const trees = [];
    masks.forEach(function (mask, row) {
      maskToCols(mask).forEach(function (col) {
        trees.push({ row: row, col: col });
      });
    });
    return trees;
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
   * Joins neighbouring regions in pairs, so that every new region contains
   * two trees. Returns the new region numbers (0 to count/2 - 1), or null if
   * the regions cannot all be paired up.
   */
  function pairRegions(regions, count, rng) {
    const size = regions.length;
    const neighbours = Array.from({ length: count }, function () {
      return new Set();
    });
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const a = regions[row][col];
        if (row + 1 < size && regions[row + 1][col] !== a) {
          neighbours[a].add(regions[row + 1][col]);
          neighbours[regions[row + 1][col]].add(a);
        }
        if (col + 1 < size && regions[row][col + 1] !== a) {
          neighbours[a].add(regions[row][col + 1]);
          neighbours[regions[row][col + 1]].add(a);
        }
      }
    }
    const partner = new Array(count).fill(-1);
    let steps = 0;

    function match() {
      if (++steps > 10000) return false;
      const a = partner.indexOf(-1);
      if (a === -1) return true;
      for (const b of shuffle(Array.from(neighbours[a]), rng)) {
        if (partner[b] !== -1) continue;
        partner[a] = b;
        partner[b] = a;
        if (match()) return true;
        partner[a] = partner[b] = -1;
      }
      return false;
    }

    if (!match()) return null;
    const merged = new Array(count).fill(-1);
    let next = 0;
    for (let a = 0; a < count; a++) {
      if (merged[a] === -1) merged[a] = merged[partner[a]] = next++;
    }
    return regions.map(function (row) {
      return row.map(function (id) {
        return merged[id];
      });
    });
  }

  /**
   * Tries to rule out a second solution: a cell on which the wrong solution
   * has a tree moves to an adjacent region.
   * Returns false if no such move is possible.
   */
  function breakAlternative(puzzle, solution, alternative, rng) {
    const size = puzzle.size;
    const solutionCells = new Set(
      solution.map(function (tree) {
        return tree.row * size + tree.col;
      })
    );
    const cells = shuffle(
      alternative.filter(function (tree) {
        return !solutionCells.has(tree.row * size + tree.col);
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

  /** Smallest and largest board for each variant (1 or 2 trees per row, column and region). */
  const SIZES = {
    1: { min: 4, max: 10 },
    2: { min: 8, max: 10 },
  };

  /**
   * Generates a puzzle with exactly one solution and `trees` (1 or 2) trees
   * per row, column and region.
   * Returns { size, trees, regions, solution } (`trees` is left out for the
   * classic one-tree variant).
   */
  function generatePuzzle(size, rng, trees) {
    const k = trees || 1;
    const limits = SIZES[k];
    if (!limits) throw new Error('Only 1 or 2 trees per row, column and region are supported.');
    if (size < limits.min || size > limits.max) {
      throw new Error('Size must be between ' + limits.min + ' and ' + limits.max + '.');
    }
    const random = rng || Math.random;
    for (;;) {
      const solution = randomTreePlacement(size, k, random);
      let regions = growRegions(size, solution, random);
      if (k > 1) regions = pairRegions(regions, solution.length, random);
      if (!regions) continue;
      const puzzle = { size: size, regions: regions };
      if (k > 1) puzzle.trees = k;
      const solutionCells = new Set(
        solution.map(function (tree) {
          return tree.row * size + tree.col;
        })
      );
      for (let attempt = 0; attempt < size * size * k; attempt++) {
        const found = findSolutions(puzzle, 2);
        if (found.length === 1) {
          puzzle.solution = solution;
          return puzzle;
        }
        const alternative = found.find(function (candidate) {
          return candidate.some(function (tree) {
            return !solutionCells.has(tree.row * size + tree.col);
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
   *   prefix "2":    only for the two-tree variant (classic IDs have no prefix;
   *                  they never start with "2", since the smallest board is 4×4)
   *   next character: size in base 36 ("4" … "9", "a" = 10)
   *   rest:          region number of every cell (row by row) as a number in
   *                  base `size`, written in base 62 (0-9, a-z, A-Z)
   * Regions are renumbered in order of first appearance beforehand, so the
   * same puzzle always gets the same ID.
   */
  const ID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const TWO_TREES_PREFIX = '2';

  function normalizeRegions(regions) {
    const mapping = new Map();
    return regions.map(function (row) {
      return row.map(function (id) {
        if (!mapping.has(id)) mapping.set(id, mapping.size);
        return mapping.get(id);
      });
    });
  }

  /** Returns the ID of a puzzle, e.g. "5…" for a 5×5 puzzle or "2a…" for 10×10 with two trees. */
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
    const prefix = treesPer(puzzle) === 2 ? TWO_TREES_PREFIX : '';
    return prefix + size.toString(36) + digits;
  }

  /**
   * Reads a puzzle from an ID. Returns { size, regions } (plus `trees: 2` for
   * the two-tree variant), or null if the ID is invalid or does not describe a
   * puzzle with exactly one solution.
   */
  function puzzleFromId(id) {
    if (typeof id !== 'string' || !/^[0-9a-zA-Z]{2,80}$/.test(id)) return null;
    let trees = 1;
    let rest = id;
    if (rest[0] === TWO_TREES_PREFIX) {
      trees = 2;
      rest = rest.slice(1);
      if (rest.length < 2) return null;
    }
    const size = parseInt(rest[0], 36);
    if (!(size >= SIZES[trees].min && size <= SIZES[trees].max)) return null;

    let value = 0n;
    for (const char of rest.slice(1)) value = value * 62n + BigInt(ID_ALPHABET.indexOf(char));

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
    if (trees > 1) puzzle.trees = trees;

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
    SIZES: SIZES,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Alberi;
  } else {
    root.Alberi = Alberi;
  }
})(this);
