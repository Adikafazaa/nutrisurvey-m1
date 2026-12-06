import {
  state,
  MIN_GRID_ROWS,
  FOOD_GROUPS,
  commitMutation,
  captureUndoSnapshot,
  revertTransientSnapshot,
  savePrefs,
  getNormalizedRange,
  setTsvBuilder,
  insertLineAtActiveRow,
  deleteSelectedContents,
  emptyRow,
  formatNative,
} from "./state.js";

let editing = null; // { row, key }
let actions = {};
let dragMode = null; // "cell" | "row" | null
let dragMaxCol = 1;

export function setGridActions(a) { actions = a; }
export function isEditingCell() { return editing !== null; }

function cw(key, fallback) {
  const v = state.colWidths?.[key];
  return typeof v === "number" && v >= 48 ? v : fallback;
}

export function getColumns() {
  const cols = [
    { key: "idx", label: "", width: 44, fixed: true, num: false },
  ];
  if (state.showCodeCol) cols.push({ key: "code", label: "Code", width: cw("code", 78), num: false });
  cols.push({ key: "food", label: "Food", width: cw("food", 250), editable: true, num: false });
  cols.push({ key: "amount", label: "Amount", width: cw("amount", 84), editable: true, num: true });
  if (state.showPortionCol) cols.push({ key: "portion", label: "Portions", width: cw("portion", 120), num: false });

  for (let i = 0; i < state.displayIndices.length; i++) {
    const ni = state.displayIndices[i];
    const m = state.meta[ni];
    if (!m) continue;
    const isEnergy = ni === 0;
    const key = isEnergy ? "energy" : `nut_${ni}`;
    const label = isEnergy
      ? `energy ${state.kcal ? "kcal" : "kJ"}`
      : (m.unit ? `${m.short_name} ${m.unit}` : m.short_name);
    cols.push({
      key,
      nutPos: i,
      label,
      width: cw(key, 96),
      num: true,
      decimals: 1,
    });
  }
  return cols;
}

function formatAmountDisplay(r) {
  if (r.kind !== "food") return "";
  if (r.gramsText != null && r.gramsText !== "") return r.gramsText;
  if (!r.grams || r.grams <= 0) return "";
  return Number.isInteger(r.grams) ? String(r.grams) : String(Number(r.grams.toFixed(3)));
}

function isRowVisuallyEmpty(r) {
  return !r || (
    r.kind === "empty" &&
    !String(r.name || "").trim() &&
    !String(r.code || "").trim() &&
    !(Number(r.grams) > 0) &&
    !String(r.portion || "").trim() &&
    !String(r.gramsText || "").trim()
  );
}

function findAutoSumBlockRange(rows, targetRow) {
  let foodCount = 0;
  let startRow = targetRow;
  for (let i = targetRow - 1; i >= 0; i--) {
    const r = rows[i];
    if (!r || r.kind !== "food") break;
    startRow = i;
    foodCount += 1;
  }
  return { startRow, endRow: targetRow - 1, foodCount };
}

function findAutoSumAllMealsIndices(rows, targetRow) {
  const indices = [];
  for (let i = 0; i < targetRow; i++) {
    const r = rows[i];
    if (r && r.kind === "food") indices.push(i);
  }
  return indices;
}

function getAutoSumFoodIndices(rows, targetRow, scope = "block") {
  if (scope === "all") return findAutoSumAllMealsIndices(rows, targetRow);
  const { startRow, endRow } = findAutoSumBlockRange(rows, targetRow);
  const indices = [];
  for (let i = startRow; i <= endRow; i++) {
    const r = rows[i];
    if (r && r.kind === "food") indices.push(i);
  }
  return indices;
}

function countDisplayedDecimals(text) {
  const s = String(text ?? "").trim().replace(",", ".");
  if (!s || s === "-") return 0;
  const m = /^[+-]?\d+(?:\.(\d+))?$/.exec(s);
  return m && m[1] ? m[1].length : 0;
}

function parseExactScaledInt(text, decimals = 1) {
  const s = String(text ?? "").trim().replace(",", ".");
  if (!s || s === "-") return null;
  const dec = Math.max(0, Math.min(8, Number(decimals) || 0));
  const m = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m || (!m[2] && !m[3])) {
    const n = Number(s);
    if (!Number.isFinite(n)) return null;
    return Math.round(n * (10 ** dec));
  }
  const sign = m[1] === "-" ? -1 : 1;
  const intPart = m[2] || "0";
  const fracRaw = m[3] || "";
  if (dec === 0) {
    const roundDigit = fracRaw[0] >= "5" ? 1 : 0;
    const val = parseInt(intPart, 10) + roundDigit;
    return val === 0 ? 0 : sign * val;
  }
  const padded = `${fracRaw}${"0".repeat(dec + 1)}`;
  const mainFrac = padded.slice(0, dec);
  const nextDigit = padded[dec] >= "5" ? 1 : 0;
  const base = parseInt(intPart, 10) * (10 ** dec) + parseInt(mainFrac, 10) + nextDigit;
  return base === 0 ? 0 : sign * base;
}

