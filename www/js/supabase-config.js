const SUPABASE_URL = 'https://cmjvwciwnfeaipzreagu.supabase.co';
const SUPABASE_KEY = 'sb_publishable_BcbmSgqBI5r9sbcl_WcdAw_1t0cnNvO';
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const googleSignINBtn = document.getElementById("google-signin-btn");
let lastSeenUpdatedAt = null

if (googleSignINBtn) {
    googleSignINBtn.addEventListener('click', async () => {
        const isNative = window.Capacitor && window.Capacitor.isNativePlatform();

        if (isNative) {
            const { data, error } = await supabaseClient.auth.signInWithOAuth({
                provider: 'google',
                options: {
                    redirectTo: 'com.khalid.ascend://auth-callback',
                    skipBrowserRedirect: true
                }
            });
            if (error) {
                console.error('Sign-in error:', error.message);
                return;
            }
            await window.Capacitor.Plugins.Browser.open({ url: data.url });
        } else {
            const basePath = window.location.pathname.substring(0, window.location.pathname.lastIndexOf('/') + 1);
            const { error } = await supabaseClient.auth.signInWithOAuth({
                provider: 'google',
                options: {
                    redirectTo: window.location.origin + basePath + 'syncing.html'
                }
            });
            if (error) {
                console.error('Sign-in error:', error.message);
            }
        }
    });
}

// ---- SYNC LOGIC ----
const SYNC_FEATURES = {
    questDeletes: 'questDeletes', // must stay above quests (see applyRemoteData)
    quests: 'savedQuests',
    skillTree: 'skillTree',
    codexDecks: 'deckList',
    playerData: 'playerData',
    questSections: 'questSections',
    questCategories: 'questCategories',
    library: 'ascendLibrary',
    lastResetDate: 'lastResetDate',
    motivation: 'motivationEntries',
    journal: 'journalEntries',
    sleepRhythm: 'sleepRhythm',
    deaths: 'fortniteDeaths',
    deadlines: 'deadlines',
    weeklyReviews: 'weeklyReviews',
    libraryHours: 'libraryHours',
    phoneTime: 'phoneTime',
    rewards: 'rewards',
};

function getPrefix() {
    const email = localStorage.getItem('currentUserEmail');
    return email ? `${email}_` : 'null_';
}

function safeParse(raw) {
    try {
        return JSON.parse(raw);
    } catch {
        return raw; // not JSON — just a plain string, use as-is
    }
}

function collectLocalData() {
    const prefix = getPrefix();
    const bundle = {};
    bundle.username = localStorage.getItem('username');
    for (const [label, key] of Object.entries(SYNC_FEATURES)) {
        const raw = localStorage.getItem(prefix + key);
        bundle[label] = raw ? safeParse(raw) : null;
        const modifiedAt = localStorage.getItem(prefix + key + '_modifiedAt');
        bundle[label + '_modifiedAt'] = modifiedAt ? parseInt(modifiedAt, 10) : 0;
    }
    return bundle;
}

// ---- time helpers ----
// The cloud returns times like "2026-12-23T12:00:00.123+00:00" while this device
// writes "...123Z". They are the same moment, so compare them as numbers.
function toMs(value) {
    const t = Date.parse(value);
    return isNaN(t) ? null : t;
}
function sameTime(a, b) {
    const x = toMs(a);
    const y = toMs(b);
    return x !== null && y !== null && x === y;
}

function hasFeatureValue(bundle, label) {
    return !!bundle && bundle[label] !== undefined && bundle[label] !== null;
}

// True if this device holds something the cloud copy does not have yet
// (a feature the cloud lacks, or one this device changed more recently).
function localNewerThan(remoteBundle) {
    const local = collectLocalData();
    for (const label of Object.keys(SYNC_FEATURES)) {
        if (!hasFeatureValue(local, label)) continue;
        if (!hasFeatureValue(remoteBundle, label)) return true;
        if ((local[label + '_modifiedAt'] || 0) > (remoteBundle[label + '_modifiedAt'] || 0)) return true;
    }
    return false;
}

