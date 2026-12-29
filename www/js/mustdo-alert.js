// =====================================================
// MUST DO ALERT SCREEN
// A full-screen screen that shows when a Must do quest is due.
// Buttons: Start now, Snooze (5 minutes, 3 times per quest per day). No Skip.
// 5 minutes after Start now it asks "Still doing it?" (No or no answer = alert again).
// Needs quests.js to be loaded first (uses quests, saveQuests, getNotifSettings...).
// =====================================================

const MUSTDO_SNOOZE_MINUTES = 5;
const MUSTDO_MAX_SNOOZES = 3;
const MUSTDO_CHECKIN_MINUTES = 5;
const MUSTDO_DEFAULT_GRACE_MINUTES = 15; // wait this long after quiet hours end
const MUSTDO_TICK_MS = 5000;

const MUSTDO_WALK_MINUTES = 3; // quiet time to walk to the code after tapping Scan

let mustDoScanning = false; // the scanner is open on top of the alert
let mustDoOverlay = null;
let mustDoShownId = null; // createdAt of the quest on screen
let mustDoShownMode = null; // "alert" or "checkin"

// ---- state (one small record per quest, reset every new day) ----

function mustDoNow() {
  return new Date();
}

function readMustDoState() {
  const map = readReminderMap("_mustDoState");
  const today = getTodayDateKey();
  Object.keys(map).forEach((id) => {
    if (map[id].date !== today) delete map[id];
  });
  return map;
}

function getMustDoRecord(map, quest) {
  if (!map[quest.createdAt]) {
    map[quest.createdAt] = {
      date: getTodayDateKey(),
      snoozes: 0,
      snoozedUntil: 0,
      startedAt: 0,
      checkAt: 0,
      okUntil: 0,
    };
  }
  return map[quest.createdAt];
}

function writeMustDoState(map) {
  writeReminderMap("_mustDoState", map);
}

// ---- when is a quest allowed to alert? ----

// An Anytime Must do quest has no time of its own. It rings at the Anytime times from the settings
// (12:00, 17:00 and 21:00 unless he changed them) and stays due until the end of the day.
// On the day it was created it only uses the times that come after it was made.
function mustDoAnytimeSlots(quest, day) {
  const settings = getNotifSettings();
  const made = Number(quest.createdAt);
  return getAnytimeTimes(settings)
    .map((t) => {
      const [hh, mm] = t.split(":").map(Number);
      return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hh, mm, 0);
    })
    .sort((a, b) => a - b)
    .filter((d) => !(Number.isFinite(made) && getDateString(new Date(made)) === getDateString(day) && d.getTime() < made));
}

// Can this Must do quest ring? (a start time, with or without an end time, or the Anytime box)
function mustDoHasWindow(q) {
  if (!q.mustDo || q.adaptive) return false;
  return q.noTime ? true : !!q.startTime; // no end time = due until the end of the day
}

function mustDoStartDate(quest, now) {
  if (quest.noTime) {
    const slots = mustDoAnytimeSlots(quest, now);
    // No Anytime time left today (made after the last one): not due today
    return slots.length ? slots[0] : new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0);
  }
  const [hh, mm] = quest.startTime.split(":").map(Number);
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0);
}

function mustDoEndDate(quest, now) {
  if (quest.noTime || !quest.endTime) {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 0);
  }
  const [hh, mm] = quest.endTime.split(":").map(Number);
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0);
}

// Quiet hours, plus a grace period after they end (so wake alarms can ring first)
function mustDoIsQuietNow(now, settings) {
  if (isInQuietHours(now, settings)) return true;
  const grace = Number.isFinite(Number(settings.mustDoGraceMinutes))
    ? Number(settings.mustDoGraceMinutes)
    : MUSTDO_DEFAULT_GRACE_MINUTES;
  if (grace <= 0) return false;
  return isInQuietHours(new Date(now.getTime() - grace * 60000), settings);
}

