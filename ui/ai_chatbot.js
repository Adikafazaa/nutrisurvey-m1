import {
  state,
  formatNative,
  commitMutation,
  emptyRow,
  canUndo,
  canRedo,
  undoMutation,
  redoMutation,
  insertLineAtActiveRow,
  storeCachedWorkspaceResult,
  sanitizeDisplayIndices,
} from "./state.js";
import { ICONS } from "./icons.js";

export const AI_WIDTH_STORAGE_KEY = "nutrisurvey_m1_ai_width";
export const AI_MIN_WIDTH = 260;
export const AI_MAX_WIDTH = 560;
export const AI_DEFAULT_WIDTH = 310;
export const AI_INPUT_MAX_HEIGHT = 140;
export const AI_PROGRESS_MIN_DWELL_MS = 750;
export const AI_PROGRESS_FINAL_HOLD_MS = 500;

let invokeFn = typeof window !== "undefined" ? window.__TAURI__?.core?.invoke : null;
let showModalFn = null;
let closeModalFn = null;
let infoModalFn = null;
let onToggleSidebarFn = null;
let onResizeSidebarFn = null;
let onSetDisplayModeFn = null;
let onViewActionFn = null;
let onEditActionFn = null;
let onFileActionFn = null;
let onCalculationFeatureFn = null;
let onFoodFeatureFn = null;
let onExtrasFeatureFn = null;
let onSyncWorkspaceFn = null;
let onUiSyncFn = null;
let onSaveMasterHeadingsFn = null;
let onSaveRecordAsRecipeFn = null;
let onPrefsSavedFn = null;
let onResetAllDefaultsFn = null;

let aiSidebarOpen = false;
let isSending = false;
let liveProgressText = "";
let aiSidebarWidth = AI_DEFAULT_WIDTH;
let aiResizeBound = false;

let aiStatus = {
  hasPassword: false,
  hasApiKey: false,
  modelId: "deepseek/deepseek-v4.1-flash",
  baseUrl: "https://openrouter.ai/api/v1",
};
const chatMessages = [];

export function configureAiChatbot(opts = {}) {
  if ("invoke" in opts) invokeFn = opts.invoke || null;
  if ("showModal" in opts) showModalFn = opts.showModal || null;
  if ("closeModal" in opts) closeModalFn = opts.closeModal || null;
  if ("infoModal" in opts) infoModalFn = opts.infoModal || null;
  if ("onToggleSidebar" in opts) onToggleSidebarFn = opts.onToggleSidebar || null;
  if ("onResizeSidebar" in opts) onResizeSidebarFn = opts.onResizeSidebar || null;
  if ("onSetDisplayMode" in opts) onSetDisplayModeFn = opts.onSetDisplayMode || null;
  if ("onViewAction" in opts) onViewActionFn = opts.onViewAction || null;
  if ("onEditAction" in opts) onEditActionFn = opts.onEditAction || null;
  if ("onFileAction" in opts) onFileActionFn = opts.onFileAction || null;
  if ("onCalculationFeature" in opts) onCalculationFeatureFn = opts.onCalculationFeature || null;
  if ("onFoodFeature" in opts) onFoodFeatureFn = opts.onFoodFeature || null;
  if ("onExtrasFeature" in opts) onExtrasFeatureFn = opts.onExtrasFeature || null;
  if ("onSyncWorkspace" in opts) onSyncWorkspaceFn = opts.onSyncWorkspace || null;
  if ("onUiSync" in opts) onUiSyncFn = opts.onUiSync || null;
  if ("onSaveMasterHeadings" in opts) onSaveMasterHeadingsFn = opts.onSaveMasterHeadings || null;
  if ("onSaveRecordAsRecipe" in opts) onSaveRecordAsRecipeFn = opts.onSaveRecordAsRecipe || null;
  if ("onPrefsSaved" in opts) onPrefsSavedFn = opts.onPrefsSaved || null;
  if ("onResetAllDefaults" in opts) onResetAllDefaultsFn = opts.onResetAllDefaults || null;
}

export function clampAiSidebarWidth(rawWidth, viewportWidth = typeof window !== "undefined" ? window.innerWidth : 1280) {
  const vw = Number.isFinite(Number(viewportWidth)) && Number(viewportWidth) > 0 ? Number(viewportWidth) : 1280;
  const maxAllowed = Math.min(AI_MAX_WIDTH, Math.max(AI_MIN_WIDTH, Math.floor(vw * 0.5)));
  const n = Math.round(Number(rawWidth));
  if (!Number.isFinite(n)) return Math.min(AI_DEFAULT_WIDTH, maxAllowed);
  return Math.max(AI_MIN_WIDTH, Math.min(maxAllowed, n));
}

function loadSavedAiWidth() {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(AI_WIDTH_STORAGE_KEY) : null;
    if (raw != null && raw !== "") return clampAiSidebarWidth(Number(raw));
  } catch {}
  return clampAiSidebarWidth(AI_DEFAULT_WIDTH);
}

function saveAiWidth(w) {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(AI_WIDTH_STORAGE_KEY, String(Math.round(w)));
  } catch {}
}

function escHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// =========================================================================
// Local XSS-safe LaTeX Renderer (0 external CDN, strict CSP compatible)
// =========================================================================
const LATEX_SYMBOLS = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε",
  zeta: "ζ", eta: "η", theta: "θ", vartheta: "ϑ", iota: "ι", kappa: "κ",
  lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ",
  sigma: "σ", tau: "τ", upsilon: "υ", phi: "φ", varphi: "ϕ", chi: "χ",
  psi: "ψ", omega: "ω",
  Alpha: "Α", Beta: "Β", Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ",
  Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
  times: "×", cdot: "·", div: "÷", pm: "±", mp: "∓", ast: "∗",
  le: "≤", leq: "≤", ge: "≥", geq: "≥", ne: "≠", neq: "≠",
  approx: "≈", equiv: "≡", sim: "∼", propto: "∝",
  to: "→", rightarrow: "→", leftarrow: "←", leftrightarrow: "↔",
  Rightarrow: "⇒", Leftarrow: "⇐", Leftrightarrow: "⇔",
  infty: "∞", sum: "∑", prod: "∏", int: "∫", partial: "∂", nabla: "∇",
  forall: "∀", exists: "∃", in: "∈", notin: "∉", subset: "⊂", subseteq: "⊆",
  cup: "∪", cap: "∩", degree: "°", circ: "°", ldots: "…", cdots: "⋯",
  "%": "%", _: "_", $: "$", "{": "{", "}": "}", "&": "&", "#": "#",
};

function readBraceGroup(src, pos) {
  let i = pos;
  while (i < src.length && /\s/.test(src[i])) i += 1;
  if (i >= src.length) return ["", i];
  if (src[i] !== "{") {
    if (src[i] === "\\") {
      const m = /^\\([A-Za-z]+|.)/.exec(src.slice(i));
      if (m) return [m[0], i + m[0].length];
    }
    return [src[i], i + 1];
  }
  let depth = 0;
  const start = i + 1;
  while (i < src.length) {
    if (src[i] === "\\" && i + 1 < src.length) {
      i += 2;
      continue;
    }
    if (src[i] === "{") depth += 1;
    else if (src[i] === "}") {
      depth -= 1;
      if (depth === 0) return [src.slice(start, i), i + 1];
    }
    i += 1;
  }
  return [src.slice(start), src.length];
}

function readBracketGroup(src, pos) {
  let i = pos;
  while (i < src.length && /\s/.test(src[i])) i += 1;
  if (i >= src.length || src[i] !== "[") return [null, pos];
  const end = src.indexOf("]", i + 1);
  if (end < 0) return [null, pos];
  return [src.slice(i + 1, end), end + 1];
}

function compileLatexFragment(src, depth = 0) {
  if (depth > 16) return escHtml(src);
  let out = "";
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\\") {
      if (src.startsWith("\\\\", i)) {
        out += "<br/>";
        i += 2;
        continue;
      }
      if (src.startsWith("\\,", i) || src.startsWith("\\;", i) || src.startsWith("\\:", i) || src.startsWith("\\ ", i)) {
        out += "&#8201;";
        i += 2;
        continue;
      }
      if (src.startsWith("\\!", i)) {
        i += 2;
        continue;
      }
      const cmdM = /^\\([A-Za-z]+|.)/.exec(src.slice(i));
      if (!cmdM) {
        i += 1;
        continue;
      }
      const cmd = cmdM[1];
      i += cmdM[0].length;
      if (cmd === "left" || cmd === "right") continue;
      if (cmd === "frac" || cmd === "dfrac" || cmd === "tfrac") {
        const [numRaw, p1] = readBraceGroup(src, i);
        const [denRaw, p2] = readBraceGroup(src, p1);
        i = p2;
        out += `<span class="ai-frac"><span class="ai-frac-num">${compileLatexFragment(numRaw, depth + 1)}</span><span class="ai-frac-den">${compileLatexFragment(denRaw, depth + 1)}</span></span>`;
        continue;
      }
      if (cmd === "sqrt") {
        const [optRoot, p0] = readBracketGroup(src, i);
        const [bodyRaw, p1] = readBraceGroup(src, p0);
        i = p1;
        const idxHtml = optRoot != null ? `<sup class="ai-sqrt-idx">${compileLatexFragment(optRoot, depth + 1)}</sup>` : "";
        out += `${idxHtml}<span class="ai-sqrt">√<span class="ai-sqrt-body">${compileLatexFragment(bodyRaw, depth + 1)}</span></span>`;
        continue;
      }
      if (cmd === "text" || cmd === "mathrm" || cmd === "operatorname") {
        const [txtRaw, p1] = readBraceGroup(src, i);
        i = p1;
        out += `<span class="ai-math-text">${escHtml(txtRaw)}</span>`;
        continue;
      }
      if (cmd === "mathbf" || cmd === "textbf") {
        const [txtRaw, p1] = readBraceGroup(src, i);
        i = p1;
        out += `<strong>${compileLatexFragment(txtRaw, depth + 1)}</strong>`;
        continue;
      }
      if (cmd === "textit" || cmd === "mathit") {
        const [txtRaw, p1] = readBraceGroup(src, i);
        i = p1;
        out += `<em>${compileLatexFragment(txtRaw, depth + 1)}</em>`;
        continue;
      }
      if (cmd === "underline") {
        const [txtRaw, p1] = readBraceGroup(src, i);
        i = p1;
        out += `<u>${compileLatexFragment(txtRaw, depth + 1)}</u>`;
        continue;
      }
      if (cmd === "overline") {
        const [txtRaw, p1] = readBraceGroup(src, i);
        i = p1;
        out += `<span style="text-decoration:overline">${compileLatexFragment(txtRaw, depth + 1)}</span>`;
        continue;
      }
      if (cmd in LATEX_SYMBOLS) {
        out += LATEX_SYMBOLS[cmd];
        continue;
      }
      out += escHtml(cmd);
      continue;
    }
    if (ch === "^") {
      const [grp, nextPos] = readBraceGroup(src, i + 1);
      i = nextPos;
      out += `<sup>${compileLatexFragment(grp, depth + 1)}</sup>`;
      continue;
    }
    if (ch === "_") {
      const [grp, nextPos] = readBraceGroup(src, i + 1);
      i = nextPos;
      out += `<sub>${compileLatexFragment(grp, depth + 1)}</sub>`;
      continue;
    }
    if (ch === "{" || ch === "}") {
      i += 1;
      continue;
    }
    if (ch === "-") {
      out += "−";
      i += 1;
      continue;
    }
    out += escHtml(ch);
    i += 1;
  }
  return out;
}

