/* Variables */
const questsDone = document.getElementById("questsDone");
const completeCurrentQuest = document.getElementById("completeCurrentQuest");
const currentQuestElement = document.getElementById("current-quest");
const timerDisplay = document.getElementById("timerDisplay");
const timerMinutes = document.getElementById("timerMinutes");
const startTimer = document.getElementById("startTimer");
const pauseTimer = document.getElementById("pauseTimer");
const resetTimer = document.getElementById("resetTimer");
const timerStatus = document.getElementById("timerStatus");
const skipCurrentQuest = document.getElementById("skipCurrentQuest");
const ongoingCurrentQuest = document.getElementById("ongoingCurrentQuest");
const overdueQuestsElement = document.getElementById("overdueQuests");
const upcomingQuestsElement = document.getElementById("upcomingQuests");
const anytimeQuestsElement = document.getElementById("anytimeQuests")
let user = localStorage.getItem("currentUserEmail");
let ascendLibrary, savedQuests, codexData, savedQuestSections, questCategories, skillTree, savedPlayerData, lastResetDate
let skippedToday = [];
let anytimeSkipped = [];
// Which list cards are expanded (show all) instead of the first 3
const expanded = { overdue: false, upcoming: false, anytime: false };
const PREVIEW_COUNT = 3;
const justSignedIn = window.location.hash.includes('access_token');
const timeTill = document.getElementById("time-till")
// Focus Timer: quest picker (these live up here because updateDashboard runs before the timer code below)
const focusSelect = document.getElementById("focusQuestSelect");
const focusTotalEl = document.getElementById("focusQuestTotal");
let focusListSignature = "";
let focusReady = false; // becomes true once the timer code below has run

function refreshUserScopedData() {
  user = localStorage.getItem("currentUserEmail");
  if (!user && !justSignedIn) {
    window.location.href = "splash.html";
    return false;
  }
  ascendLibrary = localStorage.getItem(user + "_ascendLibrary");
  savedQuests = localStorage.getItem(user + "_savedQuests");
  codexData = localStorage.getItem(user + "_codexData");
  savedQuestSections = localStorage.getItem(user + "_questSections");
  questCategories = localStorage.getItem(user + "_questCategories");
  skillTree = localStorage.getItem(user + "_skillTree");
  savedPlayerData = localStorage.getItem(user + "_playerData");
  lastResetDate = localStorage.getItem(user + "_lastResetDate");
  skippedToday = JSON.parse(localStorage.getItem(user + "_skippedToday")) || [];
  return true;
}

refreshUserScopedData();


const cancelCurrentQuest = document.getElementById("cancelCurrentQuest");
const moreCurrentQuest = document.getElementById("moreCurrentQuest");
let currentMoreFor = null;   // quest whose ⋯ buttons are open
let currentNotesFor = null;  // quest whose notes are open
let anytimeMoreFor = null;
let anytimeNotesFor = null;
const detailsCurrentQuest = document.getElementById("detailsCurrentQuest");
const currentQuestDetails = document.getElementById("currentQuestDetails");
const timeLeftInDay = document.getElementById("time-left-in-day")

// Adds the clickable "+N more" / "Show less" line under a list card
function addMoreToggle(element, total, key) {
  if (total <= PREVIEW_COUNT) return;
  const toggle = document.createElement("button");
  toggle.className = "more-toggle";
  toggle.textContent = expanded[key] ? "Show less" : `+${total - PREVIEW_COUNT} more`;
  toggle.onclick = () => {
    expanded[key] = !expanded[key];
    updateDashboard();
  };
  element.appendChild(toggle);
}

function renderQuestList(element, quests, key) {
  element.innerHTML = "";
  document.getElementById(key + "Card").hidden = quests.length === 0;

  const visible = expanded[key] ? quests : quests.slice(0, PREVIEW_COUNT);
  visible.forEach((q) => {
    const row = document.createElement("div");
    row.className = "dashboard-quest";
    row.textContent = q.name;
    element.appendChild(row);
  });
  addMoreToggle(element, quests.length, key);
}

