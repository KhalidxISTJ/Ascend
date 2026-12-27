// =====================================================
// WEEKLY REVIEW (Misc tab + one line on Home)
// Looks back at a week (Monday to Sunday) and asks for one thing to fix in the next one.
// Synced as "weeklyReviews" (see SYNC_FEATURES), saved as "<email>_weeklyReviews":
// { goals: "", weeks: { "<Monday>": { well, fix, how, kept, savedAt } } }
// The numbers are worked out from the quests every time. This page never saves the quest list.
// =====================================================
(function () {
  const USER = localStorage.getItem("currentUserEmail");
  const KEY = USER + "_weeklyReviews";
  const page = document.getElementById("rvPage");
  const homeLine = document.getElementById("weekLine");
  const $ = (id) => document.getElementById(id);
  let ready = false;

  // ---------- dates ----------

  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const keyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const fromKey = (key) => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d); };
  const isKey = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const mondayOf = (d) => addDays(d, -((d.getDay() + 6) % 7));
  const short = (d) => d.toLocaleDateString([], { month: "short", day: "numeric" });

  // ---------- data ----------

  function read(name, fallback) {
    try {
      return JSON.parse(localStorage.getItem(`${USER}_${name}`)) || fallback;
    } catch (e) {
      return fallback;
    }
  }

  function load() {
    const data = read("weeklyReviews", {});
    return { goals: typeof data.goals === "string" ? data.goals : "", weeks: data.weeks && typeof data.weeks === "object" ? data.weeks : {} };
  }

  function save(data) {
    localStorage.setItem(KEY, JSON.stringify(data));
    localStorage.setItem(KEY + "_modifiedAt", String(Date.now()));
    if (typeof syncPush === "function") syncPush();
  }

  const questList = () => { const list = read("savedQuests", []); return Array.isArray(list) ? list.filter(Boolean) : []; };
  const isSkill = (q) => q.attachedTo !== undefined && q.attachedTo !== null && q.attachedTo !== "";

  // Was this daily or weekly quest planned on that day?
  function planned(quest, date) {
    const key = keyOf(date);
    if (quest.createdAt > 1e12 && key < keyOf(new Date(quest.createdAt))) return false;
    if (isKey(quest.hiddenUntil) && key < quest.hiddenUntil) return false;
    if (quest.recurring === "daily") return true;
    if (quest.repeatDays && quest.repeatDays.length) return quest.repeatDays.includes(date.getDay());
    return isKey(quest.dueDate) ? fromKey(quest.dueDate).getDay() === date.getDay() : true;
  }

  // Each daily/weekly quest with its 7 days: "done", "missed" or "" (not planned, or still to come)
  function weekOf(monday) {
    const today = keyOf(new Date());
    const quests = questList();
    const rows = quests.filter((q) => !isSkill(q) && (q.recurring === "daily" || q.recurring === "weekly")).map((quest) => {
      const days = [0, 1, 2, 3, 4, 5, 6].map((i) => {
        const date = addDays(monday, i);
        const key = keyOf(date);
        if (quest.history && quest.history[key] === true) return "done";
        // Today still counts as open, not as missed
        return key < today && planned(quest, date) ? "missed" : "";
      });
      const done = days.filter((d) => d === "done").length;
      return { quest, days, done, total: done + days.filter((d) => d === "missed").length };
    }).filter((r) => r.total);

    const sum = (list) => ({ done: list.reduce((n, r) => n + r.done, 0), total: list.reduce((n, r) => n + r.total, 0) });
    let focus = 0;
    quests.forEach((q) => { for (let i = 0; i < 7; i++) focus += Number((q.focusByDay || {})[keyOf(addDays(monday, i))]) || 0; });
    return { rows, all: sum(rows), prayers: sum(rows.filter((r) => r.quest.isPrayer)), focus };
  }

  function hours(seconds) {
    const m = Math.round(seconds / 60);
    return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
  }

  // ---------- Home: one line ----------

  // Sunday and Monday: the review is waiting. Rest of the week: what he chose to fix.
  function drawHome() {
    const now = new Date();
    const { weeks } = load();
    const thisWeek = mondayOf(now);
    const lastKey = keyOf(addDays(thisWeek, -7));
    const saved = (key) => !!(weeks[key] && weeks[key].fix);
    const waiting = (now.getDay() === 0 && !saved(keyOf(thisWeek))) || (now.getDay() === 1 && !saved(lastKey));
    const fix = saved(lastKey) ? weeks[lastKey].fix : "";
    homeLine.hidden = !waiting && !fix;
    homeLine.textContent = waiting ? "📋 Your weekly review is ready" : `🔧 This week: ${fix}`;
  }

  // ---------- page ----------

  let monday = null;
  let dirty = false; // something typed that is not saved yet

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function dots(row) {
    const box = el("span", "rv-dots");
    row.days.forEach((d) => box.appendChild(el("i", d)));
    box.setAttribute("aria-hidden", "true");
    return box;
  }

  function questRow(row) {
    const line = el("div", "rv-row");
    line.append(el("span", "rv-name", row.quest.name), dots(row), el("span", "rv-count", `${row.done}/${row.total}`));
    return line;
  }

  function card(title, ...children) {
    const c = el("section", "rv-card");
    c.append(el("h3", "", title), ...children);
    return c;
  }

  function drawNumbers() {
    const box = $("rvNumbers");
    box.innerHTML = "";
    const now = weekOf(monday);
    const before = weekOf(addDays(monday, -7));

    if (!now.all.total && !now.focus) {
      box.appendChild(el("p", "rv-muted", "Nothing to show for this week."));
    } else {
      const percent = (s) => Math.round((s.done / s.total) * 100);
      const big = el("div", "rv-big");
      if (now.all.total) big.append(el("strong", "", `${percent(now.all)}%`), el("span", "", `${now.all.done} of ${now.all.total} daily and weekly quests`));
      const facts = [];
      if (now.all.total && before.all.total) {
        const change = percent(now.all) - percent(before.all);
        facts.push(change === 0 ? "Same as the week before" : `${Math.abs(change)} points ${change > 0 ? "better" : "lower"} than the week before`);
      }
      if (now.prayers.total) facts.push(`Prayers: ${now.prayers.done} of ${now.prayers.total}`);
      const library = typeof ascendLibraryWeek === "function" ? ascendLibraryWeek(monday) : "";
      if (library) facts.push(library);
      const phone = typeof ascendPhoneWeek === "function" ? ascendPhoneWeek(monday) : "";
      if (phone) facts.push(phone);
      if (now.focus || before.focus) facts.push(`Focus timer: ${hours(now.focus)} (week before: ${hours(before.focus)})`);
      box.appendChild(card("The week", big, ...facts.map((f) => el("p", "", f))));
    }

    const parents = new Set(questList().filter(isSkill).map((q) => String(q.attachedTo)));
    const practice = now.rows.filter((r) => parents.has(String(r.quest.createdAt)) || /practice/i.test(r.quest.name));
    if (practice.length) box.appendChild(card("Practice", ...practice.map(questRow)));

    const others = now.rows.filter((r) => !r.quest.isPrayer);
    const missed = others.filter((r) => r.total - r.done >= 2).sort((a, b) => (b.total - b.done) - (a.total - a.done) || a.done - b.done).slice(0, 3);
    if (missed.length) box.appendChild(card("Missed most", ...missed.map(questRow)));
    const kept = others.filter((r) => r.total >= 3 && r.done === r.total);
    if (kept.length) box.appendChild(card("Never missed", el("p", "", kept.map((r) => r.quest.name).join(", "))));

    if (now.rows.length) {
      const more = el("details", "rv-card");
      more.append(el("summary", "", `All ${now.rows.length} quests`), ...now.rows.map(questRow));
      box.appendChild(more);
    }

    // What is coming: only makes sense while this week is the current one
    if (keyOf(monday) === keyOf(mondayOf(new Date()))) {
      const today = keyOf(new Date());
      const until = keyOf(addDays(monday, 13));
      const list = read("deadlines", []);
      const due = (Array.isArray(list) ? list : []).filter((d) => d && isKey(d.date) && !d.doneAt && d.date <= until).sort((a, b) => a.date.localeCompare(b.date));
      const link = el("a", "rv-link", due.length ? "Open Due dates" : "Nothing due. Add due dates");
      link.href = "deadlines.html";
      box.appendChild(card("Due until next Sunday", ...due.map((d) => {
        const line = el("div", "rv-row");
        line.append(el("span", "rv-name", `${d.exam ? "📝 " : ""}${d.title}${d.course ? ` (${d.course})` : ""}`), el("span", "rv-count", d.date < today ? "Late" : fromKey(d.date).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })));
        return line;
      }), link));
    }
  }

  function drawLastFix() {
    const box = $("rvLast");
    const { weeks } = load();
    const last = weeks[keyOf(addDays(monday, -7))];
    box.innerHTML = "";
    if (!last || !last.fix) return;
    const own = weeks[keyOf(monday)] || {};
    const row = el("div", "rv-chips");
    [["yes", "Yes"], ["partly", "Partly"], ["no", "No"]].forEach(([value, text]) => {
      const b = el("button", "rv-btn", text);
      b.type = "button";
      b.disabled = !ready;
      b.setAttribute("aria-pressed", String(own.kept === value));
      b.onclick = () => {
        const data = load();
        const key = keyOf(monday);
        data.weeks[key] = { ...(data.weeks[key] || {}), kept: value };
        save(data);
        drawLastFix();
      };
      row.appendChild(b);
    });
    box.appendChild(card("Did you fix it?", el("p", "rv-strong", last.fix), ...(last.how ? [el("p", "rv-muted", last.how)] : []), row));
  }

  function drawForm() {
    const data = load();
    const own = data.weeks[keyOf(monday)] || {};
    $("rvWell").value = own.well || "";
    $("rvFix").value = own.fix || "";
    $("rvHow").value = own.how || "";
    $("rvSaid").textContent = own.fix ? "Saved." : "";
    dirty = false;
  }

  function drawGoals() {
    const { goals } = load();
    const box = $("rvGoals");
    box.innerHTML = "";
    const lines = goals.split("\n").map((g) => g.trim()).filter(Boolean);
    if (lines.length) {
      const list = el("ul");
      lines.forEach((g) => list.appendChild(el("li", "", g)));
      box.appendChild(list);
    } else {
      box.appendChild(el("p", "rv-muted", "Write your goals for the year, so you see them every week."));
    }
    $("rvGoalsEdit").textContent = lines.length ? "Edit" : "Add goals";
  }

  function draw() {
    const current = keyOf(monday) === keyOf(mondayOf(new Date()));
    $("rvTitle").textContent = `${short(monday)} – ${short(addDays(monday, 6))}`;
    $("rvNext").disabled = current;
    ["rvSave", "rvGoalsEdit", "rvGoalsSave"].forEach((id) => { $(id).disabled = !ready; });
    drawLastFix();
    drawNumbers();
    drawGoals();
    if (!dirty) drawForm(); // never wipe what is being typed
  }

  function go(weeks) {
    if (dirty && !confirm("You have not saved this review. Leave it?")) return;
    dirty = false;
    monday = addDays(monday, weeks * 7);
    draw();
    window.scrollTo(0, 0);
  }

  function initPage() {
    const now = new Date();
    monday = mondayOf(now);
    const last = addDays(monday, -7);
    const lastSaved = load().weeks[keyOf(last)];
    if (now.getDay() === 1 && !(lastSaved && lastSaved.fix)) monday = last; // forgot it on Sunday

    $("rvBack").onclick = () => go(-1);
    $("rvNext").onclick = () => go(1);
    $("rvForm").oninput = () => { dirty = true; $("rvSaid").textContent = ""; $("rvError").textContent = ""; };
    $("rvForm").onsubmit = (e) => {
      e.preventDefault();
      if (!ready) return;
      const fix = $("rvFix").value.trim();
      if (!fix) { $("rvError").textContent = "Pick one thing to fix."; $("rvFix").focus(); return; }
      const data = load();
      const key = keyOf(monday);
      data.weeks[key] = { ...(data.weeks[key] || {}), well: $("rvWell").value.trim(), fix, how: $("rvHow").value.trim(), savedAt: Date.now() };
      save(data);
      dirty = false;
      $("rvError").textContent = "";
      $("rvSaid").textContent = "Saved. Home shows it all next week.";
    };
    window.addEventListener("beforeunload", (e) => { if (dirty) e.preventDefault(); });

    const editor = $("rvGoalsForm");
    $("rvGoalsEdit").onclick = () => {
      editor.hidden = !editor.hidden;
      if (editor.hidden) return;
      $("rvGoalsText").value = load().goals;
      $("rvGoalsText").focus();
    };
    editor.onsubmit = (e) => {
      e.preventDefault();
      if (!ready) return;
      save({ ...load(), goals: $("rvGoalsText").value.trim() });
      editor.hidden = true;
      drawGoals();
    };
  }

  // ---------- start ----------

  if (!page && !homeLine) return;
  if (page) initPage();
  const refresh = () => { if (page) draw(); if (homeLine) drawHome(); };
  // Redraws by itself when data from another device arrives, so typing is never lost to a reload
  const live = (window.ascendLiveLabels = window.ascendLiveLabels || new Set());
  if (page) Object.keys(SYNC_FEATURES).forEach((label) => live.add(label));
  else live.add("weeklyReviews");
  document.addEventListener("dataPulled", refresh);
  window.addEventListener("storage", (e) => { if (e.key === KEY || e.key === `${USER}_savedQuests`) refresh(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  refresh();
  // Saving waits for the first sync, so a new device can't replace old reviews with an empty list
  const start = () => { ready = true; refresh(); };
  if (typeof whenSyncReady === "function") whenSyncReady(start);
  else start();
})();
