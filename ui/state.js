export const MIN_GRID_ROWS = 399;
export const UNDO_STACK_LIMIT = 80;
export const UI_ZOOM_MIN = 0.7;
export const UI_ZOOM_MAX = 1.5;
export const UI_ZOOM_STEP = 0.1;
export const UI_THEMES = ["dark", "light", "system"];

export function normalizeUiTheme(v) {
  const s = String(v ?? "").trim().toLowerCase();
  return UI_THEMES.includes(s) ? s : "dark";
}

export function clampUiZoom(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 1.0;
  const clamped = Math.min(UI_ZOOM_MAX, Math.max(UI_ZOOM_MIN, n));
  return Math.round(clamped * 100) / 100;
}

export function roundHalfAway(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return n < 0 ? -Math.floor(-n + 0.5) : Math.floor(n + 0.5);
}

// Legacy alias kept exported for untouched callers outside this task
export function roundHalfEven(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  const sign = n < 0 ? -1 : 1;
  const ax = Math.abs(n);
  const f = Math.floor(ax);
  const rem = ax - f;
  if (Math.abs(rem - 0.5) < 1e-9) return sign * (f % 2 === 0 ? f : f + 1);
  return sign * Math.round(ax);
}

export function formatNative(v, dec = 1) {
  if (v == null || Number.isNaN(Number(v))) return "";
  const f = Math.fround(Number(v));
  const scale = 10 ** dec;
  const r = roundHalfAway(f * scale) / scale;
  return (Object.is(r, -0) || Math.abs(r) < 1e-12 ? 0 : r).toFixed(dec);
}

// Delphi ListBox1 uses FUN_00489234(5, 1, val): FloatToStrF(val, ffFixed, 5, 1),
// which drops fractional digits to 0 when integer part reaches 5+ digits (|v| >= 10000) and pads .0.
export function formatPanelNative(v, dec = 1, maxSigDigits = 5) {
  if (v == null || Number.isNaN(Number(v))) return "";
  const f = Math.fround(Number(v));
  if (dec > 0 && maxSigDigits > 0 && Math.abs(f) >= 10 ** (maxSigDigits - 1)) {
    const r = roundHalfAway(f);
    return (Object.is(r, -0) || Math.abs(r) < 1e-12 ? 0 : r).toFixed(dec);
  }
  return formatNative(f, dec);
}

export function parseNativeFloat(s) {
  return parseFloat(String(s ?? "").trim().replace(",", "."));
}

export const FOOD_GROUPS = [
  ["B", "Bread and rolls"], ["C", "Cereals, milled products"], ["D", "Cakes, pastries, biscuits"],
  ["E", "Eggs and egg products, noodles"], ["F", "Fruits and fruit products"], ["G", "Vegetables and vegetable products"],
  ["H", "Legumes (mature), pulses, nuts, seeds"], ["J", "Vegetarian foods"], ["K", "Potatoes, starchy roots, mushrooms"],
  ["L", "Foods for special needs"], ["M", "Milk, dairy products, cheese"], ["N", "Non-alcoholic beverages"],
  ["P", "Alcoholic beverages"], ["Q", "Oils, fats, butter, lard"], ["R", "Spices, Food additives"],
  ["S", "Sweets, candies, chocolate, icecream"], ["T", "Fish and fish products"], ["U", "Meat"],
  ["V", "Venison, poultry, offals"], ["W", "Sausage and other meat products"], ["X", "Dishes mainly vegetarian"],
  ["Y", "Dishes mainly animal"], ["Z", "Additional foods"], ["_", "Recipes"],
];

export const DEFAULT_DISPLAY_INDICES = [
  0, 1, 2, 3, 4, 5, 8, 126, 131, 9, 11, 13, 16, 17, 21, 24, 27, 28, 29, 30, 31, 32, 35, 36,
];

export const emptyRow = (meal = "BREAKFAST") => ({
  kind: "empty",
  code: "",
  name: "",
  grams: 0,
  portion: "",
  gramsText: null,
  meal,
});