// Build what should be stored in the cloud: for every feature, the newer of the
// two copies. Without this, a device that was behind would upload its old copy of
// everything and wipe out newer changes made on another device.
function mergeBundles(local, remote) {
    const merged = Object.assign({}, remote || {});
    merged.username = local.username || (remote && remote.username) || null;
    for (const label of Object.keys(SYNC_FEATURES)) {
        const localHas = hasFeatureValue(local, label);
        const remoteHas = hasFeatureValue(remote, label);
        const lm = local[label + '_modifiedAt'] || 0;
        const rm = remoteHas ? (remote[label + '_modifiedAt'] || 0) : 0;
        if (localHas && (!remoteHas || lm > rm)) {
            merged[label] = local[label];
            merged[label + '_modifiedAt'] = lm;
        }
    }
    return merged;
}

// Same content, whatever order the keys are in (the database may reorder them)
function sameSyncValue(a, b) {
    const tidy = (v) => {
        if (Array.isArray(v)) return v.map(tidy);
        if (v && typeof v === 'object') {
            const out = {};
            Object.keys(v).sort().forEach((k) => { out[k] = tidy(v[k]); });
            return out;
        }
        return v;
    };
    return JSON.stringify(tidy(a)) === JSON.stringify(tidy(b));
}

// ---- quests are synced one by one ----
// Every quest the person changes gets mAt (the time of that change), and a deleted quest leaves a
// note in questDeletes { id: time }. When two devices both changed the list, each quest is taken
// from the device that changed it last, instead of one whole list replacing the other.

function questKey(quest, doubles) {
    const id = String(quest.createdAt);
    return doubles.has(id) ? id + '|' + quest.name : id; // some old quests share the same id
}

function findDoubleIds(...lists) {
    const doubles = new Set();
    lists.forEach((list) => {
        const seen = new Set();
        list.forEach((q) => {
            const id = String(q.createdAt);
            if (seen.has(id)) doubles.add(id);
            seen.add(id);
        });
    });
    return doubles;
}

// A finished one-time quest from an earlier day: every device drops these by itself
function isOldFinishedQuest(quest, todayKey) {
    const doneOn = quest.completedOn || quest.dueDate || '';
    return !!quest.completed && !['weekly', 'daily', 'custom'].includes(quest.recurring) && !quest.adaptive && doneOn < todayKey;
}

function syncTodayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function readQuestDeletes() {
    const map = safeParse(localStorage.getItem(getPrefix() + 'questDeletes') || '{}');
    return map && typeof map === 'object' && !Array.isArray(map) ? map : {};
}

// Call before saving something the PERSON did. oldList = the list before, newList = after.
// Marks what changed and notes what was deleted. all = true marks every quest (restore a backup).
function stampQuestChanges(oldList, newList, all) {
    const now = Date.now();
    const doubles = findDoubleIds(oldList, newList);
    const before = new Map(oldList.map((q) => [questKey(q, doubles), q]));
    const deletes = readQuestDeletes();
    newList.forEach((q) => {
        const key = questKey(q, doubles);
        const old = before.get(key);
        before.delete(key);
        if (old && !all && sameSyncValue({ ...old, mAt: 0 }, { ...q, mAt: 0 })) return;
        q.mAt = Math.max(now, (Number(old && old.mAt) || 0) + 1, (Number(deletes[key]) || 0) + 1);
    });
    const today = syncTodayKey();
    const gone = [...before].filter(([, q]) => !isOldFinishedQuest(q, today));
    if (gone.length) {
        gone.forEach(([key, q]) => { deletes[key] = Math.max(now, (Number(q.mAt) || 0) + 1); });
        Object.keys(deletes).forEach((key) => { if (deletes[key] < now - 90 * 86400000) delete deletes[key]; });
        localStorage.setItem(getPrefix() + 'questDeletes', JSON.stringify(deletes));
        localStorage.setItem(getPrefix() + 'questDeletes_modifiedAt', String(now));
    }
}

