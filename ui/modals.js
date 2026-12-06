import { state, MIN_GRID_ROWS, FOOD_GROUPS, DEFAULT_DISPLAY_INDICES, commitMutation, captureUndoSnapshot, createScopedUndoStack, savePrefs, roundHalfEven, formatNative, parseNativeFloat, selectedRowRange, sanitizeDisplayIndices } from "./state.js";
import { ICONS } from "./icons.js";
import { HELP_TOPICS } from "./help_topics.js";

const { invoke } = window.__TAURI__.core;
const { open } = window.__TAURI__.dialog;

export function isModalOpen() {
  return document.getElementById("modal-root").childElementCount > 0;
}

export function closeModal() {
  const root = document.getElementById("modal-root");
  const top = root?.lastElementChild;
  if (top) {
    top.remove();
    top._onClose?.();
  }
  if (!isModalOpen()) document.getElementById("grid-scroll")?.focus();
}

export function attachModalSearchBar(bd, opts = {}) {
  const host = opts.hostEl || bd?.querySelector(".modal-body");
  const multiTable = Boolean(opts.multiTable);
  const targets = opts.targets || {};
  const debounceMs = opts.debounceMs ?? 45;
  const bar = document.createElement("div");
  bar.className = `modal-search-bar${multiTable ? " is-disabled" : ""}`;
  bar.innerHTML = `
    <span class="modal-search-icon">${ICONS.search}</span>
    <span class="modal-search-target hidden"></span>
    <input type="text" class="modal-search-input" />
    <button type="button" class="modal-search-clear hidden" tabindex="-1" title="Clear search">✕</button>
    <span class="modal-search-count"></span>
  `;

  const targetBadge = bar.querySelector(".modal-search-target");
  const inp = bar.querySelector(".modal-search-input");
  const clearBtn = bar.querySelector(".modal-search-clear");
  const countEl = bar.querySelector(".modal-search-count");

  let activeTargetId = null;
  let timer = null;

  inp.disabled = multiTable;
  inp.placeholder = multiTable
    ? (opts.lockedPlaceholder || "Klik salah satu data di tabel dulu untuk mencari...")
    : (opts.placeholder || "Cari...");

  if (host) {
    if (typeof host.insertBefore === "function") host.insertBefore(bar, host.firstChild);
    else {
      host._children.unshift(bar);
      bar.parentElement = host;
      bar.parentNode = host;
    }
  }

  const syncClearVis = () => {
    clearBtn.classList.toggle("hidden", !inp.value || inp.disabled);
  };

  const emitSearch = (q) => {
    if (multiTable) {
      if (activeTargetId && targets[activeTargetId]) targets[activeTargetId].onSearch?.(q);
    } else {
      opts.onSearch?.(q);
    }
  };

  const setCount = (matched, total) => {
    const q = inp.value.trim();
    if (multiTable && !activeTargetId) {
      countEl.textContent = "";
      countEl.classList.remove("is-empty");
      return;
    }
    if (!q) {
      countEl.textContent = Number.isFinite(total) ? String(total) : "";
      countEl.classList.remove("is-empty");
    } else if (matched === 0) {
      countEl.textContent = "Tidak ada data yang cocok";
      countEl.classList.add("is-empty");
    } else {
      countEl.textContent = `${matched} / ${total}`;
      countEl.classList.remove("is-empty");
    }
  };

  const setQuery = (q, emit = true) => {
    if (timer) { clearTimeout(timer); timer = null; }
    inp.value = String(q ?? "");
    syncClearVis();
    if (emit) emitSearch(inp.value.trim());
  };

  const clear = (focusInp = true) => {
    setQuery("", true);
    if (focusInp && !inp.disabled) inp.focus();
  };

  const setPlaceholder = (txt) => {
    inp.placeholder = txt;
  };

  const activateTarget = (id) => {
    if (!multiTable || !targets[id] || activeTargetId === id) return;
    if (timer) { clearTimeout(timer); timer = null; }
    const prevId = activeTargetId;
    if (prevId && targets[prevId]) {
      targets[prevId].containerEl?.classList.remove("modal-search-active-pane");
      inp.value = "";
      syncClearVis();
      targets[prevId].onReset?.();
    }
    activeTargetId = id;
    const t = targets[id];
    inp.disabled = false;
    bar.classList.remove("is-disabled");
    inp.placeholder = `Cari di ${t.label}...`;
    targetBadge.textContent = t.label;
    targetBadge.classList.remove("hidden");
    t.containerEl?.classList.add("modal-search-active-pane");
    syncClearVis();
    t.onSearch?.("");
  };

  inp.oninput = () => {
    syncClearVis();
    if (timer) clearTimeout(timer);
    if (debounceMs <= 0) {
      emitSearch(inp.value.trim());
      return;
    }
    timer = setTimeout(() => {
      timer = null;
      emitSearch(inp.value.trim());
    }, debounceMs);
  };

  inp.onkeydown = (e) => {
    if (e.key === "Escape") {
      if (inp.value) {
        e.preventDefault();
        e.stopPropagation();
        clear(true);
      }
      return;
    }
    if (opts.onKeyDown) {
      opts.onKeyDown(e);
      if (e.defaultPrevented) {
        e.stopPropagation();
        return;
      }
    }
    e.stopPropagation();
  };

  clearBtn.onclick = (e) => {
    e.stopPropagation();
    clear(true);
  };

  if (bd) {
    const prevOnClose = bd._onClose;
    bd._onClose = () => {
      if (timer) { clearTimeout(timer); timer = null; }
      prevOnClose?.();
    };
  }

  return {
    el: bar,
    input: inp,
    getQuery: () => inp.value.trim(),
    setQuery,
    setCount,
    setPlaceholder,
    activateTarget,
    getActiveTarget: () => activeTargetId,
    clear,
  };
}

export function attachModalUndoScope(bd, opts = {}) {
  const header = bd?.querySelector(".modal-header");
  const isMac = /Mac|iPhone|iPad/i.test(
    typeof navigator !== "undefined" ? (navigator.platform || navigator.userAgent || "") : ""
  );
  const undoBtn = document.createElement("button");
  undoBtn.type = "button";
  undoBtn.className = "icon-btn modal-undo-btn";
  undoBtn.tabIndex = -1;
  undoBtn.title = isMac ? "Undo (Cmd+Z)" : "Undo (Ctrl+Z)";
  undoBtn.innerHTML = ICONS.undo;
  undoBtn.disabled = true;

  const redoBtn = document.createElement("button");
  redoBtn.type = "button";
  redoBtn.className = "icon-btn modal-redo-btn";
  redoBtn.tabIndex = -1;
  redoBtn.title = isMac ? "Redo (Cmd+Shift+Z)" : "Redo (Ctrl+Y)";
  redoBtn.innerHTML = ICONS.redo;
  redoBtn.disabled = true;

  if (header) {
    const actions = document.createElement("div");
    actions.className = "modal-header-actions";
    const closeX = header.querySelector(".modal-close-x");
    if (closeX) closeX.remove();
    actions.appendChild(undoBtn);
    actions.appendChild(redoBtn);
    if (closeX) actions.appendChild(closeX);
    header.appendChild(actions);
  }

  const scope = createScopedUndoStack({
    ...opts,
    onChange: ({ canUndo, canRedo }) => {
      undoBtn.disabled = !canUndo;
      redoBtn.disabled = !canRedo;
      opts?.onChange?.({ canUndo, canRedo });
    },
  });

  undoBtn.onclick = (e) => {
    e.stopPropagation();
    scope.undo();
  };
  redoBtn.onclick = (e) => {
    e.stopPropagation();
    scope.redo();
  };

  if (bd) bd._undoScope = scope;
  scope.sync();
  return scope;
}

export function handleTopModalUndoKeydown(e) {
  const top = document.getElementById("modal-root")?.lastElementChild;
  if (!top?._undoScope) return false;
  const ctrl = e.ctrlKey || e.metaKey;
  if (!ctrl || e.altKey) return false;
  const lk = e.key.toLowerCase();
  const isUndo = lk === "z" && !e.shiftKey;
  const isRedo = lk === "y" || (lk === "z" && e.shiftKey);
  if (!isUndo && !isRedo) return false;
  if (e.target?.closest?.("input, textarea, [contenteditable='true']")) return false;
  e.preventDefault();
  e.stopPropagation();
  isUndo ? top._undoScope.undo() : top._undoScope.redo();
  return true;
}

export function showModal({ title, width = "640px", minWidth = null, footerAlign = "end", hideCloseX = false, bodyHtml, buttons = [], onMount, onClose, helpTopic = null, helpModal = false }) {
  const root = document.getElementById("modal-root");
  const bd = document.createElement("div");
  bd.className = "modal-backdrop";
  if (hideCloseX) bd.dataset.hideCloseX = "1";
  if (helpTopic != null) bd.dataset.helpTopic = String(helpTopic);
  if (helpModal) bd.dataset.helpModal = "1";
  bd.style.zIndex = String(300 + root.childElementCount * 10);
  const fCls = footerAlign === "center" ? " modal-footer-center" : footerAlign === "between" ? " modal-footer-between" : "";
  bd.innerHTML = `
    <div class="ns-modal" style="width:${width}${minWidth ? `;min-width:${minWidth}` : ""}">
      <div class="modal-header">
        <span>${esc(title)}</span>
        ${hideCloseX ? "" : `<button type="button" class="icon-btn modal-close-x" title="Close">✕</button>`}
      </div>
      <div class="modal-body">${bodyHtml}</div>
      ${buttons.length ? `<div class="modal-footer${fCls}"></div>` : ""}
    </div>`;

  const footer = bd.querySelector(".modal-footer");
  if (footer) {
    let rightGroup = footer;
    if (footerAlign === "between") {
      rightGroup = document.createElement("div");
      rightGroup.className = "modal-footer-right";
    }
    buttons.forEach((b) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = b.label;
      if (b.id) btn.id = b.id;
      if (b.tabindex != null) btn.tabIndex = b.tabindex;
      if (b.primary) btn.className = "btn-primary";
      btn.onclick = () => b.onClick?.(bd);
      (b.left && footerAlign === "between" ? footer : rightGroup).appendChild(btn);
    });
    if (footerAlign === "between") footer.appendChild(rightGroup);
  }

  bd.querySelector(".modal-close-x")?.addEventListener("click", closeModal);
  bd.onclick = (e) => {
    const stepBtn = e.target.closest(".en-spin .step-btn");
    if (stepBtn) {
      const inp = stepBtn.closest(".en-spin")?.querySelector("input");
      if (inp && !inp.disabled && !inp.readOnly) {
        const min = inp.min !== "" ? parseFloat(inp.min) : -999999;
        const max = inp.max !== "" ? parseFloat(inp.max) : 999999;
        const stepSize = inp.step && inp.step !== "any" ? (parseFloat(inp.step) || 1) : 1;
        const delta = parseFloat(stepBtn.dataset.step || "1") * stepSize;
        const next = Math.max(min, Math.min(max, (parseFloat(inp.value) || 0) + delta));
        inp.value = String(next);
        inp.dispatchEvent(new Event("input", { bubbles: true }));
        inp.dispatchEvent(new Event("change", { bubbles: true }));
      }
      return;
    }
    if (e.target === bd && !hideCloseX) closeModal();
  };
  bd._onClose = onClose;
  root.appendChild(bd);
  onMount?.(bd);
  return bd;
}

export function spinInputHtml(attrs) {
  return `<div class="en-spin"><input ${attrs} /><div class="spin-arrows"><button type="button" class="step-btn" data-step="1" tabindex="-1" aria-label="Increase">▲</button><button type="button" class="step-btn" data-step="-1" tabindex="-1" aria-label="Decrease">▼</button></div></div>`;
}

export function unitEnergyLabel() {
  return state.kcal ? "kcal" : "kJ";
}

const roundHalfUp = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return n < 0 ? -Math.floor(-n + 0.5) : Math.floor(n + 0.5);
};

const fmtHalfUp = (v, dec = 1) => {
  if (v == null || Number.isNaN(Number(v))) return "";
  const scale = 10 ** dec;
  const r = roundHalfUp(Math.fround(Number(v)) * scale) / scale;
  return (Math.abs(r) < 1e-9 ? 0 : r).toFixed(dec);
};

export function f32RoundHalfEven(v, dec = 1) {
  if (v == null || Number.isNaN(Number(v))) return "";
  const scale = 10 ** dec;
  const r = roundHalfUp(Math.fround(Number(v)) * scale) / scale;
  return (Object.is(r, -0) || Math.abs(r) < 1e-12 ? 0 : r).toFixed(dec);
}

function formatStatPair(stats, ni) {
  const conv = (raw) => {
    if (raw == null || raw < 0) return 0;
    return ni === 0 && state.kcal ? Math.fround(Number(raw)) / 4.184 : Math.fround(Number(raw));
  };
  const maxV = conv(stats?.[0]);
  const meanV = conv(stats?.[1]);
  return [maxV, f32RoundHalfEven(maxV, 0), f32RoundHalfEven(meanV, 2)];
}

export const RTF_A4_PREAMBLE = "{\\rtf1{\\fonttbl{\\f0\\fnil Times New Roman;}}\\paperw11906\\paperh16838\\marglsxn1133\\margrsxn1133\\margtsxn1133\\margbsxn1133";
export const RTF_A4_TUR_PREAMBLE = "{\\rtf1{\\fonttbl{\\f0\\fnil Times New Roman;}{\\f40\\froman\\fcharset162\\fprq2 Times New Roman Tur;}}\\paperw11906\\paperh16838\\marglsxn1133\\margrsxn1133\\margtsxn1133\\margbsxn1133";
export const RTF_RULE_EQ69 = "=====================================================================";
export const RTF_RULE_US78 = "______________________________________________________________________________";

export function escRtf(s) {
  return String(s ?? "").replace(/\\/g, "\\\\").replace(/[{}]/g, (m) => `\\${m}`);
}

export function serializeLightSvg(svgEl) {
  const clone = svgEl.cloneNode(true);
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  return new XMLSerializer().serializeToString(clone)
    .replaceAll("var(--text)", "#000000")
    .replaceAll("var(--card)", "#ffffff")
    .replaceAll("var(--surface)", "#ffffff")
    .replaceAll("var(--surface-sub)", "#e5e7eb")
    .replaceAll("var(--muted)", "#374151")
    .replaceAll("var(--border)", "#6b7280")
    .replaceAll("currentColor", "#000000");
}

export async function copySvgToWhiteClipboard(svgEl, fallbackText = "") {
  let copied = false;
  if (svgEl && typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      const rawSvg = serializeLightSvg(svgEl);
      const blob = new Blob([rawSvg], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const img = await new Promise((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = rej;
        i.src = url;
      });
      const vb = (svgEl.getAttribute("viewBox") || "").trim().split(/\s+/).map(Number);
      const c = document.createElement("canvas");
      c.width = Number(svgEl.getAttribute("width")) || vb[2] || 630;
      c.height = Number(svgEl.getAttribute("height")) || vb[3] || 420;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const pngBlob = await new Promise((res) => c.toBlob(res, "image/png"));
      if (pngBlob) {
        const items = { "image/png": pngBlob };
        if (fallbackText) items["text/plain"] = new Blob([fallbackText], { type: "text/plain" });
        await navigator.clipboard.write([new ClipboardItem(items)]);
        copied = true;
      }
    } catch {}
  }
  if (!copied && fallbackText) {
    await navigator.clipboard?.writeText(fallbackText).catch(() => {});
  }
  return copied;
}

export async function printIsolatedHtml(innerHtml) {
  const prevZoom = Number.isFinite(state.uiZoom) ? state.uiZoom : 1.0;
  const needsZoomReset = Math.abs(prevZoom - 1.0) > 1e-4;
  let zoomRestored = false;
  const restoreZoom = () => {
    if (zoomRestored || !needsZoomReset) return;
    zoomRestored = true;
    const targetZoom = Number.isFinite(state.uiZoom) ? state.uiZoom : prevZoom;
    if (Math.abs(targetZoom - 1.0) > 1e-4) {
      invoke("set_ui_zoom_cmd", { scale: targetZoom }).catch(() => {});
    }
  };
  if (needsZoomReset) {
    await invoke("set_ui_zoom_cmd", { scale: 1.0 }).catch(() => {});
    if (typeof requestAnimationFrame === "function") {
      await new Promise((r) => requestAnimationFrame(r));
    }
  }
  document.getElementById("ns-print-frame")?.remove();
  const frame = document.createElement("iframe");
  frame.id = "ns-print-frame";
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;pointer-events:none";
  document.body.appendChild(frame);
  const css = `@page { size: auto; margin: 0; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
html, body { margin: 0 !important; padding: 0 !important; background: #ffffff !important; color: #000000 !important; height: auto !important; overflow: visible !important; }
.print-sheet { width: 100%; padding: 12mm 14mm; margin: 0; background: #ffffff; color: #000000; }
.print-hdr { break-inside: avoid; page-break-inside: avoid; break-after: avoid; page-break-after: avoid; margin-bottom: 4px; }
.print-row { break-inside: avoid; page-break-inside: avoid; }
.print-sheet tr { break-inside: avoid; page-break-inside: avoid; }
.print-sheet svg { display: block; width: 100%; height: auto; }`;
  const html = `<!doctype html><html><head><meta charset="utf-8" /><title></title><style>${css}</style></head><body><div class="print-sheet">${innerHtml}</div></body></html>`;
  try {
    const win = frame.contentWindow;
    if (!win) throw new Error("Print frame unavailable.");
    const doc = win.document;
    doc.open();
    doc.write(html);
    doc.close();
    win.addEventListener("afterprint", () => {
      frame.remove();
      restoreZoom();
    }, { once: true });
    win.focus();
    win.print();
  } catch (err) {
    frame.remove();
    openMessageModal({ title: "Print", message: String(err) });
  } finally {
    restoreZoom();
  }
}

export function buildNutrientResultRtf(analysis, use123058 = state.use123058, opts = {}) {
  const rows = analysis?.rows || [];
  const mp = analysis?.macroPct || { protein: 0, fat: 0, carb: 0, alcohol: 0 };
  const macroSum = (mp.protein || 0) + (mp.fat || 0) + (mp.carb || 0) + (mp.alcohol || 0);
  const macroPctMap = { 2: mp.protein, 3: mp.fat, 4: mp.carb, 8: mp.alcohol };
  const rangeTag = { 2: "(12 %) ", 3: "(< 30 %) ", 4: "(> 55 %) " };
  const comma = opts.comma === true;
  const leadingBlank = opts.leadingBlank !== false;
  const fmtNum = (v, dec = 1) => (comma ? formatNative(v, dec).replace(".", ",") : formatNative(v, dec));
  const rtfUnit = (u) => (u === "g" ? " g" : (u || ""));

  const lines = [
    `${leadingBlank ? "\\pard\\par " : "\\pard "}${RTF_RULE_EQ69}\\par \\b\\fs30\\qc Result\\fs24\\b0\\par\\ql ${RTF_RULE_EQ69}\\par \\tqc\\tx2900\\tqc\\tx5600\\tqc\\tx8300 Nutrient\\tab analysed\\tab recommended\\tab percentage\\par content\\tab value\\tab value/day\\tab fulfillment\\par\\pard ${RTF_RULE_US78}\\par \\tqdec\\tx3000\\tqdec\\tx5700\\tqdec\\tx8400 `,
  ];
  for (const r of rows) {
    const valStr = `${fmtNum(r.amount, 1).padStart(9, " ")} ${escRtf(rtfUnit(r.unit))}`;
    if (r.recommended != null && r.recommended > 0 && r.pctOfRec != null) {
      let macroStr = "";
      if (macroPctMap[r.index] != null) {
        const pct = macroSum > 0.0001 ? roundHalfEven(macroPctMap[r.index]) : 0;
        macroStr = `(${String(pct).padStart(2, " ")}%)`;
      }
      const recStr = `${fmtNum(r.recommended, 1).padStart(9, " ")} ${escRtf(rtfUnit(r.unit))}`;
      const rng = use123058 && rangeTag[r.index] ? rangeTag[r.index] : "";
      const pctStr = `${String(roundHalfEven(r.pctOfRec)).padStart(5, " ")} % `;
      lines.push(`${escRtf(r.name)}\\tab ${valStr}${macroStr}\\tab ${recStr}${rng}\\tab ${pctStr}\\par `);
    } else {
      lines.push(`${escRtf(r.name)}\\tab ${valStr}\\tab -\\tab -\\par `);
    }
  }
  return lines.join("");
}

export function buildRtfFromSections(sections) {
  const lines = [`${RTF_A4_PREAMBLE}\\pard\\f0\\fs24 `];
  for (const sec of sections) {
    if (sec.title) lines.push(`\\f0\\fs30\\b ${escRtf(sec.title)}\\b0\\fs24\\par\\par `);
    if (sec.subtitle) lines.push(`\\f0\\fs24 ${escRtf(sec.subtitle)}\\par `);
    const tabSpec = sec.tabStops || "\\tqc\\tx4500\\tqc\\tx6800\\tqc\\tx8600 ";
    if (sec.headers?.length) {
      lines.push(`${tabSpec}${sec.headers.map(escRtf).join("\\tab ")} \\par\\pard ${RTF_RULE_US78}\\par `);
    }
    const rowTabs = sec.rowTabStops || "\\tql\\tx4500\\tqdec\\tx6800\\tqdec\\tx8600 ";
    if (sec.rows?.length) lines.push(rowTabs);
    for (const r of sec.rows || []) {
      lines.push(`${r.map(escRtf).join("\\tab ")}\\par `);
    }
    lines.push("\\pard\\par ");
  }
  lines.push("}");
  return lines.join("");
}

const CP1252_EXTRA = { 0x80: "€", 0x82: "‚", 0x83: "ƒ", 0x84: "„", 0x85: "…", 0x86: "†", 0x87: "‡", 0x88: "ˆ", 0x89: "‰", 0x8a: "Š", 0x8b: "‹", 0x8c: "Œ", 0x8e: "Ž", 0x91: "‘", 0x92: "’", 0x93: "“", 0x94: "”", 0x95: "•", 0x96: "–", 0x97: "—", 0x98: "˜", 0x99: "™", 0x9a: "š", 0x9b: "›", 0x9c: "œ", 0x9e: "ž", 0x9f: "Ÿ" };
const RTF_SKIP_DESTS = new Set(["fonttbl", "colortbl", "stylesheet", "info", "pict", "object", "header", "footer"]);

function parseRtfParagraphs(rtf) {
  const s = String(rtf || "");
  const paras = [];
  const stack = [];
  let skipDepth = null, ignorable = false, bold = false, sizePt = 12;
  let align = "left", tabs = [], pendingTab = "l", box = false;
  let runs = [];
  const pushText = (txt, isTab = false) => {
    if (!isTab && !txt) return;
    const prev = runs[runs.length - 1];
    if (!isTab && prev && !prev.isTab && prev.bold === bold && prev.sizePt === sizePt) {
      prev.text += txt;
    } else {
      runs.push({ text: txt, bold, sizePt, isTab });
    }
  };
  const flushPara = () => {
    paras.push({ align, tabs: tabs.slice(), box, runs });
    runs = [];
    box = false;
  };

  for (let i = 0; i < s.length; ) {
    const ch = s[i];
    if (ch === "{") {
      stack.push({ skipDepth, ignorable, bold, sizePt });
      ignorable = false;
      i++;
    } else if (ch === "}") {
      const top = stack.pop();
      if (top) ({ skipDepth, ignorable, bold, sizePt } = top);
      i++;
    } else if (ch === "\\") {
      i++;
      if (i >= s.length) break;
      const c = s[i];
      if (c === "*") {
        ignorable = true;
        i++;
      } else if (c === "'") {
        const code = parseInt(s.slice(i + 1, i + 3), 16);
        i += 3;
        if (skipDepth == null && Number.isFinite(code)) pushText(CP1252_EXTRA[code] || String.fromCharCode(code));
      } else if (c === "\\" || c === "{" || c === "}") {
        i++;
        if (skipDepth == null) pushText(c);
      } else if (c === "~") {
        i++;
        if (skipDepth == null) pushText("\u00a0");
      } else if (c === "\r" || c === "\n") {
        i++;
      } else if (/[a-zA-Z]/.test(c)) {
        const m = /^([a-zA-Z]+)(-?\d+)? ?/.exec(s.slice(i));
        const word = m[1], arg = m[2];
        i += m[0].length;
        if (skipDepth == null && (ignorable || RTF_SKIP_DESTS.has(word))) skipDepth = stack.length;
        ignorable = false;
        if (skipDepth != null) continue;
        if (word === "par" || word === "line") flushPara();
        else if (word === "tab") pushText("\t", true);
        else if (word === "pard") { tabs = []; align = "left"; pendingTab = "l"; box = false; }
        else if (word === "box") box = true;
        else if (word === "ql" || word === "qc" || word === "qr") align = word === "qc" ? "center" : word === "qr" ? "right" : "left";
        else if (word === "tql") pendingTab = "l";
        else if (word === "tqc") pendingTab = "c";
        else if (word === "tqr") pendingTab = "r";
        else if (word === "tqdec") pendingTab = "dec";
        else if (word === "tx" && arg != null) {
          const tx = Number(arg);
          if (!tabs.some((t) => t.tx === tx && t.align === pendingTab)) tabs.push({ align: pendingTab, tx });
          tabs.sort((a, b) => a.tx - b.tx);
          pendingTab = "l";
        }
        else if (word === "b") bold = arg !== "0";
        else if (word === "fs" && arg != null) sizePt = Number(arg) / 2;
      } else {
        i++;
      }
    } else if (ch === "\r" || ch === "\n") {
      i++;
    } else {
      if (skipDepth == null) pushText(ch);
      i++;
    }
  }
  if (runs.length) flushPara();
  return paras;
}

export function rtfToPlainPreview(rtf) {
  const lines = parseRtfParagraphs(rtf).map((p) => {
    const cells = [""];
    for (const r of p.runs) {
      if (r.isTab) cells.push("");
      else cells[cells.length - 1] += r.text;
    }
    if (cells.length === 1) return cells[0].trimEnd();
    let out = cells[0].replace(/\s+$/, "");
    for (let k = 1; k < cells.length; k++) {
      const tab = p.tabs[k - 1] || { align: "l", tx: k * 3000 };
      const col = Math.max(out.length + 2, Math.round(tab.tx / 95));
      const raw = cells[k].replace(/^ +/, "").replace(/\s+$/, "");
      if (tab.align === "dec") {
        const dm = /^([^.,\d]*(?:-?\d+))([.,].*)?$/.exec(raw);
        const leftW = dm ? dm[1].length : raw.length;
        const pad = Math.max(out.length + 2, col - leftW);
        out += " ".repeat(pad - out.length) + raw;
      } else if (tab.align === "r") {
        const pad = Math.max(out.length + 2, col - raw.length);
        out += " ".repeat(pad - out.length) + raw;
      } else if (tab.align === "c") {
        const pad = Math.max(out.length + 2, col - Math.floor(raw.length / 2));
        out += " ".repeat(pad - out.length) + raw;
      } else {
        const pad = Math.max(out.length + 2, col);
        out += " ".repeat(pad - out.length) + raw;
      }
    }
    return out;
  });
  return lines.join("\n").replace(/\n{4,}/g, "\n\n\n").trim();
}

const renderRtfRuns = (list) => list.map((r) => (r.bold ? `<b>${esc(r.text)}</b>` : esc(r.text))).join("");
const splitRtfCols = (p) => {
  const cols = [[]];
  for (const r of p.runs) (r.isTab ? cols.push([]) : cols[cols.length - 1].push(r));
  return cols;
};

