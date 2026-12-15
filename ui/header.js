import { ICONS } from "./icons.js";
import {
  state,
  cutSelectedRows,
  copySelectedRows,
  pasteAtActiveRow,
  insertLineAtActiveRow,
  deleteSelectedContents,
  deleteEmptyLines,
  undoMutation,
  redoMutation,
  canUndo,
  canRedo,
  commitMutation,
  roundHalfAway,
  formatNative,
  formatPanelNative,
} from "./state.js";

function isMacPlatform() {
  const navStr = typeof navigator !== "undefined" ? (navigator.platform || navigator.userAgent || "") : "";
  return /Mac|iPhone|iPad/i.test(navStr);
}

let handlers = {};
let activeMenuKey = null;
const DAYS_ARROW_MAX = 100;

export function setHeaderHandlers(h) { handlers = h; }

export function restoreGridFocus() {
  if (!document.getElementById("modal-root")?.childElementCount) {
    document.getElementById("grid-scroll")?.focus({ preventScroll: true });
  }
}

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
    const codeKey = /^Key([A-Z])$/.test(e.code || "") ? e.code.slice(3).toLowerCase() : "";
    const k = codeKey || (e.key || "").toLowerCase();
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
    { key: "view", label: "&View" },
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
  const isMac = isMacPlatform();
  const mod = isMac ? "Cmd" : "Ctrl";
  if (key === "file") {
    const recents = state.recentFiles.slice(0, 4).map((p, i) => ({
      label: `&${i + 1} ${p}`,
      title: p,
      disabled: dis,
      fn: () => handlers.openRecent?.(p),
    }));
    const setupItems = dis
      ? [
          {
            label: "Select &data folder...",
            title: "Pilih folder database NutriSurvey (bls.dat, sprache.dat) terlebih dahulu",
            disabled: false,
            fn: () => handlers.selectFolder?.(),
          },
          { sep: true },
        ]
      : [];
    return [
      ...setupItems,
      { label: "&New", sc: `${mod}+N`, disabled: dis, fn: () => handlers.newPlan?.() },
      { label: "&Open...", sc: `${mod}+O`, disabled: dis, fn: () => handlers.openPlan?.() },
      { label: "&Save", sc: `${mod}+S`, disabled: dis, fn: () => handlers.savePlan?.(false) },
      { label: "S&ave as...", disabled: dis, fn: () => handlers.savePlan?.(true) },
      { sep: true },
      { label: "&Exit", sc: isMac ? "Cmd+Q" : "Alt+F4", fn: () => handlers.exitApp?.() },
      ...(recents.length ? [{ sep: true }, ...recents] : []),
    ];
  }
  if (key === "view") {
    const curPct = Math.round((Number.isFinite(state.uiZoom) ? state.uiZoom : 1.0) * 100);
    const presets = [80, 90, 100, 110, 125].map((pct) => ({
      label: `${pct}%`,
      sc: curPct === pct ? "✓" : "",
      disabled: false,
      fn: () => handlers.setZoom?.(pct / 100),
    }));
    const histOpen = Boolean(handlers.isHistorySidebarOpen?.());
    const histCount = Number(handlers.getAutosaveCount?.() ?? 0);
    return [
      { label: "Zoom &In", sc: `${mod}+`, disabled: curPct >= 150, fn: () => handlers.zoomIn?.() },
      { label: "Zoom &Out", sc: `${mod}-`, disabled: curPct <= 70, fn: () => handlers.zoomOut?.() },
      { label: "&Reset Zoom (100%)", sc: `${mod}+0`, disabled: curPct === 100, fn: () => handlers.zoomReset?.() },
      { sep: true },
      { label: `Current zoom: ${curPct}%`, disabled: true },
      ...presets,
      { sep: true },
      {
        label: "&Unsaved File History",
        sc: histOpen ? "✓" : histCount > 0 ? String(histCount) : "",
        disabled: false,
        fn: () => handlers.toggleHistorySidebar?.(),
      },
      { sep: true },
      {
        label: "Theme: &Dark Mode",
        sc: state.uiTheme === "dark" ? "✓" : "",
        disabled: false,
        fn: () => handlers.setTheme?.("dark"),
      },
      {
        label: "Theme: &Light Mode",
        sc: state.uiTheme === "light" ? "✓" : "",
        disabled: false,
        fn: () => handlers.setTheme?.("light"),
      },
      {
        label: "Theme: Follow &System",
        sc: state.uiTheme === "system" ? "✓" : "",
        disabled: false,
        fn: () => handlers.setTheme?.("system"),
      },
    ];
  }
  if (key === "edit") {
    return [
      { label: "&Cut", sc: `${mod}+X`, disabled: dis, fn: cutSelectedRows },
      { label: "C&opy", sc: `${mod}+C`, disabled: dis, fn: copySelectedRows },
      { label: "&Paste", sc: `${mod}+V`, disabled: dis || !state.clipboardRows.length, fn: pasteAtActiveRow },
      { label: "&Delete contents", sc: isMac ? "Cmd+⌫" : "Ctrl+Del", disabled: dis, fn: () => deleteSelectedContents() },
      { label: "Insert &line", sc: isMac ? "Cmd+I" : "Ins", disabled: dis, fn: insertLineAtActiveRow },
      { label: "Delete &empty lines", disabled: dis, fn: deleteEmptyLines },
      { sep: true },
      { label: "&Headings...", sc: `${mod}+U`, disabled: dis, fn: () => handlers.openHeadings?.(state.activeCell.row) },
      { label: "I&nformation for the food record", disabled: dis, fn: () => handlers.openRecordInfo?.() },
    ];
  }
  if (key === "calc") {
    return [
      { label: "&Energy requirement...", sc: `${mod}+E`, disabled: dis, fn: () => handlers.openEnergy?.() },
      { label: "&Printout of the current food record", sc: `${mod}+P`, disabled: dis, fn: () => handlers.openPrintout?.(false) },
      { label: "Analysis of &several food records...", disabled: dis || !handlers.openMultiAnalysis, fn: () => handlers.openMultiAnalysis?.() },
      { label: "Di&agram", sc: `${mod}+G`, disabled: dis, fn: () => handlers.openChart?.() },
      { label: "Foods for &deficit supply", sc: `${mod}+D`, disabled: dis, fn: () => handlers.openDeficit?.() },
      { label: "F&ood group distribution", disabled: dis, fn: () => handlers.openFoodGroups?.() },
      { label: "Sorting the food record for nutrient content", disabled: dis, fn: () => handlers.openSort?.() },
      { label: "Ad&justing the energy of the current food record", disabled: dis, fn: () => handlers.openAdjustEnergy?.() },
      { label: "Auto S&UM", sc: isMac ? "Option+=" : "Alt+=", disabled: dis, fn: () => handlers.insertAutoSum?.() },
      { label: "Auto SUM (&All Meals)", sc: isMac ? "Option+Shift+=" : "Alt+Shift+=", disabled: dis, fn: () => handlers.insertAutoSumAll?.() },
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
      { label: "&Search foods for nutrients...", sc: `${mod}+F`, disabled: dis, fn: () => handlers.openFoodSearch?.() },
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
  else if (it.disabled && !state.loaded) b.title = "Pilih data folder terlebih dahulu";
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
  const cm = document.getElementById("context-menu");
  cm?.classList.add("hidden");
  if (cm && !document.getElementById("modal-root")?.childElementCount) {
    cm.querySelectorAll(".popup-item").forEach((b) => b.classList.remove("ctx-active"));
    cm.style.zIndex = "";
  }
  document.getElementById("context-submenu")?.classList.add("hidden");
  document.querySelectorAll(".menu-trigger").forEach((b) => b.classList.remove("open"));
}

export function isGridContextMenuOpen() {
  const cm = document.getElementById("context-menu");
  return Boolean(
    !document.getElementById("modal-root")?.childElementCount &&
    cm &&
    !cm.classList.contains("hidden") &&
    cm.firstElementChild?.textContent === "Portion sizes"
  );
}

export function enhanceGridContextMenu(anchorX, anchorY, onRecipeClick) {
  const cm = document.getElementById("context-menu");
  if (!isGridContextMenuOpen() || !cm) return;

  const row = state.rows[state.activeCell.row];
  const isFood = row?.kind === "food" && Boolean(row.code);

  if (isFood && ![...cm.children].some((b) => b.textContent === "Recipe composition")) {
    const b = document.createElement("button");
    b.className = "popup-item";
    b.textContent = "Recipe composition";
    b.onclick = () => {
      closeMenus();
      onRecipeClick?.(row.code);
    };
    cm.firstElementChild.after(b);
  }

  const picSet = new Set(state.pictureCodes || []);
  const grpSet = Array.isArray(state.availableGroupPrefixes) && state.availableGroupPrefixes.length
    ? new Set(state.availableGroupPrefixes.map((p) => String(p).toUpperCase()))
    : null;

  for (const b of [...cm.querySelectorAll(".popup-item")]) {
    b.classList.remove("ctx-active");
    const txt = b.textContent || "";
    if (txt === "Picture for food/recipe") {
      b.style.display = !isFood || !picSet.has(row.code) ? "none" : "";
    } else if (grpSet) {
      const m = txt.match(/^\(([B-HJ-NP-Z_])\)\s/);
      if (m) b.style.display = !grpSet.has(m[1].toUpperCase()) ? "none" : "";
    }
  }

  cm.style.zIndex = "";
  cm.onmousemove = () => cm.querySelectorAll(".ctx-active").forEach((x) => x.classList.remove("ctx-active"));

  const rawX = Number.isFinite(anchorX) ? anchorX : (parseFloat(cm.style.left) || 4);
  const rawY = Number.isFinite(anchorY) ? anchorY : (parseFloat(cm.style.top) || 4);
  cm.style.left = `${Math.max(4, Math.min(rawX, window.innerWidth - cm.offsetWidth - 4))}px`;
  cm.style.top = `${Math.max(4, Math.min(rawY, window.innerHeight - cm.offsetHeight - 4))}px`;
}

export function handleGridContextMenuKeydown(e) {
  const cm = document.getElementById("context-menu");
  if (!isGridContextMenuOpen() || !cm) return false;

  const ctrl = e.ctrlKey || e.metaKey;
  const alt = e.altKey;
  const items = [...cm.querySelectorAll(".popup-item")].filter(
    (b) => b.style.display !== "none" && !b.hidden && !b.disabled
  );

  if (e.key === "Tab" && !ctrl && !alt) {
    e.preventDefault();
    closeMenus();
    restoreGridFocus();
    return true;
  }

  const setActive = (idx) => {
    items.forEach((b) => b.classList.remove("ctx-active"));
    const target = items[idx];
    if (!target) return;
    target.classList.add("ctx-active");
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "nearest" });
  };

  if (!ctrl && !alt) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Home" || e.key === "End") {
      e.preventDefault();
      if (!items.length) return true;
      const curIdx = items.findIndex((b) => b.classList.contains("ctx-active"));
      let nextIdx = 0;
      if (e.key === "ArrowDown") nextIdx = curIdx < 0 ? 0 : (curIdx + 1) % items.length;
      else if (e.key === "ArrowUp") nextIdx = curIdx <= 0 ? items.length - 1 : curIdx - 1;
      else if (e.key === "Home") nextIdx = 0;
      else if (e.key === "End") nextIdx = items.length - 1;
      setActive(nextIdx);
      return true;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      const active = items.find((b) => b.classList.contains("ctx-active"));
      if (active) active.click();
      else {
        closeMenus();
        restoreGridFocus();
      }
      return true;
    }

    if (e.key.length === 1) {
      e.preventDefault();
      const key = e.key.toUpperCase();
      const matches = items.filter((b) => {
        const txt = b.textContent || "";
        const m = txt.match(/^\(([B-HJ-NP-Z_])\)\s/);
        if (m) return m[1].toUpperCase() === key;
        return txt.trim().toUpperCase().startsWith(key);
      });
      if (matches.length) {
        const curMatchIdx = matches.findIndex((b) => b.classList.contains("ctx-active"));
        const nextMatch = matches[(curMatchIdx + 1) % matches.length];
        setActive(items.indexOf(nextMatch));
      }
      return true;
    }

    if (
      e.key === "ArrowLeft" ||
      e.key === "ArrowRight" ||
      e.key === "PageUp" ||
      e.key === "PageDown" ||
      e.key === "Backspace" ||
      e.key === "Delete" ||
      e.key === "Insert" ||
      e.key === "F2"
    ) {
      e.preventDefault();
      return true;
    }
  }

  if ((ctrl || alt || /^F\d+$/.test(e.key)) && e.key !== "Control" && e.key !== "Alt" && e.key !== "Meta") {
    closeMenus();
  }
  return false;
}

