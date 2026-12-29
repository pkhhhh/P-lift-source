/**
 * P-lift 3D Exercise Catalog & Interactive Player Integration
 * Integrates TalktoFit 3D Exercises (682 exercises, 22 muscle groups).
 *
 * 3D Engine & Dataset Attribution:
 * TalktoFit 3D Exercises — MIT License, Copyright (c) 2026 Mustafa Cihat Aykaş
 * https://github.com/cihataykas/talktofit-3d-exercises
 */

export const TALKTOFIT_MUSCLE_GROUPS = [
  "Chest",
  "Lats",
  "Upper Back",
  "Lower Back",
  "Traps",
  "Front Delts",
  "Side Delts",
  "Rear Delts",
  "Biceps",
  "Triceps",
  "Forearms",
  "Quads",
  "Hamstrings",
  "Glutes",
  "Adductors",
  "Abductors",
  "Hip Flexors",
  "Calves",
  "Tibialis",
  "Core",
  "Obliques",
  "Neck",
];

export const EQUIPMENT_FILTERS = [
  "All",
  "Barbell",
  "Dumbbell",
  "Cable",
  "Machine",
  "Bodyweight",
  "Kettlebell",
  "Band",
  "Smith Machine",
  "TRX / Straps",
  "Other",
];

const CURATED_ALIASES = {
  "bench press": "barbell-bench-press",
  "incline barbell press": "barbell-incline-bench-press",
  "incline dumbbell press": "dumbbell-incline-bench-press",
  "decline bench press": "barbell-decline-bench-press",
  "dumbbell flyes": "dumbbell-chest-fly",
  "dumbbell fly": "dumbbell-chest-fly",
  "cable crossover": "cable-pec-fly",
  "pec deck machine": "machine-pec-fly",
  "pec deck fly": "machine-pec-fly",
  "chest dips": "parallel-bar-dips",
  "dips": "parallel-bar-dips",
  "push ups": "push-up",
  "pushups": "push-up",
  "barbell row": "barbell-bent-over-row",
  "lat pulldown": "lat-pulldown",
  "pull ups": "pull-ups",
  "pullups": "pull-ups",
  "seated cable row": "machine-seated-cable-row",
  "single arm dumbbell row": "dumbbell-single-arm-row",
  "t bar row": "chest-supported-t-bar-row",
  "chest supported row": "chest-supported-dumbbell-row",
  "face pulls": "cable-rope-face-pulls",
  "face pull": "cable-rope-face-pulls",
  "straight arm pulldown": "straight-arm-lat-pulldown",
  "deadlift": "barbell-deadlift",
  "overhead press": "barbell-overhead-press",
  "lateral raises": "dumbbell-lateral-raise",
  "lateral raise": "dumbbell-lateral-raise",
  "rear delt fly": "dumbbell-rear-delt-fly",
  "rear delt flyes": "dumbbell-rear-delt-fly",
  "arnold press": "arnold-press",
  "barbell curl": "barbell-curl",
  "incline dumbbell curl": "dumbbell-incline-curl",
  "hammer curl": "dumbbell-hammer-curl",
  "hammer curls": "dumbbell-hammer-curl",
  "rope pushdown": "cable-rope-pushdown",
  "tricep pushdown": "cable-rope-pushdown",
  "skull crushers": "ez-bar-skullcrusher",
  "skullcrusher": "ez-bar-skullcrusher",
  "cable crunch": "kneeling-cable-crunch",
  "barbell squat": "barbell-squat",
  "squat": "barbell-squat",
  "romanian deadlift": "barbell-romanian-deadlift",
  "rdl": "barbell-romanian-deadlift",
  "leg press": "machine-leg-press",
  "seated leg curl": "seated-leg-curl",
  "lying leg curl": "lying-leg-curl",
  "leg extension": "machine-leg-extension",
  "standing calf raise": "standing-calf-raise-machine",
  "seated calf raise": "machine-seated-calf-raise",
};

