//  ═══════════════════════════════════════════════════════
//  ClockOut Pro — Core (ohne DOM)
//  Gemeinsam genutzt von der App (app.js) und dem Popup der
//  Firefox-Erweiterung. Hier steht nichts, was Elemente der
//  App-Seite voraussetzt.
//  ═══════════════════════════════════════════════════════

// ─── Storage helpers ──────────────────────────────────────
const LS = {
  get(k, d) {
    try {
      const v = localStorage.getItem(k);
      return v !== null ? JSON.parse(v) : d;
    } catch (e) {
      console.warn(`LS Parse Error for key "${k}":`, e);
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, JSON.stringify(v));
      return true;
    } catch (e) {
      if (
        e.name === "QuotaExceededError" ||
        e.name === "NS_ERROR_DOM_QUOTA_REACHED"
      ) {
        // showToast gibt es nur in der App, nicht im Popup.
        if (typeof showToast === "function") {
          showToast(
            "Speicher voll! Bitte Daten exportieren und alte Einträge löschen.",
            "err",
          );
        }
      } else {
        console.error("LS Set Error:", e);
      }
      return false;
    }
  },
  remove(k) {
    try {
      localStorage.removeItem(k);
    } catch (e) {
      console.error("LS Remove Error:", e);
    }
  },
};

// ─── Utilities ────────────────────────────────────────────
const pad = (n) => String(n).padStart(2, "0");
function fmtDelta(mins) {
  const neg = mins < 0;
  const a = Math.abs(mins);
  return (
    (neg ? "−" : "+") +
    Math.floor(a / 60) +
    ":" +
    pad(Math.floor(a % 60)) +
    " h"
  );
}
function fmtHours(mins) {
  const a = Math.abs(mins);
  return Math.floor(a / 60) + ":" + pad(Math.floor(a % 60)) + " h";
}
// Arbeitszeit einer Schicht in Minuten. Liegt das Ende vor dem Beginn,
// lief die Schicht ueber Mitternacht — dann zaehlt der Folgetag mit.
function spanMinutes(arr, end, pause) {
  let span = toMins(end) - toMins(arr);
  if (span < 0) span += 1440;
  return span - (parseInt(pause, 10) || 0);
}

// Kreuzt die Schicht Mitternacht?
function isOvernight(arr, end) {
  return toMins(end) < toMins(arr);
}

function toMins(hhmm) {
  if (!hhmm || typeof hhmm !== "string" || !hhmm.includes(":")) return 0;
  const [h, m] = hhmm.split(":").map(Number);
  if (isNaN(h) || isNaN(m)) return 0;
  return h * 60 + m;
}
function isoDate(d) {
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}
function hhmm(d) {
  return pad(d.getHours()) + ":" + pad(d.getMinutes());
}
function getISOWeek(d) {
  const date = new Date(d.getTime());
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + 3 - ((date.getDay() + 6) % 7));
  const week1 = new Date(date.getFullYear(), 0, 4);
  const weekNumber =
    1 +
    Math.round(
      ((date.getTime() - week1.getTime()) / 86400000 -
        3 +
        ((week1.getDay() + 6) % 7)) /
      7,
    );
  return `${date.getFullYear()}-W${pad(weekNumber)}`;
}

// ─── Schema v3 ────────────────────────────────────────────
// Beschreibung aller Felder: docs/schema-v3.md
const SCHEMA_VERSION = 3;
const KEYS = {
  meta: "cp3_meta",
  settings: "cp3_settings",
  days: "cp3_days",
  weeks: "cp3_weeks",
  vacation: "cp3_vacation",
  today: "cp3_today",
  lastOpened: "cp3_last_opened", // nur dieses Geraet, nicht im Export
  rescue: "cp3_rescue", // Rohdaten, falls beim Laden etwas verworfen wurde
};
// Bleiben nach der Migration eine Version lang unangetastet liegen.
const V2_KEYS = [
  "cp2_zk",
  "cp2_urlaub",
  "cp2_logs",
  "cp2_weekly",
  "cp2_cfg",
  "cp2_today",
  "cp2_last_opened",
];

