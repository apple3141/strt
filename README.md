# strt

Small games that run entirely in the browser (HTML and JavaScript only, no backend).

Start page: https://apple3141.github.io/strt/

## Structure

Each game lives in its own folder and is served at `/<folder>/`.
`index.html` in the root folder is the start page with links to all games.

### Alberi (`alberi/`)

https://apple3141.github.io/strt/alberi/

Plant exactly one tree in every row, every column and every coloured region.
Two trees must not touch, not even diagonally.

Controls: tapping a field cycles through empty → dot (no tree here) → tree. Holding a field (or
right-clicking it) places a tree with a question mark to try out a variant: it is checked for conflicts
like a tree but does not count for solving. Tapping it makes it a real tree, holding it again removes it.
**↶ Undo** (or Ctrl+Z / Cmd+Z) takes back the last changes one by one, until the puzzle is solved or reset.
**Auto-fill** puts dots on all empty cells that the placed trees rule out (`Alberi.cellsRuledOut`): the cells
next to a tree and the rest of its row, column and region – with two trees, once both are placed. Trees with
a question mark are ignored, and undo takes all these dots back at once.
The board in progress (cells, time played and undo history) is saved in the browser with every change
(`Alberi.saveBoard`, the 30 most recent puzzles), so reloading the page or coming back later continues
where you left off; the timer goes on with the next change. While the page is hidden (other tab, minimised
window, locked phone), the timer pauses. Solved boards are kept too, with their time
(the 500 most recent), until the puzzle is reset.

**Free play kamel mod 1** is free play on a torus: the first and last row are neighbours, and so are the
first and last column. Trees also block cells across the edge, and regions may cross it. A faded rim of
half cells shows the opposite edge (tapping it works too). One tree: 5×5 to 10×10, two trees: 9×9 and
10×10 (smaller boards have no solution). In the code such puzzles have `torus: true`; their IDs start
with an extra `t` (e.g. `t8…`, `t29…`).

Below the board, **Copy link** copies the puzzle link. After solving, **Copy link with time** copies a
message such as "Hey, I solved this Alberi in 1 minute 20, try it yourself: …" (for level puzzles solved
earlier, with the best time).

**Biomes** change only the look (chosen above the board, saved in the browser as a setting, not part of
puzzle links): Classic, Meadow (grass instead of dots), Spring, Summer, Autumn, Winter, Black & white,
Space (planets on a starry sky), Abstract (loud, clearly different colours without lines between the
regions; ruled-out cells turn white and trees are three black circles on white, so a solved board has no
colour left; trees with a question mark keep the colour of their cell, and with two trees per region the real ones do
too until the puzzle is solved), Reduce (like Abstract, but rows and columns disappear from the view once they have all their
trees, until a single cell is left; see below) and Pixel blocks (original block textures and a pixel figure instead of
trees). `alberi/biomes.js` holds the region backgrounds and draws the pixel art; the CSS per biome is in
`alberi/index.html` (class `biome-<id>` on `<body>`).

In **Reduce** the complete board stays in the background (`state`); what is shown is worked out from the
trees with every change. `Alberi.remainingLines` gives the rows and columns still shown: a line is removed
once it has all its trees and none of them breaks a rule, so mistakes stay visible. Cells ruled out by the
trees are shown white without being marked, and a grey gap stands for removed lines (cells never touch
across it). With two trees, regions that need only one more tree are hatched (`Alberi.regionsWithOneLeft`),
since their first tree may no longer be in view. Rows and columns that need only one more tree get a small
1 in a strip at the top and left edge.

There are two variants: **Standard** (one tree, 5×5 to 10×10) and **Extended** (two trees in every
row, column and region, 8×8 to 10×10 – smaller boards have no solution with two trees).

