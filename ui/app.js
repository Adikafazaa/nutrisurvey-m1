import {
  state,
  padRows,
  emptyRow,
  onStateChange,
  loadPrefs,
  savePrefs,
  addRecentFile,
  removeRecentFile,
  commitMutation,
  undoMutation,
  redoMutation,
  clearHistory,
  markHistorySaved,
  bumpRevision,
  getCachedWorkspaceResult,
  storeCachedWorkspaceResult,
  cutSelectedRows,
  copySelectedRows,
  pasteAtActiveRow,
  insertLineAtActiveRow,
  deleteSelectedContents,
  deleteEmptyLines,
  roundHalfEven,
  formatNative,
  tsvToHtmlTable,
  sanitizeDisplayIndices,
  DEFAULT_DISPLAY_INDICES,
  clampUiZoom,
  normalizeUiTheme,
  UI_ZOOM_STEP,
} from "./state.js";
import { renderGrid, setGridActions, handleGridKeydown, isEditingCell, initGridInteractions, updateRowCellsInPlace, syncGridFrozenMode, insertAutoSumRow } from "./grid.js";
import {
  initHeaderUI,
  setHeaderHandlers,
  updateHeaderUI,
  renderAnalysisPanel,
  closeMenus,
  restoreGridFocus,
  isGridContextMenuOpen,
  enhanceGridContextMenu,
  handleGridContextMenuKeydown,
} from "./header.js";
import {
  configureAutosave,
  refreshAutosaveList,
  scheduleAutosaveFromState,
  cancelPendingAutosave,
  flushAutosaveOnClose,
  getPendingCloseFlush,
  toggleHistorySidebar,
  isHistorySidebarOpen,
  setHistorySidebarOpen,
  getAutosaveCount,
  renderHistorySidebar,
} from "./autosave.js";
import {
  configureAiChatbot,
  initAiChatbot,
  toggleAiSidebar,
  isAiSidebarOpen,
  setAiSidebarOpen,
  openAiSettingsModal,
} from "./ai_chatbot.js";
import {
  isModalOpen,
  showModal,
  closeModal,
  handleTopModalUndoKeydown,
  openFoodSelectModal,
  openPortionsModal,
  openHeadingsModal,
  openFoodSearchModal,
  openSortModal,
  openOptionsModal,
  openChooseNutrientsModal,
  openEnergyModal,
  openChartModal,
  openPrintoutModal,
  openRecommendationsModal,
  openDeficitModal,
  openFoodGroupsModal,
  openAdjustEnergyModal,
  openHelpModal,
  openInputBoxModal,
  openMessageModal,
  openRecipeCompositionModal,
  openFoodPictureModal,
} from "./modals.js";
import {
  openMultiAnalysisModal,
  openShoppingListModal,
  openFfqModal,
  openDietHistoryModal,
  openModifyFoodDbModal,
  openIncludeFoodsModal,
  openEditPortionSizesModal,
  openRecipesModal,
  saveRecordAsRecipe,
  exportFoodsFile,
  importFoodsFile,
  openDescriptionsModal,
  openImportPreviousModal,
  openAnthroModal,
} from "./modals_extra.js";

const { invoke } = window.__TAURI__.core;
const { open, save } = window.__TAURI__.dialog;

configureAutosave({
  invoke,
  confirmModal: openMessageModal,
  infoModal: openMessageModal,
  onOpenSidebar: () => closeMenus(),
  onRestored: () => {
    populateRecGroups(false);
    syncWorkspace();
    restoreGridFocus();
  },
  onUiSync: () => updateHeaderUI(),
});

function setDisplayMode(mode) {
  const prevMode = state.displayMode;
  if (prevMode === mode && getCachedWorkspaceResult(mode, state.activeCell.row)) return;
  state.displayMode = mode;
  return applyDisplayModeOrCursor(mode, { needGridRender: false, needFrozenSync: prevMode === "NC" || mode === "NC" });
}

async function copyReportToClipboard() {
  if (!state.loaded) return false;
  let analysis = state.displayMode === "TA" || state.displayMode === "AN"
    ? state.workspaceResult?.analysis
    : null;
  if (!analysis) {
    try {
      const wsTa = await invoke("compute_workspace", {
        rows: state.rows,
        activeRow: state.activeCell.row,
        displayIndices: state.displayIndices,
        recFile: state.recFile,
        recGroupIndex: state.recGroupIndex,
        kcal: state.kcal,
        days: state.days,
        use123058: state.use123058,
        targetEnergyKcal: state.targetEnergyKcal,
        displayMode: "TA",
      });
      analysis = wsTa?.analysis || state.workspaceResult?.analysis || null;
    } catch {}
  }

  const lines = [];
  lines.push(`Food record: ${state.currentFilePath || "(Unsaved)"}`);
  lines.push("Food\tAmount");
  for (const r of state.rows) {
    if (!r || r.kind === "empty") continue;
    if (r.kind === "heading") {
      lines.push(String(r.name || "").trim());
    } else if (r.kind === "food") {
      const g = r.gramsText && String(r.gramsText).trim() ? String(r.gramsText).trim() : formatNative(r.grams || 0, 1);
      lines.push(`${r.name}\t${g} g`);
    }
  }
  if (analysis?.rows?.length) {
    lines.push("");
    lines.push("Nutrient\tResult\tRecommended\t% Rec");
    for (const nr of analysis.rows) {
      if (!nr || !nr.name) continue;
      const amt = nr.unavailable ? "-" : `${formatNative(nr.amount ?? 0, 1)} ${nr.unit || ""}`.trim();
      const rec = nr.recommended != null ? `${formatNative(nr.recommended, 1)} ${nr.unit || ""}`.trim() : "-";
      const pct = nr.pctOfRec != null ? `${Math.round(nr.pctOfRec)} %` : "-";
      lines.push(`${nr.name}\t${amt}\t${rec}\t${pct}`);
    }
  }

  const plain = lines.join("\r\n");
  const isMac = /Mac|iPhone|iPad/i.test(typeof navigator !== "undefined" ? (navigator.platform || navigator.userAgent || "") : "");
  if (isMac) {
    const escRtfTxt = (s) => String(s ?? "").replace(/([\\{}])/g, "\\$1");
    const rtfLines = lines.map((ln) => `${escRtfTxt(ln).replace(/\t/g, "\\tab ")}\\par `).join("");
    const rtf = `{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Times New Roman;}}\\f0\\fs22\\tx4600\\tx6500\\tx8400 ${rtfLines}}`;
    try {
      const ok = await invoke("copy_rtf_to_clipboard", { rtf, plain });
      if (ok) {
        openMessageModal({ title: "Clipboard", message: "Laporan analisis gizi berhasil disalin ke clipboard." });
        return true;
      }
    } catch {}
  }

  const html = tsvToHtmlTable(plain);
  try {
    if (html && navigator.clipboard?.write && typeof ClipboardItem !== "undefined" && typeof Blob !== "undefined") {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/plain": new Blob([plain], { type: "text/plain" }),
          "text/html": new Blob([html], { type: "text/html" }),
        }),
      ]);
    } else if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(plain);
    } else {
      throw new Error("Clipboard API tidak tersedia.");
    }
    openMessageModal({ title: "Clipboard", message: "Laporan analisis gizi berhasil disalin ke clipboard." });
    return true;
  } catch (err) {
    openMessageModal({ title: "Clipboard Error", message: String(err) });
    return false;
  }
}