// Decide what to show right now: { quest, mode } or null
function pickMustDoToShow(now) {
  const settings = getNotifSettings();
  if (!settings.enabled) return null;
  const quiet = mustDoIsQuietNow(now, settings);

  const skips = readReminderMap("_reminderSkips");
  const todayKey = getTodayDateKey();
  const map = readMustDoState();
  const nowMs = now.getTime();

  const due = quests
    .filter((q) => mustDoHasWindow(q))
    .filter((q) => !q.completed && !q.cancelledToday && skips[q.createdAt] !== todayKey)
    .filter((q) => !quiet || q.remindInQuiet) // quiet hours only let through quests set to "remind in quiet hours"
    .filter((q) => !isQuestHidden(q)) // hidden quests never alert until their hide date passes
    .filter((q) => questRunsOnDate(q, now, 0))
    .filter((q) => mustDoStartDate(q, now).getTime() <= nowMs)
    .sort((a, b) => mustDoStartDate(a, now) - mustDoStartDate(b, now));

  for (const quest of due) {
    const rec = map[quest.createdAt];
    if (rec) {
      if (rec.snoozedUntil > nowMs) continue; // snoozed
      if (mustDoNeedsProof(quest)) return { quest, mode: "alert" }; // only scanning ends this one
      if (rec.okUntil > nowMs) continue; // said "Yes, still doing it"
      if (rec.startedAt && rec.checkAt > nowMs) continue; // waiting for the 5-minute check
      if (rec.startedAt && rec.checkAt <= nowMs) return { quest, mode: "checkin" };
    }
    return { quest, mode: "alert" };
  }
  return null;
}

// The "get out of bed" quest of the Sleep rhythm, when a code to scan is set up
function mustDoNeedsProof(quest) {
  return typeof window.sleepRhythmNeedsProof === "function" && window.sleepRhythmNeedsProof(quest);
}

// ---- the screen ----

function ensureMustDoOverlay() {
  if (mustDoOverlay) return mustDoOverlay;

  const style = document.createElement("style");
  style.textContent = `
    #mustDoOverlay { position: fixed; inset: 0; z-index: 20000; display: flex; align-items: center;
      justify-content: center; padding: 24px; box-sizing: border-box; color: #fff; text-align: center;
      font-family: Inter, system-ui, sans-serif;
      background: linear-gradient(180deg, #1a2340 0%, #0a0e1a 100%); }
    #mustDoOverlay[hidden] { display: none; }
    #mustDoOverlay .md-box { width: 100%; max-width: 420px; display: flex; flex-direction: column; gap: 14px; }
    #mustDoOverlay .md-tag { color: #f59e0b; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; font-size: 0.85rem; }
    #mustDoOverlay .md-name { font-size: 2rem; font-weight: 800; line-height: 1.15; overflow-wrap: anywhere; }
    #mustDoOverlay .md-time { color: #9ca3af; }
    #mustDoOverlay .md-label { color: #9ca3af; font-size: 0.85rem; margin-top: 8px; }
    #mustDoOverlay .md-action { font-size: 1.25rem; padding: 12px 14px; border-radius: 10px;
      background: rgba(245,158,11,0.12); border-left: 3px solid #f59e0b; overflow-wrap: anywhere; }
    #mustDoOverlay .md-why { font-size: 1.6rem; font-weight: 800; line-height: 1.25; padding: 14px 0; color: #fde68a;
      overflow-wrap: anywhere; max-height: 40vh; overflow-y: auto; }
    #mustDoOverlay .md-why span { display: block; margin-bottom: 4px; color: #9ca3af; font-size: 0.85rem; font-weight: 400; }
    #mustDoOverlay button { font: inherit; font-weight: 700; font-size: 1.1rem; border: 0; border-radius: 12px;
      padding: 16px; cursor: pointer; color: #fff; }
    #mustDoOverlay .md-start { background: #16a34a; }
    #mustDoOverlay .md-snooze { background: transparent; border: 1px solid #4b5563; color: #d1d5db; font-weight: 600; }
    #mustDoOverlay .md-no { background: transparent; border: 1px solid #4b5563; color: #d1d5db; }
    #mustDoOverlay .md-note { color: #9ca3af; font-size: 0.85rem; }
  `;
  document.head.appendChild(style);

  mustDoOverlay = document.createElement("div");
  mustDoOverlay.id = "mustDoOverlay";
  mustDoOverlay.hidden = true;
  mustDoOverlay.setAttribute("role", "alertdialog");
  mustDoOverlay.setAttribute("aria-modal", "true");
  document.body.appendChild(mustDoOverlay);

  mustDoOverlay.addEventListener("click", (event) => {
    const action = event.target && event.target.dataset ? event.target.dataset.action : "";
    if (action) handleMustDoAction(action);
  });

  return mustDoOverlay;
}

