import {
  state,
  commitMutation,
  insertLineAtActiveRow,
  deleteSelectedContents,
  cutSelectedRows,
  copySelectedRows,
  pasteAtActiveRow,
  emptyRow,
} from "./state.js";

let editing = null; // { row, key }
let actions = {};

export function setGridActions(a) { actions = a; }
export function isEditingCell() { return editing !== null; }

export function getColumns() {
  const cols = [
    { key: "idx", label: "", width: 44, fixed: true, num: false },
  ];
  if (state.showCodeCol) cols.push({ key: "code", label: "Code", width: 78, num: false });
  cols.push({ key: "food", label: "Food", width: 250, editable: true, num: false });
  cols.push({ key: "amount", label: "Amount", width: 84, editable: true, num: true });
  if (state.showPortionCol) cols.push({ key: "portion", label: "Portion", width: 120, num: false });
  cols.push({ key: "energy", label: state.kcal ? "Energy (kcal)" : "Energy (kJ)", width: 96, num: true });

  for (let i = 0; i < state.displayIndices.length; i++) {
    const ni = state.displayIndices[i];
    if (ni === 0) continue; // Energy already shown in col Energy
    const m = state.meta[ni];
    if (!m) continue;
    cols.push({
      key: `nut_${i}`,
      nutPos: i,
      label: m.unit ? `${m.short_name} (${m.unit})` : m.short_name,
      width: 96,
      num: true,
      decimals: m.decimals ?? 1,
    });
  }
  return cols;
}