function formatScaledInt(scaled, decimals = 1, trimTrailingZeros = false) {
  if (!Number.isFinite(scaled)) return "";
  const dec = Math.max(0, Math.min(8, Number(decimals) || 0));
  if (scaled === 0) {
    return trimTrailingZeros || dec === 0 ? "0" : `0.${"0".repeat(dec)}`;
  }
  const sign = scaled < 0 ? "-" : "";
  const absVal = Math.abs(Math.round(scaled));
  if (dec === 0) return `${sign}${absVal}`;
  const factor = 10 ** dec;
  const intPart = Math.floor(absVal / factor);
  const fracPart = String(absVal % factor).padStart(dec, "0");
  if (!trimTrailingZeros) return `${sign}${intPart}.${fracPart}`;
  const trimmedFrac = fracPart.replace(/0+$/, "");
  return trimmedFrac ? `${sign}${intPart}.${trimmedFrac}` : `${sign}${intPart}`;
}

function computeAutoSumRow(rows, gridValues, ri, cols = null) {
  const scope = rows[ri]?.sumScope === "all" ? "all" : "block";
  const foodIndices = getAutoSumFoodIndices(rows, ri, scope);
  const foodCount = foodIndices.length;
  const activeCols = cols || getColumns();
  const nutCols = activeCols.filter((c) => c.nutPos != null);
  const nutLen = state.displayIndices?.length || 0;
  const nutrientTexts = new Array(nutLen).fill("");

  let amountDec = 0;
  const amountTexts = [];
  for (const i of foodIndices) {
    const dispAmt = formatAmountDisplay(rows[i]);
    amountDec = Math.max(amountDec, countDisplayedDecimals(dispAmt));
    amountTexts.push(dispAmt);
  }
  amountDec = Math.min(6, amountDec);
  let amountScaledSum = 0;
  for (const txt of amountTexts) {
    const scaled = parseExactScaledInt(txt, amountDec);
    if (scaled !== null) amountScaledSum += scaled;
  }
  const amountText = foodCount > 0 ? formatScaledInt(amountScaledSum, amountDec, true) : "0";

  for (const c of nutCols) {
    const pos = c.nutPos;
    const dec = c.decimals ?? 1;
    let scaledSum = 0;
    let hasAny = false;
    for (const i of foodIndices) {
      const v = gridValues?.[i]?.nutrients?.[pos];
      const cellText = v != null ? formatNum(v, dec) : "";
      const scaled = parseExactScaledInt(cellText, dec);
      if (scaled !== null) {
        scaledSum += scaled;
        hasAny = true;
      }
    }
    nutrientTexts[pos] = hasAny ? formatScaledInt(scaledSum, dec, false) : "";
  }

  return {
    amountText,
    nutrientTexts,
    foodCount,
  };
}

export function insertAutoSumRow(mode = "auto") {
  if (!state.loaded) return { ok: false };
  if (editing) commitActiveEdit(false);
  const curRow = Math.max(0, Math.min(state.activeCell.row, state.rows.length - 1));
  const curObj = state.rows[curRow];
  const targetRow = isRowVisuallyEmpty(curObj) ? curRow : curRow + 1;
  if (targetRow >= state.rows.length) {
    return { ok: false, error: "Baris target di bawah tidak tersedia untuk Auto SUM." };
  }
  if (!isRowVisuallyEmpty(state.rows[targetRow])) {
    return {
      ok: false,
      error: "Baris target di bawah tidak kosong. Kosongkan atau sisipkan baris kosong terlebih dahulu untuk Auto SUM.",
    };
  }
  const block = findAutoSumBlockRange(state.rows, targetRow);
  const allIndices = findAutoSumAllMealsIndices(state.rows, targetRow);
  let scope = "block";
  if (mode === "all") {
    if (!allIndices.length) {
      return { ok: false, error: "Tidak ada baris bahan pangan di atas untuk dijumlahkan." };
    }
    scope = "all";
  } else if (mode === "block") {
    if (block.foodCount === 0) {
      return { ok: false, error: "Tidak ada baris bahan pangan di blok atas untuk dijumlahkan." };
    }
    scope = "block";
  } else if (block.foodCount > 0) {
    scope = "block";
  } else if (allIndices.length > 0) {
    scope = "all";
  } else {
    return {
      ok: false,
      error: "Tidak ada baris bahan pangan di atas untuk dijumlahkan.",
    };
  }
  const cols = getColumns();
  const foodCol = cols.findIndex((c) => c.key === "food");
  commitMutation((s) => {
    const prevMeal = targetRow > 0 ? s.rows[targetRow - 1]?.meal : null;
    const meal = s.rows[targetRow]?.meal || prevMeal || "BREAKFAST";
    s.rows[targetRow] = {
      kind: "autosum",
      sumScope: scope,
      code: "",
      name: scope === "all" ? "Σ TOTAL" : "Σ SUM",
      grams: 0,
      portion: "",
      gramsText: null,
      meal,
    };
    // Insert 1 brand-new empty row right below Σ SUM without overwriting or altering existing rows
    s.rows.splice(targetRow + 1, 0, emptyRow(meal));
    if (foodCol >= 1) s.activeCell = { row: targetRow, col: foodCol };
    s.selectionRange = null;
  }, { minRows: Math.max(MIN_GRID_ROWS, targetRow + 2) });
  return { ok: true, targetRow, scope };
}