// ─── Tagestypen (Single Source of Truth) ──────────────────
// Ein neuer Typ = eine Zeile hier. Gespeichert wird nur `value`; Emoji,
// Label und Rechenart kommen immer aus dieser Tabelle.
//   kind "work"    → gearbeitete Zeit zaehlt
//   kind "school"  → volles Soll, Zeiten und Stunden nur zur Dokumentation
//   kind "absence" → volles Soll (Urlaub: anteilig ueber fraction)
// v2: Wert bis 2.5.x. note: dort vorbelegte Notiz (nur fuer die Migration).
const WORK_TYPES = [
  { value: "office",        emoji: "🏢", label: "Büro",          kind: "work",    v2: "büro" },
  { value: "homeoffice",    emoji: "🏠", label: "Homeoffice",    kind: "work",    v2: "homeoffice" },
  { value: "school",        emoji: "📚", label: "Berufsschule",  kind: "school",  v2: "berufsschule",  note: "Berufsschule (Unterricht laut Stundenplan)" },
  { value: "businessTrip",  emoji: "✈️", label: "Dienstreise",   kind: "work",    v2: "dienstreise" },
  { value: "tradeFair",     emoji: "🎪", label: "Messebesuch",   kind: "work",    v2: "messebesuch" },
  { value: "training",      emoji: "🎓", label: "Weiterbildung", kind: "work",    v2: "weiterbildung" },
  { value: "vacation",      emoji: "🌴", label: "Urlaub",        kind: "absence", v2: "urlaub",        note: "Urlaub" },
  { value: "sick",          emoji: "🤒", label: "Krank",         kind: "absence", v2: "krank",         note: "Krankmeldung" },
  { value: "childSick",     emoji: "🧒", label: "Kind krank",    kind: "absence", v2: "kindkrank",     note: "Kind krank (Betreuung)" },
  { value: "doctor",        emoji: "🏥", label: "Arzttermin",    kind: "absence", v2: "arzttermin",    note: "Arzttermin" },
  { value: "maternity",     emoji: "🤱", label: "Mutterschutz",  kind: "absence", v2: "mutterschutz",  note: "Mutterschutz" },
  { value: "parentalLeave", emoji: "👶", label: "Elternzeit",    kind: "absence", v2: "elternzeit",    note: "Elternzeit" },
  { value: "hearing",       emoji: "⚖️", label: "Anhörung",      kind: "absence", v2: "anhoerung",     note: "Anhörung" },
  { value: "authority",     emoji: "🏛️", label: "Behördengang",  kind: "absence", v2: "behoerdengang", note: "Behördengang" },
  { value: "specialLeave",  emoji: "📋", label: "Sonderurlaub",  kind: "absence", v2: "sonderurlaub",  note: "Sonderurlaub" },
  { value: "holiday",       emoji: "🎉", label: "Feiertag",      kind: "absence", v2: "feiertag",      note: "Feiertag" },
];
const DEFAULT_TYPE = "office";
const WORK_TYPE_MAP = new Map(WORK_TYPES.map((t) => [t.value, t]));

// Unbekannter Typ (fremder Import) rechnet wie ein Arbeitstag.
function typeKind(type) {
  return WORK_TYPE_MAP.get(type)?.kind || "work";
}

// ─── Werte pruefen ────────────────────────────────────────
// Alles Gespeicherte und Importierte ist nicht vertrauenswuerdig. Diese
// Helfer liefern immer einen brauchbaren Wert und werfen nie.
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const asStr = (v) => (typeof v === "string" ? v : "");
const asArr = (v) => (Array.isArray(v) ? v : []);
const asStrings = (v) =>
  asArr(v)
    .filter((s) => typeof s === "string")
    .map((s) => s.trim())
    .filter(Boolean);
const isTime = (v) =>
  typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

function isDateKey(v) {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const date = new Date(2000, 0, 1);
  date.setFullYear(y, m - 1, d);
  return (
    date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d
  );
}

