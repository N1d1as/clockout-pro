// ClockOut Pro — Popup und Seitenleiste der Firefox-Erweiterung (dieselbe
// Seite; manifest.json: action.default_popup und sidebar_action.default_panel).
// Liest und schreibt denselben localStorage wie die App-Seite (gleicher
// Ursprung moz-extension://…). Alles Gemeinsame steht in core.js; die
// App bekommt Aenderungen hier ueber das "storage"-Event mit.
"use strict";

const $ = (id) => document.getElementById(id);
// Migriert beim ersten Start v2 → v3, falls die App noch nicht offen war.
const STORE = openStore();
const LOCKED = STORE.locked || "";
// Legt eine Sicherung an, falls beim Lesen etwas verworfen wird.
if (!LOCKED) loadStore();
// In der Seitenleiste bleibt die Seite offen: kein window.close(), volle Breite.
const IN_SIDEBAR =
  new URLSearchParams(location.search).get("view") === "sidebar" ||
  browser.extension.getViews({ type: "sidebar" }).includes(window);
// Firefox fuer Android kennt weder Seitenleiste noch windows-API und zeigt
// das Popup bildschirmfuellend an.
const HAS_SIDEBAR = typeof browser.sidebarAction !== "undefined";
const HAS_WINDOWS = typeof browser.windows !== "undefined";
document.documentElement.classList.toggle("fluid", IN_SIDEBAR || !HAS_SIDEBAR);

// render() laeuft im Sekundentakt: nur neu pruefen, wenn sich der
// gespeicherte Text geaendert hat.
function cached(key, parse) {
  let text;
  let value;
  return () => {
    const now = rawItem(key);
    if (value === undefined || now !== text) {
      text = now;
      value = parse(LS.get(key, null));
    }
    return value;
  };
}
const readSettings = cached(KEYS.settings, normalizeSettings);
const readDays = cached(KEYS.days, (raw) =>
  normalizeDays(raw, readSettings().defaults.targetMinutes),
);

const sollOf = (t, s) => t.targetMinutes ?? s.defaults.targetMinutes;
const pauseOf = (t, s) => t.breakMinutes ?? s.defaults.breakMinutes;

// Der Tag, auf dem gerade gestempelt ist: heute — oder eine Nachtschicht
// von gestern, deren Ankunftszeit heute noch nicht wieder erreicht ist.
function openDay(now = new Date()) {
  const t = loadToday();
  if (!t || !t.start) return null;
  if (t.date === isoDate(now)) return t;
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (
    t.date === isoDate(y) &&
    toMins(hhmm(now)) < toMins(t.start) &&
    !readDays()[t.date]
  )
    return t;
  return null;
}

// ─── Meldungen ────────────────────────────────────────────
let msgTimer;
function msg(text, type = "ok") {
  const el = $("msg");
  el.textContent = text;
  el.className = "msg " + type;
  clearTimeout(msgTimer);
  msgTimer = setTimeout(() => (el.textContent = ""), 5000);
}

// ─── Anzeige ──────────────────────────────────────────────
function fmtClock(ms) {
  return (
    pad(Math.floor(ms / 3600000)) +
    ":" +
    pad(Math.floor((ms % 3600000) / 60000)) +
    ":" +
    pad(Math.floor((ms % 60000) / 1000))
  );
}

