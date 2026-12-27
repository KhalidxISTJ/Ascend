// =====================================================
// DUE DATES (Misc tab + "Due soon" on Home)
// Homework and exams from the syllabi. Synced as "deadlines" (see SYNC_FEATURES).
// Saved as "<email>_deadlines": [{ id, course, title, date: "YYYY-MM-DD", time: "HH:MM" or "", exam, doneAt }]
// The phone reminds at 5 PM three days before and the day before (ids 90200-90299).
// =====================================================
(function () {
  const USER = localStorage.getItem("currentUserEmail");
  const KEY = USER + "_deadlines";
  const HOME_DAYS = 14;  // Home shows what is due in the next two weeks
  const HOME_COUNT = 3;
  const REMIND_DAYS = [3, 1];
  const REMIND_HOUR = 17;
  const ID_BASE = 90200;
  const ID_COUNT = 100;
  const DAY = 86400000;
  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

  const page = document.getElementById("dlList");
  const homeCard = document.getElementById("dueSoonCard");
  let ready = false;

  // ---------- saving ----------

  function load() {
    try {
      const list = JSON.parse(localStorage.getItem(KEY) || "[]");
      return Array.isArray(list) ? list.filter((d) => d && d.title && /^\d{4}-\d{2}-\d{2}$/.test(d.date)) : [];
    } catch (e) {
      return [];
    }
  }

  function save(list) {
    localStorage.setItem(KEY, JSON.stringify(list));
    localStorage.setItem(KEY + "_modifiedAt", String(Date.now()));
    if (typeof syncPush === "function") syncPush();
    render();
    scheduleReminders();
  }

  // ---------- dates ----------

  const pad = (n) => String(n).padStart(2, "0");
  const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dayOf = (key) => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d); };
  const today = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
  const daysLeft = (item) => Math.round((dayOf(item.date) - today()) / DAY);
  const order = (a, b) => (a.date + (a.time || "99")).localeCompare(b.date + (b.time || "99")) || a.id - b.id;

  function isLate(item) {
    const left = daysLeft(item);
    if (left !== 0 || !item.time) return left < 0;
    const [h, m] = item.time.split(":").map(Number);
    return new Date() > new Date(new Date().setHours(h, m, 59, 0));
  }

  function whenText(item) {
    const left = daysLeft(item);
    if (isLate(item)) return left === 0 ? "Late today" : left === -1 ? "1 day late" : `${-left} days late`;
    return left === 0 ? "Today" : left === 1 ? "Tomorrow" : `In ${left} days`;
  }

  function dateText(item) {
    const text = dayOf(item.date).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
    if (!item.time) return text;
    const [h, m] = item.time.split(":").map(Number);
    return `${text}, ${new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
  }

  // "2/5", "2/5/27", "2027-02-05", "Feb 5", "February 5, 2027", with an optional "11:59 PM" after it
  function parseDate(text) {
    let rest = text.trim().toLowerCase();
    let time = "";
    const t = rest.match(/(?:\bat\s+)?\b(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\.?$/) || rest.match(/(?:\bat\s+)?\b(\d{1,2}):(\d{2})$/);
    if (t) {
      let h = Number(t[1]);
      const m = Number(t[2] || 0);
      if (m > 59 || (t[3] ? h < 1 || h > 12 : h > 23)) return null;
      if (t[3]) h = (h % 12) + (t[3] === "p" ? 12 : 0);
      time = `${pad(h)}:${pad(m)}`;
      rest = rest.slice(0, t.index).replace(/[\s,]+$/, "");
    }
    rest = rest.replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s+/, "");
    let y, m, d, hit;
    if ((hit = rest.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) [y, m, d] = hit.slice(1).map(Number);
    else if ((hit = rest.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?$/))) { m = +hit[1]; d = +hit[2]; y = hit[3] && +hit[3]; }
    else if ((hit = rest.match(/^([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?$/))) {
      m = MONTHS.indexOf(hit[1].slice(0, 3)) + 1; d = +hit[2]; y = hit[3] && +hit[3];
    } else return null;
    if (y && y < 100) y += 2000;
    if (!y) {
      // No year: this year, or next year when that day is long gone (a January date typed in December)
      y = new Date().getFullYear();
      if (today() - new Date(y, m - 1, d) > 120 * DAY) y++;
    }
    const date = new Date(y, m - 1, d);
    if (!m || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
    return { date: keyOf(date), time };
  }

  // One line: "Chem | Lab report 1 | 2/5". The word exam, midterm, test, quiz or final marks it as an exam.
  const looksLikeExam = (title) => /\b(exam|midterm|test|quiz|final)\b/i.test(title);

  function parseLine(line) {
    const parts = line.split("|").map((p) => p.trim());
    if (parts.length !== 3 || !parts[1]) return null;
    const when = parseDate(parts[2]);
    return when && { course: parts[0], title: parts[1], ...when, exam: looksLikeExam(parts[1]) };
  }

  // ---------- reminders (phone app only) ----------

  let busy = false;
  let again = false;

  async function scheduleReminders() {
    const notifier = typeof Capacitor !== "undefined" && Capacitor.Plugins && Capacitor.Plugins.LocalNotifications;
    if (!notifier || !notifier.schedule) return;
    if (busy) { again = true; return; }
    busy = true;
    try {
      const pending = await notifier.getPending();
      const ours = pending.notifications.filter((n) => n.id >= ID_BASE && n.id < ID_BASE + ID_COUNT).map((n) => ({ id: n.id }));
      if (ours.length) await notifier.cancel({ notifications: ours });

      let enabled = true;
      try { enabled = (JSON.parse(localStorage.getItem(USER + "_notifSettings")) || {}).enabled !== false; } catch (e) { }
      const permission = await notifier.checkPermissions();
      if (!enabled || permission.display !== "granted") return;

      const planned = [];
      load().filter((d) => !d.doneAt).forEach((item) => REMIND_DAYS.forEach((before) => {
        const day = dayOf(item.date);
        const at = new Date(day.getFullYear(), day.getMonth(), day.getDate() - before, REMIND_HOUR, 0, 0);
        if (at.getTime() <= Date.now() + 5000) return;
        planned.push({
          title: `${item.exam ? "📝" : "📚"} ${before === 1 ? "Tomorrow" : `In ${before} days`}: ${item.title}`,
          body: [item.course, dateText(item)].filter(Boolean).join(" · "),
          schedule: { at, allowWhileIdle: true },
        });
      }));
      planned.sort((a, b) => a.schedule.at - b.schedule.at);
      const notifications = planned.slice(0, ID_COUNT).map((n, i) => ({ id: ID_BASE + i, ...n }));
      if (notifications.length) await notifier.schedule({ notifications });
    } catch (error) {
      console.error("Due date reminders failed:", error);
    } finally {
      busy = false;
      if (again) { again = false; scheduleReminders(); }
    }
  }

  // ---------- drawing ----------

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function btn(text, onclick, cls) {
    const b = el("button", "dl-btn" + (cls ? " " + cls : ""), text);
    b.type = "button";
    b.onclick = onclick;
    return b;
  }

  function urgency(item) {
    if (item.doneAt) return "";
    return isLate(item) ? " dl-late" : daysLeft(item) <= 1 ? " dl-now" : daysLeft(item) <= 3 ? " dl-soon" : "";
  }

  function row(item, withEdit) {
    const r = el("div", "dl-row" + urgency(item) + (item.doneAt ? " dl-done" : ""));
    const label = el("label", "dl-main-part");
    const box = el("input");
    box.type = "checkbox";
    box.checked = !!item.doneAt;
    box.disabled = !ready;
    box.onchange = () => {
      const list = load();
      const found = list.find((d) => d.id === item.id);
      if (found) found.doneAt = box.checked ? Date.now() : 0;
      save(list);
    };
    const text = el("span", "dl-text");
    text.append(el("span", "dl-title", (item.exam ? "📝 " : "") + item.title), el("span", "dl-sub", [item.course, dateText(item)].filter(Boolean).join(" · ")));
    label.append(box, text);
    r.append(label);
    if (!item.doneAt) r.append(el("span", "dl-when", whenText(item)));
    if (withEdit) {
      const edit = btn("Edit", () => openForm(item));
      edit.disabled = !ready;
      r.append(edit);
    }
    return r;
  }

  function renderHome() {
    const open = load().filter((d) => !d.doneAt && daysLeft(d) <= HOME_DAYS).sort(order);
    homeCard.hidden = open.length === 0;
    const box = document.getElementById("dueSoon");
    box.innerHTML = "";
    open.slice(0, HOME_COUNT).forEach((d) => box.appendChild(row(d, false)));
    const more = document.getElementById("dueSoonMore");
    more.textContent = open.length > HOME_COUNT ? `+${open.length - HOME_COUNT} more` : "See all";
  }

  function renderPage() {
    const list = load().sort(order);
    const open = list.filter((d) => !d.doneAt);
    const done = list.filter((d) => d.doneAt).sort((a, b) => b.doneAt - a.doneAt);
    const wasOpen = !!page.querySelector("details[open]");
    page.innerHTML = "";
    if (!list.length) page.appendChild(el("p", "dl-muted", "Nothing here yet. Tap + Add for one, or Paste a list to put in a whole syllabus."));
    else if (!open.length) page.appendChild(el("p", "dl-muted", "Everything is done."));
    [
      ["Late", open.filter(isLate)],
      ["Next 7 days", open.filter((d) => !isLate(d) && daysLeft(d) <= 7)],
      ["Later", open.filter((d) => daysLeft(d) > 7)],
    ].forEach(([title, items]) => {
      if (!items.length) return;
      page.appendChild(el("h3", "dl-head", title));
      items.forEach((d) => page.appendChild(row(d, true)));
    });
    if (done.length) {
      const more = el("details");
      more.open = wasOpen;
      more.appendChild(el("summary", "dl-head", `Done (${done.length})`));
      done.forEach((d) => more.appendChild(row(d, true)));
      page.appendChild(more);
    }
    document.getElementById("dlAdd").disabled = document.getElementById("dlPaste").disabled = !ready;
  }

  function render() {
    if (homeCard) renderHome();
    if (page) renderPage();
  }

  // ---------- pop-ups (Due dates page only) ----------

  const modal = document.getElementById("dlModal");

  function closeModal() {
    modal.hidden = true;
    modal.innerHTML = "";
  }

  function openModal(title) {
    modal.innerHTML = "";
    const box = el("form", "dl-box");
    box.noValidate = true;
    box.appendChild(el("h3", "", title));
    modal.appendChild(box);
    modal.hidden = false;
    return box;
  }

  function field(box, text, type) {
    const input = el(type === "textarea" ? "textarea" : "input");
    if (type !== "textarea") input.type = type;
    const label = el("label", "", text);
    label.appendChild(input);
    box.appendChild(label);
    return input;
  }

  function openForm(item) {
    const box = openModal(item ? "Edit" : "New due date");
    const title = field(box, "What is due?", "text");
    title.maxLength = 120;
    title.value = item ? item.title : "";
    const course = field(box, "Class (optional)", "text");
    course.maxLength = 40;
    course.value = item ? item.course || "" : "";
    const known = el("datalist");
    known.id = "dlCourses";
    [...new Set(load().map((d) => d.course).filter(Boolean))].forEach((c) => { const o = el("option"); o.value = c; known.appendChild(o); });
    course.setAttribute("list", known.id);
    box.appendChild(known);
    const date = field(box, "Date", "date");
    date.value = item ? item.date : "";
    const time = field(box, "Time (optional)", "time");
    time.value = item ? item.time || "" : "";
    const examLabel = el("label", "dl-check");
    const exam = el("input");
    exam.type = "checkbox";
    exam.checked = !!(item && item.exam);
    examLabel.append(exam, document.createTextNode("It's an exam or quiz"));
    box.appendChild(examLabel);
    if (!item) title.oninput = () => { exam.checked = looksLikeExam(title.value); };
    const error = el("div", "dl-error");
    error.setAttribute("aria-live", "polite");
    box.appendChild(error);

    const actions = el("div", "dl-actions");
    const ok = btn("Save", null, "dl-primary");
    ok.type = "submit";
    actions.append(ok, btn("Cancel", closeModal));
    if (item) {
      actions.append(btn("Delete", () => {
        if (!confirm(`Delete "${item.title}"?`)) return;
        closeModal();
        save(load().filter((d) => d.id !== item.id));
      }, "dl-danger"));
    }
    box.appendChild(actions);
    box.onsubmit = (e) => {
      e.preventDefault();
      const name = title.value.trim();
      if (!name) { error.textContent = "Write what is due."; return; }
      if (!date.value) { error.textContent = "Pick a date."; return; }
      const list = load();
      const data = { title: name, course: course.value.trim(), date: date.value, time: time.value, exam: exam.checked };
      const found = item && list.find((d) => d.id === item.id);
      if (found) Object.assign(found, data);
      else list.push({ id: Date.now(), ...data, doneAt: 0 });
      closeModal();
      save(list);
    };
    title.focus();
  }

  function openPaste() {
    const box = openModal("Paste a list");
    box.appendChild(el("p", "dl-muted", "One per line: Class | What | Date"));
    box.appendChild(el("p", "dl-muted dl-example", "Chem | Lab report 1 | Feb 5 11:59 PM\nPrecalc | Exam 1 | 2/18"));
    const text = field(box, "Your list", "textarea");
    text.rows = 7;
    const error = el("div", "dl-error");
    error.setAttribute("aria-live", "polite");
    box.appendChild(error);
    const actions = el("div", "dl-actions");
    const ok = btn("Add all", null, "dl-primary");
    ok.type = "submit";
    actions.append(ok, btn("Cancel", closeModal));
    box.appendChild(actions);
    box.onsubmit = (e) => {
      e.preventDefault();
      const lines = text.value.split("\n").map((l) => l.trim()).filter(Boolean);
      if (!lines.length) { error.textContent = "Paste at least one line."; return; }
      const list = load();
      const same = (a, b) => a.date === b.date && ["title", "course"].every((k) => (a[k] || "").toLowerCase() === (b[k] || "").toLowerCase());
      const bad = [];
      let added = 0;
      let skipped = 0;
      lines.forEach((line, i) => {
        const item = parseLine(line);
        if (!item) bad.push(line);
        else if (list.some((d) => same(d, item))) skipped++;
        else { list.push({ id: Date.now() + i, ...item, doneAt: 0 }); added++; }
      });
      if (added) save(list);
      const said = `${added} added` + (skipped ? `, ${skipped} already there` : "");
      if (!bad.length) { closeModal(); document.getElementById("dlSaid").textContent = said + "."; return; }
      // Lines it can't read stay in the box so they can be fixed
      text.value = bad.join("\n");
      error.textContent = `${said}. Can't read the ${bad.length === 1 ? "line" : bad.length + " lines"} still in the box. Check the | signs and the date.`;
    };
    text.focus();
  }

  if (page) {
    document.getElementById("dlAdd").onclick = () => openForm(null);
    document.getElementById("dlPaste").onclick = openPaste;
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !modal.hidden) closeModal(); });
  }

  // Changes from another device or tab redraw instead of reloading the page
  if (page || homeCard) {
    (window.ascendLiveLabels = window.ascendLiveLabels || new Set()).add("deadlines");
    const changed = () => { render(); scheduleReminders(); };
    document.addEventListener("dataPulled", changed);
    window.addEventListener("storage", (e) => { if (e.key === KEY) changed(); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) render(); });
    render();
    // Editing waits for the first sync, so a new device can't replace the list with an empty one
    const start = () => { ready = true; changed(); };
    if (typeof whenSyncReady === "function") whenSyncReady(start);
    else start();
  }
})();