function asNum(v, fallback) {
  if (typeof v === "string" && v.trim() === "") return fallback;
  const n = typeof v === "number" || typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

function asMinutes(v, fallback) {
  const n = asNum(v, null);
  return n === null || n < 0 ? fallback : Math.round(n);
}

// ─── Normalisierung ───────────────────────────────────────
const DEFAULT_CATEGORIES = [
  { id: "network", label: "Netzwerk" },
  { id: "support", label: "Support" },
  { id: "onboarding", label: "On-/Offboarding" },
  { id: "clients", label: "Clients" },
];

function normalizeSettings(raw) {
  const r = isObj(raw) ? raw : {};
  const sec = (k) => (isObj(r[k]) ? r[k] : {});
  const d = sec("defaults");
  const p = sec("profile");
  const a = sec("audio");
  const seen = new Set();
  const cats = asArr(r.taskCategories)
    .filter((c) => isObj(c) && asStr(c.id).trim())
    .map((c) => ({
      id: c.id.trim(),
      label: asStr(c.label).trim() || c.id.trim(),
    }))
    .filter((c) => !seen.has(c.id) && seen.add(c.id));
  return {
    defaults: {
      start: isTime(d.start) ? d.start : "08:00",
      targetMinutes: Math.min(asMinutes(d.targetMinutes, 0) || 480, 1440),
      breakMinutes: asMinutes(d.breakMinutes, 30),
    },
    balance: {
      initialMinutes: Math.round(asNum(sec("balance").initialMinutes, 0)),
    },
    profile: {
      name: asStr(p.name),
      trainer: asStr(p.trainer),
      occupation: asStr(p.occupation),
      company: asStr(p.company),
      department: asStr(p.department),
    },
    berichtsheft: { enabled: sec("berichtsheft").enabled === true },
    projects: [...new Set(asStrings(r.projects))],
    taskCategories: Array.isArray(r.taskCategories)
      ? cats
      : DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    subjects: [...new Set(asStrings(r.subjects))],
    audio: {
      enabled: a.enabled === true,
      normal: asStr(a.normal),
      notify: asStr(a.notify),
      overtime: asStr(a.overtime),
    },
    autoStart: r.autoStart === true,
  };
}

// Leere optionale Felder werden weggelassen, nicht als "" gespeichert.
function normalizeTask(raw) {
  if (!isObj(raw)) return null;
  const text = asStr(raw.text).trim();
  if (!text) return null;
  const t = { minutes: asMinutes(raw.minutes, null) };
  const category = asStr(raw.category).trim();
  const project = asStr(raw.project).trim();
  const people = asStrings(raw.with);
  if (category) t.category = category;
  if (project) t.project = project;
  t.text = text;
  if (people.length) t.with = people;
  return t;
}

// Schulstunden à 45 Minuten, mindestens eine.
function suggestPeriods(from, to) {
  if (!isTime(from) || !isTime(to)) return 1;
  return Math.max(1, Math.round((toMins(to) - toMins(from)) / 45));
}

function normalizeLesson(raw) {
  if (!isObj(raw)) return null;
  const subject = asStr(raw.subject).trim();
  if (!subject) return null;
  const l = { subject };
  if (isTime(raw.from)) l.from = raw.from;
  if (isTime(raw.to)) l.to = raw.to;
  l.periods = asMinutes(raw.periods, 0) || suggestPeriods(l.from, l.to);
  l.topics = asStrings(raw.topics);
  if (raw.exam === true) l.exam = true;
  return l;
}

// Pausen zwischen den Unterrichtsbloecken in Minuten (null: nicht ableitbar).
function suggestBreak(lessons) {
  const blocks = lessons
    .filter((l) => isTime(l.from) && isTime(l.to))
    .map((l) => [toMins(l.from), toMins(l.to)])
    .sort((a, b) => a[0] - b[0]);
  if (!blocks.length) return null;
  let sum = 0;
  let last = blocks[0][1];
  for (const [from, to] of blocks.slice(1)) {
    sum += Math.max(0, from - last);
    last = Math.max(last, to);
  }
  return sum;
}

function normalizeAdjustment(raw) {
  if (!isObj(raw)) return null;
  const minutes = Math.round(asNum(raw.minutes, 0));
  if (!minutes) return null;
  return { minutes, reason: asStr(raw.reason).trim() || "Ohne Angabe" };
}

// Liste filtern und mitzaehlen, was unbrauchbar war.
function normalizeList(raw, fn, stats) {
  const out = [];
  asArr(raw).forEach((v) => {
    const n = fn(v);
    if (n) out.push(n);
    else if (stats) stats.dropped++;
  });
  return out;
}

// Gemeinsame Felder von gespeichertem und laufendem Tag.
function normalizeDayFields(raw, stats) {
  const type = asStr(raw.type).trim() || DEFAULT_TYPE;
  const kind = typeKind(type);
  const d = { type };
  if (isTime(raw.start)) d.start = raw.start;
  if (isTime(raw.end)) d.end = raw.end;
  if (type === "vacation") d.fraction = asNum(raw.fraction, 1) === 0.5 ? 0.5 : 1;
  const tasks = normalizeList(raw.tasks, normalizeTask, stats);
  const lessons = normalizeList(raw.lessons, normalizeLesson, stats);
  if (kind === "work" || tasks.length) d.tasks = tasks;
  if (kind === "school" || lessons.length) d.lessons = lessons;
  const adj = normalizeAdjustment(raw.adjustment);
  if (adj) d.adjustment = adj;
  const project = asStr(raw.project).trim(); // nur aus v2 uebernommen
  if (project) d.project = project;
  d.note = asStr(raw.note);
  d.privateNote = asStr(raw.privateNote);
  return d;
}

// null, wenn sich der Tag nicht rechnen laesst: ein Arbeitstag ohne
// gueltige Zeiten wuerde sonst still ein volles Soll abziehen.
function normalizeDay(raw, defaultTarget, stats) {
  if (!isObj(raw)) return null;
  const inner = { dropped: 0 };
  const d = normalizeDayFields(raw, inner);
  if (typeKind(d.type) === "work" && !(d.start && d.end)) return null;
  if (d.start && d.end) d.breakMinutes = asMinutes(raw.breakMinutes, 0);
  d.targetMinutes = asMinutes(raw.targetMinutes, defaultTarget);
  d.createdAt = asMinutes(raw.createdAt, 0);
  d.updatedAt = asMinutes(raw.updatedAt, d.createdAt);
  if (stats) stats.dropped += inner.dropped;
  return d;
}

function normalizeDays(raw, defaultTarget, stats) {
  const out = {};
  if (raw === undefined || raw === null) return out;
  if (!isObj(raw)) {
    if (stats) stats.dropped++;
    return out;
  }
  Object.keys(raw).forEach((date) => {
    const d = isDateKey(date) ? normalizeDay(raw[date], defaultTarget, stats) : null;
    if (d) out[date] = d;
    else if (stats) stats.dropped++;
  });
  return out;
}

function normalizeWeeks(raw, stats) {
  const out = {};
  if (!isObj(raw)) return out;
  Object.keys(raw).forEach((k) => {
    const note = isObj(raw[k]) ? raw[k].note : undefined;
    if (/^\d{4}-W\d{2}$/.test(k) && typeof note === "string") {
      if (note) out[k] = { note };
    } else if (stats) stats.dropped++;
  });
  return out;
}

function normalizeVacation(raw, stats) {
  const out = {};
  if (!isObj(raw)) return out;
  Object.keys(raw).forEach((y) => {
    if (/^\d{4}$/.test(y) && isObj(raw[y])) {
      out[y] = {
        entitlementDays: Math.max(0, asNum(raw[y].entitlementDays, 30)),
        carryOverDays: asNum(raw[y].carryOverDays, 0),
        adjustmentDays: asNum(raw[y].adjustmentDays, 0),
      };
    } else if (stats) stats.dropped++;
  });
  return out;
}

function normalizeToday(raw) {
  if (!isObj(raw) || !isDateKey(raw.date)) return null;
  const d = normalizeDayFields(raw);
  const run = raw.runningTask;
  let runningTask = null;
  if (isObj(run) && Number.isFinite(run.startedAt)) {
    runningTask = {
      text: asStr(run.text),
      category: asStr(run.category),
      project: asStr(run.project),
      startedAt: run.startedAt,
    };
  }
  return {
    date: raw.date,
    ...d,
    start: d.start || "",
    targetMinutes: asMinutes(raw.targetMinutes, null),
    breakMinutes: asMinutes(raw.breakMinutes, null),
    tasks: d.tasks || [],
    lessons: d.lessons || [],
    runningTask,
  };
}

// Einziger Weg, auf dem fremde Daten (Speicher, Import) ins Programm kommen.
function normalizeData(raw) {
  const r = isObj(raw) ? raw : {};
  const stats = { dropped: 0 };
  const settings = normalizeSettings(r.settings);
  return {
    data: {
      settings,
      vacation: normalizeVacation(r.vacation, stats),
      days: normalizeDays(r.days, settings.defaults.targetMinutes, stats),
      weeks: normalizeWeeks(r.weeks, stats),
      today: normalizeToday(r.today),
    },
    dropped: stats.dropped,
  };
}

// ─── Rechnen (nichts davon wird gespeichert) ──────────────
function hasTimes(day) {
  return !!(day.start && day.end);
}

// Anwesenheit abzueglich Pause; 0, wenn der Tag keine Zeiten hat.
function workedMinutes(day) {
  return hasTimes(day) ? spanMinutes(day.start, day.end, day.breakMinutes) : 0;
}

// Angerechnete Zeit. adjustment gibt es im Formular nur fuer Arbeitstage;
// an anderen Tagen steht dort hoechstens ein aus v2 uebernommener Saldo.
function creditedMinutes(day) {
  const adj = day.adjustment ? day.adjustment.minutes : 0;
  if (typeKind(day.type) === "work") return workedMinutes(day) + adj;
  if (day.type === "vacation")
    return Math.round(day.targetMinutes * day.fraction) + workedMinutes(day) + adj;
  return day.targetMinutes + adj;
}

function dayDelta(day) {
  return creditedMinutes(day) - day.targetMinutes;
}

// Anzeige "Gearbeitet": echte Zeiten, wo es welche gibt, sonst das
// angerechnete Soll (Urlaub, Krank & Co.).
function shownMinutes(day) {
  if (!hasTimes(day)) return creditedMinutes(day);
  return (
    workedMinutes(day) +
    (day.type === "vacation" ? Math.round(day.targetMinutes * day.fraction) : 0)
  );
}

function computeZk(days, settings) {
  return Object.keys(days).reduce(
    (sum, date) => sum + dayDelta(days[date]),
    settings.balance.initialMinutes,
  );
}

// Tage als Liste, neueste zuerst.
function dayList(days) {
  return Object.keys(days)
    .sort()
    .reverse()
    .map((date) => ({ date, ...days[date] }));
}

// Jahr ohne Eintrag: Anspruch vom letzten bekannten Jahr davor.
function vacationEntry(vacation, year) {
  const y = String(year);
  if (vacation[y]) return vacation[y];
  const prev = Object.keys(vacation)
    .filter((k) => k < y)
    .sort()
    .pop();
  return {
    entitlementDays: prev ? vacation[prev].entitlementDays : 30,
    carryOverDays: 0,
    adjustmentDays: 0,
  };
}

function vacationTaken(days, year) {
  return Object.keys(days).reduce(
    (sum, date) =>
      date.startsWith(String(year) + "-") && days[date].type === "vacation"
        ? sum + days[date].fraction
        : sum,
    0,
  );
}

function vacationRemaining(vacation, days, year) {
  const v = vacationEntry(vacation, year);
  return (
    v.entitlementDays + v.carryOverDays + v.adjustmentDays - vacationTaken(days, year)
  );
}

// ─── Laufender Tag (cp3_today) ────────────────────────────
// Der Formularstand des aktuellen Tages samt Taetigkeiten und laufender
// Stoppuhr. Liegt im Speicher statt nur im DOM, damit das Popup der
// Erweiterung und die App denselben Stand sehen und ein Reload nichts
// verliert. Wird beim Erfassen des Tages entfernt.
function loadToday() {
  return normalizeToday(LS.get(KEYS.today, null));
}

function saveToday(t) {
  if (t) LS.set(KEYS.today, t);
  else LS.remove(KEYS.today);
}

// Laufende Taetigkeit abschliessen (angefangene Minuten gerundet, min. 1).
function finishTask(running, now = Date.now(), people = []) {
  return normalizeTask({
    minutes: Math.max(1, Math.round((now - running.startedAt) / 60000)),
    category: running.category,
    project: running.project,
    text: running.text.trim() || "Tätigkeit",
    with: people,
  });
}

// Laufzeit einer Taetigkeit fuer die Anzeige: mm:ss, ab einer Stunde h:mm h.
function fmtTaskElapsed(start, now = Date.now()) {
  const diff = Math.max(0, Math.floor((now - start) / 1000));
  if (diff >= 3600) {
    return `${Math.floor(diff / 3600)}:${pad(Math.floor((diff % 3600) / 60))}h`;
  }
  return `${pad(Math.floor(diff / 60))}:${pad(diff % 60)}`;
}

// Geplanter Beginn und geplantes Ende eines Tages als Date-Objekte.
function plannedShift(date, start, targetMinutes, breakMinutes) {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, m] = start.split(":").map(Number);
  const from = new Date(y, mo - 1, d, h, m, 0);
  const to = new Date(from.getTime() + (targetMinutes + breakMinutes) * 60000);
  return { start: from, end: to };
}

