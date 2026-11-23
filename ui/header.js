import { ICONS } from "./icons.js";
import {
  state,
  undo,
  redo,
  cutSelectedRows,
  copySelectedRows,
  pasteAtActiveRow,
  insertLineAtActiveRow,
  deleteSelectedContents,
  deleteEmptyLines,
  commitMutation,
} from "./state.js";

let handlers = {};
let activeMenuKey = null;

export function setHeaderHandlers(h) { handlers = h; }

export function initHeaderUI() {
  buildMenuBar();
  buildToolbar();
  buildDisplayOptions();
  wireControlBar();
}

function buildMenuBar() {
  const nav = document.getElementById("menubar-items");
  nav.innerHTML = "";
  const menus = [
    { key: "file", label: "File" },
    { key: "edit", label: "Edit" },
    { key: "calc", label: "Calculations" },
    { key: "food", label: "Food" },
    { key: "extras", label: "Extras" },
    { key: "help", label: "Help" },
  ];
  for (const m of menus) {
    const btn = document.createElement("button");
    btn.className = "menu-trigger";
    btn.textContent = m.label;
    btn.onmousedown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (activeMenuKey === m.key) closeMenus();
      else openDropdownMenu(m.key, btn);
    };
    btn.onmouseenter = () => {
      if (activeMenuKey !== null && activeMenuKey !== m.key) {
        openDropdownMenu(m.key, btn);
      }
    };
    nav.appendChild(btn);
  }
}

function getMenuItems(key) {
  const dis = !state.loaded;
  const noFood = dis || state.rows[state.activeCell.row]?.kind !== "food";
  if (key === "file") {
    const recents = state.recentFiles.map((p, i) => ({
      label: `${i + 1} ${p.split(/[\\/]/).pop()}`,
      title: p,
      fn: () => handlers.openRecent?.(p),
    }));
    return [
      { label: "New", sc: "Ctrl+N", disabled: dis, fn: () => handlers.newPlan?.() },
      { label: "Open...", sc: "Ctrl+O", disabled: dis, fn: () => handlers.openPlan?.() },
      { label: "Save", sc: "Ctrl+S", disabled: dis, fn: () => handlers.savePlan?.(false) },
      { label: "Save as...", disabled: dis, fn: () => handlers.savePlan?.(true) },
      { label: "Export CSV...", disabled: dis, fn: () => handlers.exportCsv?.() },
      { sep: true },
      { label: "Select Data Folder...", fn: () => handlers.selectFolder?.() },
      ...(recents.length ? [{ sep: true }, ...recents] : []),
      { sep: true },
      { label: "Exit", sc: "Alt+F4", fn: () => window.close() },
    ];
  }
  if (key === "edit") {
    return [
      { label: "Undo", sc: "Ctrl+Z", disabled: !state.history.past.length, fn: undo },
      { label: "Redo", sc: "Ctrl+Y", disabled: !state.history.future.length, fn: redo },
      { sep: true },
      { label: "Cut", sc: "Ctrl+X", disabled: dis, fn: cutSelectedRows },
      { label: "Copy", sc: "Ctrl+C", disabled: dis, fn: copySelectedRows },
      { label: "Paste", sc: "Ctrl+V", disabled: dis || !state.clipboardRows.length, fn: pasteAtActiveRow },
      { label: "Delete contents", sc: "Del", disabled: dis, fn: deleteSelectedContents },
      { label: "Insert line", sc: "Ins", disabled: dis, fn: insertLineAtActiveRow },
      { label: "Delete empty lines", disabled: dis, fn: deleteEmptyLines },
      { sep: true },
      { label: "Headings...", sc: "Ctrl+U", disabled: dis, fn: () => handlers.openHeadings?.(state.activeCell.row) },
      { label: "Information for the food record", disabled: dis, fn: () => handlers.openRecordInfo?.() },
    ];
  }
  if (key === "calc") {
    return [
      { label: "Energy requirement...", sc: "Ctrl+E", disabled: dis, fn: () => handlers.openEnergy?.() },
      { label: "Printout of the current food record", sc: "Ctrl+P", disabled: dis, fn: () => handlers.openPrintout?.(false) },
      { label: "Analysis of several food records...", disabled: true },
      { label: "Diagram", sc: "Ctrl+G", disabled: dis, fn: () => handlers.openChart?.() },
      { label: "Foods for deficit supply", sc: "Ctrl+D", disabled: dis, fn: () => handlers.openDeficit?.() },
      { label: "Food group distribution", disabled: dis, fn: () => handlers.openFoodGroups?.() },
      { label: "Sorting the food record for nutrient content", disabled: dis, fn: () => handlers.openSort?.() },
      { label: "Adjusting the energy of the current food record", disabled: dis, fn: () => handlers.openAdjustEnergy?.() },
      { label: "Shopping list...", disabled: true },
      { label: "Food Frequency", disabled: true },
      { label: "Diet history...", disabled: true },
      { label: "Linear programming of the foodplan", disabled: true },
    ];
  }
  if (key === "food") {
    return [
      { label: "Search foods for nutrients...", sc: "Ctrl+F", disabled: dis, fn: () => handlers.openFoodSearch?.() },
      { label: "Change portion sizes...", disabled: noFood, fn: () => handlers.openPortions?.(state.activeCell.row) },
      { label: "Modify food database...", disabled: true },
      { label: "Include more foods from other databases...", disabled: true },
      { label: "Save food record as recipe", disabled: true },
      { label: "Change a recipe...", disabled: true },
      { label: "Save foods in a file", disabled: true },
      { label: "Import foods from file", disabled: true },
    ];
  }
  if (key === "extras") {
    return [
      { label: "Options...", disabled: dis, fn: () => handlers.openOptions?.() },
      { label: "Choose nutrients...", sc: "F3", disabled: dis, fn: () => handlers.openChooseNutrients?.() },
      { label: "Read and change recommendations...", disabled: dis, fn: () => handlers.openRecommendations?.() },
      { label: "Modification of nutrient description...", disabled: true },
      { label: "Client database", sc: "F4", disabled: true },
      { label: "Anthropometry child", disabled: true },
    ];
  }
  return [
    { label: "Contents...", sc: "F1", fn: () => handlers.openHelp?.("contents") },
    { label: "Info", fn: () => handlers.openHelp?.("info") },
  ];
}

