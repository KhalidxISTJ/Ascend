// Journal: journal entries, decisions and life events (a mini-app in the Misc tab).
// Saved in localStorage as <email>_journalEntries and synced like the other features
// (see SYNC_FEATURES in supabase-config.js).
(function () {
  "use strict";

  const KEY = "journalEntries";
  const TYPES = { journal: "Journal", decision: "Decision", event: "Life event" };
  const CATEGORIES = ["Faith", "School", "Habits", "Life", "Money", "Work"];
  const MOODS = [
    ["great", "😄", "Great"],
    ["good", "🙂", "Good"],
    ["okay", "😐", "Okay"],
    ["low", "😕", "Low"],
    ["rough", "😣", "Rough"],
  ];

  let entries = [];
  const openIds = new Set(); // cards that are expanded
  let editingId = null; // null = a new entry
  let formType = "journal";
  let formMood = "";
  let draft = { text: "", decided: "", why: "", giveUp: "" };

  const $ = (id) => document.getElementById(id);

  // ---------- small helpers ----------

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function isDateStr(s) {
    return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
  }

  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  function formatDate(s) {
    if (!isDateStr(s)) return "";
    const [y, m, d] = s.split("-").map(Number);
    return `${MONTHS[m - 1].slice(0, 3)} ${d}, ${y}`;
  }

  function monthLabel(s) {
    if (!isDateStr(s)) return "Undated";
    const [y, m] = s.split("-").map(Number);
    return `${MONTHS[m - 1]} ${y}`;
  }

  function storageKey() {
    if (typeof getPrefix === "function") return getPrefix() + KEY;
    const email = localStorage.getItem("currentUserEmail");
    return (email ? email + "_" : "null_") + KEY;
  }

  // ---------- saving and loading ----------

  function load() {
    try {
      const parsed = JSON.parse(localStorage.getItem(storageKey()) || "[]");
      entries = Array.isArray(parsed) ? parsed.filter((e) => e && typeof e === "object") : [];
    } catch (err) {
      entries = [];
    }
  }

  function save() {
    const key = storageKey();
    localStorage.setItem(key, JSON.stringify(entries));
    localStorage.setItem(key + "_modifiedAt", String(Date.now()));
    if (typeof syncPush === "function") syncPush();
  }

  // ---------- finding and listing ----------

  function searchText(e) {
    return [e.title, e.text, e.decided, e.why, e.giveUp, e.reviewNote, e.category, TYPES[e.type]]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
  }

  function sortedEntries(list) {
    return list.slice().sort((a, b) => {
      const da = a.date || "";
      const db = b.date || "";
      if (da !== db) return da < db ? 1 : -1;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }

  function filteredEntries() {
    const q = $("jrSearch").value.trim().toLowerCase();
    const type = $("jrTypeFilter").value;
    const cat = $("jrCategoryFilter").value;
    return sortedEntries(entries).filter((e) => {
      if (type && e.type !== type) return false;
      if (cat && e.category !== cat) return false;
      if (q && !searchText(e).includes(q)) return false;
      return true;
    });
  }

  function dueEntries() {
    const today = todayStr();
    return sortedEntries(entries).filter((e) => isDateStr(e.reviewDate) && e.reviewDate <= today && !e.reviewedAt);
  }

  // ---------- drawing the list ----------

  function renderCategoryFilter() {
    const select = $("jrCategoryFilter");
    const current = select.value;
    const extra = [...new Set(entries.map((e) => e.category).filter((c) => c && !CATEGORIES.includes(c)))];
    select.innerHTML =
      `<option value="">All categories</option>` +
      [...CATEGORIES, ...extra].map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
    select.value = [...CATEGORIES, ...extra].includes(current) ? current : "";
  }

  function previewText(e) {
    if (e.type === "decision") return e.decided ? "Decided: " + e.decided : e.why || "";
    return e.text || "";
  }

  function field(label, value) {
    if (!value) return "";
    return `<div class="jr-label">${escapeHtml(label)}</div><div class="jr-text">${escapeHtml(value)}</div>`;
  }

  function reviewBlock(e) {
    if (!isDateStr(e.reviewDate)) return "";
    if (e.reviewedAt) {
      return (
        `<div class="jr-label">Looked back on ${escapeHtml(formatDate(e.reviewedAtDate || ""))}</div>` +
        `<div class="jr-text">${escapeHtml(e.reviewNote || "(no note)")}</div>`
      );
    }
    const due = e.reviewDate <= todayStr();
    return (
      `<div class="jr-review">` +
      `<div class="jr-label" style="margin-top:0">${due ? "Time to look back" : "Look back on " + escapeHtml(formatDate(e.reviewDate))}</div>` +
      `<textarea class="jr-review-note" placeholder="How did it turn out? Was it the right call?"></textarea>` +
      `<button type="button" class="jr-secondary" data-act="review">Mark as looked back</button>` +
      `</div>`
    );
  }

  function cardHtml(e) {
    const mood = MOODS.find((m) => m[0] === e.mood);
    const type = TYPES[e.type] ? e.type : "journal";
    const open = openIds.has(e.id);
    let body = "";
    if (type === "decision") {
      body += field("What I decided", e.decided) + field("Why", e.why) + field("What I'm giving up", e.giveUp);
    } else {
      body += field(type === "event" ? "What happened" : "Entry", e.text);
    }
    body += reviewBlock(e);
    return (
      `<article class="jr-card${open ? " open" : ""}" data-id="${escapeHtml(e.id)}" data-type="${type}">` +
      `<div class="jr-head" data-act="toggle">` +
      `<div><div class="jr-title">${escapeHtml(e.title || "(untitled)")}</div>` +
      `<div class="jr-meta"><span class="jr-badge">${TYPES[type]}</span><span>${escapeHtml(formatDate(e.date))}</span>` +
      (e.category ? `<span class="jr-chip">${escapeHtml(e.category)}</span>` : "") +
      (mood ? `<span title="${mood[2]}">${mood[1]}</span>` : "") +
      `</div></div><span aria-hidden="true">${open ? "▴" : "▾"}</span></div>` +
      `<div class="jr-preview">${escapeHtml(previewText(e))}</div>` +
      `<div class="jr-body">${body}` +
      `<div class="jr-actions"><button type="button" class="jr-secondary" data-act="edit">Edit</button>` +
      `<button type="button" class="jr-danger" data-act="delete">Delete</button></div></div>` +
      `</article>`
    );
  }

  function render() {
    renderCategoryFilter();

    const due = dueEntries();
    const dueBox = $("jrDue");
    if (due.length) {
      dueBox.hidden = false;
      dueBox.innerHTML = `<h3>Time to look back (${due.length})</h3>` + due.map(cardHtml).join("");
    } else {
      dueBox.hidden = true;
      dueBox.innerHTML = "";
    }

    const list = filteredEntries();
    $("jrCount").textContent = entries.length
      ? list.length === entries.length
        ? `${entries.length} ${entries.length === 1 ? "entry" : "entries"}`
        : `${list.length} of ${entries.length} entries`
      : "";

    if (!entries.length) {
      $("jrList").innerHTML = `<div class="jr-empty">Nothing here yet.<br>Tap “+ New entry” to write your first journal entry, decision or life event.</div>`;
      return;
    }
    if (!list.length) {
      $("jrList").innerHTML = `<div class="jr-empty">No entries match your search or filters.</div>`;
      return;
    }
    let html = "";
    let lastMonth = "";
    list.forEach((e) => {
      const month = monthLabel(e.date);
      if (month !== lastMonth) {
        html += `<div class="jr-month">${escapeHtml(month)}</div>`;
        lastMonth = month;
      }
      html += cardHtml(e);
    });
    $("jrList").innerHTML = html;
  }

  // ---------- card clicks ----------

  function onCardClick(event) {
    const actEl = event.target.closest("[data-act]");
    if (!actEl) return;
    const card = actEl.closest(".jr-card");
    if (!card) return;
    const id = card.dataset.id;
    const entry = entries.find((e) => String(e.id) === id);
    if (!entry) return;
    const act = actEl.dataset.act;

    if (act === "toggle") {
      if (openIds.has(entry.id)) openIds.delete(entry.id);
      else openIds.add(entry.id);
      render();
    } else if (act === "edit") {
      openForm(entry);
    } else if (act === "delete") {
      if (confirm(`Delete "${entry.title || "this entry"}"? This can't be undone.`)) {
        entries = entries.filter((e) => e !== entry);
        openIds.delete(entry.id);
        save();
        render();
      }
    } else if (act === "review") {
      const note = card.querySelector(".jr-review-note");
      entry.reviewNote = note ? note.value.trim() : "";
      entry.reviewedAt = Date.now();
      entry.reviewedAtDate = todayStr();
      entry.updatedAt = Date.now();
      save();
      render();
    }
  }

  // ---------- the new / edit form ----------

  function typeFieldsHtml() {
    if (formType === "decision") {
      return (
        `<label for="jrDecided">What I decided</label><textarea id="jrDecided" maxlength="2000"></textarea>` +
        `<label for="jrWhy">Why</label><textarea id="jrWhy" maxlength="4000"></textarea>` +
        `<label for="jrGiveUp">What I'm giving up</label><textarea id="jrGiveUp" maxlength="2000"></textarea>`
      );
    }
    const label = formType === "event" ? "What happened" : "What's on your mind?";
    return `<label for="jrText">${label}</label><textarea id="jrText" maxlength="10000"></textarea>`;
  }

  function fillTypeFields() {
    const box = $("jrTypeFields");
    box.innerHTML = typeFieldsHtml();
    if (formType === "decision") {
      $("jrDecided").value = draft.decided;
      $("jrWhy").value = draft.why;
      $("jrGiveUp").value = draft.giveUp;
    } else {
      $("jrText").value = draft.text;
    }
  }

  function captureDraft() {
    if ($("jrText")) draft.text = $("jrText").value;
    if ($("jrDecided")) draft.decided = $("jrDecided").value;
    if ($("jrWhy")) draft.why = $("jrWhy").value;
    if ($("jrGiveUp")) draft.giveUp = $("jrGiveUp").value;
  }

  function markFormButtons() {
    document.querySelectorAll("#jrForm .jr-types button").forEach((b) => b.classList.toggle("on", b.dataset.type === formType));
    document.querySelectorAll("#jrForm .jr-moods button").forEach((b) => b.classList.toggle("on", b.dataset.mood === formMood));
  }

  function openForm(entry) {
    editingId = entry ? entry.id : null;
    formType = entry && TYPES[entry.type] ? entry.type : "journal";
    formMood = entry && entry.mood ? entry.mood : "";
    draft = {
      text: entry ? entry.text || "" : "",
      decided: entry ? entry.decided || "" : "",
      why: entry ? entry.why || "" : "",
      giveUp: entry ? entry.giveUp || "" : "",
    };
    const cats = [...CATEGORIES];
    if (entry && entry.category && !cats.includes(entry.category)) cats.push(entry.category);

    $("jrForm").innerHTML =
      `<h3>${entry ? "Edit entry" : "New entry"}</h3>` +
      `<div class="jr-types">` +
      Object.keys(TYPES).map((t) => `<button type="button" data-type="${t}">${TYPES[t]}</button>`).join("") +
      `</div>` +
      `<label for="jrTitle">Title</label><input id="jrTitle" type="text" maxlength="120" />` +
      `<label for="jrDate">Date</label><input id="jrDate" type="date" />` +
      `<div id="jrTypeFields"></div>` +
      `<label for="jrCategory">Category</label><select id="jrCategory"><option value="">None</option>` +
      cats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("") +
      `</select>` +
      `<label>Mood</label><div class="jr-moods">` +
      MOODS.map((m) => `<button type="button" data-mood="${m[0]}" title="${m[2]}" aria-label="${m[2]}">${m[1]}</button>`).join("") +
      `</div>` +
      `<label for="jrReview">Look back on (optional)</label><input id="jrReview" type="date" />` +
      `<div id="jrError" class="jr-error" role="alert"></div>` +
      `<div class="jr-form-actions"><button type="button" class="jr-secondary" id="jrCancel">Cancel</button>` +
      `<button type="submit" class="jr-primary" id="jrSave">Save</button></div>`;

    $("jrTitle").value = entry ? entry.title || "" : "";
    $("jrDate").value = entry && isDateStr(entry.date) ? entry.date : todayStr();
    $("jrCategory").value = entry && entry.category ? entry.category : "";
    $("jrReview").value = entry && isDateStr(entry.reviewDate) ? entry.reviewDate : "";
    fillTypeFields();
    markFormButtons();
    $("jrModal").hidden = false;
    $("jrTitle").focus();
  }

  function closeForm() {
    $("jrModal").hidden = true;
    $("jrForm").innerHTML = "";
    editingId = null;
  }

  function onFormClick(event) {
    const typeBtn = event.target.closest(".jr-types button");
    const moodBtn = event.target.closest(".jr-moods button");
    if (typeBtn) {
      captureDraft();
      formType = typeBtn.dataset.type;
      fillTypeFields();
      markFormButtons();
    } else if (moodBtn) {
      formMood = formMood === moodBtn.dataset.mood ? "" : moodBtn.dataset.mood; // tap again to clear
      markFormButtons();
    } else if (event.target.id === "jrCancel") {
      closeForm();
    }
  }

  function showError(message) {
    $("jrError").textContent = message;
  }

  function onFormSubmit(event) {
    event.preventDefault();
    captureDraft();

    const date = $("jrDate").value;
    const reviewDate = $("jrReview").value;
    let title = $("jrTitle").value.trim();
    const main = formType === "decision" ? draft.decided.trim() || draft.why.trim() : draft.text.trim();

    if (!isDateStr(date)) return showError("Pick a date.");
    if (!title && !main) return showError("Add a title or write something first.");
    if (reviewDate && !isDateStr(reviewDate)) return showError("The look-back date is not valid.");
    if (reviewDate && reviewDate < date) return showError("The look-back date can't be before the entry date.");
    if (!title) title = main.length > 50 ? main.slice(0, 50).trim() + "…" : main;

    const fields = {
      type: formType,
      title,
      date,
      category: $("jrCategory").value,
      mood: formMood,
      reviewDate: reviewDate || "",
      text: formType === "decision" ? "" : draft.text.trim(),
      decided: formType === "decision" ? draft.decided.trim() : "",
      why: formType === "decision" ? draft.why.trim() : "",
      giveUp: formType === "decision" ? draft.giveUp.trim() : "",
      updatedAt: Date.now(),
    };

    if (editingId === null) {
      let id = Date.now();
      while (entries.some((e) => e.id === id)) id += 1;
      entries.push({ id, createdAt: Date.now(), ...fields });
      openIds.add(id);
    } else {
      const existing = entries.find((e) => e.id === editingId);
      if (!existing) return closeForm();
      // a new look-back date starts a fresh look-back
      if (existing.reviewDate !== fields.reviewDate) {
        existing.reviewedAt = 0;
        existing.reviewedAtDate = "";
        existing.reviewNote = "";
      }
      Object.assign(existing, fields);
    }
    save();
    closeForm();
    render();
  }

  // ---------- start up ----------

  function init() {
    $("jrNewBtn").addEventListener("click", () => openForm(null));
    $("jrList").addEventListener("click", onCardClick);
    $("jrDue").addEventListener("click", onCardClick);
    ["jrSearch", "jrTypeFilter", "jrCategoryFilter"].forEach((id) => {
      $(id).addEventListener("input", render);
      $(id).addEventListener("change", render);
    });
    $("jrForm").addEventListener("click", onFormClick);
    $("jrForm").addEventListener("submit", onFormSubmit);
    $("jrModal").addEventListener("click", (event) => {
      if (event.target === $("jrModal")) closeForm();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !$("jrModal").hidden) closeForm();
    });

    load();
    render();

    // cloud data arrived (or another device changed it): reload from storage
    document.addEventListener("dataPulled", (event) => {
      const changed = event.detail && event.detail.changed;
      if (Array.isArray(changed) && changed.includes("journal")) {
        load();
        render();
      }
    });
    if (typeof whenSyncReady === "function") {
      whenSyncReady(() => {
        load();
        render();
      });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
