/*
 * Straights – Spiellogik (9×9).
 *
 * Regeln: Das Feld hat weiße und schwarze Felder. Jedes weiße Feld bekommt
 * eine Ziffer von 1 bis 9. In keiner Zeile und keiner Spalte darf eine Ziffer
 * doppelt vorkommen – auch nicht in schwarzen Feldern, die eine Ziffer zeigen.
 * Jede zusammenhängende waagerechte oder senkrechte Reihe weißer Felder
 * (ein „Abschnitt“) muss eine Straße bilden: lückenlos aufeinanderfolgende
 * Ziffern in beliebiger Reihenfolge, z. B. 4-2-5-3.
 *
 * Ein Rätsel ist ein Objekt { black, givens }, beide Arrays mit 81 Einträgen
 * (zeilenweise): black[i] ist true für schwarze Felder, givens[i] ist die
 * vorgegebene Ziffer (0 = leer). Schwarze Felder können eine Ziffer haben.
 *
 * Die Datei funktioniert im Browser (als globales Objekt `Straights`) und in
 * Node.js (über require), damit die Logik ohne Browser getestet werden kann.
 */
(function (root) {
  'use strict';

  const SIZE = 9;
  const CELLS = SIZE * SIZE;
  const ALL = 0x3fe; // Bits 1 bis 9

  /** Deterministischer Zufallsgenerator (mulberry32), damit Tests reproduzierbar sind. */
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

  /** Bitmaske der Ziffern a … a+len-1. */
  function rangeMask(a, len) {
    return ((1 << len) - 1) << a;
  }

  /**
   * Liefert alle Abschnitte: zusammenhängende waagerechte bzw. senkrechte
   * Reihen weißer Felder, jeweils als Liste von Feldnummern.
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

  /** Vorbereitete Strukturen für Löser und Prüfung, abhängig nur vom Muster der schwarzen Felder. */
  function analyze(black) {
    const compartments = getCompartments(black);
    const peers = [];
    for (let i = 0; i < CELLS; i++) {
      const r = Math.floor(i / SIZE);
      const c = i % SIZE;
      const list = [];
      for (let k = 0; k < SIZE; k++) {
        if (k !== c && !black[r * SIZE + k]) list.push(r * SIZE + k);
        if (k !== r && !black[k * SIZE + c]) list.push(k * SIZE + c);
      }
      peers.push(list);
    }
    // Für jeden Abschnitt: die weißen Felder derselben Zeile bzw. Spalte außerhalb des Abschnitts.
    const outside = compartments.map(function (comp) {
      const first = comp.cells[0];
      const line = [];
      for (let k = 0; k < SIZE; k++) {
        const i = comp.horizontal
          ? Math.floor(first / SIZE) * SIZE + k
          : k * SIZE + (first % SIZE);
        if (!black[i] && comp.cells.indexOf(i) === -1) line.push(i);
      }
      return line;
    });
    return { compartments: compartments, peers: peers, outside: outside };
  }

  /** Startkandidaten: vorgegebene Ziffern fest, sonst alles außer Ziffern schwarzer Felder in Zeile und Spalte. */
  function initialCandidates(puzzle) {
    const cands = new Uint16Array(CELLS);
    for (let i = 0; i < CELLS; i++) {
      if (puzzle.black[i]) continue;
      if (puzzle.givens[i]) {
        cands[i] = 1 << puzzle.givens[i];
        continue;
      }
      let mask = ALL;
      const r = Math.floor(i / SIZE);
      const c = i % SIZE;
      for (let k = 0; k < SIZE; k++) {
        const a = r * SIZE + k;
        const b = k * SIZE + c;
        if (puzzle.black[a] && puzzle.givens[a]) mask &= ~(1 << puzzle.givens[a]);
        if (puzzle.black[b] && puzzle.givens[b]) mask &= ~(1 << puzzle.givens[b]);
      }
      cands[i] = mask;
    }
    return cands;
  }

  /**
   * Logische Schlüsse ohne Raten, bis sich nichts mehr ändert:
   *  - Eine feste Ziffer fällt in Zeile und Spalte überall sonst weg.
   *  - Ein Abschnitt der Länge L kann nur Straßen a … a+L-1 enthalten, die zu
   *    den Kandidaten passen; Ziffern außerhalb aller möglichen Straßen fallen weg.
   *  - Ziffern, die in jeder möglichen Straße liegen, müssen im Abschnitt
   *    stehen: Sie fallen im Rest der Zeile bzw. Spalte weg, und hat nur ein
   *    Feld des Abschnitts die Ziffer, steht sie dort.
   * Liefert false bei einem Widerspruch.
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
   * Sucht Lösungen, höchstens `limit` Stück. Jede Lösung ist ein Array mit 81
   * Ziffern (schwarze Felder: ihre Ziffer oder 0). Mit `rng` werden Ziffern in
   * zufälliger Reihenfolge probiert, mit `maxNodes` wird die Suche begrenzt.
   */
  function findSolutions(puzzle, limit, options) {
    const opts = options || {};
    const max = limit || Infinity;
    const info = opts.info || analyze(puzzle.black);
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

    search(initialCandidates(puzzle));
    if (aborted) solutions.aborted = true;
    return solutions;
  }

  /** Zählt die Lösungen, höchstens bis `limit` (mit 2 prüft man auf Eindeutigkeit). */
  function countSolutions(puzzle, limit) {
    return findSolutions(puzzle, limit).length;
  }

  /** Findet eine Lösung oder null. */
  function solve(puzzle) {
    return findSolutions(puzzle, 1)[0] || null;
  }

  /** True, wenn das Rätsel allein durch logische Schlüsse (ohne Raten) vollständig lösbar ist. */
  function solvableWithoutGuessing(puzzle, info) {
    const cands = initialCandidates(puzzle);
    return propagate(cands, info || analyze(puzzle.black)) && isComplete(cands, puzzle.black);
  }

  /**
   * Prüft einen (teilweise) ausgefüllten Stand. `values` hat 81 Einträge: die
   * Ziffer in jedem weißen Feld (vorgegeben oder eingetragen, 0 = leer).
   * Liefert die Nummern aller Felder, die gegen eine Regel verstoßen:
   * doppelte Ziffern in Zeile/Spalte und vollständig gefüllte Abschnitte ohne Straße.
   */
  function getConflicts(puzzle, values) {
    const digit = function (i) {
      return puzzle.black[i] ? puzzle.givens[i] : values[i];
    };
    const bad = new Set();
    for (let line = 0; line < SIZE; line++) {
      for (const horizontal of [true, false]) {
        const seen = new Map();
        for (let k = 0; k < SIZE; k++) {
          const i = horizontal ? line * SIZE + k : k * SIZE + line;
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

  /** Gelöst, wenn alle weißen Felder gefüllt sind und keine Regel verletzt ist. */
  function isSolved(puzzle, values) {
    for (let i = 0; i < CELLS; i++) {
      if (!puzzle.black[i] && !values[i]) return false;
    }
    return getConflicts(puzzle, values).length === 0;
  }

  /** Zufälliges, punktsymmetrisches Muster schwarzer Felder. */
  function randomBlackPattern(rng) {
    const black = new Array(CELLS).fill(false);
    const target = 18 + Math.floor(rng() * 9); // 18 bis 26 schwarze Felder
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

  const MIN_GIVENS_EASY = 22;

  /**
   * Erzeugt ein Rätsel mit genau einer Lösung. Liefert { black, givens, solution }.
   * Schwierigkeit:
   *   "leicht": ohne Raten lösbar, mindestens 22 Vorgaben in weißen Feldern
   *   "mittel": ohne Raten lösbar, so wenige Vorgaben wie möglich
   *   "schwer": eindeutig lösbar, aber nicht allein mit den einfachen Schlüssen
   *             von `propagate` (wenn möglich; sonst wie "mittel" mit weniger Vorgaben)
   */
  function generatePuzzle(difficulty, rng) {
    const random = rng || Math.random;
    const level = difficulty === 'leicht' || difficulty === 'schwer' ? difficulty : 'mittel';
    for (let round = 0; ; round++) {
      const black = randomBlackPattern(random);
      const info = analyze(black);
      const empty = { black: black, givens: new Array(CELLS).fill(0) };
      const found = findSolutions(empty, 1, { info: info, rng: random, maxNodes: 2000 });
      if (!found.length) continue;
      const solution = found[0];

      // Einigen schwarzen Feldern eine Ziffer geben, die in Zeile und Spalte fehlt.
      const givens = solution.slice();
      for (let i = 0; i < CELLS; i++) {
        if (!black[i] || random() > 0.35) continue;
        const r = Math.floor(i / SIZE);
        const c = i % SIZE;
        let free = ALL;
        for (let k = 0; k < SIZE; k++) {
          free &= ~(1 << givens[r * SIZE + k]) & ~(1 << givens[k * SIZE + c]);
        }
        const options = digitsOf(free);
        if (options.length) givens[i] = options[Math.floor(random() * options.length)];
      }
      for (let i = 0; i < CELLS; i++) solution[i] = black[i] ? givens[i] : solution[i];

      // Vorgaben weißer Felder entfernen, solange das Rätsel eindeutig (bzw. ohne Raten) lösbar bleibt.
      const puzzle = { black: black, givens: givens };
      const whites = [];
      for (let i = 0; i < CELLS; i++) if (!black[i]) whites.push(i);
      let left = whites.length;
      for (const i of shuffle(whites, random)) {
        if (level === 'leicht' && left <= MIN_GIVENS_EASY) break;
        const keep = givens[i];
        givens[i] = 0;
        const ok =
          level === 'schwer'
            ? findSolutions(puzzle, 2, { info: info }).length === 1
            : solvableWithoutGuessing(puzzle, info);
        if (ok) left--;
        else givens[i] = keep;
      }
      if (level === 'schwer' && round < 20 && solvableWithoutGuessing(puzzle, info)) continue;
      return { black: black, givens: givens, solution: solution };
    }
  }

  /*
   * Rätsel-IDs zum Teilen.
   *
   * Die ID enthält das Rätsel selbst, damit geteilte Links auch nach
   * Änderungen am Generator gültig bleiben:
   *   1. Zeichen: "9" (Feldgröße)
   *   Rest:      jedes Feld (zeilenweise) als Zahl zur Basis 20, geschrieben
   *              in Basis 62 (0-9, a-z, A-Z). Feldwerte: 0 = weiß und leer,
   *              1-9 = weiß mit Vorgabe, 10 = schwarz, 11-19 = schwarz mit Ziffer 1-9.
   */
  const ID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

  function puzzleToId(puzzle) {
    let value = 0n;
    for (let i = 0; i < CELLS; i++) {
      const code = puzzle.black[i] ? 10 + puzzle.givens[i] : puzzle.givens[i];
      value = value * 20n + BigInt(code);
    }
    let digits = '';
    do {
      digits = ID_ALPHABET[Number(value % 62n)] + digits;
      value /= 62n;
    } while (value > 0n);
    return '9' + digits;
  }

  /**
   * Liest ein Rätsel aus einer ID. Liefert { black, givens } oder null, wenn
   * die ID ungültig ist oder kein eindeutig lösbares Rätsel beschreibt.
   */
  function puzzleFromId(id) {
    if (typeof id !== 'string' || !/^9[0-9a-zA-Z]{1,70}$/.test(id)) return null;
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
    if (value !== 0n) return null; // Zahl zu groß für ein 9×9-Feld
    const puzzle = { black: black, givens: givens };
    if (puzzleToId(puzzle) !== id) return null; // nur die eindeutige Schreibweise zulassen
    const found = findSolutions(puzzle, 2, { maxNodes: 200000 });
    if (found.length !== 1 || found.aborted) return null;
    return puzzle;
  }

  /** Formatiert eine Dauer in Millisekunden als "m:ss" bzw. "h:mm:ss". */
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
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Straights;
  } else {
    root.Straights = Straights;
  }
})(this);