const SEX_STORAGE_KEY = "plift_3d_sex";
const SPEED_OPTIONS = [0.5, 1, 1.5];

let catalogPromise = null;
let catalogItems = [];
let catalogById = new Map();
let catalogByNormName = new Map();
let playerModulePromise = null;
let activePlayer = null;
let activeMountSeq = 0;

export function normalizeExKey(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[-_/]+/g, " ")
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ");
}

export function inferEquipment(name, setName = "") {
  const n = normalizeExKey(name);
  if (/\bsmith\b/.test(n)) return "Smith Machine";
  if (/\btrx\b|\bring\b|\brings\b|\bsuspension\b|\bstrap/.test(n) || setName === "p_straps") return "TRX / Straps";
  if (/\bkettlebell\b|\bkb\b/.test(n)) return "Kettlebell";
  if (/\bband\b|\bbanded\b|\bresistance band\b/.test(n)) return "Band";
  if (/\bcable\b|\bpulldown\b|\bpushdown\b|\bcrossover\b|\bface pull/.test(n)) return "Cable";
  if (/\bdumbbell\b|\bdb\b|\barnold\b/.test(n)) return "Dumbbell";
  if (/\bbarbell\b|\bez bar\b|\btrap bar\b|\blandmine\b|\bsnatch\b|\bclean\b|\bzercher\b|\bjefferson\b|\byates\b|\bpendlay\b/.test(n)) {
    return "Barbell";
  }
  if (
    /\bmachine\b|\bpec deck\b|\bpec fly\b|\bleg press\b|\bleg extension\b|\bleg curl\b|\bhack squat\b|\bsled\b|\bassisted\b|\btreadmill\b|\belliptical\b|\bbike\b|\browing\b|\bstair\b|\barc trainer\b|\bski erg\b/.test(
      n
    )
  ) {
    return "Machine";
  }
  if (
    /\bbodyweight\b|\bpush up\b|\bpull up\b|\bchin up\b|\bplank\b|\bcrunch\b|\bsit up\b|\bdip\b|\bburpee\b|\bstretch\b|\blunge\b|\bsquat\b|\bbridge\b|\bmountain climber\b|\bswim\b|\bwalk\b|\brun\b|\bsprint\b|\bjump\b|\bhang\b|\bhanging\b|\bpistol\b|\bnordic\b|\bwall\b/.test(
      n
    )
  ) {
    return "Bodyweight";
  }
  if (setName === "q_mobility" || setName === "m_core") return "Bodyweight";
  return "Other";
}

function buildCueFromExercise(ex) {
  const muscles = Array.isArray(ex.muscles) ? ex.muscles : [];
  const primary = muscles.filter((m) => m.share >= 0.7).map((m) => m.name);
  const secondary = muscles.filter((m) => m.share < 0.7).map((m) => m.name);
  const parts = [];
  if (primary.length > 0) parts.push(`Targets ${primary.join(", ")}`);
  if (secondary.length > 0) parts.push(`Assists ${secondary.slice(0, 2).join(", ")}`);
  const mistakes = Array.isArray(ex.mistakes) ? ex.mistakes : [];
  if (mistakes.length > 0) {
    parts.push(`Watch out for: ${mistakes[0].label.toLowerCase()}`);
  }
  return parts.length > 0 ? parts.join(" · ") + "." : "Controlled range of motion with proper form.";
}

const DATA_BASE_URL = new URL("/data", import.meta.url).href.replace(/\/$/, "");

export function getTalktoFitCatalogSync() {
  return catalogItems;
}

