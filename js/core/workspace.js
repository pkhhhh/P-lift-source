import { el } from "/js/core/dom.js";
import {
  session, makeId, createStarterExercises, createStarterMuscleGroups, MAX_IMPORT_DAYS,
  MAX_MUSCLE_GROUPS_PER_DAY, MAX_EXERCISES_PER_DAY, isPlainObject, sanitizeHexColor, hexToRgba,
  normalizeExerciseList, createDefaultState, sanitizeStateObject, state, replaceStateData,
} from "/js/core/state.js";
import { createRouter, loadedTab } from "/js/core/router.js";
import {
  auth, db, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signOut, updateProfile, sendPasswordResetEmail, collection, deleteDoc, doc, setDoc, runTransaction, onSnapshot,
  terminate, clearIndexedDbPersistence,
} from "/firebase-config.js";
import {
  TALKTOFIT_MUSCLE_GROUPS, normalizeExKey as normalizeExerciseKey, inferEquipment,
  loadTalktoFitCatalog, getTalktoFitCatalogSync, findTalktoFitExercise, mountExercise3D,
  disposeExercise3D,
} from "/exercises-3d.js";
import {
  MAX_BACKUP_BYTES, MAX_SPLIT_IMPORT_BYTES, escapeXml, safeJsonParse, toISODate, parseISODate,
  diffDays, getStartOfWeek, computeCalorieMetrics,
} from "/js/core/utils.js";
import {
  getFriendlyFirebaseAuthError, clearAuthMessages, setAuthError, setAuthInfo, setAuthLoading,
  SIGNUPS_DISABLED, SIGNUPS_DISABLED_MSG, setAuthMode, showAuthGate, activateFirebaseSession,
} from "/js/core/auth.js";
import {
  PALETTE, ACCENT_PRESETS, BG_PRESETS, BASE_EXERCISE_REPO, WEEKDAYS_SHORT, PRESETS,
} from "/js/data/catalog.js";
import {
  hideStorageErrorBanner, stopFirestoreSync, saveLiveLocalBackup, persistStateToCloud,
  flushPendingSave, saveState,
} from "/js/core/db.js";
import { mapMuscleToSvgZone, getAnatomyStyle, createAnatomySVG } from "/js/data/anatomy.js";
import {
  getExerciseExecutionHistory, calcE1RM, getActualCycleE1RM, getExpectationConfig,
  setExpectationConfig, renderE1RMChart, renderExpectationControls,
} from "/js/core/charts.js";
import {
  getCalorieHistoryShareData, buildShareText, drawShareCardCanvas, copyShareText,
  getSharePdfFilename, downloadShareImage,
} from "/js/core/sharing.js";

  // Shared editors can refresh a previously opened view without importing it.
  function renderSettingsDialog(...args) { loadedTab("settings")?.renderSettingsDialog(...args); }
  function renderSplitList(...args) { loadedTab("split")?.renderSplitList(...args); }
  function renderWeekdayHeaders(...args) { loadedTab("calendar")?.renderWeekdayHeaders(...args); }
  function renderCalendar(...args) { loadedTab("calendar")?.renderCalendar(...args); }
  function renderWeightTracker(...args) { loadedTab("weight")?.renderWeightTracker(...args); }
  function renderCalorieCalculator(...args) { loadedTab("calories")?.renderCalorieCalculator(...args); }
  function renderExercisesRepo(...args) { loadedTab("exercises")?.renderExercisesRepo(...args); }
  function renderSetsDistribution(...args) { loadedTab("sets")?.renderSetsDistribution(...args); }
  function renderPlateCalculator(...args) { loadedTab("plates")?.renderPlateCalculator(...args); }
  function renderSettingsTabToggles(...args) { loadedTab("settings")?.renderSettingsTabToggles(...args); }
  function renderCalorieHistoryGraph(...args) { loadedTab("calories")?.renderCalorieHistoryGraph(...args); }

  let authSessionSeq = 0;
  let logoutInProgress = false;

  window.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && session.currentUser) {
      if (liveISO) persistLiveWorkout();
      if (session.pendingSaveTimer) flushPendingSave();
    }
  });
  window.addEventListener("pagehide", () => {
    if (session.currentUser) {
      if (liveISO) persistLiveWorkout();
      if (session.pendingSaveTimer) flushPendingSave();
    }
  });
  window.addEventListener("beforeunload", () => {
    if (session.currentUser) {
      if (liveISO) persistLiveWorkout();
      if (session.pendingSaveTimer) flushPendingSave();
    }
  });
  const today = new Date();
  const todayISO = toISODate(today);
  const ui = {};
  ui.viewYear = today.getFullYear();
  ui.viewMonth = today.getMonth();
  ui.viewWeekStart = getStartOfWeek(today, state.weekStartsOn);
  let selectedColor = PALETTE[0].hex;
  ui.draggedSplitId = null;

  // Split Day Editor draft state
  let editingSplitDayId = null;
  let draftSplitColor = PALETTE[0].hex;
  let draftMuscleGroups = [];
  let draftExercises = [];
  let addExMode = "library"; // "library" | "create"
  let selectedAddRepoItem = null;

  // Calendar Day Dialog draft state
  ui.activeDialogISO = null;
  let draftWorkoutExercises = [];
  let draftTempSplitActive = false;

  // Full-Screen Live Workout state
  let liveISO = null;
  let liveDayObj = null;
  let liveOverrideObj = null;
  let liveExercises = [];
  let liveActiveIndex = 0;
  let liveSlideDirection = null; // "next" | "prev" | null
  let liveStartTimestamp = 0;
  let workoutWatcher = null;
  let liveElapsedInterval = null;

  // Rest Timer state
  let restRemaining = 90;
  let restDeadline = 0;
  let restTotal = 90;
  let restRunning = false;
  let restInterval = null;
  let restBarExpanded = false;

  // Exercise Info Dialog state
  let activeInfoExerciseName = "";
  let activeInfoSessions = [];
  ui.chartZoomStart = 0;
  ui.chartZoomSpan = null; // null = full range
  ui.chartMaxCycleCache = 4;

  // Exercises Repository state
  ui.selectedRepoGroup = "All";
  ui.selectedRepoEquipment = "All";
  ui.repoPillsExpanded = false;
  ui.repoEqPillsExpanded = false;
  ui.repoSearchQuery = "";
  ui.repoVisibleCount = 48;
  let repoCatalogRequested = false;
  let pendingAddExercise = null;
  let customPrimarySelection = ["Chest"];
  let customSecondarySelection = [];

  // Weight Tracker & Food Library UI state
  ui.weightSetupOpen = false;
  ui.activeFoodLibTab = "live"; // "live" | "custom" | "lebanese" | "worldwide" | "sauces"
  ui.foodSearchSource = "all"; // "all" | "usda" | "openfoodfacts"
  ui.lebFoodSearchQuery = "";
  ui.editingLebFoodId = null;

  // Share, Split Import Preview & Confirm Dialog state
  let currentShareText = "";
  let shareImageBlob = null;
  let shareImageFile = null;
  let shareRenderToken = 0;
  let pendingSplitImport = null;
  let activeConfirmResolver = null;

  // --- Core Schedule Helpers ---
  function getScheduledForDate(date) {
    const iso = toISODate(date);
    const signupISO = getUserSignupISO();
    if (iso < signupISO) {
      if (state.archivedDays && state.archivedDays[iso]) {
        return {
          status: "archived",
          day: state.archivedDays[iso],
          index: -1,
          cycle: 0,
          isBeforeStart: false,
        };
      }
      return { status: "before_signup", day: null, index: -1, cycle: 0, isBeforeStart: true };
    }

    const start = parseISODate(state.startDate);
    const delta = diffDays(date, start);
    const len = state.split.length;

    if (delta < 0) {
      if (state.archivedDays && state.archivedDays[iso]) {
        return {
          status: "archived",
          day: state.archivedDays[iso],
          index: -1,
          cycle: 0,
          isBeforeStart: false,
        };
      }
      return { status: "before", day: null, index: -1, cycle: 0, isBeforeStart: true };
    }

    if (len === 0) {
      return { status: "empty", day: null, index: -1, cycle: 0, isBeforeStart: false };
    }

    if (state.repeatMode === "continuous") {
      const idx = delta % len;
      const cycle = Math.floor(delta / len) + 1;
      return { status: "scheduled", day: state.split[idx], index: idx, cycle, isBeforeStart: false };
    }

    const offsetInWeek = delta % 7;
    const weekNumber = Math.floor(delta / 7) + 1;
    if (offsetInWeek < Math.min(len, 7)) {
      return {
        status: "scheduled",
        day: state.split[offsetInWeek],
        index: offsetInWeek,
        cycle: weekNumber,
        isBeforeStart: false,
      };
    }

    return {
      status: "unscheduled_rest",
      day: { name: "Rest", color: "#94a3b8", isRest: true, exercises: [] },
      index: offsetInWeek,
      cycle: weekNumber,
      isBeforeStart: false,
    };
  }

  function getEffectiveForDate(iso) {
    const date = parseISODate(iso);
    const scheduled = getScheduledForDate(date);
    const entry = state.entries[iso] || {};
    const hasOverride = Boolean(entry.override);
    const day = hasOverride ? entry.override : scheduled.day;
    return {
      date,
      scheduled,
      day,
      hasOverride,
      swappedWith: entry.swappedWith || null,
      started: Boolean(entry.started),
      completed: Boolean(entry.completed),
      note: entry.note || "",
      workoutLog: entry.workoutLog || null,
    };
  }

  function getUserSignupISO() {
    if (session.currentUser && typeof session.currentUser.createdAt === "string") {
      const dt = new Date(session.currentUser.createdAt);
      if (!Number.isNaN(dt.getTime())) {
        return toISODate(dt);
      }
    }
    return todayISO;
  }

  function isMissedSkipped(iso, info) {
    if (!state.autoSkipMissed) return false;
    if (iso >= todayISO) return false;
    if (iso < getUserSignupISO()) return false;
    if (!info.day || info.day.isRest) return false;
    if (info.scheduled.isBeforeStart && !info.hasOverride) return false;
    if (info.started || info.completed) return false;
    const counts = countLoggedSets(state.entries[iso]);
    if (counts.done > 0 || counts.skipped > 0) return false;
    return true;
  }

  function isLockedWorkoutDay(iso) {
    const info = getEffectiveForDate(iso);
    const entry = state.entries[iso];
    if (info.completed) return true;
    if (entry) {
      const counts = countLoggedSets(entry);
      if (counts.done > 0 || counts.skipped > 0) return true;
    }
    if (isMissedSkipped(iso, info)) return true;
    return false;
  }

  let toastTimer = null;
  function showToast(message, durationMs = 3000, actions = null) {
    if (!el.appToast) return;
    el.appToast.innerHTML = "";
    const msgSpan = document.createElement("span");
    msgSpan.className = "app-toast-msg";
    msgSpan.textContent = message;
    el.appToast.appendChild(msgSpan);

    const hasActions = Array.isArray(actions) && actions.length > 0;
    el.appToast.classList.toggle("has-actions", hasActions);
    if (hasActions) {
      const btnRow = document.createElement("span");
      btnRow.className = "app-toast-actions";
      actions.forEach((act) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "toast-action-btn";
        btn.textContent = act.label;
        btn.addEventListener("click", () => {
          el.appToast.hidden = true;
          if (toastTimer) clearTimeout(toastTimer);
          if (typeof act.onClick === "function") act.onClick();
        });
        btnRow.appendChild(btn);
      });
      el.appToast.appendChild(btnRow);
    }

    el.appToast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.appToast.hidden = true;
    }, durationMs);
  }

  let lastHoldHintAt = 0;
  function attachHoldToDelete(btn, onConfirm, options = {}) {
    if (!btn || typeof onConfirm !== "function") return;
    const duration = Number(options.duration) || 850;
    const holdLabel = options.label || "Hold to delete";
    const isIconOnly = options.iconOnly !== false && !btn.textContent.trim();

    btn.classList.add("hold-delete-btn");
    btn.classList.add(isIconOnly ? "is-icon-only" : "is-text-btn");
    btn.style.setProperty("--hold-ms", `${duration}ms`);

    let originalTextSpan = null;
    if (isIconOnly) {
      const lbl = document.createElement("span");
      lbl.className = "hold-delete-label";
      lbl.textContent = holdLabel;
      btn.appendChild(lbl);
    } else {
      const rawText = btn.textContent.trim();
      btn.textContent = "";
      originalTextSpan = document.createElement("span");
      originalTextSpan.textContent = rawText;
      btn.appendChild(originalTextSpan);
    }

    let timer = null;
    let startedAt = 0;
    let completed = false;
    const origText = originalTextSpan ? originalTextSpan.textContent : "";

    const cancelHold = (showHint = false) => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      const wasHolding = btn.classList.contains("is-holding");
      btn.classList.remove("is-holding");
      if (originalTextSpan) originalTextSpan.textContent = origText;
      if (showHint && wasHolding && !completed && Date.now() - startedAt < 260) {
        const now = Date.now();
        if (now - lastHoldHintAt > 2000) {
          lastHoldHintAt = now;
          showToast(holdLabel, 1500);
        }
      }
      startedAt = 0;
    };

    const startHold = (e) => {
      if (btn.disabled) return;
      if (e.type === "pointerdown" && e.button !== 0) return;
      e.stopPropagation();
      if (e.type === "pointerdown") e.preventDefault();
      completed = false;
      startedAt = Date.now();
      btn.classList.add("is-holding");
      if (originalTextSpan) originalTextSpan.textContent = holdLabel;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        completed = true;
        btn.classList.remove("is-holding");
        if (originalTextSpan) originalTextSpan.textContent = origText;
        if (typeof navigator.vibrate === "function") {
          try {
            navigator.vibrate(25);
          } catch {
            // Ignore vibration errors
          }
        }
        onConfirm();
      }, duration);
    };

    btn.addEventListener("pointerdown", startHold);
    btn.addEventListener("pointerup", (e) => {
      e.stopPropagation();
      cancelHold(true);
    });
    btn.addEventListener("pointercancel", () => cancelHold(false));
    btn.addEventListener("pointerleave", () => cancelHold(false));
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    btn.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
        e.preventDefault();
        startHold(e);
      }
    });
    btn.addEventListener("keyup", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        cancelHold(true);
      }
    });
  }

  function getCyclePeerDates(iso) {
    const date = parseISODate(iso);
    const start = parseISODate(state.startDate);
    const delta = diffDays(date, start);
    if (delta < 0 || state.split.length === 0) return [];

    const cycleLen = state.repeatMode === "continuous" ? state.split.length : 7;
    const cycleStartDelta = Math.floor(delta / cycleLen) * cycleLen;
    const peers = [];

    for (let offset = 0; offset < cycleLen; offset++) {
      const peerDate = new Date(start.getFullYear(), start.getMonth(), start.getDate() + cycleStartDelta + offset);
      const peerISO = toISODate(peerDate);
      if (peerISO === iso) continue;
      const peerInfo = getEffectiveForDate(peerISO);
      peers.push({
        iso: peerISO,
        date: peerDate,
        day: peerInfo.day,
      });
    }
    return peers;
  }

  function swapDatesForOneCycle(isoA, isoB) {
    if (!isoA || !isoB || isoA === isoB) return;
    const infoA = getEffectiveForDate(isoA);
    const infoB = getEffectiveForDate(isoB);
    if (!infoA.day || !infoB.day) return;

    const entryA = state.entries[isoA] ? { ...state.entries[isoA] } : {};
    const entryB = state.entries[isoB] ? { ...state.entries[isoB] } : {};

    const snapshotDay = (d) => ({
      id: d.id,
      name: d.name,
      color: d.color,
      isRest: Boolean(d.isRest),
    });

    entryA.override = snapshotDay(infoB.day);
    entryA.swappedWith = isoB;
    entryB.override = snapshotDay(infoA.day);
    entryB.swappedWith = isoA;

    state.entries[isoA] = entryA;
    state.entries[isoB] = entryB;
    saveState();
  }

  function findTemplateDayByName(dayObj) {
    if (!dayObj) return null;
    if (dayObj.id) {
      const byId = state.split.find((d) => d.id === dayObj.id);
      if (byId) return byId;
    }
    return state.split.find((d) => d.name.toLowerCase() === dayObj.name.toLowerCase()) || null;
  }

  function getLastLoggedExerciseSummary(exerciseName, beforeISO) {
    const dates = Object.keys(state.entries)
      .filter((iso) => iso < beforeISO && state.entries[iso].workoutLog)
      .sort()
      .reverse();

    for (const iso of dates) {
      const log = state.entries[iso].workoutLog;
      const ex = (log.exercises || []).find(
        (item) => item.name.toLowerCase() === exerciseName.toLowerCase()
      );
      if (!ex) continue;
      const doneSets = (ex.sets || []).filter((s) => !s.skipped && (s.weightDone !== "" || s.repsDone !== ""));
      if (doneSets.length === 0) continue;
      const first = doneSets[0];
      return `Last (${iso}): ${first.weightDone !== "" ? first.weightDone : "—"}${state.unit} × ${first.repsDone !== "" ? first.repsDone : "—"} (${doneSets.length} set${doneSets.length === 1 ? "" : "s"})`;
    }
    return "";
  }

  function countLoggedSets(entry) {
    if (!entry || !entry.workoutLog || !Array.isArray(entry.workoutLog.exercises)) return { done: 0, skipped: 0 };
    let done = 0;
    let skipped = 0;
    entry.workoutLog.exercises.forEach((ex) => {
      (ex.sets || []).forEach((s) => {
        if (s.skipped) skipped++;
        else if (s.weightDone !== "" && s.weightDone != null || s.repsDone !== "" && s.repsDone != null) done++;
      });
    });
    return { done, skipped };
  }

  // --- Dialog Helper ---
  function openModal(dialog) {
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }

  function closeModal(dialog) {
    if (dialog === el.exerciseInfoDialog) {
      disposeExercise3D();
    }
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
  }

  // --- Rendering: Main App ---
  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    const preset = ACCENT_PRESETS.find((p) => p.id === state.accentColor) || ACCENT_PRESETS[0];
    const hex = state.theme === "light" ? preset.lightHex : preset.hex;
    const text = state.theme === "light" ? preset.lightText : preset.text;
    document.documentElement.style.setProperty("--accent", hex);
    document.documentElement.style.setProperty("--accent-text", text);
    document.documentElement.style.setProperty(
      "--accent-soft",
      hexToRgba(hex, state.theme === "light" ? 0.12 : 0.15)
    );
    const bgPreset = BG_PRESETS.find((p) => p.id === state.bgColor) || BG_PRESETS[0];
    const surface = state.theme === "light" ? bgPreset.light : bgPreset.dark;
    document.documentElement.style.setProperty("--bg", surface.bg);
    document.documentElement.style.setProperty("--bg-elevated", surface.elev);
    document.documentElement.style.setProperty("--bg-card", surface.card);
    document.documentElement.style.setProperty("--bg-hover", surface.hover);
    document.documentElement.style.setProperty("--border", surface.border);
    document.documentElement.style.setProperty("--border-strong", surface.borderStrong);
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute("content", surface.bg);
    if (el.settingsUnitBtn) el.settingsUnitBtn.textContent = state.unit;
    if (el.settingsThemeBtn) el.settingsThemeBtn.textContent = state.theme === "dark" ? "Dark mode" : "Light mode";
    el.newExWeightLabel.textContent = `Weight (${state.unit})`;
  }

  function openSettingsDialog() {
    return setActiveTab("settings");
  }

  function renderColorPicker(container, activeHex, onPick) {
    container.innerHTML = "";
    PALETTE.forEach((swatch) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "swatch-btn";
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-label", swatch.name);
      btn.setAttribute("aria-checked", String(activeHex === swatch.hex));
      btn.style.backgroundColor = swatch.hex;
      btn.addEventListener("click", () => onPick(swatch.hex));
      container.appendChild(btn);
    });
  }

  let expandedSplitIds = new Set();
  let openSplitNoteIds = new Set();
  let splitSearchQuery = "";

  function updateTabPill(immediate = false) {
    if (!el.bottomTabBar || !el.tabPillIndicator) return;
    const primaryRow = document.getElementById("tabPrimaryRow") || el.bottomTabBar;
    let activeBtn = primaryRow.querySelector(".tab-item.is-active:not([hidden])");
    if (!activeBtn && !tabDrawerOpen) {
      const moreBtn = document.getElementById("tabMoreBtn");
      if (moreBtn && !moreBtn.hidden) activeBtn = moreBtn;
    }
    if (!activeBtn || state.activeTab === "social") {
      el.tabPillIndicator.style.opacity = "0";
      return;
    }

    el.tabPillIndicator.style.opacity = "";
    const offsetX = activeBtn.offsetLeft;

    if (immediate) {
      el.tabPillIndicator.style.transition = "none";
    }
    el.tabPillIndicator.style.width = `${activeBtn.offsetWidth}px`;
    el.tabPillIndicator.style.transform = `translateX(${offsetX}px)`;
    if (immediate) {
      void el.tabPillIndicator.offsetWidth;
      el.tabPillIndicator.style.transition = "";
    }
  }

  function updateSegmentedPill(containerEl, indicatorEl, immediate = false) {
    if (!containerEl || !indicatorEl) return;
    const activeBtn = containerEl.querySelector('.segmented-btn[aria-checked="true"]');
    if (!activeBtn) return;
    const containerRect = containerEl.getBoundingClientRect();
    const btnRect = activeBtn.getBoundingClientRect();
    if (containerRect.width === 0 || btnRect.width === 0) return;
    const offsetX = btnRect.left - containerRect.left - 3;

    if (immediate) {
      indicatorEl.style.transition = "none";
    }
    indicatorEl.style.width = `${btnRect.width}px`;
    indicatorEl.style.transform = `translateX(${offsetX}px)`;
    if (immediate) {
      void indicatorEl.offsetWidth;
      indicatorEl.style.transition = "";
    }
  }

  function updateAllSlidingPills(immediate = false) {
    updateTabPill(immediate);
    updateSegmentedPill(el.repeatModeToggle, el.repeatPillIndicator, immediate);
    updateSegmentedPill(el.calViewToggle, el.calViewPillIndicator, immediate);
  }

  window.addEventListener("resize", () => updateAllSlidingPills(true));

  const router = createRouter({
    activate: activateTab,
    showSettings() {
      renderSettingsDialog();
      renderSettingsTabToggles();
      openModal(el.settingsDialog);
    },
    dialog: el.settingsDialog,
    active: () => state.activeTab,
    ready: () => document.documentElement.dataset.auth === "authenticated",
    onError(error) {
      console.error("Tab failed to load", error);
      showToast("Could not load this tab. Check your connection and try again.");
    },
  });

  function setActiveTab(tab, transient = false) {
    return router.navigate(tab, { transient });
  }

  function activateTab(view, restore) {
    if (view !== state.activeTab && el.exerciseInfoDialog.open) closeModal(el.exerciseInfoDialog);
    state.activeTab = view;
    renderAll(false);
    window.dispatchEvent(new CustomEvent("plift:tabchange", { detail: { tab: view } }));
    requestAnimationFrame(() => {
      updateTabPill(false);
      updateSegmentedPill(el.repeatModeToggle, el.repeatPillIndicator, true);
      updateSegmentedPill(el.calViewToggle, el.calViewPillIndicator, true);
    });
    if (!restore) saveState();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function convertWeight(value, fromUnit, toUnit) {
    if (fromUnit === toUnit) return Math.round(value * 10) / 10;
    if (fromUnit === "kg" && toUnit === "lb") return Math.round(value / 0.45359237 * 10) / 10;
    return Math.round(value * 0.45359237 * 10) / 10;
  }

  function syncLatestWeightToBmr() {
    if (!Array.isArray(state.weightLogs) || state.weightLogs.length === 0) return false;
    const sorted = [...state.weightLogs].sort((a, b) => a.date.localeCompare(b.date));
    const latest = sorted[sorted.length - 1];
    if (!latest || typeof latest.weight !== "number") return false;
    const bmrUnit = state.calorieProfile.unit === "imperial" ? "lb" : "kg";
    const converted = convertWeight(latest.weight, state.unit, bmrUnit);
    if (state.calorieProfile.weight !== converted) {
      state.calorieProfile.weight = converted;
      return true;
    }
    return false;
  }

  function getBmrWeightInAppUnit() {
    const bmrUnit = state.calorieProfile.unit === "imperial" ? "lb" : "kg";
    return convertWeight(Number(state.calorieProfile.weight) || 75, bmrUnit, state.unit);
  }

  function getActiveFoodDate() {
    if (el.foodLogDateInput && el.foodLogDateInput.value) return el.foodLogDateInput.value;
    return todayISO;
  }

  const INTAKE_ARC_LENGTH = Math.PI * 64;

  function getAllRepoExercises() {
    const list = [];
    const seenNorm = new Set();
    const ttfItems = getTalktoFitCatalogSync();

    const push = (
      name,
      group,
      cue = "",
      primaryGroups = null,
      secondary = [],
      isCustom = false,
      customId = null,
      extra = null
    ) => {
      const clean = String(name || "").trim();
      if (!clean) return;
      const normKey = normalizeExerciseKey(clean);
      if (seenNorm.has(normKey)) return;
      seenNorm.add(normKey);
      const ttfMatch = extra && extra.talktofitId ? extra : findTalktoFitExercise(clean);
      list.push({
        name: clean,
        group,
        cue: cue || (ttfMatch && ttfMatch.cue) || "",
        primaryGroups: Array.isArray(primaryGroups) && primaryGroups.length > 0 ? primaryGroups : [group],
        secondary: Array.isArray(secondary) ? secondary : [],
        isCustom,
        customId,
        equipment: (extra && extra.equipment) || (ttfMatch && ttfMatch.equipment) || inferEquipment(clean),
        talktofitId: (extra && extra.talktofitId) || (ttfMatch && ttfMatch.id) || null,
        muscles: (extra && extra.muscles) || (ttfMatch && ttfMatch.muscles) || [],
      });
    };

    // 1. All 682 TalktoFit 3D exercises (loaded lazily on demand)
    ttfItems.forEach((item) => {
      push(
        item.name,
        item.group,
        item.cue,
        item.primaryGroups,
        item.secondary,
        false,
        null,
        item
      );
    });

    // 2. Preserve existing curated P-lift exercises not already named identically
    BASE_EXERCISE_REPO.forEach((cat) => {
      cat.items.forEach((item) => {
        if (typeof item === "string") push(item, cat.group, "", [cat.group], cat.secondary || [], false, null);
        else push(item.name, cat.group, item.cue || "", [cat.group], cat.secondary || [], false, null);
      });
    });

    // 3. User custom exercises
    (state.customExercises || []).forEach((ce) => {
      const prims = Array.isArray(ce.primaryGroups) && ce.primaryGroups.length > 0 ? ce.primaryGroups : [ce.group];
      const secs = Array.isArray(ce.secondary) ? ce.secondary : [];
      push(ce.name, prims[0], "Custom exercise", prims, secs, true, ce.id);
    });
    return list;
  }

  function renderCustomMusclePicker() {
    if (!el.customPrimaryPills || !el.customSecondaryPills) return;
    const groups = getAllRepoGroups();

    if (customPrimarySelection.length === 0) customPrimarySelection = [groups[0] || "Chest"];
    const primText =
      customPrimarySelection.length === 1
        ? customPrimarySelection[0]
        : `${customPrimarySelection[0]} +${customPrimarySelection.length - 1}`;
    const secText = customSecondarySelection.length > 0 ? ` · +${customSecondarySelection.length} side` : "";
    el.customMuscleTriggerText.textContent = `Main: ${primText}${secText}`;

    el.customPrimaryPills.innerHTML = "";
    groups.forEach((g) => {
      const active = customPrimarySelection.includes(g);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "picker-pill" + (active ? " is-primary" : "");
      btn.textContent = g;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (active) {
          if (customPrimarySelection.length > 1) {
            customPrimarySelection = customPrimarySelection.filter((x) => x !== g);
          }
        } else {
          customPrimarySelection = [...customPrimarySelection, g];
          customSecondarySelection = customSecondarySelection.filter((x) => x !== g);
        }
        renderCustomMusclePicker();
      });
      el.customPrimaryPills.appendChild(btn);
    });

    el.customSecondaryPills.innerHTML = "";
    groups.forEach((g) => {
      const isMain = customPrimarySelection.includes(g);
      const active = !isMain && customSecondarySelection.includes(g);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "picker-pill" + (active ? " is-secondary" : "");
      btn.textContent = g;
      btn.disabled = isMain;
      btn.style.opacity = isMain ? "0.35" : "1";
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (active) {
          customSecondarySelection = customSecondarySelection.filter((x) => x !== g);
        } else {
          customSecondarySelection = [...customSecondarySelection, g];
        }
        renderCustomMusclePicker();
      });
      el.customSecondaryPills.appendChild(btn);
    });

    if (el.customMusclePreview) {
      el.customMusclePreview.innerHTML = createAnatomySVG(
        customPrimarySelection,
        customSecondarySelection,
        false
      );
    }
  }

  function toggleCustomMusclePopover(open) {
    if (!el.customMusclePopover) return;
    const shouldOpen = open !== undefined ? open : el.customMusclePopover.hidden;
    el.customMusclePopover.hidden = !shouldOpen;
    el.customMuscleTrigger.setAttribute("aria-expanded", String(shouldOpen));
    if (shouldOpen) renderCustomMusclePicker();
  }

  function getAllRepoGroups() {
    const isClassic = getAnatomyStyle() === "classic";
    const groups = isClassic
      ? BASE_EXERCISE_REPO.map((c) => c.group)
      : [...TALKTOFIT_MUSCLE_GROUPS];
    if (!isClassic) {
      BASE_EXERCISE_REPO.forEach((c) => {
        if (c.group && !groups.some((g) => g.toLowerCase() === c.group.toLowerCase())) {
          groups.push(c.group);
        }
      });
    }
    (state.customExercises || []).forEach((ce) => {
      if (ce.group && !groups.some((g) => g.toLowerCase() === ce.group.toLowerCase())) {
        groups.push(ce.group);
      }
    });
    return groups;
  }

  function ensureTalktoFitCatalogLoaded() {
    if (getTalktoFitCatalogSync().length > 0 || repoCatalogRequested) return;
    repoCatalogRequested = true;
    loadTalktoFitCatalog().then((items) => {
      if (items.length > 0) {
        renderExercisesRepo();
        if (el.splitDayDialog && el.splitDayDialog.open) {
          if (typeof renderAddExRepoPicker === "function") renderAddExRepoPicker();
        }
        if (el.setsPanel) {
          renderSetsDistribution();
        }
      } else {
        repoCatalogRequested = false;
      }
    });
  }

  function openAddToSplitDialog(item) {
    const trainingDays = state.split.filter((d) => !d.isRest);
    if (trainingDays.length === 0) {
      showToast("Add a training day in Gym Split first");
      return;
    }
    pendingAddExercise = item;
    el.addToSplitGroupLabel.textContent = item.group;
    el.addToSplitTitle.textContent = item.name;
    el.addToSplitWeightLabel.textContent = `Weight Goal (${state.unit})`;
    el.addToSplitSets.value = "3";
    el.addToSplitReps.value = "8";
    el.addToSplitWeight.value = "";

    el.addToSplitDaySelect.innerHTML = "";
    trainingDays.forEach((d) => {
      const opt = document.createElement("option");
      opt.value = d.id;
      opt.textContent = d.name;
      el.addToSplitDaySelect.appendChild(opt);
    });
    openModal(el.addToSplitDialog);
  }

  function renderAll(immediatePills = true) {
    const view = state.activeTab;
    applyTheme();
    if (el.mainWorkspace) el.mainWorkspace.dataset.view = view;
    const syncTab = (btn, isActive) => {
      if (!btn) return;
      btn.classList.toggle("is-active", isActive);
      if (isActive) btn.setAttribute("aria-current", "page");
      else btn.removeAttribute("aria-current");
    };
    syncTab(el.tabCaloriesBtn, view === "calories");
    syncTab(el.tabWeightBtn, view === "weight");
    syncTab(el.tabSplitBtn, view === "split");
    syncTab(el.tabCalendarBtn, view === "calendar");
    syncTab(el.tabExercisesBtn, view === "exercises");
    syncTab(el.tabSetsBtn, view === "sets");
    syncTab(el.tabPlatesBtn, view === "plates");
    syncTab(el.tabAiCoachBtn, view === "ai");
    syncTabDrawerActiveState();
    if (el.tabPillIndicator) {
      el.tabPillIndicator.style.opacity = view === "social" || (tabDrawerOpen && !document.getElementById("tabPrimaryRow")?.querySelector(".tab-item.is-active:not([hidden])")) ? "0" : "";
    }
    if (el.topbarRepeatWrap) {
      el.topbarRepeatWrap.hidden = view !== "split";
    }
    renderActiveView(view);
    requestAnimationFrame(() => updateAllSlidingPills(immediatePills));
  }

  function renderActiveView(view) {
    if (view !== "plates") closeBarbell();
    loadedTab(view)?.render?.();
  }

  // --- Split Day Exercise Editor ---
  function getUniqueMuscleGroups(day) {
    const groups = [];
    const seen = new Set();
    const push = (g) => {
      const clean = String(g || "").trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      groups.push(clean);
    };
    (day.muscleGroups || []).forEach(push);
    (day.exercises || []).forEach((ex) => push(ex.muscleGroup));
    return groups;
  }

  function populateGroupSelect(selectEl, selectedVal) {
    selectEl.innerHTML = "";
    const noneOpt = document.createElement("option");
    noneOpt.value = "";
    noneOpt.textContent = "General / None";
    selectEl.appendChild(noneOpt);
    draftMuscleGroups.forEach((g) => {
      const opt = document.createElement("option");
      opt.value = g;
      opt.textContent = g;
      selectEl.appendChild(opt);
    });
    selectEl.value = draftMuscleGroups.includes(selectedVal) ? selectedVal : "";
  }

  const collapsedDraftGroups = new Set();
  const collapsedDraftExercises = new Set();

  function flipReorderSwap(container, selector, mutateFn) {
    const items = Array.from(container.querySelectorAll(selector));
    const firstRects = new Map();
    items.forEach((elItem) => {
      firstRects.set(elItem, elItem.getBoundingClientRect().top);
    });
    mutateFn();
    const afterItems = Array.from(container.querySelectorAll(selector));
    afterItems.forEach((elItem) => {
      const firstTop = firstRects.get(elItem);
      if (firstTop === undefined) return;
      const lastTop = elItem.getBoundingClientRect().top;
      const deltaY = firstTop - lastTop;
      if (Math.abs(deltaY) > 1) {
        elItem.style.transition = "none";
        elItem.style.transform = `translateY(${deltaY}px)`;
        requestAnimationFrame(() => {
          elItem.style.transition = "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)";
          elItem.style.transform = "";
        });
      }
    });
  }

  function createDragHandleButton(ariaLabel, className = "drag-handle-btn") {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = className;
    btn.setAttribute("aria-label", ariaLabel);
    btn.title = "Hold & drag to reorder";
    btn.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.7"/><circle cx="15" cy="6" r="1.7"/><circle cx="9" cy="12" r="1.7"/><circle cx="15" cy="12" r="1.7"/><circle cx="9" cy="18" r="1.7"/><circle cx="15" cy="18" r="1.7"/></svg>`;
    return btn;
  }

  function renderMuscleGroupChips() {
    el.muscleGroupChips.innerHTML = "";
    if (draftMuscleGroups.length === 0) {
      const hint = document.createElement("span");
      hint.className = "hint-inline";
      hint.textContent = "No muscle groups yet — add one below (e.g. Chest, Back, Quads).";
      el.muscleGroupChips.appendChild(hint);
    } else {
      draftMuscleGroups.forEach((group, idx) => {
        const chip = document.createElement("span");
        chip.className = "muscle-chip";
        chip.dataset.group = group;

        const gripBtn = createDragHandleButton(`Hold to reorder ${group}`, "muscle-chip-grip");
        gripBtn.addEventListener("pointerdown", (e) => {
          if (e.button !== undefined && e.button !== 0) return;
          e.preventDefault();
          e.stopPropagation();
          let active = false;
          let targetIdx = idx;
          const startX = e.clientX;
          const startYPos = e.clientY;
          const activate = () => {
            if (active) return;
            active = true;
            chip.classList.add("is-holding");
          };
          const timer = setTimeout(activate, 70);

          const onMove = (ev) => {
            if (!active) {
              if (Math.hypot(ev.clientX - startX, ev.clientY - startYPos) >= 4) {
                clearTimeout(timer);
                activate();
              } else {
                return;
              }
            }
            ev.preventDefault();
            const chips = Array.from(el.muscleGroupChips.querySelectorAll(".muscle-chip"));
            chips.forEach((n) => n.classList.remove("is-drop-target"));
            targetIdx = idx;
            for (const c of chips) {
              if (c === chip || !c.dataset.group) continue;
              const r = c.getBoundingClientRect();
              if (ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom) {
                const tIdx = draftMuscleGroups.indexOf(c.dataset.group);
                if (tIdx !== -1 && tIdx !== idx) {
                  targetIdx = tIdx;
                  c.classList.add("is-drop-target");
                }
                break;
              }
            }
          };

          const finish = (commit) => {
            clearTimeout(timer);
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onCancel);
            chip.classList.remove("is-holding");
            el.muscleGroupChips.querySelectorAll(".is-drop-target").forEach((n) => n.classList.remove("is-drop-target"));
            if (active && commit && targetIdx !== idx && targetIdx >= 0 && targetIdx < draftMuscleGroups.length) {
              const [moved] = draftMuscleGroups.splice(idx, 1);
              draftMuscleGroups.splice(targetIdx, 0, moved);
              renderMuscleGroupChips();
              renderSplitExerciseList();
            }
          };
          const onUp = () => finish(true);
          const onCancel = () => finish(false);
          window.addEventListener("pointermove", onMove, { passive: false });
          window.addEventListener("pointerup", onUp);
          window.addEventListener("pointercancel", onCancel);
        });

        const label = document.createElement("span");
        label.textContent = group;

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "muscle-chip-del";
        delBtn.innerHTML = `<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`;
        delBtn.setAttribute("aria-label", `Remove muscle group ${group}`);
        delBtn.title = "Hold to remove group";
        attachHoldToDelete(delBtn, () => {
          draftMuscleGroups.splice(idx, 1);
          draftExercises.forEach((ex) => {
            if (ex.muscleGroup === group) ex.muscleGroup = "";
          });
          renderMuscleGroupChips();
          renderSplitExerciseList();
        }, { label: "Hold" });

        chip.append(gripBtn, label, delBtn);
        el.muscleGroupChips.appendChild(chip);
      });
    }
    populateGroupSelect(el.newExGroup, el.newExGroup.value);
  }

  function addMuscleGroupToDraft() {
    const raw = el.newMuscleGroupInput.value.trim().slice(0, 28);
    if (!raw) {
      el.newMuscleGroupInput.focus();
      return;
    }
    if (!draftMuscleGroups.some((g) => g.toLowerCase() === raw.toLowerCase())) {
      draftMuscleGroups.push(raw);
    }
    el.newMuscleGroupInput.value = "";
    renderMuscleGroupChips();
    el.newExGroup.value = raw;
    renderSplitExerciseList();
    el.newMuscleGroupInput.focus();
  }

  function setAddExMode(mode) {
    addExMode = mode === "create" ? "create" : "library";
    const isLib = addExMode === "library";
    el.addExModeLibraryBtn.setAttribute("aria-selected", String(isLib));
    el.addExModeCreateBtn.setAttribute("aria-selected", String(!isLib));
    el.addExLibraryPane.hidden = !isLib;
    el.addExCreatePane.hidden = isLib;
    el.addExModeHint.textContent = isLib
      ? "Pick from your exercise repository"
      : "Creates in Library & adds to this day";
    el.addExerciseBtn.textContent = isLib ? "+ Add Selected" : "+ Create & Add";
    if (isLib) renderAddExRepoPicker();
    else populateCreateNewGroupSelects();
  }

  function populateCreateNewGroupSelects() {
    const groups = getAllRepoGroups();
    const prevMain = el.newExGroup.value;
    el.newExGroup.innerHTML = "";
    groups.forEach((g) => {
      const opt = document.createElement("option");
      opt.value = g;
      opt.textContent = g;
      el.newExGroup.appendChild(opt);
    });
    el.newExGroup.value = groups.includes(prevMain) ? prevMain : groups[0];

    const prevSide = el.newExSideGroup.value;
    el.newExSideGroup.innerHTML = "";
    const noneOpt = document.createElement("option");
    noneOpt.value = "";
    noneOpt.textContent = "None";
    el.newExSideGroup.appendChild(noneOpt);
    groups.forEach((g) => {
      const opt = document.createElement("option");
      opt.value = g;
      opt.textContent = g;
      el.newExSideGroup.appendChild(opt);
    });
    el.newExSideGroup.value = groups.includes(prevSide) ? prevSide : "";
  }

  function renderAddExRepoPicker() {
    if (!el.addExRepoList || !el.addExRepoFilter) return;
    ensureTalktoFitCatalogLoaded();
    const groups = getAllRepoGroups();
    const prevFilter = el.addExRepoFilter.value || "All";
    el.addExRepoFilter.innerHTML = "";
    ["All", ...groups].forEach((g) => {
      const opt = document.createElement("option");
      opt.value = g;
      opt.textContent = g === "All" ? "All groups" : g;
      el.addExRepoFilter.appendChild(opt);
    });
    el.addExRepoFilter.value = ["All", ...groups].includes(prevFilter) ? prevFilter : "All";

    const filterGroup = el.addExRepoFilter.value;
    const q = (el.addExRepoSearch.value || "").trim().toLowerCase();
    const items = getAllRepoExercises().filter((item) => {
      const matchesGroup = filterGroup === "All" || (item.primaryGroups || [item.group]).includes(filterGroup);
      const matchesQ =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        (item.secondary || []).some((s) => s.toLowerCase().includes(q));
      return matchesGroup && matchesQ;
    });

    el.addExRepoList.innerHTML = "";
    if (items.length === 0) {
      const empty = document.createElement("div");
      empty.className = "hint-inline";
      empty.style.padding = "10px";
      empty.style.textAlign = "center";
      empty.textContent = "No matches — switch to Create New to add it!";
      el.addExRepoList.appendChild(empty);
      return;
    }

    items.slice(0, 80).forEach((item) => {
      const btn = document.createElement("button");
      btn.type = "button";
      const isSelected =
        selectedAddRepoItem &&
        selectedAddRepoItem.name === item.name &&
        selectedAddRepoItem.group === item.group;
      btn.className = "add-ex-repo-item" + (isSelected ? " is-selected" : "");
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", String(Boolean(isSelected)));

      const nameSpan = document.createElement("span");
      nameSpan.className = "add-ex-repo-item-name";
      nameSpan.textContent = item.name;

      const grpSpan = document.createElement("span");
      grpSpan.className = "add-ex-repo-item-group";
      const sideLabel = item.secondary && item.secondary.length > 0 ? ` · ${item.secondary[0]}` : "";
      grpSpan.textContent = `${item.group}${sideLabel}`;

      btn.append(nameSpan, grpSpan);
      btn.addEventListener("click", () => {
        selectedAddRepoItem = item;
        renderAddExRepoPicker();
      });
      el.addExRepoList.appendChild(btn);
    });
  }

  function openSplitDayEditor(dayId) {
    const day = state.split.find((d) => d.id === dayId);
    if (!day) return;

    editingSplitDayId = day.id;
    draftSplitColor = day.color;
    draftMuscleGroups = getUniqueMuscleGroups(day);
    collapsedDraftGroups.clear();
    collapsedDraftExercises.clear();
    draftExercises = JSON.parse(JSON.stringify(day.exercises || [])).map((ex) => ({
      ...ex,
      muscleGroup: typeof ex.muscleGroup === "string" ? ex.muscleGroup : "",
    }));
    selectedAddRepoItem = null;

    el.splitDayDialogTitle.textContent = `Edit ${day.name}`;
    el.editSplitDayName.value = day.name;
    el.editSplitDayIsRest.checked = Boolean(day.isRest);
    el.newMuscleGroupInput.value = "";
    el.newExName.value = "";
    el.addExRepoSearch.value = "";
    el.newExSets.value = "3";
    el.newExWeight.value = "";
    el.newExReps.value = "8";

    renderSplitDayColorPicker();
    renderMuscleGroupChips();
    renderSplitExerciseList();
    setAddExMode("library");
    openModal(el.splitDayDialog);
  }

  function renderSplitDayColorPicker() {
    renderColorPicker(el.editSplitDayColors, draftSplitColor, (hex) => {
      draftSplitColor = hex;
      renderSplitDayColorPicker();
    });
  }

  function clearOrphanSupersets(exercises) {
    const counts = new Map();
    for (const { supersetId: id } of exercises) {
      if (id) counts.set(id, (counts.get(id) || 0) + 1);
    }
    for (const ex of exercises) {
      if (counts.get(ex.supersetId) === 1) delete ex.supersetId;
    }
  }

  function renderSplitExerciseList() {
    clearOrphanSupersets(draftExercises);
    el.splitExerciseList.innerHTML = "";
    if (draftExercises.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No exercises added yet. Add one below with per-set weight and rep goals.";
      el.splitExerciseList.appendChild(empty);
      return;
    }

    // Build ordered sections by muscle group (plus General for ungrouped exercises)
    const hasAnyGroup = draftMuscleGroups.length > 0 || draftExercises.some((ex) => ex.muscleGroup);
    const sections = [];
    if (hasAnyGroup) {
      draftMuscleGroups.forEach((group) => {
        const items = draftExercises
          .map((ex, idx) => ({ ex, idx }))
          .filter((item) => item.ex.muscleGroup === group);
        sections.push({ title: group, items });
      });
      const ungrouped = draftExercises
        .map((ex, idx) => ({ ex, idx }))
        .filter((item) => !item.ex.muscleGroup || !draftMuscleGroups.includes(item.ex.muscleGroup));
      if (ungrouped.length > 0) {
        sections.push({ title: "General", items: ungrouped });
      }
    } else {
      sections.push({
        title: null,
        items: draftExercises.map((ex, idx) => ({ ex, idx })),
      });
    }

    sections.forEach((section) => {
      const isNamedGroup = section.title !== null && section.title !== "General";
      const isCollapsed = section.title !== null && collapsedDraftGroups.has(section.title);

      const sectionBody = document.createElement("div");
      sectionBody.className = "muscle-group-section-body";
      if (section.title !== null) {
        sectionBody.dataset.group = section.title;
        sectionBody.hidden = isCollapsed;
      }

      if (section.title !== null) {
        const groupHead = document.createElement("div");
        groupHead.className = "muscle-group-heading";
        groupHead.dataset.group = section.title;

        const left = document.createElement("div");
        left.className = "muscle-group-head-left";

        const collapseBtn = document.createElement("button");
        collapseBtn.type = "button";
        collapseBtn.className = "muscle-group-collapse-btn";
        collapseBtn.setAttribute("aria-expanded", String(!isCollapsed));
        collapseBtn.setAttribute("aria-label", `${isCollapsed ? "Expand" : "Collapse"} ${section.title}`);
        collapseBtn.innerHTML = `<svg class="expand-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;

        const gTitle = document.createElement("span");
        gTitle.className = "muscle-group-title";
        gTitle.textContent = section.title;
        collapseBtn.appendChild(gTitle);

        collapseBtn.addEventListener("click", () => {
          const willCollapse = !collapsedDraftGroups.has(section.title);
          if (willCollapse) collapsedDraftGroups.add(section.title);
          else collapsedDraftGroups.delete(section.title);
          collapseBtn.setAttribute("aria-expanded", String(!willCollapse));
          collapseBtn.setAttribute("aria-label", `${willCollapse ? "Expand" : "Collapse"} ${section.title}`);
          sectionBody.hidden = willCollapse;
        });

        left.appendChild(collapseBtn);

        const right = document.createElement("div");
        right.className = "muscle-group-head-right";

        const gCount = document.createElement("span");
        gCount.className = "muscle-group-count";
        gCount.textContent = `${section.items.length} ex`;
        right.appendChild(gCount);

        if (isNamedGroup) {
          const gGripBtn = createDragHandleButton(`Hold to reorder ${section.title} group`);
          gGripBtn.addEventListener("pointerdown", (e) => {
            if (e.button !== undefined && e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            let active = false;
            let targetName = section.title;
            const startYPos = e.clientY;
            const activate = () => {
              if (active) return;
              active = true;
              groupHead.classList.add("is-holding");
              gGripBtn.classList.add("is-holding");
            };
            const timer = setTimeout(activate, 70);

            const onMove = (ev) => {
              if (!active) {
                if (Math.abs(ev.clientY - startYPos) >= 4) {
                  clearTimeout(timer);
                  activate();
                } else {
                  return;
                }
              }
              ev.preventDefault();
              const heads = Array.from(el.splitExerciseList.querySelectorAll(".muscle-group-heading"));
              heads.forEach((n) => n.classList.remove("is-drop-target"));
              targetName = section.title;
              for (const h of heads) {
                if (h === groupHead || !h.dataset.group || h.dataset.group === "General") continue;
                const r = h.getBoundingClientRect();
                if (ev.clientY >= r.top - 10 && ev.clientY <= r.bottom + 10) {
                  targetName = h.dataset.group;
                  h.classList.add("is-drop-target");
                  break;
                }
              }
            };

            const finish = (commit) => {
              clearTimeout(timer);
              window.removeEventListener("pointermove", onMove);
              window.removeEventListener("pointerup", onUp);
              window.removeEventListener("pointercancel", onCancel);
              groupHead.classList.remove("is-holding");
              gGripBtn.classList.remove("is-holding");
              el.splitExerciseList.querySelectorAll(".is-drop-target").forEach((n) => n.classList.remove("is-drop-target"));
              if (active && commit && targetName && targetName !== section.title) {
                const fromIdx = draftMuscleGroups.indexOf(section.title);
                const toIdx = draftMuscleGroups.indexOf(targetName);
                if (fromIdx !== -1 && toIdx !== -1) {
                  const [moved] = draftMuscleGroups.splice(fromIdx, 1);
                  draftMuscleGroups.splice(toIdx, 0, moved);
                  renderMuscleGroupChips();
                  renderSplitExerciseList();
                }
              }
            };
            const onUp = () => finish(true);
            const onCancel = () => finish(false);
            window.addEventListener("pointermove", onMove, { passive: false });
            window.addEventListener("pointerup", onUp);
            window.addEventListener("pointercancel", onCancel);
          });

          right.appendChild(gGripBtn);
        }

        groupHead.append(left, right);
        el.splitExerciseList.appendChild(groupHead);
      }

      if (section.items.length === 0) {
        const note = document.createElement("span");
        note.className = "hint-inline";
        note.style.padding = "2px 4px 6px";
        note.textContent = `No exercises in ${section.title} yet — hold & drag an exercise handle onto this header to move it here.`;
        sectionBody.appendChild(note);
        el.splitExerciseList.appendChild(sectionBody);
        return;
      }

      section.items.forEach(({ ex, idx: exIdx }) => {
        const exKey = ex.id || `${exIdx}:${ex.name}`;
        const isExCollapsed = collapsedDraftExercises.has(exKey);

        const card = document.createElement("div");
        card.className = "exercise-card" + (isExCollapsed ? " is-collapsed" : "");
        card.dataset.exIdx = String(exIdx);
        card.dataset.group = section.title || "";

        const head = document.createElement("div");
        head.className = "exercise-card-head";

        const exGripBtn = createDragHandleButton(`Hold to reorder ${ex.name} or move between muscle groups`);
        exGripBtn.addEventListener("pointerdown", (e) => {
          if (e.button !== undefined && e.button !== 0) return;
          e.preventDefault();
          e.stopPropagation();
          let active = false;
          let targetIdx = exIdx;
          let targetGroup = ex.muscleGroup || "";
          const startYPos = e.clientY;

          const activate = () => {
            if (active) return;
            active = true;
            card.classList.add("is-holding");
            exGripBtn.classList.add("is-holding");
            card.style.transform = "scale(1.02)";
          };
          const timer = setTimeout(activate, 70);

          const onMove = (ev) => {
            if (!active) {
              if (Math.abs(ev.clientY - startYPos) >= 4) {
                clearTimeout(timer);
                activate();
              } else {
                return;
              }
            }
            ev.preventDefault();
            const dy = ev.clientY - startYPos;
            card.style.transform = `translateY(${Math.round(dy)}px) scale(1.025)`;

            const allCards = Array.from(el.splitExerciseList.querySelectorAll(".exercise-card"));
            const allHeads = Array.from(el.splitExerciseList.querySelectorAll(".muscle-group-heading"));
            allCards.forEach((n) => n.classList.remove("is-drop-target"));
            allHeads.forEach((n) => n.classList.remove("is-drop-target"));

            targetIdx = exIdx;
            targetGroup = ex.muscleGroup || "";

            // Geometric hit-test (100% reliable with CSS transforms & touch/dialog)
            let matched = false;
            for (const tc of allCards) {
              if (tc === card || tc.dataset.exIdx === undefined) continue;
              const r = tc.getBoundingClientRect();
              if (ev.clientY >= r.top && ev.clientY <= r.bottom) {
                const tIdx = Number(tc.dataset.exIdx);
                if (!Number.isNaN(tIdx)) {
                  targetIdx = tIdx;
                  targetGroup = tc.dataset.group === "General" ? "" : (tc.dataset.group || "");
                  tc.classList.add("is-drop-target");
                  matched = true;
                }
                break;
              }
            }
            if (!matched) {
              for (const th of allHeads) {
                if (!th.dataset.group) continue;
                const r = th.getBoundingClientRect();
                if (ev.clientY >= r.top - 8 && ev.clientY <= r.bottom + 8) {
                  targetGroup = th.dataset.group === "General" ? "" : th.dataset.group;
                  targetIdx = draftExercises.length;
                  th.classList.add("is-drop-target");
                  matched = true;
                  break;
                }
              }
            }
          };

          const finish = (commit) => {
            clearTimeout(timer);
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onCancel);
            card.style.transform = "";
            card.classList.remove("is-holding");
            exGripBtn.classList.remove("is-holding");
            el.splitExerciseList.querySelectorAll(".is-drop-target").forEach((n) => n.classList.remove("is-drop-target"));
            if (active && commit) {
              const movedGroupChanged = targetGroup !== (ex.muscleGroup || "");
              const movedPosChanged = targetIdx !== exIdx;
              if (movedGroupChanged || movedPosChanged) {
                const [moved] = draftExercises.splice(exIdx, 1);
                moved.muscleGroup = targetGroup === "General" ? "" : targetGroup;
                // Correct splice index when moving up or down (no off-by-one!)
                const safeInsert = Math.max(0, Math.min(draftExercises.length, targetIdx));
                draftExercises.splice(safeInsert, 0, moved);
                if (moved.muscleGroup && collapsedDraftGroups.has(moved.muscleGroup)) {
                  collapsedDraftGroups.delete(moved.muscleGroup);
                }
                renderSplitExerciseList();
                const settled = el.splitExerciseList.querySelector(`.exercise-card[data-ex-idx="${safeInsert}"]`);
                if (settled) {
                  settled.classList.add("is-reorder-settled");
                  setTimeout(() => settled.classList.remove("is-reorder-settled"), 360);
                }
              }
            }
          };
          const onUp = () => finish(true);
          const onCancel = () => finish(false);
          window.addEventListener("pointermove", onMove, { passive: false });
          window.addEventListener("pointerup", onUp);
          window.addEventListener("pointercancel", onCancel);
        });

        const exCollapseBtn = document.createElement("button");
        exCollapseBtn.type = "button";
        exCollapseBtn.className = "ex-collapse-btn";
        exCollapseBtn.setAttribute("aria-expanded", String(!isExCollapsed));
        exCollapseBtn.setAttribute("aria-label", `${isExCollapsed ? "Expand" : "Collapse"} ${ex.name} sets`);
        exCollapseBtn.title = isExCollapsed ? "Show sets" : "Collapse to name only";
        exCollapseBtn.innerHTML = `<svg class="expand-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;

        const nameInput = document.createElement("input");
        nameInput.type = "text";
        nameInput.className = "input input-sm";
        nameInput.value = ex.name;
        nameInput.maxLength = 48;
        nameInput.setAttribute("aria-label", `Exercise ${exIdx + 1} name`);
        nameInput.addEventListener("input", () => {
          ex.name = nameInput.value;
        });

        const collapsedMeta = document.createElement("span");
        collapsedMeta.className = "ex-collapsed-meta";
        collapsedMeta.textContent = `${ex.sets.length} set${ex.sets.length === 1 ? "" : "s"}`;
        collapsedMeta.hidden = !isExCollapsed;

        const delExBtn = document.createElement("button");
        delExBtn.type = "button";
        delExBtn.className = "mini-btn danger";
        delExBtn.setAttribute("aria-label", `Remove ${ex.name}`);
        delExBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`;
        attachHoldToDelete(delExBtn, () => {
          draftExercises.splice(exIdx, 1);
          renderSplitExerciseList();
        });

        const infoBtn = createExerciseInfoButton(() => ex.name);
        const uniBtn = document.createElement("button");
        uniBtn.type = "button";
        uniBtn.className = "ex-unilateral-btn" + (ex.unilateral ? " is-active" : "");
        uniBtn.setAttribute("aria-pressed", String(Boolean(ex.unilateral)));
        uniBtn.setAttribute("aria-label", `Toggle unilateral L/R reps for ${ex.name}`);
        uniBtn.title = ex.unilateral ? "Unilateral (L/R reps enabled)" : "Enable unilateral (L/R reps)";
        uniBtn.textContent = "L/R";
        uniBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          ex.unilateral = !ex.unilateral;
          if (ex.unilateral) {
            for (const set of ex.sets) set.repGoalRight ??= set.repGoal;
          }
          renderSplitExerciseList();
        });
        const headMain = document.createElement("div");
        headMain.className = "ex-head-main";
        headMain.append(exGripBtn, exCollapseBtn, nameInput);

        const headActions = document.createElement("div");
        headActions.className = "ex-head-actions";
        headActions.append(collapsedMeta, uniBtn, infoBtn, delExBtn);

        head.append(headMain, headActions);

        const bodyWrap = document.createElement("div");
        bodyWrap.className = "exercise-card-body";
        bodyWrap.hidden = isExCollapsed;

        exCollapseBtn.addEventListener("click", () => {
          const willCollapse = !collapsedDraftExercises.has(exKey);
          if (willCollapse) collapsedDraftExercises.add(exKey);
          else collapsedDraftExercises.delete(exKey);
          card.classList.toggle("is-collapsed", willCollapse);
          exCollapseBtn.setAttribute("aria-expanded", String(!willCollapse));
          exCollapseBtn.setAttribute("aria-label", `${willCollapse ? "Expand" : "Collapse"} ${ex.name} sets`);
          exCollapseBtn.title = willCollapse ? "Show sets" : "Collapse to name only";
          bodyWrap.hidden = willCollapse;
          collapsedMeta.hidden = !willCollapse;
        });

        card.append(head, bodyWrap);

        ex.sets.forEach((set, setIdx) => {
          const row = document.createElement("div");
          row.className = "set-row";

          const badge = document.createElement("span");
          badge.className = "set-badge";
          badge.textContent = `#${setIdx + 1}`;

          const wWrap = document.createElement("div");
          wWrap.className = "input-unit-wrap";
          const wInput = document.createElement("input");
          wInput.type = "number";
          wInput.inputMode = "decimal";
          wInput.className = "input input-sm";
          wInput.min = "0";
          wInput.step = "0.5";
          wInput.placeholder = "BW";
          wInput.value = set.weightGoal === "" || set.weightGoal == null ? "" : String(set.weightGoal);
          wInput.setAttribute("aria-label", `${ex.name} set ${setIdx + 1} weight goal`);
          wInput.addEventListener("input", () => {
            set.weightGoal = wInput.value === "" ? "" : Number(wInput.value);
          });
          const wSuffix = document.createElement("span");
          wSuffix.className = "live-unit-suffix";
          wSuffix.setAttribute("aria-hidden", "true");
          wSuffix.textContent = state.unit;
          wWrap.append(wInput, wSuffix);

          const repField = (key, side) => {
            const wrap = document.createElement("label");
            wrap.className = "input-unit-wrap is-reps";
            const input = document.createElement("input");
            input.type = "number";
            input.inputMode = "numeric";
            input.className = "input input-sm";
            input.min = "1";
            input.max = "200";
            input.placeholder = "8";
            input.value = set[key] ?? "";
            const prefix = side === "L" ? "left " : side === "R" ? "right " : "";
            input.setAttribute("aria-label", `${ex.name} set ${setIdx + 1} ${prefix}rep goal`);
            input.addEventListener("input", () => {
              set[key] = input.value === "" ? "" : Number(input.value);
              if (!ex.unilateral) delete set.repGoalRight;
            });
            const suffix = document.createElement("span");
            suffix.className = "live-unit-suffix";
            suffix.setAttribute("aria-hidden", "true");
            suffix.textContent = side || "reps";
            wrap.append(input, suffix);
            return wrap;
          };
          let rWrap;
          if (ex.unilateral) {
            set.repGoalRight ??= set.repGoal;
            rWrap = document.createElement("div");
            rWrap.className = "split-rep-pair";
            rWrap.append(repField("repGoal", "L"), repField("repGoalRight", "R"));
          } else {
            rWrap = repField("repGoal");
          }

          const rmBtn = document.createElement("button");
          rmBtn.type = "button";
          rmBtn.className = "mini-btn danger";
          rmBtn.disabled = ex.sets.length <= 1;
          rmBtn.setAttribute("aria-label", `Remove set ${setIdx + 1}`);
          rmBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/></svg>`;
          attachHoldToDelete(rmBtn, () => {
            ex.sets.splice(setIdx, 1);
            renderSplitExerciseList();
          }, { label: "Hold" });

          row.append(badge, wWrap, rWrap, rmBtn);
          bodyWrap.appendChild(row);
        });

        const addSetBtn = document.createElement("button");
        addSetBtn.type = "button";
        addSetBtn.className = "btn btn-ghost btn-xs add-set-btn";
        addSetBtn.textContent = "+ Add set";
        addSetBtn.addEventListener("click", () => {
          const last = ex.sets[ex.sets.length - 1] || { weightGoal: "", repGoal: 8 };
          ex.sets.push({
            id: makeId(),
            weightGoal: last.weightGoal,
            repGoal: last.repGoal,
            ...rightGoal(last),
          });
          renderSplitExerciseList();
        });

        const tools = document.createElement("div");
        tools.className = "split-set-tools";
        const pair = document.createElement("button");
        pair.type = "button";
        pair.className = "btn btn-ghost btn-xs add-set-btn split-pair-btn";
        pair.textContent = ex.supersetId ? "Edit superset" : "Link superset";
        pair.setAttribute("aria-label", pair.textContent + " for " + ex.name);
        pair.addEventListener("click", () => openSupersetPickerModal(exIdx, true));
        tools.append(addSetBtn, pair);
        bodyWrap.appendChild(tools);
        if (ex.supersetId) {
          const partners = draftExercises.filter(other => other !== ex && other.supersetId === ex.supersetId);
          const summary = document.createElement("div");
          summary.className = "split-pair-summary";
          summary.textContent = "Superset with " + partners.map(other => other.name).join(" + ");
          bodyWrap.prepend(summary);
        }
        sectionBody.appendChild(card);
      });

      el.splitExerciseList.appendChild(sectionBody);
    });
  }

  function addExerciseToDraft() {
    if (addExMode === "library") {
      if (!selectedAddRepoItem) {
        showToast("Select an exercise from the list first");
        return;
      }
      const numSets = Math.max(1, Math.min(15, parseInt(el.newExSets.value, 10) || 3));
      const weightGoal = el.newExWeight.value === "" ? "" : Number(el.newExWeight.value);
      const repGoal = el.newExReps.value === "" ? 8 : Math.max(1, Number(el.newExReps.value));
      const muscleGroup = selectedAddRepoItem.group || "";

      if (muscleGroup && !draftMuscleGroups.some((g) => g.toLowerCase() === muscleGroup.toLowerCase())) {
        draftMuscleGroups.push(muscleGroup);
      }

      draftExercises.push({
        id: makeId(),
        name: selectedAddRepoItem.name,
        muscleGroup,
        sets: Array.from({ length: numSets }, () => ({
          id: makeId(),
          weightGoal,
          repGoal,
        })),
      });

      const addedName = selectedAddRepoItem.name;
      selectedAddRepoItem = null;
      renderMuscleGroupChips();
      renderSplitExerciseList();
      renderAddExRepoPicker();
      showToast(`Added "${addedName}" to this day`);
      return;
    }

    // Create New mode: save into BOTH the repository AND this split day
    const rawName = el.newExName.value.trim();
    if (!rawName) {
      el.newExName.focus();
      return;
    }
    const cleanName = rawName.slice(0, 48);
    const numSets = Math.max(1, Math.min(15, parseInt(el.newExSets.value, 10) || 3));
    const weightGoal = el.newExWeight.value === "" ? "" : Number(el.newExWeight.value);
    const repGoal = el.newExReps.value === "" ? 8 : Math.max(1, Number(el.newExReps.value));
    const mainGroup = el.newExGroup.value || "Chest";
    const sideGroup = el.newExSideGroup.value && el.newExSideGroup.value !== mainGroup ? el.newExSideGroup.value : "";
    const secondary = sideGroup ? [sideGroup] : [];

    // Save to repository if not already present under that name & group
    const alreadyExists = getAllRepoExercises().some(
      (item) => item.name.toLowerCase() === cleanName.toLowerCase() && item.group.toLowerCase() === mainGroup.toLowerCase()
    );
    if (!alreadyExists) {
      state.customExercises.push({
        id: makeId(),
        name: cleanName,
        group: mainGroup,
        primaryGroups: [mainGroup],
        secondary,
      });
      saveState();
    }

    if (!draftMuscleGroups.some((g) => g.toLowerCase() === mainGroup.toLowerCase())) {
      draftMuscleGroups.push(mainGroup);
    }

    draftExercises.push({
      id: makeId(),
      name: cleanName,
      muscleGroup: mainGroup,
      sets: Array.from({ length: numSets }, () => ({
        id: makeId(),
        weightGoal,
        repGoal,
      })),
    });

    el.newExName.value = "";
    renderMuscleGroupChips();
    renderSplitExerciseList();
    if (state.activeTab === "exercises") renderExercisesRepo();
    showToast(`Created "${cleanName}" in Library & added to this day`);
    el.newExName.focus();
  }

  // --- Calendar Day Detail & Workout Logger ---
  // Keep repGoal as the shared/left target for existing templates.
  function rightGoal(set) {
    return set?.repGoalRight == null ? {} : { repGoalRight: set.repGoalRight };
  }

  function repGoalLabel(set, unilateral) {
    const left = set.repGoal === "" ? "—" : set.repGoal ?? "—";
    const right = set.repGoalRight === "" ? "—" : set.repGoalRight ?? left;
    return unilateral ? `L ${left} / R ${right}` : left;
  }

  function buildWorkoutDraftForDay(iso, targetDay, { preserveLogged = true } = {}) {
    const existing = state.entries[iso] && state.entries[iso].workoutLog;
    if (existing && Array.isArray(existing.exercises) && existing.exercises.length > 0) {
      const sameDayName = targetDay && existing.dayName && existing.dayName.toLowerCase() === targetDay.name.toLowerCase();
      const hasLoggedSets = existing.exercises.some(
        (ex) => Array.isArray(ex.sets) && ex.sets.some((s) => s && (s.skipped || isLiveSetLogged(s)))
      );
      if (sameDayName || (preserveLogged && hasLoggedSets)) {
        return JSON.parse(JSON.stringify(existing.exercises));
      }
    }

    const template = findTemplateDayByName(targetDay);
    if (!template || !template.exercises || template.exercises.length === 0) {
      return [];
    }

    return template.exercises.map((ex) => ({
      id: ex.id,
      name: ex.name,
      muscleGroup: ex.muscleGroup || "",
      unilateral: Boolean(ex.unilateral),
      ...(ex.supersetId ? { supersetId: ex.supersetId } : {}),
      sets: (ex.sets || []).map((s, idx) => ({
        setNumber: idx + 1,
        weightGoal: s.weightGoal,
        repGoal: s.repGoal,
        ...rightGoal(s),
        weightDone: "",
        repsDone: "",
        repsLeft: "",
        repsRight: "",
        skipped: false,
      })),
    }));
  }

  function renderDialogPreview(day, hasOverride) {
    el.dialogPreview.innerHTML = "";
    const bar = document.createElement("span");
    bar.className = "preview-bar";
    bar.style.backgroundColor = day ? day.color : "#64748b";
    const textWrap = document.createElement("div");
    const pname = document.createElement("p");
    pname.className = "preview-name";
    pname.textContent = day ? day.name : "Before split start";
    const psub = document.createElement("p");
    psub.className = "preview-sub";
    psub.textContent = hasOverride
      ? "Manually overridden for this date"
      : day
      ? day.isRest
        ? "Scheduled rest & recovery"
        : "Scheduled workout"
      : "Move the start date earlier to schedule this day";
    textWrap.append(pname, psub);
    el.dialogPreview.append(bar, textWrap);
  }

  function renderWorkoutLogList() {
    el.workoutLogList.innerHTML = "";
    if (draftWorkoutExercises.length === 0) {
      el.fillAllGoalsBtn.hidden = true;
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No exercises scheduled for this day. Click this day in the Split sidebar to add exercises and set goals.";
      el.workoutLogList.appendChild(empty);
      return;
    }

    el.fillAllGoalsBtn.hidden = false;

    draftWorkoutExercises.forEach((ex) => {
      const card = document.createElement("div");
      card.className = "log-exercise-card";

      const head = document.createElement("div");
      head.className = "log-exercise-head";

      const nameGroup = document.createElement("div");
      nameGroup.className = "ex-name-group";
      const title = document.createElement("h4");
      title.className = "log-exercise-name";
      title.textContent = ex.name;
      nameGroup.append(title, createExerciseInfoButton(() => ex.name));

      const statusPill = document.createElement("span");
      statusPill.className = "log-ex-status-pill";
      head.append(nameGroup, statusPill);

      const syncLogCardStatus = () => {
        const sets = Array.isArray(ex.sets) ? ex.sets : [];
        const total = sets.length;
        const skippedCount = sets.filter((s) => Boolean(s.skipped)).length;
        const doneCount = sets.filter(
          (s) =>
            !s.skipped &&
            ((s.weightDone !== "" && s.weightDone != null) ||
              (s.repsDone !== "" && s.repsDone != null) ||
              (s.repsLeft !== "" && s.repsLeft != null) ||
              (s.repsRight !== "" && s.repsRight != null))
        ).length;
        const allCompleted = total > 0 && doneCount === total && skippedCount === 0;
        const allSkipped = total > 0 && skippedCount === total;
        card.classList.toggle("is-completed", allCompleted);
        card.classList.toggle("is-skipped", allSkipped);
        statusPill.classList.toggle("is-done", allCompleted);
        statusPill.classList.toggle("is-skipped", allSkipped);
        if (allCompleted) {
          statusPill.textContent = `${doneCount}/${total} done`;
        } else if (allSkipped) {
          statusPill.textContent = "Skipped";
        } else if (skippedCount > 0 && doneCount > 0) {
          statusPill.textContent = `${doneCount} done · ${skippedCount} skipped`;
        } else if (skippedCount > 0) {
          statusPill.textContent = `${skippedCount}/${total} skipped`;
        } else {
          statusPill.textContent = `${doneCount}/${total} sets`;
        }
      };

      card.appendChild(head);

      const lastText = getLastLoggedExerciseSummary(ex.name, ui.activeDialogISO);
      if (lastText) {
        const hint = document.createElement("div");
        hint.className = "log-prev-hint";
        hint.textContent = lastText;
        card.appendChild(hint);
      }

      const setsList = document.createElement("div");
      setsList.className = "log-sets-list";

      ex.sets.forEach((set, idx) => {
        const row = document.createElement("div");
        row.className = "log-set-row" + (set.skipped ? " is-skipped" : "");

        const topMeta = document.createElement("div");
        topMeta.className = "log-set-meta";

        const badge = document.createElement("span");
        badge.className = "set-badge";
        badge.textContent = `#${idx + 1}`;

        const goal = document.createElement("span");
        goal.className = "goal-pill";
        const wGoalText = set.weightGoal !== "" && set.weightGoal != null ? `${set.weightGoal} ${state.unit}` : "BW";
        const rGoalText = repGoalLabel(set, ex.unilateral);
        goal.textContent = `${wGoalText} × ${rGoalText}`;

        topMeta.append(badge, goal);

        const inputsWrap = document.createElement("div");
        inputsWrap.className = "log-set-inputs" + (ex.unilateral ? " is-unilateral" : "");

        const wWrap = document.createElement("div");
        wWrap.className = "input-unit-wrap";
        const wDone = document.createElement("input");
        wDone.type = "number";
        wDone.inputMode = "decimal";
        wDone.className = "input input-sm";
        wDone.min = "0";
        wDone.step = "0.5";
        wDone.placeholder = set.weightGoal !== "" && set.weightGoal != null ? String(set.weightGoal) : "0";
        wDone.value = set.weightDone === "" || set.weightDone == null ? "" : String(set.weightDone);
        wDone.disabled = Boolean(set.skipped);
        wDone.setAttribute("aria-label", `${ex.name} set ${idx + 1} weight done`);
        wDone.addEventListener("input", () => {
          set.weightDone = wDone.value === "" ? "" : Number(wDone.value);
          syncLogCardStatus();
        });
        const wSuffix = document.createElement("span");
        wSuffix.className = "live-unit-suffix";
        wSuffix.setAttribute("aria-hidden", "true");
        wSuffix.textContent = state.unit;
        wWrap.append(wDone, wSuffix);

        if (ex.unilateral) {
          const lrWrap = document.createElement("div");
          lrWrap.className = "live-lr-wrap";
          const syncLr = () => {
            const hasL = set.repsLeft !== "" && set.repsLeft != null;
            const hasR = set.repsRight !== "" && set.repsRight != null;
            if (hasL && hasR) set.repsDone = Math.min(Number(set.repsLeft), Number(set.repsRight));
            else if (hasL) set.repsDone = Number(set.repsLeft);
            else if (hasR) set.repsDone = Number(set.repsRight);
            else set.repsDone = "";
          };
          const makeSide = (side, prop) => {
            const field = document.createElement("label");
            field.className = "live-lr-field";
            const tag = document.createElement("span");
            tag.className = "live-lr-tag";
            tag.textContent = side;
            const inp = document.createElement("input");
            inp.type = "number";
            inp.inputMode = "numeric";
            inp.className = "input input-sm live-lr-input";
            inp.min = "0";
            inp.max = "300";
            const target = side === "R" ? set.repGoalRight ?? set.repGoal : set.repGoal;
            inp.placeholder = String(target || 0);
            inp.value = set[prop] === "" || set[prop] == null ? "" : String(set[prop]);
            inp.disabled = Boolean(set.skipped);
            inp.setAttribute("aria-label", `${ex.name} set ${idx + 1} ${side === "L" ? "left" : "right"} reps done`);
            inp.addEventListener("input", () => {
              set[prop] = inp.value === "" ? "" : Number(inp.value);
              syncLr();
              syncLogCardStatus();
            });
            const sideSuffix = document.createElement("span");
            sideSuffix.className = "live-unit-suffix live-unit-suffix-lr";
            sideSuffix.setAttribute("aria-hidden", "true");
            sideSuffix.textContent = "reps";
            field.append(tag, inp, sideSuffix);
            return field;
          };
          lrWrap.append(makeSide("L", "repsLeft"), makeSide("R", "repsRight"));
          inputsWrap.append(wWrap, lrWrap);
        } else {
          const rWrap = document.createElement("div");
          rWrap.className = "input-unit-wrap is-reps";
          const rDone = document.createElement("input");
          rDone.type = "number";
          rDone.inputMode = "numeric";
          rDone.className = "input input-sm";
          rDone.min = "0";
          rDone.max = "300";
          rDone.placeholder = set.repGoal !== "" && set.repGoal != null ? String(set.repGoal) : "0";
          rDone.value = set.repsDone === "" || set.repsDone == null ? "" : String(set.repsDone);
          rDone.disabled = Boolean(set.skipped);
          rDone.setAttribute("aria-label", `${ex.name} set ${idx + 1} reps done`);
          rDone.addEventListener("input", () => {
            set.repsDone = rDone.value === "" ? "" : Number(rDone.value);
            syncLogCardStatus();
          });
          const rSuffix = document.createElement("span");
          rSuffix.className = "live-unit-suffix";
          rSuffix.setAttribute("aria-hidden", "true");
          rSuffix.textContent = "reps";
          rWrap.append(rDone, rSuffix);
          inputsWrap.append(wWrap, rWrap);
        }

        const skipLabel = document.createElement("label");
        skipLabel.className = "skip-toggle" + (set.skipped ? " is-active" : "");

        const skipCb = document.createElement("input");
        skipCb.type = "checkbox";
        skipCb.checked = Boolean(set.skipped);
        skipCb.setAttribute("aria-label", `Skip ${ex.name} set ${idx + 1}`);
        skipCb.addEventListener("change", () => {
          set.skipped = skipCb.checked;
          if (set.skipped) {
            set.weightDone = "";
            set.repsDone = "";
            set.repsLeft = "";
            set.repsRight = "";
          }
          renderWorkoutLogList();
        });

        skipLabel.append(skipCb, document.createTextNode("Skip"));

        row.append(topMeta, inputsWrap, skipLabel);
        setsList.appendChild(row);
      });

      card.appendChild(setsList);
      syncLogCardStatus();
      el.workoutLogList.appendChild(card);
    });
  }

  function openDayDialog(iso) {
    ui.activeDialogISO = iso;
    const info = getEffectiveForDate(iso);

    el.dialogEyebrow.textContent = iso === todayISO
      ? "Today"
      : info.hasOverride
      ? "Custom override"
      : info.scheduled.status === "scheduled"
      ? state.repeatMode === "continuous"
        ? `Cycle ${info.scheduled.cycle} · Day ${info.scheduled.index + 1} of ${state.split.length}`
        : `Weekly schedule · Week ${info.scheduled.cycle}`
      : "Calendar day";

    el.dialogDateTitle.textContent = info.date.toLocaleDateString(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });

    renderDialogPreview(info.day, info.hasOverride);

    // Override dropdown options
    el.dialogOverrideSelect.innerHTML = "";
    const defaultOpt = document.createElement("option");
    defaultOpt.value = "";
    defaultOpt.textContent = info.scheduled.day
      ? `Use split default (${info.scheduled.day.name})`
      : "Use split default (none)";
    el.dialogOverrideSelect.appendChild(defaultOpt);

    const seenNames = new Set();
    state.split.forEach((d) => {
      if (seenNames.has(d.name)) return;
      seenNames.add(d.name);
      const opt = document.createElement("option");
      opt.value = JSON.stringify({ id: d.id, name: d.name, color: d.color, isRest: d.isRest });
      opt.textContent = `${d.name}${d.isRest ? " (Rest)" : ""}`;
      el.dialogOverrideSelect.appendChild(opt);
    });

    if (!seenNames.has("Rest")) {
      const restOpt = document.createElement("option");
      restOpt.value = JSON.stringify({ name: "Rest", color: "#94a3b8", isRest: true });
      restOpt.textContent = "Rest (Rest day)";
      el.dialogOverrideSelect.appendChild(restOpt);
    }

    const entry = state.entries[iso] || {};
    if (entry.override) {
      const match = Array.from(el.dialogOverrideSelect.options).find((o) => {
        if (!o.value) return false;
        const parsed = JSON.parse(o.value);
        return parsed.name === entry.override.name;
      });
      el.dialogOverrideSelect.value = match ? match.value : "";
    } else {
      el.dialogOverrideSelect.value = "";
    }

    const locked = isLockedWorkoutDay(iso);
    el.dialogCompleted.checked = Boolean(entry.completed);
    el.dialogCompleted.disabled = false;
    el.dialogNote.value = entry.note || "";

    // Populate "Swap within this cycle" control (hidden for locked completed/skipped days)
    const peers = getCyclePeerDates(iso);
    if (!locked && peers.length > 0 && info.scheduled.status === "scheduled") {
      el.swapCycleCard.hidden = false;
      el.swapCycleTitle.textContent =
        state.repeatMode === "continuous"
          ? `Swap within Cycle ${info.scheduled.cycle}`
          : `Swap within Week ${info.scheduled.cycle}`;
      el.dialogSwapSelect.innerHTML = "";
      peers.forEach((p) => {
        const opt = document.createElement("option");
        opt.value = p.iso;
        const shortDate = p.date.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
        opt.textContent = `${p.day ? p.day.name : "Day"} (${shortDate})`;
        el.dialogSwapSelect.appendChild(opt);
      });
    } else {
      el.swapCycleCard.hidden = true;
    }

    draftTempSplitActive = Boolean(entry.override && entry.override.isTemp);
    el.tempSplitBuilder.hidden = !draftTempSplitActive;
    el.tempSplitNameInput.value = draftTempSplitActive ? entry.override.name : "";
    el.tempSplitWeight.placeholder = state.unit;
    populateTempSplitExerciseSelect();
    draftWorkoutExercises = buildWorkoutDraftForDay(iso, info.day);
    renderWorkoutLogList();
    openModal(el.dayDialog);
  }

  function populateTempSplitExerciseSelect() {
    if (!el.tempSplitExSelect) return;
    el.tempSplitExSelect.innerHTML = "";
    const groups = getAllRepoGroups();
    if (ui.selectedRepoGroup !== "All" && !groups.includes(ui.selectedRepoGroup)) {
      const mapped = mapMuscleToSvgZone(ui.selectedRepoGroup);
      ui.selectedRepoGroup = groups.includes(mapped) ? mapped : "All";
    }
    const allItems = getAllRepoExercises();
    groups.forEach((group) => {
      const items = allItems.filter((i) => i.group === group);
      if (items.length === 0) return;
      const optGroup = document.createElement("optgroup");
      optGroup.label = group;
      items.slice(0, 80).forEach((item) => {
        const opt = document.createElement("option");
        opt.value = JSON.stringify({ name: item.name, group: item.group });
        opt.textContent = item.name;
        optGroup.appendChild(opt);
      });
      el.tempSplitExSelect.appendChild(optGroup);
    });
  }

  // --- Exercise Execution Info Modal ---
  function createExerciseInfoButton(getNameFn) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ex-info-btn";
    btn.textContent = "i";
    btn.title = "View logged history for this exercise";
    btn.setAttribute("aria-label", `View history for ${getNameFn()}`);
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const name = getNameFn().trim();
      if (name) openExerciseInfo(name);
    });
    return btn;
  }

  function openExerciseInfo(exerciseName) {
    const sessions = getExerciseExecutionHistory(exerciseName);
    activeInfoExerciseName = exerciseName;
    activeInfoSessions = sessions;
    ui.chartZoomSpan = null;
    ui.chartZoomStart = 0;
    el.exerciseInfoTitle.textContent = exerciseName;
    if (el.exercise3DHost) {
      const repoItem = getAllRepoExercises().find(
        (it) => normalizeExerciseKey(it.name) === normalizeExerciseKey(exerciseName)
      );
      void mountExercise3D(el.exercise3DHost, exerciseName, repoItem ? repoItem.cue : "");
    }

    let totalDoneSets = 0;
    let bestE1RM = null;
    sessions.forEach((sess) => {
      sess.sets.forEach((s) => {
        if (s.skipped || s.isWarmup) return;
        const hasW = s.weightDone !== "" && s.weightDone != null;
        const hasR = s.repsDone !== "" && s.repsDone != null;
        if (hasW || hasR) totalDoneSets++;
        const est = calcE1RM(s.weightDone, s.repsDone);
        if (est !== null && (bestE1RM === null || est > bestE1RM)) {
          bestE1RM = est;
        }
      });
    });

    el.exerciseInfoStats.innerHTML = "";
    const stats = [
      { val: String(sessions.length), lbl: "Sessions" },
      { val: String(totalDoneSets), lbl: "Sets Done" },
      { val: bestE1RM !== null ? `${bestE1RM.toFixed(1)} ${state.unit}` : "—", lbl: "Best Est. 1RM" },
    ];
    stats.forEach((st) => {
      const card = document.createElement("div");
      card.className = "ex-stat-card";
      const valEl = document.createElement("span");
      valEl.className = "ex-stat-val";
      valEl.textContent = st.val;
      const lblEl = document.createElement("span");
      lblEl.className = "ex-stat-lbl";
      lblEl.textContent = st.lbl;
      card.append(valEl, lblEl);
      el.exerciseInfoStats.appendChild(card);
    });

    renderE1RMChart(exerciseName, sessions);
    renderExpectationControls(exerciseName, sessions);

    el.exerciseInfoList.innerHTML = "";
    // Also surface any split-level exercise notes directly beneath the graph
    const targetNormKey = normalizeExerciseKey(exerciseName);
    const splitTemplateNotes = [];
    (Array.isArray(state.split) ? state.split : []).forEach((day, dIdx) => {
      (Array.isArray(day && day.exercises) ? day.exercises : []).forEach((ex) => {
        if (ex && ex.note && String(ex.note).trim() && normalizeExerciseKey(ex.name) === targetNormKey) {
          splitTemplateNotes.push({ label: `D${dIdx + 1} · ${day.name}`, text: String(ex.note).trim() });
        }
      });
    });
    if (splitTemplateNotes.length > 0) {
      const tplBox = document.createElement("div");
      tplBox.className = "history-set-notes";
      tplBox.style.marginTop = "0";
      tplBox.style.marginBottom = "10px";
      splitTemplateNotes.forEach((n) => {
        const line = document.createElement("div");
        line.className = "history-set-note-line";
        const tag = document.createElement("span");
        tag.className = "repo-card-note-tag";
        tag.textContent = n.label;
        const txt = document.createElement("span");
        txt.textContent = n.text;
        line.append(tag, txt);
        tplBox.appendChild(line);
      });
      el.exerciseInfoList.appendChild(tplBox);
    }

    if (sessions.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = `No logged sets for "${exerciseName}" yet. Start a workout to record your progress.`;
      el.exerciseInfoList.appendChild(empty);
      el.exerciseInfoFoot.textContent = "0 recorded executions";
    } else {
      el.exerciseInfoFoot.textContent = `${sessions.length} recorded session${sessions.length === 1 ? "" : "s"}`;
      sessions.forEach((sess) => {
        const card = document.createElement("div");
        card.className = "history-card";

        const head = document.createElement("div");
        head.className = "history-card-head";

        const dateEl = document.createElement("span");
        dateEl.className = "history-date";
        dateEl.textContent = parseISODate(sess.iso).toLocaleDateString(undefined, {
          weekday: "short",
          month: "short",
          day: "numeric",
          year: "numeric",
        });

        const tag = document.createElement("span");
        tag.className = "history-day-tag";
        tag.textContent = sess.dayName;

        head.append(dateEl, tag);

        const setsWrap = document.createElement("div");
        setsWrap.className = "history-sets";

        const sessionNotes = [];
        sess.sets.forEach((s, idx) => {
          const chip = document.createElement("span");
          chip.className = "history-set-chip";
          const wg = s.weightGoal !== "" && s.weightGoal != null ? `${s.weightGoal}${state.unit}` : "BW";
          const rg = s.repGoal !== "" && s.repGoal != null ? s.repGoal : "—";
          if (s.skipped) {
            chip.classList.add("is-skipped");
            chip.textContent = `S${idx + 1}: Skipped`;
          } else if ((s.weightDone !== "" && s.weightDone != null) || (s.repsDone !== "" && s.repsDone != null) || (s.repsLeft !== "" && s.repsLeft != null) || (s.repsRight !== "" && s.repsRight != null)) {
            chip.classList.add("is-done");
            const wd = s.weightDone !== "" && s.weightDone != null ? `${s.weightDone}${state.unit}` : "BW";
            const hasLR = (s.repsLeft !== "" && s.repsLeft != null) || (s.repsRight !== "" && s.repsRight != null);
            const rd = hasLR
              ? `L:${s.repsLeft !== "" && s.repsLeft != null ? s.repsLeft : "—"} R:${s.repsRight !== "" && s.repsRight != null ? s.repsRight : "—"}`
              : (s.repsDone !== "" && s.repsDone != null ? s.repsDone : "—");
            chip.textContent = `S${idx + 1}: ${wd} × ${rd} (goal ${wg}×${rg})`;
          } else {
            chip.textContent = `S${idx + 1}: — (goal ${wg}×${rg})`;
          }
          setsWrap.appendChild(chip);
          if (typeof s.note === "string" && s.note.trim()) {
            sessionNotes.push({ label: `S${idx + 1}`, text: s.note.trim() });
          }
        });

        card.append(head, setsWrap);
        if (sessionNotes.length > 0) {
          const notesEl = document.createElement("div");
          notesEl.className = "history-set-notes";
          sessionNotes.forEach((n) => {
            const line = document.createElement("div");
            line.className = "history-set-note-line";
            const tag = document.createElement("span");
            tag.className = "repo-card-note-tag";
            tag.textContent = n.label;
            const txt = document.createElement("span");
            txt.textContent = n.text;
            line.append(tag, txt);
            notesEl.appendChild(line);
          });
          card.appendChild(notesEl);
        }
        el.exerciseInfoList.appendChild(card);
      });
    }

    openModal(el.exerciseInfoDialog);
  }

  // --- Optional Rest Timer ---
  function formatMMSS(totalSeconds) {
    const clamped = Math.max(0, Math.floor(totalSeconds));
    const m = String(Math.floor(clamped / 60)).padStart(2, "0");
    const s = String(clamped % 60).padStart(2, "0");
    return `${m}:${s}`;
  }

  function playRestDoneBeep() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 660;
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
      osc.onended = () => ctx.close();
    } catch {
      // Ignore audio errors if blocked
    }
  }

  function syncRestTimerUI() {
    const enabled = Boolean(state.restTimerEnabled);
    el.restTimerToggle.checked = enabled;
    el.liveRestBar.classList.toggle("is-disabled", !enabled);
    el.liveRestBar.classList.toggle("is-collapsed", !restBarExpanded);
    if (el.restTimerExpandBtn) {
      el.restTimerExpandBtn.setAttribute("aria-expanded", String(restBarExpanded));
      el.restTimerExpandBtn.setAttribute(
        "aria-label",
        restBarExpanded ? "Collapse rest timer controls" : "Expand rest timer controls"
      );
      el.restTimerExpandBtn.title = restBarExpanded ? "Hide rest timer controls" : "Show rest timer controls";
    }
    if (document.activeElement !== el.restCustomInput) el.restCustomInput.value = String(state.restTimerSeconds);
    el.restCustomInput.disabled = !enabled;
    el.restMinusBtn.disabled = !enabled;
    el.restStartPauseBtn.disabled = !enabled;
    el.restPlusBtn.disabled = !enabled;
    el.restResetBtn.disabled = !enabled;

    el.restPresetsWrap.querySelectorAll(".preset-chip").forEach((chip) => {
      const secs = Number(chip.dataset.seconds);
      chip.classList.toggle("is-active", secs === state.restTimerSeconds);
      chip.disabled = !enabled;
    });

    el.restReadout.textContent = formatMMSS(restRemaining);
    el.restReadout.classList.toggle("is-running", restRunning);
    el.restReadout.classList.toggle("is-done", !restRunning && restRemaining === 0);

    const pct = restTotal > 0 ? (restRemaining / restTotal) * 100 : 0;
    el.restBarFill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    el.restStartPauseBtn.textContent = restRunning ? "Pause" : restRemaining === 0 ? "Restart" : "Start";
  }

  function stopRestTimerInterval() {
    if (restInterval) {
      clearInterval(restInterval);
      restInterval = null;
    }
    restRunning = false;
  }

  function startRestTimer(resetFirst = false) {
    if (!state.restTimerEnabled) return;
    if (resetFirst || restRemaining <= 0) {
      restTotal = state.restTimerSeconds;
      restRemaining = state.restTimerSeconds;
    }
    stopRestTimerInterval();
    restRunning = true;
    syncRestTimerUI();

    restDeadline = Date.now() + restRemaining * 1000;
    restInterval = setInterval(refreshRestTimer, 250);
  }

  document.addEventListener("visibilitychange", refreshRestTimer);
  window.addEventListener("pageshow", refreshRestTimer);

  function refreshRestTimer() {
    if (!restRunning) return;
    const next = Math.max(0, Math.ceil((restDeadline - Date.now()) / 1000));
    if (next === restRemaining) return;
    restRemaining = next;
    if (restRemaining === 0) {
      stopRestTimerInterval();
      playRestDoneBeep();
    }
    syncRestTimerUI();
  }

  function resetRestTimer() {
    stopRestTimerInterval();
    restTotal = state.restTimerSeconds;
    restRemaining = state.restTimerSeconds;
    syncRestTimerUI();
  }

  function setRestDuration(seconds) {
    const clean = Math.max(10, Math.min(900, Math.round(seconds) || 90));
    state.restTimerSeconds = clean;
    saveState();
    resetRestTimer();
  }

  // --- Full-Screen Live Workout Mode ---
  function updateLiveElapsed() {
    const secs = Math.floor((Date.now() - liveStartTimestamp) / 1000);
    el.liveElapsed.textContent = formatMMSS(secs);
  }

  function openLiveWorkout(iso, overrideDay = null) {
    // Record that the user pressed Start for this specific day (prevents auto-skip)
    const existingEntry = state.entries[iso] ? { ...state.entries[iso] } : {};
    existingEntry.started = true;
    state.entries[iso] = existingEntry;
    saveState();

    const info = getEffectiveForDate(iso);
    liveISO = iso;
    liveOverrideObj = overrideDay !== undefined ? overrideDay : (state.entries[iso] ? state.entries[iso].override || null : null);
    liveDayObj = liveOverrideObj || info.day;

    if (!liveDayObj) {
      liveDayObj = { name: "Workout", color: "#38bdf8", isRest: false, exercises: [] };
    }

    liveExercises = buildWorkoutDraftForDay(iso, liveDayObj).map((ex) => {
      const mappedSets = (ex.sets || []).map((s) => {
        const noteText = typeof s.note === "string" ? s.note : "";
        const hasVal =
          (s.weightDone !== "" && s.weightDone != null) ||
          (s.repsDone !== "" && s.repsDone != null) ||
          (s.repsLeft !== "" && s.repsLeft != null) ||
          (s.repsRight !== "" && s.repsRight != null);
        return {
          ...s,
          repsLeft: s.repsLeft === undefined || s.repsLeft === null ? "" : s.repsLeft,
          repsRight: s.repsRight === undefined || s.repsRight === null ? "" : s.repsRight,
          note: noteText,
          noteOpen: Boolean(noteText.trim()),
          done: !s.skipped && (s.done ?? hasVal),
        };
      });
      return {
        ...ex,
        unilateral: Boolean(ex.unilateral),
        sets: mappedSets,
        collapsed: false,
      };
    });

    liveActiveIndex = 0;
    liveSlideDirection = null;
    restBarExpanded = false;

    el.liveAccentBar.style.backgroundColor = liveDayObj.color || "#38bdf8";
    el.liveDayTitle.textContent = liveDayObj.name;
    el.liveDateLabel.textContent = parseISODate(iso).toLocaleDateString(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });

    // Reset elapsed timer
    if (liveElapsedInterval) clearInterval(liveElapsedInterval);
    liveStartTimestamp = Date.now() - (state.entries[iso]?.workoutLog?.durationSeconds || 0) * 1000;
    updateLiveElapsed();
    liveElapsedInterval = setInterval(updateLiveElapsed, 1000);

    // Prepare rest timer (collapsed by default)
    resetRestTimer();

    renderLiveExerciseList();
    el.liveWorkoutView.hidden = false;
    workoutWatcher?.destroy();
    if (typeof CloseWatcher === "function") {
      workoutWatcher = new CloseWatcher();
      workoutWatcher.addEventListener("close", () => el.liveExitBtn.click());
    }
    document.body.style.overflow = "hidden";
  }

  function closeLiveWorkout({ saveIfDirty = true } = {}) {
    if (saveIfDirty && liveISO) {
      persistLiveWorkout();
      void flushPendingSave();
    }
    stopRestTimerInterval();
    if (liveElapsedInterval) {
      clearInterval(liveElapsedInterval);
      liveElapsedInterval = null;
    }
    workoutWatcher?.destroy();
    workoutWatcher = null;
    el.liveWorkoutView.hidden = true;
    document.body.style.overflow = "";
    liveISO = null;
    liveDayObj = null;
    liveOverrideObj = null;
    liveExercises = [];
    liveActiveIndex = 0;
    liveSlideDirection = null;
    restBarExpanded = false;
  }

  function getLiveExerciseStatus(ex) {
    const sets = Array.isArray(ex.sets) ? ex.sets : [];
    const total = sets.length;
    const doneCount = sets.filter((s) => Boolean(s.done && !s.skipped)).length;
    const skippedCount = sets.filter((s) => Boolean(s.skipped)).length;
    const allResolved = total > 0 && doneCount + skippedCount === total;
    const allCompleted = total > 0 && doneCount === total && skippedCount === 0;
    const partialWithSkip = allResolved && skippedCount > 0;
    return { total, doneCount, skippedCount, allResolved, allCompleted, partialWithSkip };
  }

  function isLiveExerciseComplete(ex) {
    return getLiveExerciseStatus(ex).allResolved;
  }

  function createChevronIcon() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "18");
    svg.setAttribute("height", "18");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2.2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    const polyline = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
    polyline.setAttribute("points", "6 9 12 15 18 9");
    svg.appendChild(polyline);
    return svg;
  }

  // =========================================================================
  // PART A HELPERS: Ghost Values, Set Types, Instant PRs, Swap, Superset, Warm-Up
  // =========================================================================
  function isWarmupSet(s) {
    return Boolean(s && (s.setType === "warmup" || s.isWarmup === true || s.type === "warmup"));
  }

  function getUserBodyweightInUnit() {
    const wLogs = Array.isArray(state.weightLogs) ? [...state.weightLogs].sort((a, b) => a.date.localeCompare(b.date)) : [];
    const latest = wLogs.length ? Number(wLogs[wLogs.length - 1].weight) : null;
    if (Number.isFinite(latest) && latest > 0) return latest;
    const cp = state.calorieProfile || {};
    const w = Number(cp.weight);
    if (Number.isFinite(w) && w > 0) {
      if (state.unit === "kg" && cp.unit === "imperial") return Math.round(w * 0.45359237 * 10) / 10;
      if (state.unit === "lb" && cp.unit === "metric") return Math.round(w * 2.20462 * 10) / 10;
      return w;
    }
    return state.unit === "lb" ? 165 : 75;
  }

  function getEffectiveSetWeight(ex, s) {
    const rawW = Number(s?.weightDone);
    const hasW = Number.isFinite(rawW) && rawW > 0;
    const isBwLift =
      (s?.weightGoal === "" || s?.weightGoal == null || Number(s?.weightGoal) === 0) &&
      /pull-?up|chin-?up|dip|push-?up|muscle-?up|pistol|inverted row|plank|crunch|leg raise/i.test(String(ex?.name || ""));
    if (isBwLift) {
      return getUserBodyweightInUnit() + (hasW ? rawW : 0);
    }
    return hasW ? rawW : 0;
  }

  function getPreviousSessionSetsForExercise(exerciseName, excludeIso) {
    const target = String(exerciseName || "").trim().toLowerCase();
    if (!target) return [];
    const dates = Object.keys(state.entries || {})
      .filter((iso) => iso !== excludeIso && state.entries[iso] && state.entries[iso].workoutLog)
      .sort()
      .reverse();
    for (const iso of dates) {
      const log = state.entries[iso].workoutLog;
      const match = (log.exercises || []).find((e) => e && String(e.name || "").trim().toLowerCase() === target);
      if (!match || !Array.isArray(match.sets)) continue;
      const working = match.sets.filter((s) => s && !s.skipped && !isWarmupSet(s) && (s.weightDone !== "" || s.repsDone !== ""));
      if (working.length > 0) return working;
    }
    return [];
  }

  function getHistoricalExerciseBests(exerciseName, excludeIso) {
    const target = String(exerciseName || "").trim().toLowerCase();
    let bestE1RM = 0;
    let maxWeight = 0;
    const historySets = [];
    if (!target) return { bestE1RM, maxWeight, historySets };
    Object.keys(state.entries || {}).forEach((iso) => {
      if (iso === excludeIso) return;
      const log = state.entries[iso]?.workoutLog;
      if (!log || !Array.isArray(log.exercises)) return;
      log.exercises.forEach((ex) => {
        if (!ex || String(ex.name || "").trim().toLowerCase() !== target) return;
        (ex.sets || []).forEach((s) => {
          if (!s || s.skipped || isWarmupSet(s)) return;
          const r = Number(s.repsDone);
          if (!Number.isFinite(r) || r < 1) return;
          const w = getEffectiveSetWeight(ex, s);
          if (w <= 0) return;
          const e1rm = r === 1 ? w : w * (1 + r / 30);
          if (e1rm > bestE1RM) bestE1RM = e1rm;
          if (w > maxWeight) maxWeight = w;
          historySets.push({ w, r });
        });
      });
    });
    return { bestE1RM, maxWeight, historySets };
  }

  function detectSetPR(ex, set, hist) {
    if (!set || !set.done || set.skipped || isWarmupSet(set)) return null;
    const r = Number(set.repsDone);
    if (!Number.isFinite(r) || r < 1) return null;
    const w = getEffectiveSetWeight(ex, set);
    if (w <= 0) return null;
    if (!hist || hist.historySets.length === 0) return null;

    const e1rm = r === 1 ? w : w * (1 + r / 30);
    if (e1rm > hist.bestE1RM + 0.05) return { isPR: true, type: "e1RM" };
    if (w > hist.maxWeight + 0.05) return { isPR: true, type: "Weight" };
    const maxRepsAtOrAbove = hist.historySets
      .filter((hs) => hs.w >= w - 0.05)
      .reduce((m, hs) => (hs.r > m ? hs.r : m), 0);
    if (maxRepsAtOrAbove > 0 && r > maxRepsAtOrAbove) return { isPR: true, type: "Reps" };
    return null;
  }

  function openLiveExercisePicker(exIndex, mode = "swap") {
    const dialog = document.getElementById("swapExerciseDialog");
    const searchInput = document.getElementById("swapExerciseSearch");
    const listEl = document.getElementById("swapExerciseList");
    const hintEl = document.getElementById("swapExerciseHint");
    const ex = liveExercises[exIndex];
    const adding = mode !== "swap";
    if (!dialog || !listEl || (!ex && mode !== "add")) return;
    document.getElementById("swapExerciseTitle").textContent = adding ? "Add Exercise" : "Swap Exercise";

    const allRepo = typeof getAllRepoExercises === "function" ? getAllRepoExercises() : [];
    const targetGroup = adding ? "" : String(ex.muscleGroup || "").trim().toLowerCase();
    if (searchInput) searchInput.value = "";

    const renderList = (query) => {
      const q = String(query || "").trim().toLowerCase();
      let filtered = allRepo.filter((item) => item && item.name && (adding || item.name.toLowerCase() !== ex.name.toLowerCase()));
      if (q) {
        filtered = filtered.filter(
          (item) => item.name.toLowerCase().includes(q) || String(item.group || "").toLowerCase().includes(q)
        );
        if (hintEl) hintEl.textContent = `Showing ${filtered.length} matching exercises across full library`;
      } else if (targetGroup) {
        const sameGroup = filtered.filter((item) => String(item.group || "").toLowerCase().includes(targetGroup) || targetGroup.includes(String(item.group || "").toLowerCase()));
        filtered = sameGroup.length > 0 ? sameGroup : filtered;
        if (hintEl) hintEl.textContent = `Filtered to ${ex.muscleGroup} (search above for any exercise)`;
      } else if (hintEl) {
        hintEl.textContent = mode === "pair" ? "Add to a superset with " + ex.name :
          adding ? "Choose an exercise for this workout only" : "Choose a replacement for this workout only";
      }

      listEl.innerHTML = "";
      if (!filtered.length) listEl.textContent = "No matching exercises.";
      filtered.forEach((item) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "swap-ex-item";
        btn.innerHTML = `<strong>${escapeXml(item.name)}</strong><small>${escapeXml(item.group || "")}</small>`;
        btn.addEventListener("click", () => {
          if (adding) {
            const added = {
              id: makeId(), name: item.name, muscleGroup: item.group || "",
              unilateral: false, collapsed: false,
              sets: [{ setNumber: 1, weightGoal: "", repGoal: "", weightDone: "", repsDone: "",
                repsLeft: "", repsRight: "", skipped: false, done: false, note: "", noteOpen: false }]
            };
            liveExercises.push(added);
            if (mode === "pair") linkExercises(liveExercises, ex, added);
            liveActiveIndex = mode === "pair" ? exIndex : liveExercises.length - 1;
            persistLiveWorkout({ structureChanged: true });
            closeModal(dialog);
            renderLiveExerciseList();
            el.liveContent.scrollTop = 0;
            showToast("Added " + item.name);
            return;
          }
          ex.name = item.name;
          if (item.group) ex.muscleGroup = item.group;
          // Reset uncompleted sets for this slot and preserve already-completed sets
          ex.sets = (ex.sets || []).map((s) =>
            s.done
              ? s
              : {
                  ...s,
                  weightDone: "",
                  repsDone: "",
                  repsLeft: "",
                  repsRight: "",
                  skipped: false,
                  done: false,
                  rir: null,
                }
          );
          persistLiveWorkout();
          closeModal(dialog);
          renderLiveExerciseList();
          showToast(`Swapped to ${item.name} (this session only)`);
        });
        listEl.appendChild(btn);
      });
    };

    renderList("");
    if (searchInput) {
      searchInput.oninput = () => renderList(searchInput.value);
    }
    openModal(dialog);
  }

  function linkExercises(exercises, first, second) {
    const id = first.supersetId || second.supersetId || makeId().slice(0, 32);
    const groups = [first.supersetId, second.supersetId].filter(Boolean);
    for (const exercise of exercises) {
      if (exercise === first || exercise === second || groups.includes(exercise.supersetId)) {
        exercise.supersetId = id;
        if (exercises === liveExercises) exercise.collapsed = false;
      }
    }
  }

  function livePages() {
    const pages = [];
    const groups = new Map();
    liveExercises.forEach(({ supersetId }, index) => {
      if (supersetId && groups.has(supersetId)) {
        groups.get(supersetId).push(index);
      } else {
        const page = [index];
        pages.push(page);
        if (supersetId) groups.set(supersetId, page);
      }
    });
    return pages;
  }

  function openSupersetPickerModal(exIndex, template = false) {
    const dialog = document.getElementById("supersetPickerDialog");
    const listEl = document.getElementById("supersetPickerList");
    const exercises = template ? draftExercises : liveExercises;
    const ex = exercises[exIndex];
    if (!dialog || !listEl || !ex) return;

    listEl.innerHTML = "";
    document.getElementById("supersetPickerSub").textContent =
      `Pair ${ex.name} with another exercise in ${template ? "this split day" : "this workout"}.`;
    const finish = () => {
      closeModal(dialog);
      if (template) {
        renderSplitExerciseList();
      } else {
        liveActiveIndex = exIndex;
        persistLiveWorkout({ structureChanged: true });
        renderLiveExerciseList();
        el.liveContent.scrollTop = 0;
      }
    };
    if (!template) {
      const add = document.createElement("button");
      add.type = "button";
      add.className = "btn btn-ghost";
      add.textContent = "+ Add Exercise to Superset";
      add.addEventListener("click", () => {
        closeModal(dialog);
        openLiveExercisePicker(exIndex, "pair");
      });
      listEl.appendChild(add);
    }
    if (ex.supersetId) {
      const unlinkBtn = document.createElement("button");
      unlinkBtn.type = "button";
      unlinkBtn.className = "swap-ex-item";
      unlinkBtn.innerHTML = `<strong style="color:#fda4af;">Unlink "${escapeXml(ex.name)}" from Superset</strong><small>Remove pairing</small>`;
      unlinkBtn.addEventListener("click", () => {
        delete ex.supersetId;
        clearOrphanSupersets(exercises);
        finish();
        showToast("Superset unlinked");
      });
      listEl.appendChild(unlinkBtn);
    }

    exercises.forEach((other, oIdx) => {
      if (oIdx === exIndex) return;
      const isPaired = Boolean(ex.supersetId && other.supersetId === ex.supersetId);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "swap-ex-item";
      btn.disabled = isPaired;
      btn.innerHTML = `<strong>${escapeXml(other.name)}</strong><small>${isPaired ? "Linked ✓" : escapeXml(other.muscleGroup || `Exercise #${oIdx + 1}`)}</small>`;
      btn.addEventListener("click", () => {
        linkExercises(exercises, ex, other);
        finish();
        showToast(`Linked ${ex.name} + ${other.name} as Superset`);
      });
      listEl.appendChild(btn);
    });

    if (exercises.length <= 1) {
      const empty = document.createElement("p");
      empty.className = "calendar-stats";
      empty.textContent = "Add at least 2 exercises to this workout to create a superset.";
      listEl.appendChild(empty);
    }

    openModal(dialog);
  }

  function computeWarmupRampSets(targetWeight, unit) {
    const w = Number(targetWeight) || 0;
    const step = unit === "lb" ? 5 : 2.5;
    const emptyBar = unit === "lb" ? 45 : 20;
    const roundToStep = (val) => Math.round(val / step) * step;
    const clampBar = (val) => (w >= emptyBar ? Math.max(emptyBar, roundToStep(val)) : Math.max(0, roundToStep(val)));
    return [
      { pct: 50, weight: clampBar(w * 0.5), reps: 8 },
      { pct: 70, weight: clampBar(w * 0.7), reps: 5 },
      { pct: 85, weight: clampBar(w * 0.85), reps: 3 },
    ];
  }

  function openWarmupGeneratorModal(exIndex, prevSets) {
    const dialog = document.getElementById("warmupCalcDialog");
    const form = document.getElementById("warmupCalcForm");
    const input = document.getElementById("warmupTargetWeightInput");
    const label = document.getElementById("warmupTargetWeightLabel");
    const preview = document.getElementById("warmupPreviewList");
    const ex = liveExercises[exIndex];
    if (!dialog || !form || !input || !ex) return;

    const firstWork = (ex.sets || []).find((s) => !isWarmupSet(s));
    const detected =
      (firstWork && Number(firstWork.weightDone) > 0 && Number(firstWork.weightDone)) ||
      (firstWork && Number(firstWork.weightGoal) > 0 && Number(firstWork.weightGoal)) ||
      (prevSets && prevSets[0] && Number(prevSets[0].weightDone) > 0 && Number(prevSets[0].weightDone)) ||
      (state.unit === "lb" ? 135 : 60);

    if (label) label.textContent = `Target Working Weight (${state.unit})`;
    input.value = String(detected);

    const updatePreview = () => {
      const ramp = computeWarmupRampSets(input.value, state.unit);
      if (preview) {
        preview.innerHTML = ramp
          .map(
            (r, i) =>
              `<div class="warmup-preview-row"><span><strong>W${i + 1}</strong> (${r.pct}%)</span><strong>${r.weight} ${state.unit} × ${r.reps} reps</strong></div>`
          )
          .join("");
      }
    };
    updatePreview();
    input.oninput = updatePreview;

    form.onsubmit = (e) => {
      e.preventDefault();
      const ramp = computeWarmupRampSets(input.value, state.unit);
      const newWarmups = ramp.map((r) => ({
        id: makeId(),
        weightGoal: r.weight,
        repGoal: r.reps,
        weightDone: "",
        repsDone: "",
        repsLeft: "",
        repsRight: "",
        done: false,
        skipped: false,
        setType: "warmup",
        isWarmup: true,
        rir: null,
        note: "",
      }));
      ex.sets = [...newWarmups, ...(ex.sets || [])];
      persistLiveWorkout();
      closeModal(dialog);
      renderLiveExerciseList();
      showToast(`Added ${newWarmups.length} warm-up sets (tagged W)`);
    };

    openModal(dialog);
  }

  function renderLiveExerciseList() {
    const listEl = el.liveExerciseList;
    listEl.classList.remove("is-slide-next", "is-slide-prev");
    if (liveSlideDirection === "next" || liveSlideDirection === "prev") {
      void listEl.offsetWidth; // Force reflow to restart directional slide animation
      listEl.classList.add(liveSlideDirection === "next" ? "is-slide-next" : "is-slide-prev");
      liveSlideDirection = null;
    }

    listEl.innerHTML = "";
    if (liveExercises.length === 0) {
      if (el.liveExerciseNav) el.liveExerciseNav.hidden = true;
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = `No exercises configured for "${liveDayObj ? liveDayObj.name : "this day"}". Add an exercise below to get started.`;
      listEl.appendChild(empty);
      return;
    }

    liveActiveIndex = Math.max(0, Math.min(liveExercises.length - 1, liveActiveIndex));
    const pages = livePages();
    const page = pages.findIndex(indices => indices.includes(liveActiveIndex));
    for (const index of pages[page]) renderLiveExerciseCard(listEl, index);
    if (el.liveExerciseNav) {
      el.liveExerciseNav.hidden = false;
      el.liveExProgress.textContent = `${page + 1} / ${pages.length}`;
      el.livePrevExBtn.disabled = page === 0;
      el.liveNextExBtn.disabled = page === pages.length - 1;
    }
  }

  function renderLiveExerciseCard(listEl, exIndex) {
    const ex = liveExercises[exIndex];
    const exStatus = getLiveExerciseStatus(ex);

    if (ex.muscleGroup) {
      const gHead = document.createElement("div");
      gHead.className = "live-muscle-heading";
      const gPill = document.createElement("span");
      gPill.className = "live-muscle-pill";
      gPill.textContent = ex.muscleGroup;
      gHead.appendChild(gPill);
      listEl.appendChild(gHead);
    }

    const supersetPeers = ex.supersetId
      ? liveExercises
          .map((item, i) => ({ item, i }))
          .filter(({ item, i }) => i !== exIndex && item.supersetId === ex.supersetId)
      : [];

    const card = document.createElement("div");
    card.dataset.exerciseIndex = exIndex;
    card.className =
      "live-ex-card" +
      (exStatus.allCompleted ? " is-completed" : "") +
      (exStatus.partialWithSkip ? " is-partial" : "") +
      (ex.collapsed ? " is-collapsed" : "") +
      (ex.supersetId ? " is-superset" : "");

    const head = document.createElement("div");
    head.className = "live-ex-head";

    const headLeft = document.createElement("div");
    headLeft.className = "live-ex-head-left";
    const title = document.createElement("h3");
    title.className = "live-ex-title";
    title.textContent = ex.name;

    if (ex.supersetId) {
      const ssPill = document.createElement("span");
      ssPill.className = "superset-pill-badge";
      ssPill.textContent = "SUPERSET";
      headLeft.appendChild(ssPill);
    }

    const liveUniBtn = document.createElement("button");
    liveUniBtn.type = "button";
    liveUniBtn.className = "ex-unilateral-btn live-unilateral-btn" + (ex.unilateral ? " is-active" : "");
    liveUniBtn.setAttribute("aria-pressed", String(Boolean(ex.unilateral)));
    liveUniBtn.setAttribute("aria-label", `Toggle unilateral L/R reps for ${ex.name}`);
    liveUniBtn.title = ex.unilateral ? "Unilateral (L/R reps on)" : "Switch to unilateral L/R reps";
    liveUniBtn.textContent = "L/R";
    liveUniBtn.addEventListener("click", () => {
      ex.unilateral = !ex.unilateral;
      if (ex.unilateral) {
        ex.sets.forEach((s) => {
          if ((s.repsLeft === "" || s.repsLeft == null) && s.repsDone !== "" && s.repsDone != null) {
            s.repsLeft = s.repsDone;
          }
          if ((s.repsRight === "" || s.repsRight == null) && s.repsDone !== "" && s.repsDone != null) {
            s.repsRight = s.repsDone;
          }
        });
      }
      renderLiveExerciseList();
    });

    headLeft.append(title, createExerciseInfoButton(() => ex.name), liveUniBtn);

    if (exStatus.allCompleted) {
      const completeBadge = document.createElement("span");
      completeBadge.className = "live-ex-complete-badge";
      completeBadge.textContent = "✓ Completed";
      headLeft.appendChild(completeBadge);
    } else if (exStatus.partialWithSkip) {
      const parts = [];
      if (exStatus.doneCount > 0) {
        parts.push(`${exStatus.doneCount} done`);
      }
      parts.push(`${exStatus.skippedCount} skipped`);
      const partialBadge = document.createElement("span");
      partialBadge.className = "live-ex-complete-badge" + (exStatus.doneCount > 0 ? " is-partial" : " is-skipped");
      partialBadge.textContent = parts.join(" · ");
      headLeft.appendChild(partialBadge);
    }

    const collapseBtn = document.createElement("button");
    collapseBtn.type = "button";
    collapseBtn.className = "live-ex-collapse-btn";
    collapseBtn.setAttribute("aria-expanded", String(!ex.collapsed));
    collapseBtn.setAttribute("aria-label", ex.collapsed ? `Expand ${ex.name}` : `Collapse ${ex.name}`);
    collapseBtn.title = ex.collapsed ? "Expand exercise" : "Collapse exercise";
    collapseBtn.appendChild(createChevronIcon());
    collapseBtn.addEventListener("click", () => {
      ex.collapsed = !ex.collapsed;
      card.classList.toggle("is-collapsed", ex.collapsed);
      collapseBtn.setAttribute("aria-expanded", String(!ex.collapsed));
      collapseBtn.setAttribute("aria-label", ex.collapsed ? `Expand ${ex.name}` : `Collapse ${ex.name}`);
      collapseBtn.title = ex.collapsed ? "Expand exercise" : "Collapse exercise";
    });

    head.append(headLeft, collapseBtn);

    const body = document.createElement("div");
    body.className = "live-ex-body";
    const bodyInner = document.createElement("div");
    bodyInner.className = "live-ex-body-inner";

    const prevSessionSets = getPreviousSessionSetsForExercise(ex.name, liveISO);
    const historicalBests = getHistoricalExerciseBests(ex.name, liveISO);

    const exTools = document.createElement("div");
    exTools.className = "live-ex-tools";

    const swapBtn = document.createElement("button");
    swapBtn.type = "button";
    swapBtn.className = "live-ex-tool-btn";
    swapBtn.textContent = "⇄ Swap";
    swapBtn.title = "Swap exercise for this session only";
    swapBtn.addEventListener("click", () => openLiveExercisePicker(exIndex));

    const ssBtn = document.createElement("button");
    ssBtn.type = "button";
    ssBtn.className = "live-ex-tool-btn" + (ex.supersetId ? " is-active" : "");
    ssBtn.textContent = ex.supersetId ? "⛓ Superset Linked" : "⛓ Link Superset";
    ssBtn.title = "Pair with another exercise as a Superset";
    ssBtn.addEventListener("click", () => openSupersetPickerModal(exIndex));

    const warmupBtn = document.createElement("button");
    warmupBtn.type = "button";
    warmupBtn.className = "live-ex-tool-btn";
    warmupBtn.textContent = "🔥 Warm-up";
    warmupBtn.title = "Auto-generate ramp-up sets tagged W";
    warmupBtn.addEventListener("click", () => openWarmupGeneratorModal(exIndex, prevSessionSets));

    exTools.append(swapBtn, ssBtn, warmupBtn);

    if (supersetPeers.length > 0) {
      supersetPeers.forEach(({ item, i }) => {
        const jumpBtn = document.createElement("button");
        jumpBtn.type = "button";
        jumpBtn.className = "superset-jump-btn";
        jumpBtn.textContent = `→ Paired with ${item.name}`;
        jumpBtn.addEventListener("click", () => {
          const peer = listEl.querySelector(`[data-exercise-index="${i}"]`);
          if (!peer) return;
          liveExercises[i].collapsed = false;
          peer.classList.remove("is-collapsed");
          peer.scrollIntoView({ block: "start" });
        });
        exTools.appendChild(jumpBtn);
      });
    }

    bodyInner.appendChild(exTools);

    const lastText = getLastLoggedExerciseSummary(ex.name, liveISO);
    if (lastText) {
      const hint = document.createElement("p");
      hint.className = "live-ex-prev-hint";
      hint.textContent = lastText;
      bodyInner.appendChild(hint);
    }

    let workingIdxCounter = 0;
    ex.sets.forEach((set, idx) => {
      const setType = set.setType || (set.isWarmup ? "warmup" : "normal");
      set.setType = setType;
      set.isWarmup = setType === "warmup";
      const isWarmup = setType === "warmup";
      const prevMatch = !isWarmup ? prevSessionSets[workingIdxCounter] || null : null;
      if (!isWarmup) workingIdxCounter++;

      const prResult = detectSetPR(ex, set, historicalBests);

      const row = document.createElement("div");
      row.className =
        "live-set-row" +
        (set.done && !set.skipped ? " is-done" : "") +
        (set.skipped ? " is-skipped" : "") +
        (isWarmup ? " is-warmup-set" : "");

      const metrics = document.createElement("div");
      metrics.className = "live-set-metrics";

      const badge = document.createElement("button");
      badge.type = "button";
      badge.className =
        "set-badge is-type-btn" +
        (setType === "warmup"
          ? " type-warmup"
          : setType === "drop"
          ? " type-drop"
          : setType === "failure"
          ? " type-failure"
          : "");
      badge.textContent =
        setType === "warmup" ? "W" : setType === "drop" ? "D" : setType === "failure" ? "F" : `#${idx + 1}`;
      badge.title = "Tap to cycle Set Type: Normal → Warm-up (W) → Drop (D) → Failure (F)";
      badge.setAttribute("aria-label", `Set ${idx + 1} type: ${setType}. Tap to cycle.`);
      badge.addEventListener("click", () => {
        if (set.done && !set.skipped) {
          showToast("Unlock set first to change set type.");
          return;
        }
        const cycle = ["normal", "warmup", "drop", "failure"];
        const next = cycle[(cycle.indexOf(setType) + 1) % cycle.length];
        set.setType = next;
        set.isWarmup = next === "warmup";
        persistLiveWorkout();
        renderLiveExerciseList();
      });

      const wg = set.weightGoal !== "" && set.weightGoal != null ? `${set.weightGoal} ${state.unit}` : "BW";
      const rg = repGoalLabel(set, ex.unilateral);
      const goalText = `${wg} × ${rg}`;

      const isSetLocked = Boolean(set.done && !set.skipped);

      // Feature 1: Previous Session Ghost Pill (compact inline tap-to-fill, shown only when data exists)
      const hasGhost = Boolean(prevMatch && (prevMatch.weightDone !== "" || prevMatch.repsDone !== ""));
      let prevText = "";
      let ghostBtn = null;
      if (hasGhost) {
        const gw = prevMatch.weightDone !== "" && prevMatch.weightDone != null ? `${prevMatch.weightDone} ${state.unit}` : "BW";
        const gr = prevMatch.repsDone !== "" && prevMatch.repsDone != null ? prevMatch.repsDone : "—";
        prevText = `${gw} × ${gr}`;
        ghostBtn = document.createElement("button");
        ghostBtn.type = "button";
        ghostBtn.className = "live-ghost-pill";
        ghostBtn.innerHTML = `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg><span></span>`;
        ghostBtn.querySelector("span").textContent = prevText;
        ghostBtn.title = `Previous workout: ${prevText} — tap to fill`;
        ghostBtn.setAttribute("aria-label", `Copy previous workout values ${prevText} into set ${idx + 1}`);
        ghostBtn.disabled = Boolean(set.skipped || isSetLocked);
        ghostBtn.addEventListener("click", () => {
          if (set.skipped || isSetLocked) return;
          if (prevMatch.weightDone !== "" && prevMatch.weightDone != null) set.weightDone = Number(prevMatch.weightDone);
          if (ex.unilateral) {
            if (prevMatch.repsLeft !== "" && prevMatch.repsLeft != null) set.repsLeft = Number(prevMatch.repsLeft);
            else if (prevMatch.repsDone !== "" && prevMatch.repsDone != null) set.repsLeft = Number(prevMatch.repsDone);
            if (prevMatch.repsRight !== "" && prevMatch.repsRight != null) set.repsRight = Number(prevMatch.repsRight);
            else if (prevMatch.repsDone !== "" && prevMatch.repsDone != null) set.repsRight = Number(prevMatch.repsDone);
            set.repsDone = prevMatch.repsDone;
          } else if (prevMatch.repsDone !== "" && prevMatch.repsDone != null) {
            set.repsDone = Number(prevMatch.repsDone);
          }
          persistLiveWorkout();
          renderLiveExerciseList();
        });
      }

      // Feature 2: Compact inline RIR button + expandable 5-option pill picker (0, 1, 2, 3+)
      const rirOptions = [
        { v: null, short: "—", lbl: "RIR" },
        { v: 0, short: "0", lbl: "RIR 0" },
        { v: 1, short: "1", lbl: "RIR 1" },
        { v: 2, short: "2", lbl: "RIR 2" },
        { v: 3, short: "3+", lbl: "RIR 3+" },
      ];
      const rirPickerId = `liveSetRir_${exIndex}_${idx}`;
      const rirBtn = document.createElement("button");
      rirBtn.type = "button";
      rirBtn.disabled = Boolean(set.skipped || isSetLocked);
      rirBtn.setAttribute("aria-controls", rirPickerId);
      rirBtn.setAttribute("aria-label", `${ex.name} set ${idx + 1} RIR`);
      rirBtn.title = "Reps in Reserve (optional)";

      const rirPicker = document.createElement("div");
      rirPicker.id = rirPickerId;
      rirPicker.className = "live-rir-picker";
      rirPicker.setAttribute("role", "group");
      rirPicker.setAttribute("aria-label", `Choose RIR for ${ex.name} set ${idx + 1}`);
      rirPicker.hidden = !set.rirOpen || Boolean(set.skipped || isSetLocked);

      const rirPickerLabel = document.createElement("span");
      rirPickerLabel.className = "live-rir-picker-label";
      rirPickerLabel.textContent = "RIR";
      rirPicker.appendChild(rirPickerLabel);

      const rirOptionBtns = [];
      const syncRirUI = () => {
        const currentRir = set.rir === 0 || set.rir === 1 || set.rir === 2 || set.rir === 3 ? set.rir : null;
        const activeOpt = rirOptions.find((o) => o.v === currentRir) || rirOptions[0];
        const isOpen = Boolean(set.rirOpen && !set.skipped && !isSetLocked);
        rirBtn.className =
          "live-rir-btn" + (currentRir !== null ? " has-value" : "") + (isOpen ? " is-open" : "");
        rirBtn.setAttribute("aria-expanded", String(isOpen));
        rirBtn.innerHTML = `<span>${activeOpt.lbl}</span><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;
        rirPicker.hidden = !isOpen;
        rirOptionBtns.forEach(({ btn, val }) => {
          const selected = val === currentRir;
          btn.classList.toggle("is-active", selected);
          btn.setAttribute("aria-pressed", String(selected));
        });
      };

      rirOptions.forEach((o) => {
        const optBtn = document.createElement("button");
        optBtn.type = "button";
        optBtn.className = "live-rir-opt";
        optBtn.textContent = o.short;
        optBtn.setAttribute("aria-label", o.v === null ? "Clear RIR" : `Set ${o.lbl}`);
        optBtn.addEventListener("click", () => {
          if (set.skipped || isSetLocked) return;
          set.rir = o.v;
          set.rirOpen = false;
          syncRirUI();
          persistLiveWorkout();
        });
        rirOptionBtns.push({ btn: optBtn, val: o.v });
        rirPicker.appendChild(optBtn);
      });
      syncRirUI();

      const weightWrap = document.createElement("div");
      weightWrap.className = "live-weight-wrap";
      const wDone = document.createElement("input");
      wDone.type = "number";
      wDone.inputMode = "decimal";
      wDone.className = "input live-num-input";
      wDone.min = "0";
      wDone.step = "0.5";
      wDone.placeholder = set.weightGoal !== "" && set.weightGoal != null ? String(set.weightGoal) : "0";
      wDone.value = set.weightDone === "" || set.weightDone == null ? "" : String(set.weightDone);
      wDone.disabled = Boolean(set.skipped || isSetLocked);
      wDone.setAttribute("aria-label", `${ex.name} set ${idx + 1} actual weight`);
      wDone.addEventListener("input", () => {
        set.weightDone = wDone.value === "" ? "" : Number(wDone.value);
        persistLiveWorkout();
      });
      const unitSuffix = document.createElement("span");
      unitSuffix.className = "live-unit-suffix";
      unitSuffix.setAttribute("aria-hidden", "true");
      unitSuffix.textContent = state.unit;
      weightWrap.append(wDone, unitSuffix);

      const syncLrRepsDone = () => {
        const hasL = set.repsLeft !== "" && set.repsLeft != null;
        const hasR = set.repsRight !== "" && set.repsRight != null;
        if (hasL && hasR) set.repsDone = Math.min(Number(set.repsLeft), Number(set.repsRight));
        else if (hasL) set.repsDone = Number(set.repsLeft);
        else if (hasR) set.repsDone = Number(set.repsRight);
        else set.repsDone = "";
      };

      const doneBtn = document.createElement("button");
      doneBtn.type = "button";
      doneBtn.className = "set-done-btn" + (isSetLocked ? " is-active" : "");
      if (isSetLocked) {
        doneBtn.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg><span class="set-done-label">Done</span>`;
        doneBtn.title = "Set is locked — tap to unlock and edit";
      } else {
        doneBtn.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg><span class="set-done-label">Done</span>`;
        doneBtn.title = "Mark set done and lock inputs";
      }
      doneBtn.disabled = Boolean(set.skipped);
      doneBtn.setAttribute(
        "aria-label",
        isSetLocked ? `Unlock ${ex.name} set ${idx + 1}` : `Mark ${ex.name} set ${idx + 1} done`
      );
      doneBtn.addEventListener("click", () => {
        set.done = !set.done;
        if (set.done) {
          if (set.weightDone === "" || set.weightDone == null) set.weightDone = set.weightGoal;
          if (ex.unilateral) {
            if (set.repsLeft === "" || set.repsLeft == null) set.repsLeft = set.repGoal;
            if (set.repsRight === "" || set.repsRight == null) set.repsRight = set.repGoalRight ?? set.repGoal;
            syncLrRepsDone();
          } else if (set.repsDone === "" || set.repsDone == null) {
            set.repsDone = set.repGoal;
          }
          if (state.restTimerEnabled) startRestTimer(true);
        }
        const wasCollapsed = Boolean(ex.collapsed);
        const nowComplete = isLiveExerciseComplete(ex);
        if (nowComplete) ex.collapsed = true;
        persistLiveWorkout();
        renderLiveExerciseList();
        if (nowComplete && !wasCollapsed) {
          const renderedCard = el.liveExerciseList.querySelector(`[data-exercise-index="${exIndex}"]`);
          if (renderedCard) {
            renderedCard.classList.remove("is-collapsed");
            requestAnimationFrame(() => {
              requestAnimationFrame(() => renderedCard.classList.add("is-collapsed"));
            });
          }
        }
      });

      if (ex.unilateral) {
        const lrWrap = document.createElement("div");
        lrWrap.className = "live-lr-wrap";

        const makeSideInput = (side, prop) => {
          const field = document.createElement("label");
          field.className = "live-lr-field";
          const tag = document.createElement("span");
          tag.className = "live-lr-tag";
          tag.textContent = side;
          const inp = document.createElement("input");
          inp.type = "number";
          inp.inputMode = "numeric";
          inp.className = "input live-num-input live-lr-input";
          inp.min = "0";
          inp.max = "300";
          const target = side === "R" ? set.repGoalRight ?? set.repGoal : set.repGoal;
            inp.placeholder = String(target || 0);
          inp.value = set[prop] === "" || set[prop] == null ? "" : String(set[prop]);
          inp.disabled = Boolean(set.skipped || isSetLocked);
          inp.setAttribute("aria-label", `${ex.name} set ${idx + 1} ${side === "L" ? "left" : "right"} reps`);
          inp.addEventListener("input", () => {
            set[prop] = inp.value === "" ? "" : Number(inp.value);
            syncLrRepsDone();
            persistLiveWorkout();
          });
          const sideSuffix = document.createElement("span");
          sideSuffix.className = "live-unit-suffix live-unit-suffix-lr";
          sideSuffix.setAttribute("aria-hidden", "true");
          sideSuffix.textContent = "reps";
          field.append(tag, inp, sideSuffix);
          return field;
        };

        lrWrap.append(makeSideInput("L", "repsLeft"), makeSideInput("R", "repsRight"));
        metrics.append(badge, weightWrap, lrWrap, doneBtn);
      } else {
        const repsWrap = document.createElement("div");
        repsWrap.className = "live-reps-wrap";
        const rDone = document.createElement("input");
        rDone.type = "number";
        rDone.inputMode = "numeric";
        rDone.className = "input live-num-input";
        rDone.min = "0";
        rDone.max = "300";
        rDone.placeholder = set.repGoal !== "" && set.repGoal != null ? String(set.repGoal) : "0";
        rDone.value = set.repsDone === "" || set.repsDone == null ? "" : String(set.repsDone);
        rDone.disabled = Boolean(set.skipped || isSetLocked);
        rDone.setAttribute("aria-label", `${ex.name} set ${idx + 1} actual reps`);
        rDone.addEventListener("input", () => {
          set.repsDone = rDone.value === "" ? "" : Number(rDone.value);
          persistLiveWorkout();
        });
        const repsSuffix = document.createElement("span");
        repsSuffix.className = "live-unit-suffix";
        repsSuffix.setAttribute("aria-hidden", "true");
        repsSuffix.textContent = "reps";
        repsWrap.append(rDone, repsSuffix);
        metrics.append(badge, weightWrap, repsWrap, doneBtn);
      }

      const subbar = document.createElement("div");
      subbar.className = "live-set-subbar";

      const meta = document.createElement("div");
      meta.className = "live-set-meta";
      if (ghostBtn) {
        meta.appendChild(ghostBtn);
      }
      if (!hasGhost || goalText !== prevText) {
        const goalHint = document.createElement("span");
        goalHint.className = "live-goal-hint";
        goalHint.textContent = isWarmup ? `Warm-up · ${goalText}` : goalText;
        goalHint.title = isWarmup ? `Warm-up set: ${goalText}` : `Planned target: ${goalText}`;
        meta.appendChild(goalHint);
      }
      if (prResult && prResult.isPR) {
        const prBadge = document.createElement("span");
        prBadge.className = "live-pr-badge";
        prBadge.textContent = `🏆 PR · ${prResult.type}`;
        meta.appendChild(prBadge);
      }

      const tools = document.createElement("div");
      tools.className = "live-set-tools";

      const noteInputId = `liveSetNote_${exIndex}_${idx}`;
      const noteInput = document.createElement("input");
      noteInput.id = noteInputId;
      noteInput.type = "text";
      noteInput.className = "input live-set-note-input";
      noteInput.placeholder = isSetLocked ? "Locked — unlock set to edit note" : "Optional note for this set...";
      noteInput.value = typeof set.note === "string" ? set.note : "";
      noteInput.disabled = isSetLocked;
      noteInput.hidden = !set.noteOpen;
      noteInput.setAttribute("aria-label", `${ex.name} set ${idx + 1} note`);

      const noteToggle = document.createElement("button");
      noteToggle.type = "button";
      const syncNoteToggle = () => {
        const hasNote = Boolean(set.note && set.note.trim());
        noteToggle.className =
          "live-note-toggle" + (hasNote ? " has-note" : "") + (set.noteOpen ? " is-open" : "");
        noteToggle.setAttribute("aria-expanded", String(Boolean(set.noteOpen)));
        noteToggle.title = hasNote ? set.note.trim() : "Add note for this set";
        noteToggle.innerHTML = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg><span>${set.noteOpen ? "Hide" : "Note"}</span>`;
      };
      noteToggle.setAttribute("aria-controls", noteInputId);
      syncNoteToggle();
      noteToggle.addEventListener("click", () => {
        set.noteOpen = !set.noteOpen;
        if (set.noteOpen && set.rirOpen) {
          set.rirOpen = false;
          syncRirUI();
        }
        noteInput.hidden = !set.noteOpen;
        syncNoteToggle();
        if (set.noteOpen) noteInput.focus();
      });
      rirBtn.addEventListener("click", () => {
        if (set.skipped || isSetLocked) return;
        set.rirOpen = !set.rirOpen;
        if (set.rirOpen && set.noteOpen) {
          set.noteOpen = false;
          noteInput.hidden = true;
          syncNoteToggle();
        }
        syncRirUI();
      });
      noteInput.addEventListener("input", () => {
        set.note = noteInput.value;
        syncNoteToggle();
        // Persist live note immediately so it shows under the exercise graph even before Finish Workout
        persistLiveWorkout();
      });

      const skipLabel = document.createElement("label");
      skipLabel.className = "skip-toggle" + (set.skipped ? " is-active" : "") + (isSetLocked ? " is-locked" : "");
      skipLabel.title = isSetLocked ? "Unlock set to skip" : set.skipped ? "Unskip this set" : "Skip this set";
      const skipCb = document.createElement("input");
      skipCb.type = "checkbox";
      skipCb.className = "visually-hidden";
      skipCb.checked = Boolean(set.skipped);
      skipCb.disabled = isSetLocked;
      skipCb.setAttribute("aria-label", `Skip ${ex.name} set ${idx + 1}`);
      skipCb.addEventListener("change", () => {
        set.skipped = skipCb.checked;
        if (set.skipped) {
          set.done = false;
          set.weightDone = "";
          set.repsDone = "";
          set.repsLeft = "";
          set.repsRight = "";
        }
        const wasCollapsed = Boolean(ex.collapsed);
        const nowComplete = isLiveExerciseComplete(ex);
        if (nowComplete) ex.collapsed = true;
        persistLiveWorkout();
        renderLiveExerciseList();
        if (nowComplete && !wasCollapsed) {
          const renderedCard = el.liveExerciseList.querySelector(`[data-exercise-index="${exIndex}"]`);
          if (renderedCard) {
            renderedCard.classList.remove("is-collapsed");
            requestAnimationFrame(() => {
              requestAnimationFrame(() => renderedCard.classList.add("is-collapsed"));
            });
          }
        }
      });
      const skipText = document.createElement("span");
      skipText.textContent = set.skipped ? "Skipped" : "Skip";
      skipLabel.append(skipCb, skipText);

      const delSetBtn = document.createElement("button");
      delSetBtn.type = "button";
      delSetBtn.className = "mini-btn danger live-del-set-btn";
      delSetBtn.disabled = ex.sets.length <= 1 || isSetLocked;
      delSetBtn.setAttribute("aria-label", `Hold to delete ${ex.name} set ${idx + 1}`);
      delSetBtn.title = isSetLocked
        ? "Unlock set to delete"
        : ex.sets.length <= 1
        ? "Keep at least 1 set"
        : "Hold to delete set";
      delSetBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>`;
      attachHoldToDelete(
        delSetBtn,
        () => {
          if (ex.sets.length <= 1) return;
          ex.sets.splice(idx, 1);
          ex.sets.forEach((s, i) => {
            s.setNumber = i + 1;
          });
          persistLiveWorkout();
          renderLiveExerciseList();
        },
        { label: "Hold", iconOnly: true, duration: 750 }
      );

      tools.append(rirBtn, noteToggle, skipLabel, delSetBtn);
      subbar.append(meta, tools);

      row.append(metrics, subbar, rirPicker, noteInput);
      bodyInner.appendChild(row);
    });

    const addSetBtn = document.createElement("button");
    addSetBtn.type = "button";
    addSetBtn.className = "live-add-set-btn is-hold-add";
    addSetBtn.textContent = "+ Add Set";
    addSetBtn.title = "Hold to add a new set";
    attachHoldToDelete(
      addSetBtn,
      () => {
        const prevSet = ex.sets.length > 0 ? ex.sets[ex.sets.length - 1] : null;
        const nextWeightGoal = prevSet
          ? (prevSet.weightDone !== "" && prevSet.weightDone != null ? prevSet.weightDone : prevSet.weightGoal)
          : "";
        const nextRepGoal = prevSet
          ? (prevSet.repsDone !== "" && prevSet.repsDone != null ? prevSet.repsDone : prevSet.repGoal)
          : "";
        ex.sets.push({
          setNumber: ex.sets.length + 1,
          weightGoal: nextWeightGoal,
          repGoal: nextRepGoal,
          ...rightGoal(prevSet),
          weightDone: prevSet && prevSet.weightDone !== "" && prevSet.weightDone != null ? prevSet.weightDone : "",
          repsDone: prevSet && prevSet.repsDone !== "" && prevSet.repsDone != null ? prevSet.repsDone : "",
          skipped: false,
          done: false,
          note: "",
          noteOpen: false,
        });
        ex.collapsed = false;
        persistLiveWorkout();
        renderLiveExerciseList();
      },
      { label: "Hold to add", iconOnly: false, duration: 650 }
    );

    bodyInner.appendChild(addSetBtn);
    body.appendChild(bodyInner);
    card.append(head, body);
    listEl.appendChild(card);
  }

  function serializeLiveExercises() {
    return liveExercises.map((ex) => {
      const outEx = {
        id: ex.id,
        name: ex.name,
        muscleGroup: typeof ex.muscleGroup === "string" ? ex.muscleGroup : "",
        unilateral: Boolean(ex.unilateral),
        sets: (ex.sets || []).map((s, idx) => {
          const stype = s.setType || (s.isWarmup ? "warmup" : "normal");
          const outSet = {
            setNumber: idx + 1,
            weightGoal: s.weightGoal,
            repGoal: s.repGoal,
            ...rightGoal(s),
            weightDone: s.weightDone,
            repsDone: s.repsDone,
            repsLeft: s.repsLeft === undefined || s.repsLeft === null ? "" : s.repsLeft,
            repsRight: s.repsRight === undefined || s.repsRight === null ? "" : s.repsRight,
            done: Boolean(s.done && !s.skipped),
            setType: stype,
            isWarmup: stype === "warmup",
            rir: s.rir === 0 || s.rir === 1 || s.rir === 2 || s.rir === 3 ? s.rir : null,
            skipped: Boolean(s.skipped),
            note: typeof s.note === "string" ? s.note.trim() : "",
          };
          return outSet;
        }),
      };
      if (typeof ex.supersetId === "string" && ex.supersetId) {
        outEx.supersetId = ex.supersetId;
      }
      return outEx;
    });
  }

  function isLiveSetLogged(s) {
    if (!s || s.skipped) return false;
    return (
      s.done === true ||
      (s.weightDone !== "" && s.weightDone != null) ||
      (s.repsDone !== "" && s.repsDone != null) ||
      (s.repsLeft !== "" && s.repsLeft != null) ||
      (s.repsRight !== "" && s.repsRight != null)
    );
  }

  function persistLiveWorkout({ markCompleted = false, structureChanged = false } = {}) {
    if (!liveISO) return false;
    const existing = state.entries[liveISO] || {};
    const durationSeconds = Math.max(
      existing.workoutLog && Number.isFinite(existing.workoutLog.durationSeconds)
        ? existing.workoutLog.durationSeconds
        : 0,
      Math.floor((Date.now() - liveStartTimestamp) / 1000)
    );
    const serializedExercises = serializeLiveExercises();
    const hasAnyLogData = serializedExercises.some((ex) =>
      ex.sets.some((s) => s.skipped || isLiveSetLogged(s) || (s.note && s.note !== ""))
    );
    const hasDoneSet = serializedExercises.some((ex) => ex.sets.some((s) => isLiveSetLogged(s)));

    if (!hasAnyLogData && !structureChanged) return false;

    state.entries[liveISO] = {
      started: true,
      completed: Boolean(existing.completed) || (markCompleted && hasDoneSet),
      note: existing.note || "",
      override: liveOverrideObj !== null ? liveOverrideObj : (existing.override || null),
      swappedWith: existing.swappedWith || null,
      workoutLog: {
        date: liveISO,
        dayName: liveDayObj ? liveDayObj.name : "Workout",
        durationSeconds,
        exercises: serializedExercises,
      },
    };
    saveLiveLocalBackup(liveISO, state.entries[liveISO]);
    saveState();
    renderSetsDistribution();
    return true;
  }

  function finishLiveWorkout() {
    if (!liveISO) return;
    const saved = persistLiveWorkout({ markCompleted: true });
    void flushPendingSave();
    closeLiveWorkout({ saveIfDirty: false });
    renderCalendar();
    renderSetsDistribution();
    if (saved) {
      showToast("Workout finished & saved");
    }
  }

  function exportWorkoutHistory() {
    const loggedDates = Object.keys(state.entries)
      .filter((iso) => state.entries[iso] && state.entries[iso].workoutLog)
      .sort();

    const payload = {
      app: "P-lift",
      exportedAt: new Date().toISOString(),
      unit: state.unit,
      splitName: state.splitName,
      repeatMode: state.repeatMode,
      totalWorkouts: loggedDates.length,
      workouts: loggedDates.map((iso) => ({
        date: iso,
        dayName: state.entries[iso].workoutLog.dayName,
        durationSeconds: state.entries[iso].workoutLog.durationSeconds || 0,
        note: state.entries[iso].note || "",
        exercises: state.entries[iso].workoutLog.exercises || [],
      })),
      exerciseExpectations: state.exerciseExpectations || {},
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `p-lift-history-${todayISO}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Exported ${loggedDates.length} workout${loggedDates.length === 1 ? "" : "s"}`);
  }

  // --- Workout History ---
  function openHistoryDialog() {
    el.historyList.innerHTML = "";
    const loggedDates = Object.keys(state.entries)
      .filter((iso) => state.entries[iso] && state.entries[iso].workoutLog)
      .sort()
      .reverse();

    el.historyCountNote.textContent = `${loggedDates.length} saved workout${loggedDates.length === 1 ? "" : "s"}`;

    if (loggedDates.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No workouts logged yet. Click any day on the calendar to log your sets and weights.";
      el.historyList.appendChild(empty);
      openModal(el.historyDialog);
      return;
    }

    loggedDates.forEach((iso) => {
      const log = state.entries[iso].workoutLog;
      const card = document.createElement("div");
      card.className = "history-card";

      const head = document.createElement("div");
      head.className = "history-card-head";

      const dateText = document.createElement("span");
      dateText.className = "history-date";
      dateText.textContent = parseISODate(iso).toLocaleDateString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      });

      const dayTag = document.createElement("span");
      dayTag.className = "history-day-tag";
      dayTag.textContent = log.dayName || "Workout";

      head.append(dateText, dayTag);
      card.appendChild(head);

      (log.exercises || []).forEach((ex) => {
        const exWrap = document.createElement("div");
        exWrap.className = "history-ex";

        const exName = document.createElement("span");
        exName.className = "history-ex-name";
        exName.textContent = ex.name;

        const setsWrap = document.createElement("div");
        setsWrap.className = "history-sets";

        const exNotes = [];
        (ex.sets || []).forEach((s, idx) => {
          const chip = document.createElement("span");
          chip.className = "history-set-chip";
          if (s.skipped) {
            chip.classList.add("is-skipped");
            chip.textContent = `S${idx + 1}: Skipped`;
          } else if ((s.weightDone !== "" && s.weightDone != null) || (s.repsDone !== "" && s.repsDone != null) || (s.repsLeft !== "" && s.repsLeft != null) || (s.repsRight !== "" && s.repsRight != null)) {
            chip.classList.add("is-done");
            const w = s.weightDone !== "" && s.weightDone != null ? `${s.weightDone}${state.unit}` : "BW";
            const hasLR = (s.repsLeft !== "" && s.repsLeft != null) || (s.repsRight !== "" && s.repsRight != null);
            const r = hasLR
              ? `L:${s.repsLeft !== "" && s.repsLeft != null ? s.repsLeft : "—"} R:${s.repsRight !== "" && s.repsRight != null ? s.repsRight : "—"}`
              : (s.repsDone !== "" && s.repsDone != null ? s.repsDone : "—");
            chip.textContent = `S${idx + 1}: ${w} × ${r}`;
          } else {
            const wg = s.weightGoal !== "" && s.weightGoal != null ? `${s.weightGoal}${state.unit}` : "BW";
            chip.textContent = `S${idx + 1}: — (goal ${wg}×${s.repGoal || "—"})`;
          }
          setsWrap.appendChild(chip);
          if (typeof s.note === "string" && s.note.trim()) {
            exNotes.push({ label: `S${idx + 1}`, text: s.note.trim() });
          }
        });

        exWrap.append(exName, setsWrap);
        if (exNotes.length > 0) {
          const notesEl = document.createElement("div");
          notesEl.className = "history-set-notes";
          exNotes.forEach((n) => {
            const line = document.createElement("div");
            line.className = "history-set-note-line";
            const tag = document.createElement("span");
            tag.className = "repo-card-note-tag";
            tag.textContent = n.label;
            const txt = document.createElement("span");
            txt.textContent = n.text;
            line.append(tag, txt);
            notesEl.appendChild(line);
          });
          exWrap.appendChild(notesEl);
        }
        card.appendChild(exWrap);
      });

      el.historyList.appendChild(card);
    });

    openModal(el.historyDialog);
  }

  // --- Split Mutations ---
  function removeSplitDay(id) {
    if (state.split.length <= 1) return;
    state.split = state.split.filter((d) => d.id !== id);
    saveState();
    renderAll();
  }

  // --- Event Listeners ---
  // Settings Dialog Events
  el.tabSettingsBtn.addEventListener("click", openSettingsDialog);
  el.settingsHistoryBtn.addEventListener("click", () => {
    closeModal(el.settingsDialog);
    openHistoryDialog();
  });
  el.exportHistoryBtn.addEventListener("click", exportWorkoutHistory);
  el.exportHistoryModalBtn.addEventListener("click", exportWorkoutHistory);
  el.tabCaloriesBtn.addEventListener("click", () => setActiveTab("calories"));
  el.tabWeightBtn.addEventListener("click", () => setActiveTab("weight"));
  el.tabExercisesBtn.addEventListener("click", () => setActiveTab("exercises"));
  el.tabSplitBtn.addEventListener("click", () => setActiveTab("split"));
  el.tabCalendarBtn.addEventListener("click", () => setActiveTab("calendar"));
  if (el.tabSetsBtn) {
    el.tabSetsBtn.addEventListener("click", () => setActiveTab("sets"));
  }
  if (el.tabPlatesBtn) {
    el.tabPlatesBtn.addEventListener("click", () => setActiveTab("plates"));
  }
  if (el.tabAiCoachBtn) {
    el.tabAiCoachBtn.addEventListener("click", () => setActiveTab("ai"));
  }

  // --- Sets Distribution Analytics (9-Axis Balanced Radar, Timeframe, Breakdown & History) ---
  const SETS_RADAR_GROUPS = [
    { id: "Chest", label: "Chest", shortLabel: "Chest", color: "#4ADE80" },
    { id: "Back", label: "Back", shortLabel: "Back", color: "#60A5FA" },
    { id: "Shoulders", label: "Shoulders", shortLabel: "Shoulders", color: "#FB923C" },
    { id: "Biceps", label: "Biceps & Forearms", shortLabel: "Biceps", color: "#A855F7" },
    { id: "Triceps", label: "Triceps", shortLabel: "Triceps", color: "#E879F9" },
    { id: "Quads", label: "Quads", shortLabel: "Quads", color: "#F43F5E" },
    { id: "HamsGlutes", label: "Hamstrings & Glutes", shortLabel: "Hams/Glutes", color: "#EC4899" },
    { id: "Calves", label: "Calves", shortLabel: "Calves", color: "#FACC15" },
    { id: "Core", label: "Core", shortLabel: "Core", color: "#22D3EE" },
  ];

  const SETS_TIMEFRAME_DAYS = {
    "7d": 7,
    "1M": 30,
    "3M": 90,
    "6M": 180,
    "1Y": 365,
    All: Infinity,
  };

  ui.setsTimeframe = "1M";

  function mapRawGroupToRadarAxis(rawGroup) {
    const g = String(rawGroup || "").trim().toLowerCase();
    if (!g) return null;
    if (g === "chest" || g.includes("pec")) return "Chest";
    if (g === "back" || g === "neck" || g.includes("back") || g.includes("lat") || g.includes("trap")) return "Back";
    if (g === "shoulders" || g.includes("delt") || g.includes("shoulder")) return "Shoulders";
    if (g === "triceps" || g.includes("tricep")) return "Triceps";
    if (g === "biceps" || g === "forearms" || g === "arms" || g.includes("bicep") || g.includes("forearm")) return "Biceps";
    if (
      g === "calves" ||
      g === "calfs" ||
      g === "calf" ||
      g === "chins" ||
      g === "shins" ||
      g === "tibialis" ||
      g.includes("calf") ||
      g.includes("calv") ||
      g.includes("shin") ||
      g.includes("tibialis")
    ) {
      return "Calves";
    }
    if (
      g === "hamsglutes" ||
      g === "hamstrings" ||
      g === "hamstring" ||
      g === "glutes" ||
      g === "glute" ||
      g === "abductors" ||
      g.includes("hamstring") ||
      g.includes("glute") ||
      g.includes("abduct")
    ) {
      return "HamsGlutes";
    }
    if (
      g === "quads" ||
      g === "quad" ||
      g === "legs" ||
      g === "adductors" ||
      g === "hip flexors" ||
      g.includes("quad") ||
      g.includes("adduct") ||
      g.includes("hip") ||
      g.includes("thigh") ||
      g.includes("leg")
    ) {
      return "Quads";
    }
    if (g === "core" || g === "abs" || g.includes("oblique")) return "Core";
    return null;
  }

  // Feature 10: Deload / Fatigue Flag (2+ consecutive e1RM drops OR 18+ sets/wk for 3+ weeks)
  let fatigueDismissedKey = "";

  // Feature 11: Visual Plate Calculator
  const PLATES_INV_KEY = "plift_plates_inventory_v1";
  const PLATES_CATALOG = {
    kg: [
      { w: 25, color: "#ef4444", h: 112, thick: 22 },
      { w: 20, color: "#3b82f6", h: 108, thick: 20 },
      { w: 15, color: "#eab308", h: 96, thick: 18 },
      { w: 10, color: "#22c55e", h: 84, thick: 16 },
      { w: 5, color: "#e2e8f0", h: 68, thick: 14, darkText: true },
      { w: 2.5, color: "#a855f7", h: 56, thick: 13 },
      { w: 1.25, color: "#64748b", h: 46, thick: 12 },
    ],
    lb: [
      { w: 45, color: "#3b82f6", h: 112, thick: 22 },
      { w: 35, color: "#eab308", h: 98, thick: 19 },
      { w: 25, color: "#22c55e", h: 86, thick: 17 },
      { w: 10, color: "#e2e8f0", h: 68, thick: 14, darkText: true },
      { w: 5, color: "#a855f7", h: 56, thick: 13 },
      { w: 2.5, color: "#64748b", h: 46, thick: 12 },
    ],
  };

  ui.platesBarMode = "default"; // "default" | "15" | "10" | "custom"
  ui.platesBarWeight = null;
  ui.platesUnit = null;

  // Plate settings sync independently of the main workout document. Each
  // write merges only the changed fields for a single unit and plate size.
  let plateSession = null;
  const plateColorPattern = /^#[\da-f]{6}$/i;

  function cleanPlateSettings(raw) {
    const settings = { kg: {}, lb: {} };
    for (const unit of ["kg", "lb"]) {
      for (const { w } of PLATES_CATALOG[unit]) {
        const value = raw?.[unit]?.[w];
        const item = {};
        if (typeof value?.enabled === "boolean") item.enabled = value.enabled;
        if (typeof value?.color === "string" && plateColorPattern.test(value.color)) item.color = value.color;
        if (Object.keys(item).length) settings[unit][w] = item;
      }
    }
    return settings;
  }

  function readPlateCache(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
  }

  function cachePlates(session) {
    try {
      localStorage.setItem(session.key, JSON.stringify({
        settings: session.settings, legacy: session.legacy
      }));
    } catch { /* Firestore also maintains its own offline cache. */ }
  }

  function legacyPlateSettings(uid) {
    // The old inventory was device-wide. Only the first account can adopt it.
    const raw = { kg: {}, lb: {} };
    const inventory = readPlateCache(PLATES_INV_KEY);
    for (const unit of ["kg", "lb"]) {
      const colors = readPlateCache(`plift_plate_colors_v1:${uid}:${unit}`);
      for (const { w } of PLATES_CATALOG[unit]) {
        const item = { color: colors?.[w] };
        if (Array.isArray(inventory?.[unit])) item.enabled = inventory[unit].includes(w);
        raw[unit][w] = item;
      }
    }
    const clean = cleanPlateSettings(raw);
    return Object.keys(clean.kg).length || Object.keys(clean.lb).length ? clean : null;
  }

  function setPlateStatus(session, message) {
    if (session !== plateSession) return;
    const status = document.getElementById("plateSyncStatus");
    session.standardStatus = message;
    if (status) status.textContent = session.customError ? "Custom plate sync unavailable. Check Firestore rules." :
      session.customPending ? "Waiting to sync…" :
      session.customOffline && message === "Synced" ? "Offline copy" : message;
  }

  function stopPlateSync() {
    plateSession?.unsubscribe?.();
    plateSession?.unsubscribeCustom?.();
    plateSession = null;
    ui.platesBarMode = "default";
    ui.platesBarWeight = null;
  }

  async function migratePlateSettings(session) {
    if (!session.legacy || session.migrating) return;
    session.migrating = true;
    try {
      // A second device may have written since the first snapshot. Re-read
      // atomically and fill only fields that have never been configured.
      await runTransaction(db, async tx => {
        const remote = (await tx.get(session.ref)).data();
        if (session !== plateSession) return;
        const patch = {};
        for (const unit of ["kg", "lb"]) {
          for (const [size, values] of Object.entries(session.legacy[unit])) {
            for (const [field, value] of Object.entries(values)) {
              if (remote?.[unit]?.[size]?.[field] !== undefined) continue;
              patch[unit] ??= {};
              patch[unit][size] ??= {};
              patch[unit][size][field] = value;
            }
          }
        }
        if (Object.keys(patch).length) tx.set(session.ref, patch, { merge: true });
      });
      if (session !== plateSession) return;
      session.legacy = null;
      cachePlates(session);
      if (!session.writes.size && !session.offline) setPlateStatus(session, "Synced");
    } catch {
      setPlateStatus(session, "Could not sync previous plate settings. Reconnect or reload to retry.");
    } finally {
      session.migrating = false;
    }
  }

  function startPlateSync(uid) {
    const key = "plift_plates_v2:" + uid;
    const cached = readPlateCache(key);
    const legacy = cached ? cached.legacy : legacyPlateSettings(uid);
    const session = plateSession = {
      key, ref: doc(db, "users", uid, "preferences", "plates"),
      customRef: collection(db, "users", uid, "customPlates"),
      custom: { kg: {}, lb: {} },
      settings: cleanPlateSettings(cached?.settings ?? legacy),
      legacy: legacy ? cleanPlateSettings(legacy) : null,
      writes: new Set()
    };
    cachePlates(session);
    if (!cached && legacy && readPlateCache(key)) {
      try { localStorage.removeItem(PLATES_INV_KEY); } catch { /* Storage disabled. */ }
    }
    setPlateStatus(session, "Connecting…");
    session.unsubscribeCustom = onSnapshot(session.customRef, { includeMetadataChanges: true }, snapshot => {
      if (session !== plateSession) return;
      const custom = { kg: {}, lb: {} };
      for (const record of snapshot.docs) {
        const match = /^(kg|lb)_([1-9][0-9]{0,5})$/.exec(record.id);
        if (!match) continue;
        const unit = match[1], weight = Number(match[2]) / 1000;
        if (weight > 500 || PLATES_CATALOG[unit].some(p => p.w === weight)) continue;
        custom[unit][weight] = record.data();
      }
      const changed = JSON.stringify(custom) !== JSON.stringify(session.custom);
      session.custom = custom;
      session.customPending = snapshot.metadata.hasPendingWrites;
      session.customOffline = snapshot.metadata.fromCache;
      if (session.standardStatus) setPlateStatus(session, session.standardStatus);
      if (changed && state.activeTab === "plates") renderPlateCalculator();
    }, () => {
      if (session !== plateSession) return;
      session.customError = true;
      setPlateStatus(session, session.standardStatus || "Connecting…");
    });
    session.unsubscribe = onSnapshot(session.ref, { includeMetadataChanges: true }, snap => {
      if (session !== plateSession) return;
      const { fromCache, hasPendingWrites } = snap.metadata;
      session.offline = fromCache;
      if (!fromCache && !hasPendingWrites) void migratePlateSettings(session);
      setPlateStatus(session, hasPendingWrites ? "Waiting to sync…" : fromCache ? "Offline copy" :
        session.migrating ? "Syncing previous settings…" : "Synced");
      if (!snap.exists() && (fromCache || session.legacy)) return;
      const next = cleanPlateSettings(snap.data());
      if (JSON.stringify(next) === JSON.stringify(session.settings)) return;
      session.settings = next;
      cachePlates(session);
      if (state.activeTab === "plates") renderPlateCalculator();
    }, () => {
      setPlateStatus(session, "Cloud sync unavailable. Changes stay on this device.");
    });
  }

  function updateCustomPlate(unit, weight, fields) {
    const session = plateSession;
    if (!session || session.customError) return false;
    const ref = doc(session.customRef, unit + "_" + Math.round(weight * 1000));
    const task = fields ? setDoc(ref, fields, { merge: true }) : deleteDoc(ref);
    const write = task.catch(() => {
      if (session === plateSession) showToast("Could not save custom plate. Please retry.");
    }).finally(() => session.writes.delete(write));
    session.writes.add(write);
    return true;
  }

  function savePlateChanges(unit, changes) {
    const session = plateSession;
    if (!session) return;
    for (const [size, fields] of Object.entries(changes)) {
      if (session.custom[unit][size]) {
        updateCustomPlate(unit, Number(size), fields);
        delete changes[size];
        continue;
      }
      session.settings[unit][size] = { ...session.settings[unit][size], ...fields };
    }
    if (!Object.keys(changes).length) return;
    cachePlates(session);
    setPlateStatus(session, "Waiting to sync…");
    const write = setDoc(session.ref, { [unit]: changes }, { merge: true })
      .catch(() => setPlateStatus(session, "Could not sync plate settings. Check your connection and try again."))
      .finally(() => session.writes.delete(write));
    session.writes.add(write);
  }

  function applyPlateColor(plate, color) {
    if (typeof color !== "string" || !plateColorPattern.test(color)) return;
    plate.color = color;
    // Choose legible ink for the weight markings on both the rim and face.
    const [r, g, b] = color.slice(1).match(/../g).map(hex => {
      const c = parseInt(hex, 16) / 255;
      return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
    });
    plate.darkText = .2126 * r + .7152 * g + .0722 * b > .32;
  }

  function plateCatalogFor(unit) {
    const saved = plateSession?.settings[unit];
    const custom = Object.entries(plateSession?.custom[unit] || {}).map(([weight, item]) => {
      const w = Number(weight);
      const nearest = PLATES_CATALOG[unit].reduce((a,b) => Math.abs(a.w-w) <= Math.abs(b.w-w) ? a : b);
      return { ...nearest, w, custom: true, enabled: item.enabled !== false,
        count: item.count ?? null, color: item.color || "#a78bfa" };
    });
    return [...PLATES_CATALOG[unit], ...custom].sort((a,b) => b.w-a.w).map(original => {
      const plate = { ...original };
      applyPlateColor(plate, saved?.[plate.w]?.color ?? original.color);
      return plate;
    });
  }

  document.getElementById("resetPlateColors")?.addEventListener("click", () => {
    const unit = state.unit === "lb" ? "lb" : "kg";
    savePlateChanges(unit, Object.fromEntries(plateCatalogFor(unit).map(p => [p.w, { color: p.custom ? "#a78bfa" : PLATES_CATALOG[unit].find(base => base.w === p.w).color }])));
    renderPlateCalculator();
  });

  function loadEnabledPlates(unit, catalog = plateCatalogFor(unit)) {
    const settings = plateSession?.settings[unit];
    return new Set(catalog.filter(p => p.custom ? p.enabled : settings?.[p.w]?.enabled !== false).map(p => p.w));
  }

  let barbellView = null;
  let barbellRevision = 0;
  function closeBarbell() {
    barbellRevision++;
    barbellView?.dispose();
    barbellView = null;
  }

  async function showBarbell(stage, plates, barWeight, unit) {
    const revision = ++barbellRevision;
    const weights = plates.map(p => p.w + " " + unit).join(", ");
    stage.setAttribute("aria-label", barWeight + " " + unit + " bar, " +
      (weights ? weights + " on each side" : "no plates"));
    // Immediately show both sleeves, including when WebGL or the lazy module is unavailable.
    const fallback = document.createElement("div");
    fallback.className = "barbell-fallback";
    for (const side of ["left","right"]) {
      const sleeve = document.createElement("div");
      sleeve.className = "barbell-end " + side;
      for (const p of plates) {
        const disc = document.createElement("span");
        disc.style.backgroundColor = p.color;
        disc.style.height = (p.h / 1.12) + "%";
        disc.style.width = (p.thick * .92) + "%";
        sleeve.append(disc);
      }
      fallback.append(sleeve);
    }
    stage.querySelector(".barbell-fallback")?.remove();
    stage.prepend(fallback);
    try {
      if (!barbellView) {
        const { createBarbell } = await import("/player/barbell.js");
        if (revision !== barbellRevision) return;
        barbellView = createBarbell(stage);
      }
      const showRimNumbers = window.localStorage.getItem("plift_plates_rim_numbers_v1") !== "0";
      barbellView?.update(plates, unit, { showRimNumbers });
    } catch {
      closeBarbell();
    }
  }

  // Wire Plate Calculator, 7-Day Avg Toggle, Fatigue Dismiss, Modals & Copy Yesterday
  (function initTwelveFeaturesListeners() {
    // 7-Day Avg Toggle
    const wtAvg7Btn = document.getElementById("wtAvg7Toggle");
    if (wtAvg7Btn) {
      wtAvg7Btn.addEventListener("click", () => {
        const cur = window.localStorage.getItem("plift_wt_avg7_v1") !== "0";
        window.localStorage.setItem("plift_wt_avg7_v1", cur ? "0" : "1");
        renderWeightTracker();
      });
    }

    // Fatigue Alert Dismiss
    const fDismiss = document.getElementById("fatigueDismissBtn");
    if (fDismiss) {
      fDismiss.addEventListener("click", () => {
        const t = document.getElementById("fatigueAlertText");
        fatigueDismissedKey = t ? t.textContent : "dismissed";
        const b = document.getElementById("fatigueAlertBanner");
        if (b) b.hidden = true;
      });
    }

    // Plate Calculator inputs & steppers
    const pInput = document.getElementById("platesTargetInput");
    if (pInput) pInput.addEventListener("input", renderPlateCalculator);
    const pCustomBar = document.getElementById("platesCustomBarInput");
    if (pCustomBar) {
      pCustomBar.addEventListener("input", () => {
        ui.platesBarWeight = Math.max(0, Number(pCustomBar.value) || 0);
        renderPlateCalculator();
      });
    }
    document.querySelectorAll(".plates-step-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!pInput) return;
        const step = Number(btn.dataset.step) || 0;
        const next = Math.max(0, Math.round(((Number(pInput.value) || 0) + step) * 1000) / 1000);
        pInput.value = String(next);
        renderPlateCalculator();
      });
    });

    // Feature 12: 1-Tap "Copy Yesterday's Meals"
    const copyBtn = document.getElementById("foodCopyYesterdayBtn");
    const copyDlg = document.getElementById("copyMealsDialog");
    let pendingYesterdayMeals = [];

    const applyCopiedMeals = (mode) => {
      const targetIso = el.foodLogDateInput?.value || toISODate(new Date());
      if (!state.foodLogs || typeof state.foodLogs !== "object") state.foodLogs = {};
      const cloned = pendingYesterdayMeals.map((m) => ({
        ...JSON.parse(JSON.stringify(m)),
        id: makeId(),
      }));
      const existing = Array.isArray(state.foodLogs[targetIso]) ? state.foodLogs[targetIso] : [];
      state.foodLogs[targetIso] = mode === "replace" ? cloned : [...existing, ...cloned];
      saveState();
      renderCalorieCalculator();
      showToast(
        mode === "replace"
          ? `Replaced with ${cloned.length} meal${cloned.length === 1 ? "" : "s"} from yesterday.`
          : `Copied ${cloned.length} meal${cloned.length === 1 ? "" : "s"} from yesterday.`
      );
    };

    if (copyBtn) {
      copyBtn.addEventListener("click", () => {
        const curIso = el.foodLogDateInput?.value || toISODate(new Date());
        const curDt = parseISODate(curIso);
        const yestDt = new Date(curDt.getFullYear(), curDt.getMonth(), curDt.getDate() - 1);
        const yestIso = toISODate(yestDt);
        const yestMeals = Array.isArray(state.foodLogs?.[yestIso]) ? state.foodLogs[yestIso] : [];
        if (yestMeals.length === 0) {
          showToast("No meals logged yesterday.");
          return;
        }
        pendingYesterdayMeals = yestMeals;
        const todayMeals = Array.isArray(state.foodLogs?.[curIso]) ? state.foodLogs[curIso] : [];
        if (todayMeals.length > 0 && copyDlg) {
          openModal(copyDlg);
        } else {
          applyCopiedMeals("append");
        }
      });
    }

    document.getElementById("copyMealsAppendBtn")?.addEventListener("click", () => {
      if (copyDlg) closeModal(copyDlg);
      applyCopiedMeals("append");
    });
    document.getElementById("copyMealsReplaceBtn")?.addEventListener("click", () => {
      if (copyDlg) closeModal(copyDlg);
      applyCopiedMeals("replace");
    });
    document.getElementById("copyMealsCancelBtn")?.addEventListener("click", () => copyDlg && closeModal(copyDlg));
    document.getElementById("closeCopyMealsBtn")?.addEventListener("click", () => copyDlg && closeModal(copyDlg));

    // Close listeners for Part A modals
    document.getElementById("closeSwapExerciseBtn")?.addEventListener("click", () => {
      const d = document.getElementById("swapExerciseDialog");
      if (d) closeModal(d);
    });
    document.getElementById("closeSupersetPickerBtn")?.addEventListener("click", () => {
      const d = document.getElementById("supersetPickerDialog");
      if (d) closeModal(d);
    });
    document.getElementById("closeWarmupCalcBtn")?.addEventListener("click", () => {
      const d = document.getElementById("warmupCalcDialog");
      if (d) closeModal(d);
    });
    document.getElementById("cancelWarmupCalcBtn")?.addEventListener("click", () => {
      const d = document.getElementById("warmupCalcDialog");
      if (d) closeModal(d);
    });
  })();

  // --- Customizable Floating Tab Bar Items (Settings) ---
  const TAB_VISIBILITY_KEY = "plift_hidden_tabs_v1";
  const AI_TAB_INIT_KEY = "plift_ai_tab_init_v1";
  const SETS_TAB_SHOW_DEFAULT_KEY = "plift_sets_tab_shown_v2";
  const CUSTOMIZABLE_TABS = [
    { id: "calendar", label: "Calendar", btnId: "tabCalendarBtn" },
    { id: "split", label: "Gym Split", btnId: "tabSplitBtn" },
    { id: "calories", label: "Calories", btnId: "tabCaloriesBtn" },
    { id: "weight", label: "Weight", btnId: "tabWeightBtn" },
    { id: "exercises", label: "Exercises", btnId: "tabExercisesBtn" },
    { id: "sets", label: "Sets", btnId: "tabSetsBtn" },
    { id: "plates", label: "Plates", btnId: "tabPlatesBtn" },
    { id: "ai", label: "AI Coach", btnId: "tabAiCoachBtn", defaultHidden: true },
  ];

  function loadHiddenTabs() {
    // All core tabs (Calendar, Gym Split, Calories, Weight, Exercises, Sets, Plates, AI Coach) are always shown;
    // Social remains hidden outside the floating tab bar.
    try {
      window.localStorage.removeItem(TAB_VISIBILITY_KEY);
    } catch {
      // Ignore storage errors
    }
    return new Set();
  }

  let hiddenTabsSet = loadHiddenTabs();

  function saveHiddenTabs() {
    try {
      window.localStorage.setItem(TAB_VISIBILITY_KEY, JSON.stringify([...hiddenTabsSet]));
    } catch {
      // Ignore storage errors
    }
  }

  let tabDrawerOpen = false;
  let lastOverflowTabKey = "";

  function setTabDrawerOpen(open) {
    const moreBtn = document.getElementById("tabMoreBtn");
    const overflowTray = document.getElementById("tabOverflowTray");
    const overflowGrid = document.getElementById("tabOverflowGrid");
    tabDrawerOpen = Boolean(open);
    if (el.bottomTabBar) {
      el.bottomTabBar.classList.toggle("is-expanded", tabDrawerOpen);
    }
    if (overflowTray) {
      overflowTray.setAttribute("aria-hidden", String(!tabDrawerOpen));
    }
    if (overflowGrid) {
      overflowGrid.querySelectorAll(".tab-item").forEach((btn) => {
        if (tabDrawerOpen) btn.removeAttribute("tabindex");
        else btn.setAttribute("tabindex", "-1");
      });
    }
    if (moreBtn) {
      moreBtn.classList.toggle("is-open", tabDrawerOpen);
      moreBtn.setAttribute("aria-expanded", String(tabDrawerOpen));
    }
    syncTabDrawerActiveState();
    requestAnimationFrame(() => updateTabPill(false));
  }

  function syncTabDrawerActiveState() {
    const moreBtn = document.getElementById("tabMoreBtn");
    if (!moreBtn || !el.bottomTabBar) return;
    const activeTabBtn = el.bottomTabBar.querySelector(`.tab-item[data-tab="${state.activeTab}"]`);
    const activeInOverflow = Boolean(
      !tabDrawerOpen && activeTabBtn && activeTabBtn.classList.contains("is-overflow-hidden")
    );
    moreBtn.classList.toggle("is-active", activeInOverflow);
    moreBtn.classList.toggle("has-overflow-active", activeInOverflow);

    const iconSlot = moreBtn.querySelector(".tab-more-icon-slot");
    const chevronSvg = moreBtn.querySelector(".tab-more-chevron");
    const labelEl = moreBtn.querySelector(".tab-more-label");
    const miniChevron = moreBtn.querySelector(".tab-more-mini-chevron");

    const nextKey = activeInOverflow && activeTabBtn ? state.activeTab : (tabDrawerOpen ? "__open__" : "__closed__");
    const stateChanged = nextKey !== lastOverflowTabKey;
    lastOverflowTabKey = nextKey;

    if (activeInOverflow && activeTabBtn) {
      if (iconSlot && stateChanged) {
        iconSlot.querySelectorAll(".tab-more-active-icon").forEach((n) => n.remove());
        const srcSvg = activeTabBtn.querySelector("svg");
        if (srcSvg) {
          const clone = srcSvg.cloneNode(true);
          clone.classList.add("tab-more-active-icon");
          iconSlot.appendChild(clone);
        }
      }
      if (chevronSvg) chevronSvg.toggleAttribute("hidden", true);
      const activeLabel = activeTabBtn.querySelector("span")?.textContent?.trim() || "More";
      if (labelEl) labelEl.textContent = activeLabel;
      if (miniChevron) miniChevron.toggleAttribute("hidden", false);
      moreBtn.setAttribute("aria-label", `${activeLabel} — Expand navigation`);
    } else {
      if (iconSlot) {
        iconSlot.querySelectorAll(".tab-more-active-icon").forEach((n) => n.remove());
      }
      if (chevronSvg) chevronSvg.toggleAttribute("hidden", false);
      if (labelEl) labelEl.textContent = tabDrawerOpen ? "Collapse" : "Expand";
      if (miniChevron) miniChevron.toggleAttribute("hidden", true);
      moreBtn.setAttribute("aria-label", tabDrawerOpen ? "Collapse navigation" : "Expand navigation");
    }
  }

  function applyTabVisibility() {
    const enabledTabs = CUSTOMIZABLE_TABS.filter((t) => !hiddenTabsSet.has(t.id));
    const firstVisible = enabledTabs.length > 0 ? enabledTabs[0].id : null;
    const needsOverflow = enabledTabs.length > 4;
    const primaryIds = new Set((needsOverflow ? enabledTabs.slice(0, 3) : enabledTabs).map((t) => t.id));

    const primaryRow = document.getElementById("tabPrimaryRow");
    const overflowGrid = document.getElementById("tabOverflowGrid");
    const moreBtn = document.getElementById("tabMoreBtn");

    CUSTOMIZABLE_TABS.forEach((tab) => {
      const btn = document.getElementById(tab.btnId);
      if (!btn) return;
      const isHiddenByUser = hiddenTabsSet.has(tab.id);
      const isOverflow = !isHiddenByUser && !primaryIds.has(tab.id);
      btn.hidden = isHiddenByUser;
      btn.classList.toggle("is-overflow-hidden", isOverflow);

      if (primaryRow && overflowGrid) {
        if (!isHiddenByUser && primaryIds.has(tab.id)) {
          if (moreBtn && moreBtn.parentElement === primaryRow) {
            primaryRow.insertBefore(btn, moreBtn);
          } else {
            primaryRow.appendChild(btn);
          }
          btn.removeAttribute("tabindex");
        } else {
          overflowGrid.appendChild(btn);
          if (!tabDrawerOpen) btn.setAttribute("tabindex", "-1");
        }
      }
    });

    if (moreBtn) {
      moreBtn.hidden = !needsOverflow;
    }
    if (!needsOverflow) setTabDrawerOpen(false);

    if (el.bottomTabBar) {
      el.bottomTabBar.classList.remove("is-scrollable");
    }

    syncTabDrawerActiveState();

    const aiHidden = hiddenTabsSet.has("ai");
    const aiToggle = document.getElementById("aiSettingsShowTabToggle");
    if (aiToggle) aiToggle.checked = !aiHidden;

    const aiSettingsCard = document.getElementById("aiCoachSettingsCard");
    if (aiSettingsCard) aiSettingsCard.hidden = aiHidden;

    if (firstVisible && hiddenTabsSet.has(state.activeTab) && document.documentElement.dataset.auth === "authenticated") {
      setActiveTab(firstVisible);
    } else {
      requestAnimationFrame(() => updateTabPill(false));
    }
  }

  (function initTabOverflowDrawerListeners() {
    const moreBtn = document.getElementById("tabMoreBtn");
    if (moreBtn) {
      moreBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        setTabDrawerOpen(!tabDrawerOpen);
      });
    }
    document.addEventListener("click", (e) => {
      if (!tabDrawerOpen) return;
      if (el.bottomTabBar && el.bottomTabBar.contains(e.target)) return;
      setTabDrawerOpen(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && tabDrawerOpen) setTabDrawerOpen(false);
    });
    window.addEventListener("plift:tabchange", () => {
      if (tabDrawerOpen) setTabDrawerOpen(false);
      syncTabDrawerActiveState();
      requestAnimationFrame(() => updateTabPill(false));
    });
  })();

  if (el.bottomTabBar) {
    el.bottomTabBar.addEventListener(
      "wheel",
      (e) => {
        if (!el.bottomTabBar.classList.contains("is-scrollable")) return;
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          e.preventDefault();
          el.bottomTabBar.scrollLeft += e.deltaY;
        }
      },
      { passive: false }
    );
  }

  function setAiTabVisible(show) {
    if (show) {
      hiddenTabsSet.delete("ai");
    } else {
      const visibleCount = CUSTOMIZABLE_TABS.length - hiddenTabsSet.size;
      if (visibleCount <= 1 && !hiddenTabsSet.has("ai")) {
        showToast("Keep at least 1 tab visible in the bar.");
        applyTabVisibility();
        return false;
      }
      hiddenTabsSet.add("ai");
    }
    saveHiddenTabs();
    renderSettingsTabToggles();
    applyTabVisibility();
    return true;
  }

  function buildCoachContextSummary() {
    const unit = state.unit || "kg";
    const lines = [];

    // 1. Compact Split overview
    const splitDays = Array.isArray(state.split) ? state.split : [];
    if (splitDays.length > 0) {
      const dayDesc = splitDays.map((d) => {
        if (d.isRest) return `${d.name}(Rest)`;
        const exNames = (d.exercises || []).slice(0, 5).map((e) => e.name).filter(Boolean);
        return exNames.length ? `${d.name}[${exNames.join(",")}]` : d.name;
      });
      lines.push(`Split(${state.splitName || "Custom"},${state.repeatMode || "continuous"}): ${dayDesc.join(" | ")}`);
    }

    // 2. Recent 3 workouts & Top 6 e1RMs + 7d Sets Distribution
    const entryDates = Object.keys(state.entries || {})
      .filter((iso) => state.entries[iso] && state.entries[iso].workoutLog && Array.isArray(state.entries[iso].workoutLog.exercises))
      .sort()
      .reverse();

    const bestE1RM = new Map();
    const recentSessions = [];
    const setsLast7 = {};
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const cutoffIso = toISODate(sevenDaysAgo);

    entryDates.forEach((iso, idx) => {
      const log = state.entries[iso].workoutLog;
      const exSummaries = [];
      (log.exercises || []).forEach((ex) => {
        const doneSets = (ex.sets || []).filter((s) => !s.skipped && (s.weightDone !== "" || s.repsDone !== ""));
        if (doneSets.length === 0) return;

        if (iso >= cutoffIso && ex.name) {
          const group = ex.muscleGroup || ex.group || "Other";
          setsLast7[group] = (setsLast7[group] || 0) + doneSets.length;
        }

        let topSet = null;
        doneSets.forEach((s) => {
          const w = parseFloat(s.weightDone);
          const r = parseFloat(s.repsDone);
          if (Number.isFinite(w) && w > 0 && Number.isFinite(r) && r > 0) {
            const e1rm = r === 1 ? w : w * (1 + r / 30);
            const prev = bestE1RM.get(ex.name);
            if (!prev || e1rm > prev.e1rm) {
              bestE1RM.set(ex.name, { e1rm: Math.round(e1rm * 10) / 10, w, r, iso });
            }
            if (!topSet || e1rm > topSet.e1rm) topSet = { w, r, e1rm };
          }
        });
        if (idx < 3) {
          exSummaries.push(
            topSet
              ? `${ex.name}:${doneSets.length}s(${topSet.w}${unit}×${topSet.r})`
              : `${ex.name}:${doneSets.length}s`
          );
        }
      });
      if (idx < 3 && exSummaries.length > 0) {
        recentSessions.push(`${iso}(${log.dayName || "Workout"}): ${exSummaries.slice(0, 5).join("; ")}`);
      }
    });

    if (recentSessions.length > 0) {
      lines.push("Recent: " + recentSessions.join(" || "));
    }

    if (bestE1RM.size > 0) {
      const topLifts = [...bestE1RM.entries()]
        .sort((a, b) => b[1].e1rm - a[1].e1rm)
        .slice(0, 6)
        .map(([name, v]) => `${name}~${v.e1rm}${unit}(${v.w}×${v.r})`);
      lines.push("e1RM: " + topLifts.join(" | "));
    }

    const setEntries = Object.entries(setsLast7).sort((a, b) => b[1] - a[1]);
    if (setEntries.length > 0) {
      lines.push("7dSets: " + setEntries.map(([g, c]) => `${g}:${c}`).join(", "));
    }

    // 3. Bodyweight trend
    const wLogs = [...(state.weightLogs || [])].sort((a, b) => a.date.localeCompare(b.date));
    if (wLogs.length > 0 || state.goalWeight !== null) {
      const latest = wLogs[wLogs.length - 1];
      const first = wLogs[0];
      const parts = [];
      if (state.startingWeight !== null) parts.push(`Start ${state.startingWeight}${unit}`);
      if (latest) parts.push(`Now ${latest.weight}${unit}(${latest.date})`);
      if (state.goalWeight !== null) parts.push(`Goal ${state.goalWeight}${unit}`);
      if (wLogs.length >= 2) {
        const delta = Math.round((latest.weight - first.weight) * 10) / 10;
        parts.push(`Δ${delta > 0 ? "+" : ""}${delta}${unit}`);
      }
      lines.push("BW: " + parts.join(" | "));
    }

    // 4. Compact Biometrics & Calories
    const cp = state.calorieProfile || {};
    const { bmr: rawBmr, tdee: rawTdee, target: targetKcal } = computeCalorieMetrics(cp, { minTarget: 1000 });
    const bmr = Math.round(rawBmr);
    const tdee = Math.round(rawTdee);
    const pPct = cp.proteinPct || 30;
    const cPct = cp.carbsPct || 45;
    const fPct = Math.max(10, 100 - pPct - cPct);
    const pTarget = Math.round((targetKcal * (pPct / 100)) / 4);
    const cTarget = Math.round((targetKcal * (cPct / 100)) / 4);
    const fTarget = Math.round((targetKcal * (fPct / 100)) / 9);

    const todayIso = toISODate(new Date());
    const todayLog = (state.foodLogs && state.foodLogs[todayIso]) || [];
    const eaten = todayLog.reduce(
      (acc, f) => ({
        kcal: acc.kcal + (Number(f.kcal) || 0),
        p: acc.p + (Number(f.protein) || 0),
        c: acc.c + (Number(f.carbs) || 0),
        f: acc.f + (Number(f.fat) || 0),
      }),
      { kcal: 0, p: 0, c: 0, f: 0 }
    );
    lines.push(
      `Profile: ${cp.sex || "male"},${cp.age || 24}y,${cp.weight || 75}${cp.unit === "imperial" ? "lb" : "kg"},${cp.height || 178}${cp.unit === "imperial" ? "in" : "cm"},act ${cp.activity || 1.55}x,BMR ${bmr},TDEE ${tdee},delta ${cp.goalDelta || 0}`
    );
    lines.push(
      `Macros: Target ${targetKcal}kcal(P${pTarget}g/C${cTarget}g/F${fTarget}g) | Today(${todayIso}): ${Math.round(eaten.kcal)}kcal(P${Math.round(eaten.p)}/C${Math.round(eaten.c)}/F${Math.round(eaten.f)})`
    );

    return lines.join("\n");
  }

  const PREVIOUS_SPLIT_BACKUP_KEY = "plift_previous_split_backup";

  function backupPreviousSplit() {
    try {
      const snapshot = {
        splitName: state.splitName,
        repeatMode: state.repeatMode,
        restTimerSeconds: state.restTimerSeconds,
        split: JSON.parse(JSON.stringify(state.split || [])),
        backedUpAt: Date.now(),
      };
      window.localStorage.setItem(PREVIOUS_SPLIT_BACKUP_KEY + ":" + session.currentUser?.userId, JSON.stringify(snapshot));
      return true;
    } catch {
      return false;
    }
  }

  function undoAiSplitPlan() {
    try {
      const raw = window.localStorage.getItem(PREVIOUS_SPLIT_BACKUP_KEY + ":" + session.currentUser?.userId);
      if (!raw) {
        showToast("No previous split backup found to undo.");
        return { ok: false, error: "No previous split backup found." };
      }
      const snap = JSON.parse(raw);
      if (!snap || !Array.isArray(snap.split)) {
        showToast("Previous split backup is invalid.");
        return { ok: false, error: "Previous split backup is invalid." };
      }
      state.splitName = String(snap.splitName || "My Workout Split").slice(0, 36);
      state.repeatMode = snap.repeatMode === "weekly" ? "weekly" : "continuous";
      if (Number.isFinite(Number(snap.restTimerSeconds))) {
        const r = Math.round(Number(snap.restTimerSeconds));
        if (r >= 10 && r <= 900) state.restTimerSeconds = r;
      }
      state.split = snap.split;
      saveState();
      renderAll();
      showToast(`Restored previous split "${state.splitName}".`);
      return { ok: true, splitName: state.splitName };
    } catch {
      showToast("Could not restore previous split.");
      return { ok: false, error: "Could not restore previous split." };
    }
  }

  function applyPliftSplitJson(parsed) {
    const validated = validateSplitImportPayload(parsed, parsed?.splitName || "AI Custom Split");
    if (!validated.ok) {
      return { ok: false, error: validated.error || "Invalid P-lift split JSON schema." };
    }

    backupPreviousSplit();

    const s = validated.split;
    state.splitName = s.splitName;
    state.repeatMode = s.repeatMode;
    state.split = s.days;

    const restSec = Number(parsed?.restTimerSeconds);
    if (Number.isFinite(restSec) && restSec >= 10 && restSec <= 900) {
      state.restTimerSeconds = Math.round(restSec);
    }

    saveState();
    renderAll();

    showToast("Gym split updated!", 7500, [
      { label: "Undo", onClick: () => undoAiSplitPlan() },
      { label: "View Split", onClick: () => setActiveTab("split") },
    ]);

    return {
      ok: true,
      splitName: s.splitName,
      repeatMode: s.repeatMode,
      dayCount: s.days.length,
    };
  }

  function applyAiSplitPlan(plan) {
    if (!plan || !Array.isArray(plan.days) || plan.days.length === 0) {
      throw new Error("Split plan is missing training days.");
    }
    const palette = ["#8b5cf6", "#38bdf8", "#34d399", "#fb923c", "#f43f5e", "#22d3ee", "#a78bfa"];
    const cleanName = String(plan.splitName || "AI Custom Split").trim().slice(0, 36) || "AI Custom Split";
    const cleanMode = plan.repeatMode === "weekly" ? "weekly" : "continuous";

    const days = plan.days.slice(0, 14).map((d, idx) => {
      const isRest = Boolean(d.isRest) || /^rest$/i.test(String(d.name || "").trim());
      const dayName = String(d.name || (isRest ? "Rest" : `Day ${idx + 1}`)).trim().slice(0, 28);
      const color =
        typeof d.color === "string" && /^#[0-9a-fA-F]{6}$/.test(d.color.trim())
          ? d.color.trim()
          : isRest
          ? "#64748b"
          : palette[idx % palette.length];

      const rawEx = isRest || !Array.isArray(d.exercises) ? [] : d.exercises.slice(0, 15);
      const exercises = rawEx
        .map((ex) => {
          const exName = String(ex.name || "").trim().slice(0, 48);
          if (!exName) return null;
          const mg = String(ex.muscleGroup || ex.group || "Full Body").trim().slice(0, 28);
          let setsArr;
          if (Array.isArray(ex.sets) && ex.sets.length > 0) {
            setsArr = ex.sets.map((s) => ({
              id: makeId(),
              weightGoal: s.weightGoal === "" || s.weightGoal == null ? "" : Number(s.weightGoal),
              repGoal: Math.max(1, Math.min(50, Math.round(Number(s.repGoal ?? s.reps) || 8))),
            }));
          } else {
            const setCount = Math.max(1, Math.min(10, Math.round(Number(ex.sets) || 3)));
            const repNum = Math.max(1, Math.min(50, Math.round(Number(String(ex.reps || "10").match(/\d+/)?.[0]) || 10)));
            const wtRaw = Number(ex.weight);
            const wtVal = Number.isFinite(wtRaw) && wtRaw > 0 ? Math.round(wtRaw * 10) / 10 : "";
            setsArr = Array.from({ length: setCount }, () => ({
              id: makeId(),
              weightGoal: wtVal,
              repGoal: repNum,
            }));
          }
          return {
            id: makeId(),
            name: exName,
            muscleGroup: mg,
            note: ex.note ? String(ex.note).trim().slice(0, 140) : "",
            sets: setsArr,
          };
        })
        .filter(Boolean);

      const groupsFromEx = [...new Set(exercises.map((e) => e.muscleGroup).filter(Boolean))];
      const muscleGroups = isRest
        ? []
        : Array.isArray(d.muscleGroups) && d.muscleGroups.length > 0
        ? [...new Set(d.muscleGroups.map((g) => String(g).trim()).filter(Boolean))].slice(0, 8)
        : groupsFromEx;

      return {
        id: makeId(),
        name: dayName,
        color,
        isRest,
        muscleGroups,
        exercises,
      };
    });

    return applyPliftSplitJson({
      type: "plift-split",
      version: 1,
      splitName: cleanName,
      repeatMode: cleanMode,
      days,
    });
  }

  function applyAiCaloriePlan(plan) {
    if (!plan || typeof plan !== "object") {
      throw new Error("Invalid calorie plan data.");
    }
    const cp = { ...(state.calorieProfile || {}) };
    if (plan.unit === "metric" || plan.unit === "imperial") cp.unit = plan.unit;
    if (plan.sex === "male" || plan.sex === "female") cp.sex = plan.sex;

    const age = Number(plan.age);
    if (Number.isFinite(age) && age >= 13 && age <= 100) cp.age = Math.round(age);
    const weight = Number(plan.weight);
    if (Number.isFinite(weight) && weight > 0 && weight <= 2000) cp.weight = Math.round(weight * 10) / 10;
    const height = Number(plan.height);
    if (Number.isFinite(height) && height > 0 && height <= 400) cp.height = Math.round(height * 10) / 10;
    const activity = Number(plan.activity);
    if (Number.isFinite(activity) && activity >= 1 && activity <= 2.5) cp.activity = Math.round(activity * 100) / 100;

    let pPct = Number(plan.proteinPct);
    let cPct = Number(plan.carbsPct);
    if (!Number.isFinite(pPct)) pPct = cp.proteinPct || 30;
    if (!Number.isFinite(cPct)) cPct = cp.carbsPct || 45;
    pPct = Math.max(10, Math.min(80, Math.round(pPct)));
    cPct = Math.max(10, Math.min(80, Math.round(cPct)));
    if (pPct + cPct > 90) {
      cPct = Math.max(10, 90 - pPct);
    }
    cp.proteinPct = pPct;
    cp.carbsPct = cPct;

    const rawDelta = Number(plan.goalDelta);
    if (Number.isFinite(rawDelta)) {
      cp.goalDelta = Math.max(-5000, Math.min(5000, Math.round(rawDelta)));
    }

    const rawCustom = Number(plan.customTarget);
    if (Number.isFinite(rawCustom) && rawCustom >= 800 && rawCustom <= 10000) {
      cp.customTarget = Math.round(rawCustom);
    } else if (plan.customTarget === null) {
      cp.customTarget = null;
    }

    cp.bmrConfigured = true;
    state.calorieProfile = cp;

    const gw = Number(plan.goalWeight);
    if (Number.isFinite(gw) && gw >= 20 && gw <= 2000) {
      state.goalWeight = Math.round(gw * 10) / 10;
    }

    saveState();
    renderAll();
    const targetLabel = cp.customTarget ? `${cp.customTarget} kcal` : `delta ${cp.goalDelta >= 0 ? "+" : ""}${cp.goalDelta} kcal`;
    showToast(`Applied calorie plan (${targetLabel}, ${pPct}P/${cPct}C/${100 - pPct - cPct}F)!`);
    return { target: cp.customTarget, proteinPct: pPct, carbsPct: cPct, fatPct: 100 - pPct - cPct };
  }

  window.__pliftCoachBridge = {
    getContextSummary: buildCoachContextSummary,
    isAiTabVisible: () => !hiddenTabsSet.has("ai"),
    setAiTabVisible,
    applySplit: applyAiSplitPlan,
    applyPliftSplitJson,
    undoSplitBackup: undoAiSplitPlan,
    hasSplitBackup: () => Boolean(window.localStorage.getItem(PREVIOUS_SPLIT_BACKUP_KEY + ":" + session.currentUser?.userId)),
    applyCaloriePlan: applyAiCaloriePlan,
    navigateToTab: (tabId) => {
      if (typeof setActiveTab === "function") setActiveTab(tabId);
    },
    openAiSettings: () => {
      openSettingsDialog();
      requestAnimationFrame(() => {
        const card = document.getElementById("aiCoachSettingsCard");
        if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    },
    showToast,
    attachHoldToDelete,
  };

  applyTabVisibility();

  // --- Daily Calories Eaten History Graph Dialog ---
  let calHistRange = "14";

  function updateCalHistTfPill(immediate = false) {
    const bar = el.calHistTimeframeBar;
    const pill = document.getElementById("calHistTfPill");
    if (!bar || !pill) return;
    const activeBtn = bar.querySelector(".sets-tf-btn.is-active");
    if (!activeBtn) return;
    const barRect = bar.getBoundingClientRect();
    const btnRect = activeBtn.getBoundingClientRect();
    if (barRect.width === 0 || btnRect.width === 0) return;
    const offsetX = btnRect.left - barRect.left - 5;
    if (immediate) {
      pill.style.transition = "none";
      pill.style.width = `${btnRect.width}px`;
      pill.style.transform = `translateX(${offsetX}px)`;
      requestAnimationFrame(() => { pill.style.transition = ""; });
    } else {
      pill.style.width = `${btnRect.width}px`;
      pill.style.transform = `translateX(${offsetX}px)`;
    }
  }

  if (el.foodHistoryGraphBtn && el.calorieHistoryDialog) {
    el.foodHistoryGraphBtn.addEventListener("click", () => {
      renderCalorieHistoryGraph(true);
      openModal(el.calorieHistoryDialog);
      requestAnimationFrame(() => updateCalHistTfPill(true));
    });
  }
  if (el.doneCalorieHistoryBtn && el.calorieHistoryDialog) {
    el.doneCalorieHistoryBtn.addEventListener("click", () => closeModal(el.calorieHistoryDialog));
  }
  const shareCalHistBtn = document.getElementById("shareCalorieHistoryBtn");
  if (shareCalHistBtn) {
    shareCalHistBtn.addEventListener("click", () => {
      if (el.calorieHistoryDialog && el.calorieHistoryDialog.open) {
        closeModal(el.calorieHistoryDialog);
      }
      if (typeof openShareSheet === "function") openShareSheet("calories");
    });
  }
  if (el.calorieHistoryDialog) {
    el.calorieHistoryDialog.addEventListener("click", (e) => {
      if (e.target === el.calorieHistoryDialog) closeModal(el.calorieHistoryDialog);
    });
  }
  if (el.calHistTimeframeBar) {
    el.calHistTimeframeBar.addEventListener("click", (e) => {
      const btn = e.target.closest(".sets-tf-btn");
      if (!btn || !btn.dataset.range) return;
      calHistRange = btn.dataset.range;
      renderCalorieHistoryGraph();
    });
  }

  function getCurrentTargetCalories() {
    return computeCalorieMetrics(state.calorieProfile).target;
  }

  function applyMacroGrams(macro, grams) {
    if (!Number.isFinite(grams) || grams <= 0) return;
    const target = getCurrentTargetCalories();
    const curP = Math.max(10, Math.min(80, Math.round(state.calorieProfile.proteinPct || 30)));
    const curC = Math.max(10, Math.min(90 - curP, Math.round(state.calorieProfile.carbsPct || 45)));
    const curF = 100 - curP - curC;

    if (macro === "protein") {
      const nextP = Math.max(10, Math.min(80, Math.round(((grams * 4) / target) * 100)));
      const rem = 100 - nextP;
      const ratio = curC + curF > 0 ? curC / (curC + curF) : 0.65;
      const nextC = Math.max(10, Math.min(rem - 10, Math.round(rem * ratio)));
      state.calorieProfile.proteinPct = nextP;
      state.calorieProfile.carbsPct = nextC;
    } else if (macro === "carbs") {
      const nextC = Math.max(10, Math.min(80, Math.round(((grams * 4) / target) * 100)));
      const rem = 100 - nextC;
      const nextP = Math.max(10, Math.min(rem - 10, curP));
      state.calorieProfile.proteinPct = nextP;
      state.calorieProfile.carbsPct = nextC;
    } else if (macro === "fat") {
      const nextF = Math.max(10, Math.min(80, Math.round(((grams * 9) / target) * 100)));
      const rem = 100 - nextF;
      const nextP = Math.max(10, Math.min(rem - 10, curP));
      state.calorieProfile.proteinPct = nextP;
      state.calorieProfile.carbsPct = rem - nextP;
    }
    saveState();
    renderCalorieCalculator();
  }

  el.closeAddToSplitBtn.addEventListener("click", () => closeModal(el.addToSplitDialog));
  el.cancelAddToSplitBtn.addEventListener("click", () => closeModal(el.addToSplitDialog));
  el.addToSplitDialog.addEventListener("click", (e) => {
    if (e.target === el.addToSplitDialog) closeModal(el.addToSplitDialog);
  });

  el.addToSplitForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!pendingAddExercise) return;
    const day = state.split.find((d) => d.id === el.addToSplitDaySelect.value);
    if (!day) return;

    const numSets = Math.max(1, Math.min(15, parseInt(el.addToSplitSets.value, 10) || 3));
    const repGoal = Math.max(1, parseInt(el.addToSplitReps.value, 10) || 8);
    const weightGoal = el.addToSplitWeight.value === "" ? "" : Number(el.addToSplitWeight.value);

    if (!Array.isArray(day.muscleGroups)) day.muscleGroups = [];
    if (!day.muscleGroups.some((g) => g.toLowerCase() === pendingAddExercise.group.toLowerCase())) {
      day.muscleGroups.push(pendingAddExercise.group);
    }
    if (!Array.isArray(day.exercises)) day.exercises = [];
    day.exercises.push({
      id: makeId(),
      name: pendingAddExercise.name,
      muscleGroup: pendingAddExercise.group,
      sets: Array.from({ length: numSets }, () => ({
        id: makeId(),
        weightGoal,
        repGoal,
      })),
    });

    saveState();
    const addedName = pendingAddExercise.name;
    pendingAddExercise = null;
    closeModal(el.addToSplitDialog);
    renderSplitList();
    showToast(`Added "${addedName}" to ${day.name}`);
  });

  el.closeHistoryBtn.addEventListener("click", () => closeModal(el.historyDialog));
  el.doneHistoryBtn.addEventListener("click", () => closeModal(el.historyDialog));
  el.historyDialog.addEventListener("click", (e) => {
    if (e.target === el.historyDialog) closeModal(el.historyDialog);
  });

  [el.modeContinuousBtn, el.modeWeeklyBtn].forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextMode = btn.dataset.mode;
      if (state.repeatMode === nextMode) return;
      state.repeatMode = nextMode;
      saveState();
      renderAll(false);
    });
  });

  const BUILTIN_PRESET_LABELS = {
    pplr: "Push / Pull / Legs / Rest",
    ulr: "Upper / Lower / Rest",
    ppl: "Push / Pull / Legs (6-day)",
    fullbody: "Full Body (Mon/Wed/Fri)",
    bro: "Bro Split (5-day)",
  };

  function togglePresetMenu(open) {
    const shouldOpen = open !== undefined ? open : el.presetMenu.hidden;
    el.presetMenu.hidden = !shouldOpen;
    el.presetTriggerBtn.setAttribute("aria-expanded", String(shouldOpen));
    if (shouldOpen) {
      el.newPresetNameInput.value = state.splitName || "";
      renderPresetMenu();
    }
  }

  function loadPresetIntoSplit(name, mode, days, useStarterIfEmpty = false) {
    state.splitName = name;
    state.repeatMode = mode === "weekly" ? "weekly" : "continuous";
    state.split = days.map((d) => ({
      id: makeId(),
      name: d.name,
      color: d.color,
      isRest: Boolean(d.isRest),
      muscleGroups: Array.isArray(d.muscleGroups) && d.muscleGroups.length > 0
        ? [...d.muscleGroups]
        : useStarterIfEmpty
        ? createStarterMuscleGroups(d.name)
        : [],
      exercises: Array.isArray(d.exercises) && d.exercises.length > 0
        ? JSON.parse(JSON.stringify(d.exercises))
        : useStarterIfEmpty
        ? createStarterExercises(d.name)
        : [],
    }));
    saveState();
    togglePresetMenu(false);
    renderAll();
  }

  function buildPresetRow(name, mode, days, onLoad, onDelete = null) {
    const row = document.createElement("div");
    row.className = "preset-option-row";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "preset-option-btn";
    btn.setAttribute("role", "menuitem");
    btn.addEventListener("click", onLoad);

    const top = document.createElement("div");
    top.className = "preset-option-top";

    const title = document.createElement("span");
    title.className = "preset-option-name";
    title.textContent = name;

    const badge = document.createElement("span");
    badge.className = "preset-option-badge";
    badge.textContent = mode === "weekly" ? "Weekly" : "Rolling";

    top.append(title, badge);

    const dots = document.createElement("div");
    dots.className = "preset-option-dots";
    days.slice(0, 7).forEach((d) => {
      const dot = document.createElement("span");
      dot.className = "preset-mini-dot";
      dot.style.backgroundColor = d.color || "#94a3b8";
      dots.appendChild(dot);
    });
    const sub = document.createElement("span");
    sub.className = "preset-option-sub";
    sub.textContent = `${days.length}d`;
    dots.appendChild(sub);

    btn.append(top, dots);
    row.appendChild(btn);

    if (onDelete) {
      const del = document.createElement("button");
      del.type = "button";
      del.className = "mini-btn danger";
      del.setAttribute("aria-label", `Delete preset ${name}`);
      del.title = "Hold to delete preset";
      del.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`;
      attachHoldToDelete(del, () => onDelete());
      row.appendChild(del);
    }

    return row;
  }

  function renderPresetMenu() {
    el.presetMenuList.innerHTML = "";

    if (state.customPresets.length > 0) {
      const label = document.createElement("div");
      label.className = "preset-group-label";
      label.textContent = "Your Presets";
      el.presetMenuList.appendChild(label);

      state.customPresets.forEach((p) => {
        el.presetMenuList.appendChild(
          buildPresetRow(
            p.name,
            p.mode,
            p.days,
            () => loadPresetIntoSplit(p.name, p.mode, p.days, false),
            () => {
              state.customPresets = state.customPresets.filter((item) => item.id !== p.id);
              saveState();
              renderPresetMenu();
            }
          )
        );
      });
    }

    const builtInLabel = document.createElement("div");
    builtInLabel.className = "preset-group-label";
    builtInLabel.textContent = "Built-in Presets";
    el.presetMenuList.appendChild(builtInLabel);

    Object.keys(PRESETS).forEach((key) => {
      const preset = PRESETS[key];
      const name = BUILTIN_PRESET_LABELS[key] || key;
      el.presetMenuList.appendChild(
        buildPresetRow(
          name,
          preset.mode,
          preset.days,
          () => loadPresetIntoSplit(name, preset.mode, preset.days, true)
        )
      );
    });
  }

  function createNewCycle(archiveName, newName, newStartISO) {
    // 1. Always auto-save current split order & exercises into Your Presets
    let savedPresetName = "";
    if (state.split.length > 0) {
      savedPresetName = (archiveName || state.splitName || "Previous Split").trim().slice(0, 32);
      const existingIdx = state.customPresets.findIndex(
        (p) => p.name.toLowerCase() === savedPresetName.toLowerCase()
      );
      const presetObj = {
        id: existingIdx >= 0 ? state.customPresets[existingIdx].id : makeId(),
        name: savedPresetName,
        mode: state.repeatMode,
        days: state.split.map((d) => ({
          name: d.name,
          color: d.color,
          isRest: Boolean(d.isRest),
          exercises: JSON.parse(JSON.stringify(d.exercises || [])),
        })),
      };
      if (existingIdx >= 0) {
        state.customPresets[existingIdx] = presetObj;
      } else {
        state.customPresets.unshift(presetObj);
      }
    }

    // 2. Archive all past days strictly before newStartISO, AND keep any locked (completed/skipped) days
    if (!state.archivedDays || typeof state.archivedDays !== "object") {
      state.archivedDays = {};
    }
    const oldStart = parseISODate(state.startDate);
    const newStart = parseISODate(newStartISO);
    const span = diffDays(newStart, oldStart);

    if (state.split.length > 0 && span > 0) {
      const maxArchiveDays = Math.min(span, 730);
      for (let i = 0; i < maxArchiveDays; i++) {
        const d = new Date(oldStart.getFullYear(), oldStart.getMonth(), oldStart.getDate() + i);
        const iso = toISODate(d);
        if (iso >= newStartISO) continue;
        const eff = getEffectiveForDate(iso);
        if (eff.day) {
          state.archivedDays[iso] = {
            name: eff.day.name,
            color: eff.day.color,
            isRest: Boolean(eff.day.isRest),
          };
        }
      }
    }

    // Keep past entries AND any completed/skipped/logged future entries; only clear empty unstarted future entries
    Object.keys(state.entries).forEach((iso) => {
      const locked = isLockedWorkoutDay(iso);
      const eff = getEffectiveForDate(iso);
      if (iso < newStartISO || locked) {
        if (eff.day) {
          state.archivedDays[iso] = {
            name: eff.day.name,
            color: eff.day.color,
            isRest: Boolean(eff.day.isRest),
          };
        }
        if (locked && eff.day && !state.entries[iso].override) {
          state.entries[iso].override = {
            name: eff.day.name,
            color: eff.day.color,
            isRest: Boolean(eff.day.isRest),
          };
        }
      } else {
        // 3. Clear only non-completed, non-skipped future entries (>= newStartISO)
        delete state.entries[iso];
      }
    });

    // Clear archived snapshots on or after newStartISO unless that date is locked
    Object.keys(state.archivedDays).forEach((iso) => {
      if (iso >= newStartISO && !isLockedWorkoutDay(iso)) {
        delete state.archivedDays[iso];
      }
    });

    // 4. Switch to new cycle with cleared split order
    state.startDate = newStartISO;
    state.splitName = newName.slice(0, 36) || "New Cycle";
    state.split = [];
    saveState();
    renderAll();

    if (savedPresetName) {
      showToast(`Saved "${savedPresetName}" to Your Presets`);
    }
  }

  // Export & Import Workout Split JSON (validated, previewed, confirmed; never imports stats/e1RM/history)
  function exportCurrentSplitJson() {
    if (state.split.length === 0) {
      showToast("No split days to export");
      return;
    }
    const slug = (state.splitName || "split")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "split";
    const payload = {
      type: "plift-split",
      version: 1,
      exportedAt: new Date().toISOString(),
      splitName: state.splitName || "My Split",
      repeatMode: state.repeatMode,
      days: state.split.map((d) => ({
        name: d.name,
        color: d.color,
        isRest: Boolean(d.isRest),
        muscleGroups: Array.isArray(d.muscleGroups) ? d.muscleGroups : [],
        exercises: JSON.parse(JSON.stringify(d.exercises || [])),
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `plift-split-${slug}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Exported split "${payload.splitName}"`);
  }

  function validateSplitImportPayload(parsed, fallbackName) {
    if (!isPlainObject(parsed)) {
      return { ok: false, error: "Invalid split file format." };
    }
    if (parsed.type === "plift-user-backup" || (Array.isArray(parsed.workouts) && !Array.isArray(parsed.days))) {
      return { ok: false, error: "This looks like a full backup or history file. Use Settings → Restore backup instead." };
    }
    if (parsed.version !== 1) {
      return { ok: false, error: "Unsupported or missing split file version (expected version 1)." };
    }
    if (parsed.type !== undefined && parsed.type !== "plift-split" && parsed.type !== "pkh-tracker-split") {
      return { ok: false, error: "Unrecognized split file type." };
    }
    const rawDays = Array.isArray(parsed.days) ? parsed.days : null;
    if (!rawDays || rawDays.length === 0) {
      return { ok: false, error: "Invalid split file — no days found." };
    }
    if (rawDays.length > MAX_IMPORT_DAYS) {
      return { ok: false, error: `Split file has too many days (max ${MAX_IMPORT_DAYS}).` };
    }

    const normalizedDays = [];
    for (let i = 0; i < rawDays.length; i++) {
      const d = rawDays[i];
      if (!isPlainObject(d)) {
        return { ok: false, error: `Invalid day entry at position ${i + 1}.` };
      }
      const cleanName = typeof d.name === "string" ? d.name.trim().slice(0, 28) : "";
      if (!cleanName) {
        return { ok: false, error: `Day ${i + 1} is missing a valid name.` };
      }
      if (d.exercises !== undefined && !Array.isArray(d.exercises)) {
        return { ok: false, error: `Day "${cleanName}" has an invalid exercises list.` };
      }
      if (Array.isArray(d.exercises) && d.exercises.length > MAX_EXERCISES_PER_DAY) {
        return { ok: false, error: `Day "${cleanName}" has too many exercises (max ${MAX_EXERCISES_PER_DAY}).` };
      }
      normalizedDays.push({
        id: makeId(),
        name: cleanName,
        color: sanitizeHexColor(d.color),
        isRest: Boolean(d.isRest),
        muscleGroups: Array.isArray(d.muscleGroups)
          ? d.muscleGroups
              .slice(0, MAX_MUSCLE_GROUPS_PER_DAY)
              .map((g) => String(g).trim().slice(0, 28))
              .filter(Boolean)
          : [],
        exercises: normalizeExerciseList(d.exercises),
      });
    }

    const importedName = String(parsed.splitName || fallbackName || "Imported Split")
      .trim()
      .slice(0, 36) || "Imported Split";
    const importedMode = parsed.repeatMode === "weekly" ? "weekly" : "continuous";

    // Explicitly return ONLY split structure — never entries, e1RM, or workout history
    return {
      ok: true,
      split: {
        splitName: importedName,
        repeatMode: importedMode,
        days: normalizedDays,
      },
    };
  }

  function openImportSplitPreview(validatedSplit) {
    pendingSplitImport = validatedSplit;
    el.importSplitPreviewName.textContent = validatedSplit.splitName;
    const trainCount = validatedSplit.days.filter((d) => !d.isRest).length;
    const restCount = validatedSplit.days.length - trainCount;
    const modeText = validatedSplit.repeatMode === "weekly" ? "Every week" : "After last day";
    el.importSplitPreviewSub.textContent =
      `${validatedSplit.days.length} day${validatedSplit.days.length === 1 ? "" : "s"} (${trainCount} train, ${restCount} rest) · ${modeText}`;

    el.importSplitPreviewList.textContent = "";
    validatedSplit.days.forEach((day, idx) => {
      const li = document.createElement("li");
      li.className = "import-preview-day";

      const dot = document.createElement("span");
      dot.className = "import-preview-dot";
      dot.style.backgroundColor = day.color;

      const body = document.createElement("div");
      body.className = "import-preview-day-body";

      const title = document.createElement("span");
      title.className = "import-preview-day-title";
      title.textContent = `Day ${idx + 1}: ${day.name}${day.isRest ? " (Rest)" : ""}`;

      const exSummary = document.createElement("span");
      exSummary.className = "import-preview-day-ex";
      if (day.isRest && day.exercises.length === 0) {
        exSummary.textContent = "Rest & recovery";
      } else if (day.exercises.length === 0) {
        exSummary.textContent = "No exercises listed";
      } else {
        const names = day.exercises.slice(0, 4).map((ex) => ex.name);
        const extra = day.exercises.length > 4 ? ` +${day.exercises.length - 4} more` : "";
        exSummary.textContent = `${day.exercises.length} exercise${day.exercises.length === 1 ? "" : "s"}: ${names.join(", ")}${extra}`;
      }

      body.append(title, exSummary);
      li.append(dot, body);
      el.importSplitPreviewList.appendChild(li);
    });

    openModal(el.importSplitPreviewDialog);
  }

  function applyPendingSplitImport() {
    if (!pendingSplitImport) return;
    const { splitName, repeatMode, days } = pendingSplitImport;
    pendingSplitImport = null;
    closeModal(el.importSplitPreviewDialog);

    state.splitName = splitName;
    state.repeatMode = repeatMode;
    state.split = days.map((d) => ({
      ...d,
      id: makeId(),
      exercises: JSON.parse(JSON.stringify(d.exercises)),
      muscleGroups: [...d.muscleGroups],
    }));

    const existingIdx = state.customPresets.findIndex(
      (p) => p.name.toLowerCase() === splitName.toLowerCase()
    );
    const presetObj = {
      id: existingIdx >= 0 ? state.customPresets[existingIdx].id : makeId(),
      name: splitName.slice(0, 32),
      mode: repeatMode,
      days: state.split.map((d) => ({
        name: d.name,
        color: d.color,
        isRest: d.isRest,
        muscleGroups: [...d.muscleGroups],
        exercises: JSON.parse(JSON.stringify(d.exercises)),
      })),
    };
    if (existingIdx >= 0) state.customPresets[existingIdx] = presetObj;
    else state.customPresets.unshift(presetObj);

    const saved = saveState();
    renderAll();
    if (saved) {
      showToast(`Imported split "${splitName}" (${state.split.length} days)`);
    }
  }

  if (el.importSplitBtn && el.importSplitFileInput) {
    el.importSplitBtn.addEventListener("click", () => {
      el.importSplitFileInput.value = "";
      el.importSplitFileInput.click();
    });

    el.importSplitFileInput.addEventListener("change", () => {
      const file = el.importSplitFileInput.files && el.importSplitFileInput.files[0];
      if (!file) return;
      if (!file.name.toLowerCase().endsWith(".json") && file.type !== "application/json") {
        showToast("Please select a .json split file");
        return;
      }
      if (file.size > MAX_SPLIT_IMPORT_BYTES) {
        showToast("Split file is too large (max 512 KB)");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || ""));
          const fallbackName = file.name.replace(/\.json$/i, "");
          const result = validateSplitImportPayload(parsed, fallbackName);
          if (!result.ok) {
            showToast(result.error);
            return;
          }
          openImportSplitPreview(result.split);
        } catch {
          showToast("Could not parse split JSON file");
        }
      };
      reader.onerror = () => {
        showToast("Could not read split file");
      };
      reader.readAsText(file);
    });
  }

  if (el.closeImportSplitPreviewBtn) {
    el.closeImportSplitPreviewBtn.addEventListener("click", () => {
      pendingSplitImport = null;
      closeModal(el.importSplitPreviewDialog);
    });
  }
  if (el.cancelImportSplitBtn) {
    el.cancelImportSplitBtn.addEventListener("click", () => {
      pendingSplitImport = null;
      closeModal(el.importSplitPreviewDialog);
    });
  }
  if (el.importSplitPreviewDialog) {
    el.importSplitPreviewDialog.addEventListener("click", (e) => {
      if (e.target === el.importSplitPreviewDialog) {
        pendingSplitImport = null;
        closeModal(el.importSplitPreviewDialog);
      }
    });
  }
  if (el.confirmImportSplitBtn) {
    el.confirmImportSplitBtn.addEventListener("click", applyPendingSplitImport);
  }

  el.newCycleBtn.addEventListener("click", () => {
    el.archivePresetNameInput.value = state.splitName || "Previous Split";
    el.newCycleNameInput.value = "";
    el.newCycleStartInput.value = todayISO;
    openModal(el.newCycleDialog);
    el.newCycleNameInput.focus();
  });

  el.closeNewCycleBtn.addEventListener("click", () => closeModal(el.newCycleDialog));
  el.cancelNewCycleBtn.addEventListener("click", () => closeModal(el.newCycleDialog));
  el.newCycleDialog.addEventListener("click", (e) => {
    if (e.target === el.newCycleDialog) closeModal(el.newCycleDialog);
  });

  el.newCycleForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const archiveName = el.archivePresetNameInput.value.trim();
    const newName = el.newCycleNameInput.value.trim();
    const newStartISO = el.newCycleStartInput.value;
    if (!newStartISO || !newName) return;
    closeModal(el.newCycleDialog);
    createNewCycle(archiveName, newName, newStartISO);
  });

  el.splitNameInput.addEventListener("input", () => {
    const val = el.splitNameInput.value.trim().slice(0, 36);
    if (val) {
      state.splitName = val;
      saveState();
    }
  });

  if (el.splitSearchToggleBtn && el.splitSearchWrap && el.splitSearchInput) {
    el.splitSearchToggleBtn.addEventListener("click", () => {
      const willOpen = el.splitSearchWrap.hidden;
      el.splitSearchWrap.hidden = !willOpen;
      el.splitSearchToggleBtn.setAttribute("aria-expanded", String(willOpen));
      if (willOpen) {
        el.splitSearchInput.focus();
      } else {
        splitSearchQuery = "";
        el.splitSearchInput.value = "";
        renderSplitList();
      }
    });

    el.splitSearchInput.addEventListener("input", () => {
      splitSearchQuery = el.splitSearchInput.value;
      renderSplitList();
    });
  }

  if (el.splitAddDayQuickBtn) {
    el.splitAddDayQuickBtn.addEventListener("click", () => {
      const input = document.getElementById("newDayName");
      if (input) {
        input.scrollIntoView({ behavior: "smooth", block: "center" });
        setTimeout(() => input.focus({ preventScroll: true }), 180);
      }
    });
  }

  el.presetTriggerBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    togglePresetMenu();
  });

  el.savePresetForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const rawName = el.newPresetNameInput.value.trim();
    if (!rawName) return;
    const presetName = rawName.slice(0, 32);
    state.splitName = presetName;
    state.customPresets.unshift({
      id: makeId(),
      name: presetName,
      mode: state.repeatMode,
      days: state.split.map((d) => ({
        name: d.name,
        color: d.color,
        isRest: Boolean(d.isRest),
        exercises: JSON.parse(JSON.stringify(d.exercises || [])),
      })),
    });
    saveState();
    el.splitNameInput.value = presetName;
    el.newPresetNameInput.value = "";
    renderPresetMenu();
  });

  document.addEventListener("click", (e) => {
    if (!el.presetMenu.hidden && !el.presetDropdown.contains(e.target)) {
      togglePresetMenu(false);
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !el.presetMenu.hidden) {
      togglePresetMenu(false);
    }
  });

  el.startDateInput.addEventListener("change", () => {
    if (!el.startDateInput.value) return;
    state.startDate = el.startDateInput.value;
    saveState();
    renderAll();
  });

  el.newDayIsRest.addEventListener("change", () => {
    if (el.newDayIsRest.checked) {
      selectedColor = "#94a3b8";
      if (!el.newDayName.value.trim()) el.newDayName.value = "Rest";
      renderColorPicker(el.newDayColors, selectedColor, (hex) => {
        selectedColor = hex;
        renderNewDayColors();
      });
    }
  });

  function renderNewDayColors() {
    renderColorPicker(el.newDayColors, selectedColor, (hex) => {
      selectedColor = hex;
      renderNewDayColors();
    });
  }

  el.addDayForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const rawName = el.newDayName.value.trim();
    if (!rawName) return;
    const isRest = el.newDayIsRest.checked;
    state.split.push({
      id: makeId(),
      name: rawName.slice(0, 28),
      color: isRest ? "#94a3b8" : selectedColor,
      isRest,
      exercises: [],
    });
    el.newDayName.value = "";
    el.newDayIsRest.checked = false;
    const workoutPalette = PALETTE.filter((p) => p.id !== "slate");
    const nextIdx = (workoutPalette.findIndex((p) => p.hex === selectedColor) + 1) % workoutPalette.length;
    selectedColor = workoutPalette[nextIdx].hex;
    saveState();
    renderNewDayColors();
    renderAll();
    el.newDayName.focus();
  });

  el.closeExerciseInfoBtn.addEventListener("click", () => closeModal(el.exerciseInfoDialog));
  el.doneExerciseInfoBtn.addEventListener("click", () => closeModal(el.exerciseInfoDialog));
  el.exerciseInfoDialog.addEventListener("click", (e) => {
    if (e.target === el.exerciseInfoDialog) closeModal(el.exerciseInfoDialog);
  });
  el.exerciseInfoDialog.addEventListener("close", () => {
    if (!el.exerciseInfoDialog.open) disposeExercise3D();
  });
  window.addEventListener("plift:anatomy-style-change", () => {
    renderExercisesRepo();
  });

  // Chart Zoom & Pan Events
  function zoomChart(factor) {
    if (!activeInfoExerciseName) return;
    const currentSpan = ui.chartZoomSpan !== null ? ui.chartZoomSpan : ui.chartMaxCycleCache;
    const nextSpan = Math.max(3, Math.min(ui.chartMaxCycleCache, Math.round(currentSpan * factor)));
    if (nextSpan >= ui.chartMaxCycleCache) {
      ui.chartZoomSpan = null;
      ui.chartZoomStart = 0;
    } else {
      const center = ui.chartZoomStart + currentSpan / 2;
      ui.chartZoomSpan = nextSpan;
      ui.chartZoomStart = Math.max(0, Math.min(ui.chartMaxCycleCache - nextSpan, Math.round(center - nextSpan / 2)));
    }
    renderE1RMChart(activeInfoExerciseName, activeInfoSessions);
  }

  function panChart(delta) {
    if (!activeInfoExerciseName || ui.chartZoomSpan === null) return;
    ui.chartZoomStart = Math.max(0, Math.min(ui.chartMaxCycleCache - ui.chartZoomSpan, ui.chartZoomStart + delta));
    renderE1RMChart(activeInfoExerciseName, activeInfoSessions);
  }

  el.chartZoomInBtn.addEventListener("click", () => zoomChart(0.65));
  el.chartZoomOutBtn.addEventListener("click", () => zoomChart(1.5));
  el.chartZoomResetBtn.addEventListener("click", () => {
    ui.chartZoomSpan = null;
    ui.chartZoomStart = 0;
    renderE1RMChart(activeInfoExerciseName, activeInfoSessions);
  });
  el.chartPanLeftBtn.addEventListener("click", () => panChart(-Math.max(1, Math.round((ui.chartZoomSpan || 4) / 3))));
  el.chartPanRightBtn.addEventListener("click", () => panChart(Math.max(1, Math.round((ui.chartZoomSpan || 4) / 3))));

  el.e1rmChartWrap.addEventListener(
    "wheel",
    (e) => {
      if (!activeInfoExerciseName) return;
      e.preventDefault();
      zoomChart(e.deltaY < 0 ? 0.78 : 1.3);
    },
    { passive: false }
  );

  el.applyExpectationBtn.addEventListener("click", () => {
    if (!activeInfoExerciseName) return;
    const startVal = Number(el.expStartInput.value);
    const gainVal = Number(el.expGainInput.value || 0);
    const cycles = Math.max(1, Math.min(50, parseInt(el.expCyclesInput.value, 10) || 4));
    if (el.expStartInput.value === "" || Number.isNaN(startVal) || startVal <= 0) {
      el.expStartInput.focus();
      return;
    }

    const existing = getExpectationConfig(activeInfoExerciseName);
    const actualMap = getActualCycleE1RM(activeInfoSessions);
    const nextCycle = actualMap.size; // First unlogged cycle (future slope starts here!)

    let segments;
    if (existing && nextCycle > 0 && existing.start === startVal) {
      // Preserve all prior slopes strictly before nextCycle; apply new slope starting at nextCycle
      segments = existing.segments.filter((s) => s.fromCycle < nextCycle);
      if (segments.length === 0) segments.push({ fromCycle: 0, gain: existing.gain });
      segments.push({ fromCycle: nextCycle, gain: gainVal });
    } else {
      segments = [{ fromCycle: 0, gain: gainVal }];
    }

    setExpectationConfig(activeInfoExerciseName, {
      start: startVal,
      gain: gainVal,
      cycles: Math.max(cycles, nextCycle + 2),
      segments,
    });
    renderE1RMChart(activeInfoExerciseName, activeInfoSessions);
    renderExpectationControls(activeInfoExerciseName, activeInfoSessions);
    if (existing && nextCycle > 0 && existing.start === startVal) {
      showToast(`Updated slope to +${gainVal} ${state.unit}/cycle from Cycle ${nextCycle} onward`);
    }
  });

  el.clearExpectationBtn.addEventListener("click", () => {
    if (!activeInfoExerciseName) return;
    setExpectationConfig(activeInfoExerciseName, null);
    renderE1RMChart(activeInfoExerciseName, activeInfoSessions);
    renderExpectationControls(activeInfoExerciseName, activeInfoSessions);
  });

  // Full-Screen Live Workout & Rest Timer Events
  el.liveExitBtn.addEventListener("click", () => {
    const saved = persistLiveWorkout();
    void flushPendingSave();
    closeLiveWorkout({ saveIfDirty: false });
    renderCalendar();
    renderSetsDistribution();
    if (saved) {
      showToast("Progress saved — you can resume anytime");
    }
  });
  el.liveFinishBtn.addEventListener("click", finishLiveWorkout);

  el.restTimerToggle.addEventListener("change", () => {
    state.restTimerEnabled = el.restTimerToggle.checked;
    if (!state.restTimerEnabled) stopRestTimerInterval();
    saveState();
    syncRestTimerUI();
  });

  el.restPresetsWrap.querySelectorAll(".preset-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      setRestDuration(Number(chip.dataset.seconds));
    });
  });

  el.restCustomInput.addEventListener("change", () => {
    setRestDuration(Number(el.restCustomInput.value));
  });

  el.restStartPauseBtn.addEventListener("click", () => {
    if (restRunning) {
      stopRestTimerInterval();
      syncRestTimerUI();
    } else {
      startRestTimer(restRemaining <= 0);
    }
  });

  el.restMinusBtn.addEventListener("click", () => {
    if (restRunning) {
      restDeadline -= 15000;
      refreshRestTimer();
      return;
    }
    restRemaining = Math.max(0, restRemaining - 15);
    syncRestTimerUI();
  });

  el.restPlusBtn.addEventListener("click", () => {
    if (restRunning) restDeadline += 15000;
    restRemaining += 15;
    if (restRemaining > restTotal) restTotal = restRemaining;
    syncRestTimerUI();
  });

  el.restResetBtn.addEventListener("click", resetRestTimer);

  if (el.restTimerExpandBtn) {
    el.restTimerExpandBtn.addEventListener("click", () => {
      restBarExpanded = !restBarExpanded;
      syncRestTimerUI();
    });
  }

  function moveLivePage(delta) {
    const pages = livePages();
    const current = pages.findIndex(page => page.includes(liveActiveIndex));
    const next = pages[current + delta];
    if (!next) return;
    liveActiveIndex = next[0];
    liveSlideDirection = delta > 0 ? "next" : "prev";
    renderLiveExerciseList();
    el.liveContent.scrollTop = 0;
  }

  el.livePrevExBtn?.addEventListener("click", () => moveLivePage(-1));
  el.liveNextExBtn?.addEventListener("click", () => moveLivePage(1));
  document.getElementById("liveAddExerciseBtn")?.addEventListener("click", () => openLiveExercisePicker(null, "add"));

  // Split Day Editor Events
  el.addMuscleGroupBtn.addEventListener("click", addMuscleGroupToDraft);
  el.newMuscleGroupInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addMuscleGroupToDraft();
    }
  });

  el.addExModeLibraryBtn.addEventListener("click", () => setAddExMode("library"));
  el.addExModeCreateBtn.addEventListener("click", () => setAddExMode("create"));
  el.addExRepoSearch.addEventListener("input", renderAddExRepoPicker);
  el.addExRepoFilter.addEventListener("change", renderAddExRepoPicker);

  el.addExerciseBtn.addEventListener("click", addExerciseToDraft);
  el.newExName.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addExerciseToDraft();
    }
  });

  el.closeSplitDayBtn.addEventListener("click", () => closeModal(el.splitDayDialog));
  el.cancelSplitDayBtn.addEventListener("click", () => closeModal(el.splitDayDialog));
  el.splitDayDialog.addEventListener("click", (e) => {
    if (e.target === el.splitDayDialog) closeModal(el.splitDayDialog);
  });

  el.splitDayForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const target = state.split.find((d) => d.id === editingSplitDayId);
    if (!target) return;
    target.name = el.editSplitDayName.value.trim().slice(0, 28) || target.name;
    target.isRest = el.editSplitDayIsRest.checked;
    target.color = target.isRest ? "#94a3b8" : draftSplitColor;
    target.muscleGroups = [...draftMuscleGroups];
    target.exercises = draftExercises
      .filter((ex) => ex.name && ex.name.trim())
      .map((ex) => ({
        id: ex.id,
        name: ex.name.trim().slice(0, 48),
        unilateral: Boolean(ex.unilateral),
        ...(ex.supersetId ? { supersetId: ex.supersetId } : {}),
        muscleGroup: ex.muscleGroup || "",
        sets: ex.sets.map((s) => ({
          id: s.id,
          weightGoal: s.weightGoal === "" || s.weightGoal == null ? "" : Number(s.weightGoal),
          repGoal: s.repGoal === "" || s.repGoal == null ? "" : Number(s.repGoal),
          ...(ex.unilateral ? rightGoal(s) : {}),
        })),
      }));
    clearOrphanSupersets(target.exercises);
    saveState();
    closeModal(el.splitDayDialog);
    renderAll();
  });

  // Calendar Day Dialog Events
  attachHoldToDelete(el.toggleTempSplitBtn, () => {
    draftTempSplitActive = true;
    el.tempSplitBuilder.hidden = false;
    if (!el.tempSplitNameInput.value.trim()) {
      el.tempSplitNameInput.value = "Custom Session";
    }
    el.dialogOverrideSelect.value = "";
    const tempDay = { name: el.tempSplitNameInput.value.trim(), color: "#fb7185", isRest: false, isTemp: true };
    renderDialogPreview(tempDay, true);
    draftWorkoutExercises = [];
    renderWorkoutLogList();
    el.tempSplitNameInput.focus();
  }, { label: "Hold" });

  el.closeTempSplitBtn.addEventListener("click", () => {
    draftTempSplitActive = false;
    el.tempSplitBuilder.hidden = true;
    if (!ui.activeDialogISO) return;
    const info = getEffectiveForDate(ui.activeDialogISO);
    const chosenDay = el.dialogOverrideSelect.value
      ? safeJsonParse(el.dialogOverrideSelect.value, info.scheduled.day)
      : info.scheduled.day;
    renderDialogPreview(chosenDay, Boolean(el.dialogOverrideSelect.value));
    draftWorkoutExercises = buildWorkoutDraftForDay(ui.activeDialogISO, chosenDay);
    renderWorkoutLogList();
  });

  el.tempSplitNameInput.addEventListener("input", () => {
    if (!draftTempSplitActive) return;
    const tempName = el.tempSplitNameInput.value.trim() || "Custom Session";
    renderDialogPreview({ name: tempName, color: "#fb7185", isRest: false, isTemp: true }, true);
  });

  el.addTempExBtn.addEventListener("click", () => {
    if (!el.tempSplitExSelect.value) return;
    const chosen = safeJsonParse(el.tempSplitExSelect.value, null);
    if (!chosen || typeof chosen.name !== "string") return;
    const numSets = Math.max(1, Math.min(15, parseInt(el.tempSplitSets.value, 10) || 3));
    const weightGoal = el.tempSplitWeight.value === "" ? "" : Number(el.tempSplitWeight.value);
    const repGoal = Math.max(1, parseInt(el.tempSplitReps.value, 10) || 10);

    draftTempSplitActive = true;
    draftWorkoutExercises.push({
      id: makeId(),
      name: chosen.name,
      muscleGroup: chosen.group,
      sets: Array.from({ length: numSets }, (_, idx) => ({
        setNumber: idx + 1,
        weightGoal,
        repGoal,
        weightDone: "",
        repsDone: "",
        skipped: false,
      })),
    });
    renderWorkoutLogList();
    showToast(`Added "${chosen.name}" to temporary session`);
  });

  el.dialogOverrideSelect.addEventListener("change", () => {
    if (!ui.activeDialogISO) return;
    if (el.dialogOverrideSelect.value) {
      draftTempSplitActive = false;
      el.tempSplitBuilder.hidden = true;
    }
    const info = getEffectiveForDate(ui.activeDialogISO);
    const chosenDay = el.dialogOverrideSelect.value
      ? safeJsonParse(el.dialogOverrideSelect.value, info.scheduled.day)
      : info.scheduled.day;
    renderDialogPreview(chosenDay, Boolean(el.dialogOverrideSelect.value));
    draftWorkoutExercises = buildWorkoutDraftForDay(ui.activeDialogISO, chosenDay, { preserveLogged: false });
    renderWorkoutLogList();
  });

  el.fillAllGoalsBtn.addEventListener("click", () => {
    draftWorkoutExercises.forEach((ex) => {
      ex.sets.forEach((s) => {
        if (s.skipped) return;
        if (s.weightDone === "" || s.weightDone == null) s.weightDone = s.weightGoal;
        if (ex.unilateral) {
          if (s.repsLeft === "" || s.repsLeft == null) s.repsLeft = s.repGoal;
          if (s.repsRight === "" || s.repsRight == null) s.repsRight = s.repGoalRight ?? s.repGoal;
          const sides = [s.repsLeft, s.repsRight].filter(v => v !== "" && v != null);
          s.repsDone = sides.length ? Math.min(...sides) : "";
        } else if (s.repsDone === "" || s.repsDone == null) s.repsDone = s.repGoal;
      });
    });
    renderWorkoutLogList();
  });

  el.closeDialogBtn.addEventListener("click", () => {
    closeModal(el.dayDialog);
    ui.activeDialogISO = null;
  });
  el.dayDialog.addEventListener("click", (e) => {
    if (e.target === el.dayDialog) {
      closeModal(el.dayDialog);
      ui.activeDialogISO = null;
    }
  });

  el.dialogSwapBtn.addEventListener("click", () => {
    if (!ui.activeDialogISO || !el.dialogSwapSelect.value) return;
    const peerISO = el.dialogSwapSelect.value;
    swapDatesForOneCycle(ui.activeDialogISO, peerISO);
    const updatedISO = ui.activeDialogISO;
    closeModal(el.dayDialog);
    ui.activeDialogISO = null;
    renderCalendar();
    openDayDialog(updatedISO);
  });

  el.dayDialogForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!ui.activeDialogISO) return;
    const info = getEffectiveForDate(ui.activeDialogISO);
    const note = el.dialogNote.value.trim();
    let override = el.dialogOverrideSelect.value
      ? safeJsonParse(el.dialogOverrideSelect.value, null)
      : null;
    if (draftTempSplitActive) {
      const tempName = el.tempSplitNameInput.value.trim().slice(0, 28) || "Custom Session";
      override = { name: tempName, color: "#fb7185", isRest: false, isTemp: true };
    }
    const effectiveDay = override || info.scheduled.day;

    const hasAnyLogData = draftWorkoutExercises.some((ex) =>
      ex.sets.some(
        (s) =>
          s.skipped ||
          s.done === true ||
          s.weightDone !== "" ||
          s.repsDone !== "" ||
          (s.repsLeft !== "" && s.repsLeft != null) ||
          (s.repsRight !== "" && s.repsRight != null)
      )
    );

    const workoutLog = hasAnyLogData
      ? {
          date: ui.activeDialogISO,
          durationSeconds: state.entries[ui.activeDialogISO]?.workoutLog?.durationSeconds || 0,
          dayName: effectiveDay ? effectiveDay.name : "Workout",
          exercises: draftWorkoutExercises,
        }
      : null;

    const prevEntry = state.entries[ui.activeDialogISO] || {};
    const wasCompleted = Boolean(prevEntry.completed);
    const hasDoneSet = draftWorkoutExercises.some((ex) =>
      ex.sets.some(
        (s) =>
          !s.skipped &&
          (s.done === true ||
            s.weightDone !== "" ||
            s.repsDone !== "" ||
            (s.repsLeft !== "" && s.repsLeft != null) ||
            (s.repsRight !== "" && s.repsRight != null))
      )
    );
    const completed = wasCompleted
      ? el.dialogCompleted.checked
      : (el.dialogCompleted.checked || hasDoneSet);

    if (!completed && !note && !override && !workoutLog && !isLockedWorkoutDay(ui.activeDialogISO)) {
      delete state.entries[ui.activeDialogISO];
    } else {
      state.entries[ui.activeDialogISO] = {
        started: Boolean(prevEntry.started),
        swappedWith: prevEntry.swappedWith || null,
        completed,
        note,
        override,
        workoutLog,
      };
    }

    saveState();
    void flushPendingSave();
    closeModal(el.dayDialog);
    ui.activeDialogISO = null;
    renderCalendar();
    renderSetsDistribution();
  });

  // --- Reusable Confirmation Dialog ---
  function resolveConfirmAction(result) {
    closeModal(el.confirmActionDialog);
    if (typeof activeConfirmResolver === "function") {
      const fn = activeConfirmResolver;
      activeConfirmResolver = null;
      fn(result);
    }
  }

  function askConfirmAction({ eyebrow = "Confirm", title = "Are you sure?", message = "", details = "", confirmLabel = "Confirm", danger = false }) {
    if (activeConfirmResolver) {
      activeConfirmResolver(false);
      activeConfirmResolver = null;
    }
    el.confirmActionEyebrow.textContent = eyebrow;
    el.confirmActionTitle.textContent = title;
    el.confirmActionMessage.textContent = message;
    if (details) {
      el.confirmActionDetails.textContent = details;
      el.confirmActionDetails.hidden = false;
    } else {
      el.confirmActionDetails.textContent = "";
      el.confirmActionDetails.hidden = true;
    }
    el.okConfirmActionBtn.textContent = confirmLabel;
    el.okConfirmActionBtn.className = danger ? "btn btn-danger-ghost" : "btn btn-primary";
    openModal(el.confirmActionDialog);
    return new Promise((resolve) => {
      activeConfirmResolver = resolve;
    });
  }

  el.closeConfirmActionBtn.addEventListener("click", () => resolveConfirmAction(false));
  el.cancelConfirmActionBtn.addEventListener("click", () => resolveConfirmAction(false));
  el.okConfirmActionBtn.addEventListener("click", () => resolveConfirmAction(true));
  el.confirmActionDialog.addEventListener("cancel", (e) => {
    e.preventDefault();
    resolveConfirmAction(false);
  });
  el.confirmActionDialog.addEventListener("click", (e) => {
    if (e.target === el.confirmActionDialog) resolveConfirmAction(false);
  });

  if (el.storageErrorDismissBtn) {
    el.storageErrorDismissBtn.addEventListener("click", hideStorageErrorBanner);
  }

  // --- Full Runtime & DOM Reset on User Switch / Logout ---
  function resetRuntimeState() {
    closeBarbell();
    if (typeof exitAllChartFullscreen === "function") exitAllChartFullscreen();
    closeLiveWorkout({ saveIfDirty: false });
    stopRestTimerInterval();
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    if (el.appToast) {
      el.appToast.hidden = true;
      el.appToast.textContent = "";
    }

    // Close all open dialogs & popovers
    disposeExercise3D();
    document.querySelectorAll("dialog[open]").forEach(closeModal);
    if (el.onboardingStopBar) el.onboardingStopBar.hidden = true;
    if (el.onboardingOverlay) el.onboardingOverlay.hidden = true;
    if (el.onboardingSpotlightBackdrop) el.onboardingSpotlightBackdrop.hidden = true;
    document.body.classList.remove("has-onboarding-bar");
    if (activeConfirmResolver) {
      activeConfirmResolver(false);
      activeConfirmResolver = null;
    }
    if (el.presetMenu && !el.presetMenu.hidden) togglePresetMenu(false);
    if (el.customMusclePopover && !el.customMusclePopover.hidden) toggleCustomMusclePopover(false);

    // Clear charts & cached DOM containers
    const containersToClear = [
      el.e1rmChartWrap,
      el.weightChartWrap,
      el.splitList,
      el.calendarGrid,
      el.calendarLegend,
      el.historyList,
      el.exerciseInfoList,
      el.exerciseInfoStats,
      el.foodLogList,
      el.lebFoodGrid,
      el.weightHistoryList,
      el.workoutLogList,
      el.liveExerciseList,
      el.repoExerciseGrid,
      el.importSplitPreviewList,
    ];
    containersToClear.forEach((node) => {
      if (node) node.textContent = "";
    });
    if (el.shareTextPreview) el.shareTextPreview.textContent = "";
    if (el.sharePreviewCanvas) {
      const ctx = el.sharePreviewCanvas.getContext("2d");
      if (ctx) ctx.clearRect(0, 0, el.sharePreviewCanvas.width, el.sharePreviewCanvas.height);
    }

    // Reset all form inputs
    const inputsToClear = [
      el.newDayName,
      el.newPresetNameInput,
      el.exerciseSearchInput,
      el.repoCustomName,
      el.foodNameInput,
      el.foodKcalInput,
      el.foodProteinInput,
      el.foodCarbsInput,
      el.foodFatInput,
      el.lebFoodSearchInput,
      el.foodLogDateInput,
      el.wtDateInput,
      el.wtWeightInput,
      el.wtNoteInput,
      el.setupStartWeightInput,
      el.setupGoalWeightInput,
      el.setupStartDateInput,
      el.dialogNote,
      el.tempSplitNameInput,
      el.newMuscleGroupInput,
      el.newExName,
      el.addExRepoSearch,
      el.expStartInput,
      el.expGainInput,
      el.expCyclesInput,
      el.archivePresetNameInput,
      el.newCycleNameInput,
      el.newCycleStartInput,
      el.importSplitFileInput,
      el.restoreBackupFileInput,
    ];
    inputsToClear.forEach((inp) => {
      if (inp) inp.value = "";
    });
    if (el.foodQtyInput) el.foodQtyInput.value = "1";
    if (el.newDayIsRest) el.newDayIsRest.checked = false;

    // Reset all in-memory UI/draft state
    ui.viewYear = today.getFullYear();
    ui.viewMonth = today.getMonth();
    selectedColor = PALETTE[0].hex;
    ui.draggedSplitId = null;
    expandedSplitIds = new Set();

    editingSplitDayId = null;
    draftSplitColor = PALETTE[0].hex;
    draftMuscleGroups = [];
    draftExercises = [];
    addExMode = "library";
    selectedAddRepoItem = null;

    ui.activeDialogISO = null;
    draftWorkoutExercises = [];
    draftTempSplitActive = false;

    restRemaining = 90;
    restTotal = 90;
    restRunning = false;

    activeInfoExerciseName = "";
    activeInfoSessions = [];
    ui.chartZoomStart = 0;
    ui.chartZoomSpan = null;
    ui.chartMaxCycleCache = 4;

    ui.selectedRepoGroup = "All";
    ui.selectedRepoEquipment = "All";
    ui.repoPillsExpanded = false;
    ui.repoEqPillsExpanded = false;
    ui.repoSearchQuery = "";
    pendingAddExercise = null;
    customPrimarySelection = ["Chest"];
    customSecondarySelection = [];

    ui.weightSetupOpen = false;
    ui.activeFoodLibTab = "live";
    ui.foodSearchSource = "all";
    ui.lebFoodSearchQuery = "";
    ui.editingLebFoodId = null;

    currentShareText = "";
    activeShareMode = "split";
    activeShareExerciseName = "";
    shareImageBlob = null;
    shareImageFile = null;
    shareRenderToken++;
    pendingSplitImport = null;
    session.dataWriteBlocked = false;
    session.lastLocalWriteId = "";
    session.activeSavePromise = null;

    // Rebuild fresh default state before loading any user's data
    replaceStateData(createDefaultState());
  }

  // --- Settings: Logout & Full Backup / Restore ---
  function isWorkoutInProgress() {
    if (liveISO) return true;
    const todayEntry = state.entries && state.entries[todayISO];
    if (todayEntry && todayEntry.started && !todayEntry.completed) return true;
    return false;
  }

  async function handleLogout() {
    if (logoutInProgress) return;
    if (isWorkoutInProgress()) {
      const ok = await askConfirmAction({
        eyebrow: "Workout in Progress",
        title: "Log out now?",
        message: "You have a workout in progress. Your saved data is synced to your cloud account, but any unsaved live session changes will not be recorded.",
        confirmLabel: "Log out",
        danger: true,
      });
      if (!ok) return;
    }

    logoutInProgress = true;
    try {
      // Flush any pending cloud write before signing out
      if (plateSession?.writes.size) {
        const saved = await Promise.race([
          Promise.all(plateSession.writes).then(() => true),
          new Promise(resolve => setTimeout(() => resolve(false), 8000))
        ]);
        if (!saved) {
          showToast("Plate changes are still pending. Reconnect before signing out.");
          return;
        }
      }
      if (session.currentUser && !session.dataWriteBlocked) {
        await flushPendingSave();
      }
      stopFirestoreSync();
      await signOut(auth);
      // Clear local IndexedDB Firestore cache so prior user data is not left behind on shared devices
      try {
        await terminate(db);
        await clearIndexedDbPersistence(db);
        window.location.reload();
        return;
      } catch {
        // Non-fatal if another open tab holds the IndexedDB lock
      }
    } catch {
      showToast("Could not sign out cleanly. Please try again.");
    } finally {
      logoutInProgress = false;
    }
  }

  function exportUserBackup() {
    if (!session.currentUser) return;
    const slug = (session.currentUser.username || "user")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "user";

    // Full user data backup — explicitly NEVER includes salt, iterations, hash, or password data
    const backupPayload = {
      type: "plift-user-backup",
      version: 1,
      exportedAt: new Date().toISOString(),
      username: session.currentUser.username,
      data: JSON.parse(JSON.stringify(state)),
    };

    const blob = new Blob([JSON.stringify(backupPayload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `plift-backup-${slug}-${todayISO}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast("Backup exported (JSON)");
  }

  if (el.settingsLogoutBtn) {
    el.settingsLogoutBtn.addEventListener("click", handleLogout);
  }

  if (el.exportBackupBtn) {
    el.exportBackupBtn.addEventListener("click", exportUserBackup);
  }

  if (el.restoreBackupBtn && el.restoreBackupFileInput) {
    el.restoreBackupBtn.addEventListener("click", () => {
      el.restoreBackupFileInput.value = "";
      el.restoreBackupFileInput.click();
    });

    el.restoreBackupFileInput.addEventListener("change", () => {
      const file = el.restoreBackupFileInput.files && el.restoreBackupFileInput.files[0];
      if (!file) return;
      if (!file.name.toLowerCase().endsWith(".json") && file.type !== "application/json") {
        showToast("Please select a .json backup file");
        return;
      }
      if (file.size > MAX_BACKUP_BYTES) {
        showToast("Backup file is too large (max 5 MB)");
        return;
      }
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const parsed = JSON.parse(String(reader.result || ""));
          if (!isPlainObject(parsed) || parsed.type !== "plift-user-backup" || parsed.version !== 1 || !isPlainObject(parsed.data)) {
            showToast("Invalid backup file format");
            return;
          }
          const sanitized = sanitizeStateObject(parsed.data);
          const workoutCount = Object.keys(sanitized.entries).filter(
            (iso) => sanitized.entries[iso] && sanitized.entries[iso].workoutLog
          ).length;
          const exportedDate =
            typeof parsed.exportedAt === "string" && !Number.isNaN(Date.parse(parsed.exportedAt))
              ? new Date(parsed.exportedAt).toLocaleString()
              : "Unknown date";
          const details =
            `Split: ${sanitized.splitName} (${sanitized.split.length} days)\n` +
            `Logged workouts: ${workoutCount}\n` +
            `Weigh-ins: ${sanitized.weightLogs.length}\n` +
            `Exported: ${exportedDate}`;

          const ok = await askConfirmAction({
            eyebrow: "Restore Backup",
            title: "Replace your current data?",
            message: `This will replace all workouts, e1RM history, splits, calories, weight logs, and settings for "${session.currentUser.username}".`,
            details,
            confirmLabel: "Restore Backup",
            danger: true,
          });
          if (!ok) return;

          session.dataWriteBlocked = false;
          replaceStateData(sanitized);
          if (session.pendingSaveTimer) {
            clearTimeout(session.pendingSaveTimer);
            session.pendingSaveTimer = null;
          }
          const saved = await persistStateToCloud();
          if (saved) {
            hideStorageErrorBanner();
            renderNewDayColors();
            renderAll();
            renderSettingsDialog();
            showToast("Backup restored & synced to cloud");
          }
        } catch {
          showToast("Could not parse backup JSON file");
        }
      };
      reader.onerror = () => showToast("Could not read backup file");
      reader.readAsText(file);
    });
  }

  // --- Share Sheet, WhatsApp Text & 1080x1350 Canvas Card ---
  function getBestCurrentE1RMs() {
    const bestMap = new Map(); // lowerName -> { name, e1rm }
    const entries = state.entries || {};
    Object.keys(entries).forEach((iso) => {
      const log = entries[iso] && entries[iso].workoutLog;
      if (!log || !Array.isArray(log.exercises)) return;
      log.exercises.forEach((ex) => {
        const cleanName = typeof ex.name === "string" ? ex.name.trim() : "";
        if (!cleanName) return;
        const key = cleanName.toLowerCase();
        (ex.sets || []).forEach((s) => {
          if (s.skipped || s.isWarmup) return;
          const est = calcE1RM(s.weightDone, s.repsDone);
          if (est === null) return;
          const existing = bestMap.get(key);
          if (!existing || est > existing.e1rm) {
            bestMap.set(key, { name: cleanName, e1rm: est });
          }
        });
      });
    });
    return Array.from(bestMap.values()).sort((a, b) => b.e1rm - a.e1rm);
  }

  function getWeeklySplitShareRows() {
    if (!Array.isArray(state.split) || state.split.length === 0) return [];
    const startDow = parseISODate(state.startDate).getDay();
    const days = state.repeatMode === "weekly" ? state.split.slice(0, 7) : state.split;
    return days.map((d, idx) => ({
      label: state.repeatMode === "weekly" ? WEEKDAYS_SHORT[(startDow + idx) % 7] : `Day ${idx + 1}`,
      name: d.name || "Workout",
      color: sanitizeHexColor(d.color),
      isRest: Boolean(d.isRest),
      exerciseCount: Array.isArray(d.exercises) ? d.exercises.length : 0,
    }));
  }

  let activeShareMode = "split"; // "split" | "weight" | "exercise"
  let activeShareExerciseName = "";

  function canvasToPdfBlob(canvas) {
    try {
      const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
      const b64 = dataUrl.split(",")[1];
      const binStr = atob(b64);
      const imgBytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) imgBytes[i] = binStr.charCodeAt(i);

      const pageW = 540;
      const pageH = Math.round((canvas.height / canvas.width) * pageW);
      const enc = new TextEncoder();
      const chunks = [];
      const offsets = [];
      let len = 0;

      const pushStr = (s) => {
        const b = enc.encode(s);
        chunks.push(b);
        len += b.length;
      };
      const pushBytes = (b) => {
        chunks.push(b);
        len += b.length;
      };

      pushStr("%PDF-1.4\n%\xFF\xFF\xFF\xFF\n");
      offsets.push(len);
      pushStr("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
      offsets.push(len);
      pushStr("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");
      offsets.push(len);
      pushStr(
        `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
      );
      offsets.push(len);
      pushStr(
        `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imgBytes.length} >>\nstream\n`
      );
      pushBytes(imgBytes);
      pushStr("\nendstream\nendobj\n");

      const contentStream = `q ${pageW} 0 0 ${pageH} 0 0 cm /Im0 Do Q\n`;
      offsets.push(len);
      pushStr(`5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`);

      const xrefOffset = len;
      pushStr(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`);
      offsets.forEach((off) => {
        pushStr(`${String(off).padStart(10, "0")} 00000 n \n`);
      });
      pushStr(
        `trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`
      );

      return new Blob(chunks, { type: "application/pdf" });
    } catch {
      return null;
    }
  }

  function openShareSheet(mode = "split", exerciseName = "") {
    activeShareMode = mode === "weight" || mode === "exercise" || mode === "calories" ? mode : "split";
    activeShareExerciseName = activeShareMode === "exercise" ? String(exerciseName || activeInfoExerciseName || "") : "";

    const titleEl = document.getElementById("shareSheetTitle");
    if (titleEl) {
      titleEl.textContent =
        activeShareMode === "weight"
          ? "Share Weight Graph"
          : activeShareMode === "calories"
          ? "Share Daily Calories Eaten"
          : activeShareMode === "exercise" && activeShareExerciseName
          ? `Share ${activeShareExerciseName}`
          : "Share Progress";
    }
    if (el.shareExportSplitBtn) {
      el.shareExportSplitBtn.hidden = activeShareMode !== "split";
    }

    currentShareText = buildShareText(activeShareMode, activeShareExerciseName);
    el.shareTextPreview.textContent = currentShareText;

    // Pre-generate 1080x1350 card & PDF file when the sheet opens
    shareImageBlob = null;
    shareImageFile = null;
    ++shareRenderToken;
    el.shareImageBtn.disabled = true;
    el.shareImageBtnText.textContent = "Preparing PDF…";

    drawShareCardCanvas(el.sharePreviewCanvas);

    const pdfBlob = canvasToPdfBlob(el.sharePreviewCanvas);
    shareImageBlob = pdfBlob;
    if (pdfBlob) {
      try {
        shareImageFile = new File([pdfBlob], getSharePdfFilename(), { type: "application/pdf" });
      } catch {
        shareImageFile = null;
      }
    }
    el.shareImageBtn.disabled = !pdfBlob;
    el.shareImageBtnText.textContent = "Save as PDF";

    openModal(el.shareSheetDialog);
  }

  if (el.shareSplitViewBtn) el.shareSplitViewBtn.addEventListener("click", () => openShareSheet("split"));
  if (el.shareHistoryBtn) el.shareHistoryBtn.addEventListener("click", () => openShareSheet("split"));
  if (el.shareProgressViewBtn) el.shareProgressViewBtn.addEventListener("click", () => openShareSheet("weight"));
  if (el.shareExerciseStatsBtn) {
    el.shareExerciseStatsBtn.addEventListener("click", () => openShareSheet("exercise", activeInfoExerciseName));
  }
  if (el.e1rmChartShareBtn) {
    el.e1rmChartShareBtn.addEventListener("click", () => openShareSheet("exercise", activeInfoExerciseName));
  }

  if (el.closeShareSheetBtn) {
    el.closeShareSheetBtn.addEventListener("click", () => closeModal(el.shareSheetDialog));
  }
  if (el.shareSheetDialog) {
    el.shareSheetDialog.addEventListener("click", (e) => {
      if (e.target === el.shareSheetDialog) closeModal(el.shareSheetDialog);
    });
  }

  // Native Share — MUST invoke navigator.share directly from tap (no await before it)
  if (el.shareNativeBtn) {
    el.shareNativeBtn.addEventListener("click", () => {
      const shareText = currentShareText || buildShareText();
      const shareTitle = session.currentUser ? `P-lift — ${session.currentUser.username}` : "P-lift";
      if (typeof navigator.share === "function") {
        try {
          const promise = navigator.share({ title: shareTitle, text: shareText });
          if (promise && typeof promise.catch === "function") {
            promise.catch((err) => {
              if (err && err.name === "AbortError") return;
              copyShareText(shareText);
            });
          }
          return;
        } catch (err) {
          if (err && err.name === "AbortError") return;
        }
      }
      copyShareText(shareText);
    });
  }

  if (el.shareCopyTextBtn) {
    el.shareCopyTextBtn.addEventListener("click", () => {
      copyShareText(currentShareText || buildShareText());
    });
  }

  if (el.shareImageBtn) {
    el.shareImageBtn.addEventListener("click", () => {
      if (!shareImageBlob) {
        showToast("Preparing image, please try again");
        return;
      }
      if (shareImageFile && typeof navigator.canShare === "function" && typeof navigator.share === "function") {
        let canShareFiles = false;
        try {
          canShareFiles = Boolean(navigator.canShare({ files: [shareImageFile] }));
        } catch {
          canShareFiles = false;
        }
        if (canShareFiles) {
          try {
            const promise = navigator.share({
              files: [shareImageFile],
              title: session.currentUser ? `P-lift — ${session.currentUser.username}` : "P-lift",
            });
            if (promise && typeof promise.catch === "function") {
              promise.catch((err) => {
                if (err && err.name === "AbortError") return;
                downloadShareImage();
              });
            }
            return;
          } catch (err) {
            if (err && err.name === "AbortError") return;
          }
        }
      }
      downloadShareImage();
    });
  }

  if (el.shareExportSplitBtn) {
    el.shareExportSplitBtn.addEventListener("click", exportCurrentSplitJson);
  }

  const splitActionsMoreBtn = document.getElementById("splitActionsMoreBtn");
  if (splitActionsMoreBtn) {
    let splitActionsExpanded = false;
    splitActionsMoreBtn.addEventListener("click", () => {
      splitActionsExpanded = !splitActionsExpanded;
      splitActionsMoreBtn.setAttribute("aria-expanded", String(splitActionsExpanded));
      splitActionsMoreBtn.textContent = splitActionsExpanded ? "Less" : "More +2";
      document.querySelectorAll("#splitHeaderActions .split-extra-action").forEach((btn) => {
        btn.hidden = !splitActionsExpanded;
      });
    });
  }

  if (el.welcomeGetStartedBtn && el.welcomeDialog) {
    el.welcomeGetStartedBtn.addEventListener("click", () => closeModal(el.welcomeDialog));
  }
  if (el.welcomeDialog) {
    el.welcomeDialog.addEventListener("click", (e) => {
      if (e.target === el.welcomeDialog) closeModal(el.welcomeDialog);
    });
  }

  // --- First-Time User Onboarding & Interactive 4-Step Tutorial (/welcome) ---
  const ONBOARDING_SPLIT_CHOICES = [
    {
      id: "fullbody",
      title: "Full Body (3 Days)",
      tag: "Best for beginners / 3 days",
      daysDesc: "Full Body A · Rest · Full Body B · Rest · Full Body C · Rest · Rest",
      splitName: "Full Body 3-Day",
    },
    {
      id: "ulr",
      title: "Upper / Lower / Rest",
      tag: "Best for balanced strength & size / 4 days",
      daysDesc: "Upper · Lower · Rest (repeating)",
      splitName: "Upper / Lower / Rest",
    },
    {
      id: "pplr",
      title: "Push / Pull / Legs / Rest",
      tag: "Best for balanced strength & size / 4–5 days",
      daysDesc: "Push · Pull · Legs · Rest (repeating)",
      splitName: "Push / Pull / Legs / Rest",
    },
    {
      id: "bro",
      title: "Bro Split (5 Days)",
      tag: "Best for targeted muscle focus / 5 days",
      daysDesc: "Chest · Back · Shoulders · Legs · Arms · Rest · Rest",
      splitName: "5-Day Bro Split",
    },
    {
      id: "ppl",
      title: "Push / Pull / Legs (6 Days)",
      tag: "Best for high-frequency hypertrophy / 6 days",
      daysDesc: "Push · Pull · Legs · Push · Pull · Legs · Rest",
      splitName: "Push / Pull / Legs 6-Day",
    },
    {
      id: "blank",
      title: "Start Blank",
      tag: "Best for custom schedules / build from scratch",
      daysDesc: "Empty split — add your own days & exercises anytime",
      splitName: "My Workout Split",
    },
  ];

  let onboardingActive = false;
  let onboardingIsRestart = false;
  let onboardingStage = "idle"; // "welcome" | "split" | "cal" | "lib" | "bmr" | "calories"
  let onboardingSelectedSplit = "pplr";
  let onboardingReturnPath = "/";
  let onboardingBmrUnit = "metric";
  let onboardingBmrSex = "male";

  function updateOnboardingBar(pill, label) {
    if (el.onboardingStepPill) el.onboardingStepPill.textContent = pill;
    if (el.onboardingStepLabel) el.onboardingStepLabel.textContent = label;
  }

  function setOnboardingScrollLock(locked) {
    document.documentElement.classList.toggle("onboarding-scroll-lock", Boolean(locked));
    document.body.classList.toggle("onboarding-scroll-lock", Boolean(locked));
  }

  function blockTutorialScrollEvent(e) {
    if (!onboardingActive) return;
    if (el.onboardingSpotlightBackdrop && !el.onboardingSpotlightBackdrop.hidden) {
      // Allow taps/holds on the tooltip buttons and Stop Tutorial bar on iOS Safari
      if (
        (el.onboardingTooltipCard && el.onboardingTooltipCard.contains(e.target)) ||
        (el.onboardingStopBar && el.onboardingStopBar.contains(e.target))
      ) {
        return;
      }
      e.preventDefault();
    }
  }

  function blockTutorialScrollKey(e) {
    if (!onboardingActive) return;
    if (el.onboardingSpotlightBackdrop && !el.onboardingSpotlightBackdrop.hidden) {
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(e.key)) {
        e.preventDefault();
      }
    }
  }

  window.addEventListener("wheel", blockTutorialScrollEvent, { passive: false });
  window.addEventListener("touchmove", blockTutorialScrollEvent, { passive: false });
  window.addEventListener("keydown", blockTutorialScrollKey, { passive: false });

  function hideAllOnboardingScreens() {
    setOnboardingScrollLock(false);
    if (el.onboardingOverlay) el.onboardingOverlay.hidden = true;
    if (el.onboardingWelcomeScreen) el.onboardingWelcomeScreen.hidden = true;
    if (el.onboardingSplitScreen) el.onboardingSplitScreen.hidden = true;
    if (el.onboardingBmrForm) el.onboardingBmrForm.hidden = true;
    if (el.onboardingSpotlightBackdrop) el.onboardingSpotlightBackdrop.hidden = true;
  }

  function positionSpotlight(targetEl) {
    if (!el.onboardingSpotlightRing || !el.onboardingSpotlightBackdrop) return;
    if (!targetEl) {
      el.onboardingSpotlightRing.style.display = "none";
      return;
    }
    const vpH = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    const vpW = window.visualViewport ? window.visualViewport.width : window.innerWidth;
    const barH = el.onboardingStopBar ? el.onboardingStopBar.getBoundingClientRect().height : 60;
    const tooltipH = el.onboardingTooltipCard ? el.onboardingTooltipCard.getBoundingClientRect().height : 150;
    const rect = targetEl.getBoundingClientRect();
    const pad = 8;
    const minTop = barH + 8;
    const maxBottom = Math.max(minTop + 80, vpH - tooltipH - 26);

    const top = Math.max(minTop, rect.top - pad);
    const left = Math.max(6, rect.left - pad);
    const width = Math.min(vpW - left - 6, rect.width + pad * 2);
    const rawBottom = rect.bottom + pad;
    const height = Math.max(64, Math.min(rawBottom, maxBottom) - top);

    el.onboardingSpotlightRing.style.display = "block";
    el.onboardingSpotlightRing.style.top = `${Math.round(top)}px`;
    el.onboardingSpotlightRing.style.left = `${Math.round(left)}px`;
    el.onboardingSpotlightRing.style.width = `${Math.round(width)}px`;
    el.onboardingSpotlightRing.style.height = `${Math.round(height)}px`;
  }

  function showOnboardingSpotlight({ stage, pill, label, eyebrow, title, body, dots, nextLabel, tab, targetSelector }) {
    onboardingStage = stage;
    hideAllOnboardingScreens();
    updateOnboardingBar(pill, label);

    if (tab) {
      setActiveTab(tab, true);
    }

    if (el.onboardingTooltipEyebrow) el.onboardingTooltipEyebrow.textContent = eyebrow;
    if (el.onboardingTooltipTitle) el.onboardingTooltipTitle.textContent = title;
    if (el.onboardingTooltipBody) el.onboardingTooltipBody.textContent = body;
    if (el.onboardingTooltipDots) el.onboardingTooltipDots.textContent = dots;
    if (el.onboardingTooltipNextBtn) el.onboardingTooltipNextBtn.textContent = nextLabel;

    if (el.onboardingSpotlightBackdrop) el.onboardingSpotlightBackdrop.hidden = false;

    const alignTarget = () => {
      if (!onboardingActive || onboardingStage !== stage) return;
      const target = targetSelector ? document.querySelector(targetSelector) : null;
      if (!target) {
        positionSpotlight(null);
        setOnboardingScrollLock(true);
        return;
      }
      setOnboardingScrollLock(false);
      const barH = el.onboardingStopBar ? el.onboardingStopBar.getBoundingClientRect().height : 60;
      const rect = target.getBoundingClientRect();
      const desiredTop = barH + 14;
      const scrollY = Math.max(0, (window.scrollY || window.pageYOffset || 0) + rect.top - desiredTop);
      window.scrollTo(0, scrollY);
      requestAnimationFrame(() => {
        if (!onboardingActive || onboardingStage !== stage) return;
        positionSpotlight(target);
        setOnboardingScrollLock(true);
      });
    };

    requestAnimationFrame(() => {
      alignTarget();
      setTimeout(alignTarget, 120);
    });
  }

  function renderOnboardingSplitOptions() {
    if (!el.onboardingSplitOptions) return;
    el.onboardingSplitOptions.textContent = "";

    const choices = [...ONBOARDING_SPLIT_CHOICES];
    if (onboardingIsRestart && Array.isArray(state.split) && state.split.length > 0) {
      choices.unshift({
        id: "keep",
        title: `Keep Current Split (${state.splitName})`,
        tag: "Recommended when replaying tutorial",
        daysDesc: `${state.split.length} day${state.split.length === 1 ? "" : "s"} already configured — no changes made`,
        splitName: state.splitName,
      });
      onboardingSelectedSplit = "keep";
    } else if (!choices.some((c) => c.id === onboardingSelectedSplit)) {
      onboardingSelectedSplit = "pplr";
    }

    choices.forEach((choice) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "onboarding-split-option";
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", String(choice.id === onboardingSelectedSplit));
      btn.dataset.splitId = choice.id;

      const top = document.createElement("div");
      top.className = "onboarding-split-top";

      const nameEl = document.createElement("span");
      nameEl.className = "onboarding-split-name";
      nameEl.textContent = choice.title;

      const tagEl = document.createElement("span");
      tagEl.className = "onboarding-split-tag";
      tagEl.textContent = choice.tag;

      top.append(nameEl, tagEl);

      const daysEl = document.createElement("span");
      daysEl.className = "onboarding-split-days";
      daysEl.textContent = choice.daysDesc;

      btn.append(top, daysEl);
      btn.addEventListener("click", () => {
        onboardingSelectedSplit = choice.id;
        el.onboardingSplitOptions.querySelectorAll(".onboarding-split-option").forEach((node) => {
          node.setAttribute("aria-checked", String(node.dataset.splitId === onboardingSelectedSplit));
        });
      });

      el.onboardingSplitOptions.appendChild(btn);
    });
  }

  function updateOnboardingBmrPreview() {
    const age = Math.max(13, Math.min(100, Number(el.obAgeInput ? el.obAgeInput.value : 24) || 24));
    const rawWeight = Math.max(20, Math.min(500, Number(el.obWeightInput ? el.obWeightInput.value : 75) || 75));
    const rawHeight = Math.max(48, Math.min(250, Number(el.obHeightInput ? el.obHeightInput.value : 178) || 178));
    const activity = Math.max(1.2, Math.min(2.5, Number(el.obActivitySelect ? el.obActivitySelect.value : 1.55) || 1.55));
    const goalDelta = Number(el.obGoalSelect ? el.obGoalSelect.value : 0) || 0;

    const { bmr: rawBmr, tdee: rawTdee, target } = computeCalorieMetrics(
      { unit: onboardingBmrUnit, sex: onboardingBmrSex, age, weight: rawWeight, height: rawHeight, activity, goalDelta },
      { minTarget: 1000 }
    );
    const bmr = Math.round(rawBmr);
    const tdee = Math.round(rawTdee);

    if (el.obPreviewBmr) el.obPreviewBmr.textContent = `${bmr.toLocaleString()} kcal`;
    if (el.obPreviewTdee) el.obPreviewTdee.textContent = `${tdee.toLocaleString()} kcal`;
    if (el.obPreviewTarget) el.obPreviewTarget.textContent = `${target.toLocaleString()} kcal`;
  }

  function openOnboardingBmrStep() {
    onboardingStage = "bmr";
    hideAllOnboardingScreens();
    updateOnboardingBar("Step 3 of 4", "BMR Calculator & Weight Baseline");

    const cp = state.calorieProfile || {};
    onboardingBmrUnit = cp.unit === "imperial" ? "imperial" : "metric";
    onboardingBmrSex = cp.sex === "female" ? "female" : "male";

    if (el.obUnitMetricBtn) el.obUnitMetricBtn.setAttribute("aria-checked", String(onboardingBmrUnit === "metric"));
    if (el.obUnitImperialBtn) el.obUnitImperialBtn.setAttribute("aria-checked", String(onboardingBmrUnit === "imperial"));
    if (el.obSexMaleBtn) el.obSexMaleBtn.setAttribute("aria-checked", String(onboardingBmrSex === "male"));
    if (el.obSexFemaleBtn) el.obSexFemaleBtn.setAttribute("aria-checked", String(onboardingBmrSex === "female"));

    if (el.obWeightLabel) el.obWeightLabel.textContent = onboardingBmrUnit === "imperial" ? "Weight (lb)" : "Weight (kg)";
    if (el.obHeightLabel) el.obHeightLabel.textContent = onboardingBmrUnit === "imperial" ? "Height (in)" : "Height (cm)";
    if (el.obAgeInput) el.obAgeInput.value = String(cp.age || 24);
    if (el.obWeightInput) el.obWeightInput.value = String(cp.weight || (onboardingBmrUnit === "imperial" ? 165 : 75));
    if (el.obHeightInput) el.obHeightInput.value = String(cp.height || (onboardingBmrUnit === "imperial" ? 70 : 178));
    if (el.obActivitySelect) el.obActivitySelect.value = String(cp.activity || 1.55);
    if (el.obGoalSelect) el.obGoalSelect.value = String(cp.goalDelta || 0);

    updateOnboardingBmrPreview();

    if (el.onboardingOverlay) el.onboardingOverlay.hidden = false;
    if (el.onboardingBmrForm) el.onboardingBmrForm.hidden = false;
  }

  let pendingIosInstallPrompt = false;

  function isIosNotStandalone() {
    const ua = navigator.userAgent || "";
    const isIos = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const isStandalone = Boolean(window.navigator.standalone) || window.matchMedia("(display-mode: standalone)").matches;
    return isIos && !isStandalone;
  }

  function maybeShowIosInstallPrompt() {
    if (!pendingIosInstallPrompt) return;
    pendingIosInstallPrompt = false;
    if (!isIosNotStandalone()) return;
    const dlg = document.getElementById("iosInstallDialog");
    if (dlg) openModal(dlg);
  }

  const iosInstallDialogEl = document.getElementById("iosInstallDialog");
  const closeIosInstallBtn = document.getElementById("closeIosInstallBtn");
  const doneIosInstallBtn = document.getElementById("doneIosInstallBtn");
  if (closeIosInstallBtn && iosInstallDialogEl) {
    closeIosInstallBtn.addEventListener("click", () => closeModal(iosInstallDialogEl));
  }
  if (doneIosInstallBtn && iosInstallDialogEl) {
    doneIosInstallBtn.addEventListener("click", () => closeModal(iosInstallDialogEl));
  }
  if (iosInstallDialogEl) {
    iosInstallDialogEl.addEventListener("click", (e) => {
      if (e.target === iosInstallDialogEl) closeModal(iosInstallDialogEl);
    });
  }

  function startOnboardingFlow({ isRestart = false } = {}) {
    onboardingActive = true;
    onboardingIsRestart = Boolean(isRestart);
    if (!isRestart) {
      pendingIosInstallPrompt = true;
    }
    onboardingStage = "welcome";

    const curPath = window.location.pathname === "/settings" ? "/" : window.location.pathname;
    if (curPath === "/ui2" || curPath.startsWith("/ui2/")) {
      onboardingReturnPath = "/ui2";
    } else if (curPath !== "/welcome" && !curPath.startsWith("/welcome/")) {
      onboardingReturnPath = curPath;
    }

    if (window.location.pathname !== "/welcome") {
      try {
        window.history.pushState({ onboarding: true }, "", "/welcome");
      } catch {
        // Ignore history errors in restricted frames
      }
    }

    document.body.classList.add("has-onboarding-bar");
    if (el.onboardingStopBar) el.onboardingStopBar.hidden = false;
    updateOnboardingBar("Welcome", "P-lift Guided Setup");

    hideAllOnboardingScreens();
    if (el.onboardingModalTitle) {
      const uname = session.currentUser && session.currentUser.username ? session.currentUser.username : "";
      el.onboardingModalTitle.textContent = uname ? `Welcome to P-lift, ${uname}!` : "Welcome to P-lift!";
    }
    if (el.onboardingOverlay) el.onboardingOverlay.hidden = false;
    if (el.onboardingWelcomeScreen) el.onboardingWelcomeScreen.hidden = false;
  }

  async function stopOnboardingFlow({ completed = true, dismissed = false } = {}) {
    onboardingActive = false;
    onboardingStage = "idle";
    hideAllOnboardingScreens();
    if (el.onboardingStopBar) el.onboardingStopBar.hidden = true;
    document.body.classList.remove("has-onboarding-bar");

    if (completed) state.onboardingCompleted = true;
    if (dismissed) state.tutorialDismissed = true;

    if (window.location.pathname === "/welcome" || window.location.pathname.startsWith("/welcome/")) {
      try {
        window.history.pushState(null, "", onboardingReturnPath || "/");
      } catch {
        // Ignore history errors
      }
    }

    await router.restore();
    await persistStateToCloud();

    if (dismissed) {
      showToast("Tutorial stopped — you can replay it anytime in Settings.", 3200);
    } else if (completed) {
      showToast("Setup complete! Welcome to P-lift.", 3200);
    }

    setTimeout(() => {
      maybeShowIosInstallPrompt();
    }, 350);
  }

  if (el.onboardingStopBtn) {
    attachHoldToDelete(
      el.onboardingStopBtn,
      () => {
        stopOnboardingFlow({ completed: true, dismissed: true });
      },
      { label: "Hold to exit", durationMs: 850 }
    );
  }

  if (el.onboardingStartBtn) {
    el.onboardingStartBtn.addEventListener("click", () => {
      onboardingStage = "split";
      hideAllOnboardingScreens();
      updateOnboardingBar("Step 1 of 4", "Choose Your Workout Split");
      renderOnboardingSplitOptions();
      if (el.onboardingOverlay) el.onboardingOverlay.hidden = false;
      if (el.onboardingSplitScreen) el.onboardingSplitScreen.hidden = false;
    });
  }

  if (el.onboardingSaveSplitBtn) {
    el.onboardingSaveSplitBtn.addEventListener("click", async () => {
      const choiceId = onboardingSelectedSplit;
      if (choiceId !== "keep") {
        if (choiceId === "blank") {
          state.splitName = "My Workout Split";
          state.split = [];
          state.repeatMode = "continuous";
        } else if (PRESETS[choiceId]) {
          const preset = PRESETS[choiceId];
          const meta = ONBOARDING_SPLIT_CHOICES.find((c) => c.id === choiceId);
          state.splitName = meta ? meta.splitName : "My Workout Split";
          state.repeatMode = preset.mode || "continuous";
          state.startDate = toISODate(new Date());
          state.split = preset.days.map((d) => ({
            ...d,
            id: makeId(),
            muscleGroups: createStarterMuscleGroups(d.name),
            exercises: createStarterExercises(d.name),
          }));
        }
        renderAll();
        await persistStateToCloud();
      }

      // Advance to Step 2A: Calendar Spotlight
      showOnboardingSpotlight({
        stage: "cal",
        pill: "Step 2 of 4",
        label: "Calendar & Workout Logging",
        eyebrow: "Step 2A · Calendar",
        title: "Your Training Calendar",
        body: "See your scheduled split days week-by-week or monthly, tap 'Start Today Workout' for full-screen set logging & rest timers, track streaks, and tap any past day to review history.",
        dots: "Tour 1 / 2",
        nextLabel: "Next: Exercise Library →",
        tab: "calendar",
        targetSelector: "#calendarPanel .calendar-header",
      });
    });
  }

  if (el.onboardingTooltipNextBtn) {
    el.onboardingTooltipNextBtn.addEventListener("click", () => {
      if (onboardingStage === "cal") {
        showOnboardingSpotlight({
          stage: "lib",
          pill: "Step 2 of 4",
          label: "Exercise Library & Swaps",
          eyebrow: "Step 2B · Exercise Library",
          title: "110+ Exercises & Muscle Map",
          body: "Browse by muscle group, search any movement, add your own custom exercises, tap '+' to add or swap lifts into your split, and tap 'i' to view Estimated 1RM progress charts.",
          dots: "Tour 2 / 2",
          nextLabel: "Next: BMR Setup →",
          tab: "exercises",
          targetSelector: "#exercisesPanel .exercises-header",
        });
      } else if (onboardingStage === "lib") {
        openOnboardingBmrStep();
      } else if (onboardingStage === "calories") {
        stopOnboardingFlow({ completed: true, dismissed: false });
      }
    });
  }

  if (el.obUnitMetricBtn && el.obUnitImperialBtn) {
    const switchObUnit = (nextUnit) => {
      if (onboardingBmrUnit === nextUnit) return;
      const curW = Number(el.obWeightInput.value) || 75;
      const curH = Number(el.obHeightInput.value) || 178;
      if (nextUnit === "imperial") {
        el.obWeightInput.value = String(Math.round(curW * 2.20462 * 2) / 2);
        el.obHeightInput.value = String(Math.round((curH / 2.54) * 2) / 2);
      } else {
        el.obWeightInput.value = String(Math.round((curW / 2.20462) * 2) / 2);
        el.obHeightInput.value = String(Math.round(curH * 2.54 * 2) / 2);
      }
      onboardingBmrUnit = nextUnit;
      el.obUnitMetricBtn.setAttribute("aria-checked", String(nextUnit === "metric"));
      el.obUnitImperialBtn.setAttribute("aria-checked", String(nextUnit === "imperial"));
      if (el.obWeightLabel) el.obWeightLabel.textContent = nextUnit === "imperial" ? "Weight (lb)" : "Weight (kg)";
      if (el.obHeightLabel) el.obHeightLabel.textContent = nextUnit === "imperial" ? "Height (in)" : "Height (cm)";
      updateOnboardingBmrPreview();
    };
    el.obUnitMetricBtn.addEventListener("click", () => switchObUnit("metric"));
    el.obUnitImperialBtn.addEventListener("click", () => switchObUnit("imperial"));
  }

  if (el.obSexMaleBtn && el.obSexFemaleBtn) {
    el.obSexMaleBtn.addEventListener("click", () => {
      onboardingBmrSex = "male";
      el.obSexMaleBtn.setAttribute("aria-checked", "true");
      el.obSexFemaleBtn.setAttribute("aria-checked", "false");
      updateOnboardingBmrPreview();
    });
    el.obSexFemaleBtn.addEventListener("click", () => {
      onboardingBmrSex = "female";
      el.obSexMaleBtn.setAttribute("aria-checked", "false");
      el.obSexFemaleBtn.setAttribute("aria-checked", "true");
      updateOnboardingBmrPreview();
    });
  }

  [el.obAgeInput, el.obWeightInput, el.obHeightInput, el.obActivitySelect, el.obGoalSelect].forEach((node) => {
    if (node) {
      node.addEventListener("input", updateOnboardingBmrPreview);
      node.addEventListener("change", updateOnboardingBmrPreview);
    }
  });

  if (el.onboardingBmrForm) {
    el.onboardingBmrForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const age = Math.max(13, Math.min(100, Number(el.obAgeInput.value) || 24));
      const weight = Math.max(20, Math.min(500, Number(el.obWeightInput.value) || 75));
      const height = Math.max(48, Math.min(250, Number(el.obHeightInput.value) || 178));
      const activity = Math.max(1.2, Math.min(2.5, Number(el.obActivitySelect.value) || 1.55));
      const goalDelta = Number(el.obGoalSelect.value) || 0;

      state.unit = onboardingBmrUnit === "imperial" ? "lb" : "kg";
      state.calorieProfile = {
        ...state.calorieProfile,
        unit: onboardingBmrUnit,
        sex: onboardingBmrSex,
        age,
        weight,
        height,
        activity,
        goalDelta,
        customTarget: null,
        bmrConfigured: true,
      };

      // Auto-populate Weight Tracker baseline directly from BMR weight
      const todayStr = toISODate(new Date());
      state.startingWeight = weight;
      state.weightStartDate = todayStr;
      if (state.goalWeight == null) {
        const deltaStep = state.unit === "lb" ? 10 : 5;
        state.goalWeight =
          goalDelta < 0
            ? Math.max(20, Math.round((weight - deltaStep) * 10) / 10)
            : goalDelta > 0
            ? Math.round((weight + deltaStep) * 10) / 10
            : weight;
      }
      if (!Array.isArray(state.weightLogs)) state.weightLogs = [];
      const existingToday = state.weightLogs.find((w) => w.date === todayStr);
      if (!existingToday) {
        state.weightLogs.push({ id: makeId(), date: todayStr, weight, note: "Starting baseline" });
        state.weightLogs.sort((a, b) => a.date.localeCompare(b.date));
      }

      renderAll();
      await persistStateToCloud();

      // Advance to Step 4: Calorie Tracking Mini-Tutorial
      const isUi2 = document.documentElement.dataset.ui === "v2";
      showOnboardingSpotlight({
        stage: "calories",
        pill: "Step 4 of 4",
        label: "Calorie & Macro Tracking",
        eyebrow: "Step 4 · Daily Calories",
        title: "Track Your Daily Rings & Food",
        body: "Watch your Calories, Protein, Carbs, and Fat gauges update live as you eat. Use the quick-log form below to enter any meal, or tap foods from the Lebanese, Worldwide, Sauces, and Custom libraries.",
        dots: "Final Step",
        nextLabel: "Finish Tutorial ✓",
        tab: "calories",
        targetSelector: isUi2 ? "#ui2CaloriesHero" : "#foodTrackerSection .intake-summary-grid",
      });
    });
  }

  const repositionActiveSpotlight = () => {
    if (!onboardingActive) return;
    if (onboardingStage === "cal") positionSpotlight(document.querySelector("#calendarPanel .calendar-header"));
    else if (onboardingStage === "lib") positionSpotlight(document.querySelector("#exercisesPanel .exercises-header"));
    else if (onboardingStage === "calories") {
      const isUi2 = document.documentElement.dataset.ui === "v2";
      positionSpotlight(document.querySelector(isUi2 ? "#ui2CaloriesHero" : "#foodTrackerSection .intake-summary-grid"));
    }
  };
  window.addEventListener("resize", repositionActiveSpotlight);
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", repositionActiveSpotlight);
  }

  // --- Settings: Restart Tutorial + Full App Tutorial (PDF) ---
  function loadImageForPdf(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  function drawRoundedRectPdf(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function wrapCanvasLines(ctx, text, maxW) {
    const words = String(text || "").split(" ");
    const lines = [];
    let cur = "";
    words.forEach((word) => {
      const test = cur ? `${cur} ${word}` : word;
      if (ctx.measureText(test).width > maxW && cur) {
        lines.push(cur);
        cur = word;
      } else {
        cur = test;
      }
    });
    if (cur) lines.push(cur);
    return lines;
  }

  function buildMultiPageJpegPdfBlob(jpegPages, pageW = 595, pageH = 842) {
    const enc = new TextEncoder();
    const parts = [];
    let offset = 0;
    const pushStr = (s) => {
      const b = enc.encode(s);
      parts.push(b);
      offset += b.length;
    };
    const pushBytes = (bytes) => {
      parts.push(bytes);
      offset += bytes.length;
    };

    const offsets = [0]; // 1-indexed object offsets
    const addObj = (id, bodyBuilder) => {
      offsets[id] = offset;
      pushStr(`${id} 0 obj\n`);
      bodyBuilder();
      pushStr(`\nendobj\n`);
    };

    pushStr("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");

    const pageIds = [];
    let nextId = 3; // 1 = Catalog, 2 = Pages
    const pageMeta = jpegPages.map((jp) => {
      const imgId = nextId++;
      const contentId = nextId++;
      const pageId = nextId++;
      pageIds.push(pageId);
      return { ...jp, imgId, contentId, pageId };
    });

    addObj(1, () => pushStr(`<< /Type /Catalog /Pages 2 0 R >>`));
    addObj(2, () => pushStr(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`));

    pageMeta.forEach((m) => {
      addObj(m.imgId, () => {
        pushStr(
          `<< /Type /XObject /Subtype /Image /Width ${m.w} /Height ${m.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${m.bytes.length} >>\nstream\n`
        );
        pushBytes(m.bytes);
        pushStr(`\nendstream`);
      });

      const streamStr = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;
      addObj(m.contentId, () => {
        pushStr(`<< /Length ${streamStr.length} >>\nstream\n${streamStr}endstream`);
      });

      addObj(m.pageId, () => {
        pushStr(
          `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 ${m.imgId} 0 R >> >> /Contents ${m.contentId} 0 R >>`
        );
      });
    });

    const totalObjs = nextId;
    const xrefStart = offset;
    pushStr(`xref\n0 ${totalObjs}\n0000000000 65535 f \n`);
    for (let i = 1; i < totalObjs; i++) {
      pushStr(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
    }
    pushStr(`trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`);

    return new Blob(parts, { type: "application/pdf" });
  }

  async function canvasToJpegEntry(canvas) {
    const dataUrl = canvas.toDataURL("image/jpeg", 0.86);
    const b64 = dataUrl.split(",")[1];
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes, w: canvas.width, h: canvas.height };
  }

  async function buildFullTutorialPdfBlob() {
    const W = 1190;
    const H = 1684;
    const TOTAL_PAGES = 5;

    const [logoImg, heroImg, calImg, splitImg, weightImg, musclesImg, caloriesImg, aiCoachImg] = await Promise.all([
      loadImageForPdf("/logo.png?v=2"),
      loadImageForPdf("/assets/welcome/hero-showcase.png?v=6"),
      loadImageForPdf("/photodemo/02a-calendar-january-month.png"),
      loadImageForPdf("/photodemo/03b-gym-split-expanded.png"),
      loadImageForPdf("/assets/welcome/weight-preview.png?v=5"),
      loadImageForPdf("/assets/welcome/muscles-preview.png?v=5"),
      loadImageForPdf("/assets/welcome/calories-preview.png?v=5"),
      loadImageForPdf("/assets/welcome/ai-coach-preview.png?v=2"),
    ]);

    const makePage = (pageNum, totalPages, eyebrow, title) => {
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d");

      // Pitch-black OLED background with subtle neon-purple ambient top glow
      ctx.fillStyle = "#06070c";
      ctx.fillRect(0, 0, W, H);
      const glow = ctx.createRadialGradient(W * 0.5, 0, 40, W * 0.5, 0, 680);
      glow.addColorStop(0, "rgba(180, 167, 255, 0.22)");
      glow.addColorStop(1, "rgba(6, 7, 12, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, 680);

      // Header bar
      if (logoImg) {
        ctx.save();
        drawRoundedRectPdf(ctx, 56, 46, 52, 52, 13);
        ctx.clip();
        ctx.drawImage(logoImg, 56, 46, 52, 52);
        ctx.restore();
      }
      ctx.fillStyle = "#b4a7ff";
      ctx.font = '800 18px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText(eyebrow.toUpperCase(), 124, 66);
      ctx.fillStyle = "#ffffff";
      ctx.font = '800 34px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText(title, 124, 102);

      // Divider line
      ctx.fillStyle = "rgba(180, 167, 255, 0.28)";
      ctx.fillRect(56, 124, W - 112, 2);

      // Footer
      ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
      ctx.fillRect(56, H - 72, W - 112, 1);
      ctx.fillStyle = "#7c8499";
      ctx.font = '600 18px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText("P-lift Fitness & Nutrition Tracker  •  https://p-lift.web.app", 56, H - 36);
      ctx.textAlign = "right";
      ctx.fillText(`Page ${pageNum} of ${totalPages}`, W - 56, H - 36);
      ctx.textAlign = "left";

      return { canvas, ctx };
    };

    const drawFramedShot = (ctx, img, x, y, w, h) => {
      if (!img) return;
      drawRoundedRectPdf(ctx, x, y, w, h, 20);
      ctx.fillStyle = "#0e1017";
      ctx.fill();
      ctx.strokeStyle = "rgba(180, 167, 255, 0.34)";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.save();
      drawRoundedRectPdf(ctx, x + 6, y + 6, w - 12, h - 12, 15);
      ctx.clip();
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      const scale = Math.min((w - 12) / iw, (h - 12) / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      const dx = x + (w - dw) / 2;
      const dy = y + (h - dh) / 2;
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
    };

    const drawSection = (ctx, x, y, maxW, heading, bullets) => {
      ctx.fillStyle = "#d6cfff";
      ctx.font = '800 26px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText(heading, x, y);
      y += 14;
      ctx.fillStyle = "rgba(180, 167, 255, 0.22)";
      ctx.fillRect(x, y, maxW, 2);
      y += 30;

      ctx.fillStyle = "#d7dce8";
      ctx.font = '500 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      bullets.forEach((b) => {
        const lines = wrapCanvasLines(ctx, `•  ${b}`, maxW);
        lines.forEach((ln) => {
          ctx.fillText(ln, x, y);
          y += 28;
        });
        y += 8;
      });
      return y;
    };

    const jpegPages = [];

    // PAGE 1 — Cover & Hero Showcase
    {
      const { canvas, ctx } = makePage(1, TOTAL_PAGES, "Official Illustrated Manual", "P-lift Complete App Tutorial");
      drawFramedShot(ctx, heroImg || caloriesImg, 56, 156, W - 112, 608);

      let y = 816;
      y = drawSection(ctx, 56, y, W - 112, "What's Inside This Guide", [
        "Page 2 — Gym Splits, Hold-to-Reorder Drag Handles, Calendar & Daily Workout Streaks",
        "Page 3 — Expanded 187+ Exercise Library, Purple Muscle Map & Estimated 1RM Tracking",
        "Page 4 — Glowing Calorie & Macro Rings, Daily Intake Graph, BMR & Adaptive Weight Curve",
        "Page 5 — Optional Sets Distribution Radar & Multi-Provider AI Coach (BYOK)",
      ]);
      y += 18;
      drawSection(ctx, 56, y, W - 112, "Quick Start & Modes", [
        "UI 2.0 (OLED Dark) is the default base experience on '/'. Switch anytime between Dark OLED and Bright Mode in Settings.",
        "Customize your floating bottom bar in Settings -> Floating Tab Bar Items (scrolls horizontally when more than 5 tabs are enabled).",
        "On iPhone Safari, tap Share -> Add to Home Screen -> Add to install P-lift as a full-screen offline-ready app.",
        "All workouts, splits, foods, and weigh-ins sync privately to your Firebase Cloud account with JSON backup/restore in Settings.",
      ]);
      jpegPages.push(await canvasToJpegEntry(canvas));
    }

    // PAGE 2 — Gym Splits, Calendar & Streaks
    {
      const { canvas, ctx } = makePage(2, TOTAL_PAGES, "Section 1 & 2", "Gym Splits, Calendar & Streaks");
      const textW = 630;
      let y = 186;
      y = drawSection(ctx, 56, y, textW, "1. Gym Splits & Hold-to-Reorder", [
        "Header collapses neatly into Add New Cycle, Preset Cycles, and More +2 (Import JSON & Share PDF).",
        "Tap any split day to expand it; tap Edit to customize exercises, sets, rep/weight goals, and per-exercise coaching notes.",
        "Use the 6-dot grip handle to hold & drag split days (with a smooth 1-second cooldown between swaps to prevent accidental shuffling).",
        "Collapse individual exercises with the chevron button to show only the name and set count.",
        "Choose Cycle Repetition: 'After last day' (continuous loop) or 'Every week' (fixed weekdays).",
      ]);
      y += 20;
      drawSection(ctx, 56, y, textW, "2. Calendar, Streaks & Push-to-Hold", [
        "Toggle smoothly between Week and Month views. Completed days show a green check; missed past days are marked Skipped.",
        "Dates before your account sign-up show 'No data' and never count against your streak.",
        "Consecutive completed workouts build your Streak (up to 3 consecutive rest days allowed; 4+ resets the streak).",
        "Tap any day to log sets, edit notes, or swap days. Reset day, Start workout, Cancel, and Create temporary split use push-to-hold protection.",
      ]);

      drawFramedShot(ctx, splitImg || heroImg, 720, 170, 414, 650);
      drawFramedShot(ctx, calImg || heroImg, 720, 845, 414, 650);
      jpegPages.push(await canvasToJpegEntry(canvas));
    }

    // PAGE 3 — Exercise Library, Muscle Map & Estimated 1RM
    {
      const { canvas, ctx } = makePage(3, TOTAL_PAGES, "Section 3 & 4", "Exercise Library & Estimated 1RM");
      const textW = 630;
      let y = 186;
      y = drawSection(ctx, 56, y, textW, "3. Expanded 187+ Exercise Library & Muscle Map", [
        "Browse 187+ exercises organized across 13 muscle groups. Filter via pills (tap More to reveal all groups) or search instantly.",
        "Tap directly on the purple Front/Back anatomy map to isolate primary and secondary muscles visually.",
        "Add unlimited custom exercises with primary and secondary muscle groups.",
        "Tap '+' on any exercise card to add or swap it into any day of your active split.",
      ]);
      y += 20;
      drawSection(ctx, 56, y, textW, "4. Estimated 1RM & Progress Tracking", [
        "Tap the 'i' button on any exercise to inspect execution history and Epley Estimated 1RM progress: w x (1 + reps / 30).",
        "Set your expected progression rate per cycle to overlay a target slope against your real logged strength curve.",
        "Tap Fullscreen on any chart for an edge-to-edge view, or tap Share to export a crisp exercise progress card & PDF.",
        "Your live e1RM trends automatically sync with the optional AI Coach whenever P-lift context is enabled.",
      ]);

      drawFramedShot(ctx, musclesImg || heroImg, 720, 190, 414, 896);
      jpegPages.push(await canvasToJpegEntry(canvas));
    }

    // PAGE 4 — Calories Rings, Intake Graph, BMR & Adaptive Weight Projections
    {
      const { canvas, ctx } = makePage(4, TOTAL_PAGES, "Section 5 & 6", "Calories, BMR & Weight Tracker");
      let y = 184;
      y = drawSection(ctx, 56, y, W - 112, "5. Glowing Calorie & Macro Rings + Daily Intake Graph", [
        "The Calories ring dynamically shifts from Green -> Orange -> Red as your remaining kcals drop; the center kcal number matches the ring color.",
        "Protein (purple), Carbs (cyan), and Fats (amber) emit a subtle halo glow and turn bright red when over their daily limit.",
        "Tap the pencil icon to edit your BMR Calculator anytime (always unlocked); tap Done to return to the rings.",
        "Tap the Graph button next to Clear day to view 4 colored lines per day (Calories, Protein, Carbs, Fats as % of target) and Share as a PDF card.",
        "Log meals quickly with the bottom form or browse Lebanese, Worldwide, Sauces & Seasoning, and Custom libraries.",
      ]);

      drawFramedShot(ctx, caloriesImg || heroImg, 56, y + 18, 420, 890);
      drawFramedShot(ctx, weightImg || heroImg, 514, y + 18, 420, 890);

      // Right-hand Weight callout card
      drawRoundedRectPdf(ctx, 960, y + 18, 174, 890, 20);
      ctx.fillStyle = "rgba(180, 167, 255, 0.08)";
      ctx.fill();
      ctx.strokeStyle = "rgba(180, 167, 255, 0.28)";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "#d6cfff";
      ctx.font = '800 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillText("Adaptive", 982, y + 72);
      ctx.fillText("Weight", 982, y + 98);
      ctx.fillStyle = "#cfd5e3";
      ctx.font = '500 17px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      const tips = [
        "Goal Progress shows Starting, Current, Total Change & To Goal.",
        "Projected curve holds your constant deficit while adapting BMR & metabolism daily.",
        "Tap Fullscreen on any chart to fill your phone screen.",
        "Tap Share to export clean progress cards & PDFs.",
      ];
      let ty = y + 148;
      tips.forEach((tip) => {
        wrapCanvasLines(ctx, tip, 134).forEach((ln) => {
          ctx.fillText(ln, 982, ty);
          ty += 24;
        });
        ty += 18;
      });

      jpegPages.push(await canvasToJpegEntry(canvas));
    }

    // PAGE 5 — Optional Sets Distribution Radar & AI Coach
    {
      const { canvas, ctx } = makePage(5, TOTAL_PAGES, "Section 7 & 8 · Optional Features", "Sets Distribution & AI Coach");
      const textW = 630;
      let y = 186;
      y = drawSection(ctx, 56, y, textW, "7. Sets Distribution Radar (Optional)", [
        "Hidden by default to keep your bottom bar focused — enable anytime in Settings -> Floating Tab Bar Items (Sets[beta]).",
        "Visualizes your weekly working sets across 6 major muscle groups (Chest, Back, Shoulders, Arms, Legs, Core) on a hexagonal radar chart.",
        "Switch timeframes across 7d, 1M, 3M, 6M, 1Y, and All to inspect volume balance and average sets per workout.",
        "Smart Neglected Muscle & Possible Overtraining warnings trigger only after a full split cycle (never warning under 15 sets/week).",
      ]);
      y += 22;
      drawSection(ctx, 56, y, textW, "8. AI Coach — Multi-Provider BYOK (Optional)", [
        "Enable in Settings -> Floating Tab Bar Items (AI Coach[beta]) or via AI Coach Settings.",
        "Bring your own API key from Google Gemini (free tier at aistudio.google.com), OpenAI, Anthropic (Claude), OpenRouter, Groq, DeepSeek, xAI, Mistral, or custom endpoints.",
        "AI keys stay in this tab until reload or sign-out. Chat history is saved locally for your account.",
        "Auto Waterfall Fallback automatically picks the strongest available model and seamlessly switches on rate limits (429/503) with smart cooldowns.",
        "Keep 'Allow P-lift context' enabled so your coach references your live split, recent lifts, e1RMs, Sets Distribution, weight trend, and macros.",
      ]);

      drawFramedShot(ctx, aiCoachImg || heroImg, 720, 190, 414, 896);
      jpegPages.push(await canvasToJpegEntry(canvas));
    }

    return buildMultiPageJpegPdfBlob(jpegPages, 595, 842);
  }

  if (el.settingsRestartTutorialBtn) {
    el.settingsRestartTutorialBtn.addEventListener("click", () => {
      if (el.settingsDialog && el.settingsDialog.open) closeModal(el.settingsDialog);
      startOnboardingFlow({ isRestart: true });
    });
  }

  async function downloadFullTutorialPdf() {
    try {
      showToast("Generating illustrated PDF tutorial…", 2200);
      const blob = await buildFullTutorialPdfBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "P-lift-App-Tutorial.pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 15000);
      showToast("Downloaded P-lift Full App Tutorial (PDF).", 2800);
    } catch {
      showToast("Could not generate PDF tutorial.", 3000);
    }
  }

  if (el.settingsTutorialPdfBtn) {
    el.settingsTutorialPdfBtn.addEventListener("click", downloadFullTutorialPdf);
  }

  // Wire Public Welcome Landing Page (/welcome) CTAs, Showcase Tabs & Auth Modal Transitions
  const deck = document.querySelector(".welcome-deck");
  if (deck) {
    const phones = [...deck.querySelectorAll("button")];
    const caption = deck.nextElementSibling;
    let active = 1;
    function showPhone(index) {
      active = (index + phones.length) % phones.length;
      phones.forEach((phone, i) => {
        phone.dataset.position = ["center", "right", "left"][(i - active + phones.length) % phones.length];
        phone.setAttribute("aria-pressed", String(i === active));
      });
      caption.querySelector("span").textContent = phones[active].querySelector("img").alt;
    }
    caption.firstElementChild.onclick = () => showPhone(active - 1);
    caption.lastElementChild.onclick = () => showPhone(active + 1);
    deck.parentElement.addEventListener("keydown", event => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      showPhone(active + (event.key === "ArrowLeft" ? -1 : 1));
      if (deck.contains(event.target)) phones[active].focus({preventScroll: true});
    });

    let startX = null;
    let swiped = false;
    phones.forEach((phone, i) => {
      phone.onclick = event => {
        if (swiped && event.detail) return;
        showPhone(i === active ? active + 1 : i);
      };
    });
    deck.addEventListener("pointerdown", event => {
      swiped = false;
      startX = event.clientX;
      event.target.setPointerCapture(event.pointerId);
    });
    deck.addEventListener("pointerup", event => {
      if (startX !== null && Math.abs(event.clientX - startX) > 35) {
        swiped = true;
        showPhone(active + (event.clientX < startX ? 1 : -1));
      }
      startX = null;
    });
    deck.addEventListener("pointercancel", () => { startX = null; });
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
    deck.addEventListener("pointermove", event => {
      if (event.pointerType !== "mouse" || reducedMotion.matches) return;
      const box = deck.getBoundingClientRect();
      deck.style.setProperty("--yaw", ((event.clientX - box.left) / box.width - .5) * 22 + "deg");
      deck.style.setProperty("--pitch", (.5 - (event.clientY - box.top) / box.height) * 12 + "deg");
    });
    deck.addEventListener("pointerleave", () => {
      deck.style.removeProperty("--yaw");
      deck.style.removeProperty("--pitch");
    });
  }
  const welcomeShowcaseTabs = document.getElementById("welcomeShowcaseTabs");
  if (welcomeShowcaseTabs) {
    const tabBtns = [...welcomeShowcaseTabs.querySelectorAll("[data-showcase-group]")];
    const cards = [...document.querySelectorAll("#welcomeShowcaseGrid [data-showcase-item]")];
    welcomeShowcaseTabs.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-showcase-group]");
      if (!btn) return;
      const group = btn.dataset.showcaseGroup;
      tabBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-selected", active ? "true" : "false");
      });
      cards.forEach((card) => {
        card.hidden = card.dataset.showcaseItem !== group;
      });
    });
  }

  const welcomeDownloadPdfBtn = document.getElementById("welcomeDownloadPdfBtn");
  if (welcomeDownloadPdfBtn) {
    welcomeDownloadPdfBtn.addEventListener("click", downloadFullTutorialPdf);
  }

  document.querySelectorAll(".welcome-signin-trigger").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.documentElement.setAttribute("data-auth-view", "form");
      setAuthMode("signin");
      window.scrollTo({ top: 0, behavior: "instant" });
      if (el.authEmail) el.authEmail.focus();
    });
  });

  document.querySelectorAll(".welcome-signup-trigger").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.documentElement.setAttribute("data-auth-view", "form");
      setAuthMode("signup");
      window.scrollTo({ top: 0, behavior: "instant" });
      if (el.authDisplayName) el.authDisplayName.focus();
    });
  });

  const authBackToWelcomeBtn = document.getElementById("authBackToWelcomeBtn");
  if (authBackToWelcomeBtn) {
    authBackToWelcomeBtn.addEventListener("click", () => {
      document.documentElement.setAttribute("data-auth-view", "welcome");
      clearAuthMessages();
      window.scrollTo({ top: 0, behavior: "instant" });
    });
  }

  el.authModeSignInBtn.addEventListener("click", () => {
    if (!session.authBusy) setAuthMode("signin");
  });
  el.authModeSignUpBtn.addEventListener("click", () => {
    if (!session.authBusy) setAuthMode("signup");
  });

  el.authPasswordToggle.addEventListener("click", () => {
    const show = el.authPassword.type === "password";
    el.authPassword.type = show ? "text" : "password";
    el.authPasswordToggle.setAttribute("aria-pressed", String(show));
    el.authPasswordToggle.setAttribute("aria-label", show ? "Hide password" : "Show password");
  });

  el.authConfirmToggle.addEventListener("click", () => {
    const show = el.authConfirmPassword.type === "password";
    el.authConfirmPassword.type = show ? "text" : "password";
    el.authConfirmToggle.setAttribute("aria-pressed", String(show));
    el.authConfirmToggle.setAttribute("aria-label", show ? "Hide confirm password" : "Show confirm password");
  });

  if (el.authForgotBtn) {
    el.authForgotBtn.addEventListener("click", async () => {
      if (session.authBusy) return;
      clearAuthMessages();
      const email = el.authEmail.value.trim();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        setAuthError("Enter your email address first, then click Forgot password.", ["email"]);
        el.authEmail.focus();
        return;
      }
      setAuthLoading(true, "Sending reset link…");
      try {
        await sendPasswordResetEmail(auth, email);
        setAuthInfo(`Password reset link sent to ${email}. Check your inbox or spam folder.`);
      } catch (err) {
        const mapped = getFriendlyFirebaseAuthError(err, "reset");
        setAuthError(mapped.message, mapped.fields);
      } finally {
        setAuthLoading(false);
      }
    });
  }

  el.authForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (session.authBusy) return;
    clearAuthMessages();

    const email = el.authEmail.value.trim();
    const password = el.authPassword.value;
    const confirmPassword = el.authConfirmPassword.value;
    const displayName = el.authDisplayName ? el.authDisplayName.value.trim() : "";

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setAuthError("Please enter a valid email address.", ["email"]);
      el.authEmail.focus();
      return;
    }

    if (session.authMode === "signup") {
      if (displayName && (displayName.length < 2 || displayName.length > 24)) {
        setAuthError("Display name must be between 2 and 24 characters.", ["displayName"]);
        el.authDisplayName.focus();
        return;
      }
      if (password.length < 8) {
        setAuthError("Password must be at least 8 characters.", ["password"]);
        el.authPassword.focus();
        return;
      }
      if (password !== confirmPassword) {
        setAuthError("Passwords do not match.", ["password", "confirm"]);
        el.authConfirmPassword.focus();
        return;
      }

      if (SIGNUPS_DISABLED) {
        setAuthError(SIGNUPS_DISABLED_MSG);
        el.authSubmitBtn.disabled = true;
        return;
      }

      setAuthLoading(true, "Creating account…");
      const chosenName = displayName || email.split("@")[0].slice(0, 24);
      session.pendingSignUpDisplayName = chosenName;
      try {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        if (chosenName) {
          try {
            await updateProfile(cred.user, { displayName: chosenName });
          } catch {
            // Non-fatal; fallback name will be used
          }
        }
        el.authPassword.value = "";
        el.authConfirmPassword.value = "";
        // onAuthStateChanged will activate the session & load/create the Firestore document
      } catch (err) {
        session.pendingSignUpDisplayName = "";
        const mapped = getFriendlyFirebaseAuthError(err, "signup");
        setAuthError(mapped.message, mapped.fields);
        setAuthLoading(false);
      }
      return;
    }

    // Sign In flow
    if (!password) {
      setAuthError("Invalid email or password.", ["email", "password"]);
      el.authPassword.focus();
      return;
    }

    setAuthLoading(true, "Signing in…");
    try {
      await signInWithEmailAndPassword(auth, email, password);
      el.authPassword.value = "";
      el.authConfirmPassword.value = "";
      // onAuthStateChanged handles session activation
    } catch (err) {
      const mapped = getFriendlyFirebaseAuthError(err, "signin");
      setAuthError(mapped.message, mapped.fields);
      setAuthLoading(false);
    }
  });

  // --- Bootstrap App via Firebase Auth State Listener ---
  setAuthMode("signin");
  setAuthLoading(true, "Connecting…");

  onAuthStateChanged(auth, async (fbUser) => {
    const seq = ++authSessionSeq;
    if (fbUser) {
      await activateFirebaseSession(fbUser, seq);
      if (seq === authSessionSeq) {
        setAuthLoading(false);
      }
    } else {
      resetRuntimeState();
      hideStorageErrorBanner();
      showAuthGate("signin");
    }
  });

  // Re-measure responsive SVG charts on container resize / orientation change
  if (typeof ResizeObserver === "function") {
    let lastWtKey = "";
    let lastE1rmKey = "";
    let chartResizeRaf = 0;
    const chartResizeObserver = new ResizeObserver(() => {
      if (chartResizeRaf) cancelAnimationFrame(chartResizeRaf);
      chartResizeRaf = requestAnimationFrame(() => {
        chartResizeRaf = 0;
        if (el.weightChartWrap && el.weightChartWrap.clientWidth > 0) {
          const key = String(Math.round(el.weightChartWrap.clientWidth / 8));
          if (key !== lastWtKey && state.activeTab === "weight") {
            lastWtKey = key;
            renderWeightTracker();
          }
        }
        if (el.e1rmChartWrap && el.e1rmChartWrap.clientWidth > 0) {
          const key = String(Math.round(el.e1rmChartWrap.clientWidth / 8));
          if (key !== lastE1rmKey && activeInfoExerciseName && el.exerciseInfoDialog && el.exerciseInfoDialog.open) {
            lastE1rmKey = key;
            renderE1RMChart(activeInfoExerciseName, activeInfoSessions);
          }
        }
      });
    });
    if (el.weightChartWrap) chartResizeObserver.observe(el.weightChartWrap);
    if (el.e1rmChartWrap) chartResizeObserver.observe(el.e1rmChartWrap);
  }

  // --- What's New / Patch Notes Dialog ---
  const PATCH_NOTES_VERSION = "2.7.0";
  const PATCH_NOTES_SEEN_KEY = "plift_patch_notes_seen_v1";
  const patchNotesDialogEl = document.getElementById("patchNotesDialog");
  const closePatchNotesBtnEl = document.getElementById("closePatchNotesBtn");
  const gotItPatchNotesBtnEl = document.getElementById("gotItPatchNotesBtn");
  const settingsPatchNotesBtnEl = document.getElementById("settingsPatchNotesBtn");

  function markPatchNotesSeen() {
    try {
      window.localStorage.setItem(PATCH_NOTES_SEEN_KEY, PATCH_NOTES_VERSION);
    } catch {
      // Ignore storage errors
    }
  }

  function openPatchNotesDialog() {
    if (!patchNotesDialogEl) return;
    openModal(patchNotesDialogEl);
  }

  function dismissPatchNotesDialog() {
    markPatchNotesSeen();
    if (patchNotesDialogEl && patchNotesDialogEl.open) {
      closeModal(patchNotesDialogEl);
    }
  }

  function maybeShowPatchNotes() {
    if (!patchNotesDialogEl) return;
    try {
      if (window.localStorage.getItem(PATCH_NOTES_SEEN_KEY) === PATCH_NOTES_VERSION) return;
    } catch {
      return;
    }
    setTimeout(() => {
      if (document.documentElement.getAttribute("data-auth") !== "authenticated") return;
      if (document.querySelector("dialog[open]")) return;
      openPatchNotesDialog();
    }, 280);
  }

  if (closePatchNotesBtnEl) closePatchNotesBtnEl.addEventListener("click", dismissPatchNotesDialog);
  if (gotItPatchNotesBtnEl) gotItPatchNotesBtnEl.addEventListener("click", dismissPatchNotesDialog);
  if (patchNotesDialogEl) {
    patchNotesDialogEl.addEventListener("click", (e) => {
      if (e.target === patchNotesDialogEl) dismissPatchNotesDialog();
    });
    patchNotesDialogEl.addEventListener("cancel", markPatchNotesSeen);
  }
  if (settingsPatchNotesBtnEl) {
    settingsPatchNotesBtnEl.addEventListener("click", () => {
      closeModal(el.settingsDialog);
      openPatchNotesDialog();
    });
  }

  let currentUserAdminClaim = false;
  function refreshCurrentUserAdminClaim(fbUser = auth && auth.currentUser) {
    if (!fbUser || fbUser.emailVerified !== true || typeof fbUser.getIdTokenResult !== "function") {
      currentUserAdminClaim = false;
      return;
    }
    fbUser
      .getIdTokenResult()
      .then((res) => {
        currentUserAdminClaim = Boolean(res && res.claims && res.claims.admin === true);
      })
      .catch(() => {
        currentUserAdminClaim = false;
      });
  }
  onAuthStateChanged(auth, (fbUser) => refreshCurrentUserAdminClaim(fbUser));

  function isCurrentUserAdmin() {
    return auth.currentUser?.emailVerified === true && currentUserAdminClaim === true;
  }

  const SAVED_EX_NOTES_KEY = "plift_saved_exercise_notes_v1";

  function buildExerciseShareMeta(exerciseName, customNote = "") {
    const unit = state.unit || "kg";
    const repoItem = getAllRepoExercises().find(
      (x) => x.name.toLowerCase() === String(exerciseName || "").toLowerCase()
    );
    const sessions = getExerciseExecutionHistory(exerciseName);
    let best = null;
    let totalSets = 0;
    const e1rmSeries = [];

    // sessions are newest-first or chronological; sort ascending by iso date for graph
    const ordered = [...sessions].sort((a, b) => String(a.iso || a.date || "").localeCompare(String(b.iso || b.date || "")));
    ordered.forEach((s) => {
      const sDate = s.iso || s.date || "";
      let dayBest = null;
      let bestW = 0;
      let bestR = 0;
      (s.sets || []).forEach((st) => {
        if (st.skipped || st.isWarmup) return;
        if (st.weightDone !== "" || st.repsDone !== "") totalSets++;
        const est = calcE1RM(st.weightDone, st.repsDone);
        if (est !== null) {
          if (best === null || est > best) best = est;
          if (dayBest === null || est > dayBest) {
            dayBest = est;
            bestW = Number(st.weightDone) || 0;
            bestR = Number(st.repsDone) || 0;
          }
        }
      });
      if (dayBest !== null && sDate) {
        e1rmSeries.push({
          date: sDate,
          e1rm: Math.round(dayBest * 10) / 10,
          w: bestW,
          r: bestR,
        });
      }
    });

    const noteText =
      String(customNote || "").trim() ||
      (repoItem && repoItem.note ? String(repoItem.note) : "") ||
      "";

    return {
      exerciseName: repoItem ? repoItem.name : String(exerciseName || "Exercise"),
      group: repoItem ? repoItem.group : "Chest",
      secondary: repoItem && Array.isArray(repoItem.secondary) ? repoItem.secondary.slice(0, 4) : [],
      note: noteText.slice(0, 240),
      unit,
      sessionsCount: sessions.length,
      totalSets,
      bestE1RM: best !== null ? `${best.toFixed(1)} ${unit}` : "—",
      e1rmSeries: e1rmSeries.slice(-16),
    };
  }

  function buildSplitShareMeta() {
    const days = (state.split || []).slice(0, 14).map((d) => ({
      name: String(d.name || "Workout").slice(0, 28),
      color: sanitizeHexColor(d.color),
      isRest: Boolean(d.isRest),
      muscleGroups: Array.isArray(d.muscleGroups) ? d.muscleGroups.slice(0, 6) : [],
      exercises: (d.exercises || []).slice(0, 14).map((ex) => ({
        name: String(ex.name || "").slice(0, 48),
        sets: Array.isArray(ex.sets) ? ex.sets.length : Number(ex.sets) || 3,
        reps: String(ex.reps || "8-12").slice(0, 16),
      })),
    }));
    return {
      workoutKind: "split",
      splitName: state.splitName || "Custom Split",
      repeatMode: state.repeatMode === "weekly" ? "weekly" : "continuous",
      days,
    };
  }

  window.__pliftSocialBridge = {
    isAdmin: isCurrentUserAdmin,
    getCurrentUser: () =>
      session.currentUser
        ? {
            uid: session.currentUser.userId,
            name: isCurrentUserAdmin() ? "Admin" : (session.currentUser.username || "Athlete"),
            email: session.currentUser.email || "",
            role: isCurrentUserAdmin() ? "admin" : "user",
          }
        : null,
    goHome: () => setActiveTab("calendar"),
    getSharePayload: () => {
      const mode = activeShareMode || "split";
      const text = currentShareText || buildShareText(mode, activeShareExerciseName);
      if (mode === "exercise" && activeShareExerciseName) {
        return {
          type: "exercise",
          title: activeShareExerciseName,
          body: text,
          meta: buildExerciseShareMeta(activeShareExerciseName),
        };
      }
      if (mode === "weight") {
        const sorted = [...(state.weightLogs || [])].sort((a, b) => a.date.localeCompare(b.date));
        const latest = sorted.length > 0 ? sorted[sorted.length - 1] : null;
        return {
          type: "weight",
          title: `Weight Progress (${state.startingWeight ?? "—"} → ${latest ? latest.weight : state.startingWeight ?? "—"} ${state.unit})`,
          body: text,
          meta: {
            current: latest ? `${latest.weight} ${state.unit}` : "—",
            goal: state.goalWeight !== null ? `${state.goalWeight} ${state.unit}` : "—",
          },
        };
      }
      if (mode === "calories") {
        const cal = getCalorieHistoryShareData();
        return {
          type: "calories",
          title: `Daily Calories Eaten (${cal.rangeLabel})`,
          body: text,
          meta: {
            avgKcal: cal.days.length > 0 ? `${cal.avgKcal.toLocaleString()} kcal` : "—",
            target: cal.dailyTarget > 0 ? `${cal.dailyTarget.toLocaleString()} kcal` : "—",
            daysCount: `${cal.days.length}d`,
          },
        };
      }
      return {
        type: "workout",
        title: state.splitName ? `My Split: ${state.splitName}` : "My Workout Split",
        body: text,
        meta: buildSplitShareMeta(),
      };
    },
    getComposerData: () => {
      const workouts = [];
      if (Array.isArray(state.split) && state.split.length > 0) {
        const dayNames = state.split.map((d) => d.name).join(" / ");
        workouts.push({
          id: "current-split",
          label: `Current Split: ${state.splitName || "My Split"} (${state.split.length} days)`,
          title: `My Split: ${state.splitName || "Workout Split"}`,
          summary: `${state.splitName || "Split"} (${state.repeatMode || "continuous"}): ${dayNames}`,
          meta: buildSplitShareMeta(),
        });
      }
      Object.keys(state.entries || {})
        .filter((iso) => state.entries[iso] && state.entries[iso].workoutLog && Array.isArray(state.entries[iso].workoutLog.exercises))
        .sort()
        .reverse()
        .slice(0, 10)
        .forEach((iso) => {
          const log = state.entries[iso].workoutLog;
          const exList = (log.exercises || []).slice(0, 14).map((ex) => {
            const done = (ex.sets || []).filter((s) => !s.skipped && (s.weightDone !== "" || s.repsDone !== ""));
            return {
              name: String(ex.name || "").slice(0, 48),
              sets: done.length || (ex.sets || []).length || 3,
              reps: "8-12",
            };
          });
          const exSummary = exList.slice(0, 6).map((e) => `${e.name} (${e.sets} sets)`).join(", ");
          workouts.push({
            id: `log-${iso}`,
            label: `${iso} — ${log.dayName || "Workout"}`,
            title: `${log.dayName || "Workout"} (${iso})`,
            summary: exSummary || `${log.dayName || "Workout"} completed on ${iso}`,
            meta: {
              workoutKind: "day",
              splitName: log.dayName || "Shared Workout",
              date: iso,
              days: [
                {
                  name: String(log.dayName || "Shared Workout").slice(0, 28),
                  color: "#a78bfa",
                  isRest: false,
                  muscleGroups: [],
                  exercises: exList,
                },
              ],
            },
          });
        });

      const allEx = typeof getAllRepoExercises === "function" ? getAllRepoExercises() : [];
      const exercises = allEx.map((ex) => {
        const meta = buildExerciseShareMeta(ex.name);
        return {
          name: ex.name,
          group: meta.group,
          bestE1RM: meta.bestE1RM !== "—" ? meta.bestE1RM : "",
          meta,
        };
      });

      return { workouts, exercises };
    },
    saveSharedWorkout: (meta) => {
      if (!meta || !Array.isArray(meta.days) || meta.days.length === 0) {
        showToast("No workout template data to save.");
        return false;
      }
      const cleanName = String(meta.splitName || "Shared Workout").trim().slice(0, 32);
      const mappedDays = meta.days.slice(0, 14).map((d) => ({
        name: String(d.name || "Workout").slice(0, 28),
        color: sanitizeHexColor(d.color),
        isRest: Boolean(d.isRest),
        muscleGroups: Array.isArray(d.muscleGroups) ? d.muscleGroups.slice(0, 6) : [],
        exercises: (d.exercises || []).slice(0, 14).map((ex) => ({
          id: makeId(),
          name: String(ex.name || "Exercise").slice(0, 48),
          sets: Array.isArray(ex.sets) ? ex.sets.length : Number(ex.sets) || 3,
          reps: String(ex.reps || "8-12").slice(0, 16),
          weight: "",
          notes: "",
        })),
      }));

      if (meta.workoutKind === "day" && mappedDays.length === 1) {
        state.split.push({ id: makeId(), ...mappedDays[0] });
        saveState();
        renderAll();
        showToast(`Added "${mappedDays[0].name}" to your Gym Split!`);
        return true;
      }

      if (!Array.isArray(state.customPresets)) state.customPresets = [];
      state.customPresets.push({
        id: makeId(),
        name: cleanName,
        mode: meta.repeatMode === "weekly" ? "weekly" : "continuous",
        days: mappedDays,
      });
      saveState();
      renderAll();
      showToast(`Saved "${cleanName}" to Preset Cycles!`);
      return true;
    },
    saveSharedExercise: (meta, extraNote = "") => {
      const exName = String((meta && meta.exerciseName) || "").trim().slice(0, 48);
      if (!exName) {
        showToast("No exercise name to save.");
        return false;
      }
      const mainGroup = String((meta && meta.group) || "Chest").trim().slice(0, 28) || "Chest";
      const secondary = Array.isArray(meta && meta.secondary)
        ? meta.secondary.map((g) => String(g).trim().slice(0, 28)).filter((g) => g && g !== mainGroup).slice(0, 4)
        : [];
      const noteOnly = String(extraNote || (meta && meta.note) || "").trim().slice(0, 240);

      // Save ONLY exercise name (+ muscle tags) to customExercises if not already in library — NEVER sender's weights/1RM
      const exists = getAllRepoExercises().some(
        (item) => item.name.toLowerCase() === exName.toLowerCase()
      );
      if (!exists) {
        state.customExercises.push({
          id: makeId(),
          name: exName,
          group: mainGroup,
          primaryGroups: [mainGroup],
          secondary,
        });
        saveState();
        renderExercisesRepo();
      }

      // Save ONLY notes locally (no sender weights, reps, or e1RM history)
      if (noteOnly) {
        try {
          const map = JSON.parse(window.localStorage.getItem(SAVED_EX_NOTES_KEY + ":" + session.currentUser?.userId) || "{}");
          map[exName.toLowerCase()] = noteOnly;
          window.localStorage.setItem(SAVED_EX_NOTES_KEY + ":" + session.currentUser?.userId, JSON.stringify(map));
        } catch {
          // Ignore storage errors
        }
      }

      showToast(
        noteOnly
          ? `Saved "${exName}" (name & notes only)`
          : `Saved "${exName}" to Exercise Library`
      );
      return true;
    },
    openSocialTab: () => {
      if (el.shareSheetDialog && el.shareSheetDialog.open) {
        closeModal(el.shareSheetDialog);
      }
      setActiveTab("social");
    },
    showToast,
  };

  // Register Service Worker for offline shell caching & PWA installability
  if (location.protocol !== "plift:" && "serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Non-fatal if SW is blocked (e.g. insecure origin or private mode)
      });
    });
  }

export {
  authSessionSeq, todayISO, ui, liveISO, shareImageBlob, getEffectiveForDate, getUserSignupISO,
  isMissedSkipped, showToast, attachHoldToDelete, findTemplateDayByName, countLoggedSets,
  applyTheme, expandedSplitIds, openSplitNoteIds, splitSearchQuery, renderCalendar,
  updateSegmentedPill, router, syncLatestWeightToBmr, getBmrWeightInAppUnit,
  renderCalorieCalculator, getActiveFoodDate, INTAKE_ARC_LENGTH, getAllRepoExercises,
  renderCustomMusclePicker, getAllRepoGroups, ensureTalktoFitCatalogLoaded,
  openAddToSplitDialog, renderAll, flipReorderSwap, createDragHandleButton, openSplitDayEditor,
  openDayDialog, createExerciseInfoButton, openExerciseInfo, isWarmupSet, getEffectiveSetWeight,
  removeSplitDay, SETS_RADAR_GROUPS, SETS_TIMEFRAME_DAYS, mapRawGroupToRadarAxis,
  normalizeExerciseKey, fatigueDismissedKey, stopPlateSync, startPlateSync, savePlateChanges, updateCustomPlate,
  applyPlateColor, plateCatalogFor, loadEnabledPlates, showBarbell, CUSTOMIZABLE_TABS,
  hiddenTabsSet, saveHiddenTabs, applyTabVisibility, calHistRange, updateCalHistTfPill,
  getCurrentTargetCalories, renderNewDayColors, resetRuntimeState, getBestCurrentE1RMs,
  getWeeklySplitShareRows, activeShareMode, activeShareExerciseName, startOnboardingFlow,
  maybeShowPatchNotes, setActiveTab, renderWeightTracker, applyMacroGrams,
  customPrimarySelection, customSecondarySelection, toggleCustomMusclePopover,
  renderPlateCalculator, closeModal, today, draftWorkoutExercises, draftTempSplitActive,
  openLiveWorkout,
};