async function selectDataFolder() {
  try {
    const dir = await open({ directory: true, multiple: false });
    if (dir) await loadFolder(dir);
  } catch (err) {
    openMessageModal({ title: "Data Folder Error", message: String(err) });
  }
}

configureAiChatbot({
  invoke,
  showModal,
  closeModal,
  infoModal: openMessageModal,
  onToggleSidebar: () => {
    closeMenus();
    updateHeaderUI();
    requestAnimationFrame(() => {
      if (state.loaded && state.displayMode === "NC") syncGridFrozenMode();
    });
  },
  onResizeSidebar: () => {
    requestAnimationFrame(() => {
      if (state.loaded && state.displayMode === "NC") syncGridFrozenMode();
    });
  },
  onSetDisplayMode: setDisplayMode,
  onViewAction: (act) => {
    const kind = act?.action;
    if (kind === "set_theme" && act.theme) {
      applyUiTheme(act.theme, true);
      return true;
    }
    if (kind === "zoom_in") { applyUiZoom(state.uiZoom + UI_ZOOM_STEP); return true; }
    if (kind === "zoom_out") { applyUiZoom(state.uiZoom - UI_ZOOM_STEP); return true; }
    if (kind === "zoom_reset") { applyUiZoom(1.0); return true; }
    if (kind === "set_zoom") { applyUiZoom(Number(act.zoomPercent || 100) / 100); return true; }
    return false;
  },
  onEditAction: (act, payload) => {
    if (act === "undo") return undoMutation();
    if (act === "redo") return redoMutation();
    if (act === "insert_empty_line") { insertLineAtActiveRow(); return true; }
    if (act === "delete_empty_lines") { deleteEmptyLines(); return true; }
    if (act === "cut") { cutSelectedRows(); return true; }
    if (act === "copy") { copySelectedRows(); return true; }
    if (act === "paste") { pasteAtActiveRow(); return true; }
    if (act === "delete_contents") { deleteSelectedContents(); return true; }
    if (act === "open_headings") { openHeadingsModal(state.activeCell.row); return true; }
    if (act === "open_record_info") {
      if (typeof payload?.recordInfoText === "string") {
        const nextVal = payload.recordInfoText.replace(/[\r\n]+/g, " ").trim();
        const f0 = state.footerLines[0] ?? "\t\t";
        const f1 = state.footerLines[1] ?? "\t\t";
        commitMutation((s) => { s.footerLines = [f0, f1, nextVal]; });
        return true;
      }
      openRecordInfoDialog();
      return true;
    }
    return false;
  },
  onFileAction: (act) => {
    if (act === "new") { newPlan(); return true; }
    if (act === "open") { openPlan(); return true; }
    if (act === "save") return savePlan(false);
    if (act === "save_as") return savePlan(true);
    return false;
  },
  onCalculationFeature: (feature) => {
    if (feature === "energy_requirement" || feature === "bmi") {
      openEnergyModal(() => syncWorkspace());
      return true;
    }
    if (feature === "food_optimization") return openDeficitModal();
    if (feature === "print_preview") return openPrintoutModal(true);
    if (feature === "report_rtf") return openPrintoutModal(false);
    if (feature === "chart") return openChartModal();
    if (feature === "copy_report_clipboard") return copyReportToClipboard();
    if (feature === "multi_analysis") return openMultiAnalysisModal();
    if (feature === "food_groups") return openFoodGroupsModal();
    if (feature === "sort_record") return openSortModal();
    if (feature === "adjust_energy") return openAdjustEnergyModal();
    if (feature === "shopping_list") return openShoppingListModal();
    if (feature === "ffq_structure") return openFfqFeature("structure");
    if (feature === "ffq_print") return openFfqFeature("print");
    if (feature === "ffq_enter") return openFfqFeature("enter");
    if (feature === "diet_history") return openDietHistoryFeature();
    return false;
  },
  onFoodFeature: (feature) => {
    if (feature === "food_selection") {
      return openFoodSelectModal({ initialQuery: "", targetRow: state.activeCell.row });
    }
    if (feature === "search_foods_for_nutrients") return openFoodSearchModal();
    if (feature === "include_new_food") {
      return openIncludeFoodsModal(() => loadFolder(state.dataDir));
    }
    if (feature === "modify_food_database") {
      return openModifyFoodDbModal(() => loadFolder(state.dataDir));
    }
    if (feature === "recipes") {
      confirmDiscardOrSaveAs(() => {
        doNewPlanReset();
        openRecipesModal({ onDbChanged: () => loadFolder(state.dataDir) });
      });
      return true;
    }
    if (feature === "save_record_as_recipe") {
      return saveRecordAsRecipe(() => loadFolder(state.dataDir));
    }
    if (feature === "portion") {
      if (state.rows[state.activeCell.row]?.kind === "food") {
        return openPortionsModal(state.activeCell.row);
      }
      return openEditPortionSizesModal(() => loadFolder(state.dataDir));
    }
    if (feature === "export_foods_file") return exportFoodsFile();
    if (feature === "import_foods_file") return importFoodsFile(() => loadFolder(state.dataDir));
    return false;
  },
  onExtrasFeature: (feature) => {
    if (feature === "options") {
      openOptionsModal(() => syncWorkspace());
      return true;
    }
    if (feature === "choose_nutrients") {
      openChooseNutrientsModal(() => syncWorkspace());
      return true;
    }
    if (feature === "recommendations") {
      openRecommendationsModal(() => { populateRecGroups(); syncWorkspace(); });
      return true;
    }
    if (feature === "descriptions") {
      openDescriptionsModal(() => loadFolder(state.dataDir));
      return true;
    }
    if (feature === "import_previous") {
      openImportPreviousModal(() => loadFolder(state.dataDir));
      return true;
    }
    if (feature === "anthro") { openAnthroModal(); return true; }
    if (feature === "unsaved_history") {
      setHistorySidebarOpen(true);
      return true;
    }
    if (feature === "select_data_folder") return selectDataFolder();
    if (feature === "help_contents") { openHelpModal("contents"); return true; }
    if (feature === "help_info") { openHelpModal("info"); return true; }
    return false;
  },
  onSyncWorkspace: syncWorkspace,
  onUiSync: () => updateHeaderUI(),
  onPrefsSaved: () => {
    savePrefs();
    syncWorkspace();
  },
  onSaveMasterHeadings: async (act) => {
    const incoming = (Array.isArray(act?.headings) ? act.headings : [])
      .map((h) => String(h ?? "").replace(/[\r\n\t]+/g, " ").trim())
      .filter(Boolean);
    if (!incoming.length) return false;
    let nextHeadings;
    if (act.operation === "replace_master_headings") {
      nextHeadings = incoming.slice(0, 30);
    } else {
      const seen = new Set();
      nextHeadings = [];
      for (const h of [...(state.headings || []), ...incoming]) {
        const clean = String(h ?? "").replace(/[\r\n\t]+/g, " ").trim();
        if (!clean) continue;
        const k = clean.toLowerCase();
        if (seen.has(k)) continue;
        seen.add(k);
        nextHeadings.push(clean);
        if (nextHeadings.length >= 30) break;
      }
    }
    const saved = await invoke("save_headings_cmd", { headings: nextHeadings });
    if (Array.isArray(saved) && saved.length) state.headings = saved;
    updateHeaderUI();
    return true;
  },
  onSaveRecordAsRecipe: async (act) => {
    const nm = String(act?.recipeName || "").replace(/[\r\n\t]+/g, " ").trim().slice(0, 60);
    if (!nm) throw new Error("Nama resep tidak boleh kosong.");
    const ings = state.rows
      .filter((r) => r && r.kind === "food" && Number(r.grams) > 0)
      .map((r) => ({
        grams: Number(r.grams),
        code: String(r.code || ""),
        name: String(r.name || ""),
        notes: String(r.portion || ""),
      }));
    if (!ings.length) {
      throw new Error("Worksheet belum memiliki bahan makanan (> 0 g) untuk disimpan sebagai resep.");
    }
    await invoke("save_record_as_recipe_cmd", { name: nm, ingredients: ings });
    if (state.dataDir) await loadFolder(state.dataDir);
    return true;
  },
  onResetAllDefaults: (act) => resetAllFeaturesToDefault({
    clearWorksheet: Boolean(act?.clearWorksheet),
    resetMasterHeadings: act?.resetMasterHeadings !== false,
  }),
});