export async function loadTalktoFitCatalog() {
  if (catalogItems.length > 0) return catalogItems;
  if (!catalogPromise) {
    catalogPromise = fetch(`${DATA_BASE_URL}/catalog.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((raw) => {
        if (!Array.isArray(raw)) return [];
        const items = raw.map((entry) => {
          const muscles = Array.isArray(entry.muscles) ? entry.muscles : [];
          const sortedMuscles = [...muscles].sort((a, b) => (b.share || 0) - (a.share || 0));
          const primaryList = sortedMuscles.filter((m) => (m.share || 0) >= 0.7).map((m) => m.name);
          const primaryGroups = primaryList.length > 0 ? primaryList : [sortedMuscles[0]?.name || "Core"];
          const secondary = sortedMuscles.filter((m) => !primaryGroups.includes(m.name)).map((m) => m.name);
          const equipment = inferEquipment(entry.name, entry.set);
          return {
            id: entry.id,
            name: entry.name,
            group: primaryGroups[0],
            primaryGroups,
            secondary,
            muscles, // Keep original clip order for ExercisePlayer opacity!
            mistakes: Array.isArray(entry.mistakes) ? entry.mistakes : [],
            frames: entry.frames || 120,
            fps: entry.fps || 30,
            set: entry.set || "",
            equipment,
            cue: buildCueFromExercise(entry),
            talktofitId: entry.id,
          };
        });

        catalogItems = items;
        catalogById = new Map();
        catalogByNormName = new Map();
        items.forEach((item) => {
          catalogById.set(item.id, item);
          const norm = normalizeExKey(item.name);
          if (norm && !catalogByNormName.has(norm)) catalogByNormName.set(norm, item);
        });
        return catalogItems;
      })
      .catch((err) => {
        catalogPromise = null;
        console.warn("[P-lift 3D] Failed to load TalktoFit catalog:", err);
        return [];
      });
  }
  return catalogPromise;
}

export function findTalktoFitExercise(nameOrId) {
  if (!nameOrId || catalogItems.length === 0) return null;
  if (typeof nameOrId === "object" && nameOrId.talktofitId) {
    return catalogById.get(nameOrId.talktofitId) || null;
  }
  const raw = String(nameOrId).trim();
  if (catalogById.has(raw)) return catalogById.get(raw);

  const norm = normalizeExKey(raw);
  if (!norm) return null;
  if (catalogByNormName.has(norm)) return catalogByNormName.get(norm);

  // Check curated aliases (handles common P-lift split names cleanly)
  const aliasId = CURATED_ALIASES[norm];
  if (aliasId && catalogById.has(aliasId)) return catalogById.get(aliasId);

  // Singularize trailing 's' fallback (e.g. "lateral raises" -> "lateral raise")
  const singular = norm.replace(/\b([a-z]{3,})s\b/g, "$1");
  if (catalogByNormName.has(singular)) return catalogByNormName.get(singular);
  if (CURATED_ALIASES[singular] && catalogById.has(CURATED_ALIASES[singular])) {
    return catalogById.get(CURATED_ALIASES[singular]);
  }

  // High-confidence token overlap fallback
  const tokens = singular.split(" ").filter((w) => w.length > 1);
  if (tokens.length === 0) return null;
  let best = null;
  let bestScore = 0;
  for (const item of catalogItems) {
    const cNorm = normalizeExKey(item.name).replace(/\b([a-z]{3,})s\b/g, "$1");
    const cTokens = cNorm.split(" ").filter((w) => w.length > 1);
    const hits = tokens.filter((t) => cTokens.includes(t)).length;
    if (hits === 0) continue;
    const recall = hits / tokens.length;
    const precision = hits / cTokens.length;
    const score = recall * 0.65 + precision * 0.35;
    if (recall >= 0.75 && score > bestScore && score >= 0.62) {
      bestScore = score;
      best = item;
    }
  }
  return best;
}

function getSavedSex() {
  try {
    const val = localStorage.getItem(SEX_STORAGE_KEY);
    return val === "female" ? "female" : "male";
  } catch {
    return "male";
  }
}

function saveSex(sex) {
  try {
    localStorage.setItem(SEX_STORAGE_KEY, sex);
  } catch {}
}

function getActiveThemeAccentHex() {
  try {
    const cs = getComputedStyle(document.documentElement);
    const c = (cs.getPropertyValue("--grad-hex-soft") || cs.getPropertyValue("--accent") || "").trim();
    return c || "#a78bfa";
  } catch {
    return "#a78bfa";
  }
}

async function loadPlayerModule() {
  if (!playerModulePromise) {
    playerModulePromise = import("/player/index.js").catch((err) => {
      playerModulePromise = null;
      throw err;
    });
  }
  return playerModulePromise;
}

export function disposeExercise3D() {
  activeMountSeq++;
  if (activePlayer) {
    try {
      activePlayer.dispose();
    } catch {}
    activePlayer = null;
  }
}

export async function mountExercise3D(container, exerciseName, fallbackCue = "") {
  if (!container) return;
  disposeExercise3D();
  const seq = activeMountSeq;

  container.hidden = false;
  container.innerHTML = `
    <div class="ex3d-card">
      <div class="ex3d-head">
        <div class="ex3d-title-wrap">
          <svg class="ex3d-cube-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
            <polyline points="3.27 6.96 12 12.01 20.73 6.96"/>
            <line x1="12" y1="22.08" x2="12" y2="12"/>
          </svg>
          <span class="ex3d-eyebrow">3D Movement Form</span>
        </div>
        <div class="ex3d-sex-toggle" role="radiogroup" aria-label="Body model">
          <button type="button" role="radio" class="ex3d-sex-btn" data-sex="female" aria-checked="false">
            <span class="ex3d-sex-glyph" aria-hidden="true">♀</span>
            <span>Female</span>
          </button>
          <button type="button" role="radio" class="ex3d-sex-btn" data-sex="male" aria-checked="true">
            <span class="ex3d-sex-glyph" aria-hidden="true">♂</span>
            <span>Male</span>
          </button>
        </div>
      </div>

      <div class="ex3d-stage">
        <canvas class="ex3d-canvas" aria-label="Interactive 3D exercise animation"></canvas>

        <div class="ex3d-overlay is-loading" data-role="loading">
          <span class="ex3d-spinner" aria-hidden="true"></span>
          <span>Loading 3D form…</span>
        </div>

        <div class="ex3d-overlay is-error" data-role="error" hidden>
          <span data-role="error-text">Unable to load 3D animation.</span>
          <button type="button" class="btn btn-ghost btn-xs" data-role="retry">Retry</button>
        </div>

        <div class="ex3d-hud-top-left">
          <button type="button" class="ex3d-pill-btn ex3d-drag-pill" data-role="reset-view" title="Drag 360° to rotate · Click to reset angle">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M16.466 7.5C15.643 4.237 13.952 2 12 2 9.239 2 7 6.477 7 12s2.239 10 5 10c.342 0 .677-.069 1-.2"/>
              <path d="m15.194 13.707 3.814 1.86-1.86 3.814"/>
              <path d="M19 15.57c-1.804.885-4.274 1.43-7 1.43-5.523 0-10-2.239-10-5s4.477-5 10-5c4.838 0 8.873 1.718 9.8 4"/>
            </svg>
            <span>360° Drag to Rotate</span>
          </button>
        </div>

        <div class="ex3d-hud-top-right">
          <span class="ex3d-pill-btn is-form-badge" data-role="form-badge">Correct Form</span>
        </div>

        <div class="ex3d-hud-bottom-left">
          <button type="button" class="ex3d-icon-pill is-circle" data-role="play-toggle" aria-label="Pause animation" title="Play / Pause">
            <svg data-icon="pause" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <rect x="6" y="4" width="4" height="16" rx="1.2"/>
              <rect x="14" y="4" width="4" height="16" rx="1.2"/>
            </svg>
            <svg data-icon="play" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" hidden>
              <polygon points="7 4 20 12 7 20 7 4"/>
            </svg>
          </button>
        </div>

        <div class="ex3d-hud-bottom-right">
          <button type="button" class="ex3d-pill-btn ex3d-speed-pill" data-role="speed-btn" title="Change playback speed">1.0x</button>
          <button type="button" class="ex3d-icon-pill is-circle" data-role="camera-btn" aria-label="Switch camera angle" title="Switch / reset camera angle">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/>
              <rect x="2" y="6" width="14" height="12" rx="2"/>
            </svg>
          </button>
        </div>
      </div>

      <div class="ex3d-muscles" data-role="muscles" hidden></div>

      <div class="ex3d-cue-box">
        <p class="ex3d-cue" data-role="cue"></p>
      </div>

    </div>
  `;

  const loadingEl = container.querySelector('[data-role="loading"]');
  const errorEl = container.querySelector('[data-role="error"]');
  const errorTextEl = container.querySelector('[data-role="error-text"]');
  const retryBtn = container.querySelector('[data-role="retry"]');
  const canvas = container.querySelector(".ex3d-canvas");
  const playBtn = container.querySelector('[data-role="play-toggle"]');
  const pauseIcon = playBtn.querySelector('[data-icon="pause"]');
  const playIcon = playBtn.querySelector('[data-icon="play"]');
  const resetViewBtn = container.querySelector('[data-role="reset-view"]');
  const cameraBtn = container.querySelector('[data-role="camera-btn"]');
  const speedBtn = container.querySelector('[data-role="speed-btn"]');
  const musclesWrap = container.querySelector('[data-role="muscles"]');
  const cueEl = container.querySelector('[data-role="cue"]');
  const sexButtons = Array.from(container.querySelectorAll(".ex3d-sex-btn"));

  const catalog = await loadTalktoFitCatalog();
  if (seq !== activeMountSeq) return;
  if (!catalog.length) {
    loadingEl.hidden = true;
    errorEl.hidden = false;
    errorTextEl.textContent = "Movement library unavailable. Reconnect and retry.";
    cueEl.textContent = fallbackCue;
    retryBtn.onclick = () => mountExercise3D(container, exerciseName, fallbackCue);
    return;
  }

  const match = findTalktoFitExercise(exerciseName);
  if (!match) {
    // Graceful fallback when a user-created custom exercise has no 3D clip
    loadingEl.hidden = true;
    errorEl.hidden = false;
    retryBtn.hidden = true;
    errorTextEl.textContent = "No 3D animation available for this custom exercise yet.";
    cueEl.textContent = fallbackCue ? `Form: ${fallbackCue}` : "Controlled range of motion with proper form.";
    return;
  }

  const cueText = fallbackCue || match.cue;
  cueEl.textContent = `Form: ${cueText}`;

  let currentSex = getSavedSex();
  let speedIdx = 1; // 1.0x
  let selectedMuscleIdx = 0;

  const syncSexUI = () => {
    sexButtons.forEach((btn) => {
      const isAct = btn.dataset.sex === currentSex;
      btn.classList.toggle("is-active", isAct);
      btn.setAttribute("aria-checked", String(isAct));
    });
  };

  const syncPlayUI = () => {
    const isPlaying = activePlayer ? activePlayer.playing : true;
    pauseIcon.toggleAttribute("hidden", !isPlaying);
    playIcon.toggleAttribute("hidden", isPlaying);
    playBtn.setAttribute("aria-label", isPlaying ? "Pause animation" : "Play animation");
  };

  const syncMuscleChips = () => {
    musclesWrap.querySelectorAll(".ex3d-muscle-chip").forEach((chip, i) => {
      chip.classList.toggle("is-active", selectedMuscleIdx === i + 1);
      chip.setAttribute("aria-pressed", String(selectedMuscleIdx === i + 1));
    });
  };

  if (match.muscles.length > 0) {
    musclesWrap.hidden = false;
    match.muscles.forEach((m, idx) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "ex3d-muscle-chip";
      chip.textContent = m.name;
      chip.setAttribute("aria-pressed", "false");
      chip.title = `Highlight ${m.name} (${Math.round((m.share || 0) * 100)}% activation)`;
      chip.addEventListener("click", () => {
        selectedMuscleIdx = selectedMuscleIdx === idx + 1 ? 0 : idx + 1;
        if (activePlayer) activePlayer.select(selectedMuscleIdx);
        syncMuscleChips();
      });
      musclesWrap.appendChild(chip);
    });
  }

  syncSexUI();

  let generation = 0;
  const loadClipForSex = async (sex) => {
    const attempt = ++generation;
    if (seq !== activeMountSeq) return;
    loadingEl.hidden = false;
    errorEl.hidden = true;
    retryBtn.hidden = false;
    try {
      const { ExercisePlayer } = await loadPlayerModule();
      if (seq !== activeMountSeq) return;

      if (!activePlayer) {
        activePlayer = new ExercisePlayer(canvas, {
          data: DATA_BASE_URL,
          accent: getActiveThemeAccentHex(),
          background: null,
          onMuscle(hit) {
            selectedMuscleIdx = hit === selectedMuscleIdx ? 0 : hit;
            if (activePlayer) activePlayer.select(selectedMuscleIdx);
            syncMuscleChips();
          },
        });
      } else {
        activePlayer.setColors(getActiveThemeAccentHex(), null);
      }

      activePlayer.speed = SPEED_OPTIONS[speedIdx];
      selectedMuscleIdx = 0;
      syncMuscleChips();

      const ok = await activePlayer.load(
        match.id,
        sex,
        match.muscles.map((m) => m.share)
      );
      if (seq !== activeMountSeq || !ok) return;

      // Always default strictly to Correct Form
      activePlayer.compare(null, false);
      activePlayer.play();
      loadingEl.hidden = true;
      syncPlayUI();
    } catch (err) {
      if (seq !== activeMountSeq || attempt !== generation) return;
      if (err && err.name === "AbortError") return;
      activePlayer?.pause();
      loadingEl.hidden = true;
      errorEl.hidden = false;
      errorTextEl.textContent = "Could not load 3D form animation. Check your connection and retry.";
    }
  };

  const selectSex = (nextSex) => {
    if (nextSex === currentSex) return;
    currentSex = nextSex;
    saveSex(currentSex);
    syncSexUI();
    loadClipForSex(currentSex);
  };

  sexButtons.forEach((btn, idx) => {
    btn.addEventListener("click", () => {
      selectSex(btn.dataset.sex === "female" ? "female" : "male");
    });
    btn.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        const nextBtn = sexButtons[(idx + 1) % sexButtons.length];
        nextBtn.focus();
        selectSex(nextBtn.dataset.sex === "female" ? "female" : "male");
      }
    });
  });

  playBtn.addEventListener("click", () => {
    if (!activePlayer) return;
    if (activePlayer.playing) activePlayer.pause();
    else activePlayer.play();
    syncPlayUI();
  });

  resetViewBtn.addEventListener("click", () => {
    if (activePlayer) activePlayer.resetView();
  });

  if (cameraBtn) {
    cameraBtn.addEventListener("click", () => {
      if (activePlayer) activePlayer.cycleCameraAngle();
    });
  }

  speedBtn.addEventListener("click", () => {
    speedIdx = (speedIdx + 1) % SPEED_OPTIONS.length;
    const spd = SPEED_OPTIONS[speedIdx];
    speedBtn.textContent = `${spd.toFixed(1)}x`;
    if (activePlayer) activePlayer.speed = spd;
  });

  retryBtn.addEventListener("click", () => {
    loadClipForSex(currentSex);
  });

  await loadClipForSex(currentSex);
}
