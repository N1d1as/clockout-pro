# ClockOut Pro — Data Schema v3

Status: **implemented in 3.0.0.** Where the plan had to change during implementation, the text below describes what was built; §17 lists the differences.
Template with every field: [`schema-v3.template.json`](schema-v3.template.json).

---

## 1. Why v3

| Problem in v2 | Consequence | v3 answer |
|---|---|---|
| No schema version; `_meta.version` is the app version | Format changes break old backups silently | `schemaVersion` in storage and export, explicit migrations |
| `buildLogEntry()` stores `delta`, drops `soll` | A day cannot be recalculated after an edit | `targetMinutes` stored per day, `delta` derived |
| `cp2_zk` duplicates `initialZk + Σ delta`; popup writes logs and zk separately | Two values that can drift | Balance is always computed, never stored |
| `cp2_urlaub` is a free counter (± buttons), no year | Ignores logged vacation days, no year boundary | Per-year entitlement, remaining days derived |
| `soll` in hours (float), everything else in minutes | Unit bugs | Whole minutes everywhere, names end in `Minutes` / `Days` |
| Mixed German/English names, legacy `date` (`dd.mm.yyyy`) on old logs | Hard to read, extra fallbacks | English names, ISO dates only |
| `cfg` is one flat bucket | Profile, audio, defaults mixed | Grouped `settings` |
| Tasks only exist as lines appended to the note | No duration/category/project per task, no stats | Structured `tasks[]`, `note` is free text |
| School days are a work day with a canned note | No record of lessons, topics, exams | `lessons[]` on school days |
| Import does `Object.assign(S.cfg, …)` and takes `logs` unchecked | Untrusted file shapes reach the UI | One normalizer for load, import and popup |
| Export with a date range + re-import replaces all logs | Days outside the range are lost | `range` in the export; ranged imports merge |

---

## 2. Decisions