async function loadFolder(dir) {
  const info = await invoke("load_dataset", { dir });
  state.loaded = true;
  state.dataDir = dir;
  state.meta = info.meta;
  state.nutrientStats = info.nutrientStats || [];
  state.groups = info.groups;
  state.availableGroupPrefixes = info.availableGroupPrefixes || [];
  state.pictureCodes = info.pictureCodes || [];
  state.recFiles = info.recFiles;
  state.defaultPresets = (info.presets || []).map((p) => ({ name: p.name, indices: sanitizeDisplayIndices(p.indices) }));
  const iniPresets = !state.userTouchedPrefs && Array.isArray(info.defaultPresets) && info.defaultPresets.length
    ? info.defaultPresets
    : null;
  state.presets = (info.presets || []).map((p, i) => {
    if (iniPresets?.[i]) {
      return { name: iniPresets[i].name || p.name, indices: sanitizeDisplayIndices(iniPresets[i].indices) };
    }
    const saved = state.savedPresets?.[i];
    return saved && Array.isArray(saved.indices) && saved.indices.length
      ? { name: saved.name || p.name, indices: sanitizeDisplayIndices(saved.indices) }
      : { name: p.name, indices: sanitizeDisplayIndices(p.indices) };
  });
  state.displayIndices = !state.userTouchedPrefs && Array.isArray(info.defaultDisplayIndices) && info.defaultDisplayIndices.length
    ? sanitizeDisplayIndices(info.defaultDisplayIndices)
    : sanitizeDisplayIndices(state.displayIndices);
  if (info.headings?.length) state.headings = info.headings;
  state.occupationCount = Number.isInteger(info.occupationCount) ? info.occupationCount : 31;
  state.activities = info.activities || [];
  state.deckung = info.deckung || [];
  state.portionUnits = info.portionUnits || [];
  state.retention = info.retention || [];
  const rcdNames = Object.keys(info.recFiles).sort();
  if (!state.userTouchedPrefs) {
    if (info.defaultRecFile && rcdNames.includes(info.defaultRecFile)) state.recFile = info.defaultRecFile;
    if (typeof info.defaultUse123058 === "boolean") state.use123058 = info.defaultUse123058;
    if (typeof info.defaultKcal === "boolean") state.kcal = info.defaultKcal;
    if (typeof info.defaultShowPortionCol === "boolean") state.showPortionCol = info.defaultShowPortionCol;
    if (typeof info.defaultPrintWithDiagram === "boolean") state.printWithDiagram = info.defaultPrintWithDiagram;
    if (typeof info.defaultPrintoutTemplate === "string") state.printoutTemplate = info.defaultPrintoutTemplate;
    if (Array.isArray(info.defaultPrintIndices) && info.defaultPrintIndices.length === 2) {
      state.printNutrientIndices = info.defaultPrintIndices;
    }
  }
  if (!rcdNames.includes(state.recFile)) {
    state.recFile = (info.defaultRecFile && rcdNames.includes(info.defaultRecFile))
      ? info.defaultRecFile
      : rcdNames.includes("dge2000.rcd") ? "dge2000.rcd" : rcdNames.includes("dge.rcd") ? "dge.rcd" : (rcdNames[0] || "");
  }
  savePrefs();
  populateRecGroups();

  document.getElementById("status-text").textContent = `${info.foodCount} foods · ${dir}`;
  await syncWorkspace();
}

function applyUiZoom(targetScale, persist = true) {
  const next = clampUiZoom(targetScale);
  state.uiZoom = next;
  if (persist) savePrefs();
  invoke?.("set_ui_zoom_cmd", { scale: next })?.catch?.(() => {});
  if (state.loaded && state.displayMode === "NC" && typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => {
      if (state.loaded && state.displayMode === "NC") syncGridFrozenMode();
    });
  }
  return next;
}

function resolveEffectiveTheme(mode) {
  if (mode === "light") return "light";
  if (mode === "dark") return "dark";
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: light)")?.matches
    ? "light"
    : "dark";
}

let themeReqSeq = 0;

function syncNativeWindowTheme(effective) {
  try {
    window.__TAURI__?.window?.getCurrentWindow?.()?.setTheme?.(effective ?? null)?.catch?.(() => {});
  } catch {}
}

function setDomTheme(effective) {
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.dataset.theme = effective === "light" ? "light" : "dark";
  }
}

function applyUiTheme(targetTheme, persist = true) {
  const next = normalizeUiTheme(targetTheme);
  state.uiTheme = next;
  if (persist) savePrefs();
  const seq = ++themeReqSeq;
  if (next === "dark" || next === "light") {
    setDomTheme(next);
    if (typeof invoke === "function") {
      invoke("set_window_theme_cmd", { mode: next })?.catch?.(() => syncNativeWindowTheme(next));
    } else {
      syncNativeWindowTheme(next);
    }
  } else if (typeof invoke === "function") {
    Promise.resolve(invoke("set_window_theme_cmd", { mode: "system" }))
      .then((eff) => {
        if (seq !== themeReqSeq || state.uiTheme !== "system") return;
        setDomTheme(eff);
      })
      .catch(() => {
        if (seq !== themeReqSeq || state.uiTheme !== "system") return;
        syncNativeWindowTheme(null);
        setDomTheme(resolveEffectiveTheme("system"));
      });
  } else {
    setDomTheme(resolveEffectiveTheme("system"));
  }
  return next;
}

function populateRecGroups(force = true) {
  const rg = document.getElementById("rec-group");
  if (!rg) return;
  const list = state.recFiles[state.recFile] || [];
  if (force || rg.dataset.recFile !== state.recFile || rg.children.length !== list.length) {
    rg.innerHTML = "";
    list.forEach((label, idx) => {
      const opt = document.createElement("option");
      opt.value = String(idx);
      opt.textContent = label;
      rg.appendChild(opt);
    });
    rg.dataset.recFile = state.recFile || "";
  }
  state.recGroupIndex = Math.min(Math.max(0, state.recGroupIndex), Math.max(0, list.length - 1));
  rg.value = String(state.recGroupIndex);
}

let workspaceReqSeq = 0;
let gridNeedsSyncRender = false;

