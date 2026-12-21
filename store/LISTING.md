# Store-Seite auf addons.mozilla.org (AMO)

Alles zum Kopieren für das Einreichen unter https://addons.mozilla.org/developers/.
Deutsch ist die Hauptsprache; die englische Fassung bei „Übersetzungen verwalten“ ergänzen.

## Hochladen – Schritt für Schritt

1. `python build.py` → erzeugt `dist/clockout-pro-firefox.xpi` und `dist/clockout-pro-source.zip`.
   (Ist die `.xpi` gesperrt, das Add-on in Firefox entfernen und neu bauen.)
2. „Submit a New Add-on“ → **On this site** (gelistet).
3. `.xpi` hochladen. Plattform: **Firefox (Desktop) und Firefox für Android** anhaken (Manifest: `gecko_android`, ab 142).
4. Frage „Do you need to submit source code?“ → **Ja**, `dist/clockout-pro-source.zip` hochladen.
   Grund: `vendor.js` ist ein eigenes Bundle, `handlers.js` wird erzeugt. Die Bauanleitung liegt im Zip (`store/SOURCE-BUILD.md`).
5. Texte, Kategorie, Lizenz und Screenshots aus diesem Dokument eintragen.
6. „Notes to Reviewer“ unten einfügen.

---

## Stammdaten

| Feld | Wert |
| --- | --- |
| Name | ClockOut Pro |
| Add-on-URL (Slug) | `clockout-pro` |
| Add-on-ID | `clockout-pro@ndxz.tech` (steht im Manifest) |
| Kategorie | **Other** (eine eigene Kategorie für Zeiterfassung gibt es auf AMO nicht) |
| Tags | zeiterfassung, arbeitszeit, gleitzeit, stempeluhr, time tracking, timesheet, productivity, offline |
| Lizenz | **selbst wählen** (z. B. MIT, oder „All Rights Reserved“) |
| Datenschutzerklärung | nicht nötig – das Add-on erhebt und überträgt keine Daten |
| Support-E-Mail / Website | eigene Adresse eintragen (z. B. auf ndxz.tech) |
| Screenshots | `store/screenshots/1-popup.png` … `4-export.png` (1280×800) |

Bildunterschriften für die Screenshots:

| Datei | Deutsch | English |
| --- | --- | --- |
| 1-popup.png | Das Popup: Restzeit, Kommen/Gehen und laufende Tätigkeit auf einen Klick | The popup: remaining time, clock in/out and the running task in one click |
| 2-heute.png | Tageserfassung mit Countdown, Zeitkonto und Urlaubssaldo | Daily entry with countdown, flextime balance and vacation days |
| 3-verlauf.png | Historie aller Arbeitstage mit Soll/Ist-Abweichung | History of every workday with the deviation from target hours |
| 4-export.png | Export als Markdown, CSV, JSON, iCal oder IHK-Berichtsheft (.docx) | Export to Markdown, CSV, JSON, iCal or a German training report (.docx) |

---

## Deutsch

### Zusammenfassung (max. 250 Zeichen)

```
Arbeitszeit mit einem Klick stempeln: Restzeit bis Feierabend, Kommen/Gehen, Tätigkeiten mit Stoppuhr, Gleitzeitkonto, Urlaub und IHK-Berichtsheft. Komplett offline – alle Daten bleiben in deinem Browser.
```

### Beschreibung

```
ClockOut Pro ist deine Stempeluhr direkt in der Firefox-Leiste.

Ein Klick auf das Symbol zeigt dir sofort, wie lange du heute noch arbeiten musst – mit Countdown, Fortschrittsbalken und der Uhrzeit, zu der du gehen kannst.

<b>Im Popup</b>
• Kommen und Gehen stempeln
• Verbleibende Zeit bis Feierabend, danach die Überstunden
• Tätigkeit starten und stoppen – sie wird mit ihrer Dauer als Eintrag des Tages gespeichert
• Aktueller Gleitzeitsaldo auf einen Blick
• Alles auch als Seitenleiste, die beim Surfen offen bleibt

<b>In der vollständigen App</b>
• Tageserfassung mit Ankunft, Pause (+5/+10 Minuten per Klick), Soll-Zeit, Projekt und Tagestyp (Büro, Homeoffice, Berufsschule, Urlaub, Krank …)
• Tätigkeiten mit Dauer, Kategorie und Projekt; Berufsschultage mit Unterricht und Themen; eine private Notiz, die in keinem Bericht erscheint
• Gleitzeitkonto und Urlaubssaldo, die sich selbst mitrechnen
• Wochenübersicht und Historie mit Soll/Ist-Abweichung, auch für Schichten über Mitternacht
• Export als Markdown, CSV, JSON und iCal (.ics)
• IHK-Berichtsheft für Auszubildende als Word-Datei (.docx)
• Tastenkürzel: Alt+S speichern, Alt+E exportieren, Alt+1–4 wechseln die Tabs

<b>Deine Daten gehören dir</b>
ClockOut Pro braucht kein Konto, keinen Server und keine Berechtigungen. Alles wird ausschließlich lokal im Browser gespeichert und nirgendwohin übertragen. Über „JSON exportieren“ legst du jederzeit ein Backup an und kannst es auf einem anderen Rechner wieder importieren.

Hinweis: Beim Deinstallieren löscht Firefox die Daten des Add-ons. Vorher ein JSON-Backup exportieren.
```