function openDropdownMenu(key, triggerBtn) {
  closeMenus();
  activeMenuKey = key;
  const dd = document.getElementById("menu-dropdown");
  triggerBtn.classList.add("open");
  dd.innerHTML = "";

  for (const it of getMenuItems(key)) {
    if (it.sep) {
      const s = document.createElement("div");
      s.className = "popup-sep";
      dd.appendChild(s);
      continue;
    }
    const b = document.createElement("button");
    b.className = "popup-item";
    b.disabled = Boolean(it.disabled);
    if (it.title) b.title = it.title;
    b.innerHTML = `<span>${it.label}</span>${it.sc ? `<span class="sc">${it.sc}</span>` : ""}`;
    b.onclick = () => {
      closeMenus();
      it.fn?.();
    };
    dd.appendChild(b);
  }
  const rect = triggerBtn.getBoundingClientRect();
  dd.classList.remove("hidden");
  const left = Math.max(4, Math.min(rect.left, window.innerWidth - dd.offsetWidth - 4));
  dd.style.left = `${left}px`;
  dd.style.top = `${rect.bottom + 2}px`;
}

export function closeMenus() {
  activeMenuKey = null;
  document.getElementById("menu-dropdown")?.classList.add("hidden");
  document.getElementById("context-menu")?.classList.add("hidden");
  document.getElementById("context-submenu")?.classList.add("hidden");
  document.querySelectorAll(".menu-trigger").forEach((b) => b.classList.remove("open"));
}

