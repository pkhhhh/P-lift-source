import { ACCENT_PRESETS } from "/js/data/catalog.js";
import { toISODate, parseISODate, toDayNumber, diffDays } from "/js/core/utils.js";
import { ISO_DATE_RE, hexToRgba, state, session } from "/js/core/state.js";
import {
  todayISO, shareImageBlob, showToast, calHistRange, getCurrentTargetCalories,
  getBestCurrentE1RMs, getWeeklySplitShareRows, activeShareMode, activeShareExerciseName,
} from "/js/core/workspace.js";
import { getExerciseExecutionHistory, calcE1RM, getActualCycleE1RM } from "/js/core/charts.js";

  function getCalorieHistoryShareData() {
    const dailyTarget = Math.max(0, Math.round(getCurrentTargetCalories() || 0));
    const nowDt = parseISODate(toISODate(new Date()));
    const maxDays = calHistRange === "all" ? Infinity : Number(calHistRange) || 14;
    const rangeLabel = calHistRange === "all" ? "All Time" : `Last ${maxDays}d`;

    const days = [];
    Object.entries(state.foodLogs || {}).forEach(([iso, items]) => {
      if (!ISO_DATE_RE.test(iso) || !Array.isArray(items) || items.length === 0) return;
      const age = diffDays(nowDt, parseISODate(iso));
      if (age < 0 || age >= maxDays) return;
      let kcal = 0;
      let protein = 0;
      let carbs = 0;
      let fat = 0;
      items.forEach((f) => {
        kcal += Number(f.kcal) || 0;
        protein += Number(f.protein) || 0;
        carbs += Number(f.carbs) || 0;
        fat += Number(f.fat) || 0;
      });
      if (kcal > 0) {
        days.push({
          iso,
          kcal: Math.round(kcal),
          protein: Math.round(protein),
          carbs: Math.round(carbs),
          fat: Math.round(fat),
        });
      }
    });
    days.sort((a, b) => a.iso.localeCompare(b.iso));

    const n = days.length;
    const avgKcal = n > 0 ? Math.round(days.reduce((s, d) => s + d.kcal, 0) / n) : 0;
    const avgP = n > 0 ? Math.round(days.reduce((s, d) => s + d.protein, 0) / n) : 0;
    const avgC = n > 0 ? Math.round(days.reduce((s, d) => s + d.carbs, 0) / n) : 0;
    const avgF = n > 0 ? Math.round(days.reduce((s, d) => s + d.fat, 0) / n) : 0;

    const cp = state.calorieProfile || {};
    const pPct = Math.max(10, Math.min(80, Number(cp.proteinPct) || 30));
    const cPct = Math.max(10, Math.min(80, Number(cp.carbsPct) || 45));
    const fPct = Math.max(5, 100 - pPct - cPct);
    const safeCalTarget = dailyTarget > 0 ? dailyTarget : 2000;
    const targetP = Math.max(1, Math.round((safeCalTarget * (pPct / 100)) / 4));
    const targetC = Math.max(1, Math.round((safeCalTarget * (cPct / 100)) / 4));
    const targetF = Math.max(1, Math.round((safeCalTarget * (fPct / 100)) / 9));

    return {
      days,
      rangeLabel,
      dailyTarget,
      safeCalTarget,
      avgKcal,
      avgP,
      avgC,
      avgF,
      targetP,
      targetC,
      targetF,
    };
  }

  function buildShareText(mode = activeShareMode, exerciseName = activeShareExerciseName) {
    const username = session.currentUser ? session.currentUser.username : "Athlete";
    const dateStr = new Date().toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });

    if (mode === "calories") {
      const cal = getCalorieHistoryShareData();
      return [
        `*P-lift Daily Calories Eaten (${cal.rangeLabel}) · ${username}*`,
        dateStr,
        `• Avg Daily: ${cal.days.length > 0 ? `${cal.avgKcal.toLocaleString()} kcal` : "—"}`,
        `• Daily Target: ${cal.dailyTarget > 0 ? `${cal.dailyTarget.toLocaleString()} kcal` : "—"}`,
        `• Avg Macros: ${cal.avgP}g P / ${cal.avgC}g C / ${cal.avgF}g F`,
        `• Days Logged: ${cal.days.length}`,
      ].join("\n");
    }

    if (mode === "weight") {
      const sorted = [...(state.weightLogs || [])].sort((a, b) => a.date.localeCompare(b.date));
      const latest = sorted.length > 0 ? sorted[sorted.length - 1] : null;
      const currentW = latest ? latest.weight : state.startingWeight;
      const diff =
        state.startingWeight !== null && currentW !== null
          ? Math.round((currentW - state.startingWeight) * 10) / 10
          : 0;
      const lines = [
        `*P-lift Weight Progress · ${username}*`,
        dateStr,
        `• Starting: ${state.startingWeight ?? "—"} ${state.unit}`,
        `• Current: ${currentW ?? "—"} ${state.unit} (${diff > 0 ? "+" : ""}${diff} ${state.unit})`,
        `• Goal: ${state.goalWeight ?? "—"} ${state.unit}`,
        `• Weigh-ins logged: ${sorted.length}`,
      ];
      return lines.join("\n");
    }

    if (mode === "exercise" && exerciseName) {
      const sessions = getExerciseExecutionHistory(exerciseName);
      let bestE1RM = null;
      let totalSets = 0;
      sessions.forEach((s) => {
        (s.sets || []).forEach((st) => {
          if (st.skipped || st.isWarmup) return;
          if (st.weightDone !== "" || st.repsDone !== "") totalSets++;
          const est = calcE1RM(st.weightDone, st.repsDone);
          if (est !== null && (bestE1RM === null || est > bestE1RM)) bestE1RM = est;
        });
      });
      return [
        `*P-lift · ${exerciseName}*`,
        `${username} · ${dateStr}`,
        `• Sessions: ${sessions.length}`,
        `• Sets Done: ${totalSets}`,
        `• Best Est. 1RM: ${bestE1RM !== null ? `${bestE1RM.toFixed(1)} ${state.unit}` : "—"}`,
      ].join("\n");
    }

    const sections = [];
    sections.push(`*P-lift · ${username}*\n${dateStr}`);

    const splitDays = state.repeatMode === "weekly" ? state.split.slice(0, 7) : state.split;
    if (splitDays.length > 0) {
      const title = state.splitName ? `*Split: ${state.splitName}*` : "*Weekly Split*";
      const dayLines = splitDays.map((d, idx) => {
        if (d.isRest && (!d.exercises || d.exercises.length === 0)) {
          return `• Day ${idx + 1}: ${d.name}`;
        }
        const groups = Array.isArray(d.muscleGroups) && d.muscleGroups.length > 0
          ? ` [${d.muscleGroups.join(", ")}]`
          : "";
        const exNames = (d.exercises || []).map((ex) => ex.name).join(", ");
        return `• Day ${idx + 1} — ${d.name}${groups}${exNames ? `\n  ${exNames}` : ""}`;
      });
      sections.push(`${title}\n${dayLines.join("\n")}`);
    }

    const bestLifts = getBestCurrentE1RMs();
    if (bestLifts.length > 0) {
      const liftLines = bestLifts.map(
        (item) => `• ${item.name}: ${item.e1rm.toFixed(1)} ${state.unit}`
      );
      sections.push(`*Best Current e1RM*\n${liftLines.join("\n")}`);
    }

    return sections.join("\n\n");
  }

  function drawRoundedRectPath(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function truncateCanvasText(ctx, text, maxWidth) {
    const str = String(text || "");
    if (ctx.measureText(str).width <= maxWidth) return str;
    let out = str;
    while (out.length > 1 && ctx.measureText(out + "…").width > maxWidth) {
      out = out.slice(0, -1);
    }
    return out + "…";
  }

  function drawShareCardCanvas(canvas) {
    const W = 1080;
    const splitDaysAll = state.split || [];
    let H = 1350;
    if (activeShareMode === "split" && splitDaysAll.length > 0) {
      let needed = 56 + 270 + 110; // outer pad + header/summary + footer
      splitDaysAll.forEach((d) => {
        const exCount = (d.exercises || []).length;
        const cardHeight = d.isRest && exCount === 0 ? 74 : 74 + Math.max(1, exCount) * 48 + 16;
        needed += cardHeight + 18;
      });
      H = Math.max(1350, Math.min(4800, needed + 56));
    }
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const accentPreset = ACCENT_PRESETS.find((p) => p.id === state.accentColor) || ACCENT_PRESETS[0];
    const accentHex = accentPreset.hex;
    const username = session.currentUser ? session.currentUser.username : "Athlete";
    const dateStr = new Date().toLocaleDateString(undefined, {
      month: "long",
      day: "numeric",
      year: "numeric",
    });
    const bestLifts = getBestCurrentE1RMs();
    const splitRows = getWeeklySplitShareRows();

    // 1. Live theme-aware gradient backdrop (follows active gradient preset or Custom RGB)
    const isUi2Share = document.documentElement.dataset.ui === "v2";
    const rootStyle = getComputedStyle(document.documentElement);
    const readVar = (name, fallback) => (rootStyle.getPropertyValue(name) || "").trim() || fallback;
    const gradBase = isUi2Share ? readVar("--grad-base", "#07050d") : "#010204";
    const gradRgb = readVar("--grad-rgb", "139, 92, 246");
    const grad2Rgb = readVar("--grad-2-rgb", "124, 58, 237");
    const gradLightRgb = readVar("--grad-light-rgb", "167, 139, 250");
    const gradHex = readVar("--grad-hex", "#8b5cf6");
    const gradHex2 = readVar("--grad-hex-2", "#7c3aed");
    const gradCardEnd = readVar("--grad-card-end", "17, 12, 28");
    const isFlatNone = document.documentElement.dataset.gradient === "none";

    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    if (isUi2Share && !isFlatNone) {
      bgGrad.addColorStop(0, gradBase);
      bgGrad.addColorStop(0.5, `rgb(${gradCardEnd})`);
      bgGrad.addColorStop(1, gradBase);
    } else if (isFlatNone) {
      bgGrad.addColorStop(0, "#000000");
      bgGrad.addColorStop(1, "#000000");
    } else {
      bgGrad.addColorStop(0, "#010204");
      bgGrad.addColorStop(0.55, "#020306");
      bgGrad.addColorStop(1, "#010103");
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Rich dual ambient radial glows matching active theme
    const effectiveAccent = isUi2Share ? readVar("--grad-hex-soft", "#a78bfa") : accentHex;
    if (!isFlatNone) {
      const glow1 = ctx.createRadialGradient(180, 160, 20, 180, 160, 760);
      glow1.addColorStop(0, isUi2Share ? `rgba(${gradRgb}, 0.38)` : hexToRgba(effectiveAccent, 0.16));
      glow1.addColorStop(0.55, isUi2Share ? `rgba(${grad2Rgb}, 0.16)` : "rgba(0,0,0,0)");
      glow1.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow1;
      ctx.fillRect(0, 0, W, H);

      const glow2 = ctx.createRadialGradient(900, Math.min(H - 120, 1080), 20, 900, Math.min(H - 120, 1080), 720);
      glow2.addColorStop(0, isUi2Share ? `rgba(${grad2Rgb}, 0.3)` : "rgba(129, 140, 248, 0.12)");
      glow2.addColorStop(0.55, isUi2Share ? `rgba(${gradRgb}, 0.12)` : "rgba(0,0,0,0)");
      glow2.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow2;
      ctx.fillRect(0, 0, W, H);
    }

    // 2. Outer glassmorphic card frame with visible gradient tint & border
    const pad = 56;
    const cardX = pad;
    const cardY = pad;
    const cardW = W - pad * 2;
    const cardH = H - pad * 2;

    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 36);
    if (isUi2Share && !isFlatNone) {
      const cardGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
      cardGrad.addColorStop(0, `rgba(${gradRgb}, 0.24)`);
      cardGrad.addColorStop(0.45, `rgba(${grad2Rgb}, 0.14)`);
      cardGrad.addColorStop(1, `rgba(${gradCardEnd}, 0.92)`);
      ctx.fillStyle = cardGrad;
    } else if (isFlatNone) {
      ctx.fillStyle = "rgba(10, 10, 12, 0.98)";
    } else {
      ctx.fillStyle = "rgba(3, 4, 7, 0.97)";
    }
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = isUi2Share
      ? (isFlatNone ? "rgba(255, 255, 255, 0.12)" : `rgba(${gradLightRgb}, 0.42)`)
      : "rgba(148, 163, 184, 0.16)";
    ctx.stroke();

    // Top gradient accent bar inside card
    drawRoundedRectPath(ctx, cardX + 48, cardY + 42, 96, 8, 4);
    if (isUi2Share && !isFlatNone) {
      const barGrad = ctx.createLinearGradient(cardX + 48, 0, cardX + 144, 0);
      barGrad.addColorStop(0, gradHex);
      barGrad.addColorStop(1, gradHex2);
      ctx.fillStyle = barGrad;
    } else {
      ctx.fillStyle = effectiveAccent;
    }
    ctx.fill();

    // Header: Brand & User info
    const innerX = cardX + 48;
    const innerW = cardW - 96;
    let y = cardY + 98;

    ctx.fillStyle = "#f8fafc";
    ctx.font = '800 54px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
    ctx.textBaseline = "alphabetic";
    ctx.fillText("P-lift", innerX, y);

    // Date pill on right
    ctx.font = '600 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
    const dateWidth = ctx.measureText(dateStr).width;
    const pillW = dateWidth + 36;
    const pillX = innerX + innerW - pillW;
    drawRoundedRectPath(ctx, pillX, y - 34, pillW, 46, 23);
    ctx.fillStyle = isUi2Share ? "rgba(255, 255, 255, 0.035)" : "rgba(7, 10, 16, 0.92)";
    ctx.fill();
    ctx.strokeStyle = isUi2Share ? "rgba(180, 167, 255, 0.28)" : "rgba(148, 163, 184, 0.28)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#cbd5e1";
    ctx.fillText(dateStr, pillX + 18, y - 3);

    y += 46;
    ctx.fillStyle = effectiveAccent;
    ctx.font = '700 32px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
    ctx.fillText(truncateCanvasText(ctx, `@${username}`, innerW), innerX, y);

    // Divider
    y += 32;
    ctx.beginPath();
    ctx.moveTo(innerX, y);
    ctx.lineTo(innerX + innerW, y);
    ctx.strokeStyle = "rgba(148, 163, 184, 0.18)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    y += 46;

    if (activeShareMode === "calories") {
      const cal = getCalorieHistoryShareData();

      ctx.fillStyle = "#94a3b8";
      ctx.font = '700 22px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
      ctx.fillText(`DAILY CALORIES EATEN (${cal.rangeLabel.toUpperCase()})`, innerX, y);
      y += 24;

      const calStats = [
        { lbl: "AVG DAILY", val: cal.days.length > 0 ? `${cal.avgKcal.toLocaleString()} kcal` : "—", accent: true },
        { lbl: "DAILY TARGET", val: cal.dailyTarget > 0 ? `${cal.dailyTarget.toLocaleString()} kcal` : "—" },
        { lbl: "AVG PROTEIN", val: cal.days.length > 0 ? `${cal.avgP}g / ${cal.targetP}g` : "—" },
        { lbl: "DAYS LOGGED", val: String(cal.days.length) },
      ];
      const tileGap = 16;
      const tileW = (innerW - tileGap * 3) / 4;
      calStats.forEach((st, idx) => {
        const tx = innerX + idx * (tileW + tileGap);
        drawRoundedRectPath(ctx, tx, y, tileW, 98, 16);
        ctx.fillStyle = "rgba(5, 6, 10, 0.96)";
        ctx.fill();
        ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = "#94a3b8";
        ctx.font = '700 17px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
        ctx.fillText(st.lbl, tx + 16, y + 32);
        ctx.fillStyle = st.accent ? "#4ade80" : "#f8fafc";
        ctx.font = '800 26px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
        ctx.fillText(truncateCanvasText(ctx, st.val, tileW - 28), tx + 16, y + 74);
      });
      y += 126;

      // Chart container
      const gx = innerX;
      const gy = y;
      const gw = innerW;
      const gh = 680;
      drawRoundedRectPath(ctx, gx, gy, gw, gh, 24);
      ctx.fillStyle = "rgba(3, 4, 7, 0.97)";
      ctx.fill();
      ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const series = [
        { key: "kcal", label: "Calories", color: "#4ade80", target: cal.safeCalTarget },
        { key: "protein", label: "Protein", color: "#c084fc", target: cal.targetP },
        { key: "carbs", label: "Carbs", color: "#22d3ee", target: cal.targetC },
        { key: "fat", label: "Fats", color: "#fbbf24", target: cal.targetF },
      ];

      // Legend row inside graph header
      let legX = gx + 32;
      const legY = gy + 40;
      ctx.font = '700 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
      series.forEach((s) => {
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(legX + 7, legY - 6, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#cbd5e1";
        ctx.fillText(s.label, legX + 22, legY);
        legX += ctx.measureText(s.label).width + 52;
      });

      const pL = gx + 84;
      const pR = gx + gw - 36;
      const pT = gy + 78;
      const pB = gy + gh - 72;
      const pW = pR - pL;
      const pH = pB - pT;

      if (cal.days.length === 0) {
        ctx.fillStyle = "#94a3b8";
        ctx.font = '600 26px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
        ctx.textAlign = "center";
        ctx.fillText("No logged meals in this timeframe yet.", gx + gw / 2, gy + gh / 2);
        ctx.textAlign = "left";
      } else {
        let maxPct = 120;
        cal.days.forEach((d) => {
          series.forEach((s) => {
            const pct = (d[s.key] / Math.max(1, s.target)) * 100;
            if (pct > maxPct) maxPct = pct;
          });
        });
        const yMax = Math.ceil(maxPct / 25) * 25;
        const yFor = (pct) => pT + pH - (Math.max(0, pct) / Math.max(1, yMax)) * pH;
        const xFor = (idx) => (cal.days.length === 1 ? pL + pW / 2 : pL + (idx / (cal.days.length - 1)) * pW);

        // Gridlines (0%, 50%, 100%, yMax)
        const ticks = [0, 50, 100, yMax].filter((v, i, arr) => arr.indexOf(v) === i);
        ticks.forEach((tk) => {
          const ty = yFor(tk);
          ctx.save();
          ctx.setLineDash(tk === 100 ? [8, 6] : [4, 8]);
          ctx.strokeStyle = tk === 100 ? "rgba(74, 222, 128, 0.45)" : "rgba(148, 163, 184, 0.16)";
          ctx.lineWidth = tk === 100 ? 2 : 1.5;
          ctx.beginPath();
          ctx.moveTo(pL, ty);
          ctx.lineTo(pR, ty);
          ctx.stroke();
          ctx.restore();
          ctx.fillStyle = tk === 100 ? "#86efac" : "#64748b";
          ctx.font = '600 18px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
          ctx.fillText(`${tk}%`, gx + 20, ty + 6);
        });

        // Draw each series line + points
        series.forEach((s) => {
          const pts = cal.days.map((d, i) => ({
            x: xFor(i),
            y: yFor((d[s.key] / Math.max(1, s.target)) * 100),
          }));
          if (pts.length >= 2) {
            ctx.beginPath();
            pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
            ctx.strokeStyle = s.color;
            ctx.lineWidth = s.key === "kcal" ? 4.5 : 3;
            ctx.lineJoin = "round";
            ctx.lineCap = "round";
            ctx.stroke();
          }
          pts.forEach((pt) => {
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, s.key === "kcal" ? 6.5 : 4.5, 0, Math.PI * 2);
            ctx.fillStyle = s.color;
            ctx.fill();
          });
        });

        // Date labels along X axis
        const step = Math.max(1, Math.ceil(cal.days.length / 6));
        ctx.fillStyle = "#94a3b8";
        ctx.font = '600 18px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
        ctx.textAlign = "center";
        cal.days.forEach((d, idx) => {
          if (idx % step === 0 || idx === cal.days.length - 1) {
            ctx.fillText(d.iso.slice(5), xFor(idx), pB + 36);
          }
        });
        ctx.textAlign = "left";
      }
    } else if (activeShareMode === "weight") {
      // Weight Variation Graph Only
      const sorted = [...(state.weightLogs || [])].sort((a, b) => a.date.localeCompare(b.date));
      const latest = sorted.length > 0 ? sorted[sorted.length - 1] : null;
      const curW = latest ? latest.weight : state.startingWeight;
      const diff =
        state.startingWeight !== null && curW !== null
          ? Math.round((curW - state.startingWeight) * 10) / 10
          : 0;

      ctx.fillStyle = "#94a3b8";
      ctx.font = '700 22px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
      ctx.fillText("WEIGHT VARIATION GRAPH", innerX, y);
      y += 24;

      const wtStats = [
        { lbl: "STARTING", val: state.startingWeight !== null ? `${state.startingWeight} ${state.unit}` : "—" },
        { lbl: "CURRENT", val: curW !== null ? `${curW} ${state.unit}` : "—" },
        { lbl: "GOAL", val: state.goalWeight !== null ? `${state.goalWeight} ${state.unit}` : "—" },
        { lbl: "CHANGE", val: `${diff > 0 ? "+" : ""}${diff} ${state.unit}` },
      ];
      const tileGap = 16;
      const tileW = (innerW - tileGap * 3) / 4;
      wtStats.forEach((st, idx) => {
        const tx = innerX + idx * (tileW + tileGap);
        drawRoundedRectPath(ctx, tx, y, tileW, 98, 16);
        ctx.fillStyle = "rgba(5, 6, 10, 0.96)";
        ctx.fill();
        ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = "#94a3b8";
        ctx.font = '700 17px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
        ctx.fillText(st.lbl, tx + 16, y + 32);
        ctx.fillStyle = idx === 1 ? accentHex : "#f8fafc";
        ctx.font = '800 28px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
        ctx.fillText(truncateCanvasText(ctx, st.val, tileW - 28), tx + 16, y + 74);
      });
      y += 126;

      // Graph box
      const gx = innerX;
      const gy = y;
      const gw = innerW;
      const gh = 680;
      drawRoundedRectPath(ctx, gx, gy, gw, gh, 24);
      ctx.fillStyle = "rgba(3, 4, 7, 0.97)";
      ctx.fill();
      ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const pL = gx + 76;
      const pR = gx + gw - 34;
      const pT = gy + 44;
      const pB = gy + gh - 64;
      const pW = pR - pL;
      const pH = pB - pT;

      const vals = sorted.map((w) => w.weight);
      if (state.startingWeight !== null) vals.push(state.startingWeight);
      if (state.goalWeight !== null) vals.push(state.goalWeight);
      const rawMin = vals.length ? Math.min(...vals) : 50;
      const rawMax = vals.length ? Math.max(...vals) : 100;
      const span = Math.max(4, rawMax - rawMin);
      const minY = Math.max(0, Math.floor((rawMin - span * 0.2) / 2) * 2);
      const maxY = Math.ceil((rawMax + span * 0.2) / 2) * 2;
      const yFor = (v) => pT + pH - ((v - minY) / Math.max(1, maxY - minY)) * pH;

      // Horizontal dashed gridlines
      ctx.save();
      ctx.setLineDash([6, 8]);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
      ctx.lineWidth = 1.5;
      for (let i = 0; i <= 4; i++) {
        const v = minY + ((maxY - minY) * i) / 4;
        const yy = yFor(v);
        ctx.beginPath();
        ctx.moveTo(pL, yy);
        ctx.lineTo(pR, yy);
        ctx.stroke();
        ctx.fillStyle = "#94a3b8";
        ctx.font = '600 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
        ctx.textAlign = "right";
        ctx.fillText(`${v.toFixed(0)}`, pL - 14, yy + 7);
      }
      ctx.restore();
      ctx.textAlign = "left";

      // Goal dashed line
      if (state.goalWeight !== null) {
        const goalY = yFor(state.goalWeight);
        ctx.save();
        ctx.setLineDash([12, 8]);
        ctx.strokeStyle = "#fbbf24";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(pL, goalY);
        ctx.lineTo(pR, goalY);
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = "#fbbf24";
        ctx.font = '700 18px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
        ctx.fillText(`Goal ${state.goalWeight} ${state.unit}`, pR - 140, goalY - 10);
      }

      if (sorted.length > 0) {
        const firstD = toDayNumber(parseISODate(sorted[0].date));
        const lastD = toDayNumber(parseISODate(sorted[sorted.length - 1].date));
        const dSpan = Math.max(1, lastD - firstD);
        const pts = sorted.map((w) => ({
          x: sorted.length === 1 ? pL + pW / 2 : pL + ((toDayNumber(parseISODate(w.date)) - firstD) / dSpan) * pW,
          y: yFor(w.weight),
          date: w.date,
        }));

        if (pts.length > 1) {
          const areaGrad = ctx.createLinearGradient(0, pT, 0, pB);
          areaGrad.addColorStop(0, hexToRgba(accentHex, 0.35));
          areaGrad.addColorStop(1, "rgba(0,0,0,0)");
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
          ctx.lineTo(pts[pts.length - 1].x, pB);
          ctx.lineTo(pts[0].x, pB);
          ctx.closePath();
          ctx.fillStyle = areaGrad;
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
          ctx.strokeStyle = accentHex;
          ctx.lineWidth = 5;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.stroke();
        }

        pts.forEach((pt) => {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 7, 0, Math.PI * 2);
          ctx.fillStyle = "#030407";
          ctx.fill();
          ctx.strokeStyle = accentHex;
          ctx.lineWidth = 4;
          ctx.stroke();
        });

        ctx.fillStyle = "#94a3b8";
        ctx.font = '600 19px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
        ctx.textAlign = "left";
        ctx.fillText(sorted[0].date.slice(5), pL, pB + 34);
        if (sorted.length > 1) {
          ctx.textAlign = "right";
          ctx.fillText(sorted[sorted.length - 1].date.slice(5), pR, pB + 34);
        }
        ctx.textAlign = "left";
      } else {
        ctx.fillStyle = "#94a3b8";
        ctx.font = '600 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
        ctx.textAlign = "center";
        ctx.fillText("Log weigh-ins to plot your weight variation curve", gx + gw / 2, gy + gh / 2);
        ctx.textAlign = "left";
      }
    } else if (activeShareMode === "exercise" && activeShareExerciseName) {
      // Single Exercise e1RM Graph
      const sessions = getExerciseExecutionHistory(activeShareExerciseName);
      let bestE1RM = null;
      let totalSets = 0;
      const ptsData = Array.from(getActualCycleE1RM(sessions), ([cycle, point]) => ({cycle, ...point}));
      sessions.forEach((s) => {
        (s.sets || []).forEach((st) => {
          if (st.skipped || st.isWarmup) return;
          if (st.weightDone !== "" || st.repsDone !== "") totalSets++;
          const est = calcE1RM(st.weightDone, st.repsDone);
          if (est !== null) {
            if (bestE1RM === null || est > bestE1RM) bestE1RM = est;
          }
        });
      });

      ctx.fillStyle = "#94a3b8";
      ctx.font = '700 22px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
      ctx.fillText(truncateCanvasText(ctx, `EST. 1RM PROGRESS · ${activeShareExerciseName.toUpperCase()}`, innerW), innerX, y);
      y += 24;

      const exStats = [
        { lbl: "SESSIONS", val: String(sessions.length) },
        { lbl: "SETS DONE", val: String(totalSets) },
        { lbl: "BEST EST. 1RM", val: bestE1RM !== null ? `${bestE1RM.toFixed(1)} ${state.unit}` : "—" },
      ];
      const tileGap = 18;
      const tileW = (innerW - tileGap * 2) / 3;
      exStats.forEach((st, idx) => {
        const tx = innerX + idx * (tileW + tileGap);
        drawRoundedRectPath(ctx, tx, y, tileW, 98, 16);
        ctx.fillStyle = "rgba(5, 6, 10, 0.96)";
        ctx.fill();
        ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = "#94a3b8";
        ctx.font = '700 17px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
        ctx.fillText(st.lbl, tx + 18, y + 32);
        ctx.fillStyle = idx === 2 ? accentHex : "#f8fafc";
        ctx.font = '800 30px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
        ctx.fillText(truncateCanvasText(ctx, st.val, tileW - 30), tx + 18, y + 74);
      });
      y += 126;

      const gx = innerX;
      const gy = y;
      const gw = innerW;
      const gh = 680;
      drawRoundedRectPath(ctx, gx, gy, gw, gh, 24);
      ctx.fillStyle = "rgba(3, 4, 7, 0.97)";
      ctx.fill();
      ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const pL = gx + 76;
      const pR = gx + gw - 34;
      const pT = gy + 44;
      const pB = gy + gh - 64;
      const pW = pR - pL;
      const pH = pB - pT;

      const vals = ptsData.map((p) => p.val);
      const rawMin = vals.length ? Math.min(...vals) : 0;
      const rawMax = vals.length ? Math.max(...vals) : 100;
      const span = Math.max(8, rawMax - rawMin);
      const minY = Math.max(0, Math.floor((rawMin - span * 0.25) / 5) * 5);
      const maxY = Math.ceil((rawMax + span * 0.25) / 5) * 5;
      const yFor = (v) => pT + pH - ((v - minY) / Math.max(1, maxY - minY)) * pH;

      ctx.save();
      ctx.setLineDash([6, 8]);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
      ctx.lineWidth = 1.5;
      for (let i = 0; i <= 4; i++) {
        const v = minY + ((maxY - minY) * i) / 4;
        const yy = yFor(v);
        ctx.beginPath();
        ctx.moveTo(pL, yy);
        ctx.lineTo(pR, yy);
        ctx.stroke();
        ctx.fillStyle = "#94a3b8";
        ctx.font = '600 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
        ctx.textAlign = "right";
        ctx.fillText(`${Math.round(v)}`, pL - 14, yy + 7);
      }
      ctx.restore();
      ctx.textAlign = "left";

      if (ptsData.length > 0) {
        const pts = ptsData.map((p, i) => ({
          x: ptsData.length === 1 ? pL + pW / 2 : pL + (i / (ptsData.length - 1)) * pW,
          y: yFor(p.val),
        }));
        if (pts.length > 1) {
          const areaGrad = ctx.createLinearGradient(0, pT, 0, pB);
          areaGrad.addColorStop(0, hexToRgba(accentHex, 0.35));
          areaGrad.addColorStop(1, "rgba(0,0,0,0)");
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
          ctx.lineTo(pts[pts.length - 1].x, pB);
          ctx.lineTo(pts[0].x, pB);
          ctx.closePath();
          ctx.fillStyle = areaGrad;
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
          ctx.strokeStyle = accentHex;
          ctx.lineWidth = 5;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.stroke();
        }
        pts.forEach((pt) => {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 7, 0, Math.PI * 2);
          ctx.fillStyle = "#030407";
          ctx.fill();
          ctx.strokeStyle = accentHex;
          ctx.lineWidth = 4;
          ctx.stroke();
        });
        ctx.fillStyle = "#94a3b8";
        ctx.font = '600 19px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
        ctx.fillText("Cycle 0", pL, pB + 34);
        if (ptsData.length > 1) {
          ctx.textAlign = "right";
          ctx.fillText(`Cycle ${ptsData.length - 1}`, pR, pB + 34);
          ctx.textAlign = "left";
        }
      } else {
        ctx.fillStyle = "#94a3b8";
        ctx.font = '600 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
        ctx.textAlign = "center";
        ctx.fillText("No logged sessions for this exercise yet", gx + gw / 2, gy + gh / 2);
        ctx.textAlign = "left";
      }
    } else {
      // Detailed Full Split Card (shows EVERY day, muscle groups, and EVERY exercise with sets × reps & weight)
      const splitDays = state.split || [];
      const trainDays = splitDays.filter((d) => !d.isRest).length;
      const restDays = splitDays.length - trainDays;
      const totalExercises = splitDays.reduce((acc, d) => acc + (d.exercises || []).length, 0);
      const totalSets = splitDays.reduce(
        (acc, d) => acc + (d.exercises || []).reduce((sAcc, ex) => sAcc + (ex.sets || []).length, 0),
        0
      );

      const splitTitle = state.splitName ? `SPLIT · ${state.splitName.toUpperCase()}` : "WORKOUT SPLIT";
      ctx.fillStyle = "#f8fafc";
      ctx.font = '800 26px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
      ctx.fillText(truncateCanvasText(ctx, splitTitle, innerW), innerX, y);
      y += 30;

      const modeLabel = state.repeatMode === "weekly" ? "Every week" : "After last day";
      const summaryLine = `${splitDays.length} days (${trainDays} train, ${restDays} rest)  ·  ${totalExercises} exercises  ·  ${totalSets} sets  ·  ${modeLabel}`;
      ctx.fillStyle = "#94a3b8";
      ctx.font = '600 19px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
      ctx.fillText(truncateCanvasText(ctx, summaryLine, innerW), innerX, y);
      y += 26;

      splitDays.forEach((d, idx) => {
        const exList = d.exercises || [];
        const isPureRest = d.isRest && exList.length === 0;
        const daySets = exList.reduce((acc, ex) => acc + (ex.sets || []).length, 0);
        const dayCardH = isPureRest ? 74 : 74 + Math.max(1, exList.length) * 48 + 16;

        drawRoundedRectPath(ctx, innerX, y, innerW, dayCardH, 18);
        ctx.fillStyle = isPureRest ? "rgba(6, 7, 10, 0.85)" : "rgba(5, 6, 10, 0.97)";
        ctx.fill();
        ctx.strokeStyle = isPureRest ? "rgba(148, 163, 184, 0.12)" : hexToRgba(d.color || accentHex, 0.44);
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Day color dot
        ctx.beginPath();
        ctx.arc(innerX + 28, y + 37, 8, 0, Math.PI * 2);
        ctx.fillStyle = isPureRest ? "#64748b" : (d.color || accentHex);
        ctx.fill();

        // Day title
        ctx.fillStyle = isPureRest ? "#94a3b8" : "#f8fafc";
        ctx.font = '800 25px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
        const dayTitle = `D${idx + 1} · ${d.name}`;
        ctx.fillText(truncateCanvasText(ctx, dayTitle, 320), innerX + 48, y + 45);

        // Muscle groups next to title or right-aligned
        const groups = Array.isArray(d.muscleGroups) && d.muscleGroups.length > 0
          ? d.muscleGroups.join(" · ")
          : isPureRest
          ? "Rest & Recovery"
          : "";
        if (isPureRest) {
          ctx.fillStyle = "#64748b";
          ctx.font = '600 19px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
          ctx.textAlign = "right";
          ctx.fillText("Rest & Recovery", innerX + innerW - 24, y + 44);
          ctx.textAlign = "left";
        } else {
          const rightSummary = `${exList.length} ex · ${daySets} sets`;
          ctx.font = '700 18px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
          const rightW = ctx.measureText(rightSummary).width;
          ctx.fillStyle = "#94a3b8";
          ctx.textAlign = "right";
          ctx.fillText(rightSummary, innerX + innerW - 24, y + 43);
          if (groups) {
            ctx.fillStyle = d.color || accentHex;
            ctx.font = '600 18px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
            ctx.fillText(truncateCanvasText(ctx, groups, innerW - 390 - rightW), innerX + innerW - 24 - rightW - 22, y + 43);
          }
          ctx.textAlign = "left";

          // Subtle header divider
          ctx.beginPath();
          ctx.moveTo(innerX + 20, y + 66);
          ctx.lineTo(innerX + innerW - 20, y + 66);
          ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
          ctx.lineWidth = 1;
          ctx.stroke();

          if (exList.length === 0) {
            ctx.fillStyle = "#64748b";
            ctx.font = '500 19px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
            ctx.fillText("No exercises added yet", innerX + 28, y + 106);
          } else {
            exList.forEach((ex, exIdx) => {
              const ey = y + 76 + exIdx * 48;
              // Alternating subtle row tint
              if (exIdx % 2 === 1) {
                drawRoundedRectPath(ctx, innerX + 16, ey, innerW - 32, 42, 10);
                ctx.fillStyle = "rgba(255, 255, 255, 0.026)";
                ctx.fill();
              }

              const sets = ex.sets || [];
              const repGoals = sets.map((s) => Number(s.repGoal)).filter((r) => Number.isFinite(r) && r > 0);
              const minR = repGoals.length ? Math.min(...repGoals) : 8;
              const maxR = repGoals.length ? Math.max(...repGoals) : 8;
              const repsText = minR === maxR ? `${sets.length} × ${minR}` : `${sets.length} × ${minR}–${maxR}`;
              const weightVals = sets
                .map((s) => (s.weightGoal === "" || s.weightGoal == null ? null : Number(s.weightGoal)))
                .filter((w) => w !== null && Number.isFinite(w));
              const weightText =
                weightVals.length > 0
                  ? Math.min(...weightVals) === Math.max(...weightVals)
                    ? `${weightVals[0]} ${state.unit}`
                    : `${Math.min(...weightVals)}–${Math.max(...weightVals)} ${state.unit}`
                  : "BW";

              // Right-side Weight Pill
              ctx.font = '700 18px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
              const wPillW = Math.max(82, ctx.measureText(weightText).width + 24);
              const wPillX = innerX + innerW - 24 - wPillW;
              drawRoundedRectPath(ctx, wPillX, ey + 6, wPillW, 30, 15);
              ctx.fillStyle = hexToRgba(d.color || accentHex, 0.16);
              ctx.fill();
              ctx.strokeStyle = hexToRgba(d.color || accentHex, 0.38);
              ctx.lineWidth = 1;
              ctx.stroke();
              ctx.fillStyle = d.color || accentHex;
              ctx.textAlign = "center";
              ctx.fillText(weightText, wPillX + wPillW / 2, ey + 27);

              // Right-side Sets × Reps Pill
              ctx.font = '600 18px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
              const rPillW = Math.max(92, ctx.measureText(repsText).width + 24);
              const rPillX = wPillX - 10 - rPillW;
              drawRoundedRectPath(ctx, rPillX, ey + 6, rPillW, 30, 15);
              ctx.fillStyle = "rgba(7, 9, 14, 0.94)";
              ctx.fill();
              ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
              ctx.lineWidth = 1;
              ctx.stroke();
              ctx.fillStyle = "#cbd5e1";
              ctx.fillText(repsText, rPillX + rPillW / 2, ey + 27);
              ctx.textAlign = "left";

              // Exercise Name + Muscle Group tag on left
              const maxLeftW = rPillX - (innerX + 34) - 16;
              ctx.fillStyle = "#f1f5f9";
              ctx.font = '600 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
              const exLabel = ex.muscleGroup ? `${ex.name}  ·  ${ex.muscleGroup}` : ex.name;
              ctx.fillText(truncateCanvasText(ctx, exLabel, maxLeftW), innerX + 30, ey + 28);
            });
          }
        }

        y += dayCardH + 18;
      });
    }

    // 5. Card Footer
    const footY = cardY + cardH - 42;
    ctx.fillStyle = "#64748b";
    ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif';
    ctx.fillText("P-lift · Cloud synced", innerX, footY);

    const e1rmTag =
      activeShareMode === "weight"
        ? "Weight Variation"
        : activeShareMode === "calories"
        ? "Daily Intake (% of Target)"
        : "e1RM = w × (1 + reps / 30)";
    const tagW = ctx.measureText(e1rmTag).width;
    ctx.fillText(e1rmTag, innerX + innerW - tagW, footY);
  }

  function copyTextFallback(text) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "0";
      ta.style.left = "0";
      ta.style.width = "1px";
      ta.style.height = "1px";
      ta.style.padding = "0";
      ta.style.border = "0";
      ta.style.opacity = "0";
      const openDialogs = document.querySelectorAll("dialog[open]");
      const host = openDialogs.length > 0 ? openDialogs[openDialogs.length - 1] : document.body;
      host.appendChild(ta);
      ta.focus({ preventScroll: true });
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      const ok = document.execCommand("copy");
      ta.remove();
      return Boolean(ok);
    } catch {
      return false;
    }
  }

  async function copyShareText(text) {
    let copied = false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        copied = copyTextFallback(text);
      }
    } else {
      copied = copyTextFallback(text);
    }
    showToast(copied ? "Copied!" : "Could not copy text", 2000);
  }

  function getSharePdfFilename() {
    const slug = (session.currentUser ? session.currentUser.username : "plift")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "plift";
    if (activeShareMode === "weight") return `plift-weight-${slug}-${todayISO}.pdf`;
    if (activeShareMode === "calories") return `plift-calories-${slug}-${todayISO}.pdf`;
    if (activeShareMode === "exercise" && activeShareExerciseName) {
      const exSlug = activeShareExerciseName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "exercise";
      return `plift-${exSlug}-${todayISO}.pdf`;
    }
    return `plift-progress-${slug}-${todayISO}.pdf`;
  }

  function downloadShareImage() {
    if (!shareImageBlob) {
      showToast("PDF is still preparing, try again");
      return;
    }
    const url = URL.createObjectURL(shareImageBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = getSharePdfFilename();
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast("Saved PDF", 2000);
  }

export {
  getCalorieHistoryShareData, buildShareText, drawShareCardCanvas, copyShareText,
  getSharePdfFilename, downloadShareImage,
};