export function renderLatexToHtml(expr, displayMode = false) {
  const compiled = compileLatexFragment(String(expr ?? "").trim(), 0);
  if (displayMode) return `<div class="ai-math-block">${compiled}</div>`;
  return `<span class="ai-math-inline">${compiled}</span>`;
}

// =========================================================================
// Rich Text, Lists, Alignment, & Tables Renderer (XSS-Safe, Local)
// =========================================================================
function applyInlineMarkdown(escapedLine) {
  let out = escapedLine;
  // Bold (**...**)
  out = out.replace(/\*\*([^\n*](?:[\s\S]*?[^\n*])?)\*\*/g, "<strong>$1</strong>");
  // Underline (__...__)
  out = out.replace(/__([^\n_](?:[\s\S]*?[^\n_])?)__/g, "<u>$1</u>");
  // Strikethrough (~~...~~)
  out = out.replace(/~~([^\n~](?:[\s\S]*?[^\n~])?)~~/g, "<del>$1</del>");
  // Italic (*...*)
  out = out.replace(/(^|[^*])\*([^\n*](?:[^*\n]*?[^\n*])?)\*(?!\*)/g, "$1<em>$2</em>");
  // Subscript (~text~)
  out = out.replace(/(^|[^~])~([^\s~][^~\n]{0,24}?)~(?!~)/g, "$1<sub>$2</sub>");
  // Superscript (^{text}, paired ^text^ without spaces, or numeric exponent e.g. m^2, 10^-3)
  out = out.replace(/\^\{([^{}\n]{1,32})\}/g, "<sup>$1</sup>");
  out = out.replace(/\^([^\s^<\n]{1,24}?)\^/g, "<sup>$1</sup>");
  out = out.replace(/([A-Za-z0-9)\]])\^(-?\d+(?:\.\d+)?)/g, "$1<sup>$2</sup>");
  return out;
}

function splitTableRow(line) {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").map((c) => c.trim());
}

function parseTableAlignments(sepLine, expectedCols) {
  const parts = splitTableRow(sepLine);
  if (!parts.length || parts.length < Math.min(2, expectedCols)) return null;
  if (!parts.every((p) => /^:?-{3,}:?$/.test(p))) return null;
  return parts.map((p) => {
    const l = p.startsWith(":");
    const r = p.endsWith(":");
    if (l && r) return "center";
    if (r) return "right";
    return "left";
  });
}

function parseListLine(line) {
  let m = /^(\s*)(\d+)\.\s+(.*)$/.exec(line);
  if (m) return { indent: m[1].replace(/\t/g, "  ").length, type: "ol", start: Number(m[2]), text: m[3] };
  m = /^(\s*)(?:\*|•)\s+(.*)$/.exec(line);
  if (m) return { indent: m[1].replace(/\t/g, "  ").length, type: "bullet", text: m[2] };
  m = /^(\s*)-\s+(.*)$/.exec(line);
  if (m && !/^\s*-{3,}\s*$/.test(line)) return { indent: m[1].replace(/\t/g, "  ").length, type: "dash", text: m[2] };
  return null;
}

function openListTag(type, start) {
  if (type === "ol") {
    return Number.isFinite(start) && start > 1 ? `<ol class="ai-ol" start="${start}">` : `<ol class="ai-ol">`;
  }
  if (type === "bullet") return `<ul class="ai-ul-bullet">`;
  return `<ul class="ai-ul-dash">`;
}

function closeListTag(type) {
  return type === "ol" ? "</ol>" : "</ul>";
}

let activeTableModalCleanup = null;

export function closeExpandedTableModal() {
  activeTableModalCleanup?.();
}

export function openExpandedTableModal(tableEl) {
  if (!tableEl || typeof document === "undefined" || !document.body) return;
  closeExpandedTableModal();

  const overlay = document.createElement("div");
  overlay.id = "ai-table-modal-overlay";
  overlay.className = "ai-table-modal-overlay";
  overlay.setAttribute?.("role", "dialog");
  overlay.setAttribute?.("aria-modal", "true");
  overlay.setAttribute?.("aria-label", "Tabel Analisis Gizi");

  const dialog = document.createElement("div");
  dialog.className = "ai-table-modal-dialog";

  const hdr = document.createElement("div");
  hdr.className = "ai-table-modal-hdr";
  hdr.innerHTML = `<span class="ai-table-modal-title">Tabel Analisis Gizi</span><button type="button" class="icon-btn ai-table-modal-close" title="Tutup (Esc)" aria-label="Tutup">✕</button>`;

  const body = document.createElement("div");
  body.className = "ai-table-modal-body";
  const scrollWrap = document.createElement("div");
  scrollWrap.className = "ai-table-scroll";

  let cloned;
  if (typeof tableEl.cloneNode === "function") {
    cloned = tableEl.cloneNode(true);
  } else {
    cloned = document.createElement("table");
    cloned.className = tableEl.className || "ai-table";
    cloned.innerHTML = tableEl.innerHTML || "";
  }
  scrollWrap.appendChild(cloned);
  body.appendChild(scrollWrap);

  dialog.appendChild(hdr);
  dialog.appendChild(body);
  overlay.appendChild(dialog);
  document.body.appendChild(overlay);

  const onKeyDown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault?.();
      e.stopPropagation?.();
      closeExpandedTableModal();
    }
  };
  const cleanup = () => {
    document.removeEventListener?.("keydown", onKeyDown, true);
    overlay.remove?.();
    if (activeTableModalCleanup === cleanup) activeTableModalCleanup = null;
  };
  activeTableModalCleanup = cleanup;

  const closeBtn = hdr.querySelector?.(".ai-table-modal-close");
  if (closeBtn) closeBtn.onclick = cleanup;
  overlay.onclick = (e) => {
    if (e.target === overlay) cleanup();
  };
  document.addEventListener?.("keydown", onKeyDown, true);
  closeBtn?.focus?.();
}

