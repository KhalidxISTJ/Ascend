// =====================================================
// LOSE XP FOR MISSED QUESTS (loaded on Home and Quests)
// The day after, every repeating quest (and every Must do quest) of yesterday that was not completed
// costs the same XP it gives. Hidden and deleted quests cost nothing.
// Cancelling is free 3 times a week (Settings). After that a cancelled quest costs its XP too.
// Kept inside the player data, so two devices never take it twice:
// playerData.xpLoss = { from, allFrom, day, items: [{ id, name, xp, kind }], off, freeCancels, cancels }
//   from = first day that counts, allFrom = the same for quests that are not Must do,
//   day = the day these items are about, freeCancels and cancels: see getFreeCancels in player.js
// If another device later turns out to have completed one of them, that XP comes back.
// =====================================================
(function () {
  const keyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const DISMISS_KEY = localStorage.getItem("currentUserEmail") + "_xpLossSeen";

  function doneOn(quest, key) {
    return !!(quest.history && quest.history[key] === true) || quest.completedOn === key;
  }

  function wasPlanned(quest, date) {
    const key = keyOf(date);
    if (isSkill(quest) || quest.adaptive || isQuestHidden(quest, key) || (quest.lossFrom || "") > key) return false;
    const made = quest.createdAt > 1e12 ? keyOf(new Date(quest.createdAt)) : "";
    if (made > key) return false;
    if (quest.mustDo) {
      if ((quest.mustDoFrom || "") > key) return false;
    } else {
      // Not Must do: only quests that repeat, not on the day they were made, and an
      // "every X days" quest only on the day it was due
      const loss = playerData.xpLoss || {};
      if (made === key || !loss.allFrom || key < loss.allFrom) return false;
      if (quest.recurring === "custom") return quest.nextDue === key;
      if (quest.recurring !== "daily" && quest.recurring !== "weekly") return false;
    }
    if (quest.recurring === "daily") return true;
    if (quest.recurring === "weekly") {
      if (quest.repeatDays && quest.repeatDays.length) return quest.repeatDays.includes(date.getDay());
      return quest.dueDate ? parseDateKey(quest.dueDate).getDay() === date.getDay() : true;
    }
    if (quest.recurring === "custom") return !!quest.nextDue && quest.nextDue <= key;
    return quest.dueDate === key;
  }

  // ---------- cancelling ----------

  function say(text) {
    let toast = document.querySelector(".xp-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.className = "xp-toast";
      toast.setAttribute("role", "status");
      document.body.appendChild(toast);
    }
    toast.textContent = text;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => toast.remove(), 4000);
  }

  // Called by cancelQuest. false = he changed his mind.
  window.xpCancelAllowed = (quest) => {
    const loss = playerData.xpLoss;
    const now = new Date();
    const today = keyOf(now);
    if (quest.cancelledToday && quest.cancelledOn === today) return true;
    quest.cancelCosts = false;
    if (!loss || loss.off || today < loss.from || !wasPlanned(quest, now) || doneOn(quest, today)) return true;
    const free = getFreeCancels();
    if (free.left > 0) {
      loss.cancels = [...free.used, { id: quest.createdAt, day: today }];
      savePlayer();
      say(`Cancelled. ${free.left - 1} of ${free.allowed} free cancels left this week.`);
      return true;
    }
    const xp = getQuestXPReward(quest);
    if (!confirm(`No free cancels left this week. Cancelling "${quest.name}" costs ${xp} XP, the same as missing it. Cancel it anyway?`)) return false;
    quest.cancelCosts = true;
    return true;
  };

  // Called by completeQuest: he cancelled it today but did it after all
  window.xpCancelTakenBack = (quest) => {
    const today = keyOf(new Date());
    if (quest.cancelledOn !== today) return;
    quest.cancelledOn = "";
    quest.cancelCosts = false;
    const loss = playerData.xpLoss;
    if (loss && Array.isArray(loss.cancels)) loss.cancels = loss.cancels.filter((c) => !(c.id === quest.createdAt && c.day === today));
  };

  // ---------- the day after ----------

  // Everything he has, so a loss can never be bigger than that
  function totalXP() {
    let sum = playerData.xp;
    for (let level = 1; level < playerData.level; level++) sum += getXPRequired(level);
    return sum;
  }

  function check() {
    // Only with the newest data: a device that is behind must not take XP
    if (!window.hasPulledSuccessfully) return;
    loadPlayer();
    const now = new Date();
    const today = keyOf(now);
    const loss = playerData.xpLoss;
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const key = keyOf(yesterday);
    const tomorrow = keyOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));

    if (!loss || !loss.from) {
      playerData.xpLoss = { ...(loss || {}), from: today, allFrom: tomorrow, day: key, items: [], off: !!(loss && loss.off) };
      savePlayer();
      return;
    }
    // New rule for quests that are not Must do: it starts tomorrow, so nothing is taken by surprise
    const started = !!loss.allFrom;
    if (!started) loss.allFrom = tomorrow;

    if (loss.day === key) {
      const back = (loss.items || []).filter((item) => quests.some((q) => q.createdAt === item.id && doneOn(q, key)));
      if (back.length) {
        loss.items = loss.items.filter((item) => !back.includes(item));
        back.forEach((item) => logXP(item.xp, { name: item.name, id: item.id, kind: "back", day: key }));
        addXP(back.reduce((n, item) => n + item.xp, 0)); // saves the player data
      } else if (!started) savePlayer();
    } else if (loss.day < key) {
      loss.day = key;
      loss.items = [];
      if (!loss.off && key >= loss.from) {
        let left = totalXP();
        quests.filter((q) => wasPlanned(q, yesterday) && !doneOn(q, key)).forEach((q) => {
          const cancelled = q.cancelledOn === key;
          if (cancelled && !q.cancelCosts) return;
          const xp = Math.min(left, getQuestXPReward(q));
          left -= xp;
          if (xp <= 0) return;
          const kind = cancelled ? "cancelled" : "missed";
          loss.items.push({ id: q.createdAt, name: q.name, xp, kind });
          logXP(-xp, { name: q.name, id: q.createdAt, kind, day: key });
        });
      }
      const total = loss.items.reduce((n, item) => n + item.xp, 0);
      if (total) removeXP(total); // saves the player data
      else savePlayer();
    }
    updateUI();
    draw();
  }

  // Home: one line, only on the day after
  function draw() {
    const box = document.getElementById("xpLoss");
    if (!box) return;
    const loss = playerData.xpLoss;
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const show = loss && loss.day === keyOf(yesterday) && loss.items && loss.items.length && localStorage.getItem(DISMISS_KEY) !== loss.day;
    box.hidden = !show;
    if (!show) return;
    document.getElementById("xpLossText").textContent =
      `−${loss.items.reduce((n, item) => n + item.xp, 0)} XP. Missed yesterday: ${loss.items.slice(0, 4).map((item) => item.name).join(", ")}${loss.items.length > 4 ? ` +${loss.items.length - 4} more` : ""}`;
    document.getElementById("xpLossClose").onclick = () => { localStorage.setItem(DISMISS_KEY, loss.day); draw(); };
  }

  if (typeof whenSyncReady !== "function") return;
  // A moment later, so the new-day reset and the newest quests are in place
  const soon = () => setTimeout(check, 1500);
  whenSyncReady(() => { draw(); soon(); });
  document.addEventListener("dataPulled", soon);
  let day = keyOf(new Date());
  setInterval(() => { // left open past midnight
    if (keyOf(new Date()) === day) return;
    day = keyOf(new Date());
    soon();
  }, 60000);
})();
