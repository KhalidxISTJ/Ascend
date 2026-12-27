const levelElement = document.getElementById("level");
const xpNumberSpan = document.getElementById("xp-number");
const xpFill = document.getElementById("xp-fill");
const profileImage = document.getElementById("profile-img");
const profileImageInput = document.getElementById("profile-picture");
const APP_VERSION = "v1.14.1"; // the badge: keep it the same as the top entry in version.js
const versionElement = document.getElementById("version");
const currentUser = localStorage.getItem("currentUserEmail");
const sideBarName = document.getElementById("sidebar-username")

if (versionElement) {
    versionElement.textContent = APP_VERSION;
}

// ======================
// PROFILE IMAGE
// ======================
// The picture is part of the player data, which is sent with every sync, so it is kept small.

const PICTURE_SIDE = 512;
const PICTURE_MAX_CHARS = 200000;

// Returns a smaller copy (at most 512 px), or null if it can't be read or would not get smaller
function shrinkPicture(dataUrl) {
    return new Promise((resolve) => {
        const img = new Image();
        img.onerror = () => resolve(null);
        img.onload = () => {
            try {
                const scale = Math.min(1, PICTURE_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
                const canvas = document.createElement("canvas");
                canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
                canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
                canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
                const out = canvas.toDataURL("image/webp", 0.85);
                resolve(out.length < dataUrl.length ? out : null);
            } catch (e) {
                resolve(null);
            }
        };
        img.src = dataUrl;
    });
}

function showPicture(src) {
    if (!profileImage || !src) return;
    profileImage.src = src;
    profileImage.hidden = false;
}

// Once: shrink a big picture that was saved before this existed. The full-size one stays on this device.
async function shrinkSavedPicture() {
    loadPlayer();
    const big = playerData.profileImage;
    if (!big || big.length <= PICTURE_MAX_CHARS || big.startsWith("data:image/gif")) return;
    const small = await shrinkPicture(big);
    if (!small) return;
    loadPlayer();
    if (playerData.profileImage !== big) return; // changed meanwhile
    playerData.profileImage = small;
    savePlayer();
    showPicture(small);
    try { localStorage.setItem(currentUser + "_profileImageBackup", big); } catch (e) { }
}

if (profileImage && typeof whenSyncReady === "function") {
    whenSyncReady(() => { if (window.hasPulledSuccessfully) setTimeout(shrinkSavedPicture, 1500); });
}

if (profileImage && profileImageInput) {
    document.getElementById("change-picture").addEventListener("click", function () {
        profileImageInput.click();
    });

    profileImageInput.addEventListener("change", function () {
        const file = profileImageInput.files[0];
        const clearChoice = () => { profileImageInput.value = ""; }; // so the same file can be picked again

        if (!file) {
            return;
        }

        const reader = new FileReader();

        reader.onload = async function (event) {
            const small = await shrinkPicture(event.target.result);
            if (!small && event.target.result.length > PICTURE_MAX_CHARS) {
                alert("That picture could not be used. Try a JPG or PNG.");
                return;
            }
            playerData.profileImage = small || event.target.result;

            savePlayer();

            showPicture(playerData.profileImage);
            closeProfileForm();
        };

        reader.readAsDataURL(file);
        clearChoice();
    });
}

// ======================
// PLAYER DATA
// ======================

let playerData = {
    name: "",
    level: 1,
    xp: 0,
    profileImage: "",
    lastResetDate: "",
};

// ======================
// SAVE / LOAD
// ======================

function savePlayer() {
    localStorage.setItem(currentUser + "_playerData", JSON.stringify(playerData));
    localStorage.setItem(currentUser + "_playerData_modifiedAt", Date.now());
    if (typeof syncPush === "function") {
        syncPush();
    }
}

function loadPlayer() {
    const savedPlayer = localStorage.getItem(currentUser + "_playerData");

    if (savedPlayer) {
        playerData = JSON.parse(savedPlayer);

        // Safety for older player data
        if (typeof playerData.level !== "number") {
            playerData.level = 1;
        }

        if (typeof playerData.xp !== "number") {
            playerData.xp = 0;
        }
    }
}

loadPlayer();

// ======================
// XP SYSTEM
// ======================

function getXPRequired(level) {
    return Math.floor(100 * Math.pow(1.1, level - 1));
}

// ======================
// UPDATE UI
// ======================

function updateUI() {
    if (levelElement) {
        levelElement.textContent = "Level " + playerData.level;
    }

    if (xpNumberSpan) {
        const xpRequired = getXPRequired(playerData.level);

        xpNumberSpan.textContent = `${playerData.xp} / ${xpRequired}`;
    }

    if (xpFill) {
        const xpRequired = getXPRequired(playerData.level);

        const percentage = (playerData.xp / xpRequired) * 100;

        xpFill.style.width = percentage + "%";
    }

    document.dispatchEvent(new Event("xpChanged")); // xp.js draws the log, the rewards and the Home links
}

// ======================
// XP LOG
// ======================
// playerData.xpLog = { "YYYY-MM-DD": [{ t, xp, name, kind, id }] }, the last 30 days.
// kind: "quest", "missed", "cancelled" or "back". A missed quest is written on the day it was missed.

const XP_LOG_DAYS = 30;

function xpDayKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function logXP(amount, source) {
    if (!playerData.xpLog || typeof playerData.xpLog !== "object") playerData.xpLog = {};
    const log = playerData.xpLog;
    const now = new Date();
    if (!playerData.xpLogFrom) playerData.xpLogFrom = xpDayKey(now);
    const day = source.day || xpDayKey(now);
    if (!Array.isArray(log[day])) log[day] = [];
    log[day].push({ t: now.getTime(), xp: amount, name: source.name || "Other", kind: source.kind || "quest", id: source.id });
    const oldest = xpDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - XP_LOG_DAYS + 1));
    Object.keys(log).forEach((key) => { if (key < oldest) delete log[key]; });
}

