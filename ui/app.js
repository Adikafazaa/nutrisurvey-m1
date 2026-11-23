import {
  state,
  padRows,
  onStateChange,
  loadPrefs,
  savePrefs,
  addRecentFile,
  resetHistory,
  undo,
  redo,
  cutSelectedRows,
  copySelectedRows,
  pasteAtActiveRow,
} from "./state.js";
import { renderGrid, setGridActions, handleGridKeydown, isEditingCell, initGridInteractions } from "./grid.js";
import { initHeaderUI, setHeaderHandlers, updateHeaderUI, renderAnalysisPanel, closeMenus } from "./header.js";
import {
  isModalOpen,
  closeModal,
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
  openRecPickerModal,
  openRecommendationsModal,
  openDeficitModal,
  openFoodGroupsModal,
  openAdjustEnergyModal,
  openHelpModal,
} from "./modals.js";

const { invoke } = window.__TAURI__.core;
const { open, save } = window.__TAURI__.dialog;

async function loadFolder(dir) {
  const info = await invoke("load_dataset", { dir });
  state.loaded = true;
  state.dataDir = dir;
  state.meta = info.meta;
  state.groups = info.groups;
  state.recFiles = info.recFiles;
  state.presets = info.presets;
  if (info.headings?.length) state.headings = info.headings;
  state.activities = info.activities || [];
  if (state.activities.length) {
    state.energyProfile.activityRates = state.activities.slice(0, 9).map((a) => a[0]);
  }
  savePrefs();

  const rcdNames = Object.keys(info.recFiles).sort();
  if (!rcdNames.includes(state.recFile)) {
    state.recFile = rcdNames.includes("dge2000.rcd") ? "dge2000.rcd" : (rcdNames[0] || "");
  }
  populateRecGroups();

  document.getElementById("status-text").textContent = `${info.foodCount} foods · ${dir}`;
  await syncWorkspace();
}

function populateRecGroups() {
  const rg = document.getElementById("rec-group");
  rg.innerHTML = "";
  const list = state.recFiles[state.recFile] || [];
  list.forEach((label, idx) => {
    const opt = document.createElement("option");
    opt.value = String(idx);
    opt.textContent = label;
    rg.appendChild(opt);
  });
  rg.value = String(Math.min(state.recGroupIndex, Math.max(0, list.length - 1)));
}

async function syncWorkspace() {
  if (!state.loaded) {
    updateHeaderUI();
    renderGrid();
    renderAnalysisPanel();
    return;
  }
  state.workspaceResult = await invoke("compute_workspace", {
    rows: state.rows,
    activeRow: state.activeCell.row,
    displayIndices: state.displayIndices,
    recFile: state.recFile,
    recGroupIndex: state.recGroupIndex,
    kcal: state.kcal,
    days: state.days,
    use123058: state.use123058,
    targetEnergyKcal: state.targetEnergyKcal,
    displayMode: state.displayMode,
  });
  updateHeaderUI();
  renderGrid();
  renderAnalysisPanel();
}

async function openEplPath(path) {
  if (!state.loaded || !path) return;
  const loaded = await invoke("import_epl_grid", { path });
  state.currentFilePath = path;
  state.footerLines = loaded.footerLines || [];
  state.rows = padRows(loaded.rows || []);
  state.activeCell = { row: 0, col: state.showCodeCol ? 2 : 1 };
  state.selectionRange = null;
  state.dirty = false;
  resetHistory();
  addRecentFile(path);
  await syncWorkspace();
}

async function savePlan(saveAs = false) {
  if (!state.loaded) return;
  let path = saveAs ? null : state.currentFilePath;
  if (!path) {
    path = await save({ filters: [{ name: "NutriSurvey Plan", extensions: ["epl"] }], defaultPath: "plan.epl" });
    if (!path) return;
  }
  await invoke("save_epl_grid", { path, rows: state.rows, footerLines: state.footerLines });
  state.currentFilePath = path;
  state.dirty = false;
  addRecentFile(path);
  updateHeaderUI();
}

function newPlan() {
  if (!state.loaded) return;
  if (state.dirty && !confirm("Your food record is not saved. Discard changes and create new?")) return;
  state.currentFilePath = null;
  state.footerLines = [];
  state.rows = padRows([]);
  state.activeCell = { row: 0, col: state.showCodeCol ? 2 : 1 };
  state.selectionRange = null;
  state.days = 1;
  state.dirty = false;
  resetHistory();
  syncWorkspace();
}

setGridActions({
  closeMenus,
  openFoodSelect: (opts) => openFoodSelectModal(opts),
  openPortions: (row) => openPortionsModal(row),
  notifySelectionChanged: () => {
    if (state.displayMode === "FA" || state.displayMode === "MA") syncWorkspace();
    else updateHeaderUI();
  },
});

