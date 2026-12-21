// Uhr fuer die Screenshots auf heute 13:07:12 stellen.
(function () {
  const RealDate = Date;
  const t = new RealDate(); t.setHours(13, 7, 12, 0);
  const OFFSET = t.getTime() - RealDate.now();
  class FakeDate extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + OFFSET); }
    static now() { return RealDate.now() + OFFSET; }
  }
  window.Date = FakeDate;
})();
// Nur fuer Store-Screenshots: Demo-Daten vor core.js in localStorage legen.
(function () {
  const p = (n) => String(n).padStart(2, "0");
  const iso = (d) => d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  const now = new Date();
  const T = (minutes, category, text) => ({ minutes, category, text });
  const work = [
    [T(105, "admin", "Angebote für Serverhardware verglichen"), T(130, "support", "Ticket-Queue abgearbeitet")],
    [T(180, "network", "Netzwerkdokumentation aktualisiert"), T(80, "admin", "Teammeeting")],
    [T(150, "clients", "Client-Rollout vorbereitet"), T(45, "support", "Backup-Prüfung")],
    [T(240, "network", "Firewall-Regeln überarbeitet")],
  ];
  const lessons = [
    { subject: "Systemtechnik Linux", from: "07:45", to: "09:15", periods: 2, topics: ["mount-Befehl"] },
    { subject: "Netzwerktechnik", from: "09:35", to: "11:05", periods: 2, topics: ["ACL", "Campus-LANs"] },
  ];
  const plan = [["07:45","16:30",45],["08:00","16:45",30],["07:30","16:00",30],["08:15","17:20",30],["07:50","15:55",30],["08:00","16:30",30],["07:40","16:50",45],["08:05","16:20",30],["07:55","16:40",30],["08:10","17:05",30],["07:35","15:50",30],["08:00","16:35",30]];
  const days = {};
  let d = new Date(now); let i = 0;
  while (i < plan.length) {
    d.setDate(d.getDate() - 1);
    if (d.getDay() === 0 || d.getDay() === 6) continue;
    const [start, end, breakMinutes] = plan[i];
    const project = i % 3 ? "IT-Betrieb" : "PRJ-42";
    const base = { targetMinutes: 480, note: "", privateNote: "", createdAt: d.getTime(), updatedAt: d.getTime() };
    days[iso(d)] = i % 5 === 3
      ? { type: "school", start: "07:45", end: "11:05", breakMinutes: 20, lessons, ...base }
      : { type: i % 4 === 1 ? "homeoffice" : "office", start, end, breakMinutes, tasks: work[i % work.length].map((t) => ({ ...t, project })), ...base };
    i++;
  }
  const arrD = new Date(now); arrD.setHours(7, 48, 0, 0);
  const set = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  set("cp3_meta", { schemaVersion: 3, migratedFrom: null, migratedAt: null });
  set("cp3_settings", {
    defaults: { start: "08:00", targetMinutes: 480, breakMinutes: 30 },
    balance: { initialMinutes: 95 },
    profile: { name: "Alex Muster", trainer: "Sam Beispiel", occupation: "Fachinformatiker/in Systemintegration", company: "Beispiel GmbH", department: "IT" },
    berichtsheft: { enabled: true },
    projects: ["PRJ-42", "IT-Betrieb"],
    taskCategories: [{ id: "network", label: "Netzwerk" }, { id: "support", label: "Support" }, { id: "clients", label: "Clients" }, { id: "admin", label: "Verwaltung" }],
    subjects: ["Systemtechnik Linux", "Netzwerktechnik"],
    audio: { enabled: false, normal: "", notify: "", overtime: "" },
    autoStart: false,
  });
  set("cp3_vacation", { [now.getFullYear()]: { entitlementDays: 30, carryOverDays: 0, adjustmentDays: -6.5 } });
  set("cp3_weeks", {});
  set("cp3_days", days);
  set("cp3_last_opened", iso(now));
  set("cp3_today", { date: iso(now), type: "office", start: p(arrD.getHours()) + ":" + p(arrD.getMinutes()), targetMinutes: 480, breakMinutes: 30, tasks: [{ ...T(70, "support", "Druckerwarteschlange repariert"), project: "IT-Betrieb" }], note: "", privateNote: "", runningTask: { text: "Server-Updates eingespielt", category: "clients", project: "IT-Betrieb", startedAt: now.getTime() - 23 * 60000 - 17000 } });
  const tab = new URLSearchParams(location.search).get("tab");
  addEventListener("load", () => {
    if (typeof _computeTimer === "function") _computeTimer();
    if (tab && typeof switchTab === "function") switchTab(tab);
  });
})();