function getCellText(r, ri, rv, c, autoSumCache = null) {
  if (r.kind === "autosum") {
    const sum = autoSumCache || computeAutoSumRow(state.rows, state.workspaceResult?.gridValues || [], ri);
    if (c.key === "idx") return String(ri + 1);
    if (c.key === "food") return r.name || (r.sumScope === "all" ? "Σ TOTAL" : "Σ SUM");
    if (c.key === "amount") return sum.amountText;
    if (c.nutPos != null) return sum.nutrientTexts[c.nutPos] ?? "";
    return "";
  }
  if (c.key === "idx") return String(ri + 1);
  if (c.key === "code") return r.code;
  if (c.key === "food") return r.name;
  if (c.key === "amount") return formatAmountDisplay(r);
  if (c.key === "portion") return r.kind === "food" ? (r.portion || "") : "";
  if (c.nutPos != null) {
    const v = rv?.nutrients?.[c.nutPos];
    return v != null ? formatNum(v, 1) : "";
  }
  return "";
}

function refreshSingleAutoSumRow(j, rowJ, tbody, cols, vals) {
  const trAuto = tbody?.children[j];
  if (!trAuto) return;
  const sum = computeAutoSumRow(state.rows, vals, j, cols);
  cols.forEach((c, ci) => {
    if (c.key !== "amount" && c.nutPos == null) return;
    const td = trAuto.children[ci];
    if (!td) return;
    const text = getCellText(rowJ, j, vals[j], c, sum);
    td.textContent = text;
    if (text) td.title = text;
    else td.removeAttribute?.("title");
  });
}

function refreshEnclosingAutoSumInPlace(ri, tbody, cols, vals) {
  let inBlock = true;
  for (let j = ri + 1; j < state.rows.length; j++) {
    const rowJ = state.rows[j];
    if (!rowJ) break;
    if (rowJ.kind === "food") continue;
    if (rowJ.kind === "autosum" && (rowJ.sumScope === "all" || inBlock)) {
      refreshSingleAutoSumRow(j, rowJ, tbody, cols, vals);
    }
    inBlock = false;
  }
}

export function updateRowCellsInPlace(ri) {
  const tbody = document.getElementById("grid-body");
  const tr = tbody?.children[ri];
  if (!tr) return;
  const cols = getColumns();
  const r = state.rows[ri];
  const vals = state.workspaceResult?.gridValues || [];
  const rv = vals[ri];
  cols.forEach((c, ci) => {
    if (editing && editing.row === ri && editing.key === c.key) return;
    if (c.key === "idx" || c.key === "food" || c.key === "amount") return;
    const td = tr.children[ci];
    if (!td) return;
    const text = getCellText(r, ri, rv, c);
    td.textContent = text;
    if (text) td.title = text;
  });
  refreshEnclosingAutoSumInPlace(ri, tbody, cols, vals);
}

setTsvBuilder(({ r0, r1, c0, c1 }) => {
  const cols = getColumns();
  const vals = state.workspaceResult?.gridValues || [];
  const lines = [];
  const startCol = Math.max(1, c0);
  const endCol = Math.min(cols.length - 1, c1);
  for (let ri = r0; ri <= r1 && ri < state.rows.length; ri++) {
    const row = [];
    for (let ci = startCol; ci <= endCol; ci++) {
      row.push(getCellText(state.rows[ri], ri, vals[ri], cols[ci]));
    }
    lines.push(row.join("\t"));
  }
  return lines.join("\n");
});

const NC_FIXED_KEYS = new Set(["idx", "code", "food", "amount"]);

function applyStickyCssVars(tbl, cols, liveWidths, measureHeaders = false) {
  if (!tbl) return;
  const lastNcFixedIdx = cols.reduce((acc, c, i) => (NC_FIXED_KEYS.has(c.key) ? i : acc), 0);
  const totalW = liveWidths.reduce((s, w) => s + w, 0);
  const colW = [];
  if (measureHeaders && lastNcFixedIdx >= 1 && tbl.offsetWidth > totalW) {
    const thRow = document.querySelector("#grid-head tr");
    for (let ci = 0; ci < lastNcFixedIdx; ci++) {
      const w = thRow?.children[ci]?.getBoundingClientRect().width;
      colW.push(w || liveWidths[ci]);
    }
  } else {
    for (let ci = 0; ci < lastNcFixedIdx; ci++) colW.push(liveWidths[ci]);
  }
  let left = 0;
  for (let ci = 0; ci < lastNcFixedIdx; ci++) {
    left += colW[ci];
    tbl.style.setProperty(`--grid-sticky-${ci + 1}`, `${left}px`);
  }
}

