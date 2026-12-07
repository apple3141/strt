# strt

**Alberi** – ein Logikrätsel, das komplett im Browser läuft (nur HTML und JavaScript, kein Backend).

Online spielen: https://apple3141.github.io/strt/

## Regeln

Pflanze in jede Zeile, jede Spalte und jeden farbigen Bereich genau einen Baum.
Zwei Bäume dürfen sich nicht berühren, auch nicht diagonal.

## Aufbau

- `index.html` – Spielfeld und Bedienung
- `alberi.js` – Spiellogik: Regeln prüfen, Rätsel lösen und neue, eindeutig lösbare Rätsel erzeugen
- `tests/` – Unit-Tests für die Spiellogik

## Tests

Die Tests nutzen den in Node.js eingebauten Test-Runner, es müssen keine Pakete installiert werden:

```sh
node --test
```

GitHub Actions führt die Tests bei jedem Pull Request und bei jedem Push auf `main` automatisch aus
(`.github/workflows/test.yml`).