function renderAnytimeList(element, list) {
  element.innerHTML = "";
  document.getElementById("anytimeCard").hidden = list.length === 0;

  const visible = expanded.anytime ? list : list.slice(0, PREVIEW_COUNT);
  visible.forEach((quest, index) => {
    const row = document.createElement("div");
    row.className = "anytime-row";

    const name = document.createElement("div");
    name.className = "anytime-name";
    name.textContent = quest.name;

    // Only the first anytime quest (the "current" one) gets buttons.
    // The rest are just names, like the Overdue and Upcoming lists.
    if (index > 0) {
      name.classList.add("anytime-name-plain");
      row.appendChild(name);
      element.appendChild(row);
      return;
    }

    const notesBox = document.createElement("div");
    notesBox.className = "anytime-notes-box";
    notesBox.hidden = !(quest.notes && anytimeNotesFor === quest.createdAt);
    notesBox.textContent = quest.notes || "";

    const doneBtn = document.createElement("button");
    doneBtn.className = "anytime-complete";
    doneBtn.textContent = "Complete";
    doneBtn.onclick = () => {
      completeQuest(quest);
      updateDashboard();
    };

    const skipBtn = document.createElement("button");
    skipBtn.className = "anytime-skip";
    skipBtn.textContent = "Skip";
    skipBtn.onclick = () => {
      anytimeSkipped = anytimeSkipped.filter((id) => id !== quest.createdAt);
      anytimeSkipped.push(quest.createdAt);
      updateDashboard();
    };

    const cancelBtn = document.createElement("button");
    cancelBtn.className = "anytime-cancel";
    cancelBtn.textContent = "Cancel today";
    cancelBtn.onclick = () => {
      cancelQuest(quest);
      updateDashboard();
    };

    const notesBtn = document.createElement("button");
    notesBtn.className = "anytime-notes";
    notesBtn.textContent = notesBox.hidden ? "Notes" : "Hide";
    notesBtn.onclick = () => {
      notesBox.hidden = !notesBox.hidden;
      anytimeNotesFor = notesBox.hidden ? null : quest.createdAt;
      notesBtn.textContent = notesBox.hidden ? "Notes" : "Hide";
    };

    // Cancel and Notes are behind ⋯
    const moreBtn = document.createElement("button");
    moreBtn.className = "anytime-notes";
    moreBtn.textContent = "⋯";
    moreBtn.setAttribute("aria-label", "More");
    const showMore = () => {
      const open = anytimeMoreFor === quest.createdAt;
      cancelBtn.hidden = !open;
      notesBtn.hidden = !open || !quest.notes;
      moreBtn.setAttribute("aria-expanded", String(open));
    };
    moreBtn.onclick = () => {
      anytimeMoreFor = anytimeMoreFor === quest.createdAt ? null : quest.createdAt;
      showMore();
    };
    showMore();

    const actions = document.createElement("div");
    actions.className = "anytime-actions";
    actions.append(doneBtn, skipBtn, moreBtn, cancelBtn, notesBtn);

    row.append(name, actions, notesBox);
    element.appendChild(row);
  });
  addMoreToggle(element, list.length, "anytime");
}
let currentQuestSkipCount = 0;
function getCurrentMission() {
  return getCurrentQuest(currentQuestSkipCount);
}

