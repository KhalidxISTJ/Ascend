// =====================================================
// APP BLOCKER (a card on the Phone time page)
// Only the settings are here. The blocking is done by the phone app (BlockService and AppBlocker
// in the Android project), so it also works while Ascend is closed. The settings live on the phone.
// Looser settings count from tomorrow, stricter ones at once. The first day everything counts at once.
// =====================================================
(function () {
  const $ = (id) => document.getElementById(id);
  const boxes = () => [...document.querySelectorAll("#abForm [data-pkg]")];
  const DEFAULTS = { on: false, limit: 120, extra: 1, apps: [{ pkg: "com.google.android.youtube" }, { pkg: "com.instagram.android" }] };
  let phone = null;
  let filled = false; // the form is filled in once, so coming back to the page never wipes what he typed

  function getPhone() {
    if (typeof Capacitor === "undefined" || typeof Capacitor.isNativePlatform !== "function" || !Capacitor.isNativePlatform()) return null;
    try { phone = phone || Capacitor.registerPlugin("AscendOverlay"); } catch (e) { }
    return phone || (Capacitor.Plugins && Capacitor.Plugins.AscendOverlay) || null;
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    node.textContent = text;
    return node;
  }

  function length(minutes) {
    if (minutes < 60) return `${minutes}m`;
    return minutes % 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes / 60}h`;
  }

  const names = (settings) => (settings.apps || []).map((app) => app.name).join(" and ");
  const describe = (settings) => settings.on ? `${names(settings)}, ${length(settings.limit)} a day` : "off";

  function permission(text, ask) {
    const button = el("button", "lh-btn lh-main", "Allow");
    button.type = "button";
    button.onclick = async () => {
      try { await ask(); } catch (e) { $("abError").textContent = "Could not open the settings of your phone."; }
    };
    $("abState").append(el("p", "lh-muted", text), button);
  }

  function draw(state) {
    const box = $("abState");
    box.innerHTML = "";
    const active = state.active || {};
    if (active.on) {
      const line = el("div", "lh-line", "");
      const left = active.limit - state.usedMinutes;
      line.append(el("strong", "", `${length(state.usedMinutes)} of ${length(active.limit)}`), el("span", "", left > 0 ? `${length(left)} left` : "Blocked until midnight"));
      box.append(line, el("p", "lh-muted", names(active)));
    } else {
      box.append(el("p", "lh-muted", "Pick a time for YouTube and Instagram. When it is used up, they are blocked until midnight."));
    }
    if (state.pending) box.append(el("p", "lh-since", `From tomorrow: ${describe(state.pending)}`));
    if (!state.usage) permission("Ascend needs Usage access to see which app is open.", () => getPhone().requestPhoneTime());
    if (!state.overlay) permission("Ascend needs Display over other apps to cover them.", () => getPhone().requestDraw());
    if (active.on && state.usage && state.overlay && !state.running) box.append(el("p", "lh-error", "It is on, but not running. Close Ascend and open it again."));
    box.append(el("p", "lh-muted", state.firstDay
      ? "First day: you can change everything to try it. After today, turning it off or adding time only counts from the next day."
      : "Less time counts at once. Turning it off or adding time counts from tomorrow."));

    $("abForm").hidden = false;
    if (filled) return;
    filled = true;
    const settings = state.pending || (active.apps ? active : DEFAULTS);
    $("abOn").checked = !!settings.on;
    $("abLimit").value = settings.limit;
    $("abExtra").value = settings.extra || 0;
    boxes().forEach((input) => { input.checked = settings.apps.some((app) => app.pkg === input.dataset.pkg); });
  }

  async function refresh() {
    const plugin = getPhone();
    const box = $("abState");
    if (!plugin) {
      box.replaceChildren(el("p", "lh-muted pt-last", "Set this up in Ascend on your phone."));
      return;
    }
    try {
      const state = await plugin.getBlocker();
      if (state.supported) draw(state);
      else box.replaceChildren(el("p", "lh-muted pt-last", "This phone's Android is too old for the app blocker."));
    } catch (error) {
      box.replaceChildren(el("p", "lh-muted pt-last", "Rebuild the app in Android Studio to use the app blocker."));
    }
  }

  $("abForm").onsubmit = async (e) => {
    e.preventDefault();
    const limit = Number($("abLimit").value);
    const extra = Number($("abExtra").value);
    const apps = boxes().filter((input) => input.checked).map((input) => ({ pkg: input.dataset.pkg, name: input.dataset.name }));
    const error = !apps.length ? "Pick at least one app."
      : !Number.isInteger(limit) || limit < 5 || limit > 600 ? "Pick 5 to 600 minutes."
      : $("abExtra").value === "" || !Number.isInteger(extra) || extra < 0 || extra > 3 ? "Pick 0 to 3 times." : "";
    $("abError").textContent = error;
    if (error) return;
    try {
      const state = await getPhone().setBlocker({ settings: { on: $("abOn").checked, limit, extra, apps } });
      draw(state);
      $("ptSaid").textContent = state.pending ? "Saved. It counts from tomorrow." : "Saved.";
      setTimeout(refresh, 1500); // by then the blocker is running
    } catch (e2) {
      $("abError").textContent = "Could not save it. Try again.";
    }
  };

  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  refresh();
})();
