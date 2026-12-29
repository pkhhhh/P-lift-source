import { EQUIPMENT_FILTERS } from "/exercises-3d.js";
import { BASE_EXERCISE_REPO } from "/js/data/catalog.js";
import { saveState } from "/js/core/db.js";
import { state, makeId } from "/js/core/state.js";
import { el } from "/js/core/dom.js";
import {
  ui, attachHoldToDelete, getAllRepoExercises, renderCustomMusclePicker, getAllRepoGroups,
  ensureTalktoFitCatalogLoaded, openAddToSplitDialog, createExerciseInfoButton,
  openExerciseInfo, normalizeExerciseKey, customPrimarySelection, customSecondarySelection,
  showToast, toggleCustomMusclePopover,
} from "/js/core/workspace.js";
import { mapMuscleToSvgZone, getAnatomyStyle, createAnatomySVG } from "/js/data/anatomy.js";

  function renderExercisesRepo() {
    if (!el.repoMusclePills || !el.repoExerciseGrid) return;
    ensureTalktoFitCatalogLoaded();
    const groups = getAllRepoGroups();
    if (ui.selectedRepoGroup !== "All" && !groups.includes(ui.selectedRepoGroup)) {
      const mapped = mapMuscleToSvgZone(ui.selectedRepoGroup);
      // The map also offers broad zones when the catalog lists only their subgroups.
      ui.selectedRepoGroup = groups.some(group => mapMuscleToSvgZone(group) === mapped) ? mapped : "All";
    }
    const allItems = getAllRepoExercises();

    // Sync custom muscle picker UI
    renderCustomMusclePicker();

    // Render muscle group pill chips (collapsed to 3 bubbles by default: All, active/first, More +N)
    el.repoMusclePills.innerHTML = "";
    const allPills = ["All", ...groups];
    const shouldCollapse = !ui.repoPillsExpanded && allPills.length > 3;
    const secondPill =
      ui.selectedRepoGroup !== "All" && groups.includes(ui.selectedRepoGroup)
        ? ui.selectedRepoGroup
        : groups[0];
    const visiblePills = shouldCollapse ? ["All", secondPill] : allPills;

    visiblePills.forEach((groupName) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "repo-pill" + (ui.selectedRepoGroup === groupName ? " is-active" : "");
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(ui.selectedRepoGroup === groupName));
      btn.textContent = groupName;
      btn.addEventListener("click", () => {
        ui.selectedRepoGroup = groupName;
        ui.repoVisibleCount = 48;
        renderExercisesRepo();
      });
      el.repoMusclePills.appendChild(btn);
    });

    if (allPills.length > 3) {
      const hiddenCount = allPills.length - visiblePills.length;
      const toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.className = "repo-pill is-more-toggle";
      toggleBtn.setAttribute("aria-expanded", String(ui.repoPillsExpanded));
      toggleBtn.textContent = ui.repoPillsExpanded ? "Less" : `More +${hiddenCount}`;
      toggleBtn.addEventListener("click", () => {
        ui.repoPillsExpanded = !ui.repoPillsExpanded;
        renderExercisesRepo();
      });
      el.repoMusclePills.appendChild(toggleBtn);
    }

    // Render Equipment Filter Pills (collapsed with More/Less toggle, wrapping with no horizontal scroll)
    if (el.repoEquipmentPills) {
      el.repoEquipmentPills.innerHTML = "";
      const eqAll = EQUIPMENT_FILTERS;
      const shouldCollapseEq = !ui.repoEqPillsExpanded && eqAll.length > 3;
      const secondEq =
        ui.selectedRepoEquipment !== "All" && eqAll.includes(ui.selectedRepoEquipment)
          ? ui.selectedRepoEquipment
          : eqAll[1] || "Barbell";
      const visibleEqPills = shouldCollapseEq ? ["All", secondEq] : eqAll;

      visibleEqPills.forEach((eqName) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "repo-eq-pill" + (ui.selectedRepoEquipment === eqName ? " is-active" : "");
        btn.setAttribute("role", "tab");
        btn.setAttribute("aria-selected", String(ui.selectedRepoEquipment === eqName));
        btn.textContent = eqName === "All" ? "All Equipment" : eqName;
        btn.addEventListener("click", () => {
          ui.selectedRepoEquipment = eqName;
          ui.repoVisibleCount = 48;
          renderExercisesRepo();
        });
        el.repoEquipmentPills.appendChild(btn);
      });

      if (eqAll.length > 3) {
        const hiddenEqCount = eqAll.length - visibleEqPills.length;
        const eqToggleBtn = document.createElement("button");
        eqToggleBtn.type = "button";
        eqToggleBtn.className = "repo-eq-pill is-more-toggle";
        eqToggleBtn.setAttribute("aria-expanded", String(ui.repoEqPillsExpanded));
        eqToggleBtn.textContent = ui.repoEqPillsExpanded ? "Less" : `More +${hiddenEqCount}`;
        eqToggleBtn.addEventListener("click", () => {
          ui.repoEqPillsExpanded = !ui.repoEqPillsExpanded;
          renderExercisesRepo();
        });
        el.repoEquipmentPills.appendChild(eqToggleBtn);
      }
    }

    // Render interactive Focus Body Map Banner
    if (el.repoFocusSvgWrap) {
      const activeCat = BASE_EXERCISE_REPO.find((c) => c.group === ui.selectedRepoGroup);
      el.repoFocusTitle.textContent = ui.selectedRepoGroup === "All" ? "Full Body" : ui.selectedRepoGroup;
      el.repoFocusSub.textContent =
        ui.selectedRepoGroup === "All"
          ? "Tap a muscle group pill above or click directly on the body map"
          : activeCat && activeCat.secondary && activeCat.secondary.length > 0
          ? `Primary: ${ui.selectedRepoGroup} · Secondary: ${activeCat.secondary.join(", ")}`
          : `Primary target: ${ui.selectedRepoGroup}`;
      el.repoFocusSvgWrap.innerHTML = createAnatomySVG(
        ui.selectedRepoGroup === "All" ? null : ui.selectedRepoGroup,
        activeCat ? activeCat.secondary : [],
        true
      );
      if (getAnatomyStyle() !== "classic") {
        const shortcuts = document.createElement("div");
        shortcuts.className = "map-shortcuts";
        for (const group of ["Back", "Shoulders"]) {
          const button = document.createElement("button");
          button.type = "button";
          button.dataset.group = group;
          button.className = "repo-pill";
          button.textContent = "All " + group.toLowerCase();
          shortcuts.append(button);
        }
        el.repoFocusSvgWrap.append(shortcuts);
      }
      const seen = new Set();
      el.repoFocusSvgWrap.querySelectorAll("[data-group]").forEach((node) => {
        const grp = node.dataset.group;
        node.setAttribute("aria-pressed", String(grp === ui.selectedRepoGroup));
        if (seen.has(grp)) node.setAttribute("tabindex", "-1");
        seen.add(grp);
        const setPairHover = (active) => {
          el.repoFocusSvgWrap
            .querySelectorAll(`[data-group="${grp}"]`)
            .forEach((peer) => peer.classList.toggle("is-pair-hover", active));
        };
        const selectGrp = () => {
          ui.selectedRepoGroup = grp;
          ui.repoVisibleCount = 48;
          renderExercisesRepo();
        };
        node.addEventListener("mouseenter", () => setPairHover(true));
        node.addEventListener("mouseleave", () => setPairHover(false));
        node.addEventListener("focus", () => setPairHover(true));
        node.addEventListener("blur", () => setPairHover(false));
        node.addEventListener("click", selectGrp);
        node.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            selectGrp();
            el.repoFocusSvgWrap.querySelector('[data-group="' + grp + '"]')?.focus({ preventScroll: true });
          }
        });
      });
    }

    // Filter exercises by selected muscle group (supports both exact 22 TalktoFit muscles & SVG zones), equipment, & search query
    const q = ui.repoSearchQuery.trim().toLowerCase();
    const selLower = ui.selectedRepoGroup.toLowerCase();
    const selZone = mapMuscleToSvgZone(ui.selectedRepoGroup);
    const matchesSelectedGroup = (item) => {
      if (ui.selectedRepoGroup === "All") return true;
      const prims = item.primaryGroups || [item.group];
      if (prims.some((p) => p.toLowerCase() === selLower)) return true;
      if (Array.isArray(item.muscles) && item.muscles.some((m) => m.name.toLowerCase() === selLower && (m.share || 0) >= 0.45)) {
        return true;
      }
      // When in Classic mode or clicking a broad SVG zone, match all mapped TalktoFit sub-muscles too
      if (getAnatomyStyle() === "classic" || ["back", "shoulders", "chins"].includes(selLower)) {
        return prims.some((p) => mapMuscleToSvgZone(p) === selZone);
      }
      return false;
    };

    const filtered = allItems.filter((item) => {
      if (!matchesSelectedGroup(item)) return false;
      if (ui.selectedRepoEquipment !== "All" && item.equipment !== ui.selectedRepoEquipment) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        (item.equipment || "").toLowerCase().includes(q) ||
        (item.primaryGroups || []).some((p) => p.toLowerCase().includes(q)) ||
        (item.secondary || []).some((s) => s.toLowerCase().includes(q))
      );
    });

    // When a specific TalktoFit muscle is chosen, sort highest muscle activation share first
    if (ui.selectedRepoGroup !== "All") {
      const shareOf = (item) => {
        if (!Array.isArray(item.muscles) || item.muscles.length === 0) {
          return (item.primaryGroups || [item.group]).some((p) => p.toLowerCase() === selLower) ? 1 : 0.5;
        }
        const hits = item.muscles.filter((m) => m.name.toLowerCase() === selLower);
        return hits.length > 0 ? Math.max(...hits.map((m) => m.share || 0)) : 0.5;
      };
      filtered.sort((a, b) => shareOf(b) - shareOf(a));
    }

    const eqSuffix = ui.selectedRepoEquipment !== "All" ? ` · ${ui.selectedRepoEquipment}` : "";
    el.exercisesSubtitle.textContent =
      ui.selectedRepoGroup === "All"
        ? `${filtered.length} exercise${filtered.length === 1 ? "" : "s"} across ${groups.length} muscle groups${eqSuffix}`
        : `${filtered.length} exercise${filtered.length === 1 ? "" : "s"} for ${ui.selectedRepoGroup}${eqSuffix}`;

    el.repoExerciseGrid.innerHTML = "";
    if (filtered.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.style.gridColumn = "1 / -1";
      empty.textContent = "No matching exercises found. Try clearing filters or add a custom exercise above!";
      el.repoExerciseGrid.appendChild(empty);
      return;
    }

    // Collect saved notes from split templates and latest workout logs (normalized name key)
    const exNotesMap = new Map();
    const pushNote = (exName, noteText, label) => {
      const clean = String(noteText || "").trim();
      if (!clean) return;
      const key = normalizeExerciseKey(exName);
      if (!key) return;
      if (!exNotesMap.has(key)) exNotesMap.set(key, []);
      const arr = exNotesMap.get(key);
      if (!arr.some((n) => n.text.toLowerCase() === clean.toLowerCase())) {
        arr.push({ label, text: clean });
      }
    };
    (Array.isArray(state.split) ? state.split : []).forEach((day, dIdx) => {
      (Array.isArray(day && day.exercises) ? day.exercises : []).forEach((ex) => {
        if (ex && ex.note) pushNote(ex.name, ex.note, `D${dIdx + 1}`);
      });
    });
    const sortedEntryKeys = Object.keys(state.entries || {}).sort((a, b) => b.localeCompare(a));
    sortedEntryKeys.forEach((iso) => {
      const log = state.entries[iso] && state.entries[iso].workoutLog;
      if (!log || !Array.isArray(log.exercises)) return;
      log.exercises.forEach((ex) => {
        if (!ex || !Array.isArray(ex.sets)) return;
        ex.sets.forEach((s, sIdx) => {
          if (s && s.note) pushNote(ex.name, s.note, `${iso} · #${sIdx + 1}`);
        });
      });
    });

    filtered.slice(0, ui.repoVisibleCount).forEach((item) => {
      const card = document.createElement("div");
      card.className = "repo-card";

      const top = document.createElement("div");
      top.className = "repo-card-top";

      const titleWrap = document.createElement("div");
      const nameEl = document.createElement("h3");
      nameEl.className = "repo-card-name";
      nameEl.textContent = item.name;
      const badgesWrap = document.createElement("div");
      badgesWrap.className = "repo-card-badges";
      if (item.talktofitId) {
        const badge3d = document.createElement("span");
        badge3d.className = "repo-card-group is-3d";
        badge3d.textContent = "3D";
        badgesWrap.appendChild(badge3d);
      }
      (item.primaryGroups || [item.group]).slice(0, 2).forEach((pg) => {
        const grpBadge = document.createElement("span");
        grpBadge.className = "repo-card-group";
        grpBadge.textContent = pg;
        badgesWrap.appendChild(grpBadge);
      });
      if (item.equipment && item.equipment !== "Other") {
        const eqBadge = document.createElement("span");
        eqBadge.className = "repo-card-group is-equipment";
        eqBadge.textContent = item.equipment;
        badgesWrap.appendChild(eqBadge);
      }
      (item.secondary || []).slice(0, 1).forEach((sg) => {
        const secBadge = document.createElement("span");
        secBadge.className = "repo-card-group is-secondary";
        secBadge.textContent = sg;
        badgesWrap.appendChild(secBadge);
      });
      titleWrap.append(nameEl, badgesWrap);

      const infoBtn = createExerciseInfoButton(() => item.name);
      top.append(titleWrap, infoBtn);

      const media = document.createElement("div");
      media.className = "repo-card-media";
      media.innerHTML = createAnatomySVG(item.primaryGroups || [item.group], item.secondary || [], false);

      const cueEl = document.createElement("p");
      cueEl.className = "repo-card-cue";
      cueEl.textContent = item.cue || "Controlled range of motion with proper form.";

      const savedNotes = exNotesMap.get(normalizeExerciseKey(item.name)) || [];
      let notesWrap = null;
      if (savedNotes.length > 0) {
        notesWrap = document.createElement("div");
        notesWrap.className = "repo-card-notes";
        savedNotes.slice(0, 3).forEach((n) => {
          const noteLine = document.createElement("div");
          noteLine.className = "repo-card-note-item";
          const noteTag = document.createElement("span");
          noteTag.className = "repo-card-note-tag";
          noteTag.textContent = n.label;
          const noteText = document.createElement("span");
          noteText.className = "repo-card-note-text";
          noteText.textContent = n.text;
          noteLine.append(noteTag, noteText);
          notesWrap.appendChild(noteLine);
        });
      }

      const actions = document.createElement("div");
      actions.className = "repo-card-actions";

      const leftActions = document.createElement("div");
      leftActions.style.display = "inline-flex";
      leftActions.style.alignItems = "center";
      leftActions.style.gap = "6px";
      leftActions.style.flexWrap = "wrap";

      const addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "btn btn-primary btn-xs";
      addBtn.textContent = "+ Add to Split";
      addBtn.addEventListener("click", () => openAddToSplitDialog(item));

      if (item.talktofitId) {
        const view3dBtn = document.createElement("button");
        view3dBtn.type = "button";
        view3dBtn.className = "btn btn-ghost btn-xs repo-view-3d-btn";
        view3dBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg><span>3D Form</span>`;
        view3dBtn.title = `View interactive 3D form for ${item.name}`;
        view3dBtn.addEventListener("click", () => openExerciseInfo(item.name));
        leftActions.append(addBtn, view3dBtn);
      } else {
        const ytLink = document.createElement("a");
        ytLink.className = "yt-form-link";
        ytLink.href = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${item.name} proper form tutorial`)}`;
        ytLink.target = "_blank";
        ytLink.rel = "noopener noreferrer";
        ytLink.title = `Watch ${item.name} form tutorials on YouTube`;
        ytLink.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8ZM9.6 15.6V8.4l6.2 3.6-6.2 3.6Z"/></svg><span>Form</span>`;
        leftActions.append(addBtn, ytLink);
      }
      actions.appendChild(leftActions);

      if (item.isCustom && item.customId) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "mini-btn danger";
        delBtn.title = "Hold to remove custom exercise";
        delBtn.setAttribute("aria-label", `Delete ${item.name}`);
        delBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`;
        attachHoldToDelete(delBtn, () => {
          state.customExercises = state.customExercises.filter((ce) => ce.id !== item.customId);
          saveState();
          renderExercisesRepo();
        });
        actions.appendChild(delBtn);
      }

      card.append(top, media, cueEl);
      if (notesWrap) card.appendChild(notesWrap);
      card.appendChild(actions);
      el.repoExerciseGrid.appendChild(card);
    });

    if (filtered.length > ui.repoVisibleCount) {
      const moreWrap = document.createElement("div");
      moreWrap.className = "repo-load-more-wrap";
      const remaining = filtered.length - ui.repoVisibleCount;
      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "btn btn-ghost repo-load-more-btn";
      moreBtn.textContent = `Load more (${Math.min(48, remaining)} of ${remaining} remaining)`;
      moreBtn.addEventListener("click", () => {
        ui.repoVisibleCount += 48;
        renderExercisesRepo();
      });
      moreWrap.appendChild(moreBtn);
      el.repoExerciseGrid.appendChild(moreWrap);
    }
  }

export { renderExercisesRepo };

  // Exercises Repository Events
  el.exerciseSearchInput.addEventListener("input", () => {
    ui.repoSearchQuery = el.exerciseSearchInput.value;
    ui.repoVisibleCount = 48;
    renderExercisesRepo();
  });

  el.customMuscleTrigger.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleCustomMusclePopover();
  });

  document.addEventListener("click", (e) => {
    if (el.customMusclePopover && !el.customMusclePopover.hidden && !el.customMusclePicker.contains(e.target)) {
      toggleCustomMusclePopover(false);
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && el.customMusclePopover && !el.customMusclePopover.hidden) {
      toggleCustomMusclePopover(false);
    }
  });

  el.repoAddCustomForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const rawName = el.repoCustomName.value.trim().slice(0, 48);
    if (!rawName) return;
    const primaryGroups = customPrimarySelection.length > 0 ? [...customPrimarySelection] : ["Chest"];
    const secondary = customSecondarySelection.filter((g) => !primaryGroups.includes(g));
    state.customExercises.push({
      id: makeId(),
      name: rawName,
      group: primaryGroups[0],
      primaryGroups,
      secondary,
    });
    saveState();
    el.repoCustomName.value = "";
    toggleCustomMusclePopover(false);
    ui.selectedRepoGroup = primaryGroups[0];
    renderExercisesRepo();
    const sideNote = secondary.length > 0 ? ` (+ ${secondary.join(", ")})` : "";
    showToast(`Added "${rawName}" to ${primaryGroups.join(", ")}${sideNote}`);
  });

export { renderExercisesRepo as render };