export function padRows(rows, minCount = MIN_GRID_ROWS) {
  const out = rows.map((r) => ({ ...r }));
  while (out.length < minCount) out.push(emptyRow());
  syncRowMeals(out);
  return out;
}

export function syncRowMeals(rows) {
  let meal = "BREAKFAST";
  for (const r of rows) {
    if (r.kind === "heading" && r.name.trim()) meal = r.name.trim();
    r.meal = meal;
  }
}

export const state = {
  loaded: false,
  dataDir: "",
  currentFilePath: null,
  dirty: false,
  footerLines: [],
  recentFiles: [],

  rows: padRows([]),
  activeCell: { row: 0, col: 1 },
  selectionRange: null,
  colWidths: {},
  clipboardRows: [],

  displayMode: "TA",
  recFile: "dge2000.rcd",
  recGroupIndex: 0,
  days: 1,
  kcal: true,
  use123058: true,
  userTouchedPrefs: false,
  targetEnergyKcal: null,
  ffqMode: false,
  showCodeCol: false,
  showPortionCol: false,
  displayIndices: [...DEFAULT_DISPLAY_INDICES],
  printNutrientIndices: [0, 4],

  energyProfile: {
    name: "",
    sex: "w",
    age: 37,
    heightCm: 170,
    weightKg: 65,
    palIndex: 99,
    activityChoices: [-1, -1, -1, -1, -1, -1, -1],
    activityRates: [0, 2, 4, 8, 15, 25, 35, 45, 60],
    activityMinutes: [420, 1020, 0, 0, 0, 0, 0, 0, 0],
  },
  printoutPath: "noname.rtf",
  printoutTemplate: "",
  printWithDiagram: false,

  meta: [],
  nutrientStats: [],
  groups: [],
  availableGroupPrefixes: [],
  pictureCodes: [],
  recFiles: {},
  presets: [],
  defaultPresets: [],
  savedPresets: null,
  headings: ["BREAKFAST", "1. BREAK", "LUNCH", "2. BREAK", "DINNER", "IN BETWEEN"],
  occupationCount: 31,
  activities: [],
  deckung: [],
  portionUnits: [],
  retention: [],
  workspaceResult: null,
  revision: 0,
  uiZoom: 1.0,
  uiTheme: "dark",
};

let analysisCache = {
  revKey: "",
  gridValues: null,
  planAnalysis: null,
  faByRow: new Map(),
  maByRow: new Map(),
  selectedFoodByRow: new Map(),
};

export function invalidateAnalysisCache() {
  analysisCache.revKey = "";
  analysisCache.gridValues = null;
  analysisCache.planAnalysis = null;
  analysisCache.faByRow.clear();
  analysisCache.maByRow.clear();
  analysisCache.selectedFoodByRow.clear();
}

export function bumpRevision() {
  state.revision += 1;
  invalidateAnalysisCache();
  return state.revision;
}

export function getAnalysisRevKey() {
  return `${state.revision}|${state.dataDir}|${state.recFile}|${state.recGroupIndex}|${state.days}|${state.kcal ? 1 : 0}|${state.use123058 ? 1 : 0}|${state.targetEnergyKcal ?? ""}|${(state.displayIndices || []).join(",")}`;
}

export function getCachedWorkspaceResult(mode, activeRow) {
  const revKey = getAnalysisRevKey();
  if (analysisCache.revKey !== revKey || !analysisCache.gridValues) return null;
  const selectedFood = analysisCache.selectedFoodByRow.get(activeRow) ?? null;
  if (mode === "FA") {
    const analysis = analysisCache.faByRow.get(activeRow);
    return analysis ? { gridValues: analysisCache.gridValues, analysis, selectedFood } : null;
  }
  if (mode === "MA") {
    const analysis = analysisCache.maByRow.get(activeRow);
    return analysis ? { gridValues: analysisCache.gridValues, analysis, selectedFood } : null;
  }
  if (!analysisCache.planAnalysis) return null;
  return { gridValues: analysisCache.gridValues, analysis: analysisCache.planAnalysis, selectedFood };
}

