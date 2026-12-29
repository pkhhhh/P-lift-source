import {
  auth,
  db,
  onAuthStateChanged,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  orderBy,
  limit,
  arrayUnion,
  arrayRemove,
  onSnapshot,
  serverTimestamp,
} from "/firebase-config.js";
import { escapeXml as escapeSvgText } from "/js/core/utils.js";

(() => {
  "use strict";

  const ENABLE_ADD_TO_SOCIAL_BTN = false;
  let adminClaimVerified = false;
  const LOCAL_POSTS_KEY = "plift_social_posts_local_v1";
  const LOCAL_DMS_KEY = "plift_social_dms_local_v1";

  const dom = {
    syncPill: document.getElementById("socialSyncPill"),
    comingSoonCard: document.getElementById("socialComingSoonCard"),
    backHomeBtn: document.getElementById("socialBackHomeBtn"),
    adminWorkspace: document.getElementById("socialAdminWorkspace"),

    sectionTabs: document.getElementById("socialSectionTabs"),
    globalSection: document.getElementById("socialGlobalSection"),
    messagesSection: document.getElementById("socialMessagesSection"),

    // Global composer & feed
    modeBar: document.getElementById("socialModeBar"),
    composerForm: document.getElementById("socialComposerForm"),
    workoutPickerWrap: document.getElementById("socialWorkoutPickerWrap"),
    workoutSelect: document.getElementById("socialWorkoutSelect"),
    exercisePickerWrap: document.getElementById("socialExercisePickerWrap"),
    exerciseSelect: document.getElementById("socialExerciseSelect"),
    titleInput: document.getElementById("socialTitleInput"),
    bodyInput: document.getElementById("socialBodyInput"),
    charCount: document.getElementById("socialCharCount"),
    postSubmitBtn: document.getElementById("socialPostSubmitBtn"),
    filterBar: document.getElementById("socialFilterBar"),
    feedList: document.getElementById("socialFeedList"),

    // Personal Messages composer & list
    dmModeBar: document.getElementById("dmModeBar"),
    dmComposerForm: document.getElementById("dmComposerForm"),
    dmRecipientInput: document.getElementById("dmRecipientInput"),
    dmWorkoutPickerWrap: document.getElementById("dmWorkoutPickerWrap"),
    dmWorkoutSelect: document.getElementById("dmWorkoutSelect"),
    dmExercisePickerWrap: document.getElementById("dmExercisePickerWrap"),
    dmExerciseSelect: document.getElementById("dmExerciseSelect"),
    dmBodyInput: document.getElementById("dmBodyInput"),
    dmCharCount: document.getElementById("dmCharCount"),
    dmSendBtn: document.getElementById("dmSendBtn"),
    messagesList: document.getElementById("socialMessagesList"),

    shareAddToSocialBtn: document.getElementById("shareAddToSocialBtn"),
  };

  if (!dom.feedList) return;

  let activeSection = "global"; // "global" | "messages"
  let activeMode = "post"; // "post" | "workout" | "exercise"
  let activeDmMode = "message"; // "message" | "workout" | "exercise"
  let activeFilter = "all"; // "all" | "post" | "workout" | "exercise" | "progress"

  let posts = [];
  let messages = [];
  let cachedComposerData = { workouts: [], exercises: [] };
  let feedUnsub = null;
  let dmUnsub = null;
  let useLocalFallback = false;

  function toast(msg) {
    if (window.__pliftSocialBridge && typeof window.__pliftSocialBridge.showToast === "function") {
      window.__pliftSocialBridge.showToast(msg);
    }
  }

  function isAdminUser() {
    if (window.__pliftSocialBridge && typeof window.__pliftSocialBridge.isAdmin === "function") {
      return Boolean(window.__pliftSocialBridge.isAdmin());
    }
    return auth.currentUser?.emailVerified === true && adminClaimVerified === true;
  }

  function applyAdminAccessGate() {
    const allowed = isAdminUser();
    if (dom.comingSoonCard) dom.comingSoonCard.hidden = allowed;
    if (dom.adminWorkspace) dom.adminWorkspace.hidden = !allowed;
    if (dom.syncPill) dom.syncPill.hidden = !allowed;
    if (dom.shareAddToSocialBtn) dom.shareAddToSocialBtn.hidden = !(ENABLE_ADD_TO_SOCIAL_BTN && allowed);
    return allowed;
  }

  function getUser() {
    if (window.__pliftSocialBridge && typeof window.__pliftSocialBridge.getCurrentUser === "function") {
      const u = window.__pliftSocialBridge.getCurrentUser();
      if (u && u.uid) return u;
    }
    const fb = auth && auth.currentUser;
    if (fb && fb.uid) {
      const email = String(fb.email || "").trim().toLowerCase();
      const admin = isAdminUser();
      return {
        uid: fb.uid,
        name: admin ? "Admin" : (fb.displayName || (email ? email.split("@")[0] : "Athlete")),
        email,
        role: admin ? "admin" : "user",
      };
    }
    return null;
  }

  function loadLocalList(key) {
    try {
      const raw = window.localStorage.getItem(key + ":" + auth.currentUser?.uid);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveLocalList(key, list) {
    try {
      window.localStorage.setItem(key + ":" + auth.currentUser?.uid, JSON.stringify(list.slice(0, 60)));
    } catch {
      // Ignore storage errors
    }
  }

  function setSyncMode(isLocal) {
    useLocalFallback = isLocal;
    if (!dom.syncPill) return;
    dom.syncPill.textContent = isLocal ? "Local Preview" : "Live Feed";
    dom.syncPill.classList.toggle("is-local", isLocal);
  }

  function formatRelTime(ms) {
    const diffSec = Math.max(0, Math.floor((Date.now() - (Number(ms) || Date.now())) / 1000));
    if (diffSec < 45) return "Just now";
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)}d ago`;
    return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }

  function getInitials(name) {
    const parts = String(name || "A").trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return String(name || "A").slice(0, 2).toUpperCase();
  }

  function buildExerciseGraphSvg(series, unit) {
    if (!Array.isArray(series) || series.length === 0) return "";
    const W = 420;
    const H = 132;
    const padL = 44;
    const padR = 14;
    const padT = 16;
    const padB = 24;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    series = series.slice(-500).filter(p => p && Number.isFinite(p.e1rm));
    if (!series.length) return "";
    const vals = series.map(p => p.e1rm);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = Math.max(4, maxV - minV);
    const yMin = Math.max(0, Math.floor((minV - span * 0.2) / 2) * 2);
    const yMax = Math.ceil((maxV + span * 0.2) / 2) * 2;
    const xFor = (i) => (series.length === 1 ? padL + plotW / 2 : padL + (i / (series.length - 1)) * plotW);
    const yFor = (v) => padT + plotH - ((v - yMin) / Math.max(1, yMax - yMin)) * plotH;

    const pts = series.map((p, i) => ({ ...p, x: xFor(i), y: yFor(p.e1rm), w: Number(p.w) || 0, r: Number(p.r) || 0 }));
    const poly = pts.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(" ");
    const area = `${pts[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} ${poly} ${pts[pts.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)}`;

    let svg = `<svg class="social-ex-graph-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Estimated 1RM progress graph">`;
    svg += `<defs><linearGradient id="socE1rmGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#a78bfa" stop-opacity="0.34"/><stop offset="100%" stop-color="#a78bfa" stop-opacity="0.02"/></linearGradient></defs>`;

    [yMin, Math.round((yMin + yMax) / 2), yMax].forEach((tk) => {
      const y = yFor(tk);
      svg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(148,163,184,0.16)" stroke-dasharray="3 4"/>`;
      svg += `<text x="${padL - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" fill="#94a3b8" font-size="10" font-weight="600">${tk}</text>`;
    });

    if (pts.length >= 2) {
      svg += `<polygon points="${area}" fill="url(#socE1rmGrad)"/>`;
      svg += `<polyline points="${poly}" fill="none" stroke="#a78bfa" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`;
    }

    pts.forEach((pt) => {
      const tip = `${escapeSvgText(pt.date)}: ~${pt.e1rm} ${escapeSvgText(unit)} (${pt.w}${escapeSvgText(unit)}×${pt.r})`;
      svg += `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="3.6" fill="#ddd6fe" stroke="#7c3aed" stroke-width="1.5"><title>${tip}</title></circle>`;
    });

    // First & last date labels
    const first = pts[0];
    const last = pts[pts.length - 1];
    svg += `<text x="${first.x.toFixed(1)}" y="${H - 6}" text-anchor="start" fill="#94a3b8" font-size="10">${escapeSvgText(String(first.date || "").slice(5))}</text>`;
    if (pts.length > 1) {
      svg += `<text x="${last.x.toFixed(1)}" y="${H - 6}" text-anchor="end" fill="#94a3b8" font-size="10">${escapeSvgText(String(last.date || "").slice(5))}</text>`;
    }
    svg += `</svg>`;
    return svg;
  }

  function renderRichAttachment(item) {
    const meta = item && item.meta && typeof item.meta === "object" ? item.meta : null;
    if (!meta || Object.keys(meta).length === 0) return null;

    // 1. Shared Workout Card + "Save Workout" button
    if (item.type === "workout" && Array.isArray(meta.days) && meta.days.length > 0) {
      const box = document.createElement("div");
      box.className = "social-attachment-card";

      const head = document.createElement("div");
      head.className = "social-attachment-head";
      const h = document.createElement("h4");
      h.className = "social-attachment-title";
      h.textContent = meta.splitName || "Shared Workout";
      const badge = document.createElement("span");
      badge.className = "social-meta-pill";
      badge.textContent = `${meta.days.length} day${meta.days.length === 1 ? "" : "s"}`;
      head.append(h, badge);
      box.appendChild(head);

      const daysWrap = document.createElement("div");
      daysWrap.className = "social-workout-days";
      meta.days.slice(0, 7).forEach((d, idx) => {
        const row = document.createElement("div");
        row.className = "social-workout-day-row";
        const exText = d.isRest
          ? "Rest day"
          : (d.exercises || []).slice(0, 5).map((e) => e.name).filter(Boolean).join(", ") || "Custom workout";
        row.innerHTML = `<strong>D${idx + 1} · ${escapeSvgText(d.name)}</strong><span>${escapeSvgText(exText)}</span>`;
        daysWrap.appendChild(row);
      });
      box.appendChild(daysWrap);

      const saveRow = document.createElement("div");
      saveRow.className = "social-save-row";
      const hint = document.createElement("span");
      hint.className = "social-save-hint";
      hint.textContent = meta.workoutKind === "day" ? "Adds this workout day to your Split" : "Saves into your Preset Cycles";
      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = "social-save-btn";
      saveBtn.textContent = "+ Save Workout";
      saveBtn.addEventListener("click", () => {
        if (window.__pliftSocialBridge && window.__pliftSocialBridge.saveSharedWorkout(meta)) {
          saveBtn.textContent = "Saved";
          saveBtn.classList.add("is-saved");
          saveBtn.disabled = true;
        }
      });
      saveRow.append(hint, saveBtn);
      box.appendChild(saveRow);
      return box;
    }

    // 2. Shared Exercise Card (Full e1RM Graph + All Exercise Data + Save ONLY Name & Notes)
    if (item.type === "exercise" && meta.exerciseName) {
      const box = document.createElement("div");
      box.className = "social-attachment-card";

      const head = document.createElement("div");
      head.className = "social-attachment-head";
      const h = document.createElement("h4");
      h.className = "social-attachment-title";
      h.textContent = meta.exerciseName;
      const musclePill = document.createElement("span");
      musclePill.className = "social-meta-pill";
      const sec = Array.isArray(meta.secondary) && meta.secondary.length ? ` · ${meta.secondary.join(", ")}` : "";
      musclePill.textContent = `${meta.group || "Muscle"}${sec}`;
      head.append(h, musclePill);
      box.appendChild(head);

      const statsRow = document.createElement("div");
      statsRow.className = "social-ex-stats-row";
      [
        `Best Est. 1RM: ${meta.bestE1RM || "—"}`,
        `Sessions: ${meta.sessionsCount ?? 0}`,
        `Total Sets: ${meta.totalSets ?? 0}`,
      ].forEach((txt) => {
        const p = document.createElement("span");
        p.className = "social-ex-stat-pill";
        p.textContent = txt;
        statsRow.appendChild(p);
      });
      box.appendChild(statsRow);

      if (Array.isArray(meta.e1rmSeries) && meta.e1rmSeries.length > 0) {
        const graphWrap = document.createElement("div");
        graphWrap.className = "social-ex-graph-wrap";
        graphWrap.innerHTML = buildExerciseGraphSvg(meta.e1rmSeries, meta.unit || "kg");
        box.appendChild(graphWrap);
      }

      if (meta.note) {
        const noteBox = document.createElement("div");
        noteBox.className = "social-ex-note-box";
        noteBox.textContent = `Note: ${meta.note}`;
        box.appendChild(noteBox);
      }

      const saveRow = document.createElement("div");
      saveRow.className = "social-save-row";
      const hint = document.createElement("span");
      hint.className = "social-save-hint";
      hint.textContent = "Saves exercise name & notes only (no lifted weights)";
      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = "social-save-btn";
      saveBtn.textContent = "+ Save Exercise";
      saveBtn.addEventListener("click", () => {
        if (window.__pliftSocialBridge && window.__pliftSocialBridge.saveSharedExercise(meta, meta.note || item.body)) {
          saveBtn.textContent = "Saved";
          saveBtn.classList.add("is-saved");
          saveBtn.disabled = true;
        }
      });
      saveRow.append(hint, saveBtn);
      box.appendChild(saveRow);
      return box;
    }

    // 3. Fallback pill strip (Weight / Calories progress shares)
    const metaStrip = document.createElement("div");
    metaStrip.className = "social-meta-strip";
    Object.entries(meta).forEach(([k, v]) => {
      if (typeof v === "object") return;
      const pill = document.createElement("span");
      pill.className = "social-meta-pill";
      pill.textContent = String(v);
      pill.title = k;
      metaStrip.appendChild(pill);
    });
    return metaStrip.childElementCount > 0 ? metaStrip : null;
  }

  function populateSelect(selectEl, items, emptyLabel, mapFn) {
    if (!selectEl) return;
    selectEl.innerHTML = "";
    if (!items || items.length === 0) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = emptyLabel;
      selectEl.appendChild(opt);
      return;
    }
    items.forEach((it) => {
      const opt = document.createElement("option");
      const { value, label } = mapFn(it);
      opt.value = value;
      opt.textContent = label;
      selectEl.appendChild(opt);
    });
  }

  function populateComposerPickers() {
    if (!window.__pliftSocialBridge || typeof window.__pliftSocialBridge.getComposerData !== "function") return;
    cachedComposerData = window.__pliftSocialBridge.getComposerData();

    populateSelect(dom.workoutSelect, cachedComposerData.workouts, "No split or logged workouts yet", (w) => ({
      value: w.id,
      label: w.label,
    }));
    populateSelect(dom.dmWorkoutSelect, cachedComposerData.workouts, "No split or logged workouts yet", (w) => ({
      value: w.id,
      label: w.label,
    }));
    populateSelect(dom.exerciseSelect, cachedComposerData.exercises, "No exercises found", (ex) => ({
      value: ex.name,
      label: ex.bestE1RM ? `${ex.name} (${ex.group} · 1RM ~${ex.bestE1RM})` : `${ex.name} (${ex.group})`,
    }));
    populateSelect(dom.dmExerciseSelect, cachedComposerData.exercises, "No exercises found", (ex) => ({
      value: ex.name,
      label: ex.bestE1RM ? `${ex.name} (${ex.group} · 1RM ~${ex.bestE1RM})` : `${ex.name} (${ex.group})`,
    }));
  }

  function applySection(section) {
    activeSection = section === "messages" ? "messages" : "global";
    if (dom.sectionTabs) {
      dom.sectionTabs.querySelectorAll(".social-section-btn").forEach((b) => {
        const act = b.dataset.section === activeSection;
        b.classList.toggle("is-active", act);
        b.setAttribute("aria-selected", String(act));
      });
    }
    if (dom.globalSection) dom.globalSection.hidden = activeSection !== "global";
    if (dom.messagesSection) dom.messagesSection.hidden = activeSection !== "messages";
    populateComposerPickers();
    if (activeSection === "messages") renderMessages();
    else renderFeed();
  }

  function applyComposerMode(mode) {
    activeMode = mode === "workout" || mode === "exercise" ? mode : "post";
    if (dom.modeBar) {
      dom.modeBar.querySelectorAll(".social-mode-btn").forEach((b) => {
        const act = b.dataset.mode === activeMode;
        b.classList.toggle("is-active", act);
        b.setAttribute("aria-selected", String(act));
      });
    }
    if (dom.workoutPickerWrap) dom.workoutPickerWrap.hidden = activeMode !== "workout";
    if (dom.exercisePickerWrap) dom.exercisePickerWrap.hidden = activeMode !== "exercise";
    if (activeMode !== "post") populateComposerPickers();
    if (dom.bodyInput) {
      dom.bodyInput.required = activeMode === "post";
      dom.bodyInput.placeholder =
        activeMode === "workout"
          ? "Add a note about this workout or split (optional)…"
          : activeMode === "exercise"
          ? "Add your form cues or notes for this exercise (saved when others save it)…"
          : "Share a workout win, training tip, or check-in…";
    }
  }

  function applyDmMode(mode) {
    activeDmMode = mode === "workout" || mode === "exercise" ? mode : "message";
    if (dom.dmModeBar) {
      dom.dmModeBar.querySelectorAll(".social-mode-btn").forEach((b) => {
        const act = b.dataset.mode === activeDmMode;
        b.classList.toggle("is-active", act);
        b.setAttribute("aria-selected", String(act));
      });
    }
    if (dom.dmWorkoutPickerWrap) dom.dmWorkoutPickerWrap.hidden = activeDmMode !== "workout";
    if (dom.dmExercisePickerWrap) dom.dmExercisePickerWrap.hidden = activeDmMode !== "exercise";
    if (activeDmMode !== "message") populateComposerPickers();
    if (dom.dmBodyInput) {
      dom.dmBodyInput.required = activeDmMode === "message";
      dom.dmBodyInput.placeholder =
        activeDmMode === "workout"
          ? "Add a message with this workout (optional)…"
          : activeDmMode === "exercise"
          ? "Add form notes to send with this exercise (optional)…"
          : "Write a personal message…";
    }
  }

  async function publishPost({ type, title, body, meta }) {
    if (!isAdminUser()) {
      toast("Social is coming soon.");
      return false;
    }
    const user = getUser();
    if (!user) {
      toast("Sign in to post to Social.");
      return false;
    }

    const cleanType = ["post", "workout", "exercise", "weight", "calories"].includes(type) ? type : "post";
    const cleanTitle = String(title || "").trim().slice(0, 100);
    const cleanBody = String(body || "").trim().slice(0, 1200);
    if (!cleanBody) {
      toast("Write something to share first.");
      return false;
    }

    const nowMs = Date.now();
    const docPayload = {
      authorUid: user.uid,
      authorName: String(user.name || "Admin").slice(0, 48),
      type: cleanType,
      title: cleanTitle,
      body: cleanBody,
      meta: meta && typeof meta === "object" ? meta : {},
      likes: [],
      createdAt: serverTimestamp(),
      createdAtMs: nowMs,
    };

    if (!useLocalFallback) {
      try {
        await addDoc(collection(db, "socialPosts"), docPayload);
        return true;
      } catch (err) {
        console.warn("Social Firestore write fallback:", err);
        setSyncMode(true);
      }
    }

    const localPost = {
      id: `local_${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
      ...docPayload,
      createdAt: nowMs,
    };
    posts = [localPost, ...posts];
    saveLocalList(LOCAL_POSTS_KEY, posts);
    renderFeed();
    return true;
  }

  async function sendDirectMessage({ recipientEmail, type, title, body, meta }) {
    if (!isAdminUser()) {
      toast("Social is coming soon.");
      return false;
    }
    const user = getUser();
    if (!user) return false;

    const cleanRecipient = String(recipientEmail || "").trim().toLowerCase().slice(0, 120);
    if (!cleanRecipient || !cleanRecipient.includes("@")) {
      toast("Enter a valid recipient email.");
      return false;
    }
    const cleanType = ["message", "workout", "exercise"].includes(type) ? type : "message";
    const cleanTitle = String(title || "").trim().slice(0, 100);
    const cleanBody = String(body || "").trim().slice(0, 1200);
    if (!cleanBody) {
      toast("Enter a message to send.");
      return false;
    }

    const nowMs = Date.now();
    const docPayload = {
      senderUid: user.uid,
      senderName: String(user.name || "Admin").slice(0, 48),
      senderEmail: String(user.email || "").trim().toLowerCase().slice(0, 120),
      recipientEmail: cleanRecipient,
      type: cleanType,
      title: cleanTitle,
      body: cleanBody,
      meta: meta && typeof meta === "object" ? meta : {},
      createdAt: serverTimestamp(),
      createdAtMs: nowMs,
    };

    if (!useLocalFallback) {
      try {
        await addDoc(collection(db, "socialMessages"), docPayload);
        return true;
      } catch (err) {
        console.warn("Social DM Firestore fallback:", err);
        setSyncMode(true);
      }
    }

    const localMsg = {
      id: `dm_${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
      ...docPayload,
      createdAt: nowMs,
    };
    messages = [localMsg, ...messages];
    saveLocalList(LOCAL_DMS_KEY, messages);
    renderMessages();
    return true;
  }

  async function toggleLike(post) {
    const user = getUser();
    if (!user) return;
    const likes = Array.isArray(post.likes) ? post.likes : [];
    const alreadyLiked = likes.includes(user.uid);

    if (!useLocalFallback && !String(post.id).startsWith("local_")) {
      try {
        await updateDoc(doc(db, "socialPosts", post.id), {
          likes: alreadyLiked ? arrayRemove(user.uid) : arrayUnion(user.uid),
        });
        return;
      } catch (err) {
        console.warn("Social like fallback:", err);
      }
    }

    post.likes = alreadyLiked ? likes.filter((u) => u !== user.uid) : [...likes, user.uid];
    saveLocalList(LOCAL_POSTS_KEY, posts);
    renderFeed();
  }

  async function removePost(post) {
    const user = getUser();
    if (!user || post.authorUid !== user.uid) return;
    if (!useLocalFallback && !String(post.id).startsWith("local_")) {
      try {
        await deleteDoc(doc(db, "socialPosts", post.id));
        toast("Post deleted");
        return;
      } catch (err) {
        console.warn("Social delete fallback:", err);
      }
    }
    posts = posts.filter((p) => p.id !== post.id);
    saveLocalList(LOCAL_POSTS_KEY, posts);
    renderFeed();
    toast("Post deleted");
  }

  async function removeMessage(msg) {
    const user = getUser();
    if (!user || msg.senderUid !== user.uid) return;
    if (!useLocalFallback && !String(msg.id).startsWith("dm_")) {
      try {
        await deleteDoc(doc(db, "socialMessages", msg.id));
        toast("Message deleted");
        return;
      } catch (err) {
        console.warn("Social DM delete fallback:", err);
      }
    }
    messages = messages.filter((m) => m.id !== msg.id);
    saveLocalList(LOCAL_DMS_KEY, messages);
    renderMessages();
    toast("Message deleted");
  }

  function renderFeed() {
    if (!dom.feedList) return;
    const user = getUser();
    const filtered = posts.filter((p) => {
      if (activeFilter === "all") return true;
      if (activeFilter === "progress") return p.type === "weight" || p.type === "calories";
      return p.type === activeFilter;
    });

    dom.feedList.innerHTML = "";
    if (filtered.length === 0) {
      const empty = document.createElement("div");
      empty.className = "social-empty-card";
      empty.textContent =
        activeFilter === "all"
          ? "No global posts yet — share a workout, exercise, or PR above!"
          : `No ${activeFilter} posts yet.`;
      dom.feedList.appendChild(empty);
      return;
    }

    filtered.forEach((post) => {
      const card = document.createElement("article");
      card.className = "social-post-card";

      const head = document.createElement("div");
      head.className = "social-post-head";

      const authorWrap = document.createElement("div");
      authorWrap.className = "social-post-author-wrap";
      const avatar = document.createElement("span");
      avatar.className = "social-avatar";
      avatar.textContent = getInitials(post.authorName);
      const authorMeta = document.createElement("div");
      const nameEl = document.createElement("strong");
      nameEl.className = "social-author-name";
      nameEl.textContent = post.authorName || "Athlete";
      const timeEl = document.createElement("span");
      timeEl.className = "social-post-time";
      timeEl.textContent = formatRelTime(post.createdAtMs);
      authorMeta.append(nameEl, timeEl);
      authorWrap.append(avatar, authorMeta);

      const badge = document.createElement("span");
      badge.className = `social-type-badge is-${post.type || "post"}`;
      badge.textContent = post.type || "post";
      head.append(authorWrap, badge);
      card.appendChild(head);

      if (post.title) {
        const titleEl = document.createElement("h3");
        titleEl.className = "social-post-title";
        titleEl.textContent = post.title;
        card.appendChild(titleEl);
      }

      const bodyEl = document.createElement("p");
      bodyEl.className = "social-post-body";
      bodyEl.textContent = post.body || "";
      card.appendChild(bodyEl);

      const attachment = renderRichAttachment(post);
      if (attachment) card.appendChild(attachment);

      const actions = document.createElement("div");
      actions.className = "social-post-actions";

      const likes = Array.isArray(post.likes) ? post.likes : [];
      const isLiked = Boolean(user && likes.includes(user.uid));
      const likeBtn = document.createElement("button");
      likeBtn.type = "button";
      likeBtn.className = "social-like-btn" + (isLiked ? " is-liked" : "");
      likeBtn.setAttribute("aria-pressed", String(isLiked));
      likeBtn.innerHTML = `
        <svg viewBox="0 0 24 24" fill="${isLiked ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
        </svg>
        <span>${likes.length}</span>
      `;
      likeBtn.addEventListener("click", () => toggleLike(post));
      actions.appendChild(likeBtn);

      if (user && post.authorUid === user.uid) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "social-del-btn";
        delBtn.textContent = "Delete";
        delBtn.addEventListener("click", () => removePost(post));
        actions.appendChild(delBtn);
      }

      card.appendChild(actions);
      dom.feedList.appendChild(card);
    });
  }

  function renderMessages() {
    if (!dom.messagesList) return;
    const user = getUser();
    dom.messagesList.innerHTML = "";

    if (messages.length === 0) {
      const empty = document.createElement("div");
      empty.className = "social-empty-card";
      empty.textContent = "No personal messages yet — send a message, workout, or exercise above!";
      dom.messagesList.appendChild(empty);
      return;
    }

    messages.forEach((msg) => {
      const card = document.createElement("article");
      card.className = "social-post-card";

      const head = document.createElement("div");
      head.className = "social-post-head";

      const authorWrap = document.createElement("div");
      authorWrap.className = "social-post-author-wrap";
      const avatar = document.createElement("span");
      avatar.className = "social-avatar";
      avatar.textContent = getInitials(msg.senderName);
      const authorMeta = document.createElement("div");
      const nameEl = document.createElement("strong");
      nameEl.className = "social-author-name";
      nameEl.textContent = msg.senderName || "Athlete";
      const routeEl = document.createElement("span");
      routeEl.className = "social-dm-route";
      routeEl.textContent = `To: ${msg.recipientEmail} · ${formatRelTime(msg.createdAtMs)}`;
      authorMeta.append(nameEl, routeEl);
      authorWrap.append(avatar, authorMeta);

      const badge = document.createElement("span");
      badge.className = `social-type-badge is-${msg.type || "post"}`;
      badge.textContent = msg.type === "message" ? "DM" : msg.type;
      head.append(authorWrap, badge);
      card.appendChild(head);

      if (msg.title) {
        const titleEl = document.createElement("h3");
        titleEl.className = "social-post-title";
        titleEl.textContent = msg.title;
        card.appendChild(titleEl);
      }

      const bodyEl = document.createElement("p");
      bodyEl.className = "social-post-body";
      bodyEl.textContent = msg.body || "";
      card.appendChild(bodyEl);

      const attachment = renderRichAttachment(msg);
      if (attachment) card.appendChild(attachment);

      if (user && msg.senderUid === user.uid) {
        const actions = document.createElement("div");
        actions.className = "social-post-actions";
        const spacer = document.createElement("span");
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "social-del-btn";
        delBtn.textContent = "Delete";
        delBtn.addEventListener("click", () => removeMessage(msg));
        actions.append(spacer, delBtn);
        card.appendChild(actions);
      }

      dom.messagesList.appendChild(card);
    });
  }

  function subscribeAll() {
    unsubscribeAll();
    try {
      const qPosts = query(collection(db, "socialPosts"), orderBy("createdAtMs", "desc"), limit(50));
      feedUnsub = onSnapshot(
        qPosts,
        (snap) => {
          setSyncMode(false);
          posts = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          renderFeed();
        },
        () => {
          setSyncMode(true);
          posts = loadLocalList(LOCAL_POSTS_KEY);
          renderFeed();
        }
      );

      const qDms = query(collection(db, "socialMessages"), orderBy("createdAtMs", "desc"), limit(50));
      dmUnsub = onSnapshot(
        qDms,
        (snap) => {
          messages = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          renderMessages();
        },
        () => {
          messages = loadLocalList(LOCAL_DMS_KEY);
          renderMessages();
        }
      );
    } catch {
      setSyncMode(true);
      posts = loadLocalList(LOCAL_POSTS_KEY);
      messages = loadLocalList(LOCAL_DMS_KEY);
      renderFeed();
      renderMessages();
    }
  }

  function unsubscribeAll() {
    if (feedUnsub) { feedUnsub(); feedUnsub = null; }
    if (dmUnsub) { dmUnsub(); dmUnsub = null; }
  }

  // --- Event Listeners ---
  if (dom.sectionTabs) {
    dom.sectionTabs.addEventListener("click", (e) => {
      const btn = e.target.closest(".social-section-btn");
      if (!btn || !btn.dataset.section) return;
      applySection(btn.dataset.section);
    });
  }

  if (dom.modeBar) {
    dom.modeBar.addEventListener("click", (e) => {
      const btn = e.target.closest(".social-mode-btn");
      if (!btn || !btn.dataset.mode) return;
      applyComposerMode(btn.dataset.mode);
    });
  }

  if (dom.dmModeBar) {
    dom.dmModeBar.addEventListener("click", (e) => {
      const btn = e.target.closest(".social-mode-btn");
      if (!btn || !btn.dataset.mode) return;
      applyDmMode(btn.dataset.mode);
    });
  }

  if (dom.filterBar) {
    dom.filterBar.addEventListener("click", (e) => {
      const btn = e.target.closest(".social-filter-chip");
      if (!btn || !btn.dataset.filter) return;
      activeFilter = btn.dataset.filter;
      dom.filterBar.querySelectorAll(".social-filter-chip").forEach((c) => {
        const act = c.dataset.filter === activeFilter;
        c.classList.toggle("is-active", act);
        c.setAttribute("aria-selected", String(act));
      });
      renderFeed();
    });
  }

  if (dom.bodyInput && dom.charCount) {
    dom.bodyInput.addEventListener("input", () => {
      dom.charCount.textContent = `${dom.bodyInput.value.length} / 1200`;
    });
  }

  if (dom.dmBodyInput && dom.dmCharCount) {
    dom.dmBodyInput.addEventListener("input", () => {
      dom.dmCharCount.textContent = `${dom.dmBodyInput.value.length} / 1200`;
    });
  }

  if (dom.composerForm) {
    dom.composerForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (dom.postSubmitBtn) dom.postSubmitBtn.disabled = true;

      let title = (dom.titleInput ? dom.titleInput.value : "").trim();
      let body = (dom.bodyInput ? dom.bodyInput.value : "").trim();
      let meta = {};

      if (activeMode === "workout") {
        const selId = dom.workoutSelect ? dom.workoutSelect.value : "";
        const item = cachedComposerData.workouts.find((w) => w.id === selId);
        if (item) {
          if (!title) title = item.title;
          body = body ? body : item.summary;
          meta = item.meta || {};
        }
      } else if (activeMode === "exercise") {
        const selName = dom.exerciseSelect ? dom.exerciseSelect.value : "";
        const ex = cachedComposerData.exercises.find((x) => x.name === selName);
        if (ex) {
          if (!title) title = ex.name;
          const noteText = body;
          body = body || `Shared ${ex.name} (${ex.group})`;
          meta = { ...(ex.meta || {}), note: (noteText || (ex.meta && ex.meta.note) || "").slice(0, 240) };
        }
      }

      const ok = await publishPost({ type: activeMode, title, body, meta });
      if (dom.postSubmitBtn) dom.postSubmitBtn.disabled = false;
      if (ok) {
        if (dom.titleInput) dom.titleInput.value = "";
        if (dom.bodyInput) dom.bodyInput.value = "";
        if (dom.charCount) dom.charCount.textContent = "0 / 1200";
        toast("Posted to Global Social!");
      }
    });
  }

  if (dom.dmComposerForm) {
    dom.dmComposerForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (dom.dmSendBtn) dom.dmSendBtn.disabled = true;

      const recipientEmail = (dom.dmRecipientInput ? dom.dmRecipientInput.value : "").trim();
      let body = (dom.dmBodyInput ? dom.dmBodyInput.value : "").trim();
      let title = "";
      let meta = {};

      if (activeDmMode === "workout") {
        const selId = dom.dmWorkoutSelect ? dom.dmWorkoutSelect.value : "";
        const item = cachedComposerData.workouts.find((w) => w.id === selId);
        if (item) {
          title = item.title;
          body = body || item.summary;
          meta = item.meta || {};
        }
      } else if (activeDmMode === "exercise") {
        const selName = dom.dmExerciseSelect ? dom.dmExerciseSelect.value : "";
        const ex = cachedComposerData.exercises.find((x) => x.name === selName);
        if (ex) {
          title = ex.name;
          const noteText = body;
          body = body || `Shared ${ex.name} (${ex.group})`;
          meta = { ...(ex.meta || {}), note: (noteText || (ex.meta && ex.meta.note) || "").slice(0, 240) };
        }
      }

      const ok = await sendDirectMessage({ recipientEmail, type: activeDmMode, title, body, meta });
      if (dom.dmSendBtn) dom.dmSendBtn.disabled = false;
      if (ok) {
        if (dom.dmBodyInput) dom.dmBodyInput.value = "";
        if (dom.dmCharCount) dom.dmCharCount.textContent = "0 / 1200";
        toast(`Sent to ${recipientEmail}!`);
      }
    });
  }

  if (dom.shareAddToSocialBtn) {
    dom.shareAddToSocialBtn.addEventListener("click", async () => {
      if (!window.__pliftSocialBridge || typeof window.__pliftSocialBridge.getSharePayload !== "function") return;
      dom.shareAddToSocialBtn.disabled = true;
      const payload = window.__pliftSocialBridge.getSharePayload();
      const ok = await publishPost(payload);
      dom.shareAddToSocialBtn.disabled = false;
      if (ok) {
        toast("Shared to Global Social!");
        applySection("global");
        window.__pliftSocialBridge.openSocialTab();
      }
    });
  }

  if (dom.backHomeBtn) {
    dom.backHomeBtn.addEventListener("click", () => {
      if (window.__pliftSocialBridge && typeof window.__pliftSocialBridge.goHome === "function") {
        window.__pliftSocialBridge.goHome();
      }
    });
  }

  window.addEventListener("plift:tabchange", (e) => {
    applyAdminAccessGate();
    if (e && e.detail && e.detail.tab === "social" && isAdminUser()) {
      populateComposerPickers();
      if (activeSection === "messages") renderMessages();
      else renderFeed();
    }
  });

  onAuthStateChanged(auth, async (fbUser) => {
    adminClaimVerified = false;
    if (fbUser && fbUser.emailVerified === true && typeof fbUser.getIdTokenResult === "function") {
      try {
        const res = await fbUser.getIdTokenResult();
        adminClaimVerified = Boolean(res && res.claims && res.claims.admin === true);
      } catch {
        adminClaimVerified = false;
      }
    }
    const allowed = applyAdminAccessGate();
    if (fbUser && allowed) {
      subscribeAll();
    } else {
      unsubscribeAll();
      posts = [];
      messages = [];
      renderFeed();
      renderMessages();
    }
  });

  applyAdminAccessGate();
  applySection("global");
  applyComposerMode("post");
  applyDmMode("message");
})();
