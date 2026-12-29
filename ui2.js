/* ==========================================================================
   P-lift UI 2.0 Controller (/ui2)
   Isolated module: manages /ui2 URL routing, Settings toggle, and the
   UI 2.0 circular calorie/macro ring hero without modifying Classic UI code.
   ========================================================================== */

(() => {
  const UI1_PATH = "/ui1";
  const HERO_CIRC = 2 * Math.PI * 84; // r = 84 in 200x200 viewBox
  const MACRO_CIRC = 2 * Math.PI * 40; // r = 40 in 100x100 viewBox

  function isUi1Url(pathname = window.location.pathname) {
    return history.state?.ui === "v1" || pathname === UI1_PATH || pathname.startsWith(`${UI1_PATH}/`);
  }

  function parseLeadingNumber(text) {
    if (!text) return 0;
    const cleaned = String(text).replace(/,/g, "");
    const match = cleaned.match(/-?\d+(?:\.\d+)?/);
    return match ? parseFloat(match[0]) : 0;
  }

  function formatInt(n) {
    return Math.round(n).toLocaleString("en-US");
  }

  function buildUi2CaloriesHero() {
    const caloriesPanel = document.getElementById("caloriesPanel");
    if (!caloriesPanel || document.getElementById("ui2CaloriesHero")) return;

    const hero = document.createElement("section");
    hero.id = "ui2CaloriesHero";
    hero.className = "ui2-cal-hero ui2-only";
    hero.setAttribute("aria-label", "Calories and macros overview");

    hero.innerHTML = `
      <div class="ui2-cal-topbar">
        <h2 class="ui2-cal-title">CALORIES</h2>
        <button
          type="button"
          class="ui2-edit-bmr-btn"
          id="ui2EditBmrBtn"
          aria-expanded="false"
          aria-controls="calFormCard"
          title="Edit BMR & calorie target"
          aria-label="Edit BMR and calorie target"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>
          </svg>
        </button>
      </div>

      <div class="ui2-hero-ring-section">
        <div class="ui2-hero-ring-wrap" id="ui2CalRingWrap">
          <svg class="ui2-ring-svg" viewBox="0 0 200 200" aria-hidden="true">
            <circle class="ui2-ring-track" cx="100" cy="100" r="84"/>
            <circle
              class="ui2-ring-progress"
              id="ui2CalRingFill"
              cx="100"
              cy="100"
              r="84"
              stroke-dasharray="${HERO_CIRC.toFixed(2)}"
              stroke-dashoffset="0"
            />
          </svg>
          <div class="ui2-hero-ring-center">
            <svg class="ui2-flame-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12.8 2.2c.4 2.6-.9 4.6-2.5 6.3-1.6 1.7-3.3 3.4-3.3 6.1 0 3.1 2.4 5.7 5.5 5.9 3.5.2 6.5-2.6 6.5-6.1 0-2.6-1.2-4.8-3-6.6-.2 1.4-.9 2.5-2 3.1.4-2.8-.1-6.1-1.2-8.7z"/>
            </svg>
            <strong class="ui2-hero-remaining" id="ui2CalRemaining">0</strong>
            <span class="ui2-hero-unit" id="ui2CalUnit">kcal left</span>
            <span class="ui2-hero-ratio" id="ui2CalRatio">0 / 0 kcal</span>
          </div>
        </div>
        <span class="ui2-hero-caption" id="ui2CalCaption">Calories left</span>
      </div>

      <div class="ui2-macro-rings-grid">
        <div class="ui2-macro-ring-item" data-macro="protein">
          <div class="ui2-macro-ring-wrap" id="ui2ProRingWrap">
            <svg class="ui2-ring-svg" viewBox="0 0 100 100" aria-hidden="true">
              <circle class="ui2-ring-track" cx="50" cy="50" r="40"/>
              <circle
                class="ui2-ring-progress"
                id="ui2ProRingFill"
                cx="50"
                cy="50"
                r="40"
                stroke-dasharray="${MACRO_CIRC.toFixed(2)}"
                stroke-dashoffset="0"
              />
            </svg>
            <div class="ui2-macro-ring-center">
              <svg class="ui2-macro-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m7 7 10 10"/>
                <path d="m4.5 9.5 5-5"/>
                <path d="m14.5 19.5 5-5"/>
              </svg>
              <strong class="ui2-macro-val" id="ui2ProRemaining">0g</strong>
            </div>
          </div>
          <span class="ui2-macro-label" id="ui2ProLabel">Protein left</span>
          <span class="ui2-macro-ratio" id="ui2ProRatio">0 / 0g</span>
        </div>

        <div class="ui2-macro-ring-item" data-macro="carbs">
          <div class="ui2-macro-ring-wrap" id="ui2CarbRingWrap">
            <svg class="ui2-ring-svg" viewBox="0 0 100 100" aria-hidden="true">
              <circle class="ui2-ring-track" cx="50" cy="50" r="40"/>
              <circle
                class="ui2-ring-progress"
                id="ui2CarbRingFill"
                cx="50"
                cy="50"
                r="40"
                stroke-dasharray="${MACRO_CIRC.toFixed(2)}"
                stroke-dashoffset="0"
              />
            </svg>
            <div class="ui2-macro-ring-center">
              <svg class="ui2-macro-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <circle cx="12" cy="5.5" r="1.7"/>
                <circle cx="8.5" cy="9" r="1.7"/>
                <circle cx="15.5" cy="9" r="1.7"/>
                <circle cx="12" cy="12" r="1.7"/>
                <circle cx="8.5" cy="15" r="1.7"/>
                <circle cx="15.5" cy="15" r="1.7"/>
                <circle cx="12" cy="18.5" r="1.7"/>
              </svg>
              <strong class="ui2-macro-val" id="ui2CarbRemaining">0g</strong>
            </div>
          </div>
          <span class="ui2-macro-label" id="ui2CarbLabel">Carbs left</span>
          <span class="ui2-macro-ratio" id="ui2CarbRatio">0 / 0g</span>
        </div>

        <div class="ui2-macro-ring-item" data-macro="fat">
          <div class="ui2-macro-ring-wrap" id="ui2FatRingWrap">
            <svg class="ui2-ring-svg" viewBox="0 0 100 100" aria-hidden="true">
              <circle class="ui2-ring-track" cx="50" cy="50" r="40"/>
              <circle
                class="ui2-ring-progress"
                id="ui2FatRingFill"
                cx="50"
                cy="50"
                r="40"
                stroke-dasharray="${MACRO_CIRC.toFixed(2)}"
                stroke-dashoffset="0"
              />
            </svg>
            <div class="ui2-macro-ring-center">
              <svg class="ui2-macro-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 2.8C9.2 6.8 6 10.6 6 14.2a6 6 0 1 0 12 0c0-3.6-3.2-7.4-6-11.4z"/>
              </svg>
              <strong class="ui2-macro-val" id="ui2FatRemaining">0g</strong>
            </div>
          </div>
          <span class="ui2-macro-label" id="ui2FatLabel">Fats left</span>
          <span class="ui2-macro-ratio" id="ui2FatRatio">0 / 0g</span>
        </div>
      </div>
    `;

    caloriesPanel.prepend(hero);

    const editBtn = hero.querySelector("#ui2EditBmrBtn");
    if (editBtn) {
      editBtn.addEventListener("click", () => {
        const isOpen = caloriesPanel.classList.toggle("ui2-bmr-open");
        editBtn.setAttribute("aria-expanded", String(isOpen));
        if (isOpen) {
          const formCard = document.getElementById("calFormCard");
          if (formCard) {
            formCard.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }
      });
    }

    const doneBmrBtn = document.getElementById("ui2CloseBmrBtn");
    if (doneBmrBtn) {
      doneBmrBtn.addEventListener("click", () => {
        caloriesPanel.classList.remove("ui2-bmr-open");
        if (editBtn) editBtn.setAttribute("aria-expanded", "false");
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    }
  }

  function updateSingleRing({
    eatenElId,
    targetElId,
    fillElId,
    wrapElId,
    valElId,
    ratioElId,
    labelElId,
    unitElId,
    captionElId,
    circ,
    unitSuffix,
    baseName,
  }) {
    const eatenEl = document.getElementById(eatenElId);
    const targetEl = document.getElementById(targetElId);
    const fillEl = document.getElementById(fillElId);
    const wrapEl = document.getElementById(wrapElId);
    const valEl = document.getElementById(valElId);
    const ratioEl = document.getElementById(ratioElId);
    if (!eatenEl || !targetEl || !fillEl || !wrapEl || !valEl || !ratioEl) return;

    const eaten = Math.max(0, parseLeadingNumber(eatenEl.textContent));
    const target = Math.max(0, parseLeadingNumber(targetEl.textContent));
    const diff = target - eaten;
    const isOver = target > 0 && eaten > target;
    const pctEaten = target > 0 ? eaten / target : 0;
    const isNear = !isOver && pctEaten >= 0.85;

    // Remaining ring: full at 0 eaten, smoothly depletes as eaten rises, full red if over
    const remainRatio = target > 0 ? (isOver ? 1 : Math.max(0, Math.min(1, diff / target))) : 1;
    const offset = circ * (1 - remainRatio);
    fillEl.style.strokeDashoffset = offset.toFixed(2);

    // Dynamic green -> orange -> red color interpolation for the Calories ring based on kcals left
    if (unitSuffix === "kcal") {
      const lerp = (a, b, t) => Math.round(a + (b - a) * t);
      const fracLeft = target > 0 ? (isOver ? 0 : Math.max(0, Math.min(1, diff / target))) : 1;
      // Green (74, 222, 128) at 100% left -> Orange (251, 146, 60) at 35% left -> Red (244, 63, 94) at 0% left
      let r, g, b;
      if (fracLeft >= 0.35) {
        const t = (1 - fracLeft) / 0.65; // 0 at 100% left, 1 at 35% left
        r = lerp(74, 251, t);
        g = lerp(222, 146, t);
        b = lerp(128, 60, t);
      } else {
        const t = (0.35 - fracLeft) / 0.35; // 0 at 35% left, 1 at 0% left
        r = lerp(251, 244, t);
        g = lerp(146, 63, t);
        b = lerp(60, 94, t);
      }
      wrapEl.style.setProperty("--ui2-cal-live", `rgb(${r}, ${g}, ${b})`);
      wrapEl.style.setProperty("--ui2-cal-glow", `rgba(${r}, ${g}, ${b}, 0.42)`);
      wrapEl.style.setProperty("--ui2-cal-track-live", `rgba(${r}, ${g}, ${b}, 0.16)`);
    }

    wrapEl.classList.toggle("is-near", isNear);
    wrapEl.classList.toggle("is-over", isOver);

    const displayNum = isOver ? `+${formatInt(Math.abs(diff))}` : formatInt(Math.max(0, diff));
    valEl.textContent = unitSuffix === "kcal" ? displayNum : `${displayNum}${unitSuffix}`;

    if (unitSuffix === "kcal") {
      ratioEl.textContent = `${formatInt(eaten)} / ${formatInt(target)} kcal`;
      const unitEl = unitElId ? document.getElementById(unitElId) : null;
      const captionEl = captionElId ? document.getElementById(captionElId) : null;
      if (unitEl) unitEl.textContent = isOver ? "kcal over" : "kcal left";
      if (captionEl) captionEl.textContent = isOver ? "Calories over" : "Calories left";
    } else {
      ratioEl.textContent = `${formatInt(eaten)} / ${formatInt(target)}g`;
      const labelEl = labelElId ? document.getElementById(labelElId) : null;
      if (labelEl) labelEl.textContent = isOver ? `${baseName} over` : `${baseName} left`;
    }
  }

  function syncUi2CaloriesRings() {
    updateSingleRing({
      eatenElId: "intakeCalEaten",
      targetElId: "intakeCalTarget",
      fillElId: "ui2CalRingFill",
      wrapElId: "ui2CalRingWrap",
      valElId: "ui2CalRemaining",
      ratioElId: "ui2CalRatio",
      unitElId: "ui2CalUnit",
      captionElId: "ui2CalCaption",
      circ: HERO_CIRC,
      unitSuffix: "kcal",
      baseName: "Calories",
    });

    updateSingleRing({
      eatenElId: "intakeProteinEaten",
      targetElId: "intakeProteinTarget",
      fillElId: "ui2ProRingFill",
      wrapElId: "ui2ProRingWrap",
      valElId: "ui2ProRemaining",
      ratioElId: "ui2ProRatio",
      labelElId: "ui2ProLabel",
      circ: MACRO_CIRC,
      unitSuffix: "g",
      baseName: "Protein",
    });

    updateSingleRing({
      eatenElId: "intakeCarbsEaten",
      targetElId: "intakeCarbsTarget",
      fillElId: "ui2CarbRingFill",
      wrapElId: "ui2CarbRingWrap",
      valElId: "ui2CarbRemaining",
      ratioElId: "ui2CarbRatio",
      labelElId: "ui2CarbLabel",
      circ: MACRO_CIRC,
      unitSuffix: "g",
      baseName: "Carbs",
    });

    updateSingleRing({
      eatenElId: "intakeFatEaten",
      targetElId: "intakeFatTarget",
      fillElId: "ui2FatRingFill",
      wrapElId: "ui2FatRingWrap",
      valElId: "ui2FatRemaining",
      ratioElId: "ui2FatRatio",
      labelElId: "ui2FatLabel",
      circ: MACRO_CIRC,
      unitSuffix: "g",
      baseName: "Fats",
    });
  }

  function observeIntakeDom() {
    const ids = [
      "intakeCalEaten",
      "intakeCalTarget",
      "intakeProteinEaten",
      "intakeProteinTarget",
      "intakeCarbsEaten",
      "intakeCarbsTarget",
      "intakeFatEaten",
      "intakeFatTarget",
    ];
    let rafId = 0;
    const scheduleSync = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        syncUi2CaloriesRings();
      });
    };

    const observer = new MutationObserver(scheduleSync);
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        observer.observe(el, { childList: true, characterData: true, subtree: true });
      }
    });
  }

  function syncThemeColorMeta() {
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (!themeMeta) return;
    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    themeMeta.setAttribute("content", isLight ? "#f6f7fb" : "#000000");
  }

  function applyUiMode(useUi1, { updateUrl = true } = {}) {
    const html = document.documentElement;
    if (useUi1) {
      delete html.dataset.ui;
    } else {
      html.dataset.ui = "v2";
    }

    const toggle = document.getElementById("settingsUi2Toggle");
    if (toggle) toggle.checked = useUi1;

    const badge = document.getElementById("settingsUi2Badge");
    if (badge) badge.textContent = useUi1 ? "ACTIVE" : "LEGACY";

    syncThemeColorMeta();

    if (updateUrl) {
      if (window.location.pathname === "/settings") {
        window.history.replaceState({ ...history.state, ui: useUi1 ? "v1" : "v2" }, "", "/settings");
      } else if (useUi1 && !isUi1Url()) {
        window.history.pushState({ ui: "v1" }, "", UI1_PATH);
      } else if (!useUi1 && isUi1Url()) {
        window.history.pushState({ ui: "v2" }, "", "/");
      }
    }

    if (!useUi1) {
      syncUi2CaloriesRings();
    }

    // Trigger resize so bottom tab sliding pill & charts re-measure cleanly
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event("resize"));
    });
  }

  const GRADIENT_STORAGE_KEY = "plift_gradient_theme";
  const CUSTOM_GRAD_KEY = "plift_custom_gradient";
  const DEFAULT_CUSTOM_GRAD = {
    c1: "#8b5cf6",
    c2: "#7c3aed",
    base: "#07050d",
  };
  const CUSTOM_GRAD_VARS = [
    "--grad-base",
    "--grad-rgb",
    "--grad-2-rgb",
    "--grad-light-rgb",
    "--grad-hex",
    "--grad-hex-2",
    "--grad-hex-soft",
    "--grad-hex-text",
    "--grad-card-end",
    "--grad-logo-filter",
  ];
  const GRADIENT_THEMES = [
    { id: "none", name: "None", swatch: "linear-gradient(135deg, #18181b, #09090b)" },
    { id: "purple", name: "Purple", swatch: "linear-gradient(135deg, #8b5cf6, #6d28d9)" },
    { id: "cyan", name: "Cyan", swatch: "linear-gradient(135deg, #22d3ee, #0891b2)" },
    { id: "emerald", name: "Emerald", swatch: "linear-gradient(135deg, #34d399, #059669)" },
    { id: "blue", name: "Blue", swatch: "linear-gradient(135deg, #60a5fa, #2563eb)" },
    { id: "rose", name: "Rose", swatch: "linear-gradient(135deg, #fb7185, #e11d48)" },
    { id: "amber", name: "Amber", swatch: "linear-gradient(135deg, #fbbf24, #d97706)" },
    { id: "sunset", name: "Sunset", swatch: "linear-gradient(135deg, #f472b6, #f97316)" },
  ];

  function hexToRgbObj(hex) {
    const clean = String(hex || "").replace("#", "");
    if (clean.length !== 6) return { r: 139, g: 92, b: 246 };
    return {
      r: parseInt(clean.slice(0, 2), 16) || 0,
      g: parseInt(clean.slice(2, 4), 16) || 0,
      b: parseInt(clean.slice(4, 6), 16) || 0,
    };
  }

  function mixRgb(rgb, target, amount) {
    return {
      r: Math.round(rgb.r + (target.r - rgb.r) * amount),
      g: Math.round(rgb.g + (target.g - rgb.g) * amount),
      b: Math.round(rgb.b + (target.b - rgb.b) * amount),
    };
  }

  function rgbToHue(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const d = max - min;
    if (d === 0) return 0;
    let h = 0;
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return Math.round(h * 60 + (h < 0 ? 360 : 0));
  }

  function clearCustomGradientVars() {
    const style = document.documentElement.style;
    CUSTOM_GRAD_VARS.forEach((v) => style.removeProperty(v));
  }

  function applyCustomGradient(cfg) {
    const c1 = hexToRgbObj(cfg.c1);
    const c2 = hexToRgbObj(cfg.c2);
    const base = hexToRgbObj(cfg.base);
    const light = mixRgb(c1, { r: 255, g: 255, b: 255 }, 0.34);
    const textLight = mixRgb(c1, { r: 255, g: 255, b: 255 }, 0.58);
    const cardEnd = mixRgb(base, c1, 0.08);
    const hueShift = rgbToHue(c1.r, c1.g, c1.b) - 258; // Purple base hue ~258deg

    const style = document.documentElement.style;
    document.documentElement.dataset.gradient = "custom";
    style.setProperty("--grad-base", cfg.base);
    style.setProperty("--grad-rgb", `${c1.r}, ${c1.g}, ${c1.b}`);
    style.setProperty("--grad-2-rgb", `${c2.r}, ${c2.g}, ${c2.b}`);
    style.setProperty("--grad-light-rgb", `${light.r}, ${light.g}, ${light.b}`);
    style.setProperty("--grad-hex", cfg.c1);
    style.setProperty("--grad-hex-2", cfg.c2);
    style.setProperty("--grad-hex-soft", `rgb(${light.r}, ${light.g}, ${light.b})`);
    style.setProperty("--grad-hex-text", `rgb(${textLight.r}, ${textLight.g}, ${textLight.b})`);
    style.setProperty("--grad-card-end", `${cardEnd.r}, ${cardEnd.g}, ${cardEnd.b}`);
    style.setProperty("--grad-logo-filter", `hue-rotate(${hueShift}deg) saturate(1.1)`);

    try {
      localStorage.setItem(GRADIENT_STORAGE_KEY, "custom");
      localStorage.setItem(CUSTOM_GRAD_KEY, JSON.stringify(cfg));
    } catch {}

    const grid = document.getElementById("ui2GradientGrid");
    if (grid) {
      grid.querySelectorAll(".ui2-gradient-btn").forEach((btn) => {
        btn.classList.remove("is-active");
        btn.setAttribute("aria-checked", "false");
      });
    }
    syncThemeColorMeta();
  }

  function applyGradientTheme(themeId) {
    clearCustomGradientVars();
    const valid = GRADIENT_THEMES.some((t) => t.id === themeId) ? themeId : "purple";
    document.documentElement.dataset.gradient = valid;
    try {
      localStorage.setItem(GRADIENT_STORAGE_KEY, valid);
    } catch {}

    const grid = document.getElementById("ui2GradientGrid");
    if (grid) {
      grid.querySelectorAll(".ui2-gradient-btn").forEach((btn) => {
        const isAct = btn.dataset.gradientId === valid;
        btn.classList.toggle("is-active", isAct);
        btn.setAttribute("aria-checked", String(isAct));
      });
    }
    syncThemeColorMeta();
  }

  function buildGradientPicker() {
    const grid = document.getElementById("ui2GradientGrid");
    if (!grid || grid.dataset.built === "1") return;
    grid.dataset.built = "1";

    let saved = "purple";
    let customSaved = { ...DEFAULT_CUSTOM_GRAD };
    try {
      saved = localStorage.getItem(GRADIENT_STORAGE_KEY) || "purple";
      const rawCustom = JSON.parse(localStorage.getItem(CUSTOM_GRAD_KEY) || "null");
      if (rawCustom && typeof rawCustom === "object") {
        customSaved = {
          c1: typeof rawCustom.c1 === "string" ? rawCustom.c1 : DEFAULT_CUSTOM_GRAD.c1,
          c2: typeof rawCustom.c2 === "string" ? rawCustom.c2 : DEFAULT_CUSTOM_GRAD.c2,
          base: typeof rawCustom.base === "string" ? rawCustom.base : DEFAULT_CUSTOM_GRAD.base,
        };
      }
    } catch {}

    GRADIENT_THEMES.forEach((theme) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.setAttribute("role", "radio");
      btn.className = "ui2-gradient-btn";
      btn.dataset.gradientId = theme.id;
      btn.setAttribute("aria-checked", String(theme.id === saved));

      const dot = document.createElement("span");
      dot.className = "ui2-gradient-swatch";
      dot.style.background = theme.swatch;

      const label = document.createElement("span");
      label.className = "ui2-gradient-label";
      label.textContent = theme.name;

      btn.append(dot, label);
      btn.addEventListener("click", () => applyGradientTheme(theme.id));
      grid.appendChild(btn);
    });

    const c1El = document.getElementById("ui2CustomGrad1");
    const c2El = document.getElementById("ui2CustomGrad2");
    const baseEl = document.getElementById("ui2CustomGradBase");
    const resetBtn = document.getElementById("ui2GradientResetBtn");

    if (c1El) c1El.value = customSaved.c1;
    if (c2El) c2El.value = customSaved.c2;
    if (baseEl) baseEl.value = customSaved.base;

    const onCustomInput = () => {
      applyCustomGradient({
        c1: c1El ? c1El.value : DEFAULT_CUSTOM_GRAD.c1,
        c2: c2El ? c2El.value : DEFAULT_CUSTOM_GRAD.c2,
        base: baseEl ? baseEl.value : DEFAULT_CUSTOM_GRAD.base,
      });
    };

    if (c1El) c1El.addEventListener("input", onCustomInput);
    if (c2El) c2El.addEventListener("input", onCustomInput);
    if (baseEl) baseEl.addEventListener("input", onCustomInput);
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        try {
          localStorage.removeItem(CUSTOM_GRAD_KEY);
        } catch {}
        if (c1El) c1El.value = DEFAULT_CUSTOM_GRAD.c1;
        if (c2El) c2El.value = DEFAULT_CUSTOM_GRAD.c2;
        if (baseEl) baseEl.value = DEFAULT_CUSTOM_GRAD.base;
        applyGradientTheme("purple");
      });
    }

    if (saved === "custom") {
      applyCustomGradient(customSaved);
    } else {
      applyGradientTheme(saved);
    }
  }

  const CHART_COLORS_KEY = "plift_chart_colors";
  const DEFAULT_CHART_COLORS = {
    actual: "#a78bfa",
    projected: "#34d399",
    goal: "#fbbf24",
    radarLine: "",
    radarArea: "",
  };

  function applyChartColors(colors) {
    const html = document.documentElement;
    if (colors.actual) html.style.setProperty("--chart-actual", colors.actual);
    else html.style.removeProperty("--chart-actual");
    if (colors.projected) html.style.setProperty("--chart-projected", colors.projected);
    else html.style.removeProperty("--chart-projected");
    if (colors.goal) html.style.setProperty("--chart-goal", colors.goal);
    else html.style.removeProperty("--chart-goal");
    if (colors.radarLine) html.style.setProperty("--radar-line", colors.radarLine);
    else html.style.removeProperty("--radar-line");
    if (colors.radarArea) html.style.setProperty("--radar-area", colors.radarArea);
    else html.style.removeProperty("--radar-area");

    const actualEl = document.getElementById("ui2ChartActualColor");
    const projEl = document.getElementById("ui2ChartProjectedColor");
    const goalEl = document.getElementById("ui2ChartGoalColor");
    const rLineEl = document.getElementById("ui2RadarLineColor");
    const rAreaEl = document.getElementById("ui2RadarAreaColor");
    if (actualEl) actualEl.value = colors.actual || DEFAULT_CHART_COLORS.actual;
    if (projEl) projEl.value = colors.projected || DEFAULT_CHART_COLORS.projected;
    if (goalEl) goalEl.value = colors.goal || DEFAULT_CHART_COLORS.goal;
    if (rLineEl) rLineEl.value = colors.radarLine || "#a78bfa";
    if (rAreaEl) rAreaEl.value = colors.radarArea || "#8b5cf6";
  }

  function initChartColorPickers() {
    const actualEl = document.getElementById("ui2ChartActualColor");
    const projEl = document.getElementById("ui2ChartProjectedColor");
    const goalEl = document.getElementById("ui2ChartGoalColor");
    const rLineEl = document.getElementById("ui2RadarLineColor");
    const rAreaEl = document.getElementById("ui2RadarAreaColor");
    const resetBtn = document.getElementById("ui2ChartColorsResetBtn");

    let saved = { ...DEFAULT_CHART_COLORS };
    try {
      const raw = JSON.parse(localStorage.getItem(CHART_COLORS_KEY) || "null");
      if (raw && typeof raw === "object") {
        saved = {
          actual: typeof raw.actual === "string" ? raw.actual : DEFAULT_CHART_COLORS.actual,
          projected: typeof raw.projected === "string" ? raw.projected : DEFAULT_CHART_COLORS.projected,
          goal: typeof raw.goal === "string" ? raw.goal : DEFAULT_CHART_COLORS.goal,
          radarLine: typeof raw.radarLine === "string" ? raw.radarLine : "",
          radarArea: typeof raw.radarArea === "string" ? raw.radarArea : "",
        };
      }
    } catch {}

    applyChartColors(saved);

    const persistAndApply = () => {
      const next = {
        actual: actualEl ? actualEl.value : DEFAULT_CHART_COLORS.actual,
        projected: projEl ? projEl.value : DEFAULT_CHART_COLORS.projected,
        goal: goalEl ? goalEl.value : DEFAULT_CHART_COLORS.goal,
        radarLine: rLineEl ? rLineEl.value : "",
        radarArea: rAreaEl ? rAreaEl.value : "",
      };
      try {
        localStorage.setItem(CHART_COLORS_KEY, JSON.stringify(next));
      } catch {}
      applyChartColors(next);
    };

    if (actualEl) actualEl.addEventListener("input", persistAndApply);
    if (projEl) projEl.addEventListener("input", persistAndApply);
    if (goalEl) goalEl.addEventListener("input", persistAndApply);
    if (rLineEl) rLineEl.addEventListener("input", persistAndApply);
    if (rAreaEl) rAreaEl.addEventListener("input", persistAndApply);
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        try {
          localStorage.removeItem(CHART_COLORS_KEY);
        } catch {}
        applyChartColors({ ...DEFAULT_CHART_COLORS });
      });
    }
  }

  function initSettingsTabs() {
    const bar = document.getElementById("settingsTabsBar");
    const body = document.getElementById("settingsDialogBody");
    if (!bar || !body || bar.dataset.bound === "1") return;
    bar.dataset.bound = "1";

    const buttons = Array.from(bar.querySelectorAll(".settings-tab-btn"));
    const activate = (tab) => {
      body.dataset.activeStab = tab;
      buttons.forEach((btn) => {
        const isAct = btn.dataset.stabBtn === tab;
        btn.classList.toggle("is-active", isAct);
        btn.setAttribute("aria-selected", String(isAct));
      });
      body.scrollTop = 0;
    };

    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        activate(btn.dataset.stabBtn || "general");
      });
    });

    activate("general");
  }

  function initGradientHoldButtons() {
    if (document.body.dataset.holdInit === "1") return;
    document.body.dataset.holdInit = "1";

    const HOLD_MS = 500;
    const HOLD_BUTTON_IDS = new Set([
      "settingsLogoutBtn",
      "restoreBackupBtn",
      "settingsRestartTutorialBtn",
      "aiSettingsClearKeyBtn",
      "aiSettingsClearChatBtn",
      "aiSettingsResetCooldownsBtn",
      "ui2GradientResetBtn",
      "ui2ChartColorsResetBtn",
      "ui2StatusColorsResetBtn",
      "newCycleBtn",
    ]);
    let activeBtn = null;
    let holdTimer = null;
    let allowNextClickBtn = null;

    const isEligible = (btn) => {
      if (!btn || btn.disabled) return false;
      if (btn.closest("#welcomeLanding")) return false;
      if (btn.classList.contains("hold-delete-btn")) return false;
      if (btn.id && HOLD_BUTTON_IDS.has(btn.id)) return true;
      return false;
    };

    const clearHold = () => {
      if (holdTimer) {
        clearTimeout(holdTimer);
        holdTimer = null;
      }
      if (activeBtn) {
        activeBtn.classList.remove("is-holding");
        activeBtn = null;
      }
    };

    document.addEventListener("pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      const btn = e.target && e.target.closest ? e.target.closest("button") : null;
      if (!isEligible(btn)) return;

      clearHold();
      activeBtn = btn;
      btn.classList.add("ui2-hold-btn");
      btn.style.setProperty("--hold-ms", `${HOLD_MS}ms`);
      btn.classList.add("is-holding");

      holdTimer = setTimeout(() => {
        const target = activeBtn;
        clearHold();
        if (target && !target.disabled) {
          if (typeof navigator.vibrate === "function") {
            try { navigator.vibrate(20); } catch {}
          }
          allowNextClickBtn = target;
          target.click();
          setTimeout(() => {
            if (allowNextClickBtn === target) allowNextClickBtn = null;
          }, 50);
        }
      }, HOLD_MS);
    }, true);

    document.addEventListener("pointerup", clearHold, true);
    document.addEventListener("pointercancel", clearHold, true);
    document.addEventListener("pointermove", (e) => {
      if (!activeBtn) return;
      const r = activeBtn.getBoundingClientRect();
      if (e.clientX < r.left - 8 || e.clientX > r.right + 8 || e.clientY < r.top - 8 || e.clientY > r.bottom + 8) {
        clearHold();
      }
    }, true);

    document.addEventListener("click", (e) => {
      const btn = e.target && e.target.closest ? e.target.closest("button") : null;
      if (!isEligible(btn)) return;
      if (allowNextClickBtn === btn) {
        allowNextClickBtn = null;
        return;
      }
      // Allow keyboard activation (detail === 0)
      if (e.detail === 0) return;
      e.preventDefault();
      e.stopPropagation();
    }, true);
  }

  const STATUS_COLORS_KEY = "plift_status_colors";
  const DEFAULT_STATUS_COLORS = {
    completed: "#34d399",
    skipped: "#f87171",
  };

  function applyStatusColors(colors) {
    const html = document.documentElement;
    if (colors.completed) html.style.setProperty("--ex-completed-color", colors.completed);
    else html.style.removeProperty("--ex-completed-color");
    if (colors.skipped) html.style.setProperty("--ex-skipped-color", colors.skipped);
    else html.style.removeProperty("--ex-skipped-color");

    const doneEl = document.getElementById("ui2ExCompletedColor");
    const skipEl = document.getElementById("ui2ExSkippedColor");
    if (doneEl) doneEl.value = colors.completed || DEFAULT_STATUS_COLORS.completed;
    if (skipEl) skipEl.value = colors.skipped || DEFAULT_STATUS_COLORS.skipped;
  }

  function initStatusColorPickers() {
    const doneEl = document.getElementById("ui2ExCompletedColor");
    const skipEl = document.getElementById("ui2ExSkippedColor");
    const resetBtn = document.getElementById("ui2StatusColorsResetBtn");

    let saved = { ...DEFAULT_STATUS_COLORS };
    try {
      const raw = JSON.parse(localStorage.getItem(STATUS_COLORS_KEY) || "null");
      if (raw && typeof raw === "object") {
        saved = {
          completed: typeof raw.completed === "string" ? raw.completed : DEFAULT_STATUS_COLORS.completed,
          skipped: typeof raw.skipped === "string" ? raw.skipped : DEFAULT_STATUS_COLORS.skipped,
        };
      }
    } catch {}

    applyStatusColors(saved);

    const persistAndApply = () => {
      const next = {
        completed: doneEl ? doneEl.value : DEFAULT_STATUS_COLORS.completed,
        skipped: skipEl ? skipEl.value : DEFAULT_STATUS_COLORS.skipped,
      };
      try {
        localStorage.setItem(STATUS_COLORS_KEY, JSON.stringify(next));
      } catch {}
      applyStatusColors(next);
    };

    if (doneEl) doneEl.addEventListener("input", persistAndApply);
    if (skipEl) skipEl.addEventListener("input", persistAndApply);
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        try {
          localStorage.removeItem(STATUS_COLORS_KEY);
        } catch {}
        applyStatusColors({ ...DEFAULT_STATUS_COLORS });
      });
    }
  }

  function initIosZoomGuard() {
    if (document.documentElement.dataset.iosZoomGuard === "1") return;
    document.documentElement.dataset.iosZoomGuard = "1";

    // Block iOS Safari pinch-to-zoom gestures (except inside the interactive 3D exercise canvas)
    ["gesturestart", "gesturechange", "gestureend"].forEach((evt) => {
      document.addEventListener(
        evt,
        (e) => {
          if (e.target && e.target.closest && e.target.closest(".ex3d-canvas")) return;
          e.preventDefault();
        },
        { passive: false }
      );
    });

    // Block multi-touch pinch zoom on touch screens (allow inside 3D exercise viewport for OrbitControls zoom)
    document.addEventListener(
      "touchmove",
      (e) => {
        if (e.touches && e.touches.length > 1) {
          if (e.target && e.target.closest && e.target.closest(".ex3d-canvas")) return;
          e.preventDefault();
        }
      },
      { passive: false }
    );

    // Block rapid double-tap zoom while keeping normal taps responsive
    let lastTouchEnd = 0;
    document.addEventListener(
      "touchend",
      (e) => {
        const now = Date.now();
        if (now - lastTouchEnd <= 280) {
          const target = e.target;
          const isFormControl = target && target.closest && target.closest("input, textarea, select, button, a, label");
          if (!isFormControl) {
            e.preventDefault();
          }
        }
        lastTouchEnd = now;
      },
      { passive: false }
    );
  }

  function initAnatomyStyleToggle() {
    const toggle = document.getElementById("settingsAnatomyStyleToggle");
    if (!toggle || toggle.dataset.bound === "1") return;
    toggle.dataset.bound = "1";

    let isDetailed = true;
    try {
      isDetailed = localStorage.getItem("plift_anatomy_style") !== "classic";
    } catch {}
    toggle.checked = isDetailed;

    toggle.addEventListener("change", () => {
      const next = toggle.checked ? "detailed" : "classic";
      try {
        localStorage.setItem("plift_anatomy_style", next);
      } catch {}
      window.dispatchEvent(new CustomEvent("plift:anatomy-style-change", { detail: { style: next } }));
    });
  }

  function initUi2() {
    buildUi2CaloriesHero();
    buildGradientPicker();
    initChartColorPickers();
    initStatusColorPickers();
    initAnatomyStyleToggle();
    initSettingsTabs();
    initGradientHoldButtons();
    initIosZoomGuard();
    observeIntakeDom();

    const toggle = document.getElementById("settingsUi2Toggle");
    if (toggle) {
      toggle.addEventListener("change", () => {
        applyUiMode(toggle.checked, { updateUrl: true });
      });
    }

    window.addEventListener("popstate", () => {
      applyUiMode(isUi1Url(), { updateUrl: false });
    });

    // Keep meta theme-color synced whenever dark/light theme toggles
    const themeObs = new MutationObserver(syncThemeColorMeta);
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    // UI 2.0 is the base default UI; only switch to Classic UI (1.0) on /ui1
    applyUiMode(isUi1Url(), { updateUrl: false });
    syncUi2CaloriesRings();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initUi2, { once: true });
  } else {
    initUi2();
  }
})();
