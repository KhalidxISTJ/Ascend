const addQuestBtn = document.getElementById("addQuestBtn");
const questInput = document.getElementById("questInput");
const currentQuest = document.getElementById("current-quest");
const questList = document.getElementById("questList");
const completedQuestList = document.getElementById("completedQuestList");
const notTodayQuestList = document.getElementById("notTodayQuestList")
const questCategoryElement = document.getElementById("questCategory");
const questDifficultyElement = document.getElementById("questDifficulty");
const questRecurringElement = document.getElementById("questRecurring");
const questStartTimeElement = document.getElementById("questStartTime");
const questEndTimeElement = document.getElementById("questEndTime");
const questPriority = document.getElementById("questPriority");
const questSearch = document.getElementById("questSearch");
const newQuestBtn = document.getElementById("newQuestBtn");
const questCreator = document.querySelector(".quest-creator");
const questSections = document.getElementById("questSections");
const questDueDateElement = document.getElementById("questDueDate");
const addCategoryBtn = document.getElementById("addCategoryBtn");
const sortQuestsElement = document.getElementById("sortQuests");
const daySelectorContainer = document.getElementById("daySelectorContainer");
const repeatDayCheckboxes = document.querySelectorAll(".repeat-day");
const questUser = localStorage.getItem("currentUserEmail");
const questStreakEnabledElement = document.getElementById("questStreakEnabled");
const wizardSteps = document.querySelectorAll(".wizard-step")
const wizardBack = document.getElementById("wizardBack")
const wizardNext = document.getElementById("wizardNext")
const noTimeBox = document.getElementById("questAnytime")
const wizardCancel = document.getElementById("wizardCancel")
const reviewSummary = document.getElementById("reviewSummary")
const questAdaptiveElement = document.getElementById("questAdaptive")
const startingGap = { Easy: 2880, Medium: 1440, Hard: 720, Extreme: 360 };
const ratingMultiplier = { 1: "2", 2: "1.2", 3: "0.5" }
const questNotesElement = document.getElementById("questNotes")
const questRemindInQuietElement = document.getElementById("questRemindInQuiet")
const questMustDoElement = document.getElementById("questMustDo")
const questFirstActionElement = document.getElementById("questFirstAction")
const questWhyElement = document.getElementById("questWhy")
const mustDoContainer = document.getElementById("mustDoContainer")
const mustDoError = document.getElementById("mustDoError")
const questTimingModeElement = document.getElementById("questTimingMode")
const chainContainer = document.getElementById("chainContainer")
const fixedTimeContainer = document.getElementById("fixedTimeContainer")
const chainAnchorElement = document.getElementById("chainAnchor")
const chainModeElement = document.getElementById("chainMode")
const chainEndModeElement = document.getElementById("chainEndMode")
const chainLengthRow = document.getElementById("chainLengthRow")
const chainEndClockRow = document.getElementById("chainEndClockRow")
const chainEndClockElement = document.getElementById("chainEndClock")
const chainEndHintElement = document.getElementById("chainEndHint")
const chainAllowLateElement = document.getElementById("chainAllowLate")
const chainGapElement = document.getElementById("chainGap")
const chainDurationElement = document.getElementById("chainDuration")
const chainPreviewElement = document.getElementById("chainPreview")
const chainErrorElement = document.getElementById("chainError")
const customIntervalContainer = document.getElementById("customIntervalContainer")
const questRepeatEveryElement = document.getElementById("questRepeatEvery")
const questPageLinkElement = document.getElementById("questPageLink")
const questAttachToElement = document.getElementById("questAttachTo")
const skillOptionsElement = document.getElementById("skillOptions")
const skillPinnedElement = document.getElementById("skillPinned")
const skillAdaptiveElement = document.getElementById("skillAdaptive")
const skillSlotsRow = document.getElementById("skillSlotsRow")
const questSkillSlotsElement = document.getElementById("questSkillSlots")
const wizardNameError = document.getElementById("wizardNameError")
const repeatError = document.getElementById("repeatError")
const wizardTitleElement = document.getElementById("wizardTitle")
const wizardStepLabel = document.getElementById("wizardStepLabel")
const wizardStepName = document.getElementById("wizardStepName")
const wizardBarFill = document.getElementById("wizardBarFill")
const { LocalNotifications } = (typeof Capacitor !== "undefined") ? Capacitor.Plugins : {};
let currentStep = 1


/* =======================================================
   PRAYER TIMES API (ISNA method, 15 / 15 degrees)
   The place comes from the phone's location. If that fails, the last place
   that worked is used, and if there is none yet, Albany.
======================================================= */

const ALBANY_COORDS = {
  latitude: 42.6526,
  longitude: -73.7562,
  method: 99, // Custom
  fajrAngle: 15,
  ishaAngle: 15,
};

// Last place that worked on THIS device (not synced, every device finds its own place)
function getSavedPrayerLocation() {
  try {
    const saved = JSON.parse(localStorage.getItem(questUser + "_prayerLocation"));
    if (saved && Number.isFinite(saved.latitude) && Number.isFinite(saved.longitude)) {
      return { latitude: saved.latitude, longitude: saved.longitude };
    }
  } catch (e) { }
  return null;
}

// Asks the device where it is. Gives back { latitude, longitude } or null. Never throws and
// never waits longer than the timeout (a permission prompt left open would wait forever).
function getDeviceLocation(timeoutMs = 8000) {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      resolve(null);
      return;
    }
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), timeoutMs + 2000);
    try {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const c = position && position.coords;
          if (!c || !Number.isFinite(c.latitude) || !Number.isFinite(c.longitude)) {
            finish(null);
            return;
          }
          // 2 decimals is about 1 km, more than enough for prayer times
          finish({
            latitude: Math.round(c.latitude * 100) / 100,
            longitude: Math.round(c.longitude * 100) / 100,
          });
        },
        () => finish(null),
        { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 6 * 60 * 60 * 1000 },
      );
    } catch (e) {
      finish(null);
    }
  });
}

async function getPrayerLocation() {
  const found = await getDeviceLocation();
  if (found) {
    try {
      localStorage.setItem(questUser + "_prayerLocation", JSON.stringify(found));
    } catch (e) { }
    return { ...found, source: "phone" };
  }
  const saved = getSavedPrayerLocation();
  if (saved) return { ...saved, source: "saved" };
  return { latitude: ALBANY_COORDS.latitude, longitude: ALBANY_COORDS.longitude, source: "albany" };
}

async function getPrayerTimes() {
  try {
    const place = await getPrayerLocation();
    console.log(`🕌 Prayer times for ${place.latitude}, ${place.longitude} (${place.source})`);
    const response = await fetch(
      `https://api.aladhan.com/v1/timings?latitude=${place.latitude}&longitude=${place.longitude}&method=99&fajrAngle=${ALBANY_COORDS.fajrAngle}&ishaAngle=${ALBANY_COORDS.ishaAngle}`,
    );
    const data = await response.json();
    return data.data.timings;
  } catch (error) {
    console.error("Failed to fetch prayer times:", error);
    return null;
  }
}

function formatTimeForQuest(timeStr) {
  if (!timeStr) return "00:00";
  const [hours, minutes] = timeStr.split(":");
  return `${hours}:${minutes}`;
}

async function updatePrayerQuests() {
  const times = await getPrayerTimes();
  if (!times) return;

  const saved = localStorage.getItem(questUser + "_savedQuests");
  if (!saved) return;

  const quests = JSON.parse(saved);
  let updated = false;

  // A Must do prayer rings until the prayer window closes (Fajr until sunrise, the others until the next prayer)
  const windowEndOf = { Fajr: "Sunrise", Dhuhr: "Asr", Asr: "Maghrib", Maghrib: "Isha" };

  quests.forEach((quest) => {
    if (quest.isPrayer && times[quest.prayerType]) {
      if (quest.mustDo) {
        const key = windowEndOf[quest.prayerType];
        let want = key && times[key] ? formatTimeForQuest(times[key]) : "23:59";
        if (quest.prayerType === "Isha" && times.Maghrib && times.Fajr) {
          // Isha ends with the first third of the night (Maghrib to the next Fajr)
          const toM = (t) => { const p = String(t).split(":"); return Number(p[0]) * 60 + Number(p[1]); };
          const mag = toM(times.Maghrib);
          const third = Math.round((toM(times.Fajr) + 1440 - mag) / 3);
          const e = Math.min(mag + third, 23 * 60 + 59);
          want = String(Math.floor(e / 60)).padStart(2, "0") + ":" + String(e % 60).padStart(2, "0");
        }
        const startNow = formatTimeForQuest(times[quest.prayerType]);
        if (want > startNow && quest.endTime !== want) {
          quest.endTime = want;
          updated = true;
        }
      }
      const newTime = formatTimeForQuest(times[quest.prayerType]);
      if (quest.startTime !== newTime) {
        // Keep the quest's length: if the prayer time moves, the end time moves with it
        const toM = (t) => { const p = String(t || "").split(":"); return p.length >= 2 ? Number(p[0]) * 60 + Number(p[1]) : NaN; };
        const oldS = toM(quest.startTime), oldE = toM(quest.endTime), newS = toM(newTime);
        if (!quest.mustDo && !isNaN(oldS) && !isNaN(oldE) && oldE > oldS && !isNaN(newS)) {
          const newE = Math.min(newS + (oldE - oldS), 23 * 60 + 59);
          quest.endTime = String(Math.floor(newE / 60)).padStart(2, "0") + ":" + String(newE % 60).padStart(2, "0");
        }
        quest.startTime = newTime;
        updated = true;
        console.log(`🕌 Updated ${quest.prayerType} to ${newTime}`);
      }
    }
  });

  if (updated) {
    // Worked out by the app, not changed by the person: keep it on this device and do not mark it
    // as newer. Two devices can get slightly different times (location), and used to fight over them.
    localStorage.setItem(questUser + "_savedQuests", JSON.stringify(quests));
    loadQuests();
    resolveChainedQuests(); // prayer times moved, so quests chained to them move too
    renderQuests();
    if (typeof requestReminderReschedule === "function") requestReminderReschedule();
    if (typeof updateDashboard === "function") {
      updateDashboard();
    }
  }
}

// =====================================================
// DATE HELPERS
// =====================================================

function getTodayString() {
  return getTodayDateKey();
}