// The reason to show today: one line of quest.why, a different one each day
function mustDoWhyToday(quest, now) {
  const lines = String(quest.why || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return "";
  const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
  return lines[day % lines.length];
}

function showMustDoScreen(quest, mode) {
  const overlay = ensureMustDoOverlay();
  const map = readMustDoState();
  const rec = map[quest.createdAt] || { snoozes: 0 };
  const left = MUSTDO_MAX_SNOOZES - rec.snoozes;
  const time = quest.noTime ? "Anytime" : quest.endTime ? `${quest.startTime} – ${quest.endTime}` : `From ${quest.startTime}`;
  const action = quest.firstAction ? escapeQuestText(quest.firstAction) : "";
  const why = escapeQuestText(mustDoWhyToday(quest, mustDoNow()));
  const whyBox = why ? `<div class="md-why"><span>Why</span>${why}</div>` : "";

  if (mode === "checkin") {
    overlay.innerHTML = `
      <div class="md-box">
        <div class="md-tag">⚠️ Check-in</div>
        <div class="md-name">Still doing it?</div>
        <div class="md-time">${escapeQuestText(quest.name)}</div>
        ${whyBox}
        <button class="md-start" data-action="yes">Yes, I'm doing it</button>
        <button class="md-no" data-action="no">No, not yet</button>
        <div class="md-note">It's the honest answer that counts.</div>
      </div>`;
  } else {
    const snoozeButton =
      left > 0
        ? `<button class="md-snooze" data-action="snooze">Snooze ${MUSTDO_SNOOZE_MINUTES} min (${left} left)</button>`
        : `<div class="md-note">No snoozes left. Just start.</div>`;
    const startButton = mustDoNeedsProof(quest)
      ? `<button class="md-start" data-action="scan">Scan the code</button>
        <div class="md-note">Quiet for ${MUSTDO_WALK_MINUTES} minutes while you walk to it. It rings again until you scan it.</div>`
      : `<button class="md-start" data-action="start">Start now</button>`;
    overlay.innerHTML = `
      <div class="md-box">
        <div class="md-tag">⚠️ Must do</div>
        <div class="md-name">${escapeQuestText(quest.name)}</div>
        <div class="md-time">${time}</div>
        ${whyBox}
        ${action ? `<div class="md-label">Your first small action</div><div class="md-action">${action}</div>` : ""}
        ${startButton}
        ${snoozeButton}
      </div>`;
  }

  overlay.hidden = false;
  document.body.style.overflow = "hidden";
  mustDoShownId = quest.createdAt;
  mustDoShownMode = mode;
  setTimeout(tellPhoneAlertShown, 50); // lets the phone uncover the page now that the alert is drawn
}

// The Wake Up alarm rings until he answers the screen (or 5 minutes pass). Needs the newer app build.
function stopAlarmSound() {
  if (!isNativeApp()) return;
  const plugin = getOverlayPlugin();
  if (!plugin || typeof plugin.stopAlarmSound !== "function") return;
  Promise.resolve(plugin.stopAlarmSound()).catch(() => {});
}

// Should this quest ring like a real alarm? (only the Wake Up quest of the Sleep rhythm)
function mustDoIsLoud(quest) {
  return typeof window.isSleepRhythmWakeQuest === "function" && window.isSleepRhythmWakeQuest(quest);
}

function hideMustDoScreen() {
  const wasUp = !!(mustDoOverlay && !mustDoOverlay.hidden);
  if (wasUp) stopAlarmSound();
  const native = wasUp && isNativeApp() && getOverlayPlugin() && typeof getOverlayPlugin().alertClosing === "function";
  if (native) {
    // Tell the phone to cover the page first, then take the alert away a moment later (no page flash)
    Promise.resolve(getOverlayPlugin().alertClosing()).catch(() => {});
    setTimeout(() => {
      if (mustDoShownId === null && mustDoOverlay) {
        mustDoOverlay.hidden = true;
        mustDoOverlay.innerHTML = "";
      }
    }, 120);
  } else if (mustDoOverlay) {
    mustDoOverlay.hidden = true;
    mustDoOverlay.innerHTML = "";
  }
  document.body.style.overflow = "";
  mustDoShownId = null;
  mustDoShownMode = null;
  // Tell the phone it can stop showing Ascend over the lock screen (unless the next alert took over)
  setTimeout(tellPhoneAlertClosed, 300);
}

function tellPhoneAlertShown() {
  if (!isNativeApp()) return;
  const plugin = getOverlayPlugin();
  if (!plugin || typeof plugin.alertShown !== "function") return;
  Promise.resolve(plugin.alertShown()).catch(() => {}); // old app build without it: ignore
}

function tellPhoneAlertClosed() {
  if (mustDoShownId !== null) return; // another alert is on screen now
  if (!isNativeApp()) return;
  const plugin = getOverlayPlugin();
  if (!plugin || typeof plugin.alertClosed !== "function") return;
  Promise.resolve(plugin.alertClosed()).catch(() => {}); // old app build without it: ignore
}

function handleMustDoAction(action) {
  const quest = quests.find((q) => q.createdAt === mustDoShownId);
  if (!quest) {
    hideMustDoScreen();
    return;
  }

  const now = mustDoNow();
  const nowMs = now.getTime();
  const map = readMustDoState();
  const rec = getMustDoRecord(map, quest);

  if (action === "scan") {
    // Quiet for a few minutes, and the next ring is set BEFORE the camera opens: closing or
    // swiping away the app now does not get rid of the alarm.
    rec.snoozedUntil = nowMs + MUSTDO_WALK_MINUTES * 60000;
    writeMustDoState(map);
    mustDoScanning = true;
    stopAlarmSound();
    sendMustDoAlarmsToPhone();
    window.sleepRhythmScanAndComplete(quest)
      .catch((e) => { console.error("Scan failed:", e); return false; })
      .then(() => {
        mustDoScanning = false;
        hideMustDoScreen();
        checkMustDoAlerts();
        scheduleMustDoAlarms();
      });
    return;
  }

  if (action === "start") {
    rec.startedAt = nowMs;
    rec.checkAt = nowMs + MUSTDO_CHECKIN_MINUTES * 60000;
  } else if (action === "snooze") {
    if (rec.snoozes >= MUSTDO_MAX_SNOOZES) return; // no more snoozes, ever
    rec.snoozes += 1;
    rec.snoozedUntil = nowMs + MUSTDO_SNOOZE_MINUTES * 60000;
  } else if (action === "yes") {
    // Quiet until the quest's own time runs out (at least 5 more minutes)
    const end = mustDoEndDate(quest, now).getTime();
    rec.okUntil = Math.max(end, nowMs + MUSTDO_CHECKIN_MINUTES * 60000);
    rec.startedAt = 0;
    rec.checkAt = 0;
    setQuestOngoing(quest); // the only Ongoing quest; stops the normal reminders
    saveQuests();
    if (typeof renderQuests === "function") renderQuests();
  } else if (action === "no") {
    rec.startedAt = 0;
    rec.checkAt = 0;
  }

  writeMustDoState(map);
  if (mustDoIsLoud(quest)) sendMustDoAlarmsToPhone(); // right away: the app may be swiped away next
  hideMustDoScreen();
  checkMustDoAlerts();
  scheduleMustDoAlarms();
}

// ---- the loop ----

function checkMustDoAlerts() {
  if (!Array.isArray(quests)) return;
  if (mustDoScanning) return; // do not close the alert (and the app) under the camera

  const pick = pickMustDoToShow(mustDoNow());

  if (!pick) {
    if (mustDoShownId !== null) hideMustDoScreen(); // e.g. he finished it on another device
    return;
  }

  // Already showing exactly this? Leave it alone.
  if (mustDoShownId === pick.quest.createdAt && mustDoShownMode === pick.mode) return;

  showMustDoScreen(pick.quest, pick.mode);
}

setInterval(checkMustDoAlerts, MUSTDO_TICK_MS);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) checkMustDoAlerts();
});
// Check as early as possible so an alarm opens straight onto the alert (no waiting for the full page load)
document.addEventListener("DOMContentLoaded", () => {
  checkMustDoAlerts();
  setTimeout(checkMustDoAlerts, 250);
  setTimeout(checkMustDoAlerts, 700);
});
window.addEventListener("load", () => {
  checkMustDoAlerts();
  setTimeout(checkMustDoAlerts, 1500);
});