// Tag eintragen; ein vorhandener Eintrag desselben Datums wird ersetzt.
// Die Pruefungen (Ende vor Ankunft, doppelter Tag) macht der Aufrufer —
// App und Popup fragen anders nach. null, wenn der Tag nicht gueltig ist.
function putDay(days, date, fields, defaultTarget, now = Date.now()) {
  const day = normalizeDay(
    { ...fields, createdAt: days[date]?.createdAt || now, updatedAt: now },
    defaultTarget,
  );
  return day && isDateKey(date) ? { ...days, [date]: day } : null;
}

// ─── Migration v2 → v3 ────────────────────────────────────
const V2_TYPES = new Map(WORK_TYPES.map((t) => [t.v2, t.value]));
const V2_CANNED_NOTES = new Set(
  WORK_TYPES.filter((t) => t.note).map((t) => `${t.emoji} ${t.note}`),
);
// Nur das Format, das die App selbst geschrieben hat. Von Hand getippte
// Varianten ("[3 H]", "[rest]") bleiben in der Notiz stehen.
const V2_TASK_LINE = /^- \[(?:(\d+):(\d{2}) h|(\d+) Min)\] (.*\S)\s*$/;

function splitV2Note(note, project) {
  const tasks = [];
  const rest = [];
  asStr(note)
    .split(/\r?\n/)
    .forEach((line) => {
      const m = V2_TASK_LINE.exec(line);
      if (!m) {
        rest.push(line);
        return;
      }
      tasks.push(
        normalizeTask({
          minutes: m[3] !== undefined ? +m[3] : +m[1] * 60 + +m[2],
          project,
          text: m[4],
        }),
      );
    });
  return { tasks, note: rest.join("\n").trim() };
}

