//  ═══════════════════════════════════════════════════════
//  ClockOut Pro — Production JS
//  ═══════════════════════════════════════════════════════

// Einzige Stelle, an der die Version steht. Header-Badge und
// JSON-Export lesen sie hier aus.
const APP_VERSION = "3.0.1";

// Storage (LS), Zeit-Utilities, Datenschema v3 (Normalisierung, Migration,
// Tagestypen, Saldo) und der laufende Tag stehen in core.js, damit das
// Popup der Firefox-Erweiterung sie mitbenutzen kann.

// ─── App State ────────────────────────────────────────────
// Migriert beim ersten Start v2 → v3. Scheitert das, ist S.locked gesetzt:
// die App schreibt dann nichts, die alten Daten bleiben unveraendert.
const STORE = openStore();
const LOADED = STORE.locked ? normalizeData(null) : loadStore();
const S = {
  locked: STORE.locked || "",
  settings: LOADED.data.settings,
  days: LOADED.data.days,
  weeks: LOADED.data.weeks,
  vacation: LOADED.data.vacation,
  zk: 0, // immer berechnet, nie gespeichert
};

// ─── Audio Manager ───────────────────────────────
let ytPlayer = null;
let ytReady = false;
let currentYtLoop = false;
let ytLoadPromise = null;
let ytRequestId = 0;

// Die YouTube-API wird erst geladen, wenn tatsaechlich ein YouTube-Link
// abgespielt werden soll. Solange kein YouTube-Sound konfiguriert ist,
// bleibt die App vollstaendig offline und kontaktiert keine Fremdserver.
// Die Marker-Zeilen braucht build.py: in der Firefox-Erweiterung ersetzt
// es den Block durch einen Stub — Add-ons duerfen keinen Fremdcode laden.
// {{YOUTUBE_API}}
function ensureYouTubeApi() {
  if (ytLoadPromise) return ytLoadPromise;

  ytLoadPromise = new Promise((resolve, reject) => {
    window.onYouTubeIframeAPIReady = function () {
      ytPlayer = new YT.Player("yt-player-container", {
        height: "0",
        width: "0",
        playerVars: { autoplay: 0, controls: 0 },
        events: {
          onReady: function () {
            ytReady = true;
            resolve(ytPlayer);
          },
          onStateChange: function (e) {
            if (e.data === 0 && currentYtLoop) ytPlayer.playVideo();
          },
        },
      });
    };

    const tag = document.createElement("script");
    tag.src = "https://www.youtube.com/iframe_api";
    tag.onerror = () => {
      ytLoadPromise = null;
      reject(new Error("YouTube-API nicht erreichbar"));
    };
    document.head.appendChild(tag);
  });

  return ytLoadPromise;
}
// {{/YOUTUBE_API}}

const AudioController = {
  currentStage: null,
  audioNode: new Audio(),
  playUrl: function (url, loop) {
    this.stop();
    if (!url) return;
    // Video-IDs sind immer 11 Zeichen. Die alte Variante ([^&]+) schluckte
    // bei "youtu.be/ID?t=5" den Zeitstempel mit in die ID.
    const ytMatch = url.match(
      /(?:[?&]v=|youtu\.be\/|\/embed\/|\/shorts\/)([A-Za-z0-9_-]{11})/,
    );
    if (ytMatch) {
      currentYtLoop = loop;
      const reqId = ++ytRequestId;
      ensureYouTubeApi()
        .then((player) => {
          // Zwischenzeitlich gestoppt oder anderer Sound angefordert?
          if (reqId !== ytRequestId) return;
          player.loadVideoById({ videoId: ytMatch[1] });
        })
        .catch((e) => console.warn("YouTube-Sound nicht verfuegbar:", e));
    } else {
      this.audioNode.src = url;
      this.audioNode.loop = loop;
      this.audioNode
        .play()
        .catch((e) => console.log("Audio Autoplay blockiert:", e));
    }
  },
  stop: function () {
    this.audioNode.pause();
    this.audioNode.currentTime = 0;
    ytRequestId++;
    if (ytReady && ytPlayer && ytPlayer.stopVideo) {
      try {
        ytPlayer.stopVideo();
      } catch (e) {
        console.warn("YouTube stopVideo failed:", e);
      }
    }
  },
  trigger: function (stage) {
    if (!S.settings.audio.enabled) {
      this.stop();
      this.currentStage = null;
      return;
    }
    if (this.currentStage === stage) return;

    if (stage === "normal") {
      this.playUrl(S.settings.audio.normal, true);
    } else if (stage === "overtime") {
      if (this.currentStage === "normal" && S.settings.audio.notify) {
        this.playUrl(S.settings.audio.notify, false);
        setTimeout(() => {
          if (this.currentStage === "overtime")
            this.playUrl(S.settings.audio.overtime, true);
        }, 6000);
      } else {
        this.playUrl(S.settings.audio.overtime, true);
      }
    } else if (stage === "stopped") {
      this.stop();
    }
    this.currentStage = stage;
  },
};

// ─── Core Logic ───────────────────────────────────────────
const PERSISTED = ["settings", "vacation", "weeks", "days"];

// Ohne Argument alles, sonst nur die genannten Bereiche. false, wenn
// etwas nicht geschrieben werden konnte.
function persist(...names) {
  if (isLocked()) return false;
  return (names.length ? names : PERSISTED)
    .map((name) => LS.set(KEYS[name], S[name]))
    .every(Boolean);
}

function isLocked() {
  if (!S.locked) return false;
  showToast("Schreibgeschützt: " + S.locked, "err");
  return true;
}

function recalcZk() {
  S.zk = computeZk(S.days, S.settings);
}

function fmtDate(iso) {
  return new Date(iso + "T00:00:00").toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function fmtDays(n) {
  return n.toLocaleString("de-DE", { maximumFractionDigits: 2 });
}

function updateFavicon(pct, isOver) {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, 32, 32);

    const colorTrack = "rgba(255, 255, 255, 0.2)";
    const colorAccent = "#4f8ef7";
    const colorDone = "#3ecf8e";
    const colorOver = "#f0a045";
    let fillColor = pct >= 100 ? colorDone : colorAccent;
    if (isOver) fillColor = colorOver;

    const centerX = 16,
      centerY = 16,
      radius = 14;
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, 0, 2 * Math.PI);
    ctx.fillStyle = colorTrack;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(centerX, centerY);
    const startAngle = -0.5 * Math.PI;
    const endAngle = startAngle + (Math.min(pct, 100) / 100) * 2 * Math.PI;
    ctx.arc(centerX, centerY, radius, startAngle, endAngle);
    ctx.fillStyle = fillColor;
    ctx.fill();

    let link = document.querySelector("link[rel~='icon']");
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.href = canvas.toDataURL("image/png");
  } catch (err) {
    console.warn("Favicon update failed:", err);
  }
}

// ─── Tagesformular ────────────────────────────────────────
// tasks/lessons sind die Wahrheit hinter den dynamischen Zeilen.
// running: laufende Taetigkeit — liegt in cp3_today, das Popup der
// Erweiterung kann sie starten und stoppen, die App zeigt sie nur an.
// runningDate: Datum, das als "laufender Tag" gesichert wird.
// editing: Datum eines gespeicherten Eintrags, der gerade bearbeitet wird.
// keep: dieser Eintrag, fuer Felder, die sein Typ im Formular ausblendet.
const F = {
  tasks: [],
  lessons: [],
  running: null,
  runningDate: isoDate(new Date()),
  editing: null,
  keep: null,
};

const $id = (id) => document.getElementById(id);
const val = (id) => $id(id).value;

// Welche Teile des Formulars der gewaehlte Typ braucht.
function formParts(type, fraction) {
  const kind = typeKind(type);
  if (kind === "work") return ["times", "tasks", "adjust"];
  if (kind === "school") return ["times", "lessons"];
  if (type !== "vacation") return [];
  return fraction === 0.5 ? ["fraction", "times", "tasks"] : ["fraction"];
}

function currentParts() {
  const parts = formParts(val("workType"), parseFloat(val("fraction")));
  if (F.keep?.adjustment && F.keep.type === val("workType")) parts.push("adjust");
  return parts;
}

function applyTypeToForm() {
  const parts = currentParts();
  document.querySelectorAll("[data-part]").forEach((el) => {
    el.hidden = !parts.includes(el.dataset.part);
  });
  $id("timerBlock").hidden = !parts.includes("times") || !!F.editing;
}

function isRunningDayForm() {
  return !F.editing && val("entryDate") === F.runningDate;
}

// Formularwerte als Tagesfelder. Ausgeblendete Teile kommen aus dem
// bearbeiteten Eintrag, solange der Typ derselbe bleibt.
function readForm() {
  const type = val("workType");
  const fraction = parseFloat(val("fraction")) === 0.5 ? 0.5 : 1;
  const parts = currentParts();
  const keep =
    F.keep &&
    F.keep.type === type &&
    (type !== "vacation" || F.keep.fraction === fraction)
      ? F.keep
      : {};
  const times = parts.includes("times")
    ? {
        start: val("arrival"),
        end: val("actualEnd"),
        breakMinutes: parseInt(val("pause"), 10) || 0,
      }
    : { start: keep.start, end: keep.end, breakMinutes: keep.breakMinutes };
  return {
    type,
    fraction,
    ...times,
    targetMinutes: sollMinutes(),
    tasks: parts.includes("tasks") ? F.tasks : keep.tasks,
    lessons: parts.includes("lessons") ? F.lessons : keep.lessons,
    adjustment: parts.includes("adjust")
      ? { minutes: parseInt(val("adjMinutes"), 10) || 0, reason: val("adjReason") }
      : null,
    project: F.keep?.project,
    note: val("note").trim(),
    privateNote: val("privateNote").trim(),
  };
}

function sollMinutes() {
  return Math.max(0, Math.round((parseFloat(val("soll")) || 0) * 60));
}

function setSoll(minutes) {
  $id("soll").value = Math.round((minutes / 60) * 100) / 100;
}