// =====================================================
// "DISPLAY OVER OTHER APPS" PERMISSION (Android app only)
// Needs the AscendOverlay plugin from the android folder.
// =====================================================

let overlayPluginCache = null;

function isNativeApp() {
  return typeof Capacitor !== "undefined" && typeof Capacitor.isNativePlatform === "function" && Capacitor.isNativePlatform();
}

function getOverlayPlugin() {
  if (overlayPluginCache) return overlayPluginCache;
  if (typeof Capacitor === "undefined") return null;
  // Plugins added in MainActivity are reached with registerPlugin
  if (typeof Capacitor.registerPlugin === "function") {
    try {
      overlayPluginCache = Capacitor.registerPlugin("AscendOverlay");
    } catch (e) {
      overlayPluginCache = null;
    }
  }
  if (!overlayPluginCache && Capacitor.Plugins) overlayPluginCache = Capacitor.Plugins.AscendOverlay || null;
  return overlayPluginCache;
}

async function refreshOverlayPermissionRow() {
  const row = document.getElementById("overlayPermRow");
  const text = document.getElementById("overlayPermText");
  const button = document.getElementById("overlayPermBtn");
  if (!row || !text || !button) return;

  row.hidden = false;
  button.hidden = true;
  if (!isNativeApp()) {
    text.textContent = "Not running inside the Android app (website only), so this permission doesn't apply.";
    return;
  }

  const plugin = getOverlayPlugin();
  if (!plugin) {
    text.textContent = "Could not find the permission plugin. Rebuild the app.";
    return;
  }

  try {
    const result = await plugin.canDraw();
    if (result.granted) {
      text.textContent = "✅ Allowed to show over other apps.";
      button.hidden = true;
    } else {
      text.textContent = "⚠️ Not allowed to show over other apps yet.";
      button.hidden = false;
    }
  } catch (e) {
    // registerPlugin always returns an object; if the native side is missing the call fails
    text.textContent = "Could not check the permission (" + (e && e.message ? e.message : e) + ").";
    button.hidden = true;
  }
}