// One list out of two. newer = the list that was saved last: it decides ties, the order, and
// quests from before this feature (they have no mAt).
function mergeQuestLists(newer, older, deletes) {
    const doubles = findDoubleIds(newer, older);
    const today = syncTodayKey();
    const rest = new Map(older.map((q) => [questKey(q, doubles), q]));
    const merged = [];
    const keep = (q, key) => {
        if (key in deletes && Number(deletes[key]) >= (Number(q.mAt) || 0)) return;
        if (!isOldFinishedQuest(q, today)) merged.push(q);
    };
    newer.forEach((q) => {
        const key = questKey(q, doubles);
        const other = rest.get(key);
        rest.delete(key);
        keep(other && (Number(other.mAt) || 0) > (Number(q.mAt) || 0) ? other : q, key);
    });
    rest.forEach((q, key) => { if (Number(q.mAt)) keep(q, key); });
    return merged;
}

// Combines the cloud's quests with the ones here. Returns true when the list here changed.
function applyRemoteQuests(bundle, prefix) {
    const deletesHere = readQuestDeletes();
    const deletesThere = bundle.questDeletes && typeof bundle.questDeletes === 'object' ? bundle.questDeletes : {};
    const deletes = { ...deletesThere };
    Object.keys(deletesHere).forEach((k) => { deletes[k] = Math.max(Number(deletes[k]) || 0, Number(deletesHere[k]) || 0); });
    if (Object.keys(deletes).length) {
        const here = parseInt(localStorage.getItem(prefix + 'questDeletes_modifiedAt') || '0', 10);
        const there = bundle.questDeletes_modifiedAt || 0;
        const stamp = sameSyncValue(deletes, deletesThere) ? there : sameSyncValue(deletes, deletesHere) && here > there ? here : Math.max(here, there) + 1;
        localStorage.setItem(prefix + 'questDeletes', JSON.stringify(deletes));
        localStorage.setItem(prefix + 'questDeletes_modifiedAt', String(stamp));
    }

    if (!Array.isArray(bundle.quests)) return false;
    const raw = localStorage.getItem(prefix + 'savedQuests');
    const here = raw === null ? null : safeParse(raw);
    const stampHere = parseInt(localStorage.getItem(prefix + 'savedQuests_modifiedAt') || '0', 10);
    const stampThere = bundle.quests_modifiedAt || 0;
    if (Array.isArray(here) && stampHere === stampThere) return false;

    const merged = !Array.isArray(here) ? bundle.quests
        : stampThere > stampHere ? mergeQuestLists(bundle.quests, here, deletes)
        : mergeQuestLists(here, bundle.quests, deletes);
    const sameAsHere = Array.isArray(here) && sameSyncValue(merged, here);
    let stamp;
    if (sameSyncValue(merged, bundle.quests)) stamp = Math.max(stampThere, stampHere); // nothing of ours is missing there
    else if (sameAsHere && stampHere > stampThere) return false;                       // nothing of theirs is missing here
    else stamp = Math.max(stampHere, stampThere) + 1;                                  // a mix: the cloud needs it too
    if (!sameAsHere) localStorage.setItem(prefix + 'savedQuests', JSON.stringify(merged));
    localStorage.setItem(prefix + 'savedQuests_modifiedAt', String(stamp));
    return !sameAsHere;
}