// Tagesfelder → Formular. Fehlende Werte fallen auf die Standards zurueck.
function fillForm(d) {
  const def = S.settings.defaults;
  $id("entryDate").value = d.date;
  $id("workType").value = WORK_TYPE_MAP.has(d.type) ? d.type : DEFAULT_TYPE;
  $id("fraction").value = d.fraction === 0.5 ? "0.5" : "1";
  $id("arrival").value = d.start || def.start;
  $id("pause").value = d.breakMinutes ?? def.breakMinutes;
  setSoll(d.targetMinutes ?? def.targetMinutes);
  const endEl = $id("actualEnd");
  delete endEl.dataset.modified;
  delete endEl.dataset.suggested;
  delete $id("pause").dataset.modified;
  if (d.end) {
    endEl.value = d.end;
    endEl.dataset.modified = "1";
  }
  $id("note").value = d.note || "";
  $id("privateNote").value = d.privateNote || "";
  $id("adjMinutes").value = d.adjustment ? d.adjustment.minutes : "";
  $id("adjReason").value = d.adjustment ? d.adjustment.reason : "";
  F.tasks = (d.tasks || []).map((t) => ({ ...t }));
  F.lessons = (d.lessons || []).map((l) => ({ ...l }));
  applyTypeToForm();
  renderTaskRows();
  renderLessonRows();
  computeTimer();
}

// Formular → cp3_today. Ein Nachtrag fuer einen anderen Tag (Datum
// umgestellt oder Eintrag in Bearbeitung) ist nicht "heute".
function saveTodayForm() {
  if (S.locked || F.editing) return;
  const today = isoDate(new Date());
  // App ueber Mitternacht offen und kein Tag laeuft: auf heute vorruecken.
  if (isRunningDayForm() && F.runningDate !== today && !loadToday()) {
    F.runningDate = today;
    $id("entryDate").value = today;
  }
  if (!isRunningDayForm()) return;

  const f = readForm();
  saveToday({
    date: F.runningDate,
    type: f.type,
    fraction: f.fraction,
    start: val("arrival"),
    end: $id("actualEnd").dataset.modified ? val("actualEnd") : "",
    breakMinutes: parseInt(val("pause"), 10) || 0,
    targetMinutes: f.targetMinutes,
    // Auch was der Typ gerade ausblendet: Umschalten darf nichts loeschen.
    tasks: F.tasks,
    lessons: F.lessons,
    adjustment: {
      minutes: parseInt(val("adjMinutes"), 10) || 0,
      reason: val("adjReason"),
    },
    note: val("note"),
    privateNote: val("privateNote"),
    runningTask: F.running,
  });
}

// cp3_today → Formular (beim Start und wenn das Popup etwas aendert).
function applyTodayState(t) {
  F.keep = null;
  F.runningDate = t.date;
  fillForm(t);
  if (t.runningTask) showTaskRunning(t.runningTask);
  else if (F.running) clearTaskEntry();
}

// Formular auf den laufenden Tag stellen, sonst auf ein leeres Heute.
function showToday() {
  const today = isoDate(new Date());
  F.editing = null;
  F.keep = null;
  $id("editBanner").hidden = true;
  $id("entryDate").disabled = false;
  $id("taskBtn").disabled = false;
  $id("saveBtn").textContent = "Arbeitstag abschließen & speichern";
  const t = loadToday();
  if (t && (t.date === today || t.date === F.runningDate)) {
    applyTodayState(t);
    return;
  }
  F.runningDate = today;
  clearTaskEntry();
  fillForm({ date: today });
}

// Tag wurde anderswo (im Popup) erfasst: nur die Inhalte leeren, die
// Zeiten bleiben wie nach logDay() stehen.
function resetTodayForm() {
  clearTaskEntry();
  F.keep = null;
  F.tasks = [];
  F.lessons = [];
  ["note", "privateNote", "adjMinutes", "adjReason"].forEach(
    (id) => ($id(id).value = ""),
  );
  delete $id("actualEnd").dataset.modified;
  delete $id("actualEnd").dataset.suggested;
  delete $id("pause").dataset.modified;
  renderTaskRows();
  renderLessonRows();
  applyTypeToForm();
  computeTimer();
}

// Gespeicherten Eintrag zum Bearbeiten laden. cp3_today bleibt unberuehrt.
function editDay(date) {
  const day = S.days[date];
  if (!day || isLocked()) return;
  saveTodayForm();
  clearTaskEntry();
  F.editing = date;
  F.keep = day;
  fillForm({ date, ...day });
  $id("entryDate").disabled = true;
  $id("taskBtn").disabled = true; // die Stoppuhr gehoert zum laufenden Tag
  $id("editBanner").hidden = false;
  $id("editLabel").textContent = `Eintrag vom ${fmtDate(date)} wird bearbeitet`;
  $id("saveBtn").textContent = "Änderungen speichern";
  if (!WORK_TYPE_MAP.has(day.type))
    showToast(`Unbekannter Typ „${day.type}“ — bitte neu wählen.`, "warn");
  switchTab("today");
  window.scrollTo({ top: 0 });
}

function cancelEdit() {
  showToday();
}

// Datum umgestellt: den passenden Stand holen, wenn es einen gibt.
function handleDateChange() {
  const date = val("entryDate");
  if (!isDateKey(date) || F.editing) return;
  const t = loadToday();
  if (t && t.date === date) {
    applyTodayState(t);
    return;
  }
  if (date === isoDate(new Date())) {
    F.runningDate = date;
    return;
  }
  if (
    S.days[date] &&
    confirm(`Für den ${fmtDate(date)} gibt es schon einen Eintrag. Zum Bearbeiten laden?`)
  )
    editDay(date);
}

// ─── Taetigkeiten ─────────────────────────────────────────
let taskTimerInt = null;

const splitList = (s) =>
  s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

function showTaskRunning(task) {
  F.running = { ...task };
  $id("taskName").value = task.text;
  fillCategorySelect($id("taskCategory"), task.category);
  $id("taskProject").value = task.project;
  const btn = $id("taskBtn");
  btn.textContent = "⏹ Stopp";
  btn.className = "btn-sm danger";
  clearInterval(taskTimerInt);
  const tick = () => {
    if (F.running) $id("taskTime").textContent = fmtTaskElapsed(F.running.startedAt);
  };
  tick();
  taskTimerInt = setInterval(tick, 1000);
}

// Eingabezeile leeren und Stoppuhr-Anzeige anhalten.
function clearTaskEntry() {
  clearInterval(taskTimerInt);
  taskTimerInt = null;
  F.running = null;
  const btn = $id("taskBtn");
  btn.textContent = "▶ Start";
  btn.className = "btn-sm accent";
  $id("taskTime").textContent = "00:00";
  ["taskName", "taskMinutes", "taskProject", "taskWith"].forEach(
    (id) => ($id(id).value = ""),
  );
  fillCategorySelect($id("taskCategory"), "");
}

function toggleTaskTimer() {
  if (isLocked()) return;
  const text = val("taskName").trim();
  if (F.running) {
    F.tasks.push(finishTask(F.running, Date.now(), splitList(val("taskWith"))));
    clearTaskEntry();
    renderTaskRows();
    saveTodayForm();
    showToast("Tätigkeit erfasst ✓", "ok");
    return;
  }
  if (!text) {
    showToast("Bitte erst eine Tätigkeit eingeben", "warn");
    return;
  }
  showTaskRunning({
    text,
    category: val("taskCategory"),
    project: val("taskProject").trim(),
    startedAt: Date.now(),
  });
  saveTodayForm();
}

// Taetigkeit ohne Stoppuhr eintragen; Minuten duerfen leer bleiben.
function addTask() {
  if (F.running) {
    showToast("Erst die laufende Tätigkeit stoppen", "warn");
    return;
  }
  const task = normalizeTask({
    text: val("taskName"),
    minutes: val("taskMinutes"),
    category: val("taskCategory"),
    project: val("taskProject"),
    with: splitList(val("taskWith")),
  });
  if (!task) {
    showToast("Bitte erst eine Tätigkeit eingeben", "warn");
    $id("taskName").focus();
    return;
  }
  F.tasks.push(task);
  clearTaskEntry();
  renderTaskRows();
  saveTodayForm();
  $id("taskName").focus();
}

function categoryLabel(id) {
  if (!id) return "";
  return S.settings.taskCategories.find((c) => c.id === id)?.label || id;
}

// Eine Kategorie, die nicht mehr in der Liste steht, bleibt waehlbar.
function categoryOptions(selected) {
  const cats = S.settings.taskCategories.slice();
  if (selected && !cats.some((c) => c.id === selected))
    cats.push({ id: selected, label: selected });
  return (
    `<option value="">Kategorie</option>` +
    cats
      .map(
        (c) =>
          `<option value="${esc(c.id)}"${c.id === selected ? " selected" : ""}>${esc(c.label)}</option>`,
      )
      .join("")
  );
}

function fillCategorySelect(sel, selected) {
  sel.innerHTML = categoryOptions(selected || "");
}

function renderTaskRows() {
  $id("taskList").innerHTML = F.tasks
    .map(
      (t, i) => `<div class="entry-row" data-task="${i}">
      <input class="grow" type="text" data-f="text" value="${esc(t.text)}" aria-label="Tätigkeit" autocomplete="off" />
      <input class="num" type="number" min="0" data-f="minutes" value="${esc(t.minutes)}" placeholder="Min" aria-label="Minuten" />
      <button type="button" class="btn-icon" data-remove title="Entfernen" aria-label="Tätigkeit entfernen">✕</button>
      <div class="entry-sub">
        <select data-f="category" aria-label="Kategorie">${categoryOptions(t.category)}</select>
        <input type="text" data-f="project" value="${esc(t.project)}" placeholder="Projekt" aria-label="Projekt" list="projectList" autocomplete="off" />
        <input type="text" data-f="with" value="${esc((t.with || []).join(", "))}" placeholder="Mit wem" aria-label="Mit wem" list="peopleList" autocomplete="off" />
      </div>
    </div>`,
    )
    .join("");
  updateTaskSum();
}

function updateTaskSum() {
  const sum = F.tasks.reduce((a, t) => a + (t.minutes || 0), 0);
  $id("taskSum").textContent = F.tasks.length
    ? `${F.tasks.length} · ${fmtHours(sum)}`
    : "";
}

function handleTaskInput(e) {
  const row = e.target.closest("[data-task]");
  const f = e.target.dataset.f;
  if (!row || !f) return;
  const t = F.tasks[+row.dataset.task];
  if (f === "minutes") t.minutes = asMinutes(e.target.value, null);
  else if (f === "with") t.with = splitList(e.target.value);
  else t[f] = e.target.value;
  updateTaskSum();
  saveTodayForm();
}

