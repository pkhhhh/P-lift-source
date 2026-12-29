import { escapeXml, toISODate, parseISODate, toDayNumber, computeCalorieMetrics } from "/js/core/utils.js";
import { saveState } from "/js/core/db.js";
import { state, makeId } from "/js/core/state.js";
import { el } from "/js/core/dom.js";
import {
  todayISO, attachHoldToDelete, syncLatestWeightToBmr, getBmrWeightInAppUnit,
  renderCalorieCalculator, getCurrentTargetCalories, ui, showToast, setActiveTab,
} from "/js/core/workspace.js";
import { buildSmoothPath, attachChartCrosshair } from "/js/core/charts.js";

  function renderWeightTracker() {
    if (!el.weightChartWrap || !el.weightSetupCard || !el.weightDashboard) return;

    const isConfigured = state.startingWeight !== null && state.goalWeight !== null;
    const showSetup = !isConfigured || ui.weightSetupOpen;

    el.weightSetupCard.hidden = !showSetup;
    el.weightDashboard.hidden = showSetup;
    el.weightHeaderActions.hidden = !isConfigured || showSetup;

    if (el.setupStartWeightLabel) el.setupStartWeightLabel.textContent = `Starting Weight (${state.unit})`;
    if (el.setupGoalWeightLabel) el.setupGoalWeightLabel.textContent = `Goal Weight (${state.unit})`;

    if (showSetup) {
      if (el.shareProgressViewBtn) el.shareProgressViewBtn.hidden = true;
      el.weightSubtitle.textContent = isConfigured
        ? "Update your starting weight or target goal"
        : "Set your starting weight and goal to begin tracking";
      el.cancelWeightSetupBtn.hidden = !isConfigured;
      el.submitWeightSetupBtn.textContent = isConfigured ? "Save Goal" : "Start Tracking";
      if (document.activeElement !== el.setupStartWeightInput) {
        const bmrWeight = getBmrWeightInAppUnit();
        el.setupStartWeightInput.value =
          state.startingWeight !== null ? String(state.startingWeight) : String(bmrWeight);
      }
      if (document.activeElement !== el.setupGoalWeightInput) {
        el.setupGoalWeightInput.value = state.goalWeight !== null ? String(state.goalWeight) : "";
      }
      if (!el.setupStartDateInput.value) {
        el.setupStartDateInput.value = state.weightStartDate || todayISO;
      }
      return;
    }

    el.weightSubtitle.textContent = "Log your weigh-ins and track your progress over time";
    el.weightGoalPill.textContent = `${state.startingWeight} ${state.unit} → ${state.goalWeight} ${state.unit}`;

    if (el.wtWeightInput) el.wtWeightInput.placeholder = `Weight (${state.unit})`;
    if (el.wtDateInput && !el.wtDateInput.value) el.wtDateInput.value = todayISO;

    const sortedAsc = [...(state.weightLogs || [])].sort((a, b) => a.date.localeCompare(b.date));
    const latest = sortedAsc.length > 0 ? sortedAsc[sortedAsc.length - 1] : null;
    const currentWeight = latest ? latest.weight : state.startingWeight;

    // Calculate % progress toward goal (supports both cutting and bulking)
    const totalNeeded = state.goalWeight - state.startingWeight;
    const achieved = currentWeight - state.startingWeight;
    let progressPct = 0;
    let modeLabel = "Maintaining";
    if (totalNeeded < 0) {
      modeLabel = `Cutting (${Math.abs(Math.round(totalNeeded * 10) / 10)} ${state.unit} goal)`;
      progressPct = Math.max(0, Math.min(100, Math.round((achieved / totalNeeded) * 100)));
    } else if (totalNeeded > 0) {
      modeLabel = `Bulking (+${Math.round(totalNeeded * 10) / 10} ${state.unit} goal)`;
      progressPct = Math.max(0, Math.min(100, Math.round((achieved / totalNeeded) * 100)));
    } else {
      progressPct = 100;
    }

    el.wtProgressPct.textContent = `${progressPct}%`;
    el.wtProgressFill.style.width = `${progressPct}%`;
    el.wtProgressStartLbl.textContent = `Start: ${state.startingWeight} ${state.unit}`;
    el.wtProgressModeLbl.textContent = modeLabel;
    el.wtProgressGoalLbl.textContent = `Goal: ${state.goalWeight} ${state.unit}`;

    if (el.wtStartVal) el.wtStartVal.textContent = `${state.startingWeight} ${state.unit}`;
    if (el.wtCurrentVal) el.wtCurrentVal.textContent = `${currentWeight} ${state.unit}`;
    if (el.wtChangeVal) {
      const diff = Math.round((currentWeight - state.startingWeight) * 10) / 10;
      el.wtChangeVal.textContent = diff === 0 ? `0 ${state.unit}` : `${diff > 0 ? "+" : ""}${diff} ${state.unit}`;
    }
    if (el.wtRemainingVal) {
      const rem = Math.round((state.goalWeight - currentWeight) * 10) / 10;
      el.wtRemainingVal.textContent = rem === 0 ? "At goal!" : `${rem > 0 ? "+" : ""}${rem} ${state.unit}`;
    }

    // Compute projected weight curve from BMR (TDEE) and logged calorie intake (or Daily Target fallback)
    const p = state.calorieProfile;
    const curWeightKg = state.unit === "lb" ? currentWeight * 0.45359237 : currentWeight;
    const {
      weightKg: refWeightKg,
      heightCm,
      age,
      sexOffset,
      activity: activityMult,
      bmr,
      tdee,
    } = computeCalorieMetrics(p, { weightKgOverride: curWeightKg });

    const loggedFoodDays = Object.keys(state.foodLogs || {})
      .map((iso) => {
        const list = state.foodLogs[iso];
        if (!Array.isArray(list) || list.length === 0) return 0;
        return list.reduce((acc, f) => acc + (Number(f.kcal) || 0), 0);
      })
      .filter((total) => total > 0);

    const hasFoodIntake = loggedFoodDays.length > 0;
    const hasBmrFilled =
      Boolean(p.bmrConfigured) &&
      Number(p.age) >= 13 &&
      Number(p.height) > 0 &&
      refWeightKg > 20;
    if (el.shareProgressViewBtn) {
      el.shareProgressViewBtn.hidden = !hasBmrFilled;
    }
    const hasDeficitOrTarget =
      hasFoodIntake ||
      (Number(p.goalDelta) || 0) !== 0 ||
      (typeof p.customTarget === "number" && p.customTarget >= 800);
    const canShowProjection = hasBmrFilled && hasDeficitOrTarget;

    const intakeSourceVal = hasFoodIntake
      ? loggedFoodDays.reduce((a, b) => a + b, 0) / loggedFoodDays.length
      : getCurrentTargetCalories();

    // Day-by-day adaptive projection: only computed when user has filled in BMR & kcal deficit/target
    const kcalPerUnit = state.unit === "lb" ? 3500 : 7700;
    const anchorDateStr = latest ? latest.date : (state.weightStartDate || todayISO);
    const anchorDate = parseISODate(anchorDateStr);
    const projPoints = canShowProjection
      ? [{ date: anchorDateStr, weight: currentWeight, weekOffset: 0 }]
      : [];

    const goalWeightKg = state.unit === "lb" ? state.goalWeight * 0.45359237 : state.goalWeight;
    const goalDiffKg = goalWeightKg - curWeightKg;
    const initialDailyBalance = intakeSourceVal - tdee;
    const initialWeeklyChange = (initialDailyBalance * 7) / kcalPerUnit;

    let simWeightKg = curWeightKg;
    let estGoalDateText = "";
    let reachedGoalDay = null;

    if (canShowProjection) {
      // Simulate up to 240 days (~34 weeks) day-by-day using adaptive BMR + metabolic adaptation
      // while keeping the user's planned caloric deficit/surplus constant so the curve naturally bends.
      const maxSimDays = 240;
      const constantBalance = initialDailyBalance;
      const balanceSign = Math.sign(constantBalance);

      for (let d = 1; d <= maxSimDays; d++) {
        // 1. Adaptive BMR recalculated from current simulated weight
        const simBmr = 10 * simWeightKg + 6.25 * heightCm - 5 * age + sexOffset;
        const tdeeShift = (simBmr - bmr) * activityMult;

        // 2. Metabolic adaptation (adaptive thermogenesis + NEAT shift) opposing the constant deficit/surplus
        const adaptTimeFactor = 1 - Math.exp(-d / 28);
        const adaptiveOffset = tdeeShift * 1.5 + constantBalance * 0.28 * adaptTimeFactor;

        // Effective energy balance tapers smoothly as BMR adapts, without ever flipping direction
        let effectiveBalance = constantBalance - adaptiveOffset;
        if (balanceSign !== 0) {
          const minMag = Math.abs(constantBalance) * 0.12;
          if (Math.sign(effectiveBalance) !== balanceSign || Math.abs(effectiveBalance) < minMag) {
            effectiveBalance = balanceSign * minMag;
          }
        }

        // 3. Early glycogen/water shift (~5,200 kcal/kg) transitioning smoothly to pure tissue (~8,000 kcal/kg)
        const effectiveKcalPerKg = 5200 + 2800 * (1 - Math.exp(-d / 18));
        const simDeltaKg = effectiveBalance / effectiveKcalPerKg;
        simWeightKg = Math.max(20, simWeightKg + simDeltaKg);

        if (reachedGoalDay === null && Math.abs(goalDiffKg) > 0.05) {
          if ((goalDiffKg < 0 && simWeightKg <= goalWeightKg) || (goalDiffKg > 0 && simWeightKg >= goalWeightKg)) {
            reachedGoalDay = d;
            const gd = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), anchorDate.getDate() + d);
            estGoalDateText = gd.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
          }
        }

        if (d % 7 === 0) {
          const wk = d / 7;
          const displayW = state.unit === "lb" ? simWeightKg / 0.45359237 : simWeightKg;
          projPoints.push({
            date: toISODate(new Date(anchorDate.getFullYear(), anchorDate.getMonth(), anchorDate.getDate() + d)),
            weight: Math.round(displayW * 10) / 10,
            weekOffset: wk,
          });

          // Stop a couple weeks after reaching goal (or after 16 weeks if moving away / plateauing)
          if (reachedGoalDay !== null && d >= reachedGoalDay + 7) break;
          if (reachedGoalDay === null && wk >= 16) break;
        }
      }
    }

    // Equilibrium weight where TDEE == intakeSourceVal
    const eqBmr = intakeSourceVal / activityMult;
    const eqWeightKg = (eqBmr - (6.25 * heightCm - 5 * age + sexOffset)) / 10;
    const eqWeightDisplay = Math.round((state.unit === "lb" ? eqWeightKg / 0.45359237 : eqWeightKg) * 10) / 10;

    if (el.wtLegendProjected) {
      el.wtLegendProjected.hidden = !canShowProjection;
    }

    if (el.wtBmrPrompt) {
      el.wtBmrPrompt.hidden = canShowProjection;
      if (!canShowProjection) {
        if (!hasBmrFilled) {
          if (el.wtBmrPromptTitle) {
            el.wtBmrPromptTitle.textContent = "Enter your BMR & kcal deficit to unlock Projected Weight";
          }
          if (el.wtBmrPromptDesc) {
            el.wtBmrPromptDesc.textContent =
              "Fill in your age, height, activity level, and daily calorie deficit in the Calories tab to generate your projected weight curve.";
          }
          if (el.wtGoToBmrBtn) {
            el.wtGoToBmrBtn.textContent = "Enter BMR & Deficit →";
          }
        } else {
          if (el.wtBmrPromptTitle) {
            el.wtBmrPromptTitle.textContent = "Set your daily kcal deficit (or surplus) to see Projected Weight";
          }
          if (el.wtBmrPromptDesc) {
            el.wtBmrPromptDesc.textContent =
              "Choose a Cut / Bulk goal or enter a custom daily kcal target in the Calories tab (or log your food intake) to calculate your projected curve.";
          }
          if (el.wtGoToBmrBtn) {
            el.wtGoToBmrBtn.textContent = "Set kcal Deficit →";
          }
        }
      }
    }

    // Update projection explanation note under chart
    if (el.wtProjectionNote) {
      if (!canShowProjection) {
        el.wtProjectionNote.hidden = true;
        el.wtProjectionNote.textContent = "";
      } else {
        el.wtProjectionNote.hidden = false;
        const sourceText = hasFoodIntake
          ? `avg logged intake (${Math.round(intakeSourceVal).toLocaleString()} kcal/day across ${loggedFoodDays.length} day${loggedFoodDays.length === 1 ? "" : "s"})`
          : `BMR Daily Target (${Math.round(intakeSourceVal).toLocaleString()} kcal/day — log foods to refine)`;
        const rateStr = `${initialWeeklyChange > 0 ? "+" : ""}${initialWeeklyChange.toFixed(2)} ${state.unit}/wk now`;
        const balStr = `${initialDailyBalance > 0 ? "+" : ""}${Math.round(initialDailyBalance)} kcal/day`;
        const tailText = estGoalDateText
          ? ` Adaptive est. goal date: ${estGoalDateText}.`
          : eqWeightDisplay >= 20
          ? ` Curves naturally toward ~${eqWeightDisplay} ${state.unit} equilibrium at current intake.`
          : "";
        el.wtProjectionNote.textContent =
          `Adaptive BMR projection holds a constant ${balStr} (${sourceText} vs ${Math.round(tdee).toLocaleString()} kcal TDEE, starting ~${rateStr}) while adapting BMR & metabolic rate as weight changes.${tailText}`;
      }
    }

    // Smooth SVG Weight Progress Chart (Actual + Optional Projected + Goal)
    const wrapW = el.weightChartWrap.clientWidth || 580;
    const isCompactChart = wrapW < 430;
    const W = Math.max(300, Math.min(620, Math.round(wrapW - 16)));
    const H = isCompactChart ? 186 : 220;
    const padL = isCompactChart ? 42 : 52;
    const padR = isCompactChart ? 14 : 18;
    const padT = 14;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const allVals = [
      ...sortedAsc.map((w) => w.weight),
      ...(canShowProjection ? projPoints.map((pt) => pt.weight) : []),
    ];
    if (state.goalWeight !== null) allVals.push(state.goalWeight);

    let minY = 50;
    let maxY = 100;
    if (allVals.length > 0) {
      const rawMin = Math.min(...allVals);
      const rawMax = Math.max(...allVals);
      const span = Math.max(4, rawMax - rawMin);
      minY = Math.max(0, Math.floor((rawMin - span * 0.2) / 2) * 2);
      maxY = Math.ceil((rawMax + span * 0.2) / 2) * 2;
      if (maxY <= minY) maxY = minY + 10;
    }

    const firstDayNum = sortedAsc.length > 0
      ? toDayNumber(parseISODate(sortedAsc[0].date))
      : toDayNumber(anchorDate);
    const lastDayNum = canShowProjection && projPoints.length > 0
      ? toDayNumber(parseISODate(projPoints[projPoints.length - 1].date))
      : sortedAsc.length > 0
      ? toDayNumber(parseISODate(sortedAsc[sortedAsc.length - 1].date))
      : firstDayNum;
    const totalDaySpan = Math.max(1, lastDayNum - firstDayNum);
    const xForDate = (iso) => padL + ((toDayNumber(parseISODate(iso)) - firstDayNum) / totalDaySpan) * plotW;
    const yFor = (val) => padT + plotH - ((val - minY) / (maxY - minY)) * plotH;

    let svg = `<svg class="e1rm-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Body weight progress and projection chart">`;
    svg += `<defs>
      <linearGradient id="wtAreaGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--chart-actual, var(--accent))" stop-opacity="0.34"/>
        <stop offset="70%" stop-color="var(--chart-actual, var(--accent))" stop-opacity="0.06"/>
        <stop offset="100%" stop-color="var(--chart-actual, var(--accent))" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="wtProjGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--chart-projected, #34d399)" stop-opacity="0.20"/>
        <stop offset="100%" stop-color="var(--chart-projected, #34d399)" stop-opacity="0"/>
      </linearGradient>
    </defs>`;
    for (let i = 0; i <= 4; i++) {
      const val = minY + ((maxY - minY) * i) / 4;
      const y = yFor(val);
      svg += `<line class="chart-grid-line" x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}"/>`;
      svg += `<text class="chart-tick-label" x="${padL - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end">${val.toFixed(0)}</text>`;
    }

    svg += `<line class="chart-axis-line" x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}"/>`;

    // Dashed Goal Weight reference line
    if (state.goalWeight !== null) {
      const gy = yFor(state.goalWeight);
      svg += `<line class="chart-line-expected" x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}"/>`;
    }

    // Projected dashed smooth curve from BMR & calorie intake (only when configured)
    if (canShowProjection && projPoints.length > 1) {
      const projCoords = projPoints.map((pt) => ({ x: xForDate(pt.date), y: yFor(pt.weight), ...pt }));
      const projD = buildSmoothPath(projCoords);
      const baseY = (padT + plotH).toFixed(1);
      const projAreaD = `${projD} L ${projCoords[projCoords.length - 1].x.toFixed(1)} ${baseY} L ${projCoords[0].x.toFixed(1)} ${baseY} Z`;
      svg += `<path class="chart-area-projected" fill="url(#wtProjGrad)" d="${projAreaD}"/>`;
      svg += `<path class="chart-line-projected" d="${projD}"/>`;
      projCoords.slice(1).forEach((pt, idx) => {
        if (idx % 2 === 1 || idx === projCoords.length - 2) {
          svg += `<circle class="chart-dot-projected" cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="3.8"><title>Projected (${escapeXml(pt.date)}): ${pt.weight} ${escapeXml(state.unit)}</title></circle>`;
        }
      });
    }

    // Feature 8: 7-Day Rolling Weight Average (smooth cyan overlay + WoW delta)
    const wtAvg7Enabled = window.localStorage.getItem("plift_wt_avg7_v1") !== "0";
    const wtAvg7ToggleEl = document.getElementById("wtAvg7Toggle");
    const wtLegendAvg7El = document.getElementById("wtLegendAvg7");
    const wtAvg7Bar = document.getElementById("wtAvg7SummaryBar");
    const wtAvg7ValEl = document.getElementById("wtAvg7Val");
    const wtAvg7DeltaEl = document.getElementById("wtAvg7Delta");
    if (wtAvg7ToggleEl) {
      wtAvg7ToggleEl.classList.toggle("is-active", wtAvg7Enabled);
      wtAvg7ToggleEl.setAttribute("aria-pressed", String(wtAvg7Enabled));
    }
    if (wtLegendAvg7El) wtLegendAvg7El.hidden = !wtAvg7Enabled;

    const rolling7Points = sortedAsc.map((w) => {
      const targetNum = toDayNumber(parseISODate(w.date));
      const windowLogs = sortedAsc.filter((other) => {
        const d = targetNum - toDayNumber(parseISODate(other.date));
        return d >= 0 && d <= 6;
      });
      const avg = windowLogs.reduce((s, item) => s + item.weight, 0) / Math.max(1, windowLogs.length);
      return { date: w.date, weight: Math.round(avg * 100) / 100 };
    });

    if (wtAvg7Bar && wtAvg7ValEl && wtAvg7DeltaEl) {
      if (wtAvg7Enabled && rolling7Points.length > 0) {
        const curAvg = rolling7Points[rolling7Points.length - 1];
        wtAvg7Bar.hidden = false;
        wtAvg7ValEl.textContent = `${curAvg.weight.toFixed(1)} ${state.unit}`;
        const curDayNum = toDayNumber(parseISODate(curAvg.date));
        const lastWkPt = [...rolling7Points]
          .reverse()
          .find((pt) => curDayNum - toDayNumber(parseISODate(pt.date)) >= 6);
        if (lastWkPt) {
          const delta = Math.round((curAvg.weight - lastWkPt.weight) * 10) / 10;
          wtAvg7DeltaEl.textContent = `vs last wk: ${delta > 0 ? "+" : ""}${delta.toFixed(1)} ${state.unit}`;
          wtAvg7DeltaEl.style.color = delta === 0 ? "var(--text-muted)" : delta < 0 ? "#4ade80" : "#f472b6";
        } else {
          wtAvg7DeltaEl.textContent = "Need 7+ days for WoW delta";
          wtAvg7DeltaEl.style.color = "var(--text-muted)";
        }
      } else {
        wtAvg7Bar.hidden = true;
      }
    }

    // Actual weigh-ins smooth curve & area
    if (sortedAsc.length > 0) {
      const coords = sortedAsc.map((w) => ({ x: xForDate(w.date), y: yFor(w.weight), ...w }));
      if (coords.length > 1) {
        const smoothD = buildSmoothPath(coords);
        const baseY = (padT + plotH).toFixed(1);
        const areaD = `${smoothD} L ${coords[coords.length - 1].x.toFixed(1)} ${baseY} L ${coords[0].x.toFixed(1)} ${baseY} Z`;
        svg += `<path class="chart-area-actual" fill="url(#wtAreaGrad)" d="${areaD}"/>`;
        svg += `<path class="chart-line-actual" d="${smoothD}"/>`;
      }
      if (wtAvg7Enabled && rolling7Points.length > 1) {
        const avgCoords = rolling7Points.map((pt) => ({ x: xForDate(pt.date), y: yFor(pt.weight), ...pt }));
        svg += `<path class="chart-line-avg7" d="${buildSmoothPath(avgCoords)}"/>`;
      }
      coords.forEach((pt) => {
        svg += `<circle class="chart-dot-actual" cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4.8"><title>${escapeXml(pt.date)}: ${pt.weight} ${escapeXml(state.unit)}${pt.note ? " — " + escapeXml(pt.note) : ""}</title></circle>`;
      });
    }

    // Sparse date ticks along X axis (skip ticks closer than 56px to prevent overlap)
    const seenTickDates = new Set();
    const tickSourceDates = [];
    if (sortedAsc.length > 0) {
      tickSourceDates.push(sortedAsc[0].date);
      if (!canShowProjection) {
        if (sortedAsc.length > 2) tickSourceDates.push(sortedAsc[Math.floor(sortedAsc.length / 2)].date);
        tickSourceDates.push(sortedAsc[sortedAsc.length - 1].date);
      }
    }
    if (canShowProjection && projPoints.length > 0) {
      const tickIndices = [0, Math.floor((projPoints.length - 1) / 2), projPoints.length - 1];
      tickIndices.forEach((idx) => tickSourceDates.push(projPoints[idx].date));
    }
    const allTickDates = tickSourceDates.sort();
    let lastTickX = -Infinity;
    allTickDates.forEach((iso, i) => {
      if (seenTickDates.has(iso)) return;
      seenTickDates.add(iso);
      const tx = xForDate(iso);
      const isLast = i === allTickDates.length - 1;
      if (!isLast && tx - lastTickX < 56) return;
      lastTickX = tx;
      svg += `<text class="chart-tick-label" x="${tx.toFixed(1)}" y="${H - padB + 18}" text-anchor="middle">${escapeXml(iso.slice(5))}</text>`;
    });

    svg += `</svg>`;
    el.weightChartWrap.innerHTML = svg;

    // Attach interactive vertical crosshair + tooltip for cursor & touch
    const weightSvg = el.weightChartWrap.querySelector("svg");
    if (weightSvg) {
      const hoverPts = [
        ...sortedAsc.map((w) => ({
          x: xForDate(w.date),
          y: yFor(w.weight),
          label: parseISODate(w.date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }),
          value: `${w.weight} ${state.unit}`,
          kind: w.note ? `Actual · ${w.note}` : "Actual weigh-in",
        })),
        ...(canShowProjection
          ? projPoints.slice(1).map((pt) => ({
              x: xForDate(pt.date),
              y: yFor(pt.weight),
              label: parseISODate(pt.date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }),
              value: `${pt.weight} ${state.unit}`,
              kind: "Projected",
            }))
          : []),
      ].sort((a, b) => a.x - b.x);

      attachChartCrosshair(el.weightChartWrap, weightSvg, hoverPts, padL, W - padR, padT, H - padB);
    }

    // Weight History List (newest first)
    el.weightHistoryList.innerHTML = "";
    const sortedDesc = [...sortedAsc].reverse();
    if (sortedDesc.length === 0) {
      const empty = document.createElement("li");
      empty.className = "empty-state";
      empty.textContent = "No weigh-ins logged yet.";
      el.weightHistoryList.appendChild(empty);
      return;
    }

    sortedDesc.forEach((entry, idx) => {
      const prevEntry = sortedDesc[idx + 1] || null;
      const li = document.createElement("li");
      li.className = "food-log-item";

      const left = document.createElement("div");
      const nameEl = document.createElement("span");
      nameEl.className = "food-log-name";
      nameEl.textContent = parseISODate(entry.date).toLocaleDateString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      });
      left.appendChild(nameEl);
      if (entry.note) {
        const noteEl = document.createElement("small");
        noteEl.className = "hint-inline";
        noteEl.style.display = "block";
        noteEl.textContent = entry.note;
        left.appendChild(noteEl);
      }

      const right = document.createElement("div");
      right.className = "food-log-right";

      const wPill = document.createElement("span");
      wPill.className = "food-macro-pill is-kcal";
      wPill.textContent = `${entry.weight} ${state.unit}`;
      right.appendChild(wPill);

      if (prevEntry) {
        const delta = Math.round((entry.weight - prevEntry.weight) * 10) / 10;
        const dPill = document.createElement("span");
        dPill.className = "food-macro-pill";
        dPill.textContent = `${delta > 0 ? "+" : ""}${delta} ${state.unit}`;
        right.appendChild(dPill);
      }

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "mini-btn danger";
      delBtn.title = "Hold to delete weigh-in";
      delBtn.setAttribute("aria-label", `Delete weigh-in from ${entry.date}`);
      delBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`;
      attachHoldToDelete(delBtn, () => {
        state.weightLogs = state.weightLogs.filter((w) => w.id !== entry.id);
        syncLatestWeightToBmr();
        saveState();
        renderWeightTracker();
        renderCalorieCalculator();
      });
      right.appendChild(delBtn);

      li.append(left, right);
      el.weightHistoryList.appendChild(li);
    });
  }

export { renderWeightTracker };

  if (el.weightEditGoalBtn) {
    el.weightEditGoalBtn.addEventListener("click", () => {
      ui.weightSetupOpen = true;
      renderWeightTracker();
    });
  }

  if (el.cancelWeightSetupBtn) {
    el.cancelWeightSetupBtn.addEventListener("click", () => {
      ui.weightSetupOpen = false;
      renderWeightTracker();
    });
  }

  if (el.weightSetupCard) {
    el.weightSetupCard.addEventListener("submit", (e) => {
      e.preventDefault();
      const startW = Math.round(Number(el.setupStartWeightInput.value) * 10) / 10;
      const goalW = Math.round(Number(el.setupGoalWeightInput.value) * 10) / 10;
      const startDate = el.setupStartDateInput.value || todayISO;
      if (Number.isNaN(startW) || startW < 20 || Number.isNaN(goalW) || goalW < 20) return;

      state.startingWeight = startW;
      state.goalWeight = goalW;
      state.weightStartDate = startDate;
      if (!Array.isArray(state.weightLogs) || state.weightLogs.length === 0) {
        state.weightLogs = [{ id: makeId(), date: startDate, weight: startW, note: "Starting weight" }];
      }
      ui.weightSetupOpen = false;
      syncLatestWeightToBmr();
      saveState();
      renderWeightTracker();
      renderCalorieCalculator();
      showToast(`Goal set: ${startW} → ${goalW} ${state.unit} (BMR synced)`);
    });
  }

  if (el.weightLogForm) {
    el.weightLogForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const date = el.wtDateInput.value || todayISO;
      const weight = Math.round(Number(el.wtWeightInput.value) * 10) / 10;
      const note = el.wtNoteInput.value.trim().slice(0, 60);
      if (Number.isNaN(weight) || weight < 20) return;

      const existingIdx = state.weightLogs.findIndex((w) => w.date === date);
      if (existingIdx >= 0) {
        state.weightLogs[existingIdx] = { ...state.weightLogs[existingIdx], weight, note };
      } else {
        state.weightLogs.push({ id: makeId(), date, weight, note });
      }
      const bmrUpdated = syncLatestWeightToBmr();
      saveState();
      el.wtWeightInput.value = "";
      el.wtNoteInput.value = "";
      renderWeightTracker();
      renderCalorieCalculator();
      showToast(
        bmrUpdated
          ? `Logged ${weight} ${state.unit} — BMR & calorie targets updated`
          : `Logged ${weight} ${state.unit} on ${date}`
      );
    });
  }

  if (el.wtGoToBmrBtn) {
    el.wtGoToBmrBtn.addEventListener("click", async () => {
      await setActiveTab("calories");
      const calPanel = document.getElementById("caloriesPanel");
      if (calPanel) {
        calPanel.classList.add("ui2-bmr-open");
      }
      const ui2EditBtn = document.getElementById("ui2EditBmrBtn");
      if (ui2EditBtn) {
        ui2EditBtn.setAttribute("aria-expanded", "true");
      }
      requestAnimationFrame(() => {
        if (!state.calorieProfile.bmrConfigured && el.calAgeInput) {
          if (el.calFormCard) el.calFormCard.scrollIntoView({ behavior: "smooth", block: "start" });
          el.calAgeInput.focus();
          el.calAgeInput.select();
        } else if (el.calGoalGrid) {
          el.calGoalGrid.scrollIntoView({ behavior: "smooth", block: "center" });
        } else if (el.calFormCard) {
          el.calFormCard.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    });
  }

export { renderWeightTracker as render };