function applyRemoteData(bundle) {
    if (!bundle || typeof bundle !== 'object') { return []; }
    if (bundle.username) {
        localStorage.setItem('username', bundle.username);
    }
    const prefix = getPrefix();
    const changedLabels = [];

    if (applyRemoteQuests(bundle, prefix)) changedLabels.push('quests');

    for (const [label, key] of Object.entries(SYNC_FEATURES)) {
        if (label === 'quests' || label === 'questDeletes') continue; // done above, one by one
        if (bundle[label] !== undefined && bundle[label] !== null) {
            const remoteModified = bundle[label + '_modifiedAt'] || 0;
            const localModifiedRaw = localStorage.getItem(prefix + key + '_modifiedAt');
            const localModified = localModifiedRaw ? parseInt(localModifiedRaw, 10) : 0;
            const localHasValue = localStorage.getItem(prefix + key) !== null;

            const value = bundle[label];

            // "Today's reset is done" only counts together with the quests it was done on. If this
            // device holds newer quests than the cloud, it still has to reset those itself.
            if (label === 'lastResetDate' && localHasValue) {
                const questsHere = parseInt(localStorage.getItem(prefix + SYNC_FEATURES.quests + '_modifiedAt') || '0', 10);
                if (questsHere > (bundle.quests_modifiedAt || 0)) continue;
            }

            // Newer stamp but the same content: take the stamp, nothing to redraw or reload
            if (remoteModified > localModified && localHasValue &&
                sameSyncValue(safeParse(localStorage.getItem(prefix + key)), value)) {
                localStorage.setItem(prefix + key + '_modifiedAt', String(remoteModified));
                continue;
            }

            // Newer cloud wins. Also load it if this device has never had this feature at all.
            if (remoteModified > localModified || !localHasValue) {
                changedLabels.push(label);
                localStorage.setItem(prefix + key, typeof value === 'string' ? value : JSON.stringify(value));
                if (bundle[label + '_modifiedAt']) {
                    localStorage.setItem(prefix + key + '_modifiedAt', String(bundle[label + '_modifiedAt']));
                }
            }
        }
    }

    // Only re-draw the quests when they actually changed (the Quests page also
    // listens for dataPulled, so this is just a safety net for other pages).
    if (changedLabels.includes('quests') && typeof loadQuests === 'function' && typeof renderQuests === 'function') {
        loadQuests();
        renderQuests();
    }

    // Tell pages which features changed so they can reload themselves
    if (changedLabels.length > 0) {
        document.dispatchEvent(new CustomEvent('dataPulled', { detail: { changed: changedLabels } }));
    }
    return changedLabels;
}

window.hasPulledSuccessfully = false;
let currentSyncState = "Waiting"
function setSyncStatus(state) {
    currentSyncState = state
    const syncState = document.getElementById("sync-status")
    if (syncState === null) { return }
    if (state === "syncing") {
        syncState.textContent = "🔄"
    } else if (state === "synced") {
        syncState.textContent = "✅"
    } else if (state === "error") {
        syncState.textContent = "⚠️"
    } else {
        syncState.textContent = "⏳"
    }
}
document.addEventListener("navLoaded", () => { setSyncStatus(currentSyncState) })

async function pullFromSupabase(userId, event) {
    setSyncStatus("syncing");
    let row = null;
    let error = null;
    try {
        const res = await supabaseClient
            .from('user_data')
            .select('data, updated_at')
            .eq('user_id', userId)
            .maybeSingle();
        row = res.data;
        error = res.error;
    } catch (err) {
        error = err || { message: 'Pull failed' };
    }

    if (error) {
        console.error('Pull error:', error.message);
        setSyncStatus("error");
        // Pushing is still safe: every push reads the cloud copy first and keeps
        // whichever version of each feature is newer.
        window.hasPulledSuccessfully = true;
        window.syncReady = true;
        window.dispatchEvent(new Event('syncReady'));
        scheduleSyncRetry();
        return;
    }

    if (row) {
        applyRemoteData(row.data);
        lastSeenUpdatedAt = row.updated_at;
        console.log('Pulled synced data from Supabase');
    } else {
        console.log('No synced row yet — pushing local data as the first sync');
    }

    // Mark the pull as resolved before the push below, so that
    // push isn't blocked by the very gate it needs to pass.
    window.hasPulledSuccessfully = true;
    setSyncStatus("synced");
    startRealtime(userId);

    // First sync, or this device has changes the cloud never received
    // (saved offline, or the app was closed before the push went out).
    if (!row || localNewerThan(row.data) || syncDirty) {
        await pushToSupabase(userId);
    }

    window.syncReady = true;
    window.dispatchEvent(new Event('syncReady'));

    if (window.location.pathname.endsWith('syncing.html')) {
        window.location.href = 'index.html';
    }
}