export function syncGridFrozenMode() {
  const tbl = document.getElementById("sheet-grid");
  const tbody = document.getElementById("grid-body");
  if (!tbl || !tbody || tbody.children.length !== state.rows.length) return false;
  const isNc = state.displayMode === "NC";
  tbl.classList.toggle("grid-nc-frozen", isNc);
  if (isNc) {
    const cols = getColumns();
    const liveWidths = cols.map((c) => c.width);
    applyStickyCssVars(tbl, cols, liveWidths, true);
  }
  if (!editing) ensureActiveCellVisible();
  return true;
}

export function renderGrid() {
  const tbl = document.getElementById("sheet-grid");
  const colgroup = document.getElementById("grid-colgroup");
  const thead = document.getElementById("grid-head");
  const tbody = document.getElementById("grid-body");
  const cols = getColumns();
  dragMaxCol = cols.length - 1;

  if (state.activeCell.row >= state.rows.length) state.activeCell.row = state.rows.length - 1;
  if (state.activeCell.col >= cols.length) state.activeCell.col = cols.length - 1;
  if (state.activeCell.col < 1) state.activeCell.col = cols.findIndex((c) => c.key === "food");

  const isNc = state.displayMode === "NC";
  tbl?.classList.toggle("grid-nc-frozen", isNc);

  colgroup.innerHTML = "";
  thead.innerHTML = "";
  const htr = document.createElement("tr");

  const lastNcFixedIdx = cols.reduce((acc, c, i) => (NC_FIXED_KEYS.has(c.key) ? i : acc), 0);

  const liveWidths = cols.map((c) => c.width);
  const syncTableWidth = () => {
    if (tbl) tbl.style.width = `${liveWidths.reduce((s, w) => s + w, 0)}px`;
  };

  const useFrag = typeof document.createDocumentFragment === "function";
  const colFrag = useFrag ? document.createDocumentFragment() : colgroup;

  cols.forEach((c, ci) => {
    const colEl = document.createElement("col");
    colEl.style.width = `${c.width}px`;
    colFrag.appendChild(colEl);

    const th = document.createElement("th");
    th.dataset.col = String(ci);
    th.dataset.key = c.key;
    th.textContent = c.label;
    if (c.key === "idx") th.classList.add("col-idx", "col-fixed");
    else if (ci <= lastNcFixedIdx) th.classList.add("col-nc-fixed");
    if (ci === lastNcFixedIdx && ci > 0) th.classList.add("col-nc-fixed-last");
    if (c.num) th.classList.add("num");
    th.title = c.label;

    if (ci >= 1) {
      const resizer = document.createElement("span");
      resizer.className = "col-resizer";
      resizer.title = "Drag to resize column (double-click to reset)";
      resizer.onmousedown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const startX = e.clientX;
        const startW = colEl.getBoundingClientRect().width || c.width;
        let curW = startW;
        resizer.classList.add("resizing");
        const onMove = (mv) => {
          curW = Math.round(Math.max(48, Math.min(640, startW + (mv.clientX - startX))));
          colEl.style.width = `${curW}px`;
          liveWidths[ci] = curW;
          syncTableWidth();
          if (state.displayMode === "NC" && ci < lastNcFixedIdx) applyStickyCssVars(tbl, cols, liveWidths, false);
        };
        const onUp = () => {
          resizer.classList.remove("resizing");
          window.removeEventListener("mousemove", onMove);
          window.removeEventListener("mouseup", onUp);
          state.colWidths[c.key] = curW;
          savePrefs();
        };
        window.addEventListener("mousemove", onMove);
        window.addEventListener("mouseup", onUp);
      };
      resizer.ondblclick = (e) => {
        e.stopPropagation();
        delete state.colWidths[c.key];
        savePrefs();
        renderGrid();
      };
      th.appendChild(resizer);
    }
    htr.appendChild(th);
  });
  if (useFrag) colgroup.appendChild(colFrag);
  thead.appendChild(htr);

  const vals = state.workspaceResult?.gridValues || [];
  const sheetEmpty = state.loaded && !state.rows.some((r) => r.kind !== "empty" || r.name);
  tbody.innerHTML = "";
  const bodyFrag = useFrag ? document.createDocumentFragment() : tbody;
  state.rows.forEach((r, ri) => {
    const tr = document.createElement("tr");
    if (r.kind === "heading") tr.classList.add("row-heading");
    else if (r.kind === "autosum") tr.classList.add("row-autosum");

    const rv = vals[ri];
    const rowAutoSum = r.kind === "autosum" ? computeAutoSumRow(state.rows, vals, ri, cols) : null;
    cols.forEach((c, ci) => {
      const td = document.createElement("td");
      td.dataset.row = String(ri);
      td.dataset.col = String(ci);
      if (c.key === "idx") td.classList.add("col-idx", "col-fixed");
      else if (ci <= lastNcFixedIdx) td.classList.add("col-nc-fixed");
      if (ci === lastNcFixedIdx && ci > 0) td.classList.add("col-nc-fixed-last");
      if (c.num) td.classList.add("num");

      if (editing && editing.row === ri && editing.key === c.key) {
        td.classList.add("cell-editing");
        const inp = document.createElement("input");
        inp.size = 1;
        inp.className = `cell-editor${c.num ? " num" : ""}`;
        inp.value = editing.draft ?? (c.key === "food" ? r.name : r.kind === "food" ? String(r.grams || "") : "");
        td.appendChild(inp);
        queueMicrotask(() => {
          inp.focus();
          if (editing?.selectAll) inp.select();
          else inp.setSelectionRange(inp.value.length, inp.value.length);
        });
        attachEditorHandlers(inp, ri, c.key);
      } else if (sheetEmpty && c.key === "food" && (ri === 0 || ri === 1)) {
        td.textContent = ri === 0 ? "Please enter here the part of a" : "foodname and then press Enter";
        td.classList.add("cell-hint");
      } else {
        const text = getCellText(r, ri, rv, c, rowAutoSum);
        td.textContent = text;
        if (text && c.key !== "idx") td.title = text;
      }

      td.onmousedown = (e) => {
        if (e.button !== 0) return;
        actions.closeMenus?.();
        if (editing && (editing.row !== ri || editing.key !== c.key)) commitActiveEdit(false);

        const foodCol = cols.findIndex((x) => x.key === "food");
        if (ci === 0) {
          dragMode = "row";
          const anchorRow = e.shiftKey ? (state.selectionRange?.startRow ?? state.activeCell.row) : ri;
          state.activeCell = { row: ri, col: foodCol >= 1 ? foodCol : 1 };
          state.selectionRange = { startRow: anchorRow, startCol: 1, endRow: ri, endCol: cols.length - 1 };
        } else {
          dragMode = "cell";
          if (e.shiftKey) {
            const sr = state.selectionRange?.startRow ?? state.activeCell.row;
            const sc = state.selectionRange?.startCol ?? state.activeCell.col;
            state.activeCell = { row: ri, col: ci };
            state.selectionRange = { startRow: sr, startCol: sc, endRow: ri, endCol: ci };
          } else {
            state.activeCell = { row: ri, col: ci };
            state.selectionRange = { startRow: ri, startCol: ci, endRow: ri, endCol: ci };
          }
        }
        syncSelectionClasses();
        actions.notifySelectionChanged?.();
      };

      td.ondblclick = (e) => {
        if (r.kind === "autosum") return;
        if (c.key === "food") {
          const rect = td.getBoundingClientRect();
          openGridContextMenu(ri, rect.left + 8, rect.bottom);
        } else if ((c.key === "amount" || c.key === "portion") && r.kind === "food") {
          actions.openPortions?.(ri);
        }
      };

      tr.appendChild(td);
    });
    bodyFrag.appendChild(tr);
  });
  if (useFrag) tbody.appendChild(bodyFrag);

  syncTableWidth();
  if (isNc) applyStickyCssVars(tbl, cols, liveWidths, true);
  syncSelectionClasses();
  if (!editing) ensureActiveCellVisible();
}