function buildToolbar() {
  const tb = document.getElementById("toolbar");
  tb.innerHTML = "";
  const isMac = isMacPlatform();
  // Exact 7 native groups + left Unsaved History toggle separated cleanly (3.4)
  const groups = [
    {
      gapBefore: 0,
      items: [
        {
          id: "tb-history",
          icon: "history",
          title: "Unsaved File History",
          allowUnloaded: true,
          badgeId: "tb-history-badge",
          fn: () => handlers.toggleHistorySidebar?.(),
        },
      ],
    },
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
        { id: "tb-undo", icon: "undo", title: isMac ? "Undo (Cmd+Z)" : "Undo (Ctrl+Z)", fn: () => undoMutation() },
        { id: "tb-redo", icon: "redo", title: isMac ? "Redo (Cmd+Shift+Z)" : "Redo (Ctrl+Y)", fn: () => redoMutation() },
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
        { id: "tb-autosum", icon: "autosum", title: isMac ? "Auto SUM (Option+=) · Klik lagi setelah subtotal untuk Total Semua" : "Auto SUM (Alt+=) · Klik lagi setelah subtotal untuk Total Semua", fn: () => handlers.insertAutoSum?.() },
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
        { id: "tb-ai-settings", icon: "gear", title: "AI Settings (OpenRouter API)", fn: () => handlers.openAiSettings?.(), allowUnloaded: true },
      ],
    },
  ];

  groups.forEach((grp, idx) => {
    if (idx > 0) {
      const sep = document.createElement("div");
      sep.className = "toolbar-sep";
      sep.setAttribute?.("role", "separator");
      sep.setAttribute?.("aria-orientation", "vertical");
      tb.appendChild(sep);
    }
    for (const b of grp.items) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = b.id;
      btn.className = "icon-btn";
      btn.tabIndex = -1;
      btn.title = b.title;
      btn.innerHTML = ICONS[b.icon];
      if (b.badgeId) {
        btn.classList.add("icon-btn-badge-host");
        const badge = document.createElement("span");
        badge.id = b.badgeId;
        badge.className = "tb-badge hidden";
        badge.textContent = "0";
        btn.appendChild(badge);
      }
      btn.dataset.allowUnloaded = b.allowUnloaded ? "1" : "0";
      if (b.requiresHandler) btn.dataset.requiresHandler = b.requiresHandler;
      btn.disabled = !b.allowUnloaded;
      btn.onclick = () => {
        if (b.id === "tb-ai-settings") {
          b.fn?.();
          return;
        }
        const res = b.fn?.();
        if (b.id !== "tb-history" || !handlers.isHistorySidebarOpen?.()) {
          restoreGridFocus();
        }
        if (res && typeof res.then === "function") res.then(restoreGridFocus, restoreGridFocus);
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
    if (m !== "NC") {
      b.tabIndex = -1;
      b.onclick = () => {
        handlers.setDisplayMode?.(m);
        restoreGridFocus();
      };
    } else {
      b.onclick = () => handlers.setDisplayMode?.(m);
    }
    row.appendChild(b);
  }

  const displayBox = row.closest?.(".display-options-box");
  const hdrParent = displayBox?.parentElement;
  if (hdrParent) {
    hdrParent.querySelector("#btn-ai-toggle")?.remove();
    const aiBtn = document.createElement("button");
    aiBtn.type = "button";
    aiBtn.id = "btn-ai-toggle";
    aiBtn.className = "icon-btn ai-toggle-btn";
    aiBtn.tabIndex = -1;
    aiBtn.title = "AI Assistant (Toggle)";
    aiBtn.setAttribute?.("aria-label", "AI Assistant (Toggle)");
    aiBtn.setAttribute?.("aria-pressed", "false");
    aiBtn.innerHTML = ICONS.robot;
    aiBtn.onclick = () => {
      handlers.toggleAiSidebar?.();
    };
    if (typeof displayBox.after === "function") displayBox.after(aiBtn);
    else if (typeof displayBox.insertAdjacentElement === "function") displayBox.insertAdjacentElement("afterend", aiBtn);
    else hdrParent.appendChild(aiBtn);
  }
}

function wireControlBar() {
  document.getElementById("rec-group").onchange = (e) => {
    const nextIdx = parseInt(e.target.value || "0", 10);
    if (nextIdx !== state.recGroupIndex) commitMutation((s) => { s.recGroupIndex = nextIdx; });
  };
  document.getElementById("btn-portion").onclick = () => {
    if (state.rows[state.activeCell.row]?.kind === "food") handlers.openPortions?.(state.activeCell.row);
    else restoreGridFocus();
  };
  const daysEl = document.getElementById("days-input");
  const parseDaysInput = () => {
    const parsed = parseInt(daysEl.value || "1", 10);
    return Number.isFinite(parsed) && parsed >= 1 ? Math.min(32767, parsed) : 1;
  };
  const applyDaysInput = (finalize) => {
    const d = parseDaysInput();
    if (d !== state.days) commitMutation((s) => { s.days = d; });
    if (finalize) daysEl.value = String(d);
  };
  daysEl.oninput = () => applyDaysInput(false);
  daysEl.onchange = () => applyDaysInput(true);
  daysEl.onblur = () => applyDaysInput(true);
  daysEl.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      applyDaysInput(true);
      restoreGridFocus();
    }
  };
  document.getElementById("btn-days-dec").onclick = () => {
    if (state.days > 1) commitMutation((s) => { s.days -= 1; });
    restoreGridFocus();
  };
  document.getElementById("btn-days-inc").onclick = () => {
    if (state.days < DAYS_ARROW_MAX) commitMutation((s) => { s.days = Math.min(DAYS_ARROW_MAX, s.days + 1); });
    restoreGridFocus();
  };
  document.getElementById("status-text").onclick = () => handlers.selectFolder?.();
}