function v2Date(l) {
  if (isDateKey(l.isoDate)) return l.isoDate;
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(asStr(l.date).trim());
  const iso = m ? `${m[3]}-${pad(m[2])}-${pad(m[1])}` : "";
  return isDateKey(iso) ? iso : null;
}

// Wie v2 gelesen hat: alles Unlesbare ist 00:00.
function v2Time(v) {
  const m = toMins(v) % 1440;
  return m > 0 ? pad(Math.floor(m / 60)) + ":" + pad(m % 60) : "00:00";
}

// Tagessaldo, der in v3 gelten soll. Schultage zaehlen voll: ein Minus aus
// v2 entfaellt. Alles andere bleibt, wie es war.
function v2Delta(l) {
  const delta = asNum(l.delta, 0);
  const school = typeKind(V2_TYPES.get(l.type) || "") === "school";
  return school && delta < 0 ? 0 : delta;
}

function v2Day(l, defaultTarget) {
  const type = V2_TYPES.get(l.type) || asStr(l.type).trim() || DEFAULT_TYPE;
  const kind = typeKind(type);
  const project = asStr(l.project).trim();
  const start = v2Time(l.arr);
  const end = v2Time(l.end);
  const breakMinutes = Math.max(0, parseInt(l.pause, 10) || 0);
  const delta = Math.round(v2Delta(l));
  const rawNote = asStr(l.note);
  const canned = V2_CANNED_NOTES.has(rawNote.trim());
  // Schul- und Abwesenheitstage haben keine Taetigkeiten.
  const split =
    kind === "work"
      ? splitV2Note(rawNote, project)
      : { tasks: [], note: rawNote };
  const day = {
    type,
    start,
    end,
    breakMinutes,
    tasks: split.tasks,
    note: canned ? "" : split.note,
    project: split.tasks.length ? "" : project,
    createdAt: asNum(l.ts, 0),
    updatedAt: asNum(l.ts, 0),
  };
  if (kind === "work") {
    day.targetMinutes = Math.max(0, spanMinutes(start, end, breakMinutes) - delta);
  } else {
    day.targetMinutes = defaultTarget;
    if (type === "vacation") {
      // Die Zeiten waren nur vorbelegt und wuerden als Arbeit zaehlen.
      // Wurden sie geaendert, bleiben sie als Notiz erhalten.
      delete day.start;
      delete day.end;
      if (delta)
        day.note = appendLine(
          day.note,
          `Zeiten: ${start}–${end}, Pause ${breakMinutes} Min`,
        );
    }
  }
  // Was die neue Rechenart nicht abbildet (z. B. ein Arzttermin mit
  // Minus), bleibt als sichtbarer Korrekturposten stehen.
  const out = normalizeDay(day, defaultTarget);
  const diff = delta - dayDelta(out);
  if (diff) addV2Delta(out, diff);
  return out;
}