async function syncWorkspace() {
  if (!state.loaded) {
    updateHeaderUI();
    renderGrid();
    renderAnalysisPanel();
    return;
  }
  populateRecGroups(false);
  bumpRevision();
  gridNeedsSyncRender = true;
  const seq = ++workspaceReqSeq;
  const mode = state.displayMode;
  const activeRow = state.activeCell.row;
  const res = await invoke("compute_workspace", {
    rows: state.rows,
    activeRow,
    displayIndices: state.displayIndices,
    recFile: state.recFile,
    recGroupIndex: state.recGroupIndex,
    kcal: state.kcal,
    days: state.days,
    use123058: state.use123058,
    targetEnergyKcal: state.targetEnergyKcal,
    displayMode: mode,
  });
  if (seq !== workspaceReqSeq) return;
  storeCachedWorkspaceResult(mode, activeRow, res);
  state.workspaceResult = res;
  updateHeaderUI();
  renderGrid();
  gridNeedsSyncRender = false;
  renderAnalysisPanel();
}

async function applyDisplayModeOrCursor(mode, { needGridRender = false, needFrozenSync = false } = {}) {
  if (!state.loaded) {
    updateHeaderUI();
    renderAnalysisPanel();
    if (needGridRender || gridNeedsSyncRender) {
      renderGrid();
      gridNeedsSyncRender = false;
    } else if (needFrozenSync) {
      if (!syncGridFrozenMode()) renderGrid();
    }
    return;
  }
  const activeRow = state.activeCell.row;
  const cached = getCachedWorkspaceResult(mode, activeRow);
  if (cached) {
    ++workspaceReqSeq;
    state.workspaceResult = cached;
    updateHeaderUI();
    renderAnalysisPanel();
    if (needGridRender || gridNeedsSyncRender) {
      renderGrid();
      gridNeedsSyncRender = false;
    } else if (needFrozenSync) {
      if (!syncGridFrozenMode()) renderGrid();
    }
    return;
  }
  const seq = ++workspaceReqSeq;
  updateHeaderUI();
  const res = await invoke("compute_workspace", {
    rows: state.rows,
    activeRow,
    displayIndices: state.displayIndices,
    recFile: state.recFile,
    recGroupIndex: state.recGroupIndex,
    kcal: state.kcal,
    days: state.days,
    use123058: state.use123058,
    targetEnergyKcal: state.targetEnergyKcal,
    displayMode: mode,
  });
  if (seq !== workspaceReqSeq) return;
  storeCachedWorkspaceResult(mode, activeRow, res);
  state.workspaceResult = res;
  updateHeaderUI();
  renderAnalysisPanel();
  if (needGridRender || gridNeedsSyncRender) {
    renderGrid();
    gridNeedsSyncRender = false;
  } else if (needFrozenSync) {
    if (!syncGridFrozenMode()) renderGrid();
  }
}

function promptMissingFoodContinue(line) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => {
      if (!settled) {
        settled = true;
        resolve(v);
      }
    };
    openMessageModal({
      title: "Information",
      message: `${line} is not available in the food table!`,
      buttons: [
        { label: "OK", primary: true, onClick: () => done(true) },
        { label: "Cancel", onClick: () => done(false) },
      ],
      onClose: () => done(false),
    });
  });
}

async function openEplPath(path) {
  if (!state.loaded || !path) return;
  let loaded;
  try {
    loaded = await invoke("import_epl_grid", { path });
  } catch (err) {
    removeRecentFile(path);
    openMessageModal({ title: "Open Error", message: String(err) });
    return;
  }
  const rows = [...(loaded.rows || [])];
  for (const mf of loaded.missingFoods || []) {
    const ok = await promptMissingFoodContinue(mf.line);
    if (!ok) return;
    if (mf.rowIndex >= 0 && mf.rowIndex < rows.length) rows[mf.rowIndex] = emptyRow(rows[mf.rowIndex]?.meal);
  }

  const footerLines = loaded.footerLines || [];
  let days = 1;
  let recGroupIndex = 0;
  let targetEnergyKcal = null;
  let epName = "";
  let epHeight = state.energyProfile.heightCm;
  let epWeight = state.energyProfile.weightKg;
  let epAge = state.energyProfile.age;
  let epSex = state.energyProfile.sex;
  let epMinutes = [...state.energyProfile.activityMinutes];
  let epRates = [...state.energyProfile.activityRates];
  let epPal = state.energyProfile.palIndex;

  let epSegLabels = [];
  const f0 = footerLines[0] || "";
  if (/^a[ \d]{2}/.test(f0)) {
    days = Math.max(1, parseInt(f0.slice(1, 3).trim(), 10) || 1);
    const rgRaw = parseInt(f0.slice(3, 5).trim(), 10);
    if (rgRaw >= 1) {
      const list = state.recFiles[state.recFile] || [];
      recGroupIndex = list.length ? Math.min(rgRaw - 1, list.length - 1) : rgRaw - 1;
    }
    const hashIdx = f0.indexOf("#");
    const head = (hashIdx >= 0 ? f0.slice(0, hashIdx) : f0).trimEnd();
    // Parse native 'a <days><recGrp><h:3><w:3><age:2><sex>#...' energy profile so chart/report match opened .epl
    if (head.length >= 14) {
      const h = parseInt(head.slice(5, 8).trim(), 10);
      const w = parseInt(head.slice(8, 11).trim(), 10);
      const age = parseInt(head.slice(11, 13).trim(), 10);
      const sx = head[13].toLowerCase();
      if (h > 40 && w > 5 && age >= 0 && (sx === "w" || sx === "m")) {
        epHeight = h;
        epWeight = w;
        epAge = age;
        epSex = sx;
        if (hashIdx >= 0) {
          const allSegs = f0.slice(hashIdx + 1).split("#");
          const segs = allSegs.slice(0, 9);
          // Native Delphi packs each '#<min:4><rate:2>[...] label' segment without spaces when rate >= 10
          const mins = segs.map((s) => Math.max(0, parseInt(s.slice(0, 4).trim(), 10) || 0));
          const rates = segs.map((s, i) => {
            const parsed = parseInt(s.slice(4, 6).trim(), 10);
            return Number.isFinite(parsed) && parsed >= 0 ? parsed : (epRates[i] ?? 0);
          });
          while (mins.length < 9) mins.push(0);
          while (rates.length < 9) rates.push(epRates[rates.length] ?? 0);
          epMinutes = mins;
          epRates = rates;
          epSegLabels = segs.map((s) => s.slice(6).trim());
          if (mins.reduce((a, b) => a + b, 0) > 0) {
            epPal = 99;
          } else {
            const palPct = parseInt((allSegs[9] || "").trim(), 10);
            const palMap = { 120: 0, 145: 1, 165: 2, 185: 3, 220: 4 };
            epPal = palMap[palPct] ?? 99;
          }
          if (allSegs[10] != null) epName = allSegs[10].trim();
        }
        try {
          const req = await invoke("compute_energy_req", {
            input: { ...state.energyProfile, name: epName, sex: epSex, age: epAge, heightCm: epHeight, weightKg: epWeight, palIndex: epPal, activityMinutes: epMinutes, activityRates: epRates },
          });
          if (req?.recommendedKj > 0) targetEnergyKcal = req.recommendedKj / 4.184;
          else if (req?.recommendedKcal > 0) targetEnergyKcal = req.recommendedKcal;
        } catch {}
      }
    }
  }

  const defOptLabels = ["Light work", "Walking", "Cycling 15 km/h", "Swimming light", "Running 8 km/h", "Running 10 km/h", "Running 14 km/h"];
  const epChoices = epRates.slice(2, 9).map((r, j) => {
    const lbl = (epSegLabels[j + 2] || "").replace(/^\[[^\]]*\]\s*/, "").trim().toLowerCase();
    if (lbl && lbl === defOptLabels[j].toLowerCase()) return -1;
    if (lbl) return state.activities.findIndex((a) => a[1].trim().toLowerCase() === lbl);
    return state.activities.findIndex((a) => a[0] === r);
  });
  state.ffqMode = false;
  state.currentFilePath = path;
  state.footerLines = footerLines;
  state.days = days;
  state.recGroupIndex = recGroupIndex;
  state.targetEnergyKcal = targetEnergyKcal;
  state.energyProfile = {
    ...state.energyProfile,
    name: epName,
    sex: epSex,
    age: epAge,
    heightCm: epHeight,
    weightKg: epWeight,
    palIndex: epPal,
    activityChoices: epChoices,
    activityMinutes: epMinutes,
    activityRates: epRates,
  };
  populateRecGroups();
  state.rows = padRows(rows);
  state.activeCell = { row: 0, col: state.showCodeCol ? 2 : 1 };
  state.selectionRange = null;
  state.dirty = false;
  clearHistory();
  cancelPendingAutosave({ resetLastSig: true, resetUntitledSlot: true });
  addRecentFile(path);
  await syncWorkspace();
}

