import {
  state,
  MIN_GRID_ROWS,
  padRows,
  captureUndoSnapshot,
  commitMutation,
  bumpRevision,
} from "./state.js";

export const AUTOSAVE_DEBOUNCE_MS = 45000;
export const MAX_AUTOSAVE_SNAPSHOTS = 10;

let invokeFn = typeof window !== "undefined" ? window.__TAURI__?.core?.invoke : null;
let confirmFn = null;
let infoFn = null;
let onRestoredFn = null;
let onUiSyncFn = null;
let onOpenSidebarFn = null;

let debounceTimer = null;
let lastAutosavedSig = null;
let inFlightSavePromise = null;
let closeFlushPromise = null;
let cachedSnapshots = [];
let sidebarOpen = false;
let activeUntitledSnapshotId = null;
let untitledSessionEpoch = 0;

export function configureAutosave(opts = {}) {
  if ("invoke" in opts) invokeFn = opts.invoke || null;
  if ("confirmModal" in opts) confirmFn = opts.confirmModal || null;
  if ("infoModal" in opts) infoFn = opts.infoModal || null;
  if ("onRestored" in opts) onRestoredFn = opts.onRestored || null;
  if ("onUiSync" in opts) onUiSyncFn = opts.onUiSync || null;
  if ("onOpenSidebar" in opts) onOpenSidebarFn = opts.onOpenSidebar || null;
}