function stripTableTextTokens(raw) {
  return String(raw ?? "")
    .replace(/\u0001T\d+\u0001/g, " ")
    .replace(/[*_`~^]+/g, "")
    .trim();
}

function isLongTextTableColumn(headerRaw, bodyRows, colIdx, align) {
  if (align === "right") return false;
  const hdrPlain = stripTableTextTokens(headerRaw);
  const foodColHdr = /\b(bahan|makanan|menu|food|deskripsi|keterangan|catatan|saran)\b/i.test(hdrPlain);
  if (foodColHdr) return true;
  const namedTextHdr = /\b(item|nama|nutrien|nutrient|komponen)\b/i.test(hdrPlain);
  for (const row of bodyRows) {
    const cellPlain = stripTableTextTokens(row?.[colIdx] || "");
    if (!cellPlain) continue;
    if (namedTextHdr && (cellPlain.length > 14 || /\s/.test(cellPlain))) return true;
    if (cellPlain.length > 20 && /\s/.test(cellPlain)) return true;
  }
  return false;
}

function renderLinesToBlocks(lines, rawTokenMap) {
  const htmlParts = [];
  let i = 0;

  const isBlockTokenLine = (ln) => {
    const t = ln.trim();
    const m = /^\u0001T(\d+)\u0001$/.exec(t);
    return m ? rawTokenMap[Number(m[1])]?.block === true : false;
  };

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Standalone block token (code block / display LaTeX)
    if (isBlockTokenLine(trimmed)) {
      htmlParts.push(trimmed);
      i += 1;
      continue;
    }

    // Whitelisted alignment container markers emitted during Step B
    const alignOpenM = /^\u0001ALIGNOPEN_(left|center|right|justify)\u0001(.*)$/.exec(trimmed);
    if (alignOpenM) {
      const align = alignOpenM[1];
      const rest = alignOpenM[2].trim();
      const closeMarkerIdx = rest.indexOf("\u0001ALIGNCLOSE\u0001");
      if (closeMarkerIdx >= 0) {
        const inner = rest.slice(0, closeMarkerIdx).trim();
        htmlParts.push(`<div class="ai-align-${align}">${renderLinesToBlocks([inner], rawTokenMap)}</div>`);
        i += 1;
        continue;
      }
      const innerLines = rest ? [rest] : [];
      i += 1;
      while (i < lines.length) {
        const cur = lines[i];
        const cIdx = cur.indexOf("\u0001ALIGNCLOSE\u0001");
        if (cIdx >= 0) {
          const beforeClose = cur.slice(0, cIdx).trim();
          if (beforeClose) innerLines.push(beforeClose);
          i += 1;
          break;
        }
        innerLines.push(cur);
        i += 1;
      }
      htmlParts.push(`<div class="ai-align-${align}">${renderLinesToBlocks(innerLines, rawTokenMap)}</div>`);
      continue;
    }

    // Heading (# .. ####)
    const headM = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headM) {
      const lvl = headM[1].length;
      htmlParts.push(`<h4 class="ai-h ai-h-${lvl}">${applyInlineMarkdown(headM[2])}</h4>`);
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      htmlParts.push(`<hr class="ai-hr"/>`);
      i += 1;
      continue;
    }

    // Blockquote (&gt; ...)
    if (/^&gt;(?:\s|$)/.test(trimmed)) {
      const qLines = [];
      while (i < lines.length && /^&gt;(?:\s|$)/.test(lines[i].trim())) {
        qLines.push(lines[i].trim().replace(/^&gt;\s?/, ""));
        i += 1;
      }
      htmlParts.push(`<blockquote class="ai-quote">${renderLinesToBlocks(qLines, rawTokenMap)}</blockquote>`);
      continue;
    }

    // Markdown Table (header | header + separator :--- / :---: / ---:)
    if (trimmed.includes("|") && i + 1 < lines.length) {
      const headerCells = splitTableRow(line);
      const aligns = parseTableAlignments(lines[i + 1], headerCells.length);
      if (aligns && headerCells.length >= 2) {
        i += 2;
        const bodyRows = [];
        while (i < lines.length) {
          const rTrim = lines[i].trim();
          if (!rTrim || !rTrim.includes("|")) break;
          if (isBlockTokenLine(rTrim) || /^\u0001ALIGN/.test(rTrim)) break;
          bodyRows.push(splitTableRow(lines[i]));
          i += 1;
        }
        const textCols = aligns.map((al, ci) => isLongTextTableColumn(headerCells[ci] || "", bodyRows, ci, al));
        const ths = aligns
          .map((al, ci) => `<th class="ai-align-${al}">${applyInlineMarkdown(headerCells[ci] || "")}</th>`)
          .join("");
        const trs = bodyRows
          .map((cells) => {
            const tds = aligns
              .map((al, ci) => `<td class="ai-align-${al}${textCols[ci] ? " ai-col-text" : ""}">${applyInlineMarkdown(cells[ci] || "")}</td>`)
              .join("");
            return `<tr>${tds}</tr>`;
          })
          .join("");
        htmlParts.push(
          `<div class="ai-table-block"><div class="ai-table-toolbar"><span class="ai-table-meta">${bodyRows.length} baris · ${aligns.length} kolom</span><button type="button" class="ai-table-expand-btn" title="Perbesar tabel (Pop-Out)" aria-label="Perbesar tabel">⤢</button></div><div class="ai-table-scroll"><table class="ai-table"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div></div>`
        );
        continue;
      }
    }

    // Lists (Ordered 1., Bullet *, Dash -) with nested indentation support
    const firstList = parseListLine(line);
    if (firstList) {
      const stack = [];
      const listOut = [];
      const openNew = (item) => {
        listOut.push(openListTag(item.type, item.start));
        stack.push({ indent: item.indent, type: item.type, hasLi: false });
      };
      const closeTop = () => {
        const top = stack.pop();
        if (!top) return;
        if (top.hasLi) listOut.push("</li>");
        listOut.push(closeListTag(top.type));
      };

      while (i < lines.length) {
        const curItem = parseListLine(lines[i]);
        if (!curItem) break;
        if (!stack.length) {
          openNew(curItem);
        } else {
          const top = stack[stack.length - 1];
          if (curItem.indent > top.indent) {
            openNew(curItem);
          } else {
            while (stack.length && curItem.indent < stack[stack.length - 1].indent) {
              closeTop();
            }
            if (!stack.length) {
              openNew(curItem);
            } else if (stack[stack.length - 1].type !== curItem.type) {
              closeTop();
              openNew(curItem);
            } else if (stack[stack.length - 1].hasLi) {
              listOut.push("</li>");
              stack[stack.length - 1].hasLi = false;
            }
          }
        }
        listOut.push(`<li>${applyInlineMarkdown(curItem.text)}`);
        stack[stack.length - 1].hasLi = true;
        i += 1;
      }
      while (stack.length) closeTop();
      htmlParts.push(listOut.join(""));
      continue;
    }

    // Regular paragraph lines
    const pLines = [];
    while (i < lines.length) {
      const cur = lines[i];
      const cTrim = cur.trim();
      if (
        !cTrim ||
        isBlockTokenLine(cTrim) ||
        /^\u0001ALIGN/.test(cTrim) ||
        /^#{1,4}\s+/.test(cTrim) ||
        /^(?:-{3,}|\*{3,}|_{3,})$/.test(cTrim) ||
        /^&gt;(?:\s|$)/.test(cTrim) ||
        parseListLine(cur)
      ) {
        break;
      }
      if (cTrim.includes("|") && i + 1 < lines.length && parseTableAlignments(lines[i + 1], splitTableRow(cur).length)) {
        break;
      }
      pLines.push(applyInlineMarkdown(cTrim));
      i += 1;
    }
    if (pLines.length) htmlParts.push(`<p>${pLines.join("<br/>")}</p>`);
  }

  return htmlParts.join("");
}

export function formatAssistantHtml(text) {
  const tokenMap = [];
  const pushToken = (html, block = false) => {
    const idx = tokenMap.length;
    tokenMap.push({ html, block });
    return block ? `\n\u0001T${idx}\u0001\n` : `\u0001T${idx}\u0001`;
  };

  let src = String(text ?? "");

  // 1. Fenced code blocks
  src = src.replace(/```([A-Za-z0-9_-]*)\n([\s\S]*?)```/g, (_, _lang, code) =>
    pushToken(`<pre class="ai-code-block"><code>${escHtml(code.replace(/\n$/, ""))}</code></pre>`, true)
  );

  // 2. Display LaTeX blocks ($$...$$ and \[...\])
  src = src.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr) => pushToken(renderLatexToHtml(expr, true), true));
  src = src.replace(/\\\[([\s\S]+?)\\\]/g, (_, expr) => pushToken(renderLatexToHtml(expr, true), true));

  // 3. Inline code (`...`)
  src = src.replace(/`([^`\n]+)`/g, (_, code) => pushToken(`<code>${escHtml(code)}</code>`, false));

  // 4. Inline LaTeX (\(...\) and $...$ non-currency)
  src = src.replace(/\\\(([^\n]+?)\\\)/g, (_, expr) => pushToken(renderLatexToHtml(expr, false), false));
  src = src.replace(/(^|[^\\])\$([^\s$\n](?:[^\n$]*?[^\s$\n])?)\$(?!\d)/g, (full, pre, expr) => {
    if (!expr.trim()) return full;
    return `${pre}${pushToken(renderLatexToHtml(expr, false), false)}`;
  });

  // 5. Strict whitelist of alignment containers & attribute-free inline rich tags
  const alignStack = [];
  src = src.replace(/<(\/?)(div|p)(?:\s+align=["']?(left|center|right|justify)["']?)?\s*>/gi, (m, closing, tag, align) => {
    const tLow = tag.toLowerCase();
    if (!closing) {
      if (!align) return m; // Plain <div>/<p> without valid align gets HTML-escaped
      alignStack.push(tLow);
      return `\n\u0001ALIGNOPEN_${align.toLowerCase()}\u0001`;
    }
    if (alignStack.length && alignStack[alignStack.length - 1] === tLow) {
      alignStack.pop();
      return `\u0001ALIGNCLOSE\u0001\n`;
    }
    return m;
  });

  for (let tagPass = 0; tagPass < 2; tagPass++) {
    src = src.replace(/<(u|sup|sub|s|del)>([^<\n]{1,200})<\/\1>/gi, (_, tag, inner) => {
      const t = tag.toLowerCase();
      return pushToken(`<${t}>${applyInlineMarkdown(escHtml(inner))}</${t}>`, false);
    });
  }
  src = src.replace(/<br\s*\/?>/gi, () => pushToken("<br/>", false));

  // 6. Escape all remaining untrusted HTML
  const escaped = escHtml(src);

  // 7. Parse structured blocks & inline Markdown
  let html = renderLinesToBlocks(escaped.split(/\r?\n/), tokenMap);

  // 8. Restore tokens safely
  for (let pass = 0; pass < 2; pass++) {
    html = html.replace(/\u0001T(\d+)\u0001/g, (_, idx) => tokenMap[Number(idx)]?.html ?? "");
  }
  return html;
}

function shortModelName(modelId) {
  const s = String(modelId || "").trim();
  if (!s) return "deepseek-v4.1-flash";
  const parts = s.split("/");
  return parts[parts.length - 1] || s;
}

export function isAiSidebarOpen() {
  return aiSidebarOpen;
}

export function setAiSidebarOpen(open) {
  const next = Boolean(open);
  if (!next) closeExpandedTableModal();
  if (aiSidebarOpen !== next) {
    aiSidebarOpen = next;
  }
  renderAiSidebar();
  onToggleSidebarFn?.(aiSidebarOpen);
  if (aiSidebarOpen) {
    refreshAiStatus().catch(() => {});
    const inp = document.getElementById("ai-chat-input");
    if (inp) {
      autoResizeChatInput(inp);
      if (typeof inp.focus === "function") inp.focus();
    }
  }
  return aiSidebarOpen;
}

export function toggleAiSidebar() {
  return setAiSidebarOpen(!aiSidebarOpen);
}

export async function refreshAiStatus() {
  if (!invokeFn) return aiStatus;
  try {
    const res = await invokeFn("ai_get_status_cmd");
    if (res && typeof res === "object") {
      aiStatus = {
        hasPassword: Boolean(res.hasPassword),
        hasApiKey: Boolean(res.hasApiKey),
        modelId: String(res.modelId || "deepseek/deepseek-v4.1-flash"),
        baseUrl: String(res.baseUrl || "https://openrouter.ai/api/v1"),
      };
      renderAiSidebarHeaderAndBanner();
      onUiSyncFn?.();
    }
  } catch {}
  return aiStatus;
}

function isNonEmptySnapshotRow(r) {
  return Boolean(
    r &&
      (r.kind !== "empty" ||
        String(r.name || "").trim() ||
        String(r.code || "").trim() ||
        Number(r.grams) > 0 ||
        String(r.portion || "").trim() ||
        (r.gramsText != null && String(r.gramsText).trim()))
  );
}

export function buildWorksheetSnapshot(curState = state) {
  const allRows = Array.isArray(curState?.rows) ? curState.rows : [];
  let lastIdx = -1;
  for (let i = allRows.length - 1; i >= 0; i--) {
    if (isNonEmptySnapshotRow(allRows[i])) {
      lastIdx = i;
      break;
    }
  }
  const activeRow = Math.max(0, Number(curState?.activeCell?.row) || 0);
  const limit = Math.max(lastIdx + 1, Math.min(allRows.length, activeRow + 1));
  const rows = [];
  for (let i = 0; i < limit; i++) {
    const r = allRows[i];
    if (!r) continue;
    rows.push({
      rowIndex: i,
      kind: String(r.kind || "empty"),
      code: String(r.code || ""),
      name: String(r.name || ""),
      grams: Number(r.grams) || 0,
      gramsText: r.gramsText != null ? String(r.gramsText) : null,
      portion: String(r.portion || ""),
      meal: String(r.meal || "BREAKFAST"),
      sumScope: r.sumScope ? String(r.sumScope) : null,
    });
  }
  return {
    loaded: Boolean(curState?.loaded),
    currentFilePath: curState?.currentFilePath ? String(curState.currentFilePath) : null,
    days: Math.max(1, Number(curState?.days) || 1),
    recFile: String(curState?.recFile || ""),
    recGroupIndex: Math.max(0, Number(curState?.recGroupIndex) || 0),
    kcal: Boolean(curState?.kcal ?? true),
    use123058: Boolean(curState?.use123058 ?? true),
    targetEnergyKcal:
      curState?.targetEnergyKcal != null && Number.isFinite(Number(curState.targetEnergyKcal))
        ? Number(curState.targetEnergyKcal)
        : null,
    displayMode: String(curState?.displayMode || "TA"),
    displayIndices: Array.isArray(curState?.displayIndices) ? [...curState.displayIndices] : [],
    activeRow,
    dirty: Boolean(curState?.dirty),
    canUndo: canUndo(),
    canRedo: canRedo(),
    availableRecommendations: Array.isArray(curState?.recFiles?.[curState?.recFile])
      ? curState.recFiles[curState.recFile]
          .map((x) => (typeof x === "string" ? x : String(x?.label || "")))
          .filter(Boolean)
      : [],
    rows,
  };
}

export function autoResizeChatInput(inp, maxHeight = AI_INPUT_MAX_HEIGHT) {
  if (!inp || !inp.style) return;
  inp.style.height = "auto";
  const scrollH = Number(inp.scrollHeight) || 24;
  const nextH = Math.max(24, Math.min(scrollH, maxHeight));
  inp.style.height = `${nextH}px`;
  inp.style.overflowY = scrollH > maxHeight ? "auto" : "hidden";
}

function wireResizeHandle(pane) {
  const handle = pane.querySelector("#ai-resize-handle");
  if (!handle) return;
  let dragging = false;
  let startX = 0;
  let startW = aiSidebarWidth;
  let rafId = 0;

  const applyWidth = (w) => {
    aiSidebarWidth = clampAiSidebarWidth(w);
    pane.style.width = `${aiSidebarWidth}px`;
  };

  const onMouseMove = (e) => {
    if (!dragging) return;
    const delta = startX - Number(e.clientX || 0);
    applyWidth(startW + delta);
    if (!rafId && typeof requestAnimationFrame === "function") {
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        onResizeSidebarFn?.(aiSidebarWidth);
      });
    }
  };

  const stopDrag = () => {
    if (!dragging) return;
    dragging = false;
    document.body?.classList?.remove?.("ai-resizing");
    document.removeEventListener?.("mousemove", onMouseMove);
    document.removeEventListener?.("mouseup", stopDrag);
    saveAiWidth(aiSidebarWidth);
    onResizeSidebarFn?.(aiSidebarWidth);
  };

  handle.onmousedown = (e) => {
    if (e.button != null && e.button !== 0) return;
    e.preventDefault?.();
    dragging = true;
    startX = Number(e.clientX || 0);
    startW = Number(pane.getBoundingClientRect?.().width) || aiSidebarWidth;
    document.body?.classList?.add?.("ai-resizing");
    document.addEventListener?.("mousemove", onMouseMove);
    document.addEventListener?.("mouseup", stopDrag);
  };

  if (!aiResizeBound && typeof window !== "undefined" && typeof window.addEventListener === "function") {
    aiResizeBound = true;
    window.addEventListener("resize", () => {
      const p = document.getElementById("ai-chatbot-pane");
      if (!p) return;
      const clamped = clampAiSidebarWidth(aiSidebarWidth);
      if (clamped !== aiSidebarWidth) {
        aiSidebarWidth = clamped;
        p.style.width = `${aiSidebarWidth}px`;
      }
    });
  }
}

function ensureAiPaneElement() {
  const ws = document.getElementById("workspace");
  if (!ws) return null;
  let pane = document.getElementById("ai-chatbot-pane");
  if (!pane) {
    aiSidebarWidth = loadSavedAiWidth();
    pane = document.createElement("aside");
    pane.id = "ai-chatbot-pane";
    pane.className = "ai-chatbot-pane hidden no-print";
    pane.style.width = `${aiSidebarWidth}px`;
    pane.setAttribute?.("aria-label", "AI Assistant");
    pane.setAttribute?.("aria-hidden", "true");
    pane.innerHTML = `
      <div id="ai-resize-handle" class="ai-resize-handle" role="separator" aria-orientation="vertical" title="Seret untuk mengubah lebar panel AI"></div>
      <div class="ai-chat-header">
        <div class="ai-chat-title-wrap">
          <span class="ai-chat-logo">${ICONS.robot}</span>
          <span class="ai-chat-title">AI Assistant</span>
          <span id="ai-model-pill" class="ai-model-pill"></span>
        </div>
        <div class="ai-chat-actions">
          <button type="button" id="ai-chat-clear" class="ai-hdr-btn" title="Clear chat">Clear</button>
          <button type="button" id="ai-chat-settings" class="icon-btn ai-hdr-icon-btn" title="AI Settings (OpenRouter API)" aria-label="AI Settings">${ICONS.gear}</button>
          <button type="button" id="ai-chat-close" class="icon-btn ai-hdr-icon-btn" title="Tutup panel AI" aria-label="Close">✕</button>
        </div>
      </div>
      <div id="ai-key-banner" class="ai-key-banner hidden">
        <span>API Key OpenRouter belum diatur.</span>
        <button type="button" id="ai-banner-setup" class="ai-banner-btn">Atur API Key</button>
      </div>
      <div id="ai-chat-messages" class="ai-chat-messages"></div>
      <div class="ai-chat-composer">
        <div class="ai-composer-box">
          <textarea id="ai-chat-input" class="ai-chat-input" rows="1" placeholder="Tanyakan analisis gizi atau saran menu..."></textarea>
          <button type="button" id="ai-chat-send" class="ai-send-icon-btn" title="Kirim pesan (Enter)" aria-label="Kirim pesan">${ICONS.arrowUp}</button>
        </div>
      </div>
    `;
    ws.appendChild(pane);
    wireAiPaneEvents(pane);
    wireResizeHandle(pane);
  }
  return pane;
}

function renderAiSidebarHeaderAndBanner() {
  const pill = document.getElementById("ai-model-pill");
  if (pill) {
    pill.textContent = shortModelName(aiStatus.modelId);
    pill.title = aiStatus.modelId || "";
  }
  const banner = document.getElementById("ai-key-banner");
  if (banner) {
    banner.classList?.toggle?.("hidden", Boolean(aiStatus.hasApiKey));
  }
}

function formatPendingActionLines(act) {
  if (!act || !act.type) return [];
  if (act.type === "insert_foods") {
    return (act.items || []).map((it) => {
      const mealTag = it.mealHeading ? ` · <span class="ai-action-meal">${escHtml(it.mealHeading)}</span>` : "";
      return `Tambah <strong>${escHtml(it.foodName)}</strong> (${escHtml(formatNative(it.amountG, 1))} g)${mealTag}`;
    });
  }
  if (act.type === "update_amount") {
    const rowNo = Number(act.rowIndex) + 1;
    return [
      `Ubah baris #${rowNo} <strong>${escHtml(act.foodName)}</strong>: ${escHtml(formatNative(act.oldAmountG, 1))} g → <strong>${escHtml(formatNative(act.newAmountG, 1))} g</strong>`,
    ];
  }
  if (act.type === "delete_rows") {
    const labels = Array.isArray(act.rowLabels) ? act.rowLabels : [];
    return [`Hapus ${labels.length} baris: <strong>${labels.map((l) => escHtml(l)).join(", ")}</strong>`];
  }
  if (act.type === "trigger_autosum") {
    const lbl =
      act.scope === "all"
        ? "Σ TOTAL (Semua Makanan)"
        : act.scope === "each_block"
          ? "Σ SUM (Setiap Sesi Makan)"
          : act.mealHeading
            ? `Σ SUM (Sesi ${act.mealHeading})`
            : "Σ SUM (Blok Terakhir)";
    return [`Tambah baris Auto SUM: <strong>${escHtml(lbl)}</strong>`];
  }
  if (act.type === "switch_display_mode") {
    return [`Ganti mode tampilan tabel ke <strong>${escHtml(act.mode)}</strong>`];
  }
  if (act.type === "set_recommendation") {
    const prev = act.oldRecommendationName ? `${escHtml(act.oldRecommendationName)} → ` : "";
    return [`Ubah kelompok rekomendasi: ${prev}<strong>${escHtml(act.recommendationName)}</strong>`];
  }
  if (act.type === "set_days") {
    return [`Ubah nilai <strong>Days</strong>: ${escHtml(act.oldDays)} → <strong>${escHtml(act.newDays)}</strong> hari`];
  }
  if (act.type === "edit_action") {
    if (act.action === "open_record_info" && typeof act.recordInfoText === "string") {
      return [`Ubah catatan record (Record Info): <strong>${escHtml(act.recordInfoText || "(kosong)")}</strong>`];
    }
    const lblMap = {
      undo: "Undo perubahan terakhir",
      redo: "Redo perubahan",
      insert_empty_line: "Sisipkan 1 baris kosong di baris aktif",
      delete_empty_lines: "Hapus semua baris kosong di worksheet",
      cut: "Cut baris terpilih",
      copy: "Copy baris terpilih",
      paste: "Paste baris dari clipboard",
      delete_contents: "Kosongkan isi baris terpilih",
      open_headings: "Buka Editor Headings",
      open_record_info: "Buka Informasi Food Record",
    };
    return [`Aksi Edit: <strong>${escHtml(lblMap[act.action] || act.action)}</strong>`];
  }
  if (act.type === "view_action") {
    if (act.action === "set_theme") {
      const themeNames = { dark: "Dark Mode", light: "Light Mode", system: "Follow System" };
      return [`Ubah tema aplikasi ke <strong>${escHtml(themeNames[act.theme] || act.theme)}</strong>`];
    }
    if (act.action === "set_zoom") {
      return [`Atur UI Zoom ke <strong>${escHtml(act.zoomPercent)}%</strong>`];
    }
    const viewLabels = {
      zoom_in: "Perbesar UI (Zoom In)",
      zoom_out: "Perkecil UI (Zoom Out)",
      zoom_reset: "Reset UI Zoom ke 100%",
    };
    return [`Tampilan: <strong>${escHtml(viewLabels[act.action] || act.action)}</strong>`];
  }
  if (act.type === "file_action") {
    const lblMap = { new: "New Plan (buat catatan baru)", open: "Open Plan (buka file .epl)", save: "Save Plan", save_as: "Save As..." };
    return [`Aksi File: <strong>${escHtml(lblMap[act.action] || act.action)}</strong>`];
  }
  if (act.type === "open_calculation_feature") {
    const featLabels = {
      energy_requirement: "Buka Kalkulator Kebutuhan Energi (Energy requirement)",
      bmi: "Buka Kalkulator BMI & Kebutuhan Energi",
      food_optimization: "Buka Optimasi Bahan Pangan Defisit (Foods for deficit supply)",
      print_preview: "Buka Pratinjau Cetak Analisis (Print preview)",
      report_rtf: "Buka Laporan Lengkap RTF (Printout)",
      chart: "Buka Diagram / Grafik Gizi (Chart)",
      copy_report_clipboard: "Salin Laporan Analisis Gizi ke Clipboard",
      multi_analysis: "Buka Analisis Beberapa Food Record (Multi-Analysis)",
      food_groups: "Buka Distribusi Kelompok Pangan (Food group distribution)",
      sort_record: "Buka Pengurutan Kandungan Zat Gizi (Sorting)",
      adjust_energy: "Buka Penyesuaian Energi Food Record (Adjusting energy)",
      shopping_list: "Buka Daftar Belanja (Shopping list)",
      ffq_structure: "Buka Ubah Struktur Food Frequency (FFQ)",
      ffq_print: "Buka Cetak Food Frequency (FFQ)",
      ffq_enter: "Buka Input Data Food Frequency (FFQ)",
      diet_history: "Buka Diet History",
    };
    return [`<strong>${escHtml(featLabels[act.feature] || act.feature)}</strong>`];
  }
  if (act.type === "apply_energy_requirement") {
    const prev = act.oldKcal != null && Number.isFinite(Number(act.oldKcal))
      ? `${escHtml(formatNative(act.oldKcal, 0))} kcal → `
      : "";
    return [`Terapkan target kebutuhan energi aktif: ${prev}<strong>${escHtml(formatNative(act.newKcal, 0))} kcal</strong>`];
  }
  if (act.type === "open_food_feature") {
    const featLabels = {
      food_selection: "Buka Pencarian & Pemilihan Bahan Makanan (Food selection)",
      search_foods_for_nutrients: "Buka Pencarian Bahan Tinggi Zat Gizi (Search foods for nutrients)",
      include_new_food: "Buka Include New Food dari Database Lain",
      modify_food_database: "Buka Editor Database Makanan (Modify food database)",
      recipes: "Buka Pengelola Resep (Recipes)",
      save_record_as_recipe: "Simpan Food Record sebagai Resep",
      portion: "Buka Pengaturan Porsi Bahan (Portion sizes)",
      export_foods_file: "Export Bahan Makanan ke File TXT",
      import_foods_file: "Import Bahan Makanan dari File TXT",
    };
    return [`<strong>${escHtml(featLabels[act.feature] || act.feature)}</strong>`];
  }
  if (act.type === "open_extras_feature") {
    const featLabels = {
      options: "Buka Pengaturan NutriSurvey (Options)",
      choose_nutrients: "Buka Pilih Kolom Zat Gizi (Choose nutrients)",
      recommendations: "Buka Edit Nilai Rekomendasi (Recommendations)",
      descriptions: "Buka Edit Deskripsi Zat Gizi, Headings & Kelompok Energi",
      import_previous: "Buka Import Data Versi Lama NutriSurvey",
      anthro: "Buka Penilaian Antropometri Anak (Anthropometry child)",
      unsaved_history: "Buka Panel Riwayat Belum Tersimpan (Unsaved File History)",
      select_data_folder: "Pilih Folder Data / Database (bls.dat)",
      help_contents: "Buka Panduan Aplikasi (Help Contents)",
      help_info: "Buka Info Aplikasi (About)",
    };
    return [`<strong>${escHtml(featLabels[act.feature] || act.feature)}</strong>`];
  }
  if (act.type === "manage_headings") {
    const list = Array.isArray(act.headings) && act.headings.length
      ? act.headings
      : (act.headingName ? [act.headingName] : []);
    if (act.operation === "insert_worksheet_heading") {
      const loc = Number.isInteger(act.rowIndex) ? ` pada baris #${act.rowIndex + 1}` : "";
      return [`Tambah heading ke worksheet${loc}: <strong>${list.map((h) => escHtml(h)).join(", ")}</strong>`];
    }
    if (act.operation === "rename_worksheet_heading") {
      const rowInfo = Number.isInteger(act.rowIndex) ? ` (baris #${act.rowIndex + 1})` : "";
      return [`Ganti nama heading worksheet${rowInfo}: ${escHtml(act.oldHeading || "")} → <strong>${escHtml(act.headingName || "")}</strong>`];
    }
    if (act.operation === "add_master_headings") {
      return [`Tambahkan ke daftar master Headings (<code>sprache.dat</code>): <strong>${list.map((h) => escHtml(h)).join(", ")}</strong>`];
    }
    if (act.operation === "replace_master_headings") {
      return [`Ganti daftar master Headings (<code>sprache.dat</code>) menjadi: <strong>${list.map((h) => escHtml(h)).join(", ")}</strong>`];
    }
  }
  if (act.type === "adjust_energy") {
    const u = escHtml(act.unit || "kcal");
    return [`Sesuaikan energi worksheet: ${escHtml(formatNative(act.currentEnergy, 1))} → <strong>${escHtml(formatNative(act.targetEnergy, 1))} ${u}</strong>`];
  }
  if (act.type === "set_options") {
    const parts = [];
    if (typeof act.kcal === "boolean") parts.push(`Satuan energi: <strong>${act.kcal ? "kcal" : "kJ"}</strong>`);
    if (typeof act.use123058 === "boolean") {
      parts.push(`Energi makronutrien: <strong>${act.use123058 ? "Calculated" : "Fix values (12/30/58)"}</strong>`);
    }
    if (typeof act.showPortionCol === "boolean") {
      parts.push(`Kolom Portion: <strong>${act.showPortionCol ? "Tampilkan" : "Sembunyikan"}</strong>`);
    }
    return [`Ubah Options: ${parts.join(" · ")}`];
  }
  if (act.type === "choose_nutrients") {
    const names = Array.isArray(act.nutrientNames) && act.nutrientNames.length
      ? act.nutrientNames
      : (act.displayIndices || []).map((i) => `#${i}`);
    return [`Tampilkan ${names.length} kolom zat gizi: <strong>${names.map((n) => escHtml(n)).join(", ")}</strong>`];
  }
  if (act.type === "save_record_as_recipe") {
    return [`Simpan menu worksheet sebagai resep baru: <strong>${escHtml(act.recipeName)}</strong> (${escHtml(act.ingredientCount)} bahan, ${escHtml(formatNative(act.totalGrams, 1))} g)`];
  }
  if (act.type === "reset_all_defaults") {
    const parts = [
      "Options non-Print (kcal, Calculated 12/30/58, kolom Portion sembunyi)",
      "Kolom zat gizi default (Choose nutrients)",
      "Days = 1, Rec Group awal, target energi direset",
      "Mode tabel TA, UI Zoom 100%, tema Dark",
    ];
    if (act.resetMasterHeadings) {
      parts.push("Daftar master Headings (<code>sprache.dat</code>) kembali ke bawaan asli");
    }
    if (act.clearWorksheet) {
      parts.push("<strong>Kosongkan isi worksheet saat ini</strong>");
    }
    return [`Reset seluruh fitur ke default: ${parts.join("; ")}`];
  }
  return [escHtml(JSON.stringify(act))];
}

function renderActionCardHtml(m, msgIdx) {
  if (!Array.isArray(m.pendingActions) || !m.pendingActions.length) return "";
  const stKey =
    m.actionState === "applied" || m.actionState === "cancelled" || m.actionState === "applying"
      ? m.actionState
      : "pending";
  const stMeta =
    stKey === "applied"
      ? { cls: "is-applied", label: "✅ Diterapkan" }
      : stKey === "cancelled"
        ? { cls: "is-cancelled", label: "❌ Dibatalkan" }
        : stKey === "applying"
          ? { cls: "is-pending", label: "⏳ Menerapkan..." }
          : { cls: "is-pending", label: "Menunggu konfirmasi" };
  const disabledAttr = stKey !== "pending" ? " disabled" : "";
  const lines = m.pendingActions.flatMap(formatPendingActionLines);
  const listHtml = lines.map((ln) => `<li>${ln}</li>`).join("");
  const noteHtml = m.actionNote ? `<div class="ai-action-note">${escHtml(m.actionNote)}</div>` : "";
  return `
    <div class="ai-action-card is-${stKey}" data-msg-idx="${msgIdx}">
      <div class="ai-action-card-hdr">
        <span class="ai-action-card-title">Usulan Perubahan Worksheet</span>
        <span class="ai-action-status ${stMeta.cls}">${stMeta.label}</span>
      </div>
      <ul class="ai-action-list">${listHtml}</ul>
      ${noteHtml}
      <div class="ai-action-btns">
        <button type="button" class="ai-act-cancel" data-msg-idx="${msgIdx}" data-act="cancel"${disabledAttr}>Batal</button>
        <button type="button" class="ai-act-apply btn-primary" data-msg-idx="${msgIdx}" data-act="apply"${disabledAttr}>Terapkan</button>
      </div>
    </div>
  `;
}

function lastNonEmptyGridRowIdx(rows) {
  for (let i = rows.length - 1; i >= 0; i--) {
    if (isNonEmptySnapshotRow(rows[i])) return i;
  }
  return -1;
}

function findInsertionIndexForMeal(rows, mealHeading) {
  const targetLow = mealHeading.trim().toLowerCase();
  const hIdx = rows.findIndex((r) => r && r.kind === "heading" && String(r.name || "").trim().toLowerCase() === targetLow);
  if (hIdx < 0) return -1;
  let lastContent = hIdx;
  for (let i = hIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r) continue;
    if (r.kind === "heading") break;
    if (r.kind === "autosum") break;
    if (isNonEmptySnapshotRow(r)) lastContent = i;
  }
  return lastContent + 1;
}

function ensureSingleEmptyRowAfter(rows, idx, meal) {
  if (idx < 0) return;
  if (idx + 1 >= rows.length) {
    rows.push(emptyRow(meal));
    return;
  }
  const next = rows[idx + 1];
  if (isNonEmptySnapshotRow(next) && (next.kind !== "autosum" || next.sumScope === "all")) {
    rows.splice(idx + 1, 0, emptyRow(meal));
  }
}

function collectMealFoodBlocks(rows) {
  const blocks = [];
  let curHeading = "";
  let i = 0;
  while (i < rows.length) {
    const r = rows[i];
    if (!r) {
      i += 1;
      continue;
    }
    if (r.kind === "heading") {
      const h = String(r.name || r.meal || "").trim();
      if (h) curHeading = h;
      i += 1;
      continue;
    }
    if (r.kind === "food") {
      const firstFoodIdx = i;
      let lastFoodIdx = i;
      while (lastFoodIdx + 1 < rows.length && rows[lastFoodIdx + 1]?.kind === "food") {
        lastFoodIdx += 1;
      }
      const meal = String(rows[lastFoodIdx]?.meal || curHeading || "BREAKFAST");
      const heading = curHeading || meal;
      const after = rows[lastFoodIdx + 1];
      const hasBlockSum = Boolean(after && after.kind === "autosum" && after.sumScope !== "all");
      blocks.push({ heading, meal, firstFoodIdx, lastFoodIdx, hasBlockSum });
      i = lastFoodIdx + 1;
      continue;
    }
    i += 1;
  }
  return blocks;
}

const UNLOADED_ALLOWED_EXTRAS = new Set([
  "select_data_folder",
  "unsaved_history",
  "help_contents",
  "help_info",
]);

function isActionAllowedUnloaded(act) {
  if (!act) return false;
  if (act.type === "view_action" || act.type === "reset_all_defaults") return true;
  return act.type === "open_extras_feature" && UNLOADED_ALLOWED_EXTRAS.has(act.feature);
}

const COMMIT_MUTATION_TYPES = new Set([
  "insert_foods",
  "update_amount",
  "delete_rows",
  "trigger_autosum",
  "set_recommendation",
  "set_days",
  "apply_energy_requirement",
  "adjust_energy",
  "set_options",
  "choose_nutrients",
]);

function isWorksheetManageHeadings(act) {
  return Boolean(
    act &&
      act.type === "manage_headings" &&
      (act.operation === "insert_worksheet_heading" || act.operation === "rename_worksheet_heading")
  );
}

function isMasterManageHeadings(act) {
  return Boolean(
    act &&
      act.type === "manage_headings" &&
      (act.operation === "add_master_headings" || act.operation === "replace_master_headings")
  );
}

export async function applyPendingActions(actions) {
  const list = Array.isArray(actions) ? actions : [];
  if (!list.length) return false;
  const requiresLoaded = list.some((a) => !isActionAllowedUnloaded(a));
  if (requiresLoaded && !state.loaded) {
    throw new Error("Dataset NutriSurvey belum dimuat. Buka folder dataset atau plan terlebih dahulu.");
  }

  const commitActions = list.filter((a) => a && (COMMIT_MUTATION_TYPES.has(a.type) || isWorksheetManageHeadings(a)));
  const masterHeadingsActions = list.filter(isMasterManageHeadings);
  const saveRecipeActions = list.filter((a) => a && a.type === "save_record_as_recipe");
  const resetActions = list.filter((a) => a && a.type === "reset_all_defaults");
  const editActions = list.filter((a) => a && a.type === "edit_action");
  const modeActions = list.filter((a) => a && a.type === "switch_display_mode");
  const viewActions = list.filter((a) => a && a.type === "view_action");
  const calcFeatureActions = list.filter((a) => a && a.type === "open_calculation_feature");
  const foodFeatureActions = list.filter((a) => a && a.type === "open_food_feature");
  const extrasFeatureActions = list.filter((a) => a && a.type === "open_extras_feature");
  const fileActions = list.filter((a) => a && a.type === "file_action");

  let prefsChanged = false;
  if (commitActions.length) {
    commitMutation((s) => {
      // 1. Parameter updates first (recommendation group, days, energy target, options, nutrients) inside atomic snapshot
      for (const act of commitActions) {
        if (act.type === "set_recommendation") {
          const labels = s.recFiles?.[s.recFile] || [];
          let idx = Number(act.recGroupIndex);
          if (act.recommendationName && Array.isArray(labels) && labels.length) {
            const foundIdx = labels.findIndex(
              (lbl) => String(lbl || "").trim().toLowerCase() === String(act.recommendationName).trim().toLowerCase()
            );
            if (foundIdx >= 0) idx = foundIdx;
          }
          if (!Number.isInteger(idx) || idx < 0 || (labels.length && idx >= labels.length)) {
            throw new Error(`Kelompok rekomendasi "${act.recommendationName || idx}" tidak tersedia.`);
          }
          s.recGroupIndex = idx;
        } else if (act.type === "set_days") {
          const d = Number(act.newDays);
          if (!Number.isInteger(d) || d < 1 || d > 32767) {
            throw new Error("Nilai Days harus bilangan bulat positif (1..32767).");
          }
          s.days = d;
        } else if (act.type === "apply_energy_requirement") {
          const kcal = Number(act.newKcal);
          if (!Number.isFinite(kcal) || kcal < 300 || kcal > 15000) {
            throw new Error("Target energi harus berada di rentang 300..15000 kcal.");
          }
          s.targetEnergyKcal = kcal;
        } else if (act.type === "set_options") {
          if (typeof act.kcal === "boolean") s.kcal = act.kcal;
          if (typeof act.use123058 === "boolean") s.use123058 = act.use123058;
          if (typeof act.showPortionCol === "boolean") s.showPortionCol = act.showPortionCol;
          s.userTouchedPrefs = true;
          prefsChanged = true;
        } else if (act.type === "choose_nutrients") {
          s.displayIndices = sanitizeDisplayIndices(act.displayIndices, s.meta);
          s.userTouchedPrefs = true;
          prefsChanged = true;
        }
      }

      // 2. Update amount on existing rows before any index shifts
      for (const act of commitActions) {
        if (act.type !== "update_amount") continue;
        const r = s.rows[act.rowIndex];
        if (!r || r.kind !== "food") {
          throw new Error(`Baris #${Number(act.rowIndex) + 1} bukan baris makanan aktif.`);
        }
        const amt = Number(act.newAmountG);
        if (!Number.isFinite(amt) || amt <= 0) {
          throw new Error(`Gramasi baru untuk ${r.name} tidak valid.`);
        }
        r.grams = amt;
        r.gramsText = null;
        r.portion = "";
      }

      // 3. Delete selected rows in descending index order
      const delSet = new Set();
      for (const act of commitActions) {
        if (act.type !== "delete_rows") continue;
        for (const idx of act.rowIndices || []) {
          if (Number.isInteger(idx) && idx >= 0 && idx < s.rows.length) delSet.add(idx);
        }
      }
      const delSorted = Array.from(delSet).sort((a, b) => b - a);
      for (const idx of delSorted) {
        s.rows.splice(idx, 1);
      }

      // 4. Insert / rename worksheet headings before food insertions
      for (const act of commitActions) {
        if (!isWorksheetManageHeadings(act)) continue;
        if (act.operation === "insert_worksheet_heading") {
          const toInsert = Array.isArray(act.headings) && act.headings.length
            ? act.headings
            : (act.headingName ? [act.headingName] : []);
          const makeHeadingRow = (h) => ({
            kind: "heading",
            code: "",
            name: h,
            grams: 0,
            portion: "",
            gramsText: null,
            meal: h,
          });
          if (Number.isInteger(act.rowIndex) && act.rowIndex >= 0) {
            let pos = Math.min(act.rowIndex, s.rows.length);
            for (const h of toInsert) {
              const clean = String(h || "").trim();
              if (!clean) continue;
              s.rows.splice(pos, 0, makeHeadingRow(clean));
              pos += 1;
            }
          } else {
            let lastIdx = lastNonEmptyGridRowIdx(s.rows);
            for (let hi = 0; hi < toInsert.length; hi++) {
              const clean = String(toInsert[hi] || "").trim();
              if (!clean) continue;
              let insertAt = 0;
              if (lastIdx >= 0) {
                const prevMeal = s.rows[lastIdx]?.meal || clean;
                ensureSingleEmptyRowAfter(s.rows, lastIdx, prevMeal);
                insertAt = lastIdx + 2;
              }
              s.rows.splice(insertAt, 0, makeHeadingRow(clean));
              lastIdx = insertAt;
              if (hi < toInsert.length - 1) {
                ensureSingleEmptyRowAfter(s.rows, insertAt, clean);
              }
            }
          }
        } else if (act.operation === "rename_worksheet_heading") {
          const newH = String(act.headingName || "").trim();
          if (!newH) throw new Error("Nama heading baru tidak boleh kosong.");
          let targetIdx = -1;
          if (Number.isInteger(act.rowIndex) && s.rows[act.rowIndex]?.kind === "heading") {
            targetIdx = act.rowIndex;
          } else if (act.oldHeading) {
            const oldLow = String(act.oldHeading).trim().toLowerCase();
            targetIdx = s.rows.findIndex(
              (r) => r && r.kind === "heading" && String(r.name || "").trim().toLowerCase() === oldLow
            );
          }
          if (targetIdx < 0) {
            throw new Error(`Heading "${act.oldHeading || ""}" tidak ditemukan di worksheet.`);
          }
          s.rows[targetIdx].name = newH;
          s.rows[targetIdx].meal = newH;
          for (let ri = targetIdx + 1; ri < s.rows.length; ri++) {
            const rr = s.rows[ri];
            if (!rr) continue;
            if (rr.kind === "heading") break;
            if (rr.kind === "autosum" && rr.sumScope === "all") break;
            rr.meal = newH;
          }
        }
      }

      // 5. Insert proposed food items (1 blank separator row after each meal_heading block, no double blanks)
      for (const act of commitActions) {
        if (act.type !== "insert_foods") continue;
        for (const it of act.items || []) {
          const amt = Number(it.amountG);
          if (!Number.isFinite(amt) || amt <= 0) continue;
          const foodRow = {
            kind: "food",
            code: String(it.code || ""),
            name: String(it.foodName || ""),
            grams: amt,
            portion: "",
            gramsText: null,
            meal: "BREAKFAST",
          };
          const mh = it.mealHeading ? String(it.mealHeading).trim() : "";
          if (mh) {
            const secIdx = findInsertionIndexForMeal(s.rows, mh);
            if (secIdx >= 0) {
              foodRow.meal = s.rows[secIdx - 1]?.meal || mh;
              s.rows.splice(secIdx, 0, foodRow);
              ensureSingleEmptyRowAfter(s.rows, secIdx, foodRow.meal);
            } else {
              const lastIdx = lastNonEmptyGridRowIdx(s.rows);
              let insertAt = 0;
              if (lastIdx >= 0) {
                const prevMeal = s.rows[lastIdx]?.meal || "BREAKFAST";
                ensureSingleEmptyRowAfter(s.rows, lastIdx, prevMeal);
                insertAt = lastIdx + 2;
              }
              const headingName = mh.toUpperCase();
              const headingRow = {
                kind: "heading",
                code: "",
                name: headingName,
                grams: 0,
                portion: "",
                gramsText: null,
                meal: headingName,
              };
              foodRow.meal = headingName;
              s.rows.splice(insertAt, 0, headingRow, foodRow);
              ensureSingleEmptyRowAfter(s.rows, insertAt + 1, headingName);
            }
          } else {
            const tail = lastNonEmptyGridRowIdx(s.rows) + 1;
            foodRow.meal = tail > 0 ? (s.rows[tail - 1]?.meal || "BREAKFAST") : "BREAKFAST";
            s.rows.splice(tail, 0, foodRow);
          }
        }
      }

      // 6. Scale food amounts proportionally when adjusting energy target
      for (const act of commitActions) {
        if (act.type !== "adjust_energy") continue;
        const curE = Number(act.currentEnergy);
        const tgtE = Number(act.targetEnergy);
        if (!Number.isFinite(curE) || curE <= 0 || !Number.isFinite(tgtE) || tgtE <= 0) {
          throw new Error("Nilai energi saat ini atau target tidak valid untuk penyesuaian energi.");
        }
        const factor = tgtE / curE;
        for (const r of s.rows) {
          if (r && r.kind === "food" && (Number(r.grams) || 0) !== 0) {
            const v = Math.fround(r.grams * factor);
            r.grams = Math.sign(v) * Math.floor(Math.abs(v) + 0.5);
            r.gramsText = null;
            r.portion = "";
          }
        }
      }

      // 7. Trigger Auto SUM rows (each_block, specific/last block, or grand total) without duplicating existing SUMs
      for (const act of commitActions) {
        if (act.type !== "trigger_autosum") continue;
        const makeSumRow = (sumScope, meal) => ({
          kind: "autosum",
          sumScope,
          code: "",
          name: sumScope === "all" ? "Σ TOTAL" : "Σ SUM",
          grams: 0,
          portion: "",
          gramsText: null,
          meal,
        });
        const scope =
          act.scope === "all"
            ? "all"
            : act.scope === "each_block"
              ? "each_block"
              : "block";

        if (scope === "each_block") {
          const blocks = collectMealFoodBlocks(s.rows);
          if (!blocks.length) {
            throw new Error("Tidak ada baris bahan pangan di worksheet untuk Auto SUM.");
          }
          const missing = blocks.filter((b) => !b.hasBlockSum);
          if (!missing.length) {
            throw new Error("Semua sesi makan sudah memiliki baris Σ SUM.");
          }
          let firstInserted = -1;
          for (let i = missing.length - 1; i >= 0; i--) {
            const blk = missing[i];
            const sumIdx = blk.lastFoodIdx + 1;
            s.rows.splice(sumIdx, 0, makeSumRow("block", blk.meal));
            ensureSingleEmptyRowAfter(s.rows, sumIdx, blk.meal);
            firstInserted = sumIdx;
          }
          if (firstInserted >= 0) {
            s.activeCell = { row: firstInserted, col: s.activeCell?.col ?? 1 };
            s.selectionRange = null;
          }
        } else if (scope === "block") {
          const blocks = collectMealFoodBlocks(s.rows);
          if (!blocks.length) {
            throw new Error("Tidak ada baris bahan pangan di worksheet untuk Auto SUM.");
          }
          let target = null;
          const qHeading = String(act.mealHeading || "").trim().toLowerCase();
          if (qHeading) {
            target =
              blocks.find(
                (b) =>
                  b.heading.toLowerCase() === qHeading ||
                  b.meal.toLowerCase() === qHeading
              ) ||
              blocks.find(
                (b) =>
                  b.heading.toLowerCase().includes(qHeading) ||
                  b.meal.toLowerCase().includes(qHeading)
              );
            if (!target) {
              const avail = [...new Set(blocks.map((b) => b.heading).filter(Boolean))].join(", ");
              throw new Error(
                avail
                  ? `Sesi makan "${act.mealHeading}" tidak ditemukan. Sesi tersedia: ${avail}.`
                  : `Sesi makan "${act.mealHeading}" tidak ditemukan di worksheet.`
              );
            }
          } else {
            target = blocks[blocks.length - 1];
          }
          if (target.hasBlockSum) {
            throw new Error(`Sesi "${target.heading}" sudah memiliki baris Σ SUM.`);
          }
          const sumIdx = target.lastFoodIdx + 1;
          s.rows.splice(sumIdx, 0, makeSumRow("block", target.meal));
          ensureSingleEmptyRowAfter(s.rows, sumIdx, target.meal);
          s.activeCell = { row: sumIdx + 1, col: s.activeCell?.col ?? 1 };
          s.selectionRange = null;
        } else {
          const lastIdx = lastNonEmptyGridRowIdx(s.rows);
          if (lastIdx < 0) {
            throw new Error("Tidak ada baris bahan pangan di worksheet untuk Auto SUM.");
          }
          if (s.rows[lastIdx]?.kind === "autosum" && s.rows[lastIdx]?.sumScope === "all") {
            throw new Error("Baris Σ TOTAL sudah ada di bagian akhir worksheet.");
          }
          const meal = s.rows[lastIdx]?.meal || "BREAKFAST";
          ensureSingleEmptyRowAfter(s.rows, lastIdx, meal);
          const sumIdx = lastIdx + 2;
          s.rows.splice(sumIdx, 0, makeSumRow("all", meal), emptyRow(meal));
          s.activeCell = { row: sumIdx + 1, col: s.activeCell?.col ?? 1 };
          s.selectionRange = null;
        }
      }
    });
    if (prefsChanged) {
      onPrefsSavedFn?.();
    }
  }

  for (const act of masterHeadingsActions) {
    await onSaveMasterHeadingsFn?.(act);
  }

  for (const act of saveRecipeActions) {
    await onSaveRecordAsRecipeFn?.(act);
  }

  for (const act of resetActions) {
    await onResetAllDefaultsFn?.(act);
  }

  for (const act of editActions) {
    if (onEditActionFn) {
      await onEditActionFn(act.action, act);
    } else if (act.action === "undo") {
      undoMutation();
    } else if (act.action === "redo") {
      redoMutation();
    } else if (act.action === "insert_empty_line") {
      insertLineAtActiveRow();
    }
  }

  for (const act of viewActions) {
    await onViewActionFn?.(act);
  }

  if (modeActions.length) {
    const lastMode = modeActions[modeActions.length - 1];
    const targetMode = lastMode.internalMode || (lastMode.mode === "A%" ? "AN" : lastMode.mode);
    await onSetDisplayModeFn?.(targetMode);
  }

  // Wait for Rust analysis state before opening any modal/output so charts/reports never read stale 0% values
  const hasStateMutation = commitActions.length > 0 || editActions.length > 0;
  const hasModalOrOutputAction =
    calcFeatureActions.length > 0 ||
    foodFeatureActions.length > 0 ||
    extrasFeatureActions.length > 0 ||
    fileActions.length > 0;
  if (state.loaded && hasStateMutation && hasModalOrOutputAction) {
    if (onSyncWorkspaceFn) {
      await onSyncWorkspaceFn();
    } else if (invokeFn) {
      const mode = state.displayMode;
      const activeRow = state.activeCell?.row ?? 0;
      const res = await invokeFn("compute_workspace", {
        rows: state.rows,
        activeRow,
        displayIndices: state.displayIndices,
        recFile: state.recFile,
        recGroupIndex: state.recGroupIndex,
        kcal: state.kcal,
        days: state.days,
        use123058: state.use123058,
        targetEnergyKcal: state.targetEnergyKcal,
        displayMode: mode,
      });
      if (res) {
        storeCachedWorkspaceResult(mode, activeRow, res);
        state.workspaceResult = res;
        onUiSyncFn?.();
      }
    }
  }

  for (const act of calcFeatureActions) {
    await onCalculationFeatureFn?.(act.feature);
  }

  for (const act of foodFeatureActions) {
    await onFoodFeatureFn?.(act.feature);
  }

  for (const act of extrasFeatureActions) {
    await onExtrasFeatureFn?.(act.feature);
  }

  if (fileActions.length) {
    const lastFileAct = fileActions[fileActions.length - 1];
    await onFileActionFn?.(lastFileAct.action);
  }
  return true;
}

export async function handleActionCardDecision(msgIdx, decision) {
  const m = chatMessages[msgIdx];
  if (!m || m.actionState !== "pending" || !Array.isArray(m.pendingActions)) return false;
  if (decision === "cancel") {
    m.actionState = "cancelled";
    m.actionNote = "";
    renderAiMessages();
    return true;
  }
  if (decision === "apply") {
    m.actionState = "applying";
    m.actionNote = "";
    renderAiMessages();
    try {
      await applyPendingActions(m.pendingActions);
      m.actionState = "applied";
      m.actionNote = "";
    } catch (err) {
      m.actionState = "pending";
      m.actionNote = String(err?.message || err || "Gagal menerapkan usulan.");
    }
    renderAiMessages();
    return m.actionState === "applied";
  }
  return false;
}

function renderAiMessages() {
  const box = document.getElementById("ai-chat-messages");
  if (!box) return;
  if (!chatMessages.length && !isSending) {
    box.innerHTML = `
      <div class="ai-empty-state">
        <div class="ai-empty-icon">${ICONS.robot}</div>
        <div class="ai-empty-title">Asisten Gizi NutriSurvey-M1</div>
        <div class="ai-empty-desc">Agen terintegrasi dapat memeriksa isi worksheet, menghitung analisis gizi, mencari bahan di database, dan mengusulkan pembaruan menu Anda.</div>
      </div>
    `;
  } else {
    const parts = chatMessages.map((m, idx) => {
      if (m.role === "user") {
        return `<div class="ai-msg ai-msg-user"><div class="ai-bubble">${escHtml(m.content).replace(/\r?\n/g, "<br/>")}</div></div>`;
      }
      if (m.role === "error") {
        return `<div class="ai-msg ai-msg-error"><div class="ai-bubble">${escHtml(m.content)}</div></div>`;
      }
      const modelTag = m.model ? `<div class="ai-msg-meta">${escHtml(shortModelName(m.model))}</div>` : "";
      const actionHtml = renderActionCardHtml(m, idx);
      return `<div class="ai-msg ai-msg-assistant">${modelTag}<div class="ai-bubble">${formatAssistantHtml(m.content)}${actionHtml}</div></div>`;
    });
    if (isSending) {
      const progressTxt = liveProgressText || "Menghubungi AI & memahami permintaan...";
      parts.push(`<div class="ai-msg ai-msg-assistant"><div class="ai-bubble ai-loading-bubble" role="status" aria-live="polite"><span class="ai-live-dot" aria-hidden="true"></span><span id="ai-live-progress-text" class="ai-live-progress-text" title="${escHtml(progressTxt)}">${escHtml(progressTxt)}</span></div></div>`);
    }
    box.innerHTML = parts.join("");
    box.querySelectorAll?.("button[data-act]")?.forEach?.((btn) => {
      btn.onclick = () => {
        const msgIdx = Number(btn.dataset?.msgIdx ?? btn.attributes?.["data-msg-idx"]);
        const act = btn.dataset?.act ?? btn.attributes?.["data-act"];
        if (Number.isInteger(msgIdx) && act) return handleActionCardDecision(msgIdx, act);
      };
    });
    box.querySelectorAll?.(".ai-table-expand-btn")?.forEach?.((btn) => {
      btn.onclick = () => {
        const tbl = btn.closest?.(".ai-table-block")?.querySelector?.(".ai-table-scroll table");
        if (tbl) openExpandedTableModal(tbl);
      };
    });
  }
  box.scrollTop = box.scrollHeight;
  syncComposerState();
}

function syncComposerState() {
  const sendBtn = document.getElementById("ai-chat-send");
  const clearBtn = document.getElementById("ai-chat-clear");
  const inp = document.getElementById("ai-chat-input");
  const hasText = Boolean(String(inp?.value || "").trim());
  if (sendBtn) {
    sendBtn.disabled = isSending || !hasText;
    sendBtn.classList?.toggle?.("is-ready", !isSending && hasText);
  }
  if (clearBtn) clearBtn.disabled = isSending || chatMessages.length === 0;
}

function createLiveProgressPacer(
  initialMsg,
  { minDwellMs = AI_PROGRESS_MIN_DWELL_MS, finalHoldMs = AI_PROGRESS_FINAL_HOLD_MS } = {}
) {
  let displayed = String(initialMsg || "").trim() || "Menghubungi AI & memahami permintaan...";
  let shownAt = Date.now();
  const queue = [];
  let timer = null;
  let holdTimer = null;
  let holdResolve = null;
  let stopped = false;
  const idleWaiters = [];

  const resolveIdle = () => {
    while (idleWaiters.length) {
      idleWaiters.shift()();
    }
  };

  const applyText = (msg) => {
    displayed = msg;
    shownAt = Date.now();
    liveProgressText = msg;
    const el = typeof document !== "undefined" ? document.getElementById("ai-live-progress-text") : null;
    if (el) {
      el.textContent = msg;
      el.title = msg;
    }
  };

  const scheduleNext = () => {
    if (stopped || timer !== null) return;
    if (!queue.length) {
      resolveIdle();
      return;
    }
    const dwell = queue.length > 4 ? Math.min(minDwellMs, 500) : minDwellMs;
    const waitMs = Math.max(0, dwell - (Date.now() - shownAt));
    timer = setTimeout(() => {
      timer = null;
      if (stopped) {
        resolveIdle();
        return;
      }
      if (queue.length) {
        applyText(queue.shift());
      }
      scheduleNext();
    }, waitMs);
  };

  const enqueue = (rawMsg) => {
    if (stopped) return;
    const msg = String(rawMsg || "").trim();
    if (!msg) return;
    const lastQueued = queue.length ? queue[queue.length - 1] : displayed;
    if (msg === lastQueued) return;
    queue.push(msg);
    if (timer === null) {
      scheduleNext();
    }
  };

  const flushBeforeReply = async () => {
    if (stopped) return;
    if (queue.length || timer !== null) {
      await new Promise((resolve) => {
        idleWaiters.push(resolve);
      });
    }
    if (stopped) return;
    const holdLeft = Math.max(0, finalHoldMs - (Date.now() - shownAt));
    if (holdLeft > 0) {
      await new Promise((resolve) => {
        holdResolve = resolve;
        holdTimer = setTimeout(() => {
          holdTimer = null;
          holdResolve = null;
          resolve();
        }, holdLeft);
      });
    }
  };

  const stop = () => {
    stopped = true;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (holdTimer !== null) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
    if (holdResolve) {
      const res = holdResolve;
      holdResolve = null;
      res();
    }
    queue.length = 0;
    resolveIdle();
  };

  return { enqueue, flushBeforeReply, stop };
}

async function handleSendChat() {
  if (isSending || !invokeFn) return;
  const inp = document.getElementById("ai-chat-input");
  const text = String(inp?.value || "").trim();
  if (!text) return;

  if (inp) {
    inp.value = "";
    autoResizeChatInput(inp);
  }
  chatMessages.push({ role: "user", content: text });
  liveProgressText = "Menghubungi AI & memahami permintaan...";
  const pacer = createLiveProgressPacer(liveProgressText);
  isSending = true;
  renderAiMessages();

  let unlistenProgress = null;
  try {
    const listenFn = typeof window !== "undefined" ? window.__TAURI__?.event?.listen : null;
    if (typeof listenFn === "function") {
      try {
        unlistenProgress = await listenFn("ai-progress", (ev) => {
          if (!isSending) return;
          pacer.enqueue(ev?.payload?.message);
        });
      } catch {
        unlistenProgress = null;
      }
    }
    const payloadMsgs = chatMessages
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({ role: m.role, content: m.content }));
    const worksheetSnapshot = buildWorksheetSnapshot(state);
    const reply = await invokeFn("ai_chat_cmd", {
      messages: payloadMsgs,
      worksheetSnapshot,
    });
    await pacer.flushBeforeReply();
    const pendingActions = Array.isArray(reply?.pendingActions) ? reply.pendingActions : [];
    const toolLogs = Array.isArray(reply?.toolLogs) ? reply.toolLogs : [];
    chatMessages.push({
      role: "assistant",
      content: String(reply?.replyText ?? reply?.content ?? ""),
      model: String(reply?.model || aiStatus.modelId || ""),
      toolLogs,
      pendingActions,
      actionState: pendingActions.length ? "pending" : null,
      actionNote: "",
    });
  } catch (err) {
    chatMessages.push({
      role: "error",
      content: String(err || "Gagal menghubungi OpenRouter."),
    });
  } finally {
    pacer.stop();
    if (typeof unlistenProgress === "function") {
      try { unlistenProgress(); } catch {}
    }
    liveProgressText = "";
    isSending = false;
    renderAiMessages();
    const curInp = document.getElementById("ai-chat-input");
    if (curInp) {
      autoResizeChatInput(curInp);
      if (typeof curInp.focus === "function" && aiSidebarOpen) curInp.focus();
    }
  }
}