export function storeCachedWorkspaceResult(mode, activeRow, res) {
  if (!res) return;
  const revKey = getAnalysisRevKey();
  if (analysisCache.revKey !== revKey) {
    invalidateAnalysisCache();
    analysisCache.revKey = revKey;
  }
  analysisCache.gridValues = res.gridValues;
  analysisCache.selectedFoodByRow.set(activeRow, res.selectedFood ?? null);
  if (mode === "FA") analysisCache.faByRow.set(activeRow, res.analysis);
  else if (mode === "MA") analysisCache.maByRow.set(activeRow, res.analysis);
  else analysisCache.planAnalysis = res.analysis;
}

let listeners = [];
export function onStateChange(fn) { listeners.push(fn); }
function notify(recompute = true) { listeners.forEach((fn) => fn(recompute)); }

export function loadPrefs() {
  try {
    const raw = localStorage.getItem("nsm1_prefs");
    if (!raw) return;
    const p = JSON.parse(raw);
    if (p.dataDir) state.dataDir = p.dataDir;
    if (p.recFile) state.recFile = p.recFile;
    if (Array.isArray(p.recentFiles)) {
      const seen = new Set();
      state.recentFiles = p.recentFiles.filter((x) => {
        if (!x) return false;
        const k = recentKey(x);
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      }).slice(0, 4);
    }
    if (typeof p.kcal === "boolean") state.kcal = p.kcal;
    if (typeof p.use123058 === "boolean") state.use123058 = p.use123058;
    if (typeof p.userTouchedPrefs === "boolean") state.userTouchedPrefs = p.userTouchedPrefs;
    if (typeof p.showPortionCol === "boolean") state.showPortionCol = p.showPortionCol;
    if (Array.isArray(p.displayIndices) && p.displayIndices.length) {
      state.displayIndices = sanitizeDisplayIndices(p.displayIndices, []);
    }
    if (Array.isArray(p.presets) && p.presets.length) {
      state.savedPresets = p.presets.map((x) => ({
        name: String(x?.name || ""),
        indices: sanitizeDisplayIndices(x?.indices, []),
      }));
      if (!state.presets.length) {
        state.presets = state.savedPresets.map((x) => ({ name: x.name, indices: [...x.indices] }));
      }
    }
    if (Array.isArray(p.printNutrientIndices) && p.printNutrientIndices.length === 2) {
      state.printNutrientIndices = p.printNutrientIndices;
    }
    if (p.colWidths && typeof p.colWidths === "object") state.colWidths = p.colWidths;
    if (typeof p.printoutPath === "string" && p.printoutPath) state.printoutPath = p.printoutPath;
    if (typeof p.printoutTemplate === "string") state.printoutTemplate = p.printoutTemplate;
    if (typeof p.printWithDiagram === "boolean") state.printWithDiagram = p.printWithDiagram;
    if (typeof p.uiZoom === "number") state.uiZoom = clampUiZoom(p.uiZoom);
    if (typeof p.uiTheme === "string") state.uiTheme = normalizeUiTheme(p.uiTheme);
    if (p.energyProfile) {
      Object.assign(state.energyProfile, p.energyProfile);
      // Migrate earlier placeholder choices/zero minutes to native TEnergy defaults
      if (JSON.stringify(p.energyProfile.activityChoices) === "[2,11,22,32,43,53,60]") {
        state.energyProfile.activityChoices = [-1, -1, -1, -1, -1, -1, -1];
        if ((p.energyProfile.activityMinutes || []).every((m) => !m)) {
          state.energyProfile.activityMinutes = [420, 1020, 0, 0, 0, 0, 0, 0, 0];
          state.energyProfile.palIndex = 99;
        }
      }
    }
  } catch {}
}

