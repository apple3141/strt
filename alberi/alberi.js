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
 * With `torus: true` the board wraps around like a torus (the mode "Free play
 * kamel mod 1"): the first and last row are neighbours, and so are the first
 * and last column. Trees also touch across the edge, and regions may cross it.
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

  const EDGE_STEPS = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  /** Distance between two rows or two columns; on a torus also across the edge. */
  function distance(a, b, size, torus) {
    const d = Math.abs(a - b);
    return torus ? Math.min(d, size - d) : d;
  }

  function touches(a, b, size, torus) {
    return distance(a.row, b.row, size, torus) <= 1 && distance(a.col, b.col, size, torus) <= 1;
  }

  /**
   * The cell (row, col) as [row, col]. Beyond the edge: the cell on the
   * opposite side on a torus, otherwise null.
   */
  function cellAt(row, col, size, torus) {
    if (torus) return [(row + size) % size, (col + size) % size];
    return row >= 0 && row < size && col >= 0 && col < size ? [row, col] : null;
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
          return i !== j && touches(a, b, puzzle.size, puzzle.torus);
        })
      );
    });
  }

  /**
   * The cells ruled out by the given trees, as { row, col }: every cell touching
   * a tree and the rest of every row, column and region that has all its trees.
   * With two trees per row, a row with only one tree so far is therefore not
   * ruled out.
   */
  function cellsRuledOut(puzzle, trees) {
    const size = puzzle.size;
    const limit = treesPer(puzzle);
    const rows = new Array(size).fill(0);
    const cols = new Array(size).fill(0);
    const regions = new Array(size).fill(0);
    trees.forEach(function (tree) {
      rows[tree.row]++;
      cols[tree.col]++;
      regions[puzzle.regions[tree.row][tree.col]]++;
    });
    const cells = [];
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const cell = { row: row, col: col };
        const isTree = trees.some(function (tree) {
          return tree.row === row && tree.col === col;
        });
        if (isTree) continue;
        const nextToTree = trees.some(function (tree) {
          return touches(cell, tree, size, puzzle.torus);
        });
        const full =
          rows[row] >= limit || cols[col] >= limit || regions[puzzle.regions[row][col]] >= limit;
        if (nextToTree || full) cells.push(cell);
      }
    }
    return cells;
  }

  /**
   * The rows and columns still to be shown when finished ones are removed (biome
   * "Reduce"), as { rows, cols } (lists of indices). A row or column is finished
   * once it has all its trees and none of them breaks a rule, so mistakes stay
   * visible. `guesses` are trees with a question mark: they only count as
   * conflicts. A solved board is reduced to a single cell with a tree.
   */
  function remainingLines(puzzle, trees, guesses) {
    if (isSolved(puzzle, trees)) return { rows: [trees[0].row], cols: [trees[0].col] };
    const limit = treesPer(puzzle);
    const conflicts = getConflicts(puzzle, trees.concat(guesses || []));
    const open = function (key) {
      const list = [];
      for (let index = 0; index < puzzle.size; index++) {
        const onLine = function (tree) {
          return tree[key] === index;
        };
        if (trees.filter(onLine).length < limit || conflicts.some(onLine)) list.push(index);
      }
      return list;
    };
    return { rows: open('row'), cols: open('col') };
  }

  /**
   * The regions (indices) that already have a tree and need exactly one more.
   * Only possible with two trees per region.
   */
  function regionsWithOneLeft(puzzle, trees) {
    const limit = treesPer(puzzle);
    const counts = new Array(puzzle.size).fill(0);
    trees.forEach(function (tree) {
      counts[puzzle.regions[tree.row][tree.col]]++;
    });
    const list = [];
    counts.forEach(function (count, region) {
      if (count > 0 && count === limit - 1) list.push(region);
    });
    return list;
  }

  /** Solved when exactly `size × trees` trees are placed and none of them breaks a rule. */
  function isSolved(puzzle, trees) {
    return (
      trees.length === puzzle.size * treesPer(puzzle) && getConflicts(puzzle, trees).length === 0
    );
  }

  /** All ways to place `k` trees in one row of `size` cells without two touching (bitmasks). */
  function rowOptions(size, k, torus) {
    const options = [];
    for (let mask = 0; mask < 1 << size; mask++) {
      if (mask & (mask >> 1)) continue;
      if (torus && mask & 1 && mask >> (size - 1)) continue; // touching across the edge
      if (bitCount(mask) === k) options.push(mask);
    }
    return options;
  }

  /** The columns that the trees of a row (bitmask) block in the rows next to it. */
  function blockedBy(mask, size, torus) {
    const blocked = mask | (mask << 1) | (mask >> 1);
    return torus ? blocked | (mask >> (size - 1)) | ((mask & 1) << (size - 1)) : blocked;
  }

  /** The columns blocked in `row` by the rows already filled (`masks`). */
  function blockedColumns(masks, row, size, torus) {
    let blocked = row > 0 ? blockedBy(masks[row - 1], size, torus) : 0;
    if (torus && row === size - 1) blocked |= blockedBy(masks[0], size, torus);
    return blocked;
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
    const torus = puzzle.torus;
    const options = rowOptions(size, k, torus);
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
      const blocked = blockedColumns(masks, row, size, torus);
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
  function randomTreePlacement(size, k, rng, torus) {
    const options = rowOptions(size, k, torus);
    const colCount = new Array(size).fill(0);
    const masks = [];

    function place(row) {
      if (row === size) return true;
      const perColumn = Math.ceil((size - row - 1) / 2);
      const blocked = blockedColumns(masks, row, size, torus);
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
  function growRegions(size, trees, rng, torus) {
    const regions = Array.from({ length: size }, function () {
      return new Array(size).fill(-1);
    });
    trees.forEach(function (tree, id) {
      regions[tree.row][tree.col] = id;
    });
    let unassigned = size * size - trees.length;

    while (unassigned > 0) {
      const candidates = [];
      for (let row = 0; row < size; row++) {
        for (let col = 0; col < size; col++) {
          if (regions[row][col] !== -1) continue;
          for (const [dr, dc] of EDGE_STEPS) {
            const next = cellAt(row + dr, col + dc, size, torus);
            if (next && regions[next[0]][next[1]] !== -1) {
              candidates.push({ row: row, col: col, region: regions[next[0]][next[1]] });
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

  /**
   * Joins neighbouring regions in pairs, so that every new region contains
   * two trees. Returns the new region numbers (0 to count/2 - 1), or null if
   * the regions cannot all be paired up.
   */
  function pairRegions(regions, count, rng, torus) {
    const size = regions.length;
    const neighbours = Array.from({ length: count }, function () {
      return new Set();
    });
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const a = regions[row][col];
        for (const next of [cellAt(row + 1, col, size, torus), cellAt(row, col + 1, size, torus)]) {
          if (!next) continue;
          const b = regions[next[0]][next[1]];
          if (b === a) continue;
          neighbours[a].add(b);
          neighbours[b].add(a);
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
        const next = cellAt(cell.row + dr, cell.col + dc, size, puzzle.torus);
        if (!next) continue;
        const other = puzzle.regions[next[0]][next[1]];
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

  /** The same on a torus, where trees need more room (smaller boards have no solution). */
  const TORUS_SIZES = {
    1: { min: 5, max: 10 },
    2: { min: 9, max: 10 },
  };

  function sizeLimits(trees, torus) {
    return (torus ? TORUS_SIZES : SIZES)[trees];
  }

  /**
   * Generates a puzzle with exactly one solution and `trees` (1 or 2) trees
   * per row, column and region.
   * With `torus` the board wraps around at the edges.
   * Returns { size, trees, torus, regions, solution } (`trees` is left out for
   * the classic one-tree variant, `torus` for boards that do not wrap around).
   */
  function generatePuzzle(size, rng, trees, torus) {
    const k = trees || 1;
    const limits = sizeLimits(k, torus);
    if (!limits) throw new Error('Only 1 or 2 trees per row, column and region are supported.');
    if (size < limits.min || size > limits.max) {
      throw new Error('Size must be between ' + limits.min + ' and ' + limits.max + '.');
    }
    const random = rng || Math.random;
    for (;;) {
      const solution = randomTreePlacement(size, k, random, torus);
      let regions = growRegions(size, solution, random, torus);
      if (k > 1) regions = pairRegions(regions, solution.length, random, torus);
      if (!regions) continue;
      const puzzle = { size: size, regions: regions };
      if (k > 1) puzzle.trees = k;
      if (torus) puzzle.torus = true;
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

  /** Checks whether every region is connected (via edges only; on a torus also across the board edge). */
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
          for (const [dr, dc] of EDGE_STEPS) {
            const next = cellAt(r + dr, c + dc, size, puzzle.torus);
            if (!next) continue;
            const [nr, nc] = next;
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
   *   prefix "t":    only for boards that wrap around like a torus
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
  const TORUS_PREFIX = 't';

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
    const prefix = (puzzle.torus ? TORUS_PREFIX : '') + (treesPer(puzzle) === 2 ? TWO_TREES_PREFIX : '');
    return prefix + size.toString(36) + digits;
  }

  /**
   * Reads a puzzle from an ID. Returns { size, regions } (plus `trees: 2` for
   * the two-tree variant and `torus: true` for a torus), or null if the ID is invalid or does not describe a
   * puzzle with exactly one solution.
   */
  function puzzleFromId(id) {
    if (typeof id !== 'string' || !/^[0-9a-zA-Z]{2,80}$/.test(id)) return null;
    let trees = 1;
    let rest = id;
    const torus = rest[0] === TORUS_PREFIX;
    if (torus) rest = rest.slice(1);
    if (rest[0] === TWO_TREES_PREFIX) {
      trees = 2;
      rest = rest.slice(1);
    }
    if (rest.length < 2) return null;
    const size = parseInt(rest[0], 36);
    const limits = sizeLimits(trees, torus);
    if (!(size >= limits.min && size <= limits.max)) return null;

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
    if (torus) puzzle.torus = true;

    if (new Set(cells).size !== size) return null; // not exactly `size` regions
    if (!regionsAreConnected(puzzle)) return null;
    if (puzzleToId(puzzle) !== id) return null; // accept only the canonical spelling
    if (countSolutions(puzzle, 2) !== 1) return null;
    return puzzle;
  }

  /*
   * Difficulty rating.
   *
   * The puzzle is solved step by step the way a person would, always with the
   * simplest technique that still makes progress (see TECHNIQUES). Every step
   * adds the weight of its technique to a score; basic steps (neighbours of a
   * tree, full rows, the last free cells) are free. The score gives the level:
   * below 5 very easy, below 15 easy, below 30 medium, below 60 hard,
   * otherwise very hard. For the two-tree variant
   * the limits are four times as high, so its puzzles are rated against each
   * other as well.
   */
  const UNKNOWN = 0;
  const EMPTY = 1;
  const TREE = 2;
  // The difficulty levels from easy to hard, and the score each one ends at
  // (for the one-tree variant; the last level has no limit).
  const LEVELS = ['very-easy', 'easy', 'medium', 'hard', 'very-hard'];
  const LEVEL_LIMITS = [5, 15, 30, 60];

  /** Lowest and highest (excluded) score of a level. */
  function levelRange(level, trees) {
    const factor = (trees || 1) * (trees || 1);
    const index = LEVELS.indexOf(level);
    return {
      low: index === 0 ? 0 : LEVEL_LIMITS[index - 1] * factor,
      high: index < LEVEL_LIMITS.length ? LEVEL_LIMITS[index] * factor : Infinity,
    };
  }

  function createGrid(puzzle) {
    const size = puzzle.size;
    const k = treesPer(puzzle);
    const rows = [];
    const cols = [];
    const regions = Array.from({ length: size }, function () {
      return [];
    });
    for (let i = 0; i < size; i++) {
      rows.push([]);
      cols.push([]);
    }
    const unitsOf = [];
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const cell = row * size + col;
        rows[row].push(cell);
        cols[col].push(cell);
        regions[puzzle.regions[row][col]].push(cell);
      }
    }
    const units = rows.concat(cols, regions);
    for (let cell = 0; cell < size * size; cell++) unitsOf.push([]);
    units.forEach(function (unit, u) {
      unit.forEach(function (cell) {
        unitsOf[cell].push(u);
      });
    });
    const neighbours = [];
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        const list = [];
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const next = cellAt(row + dr, col + dc, size, puzzle.torus);
            if ((dr || dc) && next) list.push(next[0] * size + next[1]);
          }
        }
        neighbours.push(list);
      }
    }
    return {
      size: size,
      k: k,
      rows: rows,
      cols: cols,
      regions: regions,
      units: units,
      unitsOf: unitsOf,
      neighbours: neighbours,
    };
  }

  /**
   * True if `needed` (at most 2) more trees fit on the free cells of a unit
   * without touching each other.
   */
  function unitHasRoom(grid, cells, unit, needed) {
    const free = grid.units[unit].filter(function (cell) {
      return cells[cell] === UNKNOWN;
    });
    if (needed <= 0) return true;
    if (needed === 1) return free.length > 0;
    for (let i = 0; i < free.length; i++) {
      for (let j = i + 1; j < free.length; j++) {
        if (!grid.neighbours[free[i]].includes(free[j])) return true;
      }
    }
    return false;
  }

  function unitStatus(grid, cells, unit) {
    let trees = 0;
    let free = 0;
    for (const cell of grid.units[unit]) {
      if (cells[cell] === TREE) trees++;
      else if (cells[cell] === UNKNOWN) free++;
    }
    return { trees: trees, free: free, needed: grid.k - trees };
  }

  /** True if the cells clearly cannot be completed (a unit too full or without room). */
  function contradiction(grid, cells) {
    for (let u = 0; u < grid.units.length; u++) {
      const status = unitStatus(grid, cells, u);
      if (status.needed < 0) return true;
      if (!unitHasRoom(grid, cells, u, status.needed)) return true;
    }
    for (let cell = 0; cell < cells.length; cell++) {
      if (cells[cell] !== TREE) continue;
      for (const n of grid.neighbours[cell]) if (cells[n] === TREE) return true;
    }
    return false;
  }

  /** Basic techniques. Returns the list of [cell, value] they set, or null if none applies. */
  function basicStep(grid, cells) {
    for (let cell = 0; cell < cells.length; cell++) {
      if (cells[cell] !== TREE) continue;
      const marks = grid.neighbours[cell].filter(function (n) {
        return cells[n] === UNKNOWN;
      });
      if (marks.length) return marks.map(function (n) {
        return [n, EMPTY];
      });
    }
    for (let u = 0; u < grid.units.length; u++) {
      const status = unitStatus(grid, cells, u);
      if (status.free === 0) continue;
      const free = grid.units[u].filter(function (cell) {
        return cells[cell] === UNKNOWN;
      });
      if (status.needed === 0) return free.map(function (cell) {
        return [cell, EMPTY];
      });
      if (status.needed === status.free) return free.map(function (cell) {
        return [cell, TREE];
      });
    }
    return null;
  }

  function apply(cells, changes) {
    changes.forEach(function (change) {
      cells[change[0]] = change[1];
    });
  }

  /** A tree on this cell would leave some unit without enough room. */
  function placementBreaksUnit(grid, cells, cell) {
    const trial = cells.slice();
    trial[cell] = TREE;
    for (const n of grid.neighbours[cell]) if (trial[n] === UNKNOWN) trial[n] = EMPTY;
    for (const u of grid.unitsOf[cell]) {
      if (unitStatus(grid, trial, u).needed === 0) {
        for (const c of grid.units[u]) if (trial[c] === UNKNOWN) trial[c] = EMPTY;
      }
    }
    return contradiction(grid, trial);
  }

  /**
   * "n units of one kind lie in n units of another kind": if the free cells and
   * trees of `inner` (e.g. n regions) all lie in n units of `outer` (e.g. n
   * rows), those rows get all their trees from these regions, so every other
   * free cell in the rows is empty. Only sets of exactly `n` inner units are tried.
   */
  function containment(grid, cells, inner, outer, n) {
    const size = grid.size;
    const outerIndex = [];
    outer.forEach(function (unit, o) {
      unit.forEach(function (cell) {
        outerIndex[cell] = o;
      });
    });
    const covers = inner.map(function (unit) {
      let mask = 0;
      for (const cell of unit) if (cells[cell] !== EMPTY) mask |= 1 << outerIndex[cell];
      return mask;
    });
    const innerSets = [];
    (function choose(start, chosen) {
      if (chosen.length === n) {
        innerSets.push(chosen.slice());
        return;
      }
      for (let i = start; i < inner.length; i++) {
        chosen.push(i);
        choose(i + 1, chosen);
        chosen.pop();
      }
    })(0, []);
    for (const set of innerSets) {
      let mask = 0;
      const own = new Set();
      for (const i of set) {
        mask |= covers[i];
        for (const cell of inner[i]) own.add(cell);
      }
      if (bitCount(mask) !== n) continue;
      const marks = [];
      for (let o = 0; o < size; o++) {
        if (!(mask & (1 << o))) continue;
        for (const cell of outer[o]) {
          if (cells[cell] === UNKNOWN && !own.has(cell)) marks.push([cell, EMPTY]);
        }
      }
      if (marks.length) return marks;
    }
    return null;
  }

  function containmentStep(grid, cells, n) {
    const pairs = [
      [grid.regions, grid.rows],
      [grid.regions, grid.cols],
      [grid.rows, grid.regions],
      [grid.cols, grid.regions],
    ];
    for (const [inner, outer] of pairs) {
      const found = containment(grid, cells, inner, outer, n);
      if (found) return found;
    }
    return null;
  }

  function noRoomStep(grid, cells) {
    for (let cell = 0; cell < cells.length; cell++) {
      if (cells[cell] === UNKNOWN && placementBreaksUnit(grid, cells, cell)) return [[cell, EMPTY]];
    }
    return null;
  }

  /** Tries a tree and an empty cell everywhere and follows `propagate` to a contradiction. */
  function trialStep(grid, cells, propagate) {
    for (let cell = 0; cell < cells.length; cell++) {
      if (cells[cell] !== UNKNOWN) continue;
      for (const value of [TREE, EMPTY]) {
        const trial = cells.slice();
        trial[cell] = value;
        if (!propagate(grid, trial)) return [[cell, value === TREE ? EMPTY : TREE]];
      }
    }
    return null;
  }

  /** Runs the given techniques until none applies. Returns false on a contradiction. */
  function propagateWith(grid, cells, techniques) {
    for (;;) {
      if (contradiction(grid, cells)) return false;
      let changes = null;
      for (const technique of techniques) {
        changes = technique(grid, cells);
        if (changes) break;
      }
      if (!changes) return true;
      apply(cells, changes);
    }
  }

  /*
   * The techniques from simple to hard, each with its weight for the score:
   *   basic        – neighbours of a tree are empty; a full row/column/region
   *                  has no more trees; its last free cells must all be trees
   *   no room      – a tree here would leave a row/column/region without room
   *   n units in n units – n regions lie in n rows/columns (their trees fill
   *                  those rows), or n rows/columns lie in n regions
   *   short trial  – a tree (or an empty cell) here leads to a contradiction
   *                  with basic steps alone
   *   long trial   – the same, following basic, "no room" and
   *                  "one unit in one unit" steps
   */
  const TECHNIQUES = [
    { name: 'basic', weight: 0, step: basicStep },
    { name: 'no room', weight: 1, step: noRoomStep },
    {
      name: 'one unit in one unit',
      weight: 2,
      step: function (grid, cells) {
        return containmentStep(grid, cells, 1);
      },
    },
    {
      name: 'two units in two units',
      weight: 4,
      step: function (grid, cells) {
        return containmentStep(grid, cells, 2);
      },
    },
    {
      name: 'n units in n units',
      weight: 6,
      step: function (grid, cells) {
        for (let n = 3; n < grid.size - 1; n++) {
          const found = containmentStep(grid, cells, n);
          if (found) return found;
        }
        return null;
      },
    },
    {
      name: 'short trial',
      weight: 8,
      step: function (grid, cells) {
        return trialStep(grid, cells, function (g, trial) {
          return propagateWith(g, trial, [basicStep]);
        });
      },
    },
    {
      name: 'long trial',
      weight: 16,
      step: function (grid, cells) {
        return trialStep(grid, cells, function (g, trial) {
          return propagateWith(g, trial, [basicStep, noRoomStep, TECHNIQUES[2].step]);
        });
      },
    },
  ];

  /**
   * Rates how hard a puzzle is to solve by logic alone.
   * Returns { level, score, steps, solved, trees }, where `level` is one of
   * LEVELS ('very-easy', 'easy', 'medium', 'hard', 'very-hard'),
   * where `steps` counts how often each technique was used, `solved` is false
   * if the techniques got stuck (such puzzles count as hard) and `trees` lists
   * the trees found.
   */
  function rateDifficulty(puzzle) {
    const grid = createGrid(puzzle);
    const cells = new Array(grid.size * grid.size).fill(UNKNOWN);
    const steps = {};
    TECHNIQUES.forEach(function (technique) {
      steps[technique.name] = 0;
    });
    let score = 0;
    for (;;) {
      const technique = TECHNIQUES.find(function (candidate) {
        const changes = candidate.step(grid, cells);
        if (changes) apply(cells, changes);
        return changes;
      });
      if (!technique) break;
      steps[technique.name]++;
      score += technique.weight;
    }
    const solved = cells.every(function (value) {
      return value !== UNKNOWN;
    });
    const factor = grid.k * grid.k;
    let level = LEVELS[LEVELS.length - 1];
    if (solved) {
      const index = LEVEL_LIMITS.findIndex(function (limit) {
        return score < limit * factor;
      });
      if (index !== -1) level = LEVELS[index];
    }
    const trees = [];
    cells.forEach(function (value, cell) {
      if (value === TREE) trees.push({ row: Math.floor(cell / grid.size), col: cell % grid.size });
    });
    return { level: level, score: score, steps: steps, solved: solved, trees: trees };
  }

  /**
   * How far a rating is from the wanted level, measured in score points
   * (0 = the level matches).
   */
  function difficultyGap(rating, level, trees) {
    const range = levelRange(level, trees);
    if (!rating.solved) return range.high === Infinity ? 0 : Infinity;
    if (rating.score < range.low) return range.low - rating.score;
    if (rating.score >= range.high) return rating.score - range.high + 1;
    return 0;
  }

  /**
   * Generates up to `attempts` puzzles and returns the first one with the
   * wanted difficulty (one of LEVELS), or else the closest one,
   * as { puzzle, rating, matched }. Pass the result of an earlier call as
   * `best` to continue a search in several parts. With `torus` the boards
   * wrap around at the edges.
   */
  function searchPuzzle(size, trees, difficulty, rng, attempts, best, torus) {
    let result = best || null;
    for (let i = 0; i < attempts && !(result && result.matched); i++) {
      const puzzle = generatePuzzle(size, rng, trees, torus);
      const rating = rateDifficulty(puzzle);
      const gap = difficultyGap(rating, difficulty, trees);
      if (!result || gap < result.gap) {
        result = { puzzle: puzzle, rating: rating, gap: gap, matched: gap === 0 };
      }
    }
    return result;
  }

  /*
   * Boards in progress and solved boards, saved in the browser so a reload keeps
   * them: { <puzzle ID>: { cells, elapsed, undo, solved, saved } } under BOARDS_KEY, where
   * `cells` has one digit per cell (row by row; 0 empty, 1 dot, 2 tree,
   * 3 tree with a question mark), `elapsed` is the time played in ms, `undo`
   * the undo history as [row, col, value] (with a 1 as fourth entry if the step
   * is taken back together with the one before), `solved` is true for solved boards
   * (which need no undo history) and `saved` is when it was saved. Only the
   * most recent boards are kept: MAX_SAVED_BOARDS in progress and, counted
   * separately, MAX_SOLVED_BOARDS solved ones.
   */
  const BOARDS_KEY = 'alberi-boards';
  const MAX_SAVED_BOARDS = 30;
  const MAX_SOLVED_BOARDS = 500;
  const MAX_UNDO_SAVED = 500;

  function readBoards(storage) {
    try {
      const boards = JSON.parse(storage.getItem(BOARDS_KEY));
      if (boards && typeof boards === 'object' && !Array.isArray(boards)) return boards;
    } catch (error) {
      // No storage, or broken data: nothing saved.
    }
    return {};
  }

  /**
   * Saves the board of a puzzle ({ cells: number[][], elapsed, undo, solved }), or
   * removes it if `board` is null. Returns false if saving is not possible.
   */
  function saveBoard(storage, id, board) {
    const boards = readBoards(storage);
    delete boards[id];
    if (board) {
      boards[id] = {
        cells: board.cells.map(function (row) {
          return row.join('');
        }).join(''),
        elapsed: Math.max(0, Math.round(board.elapsed || 0)),
        undo: board.solved ? [] : (board.undo || []).slice(-MAX_UNDO_SAVED),
        saved: Date.now(),
      };
      if (board.solved) boards[id].solved = true;
      const ids = Object.keys(boards).sort(function (a, b) {
        return boards[b].saved - boards[a].saved;
      });
      const solvedIds = ids.filter(function (key) {
        return boards[key].solved;
      });
      const openIds = ids.filter(function (key) {
        return !boards[key].solved;
      });
      solvedIds.slice(MAX_SOLVED_BOARDS).concat(openIds.slice(MAX_SAVED_BOARDS)).forEach(function (old) {
        delete boards[old];
      });
    }
    try {
      storage.setItem(BOARDS_KEY, JSON.stringify(boards));
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Loads the saved board of a puzzle as { cells: number[][], elapsed, undo },
   * or null if there is none or it does not fit the puzzle.
   */
  function loadBoard(storage, id, size) {
    const saved = readBoards(storage)[id];
    if (!saved || typeof saved.cells !== 'string' || !/^[0-3]*$/.test(saved.cells)) return null;
    if (saved.cells.length !== size * size) return null;
    const cells = [];
    for (let row = 0; row < size; row++) {
      cells.push(saved.cells.slice(row * size, (row + 1) * size).split('').map(Number));
    }
    const undo = Array.isArray(saved.undo)
      ? saved.undo.filter(function (step) {
          return (
            Array.isArray(step) &&
            (step.length === 3 || (step.length === 4 && step[3] === 1)) &&
            step.every(Number.isInteger) &&
            step[0] >= 0 && step[0] < size &&
            step[1] >= 0 && step[1] < size &&
            step[2] >= 0 && step[2] <= 3
          );
        })
      : [];
    const elapsed = Number.isFinite(saved.elapsed) && saved.elapsed > 0 ? saved.elapsed : 0;
    return { cells: cells, elapsed: elapsed, undo: undo };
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

  /** Formats a duration in milliseconds in words, e.g. "45 seconds" or "1 minute 20". */
  function durationInWords(ms) {
    const total = Math.max(1, Math.floor(ms / 1000));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    const unit = function (n, name) {
      return n + ' ' + name + (n === 1 ? '' : 's');
    };
    if (hours > 0) return unit(hours, 'hour') + (minutes > 0 ? ' ' + unit(minutes, 'minute') : '');
    if (minutes > 0) return unit(minutes, 'minute') + (seconds > 0 ? ' ' + seconds : '');
    return unit(seconds, 'second');
  }

  /** The message for sharing a solved puzzle together with the time it took. */
  function shareText(ms, link) {
    return 'Hey, I solved this Alberi in ' + durationInWords(ms) + ', try it yourself: ' + link;
  }

  const Alberi = {
    formatDuration: formatDuration,
    cellsRuledOut: cellsRuledOut,
    remainingLines: remainingLines,
    regionsWithOneLeft: regionsWithOneLeft,
    durationInWords: durationInWords,
    shareText: shareText,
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
    TORUS_SIZES: TORUS_SIZES,
    rateDifficulty: rateDifficulty,
    searchPuzzle: searchPuzzle,
    LEVELS: LEVELS,
    levelRange: levelRange,
    BOARDS_KEY: BOARDS_KEY,
    MAX_SAVED_BOARDS: MAX_SAVED_BOARDS,
    MAX_SOLVED_BOARDS: MAX_SOLVED_BOARDS,
    saveBoard: saveBoard,
    loadBoard: loadBoard,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Alberi;
  } else {
    root.Alberi = Alberi;
  }
})(this);