// ─── Unterricht ───────────────────────────────────────────
function addLesson() {
  const last = F.lessons[F.lessons.length - 1];
  F.lessons.push({
    subject: "",
    from: last ? last.to || "" : val("arrival"),
    to: "",
    periods: 1,
    topics: [],
    auto: true, // Stundenzahl folgt der Dauer, bis sie jemand aendert
  });
  renderLessonRows();
  const rows = $id("lessonList").querySelectorAll('[data-f="subject"]');
  rows[rows.length - 1].focus();
}

function renderLessonRows() {
  $id("lessonList").innerHTML = F.lessons
    .map(
      (l, i) => `<div class="entry-row" data-lesson="${i}">
      <input class="grow" type="text" data-f="subject" value="${esc(l.subject)}" placeholder="Fach" aria-label="Fach" list="subjectList" autocomplete="off" />
      <input class="num" type="number" min="1" data-f="periods" value="${esc(l.periods)}" title="Schulstunden" aria-label="Schulstunden" />
      <button type="button" class="btn-icon" data-remove title="Entfernen" aria-label="Unterricht entfernen">✕</button>
      <div class="entry-sub">
        <input type="time" data-f="from" value="${esc(l.from)}" aria-label="Von" />
        <input type="time" data-f="to" value="${esc(l.to)}" aria-label="Bis" />
        <label class="check"><input type="checkbox" data-f="exam"${l.exam ? " checked" : ""} /> Klassenarbeit</label>
      </div>
      <textarea data-f="topics" rows="2" placeholder="Themen — eins pro Zeile" aria-label="Themen">${esc((l.topics || []).join("\n"))}</textarea>
    </div>`,
    )
    .join("");
  updateLessonSum();
}

function updateLessonSum() {
  const sum = F.lessons.reduce((a, l) => a + (l.periods || 0), 0);
  $id("lessonSum").textContent = sum ? `${sum} Schulstunden` : "";
}

function handleLessonInput(e) {
  const row = e.target.closest("[data-lesson]");
  const f = e.target.dataset.f;
  if (!row || !f) return;
  const l = F.lessons[+row.dataset.lesson];
  if (f === "exam") l.exam = e.target.checked;
  else if (f === "topics")
    l.topics = e.target.value
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
  else if (f === "periods") {
    l.periods = asMinutes(e.target.value, 0);
    l.auto = false;
  } else l[f] = e.target.value;

  if (f === "from" || f === "to") {
    if (l.auto && l.from && l.to) {
      l.periods = suggestPeriods(l.from, l.to);
      row.querySelector('[data-f="periods"]').value = l.periods;
    }
    suggestSchoolTimes();
  }
  updateLessonSum();
  saveTodayForm();
}

// Pause und Ende aus dem Stundenplan vorschlagen, solange sie niemand
// selbst eingetragen hat.
function suggestSchoolTimes() {
  if (typeKind(val("workType")) !== "school") return;
  const pauseEl = $id("pause");
  const endEl = $id("actualEnd");
  const brk = suggestBreak(F.lessons);
  if (brk !== null && !pauseEl.dataset.modified && !F.editing) pauseEl.value = brk;
  const last = F.lessons
    .map((l) => l.to)
    .filter(isTime)
    .sort()
    .pop();
  if (last && !endEl.dataset.modified) {
    endEl.value = last;
    endEl.dataset.suggested = "1";
  }
}

// ─── Timer Logic ──────────────────────────────────────────
let timerTick, computeTimerDebounce;
let cachedDOM = {};
// canvas.toDataURL() ist teuer und lief bisher im Sekundentakt.
let lastFaviconPct = -1;
let lastFaviconOver = null;

function computeTimer() {
  clearTimeout(computeTimerDebounce);
  computeTimerDebounce = setTimeout(_computeTimer, 120);
}

function _computeTimer() {
  const baseTitle = "ClockOut Pro";
  const arrEl = document.getElementById("arrival");
  if (!arrEl) return;
  const arr = arrEl.value;
  const soll = parseFloat(document.getElementById("soll").value) || 0;
  const brk = parseInt(document.getElementById("pause").value, 10) || 0;

  // Ein alter Eintrag in Bearbeitung hat keinen Countdown.
  if (!arr || F.editing) {
    clearInterval(timerTick);
    document.title = baseTitle;
    return;
  }

  const now = new Date();
  const [h, m] = arr.split(":").map(Number);
  const startDate = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    h,
    m,
    0,
  );
  const endDate = new Date(startDate.getTime() + (soll * 60 + brk) * 60000);

  const fmt = (t) =>
    t.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  document.getElementById("endLabel").textContent =
    "Geplantes Ende: " + fmt(endDate) + " Uhr";

  const ae = document.getElementById("actualEnd");
  if (!ae.dataset.modified && !ae.dataset.suggested) ae.value = fmt(endDate);

  clearInterval(timerTick);
  const total = endDate - startDate;

  cachedDOM.cd = document.getElementById("countdown");
  cachedDOM.pb = document.getElementById("progBar");
  cachedDOM.pl = document.getElementById("progLabel");

  function tick() {
    const now2 = new Date();
    const diff = endDate - now2;
    const elapsed = now2 - startDate;
    const pct =
      total > 0 ? Math.max(0, Math.min(100, (elapsed / total) * 100)) : 0;
    const isOver = diff < 0;
    const pctRounded = Math.floor(Math.min(pct, 100));

    // Sichtbar aendert sich das Icon nur bei vollen Prozent oder beim
    // Wechsel in die Ueberstunden — der Rest waere 3600 Redraws/Stunde.
    if (pctRounded !== lastFaviconPct || isOver !== lastFaviconOver) {
      lastFaviconPct = pctRounded;
      lastFaviconOver = isOver;
      updateFavicon(pct, isOver);
    }

    if (S.settings.audio.enabled) {
      const currentStage = isOver ? "overtime" : "normal";
      AudioController.trigger(currentStage);
    }
    if (cachedDOM.pb) {
      cachedDOM.pb.style.width = Math.min(pct, 100).toFixed(1) + "%";
      const statusClass = pct >= 100 ? (isOver ? " overtime" : " done") : "";
      cachedDOM.pb.className = "prog-bar" + statusClass;
    }
    if (cachedDOM.pl)
      cachedDOM.pl.textContent = pctRounded + " % abgeschlossen";

    if (cachedDOM.cd) {
      cachedDOM.cd.className =
        "countdown" + (pct >= 100 ? (isOver ? " overtime" : " done") : "");
      if (isOver) {
        const over = Math.abs(diff);
        const hh = Math.floor(over / 3600000);
        const mm = Math.floor((over % 3600000) / 60000);
        const ss = Math.floor((over % 60000) / 1000);
        const overtimeStr = "+" + pad(hh) + ":" + pad(mm) + ":" + pad(ss);
        cachedDOM.cd.textContent = overtimeStr;
        document.title = `✅ Feierabend! (${overtimeStr}) | ${baseTitle}`;
      } else if (pct >= 100) {
        cachedDOM.cd.textContent = "00:00:00";
        document.title = `✅ 100% geschafft! | ${baseTitle}`;
      } else {
        const hh = Math.floor(diff / 3600000);
        const mm = Math.floor((diff % 3600000) / 60000);
        const ss = Math.floor((diff % 60000) / 1000);
        const remStr = pad(hh) + ":" + pad(mm) + ":" + pad(ss);
        cachedDOM.cd.textContent = remStr;
        document.title = `⏳ ${remStr} (${pctRounded}%) | ${baseTitle}`;
      }
    }
  }

  tick();
  timerTick = setInterval(tick, 1000);
}

function logDay() {
  if (isLocked()) return;
  if (!F.editing && window.AudioController) AudioController.trigger("stopped");

  // Laeuft noch eine Taetigkeit, gehoert ihre Zeit zu DIESEM Tag —
  // sonst zaehlt sie spaeter gegen den naechsten. Getippter, noch nicht
  // eingetragener Text soll ebenfalls nicht verloren gehen.
  if (F.running && isRunningDayForm()) toggleTaskTimer();
  else if (!F.running && val("taskName").trim() && currentParts().includes("tasks"))
    addTask();

  const date = val("entryDate") || isoDate(new Date());
  const parts = currentParts();
  F.lessons = F.lessons.filter(
    (l) => l.subject.trim() || (l.topics || []).length || l.to,
  );
  renderLessonRows();
  const f = readForm();

  if (parts.includes("times")) {
    let valid = true;
    ["arrival", "actualEnd"].forEach((id) => {
      const missing = !val(id);
      $id(id).classList.toggle("err", missing);
      if (missing) valid = false;
    });
    if (!valid) {
      showToast("Bitte Ankunft und Ende eintragen.", "warn");
      return;
    }

    // Ende vor Ankunft heisst entweder Nachtschicht oder Tippfehler.
    // Raten waere hier teuer, also einmal nachfragen.
    if (
      isOvernight(f.start, f.end) &&
      !confirm(
        `Das Ende (${f.end}) liegt vor der Ankunft (${f.start}).\n\n` +
          `Als Nachtschicht über Mitternacht werten?`,
      )
    ) {
      $id("actualEnd").classList.add("err");
      return;
    }

    if (spanMinutes(f.start, f.end, f.breakMinutes) <= 0) {
      showToast("Die Pause ist länger als die erfasste Anwesenheit.", "warn");
      $id("actualEnd").classList.add("err");
      return;
    }
  }

  if (parts.includes("tasks") && F.tasks.some((t) => !t.text.trim())) {
    showToast("Eine Tätigkeit hat keinen Text.", "warn");
    return;
  }
  if (parts.includes("lessons") && F.lessons.some((l) => !l.subject.trim())) {
    showToast("Bei einem Unterrichtsblock fehlt das Fach.", "warn");
    return;
  }
  if (parts.includes("adjust") && f.adjustment.minutes && !f.adjustment.reason.trim()) {
    showToast("Bitte einen Grund für die Korrektur angeben.", "warn");
    $id("adjReason").focus();
    return;
  }

  // Was der Typ ausblendet, wird nicht gespeichert — das vorher sagen.
  const lost = [];
  if (!parts.includes("tasks") && F.tasks.length && !f.tasks)
    lost.push(`${F.tasks.length} Tätigkeit(en)`);
  if (!parts.includes("lessons") && F.lessons.length && !f.lessons)
    lost.push(`${F.lessons.length} Unterrichtsblock/-blöcke`);
  if (
    lost.length &&
    !confirm(
      `${lost.join(" und ")} passen nicht zum Typ „${typeName(f.type)}“ und werden nicht gespeichert. Fortfahren?`,
    )
  )
    return;

  if (
    S.days[date] &&
    F.editing !== date &&
    !confirm(
      `Für den ${fmtDate(date)} existiert bereits ein Eintrag. Überschreiben?\n\n` +
        `Zum Ergänzen stattdessen in der Historie auf ✎ klicken.`,
    )
  )
    return;

  const next = putDay(S.days, date, f, S.settings.defaults.targetMinutes);
  if (!next) {
    showToast("Der Eintrag ist unvollständig.", "err");
    return;
  }
  S.days = next;
  recalcZk();
  rememberSuggestions(next[date]);

  const wasToday = isRunningDayForm();
  const ok = persist("days", "settings");
  // Der laufende Tag ist erfasst — das Popup zeigt ab jetzt die
  // Zusammenfassung. Bei vollem Speicher bleibt er als Sicherung stehen.
  if (ok && !F.editing && loadToday()?.date === date) saveToday(null);
  if (wasToday) resetTodayForm();
  else showToday();
  renderAll();
  if (ok) showToast(`Eintrag (${fmtDate(date)}) gespeichert ✓`, "ok");
}