export function syncSelectionClasses() {
  const { r0, r1, c0, c1 } = getNormalizedRange();
  const hasMulti = Boolean(state.selectionRange && (r0 !== r1 || c0 !== c1));
  const theadRow = document.querySelector("#grid-head tr");
  const tbody = document.getElementById("grid-body");
  if (!theadRow || !tbody) return;

  document
    .querySelectorAll("#grid-head th.hdr-active, #grid-body td.hdr-active, #grid-body td.cell-active, #grid-body td.cell-selected")
    .forEach((el) => el.classList.remove("hdr-active", "cell-active", "cell-selected"));

  for (let ci = 1; ci < theadRow.children.length; ci++) {
    if (hasMulti ? (ci >= c0 && ci <= c1) : ci === state.activeCell.col) {
      theadRow.children[ci].classList.add("hdr-active");
    }
  }

  for (let ri = r0; ri <= r1 && ri < tbody.children.length; ri++) {
    const tr = tbody.children[ri];
    tr.children[0]?.classList.add("hdr-active");
    if (state.selectionRange != null) {
      for (let ci = Math.max(1, c0); ci <= c1 && ci < tr.children.length; ci++) {
        if (ri !== state.activeCell.row || ci !== state.activeCell.col) {
          tr.children[ci].classList.add("cell-selected");
        }
      }
    }
  }
  const activeTd = tbody.children[state.activeCell.row]?.children[state.activeCell.col];
  if (activeTd && state.activeCell.col >= 1) activeTd.classList.add("cell-active");
}

function formatNum(v, dec = 1) {
  return formatNative(v, dec);
}