function getYesterdayString() {
  return getDaysAgoString(1);
}
function getDaysAgoString(daysAgo) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function getDateString(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

// Turn "YYYY-MM-DD" into a LOCAL date (new Date("YYYY-MM-DD") is UTC, which is a day early in New York)
function parseDateKey(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

// NEW: Get today's date as a simple string (no time)
function getTodayDateKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

// NEW: Check if it's a new day since last reset
function isNewDay() {
  const lastReset = localStorage.getItem(questUser + "_lastResetDate");
  const today = getTodayDateKey();

  if (!lastReset) {
    return true;
  }

  return lastReset !== today;
}

// =====================
// Quest Data
// =====================

let quests = [];

let sections = [];

let currentSection = "Morning";

let categories = [];

let editingQuest = null;
// Set when the quest wizard was opened from a Roadmap step ("+ Quest" on the step)
let pendingStepLink = null;

let searchText = "";

let currentSort = "date";

// =====================
// Default Data
// =====================

const defaultSections = ["Morning", "School", "General", "Night"];
const defaultCategories = ["Faith", "School", "Fitness", "General"];

// =====================================================
// RECURRING DROPDOWN - Show/Hide Day Selector
// =====================================================

if (questRecurringElement) {
  questRecurringElement.addEventListener("change", function () {
    if (daySelectorContainer) {
      daySelectorContainer.style.display =
        this.value === "weekly" ? "block" : "none";
    }
    if (customIntervalContainer) {
      customIntervalContainer.style.display =
        this.value === "custom" ? "block" : "none";
    }
  });
}

// =====================================================
// NO TIME (ANYTIME) CHECKBOX - lock the time inputs
// =====================================================

function updateTimeInputsLock() {
  const locked = noTimeBox ? noTimeBox.checked : false;
  if (questStartTimeElement) {
    questStartTimeElement.disabled = locked;
    if (locked) questStartTimeElement.value = "";
  }
  if (questEndTimeElement) {
    questEndTimeElement.disabled = locked;
    if (locked) questEndTimeElement.value = "";
  }
}

if (noTimeBox) {
  noTimeBox.addEventListener("change", updateTimeInputsLock);
}

// =====================================================
// CHAINED QUESTS - the "Timing" part of the form
// =====================================================

function isChainedMode() {
  return !!questTimingModeElement && questTimingModeElement.value === "chained";
}

// True when `candidate` follows the quest with id `selfId`, directly or through a chain.
// Used to stop circles: such a quest can't be picked as the one to follow.
function chainFollowsQuest(candidate, selfId) {
  const seen = new Set();
  let current = candidate;
  while (current && !seen.has(current.createdAt)) {
    if (current.createdAt === selfId) return true;
    seen.add(current.createdAt);
    if (!isChainedQuest(current)) return false;
    current = quests.find((q) => String(q.createdAt) === String(current.anchor.questId));
  }
  return false;
}

function readChainForm() {
  const rawId = chainAnchorElement ? chainAnchorElement.value : "";
  const gap = chainGapElement && chainGapElement.value !== "" ? Number(chainGapElement.value) : NaN;
  const duration = chainDurationElement && chainDurationElement.value !== "" ? Number(chainDurationElement.value) : NaN;
  const endMode = chainEndModeElement && (chainEndModeElement.value === "length" || chainEndModeElement.value === "time")
    ? chainEndModeElement.value
    : "none";
  return {
    anchorId: rawId === "" ? null : Number(rawId),
    mode: chainModeElement && chainModeElement.value === "before" ? "before" : "after",
    gap,
    endMode,
    duration,
    endClock: chainEndClockElement ? chainEndClockElement.value : "",
    allowLate: !!(chainAllowLateElement && chainAllowLateElement.checked),
  };
}

// The part of the rule that says how the quest ends (used for the preview and for saving)
function chainEndRule(v) {
  return {
    durationMin: v.endMode === "length" && Number.isFinite(v.duration) ? v.duration : null,
    endClock: v.endMode === "time" && v.mode === "after" && clockToMinutes(v.endClock) !== null ? v.endClock : null,
  };
}

// Fills the "Follows this quest" list: every other quest that does not (directly or
// indirectly) follow the quest being edited. Quests without a start time are shown
// greyed out, so it is clear why they can't be picked yet.
function refreshChainAnchorOptions(selectedId) {
  if (!chainAnchorElement) return;
  const selfId = editingQuest ? editingQuest.createdAt : null;
  const hasTime = (q) => !q.noTime && clockToMinutes(q.startTime) !== null;
  const candidates = quests
    .filter((q) => q.createdAt !== selfId)
    .filter((q) => selfId === null || !chainFollowsQuest(q, selfId))
    .sort((a, b) => {
      if (hasTime(a) !== hasTime(b)) return hasTime(a) ? -1 : 1; // quests with a time first
      return (clockToMinutes(a.startTime) || 0) - (clockToMinutes(b.startTime) || 0) || a.name.localeCompare(b.name);
    });

  chainAnchorElement.innerHTML = "";
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "— pick a quest —";
  chainAnchorElement.appendChild(placeholder);
  candidates.forEach((q) => {
    const option = document.createElement("option");
    option.value = String(q.createdAt);
    if (hasTime(q)) {
      option.textContent = `${q.name} (${formatTime(q.startTime)}${q.endTime ? " - " + formatTime(q.endTime) : ""})`;
    } else {
      option.textContent = `${q.name} (${q.noTime ? "Anytime quest" : "no time set"} - give it a start time first)`;
      option.disabled = true;
    }
    chainAnchorElement.appendChild(option);
  });
  const wanted = selectedId === undefined || selectedId === null ? "" : String(selectedId);
  chainAnchorElement.value = candidates.some((q) => String(q.createdAt) === wanted && hasTime(q)) ? wanted : "";
}

// What the quest would get right now, or null: { startMin, endMin }
function getChainPreview() {
  const v = readChainForm();
  if (v.anchorId === null || !Number.isFinite(v.gap)) return null;
  const anchor = quests.find((q) => q.createdAt === v.anchorId);
  if (!anchor) return null;
  const startMin = clockToMinutes(anchor.startTime);
  if (startMin === null) return null;
  return chainedTimesFromAnchor(
    { startMin, endMin: clockToMinutes(anchor.endTime) },
    { mode: v.mode, gapMin: v.gap, ...chainEndRule(v) },
  );
}

function updateChainPreview() {
  if (!chainPreviewElement) return;
  const p = getChainPreview();
  if (!p) {
    const anyTimed = chainAnchorElement && [...chainAnchorElement.options].some((o) => o.value !== "" && !o.disabled);
    chainPreviewElement.textContent = anyTimed
      ? ""
      : "None of your other quests has a start time yet. Give the quest you want to follow a start time first, then come back.";
    return;
  }
  chainPreviewElement.textContent = `Right now this quest would start at ${formatTime(minutesToClock(p.startMin))}` +
    (p.endMin !== null ? ` and end at ${formatTime(minutesToClock(p.endMin))}` : " and have no end time") +
    ". If the other quest moves, this one moves with it.";
  if (p.note) {
    chainPreviewElement.textContent += p.note === "end-before-start"
      ? " ⚠️ That end time is not after the start."
      : " ⚠️ That goes past midnight.";
  }
}

function showChainError(message) {
  if (!chainErrorElement) return;
  chainErrorElement.textContent = message;
  chainErrorElement.hidden = !message;
}

// Returns a message if the chain settings are not good, or "" if fine (or not chained)
function getChainProblem() {
  if (isSkillMode()) return "";
  if (!isChainedMode()) return "";
  const v = readChainForm();
  if (v.anchorId === null) return "Pick the quest this one follows.";
  const anchor = quests.find((q) => q.createdAt === v.anchorId);
  if (!anchor) return "That quest no longer exists. Pick another one.";
  if (editingQuest && (anchor === editingQuest || chainFollowsQuest(anchor, editingQuest.createdAt))) {
    return "That would make a circle (the other quest already follows this one).";
  }
  if (anchor.noTime || clockToMinutes(anchor.startTime) === null) {
    return "The quest it follows needs a time.";
  }
  if (!Number.isInteger(v.gap) || v.gap < 0 || v.gap > 1439) {
    return "The gap must be a whole number of minutes from 0 to 1439.";
  }
  if (v.endMode === "length" && (!Number.isInteger(v.duration) || v.duration < 1 || v.duration > 1439)) {
    return "Type how many minutes it lasts (a whole number from 1 to 1439), or pick another way for it to end.";
  }
  if (v.endMode === "time" && v.mode === "before") {
    return "A quest that comes before another one can't have a set end time. Use minutes, or no end time.";
  }
  if (v.endMode === "time" && clockToMinutes(v.endClock) === null) {
    return "Pick the time it ends.";
  }
  const p = getChainPreview();
  if (p && p.note === "end-before-start") {
    return `The end time must be after the quest starts. With these settings it would start at ${formatTime(minutesToClock(p.startMin))}.`;
  }
  if (p && p.note === "past-midnight") {
    return "That would go past midnight. Use a smaller gap or fewer minutes.";
  }
  return "";
}

// Shows only the end option that is chosen, and explains it
function updateChainEndUI() {
  const v = readChainForm();
  if (chainEndModeElement) {
    // a quest that comes BEFORE another one can't have a fixed end time (its end follows from the gap)
    const timeOption = [...chainEndModeElement.options].find((o) => o.value === "time");
    if (timeOption) timeOption.disabled = v.mode === "before";
    if (v.mode === "before" && chainEndModeElement.value === "time") chainEndModeElement.value = "length";
  }
  const endMode = chainEndModeElement ? chainEndModeElement.value : "none";
  if (chainLengthRow) chainLengthRow.hidden = endMode !== "length";
  if (chainEndClockRow) chainEndClockRow.hidden = endMode !== "time";
  if (chainEndHintElement) {
    const hints = {
      none: "Quests that follow this one will count from when it starts.",
      length: v.mode === "before"
        ? "It will end that many minutes before the other quest starts."
        : "Example: 45 means a quest that starts at 6:06 AM ends at 6:51 AM.",
      time: "It always ends at this time, even if its start moves. The end must be after the start.",
    };
    chainEndHintElement.textContent = hints[endMode] || "";
  }
}

function updateTimingUI() {
  const chained = isChainedMode();
  if (chainContainer) chainContainer.hidden = !chained;
  if (fixedTimeContainer) fixedTimeContainer.hidden = chained;
  if (chained) {
    // A chained quest always has a real time, so it can't be Anytime
    if (noTimeBox) noTimeBox.checked = false;
    if (!chainAnchorElement.options.length) refreshChainAnchorOptions(null);
    updateChainEndUI();
    updateChainPreview();
  } else {
    showChainError("");
  }
  updateTimeInputsLock();
}

if (questTimingModeElement) {
  questTimingModeElement.addEventListener("change", () => {
    if (isChainedMode()) refreshChainAnchorOptions(null);
    updateTimingUI();
  });
}
[chainAnchorElement, chainModeElement, chainGapElement, chainEndModeElement, chainDurationElement, chainEndClockElement].forEach((el) => {
  if (el) {
    const refresh = () => { updateChainEndUI(); updateChainPreview(); };
    el.addEventListener("input", refresh);
    el.addEventListener("change", refresh);
  }
});

// =====================================================
// MUST DO - needs a first small action and a start + end time
// =====================================================

// "Skill → Step" for a quest linked to a Roadmap step (uses the live names when the skill tree is loaded)
function getStepLinkLabel(quest) {
  const link = quest.stepLink || {};
  let skillName = link.skillName || "";
  let stepTitle = link.stepTitle || "";

  try {
    const stack = typeof skillTree !== "undefined" && Array.isArray(skillTree) ? [...skillTree] : [];

    while (stack.length) {
      const node = stack.pop();

      if (node && node.id === link.skillId) {
        skillName = node.name || skillName;

        const step = (node.steps || []).find((s) => s.id === link.stepId);

        if (step) stepTitle = step.title;
        else stepTitle = stepTitle + " (removed)";

        break;
      }

      (node && node.children ? node.children : []).forEach((c) => stack.push(c));
    }
  } catch (e) {}

  return skillName + " → " + stepTitle;
}

// =====================================================
// FOCUS SKILLS - a quest can be attached to another quest
// =====================================================
// A skill quest has attachedTo = the parent quest's createdAt. It has no time of its
// own, never shows on Home and sends no reminders. It lives inside the parent's card.
// Fields: attachedTo, pinned, skillAdaptive, skillGap (days), skillNextDue (date key),
// skillLog { dateKey: "held" | "mostly" | "not" }. A parent keeps skillSlots (default 3).

const DEFAULT_SKILL_SLOTS = 3;

function isSkill(quest) {
  return !!quest && quest.attachedTo !== undefined && quest.attachedTo !== null && quest.attachedTo !== "";
}

function getSkillParent(skill) {
  if (!isSkill(skill)) return null;
  return quests.find((q) => String(q.createdAt) === String(skill.attachedTo) && q !== skill) || null;
}

function getSkillsOf(parent) {
  if (!parent) return [];
  return quests.filter((q) => isSkill(q) && String(q.attachedTo) === String(parent.createdAt));
}

function getSkillSlots(parent) {
  const n = Math.floor(Number(parent && parent.skillSlots));
  return n >= 1 && n <= 12 ? n : DEFAULT_SKILL_SLOTS;
}

function isSkillMode() {
  return !!(questAttachToElement && questAttachToElement.value);
}

function describeQuestForPicker(q) {
  const when = q.noTime || !q.startTime ? "Anytime" : formatTime(q.startTime);
  return `${q.name} (${when})`;
}

// Fill the "Attach to a quest" picker: normal quests only, never itself or another skill
function fillAttachPicker(selectedId, selfQuest) {
  if (!questAttachToElement) return;
  questAttachToElement.innerHTML = "";
  const none = document.createElement("option");
  none.value = "";
  none.textContent = "None (a normal quest)";
  questAttachToElement.appendChild(none);
  const candidates = quests
    .filter((q) => !isSkill(q) && q !== selfQuest && !q.isPrayer)
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
  candidates.forEach((q) => {
    const opt = document.createElement("option");
    opt.value = String(q.createdAt);
    opt.textContent = describeQuestForPicker(q);
    questAttachToElement.appendChild(opt);
  });
  if (selectedId && !candidates.some((q) => String(q.createdAt) === String(selectedId))) {
    const opt = document.createElement("option");
    opt.value = String(selectedId);
    opt.textContent = "(the quest it was attached to is gone)";
    questAttachToElement.appendChild(opt);
  }
  questAttachToElement.value = selectedId ? String(selectedId) : "";
  refreshSkillUI();
}

// Show the skill options and the right step count when "Attach to" changes
function refreshSkillUI() {
  const skill = isSkillMode();
  if (skillOptionsElement) skillOptionsElement.hidden = !skill;
  if (typeof currentStep !== "undefined" && typeof showStep === "function") showStep(currentStep);
}

// A skill has no time and no repeat, so it skips steps 3 and 4
function getWizardStepOrder() {
  return isSkillMode() ? [1, 2, 5] : [1, 2, 3, 4, 5];
}

function stepAfter(step, direction) {
  const order = getWizardStepOrder();
  const i = order.indexOf(step);
  const at = i === -1 ? order.findIndex((n) => n > step) : i;
  const next = order[Math.min(order.length - 1, Math.max(0, at + direction))];
  return next === undefined ? step : next;
}

// =====================================================
// LIBRARY PAGE LINK - a quest can point to a Library page or folder
// =====================================================
// A quest keeps pageLink = { pageId, title }. The Library itself is read from the
// synced "<email>_ascendLibrary" data, so the link works on every device.

let libraryPagesCache = { at: 0, pages: [] };

function readLibraryPages() {
  // Reading the whole Library is not cheap, so reuse the result for a couple of seconds
  if (Date.now() - libraryPagesCache.at < 2000) return libraryPagesCache.pages;
  let pages = [];
  try {
    const lib = JSON.parse(localStorage.getItem(questUser + "_ascendLibrary") || "null");
    if (lib && Array.isArray(lib.pages)) pages = lib.pages.filter((p) => p && p.id);
  } catch (e) {}
  libraryPagesCache = { at: Date.now(), pages };
  return pages;
}

// "College › Classes and grades › Grades"
function libraryPagePath(page, pages) {
  const names = [];
  let cur = page;
  let guard = 0;
  while (cur && guard++ < 12) {
    names.unshift(cur.title || "Untitled");
    const parentId = cur.parentId;
    cur = parentId ? pages.find((p) => p.id === parentId) : null;
  }
  return names.join(" › ");
}

function isLibraryFolder(page) {
  return !!(page.isFolder || !page.parentId);
}

// Fill the "Library page" picker in the quest maker
function fillPageLinkPicker(selectedId, fallbackTitle) {
  if (!questPageLinkElement) return;
  libraryPagesCache.at = 0; // always show the freshest Library here
  const pages = readLibraryPages();
  const rows = pages
    .map((p) => ({ id: p.id, label: (isLibraryFolder(p) ? "📁 " : "📄 ") + libraryPagePath(p, pages) }))
    .sort((a, b) => a.label.localeCompare(b.label));

  questPageLinkElement.innerHTML = "";
  const none = document.createElement("option");
  none.value = "";
  none.textContent = rows.length ? "None" : "None (your Library is empty)";
  questPageLinkElement.appendChild(none);
  rows.forEach((r) => {
    const opt = document.createElement("option");
    opt.value = r.id;
    opt.textContent = r.label;
    questPageLinkElement.appendChild(opt);
  });
  if (selectedId && !rows.some((r) => r.id === selectedId)) {
    const opt = document.createElement("option");
    opt.value = selectedId;
    opt.textContent = (fallbackTitle || "A page") + " (no longer in your Library)";
    questPageLinkElement.appendChild(opt);
  }
  questPageLinkElement.value = selectedId || "";
}

function readPageLinkFromForm(existing) {
  const id = questPageLinkElement ? questPageLinkElement.value : "";
  if (!id) return null;
  const page = readLibraryPages().find((p) => p.id === id);
  if (page) return { pageId: id, title: page.title || "Untitled" };
  return existing && existing.pageId === id ? existing : { pageId: id, title: "" };
}

// What the quest card shows for the link: the live path if the page still exists
function getPageLinkLabel(link) {
  const pages = readLibraryPages();
  const page = pages.find((p) => p.id === link.pageId);
  return page ? libraryPagePath(page, pages) : (link.title || "Library page");
}

function escapeQuestText(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function showMustDoError(message) {
  if (!mustDoError) return;
  mustDoError.textContent = message;
  mustDoError.hidden = !message;
}

function updateMustDoUI() {
  const on = questMustDoElement ? questMustDoElement.checked : false;
  if (mustDoContainer) mustDoContainer.hidden = !on;
  if (noTimeBox) {
    // An Anytime Must do quest is allowed: it rings at the Anytime times from the notification settings
    noTimeBox.disabled = false;
    updateTimeInputsLock();
  }
  if (!on) showMustDoError("");
}

// Returns a message if a must-do quest is not complete yet, or "" if it is fine
function getMustDoProblem() {
  if (isSkillMode()) return "";
  if (!questMustDoElement || !questMustDoElement.checked) return "";
  if (!questFirstActionElement.value.trim()) {
    return "Type the small first action (for example: open the zyBook).";
  }
  // Prayer quests get their end from the prayer times (set automatically), so no end time is needed here
  if (editingQuest && editingQuest.isPrayer) return "";
  // Anytime quests have no time of their own: they ring at the Anytime times
  if (!isChainedMode() && noTimeBox && noTimeBox.checked) return "";
  if (isChainedMode()) {
    if (readChainForm().endMode === "none") {
      return "A must-do quest needs an end: pick 'It lasts a set number of minutes' or 'It ends at a set time'.";
    }
    return "";
  }
  if (!questStartTimeElement.value) {
    return "A must-do quest needs a start time (or tick Anytime).";
  }
  // No end time is fine: the quest stays due until the end of the day
  if (questEndTimeElement.value && questEndTimeElement.value <= questStartTimeElement.value) {
    return "The end time must be after the start time.";
  }
  return "";
}

if (questMustDoElement) {
  questMustDoElement.addEventListener("change", updateMustDoUI);
}

// =====================
// SAVE SYSTEM
// =====================
// Turns seconds into "45s", "25m" or "1h 05m" (used by the Focus Timer)
function formatFocusTime(totalSeconds) {
  const sec = Math.max(0, Math.floor(totalSeconds || 0));
  if (sec < 60) return `${sec}s`;
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${mins}m`;
  return `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")}m`;
}

// Which saved copy the list in memory came from (its modified time)
let questsLoadedStamp = null;
// The list as it was when it was last loaded or saved, to see what the person changed since
let questsBefore = "[]";

function getSavedQuestsStamp() {
  return localStorage.getItem(questUser + "_savedQuests_modifiedAt");
}

// For things the APP works out by itself (prayer times, chained times, wake-up time, order,
// "due again"). Every device works these out on its own, so they are kept on this device and are
// NOT marked as newer: otherwise a tab left open overnight would overwrite what was really done
// on the phone. If another tab or a sync saved a newer list meanwhile, use that one instead.
function saveQuestsDerived() {
  if (getSavedQuestsStamp() !== questsLoadedStamp) {
    loadQuests();
    return;
  }
  questsBefore = JSON.stringify(quests);
  localStorage.setItem(questUser + "_savedQuests", questsBefore);
  requestReminderReschedule();
}

// For automatic changes that do have to reach the cloud (new-day reset, filling in new fields):
// one step newer than the copy they were made from, so anything a person really did still wins.
function bumpQuestsStampSoftly() {
  const stamp = String((Number(getSavedQuestsStamp()) || 0) + 1);
  localStorage.setItem(questUser + "_savedQuests_modifiedAt", stamp);
  return stamp;
}

// Another tab of Ascend saved the quests: use that list here too
window.addEventListener("storage", (e) => {
  if (e.key !== questUser + "_savedQuests" || !e.newValue) return;
  loadQuests();
  renderQuests();
  window.dispatchEvent(new Event("questStateChanged"));
});

// Something the PERSON did
function saveQuests() {
  stampQuestChanges(JSON.parse(questsBefore), quests);
  const stored = getSavedQuestsStamp();
  if (questsLoadedStamp !== null && stored !== questsLoadedStamp) {
    // A sync or another tab saved a newer list since this one was loaded: keep both sides' changes
    try {
      const other = JSON.parse(localStorage.getItem(questUser + "_savedQuests") || "[]");
      quests = mergeQuestLists(other, quests, readQuestDeletes());
    } catch (e) { }
  }
  questsBefore = JSON.stringify(quests);
  localStorage.setItem(questUser + "_savedQuests", questsBefore);
  questsLoadedStamp = String(Math.max(Date.now(), (Number(stored) || 0) + 1));
  localStorage.setItem(questUser + "_savedQuests_modifiedAt", questsLoadedStamp);
  syncPush();
  requestReminderReschedule();
}

function saveSections() {
  localStorage.setItem(questUser + "_questSections", JSON.stringify(sections));
  localStorage.setItem(questUser + "_questSections_modifiedAt", Date.now());
  if (typeof syncPush === "function") {
    syncPush();
  }
}

// changed = true only when the person really added/changed a category. Merely
// loading the page must not stamp a new "modified" time, or an out-of-date
// device would overwrite newer categories from another device.
function saveCategories(changed) {
  categories.sort((a, b) => a.localeCompare(b));
  localStorage.setItem(
    questUser + "_questCategories",
    JSON.stringify(categories),
  );
  if (changed) {
    localStorage.setItem(questUser + "_questCategories_modifiedAt", Date.now());
    if (typeof syncPush === "function") {
      syncPush();
    }
  }
}

// =====================
// LOAD SYSTEM
// =====================

function loadQuests() {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  const todayString = `${year}-${month}-${day}`;

  const saved = localStorage.getItem(questUser + "_savedQuests");

  if (saved) {
    // 1. Parse the saved data
    // 2. Filter out the dead quests
    // 3. Save the cleaned list back to localStorage
    const parsed = JSON.parse(saved);
    quests = parsed.filter((item) => {
      // Use the day it was completed. Old quests without completedOn fall back to the due date.
      const doneOn = item.completedOn || item.dueDate || "";
      return !(item.completed && item.recurring !== "weekly" && item.recurring !== "daily" && item.recurring !== "custom" && !item.adaptive && doneOn < todayString);
    });

    questsBefore = JSON.stringify(quests);
    localStorage.setItem(questUser + "_savedQuests", questsBefore);
    // This filter never marks the list as newer: every device drops old finished quests by itself.
    questsLoadedStamp = getSavedQuestsStamp();
  } else {
    quests = [];
    questsBefore = "[]";
    questsLoadedStamp = getSavedQuestsStamp();
  }


}

function loadSections() {
  const saved = localStorage.getItem(questUser + "_questSections");

  if (saved) {
    sections = JSON.parse(saved);
  } else {
    sections = [...defaultSections];
    saveSections();
  }
}

function loadCategories() {
  const saved = localStorage.getItem(questUser + "_questCategories");

  if (saved) {
    categories = JSON.parse(saved);
  } else {
    categories = [...defaultCategories];
  }

  categories.sort((a, b) => a.localeCompare(b));
  saveCategories();
}

// =====================
// QUEST DATA MIGRATION
// =====================

function migrateQuests() {
  let anyChanged = false;

  for (const quest of quests) {
    let changed = false;

    if (!quest.section) { quest.section = "General"; changed = true; }
    if (!quest.priority) { quest.priority = "Medium"; changed = true; }
    if (typeof quest.skippedToday !== "boolean") { quest.skippedToday = false; changed = true; }
    if (typeof quest.cancelledToday !== "boolean") { quest.cancelledToday = false; changed = true; }
    if (!quest.createdAt) { quest.createdAt = Date.now(); changed = true; }
    if (!quest.repeatDays) { quest.repeatDays = []; changed = true; }
    if (typeof quest.streakEnabled !== "boolean") { quest.streakEnabled = false; changed = true; }
    if (typeof quest.adaptive !== "boolean") { quest.adaptive = false; changed = true; }
    if (typeof quest.notes !== "string") { quest.notes = ""; changed = true; }
    if (typeof quest.interval !== "number") { quest.interval = 0; changed = true; }
    if (quest.nextReview === undefined) { quest.nextReview = null; changed = true; }
    if (typeof quest.noTime !== "boolean") { quest.noTime = false; changed = true; }
    if (typeof quest.remindInQuiet !== "boolean") { quest.remindInQuiet = false; changed = true; }
    if (typeof quest.repeatEveryDays !== "number") { quest.repeatEveryDays = 0; changed = true; }
    if (quest.nextDue === undefined) { quest.nextDue = null; changed = true; }
    if (quest.ongoingOn === undefined) { quest.ongoingOn = null; changed = true; }
    // Old format was a date text that expired at midnight. New format is a number (the time
    // it was set) that stays until the quest is completed, skipped, cancelled or deleted.
    if (typeof quest.ongoingOn === "string") {
      quest.ongoingOn = quest.ongoingOn === getTodayDateKey() ? Date.now() : null;
      changed = true;
    }
    if (typeof quest.mustDo !== "boolean") { quest.mustDo = false; changed = true; }
    if (typeof quest.firstAction !== "string") { quest.firstAction = ""; changed = true; }
    if (typeof quest.why !== "string") { quest.why = ""; changed = true; }
    if (typeof quest.hiddenUntil !== "string") { quest.hiddenUntil = ""; changed = true; }
    if (quest.completedAt === undefined) { quest.completedAt = null; changed = true; }
    if (quest.startedAt === undefined) { quest.startedAt = null; changed = true; }


    if (quest.completed === true) {
      if (quest.status !== "completed") { quest.status = "completed"; changed = true; }
      quest.skippedToday = false;
    } else {
      if (quest.status !== "active") { quest.status = "active"; changed = true; }
      quest.completed = false;
    }

    if (changed) anyChanged = true;
  }

  // Only one quest can be ongoing: if there are several, the newest one wins
  const ongoingList = quests.filter((q) => typeof q.ongoingOn === "number");
  if (ongoingList.length > 1) {
    const keep = ongoingList.reduce((a, b) => (b.ongoingOn > a.ongoingOn ? b : a));
    ongoingList.forEach((q) => { if (q !== keep) q.ongoingOn = null; });
    anyChanged = true;
  }

  if (anyChanged) {
    questsBefore = JSON.stringify(quests);
    localStorage.setItem(questUser + "_savedQuests", questsBefore);
    questsLoadedStamp = bumpQuestsStampSoftly();
    syncPush();
    requestReminderReschedule();
  }
}

// =====================
// TIME FUNCTIONS
// =====================

function formatTime(time) {
  if (!time) {
    return "No Time";
  }

  let [hours, minutes] = time.split(":");
  hours = Number(hours);
  const period = hours >= 12 ? "PM" : "AM";
  hours = hours % 12;
  if (hours === 0) {
    hours = 12;
  }
  return `${hours}:${minutes} ${period}`;
}

// =====================
// DATE FUNCTIONS
// =====================

function formatDate(date) {
  if (!date) {
    return "No Date";
  }

  const [year, month, day] = date.split("-");
  const d = new Date(year, month - 1, day);
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

// =====================
// DUE DATE STATUS
// =====================

function getDueStatus(quest) {
  if (!quest.dueDate) {
    return {
      text: "No Due Date",
      status: "none",
    };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [year, month, day] = quest.dueDate.split("-").map(Number);
  const due = new Date(year, month - 1, day);
  due.setHours(0, 0, 0, 0);

  const difference = Math.ceil((due - today) / (1000 * 60 * 60 * 24));

  if (difference < 0) {
    return {
      text: "Overdue",
      status: "overdue",
    };
  }

  if (difference === 0) {
    return {
      text: "Due Today",
      status: "today",
    };
  }

  return {
    text: `Due in ${difference} days`,
    status: "upcoming",
  };
}

// =====================
// PRIORITY SYSTEM
// =====================

const priorityOrder = {
  Critical: 4,
  High: 3,
  Medium: 2,
  Low: 1,
};

if (sortQuestsElement) {
  sortQuestsElement.addEventListener("change", () => {
    currentSort = sortQuestsElement.value;
    renderQuests();
  });
}

// =====================
// SECTION RENDER
// =====================

const manageModal = document.getElementById("manageSectionsModal");
const manageSectionList = document.getElementById("manageSectionList");
const manageCloseBtn = document.getElementById("manageClose");
const newSectionInput = document.getElementById("newSectionInput");
const addSectionBtn = document.getElementById("addSectionBtn");

let sectionJustDragged = false;

function renderSections() {
  if (!questSections) return;

  // If the current section was renamed, deleted or moved by sync, fall back safely
  if (!sections.includes(currentSection)) {
    currentSection = sections[0] || "General";
  }

  questSections.innerHTML = "";

  for (const section of sections) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "section-tab";
    button.textContent = section;
    button.dataset.section = section;

    if (section === currentSection) {
      button.classList.add("active");
    }

    button.onclick = () => {
      if (sectionJustDragged) return;
      currentSection = section;
      renderSections();
      renderQuests();
    };

    enableSectionDrag(button, section);
    questSections.appendChild(button);
  }

  const addButton = document.createElement("button");
  addButton.type = "button";
  addButton.className = "section-tab section-tool add-section";
  addButton.textContent = "+";
  addButton.title = "Add section";
  addButton.onclick = () => {
    const name = prompt("New section name:");
    if (addSection(name)) {
      renderSections();
    }
  };
  questSections.appendChild(addButton);

  const manageButton = document.createElement("button");
  manageButton.type = "button";
  manageButton.className = "section-tab section-tool";
  manageButton.textContent = "⚙";
  manageButton.title = "Manage sections";
  manageButton.onclick = openManageSections;
  questSections.appendChild(manageButton);
}

// =====================
// DRAG TO REORDER TABS
// Hold a tab for a moment, then drag it left or right.
// =====================

function enableSectionDrag(button, section) {
  let timer = null;
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let pointerId = null;
  let dropTarget = null;
  let dropAfter = false;

  const clearMarks = () => {
    questSections
      .querySelectorAll(".drop-before, .drop-after")
      .forEach((el) => el.classList.remove("drop-before", "drop-after"));
  };

  const finish = (commit) => {
    clearTimeout(timer);
    timer = null;
    if (!dragging) return;

    dragging = false;
    button.classList.remove("dragging");
    button.style.transform = "";
    clearMarks();
    try {
      button.releasePointerCapture(pointerId);
    } catch (e) { }

    // Stop the click that follows the drop from switching tabs
    sectionJustDragged = true;
    setTimeout(() => {
      sectionJustDragged = false;
    }, 60);

    if (commit && dropTarget) {
      const targetName = dropTarget.dataset.section;
      const without = sections.filter((s) => s !== section);
      let to = without.indexOf(targetName);
      if (dropAfter) to += 1;
      without.splice(to, 0, section);

      if (without.join("\n") !== sections.join("\n")) {
        sections = without;
        saveSections();
        renderSections();
      }
    }
    dropTarget = null;
  };

  button.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    startX = e.clientX;
    startY = e.clientY;
    pointerId = e.pointerId;
    clearTimeout(timer);
    timer = setTimeout(() => {
      dragging = true;
      button.classList.add("dragging");
      try {
        button.setPointerCapture(pointerId);
      } catch (err) { }
      if (navigator.vibrate) navigator.vibrate(15);
    }, e.pointerType === "mouse" ? 200 : 400);
  });

  button.addEventListener("pointermove", (e) => {
    if (!dragging) {
      // Moved before the hold finished: the person is scrolling, not dragging
      if (timer && Math.hypot(e.clientX - startX, e.clientY - startY) > 8) {
        clearTimeout(timer);
        timer = null;
      }
      return;
    }

    e.preventDefault();
    button.style.transform = `translateX(${e.clientX - startX}px)`;

    const tabs = [...questSections.querySelectorAll(".section-tab[data-section]")]
      .filter((t) => t !== button);
    clearMarks();
    dropTarget = null;
    if (tabs.length === 0) return;

    let found = tabs.find((t) => {
      const r = t.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX <= r.right;
    });

    if (found) {
      const r = found.getBoundingClientRect();
      dropAfter = e.clientX > r.left + r.width / 2;
    } else if (e.clientX < tabs[0].getBoundingClientRect().left) {
      found = tabs[0];
      dropAfter = false;
    } else if (e.clientX > tabs[tabs.length - 1].getBoundingClientRect().right) {
      found = tabs[tabs.length - 1];
      dropAfter = true;
    }

    if (found) {
      dropTarget = found;
      found.classList.add(dropAfter ? "drop-after" : "drop-before");
    }
  });

  button.addEventListener("pointerup", () => finish(true));
  button.addEventListener("pointercancel", () => finish(false));

  // Once dragging has started, stop the phone from scrolling the page/tab row
  button.addEventListener(
    "touchmove",
    (e) => {
      if (dragging) e.preventDefault();
    },
    { passive: false },
  );
  button.addEventListener("contextmenu", (e) => {
    if (dragging || timer) e.preventDefault();
  });
}

// =====================
// MANAGE SECTIONS
// Quests are never deleted here. A deleted section's quests move to "General"
// (or to the first other section if General itself is deleted).
// =====================

function addSection(rawName) {
  const name = (rawName || "").trim();
  if (!name) return false;
  if (sections.some((s) => s.toLowerCase() === name.toLowerCase())) {
    alert(`A section named "${name}" already exists.`);
    return false;
  }
  sections.push(name);
  saveSections();
  return true;
}

function moveSection(name, direction) {
  const i = sections.indexOf(name);
  const j = i + direction;
  if (i < 0 || j < 0 || j >= sections.length) return;
  [sections[i], sections[j]] = [sections[j], sections[i]];
  saveSections();
  renderSections();
  renderManageList();
}

function renameSection(oldName) {
  const input = prompt("Rename section:", oldName);
  if (input === null) return;
  const name = input.trim();
  if (!name || name === oldName) return;
  if (sections.some((s) => s !== oldName && s.toLowerCase() === name.toLowerCase())) {
    alert(`A section named "${name}" already exists.`);
    return;
  }

  sections = sections.map((s) => (s === oldName ? name : s));
  quests.forEach((q) => {
    if (q.section === oldName) q.section = name;
  });
  if (currentSection === oldName) currentSection = name;

  saveQuests();
  saveSections();
  renderSections();
  renderQuests();
  renderManageList();
}

function deleteSection(name) {
  if (sections.length <= 1) {
    alert("You need at least one section.");
    return;
  }

  const target = name !== "General" ? "General" : sections.find((s) => s !== "General");
  const count = quests.filter((q) => q.section === name).length;
  const message = count > 0
    ? `Delete section "${name}"? Its ${count} quest(s) will be moved to "${target}". No quests are deleted.`
    : `Delete section "${name}"? It has no quests.`;
  if (!confirm(message)) return;

  quests.forEach((q) => {
    if (q.section === name) q.section = target;
  });
  sections = sections.filter((s) => s !== name);
  if (!sections.includes(target)) sections.push(target);
  if (currentSection === name) currentSection = target;

  saveQuests();
  saveSections();
  renderSections();
  renderQuests();
  renderManageList();
}

function renderManageList() {
  if (!manageSectionList) return;
  manageSectionList.innerHTML = "";

  sections.forEach((section, index) => {
    const li = document.createElement("li");
    li.className = "manage-row";

    const label = document.createElement("span");
    label.className = "manage-name";
    label.textContent = section;

    const count = document.createElement("span");
    count.className = "manage-count";
    count.textContent = quests.filter((q) => q.section === section).length;
    count.title = "Quests in this section";

    const makeBtn = (text, title, handler, disabled) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "manage-btn";
      b.textContent = text;
      b.title = title;
      b.disabled = !!disabled;
      b.onclick = handler;
      return b;
    };

    li.appendChild(label);
    li.appendChild(count);
    li.appendChild(makeBtn("▲", "Move up", () => moveSection(section, -1), index === 0));
    li.appendChild(makeBtn("▼", "Move down", () => moveSection(section, 1), index === sections.length - 1));
    li.appendChild(makeBtn("Rename", "Rename section", () => renameSection(section)));
    const del = makeBtn("Delete", "Delete section", () => deleteSection(section));
    del.classList.add("manage-delete");
    li.appendChild(del);

    manageSectionList.appendChild(li);
  });
}

function openManageSections() {
  if (!manageModal) return;
  renderManageList();
  manageModal.hidden = false;
}

function closeManageSections() {
  if (manageModal) manageModal.hidden = true;
}

if (manageCloseBtn) manageCloseBtn.onclick = closeManageSections;

if (manageModal) {
  manageModal.addEventListener("click", (e) => {
    if (e.target === manageModal) closeManageSections();
  });
}

function submitNewSection() {
  if (!newSectionInput) return;
  if (addSection(newSectionInput.value)) {
    newSectionInput.value = "";
    renderSections();
    renderManageList();
  }
}

if (addSectionBtn) addSectionBtn.onclick = submitNewSection;

if (newSectionInput) {
  newSectionInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") submitNewSection();
  });
}