// Neue Projekte und Faecher in die Vorschlagslisten uebernehmen.
function rememberSuggestions(day) {
  const add = (list, v) => {
    if (v && !list.includes(v)) list.push(v);
  };
  (day.tasks || []).forEach((t) => add(S.settings.projects, t.project));
  (day.lessons || []).forEach((l) => add(S.settings.subjects, l.subject));
  updateSuggestions();
  loadCfg();
}

function deleteDay(date) {
  if (!S.days[date] || isLocked()) return;
  if (!confirm(`Eintrag vom ${fmtDate(date)} löschen? Das lässt sich nicht rückgängig machen.`))
    return;

  const next = { ...S.days };
  delete next[date];
  S.days = next;
  if (F.editing === date) showToday();
  recalcZk();
  persist("days");
  renderAll();
  showToast("Eintrag gelöscht", "warn");
}

const currentYear = () => new Date().getFullYear();

function setVacation(patch) {
  const y = currentYear();
  S.vacation = {
    ...S.vacation,
    [y]: { ...vacationEntry(S.vacation, y), ...patch },
  };
}

function urlaubRest() {
  return vacationRemaining(S.vacation, S.days, currentYear());
}

// Handkorrektur. Gebuchte Urlaubstage zieht die App selbst ab.
function changeUrlaub(d) {
  if (isLocked()) return;
  const step = d < 0 ? -Math.min(-d, Math.max(0, urlaubRest())) : d;
  if (!step) return;
  const { adjustmentDays } = vacationEntry(S.vacation, currentYear());
  setVacation({ adjustmentDays: adjustmentDays + step });
  persist("vacation");
  renderAll();
}

function clearLogs() {
  if (
    isLocked() ||
    !confirm(
      "Alle Einträge löschen? Das Zeitkonto wird ebenfalls zurückgesetzt. Urlaub bleibt erhalten.",
    )
  )
    return;
  // Der Reststand haengt an den Urlaubstagen — Wegfall ausgleichen.
  const rest = urlaubRest();
  S.days = {};
  const { adjustmentDays } = vacationEntry(S.vacation, currentYear());
  setVacation({ adjustmentDays: adjustmentDays - (urlaubRest() - rest) });
  if (F.editing) showToday();
  recalcZk();
  persist("days", "vacation");
  renderAll();
  showToast("Historie gelöscht", "warn");
}

function resetAll() {
  if (
    !confirm(
      "ACHTUNG: Alle Daten inkl. Einstellungen werden gelöscht. Wirklich fortfahren?",
    )
  )
    return;
  [...V2_KEYS, ...Object.values(KEYS)].forEach((k) => LS.remove(k));
  location.reload();
}

function handleWorkTypeChange() {
  const endEl = $id("actualEnd");
  delete endEl.dataset.suggested;
  applyTypeToForm();
  suggestSchoolTimes();
  computeTimer();
}

function loadCfg() {
  const { defaults, balance, profile, audio } = S.settings;
  const v = vacationEntry(S.vacation, currentYear());
  const values = {
    cfg_arrival: defaults.start,
    cfg_soll: Math.round((defaults.targetMinutes / 60) * 100) / 100,
    cfg_pause: defaults.breakMinutes,
    cfg_urlaubTotal: v.entitlementDays,
    cfg_urlaubCarry: v.carryOverDays,
    cfg_initialZk: balance.initialMinutes,
    cfg_azubiName: profile.name,
    cfg_ausbilderName: profile.trainer,
    cfg_ausbildungsberuf: profile.occupation,
    cfg_betrieb: profile.company,
    cfg_abteilung: profile.department,
    cfg_projects: S.settings.projects.join(", "),
    cfg_subjects: S.settings.subjects.join(", "),
    cfg_categories: S.settings.taskCategories
      .map((c) => `${c.id}: ${c.label}`)
      .join("\n"),
    cfg_audioNormal: audio.normal,
    cfg_audioNotify: audio.notify,
    cfg_audioOvertime: audio.overtime,
  };
  Object.keys(values).forEach((id) => ($id(id).value = values[id]));
  $id("cfg_urlaubYear").textContent = `Urlaubstage gesamt ${currentYear()}`;
  $id("cfg_berichtsheft").checked = S.settings.berichtsheft.enabled;
  $id("cfg_autoStart").checked = S.settings.autoStart;
  $id("cfg_audioEnabled").checked = audio.enabled;
}

// "id: Label" je Zeile. Ohne Doppelpunkt ist die Zeile das Label; die ID
// wird daraus gebildet. Gespeicherte Taetigkeiten verweisen auf die ID,
// ein Label laesst sich also jederzeit umbenennen.
function parseCategories(text) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const i = line.indexOf(":");
      if (i > 0) return { id: line.slice(0, i).trim(), label: line.slice(i + 1).trim() };
      const known = S.settings.taskCategories.find((c) => c.label === line);
      return { id: known ? known.id : slug(line), label: line };
    });
}

function slug(s) {
  const map = { ä: "ae", ö: "oe", ü: "ue", ß: "ss" };
  return (
    s
      .toLowerCase()
      .replace(/[äöüß]/g, (c) => map[c])
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || s
  );
}

function saveCfg() {
  if (isLocked()) return;
  // normalizeSettings faengt leere und unsinnige Eingaben ab.
  S.settings = normalizeSettings({
    ...S.settings,
    defaults: {
      start: val("cfg_arrival"),
      targetMinutes: (parseFloat(val("cfg_soll")) || 0) * 60,
      breakMinutes: val("cfg_pause"),
    },
    balance: { initialMinutes: val("cfg_initialZk") },
    profile: {
      name: val("cfg_azubiName").trim(),
      trainer: val("cfg_ausbilderName").trim(),
      occupation: val("cfg_ausbildungsberuf").trim(),
      company: val("cfg_betrieb").trim(),
      department: val("cfg_abteilung").trim(),
    },
    berichtsheft: { enabled: $id("cfg_berichtsheft").checked },
    projects: splitList(val("cfg_projects")),
    subjects: splitList(val("cfg_subjects")),
    taskCategories: parseCategories(val("cfg_categories")),
    audio: {
      enabled: $id("cfg_audioEnabled").checked,
      normal: val("cfg_audioNormal"),
      notify: val("cfg_audioNotify"),
      overtime: val("cfg_audioOvertime"),
    },
    autoStart: $id("cfg_autoStart").checked,
  });
  const v = vacationEntry(S.vacation, currentYear());
  setVacation({
    entitlementDays: Math.max(0, asNum(val("cfg_urlaubTotal"), v.entitlementDays)),
    carryOverDays: asNum(val("cfg_urlaubCarry"), 0),
  });

  if (!S.settings.audio.enabled && window.AudioController) AudioController.stop();

  recalcZk();
  const ok = persist("settings", "vacation");
  loadCfg();
  updateSuggestions();
  applyBerichtsheftMode();
  renderAll();
  if (ok) showToast("Einstellungen gespeichert", "ok");
}

function applyBerichtsheftMode() {
  const isEnabled = S.settings.berichtsheft.enabled;
  const weeklyEl = document.getElementById("weeklySection");
  const exportEl = document.getElementById("wordExportSection");
  const stammEl = document.getElementById("berichtsheftSettings");
  if (weeklyEl) weeklyEl.style.display = isEnabled ? "block" : "none";
  if (exportEl) exportEl.style.display = isEnabled ? "flex" : "none";
  if (stammEl) stammEl.style.display = isEnabled ? "flex" : "none";
}

function fillDatalist(id, values) {
  $id(id).replaceChildren(
    ...values.map((v) => {
      const opt = document.createElement("option");
      opt.value = v;
      return opt;
    }),
  );
}

// Vorschlagslisten; Personen ergeben sich aus den vorhandenen Taetigkeiten.
function updateSuggestions() {
  fillDatalist("projectList", S.settings.projects);
  fillDatalist("subjectList", S.settings.subjects);
  const people = new Set();
  Object.values(S.days).forEach((d) =>
    (d.tasks || []).forEach((t) => (t.with || []).forEach((p) => people.add(p))),
  );
  fillDatalist("peopleList", [...people].sort());
  fillCategorySelect($id("taskCategory"), val("taskCategory"));
}

function renderWeeklyNote() {
  const currentWeek = getISOWeek(new Date());
  const lbl = document.getElementById("currentWeekLabel");
  const area = document.getElementById("weeklyNote");
  if (lbl) lbl.textContent = currentWeek;
  if (area) area.value = S.weeks[currentWeek]?.note || "";
}

function saveWeeklyNote() {
  if (isLocked()) return;
  const currentWeek = getISOWeek(new Date());
  const next = { ...S.weeks };
  const note = document.getElementById("weeklyNote").value;
  if (note) next[currentWeek] = { note };
  else delete next[currentWeek];
  S.weeks = next;
  if (persist("weeks")) showToast("Wochenbericht gespeichert ✓", "ok");
}

