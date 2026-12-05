import { ICONS } from "./icons.js";
import {
  state,
  cutSelectedRows,
  copySelectedRows,
  pasteAtActiveRow,
  insertLineAtActiveRow,
  deleteSelectedContents,
  deleteEmptyLines,
  commitMutation,
  roundHalfEven,
  formatNative,
} from "./state.js";

let handlers = {};
let activeMenuKey = null;

export function setHeaderHandlers(h) { handlers = h; }

function escHtml(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function fmtMnemonic(raw) {
  const s = String(raw ?? "");
  const amp = s.indexOf("&");
  if (amp < 0 || amp === s.length - 1) return { html: escHtml(s), key: null };
  const ch = s[amp + 1];
  const before = escHtml(s.slice(0, amp));
  const after = escHtml(s.slice(amp + 2));
  return { html: `${before}<span class="menu-mnemonic">${escHtml(ch)}</span>${after}`, key: ch.toLowerCase() };
}

export function initHeaderUI() {
  buildMenuBar();
  buildToolbar();
  buildDisplayOptions();
  wireControlBar();
  window.addEventListener("keydown", (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    if (document.getElementById("modal-root")?.childElementCount) return;
    const k = e.key.toLowerCase();
    const trigger = document.querySelector(`.menu-trigger[data-mnemonic="${k}"]`);
    if (trigger) {
      e.preventDefault();
      openDropdownMenu(trigger.dataset.key, trigger);
    }
  });
}

function buildMenuBar() {
  const nav = document.getElementById("menubar-items");
  nav.innerHTML = "";
  const menus = [
    { key: "file", label: "&File" },
    { key: "edit", label: "&Edit" },
    { key: "calc", label: "&Calculations" },
    { key: "food", label: "F&ood" },
    { key: "extras", label: "Ex&tras" },
    { key: "help", label: "&Help" },
  ];
  for (const m of menus) {
    const btn = document.createElement("button");
    const mn = fmtMnemonic(m.label);
    btn.className = "menu-trigger";
    btn.dataset.key = m.key;
    if (mn.key) btn.dataset.mnemonic = mn.key;
    btn.innerHTML = mn.html;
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
  if (key === "file") {
    const recents = state.recentFiles.slice(0, 4).map((p, i) => ({
      label: `&${i + 1} ${p}`,
      title: p,
      disabled: dis,
      fn: () => handlers.openRecent?.(p),
    }));
    return [
      { label: "&New", sc: "Ctrl+N", disabled: dis, fn: () => handlers.newPlan?.() },
      { label: "&Open...", sc: "Ctrl+O", disabled: dis, fn: () => handlers.openPlan?.() },
      { label: "&Save", sc: "Ctrl+S", disabled: dis, fn: () => handlers.savePlan?.(false) },
      { label: "S&ave as...", disabled: dis, fn: () => handlers.savePlan?.(true) },
      { sep: true },
      { label: "&Exit", sc: "Alt+F4", fn: () => handlers.exitApp?.() },
      ...(recents.length ? [{ sep: true }, ...recents] : []),
    ];
  }
  if (key === "edit") {
    return [
      { label: "&Cut", sc: "Ctrl+X", disabled: dis, fn: cutSelectedRows },
      { label: "C&opy", sc: "Ctrl+C", disabled: dis, fn: copySelectedRows },
      { label: "&Paste", sc: "Ctrl+V", disabled: dis || !state.clipboardRows.length, fn: pasteAtActiveRow },
      { label: "&Delete contents", sc: "Ctrl+Del", disabled: dis, fn: () => deleteSelectedContents() },
      { label: "Insert &line", sc: "Ins", disabled: dis, fn: insertLineAtActiveRow },
      { label: "Delete &empty lines", disabled: dis, fn: deleteEmptyLines },
      { sep: true },
      { label: "&Headings...", sc: "Ctrl+U", disabled: dis, fn: () => handlers.openHeadings?.(state.activeCell.row) },
      { label: "I&nformation for the food record", disabled: dis, fn: () => handlers.openRecordInfo?.() },
    ];
  }
  if (key === "calc") {
    return [
      { label: "&Energy requirement...", sc: "Ctrl+E", disabled: dis, fn: () => handlers.openEnergy?.() },
      { label: "&Printout of the current food record", sc: "Ctrl+P", disabled: dis, fn: () => handlers.openPrintout?.(false) },
      { label: "Analysis of &several food records...", disabled: dis || !handlers.openMultiAnalysis, fn: () => handlers.openMultiAnalysis?.() },
      { label: "Di&agram", sc: "Ctrl+G", disabled: dis, fn: () => handlers.openChart?.() },
      { label: "Foods for &deficit supply", sc: "Ctrl+D", disabled: dis, fn: () => handlers.openDeficit?.() },
      { label: "F&ood group distribution", disabled: dis, fn: () => handlers.openFoodGroups?.() },
      { label: "Sorting the food record for nutrient content", disabled: dis, fn: () => handlers.openSort?.() },
      { label: "Ad&justing the energy of the current food record", disabled: dis, fn: () => handlers.openAdjustEnergy?.() },
      { label: "Sho&pping list...", disabled: dis || !handlers.openShoppingList, fn: () => handlers.openShoppingList?.() },
      {
        label: "F&ood Frequency",
        disabled: dis || (!handlers.openFfqStructure && !handlers.openFfqPrint && !handlers.openFfqEnter),
        submenu: [
          { label: "&Change structure", disabled: dis || !handlers.openFfqStructure, fn: () => handlers.openFfqStructure?.() },
          { label: "&Print", disabled: dis || !handlers.openFfqPrint, fn: () => handlers.openFfqPrint?.() },
          { label: "&Enter data", disabled: dis || !handlers.openFfqEnter, fn: () => handlers.openFfqEnter?.() },
        ],
      },
      { label: "Diet &history...", disabled: dis || !handlers.openDietHistory, fn: () => handlers.openDietHistory?.() },
    ];
  }
  if (key === "food") {
    return [
      { label: "&Search foods for nutrients...", sc: "Ctrl+F", disabled: dis, fn: () => handlers.openFoodSearch?.() },
      { label: "&Modify food database...", disabled: dis || !handlers.openModifyFoodDb, fn: () => handlers.openModifyFoodDb?.() },
      { label: "&Include more foods from other databases...", disabled: dis || !handlers.openIncludeFoods, fn: () => handlers.openIncludeFoods?.() },
      { label: "Change &portion sizes...", disabled: dis || !handlers.openEditPortions, fn: () => handlers.openEditPortions?.() },
      { label: "Sa&ve food record as recipe", disabled: dis || !handlers.saveRecordAsRecipe, fn: () => handlers.saveRecordAsRecipe?.() },
      { label: "Change a &recipe...", disabled: dis || !handlers.openRecipes, fn: () => handlers.openRecipes?.() },
      { label: "Save &foods in a file", disabled: dis || !handlers.exportFoodsFile, fn: () => handlers.exportFoodsFile?.() },
      { label: "Import foods from file", disabled: dis || !handlers.importFoodsFile, fn: () => handlers.importFoodsFile?.() },
    ];
  }
  if (key === "extras") {
    return [
      { label: "&Options...", disabled: dis, fn: () => handlers.openOptions?.() },
      { label: "&Choose nutrients...", sc: "F3", disabled: dis, fn: () => handlers.openChooseNutrients?.() },
      { label: "&Read and change recommendations...", disabled: dis, fn: () => handlers.openRecommendations?.() },
      { label: "Modification of nutrient description, headings and groups for energy values", disabled: dis || !handlers.openDescriptions, fn: () => handlers.openDescriptions?.() },
      { label: "Import of data from a previous version of NutriSurvey", disabled: dis || !handlers.openImportPrevious, fn: () => handlers.openImportPrevious?.() },
      { sep: true },
      { label: "Individual anthropometric assessment", disabled: dis || !handlers.openAnthro, fn: () => handlers.openAnthro?.() },
    ];
  }
  return [
    { label: "&Contents...", sc: "F1", fn: () => handlers.openHelp?.("contents") },
    { sep: true },
    { label: "&Info", fn: () => handlers.openHelp?.("info") },
  ];
}

function renderPopupItem(it, onClose) {
  if (it.sep) {
    const s = document.createElement("div");
    s.className = "popup-sep";
    return s;
  }
  const b = document.createElement("button");
  const mn = fmtMnemonic(it.label);
  b.className = "popup-item";
  b.disabled = Boolean(it.disabled);
  if (it.title) b.title = it.title;
  const rightTag = it.submenu ? `<span class="sc">▸</span>` : it.sc ? `<span class="sc">${escHtml(it.sc)}</span>` : "";
  b.innerHTML = `<span>${mn.html}</span>${rightTag}`;
  if (!it.submenu) {
    b.onclick = () => {
      onClose();
      it.fn?.();
    };
  }
  return b;
}

function openDropdownMenu(key, triggerBtn) {
  closeMenus();
  activeMenuKey = key;
  const dd = document.getElementById("menu-dropdown");
  const sub = document.getElementById("context-submenu");
  triggerBtn.classList.add("open");
  dd.innerHTML = "";
  sub.innerHTML = "";
  sub.classList.add("hidden");

  for (const it of getMenuItems(key)) {
    const el = renderPopupItem(it, closeMenus);
    if (it.submenu && !it.disabled) {
      el.onmouseenter = () => {
        el.classList.add("submenu-active");
        sub.innerHTML = "";
        for (const sit of it.submenu) sub.appendChild(renderPopupItem(sit, closeMenus));
        const mr = dd.getBoundingClientRect();
        const br = el.getBoundingClientRect();
        sub.classList.remove("hidden");
        const left = mr.right + sub.offsetWidth + 4 <= window.innerWidth ? mr.right - 2 : Math.max(4, mr.left - sub.offsetWidth + 2);
        sub.style.left = `${left}px`;
        sub.style.top = `${Math.max(4, Math.min(br.top, window.innerHeight - sub.offsetHeight - 4))}px`;
      };
    } else if (!it.sep) {
      el.onmouseenter = () => {
        sub.classList.add("hidden");
        dd.querySelectorAll(".submenu-active").forEach((x) => x.classList.remove("submenu-active"));
      };
    }
    dd.appendChild(el);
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
  // Exact 7 groups and inter-group pixel gaps matching TMain.Panel1 (Spec 1.2)
  const groups = [
    {
      gapBefore: 0,
      items: [
        { id: "tb-new", icon: "new", title: "New food record", fn: () => handlers.newPlan?.() },
        { id: "tb-open", icon: "open", title: "Open food record", fn: () => handlers.openPlan?.() },
        { id: "tb-save", icon: "save", title: "Save food record", fn: () => handlers.savePlan?.(false) },
      ],
    },
    {
      gapBefore: 6,
      items: [
        { id: "tb-cut", icon: "cut", title: "Cut lines", fn: cutSelectedRows },
        { id: "tb-copy", icon: "copy", title: "Copy lines", fn: copySelectedRows },
        { id: "tb-paste", icon: "paste", title: "Insert lines", fn: pasteAtActiveRow },
      ],
    },
    {
      gapBefore: 8,
      items: [
        { id: "tb-ins", icon: "insertLine", title: "Insert empty line", fn: insertLineAtActiveRow },
        { id: "tb-del", icon: "deleteLine", title: "Delete content of line", fn: () => deleteSelectedContents() },
        { id: "tb-head", icon: "headings", title: "Headings", fn: () => handlers.openHeadings?.(state.activeCell.row) },
      ],
    },
    {
      gapBefore: 10,
      items: [
        { id: "tb-energy", icon: "energy", title: "Calculation of energy requirement", fn: () => handlers.openEnergy?.() },
        { id: "tb-print", icon: "print", title: "Report", fn: () => handlers.openPrintout?.(false) },
        { id: "tb-chart", icon: "chart", title: "Chart", fn: () => handlers.openChart?.() },
      ],
    },
    {
      gapBefore: 10,
      items: [
        { id: "tb-search", icon: "search", title: "Food Search", fn: () => handlers.openFoodSearch?.() },
        { id: "tb-nutr", icon: "nutrients", title: "Nutrient selection", fn: () => handlers.openChooseNutrients?.() },
      ],
    },
    {
      gapBefore: 11,
      items: [
        { id: "tb-anthro", icon: "anthro", title: "Anthropometry child", requiresHandler: "openAnthro", fn: () => handlers.openAnthro?.() },
      ],
    },
    {
      gapBefore: 31, // Native hidden SpeedButton2 slot gap (425..455 px) before Help
      items: [
        { id: "tb-help", icon: "help", title: "Help", fn: () => handlers.openHelp?.("contents"), allowUnloaded: true },
      ],
    },
  ];

  groups.forEach((grp) => {
    if (grp.gapBefore > 0) {
      const gap = document.createElement("div");
      gap.style.width = `${grp.gapBefore}px`;
      gap.style.flexShrink = "0";
      tb.appendChild(gap);
    }
    for (const b of grp.items) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = b.id;
      btn.className = "icon-btn";
      btn.tabIndex = -1;
      btn.title = b.title;
      btn.innerHTML = ICONS[b.icon];
      btn.dataset.allowUnloaded = b.allowUnloaded ? "1" : "0";
      if (b.requiresHandler) btn.dataset.requiresHandler = b.requiresHandler;
      btn.disabled = !b.allowUnloaded;
      btn.onclick = () => {
        const res = b.fn?.();
        const restoreFocus = () => {
          if (!document.getElementById("modal-root")?.childElementCount) {
            document.getElementById("grid-scroll")?.focus({ preventScroll: true });
          }
        };
        restoreFocus();
        if (res && typeof res.then === "function") res.then(restoreFocus, restoreFocus);
      };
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
  pbtn.title = "Print";
  pbtn.innerHTML = ICONS.print;
  pbtn.disabled = true;
  pbtn.onclick = () => handlers.openPrintout?.(true);
  row.appendChild(pbtn);

  const modes = [
    ["TA", "Total analysis", "TA"],
    ["AN", "% of recommendation", "A%"],
    ["FA", "Food analysis", "FA"],
    ["MA", "Meal analysis", "MA"],
    ["NC", "Display of nutrient content", "NC"],
  ];
  for (const [m, tip, lbl] of modes) {
    const b = document.createElement("button");
    b.className = "disp-btn";
    b.dataset.mode = m;
    b.textContent = lbl;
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
  document.getElementById("btn-portion").onclick = () => {
    if (state.rows[state.activeCell.row]?.kind === "food") handlers.openPortions?.(state.activeCell.row);
  };
  document.getElementById("days-input").onchange = (e) => {
    const d = Math.max(1, Math.min(32767, parseInt(e.target.value || "1", 10) || 1));
    commitMutation((s) => { s.days = d; });
  };
  document.getElementById("btn-days-dec").onclick = () => {
    if (state.days > 1) commitMutation((s) => { s.days -= 1; });
  };
  document.getElementById("btn-days-inc").onclick = () => {
    if (state.days < 32767) commitMutation((s) => { s.days += 1; });
  };
  document.getElementById("status-text").onclick = () => handlers.selectFolder?.();
}

export function updateHeaderUI() {
  const fullTitle = state.currentFilePath ? `NutriSurvey - ${state.currentFilePath}` : "NutriSurvey";
  document.title = fullTitle;
  window.__TAURI__?.window?.getCurrentWindow?.()?.setTitle?.(fullTitle)?.catch(() => {});

  const recLabel = (state.recFile || "DGE2000").replace(/\.rcd$/i, "").toUpperCase();
  const rfl = document.getElementById("rec-file-label");
  if (rfl) rfl.textContent = recLabel;

  document.getElementById("rec-group").disabled = !state.loaded;
  document.getElementById("days-input").value = String(state.days);
  document.getElementById("days-input").disabled = !state.loaded;
  document.getElementById("btn-days-dec").disabled = !state.loaded || state.days <= 1;
  document.getElementById("btn-days-inc").disabled = !state.loaded;

  document.getElementById("btn-portion").disabled = !state.loaded;

  document.querySelectorAll("#toolbar .icon-btn").forEach((b) => {
    const req = b.dataset.requiresHandler;
    if (req && !handlers[req]) { b.disabled = true; return; }
    if (b.id === "tb-save") { b.disabled = !state.loaded || !state.dirty; return; }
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

  const activeFoodRow = state.rows[state.activeCell.row]?.kind === "food" ? state.rows[state.activeCell.row] : null;
  const titles = {
    TA: "Total analysis:",
    AN: "% of recommendation:",
    FA: activeFoodRow ? activeFoodRow.name : "",
    MA: "Meal analysis:",
  };
  document.getElementById("analysis-mode-title").textContent = titles[state.displayMode] ?? "Total analysis:";

  const res = state.workspaceResult?.analysis;
  const listEl = document.getElementById("analysis-list");
  if (!res) {
    listEl.innerHTML = "";
    return;
  }

  const mp = res.macroPct;
  const hasMacroEnergy = (mp.protein + mp.fat + mp.carb + mp.alcohol) > 0;
  const macroPctTag = { 2: mp.protein, 3: mp.fat, 4: mp.carb, 8: mp.alcohol };
  listEl.innerHTML = "";
  for (const r of res.rows) {
    const div = document.createElement("div");
    div.className = "analysis-item";
    if (state.displayMode === "AN") {
      const valTxt = r.pctOfRec != null ? `${formatNative(r.pctOfRec, 1)} %` : "      - %";
      div.innerHTML = `<span>${escHtml(r.name)}</span><span>${escHtml(valTxt)}</span>`;
    } else {
      const extra = hasMacroEnergy && macroPctTag[r.index] != null ? ` (${roundHalfEven(macroPctTag[r.index])}%)` : "";
      div.innerHTML = `<span>${escHtml(r.name)}${extra}</span><span>${formatNative(r.amount, 1)} ${escHtml(r.unit)}</span>`;
    }
    listEl.appendChild(div);
  }
}
