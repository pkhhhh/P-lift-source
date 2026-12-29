import { ACCENT_PRESETS, PRESETS } from "/js/data/catalog.js";
import { toISODate } from "/js/core/utils.js";

  function makeId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return `d_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function buildSets(weightGoal, repGoals) {
    return repGoals.map((repGoal) => ({
      id: makeId(),
      weightGoal,
      repGoal,
    }));
  }

  function createStarterExercises(name) {
    const key = name.toLowerCase();
    if (key === "push") {
      return [
        { id: makeId(), name: "Bench Press", muscleGroup: "Chest", sets: buildSets(60, [8, 8, 6]) },
        { id: makeId(), name: "Incline Dumbbell Press", muscleGroup: "Chest", sets: buildSets(24, [10, 10, 8]) },
        { id: makeId(), name: "Cable Crossover", muscleGroup: "Chest", sets: buildSets(15, [12, 12, 12]) },
        { id: makeId(), name: "Overhead Press", muscleGroup: "Shoulders", sets: buildSets(40, [8, 8, 6]) },
        { id: makeId(), name: "Lateral Raises", muscleGroup: "Shoulders", sets: buildSets(10, [15, 12, 12]) },
        { id: makeId(), name: "Rope Pushdown", muscleGroup: "Triceps", sets: buildSets(22, [12, 12, 10]) },
      ];
    }
    if (key === "pull") {
      return [
        { id: makeId(), name: "Barbell Row", muscleGroup: "Back", sets: buildSets(60, [8, 8, 8]) },
        { id: makeId(), name: "Lat Pulldown", muscleGroup: "Back", sets: buildSets(50, [12, 10, 8]) },
        { id: makeId(), name: "Seated Cable Row", muscleGroup: "Back", sets: buildSets(50, [10, 10, 10]) },
        { id: makeId(), name: "Face Pulls", muscleGroup: "Shoulders", sets: buildSets(18, [15, 15, 12]) },
        { id: makeId(), name: "Barbell Curl", muscleGroup: "Biceps", sets: buildSets(30, [10, 10, 8]) },
        { id: makeId(), name: "Hammer Curl", muscleGroup: "Biceps", sets: buildSets(14, [12, 10, 10]) },
      ];
    }
    if (key === "legs") {
      return [
        { id: makeId(), name: "Back Squat", muscleGroup: "Quads", sets: buildSets(80, [8, 6, 6]) },
        { id: makeId(), name: "Leg Press", muscleGroup: "Quads", sets: buildSets(140, [12, 10, 10]) },
        { id: makeId(), name: "Romanian Deadlift", muscleGroup: "Hamstrings", sets: buildSets(70, [10, 8, 8]) },
        { id: makeId(), name: "Lying Leg Curl", muscleGroup: "Hamstrings", sets: buildSets(40, [12, 10, 10]) },
        { id: makeId(), name: "Hip Thrust", muscleGroup: "Glutes", sets: buildSets(90, [10, 10, 8]) },
        { id: makeId(), name: "Standing Calf Raise", muscleGroup: "Calves", sets: buildSets(60, [15, 15, 12]) },
      ];
    }
    if (key === "upper") {
      return [
        { id: makeId(), name: "Bench Press", muscleGroup: "Chest", sets: buildSets(60, [8, 8, 6]) },
        { id: makeId(), name: "Barbell Row", muscleGroup: "Back", sets: buildSets(60, [8, 8, 8]) },
        { id: makeId(), name: "Incline Dumbbell Press", muscleGroup: "Chest", sets: buildSets(24, [10, 10, 8]) },
        { id: makeId(), name: "Lat Pulldown", muscleGroup: "Back", sets: buildSets(50, [12, 10, 8]) },
        { id: makeId(), name: "Lateral Raises", muscleGroup: "Shoulders", sets: buildSets(10, [15, 12, 12]) },
        { id: makeId(), name: "Tricep Pushdown", muscleGroup: "Triceps", sets: buildSets(25, [12, 10, 10]) },
        { id: makeId(), name: "Hammer Curl", muscleGroup: "Biceps", sets: buildSets(14, [12, 10, 10]) },
      ];
    }
    if (key === "lower") {
      return [
        { id: makeId(), name: "Back Squat", muscleGroup: "Quads", sets: buildSets(80, [8, 6, 6]) },
        { id: makeId(), name: "Romanian Deadlift", muscleGroup: "Hamstrings", sets: buildSets(70, [10, 8, 8]) },
        { id: makeId(), name: "Bulgarian Split Squat", muscleGroup: "Quads", sets: buildSets(16, [10, 10, 8]) },
        { id: makeId(), name: "Seated Leg Curl", muscleGroup: "Hamstrings", sets: buildSets(42, [12, 10, 10]) },
        { id: makeId(), name: "Standing Calf Raise", muscleGroup: "Calves", sets: buildSets(60, [15, 15, 12]) },
        { id: makeId(), name: "Cable Crunch", muscleGroup: "Core", sets: buildSets(30, [15, 15, 12]) },
      ];
    }
    if (key === "full body a") {
      return [
        { id: makeId(), name: "Back Squat", muscleGroup: "Quads", sets: buildSets(80, [8, 6, 6]) },
        { id: makeId(), name: "Bench Press", muscleGroup: "Chest", sets: buildSets(60, [8, 8, 6]) },
        { id: makeId(), name: "Barbell Row", muscleGroup: "Back", sets: buildSets(60, [10, 8, 8]) },
        { id: makeId(), name: "Lateral Raises", muscleGroup: "Shoulders", sets: buildSets(10, [15, 12, 12]) },
        { id: makeId(), name: "Hanging Leg Raise", muscleGroup: "Core", sets: buildSets("", [12, 12, 10]) },
      ];
    }
    if (key === "full body b") {
      return [
        { id: makeId(), name: "Deadlift", muscleGroup: "Back", sets: buildSets(100, [5, 5, 5]) },
        { id: makeId(), name: "Overhead Press", muscleGroup: "Shoulders", sets: buildSets(40, [8, 8, 6]) },
        { id: makeId(), name: "Pull-ups", muscleGroup: "Back", sets: buildSets("", [8, 8, 6]) },
        { id: makeId(), name: "Leg Press", muscleGroup: "Quads", sets: buildSets(140, [12, 10, 10]) },
        { id: makeId(), name: "Incline Dumbbell Curl", muscleGroup: "Biceps", sets: buildSets(12, [12, 10, 10]) },
      ];
    }
    if (key === "full body c") {
      return [
        { id: makeId(), name: "Front Squat", muscleGroup: "Quads", sets: buildSets(60, [8, 8, 6]) },
        { id: makeId(), name: "Incline Dumbbell Press", muscleGroup: "Chest", sets: buildSets(24, [10, 10, 8]) },
        { id: makeId(), name: "Seated Cable Row", muscleGroup: "Back", sets: buildSets(50, [12, 10, 10]) },
        { id: makeId(), name: "Romanian Deadlift", muscleGroup: "Hamstrings", sets: buildSets(70, [10, 10, 8]) },
        { id: makeId(), name: "Rope Pushdown", muscleGroup: "Triceps", sets: buildSets(22, [12, 12, 10]) },
      ];
    }
    if (key === "chest") {
      return [
        { id: makeId(), name: "Bench Press", muscleGroup: "Chest", sets: buildSets(60, [8, 8, 6]) },
        { id: makeId(), name: "Incline Barbell Press", muscleGroup: "Chest", sets: buildSets(50, [10, 8, 8]) },
        { id: makeId(), name: "Dumbbell Flyes", muscleGroup: "Chest", sets: buildSets(14, [12, 12, 10]) },
        { id: makeId(), name: "Cable Crossover", muscleGroup: "Chest", sets: buildSets(15, [15, 12, 12]) },
        { id: makeId(), name: "Chest Dips", muscleGroup: "Chest", sets: buildSets("", [12, 10, 10]) },
      ];
    }
    if (key === "back") {
      return [
        { id: makeId(), name: "Deadlift", muscleGroup: "Back", sets: buildSets(100, [5, 5, 5]) },
        { id: makeId(), name: "Lat Pulldown", muscleGroup: "Back", sets: buildSets(50, [12, 10, 8]) },
        { id: makeId(), name: "Barbell Row", muscleGroup: "Back", sets: buildSets(60, [10, 8, 8]) },
        { id: makeId(), name: "Single-Arm Dumbbell Row", muscleGroup: "Back", sets: buildSets(26, [12, 10, 10]) },
        { id: makeId(), name: "Straight-Arm Pulldown", muscleGroup: "Back", sets: buildSets(22, [15, 12, 12]) },
      ];
    }
    if (key === "shoulders") {
      return [
        { id: makeId(), name: "Overhead Press", muscleGroup: "Shoulders", sets: buildSets(40, [8, 8, 6]) },
        { id: makeId(), name: "Arnold Press", muscleGroup: "Shoulders", sets: buildSets(18, [10, 10, 8]) },
        { id: makeId(), name: "Lateral Raises", muscleGroup: "Shoulders", sets: buildSets(10, [15, 15, 12]) },
        { id: makeId(), name: "Rear Delt Flyes", muscleGroup: "Shoulders", sets: buildSets(10, [15, 12, 12]) },
        { id: makeId(), name: "Barbell Shrugs", muscleGroup: "Shoulders", sets: buildSets(60, [12, 12, 10]) },
      ];
    }
    if (key === "arms") {
      return [
        { id: makeId(), name: "Barbell Curl", muscleGroup: "Biceps", sets: buildSets(30, [10, 10, 8]) },
        { id: makeId(), name: "Hammer Curl", muscleGroup: "Biceps", sets: buildSets(14, [12, 10, 10]) },
        { id: makeId(), name: "Preacher Curl", muscleGroup: "Biceps", sets: buildSets(24, [12, 10, 8]) },
        { id: makeId(), name: "Skull Crushers", muscleGroup: "Triceps", sets: buildSets(28, [10, 10, 8]) },
        { id: makeId(), name: "Rope Pushdown", muscleGroup: "Triceps", sets: buildSets(22, [12, 12, 10]) },
        { id: makeId(), name: "Wrist Curl", muscleGroup: "Forearms", sets: buildSets(16, [15, 15, 12]) },
      ];
    }
    return [];
  }

  function createStarterMuscleGroups(name) {
    const key = name.toLowerCase();
    if (key === "push") return ["Chest", "Shoulders", "Triceps"];
    if (key === "pull") return ["Back", "Shoulders", "Biceps"];
    if (key === "legs") return ["Quads", "Hamstrings", "Glutes", "Calves"];
    if (key === "upper") return ["Chest", "Back", "Shoulders", "Triceps", "Biceps"];
    if (key === "lower") return ["Quads", "Hamstrings", "Calves", "Core"];
    if (key === "full body a") return ["Quads", "Chest", "Back", "Shoulders", "Core"];
    if (key === "full body b") return ["Back", "Shoulders", "Quads", "Biceps"];
    if (key === "full body c") return ["Quads", "Chest", "Back", "Hamstrings", "Triceps"];
    if (key === "chest") return ["Chest"];
    if (key === "back") return ["Back"];
    if (key === "shoulders") return ["Shoulders"];
    if (key === "arms") return ["Biceps", "Triceps", "Forearms"];
    return [];
  }

  const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
  const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
  const MAX_IMPORT_BYTES = 1024 * 1024; // 1 MB
  const MAX_IMPORT_DAYS = 31;
  const MAX_MUSCLE_GROUPS_PER_DAY = 20;
  const MAX_EXERCISES_PER_DAY = 50;
  const MAX_SETS_PER_EXERCISE = 30;
  const MAX_CUSTOM_PRESETS = 100;
  const MAX_CUSTOM_EXERCISES = 500;
  const MAX_CUSTOM_FOODS = 500;
  const MAX_ARCHIVED_DAYS = 3000;
  const MAX_ENTRIES = 3000;
  const MAX_EXERCISE_EXPECTATIONS = 500;
  const MAX_FOOD_LOG_DAYS = 3000;
  const MAX_FOOD_OVERRIDES = 1000;
  const MAX_WEIGHT_LOGS = 3000;

  function isPlainObject(val) {
    return val !== null && typeof val === "object" && !Array.isArray(val);
  }

  function sanitizeHexColor(val, fallback = "#38bdf8") {
    if (typeof val !== "string") return fallback;
    const trimmed = val.trim();
    return HEX_COLOR_RE.test(trimmed) ? trimmed : fallback;
  }

  function safeNonNegNum(val, fallback = 0) {
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  }

  function hexToRgba(hex, alpha) {
    const safe = sanitizeHexColor(hex);
    const clean = safe.replace("#", "");
    const num = parseInt(clean, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function normalizeExerciseList(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((ex) => isPlainObject(ex))
      .slice(0, MAX_EXERCISES_PER_DAY)
      .map((ex) => ({
        id: typeof ex.id === "string" ? ex.id.slice(0, 64) : makeId(),
        name: String(ex.name || "Exercise").slice(0, 48),
        muscleGroup: typeof ex.muscleGroup === "string" ? ex.muscleGroup.trim().slice(0, 28) : "",
        note: typeof ex.note === "string" ? ex.note.slice(0, 140) : "",
        unilateral: Boolean(ex.unilateral),
        ...(typeof ex.supersetId === "string" && ex.supersetId.trim()
          ? { supersetId: ex.supersetId.trim().slice(0, 32) } : {}),
        sets: Array.isArray(ex.sets) && ex.sets.length > 0
          ? ex.sets
              .filter((s) => isPlainObject(s))
              .slice(0, MAX_SETS_PER_EXERCISE)
              .map((s) => {
                const wg = s.weightGoal === "" || s.weightGoal == null ? "" : Number(s.weightGoal);
                const rg = s.repGoal === "" || s.repGoal == null ? 8 : Number(s.repGoal);
                return {
                  id: typeof s.id === "string" ? s.id.slice(0, 64) : makeId(),
                  weightGoal: wg === "" || !Number.isFinite(wg) ? "" : wg,
                  repGoal: Number.isFinite(rg) && rg >= 0 ? rg : 8,
                  ...(Number.isInteger(s.repGoalRight) && s.repGoalRight >= 1 && s.repGoalRight <= 200 ? { repGoalRight: s.repGoalRight } : {}),
                };
              })
          : [{ id: makeId(), weightGoal: "", repGoal: 8 }],
      }));
  }

  function sanitizeArchivedDays(raw) {
    const out = {};
    if (!isPlainObject(raw)) return out;
    let count = 0;
    Object.keys(raw).forEach((iso) => {
      if (count >= MAX_ARCHIVED_DAYS) return;
      if (FORBIDDEN_KEYS.has(iso) || !ISO_DATE_RE.test(iso)) return;
      const v = raw[iso];
      if (!isPlainObject(v)) return;
      out[iso] = {
        name: String(v.name || "Workout").slice(0, 28),
        color: sanitizeHexColor(v.color),
        isRest: Boolean(v.isRest),
      };
      count++;
    });
    return out;
  }

  function sanitizeDayOverride(raw) {
    if (!isPlainObject(raw)) return null;
    const out = {
      id: typeof raw.id === "string" ? raw.id.slice(0, 64) : makeId(),
      name: String(raw.name || "Workout").slice(0, 28),
      color: sanitizeHexColor(raw.color),
      isRest: Boolean(raw.isRest),
    };
    if (raw.isTemporary) out.isTemporary = true;
    if (Array.isArray(raw.muscleGroups)) {
      out.muscleGroups = raw.muscleGroups
        .slice(0, MAX_MUSCLE_GROUPS_PER_DAY)
        .map((g) => String(g).trim().slice(0, 28))
        .filter(Boolean);
    }
    if (Array.isArray(raw.exercises)) {
      out.exercises = normalizeExerciseList(raw.exercises);
    }
    return out;
  }

  function sanitizeWorkoutLog(raw, fallbackIso) {
    if (!isPlainObject(raw)) return undefined;
    const exercises = Array.isArray(raw.exercises)
      ? raw.exercises
          .filter((ex) => isPlainObject(ex))
          .slice(0, MAX_EXERCISES_PER_DAY)
          .map((ex) => {
            const outEx = {
              id: typeof ex.id === "string" ? ex.id.slice(0, 64) : makeId(),
              name: String(ex.name || "Exercise").slice(0, 48),
              muscleGroup: typeof ex.muscleGroup === "string" ? ex.muscleGroup.trim().slice(0, 28) : "",
              unilateral: Boolean(ex.unilateral),
              sets: Array.isArray(ex.sets)
                ? ex.sets
                    .filter((s) => isPlainObject(s))
                    .slice(0, MAX_SETS_PER_EXERCISE)
                    .map((s) => {
                      const wg = s.weightGoal === "" || s.weightGoal == null ? "" : Number(s.weightGoal);
                      const rg = s.repGoal === "" || s.repGoal == null ? "" : Number(s.repGoal);
                      const wd = s.weightDone === "" || s.weightDone == null ? "" : Number(s.weightDone);
                      const rd = s.repsDone === "" || s.repsDone == null ? "" : Number(s.repsDone);
                      const rl = s.repsLeft === "" || s.repsLeft == null ? "" : Number(s.repsLeft);
                      const rr = s.repsRight === "" || s.repsRight == null ? "" : Number(s.repsRight);
                      const outSet = {
                        id: typeof s.id === "string" ? s.id.slice(0, 64) : makeId(),
                        weightGoal: wg === "" || !Number.isFinite(wg) ? "" : wg,
                        repGoal: rg === "" || !Number.isFinite(rg) ? "" : rg,
                        ...(Number.isInteger(s.repGoalRight) && s.repGoalRight >= 1 && s.repGoalRight <= 200 ? { repGoalRight: s.repGoalRight } : {}),
                        weightDone: wd === "" || !Number.isFinite(wd) ? "" : wd,
                        repsDone: rd === "" || !Number.isFinite(rd) ? "" : rd,
                        skipped: Boolean(s.skipped),
                      };
                      if (rl !== "" && Number.isFinite(rl)) outSet.repsLeft = rl;
                      if (rr !== "" && Number.isFinite(rr)) outSet.repsRight = rr;
                      if (typeof s.done === "boolean") outSet.done = s.done;
                      const validTypes = ["normal", "warmup", "drop", "failure"];
                      const normType = validTypes.includes(s.setType)
                        ? s.setType
                        : s.isWarmup === true || s.type === "warmup"
                        ? "warmup"
                        : "normal";
                      if (normType !== "normal") outSet.setType = normType;
                      if (normType === "warmup") outSet.isWarmup = true;
                      if (s.rir === 0 || s.rir === 1 || s.rir === 2 || s.rir === 3 || s.rir === "3+") {
                        outSet.rir = s.rir === "3+" ? 3 : Number(s.rir);
                      }
                      if (typeof s.note === "string" && s.note.trim()) outSet.note = s.note.trim().slice(0, 200);
                      return outSet;
                    })
                : [],
            };
            if (typeof ex.supersetId === "string" && ex.supersetId.trim()) {
              outEx.supersetId = ex.supersetId.trim().slice(0, 32);
            }
            return outEx;
          })
      : [];
    return {
      date: typeof raw.date === "string" && ISO_DATE_RE.test(raw.date) ? raw.date : fallbackIso,
      dayName: String(raw.dayName || "Workout").slice(0, 28),
      durationSeconds: safeNonNegNum(raw.durationSeconds, 0),
      exercises,
    };
  }

  function sanitizeEntries(raw) {
    const out = {};
    if (!isPlainObject(raw)) return out;
    let count = 0;
    Object.keys(raw).forEach((iso) => {
      if (count >= MAX_ENTRIES) return;
      if (FORBIDDEN_KEYS.has(iso) || !ISO_DATE_RE.test(iso)) return;
      const v = raw[iso];
      if (!isPlainObject(v)) return;
      const clean = {
        completed: Boolean(v.completed),
        note: typeof v.note === "string" ? v.note.slice(0, 500) : "",
        override: sanitizeDayOverride(v.override),
      };
      if (v.started) clean.started = true;
      if (typeof v.swappedWith === "string" && ISO_DATE_RE.test(v.swappedWith)) {
        clean.swappedWith = v.swappedWith;
      } else if (v.swappedWith === null) {
        clean.swappedWith = null;
      }
      const log = sanitizeWorkoutLog(v.workoutLog, iso);
      if (log) clean.workoutLog = log;
      out[iso] = clean;
      count++;
    });
    return out;
  }

  function sanitizeExerciseExpectations(raw) {
    const out = {};
    if (!isPlainObject(raw)) return out;
    let count = 0;
    Object.keys(raw).forEach((key) => {
      if (count >= MAX_EXERCISE_EXPECTATIONS) return;
      if (FORBIDDEN_KEYS.has(key) || typeof key !== "string" || !key.trim()) return;
      const v = raw[key];
      if (!isPlainObject(v)) return;
      const start = Number(v.start);
      if (!Number.isFinite(start) || start <= 0) return;
      const gain = Number.isFinite(Number(v.gain)) ? Number(v.gain) : 0;
      const cycles = Number.isFinite(Number(v.cycles)) && Number(v.cycles) >= 1
        ? Math.min(200, Math.round(Number(v.cycles)))
        : 4;
      const segments = Array.isArray(v.segments) && v.segments.length > 0
        ? v.segments
            .filter((s) => isPlainObject(s) && Number.isFinite(Number(s.fromCycle)) && Number.isFinite(Number(s.gain)))
            .slice(0, 100)
            .map((s) => ({ fromCycle: Number(s.fromCycle), gain: Number(s.gain) }))
        : [{ fromCycle: 0, gain }];
      out[key.slice(0, 64)] = { start, gain, cycles, segments };
      count++;
    });
    return out;
  }

  function sanitizeFoodLogs(raw) {
    const out = {};
    if (!isPlainObject(raw)) return out;
    let count = 0;
    Object.keys(raw).forEach((iso) => {
      if (count >= MAX_FOOD_LOG_DAYS) return;
      if (FORBIDDEN_KEYS.has(iso) || !ISO_DATE_RE.test(iso)) return;
      const list = raw[iso];
      if (!Array.isArray(list)) return;
      const cleanList = list
        .filter((item) => isPlainObject(item) && typeof item.name === "string")
        .slice(0, 200)
        .map((item) => {
          const qty = safeNonNegNum(item.qty, 1) || 1;
          const kcal = safeNonNegNum(item.kcal, 0);
          const protein = safeNonNegNum(item.protein, 0);
          const carbs = safeNonNegNum(item.carbs, 0);
          const fat = safeNonNegNum(item.fat, 0);
          return {
            id: typeof item.id === "string" ? item.id.slice(0, 64) : makeId(),
            name: String(item.name).trim().slice(0, 120),
            qty,
            baseKcal: safeNonNegNum(item.baseKcal, kcal / qty),
            baseProtein: safeNonNegNum(item.baseProtein, protein / qty),
            baseCarbs: safeNonNegNum(item.baseCarbs, carbs / qty),
            baseFat: safeNonNegNum(item.baseFat, fat / qty),
            kcal,
            protein,
            carbs,
            fat,
          };
        });
      if (cleanList.length > 0) {
        out[iso] = cleanList;
        count++;
      }
    });
    return out;
  }

  function sanitizeFoodLibraryOverrides(raw) {
    const out = {};
    if (!isPlainObject(raw)) return out;
    let count = 0;
    Object.keys(raw).forEach((id) => {
      if (count >= MAX_FOOD_OVERRIDES) return;
      if (FORBIDDEN_KEYS.has(id) || typeof id !== "string" || !id.trim()) return;
      const v = raw[id];
      if (!isPlainObject(v)) return;
      out[id.slice(0, 64)] = {
        kcal: safeNonNegNum(v.kcal, 0),
        protein: safeNonNegNum(v.protein, 0),
        carbs: safeNonNegNum(v.carbs, 0),
        fat: safeNonNegNum(v.fat, 0),
      };
      count++;
    });
    return out;
  }

  // --- Default & Persisted State ---
  function createDefaultState() {
    const today = new Date();
    return {
      theme: "dark",
      activeTab: "calendar",
      accentColor: "sky",
      bgColor: "oled",
      autoSkipMissed: true,
      calendarView: "week",
      unit: "kg",
      weekStartsOn: 1,
      repeatMode: "continuous",
      splitName: "Push / Pull / Legs / Rest",
      restTimerEnabled: true,
      restTimerSeconds: 90,
      startDate: toISODate(today),
      split: PRESETS.pplr.days.map((d) => ({
        ...d,
        id: makeId(),
        muscleGroups: createStarterMuscleGroups(d.name),
        exercises: createStarterExercises(d.name),
      })),
      customPresets: [],
      customExercises: [],
      // Frozen day snapshots for past cycles: { [iso]: { name, color, isRest } }
      archivedDays: {},
      // entries[iso] = { completed, note, override, workoutLog?: { date, dayName, exercises: [...] } }
      entries: {},
      // exerciseExpectations[lowercaseName] = { [weekIndex]: expectedE1RM }
      exerciseExpectations: {},
      calorieProfile: {
        unit: "metric", // "metric" | "imperial"
        sex: "male", // "male" | "female"
        age: 24,
        weight: 75, // kg or lb based on unit
        height: 178, // cm or in based on unit
        activity: 1.55,
        goalDelta: 0,
        proteinPct: 30,
        carbsPct: 45,
        locked: false,
        customTarget: null,
        bmrConfigured: false,
      },
      foodLogs: {},
      foodLibraryOverrides: {},
      customFoods: [],
      weightLogs: [], // [{ id, date, weight, note }]
      startingWeight: null,
      goalWeight: null,
      weightStartDate: null,
      onboardingCompleted: false,
      tutorialDismissed: false,
    };
  }

  function createFreshUserState() {
    const base = createDefaultState();
    base.splitName = "My Workout Split";
    base.split = [];
    base.onboardingCompleted = false;
    base.tutorialDismissed = false;
    return base;
  }

  function sanitizeStateObject(parsed) {
    const fallback = createDefaultState();
    if (!isPlainObject(parsed)) return fallback;
    return {
      theme: parsed.theme === "light" ? "light" : "dark",
      activeTab:
        parsed.activeTab === "split" ||
        parsed.activeTab === "exercises" ||
        parsed.activeTab === "calories" ||
        parsed.activeTab === "weight"
          ? parsed.activeTab
          : "calendar",
      accentColor: ACCENT_PRESETS.some((p) => p.id === parsed.accentColor) ? parsed.accentColor : "sky",
      bgColor: "oled",
      autoSkipMissed: parsed.autoSkipMissed !== false,
      calendarView: parsed.calendarView === "month" ? "month" : "week",
      unit: parsed.unit === "lb" ? "lb" : "kg",
      weekStartsOn: parsed.weekStartsOn === 0 ? 0 : 1,
      repeatMode: parsed.repeatMode === "weekly" ? "weekly" : "continuous",
      splitName:
        typeof parsed.splitName === "string" && parsed.splitName.trim()
          ? parsed.splitName.trim().slice(0, 36)
          : "Your Split",
      restTimerEnabled: parsed.restTimerEnabled !== false,
      restTimerSeconds:
        typeof parsed.restTimerSeconds === "number" && parsed.restTimerSeconds >= 10 && parsed.restTimerSeconds <= 900
          ? Math.round(parsed.restTimerSeconds)
          : 90,
      startDate: typeof parsed.startDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.startDate)
        ? parsed.startDate
        : fallback.startDate,
      split: Array.isArray(parsed.split)
        ? parsed.split
            .filter((d) => isPlainObject(d))
            .slice(0, MAX_IMPORT_DAYS)
            .map((d) => ({
              id: typeof d.id === "string" ? d.id.slice(0, 64) : makeId(),
              name: String(d.name || "Workout").slice(0, 28),
              color: sanitizeHexColor(d.color),
              isRest: Boolean(d.isRest),
              muscleGroups: Array.isArray(d.muscleGroups)
                ? d.muscleGroups.slice(0, MAX_MUSCLE_GROUPS_PER_DAY).map((g) => String(g).trim().slice(0, 28)).filter(Boolean)
                : [],
              exercises: normalizeExerciseList(d.exercises),
            }))
        : fallback.split,
      customExercises: Array.isArray(parsed.customExercises)
        ? parsed.customExercises
            .filter((e) => isPlainObject(e) && typeof e.name === "string" && (typeof e.group === "string" || Array.isArray(e.primaryGroups)))
            .slice(0, MAX_CUSTOM_EXERCISES)
            .map((e) => {
              const primaryGroups = Array.isArray(e.primaryGroups) && e.primaryGroups.length > 0
                ? e.primaryGroups.map((g) => String(g).trim().slice(0, 28)).filter(Boolean)
                : [String(e.group || "Chest").trim().slice(0, 28)];
              const secondary = Array.isArray(e.secondary)
                ? e.secondary.map((g) => String(g).trim().slice(0, 28)).filter((g) => g && !primaryGroups.includes(g))
                : [];
              return {
                id: typeof e.id === "string" ? e.id.slice(0, 64) : makeId(),
                name: String(e.name).trim().slice(0, 48),
                group: primaryGroups[0],
                primaryGroups,
                secondary,
              };
            })
        : [],
      archivedDays: sanitizeArchivedDays(parsed.archivedDays),
      customPresets: Array.isArray(parsed.customPresets)
        ? parsed.customPresets
            .filter((p) => isPlainObject(p) && typeof p.name === "string" && Array.isArray(p.days) && p.days.length > 0)
            .slice(0, MAX_CUSTOM_PRESETS)
            .map((p) => ({
              id: typeof p.id === "string" ? p.id.slice(0, 64) : makeId(),
              name: String(p.name).slice(0, 32),
              mode: p.mode === "weekly" ? "weekly" : "continuous",
              days: p.days
                .filter((d) => isPlainObject(d))
                .slice(0, MAX_IMPORT_DAYS)
                .map((d) => ({
                  name: String(d.name || "Workout").slice(0, 28),
                  color: sanitizeHexColor(d.color),
                  isRest: Boolean(d.isRest),
                  muscleGroups: Array.isArray(d.muscleGroups)
                    ? d.muscleGroups.slice(0, MAX_MUSCLE_GROUPS_PER_DAY).map((g) => String(g).trim().slice(0, 28)).filter(Boolean)
                    : [],
                  exercises: normalizeExerciseList(d.exercises),
                })),
            }))
        : [],
      entries: sanitizeEntries(parsed.entries),
      exerciseExpectations: sanitizeExerciseExpectations(parsed.exerciseExpectations),
      calorieProfile:
        isPlainObject(parsed.calorieProfile)
          ? (() => {
              const cp = parsed.calorieProfile;
              const rawAge = Number(cp.age);
              const rawWeight = Number(cp.weight);
              const rawHeight = Number(cp.height);
              const rawActivity = Number(cp.activity);
              const rawDelta = Number(cp.goalDelta);
              const rawProtein = Number(cp.proteinPct);
              const rawCarbs = Number(cp.carbsPct);
              const rawCustom = cp.customTarget === null || cp.customTarget === undefined ? null : Number(cp.customTarget);
              const proteinPct = Number.isFinite(rawProtein)
                ? Math.max(10, Math.min(80, Math.round(rawProtein)))
                : 30;
              const maxCarbs = Math.max(10, Math.min(80, 90 - proteinPct));
              const carbsPct = Number.isFinite(rawCarbs)
                ? Math.max(10, Math.min(maxCarbs, Math.round(rawCarbs)))
                : Math.min(45, maxCarbs);
              const customTarget =
                rawCustom !== null && Number.isFinite(rawCustom) && rawCustom >= 800 && rawCustom <= 10000
                  ? Math.round(rawCustom)
                  : null;
              return {
                unit: cp.unit === "imperial" ? "imperial" : "metric",
                sex: cp.sex === "female" ? "female" : "male",
                age: Number.isFinite(rawAge) ? Math.max(13, Math.min(100, rawAge)) : 24,
                weight: Number.isFinite(rawWeight) && rawWeight > 0 ? Math.min(2000, rawWeight) : 75,
                height: Number.isFinite(rawHeight) && rawHeight > 0 ? Math.min(400, rawHeight) : 178,
                activity: Number.isFinite(rawActivity) ? Math.max(1, Math.min(2.5, rawActivity)) : 1.55,
                goalDelta: Number.isFinite(rawDelta) ? Math.max(-5000, Math.min(5000, rawDelta)) : 0,
                proteinPct,
                carbsPct,
                locked: Boolean(cp.locked),
                customTarget,
                bmrConfigured:
                  typeof cp.bmrConfigured === "boolean"
                    ? cp.bmrConfigured
                    : Boolean(cp.locked || customTarget !== null || (Number.isFinite(rawDelta) && rawDelta !== 0)),
              };
            })()
          : fallback.calorieProfile,
      foodLogs: sanitizeFoodLogs(parsed.foodLogs),
      foodLibraryOverrides: sanitizeFoodLibraryOverrides(parsed.foodLibraryOverrides),
      customFoods: Array.isArray(parsed.customFoods)
        ? parsed.customFoods
            .filter((f) => isPlainObject(f) && typeof f.name === "string" && f.name.trim())
            .slice(0, MAX_CUSTOM_FOODS)
            .map((f) => {
              const calories = safeNonNegNum(f.calories ?? f.kcal, 0);
              const protein = safeNonNegNum(f.protein, 0);
              const carbs = safeNonNegNum(f.carbs, 0);
              const fat = safeNonNegNum(f.fat, 0);
              const item = {
                id: typeof f.id === "string" && f.id.trim() ? f.id.trim().slice(0, 64) : makeId(),
                name: String(f.name).trim().slice(0, 120),
                kcal: calories,
                calories,
                protein,
                carbs,
                fat,
              };
              if (typeof f.brand === "string" && f.brand.trim()) {
                item.brand = f.brand.trim().slice(0, 80);
              } else if (f.brand === null) {
                item.brand = null;
              }
              if (typeof f.servingSize === "string" && f.servingSize.trim()) {
                item.servingSize = f.servingSize.trim().slice(0, 40);
              }
              if (
                typeof f.imageUrl === "string" &&
                (/^https:\/\/([a-z0-9-]+\.)*openfoodfacts\.(org|net)\//i.test(f.imageUrl.trim()) ||
                  /^\/data\/foods\/(thumbs|cats)\/[a-zA-Z0-9_-]+\.webp$/i.test(f.imageUrl.trim()))
              ) {
                item.imageUrl = f.imageUrl.trim().slice(0, 500);
              } else if (f.imageUrl === null) {
                item.imageUrl = null;
              }
              if (f.source === "openfoodfacts" || f.source === "usda") {
                item.source = f.source;
              }
              if (typeof f.barcode === "string" && f.barcode.trim()) {
                item.barcode = f.barcode.trim().slice(0, 32);
              } else if (f.barcode === null) {
                item.barcode = null;
              }
              return item;
            })
        : [],
      weightLogs: Array.isArray(parsed.weightLogs)
        ? parsed.weightLogs
            .filter(
              (w) =>
                isPlainObject(w) &&
                typeof w.date === "string" &&
                ISO_DATE_RE.test(w.date) &&
                typeof w.weight === "number" &&
                Number.isFinite(w.weight) &&
                w.weight >= 20 &&
                w.weight <= 2000
            )
            .slice(0, MAX_WEIGHT_LOGS)
            .map((w) => ({
              id: typeof w.id === "string" ? w.id.slice(0, 64) : makeId(),
              date: w.date,
              weight: w.weight,
              note: typeof w.note === "string" ? w.note.slice(0, 60) : "",
            }))
        : [],
      startingWeight:
        typeof parsed.startingWeight === "number" && Number.isFinite(parsed.startingWeight) && parsed.startingWeight >= 20 && parsed.startingWeight <= 2000
          ? parsed.startingWeight
          : null,
      goalWeight:
        typeof parsed.goalWeight === "number" && Number.isFinite(parsed.goalWeight) && parsed.goalWeight >= 20 && parsed.goalWeight <= 2000
          ? parsed.goalWeight
          : null,
      weightStartDate:
        typeof parsed.weightStartDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.weightStartDate)
          ? parsed.weightStartDate
          : null,
      onboardingCompleted:
        typeof parsed.onboardingCompleted === "boolean"
          ? parsed.onboardingCompleted
          : Boolean(
              (Array.isArray(parsed.split) && parsed.split.length > 0) ||
                (isPlainObject(parsed.entries) && Object.keys(parsed.entries).length > 0)
            ),
      tutorialDismissed: Boolean(parsed.tutorialDismissed),
    };
  }

  let state = createDefaultState();

  function replaceStateData(next) { state = next; }

export {
  makeId, createStarterExercises, createStarterMuscleGroups, ISO_DATE_RE, FORBIDDEN_KEYS,
  MAX_IMPORT_DAYS, MAX_MUSCLE_GROUPS_PER_DAY, MAX_EXERCISES_PER_DAY, isPlainObject,
  sanitizeHexColor, hexToRgba, normalizeExerciseList, sanitizeEntries, createDefaultState,
  createFreshUserState, sanitizeStateObject, state, replaceStateData,
};

  export const session = {};
  session.currentUser = null; // { userId, username, email, createdAt }
  session.dataWriteBlocked = false;
  session.authMode = "signin"; // "signin" | "signup"
  session.authBusy = false;
  session.lastStorageWarnAt = 0;
  session.firestoreUnsub = null;
  session.pendingSaveTimer = null;
  session.activeSavePromise = null;
  session.lastLocalWriteId = "";
  session.pendingSignUpDisplayName = "";