function renderKonten() {
  const zk = document.getElementById("zkVal");
  zk.textContent = fmtDelta(S.zk).replace("−", "− ").replace("+", "+ ");
  zk.className = "stat-val " + (S.zk >= 0 ? "pos" : "neg");

  const indZk = document.getElementById("zkIndVal");
  if (indZk) {
    const sign = S.zk < 0 ? "− " : "+ ";
    const decimalHours = (Math.abs(S.zk) / 60).toFixed(2);
    indZk.textContent = `${sign}${decimalHours} h Dezimal`;
  }

  // Anspruch, Uebertrag und Korrektur als Bezugsgroesse anzeigen.
  const v = vacationEntry(S.vacation, currentYear());
  document.getElementById("urlaubVal").textContent = fmtDays(urlaubRest());
  const parts = [`von ${fmtDays(v.entitlementDays)} Tagen`];
  const signed = (n) => (n > 0 ? "+" : "−") + fmtDays(Math.abs(n));
  if (v.carryOverDays) parts.push(`Übertrag ${signed(v.carryOverDays)}`);
  if (v.adjustmentDays) parts.push(`Korrektur ${signed(v.adjustmentDays)}`);
  document.getElementById("urlaubSubVal").textContent = parts.join(" · ");

  const days = Object.values(S.days);
  document.getElementById("totalDaysVal").textContent = days.length;

  // Schule, Urlaub, Krank & Co. sind keine Arbeitstage — sie wuerden den
  // Schnitt auf die Sollzeit hin glattziehen.
  const arbeitstage = days.filter((d) => typeKind(d.type) === "work");
  const andere = days.length - arbeitstage.length;

  const daysSub = document.getElementById("totalDaysSubVal");
  if (daysSub) {
    daysSub.textContent = andere
      ? `${arbeitstage.length} Arbeit · ${andere} Schule/Abwesenheit`
      : "Arbeitstage";
  }

  document.getElementById("avgVal").textContent = arbeitstage.length
    ? fmtHours(
        arbeitstage.reduce((a, d) => a + workedMinutes(d), 0) / arbeitstage.length,
      )
    : "—";
}

function renderWeekBars() {
  const now = new Date();
  const dow = now.getDay();
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((dow + 6) % 7));
  monday.setHours(0, 0, 0, 0);
  const days = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
  const bars = document.getElementById("weekBars");
  bars.innerHTML = "";

  let weekDelta = 0;
  let hatEintraege = false;
  // Volle Woche statt Mo–Fr: Wochenendeintraege bekamen vorher weder
  // einen Balken noch einen Anteil am Saldo.
  for (let i = 0; i < days.length; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i); // nicht + 24 h: Zeitumstellung
    const iso = isoDate(d);
    const delta = S.days[iso] ? dayDelta(S.days[iso]) : null;
    if (delta !== null) {
      weekDelta += delta;
      hatEintraege = true;
    }

    const maxMins = 120;
    const pct =
      delta !== null ? Math.min(Math.abs(delta) / maxMins, 1) * 44 : 0;
    const isToday = iso === isoDate(now);
    const wrap = document.createElement("div");
    wrap.className = "week-bar-wrap";

    const fillColorClass = delta === null ? "" : delta >= 0 ? "pos" : "neg";
    wrap.innerHTML = `
      <div class="week-bar-track" title="${delta !== null ? fmtDelta(delta) : "kein Eintrag"}">
        <div class="week-bar-fill ${fillColorClass}" style="height:${pct}px;opacity:${isToday ? 1 : 0.65};"></div>
      </div>
      <div class="week-day-label" style="color:${isToday ? "var(--accent)" : "var(--muted)"}">${days[i]}</div>
    `;
    bars.appendChild(wrap);
  }

  const sumEl = document.getElementById("weekSummary");
  // Bewusst aus derselben Schleife wie die Balken: die alte Pruefung
  // lief bis HEUTE statt bis Sonntag und meldete darum "keine
  // Eintraege", waehrend daneben schon ein Balken stand.
  if (hatEintraege) {
    sumEl.textContent = "Wochensaldo: " + fmtDelta(weekDelta);
    sumEl.style.color = weekDelta >= 0 ? "var(--green)" : "var(--red)";
  } else {
    sumEl.textContent = "Noch keine Einträge diese Woche";
  }
}

// ─── Taetigkeiten und Unterricht als Text ─────────────────
function taskText(t) {
  return (
    [
      t.minutes === null ? "" : `${t.minutes} Min`,
      categoryLabel(t.category),
      t.project,
      t.text,
    ]
      .filter(Boolean)
      .join(" · ") + (t.with ? ` (mit ${t.with.join(", ")})` : "")
  );
}

function lessonText(l) {
  const time = l.from && l.to ? ` (${l.from}–${l.to})` : "";
  const topics = (l.exam ? ["Klassenarbeit"] : [])
    .concat(l.topics)
    // "Klassenarbeit: ACL …" nicht noch einmal ankuendigen.
    .filter((s, i, all) => !(i === 0 && l.exam && all.slice(1).some((x) => x.startsWith(s))));
  return (
    `${l.periods}× ${l.subject}${time}` +
    (topics.length ? `: ${topics.join(", ")}` : "")
  );
}

// Alles, was an dem Tag gemacht wurde — ohne privateNote.
function activityLines(day) {
  return [
    ...(day.lessons || []).map(lessonText),
    ...(day.tasks || []).map(taskText),
  ];
}

// Projekte des Tages: aus den Taetigkeiten, plus das Tagesprojekt aus v2.
function dayProjects(day) {
  return [
    ...new Set(
      [day.project, ...(day.tasks || []).map((t) => t.project)].filter(Boolean),
    ),
  ].join(", ");
}

function typeNote(day) {
  return day.type === "vacation" && day.fraction === 0.5 ? " ½" : "";
}

function buildTableHTML(days, showActions) {
  if (!days.length)
    return `<div class="empty"><strong>Keine Einträge</strong>Noch nichts erfasst.<br>Arbeitstag abschließen und speichern.</div>`;

  let h = `<table><thead><tr><th>Datum</th><th>Ankunft</th><th>Ende</th><th>Pause</th><th>Gearbeitet</th><th>+/− Soll</th><th>Typ</th><th>Projekt</th><th>Tätigkeiten</th><th>Notiz</th>${showActions ? "<th></th>" : ""}</tr></thead><tbody>`;

  days.forEach((d) => {
    const delta = dayDelta(d);
    const cls = delta < 0 ? "delta-neg" : "delta-pos";
    const lines = activityLines(d);
    const adj = d.adjustment
      ? `Korrektur ${fmtDelta(d.adjustment.minutes)}: ${d.adjustment.reason}`
      : "";
    const note = [d.note, d.privateNote ? `🔒 ${d.privateNote}` : ""]
      .filter(Boolean)
      .join("\n");

    h += `<tr>
      <td class="td-mono">${esc(fmtDate(d.date))}</td>
      <td class="td-mono">${d.start ? esc(d.start) : "—"}</td>
      <td class="td-mono">${d.end ? esc(d.end) : "—"}</td>
      <td class="td-mono">${hasTimes(d) ? `${esc(d.breakMinutes)} m` : "—"}</td>
      <td class="td-mono">${fmtHours(shownMinutes(d))}</td>
      <td class="td-mono ${cls}" title="${esc(adj)}">${fmtDelta(delta)}${adj ? "*" : ""}</td>
      <td class="td-type" title="${esc(typeName(d.type))}">${esc(typeLabel(d.type) + typeNote(d))}</td>
      <td class="td-project">${esc(dayProjects(d)) || "—"}</td>
      <td class="td-note td-tasks" title="${esc(lines.join("\n"))}">${lines.length ? lines.map((l) => `<div>${esc(l)}</div>`).join("") : "—"}</td>
      <td class="td-note" title="${esc(note)}">${note ? esc(note) : "—"}</td>
      ${showActions ? `<td class="td-actions"><button class="btn-icon" data-edit-day="${esc(d.date)}" title="Bearbeiten" aria-label="Eintrag bearbeiten">✎</button><button class="btn-icon" data-delete-day="${esc(d.date)}" title="Löschen" aria-label="Eintrag löschen">✕</button></td>` : ""}
    </tr>`;
  });
  return h + "</tbody></table>";
}