function getQuestTimeState(quest) {
  if (!quest) {
    return "unknown";
  }

  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  function getTimeMinutes(time) {
    if (!time) {
      return null;
    }

    const [hours, minutes] = time.split(":").map(Number);

    return hours * 60 + minutes;
  }

  const startMinutes = getTimeMinutes(quest.startTime);
  const endMinutes = getTimeMinutes(quest.endTime);

  // No time information
  if (startMinutes === null) {
    return "active";
  }

  // Quest hasn't started yet
  if (currentMinutes < startMinutes) {
    return "upcoming";
  }

  // Quest has an end time and that time has passed
  if (endMinutes !== null && currentMinutes >= endMinutes) {
    return "overdue";
  }

  // Currently inside the scheduled window
  return "active";
}
function skipQuest(quest) {
  if (!quest || quest.status === "completed") {
    return;
  }

  currentQuestSkipCount++;

  updateDashboard();

  window.dispatchEvent(new CustomEvent("questStateChanged"));
}
// Cancel and Notes are behind ⋯. What is open stays open while the page redraws.
function showCurrentMore(mission) {
  const open = currentMoreFor === mission.createdAt;
  const notesOpen = !!mission.notes && currentNotesFor === mission.createdAt;
  moreCurrentQuest.setAttribute("aria-expanded", String(open));
  cancelCurrentQuest.hidden = !open;
  detailsCurrentQuest.hidden = !open || !mission.notes;
  detailsCurrentQuest.textContent = notesOpen ? "Hide" : "Notes";
  currentQuestDetails.textContent = mission.notes || "";
  currentQuestDetails.hidden = !notesOpen;
}

function updateDashboard() {
  const todayQuests = (JSON.parse(localStorage.getItem(user + "_savedQuests")) || []).filter((quest) => { return isQuestScheduledToday(quest) && !isQuestPausedFromHome(quest); });
  const mission = getCurrentMission();

  // =====================
  // Current Mission
  // =====================

  if (mission) {
    const streak = (mission.recurring === "daily" || mission.recurring === "weekly") && mission.streakEnabled ? getCurrentStreak(mission) : 0
    currentQuestElement.innerHTML = "";
    const header = document.createElement("div");
    header.className = "current-quest-header";
    const nameEl = document.createElement("strong");
    nameEl.textContent = mission.name;
    header.appendChild(nameEl);
    if (streak > 0) {
      const badge = document.createElement("span");
      badge.className = "quest-streak-badge";
      badge.textContent = `🔥x${streak}`;
      header.appendChild(badge);
    }
    if (isQuestOngoing(mission)) {
      const ongoingBadge = document.createElement("span");
      ongoingBadge.className = "quest-ongoing-badge";
      ongoingBadge.textContent = "🟢 Ongoing";
      header.appendChild(ongoingBadge);
    }
    const late = !mission.noTime && getQuestTimeState(mission) === "overdue" && !isQuestOngoing(mission);
    const time = mission.startTime ? formatTime(mission.startTime) + (mission.endTime ? ` – ${formatTime(mission.endTime)}` : "") : "";
    const info = document.createElement("div");
    info.className = "current-quest-info";
    info.textContent = [late ? "🔴 Overdue" : "", time, `${mission.priority} priority`].filter(Boolean).join(" · ");
    currentQuestElement.append(header, info);
    completeCurrentQuest.hidden = false;
    ongoingCurrentQuest.hidden = false;
    ongoingCurrentQuest.textContent = isQuestOngoing(mission) ? "Stop" : "Ongoing";
    ongoingCurrentQuest.classList.toggle("active", isQuestOngoing(mission));
    skipCurrentQuest.hidden = false;
    moreCurrentQuest.hidden = false;
    showCurrentMore(mission);
  } else {
    currentQuestElement.textContent = "Nothing right now.";
    moreCurrentQuest.hidden = true;
    completeCurrentQuest.hidden = true;
    ongoingCurrentQuest.hidden = true;
    ongoingCurrentQuest.classList.remove("active");
    skipCurrentQuest.hidden = true;
    cancelCurrentQuest.hidden = true;
    detailsCurrentQuest.hidden = true;
    currentQuestDetails.hidden = true;
  }

  const overdueQuests = todayQuests.filter((quest) => {
    if (mission && quest.createdAt === mission.createdAt) return false; // it is already on top, marked Overdue
    return quest.status === "active" && !quest.cancelledToday && getQuestTimeState(quest) === "overdue";
  });

  // Use the live quest objects (not the storage copy) so Complete/Cancel really save
  const anytimeQuests = getTodaysQuests().filter((quest) => {
    return quest.status === "active" && !quest.cancelledToday && quest.noTime;
  });
  anytimeQuests.sort((a, b) => anytimeSkipped.indexOf(a.createdAt) - anytimeSkipped.indexOf(b.createdAt));

  // Other quests whose time is right now. They are in no other list, so name them here
  const alsoNow = getTodaysQuests().filter((quest) => {
    return quest !== mission && quest.status === "active" && !quest.cancelledToday && !quest.noTime && quest.startTime && getQuestTimeState(quest) === "active";
  });
  const alsoNowElement = document.getElementById("alsoNow");
  alsoNowElement.hidden = alsoNow.length === 0;
  alsoNowElement.textContent = "Also now: " + alsoNow.map((q) => q.name + (q.endTime ? ` (until ${formatTime(q.endTime)})` : "")).join(", ");

  renderQuestList(overdueQuestsElement, overdueQuests, "overdue");
  renderAnytimeList(anytimeQuestsElement, anytimeQuests);

  const upcoming = getUpcomingQuests();

  renderQuestList(upcomingQuestsElement, upcoming, "upcoming");

  // =====================
  // Quest Stats
  // =====================

  const completed = todayQuests.filter((q) => q.completed).length;

  questsDone.textContent = `${completed} of ${todayQuests.length} quests done`;
  updateStreakWarning();
  updateTimeTill();

  refreshFocusQuestList();
}

