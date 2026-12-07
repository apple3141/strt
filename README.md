# strt

Kleine Spiele, die komplett im Browser laufen (nur HTML und JavaScript, kein Backend).

Startseite: https://apple3141.github.io/strt/

## Aufbau

Jedes Spiel liegt in einem eigenen Ordner und ist unter `/<ordner>/` erreichbar.
`index.html` im Hauptordner ist die Startseite mit Links auf alle Spiele.

### Alberi (`alberi/`)

https://apple3141.github.io/strt/alberi/

Pflanze in jede Zeile, jede Spalte und jeden farbigen Bereich genau einen Baum.
Zwei Bäume dürfen sich nicht berühren, auch nicht diagonal.

- `alberi/index.html` – Spielfeld und Bedienung
- `alberi/alberi.js` – Spiellogik: Regeln prüfen, Rätsel lösen und neue, eindeutig lösbare Rätsel erzeugen
- `alberi/tests/` – Unit-Tests für die Spiellogik

Jedes Rätsel hat eine ID und ist unter `/alberi/<ID>` erreichbar, z. B.
https://apple3141.github.io/strt/alberi/52Cxr1dr7Y. Die ID enthält das Rätsel selbst
(Größe und Bereiche), daher bleiben geteilte Links auch nach Änderungen am Generator gültig.
Da GitHub Pages nur vorhandene Dateien ausliefert, leitet `404.html` solche Adressen an
`/alberi/?id=<ID>` weiter.

`alberi/index.html` lädt das Skript als `alberi.js?v=<Kennung>`, damit Browser nach einer Änderung
nicht die alte, zwischengespeicherte Version verwenden. Nach jeder Änderung an `alberi.js` muss die
Kennung angepasst werden – ein Test prüft das und nennt bei Fehlern die richtige Zeile.

### Neues Spiel hinzufügen

1. Ordner anlegen, z. B. `sudoku/`, mit einer eigenen `index.html`.
2. Auf der Startseite (`index.html`) einen Link auf `sudoku/` ergänzen.
3. Tests als `*.test.js` ablegen – `node --test` findet sie automatisch in allen Ordnern.

## Tests

Die Tests aller Spiele nutzen den in Node.js eingebauten Test-Runner, es müssen keine Pakete installiert werden:

```sh
node --test
```

GitHub Actions führt die Tests bei jedem Pull Request und bei jedem Push auf `main` automatisch aus
(`.github/workflows/test.yml`).