function esc(s) {
  // Bewusst nicht `if (!s)`: 0 und false sind gueltige Werte.
  if (s === null || s === undefined) return "";
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Emoji fuer die Tabellen-Anzeige. Ein unbekannter Typ (etwa aus einem
// fremden JSON-Import) faellt auf den Rohwert zurueck und MUSS darum
// beim Rendern durch esc() laufen.
function typeLabel(t) {
  return WORK_TYPE_MAP.get(t)?.emoji || t || "🏢";
}

// Klartext ohne Emoji — fuer Exporte, in denen Emojis je nach
// Zielprogramm (Outlook, Excel) als Mojibake ankommen.
function typeName(t) {
  return WORK_TYPE_MAP.get(t)?.label || t || "Büro";
}

function renderRecent() {
  document.getElementById("recentWrap").innerHTML = buildTableHTML(
    dayList(S.days).slice(0, 5),
    false,
  );
}

let histMonth = null;
function renderHistory() {
  let days = dayList(S.days);
  if (histMonth) days = days.filter((d) => d.date.startsWith(histMonth));
  document.getElementById("historyWrap").innerHTML = buildTableHTML(days, true);
  document.getElementById("monthLabel").textContent = histMonth
    ? new Date(histMonth + "-01").toLocaleDateString("de-DE", {
      month: "long",
      year: "numeric",
    })
    : "Alle Monate";
}

function shiftMonth(dir) {
  const base = histMonth ? new Date(histMonth + "-01") : new Date();
  base.setMonth(base.getMonth() + dir);
  histMonth = isoDate(base).slice(0, 7);
  renderHistory();
}

async function exportIHKWord() {
  if (typeof docx === "undefined") {
    showToast("Word-Bibliothek lädt noch...", "warn");
    return;
  }
  try {
    const currentWeek = getISOWeek(new Date());
    const weeklyText =
      S.weeks[currentWeek]?.note || "Kein Wochenbericht erfasst.";

    const weekDays = dayList(S.days)
      .filter((d) => getISOWeek(new Date(d.date + "T00:00:00")) === currentWeek)
      .reverse();

    const {
      Document,
      Packer,
      Paragraph,
      TextRun,
      Table,
      TableRow,
      TableCell,
      WidthType,
      AlignmentType,
      HeadingLevel,
      BorderStyle,
    } = docx;

    // docx wertet ein `bold` direkt am Paragraph nicht aus — die
    // Auszeichnung gehoert an den TextRun. Bis v2.4.0 blieb die
    // Kopfzeile darum normal gesetzt.
    const headCell = (text, size) =>
      new TableCell({
        children: [
          new Paragraph({ children: [new TextRun({ text, bold: true })] }),
        ],
        width: { size, type: WidthType.PERCENTAGE },
      });

    const tableRows = [
      new TableRow({
        children: [
          headCell("Datum", 20),
          headCell("Ausgeführte Arbeiten / Unterweisungen", 65),
          headCell("Stunden", 15),
        ],
      }),
    ];

    weekDays.forEach((d) => {
      const displayDate = new Date(d.date + "T00:00:00").toLocaleDateString(
        "de-DE",
        {
          weekday: "short",
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
        },
      );
      const hoursStr = (shownMinutes(d) / 60).toFixed(1) + " h";

      // Ein Paragraph mit einem Zeilenumbruch bleibt in Word einzeilig,
      // also je Taetigkeit und Notizzeile ein eigener Absatz.
      const lines = activityLines(d).concat(
        d.note ? d.note.split(/\r?\n/) : [],
      );
      if (typeKind(d.type) === "absence") lines.unshift(typeName(d.type));
      if (!lines.length)
        lines.push(
          typeKind(d.type) === "school"
            ? typeName(d.type)
            : "Standard-Tätigkeiten laut Ausbildungsrahmenplan.",
        );
      const noteParagraphs = lines.map((line) => new Paragraph(line));

      tableRows.push(
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph(displayDate)] }),
            new TableCell({ children: noteParagraphs }),
            new TableCell({
              children: [
                new Paragraph({
                  text: hoursStr,
                  alignment: AlignmentType.RIGHT,
                }),
              ],
            }),
          ],
        }),
      );
    });

    if (weekDays.length === 0) {
      tableRows.push(
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph("—")] }),
            new TableCell({
              children: [
                new Paragraph("Keine Einträge für diese Woche gefunden."),
              ],
            }),
            new TableCell({ children: [new Paragraph("0.0 h")] }),
          ],
        }),
      );
    }

    const { profile } = S.settings;
    const azubi = profile.name || "Auszubildende/r";
    const ausbilder = profile.trainer || "Ausbilder/in";
    const abteilung = profile.department || "-";
    const beruf = profile.occupation || "-";
    const betrieb = profile.company || "-";

    const signatureTable = new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
        bottom: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
        left: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
        right: { style: BorderStyle.NONE, size: 0, color: "FFFFFF" },
        insideHorizontal: {
          style: BorderStyle.NONE,
          size: 0,
          color: "FFFFFF",
        },
        insideVertical: {
          style: BorderStyle.NONE,
          size: 0,
          color: "FFFFFF",
        },
      },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              children: [
                new Paragraph("___________________________________"),
              ],
              width: { size: 50, type: WidthType.PERCENTAGE },
            }),
            new TableCell({
              children: [
                new Paragraph({
                  text: "___________________________________",
                  alignment: AlignmentType.RIGHT,
                }),
              ],
              width: { size: 50, type: WidthType.PERCENTAGE },
            }),
          ],
        }),
        new TableRow({
          children: [
            new TableCell({
              children: [new Paragraph(`Datum, Unterschrift ${azubi}`)],
            }),
            new TableCell({
              children: [
                new Paragraph({
                  text: `Datum, Unterschrift ${ausbilder}`,
                  alignment: AlignmentType.RIGHT,
                }),
              ],
            }),
          ],
        }),
      ],
    });

    const doc = new Document({
      creator: `ClockOut Pro / ${azubi}`,
      title: `Berichtsheft ${currentWeek}`,
      sections: [
        {
          properties: {},
          children: [
            new Paragraph({
              text: "Ausbildungsnachweis (Berichtsheft)",
              heading: HeadingLevel.HEADING_1,
              alignment: AlignmentType.CENTER,
              spacing: { after: 400 },
            }),
            new Paragraph({
              text: `Name: ${azubi}`,
              spacing: { after: 100 },
            }),
            new Paragraph({
              text: `Ausbildungsberuf: ${beruf} | Betrieb: ${betrieb} | Abteilung: ${abteilung}`,
              spacing: { after: 100 },
            }),
            new Paragraph({
              text: `Kalenderwoche: ${currentWeek}`,
              spacing: { after: 400 },
            }),
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: tableRows,
            }),
            new Paragraph({
              text: "Wochenbericht / Stoff der Unterweisung (Berufsschule / Betrieb)",
              heading: HeadingLevel.HEADING_3,
              spacing: { before: 600, after: 200 },
            }),
            new Paragraph({ text: weeklyText, spacing: { after: 800 } }),
            signatureTable,
          ],
        },
      ],
    });

    const blob = await Packer.toBlob(doc);
    if (typeof saveAs !== "undefined") {
      saveAs(blob, `Berichtsheft_${currentWeek}.docx`);
    } else {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Berichtsheft_${currentWeek}.docx`;
      a.click();
      URL.revokeObjectURL(url);
    }
    showToast("Word-Dokument erfolgreich generiert ✓", "ok");
  } catch (error) {
    console.error("Export Word Fehler:", error);
    showToast("Fehler beim Erstellen des Word-Dokuments", "err");
  }
}

// Gewaehlter Zeitraum als { from, to } — null heisst alles.
function getExportRange() {
  const now = new Date();
  const month = (offset) => ({
    from: isoDate(new Date(now.getFullYear(), now.getMonth() + offset, 1)),
    to: isoDate(new Date(now.getFullYear(), now.getMonth() + offset + 1, 0)),
  });
  switch (document.getElementById("exportRange").value) {
    case "month":
      return month(0);
    case "lastmonth":
      return month(-1);
    case "year":
      return { from: `${now.getFullYear()}-01-01`, to: `${now.getFullYear()}-12-31` };
    default:
      return null;
  }
}

function inRange(date, range) {
  return !range || (date >= range.from && date <= range.to);
}

function getExportDays() {
  const range = getExportRange();
  return dayList(S.days).filter((d) => inRange(d.date, range));
}

function buildMarkdown(days, full) {
  const now = new Date().toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const range = document.getElementById("exportRange").value;
  const rangeLabels = {
    all: "Alle Einträge",
    month: "Aktueller Monat",
    lastmonth: "Letzter Monat",
    year: "Aktuelles Jahr",
  };

  let md = `# Zeiterfassung – ClockOut Pro\n\n**Exportiert:** ${now}  \n**Zeitraum:** ${rangeLabels[range]}  \n**Einträge:** ${days.length}  \n\n`;
  const totalShown = days.reduce((a, d) => a + shownMinutes(d), 0);
  const totalDelta = days.reduce((a, d) => a + dayDelta(d), 0);
  const work = days.filter((d) => typeKind(d.type) === "work");
  const avg = work.length
    ? work.reduce((a, d) => a + workedMinutes(d), 0) / work.length
    : 0;

  md += `## Zusammenfassung\n\n| Kennzahl | Wert |\n|---|---|\n| Einträge gesamt | ${days.length} Tage |\n| Gearbeitet gesamt | ${fmtHours(totalShown)} |\n| Ø Arbeitszeit / Arbeitstag | ${fmtHours(avg)} |\n| Zeitkonto (kumuliert) | ${fmtDelta(S.zk)} |\n| Urlaub verfügbar | ${fmtDays(urlaubRest())} Tage |\n| Saldo dieser Periode | ${fmtDelta(totalDelta)} |\n\n`;

  if (!full) return md;

  md += `## Einträge\n\n| Datum | Ankunft | Ende | Pause | Gearbeitet | +/− Soll | Typ | Projekt | Notiz | Tätigkeiten |\n|---|---|---|---|---|---|---|---|---|---|\n`;
  days.forEach((d) => {
    md += `| ${mdCell(d.date)} | ${mdCell(d.start)} | ${mdCell(d.end)} | ${hasTimes(d) ? `${mdCell(d.breakMinutes)} m` : "—"} | ${fmtHours(shownMinutes(d))} | ${fmtDelta(dayDelta(d))} | ${mdCell(typeName(d.type) + typeNote(d))} | ${mdCell(dayProjects(d))} | ${mdCell(d.note)} | ${mdCell(activityLines(d).join("; "))} |\n`;
  });
  return md;
}

// Notizen sind mehrzeilig. Roh in eine Markdown-Tabelle gesetzt zerreisst
// das die Zeile; ein Pipe im Text verschiebt zusaetzlich alle Spalten.
// HTML wird maskiert: viele Markdown-Viewer rendern es roh, und ein
// <img>/<script> aus einer importierten Notiz liefe dort mit.
function mdCell(v) {
  if (v === null || v === undefined || v === "") return "—";
  return String(v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\|/g, "\\|")
    .replace(/\r\n|\r|\n/g, "<br>");
}

// Excel und LibreOffice werten eine Zelle, die mit = + - @ beginnt,
// als Formel aus. Reine Zahlen (etwa ein negatives Delta) bleiben
// unangetastet, sonst waeren sie nicht mehr rechenbar.
function csvCell(v) {
  let str = String(v === null || v === undefined ? "" : v);
  const istZahl = /^-?\d+([.,]\d+)?$/.test(str);
  if (!istZahl && /^[=+\-@\t\r]/.test(str)) str = "'" + str;
  return `"${str.replace(/"/g, '""')}"`;
}

function buildCSV(days) {
  const header =
    "Datum,Ankunft,Ende,Pause (Min),Gearbeitet (h),Delta (Min),Typ,Projekt,Notiz,Tätigkeiten\n";
  const rows = days.map((d) =>
    [
      d.date,
      d.start,
      d.end,
      hasTimes(d) ? d.breakMinutes : "",
      (shownMinutes(d) / 60).toFixed(2),
      dayDelta(d),
      typeName(d.type) + typeNote(d),
      dayProjects(d),
      d.note,
      activityLines(d).join(" / "),
    ]
      .map(csvCell)
      .join(","),
  );
  return header + rows.join("\n");
}

// Nur days folgt dem Zeitraum; alles andere ist immer vollstaendig.
// Berechnete Werte (Saldo, Resturlaub) stehen bewusst nicht drin.
function buildJSON(range) {
  const days = {};
  Object.keys(S.days)
    .sort()
    .reverse()
    .filter((date) => inRange(date, range))
    .forEach((date) => (days[date] = S.days[date]));
  return JSON.stringify(
    {
      schemaVersion: SCHEMA_VERSION,
      app: { name: "ClockOut Pro", version: APP_VERSION },
      exportedAt: new Date().toISOString(),
      range,
      settings: S.settings,
      vacation: S.vacation,
      days,
      weeks: S.weeks,
      today: loadToday(),
    },
    null,
    2,
  );
}