function renderCategories() {
  if (!questCategoryElement) return;

  questCategoryElement.innerHTML = "";

  for (const category of categories) {
    const option = document.createElement("option");
    option.value = category;
    option.textContent = category;
    questCategoryElement.appendChild(option);
  }
}

if (addCategoryBtn) {
  addCategoryBtn.onclick = () => {
    const name = prompt("New category name:");
    if (!name) return;
    if (categories.includes(name)) {
      alert("Category already exists.");
      return;
    }
    categories.push(name);
    saveCategories(true);
    renderCategories();
    questCategoryElement.value = name;
  };
}

// =====================
// SEARCH FILTER
// =====================

function questMatchesSearch(quest) {
  if (!searchText) {
    return true;
  }

  const text = `
    ${quest.name}
    ${quest.type}
    ${quest.priority}
    ${quest.difficulty}
    ${quest.recurring}
    ${quest.section}
  `.toLowerCase();

  return text.includes(searchText);
}

// =====================
// MAIN RENDER
// =====================

function renderQuests() {
  if (!questList || !completedQuestList || !notTodayQuestList) {
    return;
  }


  questList.innerHTML = "";
  completedQuestList.innerHTML = "";
  notTodayQuestList.innerHTML = "";

  const sorted = sortQuests([...quests]);

  // Ongoing quests go to the top of the list (stable: the rest keep their order)
  sorted.sort((a, b) => Number(isQuestOngoing(b)) - Number(isQuestOngoing(a)));

  for (const quest of sorted) {
    if (quest.section !== currentSection) {
      continue;
    }

    if (!questMatchesSearch(quest)) {
      continue;
    }

    // A skill lives inside its parent's card. Only a skill whose parent is gone gets its own card.
    if (isSkill(quest) && getSkillParent(quest)) {
      continue;
    }

    if (isSkill(quest) || !isQuestScheduledToday(quest) || isQuestHidden(quest)) {
      const li = createQuestElement(quest);
      notTodayQuestList.appendChild(li);
      continue;
    }

    if (quest.adaptive && quest.completed) {
      const li = createQuestElement(quest);
      notTodayQuestList.appendChild(li);
      continue;
    }

    const li = createQuestElement(quest);
    if (quest.completed) {
      completedQuestList.appendChild(li);
    } else {
      questList.appendChild(li);
    }
  }
}

// =====================
// CREATE QUEST CARD
// =====================

