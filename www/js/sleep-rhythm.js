// =====================================================
// SLEEP RHYTHM
// Wake Up follows Fajr, and Sleep (bedtime) follows Wake Up.
//   - Wake window: between (Fajr - earlyMin) and (Fajr - lateMin).
//   - Planned wake = the middle of that window. Planned bedtime = planned wake - hours.
//   - When you complete Sleep at a real time, tomorrow's Wake Up becomes that time + hours,
//     kept inside the window (so Fajr always wins if you go to bed very late).
// The times are written into the two quests' normal startTime, so Home, reminders and
// the Quests page work unchanged. It does nothing until it is turned on in the
// "Sleep rhythm" card on the Quests page.
// =====================================================
(function () {
  const DAY = 1440;
  const DEFAULTS = { enabled: false, sleepQuestId: null, wakeQuestId: null, hours: 7, earlyMin: 60, lateMin: 30, proofCode: "" };

  // ---------- pure helpers (also used by the tests) ----------
  function wrap(minutes) {
    return ((Math.round(minutes) % DAY) + DAY) % DAY;
  }

  function toClock(minutes) {
    const m = wrap(minutes);
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  }

  function toMinutes(text) {
    if (typeof text !== "string" || !/^\d{1,2}:\d{2}$/.test(text)) return null;
    const [h, m] = text.split(":").map(Number);
    if (h > 23 || m > 59) return null;
    return h * 60 + m;
  }

  function cleanConfig(raw) {
    const cfg = { ...DEFAULTS, ...(raw && typeof raw === "object" ? raw : {}) };
    cfg.hours = Math.min(10, Math.max(4, Number(cfg.hours) || DEFAULTS.hours));
    cfg.earlyMin = Math.round(Number(cfg.earlyMin));
    cfg.lateMin = Math.round(Number(cfg.lateMin));
    if (!Number.isFinite(cfg.earlyMin) || !Number.isFinite(cfg.lateMin) || cfg.lateMin < 0 || cfg.earlyMin < cfg.lateMin) {
      cfg.earlyMin = DEFAULTS.earlyMin;
      cfg.lateMin = DEFAULTS.lateMin;
    }
    cfg.proofCode = typeof cfg.proofCode === "string" ? cfg.proofCode.trim().slice(0, 200) : "";
    return cfg;
  }

  function plannedWakeMin(fajrMin, cfg) {
    return Math.round(fajrMin - (cfg.earlyMin + cfg.lateMin) / 2);
  }

  // The planned bedtime as a clock minute (wraps to the evening before)
  function plannedBedMin(fajrMin, cfg) {
    return wrap(plannedWakeMin(fajrMin, cfg) - cfg.hours * 60);
  }

  // Only evening and night bedtimes count (3 PM to 6 AM). A daytime nap is ignored.
  function isNightTime(ms) {
    const h = new Date(ms).getHours();
    return h >= 15 || h < 6;
  }

  // Midnight at the start of the morning you wake up after going to bed at bedMs
  function wakeDayStart(bedMs) {
    const d = new Date(bedMs);
    const start = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    if (d.getHours() >= 12) start.setDate(start.getDate() + 1);
    return start.getTime();
  }

  // Going to bed at bedMs: when is the wake up? { wakeMin, wakeMs, wantedMin }
  function wakeFromBed(bedMs, fajrMin, cfg) {
    const dayStart = wakeDayStart(bedMs);
    const wantedMin = (bedMs + cfg.hours * 3600000 - dayStart) / 60000;
    const lo = fajrMin - cfg.earlyMin;
    const hi = fajrMin - cfg.lateMin;
    const wakeMin = Math.round(Math.min(hi, Math.max(lo, wantedMin)));
    return { wakeMin, wakeMs: dayStart + wakeMin * 60000, wantedMin };
  }

  // The text on the Sleep quest: how much sleep you would get if you go to bed now
  function previewText(nowMs, fajrMin, cfg, fmt) {
    const show = fmt || ((c) => c);
    if (isNightTime(nowMs)) {
      const r = wakeFromBed(nowMs, fajrMin, cfg);
      const mins = Math.max(0, Math.round((r.wakeMs - nowMs) / 60000));
      const text = `😴 Sleep now: ${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, "0")}m until ${show(toClock(r.wakeMin))}`;
      return mins < 360 ? text + " ⚠️ under 6 hours" : text;
    }
    return `😴 Planned: bed ${show(toClock(plannedBedMin(fajrMin, cfg)))}, wake ${show(toClock(plannedWakeMin(fajrMin, cfg)))} (${cfg.hours}h)`;
  }

  // Works out the two quest times. Returns { wakeMin, bedMin, usedBedtime }
  function computeTimes(fajrMin, sleepCompletedAt, nowMs, cfg) {
    let wakeMin = plannedWakeMin(fajrMin, cfg);
    let usedBedtime = false;
    if (typeof sleepCompletedAt === "number" && isNightTime(sleepCompletedAt) && sleepCompletedAt <= nowMs) {
      const r = wakeFromBed(sleepCompletedAt, fajrMin, cfg);
      // The real bedtime only counts until half an hour after that wake up
      if (nowMs < r.wakeMs + 30 * 60000 && nowMs - sleepCompletedAt < 24 * 3600000) {
        wakeMin = r.wakeMin;
        usedBedtime = true;
      }
    }
    return { wakeMin, bedMin: plannedBedMin(fajrMin, cfg), usedBedtime };
  }

  // ---------- the morning chain (Wake Up -> dua -> ... -> Fajr -> ... -> breakfast) ----------
  // Each step follows the one before it. "key" names are only used inside this list.
  const MORNING_STEPS = [
    { key: "dua", match: (q) => /^say waking up dua/i.test(q.name.trim()), after: "wake", mode: "after", gap: 0, dur: 1 },
    { key: "brush", match: (q) => /^brush teeth$/i.test(q.name.trim()) && q.section === "Morning", after: "dua", mode: "after", gap: 0, dur: 2 },
    { key: "tahajjud", match: (q) => /tahajjud/i.test(q.name), after: "brush", mode: "after", gap: 0, dur: 10, beforeFajr: true },
    { key: "witr", match: (q) => /^witr/i.test(q.name.trim()), after: "tahajjud", mode: "after", gap: 0, dur: 5, beforeFajr: true },
    { key: "buffer", match: (q) => /^buffer time/i.test(q.name.trim()), after: "shower", mode: "after", gap: 0, dur: 15 },
    { key: "surah", match: (q) => /^review a surah/i.test(q.name.trim()), after: "buffer", mode: "after", gap: 0, dur: 20 },
    { key: "java", match: (q) => /^java: one loop/i.test(q.name.trim()), after: "surah", mode: "after", gap: 0, dur: 40 },
    { key: "workout", match: (q) => /^workout$/i.test(q.name.trim()), after: "fajr", mode: "after", gap: 10, dur: 30 },
    { key: "shower", match: (q) => /^shower$/i.test(q.name.trim()) && q.section === "Morning", after: "workout", mode: "after", gap: 1, dur: 29 },
    { key: "breakfast", match: (q) => /^breakfast$/i.test(q.name.trim()), after: "java", mode: "after", gap: 1, dur: 29 },
  ];

  // Finds the quests and works out the anchor rules. Changes nothing.
  // Returns { ok, problems:[text], steps:[{key, quest, anchorQuest, rule}] }
  function planMorningChain(list, wakeId) {
    const problems = [];
    const byKey = {};
    const wake = list.find((q) => String(q.createdAt) === String(wakeId));
    if (!wake) problems.push("Wake Up quest (pick it in the card and save first)");
    byKey.wake = wake;
    const fajr = list.filter((q) => q.isPrayer && q.prayerType === "Fajr");
    if (fajr.length !== 1) problems.push("Fajr prayer quest (found " + fajr.length + ")");
    byKey.fajr = fajr[0];
    MORNING_STEPS.forEach((step) => {
      const found = list.filter((q) => typeof q.name === "string" && !q.isPrayer && step.match(q));
      if (found.length !== 1) problems.push(step.key + " quest (found " + found.length + ")");
      byKey[step.key] = found[0];
    });
    if (problems.length) return { ok: false, problems, steps: [] };
    const steps = MORNING_STEPS.map((step) => ({
      key: step.key,
      quest: byKey[step.key],
      anchorQuest: byKey[step.after],
      rule: Object.assign(
        { questId: byKey[step.after].createdAt, mode: step.mode, gapMin: step.gap, durationMin: step.dur, endClock: null, allowPastEleven: false },
        // Tahajjud and Witr must stay before Fajr: late real times never move them after it
        step.beforeFajr ? { beforeQuestId: byKey.fajr.createdAt } : {},
      ),
    }));
    return { ok: true, problems: [], steps };
  }

  const core = { wrap, toClock, toMinutes, cleanConfig, plannedWakeMin, plannedBedMin, isNightTime, wakeFromBed, previewText, computeTimes, planMorningChain, MORNING_STEPS };
  if (typeof module !== "undefined" && module.exports) module.exports = core;
  if (typeof window === "undefined" || typeof document === "undefined") return;
  window.SleepRhythmCore = core;

  // ---------- storage ----------
  const user = localStorage.getItem("currentUserEmail");
  const KEY = user + "_sleepRhythm";

  function loadConfig() {
    try {
      return cleanConfig(JSON.parse(localStorage.getItem(KEY)));
    } catch (e) {
      return cleanConfig(null);
    }
  }

  function saveConfig(cfg) {
    try {
      localStorage.setItem(KEY, JSON.stringify(cfg));
      localStorage.setItem(KEY + "_modifiedAt", Date.now());
    } catch (e) { }
    if (typeof syncPush === "function") syncPush();
  }

  // ---------- applying it to the quests ----------
  function findQuests(cfg) {
    if (typeof quests === "undefined" || !Array.isArray(quests)) return null;
    const sleepQ = quests.find((q) => String(q.createdAt) === String(cfg.sleepQuestId));
    const wakeQ = quests.find((q) => String(q.createdAt) === String(cfg.wakeQuestId));
    const fajrQ = quests.find((q) => q.isPrayer && q.prayerType === "Fajr");
    if (!sleepQ || !wakeQ || !fajrQ || sleepQ === wakeQ) return null;
    const fajrMin = toMinutes(fajrQ.startTime);
    if (fajrMin === null) return null;
    return { sleepQ, wakeQ, fajrQ, fajrMin };
  }

  // 0 = the Wake Up quest, 1 = chained right after Wake Up (dua + get out of bed),
  // 2 = chained right after that one (brush teeth), -1 = anything else
  function wakeChainDepth(quest, wakeId) {
    if (!quest || !wakeId) return -1;
    if (String(quest.createdAt) === String(wakeId)) return 0;
    const list = typeof quests !== "undefined" && Array.isArray(quests) ? quests : [];
    const after = (q, id) => !!(q && q.anchor && String(q.anchor.questId) === String(id) && q.anchor.mode !== "before");
    if (after(quest, wakeId)) return 1;
    if (quest.anchor && list.some((p) => after(p, wakeId) && String(p.createdAt) === String(quest.anchor.questId)) && quest.anchor.mode !== "before") return 2;
    return -1;
  }

  // Writes the times into the Sleep and Wake Up quests. Returns true if it changed anything.
  function applySleepRhythm() {
    const cfg = loadConfig();
    if (!cfg.enabled || !cfg.sleepQuestId || !cfg.wakeQuestId) return false;
    const found = findQuests(cfg);
    if (!found) return false;
    const { sleepQ, wakeQ, fajrMin, fajrQ } = found;

    const t = computeTimes(fajrMin, sleepQ.completedAt, Date.now(), cfg);
    let changed = false;

    // Wake Up must be a Must do quest that may ring in quiet hours, or the alarm can never go off at 5 AM
    if (wakeQ.mustDo !== true) { wakeQ.mustDo = true; changed = true; }
    if (wakeQ.remindInQuiet !== true) { wakeQ.remindInQuiet = true; changed = true; }

    // Tahajjud and Witr stay before Fajr (also for a chain that was set up before this rule existed)
    MORNING_STEPS.filter((st) => st.beforeFajr).forEach((st) => {
      const hits = quests.filter((q) => typeof q.name === "string" && !q.isPrayer && st.match(q));
      if (hits.length !== 1 || !hits[0].anchor || typeof hits[0].anchor !== "object") return;
      if (String(hits[0].anchor.beforeQuestId) !== String(fajrQ.createdAt)) {
        hits[0].anchor.beforeQuestId = fajrQ.createdAt;
        changed = true;
      }
    });

    // The next two quests ("say dua and get out of bed", then brush teeth) are loud Must dos too:
    // waking up is not enough, you have to get out of bed, and they keep alerting until you do.
    quests.forEach((q) => {
      const depth = wakeChainDepth(q, cfg.wakeQuestId);
      if (depth !== 1 && depth !== 2) return;
      if (q.mustDo !== true) { q.mustDo = true; changed = true; }
      if (q.remindInQuiet !== true) { q.remindInQuiet = true; changed = true; }
    });

    const wakeStart = toClock(t.wakeMin);
    // keep the length of the Wake Up quest (for example 1 minute)
    const oldStart = toMinutes(wakeQ.startTime);
    const oldEnd = toMinutes(wakeQ.endTime);
    const length = oldStart !== null && oldEnd !== null && oldEnd > oldStart && oldEnd - oldStart <= 60 ? oldEnd - oldStart : 0;
    const wakeEnd = length > 0 ? toClock(t.wakeMin + length) : "";
    if (wakeQ.startTime !== wakeStart) { wakeQ.startTime = wakeStart; changed = true; }
    if ((wakeQ.endTime || "") !== wakeEnd) { wakeQ.endTime = wakeEnd; changed = true; }

    // Sleep only has a bedtime. It never needs an end time, so nothing crosses midnight.
    const bedStart = toClock(t.bedMin);
    if (sleepQ.startTime !== bedStart) { sleepQ.startTime = bedStart; changed = true; }
    if ((sleepQ.endTime || "") !== "") { sleepQ.endTime = ""; changed = true; }

    if (changed) {
      // worked out by the app, so it must not count as newer than something he really did
      if (typeof saveQuestsDerived === "function") saveQuestsDerived();
      if (typeof renderQuests === "function") renderQuests();
    }
    return changed;
  }

  // ---------- hook it into the page (without editing quests.js) ----------
  if (typeof resolveChainedQuests === "function") {
    const originalResolve = resolveChainedQuests;
    window.resolveChainedQuests = function () {
      // Sleep rhythm first (it moves Wake Up), then the chain follows Wake Up's new time
      let changed = false;
      try { changed = applySleepRhythm(); } catch (e) { console.error("Sleep rhythm:", e); }
      const result = originalResolve.apply(this, arguments);
      return result || changed;
    };
  }

  // mustdo-alert.js asks this: should this quest ring like a real alarm? (Wake Up and the quest right after it)
  window.isSleepRhythmWakeQuest = function (quest) {
    if (!quest) return false;
    const cfg = loadConfig();
    if (!cfg.enabled || !cfg.wakeQuestId) return false;
    return wakeChainDepth(quest, cfg.wakeQuestId) >= 0;
  };

  function previewForCard() {
    const cfg = loadConfig();
    if (!cfg.enabled) return "";
    const found = findQuests(cfg);
    if (!found) return "";
    const fmt = typeof formatTime === "function" ? formatTime : (c) => c;
    return previewText(Date.now(), found.fajrMin, cfg, fmt);
  }

  function refreshPreviews() {
    const text = previewForCard();
    document.querySelectorAll("[data-sleep-preview]").forEach((el) => { el.textContent = text; el.hidden = !text; });
  }

  if (typeof createQuestElement === "function") {
    const originalCreate = createQuestElement;
    window.createQuestElement = function (quest) {
      const li = originalCreate.apply(this, arguments);
      try {
        const cfg = loadConfig();
        if (li && cfg.enabled && String(quest.createdAt) === String(cfg.sleepQuestId)) {
          const line = document.createElement("div");
          line.className = "quest-time";
          line.setAttribute("data-sleep-preview", "1");
          line.textContent = previewForCard();
          line.hidden = !line.textContent;
          li.appendChild(line);
        }
      } catch (e) { }
      return li;
    };
  }

// ---------- get-up proof: scan a barcode (or do math) before "get out of bed" can be completed ----------
  const SCANNER_LIB = "https://cdn.jsdelivr.net/npm/html5-qrcode@2.3.8/html5-qrcode.min.js";

  function loadScannerLib() {
    return new Promise((resolve, reject) => {
      if (window.Html5Qrcode) return resolve();
      const s = document.createElement("script");
      s.src = SCANNER_LIB;
      s.onload = () => (window.Html5Qrcode ? resolve() : reject(new Error("The scanner did not load.")));
      s.onerror = () => reject(new Error("The scanner could not load (check the internet)."));
      document.head.appendChild(s);
    });
  }

  function makeOverlay(title) {
    const box = document.createElement("div");
    box.style.cssText = "position:fixed;inset:0;z-index:100000;background:#0b0e1a;color:#fff;display:flex;flex-direction:column;align-items:center;gap:12px;padding:20px;box-sizing:border-box;overflow:auto;font-family:inherit";
    const h = document.createElement("div");
    h.style.cssText = "font-size:1.25rem;font-weight:700;text-align:center";
    h.textContent = title;
    box.appendChild(h);
    document.body.appendChild(box);
    return box;
  }

  function overlayButton(text, onclick) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.style.cssText = "padding:12px 20px;border-radius:10px;font-size:1rem;cursor:pointer";
    b.onclick = onclick;
    return b;
  }

  // Resolves { code } when scanned, { cancelled:true }, { math:true } or { error }
  function scanBarcode(title, opts) {
    opts = opts || {};
    return new Promise((resolve) => {
      const box = makeOverlay(title);
      const reader = document.createElement("div");
      reader.id = "srScanReader";
      // The scanner decodes at the size the picture is SHOWN on screen, so a small picture means a blurry
      // read of a thin barcode. We lay the picture out large (1000px wide) and shrink it with a transform,
      // so the decoder gets many more pixels while the screen looks the same.
      const frame = document.createElement("div");
      frame.style.cssText = "width:100%;max-width:420px;overflow:hidden;position:relative";
      const LAYOUT_W = 1000;
      const showW = Math.min(420, Math.max(240, (window.innerWidth || 400) - 40));
      const shrink = showW / LAYOUT_W;
      reader.style.cssText = "width:" + LAYOUT_W + "px;transform:scale(" + shrink + ");transform-origin:0 0";
      frame.style.height = "220px";
      frame.appendChild(reader);
      box.appendChild(frame);
      try {
        new ResizeObserver(() => { frame.style.height = Math.ceil(reader.offsetHeight * shrink) + "px"; }).observe(reader);
      } catch (e) { }
      const msg = document.createElement("div");
      msg.style.cssText = "text-align:center;opacity:.9;min-height:1.4em";
      msg.textContent = "Point the camera at the barcode.";
      box.appendChild(msg);
      const buttons = document.createElement("div");
      buttons.style.cssText = "display:flex;gap:10px;flex-wrap:wrap;justify-content:center";
      box.appendChild(buttons);

      let scanner = null;
      let finished = false;
      let mathTimer = null;
      let hintTimer = null;

      function finish(result) {
        if (finished) return;
        finished = true;
        clearTimeout(mathTimer);
        clearTimeout(hintTimer);
        const done = () => { try { box.remove(); } catch (e) { } resolve(result); };
        try {
          if (scanner) {
            Promise.resolve(scanner.stop()).catch(() => { }).then(() => { try { scanner.clear(); } catch (e) { } done(); });
            return;
          }
        } catch (e) { }
        done();
      }

      buttons.appendChild(overlayButton("Cancel", () => finish({ cancelled: true })));

      let mathBtn = null;
      function showMathButton() {
        if (!opts.allowMath || mathBtn) return;
        mathBtn = overlayButton("Can't scan? Do math instead", () => finish({ math: true }));
        buttons.appendChild(mathBtn);
      }
      // The math way out only appears after the camera failed or after a while, so you cannot skip the walk
      if (opts.allowMath) mathTimer = setTimeout(showMathButton, 90000);

      loadScannerLib()
        .then(() => {
          if (finished) return;
          const F = window.Html5QrcodeSupportedFormats || {};
          const formats = ["EAN_13", "EAN_8", "UPC_A", "UPC_E", "CODE_128", "CODE_39", "QR_CODE"].map((n) => F[n]).filter((v) => v !== undefined);
          scanner = new window.Html5Qrcode("srScanReader", formats.length ? { formatsToSupport: formats, verbose: false } : { verbose: false });
          return scanner.start(
            { facingMode: "environment" },
            {
              fps: 12,
              // big scan area (product barcodes are long and thin) and a sharper picture with continuous focus
              qrbox: (vw, vh) => ({ width: Math.max(60, Math.floor(vw * 0.9)), height: Math.max(60, Math.floor(vh * 0.75)) }),
              videoConstraints: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 }, advanced: [{ focusMode: "continuous" }] },
            },
            (text) => {
              const code = String(text || "").trim();
              if (!code || finished) return;
              if (opts.expect && code !== opts.expect) {
                msg.textContent = "That is not the right barcode. Try again.";
                return;
              }
              finish({ code });
            },
            () => { },
          ).then(() => {
            if (finished) return;
            // flashlight button, only when this phone's camera has one
            try {
              const torch = scanner.getRunningTrackCameraCapabilities().torchFeature();
              if (torch && torch.isSupported()) {
                let on = false;
                const tb = overlayButton("Flashlight", () => {
                  on = !on;
                  Promise.resolve(torch.apply(on)).then(() => { tb.textContent = on ? "Flashlight: on" : "Flashlight"; }).catch(() => { on = !on; });
                });
                buttons.insertBefore(tb, buttons.firstChild);
              }
            } catch (e) { }
            // if nothing is read for a while, tell the user what to change
            hintTimer = setTimeout(() => {
              if (!finished) msg.textContent = "Still looking. Hold the barcode 15 to 20 cm away, fill the box, and add light.";
            }, 15000);
          });
        })
        .catch((e) => {
          if (finished) return;
          msg.textContent = "Camera problem: " + (e && e.message ? e.message : e);
          showMathButton();
          if (!opts.allowMath) {
            buttons.appendChild(overlayButton("Close", () => finish({ error: "The camera could not start. Allow the camera for Ascend, then try again." })));
          }
        });
    });
  }

  // Three multiplication problems, all must be right. Resolves true / false (cancelled).
  function askMath() {
    return new Promise((resolve) => {
      const box = makeOverlay("Solve 3 problems to continue");
      const q = document.createElement("div");
      q.style.cssText = "font-size:2rem;font-weight:700";
      const input = document.createElement("input");
      input.type = "number";
      input.inputMode = "numeric";
      input.style.cssText = "font-size:1.5rem;padding:10px;width:9em;text-align:center;border-radius:10px";
      const msg = document.createElement("div");
      msg.style.cssText = "min-height:1.4em;opacity:.9";
      const row = document.createElement("div");
      row.style.cssText = "display:flex;gap:10px";
      box.appendChild(q);
      box.appendChild(input);
      box.appendChild(msg);
      box.appendChild(row);
      let solved = 0;
      let answer = 0;
      function next(prefix) {
        const a = 12 + Math.floor(Math.random() * 38);
        const b = 3 + Math.floor(Math.random() * 7);
        answer = a * b;
        q.textContent = a + " × " + b + " = ?";
        input.value = "";
        msg.textContent = (prefix || "") + solved + " of 3 done";
        input.focus();
      }
      function close(result) { try { box.remove(); } catch (e) { } resolve(result); }
      row.appendChild(overlayButton("Check", () => {
        if (input.value !== "" && Number(input.value) === answer) {
          solved++;
          if (solved >= 3) return close(true);
          next();
        } else {
          next("Wrong, here is a new one. ");
        }
      }));
      row.appendChild(overlayButton("Cancel", () => close(false)));
      next();
    });
  }

  // Must the "get out of bed" quest be proven by scanning? (only the quest right after Wake Up)
  function needsProof(quest) {
    const cfg = loadConfig();
    return !!(cfg.enabled && cfg.proofCode && cfg.wakeQuestId && wakeChainDepth(quest, cfg.wakeQuestId) === 1);
  }

  function requestProof(quest) {
    const cfg = loadConfig();
    return scanBarcode("Scan your barcode to finish getting out of bed", { allowMath: true, expect: cfg.proofCode }).then((res) => {
      if (res.code) return true;
      if (res.math) return askMath();
      return false;
    });
  }

  // mustdo-alert.js uses these two: the alert of this quest is answered by scanning, nothing else
  window.sleepRhythmNeedsProof = needsProof;
  window.sleepRhythmScanAndComplete = function (quest) {
    return requestProof(quest).then((ok) => {
      if (!ok) return false;
      const id = quest.createdAt; // the list may have been reloaded while the camera was open
      const now = quests.find((q) => q.createdAt === id);
      if (!now) return false;
      proofBypass = true;
      try { completeQuest(now); } finally { proofBypass = false; }
      return true;
    });
  };

  let proofBypass = false;
  if (typeof completeQuest === "function") {
    const originalComplete = completeQuest;
    window.completeQuest = function (quest) {
      if (proofBypass || !needsProof(quest)) return originalComplete.apply(this, arguments);
      const self = this;
      const args = arguments;
      requestProof(quest).then((ok) => {
        if (!ok) return;
        proofBypass = true;
        try { originalComplete.apply(self, args); } finally { proofBypass = false; }
      });
    };
  }

  // ---------- the settings card (Quests page only) ----------
  function buildCard() {
    if (!document.body || document.body.getAttribute("data-page") !== "quests") return;
    // It lives in Manage sections -> Tools
    const tools = document.querySelector(".manage-tools");
    if (!tools || document.getElementById("sleepRhythmCard")) return;

    const style = document.createElement("style");
    style.textContent = `
      #sleepRhythmCard{margin:12px 0 0;padding:10px 14px;border-radius:12px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1)}
      #sleepRhythmCard summary{cursor:pointer;font-weight:600}
      #sleepRhythmCard label{display:block;margin-top:10px;font-size:.9rem}
      #sleepRhythmCard select,#sleepRhythmCard input[type=number]{width:100%;margin-top:4px;padding:8px;border-radius:8px;box-sizing:border-box}
      #sleepRhythmCard .sr-row{display:flex;gap:10px}
      #sleepRhythmCard .sr-row>label{flex:1}
      #sleepRhythmCard button{margin-top:12px;padding:8px 16px;border-radius:8px;cursor:pointer}
      #sleepRhythmCard .sr-info{margin-top:10px;font-size:.85rem;opacity:.85;white-space:pre-line}
      #sleepRhythmCard .sr-err{color:#ff8a80}`;
    document.head.appendChild(style);

    const card = document.createElement("details");
    card.id = "sleepRhythmCard";
    card.innerHTML = `
      <summary>😴 Sleep rhythm</summary>
      <label><input type="checkbox" id="srEnabled"> Turn on</label>
      <label>Sleep quest <select id="srSleep"></select></label>
      <label>Wake Up quest <select id="srWake"></select></label>
      <div class="sr-row">
        <label>Hours of sleep <input type="number" id="srHours" min="4" max="10" step="0.5"></label>
        <label>Earliest wake (min before Fajr) <input type="number" id="srEarly" min="1" max="240" step="1"></label>
        <label>Latest wake (min before Fajr) <input type="number" id="srLate" min="0" max="239" step="1"></label>
      </div>
      <div class="sr-err" id="srErr" hidden></div>
      <button type="button" id="srSave">Save</button>
      <div class="sr-info" id="srInfo"></div>
      <hr style="border:0;border-top:1px solid rgba(255,255,255,.12);margin:14px 0 4px">
      <div><strong>Morning chain</strong></div>
      <div class="sr-info">Wake Up, then dua, brush teeth, Tahajjud and Witr follow each other. After Fajr: workout, shower, buffer time, surah review, Java, breakfast. Everything slides with Wake Up and Fajr.</div>
      <div class="sr-err" id="srChainErr" hidden></div>
      <button type="button" id="srChain">Set up morning chain</button>
      <button type="button" id="srChainUndo" hidden>Undo morning chain</button>
      <div class="sr-info" id="srChainInfo"></div>
      <hr style="border:0;border-top:1px solid rgba(255,255,255,.12);margin:14px 0 4px">
      <div><strong>Get-up proof</strong></div>
      <div class="sr-info">To complete "get out of bed" you must scan a barcode that is away from your bed (for example your water bottle or toothpaste in the bathroom). Scan it once here to set it.</div>
      <div class="sr-err" id="srProofErr" hidden></div>
      <button type="button" id="srProofSet">Scan a barcode</button>
      <button type="button" id="srProofClear" hidden>Remove</button>
      <div class="sr-info" id="srProofInfo"></div>`;
    tools.appendChild(card);

    const $ = (id) => document.getElementById(id);

    function fillSelects(cfg) {
      const list = Array.isArray(quests) ? quests : [];
      [["srSleep", cfg.sleepQuestId, /^sleep$/i], ["srWake", cfg.wakeQuestId, /^wake\s*up$/i]].forEach(([id, current, guess]) => {
        const select = $(id);
        select.innerHTML = "";
        const none = document.createElement("option");
        none.value = "";
        none.textContent = "Pick a quest";
        select.appendChild(none);
        list.filter((q) => !q.isPrayer).forEach((q) => {
          const o = document.createElement("option");
          o.value = String(q.createdAt);
          o.textContent = q.name.length > 45 ? q.name.slice(0, 45) + "…" : q.name;
          select.appendChild(o);
        });
        let pick = current && list.some((q) => String(q.createdAt) === String(current)) ? String(current) : "";
        if (!pick) {
          const g = list.find((q) => guess.test(q.name.trim()));
          if (g) pick = String(g.createdAt);
        }
        select.value = pick;
      });
    }

    function showInfo() {
      const cfg = loadConfig();
      const found = findQuests(cfg);
      const fmt = typeof formatTime === "function" ? formatTime : (c) => c;
      if (!found) {
        $("srInfo").textContent = "Pick both quests, turn it on and save. It also needs your Fajr quest to have a time.";
        return;
      }
      const wake = plannedWakeMin(found.fajrMin, cfg);
      $("srInfo").textContent =
        `Fajr ${fmt(toClock(found.fajrMin))}\n` +
        `Wake window ${fmt(toClock(found.fajrMin - cfg.earlyMin))} to ${fmt(toClock(found.fajrMin - cfg.lateMin))}\n` +
        `Planned wake ${fmt(toClock(wake))}, planned bedtime ${fmt(toClock(plannedBedMin(found.fajrMin, cfg)))}`;
    }

    function load() {
      const cfg = loadConfig();
      $("srEnabled").checked = cfg.enabled;
      $("srHours").value = cfg.hours;
      $("srEarly").value = cfg.earlyMin;
      $("srLate").value = cfg.lateMin;
      fillSelects(cfg);
      showInfo();
    }

    $("srSave").onclick = function () {
      const err = $("srErr");
      err.hidden = true;
      const early = Number($("srEarly").value);
      const late = Number($("srLate").value);
      const hours = Number($("srHours").value);
      let problem = "";
      if ($("srEnabled").checked && (!$("srSleep").value || !$("srWake").value)) problem = "Pick both the Sleep quest and the Wake Up quest.";
      else if ($("srSleep").value && $("srSleep").value === $("srWake").value) problem = "Sleep and Wake Up must be two different quests.";
      else if (!Number.isInteger(early) || !Number.isInteger(late) || late < 0 || early < late) problem = "Earliest must be a whole number of minutes, not smaller than the latest.";
      else if (!(hours >= 4 && hours <= 10)) problem = "Hours of sleep must be between 4 and 10.";
      if (problem) { err.textContent = problem; err.hidden = false; return; }
      saveConfig(cleanConfig({
        ...loadConfig(),
        enabled: $("srEnabled").checked,
        sleepQuestId: $("srSleep").value || null,
        wakeQuestId: $("srWake").value || null,
        hours, earlyMin: early, lateMin: late,
      }));
      applySleepRhythm();
      showInfo();
      refreshPreviews();
      if (typeof renderQuests === "function") renderQuests();
    };

    // ---- morning chain buttons ----
    const BACKUP_KEY = user + "_morningChainBackup";
    function readBackup() {
      try { return JSON.parse(localStorage.getItem(BACKUP_KEY)); } catch (e) { return null; }
    }
    function refreshChainButtons() {
      $("srChainUndo").hidden = !readBackup();
    }
    function afterChainChange() {
      if (typeof saveQuests === "function") saveQuests();
      if (typeof resolveChainedQuests === "function") resolveChainedQuests();
      if (typeof renderQuests === "function") renderQuests();
      refreshChainButtons();
    }

    $("srChain").onclick = function () {
      const err = $("srChainErr");
      err.hidden = true;
      $("srChainInfo").textContent = "";
      const cfg = loadConfig();
      const plan = planMorningChain(Array.isArray(quests) ? quests : [], cfg.wakeQuestId);
      if (!plan.ok) {
        err.textContent = "Nothing was changed. I could not find exactly one of: " + plan.problems.join(", ") + ".";
        err.hidden = false;
        return;
      }
      if (readBackup()) {
        err.textContent = "The morning chain is already set up. Undo it first if you want to set it up again.";
        err.hidden = false;
        return;
      }
      // remember how every quest was, so it can be undone
      const backup = plan.steps.map((st) => ({
        id: st.quest.createdAt,
        anchor: st.quest.anchor === undefined ? null : st.quest.anchor,
        startTime: st.quest.startTime || "",
        endTime: st.quest.endTime || "",
      }));
      try { localStorage.setItem(BACKUP_KEY, JSON.stringify(backup)); } catch (e) { }
      plan.steps.forEach((st) => { st.quest.anchor = st.rule; });
      afterChainChange();
      const fmt = typeof formatTime === "function" ? formatTime : (c) => c;
      $("srChainInfo").textContent = plan.steps
        .map((st) => st.quest.name.slice(0, 28) + "  " + fmt(st.quest.startTime) + (st.quest.endTime ? " – " + fmt(st.quest.endTime) : ""))
        .join("\n");
    };

    $("srChainUndo").onclick = function () {
      const backup = readBackup();
      if (!backup) { refreshChainButtons(); return; }
      backup.forEach((b) => {
        const q = (Array.isArray(quests) ? quests : []).find((x) => String(x.createdAt) === String(b.id));
        if (!q) return;
        if (b.anchor) q.anchor = b.anchor; else delete q.anchor;
        delete q.anchorWarning;
        q.startTime = b.startTime;
        q.endTime = b.endTime;
      });
      try { localStorage.removeItem(BACKUP_KEY); } catch (e) { }
      $("srChainErr").hidden = true;
      $("srChainInfo").textContent = "Morning chain removed. The old times are back.";
      afterChainChange();
    };

    function refreshProofInfo() {
      const cfg = loadConfig();
      $("srProofInfo").textContent = cfg.proofCode ? "Barcode saved (ends with " + cfg.proofCode.slice(-4) + ")." : "No barcode set. Completing get out of bed needs no scan.";
      $("srProofClear").hidden = !cfg.proofCode;
      $("srProofSet").textContent = cfg.proofCode ? "Scan a different barcode" : "Scan a barcode";
    }
    $("srProofSet").onclick = function () {
      $("srProofErr").hidden = true;
      scanBarcode("Scan the barcode to save", { allowMath: false }).then((res) => {
        if (res.code) {
          saveConfig(cleanConfig({ ...loadConfig(), proofCode: res.code }));
          refreshProofInfo();
        } else if (res.error) {
          $("srProofErr").textContent = res.error;
          $("srProofErr").hidden = false;
        }
      });
    };
    $("srProofClear").onclick = function () {
      saveConfig(cleanConfig({ ...loadConfig(), proofCode: "" }));
      refreshProofInfo();
    };

    card.addEventListener("toggle", () => { if (card.open) { load(); refreshChainButtons(); refreshProofInfo(); } });
    load();
    refreshChainButtons();
    refreshProofInfo();
  }

  function start() {
    buildCard();
    try { applySleepRhythm(); } catch (e) { console.error("Sleep rhythm:", e); }
    refreshPreviews();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => setTimeout(start, 600));
  } else {
    setTimeout(start, 600);
  }
  setInterval(refreshPreviews, 30000);
  setInterval(() => { try { applySleepRhythm(); } catch (e) { } }, 5 * 60000);
  window.addEventListener("dataPulled", () => setTimeout(start, 300));
  window.addEventListener("questStateChanged", () => setTimeout(() => { try { applySleepRhythm(); } catch (e) { } refreshPreviews(); }, 100));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) start(); });
})();