function wireAiPaneEvents(pane) {
  pane.querySelector("#ai-chat-close").onclick = () => setAiSidebarOpen(false);
  pane.querySelector("#ai-chat-settings").onclick = () => openAiSettingsModal();
  pane.querySelector("#ai-banner-setup").onclick = () => openAiSettingsModal();
  pane.querySelector("#ai-chat-clear").onclick = () => {
    if (isSending) return;
    chatMessages.length = 0;
    renderAiMessages();
  };
  const inp = pane.querySelector("#ai-chat-input");
  autoResizeChatInput(inp);
  inp.oninput = () => {
    autoResizeChatInput(inp);
    syncComposerState();
  };
  inp.onkeydown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setAiSidebarOpen(false);
      document.getElementById("grid-scroll")?.focus?.();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      e.stopPropagation();
      handleSendChat();
      return;
    }
    e.stopPropagation();
  };
  pane.querySelector("#ai-chat-send").onclick = () => handleSendChat();
}

export function renderAiSidebar() {
  const pane = ensureAiPaneElement();
  if (!pane) return;
  pane.style.width = `${aiSidebarWidth}px`;
  pane.classList?.toggle?.("hidden", !aiSidebarOpen);
  pane.setAttribute?.("aria-hidden", aiSidebarOpen ? "false" : "true");
  renderAiSidebarHeaderAndBanner();
  renderAiMessages();
}