function buildEplFooterLine0() {
  const ep = state.energyProfile || {};
  const d = Math.min(99, Math.max(1, Math.round(state.days || 1)));
  const g = Math.min(99, Math.max(1, (state.recGroupIndex || 0) + 1));
  const h = Math.min(999, Math.max(0, Math.round(ep.heightCm ?? 170)));
  const w = Math.min(999, Math.max(0, Math.round(ep.weightKg ?? 65)));
  const age = Math.min(99, Math.max(0, Math.round(ep.age ?? 37)));
  const sex = String(ep.sex || "w").toLowerCase() === "m" ? "m" : "w";
  const p = (n, len) => String(n).padStart(len, " ");
  const oldSegs = (state.footerLines[0] || "").startsWith("a") ? state.footerLines[0].split("#").slice(1) : [];
  const segs = Array.from({ length: 9 }, (_, i) => {
    const m = Math.min(9999, Math.max(0, Math.round(ep.activityMinutes?.[i] ?? 0)));
    const r = Math.min(99, Math.max(0, Math.round(ep.activityRates?.[i] ?? 0)));
    const lbl = oldSegs[i]?.slice(6) ?? "";
    return `${p(m, 4)}${p(r, 2)}${lbl}`;
  });
  const palPct = ep.palIndex === 99 ? 100 : ([120, 145, 165, 185, 220][ep.palIndex] ?? 100);
  const tail = oldSegs.length > 11 ? oldSegs.slice(11) : [" 0", "  0", "  0"];
  const safeName = (ep.name || "").trim().replace(/#/g, "");
  return `a${p(d, 2)}${p(g, 2)}${p(h, 3)}${p(w, 3)}${p(age, 2)}${sex}#${[...segs, palPct, safeName, ...tail].join("#")}`;
}

function isFoodFreqFile(path) {
  return /(?:^|[\\/])foodfreq\.dat$/i.test(String(path || ""));
}

async function savePlan(saveAs = false) {
  if (!state.loaded) return false;
  let path = saveAs ? null : state.currentFilePath;
  if (!path) {
    const sep = state.dataDir?.includes("\\") ? "\\" : "/";
    const fallbackPath = state.dataDir ? `${state.dataDir.replace(/[\\/]+$/, "")}${sep}noname.epl` : "noname.epl";
    const defaultPath = state.currentFilePath || fallbackPath;
    try {
      path = await save({ filters: [{ name: "Plan", extensions: ["epl"] }], defaultPath });
    } catch (err) {
      openMessageModal({ title: "Save Error", message: String(err) });
      return false;
    }
    if (!path) return false;
  }
  const isFfq = isFoodFreqFile(path);
  const footerLines = isFfq
    ? []
    : [
        buildEplFooterLine0(),
        state.footerLines[1] ?? "\t\t",
        state.footerLines[2] ?? "",
      ];
  try {
    await invoke("save_epl_grid", { path, rows: state.rows, footerLines });
  } catch (err) {
    openMessageModal({ title: "Save Error", message: String(err) });
    return false;
  }
  state.footerLines = footerLines;
  state.currentFilePath = path;
  state.dirty = false;
  markHistorySaved();
  cancelPendingAutosave({ resetLastSig: true, resetUntitledSlot: true });
  if (!isFfq) addRecentFile(path);
  updateHeaderUI();
  return true;
}

function doNewPlanReset() {
  state.ffqMode = false;
  state.currentFilePath = null;
  state.footerLines = [];
  state.rows = padRows([]);
  state.activeCell = { row: 0, col: state.showCodeCol ? 2 : 1 };
  state.selectionRange = null;
  state.days = 1;
  state.recGroupIndex = 0;
  state.targetEnergyKcal = null;
  state.energyProfile = {
    name: "",
    sex: "w",
    age: 37,
    heightCm: 170,
    weightKg: 65,
    palIndex: 99,
    activityChoices: [-1, -1, -1, -1, -1, -1, -1],
    activityRates: [0, 2, 4, 8, 15, 25, 35, 45, 60],
    activityMinutes: [420, 1020, 0, 0, 0, 0, 0, 0, 0],
  };
  state.dirty = false;
  clearHistory();
  cancelPendingAutosave({ resetLastSig: true, resetUntitledSlot: true });
  populateRecGroups();
  document.title = "NutriSurvey";
  window.__TAURI__?.window?.getCurrentWindow?.()?.setTitle?.("NutriSurvey")?.catch(() => {});
  syncWorkspace();
}

async function resetAllFeaturesToDefault({ clearWorksheet = false, resetMasterHeadings = true } = {}) {
  state.kcal = true;
  state.use123058 = true;
  state.showPortionCol = false;
  state.days = 1;
  state.recGroupIndex = 0;
  state.targetEnergyKcal = null;
  state.displayMode = "TA";
  state.colWidths = {};
  state.savedPresets = [];
  state.displayIndices = sanitizeDisplayIndices([...DEFAULT_DISPLAY_INDICES], state.meta);
  state.userTouchedPrefs = false;
  applyUiZoom(1.0, false);
  applyUiTheme("dark", false);
  if (clearWorksheet) doNewPlanReset();
  if (resetMasterHeadings && state.loaded) {
    try { await invoke("reset_sprache_cmd"); } catch {}
  }
  if (state.loaded && state.dataDir) {
    savePrefs();
    await loadFolder(state.dataDir);
  } else {
    savePrefs();
    await syncWorkspace();
  }
}

function openResetAllFeaturesDialog() {
  showModal({
    title: "Reset All Features to Default",
    width: "420px",
    bodyHtml: `
      <div style="font-size:12px;line-height:1.45">
        <p style="margin:0 0 8px">Mengembalikan seluruh fitur &amp; pengaturan aplikasi ke kondisi default:</p>
        <ul style="margin:0 0 8px;padding-left:18px">
          <li><b>Options (non-Print):</b> satuan energi <code>kcal</code>, rasio makronutrien <code>Calculated</code>, kolom Portion disembunyikan</li>
          <li><b>Kolom &amp; Tampilan:</b> kolom zat gizi default, lebar kolom, mode <code>TA</code>, UI Zoom <code>100%</code>, tema <code>Dark</code></li>
          <li><b>Parameter Sesi:</b> <code>Days = 1</code>, Rec Group awal, target energi direset, daftar master Headings (<code>sprache.dat</code>) kembali ke bawaan asli</li>
        </ul>
        <p style="margin:0 0 8px;color:var(--muted)">API Key / password AI, file <code>.epl</code> tersimpan, dan database/resep <code>bls.dat</code> tetap aman dan tidak dihapus.</p>
        <label style="display:flex;align-items:center;gap:6px;margin-top:8px;cursor:pointer">
          <input type="checkbox" id="reset-all-clear-ws" />
          <span>Juga kosongkan isi worksheet saat ini</span>
        </label>
      </div>`,
    buttons: [
      { label: "Cancel", onClick: closeModal },
      {
        label: "Reset to Default",
        primary: true,
        onClick: async (bd) => {
          const clearWorksheet = Boolean(bd.querySelector("#reset-all-clear-ws")?.checked);
          closeModal();
          try {
            await resetAllFeaturesToDefault({ clearWorksheet, resetMasterHeadings: true });
          } catch (err) {
            openMessageModal({ title: "Reset Error", message: String(err) });
          }
        },
      },
    ],
  });
}

function confirmDiscardOrSaveAs(onProceed) {
  if (!state.dirty) {
    onProceed();
    return;
  }
  openMessageModal({
    title: "Confirm",
    message: "Your food record is not saved. Do you want to save it?",
    hideCloseX: true,
    buttons: [
      {
        label: "Yes",
        primary: true,
        onClick: async () => {
          if (await savePlan(true)) onProceed();
        },
      },
      { label: "No", onClick: () => onProceed() },
    ],
  });
}

function newPlan() {
  if (!state.loaded) return;
  confirmDiscardOrSaveAs(doNewPlanReset);
}

function openPlan() {
  if (!state.loaded) return;
  confirmDiscardOrSaveAs(async () => {
    try {
      const path = await open({
        filters: [{ name: "Plan", extensions: ["epl"] }],
        defaultPath: state.currentFilePath || state.dataDir || undefined,
      });
      if (path) await openEplPath(path);
    } catch (err) {
      openMessageModal({ title: "Open Error", message: String(err) });
    }
  });
}

function openRecentPlan(path) {
  if (!state.loaded || !path) return;
  confirmDiscardOrSaveAs(() => openEplPath(path));
}

let exitPromptOpen = false;
async function forceCloseWindow() {
  savePrefs();
  const pendingFlush = getPendingCloseFlush();
  if (pendingFlush) {
    await Promise.race([
      pendingFlush.catch(() => null),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ]);
  }
  const invokeCore = window.__TAURI__?.core?.invoke;
  if (typeof invokeCore === "function") {
    try {
      await invokeCore("confirm_app_exit_cmd");
      return;
    } catch {}
  }
  const win = window.__TAURI__?.window?.getCurrentWindow?.();
  if (win?.destroy) {
    win.destroy().catch(() => window.close());
    return;
  }
  window.close();
}

function exitApp(fromWindowClose = false) {
  if (!state.dirty) {
    forceCloseWindow();
    return;
  }
  if (exitPromptOpen) return;
  exitPromptOpen = true;
  flushAutosaveOnClose();
  openMessageModal({
    title: "Warning",
    message: fromWindowClose
      ? "Do you want to save the changes in the current food record?"
      : "Do you want to save changes in the current food record?",
    hideCloseX: true,
    buttons: [
      {
        label: "Yes",
        primary: true,
        onClick: async () => {
          try {
            if (await savePlan(false)) forceCloseWindow();
          } finally {
            exitPromptOpen = false;
          }
        },
      },
      {
        label: "No",
        onClick: () => {
          exitPromptOpen = false;
          forceCloseWindow();
        },
      },
      {
        label: "Cancel",
        onClick: () => {
          exitPromptOpen = false;
        },
      },
    ],
  });
}

setGridActions({
  closeMenus,
  openFoodSelect: (opts) => openFoodSelectModal(opts),
  lookupFoodOnEnter: async (query, targetRow, preSnap = null) => {
    const mutOpts = preSnap ? { preSnap } : null;
    const hits = await invoke("search_foods_advanced_cmd", {
      query,
      groupPrefixes: [],
      criteria: [],
      useNormalPortion: false,
      kcal: state.kcal,
      displayIndices: state.displayIndices,
      sortMode: "none",
      limit: 1500,
    });
    if (!hits.length) {
      commitMutation((s) => {
        s.rows[targetRow] = { kind: "empty", code: "", name: "", grams: 0, portion: "", gramsText: null, meal: s.rows[targetRow]?.meal || "BREAKFAST" };
      }, mutOpts);
      openMessageModal({
        title: "Information",
        message: "No food found! Please try less letters, no capitals or different writing.",
      });
      return;
    }
    if (hits.length === 1) {
      const h = hits[0];
      commitMutation((s) => {
        const isFfq = isFoodFreqFile(s.currentFilePath);
        const defG = h.defaultPortionG > 0 ? h.defaultPortionG : 100;
        const amtCol = document.querySelector('#grid-head th[data-key="amount"]')?.dataset.col;
        s.rows[targetRow] = {
          kind: "food",
          code: h.code,
          name: isFfq ? `${h.name} (${roundHalfEven(h.defaultPortionG || 0)} g)` : h.name,
          grams: isFfq ? 0 : defG,
          portion: "",
          gramsText: null,
          meal: s.rows[targetRow]?.meal || "BREAKFAST",
        };
        if (amtCol != null) s.activeCell = { row: targetRow, col: Number(amtCol) };
      }, mutOpts);
      return;
    }
    openFoodSelectModal({ initialQuery: query, targetRow, preloadedHits: hits, preSnap });
  },
  liveRecomputeAmount: async (row) => {
    if (!state.loaded) return;
    bumpRevision();
    gridNeedsSyncRender = true;
    const seq = ++workspaceReqSeq;
    const mode = state.displayMode;
    const activeRow = state.activeCell.row;
    const res = await invoke("compute_workspace", {
      rows: state.rows,
      activeRow,
      displayIndices: state.displayIndices,
      recFile: state.recFile,
      recGroupIndex: state.recGroupIndex,
      kcal: state.kcal,
      days: state.days,
      use123058: state.use123058,
      targetEnergyKcal: state.targetEnergyKcal,
      displayMode: mode,
    });
    if (seq !== workspaceReqSeq) return;
    storeCachedWorkspaceResult(mode, activeRow, res);
    state.workspaceResult = res;
    updateHeaderUI();
    updateRowCellsInPlace(row);
    gridNeedsSyncRender = false;
    renderAnalysisPanel();
  },
  openPortions: (row) => openPortionsModal(row),
  openRecipeComposition: (code) => openRecipeCompositionModal(code),
  openFoodPicture: (code, name) => openFoodPictureModal(code, name),
  notifySelectionChanged: () => {
    if (state.displayMode === "FA" || state.displayMode === "MA") {
      applyDisplayModeOrCursor(state.displayMode, { needGridRender: false });
    } else {
      updateHeaderUI();
    }
  },
});

function openFfqFeature(mode) {
  if (!state.loaded) return false;
  if (mode === "print") {
    openFfqModal("print", syncWorkspace);
    return true;
  }
  confirmDiscardOrSaveAs(() => openFfqModal(mode, () => {
    populateRecGroups();
    syncWorkspace();
  }));
  return true;
}

function openDietHistoryFeature() {
  if (!state.loaded) return false;
  openDietHistoryModal(() => {
    populateRecGroups();
    syncWorkspace();
  });
  return true;
}

function openRecordInfoDialog() {
  if (!state.loaded) return false;
  const cleanInfo = (s) => String(s ?? "").replace(/[\r\n]+/g, " ").trim();
  const prevVal = cleanInfo(state.footerLines[2]);
  openInputBoxModal({
    title: "Additional information for the food record",
    prompt: "Please enter the additional information:",
    value: prevVal,
    onOk: (val) => {
      const nextVal = cleanInfo(val);
      if (nextVal === prevVal) return;
      const f0 = state.footerLines[0] ?? "\t\t";
      const f1 = state.footerLines[1] ?? "\t\t";
      commitMutation((s) => { s.footerLines = [f0, f1, nextVal]; });
    },
  });
  return true;
}

function triggerAutoSum(mode = "auto") {
  if (!state.loaded) return;
  const res = insertAutoSumRow(mode);
  if (!res?.ok && res?.error) {
    openMessageModal({ title: "Auto SUM", message: res.error });
  }
}

setHeaderHandlers({
  selectFolder: selectDataFolder,
  newPlan,
  openPlan,
  openRecent: openRecentPlan,
  savePlan,
  exitApp,
  zoomIn: () => applyUiZoom(state.uiZoom + UI_ZOOM_STEP),
  zoomOut: () => applyUiZoom(state.uiZoom - UI_ZOOM_STEP),
  zoomReset: () => applyUiZoom(1.0),
  setZoom: (scale) => applyUiZoom(scale),
  setTheme: (mode) => applyUiTheme(mode, true),
  toggleHistorySidebar,
  isHistorySidebarOpen,
  getAutosaveCount,
  setDisplayMode,
  openHeadings: (row) => openHeadingsModal(row),
  openPortions: (row) => openPortionsModal(row),
  openEnergy: () => openEnergyModal(() => syncWorkspace()),
  openPrintout: (boxOnly) => openPrintoutModal(boxOnly),
  openMultiAnalysis: openMultiAnalysisModal,
  openChart: openChartModal,
  openDeficit: openDeficitModal,
  openFoodGroups: openFoodGroupsModal,
  openSort: openSortModal,
  openAdjustEnergy: openAdjustEnergyModal,
  insertAutoSum: () => triggerAutoSum("auto"),
  insertAutoSumAll: () => triggerAutoSum("all"),
  openShoppingList: openShoppingListModal,
  openFfqStructure: () => openFfqFeature("structure"),
  openFfqPrint: () => openFfqFeature("print"),
  openFfqEnter: () => openFfqFeature("enter"),
  openDietHistory: openDietHistoryFeature,
  openFoodSearch: openFoodSearchModal,
  openModifyFoodDb: () => openModifyFoodDbModal(() => loadFolder(state.dataDir)),
  openIncludeFoods: () => openIncludeFoodsModal(() => loadFolder(state.dataDir)),
  openEditPortions: () => openEditPortionSizesModal(() => loadFolder(state.dataDir)),
  saveRecordAsRecipe: () => saveRecordAsRecipe(() => loadFolder(state.dataDir)),
  openRecipes: () => {
    if (!state.loaded) return;
    confirmDiscardOrSaveAs(() => {
      doNewPlanReset();
      openRecipesModal({ onDbChanged: () => loadFolder(state.dataDir) });
    });
  },
  exportFoodsFile,
  importFoodsFile: () => importFoodsFile(() => loadFolder(state.dataDir)),
  openOptions: () => openOptionsModal(() => syncWorkspace()),
  openChooseNutrients: () => openChooseNutrientsModal(() => syncWorkspace()),
  openRecommendations: () => openRecommendationsModal(() => { populateRecGroups(); syncWorkspace(); }),
  openDescriptions: () => openDescriptionsModal(() => loadFolder(state.dataDir)),
  openImportPrevious: () => openImportPreviousModal(() => loadFolder(state.dataDir)),
  openAnthro: openAnthroModal,
  openRecordInfo: openRecordInfoDialog,
  resetAllFeatures: openResetAllFeaturesDialog,
  openHelp: openHelpModal,
  toggleAiSidebar,
  isAiSidebarOpen,
  openAiSettings: openAiSettingsModal,
  recompute: syncWorkspace,
});

onStateChange((recompute = true) => {
  scheduleAutosaveFromState();
  return recompute ? syncWorkspace() : updateHeaderUI();
});

window.addEventListener("mousedown", (e) => {
  if (!e.target.closest(".popup-menu") && !e.target.closest(".menu-trigger")) {
    const hadGridCtx = isGridContextMenuOpen();
    closeMenus();
    if (hadGridCtx && !e.target.closest?.("input, select, button, textarea, a, td[data-row]")) {
      restoreGridFocus();
    }
  }
});

window.addEventListener("keydown", (e) => {
  if (
    (e.altKey && e.key === "F4") ||
    (e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === "q")
  ) {
    e.preventDefault();
    exitApp(true);
    return;
  }
  if (e.key === "F1" && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
    e.preventDefault();
    const top = document.getElementById("modal-root")?.lastElementChild;
    if (top?.dataset?.helpModal === "1") return;
    closeMenus();
    const rawIdx = top?.dataset?.helpTopic;
    const topicIdx = rawIdx != null && Number.isFinite(Number(rawIdx)) ? Number(rawIdx) : 0;
    openHelpModal("contents", topicIdx);
    return;
  }
  if (e.key === "Escape") {
    const hadGridCtx = isGridContextMenuOpen();
    closeMenus();
    if (hadGridCtx) {
      e.preventDefault();
      restoreGridFocus();
      return;
    }
    if (isModalOpen()) {
      if (document.getElementById("modal-root")?.lastElementChild?.dataset.hideCloseX !== "1") closeModal();
      return;
    }
    if (isHistorySidebarOpen()) {
      e.preventDefault();
      setHistorySidebarOpen(false);
      restoreGridFocus();
      return;
    }
    if (isAiSidebarOpen()) {
      e.preventDefault();
      setAiSidebarOpen(false);
      restoreGridFocus();
      return;
    }
  }
  const zoomMod = e.ctrlKey || e.metaKey;
  if (zoomMod && !e.altKey) {
    const k = e.key;
    const code = e.code;
    if (k === "+" || k === "=" || code === "Equal" || code === "NumpadAdd") {
      e.preventDefault();
      e.stopPropagation();
      applyUiZoom(state.uiZoom + UI_ZOOM_STEP);
      return;
    }
    if (k === "-" || k === "_" || code === "Minus" || code === "NumpadSubtract") {
      e.preventDefault();
      e.stopPropagation();
      applyUiZoom(state.uiZoom - UI_ZOOM_STEP);
      return;
    }
    if (k === "0" || code === "Digit0" || code === "Numpad0") {
      e.preventDefault();
      e.stopPropagation();
      applyUiZoom(1.0);
      return;
    }
  }
  if (isModalOpen()) {
    handleTopModalUndoKeydown(e);
    return;
  }
  if (isEditingCell()) return;
  if (e.target?.closest?.("#ai-chatbot-pane")) return;
  if (isGridContextMenuOpen() && handleGridContextMenuKeydown(e)) return;

  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && !e.altKey) {
    const lk = e.key.toLowerCase();
    const isUndoKey = lk === "z" && !e.shiftKey;
    const isRedoKey = lk === "y" || (lk === "z" && e.shiftKey);
    if (isUndoKey || isRedoKey) {
      if (e.target?.closest?.("input, textarea, select, [contenteditable='true']")) return;
      e.preventDefault();
      if (state.loaded) {
        isUndoKey ? undoMutation() : redoMutation();
        restoreGridFocus();
      }
      return;
    }
  }
  if (ctrl && e.key.toLowerCase() === "n") { e.preventDefault(); newPlan(); return; }
  if (ctrl && e.key.toLowerCase() === "o") { e.preventDefault(); openPlan(); return; }
  if (ctrl && e.key.toLowerCase() === "s") { e.preventDefault(); savePlan(false); return; }
  if (ctrl && e.key.toLowerCase() === "x") { e.preventDefault(); if (state.loaded) cutSelectedRows(); return; }
  if (ctrl && e.key.toLowerCase() === "c") {
    if (window.getSelection?.()?.toString()) return;
    e.preventDefault();
    if (state.loaded) copySelectedRows();
    return;
  }
  if (ctrl && e.key.toLowerCase() === "v") {
    if (e.target?.closest?.("input, textarea, [contenteditable='true']")) return;
    e.preventDefault();
    if (state.loaded) pasteAtActiveRow();
    return;
  }
  if (ctrl && e.key === "Delete") {
    if (e.target?.closest?.("input, textarea, [contenteditable='true']")) return;
    e.preventDefault();
    if (state.loaded) deleteSelectedContents();
    return;
  }
  if (
    e.key === "Insert" ||
    (ctrl && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "i")
  ) {
    if (e.target?.closest?.("input, textarea, select, [contenteditable='true']")) return;
    if (e.key === "Insert" && (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey)) return;
    e.preventDefault();
    if (state.loaded) insertLineAtActiveRow();
    return;
  }
  if (ctrl && e.key.toLowerCase() === "u") {
    if (e.target?.closest?.("input, textarea, [contenteditable='true']")) return;
    e.preventDefault();
    if (state.loaded) openHeadingsModal(state.activeCell.row);
    return;
  }
  if (ctrl && e.key.toLowerCase() === "e") {
    if (e.target?.closest?.("input, textarea, [contenteditable='true']")) return;
    e.preventDefault();
    if (state.loaded) openEnergyModal(() => syncWorkspace());
    return;
  }
  if (ctrl && e.key.toLowerCase() === "p") { e.preventDefault(); if (state.loaded) openPrintoutModal(false); return; }
  if (ctrl && e.key.toLowerCase() === "g") { e.preventDefault(); if (state.loaded) openChartModal(); return; }
  if (ctrl && e.key.toLowerCase() === "d") {
    if (e.target?.closest?.("input, textarea, [contenteditable='true']")) return;
    e.preventDefault();
    if (!state.loaded) return;
    openDeficitModal();
    return;
  }
  if (ctrl && e.key.toLowerCase() === "f") { e.preventDefault(); if (state.loaded) openFoodSearchModal(); return; }
  if (e.key === "F3" && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); if (state.loaded) openChooseNutrientsModal(() => syncWorkspace()); return; }
  if (e.altKey && !e.ctrlKey && !e.metaKey && (e.code === "Equal" || e.code === "NumpadEqual" || e.key === "=" || e.key === "≠")) {
    if (e.target?.closest?.("input, textarea, select, [contenteditable='true']")) return;
    e.preventDefault();
    if (state.loaded) triggerAutoSum(e.shiftKey ? "all" : "auto");
    return;
  }

  handleGridKeydown(e);
});