function renderRtfPreviewHtml(rtf) {
  const renderRuns = renderRtfRuns;
  const splitCols = splitRtfCols;
  const blocks = [];
  for (const p of parseRtfParagraphs(rtf)) {
    const cols = splitCols(p);
    if (cols.length === 1) {
      blocks.push({ type: "line", p, runs: cols[0] });
    } else {
      const prev = blocks[blocks.length - 1];
      if (prev?.type === "table" && prev.ncol === cols.length && prev.rows[prev.rows.length - 1].p.box === p.box) prev.rows.push({ p, cols });
      else blocks.push({ type: "table", ncol: cols.length, rows: [{ p, cols }] });
    }
  }

  const tnrFont = "font-family:'Times New Roman',Georgia,serif;";
  return blocks.map((b) => {
    if (b.type === "line") {
      const txt = b.runs.map((r) => r.text).join("");
      if (!txt.trim()) return `<div style="${tnrFont}height:0.9em"></div>`;
      return `<div style="${tnrFont}text-align:${b.p.align};white-space:pre-wrap;overflow-wrap:break-word">${renderRuns(b.runs)}</div>`;
    }
    const hasDec = Array.from({ length: b.ncol }, (_, k) =>
      k > 0 && b.rows.some(({ p }) => p.tabs[k - 1]?.align === "dec")
    );
    const boxed = b.rows.some(({ p }) => p.box);
    const nonDec = !hasDec.some(Boolean);
    let tableWidth = "";
    if (nonDec) {
      const lastTabIdx = b.ncol - 2;
      const maxLastTx = Math.max(0, ...b.rows.map(({ p }) => (
        p.tabs[lastTabIdx]?.align === "r" ? (p.tabs[lastTabIdx]?.tx || 0) : 0
      )));
      const allRightLast = b.rows.every(({ p }) => p.tabs[lastTabIdx]?.align === "r");
      if (allRightLast && maxLastTx > 0) {
        tableWidth = `width:${Math.min(100, (maxLastTx / 9640) * 100).toFixed(2)}%;`;
      }
    }
    const tdBase = `${tnrFont}border:none;font-size:13px;line-height:1.45;white-space:pre;`;
    const cellPad = boxed ? "2px 6px" : null;
    const trs = b.rows.map(({ p, cols }) => {
      const tds = [`<td style="${tdBase}padding:${cellPad || "1px 22px 1px 0"};text-align:left;vertical-align:top">${renderRuns(cols[0])}</td>`];
      for (let k = 1; k < b.ncol; k++) {
        const tab = p.tabs[k - 1] || { align: "l" };
        const cellRuns = cols[k].map((r, ri) => (ri === 0 ? { ...r, text: r.text.replace(/^ +/, "") } : r));
        const txt = cellRuns.map((r) => r.text).join("");
        const boldWrap = (s) => (cellRuns[0]?.bold ? `<b>${s}</b>` : s);
        if (hasDec[k] && tab.align === "dec") {
          const dm = /^([^.,]*-?\d+)([.,].*)$/.exec(txt) || /^(\S+)(\s+%.*)$/.exec(txt);
          if (dm) {
            tds.push(`<td style="${tdBase}padding:${cellPad || "1px 0 1px 10px"};text-align:right">${boldWrap(esc(dm[1]))}</td><td style="${tdBase}padding:${cellPad || "1px 14px 1px 0"};text-align:left">${boldWrap(esc(dm[2]))}</td>`);
          } else {
            tds.push(`<td style="${tdBase}padding:${cellPad || "1px 0 1px 10px"};text-align:right">${renderRuns(cellRuns)}</td><td style="${tdBase}padding:${cellPad || "1px 14px 1px 0"}"></td>`);
          }
        } else {
          const al = tab.align === "c" ? "center" : tab.align === "r" ? "right" : "left";
          const cs = hasDec[k] ? ` colspan="2"` : "";
          tds.push(`<td${cs} style="${tdBase}padding:${cellPad || "1px 14px 1px 10px"};text-align:${al}">${renderRuns(cellRuns)}</td>`);
        }
      }
      return `<tr>${tds.join("")}</tr>`;
    }).join("");
    return `<table style="${tnrFont}border-collapse:collapse;border:${boxed ? "1px solid currentColor" : "none"};font-size:13px;line-height:1.45;${tableWidth}">${trs}</table>`;
  }).join("");
}

function buildWordTabHtml(rtf) {
  const pBase = "margin:0;font-family:'Times New Roman',Georgia,serif;font-size:10pt;line-height:1.45;";
  const html = parseRtfParagraphs(rtf).map((p) => {
    const cols = splitRtfCols(p);
    if (cols.length === 1) {
      const txt = cols[0].map((r) => r.text).join("");
      return txt.trim()
        ? `<p style="${pBase}text-align:${p.align}">${renderRtfRuns(cols[0])}</p>`
        : `<p style="${pBase}">&nbsp;</p>`;
    }
    const stops = cols.slice(1).map((_, idx) => {
      const t = p.tabs[idx] || { align: "l", tx: (idx + 1) * 3000 };
      const pt = ((t.tx || (idx + 1) * 3000) / 20).toFixed(1).replace(/\.0$/, "");
      return t.align === "dec" ? `decimal ${pt}pt` : t.align === "r" ? `right ${pt}pt` : t.align === "c" ? `center ${pt}pt` : `${pt}pt`;
    }).join(" ");
    const rowHtml = [
      renderRtfRuns(cols[0]),
      ...cols.slice(1).map((c) => `<span style="mso-tab-count:1">&#9;</span>${renderRtfRuns(c.map((r, ri) => (ri === 0 ? { ...r, text: r.text.replace(/^ +/, "") } : r)))}`),
    ].join("");
    return `<p style="${pBase}tab-stops:${stops}">${rowHtml}</p>`;
  }).join("");
  return html;
}

export function openRtfPreviewModal({ title = "Editor", rtfContent, outPath = "" }) {
  const plain = rtfToPlainPreview(rtfContent);
  const previewHtml = renderRtfPreviewHtml(rtfContent);
  const copyHtml = buildWordTabHtml(rtfContent);
  showModal({
    title: outPath ? `${title} - ${outPath}` : title,
    width: "780px",
    bodyHtml: `
      <div class="no-print" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:11.5px;color:var(--muted)">
        <span>${esc(outPath ? `Saved to: ${outPath}` : "RTF Preview (A4 Times New Roman)")}</span>
        <span>${state.printoutTemplate ? `Template pref: ${esc(state.printoutTemplate)}` : ""}</span>
      </div>
      <div id="rtf-prev-txt" class="modal-scroll" style="width:100%;height:420px;overflow:auto;font-family:'Times New Roman',Georgia,serif;font-size:13px;line-height:1.45;background:var(--surface);color:var(--text);border:1px solid var(--border);padding:10px 14px;border-radius:5px;user-select:text">${previewHtml}</div>`,
    buttons: [
      { label: "Copy Text", onClick: async () => {
        const isMacPlatform = /Mac|iPhone|iPad/i.test(
          typeof navigator !== "undefined" ? (navigator.platform || navigator.userAgent || "") : ""
        );
        if (isMacPlatform) {
          try {
            const ok = await invoke("copy_rtf_to_clipboard", { rtf: rtfContent, plain });
            if (ok) return;
          } catch {}
        }
        if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
          navigator.clipboard.write([new ClipboardItem({
            "text/plain": new Blob([plain], { type: "text/plain" }),
            "text/html": new Blob([copyHtml], { type: "text/html" }),
          })]).catch(() => navigator.clipboard?.writeText(plain).catch(() => {}));
        } else {
          navigator.clipboard?.writeText(plain).catch(() => {});
        }
      } },
      { label: "Save As (.rtf/.txt)...", onClick: async () => {
        try {
          const picked = await window.__TAURI__.dialog.save({
            filters: [{ name: "Rich Text Format", extensions: ["rtf"] }, { name: "Plain Text", extensions: ["txt"] }],
            defaultPath: outPath || "noname.rtf",
          });
          if (!picked) return;
          const content = picked.toLowerCase().endsWith(".txt") ? plain.replace(/\r?\n/g, "\r\n") : rtfContent;
          await invoke("save_cp1252_file", { path: picked, content });
          openMessageModal({ title: "Saved", message: `Saved report to ${picked}` });
        } catch (err) {
          openMessageModal({ title: "Save Error", message: String(err) });
        }
      }},
      { label: "Print...", onClick: () => {
        printIsolatedHtml(`<div style="font-family:'Times New Roman',Georgia,serif;font-size:13px;line-height:1.45">${previewHtml}</div>`);
      }},
      { label: "Close", primary: true, onClick: closeModal },
    ],
    onClose: () => document.getElementById("ns-print-frame")?.remove(),
  });
}

export async function openRawRtf(rtfContent, customPath, showPreview = true) {
  try {
    const outPath = await invoke("write_and_open_rtf", {
      path: customPath || state.printoutPath || "noname.rtf",
      content: rtfContent,
    });
    if (showPreview) openRtfPreviewModal({ title: "Editor", rtfContent, outPath });
    return outPath;
  } catch (err) {
    openMessageModal({ title: "RTF Output Error", message: String(err) });
    return null;
  }
}

export async function openGeneratedRtfPublic(input, customPath, showPreview = true) {
  const rtfContent = typeof input === "string" ? input : buildRtfFromSections(input);
  return openRawRtf(rtfContent, customPath, showPreview);
}

export async function openGeneratedTsvPublic(tsvContent, customPath = "excel.txt", openFile = true) {
  try {
    const args = openFile === false
      ? { path: customPath, content: tsvContent, openFile: false }
      : { path: customPath, content: tsvContent };
    return await invoke("write_and_open_tsv", args);
  } catch (err) {
    openMessageModal({ title: "Excel / TSV Output Error", message: String(err) });
    return null;
  }
}

// 0. Native System Sub-Modals (InputBox 276x131 & TMessageForm 321x194)
export function openInputBoxModal({ title, prompt, value = "", type = "text", maxLength, onOk }) {
  showModal({
    title,
    width: "310px",
    minWidth: "260px",
    footerAlign: "center",
    bodyHtml: `
      <div class="field">
        <label>${esc(prompt)}</label>
        <input id="ib-val" type="${type}" value="${esc(value)}"${maxLength ? ` maxlength="${Number(maxLength)}"` : ""} />
      </div>`,
    buttons: [
      { label: "OK", primary: true, onClick: (bd) => { const v = bd.querySelector("#ib-val").value; closeModal(); onOk?.(v); } },
      { label: "Cancel", onClick: closeModal },
    ],
    onMount: (bd) => {
      const inp = bd.querySelector("#ib-val");
      inp.focus();
      inp.select();
      inp.onkeydown = (e) => {
        if (e.key === "Enter") { e.preventDefault(); const v = inp.value; closeModal(); onOk?.(v); }
      };
    },
  });
}

const MSG_TYPE_TITLES = {
  warning: "Warning",
  error: "Error",
  information: "Information",
  confirm: "Confirm",
};

export function openMessageModal({ title, type = null, message, buttons, hideCloseX, onClose }) {
  const resolvedTitle = title ?? MSG_TYPE_TITLES[String(type ?? "").trim().toLowerCase()] ?? "Information";
  const btnLabels = Array.isArray(buttons) ? buttons.map((b) => String(b?.label ?? "").trim().toLowerCase()) : [];
  const autoHideCloseX = btnLabels.includes("yes") && btnLabels.includes("no") && !btnLabels.includes("cancel");
  const resolvedHideCloseX = hideCloseX === undefined ? autoHideCloseX : Boolean(hideCloseX);
  const btns = (buttons || [{ label: "OK", primary: true }]).map((b) => ({
    label: b.label,
    primary: b.primary,
    onClick: () => {
      if (b.onClick) {
        const top = document.getElementById("modal-root")?.lastElementChild;
        if (top) top._onClose = null;
        closeModal();
        b.onClick();
      } else {
        closeModal();
      }
    },
  }));
  showModal({
    title: resolvedTitle,
    width: "350px",
    minWidth: "280px",
    footerAlign: "center",
    hideCloseX: resolvedHideCloseX,
    bodyHtml: `<div style="line-height:1.5;white-space:pre-line">${esc(message)}</div>`,
    buttons: btns,
    onMount: (bd) => bd.querySelector(".modal-footer .btn-primary, .modal-footer button")?.focus(),
    onClose,
  });
}

// Inline Overlay ListBox2 + BitBtn1: Recipe composition (Spec 5.5 A)
export async function openRecipeCompositionModal(code) {
  document.querySelector(".inline-recipe-overlay")?._closeOv?.(false);
  document.querySelector(".inline-recipe-overlay")?.remove();
  const trimmed = String(code || "").trim();
  const pfx = trimmed.charAt(0).toUpperCase();
  if (!trimmed || (pfx !== "_" && pfx !== "X" && pfx !== "Y")) {
    document.getElementById("grid-scroll")?.focus({ preventScroll: true });
    return;
  }
  const rec = await invoke("get_recipe_composition", { code: trimmed });
  if (!rec) {
    openMessageModal({ title: "Recipe composition", message: `No composition entry found for ${trimmed} in rezepte.dat.` });
    return;
  }
  const pane = document.getElementById("grid-pane");
  if (!pane) return;
  document.querySelector(".inline-recipe-overlay")?._closeOv?.(false);
  document.querySelector(".inline-recipe-overlay")?.remove();
  const ov = document.createElement("div");
  ov.className = "inline-recipe-overlay";
  const fmtGrams = (g) => String(Number(Number(g).toFixed(4)));
  const lines = [
    "Recipe",
    rec.name ?? "",
    "",
    ...rec.ingredients.map((i) => `${fmtGrams(i.grams)} g ${i.name}`),
  ];
  ov.innerHTML = `
    <div class="inline-recipe-list">${esc(lines.join("\n"))}</div>
    <div style="display:flex;justify-content:flex-end">
      <button type="button" id="lb2-ok" class="btn-primary" style="width:75px">OK</button>
    </div>`;
  const onKey = (e) => {
    if (isModalOpen()) return;
    if (e.key === "Escape") {
      e.stopPropagation();
      e.preventDefault();
      closeOv(true);
    }
  };
  const onOutside = (e) => {
    if (isModalOpen()) return;
    if (!ov.contains(e.target)) closeOv(false);
  };
  const closeOv = (restoreFocus = true) => {
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("mousedown", onOutside, true);
    ov.remove();
    if (restoreFocus) document.getElementById("grid-scroll")?.focus({ preventScroll: true });
  };
  ov._closeOv = closeOv;
  ov.querySelector("#lb2-ok").onclick = () => closeOv(true);
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("mousedown", onOutside, true);
  pane.appendChild(ov);
  ov.querySelector("#lb2-ok").focus();
}

export async function openFoodPictureModal(code, name) {
  const c = String(code || "").trim();
  let hit = null;
  try {
    hit = c ? await invoke("find_food_picture_cmd", { code: c }) : null;
  } catch {
    hit = null;
  }
  if (Array.isArray(hit) && hit[1]) {
    const [fname, dataUrl] = hit;
    showModal({
      title: "Picture for food/recipe",
      width: "610px",
      bodyHtml: `<div style="text-align:center"><img src="${dataUrl}" alt="${esc(fname)}" style="max-width:100%;max-height:420px;border-radius:4px" /></div>`,
      buttons: [{ label: "OK", primary: true, onClick: closeModal }],
    });
    return;
  }
  openMessageModal({
    title: "Picture for food/recipe",
    message: `${c ? `${c} — ` : ""}${name || c}\n(No local image file matching ${c || "?"} found in ${state.dataDir}/bilder)`,
  });
}

export function filterFoodHits(list, query) {
  const tokens = String(query || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!tokens.length) return list;
  return list.filter((h) => {
    const code = String(h.code || "").toLowerCase();
    const name = String(h.name || "").toLowerCase();
    const syn = String(h.synonyms || "").toLowerCase();
    const rowNo = String(h.rowNo ?? "");
    return tokens.every((tok) => code.includes(tok) || name.includes(tok) || syn.includes(tok) || rowNo === tok);
  });
}

export function mapFoodRecordsToHits(records, { groupPrefix = "", displayIndices = [], kcal = true } = {}) {
  if (!Array.isArray(records)) return [];
  const pfx = String(groupPrefix || "").trim().toUpperCase();
  const kcalF32 = Math.fround(4.184);
  const out = [];
  for (let idx = 0; idx < records.length; idx++) {
    const f = records[idx];
    if (!f) continue;
    const code = String(f.code || "");
    if (pfx && !code.toUpperCase().startsWith(pfx)) continue;
    const nuts = Array.isArray(f.nutrients) ? f.nutrients : [];
    const rawE = Number(nuts[0] ?? 0);
    const energyKcal = rawE > 0 ? Math.fround(Math.fround(rawE) / kcalF32) : 0;
    const extraValues = displayIndices.map((ni) => {
      const raw = Number(nuts[ni] ?? -1);
      if (!Number.isFinite(raw) || raw < 0) return null;
      return ni === 0 && kcal ? Math.fround(Math.fround(raw) / kcalF32) : Math.fround(raw);
    });
    out.push({
      rowNo: idx + 1,
      code,
      name: String(f.name || ""),
      synonyms: String(f.synonyms || ""),
      energyKcal,
      proteinG: Math.max(0, Number(nuts[2] ?? 0)),
      fatG: Math.max(0, Number(nuts[3] ?? 0)),
      carbG: Math.max(0, Number(nuts[4] ?? 0)),
      extraValues,
      defaultPortionG: Number(f.default_portion_g ?? f.defaultPortionG ?? 0),
      portions: Array.isArray(f.portions) ? f.portions : [],
      kitchenWaste: Number(f.kitchen_waste ?? f.kitchenWaste ?? 0),
      hasPicture: Boolean(f.has_picture ?? f.hasPicture),
      sortScore: 0,
    });
  }
  return out;
}

// 1. TLebensmittelwahl (Food selection — 745x520 native toolbar: Fix + Sort + dynamic Picture)
export async function openFoodSelectModal({ initialQuery = "", groupPrefix = "", targetRow = state.activeCell.row, preloadedHits = null, onPickFood = null, preSnap = null } = {}) {
  let fixedFoodCol = false;
  let sortCol = "none";
  let queryText = initialQuery;
  let allHits = Array.isArray(preloadedHits) ? [...preloadedHits] : [];
  let hits = allHits;
  let baseLoadedUnfiltered = !Array.isArray(preloadedHits);
  let selectedIdx = 0;
  let reqSeq = 0;
  const colsMeta = state.displayIndices
    .map((ni) => state.meta[ni])
    .filter((m) => m && m.name.trim());

  const W_BLS = 74;
  const W_NO = 48;
  const W_FOOD = 220;
  const W_SYN = 170;
  const W_NUT = 78;
  const STICKY_OFFSETS = [0, W_BLS, W_BLS + W_NO];
  const TOTAL_W = W_BLS + W_NO + W_FOOD + W_SYN + colsMeta.length * W_NUT;
  const ROW_H = 26;
  const HDR_H = 28;
  const OVERSCAN = 6;
  const totalCols = 4 + colsMeta.length;
  const colGroupHtml = `<colgroup><col style="width:${W_BLS}px"/><col style="width:${W_NO}px"/><col style="width:${W_FOOD}px"/><col style="width:${W_SYN}px"/>${colsMeta.map(() => `<col style="width:${W_NUT}px"/>`).join("")}</colgroup>`;

  showModal({
    title: "Food selection",
    width: "745px",
    bodyHtml: `
      <div class="flex-row" style="justify-content:space-between">
        <div class="flex-row" style="gap:6px">
          <button type="button" id="fs-fix" tabindex="1">Fix</button>
          <button type="button" id="fs-sort" tabindex="2">Sort</button>
          <button type="button" id="fs-pic" tabindex="3" class="hidden">Picture</button>
        </div>
        <span id="fs-filter-lbl" style="font-size:11px;color:var(--muted)"></span>
      </div>
      <div class="modal-scroll" id="fs-wrap" style="max-height:60vh" tabindex="0"><table class="modal-table" id="fs-table" style="table-layout:fixed;width:${TOTAL_W}px">${colGroupHtml}<thead><tr>
        <th data-fcol="0">BLS</th><th data-fcol="1" class="num">No.</th><th data-fcol="2">Food</th><th>Synonyms</th>
        ${colsMeta.map((m, k) => `<th class="num">${esc(k === 0 && m.index === 0 ? `energy ${unitEnergyLabel()}` : `${m.short_name}${m.unit ? ` ${m.unit}` : ""}`)}</th>`).join("")}
      </tr></thead><tbody id="fs-tbody"></tbody></table></div>`,
    onMount: async (bd) => {
      const fixBtn = bd.querySelector("#fs-fix");
      const sortBtn = bd.querySelector("#fs-sort");
      const picBtn = bd.querySelector("#fs-pic");
      const lblEl = bd.querySelector("#fs-filter-lbl");
      const wrap = bd.querySelector("#fs-wrap");
      const tb = bd.querySelector("#fs-tbody");
      const modalBox = bd.querySelector(".ns-modal");

      let renderedStart = -1;
      let renderedEnd = -1;
      let lastFixed = false;
      let rafPending = false;

      const updatePicButton = () => {
        const curHit = hits[selectedIdx];
        const hasStatePic = Boolean(curHit && (
          state.pictureCodes instanceof Set
            ? state.pictureCodes.has(curHit.code)
            : Array.isArray(state.pictureCodes) && state.pictureCodes.includes(curHit.code)
        ));
        const curHasPic = Boolean(curHit && (curHit.hasPicture || hasStatePic));
        picBtn.classList.toggle("hidden", !curHasPic);
      };

      const updateHeaderSticky = () => {
        const ths = bd.querySelectorAll("#fs-table thead th[data-fcol]");
        ths.forEach((th, idx) => {
          th.classList.toggle("sticky-col", fixedFoodCol);
          th.style.left = fixedFoodCol ? `${STICKY_OFFSETS[idx]}px` : "";
        });
      };

      const updateRowStickyInPlace = () => {
        tb.querySelectorAll("tr[data-idx]").forEach((tr) => {
          [0, 1, 2].forEach((idx) => {
            const td = tr.children[idx];
            if (!td) return;
            td.classList.toggle("sticky-col", fixedFoodCol);
            td.style.left = fixedFoodCol ? `${STICKY_OFFSETS[idx]}px` : "";
          });
        });
      };

      const updateSelectionInPlace = (prevIdx, nextIdx) => {
        const prevTr = tb.querySelector(`tr[data-idx="${prevIdx}"]`) || tb.querySelector("tr.selected");
        if (prevTr) prevTr.classList.remove("selected");
        const nextTr = tb.querySelector(`tr[data-idx="${nextIdx}"]`);
        if (nextTr) nextTr.classList.add("selected");
        updatePicButton();
      };

      const calcWindow = () => {
        const viewH = wrap.clientHeight > 60 ? wrap.clientHeight : Math.round(window.innerHeight * 0.6);
        const start = Math.max(0, Math.floor(wrap.scrollTop / ROW_H) - OVERSCAN);
        const end = Math.min(hits.length, Math.ceil((wrap.scrollTop + viewH) / ROW_H) + OVERSCAN);
        return [start, end];
      };

      const ensureSelectedVisible = () => {
        const rowTop = selectedIdx * ROW_H;
        const rowBot = rowTop + ROW_H;
        const viewH = Math.max(ROW_H, (wrap.clientHeight || Math.round(window.innerHeight * 0.6)) - HDR_H);
        if (rowTop < wrap.scrollTop) {
          wrap.scrollTop = rowTop;
        } else if (rowBot > wrap.scrollTop + viewH) {
          wrap.scrollTop = rowBot - viewH;
        }
      };

      const renderRowHtml = (i) => {
        const h = hits[i];
        const stickyCls = fixedFoodCol ? "sticky-col" : "";
        const s0 = fixedFoodCol ? ` style="left:${STICKY_OFFSETS[0]}px"` : "";
        const s1 = fixedFoodCol ? ` style="left:${STICKY_OFFSETS[1]}px"` : "";
        const s2 = fixedFoodCol ? ` style="left:${STICKY_OFFSETS[2]}px"` : "";
        const c0Cls = stickyCls ? ` class="${stickyCls}"` : "";
        const c1Cls = stickyCls ? ` class="num ${stickyCls}"` : ' class="num"';
        const c2Cls = stickyCls ? ` class="${stickyCls}"` : "";
        const syn = h.synonyms || "";
        const valsHtml = (h.extraValues || [])
          .map((v) => `<td class="num">${v != null && Number.isFinite(v) && v >= 0 ? formatNative(v, 1) : ""}</td>`)
          .join("");
        return `<tr data-idx="${i}"${i === selectedIdx ? ' class="selected"' : ""}>` +
          `<td${c0Cls}${s0}><code>${esc(h.code)}</code></td>` +
          `<td${c1Cls}${s1}>${h.rowNo}</td>` +
          `<td${c2Cls}${s2} title="${esc(h.name)}">${esc(h.name)}</td>` +
          `<td title="${esc(syn)}">${esc(syn)}</td>` +
          `${valsHtml}</tr>`;
      };

      const renderVirtualWindow = (force = false) => {
        if (force) {
          const gMatch = (state.groups || FOOD_GROUPS).find(([p]) => p === groupPrefix);
          lblEl.textContent = `${queryText ? `Filter: "${queryText}"` : groupPrefix ? `Group: (${groupPrefix}) ${gMatch ? gMatch[1] : ""}` : "All foods"} · ${hits.length} items`;
          updateHeaderSticky();
        }
        if (!hits.length) {
          renderedStart = -1;
          renderedEnd = -1;
          lastFixed = fixedFoodCol;
          picBtn.classList.add("hidden");
          tb.innerHTML = `<tr><td colspan="${totalCols}" style="text-align:center;color:var(--muted)">No food found! Please try less letters, no capitals or different writing.</td></tr>`;
          return;
        }
        const [start, end] = calcWindow();
        if (!force && start === renderedStart && end === renderedEnd && fixedFoodCol === lastFixed) {
          return;
        }
        renderedStart = start;
        renderedEnd = end;
        lastFixed = fixedFoodCol;

        const parts = [];
        const topH = start * ROW_H;
        const botH = Math.max(0, (hits.length - end) * ROW_H);
        if (topH > 0) parts.push(`<tr class="fs-spacer"><td colspan="${totalCols}" style="height:${topH}px"></td></tr>`);
        for (let i = start; i < end; i++) parts.push(renderRowHtml(i));
        if (botH > 0) parts.push(`<tr class="fs-spacer"><td colspan="${totalCols}" style="height:${botH}px"></td></tr>`);
        tb.innerHTML = parts.join("");
        updatePicButton();
      };

      const selectRow = (nextIdx, scrollIntoView = false) => {
        if (!hits.length) return;
        const clamped = Math.max(0, Math.min(hits.length - 1, nextIdx));
        const prevIdx = selectedIdx;
        selectedIdx = clamped;
        if (scrollIntoView) ensureSelectedVisible();
        const [needStart, needEnd] = calcWindow();
        if (selectedIdx >= renderedStart && selectedIdx < renderedEnd && needStart === renderedStart && needEnd === renderedEnd) {
          updateSelectionInPlace(prevIdx, selectedIdx);
        } else {
          renderVirtualWindow(false);
        }
      };

      tb.addEventListener("click", (e) => {
        const tr = e.target.closest("tr[data-idx]");
        if (!tr) return;
        const idx = Number(tr.dataset.idx);
        if (Number.isFinite(idx)) selectRow(idx, false);
      });

      tb.addEventListener("dblclick", (e) => {
        const tr = e.target.closest("tr[data-idx]");
        if (!tr) return;
        const idx = Number(tr.dataset.idx);
        if (Number.isFinite(idx) && hits[idx]) pickHit(hits[idx]);
      });

      wrap.addEventListener("scroll", () => {
        if (rafPending) return;
        rafPending = true;
        requestAnimationFrame(() => {
          rafPending = false;
          renderVirtualWindow(false);
        });
      }, { passive: true });

      const handleListNavKey = (e) => {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          if (hits.length) selectRow(selectedIdx + 1, true);
          return true;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          if (hits.length) selectRow(selectedIdx - 1, true);
          return true;
        }
        if (e.key === "PageDown") {
          e.preventDefault();
          if (hits.length) selectRow(selectedIdx + 10, true);
          return true;
        }
        if (e.key === "PageUp") {
          e.preventDefault();
          if (hits.length) selectRow(selectedIdx - 10, true);
          return true;
        }
        if (e.key === "Enter" && hits[selectedIdx]) {
          e.preventDefault();
          pickHit(hits[selectedIdx]);
          return true;
        }
        return false;
      };

      const sortAllHitsInPlace = () => {
        if (sortCol === "name") {
          allHits.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
        } else if (sortCol === "energy") {
          allHits.sort((a, b) => (b.energyKcal ?? 0) - (a.energyKcal ?? 0));
        } else {
          allHits.sort((a, b) => (a.rowNo ?? 0) - (b.rowNo ?? 0));
        }
      };

      const applyFilterOnly = () => {
        hits = filterFoodHits(allHits, queryText);
        selectedIdx = 0;
        wrap.scrollTop = 0;
        renderedStart = -1;
        renderedEnd = -1;
        renderVirtualWindow(true);
        searchBar.setCount(hits.length, allHits.length);
      };

      const loadFullBase = async () => {
        const seq = ++reqSeq;
        let mapped;
        try {
          const allRecords = await invoke("get_all_foods_cmd");
          mapped = mapFoodRecordsToHits(allRecords, {
            groupPrefix,
            displayIndices: colsMeta.map((m) => m.index),
            kcal: state.kcal,
          });
        } catch {
          mapped = await invoke("search_foods_advanced_cmd", {
            query: "",
            groupPrefixes: groupPrefix ? [groupPrefix] : [],
            criteria: [],
            useNormalPortion: false,
            kcal: state.kcal,
            displayIndices: colsMeta.map((m) => m.index),
            sortMode: sortCol,
            limit: 2000,
          });
        }
        if (seq !== reqSeq || !bd.isConnected) return false;
        allHits = Array.isArray(mapped) ? mapped : [];
        baseLoadedUnfiltered = true;
        return true;
      };

      const searchBar = attachModalSearchBar(bd, {
        placeholder: "Cari nama makanan, kode BLS, atau sinonim...",
        debounceMs: 35,
        onKeyDown: (e) => { handleListNavKey(e); },
        onSearch: async (q) => {
          queryText = q;
          const initNorm = String(initialQuery || "").trim().toLowerCase();
          const qNorm = String(q || "").trim().toLowerCase();
          if (!baseLoadedUnfiltered && (!initNorm || !qNorm.includes(initNorm))) {
            const ok = await loadFullBase();
            if (!ok) return;
            sortAllHitsInPlace();
          }
          applyFilterOnly();
        },
      });

      sortBtn.onclick = () => {
        sortCol = sortCol === "none" ? "name" : sortCol === "name" ? "energy" : "none";
        sortBtn.textContent = sortCol === "none" ? "Sort" : `Sort (${sortCol})`;
        sortAllHitsInPlace();
        applyFilterOnly();
      };
      fixBtn.onclick = () => {
        fixedFoodCol = !fixedFoodCol;
        fixBtn.textContent = fixedFoodCol ? "Unfix" : "Fix";
        lastFixed = fixedFoodCol;
        updateHeaderSticky();
        updateRowStickyInPlace();
      };
      picBtn.onclick = async () => {
        const cur = hits[selectedIdx];
        if (cur) await openFoodPictureModal(cur.code, cur.name);
      };
      modalBox.tabIndex = -1;
      modalBox.onkeydown = (e) => {
        if (e.target === searchBar.input) return;
        if (handleListNavKey(e)) return;
        if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
          e.preventDefault();
          const ch = e.key.toLowerCase();
          const nxt = hits.findIndex((h, idx) => idx > selectedIdx && h.name.toLowerCase().startsWith(ch));
          const wrapIdx = nxt >= 0 ? nxt : hits.findIndex((h) => h.name.toLowerCase().startsWith(ch));
          if (wrapIdx >= 0) selectRow(wrapIdx, true);
        }
      };
      searchBar.input.focus();
      if (preloadedHits) {
        if (initialQuery) {
          searchBar.setQuery(initialQuery, false);
          searchBar.input.select();
        }
        renderVirtualWindow(true);
        searchBar.setCount(hits.length, allHits.length);
      } else {
        const ok = await loadFullBase();
        if (ok) {
          sortAllHitsInPlace();
          applyFilterOnly();
          if (bd.isConnected && document.activeElement !== fixBtn && document.activeElement !== sortBtn) {
            searchBar.input.focus();
          }
        }
      }
    },
  });

  function pickHit(h) {
    if (!h) return;
    closeModal();
    if (onPickFood) { onPickFood(h); return; }
    commitMutation((s) => {
      const isFfq = /(?:^|[\\/])foodfreq\.dat$/i.test(String(s.currentFilePath || ""));
      const defG = h.defaultPortionG > 0 ? h.defaultPortionG : 100;
      const curG = isFfq ? 0 : (s.rows[targetRow]?.kind === "food" && s.rows[targetRow].grams > 0 ? s.rows[targetRow].grams : defG);
      const amtCol = document.querySelector('#grid-head th[data-key="amount"]')?.dataset.col;
      s.rows[targetRow] = {
        kind: "food",
        code: h.code,
        name: isFfq ? `${h.name} (${roundHalfEven(h.defaultPortionG || 0)} g)` : h.name,
        grams: curG,
        portion: "",
        gramsText: null,
        meal: s.rows[targetRow]?.meal || "BREAKFAST",
      };
      if (amtCol != null) s.activeCell = { row: targetRow, col: Number(amtCol) };
    }, preSnap ? { preSnap } : null);
  }
}