function formatTimeLeft(nextReview) {
  const msLeft = nextReview - Date.now();
  if (!(msLeft > 0)) {
    return "Ready now";
  }
  const days = Math.floor(msLeft / (1000 * 60 * 60 * 24));
  const hours = Math.floor((msLeft % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const minutes = Math.floor((msLeft % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((msLeft % (1000 * 60)) / 1000);
  return `${days}d ${hours}h ${minutes}m ${seconds}s`;
}

function createQuestElement(quest) {
  const { completed, cancelledToday } = quest
  const li = document.createElement("li");
  li.className = "quest-card";

  if (completed) {
    li.classList.add("completed");
  }
  if (cancelledToday) {
    li.classList.add("cancelled-today");
  }
  if (isQuestHidden(quest)) {
    li.classList.add("hidden-until");
  }

  /* Destructuring list */
  const { name, isPrayer, prayerType, priority, startTime, endTime, dueDate, recurring, repeatDays, difficulty, section, type, streakEnabled } = quest
  const title = document.createElement("div");
  title.className = "quest-title";

  const priorityIcons = {
    Critical: "🔴",
    High: "🟠",
    Medium: "🟡",
    Low: "🟢",
  };

  let nameDisplay = name;
  if (isPrayer && prayerType === "Fajr") {
    nameDisplay = `🌙 ${name}`;
  }

  title.innerHTML = ""

  const titleText = document.createElement("span")
  titleText.textContent =
    `${completed ? "✔️ " : ""}` +
    `${priorityIcons[priority] || "🟡"} ` +
    nameDisplay
  title.appendChild(titleText)

  // One streak on the card: the habit bar if the quest has a goal, else the 🔥 count. The dots are in ▼.
  const tracksStreak = (recurring === "daily" || recurring === "weekly") && streakEnabled
  const hasHabit = tracksStreak && Number(quest.habitTarget) > 0
  if (tracksStreak && !hasHabit) {
    const streakBadge = document.createElement("span")
    streakBadge.className = "quest-streak-badge"
    streakBadge.textContent = `🔥x${getCurrentStreak(quest)}`
    title.appendChild(streakBadge)
  }

  // TIME
  const time = document.createElement("div");
  time.className = "quest-time";

  // A finished quest that was done at a different time than planned shows its PLANNED time on the card
  const showPlanned = !!(completed && quest.movedFrom);
  const faceStart = showPlanned ? quest.movedFrom : startTime;
  const faceEnd = showPlanned ? quest.movedFromEnd || "" : endTime;
  const hasStartTime = faceStart && faceStart !== "";
  const hasEndTime = faceEnd && faceEnd !== "";
  const hasDueDate = dueDate && dueDate !== "";

  let info = "";
  // The small extra facts live in the ▼ details, not on the card face
  const extraLines = [];
  let doneClock = "";
  if (completed && typeof quest.completedAt === "number" && quest.completedOn === getTodayString()) {
    const doneAt = new Date(quest.completedAt);
    doneClock = `${String(doneAt.getHours()).padStart(2, "0")}:${String(doneAt.getMinutes()).padStart(2, "0")}`;
  }

  if (hasStartTime || hasEndTime) {
    if (isPrayer && prayerType === "Fajr") {
      info += `🕌 Fajr: ${formatTime(startTime)} (auto-updated)`;
    } else {
      if (hasStartTime && hasEndTime) {
        info += `🕓 ${formatTime(faceStart)} - ${formatTime(faceEnd)}`;
      } else if (hasStartTime) {
        info += `🕓 ${formatTime(faceStart)}`;
      } else if (hasEndTime) {
        info += `🕓 Ends at ${formatTime(faceEnd)}`;
      }
    }
    // One short tag when the time moved (not done yet) or it was done at another time than planned
    if (quest.movedFrom && !completed) {
      info += ` <span style="color:#c25e00;font-weight:600">⏱ moved</span>`;
    } else if (doneClock && (showPlanned || doneOffPlan(doneClock, faceStart, faceEnd))) {
      info += ` <span style="color:#c25e00;font-weight:600">✅ ${escapeQuestText(formatTime(doneClock))}</span>`;
    }
  }

  if (hasDueDate) {
    if (info) {
      info += "<br>";
    }
    info += `📅 ${formatDate(dueDate)}`;
  }

  if (quest.adaptive) {
    if (info) {
      info += "<br>";
    }
    info += `⏳ <span class="countdown" data-next-review="${quest.nextReview}">${formatTimeLeft(quest.nextReview)}</span>`;
  }

  if (isQuestHidden(quest)) {
    if (info) info += "<br>";
    info += `⏸ Hidden until ${formatDate(quest.hiddenUntil)}`;
  } else if (isSkill(quest)) {
    // skills have their own line below
  } else if (isQuestPausedFromHome(quest)) {
    if (info) info += "<br>";
    info += `⏸ Hidden from Home until ${formatDate(getAdaptivePausedUntil())}`;
  }

  if (isQuestOngoing(quest)) {
    if (info) info += "<br>";
    info += "🟢 Ongoing";
  }

  if (quest.mustDo) {
    if (info) info += "<br>";
    info += "⚠️ Must do" + (quest.firstAction ? ": " + escapeQuestText(quest.firstAction) : "");
  }

  // Details (▼): done time, planned or moved time, the step it is for, and what it follows
  if (doneClock) {
    extraLines.push(`✅ Done at ${escapeQuestText(formatTime(doneClock))}`);
  }
  if (quest.movedFrom) {
    const plannedText = formatTime(quest.movedFrom) + (quest.movedFromEnd ? " - " + formatTime(quest.movedFromEnd) : "");
    if (completed) {
      extraLines.push(`📅 Planned for ${escapeQuestText(plannedText)}`);
    } else {
      extraLines.push(`⏱ Moved from ${escapeQuestText(plannedText)}`);
    }
  }
  if (quest.stepLink) {
    extraLines.push(`🗺 For: ${escapeQuestText(getStepLinkLabel(quest))}`);
  }
  if (quest.pageLink && quest.pageLink.pageId) {
    extraLines.push(`📖 Page: ${escapeQuestText(getPageLinkLabel(quest.pageLink))}`);
  }

  if (isChainedQuest(quest)) {
    const anchorQuest = quests.find((q) => String(q.createdAt) === String(quest.anchor.questId));
    const anchorName = anchorQuest ? escapeQuestText(anchorQuest.name) : "(deleted quest)";
    if (quest.anchor.mode === "before") {
      extraLines.push(`🔗 Comes ${Math.round(Number(quest.anchor.gapMin)) || 0} min before ${anchorName} starts`);
    } else if (quest.anchor.mode === "after") {
      extraLines.push(`🔗 Comes ${Math.round(Number(quest.anchor.gapMin)) || 0} min after ${anchorName} ends`);
    } else {
      const offset = Math.round(Number(quest.anchor.offsetMin)) || 0;
      extraLines.push(`🔗 ${Math.abs(offset)} min ${offset < 0 ? "before" : "after"} the ${quest.anchor.edge === "start" ? "start" : "end"} of ${anchorName}`);
    }
    const warnings = {
      missing: "The quest it follows was deleted. Keeping its last time.",
      loop: "Quests follow each other in a circle. Keeping its last time.",
      "anchor-no-time": "The quest it follows has no time. Keeping its last time.",
      "end-before-start": "Its set end time is not after its new start time, so it has no end time for now. Edit it.",
      "past-midnight": "It would pass midnight, so its time was cut at midnight.",
    };
    if (quest.anchorWarning && warnings[quest.anchorWarning]) {
      if (info) info += "<br>";
      info += `<span class="chain-warning">⚠️ ${warnings[quest.anchorWarning]}</span>`;
    }
  }

  // Show repeat days if weekly
  if (
    recurring === "weekly" &&
    repeatDays &&
    repeatDays.length > 0
  ) {
    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const days = repeatDays.map((d) => dayNames[d]).join(", ");
    if (info) info += "<br>";
    info += `🔄 ${days}`;
  }

  if (recurring === "custom") {
    if (info) info += "<br>";
    info += `🔄 Every ${quest.repeatEveryDays || 1} days`;
    if (quest.nextDue && quest.nextDue > getTodayDateKey()) {
      info += ` (next: ${formatDate(quest.nextDue)})`;
    }
  }

  if (!info) {
    info = quest.noTime ? "⚪ Anytime" : "No Time";
  } else if (quest.noTime) {
    info = "⚪ Anytime<br>" + info;
  }

  if (isSkill(quest)) {
    const parent = getSkillParent(quest);
    info = `🎯 Skill for: ${parent ? escapeQuestText(parent.name) : "(quest is gone, attach it to another one)"}`;
    info += quest.pinned ? " · 📌 Pinned" : "";
    info += quest.skillAdaptive ? ` · 🧠 Adaptive (gap ${Number(quest.skillGap) || 1} d)` : " · every day";
    if (isQuestHidden(quest)) info += `<br>⏸ Hidden until ${formatDate(quest.hiddenUntil)}`;
  }

  // Focus Timer: total time spent focusing on this quest
  if (quest.focusSeconds > 0) {
    info += `<br>⏱ ${formatFocusTime(quest.focusSeconds)} focused`;
  }

  if (quest.pageLink && quest.pageLink.pageId) {
    info += `<br>📖 <a class="quest-page-link" href="library.html?page=${encodeURIComponent(quest.pageLink.pageId)}" title="${escapeQuestText(getPageLinkLabel(quest.pageLink))}">Open page</a>`;
  }

  time.innerHTML = info;

  // DETAILS
  const details = document.createElement("div");
  details.className = "quest-details hidden";

  const due = getDueStatus(quest);

  const extraHtml = extraLines.length ? extraLines.join("<br>") + "<br><br>" : "";

  details.innerHTML = `
    ${extraHtml}Priority: ${escapeQuestText(priority)}
    <br>
    Type: ${escapeQuestText(type)}
    <br>
    Difficulty: ${escapeQuestText(difficulty)}
    <br>
    Recurring: ${escapeQuestText(recurring)}
    <br>
    Section: ${escapeQuestText(section)}
    <br>
    Due: ${dueDate ? formatDate(dueDate) : "None"}
    <br>
    Status: ${due.text}
    <br>
    ${quest.noTime ? "⚪ Anytime" : `🕓 ${formatTime(startTime)}${endTime ? " - " + formatTime(endTime) : ""}`}
  `;
  if (tracksStreak) {
    details.appendChild(createStreakGrid(quest))
  }
  if (quest.notes) {
    const notesBox = document.createElement("div");
    notesBox.className = "quest-notes";

    const notesTitle = document.createElement("div");
    notesTitle.className = "quest-notes-title";
    notesTitle.textContent = "Notes";

    const notesText = document.createElement("div");
    notesText.className = "quest-notes-text";
    notesText.textContent = quest.notes;

    notesBox.appendChild(notesTitle);
    notesBox.appendChild(notesText);
    details.appendChild(notesBox);
  }
  // BUTTON AREA
  const buttons = document.createElement("div");
  buttons.className = "quest-buttons";

  const toggle = document.createElement("button");
  toggle.className = "quest-more";
  const showToggle = () => {
    const open = !details.classList.contains("hidden");
    toggle.textContent = open ? "▲" : "▼";
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", `${open ? "Less" : "More"}: ${quest.name}`);
  };
  showToggle();
  const toggleDetails = () => {
    details.classList.toggle("hidden");
    showToggle();
  }
  li.onclick = toggleDetails;

  toggle.onclick = (e) => {
    e.stopPropagation();
    toggleDetails();
  };

  const edit = document.createElement("button");
  edit.textContent = "Edit";
  edit.onclick = (e) => {
    e.stopPropagation();
    startEditingQuest(quest);
  };

  const del = document.createElement("button");
  del.textContent = "Delete";
  del.onclick = (e) => {
    e.stopPropagation();
    const attachedCount = getSkillsOf(quest).length;
    const attachedNote = attachedCount ? `\n\nIts ${attachedCount} attached skill${attachedCount === 1 ? "" : "s"} will be kept (you can attach them to another quest).` : "";
    if (!confirm(`Delete "${quest.name}"? This can't be undone.${attachedNote}`)) return;
    quests = quests.filter((q) => q !== quest);
    saveQuests();
    resolveChainedQuests(); // quests that followed it get a warning and keep their last time
    renderQuests();
  };

  const hideBtn = document.createElement("button");
  hideBtn.textContent = isQuestHidden(quest) ? "Unhide" : "Hide";
  hideBtn.onclick = (e) => {
    e.stopPropagation();
    if (isQuestHidden(quest)) {
      unhideQuest(quest);
    } else {
      hideQuestPrompt(quest);
    }
  };

  // On the card: Complete (or Undo) and ▼. Everything else is at the bottom of ▼.
  const moreActions = document.createElement("div");
  moreActions.className = "quest-buttons quest-more-actions";
  moreActions.appendChild(edit);
  moreActions.appendChild(hideBtn);

  if (!completed) {
    const complete = document.createElement("button");
    complete.textContent = "Complete";
    complete.className = "quest-main-btn";
    complete.onclick = (e) => {
      e.stopPropagation();
      completeQuest(quest);
    };
    buttons.appendChild(complete);
    const cancel = document.createElement("button");
    cancel.textContent = "Cancel";
    cancel.className = "cancel-btn";
    cancel.onclick = (e) => {
      e.stopPropagation();
      cancelQuest(quest);
    };
    cancel.title = "Cancel it for today";
    moreActions.appendChild(cancel);
  }

  if (completed) {
    const undo = document.createElement("button");
    undo.textContent = "Undo";
    undo.className = "quest-main-btn";
    undo.title = "Mark as not done (for example if you tapped Complete by accident)";
    undo.onclick = (e) => {
      e.stopPropagation();
      uncompleteQuest(quest);
    };
    buttons.appendChild(undo);
  }

  del.className = "cancel-btn";
  moreActions.appendChild(del);
  details.appendChild(moreActions);

  buttons.appendChild(toggle);

  li.appendChild(time);
  li.appendChild(title);
  if (hasHabit) li.appendChild(createHabitBox(quest))
  if (!isSkill(quest)) {
    const skillsBox = createSkillsBox(quest);
    if (skillsBox) li.appendChild(skillsBox);
  }
  li.appendChild(buttons);
  li.appendChild(details);


  return li;
}

// =====================================================
// SKILLS BOX - the focus skills attached to a quest, shown inside its card
// =====================================================

function addDaysToKey(key, days) {
  const d = parseDateKey(key);
  d.setDate(d.getDate() + days);
  return getDateString(d);
}

function getSkillRating(skill, key) {
  return (skill.skillLog && skill.skillLog[key]) || "";
}

// Every-day skills are always due. Adaptive ones come back when their gap is over.
// A skill rated today stays in the list so the card does not reshuffle while you rate.
function isSkillDue(skill, todayKey) {
  if (!skill.skillAdaptive) return true;
  if (getSkillRating(skill, todayKey)) return true;
  return !skill.skillNextDue || skill.skillNextDue <= todayKey;
}

function getSkillStreak(skill, parent) {
  const log = skill.skillLog || {};
  if (skill.skillAdaptive) {
    // only the days it was rated count; a "didn't hold it" ends the streak
    let n = 0;
    for (const key of Object.keys(log).sort().reverse()) {
      if (log[key] === "held" || log[key] === "mostly") n++;
      else break;
    }
    return n;
  }
  const todayKey = getTodayDateKey();
  const skipsDays = parent && (parent.recurring === "daily" || parent.recurring === "weekly");
  let n = 0;
  let i = log[todayKey] ? 0 : 1;
  for (let guard = 0; guard < 400; guard++, i++) {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - i);
    if (skipsDays && !questRunsOnDate(parent, date, i)) continue; // the parent did not run that day
    const r = log[getDateString(date)];
    if (r === "held" || r === "mostly") n++;
    else break;
  }
  return n;
}

function getSkillStats(skill) {
  const log = skill.skillLog || {};
  const done = Object.keys(log).filter((k) => log[k] === "held" || log[k] === "mostly").sort();
  return { times: done.length, last: done.length ? done[done.length - 1] : "" };
}

// Which skills fill the slots, which wait, which are not due, which are hidden.
// Order: pinned, then "use today", then every-day skills, then due adaptive ones (most overdue first).
function pickSkills(parent) {
  const todayKey = getTodayDateKey();
  const all = getSkillsOf(parent);
  const useToday = parent.skillUseToday && parent.skillUseToday.date === todayKey
    ? parent.skillUseToday.ids.map(String)
    : [];
  const hidden = all.filter((q) => isQuestHidden(q));
  const live = all.filter((q) => !isQuestHidden(q));
  const wanted = (q) => q.pinned || useToday.includes(String(q.createdAt)) || isSkillDue(q, todayKey);
  const rank = (q) => (q.pinned ? 0 : useToday.includes(String(q.createdAt)) ? 1 : q.skillAdaptive ? 3 : 2);
  const candidates = live.filter(wanted).sort((a, b) => {
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    if (rank(a) === 3) return String(a.skillNextDue || "").localeCompare(String(b.skillNextDue || ""));
    return Number(a.createdAt) - Number(b.createdAt);
  });
  // Order he set with the arrows (skillOrder = list of ids). Pinned and "Use today" skills still get
  // a slot first; the arrows decide who gets the other slots and the order on screen.
  const order = Array.isArray(parent.skillOrder) ? parent.skillOrder.map(String) : null;
  const place = (q) => { const i = order.indexOf(String(q.createdAt)); return i === -1 ? 9999 : i; };
  if (order) {
    const tier = (q) => Math.min(rank(q), 2);
    candidates.sort((a, b) => tier(a) - tier(b) || place(a) - place(b));
    const n = getSkillSlots(parent);
    const top = candidates.splice(0, n).sort((a, b) => place(a) - place(b));
    candidates.unshift(...top);
  }
  const slots = getSkillSlots(parent);
  return {
    shown: candidates.slice(0, slots),
    more: candidates.slice(slots),
    notDue: live.filter((q) => !wanted(q)).sort((a, b) => String(a.skillNextDue || "").localeCompare(String(b.skillNextDue || ""))),
    hidden,
  };
}

// Rate a skill for today. Tapping the same rating again undoes it. Changing it re-works the gap from the start of today.
function rateSkill(skill, rating) {
  const todayKey = getTodayDateKey();
  if (!skill.skillLog) skill.skillLog = {};
  if (!skill.skillBefore || skill.skillBefore.date !== todayKey) {
    skill.skillBefore = { date: todayKey, gap: Number(skill.skillGap) || 1, nextDue: skill.skillNextDue || "" };
  }
  const base = skill.skillBefore;

  if (skill.skillLog[todayKey] === rating) {
    delete skill.skillLog[todayKey];
    skill.skillGap = base.gap;
    skill.skillNextDue = base.nextDue;
    skill.skillBefore = null;
  } else {
    if (skill.skillAdaptive) {
      let gap = base.gap;
      if (rating === "held") gap = Math.min(30, gap * 2);
      else if (rating === "not") gap = Math.max(1, Math.floor(gap / 2));
      skill.skillGap = gap;
      skill.skillNextDue = addDaysToKey(todayKey, gap);
    }
    skill.skillLog[todayKey] = rating;
  }
  saveQuests();
  renderQuests();
}

function useSkillToday(parent, skill) {
  const todayKey = getTodayDateKey();
  const current = parent.skillUseToday && parent.skillUseToday.date === todayKey ? parent.skillUseToday.ids : [];
  const id = String(skill.createdAt);
  parent.skillUseToday = { date: todayKey, ids: current.map(String).includes(id) ? current : current.concat(id) };
  saveQuests();
  renderQuests();
}

// ▲ / ▼ on a skill: swap it with the one above or below it, as they are shown now
function moveSkill(parent, skill, direction) {
  const { shown, more, notDue, hidden } = pickSkills(parent);
  const ids = [...shown, ...more, ...notDue, ...hidden].map((q) => String(q.createdAt));
  const from = ids.indexOf(String(skill.createdAt));
  const to = from + direction;
  if (from < 0 || to < 0 || to >= shown.length + more.length) return;
  [ids[from], ids[to]] = [ids[to], ids[from]];
  parent.skillOrder = ids;
  saveQuests();
  renderQuests();
}

function toggleSkillPin(skill) {
  skill.pinned = !skill.pinned;
  saveQuests();
  renderQuests();
}

// Which dropdowns are open (kept across redraws, per tab)
function readSkillOpen() {
  try { return new Set(JSON.parse(sessionStorage.getItem("ascendSkillOpen") || "[]")); } catch (e) { return new Set(); }
}

function rememberOpen(detailsEl, key) {
  const open = readSkillOpen();
  if (open.has(key)) detailsEl.open = true;
  detailsEl.addEventListener("toggle", () => {
    const now = readSkillOpen();
    if (detailsEl.open) now.add(key); else now.delete(key);
    try { sessionStorage.setItem("ascendSkillOpen", JSON.stringify([...now])); } catch (e) {}
  });
}

function skEl(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function skBtn(label, onClick, className) {
  const b = skEl("button", className || "sk-small", label);
  b.type = "button";
  b.onclick = (e) => { e.stopPropagation(); onClick(); };
  return b;
}

function skillDots(skill) {
  const wrap = skEl("div", "sk-dots");
  for (let i = 6; i >= 0; i--) {
    const r = getSkillRating(skill, getDaysAgoString(i));
    wrap.appendChild(skEl("span", "sk-dot" + (r ? " " + r : "")));
  }
  return wrap;
}

function skillMetaText(skill, parent) {
  const stats = getSkillStats(skill);
  const bits = [];
  const streak = getSkillStreak(skill, parent);
  if (streak > 0) bits.push(`streak ${streak}`);
  bits.push(stats.times === 1 ? "1 time" : `${stats.times} times`);
  if (stats.last) bits.push(`last ${formatDate(stats.last)}`);
  if (skill.skillAdaptive) bits.push(`gap ${Number(skill.skillGap) || 1} d`);
  return bits.join(" · ");
}

// One skill row, a dropdown. Closed: tick, name, tags and today's answer. Open: dots, stats,
// the 3 rating buttons and the tools. mode: "shown" (rating buttons), "more" / "notdue" (Use today), "hidden" (Unhide)
// ---------- swapping skills: Hide asks who takes its place, Unhide asks who moves out ----------
const SKILL_HIDE_FOREVER = "9999-12-31";

// A small pop-up with choices. options = [{ value, label, note }], radio buttons, one is picked.
function askSkillChoice(title, intro, groups, okLabel) {
  return new Promise((resolve) => {
    const overlay = skEl("div", "sw-overlay");
    const card = skEl("div", "sw-card");
    card.setAttribute("role", "dialog");
    card.appendChild(skEl("h3", "sw-title", title));
    if (intro) card.appendChild(skEl("p", "sw-intro", intro));
    const picked = {};
    groups.forEach((g, gi) => {
      card.appendChild(skEl("div", "sw-q", g.question));
      const list = skEl("div", "sw-list");
      picked[g.key] = g.options[0].value;
      g.options.forEach((o, oi) => {
        const label = skEl("label", "sw-opt");
        const input = document.createElement("input");
        input.type = "radio";
        input.name = "sw-" + gi;
        input.checked = oi === 0;
        input.onchange = () => { picked[g.key] = o.value; if (g.onPick) g.onPick(o.value, card); };
        label.appendChild(input);
        const text = skEl("span", "sw-opt-text");
        text.appendChild(skEl("span", "sw-opt-label", o.label));
        if (o.note) text.appendChild(skEl("span", "sw-opt-note", o.note));
        label.appendChild(text);
        list.appendChild(label);
      });
      card.appendChild(list);
      if (g.extraDays) {
        const wrap = skEl("div", "sw-days");
        wrap.hidden = true;
        wrap.id = "swDaysWrap";
        const num = document.createElement("input");
        num.type = "number";
        num.min = "1";
        num.max = "365";
        num.value = "7";
        num.id = "swDays";
        wrap.appendChild(num);
        wrap.appendChild(skEl("span", "sw-opt-note", "days (1 to 365)"));
        card.appendChild(wrap);
      }
    });
    const bar = skEl("div", "sw-bar");
    const close = (result) => { overlay.remove(); document.removeEventListener("keydown", onKey); resolve(result); };
    const onKey = (e) => { if (e.key === "Escape") close(null); };
    document.addEventListener("keydown", onKey);
    const cancel = skEl("button", "sw-cancel", "Cancel");
    cancel.type = "button";
    cancel.onclick = () => close(null);
    const ok = skEl("button", "sw-ok", okLabel);
    ok.type = "button";
    ok.onclick = () => {
      const days = document.getElementById("swDays");
      close(Object.assign({}, picked, { days: days ? days.value : "" }));
    };
    bar.appendChild(cancel);
    bar.appendChild(ok);
    card.appendChild(bar);
    overlay.appendChild(card);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) close(null); });
    document.body.appendChild(overlay);
  });
}

function skillHideUntilFor(choice, days) {
  if (choice === "forever") return SKILL_HIDE_FOREVER;
  if (choice === "other") {
    const n = parseHideDays(days);
    return n ? getHideUntilKey(n) : null;
  }
  return getHideUntilKey(Number(choice));
}

// mode "hide": this skill goes out, you pick who comes in and for how long.
// mode "unhide": this skill comes back, you pick who moves out of the shown list.
function openSkillSwapDialog(skill, parent, mode) {
  const picks = pickSkills(parent);
  const byId = (id) => getSkillsOf(parent).find((q) => String(q.createdAt) === String(id));

  if (mode === "hide") {
    const others = picks.more.concat(picks.notDue, picks.hidden).filter((q) => q !== skill);
    const groups = [];
    if (others.length) {
      groups.push({
        key: "who",
        question: "Which skill takes its place?",
        options: [{ value: "", label: "Nobody, pick for me", note: "The next one in line comes in." }].concat(
          others.map((q) => ({ value: String(q.createdAt), label: q.name, note: isQuestHidden(q) ? "hidden now, it will be shown" : "" })),
        ),
      });
    }
    groups.push({
      key: "howLong",
      question: "Hide it for how long?",
      options: [
        { value: "forever", label: "Until I unhide it" },
        { value: "1", label: "1 day" },
        { value: "7", label: "7 days" },
        { value: "other", label: "Other number of days" },
      ],
      onPick: (v) => { const w = document.getElementById("swDaysWrap"); if (w) w.hidden = v !== "other"; },
      extraDays: true,
    });
    return askSkillChoice(`Hide "${skill.name}"`, "", groups, "Hide").then((res) => {
      if (!res) return;
      const until = skillHideUntilFor(res.howLong, res.days);
      if (!until) { alert("Please type a whole number from 1 to 365."); return; }
      skill.hiddenUntil = until;
      if (res.who) {
        const incoming = byId(res.who);
        if (incoming) {
          incoming.hiddenUntil = "";
          incoming.pinned = true; // pinned skills fill the slots first, so it really takes the place
        }
      }
      saveQuests();
      scheduleQuestNotification();
      renderQuests();
    });
  }

  // unhide
  const shown = picks.shown.filter((q) => q !== skill);
  const groups = [{
    key: "out",
    question: shown.length ? "Which skill moves out to make room?" : "Nothing else is shown.",
    options: [{ value: "", label: "Nobody, just show it", note: "It comes back when there is room." }].concat(
      shown.map((q) => ({ value: String(q.createdAt), label: q.name, note: "will be hidden until you unhide it" })),
    ),
  }];
  return askSkillChoice(`Unhide "${skill.name}"`, "", groups, "Unhide").then((res) => {
    if (!res) return;
    skill.hiddenUntil = "";
    if (res.out) {
      const leaving = byId(res.out);
      if (leaving) {
        leaving.hiddenUntil = SKILL_HIDE_FOREVER;
        leaving.pinned = false;
      }
      skill.pinned = true; // so it takes the slot that was just freed
    }
    saveQuests();
    scheduleQuestNotification();
    renderQuests();
  });
}

function createSkillRow(skill, parent, mode) {
  const todayKey = getTodayDateKey();
  const mark = getSkillRating(skill, todayKey);
  const row = document.createElement("details");
  row.className = "sk-row";
  row.addEventListener("click", (e) => e.stopPropagation());
  rememberOpen(row, "row:" + skill.createdAt + ":" + mode);

  const top = document.createElement("summary");
  top.className = "sk-top";
  top.appendChild(skEl("span", "sk-check" + (mark === "held" || mark === "mostly" ? " ok" : mark === "not" ? " no" : ""), mark === "held" || mark === "mostly" ? "✓" : mark === "not" ? "✕" : ""));
  top.appendChild(skEl("span", "sk-name", skill.name));
  const tags = [];
  if (skill.pinned) tags.push("📌");
  if (skill.skillAdaptive) tags.push("🧠");
  if (tags.length) top.appendChild(skEl("span", "sk-tags", tags.join(" ")));
  if (mode === "shown" && mark) {
    top.appendChild(skEl("span", "sk-chip " + mark, mark === "held" ? "Held it" : mark === "mostly" ? "Mostly" : "Didn't hold it"));
  }
  row.appendChild(top);

  const body = skEl("div", "sk-rowbody");
  const meta = skEl("div", "sk-meta");
  meta.appendChild(skillDots(skill));
  meta.appendChild(skEl("span", "sk-text", skillMetaText(skill, parent)));
  body.appendChild(meta);

  if (mode === "shown") {
    const rate = skEl("div", "sk-rate");
    [["held", "Held it"], ["mostly", "Mostly"], ["not", "Didn't hold it"]].forEach(([value, label]) => {
      const b = skBtn(label, () => rateSkill(skill, value), "sk-rbtn" + (mark === value ? " sel " + value : ""));
      b.setAttribute("aria-pressed", mark === value ? "true" : "false");
      rate.appendChild(b);
    });
    body.appendChild(rate);
  }

  // Always visible: only "Use today" / "Unhide". The rest is behind ⋯
  const main = skEl("div", "sk-tools");
  const menu = document.createElement("details");
  menu.className = "sk-menu";
  rememberOpen(menu, "menu:" + skill.createdAt);
  const dots = skEl("summary", "sk-small", "⋯");
  dots.setAttribute("aria-label", `More options: ${skill.name}`);
  menu.appendChild(dots);
  const tools = skEl("div", "sk-tools");
  menu.appendChild(tools);
  if (mode === "more" || mode === "notdue") {
    if (mode === "notdue" && skill.skillNextDue) main.appendChild(skEl("span", "sk-text", `due ${formatDate(skill.skillNextDue)}`));
    main.appendChild(skBtn("Use today", () => useSkillToday(parent, skill)));
  }
  if (mode === "hidden") {
    main.appendChild(skEl("span", "sk-text", skill.hiddenUntil >= SKILL_HIDE_FOREVER ? "hidden until you unhide it" : `back ${formatDate(skill.hiddenUntil)}`));
    main.appendChild(skBtn("Unhide", () => openSkillSwapDialog(skill, parent, "unhide")));
  } else {
    if (mode === "shown" || mode === "more") {
      const { shown, more } = pickSkills(parent);
      const line = [...shown, ...more];
      const at = line.indexOf(skill);
      [["▲", -1, "Move up", at <= 0], ["▼", 1, "Move down", at === line.length - 1]].forEach(([sign, dir, label, off]) => {
        const b = skBtn(sign, () => moveSkill(parent, skill, dir), "sk-small sk-move");
        b.setAttribute("aria-label", `${label}: ${skill.name}`);
        b.title = label;
        b.disabled = off;
        tools.appendChild(b);
      });
    }
    tools.appendChild(skBtn(skill.pinned ? "Unpin" : "Pin", () => toggleSkillPin(skill)));
    tools.appendChild(skBtn("Hide", () => openSkillSwapDialog(skill, parent, "hide")));
  }
  tools.appendChild(skBtn("Edit", () => startEditingQuest(skill)));
  tools.appendChild(skBtn("Delete", () => {
    if (!confirm(`Delete the skill "${skill.name}"? This can't be undone.`)) return;
    quests = quests.filter((q) => q !== skill);
    saveQuests();
    renderQuests();
  }));
  if (main.childNodes.length) body.appendChild(main);
  body.appendChild(menu);
  row.appendChild(body);
  return row;
}

function createSkillGroup(title, skills, parent, mode) {
  const d = document.createElement("details");
  d.className = "sk-group";
  d.addEventListener("click", (e) => e.stopPropagation());
  rememberOpen(d, "group:" + parent.createdAt + ":" + mode);
  d.appendChild(skEl("summary", "", `${title} (${skills.length})`));
  skills.forEach((s) => d.appendChild(createSkillRow(s, parent, mode)));
  return d;
}

function createSkillsBox(parent) {
  const all = getSkillsOf(parent);
  if (!all.length) return null;
  const box = document.createElement("details");
  box.className = "skills-box";
  box.addEventListener("click", (e) => e.stopPropagation());
  rememberOpen(box, "box:" + parent.createdAt);
  const { shown, more, notDue, hidden } = pickSkills(parent);
  const runsToday = isQuestScheduledToday(parent);
  const slots = getSkillSlots(parent);
  const todayKey = getTodayDateKey();
  const rated = shown.filter((q) => getSkillRating(q, todayKey)).length;

  const head = document.createElement("summary");
  head.className = "sk-head";
  head.appendChild(skEl("span", "sk-headtitle", "🎯 Skills to focus on"));
  head.appendChild(skEl("span", "sk-headcount", runsToday
    ? `${rated} of ${shown.length} rated`
    : `${shown.length} shown`));
  box.appendChild(head);

  const body = skEl("div", "sk-body");
  body.appendChild(skEl("div", "sk-text", `Showing ${shown.length} of ${all.length} (up to ${slots} at once)`));
  if (!runsToday) {
    body.appendChild(skEl("div", "sk-text", "Rate these on the days this quest runs."));
  }
  shown.forEach((s) => body.appendChild(createSkillRow(s, parent, runsToday ? "shown" : "notdue")));
  if (!shown.length) body.appendChild(skEl("div", "sk-text", "Nothing is due today."));
  if (more.length) body.appendChild(createSkillGroup("More skills", more, parent, "more"));
  if (notDue.length) body.appendChild(createSkillGroup("Not due yet", notDue, parent, "notdue"));
  if (hidden.length) body.appendChild(createSkillGroup("Hidden skills", hidden, parent, "hidden"));
  box.appendChild(body);
  return box;
}

function createStreakGrid(quest) {
  const container = document.createElement("div")
  container.className = "quest-streak"

  for (let i = 6; i >= 0; i--) {
    const dateKey = getDaysAgoString(i)
    const completed = quest.history && quest.history[dateKey] === true
    const dot = document.createElement("span")
    dot.className = completed ? "streak-dot completed" : "streak-dot"
    container.appendChild(dot)
  }

  return container
}
// Days in a row, counting only the days the quest runs on (a Mon/Wed quest is not broken by Tuesday)
function getCurrentStreak(quest) {
  return getStreakInfo(quest).current
}

// { current, best, graceLeft, target }. A habit has a target (habitTarget, for example 66 days).
// A missed day sets the streak back to 0. One exception: for targets of 14 days or more, one miss
// is forgiven while the streak is still under half the target. Today is never a miss yet.
function getStreakInfo(quest) {
  const history = quest.history || {}
  const target = Math.max(0, Math.floor(Number(quest.habitTarget)) || 0)
  const hasGrace = target >= 14
  const keys = Object.keys(history).filter((k) => history[k] === true && /^\d{4}-\d{2}-\d{2}$/.test(k)).sort()
  const todayKey = getTodayDateKey()
  let current = 0
  let best = 0
  let graceUsed = false
  if (keys.length) {
    const day = parseDateKey(keys[0])
    for (let guard = 0; guard < 4000; guard++) {
      const key = getDateString(day)
      if (key > todayKey) break
      if (history[key] === true) {
        current++
        if (current > best) best = current
      } else if (key !== todayKey && questRunsOnDate(quest, day, 1)) {
        if (hasGrace && current > 0 && !graceUsed && current * 2 < target) {
          graceUsed = true
        } else {
          current = 0
          graceUsed = false
        }
      }
      day.setDate(day.getDate() + 1)
    }
  }
  return { current, best, target, graceLeft: hasGrace && !graceUsed && current * 2 < target }
}

function createHabitBox(quest) {
  const { current, best, target, graceLeft } = getStreakInfo(quest)
  const box = document.createElement("div")
  box.className = "habit-box"
  const top = document.createElement("div")
  top.className = "habit-top"
  const built = best >= target
  const label = document.createElement("strong")
  label.textContent = `${built ? "🌳 Habit built" : "🌱 Habit"}: ${current}/${target}`
  const right = document.createElement("span")
  right.textContent = `Best ${best}${graceLeft && current > 0 ? " · 1 miss allowed" : ""}`
  top.append(label, right)
  const bar = document.createElement("div")
  bar.className = "habit-bar"
  bar.setAttribute("role", "progressbar")
  bar.setAttribute("aria-valuemin", "0")
  bar.setAttribute("aria-valuemax", String(target))
  bar.setAttribute("aria-valuenow", String(Math.min(current, target)))
  const fill = document.createElement("div")
  fill.style.width = Math.min(100, (current / target) * 100) + "%"
  bar.appendChild(fill)
  box.append(top, bar)
  return box
}

// ---- habit goal in the quest maker (step 4) ----
const questHabitElement = document.getElementById("questHabit");
const questHabitTargetElement = document.getElementById("questHabitTarget");
const habitTargetRow = document.getElementById("habitTargetRow");

function readHabitTarget() {
  if (!questHabitElement || !questHabitElement.checked) return 0;
  if (questRecurringElement.value !== "daily" && questRecurringElement.value !== "weekly") return 0;
  const n = Math.floor(Number(questHabitTargetElement.value));
  return n >= 1 ? Math.min(n, 1000) : 66;
}

function fillHabitForm(target) {
  if (!questHabitElement) return;
  const n = Math.floor(Number(target)) || 0;
  questHabitElement.checked = n > 0;
  questHabitTargetElement.value = n > 0 ? n : 66;
  habitTargetRow.hidden = !questHabitElement.checked;
}

if (questHabitElement) {
  questHabitElement.addEventListener("change", () => {
    habitTargetRow.hidden = !questHabitElement.checked;
  });
}

// =====================
// CREATE QUEST OBJECT
// =====================

function createQuestObject() {
  // Get selected repeat days
  const selectedDays = [];
  document.querySelectorAll(".repeat-day:checked").forEach((cb) => {
    selectedDays.push(parseInt(cb.value));
  });

  const isEditing = editingQuest !== null;

  // Chained: the times come from the quest it follows (the resolver keeps them up to date)
  const chainForm = isChainedMode() ? readChainForm() : null;
  const chainTimes = chainForm ? getChainPreview() : null;
  const chainRule = chainForm && chainTimes
    ? { questId: chainForm.anchorId, mode: chainForm.mode, gapMin: chainForm.gap, ...chainEndRule(chainForm), allowPastEleven: chainForm.allowLate }
    : null;

  // Generate a random color or use existing
  const defaultColors = [
    "#1a73e8",
    "#e37400",
    "#e52592",
    "#137333",
    "#9334e6",
    "#d93025",
    "#00897b",
    "#f9ab00",
  ];
  const randomColor =
    defaultColors[Math.floor(Math.random() * defaultColors.length)];

  const obj = {
    name: questInput.value.trim(),
    type: questCategoryElement.value,
    difficulty: questDifficultyElement.value,
    recurring: questRecurringElement.value,
    repeatDays: selectedDays,
    startTime: chainTimes ? minutesToClock(chainTimes.startMin) : (noTimeBox && noTimeBox.checked ? "" : questStartTimeElement.value),
    endTime: chainTimes ? (chainTimes.endMin === null ? "" : minutesToClock(chainTimes.endMin)) : (noTimeBox && noTimeBox.checked ? "" : questEndTimeElement.value),
    anchor: chainRule,
    anchorWarning: "",
    dueDate: questDueDateElement.value,
    priority: questPriority.value,
    section: (document.getElementById("questSectionPicker") || {}).value || currentSection,
    completed: isEditing ? editingQuest.completed : false,
    status: isEditing ? editingQuest.status : "active",
    skippedToday: isEditing ? editingQuest.skippedToday : false,
    cancelledToday: isEditing ? editingQuest.cancelledToday : false,
    createdAt: isEditing ? editingQuest.createdAt : Date.now(),
    history: isEditing ? editingQuest.history : {},
    isPrayer: isEditing ? editingQuest.isPrayer : false,
    prayerType: isEditing ? editingQuest.prayerType : null,
    color: isEditing ? editingQuest.color : randomColor,
    streakEnabled: (questStreakEnabledElement ? questStreakEnabledElement.checked : false) || readHabitTarget() > 0,
    habitTarget: readHabitTarget(),
    skillOrder: isEditing && Array.isArray(editingQuest.skillOrder) ? editingQuest.skillOrder : null,
    adaptive: questAdaptiveElement ? questAdaptiveElement.checked : false,
    notes: questNotesElement ? questNotesElement.value.trim() : "",
    interval: isEditing ? editingQuest.interval : 0,
    nextReview: isEditing ? editingQuest.nextReview : null,
    noTime: chainRule ? false : (noTimeBox ? noTimeBox.checked : false),
    remindInQuiet: questRemindInQuietElement
      ? questRemindInQuietElement.checked
      : (isEditing ? !!editingQuest.remindInQuiet : false),
    repeatEveryDays: questRepeatEveryElement
      ? Math.max(1, Math.floor(Number(questRepeatEveryElement.value)) || 1)
      : (isEditing ? (editingQuest.repeatEveryDays || 0) : 0),
    nextDue: isEditing ? (editingQuest.nextDue || null) : null,
    stepLink: isEditing ? (editingQuest.stepLink || null) : pendingStepLink,
    pageLink: readPageLinkFromForm(isEditing ? editingQuest.pageLink : null),
    ongoingOn: isEditing ? (editingQuest.ongoingOn || null) : null,
    hiddenUntil: isEditing ? (editingQuest.hiddenUntil || "") : "",
    mustDo: questMustDoElement ? questMustDoElement.checked : false,
    // First day it counts as Must do (xp-loss.js), so turning it on never costs XP for the past
    mustDoFrom: isEditing && editingQuest.mustDo ? (editingQuest.mustDoFrom || "") : getTodayDateKey(),
    firstAction: questMustDoElement && questMustDoElement.checked && questFirstActionElement
      ? questFirstActionElement.value.trim()
      : "",
    // The reasons the Must do alarm shows, one per line
    why: questMustDoElement && questMustDoElement.checked && questWhyElement
      ? questWhyElement.value.trim()
      : "",
    attachedTo: null,
    pinned: false,
    skillAdaptive: false,
    skillGap: isEditing ? (Number(editingQuest.skillGap) || 1) : 1,
    skillNextDue: isEditing ? (editingQuest.skillNextDue || "") : "",
    skillLog: isEditing ? (editingQuest.skillLog || {}) : {},
    skillSlots: isEditing && editingQuest.skillSlots ? editingQuest.skillSlots : DEFAULT_SKILL_SLOTS,
  };
  return applySkillFields(obj);
}

// Fill in (or clear) the skill fields from the form. A skill has no time and no repeat.
function applySkillFields(obj) {
  if (questSkillSlotsElement && skillSlotsRow && !skillSlotsRow.hidden) {
    const n = Math.floor(Number(questSkillSlotsElement.value));
    obj.skillSlots = n >= 1 && n <= 12 ? n : DEFAULT_SKILL_SLOTS;
  }
  if (!isSkillMode()) return obj;
  obj.attachedTo = questAttachToElement.value;
  if (/^\d+$/.test(obj.attachedTo)) obj.attachedTo = Number(obj.attachedTo);
  obj.pinned = !!(skillPinnedElement && skillPinnedElement.checked);
  obj.skillAdaptive = !!(skillAdaptiveElement && skillAdaptiveElement.checked);
  obj.recurring = "none";
  obj.repeatDays = [];
  obj.startTime = "";
  obj.endTime = "";
  obj.anchor = null;
  obj.noTime = true;
  obj.dueDate = "";
  obj.mustDo = false;
  obj.firstAction = "";
  obj.why = "";
  obj.remindInQuiet = false;
  obj.adaptive = false;
  obj.streakEnabled = true;
  obj.habitTarget = 0;
  return obj;
}

// =====================
// RESET FORM
// =====================

function resetQuestForm() {
  questInput.value = "";
  questNotesElement.value = "";
  questStartTimeElement.value = "";
  questEndTimeElement.value = "";
  questDueDateElement.value = "";
  noTimeBox.checked = false;
  updateTimeInputsLock();
  if (questTimingModeElement) questTimingModeElement.value = "fixed";
  if (chainModeElement) chainModeElement.value = "after";
  if (chainGapElement) chainGapElement.value = 10;
  if (chainEndModeElement) chainEndModeElement.value = "none";
  if (chainDurationElement) chainDurationElement.value = 30;
  if (chainEndClockElement) chainEndClockElement.value = "";
  if (chainAllowLateElement) chainAllowLateElement.checked = false;
  if (chainAnchorElement) chainAnchorElement.innerHTML = "";
  updateTimingUI();

  // Clear repeat day checkboxes
  document
    .querySelectorAll(".repeat-day")
    .forEach((cb) => (cb.checked = false));

  if (daySelectorContainer) {
    daySelectorContainer.style.display = "none";
  }
  if (questCategoryElement)
    questCategoryElement.value = questCategoryElement.options[0].value;
  if (questDifficultyElement)
    questDifficultyElement.value = questDifficultyElement.options[0].value;
  if (questRecurringElement)
    questRecurringElement.value = questRecurringElement.options[0].value;
  if (questPriority) questPriority.value = "Medium";
  editingQuest = null;
  pendingStepLink = null;
  updateStepLinkBanner();
  fillPageLinkPicker("");
  if (skillPinnedElement) skillPinnedElement.checked = false;
  if (skillAdaptiveElement) skillAdaptiveElement.checked = false;
  if (questSkillSlotsElement) questSkillSlotsElement.value = DEFAULT_SKILL_SLOTS;
  fillAttachPicker("", null);
  showWizardNameError("");
  showRepeatError("");
  if (wizardTitleElement) wizardTitleElement.textContent = "Create a quest";
  if (addQuestBtn) {
    addQuestBtn.textContent = "Finish";
  }
  if (questStreakEnabledElement) questStreakEnabledElement.checked = false;
  fillHabitForm(0);
  if (questAdaptiveElement) questAdaptiveElement.checked = false;
  if (questRemindInQuietElement) questRemindInQuietElement.checked = false;
  if (questMustDoElement) questMustDoElement.checked = false;
  if (questFirstActionElement) questFirstActionElement.value = "";
  if (questWhyElement) questWhyElement.value = "";
  updateMustDoUI();
  if (questRepeatEveryElement) questRepeatEveryElement.value = 3;
  if (customIntervalContainer) customIntervalContainer.style.display = "none";
}

// =====================
// START EDIT
// =====================

function startEditingQuest(quest) {
  editingQuest = quest;
  if (wizardTitleElement) wizardTitleElement.textContent = "Edit quest";
  fillPageLinkPicker(quest.pageLink ? quest.pageLink.pageId : "", quest.pageLink ? quest.pageLink.title : "");
  if (skillPinnedElement) skillPinnedElement.checked = !!quest.pinned;
  if (skillAdaptiveElement) skillAdaptiveElement.checked = !!quest.skillAdaptive;
  if (questSkillSlotsElement) questSkillSlotsElement.value = getSkillSlots(quest);
  fillAttachPicker(isSkill(quest) ? quest.attachedTo : "", quest);

  questInput.value = quest.name;
  questNotesElement.value = quest.notes || "";
  questCategoryElement.value = quest.type;
  questDifficultyElement.value = quest.difficulty;
  questRecurringElement.value = quest.recurring;
  noTimeBox.checked = quest.noTime || false;

  // Load repeat days if they exist
  document.querySelectorAll(".repeat-day").forEach((cb) => {
    cb.checked = quest.repeatDays
      ? quest.repeatDays.includes(parseInt(cb.value))
      : false;
  });

  // Show day selector if weekly
  if (daySelectorContainer) {
    daySelectorContainer.style.display =
      quest.recurring === "weekly" ? "block" : "none";
  }

  questStartTimeElement.value = quest.startTime || "";
  questEndTimeElement.value = quest.endTime || "";
  updateTimeInputsLock();
  if (questTimingModeElement) {
    if (isChainedQuest(quest)) {
      questTimingModeElement.value = "chained";
      refreshChainAnchorOptions(quest.anchor.questId);
      const length = Number(quest.anchor.durationMin) > 0 ? Number(quest.anchor.durationMin) : 0;
      let mode = quest.anchor.mode;
      let gap = Number(quest.anchor.gapMin) || 0;
      if (mode !== "after" && mode !== "before") {
        // older rule: edge + offset. Closest new choice.
        const offset = Number(quest.anchor.offsetMin) || 0;
        if (quest.anchor.edge === "start" && offset <= 0) {
          mode = "before";
          gap = Math.max(0, -offset - length);
        } else {
          mode = "after";
          gap = Math.abs(offset);
        }
      }
      if (chainModeElement) chainModeElement.value = mode;
      if (chainGapElement) chainGapElement.value = gap;
      if (chainDurationElement) chainDurationElement.value = length > 0 ? length : 30;
      const hasClock = mode === "after" && clockToMinutes(quest.anchor.endClock) !== null;
      if (chainEndClockElement) chainEndClockElement.value = hasClock ? quest.anchor.endClock : "";
      if (chainEndModeElement) chainEndModeElement.value = hasClock ? "time" : (length > 0 ? "length" : "none");
      if (chainAllowLateElement) chainAllowLateElement.checked = !!quest.anchor.allowPastEleven;
    } else {
      questTimingModeElement.value = "fixed";
    }
    updateTimingUI();
  }
  questDueDateElement.value = quest.dueDate || "";
  questPriority.value = quest.priority;
  currentSection = quest.section;
  syncSectionPicker(true);

  addQuestBtn.textContent = "Save Quest";
  if (questCreator) {
    questCreator.hidden = false;
  }
  showStep(currentStep);
  if (questStreakEnabledElement) questStreakEnabledElement.checked = !!quest.streakEnabled;
  fillHabitForm(quest.habitTarget);
  if (questAdaptiveElement) questAdaptiveElement.checked = !!quest.adaptive;
  if (questRemindInQuietElement) questRemindInQuietElement.checked = !!quest.remindInQuiet;
  if (questMustDoElement) questMustDoElement.checked = !!quest.mustDo;
  if (questFirstActionElement) questFirstActionElement.value = quest.firstAction || "";
  if (questWhyElement) questWhyElement.value = quest.why || "";
  updateMustDoUI();
  if (questRepeatEveryElement) questRepeatEveryElement.value = quest.repeatEveryDays || 3;
  if (customIntervalContainer) {
    customIntervalContainer.style.display = quest.recurring === "custom" ? "block" : "none";
  }
}

// =====================
// SAVE QUEST
// =====================

if (addQuestBtn) {
  addQuestBtn.onclick = () => {
    const nameProblem = getNameProblem();
    if (nameProblem) {
      showWizardNameError(nameProblem);
      currentStep = 1;
      showStep(currentStep);
      questInput.focus();
      return;
    }

    const repeatProblem = getRepeatProblem();
    if (repeatProblem) {
      showRepeatError(repeatProblem);
      currentStep = 4;
      showStep(currentStep);
      return;
    }

    const chainProblem = getChainProblem();
    if (chainProblem) {
      showChainError(chainProblem);
      currentStep = 3;
      showStep(currentStep);
      return;
    }

    const mustDoProblem = getMustDoProblem();
    if (mustDoProblem) {
      showMustDoError(mustDoProblem);
      currentStep = 3;
      showStep(currentStep);
      return;
    }

    // A sync may have reloaded the list while the maker was open: edit the quest that is in it now
    if (editingQuest && !quests.includes(editingQuest)) {
      const current = quests.find((q) => q.createdAt === editingQuest.createdAt);
      if (current) editingQuest = current;
      else quests.push(editingQuest); // deleted elsewhere while he was editing it: his edit keeps it
    }

    const newQuest = createQuestObject();

    if (editingQuest) {
      // Preserve completed and status when editing
      newQuest.completed = editingQuest.completed;
      newQuest.status = editingQuest.status;
      newQuest.history = editingQuest.history || {};
      newQuest.skippedToday = editingQuest.skippedToday || false;
      // Other days than before: xp-loss.js must not count days it did not run on yet
      const plan = (q) => JSON.stringify([q.recurring, [...(q.repeatDays || [])].sort(), q.dueDate || ""]);
      if (plan(newQuest) !== plan(editingQuest)) newQuest.lossFrom = getTodayDateKey();

      // Now merge everything
      Object.assign(editingQuest, newQuest);
    } else {
      if (newQuest.adaptive) {
        newQuest.interval = startingGap[newQuest.difficulty];
      }
      quests.push(newQuest);
    }

    saveQuests();
    if (newQuest.isPrayer && newQuest.mustDo) {
      if (!newQuest.endTime && newQuest.startTime) {
        // temporary end so the alarm works at once; the real prayer window is filled in right after
        const [h, m] = newQuest.startTime.split(":").map(Number);
        const t = Math.min(h * 60 + m + 30, 23 * 60 + 59);
        const e = editingQuest || newQuest;
        e.endTime = String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
        saveQuests();
      }
      updatePrayerQuests();
    }
    resolveChainedQuests(); // quests that follow this one (or the one it follows) update now
    resetQuestForm();
    renderQuests();
    closeWizard();
  };
}

// =====================
// COMPLETE QUEST
// =====================

function completeQuest(quest) {
  if (!quest || quest.status === "completed") return;

  // A Must do alarm may still be ringing from the phone: completing the quest stops it
  if (quest.mustDo && typeof stopAlarmSound === "function") {
    try { stopAlarmSound(); } catch (e) {}
  }

  // Remember what this quest looked like before, so Undo can put it back
  const undoInfo = {
    interval: quest.interval,
    nextReview: quest.nextReview,
    nextDue: quest.nextDue,
    ongoingOn: quest.ongoingOn,
    hadHistoryToday: !!(quest.history && quest.history[getTodayString()]),
  };

  if (quest.adaptive) {
    const answer = prompt("How was it? 1 = Easy, 2 = Okay, 3 = Struggled");
    if (!ratingMultiplier[answer]) return;
    if (ratingMultiplier[answer]) {
      quest.interval = Math.max(1, quest.interval * ratingMultiplier[answer]);
    }
    quest.nextReview = Date.now() + quest.interval * 60 * 1000;
  }


  quest.undoInfo = undoInfo;
  quest.status = "completed";
  quest.completed = true;
  quest.completedOn = getTodayString();
  // Exact moments, used by chained quests: when it was completed, and when he really
  // started it (the moment he tapped Ongoing, or null if he never did)
  quest.completedAt = Date.now();
  quest.startedAt = typeof quest.ongoingOn === "number" ? quest.ongoingOn : null;
  quest.ongoingOn = null;

  if (quest.recurring === "custom") {
    // "Every X days" counts from the day it was completed
    const gap = Math.max(1, Number(quest.repeatEveryDays) || 1);
    const next = new Date();
    next.setDate(next.getDate() + gap);
    quest.nextDue = getDateString(next);
  }

  if (quest.recurring === "daily" || quest.recurring === "weekly") {
    const today = getTodayString();
    if (!quest.history) quest.history = {};
    quest.history[today] = true;
  }

  if (typeof xpCancelTakenBack === "function") xpCancelTakenBack(quest); // done after all: the cancel is not used
  giveQuestXP(quest);
  saveQuests();
  resolveChainedQuests(); // quests that follow this one slide or pull earlier, reminders are re-planned
  scheduleQuestNotification();
  renderQuests();

  if (typeof updateDashboard === "function") {
    updateDashboard();
  }
}

// Undo a completion (for example it was tapped by accident): the quest goes back to active,
// the XP it gave is taken back, and the streak, next due date and adaptive timing are restored.
function uncompleteQuest(quest) {
  if (!quest || quest.status !== "completed") return;

  const info = quest.undoInfo || {};
  const doneOn = quest.completedOn || getTodayString();

  quest.status = "active";
  quest.completed = false;
  quest.completedOn = "";
  quest.completedAt = null;
  quest.startedAt = null;
  quest.ongoingOn = null;
  quest.cancelledToday = false;

  // Streak: take away the tick this completion added (but not one that was already there)
  if (quest.history && quest.history[doneOn] === true && info.hadHistoryToday !== true) {
    delete quest.history[doneOn];
  }

  if (quest.recurring === "custom" && "nextDue" in info) {
    quest.nextDue = info.nextDue || null;
  }

  if (quest.adaptive) {
    if (typeof info.interval === "number") quest.interval = info.interval;
    if ("nextReview" in info) quest.nextReview = info.nextReview;
  }

  delete quest.undoInfo;

  // Take back the XP that completing gave
  const reward = getQuestXPReward(quest);
  if (typeof removeXP === "function") {
    if (!unlogXP(quest.createdAt, doneOn)) logXP(-reward, { name: `Undo: ${quest.name}`, id: quest.createdAt, kind: "undo" });
    removeXP(reward);
  }
  const skill =
    typeof findSkillByName === "function" && typeof skillTree !== "undefined"
      ? findSkillByName(skillTree, quest.type)
      : null;
  if (skill) {
    skill.xp -= reward;
    while (skill.xp < 0 && skill.level > 1) {
      skill.level--;
      skill.xp += skill.level * 100;
    }
    if (skill.xp < 0) skill.xp = 0;
    if (typeof saveSkillTree === "function") saveSkillTree();
  }

  saveQuests();
  resolveChainedQuests(); // quests that follow it go back to their planned times
  scheduleQuestNotification();
  if (typeof requestReminderReschedule === "function") requestReminderReschedule();
  renderQuests();

  if (typeof updateDashboard === "function") {
    updateDashboard();
  }
}

function restoreQuest(quest) {
  if (!quest || quest.status !== "skipped") {
    return;
  }

  quest.status = "active";
  quest.completed = false;

  saveQuests();
  renderQuests();

  if (typeof updateDashboard === "function") {
    updateDashboard();
  }
}

function skipQuest(quest) {
  if (!quest || quest.status === "completed") {
    return;
  }

  quest.status = "active";
  quest.completed = false;
  quest.skippedToday = true;
  quest.skippedAt = Date.now();
  quest.ongoingOn = null;

  // Reminders: remember this skip for today only, then re-plan them
  const reminderSkips = readReminderMap("_reminderSkips");
  reminderSkips[quest.createdAt] = getTodayDateKey();
  writeReminderMap("_reminderSkips", reminderSkips);
  rescheduleQuestReminders();

  if (typeof renderQuests === "function") {
    renderQuests();
  }

  if (typeof updateDashboard === "function") {
    updateDashboard();
  }

  window.dispatchEvent(new CustomEvent("questStateChanged"));
}

function cancelQuest(quest) {
  if (!quest || quest.completed) return;
  // Uses one of the free cancels of this week, or asks first if it will cost XP (xp-loss.js)
  if (typeof xpCancelAllowed === "function" && !xpCancelAllowed(quest)) return;

  quest.cancelledToday = true;
  quest.cancelledOn = getTodayDateKey();
  quest.ongoingOn = null;
  saveQuests();
  renderQuests();

  if (typeof updateDashboard === "function") {
    updateDashboard();
  }
}

// =====================
// ONGOING ("I'm doing this right now")
// Only ONE quest can be ongoing at a time. It stays ongoing (even past midnight) until
// the quest is completed, skipped, cancelled or deleted, or he taps the button again.
// While it is ongoing it sends no reminders. ongoingOn holds the time it was set.
// =====================

// The exact time a quest was completed TODAY (ms), or null. completedAt is only trusted
// together with completedOn, because the daily reset un-completes quests but leaves the
// old completedAt behind.
function getCompletedAtToday(quest) {
  if (!quest || !quest.completed) return null;
  if (quest.completedOn !== getTodayDateKey()) return null;
  return typeof quest.completedAt === "number" ? quest.completedAt : null;
}

// Same idea for the real start: only counts if the quest was completed today
function getStartedAtToday(quest) {
  if (getCompletedAtToday(quest) === null) return null;
  return typeof quest.startedAt === "number" ? quest.startedAt : null;
}

// =====================================================
// CHAINED QUESTS (start relative to another quest)
// quest.anchor = { questId, mode, gapMin, durationMin, endClock }
//   questId     createdAt of the quest it follows
//   mode        "after"  = starts gapMin minutes after the anchor ENDS
//               "before" = ENDS gapMin minutes before the anchor STARTS
//               (both can never overlap the anchor)
//   gapMin      minutes between the two quests
//   durationMin how many minutes this quest lasts (null = not used)
//   endClock    "HH:MM" fixed end time (null = not used; only with mode "after").
//               Neither durationMin nor endClock = no end time.
//   allowPastEleven true = the quest may be pushed later than 11 PM (default: never)
// REAL TIMES: when the quest it follows was completed today, "after it ends" counts from
// the real completion time (quest.completedAt), so the chain slides later or pulls earlier.
//   - never moves a quest to a time that is already in the past (2 min of slack)
//   - never pushes a quest later than 11 PM (unless allowPastEleven, or its planned time already was)
//   - a quest that is already completed is not moved
//   - a skipped or not-yet-completed anchor means the planned time is used
// Soft problems (times still applied, quest.anchorWarning explains): "end-before-start"
// (the fixed end is not after the new start, so it has no end for now) and
// "past-midnight" (the time was cut at 00:00 / 23:59).
// Older rules without a mode used { edge, offsetMin } and still work.
// The resolver writes the computed times into the quest's normal startTime and
// endTime, so Home, reminders and the Quests page work unchanged.
// This step uses PLANNED times only. If the anchor has no end time (prayers),
// its "end" is its start. Times stay inside the same day (00:00 to 23:59).
// If something is wrong the quest keeps its own last times and gets
// quest.anchorWarning: "missing" (anchor deleted), "loop" (quests follow each
// other in a circle) or "anchor-no-time" (anchor has no time).
// =====================================================

function isChainedQuest(quest) {
  return !!quest && !!quest.anchor && typeof quest.anchor === "object" &&
    quest.anchor.questId !== undefined && quest.anchor.questId !== null;
}

function clockToMinutes(text) {
  if (typeof text !== "string" || !/^\d{1,2}:\d{2}$/.test(text)) return null;
  const [h, m] = text.split(":").map(Number);
  if (h > 23 || m > 59) return null;
  return h * 60 + m;
}

function minutesToClock(minutes) {
  const m = Math.min(1439, Math.max(0, Math.round(minutes)));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

// The arithmetic of one rule: anchorTimes = {startMin, endMin|null}, rule = the quest's anchor.
// Gives back {startMin, endMin|null}.
function chainedTimesFromAnchor(anchorTimes, rule, forceStart) {
  if (rule.mode === "after" || rule.mode === "before") {
    const gap = Math.max(0, Math.round(Number(rule.gapMin)) || 0);
    const clockEnd = rule.mode === "after" ? clockToMinutes(rule.endClock) : null;
    const length = clockEnd === null ? Math.max(0, Math.round(Number(rule.durationMin)) || 0) : 0;
    let start;
    if (rule.mode === "after") {
      // after the anchor's end (a prayer has no end, so its start counts)
      start = (anchorTimes.endMin !== null ? anchorTimes.endMin : anchorTimes.startMin) + gap;
    } else {
      start = anchorTimes.startMin - gap - length;
    }
    if (forceStart !== undefined) start = forceStart; // used by the 11 PM limit
    let note = null;
    if (start < 0 || start > 1439) note = "past-midnight";
    const startMin = Math.min(1439, Math.max(0, start));
    let endMin = null;
    if (clockEnd !== null) {
      if (clockEnd > startMin) endMin = clockEnd;
      else note = note || "end-before-start";
    } else if (length > 0) {
      if (startMin + length > 1439) note = note || "past-midnight";
      endMin = Math.min(1439, startMin + length);
      if (endMin <= startMin) endMin = null;
    }
    return { startMin, endMin, note };
  }
  const edge = rule.edge === "end"
    ? (anchorTimes.endMin !== null ? anchorTimes.endMin : anchorTimes.startMin)
    : anchorTimes.startMin;
  const offset = Math.round(Number(rule.offsetMin)) || 0;
  const startMin = Math.min(1439, Math.max(0, edge + offset));
  const duration = Math.round(Number(rule.durationMin));
  let endMin = duration > 0 ? Math.min(1439, startMin + duration) : null;
  if (endMin !== null && endMin <= startMin) endMin = null;
  return { startMin, endMin };
}

// Pure function: works out the planned times of every chained quest in the list.
// Returns { times: Map(id -> {startMin, endMin}), problems: { id: "missing"|"loop"|"anchor-no-time" } }
// opts (optional, for REAL times): { actualEnd: Map(id -> minute of day it was completed today),
// nowMin: minute of day right now }. Without opts only planned times are used.
function computeChainedTimes(list, opts) {
  const actualEnd = (opts && opts.actualEnd) || new Map();
  const nowMin = opts && Number.isFinite(opts.nowMin) ? opts.nowMin : null;
  const useActuals = actualEnd.size > 0 && nowMin !== null;
  const byId = new Map();
  list.forEach((q) => byId.set(String(q.createdAt), q));

  const times = new Map();
  const plannedTimes = new Map(); // what the times would be without any real completion times
  const problems = {};
  const notes = {}; // soft problems: the times are still applied
  const state = new Map(); // id -> "visiting" | "done"
  const stack = [];

  function own(q) {
    const startMin = clockToMinutes(q.startTime);
    if (startMin === null) return null;
    const endMin = clockToMinutes(q.endTime);
    return { startMin, endMin };
  }

  function resolve(q) {
    const id = String(q.createdAt);
    if (state.get(id) === "done") return times.get(id) || null;

    if (!isChainedQuest(q) || q.noTime) {
      state.set(id, "done");
      const t = own(q);
      times.set(id, t);
      plannedTimes.set(id, t);
      return t;
    }

    state.set(id, "visiting");
    stack.push(id);

    const anchor = byId.get(String(q.anchor.questId));
    let result;

    if (!anchor) {
      problems[id] = "missing";
      result = own(q);
    } else if (state.get(String(anchor.createdAt)) === "visiting") {
      // Circle: everybody from the anchor up to this quest keeps their own times
      const at = stack.indexOf(String(anchor.createdAt));
      stack.slice(at).forEach((loopId) => { problems[loopId] = "loop"; });
      result = own(q);
    } else {
      const anchorTimes = resolve(anchor);
      if (problems[id] === "loop") {
        result = own(q);
      } else if (!anchorTimes) {
        problems[id] = "anchor-no-time";
        result = own(q);
      } else {
        const aId = String(anchor.createdAt);
        const aPlanned = plannedTimes.get(aId) || anchorTimes;
        const planned = chainedTimesFromAnchor(aPlanned, q.anchor);
        plannedTimes.set(id, planned);
        result = planned;

        if (useActuals && actualEnd.has(id)) {
          // already completed today: its times stay exactly as they are
          const stored = own(q);
          if (stored) result = stored;
        } else if (useActuals) {
          // The anchor as it really is: its real end if it was completed today
          const aView = {
            startMin: anchorTimes.startMin,
            endMin: actualEnd.has(aId) ? actualEnd.get(aId) : anchorTimes.endMin,
          };
          let cand = chainedTimesFromAnchor(aView, q.anchor);
          // "Must stay before" another quest (Tahajjud and Witr before Fajr): if the real times would push
          // it to or past that quest, it keeps its planned time (it is then simply late) instead of moving after it
          const limitQuest = q.anchor.beforeQuestId !== undefined && q.anchor.beforeQuestId !== null ? byId.get(String(q.anchor.beforeQuestId)) : null;
          const limitTimes = limitQuest ? own(limitQuest) : null;
          if (limitTimes && cand.startMin >= limitTimes.startMin) {
            result = planned;
          } else if (cand.startMin !== planned.startMin || cand.endMin !== planned.endMin) {
            // 11 PM limit: never pushed later than 11 PM, unless allowed or the plan already was
            const cap = q.anchor.allowPastEleven ? 1439 : Math.max(planned.startMin, 23 * 60);
            const wantedStart = cand.startMin; // the time before the 11 PM limit is applied
            if (cand.startMin > cap) cand = chainedTimesFromAnchor(aView, q.anchor, cap);
            // never move to a time that is already in the past (2 min of slack), unless it is already there
            // (checked on the wanted time, so the 11 PM limit itself never counts as "moving to the past")
            const stored = own(q);
            const alreadyThere = stored && stored.startMin === cand.startMin;
            if (wantedStart < nowMin - 2 && !alreadyThere) {
              cand = planned;
            }
            result = cand;
          }
        }
        if (result.note) notes[id] = result.note;
      }
    }

    stack.pop();
    state.set(id, "done");
    times.set(id, result);
    return result;
  }

  list.forEach((q) => resolve(q));
  return { times, problems, notes, planned: plannedTimes };
}

// Writes the computed times into the chained quests. Saves only if something changed.
// Returns true when it changed something.
function resolveChainedQuests() {
  if (!Array.isArray(quests) || !quests.some(isChainedQuest)) return false;

  // Real completion times of today (minute of the day), so chains follow what really happened
  const actualEnd = new Map();
  for (const q of quests) {
    const at = getCompletedAtToday(q);
    if (at !== null) {
      const d = new Date(at);
      actualEnd.set(String(q.createdAt), d.getHours() * 60 + d.getMinutes());
    }
  }
  const nowDate = new Date();
  const { times, problems, notes, planned } = computeChainedTimes(quests, {
    actualEnd,
    nowMin: nowDate.getHours() * 60 + nowDate.getMinutes(),
  });
  let changed = false;

  for (const quest of quests) {
    if (!isChainedQuest(quest) || quest.noTime) continue;
    const id = String(quest.createdAt);
    const warning = problems[id] || notes[id] || "";
    if ((quest.anchorWarning || "") !== warning) {
      quest.anchorWarning = warning;
      changed = true;
    }
    if (problems[id]) continue; // hard problem: keep the last good times

    const t = times.get(id);
    if (!t) continue;
    const start = minutesToClock(t.startMin);
    const end = t.endMin === null ? "" : minutesToClock(t.endMin);
    if (quest.startTime !== start) { quest.startTime = start; changed = true; }
    if ((quest.endTime || "") !== end) { quest.endTime = end; changed = true; }

    // Remember where it was meant to be, so the card can say "Moved from ..." (or "Planned for ..." once it is done)
    const plan = planned.get(id);
    const moved = plan && plan.startMin !== t.startMin ? minutesToClock(plan.startMin) : "";
    const movedEnd = moved && plan.endMin !== null && plan.endMin !== undefined ? minutesToClock(plan.endMin) : "";
    if ((quest.movedFrom || "") !== moved || (quest.movedFromEnd || "") !== movedEnd) {
      if (moved) { quest.movedFrom = moved; quest.movedFromEnd = movedEnd; } else { delete quest.movedFrom; delete quest.movedFromEnd; }
      changed = true;
    }
  }

  if (changed) {
    saveQuestsDerived();
    if (typeof renderQuests === "function") renderQuests();
  }
  return changed;
}

function isQuestOngoing(quest) {
  return !!quest && typeof quest.ongoingOn === "number" && !quest.completed;
}

// Makes this quest the ongoing one and clears any other
function setQuestOngoing(quest) {
  if (!quest) return;
  for (const other of quests) {
    if (other !== quest) other.ongoingOn = null;
  }
  quest.ongoingOn = Date.now();
}

function toggleQuestOngoing(quest) {
  if (!quest || quest.completed) return;
  if (isQuestOngoing(quest)) {
    quest.ongoingOn = null;
  } else {
    setQuestOngoing(quest);
  }
  saveQuests(); // also re-plans the reminders (an ongoing quest gets none today)
  renderQuests();
  window.dispatchEvent(new CustomEvent("questStateChanged"));
}

// =====================
// PAUSE ADAPTIVE QUESTS
// While paused, adaptive quests stay off the Home page. They still show on the
// Quests page and can still be completed there. The date is the FIRST day they
// come back, saved on this device in <user>_adaptivePausedUntil as "YYYY-MM-DD"
// (the Settings page sets and clears it).
// =====================

function getAdaptivePausedUntil() {
  return localStorage.getItem(questUser + "_adaptivePausedUntil") || "";
}

function isAdaptivePaused() {
  const until = getAdaptivePausedUntil();
  // "YYYY-MM-DD" text compares correctly as plain text
  return until !== "" && getTodayDateKey() < until;
}

function isQuestPausedFromHome(quest) {
  if (!quest) return false;
  if (isSkill(quest)) return true; // skills live inside their parent quest, never on Home
  return isQuestHidden(quest) || (!!quest.adaptive && isAdaptivePaused());
}

// =====================
// HIDE QUEST UNTIL A DATE
// quest.hiddenUntil is "" (not hidden) or "YYYY-MM-DD" = the FIRST day the quest
// comes back. It comes back by itself, nothing has to be undone. While hidden it
// stays off Home, sends no reminders, and sits in the "Not today" list on the
// Quests page, where it can still be completed, edited or unhidden.
// =====================

function isQuestHidden(quest, dateKey) {
  if (!quest || typeof quest.hiddenUntil !== "string" || quest.hiddenUntil === "") return false;
  // "YYYY-MM-DD" text compares correctly as plain text
  return (dateKey || getTodayDateKey()) < quest.hiddenUntil;
}

function getHideUntilKey(days) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return getDateString(d);
}

// Reads a number of days from a prompt answer. Returns 0 when it is not a good answer.
function parseHideDays(answer) {
  if (answer === null || answer === undefined) return 0;
  const text = String(answer).trim();
  if (!/^\d+$/.test(text)) return 0;
  const days = Number(text);
  return days >= 1 && days <= 365 ? days : 0;
}

function hideQuestPrompt(quest) {
  const answer = prompt(`Hide "${quest.name}" for how many days? (1 to 365)`, "7");
  if (answer === null) return; // cancelled
  const days = parseHideDays(answer);
  if (days === 0) {
    alert("Please type a whole number from 1 to 365.");
    return;
  }
  quest.hiddenUntil = getHideUntilKey(days);
  saveQuests();
  scheduleQuestNotification();
  renderQuests();
}

function unhideQuest(quest) {
  quest.hiddenUntil = "";
  saveQuests();
  scheduleQuestNotification();
  renderQuests();
}

function hideSectionPrompt() {
  const list = quests.filter((q) => q.section === currentSection);
  if (list.length === 0) {
    alert(`There are no quests in "${currentSection}".`);
    return;
  }
  const answer = prompt(`Hide all ${list.length} quests in "${currentSection}" for how many days? (1 to 365)`, "7");
  if (answer === null) return;
  const days = parseHideDays(answer);
  if (days === 0) {
    alert("Please type a whole number from 1 to 365.");
    return;
  }
  const until = getHideUntilKey(days);
  list.forEach((q) => { q.hiddenUntil = until; });
  saveQuests();
  scheduleQuestNotification();
  renderQuests();
  closeManageSections();
}

function unhideSection() {
  const list = quests.filter((q) => q.section === currentSection && q.hiddenUntil);
  if (list.length === 0) {
    alert(`No hidden quests in "${currentSection}".`);
    return;
  }
  if (!confirm(`Unhide ${list.length} quests in "${currentSection}"?`)) return;
  list.forEach((q) => { q.hiddenUntil = ""; });
  saveQuests();
  scheduleQuestNotification();
  renderQuests();
  closeManageSections();
}

const hideSectionBtn = document.getElementById("hideSectionBtn");
const unhideSectionBtn = document.getElementById("unhideSectionBtn");
if (hideSectionBtn) hideSectionBtn.onclick = hideSectionPrompt;
if (unhideSectionBtn) unhideSectionBtn.onclick = unhideSection;

function reviveDueQuests() {
  let changed = false;
  for (const quest of quests) {
    if (quest.adaptive && quest.completed && quest.nextReview <= Date.now()) {
      quest.completed = false;
      quest.status = "active";
      changed = true;
    }
  }
  if (changed) {
    saveQuestsDerived();
    renderQuests();
  }
}
// =====================
// XP REWARD SYSTEM
// =====================

function getQuestXPReward(quest) {
  const rewards = {
    Easy: 10,
    Medium: 25,
    Hard: 50,
    Extreme: 100,
  };

  return rewards[quest.difficulty] || 10;
}

function giveQuestXP(quest) {
  const reward = getQuestXPReward(quest);

  if (typeof addXP === "function") {
    addXP(reward, { name: quest.name, id: quest.createdAt, kind: "quest" });
  }

  const skill =
    typeof findSkillByName === "function"
      ? findSkillByName(skillTree, quest.type)
      : null;

  if (skill && typeof addSkillXP === "function") {
    addSkillXP(skill, reward);
  }
}

// =====================
// NEW QUEST BUTTON
// =====================

if (newQuestBtn && questCreator) {
  newQuestBtn.onclick = () => {
    questCreator.hidden = false;
    newQuestBtn.hidden = true;
    syncSectionPicker(true);
    fillPageLinkPicker("");
    fillAttachPicker("", null);
    showStep(currentStep);
    questInput.focus();
  };
}

// =====================
// SEARCH
// =====================

if (questSearch) {
  questSearch.addEventListener("input", () => {
    searchText = questSearch.value.toLowerCase();
    renderQuests();
  });
}

// =====================================================
// DAILY RESET - Fix for recurring quests
// =====================================================

function runDailyReset() {
  const today = getTodayDateKey();
  const lastReset = localStorage.getItem(questUser + "_lastResetDate");

  // If already reset today, skip
  if (lastReset === today) {
    console.log("✅ Already reset today");
    return;
  }

  console.log("🔄 Running daily reset...");

  // Load fresh quests
  const saved = localStorage.getItem(questUser + "_savedQuests");
  if (!saved) {
    localStorage.setItem(questUser + "_lastResetDate", today);
    return;
  }

  const savedList = JSON.parse(saved);
  let changed = false;

  savedList.forEach((quest) => {
    const completedToday = quest.history && quest.history[today] === true;
    // === DAILY QUESTS ===
    if (quest.recurring === "daily" && !quest.adaptive) {
      // If it was completed yesterday, uncomplete it for today
      if (quest.completed === true && !completedToday) {
        quest.completed = false;
        quest.status = "active";
        changed = true;
        console.log(`🔄 Reset daily quest: ${quest.name}`);
      }
    }

    // === WEEKLY QUESTS ===
    if (quest.recurring === "weekly" && !quest.adaptive) {
      // Check if a week has passed since last reset
      const lastResetDate = parseDateKey(lastReset || today);
      const todayDate = parseDateKey(today);
      const daysDiff = Math.floor(
        (todayDate - lastResetDate) / (1000 * 60 * 60 * 24),
      );

      // Reset if 7+ days have passed or if it's a new week (Monday)
      if (daysDiff >= 7 || todayDate.getDay() === 1) {
        if (quest.completed === true && !completedToday) {
          quest.completed = false;
          quest.status = "active";
          changed = true;
          console.log(`🔄 Reset weekly quest: ${quest.name}`);
        }
      }

      // ALSO check if today is NOT in repeatDays, reset if completed
      if (quest.repeatDays && quest.repeatDays.length > 0 && !completedToday) {
        const dayOfWeek = todayDate.getDay();
        if (!quest.repeatDays.includes(dayOfWeek) && quest.completed === true) {
          // It's not a day this quest runs on, but it's completed - reset it
          quest.completed = false;
          quest.status = "active";
          changed = true;
          console.log(
            `🔄 Reset quest (not on today's schedule): ${quest.name}`,
          );
        }
      }
    }

    // === CUSTOM "EVERY X DAYS" QUESTS ===
    if (quest.recurring === "custom" && !quest.adaptive) {
      if (quest.completed === true && quest.nextDue && quest.nextDue <= today) {
        quest.completed = false;
        quest.status = "active";
        changed = true;
        console.log(`🔄 Custom quest due again: ${quest.name}`);
      }
    }

    // === CANCELLED TODAY RESET (applies to every quest) ===
    // (but keep one cancelled today on another device)
    if (quest.cancelledToday === true && !(quest.mAt && getDateString(new Date(quest.mAt)) === today)) {
      quest.cancelledToday = false;
      changed = true;
      console.log(`🔄 Reset cancelledToday: ${quest.name}`);
    }
  });

  if (changed) {
    localStorage.setItem(questUser + "_savedQuests", JSON.stringify(savedList));
    bumpQuestsStampSoftly();
    console.log("✅ Quests reset for new day");
  }

  // Save today as the last reset date
  localStorage.setItem(questUser + "_lastResetDate", today);
  localStorage.setItem(questUser + "_lastResetDate_modifiedAt", Date.now());
  if (typeof syncPush === "function") {
    syncPush();
  }

  // Reload quests in memory
  loadQuests();
  renderQuests();

  // Update dashboard if it exists
  if (typeof updateDashboard === "function") {
    updateDashboard();
  }
}

// =====================
// QUEST ORDER SYSTEM
// =====================

function updateQuestOrder() {
  const active = quests.filter((q) => !q.completed);
  let changed = false;
  active.forEach((quest, index) => {
    if (quest.order !== index + 1) {
      quest.order = index + 1;
      changed = true;
    }
  });
  if (changed) {
    saveQuestsDerived();
  }
}

// =====================
// MOVE QUEST
// =====================

function moveQuest(quest, direction) {
  const sectionQuests = quests.filter((q) => q.section === quest.section);
  const index = sectionQuests.indexOf(quest);
  const newIndex = index + direction;

  if (newIndex < 0 || newIndex >= sectionQuests.length) {
    return;
  }

  const other = sectionQuests[newIndex];
  const temp = quest.order;
  quest.order = other.order;
  other.order = temp;

  saveQuests();
  renderQuests();
}

// =====================
// IMPROVED SORT OVERRIDE
// =====================

// The time a quest is sorted by: a finished quest that was done late keeps its PLANNED place
function doneOffPlan(doneClock, start, end) {
  const toMin = (t) => { const p = String(t || "").split(":"); return p.length >= 2 ? Number(p[0]) * 60 + Number(p[1]) : NaN; };
  const d = toMin(doneClock), a = toMin(start), b = toMin(end);
  if (isNaN(d)) return false;
  const last = !isNaN(b) ? b : a;
  if (isNaN(last)) return false;
  return d > last + 5 || (!isNaN(a) && d < a - 5);
}

function questSortTime(q) {
  return q.completed && q.movedFrom ? q.movedFrom : q.startTime || "";
}

function sortQuests(list) {
  const difficultyOrder = { Extreme: 4, Hard: 3, Medium: 2, Easy: 1 };

  // Dates and times combined into one number for the Due Date sort
  const dueValue = (q) =>
    new Date((q.dueDate || "9999-12-31") + "T" + (questSortTime(q) || "23:59")).getTime();

  const byPriority = (a, b) =>
    (priorityOrder[b.priority] || 0) - (priorityOrder[a.priority] || 0);

  if (currentSort === "date") {
    return list.sort((a, b) => {
      if (a.completed !== b.completed) {
        return a.completed - b.completed;
      }
      if (dueValue(a) !== dueValue(b)) {
        return dueValue(a) - dueValue(b);
      }
      return byPriority(a, b);
    });
  }

  if (currentSort === "priority") {
    return list.sort((a, b) => {
      if (a.completed !== b.completed) {
        return a.completed - b.completed;
      }
      return byPriority(a, b);
    });
  }

  if (currentSort === "category") {
    return list.sort((a, b) => {
      if (a.completed !== b.completed) {
        return a.completed - b.completed;
      }
      const byType = String(a.type || "").localeCompare(String(b.type || ""));
      if (byType !== 0) return byType;
      return byPriority(a, b);
    });
  }

  if (currentSort === "difficulty") {
    // Hardest first
    return list.sort((a, b) => {
      if (a.completed !== b.completed) {
        return a.completed - b.completed;
      }
      const diff = (difficultyOrder[b.difficulty] || 0) - (difficultyOrder[a.difficulty] || 0);
      if (diff !== 0) return diff;
      return byPriority(a, b);
    });
  }

  if (currentSort === "name") {
    return list.sort((a, b) => {
      return a.name.localeCompare(b.name);
    });
  }

  if (currentSort === "created") {
    // Newest first
    return list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  if (currentSort === "adaptive") {
    // Adaptive quests first, soonest next review at the top. Ready now = top.
    return list.sort((a, b) => {
      if (a.adaptive !== b.adaptive) {
        return a.adaptive ? -1 : 1;
      }
      if (a.adaptive && b.adaptive) {
        const reviewA = a.nextReview || 0;
        const reviewB = b.nextReview || 0;
        if (reviewA !== reviewB) return reviewA - reviewB;
      }
      return a.name.localeCompare(b.name);
    });
  }

  // Default sort
  return list.sort((a, b) => {
    if (a.completed !== b.completed) {
      return a.completed - b.completed;
    }

    if (a.section !== b.section) {
      return sections.indexOf(a.section) - sections.indexOf(b.section);
    }

    if (a.order && b.order && a.order !== b.order) {
      return a.order - b.order;
    }

    const timeA = questSortTime(a) || "99:99";
    const timeB = questSortTime(b) || "99:99";

    if (timeA !== timeB) {
      return timeA.localeCompare(timeB);
    }

    return (priorityOrder[b.priority] || 0) - (priorityOrder[a.priority] || 0);
  });
}

function sortMissionQuests(list) {
  return [...list].sort((a, b) => {
    if (a.completed !== b.completed) {
      return a.completed - b.completed;
    }

    const timeA = questSortTime(a) || "99:99";
    const timeB = questSortTime(b) || "99:99";

    if (timeA !== timeB) {
      return timeA.localeCompare(timeB);
    }

    if ((priorityOrder[b.priority] || 0) !== (priorityOrder[a.priority] || 0)) {
      return (
        (priorityOrder[b.priority] || 0) - (priorityOrder[a.priority] || 0)
      );
    }

    return (a.order || 999) - (b.order || 999);
  });
}

// =====================
// QUEST SYSTEM — PART 5
// DASHBOARD INTEGRATION
// =====================

// =====================
// GET ACTIVE QUESTS
// =====================

function getActiveQuests() {
  return quests.filter((quest) => !quest.completed);
}

// =====================
// TODAY'S QUESTS
// =====================

function getTodaysQuests() {
  // Paused adaptive quests are left out here, so Home (Current Quest, Upcoming,
  // Anytime, Focus list) does not show them. The Quests page does not use this.
  return quests.filter((quest) => isQuestScheduledToday(quest) && !isQuestPausedFromHome(quest));
}

function isQuestScheduledToday(quest) {
  if (quest.recurring === "daily") {
    return true;
  }
  if (quest.recurring === "custom") {
    const todayKey = getTodayDateKey();
    // Completed today: still show it in today's completed list
    if (quest.completed && quest.completedOn === todayKey) return true;
    return !quest.nextDue || quest.nextDue <= todayKey;
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dayOfWeek = today.getDay();

  if (quest.recurring === "weekly") {
    // Check if today is in repeatDays
    if (quest.repeatDays && quest.repeatDays.length > 0) {
      return quest.repeatDays.includes(dayOfWeek);
    }
    // Fallback: use dueDate
    if (quest.dueDate) {
      const qDay = parseDateKey(quest.dueDate).getDay();
      return dayOfWeek === qDay;
    }
    return true;
  }

  if (quest.dueDate) {
    const [year, month, day] = quest.dueDate.split("-").map(Number);
    const due = new Date(year, month - 1, day);
    due.setHours(0, 0, 0, 0);
    return due.getTime() === today.getTime();

  }
  return true;
}

function getCurrentQuest(offset = 0) {
  const todayQuests = getTodaysQuests();

  // The Ongoing quest is always the current quest. The skip count (offset) is ignored,
  // so an old skip can never push it out of the way.
  const ongoing = quests.find((quest) => isQuestOngoing(quest) && !quest.cancelledToday) || null;
  if (ongoing) return ongoing;

  if (todayQuests.length === 0) {
    return null;
  }

  function getStartMinutes(quest) {
    if (!quest.startTime) return 0;
    const [hours, minutes] = quest.startTime.split(":").map(Number);
    return hours * 60 + minutes;
  }

  const eligible = todayQuests.filter((quest) => {
    if (quest.completed) return false;
    if (quest.cancelledToday) return false;
    if (quest.noTime) return false;
    const timeState = getQuestTimeState(quest);
    return timeState === "active" || timeState === "overdue";
  });


  if (eligible.length === 0) {
    return null;
  }

  eligible.sort((a, b) => {
    const timeDifference = getStartMinutes(a) - getStartMinutes(b);
    if (timeDifference !== 0) return timeDifference;

    const priorityDifference =
      (priorityOrder[b.priority] || 0) - (priorityOrder[a.priority] || 0);
    if (priorityDifference !== 0) return priorityDifference;

    return (a.order || 0) - (b.order || 0);
  });

  return eligible[offset % eligible.length] || null;
}

function getBacklogQuests() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return quests.filter((quest) => {
    if (quest.completed) return false;
    if (isQuestHidden(quest)) return false;
    if (!quest.dueDate) return false;

    const [year, month, day] = quest.dueDate.split("-").map(Number);
    const due = new Date(year, month - 1, day);
    due.setHours(0, 0, 0, 0);

    return due < today;
  });
}

function getUpcomingQuests() {
  const todayQuests = getTodaysQuests();
  const upcoming = todayQuests.filter((quest) => {
    if (quest.completed) return false;
    return getQuestTimeState(quest) === "upcoming";
  });

  upcoming.sort((a, b) => {
    const timeA = questSortTime(a) || "99:99";
    const timeB = questSortTime(b) || "99:99";

    if (timeA !== timeB) return timeA.localeCompare(timeB);

    const priorityDifference =
      (priorityOrder[b.priority] || 0) - (priorityOrder[a.priority] || 0);
    if (priorityDifference !== 0) return priorityDifference;

    return (a.order || 0) - (b.order || 0);
  });

  return upcoming;
}

// =====================
// CURRENT MISSION
// =====================

function getCurrentMission() {
  return getCurrentQuest();
}

// =====================
// TODAY PROGRESS
// =====================

function getTodayProgress() {
  const today = getTodaysQuests();
  const completed = today.filter((q) => q.completed).length;

  return {
    total: today.length,
    completed,
    percentage:
      today.length === 0 ? 0 : Math.round((completed / today.length) * 100),
  };
}

function getHighestPriorityToday() {
  const today = getTodaysQuests();
  if (today.length === 0) return null;

  return [...today].sort((a, b) => {
    return (priorityOrder[b.priority] || 0) - (priorityOrder[a.priority] || 0);
  })[0];
}

// =====================
// QUEST MAKING SYSTEM
// =====================

const WIZARD_STEP_NAMES = ["Basics", "Details", "Timing", "Repeat", "Review"];

function showStep(stepNumber) {
  wizardSteps.forEach((step) => {
    step.hidden = Number(step.dataset.step) != stepNumber
  })
  if (stepNumber === 2) {
    syncSectionPicker(false)
  }
  if (stepNumber === 5) {
    updateReviewSummary()
  }
  // Step counter, progress bar and the buttons that make sense on this step
  const order = getWizardStepOrder()
  const position = Math.max(0, order.indexOf(stepNumber)) + 1
  if (wizardStepLabel) wizardStepLabel.textContent = `Step ${position} of ${order.length}`
  if (wizardStepName) wizardStepName.textContent = WIZARD_STEP_NAMES[stepNumber - 1] || ""
  if (wizardBarFill) wizardBarFill.style.width = (position / order.length) * 100 + "%"
  if (wizardBack) wizardBack.hidden = stepNumber === 1
  if (wizardNext) wizardNext.hidden = stepNumber === WIZARD_STEP_NAMES.length
  // Finish only on the last step. When editing, Save is available on every step.
  if (addQuestBtn) addQuestBtn.hidden = !(stepNumber === WIZARD_STEP_NAMES.length || editingQuest !== null)
  // "Shown at once" only makes sense for a quest that has skills attached to it
  if (skillSlotsRow) skillSlotsRow.hidden = isSkillMode() || !editingQuest || getSkillsOf(editingQuest).length === 0
  const body = document.querySelector(".wizard-body")
  if (body) body.scrollTop = 0
}

if (questInput) {
  questInput.addEventListener("input", () => showWizardNameError(""))
}
if (questAttachToElement) {
  questAttachToElement.addEventListener("change", refreshSkillUI)
}
if (questRecurringElement) {
  questRecurringElement.addEventListener("change", () => showRepeatError(""))
}
document.querySelectorAll(".repeat-day").forEach((cb) => cb.addEventListener("change", () => showRepeatError("")))

function showWizardNameError(message) {
  if (!wizardNameError) return
  wizardNameError.textContent = message
  wizardNameError.hidden = !message
}

function showRepeatError(message) {
  if (!repeatError) return
  repeatError.textContent = message
  repeatError.hidden = !message
}

// Returns a message if the name is missing, or ""
function getNameProblem() {
  return questInput.value.trim() ? "" : "Give your quest a name."
}

// A weekly quest needs to know which day(s). With no days it falls back to the due date's weekday.
function getRepeatProblem() {
  if (isSkillMode()) return ""
  if (!questRecurringElement || questRecurringElement.value !== "weekly") return ""
  const anyDay = document.querySelectorAll(".repeat-day:checked").length > 0
  if (anyDay || (questDueDateElement && questDueDateElement.value)) return ""
  return "Pick the day(s) this repeats on (or set a due date on the Timing step to use its weekday)."
}

// Section dropdown in the wizard: pick which section the quest goes in (not just the tab you are on)
function syncSectionPicker(reset) {
  const step2 = document.querySelector('.wizard-step[data-step="2"]');

  if (!step2) return;

  let select = document.getElementById("questSectionPicker");

  if (!select) {
    const label = document.createElement("label");

    label.htmlFor = "questSectionPicker";
    label.textContent = "Section:";

    select = document.createElement("select");
    select.id = "questSectionPicker";

    step2.appendChild(label);
    step2.appendChild(select);
  }

  const want = reset ? currentSection : select.value || currentSection;
  const names = Array.isArray(sections) ? [...sections] : [];

  if (want && !names.includes(want)) names.push(want);

  select.innerHTML = "";

  names.forEach((name) => {
    const opt = document.createElement("option");

    opt.value = name;
    opt.textContent = name;

    select.appendChild(opt);
  });

  select.value = want;
}

function closeWizard() {
  questCreator.hidden = true;
  newQuestBtn.hidden = false
  currentStep = 1
  showStep(currentStep)
}
showStep(currentStep)

if (wizardBack && wizardNext && wizardCancel) {
  wizardBack.addEventListener("click", () => {
    if (currentStep > 1) {
      currentStep = stepAfter(currentStep, -1)
      showStep(currentStep)
    }
  })
  wizardNext.addEventListener("click", () => {
    if (currentStep === 1) {
      const nameProblem = getNameProblem()
      if (nameProblem) {
        showWizardNameError(nameProblem)
        questInput.focus()
        return
      }
      showWizardNameError("")
    }
    if (currentStep === 4) {
      const repeatProblem = getRepeatProblem()
      if (repeatProblem) {
        showRepeatError(repeatProblem)
        return
      }
      showRepeatError("")
    }
    if (currentStep === 3) {
      const chainProblem = getChainProblem();
      if (chainProblem) {
        showChainError(chainProblem);
        return;
      }
      showChainError("");
      const problem = getMustDoProblem();
      if (problem) {
        showMustDoError(problem);
        return;
      }
      showMustDoError("");
    }
    if (currentStep < 5) {
      currentStep = stepAfter(currentStep, 1)
      showStep(currentStep)
    }
  })

  wizardCancel.addEventListener("click", () => {
    resetQuestForm()
    closeWizard()
  })
}

function getTimingSummary() {
  if (isChainedMode()) {
    const v = readChainForm();
    const anchor = quests.find((q) => q.createdAt === v.anchorId);
    const p = getChainPreview();
    const rule = v.mode === "before"
      ? `comes ${v.gap} min before ${anchor ? escapeQuestText(anchor.name) : "?"} starts`
      : `comes ${v.gap} min after ${anchor ? escapeQuestText(anchor.name) : "?"} ends`;
    return p
      ? `Follows: ${rule} (now ${formatTime(minutesToClock(p.startMin))}${p.endMin !== null ? " - " + formatTime(minutesToClock(p.endMin)) : ""})`
      : `Follows: ${rule}`;
  }
  if (noTimeBox && noTimeBox.checked) return "Anytime (no set time)";
  if (!questStartTimeElement.value && !questEndTimeElement.value) return "No set time";
  if (questStartTimeElement.value && !questEndTimeElement.value) return `From ${formatTime(questStartTimeElement.value)}`;
  return `${formatTime(questStartTimeElement.value)} - ${formatTime(questEndTimeElement.value)}`;
}

function updateReviewSummary() {
  const rows = []
  const add = (label, value) => rows.push(`<div class="review-row"><span class="review-label">${label}</span><span class="review-value">${value}</span></div>`)
  const sectionPicker = document.getElementById("questSectionPicker")
  const recurring = questRecurringElement.value
  let repeatText = "Does not repeat"
  if (recurring === "daily") repeatText = "Every day"
  else if (recurring === "custom") repeatText = "Every " + (questRepeatEveryElement ? escapeQuestText(questRepeatEveryElement.value) : "?") + " days"
  else if (recurring === "weekly") {
    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
    const days = [...document.querySelectorAll(".repeat-day:checked")].map((cb) => dayNames[Number(cb.value)])
    repeatText = days.length ? "Weekly on " + days.join(", ") : "Weekly (on the due date's weekday)"
  }
  const flags = []
  if (readHabitTarget() > 0) flags.push(`🌱 Habit: ${readHabitTarget()} days in a row`)
  else if (questStreakEnabledElement.checked) flags.push("🔥 Streak")
  if (questAdaptiveElement && questAdaptiveElement.checked) flags.push("🧠 Adaptive")
  if (questRemindInQuietElement && questRemindInQuietElement.checked) flags.push("🔔 Reminds in quiet hours")

  add("Name", escapeQuestText(questInput.value.trim()))
  if (questNotesElement.value.trim()) add("Notes", escapeQuestText(questNotesElement.value.trim()))
  const link = readPageLinkFromForm(null)
  if (link) add("Library page", "📖 " + escapeQuestText(getPageLinkLabel(link)))
  add("Category", escapeQuestText(questCategoryElement.value))
  if (sectionPicker && sectionPicker.value) add("Section", escapeQuestText(sectionPicker.value))
  add("Difficulty / Priority", escapeQuestText(questDifficultyElement.value) + " / " + escapeQuestText(questPriority.value))
  if (isSkillMode()) {
    const parent = quests.find((q) => String(q.createdAt) === String(questAttachToElement.value))
    add("Attached to", "🎯 " + (parent ? escapeQuestText(parent.name) : "?"))
    const skillFlags = []
    if (skillPinnedElement && skillPinnedElement.checked) skillFlags.push("📌 Pinned")
    skillFlags.push(skillAdaptiveElement && skillAdaptiveElement.checked ? "🧠 Adaptive" : "Shows every day")
    add("Skill", skillFlags.join(" · "))
    reviewSummary.innerHTML = rows.join("")
    return
  }
  add("When", getTimingSummary())
  add("Due date", questDueDateElement.value ? escapeQuestText(formatDate(questDueDateElement.value)) : "None")
  add("Repeats", repeatText)
  if (flags.length) add("Options", flags.join(" · "))
  if (questMustDoElement && questMustDoElement.checked) add("Must do", "⚠️ First action: " + escapeQuestText(questFirstActionElement.value.trim()))
  if (questMustDoElement && questMustDoElement.checked && questWhyElement && questWhyElement.value.trim()) add("Why", escapeQuestText(questWhyElement.value.trim()).replace(/\n/g, "<br>"))
  reviewSummary.innerHTML = rows.join("")
}


// =====================
// AI READY DATA HELPERS
// =====================

function getQuestData() {
  return quests.map((quest) => {
    return {
      id: quest.createdAt,
      name: quest.name,
      type: quest.type,
      difficulty: quest.difficulty,
      priority: quest.priority,
      section: quest.section,
      recurring: quest.recurring,
      repeatDays: quest.repeatDays || [],
      completed: quest.completed,
      dueDate: quest.dueDate,
      startTime: quest.startTime,
      endTime: quest.endTime,
    };
  });
}

function getQuestsByType(type) {
  return quests.filter((quest) => quest.type === type);
}

function getQuestsBySection(section) {
  return quests.filter((quest) => quest.section === section);
}

// =====================
// QUEST EXPORT SYSTEM
// =====================

function exportQuestData() {
  return JSON.stringify({ quests, sections }, null, 2);
}

// =====================
// DEBUG TOOLS
// =====================

function questDebug() {
  console.log("QUEST DATA");
  console.table(quests);
  console.log("SECTIONS");
  console.log(sections);
  console.log("STATS");
  console.log(getQuestStats());
}

// =====================================================
// 
// =====================================================

function getEarliestQuestReview() {
  let earliest = null
  quests.forEach((quest) => {
    if (quest.adaptive && quest.nextReview > Date.now()) {
      // A hidden quest is ready on the morning it comes back, not before
      let readyAt = quest.nextReview
      if (isQuestHidden(quest)) {
        const resume = parseDateKey(quest.hiddenUntil)
        resume.setHours(9, 0, 0, 0)
        readyAt = Math.max(readyAt, resume.getTime())
      }
      if (earliest === null || readyAt < earliest) {
        earliest = readyAt
      }
    }
  })
  return earliest
}

async function scheduleQuestNotification() {
  const earliest = getEarliestQuestReview()
  if (!LocalNotifications || !LocalNotifications.cancel) {
    return
  }
  if (earliest === null) {
    return
  }


  // While adaptive quests are paused, wait until the morning they come back
  let notifyAt = earliest
  if (isAdaptivePaused()) {
    const resume = parseDateKey(getAdaptivePausedUntil())
    resume.setHours(9, 0, 0, 0)
    notifyAt = Math.max(earliest, resume.getTime())
  }

  await LocalNotifications.cancel({ notifications: [{ id: 2 }] })
  await LocalNotifications.schedule({
    notifications: [
      {
        title: "Quest",
        body: "An adaptive quest is ready!",
        id: 2,
        schedule: { at: new Date(notifyAt) }
      }
    ]
  });
}

// =====================================================
// QUEST REMINDERS
// Start reminder, re-sends if not done, action buttons, snooze, quiet hours
// IDs: 1 = Codex, 2 = adaptive quest ready, 90001 = Focus Timer,
//      90100-90199 = Anytime summaries, 100000+ = quest reminders
// =====================================================

const REMINDER_ID_BASE = 100000;
const SUMMARY_ID_BASE = 90100; // Anytime summaries: base + dayOffset * 10 + which one (0, 1, 2)
const DEFAULT_ANYTIME_TIMES = ["12:00", "17:00", "21:00"];
const REMINDER_ACTION_TYPE = "QUEST_ACTIONS";
const REMINDER_DAYS_AHEAD = 1; // today + tomorrow
const REMINDER_SLOT_TEXT = {
  0: "Time to start this quest.",
  1: "Still not done. Want to start it now?",
  2: "Last reminder: this quest is still not done.",
  3: "Snooze is over. Time to start.",
};

const defaultNotifSettings = {
  enabled: true,
  resendEnabled: true,
  resendFirstMinutes: 15,
  resendSecondMinutes: 30,
  snoozeMinutes: 10,
  quietEnabled: true,
  quietStart: "23:00",
  quietEnd: "07:00",
  anytimeEnabled: true,
  anytimeTimes: ["12:00", "17:00", "21:00"],
};

let reminderListenerAdded = false;
let reminderBusy = false;
let reminderQueued = false;
let reminderTimer = null;

function getNotifSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(questUser + "_notifSettings"));
    return { ...defaultNotifSettings, ...(saved || {}) };
  } catch (e) {
    return { ...defaultNotifSettings };
  }
}

