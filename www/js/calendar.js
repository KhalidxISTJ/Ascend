// =====================================================
// CALENDAR
// Shows any day: due dates, timed quests, Any time quests and clashes.
// Only for looking: this page must never save the quest list.
// =====================================================
(function () {
  const USER = localStorage.getItem("currentUserEmail");
  const HOUR = 60;        // pixels per hour, so 1 minute = 1 pixel
  const DAY_END = 24 * 60;
  const MIN_LOOK = 22;    // shortest block that is still readable, in minutes
  const $ = (id) => document.getElementById(id);

  let quests = [];
  let deadlines = [];
  let selected = startOfDay(new Date());
  let openId = null;      // block whose details are shown
  let lastToday = keyOf(new Date());

  // ---------- dates ----------

  function startOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function keyOf(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
  function fromKey(key) { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d); }
  const isKey = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const isTime = (v) => typeof v === "string" && /^\d{1,2}:\d{2}/.test(v);
  const toMinutes = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };

  function clock(minutes) {
    const h = Math.floor(minutes / 60) % 24;
    return `${h % 12 || 12}:${String(minutes % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  }

  // ---------- data ----------

  function read(name) {
    try {
      const list = JSON.parse(localStorage.getItem(`${USER}_${name}`) || "[]");
      return Array.isArray(list) ? list.filter(Boolean) : [];
    } catch (e) {
      return [];
    }
  }

  function loadData() {
    quests = read("savedQuests");
    deadlines = read("deadlines").filter((d) => isKey(d.date));
  }

  const isSkill = (q) => q.attachedTo !== undefined && q.attachedTo !== null && q.attachedTo !== "";

  // Same rules as questRunsOnDate / isQuestHidden in quests.js, for any day
  function runsOn(quest, date) {
    const key = keyOf(date);
    const today = keyOf(new Date());
    if (isSkill(quest)) return false;
    if (isKey(quest.hiddenUntil) && key < quest.hiddenUntil) return false;
    if (quest.recurring === "daily") return true;
    if (quest.recurring === "weekly") {
      if (quest.repeatDays && quest.repeatDays.length) return quest.repeatDays.includes(date.getDay());
      return isKey(quest.dueDate) ? fromKey(quest.dueDate).getDay() === date.getDay() : true;
    }
    if (quest.recurring === "custom") {
      if (quest.completed && quest.completedOn === key) return true;
      // The next time only: the one after that depends on when it gets done
      return key === (isKey(quest.nextDue) && quest.nextDue > today ? quest.nextDue : today);
    }
    if (quest.adaptive && quest.completed) return !!quest.nextReview && keyOf(new Date(quest.nextReview)) === key;
    if (isKey(quest.dueDate)) return quest.dueDate === key;
    if (quest.completed) return quest.completedOn === key;
    return key === today;
  }

  function isDone(quest, date) {
    const key = keyOf(date);
    if (key === keyOf(new Date())) return !!quest.completed;
    return !!(quest.history && quest.history[key]) || (!!quest.completed && quest.completedOn === key);
  }

  function dayQuests(date) {
    const isToday = keyOf(date) === keyOf(new Date());
    return quests.filter((q) => runsOn(q, date) && !(isToday && q.cancelledToday));
  }

  // Blocks of one day in minutes. A quest that runs past midnight gives a part to each day.
  function dayBlocks(date) {
    const blocks = [];
    const add = (quest, start, end, day, noEnd) => blocks.push({ quest, start, end, done: isDone(quest, day), noEnd });
    dayQuests(date).forEach((q) => {
      if (q.noTime || !isTime(q.startTime)) return;
      const start = toMinutes(q.startTime);
      if (!isTime(q.endTime)) return add(q, start, Math.min(start + 30, DAY_END), date, true);
      const end = toMinutes(q.endTime);
      add(q, start, end > start ? end : end === start ? Math.min(start + 30, DAY_END) : DAY_END, date, end === start);
    });
    const before = addDays(date, -1);
    quests.filter((q) => runsOn(q, before)).forEach((q) => {
      if (q.noTime || !isTime(q.startTime) || !isTime(q.endTime)) return;
      const end = toMinutes(q.endTime);
      if (end > 0 && end < toMinutes(q.startTime)) add(q, 0, end, before);
    });
    return blocks.sort((a, b) => a.start - b.start || b.end - a.end);
  }

  // Blocks at the same time go next to each other instead of on top of each other
  function placeSideBySide(blocks) {
    let group = [];
    let groupEnd = -1;
    const finish = () => {
      const columns = Math.max(0, ...group.map((b) => b.column + 1));
      group.forEach((b) => { b.columns = columns; });
      group = [];
    };
    blocks.forEach((b) => {
      const looksUntil = Math.max(b.end, b.start + MIN_LOOK);
      if (b.start >= groupEnd) { finish(); groupEnd = -1; }
      const taken = group.filter((o) => Math.max(o.end, o.start + MIN_LOOK) > b.start).map((o) => o.column);
      b.column = 0;
      while (taken.includes(b.column)) b.column++;
      group.push(b);
      groupEnd = Math.max(groupEnd, looksUntil);
    });
    finish();
  }

  // Two quests that need him at the same time. Prayers are left out: their time is a window.
  function findClashes(blocks) {
    const real = blocks.filter((b) => !b.quest.isPrayer && !b.noEnd && !b.done);
    const clashes = [];
    real.forEach((a, i) => real.slice(i + 1).forEach((b) => {
      const from = Math.max(a.start, b.start);
      const to = Math.min(a.end, b.end);
      if (a.quest !== b.quest && to > from) clashes.push({ a, b, from, to });
    }));
    return clashes;
  }

  // ---------- drawing ----------

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function drawWeek() {
    const box = $("calWeek");
    box.innerHTML = "";
    const first = addDays(selected, -selected.getDay());
    for (let i = 0; i < 7; i++) {
      const date = addDays(first, i);
      const key = keyOf(date);
      const due = deadlines.filter((d) => d.date === key && !d.doneAt).length;
      const b = el("button", "cal-day" + (key === keyOf(selected) ? " chosen" : "") + (key === keyOf(new Date()) ? " today" : ""));
      b.type = "button";
      b.append(el("span", "", date.toLocaleDateString([], { weekday: "narrow" })), el("strong", "", String(date.getDate())), el("i", due ? "cal-dot" : ""));
      b.setAttribute("aria-label", date.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" }) + (due ? `, ${due} due` : ""));
      b.setAttribute("aria-pressed", String(key === keyOf(selected)));
      b.onclick = () => choose(date);
      box.appendChild(b);
    }
    $("calTitle").textContent = selected.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
    $("calToday").hidden = keyOf(selected) === keyOf(new Date());
    $("calPick").value = keyOf(selected);
  }

  function drawTop(blocks) {
    const box = $("calTop");
    box.innerHTML = "";
    deadlines.filter((d) => d.date === keyOf(selected)).sort((a, b) => (a.time || "99").localeCompare(b.time || "99")).forEach((d) => {
      const a = el("a", "cal-due" + (d.doneAt ? " done" : ""));
      a.href = "deadlines.html";
      a.append(el("strong", "", `${d.exam ? "📝" : "📚"} ${d.title}`), el("span", "", [d.course, isTime(d.time) ? `due ${clock(toMinutes(d.time))}` : "due"].filter(Boolean).join(" · ")));
      box.appendChild(a);
    });

    const clashes = findClashes(blocks);
    if (clashes.length) {
      const more = el("details", "cal-more cal-clash");
      more.appendChild(el("summary", "", `⚠️ ${clashes.length} ${clashes.length === 1 ? "clash" : "clashes"}`));
      clashes.forEach((c) => more.appendChild(el("p", "", `${clock(c.from)} – ${clock(c.to % DAY_END)}: ${c.a.quest.name} and ${c.b.quest.name}`)));
      box.appendChild(more);
    }

    const anytime = dayQuests(selected).filter((q) => q.noTime || !isTime(q.startTime));
    if (anytime.length) {
      const more = el("details", "cal-more");
      more.appendChild(el("summary", "", `⚪ ${anytime.length} any time`));
      anytime.forEach((q) => more.appendChild(el("p", isDone(q, selected) ? "done" : "", q.name)));
      box.appendChild(more);
    }
  }

  function drawGrid(blocks) {
    const grid = $("calGrid");
    grid.innerHTML = "";
    for (let h = 0; h < 24; h++) {
      const line = el("div", "cal-hour");
      line.style.top = h * HOUR + "px";
      line.appendChild(el("span", "", `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`));
      grid.appendChild(line);
    }
    const area = el("div", "cal-area");
    placeSideBySide(blocks);
    blocks.forEach((b) => {
      const q = b.quest;
      const node = el("button", "cal-block" + (q.isPrayer ? " prayer" : /school|class|hw/i.test(`${q.type} ${q.section}`) ? " school" : "") + (b.done ? " done" : ""));
      node.type = "button";
      const height = Math.max(b.end - b.start, MIN_LOOK);
      node.style.top = Math.min(b.start, DAY_END - height) + "px";
      node.style.height = height - 2 + "px";
      node.style.left = (b.column / b.columns) * 100 + "%";
      node.style.width = `calc(${100 / b.columns}% - 3px)`;
      const time = q.startTime && b.noEnd ? clock(b.start) : `${clock(toMinutes(q.startTime))} – ${clock(toMinutes(q.endTime))}`;
      node.appendChild(el("strong", "", (b.done ? "✓ " : "") + q.name));
      if (height >= 40) node.appendChild(el("span", "", time));
      node.setAttribute("aria-label", `${q.name}, ${time}${b.done ? ", done" : ""}`);
      node.onclick = () => { openId = openId === q.createdAt ? null : q.createdAt; drawDetails(q, time); };
      area.appendChild(node);
    });
    const now = el("div", "cal-now");
    now.id = "calNow";
    area.appendChild(now);
    grid.appendChild(area);
    moveNow();
  }

  function drawDetails(quest, time) {
    const box = $("calInfo");
    box.innerHTML = "";
    box.hidden = !quest || openId === null;
    if (box.hidden) return;
    const text = el("div", "cal-info-text");
    text.append(el("strong", "", quest.name), el("span", "", time));
    const edit = el("a", "cal-btn", "Edit");
    edit.href = `quests.html?edit=${encodeURIComponent(quest.createdAt)}`;
    const close = el("button", "cal-btn", "✕");
    close.type = "button";
    close.setAttribute("aria-label", "Close");
    close.onclick = () => { openId = null; box.hidden = true; };
    box.append(text, ...(quest.isPrayer ? [] : [edit]), close);
  }

  function moveNow() {
    const line = $("calNow");
    const now = new Date();
    line.hidden = keyOf(selected) !== keyOf(now);
    line.style.top = now.getHours() * 60 + now.getMinutes() + "px";
  }

  function draw() {
    const blocks = dayBlocks(selected);
    drawWeek();
    drawTop(blocks);
    drawGrid(blocks);
  }

  // Today opens at the time it is now, other days at their first quest
  function scrollToStart() {
    const now = new Date();
    const first = dayBlocks(selected).find((b) => b.start > 0);
    const at = keyOf(selected) === keyOf(now) ? now.getHours() * 60 + now.getMinutes() : first ? first.start : 8 * 60;
    $("calScroll").scrollTop = Math.max(0, at - 70);
  }

  function choose(date) {
    selected = startOfDay(date);
    openId = null;
    $("calInfo").hidden = true;
    draw();
    scrollToStart();
  }

  $("calBack").onclick = () => choose(addDays(selected, -7));
  $("calNext").onclick = () => choose(addDays(selected, 7));
  $("calToday").onclick = () => choose(new Date());
  $("calPick").onchange = (e) => { if (isKey(e.target.value)) choose(fromKey(e.target.value)); };

  const refresh = () => { loadData(); draw(); };
  // This page redraws by itself, so new data from another device never has to reload it
  // (a reload would jump back to today)
  const live = (window.ascendLiveLabels = window.ascendLiveLabels || new Set());
  Object.keys(SYNC_FEATURES).forEach((label) => live.add(label));
  document.addEventListener("dataPulled", refresh);
  window.addEventListener("storage", (e) => { if (e.key === `${USER}_savedQuests` || e.key === `${USER}_deadlines`) refresh(); });
  setInterval(() => {
    const today = keyOf(new Date());
    // Left open past midnight while on today: go to the new day
    if (today !== lastToday) {
      const follow = keyOf(selected) === lastToday;
      lastToday = today;
      if (follow) choose(new Date());
      else draw();
    }
    moveNow();
  }, 30000);

  loadData();
  choose(selected);
})();
