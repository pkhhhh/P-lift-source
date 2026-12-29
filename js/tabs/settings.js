import "/js/tabs/aicoach.js";
import { ACCENT_PRESETS } from "/js/data/catalog.js";
import { el } from "/js/core/dom.js";
import { session, state } from "/js/core/state.js";
import {
  showToast, applyTheme, renderCalendar, CUSTOMIZABLE_TABS, hiddenTabsSet, saveHiddenTabs,
  applyTabVisibility, renderPlateCalculator, closeModal,
} from "/js/core/workspace.js";
import { saveState } from "/js/core/db.js";

  function renderSettingsDialog() {
    if (el.settingsAccountUsername) {
      el.settingsAccountUsername.textContent = session.currentUser ? session.currentUser.username : "";
    }
    if (el.settingsAccountEmail) {
      el.settingsAccountEmail.textContent =
        session.currentUser && session.currentUser.email ? `${session.currentUser.email} · Cloud synced` : "Synced to P-lift Cloud";
    }
    el.accentPresetGrid.innerHTML = "";
    ACCENT_PRESETS.forEach((preset) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "accent-preset-btn";
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", String(state.accentColor === preset.id));

      const sw = document.createElement("span");
      sw.className = "accent-preset-swatch";
      sw.style.backgroundColor = state.theme === "light" ? preset.lightHex : preset.hex;

      const label = document.createElement("span");
      label.textContent = preset.name;

      btn.append(sw, label);
      btn.addEventListener("click", () => {
        state.accentColor = preset.id;
        saveState();
        applyTheme();
        renderSettingsDialog();
        renderCalendar();
      });
      el.accentPresetGrid.appendChild(btn);
    });

    el.settingsAutoSkipToggle.checked = Boolean(state.autoSkipMissed);
    el.settingsThemeBtn.textContent = state.theme === "dark" ? "Dark mode" : "Light mode";
    el.settingsUnitBtn.textContent = state.unit;
  }

  function renderSettingsTabToggles() {
    const container = document.getElementById("settingsTabToggles");
    if (!container) return;
    container.innerHTML = "";
    CUSTOMIZABLE_TABS.forEach((tab) => {
      const enabled = !hiddenTabsSet.has(tab.id);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "settings-tab-chip" + (enabled ? " is-enabled" : "");
      btn.setAttribute("aria-pressed", String(enabled));

      const nameEl = document.createElement("span");
      nameEl.textContent = tab.label;

      const stateEl = document.createElement("span");
      stateEl.className = "settings-tab-chip-state";
      stateEl.textContent = enabled ? "Shown" : "Hidden";

      btn.append(nameEl, stateEl);
      btn.addEventListener("click", () => {
        if (enabled) {
          const visibleCount = CUSTOMIZABLE_TABS.length - hiddenTabsSet.size;
          if (visibleCount <= 1) {
            showToast("Keep at least 1 tab visible in the bar.");
            return;
          }
          hiddenTabsSet.add(tab.id);
        } else {
          hiddenTabsSet.delete(tab.id);
        }
        saveHiddenTabs();
        renderSettingsTabToggles();
        applyTabVisibility();
      });
      container.appendChild(btn);
    });

    // Non-activatable Social placeholder option
    const socialBtn = document.createElement("button");
    socialBtn.type = "button";
    socialBtn.className = "settings-tab-chip is-coming-soon";
    socialBtn.disabled = true;
    socialBtn.setAttribute("aria-disabled", "true");

    const socialNameEl = document.createElement("span");
    socialNameEl.textContent = "Social";

    const socialStateEl = document.createElement("span");
    socialStateEl.className = "settings-tab-chip-state";
    socialStateEl.textContent = "Coming soon...";

    socialBtn.append(socialNameEl, socialStateEl);
    container.appendChild(socialBtn);
  }

export { renderSettingsDialog, renderSettingsTabToggles };

  el.closeSettingsBtn.addEventListener("click", () => closeModal(el.settingsDialog));
  el.doneSettingsBtn.addEventListener("click", () => closeModal(el.settingsDialog));
  el.settingsDialog.addEventListener("click", (e) => {
    if (e.target === el.settingsDialog) closeModal(el.settingsDialog);
  });

  el.settingsAutoSkipToggle.addEventListener("change", () => {
    state.autoSkipMissed = el.settingsAutoSkipToggle.checked;
    saveState();
    renderCalendar();
  });

  el.settingsThemeBtn.addEventListener("click", () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    saveState();
    applyTheme();
    renderSettingsDialog();
    renderCalendar();
  });

  el.settingsUnitBtn.addEventListener("click", () => {
    state.unit = state.unit === "kg" ? "lb" : "kg";
    if (state.activeTab === "plates") renderPlateCalculator();
    saveState();
    applyTheme();
    renderSettingsDialog();
    renderCalendar();
  });