// 2. TPortionen (Selection of portions — 401x350 native split + TPortionSize sub-modal)
// Native TPortionSize weights extracted from nutrisurvey.exe (0x57e9a8): 5 reference groups x 6 weights
const PORTION_PIC_GROUPS = [
  { label: "Rolls / Bread", weights: [20, 40, 80, 50, 100, 200] },
  { label: "Cheese / Slices", weights: [50, 100, 200, 50, 100, 200] },
  { label: "Sides / Veg", weights: [50, 150, 250, 100, 200, 300] },
  { label: "Main / Meat", weights: [50, 200, 350, 50, 100, 200] },
  { label: "Soup / Drink", weights: [50, 150, 250, 50, 100, 200] },
];
const PORTION_GRID_ROWS = 12;

function portionShapeSvg(idx, grams, maxG) {
  const ratio = Math.max(0.28, Math.min(1, grams / Math.max(1, maxG)));
  const r = Math.round(14 + ratio * 22);
  const barW = Math.round(20 + ratio * 52);
  if (idx < 3) {
    return `<svg width="84" height="68" viewBox="0 0 84 68" aria-hidden="true">
      <circle cx="42" cy="34" r="30" fill="none" stroke="var(--border-strong)" stroke-width="1.5"/>
      <circle cx="42" cy="34" r="${r}" fill="var(--accent-soft)" stroke="var(--accent)" stroke-width="1.5"/>
    </svg>`;
  }
  return `<svg width="84" height="68" viewBox="0 0 84 68" aria-hidden="true">
    <rect x="8" y="16" width="68" height="36" rx="5" fill="none" stroke="var(--border-strong)" stroke-width="1.5"/>
    <rect x="${Math.round((84 - barW) / 2)}" y="${Math.round(34 - (10 + ratio * 14) / 2)}" width="${barW}" height="${Math.round(10 + ratio * 14)}" rx="3" fill="var(--accent-soft)" stroke="var(--accent)" stroke-width="1.5"/>
  </svg>`;
}

function openPortionPicturesModal({ onSelectGrams } = {}) {
  let groupIdx = 0;
  const thumbHtml = PORTION_PIC_GROUPS.map((g, i) => `
    <button type="button" class="portionsize-thumb-pair${i === 0 ? " active" : ""}" data-pg="${i}" title="${esc(g.label)}">
      <div class="portionsize-thumb">${esc(g.weights[0])}g</div>
      <div class="portionsize-thumb">${esc(g.weights[3])}g</div>
    </button>`).join("");

  showModal({
    title: "Portionsbilder",
    width: "617px",
    bodyHtml: `
      <div class="portionsize-layout">
        <div class="portionsize-main" id="ps-main"></div>
        <div class="dlg-col">
          <div class="portionsize-thumbs" id="ps-thumbs">${thumbHtml}</div>
          <button type="button" id="ps-ok" class="btn-primary" style="margin-top:auto">OK</button>
        </div>
      </div>`,
    onMount: (bd) => {
      const mainEl = bd.querySelector("#ps-main");
      const renderGroup = () => {
        const grp = PORTION_PIC_GROUPS[groupIdx];
        const maxG = Math.max(...grp.weights);
        mainEl.innerHTML = grp.weights.map((w, i) => `
          <div class="portionsize-card" data-grams="${w}" role="button" tabindex="0">
            <div class="portionsize-slot">${portionShapeSvg(i, w, maxG)}</div>
            <div class="portionsize-cap">${w} g</div>
          </div>`).join("");
        mainEl.querySelectorAll(".portionsize-card").forEach((card) => {
          const pick = () => {
            const g = parseInt(card.dataset.grams, 10);
            closeModal();
            onSelectGrams?.(g);
          };
          card.onclick = pick;
          card.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } };
        });
        bd.querySelectorAll(".portionsize-thumb-pair").forEach((pair) => {
          pair.classList.toggle("active", parseInt(pair.dataset.pg, 10) === groupIdx);
        });
      };
      bd.querySelectorAll(".portionsize-thumb-pair").forEach((pair) => {
        pair.onclick = () => { groupIdx = parseInt(pair.dataset.pg, 10); renderGroup(); };
      });
      renderGroup();
      bd.querySelector("#ps-ok").onclick = closeModal;
    },
  });
}

export async function openPortionsModal(targetRow = state.activeCell.row, { hideFrequency = false, foodCode = null, onApplyGrams = null } = {}) {
  const row = foodCode ? { kind: "food", code: foodCode } : state.rows[targetRow];
  if (!row || row.kind !== "food") return;
  let foodMeta = !foodCode ? state.workspaceResult?.selectedFood : null;
  if (!foodMeta || foodMeta.code !== row.code) {
    const res = await invoke("search_foods_advanced_cmd", {
      query: row.code, groupPrefixes: [], criteria: [], useNormalPortion: false, limit: 10,
    });
    const f = res.find((x) => x.code === row.code);
    foodMeta = f ? { code: f.code, name: f.name, defaultPortionG: f.defaultPortionG, portions: f.portions, kitchenWaste: f.kitchenWaste } : null;
  }
  const opts = [];
  if (foodMeta?.defaultPortionG > 0) opts.push({ label: "Standard portion:", grams: foodMeta.defaultPortionG });
  if (foodMeta?.portions?.length) opts.push(...foodMeta.portions.map((p) => ({ label: p.label, grams: p.grams })));
  const wastePct = foodMeta?.kitchenWaste ?? 0;

  let sel = 0;

  showModal({
    title: "Selection of portions",
    width: "430px",
    bodyHtml: `
      <div class="dlg-split" style="align-items:stretch">
        <div class="modal-scroll" id="po-grid-wrap" style="flex:1;min-height:316px;max-height:348px" tabindex="1">
          <table class="modal-table po-table"><thead><tr><th style="width:200px">Portion size</th><th class="num" style="width:50px">  g</th></tr></thead>
          <tbody id="po-tbody"></tbody></table>
        </div>
        <div class="dlg-col" style="width:142px;flex-shrink:0">
          <div class="po-freq-group" style="${hideFrequency ? "display:none;" : ""}">
            <label class="dlg-radio"><input type="radio" name="po-freq" value="1" tabindex="5" checked /> daily</label>
            <label class="dlg-radio"><input type="radio" name="po-freq" value="7" tabindex="6" /> weekly</label>
            <label class="dlg-radio"><input type="radio" name="po-freq" value="30" tabindex="7" /> monthly</label>
          </div>
          <fieldset class="dlg-groupbox" style="padding:6px">
            <legend>Factor</legend>
            <div class="factor-keypad" id="po-factors">${[1,2,3,4,5,6,7,8,9].map((n) => `<button type="button" data-f="${n}" tabindex="-1">${n}</button>`).join("")}</div>
          </fieldset>
          <div class="dlg-vbtns" style="margin-top:auto">
            <button type="button" id="po-other-btn" tabindex="8">other amount</button>
            <input id="po-other" type="text" tabindex="9" value="" aria-label="other amount" style="width:100%" />
            <button type="button" id="po-pic-btn" tabindex="2">Pictures</button>
            <button type="button" id="po-cancel" tabindex="3">Cancel</button>
            <button type="button" id="po-ok" class="btn-primary" tabindex="4">OK</button>
          </div>
        </div>
      </div>`,
    onMount: (bd) => {
      const gridWrap = bd.querySelector("#po-grid-wrap");
      const tb = bd.querySelector("#po-tbody");
      const otherBtn = bd.querySelector("#po-other-btn");
      const otherInp = bd.querySelector("#po-other");

      const buildGridRows = () => {
        const rows = opts.map((o) => {
          const g = roundHalfUp(Math.fround(o.grams));
          return { label: o.label, gramsText: String(g), grams: g };
        });
        if (wastePct > 0) {
          rows.push({ label: "", gramsText: "", grams: 0, isStatic: true }); // Native separator before Kitchen waste (*PTR_DAT_0057ee00 + 1)
          rows.push({ label: "Kitchen waste", gramsText: String(roundHalfUp(Math.fround(wastePct))), grams: 0, isStatic: true });
        }
        while (rows.length < PORTION_GRID_ROWS) rows.push({ label: "", gramsText: "", grams: 0, isStatic: true });
        return rows;
      };
      let gridRows = buildGridRows();

      const freqDiv = () => hideFrequency ? 1 : parseInt(bd.querySelector('input[name="po-freq"]:checked')?.value || "1", 10);
      // Native Edit1 uses StrToInt (integer grams directly; invalid/non-positive avoids NaN write)
      const parseEditGrams = () => {
        const raw = otherInp.value.trim();
        if (!raw) return null;
        if (!/^\d+$/.test(raw)) return NaN;
        const n = parseInt(raw, 10);
        return Number.isFinite(n) && n > 0 && n <= 65535 ? n : NaN;
      };

      const finishWriteback = (grams, portionText) => {
        closeModal();
        if (onApplyGrams) {
          onApplyGrams(grams, portionText);
          return;
        }
        commitMutation((s) => {
          s.rows[targetRow].grams = grams;
          s.rows[targetRow].gramsText = null;
          s.rows[targetRow].portion = portionText;
          s.activeCell = { row: Math.min(MIN_GRID_ROWS - 1, targetRow + 1), col: s.showCodeCol ? 2 : 1 };
          s.selectionRange = null;
        });
      };

      const applyOkOrDblClick = () => {
        const editG = parseEditGrams();
        if (editG !== null) {
          if (Number.isNaN(editG)) return;
          finishWriteback(editG, "");
          return;
        }
        const cur = gridRows[sel];
        if (!cur || cur.isStatic || !Number.isFinite(cur.grams) || cur.grams <= 0) {
          closeModal();
          return;
        }
        finishWriteback(cur.grams, `1 ${cur.label}`);
      };

      const applyFactor = (factor) => {
        const editG = parseEditGrams();
        if (Number.isNaN(editG)) return;
        const cur = gridRows[sel];
        const base = editG !== null ? editG : (cur && !cur.isStatic && cur.grams > 0 ? cur.grams : 0);
        if (!base) {
          closeModal();
          return;
        }
        const div = freqDiv();
        const raw = factor * base;
        const g = div > 1 ? roundHalfUp(Math.fround(raw / div)) : raw;
        if (!Number.isFinite(g) || g <= 0) {
          closeModal();
          return;
        }
        const pTxt = div > 1 || !cur?.label || cur.isStatic ? "" : `${factor} ${cur.label}`;
        finishWriteback(g, pTxt);
      };

      const render = () => {
        gridRows = buildGridRows();
        if (sel >= gridRows.length) sel = Math.max(0, gridRows.length - 1);
        tb.innerHTML = "";
        gridRows.forEach((r, i) => {
          const tr = document.createElement("tr");
          if (r.isStatic) tr.className = r.label ? "po-row-static" : "po-row-static po-empty";
          if (i === sel) tr.classList.add("selected");
          tr.innerHTML = `<td>${esc(r.label)}</td><td class="num">${esc(r.gramsText)}</td>`;
          tr.onclick = () => { sel = i; render(); };
          tr.ondblclick = () => { sel = i; applyOkOrDblClick(); };
          tb.appendChild(tr);
        });
      };

      render();

      bd.querySelectorAll('input[name="po-freq"]').forEach((r) => {
        r.onchange = () => gridWrap.focus();
      });
      bd.querySelectorAll("#po-factors button").forEach((b) => {
        b.onclick = () => applyFactor(parseInt(b.dataset.f, 10));
      });
      otherBtn.onclick = () => otherInp.focus();
      bd.querySelector("#po-pic-btn").onclick = () => openPortionPicturesModal({
        onSelectGrams: (g) => {
          const stdIdx = opts.findIndex((o) => o.label === "Standard portion:");
          if (stdIdx >= 0) {
            opts[stdIdx].grams = g;
            sel = stdIdx;
          } else {
            opts.unshift({ label: "Standard portion:", grams: g });
            sel = 0;
          }
          render();
          gridWrap.focus();
        },
      });
      bd.querySelector("#po-cancel").onclick = closeModal;
      bd.querySelector("#po-ok").onclick = applyOkOrDblClick;

      const modalBox = bd.querySelector(".ns-modal");
      modalBox.tabIndex = -1;
      gridWrap.focus();
      modalBox.onkeydown = (e) => {
        if (bd.contains(document.activeElement) && document.activeElement.id === "po-other") {
          if (e.key === "Enter") { e.preventDefault(); applyOkOrDblClick(); }
          return;
        }
        if (document.activeElement?.tagName === "BUTTON" && e.key === "Enter") return;
        if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key >= "1" && e.key <= "9") {
          e.preventDefault();
          applyFactor(parseInt(e.key, 10));
        }
        else if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(gridRows.length - 1, sel + 1); render(); }
        else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(0, sel - 1); render(); }
        else if (e.key === "Enter") { e.preventDefault(); applyOkOrDblClick(); }
      };
    },
  });
}

// 3. TUberschriften (Headings — 321x169 native left ListBox + right vertical OK / Cancel)
export function openHeadingsModal(targetRow = state.activeCell.row) {
  if (!state.loaded) return;
  let sel = state.headings.length ? 0 : -1;
  const resolvedRow = state.selectionRange ? selectedRowRange()[0] : targetRow;
  showModal({
    title: "Headings",
    width: "340px",
    bodyHtml: `
      <div class="dlg-split">
        <div class="modal-scroll" style="flex:1;max-height:175px" tabindex="1">
          <table class="modal-table"><tbody id="hd-tbody"></tbody></table>
        </div>
        <div class="dlg-vbtns" style="width:92px">
          <button type="button" id="hd-ok" class="btn-primary" tabindex="2">OK</button>
          <button type="button" id="hd-cancel" tabindex="3">Cancel</button>
        </div>
      </div>`,
    onMount: (bd) => {
      const tb = bd.querySelector("#hd-tbody");
      const apply = (txt) => {
        const h = String(txt ?? "").trim();
        if (!h) return;
        const maxIdx = Math.max(0, state.rows.length - 1);
        const targetIndex = Number.isInteger(resolvedRow)
          ? Math.max(0, Math.min(resolvedRow, maxIdx, MIN_GRID_ROWS - 1))
          : 0;
        closeModal();
        // Insert heading above active row (never overwrite) and keep cursor anchored to shifted row
        commitMutation((s) => {
          s.rows.splice(targetIndex, 0, { kind: "heading", code: "", name: h, grams: 0, portion: "", gramsText: null, meal: h });
          const nextRow = Math.min(MIN_GRID_ROWS - 1, targetIndex + 1);
          s.activeCell = { row: nextRow, col: s.activeCell.col };
          s.selectionRange = null;
        });
      };
      const applySelected = () => {
        if (sel >= 0 && state.headings[sel]) apply(state.headings[sel]);
      };
      const render = () => {
        tb.innerHTML = "";
        let selTr = null;
        state.headings.forEach((h, i) => {
          const tr = document.createElement("tr");
          if (i === sel) {
            tr.classList.add("selected");
            selTr = tr;
          }
          tr.innerHTML = `<td>${esc(h)}</td>`;
          tr.onclick = () => { sel = i; render(); };
          tr.ondblclick = () => apply(h);
          tb.appendChild(tr);
        });
        selTr?.scrollIntoView?.({ block: "nearest" });
      };
      render();
      bd.querySelector("#hd-ok").onclick = applySelected;
      bd.querySelector("#hd-cancel").onclick = closeModal;
      const modalBox = bd.querySelector(".ns-modal");
      modalBox.tabIndex = -1;
      modalBox.focus();
      modalBox.onkeydown = (e) => {
        if (e.key === "ArrowDown") {
          if (!state.headings.length) return;
          e.preventDefault();
          sel = Math.min(state.headings.length - 1, sel + 1);
          render();
        } else if (e.key === "ArrowUp") {
          if (!state.headings.length) return;
          e.preventDefault();
          sel = Math.max(0, sel - 1);
          render();
        } else if (e.key === "Enter") {
          if (e.target?.closest?.("button")) return;
          e.preventDefault();
          applySelected();
        }
      };
    },
  });
}

