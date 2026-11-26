import {
  state,
  padRows,
  onStateChange,
  loadPrefs,
  savePrefs,
  addRecentFile,
  commitMutation,
  cutSelectedRows,
  copySelectedRows,
  pasteAtActiveRow,
} from "./state.js";
import { renderGrid, setGridActions, handleGridKeydown, isEditingCell, initGridInteractions, updateRowCellsInPlace } from "./grid.js";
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
  openRecommendationsModal,
  openDeficitModal,
  openFoodGroupsModal,
  openAdjustEnergyModal,
  openHelpModal,
  openInputBoxModal,
  openMessageModal,
  openRecipeCompositionModal,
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

async function loadFolder(dir) {
  const info = await invoke("load_dataset", { dir });
  state.loaded = true;
  state.dataDir = dir;
  state.meta = info.meta;
  state.nutrientStats = info.nutrientStats || [];
  state.groups = info.groups;
  state.recFiles = info.recFiles;
  state.presets = info.presets;
  if (info.headings?.length) state.headings = info.headings;
  state.activities = info.activities || [];
  state.portionUnits = info.portionUnits || [];
  state.retention = info.retention || [];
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
  state.ffqMode = false;
  state.currentFilePath = path;
  state.footerLines = loaded.footerLines || [];
  const f0 = state.footerLines[0] || "";
  if (/^a[ \d]{2}/.test(f0)) {
    state.days = Math.max(1, parseInt(f0.slice(1, 3).trim(), 10) || 1);
  }
  state.rows = padRows(loaded.rows || []);
  state.activeCell = { row: 0, col: state.showCodeCol ? 2 : 1 };
  state.selectionRange = null;
  state.dirty = false;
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
  if (state.footerLines[0] && /^a[ \d]{2}/.test(state.footerLines[0])) {
    state.footerLines[0] = `a${String(Math.min(99, Math.max(1, state.days))).padStart(2, " ")}${state.footerLines[0].slice(3)}`;
  }
  await invoke("save_epl_grid", { path, rows: state.rows, footerLines: state.footerLines });
  state.currentFilePath = path;
  state.dirty = false;
  addRecentFile(path);
  updateHeaderUI();
}

function doNewPlanReset() {
  state.ffqMode = false;
  state.currentFilePath = null;
  state.footerLines = [];
  state.rows = padRows([]);
  state.activeCell = { row: 0, col: state.showCodeCol ? 2 : 1 };
  state.selectionRange = null;
  state.days = 1;
  state.dirty = false;
  syncWorkspace();
}

function newPlan() {
  if (!state.loaded) return;
  if (state.dirty) {
    openMessageModal({
      title: "NutriSurvey",
      message: "Your food record is not saved. Discard changes and create new?",
      buttons: [
        { label: "No" },
        { label: "Yes", primary: true, onClick: doNewPlanReset },
      ],
    });
    return;
  }
  doNewPlanReset();
}

let liveRecomputeSeq = 0;

setGridActions({
  closeMenus,
  openFoodSelect: (opts) => openFoodSelectModal(opts),
  lookupFoodOnEnter: async (query, targetRow) => {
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
      });
      openMessageModal({
        title: "Information",
        message: "No food found! Please try less letters, no capitals or different writing.",
      });
      return;
    }
    if (hits.length === 1) {
      const h = hits[0];
      commitMutation((s) => {
        const defG = h.defaultPortionG > 0 ? h.defaultPortionG : 100;
        const amtCol = document.querySelector('#grid-head th[data-key="amount"]')?.dataset.col;
        s.rows[targetRow] = {
          kind: "food",
          code: h.code,
          name: h.name,
          grams: defG,
          portion: "",
          gramsText: null,
          meal: s.rows[targetRow]?.meal || "BREAKFAST",
        };
        if (amtCol != null) s.activeCell = { row: targetRow, col: Number(amtCol) };
      });
      return;
    }
    openFoodSelectModal({ initialQuery: query, targetRow, preloadedHits: hits });
  },
  liveRecomputeAmount: async (row) => {
    if (!state.loaded) return;
    const seq = ++liveRecomputeSeq;
    const res = await invoke("compute_workspace", {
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
    if (seq !== liveRecomputeSeq) return;
    state.workspaceResult = res;
    updateHeaderUI();
    updateRowCellsInPlace(row);
    renderAnalysisPanel();
  },
  openPortions: (row) => openPortionsModal(row),
  openRecipeComposition: (code) => openRecipeCompositionModal(code),
  openFoodPicture: (code, name) => openMessageModal({ title: "Picture for food/recipe", message: `${name || code}\nNo embedded photo directory configured in ${state.dataDir}.` }),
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
  setDisplayMode: (mode) => {
    state.displayMode = mode;
    syncWorkspace();
  },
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
  openShoppingList: openShoppingListModal,
  openFfqStructure: () => openFfqModal("structure", syncWorkspace),
  openFfqPrint: () => openFfqModal("print", syncWorkspace),
  openFfqEnter: () => openFfqModal("enter", syncWorkspace),
  openDietHistory: () => openDietHistoryModal(syncWorkspace),
  openFoodSearch: openFoodSearchModal,
  openModifyFoodDb: () => openModifyFoodDbModal(() => loadFolder(state.dataDir)),
  openIncludeFoods: () => openIncludeFoodsModal(() => loadFolder(state.dataDir)),
  openEditPortions: () => openEditPortionSizesModal(() => loadFolder(state.dataDir)),
  saveRecordAsRecipe: () => saveRecordAsRecipe(() => loadFolder(state.dataDir)),
  openRecipes: () => openRecipesModal({ onDbChanged: () => loadFolder(state.dataDir) }),
  exportFoodsFile,
  importFoodsFile: () => importFoodsFile(() => loadFolder(state.dataDir)),
  openOptions: () => openOptionsModal(() => syncWorkspace()),
  openChooseNutrients: () => openChooseNutrientsModal(() => syncWorkspace()),
  openRecommendations: () => openRecommendationsModal(() => { populateRecGroups(); syncWorkspace(); }),
  openDescriptions: () => openDescriptionsModal(() => loadFolder(state.dataDir)),
  openImportPrevious: () => openImportPreviousModal(() => loadFolder(state.dataDir)),
  openAnthro: openAnthroModal,
  openRecordInfo: () => openInputBoxModal({
    title: "Additional information for the food record",
    prompt: "Please enter the additional information:",
    value: state.footerLines[2] || "",
    onOk: (val) => {
      const f0 = state.footerLines[0] ?? "\t\t";
      const f1 = state.footerLines[1] ?? "\t\t";
      state.footerLines = [f0, f1, val.trim()];
      state.dirty = true;
      updateHeaderUI();
    },
  }),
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