export function startEdit(row, key, draft = null, selectAll = false) {
  if (!state.loaded || state.rows[row]?.kind === "autosum") return;
  const preSnap = captureUndoSnapshot();
  editing = { row, key, draft, selectAll, preSnap, liveMutated: false };
  if (key === "amount" && draft != null && state.rows[row]?.kind === "food") {
    const cleaned = String(draft).replace(/[^0-9.,]/g, "").slice(0, 5);
    editing.draft = cleaned;
    const num = cleaned === "" ? 0 : parseFloat(cleaned.replace(",", "."));
    if (!Number.isNaN(num) && num >= 0) {
      editing.liveMutated = true;
      state.rows[row].grams = num;
      state.rows[row].gramsText = cleaned;
      state.rows[row].portion = "";
      state.dirty = true;
      actions.liveRecomputeAmount?.(row);
    }
  }
  renderGrid();
}

function attachEditorHandlers(inp, row, key) {
  let done = false;
  const finish = (commit, openLookup = false, advanceOnEnter = false) => {
    if (done) return;
    done = true;
    const raw = inp.value;
    const preSnap = editing?.preSnap || null;
    const wasLiveMutated = Boolean(editing?.liveMutated);
    editing = null;
    if (!commit) {
      if (wasLiveMutated && preSnap) revertTransientSnapshot(preSnap);
      else renderGrid();
      document.getElementById("grid-scroll").focus();
      return;
    }
    if (key === "food") {
      const q = raw.trim();
      const isHeadingMatch = state.headings.some((h) => h.toLowerCase() === q.toLowerCase());
      if (!q) {
        if (state.rows[row].kind !== "empty" || state.rows[row].name) {
          commitMutation((s) => { s.rows[row] = emptyRow(s.rows[row].meal); }, { preSnap });
        } else {
          renderGrid();
        }
      } else if (isHeadingMatch) {
        const matched = state.headings.find((h) => h.toLowerCase() === q.toLowerCase()) || q.toUpperCase();
        commitMutation((s) => {
          s.rows[row] = { kind: "heading", code: "", name: matched, grams: 0, portion: "", gramsText: null, meal: matched };
        }, { preSnap });
      } else if (openLookup) {
        state.rows[row].name = q;
        renderGrid();
        actions.lookupFoodOnEnter?.(q, row, preSnap);
        return;
      } else {
        // Keep partially typed text visible in Col Food when focus moves without Enter
        state.rows[row].name = raw;
        renderGrid();
      }
    } else if (key === "amount") {
      const t = raw.trim();
      if (t.toLowerCase() === "p" || (t === "" && openLookup)) {
        renderGrid();
        if (state.rows[row].kind === "food") actions.openPortions?.(row);
        return;
      }
      const num = parseFloat(t.replace(",", "."));
      if (!Number.isNaN(num) && num >= 0 && state.rows[row].kind === "food") {
        const cols = getColumns();
        const foodCol = cols.findIndex((c) => c.key === "food");
        commitMutation((s) => {
          s.rows[row].grams = num;
          s.rows[row].gramsText = t;
          s.rows[row].portion = "";
          if (advanceOnEnter && foodCol >= 1) {
            s.activeCell = { row: Math.min(MIN_GRID_ROWS - 1, row + 1), col: foodCol };
            s.selectionRange = null;
          }
        }, { preSnap });
      } else if (wasLiveMutated && preSnap) {
        commitMutation(() => {}, { preSnap });
      } else {
        renderGrid();
      }
    }
    document.getElementById("grid-scroll").focus();
  };

  if (key === "amount") {
    inp.oninput = () => {
      const cleaned = inp.value.replace(/[^0-9.,]/g, "").slice(0, 5);
      if (inp.value !== cleaned) inp.value = cleaned;
      if (state.rows[row]?.kind !== "food") return;
      const t = cleaned.trim();
      const num = t === "" ? 0 : parseFloat(t.replace(",", "."));
      if (!Number.isNaN(num) && num >= 0) {
        if (editing) editing.liveMutated = true;
        state.rows[row].grams = num;
        state.rows[row].gramsText = cleaned;
        state.rows[row].portion = "";
        state.dirty = true;
        actions.liveRecomputeAmount?.(row);
      }
    };
  } else if (key === "food") {
    inp.oninput = () => {
      if (inp.value === "" && (state.rows[row]?.kind !== "empty" || state.rows[row]?.name)) {
        const preSnap = editing?.preSnap || null;
        done = true;
        editing = null;
        commitMutation((s) => { s.rows[row] = emptyRow(s.rows[row].meal); }, { preSnap });
        document.getElementById("grid-scroll").focus();
      }
    };
  }

  inp.onkeydown = (e) => {
    e.stopPropagation();
    if (key === "amount" && e.key.toLowerCase() === "p" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      finish(false, false);
      if (state.rows[row]?.kind === "food") actions.openPortions?.(row);
      return;
    }
    if (key === "amount" && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (!/[0-9.,]/.test(e.key) || (inp.value.length >= 5 && inp.selectionStart === inp.selectionEnd)) {
        e.preventDefault();
        return;
      }
    }
    if (e.key === "Enter") {
      e.preventDefault();
      finish(true, true, key === "amount");
    } else if (e.key === "Tab") {
      e.preventDefault();
      finish(true, false, false);
      document.getElementById("rec-group")?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      finish(false, false, false);
    }
  };
  inp.onblur = () => finish(true, false, false);
}