export function updateHeaderUI() {
  const fullTitle = state.currentFilePath ? `NutriSurvey - ${state.currentFilePath}` : "NutriSurvey";
  document.title = fullTitle;
  window.__TAURI__?.window?.getCurrentWindow?.()?.setTitle?.(fullTitle)?.catch(() => {});

  const statusEl = document.getElementById("status-text");
  if (statusEl) {
    statusEl.classList?.toggle?.("status-pill-attention", !state.loaded);
    if (!state.loaded) {
      statusEl.textContent = "⚠ Pilih data folder terlebih dahulu...";
      statusEl.title = "Pilih folder database NutriSurvey (bls.dat, sprache.dat) untuk mengaktifkan menu File & kalkulasi";
    } else {
      statusEl.title = "Klik untuk mengganti folder database NutriSurvey";
    }
  }

  const recLabel = (state.recFile || "DGE2000").replace(/\.rcd$/i, "").toUpperCase();
  const rfl = document.getElementById("rec-file-label");
  if (rfl) rfl.textContent = recLabel;

  document.getElementById("rec-group").disabled = !state.loaded;
  const daysEl = document.getElementById("days-input");
  if (document.activeElement !== daysEl) daysEl.value = String(state.days);
  daysEl.disabled = !state.loaded;
  document.getElementById("btn-days-dec").disabled = !state.loaded || state.days <= 1;
  document.getElementById("btn-days-inc").disabled = !state.loaded || state.days >= DAYS_ARROW_MAX;

  document.getElementById("btn-portion").disabled = !state.loaded;

  document.querySelectorAll("#toolbar .icon-btn").forEach((b) => {
    const req = b.dataset.requiresHandler;
    if (req && !handlers[req]) { b.disabled = true; return; }
    if (b.id === "tb-history") {
      b.disabled = false;
      b.classList.toggle("active", Boolean(handlers.isHistorySidebarOpen?.()));
      const badge = document.getElementById("tb-history-badge");
      if (badge) {
        const cnt = Math.max(0, Number(handlers.getAutosaveCount?.() ?? 0));
        badge.textContent = cnt > 99 ? "99+" : String(cnt);
        badge.classList.toggle("hidden", cnt <= 0);
      }
      return;
    }
    if (b.id === "tb-save") { b.disabled = !state.loaded || !state.dirty; return; }
    if (b.id === "tb-paste") { b.disabled = !state.loaded || !state.clipboardRows.length; return; }
    if (b.id === "tb-undo") { b.disabled = !state.loaded || !canUndo(); return; }
    if (b.id === "tb-redo") { b.disabled = !state.loaded || !canRedo(); return; }
    b.disabled = b.dataset.allowUnloaded === "1" ? false : !state.loaded;
  });

  document.getElementById("btn-print-box").disabled = !state.loaded;
  document.querySelectorAll(".disp-btn").forEach((b) => {
    b.disabled = !state.loaded;
    b.classList.toggle("active", b.dataset.mode === state.displayMode);
  });

  const aiBtn = document.getElementById("btn-ai-toggle");
  if (aiBtn) {
    const aiOpen = Boolean(handlers.isAiSidebarOpen?.());
    aiBtn.disabled = false;
    aiBtn.classList?.toggle?.("active", aiOpen);
    aiBtn.setAttribute?.("aria-pressed", aiOpen ? "true" : "false");
  }
}