// Undo: the line of that completion disappears again
function unlogXP(id, day) {
    const list = playerData.xpLog && playerData.xpLog[day];
    if (!Array.isArray(list)) return false;
    for (let i = list.length - 1; i >= 0; i--) {
        if (list[i].id === id && list[i].kind === "quest") {
            list.splice(i, 1);
            return true;
        }
    }
    return false;
}

// ======================
// FREE CANCELS
// ======================
// playerData.xpLoss.cancels = [{ id, day }], the free cancels used this week (Monday to Sunday)

function getFreeCancels() {
    const loss = playerData.xpLoss || {};
    const allowed = Number.isInteger(loss.freeCancels) ? loss.freeCancels : 3;
    const now = new Date();
    const monday = xpDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)));
    const used = (Array.isArray(loss.cancels) ? loss.cancels : []).filter((c) => c.day >= monday);
    return { allowed, used, left: Math.max(0, allowed - used.length) };
}

// ======================
// ADD XP
// ======================

// source (optional): { name, id, kind, day }, for the XP log
function addXP(amount, source) {
    if (amount <= 0) {
        return;
    }

    if (source) logXP(amount, source);
    // Highest level ever: a reward he earned stays earned when the level drops
    playerData.bestLevel = Math.max(Number(playerData.bestLevel) || 1, playerData.level);

    playerData.xp += amount;

    let xpRequired = getXPRequired(playerData.level);

    while (playerData.xp >= xpRequired) {
        playerData.xp -= xpRequired;

        playerData.level++;

        xpRequired = getXPRequired(playerData.level);
    }

    playerData.bestLevel = Math.max(playerData.bestLevel, playerData.level);

    savePlayer();

    updateUI();
}

// ======================
// REMOVE XP
// ======================

function removeXP(amount) {
    if (amount <= 0) {
        return;
    }

    playerData.bestLevel = Math.max(Number(playerData.bestLevel) || 1, playerData.level);
    playerData.xp -= amount;

    while (playerData.xp < 0 && playerData.level > 1) {
        playerData.level--;

        const previousLevelXP = getXPRequired(playerData.level);

        playerData.xp += previousLevelXP;
    }

    // Prevent negative XP at Level 1
    if (playerData.level <= 1 && playerData.xp < 0) {
        playerData.level = 1;
        playerData.xp = 0;
    }

    savePlayer();

    updateUI();
}

// ======================
// RESET PROGRESSION
// ======================

function resetProgression() {
    playerData.level = 1;
    playerData.xp = 0;
    playerData.bestLevel = 1;

    savePlayer();

    updateUI();
}

// ======================
// INITIAL UI
// ======================

loadPlayer();

updateUI();

showPicture(playerData.profileImage);

if (sideBarName) {
    sideBarName.textContent = playerData.name;
}
// ======================
// PLAYER NAME
// ======================

const nameInput = document.getElementById("name");

const displayName = document.getElementById("display-name");

const profileForm = document.getElementById("profile-form");

function showName() {
    if (displayName) displayName.textContent = playerData.name || "Add your name";
}

function closeProfileForm() {
    if (profileForm) profileForm.hidden = true;
}

showName();

if (profileForm && nameInput) {
    document.getElementById("edit-profile").addEventListener("click", function () {
        profileForm.hidden = !profileForm.hidden;
        if (profileForm.hidden) return;
        nameInput.value = playerData.name || "";
        nameInput.focus();
    });
    document.getElementById("cancel-profile").addEventListener("click", closeProfileForm);

    profileForm.addEventListener("submit", function (event) {
        event.preventDefault();

        const newName = nameInput.value.trim();

        if (newName !== "") {
            playerData.name = newName;

            savePlayer();

            showName();
            const sidebarName = document.getElementById("sidebar-username");
            if (sidebarName) sidebarName.textContent = playerData.name;
        }

        closeProfileForm();
    });
}
