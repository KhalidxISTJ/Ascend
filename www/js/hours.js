// =====================================================
// LIBRARY HOURS (Misc tab + a small link on Home)
// Tap when arriving and when leaving. Counts each week (Monday to Sunday) against a goal.
// Synced as "libraryHours" (see SYNC_FEATURES), saved as "<email>_libraryHours":
// { goal, from: "YYYY-MM-DD", until: "" or "YYYY-MM-DD", running: start ms or 0, sessions: [{ id, start, end }] }
// The phone reminds on Sunday at 2 PM if the week's goal is not reached (ids 90300-90301).
// =====================================================
(function () {
  const USER = localStorage.getItem("currentUserEmail");
  const KEY = USER + "_libraryHours";
  const DEFAULTS = { goal: 8, from: "2027-01-25", until: "", running: 0, sessions: [] };
  const MINUTE = 60000;
  const HOUR = 60 * MINUTE;
  const TOO_LONG = 6 * HOUR; // still "in the library" after this: he most likely forgot to tap Leave
  const MAX_SESSION = 14 * HOUR;
  const ID_BASE = 90300;
  const page = document.getElementById("lhPage");
  const homeLink = document.getElementById("libraryChip");
  const $ = (id) => document.getElementById(id);
  let ready = false;

  // ---------- data ----------

  const isKey = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

  function load() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(KEY)); } catch (e) { }
    const data = { ...DEFAULTS, ...(raw && typeof raw === "object" ? raw : {}) };
    data.goal = Number(data.goal) > 0 ? Number(data.goal) : DEFAULTS.goal;
    data.running = Number(data.running) || 0;
    data.sessions = (Array.isArray(data.sessions) ? data.sessions : []).filter((s) => s && s.end > s.start);
    return data;
  }

  function save(data) {
    localStorage.setItem(KEY, JSON.stringify(data));
    localStorage.setItem(KEY + "_modifiedAt", String(Date.now()));
    if (typeof syncPush === "function") syncPush();
    draw();
    scheduleReminder();
  }

  // ---------- time ----------

  const pad = (n) => String(n).padStart(2, "0");
  const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const mondayOf = (d) => addDays(d, -((d.getDay() + 6) % 7));
  // Whole minutes, so 3:20 to 4:20 is exactly one hour
  const wholeMinute = (ms) => Math.floor(ms / MINUTE) * MINUTE;
  const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  function length(ms) {
    const m = Math.floor(Math.max(0, ms) / MINUTE);
    if (m < 60) return `${m}m`;
    return m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`;
  }

  // What is still missing is rounded up, so "done" plus "left" always makes the goal
  const leftText = (ms) => length(Math.ceil(ms / MINUTE) * MINUTE);

  // Time in the week that starts on this Monday. A visit counts for the day it started.
  function weekTotal(data, monday, withRunning) {
    const from = monday.getTime();
    const to = addDays(monday, 7).getTime();
    let sum = data.sessions.filter((s) => s.start >= from && s.start < to).reduce((n, s) => n + s.end - s.start, 0);
    if (withRunning && data.running >= from && data.running < to) {
      const now = Date.now() - data.running;
      if (now > 0 && now <= TOO_LONG) sum += now; // forgot to leave: count it once he says when
    }
    return sum;
  }

  function inSemester(data, date) {
    const key = keyOf(date);
    return key >= data.from && (!isKey(data.until) || key <= data.until);
  }

  // Used by the weekly review
  window.ascendLibraryWeek = (monday) => {
    const data = load();
    const total = weekTotal(data, monday, false);
    if (!total && !inSemester(data, addDays(monday, 6))) return "";
    return `Library: ${length(total)} of ${data.goal}h`;
  };

  // ---------- reminder (phone app only) ----------

  let busy = false;
  let again = false;

  async function scheduleReminder() {
    const notifier = typeof Capacitor !== "undefined" && Capacitor.Plugins && Capacitor.Plugins.LocalNotifications;
    if (!notifier || !notifier.schedule) return;
    if (busy) { again = true; return; }
    busy = true;
    try {
      await notifier.cancel({ notifications: [{ id: ID_BASE }, { id: ID_BASE + 1 }] });
      let enabled = true;
      try { enabled = (JSON.parse(localStorage.getItem(USER + "_notifSettings")) || {}).enabled !== false; } catch (e) { }
      const permission = await notifier.checkPermissions();
      if (!enabled || permission.display !== "granted") return;
      const data = load();
      const thisMonday = mondayOf(new Date());
      const notifications = [];
      [0, 1].forEach((week) => {
        const monday = addDays(thisMonday, week * 7);
        const sunday = addDays(monday, 6);
        const at = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate(), 14, 0, 0);
        const missing = data.goal * HOUR - weekTotal(data, monday, true);
        if (at.getTime() <= Date.now() + 5000 || missing < MINUTE || !inSemester(data, sunday)) return;
        notifications.push({
          id: ID_BASE + week,
          title: "📚 Library hours",
          // Next week's number is not known yet
          body: week === 0 ? `${leftText(missing)} left for this week. Today is the last day.` : "Check if you reached your hours. Today is the last day.",
          schedule: { at, allowWhileIdle: true },
        });
      });
      if (notifications.length) await notifier.schedule({ notifications });
    } catch (error) {
      console.error("Library reminder failed:", error);
    } finally {
      busy = false;
      if (again) { again = false; scheduleReminder(); }
    }
  }

  // ---------- Home ----------

  function drawHome() {
    const data = load();
    const total = weekTotal(data, mondayOf(new Date()), true);
    homeLink.hidden = !data.running && !inSemester(data, new Date());
    homeLink.textContent = data.running
      ? `📚 In the library: ${length(Date.now() - data.running)}`
      : `📚 ${length(total)} of ${data.goal}h${total >= data.goal * HOUR ? " ✅" : ""}`;
  }

  // ---------- page ----------

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function btn(text, onclick, cls) {
    const b = el("button", "lh-btn" + (cls ? " " + cls : ""), text);
    b.type = "button";
    b.disabled = !ready;
    b.onclick = onclick;
    return b;
  }

  function bar(total, goal) {
    const outer = el("div", "lh-bar");
    const inner = el("div", total >= goal ? "full" : "");
    inner.style.width = Math.min(100, (total / goal) * 100) + "%";
    outer.appendChild(inner);
    return outer;
  }

  let leftAtOpen = false; // the "when did you leave?" box

  function drawNow(data) {
    const box = $("lhNow");
    box.innerHTML = "";
    if (!data.running) {
      leftAtOpen = false;
      box.appendChild(btn("I'm at the library", () => {
        const d = load();
        if (!d.running) d.running = wholeMinute(Date.now()); // already started on the other device: keep that time
        save(d);
      }, "lh-main lh-big"));
      return;
    }
    const forgot = Date.now() - data.running > TOO_LONG;
    const day = keyOf(new Date(data.running)) === keyOf(new Date()) ? "" : new Date(data.running).toLocaleDateString([], { weekday: "long" }) + " ";
    box.appendChild(el("p", "lh-since", `Since ${day}${clock(data.running)}`));
    const time = el("p", "lh-time", length(Date.now() - data.running));
    time.id = "lhTime";
    if (!forgot) box.appendChild(time);

    if (forgot || leftAtOpen) {
      const form = el("form", "lh-form");
      const label = el("label", "", forgot ? "Looks like you forgot to tap Leave. When did you leave?" : "When did you leave?");
      const input = el("input");
      input.type = "time";
      input.required = true;
      label.appendChild(input);
      const error = el("div", "lh-error");
      error.setAttribute("aria-live", "polite");
      const ok = btn("Save", null, "lh-main");
      ok.type = "submit";
      const row = el("div", "lh-row");
      row.append(ok, btn("Don't count it", () => { const d = load(); d.running = 0; save(d); }));
      form.append(label, error, row);
      form.onsubmit = (e) => {
        e.preventDefault();
        if (!ready || !input.value) return;
        const [h, m] = input.value.split(":").map(Number);
        const start = new Date(data.running);
        const end = new Date(start.getFullYear(), start.getMonth(), start.getDate(), h, m);
        if (end <= start || end > new Date()) { error.textContent = `Pick a time after ${clock(data.running)} that has already passed.`; return; }
        finish(end.getTime());
      };
      box.appendChild(form);
      return;
    }
    const row = el("div", "lh-row");
    row.append(btn("I'm leaving", () => finish(Date.now()), "lh-main"), btn("I left earlier", () => { leftAtOpen = true; draw(); }));
    box.appendChild(row);
  }

  function finish(end) {
    const data = load();
    leftAtOpen = false;
    if (!data.running) { draw(); return; } // the other device already ended it
    const short = wholeMinute(end) <= data.running;
    if (!short) data.sessions.push({ id: Date.now(), start: data.running, end: wholeMinute(end) });
    data.running = 0;
    save(data);
    $("lhSaid").textContent = short ? "Under a minute, so it was not counted." : "Saved.";
  }

  function drawWeek(data) {
    const box = $("lhWeek");
    box.innerHTML = "";
    const monday = mondayOf(new Date());
    const total = weekTotal(data, monday, true);
    const goal = data.goal * HOUR;
    const top = el("div", "lh-line");
    top.append(el("strong", "", `${length(total)} of ${data.goal}h`), el("span", "", total >= goal ? "Goal reached ✅" : `${leftText(goal - total)} left`));
    box.append(top, bar(total, goal));
    const list = data.sessions.filter((s) => s.start >= monday.getTime()).sort((a, b) => b.start - a.start);
    list.forEach((s) => {
      const row = el("div", "lh-visit");
      row.append(
        el("span", "", `${new Date(s.start).toLocaleDateString([], { weekday: "short" })} ${clock(s.start)} – ${clock(s.end)}`),
        el("span", "", length(s.end - s.start)),
        btn("Remove", () => {
          if (!confirm("Remove this visit?")) return;
          const d = load();
          d.sessions = d.sessions.filter((x) => x.id !== s.id);
          save(d);
        }),
      );
      box.appendChild(row);
    });
  }

  function drawPast(data) {
    const box = $("lhPast");
    box.innerHTML = "";
    const thisMonday = mondayOf(new Date());
    const rows = [];
    for (let i = 1; i <= 16; i++) {
      const monday = addDays(thisMonday, -7 * i);
      const total = weekTotal(data, monday, false);
      if (!total && !inSemester(data, monday)) continue;
      const row = el("div", "lh-past");
      const line = el("div", "lh-line");
      line.append(el("span", "", `Week of ${monday.toLocaleDateString([], { month: "short", day: "numeric" })}`), el("span", "", `${length(total)}${total >= data.goal * HOUR ? " ✅" : ""}`));
      row.append(line, bar(total, data.goal * HOUR));
      rows.push(row);
    }
    $("lhPastCard").hidden = !rows.length;
    box.append(...rows);
  }

  function draw() {
    if (homeLink) drawHome();
    if (!page) return;
    const data = load();
    // Do not wipe the time he is picking
    if (!(document.activeElement && $("lhNow").contains(document.activeElement) && document.activeElement.type === "time" && data.running)) drawNow(data);
    drawWeek(data);
    drawPast(data);
    page.querySelectorAll("form button").forEach((b) => { b.disabled = !ready; });
    const note = $("lhNote");
    note.hidden = inSemester(data, new Date());
    note.textContent = keyOf(new Date()) < data.from
      ? `Weeks count from ${new Date(data.from + "T00:00").toLocaleDateString([], { month: "long", day: "numeric" })}. You can already try it.`
      : "The semester is over. Change the dates in Settings below when the next one starts.";
  }

  function initPage() {
    // A visit he forgot to start
    $("lhAdd").onsubmit = (e) => {
      e.preventDefault();
      if (!ready) return;
      const error = $("lhAddError");
      const date = $("lhDate").value;
      const start = new Date(`${date}T${$("lhStart").value}`).getTime();
      const end = new Date(`${date}T${$("lhEnd").value}`).getTime();
      if (!isKey(date) || !Number.isFinite(start) || !Number.isFinite(end)) { error.textContent = "Fill in the day and both times."; return; }
      if (end <= start || end - start > MAX_SESSION) { error.textContent = "The leaving time must be after the arriving time."; return; }
      if (end > Date.now()) { error.textContent = "That has not happened yet."; return; }
      const data = load();
      if (data.sessions.some((s) => start < s.end && end > s.start) || (data.running && end > data.running)) { error.textContent = "You already have a visit at that time."; return; }
      data.sessions.push({ id: Date.now(), start, end });
      error.textContent = "";
      $("lhStart").value = $("lhEnd").value = "";
      $("lhAddBox").open = false;
      save(data);
      $("lhSaid").textContent = "Added.";
    };
    $("lhDate").value = keyOf(new Date());

    const settings = $("lhSettings");
    settings.ontoggle = () => {
      if (!settings.open) return;
      const data = load();
      $("lhGoal").value = data.goal;
      $("lhFrom").value = data.from;
      $("lhUntil").value = data.until;
    };
    $("lhSettingsForm").onsubmit = (e) => {
      e.preventDefault();
      if (!ready) return;
      const goal = Number($("lhGoal").value);
      const from = $("lhFrom").value;
      const until = $("lhUntil").value;
      const error = $("lhSettingsError");
      if (!(goal > 0 && goal <= 60)) { error.textContent = "Pick a goal from 1 to 60 hours."; return; }
      if (!isKey(from) || (until && until < from)) { error.textContent = "Check the dates."; return; }
      error.textContent = "";
      settings.open = false;
      save({ ...load(), goal, from, until });
      $("lhSaid").textContent = "Settings saved.";
    };
  }

  // ---------- start ----------

  if (!page && !homeLink) return;
  if (page) initPage();
  // This page redraws by itself when data from another device arrives
  const live = (window.ascendLiveLabels = window.ascendLiveLabels || new Set());
  if (page) Object.keys(SYNC_FEATURES).forEach((label) => live.add(label));
  else live.add("libraryHours");
  const changed = () => { draw(); scheduleReminder(); };
  document.addEventListener("dataPulled", changed);
  window.addEventListener("storage", (e) => { if (e.key === KEY) changed(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) draw(); });
  setInterval(() => {
    const { running } = load();
    if (!running) return;
    if ($("lhTime") && Date.now() - running <= TOO_LONG && !leftAtOpen) $("lhTime").textContent = length(Date.now() - running);
    else draw();
    if (page) drawWeek(load());
    if (homeLink) drawHome();
  }, 20000);
  draw();
  // Saving waits for the first sync, so a new device can't replace the visits with an empty list
  const start = () => { ready = true; changed(); };
  if (typeof whenSyncReady === "function") whenSyncReady(start);
  else start();
})();
