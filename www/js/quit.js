// =====================================================
// QUIT TRACKER (Misc tab)
// Time since the last slip, longest streak, number of slips, a slip log and an "I'm tempted" button.
// Private: saved on this device only ("<email>_quitTrackers"). It is NOT in SYNC_FEATURES.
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

  let trackers = load();
  const save = () => localStorage.setItem(KEY, JSON.stringify(trackers));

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
    hideLabel.append(hide, document.createTextNode("Hide the name on the card"));
    box.appendChild(hideLabel);
    const error = el("div", "qt-error");
    box.appendChild(error);
    const row = el("div", "qt-row");
    row.append(
      btn("Save", () => {
        if (!name.value.trim()) { error.textContent = "Give it a name."; return; }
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
    c.appendChild(el("div", "qt-name", t.hidden ? "\u2022\u2022\u2022\u2022\u2022" : t.name));
    const time = el("div", "qt-time", span(now - s.since));
    time.dataset.since = String(s.since);
    c.appendChild(time);
    const line = el("div", "qt-stats");
    line.append(el("span", "", `Longest: ${span(s.longest)}`), el("span", "", `Slips: ${s.slips}`), el("span", "", `Urges beaten: ${t.passed || 0}`));
    c.appendChild(line);
    const row = el("div", "qt-row");
    row.append(btn("I'm tempted", () => tempted(t), "qt-main"), btn("I slipped", () => logSlip(t)));
    c.appendChild(row);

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
    if (!trackers.length) list.appendChild(el("p", "qt-empty", "Nothing here yet. Tap + Add to start a counter for a habit you want to quit."));
    trackers.forEach((t) => list.appendChild(card(t)));
  }

  document.getElementById("qtAdd").onclick = () => editTracker(null);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !modal.hidden) closeModal(); });
  setInterval(() => {
    document.querySelectorAll(".qt-time[data-since]").forEach((n) => { n.textContent = span(Date.now() - Number(n.dataset.since)); });
  }, 1000);
  // changed in another tab
  window.addEventListener("storage", (e) => { if (e.key === KEY) { trackers = load(); render(); } });
  render();
})();
