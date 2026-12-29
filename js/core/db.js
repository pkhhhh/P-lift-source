import { db, doc, setDoc, serverTimestamp } from "/firebase-config.js";
import { MAX_FIRESTORE_DOC_BYTES, SAVE_DEBOUNCE_MS } from "/js/core/utils.js";
import {
  ISO_DATE_RE, isPlainObject, sanitizeEntries, sanitizeStateObject, state, session,
} from "/js/core/state.js";
import { el } from "/js/core/dom.js";
import { showToast, stopPlateSync } from "/js/core/workspace.js";

function generateClientWriteId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return `w_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

function getFriendlyFirestoreError(err) {
  const code = err && typeof err.code === "string" ? err.code : "";
  if (code === "permission-denied") {
    return {
      title: "Cloud sync permission denied",
      message: "Firestore blocked this write. Make sure firestore.rules is deployed for project p-lift and you are signed in.",
    };
  }
  if (code === "resource-exhausted") {
    return {
      title: "Cloud quota reached",
      message: "Firestore quota limit reached — export a JSON backup in Settings so your changes stay safe.",
    };
  }
  if (code === "unavailable") {
    return {
      title: "Offline — syncing paused",
      message: "Changes are queued locally by Firestore and will sync automatically when you're back online.",
    };
  }
  return {
    title: "Cloud sync error",
    message: "Could not save changes to Cloud Firestore. Check your connection or export a JSON backup in Settings.",
  };
}

  function showStorageErrorBanner(title, message) {
    if (!el || !el.storageErrorBanner) return;
    el.storageErrorTitle.textContent = title || "Cloud sync issue";
    el.storageErrorText.textContent = message || "An unexpected cloud sync error occurred.";
    el.storageErrorBanner.hidden = false;
  }

  function hideStorageErrorBanner() {
    if (!el || !el.storageErrorBanner) return;
    el.storageErrorBanner.hidden = true;
  }

  function stopFirestoreSync() {
    stopPlateSync();
    if (session.firestoreUnsub) {
      try {
        session.firestoreUnsub();
      } catch {
        // Ignore unsubscribe error
      }
      session.firestoreUnsub = null;
    }
    if (session.pendingSaveTimer) {
      clearTimeout(session.pendingSaveTimer);
      session.pendingSaveTimer = null;
    }
  }

  function getLiveBackupKey(uid = session.currentUser && session.currentUser.userId) {
    return uid ? `plift_live_backup_${uid}` : null;
  }

  function saveLiveLocalBackup(iso, entry) {
    const key = getLiveBackupKey();
    if (!key || !iso || !entry) return;
    try {
      window.localStorage.setItem(key, JSON.stringify({ iso, entry, savedAt: Date.now() }));
    } catch {
      // Ignore storage quota errors
    }
  }

  function clearLiveLocalBackup() {
    const key = getLiveBackupKey();
    if (!key) return;
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  }

  function countValidWorkingSetsInEntry(entry) {
    if (!entry || !entry.workoutLog || !Array.isArray(entry.workoutLog.exercises)) return 0;
    let total = 0;
    entry.workoutLog.exercises.forEach((ex) => {
      (Array.isArray(ex && ex.sets) ? ex.sets : []).forEach((s) => {
        if (!s) return;
        if (
          s.skipped ||
          s.done === true ||
          (s.weightDone !== "" && s.weightDone != null) ||
          (s.repsDone !== "" && s.repsDone != null) ||
          (s.repsLeft !== "" && s.repsLeft != null) ||
          (s.repsRight !== "" && s.repsRight != null) ||
          (typeof s.note === "string" && s.note.trim() !== "")
        ) {
          total += 1;
        }
      });
    });
    return total;
  }

  function recoverLiveLocalBackup() {
    const key = getLiveBackupKey();
    if (!key || session.dataWriteBlocked) return false;
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (!parsed || !ISO_DATE_RE.test(parsed.iso) || !isPlainObject(parsed.entry)) {
        clearLiveLocalBackup();
        return false;
      }
      const cleanMap = sanitizeEntries({ [parsed.iso]: parsed.entry });
      const recovered = cleanMap[parsed.iso];
      const recoveredCount = countValidWorkingSetsInEntry(recovered);
      const existingCount = countValidWorkingSetsInEntry(state.entries && state.entries[parsed.iso]);
      if (recovered && recoveredCount > existingCount) {
        state.entries[parsed.iso] = recovered;
        saveState();
        void flushPendingSave();
        showToast("Recovered unsaved workout progress");
        return true;
      }
      clearLiveLocalBackup();
    } catch {
      clearLiveLocalBackup();
    }
    return false;
  }

  async function persistStateToCloud() {
    if (!session.currentUser || !session.currentUser.userId || session.dataWriteBlocked) return false;
    const uid = session.currentUser.userId;
    const cleanState = JSON.parse(JSON.stringify(sanitizeStateObject(state)));
    const serialized = JSON.stringify(cleanState);
    if (new Blob([serialized]).size > MAX_FIRESTORE_DOC_BYTES) {
      const msg = "Your saved history is approaching the 1 MB cloud document limit. Export a JSON backup in Settings.";
      showStorageErrorBanner("Cloud document size limit", msg);
      showToast(msg, 4500);
      return false;
    }

    const writeId = generateClientWriteId();
    session.lastLocalWriteId = writeId;

    const payload = {
      schemaVersion: 1,
      uid,
      clientWriteId: writeId,
      updatedAt: serverTimestamp(),
      onboardingCompleted: Boolean(cleanState.onboardingCompleted),
      state: cleanState,
    };

    const writePromise = setDoc(doc(db, "users", uid), payload)
      .then(() => {
        if (session.currentUser?.userId !== uid || session.lastLocalWriteId !== writeId) return true;
        clearLiveLocalBackup();
        return true;
      })
      .catch((err) => {
        if (session.currentUser?.userId !== uid) return false;
        const info = getFriendlyFirestoreError(err);
        showStorageErrorBanner(info.title, info.message);
        const now = Date.now();
        if (now - session.lastStorageWarnAt > 5000 && typeof el !== "undefined" && el && el.appToast) {
          session.lastStorageWarnAt = now;
          showToast(info.message, 4000);
        }
        return false;
      });

    session.activeSavePromise = writePromise;
    return writePromise;
  }

  async function flushPendingSave() {
    if (session.pendingSaveTimer) {
      clearTimeout(session.pendingSaveTimer);
      session.pendingSaveTimer = null;
      return persistStateToCloud();
    }
    if (session.activeSavePromise) {
      try {
        return await session.activeSavePromise;
      } catch {
        return false;
      }
    }
    return true;
  }

  function saveState() {
    if (!session.currentUser || !session.currentUser.userId) return false;
    if (session.dataWriteBlocked) {
      showStorageErrorBanner(
        "Saving paused to protect your data",
        "Your cloud data could not be read cleanly, so automatic writes are paused. Restore a backup in Settings."
      );
      return false;
    }
    if (session.pendingSaveTimer) clearTimeout(session.pendingSaveTimer);
    session.pendingSaveTimer = setTimeout(() => {
      session.pendingSaveTimer = null;
      persistStateToCloud();
    }, SAVE_DEBOUNCE_MS);
    return true;
  }

export {
  getFriendlyFirestoreError, showStorageErrorBanner, hideStorageErrorBanner, stopFirestoreSync,
  saveLiveLocalBackup, recoverLiveLocalBackup, persistStateToCloud, flushPendingSave, saveState,
};