export function sanitizeDisplayIndices(indices, meta = state.meta) {
  const hasMeta = Array.isArray(meta) && meta.length > 0;
  const out = [0];
  for (const x of indices || []) {
    if (!Number.isInteger(x) || x <= 0 || x >= 224) continue;
    if (hasMeta && !meta[x]?.name?.trim()) continue;
    if (!out.includes(x)) out.push(x);
  }
  return out;
}

export function savePrefs() {
  try {
    localStorage.setItem(
      "nsm1_prefs",
      JSON.stringify({
        dataDir: state.dataDir,
        recFile: state.recFile,
        recentFiles: state.recentFiles.slice(0, 4),
        kcal: state.kcal,
        use123058: state.use123058,
        userTouchedPrefs: state.userTouchedPrefs,
        showPortionCol: state.showPortionCol,
        displayIndices: state.displayIndices,
        presets: state.presets,
        printNutrientIndices: state.printNutrientIndices,
        colWidths: state.colWidths,
        printoutPath: state.printoutPath,
        printoutTemplate: state.printoutTemplate,
        printWithDiagram: state.printWithDiagram,
        uiZoom: state.uiZoom,
        uiTheme: state.uiTheme,
        energyProfile: state.energyProfile,
      })
    );
  } catch {}
}

function recentKey(path) {
  const norm = String(path || "").replace(/[\\/]+/g, "/");
  // Windows drive/UNC paths are case-insensitive; keep POSIX case intact
  return /^[a-z]:\//i.test(norm) || norm.startsWith("//") ? norm.toLowerCase() : norm;
}

export function addRecentFile(path) {
  if (!path) return;
  const k = recentKey(path);
  state.recentFiles = [path, ...state.recentFiles.filter((p) => recentKey(p) !== k)].slice(0, 4);
  savePrefs();
}

export function removeRecentFile(path) {
  if (!path) return;
  const k = recentKey(path);
  const next = state.recentFiles.filter((p) => recentKey(p) !== k);
  if (next.length !== state.recentFiles.length) {
    state.recentFiles = next;
    savePrefs();
  }
}

export function commitMutation(mutatorFn, opts = null) {
  const prevSnap = opts?.preSnap || captureUndoSnapshot();
  const wasDirtyBefore = opts?.preSnap ? Boolean(opts.preSnap.wasDirty) : Boolean(state.dirty);
  mutatorFn(state);
  const minRows = Math.max(MIN_GRID_ROWS, Number(opts?.minRows) || 0);
  state.rows = padRows(state.rows, minRows);
  while (
    state.rows.length > minRows &&
    state.rows[state.rows.length - 1]?.kind === "empty" &&
    !state.rows[state.rows.length - 1]?.name &&
    !state.rows[state.rows.length - 1]?.code
  ) {
    state.rows.pop();
  }
  const afterSnap = captureUndoSnapshot();
  if (prevSnap.sig !== afterSnap.sig) {
    if (prevSnap.docSig !== afterSnap.docSig) {
      if (wasDirtyBefore && savedDocSig === prevSnap.docSig && undoStack.length === 0) {
        savedDocSig = null;
      }
      state.dirty = true;
    }
    undoStack.push(prevSnap);
    if (undoStack.length > UNDO_STACK_LIMIT) undoStack.shift();
    redoStack.length = 0;
    if (prevSnap.prefSig !== afterSnap.prefSig) savePrefs();
    bumpRevision();
  }
  notify(true);
}

let undoStack = [];
let redoStack = [];

function trimTrailingEmptyRows(rows) {
  const arr = Array.isArray(rows) ? rows : [];
  let last = -1;
  for (let i = arr.length - 1; i >= 0; i--) {
    const r = arr[i];
    if (r && (r.kind !== "empty" || r.name || r.code || r.grams || r.portion || r.gramsText)) {
      last = i;
      break;
    }
  }
  return arr.slice(0, last + 1).map((r) => ({ ...r }));
}

