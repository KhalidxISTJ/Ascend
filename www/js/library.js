/* =========================================================
   ASCEND LIBRARY — WITH SECTION STATE + FOLDER VIEW
========================================================= */

(() => {
  "use strict";

  /* =======================================================
     STORAGE
  ======================================================= */

  // Resolved fresh on every call instead of once at script-load time.
  // Reading it once at the top was the Library sync bug: this script can
  // evaluate before Supabase finishes restoring the signed-in session, so
  // currentUserEmail could still be null here, locking the whole page onto
  // "null_ascendLibrary" even after sign-in resolved a moment later.
  function getStorageKey() {
    const currentUser = localStorage.getItem("currentUserEmail");
    return currentUser + "_ascendLibrary";
  }

  let library = {
    sections: [],
    pages: [],
    selectedPageId: null,
    trash: [],
  };

  window.quill = null;
  const history = [];
  let historyIndex = -1;
  let isRestoringHistory = false;

  // Font sizes the toolbar offers. They MUST carry a unit ("24px"): the style
  // attributor writes the value straight into CSS, and "24" is not valid CSS.
  const FONT_SIZES = ["10px", "12px", "14px", "16px", "18px", "24px", "36px", "48px", "72px"];



  /* =======================================================
     DOM
  ======================================================= */

  const pageList = document.getElementById("libraryPageList");
  const emptyState = document.getElementById("libraryEmptyState");
  const pageView = document.getElementById("libraryPageView");
  const pageTitle = document.getElementById("libraryPageTitle");
  const newPageBtn = document.getElementById("newLibraryPageBtn");
  const newSubpageBtn = document.getElementById("newLibrarySubpageBtn");
  const deletePageBtn = document.getElementById("deleteLibraryPageBtn");
  const undoBtn = document.getElementById("libraryUndoBtn");
  const redoBtn = document.getElementById("libraryRedoBtn");
  const searchBtn = document.getElementById("librarySearchBtn");
  const searchBar = document.getElementById("librarySearchBar");
  const searchInput = document.getElementById("librarySearchInput");
  const searchCount = document.getElementById("librarySearchCount");
  const searchClose = document.getElementById("librarySearchClose");



  let saveDebounceTimer = null;

  function debouncedSaveCurrentPage() {
    if (saveDebounceTimer) clearTimeout(saveDebounceTimer);
    saveDebounceTimer = setTimeout(() => {
      saveDebounceTimer = null;
      saveCurrentPage();
    }, 1000);
  }

  function flushPendingSave() {
    if (saveDebounceTimer) {
      clearTimeout(saveDebounceTimer);
      saveDebounceTimer = null;
      saveCurrentPage();
    }
  }

  /* =======================================================
     INITIALIZATION
  ======================================================= */

  function init() {
    const container = document.getElementById("editor-container");
    if (!container) {
      console.error("Ascend Library: #editor-container not found.");
      return;
    }

    console.log("Init started");

    runLegacyLibraryMigration();
    loadLibrary();
    if (purgeOldTrash()) saveLibrary();
    libraryReady = true;

    console.log("Library loaded:", library);

    if (library.sections.length === 0) {
      const defaultSection = {
        id: createId(),
        title: "📁 Uncategorized",
        pages: library.pages.map((p) => p.id),
      };
      library.sections.push(defaultSection);
      localStorage.setItem(getStorageKey(), JSON.stringify(library)); // local only — don't push an empty default
    }

    const Size = Quill.import("attributors/style/size");
    Size.whitelist = FONT_SIZES;
    Quill.register(Size, true);

    window.quill = new Quill(container, {
      theme: "snow",
      modules: {
        // userOnly: loading a page (setContents) is not an undo step, so
        // Ctrl+Z can never pull in the previously opened page's text.
        history: { delay: 1000, maxStack: 200, userOnly: true },
        toolbar: {
          container: [
            [{ header: [1, 2, 3, false] }],
            [{ size: [false].concat(FONT_SIZES) }],
            ["bold", "italic", "underline", "strike"],
            [{ color: [] }, { background: [] }],
            [{ list: "ordered" }, { list: "bullet" }, { list: "check" }],
            [{ align: [] }],
            ["link", "image", "code-block"],
            ["clean"],
          ],
        },
      },
      placeholder: "Start writing...",
    });

    setupInlineChecklist();

    console.log("Quill initialized");

    window.quill.on("text-change", () => {
      if (!isRestoringHistory) {
        debouncedSaveCurrentPage();
      }
    });

    bindEvents();
    setupDragAndDrop();
    setupTrash();
    renderPageList();

    if (openPageFromUrl()) {
      // a quest's "Open page" link took us straight to a page
    } else if (library.selectedPageId) {
      openPage(library.selectedPageId, false, true);
    } else if (library.pages.length > 0) {
      openPage(library.pages[0].id, false, true);
    } else {
      showEmptyState();
    }

    updateTrashButton();
    console.log("Init complete");
  }

  /* =======================================================
     OPEN A PAGE FROM A LINK (library.html?page=<id>)
  ======================================================= */

  function openPageFromUrl() {
    let id = null;
    try {
      id = new URLSearchParams(window.location.search).get("page");
    } catch (e) {}
    if (!id) return false;
    try {
      window.history.replaceState(null, "", window.location.pathname);
    } catch (e) {}

    const page = library.pages.find((p) => p.id === id);
    if (!page) {
      showToast("That page is no longer in your Library.");
      return false;
    }
    // make sure its folders are open in the sidebar
    let parentId = page.parentId;
    let guard = 0;
    while (parentId && guard++ < 12) {
      localStorage.setItem("folderState_" + parentId, "open");
      const parent = library.pages.find((p) => p.id === parentId);
      parentId = parent ? parent.parentId : null;
    }
    localStorage.setItem("folderState_" + page.id, "open");
    renderPageList();
    openPage(page.id);
    return true;
  }

  /* =======================================================
     INLINE CHECKLIST HANDLER
  ======================================================= */

  function setupInlineChecklist() {
    const editor = document.querySelector(".ql-editor");
    if (!editor) return;

    editor.addEventListener("click", function (e) {
      const li = e.target.closest("li");
      if (!li) return;

      const ul = li.parentElement;
      if (!ul || ul.tagName !== "UL") return;

      if (!ul.hasAttribute("data-checked")) return;

      const isChecked = ul.getAttribute("data-checked") === "true";
      const newState = !isChecked;
      ul.setAttribute("data-checked", newState ? "true" : "false");

      li.classList.toggle("ql-checked", newState);

      saveCurrentPage();

      console.log(
        `✅ Toggled checklist item to ${newState ? "checked" : "unchecked"}`,
      );
    });
  }

  /* =======================================================
     RENDER PAGE ITEM (with hierarchy support)
  ======================================================= */

  function renderPageItem(page, depth) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "library-page-item";
    button.dataset.pageId = page.id;

    if (page.id === library.selectedPageId) {
      button.classList.add("active");
    }

    button.style.paddingLeft = `${11 + depth * 24}px`;

    const icon = document.createElement("span");
    icon.className = "library-page-icon";

    if (page.isFolder || !page.parentId) {
      icon.textContent = "📁";
    } else {
      icon.textContent = "📄";
    }

    const name = document.createElement("span");
    name.className = "library-page-name";
    name.textContent = page.title || "Untitled";

    button.appendChild(icon);
    button.appendChild(name);

    const childrenContainer = document.createElement("div");
    childrenContainer.className = "folder-children";

    // Restore saved state
    if (page.isFolder) {
      const savedState = localStorage.getItem("folderState_" + page.id);
      if (savedState === "closed") {
        childrenContainer.style.display = "none";
        icon.textContent = "📁";
      } else {
        childrenContainer.style.display = "block";
        icon.textContent = "📂";
      }
    }

    button.addEventListener("click", () => {
      if (page.isFolder) {
        const hasChildren = library.pages.some((p) => p.parentId === page.id);
        if (hasChildren) {
          if (childrenContainer.style.display === "none") {
            childrenContainer.style.display = "block";
            icon.textContent = "📂";
            localStorage.setItem("folderState_" + page.id, "open");
          } else {
            childrenContainer.style.display = "none";
            icon.textContent = "📁";
            localStorage.setItem("folderState_" + page.id, "closed");
          }
        } else {
          openPage(page.id);
        }
      } else {
        openPage(page.id);
      }
    });

    button.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      showPageContextMenu(e.clientX, e.clientY, page, null);
    });

    const children = library.pages.filter(
      (child) => child.parentId === page.id,
    );

    if (children.length > 0) {
      for (const child of children) {
        const result = renderPageItem(child, depth + 1);
        if (result) {
          childrenContainer.appendChild(result.button);
          if (result.container) {
            childrenContainer.appendChild(result.container);
          }
        }
      }

      button.appendChild(childrenContainer);

      return {
        button: button,
        container: childrenContainer,
      };
    }

    return {
      button: button,
      container: null,
    };
  }

  /* =======================================================
     SECTIONS & PAGE LIST
  ======================================================= */

  function renderPageList() {
    console.log("renderPageList called, pages:", library.pages.length);
    if (!pageList) return;
    pageList.innerHTML = "";

    if (library.pages.length === 0) {
      const empty = document.createElement("div");
      empty.className = "library-empty-pages";
      empty.textContent = "No pages yet. Create a page to get started.";
      pageList.appendChild(empty);
      return;
    }

    const roots = library.pages.filter((page) => !page.parentId);

    if (roots.length === 0) {
      console.log("Rendering root pages:");
      for (const page of library.pages) {
        console.log("  -", page.title);
        const result = renderPageItem(page, 0);
        if (result) {
          pageList.appendChild(result.button);
          if (result.container) {
            pageList.appendChild(result.container);
          }
        }
      }
    } else {
      for (const page of roots) {
        const result = renderPageItem(page, 0);
        if (result) {
          pageList.appendChild(result.button);
          if (result.container) {
            pageList.appendChild(result.container);
          }
        }
      }
    }
  }

  function createSectionElement(section) {
    const sectionDiv = document.createElement("div");
    sectionDiv.className = "library-section";
    sectionDiv.dataset.sectionId = section.id;

    const header = document.createElement("div");
    header.className = "library-section-header";
    header.innerHTML = `
      <span class="library-section-toggle">▼</span>
      <span class="library-section-title">${section.title}</span>
      <span class="library-section-count">(${section.pages.length})</span>
      <span class="library-section-actions">
        <button class="library-section-rename-btn" title="Rename">✏️</button>
        <button class="library-section-delete-btn" title="Delete">🗑️</button>
      </span>
    `;

    const toggle = header.querySelector(".library-section-toggle");
    const pageContainer = document.createElement("div");
    pageContainer.className = "library-section-pages";

    // =============================================
    // RESTORE — SIMPLE (individual localStorage keys)
    // =============================================
    const key = "sectionState_" + section.id;
    const saved = localStorage.getItem(key);
    if (saved === "closed") {
      pageContainer.classList.add("collapsed");
      toggle.textContent = "▶";
    }

    // =============================================
    // SAVE — SIMPLE (individual localStorage keys)
    // =============================================
    header.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      const isCollapsed = pageContainer.classList.toggle("collapsed");
      toggle.textContent = isCollapsed ? "▶" : "▼";
      localStorage.setItem(
        "sectionState_" + section.id,
        isCollapsed ? "closed" : "open",
      );
    });

    const renameBtn = header.querySelector(".library-section-rename-btn");
    renameBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const newTitle = prompt("Rename section:", section.title);
      if (newTitle && newTitle.trim()) {
        section.title = newTitle.trim();
        saveLibrary();
        renderPageList();
      }
    });

    const deleteBtn = header.querySelector(".library-section-delete-btn");
    deleteBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (section.pages.length > 0) {
        if (
          !confirm(
            `Delete section "${section.title}" and move its ${section.pages.length} pages to "Uncategorized"?`,
          )
        )
          return;
      } else {
        if (!confirm(`Delete section "${section.title}"?`)) return;
      }

      const uncategorized = library.sections.find(
        (s) => s.title === "📁 Uncategorized",
      );
      if (section.pages.length > 0 && uncategorized) {
        uncategorized.pages.push(...section.pages);
      }

      library.sections = library.sections.filter((s) => s.id !== section.id);
      saveLibrary();
      renderPageList();
    });

    section.pages.forEach((pageId) => {
      const page = library.pages.find((p) => p.id === pageId);
      if (page) {
        const pageEl = createPageItem(page, section.id);
        pageContainer.appendChild(pageEl);
      }
    });

    pageContainer.addEventListener("dragover", (e) => {
      e.preventDefault();
      pageContainer.classList.add("drag-over");
    });

    pageContainer.addEventListener("dragleave", (e) => {
      pageContainer.classList.remove("drag-over");
    });

    pageContainer.addEventListener("drop", (e) => {
      e.preventDefault();
      e.stopPropagation();
      pageContainer.classList.remove("drag-over");

      const pageId = e.dataTransfer.getData("text/plain");
      if (pageId) {
        movePageToSection(pageId, section.id);
      }
    });

    sectionDiv.appendChild(header);
    sectionDiv.appendChild(pageContainer);

    return sectionDiv;
  }

  function createPageItem(page, sectionId) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "library-page-item";

    if (page.id === library.selectedPageId) {
      button.classList.add("active");
    }

    const icon = document.createElement("span");
    icon.className = "library-page-icon";
    icon.textContent = page.isFolder || !page.parentId ? "📁" : "📄";

    const name = document.createElement("span");
    name.className = "library-page-name";
    name.textContent = page.title || "Untitled";

    button.appendChild(icon);
    button.appendChild(name);

    button.addEventListener("click", () => {
      openPage(page.id);
    });

    button.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      showPageContextMenu(e.clientX, e.clientY, page, sectionId);
    });

    return button;
  }

  function showPageContextMenu(x, y, page, sectionId) {
    const existing = document.querySelector(".library-context-menu");
    if (existing) existing.remove();

    const menu = document.createElement("div");
    menu.className = "library-context-menu";
    menu.style.left = x + "px";
    menu.style.top = y + "px";

    const options = [
      { label: "📄 Open", action: () => openPage(page.id) },
      {
        label: "✏️ Rename",
        action: () => {
          const newTitle = prompt("Rename page:", page.title);
          if (newTitle && newTitle.trim()) {
            page.title = newTitle.trim();
            saveLibrary();
            renderPageList();
            if (page.id === library.selectedPageId) {
              pageTitle.value = page.title;
            }
          }
        },
      },
      {
        label: "📋 Move to section...",
        action: () => {
          const sectionNames = library.sections
            .filter((s) => s.id !== sectionId)
            .map((s, i) => `${i + 1}. ${s.title}`);

          const choice = prompt(
            `Move "${page.title}" to which section?\n\n${sectionNames.join("\n")}\n\nEnter section number:`,
          );

          if (choice) {
            const index = parseInt(choice) - 1;
            const targetSection = library.sections.filter(
              (s) => s.id !== sectionId,
            )[index];
            if (targetSection) {
              movePageToSection(page.id, targetSection.id);
            }
          }
        },
      },
      {
        label: "🗑️ Delete",
        action: () => {
          if (deletePageTree(page)) {
            saveLibrary();
            renderPageList();
            showEmptyState();
          }
        },
      },
    ];

    options.forEach((opt) => {
      const item = document.createElement("div");
      item.className = "library-context-menu-item";
      item.textContent = opt.label;
      item.addEventListener("click", () => {
        opt.action();
        menu.remove();
      });
      menu.appendChild(item);
    });

    document.body.appendChild(menu);

    document.addEventListener("click", function closeMenu(e) {
      if (!menu.contains(e.target)) {
        menu.remove();
        document.removeEventListener("click", closeMenu);
      }
    });
  }

  function createSection(title) {
    const section = {
      id: createId(),
      title: title,
      pages: [],
    };
    library.sections.push(section);
    saveLibrary();
    renderPageList();
    return section;
  }

  function movePageToSection(pageId, targetSectionId) {
    const page = library.pages.find((p) => p.id === pageId);
    if (!page) return;

    library.sections.forEach((section) => {
      section.pages = section.pages.filter((id) => id !== pageId);
    });

    const targetSection = library.sections.find(
      (s) => s.id === targetSectionId,
    );
    if (targetSection) {
      targetSection.pages.push(pageId);
    }

    saveLibrary();
    renderPageList();
  }

  /* =======================================================
     PAGE MANAGEMENT
  ======================================================= */

  function createPage(title = "Untitled", parentId = null, isFolder = false) {
    const page = {
      id: createId(),
      title,
      parentId,
      isFolder: isFolder || !parentId,
      content: JSON.stringify({ ops: [] }),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    library.pages.push(page);
    library.selectedPageId = page.id;

    if (library.sections.length > 0) {
      library.sections[0].pages.push(page.id);
    }

    saveLibrary();
    renderPageList();
    openPage(page.id);
    return page;
  }

  // Collects the ids of every page inside pageId (children, grandchildren, ...).
  // The seen-set also protects against a page that somehow points at itself.
  function getDescendantIds(pageId) {
    const result = [];
    const seen = new Set([pageId]);
    const queue = [pageId];

    while (queue.length > 0) {
      const current = queue.shift();
      for (const p of library.pages) {
        if (p.parentId === current && !seen.has(p.id)) {
          seen.add(p.id);
          result.push(p.id);
          queue.push(p.id);
        }
      }
    }
    return result;
  }

  // Deletes a page AND everything inside it by moving the whole tree to the
  // Trash (library.trash) so it can be restored for 30 days. Children go with
  // it, otherwise they would be left behind as hidden orphans (stored, synced,
  // but never shown in the sidebar).
  // No confirm any more: a toast with Undo is shown instead.
  // Always returns true. Does not save or re-render; the caller does that.
  function deletePageTree(page) {
    flushPendingSave();
    const descendantIds = getDescendantIds(page.id);
    const total = descendantIds.length + 1;
    const doomed = new Set([page.id, ...descendantIds]);

    if (!Array.isArray(library.trash)) library.trash = [];
    const entry = {
      id: createId(),
      title: page.title || "Untitled",
      deletedAt: Date.now(),
      parentId: page.parentId || null,
      rootId: page.id,
      pages: library.pages.filter((p) => doomed.has(p.id)),
    };
    library.trash.push(entry);

    library.sections.forEach((section) => {
      section.pages = section.pages.filter((id) => !doomed.has(id));
    });
    library.pages = library.pages.filter((p) => !doomed.has(p.id));

    if (doomed.has(library.selectedPageId)) {
      library.selectedPageId = null;
    }

    doomed.forEach((id) => localStorage.removeItem("folderState_" + id));

    const label = entry.title;
    showToast(
      total === 1
        ? `"${label}" moved to Trash`
        : `"${label}" and ${total - 1} page${total - 1 === 1 ? "" : "s"} inside it moved to Trash`,
      "Undo",
      () => {
        const id = restoreTrashEntry(entry.id);
        if (id) openPage(id, false, true);
      },
    );
    return true;
  }

  function deleteCurrentPage() {
    const page = getSelectedPage();
    if (!page) return;

    if (!deletePageTree(page)) return;

    saveLibrary();
    renderPageList();

    if (library.pages.length > 0) {
      openPage(library.pages[0].id, false, true);
    } else {
      showEmptyState();
    }
    showPhoneList();
  }

  /* =======================================================
     OPEN PAGE — FOLDER HANDLING
  ======================================================= */

  // silent = true when the page is being re-shown because the cloud sent newer
  // data: nothing may be saved then, or two devices would keep overwriting each
  // other forever.
  /* =======================================================
     PHONE: TWO SCREENS (the folders, or one page)
     On wide screens both are next to each other and none of this shows.
  ======================================================= */

  const layout = document.querySelector(".library-layout");
  const moreBtn = document.getElementById("libraryMoreBtn");

  function showPhonePage() {
    if (!layout) return;
    layout.classList.add("show-page");
    setPhoneMenu(false);
    // The phone's back button then goes to the folders instead of leaving the Library
    const onPhone = window.matchMedia("(max-width: 800px)").matches;
    if (onPhone && !(window.history.state && window.history.state.libraryPage)) {
      window.history.pushState({ libraryPage: true }, "");
      window.scrollTo(0, 0);
    }
  }

  function showPhoneList() {
    if (window.history.state && window.history.state.libraryPage) window.history.back(); // popstate does the rest
    else if (layout) layout.classList.remove("show-page");
  }

  function setPhoneMenu(open) {
    if (!moreBtn) return;
    pageView.classList.toggle("menu-open", open);
    moreBtn.setAttribute("aria-expanded", String(open));
  }

  document.getElementById("libraryBackBtn")?.addEventListener("click", showPhoneList);
  moreBtn?.addEventListener("click", () => setPhoneMenu(!pageView.classList.contains("menu-open")));
  window.addEventListener("popstate", () => {
    flushPendingSave();
    if (layout) layout.classList.toggle("show-page", !!(window.history.state && window.history.state.libraryPage));
  });

  // stay: do not switch from the folders to the page on a phone
  function openPage(pageId, silent, stay) {
    if (!silent) flushPendingSave();
    const page = library.pages.find((item) => item.id === pageId);
    if (!page) return;

    if (!silent && !stay) showPhonePage();
    // A folder keeps its buttons in view: "+ Subpage" is what it is for
    if (pageView) pageView.classList.toggle("is-folder", !!page.isFolder || !page.parentId);

    library.selectedPageId = page.id;
    // Just opening a page is not an edit. Remember it on this device only, so
    // looking at an old copy can never overwrite newer data from another device.
    if (!silent) saveLibraryLocalOnly();

    if (emptyState) emptyState.classList.add("hidden");
    if (pageView) pageView.classList.remove("hidden");

    // If it's a folder, show folder view
    if (page.isFolder || !page.parentId) {
      pageTitle.value = page.title || "Untitled";
      const toolbar = document.querySelector(".ql-toolbar");
      if (toolbar) toolbar.style.display = "none";

      const editorContainer = document.getElementById("editor-container");
      const folderView =
        document.getElementById("folderView") || createFolderView();

      if (editorContainer) editorContainer.style.display = "none";
      if (folderView) {
        folderView.style.display = "block";
        renderFolderView(folderView, page);
      }

      renderPageList();
      return;
    }

    // Regular page — show editor
    const editorContainer = document.getElementById("editor-container");
    const folderView = document.getElementById("folderView");
    const toolbar = document.querySelector(".ql-toolbar");
    if (toolbar) toolbar.style.display = "block";
    if (editorContainer) editorContainer.style.display = "block";
    if (folderView) folderView.style.display = "none";

    pageTitle.value = page.title || "Untitled";

    isRestoringHistory = true;
    try {
      if (
        !page.content ||
        page.content === '{"ops":[]}' ||
        page.content === '[{"insert":""}]'
      ) {
        window.quill.setContents([]);
      } else {
        const delta = JSON.parse(page.content);
        if (delta && typeof delta === "object" && "ops" in delta) {
          window.quill.setContents(fixLegacySizes(delta));
        } else {
          window.quill.setContents([]);
        }
      }
    } catch {
      window.quill.setContents([]);
    }
    isRestoringHistory = false;

    // Fresh page = fresh undo stack (Ctrl+Z must not cross into another page).
    if (window.quill.history) window.quill.history.clear();
    clearHistory();
    saveCurrentState();
    renderPageList();
    // On a phone, focusing the editor opens the keyboard. Only do it with a mouse.
    if (!window.matchMedia("(pointer: coarse)").matches) {
      window.quill.focus();
    }
  }

  // Lists the pages inside a folder (built with textContent, so any title is safe)
  function renderFolderView(container, folder) {
    container.innerHTML = "";

    const wrap = document.createElement("div");
    wrap.className = "folder-view";

    const children = library.pages.filter((p) => p.parentId === folder.id);

    const head = document.createElement("div");
    head.className = "folder-view-head";
    head.textContent =
      children.length === 0
        ? "This folder is empty"
        : `${children.length} ${children.length === 1 ? "page" : "pages"}`;
    wrap.appendChild(head);

    if (children.length === 0) {
      const hint = document.createElement("p");
      hint.className = "empty-folder";
      hint.textContent = 'Tap "+ Subpage" above to add the first page.';
      wrap.appendChild(hint);
    }

    children.forEach((child) => {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "folder-child-item";

      const icon = document.createElement("span");
      icon.className = "folder-child-icon";
      icon.textContent = child.isFolder ? "📁" : "📄";

      const name = document.createElement("span");
      name.className = "folder-child-name";
      name.textContent = child.title || "Untitled";

      item.appendChild(icon);
      item.appendChild(name);

      const edited = new Date(child.updatedAt);
      if (child.updatedAt && !Number.isNaN(edited.getTime())) {
        const when = document.createElement("span");
        when.className = "folder-child-date";
        when.textContent = edited.toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
        });
        item.appendChild(when);
      }

      item.addEventListener("click", () => openPage(child.id));
      wrap.appendChild(item);
    });

    container.appendChild(wrap);
  }

  function createFolderView() {
    const div = document.createElement("div");
    div.id = "folderView";
    div.className = "folder-view-container";
    div.style.display = "none";
    const editorContainer = document.getElementById("editor-container");
    if (editorContainer && editorContainer.parentNode) {
      editorContainer.parentNode.insertBefore(div, editorContainer.nextSibling);
    }
    return div;
  }

  function getFolderChildrenHTML(parentId) {
    const children = library.pages.filter((p) => p.parentId === parentId);
    if (children.length === 0) {
      return '<p class="empty-folder">No pages in this folder yet.</p>';
    }
    return children
      .map(
        (p) =>
          `<div class="folder-child-item" onclick="openPage('${p.id}')">📄 ${p.title}</div>`,
      )
      .join("");
  }

  function showEmptyState() {
    if (emptyState) emptyState.classList.remove("hidden");
    if (pageView) pageView.classList.add("hidden");
  }

  /* =======================================================
     CURRENT PAGE
  ======================================================= */

  function getSelectedPage() {
    return library.pages.find((page) => page.id === library.selectedPageId);
  }

  function saveCurrentPage() {
    const page = getSelectedPage();
    if (!page || !window.quill) return;

    // Don't save content for folders
    if (page.isFolder || !page.parentId) {
      page.title = pageTitle.value.trim() || "Untitled";
      page.updatedAt = new Date().toISOString();
      saveLibrary();
      renderPageList();
      return;
    }

    page.title = pageTitle.value.trim() || "Untitled";
    const delta = window.quill.getContents();
    page.content = JSON.stringify(delta);
    page.updatedAt = new Date().toISOString();

    saveLibrary();
    renderPageList();
    console.log("💾 Page saved!");
  }

  /* =======================================================
     EVENTS
  ======================================================= */

  function bindEvents() {
    newPageBtn?.addEventListener("click", function (event) {
      event.preventDefault();
      createPage("Untitled", null);
    });

    newSubpageBtn?.addEventListener("click", function (event) {
      event.preventDefault();
      const page = getSelectedPage();
      if (page) createPage("Untitled", page.id);
    });

    const newFolderBtn = document.getElementById("newLibraryFolderBtn");

    if (newFolderBtn) {
      newFolderBtn.addEventListener("click", function (event) {
        event.preventDefault();
        const title = prompt("Enter folder name:", "");
        if (!title || !title.trim()) return; // cancelled or empty
        const selected = getSelectedPage();
        let parentId = null;

        if (selected) {
          if (selected.isFolder) {
            parentId = selected.id;
          } else {
            parentId = selected.parentId;
          }
        }

        createPage(title.trim(), parentId, true);
      });
    }
    document
      .getElementById("newLibraryFolderBtnSidebar")
      ?.addEventListener("click", function () {
        const title = prompt("Enter folder name:", "");
        if (title && title.trim()) {
          createPage(title.trim(), null, true);
        }
      });

    deletePageBtn?.addEventListener("click", deleteCurrentPage);

    // "+ Quest": open the quest maker already linked to the page (or folder) that is open
    document.getElementById("newLibraryQuestBtn")?.addEventListener("click", function () {
      const page = getSelectedPage();
      if (!page) return;
      flushPendingSave(); // make sure what you just typed is saved before leaving
      window.location.href = "quests.html?libPage=" + encodeURIComponent(page.id);
    });
    pageTitle?.addEventListener("input", debouncedSaveCurrentPage);

    undoBtn?.addEventListener("click", undo);
    redoBtn?.addEventListener("click", redo);

    searchBtn?.addEventListener("click", toggleSearch);
    searchClose?.addEventListener("click", closeSearch);
    searchInput?.addEventListener("input", performSearch);
    searchInput?.addEventListener("keydown", handleSearchKeydown);
  }

  /* =======================================================
     HISTORY
  ======================================================= */

  function clearHistory() {
    history.length = 0;
    historyIndex = -1;
  }

  function getState() {
    if (!window.quill) return null;
    return {
      content: JSON.stringify(window.quill.getContents()),
      title: pageTitle.value,
    };
  }

  function saveCurrentState() {
    const state = getState();
    if (!state) return;
    history.push(state);
    historyIndex = history.length - 1;
    updateHistoryButtons();
  }

  function pushHistory() {
    const state = getState();
    if (!state) return;

    const current = history[historyIndex];
    if (
      current &&
      current.content === state.content &&
      current.title === state.title
    ) {
      return;
    }

    history.splice(historyIndex + 1);
    history.push(state);
    historyIndex = history.length - 1;

    if (history.length > 100) {
      history.shift();
      historyIndex--;
    }

    updateHistoryButtons();
  }

  function undo() {
    if (historyIndex <= 0) return;
    historyIndex--;
    restoreHistoryState(history[historyIndex]);
  }

  function redo() {
    if (historyIndex >= history.length - 1) return;
    historyIndex++;
    restoreHistoryState(history[historyIndex]);
  }

  function restoreHistoryState(state) {
    if (!state || !window.quill) return;

    isRestoringHistory = true;
    try {
      const delta = JSON.parse(state.content);
      window.quill.setContents(delta);
    } catch {
      window.quill.setContents([]);
    }
    pageTitle.value = state.title;
    isRestoringHistory = false;

    saveCurrentPage();
    updateHistoryButtons();
  }

  function updateHistoryButtons() {
    if (undoBtn) undoBtn.disabled = historyIndex <= 0;
    if (redoBtn) redoBtn.disabled = historyIndex >= history.length - 1;
  }

  /* =======================================================
     TRASH
     Deleting a page or folder moves it (and everything inside it) here for
     30 days instead of erasing it. Restore it from the Trash button.
     library.trash = [{ id, title, deletedAt, parentId, rootId, pages: [...] }]
  ======================================================= */

  const TRASH_DAYS = 30;
  const TRASH_MS = TRASH_DAYS * 24 * 60 * 60 * 1000;

  function purgeOldTrash() {
    if (!Array.isArray(library.trash)) {
      library.trash = [];
      return false;
    }
    const before = library.trash.length;
    const cutoff = Date.now() - TRASH_MS;
    library.trash = library.trash.filter((e) => e && e.deletedAt > cutoff);
    return library.trash.length !== before;
  }

  function updateTrashButton() {
    const btn = document.getElementById("libraryTrashBtn");
    if (!btn) return;
    const n = Array.isArray(library.trash) ? library.trash.length : 0;
    btn.textContent = n > 0 ? `🗑️ Trash (${n})` : "🗑️ Trash";
  }

  function showToast(message, actionLabel, onAction) {
    document.querySelectorAll(".library-toast").forEach((n) => n.remove());
    const toast = document.createElement("div");
    toast.className = "library-toast";
    const text = document.createElement("span");
    text.textContent = message;
    toast.appendChild(text);
    if (actionLabel) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = actionLabel;
      btn.addEventListener("click", () => {
        toast.remove();
        onAction();
      });
      toast.appendChild(btn);
    }
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 9000);
  }

  // Puts a trashed page (and what was inside it) back. Returns the restored
  // page id, or null if the entry no longer exists.
  function restoreTrashEntry(entryId) {
    if (!Array.isArray(library.trash)) return null;
    const i = library.trash.findIndex((e) => e.id === entryId);
    if (i < 0) return null;
    const entry = library.trash[i];
    const existing = new Set(library.pages.map((p) => p.id));
    const now = new Date().toISOString();
    const addToSection = (id) => {
      if (library.sections.length > 0) {
        library.sections[0].pages = library.sections[0].pages || [];
        library.sections[0].pages.push(id);
      }
    };

    let parentId = entry.parentId || null;
    if (parentId && !existing.has(parentId)) {
      // the folder it lived in is gone too: use a top-level holding folder
      let holder = library.pages.find(
        (p) => !p.parentId && p.title === "Restored from Trash",
      );
      if (!holder) {
        holder = {
          id: createId(),
          title: "Restored from Trash",
          parentId: null,
          isFolder: true,
          content: JSON.stringify({ ops: [] }),
          createdAt: now,
          updatedAt: now,
        };
        library.pages.push(holder);
        addToSection(holder.id);
      }
      parentId = holder.id;
    }

    entry.pages.forEach((p) => {
      if (existing.has(p.id)) return;
      const copy = Object.assign({}, p);
      if (p.id === entry.rootId) copy.parentId = parentId;
      library.pages.push(copy);
      addToSection(copy.id);
    });

    library.trash.splice(i, 1);
    saveLibrary();
    renderPageList();
    return entry.rootId;
  }

  // false until init() has loaded the (synced) Library, so the Trash can't
  // show up empty just because the data hasn't arrived yet.
  let libraryReady = false;

  function openTrashModal() {
    if (!libraryReady) {
      showToast("Still loading your Library. Try again in a moment.");
      return;
    }
    if (purgeOldTrash()) saveLibrary();

    const overlay = document.createElement("div");
    overlay.className = "library-trash-overlay";
    const box = document.createElement("div");
    box.className = "library-trash-box";
    overlay.appendChild(box);

    const close = () => {
      overlay.remove();
      document.removeEventListener("keydown", onKey);
    };
    const onKey = (e) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close();
    });

    function render() {
      box.innerHTML = "";
      const head = document.createElement("div");
      head.className = "library-trash-head";
      const title = document.createElement("h3");
      title.textContent = "🗑️ Trash";
      head.appendChild(title);
      const headBtns = document.createElement("div");
      if (library.trash.length > 0) {
        const emptyBtn = document.createElement("button");
        emptyBtn.type = "button";
        emptyBtn.className = "library-trash-danger";
        emptyBtn.textContent = "Empty Trash";
        emptyBtn.addEventListener("click", () => {
          if (!confirm("Delete everything in the Trash forever? This cannot be undone.")) return;
          library.trash = [];
          saveLibrary();
          render();
        });
        headBtns.appendChild(emptyBtn);
      }
      const x = document.createElement("button");
      x.type = "button";
      x.textContent = "✕";
      x.addEventListener("click", close);
      headBtns.appendChild(x);
      head.appendChild(headBtns);
      box.appendChild(head);

      const note = document.createElement("p");
      note.className = "library-trash-note";
      note.textContent = `Deleted pages stay here for ${TRASH_DAYS} days.`;
      box.appendChild(note);

      if (library.trash.length === 0) {
        const empty = document.createElement("p");
        empty.className = "library-trash-empty";
        empty.textContent = "Trash is empty.";
        box.appendChild(empty);
        return;
      }

      const list = document.createElement("div");
      list.className = "library-trash-list";
      [...library.trash]
        .sort((a, b) => b.deletedAt - a.deletedAt)
        .forEach((entry) => {
          const row = document.createElement("div");
          row.className = "library-trash-row";
          const info = document.createElement("div");
          info.className = "library-trash-info";
          const name = document.createElement("div");
          name.className = "library-trash-name";
          name.textContent = entry.title || "Untitled";
          const meta = document.createElement("div");
          meta.className = "library-trash-meta";
          const n = entry.pages.length;
          const left = Math.max(
            0,
            Math.ceil((entry.deletedAt + TRASH_MS - Date.now()) / 86400000),
          );
          meta.textContent = `${n === 1 ? "1 page" : n + " pages"} · deleted ${new Date(entry.deletedAt).toLocaleString()} · ${left} day${left === 1 ? "" : "s"} left`;
          info.appendChild(name);
          info.appendChild(meta);
          row.appendChild(info);

          const restore = document.createElement("button");
          restore.type = "button";
          restore.textContent = "Restore";
          restore.addEventListener("click", () => {
            const id = restoreTrashEntry(entry.id);
            if (id) {
              close();
              openPage(id);
              showToast(`"${entry.title || "Untitled"}" restored`);
            }
          });
          const del = document.createElement("button");
          del.type = "button";
          del.className = "library-trash-danger";
          del.textContent = "Delete forever";
          del.addEventListener("click", () => {
            if (!confirm(`Delete "${entry.title || "Untitled"}" forever? This cannot be undone.`)) return;
            library.trash = library.trash.filter((e) => e.id !== entry.id);
            saveLibrary();
            render();
          });
          row.appendChild(restore);
          row.appendChild(del);
          list.appendChild(row);
        });
      box.appendChild(list);
    }

    render();
    document.body.appendChild(overlay);
  }

  function setupTrash() {
    if (document.getElementById("libraryTrashBtn")) return;
    const folderBtn = document.getElementById("newLibraryFolderBtnSidebar");
    const header = document.querySelector(".library-sidebar-header");
    if (!header) return;
    const btn = document.createElement("button");
    btn.id = "libraryTrashBtn";
    btn.type = "button";
    btn.title = "Deleted pages (kept for 30 days)";
    btn.addEventListener("click", openTrashModal);
    // keep the two buttons together on the right of the header
    const wrap = document.createElement("div");
    wrap.className = "library-sidebar-header-actions";
    header.appendChild(wrap);
    wrap.appendChild(btn);
    if (folderBtn) wrap.appendChild(folderBtn);
    updateTrashButton();
  }

  /* =======================================================
     DRAG & DROP (sidebar)
     Move a page or folder into another page or folder.
     Mouse: press and drag.  Touch: press and hold, then drag.
     (Holding without moving still opens the page menu.)
     Dropping a folder on the empty part of the list moves it to the top level.
  ======================================================= */

  // targetId === null means "top level" (only folders can live there).
  function canDropInto(sourceId, targetId) {
    const src = library.pages.find((p) => p.id === sourceId);
    if (!src) return false;
    if (targetId === null) return !!src.isFolder && !!src.parentId;
    if (sourceId === targetId) return false;
    if (src.parentId === targetId) return false;
    if (getDescendantIds(sourceId).includes(targetId)) return false;
    return library.pages.some((p) => p.id === targetId);
  }

  function movePageInto(sourceId, targetId) {
    if (!canDropInto(sourceId, targetId)) return false;
    flushPendingSave();
    const src = library.pages.find((p) => p.id === sourceId);
    src.parentId = targetId;
    src.updatedAt = new Date().toISOString();
    if (targetId) {
      try {
        localStorage.setItem("folderState_" + targetId, "open");
      } catch {}
    }
    saveLibrary();
    renderPageList();
    // A folder view lists its children, so refresh it if one is open.
    const sel = library.pages.find((p) => p.id === library.selectedPageId);
    if (sel && (sel.isFolder || !sel.parentId)) openPage(sel.id, false, true);
    return true;
  }

  function setupDragAndDrop() {
    if (!pageList) return;
    const scroller = pageList.closest(".library-sidebar") || pageList;
    let st = null;
    let suppressClickUntil = 0;
    let lastTouchAt = 0;
    let scrollRaf = 0;

    // -> page id, null (empty list area = top level) or undefined (nowhere)
    function targetAt(x, y) {
      const el = document.elementFromPoint(x, y);
      if (!el) return undefined;
      const item = el.closest(".library-page-item");
      if (item && pageList.contains(item)) return item.dataset.pageId;
      if (pageList.contains(el) || el === scroller) return null;
      return undefined;
    }

    function clearHighlights() {
      pageList
        .querySelectorAll(".drop-target")
        .forEach((n) => n.classList.remove("drop-target"));
      pageList.classList.remove("drop-root");
    }

    function startDrag() {
      st.active = true;
      const page = library.pages.find((p) => p.id === st.id);
      const ghost = document.createElement("div");
      ghost.className = "library-drag-ghost";
      ghost.textContent =
        (page && page.isFolder ? "📁 " : "📄 ") +
        ((page && page.title) || "Untitled");
      document.body.appendChild(ghost);
      st.ghost = ghost;
      document.body.classList.add("library-dragging");
      const src = pageList.querySelector(
        '.library-page-item[data-page-id="' + st.id + '"]',
      );
      if (src) src.classList.add("dragging");
      autoScroll();
    }

    function updateDrag(x, y) {
      st.x = x;
      st.y = y;
      st.ghost.style.left = x + "px";
      st.ghost.style.top = y + "px";
      clearHighlights();
      const t = targetAt(x, y);
      st.target = undefined;
      if (t !== undefined && canDropInto(st.id, t)) {
        st.target = t;
        if (t === null) {
          pageList.classList.add("drop-root");
        } else {
          const item = pageList.querySelector(
            '.library-page-item[data-page-id="' + t + '"]',
          );
          if (item) item.classList.add("drop-target");
        }
      }
    }

    // keeps the sidebar scrolling while you hold near its top or bottom edge
    function autoScroll() {
      if (!st || !st.active) return;
      const r = scroller.getBoundingClientRect();
      if (st.y < r.top + 50) scroller.scrollTop -= 10;
      else if (st.y > r.bottom - 50) scroller.scrollTop += 10;
      scrollRaf = requestAnimationFrame(autoScroll);
    }

    function cleanup() {
      cancelAnimationFrame(scrollRaf);
      if (st) {
        clearTimeout(st.timer);
        if (st.ghost) st.ghost.remove();
      }
      clearHighlights();
      pageList
        .querySelectorAll(".dragging")
        .forEach((n) => n.classList.remove("dragging"));
      document.body.classList.remove("library-dragging");
      st = null;
    }

    function finish(drop) {
      if (!st) return;
      const wasActive = st.active;
      const id = st.id;
      const target = st.target;
      cleanup();
      if (wasActive) suppressClickUntil = Date.now() + 350;
      if (drop && wasActive && target !== undefined) movePageInto(id, target);
    }

    // ---- mouse ----
    pageList.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || Date.now() - lastTouchAt < 800) return;
      const item = e.target.closest(".library-page-item");
      if (!item || !item.dataset.pageId) return;
      st = {
        id: item.dataset.pageId,
        sx: e.clientX,
        sy: e.clientY,
        x: e.clientX,
        y: e.clientY,
        active: false,
        touch: false,
      };
    });
    document.addEventListener("mousemove", (e) => {
      if (!st || st.touch) return;
      if (!st.active) {
        if (Math.hypot(e.clientX - st.sx, e.clientY - st.sy) < 6) return;
        startDrag();
      }
      updateDrag(e.clientX, e.clientY);
    });
    document.addEventListener("mouseup", () => {
      if (st && !st.touch) finish(true);
    });

    // ---- touch: hold, then drag ----
    pageList.addEventListener(
      "touchstart",
      (e) => {
        lastTouchAt = Date.now();
        if (e.touches.length !== 1) return finish(false);
        const item = e.target.closest(".library-page-item");
        if (!item || !item.dataset.pageId) return;
        const t = e.touches[0];
        st = {
          id: item.dataset.pageId,
          sx: t.clientX,
          sy: t.clientY,
          x: t.clientX,
          y: t.clientY,
          active: false,
          touch: true,
          moved: false,
        };
        st.timer = setTimeout(() => {
          if (!st) return;
          startDrag();
          updateDrag(st.x, st.y);
          if (navigator.vibrate) navigator.vibrate(20);
        }, 380);
      },
      { passive: true },
    );
    document.addEventListener(
      "touchmove",
      (e) => {
        if (!st || !st.touch) return;
        const t = e.touches[0];
        if (!st.active) {
          // moved before the hold finished: the person is scrolling
          if (Math.hypot(t.clientX - st.sx, t.clientY - st.sy) > 10) cleanup();
          return;
        }
        e.preventDefault(); // stop the list from scrolling under the drag
        if (Math.hypot(t.clientX - st.sx, t.clientY - st.sy) > 10)
          st.moved = true;
        updateDrag(t.clientX, t.clientY);
      },
      { passive: false },
    );
    document.addEventListener("touchend", () => {
      lastTouchAt = Date.now();
      if (!st || !st.touch) return;
      if (st.active && !st.moved) {
        // held without dragging: show the page menu instead
        const page = library.pages.find((p) => p.id === st.id);
        const x = st.x;
        const y = st.y;
        finish(false);
        if (page) showPageContextMenu(x, y, page, null);
        return;
      }
      finish(true);
    });
    document.addEventListener("touchcancel", () => {
      if (st && st.touch) finish(false);
    });

    // the browser's own long-press menu would fight the drag
    pageList.addEventListener(
      "contextmenu",
      (e) => {
        if (Date.now() - lastTouchAt < 1500 || (st && st.active)) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true,
    );
    // a drag must not also count as a click (it would open the page)
    pageList.addEventListener(
      "click",
      (e) => {
        if (Date.now() < suppressClickUntil) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true,
    );
  }

  /* =======================================================
     SEARCH
  ======================================================= */

  let searchMatches = [];
  let currentSearchIndex = -1;

  function toggleSearch() {
    if (!searchBar) return;
    searchBar.classList.toggle("hidden");
    if (!searchBar.classList.contains("hidden")) {
      searchInput?.focus();
    } else {
      clearSearch();
    }
  }

  function closeSearch() {
    searchBar?.classList.add("hidden");
    clearSearch();
  }

  function performSearch() {
    clearSearch(false);

    const query = searchInput?.value.trim();
    if (!query) {
      updateSearchCount();
      return;
    }

    if (!window.quill) return;

    const text = window.quill.getText();
    const matches = [];
    let index = text.toLowerCase().indexOf(query.toLowerCase());

    while (index !== -1) {
      matches.push(index);
      index = text.toLowerCase().indexOf(query.toLowerCase(), index + 1);
    }

    searchMatches = matches;
    currentSearchIndex = matches.length > 0 ? 0 : -1;
    focusSearchMatch();
    updateSearchCount();
  }

  function clearSearch(update = true) {
    searchMatches = [];
    currentSearchIndex = -1;
    if (update) updateSearchCount();
  }

  function focusSearchMatch() {
    if (currentSearchIndex < 0 || !searchMatches.length) return;

    const text = window.quill.getText();
    const matchIndex = searchMatches[currentSearchIndex];
    const before = text.substring(0, matchIndex);
    const lines = before.split("\n");
    const lineNumber = lines.length - 1;

    const container = document.querySelector(".ql-editor");
    if (container) {
      const lineHeight = parseInt(getComputedStyle(container).lineHeight) || 24;
      container.scrollTop = lineNumber * lineHeight;
    }
  }

  function updateSearchCount() {
    if (!searchCount) return;

    const total = searchMatches.length;
    if (!searchInput?.value.trim()) {
      searchCount.textContent = "0 results";
      return;
    }
    searchCount.textContent = `${total} ${total === 1 ? "result" : "results"}`;
  }

  function handleSearchKeydown(event) {
    if (event.key === "Enter") {
      event.preventDefault();
      if (!searchMatches.length) return;
      currentSearchIndex = (currentSearchIndex + 1) % searchMatches.length;
      focusSearchMatch();
    }
    if (event.key === "Escape") {
      closeSearch();
    }
  }

  /* =======================================================
     HELPERS
  ======================================================= */

  function createId() {
    if (
      typeof crypto !== "undefined" &&
      typeof crypto.randomUUID === "function"
    ) {
      return crypto.randomUUID();
    }
    return Date.now().toString(36) + Math.random().toString(36).slice(2);
  }

  function migratePage(page) {
    const migrated = {
      id: page.id || createId(),
      title: page.title || "Untitled",
      parentId: page.parentId || null,
      isFolder: page.isFolder || false,
      content: page.content || "",
      createdAt: page.createdAt || new Date().toISOString(),
      updatedAt: page.updatedAt || new Date().toISOString(),
    };

    if (!migrated.parentId && !migrated.isFolder) {
      migrated.isFolder = true;
    }

    if (typeof page.content === "string" && !page.content.startsWith("{")) {
      migrated.content = JSON.stringify([{ insert: page.content || "" }]);
    }

    if (typeof page.content === "string" && page.content.startsWith("{")) {
      migrated.content = page.content;
    }

    return migrated;
  }

  function loadLibrary() {
    try {
      const saved = localStorage.getItem(getStorageKey());
      if (!saved) return;

      const parsed = JSON.parse(saved);
      if (!parsed || typeof parsed !== "object") return;

      library.sections = Array.isArray(parsed.sections) ? parsed.sections : [];
      library.pages = Array.isArray(parsed.pages)
        ? parsed.pages.map(migratePage)
        : [];
      library.selectedPageId = parsed.selectedPageId || null;
      library.trash = Array.isArray(parsed.trash) ? parsed.trash : [];
    } catch (error) {
      console.error("Ascend Library: Failed to load library.", error);
      library = { sections: [], pages: [], selectedPageId: null, trash: [] };
    }
  }

  // Older versions saved sizes as "24" (no unit) or as blank. Turn the ones we can
  // understand into "24px" and drop the rest, so every size is a real, valid size.
  function fixLegacySizes(delta) {
    if (!delta || !Array.isArray(delta.ops)) return delta;
    delta.ops.forEach((op) => {
      if (!op || !op.attributes || !("size" in op.attributes)) return;
      let v = op.attributes.size;
      if (typeof v === "string" && /^\d+$/.test(v)) v = v + "px";
      if (FONT_SIZES.indexOf(v) === -1) {
        delete op.attributes.size;
        if (Object.keys(op.attributes).length === 0) delete op.attributes;
      } else {
        op.attributes.size = v;
      }
    });
    return delta;
  }

  // Write the library to this device only (no new "modified" time, no sync).
  function saveLibraryLocalOnly() {
    try {
      localStorage.setItem(getStorageKey(), JSON.stringify(library));
    } catch (error) {
      console.error("Ascend Library: Failed to save library locally.", error);
    }
  }

  function saveLibrary() {
    try {
      const key = getStorageKey();
      localStorage.setItem(key, JSON.stringify(library));
      localStorage.setItem(key + "_modifiedAt", Date.now());
      if (typeof syncPush === "function") {
        syncPush();
      }
      updateTrashButton();
    } catch (error) {
      console.error("Ascend Library: Failed to save library.", error);
    }
  }

  // Migration: Add sections to existing data.
  // Moved into a function (was top-level IIFE code that ran at script-eval
  // time, before DOMContentLoaded and before Supabase could resolve the
  // signed-in session) and is now called from init(), after the syncReady
  // gate below — see getStorageKey() for why that ordering matters.
  function runLegacyLibraryMigration() {
    const checkData = JSON.parse(
      localStorage.getItem(getStorageKey()) || '{"pages":[]}',
    );

    if (checkData.pages && checkData.pages.length > 0 && !checkData.sections) {
      const defaultSection = {
        id: createId(),
        title: "📁 Uncategorized",
        pages: checkData.pages.map((p) => p.id),
      };
      checkData.sections = [defaultSection];
      checkData.selectedPageId = checkData.selectedPageId || null;
      localStorage.setItem(getStorageKey(), JSON.stringify(checkData));
    }

    if (checkData.pages && checkData.pages.length === 0) {
      const defaultPage = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2),
        title: "Welcome",
        parentId: null,
        content: JSON.stringify({
          ops: [
            {
              insert:
                "Welcome to Ascend Library! Create sections and organize your knowledge.",
            },
          ],
        }),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const defaultSection = {
        id: createId(),
        title: "📁 Uncategorized",
        pages: [defaultPage.id],
      };

      checkData.pages = [defaultPage];
      checkData.sections = [defaultSection];
      checkData.selectedPageId = defaultPage.id;
      localStorage.setItem(getStorageKey(), JSON.stringify(checkData));
    }
  }

  /* =======================================================
     LIVE UPDATES FROM OTHER DEVICES
  ======================================================= */

  // Tell the sync code this page updates itself, so it does NOT reload the whole
  // page (which used to throw away what you were typing, or save old text over
  // the new text that had just arrived).
  (window.ascendLiveLabels = window.ascendLiveLabels || new Set()).add("library");

  function applyPulledLibrary() {
    if (!libraryReady || !window.quill) return;

    // Text typed in the last second that is not saved yet: keep it.
    const open = getSelectedPage();
    const onTextPage = !!open && !open.isFolder && !!open.parentId;
    let pending = null;
    if (onTextPage && saveDebounceTimer) {
      pending = {
        id: open.id,
        title: pageTitle.value.trim() || "Untitled",
        content: JSON.stringify(window.quill.getContents()),
      };
      clearTimeout(saveDebounceTimer);
      saveDebounceTimer = null;
    }

    const keepId = library.selectedPageId;
    loadLibrary();
    if (library.pages.some((p) => p.id === keepId)) library.selectedPageId = keepId;

    if (pending) {
      const p = library.pages.find((x) => x.id === pending.id);
      if (p) {
        p.title = pending.title;
        p.content = pending.content;
        p.updatedAt = new Date().toISOString();
        saveLibrary(); // newer than the cloud copy, so the merged result wins everywhere
      }
    }

    renderPageList();
    updateTrashButton();

    const page = getSelectedPage();
    if (!page) {
      if (library.pages.length > 0) openPage(library.pages[0].id, true);
      else showEmptyState();
      return;
    }
    if (page.isFolder || !page.parentId) {
      openPage(page.id, true);
      return;
    }
    // A text page: only touch the editor if its text really changed.
    const sameText = page.content === JSON.stringify(window.quill.getContents());
    if (!sameText && !pending) {
      openPage(page.id, true);
    } else if (document.activeElement !== pageTitle) {
      pageTitle.value = page.title || "Untitled";
    }
  }

  document.addEventListener("dataPulled", (e) => {
    const changed = (e.detail && e.detail.changed) || [];
    if (changed.includes("library")) applyPulledLibrary();
  });

  /* =======================================================
     START
  ======================================================= */
  window.addEventListener("beforeunload", flushPendingSave);

  // Same reconcile-before-load gate quests.js uses (see whenSyncReady in
  // supabase-config.js): wait for the Supabase pull to finish before running
  // init(), so the page never loads or saves against a stale pre-sync
  // "null_" copy while the real signed-in prefix is still resolving.
  document.addEventListener("DOMContentLoaded", () => {
    // The Trash button doesn't depend on the synced data, so show it right
    // away instead of after the (sometimes slow) sync finishes.
    setupTrash();
    whenSyncReady(init);
  });
})();