(function setupOverlayPermissionRow() {
  const button = document.getElementById("overlayPermBtn");
  if (button) {
    button.addEventListener("click", async () => {
      const plugin = getOverlayPlugin();
      if (plugin) await plugin.requestDraw();
    });
  }
  const mustDoBox = document.getElementById("questMustDo");
  if (mustDoBox) mustDoBox.addEventListener("change", refreshOverlayPermissionRow);
  // coming back from the Android settings screen
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refreshOverlayPermissionRow();
  });
  refreshOverlayPermissionRow();
})();

// =====================================================
// NATIVE ALARMS (Android app only)
// Tells the phone when to wake Ascend for Must do quests, even when it is closed.
// The whole list is sent every time and replaces the old one.
// =====================================================

const MUSTDO_ALARM_DAYS = 2; // today and tomorrow
const MUSTDO_MAX_ALARMS = 60;
let mustDoAlarmTimer = null;

// If a time falls in quiet hours (or the grace after), move it to the first minute that does not
function mustDoPushOutOfQuiet(date, settings, quest) {
  if (quest && quest.remindInQuiet) return new Date(date.getTime()); // allowed to ring in quiet hours
  const d = new Date(date.getTime());
  for (let i = 0; i < 24 * 60 && mustDoIsQuietNow(d, settings); i++) {
    d.setMinutes(d.getMinutes() + 1);
  }
  return d;
}