// ─── ICS Generator (RFC 5545) ─────────────────────────────
// Semikolon, Komma und Backslash trennen in iCalendar Werte ab und
// muessen escaped werden — ein Projekt "PRJ;1" hat die Zeile sonst
// mitten im SUMMARY beendet.
function icsEscape(v) {
  return String(v === null || v === undefined ? "" : v)
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    // Auch ein einzelnes \r: manche Kalender lesen es als Zeilenende,
    // und eine importierte Notiz koennte so eigene Termine anhaengen.
    .replace(/\r\n|\r|\n/g, "\\n");
}

// Zeilen duerfen 75 Oktett nicht ueberschreiten; Fortsetzungen
// beginnen mit einem Leerzeichen. Gezaehlt wird in Zeichen, damit
// Umlaute und Emojis nicht mitten im Codepoint zerschnitten werden.
function icsFold(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;

  const parts = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const size = enc.encode(ch).length;
    const limit = parts.length === 0 ? 75 : 74;
    if (bytes + size > limit) {
      parts.push(cur);
      cur = "";
      bytes = 0;
    }
    cur += ch;
    bytes += size;
  }
  if (cur) parts.push(cur);
  return parts[0] + parts.slice(1).map((p) => "\r\n " + p).join("");
}

function buildICS(days) {
  const stamp = (d) =>
    d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const dateStamp = (d) => isoDate(d).replace(/-/g, "");
  const dtstamp = stamp(new Date());

  // UID und DTSTAMP sind laut RFC Pflicht. Ohne sie weisen Outlook und
  // Google den Termin ab oder legen bei jedem Import Duplikate an.
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ClockOut Pro//DE",
    "CALSCALE:GREGORIAN",
  ];

  days.forEach((d) => {
    const timed = hasTimes(d);
    const start = new Date(`${d.date}T${timed ? d.start : "00:00"}:00`);
    const end = new Date(`${d.date}T${timed ? d.end : "00:00"}:00`);
    // Nachtschicht: das Ende liegt am Folgetag. Ohne Zeiten (Urlaub,
    // Krank) wird es ein ganztaegiger Termin, dessen Ende exklusiv ist.
    if (end <= start) end.setDate(end.getDate() + 1);

    const project = dayProjects(d);
    const name = typeName(d.type) + typeNote(d);
    const summary =
      (typeKind(d.type) === "work" ? `Arbeit (${name})` : name) +
      (project ? ` [${project}]` : "");
    const description = [
      timed ? `Pause: ${d.breakMinutes} Min` : "",
      ...activityLines(d).map((l) => `- ${l}`),
      d.note ? `Notiz: ${d.note}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    lines.push(
      "BEGIN:VEVENT",
      `UID:${d.date}@clockout-pro`,
      `DTSTAMP:${dtstamp}`,
      timed ? `DTSTART:${stamp(start)}` : `DTSTART;VALUE=DATE:${dateStamp(start)}`,
      timed ? `DTEND:${stamp(end)}` : `DTEND;VALUE=DATE:${dateStamp(end)}`,
      `SUMMARY:${icsEscape(summary)}`,
      `DESCRIPTION:${icsEscape(description || "-")}`,
      "END:VEVENT",
    );
  });

  lines.push("END:VCALENDAR");
  return lines.map(icsFold).join("\r\n") + "\r\n";
}

function getExportContent() {
  const days = getExportDays();
  const fmt = document.getElementById("exportFormat").value;
  const content = document.getElementById("exportContent").value;
  switch (fmt) {
    case "md":
      return {
        text: buildMarkdown(days, content === "full"),
        ext: "md",
        mime: "text/markdown",
      };
    case "csv":
      return { text: buildCSV(days), ext: "csv", mime: "text/csv" };
    case "json":
      return {
        text: buildJSON(getExportRange()),
        ext: "json",
        mime: "application/json",
      };
    case "ics":
      return { text: buildICS(days), ext: "ics", mime: "text/calendar" };
  }
}

function refreshPreview() {
  const { text } = getExportContent();
  const preview = document.getElementById("exportPreview");
  const info = document.getElementById("previewInfo");
  if (preview) preview.textContent = text;
  if (info) info.textContent = `${getExportDays().length} Einträge`;
}

function doExport() {
  const { text, ext, mime } = getExportContent();
  const now = isoDate(new Date());
  const filename = `clockout-${now}.${ext}`;
  const blob = new Blob([text], { type: mime + ";charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  showToast(`${filename} heruntergeladen ✓`, "ok");
}

function copyExport() {
  const { text } = getExportContent();
  navigator.clipboard
    .writeText(text)
    .then(() => showToast("In Zwischenablage kopiert ✓", "ok"))
    .catch(() => showToast("Kopieren fehlgeschlagen", "err"));
}

// Datei (v2 oder v3) → { data, dropped, range, has }. has nennt die
// Bereiche, die wirklich in der Datei standen; der Rest bleibt, wie er ist.
function readImport(file) {
  if (!isObj(file)) throw new Error("Ungültiges Format");

  if ("schemaVersion" in file) {
    if (asNum(file.schemaVersion, 0) > SCHEMA_VERSION)
      throw new Error("Die Datei stammt aus einer neueren Version.");
    if (file.schemaVersion !== SCHEMA_VERSION || !isObj(file.days))
      throw new Error("Ungültiges Format");
    const r = file.range;
    // Kaputter Zeitraum: nicht raten, sonst ersetzt ein Monat alles.
    if (
      r !== null &&
      r !== undefined &&
      !(isObj(r) && isDateKey(r.from) && isDateKey(r.to) && r.from <= r.to)
    )
      throw new Error("Ungültiger Zeitraum");
    const { data, dropped } = normalizeData(file);
    const range = r ? { from: r.from, to: r.to } : null;
    return {
      data,
      dropped,
      range,
      has: {
        settings: isObj(file.settings),
        vacation: isObj(file.vacation),
        weeks: isObj(file.weeks),
        today: "today" in file,
      },
    };
  }

  if (!Array.isArray(file.logs)) throw new Error("Ungültiges Format");
  const state = isObj(file.state) ? file.state : {};
  const { data, dropped, schoolCredit } = migrateV2({
    logs: file.logs,
    cfg: state.config,
    urlaub: state.urlaubstage,
    weekly: state.weeklyNotes,
    today: state.today,
  });
  if (isObj(state.config)) {
    // v2 kennt weder Kategorien noch Faecher.
    data.settings.taskCategories = S.settings.taskCategories;
    data.settings.subjects = S.settings.subjects;
  } else {
    data.settings = {
      ...S.settings,
      balance: {
        initialMinutes:
          S.settings.balance.initialMinutes + data.settings.balance.initialMinutes,
      },
    };
  }
  return {
    data: normalizeData(data).data,
    dropped,
    schoolCredit,
    range: null,
    has: {
      settings: true,
      vacation: true,
      weeks: isObj(state.weeklyNotes),
      today: "today" in state,
    },
  };
}

// Sound-Links werden beim Abspielen abgerufen. Aus einer fremden Datei
// verrieten sie deren Server IP-Adresse und Arbeitszeiten; neue Links
// kommen darum ausgeschaltet an und stehen in der Rueckfrage.
function newAudioUrls(audio) {
  const known = [S.settings.audio.normal, S.settings.audio.notify, S.settings.audio.overtime];
  return [audio.normal, audio.notify, audio.overtime].filter(
    (u, i, all) => u && !known.includes(u) && all.indexOf(u) === i,
  );
}

function doImport(evt) {
  const file = evt.target.files[0];
  if (!file || isLocked()) return;
  const r = new FileReader();
  r.onload = (e) => {
    try {
      const { data, dropped, range, has, schoolCredit } = readImport(JSON.parse(e.target.result));
      const count = Object.keys(data.days).length;
      const newUrls = has.settings ? newAudioUrls(data.settings.audio) : [];
      if (newUrls.length) data.settings.audio.enabled = false;
      const question = (range
        ? `${count} Einträge vom ${fmtDate(range.from)} bis ${fmtDate(range.to)} importieren?\n\n` +
          `Einträge in diesem Zeitraum werden ersetzt, alle anderen bleiben. ` +
          `Einstellungen, Urlaub und Wochenberichte werden überschrieben.`
        : `${count} Einträge importieren? Alle aktuellen Daten werden überschrieben.`) +
        (newUrls.length
          ? `\n\nDie Datei enthält neue Sound-Links. Sie bleiben ausgeschaltet, ` +
            `bis du Sounds in den Einstellungen aktivierst:\n${newUrls.join("\n")}`
          : "");
      if (!confirm(question)) return;

      if (range) {
        const next = {};
        Object.keys(S.days).forEach((date) => {
          if (!inRange(date, range)) next[date] = S.days[date];
        });
        S.days = { ...next, ...data.days };
      } else {
        S.days = data.days;
      }
      ["settings", "vacation", "weeks"].forEach((name) => {
        if (has[name]) S[name] = data[name];
      });
      // Ein Teilimport laesst den laufenden Tag in Ruhe.
      if (has.today && !range) saveToday(data.today);

      recalcZk();
      const ok = persist();
      // Jedes Einstellungsfeld traegt onchange="saveCfg()". Ohne loadCfg()
      // stehen dort noch die alten Werte, und die naechste Aenderung an
      // irgendeinem Feld haette den Import wieder ueberschrieben.
      loadCfg();
      updateSuggestions();
      showToday();
      applyBerichtsheftMode();
      renderAll();
      if (ok)
        showToast(
          `${count} Einträge importiert ✓` +
            schoolCreditText(schoolCredit) +
            (dropped ? ` — ${dropped} ungültige übersprungen` : ""),
          dropped ? "warn" : "ok",
        );
    } catch (err) {
      showToast("Import fehlgeschlagen: " + err.message, "err");
    }
  };
  r.readAsText(file);
  evt.target.value = "";
}

// Notausgang, wenn die App schreibgeschuetzt ist: alles Gespeicherte
// unveraendert als Datei.
function downloadRaw() {
  const dump = {};
  [...V2_KEYS, ...Object.values(KEYS)].forEach((k) => {
    const text = rawItem(k);
    if (text !== null) dump[k] = text;
  });
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(dump, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `clockout-rohdaten-${isoDate(new Date())}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

let toastTimer;
function showToast(msg, type = "ok") {
  const t = document.getElementById("toast");
  clearTimeout(toastTimer);
  t.textContent = msg;
  t.className = `toast ${type} show`;
  toastTimer = setTimeout(() => t.classList.remove("show"), 3000);
}

const TABS = ["today", "history", "export", "settings"];
function switchTab(name) {
  if (!TABS.includes(name)) return;

  TABS.forEach((t) => {
    document.getElementById("tab-" + t)?.classList.toggle("active", t === name);
  });

  // Zuordnung ueber data-tab statt ueber die DOM-Reihenfolge: ein
  // Umsortieren der Buttons hat den Zustand vorher stillschweigend
  // gegen die falschen Panes laufen lassen.
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    const aktiv = btn.dataset.tab === name;
    btn.classList.toggle("active", aktiv);
    btn.setAttribute("aria-selected", aktiv ? "true" : "false");
    // Roving tabindex: Tab springt in die Leiste hinein und wieder
    // heraus, innerhalb wird mit den Pfeiltasten gewechselt.
    btn.tabIndex = aktiv ? 0 : -1;
  });

  if (name === "history") renderHistory();
  if (name === "export") refreshPreview();
}

// Pfeiltasten / Pos1 / Ende in der Tab-Leiste (WAI-ARIA Tabs-Pattern).
function initTablistKeys() {
  const list = document.querySelector(".nav-tabs");
  if (!list) return;

  list.addEventListener("keydown", (e) => {
    const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
    if (!keys.includes(e.key)) return;

    const btns = Array.from(list.querySelectorAll(".tab-btn"));
    const cur = btns.findIndex((b) => b.dataset.tab === aktiverTab());
    if (cur === -1) return;

    let next = cur;
    if (e.key === "ArrowLeft") next = (cur - 1 + btns.length) % btns.length;
    else if (e.key === "ArrowRight") next = (cur + 1) % btns.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = btns.length - 1;

    e.preventDefault();
    switchTab(btns[next].dataset.tab);
    btns[next].focus();
  });
}

function aktiverTab() {
  return TABS.find((t) =>
    document.getElementById("tab-" + t)?.classList.contains("active"),
  );
}

document.addEventListener("keydown", (e) => {
  if (!e.altKey) return;
  switch (e.key) {
    case "s":
    case "S":
      e.preventDefault();
      logDay();
      break;
    case "e":
    case "E":
      e.preventDefault();
      doExport();
      break;
    case "n":
    case "N":
      e.preventDefault();
      document.getElementById("note").focus();
      break;
    case "1":
      e.preventDefault();
      switchTab("today");
      break;
    case "2":
      e.preventDefault();
      switchTab("history");
      break;
    case "3":
      e.preventDefault();
      switchTab("export");
      break;
    case "4":
      e.preventDefault();
      switchTab("settings");
      break;
  }
});

function renderAll() {
  renderKonten();
  renderWeekBars();
  renderRecent();
  renderHistory();
  renderWeeklyNote();
  if (document.getElementById("tab-export")?.classList.contains("active")) {
    refreshPreview();
  }
}

document.addEventListener("click", (e) => {
  const del = e.target.closest("[data-delete-day]");
  if (del) deleteDay(del.dataset.deleteDay);
  const edit = e.target.closest("[data-edit-day]");
  if (edit) editDay(edit.dataset.editDay);
});

// Dynamische Zeilen: Delegation statt onclick= (CSP der Erweiterung).
$id("taskList").addEventListener("input", handleTaskInput);
$id("taskList").addEventListener("click", (e) => {
  if (!e.target.closest("[data-remove]")) return;
  F.tasks.splice(+e.target.closest("[data-task]").dataset.task, 1);
  renderTaskRows();
  saveTodayForm();
});
$id("lessonList").addEventListener("input", handleLessonInput);
$id("lessonList").addEventListener("click", (e) => {
  if (!e.target.closest("[data-remove]")) return;
  F.lessons.splice(+e.target.closest("[data-lesson]").dataset.lesson, 1);
  renderLessonRows();
  suggestSchoolTimes();
  saveTodayForm();
});

// Aendert die Eingabezeile eine laufende Taetigkeit, folgt F.running.
[
  ["taskName", "text"],
  ["taskCategory", "category"],
  ["taskProject", "project"],
].forEach(([id, key]) => {
  $id(id).addEventListener("input", () => {
    if (!F.running) return;
    F.running[key] = val(id);
    saveTodayForm();
  });
});
["taskName", "taskMinutes", "taskProject", "taskWith"].forEach((id) => {
  $id(id).addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (!F.running) addTask();
  });
});