Every puzzle shows its difficulty on a five-step scale (very easy, easy, medium, hard, very hard;
`Alberi.rateDifficulty`). The puzzle is solved
step by step like a person would, always with the simplest technique that still makes progress: basic
steps (neighbours of a tree, full rows, last free cells), "a tree here leaves no room", "n regions lie in
n rows/columns" and, as the last resort, trying out a cell and following it to a contradiction. Every
step adds the weight of its technique to a score; below 5 is very easy, below 15 easy, below 30 medium,
below 60 hard, otherwise very hard (for the two-tree variant four times these limits).

When creating a new puzzle, a difficulty can be chosen (Any or one of the five steps). The page then generates
and rates puzzles (`Alberi.searchPuzzle`, in small parts so the page stays responsive) until one matches;
after 10 seconds it takes the closest one. Difficulties that a board size practically never gives are
not offered there: with one tree, "Hard" from 7×7 and "Very hard" from 8×8; with two trees, "Very easy"
only on 8×8, "Hard" and "Very hard" from 9×9.

**Levels** (the page opens with them; **Free play** is the generator described above): 10 levels with
10 fixed puzzles each, getting harder within a level. Levels 1–5 are standard, 6–10 extended. Level 1
is open; solving 8 puzzles of a level opens the next one. Medals per level: bronze for 5 solved puzzles,
silver for 8, gold for 10. The overall medal is the lowest medal over all levels (bronze when every level
has at least bronze, and so on). Progress and best times are saved in the browser (`localStorage`).
Level puzzles are opened with `?level=<n>&puzzle=<m>`.

- `alberi/levels.js` – the level puzzles (as IDs) and the rules for unlocking and medals
- `alberi/tools/generate-levels.js` – generates the level puzzles with fixed seeds and writes them into
  `levels.js` (`node alberi/tools/generate-levels.js`); sizes and score bands per level are set there
  (it keeps the three steps of the earlier scale, so the levels stay the same)

Every solved puzzle is celebrated with confetti; completing a level (all 10 puzzles) brings a big show
with a golden medal window, fireworks and golden confetti (a special one for completing all levels).
With the system setting "reduce motion" there are no particles. The start page shows the overall medal
and the number of solved level puzzles from the progress saved in the browser.

- `alberi/celebrate.js` – the confetti and the level-complete show (one full-screen canvas)

`levels.js` and `celebrate.js` are also loaded with a version tag (`…?v=<tag>`, `levels.js` on the start
page as well), which tests check.

- `alberi/index.html` – board and controls
- `alberi/alberi.js` – game logic: checks the rules, solves puzzles and generates new puzzles with exactly one solution
- `alberi/tests/` – unit tests for the game logic

Every puzzle has an ID and is available at `/alberi/<ID>`, e.g.
https://apple3141.github.io/strt/alberi/52Cxr1dr7Y. The ID contains the puzzle itself
(size and regions), so shared links stay valid even after changes to the generator.
IDs of the two-tree variant start with an extra `2` (e.g. `2a…` for 10×10).
Since GitHub Pages only serves existing files, `404.html` redirects such addresses to
`/alberi/?id=<ID>`.

`alberi/index.html` loads the script as `alberi.js?v=<tag>`, so browsers do not keep using an old,
cached version after a change. The tag must be updated after every change to `alberi.js` – a test
checks this and names the correct line if it is wrong.

### Straights (`straights/`)

https://apple3141.github.io/strt/straights/

Number puzzle on a 9×9 board with white and black cells. Every white cell gets a digit from 1 to 9;
no digit appears twice in a row or column (including black cells that show a digit). Every unbroken
horizontal or vertical run of white cells forms a straight: consecutive digits without gaps, in any
order.

There are two variants: **Jigsaw** (default) additionally divides the board into 9 irregular regions
of 9 cells each (with blue borders); no digit may appear twice in a region either.
**Classic** is the variant without regions.

