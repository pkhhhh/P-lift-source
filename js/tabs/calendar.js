import { WEEKDAYS_SHORT } from "/js/data/catalog.js";
import { toISODate, parseISODate, diffDays, getStartOfWeek, safeJsonParse, computeCalorieMetrics } from "/js/core/utils.js";
import { hexToRgba, state } from "/js/core/state.js";
import { el } from "/js/core/dom.js";
import {
  todayISO, ui, getEffectiveForDate, getUserSignupISO, isMissedSkipped, countLoggedSets,
  updateSegmentedPill, openDayDialog, today, draftWorkoutExercises, draftTempSplitActive,
  attachHoldToDelete, closeModal, openLiveWorkout,
} from "/js/core/workspace.js";
import { saveState } from "/js/core/db.js";

  function renderLegend() {
    el.calendarLegend.innerHTML = "";
    const seen = new Set();
    state.split.forEach((d) => {
      const key = `${d.name.toLowerCase()}|${d.color}|${d.isRest}`;
      if (seen.has(key)) return;
      seen.add(key);

      const chip = document.createElement("span");
      chip.className = "legend-chip";
      const dot = document.createElement("span");
      dot.className = "legend-dot";
      dot.style.backgroundColor = d.color;
      chip.append(dot, document.createTextNode(d.name));
      el.calendarLegend.appendChild(chip);
    });
  }

  function renderWeekdayHeaders() {
    el.weekdayHeaders.innerHTML = "";
    for (let i = 0; i < 7; i++) {
      const label = document.createElement("div");
      label.className = "weekday-label";
      label.textContent = WEEKDAYS_SHORT[(state.weekStartsOn + i) % 7];
      el.weekdayHeaders.appendChild(label);
    }
  }

  function computeWorkoutStreak() {
    const signupISO = getUserSignupISO();
    const startISO = state.startDate && state.startDate > signupISO ? state.startDate : signupISO;
    const startDt = parseISODate(startISO);
    const todayDt = parseISODate(todayISO);
    const totalDays = diffDays(todayDt, startDt);
    if (totalDays < 0) {
      return { current: 0, best: 0, consecutiveRests: 0, destroyedByRest: false };
    }

    let run = 0;
    let best = 0;
    let consecutiveRests = 0;
    let destroyedByRest = false;

    for (let i = 0; i <= totalDays; i++) {
      const d = new Date(startDt.getFullYear(), startDt.getMonth(), startDt.getDate() + i);
      const iso = toISODate(d);
      const info = getEffectiveForDate(iso);
      if (!info.day) continue;

      if (info.day.isRest) {
        if (run > 0) {
          consecutiveRests++;
          if (consecutiveRests > 3) {
            // More than 3 rest days in a row destroys the streak
            run = 0;
            consecutiveRests = 0;
            destroyedByRest = true;
          } else {
            run++;
            if (run > best) best = run;
          }
        }
      } else {
        const logged = countLoggedSets(state.entries[iso]);
        const didWorkout = Boolean(info.completed) || logged.done > 0;
        if (didWorkout) {
          run++;
          consecutiveRests = 0;
          destroyedByRest = false;
          if (run > best) best = run;
        } else if (iso < todayISO) {
          // Missed past training day breaks the streak
          run = 0;
          consecutiveRests = 0;
          destroyedByRest = false;
        }
        // If iso === todayISO and not completed yet, keep yesterday's active streak alive
      }
    }

    return { current: run, best, consecutiveRests, destroyedByRest };
  }

  function renderCalendarStreak() {
    if (!el.calendarStreakBadge || !el.calendarStreakText) return;
    const streak = computeWorkoutStreak();
    const label = `${streak.current}-day streak`;
    el.calendarStreakText.textContent = label;
    el.calendarStreakBadge.classList.toggle("is-active", streak.current > 0 && streak.consecutiveRests < 3);
    el.calendarStreakBadge.classList.toggle("is-rest-warning", streak.current > 0 && streak.consecutiveRests === 3);

    if (el.calendarStreakMeta) {
      if (streak.current > 0 && streak.consecutiveRests === 3) {
        el.calendarStreakMeta.textContent = "3/3 rest days · train next!";
        el.calendarStreakMeta.hidden = false;
      } else if (streak.best > streak.current && streak.best > 0) {
        el.calendarStreakMeta.textContent = `Best ${streak.best}`;
        el.calendarStreakMeta.hidden = false;
      } else if (streak.destroyedByRest) {
        el.calendarStreakMeta.textContent = "Reset (>3 rest days)";
        el.calendarStreakMeta.hidden = false;
      } else {
        el.calendarStreakMeta.textContent = "";
        el.calendarStreakMeta.hidden = true;
      }
    }
  }

  function renderCalendar() {
    renderCalendarStreak();
    if (state.activeTab === "calendar") renderYearlyConsistencyHeatmap();
    const isWeekView = state.calendarView !== "month";
    if (el.calViewWeekBtn) el.calViewWeekBtn.setAttribute("aria-checked", String(isWeekView));
    if (el.calViewMonthBtn) el.calViewMonthBtn.setAttribute("aria-checked", String(!isWeekView));
    updateSegmentedPill(el.calViewToggle, el.calViewPillIndicator);
    if (el.prevMonthBtn) {
      const prevLbl = isWeekView ? "Previous week" : "Previous month";
      el.prevMonthBtn.setAttribute("aria-label", prevLbl);
      el.prevMonthBtn.title = prevLbl;
    }
    if (el.nextMonthBtn) {
      const nextLbl = isWeekView ? "Next week" : "Next month";
      el.nextMonthBtn.setAttribute("aria-label", nextLbl);
      el.nextMonthBtn.title = nextLbl;
    }
    el.calendarGrid.classList.toggle("is-week-view", isWeekView);

    let startDate;
    let totalCells;

    if (isWeekView) {
      ui.viewWeekStart = getStartOfWeek(ui.viewWeekStart, state.weekStartsOn);
      startDate = ui.viewWeekStart;
      totalCells = 7;
      const weekEnd = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + 6);
      const sameYear = startDate.getFullYear() === weekEnd.getFullYear();
      const startFmt = startDate.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        ...(sameYear ? {} : { year: "numeric" }),
      });
      const endFmt = weekEnd.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
      el.calendarHeading.textContent = `${startFmt} – ${endFmt}`;
    } else {
      const monthDate = new Date(ui.viewYear, ui.viewMonth, 1);
      el.calendarHeading.textContent = monthDate.toLocaleDateString(undefined, {
        month: "long",
        year: "numeric",
      });
      const firstDow = monthDate.getDay();
      const leadingDays = (firstDow - state.weekStartsOn + 7) % 7;
      const daysInMonth = new Date(ui.viewYear, ui.viewMonth + 1, 0).getDate();
      totalCells = Math.ceil((leadingDays + daysInMonth) / 7) * 7;
      startDate = new Date(ui.viewYear, ui.viewMonth, 1 - leadingDays);
    }

    el.calendarGrid.innerHTML = "";

    let plannedWorkouts = 0;
    let completedWorkouts = 0;
    let skippedWorkouts = 0;

    for (let i = 0; i < totalCells; i++) {
      const cellDate = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
      const iso = toISODate(cellDate);
      const isOutside = !isWeekView && cellDate.getMonth() !== ui.viewMonth;
      const isToday = iso === todayISO;
      const info = getEffectiveForDate(iso);
      const loggedCounts = countLoggedSets(state.entries[iso]);
      const missedSkipped = isMissedSkipped(iso, info);
      const isPastRest = iso < todayISO && info.day && info.day.isRest && !(info.scheduled.isBeforeStart && !info.hasOverride);

      if (!isOutside && info.day && !info.day.isRest) {
        plannedWorkouts++;
        if (info.completed) completedWorkouts++;
        else if (missedSkipped) skippedWorkouts++;
      }

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cal-cell";
      if (isOutside) btn.classList.add("is-outside");
      if (isToday) btn.classList.add("is-today");
      if (info.scheduled.isBeforeStart && !info.hasOverride) btn.classList.add("is-before-start");
      if (info.completed) btn.classList.add("is-completed");
      if (missedSkipped) btn.classList.add("is-missed-skipped");
      if (isPastRest) btn.classList.add("is-past-rest");

      btn.setAttribute(
        "aria-label",
        `${cellDate.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}: ${info.day ? info.day.name : "Not started"}${info.completed ? ", completed" : ""}`
      );
      btn.addEventListener("click", () => openDayDialog(iso));

      const top = document.createElement("div");
      top.className = "cal-cell-top";

      const dateWrap = document.createElement("span");
      dateWrap.className = "cal-date-wrap";

      const num = document.createElement("span");
      num.className = "cal-date-num";
      num.textContent = String(cellDate.getDate());

      const dow = document.createElement("span");
      dow.className = "cal-cell-dow";
      dow.textContent = WEEKDAYS_SHORT[cellDate.getDay()];

      dateWrap.append(num, dow);
      top.appendChild(dateWrap);

      const badges = document.createElement("div");
      badges.className = "cal-badges";

      if (
        state.repeatMode === "continuous" &&
        info.scheduled.status === "scheduled" &&
        info.scheduled.index === 0
      ) {
        const tag = document.createElement("span");
        tag.className = "cal-cycle-tag";
        tag.textContent = `C${info.scheduled.cycle}`;
        tag.title = `Start of cycle ${info.scheduled.cycle}`;
        badges.appendChild(tag);
      } else if (iso === state.startDate) {
        const tag = document.createElement("span");
        tag.className = "cal-cycle-tag";
        tag.textContent = "Start";
        badges.appendChild(tag);
      }

      if (info.completed) {
        const check = document.createElement("span");
        check.className = "cal-check-dot";
        check.title = "Completed";
        check.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`;
        badges.appendChild(check);
      }

      top.appendChild(badges);

      const pill = document.createElement("div");
      pill.className = "cal-workout-pill";
      if (!info.day) {
        pill.classList.add("is-empty");
        pill.textContent =
          info.scheduled.status === "empty"
            ? "No split day"
            : info.scheduled.status === "before_signup"
            ? "No data"
            : "Before start";
      } else if (info.day.isRest) {
        pill.classList.add("is-rest");
        pill.textContent = info.day.name;
      } else {
        pill.textContent = info.day.name;
        pill.style.backgroundColor = hexToRgba(info.day.color, 0.16);
        pill.style.borderLeftColor = info.day.color;
        pill.style.color = state.theme === "light" ? "#0f172a" : "#f8fafc";
      }

      const foot = document.createElement("div");
      foot.className = "cal-cell-foot";

      const meta = document.createElement("span");
      meta.className = "cal-meta-text";
      if (missedSkipped) {
        meta.className = "cal-skipped-tag";
        meta.textContent = "Skipped";
      } else if (info.swappedWith) {
        meta.className = "cal-swapped-tag";
        meta.textContent = "Swapped";
      } else if (loggedCounts.done > 0) {
        meta.textContent = `${loggedCounts.done} set${loggedCounts.done === 1 ? "" : "s"} logged`;
      } else if (info.hasOverride) {
        meta.textContent = "Custom";
      } else if (info.scheduled.status === "scheduled" && state.repeatMode === "continuous") {
        meta.textContent = `Day ${info.scheduled.index + 1}/${state.split.length}`;
      } else if (info.scheduled.status === "unscheduled_rest") {
        meta.textContent = "Off day";
      } else if (info.scheduled.status === "archived") {
        meta.textContent = "Past cycle";
      }
      foot.appendChild(meta);

      if (info.note.trim().length > 0) {
        const noteDot = document.createElement("span");
        noteDot.className = "cal-note-indicator";
        noteDot.title = "Has note";
        foot.appendChild(noteDot);
      }

      btn.append(top, pill, foot);
      if (missedSkipped) {
        const bigX = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        bigX.setAttribute("class", "cal-big-x");
        bigX.setAttribute("viewBox", "0 0 100 100");
        bigX.setAttribute("preserveAspectRatio", "none");
        bigX.setAttribute("aria-hidden", "true");
        bigX.innerHTML = `<path d="M12 12 L88 88 M88 12 L12 88" stroke="currentColor" stroke-width="10" stroke-linecap="round"/>`;
        btn.appendChild(bigX);
      }
      el.calendarGrid.appendChild(btn);
    }

    el.monthStats.textContent =
      `${plannedWorkouts} training day${plannedWorkouts === 1 ? "" : "s"} planned · ${completedWorkouts} completed` +
      (skippedWorkouts > 0 ? ` · ${skippedWorkouts} skipped` : "");
  }

  // Feature 9: Yearly Consistency Heatmap (Last 52 Weeks)
  function renderYearlyConsistencyHeatmap() {
    const grid = document.getElementById("yearlyHeatmapGrid");
    const tooltip = document.getElementById("yearlyHeatmapTooltip");
    const summaryEl = document.getElementById("yearlyHeatmapSummary");
    const selectedDate = grid?.querySelector(".is-selected")?.dataset.date;
    if (!grid) return;

    const cp = state.calorieProfile || {};
    const { target: calTarget } = computeCalorieMetrics(cp, { minTarget: 1000 });
    const pTarget = Math.round((calTarget * ((cp.proteinPct || 30) / 100)) / 4);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const totalDays = 364;
    grid.innerHTML = "";

    let activeDays = 0;
    let workoutDays = 0;
    function selectDay(cell) {
      grid.querySelector(".is-selected")?.classList.remove("is-selected");
      cell.classList.add("is-selected");
      if (tooltip) {
        tooltip.hidden = false;
        tooltip.textContent = cell.title;
      }
    }

    for (let offset = totalDays - 1; offset >= 0; offset--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
      const iso = toISODate(d);
      const entry = state.entries && state.entries[iso];
      const workoutDone = Boolean(entry && entry.completed);
      const foods = (state.foodLogs && state.foodLogs[iso]) || [];
      const hasNutrition = foods.length > 0;

      let eatenKcal = 0;
      let eatenP = 0;
      if (hasNutrition) {
        foods.forEach((f) => {
          eatenKcal += Number(f.kcal) || 0;
          eatenP += Number(f.protein) || 0;
        });
      }
      const hitTarget =
        hasNutrition &&
        ((calTarget > 0 && Math.abs(eatenKcal - calTarget) / calTarget <= 0.15) ||
          (pTarget > 0 && eatenP >= pTarget * 0.85));

      let lvl = 0;
      if (workoutDone && hitTarget) lvl = 3;
      else if (workoutDone) lvl = 2;
      else if (hasNutrition) lvl = 1;

      if (lvl > 0) activeDays++;
      if (workoutDone) workoutDays++;

      const cell = document.createElement("button");
      cell.type = "button";
      cell.dataset.date = iso;
      cell.className = `yc-cell yc-lvl-${lvl}`;
      const niceDate = d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
      const parts = [];
      if (workoutDone) parts.push("Workout completed");
      if (hasNutrition) parts.push(`${Math.round(eatenKcal)} kcal (${Math.round(eatenP)}g P)`);
      if (parts.length === 0) parts.push("No activity logged");
      const msg = `${niceDate} · ${parts.join(" · ")}`;
      cell.title = msg;
      cell.setAttribute("aria-label", msg);
      cell.addEventListener("click", () => selectDay(cell));
      grid.appendChild(cell);
    }

    if (summaryEl) {
      summaryEl.textContent = `${workoutDays} workouts · ${activeDays} active days · 52 weeks`;
    }
    const selected = Array.from(grid.children).find(cell => cell.dataset.date === selectedDate);
    selectDay(selected || grid.lastElementChild);
  }

export { renderWeekdayHeaders, renderCalendar };

  if (el.calViewWeekBtn) {
    el.calViewWeekBtn.addEventListener("click", () => {
      if (state.calendarView === "week") return;
      state.calendarView = "week";
      saveState();
      renderCalendar();
    });
  }

  if (el.calViewMonthBtn) {
    el.calViewMonthBtn.addEventListener("click", () => {
      if (state.calendarView === "month") return;
      state.calendarView = "month";
      ui.viewYear = ui.viewWeekStart.getFullYear();
      ui.viewMonth = ui.viewWeekStart.getMonth();
      saveState();
      renderCalendar();
    });
  }

  el.prevMonthBtn.addEventListener("click", () => {
    if (state.calendarView !== "month") {
      ui.viewWeekStart = new Date(ui.viewWeekStart.getFullYear(), ui.viewWeekStart.getMonth(), ui.viewWeekStart.getDate() - 7);
      ui.viewYear = ui.viewWeekStart.getFullYear();
      ui.viewMonth = ui.viewWeekStart.getMonth();
    } else {
      ui.viewMonth--;
      if (ui.viewMonth < 0) {
        ui.viewMonth = 11;
        ui.viewYear--;
      }
      ui.viewWeekStart = getStartOfWeek(new Date(ui.viewYear, ui.viewMonth, 1), state.weekStartsOn);
    }
    renderCalendar();
  });

  el.nextMonthBtn.addEventListener("click", () => {
    if (state.calendarView !== "month") {
      ui.viewWeekStart = new Date(ui.viewWeekStart.getFullYear(), ui.viewWeekStart.getMonth(), ui.viewWeekStart.getDate() + 7);
      ui.viewYear = ui.viewWeekStart.getFullYear();
      ui.viewMonth = ui.viewWeekStart.getMonth();
    } else {
      ui.viewMonth++;
      if (ui.viewMonth > 11) {
        ui.viewMonth = 0;
        ui.viewYear++;
      }
      ui.viewWeekStart = getStartOfWeek(new Date(ui.viewYear, ui.viewMonth, 1), state.weekStartsOn);
    }
    renderCalendar();
  });

  el.startTodayBtn.addEventListener("click", () => {
    openLiveWorkout(todayISO);
  });

  attachHoldToDelete(el.dialogStartWorkoutBtn, () => {
    if (!ui.activeDialogISO) return;
    const iso = ui.activeDialogISO;
    let overrideObj = el.dialogOverrideSelect.value
      ? safeJsonParse(el.dialogOverrideSelect.value, null)
      : null;

    if (draftTempSplitActive) {
      const tempName = el.tempSplitNameInput.value.trim().slice(0, 28) || "Custom Session";
      overrideObj = { name: tempName, color: "#fb7185", isRest: false, isTemp: true };
      const existing = state.entries[iso] || {};
      state.entries[iso] = {
        ...existing,
        override: overrideObj,
        workoutLog: {
          date: iso,
          dayName: tempName,
          exercises: JSON.parse(JSON.stringify(draftWorkoutExercises)),
        },
      };
      saveState();
    }

    closeModal(el.dayDialog);
    ui.activeDialogISO = null;
    openLiveWorkout(iso, overrideObj);
  }, { label: "Hold to start" });

export function render() {
  renderLegend();
  renderWeekdayHeaders();
  renderCalendar();
}
