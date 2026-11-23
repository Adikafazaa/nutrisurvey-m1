import {
  state,
  commitMutation,
  savePrefs,
  getNormalizedRange,
  setTsvBuilder,
  insertLineAtActiveRow,
  deleteSelectedContents,
  cutSelectedRows,
  copySelectedRows,
  pasteAtActiveRow,
  emptyRow,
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
  if (state.showPortionCol) cols.push({ key: "portion", label: "Portion", width: cw("portion", 120), num: false });
  cols.push({
    key: "energy",
    label: state.kcal ? "Energy (kcal)" : "Energy (kJ)",
    width: cw("energy", 96),
    num: true,
  });

  for (let i = 0; i < state.displayIndices.length; i++) {
    const ni = state.displayIndices[i];
    if (ni === 0) continue;
    const m = state.meta[ni];
    if (!m) continue;
    const key = `nut_${ni}`;
    cols.push({
      key,
      nutPos: i,
      label: m.unit ? `${m.short_name} (${m.unit})` : m.short_name,
      width: cw(key, 96),
      num: true,
      decimals: m.decimals ?? 1,
    });
  }
  return cols;
}

function getCellText(r, ri, rv, c) {
  if (c.key === "idx") return String(ri + 1);
  if (c.key === "code") return r.code;
  if (c.key === "food") return r.name;
  if (c.key === "amount") return r.kind === "food" ? formatNum(r.grams, 1) : "";
  if (c.key === "portion") {
    return r.kind === "food" && ri === state.activeCell.row && state.workspaceResult?.selectedFood?.portions?.[0]
      ? state.workspaceResult.selectedFood.portions[0].label
      : "";
  }
  if (c.key === "energy") return rv?.energy != null ? formatNum(rv.energy, 1) : "";
  if (c.nutPos != null) {
    const v = rv?.nutrients?.[c.nutPos];
    return v != null ? formatNum(v, 1) : "";
  }
  return "";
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

export function renderGrid() {
  const colgroup = document.getElementById("grid-colgroup");
  const thead = document.getElementById("grid-head");
  const tbody = document.getElementById("grid-body");
  const cols = getColumns();
  dragMaxCol = cols.length - 1;

  if (state.activeCell.row >= state.rows.length) state.activeCell.row = state.rows.length - 1;
  if (state.activeCell.col >= cols.length) state.activeCell.col = cols.length - 1;
  if (state.activeCell.col < 1) state.activeCell.col = cols.findIndex((c) => c.key === "food");

  colgroup.innerHTML = "";
  thead.innerHTML = "";
  const htr = document.createElement("tr");

  const fixedKeys = state.displayMode === "NC"
    ? new Set(["idx", "code", "food", "amount"])
    : new Set(["idx"]);
  const lastFixedIdx = cols.reduce((acc, c, i) => (fixedKeys.has(c.key) ? i : acc), 0);

  const liveWidths = cols.map((c) => c.width);
  const updateStickyPositions = () => {
    let left = 0;
    for (let ci = 0; ci <= lastFixedIdx; ci++) {
      const px = `${left}px`;
      document.querySelectorAll(`#grid-head th[data-col="${ci}"], #grid-body td[data-col="${ci}"]`)
        .forEach((el) => { el.style.left = px; });
      left += liveWidths[ci];
    }
  };

  cols.forEach((c, ci) => {
    const colEl = document.createElement("col");
    colEl.style.width = `${c.width}px`;
    colgroup.appendChild(colEl);

    const th = document.createElement("th");
    th.dataset.col = String(ci);
    th.textContent = c.label;
    if (c.key === "idx") th.classList.add("col-idx");
    if (ci <= lastFixedIdx) th.classList.add("col-fixed");
    if (ci === lastFixedIdx) th.classList.add("col-fixed-last");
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
          if (ci < lastFixedIdx) updateStickyPositions();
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
  thead.appendChild(htr);

  const vals = state.workspaceResult?.gridValues || [];
  tbody.innerHTML = "";
  state.rows.forEach((r, ri) => {
    const tr = document.createElement("tr");
    if (r.kind === "heading") tr.classList.add("row-heading");

    const rv = vals[ri];
    cols.forEach((c, ci) => {
      const td = document.createElement("td");
      td.dataset.row = String(ri);
      td.dataset.col = String(ci);
      if (c.key === "idx") td.classList.add("col-idx");
      if (ci <= lastFixedIdx) td.classList.add("col-fixed");
      if (ci === lastFixedIdx) td.classList.add("col-fixed-last");
      if (c.num) td.classList.add("num");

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
        const text = getCellText(r, ri, rv, c);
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

      td.ondblclick = () => {
        if (c.key === "food" || c.key === "amount") startEdit(ri, c.key, null, true);
        else if (c.key === "portion" && r.kind === "food") actions.openPortions?.(ri);
      };

      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });

  updateStickyPositions();
  syncSelectionClasses();
  if (!editing) ensureActiveCellVisible();
}

export function syncSelectionClasses() {
  const { r0, r1, c0, c1 } = getNormalizedRange();
  const hasMulti = Boolean(state.selectionRange && (r0 !== r1 || c0 !== c1));

  document.querySelectorAll("#grid-head th[data-col]").forEach((th) => {
    const ci = parseInt(th.dataset.col, 10);
    const active = ci >= 1 && (hasMulti ? ci >= c0 && ci <= c1 : ci === state.activeCell.col);
    th.classList.toggle("hdr-active", active);
  });

  document.querySelectorAll("#grid-body td[data-row]").forEach((td) => {
    const ri = parseInt(td.dataset.row, 10);
    const ci = parseInt(td.dataset.col, 10);
    if (ci === 0) {
      td.classList.toggle("hdr-active", ri >= r0 && ri <= r1);
      return;
    }
    const isActive = ri === state.activeCell.row && ci === state.activeCell.col;
    const isInRange = state.selectionRange != null && ri >= r0 && ri <= r1 && ci >= c0 && ci <= c1;
    td.classList.toggle("cell-active", isActive);
    td.classList.toggle("cell-selected", isInRange && !isActive);
  });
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
      state.selectionRange = null;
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
    const nextKey = curCol?.key === "food" ? "amount" : "food";
    const ci = cols.findIndex((c) => c.key === nextKey);
    if (ci >= 0) state.activeCell.col = ci;
    state.selectionRange = null;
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
    const amtIdx = cols.findIndex((c) => c.key === "amount");
    deleteSelectedContents(amtIdx);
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
    actions.closeMenus?.();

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

    const cm = document.getElementById("context-menu");
    const sub = document.getElementById("context-submenu");
    cm.innerHTML = "";
    sub.innerHTML = "";
    sub.classList.add("hidden");

    const row = state.rows[state.activeCell.row];
    const items = [
      { label: "Portions...", disabled: row?.kind !== "food", fn: () => actions.openPortions?.(state.activeCell.row) },
      { sep: true },
      { label: "Insert line", sc: "Ins", fn: insertLineAtActiveRow },
      { label: "Cut", sc: "Ctrl+X", fn: cutSelectedRows },
      { label: "Copy", sc: "Ctrl+C", fn: copySelectedRows },
      { label: "Paste", sc: "Ctrl+V", disabled: !state.clipboardRows.length, fn: pasteAtActiveRow },
      { label: "Delete contents", sc: "Del", fn: () => deleteSelectedContents(getColumns().findIndex((c) => c.key === "amount")) },
      { sep: true },
      { label: "Add food from group", submenu: true },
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
      const gb = document.createElement("button");
      gb.className = "popup-item";
      gb.innerHTML = `<span>(${pfx}) ${nm}</span>`;
      gb.onclick = () => {
        actions.closeMenus?.();
        actions.openFoodSelect?.({ groupPrefix: pfx, targetRow: state.activeCell.row });
      };
      sub.appendChild(gb);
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
      b.innerHTML = it.submenu
        ? `<span>${it.label}</span><span class="sc">▸</span>`
        : `<span>${it.label}</span>${it.sc ? `<span class="sc">${it.sc}</span>` : ""}`;
      if (it.submenu) {
        b.onmouseenter = () => {
          b.classList.add("submenu-active");
          const mr = cm.getBoundingClientRect();
          const br = b.getBoundingClientRect();
          sub.classList.remove("hidden");
          const sw = sub.offsetWidth;
          const sh = sub.offsetHeight;
          const left = mr.right + sw + 4 <= window.innerWidth ? mr.right - 2 : Math.max(4, mr.left - sw + 2);
          const top = Math.max(4, Math.min(br.top, window.innerHeight - sh - 4));
          sub.style.left = `${left}px`;
          sub.style.top = `${top}px`;
        };
      } else {
        b.onmouseenter = () => {
          sub.classList.add("hidden");
          cm.querySelectorAll(".submenu-active").forEach((x) => x.classList.remove("submenu-active"));
        };
        b.onclick = () => {
          actions.closeMenus?.();
          it.fn();
        };
      }
      cm.appendChild(b);
    }

    cm.classList.remove("hidden");
    const cwMenu = cm.offsetWidth;
    const chMenu = cm.offsetHeight;
    cm.style.left = `${Math.max(4, Math.min(e.clientX, window.innerWidth - cwMenu - 4))}px`;
    cm.style.top = `${Math.max(4, Math.min(e.clientY, window.innerHeight - chMenu - 4))}px`;
  });
}