function commitActiveEdit(openLookup) {
  const inp = document.querySelector(".cell-editor");
  if (!inp) { editing = null; return; }
  if (!openLookup) inp.blur();
}

function ensureActiveCellVisible() {
  const box = document.getElementById("grid-scroll");
  const cell = document.querySelector("#grid-body td.cell-active");
  if (!box || !cell) return;
  const cols = getColumns();
  const fixedKeys = state.displayMode === "NC"
    ? new Set(["idx", "code", "food", "amount"])
    : new Set(["idx"]);
  const lastFixedIdx = cols.reduce((acc, c, i) => (fixedKeys.has(c.key) ? i : acc), 0);
  const activeCol = parseInt(cell.dataset.col || "0", 10);
  const frozenW = activeCol > lastFixedIdx
    ? cols.slice(0, lastFixedIdx + 1).reduce((s, c) => s + c.width, 0) + 2
    : 46;

  const br = box.getBoundingClientRect();
  const cr = cell.getBoundingClientRect();
  if (cr.top < br.top + 26) box.scrollTop -= br.top + 26 - cr.top;
  else if (cr.bottom > br.bottom - 12) box.scrollTop += cr.bottom - (br.bottom - 12);
  if (cr.left < br.left + frozenW) box.scrollLeft -= br.left + frozenW - cr.left;
  else if (cr.right > br.right - 12) box.scrollLeft += cr.right - (br.right - 12);
}

export function handleGridKeydown(e) {
  if (!state.loaded || editing) return false;
  const cols = getColumns();
  const curCol = cols[state.activeCell.col];
  const maxRow = state.rows.length - 1;

  if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    const anchorRow = state.selectionRange ? state.selectionRange.startRow : state.activeCell.row;
    const anchorCol = state.selectionRange ? state.selectionRange.startCol : state.activeCell.col;
    const foodCol = cols.findIndex((c) => c.key === "food");
    const minNavCol = foodCol >= 1 ? foodCol : 1;
    if (e.key === "ArrowDown") {
      if (state.activeCell.row === maxRow) state.rows.push(emptyRow(state.rows[maxRow]?.meal || "BREAKFAST"));
      state.activeCell.row = Math.min(state.rows.length - 1, state.activeCell.row + 1);
    } else if (e.key === "ArrowUp") {
      state.activeCell.row = Math.max(0, state.activeCell.row - 1);
    } else if (e.key === "ArrowRight") {
      state.activeCell.col = Math.min(cols.length - 1, state.activeCell.col + 1);
    } else if (e.key === "ArrowLeft") {
      state.activeCell.col = Math.max(minNavCol, state.activeCell.col - 1);
    }
    if (e.shiftKey) {
      state.selectionRange = {
        startRow: anchorRow,
        startCol: anchorCol,
        endRow: state.activeCell.row,
        endCol: state.activeCell.col,
      };
    } else {
      state.selectionRange = null;
    }
    renderGrid();
    actions.notifySelectionChanged?.();
    return true;
  }

  if (e.key === "Tab") {
    e.preventDefault();
    document.getElementById("rec-group")?.focus();
    return true;
  }

  if (e.key === "Insert") {
    e.preventDefault();
    insertLineAtActiveRow();
    return true;
  }

  const isPlainDelete = e.key === "Delete" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
  const isModDelete = (e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "Delete" || e.key === "Backspace");
  if (isPlainDelete || isModDelete) {
    if (e.target?.closest?.("input, textarea, select, [contenteditable='true']")) return false;
    e.preventDefault();
    deleteSelectedContents();
    document.getElementById("grid-scroll")?.focus?.({ preventScroll: true });
    return true;
  }

  if (e.key === "Backspace" && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    const row = state.activeCell.row;
    const rowObj = state.rows[row];
    if (rowObj?.kind === "autosum") {
      commitMutation((s) => { s.rows[row] = emptyRow(s.rows[row]?.meal || "BREAKFAST"); });
      return true;
    }
    if (curCol?.key === "amount") {
      if (rowObj?.kind !== "food") return true;
      const s = formatAmountDisplay(rowObj).slice(0, -1);
      startEdit(row, "amount", s, false);
    } else {
      const next = (rowObj?.name || "").slice(0, -1);
      if (!next) {
        commitMutation((s) => { s.rows[row] = emptyRow(s.rows[row]?.meal || "BREAKFAST"); });
      } else {
        startEdit(row, "food", next, false);
      }
    }
    return true;
  }

  if (e.key === "F2" || e.key === "Enter") {
    e.preventDefault();
    const rowObj = state.rows[state.activeCell.row];
    if (rowObj?.kind === "autosum") return true;
    if (curCol?.key === "amount") {
      if (rowObj?.kind === "food") {
        if (e.key === "Enter" && !rowObj.grams && !rowObj.gramsText) {
          actions.openPortions?.(state.activeCell.row);
        } else {
          startEdit(state.activeCell.row, "amount", null, true);
        }
      }
    } else if (e.key === "Enter" && curCol?.key === "food" && rowObj?.name?.trim()) {
      const q = rowObj.name.trim();
      const isH = state.headings.some((h) => h.toLowerCase() === q.toLowerCase());
      if (isH) {
        const matched = state.headings.find((h) => h.toLowerCase() === q.toLowerCase()) || q.toUpperCase();
        commitMutation((s) => { s.rows[state.activeCell.row] = { kind: "heading", code: "", name: matched, grams: 0, portion: "", gramsText: null, meal: matched }; });
      } else {
        actions.lookupFoodOnEnter?.(q, state.activeCell.row);
      }
    } else {
      startEdit(state.activeCell.row, "food", null, true);
    }
    return true;
  }

  if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
    e.preventDefault();
    const rowObj = state.rows[state.activeCell.row];
    if (rowObj?.kind === "autosum") return true;
    if (curCol?.key === "amount") {
      if (rowObj?.kind !== "food") return true;
      if (e.key.toLowerCase() === "p") {
        actions.openPortions?.(state.activeCell.row);
        return true;
      }
      if (!/[0-9.,]/.test(e.key)) return true;
      startEdit(state.activeCell.row, "amount", e.key, false);
    } else {
      const foodCol = cols.findIndex((c) => c.key === "food");
      if (foodCol >= 0) state.activeCell.col = foodCol;
      const curName = rowObj?.name || "";
      startEdit(state.activeCell.row, "food", curName + e.key, false);
    }
    return true;
  }

  return false;
}

