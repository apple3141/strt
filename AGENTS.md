# Hinweise für KI-Assistenten

Dieses Repository enthält kleine Browser-Spiele (nur HTML/JavaScript), veröffentlicht über
GitHub Pages: https://apple3141.github.io/strt/ (aus dem Branch `main`). Aufbau, Tests und
Konventionen stehen im `README.md`.

## Änderungen ausliefern

Änderungen werden auf einem eigenen Branch gemacht, nie direkt auf `main`.

- **„Sofort mergen“:** Sagt der Nutzer ausdrücklich, dass eine Änderung sofort gemergt werden
  darf, Pull Request erstellen und mergen. Die Änderung ist dann nach kurzer Zeit auf GitHub Pages live.
- **Sonst (Standard):** Der Nutzer möchte die Änderung vorher ansehen. Dann nach dem Push
  **immer Vorschau-Links über raw.githack.com angeben**, und zwar für jede geänderte Seite:

  ```
  https://raw.githack.com/apple3141/strt/<branch>/<pfad>/index.html
  ```

  Beispiele:
  - Startseite: `https://raw.githack.com/apple3141/strt/<branch>/index.html`
  - ein Spiel: `https://raw.githack.com/apple3141/strt/<branch>/straights/index.html`

  Einen Pull Request nur erstellen, wenn der Nutzer danach fragt. Wird einer erstellt, gehören
  die Vorschau-Links auch in seine Beschreibung.

Hinweise zur Vorschau, die man dem Nutzer bei Bedarf mitgibt:
- Geteilte Rätsel-Links der Form `…/<spiel>/<ID>` funktionieren dort nicht (die Weiterleitung
  über `404.html` gibt es nur auf GitHub Pages). Ein bestimmtes Rätsel öffnet man in der Vorschau
  mit `…/<spiel>/index.html?id=<ID>`.
- raw.githack.com speichert Dateien kurz zwischen; nach einem neuen Push kann die Vorschau einige
  Minuten lang noch den alten Stand zeigen.

## Sprache im Code

Der gesamte Code wird auf Englisch geschrieben: Bezeichner, Kommentare, Testnamen und
Fehlermeldungen im Code. Die Sprache der Texte, die Spieler sehen, legt jedes Spiel selbst fest
(z. B. Alberi deutsch, Straights englisch).

## Vor jedem Push

- `node --test` muss ohne Fehler durchlaufen.
- Nach Änderungen an einem Spielskript (z. B. `alberi/alberi.js`) die Versionskennung
  `?v=<Kennung>` in der zugehörigen `index.html` anpassen; der Test nennt die richtige Zeile.
