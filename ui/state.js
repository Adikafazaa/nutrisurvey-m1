export const MIN_GRID_ROWS = 100;
export const MAX_HISTORY = 100;

export const DEFAULT_DISPLAY_INDICES = [
  0, 1, 2, 3, 4, 5, 8, 126, 131, 9, 11, 13, 16, 17, 21, 24, 27, 28, 29, 30, 31, 32, 35, 36,
];

export const emptyRow = (meal = "BREAKFAST") => ({
  kind: "empty",
  code: "",
  name: "",
  grams: 0,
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
  use123058: false,
  targetEnergyKcal: null,
  showCodeCol: false,
  showPortionCol: false,
  displayIndices: [...DEFAULT_DISPLAY_INDICES],
  printNutrientIndices: [0, 4],

  energyProfile: {
    sex: "w",
    age: 22,
    heightCm: 165,
    weightKg: 58,
    palIndex: 1,
    activityRates: [0, 2, 4, 8, 15, 25, 35, 45, 60],
    activityMinutes: [480, 960, 0, 0, 0, 0, 0, 0, 0],
  },

  meta: [],
  groups: [],
  recFiles: {},
  presets: [],
  headings: ["BREAKFAST", "1. BREAK", "LUNCH", "2. BREAK", "DINNER", "IN BETWEEN"],
  activities: [],
  workspaceResult: null,

  history: { past: [], future: [], maxSize: MAX_HISTORY },
};

let listeners = [];
export function onStateChange(fn) { listeners.push(fn); }
function notify(recompute = true) { listeners.forEach((fn) => fn(recompute)); }

export function loadPrefs() {
  try {
    const raw = localStorage.getItem("nsm1_prefs");
    if (!raw) return;
    const p = JSON.parse(raw);
    if (p.dataDir) state.dataDir = p.dataDir;
    if (Array.isArray(p.recentFiles)) state.recentFiles = p.recentFiles.slice(0, 4);
    if (typeof p.kcal === "boolean") state.kcal = p.kcal;
    if (typeof p.use123058 === "boolean") state.use123058 = p.use123058;
    if (typeof p.showCodeCol === "boolean") state.showCodeCol = p.showCodeCol;
    if (typeof p.showPortionCol === "boolean") state.showPortionCol = p.showPortionCol;
    if (Array.isArray(p.displayIndices) && p.displayIndices.length) state.displayIndices = p.displayIndices;
    if (Array.isArray(p.printNutrientIndices) && p.printNutrientIndices.length === 2) {
      state.printNutrientIndices = p.printNutrientIndices;
    }
    if (p.colWidths && typeof p.colWidths === "object") state.colWidths = p.colWidths;
    if (p.energyProfile) Object.assign(state.energyProfile, p.energyProfile);
  } catch {}
}

export function savePrefs() {
  try {
    localStorage.setItem(
      "nsm1_prefs",
      JSON.stringify({
        dataDir: state.dataDir,
        recentFiles: state.recentFiles.slice(0, 4),
        kcal: state.kcal,
        use123058: state.use123058,
        showCodeCol: state.showCodeCol,
        showPortionCol: state.showPortionCol,
        displayIndices: state.displayIndices,
        printNutrientIndices: state.printNutrientIndices,
        colWidths: state.colWidths,
        energyProfile: state.energyProfile,
      })
    );
  } catch {}
}

export function addRecentFile(path) {
  if (!path) return;
  state.recentFiles = [path, ...state.recentFiles.filter((p) => p !== path)].slice(0, 4);
  savePrefs();
}

function snapshot() {
  return {
    rows: state.rows.map((r) => ({ ...r })),
    activeCell: { ...state.activeCell },
    days: state.days,
  };
}

export function resetHistory() {
  state.history.past = [];
  state.history.future = [];
}

export function commitMutation(mutatorFn) {
  const before = snapshot();
  const prevSig = JSON.stringify({ rows: before.rows, days: before.days });
  mutatorFn(state);
  state.rows = padRows(state.rows);
  const afterSig = JSON.stringify({ rows: state.rows, days: state.days });
  if (prevSig !== afterSig) {
    state.history.past.push(before);
    if (state.history.past.length > state.history.maxSize) state.history.past.shift();
    state.history.future = [];
    state.dirty = true;
  }
  notify(true);
}

export function undo() {
  const prev = state.history.past.pop();
  if (!prev) return;
  state.history.future.push(snapshot());
  state.rows = padRows(prev.rows);
  state.activeCell = { ...prev.activeCell };
  state.days = prev.days;
  state.dirty = true;
  notify(true);
}

export function redo() {
  const next = state.history.future.pop();
  if (!next) return;
  state.history.past.push(snapshot());
  state.rows = padRows(next.rows);
  state.activeCell = { ...next.activeCell };
  state.days = next.days;
  state.dirty = true;
  notify(true);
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
  copySelectedRows();
  const [a, b] = selectedRowRange();
  commitMutation(() => {
    for (let i = a; i <= b; i++) state.rows[i] = emptyRow(state.rows[i].meal);
  });
}

export function copySelectedRows() {
  const { r0, r1, c0, c1 } = getNormalizedRange();
  state.clipboardRows = state.rows.slice(r0, r1 + 1).map((r) => ({ ...r }));
  if (tsvBuilder) {
    const tsv = tsvBuilder({ r0, r1, c0, c1 });
    if (tsv) navigator.clipboard?.writeText(tsv).catch(() => {});
  }
}

export function pasteAtActiveRow() {
  if (!state.clipboardRows.length) return;
  const r0 = state.activeCell.row;
  commitMutation(() => {
    state.clipboardRows.forEach((cr, off) => {
      const idx = r0 + off;
      while (idx >= state.rows.length) state.rows.push(emptyRow());
      state.rows[idx] = { ...cr };
    });
  });
}

export function insertLineAtActiveRow() {
  const r0 = state.activeCell.row;
  commitMutation(() => {
    state.rows.splice(r0, 0, emptyRow());
  });
}

export function deleteSelectedContents(amountColIdx = -1) {
  const { r0, r1, c0, c1 } = getNormalizedRange();
  const onlyAmountCol = amountColIdx >= 0 && c0 === amountColIdx && c1 === amountColIdx;
  commitMutation(() => {
    for (let i = r0; i <= r1; i++) {
      if (onlyAmountCol && state.rows[i].kind === "food") {
        state.rows[i].grams = 0;
      } else {
        state.rows[i] = emptyRow(state.rows[i].meal);
      }
    }
  });
}

export function deleteEmptyLines() {
  commitMutation(() => {
    state.rows = state.rows.filter((r) => r.kind !== "empty");
    state.activeCell.row = 0;
    state.selectionRange = null;
  });
}