- `straights/index.html` – board and controls (digit pad, notes, undo, keyboard)
- `straights/straights.js` – game logic: checks the rules, solves puzzles and generates new puzzles with exactly one solution
  (`easy`/`medium`: solvable without guessing, `hard`: fewer givens and trickier deductions)
- `straights/tests/` – unit tests for the game logic

The **💡 Hint** button explains the next logical step for the current game state
(`Straights.getHint`). It reports mistakes first (wrong digits, notes without the correct digit)
and then tries techniques from simple to hard: Single candidate, Digit must be in the
compartment, Narrowing the straight, Sure digits, Naked pair, Straight doesn't fit, Naked triple.
If none applies, it offers to reveal a cell.

The **📊 Rate difficulty** button (`Straights.rateDifficulty`) solves the puzzle from the start with
the hint techniques, always applying the simplest available hint, and counts in every step how many
hints are available relative to the open cells (ratio close to 1: easy spot, small ratio: hard spot).
It reports the number of steps, the hardest technique needed, the narrowest spot and the narrow spots
(ratio below 0.1), plus a table of all steps. Below the digit pad, the same ratio is shown live for the
current position (`Straights.assessPosition`): from 0.5 easy, from 0.2 medium, from 0.1 hard, below
that very hard.

Puzzle links work like in Alberi: `/straights/<ID>`; the ID contains the whole puzzle
(black cells, givens and, for jigsaw, the regions). Classic IDs start with `9`, jigsaw IDs with `j`.
Here too, the version tag in `straights.js?v=<tag>` must be updated after every change to `straights.js`.

### Mandelbrot (`mandelbrot/`)

https://apple3141.github.io/strt/mandelbrot/

Not a puzzle but a picture to explore: the Mandelbrot set, which you can zoom into and pan
(mouse, touch, keyboard). It is computed with WebAssembly; for comparison you can switch to the
same algorithm in JavaScript.

- `mandelbrot/index.html` – display and controls (including fullscreen); spreads the work across Web Workers and keeps computed tiles in a cache
- `mandelbrot/mandelbrot.wat` – computation core in WebAssembly text format, written and commented by hand
- `mandelbrot/mandelbrot.wasm` – the binary compiled from it, which the browser loads
- `mandelbrot/mandelbrot.js` – loading the Wasm module, colour palette, view/zoom, tile grid and the same algorithm
  in JavaScript; started as a Web Worker, the same file computes individual tiles
- `mandelbrot/tests/` – unit tests (among others: Wasm and JavaScript produce exactly the same image)

Like an online map, the image consists of tiles of 128 × 128 pixels, with a separate grid per zoom level
(four levels per doubling). Several Web Workers (one per processor core) compute them in parallel. Finished
tiles stay in the cache: panning only computes new edges, zooming back out computes nothing, and while
zooming, tiles from other levels stand in as a preview.

After a change to `mandelbrot.wat`, compile it again (requires the npm package `wabt`):

```sh
npx -p wabt wat2wasm mandelbrot/mandelbrot.wat -o mandelbrot/mandelbrot.wasm
```

Then update `WASM_VERSION` in `mandelbrot.js` and afterwards the tag `mandelbrot.js?v=<tag>` in
`mandelbrot/index.html` – the tests name the correct value in each case. The current view is
stored in the address (`?x=…&y=…&r=…`) and can be shared that way.

### Adding a new game

1. Create a folder, e.g. `sudoku/`, with its own `index.html`.
2. Add a link to `sudoku/` on the start page (`index.html`).
3. For shareable puzzle links, add the folder name to the redirect in `404.html`.
4. Put tests in `*.test.js` files – `node --test` finds them automatically in all folders.

## Changes and previews

How changes are shipped (branches, preview links via raw.githack.com, when to merge) is described
in `AGENTS.md`.

## Tests

The tests of all games use the test runner built into Node.js; no packages need to be installed:

```sh
node --test
```

GitHub Actions runs the tests automatically on every pull request and every push to `main`
(`.github/workflows/test.yml`).