function getSourceName(path) {
  const s = String(path || "").trim();
  if (!s) return "Untitled";
  const parts = s.split(/[\\/]/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : "Untitled";
}

function cloneEnergyProfileSafe(ep) {
  return {
    name: String(ep?.name ?? ""),
    sex: ep?.sex === "m" ? "m" : "w",
    age: Number(ep?.age ?? 37),
    heightCm: Number(ep?.heightCm ?? 170),
    weightKg: Number(ep?.weightKg ?? 65),
    palIndex: Number(ep?.palIndex ?? 99),
    activityChoices: Array.isArray(ep?.activityChoices)
      ? [...ep.activityChoices]
      : [-1, -1, -1, -1, -1, -1, -1],
    activityRates: Array.isArray(ep?.activityRates)
      ? [...ep.activityRates]
      : [0, 2, 4, 8, 15, 25, 35, 45, 60],
    activityMinutes: Array.isArray(ep?.activityMinutes)
      ? [...ep.activityMinutes]
      : [420, 1020, 0, 0, 0, 0, 0, 0, 0],
  };
}

export function buildAutosaveInput() {
  const snap = captureUndoSnapshot();
  const rows = snap.doc.rows || [];
  let itemCount = 0;
  let foodCount = 0;
  for (const r of rows) {
    if (!r) continue;
    const hasContent = r.kind !== "empty" || r.name || r.code || r.grams || r.portion || r.gramsText;
    if (hasContent) itemCount += 1;
    if (r.kind === "food" && r.code) foodCount += 1;
  }
  const recFile = String(snap.pref.recFile || "");
  const recGroupIndex = Math.max(0, Math.round(Number(snap.pref.recGroupIndex) || 0));
  const contentSig = `${snap.docSig}|${recFile}|${recGroupIndex}`;
  const sourcePath = state.currentFilePath || null;
  return {
    sourceName: getSourceName(state.currentFilePath),
    sourcePath,
    overwriteId: !sourcePath && activeUntitledSnapshotId ? activeUntitledSnapshotId : null,
    itemCount,
    foodCount,
    days: Math.max(1, Math.round(Number(snap.doc.days) || 1)),
    recFile,
    recGroupIndex,
    contentSig,
    payload: {
      rows: snap.doc.rows,
      days: snap.doc.days,
      footerLines: snap.doc.footerLines,
      energyProfile: snap.doc.energyProfile,
      targetEnergyKcal: snap.doc.targetEnergyKcal,
      recFile,
      recGroupIndex,
      displayIndices: [...(snap.pref.displayIndices || [])],
      kcal: Boolean(snap.pref.kcal),
      use123058: Boolean(snap.pref.use123058),
      showPortionCol: Boolean(snap.pref.showPortionCol),
    },
  };
}

export function getAutosaveCount() {
  return cachedSnapshots.length;
}

export function isHistorySidebarOpen() {
  return sidebarOpen;
}

export function setHistorySidebarOpen(open) {
  const next = Boolean(open);
  if (sidebarOpen === next) return sidebarOpen;
  sidebarOpen = next;
  if (sidebarOpen) {
    onOpenSidebarFn?.();
    renderHistorySidebar();
    refreshAutosaveList().catch(() => {});
  } else {
    renderHistorySidebar();
  }
  onUiSyncFn?.();
  return sidebarOpen;
}

export function toggleHistorySidebar() {
  return setHistorySidebarOpen(!sidebarOpen);
}

export async function refreshAutosaveList() {
  if (!invokeFn) {
    renderHistorySidebar();
    onUiSyncFn?.();
    return cachedSnapshots;
  }
  try {
    const list = await invokeFn("list_autosave_snapshots_cmd");
    cachedSnapshots = Array.isArray(list) ? list.slice(0, MAX_AUTOSAVE_SNAPSHOTS) : [];
  } catch {
    // Keep existing list cleanly if backend is unavailable
  }
  renderHistorySidebar();
  onUiSyncFn?.();
  return cachedSnapshots;
}

export async function saveAutosaveNow(reason = "debounce") {
  if (inFlightSavePromise) {
    try {
      await inFlightSavePromise;
    } catch {
      // ignore prior failure before checking current state
    }
  }
  if (!state.loaded || !state.dirty || !invokeFn) return null;
  const input = buildAutosaveInput();
  if (reason !== "force" && input.contentSig === lastAutosavedSig) {
    return null;
  }
  const startEpoch = untitledSessionEpoch;
  const run = (async () => {
    try {
      const meta = await invokeFn("save_autosave_snapshot_cmd", { input });
      lastAutosavedSig = input.contentSig;
      if (startEpoch === untitledSessionEpoch && !input.sourcePath && meta?.id) {
        activeUntitledSnapshotId = meta.id;
      }
      if (meta && meta.id) {
        cachedSnapshots = [
          meta,
          ...cachedSnapshots.filter((item) => item.id !== meta.id),
        ].slice(0, MAX_AUTOSAVE_SNAPSHOTS);
      }
      renderHistorySidebar();
      onUiSyncFn?.();
      return meta || null;
    } catch {
      return null;
    } finally {
      if (inFlightSavePromise === run) inFlightSavePromise = null;
    }
  })();
  inFlightSavePromise = run;
  return run;
}

export function cancelPendingAutosave({ resetLastSig = true, resetUntitledSlot = false } = {}) {
  if (debounceTimer !== null) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  if (resetLastSig) {
    lastAutosavedSig = null;
  }
  if (resetUntitledSlot) {
    untitledSessionEpoch += 1;
    activeUntitledSnapshotId = null;
  }
}

export function scheduleAutosaveFromState() {
  if (debounceTimer !== null) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  if (!state.loaded || !state.dirty || !invokeFn) return;
  const sig = buildAutosaveInput().contentSig;
  if (sig === lastAutosavedSig) return;
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    saveAutosaveNow("debounce");
  }, AUTOSAVE_DEBOUNCE_MS);
  if (typeof debounceTimer?.unref === "function") debounceTimer.unref();
}

export function getPendingCloseFlush() {
  return closeFlushPromise;
}

export function flushAutosaveOnClose() {
  cancelPendingAutosave({ resetLastSig: false });
  if (closeFlushPromise) return closeFlushPromise;
  if (!state.loaded || !state.dirty || !invokeFn) {
    return Promise.resolve(null);
  }
  const run = saveAutosaveNow("close")
    .catch(() => null)
    .finally(() => {
      if (closeFlushPromise === run) closeFlushPromise = null;
    });
  closeFlushPromise = run;
  return run;
}

export async function deleteAutosaveSnapshot(id) {
  if (!id || !invokeFn) return false;
  try {
    const target = cachedSnapshots.find((s) => s.id === id);
    await invokeFn("delete_autosave_snapshot_cmd", { id });
    if (target && target.contentSig === lastAutosavedSig) {
      lastAutosavedSig = null;
    }
    if (id === activeUntitledSnapshotId) {
      untitledSessionEpoch += 1;
      activeUntitledSnapshotId = null;
    }
    cachedSnapshots = cachedSnapshots.filter((s) => s.id !== id);
    renderHistorySidebar();
    onUiSyncFn?.();
    return true;
  } catch (err) {
    infoFn?.({ title: "Delete Error", message: String(err) });
    return false;
  }
}