// ---- pushing ----
let syncDirty = false;        // something was saved here that the cloud may not have yet
let pushInFlight = false;
let pushQueued = false;
let syncRetryTimer = null;
let syncRetryDelay = 5000;

function scheduleSyncRetry() {
    clearTimeout(syncRetryTimer);
    syncRetryTimer = setTimeout(() => {
        const userId = localStorage.getItem('currentUserId');
        if (userId) { pushToSupabase(userId); }
    }, syncRetryDelay);
    syncRetryDelay = Math.min(syncRetryDelay * 2, 60000);
}

async function readCloudRow(userId) {
    return supabaseClient
        .from('user_data')
        .select('data, updated_at')
        .eq('user_id', userId)
        .maybeSingle();
}

async function writeCloudRow(userId, merged, now) {
    return supabaseClient
        .from('user_data')
        .upsert({ user_id: userId, data: merged, updated_at: now }, { onConflict: 'user_id' });
}

// Read the cloud copy, take anything newer from it, then upload the merged result.
// Returns true when the cloud is up to date afterwards.
async function mergeAndPush(userId) {
    for (let attempt = 0; attempt < 3; attempt++) {
        const { data: row, error } = await readCloudRow(userId);
        if (error) {
            console.error('Push error (reading cloud):', error.message);
            return false;
        }
        const remote = row && row.data && typeof row.data === 'object' ? row.data : null;
        if (remote) { applyRemoteData(remote); }   // newer cloud copies land here first

        if (row && !localNewerThan(remote)) {
            lastSeenUpdatedAt = row.updated_at;    // nothing of ours is newer: nothing to upload
            return true;
        }

        const merged = mergeBundles(collectLocalData(), remote);
        const now = new Date().toISOString();

        if (!row) {
            const { error: upErr } = await writeCloudRow(userId, merged, now);
            if (upErr) { console.error('Push error:', upErr.message); return false; }
            lastSeenUpdatedAt = now;
            console.log('Pushed local data to Supabase');
            return true;
        }

        // Only write if nobody else wrote since we read (so two devices can't clobber each other)
        const { data: updated, error: updErr } = await supabaseClient
            .from('user_data')
            .update({ data: merged, updated_at: now })
            .eq('user_id', userId)
            .eq('updated_at', row.updated_at)
            .select('user_id');

        if (!updErr && updated && updated.length > 0) {
            lastSeenUpdatedAt = now;
            console.log('Pushed local data to Supabase');
            return true;
        }

        if (!updErr) {
            // Zero rows changed. Either another device wrote just now, or the time
            // comparison did not match. Look again to find out which.
            const { data: again } = await supabaseClient
                .from('user_data')
                .select('updated_at')
                .eq('user_id', userId)
                .maybeSingle();
            if (again && !sameTime(again.updated_at, row.updated_at)) {
                continue;   // someone else wrote: read, merge and try again
            }
        } else {
            console.warn('Conditional update failed, falling back:', updErr.message);
        }

        // Nobody else wrote, so a plain write of the merged data is safe.
        const { error: upErr } = await writeCloudRow(userId, merged, now);
        if (upErr) { console.error('Push error:', upErr.message); return false; }
        lastSeenUpdatedAt = now;
        console.log('Pushed local data to Supabase');
        return true;
    }
    return false;
}