setHeaderHandlers({
  selectFolder: async () => {
    const dir = await open({ directory: true, multiple: false });
    if (dir) await loadFolder(dir);
  },
  newPlan,
  openPlan: async () => {
    const path = await open({ filters: [{ name: "NutriSurvey Plan", extensions: ["epl"] }] });
    if (path) await openEplPath(path);
  },
  openRecent: openEplPath,
  savePlan,
  exportCsv: async () => {
    if (!state.workspaceResult?.analysis) return;
    const path = await save({ filters: [{ name: "CSV", extensions: ["csv"] }], defaultPath: "analysis.csv" });
    if (!path) return;
    const items = state.rows.filter((r) => r.kind === "food").map((r) => ({ meal: r.meal, grams: r.grams, code: r.code, name: r.name }));
    await invoke("save_csv", { path, items, analysis: state.workspaceResult.analysis });
  },
  setDisplayMode: (mode) => {
    state.displayMode = mode;
    syncWorkspace();
  },
  openHeadings: (row) => openHeadingsModal(row),
  openPortions: (row) => openPortionsModal(row),
  openEnergy: () => openEnergyModal(() => syncWorkspace()),
  openPrintout: (boxOnly) => openPrintoutModal(boxOnly),
  openChart: openChartModal,
  openDeficit: openDeficitModal,
  openFoodGroups: openFoodGroupsModal,
  openSort: openSortModal,
  openAdjustEnergy: openAdjustEnergyModal,
  openFoodSearch: openFoodSearchModal,
  openOptions: () => openOptionsModal(() => syncWorkspace()),
  openChooseNutrients: () => openChooseNutrientsModal(() => syncWorkspace()),
  openRecPicker: () => openRecPickerModal(() => { populateRecGroups(); syncWorkspace(); }),
  openRecommendations: () => openRecommendationsModal(() => { populateRecGroups(); syncWorkspace(); }),
  openRecordInfo: () => alert(state.footerLines.length ? state.footerLines.join("\n") : "No record footer metadata."),
  openHelp: openHelpModal,
  recompute: syncWorkspace,
});

onStateChange(() => syncWorkspace());

window.addEventListener("mousedown", (e) => {
  if (!e.target.closest(".popup-menu") && !e.target.closest(".menu-trigger")) closeMenus();
});

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeMenus();
    if (isModalOpen()) { closeModal(); return; }
  }
  if (isModalOpen() || isEditingCell()) return;

  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && e.key.toLowerCase() === "z" && !e.shiftKey) { e.preventDefault(); undo(); return; }
  if (ctrl && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) { e.preventDefault(); redo(); return; }
  if (ctrl && e.key.toLowerCase() === "n") { e.preventDefault(); newPlan(); return; }
  if (ctrl && e.key.toLowerCase() === "o") { e.preventDefault(); open({ filters: [{ name: "NutriSurvey Plan", extensions: ["epl"] }] }).then((p) => p && openEplPath(p)); return; }
  if (ctrl && e.key.toLowerCase() === "s") { e.preventDefault(); savePlan(false); return; }
  if (ctrl && e.key.toLowerCase() === "x") { e.preventDefault(); cutSelectedRows(); return; }
  if (ctrl && e.key.toLowerCase() === "c") { e.preventDefault(); copySelectedRows(); return; }
  if (ctrl && e.key.toLowerCase() === "v") { e.preventDefault(); pasteAtActiveRow(); return; }
  if (ctrl && e.key.toLowerCase() === "u") { e.preventDefault(); if (state.loaded) openHeadingsModal(state.activeCell.row); return; }
  if (ctrl && e.key.toLowerCase() === "e") { e.preventDefault(); if (state.loaded) openEnergyModal(() => syncWorkspace()); return; }
  if (ctrl && e.key.toLowerCase() === "p") { e.preventDefault(); if (state.loaded) openPrintoutModal(false); return; }
  if (ctrl && e.key.toLowerCase() === "g") { e.preventDefault(); if (state.loaded) openChartModal(); return; }
  if (ctrl && e.key.toLowerCase() === "d") { e.preventDefault(); if (state.loaded) openDeficitModal(); return; }
  if (ctrl && e.key.toLowerCase() === "f") { e.preventDefault(); if (state.loaded) openFoodSearchModal(); return; }
  if (e.key === "F3") { e.preventDefault(); if (state.loaded) openChooseNutrientsModal(() => syncWorkspace()); return; }
  if (e.key === "F1") { e.preventDefault(); openHelpModal("contents"); return; }

  handleGridKeydown(e);
});

loadPrefs();
initHeaderUI();
initGridInteractions();
updateHeaderUI();
renderGrid();
renderAnalysisPanel();
if (state.dataDir) {
  loadFolder(state.dataDir).catch(() => {});
}