completeCurrentQuest.onclick = function () {
  const mission = getCurrentMission();

  if (!mission) {
    return;
  }

  completeQuest(mission);

  // Completing a quest returns us to the real Current Quest.
  currentQuestSkipCount = 0;

  updateDashboard();
};

ongoingCurrentQuest.onclick = function () {
  const mission = getCurrentMission();
  if (!mission) return;
  toggleQuestOngoing(mission);
  updateDashboard();
};

skipCurrentQuest.onclick = function () {
  const mission = getCurrentMission();

  if (!mission) return;

  // Skipping means he is not doing it, so it is no longer ongoing
  if (isQuestOngoing(mission)) {
    mission.ongoingOn = null;
    saveQuests();
  }

  skipQuest(mission);

  updateDashboard();
};

cancelCurrentQuest.onclick = function () {
  const mission = getCurrentMission();
  if (!mission) return;
  cancelQuest(mission);
  currentQuestSkipCount = 0;
  updateDashboard();
};

detailsCurrentQuest.onclick = function () {
  const mission = getCurrentMission();
  if (!mission) return;
  currentNotesFor = currentNotesFor === mission.createdAt ? null : mission.createdAt;
  showCurrentMore(mission);
};

moreCurrentQuest.onclick = function () {
  const mission = getCurrentMission();
  if (!mission) return;
  currentMoreFor = currentMoreFor === mission.createdAt ? null : mission.createdAt;
  showCurrentMore(mission);
};

updateDashboard();

window.addEventListener("questStateChanged", () => {
  updateDashboard();
});

// Re-read the signed-in user's actual data once Supabase's pull genuinely
// finishes, and redraw. Covers the case where this page's very first paint
// above ran before sign-in had resolved (see refreshUserScopedData above).
// whenSyncReady is shared in supabase-config.js — it also just runs
// immediately if window.syncReady is already true, so this is safe even
// though updateDashboard() already ran once above.
whenSyncReady(() => {
  if (refreshUserScopedData()) {
    updateDashboard();
    // If sync was already ready, the timer code below hasn't run yet; it restores itself at the end
    if (focusReady) restoreFocusSession();
  }
});

// =====================
// TIMER (linked to a quest)
// =====================
// The timer counts against real clock time (endAt), so it stays correct when the
// app is in the background or you switch pages. The running session is kept in
// localStorage on this device only, and the focused seconds are added to the quest.

