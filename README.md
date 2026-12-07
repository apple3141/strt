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

### Straights (`straights/`)

https://apple3141.github.io/strt/straights/

Zahlenrätsel auf einem 9×9-Feld mit weißen und schwarzen Feldern. Jedes weiße Feld bekommt eine
Ziffer von 1 bis 9, keine Ziffer steht doppelt in einer Zeile oder Spalte (auch nicht in schwarzen
Feldern mit Ziffer). Jede zusammenhängende waagerechte oder senkrechte Reihe weißer Felder bildet
eine Straße: lückenlos aufeinanderfolgende Ziffern in beliebiger Reihenfolge.

Es gibt zwei Varianten: **Jigsaw** (Standard) teilt das Feld zusätzlich in 9 unregelmäßige Bereiche
zu je 9 Feldern (blau umrandet); auch in einem Bereich darf keine Ziffer doppelt stehen.
**Classic** ist die Variante ohne Bereiche.

Die Oberfläche von Straights ist englisch (im Gegensatz zum Rest der Seite).

- `straights/index.html` – Spielfeld und Bedienung (Ziffernfeld, Notizen, Rückgängig, Tastatur)
- `straights/straights.js` – Spiellogik: Regeln prüfen, Rätsel lösen und neue, eindeutig lösbare Rätsel erzeugen
  (`easy`/`medium`: ohne Raten lösbar, `hard`: mit weniger Vorgaben und kniffligeren Schlüssen)
- `straights/tests/` – Unit-Tests für die Spiellogik

Der Knopf **💡 Hint** erklärt den nächsten logischen Schritt für den aktuellen Spielstand
(`Straights.getHint`). Er meldet zuerst Fehler (falsche Ziffern, Notizen ohne die richtige Ziffer)
und probiert dann Techniken von einfach nach schwer: Single candidate, Digit must be in the
compartment, Narrowing the straight, Sure digits, Naked pair, Straight doesn't fit, Naked triple.
Greift keine, kann ein Feld aufgedeckt werden.

Rätsel-Links funktionieren wie bei Alberi: `/straights/<ID>`, die ID enthält das ganze Rätsel
(schwarze Felder, Vorgaben und bei Jigsaw die Bereiche). Classic-IDs beginnen mit `9`, Jigsaw-IDs mit `j`. Auch hier muss die Versionskennung in `straights.js?v=<Kennung>`
nach jeder Änderung an `straights.js` angepasst werden.

### Mandelbrot (`mandelbrot/`)

https://apple3141.github.io/strt/mandelbrot/

Kein Rätsel, sondern eine Grafik zum Erkunden: die Mandelbrot-Menge, in die man hineinzoomen und
die man verschieben kann (Maus, Touch, Tastatur). Gerechnet wird mit WebAssembly; zum Vergleich lässt
sich auf denselben Algorithmus in JavaScript umschalten.

- `mandelbrot/index.html` – Anzeige und Bedienung (auch Vollbild), verteilt die Arbeit auf Web Worker und hält berechnete Kacheln im Zwischenspeicher
- `mandelbrot/mandelbrot.wat` – Rechenkern im WebAssembly-Textformat, von Hand geschrieben und kommentiert
- `mandelbrot/mandelbrot.wasm` – daraus übersetzte Binärdatei, die der Browser lädt
- `mandelbrot/mandelbrot.js` – Laden des Wasm-Moduls, Farbpalette, Ansicht/Zoom, Kachel-Raster und derselbe Algorithmus
  in JavaScript; als Web Worker gestartet, berechnet dieselbe Datei einzelne Kacheln

Das Bild besteht wie eine Online-Karte aus Kacheln von 128 × 128 Pixeln, mit eigenem Raster je Zoomstufe
(vier Stufen pro Verdopplung). Mehrere Web Worker (einer pro Prozessorkern) berechnen sie parallel. Fertige
Kacheln bleiben im Zwischenspeicher: Beim Verschieben werden nur neue Ränder berechnet, beim Zurückzoomen
nichts, und während des Zoomens stehen Kacheln anderer Stufen als Vorschau ein.
- `mandelbrot/tests/` – Unit-Tests (u. a.: Wasm und JavaScript liefern exakt dasselbe Bild)

Nach einer Änderung an `mandelbrot.wat` neu übersetzen (benötigt das npm-Paket `wabt`):

```sh
npx -p wabt wat2wasm mandelbrot/mandelbrot.wat -o mandelbrot/mandelbrot.wasm
```

Danach `WASM_VERSION` in `mandelbrot.js` und anschließend die Kennung `mandelbrot.js?v=<Kennung>` in
`mandelbrot/index.html` anpassen – die Tests nennen jeweils den richtigen Wert. Der aktuelle Ausschnitt
steht in der Adresse (`?x=…&y=…&r=…`) und lässt sich so teilen.

### Neues Spiel hinzufügen

1. Ordner anlegen, z. B. `sudoku/`, mit einer eigenen `index.html`.
2. Auf der Startseite (`index.html`) einen Link auf `sudoku/` ergänzen.
3. Für teilbare Rätsel-Links den Ordnernamen in die Weiterleitung in `404.html` aufnehmen.
4. Tests als `*.test.js` ablegen – `node --test` findet sie automatisch in allen Ordnern.

## Änderungen und Vorschau

Wie Änderungen ausgeliefert werden (Branch, Vorschau-Links über raw.githack.com, wann gemergt wird),
steht in `AGENTS.md`.

## Tests

Die Tests aller Spiele nutzen den in Node.js eingebauten Test-Runner, es müssen keine Pakete installiert werden:

```sh
node --test
```

GitHub Actions führt die Tests bei jedem Pull Request und bei jedem Push auf `main` automatisch aus
(`.github/workflows/test.yml`).
