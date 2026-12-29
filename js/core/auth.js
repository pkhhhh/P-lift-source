import { db, doc, getDoc, onSnapshot } from "/firebase-config.js";
import {
  getFriendlyFirestoreError, showStorageErrorBanner, hideStorageErrorBanner, stopFirestoreSync,
  recoverLiveLocalBackup, persistStateToCloud,
} from "/js/core/db.js";
import {
  isPlainObject, createDefaultState, createFreshUserState, sanitizeStateObject, state,
  replaceStateData, session,
} from "/js/core/state.js";
import { el } from "/js/core/dom.js";
import {
  authSessionSeq, liveISO, router, renderAll, startPlateSync, renderNewDayColors,
  resetRuntimeState, startOnboardingFlow, maybeShowPatchNotes,
} from "/js/core/workspace.js";

function getFriendlyFirebaseAuthError(err, mode = "signin") {
  const code = err && typeof err.code === "string" ? err.code : "";
  switch (code) {
    case "auth/invalid-email":
      return { message: "Please enter a valid email address.", fields: ["email"] };
    case "auth/email-already-in-use":
      return { message: "An account with this email already exists. Try signing in instead.", fields: ["email"] };
    case "auth/weak-password":
      return { message: "Password is too weak. Use at least 8 characters.", fields: ["password"] };
    case "auth/invalid-credential":
    case "auth/user-not-found":
    case "auth/wrong-password":
      return { message: "Invalid email or password.", fields: ["email", "password"] };
    case "auth/user-disabled":
      return { message: "This account has been disabled.", fields: ["email"] };
    case "auth/too-many-requests":
      return { message: "Too many attempts. Please wait a moment and try again.", fields: [] };
    case "auth/network-request-failed":
      return { message: "Network error — check your internet connection and try again.", fields: [] };
    case "auth/operation-not-allowed":
      return {
        message: "Email/Password sign-in is not enabled yet in your Firebase Console (Authentication → Sign-in method).",
        fields: [],
      };
    default:
      return {
        message:
          mode === "signup"
            ? "Could not create your account. Please try again."
            : mode === "reset"
            ? "Could not send password reset email. Please check the email and try again."
            : "Could not sign in. Please try again.",
        fields: [],
      };
  }
}

  // --- Firebase Auth Gate & Cloud Firestore Sync ---
  function clearAuthMessages() {
    el.authError.textContent = "";
    el.authError.hidden = true;
    if (el.authInfo) {
      el.authInfo.textContent = "";
      el.authInfo.hidden = true;
    }
    if (el.authDisplayName) el.authDisplayName.removeAttribute("aria-invalid");
    el.authEmail.removeAttribute("aria-invalid");
    el.authPassword.removeAttribute("aria-invalid");
    el.authConfirmPassword.removeAttribute("aria-invalid");
  }

  function setAuthError(message, invalidFields = []) {
    if (el.authInfo) {
      el.authInfo.textContent = "";
      el.authInfo.hidden = true;
    }
    el.authError.textContent = message;
    el.authError.hidden = false;
    if (el.authDisplayName) {
      el.authDisplayName.setAttribute("aria-invalid", String(invalidFields.includes("displayName")));
    }
    el.authEmail.setAttribute("aria-invalid", String(invalidFields.includes("email")));
    el.authPassword.setAttribute("aria-invalid", String(invalidFields.includes("password")));
    el.authConfirmPassword.setAttribute("aria-invalid", String(invalidFields.includes("confirm")));
  }

  function setAuthInfo(message) {
    el.authError.textContent = "";
    el.authError.hidden = true;
    if (el.authInfo) {
      el.authInfo.textContent = message;
      el.authInfo.hidden = false;
    }
  }

  function resetPasswordVisibility(inputEl, toggleBtn, showLabel) {
    inputEl.type = "password";
    toggleBtn.setAttribute("aria-pressed", "false");
    toggleBtn.setAttribute("aria-label", showLabel);
  }

  function setAuthLoading(isLoading, customLabel = "") {
    session.authBusy = isLoading;
    el.authSubmitBtn.disabled = isLoading;
    el.authModeSignInBtn.disabled = isLoading;
    el.authModeSignUpBtn.disabled = isLoading;
    if (el.authDisplayName) el.authDisplayName.disabled = isLoading;
    el.authEmail.disabled = isLoading;
    if (el.authForgotBtn) el.authForgotBtn.disabled = isLoading;
    el.authPassword.disabled = isLoading;
    el.authConfirmPassword.disabled = isLoading;
    el.authPasswordToggle.disabled = isLoading;
    el.authConfirmToggle.disabled = isLoading;
    el.authSpinner.hidden = !isLoading;
    if (isLoading) {
      el.authSubmitText.textContent =
        customLabel || (session.authMode === "signup" ? "Creating account…" : "Signing in…");
    } else {
      el.authSubmitText.textContent = session.authMode === "signup" ? "Sign Up & Start Guided Setup" : "Sign In";
    }
  }

  const SIGNUPS_DISABLED = false;
  const SIGNUPS_DISABLED_MSG = "Sign-ups are temporarily disabled. Please check back later.";

  function setAuthMode(mode) {
    session.authMode = mode === "signup" ? "signup" : "signin";
    const isSignUp = session.authMode === "signup";
    el.authSubmitText.textContent = isSignUp
      ? (SIGNUPS_DISABLED ? "Sign Ups Disabled" : "Sign Up & Start Guided Setup")
      : "Sign In";
    el.authModeSignInBtn.setAttribute("aria-selected", String(!isSignUp));
    el.authModeSignUpBtn.setAttribute("aria-selected", String(isSignUp));
    if (el.authDisplayNameWrap) el.authDisplayNameWrap.hidden = !isSignUp;
    if (el.authForgotBtn) el.authForgotBtn.hidden = isSignUp;
    el.authConfirmWrap.hidden = !isSignUp;
    el.authConfirmPassword.required = isSignUp && !SIGNUPS_DISABLED;
    el.authDeviceNote.hidden = !isSignUp;
    el.authPassword.setAttribute("autocomplete", isSignUp ? "new-password" : "current-password");
    el.authSubtitle.textContent = isSignUp
      ? (SIGNUPS_DISABLED ? SIGNUPS_DISABLED_MSG : "Create your P-lift cloud account")
      : "Sign in to sync your workouts & split";

    clearAuthMessages();
    el.authPassword.value = "";
    el.authConfirmPassword.value = "";
    resetPasswordVisibility(el.authPassword, el.authPasswordToggle, "Show password");
    resetPasswordVisibility(el.authConfirmPassword, el.authConfirmToggle, "Show confirm password");
    setAuthLoading(false);
    if (isSignUp && SIGNUPS_DISABLED) {
      el.authSubmitBtn.disabled = true;
      setAuthError(SIGNUPS_DISABLED_MSG);
    } else {
      el.authSubmitBtn.disabled = false;
    }
  }

  function showAuthGate(defaultMode = "signin", { showWelcome = true } = {}) {
    const installed = navigator.userAgent.includes("PLiftApp/");
    if (installed) showWelcome = false;
    document.getElementById("authBackToWelcomeBtn").hidden = installed;
    stopFirestoreSync();
    session.currentUser = null;
    document.documentElement.setAttribute("data-auth", "locked");
    document.documentElement.setAttribute("data-auth-view", showWelcome ? "welcome" : "form");
    document.documentElement.setAttribute("data-theme", "dark");
    // Reset inline CSS variables so locked auth gate always renders dark
    ["--accent", "--accent-text", "--accent-soft", "--bg", "--bg-elevated", "--bg-card", "--bg-hover", "--border", "--border-strong"].forEach((prop) => {
      document.documentElement.style.removeProperty(prop);
    });
    if (showWelcome && window.location.pathname === "/") {
      try {
        window.history.replaceState(null, "", "/welcome");
      } catch {
        // Ignore history errors
      }
    }
    if (el.authDisplayName) el.authDisplayName.value = "";
    el.authEmail.value = "";
    el.authPassword.value = "";
    el.authConfirmPassword.value = "";

    setAuthMode(defaultMode);
  }

  async function activateFirebaseSession(fbUser, seq) {
    stopFirestoreSync();
    resetRuntimeState();
    hideStorageErrorBanner();

    const fallbackName = fbUser.email ? fbUser.email.split("@")[0].slice(0, 24) : "Athlete";
    const displayName =
      (fbUser.displayName && fbUser.displayName.trim()) ||
      (session.pendingSignUpDisplayName && session.pendingSignUpDisplayName.trim()) ||
      fallbackName;
    session.pendingSignUpDisplayName = "";
    const createdAt =
      fbUser.metadata && fbUser.metadata.creationTime
        ? new Date(fbUser.metadata.creationTime).toISOString()
        : new Date().toISOString();

    session.currentUser = {
      userId: fbUser.uid,
      username: displayName,
      email: fbUser.email || "",
      createdAt,
    };

    const userDocRef = doc(db, "users", fbUser.uid);
    let initialLoaded = false;
    let isNewUser = false;

    try {
      const snap = await getDoc(userDocRef);
      if (seq !== authSessionSeq) return;

      if (snap.exists()) {
        const docData = snap.data();
        const rawState = isPlainObject(docData) && isPlainObject(docData.state) ? docData.state : docData;
        if (isPlainObject(rawState)) {
          replaceStateData(sanitizeStateObject(rawState));
          if (typeof docData.onboardingCompleted === "boolean") {
            state.onboardingCompleted = docData.onboardingCompleted;
          }
        } else {
          session.dataWriteBlocked = true;
          replaceStateData(createDefaultState());
          showStorageErrorBanner(
            "Corrupted cloud data",
            "Your saved cloud data could not be parsed cleanly. Automatic writes are paused — restore a JSON backup in Settings."
          );
        }
      } else {
        isNewUser = true;
        replaceStateData(createFreshUserState());
        await persistStateToCloud();
      }
      initialLoaded = true;
    } catch (err) {
      if (seq !== authSessionSeq) return;
      const info = getFriendlyFirestoreError(err);
      session.dataWriteBlocked = true;
      replaceStateData(createDefaultState());
      showStorageErrorBanner(info.title, info.message);
      initialLoaded = true;
    }

    if (seq !== authSessionSeq || !initialLoaded) return;
    startPlateSync(fbUser.uid);

    // Restore any unsynced live workout progress saved locally before an unexpected reload/tab close
    recoverLiveLocalBackup();

    document.documentElement.setAttribute("data-auth", "authenticated");
    document.documentElement.removeAttribute("data-auth-view");
    renderNewDayColors();
    const shouldLaunchOnboarding =
      isNewUser ||
      state.onboardingCompleted !== true;

    if (shouldLaunchOnboarding) {
      await router.navigate("calendar", { restore: true });
      if (seq !== authSessionSeq) return;
      startOnboardingFlow({ isRestart: false });
    } else {
      if (window.location.pathname === "/welcome" || window.location.pathname.startsWith("/welcome/")) {
        try {
          window.history.replaceState(null, "", "/");
        } catch {
          // Ignore history errors
        }
      }
      await router.restore();
      if (seq !== authSessionSeq) return;
      if (!el.settingsDialog.open) maybeShowPatchNotes();
    }

    // Real-time cloud sync across tabs & devices (ignores local echo writes)
    session.firestoreUnsub = onSnapshot(
      userDocRef,
      (snap) => {
        if (seq !== authSessionSeq || !snap.exists()) return;
        if (snap.metadata && snap.metadata.hasPendingWrites) return;
        const docData = snap.data();
        if (!isPlainObject(docData)) return;
        if (docData.clientWriteId && docData.clientWriteId === session.lastLocalWriteId) return;
        if (session.pendingSaveTimer) return;
        const rawState = isPlainObject(docData.state) ? docData.state : null;
        if (!rawState) return;
        const keepTab = state.activeTab;
        const activeLiveIso = liveISO;
        const activeLiveEntry = activeLiveIso && state.entries ? state.entries[activeLiveIso] : null;
        session.dataWriteBlocked = false;
        replaceStateData(sanitizeStateObject(rawState));
        if (activeLiveIso && activeLiveEntry) {
          state.entries[activeLiveIso] = activeLiveEntry;
        }
        state.activeTab = keepTab;
        renderAll();
      },
      (err) => {
        if (seq !== authSessionSeq) return;
        const info = getFriendlyFirestoreError(err);
        showStorageErrorBanner(info.title, info.message);
      }
    );
  }

export {
  getFriendlyFirebaseAuthError, clearAuthMessages, setAuthError, setAuthInfo, setAuthLoading,
  SIGNUPS_DISABLED, SIGNUPS_DISABLED_MSG, setAuthMode, showAuthGate, activateFirebaseSession,
};