function readReminderMap(suffix) {
  try {
    return JSON.parse(localStorage.getItem(questUser + suffix)) || {};
  } catch (e) {
    return {};
  }
}

function writeReminderMap(suffix, map) {
  localStorage.setItem(questUser + suffix, JSON.stringify(map));
}

function timeToMinutes(timeStr) {
  const [h, m] = timeStr.split(":").map(Number);
  return h * 60 + m;
}

function isInQuietHours(date, settings) {
  if (!settings.quietEnabled) return false;
  const mins = date.getHours() * 60 + date.getMinutes();
  const start = timeToMinutes(settings.quietStart);
  const end = timeToMinutes(settings.quietEnd);
  if (start === end) return false;
  if (start < end) return mins >= start && mins < end;
  return mins >= start || mins < end; // wraps past midnight
}

// Each quest gets its own block of notification IDs: 4 slots per day
// slot 0 = start, 1 = first re-send, 2 = second re-send, 3 = snooze
function getReminderId(quest, dayOffset, slot) {
  const seed = Math.abs(Number(quest.createdAt) || 0) % 50000;
  return REMINDER_ID_BASE + seed * 40 + dayOffset * 4 + slot;
}

function questRunsOnDate(quest, date, dayOffset) {
  if (quest.recurring === "daily") return true;

  if (quest.recurring === "custom") {
    return !quest.nextDue || quest.nextDue <= getDateString(date);
  }

  if (quest.recurring === "weekly") {
    if (quest.repeatDays && quest.repeatDays.length > 0) {
      return quest.repeatDays.includes(date.getDay());
    }
    if (quest.dueDate) {
      return parseDateKey(quest.dueDate).getDay() === date.getDay();
    }
    return true;
  }

  // One-time quest: on its due date, or today if it has no due date
  if (quest.dueDate) return quest.dueDate === getDateString(date);
  return dayOffset === 0;
}

