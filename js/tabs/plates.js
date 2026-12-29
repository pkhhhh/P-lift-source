import { state } from "/js/core/state.js";
import {
  ui, updateCustomPlate, savePlateChanges, applyPlateColor, plateCatalogFor, loadEnabledPlates, showBarbell,
} from "/js/core/workspace.js";

const PLATE_COUNTS_KEY = "plift_plates_counts_v1";

function loadPlateCounts(unit) {
  try {
    const raw = JSON.parse(window.localStorage.getItem(PLATE_COUNTS_KEY) || "{}");
    return raw && typeof raw[unit] === "object" && raw[unit] !== null ? raw[unit] : {};
  } catch {
    return {};
  }
}

function savePlateCount(unit, plateWeight, count) {
  try {
    const raw = JSON.parse(window.localStorage.getItem(PLATE_COUNTS_KEY) || "{}");
    if (!raw[unit] || typeof raw[unit] !== "object") raw[unit] = {};
    if (count === null || count === undefined) delete raw[unit][String(plateWeight)];
    else raw[unit][String(plateWeight)] = Math.max(0, Math.min(40, Math.round(Number(count))));
    window.localStorage.setItem(PLATE_COUNTS_KEY, JSON.stringify(raw));
  } catch {
    // ignore storage errors
  }
}

// Each stage uses only combinations from earlier sizes, so finite quantities
// cannot be reused. Keep the shortest stack for each reachable side weight.
function chooseStack(plates, counts, target, bar) {
  const limit = Math.floor((Math.round(target * 1000) - Math.round(bar * 1000)) / 2);
  if (limit <= 0) return [];
  const stacks = new Map([[0, []]]);
  let best = 0;
  for (const p of plates) {
    const weight = Math.round(p.w * 1000);
    const pairs = Math.floor((counts[p.w] ?? 24) / 2);
    for (const [sum, stack] of Array.from(stacks)) {
      const max = Math.min(pairs, 12 - stack.length, Math.floor((limit - sum) / weight));
      for (let n = 1; n <= max; n++) {
        const next = sum + n * weight;
        if (stacks.has(next) && stacks.get(next).length <= stack.length + n) continue;
        stacks.set(next, stack.concat(Array(n).fill(p)));
        best = Math.max(best, next);
      }
    }
    if (best === limit && stacks.get(best).length === 1) break;
  }
  return stacks.get(best);
}