// 4. TSearch (Food search — 634x496 native 2-col: Left 24 Food Groups + 2 CheckBoxes, Right Criteria Grid + Amount TrackBar1)
export function openFoodSearchModal() {
  if (!state.loaded) return;
  const activeMeta = state.displayIndices.map((ni) => state.meta[ni]).filter((m) => m && m.name.trim());
  const selectedGroups = new Set();
  const criteriaState = new Map(); // ni -> { op: "", amount: "" }
  let groupStats = state.nutrientStats.map((s) => [s?.[0] ?? 0, s?.[1] ?? 0]);
  let activeCritIdx = activeMeta[0]?.index ?? 0;

  const activeMaxVal = (ni) => {
    const raw = groupStats[ni]?.[0] ?? 0;
    return ni === 0 && state.kcal ? Math.fround(Number(raw)) / 4.184 : Math.fround(Number(raw));
  };
  const decForNutrient = (ni) => (state.meta[ni]?.decimals === 0 ? 0 : activeMaxVal(ni) >= 10 ? 1 : 2);

  showModal({
    title: "Food search",
    width: "670px",
    helpTopic: 14,
    footerAlign: "between",
    bodyHtml: `
      <div class="flex-row" style="justify-content:space-between;flex-wrap:nowrap;gap:8px">
        <span style="font-size:12px">Please select in the column Crit. for the desired nutrient the criterium (&lt;, &gt;, =, density)</span>
      </div>
      <div class="flex-row" style="justify-content:flex-end;gap:8px">
        <span style="font-size:11.5px;color:var(--muted)">and then the amount: <b id="ts-tb-val">0</b></span>
        <input id="ts-trackbar" type="range" min="0" max="10000" value="0" tabindex="3" style="width:150px" />
      </div>
      <div class="dlg-split" style="max-height:50vh">
        <div class="dlg-col" style="width:210px;flex-shrink:0">
          <div style="font-weight:600;font-size:12px">Food groups</div>
          <div class="cn-list" id="ts-grps" style="max-height:none;min-height:240px;flex:1" tabindex="1"></div>
        </div>
        <div class="modal-scroll" style="flex:1;max-height:none" tabindex="2">
          <table class="modal-table"><thead><tr>
            <th>Nutrient</th><th class="num">       max</th><th class="num">        Ø</th><th>Cond.</th><th class="num">Amount</th>
          </tr></thead><tbody id="ts-crit-tb"></tbody></table>
        </div>
      </div>
      <div class="dlg-col" style="gap:4px">
        <label class="dlg-radio"><input id="ts-portion" type="checkbox" tabindex="7" /> Calculating values for normal portion</label>
        <label class="dlg-radio"><input id="ts-bygrp" type="checkbox" tabindex="8" /> Sorting results according to food groups</label>
      </div>`,
    buttons: [
      { label: "Reset", left: true, tabindex: 9, onClick: async (bd) => {
        selectedGroups.clear();
        criteriaState.clear();
        activeCritIdx = activeMeta[0]?.index ?? 0;
        bd.querySelector("#ts-trackbar").value = "0";
        bd.querySelector("#ts-tb-val").textContent = "0";
        bd.querySelector("#ts-portion").checked = false;
        bd.querySelector("#ts-bygrp").checked = false;
        groupStats = state.nutrientStats.map((s) => [s?.[0] ?? 0, s?.[1] ?? 0]);
        bd.dispatchEvent(new CustomEvent("ts-rerender"));
      }},
      { label: "Help", tabindex: 4, onClick: () => openHelpModal("contents", 14) },
      { label: "Cancel", tabindex: 5, onClick: closeModal },
      { label: "OK", primary: true, tabindex: 6, onClick: (bd) => bd.dispatchEvent(new CustomEvent("ts-run")) },
    ],
    onMount: (bd) => {
      const grpEl = bd.querySelector("#ts-grps");
      const tbEl = bd.querySelector("#ts-crit-tb");
      const portionEl = bd.querySelector("#ts-portion");
      const byGrpEl = bd.querySelector("#ts-bygrp");
      const tbBar = bd.querySelector("#ts-trackbar");
      const tbLbl = bd.querySelector("#ts-tb-val");
      const groups = state.groups?.length ? state.groups : FOOD_GROUPS;

      const refreshStats = async () => {
        try {
          groupStats = await invoke("compute_nutrient_stats_for_groups_cmd", {
            groupPrefixes: Array.from(selectedGroups),
          });
        } catch {
          groupStats = state.nutrientStats.map((s) => [s?.[0] ?? 0, s?.[1] ?? 0]);
        }
        renderCriteria();
      };

      const renderGroups = () => {
        grpEl.innerHTML = "";
        groups.forEach(([pfx, nm]) => {
          const div = document.createElement("div");
          div.className = `cn-item${selectedGroups.has(pfx) ? " selected" : ""}`;
          div.innerHTML = `<span>(${esc(pfx)}) ${esc(nm)}</span>`;
          div.onclick = () => {
            if (selectedGroups.has(pfx)) selectedGroups.delete(pfx);
            else selectedGroups.add(pfx);
            renderGroups();
            refreshStats();
          };
          grpEl.appendChild(div);
        });
      };

      const runSearch = async (mode, criteria) => {
        let hits;
        try {
          hits = await invoke("search_foods_nutrients_cmd", {
            mode,
            groupPrefixes: Array.from(selectedGroups),
            criteria,
            useNormalPortion: portionEl.checked,
            kcal: state.kcal,
          });
        } catch (err) {
          openMessageModal({ title: "Food search", message: String(err) });
          return;
        }
        const eUnit = unitEnergyLabel();
        const sortByGroup = byGrpEl.checked;
        const formatRowLine = (h) => {
          if (mode === "d") {
            const c = criteria[0];
            const m = state.meta[c.nutrientIndex];
            const u = m?.unit || "";
            const dec = decForNutrient(c.nutrientIndex);
            return `${escRtf(h.name)}\\tab ${f32RoundHalfEven(h.values[0], dec)} ${escRtf(u)}/1000 ${escRtf(eUnit)}\\tab ${f32RoundHalfEven(h.values[1], dec)} ${escRtf(u)}/100 g\\par `;
          }
          if (mode === "=") {
            return `\\tab ${f32RoundHalfEven(h.values[0], 0)} g\\tab  ${escRtf(h.name)}\\tab  ${f32RoundHalfEven(h.energy100g, 0)} ${escRtf(eUnit)}/100 g\\par `;
          }
          if (mode === "e") {
            const c = criteria[0];
            const m = state.meta[c.nutrientIndex];
            const u = c.nutrientIndex === 0 ? eUnit : (m?.unit || "");
            const dec = decForNutrient(c.nutrientIndex);
            const pTag = portionEl.checked ? ` (${h.portionG > 0 ? f32RoundHalfEven(h.portionG, 0) : "100"} g)` : "";
            const tail = c.nutrientIndex === 0 ? "" : `\\tab ${f32RoundHalfEven(h.energy100g, 0)} ${escRtf(eUnit)}/100 g`;
            return `${escRtf(h.name)}${pTag}\\tab ${f32RoundHalfEven(h.values[0], dec)} ${escRtf(u)}${tail}\\par `;
          }
          const pTag = portionEl.checked ? ` (${h.portionG > 0 ? f32RoundHalfEven(h.portionG, 0) : "100"} g)` : "";
          const vals = h.values.map((v) => f32RoundHalfEven(v, 1));
          return `${escRtf(h.name)}${pTag}\\tab ${vals.join("\\tab ")}\\par `;
        };

        const rtf = [`${RTF_A4_PREAMBLE}\\pard\\f0\\fs24 `];
        if (mode === "d") {
          const m = state.meta[criteria[0].nutrientIndex];
          rtf.push(`\\b Foods sorted according to the nutrient density of ${escRtf(m?.name || "")}\\b0\\tqr\\tx6000\\tqr\\tx8500\\par\\par `);
        } else if (mode === "=") {
          const c = criteria[0];
          const m = state.meta[c.nutrientIndex];
          const u = c.nutrientIndex === 0 ? eUnit : (m?.unit || "");
          rtf.push(`\\b Food amounts for ${f32RoundHalfEven(c.value, 1)} ${escRtf(u)} ${escRtf(m?.name || "")}\\b0\\tqr\\tx700\\tql\\tx900\\tqr\\tx7000\\par\\par `);
        } else if (mode === "e") {
          const c = criteria[0];
          const m = state.meta[c.nutrientIndex];
          const u = c.nutrientIndex === 0 ? eUnit : (m?.unit || "");
          const stRaw = criteriaState.get(c.nutrientIndex)?.amount ?? String(c.value);
          const basis = portionEl.checked ? "Portion" : "100 g";
          rtf.push(`\\b Foods with ${escRtf(c.op)} ${escRtf(stRaw)} ${escRtf(u)} ${escRtf(m?.name || "")}/${basis}\\b0\\tqr\\tx6000\\tqr\\tx8500\\par\\par `);
        } else {
          const desc = criteria.map((c) => {
            const m = state.meta[c.nutrientIndex];
            const u = c.nutrientIndex === 0 ? eUnit : (m?.unit || "");
            const stRaw = criteriaState.get(c.nutrientIndex)?.amount ?? String(c.value);
            return `${escRtf(c.op)} ${escRtf(stRaw)} ${escRtf(u)} ${escRtf(m?.short_name || "")}`;
          }).join(", ");
          const tabs = criteria.map((_, i) => `\\tqr\\tx${5200 + i * 1200}`).join("");
          const heads = criteria.map((c) => escRtf(state.meta[c.nutrientIndex]?.short_name || "")).join("\\tab ");
          rtf.push(`\\b Searching of several nutrients (${desc})\\b0 ${tabs}\\par\\par \\tab ${heads}\\par\\par `);
        }

        if (sortByGroup) {
          for (const [pfx, nm] of groups) {
            const gRows = hits.filter((h) => (h.code || "").charAt(0).toUpperCase() === pfx);
            if (!gRows.length) continue;
            rtf.push(`(${escRtf(pfx)}) ${escRtf(nm)}\\par\\par `);
            gRows.forEach((h) => rtf.push(formatRowLine(h)));
            rtf.push("\\par\\par ");
          }
        } else {
          hits.forEach((h) => rtf.push(formatRowLine(h)));
        }

        if (selectedGroups.size > 0 && selectedGroups.size < groups.length) {
          rtf.push("\\par\\par\\b Food groups which were checked:\\par\\par\\b0 ");
          groups.forEach(([pfx, nm]) => {
            if (selectedGroups.has(pfx)) rtf.push(`(${escRtf(pfx)}) ${escRtf(nm)}\\par `);
          });
        }
        rtf.push("\\pard }");
        await openRawRtf(rtf.join(""));
      };

      const renderCriteria = () => {
        tbEl.innerHTML = "";
        activeMeta.forEach((m) => {
          const st = criteriaState.get(m.index) || { op: "", amount: "" };
          const [, maxTxt, meanTxt] = formatStatPair(groupStats[m.index], m.index);
          const unit = m.index === 0 ? unitEnergyLabel() : m.unit;
          const tr = document.createElement("tr");
          tr.dataset.ni = String(m.index);
          if ((st.op && st.amount !== "") || m.index === activeCritIdx) tr.classList.add("selected");
          const densityOpt = m.index === 0 ? "" : `<option value="density" ${st.op === "density" ? "selected" : ""}>Density</option>`;
          tr.innerHTML = `
            <td>${esc(m.short_name)}${unit ? ` <span style="color:var(--muted)">(${esc(unit)})</span>` : ""}</td>
            <td class="num">${maxTxt}</td>
            <td class="num">${meanTxt}</td>
            <td><select class="ts-op" style="width:68px">
              <option value=""></option>
              <option value=">" ${st.op === ">" ? "selected" : ""}>&gt;</option>
              <option value="<" ${st.op === "<" ? "selected" : ""}>&lt;</option>
              <option value="=" ${st.op === "=" ? "selected" : ""}>=</option>
              ${densityOpt}
            </select></td>
            <td class="num"><input class="ts-amt" type="text" inputmode="decimal" value="${esc(st.amount)}" style="width:66px;text-align:right" /></td>`;
          const opSel = tr.querySelector(".ts-op");
          const amtInp = tr.querySelector(".ts-amt");
          const markActive = () => {
            activeCritIdx = m.index;
            tbEl.querySelectorAll("tr.selected").forEach((r) => {
              const ni = Number(r.dataset.ni);
              const cst = criteriaState.get(ni);
              if (!cst?.op || cst?.amount === "") r.classList.remove("selected");
            });
            tr.classList.add("selected");
          };
          tr.onfocus = tr.onclick = markActive;
          const handleOp = () => {
            markActive();
            if (opSel.value === "=") {
              const prevOp = criteriaState.get(m.index)?.op || "";
              opSel.value = prevOp;
              openInputBoxModal({
                title: "Amount",
                prompt: "Please enter the amount of the nutrient",
                type: "number",
                value: amtInp.value || "",
                onOk: (val) => {
                  const num = parseNativeFloat(val);
                  if (Number.isNaN(num) || num < 0) return;
                  opSel.value = "=";
                  amtInp.value = String(val);
                  criteriaState.set(m.index, { op: "=", amount: String(val) });
                  tbLbl.textContent = String(val);
                  runSearch("=", [{ nutrientIndex: m.index, op: "=", value: num }]);
                },
              });
              return;
            }
            if (opSel.value === "density" && m.index !== 0) {
              criteriaState.set(m.index, { op: "density", amount: amtInp.value });
              runSearch("d", [{ nutrientIndex: m.index, op: "density", value: 0 }]);
              return;
            }
            criteriaState.set(m.index, { op: opSel.value, amount: amtInp.value });
          };
          opSel.onchange = handleOp;
          opSel.onkeydown = (ev) => {
            const k = ev.key.toLowerCase();
            if (k === "=" || (k === "d" && m.index !== 0) || k === ">" || k === "<" || k === "backspace") {
              ev.preventDefault();
              opSel.value = k === "backspace" ? "" : k === "d" ? "density" : k;
              handleOp();
            }
          };
          amtInp.oninput = () => {
            markActive();
            if (amtInp.value !== "" && !opSel.value) opSel.value = ">";
            criteriaState.set(m.index, { op: opSel.value, amount: amtInp.value });
          };
          tbEl.appendChild(tr);
        });
      };

      tbBar.oninput = () => {
        const maxStat = activeMaxVal(activeCritIdx);
        const scaled = (Number(tbBar.value) * maxStat) / 10000;
        const fmt = maxStat >= 10 ? f32RoundHalfEven(scaled, 0) : f32RoundHalfEven(scaled, 1);
        tbLbl.textContent = fmt;
        const tr = tbEl.querySelector(`tr[data-ni="${activeCritIdx}"]`);
        if (tr) {
          const opSel = tr.querySelector(".ts-op");
          const amtInp = tr.querySelector(".ts-amt");
          if (!opSel.value) opSel.value = ">";
          amtInp.value = fmt;
          criteriaState.set(activeCritIdx, { op: opSel.value, amount: fmt });
        }
      };
      bd.addEventListener("ts-rerender", () => { renderGroups(); renderCriteria(); });
      bd.addEventListener("ts-run", async () => {
        const criteria = [];
        activeMeta.forEach((m) => {
          const v = criteriaState.get(m.index);
          if (!v || (v.op !== ">" && v.op !== "<")) return;
          const val = parseNativeFloat(v.amount);
          if (!Number.isNaN(val) && criteria.length < 10) {
            criteria.push({ nutrientIndex: m.index, op: v.op, value: val });
          }
        });
        if (!criteria.length) {
          closeModal();
          return;
        }
        await runSearch(criteria.length === 1 ? "e" : "m", criteria);
      });
      renderGroups();
      renderCriteria();
    },
  });
}

// 5. TGrafikFormN (Sorting food record for nutrient content — Title "Chart", 625x501)
export function openSortModal() {
  if (!state.loaded) return;
  const pickMeta = (indices) => (indices || []).map((idx) => state.meta?.[idx]).filter(Boolean);
  const primaryMeta = pickMeta(state.displayIndices);
  const nutMeta = primaryMeta.length ? primaryMeta : pickMeta(DEFAULT_DISPLAY_INDICES);
  if (!nutMeta.length) {
    openMessageModal({ title: "Sorting the food record for nutrient content", message: "No nutrients selected to display." });
    return;
  }
  const nutOpts = nutMeta
    .map((m) => `<option value="${m.index}">${esc(m.name)}</option>`)
    .join("");
  let eplPaths = [];
  let mergedEplRows = null;
  let lastBars = [];
  let lastChartLayout = null;
  let lastMeta = { name: "" };
  const currentFileLabel = () => {
    if (eplPaths.length) return eplPaths.map((p) => p.split(/[\\/]/).pop()).join(", ");
    const p = String(state.currentFilePath || "").trim();
    const fname = p ? p.split(/[\\/]/).pop() : "noname.epl";
    const info = String(state.footerLines?.[2] ?? "").replace(/[\r\n]+/g, " ").trim();
    return info ? `${fname}  ${info}` : fname;
  };
  const sortTitlePrefix = () => (eplPaths.length ? "Several food records sorted for:" : "Food record sorted for:");

  showModal({
    title: "Chart",
    width: "760px",
    helpTopic: 9,
    bodyHtml: `
      <div class="modal-scroll chart-scroll-box" style="max-height:310px;min-height:220px;padding:8px" id="gn-plot"></div>
      <div class="dlg-split no-print" style="align-items:flex-start">
        <div class="dlg-col" style="width:210px">
          <select id="gn-nut" tabindex="1">${nutOpts}</select>
          <fieldset class="dlg-groupbox">
            <legend>Calculated for</legend>
            <label class="dlg-radio"><input type="radio" name="gn-mode" value="foods" tabindex="2" checked /> Foods</label>
            <label class="dlg-radio"><input type="radio" name="gn-mode" value="groups" tabindex="3" /> Food groups</label>
          </fieldset>
        </div>
        <div class="dlg-col" style="flex:1">
          <div style="font-size:11.5px;color:var(--muted)">Instead of the current food record select here other food records</div>
          <div class="flex-row">
            <button type="button" id="gn-pick" tabindex="7">Select .epl files...</button>
            <button type="button" id="gn-clear" style="display:none">Use current</button>
          </div>
          <div id="gn-files" style="font-size:11px;color:var(--muted);word-break:break-word">Current workspace food record</div>
        </div>
        <div class="dlg-vbtns" style="width:94px">
          <button type="button" id="gn-clip" tabindex="4">Clipboard</button>
          <button type="button" id="gn-print" tabindex="5">Print</button>
          <button type="button" id="gn-close" class="btn-primary" tabindex="6">Close</button>
        </div>
      </div>`,
    onMount: (bd) => {
      const nutEl = bd.querySelector("#gn-nut");
      const plotEl = bd.querySelector("#gn-plot");
      const filesEl = bd.querySelector("#gn-files");
      const clearBtn = bd.querySelector("#gn-clear");
      filesEl.textContent = currentFileLabel();

      const refresh = async () => {
        const ni = parseInt(nutEl.value, 10);
        if (!Number.isInteger(ni)) {
          lastBars = [];
          lastChartLayout = null;
          plotEl.innerHTML = `<div style="color:var(--muted);padding:16px">No nutrient selected.</div>`;
          return;
        }
        const byGroup = bd.querySelector('input[name="gn-mode"]:checked')?.value === "groups";
        let bars, name;
        try {
          [bars, name] = await invoke("compute_nutrient_sorting_cmd", {
            rows: mergedEplRows || state.rows,
            eplPaths: [],
            nutrientIndex: ni,
            byGroup,
            kcal: state.kcal,
            days: 1,
          });
        } catch (err) {
          lastBars = [];
          lastChartLayout = null;
          plotEl.innerHTML = `<div style="color:var(--muted);padding:16px">${esc(String(err))}</div>`;
          return;
        }
        lastBars = Array.isArray(bars) ? bars : [];
        lastMeta = { name: name || "" };
        if (!lastBars.length) {
          lastChartLayout = null;
          plotEl.innerHTML = `<div style="color:var(--muted);padding:16px">No contributing items for ${esc(lastMeta.name)}.</div>`;
          return;
        }
        const LEFT_PAD = 8, LABEL_GAP = 12, MIN_X0 = 180, MAX_LBL_W = 310, BAR_MAX = 400, RIGHT_PAD = 56, PITCH = 22, BAR_H = 20, Y_GUIDE = 32, GUIDE_H = 21, Y_TOP = 58;
        const measureCtx = document.createElement("canvas").getContext("2d");
        if (measureCtx) measureCtx.font = '11.5px "Times New Roman", Georgia, serif';
        const measureLbl = (s) => (measureCtx ? measureCtx.measureText(String(s ?? "")).width : String(s ?? "").length * 6.0);
        const ellipsizeLbl = (text, maxPx) => {
          const str = String(text ?? "");
          if (measureLbl(str) <= maxPx) return str;
          let lo = 0, hi = str.length;
          while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if (measureLbl(`${str.slice(0, mid).trimEnd()}...`) <= maxPx) lo = mid;
            else hi = mid - 1;
          }
          const cut = str.slice(0, lo).trimEnd();
          return cut ? `${cut}...` : "...";
        };
        const maxLblPx = Math.max(0, ...lastBars.map((b) => measureLbl(b.label)));
        const labelColW = Math.max(MIN_X0 - LEFT_PAD - LABEL_GAP, Math.min(MAX_LBL_W, Math.ceil(maxLblPx)));
        const X0 = LEFT_PAD + labelColW + LABEL_GAP;
        const W = X0 + BAR_MAX + RIGHT_PAD;
        const H = Y_TOP + lastBars.length * PITCH + 12;
        const titlePrefix = sortTitlePrefix();
        const fileLbl = currentFileLabel();
        const dispFileLbl = ellipsizeLbl(fileLbl, BAR_MAX - 12);
        const fileBoxW = Math.min(BAR_MAX - 6, Math.max(24, Math.ceil(measureLbl(dispFileLbl) + 8)));
        const renderedItems = lastBars.map((b) => {
          const pct = Math.fround(Number(b.pctOfTotal)) || 0;
          const bw = Math.max(1, roundHalfUp((Math.min(100, Math.max(0, pct)) / 100) * BAR_MAX));
          return {
            label: b.label,
            dispLbl: ellipsizeLbl(b.label, labelColW),
            bw,
            pctRounded: roundHalfUp(pct),
          };
        });
        const svgBars = renderedItems.map((it, i) => {
          const y = Y_TOP + i * PITCH;
          return `<text x="${LEFT_PAD}" y="${y + 14}" font-size="11.5" fill="var(--text)"><title>${esc(it.label)}</title>${esc(it.dispLbl)}</text>
            <rect x="${X0}" y="${y}" width="${it.bw}" height="${BAR_H}" fill="#008000" stroke="var(--text)" stroke-width="0.8" />
            <text x="${X0 + it.bw + 5}" y="${y + 14}" font-size="11" fill="var(--text)">(${it.pctRounded}%)</text>`;
        }).join("");
        lastChartLayout = {
          W,
          X0,
          BAR_MAX,
          PITCH,
          BAR_H,
          GUIDE_H,
          LEFT_PAD,
          title: `${titlePrefix} ${lastMeta.name}`,
          fileLbl,
          dispFileLbl,
          fileBoxW,
          items: renderedItems,
        };
        plotEl.innerHTML = `<svg id="gn-svg-canvas" class="svg-chart" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="'Times New Roman', Georgia, serif">
          <defs>
            <pattern id="gn-diag-hatch" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0,0 L8,8 M8,0 L0,8" stroke="var(--text)" stroke-opacity="0.45" stroke-width="0.9" /></pattern>
            <clipPath id="gn-file-clip"><rect x="${X0 + 2}" y="${Y_GUIDE + 1}" width="${BAR_MAX - 4}" height="${GUIDE_H - 2}" /></clipPath>
          </defs>
          <text x="8" y="21" font-size="16" font-weight="600" fill="var(--text)">${titlePrefix} ${esc(lastMeta.name)}</text>
          <rect class="chart-100-guide" x="${X0}" y="${Y_GUIDE}" width="${BAR_MAX}" height="${GUIDE_H}" fill="url(#gn-diag-hatch)" stroke="var(--text)" stroke-width="1" />
          <text x="${X0 + BAR_MAX + 5}" y="${Y_GUIDE + 14}" font-size="11" fill="var(--text)">(100 %)</text>
          <g clip-path="url(#gn-file-clip)">
            <rect x="${X0 + 3}" y="${Y_GUIDE + 3}" width="${fileBoxW}" height="15" fill="var(--card)" />
            <text x="${X0 + 6}" y="${Y_GUIDE + 14}" font-size="11" style="white-space:pre" fill="var(--text)"><title>${esc(fileLbl)}</title>${esc(dispFileLbl)}</text>
          </g>
          ${svgBars}
        </svg>`;
      };

      nutEl.onchange = refresh;
      bd.querySelectorAll('input[name="gn-mode"]').forEach((r) => { r.onchange = refresh; });
      bd.querySelector("#gn-pick").onclick = async () => {
        try {
          const chosen = await open({ multiple: true, filters: [{ name: "NutriSurvey Plan", extensions: ["epl"] }] });
          if (!chosen || (Array.isArray(chosen) && !chosen.length)) return;
          const paths = Array.isArray(chosen) ? chosen : [chosen];
          const nextMerged = [];
          for (const p of paths) {
            const plan = await invoke("import_epl_grid", { path: p });
            const f0 = String(plan?.footerLines?.[0] ?? "");
            const extDays = Math.max(1, parseInt((f0.startsWith("a") ? f0.slice(1, 3) : "").trim(), 10) || 1);
            for (const r of (plan?.rows || [])) {
              const grams = Number(r?.grams);
              if (String(r?.kind || "").toLowerCase() === "food" && String(r?.code || "").trim() && Number.isFinite(grams) && grams > 0) {
                nextMerged.push({ ...r, kind: "food", grams: grams / extDays });
              }
            }
          }
          eplPaths = paths;
          mergedEplRows = nextMerged;
          filesEl.textContent = currentFileLabel();
          clearBtn.style.display = "";
          refresh();
        } catch (err) {
          openMessageModal({ title: "Chart", message: String(err) });
        }
      };
      clearBtn.onclick = () => {
        eplPaths = [];
        mergedEplRows = null;
        filesEl.textContent = currentFileLabel();
        clearBtn.style.display = "none";
        refresh();
      };
      bd.querySelector("#gn-clip").onclick = async () => {
        const svgEl = bd.querySelector("#gn-svg-canvas");
        if (!lastBars.length || !svgEl) {
          openMessageModal({ title: "Clipboard", message: "No chart data available to copy." });
          return;
        }
        const txt = [
          `${sortTitlePrefix()} ${lastMeta.name}`,
          currentFileLabel(),
          ...lastBars.map((b) => `${b.label}\t${roundHalfUp(Math.fround(Number(b.pctOfTotal)))}%`),
        ].join("\n");
        const ok = await copySvgToWhiteClipboard(svgEl, txt);
        openMessageModal({
          title: "Clipboard",
          message: ok
            ? "The diagram is saved in the clipboard and can be integrated in another application."
            : "Failed to copy diagram to clipboard.",
        });
      };
      bd.querySelector("#gn-print").onclick = () => {
        if (!lastChartLayout || !lastChartLayout.items.length) {
          openMessageModal({ title: "Print", message: "No chart data available to print." });
          return;
        }
        document.getElementById("gn-print-frame")?.remove();
        const frame = document.createElement("iframe");
        frame.id = "gn-print-frame";
        frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;pointer-events:none";
        document.body.appendChild(frame);
        const L = lastChartLayout;
        const headerSvg = `<svg viewBox="0 0 ${L.W} 56">
          <defs>
            <pattern id="gn-print-hatch" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0,0 L8,8 M8,0 L0,8" stroke="#000000" stroke-opacity="0.45" stroke-width="0.9" /></pattern>
            <clipPath id="gn-print-file-clip"><rect x="${L.X0 + 2}" y="31" width="${L.BAR_MAX - 4}" height="${L.GUIDE_H - 2}" /></clipPath>
          </defs>
          <text x="8" y="21" font-size="16" font-weight="600" fill="#000000">${esc(L.title)}</text>
          <rect x="${L.X0}" y="30" width="${L.BAR_MAX}" height="${L.GUIDE_H}" fill="url(#gn-print-hatch)" stroke="#000000" stroke-width="1" />
          <text x="${L.X0 + L.BAR_MAX + 5}" y="44" font-size="11" fill="#000000">(100 %)</text>
          <g clip-path="url(#gn-print-file-clip)">
            <rect x="${L.X0 + 3}" y="33" width="${L.fileBoxW}" height="15" fill="#ffffff" />
            <text x="${L.X0 + 6}" y="44" font-size="11" style="white-space:pre" fill="#000000">${esc(L.dispFileLbl)}</text>
          </g>
        </svg>`;
        const rowsHtml = L.items.map((it) => `<div class="print-row"><svg viewBox="0 0 ${L.W} ${L.PITCH}">
          <text x="${L.LEFT_PAD}" y="15" font-size="11.5" fill="#000000">${esc(it.dispLbl)}</text>
          <rect x="${L.X0}" y="1" width="${it.bw}" height="${L.BAR_H}" fill="#008000" stroke="#000000" stroke-width="0.8" />
          <text x="${L.X0 + it.bw + 5}" y="15" font-size="11" fill="#000000">(${it.pctRounded}%)</text>
        </svg></div>`).join("");
        const css = `@page { size: auto; margin: 0; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
html, body { margin: 0 !important; padding: 0 !important; background: #ffffff !important; color: #000000 !important; height: auto !important; overflow: visible !important; }
.print-sheet { width: 100%; padding: 12mm 14mm; margin: 0; background: #ffffff; color: #000000; font-family: 'Times New Roman', Georgia, serif; }
.print-hdr { break-inside: avoid; page-break-inside: avoid; break-after: avoid; page-break-after: avoid; margin-bottom: 4px; }
.print-row { break-inside: avoid; page-break-inside: avoid; }
.print-row svg, .print-hdr svg { display: block; width: 100%; height: auto; }`;
        const html = `<!doctype html><html><head><meta charset="utf-8" /><title></title><style>${css}</style></head><body><div class="print-sheet"><div class="print-hdr">${headerSvg}</div>${rowsHtml}</div></body></html>`;
        try {
          const win = frame.contentWindow;
          if (!win) throw new Error("Print frame unavailable.");
          const doc = win.document;
          doc.open();
          doc.write(html);
          doc.close();
          win.addEventListener("afterprint", () => frame.remove(), { once: true });
          win.focus();
          win.print();
        } catch (err) {
          frame.remove();
          openMessageModal({ title: "Print", message: String(err) });
        }
      };
      bd.querySelector("#gn-close").onclick = closeModal;
      refresh();
    },
    onClose: () => document.getElementById("gn-print-frame")?.remove(),
  });
}

