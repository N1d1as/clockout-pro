# AGENTS.md - Project Guidelines & Instructions for AI Agents

## Overview
ClockOut Pro is a lightweight, fully client-side Single-Page Application (SPA) designed for tracking daily work hours, activities, and calculating remaining work time.

---

## Core Guidelines & Constraints

1. **No External Dependencies**
   - No runtime external API, CDN, or server dependencies.
   - All assets, helper libraries, and vendor scripts must be self-contained (embedded in `src/vendor.js` or bundled inline).
   - The application must operate 100% offline after loading.
   - **Documented exception — YouTube:** if (and only if) the user enables audio *and* configures a YouTube URL, `ensureYouTubeApi()` loads Google's IFrame API at runtime. It is lazy: with no YouTube sound configured, nothing is requested and the app stays fully offline. Note that the API sets Google cookies once loaded. Do not extend this exception to anything else, and do not make it eager.

2. **Web Browser Only**
   - The application runs completely in standard web browsers.
   - All state and user data (working hours, gleitzeit saldo, task logs, settings) are persisted client-side via the browser's `localStorage` API.
   - No backend database, web server, or Node.js runtime is required for execution.

3. **Core Features**
   - **Time Tracking**: Log arrival time, break duration, and departure time.
   - **Activity & Task Tracking**: Log specific work activities and tasks with timestamps and durations.
   - **Calculations & Remaining Time**: Automatically calculate target work hours, current accrued time, overtime/under-time (Gleitzeit), and remaining hours/minutes required to complete the workday.

---

## Technical Stack & Architecture

- **Structure**:
  - `src/index.html` - HTML markup structure with build marker comments (`<!-- {{STYLE}} -->`, `<!-- {{VENDOR}} -->`, `<!-- {{CORE}} -->`, `<!-- {{APP}} -->`). Its CSP `<meta>` is the second line of defence behind `esc()`; a new external origin there needs the same justification as the YouTube exception.
  - `src/style.css` - Vanilla CSS styles (Glassmorphism layout, responsive design).
  - `src/vendor.js` - Embedded third-party scripts (offline bundled): docx 8.5.0 (Word export) and FileSaver.js 2.0.5, both unmodified, plus the 39 packages docx's bundle contains. The leading `/*! … */` block holds their copyright notices and license texts (MIT, ISC, BSD-3-Clause require them in every copy; it ends up in `dist/index.html` and the `.xpi`). Do not edit by hand; if it changes, update that block, `THIRD-PARTY-LICENSES.md` and the vendor section of `store/SOURCE-BUILD.md`.
  - `LICENSE` - MIT license of ClockOut Pro. `THIRD-PARTY-LICENSES.md` - verbatim license file of every package in `vendor.js`. Both go into the AMO source zip.
  - `src/core.js` - DOM-free shared logic (`LS`, time helpers, the v3 data schema: `WORK_TYPES`, `normalizeData`, `migrateV2`, `openStore`/`loadStore`, `dayDelta`/`computeZk`, the running-day state `cp3_today`, `putDay`). Loaded before `app.js` and by the extension popup — it must never touch app DOM.
  - `src/app.js` - Main application logic, time calculations, state persistence, and activity tracking. `APP_VERSION` at the top is the single version number: it appears in the app header and JSON export and becomes the extension manifest's `version`.
  - `docs/schema-v3.md` - The data schema (fields, calculation, migration, import rules); `docs/schema-v3.template.json` is a valid example export.
  - `dist/index.html` - Production single-file bundle compiled by `build.py`.
  - `build.py` - Python build script to bundle `src/` files into `dist/index.html`, and to build the Firefox extension.
  - `extension/` - Firefox extension sources (`manifest.json` with `{{VERSION}}` placeholder, `popup.html/.css/.js`, `icon.svg` plus `icon-48/96/128.png` rendered from it). Add-on ID `clockout-pro@ndxz.tech` — changing it orphans every user's extension data.
  - `store/` - AMO listing texts (`LISTING.md`), reviewer build notes (`SOURCE-BUILD.md`, shipped inside the source zip) and screenshots. If the build changes what ends up in the `.xpi`, update the table in `SOURCE-BUILD.md`.
  - `dist/firefox/` - Unpacked Firefox extension built from `src/` + `extension/`; committed like `dist/index.html`. The `.xpi` and the AMO source zip (`dist/clockout-pro-source.zip`) next to it are gitignored.
  - `readme.md` - User-facing docs (German): features, project structure, build, release notes per version.

---

## Rules for AI Agents