let timer;
let timeLeft = Number(timerMinutes.value) * 60;
let running = false;
let endAt = 0;           // when the countdown reaches 0 (ms), only while running
let segStart = 0;        // when the current running stretch started (ms)
let segLeft = 0;         // seconds that were left when this stretch started
let focusQuestId = null; // quest this running stretch counts for
let focusRestored = false;
const FOCUS_NOTIFICATION_ID = 90001; // 1 and 2 are Codex/adaptive, 100000+ are quest reminders
updateTimerButtons();

function updateTimerDisplay() {
  const hours = Math.floor(timeLeft / 3600);
  const minutes = Math.floor((timeLeft % 3600) / 60);
  const seconds = timeLeft % 60;

  timerDisplay.textContent = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

updateTimerDisplay();
updateTimerButtons();

// ---------- quest picker ----------

function selectedFocusQuestId() {
  return focusSelect && focusSelect.value ? Number(focusSelect.value) : null;
}

function findFocusQuest(id) {
  return id ? quests.find((q) => q.createdAt === id) : null;
}

// Fills the dropdown with today's active quests. Only rebuilds when the list changed,
// so the dropdown doesn't close on your finger while you are choosing.
function refreshFocusQuestList() {
  if (!focusSelect || !focusReady) return;
  const items = getTodaysQuests()
    .filter((quest) => quest.status === "active" && !quest.cancelledToday)
    .map((quest) => ({ id: String(quest.createdAt), name: quest.name }));

  // Keep the chosen quest in the list even if it was just completed
  const keepId = focusQuestId ? String(focusQuestId) : focusSelect.value;
  if (keepId && !items.some((item) => item.id === keepId)) {
    const kept = findFocusQuest(Number(keepId));
    if (kept) items.push({ id: keepId, name: kept.name });
  }

  const signature = JSON.stringify(items);
  if (signature === focusListSignature) return;
  focusListSignature = signature;

  const chosen = focusSelect.value;
  focusSelect.innerHTML = "";
  const none = document.createElement("option");
  none.value = "";
  none.textContent = "— No quest —";
  focusSelect.appendChild(none);
  items.forEach((item) => {
    const option = document.createElement("option");
    option.value = item.id;
    option.textContent = item.name;
    focusSelect.appendChild(option);
  });
  focusSelect.value = items.some((item) => item.id === chosen) ? chosen : "";
  updateFocusTotal();
}

function setFocusQuest(id) {
  focusQuestId = id || null;
  if (focusSelect) {
    if (!id) {
      focusSelect.value = "";
    } else {
      const text = String(id);
      if (![...focusSelect.options].some((option) => option.value === text)) {
        const quest = findFocusQuest(id);
        if (quest) {
          const option = document.createElement("option");
          option.value = text;
          option.textContent = quest.name;
          focusSelect.appendChild(option);
        }
      }
      focusSelect.value = text;
      if (focusSelect.value !== text) focusQuestId = null; // quest no longer exists
    }
  }
  updateFocusTotal();
}

function updateFocusTotal() {
  if (!focusTotalEl) return;
  const id = selectedFocusQuestId();
  const quest = findFocusQuest(id);
  if (!quest) {
    focusTotalEl.textContent = "";
    return;
  }
  // Include the stretch that is running right now
  const live = running && focusQuestId === id
    ? Math.min(segLeft, Math.max(0, Math.floor((Date.now() - segStart) / 1000)))
    : 0;
  const today = ((quest.focusByDay || {})[getTodayDateKey()] || 0) + live;
  const total = (quest.focusSeconds || 0) + live;
  focusTotalEl.textContent = `⏱ Today ${formatFocusTime(today)} · Total ${formatFocusTime(total)}`;
}

// ---------- saving focus time to the quest ----------

function addFocusSeconds(questId, seconds) {
  seconds = Math.floor(seconds);
  if (!questId || seconds <= 0) return;
  const quest = findFocusQuest(questId);
  if (!quest) return;
  const today = getTodayDateKey();
  quest.focusSeconds = (quest.focusSeconds || 0) + seconds;
  if (!quest.focusByDay) quest.focusByDay = {};
  quest.focusByDay[today] = (quest.focusByDay[today] || 0) + seconds;
  saveQuests();
}

// Ends the current running stretch: saves the seconds focused so far, returns them.
// `now` is capped at endAt so a late wake-up never counts more than was planned.
function closeSegment(now) {
  const elapsed = Math.min(segLeft, Math.max(0, Math.floor((Math.min(now, endAt) - segStart) / 1000)));
  addFocusSeconds(focusQuestId, elapsed);
  return elapsed;
}

// ---------- notification when the session ends (works with the app closed) ----------

function getFocusNotifier() {
  return typeof LocalNotifications !== "undefined" && LocalNotifications && LocalNotifications.schedule
    ? LocalNotifications
    : null;
}

async function scheduleFocusNotification() {
  const notifier = getFocusNotifier();
  if (!notifier) return;
  try {
    await notifier.cancel({ notifications: [{ id: FOCUS_NOTIFICATION_ID }] });
    const quest = findFocusQuest(focusQuestId);
    await notifier.schedule({
      notifications: [{
        id: FOCUS_NOTIFICATION_ID,
        title: "⏱ Focus session done",
        body: quest ? `Nice work on "${quest.name}".` : "Time's up!",
        schedule: { at: new Date(endAt), allowWhileIdle: true },
      }],
    });
  } catch (error) {
    console.log("Focus notification failed:", error);
  }
}

async function cancelFocusNotification() {
  const notifier = getFocusNotifier();
  if (!notifier) return;
  try {
    await notifier.cancel({ notifications: [{ id: FOCUS_NOTIFICATION_ID }] });
  } catch (error) {
    console.log("Focus notification cancel failed:", error);
  }
}

// ---------- remembering the session across pages / app restarts ----------

function focusStorageKey() {
  return localStorage.getItem("currentUserEmail") + "_focusSession";
}

function saveFocusSession() {
  if (!localStorage.getItem("currentUserEmail")) return;
  try {
    localStorage.setItem(focusStorageKey(), JSON.stringify({
      running, endAt, segStart, segLeft, timeLeft,
      minutes: timerMinutes.value,
      questId: running ? focusQuestId : selectedFocusQuestId(),
    }));
  } catch (error) {
    console.log("Could not save focus session:", error);
  }
}

function restoreFocusSession() {
  if (running || focusRestored || !localStorage.getItem("currentUserEmail")) return;
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(focusStorageKey()));
  } catch (error) {
    saved = null;
  }
  if (!saved) return;
  focusRestored = true;

  setFocusQuest(saved.questId);
  if (saved.minutes !== undefined) timerMinutes.value = saved.minutes;

  if (saved.running) {
    focusQuestId = saved.questId || null;
    segStart = saved.segStart;
    segLeft = saved.segLeft;
    endAt = saved.endAt;
    if (Date.now() >= endAt) {
      // The session ended while you were away (the notification already told you)
      finishTimer(true);
      return;
    }
    running = true;
    timeLeft = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
    timer = setInterval(tick, 500);
    setTimerStatus("running");
  } else {
    timeLeft = saved.timeLeft || 0;
    setTimerStatus(timeLeft > 0 ? "paused" : "ready");
  }
  updateTimerDisplay();
  updateTimerButtons();
}