$id("entryDate").addEventListener("change", handleDateChange);
$id("fraction").addEventListener("change", handleWorkTypeChange);
$id("pause").addEventListener("input", function () {
  this.dataset.modified = "1";
});

["arrival", "soll", "pause"].forEach((id) => {
  const el = document.getElementById(id);
  if (el) el.addEventListener("input", computeTimer);
});

const endEl = document.getElementById("actualEnd");
if (endEl) {
  endEl.addEventListener("input", function () {
    this.dataset.modified = "1";
  });
}

function populateWorkTypes() {
  const sel = document.getElementById("workType");
  if (!sel) return;
  const prev = sel.value;
  sel.innerHTML = WORK_TYPES.map(
    (t) =>
      `<option value="${esc(t.value)}">${esc(`${t.emoji} ${t.label}`)}</option>`,
  ).join("");
  sel.value = WORK_TYPE_MAP.has(prev) ? prev : DEFAULT_TYPE;
}

const workTypeSelect = document.getElementById("workType");
if (workTypeSelect) {
  workTypeSelect.addEventListener("change", handleWorkTypeChange);
}

function addBreak(mins) {
  const pauseInput = document.getElementById("pause");
  let currentPause = parseInt(pauseInput.value, 10);
  if (isNaN(currentPause)) {
    currentPause = 0;
  }
  const newPause = currentPause + mins;
  const soll = parseFloat(document.getElementById("soll").value) || 8;
  if (newPause > soll * 60) {
    showToast("Pause kann nicht länger als die Sollzeit sein.", "warn");
    return;
  }
  pauseInput.value = newPause;
  pauseInput.dataset.modified = "1";
  saveTodayForm();
  computeTimer();
  showToast(mins + " Min Zusatzpause verbucht ✓", "ok");
}

document.getElementById("dateBadge").textContent =
  new Date().toLocaleDateString("de-DE", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

function checkStartOfDay() {
  if (!S.settings.autoStart || S.locked) return;

  const today = isoDate(new Date());
  const lastOpened = LS.get(KEYS.lastOpened, "");

  if (lastOpened !== today) {
    LS.set(KEYS.lastOpened, today);
    const exists = !!S.days[today];
    // Schon ueber das Popup gekommen? Dann steht die Ankunft bereits.
    const started = loadToday()?.date === today;
    if (!exists && !started) {
      const timeStr = hhmm(new Date());
      const arrEl = document.getElementById("arrival");
      if (arrEl) arrEl.value = timeStr;
      saveTodayForm();
      showToast(
        `Willkommen! Ankunft automatisch auf ${timeStr} gesetzt.`,
        "ok",
      );
    }
  }
}

// Werktage der letzten 14 Tage ohne Eintrag, fruehestens ab dem ersten erfassten Tag.
function missingWorkdays(days, now = new Date()) {
  const first = Object.keys(days).sort()[0];
  const out = [];
  for (let i = 14; i >= 1; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key = isoDate(d);
    if (first && key >= first && d.getDay() % 6 !== 0 && !days[key]) out.push(key);
  }
  return out;
}

function remindMissingDays() {
  const missing = missingWorkdays(S.days);
  if (!missing.length) return;
  const list = missing
    .map((k) =>
      new Date(k + "T00:00:00").toLocaleDateString("de-DE", {
        weekday: "short",
        day: "2-digit",
        month: "2-digit",
      }),
    )
    .join(", ");
  showToast(
    `${missing.length} ${missing.length === 1 ? "Werktag" : "Werktage"} ohne Eintrag: ${list}`,
    "warn",
  );
}

// Init
const brandSub = document.querySelector(".brand-sub");
if (brandSub) brandSub.textContent = `v${APP_VERSION} — Zeiterfassung`;

initTablistKeys();
populateWorkTypes();
loadCfg();
updateSuggestions();
recalcZk();
applyBerichtsheftMode();
showToday();
renderAll();
checkStartOfDay();

if (S.locked) {
  $id("lockBanner").hidden = false;
  $id("lockText").textContent =
    S.locked + " Deine Daten sind unverändert; es wird nichts gespeichert.";
} else if (LOADED.dropped) {
  showToast(
    `${LOADED.dropped} beschädigte Einträge übersprungen (Rohdaten in ${KEYS.rescue})`,
    "warn",
  );
} else if (STORE.migrated !== undefined) {
  showToast(
    `${STORE.migrated} Einträge auf das neue Datenformat umgestellt ✓` +
      schoolCreditText(STORE.schoolCredit) +
      (STORE.dropped ? ` — ${STORE.dropped} unlesbare übersprungen` : ""),
    STORE.dropped ? "warn" : "ok",
  );
} else {
  remindMissingDays();
}

// Formularaenderungen am laufenden Tag sofort sichern.
[
  "arrival",
  "soll",
  "pause",
  "actualEnd",
  "workType",
  "fraction",
  "adjMinutes",
  "adjReason",
  "note",
  "privateNote",
].forEach((id) => {
  const el = $id(id);
  el.addEventListener(el.tagName === "SELECT" ? "change" : "input", saveTodayForm);
});

// Das Popup der Firefox-Erweiterung schreibt in denselben Speicher.
// "storage" feuert nur in den anderen offenen Seiten, nie in der eigenen.
window.addEventListener("storage", (e) => {
  if (S.locked) return;
  const name = PERSISTED.find((n) => KEYS[n] === e.key);
  if (name) {
    S[name] = loadStore().data[name];
    recalcZk();
    if (name !== "days") loadCfg();
    updateSuggestions();
    applyBerichtsheftMode();
    renderAll();
  }
  // Nachtrag oder Bearbeitung im Formular nicht ueberschreiben.
  if (e.key === KEYS.today && isRunningDayForm()) {
    const t = loadToday();
    if (t) applyTodayState(t);
    else resetTodayForm();
  }
});