export function initAiChatbot() {
  ensureAiPaneElement();
  renderAiSidebar();
  refreshAiStatus().catch(() => {});
}

function confirmResetAiConfig(onResetDone) {
  const runReset = async () => {
    if (!invokeFn) return;
    try {
      const st = await invokeFn("ai_reset_config_cmd");
      if (st) aiStatus = st;
      renderAiSidebarHeaderAndBanner();
      onUiSyncFn?.();
      onResetDone?.();
    } catch (err) {
      infoModalFn?.({ title: "AI Settings Error", message: String(err) });
    }
  };

  if (infoModalFn) {
    infoModalFn({
      title: "Reset Konfigurasi AI",
      type: "confirm",
      message: "Hapus password dan OpenRouter API Key yang tersimpan (ai_config.json)?",
      buttons: [
        { label: "Yes", primary: true, onClick: runReset },
        { label: "No" },
      ],
    });
  } else {
    runReset();
  }
}

export async function openAiSettingsModal() {
  if (!showModalFn || !invokeFn) return;
  await refreshAiStatus();

  let activePassword = "";
  let unlocked = null;
  let keyVisible = false;
  let showChangePw = false;

  showModalFn({
    title: "AI Configuration (OpenRouter)",
    width: "440px",
    bodyHtml: `<div id="ai-cfg-body" class="ai-cfg-panel"></div>`,
    buttons: [
      { label: "Close", onClick: () => closeModalFn?.() },
    ],
    onClose: () => {
      activePassword = "";
      unlocked = null;
      keyVisible = false;
      showChangePw = false;
    },
    onMount: (bd) => {
      const host = bd.querySelector("#ai-cfg-body");

      const setFeedback = (msg, kind = "info") => {
        const el = host.querySelector("#ai-cfg-feedback");
        if (!el) return;
        el.textContent = msg || "";
        el.className = `ai-cfg-feedback${msg ? ` is-${kind}` : " hidden"}`;
      };

      const renderView = () => {
        if (!aiStatus.hasPassword) {
          host.innerHTML = `
            <p class="ai-cfg-note">Buat password lokal terlebih dahulu untuk melindungi OpenRouter API Key Anda di <code>ai_config.json</code>.</p>
            <div class="ai-cfg-field">
              <label for="ai-pw-new">Password Baru (min. 4 karakter)</label>
              <input id="ai-pw-new" type="password" autocomplete="new-password" />
            </div>
            <div class="ai-cfg-field">
              <label for="ai-pw-confirm">Konfirmasi Password</label>
              <input id="ai-pw-confirm" type="password" autocomplete="new-password" />
            </div>
            <div id="ai-cfg-feedback" class="ai-cfg-feedback hidden"></div>
            <div class="ai-cfg-btn-row">
              <button type="button" id="ai-pw-create" class="btn-primary">Buat Password</button>
            </div>
          `;
          const pwInp = host.querySelector("#ai-pw-new");
          const cfmInp = host.querySelector("#ai-pw-confirm");
          const submitCreate = async () => {
            const p1 = pwInp.value;
            const p2 = cfmInp.value;
            if (p1.length < 4) { setFeedback("Password minimal 4 karakter.", "err"); return; }
            if (p1 !== p2) { setFeedback("Konfirmasi password tidak cocok.", "err"); return; }
            try {
              aiStatus = await invokeFn("ai_set_password_cmd", { newPassword: p1 });
              activePassword = p1;
              unlocked = await invokeFn("ai_unlock_config_cmd", { password: p1 });
              renderAiSidebarHeaderAndBanner();
              onUiSyncFn?.();
              renderView();
              setFeedback("Password dibuat. Silakan isi OpenRouter API Key.", "ok");
            } catch (err) {
              setFeedback(String(err), "err");
            }
          };
          host.querySelector("#ai-pw-create").onclick = submitCreate;
          [pwInp, cfmInp].forEach((el) => {
            el.onkeydown = (e) => {
              if (e.key === "Enter") { e.preventDefault(); submitCreate(); }
            };
          });
          pwInp.focus();
          return;
        }

        if (!unlocked) {
          host.innerHTML = `
            <div class="ai-cfg-status-card">
              <span>Status API Key: <strong>${aiStatus.hasApiKey ? "Tersimpan (terkunci)" : "Belum diatur"}</strong></span>
              <span>Model aktif: <code>${escHtml(aiStatus.modelId)}</code></span>
            </div>
            <div class="ai-cfg-field">
              <label for="ai-pw-unlock">Masukkan Password untuk Membuka Pengaturan</label>
              <input id="ai-pw-unlock" type="password" autocomplete="current-password" />
            </div>
            <div id="ai-cfg-feedback" class="ai-cfg-feedback hidden"></div>
            <div class="ai-cfg-btn-row ai-cfg-btn-split">
              <button type="button" id="ai-cfg-reset" class="ai-btn-danger">Reset Config</button>
              <button type="button" id="ai-pw-submit" class="btn-primary">Unlock</button>
            </div>
          `;
          const pwInp = host.querySelector("#ai-pw-unlock");
          const submitUnlock = async () => {
            const pw = pwInp.value;
            if (!pw) { setFeedback("Masukkan password terlebih dahulu.", "err"); return; }
            try {
              const cfg = await invokeFn("ai_unlock_config_cmd", { password: pw });
              activePassword = pw;
              unlocked = cfg;
              renderView();
            } catch (err) {
              setFeedback(String(err), "err");
              pwInp.select?.();
            }
          };
          host.querySelector("#ai-pw-submit").onclick = submitUnlock;
          host.querySelector("#ai-cfg-reset").onclick = () => {
            confirmResetAiConfig(() => {
              activePassword = "";
              unlocked = null;
              renderView();
              setFeedback("Konfigurasi AI berhasil direset.", "ok");
            });
          };
          pwInp.onkeydown = (e) => {
            if (e.key === "Enter") { e.preventDefault(); submitUnlock(); }
          };
          pwInp.focus();
          return;
        }

        host.innerHTML = `
          <div class="ai-cfg-field">
            <label for="ai-cfg-key">OpenRouter API Key</label>
            <div class="ai-cfg-key-row">
              <input id="ai-cfg-key" type="${keyVisible ? "text" : "password"}" autocomplete="off" value="${escHtml(unlocked.apiKey || "")}" placeholder="sk-or-v1-..." />
              <button type="button" id="ai-cfg-toggle-key">${keyVisible ? "Hide" : "Show"}</button>
            </div>
          </div>
          <div class="ai-cfg-field">
            <label for="ai-cfg-model">Model ID (OpenRouter)</label>
            <input id="ai-cfg-model" type="text" value="${escHtml(unlocked.modelId || "deepseek/deepseek-v4.1-flash")}" placeholder="deepseek/deepseek-v4.1-flash" />
            <span class="ai-cfg-hint">Default: <code>deepseek/deepseek-v4.1-flash</code> (dapat diganti ke model OpenRouter mana pun).</span>
          </div>
          <div id="ai-cfg-feedback" class="ai-cfg-feedback hidden"></div>
          <div class="ai-cfg-btn-row">
            <button type="button" id="ai-cfg-test">Test Connection</button>
            <button type="button" id="ai-cfg-save" class="btn-primary">Save</button>
          </div>
          <div class="ai-cfg-divider"></div>
          <div class="ai-cfg-btn-row ai-cfg-btn-split">
            <button type="button" id="ai-cpw-toggle">Change Password</button>
            <button type="button" id="ai-cfg-reset" class="ai-btn-danger">Reset Config</button>
          </div>
          <div id="ai-cpw-box" class="ai-cpw-box${showChangePw ? "" : " hidden"}">
            <div class="ai-cfg-field">
              <label for="ai-cpw-new">Password Baru</label>
              <input id="ai-cpw-new" type="password" autocomplete="new-password" />
            </div>
            <div class="ai-cfg-field">
              <label for="ai-cpw-confirm">Konfirmasi Password Baru</label>
              <input id="ai-cpw-confirm" type="password" autocomplete="new-password" />
            </div>
            <div class="ai-cfg-btn-row">
              <button type="button" id="ai-cpw-save" class="btn-primary">Simpan Password</button>
            </div>
          </div>
        `;

        const keyInp = host.querySelector("#ai-cfg-key");
        const modelInp = host.querySelector("#ai-cfg-model");
        const testBtn = host.querySelector("#ai-cfg-test");
        const syncDraft = () => {
          unlocked = {
            ...unlocked,
            apiKey: keyInp.value,
            modelId: modelInp.value,
          };
        };

        host.querySelector("#ai-cfg-toggle-key").onclick = () => {
          syncDraft();
          keyVisible = !keyVisible;
          renderView();
        };

        testBtn.onclick = async () => {
          syncDraft();
          testBtn.disabled = true;
          setFeedback("Menguji koneksi ke OpenRouter...", "info");
          try {
            const res = await invokeFn("ai_test_connection_cmd", {
              password: activePassword,
              apiKey: keyInp.value.trim(),
              modelId: modelInp.value.trim(),
            });
            setFeedback(res?.message || "Koneksi berhasil! Terhubung ke OpenRouter.", "ok");
          } catch (err) {
            setFeedback(String(err), "err");
          } finally {
            testBtn.disabled = false;
          }
        };

        host.querySelector("#ai-cfg-save").onclick = async () => {
          syncDraft();
          try {
            aiStatus = await invokeFn("ai_save_config_cmd", {
              password: activePassword,
              apiKey: keyInp.value.trim(),
              modelId: modelInp.value.trim(),
            });
            unlocked.modelId = aiStatus.modelId;
            unlocked.apiKey = keyInp.value.trim();
            renderAiSidebarHeaderAndBanner();
            onUiSyncFn?.();
            setFeedback("Konfigurasi AI tersimpan.", "ok");
          } catch (err) {
            setFeedback(String(err), "err");
          }
        };

        host.querySelector("#ai-cpw-toggle").onclick = () => {
          syncDraft();
          showChangePw = !showChangePw;
          renderView();
        };

        host.querySelector("#ai-cpw-save").onclick = async () => {
          const np1 = host.querySelector("#ai-cpw-new").value;
          const np2 = host.querySelector("#ai-cpw-confirm").value;
          if (np1.length < 4) { setFeedback("Password baru minimal 4 karakter.", "err"); return; }
          if (np1 !== np2) { setFeedback("Konfirmasi password baru tidak cocok.", "err"); return; }
          try {
            aiStatus = await invokeFn("ai_set_password_cmd", {
              currentPassword: activePassword,
              newPassword: np1,
            });
            activePassword = np1;
            showChangePw = false;
            renderView();
            setFeedback("Password berhasil diperbarui.", "ok");
          } catch (err) {
            setFeedback(String(err), "err");
          }
        };

        host.querySelector("#ai-cfg-reset").onclick = () => {
          confirmResetAiConfig(() => {
            activePassword = "";
            unlocked = null;
            showChangePw = false;
            renderView();
            setFeedback("Konfigurasi AI berhasil direset.", "ok");
          });
        };

        keyInp.focus();
      };

      renderView();
    },
  });
}