async function pushToSupabase(userId) {
    if (!window.hasPulledSuccessfully) {
        syncDirty = true;
        console.log('Skipping push — this device has not confirmed cloud data yet');
        return;
    }
    if (pushInFlight) {
        pushQueued = true;
        return;
    }
    pushInFlight = true;
    syncDirty = false;      // anything saved from now on sets it again
    setSyncStatus("syncing");
    let ok = false;
    try {
        ok = await mergeAndPush(userId);
    } catch (err) {
        console.error('Push error:', err && err.message);
        ok = false;
    }
    pushInFlight = false;
    if (ok) {
        syncRetryDelay = 5000;
        setSyncStatus(syncDirty || pushQueued ? "waiting" : "synced");
    } else {
        syncDirty = true;
        setSyncStatus("error");
        scheduleSyncRetry();   // offline or a server hiccup: try again, do not just give up
    }
    if (pushQueued) {
        pushQueued = false;
        pushToSupabase(userId);
    }
}

// Shared by every page (loads before index.js/quests.js/library.js): runs
// `callback` once Supabase's pull has genuinely finished (window.syncReady),
// or after a 6s fallback if signed out/offline/slow. Was previously copied
// into each page with its own local flag — call this instead of rolling a
// new copy.
function whenSyncReady(callback) {
    let ran = false;
    function run() {
        if (ran) return;
        ran = true;
        callback();
    }
    if (window.syncReady) {
        run();
    } else {
        window.addEventListener('syncReady', run, { once: true });
        setTimeout(run, 6000);
    }
}

// Fetch the cloud copy again and apply anything newer. quiet = don't flash the sync icon.
let refreshing = false;
async function refreshFromCloud(quiet) {
    const userId = localStorage.getItem('currentUserId');
    if (!userId || !window.hasPulledSuccessfully || refreshing) { return; }
    refreshing = true;
    try {
        if (!quiet) { setSyncStatus("syncing"); }
        const { data: check, error: checkError } = await supabaseClient
            .from('user_data')
            .select('updated_at')
            .eq('user_id', userId)
            .maybeSingle();
        if (check && !checkError && sameTime(check.updated_at, lastSeenUpdatedAt)) {
            if (!quiet) { setSyncStatus(syncDirty ? "waiting" : "synced"); }
            if (syncDirty) { flushSyncPush(); }
            return;
        }
        const { data: row, error } = await readCloudRow(userId);
        if (error) {
            console.error('Refresh error:', error.message);
            if (!quiet) { setSyncStatus("error"); }
            return;
        }
        if (row) {
            applyRemoteData(row.data);
            lastSeenUpdatedAt = row.updated_at;
            // this device may hold changes the cloud copy does not have
            if (localNewerThan(row.data)) { flushSyncPush(); }
        }
        if (!quiet) { setSyncStatus("synced"); }
    } catch (err) {
        console.error('Refresh error:', err && err.message);
        if (!quiet) { setSyncStatus("error"); }
    } finally {
        refreshing = false;
    }
}

// Coming back to the app/tab, or getting internet back, refreshes from the cloud.
// Leaving the app/tab sends any unsent changes right away (the 0.8 second wait
// below would otherwise be cut short when the app is switched away or closed).
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
        refreshFromCloud(false);
    } else if (syncDirty) {
        flushSyncPush();
    }
});
window.addEventListener('pagehide', () => { if (syncDirty) { flushSyncPush(); } });
window.addEventListener('online', () => {
    if (syncDirty) { flushSyncPush(); }
    refreshFromCloud(false);
});

// A laptop that slept, or a tab left open for hours, can miss the live updates. When the
// clock jumps (it slept), or every 3 minutes while on screen, check the cloud again.
let lastSyncTick = Date.now();
let lastSyncCheck = Date.now();
setInterval(() => {
    const now = Date.now();
    const slept = now - lastSyncTick > 60000;
    lastSyncTick = now;
    if (slept || (document.visibilityState === 'visible' && now - lastSyncCheck > 180000)) {
        lastSyncCheck = now;
        refreshFromCloud(true);
    }
}, 5000);

