// =====================================================
// THEMES
// Loaded first in every page's <head>, so the page never flashes in the old colors.
// Saved on this device only: "ascendTheme" (name) and "ascendThemePicture" (own background).
// The colors are in css/themes.css. The buttons are on the Settings page (settings.js).
// =====================================================
(function () {
  const THEMES = [
    { id: "", name: "Blueprint", colors: ["#1a2340", "#7dd3fc"] },
    { id: "black", name: "Black", colors: ["#000000", "#7dd3fc"] },
    { id: "forest", name: "Forest", colors: ["#122a1f", "#6bdfae"] },
    { id: "crimson", name: "Crimson", colors: ["#3a1a20", "#f0b9c1"] },
    { id: "violet", name: "Violet", colors: ["#2f1b42", "#dcc0f0"] },
    { id: "gold", name: "Gold", colors: ["#2e2412", "#ecc98a"] },
  ];
  const MAX_CHARS = 900000; // the browser gives an app about 5 MB for everything

  function read(key) {
    try { return localStorage.getItem(key) || ""; } catch (e) { return ""; }
  }

  function apply() {
    const root = document.documentElement;
    const theme = read("ascendTheme");
    if (THEMES.some((t) => t.id && t.id === theme)) root.dataset.theme = theme;
    else delete root.dataset.theme;
    const picture = read("ascendThemePicture");
    if (/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(picture)) {
      root.style.setProperty("--own-picture", `url("${picture}")`);
      root.dataset.picture = "1";
    } else {
      root.style.removeProperty("--own-picture");
      delete root.dataset.picture;
    }
  }

  // Makes the picture small enough to keep. Returns "" when it worked, else what to tell him.
  function setPicture(file) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onerror = () => { URL.revokeObjectURL(url); resolve("That picture could not be used. Try a JPG or PNG."); };
      img.onload = () => {
        URL.revokeObjectURL(url);
        let out = "";
        for (const [side, quality] of [[1600, 0.8], [1280, 0.7], [1000, 0.6], [800, 0.5]]) {
          const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
          canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
          out = canvas.toDataURL("image/jpeg", quality);
          if (out.length <= MAX_CHARS) break;
        }
        const before = read("ascendThemePicture");
        try {
          localStorage.setItem("ascendThemePicture", out);
          apply();
          resolve("");
        } catch (e) {
          try { if (before) localStorage.setItem("ascendThemePicture", before); } catch (e2) { }
          resolve("There is not enough room for that picture on this device.");
        }
      };
      img.src = url;
    });
  }

  window.ascendTheme = {
    list: THEMES,
    current: () => document.documentElement.dataset.theme || "",
    hasPicture: () => !!document.documentElement.dataset.picture,
    set: (id) => { localStorage.setItem("ascendTheme", id); apply(); },
    setPicture,
    removePicture: () => { localStorage.removeItem("ascendThemePicture"); apply(); },
  };

  apply();
  window.addEventListener("storage", (e) => { if (e.key === "ascendTheme" || e.key === "ascendThemePicture") apply(); });
})();