export function renderGrid() {
  const thead = document.getElementById("grid-head");
  const tbody = document.getElementById("grid-body");
  const cols = getColumns();

  // Clamp activeCell safely
  if (state.activeCell.row >= state.rows.length) state.activeCell.row = state.rows.length - 1;
  if (state.activeCell.col >= cols.length) state.activeCell.col = cols.length - 1;
  if (state.activeCell.col < 1) state.activeCell.col = cols.findIndex((c) => c.key === "food");

  const activeColKey = cols[state.activeCell.col]?.key;

  thead.innerHTML = "";
  const htr = document.createElement("tr");
  cols.forEach((c, ci) => {
    const th = document.createElement("th");
    th.textContent = c.label;
    th.style.width = `${c.width}px`;
    if (c.key === "idx") th.classList.add("col-idx");
    if (c.num) th.classList.add("num");
    if (ci === state.activeCell.col) th.classList.add("hdr-active");
    th.title = c.label;
    htr.appendChild(th);
  });
  thead.appendChild(htr);

  const vals = state.workspaceResult?.gridValues || [];
  const [selA, selB] = state.rowSelection
    ? [Math.min(state.rowSelection.startRow, state.rowSelection.endRow), Math.max(state.rowSelection.startRow, state.rowSelection.endRow)]
    : [-1, -1];

  tbody.innerHTML = "";
  state.rows.forEach((r, ri) => {
    const tr = document.createElement("tr");
    if (r.kind === "heading") tr.classList.add("row-heading");
    if (ri >= selA && ri <= selB) tr.classList.add("row-selected");

    const rv = vals[ri];
    cols.forEach((c, ci) => {
      const td = document.createElement("td");
      td.style.width = `${c.width}px`;
      if (c.key === "idx") td.classList.add("col-idx");
      if (c.num) td.classList.add("num");
      if (ri === state.activeCell.row && c.key === "idx") td.classList.add("hdr-active");

      const isActive = ri === state.activeCell.row && c.key === activeColKey;
      if (isActive) td.classList.add("cell-active");

      if (editing && editing.row === ri && editing.key === c.key) {
        td.classList.add("cell-editing");
        const inp = document.createElement("input");
        inp.className = `cell-editor${c.num ? " num" : ""}`;
        inp.value = editing.draft ?? (c.key === "food" ? r.name : r.kind === "food" ? String(r.grams || "") : "");
        td.appendChild(inp);
        queueMicrotask(() => {
          inp.focus();
          if (editing?.selectAll) inp.select();
          else inp.setSelectionRange(inp.value.length, inp.value.length);
        });
        attachEditorHandlers(inp, ri, c.key);
      } else {
        let text = "";
        if (c.key === "idx") text = String(ri + 1);
        else if (c.key === "code") text = r.code;
        else if (c.key === "food") text = r.name;
        else if (c.key === "amount") text = r.kind === "food" ? formatNum(r.grams, 1) : "";
        else if (c.key === "portion") {
          text = r.kind === "food" && ri === state.activeCell.row && state.workspaceResult?.selectedFood?.portions?.[0]
            ? state.workspaceResult.selectedFood.portions[0].label
            : "";
        } else if (c.key === "energy") {
          text = rv?.energy != null ? formatNum(rv.energy, 1) : "";
        } else if (c.nutPos != null) {
          const v = rv?.nutrients?.[c.nutPos];
          text = v != null ? formatNum(v, 1) : "";
        }
        td.textContent = text;
        if (text && c.key !== "idx") td.title = text;
      }

      td.onmousedown = (e) => {
        if (e.button === 2) {
          state.activeCell = { row: ri, col: ci === 0 ? cols.findIndex((x) => x.key === "food") : ci };
          state.rowSelection = null;
          renderGrid();
          actions.notifySelectionChanged?.();
          return;
        }
        if (editing && (editing.row !== ri || editing.key !== c.key)) commitActiveEdit(false);
        if (e.shiftKey) {
          state.rowSelection = { startRow: state.activeCell.row, endRow: ri };
        } else {
          state.rowSelection = null;
        }
        state.activeCell = { row: ri, col: ci === 0 ? cols.findIndex((x) => x.key === "food") : ci };
        renderGrid();
        actions.notifySelectionChanged?.();
      };

      td.ondblclick = () => {
        if (c.key === "food" || c.key === "amount") startEdit(ri, c.key, null, true);
        else if (c.key === "portion" && r.kind === "food") actions.openPortions?.(ri);
      };

      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });

  if (!editing) ensureActiveCellVisible();
}

function formatNum(v, dec = 1) {
  if (v == null || Number.isNaN(v)) return "";
  return Number(v).toFixed(dec);
}

export function startEdit(row, key, draft = null, selectAll = false) {
  if (!state.loaded) return;
  editing = { row, key, draft, selectAll };
  renderGrid();
}

function attachEditorHandlers(inp, row, key) {
  let done = false;
  const finish = (commit, openLookup = false) => {
    if (done) return;
    done = true;
    const raw = inp.value;
    editing = null;
    if (!commit) {
      renderGrid();
      document.getElementById("grid-scroll").focus();
      return;
    }
    if (key === "food") {
      const q = raw.trim();
      const isHeadingMatch = state.headings.some((h) => h.toLowerCase() === q.toLowerCase());
      if (!q) {
        if (state.rows[row].kind !== "empty") {
          commitMutation((s) => { s.rows[row] = emptyRow(s.rows[row].meal); });
        } else {
          renderGrid();
        }
      } else if (isHeadingMatch) {
        const matched = state.headings.find((h) => h.toLowerCase() === q.toLowerCase()) || q.toUpperCase();
        commitMutation((s) => {
          s.rows[row] = { kind: "heading", code: "", name: matched, grams: 0, meal: matched };
        });
      } else if (openLookup) {
        renderGrid();
        actions.openFoodSelect?.({ initialQuery: q, targetRow: row });
        return;
      } else {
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
        commitMutation((s) => { s.rows[row].grams = num; });
      } else {
        renderGrid();
      }
    }
    document.getElementById("grid-scroll").focus();
  };

  inp.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      finish(true, true);
    } else if (e.key === "Tab") {
      e.preventDefault();
      const cols = getColumns();
      const targetKey = key === "food" ? "amount" : "food";
      finish(true, false);
      const nextCol = cols.findIndex((c) => c.key === targetKey);
      if (nextCol >= 0) state.activeCell.col = nextCol;
      renderGrid();
    } else if (e.key === "Escape") {
      e.preventDefault();
      finish(false, false);
    }
  };
  inp.onblur = () => finish(true, false);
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
  const br = box.getBoundingClientRect();
  const cr = cell.getBoundingClientRect();
  if (cr.top < br.top + 26) box.scrollTop -= br.top + 26 - cr.top;
  else if (cr.bottom > br.bottom - 12) box.scrollTop += cr.bottom - (br.bottom - 12);
  if (cr.left < br.left + 46) box.scrollLeft -= br.left + 46 - cr.left;
  else if (cr.right > br.right - 12) box.scrollLeft += cr.right - (br.right - 12);
}

