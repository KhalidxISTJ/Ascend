(function () {
    let sideBar, sideBarOverlay, hamburgerNav, logoutBtn, version, updatePanel, closeUpdatePanel, updateBack, updateList;
    // On index.html, index.js already declares `user` with `let` (a real global,
    // not scoped to this function). On pages without index.js, nothing has
    // declared it yet. This avoids a conflict either way.
    if (typeof user === "undefined") {
        user = localStorage.getItem("currentUserEmail");
    }

    const navigation = document.getElementById("nav-placeholder")

    fetch("nav.html")
        .then(response => response.text())
        .then(text => {
            navigation.innerHTML = text;
            const page = document.body.dataset.page;
            const links = document.querySelectorAll(".nav-link")
            let href;
            if (page === "home") {
                href = "index.html"
            } else {
                href = page + ".html"
            }
            links.forEach(link => {
                const linkHref = link.getAttribute("href")
                link.classList.toggle("active", linkHref === href)
            })
            document.querySelectorAll(".bar-item[href], .more-link").forEach(link => {
                if (link.getAttribute("href") === href) link.setAttribute("aria-current", "page")
            })
            document.dispatchEvent(new Event("navLoaded"));
        })

    // Name, picture and level, fresh every time it opens
    function fillSideBar() {
        let player = {};
        try { player = JSON.parse(localStorage.getItem(localStorage.getItem("currentUserEmail") + "_playerData")) || {}; } catch (e) { }
        const level = Number(player.level) || 1;
        const xp = Number(player.xp) || 0;
        const need = typeof getXPRequired === "function" ? getXPRequired(level) : 0;
        const name = player.name || "Add your name on Home";
        document.getElementById("sidebar-username").textContent = name;
        document.getElementById("side-letter").textContent = (player.name || "A").trim().charAt(0).toUpperCase();
        document.getElementById("side-level").textContent = need ? `Level ${level} · ${xp}/${need} XP` : `Level ${level}`;
        document.getElementById("side-fill").style.width = need ? Math.min(100, (xp / need) * 100) + "%" : "0";
        const picture = sideBar.querySelector(".pfp");
        picture.hidden = !player.profileImage;
        if (player.profileImage && picture.src !== player.profileImage) picture.src = player.profileImage;
    }

    function openSideBar() {
        fillSideBar();
        sideBar.classList.add("open");
        sideBarOverlay.classList.add("open");
    }

    function closeSideBar() {
        sideBar.classList.remove("open");
        sideBarOverlay.classList.remove("open");
    }

    // =====================
    // PHONE MENU (bottom bar)
    // =====================

    // Pages that are reached through "More"
    const MORE_PAGES = ["roadmap", "calendar", "misc", "journal", "motivation", "quit", "deaths", "deadlines", "review", "hours", "phone", "xp"];

    function initBottomBar() {
        const moreBtn = document.getElementById("more-btn");
        const sheet = document.getElementById("more-sheet");
        const backdrop = document.getElementById("more-backdrop");
        if (!moreBtn || !sheet || !backdrop) return;

        document.body.classList.add("has-bottom-bar");
        if (MORE_PAGES.includes(document.body.dataset.page)) moreBtn.classList.add("current");

        const setOpen = (open) => {
            sheet.hidden = !open;
            backdrop.hidden = !open;
            moreBtn.setAttribute("aria-expanded", String(open));
            document.body.classList.toggle("more-open", open);
        };
        moreBtn.addEventListener("click", () => setOpen(sheet.hidden));
        backdrop.addEventListener("click", () => setOpen(false));
        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape" && !sheet.hidden) {
                setOpen(false);
                moreBtn.focus();
            }
        });
        // Coming back with the phone's back button must not show the sheet still open
        window.addEventListener("pagehide", () => setOpen(false));

        // While typing, the phone keyboard would push the bar up over the text: hide it
        const isTyping = (el) => !!el && (el.isContentEditable || el.tagName === "TEXTAREA" ||
            (el.tagName === "INPUT" && !["checkbox", "radio", "button", "submit", "file", "range", "color"].includes(el.type)));
        // It comes back a moment later and never during a press, or it would land
        // under the finger and swallow the tap on a form's Save or Cancel button
        let barTimer = 0;
        let pressing = false;
        document.addEventListener("pointerdown", () => { pressing = true; }, true);
        ["pointerup", "pointercancel"].forEach((type) => document.addEventListener(type, () => { pressing = false; }, true));
        const showBarSoon = () => {
            clearTimeout(barTimer);
            barTimer = setTimeout(() => {
                if (pressing) showBarSoon();
                else document.body.classList.toggle("is-typing", isTyping(document.activeElement));
            }, 350);
        };

        document.addEventListener("focusin", (event) => {
            if (!isTyping(event.target)) return showBarSoon();
            clearTimeout(barTimer);
            document.body.classList.add("is-typing");
        });
        document.addEventListener("focusout", () => {
            showBarSoon();
        });
        // Android can close the keyboard with the back button and keep the box focused:
        // the screen gets taller again, so show the bar again
        let lastHeight = window.innerHeight;
        window.addEventListener("resize", () => {
            if (window.innerHeight > lastHeight + 120) document.body.classList.remove("is-typing");
            else if (window.innerHeight < lastHeight - 120 && isTyping(document.activeElement)) document.body.classList.add("is-typing");
            lastHeight = window.innerHeight;
        });
    }

    async function logout(event) {
        await supabaseClient.auth.signOut();
        localStorage.removeItem("username");
        localStorage.removeItem("currentUserEmail");
        localStorage.removeItem("currentUserId");
        window.location.href = "splash.html";
    }

    // =====================
    // WHAT'S NEW PANEL
    // The updates live in js/version.js (ASCEND_VERSION.updates, newest first).
    // That file is loaded the first time the panel opens, so pages don't need
    // their own <script> tag for it.
    // =====================

    function loadVersionData(callback) {
        if (typeof ASCEND_VERSION !== "undefined") {
            callback();
            return;
        }
        const script = document.createElement("script");
        script.src = "js/version.js";
        script.onload = callback;
        script.onerror = callback;
        document.head.appendChild(script);
    }

    // "2026-11-24" -> "Nov 24, 2026" (built from parts so it never shifts a day)
    function formatUpdateDate(key) {
        const parts = String(key || "").split("-").map(Number);
        if (parts.length !== 3 || parts.some(isNaN)) return key || "";
        return new Date(parts[0], parts[1] - 1, parts[2]).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
        });
    }

    function renderUpdateList() {
        if (!updateList) return;
        updateList.textContent = "";

        const updates = (typeof ASCEND_VERSION !== "undefined" && ASCEND_VERSION.updates) || [];
        if (updates.length === 0) {
            const empty = document.createElement("p");
            empty.className = "update-summary";
            empty.textContent = "No updates to show yet.";
            updateList.appendChild(empty);
            return;
        }

        updates.forEach((update) => {
            const entry = document.createElement("section");
            entry.className = "update-entry";

            const heading = document.createElement("h2");
            heading.className = "update-version";
            heading.textContent = "Version " + update.version;
            entry.appendChild(heading);

            if (update.date) {
                const date = document.createElement("small");
                date.className = "update-date";
                date.textContent = formatUpdateDate(update.date);
                entry.appendChild(date);
            }

            if (update.summary) {
                const summary = document.createElement("p");
                summary.className = "update-summary";
                summary.textContent = update.summary;
                entry.appendChild(summary);
            }

            (update.sections || []).forEach((section) => {
                if (section.title) {
                    const title = document.createElement("h3");
                    title.className = "update-section-title";
                    title.textContent = section.title;
                    entry.appendChild(title);
                }
                const list = document.createElement("ul");
                list.className = "update-items";
                (section.items || []).forEach((text) => {
                    const item = document.createElement("li");
                    item.textContent = text;
                    list.appendChild(item);
                });
                entry.appendChild(list);
            });

            updateList.appendChild(entry);
        });
    }

    function showUpdates() {
        loadVersionData(() => {
            renderUpdateList();
            updatePanel.classList.remove("hidden");
            document.body.classList.add("update-open");
            updateList.scrollTop = 0;
        });
    }

    function hideUpdates() {
        updatePanel.classList.add("hidden");
        document.body.classList.remove("update-open");
    }

    // =====================
    // NAV / SIDEBAR UI — depends on nav.html being injected by nav.js first
    // =====================
    // Backup export/import and the notification settings now live on settings.html.

    function initNavUI() {
        initBottomBar();
        sideBar = document.getElementById("sidebar");
        sideBarOverlay = document.getElementById("sidebar-overlay");
        hamburgerNav = document.getElementById("hamburger-nav");
        logoutBtn = document.getElementById("logout-btn");
        version = document.getElementById("version");
        updatePanel = document.getElementById("update-panel");
        closeUpdatePanel = document.getElementById("close-update-panel");
        updateBack = document.getElementById("update-back");
        updateList = document.getElementById("update-list");

        // APP_VERSION comes from player.js; if a page does not load it, do not crash
        // (a crash here left the menu button and Log out dead on that page).
        if (typeof APP_VERSION !== "undefined") version.textContent = APP_VERSION;

        fillSideBar();

        hamburgerNav.addEventListener("click", openSideBar);
        sideBarOverlay.addEventListener("click", closeSideBar);
        logoutBtn.addEventListener("click", logout);
        document.getElementById("side-close").addEventListener("click", closeSideBar);
        document.getElementById("side-news").addEventListener("click", () => { closeSideBar(); showUpdates(); });
        version.addEventListener("click", showUpdates);
        closeUpdatePanel.addEventListener("click", hideUpdates);
        updateBack.addEventListener("click", hideUpdates);
        document.addEventListener("keydown", (event) => {
            if (event.key !== "Escape") return;
            if (!updatePanel.classList.contains("hidden")) hideUpdates();
            else closeSideBar();
        });
    }

    document.addEventListener("navLoaded", initNavUI);
})();