function addV2Delta(day, minutes) {
  const sum = (day.adjustment ? day.adjustment.minutes : 0) + minutes;
  if (sum) day.adjustment = { minutes: sum, reason: "Saldo aus v2 übernommen" };
  else delete day.adjustment;
}

function appendLine(note, line) {
  return note ? note + "\n" + line : line;
}

function v2Settings(cfg) {
  const c = isObj(cfg) ? cfg : {};
  return normalizeSettings({
    defaults: {
      start: c.arrival,
      targetMinutes: (asNum(c.soll, 0) || 8) * 60,
      breakMinutes: asNum(c.pause, 0) || 30,
    },
    balance: { initialMinutes: parseInt(c.initialZk, 10) || 0 },
    profile: {
      name: c.azubiName,
      trainer: c.ausbilderName,
      occupation: c.ausbildungsberuf,
      company: c.betrieb,
      department: c.abteilung,
    },
    berichtsheft: { enabled: !!c.berichtsheftMode },
    projects: c.projects,
    audio: {
      enabled: !!c.audioEnabled,
      normal: c.audioNormal,
      notify: c.audioNotify,
      overtime: c.audioOvertime,
    },
    autoStart: !!c.autoStartEnabled,
  });
}

function v2Today(t) {
  if (!isObj(t)) return null;
  const project = asStr(t.project).trim();
  const type = V2_TYPES.get(t.type) || asStr(t.type).trim() || DEFAULT_TYPE;
  const rawNote = asStr(t.note);
  const split =
    typeKind(type) === "work"
      ? splitV2Note(rawNote, project)
      : { tasks: [], note: rawNote };
  const soll = asNum(t.soll, null);
  return normalizeToday({
    date: t.date,
    type,
    start: t.arr,
    targetMinutes: soll === null ? null : soll * 60,
    breakMinutes: t.pause,
    tasks: split.tasks,
    note: V2_CANNED_NOTES.has(rawNote.trim()) ? "" : split.note,
    project: split.tasks.length ? "" : project,
    runningTask:
      isObj(t.task) && Number.isFinite(t.task.start)
        ? { text: asStr(t.task.name), project, startedAt: t.task.start }
        : null,
  });
}