function cloneEnergyProfile(ep = state.energyProfile) {
  return {
    name: String(ep?.name ?? ""),
    sex: ep?.sex === "m" ? "m" : "w",
    age: Number(ep?.age ?? 37),
    heightCm: Number(ep?.heightCm ?? 170),
    weightKg: Number(ep?.weightKg ?? 65),
    palIndex: Number(ep?.palIndex ?? 99),
    activityChoices: Array.isArray(ep?.activityChoices) ? [...ep.activityChoices] : [-1, -1, -1, -1, -1, -1, -1],
    activityRates: Array.isArray(ep?.activityRates) ? [...ep.activityRates] : [0, 2, 4, 8, 15, 25, 35, 45, 60],
    activityMinutes: Array.isArray(ep?.activityMinutes) ? [...ep.activityMinutes] : [420, 1020, 0, 0, 0, 0, 0, 0, 0],
  };
}

export function captureUndoSnapshot() {
  const doc = {
    rows: trimTrailingEmptyRows(state.rows),
    days: state.days,
    footerLines: [...(state.footerLines || [])],
    energyProfile: cloneEnergyProfile(state.energyProfile),
    targetEnergyKcal: state.targetEnergyKcal ?? null,
  };
  const pref = {
    recFile: state.recFile,
    recGroupIndex: state.recGroupIndex,
    displayIndices: [...(state.displayIndices || [])],
    kcal: Boolean(state.kcal),
    use123058: Boolean(state.use123058),
    showPortionCol: Boolean(state.showPortionCol),
  };
  const docSig = JSON.stringify(doc);
  const prefSig = JSON.stringify(pref);
  return {
    doc,
    pref,
    activeCell: { row: state.activeCell.row, col: state.activeCell.col },
    wasDirty: Boolean(state.dirty),
    docSig,
    prefSig,
    sig: `${docSig}|${prefSig}`,
  };
}

let savedDocSig = captureUndoSnapshot().docSig;

export function canUndo() { return undoStack.length > 0; }
export function canRedo() { return redoStack.length > 0; }

export function clearHistory() {
  undoStack.length = 0;
  redoStack.length = 0;
  savedDocSig = captureUndoSnapshot().docSig;
}

export function markHistorySaved() {
  savedDocSig = captureUndoSnapshot().docSig;
}

export function invalidateSavedHistoryBaseline() {
  savedDocSig = null;
}

export function revertTransientSnapshot(snap) {
  if (!snap) return;
  const rows = snap.doc ? snap.doc.rows : snap.rows;
  const days = snap.doc ? snap.doc.days : snap.days;
  state.rows = padRows(rows);
  if (state.rows.length > MIN_GRID_ROWS) state.rows.length = MIN_GRID_ROWS;
  state.days = days;
  state.dirty = Boolean(snap.wasDirty);
  bumpRevision();
  notify(true);
}

function applyHistorySnapshot(snap) {
  const prevPrefSig = captureUndoSnapshot().prefSig;
  const doc = snap.doc || { rows: snap.rows, days: snap.days };
  state.rows = padRows(doc.rows);
  while (
    state.rows.length > MIN_GRID_ROWS &&
    state.rows[state.rows.length - 1]?.kind === "empty" &&
    !state.rows[state.rows.length - 1]?.name &&
    !state.rows[state.rows.length - 1]?.code
  ) {
    state.rows.pop();
  }
  if (state.rows[state.rows.length - 1]?.kind === "autosum") {
    state.rows.push(emptyRow(state.rows[state.rows.length - 1].meal));
  }
  state.days = doc.days;
  if ("footerLines" in doc) state.footerLines = [...(doc.footerLines || [])];
  if (doc.energyProfile) state.energyProfile = cloneEnergyProfile(doc.energyProfile);
  if ("targetEnergyKcal" in doc) state.targetEnergyKcal = doc.targetEnergyKcal ?? null;
  if (snap.pref) {
    state.recFile = snap.pref.recFile;
    state.recGroupIndex = snap.pref.recGroupIndex;
    state.displayIndices = [...(snap.pref.displayIndices || [])];
    state.kcal = Boolean(snap.pref.kcal);
    state.use123058 = Boolean(snap.pref.use123058);
    state.showPortionCol = Boolean(snap.pref.showPortionCol);
  }
  state.activeCell = {
    row: Math.max(0, Math.min(snap.activeCell?.row ?? 0, state.rows.length - 1)),
    col: Math.max(1, snap.activeCell?.col ?? (state.showCodeCol ? 2 : 1)),
  };
  state.selectionRange = null;
  const docSig = snap.docSig ?? snap.sig;
  state.dirty = savedDocSig === null ? true : docSig !== savedDocSig;
  if (snap.prefSig && prevPrefSig !== snap.prefSig) savePrefs();
  bumpRevision();
  notify(true);
}

