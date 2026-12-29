import { WEEKDAYS_LONG } from "/js/data/catalog.js";
import { parseISODate } from "/js/core/utils.js";
import { saveState } from "/js/core/db.js";
import { state } from "/js/core/state.js";
import { el } from "/js/core/dom.js";
import {
  ui, attachHoldToDelete, expandedSplitIds, openSplitNoteIds, splitSearchQuery, renderCalendar,
  updateSegmentedPill, flipReorderSwap, createDragHandleButton, openSplitDayEditor,
  removeSplitDay,
} from "/js/core/workspace.js";

  function renderBuilderHeaderAndMode() {
    const total = state.split.length;
    const trainingCount = state.split.filter((d) => !d.isRest).length;
    const restCount = total - trainingCount;
    el.splitSummary.textContent = `${total} day${total === 1 ? "" : "s"} · ${trainingCount} train, ${restCount} rest`;
    el.splitNameInput.value = state.splitName;

    const isContinuous = state.repeatMode === "continuous";
    el.modeContinuousBtn.setAttribute("aria-checked", String(isContinuous));
    el.modeWeeklyBtn.setAttribute("aria-checked", String(!isContinuous));
    updateSegmentedPill(el.repeatModeToggle, el.repeatPillIndicator);

    const showOverflow = !isContinuous && total > 7;
    el.weeklyOverflowNotice.hidden = !showOverflow;
    if (showOverflow) el.overflowCount.textContent = String(total);

    el.startDateInput.value = state.startDate;
  }

  function renderSplitList() {
    el.splitList.innerHTML = "";
    if (state.split.length === 0) {
      const empty = document.createElement("li");
      empty.className = "empty-state";
      empty.textContent = "Split cleared for your new cycle. Add your first day below.";
      el.splitList.appendChild(empty);
      return;
    }
    const startDow = parseISODate(state.startDate).getDay();
    const q = splitSearchQuery.trim().toLowerCase();
    const visibleDays = q
      ? state.split
          .map((day, idx) => ({ day, idx }))
          .filter(({ day }) => {
            if (day.name.toLowerCase().includes(q)) return true;
            return (day.exercises || []).some(
              (ex) =>
                (ex.name || "").toLowerCase().includes(q) ||
                (ex.muscleGroup || "").toLowerCase().includes(q)
            );
          })
      : state.split.map((day, idx) => ({ day, idx }));

    if (visibleDays.length === 0) {
      const empty = document.createElement("li");
      empty.className = "empty-state";
      empty.textContent = `No split days or exercises matching "${splitSearchQuery.trim()}".`;
      el.splitList.appendChild(empty);
      return;
    }

    visibleDays.forEach(({ day, idx }) => {
      const li = document.createElement("li");
      const isOverflow = state.repeatMode === "weekly" && idx >= 7;
      const isExpanded = expandedSplitIds.has(day.id);
      const exCount = (day.exercises || []).length;
      li.className =
        "split-item" +
        (day.isRest ? " is-rest" : "") +
        (isOverflow ? " is-overflow" : "") +
        (isExpanded ? " is-expanded" : "");
      li.dataset.id = day.id;

      // Hold-to-reorder (works with mouse & touch; 180ms press activates drag)
      let holdTimer = null;
      let isHolding = false;
      let movedDuringHold = false;
      let suppressClick = false;
      let startY = 0;

      const rowWrap = document.createElement("div");
      rowWrap.className = "split-item-row";

      const endHold = () => {
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
        if (isHolding) {
          isHolding = false;
          ui.draggedSplitId = null;
          li.classList.remove("is-holding", "is-dragging");
          el.splitList.querySelectorAll(".is-drop-target").forEach((n) => n.classList.remove("is-drop-target"));
          if (movedDuringHold) {
            suppressClick = true;
            setTimeout(() => { suppressClick = false; }, 120);
          }
        }
      };

      let lastHoldSwapAt = 0;
      rowWrap.addEventListener("pointerdown", (e) => {
        if (e.target.closest(".split-item-actions")) return;
        if (e.button !== undefined && e.button !== 0) return;
        movedDuringHold = false;
        lastHoldSwapAt = 0;
        startY = e.clientY;
        holdTimer = setTimeout(() => {
          isHolding = true;
          ui.draggedSplitId = day.id;
          if (expandedSplitIds.has(day.id)) {
            expandedSplitIds.delete(day.id);
            li.classList.remove("is-expanded");
            expandBtn.setAttribute("aria-expanded", "false");
          }
          li.classList.add("is-holding");
          if (typeof rowWrap.setPointerCapture === "function") {
            try { rowWrap.setPointerCapture(e.pointerId); } catch {}
          }
        }, 180);
      });

      rowWrap.addEventListener("pointermove", (e) => {
        if (!isHolding) {
          if (holdTimer && Math.abs(e.clientY - startY) > 10) {
            clearTimeout(holdTimer);
            holdTimer = null;
          }
          return;
        }
        movedDuringHold = true;
        const hit = document.elementFromPoint(e.clientX, e.clientY);
        const targetItem = hit ? hit.closest(".split-item") : null;
        el.splitList.querySelectorAll(".is-drop-target").forEach((n) => n.classList.remove("is-drop-target"));
        if (targetItem && targetItem !== li && targetItem.dataset.id) {
          targetItem.classList.add("is-drop-target");
          if (Date.now() - lastHoldSwapAt < 200) return;
          const fromIdx = state.split.findIndex((d) => d.id === day.id);
          const toIdx = state.split.findIndex((d) => d.id === targetItem.dataset.id);
          if (fromIdx !== -1 && toIdx !== -1 && fromIdx !== toIdx) {
            lastHoldSwapAt = Date.now();
            const copy = [...state.split];
            const [moved] = copy.splice(fromIdx, 1);
            copy.splice(toIdx, 0, moved);
            state.split = copy;
            // Reorder DOM nodes smoothly in place
            if (toIdx > fromIdx) targetItem.after(li);
            else targetItem.before(li);
            // Update D1..Dn numbers live
            el.splitList.querySelectorAll(".split-item").forEach((node, nIdx) => {
              const numEl = node.querySelector(".split-day-num");
              if (numEl) numEl.textContent = `D${nIdx + 1}`;
            });
            saveState();
          }
        }
      });

      rowWrap.addEventListener("pointerup", () => {
        const wasMoved = isHolding && movedDuringHold;
        endHold();
        if (wasMoved) {
          renderCalendar();
          renderBuilderHeaderAndMode();
        }
      });
      rowWrap.addEventListener("pointercancel", endHold);

      const toggleExpand = () => {
        if (suppressClick) return;
        if (expandedSplitIds.has(day.id)) expandedSplitIds.delete(day.id);
        else expandedSplitIds.add(day.id);
        const nowExp = expandedSplitIds.has(day.id);
        li.classList.toggle("is-expanded", nowExp);
        expandBtn.setAttribute("aria-expanded", String(nowExp));
      };

      const dayNum = document.createElement("span");
      dayNum.className = "split-day-num";
      dayNum.textContent = `D${idx + 1}`;
      dayNum.title = "Hold & drag to reorder";

      const trigger = document.createElement("button");
      trigger.type = "button";
      trigger.className = "split-item-trigger";
      trigger.setAttribute("aria-label", `Toggle ${day.name} details`);
      trigger.title = "Click to expand · Hold to reorder";
      trigger.addEventListener("click", toggleExpand);

      const dot = document.createElement("span");
      dot.className = "split-color-dot";
      dot.style.backgroundColor = day.color;

      const main = document.createElement("div");
      main.className = "split-item-main";

      const name = document.createElement("span");
      name.className = "split-item-name";
      name.textContent = day.name;

      const sub = document.createElement("span");
      sub.className = "split-item-sub";
      if (state.repeatMode === "weekly") {
        if (idx < 7) {
          const wd = WEEKDAYS_LONG[(startDow + idx) % 7];
          sub.textContent = `${wd}${day.isRest ? " · Rest" : ""}`;
        } else {
          sub.textContent = "Skipped in weekly mode";
        }
      } else {
        sub.textContent = day.isRest
          ? "Rest day"
          : `${exCount} ex · Tap to edit`;
      }

      main.append(name, sub);

      const badge = document.createElement("span");
      badge.className = "split-item-excount";
      badge.textContent = day.isRest && exCount === 0 ? "Rest" : `${exCount} ex`;

      trigger.append(dot, main, badge);

      const actions = document.createElement("div");
      actions.className = "split-item-actions";

      const gripBtn = createDragHandleButton(`Hold to reorder ${day.name}`);
      gripBtn.title = "Hold & drag to reorder split day";
      gripBtn.addEventListener("pointerdown", (e) => {
        if (e.button !== undefined && e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        let active = false;
        let moved = false;
        let lastGripSwapAt = 0;
        const startYPos = e.clientY;
        const activate = () => {
          if (active) return;
          active = true;
          isHolding = true;
          ui.draggedSplitId = day.id;
          if (expandedSplitIds.has(day.id)) {
            expandedSplitIds.delete(day.id);
            li.classList.remove("is-expanded");
            expandBtn.setAttribute("aria-expanded", "false");
          }
          li.classList.add("is-holding");
          gripBtn.classList.add("is-holding");
        };
        if (expandedSplitIds.has(day.id)) {
          expandedSplitIds.delete(day.id);
          li.classList.remove("is-expanded");
          expandBtn.setAttribute("aria-expanded", "false");
        }
        const timer = setTimeout(activate, 0);

        const onMove = (ev) => {
          if (!active) {
            if (Math.abs(ev.clientY - startYPos) >= 4) {
              clearTimeout(timer);
              activate();
            } else {
              return;
            }
          }
          ev.preventDefault();
          moved = true;
          const items = Array.from(el.splitList.querySelectorAll(".split-item"));
          let targetItem = null;
          for (const candidate of items) {
            if (candidate === li) continue;
            const r = candidate.getBoundingClientRect();
            if (ev.clientY >= r.top && ev.clientY <= r.bottom) {
              targetItem = candidate;
              break;
            }
          }
          items.forEach((n) => n.classList.remove("is-drop-target"));
          if (targetItem && targetItem.dataset.id) {
            targetItem.classList.add("is-drop-target");
            if (Date.now() - lastGripSwapAt < 200) return;
            const fromIdx = state.split.findIndex((d) => d.id === day.id);
            const toIdx = state.split.findIndex((d) => d.id === targetItem.dataset.id);
            if (fromIdx !== -1 && toIdx !== -1 && fromIdx !== toIdx) {
              lastGripSwapAt = Date.now();
              flipReorderSwap(el.splitList, ".split-item", () => {
                const copy = [...state.split];
                const [movedDay] = copy.splice(fromIdx, 1);
                copy.splice(toIdx, 0, movedDay);
                state.split = copy;
                if (toIdx > fromIdx) targetItem.after(li);
                else targetItem.before(li);
              });
              el.splitList.querySelectorAll(".split-item").forEach((node, nIdx) => {
                const numEl = node.querySelector(".split-day-num");
                if (numEl) numEl.textContent = `D${nIdx + 1}`;
              });
              saveState();
            }
          }
        };

        const cleanup = () => {
          clearTimeout(timer);
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", cleanup);
          window.removeEventListener("pointercancel", cleanup);
          gripBtn.classList.remove("is-holding");
          isHolding = false;
          ui.draggedSplitId = null;
          li.classList.remove("is-holding", "is-dragging");
          el.splitList.querySelectorAll(".is-drop-target").forEach((n) => n.classList.remove("is-drop-target"));
          if (moved) {
            suppressClick = true;
            setTimeout(() => { suppressClick = false; }, 120);
            renderCalendar();
            renderBuilderHeaderAndMode();
          }
        };

        window.addEventListener("pointermove", onMove, { passive: false });
        window.addEventListener("pointerup", cleanup);
        window.addEventListener("pointercancel", cleanup);
      });

      const expandBtn = document.createElement("button");
      expandBtn.type = "button";
      expandBtn.className = "mini-btn split-expand-btn";
      expandBtn.setAttribute("aria-expanded", String(isExpanded));
      expandBtn.setAttribute("aria-label", `Expand ${day.name}`);
      expandBtn.title = "Expand / collapse";
      expandBtn.innerHTML = `<svg class="expand-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>`;
      expandBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleExpand();
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "mini-btn danger";
      delBtn.disabled = state.split.length <= 1;
      delBtn.setAttribute("aria-label", `Remove ${day.name}`);
      delBtn.title = state.split.length <= 1 ? "Keep at least 1 day in your split" : "Hold to remove day";
      delBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`;
      attachHoldToDelete(delBtn, () => removeSplitDay(day.id), { label: "Hold", iconOnly: true });

      actions.append(gripBtn, expandBtn, delBtn);
      rowWrap.append(dayNum, trigger, actions);

      // Smooth collapsible drawer showing exercises preview + Edit button
      const drawer = document.createElement("div");
      drawer.className = "split-drawer";
      const drawerInner = document.createElement("div");
      drawerInner.className = "split-drawer-inner";
      const drawerContent = document.createElement("div");
      drawerContent.className = "split-drawer-content";

      if (exCount === 0) {
        const emptyMsg = document.createElement("span");
        emptyMsg.className = "split-drawer-empty";
        emptyMsg.textContent = day.isRest
          ? "Scheduled rest & recovery day."
          : "No exercises added yet.";
        drawerContent.appendChild(emptyMsg);
      } else {
        const previewList = document.createElement("div");
        previewList.className = "split-preview-list";
        (day.exercises || []).forEach((ex, exIdx) => {
          const noteKey = `${day.id}:${ex.id || exIdx}`;
          const hasNote = typeof ex.note === "string" && ex.note.trim().length > 0;
          const isNoteOpen = openSplitNoteIds.has(noteKey);

          const itemRow = document.createElement("div");
          itemRow.className = "split-preview-item" + (isNoteOpen ? " is-note-open" : "");

          const topRow = document.createElement("div");
          topRow.className = "split-preview-top";

          const left = document.createElement("div");
          left.className = "split-preview-left";
          const exName = document.createElement("span");
          exName.className = "split-preview-name";
          exName.textContent = ex.name;
          left.appendChild(exName);
          if (ex.muscleGroup) {
            const grpBadge = document.createElement("span");
            grpBadge.className = "split-preview-group";
            grpBadge.textContent = ex.muscleGroup;
            left.appendChild(grpBadge);
          }

          const sets = ex.sets || [];
          const meta = document.createElement("div");
          meta.className = "split-preview-meta";

          const weightLabel =
            sets[0] && sets[0].weightGoal !== "" ? `${sets[0].weightGoal} ${state.unit}` : "BW";
          const combinedPill = document.createElement("span");
          combinedPill.className = "split-preview-chip is-combined";
          combinedPill.textContent = `${sets.length} set${sets.length === 1 ? "" : "s"} · ${weightLabel}`;

          const editNoteBtn = document.createElement("button");
          editNoteBtn.type = "button";
          editNoteBtn.className = "split-preview-edit-btn" + (hasNote ? " has-note" : "");
          editNoteBtn.setAttribute("aria-label", `Notes and targets for ${ex.name}`);
          editNoteBtn.setAttribute("aria-expanded", String(isNoteOpen));
          editNoteBtn.title = hasNote ? ex.note : "Add or edit note";
          editNoteBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`;

          meta.append(combinedPill, editNoteBtn);
          topRow.append(left, meta);

          const noteRow = document.createElement("div");
          noteRow.className = "split-preview-note-row";
          noteRow.hidden = !isNoteOpen;

          const noteIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          noteIcon.setAttribute("viewBox", "0 0 24 24");
          noteIcon.setAttribute("fill", "none");
          noteIcon.setAttribute("stroke", "currentColor");
          noteIcon.setAttribute("stroke-width", "2");
          noteIcon.setAttribute("stroke-linecap", "round");
          noteIcon.setAttribute("stroke-linejoin", "round");
          noteIcon.setAttribute("aria-hidden", "true");
          noteIcon.innerHTML = `<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>`;

          const noteInput = document.createElement("input");
          noteInput.type = "text";
          noteInput.className = "split-preview-note-input";
          noteInput.maxLength = 140;
          noteInput.placeholder = "Add a note (e.g. pause 1s, 0-1 RIR, 150s rest)…";
          noteInput.value = typeof ex.note === "string" ? ex.note : "";
          noteInput.setAttribute("aria-label", `Note for ${ex.name}`);
          noteInput.addEventListener("pointerdown", (e) => e.stopPropagation());
          noteInput.addEventListener("click", (e) => e.stopPropagation());
          noteInput.addEventListener("input", () => {
            ex.note = noteInput.value.slice(0, 140);
            const nowHasNote = ex.note.trim().length > 0;
            editNoteBtn.classList.toggle("has-note", nowHasNote);
            editNoteBtn.title = nowHasNote ? ex.note : "Add or edit note";
            saveState();
          });

          editNoteBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
          editNoteBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            const willOpen = noteRow.hidden;
            noteRow.hidden = !willOpen;
            itemRow.classList.toggle("is-note-open", willOpen);
            editNoteBtn.setAttribute("aria-expanded", String(willOpen));
            if (willOpen) {
              openSplitNoteIds.add(noteKey);
              noteInput.focus();
            } else {
              openSplitNoteIds.delete(noteKey);
            }
          });

          noteRow.append(noteIcon, noteInput);
          itemRow.append(topRow, noteRow);
          previewList.appendChild(itemRow);
        });
        drawerContent.appendChild(previewList);
      }

      const drawerActions = document.createElement("div");
      drawerActions.className = "split-drawer-actions";
      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "split-add-ex-btn";
      const editIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      editIcon.setAttribute("viewBox", "0 0 24 24");
      editIcon.setAttribute("fill", "none");
      editIcon.setAttribute("stroke", "currentColor");
      editIcon.setAttribute("stroke-width", "2.2");
      editIcon.setAttribute("stroke-linecap", "round");
      editIcon.setAttribute("stroke-linejoin", "round");
      editIcon.setAttribute("aria-hidden", "true");
      editIcon.innerHTML = `<path d="M12 5v14M5 12h14"/>`;
      const editLbl = document.createElement("span");
      editLbl.textContent = "Add Exercise";
      editBtn.append(editIcon, editLbl);
      editBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        openSplitDayEditor(day.id);
      });
      drawerActions.appendChild(editBtn);
      drawerContent.appendChild(drawerActions);

      drawerInner.appendChild(drawerContent);
      drawer.appendChild(drawerInner);

      li.append(rowWrap, drawer);
      el.splitList.appendChild(li);
    });
  }

export { renderSplitList };

export function render() {
  renderBuilderHeaderAndMode();
  renderSplitList();
}
