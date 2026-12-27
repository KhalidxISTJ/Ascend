// =====================================================
// QUIT TRACKER (Misc tab)
// Time since the last slip, longest streak, number of slips, a slip log and an "I'm tempted" button.
// Private: saved on this device only ("<email>_quitTrackers"). It is NOT in SYNC_FEATURES.
// Private trackers (hidden: true) show no name, log or notes until the password is typed. The password
// itself is never saved, only a check of it ("<email>_quitLock"). It keeps people who pick up the
// phone out; it does not encrypt the saved data.
// Tracker: { id, name, hidden, instead, startedAt, slips: [{ id, at, trigger, note }], passed }
// =====================================================
(function () {
  const KEY = localStorage.getItem("currentUserEmail") + "_quitTrackers";
  const TRIGGERS = ["Bored", "Tired", "Alone", "Stressed", "Scrolling", "Other"];
  const TEMPTED_MINUTES = 10;
  const list = document.getElementById("qtList");
  const modal = document.getElementById("qtModal");
  let temptedTimer = null;

  function load() {
    try {
      const data = JSON.parse(localStorage.getItem(KEY) || "[]");
      return Array.isArray(data) ? data : [];
    } catch (e) {
      return [];
    }
  }

  // ---------- password ----------

  const LOCK_KEY = localStorage.getItem("currentUserEmail") + "_quitLock";
  const MIN_PASSWORD = 4;
  const MAX_TRIES = 5;
  const WAIT_MS = 30000;
  const lockButton = document.getElementById("qtLock");
  let unlocked = false; // only in memory, so leaving the page locks it again

  function readLock() {
    try {
      const lock = JSON.parse(localStorage.getItem(LOCK_KEY));
      return lock && lock.salt && lock.hash ? lock : null;
    } catch (e) {
      return null;
    }
  }

  const toHex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");

  async function hashPassword(password, salt) {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
    return toHex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 200000 }, key, 256));
  }

  async function savePassword(password) {
    const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    localStorage.setItem(LOCK_KEY, JSON.stringify({ salt, hash: await hashPassword(password, salt), tries: 0, waitUntil: 0 }));
    unlocked = true;
  }

  // "" when it is right, else what to tell him
  async function tryPassword(password) {
    let lock = readLock();
    if (!lock) return "";
    const wait = (lock.waitUntil || 0) - Date.now();
    if (wait > 0) return `Too many tries. Wait ${Math.ceil(wait / 1000)} seconds.`;
    const right = (await hashPassword(password, lock.salt)) === lock.hash;
    lock.tries = right ? 0 : (lock.tries || 0) + 1;
    lock.waitUntil = 0;
    if (lock.tries >= MAX_TRIES) { lock.tries = 0; lock.waitUntil = Date.now() + WAIT_MS; }
    localStorage.setItem(LOCK_KEY, JSON.stringify(lock));
    if (right) { unlocked = true; return ""; }
    return lock.waitUntil ? "Wrong password. Wait 30 seconds." : "Wrong password.";
  }

  const isSecret = (t) => t.hidden && !unlocked;

  function lockNow() {
    if (!readLock() || !unlocked) return;
    unlocked = false;
    closeModal(); // an open form could show a private name
    render();
  }

  function passwordField(box, text) {
    const input = field(box, text, el("input"));
    input.type = "password";
    input.autocomplete = "off";
    input.maxLength = 60;
    return input;
  }

  // Checks two new password boxes. "" when they are fine
  function newPasswordProblem(a, b) {
    if (a.value.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
    return a.value === b.value ? "" : "The two passwords are not the same.";
  }

  function askPassword(then) {
    if (unlocked || !readLock()) return then();
    const box = openModal("Password");
    const input = passwordField(box, "Your password");
    const error = el("div", "qt-error");
    error.setAttribute("aria-live", "polite");
    box.appendChild(error);
    const row = el("div", "qt-row");
    let checking = false;
    const open = async () => {
      if (checking) return;
      checking = true;
      const problem = await tryPassword(input.value);
      checking = false;
      if (!box.isConnected) { unlocked = false; return; } // closed or locked while it was checking
      if (problem) { error.textContent = problem; input.value = ""; input.focus(); return; }
      closeModal();
      render();
      then();
    };
    input.onkeydown = (e) => { if (e.key === "Enter") open(); };
    row.append(btn("Open", open, "qt-main"), btn("Cancel", closeModal), btn("Forgot it", forgotPassword));
    box.appendChild(row);
    input.focus();
  }

  // Without the password nobody may see the names, so forgetting it means erasing them
  function forgotPassword() {
    if (!confirm("Nobody can look up the password. You can remove it, but that erases the names, notes and triggers of your private trackers. The counters and slip times stay.\n\nErase them and remove the password?")) return;
    let n = 0;
    trackers.forEach((t) => {
      if (!t.hidden) return;
      n++;
      Object.assign(t, { name: `Private ${n}`, instead: "", hidden: false });
      t.slips.forEach((x) => { x.note = ""; x.trigger = ""; });
    });
    save();
    localStorage.removeItem(LOCK_KEY);
    unlocked = false;
    closeModal();
    render();
  }

  function setPasswordForm() {
    const changing = !!readLock();
    const box = openModal(changing ? "Change password" : "Set a password");
    const first = passwordField(box, "New password");
    const second = passwordField(box, "Type it again");
    const error = el("div", "qt-error");
    box.appendChild(error);
    const row = el("div", "qt-row");
    row.append(btn("Save", async () => {
      error.textContent = newPasswordProblem(first, second);
      if (error.textContent) return;
      await savePassword(first.value);
      closeModal();
      render();
    }, "qt-main"), btn("Cancel", closeModal));
    box.appendChild(row);
    first.focus();
  }

  // Top button: Unlock, Lock, or Set password (private trackers from before passwords existed)
  function drawLockButton() {
    const lock = readLock();
    lockButton.hidden = !trackers.some((t) => t.hidden);
    lockButton.textContent = !lock ? "Set password" : unlocked ? "Lock" : "\u{1F512} Unlock";
    lockButton.onclick = !lock ? setPasswordForm : unlocked ? lockNow : () => askPassword(() => {});
  }

  let trackers = load();
  function save() {
    localStorage.setItem(KEY, JSON.stringify(trackers));
    // No private tracker left: the next one starts with a new password, not an old forgotten one
    if (!trackers.some((t) => t.hidden)) { localStorage.removeItem(LOCK_KEY); unlocked = false; }
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function btn(text, onclick, cls) {
    const b = el("button", "qt-btn" + (cls ? " " + cls : ""), text);
    b.type = "button";
    b.onclick = onclick;
    return b;
  }

  function span(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (d > 0) return `${d}d ${h}h ${m}m`;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m ${s % 60}s`;
  }

  // Start of the current streak, and the longest one (the current one counts too)
  function stats(t, now) {
    const times = t.slips.map((x) => x.at).sort((a, b) => a - b);
    const marks = [t.startedAt, ...times];
    const since = marks[marks.length - 1];
    let longest = now - since;
    for (let i = 1; i < marks.length; i++) longest = Math.max(longest, marks[i] - marks[i - 1]);
    return { since, longest, slips: times.length };
  }

  // What shows up most in the log, once there are at least 3 slips
  function pattern(t) {
    if (t.slips.length < 3) return "";
    const top = (values) => {
      const n = {};
      values.filter(Boolean).forEach((v) => { n[v] = (n[v] || 0) + 1; });
      return Object.entries(n).sort((a, b) => b[1] - a[1])[0];
    };
    const part = (at) => {
      const h = new Date(at).getHours();
      return h < 5 ? "at night" : h < 12 ? "in the morning" : h < 17 ? "in the afternoon" : h < 22 ? "in the evening" : "at night";
    };
    const why = top(t.slips.map((x) => x.trigger));
    const when = top(t.slips.map((x) => part(x.at)));
    const bits = [];
    if (why) bits.push(`${why[0].toLowerCase()} (${why[1]} of ${t.slips.length})`);
    if (when) bits.push(`${when[0]} (${when[1]} of ${t.slips.length})`);
    return "Most often: " + bits.join(", ");
  }

  function closeModal() {
    clearInterval(temptedTimer);
    modal.hidden = true;
    modal.innerHTML = "";
  }

  function openModal(title) {
    clearInterval(temptedTimer);
    modal.innerHTML = "";
    const box = el("div", "qt-box");
    box.appendChild(el("h3", "", title));
    modal.appendChild(box);
    modal.hidden = false;
    return box;
  }

  function field(box, text, input) {
    const label = el("label", "", text);
    label.appendChild(input);
    box.appendChild(label);
    return input;
  }

  // The time a datetime-local box needs ("2026-12-25T21:30", local time)
  function toLocalInput(ms) {
    const d = new Date(ms);
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function editTracker(t) {
    const box = openModal(t ? "Edit" : "New tracker");
    const name = field(box, "Name (anything you want, only you see it)", el("input"));
    name.type = "text";
    name.maxLength = 60;
    name.value = t ? t.name : "";
    const instead = field(box, "When I'm tempted, I will", el("input"));
    instead.type = "text";
    instead.maxLength = 120;
    instead.placeholder = "For example: 20 push-ups";
    instead.value = t ? t.instead : "";
    let started = null;
    if (!t) {
      started = field(box, "Counting from", el("input"));
      started.type = "datetime-local";
      started.value = toLocalInput(Date.now());
    }
    const hideLabel = el("label", "qt-check");
    const hide = el("input");
    hide.type = "checkbox";
    hide.checked = !!(t && t.hidden);
    hideLabel.append(hide, document.createTextNode("Private: hide the name and log behind a password"));
    box.appendChild(hideLabel);
    // The first private tracker chooses the password
    const passwordBox = el("div", "qt-new-password");
    const first = passwordField(passwordBox, "Choose a password");
    const second = passwordField(passwordBox, "Type it again");
    passwordBox.appendChild(el("p", "qt-muted", "If you forget it, the private names are erased. \"I'm tempted\" still shows what you will do, without a password."));
    const showPasswordBox = () => { passwordBox.hidden = !hide.checked || !!readLock(); };
    hide.onchange = showPasswordBox;
    showPasswordBox();
    box.appendChild(passwordBox);
    const error = el("div", "qt-error");
    box.appendChild(error);
    const row = el("div", "qt-row");
    row.append(
      btn("Save", async () => {
        if (!name.value.trim()) { error.textContent = "Give it a name."; return; }
        if (!t && !(new Date(started.value).getTime() <= Date.now() + 60000)) { error.textContent = "Pick a time that is not in the future."; return; }
        if (hide.checked && !readLock()) {
          error.textContent = newPasswordProblem(first, second);
          if (error.textContent) return;
          await savePassword(first.value);
          if (!box.isConnected) return;
        }
        if (t) {
          Object.assign(t, { name: name.value.trim(), instead: instead.value.trim(), hidden: hide.checked });
        } else {
          const at = new Date(started.value).getTime();
          if (!Number.isFinite(at) || at > Date.now() + 60000) { error.textContent = "Pick a time that is not in the future."; return; }
          trackers.push({ id: Date.now(), name: name.value.trim(), instead: instead.value.trim(), hidden: hide.checked, startedAt: Math.min(at, Date.now()), slips: [], passed: 0 });
        }
        save();
        closeModal();
        render();
      }, "qt-main"),
      btn("Cancel", closeModal),
    );
    box.appendChild(row);
    name.focus();
  }

  function logSlip(t) {
    const box = openModal("What happened?");
    box.appendChild(el("p", "qt-muted", "Writing it down helps you spot the pattern. The counter starts again after this."));
    const when = field(box, "When", el("input"));
    when.type = "datetime-local";
    when.value = toLocalInput(Date.now());
    let trigger = "";
    box.appendChild(el("div", "", "What set it off? (optional)"));
    const chips = el("div", "qt-row");
    TRIGGERS.forEach((name) => {
      const chip = btn(name, () => {
        trigger = trigger === name ? "" : name;
        chips.querySelectorAll("button").forEach((c) => c.setAttribute("aria-pressed", String(c.textContent === trigger)));
      });
      chip.setAttribute("aria-pressed", "false");
      chips.appendChild(chip);
    });
    box.appendChild(chips);
    const note = field(box, "Note (optional)", el("input"));
    note.type = "text";
    note.maxLength = 200;
    const error = el("div", "qt-error");
    box.appendChild(error);
    const row = el("div", "qt-row");
    row.append(
      btn("Save and restart", () => {
        const at = new Date(when.value).getTime();
        if (!Number.isFinite(at) || at > Date.now() + 60000) { error.textContent = "Pick a time that is not in the future."; return; }
        if (at < t.startedAt - 60000) { error.textContent = "That is before this tracker started."; return; }
        t.slips.push({ id: Date.now(), at: Math.max(t.startedAt, Math.min(at, Date.now())), trigger, note: note.value.trim() });
        save();
        closeModal();
        render();
      }, "qt-main"),
      btn("Cancel", closeModal),
    );
    box.appendChild(row);
  }

  function tempted(t) {
    const box = openModal("Do this now");
    box.appendChild(el("div", "qt-do", t.instead || "Stand up and leave the room you are in"));
    const left = el("div", "qt-time");
    const end = Date.now() + TEMPTED_MINUTES * 60000;
    const tick = () => {
      const s = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      left.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
      if (s === 0) clearInterval(temptedTimer);
    };
    box.appendChild(left);
    box.appendChild(el("p", "qt-muted", `Give it ${TEMPTED_MINUTES} minutes, then decide.`));
    const row = el("div", "qt-row");
    const link = (text, href) => { const a = el("a", "qt-btn", text); a.href = href; return a; };
    row.append(
      btn("It passed", () => { t.passed = (t.passed || 0) + 1; save(); closeModal(); render(); }, "qt-main"),
      link("Focus timer", "index.html"),
      link("Emotions", "motivation.html"),
      btn("Close", closeModal),
    );
    box.appendChild(row);
    tick();
    temptedTimer = setInterval(tick, 500);
  }

  function card(t) {
    const now = Date.now();
    const s = stats(t, now);
    const c = el("div", "qt-card");
    c.appendChild(el("div", "qt-name", isSecret(t) ? "\u2022\u2022\u2022\u2022\u2022" : (t.hidden ? "\u{1F512} " : "") + t.name));
    const time = el("div", "qt-time", span(now - s.since));
    time.dataset.since = String(s.since);
    c.appendChild(time);
    const line = el("div", "qt-stats");
    line.append(el("span", "", `Longest: ${span(s.longest)}`), el("span", "", `Slips: ${s.slips}`), el("span", "", `Urges beaten: ${t.passed || 0}`));
    c.appendChild(line);
    const row = el("div", "qt-row");
    row.append(btn("I'm tempted", () => tempted(t), "qt-main"), btn("I slipped", () => logSlip(t)));
    c.appendChild(row);

    if (isSecret(t) && readLock()) {
      c.appendChild(btn("\u{1F512} Log and settings", () => askPassword(() => {}), "qt-locked"));
      return c;
    }

    const more = el("details");
    more.appendChild(el("summary", "", "Log and settings"));
    const p = pattern(t);
    if (p) more.appendChild(el("p", "", p));
    const log = el("ul", "qt-log");
    [...t.slips].sort((a, b) => b.at - a.at).forEach((x) => {
      const li = el("li");
      const when = new Date(x.at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
      li.appendChild(el("span", "", [when, x.trigger, x.note].filter(Boolean).join(" \u00b7 ")));
      li.appendChild(btn("Remove", () => {
        if (!confirm("Remove this entry? The counter goes back to the slip before it.")) return;
        t.slips = t.slips.filter((y) => y !== x);
        save();
        render();
      }));
      log.appendChild(li);
    });
    if (t.slips.length) more.appendChild(log);
    else more.appendChild(el("p", "qt-muted", "No slips logged."));
    const tools = el("div", "qt-row");
    if (t.hidden && unlocked) tools.append(btn("Change password", setPasswordForm));
    tools.append(btn("Edit", () => editTracker(t)), btn("Delete", () => {
      if (!confirm("Delete this tracker and its log? This can't be undone.")) return;
      trackers = trackers.filter((y) => y !== t);
      save();
      render();
    }, "qt-danger"));
    more.appendChild(tools);
    c.appendChild(more);
    return c;
  }

  function render() {
    list.innerHTML = "";
    drawLockButton();
    if (!trackers.length) list.appendChild(el("p", "qt-empty", "Nothing here yet. Tap + Add to start a counter for a habit you want to quit."));
    trackers.forEach((t) => list.appendChild(card(t)));
  }

  document.getElementById("qtAdd").onclick = () => editTracker(null);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !modal.hidden) closeModal(); });
  setInterval(() => {
    document.querySelectorAll(".qt-time[data-since]").forEach((n) => { n.textContent = span(Date.now() - Number(n.dataset.since)); });
  }, 1000);
  // Leaving the app or switching tabs locks it again
  document.addEventListener("visibilitychange", () => { if (document.hidden) lockNow(); });
  window.addEventListener("pagehide", lockNow);
  // changed in another tab
  window.addEventListener("storage", (e) => { if (e.key === KEY) { trackers = load(); render(); } });
  render();
})();
