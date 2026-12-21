// Automatisch erzeugt von build.py aus den on*-Attributen in
// src/index.html. Nicht von Hand bearbeiten.
"use strict";
function on(n, type, fn) {
  const el = document.querySelector('[data-cp-h="' + n + '"]');
  if (el) el.addEventListener(type, fn);
}

on(0, "click", function (event) {
  downloadRaw()
});
on(1, "click", function (event) {
  switchTab('today')
});
on(2, "click", function (event) {
  switchTab('history')
});
on(3, "click", function (event) {
  switchTab('export')
});
on(4, "click", function (event) {
  switchTab('settings')
});
on(5, "click", function (event) {
  cancelEdit()
});
on(6, "click", function (event) {
  addBreak(5)
});
on(7, "click", function (event) {
  addBreak(10)
});
on(8, "click", function (event) {
  addTask()
});
on(9, "click", function (event) {
  toggleTaskTimer()
});
on(10, "click", function (event) {
  addLesson()
});
on(11, "click", function (event) {
  logDay()
});
on(12, "click", function (event) {
  changeUrlaub(-1)
});
on(13, "click", function (event) {
  changeUrlaub(-0.5)
});
on(14, "click", function (event) {
  changeUrlaub(1)
});
on(15, "click", function (event) {
  switchTab('history')
});
on(16, "change", function (event) {
  saveWeeklyNote()
});
on(17, "click", function (event) {
  shiftMonth(-1)
});
on(18, "click", function (event) {
  shiftMonth(1)
});
on(19, "click", function (event) {
  histMonth = null;
                    renderHistory();
});
on(20, "click", function (event) {
  switchTab('export')
});
on(21, "click", function (event) {
  clearLogs()
});
on(22, "change", function (event) {
  refreshPreview()
});
on(23, "change", function (event) {
  refreshPreview()
});
on(24, "change", function (event) {
  refreshPreview()
});
on(25, "click", function (event) {
  doExport()
});
on(26, "click", function (event) {
  copyExport()
});
on(27, "click", function (event) {
  refreshPreview()
});
on(28, "click", function (event) {
  exportIHKWord()
});
on(29, "change", function (event) {
  doImport(event)
});
on(30, "click", function (event) {
  document.getElementById('importFile').click()
});
on(31, "click", function (event) {
  resetAll()
});
on(32, "change", function (event) {
  saveCfg()
});
on(33, "change", function (event) {
  saveCfg()
});
on(34, "change", function (event) {
  saveCfg()
});
on(35, "change", function (event) {
  saveCfg()
});
on(36, "change", function (event) {
  saveCfg()
});
on(37, "change", function (event) {
  saveCfg()
});
on(38, "change", function (event) {
  saveCfg()
});
on(39, "change", function (event) {
  saveCfg()
});
on(40, "change", function (event) {
  saveCfg()
});
on(41, "change", function (event) {
  saveCfg()
});
on(42, "change", function (event) {
  saveCfg()
});
on(43, "change", function (event) {
  saveCfg()
});
on(44, "change", function (event) {
  saveCfg()
});
on(45, "change", function (event) {
  saveCfg()
});
on(46, "change", function (event) {
  saveCfg()
});
on(47, "change", function (event) {
  saveCfg()
});
on(48, "change", function (event) {
  saveCfg()
});
on(49, "change", function (event) {
  saveCfg()
});
on(50, "change", function (event) {
  saveCfg()
});
on(51, "change", function (event) {
  saveCfg()
});