### Versionshinweise 3.0.0

```
• Tätigkeiten sind eigene Einträge mit Dauer, Kategorie, Projekt und Beteiligten; die Notiz ist wieder Freitext
• Private Notiz je Tag, die in keinem Bericht erscheint
• Berufsschultage mit Unterricht, Themen und Klassenarbeiten
• Urlaub (auch halbe Tage) wird automatisch abgezogen
• Einträge in der Historie bearbeiten
• Beim Start ein Hinweis auf Werktage der letzten 14 Tage ohne Eintrag
• Neues Backup-Format; vorhandene Daten werden beim ersten Start übernommen. Resturlaub und Saldo bleiben gleich, nur frühere Berufsschultage mit Minus zählen jetzt voll
```

### Versionshinweise 2.5.1

```
Erste Version im Firefox-Store.
• Popup in der Symbolleiste: Restzeit bis Feierabend, Kommen/Gehen mit einem Klick, Tätigkeits-Stoppuhr und Gleitzeitsaldo
• Dasselbe als Seitenleiste, die beim Surfen offen bleibt
• Läuft auch in Firefox für Android (ab Version 142)
• Der laufende Arbeitstag bleibt erhalten, auch wenn der Tab geschlossen wird
```

---

## English

### Summary (max. 250 characters)

```
Clock in and out with one click: time left until the end of your workday, a task stopwatch, flextime balance, vacation days and training reports. Fully offline – all data stays in your browser.
```

### Description

```
ClockOut Pro puts a time clock right into your Firefox toolbar.

One click on the icon shows how much of your workday is left – with a countdown, a progress bar and the time you can leave.

<b>In the popup</b>
• Clock in and clock out
• Time remaining until the end of the day, then your overtime
• Start and stop a task – it is saved as an entry of the day, with its duration
• Your current flextime balance at a glance
• All of it also as a sidebar that stays open while you browse

<b>In the full app</b>
• Daily entry with arrival, breaks (+5/+10 minutes with one click), target hours, project and day type (office, home office, vocational school, vacation, sick leave …)
• Activities with duration, category and project; vocational school days with lessons and topics; a private note that never appears in a report
• Flextime account and vacation balance that update themselves
• Weekly overview and history with the deviation from your target hours, including shifts past midnight
• Export to Markdown, CSV, JSON and iCal (.ics)
• German IHK training report (“Berichtsheft”) for apprentices as a Word file (.docx)
• Keyboard shortcuts: Alt+S save, Alt+E export, Alt+1–4 switch tabs

<b>Your data stays yours</b>
ClockOut Pro needs no account, no server and no permissions. Everything is stored locally in your browser and never sent anywhere. Use “Export JSON” to make a backup at any time and import it on another computer.

The user interface is in German.

Note: Firefox deletes an add-on's data when it is uninstalled. Export a JSON backup first.
```

### Release notes 3.0.0

```
• Activities are separate entries with duration, category, project and people; the note is plain text again
• A private note per day that never appears in a report
• Vocational school days with lessons, topics and exams
• Vacation (including half days) is deducted automatically
• Edit entries from the history
• On start, a hint about workdays of the last 14 days without an entry
• New backup format; existing data is converted on first start. Remaining vacation and balance stay the same, except that past school days with a deficit now count in full
```

### Release notes 2.5.1

```
First release on addons.mozilla.org.
• Toolbar popup: time left until the end of your workday, one-click clock in/out, a task stopwatch and your flextime balance
• The same as a sidebar that stays open while you browse
• Also works in Firefox for Android (version 142 and later)
• The current workday is kept even after the tab is closed
```

---

## Notes to Reviewer (Englisch, ins Feld „Notes to Reviewer“)

```
Source code is attached (clockout-pro-source.zip). Build: "python build.py" (Python 3, standard library only, no network). Full instructions and a file-by-file mapping are in store/SOURCE-BUILD.md inside the archive.

- vendor.js bundles unmodified docx 8.5.0 and FileSaver.js 2.0.5 (both MIT) so the add-on works offline. The Function/eval warnings from the linter come from polyfill fallbacks in docx's dependencies and are never reached.
- handlers.js is generated from the inline on*="" attributes of src/index.html (MV3 CSP forbids inline handlers).
- The standalone web version can play YouTube sounds via the IFrame API. That code is removed from the add-on at build time (markers {{YOUTUBE_API}} in src/app.js), so the add-on loads no remote code.
- innerHTML assignments only use values passed through esc() (HTML escaping) or fixed strings.
- No permissions, no network requests, no data collection. Data lives in the add-on's localStorage.

How to test: click the toolbar icon → "Kommen" (clock in) → type a task and press "Start" → "Stopp" → "Gehen" (clock out). "ClockOut Pro öffnen" opens the full app in a tab. The ◧ button opens the same panel in the sidebar (desktop only; on Firefox for Android the button is hidden and the popup opens full-screen). The UI is in German.
```

---

## Screenshots neu erzeugen

`store/screenshots/demo-seed.js` füllt den Speicher mit Demodaten und stellt die Uhr auf 13:07. Vorgehen: `dist/firefox/` in einen Temp-Ordner kopieren, in `app.html` bzw. `popup.html` vor `core.js`/`vendor.js` `<script src="demo-seed.js"></script>` einfügen, dann mit einem Browser in 1280×800 abfotografieren (App-Tabs über `app.html?tab=history` usw.).