| Topic | Decision |
|---|---|
| Vacation | Derived from logged vacation days + per-year manual correction |
| Storage | Several `cp3_*` keys (today's form does not rewrite history) |
| Days | Object keyed by ISO date, one entry per date, no `id` |
| Notes vs. tasks | `note` is free text only; the task timer writes to `tasks[]` |
| `privateNote` | In the JSON backup and the app only — never in MD/CSV/ICS or the Berichtsheft |
| School days | Always credited the full `targetMinutes`; start, end, breaks and lessons are recorded for the record |
| Day types | Flat list of separate types (no `place` field), each with a `kind` that drives the calculation. Adding a type = one line in `WORK_TYPES` |
| Field language | English keys, English type IDs; labels stay German in the UI |

---

## 3. Storage layout (`localStorage`)

| Key | Content | Written by | In export |
|---|---|---|---|
| `cp3_meta` | `{ schemaVersion: 3, migratedFrom: 2 \| null, migratedAt: <ms> \| null }` | app, popup | via `schemaVersion` |
| `cp3_settings` | `settings` object | app | yes |
| `cp3_days` | `days` object | app, popup | yes |
| `cp3_weeks` | `weeks` object | app | yes (always complete) |
| `cp3_vacation` | `vacation` object | app | yes |
| `cp3_today` | running day | app, popup | yes |
| `cp3_last_opened` | ISO date, device-only (auto start) | app | **no** |
| `cp3_rescue` | raw text of all sections, written when loading had to drop something | app, popup | **no** |

- `cp2_*` keys are **left untouched** for one release after migration, so an older app build or a not-yet-updated extension still finds its data. Removed in 3.1.0.
- `resetAll()` removes `cp3_*` **and** `cp2_*`.
- `storage` event listeners switch from `cp2_logs` / `cp2_today` to `cp3_days` / `cp3_today`.

---

## 4. Export file

```json
{
  "schemaVersion": 3,
  "app": { "name": "ClockOut Pro", "version": "3.0.0" },
  "exportedAt": "2026-11-19T09:00:00.000Z",
  "range": null,
  "settings": { … },
  "vacation": { … },
  "days": { … },
  "weeks": { … },
  "today": { … } | null
}
```

- `range`: `null` for a full export, `{ "from": "YYYY-MM-DD", "to": "YYYY-MM-DD" }` when the export filter was used. Only `days` is filtered; `settings`, `vacation`, `weeks` and `today` are always complete.
- No computed values in the file (no balance, no delta, no remaining vacation).

---

## 5. Settings

```json
"settings": {
  "defaults":      { "start": "08:00", "targetMinutes": 480, "breakMinutes": 30 },
  "balance":       { "initialMinutes": 0 },
  "profile":       { "name": "", "trainer": "", "occupation": "", "company": "", "department": "" },
  "berichtsheft":  { "enabled": false },
  "projects":      ["pam-notebook"],
  "taskCategories":[{ "id": "network", "label": "Netzwerk" }],
  "subjects":      ["LBTL-Linux"],
  "audio":         { "enabled": false, "normal": "", "notify": "", "overtime": "" },
  "autoStart":     false
}
```

- `taskCategories` drive the category picker and the Berichtsheft statistics ("Tätigkeitsbereiche"). A task may reference an `id` that is no longer in the list — it is shown with the raw ID (escaped).
- `subjects` and `projects` are suggestions for autocomplete; new values are appended on save.
- People in `tasks[].with` are suggested from existing data, no separate list.

---

## 6. Vacation

```json
"vacation": {
  "2026": { "entitlementDays": 30, "carryOverDays": 0, "adjustmentDays": 0 }
}
```

`remaining(year) = entitlementDays + carryOverDays + adjustmentDays − Σ fraction of days with type vacation in that year`

- The ± buttons change `adjustmentDays` of the current year.
- A year without an entry uses `entitlementDays` from the previous year (or 30), carry-over 0.

---

## 7. Day types

Defined in `WORK_TYPES` (`core.js`, because the popup needs the kinds to compute the balance). Stored data contains only the ID; label, emoji and kind come from the table, so labels can change without touching data.

| ID | v2 ID | Label | Kind |
|---|---|---|---|
| `office` | `büro` | Büro | work |
| `homeoffice` | `homeoffice` | Homeoffice | work |
| `businessTrip` | `dienstreise` | Dienstreise | work |
| `tradeFair` | `messebesuch` | Messebesuch | work |
| `training` | `weiterbildung` | Weiterbildung | work |
| `school` | `berufsschule` | Berufsschule | school |
| `vacation` | `urlaub` | Urlaub | absence (vacation) |
| `sick` | `krank` | Krank | absence |
| `childSick` | `kindkrank` | Kind krank | absence |
| `doctor` | `arzttermin` | Arzttermin | absence |
| `maternity` | `mutterschutz` | Mutterschutz | absence |
| `parentalLeave` | `elternzeit` | Elternzeit | absence |
| `hearing` | `anhoerung` | Anhörung | absence |
| `authority` | `behoerdengang` | Behördengang | absence |
| `specialLeave` | `sonderurlaub` | Sonderurlaub | absence |
| `holiday` | `feiertag` | Feiertag | absence |

New or changed types (Diana's list) go into this table before the migration ships.

---

## 8. Days

`days` is an object keyed by `YYYY-MM-DD`. Fields by kind:

| Field | Type | work | school | absence |
|---|---|---|---|---|
| `type` | type ID | ✓ | ✓ | ✓ |
| `targetMinutes` | int ≥ 0 | ✓ | ✓ | ✓ |
| `start`, `end` | `"HH:MM"` | ✓ | ✓ | optional (half vacation day) |
| `breakMinutes` | int ≥ 0 | ✓ | ✓ | optional |
| `tasks` | array | ✓ | – | optional |
| `lessons` | array | – | ✓ | – |
| `fraction` | `1` \| `0.5` | – | – | vacation only |
| `adjustment` | `{ minutes, reason }` | optional | migrated only | migrated only |
| `note` | string, multi-line | optional | optional | optional |
| `privateNote` | string, multi-line | optional | optional | optional |
| `createdAt`, `updatedAt` | epoch ms | ✓ | ✓ | ✓ |

- `targetMinutes` is always written on save. Imported days without it get `settings.defaults.targetMinutes`.
- `end` before `start` = shift across midnight (existing `spanMinutes()` behaviour).

### Task

```json
{ "minutes": 60, "category": "network", "project": "pam-notebook", "text": "…", "with": ["Ausbilder"] }
```

- `text` required (non-empty), everything else optional.
- `minutes: null` = not timed. Task minutes are informational and are **not** checked against the worked time.
- Stopping the running timer appends a task with the measured minutes (rounded, min. 1).

### Lesson

```json
{ "subject": "LBTL-Linux", "from": "07:45", "to": "09:15", "periods": 2, "topics": ["…"], "exam": false }
```

- `periods` = number of school lessons; the form suggests `round(duration / 45)`, editable.
- `breakMinutes` of the school day is suggested from the gaps between lessons, editable.
- Lessons per day = Σ `periods`.

### Adjustment (work days)

`{ "minutes": 240, "reason": "Halber Tag Gleitzeit genehmigt" }` — may be negative. The form requires a `reason`. On school and absence days it is never offered; it only appears there as "Saldo aus v2 übernommen" (§12).

---

## 9. Calculation (never stored)

| Kind | Credited minutes | `delta` |
|---|---|---|
| work | `spanMinutes(start, end, breakMinutes)` + `adjustment.minutes` | credited − target |
| school | `targetMinutes` (+ migrated adjustment) | 0 (or the adjustment) |
| absence | `targetMinutes` (+ migrated adjustment) | 0 (or the adjustment) |
| vacation | `targetMinutes × fraction` + worked time if `start`/`end` set (+ migrated adjustment) | credited − target |

- `balance = settings.balance.initialMinutes + Σ delta(day)` (`computeZk()`).
- One helper `dayDelta(day)` in `core.js`; nothing else does this arithmetic (extends the "One Place for Worked Time" rule).
- Unknown type ID → treated as kind `work` and shown with the raw ID.

---

## 10. Running day (`cp3_today` / `today`)

Same fields as a day, plus:

```json
{ "date": "2026-11-19", …day fields…, "runningTask": { "text": "…", "category": "support", "project": "", "startedAt": 1795072200000 } }
```

- `runningTask: null` when no timer runs. The popup only starts/stops it and appends to `tasks`.
- `saveTodayForm()`, `applyTodayState()` and `loadToday()` cover every field (incl. tasks and lessons).
- Saving the day moves it into `days[date]` and removes `cp3_today`.

---

## 11. Normalizer (`core.js`)

`normalizeData(raw) → { data, dropped }` is the only entry point for stored data, imports and the popup.

- Rejects anything that is not an object at the top level; every section falls back to its default.
- Dates: `/^\d{4}-\d{2}-\d{2}$/` and a real calendar date. Times: `/^\d{2}:\d{2}$/`, 00:00–23:59.
- Minutes: integers; ≥ 0 except `adjustment.minutes`.
- `fraction` ∈ {1, 0.5}, default 1. `periods` int ≥ 1. `exam` boolean.
- Strings: must be strings, otherwise `""`; arrays of strings filter out non-strings.
- Tasks without `text`, lessons without `subject` are dropped and counted. So are work days without valid `start`/`end` — they would silently cost a full target.
- If loading from storage drops anything, the raw text is kept in `cp3_rescue` first.
- Settings are rebuilt field by field from defaults — no `Object.assign` of foreign objects.
- `dropped` is shown as a toast after an import ("3 ungültige Einträge übersprungen").

All values rendered from this data still go through `esc()`; new fields (task text, category, `with`, subjects, topics) included.

---

## 12. Migration v2 → v3

Runs once on startup when `cp3_meta` is missing and any `cp2_*` key exists; the same function handles v2 export files on import.

| v2 | v3 |
|---|---|
| `logs[]` | `days{}` keyed by `isoDate`; logs with only legacy `date` (`dd.mm.yyyy`) are converted; duplicates → newest `ts` wins and takes over balance, tasks and note of the older one |
| `arr`, `end`, `pause` | `start`, `end`, `breakMinutes`; dropped on vacation days (they were only pre-filled; edited ones are kept as a note line) |
| `delta` | `targetMinutes = workedMinutes(l) − l.delta` (exact recovery; balance unchanged). School/absence days: `cfg.soll × 60`. A **negative** `delta` on a school day is dropped (the day counts in full, the balance rises by that amount); any other non-zero `delta` becomes an `adjustment` "Saldo aus v2 übernommen" |
| `type` | mapped per table in §7 |
| `note` | on work days: task lines in the app's own format (`- [45 Min] …`, `- [1:30 h] …`) → `tasks[]` (minutes + text, no category); notes equal to a former canned text (`🌴 Urlaub`, …) are removed; everything else stays |
| `project` (day) | copied to each task extracted from that day's note; otherwise kept as day-level `project` (read-only legacy field, shown in history) |
| `ts` | `createdAt` and `updatedAt` |
| `cfg.arrival` / `soll` / `pause` | `defaults.start` / `targetMinutes` (× 60) / `breakMinutes` |
| `cfg.initialZk` | `balance.initialMinutes` |
| `cfg.azubiName` / `ausbilderName` / `ausbildungsberuf` / `betrieb` / `abteilung` | `profile.name` / `trainer` / `occupation` / `company` / `department` |
| `cfg.berichtsheftMode` | `berichtsheft.enabled` |
| `cfg.projects` | `projects` |
| `cfg.audio*` | `audio.*` |
| `cfg.autoStartEnabled` | `autoStart` |
| `cfg.urlaubTotal` + `cp2_urlaub` | `vacation[currentYear]`: `entitlementDays = urlaubTotal`, `adjustmentDays` set so that `remaining` equals the old `cp2_urlaub` |
| `cp2_weekly` | `weeks[week].note` |
| `cp2_zk` | dropped (computed) |
| `cp2_today` | `cp3_today` (`arr`→`start`, `soll`→`targetMinutes`, `pause`→`breakMinutes`, `task`→`runningTask`, note task lines → `tasks`) |
| `cp2_last_opened` | `cp3_last_opened` |
| school days | `lessons: []` |

Check during migration: every day's `dayDelta()` must equal its v2 `delta` (rounded to minutes; 0 for school days with a minus). If not — or if the v2 logs are unreadable or storage is full — all `cp3_*` keys are removed again, the v2 data stays untouched, and the app runs write-protected with an error banner and a raw-data download. Rounding of odd targets (7.33 h) and entries without a usable date are absorbed in `balance.initialMinutes`, so the total is identical too, apart from the credited school days. App and popup report that credit after the migration, the app also after importing a v2 file.

---

## 13. Import

- v3 file (`schemaVersion: 3`) → `normalizeData()`.
- v2 file (`_meta` + `state` + `logs`) → `migrateV2()` → `normalizeData()`.
- Newer `schemaVersion` than the app knows → refuse with a message, change nothing.
- `range: null` → replaces all data (confirm dialog as today).
- `range` set → merges: days inside the range are replaced, days outside are kept; settings, weeks and vacation are replaced, the running day is left alone. The confirm dialog says which. An invalid `range` is refused.
- Sound URLs in `settings.audio` that the current settings do not already contain are listed in the confirm dialog and imported with `audio.enabled: false` — they are fetched when played, so a foreign file could otherwise track IP and working hours.

---

## 14. Other exports

| Format | Change |
|---|---|
| CSV | Same columns, new column "Tätigkeiten" (`60 min · Netzwerk · Text`, joined with ` / `); school days list lessons there. Through `csvCell()`. |
| Markdown | Same table, tasks/lessons in one cell joined with `; ` (`mdCell()` forbids newlines and escapes `& < >`). |
| ICS | Description = tasks/lessons + note, `icsEscape()` / `icsFold()` as before (`\r\n`, `\r` and `\n` all become `\n`). `UID` is the date; days without times become all-day events. |
| All | `privateNote` never included. |

---

## 15. Implementation steps

1. **`core.js`**: `SCHEMA_VERSION`, default objects, `normalizeData()`, `migrateV2()`, `dayDelta()`, `vacationRemaining()`, storage keys; `buildLogEntry`/`upsertLog` → `buildDay`/`putDay`.
2. **`app.js` state**: `S.settings`, `S.days`, `S.weeks`, `S.vacation`; `persist()` writes `cp3_*`; drop `S.zk` as stored state.
3. **`WORK_TYPES`**: English IDs + `kind`, remove canned `note` pre-fill (`SPECIAL_NOTES`, `handleWorkTypeChange` note logic).
4. **Today form**: task list editor (category, project, with, minutes), lessons editor for school days, `privateNote`, `adjustment`, half-day vacation.
5. **History / weekly views**: render tasks and lessons; delete/edit by date.
6. **Settings UI**: grouped fields, task categories, subjects, vacation per year.
7. **Exports / import**: `buildJSON()` v3, `doImport()` v2+v3, CSV/MD/ICS per §14.
8. **Popup** (`extension/popup.js`): `cp3_days` / `cp3_today`, `runningTask`, no `cp2_zk` write.
9. **`store/screenshots/demo-seed.js`**: seed v3 keys.
10. **Docs**: `AGENTS.md` + `.agents/AGENTS.md` (keys, `cp3_today` rule, `dayDelta()` rule, export section), `readme.md`, version 3.0.0. `store/SOURCE-BUILD.md` only if the `.xpi` file list changes.
11. **Build**: `python build.py`, clean `git status` after rebuild.

---

## 16. Verification

- Migrate a real v2 export: day count, Σ delta, vacation remaining and weekly notes identical before/after.
- Import a v2 file and a v3 file; import a file with broken entries (wrong types, `<script>` in text) → dropped count shown, nothing rendered unescaped.
- Ranged export → re-import keeps days outside the range.
- Popup and app open side by side: start/stop task in popup appears in app; saving the day in either updates the other.
- Older build opened after migration still shows the v2 data.
- Firefox extension build passes (CSP, no inline handlers, no remote URL).

---

## 17. Changes against the plan

- **School/absence days with a v2 plus or minus:** the plan both credited them in full and required an unchanged balance. Both cannot hold. Decision: old school days with a minus are credited in full, so the balance rises accordingly. A plus on a school day and any difference on absence days stay, shown as an adjustment.
- **`WORK_TYPES` lives in `core.js`**, not `app.js`.
- **`cp3_rescue`** and the write-protected mode were added so that damaged data is never overwritten.

## 18. Open

- Diana's changes/additions to the day types (§7).
- `cp2_*` keys are to be removed in 3.1.0 (§3).
- The `berichtsheft-clockout` skill cannot read v3 exports yet: update it to read v3 (tasks and lessons instead of note lines).
