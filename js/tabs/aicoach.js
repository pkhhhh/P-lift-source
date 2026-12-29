import { auth, onAuthStateChanged } from "/firebase-config.js";
import { escapeXml as escapeHtml } from "/js/core/utils.js";
// P-lift Optional AI Coach — Multi-Provider Client-Side BYOK Engine with Smart Waterfall Fallback
// Supports Google Gemini, OpenAI, Anthropic (Claude), OpenRouter, Groq, DeepSeek, xAI, Mistral,
// and any Custom OpenAI-Compatible endpoint. Provider keys live in memory for the current sign-in.

(function initPliftAiCoach() {
  const STORAGE = {
    PROVIDER: "plift_ai_provider_v1",
    KEYS_MAP: "plift_ai_keys_by_provider_v1",
    MODELS_MAP: "plift_ai_models_by_provider_v1",
    OVERRIDES_MAP: "plift_ai_overrides_by_provider_v1",
    CUSTOM_URL: "plift_ai_custom_url_v1",
    CUSTOM_MODEL: "plift_ai_custom_model_v1",
    LEGACY_KEY: "plift_ai_api_key_v1",
    LEGACY_MODELS: "plift_ai_models_v1",
    LEGACY_OVERRIDE: "plift_ai_model_override_v1",
    CONTEXT_ENABLED: "plift_ai_context_enabled_v1",
    AUTO_FALLBACK: "plift_ai_auto_fallback_v1",
    COOLDOWNS: "plift_ai_cooldowns_v1",
    HISTORY: "plift_ai_history_v1",
  };

  const MAX_CONTEXT_MESSAGES = 8;
  const MAX_HANDOFF_HISTORY = 6;
  const MAX_STORED_MESSAGES = 60;
  const MAX_HOPS_PER_TURN = 3;
  const MODELS_REJECTING_THINKING_CONFIG = new Set();

  const PROVIDERS = {
    gemini: {
      id: "gemini",
      name: "Google Gemini",
      keyLabel: "Google AI Studio API Key",
      placeholder: "AIzaSy...",
      kind: "gemini",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta",
      priority: [
        "gemini-2.5-flash-lite",
        "gemini-2.0-flash-lite",
        "gemini-3.1-flash-lite",
        "gemini-3.1-flash-lite-preview",
        "gemini-3.5-flash-lite",
        "gemini-2.5-flash",
        "gemini-2.0-flash",
        "gemini-3-flash-preview",
        "gemini-3.8-flash",
        "gemini-4-hydrogen",
        "gemini-2.5-pro",
        "gemini-3.1-pro",
        "gemini-3.1-pro-preview",
        "gemini-4-neon",
        "gemini-4-argon",
        "gemini-4-carbon",
      ],
      tutorialSummary: "How to get a free Google AI Studio API key (3 steps)",
      tutorialSteps: [
        'Go to <a href="https://aistudio.google.com" target="_blank" rel="noopener noreferrer">aistudio.google.com</a> and sign in with a Google account.',
        'Click <strong>&ldquo;Get API key&rdquo;</strong> &rarr; <strong>&ldquo;Create API key&rdquo;</strong> (no credit card needed for the free tier).',
        "Copy the generated key and paste it into the field above.",
      ],
    },
    openai: {
      id: "openai",
      name: "OpenAI",
      keyLabel: "OpenAI API Key",
      placeholder: "sk-proj-...",
      kind: "openai",
      baseUrl: "https://api.openai.com/v1",
      priority: ["gpt-4.1-nano", "gpt-4o-mini", "gpt-4.1-mini", "gpt-4o", "gpt-4.1", "o4-mini"],
      tutorialSummary: "How to get an OpenAI API key (3 steps)",
      tutorialSteps: [
        'Sign in at <a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener noreferrer">platform.openai.com/api-keys</a>.',
        'Click <strong>&ldquo;Create new secret key&rdquo;</strong> and name it P-lift.',
        "Copy the <code>sk-...</code> key and paste it above.",
      ],
    },
    anthropic: {
      id: "anthropic",
      name: "Anthropic (Claude)",
      keyLabel: "Anthropic API Key",
      placeholder: "sk-ant-...",
      kind: "anthropic",
      baseUrl: "https://api.anthropic.com/v1",
      priority: [
        "claude-3-5-haiku-latest",
        "claude-3-5-sonnet-latest",
        "claude-3-7-sonnet-latest",
        "claude-sonnet-4-20250514",
        "claude-opus-4-20250514",
      ],
      tutorialSummary: "How to get an Anthropic API key (3 steps)",
      tutorialSteps: [
        'Sign in at <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener noreferrer">console.anthropic.com</a>.',
        'Open <strong>API Keys</strong> and click <strong>&ldquo;Create Key&rdquo;</strong>.',
        "Copy the <code>sk-ant-...</code> key and paste it above.",
      ],
    },
    openrouter: {
      id: "openrouter",
      name: "OpenRouter",
      keyLabel: "OpenRouter API Key",
      placeholder: "sk-or-v1-...",
      kind: "openai",
      baseUrl: "https://openrouter.ai/api/v1",
      priority: [
        "google/gemini-2.5-flash-lite",
        "google/gemini-2.0-flash-exp:free",
        "google/gemini-2.5-flash",
        "meta-llama/llama-3.3-70b-instruct:free",
        "deepseek/deepseek-chat-v3-0324:free",
        "openai/gpt-4.1-nano",
        "openai/gpt-4o-mini",
        "anthropic/claude-3.5-haiku",
        "openai/gpt-4.1",
        "anthropic/claude-sonnet-4",
        "google/gemini-2.5-pro",
      ],
      tutorialSummary: "How to get an OpenRouter API key (3 steps)",
      tutorialSteps: [
        'Sign in at <a href="https://openrouter.ai/keys" target="_blank" rel="noopener noreferrer">openrouter.ai/keys</a>.',
        'Click <strong>&ldquo;Create Key&rdquo;</strong> (supports both paid and free <code>:free</code> models).',
        "Copy the <code>sk-or-...</code> key and paste it above.",
      ],
    },
    groq: {
      id: "groq",
      name: "Groq",
      keyLabel: "Groq API Key",
      placeholder: "gsk_...",
      kind: "openai",
      baseUrl: "https://api.groq.com/openai/v1",
      priority: [
        "llama-3.1-8b-instant",
        "gemma2-9b-it",
        "llama-3.3-70b-versatile",
        "qwen-qwq-32b",
        "deepseek-r1-distill-llama-70b",
      ],
      tutorialSummary: "How to get a free Groq API key (3 steps)",
      tutorialSteps: [
        'Sign in at <a href="https://console.groq.com/keys" target="_blank" rel="noopener noreferrer">console.groq.com/keys</a>.',
        'Click <strong>&ldquo;Create API Key&rdquo;</strong> (generous free tier with ultra-fast inference).',
        "Copy the <code>gsk_...</code> key and paste it above.",
      ],
    },
    deepseek: {
      id: "deepseek",
      name: "DeepSeek",
      keyLabel: "DeepSeek API Key",
      placeholder: "sk-...",
      kind: "openai",
      baseUrl: "https://api.deepseek.com/v1",
      priority: ["deepseek-chat", "deepseek-reasoner"],
      tutorialSummary: "How to get a DeepSeek API key (3 steps)",
      tutorialSteps: [
        'Sign in at <a href="https://platform.deepseek.com/api_keys" target="_blank" rel="noopener noreferrer">platform.deepseek.com/api_keys</a>.',
        'Click <strong>&ldquo;Create new API key&rdquo;</strong>.',
        "Copy the key and paste it above.",
      ],
    },
    xai: {
      id: "xai",
      name: "xAI (Grok)",
      keyLabel: "xAI API Key",
      placeholder: "xai-...",
      kind: "openai",
      baseUrl: "https://api.x.ai/v1",
      priority: ["grok-3-mini", "grok-2-latest", "grok-3"],
      tutorialSummary: "How to get an xAI (Grok) API key (3 steps)",
      tutorialSteps: [
        'Sign in at <a href="https://console.x.ai" target="_blank" rel="noopener noreferrer">console.x.ai</a>.',
        'Go to <strong>API Keys</strong> and create a new key.',
        "Copy the <code>xai-...</code> key and paste it above.",
      ],
    },
    mistral: {
      id: "mistral",
      name: "Mistral AI",
      keyLabel: "Mistral API Key",
      placeholder: "Enter Mistral API key...",
      kind: "openai",
      baseUrl: "https://api.mistral.ai/v1",
      priority: ["mistral-small-latest", "open-mistral-nemo", "mistral-medium-latest", "mistral-large-latest"],
      tutorialSummary: "How to get a Mistral AI API key (3 steps)",
      tutorialSteps: [
        'Sign in at <a href="https://console.mistral.ai/api-keys" target="_blank" rel="noopener noreferrer">console.mistral.ai/api-keys</a>.',
        'Click <strong>&ldquo;Create new key&rdquo;</strong>.',
        "Copy the key and paste it above.",
      ],
    },
    custom: {
      id: "custom",
      name: "Custom Endpoint",
      keyLabel: "API Key (or 'ollama' for local)",
      placeholder: "sk-... or local token",
      kind: "openai",
      baseUrl: "",
      priority: [],
      tutorialSummary: "How to connect any OpenAI-compatible provider (3 steps)",
      tutorialSteps: [
        "Enter your provider's OpenAI-compatible Base URL ending in <code>/v1</code> (e.g. Together, Fireworks, Perplexity, Cerebras, or local Ollama <code>http://localhost:11434/v1</code>).",
        "Paste your API key (for local Ollama/LM Studio, any non-empty placeholder like <code>local</code> works).",
        "Click <strong>Save &amp; Verify Key</strong> — P-lift fetches <code>/models</code> automatically, or you can type a custom model ID in Settings.",
      ],
    },
  };

  const EXCLUDED_MODEL_PATTERNS = [
    /embed/i,
    /imagen/i,
    /veo/i,
    /lyria/i,
    /aqa/i,
    /tts/i,
    /whisper/i,
    /dall-e/i,
    /moderation/i,
    /transcribe/i,
    /realtime/i,
    /audio/i,
    /live/i,
    /robotics/i,
    /computer-use/i,
    /deep-research/i,
    /learnlm/i,
    /vision-only/i,
    /image/i,
    /babbage/i,
    /davinci/i,
  ];

  const COACH_BASE_INSTRUCTION = [
    "You are P-lift AI Coach — an evidence-based strength, hypertrophy, and sports nutrition coach built into the P-lift app.",
    "Rules:",
    "- Be fast, direct, and concise (short bullets or compact tables, zero fluff). Optimize for mobile readability.",
    "- Prioritize progressive overload, mechanical tension, recovery, and sustainable adherence.",
    "- Ground advice in the user's live P-lift context numbers whenever provided.",
  ].join("\n");

  const COACH_APP_GUIDE_SNIPPET = [
    "P-lift App Guide:",
    "- Gym Split: edit days, continuous/weekly cycle, Preset Cycles, Import/Share JSON, hold-to-reorder, per-exercise notes.",
    "- Calendar: log Goal vs Done sets, Mark as completed, Start workout, Reset day, temporary split. >3 rest days in a row breaks streak.",
    "- Exercises: 680+ exercises with interactive 3D form viewer, Front/Back muscle map (Detailed 22-muscle or Classic in Settings > UI), equipment filters, Epley e1RM graphs & notes.",
    "- Calories: Mifflin-St Jeor BMR/TDEE, 4 macro rings, Lebanese/Worldwide/Sauces food libraries, custom foods, daily trend graph.",
    "- Weight: Starting/Current/Goal weight + BMR-linked projection curve & Share JPEG.",
    "- Sets Distribution: 6-axis radar (7d/1M/3M/6M/1Y/All), Detailed Breakdown, Neglected / Overtraining (>15 sets/wk) flags.",
    "- Settings (top-right gear): General, UI (gradients/graph colors/anatomy map), AI Coach (BYOK), Data (JSON backup/restore).",
  ].join("\n");

  const COACH_SPLIT_SCHEMA_SNIPPET = [
    "IN-APP SPLIT ACTION: When creating/updating a workout split, give a brief summary AND include ONE valid `json-plift-split` block (strict JSON, no comments/trailing commas):",
    "```json-plift-split",
    '{"type":"plift-split","version":1,"splitName":"Upper / Lower","repeatMode":"continuous","restTimerSeconds":120,"days":[{"id":"d1","name":"Upper A","color":"#8b5cf6","isRest":false,"muscleGroups":["Chest","Back","Shoulders"],"exercises":[{"id":"e1","name":"Bench Press","muscleGroup":"Chest","note":"Rest 120s · controlled eccentric","sets":[{"id":"s1","weightGoal":70,"repGoal":8},{"id":"s2","weightGoal":70,"repGoal":8}]}]},{"id":"d2","name":"Rest","color":"#64748b","isRest":true,"muscleGroups":[],"exercises":[]}]}',
    "```",
    "Rules: type=\"plift-split\", version=1, splitName(1-36 chars), repeatMode=\"continuous\"|\"weekly\", restTimerSeconds(10-900), days(1-14). Exercise muscleGroup must be one of Chest, Back, Shoulders, Biceps, Triceps, Arms, Legs, Quads, Hamstrings, Glutes, Calves, Core. weightGoal is number or \"\". Only output this block when the user asks to create/update a split.",
  ].join("\n");

  const COACH_CALORIE_SCHEMA_SNIPPET = [
    "IN-APP CALORIE ACTION: When giving a personalized calorie/macro plan, calculate Mifflin-St Jeor targets (protein ~1.6-2.2g/kg, fat >=20%) AND include ONE valid `plift-action` block (strict JSON):",
    "```plift-action",
    '{"action":"apply_calorie_plan","title":"Lean Cut (-400 kcal)","customTarget":2200,"goalDelta":-400,"proteinPct":32,"carbsPct":43,"fatPct":25,"goalWeight":72}',
    "```",
    "Rules: customTarget(800-10000 int), goalDelta(-5000..5000), proteinPct(10-80), carbsPct(10-80), proteinPct+carbsPct<=90, fatPct=100-proteinPct-carbsPct. Optional: age, sex, weight, height, activity, unit, goalWeight.",
  ].join("\n");

  // --- DOM References ---
  const dom = {
    aiPanel: document.getElementById("aiPanel"),
    fallbackPill: document.getElementById("aiFallbackPill"),
    clearChatHeaderBtn: document.getElementById("aiClearChatHeaderBtn"),

    // Gate
    gateCard: document.getElementById("aiGateCard"),
    gateForm: document.getElementById("aiGateForm"),
    gateProviderSelect: document.getElementById("aiGateProviderSelect"),
    gateCustomUrlWrap: document.getElementById("aiGateCustomUrlWrap"),
    gateCustomUrlInput: document.getElementById("aiGateCustomUrlInput"),
    gateKeyLabel: document.getElementById("aiGateKeyLabel"),
    gateKeyInput: document.getElementById("aiGateKeyInput"),
    gateEyeBtn: document.getElementById("aiGateEyeBtn"),
    gateVerifyBtn: document.getElementById("aiGateVerifyBtn"),
    gateStatus: document.getElementById("aiGateStatus"),
    tutorialSummaryText: document.getElementById("aiTutorialSummaryText"),
    tutorialSteps: document.getElementById("aiTutorialSteps"),

    // Chat
    chatShell: document.getElementById("aiChatShell"),
    contextStrip: document.getElementById("aiContextStrip"),
    contextStripText: document.getElementById("aiContextStripText"),
    messages: document.getElementById("aiMessages"),
    starterWrap: document.getElementById("aiStarterWrap"),
    starterChips: document.getElementById("aiStarterChips"),
    composerForm: document.getElementById("aiComposerForm"),
    promptWrap: document.getElementById("aiPromptWrap"),
    promptInput: document.getElementById("aiPromptInput"),
    sendBtn: document.getElementById("aiSendBtn"),

    // Settings
    settingsShowTabToggle: document.getElementById("aiSettingsShowTabToggle"),
    settingsProviderSelect: document.getElementById("aiSettingsProviderSelect"),
    settingsCustomUrlWrap: document.getElementById("aiSettingsCustomUrlWrap"),
    settingsCustomUrlInput: document.getElementById("aiSettingsCustomUrlInput"),
    settingsCustomModelInput: document.getElementById("aiSettingsCustomModelInput"),
    settingsKeyLabel: document.getElementById("aiSettingsKeyLabel"),
    settingsKeyInput: document.getElementById("aiSettingsKeyInput"),
    settingsUpdateKeyBtn: document.getElementById("aiSettingsUpdateKeyBtn"),
    settingsClearKeyBtn: document.getElementById("aiSettingsClearKeyBtn"),
    settingsKeyStatus: document.getElementById("aiSettingsKeyStatus"),
    settingsModelSelect: document.getElementById("aiSettingsModelSelect"),
    settingsContextToggle: document.getElementById("aiSettingsContextToggle"),
    settingsAutoFallbackToggle: document.getElementById("aiSettingsAutoFallbackToggle"),
    settingsResetCooldownsBtn: document.getElementById("aiSettingsResetCooldownsBtn"),
    settingsClearChatBtn: document.getElementById("aiSettingsClearChatBtn"),
  };

  if (!dom.aiPanel) return;

  let isGenerating = false;

  // --- Storage & Migration Helpers ---
  function getBridge() {
    return window.__pliftCoachBridge || null;
  }

  function notify(msg) {
    getBridge()?.showToast?.(msg);
  }

  function readJson(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeJson(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore quota errors
    }
  }

  const credentials = new Map();
  let owner = null;
  let session = new AbortController();
  // Earlier versions shared plaintext keys between every account on a device.
  try {
    localStorage.removeItem(STORAGE.KEYS_MAP);
    localStorage.removeItem(STORAGE.LEGACY_KEY);
  } catch { /* Storage disabled */ }

  function providerFetch(url, options) {
    return fetch(url, { ...options, credentials: "omit", redirect: "error",
      referrerPolicy: "no-referrer", signal: session.signal });
  }

  function getActiveProviderId() {
    try {
      const id = window.localStorage.getItem(STORAGE.PROVIDER) || "gemini";
      return PROVIDERS[id] ? id : "gemini";
    } catch {
      return "gemini";
    }
  }

  function setActiveProviderId(id) {
    const valid = PROVIDERS[id] ? id : "gemini";
    try {
      window.localStorage.setItem(STORAGE.PROVIDER, valid);
    } catch {
      // Ignore
    }
    return valid;
  }

  function getProviderConfig(id = getActiveProviderId()) {
    return PROVIDERS[id] || PROVIDERS.gemini;
  }

  function getCustomBaseUrl() {
    try {
      return (window.localStorage.getItem(STORAGE.CUSTOM_URL) || "").trim().replace(/\/+$/, "");
    } catch {
      return "";
    }
  }

  function setCustomBaseUrl(url) {
    try {
      const clean = String(url || "").trim().replace(/\/+$/, "");
      if (clean) window.localStorage.setItem(STORAGE.CUSTOM_URL, clean);
      else window.localStorage.removeItem(STORAGE.CUSTOM_URL);
    } catch {
      // Ignore
    }
  }

  function getCustomModelId() {
    try {
      return (window.localStorage.getItem(STORAGE.CUSTOM_MODEL) || "").trim();
    } catch {
      return "";
    }
  }

  function setCustomModelId(modelId) {
    try {
      const clean = String(modelId || "").trim();
      if (clean) window.localStorage.setItem(STORAGE.CUSTOM_MODEL, clean);
      else window.localStorage.removeItem(STORAGE.CUSTOM_MODEL);
    } catch {
      // Ignore
    }
  }

  function getApiKey(providerId = getActiveProviderId()) {
    const record = credentials.get(providerId);
    if (!record || record.uid !== auth.currentUser?.uid) return "";
    if (providerId === "custom" && record.url !== getCustomBaseUrl()) return "";
    return record.key;
  }

  function setApiKey(key, providerId = getActiveProviderId()) {
    if (!key || !owner) credentials.delete(providerId);
    else credentials.set(providerId, { key: key.trim(), uid: owner, url: getCustomBaseUrl() });
  }

  function maskApiKey(key, providerId = getActiveProviderId()) {
    const cfg = getProviderConfig(providerId);
    if (!key) return `No key saved (${cfg.placeholder})`;
    if (key.length <= 10) return "••••••••••";
    return `${key.slice(0, 6)}••••••••${key.slice(-4)}`;
  }

  function getAvailableModels(providerId = getActiveProviderId()) {
    const map = readJson(STORAGE.MODELS_MAP, {});
    return Array.isArray(map[providerId]) ? map[providerId] : [];
  }

  function setAvailableModels(models, providerId = getActiveProviderId()) {
    const map = readJson(STORAGE.MODELS_MAP, {});
    map[providerId] = Array.isArray(models) ? models : [];
    writeJson(STORAGE.MODELS_MAP, map);
  }

  function getModelOverride(providerId = getActiveProviderId()) {
    const map = readJson(STORAGE.OVERRIDES_MAP, {});
    return map[providerId] || "auto";
  }

  function setModelOverride(val, providerId = getActiveProviderId()) {
    const map = readJson(STORAGE.OVERRIDES_MAP, {});
    map[providerId] = val || "auto";
    writeJson(STORAGE.OVERRIDES_MAP, map);
  }

  function isContextEnabled() {
    try {
      const raw = window.localStorage.getItem(STORAGE.CONTEXT_ENABLED);
      return raw === null ? true : raw === "1";
    } catch {
      return true;
    }
  }

  function setContextEnabled(enabled) {
    try {
      window.localStorage.setItem(STORAGE.CONTEXT_ENABLED, enabled ? "1" : "0");
    } catch {
      // Ignore
    }
  }

  function isAutoFallbackEnabled() {
    try {
      const raw = window.localStorage.getItem(STORAGE.AUTO_FALLBACK);
      return raw === null ? true : raw === "1";
    } catch {
      return true;
    }
  }

  function setAutoFallbackEnabled(enabled) {
    try {
      window.localStorage.setItem(STORAGE.AUTO_FALLBACK, enabled ? "1" : "0");
    } catch {
      // Ignore
    }
  }

  function cooldownKey(providerId, modelId) {
    return `${providerId}::${modelId}`;
  }

  function getCooldowns() {
    const raw = readJson(STORAGE.COOLDOWNS, {});
    const now = Date.now();
    const active = {};
    let changed = false;
    for (const [k, entry] of Object.entries(raw || {})) {
      if (entry && typeof entry.until === "number" && entry.until > now) {
        active[k] = entry;
      } else {
        changed = true;
      }
    }
    if (changed) writeJson(STORAGE.COOLDOWNS, active);
    return active;
  }

  function setCooldown(providerId, modelId, untilMs, reason) {
    const current = getCooldowns();
    current[cooldownKey(providerId, modelId)] = { until: untilMs, reason: reason || "rate limit" };
    writeJson(STORAGE.COOLDOWNS, current);
  }

  function clearAllCooldowns() {
    writeJson(STORAGE.COOLDOWNS, {});
  }

  function getHistory() {
    const list = readJson(STORAGE.HISTORY + ":" + owner, []);
    return Array.isArray(list) ? list : [];
  }

  function saveHistory(list) {
    const trimmed = Array.isArray(list) ? list.slice(-MAX_STORED_MESSAGES) : [];
    writeJson(STORAGE.HISTORY + ":" + owner, trimmed);
  }

  function getNextMidnightPTMs() {
    try {
      const now = new Date();
      const fmt = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Los_Angeles",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      });
      const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
      const h = Number(parts.hour) % 24;
      const m = Number(parts.minute);
      const s = Number(parts.second);
      const secsLeftToday = 24 * 3600 - (h * 3600 + m * 60 + s);
      return Date.now() + Math.max(60, secsLeftToday + 30) * 1000;
    } catch {
      return Date.now() + 6 * 3600 * 1000;
    }
  }

  // --- Model Discovery & Priority Sorting ---
  function normalizeModelId(name) {
    return String(name || "").replace(/^models\//, "").trim();
  }

  function sortModelsByPriority(providerId, modelIds) {
    const priority = getProviderConfig(providerId).priority || [];
    const unique = [...new Set(modelIds.map(normalizeModelId).filter(Boolean))];
    const rankOf = (id) => {
      const exactIdx = priority.indexOf(id);
      if (exactIdx !== -1) return exactIdx;
      const prefixIdx = priority.findIndex((p) => id.startsWith(p));
      if (prefixIdx !== -1) return prefixIdx + 0.5;
      // Speed-first heuristic for newly discovered or unlisted models
      if (/flash-lite|nano|instant|8b|micro|turbo/i.test(id)) return 200;
      if (/mini|haiku|small|flash|fast|lite|nemo|9b|gemma/i.test(id)) return 300;
      if (/opus|reasoner|thinking|-r1\b|qwq|^o[134](-|$)/i.test(id)) return 950;
      if (/pro|sonnet|large|70b|405b|medium/i.test(id)) return 800;
      return 500;
    };
    return unique.sort((a, b) => {
      const ra = rankOf(a);
      const rb = rankOf(b);
      if (ra !== rb) return ra - rb;
      return a.localeCompare(b);
    });
  }

  function getEffectiveBaseUrl(providerId, explicitCustomUrl) {
    const cfg = getProviderConfig(providerId);
    if (providerId === "custom") {
      const raw = String(explicitCustomUrl || getCustomBaseUrl() || "").trim().replace(/\/+$/, "");
      const url = new URL(raw);
      const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
      if ((url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
          url.username || url.password || url.search || url.hash) {
        throw new Error("Use an HTTPS endpoint or local server without credentials or query parameters.");
      }
      return raw;
    }
    return cfg.baseUrl;
  }

  async function verifyAndFetchModels(providerId, apiKey, explicitCustomUrl) {
    const cfg = getProviderConfig(providerId);
    const cleanKey = String(apiKey || "").trim();
    if (!cleanKey) {
      throw new Error(`Please enter your ${cfg.name} API key.`);
    }

    const baseUrl = getEffectiveBaseUrl(providerId, explicitCustomUrl);
    if (!baseUrl) {
      throw new Error("Please enter a valid Base URL (e.g. https://api.example.com/v1).");
    }

    // 1. Google Gemini Native
    if (cfg.kind === "gemini") {
      let res;
      try {
        res = await providerFetch(`${baseUrl}/models?pageSize=100`, { method: "GET", headers: { "x-goog-api-key": cleanKey } });
      } catch {
        throw new Error("Network error reaching Google Gemini API. Check your internet connection.");
      }
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        const apiMsg = payload?.error?.message || `HTTP ${res.status}`;
        if (res.status === 400 || res.status === 401 || res.status === 403 || /API key not valid/i.test(apiMsg)) {
          throw new Error(`Invalid API key: ${apiMsg}`);
        }
        throw new Error(`Verification failed (${res.status}): ${apiMsg}`);
      }
      const usable = (Array.isArray(payload.models) ? payload.models : [])
        .filter((m) => {
          const id = normalizeModelId(m?.name);
          const methods = Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
          return id && /^gemini-/i.test(id) && methods.includes("generateContent") && !EXCLUDED_MODEL_PATTERNS.some((rx) => rx.test(id));
        })
        .map((m) => ({ id: normalizeModelId(m.name), displayName: m.displayName || normalizeModelId(m.name) }));

      const orderedIds = sortModelsByPriority("gemini", usable.map((m) => m.id));
      const dMap = new Map(usable.map((m) => [m.id, m.displayName]));
      const ordered = orderedIds.map((id) => ({ id, displayName: dMap.get(id) || id }));
      return ordered.length > 0 ? ordered : cfg.priority.slice(0, 8).map((id) => ({ id, displayName: id }));
    }

    // 2. Anthropic Native
    if (cfg.kind === "anthropic") {
      let res;
      try {
        res = await providerFetch(`${baseUrl}/models`, {
          method: "GET",
          headers: {
            "x-api-key": cleanKey,
            "anthropic-version": "2023-06-01",
            "anthropic-dangerous-direct-browser-access": "true",
          },
        });
      } catch {
        throw new Error("Network error reaching Anthropic API. Check your connection.");
      }
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        const apiMsg = payload?.error?.message || `HTTP ${res.status}`;
        if (res.status === 401 || res.status === 403) {
          throw new Error(`Invalid Anthropic API key: ${apiMsg}`);
        }
        throw new Error(`Verification failed (${res.status}): ${apiMsg}`);
      }
      const usable = (Array.isArray(payload.data) ? payload.data : [])
        .filter((m) => m?.id && !EXCLUDED_MODEL_PATTERNS.some((rx) => rx.test(m.id)))
        .map((m) => ({ id: m.id, displayName: m.display_name || m.id }));
      const orderedIds = sortModelsByPriority("anthropic", usable.map((m) => m.id));
      const dMap = new Map(usable.map((m) => [m.id, m.displayName]));
      const ordered = orderedIds.map((id) => ({ id, displayName: dMap.get(id) || id }));
      return ordered.length > 0 ? ordered : cfg.priority.map((id) => ({ id, displayName: id }));
    }

    // 3. OpenAI & OpenAI-Compatible (OpenAI, OpenRouter, Groq, DeepSeek, xAI, Mistral, Custom)
    const headers = { Authorization: `Bearer ${cleanKey}` };
    if (providerId === "openrouter") {
      headers["HTTP-Referer"] = window.location.origin;
      headers["X-Title"] = "P-lift";
    }

    let res;
    try {
      res = await providerFetch(`${baseUrl}/models`, { method: "GET", headers });
    } catch {
      throw new Error(`Network or CORS error reaching ${cfg.name} (${baseUrl}). Ensure the endpoint supports browser CORS.`);
    }

    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      const apiMsg = payload?.error?.message || payload?.message || `HTTP ${res.status}`;
      if (res.status === 401 || res.status === 403) {
        throw new Error(`Invalid ${cfg.name} API key: ${apiMsg}`);
      }
      // Some custom OpenAI-compatible proxies don't implement GET /models; allow saving if 404 on custom
      if (providerId === "custom" && res.status === 404) {
        const cm = getCustomModelId();
        return cm ? [{ id: cm, displayName: cm }] : [];
      }
      throw new Error(`Verification failed (${res.status}): ${apiMsg}`);
    }

    const rawList = Array.isArray(payload.data) ? payload.data : Array.isArray(payload.models) ? payload.models : [];
    const usable = rawList
      .filter((m) => {
        const id = normalizeModelId(m?.id || m?.name);
        if (!id) return false;
        if (EXCLUDED_MODEL_PATTERNS.some((rx) => rx.test(id))) return false;
        if (providerId === "openai" && !/^(gpt-|o\d|chatgpt-)/i.test(id)) return false;
        return true;
      })
      .map((m) => {
        const id = normalizeModelId(m.id || m.name);
        return { id, displayName: m.name && m.name !== id ? m.name : id };
      });

    const orderedIds = sortModelsByPriority(providerId, usable.map((m) => m.id));
    const dMap = new Map(usable.map((m) => [m.id, m.displayName]));
    const ordered = orderedIds.slice(0, 120).map((id) => ({ id, displayName: dMap.get(id) || id }));
    if (ordered.length > 0) return ordered;
    return cfg.priority.map((id) => ({ id, displayName: id }));
  }

  function getWaterfallCandidates(providerId = getActiveProviderId()) {
    const cached = getAvailableModels(providerId).map((m) => m.id);
    if (providerId === "custom") {
      const customModel = getCustomModelId();
      if (customModel && !cached.includes(customModel)) {
        return [customModel, ...cached];
      }
    }
    if (cached.length > 0) {
      return sortModelsByPriority(providerId, cached);
    }
    return [...(getProviderConfig(providerId).priority || [])];
  }

  // --- Safe Markdown Renderer ---
  function formatInline(text) {
    let out = escapeHtml(text);
    out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
    out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    out = out.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, "$1<em>$2</em>");
    return out;
  }

  function renderMarkdown(md) {
    const text = String(md || "").replace(/\r\n/g, "\n").trim();
    if (!text) return "";

    const codeBlocks = [];
    const withPlaceholders = text.replace(/```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g, (_, _lang, code) => {
      const token = `__CODE_BLOCK_${codeBlocks.length}__`;
      codeBlocks.push(`<pre><code>${escapeHtml(code.replace(/\n$/, ""))}</code></pre>`);
      return `\n${token}\n`;
    });

    const lines = withPlaceholders.split("\n");
    const html = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();
      if (!trimmed) {
        i++;
        continue;
      }

      const cbMatch = trimmed.match(/^__CODE_BLOCK_(\d+)__$/);
      if (cbMatch) {
        html.push(codeBlocks[Number(cbMatch[1])]);
        i++;
        continue;
      }

      if (
        trimmed.includes("|") &&
        i + 1 < lines.length &&
        /^\s*\|?[\s:-]+\|[\s|:-]+\|?\s*$/.test(lines[i + 1])
      ) {
        const parseRow = (rowLine) =>
          rowLine
            .trim()
            .replace(/^\|/, "")
            .replace(/\|$/, "")
            .split("|")
            .map((cell) => cell.trim());

        const headers = parseRow(line);
        i += 2;
        const bodyRows = [];
        while (i < lines.length && lines[i].trim().includes("|")) {
          bodyRows.push(parseRow(lines[i]));
          i++;
        }
        const thead = `<thead><tr>${headers.map((h) => `<th>${formatInline(h)}</th>`).join("")}</tr></thead>`;
        const tbody = `<tbody>${bodyRows
          .map((r) => `<tr>${headers.map((_, idx) => `<td>${formatInline(r[idx] || "")}</td>`).join("")}</tr>`)
          .join("")}</tbody>`;
        html.push(`<div class="ai-md-table-wrap"><table>${thead}${tbody}</table></div>`);
        continue;
      }

      const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (hMatch) {
        const level = hMatch[1].length <= 2 ? "h3" : "h4";
        html.push(`<${level}>${formatInline(hMatch[2])}</${level}>`);
        i++;
        continue;
      }

      if (/^[-*•]\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
          items.push(`<li>${formatInline(lines[i].replace(/^\s*[-*•]\s+/, ""))}</li>`);
          i++;
        }
        html.push(`<ul>${items.join("")}</ul>`);
        continue;
      }

      if (/^\d+[.)]\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
          items.push(`<li>${formatInline(lines[i].replace(/^\s*\d+[.)]\s+/, ""))}</li>`);
          i++;
        }
        html.push(`<ol>${items.join("")}</ol>`);
        continue;
      }

      const paraLines = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^__CODE_BLOCK_\d+__$/.test(lines[i].trim()) &&
        !/^(#{1,4})\s+/.test(lines[i].trim()) &&
        !/^\s*[-*•]\s+/.test(lines[i]) &&
        !/^\s*\d+[.)]\s+/.test(lines[i]) &&
        !(
          lines[i].includes("|") &&
          i + 1 < lines.length &&
          /^\s*\|?[\s:-]+\|[\s|:-]+\|?\s*$/.test(lines[i + 1])
        )
      ) {
        paraLines.push(formatInline(lines[i].trim()));
        i++;
      }
      if (paraLines.length > 0) {
        html.push(`<p>${paraLines.join("<br>")}</p>`);
      }
    }

    return html.join("");
  }

  // --- UI Helpers ---
  function setStatusBox(el, text, kind) {
    if (!el) return;
    el.classList.remove("is-error", "is-success");
    if (!text) {
      el.hidden = true;
      el.textContent = "";
      return;
    }
    el.hidden = false;
    el.textContent = text;
    if (kind === "error") el.classList.add("is-error");
    if (kind === "success") el.classList.add("is-success");
  }

  function updateProviderLabels(providerId = getActiveProviderId()) {
    const cfg = getProviderConfig(providerId);
    const isCustom = providerId === "custom";

    if (dom.gateProviderSelect) dom.gateProviderSelect.value = providerId;
    if (dom.settingsProviderSelect) dom.settingsProviderSelect.value = providerId;
    if (dom.gateCustomUrlWrap) dom.gateCustomUrlWrap.hidden = !isCustom;
    if (dom.settingsCustomUrlWrap) dom.settingsCustomUrlWrap.hidden = !isCustom;

    if (dom.gateCustomUrlInput) dom.gateCustomUrlInput.value = getCustomBaseUrl();
    if (dom.settingsCustomUrlInput) dom.settingsCustomUrlInput.value = getCustomBaseUrl();
    if (dom.settingsCustomModelInput) dom.settingsCustomModelInput.value = getCustomModelId();

    if (dom.gateKeyLabel) dom.gateKeyLabel.textContent = cfg.keyLabel;
    if (dom.gateKeyInput) dom.gateKeyInput.placeholder = cfg.placeholder;
    if (dom.settingsKeyLabel) dom.settingsKeyLabel.textContent = cfg.keyLabel;

    if (dom.tutorialSummaryText) dom.tutorialSummaryText.textContent = cfg.tutorialSummary;
    if (dom.tutorialSteps) {
      dom.tutorialSteps.innerHTML = cfg.tutorialSteps.map((s) => `<li>${s}</li>`).join("");
    }
  }

  function updateHeaderBadges(fallbackMsg) {
    if (dom.fallbackPill) {
      if (fallbackMsg) {
        dom.fallbackPill.textContent = fallbackMsg;
        dom.fallbackPill.hidden = false;
      } else {
        dom.fallbackPill.textContent = "";
        dom.fallbackPill.hidden = true;
      }
    }
  }

  function updateContextStrip() {
    const on = isContextEnabled();
    if (dom.contextStrip) dom.contextStrip.classList.toggle("is-off", !on);
    if (dom.contextStripText) {
      dom.contextStripText.textContent = on
        ? "P-lift context active · splits, e1RMs, weight & macros synced"
        : "P-lift context paused · enable in AI Coach Settings to include your logs";
    }
    if (dom.settingsContextToggle) {
      dom.settingsContextToggle.checked = on;
    }
  }

  function populateModelDropdown(providerId = getActiveProviderId()) {
    if (!dom.settingsModelSelect) return;
    const rawModels = getAvailableModels(providerId);
    const displayMap = new Map(rawModels.map((m) => [m.id, m.displayName || m.id]));
    const sortedIds = sortModelsByPriority(providerId, rawModels.map((m) => m.id));
    const models = sortedIds.map((id) => ({ id, displayName: displayMap.get(id) || id }));
    const current = getModelOverride(providerId);

    dom.settingsModelSelect.innerHTML = "";
    const autoOpt = document.createElement("option");
    autoOpt.value = "auto";
    autoOpt.textContent = "Auto (Fastest Available with Fallback)";
    dom.settingsModelSelect.appendChild(autoOpt);

    if (providerId === "custom" && getCustomModelId()) {
      const cm = getCustomModelId();
      if (!models.some((m) => m.id === cm)) {
        const opt = document.createElement("option");
        opt.value = cm;
        opt.textContent = `${cm} (Custom)`;
        dom.settingsModelSelect.appendChild(opt);
      }
    }

    models.forEach((m) => {
      const opt = document.createElement("option");
      opt.value = m.id;
      opt.textContent = m.displayName && m.displayName !== m.id ? `${m.id} (${m.displayName})` : m.id;
      dom.settingsModelSelect.appendChild(opt);
    });

    const hasCurrent = [...dom.settingsModelSelect.options].some((o) => o.value === current);
    dom.settingsModelSelect.value = hasCurrent ? current : "auto";
  }

  function syncSettingsPanel() {
    const providerId = getActiveProviderId();
    const key = getApiKey(providerId);
    const bridge = getBridge();
    updateProviderLabels(providerId);
    if (dom.settingsShowTabToggle && bridge) {
      dom.settingsShowTabToggle.checked = bridge.isAiTabVisible();
    }
    if (dom.settingsKeyInput) {
      dom.settingsKeyInput.value = "";
      dom.settingsKeyInput.placeholder = maskApiKey(key, providerId);
    }
    populateModelDropdown(providerId);
    updateContextStrip();
    if (dom.settingsAutoFallbackToggle) {
      dom.settingsAutoFallbackToggle.checked = isAutoFallbackEnabled();
    }
  }

  const MAX_PROMPT_LINES = 5;

  function syncPromptInput() {
    const el = dom.promptInput;
    if (!el) return;

    if (dom.promptWrap) {
      dom.promptWrap.dataset.replicatedValue = el.value || el.placeholder || "";
    }

    el.style.removeProperty("height");

    const prevScrollTop = el.scrollTop;
    const wasScrollable = el.classList.contains("is-scrollable");
    if (wasScrollable) {
      el.classList.remove("is-scrollable");
    }

    const cs = window.getComputedStyle(el);
    const lineHeight = parseFloat(cs.lineHeight) || 24;
    const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    const maxInnerHeight = lineHeight * MAX_PROMPT_LINES + padY;

    const hasUserText = el.value.length > 0;
    const exceedsFiveLines =
      hasUserText && el.scrollHeight > Math.max(el.clientHeight, maxInnerHeight) + 2;

    el.classList.toggle("is-scrollable", exceedsFiveLines);

    if (exceedsFiveLines) {
      if (wasScrollable) el.scrollTop = prevScrollTop;
    } else {
      el.scrollTop = 0;
    }
  }

  function syncGateOrChat() {
    const providerId = getActiveProviderId();
    const hasKey = Boolean(getApiKey(providerId));
    if (dom.gateCard) dom.gateCard.hidden = hasKey;
    if (dom.chatShell) dom.chatShell.hidden = !hasKey;
    if (dom.clearChatHeaderBtn) {
      dom.clearChatHeaderBtn.hidden = !hasKey || getHistory().length === 0;
    }
    updateHeaderBadges("");
    syncSettingsPanel();
    if (hasKey) {
      renderMessages();
      requestAnimationFrame(syncPromptInput);
    }
  }

  function scrollMessagesToBottom() {
    if (!dom.messages) return;
    requestAnimationFrame(() => {
      dom.messages.scrollTop = dom.messages.scrollHeight;
    });
  }

  function appendErrorMessage(text, actions) {
    if (!dom.messages) return;
    const wrap = document.createElement("div");
    wrap.className = "ai-msg is-assistant is-error";
    const bubble = document.createElement("div");
    bubble.className = "ai-msg-bubble";
    bubble.textContent = text;

    if (Array.isArray(actions) && actions.length > 0) {
      const row = document.createElement("div");
      row.className = "ai-error-actions";
      actions.forEach((act) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn btn-ghost btn-xs";
        btn.textContent = act.label;
        btn.addEventListener("click", act.onClick);
        row.appendChild(btn);
      });
      bubble.appendChild(row);
    }

    wrap.appendChild(bubble);
    dom.messages.appendChild(wrap);
    scrollMessagesToBottom();
  }

  // --- Action & json-plift-split Block Extraction ---
  function extractPliftActions(rawText) {
    const actions = [];
    const splitBlocks = [];

    // 1. Extract ```json-plift-split ... ``` blocks (hiding raw JSON from chat prose)
    let cleaned = String(rawText || "").replace(/```json-plift-split\s*\n?([\s\S]*?)```/gi, (_, jsonStr) => {
      const rawJson = String(jsonStr || "").trim();
      try {
        const parsed = JSON.parse(rawJson);
        splitBlocks.push({ rawJson, parsed, parseError: "" });
      } catch (e) {
        splitBlocks.push({ rawJson, parsed: null, parseError: e?.message || "Invalid JSON syntax." });
      }
      return "";
    });

    // Also strip any still-streaming incomplete ```json-plift-split fence so raw JSON never flickers mid-stream
    cleaned = cleaned.replace(/```json-plift-split[\s\S]*$/i, "");

    // 2. Extract ```plift-action ... ``` blocks (calorie plans or legacy split actions)
    cleaned = cleaned.replace(/```plift-action\s*\n?([\s\S]*?)```/gi, (_, jsonStr) => {
      try {
        const parsed = JSON.parse(jsonStr.trim());
        if (parsed && (parsed.action === "apply_split" || parsed.action === "apply_calorie_plan")) {
          actions.push(parsed);
          return "";
        }
      } catch {
        // Ignore malformed JSON block
      }
      return "";
    });

    cleaned = cleaned.replace(/```plift-action[\s\S]*$/i, "");

    return { cleanText: cleaned.trim(), actions, splitBlocks };
  }

  function downloadJsonFile(filename, jsonString) {
    try {
      const blob = new Blob([jsonString], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      notify("Could not download JSON file.");
    }
  }

  function buildSplitReadyCard(block, msg) {
    if (block.parseError || (msg && msg.splitStatus === "invalid")) {
      const errCard = document.createElement("div");
      errCard.className = "ai-split-error-card";
      const errMsg = (msg && msg.splitError) || block.parseError || "Could not validate split JSON.";
      errCard.innerHTML = `
        <strong>Split JSON Validation Failed (Current Split Kept Safe)</strong>
        <span>${escapeHtml(errMsg)}</span>
        <div class="ai-action-footer">
          <button type="button" class="btn btn-primary btn-xs ai-regen-split-btn">Regenerate Split JSON</button>
          <button type="button" class="btn btn-ghost btn-xs ai-toggle-raw-btn">View Raw JSON</button>
        </div>
        <pre class="ai-raw-json" hidden><code>${escapeHtml(block.rawJson || "")}</code></pre>
      `;
      errCard.querySelector(".ai-regen-split-btn")?.addEventListener("click", () => {
        if (isGenerating) return;
        handleSendMessage(
          `The previous json-plift-split block failed validation (${errMsg}). Please regenerate ONLY the corrected, valid \`\`\`json-plift-split\`\`\` JSON matching the exact P-lift schema.`
        );
      });
      const rawPre = errCard.querySelector(".ai-raw-json");
      const rawBtn = errCard.querySelector(".ai-toggle-raw-btn");
      rawBtn?.addEventListener("click", () => {
        const show = rawPre.hidden;
        rawPre.hidden = !show;
        rawBtn.textContent = show ? "Hide Raw JSON" : "View Raw JSON";
      });
      return errCard;
    }

    const data = block.parsed || {};
    const days = Array.isArray(data.days) ? data.days : [];
    const trainDays = days.filter((d) => !d.isRest);
    const totalEx = trainDays.reduce((sum, d) => sum + (Array.isArray(d.exercises) ? d.exercises.length : 0), 0);
    const modeLabel = data.repeatMode === "weekly" ? "Weekly" : "Rolling";
    const splitName = data.splitName || "Custom Split";
    const prettyJson = JSON.stringify(data, null, 2);

    const card = document.createElement("div");
    card.className = "ai-action-card is-applied";
    card.innerHTML = `
      <div class="ai-action-head">
        <span class="ai-action-kicker">WORKOUT SPLIT READY &middot; APPLIED ✓</span>
        <strong class="ai-action-title">${escapeHtml(splitName)}</strong>
        <span class="ai-action-sub">${trainDays.length} training day${trainDays.length === 1 ? "" : "s"}/wk (${days.length} day cycle) &middot; ${totalEx} exercises &middot; ${modeLabel}</span>
      </div>
      <div class="ai-action-pills">
        ${days
          .slice(0, 7)
          .map((d) => {
            const exCount = Array.isArray(d.exercises) ? d.exercises.length : 0;
            const label = d.isRest ? `${d.name || "Rest"}` : `${d.name || "Day"} (${exCount} ex)`;
            return `<span class="ai-action-pill${d.isRest ? " is-rest" : ""}">${escapeHtml(label)}</span>`;
          })
          .join("")}
      </div>
      <div class="ai-action-footer">
        <button type="button" class="btn btn-primary btn-xs ai-view-split-btn">View Split</button>
        <button type="button" class="btn btn-ghost btn-xs ai-undo-split-btn">Undo</button>
        <button type="button" class="btn btn-ghost btn-xs ai-toggle-raw-btn">View Raw JSON</button>
        <button type="button" class="btn btn-ghost btn-xs ai-download-json-btn">Download .json</button>
      </div>
      <pre class="ai-raw-json" hidden><code>${escapeHtml(prettyJson)}</code></pre>
    `;

    card.querySelector(".ai-view-split-btn")?.addEventListener("click", () => {
      getBridge()?.navigateToTab("split");
    });

    const undoBtn = card.querySelector(".ai-undo-split-btn");
    undoBtn?.addEventListener("click", () => {
      const res = getBridge()?.undoSplitBackup?.();
      if (res && res.ok) {
        card.classList.remove("is-applied");
        undoBtn.textContent = "Undone";
        undoBtn.disabled = true;
      }
    });

    const rawPre = card.querySelector(".ai-raw-json");
    const rawBtn = card.querySelector(".ai-toggle-raw-btn");
    rawBtn?.addEventListener("click", () => {
      const show = rawPre.hidden;
      rawPre.hidden = !show;
      rawBtn.textContent = show ? "Hide Raw JSON" : "View Raw JSON";
    });

    card.querySelector(".ai-download-json-btn")?.addEventListener("click", () => {
      const slug = splitName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "plift-split";
      downloadJsonFile(`${slug}.json`, prettyJson);
    });

    return card;
  }

  function buildActionCard(actionObj) {
    const card = document.createElement("div");
    card.className = "ai-action-card";

    if (actionObj.action === "apply_split") {
      const days = Array.isArray(actionObj.days) ? actionObj.days : [];
      const trainDays = days.filter((d) => !d.isRest && !/^rest$/i.test(String(d.name || "").trim()));
      const totalEx = trainDays.reduce((sum, d) => sum + (Array.isArray(d.exercises) ? d.exercises.length : 0), 0);
      const modeLabel = actionObj.repeatMode === "weekly" ? "Weekly" : "Rolling";

      card.innerHTML = `
        <div class="ai-action-head">
          <span class="ai-action-kicker">P-LIFT SPLIT READY</span>
          <strong class="ai-action-title">${escapeHtml(actionObj.splitName || "Custom Split")}</strong>
          <span class="ai-action-sub">${days.length} days (${trainDays.length} train, ${days.length - trainDays.length} rest) &middot; ${totalEx} exercises &middot; ${modeLabel}</span>
        </div>
        <div class="ai-action-pills">
          ${days
            .slice(0, 7)
            .map((d) => {
              const exCount = Array.isArray(d.exercises) ? d.exercises.length : 0;
              const label = d.isRest ? `${d.name || "Rest"}` : `${d.name || "Day"} (${exCount} ex)`;
              return `<span class="ai-action-pill${d.isRest ? " is-rest" : ""}">${escapeHtml(label)}</span>`;
            })
            .join("")}
        </div>
        <div class="ai-action-footer">
          <button type="button" class="btn btn-primary btn-xs ai-apply-btn">Apply Split to P-lift</button>
          <button type="button" class="btn btn-ghost btn-xs ai-jump-btn" hidden>Open Gym Split</button>
        </div>
      `;

      const applyBtn = card.querySelector(".ai-apply-btn");
      const jumpBtn = card.querySelector(".ai-jump-btn");
      applyBtn.addEventListener("click", () => {
        try {
          getBridge()?.applySplit(actionObj);
          card.classList.add("is-applied");
          applyBtn.textContent = "Applied ✓";
          applyBtn.disabled = true;
          jumpBtn.hidden = false;
        } catch (err) {
          notify(err.message || "Could not apply split.");
        }
      });
      jumpBtn.addEventListener("click", () => getBridge()?.navigateToTab("split"));
      return card;
    }

    if (actionObj.action === "apply_calorie_plan") {
      const target = Number(actionObj.customTarget) || 0;
      const pPct = Math.max(10, Math.min(80, Math.round(Number(actionObj.proteinPct) || 30)));
      const cPct = Math.max(10, Math.min(90 - pPct, Math.round(Number(actionObj.carbsPct) || 45)));
      const fPct = Math.max(10, 100 - pPct - cPct);
      const pGrams = target ? Math.round((target * (pPct / 100)) / 4) : 0;
      const cGrams = target ? Math.round((target * (cPct / 100)) / 4) : 0;
      const fGrams = target ? Math.round((target * (fPct / 100)) / 9) : 0;
      const deltaNum = Number(actionObj.goalDelta);
      const deltaStr = Number.isFinite(deltaNum) && deltaNum !== 0 ? `${deltaNum > 0 ? "+" : ""}${deltaNum} kcal/day` : "Maintenance";

      card.innerHTML = `
        <div class="ai-action-head">
          <span class="ai-action-kicker">CALORIE &amp; MACRO PLAN</span>
          <strong class="ai-action-title">${escapeHtml(actionObj.title || "Personalized Intake Plan")}</strong>
          <span class="ai-action-sub">${target ? `${target.toLocaleString()} kcal / day` : "Calculated from BMR"} &middot; ${escapeHtml(deltaStr)}${actionObj.goalWeight ? ` &middot; Goal ${escapeHtml(String(actionObj.goalWeight))}` : ""}</span>
        </div>
        <div class="ai-action-metrics">
          <div class="ai-action-metric"><span>Protein</span><strong>${pGrams ? `${pGrams}g` : `${pPct}%`}</strong><small>${pPct}%</small></div>
          <div class="ai-action-metric"><span>Carbs</span><strong>${cGrams ? `${cGrams}g` : `${cPct}%`}</strong><small>${cPct}%</small></div>
          <div class="ai-action-metric"><span>Fats</span><strong>${fGrams ? `${fGrams}g` : `${fPct}%`}</strong><small>${fPct}%</small></div>
        </div>
        <div class="ai-action-footer">
          <button type="button" class="btn btn-primary btn-xs ai-apply-btn">Apply Calorie Plan</button>
          <button type="button" class="btn btn-ghost btn-xs ai-jump-btn" hidden>Open Calories</button>
        </div>
      `;

      const applyBtn = card.querySelector(".ai-apply-btn");
      const jumpBtn = card.querySelector(".ai-jump-btn");
      applyBtn.addEventListener("click", () => {
        try {
          getBridge()?.applyCaloriePlan(actionObj);
          card.classList.add("is-applied");
          applyBtn.textContent = "Applied ✓";
          applyBtn.disabled = true;
          jumpBtn.hidden = false;
        } catch (err) {
          notify(err.message || "Could not apply calorie plan.");
        }
      });
      jumpBtn.addEventListener("click", () => getBridge()?.navigateToTab("calories"));
      return card;
    }

    return null;
  }

  function renderMessages() {
    if (!dom.messages) return;
    const history = getHistory();
    dom.messages.innerHTML = "";

    if (dom.clearChatHeaderBtn) {
      dom.clearChatHeaderBtn.hidden = !getApiKey() || history.length === 0;
    }

    if (history.length === 0) {
      const empty = document.createElement("div");
      empty.className = "ai-empty-state";
      empty.innerHTML = `
        <h3>Your P-lift Strength &amp; Nutrition Coach</h3>
        <p>Ask me to build and apply a custom workout split, generate a personalized calorie &amp; macro plan, analyze your lifts, or answer any question about P-lift.</p>
      `;
      dom.messages.appendChild(empty);
      if (dom.starterWrap) dom.starterWrap.hidden = false;
      return;
    }

    if (dom.starterWrap) dom.starterWrap.hidden = true;

    history.forEach((msg) => {
      const row = document.createElement("div");
      row.className = `ai-msg ${msg.role === "user" ? "is-user" : "is-assistant"}`;

      const bubble = document.createElement("div");
      bubble.className = "ai-msg-bubble";
      if (msg.role === "user") {
        bubble.textContent = msg.text;
      } else {
        bubble.classList.add("ai-md");
        if (msg.thought && msg.thought.trim()) {
          const det = document.createElement("details");
          det.className = "ai-thinking-details";
          det.innerHTML = `<summary>View thinking</summary><div class="ai-thinking-body">${escapeHtml(msg.thought.trim())}</div>`;
          bubble.appendChild(det);
        }
        const { cleanText, actions, splitBlocks } = extractPliftActions(msg.text);
        if (cleanText) {
          const mdDiv = document.createElement("div");
          mdDiv.innerHTML = renderMarkdown(cleanText);
          bubble.appendChild(mdDiv);
        }
        splitBlocks.forEach((blk) => {
          bubble.appendChild(buildSplitReadyCard(blk, msg));
        });
        actions.forEach((act) => {
          const card = buildActionCard(act);
          if (card) bubble.appendChild(card);
        });
        if (msg.paused) {
          bubble.appendChild(buildPausedBanner(msg, history.indexOf(msg)));
        }
      }
      row.appendChild(bubble);

      if (msg.role === "assistant" && (msg.modelChain || msg.model)) {
        const meta = document.createElement("div");
        meta.className = "ai-msg-meta";
        const speedStr = Number.isFinite(msg.elapsedMs) && msg.elapsedMs > 0
          ? ` · ${(msg.elapsedMs / 1000).toFixed(1)}s`
          : "";
        meta.textContent = `${msg.modelChain || msg.model}${speedStr}`;
        row.appendChild(meta);
      }
      dom.messages.appendChild(row);
    });

    scrollMessagesToBottom();
  }

  // --- Smart Text Stitching & Continuation Helpers ---
  function stitchContinuation(existing, addition) {
    const prev = String(existing || "");
    let next = String(addition || "");
    if (!prev) return next;
    if (!next) return prev;

    // 1. If existing text is inside an open fenced code block and continuation re-opens a fence, strip the duplicate opening fence
    const fenceCount = (prev.match(/```/g) || []).length;
    if (fenceCount % 2 === 1) {
      next = next.replace(/^\s*```[a-zA-Z0-9_-]*\r?\n/, "");
    }

    // 2. Deduplicate overlapping seam (if the new model repeated the tail of partialText)
    const maxOverlap = Math.min(90, prev.length, next.length);
    for (let len = maxOverlap; len >= 12; len--) {
      const tail = prev.slice(-len);
      if (next.startsWith(tail)) {
        next = next.slice(len);
        break;
      }
      const trimmedNext = next.trimStart();
      if (trimmedNext.startsWith(tail)) {
        next = trimmedNext.slice(len);
        break;
      }
    }

    if (!next) return prev;
    if (/\s$/.test(prev) && /^\s/.test(next)) {
      next = next.replace(/^[ \t]+/, "");
    }
    return prev + next;
  }

  function buildPausedBanner(msg, msgIndex) {
    const banner = document.createElement("div");
    banner.className = "ai-paused-banner";
    const textEl = document.createElement("div");
    textEl.textContent = msg.pauseMessage || "Response paused — quota reached across available models.";
    banner.appendChild(textEl);

    const actionsRow = document.createElement("div");
    actionsRow.className = "ai-paused-actions";

    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "btn btn-primary btn-xs";
    retryBtn.textContent = "Retry / Continue";
    retryBtn.addEventListener("click", () => {
      if (isGenerating) return;
      resumePausedMessage(msgIndex, false);
    });
    actionsRow.appendChild(retryBtn);

    if (msg.canFallbackNext) {
      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "btn btn-ghost btn-xs";
      nextBtn.textContent = "Continue with next available model";
      nextBtn.addEventListener("click", () => {
        if (isGenerating) return;
        resumePausedMessage(msgIndex, true);
      });
      actionsRow.appendChild(nextBtn);
    }

    banner.appendChild(actionsRow);
    return banner;
  }

  // --- Multi-Provider Streaming Inference Adapters ---
  function detectTurnIntent(history) {
    let lastUserText = "";
    for (let i = history.length - 1; i >= 0; i--) {
      if (history[i]?.role === "user" && history[i].text) {
        lastUserText = String(history[i].text);
        break;
      }
    }
    const wantsSplit = /\b(split|routine|program|schedule|plan|ppl|upper|lower|bro\s*split|full\s*body|push\s*pull|days?\s+a\s+week|build\s+me|create\s+a|design\s+a|make\s+me\s+a|update\s+my\s+split|change\s+my\s+split|new\s+split|workout\s+plan)\b/i.test(lastUserText);
    const wantsCalories = /\b(calori|kcal|macro|protein|carb|fat|cut|cutting|bulk|bulking|recomp|deficit|surplus|tdee|bmr|maintenance|diet|nutrition|lose\s+weight|gain\s+weight|shred|lean)\b/i.test(lastUserText);
    const wantsAppHelp = /\b(tab|p-?lift|calendar|streak|setting|settings|export|import|backup|share|radar|lock|ring|theme|gradient|3d|anatomy|how\s+do\s+i|where\s+is|tutorial|undo)\b/i.test(lastUserText);
    return {
      wantsSplit,
      wantsCalories,
      wantsAppHelp,
      maxTokens: wantsSplit ? 2048 : wantsCalories ? 1100 : 768,
    };
  }

  function compactHistoryText(text, isLatestUser) {
    const raw = String(text || "");
    if (isLatestUser) return raw;
    let compacted = raw
      .replace(/```json-plift-split[\s\S]*?```/gi, "[Applied P-lift workout split]")
      .replace(/```plift-action[\s\S]*?```/gi, "[Applied P-lift calorie plan]");
    if (compacted.length > 700) {
      compacted = compacted.slice(0, 680).trimEnd() + "…";
    }
    return compacted;
  }

  function buildSystemPrompt(handoffState, intent, cachedContextSummary) {
    const sections = [COACH_BASE_INSTRUCTION];
    if (intent?.wantsAppHelp) sections.push(COACH_APP_GUIDE_SNIPPET);
    if (intent?.wantsSplit) sections.push(COACH_SPLIT_SCHEMA_SNIPPET);
    if (intent?.wantsCalories) sections.push(COACH_CALORIE_SCHEMA_SNIPPET);

    if (isContextEnabled()) {
      const summary = cachedContextSummary !== undefined ? cachedContextSummary : (getBridge()?.getContextSummary?.() || "");
      if (summary) {
        sections.push(`--- USER P-LIFT CONTEXT ---\n${summary}`);
      }
    }
    if (handoffState && (handoffState.partialText || handoffState.partialThought)) {
      let handoffBlock =
        "--- SEAMLESS HANDOFF ---\n" +
        "Continue seamlessly from the EXACT character where the previous output stopped. Do NOT repeat text or opening code fences, and do NOT mention switching models.";
      if (handoffState.partialThought) {
        handoffBlock += `\n[Prior notes]\n${handoffState.partialThought.trim().slice(-900)}`;
      }
      sections.push(handoffBlock);
    }
    return sections.join("\n\n");
  }

  function buildTurnMessages(history, handoffState) {
    const isHandoff = Boolean(handoffState && handoffState.partialText);
    const limit = isHandoff ? MAX_HANDOFF_HISTORY : MAX_CONTEXT_MESSAGES;
    const slice = history.slice(-limit);
    const recent = slice.map((m, idx) => {
      const isLatestUser = !isHandoff && idx === slice.length - 1 && m.role === "user";
      return {
        role: m.role === "assistant" ? "assistant" : "user",
        text: compactHistoryText(m.text, isLatestUser),
      };
    });
    if (isHandoff) {
      recent.push({ role: "assistant", text: handoffState.partialText });
      recent.push({
        role: "user",
        text: "Continue seamlessly from the exact character where your previous message stopped. Do not repeat anything already written.",
      });
    }
    return recent;
  }

  async function readSseStream(response, onDataLine) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let interrupted = false;

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || "";
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line || !line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          onDataLine(payload);
        }
      }
      if (buffer.trim().startsWith("data:")) {
        const payload = buffer.trim().slice(5).trim();
        if (payload && payload !== "[DONE]") onDataLine(payload);
      }
    } catch {
      interrupted = true;
    }
    return { interrupted };
  }

  async function streamProviderModel(providerId, apiKey, modelId, systemPrompt, messages, onChunk, maxTokens = 1024) {
    const cfg = getProviderConfig(providerId);
    const baseUrl = getEffectiveBaseUrl(providerId);
    if (!baseUrl) {
      throw Object.assign(new Error("Missing Base URL for custom provider."), { code: "NO_URL" });
    }

    let textAcc = "";
    let thoughtAcc = "";
    let finishReason = "";

    // 1. Google Gemini Native SSE Streaming (zero-thinking fast path with automatic retry fallback)
    if (cfg.kind === "gemini") {
      const url = `${baseUrl}/models/${encodeURIComponent(modelId)}:streamGenerateContent?alt=sse`;
      const contents = messages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.text }],
      }));

      const shouldDisableThinking =
        !MODELS_REJECTING_THINKING_CONFIG.has(modelId) &&
        !/pro|carbon|argon|neon/i.test(modelId) &&
        /gemini-(2\.5|3|4)/i.test(modelId);

      const sendGeminiRequest = async (includeThinkingZero) => {
        const generationConfig = {
          temperature: 0.55,
          maxOutputTokens: maxTokens,
        };
        if (includeThinkingZero) {
          generationConfig.thinkingConfig = { thinkingBudget: 0 };
        }
        try {
          return await providerFetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body: JSON.stringify({
              system_instruction: { parts: [{ text: systemPrompt }] },
              contents,
              generationConfig,
            }),
          });
        } catch {
          throw Object.assign(new Error("Network error contacting Google Gemini API."), { code: "NETWORK" });
        }
      };

      let res = await sendGeminiRequest(shouldDisableThinking);
      if (!res.ok && res.status === 400 && shouldDisableThinking) {
        const errData = await res.json().catch(() => ({}));
        const errMsg = errData?.error?.message || "";
        if (/thinking/i.test(errMsg)) {
          MODELS_REJECTING_THINKING_CONFIG.add(modelId);
          res = await sendGeminiRequest(false);
        } else {
          throw Object.assign(new Error(errMsg || "HTTP 400"), { status: 400, apiMessage: errMsg || "HTTP 400" });
        }
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const msg = data?.error?.message || `HTTP ${res.status}`;
        throw Object.assign(new Error(msg), { status: res.status, apiMessage: msg });
      }
      if (!res.body || typeof res.body.getReader !== "function") {
        const data = await res.json().catch(() => ({}));
        const cand = data?.candidates?.[0];
        finishReason = cand?.finishReason || "";
        (cand?.content?.parts || []).forEach((p) => {
          if (typeof p.text !== "string") return;
          if (p.thought === true) thoughtAcc += p.text;
          else textAcc += p.text;
        });
        if (textAcc || thoughtAcc) onChunk(textAcc, thoughtAcc);
        return { text: textAcc, thought: thoughtAcc, finishReason, interrupted: false };
      }

      const { interrupted } = await readSseStream(res, (payload) => {
        try {
          const parsed = JSON.parse(payload);
          const cand = parsed?.candidates?.[0];
          if (cand?.finishReason) finishReason = cand.finishReason;
          const parts = cand?.content?.parts || [];
          let changed = false;
          for (const p of parts) {
            if (typeof p.text !== "string" || !p.text) continue;
            if (p.thought === true) {
              thoughtAcc += p.text;
              changed = true;
            } else {
              textAcc += p.text;
              changed = true;
            }
          }
          if (changed) onChunk(textAcc, thoughtAcc);
        } catch {
          // Skip malformed SSE frame
        }
      });

      return {
        text: textAcc,
        thought: thoughtAcc,
        finishReason: interrupted && !finishReason ? "STREAM_CUTOFF" : finishReason,
        interrupted,
      };
    }

    // 2. Anthropic Native SSE Streaming
    if (cfg.kind === "anthropic") {
      const anthMessages = messages.map((m) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.text,
      }));
      let res;
      try {
        res = await providerFetch(`${baseUrl}/messages`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": apiKey,
            "anthropic-version": "2023-06-01",
            "anthropic-dangerous-direct-browser-access": "true",
          },
          body: JSON.stringify({
            model: modelId,
            max_tokens: maxTokens,
            temperature: 0.55,
            stream: true,
            system: systemPrompt,
            messages: anthMessages,
          }),
        });
      } catch {
        throw Object.assign(new Error("Network error contacting Anthropic API."), { code: "NETWORK" });
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const msg = data?.error?.message || `HTTP ${res.status}`;
        throw Object.assign(new Error(msg), { status: res.status, apiMessage: msg });
      }

      const { interrupted } = await readSseStream(res, (payload) => {
        try {
          const ev = JSON.parse(payload);
          if (ev.type === "content_block_delta") {
            if (ev.delta?.type === "thinking_delta" && ev.delta.thinking) {
              thoughtAcc += ev.delta.thinking;
              onChunk(textAcc, thoughtAcc);
            } else if (ev.delta?.type === "text_delta" && ev.delta.text) {
              textAcc += ev.delta.text;
              onChunk(textAcc, thoughtAcc);
            }
          } else if (ev.type === "message_delta" && ev.delta?.stop_reason) {
            finishReason = ev.delta.stop_reason === "max_tokens" ? "MAX_TOKENS" : ev.delta.stop_reason;
          }
        } catch {
          // Ignore malformed event
        }
      });

      return {
        text: textAcc,
        thought: thoughtAcc,
        finishReason: interrupted && !finishReason ? "STREAM_CUTOFF" : finishReason,
        interrupted,
      };
    }

    // 3. OpenAI & OpenAI-Compatible SSE Streaming
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    };
    if (providerId === "openrouter") {
      headers["HTTP-Referer"] = window.location.origin;
      headers["X-Title"] = "P-lift";
    }
    const oaiMessages = [
      { role: "system", content: systemPrompt },
      ...messages.map((m) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.text,
      })),
    ];

    const bodyPayload = {
      model: modelId,
      messages: oaiMessages,
      max_tokens: maxTokens,
      stream: true,
    };
    if (!/^o[134](-|$)/i.test(modelId)) {
      bodyPayload.temperature = 0.55;
    }

    let res;
    try {
      res = await providerFetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers,
        body: JSON.stringify(bodyPayload),
      });
    } catch {
      throw Object.assign(new Error(`Network or CORS error contacting ${cfg.name}.`), { code: "NETWORK" });
    }
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      const msg = data?.error?.message || data?.message || `HTTP ${res.status}`;
      throw Object.assign(new Error(msg), { status: res.status, apiMessage: msg });
    }

    const { interrupted } = await readSseStream(res, (payload) => {
      try {
        const chunk = JSON.parse(payload);
        const choice = chunk?.choices?.[0];
        if (!choice) return;
        if (choice.finish_reason) {
          finishReason = choice.finish_reason === "length" ? "MAX_TOKENS" : choice.finish_reason;
        }
        const delta = choice.delta || {};
        let changed = false;
        const reasoning = delta.reasoning_content || delta.reasoning;
        if (typeof reasoning === "string" && reasoning) {
          thoughtAcc += reasoning;
          changed = true;
        }
        if (typeof delta.content === "string" && delta.content) {
          textAcc += delta.content;
          changed = true;
        }
        if (changed) onChunk(textAcc, thoughtAcc);
      } catch {
        // Ignore malformed SSE frame
      }
    });

    return {
      text: textAcc,
      thought: thoughtAcc,
      finishReason: interrupted && !finishReason ? "STREAM_CUTOFF" : finishReason,
      interrupted,
    };
  }

  function classifyErrorAndCooldown(providerId, modelId, err) {
    const status = err.status || 0;
    const msg = String(err.apiMessage || err.message || "");

    if (
      status === 401 ||
      (status === 400 && /API key not valid|API_KEY_INVALID|invalid_api_key/i.test(msg)) ||
      /API_KEY_INVALID|API key not valid|invalid_api_key|Incorrect API key/i.test(msg)
    ) {
      return { action: "abort_key", reason: "invalid API key" };
    }

    if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit|too many requests/i.test(msg)) {
      const isDaily = /per day|daily|GenerateRequestsPerDay|RPD/i.test(msg);
      const until = isDaily ? getNextMidnightPTMs() : Date.now() + 60 * 1000;
      const reason = isDaily ? "daily quota" : "rate limit";
      setCooldown(providerId, modelId, until, reason);
      return { action: "fallback", reason };
    }

    if (status === 403 || status === 404 || /model_not_found|not found|not supported/i.test(msg)) {
      setCooldown(providerId, modelId, Date.now() + 24 * 3600 * 1000, "unavailable on tier");
      return { action: "fallback", reason: "tier restriction" };
    }

    if (status === 503 || status === 502 || status === 500 || status === 529) {
      setCooldown(providerId, modelId, Date.now() + 60 * 1000, "model overloaded");
      return { action: "fallback", reason: "overloaded" };
    }

    return { action: "abort_other", reason: msg };
  }

  // --- Live Assistant Bubble Controller (Streaming + Handoff Status) ---
  function createLiveAssistantBubble(initialText, initialThought) {
    const row = document.createElement("div");
    row.className = "ai-msg is-assistant";

    const bubble = document.createElement("div");
    bubble.className = "ai-msg-bubble ai-md";

    const thinkingSlot = document.createElement("div");
    const contentSlot = document.createElement("div");
    const statusSlot = document.createElement("div");

    bubble.appendChild(thinkingSlot);
    bubble.appendChild(contentSlot);
    bubble.appendChild(statusSlot);
    row.appendChild(bubble);

    const meta = document.createElement("div");
    meta.className = "ai-msg-meta";
    row.appendChild(meta);

    if (dom.messages) {
      dom.messages.appendChild(row);
      scrollMessagesToBottom();
    }

    let lastRenderAt = 0;
    let pendingTimer = null;
    let pendingArgs = null;

    function flushRender(text, thought, handoffStatus, chainLabel) {
      lastRenderAt = Date.now();

      if (thought && thought.trim()) {
        let det = thinkingSlot.querySelector("details");
        if (!det) {
          det = document.createElement("details");
          det.className = "ai-thinking-details";
          det.innerHTML = `<summary>View thinking</summary><div class="ai-thinking-body"></div>`;
          thinkingSlot.appendChild(det);
        }
        const body = det.querySelector(".ai-thinking-body");
        if (body) body.textContent = thought.trim();
      }

      if (text) {
        const displayText = text.includes("```")
          ? (extractPliftActions(text).cleanText || text)
          : text;
        contentSlot.innerHTML = renderMarkdown(displayText);
      } else {
        contentSlot.innerHTML = `
          <div class="ai-typing-bubble" style="padding:2px 0;" aria-label="AI Coach is thinking">
            <span class="ai-typing-dot"></span>
            <span class="ai-typing-dot"></span>
            <span class="ai-typing-dot"></span>
          </div>
        `;
      }

      if (handoffStatus) {
        statusSlot.innerHTML = `<div class="ai-handoff-pill"><span class="ai-handoff-spinner" aria-hidden="true"></span><span>${escapeHtml(handoffStatus)}</span></div>`;
      } else {
        statusSlot.innerHTML = "";
      }

      if (chainLabel) meta.textContent = chainLabel;
      scrollMessagesToBottom();
    }

    function update(text, thought, handoffStatus, chainLabel, force = false) {
      if (force) {
        if (pendingTimer) {
          clearTimeout(pendingTimer);
          pendingTimer = null;
        }
        pendingArgs = null;
        flushRender(text, thought, handoffStatus, chainLabel);
        return;
      }
      const elapsed = Date.now() - lastRenderAt;
      if (elapsed >= 75) {
        if (pendingTimer) {
          clearTimeout(pendingTimer);
          pendingTimer = null;
        }
        pendingArgs = null;
        flushRender(text, thought, handoffStatus, chainLabel);
      } else {
        pendingArgs = [text, thought, handoffStatus, chainLabel];
        if (!pendingTimer) {
          pendingTimer = setTimeout(() => {
            pendingTimer = null;
            if (pendingArgs) {
              const args = pendingArgs;
              pendingArgs = null;
              flushRender(...args);
            }
          }, 75 - elapsed);
        }
      }
    }

    update(initialText || "", initialThought || "", "", "", true);

    return {
      row,
      update,
      remove: () => {
        if (pendingTimer) clearTimeout(pendingTimer);
        row.remove();
      },
    };
  }

  // --- Core Waterfall + Mid-Generation Seamless Handoff Engine ---
  async function runTurnWithHandoff(history, liveUi, options = {}) {
    const providerId = getActiveProviderId();
    const cfg = getProviderConfig(providerId);
    const apiKey = getApiKey(providerId);
    const turnSession = session;
    if (!apiKey) {
      throw Object.assign(new Error(`No ${cfg.name} API key configured.`), { code: "NO_KEY" });
    }

    const override = getModelOverride(providerId);
    const autoFallback = isAutoFallbackEnabled();
    const forceNextFallback = Boolean(options.forceNextFallback);
    const cooldowns = getCooldowns();
    const allCandidates = getWaterfallCandidates(providerId);

    let queue = [];
    if (override && override !== "auto" && !forceNextFallback) {
      queue.push(override);
      if (autoFallback) {
        allCandidates.forEach((id) => {
          if (id !== override && !cooldowns[cooldownKey(providerId, id)]) queue.push(id);
        });
      }
    } else {
      const skipModels = new Set(options.skipModels || []);
      queue = allCandidates.filter((id) => !skipModels.has(id) && !cooldowns[cooldownKey(providerId, id)]);
    }

    if (queue.length === 0) {
      if (options.partialText) {
        return {
          text: options.partialText,
          thought: options.partialThought || "",
          modelChain: options.modelChain || [],
          fallbackReason: "",
          paused: true,
          pauseMessage: "Response paused — quota reached across available models.",
          canFallbackNext: false,
        };
      }
      const providerCooldowns = Object.entries(cooldowns)
        .filter(([k]) => k.startsWith(`${providerId}::`))
        .map(([, v]) => v.until);
      const soonest = providerCooldowns.length ? Math.min(...providerCooldowns) : Date.now() + 60000;
      const mins = Math.max(1, Math.ceil((soonest - Date.now()) / 60000));
      throw Object.assign(
        new Error(
          `All ${cfg.name} models are currently on cooldown. Try again in ~${mins} min, switch providers, or click "Reset Cooldowns" in AI Coach Settings.`
        ),
        { code: "ALL_COOLDOWN" }
      );
    }

    const turnStartMs = performance.now();
    const intent = detectTurnIntent(history);
    const cachedContextSummary = isContextEnabled() ? (getBridge()?.getContextSummary?.() || "") : "";
    let partialText = options.partialText || "";
    let partialThought = options.partialThought || "";
    const modelChain = [...(options.modelChain || [])];
    const triedModels = new Set(options.skipModels || []);
    let hops = 0;
    let firstFallbackReason = "";

    for (let idx = 0; idx < queue.length; idx++) {
      const modelId = queue[idx];
      if (triedModels.has(modelId)) continue;
      if (hops >= MAX_HOPS_PER_TURN && partialText) break;

      triedModels.add(modelId);
      const isHandoffHop = Boolean(partialText || partialThought);
      const handoffState = isHandoffHop ? { partialText, partialThought } : null;
      const systemPrompt = buildSystemPrompt(handoffState, intent, cachedContextSummary);
      const turnMessages = buildTurnMessages(history, handoffState);

      const activeChain = modelChain.includes(modelId) ? [...modelChain] : [...modelChain, modelId];
      const chainLabel = activeChain.join(" → ");

      if (isHandoffHop && firstFallbackReason) {
        liveUi.update(
          partialText,
          partialThought,
          `${firstFallbackReason} — continuing with ${modelId}…`,
          chainLabel,
          true
        );
      } else {
        liveUi.update(partialText, partialThought, "", chainLabel, true);
      }

      try {
        if (turnSession !== session || getApiKey(providerId) !== apiKey) throw new Error("Session changed");
        const result = await streamProviderModel(
          providerId,
          apiKey,
          modelId,
          systemPrompt,
          turnMessages,
          (chunkText, chunkThought) => {
            const stitchedText = partialText ? stitchContinuation(partialText, chunkText) : chunkText;
            const stitchedThought =
              partialThought && chunkThought
                ? `${partialThought}\n\n${chunkThought}`
                : partialThought || chunkThought;
            liveUi.update(stitchedText, stitchedThought, "", chainLabel, false);
          },
          intent.maxTokens
        );

        if (result.text || result.thought) {
          if (!modelChain.includes(modelId)) modelChain.push(modelId);
          partialText = partialText ? stitchContinuation(partialText, result.text) : result.text;
          if (result.thought) {
            partialThought = partialThought ? `${partialThought}\n\n${result.thought}` : result.thought;
          }
          liveUi.update(partialText, partialThought, "", modelChain.join(" → "), true);
        }

        const hitTokenCap = result.finishReason === "MAX_TOKENS" || result.interrupted;
        if (hitTokenCap) {
          const reasonLabel = result.interrupted ? "Stream interrupted" : "Token limit reached";
          if (!firstFallbackReason) firstFallbackReason = reasonLabel;
          hops++;

          const nextModel = queue.slice(idx + 1).find((m) => !triedModels.has(m));
          if (nextModel && hops < MAX_HOPS_PER_TURN) {
            liveUi.update(
              partialText,
              partialThought,
              `${reasonLabel} — continuing with ${nextModel}…`,
              modelChain.join(" → "),
              true
            );
            continue;
          }

          const hasAnyFallback = allCandidates.some((m) => !triedModels.has(m) && !cooldowns[cooldownKey(providerId, m)]);
          return {
            text: partialText,
            thought: partialThought,
            modelChain,
            fallbackReason: "",
            paused: true,
            pauseMessage:
              override !== "auto" && !autoFallback
                ? `Token limit reached on ${modelId}.`
                : "Response paused — token limit reached across available models.",
            canFallbackNext: hasAnyFallback,
          };
        }

        if (!partialText) {
          throw Object.assign(new Error(`${modelId} returned an empty response.`), { code: "EMPTY" });
        }

        const fallbackNote =
          modelChain.length > 1 && firstFallbackReason
            ? `Continued on ${modelId} (${firstFallbackReason.toLowerCase()})`
            : "";

        return {
          text: partialText,
          thought: partialThought,
          modelChain,
          fallbackReason: fallbackNote,
          paused: false,
          elapsedMs: Math.round(performance.now() - turnStartMs),
        };
      } catch (err) {
        if (err.code === "NETWORK" || err.code === "NO_URL") {
          if (partialText) {
            return {
              text: partialText,
              thought: partialThought,
              modelChain,
              fallbackReason: "",
              paused: true,
              pauseMessage: "Response paused — network interrupted mid-response.",
              canFallbackNext: false,
            };
          }
          throw err;
        }

        const decision = classifyErrorAndCooldown(providerId, modelId, err);
        if (decision.action === "abort_key") {
          throw Object.assign(
            new Error(`Your ${cfg.name} API key was rejected. Please update your key in AI Coach Settings.`),
            { code: "INVALID_KEY" }
          );
        }

        if (decision.action === "fallback") {
          const prettyReason =
            decision.reason === "daily quota"
              ? "Daily quota reached"
              : decision.reason === "rate limit"
              ? "Rate limit hit"
              : decision.reason === "overloaded"
              ? "Model overloaded"
              : "Model unavailable";
          if (!firstFallbackReason) firstFallbackReason = prettyReason;
          // Only count against MAX_HOPS_PER_TURN when handing off mid-generation (partial output exists);
          // pre-generation skips (e.g. paid-tier models returning 429/404 on a free key) walk freely down to free-tier models.
          if (partialText || partialThought) hops++;

          const nextModel = queue.slice(idx + 1).find((m) => !triedModels.has(m));
          if (nextModel && hops < MAX_HOPS_PER_TURN) {
            liveUi.update(
              partialText,
              partialThought,
              partialText
                ? `${prettyReason} — continuing with ${nextModel}…`
                : `Trying ${nextModel}…`,
              modelChain.join(" → "),
              true
            );
            continue;
          }
          break;
        }

        if (partialText) {
          return {
            text: partialText,
            thought: partialThought,
            modelChain,
            fallbackReason: "",
            paused: true,
            pauseMessage: `Response paused — ${err.message || "provider error"}.`,
            canFallbackNext: false,
          };
        }
        throw err;
      }
    }

    if (partialText) {
      return {
        text: partialText,
        thought: partialThought,
        modelChain,
        fallbackReason: "",
        paused: true,
        pauseMessage: "Response paused — quota reached across available models.",
        canFallbackNext: false,
      };
    }

    throw Object.assign(
      new Error(
        `All available ${cfg.name} models hit rate limits or quota caps. Wait 60s, reset cooldowns, or switch providers in AI Coach Settings.`
      ),
      { code: "ALL_EXHAUSTED" }
    );
  }

  // --- Auto-Apply Validated json-plift-split After Response Completion ---
  function processAutoSplitApply(replyText, isPaused) {
    if (isPaused) return { splitStatus: "", splitError: "" };
    const { splitBlocks } = extractPliftActions(replyText);
    if (!splitBlocks || splitBlocks.length === 0) {
      return { splitStatus: "", splitError: "" };
    }
    const block = splitBlocks[0];
    if (block.parseError || !block.parsed) {
      return { splitStatus: "invalid", splitError: block.parseError || "Invalid JSON syntax." };
    }
    const bridge = getBridge();
    if (!bridge || typeof bridge.applyPliftSplitJson !== "function") {
      return { splitStatus: "invalid", splitError: "Split bridge unavailable." };
    }
    const res = bridge.applyPliftSplitJson(block.parsed);
    if (!res || !res.ok) {
      return { splitStatus: "invalid", splitError: res?.error || "Split schema validation failed." };
    }
    return { splitStatus: "applied", splitError: "" };
  }

  // --- Send & Resume Handlers ---
  async function handleSendMessage(rawText) {
    const text = String(rawText || "").trim();
    if (!text || isGenerating) return;
    if (!getApiKey()) {
      syncGateOrChat();
      return;
    }

    isGenerating = true;
    if (dom.sendBtn) dom.sendBtn.disabled = true;
    if (dom.promptInput) {
      dom.promptInput.value = "";
      syncPromptInput();
    }

    const history = getHistory();
    history.push({ role: "user", text, ts: Date.now() });
    saveHistory(history);
    renderMessages();

    const scope = session;
    const liveUi = createLiveAssistantBubble("", "");

    try {
      const outcome = await runTurnWithHandoff(history, liveUi);
      liveUi.remove();
      if (scope !== session) return;

      const autoSplit = processAutoSplitApply(outcome.text, Boolean(outcome.paused));
      const chainStr = outcome.modelChain.join(" → ");
      const updated = getHistory();
      updated.push({
        role: "assistant",
        text: outcome.text,
        thought: outcome.thought || "",
        model: outcome.modelChain[outcome.modelChain.length - 1] || "",
        modelChain: chainStr,
        elapsedMs: outcome.elapsedMs || 0,
        paused: Boolean(outcome.paused),
        pauseMessage: outcome.pauseMessage || "",
        canFallbackNext: Boolean(outcome.canFallbackNext),
        splitStatus: autoSplit.splitStatus,
        splitError: autoSplit.splitError,
        ts: Date.now(),
      });
      saveHistory(updated);
      updateHeaderBadges(outcome.fallbackReason || "");
      renderMessages();
    } catch (err) {
      liveUi.remove();
      if (scope !== session) return;

      const actions = [];
      if (err.code === "INVALID_KEY" || err.code === "NO_KEY" || err.code === "NO_MODELS" || err.code === "NO_URL") {
        actions.push({ label: "Open AI Settings", onClick: () => getBridge()?.openAiSettings() });
      } else if (err.code === "ALL_COOLDOWN" || err.code === "ALL_EXHAUSTED") {
        actions.push({
          label: "Reset Cooldowns",
          onClick: () => {
            clearAllCooldowns();
            notify("Model cooldowns cleared.");
          },
        });
        actions.push({ label: "AI Settings", onClick: () => getBridge()?.openAiSettings() });
      } else if (getModelOverride() !== "auto") {
        actions.push({
          label: "Switch to Auto",
          onClick: () => {
            setModelOverride("auto");
            populateModelDropdown();
            updateHeaderBadges("");
            notify("Switched model selection back to Auto.");
          },
        });
      }

      appendErrorMessage(err.message || "Something went wrong calling your AI provider.", actions);
    } finally {
      isGenerating = false;
      if (dom.sendBtn) dom.sendBtn.disabled = false;
      if (dom.promptInput) dom.promptInput.focus();
    }
  }

  async function resumePausedMessage(msgIndex, forceNextFallback) {
    const history = getHistory();
    const target = history[msgIndex];
    if (!target || target.role !== "assistant" || isGenerating) return;

    isGenerating = true;
    if (dom.sendBtn) dom.sendBtn.disabled = true;

    const priorHistory = history.slice(0, msgIndex);
    const existingChain = target.modelChain
      ? target.modelChain.split(" → ").filter(Boolean)
      : target.model
      ? [target.model]
      : [];

    saveHistory(priorHistory);
    renderMessages();

    const scope = session;
    const liveUi = createLiveAssistantBubble(target.text || "", target.thought || "");

    try {
      const outcome = await runTurnWithHandoff(priorHistory, liveUi, {
        partialText: target.text || "",
        partialThought: target.thought || "",
        modelChain: existingChain,
        skipModels: forceNextFallback ? existingChain : [],
        forceNextFallback,
      });
      liveUi.remove();
      if (scope !== session) return;

      const autoSplit = processAutoSplitApply(outcome.text, Boolean(outcome.paused));
      const chainStr = outcome.modelChain.join(" → ");
      const updated = getHistory();
      updated.push({
        role: "assistant",
        text: outcome.text,
        thought: outcome.thought || "",
        model: outcome.modelChain[outcome.modelChain.length - 1] || "",
        modelChain: chainStr,
        elapsedMs: outcome.elapsedMs || 0,
        paused: Boolean(outcome.paused),
        pauseMessage: outcome.pauseMessage || "",
        canFallbackNext: Boolean(outcome.canFallbackNext),
        splitStatus: autoSplit.splitStatus,
        splitError: autoSplit.splitError,
        ts: Date.now(),
      });
      saveHistory(updated);
      updateHeaderBadges(outcome.fallbackReason || "");
      renderMessages();
    } catch (err) {
      liveUi.remove();
      if (scope !== session) return;
      const restored = getHistory();
      restored.push(target);
      saveHistory(restored);
      renderMessages();
      notify(err.message || "Could not resume response yet.");
    } finally {
      isGenerating = false;
      if (dom.sendBtn) dom.sendBtn.disabled = false;
    }
  }

  // --- Event Listeners ---
  function handleProviderChange(newProviderId) {
    setActiveProviderId(newProviderId);
    setStatusBox(dom.gateStatus, "", "");
    setStatusBox(dom.settingsKeyStatus, "", "");
    syncGateOrChat();
  }

  if (dom.gateProviderSelect) {
    dom.gateProviderSelect.addEventListener("change", () => {
      handleProviderChange(dom.gateProviderSelect.value);
    });
  }

  if (dom.settingsProviderSelect) {
    dom.settingsProviderSelect.addEventListener("change", () => {
      handleProviderChange(dom.settingsProviderSelect.value);
    });
  }

  if (dom.gateCustomUrlInput) {
    dom.gateCustomUrlInput.addEventListener("change", () => {
      setCustomBaseUrl(dom.gateCustomUrlInput.value);
      if (dom.settingsCustomUrlInput) dom.settingsCustomUrlInput.value = getCustomBaseUrl();
    });
  }

  if (dom.settingsCustomUrlInput) {
    dom.settingsCustomUrlInput.addEventListener("change", () => {
      setCustomBaseUrl(dom.settingsCustomUrlInput.value);
      if (dom.gateCustomUrlInput) dom.gateCustomUrlInput.value = getCustomBaseUrl();
    });
  }

  if (dom.settingsCustomModelInput) {
    dom.settingsCustomModelInput.addEventListener("change", () => {
      setCustomModelId(dom.settingsCustomModelInput.value);
      populateModelDropdown("custom");
    });
  }

  if (dom.gateEyeBtn && dom.gateKeyInput) {
    dom.gateEyeBtn.addEventListener("click", () => {
      const showing = dom.gateKeyInput.type === "text";
      dom.gateKeyInput.type = showing ? "password" : "text";
      dom.gateEyeBtn.setAttribute("aria-pressed", String(!showing));
      dom.gateEyeBtn.setAttribute("aria-label", showing ? "Show API key" : "Hide API key");
    });
  }

  if (dom.gateForm && dom.gateKeyInput && dom.gateVerifyBtn) {
    dom.gateForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const providerId = getActiveProviderId();
      const cfg = getProviderConfig(providerId);
      const key = dom.gateKeyInput.value.trim();
      if (providerId === "custom" && dom.gateCustomUrlInput) {
        setCustomBaseUrl(dom.gateCustomUrlInput.value);
      }
      if (!key) {
        setStatusBox(dom.gateStatus, `Paste your ${cfg.name} API key first.`, "error");
        return;
      }

      dom.gateVerifyBtn.disabled = true;
      const prevLabel = dom.gateVerifyBtn.textContent;
      dom.gateVerifyBtn.textContent = "Verifying…";
      setStatusBox(dom.gateStatus, `Verifying ${cfg.name} key & fetching available models…`, "");

      try {
        const scope = session;
        const endpoint = getCustomBaseUrl();
        const models = await verifyAndFetchModels(providerId, key, dom.gateCustomUrlInput?.value);
        if (scope !== session || (providerId === "custom" && endpoint !== getCustomBaseUrl())) return;
        setApiKey(key, providerId);
        setAvailableModels(models, providerId);
        clearAllCooldowns();
        dom.gateKeyInput.value = "";
        setStatusBox(
          dom.gateStatus,
          `Connected to ${cfg.name}! Found ${models.length} model${models.length === 1 ? "" : "s"}.`,
          "success"
        );
        notify(`AI Coach connected to ${cfg.name}.`);
        setTimeout(() => {
          setStatusBox(dom.gateStatus, "", "");
          syncGateOrChat();
        }, 550);
      } catch (err) {
        setStatusBox(dom.gateStatus, err.message || "Could not verify API key.", "error");
      } finally {
        dom.gateVerifyBtn.disabled = false;
        dom.gateVerifyBtn.textContent = prevLabel;
      }
    });
  }

  if (dom.composerForm && dom.promptInput) {
    dom.composerForm.addEventListener("submit", (e) => {
      e.preventDefault();
      handleSendMessage(dom.promptInput.value);
    });

    dom.promptInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        if (e.isComposing || e.keyCode === 229) return;
        handleSendMessage(dom.promptInput.value);
      }
    });

    dom.promptInput.addEventListener("input", syncPromptInput);

    dom.promptInput.addEventListener("scroll", () => {
      if (!dom.promptInput.classList.contains("is-scrollable") && dom.promptInput.scrollTop !== 0) {
        dom.promptInput.scrollTop = 0;
      }
    });

    if (typeof ResizeObserver === "function") {
      const promptRo = new ResizeObserver(() => syncPromptInput());
      promptRo.observe(dom.promptInput);
    }

    syncPromptInput();
  }

  if (dom.starterChips) {
    dom.starterChips.addEventListener("click", (e) => {
      const chip = e.target.closest(".ai-starter-chip");
      if (!chip || isGenerating) return;
      handleSendMessage(chip.getAttribute("data-prompt") || chip.textContent);
    });
  }

  if (dom.clearChatHeaderBtn) {
    const clearChatHistory = () => {
      saveHistory([]);
      updateHeaderBadges("");
      renderMessages();
      notify("AI Coach chat history cleared.");
    };
    const attachHold = getBridge()?.attachHoldToDelete;
    if (typeof attachHold === "function") {
      attachHold(dom.clearChatHeaderBtn, clearChatHistory, { label: "Hold to delete" });
    } else {
      dom.clearChatHeaderBtn.addEventListener("click", clearChatHistory);
    }
  }

  if (dom.settingsShowTabToggle) {
    dom.settingsShowTabToggle.addEventListener("change", () => {
      getBridge()?.setAiTabVisible(dom.settingsShowTabToggle.checked);
    });
  }

  if (dom.settingsUpdateKeyBtn && dom.settingsKeyInput) {
    dom.settingsUpdateKeyBtn.addEventListener("click", async () => {
      const providerId = getActiveProviderId();
      const cfg = getProviderConfig(providerId);
      const key = dom.settingsKeyInput.value.trim();
      if (providerId === "custom") {
        if (dom.settingsCustomUrlInput) setCustomBaseUrl(dom.settingsCustomUrlInput.value);
        if (dom.settingsCustomModelInput) setCustomModelId(dom.settingsCustomModelInput.value);
      }
      if (!key) {
        setStatusBox(dom.settingsKeyStatus, `Enter a ${cfg.name} API key to save.`, "error");
        return;
      }

      dom.settingsUpdateKeyBtn.disabled = true;
      dom.settingsUpdateKeyBtn.textContent = "Verifying…";
      setStatusBox(dom.settingsKeyStatus, `Verifying ${cfg.name} key…`, "");

      try {
        const scope = session;
        const endpoint = getCustomBaseUrl();
        const models = await verifyAndFetchModels(providerId, key, dom.settingsCustomUrlInput?.value);
        if (scope !== session || (providerId === "custom" && endpoint !== getCustomBaseUrl())) return;
        setApiKey(key, providerId);
        setAvailableModels(models, providerId);
        clearAllCooldowns();
        dom.settingsKeyInput.value = "";
        setStatusBox(
          dom.settingsKeyStatus,
          `Connected to ${cfg.name}! ${models.length} model${models.length === 1 ? "" : "s"} available.`,
          "success"
        );
        syncGateOrChat();
        notify(`${cfg.name} API key updated.`);
      } catch (err) {
        setStatusBox(dom.settingsKeyStatus, err.message || "Invalid API key.", "error");
      } finally {
        dom.settingsUpdateKeyBtn.disabled = false;
        dom.settingsUpdateKeyBtn.textContent = "Update Key";
      }
    });
  }

  if (dom.settingsClearKeyBtn) {
    dom.settingsClearKeyBtn.addEventListener("click", () => {
      const providerId = getActiveProviderId();
      const cfg = getProviderConfig(providerId);
      setApiKey("", providerId);
      setAvailableModels([], providerId);
      clearAllCooldowns();
      setModelOverride("auto", providerId);
      setStatusBox(dom.settingsKeyStatus, `${cfg.name} API key removed from memory.`, "");
      syncGateOrChat();
      notify(`${cfg.name} API key cleared.`);
    });
  }

  if (dom.settingsModelSelect) {
    dom.settingsModelSelect.addEventListener("change", () => {
      const providerId = getActiveProviderId();
      setModelOverride(dom.settingsModelSelect.value, providerId);
      updateHeaderBadges("");
      notify(
        dom.settingsModelSelect.value === "auto"
          ? "AI Coach set to Auto (Fastest Available)."
          : `AI Coach model locked to ${dom.settingsModelSelect.value}.`
      );
    });
  }

  if (dom.settingsContextToggle) {
    dom.settingsContextToggle.addEventListener("change", () => {
      setContextEnabled(dom.settingsContextToggle.checked);
      updateContextStrip();
    });
  }

  if (dom.settingsAutoFallbackToggle) {
    dom.settingsAutoFallbackToggle.addEventListener("change", () => {
      setAutoFallbackEnabled(dom.settingsAutoFallbackToggle.checked);
    });
  }

  if (dom.settingsResetCooldownsBtn) {
    dom.settingsResetCooldownsBtn.addEventListener("click", () => {
      clearAllCooldowns();
      updateHeaderBadges("");
      notify("AI Coach model cooldowns reset.");
    });
  }

  if (dom.settingsClearChatBtn) {
    dom.settingsClearChatBtn.addEventListener("click", () => {
      saveHistory([]);
      updateHeaderBadges("");
      renderMessages();
      notify("AI Coach chat history cleared.");
    });
  }

  window.addEventListener("plift:tabchange", (e) => {
    if (e?.detail?.tab === "ai") {
      syncGateOrChat();
    }
  });

  onAuthStateChanged(auth, user => {
    session.abort();
    session = new AbortController();
    owner = user?.uid || null;
    credentials.clear();
    for (const field of [dom.settingsKeyInput, dom.gateKeyInput, dom.promptInput]) {
      if (field) field.value = "";
    }
    dom.messages?.replaceChildren();
    syncGateOrChat();
  });
})();
