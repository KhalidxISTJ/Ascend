// =====================================================
// LOSE XP FOR MISSED MUST DO QUESTS (loaded on Home and Quests)
// The day after, every Must do quest of yesterday that was not completed costs the same XP it
// gives. Cancelled, hidden and deleted quests cost nothing.
// Kept inside the player data, so two devices never take it twice:
// playerData.xpLoss = { from, day, items: [{ id, name, xp }], off }
//   from = first day that counts, day = the day these items are about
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
    if (isSkill(quest) || quest.adaptive) return false;
    if (quest.createdAt > 1e12 && keyOf(new Date(quest.createdAt)) > key) return false;
    if ((quest.mustDoFrom || "") > key || quest.cancelledOn === key || isQuestHidden(quest, key)) return false;
    if (quest.recurring === "daily") return true;
    if (quest.recurring === "weekly") {
      if (quest.repeatDays && quest.repeatDays.length) return quest.repeatDays.includes(date.getDay());
      return quest.dueDate ? parseDateKey(quest.dueDate).getDay() === date.getDay() : true;
    }
    if (quest.recurring === "custom") return !!quest.nextDue && quest.nextDue <= key;
    return quest.dueDate === key;
  }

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

    if (!loss || !loss.from) {
      playerData.xpLoss = { from: today, day: key, items: [], off: false };
      savePlayer();
      return;
    }

    if (loss.day === key) {
      const back = (loss.items || []).filter((item) => quests.some((q) => q.createdAt === item.id && doneOn(q, key)));
      if (back.length) {
        loss.items = loss.items.filter((item) => !back.includes(item));
        addXP(back.reduce((n, item) => n + item.xp, 0)); // saves the player data
      }
    } else if (loss.day < key) {
      loss.day = key;
      loss.items = [];
      if (!loss.off && key >= loss.from) {
        let left = totalXP();
        quests.filter((q) => q.mustDo && wasPlanned(q, yesterday) && !doneOn(q, key)).forEach((q) => {
          const xp = Math.min(left, getQuestXPReward(q));
          left -= xp;
          if (xp > 0) loss.items.push({ id: q.createdAt, name: q.name, xp });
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
      `−${loss.items.reduce((n, item) => n + item.xp, 0)} XP. Missed yesterday: ${loss.items.map((item) => item.name).join(", ")}`;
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