function buildToolbar() {
  const tb = document.getElementById("toolbar");
  tb.innerHTML = "";
  const groups = [
    [
      { id: "tb-new", icon: "new", title: "New (Ctrl+N)", fn: () => handlers.newPlan?.() },
      { id: "tb-open", icon: "open", title: "Open .epl (Ctrl+O)", fn: () => handlers.openPlan?.() },
      { id: "tb-save", icon: "save", title: "Save .epl (Ctrl+S)", fn: () => handlers.savePlan?.(false) },
    ],
    [
      { id: "tb-undo", icon: "undo", title: "Undo (Ctrl+Z)", fn: undo },
      { id: "tb-redo", icon: "redo", title: "Redo (Ctrl+Y)", fn: redo },
    ],
    [
      { id: "tb-cut", icon: "cut", title: "Cut (Ctrl+X)", fn: cutSelectedRows },
      { id: "tb-copy", icon: "copy", title: "Copy (Ctrl+C)", fn: copySelectedRows },
      { id: "tb-paste", icon: "paste", title: "Paste (Ctrl+V)", fn: pasteAtActiveRow },
    ],
    [
      { id: "tb-ins", icon: "insertLine", title: "Insert empty line (Ins)", fn: insertLineAtActiveRow },
      { id: "tb-del", icon: "deleteLine", title: "Delete line contents (Del)", fn: deleteSelectedContents },
      { id: "tb-head", icon: "headings", title: "Headings... (Ctrl+U)", fn: () => handlers.openHeadings?.(state.activeCell.row) },
    ],
    [
      { id: "tb-energy", icon: "energy", title: "Energy requirement (Ctrl+E)", fn: () => handlers.openEnergy?.() },
      { id: "tb-print", icon: "print", title: "Printout of food record (Ctrl+P)", fn: () => handlers.openPrintout?.(false) },
      { id: "tb-chart", icon: "chart", title: "Diagram (Ctrl+G)", fn: () => handlers.openChart?.() },
    ],
    [
      { id: "tb-search", icon: "search", title: "Search foods for nutrients (Ctrl+F)", fn: () => handlers.openFoodSearch?.() },
      { id: "tb-nutr", icon: "nutrients", title: "Choose nutrients (F3)", fn: () => handlers.openChooseNutrients?.() },
    ],
    [
      { id: "tb-anthro", icon: "anthro", title: "Anthropometry (Next phase)", alwaysDisabled: true },
    ],
    [
      { id: "tb-help", icon: "help", title: "Help (F1)", fn: () => handlers.openHelp?.("contents"), allowUnloaded: true },
    ],
  ];

  groups.forEach((grp, gi) => {
    if (gi > 0) {
      const sep = document.createElement("div");
      sep.className = "tb-sep";
      tb.appendChild(sep);
    }
    for (const b of grp) {
      const btn = document.createElement("button");
      btn.id = b.id;
      btn.className = "icon-btn";
      btn.title = b.title;
      btn.innerHTML = ICONS[b.icon];
      btn.dataset.allowUnloaded = b.allowUnloaded ? "1" : "0";
      btn.dataset.alwaysDisabled = b.alwaysDisabled ? "1" : "0";
      btn.disabled = !b.allowUnloaded;
      btn.onclick = () => b.fn?.();
      tb.appendChild(btn);
    }
  });
}

function buildDisplayOptions() {
  const row = document.getElementById("display-options-btns");
  row.innerHTML = "";
  const pbtn = document.createElement("button");
  pbtn.id = "btn-print-box";
  pbtn.className = "icon-btn";
  pbtn.title = "Print this box";
  pbtn.innerHTML = ICONS.print;
  pbtn.disabled = true;
  pbtn.onclick = () => handlers.openPrintout?.(true);
  row.appendChild(pbtn);

  const modes = [
    ["TA", "Total analysis"],
    ["AN", "% of recommendation"],
    ["FA", "Food analysis (per 100 g)"],
    ["MA", "Meal analysis"],
    ["NC", "Nutrient content (Full spreadsheet view)"],
  ];
  for (const [m, tip] of modes) {
    const b = document.createElement("button");
    b.className = "disp-btn";
    b.dataset.mode = m;
    b.textContent = m;
    b.title = tip;
    b.disabled = true;
    b.onclick = () => handlers.setDisplayMode?.(m);
    row.appendChild(b);
  }
}

function wireControlBar() {
  document.getElementById("rec-group").onchange = (e) => {
    state.recGroupIndex = parseInt(e.target.value || "0", 10);
    handlers.recompute?.();
  };
  document.getElementById("rec-file-btn").onclick = () => handlers.openRecPicker?.();
  document.getElementById("btn-portion").onclick = () => handlers.openPortions?.(state.activeCell.row);
  document.getElementById("days-input").onchange = (e) => {
    const d = Math.max(1, Math.min(365, parseInt(e.target.value || "1", 10) || 1));
    commitMutation((s) => { s.days = d; });
  };
  document.getElementById("btn-days-dec").onclick = () => {
    if (state.days > 1) commitMutation((s) => { s.days -= 1; });
  };
  document.getElementById("btn-days-inc").onclick = () => {
    if (state.days < 365) commitMutation((s) => { s.days += 1; });
  };
  document.getElementById("status-text").onclick = () => handlers.selectFolder?.();
}