const customForm = document.getElementById("customPlateForm");
const customInput = document.getElementById("customPlateWeight");
customInput.addEventListener("input", () => customInput.setCustomValidity(""));
customForm.addEventListener("submit", event => {
  event.preventDefault();
  const unit = state.unit === "lb" ? "lb" : "kg";
  const weight = Math.round(customInput.valueAsNumber * 1000) / 1000;
  if (!customInput.checkValidity()) return;
  if (plateCatalogFor(unit).some(p => p.w === weight)) {
    customInput.setCustomValidity("This weight is already in Available Plates.");
    customInput.reportValidity();
    return;
  }
  if (updateCustomPlate(unit, weight, { enabled: true, color: "#a78bfa", count: null })) {
    customInput.value = "";
  } else {
    customInput.setCustomValidity("Plate sync unavailable. Reconnect and try again.");
    customInput.reportValidity();
  }
});

  function renderPlateCalculator() {
    const panel = document.getElementById("platesPanel");
    if (!panel) return;
    const unit = state.unit === "lb" ? "lb" : "kg";
    const catalog = plateCatalogFor(unit);
    const enabled = loadEnabledPlates(unit, catalog);
    const counts = loadPlateCounts(unit);
    for (const plate of catalog) {
      if (!plate.custom) continue;
      if (plate.count == null) delete counts[plate.w];
      else counts[plate.w] = plate.count;
    }
    customInput.setCustomValidity("");
    document.getElementById("customPlateLabel").textContent = "Custom plate (" + unit + ")";

    const targetLabel = document.getElementById("platesTargetLabel");
    const targetInput = document.getElementById("platesTargetInput");
    const barPills = document.getElementById("platesBarPills");
    const customBarInput = document.getElementById("platesCustomBarInput");
    const stage = document.getElementById("platesVisualStage");
    const perSideText = document.getElementById("platesPerSideText");
    const totalText = document.getElementById("platesLoadedTotalText");
    const warnEl = document.getElementById("platesRemainderWarn");
    const invGrid = document.getElementById("platesInventoryGrid");
    const rimToggle = document.getElementById("platesRimNumbersToggle");

    if (rimToggle) {
      const showRim = window.localStorage.getItem("plift_plates_rim_numbers_v1") !== "0";
      rimToggle.classList.toggle("is-active", showRim);
      rimToggle.setAttribute("aria-pressed", String(showRim));
      rimToggle.textContent = showRim ? "Rim Numbers: On" : "Rim Numbers: Off";
      if (!rimToggle.dataset.bound) {
        rimToggle.dataset.bound = "1";
        rimToggle.addEventListener("click", () => {
          const cur = window.localStorage.getItem("plift_plates_rim_numbers_v1") !== "0";
          window.localStorage.setItem("plift_plates_rim_numbers_v1", cur ? "0" : "1");
          renderPlateCalculator();
        });
      }
    }

    if (targetLabel) targetLabel.textContent = `Target Weight (${unit})`;

    const barPresets = unit === "lb" ? [45, 35, 25] : [20, 15, 10];
    if (ui.platesUnit !== unit) {
      customInput.value = "";
      ui.platesUnit = unit;
      ui.platesBarMode = "default";
      ui.platesBarWeight = null;
      if (customBarInput) customBarInput.hidden = true;
    }
    if (ui.platesBarWeight === null) ui.platesBarWeight = barPresets[0];

    if (barPills) {
      barPills.innerHTML = "";
      barPresets.forEach((bw) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "plates-bar-btn" + (ui.platesBarMode !== "custom" && ui.platesBarWeight === bw ? " is-active" : "");
        b.textContent = `${bw} ${unit}`;
        b.addEventListener("click", () => {
          ui.platesBarMode = String(bw);
          ui.platesBarWeight = bw;
          if (customBarInput) customBarInput.hidden = true;
          renderPlateCalculator();
        });
        barPills.appendChild(b);
      });
      const cb = document.createElement("button");
      cb.type = "button";
      cb.className = "plates-bar-btn" + (ui.platesBarMode === "custom" ? " is-active" : "");
      cb.textContent = "Custom";
      cb.addEventListener("click", () => {
        ui.platesBarMode = "custom";
        if (customBarInput) {
          customBarInput.hidden = false;
          customBarInput.value = String(ui.platesBarWeight);
          customBarInput.focus();
        }
        renderPlateCalculator();
      });
      barPills.appendChild(cb);
    }

    if (invGrid) {
      invGrid.innerHTML = "";
      catalog.forEach((p) => {
        const chip = document.createElement("button");
        chip.type = "button";
        const savedQty = Object.prototype.hasOwnProperty.call(counts, String(p.w)) ? Number(counts[String(p.w)]) : null;
        const on = enabled.has(p.w) && savedQty !== 0;
        chip.className = "plate-inv-chip" + (on ? " is-enabled" : "");
        chip.setAttribute("aria-pressed", String(on));
        chip.textContent = `${p.w} ${unit}`;
        chip.addEventListener("click", () => {
          if (on) {
            enabled.delete(p.w);
            savePlateChanges(unit, { [p.w]: { enabled: false } });
          } else {
            enabled.add(p.w);
            if (!p.custom && savedQty === 0) savePlateCount(unit, p.w, null);
            savePlateChanges(unit, { [p.w]: p.custom && savedQty === 0 ? { enabled: true, count: null } : { enabled: true } });
          }
          renderPlateCalculator();
        });
        const row = document.createElement("div");
        row.className = "plate-option";

        // Per-plate total quantity stepper (∞ = unlimited, or 2, 4, 6... total plates = pairs)
        const qtyWrap = document.createElement("div");
        qtyWrap.className = "plate-qty-stepper";
        qtyWrap.title = "Total number of these plates available (pairs: 2 = 1/side, 4 = 2/side, ∞ = unlimited)";

        const decBtn = document.createElement("button");
        decBtn.type = "button";
        decBtn.className = "plate-qty-btn";
        decBtn.textContent = "−";
        decBtn.setAttribute("aria-label", `Decrease available ${p.w} ${unit} plates`);
        decBtn.addEventListener("click", () => {
          const next = savedQty === null ? 2 : Math.max(0, savedQty - 2);
          if (p.custom) {
            updateCustomPlate(unit, p.w, { count: next, enabled: next !== 0 });
            return;
          }
          savePlateCount(unit, p.w, next);
          if (next === 0) {
            enabled.delete(p.w);
            savePlateChanges(unit, { [p.w]: { enabled: false } });
          } else if (!enabled.has(p.w)) {
            enabled.add(p.w);
            savePlateChanges(unit, { [p.w]: { enabled: true } });
          }
          renderPlateCalculator();
        });

        const qtyVal = document.createElement("span");
        qtyVal.className = "plate-qty-val";
        qtyVal.textContent = !on ? "0" : savedQty === null ? "∞" : `${savedQty}×`;

        const incBtn = document.createElement("button");
        incBtn.type = "button";
        incBtn.className = "plate-qty-btn";
        incBtn.textContent = "+";
        incBtn.setAttribute("aria-label", `Increase available ${p.w} ${unit} plates`);
        incBtn.addEventListener("click", () => {
          let next;
          if (!on || savedQty === 0) next = 2;
          else if (savedQty === null) next = 2;
          else if (savedQty >= 12) next = null; // cycle back to unlimited ∞
          else next = savedQty + 2;
          if (p.custom) {
            updateCustomPlate(unit, p.w, { count: next, enabled: next !== 0 });
            return;
          }
          savePlateCount(unit, p.w, next);
          if (!enabled.has(p.w)) {
            enabled.add(p.w);
            savePlateChanges(unit, { [p.w]: { enabled: true } });
          }
          renderPlateCalculator();
        });

        qtyWrap.append(decBtn, qtyVal, incBtn);
        const picker = document.createElement("input");
        picker.type = "color";
        picker.className = "plate-color-picker";
        picker.value = p.color;
        picker.title = `Change color for ${p.w} ${unit} plates`;
        picker.setAttribute("aria-label", picker.title);
        const swatch = document.createElement("label");
        swatch.className = "plate-swatch";
        swatch.title = picker.title;
        swatch.style.setProperty("--plate-color", p.color);
        swatch.append(picker);
        if (picker.type !== "color") {
          swatch.classList.add("hex-entry");
          picker.maxLength = 7;
          picker.setAttribute("aria-label", picker.title + " (hex, e.g. #ff0000)");
        }
        const preview = () => {
          if (p.color === picker.value) return;
          applyPlateColor(p, picker.value);
          swatch.style.setProperty("--plate-color", p.color);
          // Keep the native picker mounted while its live preview changes.
          if (stage && perSidePlates.includes(p) && !previewFrame) {
            previewFrame = requestAnimationFrame(() => {
              previewFrame = 0;
              if (picker.isConnected && panel.getClientRects().length) {
                showBarbell(stage, perSidePlates, barW, unit);
              }
            });
          }
        };
        picker.addEventListener("input", preview);
        picker.addEventListener("change", () => {
          preview();
          picker.value = p.color;
          if (picker.isConnected) savePlateChanges(unit, { [p.w]: { color: p.color } });
        });
        row.append(chip, qtyWrap, swatch);
        if (p.custom) {
          row.classList.add("is-custom");
          const remove = document.createElement("button");
          remove.type = "button";
          remove.className = "plate-remove";
          remove.textContent = "×";
          remove.setAttribute("aria-label", `Remove custom ${p.w} ${unit} plate`);
          remove.onclick = () => updateCustomPlate(unit, p.w, null);
          row.appendChild(remove);
        }
        invGrid.appendChild(row);
      });
    }

    let previewFrame = 0;
    const target = Math.max(0, Number(targetInput?.value) || 0);
    const barW = Math.max(0, Number(ui.platesBarWeight) || 0);
    const activePlates = catalog.filter(p => enabled.has(p.w));
    const perSidePlates = chooseStack(activePlates, counts, target, barW);
    const loadedTotal = Math.round((barW + perSidePlates.reduce((s, p) => s + p.w * 2, 0)) * 1000) / 1000;

    if (stage) {
      showBarbell(stage, perSidePlates, barW, unit);
    }

    if (perSideText) {
      if (target <= barW) {
        perSideText.textContent = `Per side: Empty bar (${barW} ${unit})`;
      } else if (perSidePlates.length === 0) {
        perSideText.textContent = "Per side: No enabled plates fit";
      } else {
        const grouped = new Map();
        perSidePlates.forEach((p) => grouped.set(p.w, (grouped.get(p.w) || 0) + 1));
        perSideText.textContent =
          "Per side: " + [...grouped.entries()].map(([w, c]) => `${c}×${w}${unit}`).join(", ");
      }
    }
    if (totalText) totalText.textContent = `Total loaded: ${loadedTotal} ${unit}`;

    if (warnEl) {
      const diff = Math.round((target - loadedTotal) * 1000) / 1000;
      if (target < barW) {
        warnEl.hidden = false;
        warnEl.textContent = `Target (${target} ${unit}) is lighter than the barbell (${barW} ${unit}).`;
      } else if (diff > 0) {
        warnEl.hidden = false;
        warnEl.textContent = `Closest achievable weight is ${loadedTotal} ${unit} (short by ${diff} ${unit} with enabled plates).`;
      } else {
        warnEl.hidden = true;
      }
    }
  }

export { renderPlateCalculator };

export { renderPlateCalculator as render };