export async function clearAllAutosaveSnapshots() {
  if (!invokeFn || !cachedSnapshots.length) return false;
  const executeClear = async () => {
    try {
      await invokeFn("clear_autosave_snapshots_cmd");
      cachedSnapshots = [];
      lastAutosavedSig = null;
      untitledSessionEpoch += 1;
      activeUntitledSnapshotId = null;
      renderHistorySidebar();
      onUiSyncFn?.();
      return true;
    } catch (err) {
      infoFn?.({ title: "Clear Error", message: String(err) });
      return false;
    }
  };
  if (!confirmFn) return executeClear();
  return new Promise((resolve) => {
    let settled = false;
    const done = (val) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };
    confirmFn({
      title: "Clear Unsaved History",
      message: "Delete all saved snapshots from Unsaved File History?",
      buttons: [
        {
          label: "Clear All",
          primary: true,
          onClick: async () => done(await executeClear()),
        },
        { label: "Cancel", onClick: () => done(false) },
      ],
      onClose: () => done(false),
    });
  });
}

function applyRestoredSnapshotRecord(rec) {
  const p = rec?.payload || {};
  const preSnap = captureUndoSnapshot();

  commitMutation((s) => {
    const rawRows = Array.isArray(p.rows) ? p.rows : [];
    s.rows = padRows(rawRows);
    if (s.rows.length > MIN_GRID_ROWS) s.rows.length = MIN_GRID_ROWS;

    const d = parseInt(p.days ?? rec.days ?? 1, 10);
    s.days = Number.isFinite(d) && d >= 1 ? Math.min(32767, d) : 1;

    if (Array.isArray(p.footerLines)) {
      s.footerLines = [...p.footerLines];
    }
    if (p.energyProfile && typeof p.energyProfile === "object") {
      s.energyProfile = cloneEnergyProfileSafe(p.energyProfile);
    }
    if ("targetEnergyKcal" in p) {
      s.targetEnergyKcal = p.targetEnergyKcal ?? null;
    }

    const rf = p.recFile || rec.recFile;
    if (rf && s.recFiles && Object.prototype.hasOwnProperty.call(s.recFiles, rf)) {
      s.recFile = rf;
    }
    const groupList = s.recFiles?.[s.recFile] || [];
    const gi = parseInt(p.recGroupIndex ?? rec.recGroupIndex ?? 0, 10);
    if (groupList.length) {
      s.recGroupIndex = Number.isFinite(gi)
        ? Math.min(Math.max(0, gi), groupList.length - 1)
        : 0;
    }

    s.activeCell = { row: 0, col: s.showCodeCol ? 2 : 1 };
    s.selectionRange = null;
  }, { preSnap });

  // Restored recovery content is not saved back to disk yet, so always mark dirty
  state.dirty = true;
  bumpRevision();

  cancelPendingAutosave({ resetLastSig: false });
  lastAutosavedSig = buildAutosaveInput().contentSig;

  setHistorySidebarOpen(false);
  onRestoredFn?.(rec);
  return true;
}

export async function restoreAutosaveSnapshot(id) {
  if (!id || !invokeFn) return false;
  if (!state.loaded) {
    infoFn?.({
      title: "Information",
      message: "Please select a NutriSurvey data folder first.",
    });
    return false;
  }

  let rec;
  try {
    rec = await invokeFn("load_autosave_snapshot_cmd", { id });
  } catch (err) {
    infoFn?.({ title: "Restore Error", message: String(err) });
    return false;
  }

  if (!rec || !rec.payload || !Array.isArray(rec.payload.rows)) {
    infoFn?.({ title: "Restore Error", message: "Snapshot data is invalid or incomplete." });
    return false;
  }

  if (!state.dirty || !confirmFn) {
    return applyRestoredSnapshotRecord(rec);
  }

  return new Promise((resolve) => {
    let settled = false;
    const done = (val) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };
    confirmFn({
      title: "Confirm Restore",
      message: "Replace current unsaved changes with this autosave snapshot?",
      buttons: [
        {
          label: "Restore",
          primary: true,
          onClick: () => done(applyRestoredSnapshotRecord(rec)),
        },
        { label: "Cancel", onClick: () => done(false) },
      ],
      onClose: () => done(false),
    });
  });
}