function render() {
  const now = new Date();
  const s = readSettings();
  const days = readDays();
  const t = LOCKED ? null : openDay(now);

  $("date").textContent = now.toLocaleDateString("de-DE", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

  const cd = $("countdown");
  const bar = $("bar");
  cd.hidden = $("track").hidden = !t;
  $("kommenBtn").hidden = !!t || !!LOCKED;
  $("gehenBtn").hidden = !t;
  if (!t) $("confirmRow").hidden = true;

  if (t) {
    const pause = pauseOf(t, s);
    const { start, end } = plannedShift(t.date, t.start, sollOf(t, s), pause);
    const total = end - start;
    const diff = end - now;
    const pct =
      total > 0 ? Math.max(0, Math.min(100, ((now - start) / total) * 100)) : 0;
    const isOver = diff < 0;
    const state = pct >= 100 ? (isOver ? " overtime" : " done") : "";

    $("statusLabel").textContent = isOver ? "Überstunden" : "Verbleibend";
    cd.textContent = isOver ? "+" + fmtClock(-diff) : fmtClock(Math.max(0, diff));
    cd.className = "countdown" + state;
    bar.style.width = pct.toFixed(1) + "%";
    bar.className = "bar" + state;
    $("meta").textContent =
      `Kommen ${t.start} · Feierabend ${hhmm(end)} · Pause ${pause} Min`;
  } else if (LOCKED) {
    $("statusLabel").textContent = "Schreibgeschützt";
    $("meta").textContent = LOCKED;
  } else {
    const done = days[isoDate(now)];
    if (done) {
      $("statusLabel").textContent = "Heute erfasst";
      $("meta").textContent = [
        hasTimes(done)
          ? `${done.start}–${done.end}`
          : WORK_TYPE_MAP.get(done.type)?.label || done.type,
        fmtHours(shownMinutes(done)),
        fmtDelta(dayDelta(done)),
      ].join(" · ");
    } else {
      $("statusLabel").textContent = "Noch nicht eingestempelt";
      $("meta").textContent = "";
    }
  }

  // Taetigkeit
  const input = $("taskName");
  const btn = $("taskBtn");
  input.disabled = btn.disabled = !t;
  if (t && t.runningTask) {
    if (document.activeElement !== input) input.value = t.runningTask.text;
    btn.textContent = "⏹ Stopp";
    btn.className = "btn-sm danger";
    $("taskTime").textContent = fmtTaskElapsed(t.runningTask.startedAt, now.getTime());
    $("taskHint").textContent = "Läuft — Stopp trägt sie als Tätigkeit ein.";
  } else {
    btn.textContent = "▶ Start";
    btn.className = "btn-sm accent";
    $("taskTime").textContent = "00:00";
    $("taskHint").textContent = t ? "" : "Erst kommen, dann Tätigkeit starten.";
  }

  const zk = computeZk(days, s);
  const saldo = $("saldo");
  saldo.textContent = LOCKED ? "—" : fmtDelta(zk);
  saldo.className = zk >= 0 ? "pos" : "neg";
}

// ─── Aktionen ─────────────────────────────────────────────
function kommen() {
  if (LOCKED) return;
  const now = new Date();
  const today = isoDate(now);
  const { defaults } = readSettings();
  const prev = loadToday();
  // Notiz o. Ae., die schon in der App fuer heute steht, bleibt erhalten.
  const base =
    prev && prev.date === today
      ? prev
      : {
          date: today,
          type: DEFAULT_TYPE,
          targetMinutes: defaults.targetMinutes,
          breakMinutes: defaults.breakMinutes,
          tasks: [],
          note: "",
          privateNote: "",
          runningTask: null,
        };
  saveToday({ ...base, start: hhmm(now) });
  msg(`Gekommen um ${hhmm(now)} ✓`);
  render();
}

function gehen(overwrite = false) {
  const now = new Date();
  const t = openDay(now);
  if (!t) return;
  const s = readSettings();
  const end = hhmm(now);
  const pause = pauseOf(t, s);

  // Ankunft heute, aber Ende davor: die Ankunft liegt in der Zukunft.
  if (t.date === isoDate(now) && isOvernight(t.start, end)) {
    msg(`Die Ankunft (${t.start}) liegt in der Zukunft. Bitte in der App korrigieren.`, "err");
    return;
  }
  if (spanMinutes(t.start, end, pause) <= 0) {
    msg("Die Pause ist länger als die erfasste Anwesenheit.", "warn");
    return;
  }

  const days = readDays();
  if (!overwrite && days[t.date]) {
    $("confirmRow").hidden = false;
    $("overwriteBtn").focus();
    return;
  }
  $("confirmRow").hidden = true;

  // Laeuft noch eine Taetigkeit, gehoert ihre Zeit zu diesem Tag.
  const tasks = t.runningTask
    ? [...t.tasks, finishTask(t.runningTask, now.getTime())]
    : t.tasks;

  const next = putDay(
    days,
    t.date,
    {
      ...t,
      end,
      breakMinutes: pause,
      targetMinutes: sollOf(t, s),
      tasks,
      note: t.note.trim(),
      privateNote: t.privateNote.trim(),
    },
    s.defaults.targetMinutes,
  );
  if (!next || !LS.set(KEYS.days, next)) {
    msg("Der Tag konnte nicht gespeichert werden.", "err");
    return;
  }
  saveToday(null);

  $("taskName").value = "";
  msg(`Gegangen um ${end} · ${fmtDelta(dayDelta(next[t.date]))} ✓`);
  render();
}

function toggleTask() {
  const t = openDay();
  if (!t) return;
  const input = $("taskName");

  if (t.runningTask) {
    t.tasks.push(finishTask(t.runningTask));
    t.runningTask = null;
    saveToday(t);
    input.value = "";
    msg("Tätigkeit erfasst ✓");
  } else {
    const text = input.value.trim();
    if (!text) {
      msg("Bitte erst eine Tätigkeit eingeben", "warn");
      input.focus();
      return;
    }
    t.runningTask = { text, category: "", project: "", startedAt: Date.now() };
    saveToday(t);
    input.blur();
  }
  render();
}

// Vorhandenen App-Tab nach vorne holen statt einen zweiten zu oeffnen —
// zwei Instanzen halten je eigenen Zustand im Speicher.
// getViews() statt tabs.query({url}): so braucht die Erweiterung keine
// "tabs"-Berechtigung.
async function openApp() {
  const view = browser.extension
    .getViews({ type: "tab" })
    .find((v) => v.location.pathname === "/app.html");
  const tab = view ? await view.browser.tabs.getCurrent() : null;
  if (tab) {
    await browser.tabs.update(tab.id, { active: true });
    if (HAS_WINDOWS)
      await browser.windows.update(tab.windowId, { focused: true });
  } else {
    await browser.tabs.create({ url: browser.runtime.getURL("app.html") });
  }
  if (!IN_SIDEBAR) window.close();
}

// open() nur direkt im Klick-Handler — nach einem await zaehlt es nicht
// mehr als Nutzeraktion und Firefox lehnt ab.
function openSidebar() {
  browser.sidebarAction.open();
  window.close();
}

// ─── Init ─────────────────────────────────────────────────
$("kommenBtn").addEventListener("click", kommen);
$("gehenBtn").addEventListener("click", () => gehen(false));
$("overwriteBtn").addEventListener("click", () => gehen(true));
$("cancelBtn").addEventListener("click", () => ($("confirmRow").hidden = true));
$("taskBtn").addEventListener("click", toggleTask);
$("taskName").addEventListener("keydown", (e) => {
  if (e.key === "Enter") toggleTask();
});
$("openBtn").addEventListener("click", openApp);
$("sidebarBtn").hidden = IN_SIDEBAR || !HAS_SIDEBAR;
$("sidebarBtn").addEventListener("click", openSidebar);
// Aenderungen aus einem offenen App-Tab sofort uebernehmen.
window.addEventListener("storage", render);

render();
setInterval(render, 1000);
if (STORE.schoolCredit) msg(schoolCreditText(STORE.schoolCredit).trim());
$(openDay() && !LOCKED ? "gehenBtn" : "kommenBtn").focus();