function openGridContextMenu(ri, clientX, clientY) {
  if (!state.loaded) return;
  actions.closeMenus?.();
  const cm = document.getElementById("context-menu");
  const sub = document.getElementById("context-submenu");
  cm.innerHTML = "";
  sub.innerHTML = "";
  sub.classList.add("hidden");

  const row = state.rows[ri];
  const isFood = row?.kind === "food";
  const isAutoSum = row?.kind === "autosum";
  const isRecipe = isFood && row.code.startsWith("_");
  const groups = state.groups?.length ? state.groups : FOOD_GROUPS;

  const items = [
    { label: "Portion sizes", disabled: !isFood, fn: () => actions.openPortions?.(ri) },
    ...(isRecipe ? [{ label: "Recipe composition", fn: () => actions.openRecipeComposition?.(row.code) }] : []),
    { label: "Picture for food/recipe", disabled: !isFood, fn: () => actions.openFoodPicture?.(row.code, row.name) },
    ...groups.map(([pfx, nm]) => ({
      label: `(${pfx}) ${nm}`,
      disabled: isAutoSum,
      fn: () => actions.openFoodSelect?.({ groupPrefix: pfx, targetRow: ri }),
    })),
  ];

  for (const it of items) {
    const b = document.createElement("button");
    b.className = "popup-item";
    b.disabled = Boolean(it.disabled);
    b.textContent = it.label;
    b.onclick = () => {
      actions.closeMenus?.();
      it.fn?.();
    };
    cm.appendChild(b);
  }

  cm.classList.remove("hidden");
  const cwMenu = cm.offsetWidth;
  const chMenu = cm.offsetHeight;
  cm.style.left = `${Math.max(4, Math.min(clientX, window.innerWidth - cwMenu - 4))}px`;
  cm.style.top = `${Math.max(4, Math.min(clientY, window.innerHeight - chMenu - 4))}px`;
}

export function initGridInteractions() {
  const tbody = document.getElementById("grid-body");
  tbody.addEventListener("mousemove", (e) => {
    if (!dragMode || !state.selectionRange) return;
    const td = e.target.closest("td[data-row]");
    if (!td) return;
    const ri = parseInt(td.dataset.row, 10);
    const ci = parseInt(td.dataset.col, 10);
    const endCol = dragMode === "row" ? dragMaxCol : Math.max(1, ci);
    if (state.selectionRange.endRow !== ri || state.selectionRange.endCol !== endCol) {
      state.selectionRange.endRow = ri;
      state.selectionRange.endCol = endCol;
      syncSelectionClasses();
    }
  });
  window.addEventListener("mouseup", () => { dragMode = null; });

  const scrollEl = document.getElementById("grid-scroll");
  scrollEl.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (!state.loaded) return;

    const td = e.target.closest("td[data-row]");
    if (td) {
      const ri = parseInt(td.dataset.row, 10);
      const ci = Math.max(1, parseInt(td.dataset.col, 10));
      const { r0, r1, c0, c1 } = getNormalizedRange();
      const insideRange = state.selectionRange && ri >= r0 && ri <= r1 && ci >= c0 && ci <= c1;
      if (!insideRange) {
        state.activeCell = { row: ri, col: ci };
        state.selectionRange = null;
        syncSelectionClasses();
        actions.notifySelectionChanged?.();
      }
    }
    openGridContextMenu(state.activeCell.row, e.clientX, e.clientY);
  });
}
