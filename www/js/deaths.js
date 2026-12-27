// =====================================================
// FORTNITE DEATH COUNTER (Misc tab)
// One tap per death. Shows what kills him most in the last 10 deaths, so the next thing to
// practice is picked from numbers. Synced as "deaths" (see SYNC_FEATURES).
// Saved as "<email>_fortniteDeaths": [{ id, at, cause, fix? }]
// His own reasons are saved as cause "own:<name>" and get a button once they were used.
// =====================================================
(function () {
  const KEY = localStorage.getItem("currentUserEmail") + "_fortniteDeaths";
  const WINDOW = 10; // the result looks at the last 10 deaths
  const CAUSES = [
    { id: "open", name: "Pushed in the open", fix: "Wall, cone, then shoot. Never run at them without cover." },
    { id: "long", name: "Fight too long", fix: "15 seconds and no finish? Leave the fight." },
    { id: "surprised", name: "Got surprised", fix: "Box first, then heal. Look around before you loot or heal." },
    { id: "box", name: "Lost inside a box", fix: "One small edit, one shot, then close it again." },
    { id: "mats", name: "Low mats or heals", fix: "Farm while you rotate. No fight without mats and an exit." },
    { id: "aim", name: "Missed my shots", fix: "Crosshair on them before you peek. Aim practice first tomorrow." },
  ];

  const OWN = "own:";
  const MAX_OWN_BUTTONS = 6; // the most recently used ones

  const form = document.getElementById("dcForm");
  const nameInput = document.getElementById("dcName");
  const fixInput = document.getElementById("dcFix");
  const formError = document.getElementById("dcError");
  const causesBox = document.getElementById("dcCauses");
  const result = document.getElementById("dcResult");
  const said = document.getElementById("dcSaid");
  const undo = document.getElementById("dcUndo");
  const clear = document.getElementById("dcClear");
  let ready = false;

  function load() {
    try {
      const list = JSON.parse(localStorage.getItem(KEY) || "[]");
      return Array.isArray(list) ? list.filter((d) => d && typeof d.cause === "string" && (CAUSES.some((c) => c.id === d.cause) || d.cause.length > OWN.length && d.cause.startsWith(OWN))) : [];
    } catch (e) {
      return [];
    }
  }

  // The built-in reasons plus his own, newest first
  function allCauses(list) {
    const own = new Map();
    [...list].reverse().forEach((d) => {
      if (!d.cause.startsWith(OWN)) return;
      if (!own.has(d.cause)) own.set(d.cause, { id: d.cause, name: d.cause.slice(OWN.length), fix: "" });
      if (!own.get(d.cause).fix && d.fix) own.get(d.cause).fix = String(d.fix);
    });
    return [...CAUSES, ...own.values()];
  }

  const nameOf = (id) => (CAUSES.find((c) => c.id === id) || { name: id.slice(OWN.length) }).name;

  function save(list) {
    localStorage.setItem(KEY, JSON.stringify(list));
    localStorage.setItem(KEY + "_modifiedAt", String(Date.now()));
    if (typeof syncPush === "function") syncPush();
    render();
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function mark(cause, fix) {
    const list = load();
    const death = { id: Date.now(), at: Date.now(), cause };
    if (fix) death.fix = fix;
    list.push(death);
    save(list);
    said.textContent = `Marked: ${nameOf(cause)}. Breathe, then queue again.`;
  }

  function causeButton(text, onclick, cls) {
    const b = el("button", "dc-cause" + (cls ? " " + cls : ""), text);
    b.type = "button";
    b.disabled = !ready;
    b.onclick = onclick;
    causesBox.appendChild(b);
    return b;
  }

  function drawButtons(list) {
    causesBox.innerHTML = "";
    allCauses(list).slice(0, CAUSES.length + MAX_OWN_BUTTONS).forEach((c) => causeButton(c.name, () => mark(c.id)));
    causeButton("+ Something else", () => { form.hidden = false; nameInput.focus(); form.scrollIntoView({ block: "center" }); }, "dc-other").setAttribute("aria-controls", "dcForm");
  }

  function closeForm() {
    form.reset();
    form.hidden = true;
    formError.textContent = "";
  }

  document.getElementById("dcCancel").onclick = closeForm;
  nameInput.oninput = () => { formError.textContent = ""; };
  form.onsubmit = (e) => {
    e.preventDefault();
    if (!ready) return;
    const name = nameInput.value.trim().replace(/\s+/g, " ");
    if (!name) {
      formError.textContent = "Type what killed you.";
      nameInput.focus();
      return;
    }
    // The same reason typed again (any capitals) counts with the one that exists
    const same = allCauses(load()).find((c) => c.name.toLowerCase() === name.toLowerCase());
    mark(same ? same.id : OWN + name, fixInput.value.trim());
    closeForm();
  };

  undo.onclick = () => {
    const list = load();
    const last = list.pop();
    if (!last) return;
    save(list);
    said.textContent = `Removed: ${nameOf(last.cause)}.`;
  };

  // ---------- everything as plain text, to paste into a chat ----------

  function exportText() {
    const list = load().slice().sort((a, b) => a.at - b.at);
    const causes = allCauses(list);
    const day = (at) => new Date(at).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
    const time = (at) => new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    const lines = ["My Fortnite deaths", `Total: ${list.length} (${day(list[0].at)} to ${day(list[list.length - 1].at)})`, ""];

    const last = list.slice(-WINDOW);
    lines.push(`By reason (all, then last ${last.length}):`);
    causes
      .map((c) => ({ ...c, all: list.filter((d) => d.cause === c.id).length, recent: last.filter((d) => d.cause === c.id).length }))
      .filter((c) => c.all)
      .sort((a, b) => b.all - a.all)
      .forEach((c) => {
        const own = c.id.startsWith(OWN) && c.fix ? ` | my fix: ${c.fix}` : "";
        lines.push(`- ${c.name}: ${c.all} (${Math.round((c.all / list.length) * 100)}%), ${c.recent}${own}`);
      });

    lines.push("", "Every death, in order:");
    let shown = "";
    list.forEach((d) => {
      if (day(d.at) !== shown) {
        shown = day(d.at);
        lines.push(`${shown} (${list.filter((x) => day(x.at) === shown).length})`);
      }
      lines.push(`  ${time(d.at)} ${nameOf(d.cause)}`);
    });
    return lines.join("\n");
  }

  const exportBox = document.getElementById("dcExport");
  const copyButton = document.getElementById("dcCopy");
  const textBox = document.getElementById("dcText");

  copyButton.onclick = async () => {
    const text = exportText();
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch (e) {
      // Some phones refuse that: copy from the box instead, and leave it open to copy by hand
      textBox.value = text;
      textBox.hidden = false;
      textBox.select();
      try { copied = document.execCommand("copy"); } catch (e2) { }
    }
    if (copied) textBox.hidden = true;
    copyButton.textContent = copied ? "Copied! Now paste it in the chat" : "Copy the text below";
    setTimeout(() => { copyButton.textContent = "Copy my data"; }, 4000);
  };

  clear.onclick = () => {
    if (!confirm("Delete every death you marked? This can't be undone.")) return;
    save([]);
    said.textContent = "Started over.";
  };

  function render() {
    const list = load();
    const recent = list.slice(-WINDOW);
    const count = (deaths, id) => deaths.filter((d) => d.cause === id).length;
    const rows = allCauses(list).map((c) => ({ ...c, recent: count(recent, c.id), all: count(list, c.id) }));
    const most = Math.max(...rows.map((r) => r.recent));
    const top = rows.filter((r) => r.recent === most && most > 0);

    drawButtons(list);
    undo.disabled = !ready || !list.length;
    clear.hidden = !list.length;
    exportBox.hidden = !list.length;
    textBox.hidden = true;
    clear.disabled = !ready;

    result.innerHTML = "";
    if (!list.length) {
      result.append(el("h3", "", "No deaths marked yet"), el("p", "dc-muted", `Tap one after each death. After ${WINDOW} you'll see what to fix next.`));
      return;
    }
    if (list.length < WINDOW) {
      result.append(el("h3", "", `${list.length} of ${WINDOW} deaths`), el("p", "dc-muted", `${WINDOW - list.length} more, then you'll see what to fix next.`));
    } else if (top.length === 1) {
      result.append(el("h3", "", `Fix next: ${top[0].name}`), ...(top[0].fix ? [el("p", "", top[0].fix)] : []), el("p", "dc-muted", `${most} of your last ${WINDOW} deaths.`));
    } else {
      result.append(el("h3", "", `Tie: ${top.map((t) => t.name).join(" and ")}`), el("p", "dc-muted", "Pick the one that annoys you most, or keep marking until one is ahead."));
    }
    rows.sort((a, b) => b.recent - a.recent || b.all - a.all).forEach((r) => {
      if (!r.all) return;
      const row = el("div", "dc-row" + (top.includes(r) || (r.recent === most && most > 0) ? " dc-top-cause" : ""));
      const line = el("div", "dc-line");
      line.append(el("span", "", r.name), el("span", "dc-muted", list.length > WINDOW ? `${r.recent} (${r.all} in total)` : String(r.recent)));
      const bar = el("div", "dc-bar");
      const fill = el("div");
      fill.style.width = (r.recent / recent.length) * 100 + "%";
      bar.appendChild(fill);
      row.append(line, bar);
      result.appendChild(row);
    });
  }

  // Changes from another device or tab redraw this page instead of reloading it
  (window.ascendLiveLabels = window.ascendLiveLabels || new Set()).add("deaths");
  document.addEventListener("dataPulled", render);
  window.addEventListener("storage", (e) => { if (e.key === KEY) render(); });
  render();
  // Marking waits for the first sync, so a new device can't replace the list with an empty one
  const start = () => { ready = true; render(); };
  if (typeof whenSyncReady === "function") whenSyncReady(start);
  else start();
})();