// 6. TOptionen (Options — 510x384 native 4 GroupBoxes layout, Reset bottom-left, Label Template for MS-Word)
export async function openOptionsModal(onApply) {
  let p1 = Number.isInteger(state.printNutrientIndices?.[0]) ? state.printNutrientIndices[0] : 0;
  let p2 = Number.isInteger(state.printNutrientIndices?.[1]) ? state.printNutrientIndices[1] : 4;
  let dotFiles = ["template.dot"];
  try {
    dotFiles = await invoke("list_template_dots");
  } catch {}
  const validMeta = state.meta.filter((m) => m.name.trim());
  const nutOpts = validMeta.map((m) => `<option value="${m.index}">${esc(m.name)}</option>`).join("");
  const nameOf = (idx) => (idx != null && idx >= 0 && state.meta[idx]?.name?.trim()) ? state.meta[idx].name : "";

  showModal({
    title: "Options",
    width: "540px",
    helpTopic: 20,
    footerAlign: "between",
    bodyHtml: `
      <fieldset class="dlg-groupbox">
        <legend>Printout</legend>
        <div class="dlg-split" style="align-items:flex-start">
          <div class="dlg-col" style="width:142px;flex-shrink:0">
            <label class="dlg-radio"><input type="radio" checked disabled /> Word processing</label>
            <div style="font-size:11px;color:var(--muted)">Template for MS-Word</div>
            <div class="op-dot-list" id="op-dot-list" tabindex="3"></div>
          </div>
          <div class="dlg-col" style="flex:1">
            <input id="op-rtf" type="text" tabindex="1" value="${esc(state.printoutPath)}" />
            <input id="op-dot" type="text" tabindex="2" value="${esc(state.printoutTemplate || "")}" />
            <label class="dlg-radio" style="margin-top:2px"><input id="op-diagram" type="checkbox" tabindex="13" ${state.printWithDiagram ? "checked" : ""} /> Print with diagram</label>
          </div>
        </div>
      </fieldset>
      <div class="dlg-split">
        <div class="dlg-col" style="flex:1">
          <fieldset class="dlg-groupbox">
            <legend>Nutrients in printout</legend>
            <div style="display:grid;grid-template-columns:minmax(0, 1fr) 28px minmax(0, 1fr);gap:6px;align-items:center">
              <select id="op-pick" tabindex="5" style="width:100%">${nutOpts}</select>
              <button type="button" id="op-set1" tabindex="6" style="padding:2px 0">&gt;</button>
              <input id="op-p1-txt" type="text" readonly tabindex="-1" style="width:100%" value="${esc(nameOf(p1))}" />
              <button type="button" id="op-no" tabindex="4" style="justify-self:start">no</button>
              <button type="button" id="op-set2" tabindex="7" style="padding:2px 0">&gt;</button>
              <input id="op-p2-txt" type="text" readonly tabindex="-1" style="width:100%" value="${esc(nameOf(p2))}" />
            </div>
          </fieldset>
          <label class="dlg-radio"><input id="op-portion-col" type="checkbox" tabindex="12" ${state.showPortionCol ? "checked" : ""} /> Column for portion measures</label>
        </div>
        <div class="dlg-col" style="width:190px;flex-shrink:0">
          <fieldset class="dlg-groupbox">
            <legend>Comparing macro nutrients</legend>
            <label class="dlg-radio"><input type="radio" name="op-macro" value="0" tabindex="8" ${!state.use123058 ? "checked" : ""} /> Fix values</label>
            <label class="dlg-radio"><input type="radio" name="op-macro" value="1" tabindex="9" ${state.use123058 ? "checked" : ""} /> Calculated</label>
          </fieldset>
          <fieldset class="dlg-groupbox">
            <legend>Unit of energy</legend>
            <div class="flex-row" style="gap:18px">
              <label class="dlg-radio"><input type="radio" name="op-unit" value="kcal" tabindex="10" ${state.kcal ? "checked" : ""} /> kcal</label>
              <label class="dlg-radio"><input type="radio" name="op-unit" value="kJ" tabindex="11" ${!state.kcal ? "checked" : ""} /> kJ</label>
            </div>
          </fieldset>
        </div>
      </div>`,
    buttons: [
      { label: "Reset", left: true, tabindex: 14, onClick: (bd) => {
        p1 = 0; p2 = 4;
        bd.querySelector("#op-rtf").value = "noname.rtf";
        bd.querySelector("#op-dot").value = "";
        bd.querySelector("#op-diagram").checked = false;
        const pickEl = bd.querySelector("#op-pick");
        if (pickEl?.options.length) pickEl.selectedIndex = 0;
        bd.querySelector("#op-p1-txt").value = nameOf(p1);
        bd.querySelector("#op-p2-txt").value = nameOf(p2);
        bd.querySelector('input[name="op-macro"][value="1"]').checked = true;
        bd.querySelector('input[name="op-unit"][value="kcal"]').checked = true;
        bd.querySelector("#op-portion-col").checked = false;
        bd.dispatchEvent(new CustomEvent("op-sync-dots"));
      }},
      { label: "Help", tabindex: 15, onClick: () => openHelpModal("contents", 20) },
      { label: "Cancel", tabindex: 16, onClick: closeModal },
      { label: "Save and Close", primary: true, tabindex: 17, onClick: (bd) => {
        commitMutation((s) => {
          s.printoutPath = bd.querySelector("#op-rtf").value.trim() || "noname.rtf";
          s.printoutTemplate = bd.querySelector("#op-dot").value.trim();
          s.printWithDiagram = bd.querySelector("#op-diagram").checked;
          s.kcal = bd.querySelector('input[name="op-unit"]:checked')?.value === "kcal";
          s.use123058 = bd.querySelector('input[name="op-macro"]:checked')?.value === "1";
          s.showPortionCol = bd.querySelector("#op-portion-col").checked;
          s.printNutrientIndices = [p1, p2];
          s.userTouchedPrefs = true;
        });
        savePrefs();
        closeModal();
      }},
    ],
    onMount: (bd) => {
      const pick = bd.querySelector("#op-pick");
      const dotList = bd.querySelector("#op-dot-list");
      const dotInp = bd.querySelector("#op-dot");
      const renderDots = () => {
        const curBase = dotInp.value.trim().split(/[\\/]/).pop().toLowerCase();
        dotList.innerHTML = "";
        dotFiles.forEach((f) => {
          const d = document.createElement("div");
          if (curBase && curBase === f.toLowerCase()) d.className = "selected";
          d.textContent = f;
          d.onclick = () => { dotInp.value = f; renderDots(); };
          dotList.appendChild(d);
        });
      };
      renderDots();
      dotInp.addEventListener("input", renderDots);
      bd.addEventListener("op-sync-dots", renderDots);
      bd.querySelector("#op-set1").onclick = () => {
        const picked = parseInt(pick.value, 10);
        if (!Number.isInteger(picked) || picked === p2) return;
        p1 = picked;
        bd.querySelector("#op-p1-txt").value = nameOf(p1);
      };
      bd.querySelector("#op-set2").onclick = () => {
        const picked = parseInt(pick.value, 10);
        if (!Number.isInteger(picked) || picked === p1) return;
        p2 = picked;
        bd.querySelector("#op-p2-txt").value = nameOf(p2);
      };
      bd.querySelector("#op-no").onclick = () => {
        p1 = -1;
        p2 = -1;
        bd.querySelector("#op-p1-txt").value = "";
        bd.querySelector("#op-p2-txt").value = "";
      };
    },
  });
}

// 7. TNaehrstoffwahl (Nutrient selection F3 — Pointer-based DnD + dblclick + Energy lock pos 0 + Preset/Sort/Reset + Persistence)
export function openChooseNutrientsModal(onApply) {
  let active = sanitizeDisplayIndices(state.displayIndices);
  let availOrder = state.meta.filter((m) => m.name.trim() && !active.includes(m.index)).map((m) => m.index);
  let availSelected = new Set(availOrder.length ? [availOrder[0]] : []);
  let availAnchorIdx = availOrder.length ? 0 : null;
  let selPos = 0;
  let selSelected = new Set([0]);
  let selAnchorPos = 0;
  let draftPresets = (state.presets || []).map((p) => ({ name: p.name, indices: sanitizeDisplayIndices(p.indices) }));
  let cleanupDrag = () => {};

  const matchedPreset = () => draftPresets.findIndex(
    (p) => p.indices.length === active.length && p.indices.every((v, k) => v === active[k])
  );
  let activePresetIdx = matchedPreset();

  showModal({
    title: "Nutrient selection",
    width: "580px",
    helpTopic: 21,
    onClose: () => cleanupDrag(),
    bodyHtml: `
      <div style="font-size:12px">Please change with drag and drop the number and order of nutrients</div>
      <div class="dlg-split" style="max-height:58vh">
        <div class="dlg-col" style="flex:1">
          <div style="font-weight:600;font-size:12px">Available nutrients</div>
          <div class="cn-list" id="cn-avail" tabindex="1"></div>
        </div>
        <div class="dlg-col" style="flex:1">
          <div style="font-weight:600;font-size:12px">Order of selected nutrients</div>
          <div class="cn-list" id="cn-sel" tabindex="2"></div>
        </div>
        <div class="dlg-col" style="width:154px;flex-shrink:0">
          <div style="font-weight:600;font-size:12px;text-align:center">View files</div>
          <div class="dlg-col" id="cn-presets" style="gap:5px">
            ${draftPresets.map((p, i) => `
              <div class="cn-view-row">
                <input type="radio" name="cn-pr" value="${i}" tabindex="${6 + i}" ${i === activePresetIdx ? "checked" : ""} />
                <input type="text" class="cn-view-edit" data-pi="${i}" tabindex="${13 + i}" value="${esc(p.name)}" maxlength="40" />
              </div>`).join("")}
          </div>
          <div class="dlg-vbtns" style="margin-top:8px">
            <button type="button" id="cn-sort" tabindex="20">Sort</button>
            <button type="button" id="cn-reset" tabindex="21">Reset</button>
          </div>
          <div class="dlg-vbtns" style="margin-top:auto">
            <button type="button" id="cn-ok" class="btn-primary" tabindex="3">OK</button>
            <button type="button" id="cn-cancel" tabindex="4">Cancel</button>
            <button type="button" id="cn-help" tabindex="5">Help</button>
          </div>
        </div>
      </div>`,
    onMount: (bd) => {
      const aEl = bd.querySelector("#cn-avail");
      const sEl = bd.querySelector("#cn-sel");
      let dragState = null; // { side, idx, pos, startX, startY, started, moved, dropTarget, ghostEl }
      let suppressClickUntil = 0;
      let availQuery = "";
      let selQuery = "";

      const searchBar = attachModalSearchBar(bd, {
        multiTable: true,
        targets: {
          avail: {
            label: "Available nutrients",
            containerEl: aEl,
            onSearch: (q) => { availQuery = q; render(); },
            onReset: () => { availQuery = ""; render(); },
          },
          sel: {
            label: "Selected nutrients",
            containerEl: sEl,
            onSearch: (q) => { selQuery = q; render(); },
            onReset: () => { selQuery = ""; render(); },
          },
        },
      });

      const clearDragMarks = () => {
        bd.querySelectorAll(".drag-over, .drag-over-after, .cn-dragging-src").forEach((el) => {
          el.classList.remove("drag-over", "drag-over-after", "cn-dragging-src");
        });
        aEl.classList.remove("drag-target");
        sEl.classList.remove("drag-target");
      };

      const ensureValidSelection = () => {
        const activeSet = new Set(active);
        availOrder = availOrder.filter((x) => !activeSet.has(x) && state.meta[x]?.name?.trim());
        selPos = Math.max(0, Math.min(active.length - 1, selPos));
        if (!selSelected.size) selSelected = new Set([selPos]);
        else selSelected = new Set([...selSelected].filter((p) => p >= 0 && p < active.length));
        if (!selSelected.size) selSelected.add(selPos);
      };

      const transferAvailToSel = (movedIds, insertIdx = active.length) => {
        const moved = movedIds.filter((x) => !active.includes(x));
        if (!moved.length) return;
        const movedSet = new Set(moved);
        const at = Math.max(1, Math.min(active.length, insertIdx));
        availOrder = availOrder.filter((x) => !movedSet.has(x));
        active.splice(at, 0, ...moved);
        availSelected.clear();
        availAnchorIdx = null;
        selPos = at;
        selSelected = new Set(moved.map((_, k) => at + k));
        selAnchorPos = at;
        render();
      };

      const transferSelToAvail = (positions) => {
        const validPos = [...new Set(positions)].filter((p) => p > 0 && p < active.length).sort((a, b) => a - b);
        if (!validPos.length) return;
        const removed = validPos.map((p) => active[p]);
        const posSet = new Set(validPos);
        active = active.filter((_, p) => !posSet.has(p));
        availOrder.unshift(...removed);
        availSelected = new Set(removed);
        availAnchorIdx = 0;
        selPos = Math.max(0, Math.min(validPos[0] - 1, active.length - 1));
        selSelected = new Set([selPos]);
        selAnchorPos = selPos;
        render();
      };

      const reorderWithinSel = (positions, rawTarget) => {
        const validPos = [...new Set(positions)].filter((p) => p > 0 && p < active.length).sort((a, b) => a - b);
        if (!validPos.length) return;
        const clampedRaw = Math.max(1, Math.min(active.length, rawTarget));
        const beforeCount = validPos.filter((p) => p < clampedRaw).length;
        const posSet = new Set(validPos);
        const moved = validPos.map((p) => active[p]);
        const remaining = active.filter((_, p) => !posSet.has(p));
        const insertAt = Math.max(1, Math.min(remaining.length, clampedRaw - beforeCount));
        remaining.splice(insertAt, 0, ...moved);
        active = remaining;
        selPos = insertAt;
        selSelected = new Set(moved.map((_, k) => insertAt + k));
        selAnchorPos = insertAt;
        render();
      };

      const isDropAfter = (clientY, rect, src, targetPos) => {
        const rel = (clientY - rect.top) / Math.max(1, rect.height);
        if (src.side === "sel" && rel >= 0.45 && rel <= 0.55) return src.pos < targetPos;
        return rel > 0.5;
      };

      const computeDropTarget = (clientX, clientY) => {
        clearDragMarks();
        if (!dragState) return null;
        // Re-mark dragged rows visually without stealing hit testing
        dragState.srcEls?.forEach((el) => el.classList.add("cn-dragging-src"));

        const el = document.elementFromPoint(clientX, clientY);
        const selRect = sEl.getBoundingClientRect();
        const availRect = aEl.getBoundingClientRect();
        const inSelBox = clientX >= selRect.left && clientX <= selRect.right && clientY >= selRect.top && clientY <= selRect.bottom;
        const inAvailBox = clientX >= availRect.left && clientX <= availRect.right && clientY >= availRect.top && clientY <= availRect.bottom;

        const selItem = el?.closest?.("#cn-sel .cn-item");
        if (selItem) {
          sEl.classList.add("drag-target");
          const targetPos = parseInt(selItem.dataset.pos, 10);
          const after = targetPos === 0 ? true : isDropAfter(clientY, selItem.getBoundingClientRect(), dragState, targetPos);
          selItem.classList.add(after ? "drag-over-after" : "drag-over");
          const rawTarget = targetPos === 0 ? 1 : (after ? targetPos + 1 : targetPos);
          return { list: "sel", rawTarget: Math.max(1, Math.min(active.length, rawTarget)) };
        }
        if (inSelBox || el?.closest?.("#cn-sel")) {
          sEl.classList.add("drag-target");
          const lastItem = sEl.lastElementChild;
          if (lastItem) lastItem.classList.add("drag-over-after");
          return { list: "sel", rawTarget: active.length };
        }
        if (dragState.side === "sel" && dragState.pos > 0 && (inAvailBox || el?.closest?.("#cn-avail"))) {
          aEl.classList.add("drag-target");
          return { list: "avail" };
        }
        return null;
      };

      const abortDrag = () => {
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("pointercancel", abortDrag);
        window.removeEventListener("blur", abortDrag);
        if (dragState?.ghostEl) dragState.ghostEl.remove();
        document.body.classList.remove("cn-dragging");
        clearDragMarks();
        dragState = null;
      };
      cleanupDrag = abortDrag;

      const onPointerMove = (e) => {
        if (!dragState) return;
        const dx = e.clientX - dragState.startX;
        const dy = e.clientY - dragState.startY;
        if (!dragState.started) {
          if (Math.hypot(dx, dy) < 4) return;
          dragState.started = true;
          document.body.classList.add("cn-dragging");
          const ghost = document.createElement("div");
          ghost.className = "cn-drag-ghost";
          ghost.textContent = dragState.ghostLabel;
          document.body.appendChild(ghost);
          dragState.ghostEl = ghost;
        }
        if (dragState.ghostEl) {
          dragState.ghostEl.style.left = `${e.clientX + 12}px`;
          dragState.ghostEl.style.top = `${e.clientY + 10}px`;
        }
        // Auto-scroll Selected list when hovering near top/bottom edge during drag
        const sRect = sEl.getBoundingClientRect();
        if (e.clientX >= sRect.left && e.clientX <= sRect.right) {
          if (e.clientY < sRect.top + 22 && e.clientY >= sRect.top - 16) sEl.scrollTop -= 16;
          else if (e.clientY > sRect.bottom - 22 && e.clientY <= sRect.bottom + 16) sEl.scrollTop += 16;
        }
        dragState.dropTarget = computeDropTarget(e.clientX, e.clientY);
      };

      const onPointerUp = (e) => {
        if (!dragState) return;
        const cur = dragState;
        if (cur.started) {
          suppressClickUntil = Date.now() + 80;
          const target = cur.dropTarget || computeDropTarget(e.clientX, e.clientY);
          abortDrag();
          if (target?.list === "sel") {
            if (cur.side === "avail") transferAvailToSel(cur.movedIndices, target.rawTarget);
            else if (cur.side === "sel") reorderWithinSel(cur.movedPositions, target.rawTarget);
          } else if (target?.list === "avail" && cur.side === "sel") {
            transferSelToAvail(cur.movedPositions);
          }
          return;
        }
        abortDrag();
      };

      const startPendingDrag = (e, info) => {
        if (e.button !== 0 || info.locked) return;
        e.preventDefault();
        abortDrag();
        dragState = {
          ...info,
          startX: e.clientX,
          startY: e.clientY,
          started: false,
          dropTarget: null,
          ghostEl: null,
        };
        window.addEventListener("pointermove", onPointerMove);
        window.addEventListener("pointerup", onPointerUp);
        window.addEventListener("pointercancel", abortDrag);
        window.addEventListener("blur", abortDrag);
      };

      const syncSelectionClasses = () => {
        ensureValidSelection();
        aEl.querySelectorAll(".cn-item").forEach((el) => {
          el.classList.toggle("selected", availSelected.has(parseInt(el.dataset.idx, 10)));
        });
        sEl.querySelectorAll(".cn-item").forEach((el) => {
          const pos = parseInt(el.dataset.pos, 10);
          el.classList.toggle("selected", selSelected.has(pos) || pos === selPos);
        });
      };

      const render = () => {
        ensureValidSelection();
        const prevAvailScroll = aEl.scrollTop;
        const prevSelScroll = sEl.scrollTop;
        const aq = availQuery.toLowerCase();
        const sq = selQuery.toLowerCase();
        let availTotal = 0;
        let visAvailCount = 0;
        let visSelCount = 0;

        aEl.innerHTML = "";
        availOrder.forEach((idx, aIdx) => {
          const m = state.meta[idx];
          if (!m || !m.name.trim()) return;
          availTotal++;
          if (aq && !m.name.toLowerCase().includes(aq)) return;
          visAvailCount++;
          const div = document.createElement("div");
          div.className = `cn-item cn-draggable${availSelected.has(idx) ? " selected" : ""}`;
          div.dataset.idx = String(idx);
          div.dataset.aidx = String(aIdx);
          const lbl = m.name;
          div.innerHTML = `<span>${esc(lbl)}</span>`;
          div.onpointerdown = (e) => {
            aEl.focus({ preventScroll: true });
            const movedIndices = availSelected.has(idx)
              ? availOrder.filter((x) => availSelected.has(x))
              : [idx];
            startPendingDrag(e, {
              side: "avail",
              idx,
              movedIndices,
              ghostLabel: movedIndices.length > 1 ? `${movedIndices.length} nutrients` : lbl,
              srcEls: availSelected.has(idx) ? Array.from(aEl.querySelectorAll(".cn-item.selected")) : [div],
            });
          };
          div.onclick = (e) => {
            if (Date.now() < suppressClickUntil) return;
            searchBar.activateTarget("avail");
            if (e.shiftKey && availAnchorIdx != null) {
              const lo = Math.min(availAnchorIdx, aIdx);
              const hi = Math.max(availAnchorIdx, aIdx);
              if (!e.ctrlKey && !e.metaKey) availSelected.clear();
              for (let k = lo; k <= hi; k++) availSelected.add(availOrder[k]);
            } else if (e.ctrlKey || e.metaKey) {
              if (availSelected.has(idx)) availSelected.delete(idx);
              else availSelected.add(idx);
              availAnchorIdx = aIdx;
            } else {
              availSelected = new Set([idx]);
              availAnchorIdx = aIdx;
            }
            syncSelectionClasses();
            aEl.focus({ preventScroll: true });
          };
          div.ondblclick = () => {
            const movedIndices = availSelected.has(idx)
              ? availOrder.filter((x) => availSelected.has(x))
              : [idx];
            transferAvailToSel(movedIndices, active.length);
          };
          aEl.appendChild(div);
        });
        if (aq && visAvailCount === 0) {
          const empty = document.createElement("div");
          empty.className = "modal-search-empty-item";
          empty.textContent = "Tidak ada data yang cocok";
          aEl.appendChild(empty);
        }

        sEl.innerHTML = "";
        let selTotal = 0;
        active.forEach((idx, pos) => {
          const m = state.meta[idx];
          if (!m) return;
          selTotal++;
          if (sq && !m.name.toLowerCase().includes(sq)) return;
          visSelCount++;
          const locked = pos === 0;
          const div = document.createElement("div");
          div.className = `cn-item ${locked ? "cn-locked" : "cn-draggable"}${selSelected.has(pos) || pos === selPos ? " selected" : ""}`;
          div.dataset.pos = String(pos);
          div.dataset.idx = String(idx);
          div.title = locked ? "energy is locked at position 1" : "";
          const lbl = m.name;
          div.innerHTML = `<span>${esc(lbl)}</span>`;
          div.onpointerdown = (e) => {
            if (locked) return;
            sEl.focus({ preventScroll: true });
            const movedPositions = selSelected.has(pos)
              ? [...selSelected].filter((p) => p > 0).sort((a, b) => a - b)
              : [pos];
            startPendingDrag(e, {
              side: "sel",
              idx,
              pos,
              locked,
              movedPositions,
              ghostLabel: movedPositions.length > 1 ? `${movedPositions.length} nutrients` : lbl,
              srcEls: selSelected.has(pos) ? Array.from(sEl.querySelectorAll(".cn-item.selected:not(.cn-locked)")) : [div],
            });
          };
          div.onclick = (e) => {
            if (Date.now() < suppressClickUntil) return;
            searchBar.activateTarget("sel");
            if (e.shiftKey && selAnchorPos != null) {
              const lo = Math.min(selAnchorPos, pos);
              const hi = Math.max(selAnchorPos, pos);
              if (!e.ctrlKey && !e.metaKey) selSelected.clear();
              for (let k = lo; k <= hi; k++) selSelected.add(k);
              selPos = pos;
            } else if (e.ctrlKey || e.metaKey) {
              if (selSelected.has(pos)) selSelected.delete(pos);
              else selSelected.add(pos);
              selPos = pos;
              selAnchorPos = pos;
            } else {
              selPos = pos;
              selSelected = new Set([pos]);
              selAnchorPos = pos;
            }
            syncSelectionClasses();
            sEl.focus({ preventScroll: true });
          };
          div.ondblclick = () => {
            if (locked) return;
            const movedPositions = selSelected.has(pos)
              ? [...selSelected].filter((p) => p > 0)
              : [pos];
            transferSelToAvail(movedPositions);
          };
          sEl.appendChild(div);
        });
        if (sq && visSelCount === 0) {
          const empty = document.createElement("div");
          empty.className = "modal-search-empty-item";
          empty.textContent = "Tidak ada data yang cocok";
          sEl.appendChild(empty);
        }
        const activeTgt = searchBar.getActiveTarget();
        if (activeTgt === "avail") searchBar.setCount(visAvailCount, availTotal);
        else if (activeTgt === "sel") searchBar.setCount(visSelCount, selTotal);
        aEl.scrollTop = Math.min(prevAvailScroll, Math.max(0, aEl.scrollHeight - aEl.clientHeight));
        sEl.scrollTop = Math.min(prevSelScroll, Math.max(0, sEl.scrollHeight - sEl.clientHeight));
      };

      aEl.onkeydown = (e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          if (!availOrder.length) return;
          const rawIdx = (availAnchorIdx != null && availAnchorIdx >= 0 && availAnchorIdx < availOrder.length)
            ? availAnchorIdx
            : availOrder.findIndex((id) => availSelected.has(id));
          const nextPos = e.key === "ArrowDown"
            ? Math.min(availOrder.length - 1, rawIdx + 1)
            : (rawIdx < 0 ? 0 : Math.max(0, rawIdx - 1));
          availAnchorIdx = nextPos;
          availSelected = new Set([availOrder[nextPos]]);
          syncSelectionClasses();
          aEl.querySelector(`.cn-item[data-aidx="${nextPos}"]`)?.scrollIntoView({ block: "nearest" });
        } else if (e.key === "Enter") {
          e.preventDefault();
          const movedIndices = availOrder.filter((x) => availSelected.has(x));
          if (movedIndices.length) {
            transferAvailToSel(movedIndices, active.length);
            aEl.focus();
          }
        }
      };

      sEl.onkeydown = (e) => {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          selPos = Math.min(active.length - 1, selPos + 1);
          selSelected = new Set([selPos]);
          selAnchorPos = selPos;
          syncSelectionClasses();
          sEl.querySelector(`.cn-item[data-pos="${selPos}"]`)?.scrollIntoView({ block: "nearest" });
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          selPos = Math.max(0, selPos - 1);
          selSelected = new Set([selPos]);
          selAnchorPos = selPos;
          syncSelectionClasses();
          sEl.querySelector(`.cn-item[data-pos="${selPos}"]`)?.scrollIntoView({ block: "nearest" });
        }
      };

      const applyActivePreset = (nextIndices) => {
        active = sanitizeDisplayIndices(nextIndices);
        availOrder = state.meta.filter((m) => m.name.trim() && !active.includes(m.index)).map((m) => m.index);
        availSelected = new Set(availOrder.length ? [availOrder[0]] : []);
        availAnchorIdx = availOrder.length ? 0 : null;
        selPos = 0;
        selSelected = new Set([0]);
        selAnchorPos = 0;
        render();
      };

      bd.querySelectorAll('input[name="cn-pr"]').forEach((r) => {
        r.onchange = () => {
          if (activePresetIdx >= 0 && draftPresets[activePresetIdx]) {
            draftPresets[activePresetIdx].indices = [...active];
          }
          activePresetIdx = parseInt(r.value, 10);
          applyActivePreset(draftPresets[activePresetIdx]?.indices || DEFAULT_DISPLAY_INDICES);
        };
      });
      // Native &Sort sorts BOTH lists according to canonical database index 1..224 (energy locked at pos 0)
      bd.querySelector("#cn-sort").onclick = () => {
        active.sort((a, b) => a - b);
        availOrder.sort((a, b) => a - b);
        selPos = 0;
        selSelected = new Set([0]);
        selAnchorPos = 0;
        render();
      };
      bd.querySelector("#cn-reset").onclick = () => {
        openMessageModal({
          title: "Confirm",
          message: "Do you want to discard all changes in the view files?",
          buttons: [
            {
              label: "Yes",
              primary: true,
              onClick: () => {
                const defs = state.defaultPresets || [];
                draftPresets = draftPresets.map((p, i) => ({
                  name: defs[i]?.name || p.name,
                  indices: sanitizeDisplayIndices(defs[i]?.indices || p.indices),
                }));
                bd.querySelectorAll(".cn-view-edit").forEach((inp) => {
                  const pi = parseInt(inp.dataset.pi, 10);
                  if (draftPresets[pi]) inp.value = draftPresets[pi].name;
                });
                activePresetIdx = 0;
                bd.querySelectorAll('input[name="cn-pr"]').forEach((r) => {
                  r.checked = parseInt(r.value, 10) === 0;
                });
                applyActivePreset(draftPresets[0]?.indices || DEFAULT_DISPLAY_INDICES);
              },
            },
            { label: "No" },
          ],
        });
      };
      bd.querySelector("#cn-ok").onclick = () => {
        abortDrag();
        bd.querySelectorAll(".cn-view-edit").forEach((inp) => {
          const pi = parseInt(inp.dataset.pi, 10);
          if (draftPresets[pi]) {
            draftPresets[pi].name = inp.value.trim() || state.defaultPresets?.[pi]?.name || draftPresets[pi].name;
          }
        });
        if (activePresetIdx >= 0 && draftPresets[activePresetIdx]) {
          draftPresets[activePresetIdx].indices = [...active];
        }
        commitMutation((s) => {
          s.presets = draftPresets.map((p) => ({ name: p.name, indices: [...p.indices] }));
          s.savedPresets = s.presets.map((p) => ({ name: p.name, indices: [...p.indices] }));
          s.displayIndices = [...active];
          s.userTouchedPrefs = true;
        });
        savePrefs();
        closeModal();
      };
      bd.querySelector("#cn-cancel").onclick = closeModal;
      bd.querySelector("#cn-help").onclick = () => openHelpModal("contents", 21);
      render();
      aEl.focus({ preventScroll: true });
    },
  });
}

