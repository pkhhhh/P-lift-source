const paths = {
  calendar: "/", split: "/split", calories: "/calories", weight: "/weight",
  exercises: "/exercises", sets: "/sets", plates: "/plates", ai: "/aicoach",
  social: "/socialbeta", settings: "/settings",
};
const routes = new Map(Object.entries(paths).map(([tab, path]) => [path, tab]));
for (const path of ["/calendar", "/index.html", "/ui1", "/ui2", "/welcome"]) {
  routes.set(path, "calendar");
}

const modules = new Map();
let navigation = 0;

export function loadedTab(tab) {
  return modules.get(tab);
}

async function load(tab) {
  if (modules.has(tab)) return;
  const file = tab === "ai" ? "aicoach" : tab;
  const module = await import("/js/tabs/" + file + ".js");
  modules.set(tab, module);
}

export function currentRoute() {
  const path = location.protocol === "file:" ? location.hash.slice(1) || "/" : location.pathname;
  const tab = routes.get(path.toLowerCase().replace(/\/+$/, "") || "/");
  if (tab) return tab;
  write("replaceState", "calendar");
  return "calendar";
}

function write(method, tab, data = null) {
  const path = paths[tab];
  const ui = history.state?.ui || (location.pathname === "/ui1" ? "v1" : "v2");
  const url = location.protocol === "file:" ? "#" + path : path;
  if (method === "pushState") history.pushState({ ...data, ui }, "", url);
  else history.replaceState({ ...data, ui }, "", url);
}

export function createRouter({ activate, showSettings, dialog, active, ready, onError }) {
  async function navigate(tab, { restore = false, transient = false } = {}) {
    if (!Object.hasOwn(paths, tab)) tab = "calendar";
    const ticket = ++navigation;
    const settings = tab === "settings";
    const background = restore ? history.state?.background : active();
    const view = settings ? (background && background !== "settings" && Object.hasOwn(paths, background) ? background : "calendar") : tab;
    try {
      if (!modules.has(view) || (settings && !modules.has("settings"))) {
        await Promise.all([load(view), ...(settings ? [load("settings")] : [])]);
      }
    } catch (error) {
      if (ticket === navigation) onError(error);
      return;
    }
    if (ticket !== navigation || !ready()) return;
    if (!restore && !transient && currentRoute() !== tab) {
      write(dialog.open && !settings ? "replaceState" : "pushState", tab, settings ? { background: view } : null);
    }
    if (!settings && dialog.open) dialog.close();
    if (!settings || restore) activate(view, restore);
    if (settings && !dialog.open) showSettings();
  }

  function restore() {
    return navigate(currentRoute(), { restore: true });
  }

  let returningUi;
  dialog.addEventListener("close", () => {
    if (dialog.open || currentRoute() !== "settings") return;
    if (history.state?.background) {
      returningUi = history.state.ui;
      history.back();
    } else write("replaceState", active());
  });
  window.addEventListener("popstate", () => {
    if (returningUi) {
      const ui = returningUi;
      returningUi = null;
      const url = location.pathname === "/ui1" && ui === "v2" ? "/" : location.href;
      history.replaceState({ ...history.state, ui }, "", url);
    }
    if (ready()) void restore();
  });
  return { navigate, restore };
}