// ---------- the countdown ----------

function tick() {
  const now = Date.now();
  if (now >= endAt) {
    finishTimer(false);
    return;
  }
  const left = Math.max(0, Math.ceil((endAt - now) / 1000));
  if (left !== timeLeft) {
    timeLeft = left;
    updateTimerDisplay();
    updateFocusTotal();
  }
}

function finishTimer(quiet) {
  clearInterval(timer);
  closeSegment(endAt);
  running = false;
  timeLeft = 0;
  updateFocusTotal();
  updateTimerDisplay();
  updateTimerButtons();
  setTimerStatus("finished");
  saveFocusSession();
  // In the app the scheduled notification already announces it; in a browser use an alert
  if (!quiet && !getFocusNotifier()) alert("Time's up!");
}

startTimer.onclick = function () {
  if (running) return;
  if (timeLeft <= 0) {
    timerMinutes.focus();
    return;
  }

  const now = Date.now();
  focusQuestId = selectedFocusQuestId();
  running = true;
  segStart = now;
  segLeft = timeLeft;
  endAt = now + timeLeft * 1000;
  timer = setInterval(tick, 500);

  updateTimerButtons();
  setTimerStatus("running");
  scheduleFocusNotification();
  saveFocusSession();
};

pauseTimer.onclick = function () {
  if (!running) return;
  clearInterval(timer);
  const elapsed = closeSegment(Date.now());
  running = false;
  timeLeft = Math.max(0, segLeft - elapsed);
  updateFocusTotal();
  updateTimerDisplay();
  updateTimerButtons();
  setTimerStatus("paused");
  cancelFocusNotification();
  saveFocusSession();
};

