/*
 * Straights – game logic (9×9).
 *
 * Rules: the board has white and black cells. Every white cell gets a digit
 * from 1 to 9. No digit may appear twice in a row or column – including black
 * cells that show a digit. Every unbroken horizontal or vertical run of white
 * cells (a "compartment") must form a straight: consecutive digits without
 * gaps, in any order, e.g. 4-2-5-3.
 *
 * Jigsaw variant: the board is additionally divided into 9 regions of 9
 * cells each (black cells included). No digit may appear twice in a region.
 *
 * A puzzle is an object { black, givens, regions? }, all arrays with 81
 * entries (row by row): black[i] is true for black cells, givens[i] is the
 * given digit (0 = empty), regions[i] is the region number 0-8 (jigsaw only;
 * missing or null for the classic variant). Black cells may have a digit.
 *
 * The file works in the browser (as the global object `Straights`) and in
 * Node.js (via require), so the logic can be tested without a browser.
 */
(function (root) {
  'use strict';

  const SIZE = 9;
  const CELLS = SIZE * SIZE;
  const ALL = 0x3fe; // bits 1 to 9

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

  function popcount(mask) {
    let count = 0;
    while (mask) {
      mask &= mask - 1;
      count++;
    }
    return count;
  }

  function lowestDigit(mask) {
    return 31 - Math.clz32(mask & -mask);
  }

  function digitsOf(mask) {
    const list = [];
    for (let d = 1; d <= 9; d++) if (mask & (1 << d)) list.push(d);
    return list;
  }

  /** Bit mask of the digits a … a+len-1. */
  function rangeMask(a, len) {
    return ((1 << len) - 1) << a;
  }

  /**
   * Returns all compartments: unbroken horizontal or vertical runs of white
   * cells, each as a list of cell indices.
   */
  function getCompartments(black) {
    const list = [];
    for (let line = 0; line < SIZE; line++) {
      for (const horizontal of [true, false]) {
        let current = [];
        for (let k = 0; k <= SIZE; k++) {
          const i = horizontal ? line * SIZE + k : k * SIZE + line;
          if (k < SIZE && !black[i]) {
            current.push(i);
          } else if (current.length) {
            list.push({ cells: current, horizontal: horizontal });
            current = [];
          }
        }
      }
    }
    return list;
  }

  /** Cells of every region (jigsaw), as lists of cell indices; [] for the classic variant. */
  function regionCells(regions) {
    if (!regions) return [];
    const list = Array.from({ length: SIZE }, function () {
      return [];
    });
    for (let i = 0; i < CELLS; i++) list[regions[i]].push(i);
    return list;
  }

  /**
   * All units in which a digit may appear at most once: rows, columns and,
   * for jigsaw puzzles, regions. Each unit is { cells, kind, index }.
   */
  function getUnits(regions) {
    const units = [];
    for (let k = 0; k < SIZE; k++) {
      const row = [];
      const col = [];
      for (let j = 0; j < SIZE; j++) {
        row.push(k * SIZE + j);
        col.push(j * SIZE + k);
      }
      units.push({ cells: row, kind: 'row', index: k }, { cells: col, kind: 'column', index: k });
    }
    regionCells(regions).forEach(function (cells, k) {
      units.push({ cells: cells, kind: 'region', index: k });
    });
    return units;
  }

  /** The region of a compartment if all its cells lie in the same region, otherwise -1. */
  function compartmentRegion(comp, regions) {
    if (!regions) return -1;
    const id = regions[comp.cells[0]];
    return comp.cells.every(function (i) {
      return regions[i] === id;
    })
      ? id
      : -1;
  }

  /**
   * Precomputed structures for solver and checks; they depend only on the
   * pattern of black cells and the regions.
   */
  function analyze(black, regions) {
    const compartments = getCompartments(black);
    const units = getUnits(regions);
    const peerSets = Array.from({ length: CELLS }, function () {
      return new Set();
    });
    for (const unit of units) {
      for (const i of unit.cells) {
        for (const j of unit.cells) if (j !== i && !black[j]) peerSets[i].add(j);
      }
    }
    const peers = peerSets.map(function (set) {
      return Array.from(set);
    });
    const regionList = regionCells(regions);
    // For each compartment: the white cells outside the compartment in the same
    // row or column, and in the same region if the compartment lies inside one.
    const outside = compartments.map(function (comp) {
      const first = comp.cells[0];
      const result = new Set();
      for (let k = 0; k < SIZE; k++) {
        const i = comp.horizontal
          ? Math.floor(first / SIZE) * SIZE + k
          : k * SIZE + (first % SIZE);
        if (!black[i] && comp.cells.indexOf(i) === -1) result.add(i);
      }
      const region = compartmentRegion(comp, regions);
      if (region !== -1) {
        for (const i of regionList[region]) {
          if (!black[i] && comp.cells.indexOf(i) === -1) result.add(i);
        }
      }
      return Array.from(result);
    });
    return { compartments: compartments, peers: peers, outside: outside, units: units };
  }

  /**
   * Initial candidates: givens are fixed, otherwise everything except the
   * black-cell digits in the same row, column or region.
   */
  function initialCandidates(puzzle, info) {
    const cands = new Uint16Array(CELLS);
    for (let i = 0; i < CELLS; i++) cands[i] = puzzle.black[i] ? 0 : puzzle.givens[i] ? 1 << puzzle.givens[i] : ALL;
    for (const unit of info.units) {
      let blackDigits = 0;
      for (const i of unit.cells) if (puzzle.black[i] && puzzle.givens[i]) blackDigits |= 1 << puzzle.givens[i];
      for (const i of unit.cells) {
        if (!puzzle.black[i] && !puzzle.givens[i]) cands[i] &= ~blackDigits;
      }
    }
    return cands;
  }

  /**
   * Logical deductions without guessing, until nothing changes any more:
   *  - A fixed digit is removed everywhere else in its row and column.
   *  - A compartment of length L can only contain straights a … a+L-1 that fit
   *    the candidates; digits outside all possible straights are removed.
   *  - Digits contained in every possible straight must be in the compartment:
   *    they are removed from the rest of the row or column, and if only one
   *    cell of the compartment can hold such a digit, it goes there.
   * Returns false on a contradiction.
   */
  function propagate(cands, info) {
    const done = new Uint8Array(CELLS);
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < CELLS; i++) {
        const mask = cands[i];
        if (done[i] || !mask || mask & (mask - 1)) continue;
        done[i] = 1;
        for (const p of info.peers[i]) {
          if (cands[p] & mask) {
            cands[p] &= ~mask;
            if (!cands[p]) return false;
            changed = true;
          }
        }
      }
      for (let k = 0; k < info.compartments.length; k++) {
        const cells = info.compartments[k].cells;
        const len = cells.length;
        let union = 0;
        for (const i of cells) union |= cands[i];
        let allowed = 0;
        let required = ALL;
        for (let a = 1; a + len <= 10; a++) {
          const range = rangeMask(a, len);
          if ((union & range) !== range) continue;
          let fits = true;
          for (const i of cells) {
            if (!(cands[i] & range)) {
              fits = false;
              break;
            }
          }
          if (!fits) continue;
          allowed |= range;
          required &= range;
        }
        if (!allowed) return false;
        for (const i of cells) {
          if (cands[i] & ~allowed) {
            cands[i] &= allowed;
            if (!cands[i]) return false;
            changed = true;
          }
        }
        if (len === 1) continue;
        for (let d = 1; d <= 9; d++) {
          const bit = 1 << d;
          if (!(required & bit)) continue;
          let count = 0;
          let last = -1;
          for (const i of cells) {
            if (cands[i] & bit) {
              count++;
              last = i;
            }
          }
          if (count === 0) return false;
          if (count === 1 && cands[last] !== bit) {
            cands[last] = bit;
            changed = true;
          }
          for (const o of info.outside[k]) {
            if (cands[o] & bit) {
              cands[o] &= ~bit;
              if (!cands[o]) return false;
              changed = true;
            }
          }
        }
      }
    }
    return true;
  }

  function isComplete(cands, black) {
    for (let i = 0; i < CELLS; i++) {
      if (black[i]) continue;
      const mask = cands[i];
      if (!mask || mask & (mask - 1)) return false;
    }
    return true;
  }

  function toGrid(cands, puzzle) {
    const grid = new Array(CELLS);
    for (let i = 0; i < CELLS; i++) {
      grid[i] = puzzle.black[i] ? puzzle.givens[i] : lowestDigit(cands[i]);
    }
    return grid;
  }

  /**
   * Searches for solutions, at most `limit` of them. Each solution is an array
   * of 81 digits (black cells: their digit or 0). With `rng`, digits are tried
   * in random order; `maxNodes` limits the search.
   */
  function findSolutions(puzzle, limit, options) {
    const opts = options || {};
    const max = limit || Infinity;
    const info = opts.info || analyze(puzzle.black, puzzle.regions);
    const solutions = [];
    let nodes = 0;
    let aborted = false;

    function search(cands) {
      if (solutions.length >= max || aborted) return;
      if (opts.maxNodes && ++nodes > opts.maxNodes) {
        aborted = true;
        return;
      }
      if (!propagate(cands, info)) return;
      let best = -1;
      let bestCount = 10;
      for (let i = 0; i < CELLS; i++) {
        if (puzzle.black[i]) continue;
        const count = popcount(cands[i]);
        if (count > 1 && count < bestCount) {
          best = i;
          bestCount = count;
        }
      }
      if (best === -1) {
        solutions.push(toGrid(cands, puzzle));
        return;
      }
      let digits = digitsOf(cands[best]);
      if (opts.rng) digits = shuffle(digits, opts.rng);
      for (const d of digits) {
        const next = cands.slice();
        next[best] = 1 << d;
        search(next);
        if (solutions.length >= max || aborted) return;
      }
    }

    search(initialCandidates(puzzle, info));
    if (aborted) solutions.aborted = true;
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

  /** True if the puzzle can be solved completely by logical deductions alone (without guessing). */
  function solvableWithoutGuessing(puzzle, info) {
    const analysis = info || analyze(puzzle.black, puzzle.regions);
    const cands = initialCandidates(puzzle, analysis);
    return propagate(cands, analysis) && isComplete(cands, puzzle.black);
  }

  /**
   * Checks a (partially) filled state. `values` has 81 entries: the digit in
   * every white cell (given or entered, 0 = empty).
   * Returns the indices of all cells that break a rule: duplicate digits in a
   * row, column or region, and completely filled compartments that are not a straight.
   */
  function getConflicts(puzzle, values) {
    const digit = function (i) {
      return puzzle.black[i] ? puzzle.givens[i] : values[i];
    };
    const bad = new Set();
    for (const unit of getUnits(puzzle.regions)) {
      const seen = new Map();
      for (const i of unit.cells) {
        const d = digit(i);
        if (!d) continue;
        if (!seen.has(d)) seen.set(d, []);
        seen.get(d).push(i);
      }
      for (const cells of seen.values()) {
        if (cells.length > 1) cells.forEach(function (i) {
          bad.add(i);
        });
      }
    }
    for (const comp of getCompartments(puzzle.black)) {
      const digits = comp.cells.map(digit);
      if (digits.some(function (d) {
        return !d;
      })) continue;
      if (Math.max.apply(null, digits) - Math.min.apply(null, digits) !== digits.length - 1) {
        comp.cells.forEach(function (i) {
          bad.add(i);
        });
      }
    }
    return Array.from(bad).sort(function (a, b) {
      return a - b;
    });
  }

  /** Solved when all white cells are filled and no rule is broken. */
  function isSolved(puzzle, values) {
    for (let i = 0; i < CELLS; i++) {
      if (!puzzle.black[i] && !values[i]) return false;
    }
    return getConflicts(puzzle, values).length === 0;
  }

  /** Random, point-symmetric pattern of black cells (between `min` and `max` of them). */
  function randomBlackPattern(rng, min, max) {
    const black = new Array(CELLS).fill(false);
    const target = min + Math.floor(rng() * (max - min + 1));
    let count = 0;
    for (const i of shuffle(Array.from({ length: 41 }, function (_, k) {
      return k;
    }), rng)) {
      if (count >= target) break;
      black[i] = black[CELLS - 1 - i] = true;
      count += i === 40 ? 1 : 2;
    }
    return black;
  }

  /** True if every region is connected (via edges only). */
  function regionsAreConnected(regions) {
    for (const cells of regionCells(regions)) {
      if (!cells.length) return false;
      const seen = new Set([cells[0]]);
      const stack = [cells[0]];
      while (stack.length) {
        const i = stack.pop();
        for (const j of neighbours(i)) {
          if (regions[j] === regions[i] && !seen.has(j)) {
            seen.add(j);
            stack.push(j);
          }
        }
      }
      if (seen.size !== cells.length) return false;
    }
    return true;
  }

  function neighbours(i) {
    const r = Math.floor(i / SIZE);
    const c = i % SIZE;
    const list = [];
    if (r > 0) list.push(i - SIZE);
    if (r < SIZE - 1) list.push(i + SIZE);
    if (c > 0) list.push(i - 1);
    if (c < SIZE - 1) list.push(i + 1);
    return list;
  }

  /**
   * Random jigsaw regions: start from the nine 3×3 boxes and repeatedly swap
   * two neighbouring cells of different regions, keeping every region connected.
   */
  function randomRegions(rng) {
    const regions = [];
    for (let i = 0; i < CELLS; i++) {
      regions.push(Math.floor(Math.floor(i / SIZE) / 3) * 3 + Math.floor((i % SIZE) / 3));
    }
    let swaps = 0;
    for (let attempt = 0; attempt < 5000 && swaps < 150; attempt++) {
      const a = Math.floor(rng() * CELLS);
      const options = neighbours(a);
      const b = options[Math.floor(rng() * options.length)];
      if (regions[a] === regions[b]) continue;
      // Swapping a with a neighbour c of b keeps both region sizes at 9.
      const others = [];
      for (let c = 0; c < CELLS; c++) {
        if (regions[c] === regions[b] && c !== b) {
          if (neighbours(c).some(function (n) {
            return regions[n] === regions[a];
          })) others.push(c);
        }
      }
      if (!others.length) continue;
      const c = others[Math.floor(rng() * others.length)];
      // a joins b's region, c joins a's region.
      const ra = regions[a];
      const rb = regions[b];
      regions[a] = rb;
      regions[c] = ra;
      if (regionsAreConnected(regions)) swaps++;
      else {
        regions[a] = ra;
        regions[c] = rb;
      }
    }
    return regions;
  }

  const MIN_GIVENS_EASY = 22;
  const HARD_SEARCH_LIMIT = 20000;

  /**
   * Generates a puzzle with exactly one solution. Returns { black, givens, regions, solution }
   * (regions is null for the classic variant; pass { jigsaw: true } as options for jigsaw).
   * Difficulty:
   *   "easy":   solvable without guessing, at least 22 givens in white cells
   *   "medium": solvable without guessing, as few givens as possible
   *   "hard":   unique solution, but not solvable with the simple deductions of
   *             `propagate` alone (if possible; otherwise like "medium" with fewer givens)
   */
  function generatePuzzle(difficulty, rng, options) {
    const random = rng || Math.random;
    const jigsaw = Boolean(options && options.jigsaw);
    const level = difficulty === 'easy' || difficulty === 'hard' ? difficulty : 'medium';
    let regions = null;
    for (let round = 0, attempt = 0; ; attempt++) {
      // Most combinations of regions and black cells have no solution at all, so
      // jigsaw tries many cheap, short searches: a new region layout every 10
      // attempts, a little more black cells, and a small search limit.
      if (jigsaw && attempt % 10 === 0) regions = randomRegions(random);
      const black = jigsaw ? randomBlackPattern(random, 22, 30) : randomBlackPattern(random, 18, 26);
      const info = analyze(black, regions);
      const empty = { black: black, givens: new Array(CELLS).fill(0), regions: regions };
      const found = findSolutions(empty, 1, { info: info, rng: random, maxNodes: jigsaw ? 300 : 2000 });
      if (!found.length) continue;
      const solution = found[0];

      // Give some black cells a digit that is missing from their row, column and region.
      const givens = solution.slice();
      for (let i = 0; i < CELLS; i++) {
        if (!black[i] || random() > 0.35) continue;
        let free = ALL;
        for (const unit of info.units) {
          if (unit.cells.indexOf(i) === -1) continue;
          for (const j of unit.cells) free &= ~(1 << givens[j]);
        }
        const choices = digitsOf(free);
        if (choices.length) givens[i] = choices[Math.floor(random() * choices.length)];
      }
      for (let i = 0; i < CELLS; i++) solution[i] = black[i] ? givens[i] : solution[i];

      // Remove givens from white cells as long as the puzzle stays uniquely (or logically) solvable.
      const puzzle = { black: black, givens: givens, regions: regions };
      const whites = [];
      for (let i = 0; i < CELLS; i++) if (!black[i]) whites.push(i);
      let left = whites.length;
      for (const i of shuffle(whites, random)) {
        if (level === 'easy' && left <= MIN_GIVENS_EASY) break;
        const keep = givens[i];
        givens[i] = 0;
        let ok;
        if (level === 'hard') {
          // Bounded search: the uniqueness of the final puzzle must be quick to prove,
          // because puzzleFromId checks it again (with a larger limit) when a link is opened.
          const found = findSolutions(puzzle, 2, { info: info, maxNodes: HARD_SEARCH_LIMIT });
          ok = found.length === 1 && !found.aborted;
        } else {
          ok = solvableWithoutGuessing(puzzle, info);
        }
        if (ok) left--;
        else givens[i] = keep;
      }
      if (level === 'hard' && ++round < 20 && solvableWithoutGuessing(puzzle, info)) continue;
      return { black: black, givens: givens, regions: regions, solution: solution };
    }
  }

  /*
   * Puzzle IDs for sharing.
   *
   * The ID contains the puzzle itself, so shared links stay valid even after
   * changes to the generator:
   *   1st character: "9" (classic) or "j" (jigsaw)
   *   rest:          every cell (row by row) as a number in base 20, written
   *                  in base 62 (0-9, a-z, A-Z). Cell values: 0 = white and empty,
   *                  1-9 = white with a given, 10 = black, 11-19 = black with digit 1-9.
   *                  For jigsaw, the region of every cell (base 9, regions renumbered
   *                  in order of first appearance) comes first, in the same number.
   */
  const ID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

  /** Renumbers regions in order of first appearance, so equal layouts get equal IDs. */
  function normalizeRegions(regions) {
    const mapping = new Map();
    return regions.map(function (id) {
      if (!mapping.has(id)) mapping.set(id, mapping.size);
      return mapping.get(id);
    });
  }

  function puzzleToId(puzzle) {
    let value = 0n;
    if (puzzle.regions) {
      for (const id of normalizeRegions(puzzle.regions)) value = value * 9n + BigInt(id);
    }
    for (let i = 0; i < CELLS; i++) {
      const code = puzzle.black[i] ? 10 + puzzle.givens[i] : puzzle.givens[i];
      value = value * 20n + BigInt(code);
    }
    let digits = '';
    do {
      digits = ID_ALPHABET[Number(value % 62n)] + digits;
      value /= 62n;
    } while (value > 0n);
    return (puzzle.regions ? 'j' : '9') + digits;
  }

  /**
   * Reads a puzzle from an ID. Returns { black, givens, regions }, or null if
   * the ID is invalid or does not describe a puzzle with exactly one solution.
   */
  function puzzleFromId(id) {
    if (typeof id !== 'string' || !/^[9j][0-9a-zA-Z]{1,130}$/.test(id)) return null;
    const jigsaw = id[0] === 'j';
    let value = 0n;
    for (const char of id.slice(1)) value = value * 62n + BigInt(ID_ALPHABET.indexOf(char));
    const black = new Array(CELLS);
    const givens = new Array(CELLS);
    for (let i = CELLS - 1; i >= 0; i--) {
      const code = Number(value % 20n);
      value /= 20n;
      black[i] = code >= 10;
      givens[i] = code >= 10 ? code - 10 : code;
    }
    let regions = null;
    if (jigsaw) {
      regions = new Array(CELLS);
      for (let i = CELLS - 1; i >= 0; i--) {
        regions[i] = Number(value % 9n);
        value /= 9n;
      }
      const sizes = new Array(SIZE).fill(0);
      for (const r of regions) sizes[r]++;
      if (sizes.some(function (n) {
        return n !== SIZE;
      })) return null; // every region needs exactly 9 cells
      if (!regionsAreConnected(regions)) return null;
    }
    if (value !== 0n) return null; // number too large for a 9×9 board
    const puzzle = { black: black, givens: givens, regions: regions };
    if (puzzleToId(puzzle) !== id) return null; // accept only the canonical spelling
    const found = findSolutions(puzzle, 2, { maxNodes: 200000 });
    if (found.length !== 1 || found.aborted) return null;
    return puzzle;
  }

  /*
   * Hints: the next step with a justification a person could find by hand –
   * no trial and error. The starting point is the current game state: entered
   * digits and, if present, the notes of a cell. That a digit already appears
   * in the same row or column is taken into account silently.
   *
   * Techniques are tried from simple to hard; the first match is returned as
   *   { technique, text: [sentences], focus: [cells], reasons: [cells],
   *     place: { cell, digit } | null,
   *     eliminate: [{ cell, remove, keep }] | null,   (bit masks)
   *     clear: [cells] | null, clearNotes: [cells] | null, applyLabel }
   */

  function rowOf(i) {
    return Math.floor(i / SIZE);
  }

  function colOf(i) {
    return i % SIZE;
  }

  function cellName(i) {
    return '(R' + (rowOf(i) + 1) + ', C' + (colOf(i) + 1) + ')';
  }

  function joinList(items) {
    if (items.length <= 1) return items.join('');
    return items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
  }

  function digitList(mask) {
    return joinList(digitsOf(mask).map(String));
  }

  /** "3 or 4" instead of "3 and 4". */
  function digitChoice(mask) {
    const list = digitsOf(mask).map(String);
    if (list.length <= 1) return list.join('');
    return list.slice(0, -1).join(', ') + ' or ' + list[list.length - 1];
  }

  const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

  function rangeText(a, len) {
    return len === 1 ? String(a) : a + '–' + (a + len - 1);
  }

  function compartmentName(comp) {
    const first = comp.cells[0];
    const last = comp.cells[comp.cells.length - 1];
    return comp.horizontal
      ? 'the horizontal compartment in row ' + (rowOf(first) + 1) +
          ' (columns ' + (colOf(first) + 1) + '–' + (colOf(last) + 1) + ')'
      : 'the vertical compartment in column ' + (colOf(first) + 1) +
          ' (rows ' + (rowOf(first) + 1) + '–' + (rowOf(last) + 1) + ')';
  }

  function capitalize(text) {
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  /** Candidates from the player's point of view: everything not in the row/column/region and allowed by the notes. */
  function playerCandidates(puzzle, values, notes) {
    const digit = function (i) {
      return puzzle.black[i] ? puzzle.givens[i] : values[i];
    };
    const regionOf = function (i) {
      return puzzle.regions ? puzzle.regions[i] : -1;
    };
    const rowSeen = new Array(SIZE).fill(0);
    const colSeen = new Array(SIZE).fill(0);
    const regionSeen = new Array(SIZE).fill(0);
    for (let i = 0; i < CELLS; i++) {
      const d = digit(i);
      if (!d) continue;
      rowSeen[rowOf(i)] |= 1 << d;
      colSeen[colOf(i)] |= 1 << d;
      if (puzzle.regions) regionSeen[regionOf(i)] |= 1 << d;
    }
    const regionMask = function (i) {
      return puzzle.regions ? regionSeen[regionOf(i)] : 0;
    };
    const cands = new Uint16Array(CELLS);
    for (let i = 0; i < CELLS; i++) {
      if (puzzle.black[i]) continue;
      if (digit(i)) {
        cands[i] = 1 << digit(i);
        continue;
      }
      let mask = ALL & ~rowSeen[rowOf(i)] & ~colSeen[colOf(i)] & ~regionMask(i);
      if (notes && notes[i]) mask &= notes[i];
      cands[i] = mask;
    }
    return {
      cands: cands,
      digit: digit,
      rowSeen: rowSeen,
      colSeen: colSeen,
      regionMask: regionMask,
      regions: puzzle.regions || null,
      notes: notes,
    };
  }

  /** Why the digits in `mask` are impossible in cell i, e.g. "3 and 4 are already in row 2". */
  function exclusionReason(i, mask, state) {
    const inRow = mask & state.rowSeen[rowOf(i)];
    const inCol = mask & state.colSeen[colOf(i)] & ~inRow;
    const inRegion = mask & state.regionMask(i) & ~inRow & ~inCol;
    const byNotes = mask & ~inRow & ~inCol & ~inRegion;
    const verb = function (m) {
      return popcount(m) === 1 ? ' is' : ' are';
    };
    const the = function (m) {
      return popcount(m) === 1 ? 'the ' : '';
    };
    const parts = [];
    if (inRow) parts.push(the(inRow) + digitList(inRow) + verb(inRow) + ' already in row ' + (rowOf(i) + 1));
    if (inCol) parts.push(the(inCol) + digitList(inCol) + verb(inCol) + ' already in column ' + (colOf(i) + 1));
    if (inRegion) parts.push(the(inRegion) + digitList(inRegion) + verb(inRegion) + ' already in its region');
    if (byNotes) parts.push('your notes exclude ' + digitList(byNotes));
    return parts.join('; ');
  }

  /** Why digit d cannot go in any cell of a compartment. */
  function missingDigitReason(comp, d, state) {
    const first = comp.cells[0];
    if (comp.horizontal && state.rowSeen[rowOf(first)] & (1 << d)) {
      return 'the ' + d + ' is already in row ' + (rowOf(first) + 1);
    }
    if (!comp.horizontal && state.colSeen[colOf(first)] & (1 << d)) {
      return 'the ' + d + ' is already in column ' + (colOf(first) + 1);
    }
    if (state.regions && compartmentRegion(comp, state.regions) !== -1 && state.regionMask(first) & (1 << d)) {
      return 'the ' + d + ' is already in the region of this compartment';
    }
    return 'no cell can hold the ' + d + ' (' + comp.cells.map(function (i) {
      const v = state.digit(i);
      return cellName(i) + ': ' + (v ? 'it holds the ' + v : exclusionReason(i, 1 << d, state));
    }).join('; ') + ')';
  }

  /** Possible and impossible straights of a compartment (with reason) for the given candidates. */
  function compartmentRanges(cells, cands) {
    const len = cells.length;
    let union = 0;
    for (const i of cells) union |= cands[i];
    const ranges = [];
    let allowed = 0;
    let required = ALL;
    for (let a = 1; a + len <= 10; a++) {
      const mask = rangeMask(a, len);
      let badCell = -1;
      for (const i of cells) {
        if (!(cands[i] & mask)) {
          badCell = i;
          break;
        }
      }
      const missing = badCell === -1 ? mask & ~union : 0;
      const ok = badCell === -1 && !missing;
      ranges.push({ a: a, mask: mask, ok: ok, badCell: badCell, missing: missing ? lowestDigit(missing) : 0 });
      if (ok) {
        allowed |= mask;
        required &= mask;
      }
    }
    if (!allowed) required = 0;
    return { ranges: ranges, allowed: allowed, required: required, len: len };
  }

  function rangeSummary(info) {
    const ok = info.ranges.filter(function (r) {
      return r.ok;
    });
    const texts = ok.map(function (r) {
      return rangeText(r.a, info.len);
    });
    return ok.length === 1
      ? 'The only possible straight is ' + texts[0] + '.'
      : 'Possible straights are ' + joinList(texts) + '.';
  }

  /** Reasons for impossible straights; straights with the same reason are grouped. */
  function excludedRangeTexts(comp, info, ranges, state) {
    const groups = new Map();
    for (const r of ranges) {
      let reason;
      if (r.badCell !== -1) {
        const d = state.digit(r.badCell);
        reason = d
          ? 'the ' + d + ' in ' + cellName(r.badCell) + ' lies outside'
          : cellName(r.badCell) + " can't hold any of these digits (" +
            exclusionReason(r.badCell, r.mask, state) + ')';
      } else {
        reason = missingDigitReason(comp, r.missing, state);
      }
      if (!groups.has(reason)) groups.set(reason, []);
      groups.get(reason).push(rangeText(r.a, info.len));
    }
    const texts = [];
    groups.forEach(function (names, reason) {
      texts.push(
        (names.length === 1 ? 'Straight ' + names[0] + ' is' : 'Straights ' + joinList(names) + ' are') +
          ' impossible: ' + reason + '.'
      );
    });
    return texts;
  }

  function emptyCells(cells, state) {
    return cells.filter(function (i) {
      return !state.digit(i);
    });
  }

  function eliminationHint(technique, text, removals, state, reasons) {
    const eliminate = removals.map(function (e) {
      return { cell: e.cell, remove: e.remove, keep: state.cands[e.cell] & ~e.remove };
    });
    const summary = removals.map(function (e) {
      return digitList(e.remove) + ' in ' + cellName(e.cell);
    });
    return {
      technique: technique,
      text: text.concat('Eliminated: ' + summary.join('; ') + '.'),
      focus: removals.map(function (e) {
        return e.cell;
      }),
      reasons: reasons,
      place: null,
      eliminate: eliminate,
      clear: null,
      clearNotes: null,
      applyLabel: 'Update notes',
    };
  }

  function placementHint(technique, text, cell, digit, reasons) {
    return {
      technique: technique,
      text: text,
      focus: [cell],
      reasons: reasons,
      place: { cell: cell, digit: digit },
      eliminate: null,
      clear: null,
      clearNotes: null,
      applyLabel: 'Enter digit',
    };
  }

  // 1. Single candidate: only one digit left (row, column and notes exclude all others).
  function findNakedSingle(puzzle, state, notes) {
    const found = [];
    for (let i = 0; i < CELLS; i++) {
      if (puzzle.black[i] || state.digit(i) || popcount(state.cands[i]) !== 1) continue;
      const d = lowestDigit(state.cands[i]);
      const r = rowOf(i);
      const c = colOf(i);
      const inRow = state.rowSeen[r] & ~(1 << d);
      const inCol = state.colSeen[c] & ~inRow & ~(1 << d);
      const inRegion = state.regionMask(i) & ~inRow & ~inCol & ~(1 << d);
      const byNotes = ALL & ~state.rowSeen[r] & ~state.colSeen[c] & ~state.regionMask(i) & ~(1 << d);
      const text = [];
      const the = function (m) {
        return popcount(m) === 1 ? 'the ' : '';
      };
      if (inRow) text.push('Row ' + (r + 1) + ' already contains ' + the(inRow) + digitList(inRow) + '.');
      if (inCol) {
        text.push('Column ' + (c + 1) + (inRow ? ' also contains ' : ' already contains ') + the(inCol) + digitList(inCol) + '.');
      }
      if (inRegion) {
        text.push('Its region' + (inRow || inCol ? ' also contains ' : ' already contains ') + the(inRegion) + digitList(inRegion) + '.');
      }
      if (byNotes && notes && notes[i]) text.push('Your notes exclude ' + digitList(byNotes) + '.');
      text.push('So ' + cellName(i) + ' can only be ' + d + '.');
      const reasons = [];
      for (let j = 0; j < CELLS; j++) {
        const sameRegion = state.regions && state.regions[j] === state.regions[i];
        if (j === i || !state.digit(j)) continue;
        if (rowOf(j) === r || colOf(j) === c || sameRegion) reasons.push(j);
      }
      found.push(placementHint('Single candidate', text, i, d, reasons));
    }
    return found;
  }

  // 2. A digit must be in the compartment, but only one cell can hold it.
  function findHiddenSingle(comps, state) {
    const found = [];
    for (const comp of comps) {
      if (comp.cells.length < 2) continue;
      const info = compartmentRanges(comp.cells, state.cands);
      for (const d of digitsOf(info.required)) {
        const bit = 1 << d;
        const holders = comp.cells.filter(function (i) {
          return state.cands[i] & bit;
        });
        if (holders.length !== 1 || state.digit(holders[0])) continue;
        const cell = holders[0];
        const excluded = info.ranges.filter(function (r) {
          return !r.ok;
        });
        const text = [
          capitalize(compartmentName(comp)) + ' has ' + info.len + ' cells. ' + rangeSummary(info),
        ];
        if (excluded.length <= 3) text.push.apply(text, excludedRangeTexts(comp, info, excluded, state));
        text.push(
          (info.ranges.filter(function (r) {
            return r.ok;
          }).length === 1
            ? 'It contains'
            : 'Each of them contains') +
            ' the ' + d + ', so the ' + d + ' must be in this compartment.',
          "The " + d + " can't go in the other cells of the compartment: " +
            comp.cells
              .filter(function (i) {
                return i !== cell;
              })
              .map(function (i) {
                const v = state.digit(i);
                return cellName(i) + (v ? ' already holds the ' + v : ': ' + exclusionReason(i, bit, state));
              })
              .join('; ') + '.',
          'So the ' + d + ' goes in ' + cellName(cell) + '.'
        );
        found.push(placementHint('Digit must be in the compartment', text, cell, d, comp.cells.filter(function (i) {
          return i !== cell;
        })));
      }
    }
    return found;
  }

  // 3. Digits that are not in any possible straight of the compartment are removed.
  function findRangeElimination(comps, state) {
    const found = [];
    for (const comp of comps) {
      if (comp.cells.length < 2) continue;
      const info = compartmentRanges(comp.cells, state.cands);
      if (!info.allowed) continue;
      const removals = [];
      let removed = 0;
      for (const i of emptyCells(comp.cells, state)) {
        const remove = state.cands[i] & ~info.allowed;
        if (remove) {
          removals.push({ cell: i, remove: remove });
          removed |= remove;
        }
      }
      if (!removals.length) continue;
      const relevant = info.ranges.filter(function (r) {
        return !r.ok && r.mask & removed;
      });
      const text = [capitalize(compartmentName(comp)) + ' has ' + info.len + ' cells.']
        .concat(excludedRangeTexts(comp, info, relevant, state))
        .concat(
          rangeSummary(info) +
            (info.ranges.filter(function (r) {
              return r.ok;
            }).length === 1
              ? " Digits outside of it can't appear in the compartment."
              : " Digits outside of them can't appear in the compartment.")
        );
      const reasons = comp.cells.filter(function (i) {
        return state.digit(i);
      });
      relevant.forEach(function (r) {
        if (r.badCell !== -1 && reasons.indexOf(r.badCell) === -1) reasons.push(r.badCell);
      });
      found.push(eliminationHint('Narrowing the straight', text, removals, state, reasons));
    }
    return found;
  }

  // 4. Digits contained in every possible straight are removed from the rest of the row or column.
  function findRequiredElimination(comps, state) {
    const found = [];
    for (const comp of comps) {
      if (comp.cells.length < 2) continue;
      const info = compartmentRanges(comp.cells, state.cands);
      if (!info.required) continue;
      const first = comp.cells[0];
      const targets = [];
      for (let k = 0; k < SIZE; k++) {
        targets.push(comp.horizontal ? rowOf(first) * SIZE + k : k * SIZE + colOf(first));
      }
      const region = state.regions ? compartmentRegion(comp, state.regions) : -1;
      if (region !== -1) {
        for (let i = 0; i < CELLS; i++) {
          if (state.regions[i] === region && targets.indexOf(i) === -1) targets.push(i);
        }
      }
      const removals = [];
      for (const i of targets) {
        if (comp.cells.indexOf(i) !== -1 || state.digit(i) || !state.cands[i]) continue;
        const remove = state.cands[i] & info.required;
        if (remove) removals.push({ cell: i, remove: remove });
      }
      if (!removals.length) continue;
      const line =
        (comp.horizontal ? 'row ' + (rowOf(first) + 1) : 'column ' + (colOf(first) + 1)) +
        (region !== -1 ? ' or in its region (the whole compartment lies inside one region)' : '');
      const okCount = info.ranges.filter(function (r) {
        return r.ok;
      }).length;
      const text = [
        capitalize(compartmentName(comp)) + ' has ' + info.len + ' cells. ' + rangeSummary(info),
        (okCount === 1 ? 'It contains ' : 'Each of them contains ') +
          (popcount(info.required) === 1
            ? 'the ' + digitList(info.required) + ". This digit must be in this compartment, so it can't appear anywhere else in "
            : digitList(info.required) + ". These digits must be in this compartment, so they can't appear anywhere else in ") +
          line + '.',
      ];
      found.push(eliminationHint('Sure digits', text, removals, state, comp.cells));
    }
    return found;
  }

  /** Rows, columns and regions with a readable name for hint texts. */
  function lines(regions) {
    return getUnits(regions).map(function (unit) {
      const name =
        unit.kind === 'region'
          ? 'the region of ' + cellName(unit.cells[0])
          : unit.kind + ' ' + (unit.index + 1);
      return { cells: unit.cells, name: name };
    });
  }

  function combinations(list, k) {
    if (k === 0) return [[]];
    const result = [];
    for (let i = 0; i <= list.length - k; i++) {
      for (const rest of combinations(list.slice(i + 1), k - 1)) result.push([list[i]].concat(rest));
    }
    return result;
  }

  // 5. k cells of a row/column/region with only k candidates between them (naked pair, naked triple).
  function findNakedSubset(puzzle, state, k) {
    const found = [];
    for (const line of lines(puzzle.regions)) {
      const open = line.cells.filter(function (i) {
        return !puzzle.black[i] && !state.digit(i);
      });
      if (open.length <= k) continue;
      for (const group of combinations(open, k)) {
        let union = 0;
        for (const i of group) union |= state.cands[i];
        if (popcount(union) !== k) continue;
        const removals = [];
        for (const i of open) {
          if (group.indexOf(i) !== -1) continue;
          const remove = state.cands[i] & union;
          if (remove) removals.push({ cell: i, remove: remove });
        }
        if (!removals.length) continue;
        const word = k === 2 ? 'pair' : 'triple';
        const text = [
          'In ' + line.name + ', ' + joinList(group.map(cellName)) + ' can only hold ' + digitList(union) + '.',
          'These ' + NUMBER_WORDS[k] + ' cells share exactly these ' + NUMBER_WORDS[k] +
            " digits, so these digits can't appear anywhere else in " + line.name + '.',
        ];
        found.push(eliminationHint('Naked ' + word, text, removals, state, group));
      }
    }
    return found;
  }

  /** Can the compartment still be completed to a straight with `cell` = `digit`? */
  function canCompleteStraight(cells, cands, info, cell, digit) {
    for (const r of info.ranges) {
      if (!r.ok || !(r.mask & (1 << digit))) continue;
      const options = cells
        .map(function (i) {
          return i === cell ? 1 << digit : cands[i] & r.mask;
        })
        .sort(function (a, b) {
          return popcount(a) - popcount(b);
        });
      const assign = function (k, used) {
        if (k === options.length) return true;
        for (const d of digitsOf(options[k] & ~used)) {
          if (assign(k + 1, used | (1 << d))) return true;
        }
        return false;
      };
      if (assign(0, 0)) return true;
    }
    return false;
  }

  /**
   * Concrete reason why `cell` = `digit` does not work with the straight `range`:
   * a cell or a small group of cells with too few matching digits.
   */
  function blockingReason(cells, cands, cell, digit, range) {
    const others = cells.filter(function (i) {
      return i !== cell;
    });
    const rest = range & ~(1 << digit);
    for (let k = 1; k <= Math.min(5, others.length); k++) {
      for (const group of combinations(others, k)) {
        let union = 0;
        for (const i of group) union |= cands[i] & rest;
        if (popcount(union) >= k) continue;
        if (k === 1) {
          const i = group[0];
          return cellName(i) + ' would need ' + (popcount(rest) === 1 ? 'the ' : '') + digitChoice(rest) +
            ', but ' + (popcount(cands[i]) === 1 ? 'only the ' + digitChoice(cands[i]) + ' is' : 'only ' + digitChoice(cands[i]) + ' are') +
            ' possible there';
        }
        return joinList(group.map(cellName)) + ' would need ' + NUMBER_WORDS[k] +
          ' different digits from ' + digitList(rest) + ', but together they only have ' +
          (union ? digitList(union) : 'none of them') + ' available';
      }
    }
    return null;
  }

  // 6. A candidate with which the compartment can no longer be completed to a straight.
  function findStraightCombination(comps, state) {
    const found = [];
    for (const comp of comps) {
      if (comp.cells.length < 2) continue;
      const info = compartmentRanges(comp.cells, state.cands);
      if (!info.allowed) continue;
      const removals = [];
      const details = [];
      for (const i of emptyCells(comp.cells, state)) {
        let remove = 0;
        for (const d of digitsOf(state.cands[i])) {
          if (canCompleteStraight(comp.cells, state.cands, info, i, d)) continue;
          remove |= 1 << d;
          const parts = info.ranges
            .filter(function (r) {
              return r.ok && r.mask & (1 << d);
            })
            .map(function (r) {
              const why = blockingReason(comp.cells, state.cands, i, d, r.mask);
              return 'straight ' + rangeText(r.a, info.len) + ' fails because ' +
                (why || "the remaining cells can't be filled with different digits");
            });
          details.push(
            'If ' + cellName(i) + ' were ' + d + ': ' +
              (parts.length ? parts.join('; ') : 'no possible straight contains the ' + d) + '.'
          );
        }
        if (remove) removals.push({ cell: i, remove: remove });
      }
      if (!removals.length) continue;
      const candText = comp.cells.map(function (i) {
        return cellName(i) + ': ' + digitList(state.cands[i]);
      });
      const text = [
        capitalize(compartmentName(comp)) + ' has ' + info.len + ' cells. ' + rangeSummary(info),
        'Candidates there: ' + candText.join('; ') + '.',
        'Each cell needs a different digit of the straight.',
      ].concat(details.length > 4 ? details.slice(0, 4).concat('… and similarly for the rest.') : details);
      found.push(eliminationHint("Straight doesn't fit", text, removals, state, comp.cells));
    }
    return found;
  }

  /**
   * Returns the next hint for the game state, or null if the puzzle is
   * solved. `values` and `notes` have 81 entries each (notes as bit masks,
   * bit d = digit d). `solution` is optional (otherwise the puzzle is solved here).
   */
  function getHint(puzzle, values, notes, solution) {
    const sol = solution || solve(puzzle);
    const wrong = [];
    const badNotes = [];
    let open = 0;
    for (let i = 0; i < CELLS; i++) {
      if (puzzle.black[i] || puzzle.givens[i]) continue;
      if (values[i]) {
        if (values[i] !== sol[i]) wrong.push(i);
      } else {
        open++;
        if (notes && notes[i] && !(notes[i] & (1 << sol[i]))) badNotes.push(i);
      }
    }
    const base = { place: null, eliminate: null, clear: null, clearNotes: null, reasons: [] };
    if (wrong.length) {
      return Object.assign({}, base, {
        technique: 'Mistake',
        text: [
          wrong.length === 1
            ? 'There is a wrong digit in ' + cellName(wrong[0]) + '.'
            : 'There are wrong digits in ' + joinList(wrong.map(cellName)) + '.',
          wrong.length === 1
            ? 'You should remove it before continuing.'
            : 'You should remove them before continuing.',
        ],
        focus: wrong,
        clear: wrong,
        applyLabel: wrong.length === 1 ? 'Remove digit' : 'Remove digits',
      });
    }
    if (badNotes.length) {
      return Object.assign({}, base, {
        technique: 'Mistake in your notes',
        text: [
          'Your notes in ' + joinList(badNotes.map(cellName)) +
            ' exclude the correct digit. A mistake has crept in somewhere.',
        ],
        focus: badNotes,
        clearNotes: badNotes,
        applyLabel: 'Clear these notes',
      });
    }
    if (!open) return null;

    const state = playerCandidates(puzzle, values, notes);
    const comps = getCompartments(puzzle.black);
    for (const technique of TECHNIQUES) {
      const found = technique.find(puzzle, state, comps, notes);
      if (found.length) return found[0];
    }
    return revealHint(puzzle, state, sol);
  }

  // None of the techniques applies: reveal a cell (the one with the fewest candidates).
  function revealHint(puzzle, state, sol) {
    const base = { place: null, eliminate: null, clear: null, clearNotes: null, reasons: [] };
    let best = -1;
    for (let i = 0; i < CELLS; i++) {
      if (puzzle.black[i] || state.digit(i)) continue;
      if (best === -1 || popcount(state.cands[i]) < popcount(state.cands[best])) best = i;
    }
    return Object.assign({}, base, {
      technique: 'No simple reasoning found',
      text: [
        "With the techniques I know, I can't get any further here.",
        'I can reveal the digit in ' + cellName(best) + '.',
      ],
      focus: [best],
      place: { cell: best, digit: sol[best] },
      applyLabel: 'Reveal cell',
    });
  }

  /*
   * The hint techniques from simple to hard. `level` is used for the difficulty
   * rating: higher means harder to spot and to reason through.
   */
  const TECHNIQUES = [
    {
      name: 'Single candidate',
      level: 1,
      find: function (puzzle, state, comps, notes) {
        return findNakedSingle(puzzle, state, notes);
      },
    },
    {
      name: 'Digit must be in the compartment',
      level: 2,
      find: function (puzzle, state, comps) {
        return findHiddenSingle(comps, state);
      },
    },
    {
      name: 'Narrowing the straight',
      level: 2,
      find: function (puzzle, state, comps) {
        return findRangeElimination(comps, state);
      },
    },
    {
      name: 'Sure digits',
      level: 3,
      find: function (puzzle, state, comps) {
        return findRequiredElimination(comps, state);
      },
    },
    {
      name: 'Naked pair',
      level: 4,
      find: function (puzzle, state) {
        return findNakedSubset(puzzle, state, 2);
      },
    },
    {
      name: "Straight doesn't fit",
      level: 5,
      find: function (puzzle, state, comps) {
        return findStraightCombination(comps, state);
      },
    },
    {
      name: 'Naked triple',
      level: 6,
      find: function (puzzle, state) {
        return findNakedSubset(puzzle, state, 3);
      },
    },
  ];
  const REVEAL_LEVEL = 10;

  /**
   * All hints that apply in a position (without the mistake checks), each with
   * the `level` of its technique.
   */
  function getAllHints(puzzle, values, notes) {
    const state = playerCandidates(puzzle, values, notes);
    const comps = getCompartments(puzzle.black);
    const all = [];
    for (const technique of TECHNIQUES) {
      for (const hint of technique.find(puzzle, state, comps, notes)) {
        hint.level = technique.level;
        all.push(hint);
      }
    }
    return { hints: all, state: state };
  }

  /**
   * Rates the difficulty of a puzzle by solving it like a person would: in every
   * position, all applicable hints are counted, the simplest one is applied, and
   * so on until the puzzle is solved. If no technique applies, a cell is revealed.
   *
   * Returns { steps, summary }. Each step is
   *   { technique, level, openCells, ratio, narrow, options, simplestOptions,
   *     techniques: { name: count }, placement, cells }
   * where `options` is the number of hints available in that position,
   * `simplestOptions` the number of them at the level of the applied hint, and
   * `ratio` is options per open cell (see hintRatio), and `narrow` marks a
   * narrow spot (ratio below NARROW_RATIO).
   */
  function rateDifficulty(puzzle, solution) {
    const sol = solution || solve(puzzle);
    const values = puzzle.givens.map(function (g, i) {
      return puzzle.black[i] ? 0 : g;
    });
    const notes = new Array(CELLS).fill(0);
    const steps = [];
    for (let guard = 0; guard < 2000; guard++) {
      let open = 0;
      for (let i = 0; i < CELLS; i++) if (!puzzle.black[i] && !values[i]) open++;
      if (!open) break;
      const result = getAllHints(puzzle, values, notes);
      const counts = {};
      let chosen = null;
      for (const hint of result.hints) {
        counts[hint.technique] = (counts[hint.technique] || 0) + 1;
        if (!chosen || hint.level < chosen.level) chosen = hint;
      }
      if (!chosen) {
        chosen = revealHint(puzzle, result.state, sol);
        chosen.level = REVEAL_LEVEL;
      }
      steps.push({
        technique: chosen.technique,
        level: chosen.level,
        openCells: open,
        ratio: hintRatio(result.hints.length, open),
        narrow: chosen.level !== REVEAL_LEVEL && hintRatio(result.hints.length, open) < NARROW_RATIO,
        options: result.hints.length,
        simplestOptions: result.hints.filter(function (hint) {
          return hint.level === chosen.level;
        }).length,
        techniques: counts,
        placement: Boolean(chosen.place),
        cells: chosen.focus.slice(),
      });
      if (chosen.place) {
        const { cell, digit } = chosen.place;
        values[cell] = digit;
      }
      if (chosen.eliminate) {
        for (const e of chosen.eliminate) notes[e.cell] = e.keep;
      }
    }
    return { steps: steps, summary: summarizeRating(steps) };
  }

  /** Key figures of a rating, and a verdict from them. */
  function summarizeRating(steps) {
    let hardest = null;
    let narrowest = null;
    let narrowSteps = 0;
    let reveals = 0;
    let placements = 0;
    let levelSum = 0;
    steps.forEach(function (step, index) {
      if (!hardest || step.level > hardest.level) hardest = { level: step.level, technique: step.technique, step: index + 1 };
      if (step.level === REVEAL_LEVEL) reveals++;
      else if (!narrowest || step.ratio < narrowest.ratio) {
        narrowest = { ratio: step.ratio, options: step.options, openCells: step.openCells, step: index + 1 };
      }
      if (step.narrow) narrowSteps++;
      if (step.placement) placements++;
      levelSum += step.level;
    });
    let verdict;
    if (reveals) verdict = 'Beyond the hint techniques';
    else if (!hardest) verdict = 'Already solved';
    else if (hardest.level >= 5 || narrowSteps >= 3) verdict = 'Hard';
    else if (hardest.level >= 3 || narrowest.ratio < 0.3) verdict = 'Medium';
    else verdict = 'Easy';
    return {
      verdict: verdict,
      steps: steps.length,
      placements: placements,
      eliminations: steps.length - placements,
      hardest: hardest,
      narrowest: narrowest,
      narrowSteps: narrowSteps,
      reveals: reveals,
      averageLevel: steps.length ? levelSum / steps.length : 0,
    };
  }

  /**
   * Available hints per open cell, at most 1. A low value means there is little
   * to find among many open cells (a hard spot); a value near 1 means almost
   * every open cell offers a way forward (an easy spot).
   */
  function hintRatio(options, openCells) {
    return openCells ? Math.min(1, options / openCells) : 1;
  }

  /** Positions with a hint ratio below this count as narrow spots. */
  const NARROW_RATIO = 0.1;

  /** Label for the difficulty of a single position, from its hint ratio. */
  function positionLabel(ratio, options) {
    if (!options) return 'No hint technique applies';
    if (ratio >= 0.5) return 'Easy';
    if (ratio >= 0.2) return 'Medium';
    if (ratio >= NARROW_RATIO) return 'Hard';
    return 'Very hard';
  }

  /**
   * Difficulty of the current position: available hints, open cells, their
   * ratio with a label, and the simplest available technique (or null).
   */
  function assessPosition(puzzle, values, notes) {
    let open = 0;
    for (let i = 0; i < CELLS; i++) if (!puzzle.black[i] && !values[i]) open++;
    const { hints } = getAllHints(puzzle, values, notes);
    let simplest = null;
    for (const hint of hints) {
      if (!simplest || hint.level < simplest.level) simplest = { technique: hint.technique, level: hint.level };
    }
    const ratio = hintRatio(hints.length, open);
    return {
      openCells: open,
      options: hints.length,
      ratio: ratio,
      label: open ? positionLabel(ratio, hints.length) : 'Solved',
      simplest: simplest,
    };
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

  const Straights = {
    SIZE: SIZE,
    createRng: createRng,
    getCompartments: getCompartments,
    getUnits: getUnits,
    randomRegions: randomRegions,
    regionsAreConnected: regionsAreConnected,
    getConflicts: getConflicts,
    isSolved: isSolved,
    findSolutions: findSolutions,
    countSolutions: countSolutions,
    solve: solve,
    solvableWithoutGuessing: solvableWithoutGuessing,
    generatePuzzle: generatePuzzle,
    puzzleToId: puzzleToId,
    puzzleFromId: puzzleFromId,
    formatDuration: formatDuration,
    getHint: getHint,
    getAllHints: getAllHints,
    rateDifficulty: rateDifficulty,
    assessPosition: assessPosition,
    positionLabel: positionLabel,
    TECHNIQUES: TECHNIQUES,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Straights;
  } else {
    root.Straights = Straights;
  }
})(this);