// src: { logs, cfg, urlaub, weekly, today }. Wirft, wenn sich auch nur ein
// Tagessaldo ungewollt aendern wuerde — dann bleibt v2 unangetastet.
// schoolCredit: Minuten, die Schultagen gutgeschrieben wurden.
function migrateV2(src, now = new Date()) {
  if (!Array.isArray(src.logs)) throw new Error("v2-Einträge sind nicht lesbar");
  const settings = v2Settings(src.cfg);
  const target = settings.defaults.targetMinutes;
  const year = now.getFullYear();
  const days = {};
  const deltas = {};
  let dropped = 0;
  let v2Balance = settings.balance.initialMinutes;
  let schoolCredit = 0;

  // Aeltester zuerst: bei doppeltem Datum gewinnt der neueste Eintrag.
  const logs = src.logs.filter(isObj);
  dropped += src.logs.length - logs.length;
  logs.sort((a, b) => asNum(a.ts, 0) - asNum(b.ts, 0));
  logs.forEach((l) => {
    v2Balance += v2Delta(l);
    schoolCredit += v2Delta(l) - asNum(l.delta, 0);
    const date = v2Date(l);
    if (!date) {
      dropped++;
      return;
    }
    const day = v2Day(l, target);
    const old = days[date];
    if (old) {
      // v2 hat beide gezaehlt. Saldo, Taetigkeiten und Notiz des
      // aelteren Eintrags gehen im neueren auf.
      addV2Delta(day, dayDelta(old));
      if (old.tasks && old.tasks.length)
        day.tasks = [...old.tasks, ...(day.tasks || [])];
      const label = hasTimes(old) ? ` (${old.start}–${old.end})` : "";
      day.note = appendLine(
        day.note,
        `Weiterer Eintrag${label}` + (old.note ? `: ${old.note}` : ""),
      );
    }
    deltas[date] = (deltas[date] || 0) + Math.round(v2Delta(l));
    days[date] = day;
  });

  Object.keys(days).forEach((date) => {
    if (dayDelta(days[date]) !== deltas[date])
      throw new Error(`Saldo vom ${date} lässt sich nicht übernehmen`);
  });

  // Rundung krummer Soll-Zeiten (7,33 h) und Eintraege ohne Datum.
  settings.balance.initialMinutes +=
    Math.round(v2Balance) - computeZk(days, settings);

  const weeks = {};
  if (isObj(src.weekly))
    Object.keys(src.weekly).forEach((k) => (weeks[k] = { note: src.weekly[k] }));

  const entitlementDays = Math.max(
    0,
    asNum(isObj(src.cfg) ? src.cfg.urlaubTotal : null, 30),
  );
  const vacation = {
    [year]: {
      entitlementDays,
      carryOverDays: 0,
      adjustmentDays:
        asNum(src.urlaub, 30) - (entitlementDays - vacationTaken(days, year)),
    },
  };

  return {
    data: {
      settings,
      vacation,
      days,
      weeks: normalizeWeeks(weeks),
      today: v2Today(src.today),
    },
    dropped,
    schoolCredit: Math.round(schoolCredit),
  };
}