// 8. TEnergy (706x397 native 2-col layout) + Sub-Modal TGrafikFormG (686x473)
function openWeightDiagramModal(baseProfile, isGain) {
  const hm = baseProfile.heightCm / 100;
  const bmiOptMid = baseProfile.age < 70 ? (0.1 * baseProfile.age + 19.5) : 26.5;
  const bmiOptLow = baseProfile.age < 70 ? (0.1 * baseProfile.age + 17.0) : 24.0;
  const defaultTargetW = isGain
    ? Math.round(baseProfile.weightKg + 10)
    : Math.max(1, Math.round(baseProfile.weightKg > bmiOptMid * hm * hm ? bmiOptMid * hm * hm : bmiOptLow * hm * hm));
  let d1 = isGain ? 2500 : 1000;
  let d2 = isGain ? 3000 : 1500;
  let targetW = defaultTargetW;
  let pal = baseProfile.palIndex <= 4 ? baseProfile.palIndex : 99;
  const defCbIdx = Math.min(2, Math.max(0, state.activities.length - 1));
  let sportIdx = baseProfile.activityChoices?.[6] >= 0 ? baseProfile.activityChoices[6] : defCbIdx;
  let sportMin = Math.round(baseProfile.activityMinutes?.[8] || 0);
  let lastSummary = "";

  const actOpts = state.activities.map((a, idx) => `<option value="${idx}">[${String(a[0]).padStart(2, " ")}] ${esc(a[1])}</option>`).join("");

  showModal({
    title: "Chart",
    width: "700px",
    helpTopic: 3,
    bodyHtml: `
      <div id="gg-svg-wrap"></div>
      <div class="dlg-split no-print" style="align-items:flex-start">
        <div class="dlg-col" style="width:186px;flex-shrink:0">
          <div class="field"><label>Kcal of both diets</label>
            <div class="flex-row" style="gap:6px;flex-wrap:nowrap">
              <div style="flex:1;min-width:0">${spinInputHtml(`id="gg-d1" type="number" min="100" max="10000" step="50" value="${d1}"`)}</div>
              <div style="flex:1;min-width:0">${spinInputHtml(`id="gg-d2" type="number" min="100" max="10000" step="50" value="${d2}"`)}</div>
            </div>
          </div>
          <div class="flex-row" style="justify-content:space-between;flex-wrap:nowrap;margin-top:4px">
            <label for="gg-tw" style="font-size:12px;white-space:nowrap">Desired weight</label>
            <div style="width:80px;flex-shrink:0">${spinInputHtml(`id="gg-tw" type="number" min="1" max="500" step="1" value="${targetW}"`)}</div>
          </div>
        </div>
        <fieldset class="dlg-groupbox" style="flex:1">
          <legend>Kind of work</legend>
          <div class="dlg-split" style="gap:10px;align-items:flex-start">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 10px;flex-shrink:0">
              <label class="dlg-radio"><input type="radio" name="gg-pal" value="0" ${pal === 0 ? "checked" : ""} /> very light</label>
              <label class="dlg-radio"><input type="radio" name="gg-pal" value="3" ${pal === 3 ? "checked" : ""} /> heavy</label>
              <label class="dlg-radio"><input type="radio" name="gg-pal" value="1" ${pal === 1 ? "checked" : ""} /> light</label>
              <label class="dlg-radio"><input type="radio" name="gg-pal" value="4" ${pal === 4 ? "checked" : ""} /> very heavy</label>
              <label class="dlg-radio"><input type="radio" name="gg-pal" value="2" ${pal === 2 ? "checked" : ""} /> medium</label>
            </div>
            <div class="dlg-col" style="flex:1;min-width:0;gap:4px">
              <label for="gg-sport" style="font-size:11px;color:var(--muted)">Activities (kJ/(kg*h))</label>
              <select id="gg-sport" class="en-act-sel" style="width:100%">${actOpts || `<option value="0">[20] Sport</option>`}</select>
              <div class="flex-row" style="justify-content:flex-end;flex-wrap:nowrap;gap:6px">
                <span style="font-size:11.5px;color:var(--muted)">min</span>
                <div style="width:74px">${spinInputHtml(`id="gg-smin" type="number" min="0" max="1440" step="1" value="${sportMin}"`)}</div>
              </div>
            </div>
          </div>
        </fieldset>
        <div class="dlg-vbtns" style="width:94px">
          <button type="button" id="gg-clip">Clipboard</button>
          <button type="button" id="gg-print">Print</button>
          <button type="button" id="gg-close" class="btn-primary">Close</button>
        </div>
      </div>`,
    onMount: (bd) => {
      const sportEl = bd.querySelector("#gg-sport");
      if (sportEl.options.length > sportIdx) sportEl.value = String(sportIdx);
      const wrap = bd.querySelector("#gg-svg-wrap");

      const redraw = async () => {
        d1 = Math.max(100, Math.min(10000, parseFloat(bd.querySelector("#gg-d1").value) || d1));
        d2 = Math.max(100, Math.min(10000, parseFloat(bd.querySelector("#gg-d2").value) || d2));
        targetW = Math.max(1, Math.min(500, parseFloat(bd.querySelector("#gg-tw").value) || targetW));
        const palChecked = bd.querySelector('input[name="gg-pal"]:checked');
        pal = palChecked ? parseInt(palChecked.value, 10) : 99;
        sportIdx = parseInt(sportEl.value || "0", 10);
        sportMin = Math.max(0, Math.min(1440, parseFloat(bd.querySelector("#gg-smin").value) || 0));
        const sportRate = state.activities[sportIdx]?.[0] ?? 20;

        // Preserve TEnergy rows 0..7 and map diagram combo + min to row 8 (TGrafikFormG__sehrleichtClick)
        const actRates = [...(baseProfile.activityRates || [0, 2, 4, 8, 15, 25, 35, 45, 60])];
        const actMins = [...(baseProfile.activityMinutes || [420, 1020, 0, 0, 0, 0, 0, 0, 0])];
        if (pal <= 4) actMins[1] = 0;
        actRates[8] = sportRate;
        actMins[8] = sportMin;

        const sim = await invoke("simulate_weight_curve_cmd", {
          input: {
            profile: {
              sex: baseProfile.sex,
              age: baseProfile.age,
              heightCm: baseProfile.heightCm,
              weightKg: baseProfile.weightKg,
              palIndex: pal,
              activityRates: actRates,
              activityMinutes: actMins,
            },
            diet1Kcal: d1,
            diet2Kcal: d2,
            targetWeightKg: targetW,
            isGain,
          },
        });

        const chartTitle = isGain
          ? "Expected weight gain calculated for two diets"
          : "Expected weight reduction calculated for two diets";
        const palLbl = ["very light", "light", "medium", "heavy", "very heavy"][pal] || "";
        const sportLbl = sportMin > 0 ? ` + ${sportMin} min ${state.activities[sportIdx]?.[1] || "Sport"}` : "";
        lastSummary = `${chartTitle} (${d1} vs ${d2} kcal -> ${targetW} kg${palLbl ? ", " + palLbl : ""}${sportLbl}): `
          + `Diet 1: ${sim.weeks1.toFixed(1)} wks · Diet 2: ${sim.weeks2.toFixed(1)} wks`;

        // Native TGrafikFormG__DrawSign (0x4f0b38) 613x369 geometry
        const W = 613, H = 369, ML = 36, MR = 26, MT = 36, MB = 26;
        const plotW = W - ML - MR;
        const plotH = H - MT - MB;
        const d1Days = Math.round(sim.weeks1 * 7);
        const d2Days = Math.round(sim.weeks2 * 7);
        const maxDays = Math.max(d1Days, d2Days, 7);
        const numWeeks = Math.max(1, Math.trunc(maxDays / 7));
        const weekLabelStep = Math.max(1, Math.trunc(numWeeks / 10));

        const yMin = isGain ? Math.min(sim.startWeightKg, sim.targetWeightKg) : Math.min(sim.targetWeightKg, sim.startWeightKg);
        const yMax = Math.max(yMin + 1, isGain ? Math.max(sim.startWeightKg, sim.targetWeightKg) : Math.max(sim.startWeightKg, sim.targetWeightKg));
        const yDiff = Math.max(1, Math.round(yMax - yMin));
        const yLabelStep = Math.max(1, Math.trunc(yDiff / 10));

        const sxDay = (wk) => ML + ((wk * 7) / maxDays) * plotW;
        const txWeek = (w) => ML + (w / numWeeks) * plotW;
        const sy = (kg) => H - MB - ((kg - yMin) / (yMax - yMin)) * plotH;
        const clampY = (kg) => Math.max(yMin, Math.min(yMax, kg));
        const toPoly = (pts) => pts.map(([wk, kg]) => `${sxDay(wk).toFixed(1)},${sy(clampY(kg)).toFixed(1)}`).join(" ");

        const yTicksHtml = Array.from({ length: yDiff + 1 }, (_, k) => {
          const wv = Math.round(yMin) + k;
          const yp = sy(wv).toFixed(1);
          const lbl = ((k + 1) % yLabelStep === 0 || (yDiff <= 10))
            ? `<text x="${ML - 7}" y="${(parseFloat(yp) + 3.5).toFixed(1)}" text-anchor="end" font-size="10.5" fill="var(--text)">${wv}</text>`
            : "";
          return `<line x1="${ML - 3}" y1="${yp}" x2="${ML + 3}" y2="${yp}" stroke="var(--text)" stroke-width="1"/>${lbl}`;
        }).join("");

        const xTicksHtml = Array.from({ length: numWeeks }, (_, i) => {
          const w = i + 1;
          const xp = txWeek(w).toFixed(1);
          const lbl = w % weekLabelStep === 0
            ? `<text x="${xp}" y="${H - MB + 15}" text-anchor="middle" font-size="10.5" fill="var(--text)">${w}</text>`
            : "";
          return `<line x1="${xp}" y1="${H - MB - 3}" x2="${xp}" y2="${H - MB + 3}" stroke="var(--text)" stroke-width="1"/>${lbl}`;
        }).join("");

        const legX = W - 148;
        const legY = MT + 12;
        const workLines = [];
        if (pal <= 4) {
          workLines.push("Kind of work");
          workLines.push(palLbl);
        }
        if (sportMin > 0) {
          workLines.push(state.activities[sportIdx]?.[1] || "Sport");
          workLines.push(`${sportMin} min`);
        }

        wrap.innerHTML = `<svg id="gg-svg-canvas" class="svg-chart" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
          <text x="${W / 2}" y="20" text-anchor="middle" font-size="15" font-weight="700" fill="var(--text)">${esc(chartTitle)}</text>
          <text x="${ML + 6}" y="${MT - 10}" font-size="12" fill="var(--text)">kg</text>
          <line x1="${ML}" y1="${MT - 6}" x2="${ML}" y2="${H - MB + 6}" stroke="var(--text)" stroke-width="1.2"/>
          <line x1="${ML - 16}" y1="${H - MB}" x2="${W - 8}" y2="${H - MB}" stroke="var(--text)" stroke-width="1.2"/>
          ${yTicksHtml}
          ${xTicksHtml}
          <text x="${W - 10}" y="${H - 5}" text-anchor="end" font-size="12" fill="var(--text)">Weeks</text>
          <polyline fill="none" stroke="#0000ff" stroke-width="2" points="${toPoly(sim.points1)}"/>
          <polyline fill="none" stroke="#ff0000" stroke-width="2" points="${toPoly(sim.points2)}"/>
          <rect x="${legX}" y="${legY - 8}" width="9" height="9" fill="#0000ff"/>
          <text x="${legX + 14}" y="${legY}" font-size="13" fill="#0000ff">${Math.round(d1)} Kcal</text>
          <circle cx="${legX + 4.5}" cy="${legY + 12.5}" r="4.5" fill="#ff0000"/>
          <text x="${legX + 14}" y="${legY + 17}" font-size="13" fill="#ff0000">${Math.round(d2)} Kcal</text>
          ${workLines.map((ln, idx) => `<text x="${legX}" y="${legY + 38 + idx * 14}" font-size="11" fill="var(--text)">${esc(ln)}</text>`).join("")}
        </svg>`;
      };

      ["#gg-d1", "#gg-d2", "#gg-tw", "#gg-sport", "#gg-smin"].forEach((s) => {
        bd.querySelector(s).oninput = redraw;
        bd.querySelector(s).onchange = redraw;
      });
      bd.querySelectorAll('input[name="gg-pal"]').forEach((r) => { r.onchange = redraw; });
      bd.querySelector("#gg-clip").onclick = async () => {
        const svg = bd.querySelector("#gg-svg-canvas");
        if (!svg) {
          openMessageModal({ title: "Clipboard", message: "No chart data available to copy." });
          return;
        }
        const ok = await copySvgToWhiteClipboard(svg, lastSummary);
        openMessageModal({
          title: "Clipboard",
          message: ok
            ? "The diagram is saved in the clipboard and can be integrated in another application."
            : "Failed to copy diagram to clipboard.",
        });
      };
      bd.querySelector("#gg-print").onclick = () => {
        const svg = bd.querySelector("#gg-svg-canvas");
        if (!svg) {
          openMessageModal({ title: "Print", message: "No chart data available to print." });
          return;
        }
        printIsolatedHtml(`<div class="print-row">${serializeLightSvg(svg)}</div>`);
      };
      bd.querySelector("#gg-close").onclick = closeModal;
      redraw();
    },
    onClose: () => document.getElementById("ns-print-frame")?.remove(),
  });
}

const DEFAULT_OPT_ACTIVITIES = [
  [4, "Light work"],
  [8, "Walking"],
  [15, "Cycling 15 km/h"],
  [25, "Swimming light"],
  [35, "Running 8 km/h"],
  [45, "Running 10 km/h"],
  [60, "Running 14 km/h"],
];

export function openEnergyModal(onApplyTarget) {
  if (!state.loaded) return;
  const ep = state.energyProfile;
  const palNames = ["very light", "light", "medium", "heavy", "very heavy"];
  const uLbl = `${unitEnergyLabel()}/day`;
  const actOpts = (slotIdx, selectedIdx) => {
    const [defRate, defLbl] = DEFAULT_OPT_ACTIVITIES[slotIdx];
    const opt = (a, idx) => `<option value="${idx}" ${idx === selectedIdx ? "selected" : ""}>[${a[0]}] ${esc(a[1])}</option>`;
    const occSplit = Number.isInteger(state.occupationCount) ? state.occupationCount : 31;
    const occ = state.activities.slice(0, occSplit).map((a, idx) => opt(a, idx)).join("");
    const spr = state.activities.slice(occSplit).map((a, idx) => opt(a, idx + occSplit)).join("");
    return `<option value="-1" ${selectedIdx < 0 ? "selected" : ""}>[${defRate}] ${esc(defLbl)}</option>`
      + (occ ? `<optgroup label="Activities (kJ/(kg*h))">${occ}</optgroup>` : "")
      + (spr ? `<optgroup label="Sport">${spr}</optgroup>` : "");
  };

  const preSnap = captureUndoSnapshot();
  showModal({
    title: "Energy requirement:",
    width: "800px",
    helpTopic: 3,
    footerAlign: "between",
    onClose: () => commitMutation(() => {}, { preSnap }),
    bodyHtml: `
      <div class="dlg-split">
        <div class="dlg-col" style="width:356px;flex-shrink:0">
          <fieldset class="dlg-groupbox">
            <legend>Personal data</legend>
            <div class="dlg-split" style="gap:10px;align-items:flex-start">
              <div class="dlg-col" style="flex:1">
                <div class="field"><label>Name</label><input id="en-name" type="text" maxlength="23" value="${esc(ep.name || "")}" tabindex="1" /></div>
                <div class="dlg-split" style="gap:8px;align-items:flex-start">
                  <div class="dlg-col" style="gap:6px;flex:1">
                    <div class="flex-row" style="gap:6px;flex-wrap:nowrap"><div style="width:70px">${spinInputHtml(`id="en-age" type="number" min="15" max="99" value="${ep.age}" tabindex="2"`)}</div><span style="font-size:11.5px;color:var(--muted);white-space:nowrap">Age</span></div>
                    <div class="flex-row" style="gap:6px;flex-wrap:nowrap"><div style="width:70px">${spinInputHtml(`id="en-h" type="number" min="120" max="250" value="${ep.heightCm}" tabindex="3"`)}</div><span style="font-size:11.5px;color:var(--muted);white-space:nowrap">Height (cm)</span></div>
                    <div class="flex-row" style="gap:6px;flex-wrap:nowrap"><div style="width:70px">${spinInputHtml(`id="en-w" type="number" min="30" max="500" value="${ep.weightKg}" tabindex="4"`)}</div><span style="font-size:11.5px;color:var(--muted);white-space:nowrap">Weight (kg)</span></div>
                  </div>
                  <div class="dlg-col" style="gap:8px;padding-top:4px;flex-shrink:0">
                    <label class="dlg-radio"><input type="radio" name="en-sex" value="w" ${ep.sex === "w" ? "checked" : ""} tabindex="5" /> female</label>
                    <label class="dlg-radio"><input type="radio" name="en-sex" value="m" ${ep.sex === "m" ? "checked" : ""} tabindex="6" /> male</label>
                  </div>
                </div>
              </div>
              <fieldset class="dlg-groupbox" style="width:118px;flex-shrink:0">
                <legend>Kind of work</legend>
                ${palNames.map((nm, i) => `<label class="dlg-radio"><input type="radio" name="en-pal" value="${i}" ${ep.palIndex === i ? "checked" : ""} /> ${nm}</label>`).join("")}
                <button type="button" id="en-info" style="margin-top:2px">Info</button>
              </fieldset>
            </div>
          </fieldset>

          <fieldset class="dlg-groupbox">
            <legend>Result</legend>
            <div class="en-result-grid">
              <div><div style="color:var(--muted)">Basal</div><b class="en-val-badge" id="en-bmr">—</b></div>
              <div><div style="color:var(--muted)">Additional</div><b class="en-val-badge" id="en-act">—</b></div>
              <div><div style="color:var(--muted)">Sum</div><b class="en-val-badge" id="en-tot">—</b></div>
              <div style="grid-column:1 / 3">
                <div class="flex-row" style="justify-content:space-between;flex-wrap:nowrap;gap:6px;margin-bottom:6px">
                  <span id="en-bmi-range" style="color:var(--muted);white-space:nowrap">BMI (19- 24)</span>
                  <b class="en-bmi-badge" id="en-bmi">—</b>
                </div>
                <div class="bmi-track" id="en-bmi-track"><div class="bmi-marker" id="en-bmi-mk"></div></div>
              </div>
              <div class="dlg-col" style="gap:2px">
                <div style="color:var(--muted)">Recommended:</div>
                <div style="font-size:10.5px;color:var(--muted)" id="en-bmi-rec">(BMI = 21.0)</div>
                <b class="en-val-badge" id="en-rec" style="margin-top:2px">—</b>
              </div>
            </div>
            <div class="flex-row" style="justify-content:space-between;margin-top:6px">
              <button type="button" id="en-loss-btn" style="flex:1">Weight reduction diagram</button>
              <button type="button" id="en-gain-btn" style="flex:1">Weight gain diagram</button>
            </div>
          </fieldset>
        </div>

        <fieldset class="dlg-groupbox" style="flex:1">
          <legend>Optional data</legend>
          <div class="opt-row" style="color:var(--muted);font-weight:600">
            <span>min</span>
            <span class="en-act-static">[kJ/(kg*h)] Energy costs</span>
            <span style="text-align:right">${uLbl}</span>
          </div>
          ${Array.from({ length: 9 }, (_, r) => {
            const minVal = ep.activityMinutes[r] ?? (r === 0 ? 420 : r === 1 ? 1020 : 0);
            const mid = r === 0 ? `<span class="en-act-static">[0] Sleeping</span>`
              : r === 1 ? `<span class="en-act-static">[2] Eating or sitting</span>`
              : `<select class="en-act-sel" data-idx="${r}">${actOpts(r - 2, ep.activityChoices?.[r - 2] ?? -1)}</select>`;
            return `<div class="opt-row">
              ${spinInputHtml(`class="en-act-min" data-idx="${r}" type="number" min="0" max="1440" value="${minVal}"`)}
              ${mid}
              <span class="opt-kcal" id="en-ak-${r}">0</span>
            </div>`;
          }).join("")}
        </fieldset>
      </div>`,
    buttons: [
      { id: "en-reset-btn", label: "Reset", left: true, onClick: (bd) => {
        openMessageModal({
          title: "Confirm",
          message: "The modified energy costs will be deleted?",
          buttons: [
            { label: "No" },
            { label: "Yes", primary: true, onClick: () => {
              bd.querySelectorAll('input[name="en-pal"]').forEach((r) => { r.checked = false; });
              bd.querySelectorAll(".en-act-sel").forEach((sel) => { sel.value = "-1"; });
              ep.activityRates = [0, 2, ...DEFAULT_OPT_ACTIVITIES.map(([r]) => r)];
              const defMins = [420, 1020, 0, 0, 0, 0, 0, 0, 0];
              bd.querySelectorAll(".en-act-min").forEach((inp, idx) => { inp.value = String(defMins[idx]); });
              bd.dispatchEvent(new CustomEvent("en-recalc"));
            }},
          ],
        });
      }},
      { label: "Print", onClick: async () => {
        const res = await invoke("compute_energy_req", { input: ep });
        const sexLbl = ep.sex === "m" ? "male" : "female";
        const palNamesArr = ["very light", "light", "medium", "heavy", "very heavy"];
        const rtf = [
          `${RTF_A4_TUR_PREAMBLE}\\pard\\f0\\fs30\\b Energy requirement: ${escRtf(ep.name || "")} \\par\\par `,
          `\\f0\\fs26\\b Personal data\\b0\\fs24\\tql\\tx3200 \\par\\par `,
          `Age: \\tab ${ep.age} years\\par `,
          `Height: \\tab ${ep.heightCm} cm\\par `,
          `Weight: \\tab ${ep.weightKg} kg\\par `,
          `Sex: \\tab ${sexLbl}\\par `,
          `BMI: \\tab ${formatNative(res.bmi, 1)} (Optimum: ${roundHalfUp(res.bmiOptLow)} - ${roundHalfUp(res.bmiOptHigh)})\\par\\par `,
          `\\f0\\fs26\\b Activity / Kind of work\\b0\\fs24 \\par\\par `,
        ];
        if (ep.palIndex <= 4) {
          rtf.push(`Kind of work: \\tab ${palNamesArr[ep.palIndex]}\\par\\par `);
        }
        const actLabels = ["[0] Sleeping", "[2] Eating or sitting", ...DEFAULT_OPT_ACTIVITIES.map(([r, l], j) => {
          const ci = ep.activityChoices?.[j] ?? -1;
          return ci >= 0 && state.activities[ci] ? `[${state.activities[ci][0]}] ${state.activities[ci][1]}` : `[${r}] ${l}`;
        })];
        for (let r = 0; r < 9; r++) {
          const min = ep.activityMinutes[r] || 0;
          if (min > 0) {
            const kj = (min / 60.0) * (ep.activityRates[r] || 0) * ep.weightKg;
            const disp = state.kcal ? kj / 4.184 : kj;
            rtf.push(`${escRtf(actLabels[r])}\\tab ${min} min (${roundHalfUp(disp)} ${uLbl})\\par `);
          }
        }
        const fVal = (k, j) => `${roundHalfUp(state.kcal ? k : j)} ${uLbl}`;
        const normW = ep.heightCm - 100;
        const diffW = ep.weightKg - normW;
        const pctDiff = normW > 0 ? Math.round((Math.abs(diffW) * 100) / normW) : 0;
        const dirLbl = diffW < 0 ? "% below" : "% over";
        const midBmiVal = formatNative((res.bmiOptLow + res.bmiOptHigh) / 2, 1);
        const sexNoun = ep.sex === "m" ? "year old man" : "year old woman";
        rtf.push(`\\par\\par\\f0\\fs26\\b Result\\b0\\fs24 \\par\\par `);
        rtf.push(`Basal metabolic rate: \\tab ${fVal(res.bmrKcal, res.bmrKj)}\\par `);
        rtf.push(`Additional (activity): \\tab ${fVal(res.activityKcal, res.activityKj)}\\par `);
        rtf.push(`Sum (Total requirement): \\tab ${fVal(res.totalKcal, res.totalKj)}\\par `);
        rtf.push(`Recommended (Opt. BMI ${midBmiVal}, ${formatNative(res.idealWeightKg, 1)} kg): \\tab ${fVal(res.recommendedKcal, res.recommendedKj)}\\par\\par `);
        rtf.push(`\\f0\\fs26\\b Comment to your body weight and energy requirement\\b0\\fs24\\par\\par `);
        rtf.push(`With ${ep.weightKg} kg you are ${pctDiff}${dirLbl} your normal weight of ${roundHalfUp(normW)} kg. `);
        rtf.push(`Normal weight is calculated as height minus 100. A better indicator for overweight is the BMI (body mass index) which is ${formatNative(res.bmi, 1)}. `);
        rtf.push(`The BMI is calculated as weight/(height*height). The optimum BMI is age dependent and would be ${midBmiVal} (${formatNative(res.idealWeightKg, 1)} kg). `);
        rtf.push(`In general a value below 18.5 is regarded as underweight, a value above 25 as overweight and a value above 30 as obesity. More important for the assessment of overweight is the distribution of body fat. The negative effect of overweight is mainly due to fat depots at the belly. Elsewhere fat depots are not so important.\\par\\par `);
        rtf.push(`As ${ep.age} ${sexNoun}, you have approximately an energy requirement of ${fVal(res.totalKcal, res.totalKj)}. `);
        rtf.push(`For the optimum BMI the recommended energy intake would be approx. ${fVal(res.recommendedKcal, res.recommendedKj)}.\\pard\\par }`);
        await openRawRtf(rtf.join(""));
      }},
      { label: "Help", onClick: () => openHelpModal("contents", 3) },
      { label: "Close", primary: true, onClick: closeModal },
    ],
    onMount: (bd) => {
      const beforeJson = JSON.stringify(ep);
      const safeNum = (raw, fallback, min, max, isInt = false) => {
        const n = parseNativeFloat(raw);
        const base = Number.isFinite(fallback) ? fallback : min;
        const v = Number.isFinite(n) ? (isInt ? Math.trunc(n) : n) : base;
        return Math.max(min, Math.min(max, v));
      };
      const recalc = async (isUserEdit = false) => {
        const palChecked = bd.querySelector('input[name="en-pal"]:checked');
        const choices = Array.from(bd.querySelectorAll(".en-act-sel")).map((s) => parseInt(s.value ?? "-1", 10));
        const next = {
          name: bd.querySelector("#en-name").value,
          sex: bd.querySelector('input[name="en-sex"]:checked')?.value || "w",
          age: safeNum(bd.querySelector("#en-age").value, ep.age, 15, 99, true),
          heightCm: safeNum(bd.querySelector("#en-h").value, ep.heightCm, 120, 250),
          weightKg: safeNum(bd.querySelector("#en-w").value, ep.weightKg, 30, 500),
          palIndex: palChecked ? parseInt(palChecked.value, 10) : 99,
          activityChoices: choices,
          activityRates: [
            0,
            2,
            ...choices.map((ci, j) => (ci >= 0 && state.activities[ci])
              ? state.activities[ci][0]
              : (Number.isFinite(ep.activityRates?.[j + 2]) ? ep.activityRates[j + 2] : DEFAULT_OPT_ACTIVITIES[j][0])),
          ],
          activityMinutes: Array.from(bd.querySelectorAll(".en-act-min")).map((inp) => safeNum(inp.value, 0, 0, 1440, true)),
        };

        for (let r = 0; r < 9; r++) {
          const kjDay = (next.activityMinutes[r] / 60.0) * (next.activityRates[r] || 0) * next.weightKg;
          const disp = state.kcal ? kjDay / 4.184 : kjDay;
          bd.querySelector(`#en-ak-${r}`).textContent = String(roundHalfEven(disp));
        }

        if (isUserEdit) {
          Object.assign(ep, next);
          if (JSON.stringify(ep) !== beforeJson) {
            state.dirty = true;
          }
          savePrefs();
        }
        const res = await invoke("compute_energy_req", { input: next });
        if (isUserEdit) {
          state.targetEnergyKcal = res.recommendedKj > 0 ? (res.recommendedKj / 4.184) : res.recommendedKcal;
        }
        const fmtVal = (kcal, kj) => `${roundHalfEven(state.kcal ? kcal : kj)} ${uLbl}`;
        bd.querySelector("#en-bmr").textContent = fmtVal(res.bmrKcal, res.bmrKj);
        bd.querySelector("#en-act").textContent = fmtVal(res.activityKcal, res.activityKj);
        bd.querySelector("#en-tot").textContent = fmtVal(res.totalKcal, res.totalKj);
        bd.querySelector("#en-bmi-range").textContent = `BMI (${roundHalfEven(res.bmiOptLow)}- ${roundHalfEven(res.bmiOptHigh)})`;
        bd.querySelector("#en-bmi").textContent = formatNative(res.bmi, 1);
        const midBmi = formatNative((res.bmiOptLow + res.bmiOptHigh) / 2, 1);
        bd.querySelector("#en-bmi-rec").textContent = `(BMI = ${midBmi})`;
        bd.querySelector("#en-rec").textContent = fmtVal(res.recommendedKcal, res.recommendedKj);
        // Native TEnergy__DrawSign (0x5733e4): 160x20px Red | Green | Red mapped to BMI 10..50
        const lowPct = Math.max(0, Math.min(100, ((res.bmiOptLow - 10) / 40) * 100));
        const highPct = Math.max(lowPct, Math.min(100, ((res.bmiOptHigh - 10) / 40) * 100));
        bd.querySelector("#en-bmi-track").style.background =
          `linear-gradient(90deg, #ff0000 0%, #ff0000 ${lowPct.toFixed(2)}%, #00ff00 ${lowPct.toFixed(2)}%, #00ff00 ${highPct.toFixed(2)}%, #ff0000 ${highPct.toFixed(2)}%, #ff0000 100%)`;
        const pct = Math.max(1, Math.min(99, ((res.bmi - 10) / 40) * 100));
        bd.querySelector("#en-bmi-mk").style.left = `${pct.toFixed(2)}%`;
      };

      bd.addEventListener("en-recalc", () => recalc(true));
      ["#en-name", "#en-age", "#en-h", "#en-w"].forEach((s) => { bd.querySelector(s).oninput = () => recalc(true); });
      bd.querySelectorAll('input[name="en-sex"]').forEach((el) => { el.onchange = () => recalc(true); });
      bd.querySelectorAll(".en-act-sel").forEach((sel, j) => {
        sel.onchange = () => {
          const ci = parseInt(sel.value ?? "-1", 10);
          if (ci < 0) ep.activityRates[j + 2] = DEFAULT_OPT_ACTIVITIES[j][0];
          recalc(true);
        };
      });
      // Native TEnergy__WertChange 1440-min balancing: when PAL != 100 or Sitting changed -> Sleeping = 1440 - sum; else Sitting = 1440 - sum
      const balance1440 = (changedIdx) => {
        const inputs = Array.from(bd.querySelectorAll(".en-act-min"));
        const vals = inputs.map((inp) => safeNum(inp.value, 0, 0, Infinity, true));
        const hasPal = !!bd.querySelector('input[name="en-pal"]:checked');
        if (!hasPal && changedIdx !== 1) {
          const sumOther = vals.reduce((s, v, j) => (j !== 1 ? s + v : s), 0);
          if (sumOther <= 1440) {
            inputs[1].value = String(1440 - sumOther);
          } else {
            inputs[1].value = "0";
            const excess = sumOther - 1440;
            if (changedIdx === 0) {
              inputs[0].value = String(Math.max(0, vals[0] - excess));
            } else {
              const newSleep = Math.max(0, vals[0] - excess);
              inputs[0].value = String(newSleep);
              const rem = excess - (vals[0] - newSleep);
              if (rem > 0) inputs[changedIdx].value = String(Math.max(0, vals[changedIdx] - rem));
            }
          }
        } else {
          const sumNoSleep = vals.reduce((s, v, j) => (j !== 0 ? s + v : s), 0);
          if (sumNoSleep <= 1440) {
            inputs[0].value = String(1440 - sumNoSleep);
          } else {
            inputs[0].value = "0";
            const clampIdx = hasPal && changedIdx === 0 ? 1 : changedIdx;
            inputs[clampIdx].value = String(Math.max(0, vals[clampIdx] - (sumNoSleep - 1440)));
          }
        }
      };
      // Native sehrleichtClick clears Sitting (row 1), keeps rows 0 & 2..8 intact, and triggers WertChange (balances Sleeping)
      bd.querySelectorAll('input[name="en-pal"]').forEach((el) => {
        el.onchange = () => {
          const inputs = bd.querySelectorAll(".en-act-min");
          if (inputs[1]) inputs[1].value = "0";
          balance1440(1);
          recalc(true);
        };
      });
      bd.querySelectorAll(".en-act-min").forEach((el) => {
        el.oninput = () => {
          balance1440(parseInt(el.dataset.idx, 10));
          recalc(true);
        };
      });
      bd.querySelector("#en-info").onclick = () => openMessageModal({
        title: "Explanation for kind of work",
        message: "very light: only sitting or staying in bed\nlight: only sitting work with less leisure activity\nmedium: partly standing or walking work\nheavy: mainly standing or walking work\nvery heavy: strenous work",
      });
      bd.querySelector("#en-loss-btn").onclick = () => {
        const bmiOptLow = ep.age < 70 ? (0.1 * ep.age + 17.0) : 24.0;
        const bmi = ep.weightKg / Math.pow(ep.heightCm / 100, 2);
        if (bmi <= bmiOptLow) {
          openMessageModal({ title: "Notice", message: "The current weight is already below the optimum BMI" });
          return;
        }
        openWeightDiagramModal(ep, false);
      };
      bd.querySelector("#en-gain-btn").onclick = () => openWeightDiagramModal(ep, true);
      recalc(false);
    },
  });
}

