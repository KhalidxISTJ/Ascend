// =====================================================
// PHONE TIME (Misc tab + a small link on Home)
// The screen time of every day against a goal. In the phone app Ascend fills it in by itself
// (AscendOverlayPlugin.getPhoneTime, after he allows "Usage access" once). It can also be typed in.
// Synced as "phoneTime" (see SYNC_FEATURES), saved as "<email>_phoneTime":
// { goal: hours, days: { "YYYY-MM-DD": minutes }, auto: true once the phone fills it in }
// =====================================================
(function () {
  const USER = localStorage.getItem("currentUserEmail");
  const KEY = USER + "_phoneTime";
  const DEFAULT_GOAL = 6;
  const CHART_DAYS = 14;
  const page = document.getElementById("ptPage");
  const homeLink = document.getElementById("phoneChip");
  const $ = (id) => document.getElementById(id);
  let ready = false;

  // ---------- data ----------

  const isKey = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

  function load() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(KEY)); } catch (e) { }
    const data = raw && typeof raw === "object" ? raw : {};
    const days = {};
    Object.entries(data.days && typeof data.days === "object" ? data.days : {}).forEach(([key, minutes]) => {
      if (isKey(key) && Number.isFinite(minutes) && minutes >= 0 && minutes <= 1440) days[key] = minutes;
    });
    return { goal: Number(data.goal) > 0 ? Number(data.goal) : DEFAULT_GOAL, days, auto: data.auto === true };
  }

  function save(data) {
    localStorage.setItem(KEY, JSON.stringify(data));
    localStorage.setItem(KEY + "_modifiedAt", String(Date.now()));
    if (typeof syncPush === "function") syncPush();
    draw();
  }

  // ---------- dates and numbers ----------

  const keyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const fromKey = (key) => { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d); };
  const mondayOf = (d) => addDays(d, -((d.getDay() + 6) % 7));

  function length(minutes) {
    const m = Math.round(minutes);
    if (m < 60) return `${m}m`;
    return m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`;
  }

  // Average of the days that were filled in, null when there are none
  function weekAverage(data, monday) {
    const values = [0, 1, 2, 3, 4, 5, 6].map((i) => data.days[keyOf(addDays(monday, i))]).filter((v) => v !== undefined);
    return values.length ? { average: values.reduce((a, b) => a + b, 0) / values.length, count: values.length } : null;
  }

  // Used by the weekly review
  window.ascendPhoneWeek = (monday) => {
    const data = load();
    const week = weekAverage(data, monday);
    return week ? `Phone: ${length(week.average)} a day (goal: ${length(data.goal * 60)}, ${week.count} of 7 days filled in)` : "";
  };

  // Days in a row at or under the goal, up to the last day filled in. A day left out ends it.
  function streak(data) {
    let day = addDays(new Date(), -1);
    if (data.days[keyOf(day)] === undefined) day = addDays(day, -1); // yesterday may still be typed in today
    let n = 0;
    while (data.days[keyOf(day)] !== undefined && data.days[keyOf(day)] <= data.goal * 60) {
      n++;
      day = addDays(day, -1);
    }
    return n;
  }

  // ---------- by itself (phone app only) ----------

  let plugin = null;
  let status = "";      // "", "old" (app not rebuilt yet), "ask", "on" or "no" (Android too old)
  let todayMinutes = null;
  let reading = false;

  function getPlugin() {
    if (plugin) return plugin;
    if (typeof Capacitor === "undefined" || typeof Capacitor.isNativePlatform !== "function" || !Capacitor.isNativePlatform()) return null;
    try { plugin = Capacitor.registerPlugin("AscendOverlay"); } catch (e) { }
    if (!plugin && Capacitor.Plugins) plugin = Capacitor.Plugins.AscendOverlay || null;
    return plugin;
  }

  // Fills in the finished days that are still empty. What he typed himself is never changed,
  // and today is only shown, because it is not over yet.
  async function readPhone() {
    const phone = getPlugin();
    if (!phone || !ready || reading) return;
    reading = true;
    try {
      const result = await phone.getPhoneTime();
      status = !result.supported ? "no" : result.granted ? "on" : "ask";
      const list = Array.isArray(result.days) ? result.days : [];
      const today = list.find((d) => !d.complete && d.date === keyOf(new Date()));
      todayMinutes = today ? today.minutes : null;
      const data = load();
      let changed = data.auto !== (status === "on");
      if (page && status === "on" && !data.auto) $("ptTyped").open = false;
      data.auto = status === "on";
      list.forEach((d) => {
        if (!d.complete || !isKey(d.date) || !Number.isInteger(d.minutes) || d.minutes < 0 || d.minutes > 1440 || data.days[d.date] !== undefined) return;
        data.days[d.date] = d.minutes;
        changed = true;
      });
      if (changed) save(data);
      else draw();
    } catch (error) {
      status = "old"; // the installed app does not have getPhoneTime yet
      draw();
    } finally {
      reading = false;
    }
    if (page && !$("ptHours").value && !$("ptMinutes").value && document.activeElement !== $("ptDate")) pick(nextEmpty());
  }

  function drawAuto(data) {
    const box = $("ptAuto");
    box.innerHTML = "";
    box.hidden = !status && !data.auto;
    if (box.hidden) return;
    if (status === "ask") {
      box.append(
        el("h3", "", "Let Ascend track it for you"),
        el("p", "lh-muted", "Tap Allow, find Ascend in the list and turn it on. Then come back here."),
      );
      const allow = el("button", "lh-btn lh-main", "Allow");
      allow.type = "button";
      allow.onclick = async () => {
        try { await getPlugin().requestPhoneTime(); } catch (e) { $("ptSaid").textContent = "Open your phone's settings and search for Usage access."; }
      };
      const help = el("p", "lh-muted pt-last pt-help", "Can't turn it on? Hold the Ascend icon, tap App info, then the three dots, then Allow restricted settings.");
      box.append(allow, help);
    } else if (status === "old") {
      box.appendChild(el("p", "lh-muted pt-last", "Ascend can track this by itself after you rebuild the app in Android Studio."));
    } else if (status === "no") {
      box.appendChild(el("p", "lh-muted pt-last", "This phone's Android is too old for tracking by itself."));
    } else if (status === "on") {
      const line = el("div", "lh-line");
      line.append(el("strong", "", todayMinutes === null ? "On" : `${length(todayMinutes)} today`), el("span", "", todayMinutes === null ? "" : todayMinutes <= data.goal * 60 ? `${length(data.goal * 60 - todayMinutes)} left` : `${length(todayMinutes - data.goal * 60)} over`));
      box.append(line, el("p", "lh-muted pt-last", "Ascend tracks this by itself. It counts the time your screen is on and unlocked."));
    } else {
      box.appendChild(el("p", "lh-muted pt-last", "Your phone fills this in by itself when you open Ascend on it."));
    }
  }

  // ---------- Home ----------

  // Only when he types it in himself, and only while yesterday is still missing
  function drawHome() {
    const { days, auto } = load();
    homeLink.hidden = auto || !Object.keys(days).length || days[keyOf(addDays(new Date(), -1))] !== undefined;
    homeLink.textContent = "📱 Add yesterday's phone time";
  }

  // ---------- page ----------

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function drawWeek(data) {
    const box = $("ptWeek");
    box.innerHTML = "";
    const monday = mondayOf(new Date());
    const now = weekAverage(data, monday);
    const before = weekAverage(data, addDays(monday, -7));
    if (!now) {
      box.appendChild(el("p", "lh-muted pt-last", "No days filled in yet this week."));
    } else {
      const line = el("div", "lh-line");
      line.append(el("strong", "", `${length(now.average)} a day`), el("span", "", now.average <= data.goal * 60 ? "Under your goal ✅" : `${length(now.average - data.goal * 60)} over`));
      box.appendChild(line);
    }
    if (now && before) {
      const change = Math.round(before.average - now.average);
      box.appendChild(el("p", "pt-fact", change === 0 ? "Same as last week" : `${length(Math.abs(change))} a day ${change > 0 ? "less" : "more"} than last week`));
    }
    const days = streak(data);
    if (days >= 2) box.appendChild(el("p", "pt-fact", `${days} days in a row within your goal`));
  }

  function drawChart(data) {
    const box = $("ptChart");
    box.innerHTML = "";
    const goal = data.goal * 60;
    const list = [];
    for (let i = CHART_DAYS - 1; i >= 0; i--) list.push(addDays(new Date(), -i));
    const top = Math.max(goal * 1.25, ...list.map((d) => data.days[keyOf(d)] || 0));
    const area = el("div", "pt-bars");
    const line = el("div", "pt-goal");
    line.style.bottom = (goal / top) * 100 + "%";
    area.appendChild(line);
    list.forEach((date) => {
      const key = keyOf(date);
      const minutes = data.days[key];
      const button = el("button", "pt-day" + (minutes === undefined ? " empty" : minutes > goal ? " over" : ""));
      button.type = "button";
      const bar = el("span", "pt-bar");
      bar.style.height = minutes === undefined ? "0" : Math.max(1.5, (minutes / top) * 100) + "%";
      button.appendChild(bar);
      button.setAttribute("aria-label", `${date.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}: ${minutes === undefined ? "not filled in" : length(minutes)}. Change it`);
      button.onclick = () => { pick(key); $("ptTyped").open = true; $("ptHours").focus(); };
      area.appendChild(button);
    });
    const labels = el("div", "pt-labels");
    labels.setAttribute("aria-hidden", "true");
    list.forEach((date) => labels.appendChild(el("span", "", date.toLocaleDateString([], { weekday: "narrow" }))));
    box.append(area, labels, el("p", "lh-muted pt-last", `The line is your goal, ${length(goal)}. Tap a day to change it.`));
  }

  // Fill the form with a day
  function pick(key) {
    const minutes = load().days[key];
    $("ptDate").value = key;
    $("ptHours").value = minutes === undefined ? "" : Math.floor(minutes / 60);
    $("ptMinutes").value = minutes === undefined ? "" : minutes % 60;
    $("ptRemove").hidden = minutes === undefined;
    $("ptError").textContent = "";
  }

  function draw() {
    if (homeLink) drawHome();
    if (!page) return;
    const data = load();
    drawAuto(data);
    drawWeek(data);
    drawChart(data);
    page.querySelectorAll("form button").forEach((b) => { b.disabled = !ready; });
    $("ptRemove").hidden = data.days[$("ptDate").value] === undefined;
  }

  // The newest day that is still empty: yesterday, or today once yesterday is in
  function nextEmpty() {
    const { days } = load();
    const yesterday = keyOf(addDays(new Date(), -1));
    return days[yesterday] === undefined ? yesterday : keyOf(new Date());
  }

  function initPage() {
    $("ptTyped").open = !load().auto; // folded away when the phone does it
    $("ptDate").max = keyOf(new Date());
    pick(nextEmpty());
    $("ptDate").onchange = () => { if (isKey($("ptDate").value)) pick($("ptDate").value); };

    $("ptForm").onsubmit = (e) => {
      e.preventDefault();
      if (!ready) return;
      const key = $("ptDate").value;
      const h = $("ptHours").value.trim();
      const m = $("ptMinutes").value.trim();
      const minutes = Number(h || 0) * 60 + Number(m || 0);
      const error = $("ptError");
      if (!isKey(key) || key > keyOf(new Date())) { error.textContent = "Pick today or a day before."; return; }
      if (!h && !m) { error.textContent = "Type the hours."; $("ptHours").focus(); return; }
      if (!Number.isInteger(minutes) || Number(m || 0) < 0 || Number(m || 0) > 59 || Number(h || 0) < 0 || minutes > 1440) { error.textContent = "Use 0 to 24 hours and 0 to 59 minutes."; return; }
      const data = load();
      data.days[key] = minutes;
      save(data);
      const day = fromKey(key).toLocaleDateString([], { weekday: "long" });
      const over = minutes - data.goal * 60;
      $("ptSaid").textContent = `${day}: ${length(minutes)}. ${over > 0 ? `${length(over)} over your goal.` : "Within your goal."}`;
      pick(nextEmpty());
    };

    $("ptRemove").onclick = () => {
      if (!ready) return;
      const data = load();
      delete data.days[$("ptDate").value];
      save(data);
      $("ptSaid").textContent = "Removed.";
      pick($("ptDate").value);
    };

    const settings = $("ptSettings");
    settings.ontoggle = () => { if (settings.open) $("ptGoal").value = load().goal; };
    $("ptSettingsForm").onsubmit = (e) => {
      e.preventDefault();
      if (!ready) return;
      const goal = Number($("ptGoal").value);
      if (!(goal >= 0.5 && goal <= 24)) { $("ptGoalError").textContent = "Pick a goal from 0.5 to 24 hours."; return; }
      $("ptGoalError").textContent = "";
      settings.open = false;
      save({ ...load(), goal });
      $("ptSaid").textContent = "Goal saved.";
    };
  }

  // ---------- start ----------

  if (!page && !homeLink) return; // the weekly review only needs ascendPhoneWeek
  if (page) initPage();
  // Redraws by itself when data from another device arrives, so typing is never lost
  const live = (window.ascendLiveLabels = window.ascendLiveLabels || new Set());
  if (page) Object.keys(SYNC_FEATURES).forEach((label) => live.add(label));
  else live.add("phoneTime");
  document.addEventListener("dataPulled", draw);
  window.addEventListener("storage", (e) => { if (e.key === KEY) draw(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) return; draw(); readPhone(); });
  draw();
  // Saving waits for the first sync, so a new device can't replace the days with an empty list
  const start = () => {
    ready = true;
    draw();
    if (page && !$("ptHours").value && !$("ptMinutes").value) pick(nextEmpty());
    readPhone();
  };
  if (typeof whenSyncReady === "function") whenSyncReady(start);
  else start();
})();