function buildQuestReminders(now, settings) {
  const todayKey = getTodayDateKey();
  const skips = readReminderMap("_reminderSkips");
  const snoozes = readReminderMap("_reminderSnoozes");

  // Forget old skips and finished snoozes
  Object.keys(skips).forEach((id) => {
    if (skips[id] !== todayKey) delete skips[id];
  });
  Object.keys(snoozes).forEach((id) => {
    if (snoozes[id] <= now.getTime()) delete snoozes[id];
  });
  writeReminderMap("_reminderSkips", skips);
  writeReminderMap("_reminderSnoozes", snoozes);

  const list = [];

  for (const quest of quests) {
    if (isSkill(quest) || quest.adaptive || quest.isPrayer || quest.noTime || !quest.startTime) continue;

    if (isQuestOngoing(quest)) continue; // ongoing: he is doing it right now, no reminders

    for (let dayOffset = 0; dayOffset <= REMINDER_DAYS_AHEAD; dayOffset++) {
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset);
      if (!questRunsOnDate(quest, date, dayOffset)) continue;
      if (isQuestHidden(quest, getDateString(date))) continue; // hidden on that day: no reminders

      if (dayOffset === 0) {
        if (quest.completed || quest.cancelledToday) continue;
        if (skips[quest.createdAt] === todayKey) continue;
      } else {
        // Tomorrow: daily/weekly quests reset overnight, one-time quests don't
        const repeats = quest.recurring === "daily" || quest.recurring === "weekly" || quest.recurring === "custom";
        if (!repeats && quest.completed) continue;
      }

      const makeNotification = (slot, at) => ({
        id: getReminderId(quest, dayOffset, slot),
        title: quest.name,
        body: REMINDER_SLOT_TEXT[slot],
        schedule: { at, allowWhileIdle: true },
        actionTypeId: REMINDER_ACTION_TYPE,
        extra: { questId: quest.createdAt },
      });

      // Snoozed today: only the snooze reminder, nothing else
      if (dayOffset === 0 && snoozes[quest.createdAt]) {
        // A snooze is something you asked for, so quiet hours don't block it
        list.push(makeNotification(3, new Date(snoozes[quest.createdAt])));
        continue;
      }

      const [hh, mm] = quest.startTime.split(":").map(Number);
      const start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hh, mm, 0);
      const slots = [{ slot: 0, at: start }];

      if (settings.resendEnabled) {
        const first = new Date(start.getTime() + settings.resendFirstMinutes * 60000);
        const second = new Date(first.getTime() + settings.resendSecondMinutes * 60000);
        slots.push({ slot: 1, at: first }, { slot: 2, at: second });
      }

      for (const s of slots) {
        // Quiet hours: the start reminder always fires on time.
        // Re-sends are muted during quiet hours, unless the quest is marked
        // "remind me even during quiet hours".
        if (s.slot !== 0 && !quest.remindInQuiet && isInQuietHours(s.at, settings)) continue;
        if (s.at.getTime() <= now.getTime() + 5000) continue;
        list.push(makeNotification(s.slot, s.at));
      }
    }
  }

  return list;
}