export function undoMutation() {
  if (!state.loaded || !undoStack.length) return false;
  redoStack.push(captureUndoSnapshot());
  if (redoStack.length > UNDO_STACK_LIMIT) redoStack.shift();
  const prevSnap = undoStack.pop();
  applyHistorySnapshot(prevSnap);
  return true;
}

export function redoMutation() {
  if (!state.loaded || !redoStack.length) return false;
  undoStack.push(captureUndoSnapshot());
  if (undoStack.length > UNDO_STACK_LIMIT) undoStack.shift();
  const nextSnap = redoStack.pop();
  applyHistorySnapshot(nextSnap);
  return true;
}

export function createScopedUndoStack({ limit = 50, capture, apply, applyUndo, applyRedo, onChange } = {}) {
  const uStack = [];
  const rStack = [];
  const canU = () => uStack.length > 0;
  const canR = () => rStack.length > 0;
  const sync = () => { onChange?.({ canUndo: canU(), canRedo: canR() }); };
  const trim = (arr) => { if (arr.length > limit) arr.shift(); };

  const push = (beforeSnap) => {
    if (!capture || !beforeSnap) return false;
    const afterSnap = capture();
    if (beforeSnap.sig === afterSnap.sig) return false;
    uStack.push(beforeSnap);
    trim(uStack);
    rStack.length = 0;
    sync();
    return true;
  };

  const record = (fn) => {
    if (!capture) { fn?.(); return false; }
    const beforeSnap = capture();
    fn?.();
    return push(beforeSnap);
  };

  const pushOp = (op) => {
    if (!op) return false;
    uStack.push({ __op: op });
    trim(uStack);
    rStack.length = 0;
    sync();
    return true;
  };

  const undo = () => {
    if (!uStack.length) return false;
    const item = uStack.pop();
    if (item && "__op" in item) {
      rStack.push(item);
      trim(rStack);
      applyUndo?.(item.__op);
      sync();
      return true;
    }
    if (capture && apply) {
      rStack.push(capture());
      trim(rStack);
      apply(item);
      sync();
      return true;
    }
    return false;
  };

  const redo = () => {
    if (!rStack.length) return false;
    const item = rStack.pop();
    if (item && "__op" in item) {
      uStack.push(item);
      trim(uStack);
      applyRedo?.(item.__op);
      sync();
      return true;
    }
    if (capture && apply) {
      uStack.push(capture());
      trim(uStack);
      apply(item);
      sync();
      return true;
    }
    return false;
  };

  const clear = () => {
    uStack.length = 0;
    rStack.length = 0;
    sync();
  };

  return { record, push, pushOp, undo, redo, canUndo: canU, canRedo: canR, clear, sync };
}

let tsvBuilder = null;
export function setTsvBuilder(fn) { tsvBuilder = fn; }

export function getNormalizedRange() {
  const r = state.selectionRange;
  if (!r) {
    return {
      r0: state.activeCell.row,
      r1: state.activeCell.row,
      c0: state.activeCell.col,
      c1: state.activeCell.col,
    };
  }
  return {
    r0: Math.min(r.startRow, r.endRow),
    r1: Math.max(r.startRow, r.endRow),
    c0: Math.min(r.startCol, r.endCol),
    c1: Math.max(r.startCol, r.endCol),
  };
}

export function selectedRowRange() {
  const { r0, r1 } = getNormalizedRange();
  return [r0, r1];
}