resetTimer.onclick = function () {
  if (running) {
    clearInterval(timer);
    closeSegment(Date.now());
  }
  running = false;

  timeLeft = 0;
  timerMinutes.value = 0;

  updateFocusTotal();
  updateTimerDisplay();
  updateTimerButtons();
  setTimerStatus("ready");
  cancelFocusNotification();
  saveFocusSession();
};

// 15 / 30 / 45 / 60: one tap sets the time
document.querySelectorAll("#timerSet button").forEach((button) => {
  button.onclick = () => {
    if (running) return;
    timerMinutes.value = button.dataset.minutes;
    timerMinutes.onchange();
  };
});

timerMinutes.onchange = function () {
  if (!running) {
    timeLeft = Number(timerMinutes.value) * 60;
    updateTimerDisplay();
    updateTimerButtons();
    setTimerStatus("ready");
    saveFocusSession();
  }
};

// Switching quest mid-session: time so far goes to the old quest, the rest to the new one
if (focusSelect) {
  focusSelect.onchange = function () {
    if (running) {
      const now = Date.now();
      closeSegment(now);
      segStart = now;
      segLeft = Math.max(0, Math.ceil((endAt - now) / 1000));
      focusQuestId = selectedFocusQuestId();
      scheduleFocusNotification();
    }
    updateFocusTotal();
    saveFocusSession();
  };
}

function setTimerStatus(state) {
  timerStatus.className = "timer-status";

  switch (state) {
    case "running":
      timerStatus.classList.add("running");
      timerStatus.textContent = "🟢 Running";
      break;

    case "paused":
      timerStatus.classList.add("paused");
      timerStatus.textContent = "🟡 Paused";
      break;

    case "finished":
      timerStatus.classList.add("finished");
      timerStatus.textContent = "🔵 Complete";
      break;

    default:
      timerStatus.textContent = "";
  }
}
function updateTimerButtons() {
  pauseTimer.disabled = !running;
  timerMinutes.disabled = running;
  document.querySelectorAll("#timerSet button").forEach((button) => {
    button.disabled = running;
    button.classList.toggle("chosen", button.dataset.minutes === timerMinutes.value);
  });

  if (running) {
    startTimer.disabled = true;
    startTimer.textContent = "Running...";
  } else {
    startTimer.disabled = false;

    if (timeLeft > 0 && timeLeft < Number(timerMinutes.value) * 60) {
      startTimer.textContent = "Resume";
    } else {
      startTimer.textContent = "Start";
    }
  }
}

// Pick up a session that was running before this page loaded
focusReady = true;
refreshFocusQuestList();
restoreFocusSession();

/* How many Codex cards are due right now (same rule as codex.js) */

function updateCardsDue() {
  let decks = []
  try {
    decks = JSON.parse(localStorage.getItem(user + "_deckList")) || []
  } catch (error) { }
  if (!Array.isArray(decks)) decks = []
  const due = decks.reduce((n, deck) => n + ((deck && deck.cards) || []).filter((card) => card && card.nextReview <= Date.now()).length, 0)
  const chip = document.getElementById("cardsChip")
  chip.hidden = due === 0
  chip.textContent = `🧠 ${due} ${due === 1 ? "card" : "cards"} due`
}