// =====================================================
// ANYTIME SUMMARY
// A reminder with the Anytime quests that are still open. It is only planned when
// there is at least one (Android cannot check at the moment the notification is
// due, so this is re-planned every time a quest changes or the app opens).
// =====================================================

function isSummaryId(id) {
  return Number(id) >= SUMMARY_ID_BASE && Number(id) < SUMMARY_ID_BASE + 100;
}

function getAnytimeTimes(settings) {
  const times = settings.anytimeTimes;
  const valid =
    Array.isArray(times) &&
    times.length === 3 &&
    times.every((t) => typeof t === "string" && /^\d{2}:\d{2}$/.test(t));
  return valid ? times : DEFAULT_ANYTIME_TIMES;
}

function openAnytimeQuestsOn(date, dayOffset) {
  return quests.filter((quest) => {
    if (isSkill(quest) || !quest.noTime || quest.adaptive || quest.isPrayer) return false;
    if (!questRunsOnDate(quest, date, dayOffset)) return false;
    if (isQuestHidden(quest, getDateString(date))) return false;
    if (dayOffset === 0) return !quest.completed && !quest.cancelledToday;
    // Tomorrow: repeating quests reset overnight, one-time quests don't
    const repeats = quest.recurring === "daily" || quest.recurring === "weekly" || quest.recurring === "custom";
    return repeats || !quest.completed;
  });
}

