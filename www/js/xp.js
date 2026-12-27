// =====================================================
// XP & REWARDS (Misc tab + two small links on Home)
// The log: net XP of every day and where it came from (playerData.xpLog, see player.js).
// Rewards he sets himself for a level. Synced as "rewards", saved as "<email>_rewards":
// { list: [{ id, level, text, usedOn: "" or "YYYY-MM-DD" }] }
// A reward is earned once his highest level ever (playerData.bestLevel) reached it.
// =====================================================
(function () {
  const KEY = localStorage.getItem("currentUserEmail") + "_rewards";
  const page = document.getElementById("xpPage");
  const homeChip = document.getElementById("xpChip");
  const homeLine = document.getElementById("rewardLine");
  const $ = (id) => document.getElementById(id);
  const KINDS = { missed: "Missed", cancelled: "Cancelled", back: "Done after all" };
  let ready = false;

  // ---------- data ----------

  function load() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(KEY)); } catch (e) { }
    const list = raw && Array.isArray(raw.list) ? raw.list : [];
    return list.filter((r) => r && r.text && Number(r.level) > 0).sort((a, b) => a.level - b.level || a.id - b.id);
  }

  function save(list) {
    localStorage.setItem(KEY, JSON.stringify({ list }));
    localStorage.setItem(KEY + "_modifiedAt", String(Date.now()));
    if (typeof syncPush === "function") syncPush();
    draw();
  }

  const bestLevel = () => Math.max(Number(playerData.bestLevel) || 1, playerData.level);
  const isEarned = (reward) => bestLevel() >= reward.level;
  const signed = (n) => (n < 0 ? "−" : n > 0 ? "+" : "") + Math.abs(n).toLocaleString();
  const sum = (list) => list.reduce((n, entry) => n + entry.xp, 0);

  function dayLog(key) {
    const list = playerData.xpLog && playerData.xpLog[key];
    return Array.isArray(list) ? list : [];
  }

  // XP from here to the start of a level
  function xpUntil(level) {
    let need = -playerData.xp;
    for (let l = playerData.level; l < level; l++) need += getXPRequired(l);
    return need;
  }

  // ---------- drawing ----------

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

  function items(list) {
    return list.slice().sort((a, b) => b.t - a.t).map((entry) => {
      const row = el("div", "xp-item");
      const name = el("span", "", entry.name);
      // Missed quests are taken the day after, so their time would say nothing
      name.appendChild(el("small", "", KINDS[entry.kind] || new Date(entry.t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })));
      row.append(name, el("span", entry.xp < 0 ? "minus" : "plus", signed(entry.xp)));
      return row;
    });
  }

  function split(list) {
    return `${signed(sum(list.filter((e) => e.xp > 0)))} earned, ${signed(sum(list.filter((e) => e.xp < 0)))} lost`;
  }

  function drawToday() {
    const box = $("xpToday");
    box.innerHTML = "";
    const today = xpDayKey(new Date());
    const list = dayLog(today);
    box.append(el("p", "xp-net", `${signed(sum(list))} XP`), el("p", "lh-since", split(list)));
    const loss = playerData.xpLoss || {};
    if (!loss.off) {
      const free = getFreeCancels();
      box.append(el("p", "lh-since", `${free.left} of ${free.allowed} free cancels left this week`));
      box.append(el("p", "lh-muted", "Quests you miss today are taken off tomorrow. They show up under today."));
    }
    if (playerData.xpLogFrom === today) box.append(el("p", "lh-muted", "The log started today, so XP from before that is missing."));
    if (!list.length) box.append(el("p", "lh-muted pt-last", "Nothing yet today."));
    box.append(...items(list));
  }

  function drawPast() {
    const box = $("xpPast");
    const open = new Set([...box.querySelectorAll("details[open]")].map((d) => d.dataset.day));
    box.innerHTML = "";
    const today = xpDayKey(new Date());
    const days = Object.keys(playerData.xpLog || {}).filter((key) => key < today && dayLog(key).length).sort().reverse();
    $("xpPastCard").hidden = days.length === 0;
    days.forEach((key) => {
      const list = dayLog(key);
      const net = sum(list);
      const [y, m, d] = key.split("-").map(Number);
      const row = el("details", "xp-day");
      row.dataset.day = key;
      row.open = open.has(key);
      const head = el("summary");
      head.append(el("span", "", new Date(y, m - 1, d).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })), el("span", net < 0 ? "minus" : "plus", `${signed(net)} XP`));
      row.append(head, el("p", "lh-since", split(list)), ...items(list));
      box.appendChild(row);
    });
  }

  function change(id, fn) {
    const list = load();
    const reward = list.find((r) => r.id === id);
    if (reward) save(fn(list, reward));
  }

  function drawRewards() {
    const box = $("xpRewards");
    box.innerHTML = "";
    box.appendChild(el("p", "lh-since", `You are level ${playerData.level}.${bestLevel() > playerData.level ? ` Your highest was ${bestLevel()}.` : ""}`));
    const list = load();
    if (!list.length) box.appendChild(el("p", "lh-muted pt-last", "No rewards yet. Pick something you would really want."));
    // Earned first, then the next ones, and the ones he already took at the end
    const rank = (r) => (r.usedOn ? 2 : isEarned(r) ? 0 : 1);
    list.sort((a, b) => rank(a) - rank(b)).forEach((reward) => {
      const state = rank(reward);
      const row = el("div", "xp-reward" + (state === 0 ? " earned" : ""));
      row.appendChild(el("p", "", `${state === 0 ? "🎁 " : state === 2 ? "✅ " : ""}Level ${reward.level}: ${reward.text}`));
      if (state === 1) row.appendChild(el("p", "lh-since", `${xpUntil(reward.level).toLocaleString()} XP to go`));
      if (state === 0) row.appendChild(el("p", "lh-since", "You earned it!"));
      const buttons = el("div", "lh-row");
      if (state === 0) buttons.appendChild(btn("I took it", () => change(reward.id, (all, r) => { r.usedOn = xpDayKey(new Date()); return all; }), "lh-main"));
      if (state === 2) buttons.appendChild(btn("Not taken yet", () => change(reward.id, (all, r) => { r.usedOn = ""; return all; })));
      buttons.appendChild(btn("Delete", () => { if (confirm(`Delete "${reward.text}"?`)) change(reward.id, (all, r) => all.filter((x) => x !== r)); }));
      row.appendChild(buttons);
      box.appendChild(row);
    });
    $("xpForm").querySelector("[type=submit]").disabled = !ready;
  }

  function drawHome() {
    const list = dayLog(xpDayKey(new Date()));
    homeChip.hidden = list.length === 0;
    homeChip.textContent = `⚔️ ${signed(sum(list))} XP today`;
    const earned = load().filter((r) => isEarned(r) && !r.usedOn);
    homeLine.hidden = earned.length === 0;
    homeLine.textContent = earned.length === 1 ? `🎁 You earned: ${earned[0].text}` : `🎁 You earned ${earned.length} rewards`;
  }

  function draw() {
    if (homeChip) drawHome();
    if (!page) return;
    drawToday();
    drawRewards();
    drawPast();
  }

  // ---------- start ----------

  if (page) {
    $("xpForm").onsubmit = (e) => {
      e.preventDefault();
      if (!ready) return;
      const text = $("xpText").value.trim();
      const level = Number($("xpLevel").value);
      const error = !text ? "Type a reward."
        : !Number.isInteger(level) || level < 2 || level > 200 ? "Pick a level from 2 to 200."
        : level <= bestLevel() ? `You already reached level ${bestLevel()}. Pick a higher one.` : "";
      $("xpError").textContent = error;
      if (error) return;
      save([...load(), { id: Date.now(), level, text, usedOn: "" }]);
      $("xpForm").reset();
    };
  }
  // Redraws by itself when data from another device arrives, so typing is never lost
  const live = (window.ascendLiveLabels = window.ascendLiveLabels || new Set());
  if (page) Object.keys(SYNC_FEATURES).forEach((label) => live.add(label));
  else live.add("rewards");
  document.addEventListener("dataPulled", () => { if (page) loadPlayer(); draw(); });
  document.addEventListener("xpChanged", draw);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) draw(); });
  draw();
  // Saving waits for the first sync, so a new device can't replace the rewards with an empty list
  const start = () => { ready = true; if (page) loadPlayer(); draw(); };
  if (typeof whenSyncReady === "function") whenSyncReady(start);
  else start();
})();
