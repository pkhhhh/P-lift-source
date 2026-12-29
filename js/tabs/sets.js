import { findTalktoFitExercise } from "/exercises-3d.js";
import { escapeXml, toISODate, parseISODate, diffDays } from "/js/core/utils.js";
import { ISO_DATE_RE, state } from "/js/core/state.js";
import { el } from "/js/core/dom.js";
import {
  getEffectiveForDate, findTemplateDayByName, getAllRepoExercises, ensureTalktoFitCatalogLoaded,
  isWarmupSet, getEffectiveSetWeight, SETS_RADAR_GROUPS, SETS_TIMEFRAME_DAYS,
  mapRawGroupToRadarAxis, normalizeExerciseKey, fatigueDismissedKey, ui,
} from "/js/core/workspace.js";
import { mapMuscleToSvgZone, createAnatomySVG } from "/js/data/anatomy.js";

  function mapExerciseToRadarGroup(exObj, repoLookup) {
    if (!exObj) return "Core";
    const direct = mapRawGroupToRadarAxis(exObj.muscleGroup || exObj.group);
    if (direct) return direct;

    const rawKey = String(exObj.name || "").trim().toLowerCase();
    const normKey = normalizeExerciseKey(exObj.name);
    if (rawKey && repoLookup.has(rawKey)) {
      const fromRepo = mapRawGroupToRadarAxis(repoLookup.get(rawKey));
      if (fromRepo) return fromRepo;
    }
    if (normKey && repoLookup.has(normKey)) {
      const fromNorm = mapRawGroupToRadarAxis(repoLookup.get(normKey));
      if (fromNorm) return fromNorm;
    }

    // Check TalktoFit 3D catalog aliases/fuzzy match when loaded
    const ttfMatch = exObj.name ? findTalktoFitExercise(exObj.name) : null;
    if (ttfMatch && ttfMatch.group) {
      const fromTtf = mapRawGroupToRadarAxis(ttfMatch.group);
      if (fromTtf) return fromTtf;
    }

    // Clean keyword fallback for custom / untagged exercises (ordered from most specific to generic).
    if (/\brear\s*delt\b|\bface\s*pull\b|\blateral\b|\bfront\s*raise\b|\boverhead\b.*\bpress\b|\bshoulder\b|\barnold\b|\bupright\b/.test(normKey)) return "Shoulders";
    if (/\bleg\s*raise\b|\bcrunch\b|\bplank\b|\bab\b|\babs\b|\bcore\b|\btwist\b|\brollout\b|\bpallof\b|\bwoodchop\b/.test(normKey)) return "Core";
    if (/\bcalf\b|\bcalfs\b|\bcalves\b|\btibialis\b|\bheel\s*walk\b|\bshin\b/.test(normKey)) return "Calves";
    if (
      /\bhamstring\b|\bhamstrings\b|\bleg\s*curl\b|\brdl\b|\bromanian\b|\bstiff\s*leg\b|\bnordic\b|\bgood\s*morning\b|\bhip\s*thrust\b|\bglute\b|\bglutes\b|\bhip\s*abduct|\babductor\b/.test(
        normKey
      )
    ) {
      return "HamsGlutes";
    }
    if (
      /\bquad\b|\bquads\b|\bsquat\b|\bleg\s*press\b|\bleg\s*extension\b|\blunge\b|\bbulgarian\b|\bstep\s*up\b|\bpendulum\b|\bhack\b|\bsissy\b|\badductor\b|\bhip\s*adduct|\bthigh\b|\bleg\b/.test(
        normKey
      )
    ) {
      return "Quads";
    }
    if (/\btricep\b|\btriceps\b|\bpushdown\b|\bskull\b|\bkickback\b|\boverhead\b.*\bextension\b|\bclose\s*grip\b|\bdip\b/.test(normKey)) {
      return /\bchest\s*dip\b/.test(normKey) ? "Chest" : "Triceps";
    }
    if (/\bbicep\b|\bbiceps\b|\bcurl\b|\bhammer\b|\bpreacher\b|\bwrist\b|\bforearm\b/.test(normKey)) return "Biceps";
    if (/\brow\b|\brows\b|\bpull\s*up\b|\bpulldown\b|\blat\b|\blats\b|\bdeadlift\b|\bshrug\b|\bchin\s*up\b|\bback\s*extension\b|\bback\b/.test(normKey)) return "Back";
    if (/\bbench\b|\bchest\b|\bpec\b|\bfly\b|\bcrossover\b|\bpush\s*up\b|\bincline\b.*\bpress\b|\bdecline\b.*\bpress\b/.test(normKey)) return "Chest";
    if (/\bextension\b/.test(normKey)) return "Triceps";
    if (/\boverhead\b/.test(normKey)) return "Shoulders";
    return "Core";
  }

  function renderSetsRadarSvg(countsMap, totalSets) {
    if (!el.setsRadarWrap) return;
    const W = 380;
    const H = 324;
    const cx = W / 2;
    const cy = H / 2 + 2;
    const R = 96;
    const N = SETS_RADAR_GROUPS.length;
    const levels = [0.25, 0.5, 0.75, 1];

    const pointAt = (axisIdx, ratio) => {
      const angle = -Math.PI / 2 + (axisIdx * Math.PI * 2) / N;
      return {
        x: cx + Math.cos(angle) * R * ratio,
        y: cy + Math.sin(angle) * R * ratio,
        cos: Math.cos(angle),
        sin: Math.sin(angle),
      };
    };

    let svg = `<svg class="sets-radar-svg" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;

    // Concentric N-gon grid rings
    levels.forEach((lv) => {
      const pts = SETS_RADAR_GROUPS.map((_, i) => {
        const p = pointAt(i, lv);
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      }).join(" ");
      svg += `<polygon class="sets-radar-grid-ring" points="${pts}"/>`;
    });

    // Radial axes + balanced labels
    SETS_RADAR_GROUPS.forEach((grp, i) => {
      const outer = pointAt(i, 1);
      svg += `<line class="sets-radar-axis" x1="${cx}" y1="${cy}" x2="${outer.x.toFixed(1)}" y2="${outer.y.toFixed(1)}"/>`;

      const lbl = pointAt(i, 1.18);
      const anchor = Math.abs(lbl.cos) < 0.15 ? "middle" : lbl.cos > 0 ? "start" : "end";
      const dy = lbl.sin < -0.75 ? -5 : lbl.sin > 0.75 ? 11 : 4;
      svg += `<text class="sets-radar-label" x="${lbl.x.toFixed(1)}" y="${(lbl.y + dy).toFixed(1)}" text-anchor="${anchor}">${grp.shortLabel}</text>`;
    });

    if (totalSets > 0) {
      const maxGroupSets = Math.max(1, ...SETS_RADAR_GROUPS.map((g) => countsMap[g.id] || 0));
      const polyCoords = SETS_RADAR_GROUPS.map((g, i) => {
        const val = countsMap[g.id] || 0;
        const ratio = val > 0 ? Math.max(0.14, val / maxGroupSets) : 0.05;
        return { ...pointAt(i, ratio), color: g.color, val };
      });
      const ptsStr = polyCoords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
      svg += `<polygon class="sets-radar-poly" points="${ptsStr}"/>`;

      polyCoords.forEach((p) => {
        if (p.val > 0) {
          svg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="${p.color}" stroke="#0e0a1a" stroke-width="1.5"/>`;
        }
      });
    } else {
      svg += `<circle class="sets-radar-center-dot" cx="${cx}" cy="${cy}" r="5"/>`;
    }

    svg += `</svg>`;
    el.setsRadarWrap.innerHTML = svg;
  }

  function renderSetsDistribution() {
    if (!el.setsPanel) return;
    ensureTalktoFitCatalogLoaded();

    // Sync timeframe active pill
    if (el.setsTimeframeBar) {
      el.setsTimeframeBar.querySelectorAll(".sets-tf-btn").forEach((btn) => {
        const isAct = btn.dataset.tf === ui.setsTimeframe;
        btn.classList.toggle("is-active", isAct);
        btn.setAttribute("aria-selected", String(isAct));
      });
    }

    const repoLookup = new Map();
    getAllRepoExercises().forEach((item) => {
      const raw = String(item.name || "").trim().toLowerCase();
      const norm = normalizeExerciseKey(item.name);
      if (raw) repoLookup.set(raw, item.group);
      if (norm) repoLookup.set(norm, item.group);
    });
    // Also index explicit muscleGroup tags from the user's split days & saved presets (takes priority for user's own tags)
    const indexDayExercises = (days, overwrite = false) => {
      (Array.isArray(days) ? days : []).forEach((day) => {
        (Array.isArray(day && day.exercises) ? day.exercises : []).forEach((ex) => {
          if (!ex || !ex.name || !ex.muscleGroup) return;
          const raw = String(ex.name).trim().toLowerCase();
          const norm = normalizeExerciseKey(ex.name);
          if (raw && (overwrite || !repoLookup.has(raw))) repoLookup.set(raw, ex.muscleGroup);
          if (norm && (overwrite || !repoLookup.has(norm))) repoLookup.set(norm, ex.muscleGroup);
        });
      });
    };
    (Array.isArray(state.customPresets) ? state.customPresets : []).forEach((p) => indexDayExercises(p && p.days, false));
    indexDayExercises(state.split, true);

    const maxDays = SETS_TIMEFRAME_DAYS[ui.setsTimeframe] ?? 30;
    const nowDt = parseISODate(toISODate(new Date()));

    const counts = Object.fromEntries(SETS_RADAR_GROUPS.map((g) => [g.id, 0]));
    const sessions = [];

    Object.entries(state.entries || {}).forEach(([iso, entry]) => {
      if (!entry || !ISO_DATE_RE.test(iso)) return;
      const entryDt = parseISODate(iso);
      const ageDays = diffDays(nowDt, entryDt);
      // Today is day one of the rolling window.
      if (ageDays < 0 || ageDays >= maxDays) return;

      const log = entry.workoutLog;
      let sessionSets = 0;
      const sessionGroupCounts = {};
      const sessionExercises = [];
      let sessionDayName = (log && log.dayName) || "";

      if (log && Array.isArray(log.exercises) && log.exercises.length > 0) {
        log.exercises.forEach((ex) => {
          if (!ex || !Array.isArray(ex.sets)) return;
          const axis = mapExerciseToRadarGroup(ex, repoLookup);
          const loggedSets = [];
          ex.sets.forEach((set) => {
            if (!set) return;
            if (set.done === false && !entry.completed) return;
            if (set.skipped === true || isWarmupSet(set)) return;
            const hasLiveVal =
              (set.weightDone !== "" && set.weightDone != null) ||
              (set.repsDone !== "" && set.repsDone != null) ||
              (set.repsLeft !== "" && set.repsLeft != null) ||
              (set.repsRight !== "" && set.repsRight != null);
            const hasLegacyVal =
              set.done === true ||
              (set.done !== false && (Number(set.reps) > 0 || Number(set.weight) > 0));
            if (!hasLiveVal && !hasLegacyVal) return;
            counts[axis] = (counts[axis] || 0) + 1;
            sessionGroupCounts[axis] = (sessionGroupCounts[axis] || 0) + 1;
            sessionSets += 1;
            const w = set.weightDone !== "" && set.weightDone != null ? set.weightDone : (set.weight ?? set.weightGoal ?? "");
            const r = set.repsDone !== "" && set.repsDone != null ? set.repsDone : (set.reps ?? set.repGoal ?? "");
            loggedSets.push({
              weight: w,
              reps: r,
              setType: set.setType || "normal",
            });
          });
          if (loggedSets.length > 0) {
            sessionExercises.push({
              name: ex.name || "Exercise",
              muscleLabel: (ex.muscleGroup && ex.muscleGroup.trim()) || axis,
              axis,
              sets: loggedSets,
            });
          }
        });
      }

      // Fallback: if the user marked this workout day Completed without entering individual weight/rep logs,
      // count the planned working sets from that day's split template so completed sessions still update Sets.
      if (!log?.exercises?.length && entry.completed === true) {
        const eff = getEffectiveForDate(iso);
        const effDay = eff && eff.day;
        if (effDay && !effDay.isRest) {
          sessionDayName = sessionDayName || effDay.name || "Workout";
          const tpl = findTemplateDayByName(effDay) || effDay;
          (Array.isArray(tpl.exercises) ? tpl.exercises : []).forEach((ex) => {
            if (!ex) return;
            const plannedArr = Array.isArray(ex.sets) ? ex.sets.filter((s) => !isWarmupSet(s)) : [];
            const plannedSets = plannedArr.length;
            if (plannedSets <= 0) return;
            const axis = mapExerciseToRadarGroup(ex, repoLookup);
            counts[axis] = (counts[axis] || 0) + plannedSets;
            sessionGroupCounts[axis] = (sessionGroupCounts[axis] || 0) + plannedSets;
            sessionSets += plannedSets;
            sessionExercises.push({
              name: ex.name || "Exercise",
              muscleLabel: (ex.muscleGroup && ex.muscleGroup.trim()) || axis,
              axis,
              sets: plannedArr.map((s) => ({
                weight: s.weightGoal ?? "",
                reps: s.repGoal ?? "",
                setType: "normal",
              })),
            });
          });
        }
      }

      if (sessionSets > 0) {
        sessions.push({
          iso,
          dayName: sessionDayName || "Workout",
          totalSets: sessionSets,
          groups: Object.keys(sessionGroupCounts),
          exercises: sessionExercises,
        });
      }
    });

    sessions.sort((a, b) => b.iso.localeCompare(a.iso));

    const totalSets = SETS_RADAR_GROUPS.reduce((sum, g) => sum + (counts[g.id] || 0), 0);
    const workoutCount = sessions.length;
    const groupsHit = SETS_RADAR_GROUPS.filter((g) => (counts[g.id] || 0) > 0).length;
    const avgSets = workoutCount > 0 ? totalSets / workoutCount : 0;

    // 1. Update KPI Cards
    if (el.setsKpiTotal) el.setsKpiTotal.textContent = totalSets > 0 ? String(totalSets) : "--";
    if (el.setsKpiSub) el.setsKpiSub.textContent = `Sets: ${totalSets.toFixed(1)}`;
    if (el.setsKpiWorkouts) el.setsKpiWorkouts.textContent = String(workoutCount);
    if (el.setsKpiGroupsHit) el.setsKpiGroupsHit.textContent = `Muscle Groups Hit: ${groupsHit}/${SETS_RADAR_GROUPS.length}`;
    if (el.setsKpiAvg) el.setsKpiAvg.textContent = avgSets.toFixed(1);

    // 2. Render 9-Axis Radar SVG
    renderSetsRadarSvg(counts, totalSets);

    // 3. Render 3x3 Legend Pills
    const groupMetaById = Object.fromEntries(SETS_RADAR_GROUPS.map((g) => [g.id, g]));
    if (el.setsLegendGrid) {
      el.setsLegendGrid.innerHTML = "";
      SETS_RADAR_GROUPS.forEach((grp) => {
        const val = counts[grp.id] || 0;
        const pct = totalSets > 0 ? Math.round((val / totalSets) * 100) : 0;
        const pill = document.createElement("div");
        pill.className = "sets-legend-pill";
        const dot = document.createElement("span");
        dot.className = "sets-dot";
        dot.style.backgroundColor = grp.color;
        const nameSpan = document.createElement("span");
        nameSpan.textContent = grp.shortLabel;
        const pctSpan = document.createElement("span");
        pctSpan.className = "sets-legend-pct";
        pctSpan.textContent = `${pct}%`;
        pill.append(dot, nameSpan, pctSpan);
        el.setsLegendGrid.appendChild(pill);
      });
    }

    // 3b. Compute & Render Neglected + Possible Overtraining Warnings
    // Only warn once at least one full split cycle of training days is completed,
    // and never trigger an overtraining warning below 15 sets/week per muscle group.
    const neglectedIds = new Set();
    const overtrainedIds = new Set();
    const splitTrainingDays = Math.max(
      1,
      (Array.isArray(state.split) ? state.split : []).filter((d) => d && !d.isRest).length
    );
    const hasCompletedFullCycle = workoutCount >= splitTrainingDays;

    if (totalSets > 0 && hasCompletedFullCycle) {
      const oldestIso = sessions[sessions.length - 1].iso;
      const newestIso = sessions[0].iso;
      const activeSpanWeeks = Math.max(1, (diffDays(parseISODate(newestIso), parseISODate(oldestIso)) + 1) / 7);
      const spanWeeks = maxDays === Infinity ? activeSpanWeeks : Math.max(1, Math.min(maxDays / 7, activeSpanWeeks));

      const neglectedPctThreshold = Math.max(4, Math.round((100 / SETS_RADAR_GROUPS.length) * 0.45));
      SETS_RADAR_GROUPS.forEach((grp) => {
        const val = counts[grp.id] || 0;
        const pct = (val / totalSets) * 100;
        const weeklySets = val / spanWeeks;

        // Neglected: 0 sets across >= 1 full cycle, or < half of an equal group share when >= 12 total sets logged
        if (val === 0 || (totalSets >= 12 && pct < neglectedPctThreshold)) {
          neglectedIds.add(grp.id);
        }

        // Possible overtraining: strictly requires >= 15 sets/week for that muscle group
        if (weeklySets >= 15 && (weeklySets >= 20 || pct >= 35)) {
          overtrainedIds.add(grp.id);
        }
      });
    }

    if (el.setsWarningsWrap) {
      el.setsWarningsWrap.innerHTML = "";
      const hasWarnings = totalSets > 0 && (overtrainedIds.size > 0 || neglectedIds.size > 0);
      el.setsWarningsWrap.hidden = !hasWarnings;

      if (hasWarnings) {
        if (overtrainedIds.size > 0) {
          const listStr = [...overtrainedIds]
            .map((id) => `${groupMetaById[id]?.label || id} (${counts[id]} sets · ${Math.round((counts[id] / totalSets) * 100)}%)`)
            .join(", ");
          const card = document.createElement("div");
          card.className = "sets-warning-card is-overtrained";
          card.setAttribute("role", "alert");
          card.innerHTML = `
            <svg class="sets-warning-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
              <line x1="12" y1="9" x2="12" y2="13"/>
              <line x1="12" y1="17" x2="12.01" y2="17"/>
            </svg>
            <div>
              <strong class="sets-warning-title">Possible Overtraining</strong>
              <p class="sets-warning-desc">${escapeXml(listStr)} — high volume concentration. Watch joint fatigue and recovery.</p>
            </div>
          `;
          el.setsWarningsWrap.appendChild(card);
        }

        if (neglectedIds.size > 0) {
          const listStr = [...neglectedIds]
            .map((id) => `${groupMetaById[id]?.label || id} (${counts[id]} ${counts[id] === 1 ? "set" : "sets"})`)
            .join(", ");
          const card = document.createElement("div");
          card.className = "sets-warning-card is-neglected";
          card.setAttribute("role", "status");
          card.innerHTML = `
            <svg class="sets-warning-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10"/>
              <line x1="12" y1="8" x2="12" y2="12"/>
              <line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
            <div>
              <strong class="sets-warning-title">Neglected Muscles</strong>
              <p class="sets-warning-desc">${escapeXml(listStr)} — add a few working sets to stay balanced.</p>
            </div>
          `;
          el.setsWarningsWrap.appendChild(card);
        }
      }
    }

    // 4. Render Detailed Breakdown
    if (el.setsBreakdownList) {
      el.setsBreakdownList.innerHTML = "";
      if (totalSets === 0) {
        const empty = document.createElement("div");
        empty.className = "card sets-empty-card";
        empty.textContent = "No Sets Distribution Data";
        el.setsBreakdownList.appendChild(empty);
      } else {
        const sorted = [...SETS_RADAR_GROUPS].sort((a, b) => (counts[b.id] || 0) - (counts[a.id] || 0));
        sorted.forEach((grp) => {
          const val = counts[grp.id] || 0;
          const pct = totalSets > 0 ? (val / totalSets) * 100 : 0;

          const row = document.createElement("div");
          row.className = "card sets-breakdown-row";

          const top = document.createElement("div");
          top.className = "sets-breakdown-top";

          const nameWrap = document.createElement("span");
          nameWrap.className = "sets-breakdown-name";
          const dot = document.createElement("span");
          dot.className = "sets-dot";
          dot.style.backgroundColor = grp.color;
          nameWrap.append(dot, document.createTextNode(grp.label));

          if (overtrainedIds.has(grp.id)) {
            const tag = document.createElement("span");
            tag.className = "sets-status-tag is-overtrained";
            tag.textContent = "High Volume";
            nameWrap.appendChild(tag);
          } else if (neglectedIds.has(grp.id)) {
            const tag = document.createElement("span");
            tag.className = "sets-status-tag is-neglected";
            tag.textContent = "Neglected";
            nameWrap.appendChild(tag);
          }

          const vals = document.createElement("span");
          vals.className = "sets-breakdown-vals";
          vals.innerHTML = `<strong>${val}</strong> set${val === 1 ? "" : "s"} &middot; ${Math.round(pct)}%`;

          top.append(nameWrap, vals);

          const track = document.createElement("div");
          track.className = "sets-bar-track";
          const fill = document.createElement("div");
          fill.className = "sets-bar-fill";
          fill.style.width = `${Math.max(val > 0 ? 4 : 0, Math.min(100, pct)).toFixed(1)}%`;
          fill.style.backgroundColor = grp.color;
          track.appendChild(fill);

          row.append(top, track);
          el.setsBreakdownList.appendChild(row);
        });
      }
    }

    // 5. Render History
    if (el.setsHistoryCount) {
      el.setsHistoryCount.textContent = `${workoutCount} record${workoutCount === 1 ? "" : "s"}`;
    }
    if (el.setsHistoryList) {
      el.setsHistoryList.innerHTML = "";
      if (sessions.length === 0) {
        const empty = document.createElement("div");
        empty.className = "card sets-empty-card";
        empty.textContent = "No workout history yet.";
        el.setsHistoryList.appendChild(empty);
      } else {
        const colorByGroup = Object.fromEntries(SETS_RADAR_GROUPS.map((g) => [g.id, g.color]));
        const unit = state.unit || "kg";
        sessions.forEach((sess) => {
          const card = document.createElement("div");
          card.className = "card sets-history-card is-expandable";

          const headerBtn = document.createElement("button");
          headerBtn.type = "button";
          headerBtn.className = "sets-history-toggle";
          headerBtn.setAttribute("aria-expanded", "false");

          const top = document.createElement("div");
          top.className = "sets-history-top";

          const left = document.createElement("div");
          const title = document.createElement("div");
          title.className = "sets-history-title";
          title.textContent = sess.dayName;
          const dateEl = document.createElement("div");
          dateEl.className = "sets-history-date";
          dateEl.textContent = parseISODate(sess.iso).toLocaleDateString(undefined, {
            weekday: "short",
            month: "short",
            day: "numeric",
            year: "numeric",
          });
          left.append(title, dateEl);

          const rightMeta = document.createElement("div");
          rightMeta.className = "sets-history-right";
          const badge = document.createElement("span");
          badge.className = "sets-history-sets-pill";
          badge.textContent = `${sess.totalSets} set${sess.totalSets === 1 ? "" : "s"}`;

          const chev = document.createElement("span");
          chev.className = "sets-history-chevron";
          chev.setAttribute("aria-hidden", "true");
          chev.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`;
          rightMeta.append(badge, chev);

          top.append(left, rightMeta);

          const chips = document.createElement("div");
          chips.className = "sets-history-chips";
          sess.groups.forEach((gId) => {
            const chip = document.createElement("span");
            chip.className = "sets-history-chip";
            const dot = document.createElement("span");
            dot.className = "sets-dot";
            dot.style.backgroundColor = colorByGroup[gId] || "#b4a7ff";
            chip.append(dot, document.createTextNode(groupMetaById[gId]?.shortLabel || gId));
            chips.appendChild(chip);
          });

          headerBtn.append(top, chips);

          const details = document.createElement("div");
          details.className = "sets-history-details";
          details.hidden = true;

          (sess.exercises || []).forEach((ex) => {
            const exRow = document.createElement("div");
            exRow.className = "sets-history-ex-row";

            const exHead = document.createElement("div");
            exHead.className = "sets-history-ex-head";

            const exLeft = document.createElement("div");
            exLeft.className = "sets-history-ex-left";
            const exName = document.createElement("strong");
            exName.className = "sets-history-ex-name";
            exName.textContent = ex.name;

            const muscleTag = document.createElement("span");
            muscleTag.className = "sets-history-muscle-tag";
            const mDot = document.createElement("span");
            mDot.className = "sets-dot";
            mDot.style.backgroundColor = colorByGroup[ex.axis] || "#b4a7ff";
            muscleTag.append(mDot, document.createTextNode(ex.muscleLabel));

            exLeft.append(exName, muscleTag);

            const exCount = document.createElement("span");
            exCount.className = "sets-history-ex-count";
            exCount.textContent = `${ex.sets.length} set${ex.sets.length === 1 ? "" : "s"}`;

            exHead.append(exLeft, exCount);

            const setChips = document.createElement("div");
            setChips.className = "sets-history-set-chips";
            ex.sets.forEach((s, idx) => {
              const sc = document.createElement("span");
              sc.className = "sets-history-set-pill";
              const wStr = s.weight !== "" && s.weight != null && Number(s.weight) > 0 ? `${s.weight} ${unit}` : "BW";
              const rStr = s.reps !== "" && s.reps != null ? `${s.reps}` : "—";
              const tag = s.setType === "drop" ? " · D" : s.setType === "failure" ? " · F" : "";
              sc.textContent = `#${idx + 1}: ${wStr} × ${rStr}${tag}`;
              setChips.appendChild(sc);
            });

            exRow.append(exHead, setChips);
            details.appendChild(exRow);
          });

          headerBtn.addEventListener("click", () => {
            const open = details.hidden;
            details.hidden = !open;
            card.classList.toggle("is-expanded", open);
            headerBtn.setAttribute("aria-expanded", String(open));
          });

          card.append(headerBtn, details);
          el.setsHistoryList.appendChild(card);
        });
      }
    }

    renderWeeklyVolumeHeatmap();
    renderFatigueMonitor();
  }

  // =========================================================================
  // PART B (7, 9, 10) & PART C (11, 12) MODULES
  // =========================================================================

  // Feature 7: Weekly Muscle Volume Heatmap (Last 7 Days, excluding W sets)
  function expandToDetailedAndClassicZones(rawName) {
    const g = String(rawName || "").trim().toLowerCase();
    if (!g) return [];
    if (g === "chest" || g.includes("pec")) return ["Chest"];
    if (g === "lats" || g === "lat") return ["Lats", "Back"];
    if (g === "upper back" || g.includes("rhomboid") || g.includes("mid back")) return ["Upper Back", "Back"];
    if (g === "lower back" || g.includes("erector")) return ["Lower Back", "Back"];
    if (g === "traps" || g.includes("trapezius")) return ["Traps", "Back"];
    if (g === "back") return ["Lats", "Upper Back", "Lower Back", "Traps", "Back"];
    if (g === "front delts" || g.includes("anterior delt")) return ["Front Delts", "Shoulders"];
    if (g === "side delts" || g.includes("lateral delt")) return ["Side Delts", "Shoulders"];
    if (g === "rear delts" || g.includes("posterior delt")) return ["Rear Delts", "Shoulders"];
    if (g === "shoulders" || g.includes("delt")) return ["Front Delts", "Side Delts", "Rear Delts", "Shoulders"];
    if (g === "triceps" || g.includes("tricep")) return ["Triceps"];
    if (g === "biceps" || g.includes("bicep") || g.includes("brachialis")) return ["Biceps"];
    if (g === "forearms" || g.includes("forearm") || g.includes("wrist")) return ["Forearms"];
    if (g === "arms") return ["Biceps", "Triceps", "Forearms"];
    if (g === "obliques" || g.includes("serratus")) return ["Obliques", "Core"];
    if (g === "core" || g === "abs" || g.includes("abdom")) return ["Core"];
    if (g === "hip flexors") return ["Hip Flexors", "Quads"];
    if (g === "adductors") return ["Adductors", "Quads"];
    if (g === "abductors") return ["Abductors", "Glutes"];
    if (g === "quads" || g === "quad") return ["Quads"];
    if (g === "hamstrings" || g === "hamstring") return ["Hamstrings"];
    if (g === "glutes" || g === "glute") return ["Glutes"];
    if (g === "calves" || g === "calf") return ["Calves"];
    if (g === "tibialis" || g === "chins" || g === "shins") return ["Tibialis", "Chins"];
    if (g === "legs") return ["Quads", "Hamstrings", "Glutes", "Calves"];
    if (g === "neck") return ["Neck"];
    return [rawName.trim()];
  }

  function inferSpecificZonesFromExerciseName(exName) {
    const k = normalizeExerciseKey(exName);
    if (!k) return [];
    // Triceps
    if (/\btricep|\bpushdown\b|\bskull\s*crush|\bkickback\b|\bfrench\s*press\b|\bjm\s*press\b|\bclose[\s-]*grip\s*bench|\boverhead\s*(cable|rope|db|dumbbell)?\s*ext|\bdip\b|\bdips\b/.test(k)) {
      return ["Triceps"];
    }
    // Biceps
    if (/\bbicep|\bcurl\b|\bpreacher\b|\bconcentration\b|\bhammer\b|\bspider\b/.test(k)) {
      return ["Biceps"];
    }
    // Forearms
    if (/\bforearm|\bwrist\b|\bfarmer|\bgrip\b|\breverse\s*curl\b/.test(k)) {
      return ["Forearms"];
    }
    // Back sub-regions
    if (/\blat\s*pull|\bpull[\s-]*up\b|\bchin[\s-]*up\b|\bpullover\b|\bstraight[\s-]*arm\b/.test(k)) {
      return ["Lats", "Back"];
    }
    if (/\bshrug\b|\btrap\b|\btraps\b/.test(k)) {
      return ["Traps", "Back"];
    }
    if (/\bback\s*ext|\bhyperext|\bgood\s*morning\b|\brack\s*pull\b|\bsuperman\b/.test(k)) {
      return ["Lower Back", "Back"];
    }
    if (/\brow\b|\brows\b|\bseal\s*row|\bchest[\s-]*supported|\bt[\s-]*bar\b|\bmeadows\b/.test(k)) {
      return ["Upper Back", "Lats", "Back"];
    }
    if (/\bdeadlift\b/.test(k)) {
      return /\bromanian\b|\brdl\b|\bstiff/.test(k)
        ? ["Hamstrings", "Glutes", "Lower Back", "Back"]
        : ["Lower Back", "Upper Back", "Hamstrings", "Glutes", "Back"];
    }
    // Shoulders sub-regions
    if (/\bface\s*pull|\brear\s*delt|\breverse\s*fly|\breverse\s*pec/.test(k)) {
      return ["Rear Delts", "Upper Back", "Shoulders"];
    }
    if (/\blateral\s*raise|\bside\s*raise|\bupright\s*row\b/.test(k)) {
      return ["Side Delts", "Shoulders"];
    }
    if (/\boverhead\s*press|\bmilitary\s*press|\bshoulder\s*press|\barnold\s*press|\bfront\s*raise|\bohp\b/.test(k)) {
      return ["Front Delts", "Side Delts", "Shoulders"];
    }
    // Chest
    if (/\bbench\b|\bchest\b|\bfly\b|\bflye\b|\bpec\b|\bcable\s*cross|\bpush[\s-]*up\b/.test(k)) {
      return ["Chest"];
    }
    // Legs
    if (/\bcalf\b|\bcalves\b/.test(k)) return ["Calves"];
    if (/\btibialis\b|\bshin\b/.test(k)) return ["Tibialis", "Chins"];
    if (/\bhip\s*thrust|\bglute\b|\bkickback\b/.test(k)) return ["Glutes"];
    if (/\bleg\s*curl|\bhamstring|\bnordic\b/.test(k)) return ["Hamstrings"];
    if (/\bsquat\b|\bleg\s*press|\bleg\s*ext|\blunge\b|\bbulgarian\b|\bhack\b|\bquad\b/.test(k)) return ["Quads"];
    if (/\bab\b|\babs\b|\bcrunch\b|\bplank\b|\bleg\s*raise|\bcore\b|\bwoodchop|\bpallof/.test(k)) return ["Core"];
    return [];
  }

  function resolveHeatmapZones(ex, repoItemLookup) {
    if (!ex) return [];
    const rawGrp = String(ex.muscleGroup || ex.group || "").trim();
    const rawKey = String(ex.name || "").trim().toLowerCase();
    const normKey = normalizeExerciseKey(ex.name);
    const broadGroups = new Set(["", "back", "shoulders", "arms", "legs", "full body", "other"]);

    // 1. If muscleGroup is already specific (e.g., "Triceps", "Lats", "Upper Back", "Chest", "Quads"), use it!
    if (rawGrp && !broadGroups.has(rawGrp.toLowerCase())) {
      return [...new Set(expandToDetailedAndClassicZones(rawGrp))];
    }

    // 2. Otherwise check the exercise library for exact anatomical primaryGroups
    const repoItem = (rawKey && repoItemLookup.get(rawKey)) || (normKey && repoItemLookup.get(normKey)) || null;
    if (repoItem) {
      const primaries = Array.isArray(repoItem.primaryGroups) && repoItem.primaryGroups.length > 0
        ? repoItem.primaryGroups
        : repoItem.group
        ? [repoItem.group]
        : [];
      const specificFromRepo = primaries.filter((g) => g && !broadGroups.has(String(g).toLowerCase()));
      if (specificFromRepo.length > 0) {
        return [...new Set(specificFromRepo.flatMap(expandToDetailedAndClassicZones))];
      }
    }

    // 3. Check specific exercise name keywords (e.g., Lat Pulldown -> Lats, Rope Pushdown -> Triceps, Barbell Row -> Upper Back + Lats)
    const fromName = inferSpecificZonesFromExerciseName(ex.name);
    if (fromName.length > 0) return [...new Set(fromName)];

    // 4. Check TalktoFit 3D catalog if loaded
    const ttf = ex.name ? findTalktoFitExercise(ex.name) : null;
    if (ttf && ttf.group) {
      return [...new Set(expandToDetailedAndClassicZones(ttf.group))];
    }

    // 5. Fallback: expand whatever broad group was tagged (e.g., "Back" -> Lats/Upper Back/Lower Back/Traps/Back)
    if (rawGrp) return [...new Set(expandToDetailedAndClassicZones(rawGrp))];
    return [];
  }

  function renderWeeklyVolumeHeatmap() {
    const wrap = document.getElementById("volumeHeatmapSvgWrap");
    const detailPill = document.getElementById("volumeHeatmapDetailPill");
    if (!wrap || typeof createAnatomySVG !== "function") return;

    const repoItemLookup = new Map();
    getAllRepoExercises().forEach((item) => {
      if (!item || !item.name) return;
      repoItemLookup.set(item.name.trim().toLowerCase(), item);
      const nk = normalizeExerciseKey(item.name);
      if (nk && !repoItemLookup.has(nk)) repoItemLookup.set(nk, item);
    });

    const nowDt = parseISODate(toISODate(new Date()));
    const groupCounts = {};

    const creditExercise = (ex, setCount) => {
      if (setCount <= 0) return;
      const zones = resolveHeatmapZones(ex, repoItemLookup);
      zones.forEach((z) => {
        groupCounts[z] = (groupCounts[z] || 0) + setCount;
      });
    };

    Object.entries(state.entries || {}).forEach(([iso, entry]) => {
      if (!entry || !ISO_DATE_RE.test(iso)) return;
      const age = diffDays(nowDt, parseISODate(iso));
      if (age < 0 || age >= 7) return;
      const log = entry.workoutLog;

      if (log && Array.isArray(log.exercises) && log.exercises.length > 0) {
        log.exercises.forEach((ex) => {
          if (!ex || !Array.isArray(ex.sets)) return;
          const workingSets = ex.sets.filter((s) => {
            if (!s || s.skipped || isWarmupSet(s)) return false;
            if (s.done === false && !entry.completed) return false;
            const hasLive =
              (s.weightDone !== "" && s.weightDone != null) ||
              (s.repsDone !== "" && s.repsDone != null) ||
              (s.repsLeft !== "" && s.repsLeft != null) ||
              (s.repsRight !== "" && s.repsRight != null);
            const hasLegacy = s.done === true || (s.done !== false && (Number(s.reps) > 0 || Number(s.weight) > 0));
            return hasLive || hasLegacy;
          }).length;
          creditExercise(ex, workingSets);
        });
      } else if (entry.completed === true) {
        // Fallback for days marked Completed without individual set logs (matches radar chart)
        const eff = getEffectiveForDate(iso);
        const effDay = eff && eff.day;
        if (effDay && !effDay.isRest) {
          const tpl = findTemplateDayByName(effDay) || effDay;
          (Array.isArray(tpl.exercises) ? tpl.exercises : []).forEach((ex) => {
            if (!ex) return;
            const planned = Array.isArray(ex.sets) ? ex.sets.filter((s) => !isWarmupSet(s)).length : 0;
            creditExercise(ex, planned);
          });
        }
      }
    });

    wrap.innerHTML = createAnatomySVG([], [], true);
    const tierFor = (n) => (n <= 0 ? 0 : n <= 5 ? 1 : n <= 11 ? 2 : n <= 17 ? 3 : 4);

    wrap.querySelectorAll("[data-group]").forEach((node) => {
      const grp = node.getAttribute("data-group") || "";
      const cnt = groupCounts[grp] || 0;
      node.classList.add(`vh-tier-${tierFor(cnt)}`);
      const showBreakdown = () => {
        if (!detailPill) return;
        detailPill.hidden = false;
        detailPill.textContent = `${grp}: ${cnt} working set${cnt === 1 ? "" : "s"} (last 7d)`;
      };
      node.addEventListener("click", showBreakdown);
      node.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          showBreakdown();
        }
      });
    });
  }
  function renderFatigueMonitor() {
    const banner = document.getElementById("fatigueAlertBanner");
    const textEl = document.getElementById("fatigueAlertText");
    if (!banner || !textEl) return;

    const alerts = [];

    // Check 1: Performance Drop (same exercise e1RM drops for 2+ consecutive sessions)
    const exSessions = new Map();
    Object.keys(state.entries || {})
      .filter((iso) => ISO_DATE_RE.test(iso) && state.entries[iso]?.workoutLog?.exercises)
      .sort()
      .forEach((iso) => {
        state.entries[iso].workoutLog.exercises.forEach((ex) => {
          if (!ex || !ex.name || !Array.isArray(ex.sets)) return;
          let best = 0;
          ex.sets.forEach((s) => {
            if (!s || s.skipped || isWarmupSet(s)) return;
            const r = Number(s.repsDone);
            const w = getEffectiveSetWeight(ex, s);
            if (w > 0 && r >= 1) {
              const e1 = r === 1 ? w : w * (1 + r / 30);
              if (e1 > best) best = e1;
            }
          });
          if (best > 0) {
            const key = ex.name.trim();
            if (!exSessions.has(key)) exSessions.set(key, []);
            exSessions.get(key).push(best);
          }
        });
      });

    for (const [exName, vals] of exSessions.entries()) {
      if (vals.length >= 3) {
        const n = vals.length;
        if (vals[n - 1] < vals[n - 2] - 0.5 && vals[n - 2] < vals[n - 3] - 0.5) {
          alerts.push(`${exName} e1RM down 2 sessions in a row — consider a deload or extra rest day.`);
          break;
        }
      }
    }

    // Check 2: Sustained High Volume (18+ working sets/wk for 3+ consecutive weeks)
    const nowDt = parseISODate(toISODate(new Date()));
    const weeklyByGroup = [{}, {}, {}]; // wk0 = 0..6d, wk1 = 7..13d, wk2 = 14..20d
    Object.entries(state.entries || {}).forEach(([iso, entry]) => {
      if (!entry || !ISO_DATE_RE.test(iso) || !entry.workoutLog?.exercises) return;
      const age = diffDays(nowDt, parseISODate(iso));
      if (age < 0 || age >= 21) return;
      const wkIdx = Math.floor(age / 7);
      entry.workoutLog.exercises.forEach((ex) => {
        if (!ex || !Array.isArray(ex.sets)) return;
        const cnt = ex.sets.filter((s) => s && !s.skipped && !isWarmupSet(s) && (s.done || s.repsDone !== "")).length;
        if (cnt <= 0) return;
        const grp = ex.muscleGroup || "Other";
        weeklyByGroup[wkIdx][grp] = (weeklyByGroup[wkIdx][grp] || 0) + cnt;
      });
    });

    for (const grp of Object.keys(weeklyByGroup[0])) {
      if ((weeklyByGroup[0][grp] || 0) >= 18 && (weeklyByGroup[1][grp] || 0) >= 18 && (weeklyByGroup[2][grp] || 0) >= 18) {
        alerts.push(`${grp} has been at 18+ working sets/week for 3+ consecutive weeks — consider a deload week.`);
        break;
      }
    }

    const alertMsg = alerts.join(" ");
    if (!alertMsg || fatigueDismissedKey === alertMsg) {
      banner.hidden = true;
      return;
    }
    textEl.textContent = alertMsg;
    banner.hidden = false;
  }

export { renderSetsDistribution };

  if (el.setsTimeframeBar) {
    el.setsTimeframeBar.addEventListener("click", (e) => {
      const btn = e.target.closest(".sets-tf-btn");
      if (!btn || !btn.dataset.tf) return;
      ui.setsTimeframe = btn.dataset.tf;
      renderSetsDistribution();
    });
  }

export { renderSetsDistribution as render };