function mealAnalysisTitle(rows, activeRow) {
  if (!rows?.length || activeRow < 0 || activeRow >= rows.length) return "Meal analysis:";
  const isFood = (r) => r?.kind === "food" && Boolean(r.code);
  const col3NonEmpty = (r1) => (r1 === 0 ? true : isFood(rows[r1 - 1]));
  const col2Text = (r1) => (r1 === 0 ? "Food" : (rows[r1 - 1]?.name || ""));

  // Mirror Delphi TMain__Zwischenanalyse (0x55e25f..0x55e433): walk up through food rows to enclosing boundary
  let bx = activeRow + 1; // 1-based StringGrid1 row (0 = header row)
  while (bx > 1 && col3NonEmpty(bx)) {
    bx -= 1;
  }
  let title = "Meal analysis:";
  if (bx > 1) {
    if (!col3NonEmpty(bx - 1) && !col3NonEmpty(bx - 2)) {
      title = `Meal analysis: ${col2Text(bx - 2)}${col2Text(bx - 1)}`.slice(0, 40);
    }
    if (!col3NonEmpty(bx - 1) && col3NonEmpty(bx - 2)) {
      title = `Meal analysis: ${col2Text(bx - 1)}`.slice(0, 40);
    }
  }
  return title;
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
    FA: "Food analysis (per 100g):",
    MA: state.displayMode === "MA" ? mealAnalysisTitle(state.rows, state.activeCell.row) : "Meal analysis:",
  };
  document.getElementById("analysis-mode-title").textContent = titles[state.displayMode] ?? "Total analysis:";

  const res = state.workspaceResult?.analysis;
  const listEl = document.getElementById("analysis-list");
  if (!res) {
    listEl.innerHTML = "";
    return;
  }

  const mp = res.macroPct || { protein: 0, fat: 0, carb: 0, alcohol: 0 };
  const macroSum = (mp.protein || 0) + (mp.fat || 0) + (mp.carb || 0) + (mp.alcohol || 0);
  const macroPctTag = { 2: mp.protein, 3: mp.fat, 4: mp.carb, 8: mp.alcohol };
  const isAn = state.displayMode === "AN";
  const rows = res.rows || [];

  const rowPair = (r) => {
    if (isAn) {
      const valTxt = r.pctOfRec != null ? `${formatNative(r.pctOfRec, 1)} %` : "   - %";
      return [r.name ?? "", valTxt];
    }
    const extra = macroPctTag[r.index] != null
      ? (macroSum > 0.0001
          ? ` (${roundHalfAway(Math.max(0, macroPctTag[r.index]))}%)`
          : "( 0%)")
      : "";
    const valTxt = r.unavailable
      ? `   - ${r.unit ?? ""}`
      : `${formatPanelNative(r.amount, 1, 5)} ${r.unit ?? ""}`;
    return [`${r.name ?? ""}${extra}`, valTxt];
  };

  let canReuse = listEl.children.length === rows.length;
  if (canReuse) {
    for (let i = 0; i < rows.length; i++) {
      if (listEl.children[i]?.children?.length !== 2) {
        canReuse = false;
        break;
      }
    }
  }

  if (canReuse) {
    for (let i = 0; i < rows.length; i++) {
      const [leftTxt, rightTxt] = rowPair(rows[i]);
      const spans = listEl.children[i].children;
      if (spans[0].textContent !== leftTxt) spans[0].textContent = leftTxt;
      if (spans[1].textContent !== rightTxt) spans[1].textContent = rightTxt;
    }
    return;
  }

  listEl.innerHTML = "";
  const frag = typeof document.createDocumentFragment === "function" ? document.createDocumentFragment() : null;
  const target = frag || listEl;
  for (const r of rows) {
    const [leftTxt, rightTxt] = rowPair(r);
    const div = document.createElement("div");
    div.className = "analysis-item";
    const s0 = document.createElement("span");
    s0.textContent = leftTxt;
    const s1 = document.createElement("span");
    s1.textContent = rightTxt;
    div.appendChild(s0);
    div.appendChild(s1);
    target.appendChild(div);
  }
  if (frag) listEl.appendChild(frag);
}