export function updateHeaderUI() {
  const fileLabel = state.currentFilePath
    ? ` — ${state.currentFilePath.split(/[\\/]/).pop()}${state.dirty ? "*" : ""}`
    : state.dirty
      ? " — Untitled*"
      : "";
  const fullTitle = `NutriSurvey M1${fileLabel}`;
  document.title = fullTitle;
  window.__TAURI__?.window?.getCurrentWindow?.()?.setTitle?.(fullTitle)?.catch(() => {});

  const recLabel = (state.recFile || "DGE2000").replace(/\.rcd$/i, "").toUpperCase();
  const rfb = document.getElementById("rec-file-btn");
  rfb.textContent = recLabel;
  rfb.disabled = !state.loaded;

  document.getElementById("rec-group").disabled = !state.loaded;
  document.getElementById("days-input").value = String(state.days);
  document.getElementById("days-input").disabled = !state.loaded;
  document.getElementById("btn-days-dec").disabled = !state.loaded || state.days <= 1;
  document.getElementById("btn-days-inc").disabled = !state.loaded;

  const activeFood = state.rows[state.activeCell.row]?.kind === "food";
  document.getElementById("btn-portion").disabled = !state.loaded || !activeFood;

  document.querySelectorAll("#toolbar .icon-btn").forEach((b) => {
    if (b.dataset.alwaysDisabled === "1") { b.disabled = true; return; }
    if (b.id === "tb-undo") { b.disabled = !state.loaded || !state.history.past.length; return; }
    if (b.id === "tb-redo") { b.disabled = !state.loaded || !state.history.future.length; return; }
    if (b.id === "tb-paste") { b.disabled = !state.loaded || !state.clipboardRows.length; return; }
    b.disabled = b.dataset.allowUnloaded === "1" ? false : !state.loaded;
  });

  document.getElementById("btn-print-box").disabled = !state.loaded;
  document.querySelectorAll(".disp-btn").forEach((b) => {
    b.disabled = !state.loaded;
    b.classList.toggle("active", b.dataset.mode === state.displayMode);
  });
}

export function renderAnalysisPanel() {
  const pane = document.getElementById("analysis-pane");
  if (state.displayMode === "NC") {
    pane.classList.add("hidden");
    return;
  }
  pane.classList.remove("hidden");

  const titles = {
    TA: "Total analysis:",
    AN: "% of recommendation:",
    FA: "Food analysis (per 100 g):",
    MA: `Meal analysis (${state.rows[state.activeCell.row]?.meal || ""}):`,
  };
  document.getElementById("analysis-mode-title").textContent = titles[state.displayMode] || "Total analysis:";

  const res = state.workspaceResult?.analysis;
  const macroEl = document.getElementById("macro-summary");
  const listEl = document.getElementById("analysis-list");
  if (!res) {
    macroEl.textContent = "";
    listEl.innerHTML = "";
    return;
  }

  const mp = res.macroPct;
  macroEl.textContent = `P ${mp.protein.toFixed(0)}% · F ${mp.fat.toFixed(0)}% · C ${mp.carb.toFixed(0)}% · A ${mp.alcohol.toFixed(0)}%`;

  const macroPctTag = { 2: mp.protein, 3: mp.fat, 4: mp.carb, 8: mp.alcohol };
  listEl.innerHTML = "";
  for (const r of res.rows) {
    const div = document.createElement("div");
    div.className = "analysis-item";
    if (state.displayMode === "AN") {
      const pct = r.pctOfRec != null ? Math.round(r.pctOfRec) : null;
      const w = pct != null ? Math.min(100, Math.max(0, pct)) : 0;
      const cls = pct == null ? "" : pct > 120 ? "over" : pct >= 80 ? "good" : "";
      div.innerHTML = `
        <span style="min-width:96px">${r.name}</span>
        <div class="analysis-bar-wrap"><div class="analysis-bar ${cls}" style="width:${w}%"></div></div>
        <span style="min-width:44px;text-align:right">${pct != null ? `${pct}%` : "—"}</span>`;
    } else {
      const extra = macroPctTag[r.index] != null ? ` (${macroPctTag[r.index].toFixed(0)}%)` : "";
      div.innerHTML = `<span>${r.name}${extra}</span><span>${r.amount.toFixed(1)} ${r.unit}</span>`;
    }
    listEl.appendChild(div);
  }
}