loadPrefs();
applyUiTheme(state.uiTheme, false);
window.__TAURI__?.window?.getCurrentWindow?.()?.onThemeChanged?.(({ payload }) => {
  if (state.uiTheme === "system" && (payload === "dark" || payload === "light")) {
    setDomTheme(payload);
  }
})?.catch?.(() => {});
if (typeof window !== "undefined" && window.matchMedia) {
  const themeMql = window.matchMedia("(prefers-color-scheme: light)");
  const onSystemThemeChange = () => {
    if (state.uiTheme === "system") applyUiTheme("system", false);
  };
  if (typeof themeMql.addEventListener === "function") themeMql.addEventListener("change", onSystemThemeChange);
  else if (typeof themeMql.addListener === "function") themeMql.addListener(onSystemThemeChange);
}
if (state.uiZoom !== 1.0) {
  applyUiZoom(state.uiZoom, false);
}
initHeaderUI();
initGridInteractions();
const gridScrollEl = document.getElementById("grid-scroll");
gridScrollEl?.addEventListener("contextmenu", (e) => {
  enhanceGridContextMenu(e.clientX, e.clientY, (code) => openRecipeCompositionModal(code));
});
document.addEventListener("contextmenu", (e) => {
  if (e.defaultPrevented) return;
  const el = e.target instanceof Element ? e.target : e.target?.parentElement;
  const editable = el?.closest?.("input, textarea, [contenteditable='true'], [contenteditable='']");
  if (
    editable &&
    !(editable.tagName === "INPUT" && /^(checkbox|radio|button|submit|reset|range|color|file)$/i.test(editable.type))
  ) {
    return;
  }
  e.preventDefault();
});
gridScrollEl?.addEventListener("dblclick", (e) => {
  const td = e.target.closest?.("td[data-row]");
  if (!td) return;
  const rect = td.getBoundingClientRect();
  enhanceGridContextMenu(rect.left + 8, rect.bottom, (code) => openRecipeCompositionModal(code));
});
gridScrollEl?.addEventListener("scroll", () => {
  if (!isModalOpen()) closeMenus();
}, { passive: true });
let resizeStickyRaf = 0;
window.addEventListener("resize", () => {
  if (!isModalOpen()) closeMenus();
  if (state.loaded && state.displayMode === "NC" && !resizeStickyRaf) {
    resizeStickyRaf = requestAnimationFrame(() => {
      resizeStickyRaf = 0;
      if (state.loaded && state.displayMode === "NC") syncGridFrozenMode();
    });
  }
});
window.addEventListener("blur", () => {
  closeMenus();
});
updateHeaderUI();
renderGrid();
renderAnalysisPanel();
renderHistorySidebar();
initAiChatbot();
refreshAutosaveList().catch(() => {});
window.__TAURI__?.window?.getCurrentWindow?.()?.onCloseRequested?.((event) => {
  if (!state.dirty) {
    savePrefs();
    return;
  }
  event.preventDefault();
  exitApp(true);
})?.catch?.(() => {});
window.__TAURI__?.event?.listen?.("app-exit-requested", () => {
  exitApp(true);
})?.catch?.(() => {});
async function initDataDirOnStartup() {
  if (state.dataDir) {
    try {
      await loadFolder(state.dataDir);
    } catch {}
  }
  if (!state.loaded) {
    try {
      const detected = await invoke("detect_default_data_dir_cmd");
      if (typeof detected === "string" && detected) await loadFolder(detected);
    } catch {}
  }
  if (!state.loaded) {
    updateHeaderUI();
  }
}
initDataDirOnStartup();