- **Maintain Self-Containment**: Do not introduce external npm dependencies, server requirements, or runtime CDN scripts.
- **Build Step**: When making modifications to `src/` files, run `python build.py` to regenerate the production `dist/index.html` file. `dist/index.html` is committed and must stay in sync with `src/` — a clean `git status` after a rebuild is the check. The script exits `1` on errors *and* warnings; do not ignore that.
- **Data Safety**: Ensure `localStorage` migration/defensive loading logic handles missing or corrupted keys without breaking the UI. The JSON export is the users' only backup — whenever a new `cp3_*` key or a new field is added, extend the matching `normalize…()` function (unknown fields are dropped there), `buildJSON()` **and** `readImport()`/`doImport()`, or the data is silently lost on load or restore. A change that old data does not fit needs a higher `SCHEMA_VERSION` and a migration. The `cp2_*` keys are kept read-only until 3.1.0 as a fallback. Two keys are deliberately outside the export: `cp3_last_opened` (per device) and `cp3_rescue` (raw copy written by `loadStore()` when normalizing dropped something — never overwrite it with normalized data).
- **One Way In**: Stored and imported data only enters through `normalizeData()` (and its per-section helpers). Never read `cp3_*` raw in `app.js` or `popup.js`. If `openStore()` returns `locked`, nothing may be written — every mutating action checks `isLocked()`.
- **Nothing Derived Is Stored**: Balance, day delta and remaining vacation are always computed (`computeZk()`, `dayDelta()`, `vacationRemaining()`). Durations are whole minutes; field names end in `Minutes` / `Days`.
- **Day Types**: One line per type in `WORK_TYPES` (`core.js`). `kind` (`work` / `school` / `absence`) decides the calculation and which form parts are shown. School days always credit the full target. Stored data holds only the type ID, so labels can change freely, IDs cannot.
- **Private Notes Stay Private**: `privateNote` appears in the app and the JSON backup only — never in MD, CSV, ICS or the Word export.
- **Escape Everything Rendered**: Any value interpolated into an HTML template string must pass through `esc()` — including values that look like they come from a fixed list (`typeLabel()` falls back to the raw stored value). Log entries can originate from an imported JSON file and are untrusted input.
- **Export Formats Have Rules**: Markdown cells must not contain raw `|` or newlines (`mdCell`), CSV cells must not start with `= + - @` (`csvCell`), ICS values must be escaped and folded at 75 octets (`icsEscape` / `icsFold`). Notes are multi-line free text; activities live in `tasks[]`, lessons in `lessons[]` — `activityLines()` turns both into text for every export.
- **One Place for Worked Time**: Use `workedMinutes()` / `spanMinutes()` for presence (they handle shifts crossing midnight), `creditedMinutes()` / `dayDelta()` for the balance and `shownMinutes()` for display. Do not re-derive `toMins(end) - toMins(start) - breakMinutes` locally.
- **Running Day Lives in `cp3_today`**: The app form for today (times, type, tasks, lessons, notes, adjustment, running task) is mirrored to `cp3_today` via `saveTodayForm()`; the popup writes the same key and the app picks it up through the `storage` event. New fields of today's form belong in `saveTodayForm()`, `fillForm()`, `readForm()` and `normalizeToday()`. While a stored day is being edited (`F.editing`) the form must not touch `cp3_today`.
- **Firefox Extension CSP**: Extension pages run under `script-src 'self'`. `build.py` moves inline `on*="…"` attributes from `src/index.html` into a generated `handlers.js` and fails the build on inline `<script>` blocks. Handlers created at runtime via `innerHTML` (`onclick=` in template strings) would silently not work there — use `addEventListener` / event delegation. The YouTube exception does not apply to the extension: AMO forbids remote code, so `build.py` replaces the block between `// {{YOUTUBE_API}}` and `// {{/YOUTUBE_API}}` in `src/app.js` with a rejecting stub and fails if a `youtube.com/` URL survives. Keep those marker lines; keep any other remote URL out of `app.js`. `EXT_TEXT_FIXES` in `build.py` rewords the YouTube hints in the settings and removes YouTube from the CSP `<meta>` for the extension, and fails the build if those strings in `src/index.html` change — update both together. `extension/popup.html` must not contain `on*=` attributes at all (build fails); wire them in `popup.js`.
- **Browser Compatibility**: Stick to modern vanilla JS (ES6+) and CSS standard features compatible across evergreen browsers.
- **Line Endings**: Working-tree files use CRLF (`core.autocrlf=true`). Tools that rewrite a file wholesale should preserve that, otherwise the diff drowns in whitespace. Exception: `dist/firefox/**` is LF (`.gitattributes`); `build.py` writes it with `newline='\n'` and fixed zip timestamps so AMO reviewers can rebuild the `.xpi` byte-identically.
- **Versioning & Release Notes**: A release bumps `APP_VERSION` and adds a `### vX.Y.Z — Title (YYYY-MM-DD)` entry under *Release Notes* in `readme.md`. Commits follow Conventional Commits (`feat:`, `fix:`, `docs:`, `style:`, `refactor:`) with a German subject, umlauts transliterated (`ae`, `ue`).
- **Language**: UI text and `readme.md` are German; this file, `docs/` and `store/SOURCE-BUILD.md` are English. Keep each file in its language.
- **Keep Both Copies in Sync**: `AGENTS.md` and `.agents/AGENTS.md` are byte-identical. Edit one, copy it over the other.
