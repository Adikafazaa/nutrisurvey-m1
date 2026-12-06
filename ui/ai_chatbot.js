import { state, formatNative } from "./state.js";
import { ICONS } from "./icons.js";

export const AI_WIDTH_STORAGE_KEY = "nutrisurvey_m1_ai_width";
export const AI_MIN_WIDTH = 260;
export const AI_MAX_WIDTH = 560;
export const AI_DEFAULT_WIDTH = 310;
export const AI_INPUT_MAX_HEIGHT = 140;

let invokeFn = typeof window !== "undefined" ? window.__TAURI__?.core?.invoke : null;
let showModalFn = null;
let closeModalFn = null;
let infoModalFn = null;
let onToggleSidebarFn = null;
let onResizeSidebarFn = null;
let onUiSyncFn = null;

let aiSidebarOpen = false;
let includeContext = true;
let isSending = false;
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
  if ("onUiSync" in opts) onUiSyncFn = opts.onUiSync || null;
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
        const ths = aligns
          .map((al, ci) => `<th class="ai-align-${al}">${applyInlineMarkdown(headerCells[ci] || "")}</th>`)
          .join("");
        const trs = bodyRows
          .map((cells) => {
            const tds = aligns
              .map((al, ci) => `<td class="ai-align-${al}">${applyInlineMarkdown(cells[ci] || "")}</td>`)
              .join("");
            return `<tr>${tds}</tr>`;
          })
          .join("");
        htmlParts.push(`<div class="ai-table-wrap"><table class="ai-table"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>`);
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

export function buildNutritionContextSummary(curState = state, analysisOverride = null) {
  if (!curState?.loaded) return "";
  const lines = [];
  const fileLabel = curState.currentFilePath ? String(curState.currentFilePath) : "(Unsaved record)";
  const days = Math.max(1, Number(curState.days) || 1);
  const recName = String(curState.recFile || "dge2000").replace(/\.rcd$/i, "").toUpperCase();
  const energyUnit = curState.kcal ? "kcal" : "kJ";

  lines.push(`File: ${fileLabel}`);
  lines.push(`Days: ${days} | Standard: ${recName} | Energy unit: ${energyUnit}`);

  const foodRows = (curState.rows || []).filter((r) => r && r.kind === "food" && String(r.code || "").trim());
  if (foodRows.length) {
    lines.push(`Foods (${foodRows.length} items):`);
    const maxItems = 60;
    for (let i = 0; i < Math.min(foodRows.length, maxItems); i++) {
      const f = foodRows[i];
      const meal = f.meal || "BREAKFAST";
      const amt = f.gramsText && String(f.gramsText).trim()
        ? String(f.gramsText).trim()
        : formatNative(f.grams || 0, 1);
      lines.push(`- [${meal}] ${String(f.name || f.code).trim()} (${amt} g)`);
    }
    if (foodRows.length > maxItems) {
      lines.push(`- ... (${foodRows.length - maxItems} more items)`);
    }
  } else {
    lines.push("Foods: (none)");
  }

  const analysis = analysisOverride || curState.workspaceResult?.analysis;
  if (analysis) {
    const mp = analysis.macroPct || {};
    if (
      Number.isFinite(mp.protein) ||
      Number.isFinite(mp.fat) ||
      Number.isFinite(mp.carb)
    ) {
      lines.push(
        `Macro energy %: Protein ${Math.round(mp.protein || 0)}%, Fat ${Math.round(mp.fat || 0)}%, Carb ${Math.round(mp.carb || 0)}%` +
          ((mp.alcohol || 0) > 0.05 ? `, Alcohol ${Math.round(mp.alcohol)}%` : "")
      );
    }
    const rows = Array.isArray(analysis.rows) ? analysis.rows : [];
    if (rows.length) {
      lines.push("Daily Nutrient Summary:");
      for (const r of rows) {
        if (!r || !String(r.name || "").trim()) continue;
        if (r.unavailable) {
          lines.push(`- ${r.name}: -`);
          continue;
        }
        const dec = Number.isInteger(r.decimals) ? r.decimals : 1;
        const amtStr = formatNative(r.amount ?? 0, dec);
        const unit = r.unit ? ` ${r.unit}` : "";
        let recPart = "";
        if (r.recommended != null && Number(r.recommended) > 0) {
          const recStr = formatNative(r.recommended, dec);
          const pctStr = r.pctOfRec != null ? `${Math.round(r.pctOfRec)}%` : "-";
          recPart = ` / rec ${recStr}${unit} (${pctStr})`;
        }
        lines.push(`- ${r.name}: ${amtStr}${unit}${recPart}`);
      }
    }
  }
  return lines.join("\n");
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
        <label class="ai-ctx-toggle">
          <input type="checkbox" id="ai-include-ctx" checked />
          <span>Sertakan ringkasan gizi saat ini</span>
        </label>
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

function renderAiMessages() {
  const box = document.getElementById("ai-chat-messages");
  if (!box) return;
  if (!chatMessages.length && !isSending) {
    box.innerHTML = `
      <div class="ai-empty-state">
        <div class="ai-empty-icon">${ICONS.robot}</div>
        <div class="ai-empty-title">Asisten Gizi NutriSurvey-M1</div>
        <div class="ai-empty-desc">Diskusikan kecukupan energi, makro/mikronutrien, atau ide substitusi bahan makanan berdasarkan catatan makan aktif.</div>
      </div>
    `;
  } else {
    const parts = chatMessages.map((m) => {
      if (m.role === "user") {
        return `<div class="ai-msg ai-msg-user"><div class="ai-bubble">${escHtml(m.content).replace(/\r?\n/g, "<br/>")}</div></div>`;
      }
      if (m.role === "error") {
        return `<div class="ai-msg ai-msg-error"><div class="ai-bubble">${escHtml(m.content)}</div></div>`;
      }
      const modelTag = m.model ? `<div class="ai-msg-meta">${escHtml(shortModelName(m.model))}</div>` : "";
      return `<div class="ai-msg ai-msg-assistant">${modelTag}<div class="ai-bubble">${formatAssistantHtml(m.content)}</div></div>`;
    });
    if (isSending) {
      parts.push(`<div class="ai-msg ai-msg-assistant"><div class="ai-bubble ai-loading-bubble">Sedang menganalisis...</div></div>`);
    }
    box.innerHTML = parts.join("");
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

async function resolveContextSummaryForSend() {
  if (!includeContext || !state.loaded) return null;
  let analysisOverride = null;
  if (state.displayMode !== "TA" && invokeFn) {
    try {
      const wsTa = await invokeFn("compute_workspace", {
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
      if (wsTa?.analysis) analysisOverride = wsTa.analysis;
    } catch {}
  }
  return buildNutritionContextSummary(state, analysisOverride);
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
  isSending = true;
  renderAiMessages();

  try {
    const nutritionSummary = await resolveContextSummaryForSend();
    const payloadMsgs = chatMessages
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => ({ role: m.role, content: m.content }));
    const reply = await invokeFn("ai_chat_cmd", {
      messages: payloadMsgs,
      includeContext,
      nutritionSummary,
    });
    chatMessages.push({
      role: "assistant",
      content: String(reply?.content || ""),
      model: String(reply?.model || aiStatus.modelId || ""),
    });
  } catch (err) {
    chatMessages.push({
      role: "error",
      content: String(err || "Gagal menghubungi OpenRouter."),
    });
  } finally {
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
  const ctxChk = pane.querySelector("#ai-include-ctx");
  ctxChk.checked = includeContext;
  ctxChk.onchange = () => {
    includeContext = Boolean(ctxChk.checked);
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
