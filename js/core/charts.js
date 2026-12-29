import { escapeXml } from "/js/core/utils.js";
import { FORBIDDEN_KEYS, state } from "/js/core/state.js";
import { saveState } from "/js/core/db.js";
import { el } from "/js/core/dom.js";
import { ui } from "/js/core/workspace.js";

  function getExerciseExecutionHistory(exerciseName) {
    const target = exerciseName.trim().toLowerCase();
    const dates = Object.keys(state.entries)
      .filter((iso) => state.entries[iso] && state.entries[iso].workoutLog)
      .sort()
      .reverse();

    const sessions = [];
    for (const iso of dates) {
      const log = state.entries[iso].workoutLog;
      const ex = (log.exercises || []).find(
        (item) => item.name && item.name.trim().toLowerCase() === target
      );
      if (!ex) continue;
      const sets = ex.sets || [];
      const hasAnyData = sets.some(
        (s) => s.skipped || (s.weightDone !== "" && s.weightDone != null) || (s.repsDone !== "" && s.repsDone != null)
      );
      if (!hasAnyData) continue;
      sessions.push({
        iso,
        dayName: log.dayName || "Workout",
        sets,
      });
    }
    return sessions;
  }

  function calcE1RM(weight, reps) {
    const w = Number(weight);
    const r = Number(reps);
    if (!Number.isFinite(w) || !Number.isInteger(r) || w <= 0 || r <= 0) return null;
    return r === 1 ? w : w * (1 + r / 30);
  }

  function getActualCycleE1RM(sessions) {
    if (!sessions || sessions.length === 0) return new Map();
    const sortedAsc = [...sessions].sort((a, b) => a.iso.localeCompare(b.iso));
    const cycleMap = new Map();

    let cycleIdx = 0;
    sortedAsc.forEach((sess) => {
      let sessionBest = null;
      sess.sets.forEach((s) => {
        if (s.skipped || s.isWarmup) return;
        const est = calcE1RM(s.weightDone, s.repsDone);
        if (est !== null && (sessionBest === null || est > sessionBest)) {
          sessionBest = est;
        }
      });
      if (sessionBest !== null) {
        cycleMap.set(cycleIdx, { val: sessionBest, iso: sess.iso });
        cycleIdx++;
      }
    });

    return cycleMap;
  }

  function getExpectationConfig(exerciseName) {
    const key = String(exerciseName || "").trim().toLowerCase();
    if (!key || FORBIDDEN_KEYS.has(key)) return null;
    const raw = Object.prototype.hasOwnProperty.call(state.exerciseExpectations, key)
      ? state.exerciseExpectations[key]
      : null;
    if (
      raw &&
      typeof raw === "object" &&
      typeof raw.start === "number" &&
      !Number.isNaN(raw.start) &&
      raw.start > 0
    ) {
      const gain = typeof raw.gain === "number" && !Number.isNaN(raw.gain) ? raw.gain : 0;
      const cycles = typeof raw.cycles === "number" && raw.cycles >= 1 ? Math.round(raw.cycles) : 4;
      const segments = Array.isArray(raw.segments) && raw.segments.length > 0
        ? raw.segments
            .filter((s) => s && typeof s.fromCycle === "number" && typeof s.gain === "number")
            .sort((a, b) => a.fromCycle - b.fromCycle)
        : [{ fromCycle: 0, gain }];
      return {
        start: raw.start,
        gain: segments[segments.length - 1].gain,
        cycles,
        segments,
      };
    }
    return null;
  }

  function setExpectationConfig(exerciseName, config) {
    const key = String(exerciseName || "").trim().toLowerCase();
    if (!key || FORBIDDEN_KEYS.has(key)) return;
    if (!config) {
      delete state.exerciseExpectations[key];
    } else {
      state.exerciseExpectations[key] = {
        start: config.start,
        gain: config.gain,
        cycles: config.cycles,
        segments: Array.isArray(config.segments) && config.segments.length > 0
          ? config.segments
          : [{ fromCycle: 0, gain: config.gain }],
      };
    }
    saveState();
  }

  function computeExpectedPoints(expCfg, maxCycle) {
    if (!expCfg) return [];
    const segs = Array.isArray(expCfg.segments) && expCfg.segments.length > 0
      ? [...expCfg.segments].sort((a, b) => a.fromCycle - b.fromCycle)
      : [{ fromCycle: 0, gain: expCfg.gain }];

    const gainForStep = (stepCycle) => {
      let activeGain = segs[0].gain;
      for (const seg of segs) {
        if (seg.fromCycle <= stepCycle) activeGain = seg.gain;
      }
      return activeGain;
    };

    const points = [];
    let current = expCfg.start;
    points.push({ cycle: 0, val: Math.max(0, Math.round(current * 10) / 10) });

    for (let c = 1; c <= maxCycle; c++) {
      current += gainForStep(c);
      points.push({ cycle: c, val: Math.max(0, Math.round(current * 10) / 10) });
    }
    return points;
  }

  function buildSmoothPath(pts) {
    if (!pts || pts.length === 0) return "";
    if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    if (pts.length === 2) {
      return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)} ${pts[1].y.toFixed(1)}`;
    }

    // Fritsch-Carlson monotone cubic spline (smooth, zero overshoot)
    const n = pts.length;
    const dx = [];
    const dy = [];
    const m = [];
    for (let i = 0; i < n - 1; i++) {
      const dxi = pts[i + 1].x - pts[i].x;
      const dyi = pts[i + 1].y - pts[i].y;
      dx.push(dxi);
      dy.push(dyi);
      m.push(dxi !== 0 ? dyi / dxi : 0);
    }

    const tangents = [m[0]];
    for (let i = 1; i < n - 1; i++) {
      if (m[i - 1] * m[i] <= 0) {
        tangents.push(0);
      } else {
        tangents.push((m[i - 1] + m[i]) / 2);
      }
    }
    tangents.push(m[n - 2]);

    for (let i = 0; i < n - 1; i++) {
      if (m[i] === 0) {
        tangents[i] = 0;
        tangents[i + 1] = 0;
      } else {
        const a = tangents[i] / m[i];
        const b = tangents[i + 1] / m[i];
        const s = a * a + b * b;
        if (s > 9) {
          const t = 3 / Math.sqrt(s);
          tangents[i] = t * a * m[i];
          tangents[i + 1] = t * b * m[i];
        }
      }
    }

    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < n - 1; i++) {
      const h = dx[i] / 3;
      const cp1x = pts[i].x + h;
      const cp1y = pts[i].y + tangents[i] * h;
      const cp2x = pts[i + 1].x - h;
      const cp2y = pts[i + 1].y - tangents[i + 1] * h;
      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${pts[i + 1].x.toFixed(1)} ${pts[i + 1].y.toFixed(1)}`;
    }
    return d;
  }

  function updateChartZoomButtons() {
    const isZoomed = ui.chartZoomSpan !== null && ui.chartZoomSpan < ui.chartMaxCycleCache;
    if (el.chartPanLeftBtn) el.chartPanLeftBtn.disabled = !isZoomed || ui.chartZoomStart <= 0;
    if (el.chartPanRightBtn) {
      el.chartPanRightBtn.disabled = !isZoomed || ui.chartZoomStart + ui.chartZoomSpan >= ui.chartMaxCycleCache;
    }
    if (el.chartZoomResetBtn) {
      el.chartZoomResetBtn.textContent = isZoomed ? `${Math.round(ui.chartZoomStart)}–${Math.round(ui.chartZoomStart + ui.chartZoomSpan)}` : "All";
    }
    if (el.chartZoomOutBtn) el.chartZoomOutBtn.disabled = !isZoomed;
    if (el.chartZoomInBtn) el.chartZoomInBtn.disabled = ui.chartZoomSpan !== null && ui.chartZoomSpan <= 3;
  }

  function renderE1RMChart(exerciseName, sessions) {
    const actualMap = getActualCycleE1RM(sessions);
    const expCfg = getExpectationConfig(exerciseName);

    const actualPoints = Array.from(actualMap.entries())
      .map(([cycle, info]) => ({ cycle, val: info.val, iso: info.iso }))
      .sort((a, b) => a.cycle - b.cycle);

    const maxActualCycle = actualPoints.length > 0 ? actualPoints[actualPoints.length - 1].cycle : -1;
    // Always project 3 cycles ahead of the latest logged workout (or at least Cycle 4)
    let maxCycle = Math.max(4, maxActualCycle + 3);
    if (expCfg && expCfg.cycles > maxCycle) {
      maxCycle = expCfg.cycles;
    }
    ui.chartMaxCycleCache = maxCycle;

    // Clamp zoom window
    let viewStart = 0;
    let viewEnd = maxCycle;
    if (ui.chartZoomSpan !== null) {
      const span = Math.max(3, Math.min(maxCycle, ui.chartZoomSpan));
      if (span >= maxCycle) {
        ui.chartZoomSpan = null;
        ui.chartZoomStart = 0;
      } else {
        ui.chartZoomSpan = span;
        ui.chartZoomStart = Math.max(0, Math.min(maxCycle - span, ui.chartZoomStart));
        viewStart = ui.chartZoomStart;
        viewEnd = ui.chartZoomStart + span;
      }
    }
    updateChartZoomButtons();

    const expPoints = expCfg ? computeExpectedPoints(expCfg, maxCycle) : [];

    // Scale Y-axis to the visible zoomed window for maximum clarity
    const visActual = actualPoints.filter((p) => p.cycle >= viewStart && p.cycle <= viewEnd);
    const visExp = expPoints.filter((p) => p.cycle >= viewStart && p.cycle <= viewEnd);
    const allVals = [
      ...visActual.map((p) => p.val),
      ...visExp.map((p) => p.val).filter((v) => v > 0),
    ];

    const wrapW = el.e1rmChartWrap.clientWidth || 580;
    const isCompactChart = wrapW < 430;
    const W = Math.max(300, Math.min(620, Math.round(wrapW - 16)));
    const H = isCompactChart ? 196 : 228;
    const padL = isCompactChart ? 48 : 52;
    const padR = isCompactChart ? 14 : 18;
    const padT = 14;
    const padB = 36;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    let minY = 0;
    let maxY = 100;
    if (allVals.length > 0) {
      const rawMin = Math.min(...allVals);
      const rawMax = Math.max(...allVals);
      const span = Math.max(8, rawMax - rawMin);
      minY = Math.max(0, Math.floor((rawMin - span * 0.25) / 5) * 5);
      maxY = Math.ceil((rawMax + span * 0.25) / 5) * 5;
      if (maxY <= minY) maxY = minY + 15;
    }

    const visibleSpan = Math.max(1, viewEnd - viewStart);
    const xFor = (c) => padL + ((c - viewStart) / visibleSpan) * plotW;
    const yFor = (val) => padT + plotH - ((val - minY) / (maxY - minY)) * plotH;

    let svg = `<svg class="e1rm-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Estimated 1RM progress by cycle">`;
    svg += `<defs>
      <clipPath id="e1rmPlotClip"><rect x="${padL}" y="${padT - 8}" width="${plotW}" height="${plotH + 16}"/></clipPath>
      <linearGradient id="e1rmAreaGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.34"/>
        <stop offset="72%" stop-color="var(--accent)" stop-opacity="0.06"/>
        <stop offset="100%" stop-color="var(--accent)" stop-opacity="0"/>
      </linearGradient>
    </defs>`;

    // Horizontal gridlines & Y ticks
    const tickCount = 4;
    for (let i = 0; i <= tickCount; i++) {
      const val = minY + ((maxY - minY) * i) / tickCount;
      const y = yFor(val);
      svg += `<line class="chart-grid-line" x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}"/>`;
      svg += `<text class="chart-tick-label" x="${padL - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end">${Math.round(val)}</text>`;
    }

    // Subtle baseline axis
    svg += `<line class="chart-axis-line" x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}"/>`;

    // X ticks (visible Cycle range)
    const xStep = visibleSpan > 14 ? Math.ceil(visibleSpan / 9) : 1;
    for (let c = Math.ceil(viewStart); c <= Math.floor(viewEnd); c += xStep) {
      const x = xFor(c);
      svg += `<text class="chart-tick-label" x="${x.toFixed(1)}" y="${H - padB + 18}" text-anchor="middle">${c}</text>`;
    }

    // Axis titles
    svg += `<text class="chart-axis-title" x="${(padL + W - padR) / 2}" y="${H - 4}" text-anchor="middle">Cycle</text>`;
    svg += `<text class="chart-axis-title" x="14" y="${(padT + H - padB) / 2}" text-anchor="middle" transform="rotate(-90 14 ${(padT + H - padB) / 2})">Est. 1RM (${state.unit})</text>`;

    // Clipped plot group for smooth curves, area fill, and dots
    svg += `<g clip-path="url(#e1rmPlotClip)">`;

    // Smooth Expected curve & dots
    const expCoords = expPoints.map((p) => ({ x: xFor(p.cycle), y: yFor(p.val), ...p }));
    if (expCoords.length > 1) {
      svg += `<path class="chart-line-expected" d="${buildSmoothPath(expCoords)}"/>`;
    }
    expCoords.forEach((p) => {
      if (p.cycle < viewStart - 0.5 || p.cycle > viewEnd + 0.5) return;
      svg += `<circle class="chart-dot-expected" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.2"><title>Cycle ${p.cycle} Expected: ${p.val.toFixed(1)} ${state.unit}</title></circle>`;
    });

    // Smooth Actual curve, gradient area fill & dots
    const actualCoords = actualPoints.map((p) => ({ x: xFor(p.cycle), y: yFor(p.val), ...p }));
    if (actualCoords.length > 1) {
      const smoothD = buildSmoothPath(actualCoords);
      const baseY = (padT + plotH).toFixed(1);
      const areaD = `${smoothD} L ${actualCoords[actualCoords.length - 1].x.toFixed(1)} ${baseY} L ${actualCoords[0].x.toFixed(1)} ${baseY} Z`;
      svg += `<path class="chart-area-actual" fill="url(#e1rmAreaGrad)" d="${areaD}"/>`;
      svg += `<path class="chart-line-actual" d="${smoothD}"/>`;
    }
    actualCoords.forEach((p) => {
      if (p.cycle < viewStart - 0.5 || p.cycle > viewEnd + 0.5) return;
      svg += `<circle class="chart-dot-actual" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.8"><title>Cycle ${p.cycle} (${escapeXml(p.iso)}) Actual e1RM: ${p.val.toFixed(1)} ${escapeXml(state.unit)}</title></circle>`;
    });

    svg += `</g>`;
    svg += `</svg>`;
    el.e1rmChartWrap.innerHTML = svg;

    if (actualPoints.length === 0 && expPoints.length === 0) {
      const emptyOverlay = document.createElement("div");
      emptyOverlay.className = "chart-empty-overlay";
      // Center strictly inside the plot area so it never overlaps Y-axis labels or bottom ticks
      emptyOverlay.style.left = `${(padL / W) * 100}%`;
      emptyOverlay.style.right = `${(padR / W) * 100}%`;
      emptyOverlay.style.top = `${(padT / H) * 100}%`;
      emptyOverlay.style.bottom = `${(padB / H) * 100}%`;
      const pill = document.createElement("div");
      pill.className = "chart-empty-pill";
      pill.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>`;
      const txt = document.createElement("span");
      txt.textContent = "Log a workout or set your expectation below to plot your curve";
      pill.appendChild(txt);
      emptyOverlay.appendChild(pill);
      el.e1rmChartWrap.appendChild(emptyOverlay);
    }

    // Attach interactive vertical crosshair + tooltip for cursor & touch
    const e1rmSvg = el.e1rmChartWrap.querySelector("svg");
    if (e1rmSvg) {
      const hoverPts = [];
      for (let c = Math.ceil(viewStart); c <= Math.floor(viewEnd); c++) {
        const act = actualCoords.find((p) => p.cycle === c);
        const exp = expCoords.find((p) => p.cycle === c);
        if (!act && !exp) continue;
        const primary = act || exp;
        const lines = [];
        if (act) lines.push(`Actual: ${act.val.toFixed(1)} ${state.unit}`);
        if (exp) lines.push(`Expected: ${exp.val.toFixed(1)} ${state.unit}`);
        hoverPts.push({
          x: primary.x,
          y: primary.y,
          label: act ? `Cycle ${c} (${act.iso})` : `Cycle ${c} (Upcoming)`,
          value: lines[0],
          kind: lines[1] || "",
        });
      }
      attachChartCrosshair(el.e1rmChartWrap, e1rmSvg, hoverPts, padL, W - padR, padT, H - padB);
    }
  }

  function attachChartCrosshair(wrapEl, svgEl, points, minX, maxX, minY, maxY) {
    if (!wrapEl || !svgEl || points.length === 0) return;

    const ns = "http://www.w3.org/2000/svg";
    const line = document.createElementNS(ns, "line");
    line.setAttribute("class", "chart-crosshair-line");
    line.setAttribute("y1", String(minY));
    line.setAttribute("y2", String(maxY));
    line.style.display = "none";

    const dot = document.createElementNS(ns, "circle");
    dot.setAttribute("class", "chart-crosshair-dot");
    dot.setAttribute("r", "5.5");
    dot.style.display = "none";

    svgEl.append(line, dot);

    const tooltip = document.createElement("div");
    tooltip.className = "chart-hover-tooltip";
    tooltip.hidden = true;
    wrapEl.appendChild(tooltip);

    const hide = () => {
      line.style.display = "none";
      dot.style.display = "none";
      tooltip.hidden = true;
    };

    const handlePointer = (clientX) => {
      const rect = svgEl.getBoundingClientRect();
      if (rect.width <= 0) return;
      const vbWidth = svgEl.viewBox.baseVal.width || 580;
      const svgX = ((clientX - rect.left) / rect.width) * vbWidth;
      if (svgX < minX - 16 || svgX > maxX + 16) {
        hide();
        return;
      }

      let nearest = points[0];
      let bestDist = Math.abs(points[0].x - svgX);
      for (let i = 1; i < points.length; i++) {
        const d = Math.abs(points[i].x - svgX);
        if (d < bestDist) {
          bestDist = d;
          nearest = points[i];
        }
      }

      line.setAttribute("x1", nearest.x.toFixed(1));
      line.setAttribute("x2", nearest.x.toFixed(1));
      line.style.display = "";

      dot.setAttribute("cx", nearest.x.toFixed(1));
      dot.setAttribute("cy", nearest.y.toFixed(1));
      dot.style.display = "";

      tooltip.textContent = "";
      const valStrong = document.createElement("strong");
      valStrong.textContent = nearest.value;
      const lblSpan = document.createElement("span");
      lblSpan.textContent = nearest.label;
      tooltip.append(valStrong, lblSpan);
      if (nearest.kind) {
        const kindSpan = document.createElement("span");
        kindSpan.textContent = nearest.kind;
        tooltip.appendChild(kindSpan);
      }
      tooltip.hidden = false;

      const wrapRect = wrapEl.getBoundingClientRect();
      const pxX = rect.left - wrapRect.left + (nearest.x / vbWidth) * rect.width;
      const clampedX = Math.max(70, Math.min(wrapRect.width - 70, pxX));
      tooltip.style.left = `${clampedX}px`;
    };

    svgEl.addEventListener("pointermove", (e) => handlePointer(e.clientX));
    svgEl.addEventListener("pointerdown", (e) => handlePointer(e.clientX));
    svgEl.addEventListener("pointerleave", hide);
    svgEl.addEventListener("pointercancel", hide);
  }

  function renderExpectationControls(exerciseName, sessions) {
    el.expStartLabel.textContent = `Cycle 0 (${state.unit})`;
    el.expGainLabel.textContent = `+ / cycle (${state.unit})`;

    const actualMap = getActualCycleE1RM(sessions);
    const expCfg = getExpectationConfig(exerciseName);
    const cycle0Actual = actualMap.get(0);

    if (expCfg) {
      el.expStartInput.value = String(expCfg.start);
      el.expGainInput.value = String(expCfg.gain);
      el.expCyclesInput.value = String(expCfg.cycles);
    } else {
      el.expStartInput.value = cycle0Actual ? cycle0Actual.val.toFixed(1) : "";
      el.expGainInput.value = "";
      el.expCyclesInput.value = String(Math.max(4, actualMap.size + 2));
    }

    if (el.expSlopeHint) {
      const nextCycle = actualMap.size;
      if (expCfg && nextCycle > 0) {
        el.expSlopeHint.hidden = false;
        el.expSlopeHint.textContent =
          `Changing +/cycle updates Cycle ${nextCycle}+ only — Cycles 0–${nextCycle - 1} keep their previous slope. Chart projects 3 cycles ahead.`;
      } else {
        el.expSlopeHint.hidden = true;
      }
    }
  }

export {
  getExerciseExecutionHistory, calcE1RM, getActualCycleE1RM, getExpectationConfig,
  setExpectationConfig, buildSmoothPath, renderE1RMChart, attachChartCrosshair,
  renderExpectationControls,
};
