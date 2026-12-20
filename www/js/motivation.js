// Emotions (the old "Motivation" mini-app): pick how you feel, see what you saved for it.
// Three levels: emotions -> items saved for one emotion -> one item.
// Saved in localStorage as <email>_motivationEntries and synced (SYNC_FEATURES.motivation).
(function () {
  "use strict";

  const KEY = "motivationEntries";
  const TYPES = {
    quote: { icon: "💬", label: "Quote" },
    video: { icon: "▶️", label: "Video" },
    link: { icon: "🔗", label: "Link" },
    note: { icon: "📝", label: "Note" },
  };
  const ICONS = ["🌊", "🔋", "🎯", "😵‍💫", "🌧️", "🔥", "💪", "😰", "😔", "🌟", "💡", "🧘"];
  const DEFAULT_EMOTIONS = [
    { id: "urge", name: "Urge", icon: "🌊" },
    { id: "low-motivation", name: "Low motivation", icon: "🔋" },
    { id: "focus", name: "Need to focus/distracted", icon: "🎯" },
    { id: "overwhelmed", name: "Overwhelmed", icon: "😵‍💫" },
    { id: "down", name: "Losing passion/hope/down", icon: "🌧️" },
  ];

  let data = { emotions: [], items: [] };
  let nav = { name: "home", depth: 0 };
  let searchQuery = "";
  let lastRandomId = null;

  // form state
  let formKind = ""; // "item" | "emotion"
  let editingId = null;
  let itemType = "quote";
  let itemDraft = { title: "", text: "", url: "" };
  let emotionIcon = ICONS[0];

  const $ = (id) => document.getElementById(id);

  // ---------- helpers ----------

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function cleanUrl(raw) {
    let value = String(raw || "").trim();
    if (!value) return "";
    if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) value = "https://" + value;
    try {
      const url = new URL(value);
      if (url.protocol !== "http:" && url.protocol !== "https:") return "";
      return url.href;
    } catch (err) {
      return "";
    }
  }

  function openUrl(url) {
    const safe = cleanUrl(url);
    if (!safe) return;
    const browser = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Browser;
    if (browser && typeof browser.open === "function") {
      browser.open({ url: safe });
    } else {
      window.open(safe, "_blank", "noopener");
    }
  }

  function storageKey() {
    if (typeof getPrefix === "function") return getPrefix() + KEY;
    const email = localStorage.getItem("currentUserEmail");
    return (email ? email + "_" : "null_") + KEY;
  }

  function newId(list) {
    let id = Date.now();
    while (list.some((x) => x.id === id)) id += 1;
    return id;
  }

  // ---------- saving and loading ----------

  // Things saved by the very first version of this page (unprefixed, not synced).
  function oldVersionData() {
    let names = [];
    let content = {};
    try {
      names = JSON.parse(localStorage.getItem("customFeelings")) || [];
      content = JSON.parse(localStorage.getItem("feelingContent")) || {};
    } catch (err) {
      return { names: [], content: {} };
    }
    return { names: Array.isArray(names) ? names : [], content: content && typeof content === "object" ? content : {} };
  }

  function seedData() {
    const seeded = { emotions: DEFAULT_EMOTIONS.map((e) => ({ ...e })), items: [] };
    const old = oldVersionData();
    const findOrAdd = (name) => {
      const clean = String(name || "").trim();
      if (!clean) return null;
      let emotion = seeded.emotions.find((e) => e.name.toLowerCase() === clean.toLowerCase());
      if (!emotion) {
        emotion = { id: "old-" + seeded.emotions.length + "-" + clean.toLowerCase().replace(/[^a-z0-9]+/g, "-"), name: clean, icon: "💭" };
        seeded.emotions.push(emotion);
      }
      return emotion;
    };
    old.names.forEach(findOrAdd);
    let counter = 0;
    Object.keys(old.content).forEach((name) => {
      const emotion = findOrAdd(name);
      const list = Array.isArray(old.content[name]) ? old.content[name] : [];
      if (!emotion) return;
      list.forEach((text) => {
        const body = String(text || "").trim();
        if (!body) return;
        counter += 1;
        seeded.items.push({
          id: 1000 + counter,
          emotionId: emotion.id,
          type: "note",
          title: body.length > 40 ? body.slice(0, 40).trim() + "…" : body,
          text: body,
          url: "",
          createdAt: counter,
        });
      });
    });
    return seeded;
  }

  function load() {
    let stored = null;
    try {
      stored = JSON.parse(localStorage.getItem(storageKey()));
    } catch (err) {
      stored = null;
    }
    if (stored && typeof stored === "object" && !Array.isArray(stored) && Array.isArray(stored.emotions)) {
      data = {
        emotions: stored.emotions.filter((e) => e && e.id !== undefined && e.name),
        items: Array.isArray(stored.items) ? stored.items.filter((i) => i && i.emotionId !== undefined) : [],
      };
    } else {
      // Nothing saved yet: show the starting emotions, but do NOT save them until the first change,
      // so this device can't overwrite data another device already put in the cloud.
      data = seedData();
    }
  }

  function save() {
    const key = storageKey();
    localStorage.setItem(key, JSON.stringify(data));
    localStorage.setItem(key + "_modifiedAt", String(Date.now()));
    if (typeof syncPush === "function") syncPush();
  }

  // ---------- lookups ----------

  const emotionById = (id) => data.emotions.find((e) => String(e.id) === String(id));
  const itemById = (id) => data.items.find((i) => String(i.id) === String(id));
  const itemsOf = (emotionId) => data.items.filter((i) => String(i.emotionId) === String(emotionId));

  function itemMatches(item, q) {
    const emotion = emotionById(item.emotionId);
    return [item.title, item.text, item.url, emotion ? emotion.name : "", TYPES[item.type] ? TYPES[item.type].label : ""]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(q);
  }

  // ---------- navigation (works with the phone's back button) ----------

  function go(view, replace) {
    const depth = replace ? nav.depth : nav.depth + 1;
    nav = { ...view, depth };
    try {
      if (replace) history.replaceState(nav, "");
      else history.pushState(nav, "");
    } catch (err) {
      // history not available: the page still works, just without the back-button trail
    }
    render();
  }

  function goBack() {
    if (nav.depth > 0) {
      history.back();
    } else if (nav.name === "item") {
      const item = itemById(nav.itemId);
      go(item ? { name: "emotion", emotionId: item.emotionId } : { name: "home" }, true);
    } else {
      go({ name: "home" }, true);
    }
  }

  // After deleting what we are looking at: step back like the back button does (so the history
  // trail has no duplicate page), or go to `fallback` when there is nothing to step back to.
  function leaveAfterDelete(fallback) {
    if (nav.depth > 0) history.back();
    else go(fallback, true);
  }

  window.addEventListener("popstate", (event) => {
    nav = event.state && event.state.name ? event.state : { name: "home", depth: 0 };
    render();
  });

  // ---------- drawing ----------

  function tileHtml(e) {
    const n = itemsOf(e.id).length;
    return (
      `<button type="button" class="em-tile" data-act="open-emotion" data-id="${escapeHtml(e.id)}">` +
      `<span class="em-tile-icon">${escapeHtml(e.icon || "💭")}</span>` +
      `<span class="em-tile-name">${escapeHtml(e.name).replace(/\//g, "/<wbr>")}</span>` +
      `<span class="em-tile-count">${n} ${n === 1 ? "item" : "items"}</span></button>`
    );
  }

  function rowHtml(item, showEmotion) {
    const t = TYPES[item.type] || TYPES.note;
    const emotion = emotionById(item.emotionId);
    const sub = item.type === "video" || item.type === "link" ? item.url || item.text : item.text;
    return (
      `<button type="button" class="em-row" data-act="open-item" data-id="${escapeHtml(item.id)}">` +
      `<span class="em-row-icon">${t.icon}</span>` +
      `<span class="em-row-main"><span class="em-row-title">${escapeHtml(item.title)}</span>` +
      `<span class="em-row-sub" style="display:block">${escapeHtml(sub || "")}</span></span>` +
      (showEmotion && emotion ? `<span class="em-chip">${escapeHtml(emotion.name)}</span>` : "") +
      `</button>`
    );
  }

  function renderHomeBody() {
    const q = searchQuery.trim().toLowerCase();
    const body = $("emHomeBody");
    if (!body) return;
    if (!q) {
      body.innerHTML =
        `<div class="em-grid">` +
        data.emotions.map(tileHtml).join("") +
        `<button type="button" class="em-tile em-add" data-act="add-emotion"><span class="em-tile-icon">＋</span><span class="em-tile-name">Add emotion</span></button>` +
        `</div>`;
      return;
    }
    const emotions = data.emotions.filter((e) => e.name.toLowerCase().includes(q));
    const items = data.items.filter((i) => itemMatches(i, q));
    if (!emotions.length && !items.length) {
      body.innerHTML = `<div class="em-empty">Nothing found for “${escapeHtml(searchQuery.trim())}”.</div>`;
      return;
    }
    body.innerHTML =
      (emotions.length ? `<div class="em-grid" style="margin-bottom:14px">${emotions.map(tileHtml).join("")}</div>` : "") +
      items.map((i) => rowHtml(i, true)).join("");
  }

  function renderHome() {
    $("emTop").innerHTML = `<h2>Emotions</h2>`;
    $("emView").innerHTML =
      `<input id="emSearch" class="em-search" type="search" placeholder="Search everything you saved..." value="${escapeHtml(searchQuery)}" />` +
      `<div id="emHomeBody"></div>`;
    $("emSearch").addEventListener("input", () => {
      searchQuery = $("emSearch").value;
      renderHomeBody();
    });
    renderHomeBody();
  }

  function renderEmotion(emotion) {
    const items = itemsOf(emotion.id).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    $("emTop").innerHTML =
      `<button type="button" class="em-back" data-act="back" aria-label="Back">←</button>` +
      `<h2>${escapeHtml(emotion.icon || "💭")} ${escapeHtml(emotion.name)}</h2>` +
      `<button type="button" class="em-secondary" data-act="edit-emotion">Edit</button>`;
    $("emView").innerHTML =
      `<div class="em-actions"><button type="button" class="em-primary" data-act="add-item">+ Add item</button>` +
      (items.length ? `<button type="button" class="em-secondary" data-act="random">🎲 Random one</button>` : "") +
      `</div>` +
      (items.length
        ? items.map((i) => rowHtml(i, false)).join("")
        : `<div class="em-empty">Nothing saved for this yet.<br>Add a quote, a video, a link or a note that helps when you feel this way.</div>`);
  }

  function linkBlock(item) {
    if (item.type !== "video" && item.type !== "link") return "";
    const safe = cleanUrl(item.url);
    if (!safe) return item.url ? `<div class="em-link-url">${escapeHtml(item.url)}</div>` : "";
    return (
      `<button type="button" class="em-link" data-act="open-url" data-url="${escapeHtml(safe)}">${item.type === "video" ? "▶️ Open video" : "🔗 Open link"}</button>` +
      `<div class="em-link-url">${escapeHtml(safe)}</div>`
    );
  }

  function renderItem(item) {
    const t = TYPES[item.type] || TYPES.note;
    const emotion = emotionById(item.emotionId);
    $("emTop").innerHTML =
      `<button type="button" class="em-back" data-act="back" aria-label="Back">←</button>` +
      `<h2>${emotion ? escapeHtml(emotion.icon || "💭") + " " + escapeHtml(emotion.name) : "Item"}</h2>`;
    $("emView").innerHTML =
      `<div class="em-card"><div class="em-card-type">${t.icon} ${t.label}</div>` +
      `<h3>${escapeHtml(item.title)}</h3>` +
      (item.text ? `<div class="em-card-text">${escapeHtml(item.text)}</div>` : "") +
      linkBlock(item) +
      `<div class="em-card-actions">` +
      (nav.random ? `<button type="button" class="em-primary" data-act="random">🎲 Another one</button>` : "") +
      `<button type="button" class="em-secondary" data-act="edit-item">Edit</button>` +
      `<button type="button" class="em-danger" data-act="delete-item">Delete</button></div></div>`;
  }

  function render() {
    if (nav.name === "emotion") {
      const emotion = emotionById(nav.emotionId);
      if (emotion) return renderEmotion(emotion);
    } else if (nav.name === "item") {
      const item = itemById(nav.itemId);
      if (item) return renderItem(item);
    }
    nav = { name: "home", depth: nav.depth };
    renderHome();
  }

  // ---------- clicks on the page ----------

  function pickRandom(emotionId) {
    const items = itemsOf(emotionId);
    if (!items.length) return;
    let pool = items.filter((i) => i.id !== lastRandomId);
    if (!pool.length) pool = items;
    const choice = pool[Math.floor(Math.random() * pool.length)];
    lastRandomId = choice.id;
    go({ name: "item", itemId: choice.id, random: true }, nav.name === "item" && nav.random);
  }

  function onPageClick(event) {
    const el = event.target.closest("[data-act]");
    if (!el || event.target.closest("#emModal")) return;
    const act = el.dataset.act;
    if (act === "back") goBack();
    else if (act === "open-emotion") go({ name: "emotion", emotionId: el.dataset.id });
    else if (act === "open-item") go({ name: "item", itemId: el.dataset.id });
    else if (act === "add-emotion") openEmotionForm(null);
    else if (act === "edit-emotion") openEmotionForm(emotionById(nav.emotionId));
    else if (act === "add-item") openItemForm(null, nav.name === "emotion" ? nav.emotionId : "");
    else if (act === "edit-item") openItemForm(itemById(nav.itemId));
    else if (act === "random") {
      const emotionId = nav.name === "emotion" ? nav.emotionId : (itemById(nav.itemId) || {}).emotionId;
      if (emotionId !== undefined) pickRandom(emotionId);
    } else if (act === "open-url") openUrl(el.dataset.url);
    else if (act === "delete-item") {
      const item = itemById(nav.itemId);
      if (item && confirm(`Delete "${item.title}"? This can't be undone.`)) {
        data.items = data.items.filter((i) => i !== item);
        save();
        leaveAfterDelete({ name: "emotion", emotionId: item.emotionId });
      }
    }
  }

  // ---------- forms ----------

  function showModal() {
    $("emModal").hidden = false;
  }

  function closeForm() {
    $("emModal").hidden = true;
    $("emForm").innerHTML = "";
    formKind = "";
    editingId = null;
  }

  function setError(message) {
    $("emError").textContent = message;
  }

  // -- item form --

  function itemFieldsHtml() {
    if (itemType === "video" || itemType === "link") {
      return (
        `<label for="emUrl">Link</label><input id="emUrl" type="url" placeholder="https://..." />` +
        `<label for="emText">Why it helps (optional)</label><textarea id="emText"></textarea>`
      );
    }
    return `<label for="emText">${itemType === "quote" ? "The quote" : "The note"}</label><textarea id="emText"></textarea>`;
  }

  function fillItemFields() {
    $("emItemFields").innerHTML = itemFieldsHtml();
    $("emText").value = itemDraft.text;
    if ($("emUrl")) $("emUrl").value = itemDraft.url;
  }

  function captureItemDraft() {
    if ($("emTitle")) itemDraft.title = $("emTitle").value;
    if ($("emText")) itemDraft.text = $("emText").value;
    if ($("emUrl")) itemDraft.url = $("emUrl").value;
  }

  function markTypeButtons() {
    document.querySelectorAll("#emForm .em-types button").forEach((b) => b.classList.toggle("on", b.dataset.type === itemType));
  }

  function openItemForm(item, presetEmotionId) {
    formKind = "item";
    editingId = item ? item.id : null;
    itemType = item && TYPES[item.type] ? item.type : "quote";
    itemDraft = { title: item ? item.title || "" : "", text: item ? item.text || "" : "", url: item ? item.url || "" : "" };
    const emotionId = item ? item.emotionId : presetEmotionId || (data.emotions[0] ? data.emotions[0].id : "");
    $("emForm").innerHTML =
      `<h3>${item ? "Edit item" : "New item"}</h3>` +
      `<div class="em-types">` +
      Object.keys(TYPES).map((k) => `<button type="button" data-type="${k}">${TYPES[k].icon} ${TYPES[k].label}</button>`).join("") +
      `</div>` +
      `<label for="emEmotion">For when I feel</label><select id="emEmotion">` +
      data.emotions.map((e) => `<option value="${escapeHtml(e.id)}">${escapeHtml((e.icon || "") + " " + e.name)}</option>`).join("") +
      `</select>` +
      `<label for="emTitle">Title</label><input id="emTitle" type="text" maxlength="120" />` +
      `<div id="emItemFields"></div>` +
      `<div id="emError" class="em-error" role="alert"></div>` +
      `<div class="em-form-actions"><button type="button" class="em-secondary" data-act="cancel">Cancel</button>` +
      `<button type="submit" class="em-primary">Save</button></div>`;
    $("emEmotion").value = String(emotionId);
    $("emTitle").value = itemDraft.title;
    fillItemFields();
    markTypeButtons();
    showModal();
    $("emTitle").focus();
  }

  function submitItem() {
    captureItemDraft();
    const emotionId = $("emEmotion").value;
    const text = itemDraft.text.trim();
    let title = itemDraft.title.trim();
    let url = "";
    if (!emotionById(emotionId)) return setError("Pick an emotion.");
    if (itemType === "video" || itemType === "link") {
      url = cleanUrl(itemDraft.url);
      if (!url) return setError("Enter a valid link (it must start with http or https).");
    } else if (!text) {
      return setError(itemType === "quote" ? "Write the quote first." : "Write the note first.");
    }
    if (!title) {
      const base = text || url;
      title = base.length > 40 ? base.slice(0, 40).trim() + "…" : base;
    }
    const fields = { emotionId: data.emotions.find((e) => String(e.id) === String(emotionId)).id, type: itemType, title, text, url };
    if (editingId === null) {
      data.items.push({ id: newId(data.items), createdAt: Date.now(), ...fields });
    } else {
      const existing = data.items.find((i) => i.id === editingId);
      if (!existing) return closeForm();
      Object.assign(existing, fields);
    }
    save();
    closeForm();
    render();
  }

  // -- emotion form --

  function openEmotionForm(emotion) {
    formKind = "emotion";
    editingId = emotion ? emotion.id : null;
    emotionIcon = emotion && emotion.icon ? emotion.icon : ICONS[0];
    const icons = ICONS.includes(emotionIcon) ? ICONS : [emotionIcon, ...ICONS];
    $("emForm").innerHTML =
      `<h3>${emotion ? "Edit emotion" : "New emotion"}</h3>` +
      `<label for="emName">Name</label><input id="emName" type="text" maxlength="40" />` +
      `<label>Icon</label><div class="em-icons">` +
      icons.map((i) => `<button type="button" data-icon="${escapeHtml(i)}">${i}</button>`).join("") +
      `</div>` +
      `<div id="emError" class="em-error" role="alert"></div>` +
      `<div class="em-form-actions">` +
      (emotion ? `<button type="button" class="em-danger" data-act="delete-emotion">Delete</button>` : "") +
      `<button type="button" class="em-secondary" data-act="cancel">Cancel</button>` +
      `<button type="submit" class="em-primary">Save</button></div>`;
    $("emName").value = emotion ? emotion.name : "";
    markIcons();
    showModal();
    $("emName").focus();
  }

  function markIcons() {
    document.querySelectorAll("#emForm .em-icons button").forEach((b) => b.classList.toggle("on", b.dataset.icon === emotionIcon));
  }

  function submitEmotion() {
    const name = $("emName").value.trim();
    if (!name) return setError("Give it a name.");
    if (data.emotions.some((e) => e.id !== editingId && e.name.toLowerCase() === name.toLowerCase())) {
      return setError("You already have an emotion with that name.");
    }
    if (editingId === null) {
      let id = "e" + Date.now();
      while (emotionById(id)) id += "x";
      data.emotions.push({ id, name, icon: emotionIcon });
    } else {
      const existing = emotionById(editingId);
      if (!existing) return closeForm();
      existing.name = name;
      existing.icon = emotionIcon;
    }
    save();
    closeForm();
    render();
  }

  function deleteEmotion() {
    const emotion = emotionById(editingId);
    if (!emotion) return;
    const n = itemsOf(emotion.id).length;
    const message = n
      ? `Delete "${emotion.name}" and the ${n} ${n === 1 ? "item" : "items"} saved in it? This can't be undone.`
      : `Delete "${emotion.name}"? This can't be undone.`;
    if (!confirm(message)) return;
    data.items = data.items.filter((i) => String(i.emotionId) !== String(emotion.id));
    data.emotions = data.emotions.filter((e) => e !== emotion);
    save();
    closeForm();
    leaveAfterDelete({ name: "home" });
  }

  // -- form events --

  function onFormClick(event) {
    const typeBtn = event.target.closest(".em-types button");
    const iconBtn = event.target.closest(".em-icons button");
    const act = event.target.closest("[data-act]");
    if (typeBtn) {
      captureItemDraft();
      itemType = typeBtn.dataset.type;
      fillItemFields();
      markTypeButtons();
    } else if (iconBtn) {
      emotionIcon = iconBtn.dataset.icon;
      markIcons();
    } else if (act && act.dataset.act === "cancel") {
      closeForm();
    } else if (act && act.dataset.act === "delete-emotion") {
      deleteEmotion();
    }
  }

  function onFormSubmit(event) {
    event.preventDefault();
    if (formKind === "item") submitItem();
    else if (formKind === "emotion") submitEmotion();
  }

  // ---------- start up ----------

  function init() {
    document.querySelector("main").addEventListener("click", onPageClick);
    $("emForm").addEventListener("click", onFormClick);
    $("emForm").addEventListener("submit", onFormSubmit);
    $("emModal").addEventListener("click", (event) => {
      if (event.target === $("emModal")) closeForm();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !$("emModal").hidden) closeForm();
    });

    load();
    try {
      history.replaceState(nav, "");
    } catch (err) {
      // fine
    }
    render();

    const reload = () => {
      load();
      render();
    };
    document.addEventListener("dataPulled", (event) => {
      const changed = event.detail && event.detail.changed;
      if (Array.isArray(changed) && changed.includes("motivation") && $("emModal").hidden) reload();
    });
    if (typeof whenSyncReady === "function") {
      whenSyncReady(() => {
        if ($("emModal").hidden) reload();
      });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