// Native TGrafikForm category bar color table (0x499de2..0x499ee8, converted from BGR TColor)
function chartBarColor(idx) {
  if (idx === 0) return "#FF0000"; // energy
  if (idx === 1 || idx === 6 || idx === 8 || (idx >= 28 && idx <= 40) || idx === 133) return "#0000FF"; // water, alcohol, minerals
  if (idx === 2 || (idx >= 68 && idx <= 92)) return "#008000"; // protein, amino acids
  if (idx === 3 || (idx >= 93 && idx <= 131)) return "#FFFF00"; // fat, PUFA, fatty acids
  if (idx === 4 || idx === 5 || (idx >= 41 && idx <= 67) || idx === 132) return "#800000"; // carbohydr., fiber, sugars
  if ((idx >= 9 && idx <= 27) || idx === 134 || idx === 135) return "#FF00FF"; // vitamins
  return "#0000FF";
}

function buildMainChartSvg(analysis) {
  const rows = (analysis?.rows || []).filter((r) => r.pctOfRec != null);
  if (!rows.length) return { rows: [], svgHtml: "", printHtml: "" };
  const W = 630;
  const Y_TOP = 64;
  const PITCH = 22;
  const BAR_H = 19;
  const H = Y_TOP + rows.length * PITCH + 12;

  const measureCanvas = document.createElement("canvas").getContext("2d");
  const measureName = (s) => {
    if (!measureCanvas) return String(s ?? "").length * 6.0;
    measureCanvas.font = "11px sans-serif";
    return measureCanvas.measureText(String(s ?? "")).width;
  };
  const measurePct = (s) => {
    if (!measureCanvas) return String(s ?? "").length * 5.2;
    measureCanvas.font = "9.5px sans-serif";
    return measureCanvas.measureText(String(s ?? "")).width;
  };
  const ellipsizeName = (s, maxPx) => {
    const str = String(s ?? "");
    if (measureName(str) <= maxPx) return str;
    let lo = 0, hi = str.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (measureName(`${str.slice(0, mid).trimEnd()}…`) <= maxPx) lo = mid;
      else hi = mid - 1;
    }
    const cut = str.slice(0, lo).trimEnd();
    return cut ? `${cut}…` : "…";
  };
  const pctLabels = rows.map((r) => `(${roundHalfEven(Math.max(0, r.pctOfRec))}%)`);
  const maxNameW = Math.max(0, ...rows.map((r) => measureName(r.name)));
  const maxPctLblW = Math.max(0, ...pctLabels.map((s) => measurePct(s)));
  const X0 = Math.min(165, Math.max(114, Math.ceil(maxNameW + 18)));
  const rightReserve = Math.max(58, Math.ceil(maxPctLblW + 10));
  const availW = W - X0 - rightReserve;
  const maxNameArea = X0 - 18;
  const maxPct = Math.max(120, ...rows.map((r) => Math.max(0, r.pctOfRec)));
  const miniX = 415;
  const pxPer100 = Math.min(200, availW / (maxPct / 100), Math.max(40, miniX - 50 - X0));
  const sx100 = X0 + pxPer100;
  const lightVars = (s) => s.replaceAll("var(--text)", "#000000").replaceAll("var(--card)", "#ffffff");

  const mp = analysis?.macroPct || { protein: 0, fat: 0, carb: 0, alcohol: 0 };
  const macroSum = (mp.protein || 0) + (mp.fat || 0) + (mp.carb || 0) + (mp.alcohol || 0);
  const hasMacros = macroSum > 0;
  const miniScale = 1.45;
  const macroPairs = [
    { label: "protein", rec: 12, actual: mp.protein || 0, y: 6 },
    { label: "fat", rec: 30, actual: mp.fat || 0, y: 25 },
    { label: "carbohydr.", rec: 58, actual: mp.carb || 0, y: 44 },
  ];
  const miniBarsSvg = macroPairs.map((m) => {
    const wRec = m.rec * miniScale;
    const wAct = hasMacros ? Math.min(92, Math.max(0, m.actual)) * miniScale : 0;
    const lblX = miniX + wRec + 4;
    return `
      <rect x="${miniX}" y="${m.y}" width="${wRec.toFixed(1)}" height="6" fill="#008000" stroke="var(--text)" stroke-opacity="0.45" stroke-width="0.6" />
      <text x="${lblX.toFixed(1)}" y="${m.y + 6}" font-size="10" fill="var(--text)">${m.label}</text>
      ${hasMacros ? `<rect x="${miniX}" y="${m.y + 8}" width="${wAct.toFixed(1)}" height="6" fill="#FF0000" stroke="var(--text)" stroke-opacity="0.45" stroke-width="0.6" />` : ""}`;
  }).join("");

  const miniLegendSvg = `
    <g class="chart-mini-legend">
      <rect x="550" y="6" width="7" height="7" fill="#008000" stroke="var(--text)" stroke-opacity="0.55" stroke-width="0.6" />
      <text x="561" y="13" font-size="10.5" fill="var(--text)">recom.%</text>
      <rect x="550" y="18" width="7" height="7" fill="#FF0000" stroke="var(--text)" stroke-opacity="0.55" stroke-width="0.6" />
      <text x="561" y="25" font-size="10.5" fill="var(--text)">actual%</text>
    </g>`;

  const renderBarRow = (r, i, y, guideRowH) => {
    const pct = Math.max(0, r.pctOfRec);
    const pctRound = roundHalfEven(pct);
    const wBar = Math.max(1, (pct / 100) * pxPer100);
    const color = chartBarColor(r.index);
    const lblTxt = `(${pctRound}%)`;
    const dispName = ellipsizeName(r.name, maxNameArea);
    const isPrint = guideRowH != null;
    const labelY = y + 13;
    const pctY = y + 10;
    const guide = isPrint
      ? `<rect class="chart-100-guide" x="${(sx100 - 2.2).toFixed(1)}" y="${y}" width="2.2" height="${guideRowH}" fill="var(--card)" stroke="var(--text)" stroke-opacity="0.75" stroke-width="0.9" />`
      : "";
    return `<g class="chart-bar-row" data-idx="${r.index}" data-pct="${pctRound}">
      <title>${esc(r.name)}: ${pctRound}%</title>
      <text x="10" y="${labelY}" font-size="11" fill="var(--text)">${esc(dispName)}</text>
      <rect x="${X0}" y="${y}" width="${wBar.toFixed(1)}" height="${BAR_H}" fill="${color}" stroke="var(--text)" stroke-opacity="0.5" stroke-width="0.8" />
      <text x="${(X0 + wBar + 3).toFixed(1)}" y="${pctY}" font-size="9.5" fill="var(--text)">${lblTxt}</text>
    </g>${guide}`;
  };

  const barsSvg = rows.map((r, i) => renderBarRow(r, i, Y_TOP + i * PITCH, null)).join("");
  const guideHeight = rows.length * PITCH - (PITCH - BAR_H);
  const svgHtml = `<svg id="chart-svg-canvas" class="svg-chart chart-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    <text x="10" y="22" font-size="14" font-weight="600" fill="var(--text)">% fulfillment of the recommended nutrient intake</text>
    <g class="chart-mini-macro">${miniBarsSvg}${miniLegendSvg}</g>
    <rect x="${X0}" y="42" width="${pxPer100.toFixed(1)}" height="20" fill="none" stroke="var(--text)" stroke-opacity="0.7" stroke-width="1" />
    <text x="${(sx100 + 6).toFixed(1)}" y="56" font-size="11" fill="var(--text)">(100 %)</text>
    ${barsSvg}
    <rect class="chart-100-guide" x="${(sx100 - 2.2).toFixed(1)}" y="62" width="2.2" height="${guideHeight}" fill="var(--card)" stroke="var(--text)" stroke-opacity="0.75" stroke-width="0.9" />
  </svg>`;

  const printMini = lightVars(`${miniBarsSvg}${miniLegendSvg}`);
  const printHeader = `<div class="print-hdr" style="margin-bottom:0;width:${W}px;max-width:100%"><svg viewBox="0 0 ${W} 64" width="${W}" height="64" style="display:block;width:100%;height:auto">
    <text x="10" y="22" font-size="14" font-weight="600" fill="#000000">% fulfillment of the recommended nutrient intake</text>
    ${printMini}
    <rect x="${X0}" y="42" width="${pxPer100.toFixed(1)}" height="20" fill="none" stroke="#000000" stroke-opacity="0.7" stroke-width="1" />
    <text x="${(sx100 + 6).toFixed(1)}" y="56" font-size="11" fill="#000000">(100 %)</text>
    <rect class="chart-100-guide" x="${(sx100 - 2.2).toFixed(1)}" y="62" width="2.2" height="2" fill="#ffffff" stroke="#000000" stroke-opacity="0.75" stroke-width="0.9" />
  </svg></div>`;
  const printRows = rows.map((r, i) => {
    const guideRowH = i === rows.length - 1 ? BAR_H : PITCH;
    return `<div class="print-row" style="width:${W}px;max-width:100%"><svg viewBox="0 0 ${W} ${PITCH}" width="${W}" height="${PITCH}" style="display:block;width:100%;height:auto">${lightVars(renderBarRow(r, i, 0, guideRowH))}</svg></div>`;
  }).join("");
  const printHtml = `${printHeader}${printRows}`;
  return { rows, svgHtml, printHtml };
}

// 9. TGrafikForm (Diagram Ctrl+G — 627x416 native HORIZONTAL bar chart + mini macro chart + Help/Clipboard/Print/Close)
export function openChartModal() {
  const analysis = state.workspaceResult?.analysis;
  const { rows, svgHtml, printHtml } = buildMainChartSvg(analysis);
  const chartHtml = rows.length
    ? `<div class="chart-scroll-box">${svgHtml}</div>`
    : `<div style="padding:24px;text-align:center;color:var(--muted)">No recommendation values for selected nutrients.</div>`;

  showModal({
    title: "Chart",
    width: "680px",
    bodyHtml: chartHtml,
    buttons: [
      { label: "Help", onClick: () => openHelpModal("contents", 6) },
      { label: "Clipboard", onClick: async (bd) => {
        const svg = bd.querySelector("#chart-svg-canvas");
        if (!svg || !rows.length) {
          openMessageModal({ title: "Clipboard", message: "No chart data to copy." });
          return;
        }
        const txt = rows.map((r) => `${r.name}\t(${roundHalfEven(Math.max(0, r.pctOfRec))}%)`).join("\n");
        const ok = await copySvgToWhiteClipboard(svg, txt);
        if (!ok) {
          openMessageModal({ title: "Clipboard", message: "Failed to copy diagram to clipboard." });
          return;
        }
        openMessageModal({ title: "Clipboard", message: "The diagram is saved in the clipboard and can be integrated in another application." });
      }},
      { label: "Print", onClick: () => {
        if (!printHtml) {
          openMessageModal({ title: "Print", message: "No chart data to print." });
          return;
        }
        printIsolatedHtml(printHtml);
      }},
      { label: "Close", primary: true, onClick: closeModal },
    ],
    onClose: () => document.getElementById("ns-print-frame")?.remove(),
  });
}

// 10. Native Direct RTF Output (Printout Ctrl+P & Display Box Printer)
export async function openPrintoutModal(boxOnly = false) {
  const res = state.workspaceResult?.analysis;
  if (!res) return;
  const escPath = escRtf(state.currentFilePath || "");
  if (boxOnly) {
    if (state.displayMode === "NC") {
      // Native TMain__Plannaehrstoffe (0x558c20) exports all grid food rows x active nutrients to excel.txt
      const activeIdxs = state.displayIndices.filter((ni) => state.meta[ni]?.name?.trim());
      const hdr = ["Food", "Amount", ...activeIdxs.map((ni) => {
        const m = state.meta[ni];
        return `${m.short_name} (${ni === 0 ? unitEnergyLabel() : m.unit})`;
      })];
      const gv = state.workspaceResult?.gridValues || [];
      const tsvRows = [hdr.join("\t")];
      state.rows.forEach((r, ri) => {
        if (r.kind === "heading") {
          tsvRows.push(r.name.trim());
        } else if (r.kind === "food") {
          const nMap = new Map(activeIdxs.map((ni, pos) => [ni, gv[ri]?.nutrients?.[pos]]));
          const cols = activeIdxs.map((ni) => {
            const v = nMap.get(ni);
            return v != null ? formatNative(v, 1) : "-";
          });
          tsvRows.push([r.name, `${formatNative(r.grams, 1)} g`, ...cols].join("\t"));
        }
      });
      await openGeneratedTsvPublic(tsvRows.join("\r\n"), "excel.txt");
      return;
    }

    const activeFood = state.rows[state.activeCell.row]?.kind === "food" ? state.rows[state.activeCell.row] : null;
    let headingTitle = `Total analysis of the food record:  ${escPath}`;
    if (state.displayMode === "FA") {
      headingTitle = `100 g ${escRtf((activeFood?.name || "").trim())} contains:`;
    } else if (state.displayMode === "MA") {
      headingTitle = `Sum for this meal: ${escRtf(activeFood?.meal || state.rows[state.activeCell.row]?.meal || "")}`;
    } else if (state.displayMode === "AN") {
      headingTitle = `Percentage comparison for the food record:  ${escPath}`;
    }

    const mp = res.macroPct || { protein: 0, fat: 0, carb: 0, alcohol: 0 };
    const macroSum = (mp.protein || 0) + (mp.fat || 0) + (mp.carb || 0) + (mp.alcohol || 0);
    const macroPctMap = { 2: mp.protein, 3: mp.fat, 4: mp.carb, 8: mp.alcohol };
    const rtfLines = [
      `${RTF_A4_PREAMBLE}\\pard\\f0\\fs30 \\b ${headingTitle}\\b0\\par \\fs24\\tqdec\\tx3000\\par `,
    ];
    for (const r of res.rows) {
      if (state.displayMode === "AN") {
        const val = r.pctOfRec != null && r.recommended > 0 ? `${formatNative(r.pctOfRec, 1)} %` : "      - %";
        rtfLines.push(`${escRtf(r.name)}\\tab  ${val}\\par `);
      } else {
        const mTag = macroPctMap[r.index] != null
          ? ` (${String(macroSum > 0.0001 ? roundHalfEven(macroPctMap[r.index]) : 0).padStart(2, " ")}%)`
          : "";
        rtfLines.push(`${escRtf(r.name)}${mTag}\\tab  ${formatNative(r.amount, 1)} ${escRtf(r.unit)}\\par `);
      }
    }
    rtfLines.push("\\pard\\par\\par}");
    await openRawRtf(rtfLines.join(""));
    return;
  }

  // Native Print with diagram (%Vergleich-comb) silently copies white-bg chart bitmap to clipboard
  if (state.printWithDiagram) {
    const { svgHtml } = buildMainChartSvg(res);
    if (svgHtml) {
      const tmpWrap = document.createElement("div");
      tmpWrap.innerHTML = svgHtml;
      await copySvgToWhiteClipboard(tmpWrap.firstElementChild, "");
    }
  }

  const p1 = state.printNutrientIndices?.[0] ?? 0;
  const p2 = state.printNutrientIndices?.[1] ?? 4;
  const printCols = [p1, p2].filter((ni) => ni != null && ni >= 0 && state.meta[ni]?.name?.trim());
  const dispIdxPos = new Map(state.displayIndices.map((ni, pos) => [ni, pos]));
  const gv = state.workspaceResult?.gridValues || [];
  const nutMeta = (ni) => {
    const m = state.meta[ni];
    return {
      shortName: m?.short_name || "",
      fullName: m?.name || m?.short_name || "",
      unit: ni === 0 ? unitEnergyLabel() : (m?.unit || ""),
    };
  };
  const fmtAmt = (g) => (Math.abs(g - Math.round(g)) < 1e-4 ? String(Math.round(g)) : formatNative(g, 1));

  // Ensure TA summary (all active nutrients for Meal analysis % and Result table) & missing printout columns in one pass
  let summaryAnalysis = res;
  let extraGridVals = null;
  const missingCols = printCols.filter((ni) => !dispIdxPos.has(ni));
  if (state.displayMode !== "TA") {
    try {
      const taWs = await invoke("compute_workspace", {
        rows: state.rows,
        activeRow: state.activeCell.row,
        displayIndices: state.displayIndices,
        recFile: state.recFile,
        recGroupIndex: state.recGroupIndex,
        kcal: state.kcal,
        days: state.days,
        use123058: state.use123058,
        targetEnergyKcal: state.targetEnergyKcal,
        displayMode: "TA",
      });
      if (taWs?.analysis) summaryAnalysis = taWs.analysis;
    } catch {}
  }
  if (missingCols.length) {
    try {
      const wsExtra = await invoke("compute_workspace", {
        rows: state.rows,
        activeRow: state.activeCell.row,
        displayIndices: printCols,
        recFile: state.recFile,
        recGroupIndex: state.recGroupIndex,
        kcal: state.kcal,
        days: state.days,
        use123058: state.use123058,
        targetEnergyKcal: state.targetEnergyKcal,
        displayMode: "TA",
      });
      extraGridVals = wsExtra?.gridValues || null;
    } catch {}
  }
  const resMap = new Map((summaryAnalysis?.rows || []).map((r) => [r.index, r]));

  const fmtComma = (v, dec = 1) => formatNative(v, dec).replace(".", ",");
  const rtfUnit = (u) => (u === "g" ? " g" : (u || ""));
  const personName = (state.energyProfile?.name || "").trim();
  const reportTitle = personName ? `Analysis of the food record for ${escRtf(personName)}` : "Analysis of the food record";
  const hdrTabs = printCols.length === 2
    ? (state.showPortionCol ? "\\tqc\\tx4400\\tqc\\tx7100\\tqc\\tx8400 " : "\\tqc\\tx5500\\tqc\\tx7100\\tqc\\tx8400 ")
    : printCols.length === 1
      ? (state.showPortionCol ? "\\tqc\\tx4400\\tqc\\tx7100 " : "\\tqc\\tx5500\\tqc\\tx7100 ")
      : (state.showPortionCol ? "\\tqc\\tx4400 " : "\\tqc\\tx5500 ");
  const bodyTabs = hdrTabs.replaceAll("\\tqc", "\\tqdec") + (state.showPortionCol ? "\\par\\fs20 " : "\\par ");

  const rtf = [
    `${RTF_A4_PREAMBLE}\\pard\\f0\\fs24 \\itap0\\fs24 ${RTF_RULE_EQ69}\\par\\qc\\itap0\\fs30\\b ${reportTitle}\\par\\ql\\b0\\itap0\\fs24 ${RTF_RULE_EQ69} \\par`,
    `${hdrTabs}Food\\tab Amount${printCols.map((ni) => `\\tab ${escRtf(nutMeta(ni).shortName)}`).join("")} \\par\\pard ${RTF_RULE_US78} \\par\\pard ${bodyTabs}`,
  ];

  let curMealSums = printCols.map(() => 0);
  let curMealHasFood = false;
  const flushMealSubtotal = () => {
    if (!curMealHasFood || !printCols.length) {
      curMealSums = printCols.map(() => 0);
      curMealHasFood = false;
      return;
    }
    const parts = printCols.map((ni, ci) => {
      const m = nutMeta(ni);
      const dailyTot = resMap.get(ni)?.amount || 0;
      const pct = dailyTot > 0 ? roundHalfEven((curMealSums[ci] / (Math.max(1, state.days) * dailyTot)) * 100) : 0;
      return `${escRtf(m.fullName)} ${fmtComma(curMealSums[ci], 1)} ${escRtf(m.unit)} (${pct} %)`;
    });
    rtf.push(`\\par Meal analysis:  ${parts.join(",  ")}\\par\\par\\par `);
    curMealSums = printCols.map(() => 0);
    curMealHasFood = false;
  };

  state.rows.forEach((r, ri) => {
    if (r.kind === "empty") return;
    if (r.kind === "heading") {
      flushMealSubtotal();
      rtf.push(`\\b ${escRtf(r.name.trim())}\\b0\\par \\par `);
      return;
    }
    if (r.kind === "food") {
      curMealHasFood = true;
      const colVals = printCols.map((ni, ci) => {
        const m = nutMeta(ni);
        const v = extraGridVals
          ? extraGridVals[ri]?.nutrients?.[ci]
          : gv[ri]?.nutrients?.[dispIdxPos.get(ni)];
        const val = v != null ? v : 0;
        curMealSums[ci] += val;
        const padW = ci === 0 ? 7 : 6;
        return `\\tab ${fmtComma(val, 1).padStart(padW, " ")} ${escRtf(rtfUnit(m.unit))}`;
      });
      const por = state.showPortionCol && r.portion ? ` (${escRtf(r.portion)})` : "";
      const amtTxt = (r.gramsText && r.gramsText.trim()) ? escRtf(r.gramsText.trim()) : fmtAmt(r.grams);
      rtf.push(`${escRtf(r.name)}\\tab ${amtTxt} g${por}${colVals.join("")}\\par `);
    }
  });
  flushMealSubtotal();
  if (state.showPortionCol) rtf.push("\\fs24 ");

  rtf.push(buildNutrientResultRtf(summaryAnalysis, state.use123058, { leadingBlank: false, comma: true }));
  rtf.push("}");
  await openRawRtf(rtf.join(""));
}