export function handleGridKeydown(e) {
  if (!state.loaded || editing) return false;
  const cols = getColumns();
  const curCol = cols[state.activeCell.col];
  const maxRow = state.rows.length - 1;

  if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    const prevRow = state.activeCell.row;
    if (e.key === "ArrowDown") {
      if (state.activeCell.row === maxRow) state.rows.push(emptyRow());
      state.activeCell.row = Math.min(state.rows.length - 1, state.activeCell.row + 1);
    } else if (e.key === "ArrowUp") {
      state.activeCell.row = Math.max(0, state.activeCell.row - 1);
    } else if (e.key === "ArrowRight") {
      state.activeCell.col = Math.min(cols.length - 1, state.activeCell.col + 1);
    } else if (e.key === "ArrowLeft") {
      state.activeCell.col = Math.max(1, state.activeCell.col - 1);
    }
    if (e.shiftKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      const start = state.rowSelection ? state.rowSelection.startRow : prevRow;
      state.rowSelection = { startRow: start, endRow: state.activeCell.row };
    } else {
      state.rowSelection = null;
    }
    renderGrid();
    actions.notifySelectionChanged?.();
    return true;
  }

  if (e.key === "Tab") {
    e.preventDefault();
    const nextKey = curCol?.key === "food" ? "amount" : "food";
    const ci = cols.findIndex((c) => c.key === nextKey);
    if (ci >= 0) state.activeCell.col = ci;
    renderGrid();
    return true;
  }

  if (e.key === "Insert") {
    e.preventDefault();
    insertLineAtActiveRow();
    return true;
  }

  if (e.key === "Delete") {
    e.preventDefault();
    deleteSelectedContents();
    return true;
  }

  if (e.key === "F2" || e.key === "Enter") {
    e.preventDefault();
    if (curCol?.key === "amount" && state.rows[state.activeCell.row]?.kind === "food") {
      startEdit(state.activeCell.row, "amount", null, true);
    } else {
      const targetKey = curCol?.key === "amount" ? "amount" : "food";
      startEdit(state.activeCell.row, targetKey, null, true);
    }
    return true;
  }

  if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
    e.preventDefault();
    if (curCol?.key === "amount") {
      if (e.key.toLowerCase() === "p" && state.rows[state.activeCell.row]?.kind === "food") {
        actions.openPortions?.(state.activeCell.row);
        return true;
      }
      startEdit(state.activeCell.row, "amount", e.key, false);
    } else {
      const foodCol = cols.findIndex((c) => c.key === "food");
      if (foodCol >= 0) state.activeCell.col = foodCol;
      startEdit(state.activeCell.row, "food", e.key, false);
    }
    return true;
  }

  return false;
}

export function initGridContextMenu() {
  const scrollEl = document.getElementById("grid-scroll");
  scrollEl.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (!state.loaded) return;
    const cm = document.getElementById("context-menu");
    cm.innerHTML = "";
    const row = state.rows[state.activeCell.row];
    const items = [
      { label: "Portions...", disabled: row?.kind !== "food", fn: () => actions.openPortions?.(state.activeCell.row) },
      { sep: true },
      { label: "Insert line", sc: "Ins", fn: insertLineAtActiveRow },
      { label: "Cut", sc: "Ctrl+X", fn: cutSelectedRows },
      { label: "Copy", sc: "Ctrl+C", fn: copySelectedRows },
      { label: "Paste", sc: "Ctrl+V", disabled: !state.clipboardRows.length, fn: pasteAtActiveRow },
      { label: "Delete contents", sc: "Del", fn: deleteSelectedContents },
      { sep: true },
    ];
    const topGroups = [
      ["B", "Bread and rolls"], ["C", "Cereals"], ["D", "Cakes, pastries"], ["E", "Eggs, pasta"],
      ["F", "Fruits"], ["G", "Vegetables"], ["H", "Legumes, nuts"], ["J", "Vegetarian foods"],
      ["K", "Potatoes, roots"], ["L", "Special needs"], ["M", "Milk, dairy, cheese"],
      ["N", "Non-alcoholic drinks"], ["P", "Alcoholic drinks"], ["Q", "Oils, fats, butter"],
      ["R", "Spices, additives"], ["S", "Sweets, chocolate"], ["T", "Fish"],
      ["U", "Meat"], ["V", "Poultry, offals"], ["W", "Sausage, meat prod."],
      ["X", "Dishes vegetarian"], ["Y", "Dishes animal"], ["Z", "Additional foods"], ["_", "Recipes"],
    ];
    for (const [pfx, nm] of topGroups) {
      items.push({
        label: `(${pfx}) ${nm}`,
        fn: () => actions.openFoodSelect?.({ groupPrefix: pfx, targetRow: state.activeCell.row }),
      });
    }

    for (const it of items) {
      if (it.sep) {
        const d = document.createElement("div");
        d.className = "popup-sep";
        cm.appendChild(d);
        continue;
      }
      const b = document.createElement("button");
      b.className = "popup-item";
      b.disabled = Boolean(it.disabled);
      b.innerHTML = `<span>${it.label}</span>${it.sc ? `<span class="sc">${it.sc}</span>` : ""}`;
      b.onclick = () => {
        cm.classList.add("hidden");
        it.fn();
      };
      cm.appendChild(b);
    }

    cm.style.left = `${Math.min(e.clientX, window.innerWidth - 250)}px`;
    cm.style.top = `${Math.min(e.clientY, window.innerHeight - 360)}px`;
    cm.classList.remove("hidden");
  });
}