function buildAnytimeSummaries(now, settings) {
  const list = [];
  if (!settings.anytimeEnabled) return list;

  const times = getAnytimeTimes(settings);

  for (let dayOffset = 0; dayOffset <= REMINDER_DAYS_AHEAD; dayOffset++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset);
    const open = openAnytimeQuestsOn(date, dayOffset);
    if (open.length === 0) continue;

    const names = open.slice(0, 3).map((q) => q.name).join(", ");
    const more = open.length > 3 ? ` +${open.length - 3} more` : "";
    const title = `⚪ ${open.length} Anytime quest${open.length === 1 ? "" : "s"} open`;

    times.forEach((time, index) => {
      const [hh, mm] = time.split(":").map(Number);
      const at = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hh, mm, 0);
      if (at.getTime() <= now.getTime() + 5000) return;
      if (isInQuietHours(at, settings)) return;
      list.push({
        id: SUMMARY_ID_BASE + dayOffset * 10 + index,
        title,
        body: names + more,
        schedule: { at, allowWhileIdle: true },
      });
    });
  }

  return list;
}

function requestReminderReschedule() {
  clearTimeout(reminderTimer);
  reminderTimer = setTimeout(rescheduleQuestReminders, 1000);
  // Must do alarms are set by mustdo-alert.js (only loaded on some pages)
  if (typeof scheduleMustDoAlarms === "function") scheduleMustDoAlarms();
}

async function rescheduleQuestReminders() {
  if (!LocalNotifications || !LocalNotifications.schedule) return;
  if (reminderBusy) {
    reminderQueued = true;
    return;
  }
  reminderBusy = true;

  try {
    const settings = getNotifSettings();

    const permission = await LocalNotifications.checkPermissions();
    if (permission.display !== "granted") {
      const asked = await LocalNotifications.requestPermissions();
      if (asked.display !== "granted") return;
    }

    // Clear all quest reminders and Anytime summaries (leaves Codex id 1, adaptive id 2 and the Focus Timer alone)
    const pending = await LocalNotifications.getPending();
    const ours = pending.notifications
      .filter((n) => n.id >= REMINDER_ID_BASE || isSummaryId(n.id))
      .map((n) => ({ id: n.id }));
    if (ours.length > 0) {
      await LocalNotifications.cancel({ notifications: ours });
    }

    if (!settings.enabled) return;

    const now = new Date();
    const notifications = [
      ...buildQuestReminders(now, settings),
      ...buildAnytimeSummaries(now, settings),
    ];
    if (notifications.length > 0) {
      await LocalNotifications.schedule({ notifications });
    }
  } catch (err) {
    console.error("Reminder scheduling failed:", err);
  } finally {
    reminderBusy = false;
    if (reminderQueued) {
      reminderQueued = false;
      requestReminderReschedule();
    }
  }
}

function snoozeQuestReminder(quest) {
  const settings = getNotifSettings();
  const snoozes = readReminderMap("_reminderSnoozes");
  snoozes[quest.createdAt] = Date.now() + settings.snoozeMinutes * 60000;
  writeReminderMap("_reminderSnoozes", snoozes);
  rescheduleQuestReminders();
}

function handleReminderAction(event) {
  const extra = event.notification && event.notification.extra;
  if (!extra || extra.questId === undefined) return;

  const quest = quests.find((q) => String(q.createdAt) === String(extra.questId));
  if (!quest) return;

  if (event.actionId === "complete") {
    completeQuest(quest);
  } else if (event.actionId === "snooze") {
    snoozeQuestReminder(quest);
  } else if (event.actionId === "skip") {
    skipQuest(quest);
  }
}

async function setupQuestReminders() {
  if (reminderListenerAdded) return;
  if (!LocalNotifications || !LocalNotifications.addListener) return;
  reminderListenerAdded = true;

  try {
    await LocalNotifications.registerActionTypes({
      types: [
        {
          id: REMINDER_ACTION_TYPE,
          actions: [
            { id: "complete", title: "Complete" },
            { id: "snooze", title: "Snooze 10 min" },
            { id: "skip", title: "Skip" },
          ],
        },
      ],
    });
    LocalNotifications.addListener("localNotificationActionPerformed", handleReminderAction);
  } catch (err) {
    console.error("Reminder action setup failed:", err);
  }
}

// =====================================================
// INITIALIZATION
// =====================================================

// "For: Skill → Step" line at the top of the wizard when the quest is being made for a Roadmap step
function updateStepLinkBanner() {
  const box = document.querySelector(".wizardBox");

  if (!box) return;

  let banner = document.getElementById("stepLinkBanner");

  if (!pendingStepLink) {
    if (banner) banner.hidden = true;
    return;
  }

  if (!banner) {
    banner = document.createElement("div");
    banner.id = "stepLinkBanner";
    banner.className = "wizard-banner";

    const body = box.querySelector(".wizard-body");

    if (body) box.insertBefore(banner, body);
    else box.appendChild(banner);
  }

  banner.hidden = false;
  banner.textContent = "🗺 For: " + getStepLinkLabel({ stepLink: pendingStepLink });
}

// Roadmap "+ Quest" opens quests.html?stepSkill=<skillId>&stepId=<stepId>: open the wizard linked to that step
function openWizardForStepLink() {
  let params;

  try {
    params = new URLSearchParams(window.location.search);
  } catch (e) {
    return;
  }

  const skillId = params.get("stepSkill");
  const stepId = params.get("stepId");

  if (!skillId || !stepId || !questCreator || !newQuestBtn) return;

  try {
    window.history.replaceState(null, "", window.location.pathname);
  } catch (e) {}

  let skill = null;

  try {
    skill = findSkillById(skillTree, skillId);
  } catch (e) {}

  const step = skill && (skill.steps || []).find((s) => s.id === stepId);

  if (!step) return;

  pendingStepLink = { skillId: skill.id, stepId: step.id, skillName: skill.name, stepTitle: step.title };

  questCreator.hidden = false;
  newQuestBtn.hidden = true;
  syncSectionPicker(true);
  fillPageLinkPicker("");
  showStep(1);

  updateStepLinkBanner();
}

// Calendar "Edit" opens quests.html?edit=<createdAt>: open the maker with that quest
function openWizardForEdit() {
  let id = null;

  try {
    id = new URLSearchParams(window.location.search).get("edit");
  } catch (e) {}

  if (!id || !questCreator || !newQuestBtn) return;

  try {
    window.history.replaceState(null, "", window.location.pathname);
  } catch (e) {}

  const quest = quests.find((q) => String(q.createdAt) === id);
  if (quest) startEditingQuest(quest);
}

// Library "+ Quest" opens quests.html?libPage=<pageId>: open the maker linked to that page
function openWizardForPageLink() {
  let params;

  try {
    params = new URLSearchParams(window.location.search);
  } catch (e) {
    return;
  }

  const pageId = params.get("libPage");

  if (!pageId || !questCreator || !newQuestBtn) return;

  try {
    window.history.replaceState(null, "", window.location.pathname);
  } catch (e) {}

  libraryPagesCache.at = 0;
  const page = readLibraryPages().find((p) => p.id === pageId);

  if (!page) return; // the page is gone: just stay on the Quests page

  questCreator.hidden = false;
  newQuestBtn.hidden = true;
  syncSectionPicker(true);
  fillPageLinkPicker(pageId, page.title);
  showStep(1);
}

function initializeQuestSystem() {
  console.log("🔧 Initializing quest system...");

  // PHASE 1 — instant local-first display, no writes, no pushes
  loadSections();
  loadCategories();
  loadQuests();
  renderSections();
  renderCategories();
  renderQuests();


  // PHASE 2 — reconcile with the cloud BEFORE doing anything that
  // could resave/push. Waiting for the pull first means this device
  // never pushes a stale pre-sync copy that could resurrect a
  // deletion made on another device.
  function runPhase2() {
    migrateQuests();
    reviveDueQuests();
    runDailyReset();
    loadQuests();
    resolveChainedQuests();
    updatePrayerQuests();
    updateQuestOrder();
    renderSections();
    renderCategories();
    renderQuests();
    setupQuestReminders();
    requestReminderReschedule();
    scheduleQuestNotification();
    openWizardForStepLink();
    openWizardForPageLink();
    openWizardForEdit();
    console.log("✅ Quest system fully reconciled. quests.length =", quests.length);
  }

  whenSyncReady(runPhase2);

  // Check for new day every minute
  setInterval(() => {
    reviveDueQuests();
    if (isNewDay()) {
      console.log("🔄 New day detected! Running reset...");
      runDailyReset();
      loadQuests();
      resolveChainedQuests();
      renderQuests();
    }
  }, 60000);

  // Update countdowns every second
  setInterval(() => {
    document.querySelectorAll(".countdown").forEach((el) => {
      el.textContent = formatTimeLeft(Number(el.dataset.nextReview));
    });
  }, 1000);
}

document.addEventListener("dataPulled", (e) => {
  const changed = (e.detail && e.detail.changed) || [];
  const sectionsChanged =
    changed.includes("sections") || changed.includes("questSections");
  if (!changed.includes("quests") && !sectionsChanged) return;
  if (sectionsChanged) {
    loadSections();
    renderSections();
  }
  loadQuests();
  resolveChainedQuests();
  renderQuests();
  requestReminderReschedule();
});

initializeQuestSystem();