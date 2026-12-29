
const MAX_BACKUP_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_SPLIT_IMPORT_BYTES = 512 * 1024; // 512 KB
const MAX_FIRESTORE_DOC_BYTES = 950 * 1024; // Safety margin below Firestore's 1 MiB document limit
const SAVE_DEBOUNCE_MS = 450;

  function escapeXml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeJsonParse(raw, fallback = null) {
    if (typeof raw !== "string" || !raw) return fallback;
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  // --- Date Helpers (Local, DST-safe using UTC day indices) ---
  function toISODate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function parseISODate(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function toDayNumber(date) {
    return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
  }

  function diffDays(dateA, dateB) {
    return toDayNumber(dateA) - toDayNumber(dateB);
  }

  function getStartOfWeek(date, weekStartsOn = 1) {
    const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const diff = (copy.getDay() - weekStartsOn + 7) % 7;
    copy.setDate(copy.getDate() - diff);
    return copy;
  }

  function computeCalorieMetrics(profile, { weightKgOverride = null, minTarget = 1200 } = {}) {
    const p = profile || {};
    const isMetric = p.unit !== "imperial";
    const defaultW = isMetric ? 75 : 165;
    const defaultH = isMetric ? 178 : 70;
    const profileWeightKg = isMetric ? (p.weight || defaultW) : (p.weight || defaultW) * 0.45359237;
    const weightKg = typeof weightKgOverride === "number" && weightKgOverride > 20 ? weightKgOverride : profileWeightKg;
    const heightCm = isMetric ? (p.height || defaultH) : (p.height || defaultH) * 2.54;
    const age = Math.max(13, Math.min(100, Number(p.age) || 24));
    const sexOffset = p.sex === "female" ? -161 : 5;
    const activity = Number(p.activity) || 1.55;
    const bmr = 10 * weightKg + 6.25 * heightCm - 5 * age + sexOffset;
    const tdee = bmr * activity;
    const hasCustom = typeof p.customTarget === "number" && p.customTarget >= 800;
    const target = hasCustom
      ? Math.round(p.customTarget)
      : Math.max(minTarget, Math.round(tdee + (Number(p.goalDelta) || 0)));
    return { isMetric, weightKg, profileWeightKg, heightCm, age, sexOffset, activity, bmr, tdee, hasCustom, target };
  }

export {
  MAX_BACKUP_BYTES, MAX_SPLIT_IMPORT_BYTES, MAX_FIRESTORE_DOC_BYTES, SAVE_DEBOUNCE_MS,
  escapeXml, safeJsonParse, toISODate, parseISODate, toDayNumber, diffDays, getStartOfWeek,
  computeCalorieMetrics,
};