function formatSnapshotTime(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return "";
  try {
    const d = new Date(n);
    const pad2 = (v) => String(v).padStart(2, "0");
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const dateStr = `${pad2(d.getDate())} ${months[d.getMonth()]} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
    return dateStr;
  } catch {
    return "";
  }
}

export function renderHistorySidebar() {
  if (typeof document === "undefined") return;
  const pane = document.getElementById("history-pane");
  if (!pane) return;

  pane.classList.toggle("hidden", !sidebarOpen);
  pane.setAttribute?.("aria-hidden", sidebarOpen ? "false" : "true");

  if (!sidebarOpen) {
    pane.innerHTML = "";
    return;
  }

  pane.innerHTML = "";

  const header = document.createElement("div");
  header.className = "history-header";

  const title = document.createElement("span");
  title.className = "history-title";
  title.textContent = "Unsaved History";

  const headerActions = document.createElement("div");
  headerActions.className = "history-header-actions";

  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.id = "history-clear-btn";
  clearBtn.className = "history-clear-btn";
  clearBtn.textContent = "Clear All";
  clearBtn.disabled = cachedSnapshots.length === 0;
  clearBtn.onclick = () => {
    clearAllAutosaveSnapshots();
  };

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.id = "history-close-btn";
  closeBtn.className = "history-close-btn";
  closeBtn.title = "Close panel";
  closeBtn.textContent = "×";
  closeBtn.onclick = () => {
    setHistorySidebarOpen(false);
  };

  headerActions.appendChild(clearBtn);
  headerActions.appendChild(closeBtn);
  header.appendChild(title);
  header.appendChild(headerActions);
  pane.appendChild(header);

  const body = document.createElement("div");
  body.className = "history-body";

  if (!cachedSnapshots.length) {
    const empty = document.createElement("div");
    empty.className = "history-empty";
    const emptyTitle = document.createElement("div");
    emptyTitle.className = "history-empty-title";
    emptyTitle.textContent = "No unsaved snapshots yet";
    const emptySub = document.createElement("div");
    emptySub.className = "history-empty-sub";
    emptySub.textContent = "Unsaved edits are captured automatically after 45s or when closing.";
    empty.appendChild(emptyTitle);
    empty.appendChild(emptySub);
    body.appendChild(empty);
  } else {
    for (const item of cachedSnapshots) {
      const card = document.createElement("div");
      card.className = "history-card";
      card.dataset.snapshotId = item.id;

      const top = document.createElement("div");
      top.className = "history-card-top";

      const nameEl = document.createElement("span");
      nameEl.className = "history-card-name";
      nameEl.textContent = item.sourceName || "Untitled";
      if (item.sourcePath) nameEl.title = item.sourcePath;

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "history-card-del";
      delBtn.title = "Delete snapshot";
      delBtn.textContent = "×";
      delBtn.onclick = (e) => {
        e?.stopPropagation?.();
        deleteAutosaveSnapshot(item.id);
      };

      top.appendChild(nameEl);
      top.appendChild(delBtn);

      const meta = document.createElement("div");
      meta.className = "history-card-meta";
      const rowsCnt = Number.isFinite(Number(item.itemCount)) ? Number(item.itemCount) : 0;
      const daysVal = Math.max(1, Number(item.days) || 1);
      const timeStr = formatSnapshotTime(item.savedAtMs);
      meta.textContent = `${timeStr ? `${timeStr} · ` : ""}${rowsCnt} ${rowsCnt === 1 ? "line" : "lines"} · ${daysVal}d`;

      const actions = document.createElement("div");
      actions.className = "history-card-actions";

      const restoreBtn = document.createElement("button");
      restoreBtn.type = "button";
      restoreBtn.className = "history-restore-btn";
      restoreBtn.textContent = "Restore";
      restoreBtn.onclick = () => {
        restoreAutosaveSnapshot(item.id);
      };

      actions.appendChild(restoreBtn);
      card.appendChild(top);
      card.appendChild(meta);
      card.appendChild(actions);
      body.appendChild(card);
    }
  }

  pane.appendChild(body);
}