updateCardsDue()
setInterval(updateCardsDue, 60000)

// Journal entries whose look-back date has come (same rule as journal.js)
function updateJournalChip() {
  let entries = []
  try {
    entries = JSON.parse(localStorage.getItem(user + "_journalEntries")) || []
  } catch (error) { }
  const today = getTodayDateKey()
  const due = (Array.isArray(entries) ? entries : []).filter((entry) => entry && /^\d{4}-\d{2}-\d{2}$/.test(entry.reviewDate || "") && entry.reviewDate <= today && !entry.reviewedAt).length
  const chip = document.getElementById("journalChip")
  chip.hidden = due === 0
  chip.textContent = `📓 ${due} journal ${due === 1 ? "entry" : "entries"} to look back on`
}
updateJournalChip()
setInterval(updateJournalChip, 60000)
whenSyncReady(updateJournalChip)

// From 7 PM: streaks of 3 or more that end tonight. Left out: quests whose time is still to come,
// quests he cancelled today, and habits that still have their one allowed miss.
function updateStreakWarning() {
  const line = document.getElementById("streakLine")
  const risk = new Date().getHours() < 19 ? [] : getTodaysQuests()
    .filter((quest) => (quest.recurring === "daily" || quest.recurring === "weekly") && quest.streakEnabled
      && quest.status === "active" && !quest.cancelledToday && (quest.noTime || getQuestTimeState(quest) !== "upcoming"))
    .map((quest) => ({ name: quest.name, ...getStreakInfo(quest) }))
    .filter((quest) => quest.current >= 3 && !quest.graceLeft)
    .sort((a, b) => b.current - a.current)
  line.hidden = risk.length === 0
  if (line.hidden) return
  const names = risk.slice(0, 3).map((quest) => `${quest.name} (${quest.current})`).join(", ")
  line.textContent = `🔥 ${risk.length === 1 ? "This streak ends" : "These streaks end"} tonight: ${names}${risk.length > 3 ? ` +${risk.length - 3} more` : ""}`
}
setInterval(updateStreakWarning, 60000)
whenSyncReady(updateCardsDue)

/* Calculates how much time is left before the day ends*/

function updateTimeLeft() {
  const now = new Date()
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  const secondsLeft = Math.ceil((midnight - now) / 1000)
  const hoursLeft = Math.floor(secondsLeft / 3600)
  const minsLeft = String(Math.floor((secondsLeft % 3600) / 60)).padStart(2, "0")
  const secsLeft = String(secondsLeft % 60).padStart(2, "0")
  timeLeftInDay.textContent = `${hoursLeft}h ${minsLeft}m ${secsLeft}s left today`
}


updateTimeLeft()
setInterval(updateTimeLeft, 1000)

/* Calculates how much time is till a quest starts */

function updateTimeTill() {
  const upcomingQuests = getUpcomingQuests()
  const upcomingQuest = upcomingQuests[0]
  if (!upcomingQuest || !upcomingQuest.startTime) {
    timeTill.textContent = ""
    return
  }
  const upcomingQuestStart = upcomingQuest.startTime
  const startTime = upcomingQuestStart.split(":")
  const [hours, minutes] = startTime.map(Number)
  const today = new Date()
  const target = new Date()
  target.setHours(hours, minutes, 0, 0)
  const diff = target - today
  const totalSeconds = Math.floor(diff / 1000)
  const hoursLeft = Math.floor(totalSeconds / 3600)
  const minutesLeft = Math.floor((totalSeconds % 3600) / 60)
  if (totalSeconds < 0) {
    timeTill.textContent = ""
    return
  }
  timeTill.textContent = hoursLeft > 0 ? `in ${hoursLeft}h ${minutesLeft}m` : minutesLeft > 0 ? `in ${minutesLeft}m` : "in under 1m"
}

setInterval(updateTimeTill, 1000)