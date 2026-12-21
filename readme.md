# ⏱ ClockOut Pro

> **Leichtgewichtige, clientseitige Arbeitszeiterfassung — 100 % offline, kein Server, kein Framework.**

**Version:** 3.0.0 &nbsp;|&nbsp; **Autor:** Saier &nbsp;|&nbsp; **Stand:** 2026-11-24

---

## Inhaltsverzeichnis

1. [Überblick](#überblick)
2. [Features](#features)
3. [Projektstruktur](#projektstruktur)
4. [Build-Prozess](#build-prozess)
5. [Abhängigkeiten](#abhängigkeiten)
6. [Installation & Nutzung](#installation--nutzung)
7. [Tastenkürzel](#tastenkürzel)
8. [Datenspeicherung](#datenspeicherung)
9. [Release Notes](#release-notes)

---

## Überblick

ClockOut Pro ist eine Single-Page-Application (SPA) zur täglichen Arbeitszeiterfassung. Alle Daten (Gleitzeitsaldo, Urlaubskonto, Tages-Logs, Einstellungen) werden ausschließlich im `localStorage` des Browsers gespeichert. Es gibt keine Backend-Infrastruktur, keinen Build-Step mit npm und keine Laufzeit-CDN-Abhängigkeiten — die App ist nach einmaligem Laden vollständig offline nutzbar.

---

## Features

| Bereich | Funktion |
|---|---|
| **Zeiterfassung** | Ankunft, Soll-Zeit, Pausen, tatsächliches Ende; Schichten über Mitternacht nach Rückfrage |
| **Live-Timer** | Countdown bis Feierabend mit Fortschrittsbalken, Überstunden farblich markiert |
| **Tätigkeiten** | Eigene Einträge mit Dauer, Kategorie, Projekt und Beteiligten — per Stoppuhr oder von Hand |
| **Berufsschule** | Unterricht mit Fach, Zeiten, Schulstunden, Themen und Klassenarbeit; der Tag zählt immer mit dem vollen Soll |
| **Notizen** | Freitext je Tag, dazu eine private Notiz, die nur in der App und im JSON-Backup steht |
| **Zusatzpausen** | 1-Klick +5/+10-Min-Buttons mit automatischer Timer-Neuberechnung |
| **Gleitzeitkonto** | Kumulierte Über-/Minusstunden inkl. konfigurierbarem Start-Saldo |
| **Urlaubsverwaltung** | Gebuchte Urlaubstage (auch halbe) werden automatisch abgezogen; Anspruch, Übertrag und Korrektur je Jahr |
| **Kategorisierung** | Typen (Büro, Homeoffice, Berufsschule, Dienstreise, Urlaub, Krank, Feiertag) und Projekte/Kostenstellen mit Datalist-Autovervollständigung |
| **Wochenansicht** | Balkendiagramm Mo–So der aktuellen Woche mit Summen-Overlay |
| **IHK-Berichtsheft** | Ausbildungsnachweis-Export als `.docx` (IHK-konform, komplett offline) |
| **Daten-Export** | Markdown, CSV, JSON-Export mit Datumsfilter |
| **JSON-Import** | Komplett-Backup wiederherstellen (inkl. Wochenberichten, auch aus v2); ein Export mit Zeitraum ersetzt nur diesen Zeitraum |
| **ICS-Export** | Kalender-Export für Outlook / Google Calendar (RFC 5545) |
| **Auto-Start** | Automatisches Setzen der Ankunftszeit beim ersten täglichen Aufruf (optional) |
| **Audio-Manager** | Hintergrundmusik & Sounds über MP3-URL oder YouTube-Link, stage-basiert (Regelzeit / Feierabend / Überstunden) |
| **Canvas-Favicon** | Arbeitsfortschritt als Tortendiagramm im Browser-Tab |
| **Dynamischer Tab-Titel** | Verbleibende Zeit und Prozent live im Fenstertitel |

---

## Projektstruktur

```
clockout-pro/
├── src/
│   ├── index.html      # HTML-Gerüst mit Marker-Kommentaren für den Build
│   ├── style.css       # Vanilla CSS — Glassmorphism-Design, responsive
│   ├── vendor.js       # Eingebettete Third-Party-Libs (docx, FileSaver)
│   ├── core.js         # DOM-freie Logik (Datenschema v3, Migration, Zeitrechnung) — auch vom Popup genutzt
│   └── app.js          # Gesamte App-Logik (ES6+)
├── docs/
│   ├── schema-v3.md    # Datenschema: Felder, Rechenregeln, Migration
│   └── schema-v3.template.json  # Beispiel-Export mit allen Feldern
├── extension/
│   ├── manifest.json   # Firefox-Manifest (MV3), Version kommt aus APP_VERSION
│   ├── popup.html/.css/.js  # Toolbar-Popup und Seitenleiste: Restzeit, Kommen/Gehen, Tätigkeit
│   ├── icon.svg        # Erweiterungs-Icon (Toolbar)
│   └── icon-*.png      # 48/96/128 px, aus icon.svg gerendert (Store-Icon)
├── store/
│   ├── LISTING.md      # Texte, Screenshots & Schritte für addons.mozilla.org
│   ├── SOURCE-BUILD.md # Bauanleitung für Mozillas Prüfer (liegt im Quellcode-Zip)
│   └── screenshots/    # Store-Screenshots 1280×800
├── dist/
│   ├── index.html      # Kompiliertes Single-File-Bundle (deployment-ready)
│   └── firefox/        # Entpackte Firefox-Erweiterung (+ .xpi daneben, nicht eingecheckt)
├── build.py            # Python-Build-Script (baut beide Ziele)
├── AGENTS.md           # Leitplanken für KI-Agenten
├── .agents/
│   └── AGENTS.md       # identische Kopie für Tools, die dort suchen
├── .gitignore
├── LICENSE             # MIT-Lizenz von ClockOut Pro
├── THIRD-PARTY-LICENSES.md  # Lizenztexte aller in vendor.js eingebetteten Pakete
└── readme.md
```

> Die Marker-Kommentare in `src/index.html` steuern, wo CSS und JS injiziert werden:
> `<!-- {{STYLE}} -->`, `<!-- {{VENDOR}} -->`, `<!-- {{CORE}} -->`, `<!-- {{APP}} -->`

---

## Build-Prozess

```bash
python build.py
```

Das Script liest `src/index.html` und injiziert CSS, Vendor-JS und App-JS an den definierten Marker-Positionen. Das Ergebnis liegt in `dist/index.html` als eigenständige Datei ohne externe Abhängigkeiten.

**Hinweise:**
- **Python 3.8+** wird empfohlen.
- Alle Quelldateien werden mit `utf-8-sig` gelesen (BOM-tolerant); Output ist `utf-8`.
- Speichereffizient: Zwischenpuffer werden nach jeder Injection mit `del` freigegeben (`vendor.js` umfasst rund 26 k Zeilen).
- Fallback auf `</head>` / `</body>` falls ein Marker fehlt — das wird als `[WARN]` gemeldet.
- **Exit-Code:** `0` bei sauberem Build, `1` bei Fehler *oder* Warnung. Ein vertippter Marker schiebt so kein stilles Fehlbundle nach `dist/`.

---

## Abhängigkeiten

Alle Bibliotheken sind **direkt in `src/vendor.js` eingebettet** — kein CDN, kein npm.

| Bibliothek | Version | Verwendung |
|---|---|---|
| `docx` | 8.5.0 | Word-Dokument-Generierung (IHK-Export) |
| `FileSaver.js` | 2.0.5 | Datei-Download-Trigger |
| YouTube IFrame API | — | Nur wenn Audio aktiv und eine YouTube-URL konfiguriert ist (dynamisch nachgeladen) |

Das docx-Bundle bringt seinerseits 39 weitere Pakete mit (u. a. JSZip, pako, sax, xml-js, nanoid und Node-Polyfills wie `buffer` und `readable-stream`). Lizenzen sind MIT, ISC und BSD-3-Clause; Copyright-Vermerke stehen im Kopf von `src/vendor.js`, die vollständigen Lizenztexte in [`THIRD-PARTY-LICENSES.md`](THIRD-PARTY-LICENSES.md).

---

## Installation & Nutzung

### Deployment (Endnutzer)

1. `dist/index.html` lokal speichern.
2. Datei direkt in einem modernen Browser öffnen (Chrome, Firefox, Edge, Safari).
3. Im Tab **Einstellungen** die Pflichtfelder einmalig ausfüllen:
   - Name, Ausbildungsberuf, Ausbildungsbetrieb, Ausbilder/in, Abteilung
   - Regelarbeitszeit, Start-Saldo (Gleitzeit), Projekte/Kostenstellen

Kein Webserver notwendig. Kein Internet notwendig.

### Firefox-Erweiterung

`python build.py` erzeugt zusätzlich `dist/firefox/` und `dist/clockout-pro-firefox.xpi` (Add-on-ID `clockout-pro@ndxz.tech`). Ein Klick auf das Toolbar-Icon öffnet ein Popup mit:

- verbleibender Zeit bis Feierabend (bzw. Überstunden), Fortschrittsbalken und geplantem Ende,
- **Kommen** (setzt die Ankunft auf jetzt) und **Gehen** (erfasst den Tag mit Ende = jetzt; eine laufende Tätigkeit wird vorher eingetragen),
- einer **Tätigkeit** zum Starten/Stoppen — beim Stopp landet sie wie in der App in den Tätigkeiten des Tages,
- dem aktuellen Gleitzeitsaldo und einem Button, der die volle App im Tab öffnet (oder den offenen Tab nach vorne holt).

Dasselbe gibt es als **Seitenleiste**, die beim Surfen offen bleiben kann: im Popup auf ◧ klicken oder über *Ansicht → Sidebar → ClockOut Pro*.

Popup, Seitenleiste und App teilen sich den Speicher; ein offener App-Tab übernimmt Änderungen aus dem Popup sofort. Typ, Projekt, Soll und Pause des Tages stellst du weiterhin in der App ein — das Popup übernimmt sie.

- **Android:** Läuft auch in Firefox für Android (ab 142). Das Popup erscheint dort bildschirmfüllend, die Seitenleiste gibt es auf Android nicht.
- **Zum Testen:** `about:debugging#/runtime/this-firefox` → *Temporäres Add-on laden…* → `dist/firefox/manifest.json`. Bleibt bis zum Neustart von Firefox aktiv.
- **Veröffentlichen:** siehe [`store/LISTING.md`](store/LISTING.md). Der Build legt dafür zusätzlich `dist/clockout-pro-source.zip` an (Quellcode für die Prüfung).
- **Dauerhaft ohne Store:** Normales Firefox installiert nur von Mozilla signierte Add-ons. Entweder die `.xpi` über AMO als *unlisted* signieren lassen (`web-ext sign`) oder Firefox Developer Edition / Nightly / ESR mit `xpinstall.signatures.required = false` nutzen und die `.xpi` per Drag & Drop installieren.

Unterschiede zur HTML-Version:

- **Eigener Datenspeicher.** Die Erweiterung hat ein eigenes `localStorage` und sieht die Daten aus `dist/index.html` nicht. Umzug: dort *JSON exportieren*, in der Erweiterung importieren. Beim Deinstallieren der Erweiterung löscht Firefox ihre Daten — vorher exportieren.
- **Keine YouTube-Sounds.** Add-ons dürfen keinen fremden Code laden. `build.py` entfernt den YouTube-Teil deshalb aus der Erweiterung (Marker `{{YOUTUBE_API}}` in `src/app.js`), die Einstellungen bieten dort nur Audio-URLs an. Direkte Audio-URLs funktionieren weiterhin.
- **Laufender Tag wird gespeichert** (`cp3_today`, gilt auch für `dist/index.html`): Ankunft, Pause, Notiz, Tätigkeiten und die laufende Stoppuhr überstehen jetzt einen Reload.
- **Kein Inline-JavaScript.** Die CSP der Erweiterung blockiert `onclick="…"` & Co. `build.py` verschiebt diese Attribute beim Build automatisch in eine generierte `handlers.js`; `src/index.html` bleibt unverändert.

### Entwicklung

1. Quelldateien in `src/` bearbeiten.
2. Build ausführen:
   ```bash
   python build.py
   ```
3. `dist/index.html` im Browser öffnen und testen.

---

## Tastenkürzel

| Aktion | Kürzel |
|:---|:---|
| Arbeitstag speichern | `Alt` + `S` |
| Export herunterladen | `Alt` + `E` |
| Notizfeld fokussieren | `Alt` + `N` |
| Tab: Heute | `Alt` + `1` |
| Tab: Historie | `Alt` + `2` |
| Tab: Export | `Alt` + `3` |
| Tab: Einstellungen | `Alt` + `4` |

---

## Datenspeicherung

> **⚠ Wichtig:** Alle Daten verbleiben ausschließlich im `localStorage` des jeweiligen Browsers. Bei Bereinigung der Browserdaten (Cache / Cookies / Storage) gehen die Daten **unwiderruflich** verloren.

**Empfehlung:** Regelmäßige JSON-Exporte als Backup (Tab **Export** → JSON herunterladen).

localStorage-Keys (Präfix `cp3_`, Aufbau in [`docs/schema-v3.md`](docs/schema-v3.md)):

| Key | Inhalt |
|---|---|
| `cp3_meta` | Schema-Version und Zeitpunkt der Migration |
| `cp3_days` | Alle Tage, nach Datum |
| `cp3_settings` | Alle Einstellungen |
| `cp3_vacation` | Urlaubsanspruch, Übertrag und Korrektur je Jahr |
| `cp3_weeks` | Wochenberichte |
| `cp3_today` | Der laufende, noch nicht erfasste Tag |
| `cp3_last_opened` | Datum des letzten Aufrufs (für den Auto-Start, nicht im Export) |
| `cp3_rescue` | Rohdaten, falls beim Laden etwas Beschädigtes verworfen wurde (nicht im Export) |

Saldo und Resturlaub werden immer berechnet, nie gespeichert. Die alten `cp2_*`-Keys bleiben nach der Umstellung bis 3.1.0 unverändert liegen.

---

## Release Notes

### v3.0.1 — Lizenzen (2026-12-21)

- ClockOut Pro steht unter der **MIT-Lizenz** (`LICENSE`).
- **Lizenzhinweise der eingebetteten Bibliotheken:** `src/vendor.js` enthält neben docx und FileSaver.js 39 weitere Pakete aus dem docx-Bundle. Deren Copyright-Vermerke und Lizenztexte (MIT, ISC, BSD-3-Clause) stehen jetzt im Kopf von `vendor.js` und damit auch in `dist/index.html` und der Firefox-Erweiterung; `THIRD-PARTY-LICENSES.md` enthält jede Lizenzdatei im Wortlaut.
- Das Quellcode-Zip für addons.mozilla.org enthält `LICENSE` und `THIRD-PARTY-LICENSES.md`.
- Funktional keine Änderung.

### v3.0.0 — Neues Datenformat (2026-12-14)

- **Tätigkeiten und Notizen sind getrennt.** Jede Tätigkeit hat Dauer, Kategorie, Projekt, Beteiligte und Text; die Notiz ist reiner Freitext. Dazu kommt eine private Notiz, die in keinem Bericht erscheint.
- **Berufsschule:** Unterricht statt Tätigkeiten (Fach, Zeiten, Schulstunden, Themen, Klassenarbeit). Der Tag zählt immer mit dem vollen Soll.
- **Urlaub** wird aus den gebuchten Tagen berechnet, auch halbe Tage. Die ±-Knöpfe ändern nur noch eine Korrektur: **gebuchte Urlaubstage nicht zusätzlich von Hand abziehen.**
- **Korrektur** je Arbeitstag mit Grund (z. B. genehmigte Gleitzeit).
- **Einträge bearbeiten:** ✎ in der Historie.
- **Fehlende Einträge:** Beim Start nennt die App Werktage der letzten 14 Tage ohne Eintrag (Wochenenden und heute ausgenommen).
- **JSON-Export v3** mit Schema-Version. Ein Export mit Zeitraum ersetzt beim Import nur noch diesen Zeitraum; vorher gingen alle anderen Tage verloren. Backups aus v2 lassen sich weiterhin importieren.
- **Umstellung:** Läuft beim ersten Start automatisch. Tagessalden und Resturlaub bleiben gleich, mit einer Ausnahme: **Alte Schultage mit Minus zählen jetzt voll**, das Zeitkonto steigt entsprechend (die App nennt den Betrag). Zeilen im Format der alten Stoppuhr (`- [45 Min] …`) werden zu Tätigkeiten. Abwesenheitstage mit Plus oder Minus und Schultage mit Plus behalten ihren Saldo als Korrektur („Saldo aus v2 übernommen“, in der Tabelle mit `*`). Schlägt die Umstellung fehl, schreibt die App nichts und die alten Daten bleiben unverändert.
- **ICS:** Termine werden jetzt über das Datum identifiziert (`UID`), Tage ohne Uhrzeiten sind ganztägig. Wer schon importierte Termine erneut importiert, bekommt sie einmalig doppelt.
- **CSV und Markdown:** neue letzte Spalte „Tätigkeiten“.
- Auf schmalen Bildschirmen ragen die Karten nicht mehr über den Rand hinaus.

### v2.5.1 — Firefox-Erweiterung (2026-11-03)

- **Firefox-Erweiterung** mit Toolbar-Popup und Seitenleiste (Restzeit, Kommen/Gehen, Tätigkeits-Stoppuhr), auch für Firefox für Android. Details unter [Firefox-Erweiterung](#firefox-erweiterung).
- Der laufende Arbeitstag (`cp2_today`) übersteht jetzt einen Reload oder das Schließen des Tabs.
- **Reproduzierbarer Build:** `build.py` schreibt die Erweiterungsdateien immer mit LF und packt die Zips mit festen Zeitstempeln. Vorher enthielt die unter Windows gebaute `.xpi` CRLF, und Mozillas Linux-Nachbau wich davon ab — v2.5.0 wurde deshalb auf AMO abgelehnt.

### v2.5.0 — Korrekturen an Exporten, Sicherheit und Bedienbarkeit (2026-09-21)

#### Sicherheit

- **XSS in der Eintragstabelle geschlossen:** Der Tagestyp wurde ungeprüft ins Markup geschrieben. Ein präpariertes JSON-Backup konnte darüber Skriptcode im Kontext der App ausführen — und damit an sämtliche gespeicherten Zeiten kommen. Der Wert läuft jetzt wie alle anderen durch `esc()`.
- `esc()` maskiert zusätzlich `'` und behandelt `0` als gültigen Wert statt als leer.

#### Datenverlust

- **Wochenberichte im JSON-Export:** `cp2_weekly` fehlte im „Komplett-Backup" vollständig. Wer nach einem Reset zurückspielte, verlor alle Wochenberichte — den einzigen Teil des Berichtshefts, der sich nicht rekonstruieren lässt. Export und Import berücksichtigen sie jetzt. *Ältere Backups enthalten sie nicht.*
- **Import überschrieb sich selbst:** Nach dem Einspielen standen in den Einstellungen noch die alten Werte. Da jedes Feld `onchange="saveCfg()"` trägt, hat die nächste Änderung an irgendeinem Feld die importierte Konfiguration wieder zurückgeschrieben. Der Import zieht Formular, Projektliste und Berichtsheft-Modus jetzt nach.

#### Exporte

- **Word:** Die Kopfzeile der Tätigkeitstabelle war entgegen der Notiz zu v2.2.0 *nicht* fett — `docx` wertet ein `bold` direkt am `Paragraph` nicht aus. Sie nutzt jetzt `TextRun`.
- **Word:** Mehrzeilige Notizen aus dem Task-Tracker landeten als eine Zeile im Dokument. Jede Zeile wird jetzt ein eigener Absatz.
- **Markdown:** Eine mehrzeilige Notiz zerriss die Tabellenzeile, ein `|` im Text verschob alle Spalten. Zellen werden jetzt maskiert.
- **ICS:** Ergänzt um die Pflichtfelder `UID` und `DTSTAMP`, Escaping von `,` `;` `\` und Zeilenfaltung auf 75 Oktett. Vorher konnten Outlook und Google Termine ablehnen, bei jedem Import duplizieren oder an einem Semikolon im Projektnamen zerreißen.
- **CSV:** Schutz gegen Formel-Injektion (`=` `+` `-` `@` am Zellanfang); reine Zahlen bleiben rechenbar.
- Exporte nutzen durchgängig den Klartext-Typnamen statt des Emojis.

#### Berechnung

- **Nachtschichten:** Ein Ende vor der Ankunft galt pauschal als Fehler. Es folgt jetzt eine Rückfrage, ob die Schicht über Mitternacht lief — das betraf auch Abwesenheitstage, deren Ende die App selbst über Mitternacht hinaus vorbelegte.
- **Wochensaldo:** Balken und Summe laufen über Mo–So statt Mo–Fr und stammen aus derselben Schleife. Wochenendeinträge fehlten vorher im Saldo, und ein Eintrag später in der Woche wurde als „keine Einträge" gemeldet, obwohl sein Balken schon stand.
- **Ø Arbeitszeit** rechnet ohne Urlaub, Krank & Co.; die Kachel zeigt die Aufteilung Arbeit/Abwesenheit.
- **Jahresurlaub** aus den Einstellungen wurde nirgends gelesen. Er erscheint jetzt als Bezugsgröße an der Urlaubskachel.
- Gearbeitete Zeit wird an einer einzigen Stelle berechnet (`workedMinutes`) statt an sechs.

#### Bedienung & Oberfläche

- Einzelne Einträge fragen vor dem Löschen nach — bisher die einzige unwiderrufliche Aktion ohne Rückfrage.
- Ein laufender Task-Timer wird beim Speichern des Tages gestoppt, damit seine Zeit noch in die Notiz dieses Tages fließt.
- Der Wechsel von einem Abwesenheitstyp zurück auf einen Arbeitstag gibt Ende und vorbelegte Notiz wieder frei.
- `resetAll()` entfernt auch `cp2_last_opened`; der Auto-Start griff nach einem Reset am selben Tag sonst nicht mehr.
- Tabs: `aria-selected`, `aria-controls`, `role="tabpanel"` und Pfeiltasten-Navigation; die Zuordnung läuft über `data-tab` statt über die DOM-Reihenfolge.
- Sichtbarer Tastaturfokus (`:focus-visible`) auf allen Buttons, `prefers-reduced-motion` wird respektiert.
- Favicon wird nur noch bei sichtbarer Änderung neu gezeichnet statt im Sekundentakt (`canvas.toDataURL()` lief 3600×/Stunde).
- YouTube-Links der Form `youtu.be/ID?t=42` wurden falsch geparst.
- Die Versionsnummer steht nur noch in `APP_VERSION` in `app.js`.

#### Build

- `build.py` beendet sich mit Exit-Code `1` bei Fehlern und Warnungen (vorher immer `0`), meldet fehlende Marker und bricht ab, wenn der Quelltext ein `</script>` enthält, das den Block zerreißen würde. Toter Code entfernt.

---

### v2.4.0 — Productivity Boost (2026-06-26)

- **Auto-Start-of-Day:** Automatisches Setzen der Ankunftszeit beim ersten täglichen App-Aufruf (optional in den Einstellungen).
- **Task-Tracker:** Integriertes Werkzeug für minutengenaue Tätigkeitserfassung mit Start/Stopp-Timer; Ergebnis wird direkt ins Notizfeld formatiert.
- **ICS-Export:** Direkte Kalender-Integration für Outlook/Google Calendar im Export-Tab.
- **Layout-Optimierungen:** Überarbeitetes CSS-Raster-System für konsistentes Glassmorphism-Design.
- **Stabilitäts-Fixes:** Race-Condition-Fix beim Timer-Start, defensive Fehlerbehandlung in `loadCfg()` gegen fehlende UI-Elemente.

---

### v2.3.0 — Build-System & Audio-Manager (2026-06-25)

#### Build-System *(Breaking Change in Projektstruktur)*

- Quellcode auf vier Dateien aufgeteilt (`index.html`, `style.css`, `vendor.js`, `app.js`).
- Neues `build.py`: Speichereffizient, marker-basiert, mit Fallback-Logik.
- MemoryError-Fix: Zwischenpuffer nach jeder Injection freigegeben.

#### Audio-Manager

- Neuer `AudioController` mit Unterstützung für direkte MP3-URLs und YouTube-Links.
- Drei Audio-Stages: Hintergrundmusik Regelzeit, Feierabend-Sound, Hintergrundmusik Überstunden.
- Graceful Fallback bei blockiertem Browser-Autoplay.

---

### v2.2.0 — IHK-Konformität & Word-Export (2026-06-17)

- Neue Pflichtfelder: Ausbildungsberuf und Ausbildungsbetrieb für den Word-Export-Header.
- Neuer Arbeitstyp **Berufsschule** (IHK-konforme Trennung).
- Verbesserter Word-Export: 4-spaltige Tätigkeitstabelle mit fetten Spaltenköpfen.
- `docx` und `FileSaver.js` vollständig inline eingebettet.

#### Bugfixes

- **Datumsfehler im Word-Export:** `new Date(isoDate + "T00:00:00")` statt reinem ISO-String (UTC-Offset-Fix).
- **Fett-Formatierung:** `new TextRun({ bold: true })` statt fehlerhaftem `bold`-Prop an `Paragraph`.
- **Pausenvalidierung:** `addBreak()` prüft jetzt ob Gesamtpause die Sollzeit überschreitet.
- **localStorage-Quota:** Roter Toast statt lautlosem Versagen bei QuotaExceededError.