// Hinweis fuer App und Popup; leer, wenn sich am Saldo nichts geaendert hat.
function schoolCreditText(minutes) {
  return minutes ? ` Zeitkonto ${fmtDelta(minutes)}: Schultage zählen jetzt voll.` : "";
}

// ─── Speicher oeffnen ─────────────────────────────────────
const SECTIONS = ["settings", "vacation", "days", "weeks", "today"];

function rawItem(k) {
  try {
    return localStorage.getItem(k);
  } catch (e) {
    return null;
  }
}

function readV2() {
  const raw = rawItem("cp2_logs");
  let logs = [];
  if (raw !== null) {
    try {
      logs = JSON.parse(raw);
    } catch (e) {
      logs = null; // migrateV2 bricht damit ab
    }
  }
  return {
    logs,
    cfg: LS.get("cp2_cfg", {}),
    urlaub: LS.get("cp2_urlaub", 30),
    weekly: LS.get("cp2_weekly", {}),
    today: LS.get("cp2_today", null),
  };
}

// Stellt sicher, dass cp3_* vorhanden ist. App und Popup rufen das als
// Erstes auf — wer zuerst offen ist, migriert.
// { locked } gesetzt: nichts schreiben, die alten Daten sind unveraendert.
function openStore(now = new Date()) {
  const meta = LS.get(KEYS.meta, null);
  if (isObj(meta) && asNum(meta.schemaVersion, 0) > SCHEMA_VERSION)
    return {
      locked: "Die Daten stammen aus einer neueren Version von ClockOut Pro.",
    };
  if (isObj(meta) && meta.schemaVersion === SCHEMA_VERSION) return {};

  const writeMeta = (migratedFrom) =>
    LS.set(KEYS.meta, {
      schemaVersion: SCHEMA_VERSION,
      migratedFrom,
      migratedAt: migratedFrom ? now.getTime() : null,
    });

  // cp3_days wird bei der Migration zuletzt geschrieben: Ist es da, ist
  // der Rest es auch, und nur cp3_meta fehlt.
  if (
    rawItem(KEYS.days) !== null ||
    !V2_KEYS.some((k) => rawItem(k) !== null)
  ) {
    writeMeta(null);
    return {};
  }

  try {
    const { data, dropped, schoolCredit } = migrateV2(readV2(), now);
    const lastOpened = LS.get("cp2_last_opened", "");
    const ok =
      LS.set(KEYS.settings, data.settings) &&
      LS.set(KEYS.vacation, data.vacation) &&
      LS.set(KEYS.weeks, data.weeks) &&
      (!data.today || LS.set(KEYS.today, data.today)) &&
      (!lastOpened || LS.set(KEYS.lastOpened, lastOpened)) &&
      LS.set(KEYS.days, data.days) &&
      writeMeta(2);
    if (!ok) throw new Error("Der Browser-Speicher ist voll");
    return { migrated: Object.keys(data.days).length, dropped, schoolCredit };
  } catch (e) {
    console.error("Migration v2 → v3 fehlgeschlagen:", e);
    Object.values(KEYS).forEach((k) => LS.remove(k));
    return { locked: `Umstellung auf v3 nicht möglich: ${e.message}.` };
  }
}

// Alle Bereiche laden. Musste etwas verworfen werden, liegen die
// Rohdaten in cp3_rescue, bevor der naechste Schreibvorgang sie ersetzt.
function loadStore() {
  const raw = {};
  const texts = {};
  let broken = 0;
  SECTIONS.forEach((name) => {
    const text = rawItem(KEYS[name]);
    if (text === null) return;
    texts[name] = text;
    try {
      raw[name] = JSON.parse(text);
    } catch (e) {
      console.warn(`Speicher "${KEYS[name]}" ist beschädigt:`, e);
      broken++;
    }
  });
  const { data, dropped } = normalizeData(raw);
  if (dropped + broken) LS.set(KEYS.rescue, { at: Date.now(), ...texts });
  return { data, dropped: dropped + broken };
}