// Realtime: when the cloud row changes, refetch it. We refetch instead of reading
// the event payload because the row is large and realtime payloads can be truncated.
let realtimeChannel = null;
let realtimeTimer = null;
function startRealtime(userId) {
    if (realtimeChannel) { return; }
    realtimeChannel = supabaseClient
        .channel('user-data-' + userId)
        .on('postgres_changes',
            { event: '*', schema: 'public', table: 'user_data', filter: 'user_id=eq.' + userId },
            () => {
                clearTimeout(realtimeTimer);
                realtimeTimer = setTimeout(() => { refreshFromCloud(true); }, 500);
            })
        .subscribe();
}

let syncTimer = null;
function flushSyncPush() {
    clearTimeout(syncTimer);
    const userId = localStorage.getItem('currentUserId');
    if (userId) {
        pushToSupabase(userId);
    }
}
function syncPush() {
    syncDirty = true;
    setSyncStatus("waiting");
    clearTimeout(syncTimer);
    syncTimer = setTimeout(flushSyncPush, 800);
}

// Run this on page load: checks if someone's signed in, and if so, syncs
let hasPulledOnce = false;

supabaseClient.auth.onAuthStateChange((event, session) => {
    console.log('AUTH EVENT:', event);
    if (session && session.user) {
        localStorage.setItem('currentUserId', session.user.id);
        localStorage.setItem('currentUserEmail', session.user.email);
        if (!hasPulledOnce) {
            hasPulledOnce = true;
            setTimeout(() => {
                pullFromSupabase(session.user.id, event);
            }, 0);
        }
    }
});

// Native app only: catch the redirect Android sends back after Google sign-in
if (window.Capacitor && window.Capacitor.isNativePlatform()) {
    window.Capacitor.Plugins.App.addListener('appUrlOpen', async ({ url }) => {
        if (url.includes('auth-callback')) {
            const hashPart = url.split('#')[1];
            if (hashPart) {
                const params = new URLSearchParams(hashPart);
                const access_token = params.get('access_token');
                const refresh_token = params.get('refresh_token');
                if (access_token && refresh_token) {
                    const { error } = await supabaseClient.auth.setSession({ access_token, refresh_token });
                    if (error) {
                        console.error('setSession error:', error.message);
                    }
                }
            }
            await window.Capacitor.Plugins.Browser.close();
            window.location.href = 'syncing.html';
        }
    });
}
// Pages that update themselves when cloud data arrives add their feature name here
// (library.js adds "library"), so the page is not reloaded under the person.
window.ascendLiveLabels = window.ascendLiveLabels || new Set();

function userIsTyping() {
    const a = document.activeElement;
    return !!a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
}

let reloadTimer = null;
function scheduleDataReload() {
    if (reloadTimer) return;
    // Never reload more than once every 10 seconds. A reload that is too soon is
    // delayed, not dropped, so the newest data always ends up on screen.
    const last = Number(sessionStorage.getItem("lastDataReload") || 0);
    let wait = Math.max(0, 10000 - (Date.now() - last));
    let typingWait = 0;
    const attempt = () => {
        // Do not reload while something is being typed (up to 30 seconds)
        if (userIsTyping() && typingWait < 30000) {
            typingWait += 2000;
            reloadTimer = setTimeout(attempt, 2000);
            return;
        }
        sessionStorage.setItem("lastDataReload", String(Date.now()));
        location.reload();
    };
    reloadTimer = setTimeout(attempt, wait);
}

document.addEventListener("dataPulled", (e) => {
    // Quests, Codex and anything registered as live refresh themselves
    const handled = Array.from(window.ascendLiveLabels);
    handled.push("lastResetDate"); // only bookkeeping, nothing on screen shows it
    if (document.getElementById("questList")) handled.push("quests");
    if (document.getElementById("deck-list")) handled.push("codexDecks");
    const needsReload = e.detail.changed.some((label) => !handled.includes(label));
    if (!needsReload) return;
    scheduleDataReload();
});
