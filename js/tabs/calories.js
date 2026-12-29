import { LEBANESE_FOODS, WORLDWIDE_FOODS, SAUCES_SEASONINGS } from "/js/data/foods.js";
import {
  isBarcodeQuery,
  normalizeSavedFood,
  loadLocalUsdaFoods,
  loadLocalPackagedFoods,
  loadAllLocalCatalogs,
  searchLocalFoods,
  searchFoodsLive,
  cacheFoodPhotoOffline,
  getFoodCategoryIcon,
  getCategoryPhotoUrl,
} from "/js/data/foodSearch.js";
import { makeId, ISO_DATE_RE, state } from "/js/core/state.js";
import { toISODate, parseISODate, diffDays, computeCalorieMetrics } from "/js/core/utils.js";
import { saveState } from "/js/core/db.js";
import { el } from "/js/core/dom.js";
import {
  todayISO, ui, showToast, attachHoldToDelete, getActiveFoodDate, INTAKE_ARC_LENGTH,
  calHistRange, updateCalHistTfPill, getCurrentTargetCalories, renderWeightTracker,
  applyMacroGrams,
} from "/js/core/workspace.js";

  function renderCalorieCalculator() {
    if (!el.calTargetInput) return;
    const p = state.calorieProfile;
    const { isMetric, bmr, tdee, hasCustom, target } = computeCalorieMetrics(p);

    el.calUnitMetricBtn.setAttribute("aria-checked", String(isMetric));
    el.calUnitImperialBtn.setAttribute("aria-checked", String(!isMetric));
    el.calSexMaleBtn.setAttribute("aria-checked", String(p.sex === "male"));
    el.calSexFemaleBtn.setAttribute("aria-checked", String(p.sex === "female"));

    el.calWeightLabel.textContent = isMetric ? "Weight (kg)" : "Weight (lb)";
    el.calHeightLabel.textContent = isMetric ? "Height (cm)" : "Height (in)";

    if (document.activeElement !== el.calAgeInput) el.calAgeInput.value = String(p.age);
    if (document.activeElement !== el.calWeightInput) el.calWeightInput.value = String(p.weight);
    if (document.activeElement !== el.calHeightInput) el.calHeightInput.value = String(p.height);
    el.calActivitySelect.value = String(p.activity);

    el.calGoalGrid.querySelectorAll(".cal-goal-btn").forEach((btn) => {
      if (btn.dataset.goal === "custom") {
        btn.setAttribute("aria-checked", String(hasCustom));
      } else {
        btn.setAttribute("aria-checked", String(!hasCustom && Number(btn.dataset.delta) === p.goalDelta));
      }
    });
    if (el.calGoalCustomSub) {
      el.calGoalCustomSub.textContent = hasCustom ? `${target.toLocaleString()} kcal` : "Own target";
    }

    el.calBmrValue.textContent = Math.round(bmr).toLocaleString();
    el.calTdeeValue.textContent = Math.round(tdee).toLocaleString();
    const delta = hasCustom ? Math.round(target - tdee) : Number(p.goalDelta) || 0;
    el.calDeltaValue.textContent = delta > 0 ? `+${delta}` : String(delta);
    if (document.activeElement !== el.calTargetInput) {
      el.calTargetInput.value = String(target);
    }

    if (el.calResetTargetBtn) el.calResetTargetBtn.hidden = !hasCustom;

    const goalLabels = {
      "-500": "Cut (−0.5 kg / wk pace)",
      "-250": "Lean Cut (−0.25 kg / wk pace)",
      "0": "Maintain current weight",
      "250": "Lean Bulk (+0.25 kg / wk pace)",
      "500": "Bulk (+0.5 kg / wk pace)",
    };
    el.calHeroSub.textContent = hasCustom
      ? "Custom daily target"
      : goalLabels[String(delta)] || "Mifflin–St Jeor estimate";

    // Interactive ratio-driven macros (Protein % + Carbs % + Fat % = 100%)
    const pPct = Math.max(10, Math.min(80, Math.round(p.proteinPct || 30)));
    const cPct = Math.max(10, Math.min(90 - pPct, Math.round(p.carbsPct || 45)));
    const fPct = Math.max(10, 100 - pPct - cPct);

    const proteinG = Math.round((target * (pPct / 100)) / 4);
    const carbsG = Math.round((target * (cPct / 100)) / 4);
    const fatG = Math.round((target * (fPct / 100)) / 9);

    el.macroBarProtein.style.width = `${pPct}%`;
    el.macroBarCarbs.style.width = `${cPct}%`;
    el.macroBarFat.style.width = `${fPct}%`;

    if (el.macroHandle1 && el.macroHandle2) {
      el.macroHandle1.style.left = `${pPct}%`;
      el.macroHandle1.setAttribute("aria-valuenow", String(pPct));
      el.macroHandle2.style.left = `${pPct + cPct}%`;
      el.macroHandle2.setAttribute("aria-valuenow", String(pPct + cPct));
    }

    document.querySelectorAll(".macro-presets-row .preset-chip").forEach((chip) => {
      const cp = Number(chip.dataset.p);
      const cc = Number(chip.dataset.c);
      chip.classList.toggle("is-active", cp === pPct && cc === cPct);
    });

    if (document.activeElement !== el.calProteinInput) el.calProteinInput.value = String(proteinG);
    el.calProteinPct.textContent = `Protein (${pPct}%)`;
    if (document.activeElement !== el.calCarbsInput) el.calCarbsInput.value = String(carbsG);
    el.calCarbsPct.textContent = `Carbs (${cPct}%)`;
    if (document.activeElement !== el.calFatInput) el.calFatInput.value = String(fatG);
    el.calFatPct.textContent = `Fat (${fPct}%)`;

    renderFoodTracker(target, proteinG, carbsG, fatG);
  } // ~201.06

  function updateIntakeCard(cardEl, eatenEl, targetEl, statusEl, barEl, eaten, target, unitLabel) {
    const safeEaten = Math.round(eaten);
    const safeTarget = Math.max(1, Math.round(target));
    const diff = safeTarget - safeEaten;
    const pct = Math.max(0, Math.min(100, (safeEaten / safeTarget) * 100));

    eatenEl.textContent = safeEaten.toLocaleString();
    targetEl.textContent = `/ ${safeTarget.toLocaleString()}${unitLabel}`;
    barEl.style.strokeDasharray = String(INTAKE_ARC_LENGTH);
    barEl.style.strokeDashoffset = String(INTAKE_ARC_LENGTH * (1 - pct / 100));

    const isNear = diff > 0 && pct >= 85;
    cardEl.classList.toggle("is-near", isNear);
    cardEl.classList.toggle("is-over", diff < 0);
    cardEl.classList.toggle("is-on-target", diff === 0);
    statusEl.classList.remove("is-under", "is-near", "is-over");

    if (diff > 0) {
      statusEl.classList.add(isNear ? "is-near" : "is-under");
      statusEl.textContent = `${diff.toLocaleString()}${unitLabel} left`;
    } else if (diff === 0) {
      statusEl.classList.add("is-under");
      statusEl.textContent = "On target";
    } else {
      statusEl.classList.add("is-over");
      statusEl.textContent = `+${Math.abs(diff).toLocaleString()}${unitLabel} over`;
    }
  }

  function renderFoodTracker(targetCal, targetP, targetC, targetF) {
    if (!el.foodLogList) return;
    if (el.foodLogDateInput && !el.foodLogDateInput.value) {
      el.foodLogDateInput.value = todayISO;
    }
    const iso = getActiveFoodDate();
    const items = Array.isArray(state.foodLogs[iso]) ? state.foodLogs[iso] : [];

    let sumCal = 0;
    let sumP = 0;
    let sumC = 0;
    let sumF = 0;
    items.forEach((f) => {
      sumCal += Number(f.kcal) || 0;
      sumP += Number(f.protein) || 0;
      sumC += Number(f.carbs) || 0;
      sumF += Number(f.fat) || 0;
    });

    updateIntakeCard(el.intakeCardCal, el.intakeCalEaten, el.intakeCalTarget, el.intakeCalStatus, el.intakeCalBar, sumCal, targetCal, " kcal");
    updateIntakeCard(el.intakeCardProtein, el.intakeProteinEaten, el.intakeProteinTarget, el.intakeProteinStatus, el.intakeProteinBar, sumP, targetP, "g");
    updateIntakeCard(el.intakeCardCarbs, el.intakeCarbsEaten, el.intakeCarbsTarget, el.intakeCarbsStatus, el.intakeCarbsBar, sumC, targetC, "g");
    updateIntakeCard(el.intakeCardFat, el.intakeFatEaten, el.intakeFatTarget, el.intakeFatStatus, el.intakeFatBar, sumF, targetF, "g");

    el.foodLogList.innerHTML = "";
    if (items.length === 0) {
      const empty = document.createElement("li");
      empty.className = "empty-state";
      empty.textContent = "No foods logged for this date yet. Add a meal above to track your intake.";
      el.foodLogList.appendChild(empty);
      renderLebaneseFoodLibrary();
      return;
    }

    items.forEach((food) => {
      const li = document.createElement("li");
      li.className = "food-log-item";

      const nameEl = document.createElement("span");
      nameEl.className = "food-log-name";
      nameEl.textContent = food.name;

      const right = document.createElement("div");
      right.className = "food-log-right";

      const curQty = typeof food.qty === "number" && food.qty > 0 ? food.qty : 1;
      const baseKcal = typeof food.baseKcal === "number" ? food.baseKcal : food.kcal / curQty;
      const baseP = typeof food.baseProtein === "number" ? food.baseProtein : food.protein / curQty;
      const baseC = typeof food.baseCarbs === "number" ? food.baseCarbs : food.carbs / curQty;
      const baseF = typeof food.baseFat === "number" ? food.baseFat : food.fat / curQty;

      const updateFoodQty = (nextQtyRaw) => {
        const nextQty = Math.max(0.05, Math.min(50, Math.round(nextQtyRaw * 100) / 100));
        const r1 = (v) => Math.round(v * 10) / 10;
        food.qty = nextQty;
        food.baseKcal = baseKcal;
        food.baseProtein = baseP;
        food.baseCarbs = baseC;
        food.baseFat = baseF;
        food.kcal = Math.round(baseKcal * nextQty);
        food.protein = r1(baseP * nextQty);
        food.carbs = r1(baseC * nextQty);
        food.fat = r1(baseF * nextQty);
        saveState();
        renderCalorieCalculator();
      };

      const stepper = document.createElement("div");
      stepper.className = "food-qty-stepper";
      stepper.title = "Adjust quantity";

      const minusBtn = document.createElement("button");
      minusBtn.type = "button";
      minusBtn.className = "food-qty-btn";
      minusBtn.textContent = "−";
      minusBtn.setAttribute("aria-label", `Decrease quantity of ${food.name}`);
      minusBtn.addEventListener("click", () => {
        const step = curQty <= 1 ? 0.25 : 1;
        updateFoodQty(Math.max(0.1, curQty - step));
      });

      const qtyVal = document.createElement("input");
      qtyVal.type = "number";
      qtyVal.className = "food-qty-val";
      qtyVal.min = "0.05";
      qtyVal.max = "50";
      qtyVal.step = "0.05";
      qtyVal.value = String(curQty);
      qtyVal.setAttribute("aria-label", `Quantity for ${food.name}`);
      qtyVal.addEventListener("change", () => {
        const parsed = Number(qtyVal.value);
        if (!Number.isNaN(parsed) && parsed > 0) updateFoodQty(parsed);
        else qtyVal.value = String(curQty);
      });

      const plusBtn = document.createElement("button");
      plusBtn.type = "button";
      plusBtn.className = "food-qty-btn";
      plusBtn.textContent = "+";
      plusBtn.setAttribute("aria-label", `Increase quantity of ${food.name}`);
      plusBtn.addEventListener("click", () => updateFoodQty(curQty + 1));

      stepper.append(minusBtn, qtyVal, plusBtn);

      const kPill = document.createElement("span");
      kPill.className = "food-macro-pill is-kcal";
      kPill.textContent = `${Math.round(food.kcal)} kcal`;

      const pPill = document.createElement("span");
      pPill.className = "food-macro-pill";
      pPill.textContent = `P ${food.protein}g`;

      const cPill = document.createElement("span");
      cPill.className = "food-macro-pill";
      cPill.textContent = `C ${food.carbs}g`;

      const fPill = document.createElement("span");
      fPill.className = "food-macro-pill";
      fPill.textContent = `F ${food.fat}g`;

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "mini-btn danger";
      delBtn.title = "Hold to remove food";
      delBtn.setAttribute("aria-label", `Remove ${food.name}`);
      delBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`;
      attachHoldToDelete(delBtn, () => {
        const list = Array.isArray(state.foodLogs[iso]) ? state.foodLogs[iso] : [];
        state.foodLogs[iso] = list.filter((x) => x.id !== food.id);
        if (state.foodLogs[iso].length === 0) delete state.foodLogs[iso];
        saveState();
        renderCalorieCalculator();
      });

      right.append(stepper, kPill, pPill, cPill, fPill, delBtn);
      li.append(nameEl, right);
      el.foodLogList.appendChild(li);
    });

    renderLebaneseFoodLibrary();
  }

  const LIVE_SEARCH_DEBOUNCE_MS = 350;
  const PAGE_SIZE = 24;
  const QUICK_FOOD_CHIPS = [
    "Chicken breast",
    "Eggs",
    "Potatoes",
    "Rolled oats",
    "Greek yogurt",
    "Nutella",
  ];

  let liveDebounceTimer = null;
  let liveAbortController = null;
  let liveSearchSeq = 0;
  let localCatalogData = { loaded: false, loading: false, usda: [], packaged: [] };
  let foodVisibleLimit = PAGE_SIZE;
  let liveSearchState = {
    query: "",
    filter: "all",
    loading: false,
    items: [],
    errors: [],
    fromCache: false,
    fromLocal: false,
    isBarcode: false,
  };

  function ensureLocalCatalogsLoaded() {
    if (localCatalogData.loaded || localCatalogData.loading) return;
    localCatalogData.loading = true;
    void loadAllLocalCatalogs().then(({ usda, packaged }) => {
      localCatalogData = { loaded: true, loading: false, usda, packaged };
      renderLebaneseFoodLibrary();
    });
  }

  function safeMacro(val, decimals = 1) {
    const n = Number(val);
    if (!Number.isFinite(n) || n < 0) return 0;
    const factor = 10 ** decimals;
    return Math.round(n * factor) / factor;
  }

  function resetLiveSearchState() {
    if (liveDebounceTimer) {
      clearTimeout(liveDebounceTimer);
      liveDebounceTimer = null;
    }
    if (liveAbortController) {
      liveAbortController.abort();
      liveAbortController = null;
    }
    liveSearchSeq++;
    liveSearchState = {
      query: "",
      filter: ui.foodSearchSource || "all",
      loading: false,
      items: [],
      errors: [],
      fromCache: false,
      isBarcode: false,
    };
  }

  function saveNormalizedFoodToLibrary(food) {
    if (!food || !food.name) return;
    if (!Array.isArray(state.customFoods)) state.customFoods = [];
    const calories = safeMacro(food.calories ?? food.kcal, 0);
    const protein = safeMacro(food.protein, 1);
    const carbs = safeMacro(food.carbs, 1);
    const fat = safeMacro(food.fat, 1);

    const record = {
      id: typeof food.id === "string" && food.id.trim() ? food.id.trim().slice(0, 64) : makeId(),
      name: String(food.name).trim().slice(0, 120),
      brand: typeof food.brand === "string" && food.brand.trim() ? food.brand.trim().slice(0, 80) : null,
      kcal: calories,
      calories,
      protein,
      carbs,
      fat,
      servingSize: typeof food.servingSize === "string" && food.servingSize.trim() ? food.servingSize.trim() : "100g",
      imageUrl: typeof food.imageUrl === "string" && food.imageUrl.trim() ? food.imageUrl.trim() : null,
      source: food.source === "usda" || food.source === "openfoodfacts" ? food.source : undefined,
      barcode: typeof food.barcode === "string" && food.barcode.trim() ? food.barcode.trim() : null,
    };
    if (!record.source) delete record.source;

    const existingIdx = state.customFoods.findIndex((cf) => {
      if (!cf) return false;
      if (record.id && cf.id === record.id) return true;
      if (record.barcode && cf.barcode && cf.barcode === record.barcode) return true;
      return (
        cf.name &&
        cf.name.toLowerCase() === record.name.toLowerCase() &&
        String(cf.brand || "").toLowerCase() === String(record.brand || "").toLowerCase()
      );
    });

    if (existingIdx >= 0) {
      state.customFoods.splice(existingIdx, 1);
    }
    state.customFoods.unshift(record);
    if (state.customFoods.length > 500) {
      state.customFoods.length = 500;
    }
  }

  function isFoodInPersonalLibrary(food) {
    if (!food || !Array.isArray(state.customFoods)) return false;
    return state.customFoods.some(
      (cf) =>
        cf &&
        ((food.id && cf.id === food.id) ||
          (food.barcode && cf.barcode && cf.barcode === food.barcode))
    );
  }

  function getMatchingSavedFoods(query, sourceFilter = "all") {
    const q = String(query || "").trim().toLowerCase();
    const saved = Array.isArray(state.customFoods) ? state.customFoods : [];
    const results = [];
    for (const raw of saved) {
      const item = normalizeSavedFood(raw);
      if (!item) continue;
      if (sourceFilter === "usda" && item.source !== "usda") continue;
      if (sourceFilter === "openfoodfacts" && item.source !== "openfoodfacts") continue;
      if (q) {
        const hay = `${item.name} ${item.brand || ""} ${item.barcode || ""}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      results.push(item);
    }
    return results;
  }

  async function runLiveFoodSearch(rawQuery) {
    const query = String(rawQuery || "").trim();
    const filter = ui.foodSearchSource || "all";
    if (!query || (query.length < 2 && !isBarcodeQuery(query))) {
      resetLiveSearchState();
      renderLebaneseFoodLibrary();
      return;
    }

    if (liveAbortController) {
      liveAbortController.abort();
      liveAbortController = null;
    }

    const seq = ++liveSearchSeq;
    const controller = new AbortController();
    liveAbortController = controller;

    liveSearchState = {
      query,
      filter,
      loading: true,
      items: [],
      errors: [],
      fromCache: false,
      isBarcode: isBarcodeQuery(query),
    };
    renderLebaneseFoodLibrary();

    try {
      const res = await searchFoodsLive(query, { filter, signal: controller.signal });
      if (seq !== liveSearchSeq) return;
      liveSearchState = {
        query,
        filter,
        loading: false,
        items: res.items,
        errors: res.errors,
        fromCache: res.fromCache,
        fromLocal: Boolean(res.fromLocal),
        isBarcode: res.isBarcode,
      };
      renderLebaneseFoodLibrary();
    } catch (err) {
      if (err && err.name === "AbortError") return;
      if (seq !== liveSearchSeq) return;
      liveSearchState = {
        query,
        filter,
        loading: false,
        items: [],
        errors: [{ source: "all", code: err?.code || "NETWORK", message: err?.message || "Search failed" }],
        fromCache: false,
        isBarcode: isBarcodeQuery(query),
      };
      renderLebaneseFoodLibrary();
    }
  }

  function scheduleLiveFoodSearch(rawQuery, { immediate = false } = {}) {
    if (liveDebounceTimer) {
      clearTimeout(liveDebounceTimer);
      liveDebounceTimer = null;
    }
    const trimmed = String(rawQuery || "").trim();
    if (!trimmed) {
      resetLiveSearchState();
      renderLebaneseFoodLibrary();
      return;
    }
    if (trimmed.length < 2 && !isBarcodeQuery(trimmed)) {
      if (liveAbortController) {
        liveAbortController.abort();
        liveAbortController = null;
      }
      liveSearchSeq++;
      liveSearchState = {
        query: trimmed,
        filter: ui.foodSearchSource || "all",
        loading: false,
        items: [],
        errors: [],
        fromCache: false,
        isBarcode: false,
      };
      renderLebaneseFoodLibrary();
      return;
    }
    if (immediate) {
      void runLiveFoodSearch(trimmed);
      return;
    }
    // Set debounce timer first so the immediate re-render shows saved matches / searching state cleanly
    liveDebounceTimer = setTimeout(() => {
      liveDebounceTimer = null;
      void runLiveFoodSearch(trimmed);
    }, LIVE_SEARCH_DEBOUNCE_MS);
    renderLebaneseFoodLibrary();
  }

  function createFoodThumbnail(food) {
    const cat = getFoodCategoryIcon(food);
    const wrap = document.createElement("div");
    wrap.className = `food-thumb-wrap is-cat-${cat.id}`;

    const showFallback = () => {
      wrap.innerHTML = "";
      wrap.classList.add("is-fallback");
      const iconEl = document.createElement("span");
      iconEl.className = "food-thumb-icon";
      iconEl.innerHTML = cat.svg;
      wrap.appendChild(iconEl);
    };

    const primaryUrl = (food && food.imageUrl) || getCategoryPhotoUrl(food);
    const fallbackCatUrl = getCategoryPhotoUrl(food);

    if (primaryUrl) {
      const img = document.createElement("img");
      img.className = "food-thumb-img";
      img.src = primaryUrl;
      img.alt = "";
      img.width = 48;
      img.height = 48;
      img.loading = "lazy";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      let triedCatPhoto = primaryUrl === fallbackCatUrl;
      img.addEventListener("error", () => {
        if (!triedCatPhoto && fallbackCatUrl) {
          triedCatPhoto = true;
          img.src = fallbackCatUrl;
        } else {
          showFallback();
        }
      });
      wrap.appendChild(img);
    } else {
      showFallback();
    }
    return wrap;
  }

  function renderFoodSearchStatusBanner(query, savedMatches) {
    if (!el.foodSearchStatus) return;
    const isLiveTab = ui.activeFoodLibTab === "live";
    if (!isLiveTab) {
      el.foodSearchStatus.hidden = true;
      el.foodSearchStatus.innerHTML = "";
      return;
    }

    const trimmed = String(query || "").trim();
    const filter = ui.foodSearchSource || "all";
    el.foodSearchStatus.innerHTML = "";
    el.foodSearchStatus.className = "food-search-status";

    if (trimmed && isBarcodeQuery(trimmed) && filter === "usda") {
      el.foodSearchStatus.classList.add("is-info");
      const msg = document.createElement("span");
      msg.textContent = "Barcodes match packaged products on Open Food Facts.";
      const switchBtn = document.createElement("button");
      switchBtn.type = "button";
      switchBtn.className = "btn btn-ghost btn-xs";
      switchBtn.textContent = "Search Packaged";
      switchBtn.addEventListener("click", () => {
        ui.foodSearchSource = "openfoodfacts";
        scheduleLiveFoodSearch(trimmed, { immediate: true });
      });
      el.foodSearchStatus.append(msg, switchBtn);
      el.foodSearchStatus.hidden = false;
      return;
    }

    const errs =
      liveSearchState.query === trimmed && Array.isArray(liveSearchState.errors)
        ? liveSearchState.errors
        : [];
    const hasOffline =
      errs.some((e) => e.code === "OFFLINE") ||
      (trimmed.length >= 2 && navigator.onLine === false && !liveSearchState.fromCache && errs.length > 0);
    const offRateLimited = errs.some((e) => e.source === "openfoodfacts" && e.code === "RATE_LIMIT");

    if (errs.length > 0 && !liveSearchState.loading) {
      el.foodSearchStatus.classList.add(hasOffline ? "is-offline" : "is-warn");
      const msg = document.createElement("span");
      if (hasOffline) {
        msg.textContent =
          savedMatches.length > 0 || liveSearchState.items.length > 0
            ? "You're offline — showing local USDA, packaged, and saved foods."
            : "You're offline — showing local foods only. Reconnect for live barcode lookup.";
      } else if (offRateLimited) {
        msg.textContent =
          liveSearchState.items.length > 0
            ? "Live Open Food Facts is temporarily busy — showing local USDA & packaged matches."
            : "Live Open Food Facts is temporarily busy — try again in a moment.";
      } else {
        msg.textContent =
          liveSearchState.items.length > 0 || savedMatches.length > 0
            ? "Live lookup unavailable — showing local & saved matches."
            : "Couldn't reach live Open Food Facts right now. Check your connection and retry.";
      }

      const retryBtn = document.createElement("button");
      retryBtn.type = "button";
      retryBtn.className = "btn btn-ghost btn-xs";
      retryBtn.textContent = "Retry";
      retryBtn.addEventListener("click", () => {
        void runLiveFoodSearch(trimmed);
      });
      el.foodSearchStatus.append(msg, retryBtn);
      el.foodSearchStatus.hidden = false;
      return;
    }

    if (trimmed.length >= 2 && !liveSearchState.loading && liveSearchState.query === trimmed && (liveSearchState.items.length > 0 || savedMatches.length > 0)) {
      const totalShown = new Set([
        ...savedMatches.map((f) => f.id),
        ...liveSearchState.items.map((f) => f.id),
      ]).size;
      const cacheNote = liveSearchState.fromCache
        ? " · instant from 7-day cache"
        : liveSearchState.fromLocal
        ? " · instant local DB"
        : "";
      el.foodSearchStatus.classList.add("is-meta");
      const msg = document.createElement("span");
      msg.textContent = `${totalShown} result${totalShown === 1 ? "" : "s"} for "${trimmed}"${cacheNote}`;
      el.foodSearchStatus.appendChild(msg);
      el.foodSearchStatus.hidden = false;
      return;
    }

    el.foodSearchStatus.hidden = true;
  }

  function renderUnifiedFoodCard(food, { allowEdit = false } = {}) {
    const calories = safeMacro(food.calories ?? food.kcal, 0);
    const protein = safeMacro(food.protein, 1);
    const carbs = safeMacro(food.carbs, 1);
    const fat = safeMacro(food.fat, 1);
    const isPer100g = food.source === "usda" || food.source === "openfoodfacts" || food.servingSize === "100g";
    const isSaved = Boolean(food.isSaved) || isFoodInPersonalLibrary(food);
    const isEditing = allowEdit && ui.editingLebFoodId === food.id;

    const card = document.createElement("article");
    card.className = "leb-food-card food-live-card" + (isSaved ? " is-saved-food" : "");

    const header = document.createElement("div");
    header.className = "food-live-head";

    const thumb = createFoodThumbnail(food);
    const meta = document.createElement("div");
    meta.className = "food-live-meta";

    const topRow = document.createElement("div");
    topRow.className = "food-live-title-row";

    const nameEl = document.createElement("span");
    nameEl.className = "leb-food-name";
    nameEl.textContent = food.name;

    const fromOff = food.source === "openfoodfacts" ||
      /^https:\/\/(?:images|static)\.openfoodfacts\.(?:org|net)\//i.test(food.imageUrl || "");
    const sourceBadge = document.createElement(fromOff ? "a" : "span");
    if (fromOff) {
      sourceBadge.className = "food-source-badge is-off";
      sourceBadge.textContent = isSaved ? "Saved · Open Food Facts" : "Open Food Facts";
      sourceBadge.href = /^\d{8,14}$/.test(food.barcode || "")
        ? "https://world.openfoodfacts.org/product/" + food.barcode
        : "https://world.openfoodfacts.org/";
      sourceBadge.target = "_blank";
      sourceBadge.rel = "noopener noreferrer";
      sourceBadge.title = "Open Food Facts · ODbL · Photos CC BY-SA";
    } else if (food.source === "usda") {
      sourceBadge.className = "food-source-badge is-usda";
      sourceBadge.textContent = isSaved ? "Saved · USDA" : "USDA";
    } else {
      sourceBadge.className = "food-source-badge is-custom";
      sourceBadge.textContent = "Saved";
    }

    topRow.append(nameEl, sourceBadge);
    meta.appendChild(topRow);

    const subParts = [];
    if (food.brand) subParts.push(food.brand);
    subParts.push(isPer100g ? `per ${food.servingSize || "100g"}` : food.servingSize || "1 serving");
    const subEl = document.createElement("div");
    subEl.className = "food-brand-line";
    subEl.textContent = subParts.join(" · ");
    meta.appendChild(subEl);

    header.append(thumb, meta);
    card.appendChild(header);

    if (isEditing) {
      const grid = document.createElement("div");
      grid.className = "leb-edit-grid";
      const fields = [
        { key: "kcal", label: "kcal", val: calories },
        { key: "protein", label: "P (g)", val: protein },
        { key: "carbs", label: "C (g)", val: carbs },
        { key: "fat", label: "F (g)", val: fat },
      ];
      const inputs = {};
      fields.forEach((f) => {
        const wrap = document.createElement("div");
        wrap.className = "leb-edit-field";
        const lbl = document.createElement("label");
        lbl.textContent = f.label;
        const inp = document.createElement("input");
        inp.type = "number";
        inp.className = "input input-sm";
        inp.min = "0";
        inp.step = f.key === "kcal" ? "1" : "0.5";
        inp.value = String(f.val);
        inputs[f.key] = inp;
        wrap.append(lbl, inp);
        grid.appendChild(wrap);
      });
      card.appendChild(grid);

      const actions = document.createElement("div");
      actions.className = "leb-food-actions";
      const left = document.createElement("div");
      left.className = "leb-actions-left";

      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = "btn btn-primary btn-xs";
      saveBtn.textContent = "Save";
      saveBtn.addEventListener("click", () => {
        const nextP = safeMacro(inputs.protein.value, 1);
        const nextC = safeMacro(inputs.carbs.value, 1);
        const nextF = safeMacro(inputs.fat.value, 1);
        const rawK = Number(inputs.kcal.value);
        const nextK = Number.isFinite(rawK) && rawK >= 0 ? Math.round(rawK) : Math.round(nextP * 4 + nextC * 4 + nextF * 9);
        const target = state.customFoods.find((cf) => cf.id === food.id);
        if (target) {
          target.kcal = nextK;
          target.calories = nextK;
          target.protein = nextP;
          target.carbs = nextC;
          target.fat = nextF;
        }
        ui.editingLebFoodId = null;
        saveState();
        renderLebaneseFoodLibrary();
        showToast(`Updated macros for ${food.name}`);
      });

      const cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.className = "btn btn-ghost btn-xs";
      cancelBtn.textContent = "Cancel";
      cancelBtn.addEventListener("click", () => {
        ui.editingLebFoodId = null;
        renderLebaneseFoodLibrary();
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-ghost btn-xs";
      delBtn.textContent = "Delete";
      attachHoldToDelete(
        delBtn,
        () => {
          state.customFoods = state.customFoods.filter((cf) => cf.id !== food.id);
          ui.editingLebFoodId = null;
          saveState();
          renderLebaneseFoodLibrary();
          showToast(`Removed ${food.name} from Saved library`);
        },
        { iconOnly: false }
      );

      left.append(saveBtn, cancelBtn);
      actions.append(left, delBtn);
      card.appendChild(actions);
      return card;
    }

    const macros = document.createElement("div");
    macros.className = "leb-food-macros";
    macros.setAttribute("aria-live", "polite");
    macros.setAttribute("aria-atomic", "true");
    const pills = ["kcal", "protein", "carbs", "fat"].map(key => {
      const pill = document.createElement("span");
      pill.className = key === "kcal" ? "food-macro-pill is-kcal" : "food-macro-pill";
      macros.appendChild(pill);
      return pill;
    });

    const actions = document.createElement("div");
    actions.className = "leb-food-actions";

    if (allowEdit) {
      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn btn-ghost btn-xs";
      editBtn.textContent = "Edit";
      editBtn.setAttribute("aria-label", `Edit ${food.name}`);
      editBtn.addEventListener("click", () => {
        ui.editingLebFoodId = food.id;
        renderLebaneseFoodLibrary();
      });
      actions.appendChild(editBtn);
    } else {
      const saveLibBtn = document.createElement("button");
      saveLibBtn.type = "button";
      saveLibBtn.className = "btn btn-ghost btn-xs";
      saveLibBtn.textContent = isSaved ? "Saved ✓" : "Save";
      saveLibBtn.disabled = isSaved;
      saveLibBtn.setAttribute("aria-label", isSaved ? `${food.name} saved in library` : `Save ${food.name} to library`);
      saveLibBtn.addEventListener("click", () => {
        saveNormalizedFoodToLibrary(food);
        if (food.imageUrl) cacheFoodPhotoOffline(food.imageUrl);
        saveState();
        renderLebaneseFoodLibrary();
        showToast(`Saved ${food.name} to your library`);
      });
      actions.appendChild(saveLibBtn);
    }

    const logGroup = document.createElement("div");
    logGroup.className = "leb-log-group";

    const amountInput = document.createElement("input");
    amountInput.type = "number";
    amountInput.className = "leb-qty-input";
    amountInput.inputMode = isPer100g ? "numeric" : "decimal";
    const isPiece = /\(\s*1\s*(?:pcs?|pieces?)\s*\)/i.test(food.name) ||
      /^1\s*(?:pcs?|pieces?)$/i.test(food.servingSize || "");
    if (isPer100g) {
      amountInput.min = "5";
      amountInput.max = "5000";
      amountInput.step = "1";
      amountInput.value = "100";
      amountInput.title = "Amount in grams";
      amountInput.setAttribute("aria-label", `Grams for ${food.name}`);
    } else {
      amountInput.min = "0.25";
      amountInput.max = "50";
      amountInput.step = "0.25";
      amountInput.value = "1";
      amountInput.title = isPiece ? "Pieces" : "Servings";
      amountInput.setAttribute("aria-label", `${amountInput.title} for ${food.name}`);
    }

    const logBtn = document.createElement("button");
    logBtn.type = "button";
    logBtn.className = "btn btn-primary btn-xs";
    logBtn.textContent = "+ Log";
    logBtn.setAttribute("aria-label", `Log ${food.name}`);
    function portionTotals() {
      const amount = Number(amountInput.value);
      if (!Number.isFinite(amount) || amount < Number(amountInput.min) ||
          amount > Number(amountInput.max) || (isPer100g && !Number.isInteger(amount))) return null;
      const qty = isPer100g ? amount / 100 : amount;
      const round1 = v => Math.round(v * 10) / 10;
      return {
        qty,
        kcal: Math.round(calories * qty),
        protein: round1(protein * qty),
        carbs: round1(carbs * qty),
        fat: round1(fat * qty),
      };
    }

    function previewPortion() {
      const totals = portionTotals();
      logBtn.disabled = !totals;
      const values = totals
        ? [`${totals.kcal} kcal`, `P ${totals.protein}g`, `C ${totals.carbs}g`, `F ${totals.fat}g`]
        : ["— kcal", "P —", "C —", "F —"];
      pills.forEach((pill, i) => { pill.textContent = values[i]; });
      const portion = !totals ? (isPer100g ? "Enter 5–5000 whole grams" : "Enter 0.25–50 servings")
        : isPer100g ? `${Number(amountInput.value)} g`
        : totals.qty === 1 ? subParts.at(-1) : `${totals.qty} × ${subParts.at(-1)}`;
      subEl.textContent = [food.brand, portion].filter(Boolean).join(" · ");
    }
    amountInput.addEventListener("input", previewPortion);
    previewPortion();

    logBtn.addEventListener("click", () => {
      const totals = portionTotals();
      if (!totals) return;
      const iso = getActiveFoodDate();
      if (!Array.isArray(state.foodLogs[iso])) state.foodLogs[iso] = [];

      const toastAmount = isPer100g ? `${Number(amountInput.value)}g ` :
        totals.qty !== 1 ? `${totals.qty}× ` : "";
      let logName = food.name;
      if (isPer100g) {
        const brandPart =
          food.brand && !food.name.toLowerCase().includes(food.brand.toLowerCase())
            ? ` · ${food.brand}`
            : "";
        logName = `${food.name}${brandPart} (100g)`.slice(0, 120);
      }

      state.foodLogs[iso].push({
        id: makeId(),
        name: logName,
        ...totals,
        baseKcal: calories,
        baseProtein: protein,
        baseCarbs: carbs,
        baseFat: fat,
      });

      // Automatically persist any logged live/local food to Firestore library & cache photo offline
      if (food.source === "usda" || food.source === "openfoodfacts") {
        saveNormalizedFoodToLibrary(food);
        if (food.imageUrl) cacheFoodPhotoOffline(food.imageUrl);
      }

      saveState();
      renderCalorieCalculator();
      showToast(`Logged ${toastAmount}${food.name}`);
    });

    const amountField = document.createElement("label");
    amountField.className = "food-amount-field";
    const unitLbl = document.createElement("span");
    unitLbl.textContent = isPer100g ? "g" : isPiece ? "pcs" : "srv";
    unitLbl.setAttribute("aria-hidden", "true");
    amountField.append(amountInput, unitLbl);
    logGroup.append(amountField, logBtn);

    actions.appendChild(logGroup);
    card.append(macros, actions);
    return card;
  }

  function renderLiveFoodLibrary() {
    const query = String(ui.lebFoodSearchQuery || "").trim();
    const filter = ui.foodSearchSource || "all";

    if (!query && liveSearchState.query) {
      resetLiveSearchState();
    }

    const savedMatches = getMatchingSavedFoods(query, filter);
    renderFoodSearchStatusBanner(query, savedMatches);

    el.lebFoodGrid.setAttribute("aria-busy", String(Boolean(liveSearchState.loading)));
    el.lebFoodGrid.innerHTML = "";

    // Empty search query -> show saved personal library foods (instant repeat access) + quick search chips
    if (!query) {
      const quickBar = document.createElement("div");
      quickBar.className = "food-quick-bar";

      const quickHint = document.createElement("p");
      quickHint.className = "food-quick-hint";
      quickHint.textContent =
        savedMatches.length > 0
          ? "Search whole foods, packaged brands, or enter a barcode — or tap a saved food below."
          : "Search whole foods (USDA), packaged products (Open Food Facts), or enter a barcode.";

      const chipsRow = document.createElement("div");
      chipsRow.className = "food-quick-chips";
      QUICK_FOOD_CHIPS.forEach((term) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "food-quick-chip";
        chip.textContent = term;
        chip.addEventListener("click", () => {
          ui.lebFoodSearchQuery = term;
          if (el.lebFoodSearchInput) el.lebFoodSearchInput.value = term;
          scheduleLiveFoodSearch(term, { immediate: true });
        });
        chipsRow.appendChild(chip);
      });

      quickBar.append(quickHint, chipsRow);
      el.lebFoodGrid.appendChild(quickBar);

      if (savedMatches.length > 0) {
        const label = document.createElement("div");
        label.className = "food-grid-subheading";
        label.textContent = `Your Saved Foods (${savedMatches.length})`;
        el.lebFoodGrid.appendChild(label);
        savedMatches.slice(0, 12).forEach((item) => {
          el.lebFoodGrid.appendChild(renderUnifiedFoodCard(item, { allowEdit: false }));
        });
      }
      return;
    }

    // Deduplicate saved personal matches + live API matches (USDA first, then Open Food Facts)
    const seenIds = new Set();
    const seenBarcodes = new Set();
    const merged = [];

    const pushUnique = (item) => {
      if (!item || !item.id || seenIds.has(item.id)) return;
      if (item.barcode && seenBarcodes.has(item.barcode)) return;
      seenIds.add(item.id);
      if (item.barcode) seenBarcodes.add(item.barcode);
      merged.push(item);
    };

    savedMatches.forEach(pushUnique);
    if (liveSearchState.query === query && liveSearchState.filter === filter) {
      liveSearchState.items.forEach(pushUnique);
    }

    merged.forEach((item) => {
      el.lebFoodGrid.appendChild(renderUnifiedFoodCard(item, { allowEdit: false }));
    });

    if (liveSearchState.loading) {
      const skeletonCount = merged.length > 0 ? 2 : 4;
      for (let i = 0; i < skeletonCount; i++) {
        const sk = document.createElement("div");
        sk.className = "leb-food-card food-skeleton-card";
        sk.setAttribute("aria-hidden", "true");
        sk.innerHTML = `
          <div class="food-live-head">
            <div class="food-skel-thumb"></div>
            <div class="food-skel-lines">
              <div class="food-skel-line is-title"></div>
              <div class="food-skel-line is-sub"></div>
            </div>
          </div>
          <div class="food-skel-pills">
            <span></span><span></span><span></span><span></span>
          </div>
        `;
        el.lebFoodGrid.appendChild(sk);
      }
      return;
    }

    if (query.length < 2 && !isBarcodeQuery(query)) {
      if (merged.length === 0) {
        const hint = document.createElement("div");
        hint.className = "empty-state";
        hint.style.gridColumn = "1 / -1";
        hint.textContent = "Type at least 2 characters (or an 8–14 digit barcode) to search live foods.";
        el.lebFoodGrid.appendChild(hint);
      }
      return;
    }

    // Pending debounce before first request completes
    if (liveDebounceTimer && merged.length === 0) {
      const waiting = document.createElement("div");
      waiting.className = "empty-state";
      waiting.style.gridColumn = "1 / -1";
      waiting.textContent = `Searching for "${query}"…`;
      el.lebFoodGrid.appendChild(waiting);
      return;
    }

    if (merged.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.style.gridColumn = "1 / -1";
      if (isBarcodeQuery(query)) {
        empty.textContent = `No packaged product found for barcode ${query}. You can add it manually above.`;
      } else if (filter === "usda") {
        empty.textContent = `No USDA whole-food matches for "${query}". Try "All" or "Packaged (Open Food Facts)".`;
      } else if (filter === "openfoodfacts") {
        empty.textContent = `No Open Food Facts matches for "${query}". Try "All" or "Whole Foods (USDA)".`;
      } else {
        empty.textContent = `No foods found for "${query}". Try a simpler term or log it manually above.`;
      }
      el.lebFoodGrid.appendChild(empty);
    }
  }

  function getLebaneseFoodEffective(baseFood) {
    const ov = state.foodLibraryOverrides && state.foodLibraryOverrides[baseFood.id];
    if (ov && typeof ov === "object") {
      return {
        ...baseFood,
        kcal: Number(ov.kcal) >= 0 ? Number(ov.kcal) : baseFood.kcal,
        protein: Number(ov.protein) >= 0 ? Number(ov.protein) : baseFood.protein,
        carbs: Number(ov.carbs) >= 0 ? Number(ov.carbs) : baseFood.carbs,
        fat: Number(ov.fat) >= 0 ? Number(ov.fat) : baseFood.fat,
        isEdited: true,
      };
    }
    return { ...baseFood, isEdited: false };
  }

  function renderCategoryCollection(activeTab) {
    ensureLocalCatalogsLoaded();
    const q = String(ui.lebFoodSearchQuery || "").trim().toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    const matchesQuery = (name, brand = "", barcode = "") => {
      if (tokens.length === 0) return true;
      const hay = `${name} ${brand} ${barcode}`.toLowerCase();
      return tokens.every((t) => hay.includes(t));
    };

    const list = [];
    const seen = new Set();
    const pushItem = (item) => {
      if (!item || seen.has(item.id)) return;
      seen.add(item.id);
      list.push(item);
    };

    if (activeTab === "whole") {
      localCatalogData.usda.forEach((it) => {
        if (it.group === "whole" && matchesQuery(it.name)) pushItem(it);
      });
    } else if (activeTab === "snacks") {
      localCatalogData.packaged.forEach((it) => {
        if (it.group === "snacks" && matchesQuery(it.name, it.brand || "", it.barcode || "")) pushItem(it);
      });
      localCatalogData.usda.forEach((it) => {
        if (it.group === "snacks" && matchesQuery(it.name)) pushItem(it);
      });
    } else if (activeTab === "fastfood") {
      localCatalogData.packaged.forEach((it) => {
        if (it.group === "fastfood" && matchesQuery(it.name, it.brand || "", it.barcode || "")) pushItem(it);
      });
      localCatalogData.usda.forEach((it) => {
        if (it.group === "fastfood" && matchesQuery(it.name)) pushItem(it);
      });
    } else if (activeTab === "packaged") {
      localCatalogData.packaged.forEach((it) => {
        if (it.group === "packaged" && matchesQuery(it.name, it.brand || "", it.barcode || "")) pushItem(it);
      });
    } else if (activeTab === "lebanese") {
      LEBANESE_FOODS.map((f) => getLebaneseFoodEffective(f)).forEach((f) => {
        if (matchesQuery(f.name)) {
          pushItem({
            ...f,
            calories: f.kcal,
            servingSize: "1 serving",
            brand: "Lebanese Kitchen",
            source: "custom",
            group: "lebanese",
            imageUrl: getCategoryPhotoUrl({ ...f, group: "lebanese" }),
            isLocalPreset: true,
          });
        }
      });
      localCatalogData.packaged.forEach((it) => {
        if (it.group === "lebanese" && matchesQuery(it.name, it.brand || "", it.barcode || "")) pushItem(it);
      });
    } else if (activeTab === "sauces") {
      SAUCES_SEASONINGS.map((f) => getLebaneseFoodEffective(f)).forEach((f) => {
        if (matchesQuery(f.name)) {
          pushItem({
            ...f,
            calories: f.kcal,
            servingSize: "1 serving",
            brand: "Sauces & Condiments",
            source: "custom",
            group: "sauces",
            imageUrl: getCategoryPhotoUrl({ ...f, group: "sauces" }),
            isLocalPreset: true,
          });
        }
      });
      localCatalogData.packaged.forEach((it) => {
        if (it.group === "sauces" && matchesQuery(it.name, it.brand || "", it.barcode || "")) pushItem(it);
      });
      localCatalogData.usda.forEach((it) => {
        if (it.group === "sauces" && matchesQuery(it.name)) pushItem(it);
      });
    }

    el.lebFoodGrid.innerHTML = "";
    if (!localCatalogData.loaded && list.length === 0) {
      el.lebFoodGrid.setAttribute("aria-busy", "true");
      for (let i = 0; i < 4; i++) {
        const sk = document.createElement("div");
        sk.className = "leb-food-card food-skeleton-card";
        sk.setAttribute("aria-hidden", "true");
        sk.innerHTML = `<div class="food-live-head"><div class="food-skel-thumb"></div><div class="food-skel-lines"><div class="food-skel-line is-title"></div><div class="food-skel-line is-sub"></div></div></div><div class="food-skel-pills"><span></span><span></span><span></span><span></span></div>`;
        el.lebFoodGrid.appendChild(sk);
      }
      return;
    }

    el.lebFoodGrid.setAttribute("aria-busy", "false");

    if (list.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state food-empty-with-action";
      empty.style.gridColumn = "1 / -1";
      const txt = document.createElement("span");
      txt.textContent = q ? `No local matches in this tab for "${ui.lebFoodSearchQuery.trim()}".` : "No foods found in this category.";
      empty.appendChild(txt);
      if (q) {
        const liveBtn = document.createElement("button");
        liveBtn.type = "button";
        liveBtn.className = "btn btn-primary btn-xs";
        liveBtn.textContent = "Search All + Live Open Food Facts";
        liveBtn.addEventListener("click", () => {
          ui.activeFoodLibTab = "live";
          ui.editingLebFoodId = null;
          scheduleLiveFoodSearch(ui.lebFoodSearchQuery, { immediate: true });
        });
        empty.appendChild(liveBtn);
      }
      el.lebFoodGrid.appendChild(empty);
      return;
    }

    const visible = list.slice(0, foodVisibleLimit);
    visible.forEach((food) => {
      el.lebFoodGrid.appendChild(renderUnifiedFoodCard(food, { allowEdit: false }));
    });

    if (list.length > visible.length) {
      const moreWrap = document.createElement("div");
      moreWrap.className = "food-load-more-wrap";
      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "btn btn-ghost btn-xs";
      moreBtn.textContent = `Load more (showing ${visible.length} of ${list.length.toLocaleString()})`;
      moreBtn.addEventListener("click", () => {
        foodVisibleLimit += PAGE_SIZE;
        renderLebaneseFoodLibrary();
      });
      moreWrap.appendChild(moreBtn);
      el.lebFoodGrid.appendChild(moreWrap);
    }
  }

  function renderLebaneseFoodLibrary() {
    if (!el.lebFoodGrid) return;
    const activeTab = ui.activeFoodLibTab || "live";
    if (el.foodLibTabLive) el.foodLibTabLive.setAttribute("aria-selected", String(activeTab === "live"));
    if (el.foodLibTabWhole) el.foodLibTabWhole.setAttribute("aria-selected", String(activeTab === "whole"));
    if (el.foodLibTabSnacks) el.foodLibTabSnacks.setAttribute("aria-selected", String(activeTab === "snacks"));
    if (el.foodLibTabFastFood) el.foodLibTabFastFood.setAttribute("aria-selected", String(activeTab === "fastfood"));
    if (el.foodLibTabPackaged) el.foodLibTabPackaged.setAttribute("aria-selected", String(activeTab === "packaged"));
    if (el.foodLibTabLebanese) el.foodLibTabLebanese.setAttribute("aria-selected", String(activeTab === "lebanese"));
    if (el.foodLibTabSauces) el.foodLibTabSauces.setAttribute("aria-selected", String(activeTab === "sauces"));
    if (el.foodLibTabCustom) el.foodLibTabCustom.setAttribute("aria-selected", String(activeTab === "custom"));

    const isLive = activeTab === "live";
    if (el.foodSourceTabs) el.foodSourceTabs.hidden = !isLive;
    const sourceFilter = ui.foodSearchSource || "all";
    if (el.foodSourceAllBtn) el.foodSourceAllBtn.setAttribute("aria-selected", String(sourceFilter === "all"));
    if (el.foodSourceUsdaBtn) el.foodSourceUsdaBtn.setAttribute("aria-selected", String(sourceFilter === "usda"));
    if (el.foodSourceOffBtn) el.foodSourceOffBtn.setAttribute("aria-selected", String(sourceFilter === "openfoodfacts"));

    const subtitles = {
      live: "(offline USDA + packaged & live search)",
      whole: "(local USDA whole foods)",
      snacks: "(snacks, bars & sweets)",
      fastfood: "(fast food & prepared meals)",
      packaged: "(everyday packaged groceries)",
      lebanese: "(Lebanese dishes & packaged)",
      sauces: "(sauces, oils & condiments)",
      custom: "(your saved foods)",
    };
    if (el.foodLibSubtitleTag) {
      el.foodLibSubtitleTag.textContent = subtitles[activeTab] || "(offline & live search)";
    }
    if (el.lebFoodSearchInput) {
      el.lebFoodSearchInput.placeholder = isLive
        ? "Search 13,000+ local foods, brands, or barcode…"
        : `Filter ${activeTab === "custom" ? "saved" : activeTab} foods…`;
    }

    if (isLive) {
      ensureLocalCatalogsLoaded();
      renderLiveFoodLibrary();
      return;
    }

    if (el.foodSearchStatus) {
      el.foodSearchStatus.hidden = true;
      el.foodSearchStatus.innerHTML = "";
    }
    el.lebFoodGrid.setAttribute("aria-busy", "false");

    if (activeTab === "custom") {
      const q = String(ui.lebFoodSearchQuery || "").trim().toLowerCase();
      const savedItems = (state.customFoods || [])
        .map((f) => normalizeSavedFood(f))
        .filter((f) => f && (!q || `${f.name} ${f.brand || ""} ${f.barcode || ""}`.toLowerCase().includes(q)));

      el.lebFoodGrid.innerHTML = "";
      if (savedItems.length === 0) {
        const empty = document.createElement("div");
        empty.className = "empty-state";
        empty.style.gridColumn = "1 / -1";
        empty.textContent = q
          ? `No saved foods matching "${ui.lebFoodSearchQuery.trim()}".`
          : "No saved foods yet. Any food you log from Search or add manually saves here automatically.";
        el.lebFoodGrid.appendChild(empty);
        return;
      }
      savedItems.forEach((food) => {
        el.lebFoodGrid.appendChild(renderUnifiedFoodCard(food, { allowEdit: true }));
      });
      return;
    }

    renderCategoryCollection(activeTab);
  }

  function renderCalorieHistoryGraph(immediatePill = false) {
    if (!el.calorieHistoryChartWrap) return;

    if (el.calHistTimeframeBar) {
      el.calHistTimeframeBar.querySelectorAll(".sets-tf-btn").forEach((btn) => {
        const isAct = btn.dataset.range === calHistRange;
        btn.classList.toggle("is-active", isAct);
        btn.setAttribute("aria-selected", String(isAct));
      });
      requestAnimationFrame(() => updateCalHistTfPill(immediatePill));
    }

    const dailyTarget = Math.max(0, Math.round(getCurrentTargetCalories() || 0));
    const nowDt = parseISODate(toISODate(new Date()));
    const maxDays = calHistRange === "all" ? Infinity : Number(calHistRange) || 14;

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

    const avgKcal = days.length > 0 ? Math.round(days.reduce((s, d) => s + d.kcal, 0) / days.length) : 0;
    if (el.calHistAvgVal) el.calHistAvgVal.textContent = days.length > 0 ? `${avgKcal.toLocaleString()} kcal` : "—";
    if (el.calHistTargetVal) el.calHistTargetVal.textContent = dailyTarget > 0 ? `${dailyTarget.toLocaleString()} kcal` : "—";
    if (el.calHistDaysVal) el.calHistDaysVal.textContent = String(days.length);

    // Render SVG 4-Line Grouped Chart per Day (Calories, Protein, Carbs, Fats as % of Target)
    const cp = state.calorieProfile || {};
    const pPct = Math.max(10, Math.min(80, Number(cp.proteinPct) || 30));
    const cPct = Math.max(10, Math.min(80, Number(cp.carbsPct) || 45));
    const fPct = Math.max(5, 100 - pPct - cPct);
    const targetP = dailyTarget > 0 ? Math.max(1, Math.round((dailyTarget * (pPct / 100)) / 4)) : 150;
    const targetC = dailyTarget > 0 ? Math.max(1, Math.round((dailyTarget * (cPct / 100)) / 4)) : 250;
    const targetF = dailyTarget > 0 ? Math.max(1, Math.round((dailyTarget * (fPct / 100)) / 9)) : 70;
    const safeCalTarget = dailyTarget > 0 ? dailyTarget : 2000;

    const W = 540;
    const H = 228;
    const padL = 48;
    const padR = 16;
    const padT = 22;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    if (days.length === 0) {
      el.calorieHistoryChartWrap.innerHTML = `<div class="sets-empty-card">No logged meals in this timeframe yet.</div>`;
    } else {
      const series = [
        { key: "kcal", label: "Calories", color: "#4ade80", target: safeCalTarget, unit: " kcal" },
        { key: "protein", label: "Protein", color: "#c084fc", target: targetP, unit: "g" },
        { key: "carbs", label: "Carbs", color: "#22d3ee", target: targetC, unit: "g" },
        { key: "fat", label: "Fats", color: "#fbbf24", target: targetF, unit: "g" },
      ];

      let rawMaxPct = 115;
      days.forEach((d) => {
        series.forEach((s) => {
          const pct = (d[s.key] / s.target) * 100;
          if (pct > rawMaxPct) rawMaxPct = pct;
        });
      });
      const maxY = Math.min(300, Math.ceil(rawMaxPct / 25) * 25);
      const yFor = (pct) => padT + plotH - (Math.min(maxY, pct) / maxY) * plotH;

      let svg = `<svg class="e1rm-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Daily calories, protein, carbs, and fats chart">`;

      // Horizontal grid lines + % Y ticks
      for (let i = 0; i <= 4; i++) {
        const val = Math.round((maxY * i) / 4);
        const y = yFor(val);
        svg += `<line class="chart-grid-line" x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}"/>`;
        svg += `<text class="chart-tick-label" x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end">${val}%</text>`;
      }

      svg += `<line class="chart-axis-line" x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}"/>`;

      // 4 colored vertical lines (slim bars) per day
      const slotW = plotW / days.length;
      const groupW = Math.min(slotW * 0.72, 68);
      const gap = Math.max(3, Math.min(6, groupW * 0.1));
      const lineW = Math.max(3.5, Math.min(11, (groupW - gap * 3) / 4));
      const actualGroupW = lineW * 4 + gap * 3;
      const labelStep = Math.max(1, Math.ceil(days.length / 7));

      days.forEach((d, idx) => {
        const cx = padL + slotW * idx + slotW / 2;
        const startX = cx - actualGroupW / 2;

        series.forEach((s, sIdx) => {
          const val = d[s.key] || 0;
          const pct = (val / s.target) * 100;
          const lx = startX + sIdx * (lineW + gap);
          const ly = yFor(pct);
          const lh = Math.max(val > 0 ? 4 : 0, H - padB - ly);
          if (lh > 0) {
            svg += `<rect x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" width="${lineW.toFixed(1)}" height="${lh.toFixed(1)}" rx="${(lineW / 2).toFixed(1)}" fill="${s.color}" fill-opacity="0.92"><title>${d.iso} · ${s.label}: ${val.toLocaleString()}${s.unit} (${Math.round(pct)}% of target)</title></rect>`;
          }
        });

        if (idx % labelStep === 0 || idx === days.length - 1) {
          svg += `<text class="chart-tick-label" x="${cx.toFixed(1)}" y="${H - 10}" text-anchor="middle">${d.iso.slice(5)}</text>`;
        }
      });

      // 100% Daily Target reference line
      const ty = yFor(100);
      svg += `<line x1="${padL}" y1="${ty.toFixed(1)}" x2="${W - padR}" y2="${ty.toFixed(1)}" stroke="#b4a7ff" stroke-width="1.6" stroke-dasharray="5 4"/>`;

      svg += `</svg>`;
      el.calorieHistoryChartWrap.innerHTML = svg;
    }
  }

export { renderCalorieCalculator, renderCalorieHistoryGraph };

  // Calorie Calculator Events
  el.calUnitMetricBtn.addEventListener("click", () => {
    if (state.calorieProfile.unit === "metric") return;
    state.calorieProfile.unit = "metric";
    state.calorieProfile.weight = Math.round(state.calorieProfile.weight * 0.45359237 * 10) / 10;
    state.calorieProfile.height = Math.round(state.calorieProfile.height * 2.54 * 10) / 10;
    state.calorieProfile.bmrConfigured = true;
    saveState();
    renderCalorieCalculator();
    renderWeightTracker();
  });

  el.calUnitImperialBtn.addEventListener("click", () => {
    if (state.calorieProfile.unit === "imperial") return;
    state.calorieProfile.unit = "imperial";
    state.calorieProfile.weight = Math.round(state.calorieProfile.weight / 0.45359237 * 10) / 10;
    state.calorieProfile.height = Math.round(state.calorieProfile.height / 2.54 * 10) / 10;
    state.calorieProfile.bmrConfigured = true;
    saveState();
    renderCalorieCalculator();
    renderWeightTracker();
  });

  el.calSexMaleBtn.addEventListener("click", () => {
    state.calorieProfile.sex = "male";
    state.calorieProfile.bmrConfigured = true;
    saveState();
    renderCalorieCalculator();
    renderWeightTracker();
  });

  el.calSexFemaleBtn.addEventListener("click", () => {
    state.calorieProfile.sex = "female";
    state.calorieProfile.bmrConfigured = true;
    saveState();
    renderCalorieCalculator();
    renderWeightTracker();
  });

  [
    [el.calAgeInput, "age"],
    [el.calWeightInput, "weight"],
    [el.calHeightInput, "height"],
  ].forEach(([input, key]) => {
    input.addEventListener("input", () => {
      const val = Number(input.value);
      if (!Number.isNaN(val) && val > 0) {
        state.calorieProfile[key] = val;
        state.calorieProfile.bmrConfigured = true;
        saveState();
        renderCalorieCalculator();
        renderWeightTracker();
      }
    });
  });

  el.calActivitySelect.addEventListener("change", () => {
    state.calorieProfile.activity = Number(el.calActivitySelect.value) || 1.55;
    state.calorieProfile.bmrConfigured = true;
    saveState();
    renderCalorieCalculator();
    renderWeightTracker();
  });

  el.calGoalGrid.querySelectorAll(".cal-goal-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.calorieProfile.bmrConfigured = true;
      if (btn.dataset.goal === "custom") {
        state.calorieProfile.customTarget = getCurrentTargetCalories();
        saveState();
        renderCalorieCalculator();
        renderWeightTracker();
        if (el.calTargetInput) {
          el.calTargetInput.focus();
          el.calTargetInput.select();
        }
        return;
      }
      state.calorieProfile.goalDelta = Number(btn.dataset.delta) || 0;
      state.calorieProfile.customTarget = null;
      saveState();
      renderCalorieCalculator();
      renderWeightTracker();
    });
  });

  if (el.calTargetInput) {
    const commitCustomTarget = () => {
      const val = Number(el.calTargetInput.value);
      if (!Number.isNaN(val) && val >= 800 && val <= 10000) {
        state.calorieProfile.customTarget = Math.round(val);
        state.calorieProfile.bmrConfigured = true;
        saveState();
        renderCalorieCalculator();
        renderWeightTracker();
      }
    };
    el.calTargetInput.addEventListener("input", commitCustomTarget);
    el.calTargetInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        commitCustomTarget();
        el.calTargetInput.blur();
      }
    });
  }

  if (el.calResetTargetBtn) {
    el.calResetTargetBtn.addEventListener("click", () => {
      state.calorieProfile.customTarget = null;
      saveState();
      renderCalorieCalculator();
    });
  }

  // Dual-handle Macro Ratio Slider (Protein | Carbs | Fat)
  function bindMacroHandle(handleEl, which) {
    if (!handleEl || !el.macroSliderTrack) return;
    let dragging = false;

    const updateFromClientX = (clientX) => {
      const rect = el.macroSliderTrack.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = Math.round(((clientX - rect.left) / rect.width) * 100);
      const curP = Math.max(10, Math.min(80, Math.round(state.calorieProfile.proteinPct || 30)));
      const curC = Math.max(10, Math.min(90 - curP, Math.round(state.calorieProfile.carbsPct || 45)));
      const curH2 = curP + curC;

      if (which === 1) {
        const nextP = Math.max(10, Math.min(curH2 - 10, pct));
        state.calorieProfile.proteinPct = nextP;
        state.calorieProfile.carbsPct = curH2 - nextP;
      } else {
        const nextH2 = Math.max(curP + 10, Math.min(90, pct));
        state.calorieProfile.carbsPct = nextH2 - curP;
      }
      renderCalorieCalculator();
    };

    handleEl.addEventListener("pointerdown", (e) => {
      dragging = true;
      handleEl.classList.add("is-dragging");
      handleEl.setPointerCapture(e.pointerId);
      updateFromClientX(e.clientX);
    });

    handleEl.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      updateFromClientX(e.clientX);
    });

    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      handleEl.classList.remove("is-dragging");
      saveState();
    };
    handleEl.addEventListener("pointerup", endDrag);
    handleEl.addEventListener("pointercancel", endDrag);

    handleEl.addEventListener("keydown", (e) => {
      const step = e.shiftKey ? 5 : 1;
      const curP = Math.max(10, Math.min(80, Math.round(state.calorieProfile.proteinPct || 30)));
      const curC = Math.max(10, Math.min(90 - curP, Math.round(state.calorieProfile.carbsPct || 45)));
      const curH2 = curP + curC;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        const dir = e.key === "ArrowRight" ? step : -step;
        if (which === 1) {
          const nextP = Math.max(10, Math.min(curH2 - 10, curP + dir));
          state.calorieProfile.proteinPct = nextP;
          state.calorieProfile.carbsPct = curH2 - nextP;
        } else {
          const nextH2 = Math.max(curP + 10, Math.min(90, curH2 + dir));
          state.calorieProfile.carbsPct = nextH2 - curP;
        }
        saveState();
        renderCalorieCalculator();
      }
    });
  }

  bindMacroHandle(el.macroHandle1, 1);
  bindMacroHandle(el.macroHandle2, 2);

  document.querySelectorAll(".macro-presets-row .preset-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      state.calorieProfile.proteinPct = Number(chip.dataset.p) || 30;
      state.calorieProfile.carbsPct = Number(chip.dataset.c) || 40;
      saveState();
      renderCalorieCalculator();
    });
  });

  // Direct gram text input for Protein, Carbs, and Fat

  [
    [el.calProteinInput, "protein"],
    [el.calCarbsInput, "carbs"],
    [el.calFatInput, "fat"],
  ].forEach(([inp, macro]) => {
    if (!inp) return;
    inp.addEventListener("change", () => applyMacroGrams(macro, Number(inp.value)));
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        applyMacroGrams(macro, Number(inp.value));
        inp.blur();
      }
    });
  });

  // Daily Food Intake Log Events
  if (el.foodLogDateInput) {
    el.foodLogDateInput.addEventListener("change", renderCalorieCalculator);
  }

  if (el.foodClearDayBtn) {
    attachHoldToDelete(el.foodClearDayBtn, () => {
      const iso = getActiveFoodDate();
      if (!state.foodLogs[iso] || state.foodLogs[iso].length === 0) return;
      delete state.foodLogs[iso];
      saveState();
      renderCalorieCalculator();
      showToast("Cleared food log for " + iso);
    }, { iconOnly: false, label: "Hold to clear" });
  }

  function bindTablistKeyboard(buttons) {
    const valid = buttons.filter(Boolean);
    valid.forEach((btn, idx) => {
      btn.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") return;
        e.preventDefault();
        let nextIdx = idx;
        if (e.key === "ArrowRight") nextIdx = (idx + 1) % valid.length;
        else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + valid.length) % valid.length;
        else if (e.key === "Home") nextIdx = 0;
        else if (e.key === "End") nextIdx = valid.length - 1;
        valid[nextIdx].focus();
        valid[nextIdx].click();
      });
    });
  }

  const foodLibTabPairs = [
    [el.foodLibTabLive, "live"],
    [el.foodLibTabWhole, "whole"],
    [el.foodLibTabSnacks, "snacks"],
    [el.foodLibTabFastFood, "fastfood"],
    [el.foodLibTabPackaged, "packaged"],
    [el.foodLibTabLebanese, "lebanese"],
    [el.foodLibTabSauces, "sauces"],
    [el.foodLibTabCustom, "custom"],
  ];

  foodLibTabPairs.forEach(([btn, tabKey]) => {
    if (!btn) return;
    btn.addEventListener("click", () => {
      ui.activeFoodLibTab = tabKey;
      ui.editingLebFoodId = null;
      foodVisibleLimit = PAGE_SIZE;
      if (tabKey === "live" && ui.lebFoodSearchQuery.trim().length >= 2) {
        scheduleLiveFoodSearch(ui.lebFoodSearchQuery, { immediate: true });
      } else {
        renderLebaneseFoodLibrary();
      }
    });
  });
  bindTablistKeyboard(foodLibTabPairs.map(([btn]) => btn));

  const foodSourceTabPairs = [
    [el.foodSourceAllBtn, "all"],
    [el.foodSourceUsdaBtn, "usda"],
    [el.foodSourceOffBtn, "openfoodfacts"],
  ];

  foodSourceTabPairs.forEach(([btn, sourceKey]) => {
    if (!btn) return;
    btn.addEventListener("click", () => {
      if (ui.foodSearchSource === sourceKey) return;
      ui.foodSearchSource = sourceKey;
      if (ui.activeFoodLibTab === "live" && ui.lebFoodSearchQuery.trim().length >= 2) {
        scheduleLiveFoodSearch(ui.lebFoodSearchQuery, { immediate: true });
      } else {
        renderLebaneseFoodLibrary();
      }
    });
  });
  bindTablistKeyboard(foodSourceTabPairs.map(([btn]) => btn));

  if (el.lebFoodSearchInput) {
    el.lebFoodSearchInput.addEventListener("input", () => {
      ui.lebFoodSearchQuery = el.lebFoodSearchInput.value;
      foodVisibleLimit = PAGE_SIZE;
      if (ui.activeFoodLibTab === "live") {
        scheduleLiveFoodSearch(ui.lebFoodSearchQuery);
      } else {
        renderLebaneseFoodLibrary();
      }
    });
    el.lebFoodSearchInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && ui.activeFoodLibTab === "live") {
        e.preventDefault();
        scheduleLiveFoodSearch(ui.lebFoodSearchQuery, { immediate: true });
      }
    });
  }

  window.addEventListener("online", () => {
    if (
      ui.activeFoodLibTab === "live" &&
      ui.lebFoodSearchQuery.trim().length >= 2 &&
      liveSearchState.errors.some((e) => e.code === "OFFLINE" || e.code === "NETWORK")
    ) {
      void runLiveFoodSearch(ui.lebFoodSearchQuery.trim());
    }
  });

  if (el.foodAddForm) {
    const syncFoodAutoKcal = () => {
      const p = Math.max(0, Number(el.foodProteinInput.value) || 0);
      const c = Math.max(0, Number(el.foodCarbsInput.value) || 0);
      const f = Math.max(0, Number(el.foodFatInput.value) || 0);
      const hasAny =
        el.foodProteinInput.value.trim() !== "" ||
        el.foodCarbsInput.value.trim() !== "" ||
        el.foodFatInput.value.trim() !== "";
      el.foodKcalInput.value = hasAny ? String(Math.round((p * 4 + c * 4 + f * 9) * (Number(el.foodQtyInput.value) || 1))) : "";
    };

    [el.foodProteinInput, el.foodCarbsInput, el.foodFatInput, el.foodQtyInput].forEach((inp) => {
      if (inp) inp.addEventListener("input", syncFoodAutoKcal);
    });

    el.foodAddForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = el.foodNameInput.value.trim().slice(0, 48);
      if (!name) return;
      const qty = Math.max(0.25, Number(el.foodQtyInput ? el.foodQtyInput.value : 1) || 1);
      const round1 = (v) => Math.round(v * 10) / 10;
      const baseP = Math.max(0, Number(el.foodProteinInput.value) || 0);
      const baseC = Math.max(0, Number(el.foodCarbsInput.value) || 0);
      const baseF = Math.max(0, Number(el.foodFatInput.value) || 0);
      const baseKcal = baseP * 4 + baseC * 4 + baseF * 9;

      const protein = round1(baseP * qty);
      const carbs = round1(baseC * qty);
      const fat = round1(baseF * qty);
      const kcal = Math.round(baseKcal * qty);

      const iso = getActiveFoodDate();
      if (!Array.isArray(state.foodLogs[iso])) state.foodLogs[iso] = [];
      state.foodLogs[iso].push({
        id: makeId(),
        name,
        qty,
        baseKcal,
        baseProtein: baseP,
        baseCarbs: baseC,
        baseFat: baseF,
        kcal,
        protein,
        carbs,
        fat,
      });

      // Automatically save single-unit food into Saved Food Library if not already saved
      const existsInCustom = state.customFoods.some((cf) => cf.name.toLowerCase() === name.toLowerCase());
      if (!existsInCustom) {
        state.customFoods.unshift({
          id: makeId(),
          name,
          brand: null,
          kcal: baseKcal,
          calories: baseKcal,
          protein: baseP,
          carbs: baseC,
          fat: baseF,
          servingSize: "1 serving",
          imageUrl: null,
          barcode: null,
        });
      }
      saveState();

      el.foodNameInput.value = "";
      if (el.foodQtyInput) el.foodQtyInput.value = "1";
      el.foodKcalInput.value = "";
      el.foodProteinInput.value = "";
      el.foodCarbsInput.value = "";
      el.foodFatInput.value = "";
      renderCalorieCalculator();
      el.foodNameInput.focus();
    });
  }

export { renderCalorieCalculator as render };