export function cutSelectedRows() {
  if (!state.loaded) return;
  const [a, b] = selectedRowRange();
  if (!state.rows.slice(a, b + 1).some((r) => r && r.kind !== "empty")) return;
  copySelectedRows();
  commitMutation(() => {
    state.rows.splice(a, b - a + 1);
    state.activeCell.row = Math.max(0, Math.min(a, MIN_GRID_ROWS - 1));
    state.selectionRange = null;
  });
}

function escapeHtmlCell(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function tsvToHtmlTable(tsv) {
  if (typeof tsv !== "string" || !tsv || (!tsv.includes("\t") && !tsv.includes("\n"))) {
    return null;
  }
  const rows = tsv.split(/\r?\n/);
  const trs = rows.map((line) => {
    const cells = line.split("\t");
    const tds = cells.map((cell) => {
      const trimmed = cell.trim();
      const isNum = /^[+-]?\d+(?:[.,]\d+)?(?:\s*%|\s*g)?$/.test(trimmed);
      return `<td style="border:1px solid #cccccc;padding:2px 6px;text-align:${isNum ? "right" : "left"}">${escapeHtmlCell(cell)}</td>`;
    }).join("");
    return `<tr>${tds}</tr>`;
  }).join("");
  return `<table style="border-collapse:collapse;font-family:'Times New Roman',Georgia,serif;font-size:10pt"><tbody>${trs}</tbody></table>`;
}

export function copySelectedRows() {
  if (!state.loaded) return;
  const { r0, r1, c0, c1 } = getNormalizedRange();
  state.clipboardRows = state.rows.slice(r0, r1 + 1).map((r) => ({ ...r }));
  if (tsvBuilder) {
    const tsv = tsvBuilder({ r0, r1, c0, c1 });
    if (tsv) {
      const html = tsvToHtmlTable(tsv);
      if (html && navigator.clipboard?.write && typeof ClipboardItem !== "undefined" && typeof Blob !== "undefined") {
        navigator.clipboard.write([new ClipboardItem({
          "text/plain": new Blob([tsv], { type: "text/plain" }),
          "text/html": new Blob([html], { type: "text/html" }),
        })]).catch(() => navigator.clipboard?.writeText(tsv).catch(() => {}));
      } else {
        navigator.clipboard?.writeText(tsv).catch(() => {});
      }
    }
  }
  notify(false);
}

export function pasteAtActiveRow() {
  if (!state.loaded || !state.clipboardRows.length) return;
  const [r0] = selectedRowRange();
  commitMutation(() => {
    state.rows.splice(r0, 0, ...state.clipboardRows.map((cr) => ({ ...cr })));
    state.activeCell.row = Math.max(0, Math.min(r0, MIN_GRID_ROWS - 1));
    state.selectionRange = null;
  });
}

export function insertLineAtActiveRow() {
  if (!state.loaded) return;
  const [rawR0] = selectedRowRange();
  const r0 = Math.max(0, Math.min(rawR0, Math.max(0, state.rows.length - 1), MIN_GRID_ROWS - 1));
  commitMutation(() => {
    const meal = state.rows[r0]?.meal || "BREAKFAST";
    state.rows.splice(r0, 0, emptyRow(meal));
    state.activeCell.row = r0;
    state.selectionRange = null;
  });
}

export function deleteSelectedContents() {
  if (!state.loaded) return;
  const [a, b] = selectedRowRange();
  commitMutation(() => {
    for (let i = a; i <= b && i < state.rows.length; i++) {
      state.rows[i] = emptyRow(state.rows[i]?.meal || "BREAKFAST");
    }
    state.activeCell.row = Math.max(0, Math.min(a, MIN_GRID_ROWS - 1));
    state.selectionRange = null;
  });
}

export function deleteEmptyLines() {
  if (!state.loaded) return;
  commitMutation(() => {
    state.rows = state.rows.filter((r) => r && r.kind !== "empty");
    state.activeCell.row = 0;
    state.selectionRange = null;
  });
}