// Every time the phone should wake up: [{ at, questId, name, kind }]
function computeMustDoAlarms(now) {
  const settings = getNotifSettings();
  if (!settings.enabled) return [];

  const nowMs = now.getTime();
  const todayKey = getTodayDateKey();
  const skips = readReminderMap("_reminderSkips");
  const map = readMustDoState();
  const alarms = [];

  const candidates = quests.filter((q) => mustDoHasWindow(q));

  candidates.forEach((quest) => {
    for (let offset = 0; offset < MUSTDO_ALARM_DAYS; offset++) {
      const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
      const dayKey = getDateString(day);

      if (isQuestHidden(quest, dayKey)) continue;
      if (!questRunsOnDate(quest, day, offset)) continue;
      if (offset === 0 && (quest.completed || quest.cancelledToday || skips[quest.createdAt] === todayKey)) continue;

      const base = {
        questId: String(quest.createdAt),
        name: quest.name,
        loud: mustDoIsLoud(quest),
      };

      // 1) the quest's own start time (an Anytime quest rings at each of the Anytime times)
      const starts = quest.noTime ? mustDoAnytimeSlots(quest, day) : [mustDoStartDate(quest, day)];
      const start = starts.length ? starts[0] : null;
      const todayRec = offset === 0 ? map[quest.createdAt] : null;
      starts.forEach((st) => {
        if (st.getTime() <= nowMs) return;
        if (todayRec && todayRec.okUntil > st.getTime()) return; // said "Yes, still doing it": quiet until then
        const at = mustDoPushOutOfQuiet(st, settings, quest);
        alarms.push({ ...base, at: at.getTime(), kind: "start" });
      });

      // 2) things already waiting today: end of a snooze, the "Still doing it?" check, end of a Yes
      if (offset === 0) {
        const rec = map[quest.createdAt];
        if (rec) {
          const waits = [];
          if (rec.snoozedUntil > nowMs) waits.push({ t: rec.snoozedUntil, kind: "snooze" });
          if (rec.startedAt && rec.checkAt > nowMs) waits.push({ t: rec.checkAt, kind: "checkin" });
          if (rec.okUntil > nowMs && !quest.noTime) waits.push({ t: rec.okUntil, kind: "back" }); // an Anytime quest rings again at its next Anytime time instead
          waits.forEach((w) => {
            if (!start || w.t < start.getTime()) return; // the quest's start was moved later than this: not due yet
            const at = mustDoPushOutOfQuiet(new Date(w.t), settings, quest);
            alarms.push({ ...base, at: at.getTime(), kind: w.kind });
          });
        }
      }
    }
  });

  // earliest first, no exact duplicates
  alarms.sort((a, b) => a.at - b.at);
  const seen = new Set();
  return alarms
    .filter((a) => {
      const key = a.questId + "|" + a.at + "|" + a.kind;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, MUSTDO_MAX_ALARMS);
}

async function sendMustDoAlarmsToPhone() {
  if (!isNativeApp() || !Array.isArray(quests)) return;
  const plugin = getOverlayPlugin();
  if (!plugin || typeof plugin.setMustDoAlarms !== "function") return;
  try {
    await plugin.setMustDoAlarms({ alarms: computeMustDoAlarms(mustDoNow()) });
  } catch (e) {
    console.error("Could not set Must do alarms:", e);
  }
}

// Called often (every quest save, every button); waits a moment so many calls become one
function scheduleMustDoAlarms() {
  clearTimeout(mustDoAlarmTimer);
  mustDoAlarmTimer = setTimeout(sendMustDoAlarmsToPhone, 1500);
}

window.addEventListener("load", () => setTimeout(scheduleMustDoAlarms, 2500));
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) scheduleMustDoAlarms();
});