// 11. TEmpfehlungen (807x488 native top strip: FileListBox + Label1(clAqua) + Line(Cut/Copy/Paste) + 2x3 buttons + 2D sticky grid), Deficit RTF, Food Groups RTF, Adjust Energy, TIntro/Help
let recRowClip = null;
export async function openRecommendationsModal(onSave) {
  let editRecFile = state.recFile;
  const loadedInit = await invoke("get_recommendations_table", { recFile: editRecFile });
  const makeSlots = (list) => {
    const count = Math.max(30, list.length);
    return Array.from({ length: count }, (_, i) => {
      const g = list[i];
      const nutrients = Array.from({ length: 224 }, (__, ni) => {
        const v = g?.nutrients?.[ni];
        return Number.isFinite(v) && v >= 0 ? v : -1;
      });
      return { label: String(g?.label || ""), nutrients };
    });
  };
  let slots = makeSlots(loadedInit);
  let selGroupIdx = Math.min(state.recGroupIndex, Math.max(0, loadedInit.length - 1));
  let fixedGroupCol = false;
  let dirty = false;
  const colsIdx = state.meta.filter((m) => m?.name?.trim()).map((m) => m.index);
  const rcdFiles = Object.keys(state.recFiles).sort();

  const fmtRecVal = (raw, ni) => {
    if (raw == null || !Number.isFinite(raw) || raw < 0) return "-";
    const dec = ni === 0 ? 1 : (state.meta[ni]?.decimals ?? 1);
    return f32RoundHalfEven(raw, dec);
  };
  const parseRecCell = (txt) => {
    const s = String(txt ?? "").trim();
    if (!s || s === "-") return -1;
    const v = parseNativeFloat(s);
    return Number.isFinite(v) && v >= 0 ? Math.fround(v) : -1;
  };
  const collectValidGroups = () => slots
    .filter((s) => s.label.trim().length > 0)
    .map((s) => ({ label: s.label.trim().slice(0, 60), nutrients: [...s.nutrients] }));

  const sessionPreSnap = captureUndoSnapshot();
  showModal({
    title: "Reading and changing of recommendations",
    width: "960px",
    helpTopic: 22,
    onClose: () => commitMutation(() => {}, { preSnap: sessionPreSnap }),
    bodyHtml: `
      <div class="empf-toolbar">
        <div class="empf-left">
          <div class="empf-rcd-list" id="re-rcd-list"></div>
          <span class="empf-active-badge" id="re-active-label"> ${esc(editRecFile)} </span>
        </div>
        <fieldset class="dlg-groupbox" style="flex-direction:row;align-items:center;padding:4px 8px">
          <legend>Line</legend>
          <button type="button" id="re-cut">Cut</button>
          <button type="button" id="re-copy">Copy</button>
          <button type="button" id="re-paste">Paste</button>
        </fieldset>
        <div class="empf-btns-grid">
          <button type="button" id="re-help">Help</button>
          <button type="button" id="re-cancel">Cancel</button>
          <button type="button" id="re-ok" class="btn-primary">OK</button>
          <button type="button" id="re-fix">Fix</button>
          <button type="button" id="re-reset">Reset</button>
        </div>
      </div>
      <div class="re-scroll" id="re-scroll">
        <table id="re-tbl">
          <colgroup><col style="width:200px" />${colsIdx.map(() => `<col style="width:76px" />`).join("")}</colgroup>
          <thead>
            <tr>
              <th title="group">group</th>
              ${colsIdx.map((ni) => `<th class="num" title="${esc(state.meta[ni]?.name || "")}">${esc(state.meta[ni]?.short_name || state.meta[ni]?.name || "")}</th>`).join("")}
            </tr>
            <tr>
              <th></th>
              ${colsIdx.map((ni) => `<th class="num">${ni === 0 ? "kJ" : esc(state.meta[ni]?.unit || "")}</th>`).join("")}
            </tr>
          </thead>
          <tbody id="rec-tb"></tbody>
        </table>
      </div>`,
    onMount: (bd) => {
      const tb = bd.querySelector("#rec-tb");
      const tbl = bd.querySelector("#re-tbl");
      const scrollEl = bd.querySelector("#re-scroll");
      const fixBtn = bd.querySelector("#re-fix");
      const rcdList = bd.querySelector("#re-rcd-list");
      const activeLbl = bd.querySelector("#re-active-label");
      let searchQuery = "";
      const searchBar = attachModalSearchBar(bd, {
        placeholder: "Cari nama grup rekomendasi...",
        onSearch: (q) => {
          searchQuery = q;
          renderRows();
        },
      });

      const captureSlotsSnap = () => {
        const cloned = slots.map((g) => ({ label: g.label, nutrients: [...g.nutrients] }));
        return {
          slots: cloned,
          selGroupIdx,
          dirty,
          sig: JSON.stringify(cloned),
        };
      };

      const applySlotsSnap = (snap) => {
        slots = snap.slots.map((g) => ({ label: g.label, nutrients: [...g.nutrients] }));
        selGroupIdx = Math.max(0, Math.min(snap.selGroupIdx ?? 0, slots.length - 1));
        dirty = Boolean(snap.dirty);
        renderRows();
      };

      const undoScope = attachModalUndoScope(bd, {
        capture: captureSlotsSnap,
        apply: applySlotsSnap,
      });

      const setSelRow = (gi) => {
        if (selGroupIdx === gi) return;
        tb.querySelector("tr.selected")?.classList.remove("selected");
        selGroupIdx = gi;
        tb.querySelector(`tr[data-gi="${gi}"]`)?.classList.add("selected");
      };

      const saveCurrentRecFile = async () => {
        const nextGroups = collectValidGroups();
        if (!nextGroups.length) {
          openMessageModal({ title: "Save Error", message: "Cannot save an empty recommendation table." });
          return null;
        }
        await invoke("save_recommendations_table", { recFile: editRecFile, groups: nextGroups });
        state.recFiles[editRecFile] = nextGroups.map((g) => g.label);
        dirty = false;
        return nextGroups;
      };

      const applySwitchToFile = async (f) => {
        editRecFile = f;
        const loaded = await invoke("get_recommendations_table", { recFile: editRecFile });
        slots = makeSlots(loaded);
        selGroupIdx = 0;
        dirty = false;
        state.recFile = editRecFile;
        state.recGroupIndex = 0;
        state.userTouchedPrefs = true;
        savePrefs();
        activeLbl.textContent = ` ${editRecFile} `;
        searchQuery = "";
        searchBar.setQuery("", false);
        undoScope.clear();
        renderRcds();
        renderRows();
        onSave?.();
      };

      const renderRcds = () => {
        rcdList.innerHTML = "";
        rcdFiles.forEach((f) => {
          const d = document.createElement("div");
          if (f === editRecFile) d.className = "selected";
          d.textContent = f;
          d.onclick = () => {
            if (f === editRecFile) return;
            openMessageModal({
              title: "Confirm",
              message: `Should the following file taken as recommendation? ${f}`,
              buttons: [
                {
                  label: "Yes",
                  primary: true,
                  onClick: async () => {
                    if (!dirty) {
                      await applySwitchToFile(f);
                      return;
                    }
                    openMessageModal({
                      title: "Confirm",
                      message: "Should changes be saved?",
                      buttons: [
                        {
                          label: "Yes",
                          primary: true,
                          onClick: async () => {
                            try {
                              if (await saveCurrentRecFile()) await applySwitchToFile(f);
                            } catch (err) {
                              openMessageModal({ title: "Save Error", message: String(err) });
                            }
                          },
                        },
                        {
                          label: "No",
                          onClick: async () => { await applySwitchToFile(f); },
                        },
                      ],
                    });
                  },
                },
                { label: "No" },
              ],
            });
          };
          rcdList.appendChild(d);
        });
      };

      const focusCell = (r, c) => {
        const nextInp = tb.querySelector(`tr[data-gi="${r}"]`)?.children[c]?.querySelector("input");
        if (!nextInp) return;
        setSelRow(r);
        nextInp.focus();
        nextInp.select();
        const td = nextInp.parentElement;
        if (fixedGroupCol && c > 0 && td) {
          const stickyLeftEdge = scrollEl.scrollLeft + 200;
          if (td.offsetLeft < stickyLeftEdge) {
            scrollEl.scrollLeft = Math.max(0, td.offsetLeft - 200);
          }
        }
        td?.scrollIntoView({ block: "nearest", inline: "nearest" });
      };

      const renderRows = () => {
        tb.innerHTML = "";
        const q = searchQuery.toLowerCase();
        const totalNamed = slots.filter((g) => g.label.trim()).length;
        let matchedCount = 0;
        slots.forEach((g, gi) => {
          if (q && !(g.label || "").toLowerCase().includes(q)) return;
          if (!q && !g.label.trim()) {
            // Keep all empty slots visible when unfiltered
          } else {
            matchedCount++;
          }
          const tr = document.createElement("tr");
          tr.dataset.gi = String(gi);
          if (gi === selGroupIdx) tr.classList.add("selected");
          tr.onclick = () => setSelRow(gi);

          const tdLabel = document.createElement("td");
          const inpLbl = document.createElement("input");
          inpLbl.type = "text";
          inpLbl.maxLength = 60;
          inpLbl.value = g.label;
          let lblPreSnap = null;
          inpLbl.onfocus = () => {
            setSelRow(gi);
            lblPreSnap = captureSlotsSnap();
          };
          inpLbl.oninput = () => {
            slots[gi].label = inpLbl.value;
            dirty = true;
          };
          const commitLbl = () => {
            if (lblPreSnap) {
              undoScope.push(lblPreSnap);
              lblPreSnap = captureSlotsSnap();
            }
          };
          inpLbl.onchange = commitLbl;
          inpLbl.onkeydown = (e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.stopPropagation();
              slots[gi].label = inpLbl.value;
              commitLbl();
              focusCell(gi, colsIdx.length > 0 ? 1 : 0);
            }
          };
          tdLabel.appendChild(inpLbl);
          tr.appendChild(tdLabel);

          colsIdx.forEach((ni, ci) => {
            const td = document.createElement("td");
            td.className = "num";
            const inp = document.createElement("input");
            inp.type = "text";
            inp.inputMode = "decimal";
            inp.value = fmtRecVal(g.nutrients[ni], ni);
            let cellPreSnap = null;
            const commitNum = () => {
              const parsed = parseRecCell(inp.value);
              if (parsed !== slots[gi].nutrients[ni]) {
                slots[gi].nutrients[ni] = parsed;
                dirty = true;
              }
              inp.value = fmtRecVal(parsed, ni);
              if (cellPreSnap) {
                undoScope.push(cellPreSnap);
                cellPreSnap = captureSlotsSnap();
              }
            };
            inp.onfocus = () => {
              setSelRow(gi);
              cellPreSnap = captureSlotsSnap();
            };
            inp.oninput = () => {
              slots[gi].nutrients[ni] = parseRecCell(inp.value);
              dirty = true;
            };
            inp.onchange = commitNum;
            inp.onkeydown = (e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                e.stopPropagation();
                commitNum();
                if (ci + 1 < colsIdx.length) focusCell(gi, ci + 2);
                else if (gi + 1 < slots.length) focusCell(gi + 1, colsIdx.length > 0 ? 1 : 0);
                else focusCell(0, colsIdx.length > 0 ? 1 : 0);
              }
            };
            td.appendChild(inp);
            tr.appendChild(td);
          });
          tb.appendChild(tr);
        });
        if (q && matchedCount === 0) {
          const emptyTr = document.createElement("tr");
          emptyTr.className = "modal-search-empty-row";
          emptyTr.innerHTML = `<td colspan="${colsIdx.length + 1}">Tidak ada data yang cocok</td>`;
          tb.appendChild(emptyTr);
        }
        searchBar.setCount(q ? matchedCount : totalNamed, totalNamed);
      };

      bd.querySelector("#re-cut").onclick = () => {
        if (!slots[selGroupIdx]) return;
        undoScope.record(() => {
          recRowClip = { label: slots[selGroupIdx].label, nutrients: [...slots[selGroupIdx].nutrients] };
          slots.splice(selGroupIdx, 1);
          slots.push({ label: "", nutrients: Array(224).fill(-1) });
          dirty = true;
          renderRows();
        });
      };
      bd.querySelector("#re-copy").onclick = () => {
        if (slots[selGroupIdx]) {
          recRowClip = { label: slots[selGroupIdx].label, nutrients: [...slots[selGroupIdx].nutrients] };
        }
      };
      bd.querySelector("#re-paste").onclick = () => {
        if (!recRowClip || !slots[selGroupIdx]) return;
        undoScope.record(() => {
          const limit = slots.length;
          slots.splice(selGroupIdx, 0, { label: recRowClip.label, nutrients: [...recRowClip.nutrients] });
          slots.length = limit;
          dirty = true;
          renderRows();
        });
      };
      fixBtn.onclick = () => {
        fixedGroupCol = !fixedGroupCol;
        fixBtn.textContent = fixedGroupCol ? "Unfix" : "Fix";
        tbl.classList.toggle("re-fixed", fixedGroupCol);
      };
      bd.querySelector("#re-reset").onclick = () => {
        openMessageModal({
          title: "Confirm",
          message: "Do you want to get back the original settings?",
          buttons: [
            {
              label: "Yes",
              primary: true,
              onClick: async () => {
                try {
                  const restored = await invoke("reset_recommendations_table", { recFile: editRecFile });
                  slots = makeSlots(restored);
                  state.recFiles[editRecFile] = restored.map((g) => g.label);
                  selGroupIdx = Math.min(selGroupIdx, Math.max(0, restored.length - 1));
                  dirty = false;
                  searchQuery = "";
                  searchBar.setQuery("", false);
                  undoScope.clear();
                  renderRows();
                  if (editRecFile === state.recFile) onSave?.();
                } catch (err) {
                  openMessageModal({ title: "Reset", message: String(err) });
                }
              },
            },
            { label: "No" },
          ],
        });
      };
      bd.querySelector("#re-help").onclick = () => openHelpModal("contents", 22);
      bd.querySelector("#re-cancel").onclick = closeModal;
      bd.querySelector("#re-ok").onclick = () => {
        if (!dirty) {
          const validCount = collectValidGroups().length;
          if (validCount > 0) {
            state.recGroupIndex = Math.min(selGroupIdx, validCount - 1);
            state.userTouchedPrefs = true;
            savePrefs();
          }
          closeModal();
          onSave?.();
          return;
        }
        openMessageModal({
          title: "Confirm",
          message: "Should changes be saved?",
          buttons: [
            {
              label: "Yes",
              primary: true,
              onClick: async () => {
                try {
                  const saved = await saveCurrentRecFile();
                  if (!saved) return;
                  state.recFile = editRecFile;
                  state.recGroupIndex = Math.min(selGroupIdx, Math.max(0, saved.length - 1));
                  state.userTouchedPrefs = true;
                  savePrefs();
                  closeModal();
                  onSave?.();
                } catch (err) {
                  openMessageModal({ title: "Save Error", message: String(err) });
                }
              },
            },
            {
              label: "No",
              onClick: () => closeModal(),
            },
          ],
        });
      };
      renderRcds();
      renderRows();
    },
  });
}

export async function openDeficitModal() {
  if (!state.loaded) return;
  let customDeficitMap = null;
  try {
    const raw = JSON.parse(localStorage.getItem("nsm1_deficit_foods") || "null");
    if (raw && typeof raw === "object") {
      const entries = Object.entries(raw)
        .map(([k, arr]) => [k, Array.isArray(arr) ? arr.map((x) => String(x?.code || x || "").trim()).filter(Boolean) : []])
        .filter(([, arr]) => arr.length > 0);
      if (entries.length) customDeficitMap = Object.fromEntries(entries);
    }
  } catch {}
  let report;
  try {
    report = await invoke("get_deficit_foods", {
      rows: state.rows, displayIndices: state.displayIndices, recFile: state.recFile,
      recGroupIndex: state.recGroupIndex, kcal: state.kcal, days: state.days,
      use123058: state.use123058, targetEnergyKcal: state.targetEnergyKcal,
      customDeficitMap,
    });
  } catch (err) {
    openMessageModal({ title: "Foods for deficit supply", message: String(err) });
    return;
  }
  if (!report?.hasDeckung) return;
  const groups = Array.isArray(report?.groups) ? report.groups : [];
  const eUnit = unitEnergyLabel();
  const rtf = [
    `${RTF_A4_PREAMBLE}\\pard\\f0\\fs30\\b With the following foods you can fullfill the deficits\\b0\\fs24\\par\\par `,
  ];
  for (const d of groups) {
    const rec = Number(d.recommended);
    const deficit = Number(d.deficit);
    const foods = (d.foods || []).filter((f) => Number.isFinite(Number(f.amountPer100g)) && Number(f.amountPer100g) > 0);
    if (!(rec > 0 && deficit > 0 && foods.length)) continue;
    rtf.push(`\\i Deficit in ${escRtf(d.nutrientName)}: ${formatNative(deficit, 1)} ${escRtf(d.unit)}   Recommended: ${formatNative(rec, 1)} ${escRtf(d.unit)}/day\\i0\\par\\par\\tqdec\\tx4000\\tqdec\\tx5500 `);
    for (const f of foods) {
      const per100 = Number(f.amountPer100g);
      const rawGrams = (deficit / per100) * 100;
      const dispGrams = roundHalfEven(rawGrams);
      const dispEnergy = (Number(f.energyPer100g || 0) * rawGrams) / 100;
      rtf.push(`${escRtf(f.name)}\\tab ${dispGrams} g\\tab ${formatNative(dispEnergy, 1)} ${escRtf(eUnit)}\\par `);
    }
    rtf.push("\\pard\\par ");
  }
  rtf.push("}");
  await openRawRtf(rtf.join(""));
}

export async function openFoodGroupsModal() {
  if (!state.loaded) return;
  const hasName = (ni) => state.meta?.[ni]?.name?.trim();
  const primary = (state.displayIndices || []).filter(hasName);
  const idxs = primary.length ? primary : DEFAULT_DISPLAY_INDICES.filter(hasName);
  if (!idxs.length) return;
  let report;
  try {
    report = await invoke("get_food_group_distribution", {
      rows: state.rows, displayIndices: idxs, kcal: state.kcal, days: state.days,
    });
  } catch (err) {
    openMessageModal({ title: "Food group distribution (%)", message: String(err) });
    return;
  }
  if (!report?.hasEnergy) return;
  const fmtDistPct = (p) => `${fmtHalfUp(p, 1).padStart(6, " ")} %`;
  const fmtCommaHalfUp = (v, dec = 1) => fmtHalfUp(v, dec).replace(".", ",");
  const fmtUnit = (u) => {
    const s = String(u || "");
    return s.length === 1 ? ` ${s}` : s;
  };
  const tsv = [
    "Distribution of the foods to the food groups",
    "",
    ["", " Amount", ...idxs.map((ni) => state.meta?.[ni]?.short_name || ""), ""].join("\t"),
    "",
  ];
  for (const grp of report.groups || []) {
    tsv.push(grp.groupLabel);
    tsv.push("");
    for (const sg of grp.subgroups || []) {
      tsv.push([sg.subLabel, `${String(roundHalfUp(Math.fround(Number(sg.totalGrams)))).padStart(4, " ")} g  `, ...(sg.pctValues || []).map(fmtDistPct)].join("\t"));
    }
    if (grp.hasSum) {
      tsv.push("");
      tsv.push(["Sum of this food group:", "", ...(grp.pctValues || []).map(fmtDistPct)].join("\t"));
      tsv.push("");
    }
  }
  if (tsv[tsv.length - 1] !== "") tsv.push("");
  tsv.push("Single nutrients of the food record: ");
  tsv.push("");
  tsv.push(["Food", "Amount", ...idxs.map((ni) => state.meta?.[ni]?.short_name || "")].join("\t"));
  tsv.push(["", " g", ...idxs.map((ni) => fmtUnit(ni === 0 ? unitEnergyLabel() : state.meta?.[ni]?.unit || ""))].join("\t"));
  for (const blk of report.mealBlocks || []) {
    const hs = (blk.headings || []).filter(Boolean);
    if (hs.length) {
      for (const h of hs) tsv.push(h);
      tsv.push("");
    }
    for (const it of blk.items || []) {
      const amt = Math.abs(it.grams - Math.round(it.grams)) < 1e-4 ? String(Math.round(it.grams)) : fmtHalfUp(it.grams, 1);
      tsv.push([it.name, amt, ...(it.values || []).map((v) => v == null ? "" : fmtCommaHalfUp(v, 1))].join("\t"));
    }
    tsv.push("");
    tsv.push(["Sum for this meal: ", "", ...(blk.sumValues || []).map((v) => fmtCommaHalfUp(v, 1))].join("\t"));
    tsv.push(["", "", ...(blk.pctValues || []).map((p, i) => blk.hasPctDen?.[i] ? `${fmtCommaHalfUp(p, 1)}%` : " 0%")].join("\t"));
    tsv.push("");
  }
  if (tsv[tsv.length - 1] !== "") tsv.push("");
  tsv.push("");
  tsv.push(["Sum: ", "", ...(report.totalDaily || []).map((v) => fmtCommaHalfUp(v, 1))].join("\t"));
  tsv.push("", "");
  await openGeneratedTsvPublic(tsv.join("\r\n"), "excel.txt");
}

export async function openAdjustEnergyModal() {
  if (!state.loaded) return;
  const cachedKjRow = !state.kcal && (state.displayMode === "TA" || state.displayMode === "AN")
    ? state.workspaceResult?.analysis?.rows?.find((r) => r.index === 0)
    : null;
  let curE = cachedKjRow?.amount || 0;
  if (!cachedKjRow) {
    try {
      const taWs = await invoke("compute_workspace", {
        rows: state.rows,
        activeRow: state.activeCell.row,
        displayIndices: [0],
        recFile: state.recFile,
        recGroupIndex: state.recGroupIndex,
        kcal: false,
        days: state.days,
        use123058: state.use123058,
        targetEnergyKcal: state.targetEnergyKcal,
        displayMode: "TA",
      });
      const rawKj = taWs?.analysis?.rows?.find((r) => r.index === 0)?.amount || 0;
      curE = state.kcal ? rawKj / 4.184 : rawKj;
    } catch (err) {
      openMessageModal({ title: "Adjusting of energy", message: String(err) });
      return;
    }
  }
  if (curE <= 0) {
    openMessageModal({ title: "Adjusting of energy", message: "The current food record has no energy to scale." });
    return;
  }
  const curDisp = roundHalfUp(curE);
  openInputBoxModal({
    title: "Adjusting of energy",
    prompt: `Please enter the desired energy in ${unitEnergyLabel()} (current: ${curDisp}):`,
    type: "text",
    value: String(curDisp),
    onOk: (val) => {
      const target = parseNativeFloat(val);
      if (!Number.isFinite(target) || target <= 0) {
        openMessageModal({ title: "Adjusting of energy", message: "Please enter a positive energy value." });
        return;
      }
      const factor = target / curE;
      commitMutation((s) => {
        s.rows.forEach((r) => {
          if (r.kind === "food" && (Number(r.grams) || 0) !== 0) {
            r.grams = roundHalfUp(Math.fround(r.grams * factor));
            r.gramsText = null;
            r.portion = "";
          }
        });
      });
    },
  });
}

function normalizeExternalUrl(raw) {
  const t = String(raw ?? "").trim();
  if (!t) return "";
  if (/^https?:\/\//i.test(t) || /^mailto:/i.test(t)) return t;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) return `mailto:${t}`;
  return `https://${t.replace(/^\/+/, "")}`;
}

export function openHelpModal(mode = "contents", initialTopic = 0) {
  if (mode === "info") {
    showModal({
      title: "   ",
      width: "497px",
      hideCloseX: true,
      bodyHtml: `
        <div class="tintro-center">
          <div style="font-size:18px;font-weight:700">Nutrisurvey for Nutritionist</div>
          <div style="font-size:12px">Copyright (c) 2007 Dr. Juergen Erhardt</div>
          <div style="font-size:12px;color:var(--muted);line-height:1.4">SEAMEO-TROPMED RCCN-University of Indonesia,<br/>National Institute of Technology, Ibn Khaldun University Bogor</div>
          <div class="flex-row" style="justify-content:center;gap:28px;margin-top:6px;font-size:12px">
            <span><b>E-Mail:</b> <a href="mailto:mail@nutrisurvey.de" class="tintro-link" data-ext="mail@nutrisurvey.de">mail@nutrisurvey.de</a></span>
            <span><b>Internet:</b> <a href="https://www.nutrisurvey.de" class="tintro-link" data-ext="www.nutrisurvey.de">www.nutrisurvey.de</a></span>
          </div>
          <div class="flex-row" style="justify-content:center;flex-wrap:wrap;gap:16px;margin-top:2px;font-size:12px">
            <span><b>E-Mail:</b> <a href="mailto:adikafaza21@gmail.com" class="tintro-link" data-ext="adikafaza21@gmail.com">adikafaza21@gmail.com</a></span>
            <span><b>Internet:</b> <a href="https://github.com/Adikafazaa" class="tintro-link" data-ext="https://github.com/Adikafazaa">https://github.com/Adikafazaa</a></span>
          </div>
          <div class="tintro-bevel"></div>
          <div style="font-size:12px;font-weight:600">Non-Commercial Rust Rebuild</div>
          <div style="font-size:11.5px;color:var(--muted);margin-top:4px">Reverse-engineered &amp; rebuilt using Rust</div>
          <div style="font-size:11.5px;color:var(--muted)">With full respect for the original NutriSurvey author</div>
          <button type="button" id="ti-ok" class="btn-primary" style="width:92px;margin:10px auto 0">OK</button>
        </div>`,
      onMount: (bd) => {
        bd.querySelector("#ti-ok").onclick = closeModal;
        bd.querySelector("#ti-ok")?.focus();
        bd.querySelector(".tintro-center")?.addEventListener("click", async (e) => {
          const link = e.target.closest?.("a[data-ext]");
          if (!link) return;
          e.preventDefault();
          e.stopPropagation();
          const url = normalizeExternalUrl(link.dataset.ext || link.getAttribute("href"));
          if (!url) return;
          try {
            await invoke("open_external_url_cmd", { url });
          } catch (err) {
            openMessageModal({ title: "Information", message: String(err) });
          }
        });
      },
    });
    return;
  }

  let cur = Math.max(0, Math.min(HELP_TOPICS.length - 1, initialTopic));
  showModal({
    title: "NutriSurvey Help",
    width: "760px",
    helpModal: true,
    bodyHtml: `
      <div class="hlp-split">
        <div class="hlp-left">
          <input type="search" id="hlp-search" class="hlp-search" placeholder="Search help topics..." autocomplete="off" />
          <div class="modal-scroll hlp-toc" id="hlp-toc"></div>
        </div>
        <div class="hlp-pane">
          <div class="hlp-head">
            <div id="hlp-grp" style="font-size:11px;color:var(--muted);margin-bottom:2px"></div>
            <div id="hlp-title" style="font-size:14px;font-weight:700"></div>
            <div id="hlp-doc-sub" class="hlp-doc-sub" style="display:none"></div>
          </div>
          <div id="hlp-body" class="modal-scroll hlp-body"></div>
        </div>
      </div>`,
    buttons: [{ label: "Close", primary: true, onClick: closeModal }],
    onMount: (bd) => {
      const tocEl = bd.querySelector("#hlp-toc");
      const searchEl = bd.querySelector("#hlp-search");
      const grpEl = bd.querySelector("#hlp-grp");
      const titleEl = bd.querySelector("#hlp-title");
      const subEl = bd.querySelector("#hlp-doc-sub");
      const bodyEl = bd.querySelector("#hlp-body");

      const renderBody = (resetScroll) => {
        const t = HELP_TOPICS[cur];
        grpEl.textContent = t.group;
        titleEl.textContent = t.title;
        if (t.docHeading && t.docHeading !== t.title) {
          subEl.textContent = t.docHeading;
          subEl.style.display = "block";
        } else {
          subEl.textContent = "";
          subEl.style.display = "none";
        }
        bodyEl.innerHTML = t.bodyHtml;
        if (resetScroll) bodyEl.scrollTop = 0;
      };

      const renderToc = (scrollToSel) => {
        const q = searchEl.value.trim().toLowerCase();
        tocEl.innerHTML = "";
        let lastGrp = "";
        let matchCount = 0;
        HELP_TOPICS.forEach((t, idx) => {
          if (q && !t.searchText.includes(q)) return;
          matchCount++;
          if (t.group !== lastGrp) {
            lastGrp = t.group;
            const gh = document.createElement("div");
            gh.className = "hlp-toc-grp";
            gh.textContent = lastGrp;
            tocEl.appendChild(gh);
          }
          const item = document.createElement("div");
          item.className = "cn-item" + (idx === cur ? " selected" : "");
          item.dataset.idx = String(idx);
          item.innerHTML = `<span title="${esc(t.title)}">${esc(t.title)}</span>`;
          item.onclick = () => {
            const changed = cur !== idx;
            cur = idx;
            tocEl.querySelectorAll(".cn-item.selected").forEach((el) => el.classList.remove("selected"));
            item.classList.add("selected");
            renderBody(changed);
          };
          tocEl.appendChild(item);
        });
        if (!matchCount) {
          const empty = document.createElement("div");
          empty.className = "hlp-toc-empty";
          empty.textContent = "No matching help topics.";
          tocEl.appendChild(empty);
        }
        if (scrollToSel) {
          requestAnimationFrame(() => tocEl.querySelector(".cn-item.selected")?.scrollIntoView({ block: "nearest" }));
        }
      };

      searchEl.addEventListener("input", () => renderToc(true));
      bodyEl.addEventListener("click", (ev) => {
        const a = ev.target.closest?.("a");
        if (!a) return;
        ev.preventDefault();
        const topicAttr = a.dataset?.topic;
        if (topicAttr != null) {
          const nextIdx = Number(topicAttr);
          if (Number.isInteger(nextIdx) && nextIdx >= 0 && nextIdx < HELP_TOPICS.length) {
            cur = nextIdx;
            renderToc(true);
            renderBody(true);
          }
        }
      });

      renderBody(true);
      renderToc(true);
    },
  });
}

export function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
