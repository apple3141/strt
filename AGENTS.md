# Notes for AI assistants

This repository contains small browser games (HTML/JavaScript only), published via
GitHub Pages: https://apple3141.github.io/strt/ (from the `main` branch). Structure, tests and
conventions are described in `README.md`.

## Language

Everything is written in English: page texts that players see, source code (identifiers,
comments, test names, error messages), documentation, commit messages and pull requests.
This applies to new games and pages as well as to every change. Existing German texts
(e.g. Alberi, the start page, `README.md`) are translated to English when they are worked on.

## Shipping changes

Changes are made on a separate branch, never directly on `main`.

- **"Merge right away":** If the user explicitly says a change may be merged right away, create a
  pull request and merge it. The change is then live on GitHub Pages shortly afterwards.
- **Otherwise (default):** The user wants to look at the change first. After pushing, **always
  provide preview links via raw.githack.com**, one for every changed page:

  ```
  https://raw.githack.com/apple3141/strt/<branch>/<path>/index.html
  ```

  Examples:
  - start page: `https://raw.githack.com/apple3141/strt/<branch>/index.html`
  - a game: `https://raw.githack.com/apple3141/strt/<branch>/straights/index.html`

  Only create a pull request if the user asks for one. If one is created, the preview links
  belong in its description as well.

Notes on the preview to pass on to the user when relevant:
- Shared puzzle links of the form `…/<game>/<ID>` do not work there (the redirect via
  `404.html` only exists on GitHub Pages). A specific puzzle opens in the preview with
  `…/<game>/index.html?id=<ID>`.
- raw.githack.com caches files briefly; after a new push the preview may show the old state
  for a few minutes.

## Before every push

- `node --test` must pass without errors.
- After changing a game script (e.g. `alberi/alberi.js`), update the version tag
  `?v=<tag>` in the corresponding `index.html`; the test names the correct line.
