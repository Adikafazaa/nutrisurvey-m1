import { state, FOOD_GROUPS, commitMutation, savePrefs, roundHalfEven, formatNative, parseNativeFloat } from "./state.js";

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

export function showModal({ title, width = "640px", footerAlign = "end", hideCloseX = false, bodyHtml, buttons = [], onMount, onClose }) {
  const root = document.getElementById("modal-root");
  const bd = document.createElement("div");
  bd.className = "modal-backdrop";
  bd.style.zIndex = String(300 + root.childElementCount * 10);
  const fCls = footerAlign === "center" ? " modal-footer-center" : footerAlign === "between" ? " modal-footer-between" : "";
  bd.innerHTML = `
    <div class="ns-modal" style="width:${width}">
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

function formatStatPair(stats, ni, usePortionScale = false) {
  const fmt = (raw) => {
    if (raw == null || raw < 0) return "0.0";
    const v = ni === 0 && state.kcal ? raw / 4.184 : raw;
    return v >= 10 ? v.toFixed(0) : v.toFixed(1);
  };
  const maxIdx = usePortionScale && (stats?.length ?? 0) >= 4 ? 2 : 0;
  return [fmt(stats?.[maxIdx]), fmt(stats?.[maxIdx + 1])];
}

export function openGeneratedRtfPublic(sections, customPath) { return openGeneratedRtf(sections, customPath); }

function buildRtfSections(sections) {
  const escRtf = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/[{}]/g, (m) => `\\${m}`);
  const lines = ["{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Arial;}{\\f1 Courier New;}}"];
  for (const sec of sections) {
    if (sec.title) lines.push(`\\f0\\fs22\\b ${escRtf(sec.title)}\\b0\\par`);
    if (sec.subtitle) lines.push(`\\f0\\fs18 ${escRtf(sec.subtitle)}\\par`);
    if (sec.headers?.length) lines.push(`\\f1\\fs18\\b ${sec.headers.map(escRtf).join("\\tab ")}\\b0\\par`);
    for (const r of sec.rows || []) {
      lines.push(`\\f1\\fs18 ${r.map(escRtf).join("\\tab ")}\\par`);
    }
    lines.push("\\par");
  }
  lines.push("}");
  return lines.join("\r\n");
}

async function openGeneratedRtf(sections, customPath) {
  try {
    const content = buildRtfSections(sections);
    await invoke("write_and_open_rtf", {
      path: customPath || state.printoutPath || "noname.rtf",
      content,
    });
    return true;
  } catch (err) {
    openMessageModal({ title: "RTF Output Error", message: String(err) });
    return false;
  }
}

// 0. Native System Sub-Modals (InputBox 276x131 & TMessageForm 321x194)
export function openInputBoxModal({ title, prompt, value = "", type = "text", onOk }) {
  showModal({
    title,
    width: "310px",
    footerAlign: "center",
    bodyHtml: `
      <div class="field">
        <label>${esc(prompt)}</label>
        <input id="ib-val" type="${type}" value="${esc(value)}" />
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

export function openMessageModal({ title = "Information", message, buttons }) {
  const btns = (buttons || [{ label: "OK", primary: true }]).map((b) => ({
    label: b.label,
    primary: b.primary,
    onClick: () => { closeModal(); b.onClick?.(); },
  }));
  showModal({
    title,
    width: "350px",
    footerAlign: "center",
    bodyHtml: `<div style="line-height:1.5;white-space:pre-line">${esc(message)}</div>`,
    buttons: btns,
  });
}

// Inline Overlay ListBox2 + BitBtn1: Recipe composition (Spec 5.5 A)
export async function openRecipeCompositionModal(code) {
  document.querySelector(".inline-recipe-overlay")?.remove();
  const rec = await invoke("get_recipe_composition", { code });
  if (!rec) {
    openMessageModal({ title: "Recipe composition", message: `No composition entry found for ${code} in rezepte.dat.` });
    return;
  }
  const pane = document.getElementById("grid-pane");
  if (!pane) return;
  const ov = document.createElement("div");
  ov.className = "inline-recipe-overlay";
  const lines = [
    `Recipe: ${rec.name} (${rec.yieldGrams.toFixed(0)} g)`,
    ...rec.ingredients.map((i) => `${String(i.grams.toFixed(1)).padStart(6, " ")} g  ${i.name}`),
  ];
  ov.innerHTML = `
    <div class="inline-recipe-list">${esc(lines.join("\n"))}</div>
    <div style="display:flex;justify-content:flex-end">
      <button type="button" id="lb2-ok" class="btn-primary" style="width:75px">OK</button>
    </div>`;
  const closeOv = () => { ov.remove(); document.getElementById("grid-scroll")?.focus(); };
  ov.querySelector("#lb2-ok").onclick = closeOv;
  ov.onkeydown = (e) => { if (e.key === "Escape") { e.stopPropagation(); closeOv(); } };
  pane.appendChild(ov);
  ov.querySelector("#lb2-ok").focus();
}

// 1. TLebensmittelwahl (Food selection — 745x520 native toolbar: Fix + Sort + dynamic Picture)
export async function openFoodSelectModal({ initialQuery = "", groupPrefix = "", targetRow = state.activeCell.row, preloadedHits = null, onPickFood = null } = {}) {
  let fixedFoodCol = false;
  let sortCol = "none";
  let queryText = initialQuery;
  let hits = Array.isArray(preloadedHits) ? preloadedHits : [];
  let selectedIdx = 0;
  const colsMeta = state.displayIndices
    .map((ni) => state.meta[ni])
    .filter((m) => m && m.name.trim());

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
      <div class="modal-scroll" style="max-height:60vh" tabindex="0"><table class="modal-table" id="fs-table"><thead><tr>
        <th data-fcol="0">BLS</th><th data-fcol="1" class="num">No.</th><th data-fcol="2">Food</th><th>Synonyms</th>
        ${colsMeta.map((m, k) => `<th class="num">${esc(k === 0 && m.index === 0 ? `energy ${unitEnergyLabel()}` : `${m.short_name}${m.unit ? ` ${m.unit}` : ""}`)}</th>`).join("")}
      </tr></thead><tbody id="fs-tbody"></tbody></table></div>`,
    onMount: async (bd) => {
      const fixBtn = bd.querySelector("#fs-fix");
      const sortBtn = bd.querySelector("#fs-sort");
      const picBtn = bd.querySelector("#fs-pic");
      const lblEl = bd.querySelector("#fs-filter-lbl");
      const tb = bd.querySelector("#fs-tbody");
      const modalBox = bd.querySelector(".ns-modal");

      const updateStickyCols = () => {
        const ths = bd.querySelectorAll("#fs-table thead th[data-fcol]");
        const offsets = [0, ths[0]?.offsetWidth || 68, (ths[0]?.offsetWidth || 68) + (ths[1]?.offsetWidth || 44)];
        ths.forEach((th, idx) => {
          th.classList.toggle("sticky-col", fixedFoodCol);
          th.style.left = fixedFoodCol ? `${offsets[idx]}px` : "";
        });
        tb.querySelectorAll("tr").forEach((tr) => {
          [0, 1, 2].forEach((idx) => {
            const td = tr.children[idx];
            if (!td) return;
            td.classList.toggle("sticky-col", fixedFoodCol);
            td.style.left = fixedFoodCol ? `${offsets[idx]}px` : "";
          });
        });
      };

      const renderRows = () => {
        const gMatch = (state.groups || FOOD_GROUPS).find(([p]) => p === groupPrefix);
        lblEl.textContent = `${queryText ? `Filter: "${queryText}"` : groupPrefix ? `Group: (${groupPrefix}) ${gMatch ? gMatch[1] : ""}` : "All foods"} · ${hits.length} items`;
        tb.innerHTML = "";
        if (!hits.length) {
          picBtn.classList.add("hidden");
          tb.innerHTML = `<tr><td colspan="${4 + colsMeta.length}" style="text-align:center;color:var(--muted)">No food found! Please try less letters, no capitals or different writing.</td></tr>`;
          return;
        }
        picBtn.classList.toggle("hidden", !hits[selectedIdx]);
        hits.forEach((h, i) => {
          const tr = document.createElement("tr");
          if (i === selectedIdx) tr.classList.add("selected");
          const valsHtml = (h.extraValues || [])
            .map((v) => `<td class="num">${v != null ? formatNative(v, 1) : "—"}</td>`)
            .join("");
          tr.innerHTML = `<td><code>${h.code}</code></td><td class="num">${h.rowNo}</td><td>${esc(h.name)}</td><td></td>${valsHtml}`;
          tr.onclick = () => { selectedIdx = i; renderRows(); };
          tr.ondblclick = () => pickHit(h);
          tb.appendChild(tr);
        });
        updateStickyCols();
        tb.children[selectedIdx]?.scrollIntoView({ block: "nearest" });
      };

      const refresh = async () => {
        hits = await invoke("search_foods_advanced_cmd", {
          query: queryText,
          groupPrefixes: groupPrefix ? [groupPrefix] : [],
          criteria: [],
          useNormalPortion: false,
          kcal: state.kcal,
          displayIndices: colsMeta.map((m) => m.index),
          sortMode: sortCol,
          limit: 1500,
        });
        selectedIdx = 0;
        renderRows();
      };

      sortBtn.onclick = () => {
        sortCol = sortCol === "none" ? "name" : sortCol === "name" ? "energy" : "none";
        sortBtn.textContent = sortCol === "none" ? "Sort" : `Sort (${sortCol})`;
        refresh();
      };
      fixBtn.onclick = () => {
        fixedFoodCol = !fixedFoodCol;
        fixBtn.textContent = fixedFoodCol ? "Unfix" : "Fix";
        updateStickyCols();
      };
      picBtn.onclick = () => {
        const cur = hits[selectedIdx];
        if (cur) openMessageModal({ title: "LM_bild", message: `${cur.code} — ${cur.name}\n(No local bitmap file found in ${state.dataDir})` });
      };
      modalBox.tabIndex = -1;
      modalBox.onkeydown = (e) => {
        if (e.key === "ArrowDown") { e.preventDefault(); if (hits.length) { selectedIdx = Math.min(hits.length - 1, selectedIdx + 1); renderRows(); } }
        else if (e.key === "ArrowUp") { e.preventDefault(); if (hits.length) { selectedIdx = Math.max(0, selectedIdx - 1); renderRows(); } }
        else if (e.key === "Enter" && hits[selectedIdx]) { e.preventDefault(); pickHit(hits[selectedIdx]); }
        else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
          e.preventDefault();
          const ch = e.key.toLowerCase();
          const nxt = hits.findIndex((h, idx) => idx > selectedIdx && h.name.toLowerCase().startsWith(ch));
          const wrap = nxt >= 0 ? nxt : hits.findIndex((h) => h.name.toLowerCase().startsWith(ch));
          if (wrap >= 0) { selectedIdx = wrap; renderRows(); }
        }
      };
      if (preloadedHits) renderRows();
      else await refresh();
      modalBox.focus();
    },
  });

  function pickHit(h) {
    if (!h) return;
    closeModal();
    if (onPickFood) { onPickFood(h); return; }
    commitMutation((s) => {
      const defG = h.defaultPortionG > 0 ? h.defaultPortionG : 100;
      const curG = s.rows[targetRow]?.kind === "food" && s.rows[targetRow].grams > 0 ? s.rows[targetRow].grams : defG;
      const amtCol = document.querySelector('#grid-head th[data-key="amount"]')?.dataset.col;
      s.rows[targetRow] = { kind: "food", code: h.code, name: h.name, grams: curG, portion: "", gramsText: null, meal: s.rows[targetRow]?.meal || "BREAKFAST" };
      if (amtCol != null) s.activeCell = { row: targetRow, col: Number(amtCol) };
    });
  }
}

// 2. TPortionen (Selection of portions — 401x350 native split + TPortionSize sub-modal)
function openPortionPicturesModal() {
  const slots = Array.from({ length: 6 }, (_, i) => `
    <div class="portionsize-card">
      <div class="portionsize-slot">Portion ${i + 1}</div>
      <div class="portionsize-cap">Portion ${i + 1}</div>
    </div>`).join("");
  const thumbs = Array.from({ length: 10 }, () => `<div class="portionsize-thumb"></div>`).join("");
  showModal({
    title: "Portionsbilder",
    width: "617px",
    bodyHtml: `
      <div class="portionsize-layout">
        <div class="portionsize-main">${slots}</div>
        <div class="dlg-col">
          <div class="portionsize-thumbs">${thumbs}</div>
          <button type="button" id="ps-ok" class="btn-primary" style="margin-top:auto">OK</button>
        </div>
      </div>`,
    onMount: (bd) => {
      bd.querySelector("#ps-ok").onclick = closeModal;
    },
  });
}

export async function openPortionsModal(targetRow = state.activeCell.row) {
  const row = state.rows[targetRow];
  if (!row || row.kind !== "food") return;
  let foodMeta = state.workspaceResult?.selectedFood;
  if (!foodMeta || foodMeta.code !== row.code) {
    const res = await invoke("search_foods_advanced_cmd", {
      query: row.code, groupPrefixes: [], criteria: [], useNormalPortion: false, limit: 10,
    });
    const f = res.find((x) => x.code === row.code);
    foodMeta = f ? { code: f.code, name: f.name, defaultPortionG: f.defaultPortionG, portions: f.portions, kitchenWaste: f.kitchenWaste } : null;
  }
  const opts = [];
  if (foodMeta?.defaultPortionG > 0) opts.push({ label: "Standard portion:", grams: foodMeta.defaultPortionG });
  if (foodMeta?.portions?.length) opts.push(...foodMeta.portions);
  if (!opts.length) opts.push({ label: "100 g", grams: 100 });
  const wastePct = foodMeta?.kitchenWaste ?? 0;
  let sel = 0;
  const freqDisplayStyle = state.ffqMode ? "" : "display:none;";

  showModal({
    title: "Selection of portions",
    width: "460px",
    bodyHtml: `
      <div class="dlg-split">
        <div class="modal-scroll" style="flex:1;min-height:295px;max-height:330px" tabindex="1">
          <table class="modal-table"><thead><tr><th>Portion size</th><th class="num">  g</th></tr></thead>
          <tbody id="po-tbody"></tbody></table>
        </div>
        <div class="dlg-col" style="width:142px;flex-shrink:0">
          <div style="${freqDisplayStyle}margin-bottom:2px">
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
            <input id="po-other" type="text" tabindex="9" value="" placeholder="1" style="width:100%;text-align:right" />
            <button type="button" id="po-pic-btn" tabindex="2">Pictures</button>
            <button type="button" id="po-cancel" tabindex="3">Cancel</button>
            <button type="button" id="po-ok" class="btn-primary" tabindex="4">OK</button>
          </div>
        </div>
      </div>`,
    onMount: (bd) => {
      const tb = bd.querySelector("#po-tbody");
      const otherInp = bd.querySelector("#po-other");
      const freqDiv = () => state.ffqMode ? parseFloat(bd.querySelector('input[name="po-freq"]:checked')?.value || "1") : 1;
      const parseFactor = () => {
        const s = otherInp.value.trim().replace(",", ".");
        if (!s) return 1;
        if (s.includes("/")) {
          const [a, b] = s.split("/").map(Number);
          return a > 0 && b > 0 ? a / b : 1;
        }
        const n = parseNativeFloat(s);
        return !Number.isNaN(n) && n >= 0 ? n : 1;
      };
      const applyGrams = (rawG, factor = 1, portionName = "") => {
        const div = freqDiv();
        const g = div > 1 ? roundHalfEven(rawG / div) : roundHalfEven(rawG);
        if (Number.isNaN(g) || g < 0) return;
        const pTxt = div > 1 || !portionName ? "" : `${factor} ${portionName.replace(/:$/, "")}`;
        closeModal();
        commitMutation((s) => {
          s.rows[targetRow].grams = g;
          s.rows[targetRow].gramsText = null;
          s.rows[targetRow].portion = pTxt;
        });
      };
      const render = () => {
        tb.innerHTML = "";
        opts.forEach((o, i) => {
          const tr = document.createElement("tr");
          if (i === sel) tr.classList.add("selected");
          tr.innerHTML = `<td>${esc(o.label)}</td><td class="num">${Math.round(o.grams)}</td>`;
          tr.onclick = () => { sel = i; render(); };
          tr.ondblclick = () => applyGrams(o.grams, 1, o.label);
          tb.appendChild(tr);
        });
        const wtr = document.createElement("tr");
        wtr.innerHTML = `<td style="color:var(--muted)">Kitchen waste</td><td class="num" style="color:var(--muted)">${wastePct}</td>`;
        tb.appendChild(wtr);
      };
      render();
      bd.querySelectorAll("#po-factors button").forEach((b) => {
        b.onclick = () => {
          const f = parseInt(b.dataset.f, 10);
          applyGrams(opts[sel].grams * f, f, opts[sel].label);
        };
      });
      const applySelected = () => {
        const f = parseFactor();
        applyGrams(opts[sel].grams * f, f, opts[sel].label);
      };
      bd.querySelector("#po-other-btn").onclick = () => { otherInp.focus(); otherInp.select(); };
      bd.querySelector("#po-pic-btn").onclick = openPortionPicturesModal;
      bd.querySelector("#po-cancel").onclick = closeModal;
      bd.querySelector("#po-ok").onclick = applySelected;

      const modalBox = bd.querySelector(".ns-modal");
      modalBox.tabIndex = -1;
      modalBox.focus();
      modalBox.onkeydown = (e) => {
        if (bd.contains(document.activeElement) && document.activeElement.id === "po-other") {
          if (e.key === "Enter") { e.preventDefault(); applySelected(); }
          return;
        }
        if (e.key >= "1" && e.key <= "9") {
          e.preventDefault();
          const f = parseInt(e.key, 10);
          applyGrams(opts[sel].grams * f, f, opts[sel].label);
        }
        else if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(opts.length - 1, sel + 1); render(); }
        else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(0, sel - 1); render(); }
        else if (e.key === "Enter") { e.preventDefault(); applySelected(); }
      };
    },
  });
}

// 3. TUberschriften (Headings — 321x169 native left ListBox + right vertical OK / Cancel)
export function openHeadingsModal(targetRow = state.activeCell.row) {
  let sel = 0;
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
        const h = txt.trim();
        if (!h) return;
        closeModal();
        commitMutation((s) => { s.rows[targetRow] = { kind: "heading", code: "", name: h, grams: 0, portion: "", gramsText: null, meal: h }; });
      };
      const render = () => {
        tb.innerHTML = "";
        state.headings.forEach((h, i) => {
          const tr = document.createElement("tr");
          if (i === sel) tr.classList.add("selected");
          tr.innerHTML = `<td>${esc(h)}</td>`;
          tr.onclick = () => { sel = i; render(); };
          tr.ondblclick = () => apply(h);
          tb.appendChild(tr);
        });
      };
      render();
      bd.querySelector("#hd-ok").onclick = () => apply(state.headings[sel] || "BREAKFAST");
      bd.querySelector("#hd-cancel").onclick = closeModal;
    },
  });
}

// 4. TSearch (Food search — 634x496 native 2-col: Left 24 Food Groups + 2 CheckBoxes, Right Criteria Grid + Amount TrackBar1)
export function openFoodSearchModal() {
  const validMeta = state.meta.filter((m) => m.name.trim());
  const selectedGroups = new Set();
  const criteriaState = new Map(); // ni -> { op: "", amount: "" }
  let activeCritIdx = validMeta[0]?.index ?? 0;

  showModal({
    title: "Food search",
    width: "670px",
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
      { label: "Reset", left: true, tabindex: 9, onClick: (bd) => {
        selectedGroups.clear();
        criteriaState.clear();
        bd.querySelector("#ts-trackbar").value = "0";
        bd.querySelector("#ts-tb-val").textContent = "0";
        bd.querySelector("#ts-portion").checked = false;
        bd.querySelector("#ts-bygrp").checked = false;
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
      const tbBar = bd.querySelector("#ts-trackbar");
      const tbLbl = bd.querySelector("#ts-tb-val");
      const groups = state.groups?.length ? state.groups : FOOD_GROUPS;

      const renderGroups = () => {
        grpEl.innerHTML = "";
        groups.forEach(([pfx, nm]) => {
          const div = document.createElement("div");
          div.className = `cn-item${selectedGroups.has(pfx) ? " selected" : ""}`;
          div.innerHTML = `<span>(${pfx}) ${esc(nm)}</span>`;
          div.onclick = () => {
            if (selectedGroups.has(pfx)) selectedGroups.delete(pfx);
            else selectedGroups.add(pfx);
            renderGroups();
          };
          grpEl.appendChild(div);
        });
      };

      const renderCriteria = () => {
        tbEl.innerHTML = "";
        const useP = portionEl.checked;
        validMeta.forEach((m) => {
          const st = criteriaState.get(m.index) || { op: "", amount: "" };
          const [maxTxt, meanTxt] = formatStatPair(state.nutrientStats[m.index], m.index, useP);
          const unit = m.index === 0 ? unitEnergyLabel() : m.unit;
          const tr = document.createElement("tr");
          tr.dataset.ni = String(m.index);
          if ((st.op && st.amount !== "") || m.index === activeCritIdx) tr.classList.add("selected");
          tr.innerHTML = `
            <td>${esc(m.short_name)}${unit ? ` <span style="color:var(--muted)">(${esc(unit)})</span>` : ""}</td>
            <td class="num">${maxTxt}</td>
            <td class="num">${meanTxt}</td>
            <td><select class="ts-op" style="width:68px">
              <option value=""></option>
              <option value=">" ${st.op === ">" ? "selected" : ""}>&gt;</option>
              <option value="<" ${st.op === "<" ? "selected" : ""}>&lt;</option>
              <option value="=" ${st.op === "=" ? "selected" : ""}>=</option>
              <option value="density" ${st.op === "density" ? "selected" : ""}>Density</option>
            </select></td>
            <td class="num"><input class="ts-amt" type="number" step="0.1" value="${esc(st.amount)}" style="width:66px;text-align:right" /></td>`;
          const opSel = tr.querySelector(".ts-op");
          const amtInp = tr.querySelector(".ts-amt");
          tr.onfocus = tr.onclick = () => { activeCritIdx = m.index; };
          opSel.onchange = () => {
            activeCritIdx = m.index;
            if (opSel.value === "=") {
              openInputBoxModal({
                title: "Amount",
                prompt: "Please enter the amount of the nutrient",
                type: "number",
                value: amtInp.value || "0",
                onOk: (val) => {
                  amtInp.value = val;
                  criteriaState.set(m.index, { op: "=", amount: val });
                  tbBar.value = String(Math.min(10000, Math.max(0, Math.round(parseFloat(val) || 0))));
                  tbLbl.textContent = val || "0";
                },
              });
            }
            criteriaState.set(m.index, { op: opSel.value, amount: amtInp.value });
          };
          amtInp.oninput = () => {
            activeCritIdx = m.index;
            if (amtInp.value !== "" && !opSel.value) opSel.value = ">";
            criteriaState.set(m.index, { op: opSel.value, amount: amtInp.value });
          };
          tbEl.appendChild(tr);
        });
      };

      tbBar.oninput = () => {
        const v = tbBar.value;
        tbLbl.textContent = v;
        const tr = tbEl.querySelector(`tr[data-ni="${activeCritIdx}"]`);
        if (tr) {
          const opSel = tr.querySelector(".ts-op");
          const amtInp = tr.querySelector(".ts-amt");
          if (!opSel.value) opSel.value = ">";
          amtInp.value = v;
          criteriaState.set(activeCritIdx, { op: opSel.value, amount: v });
        }
      };
      portionEl.onchange = renderCriteria;
      bd.addEventListener("ts-rerender", () => { renderGroups(); renderCriteria(); });
      bd.addEventListener("ts-run", async () => {
        const criteria = [];
        criteriaState.forEach((v, ni) => {
          const val = parseNativeFloat(v.amount);
          if (v.op && !Number.isNaN(val)) criteria.push({ nutrientIndex: ni, op: v.op, value: val });
        });
        const sortByGroup = bd.querySelector("#ts-bygrp").checked;
        const hits = await invoke("search_foods_advanced_cmd", {
          query: "",
          groupPrefixes: Array.from(selectedGroups),
          criteria,
          useNormalPortion: portionEl.checked,
          kcal: state.kcal,
          tolerancePct: 10.0,
          sortByGroup,
          limit: 500,
        });
        if (!hits.length) {
          openMessageModal({ title: "Information", message: "No food found! Please try less letters, no capitals or different writing." });
          return;
        }
        const rows = [];
        let lastGrp = "";
        hits.forEach((h) => {
          if (sortByGroup) {
            const g = (h.code || "?")[0].toUpperCase();
            if (g !== lastGrp) {
              lastGrp = g;
              const gInfo = groups.find(([p]) => p === g);
              rows.push(["", "", `(${g}) ${gInfo ? gInfo[1] : `Group ${g}`}`, "", "", "", ""]);
            }
          }
          const eVal = state.kcal ? h.energyKcal : h.energyKcal * 4.184;
          rows.push([String(h.rowNo), h.code, h.name, formatNative(eVal, 1), formatNative(h.proteinG, 1), formatNative(h.fatG, 1), formatNative(h.carbG, 1)]);
        });
        if (await openGeneratedRtf([{
          title: "Food search",
          subtitle: `${hits.length} matches${portionEl.checked ? " (normal portion)" : " (per 100 g)"}`,
          headers: ["No.", "Code", "Food", `energy ${unitEnergyLabel()}`, "Protein", "Fat", "Carb"],
          rows,
        }])) {
          closeModal();
        }
      });
      renderGroups();
      renderCriteria();
    },
  });
}

// 5. TGrafikFormN (Sorting food record for nutrient content — Title "Chart", 625x501)
export function openSortModal() {
  const nutOpts = state.displayIndices
    .map((idx) => state.meta[idx])
    .filter(Boolean)
    .map((m) => `<option value="${m.index}">${esc(m.name)}${m.index === 0 ? ` (${unitEnergyLabel()})` : m.unit ? ` (${esc(m.unit)})` : ""}</option>`)
    .join("");
  let eplPaths = [];
  let lastBars = [];
  let lastMeta = { name: "", unit: "" };

  showModal({
    title: "Chart",
    width: "700px",
    bodyHtml: `
      <div class="modal-scroll" style="height:290px;padding:8px" id="gn-plot"></div>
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
          <div id="gn-files" style="font-size:11px;color:var(--muted)">Current workspace food record</div>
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

      const refresh = async () => {
        const ni = parseInt(nutEl.value, 10);
        const byGroup = bd.querySelector('input[name="gn-mode"]:checked')?.value === "groups";
        const [bars, name, unit] = await invoke("compute_nutrient_sorting_cmd", {
          rows: state.rows,
          eplPaths,
          nutrientIndex: ni,
          byGroup,
          kcal: state.kcal,
          days: state.days,
        });
        lastBars = bars;
        lastMeta = { name, unit };
        if (!bars.length) {
          plotEl.innerHTML = `<div style="color:var(--muted);padding:16px">No contributing items for ${esc(name)}.</div>`;
          return;
        }
        const maxVal = Math.max(...bars.map((b) => b.amount), 1e-6);
        plotEl.innerHTML = bars.slice(0, 60).map((b) => `
          <div style="display:grid;grid-template-columns:190px minmax(0, 1fr) 110px;align-items:center;gap:8px;margin-bottom:4px;font-size:11.5px">
            <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(b.label)}">${esc(b.label)}</span>
            <div style="background:var(--surface-sub);height:13px;border-radius:3px;overflow:hidden">
              <div style="height:100%;width:${(b.amount / maxVal * 100).toFixed(1)}%;background:var(--accent)"></div>
            </div>
            <span style="text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap">${b.amount.toFixed(1)} ${esc(unit)} (${b.pctOfTotal.toFixed(0)}%)</span>
          </div>`).join("");
      };

      nutEl.onchange = refresh;
      bd.querySelectorAll('input[name="gn-mode"]').forEach((r) => { r.onchange = refresh; });
      bd.querySelector("#gn-pick").onclick = async () => {
        const chosen = await open({ multiple: true, filters: [{ name: "NutriSurvey Plan", extensions: ["epl"] }] });
        if (!chosen || (Array.isArray(chosen) && !chosen.length)) return;
        eplPaths = Array.isArray(chosen) ? chosen : [chosen];
        filesEl.textContent = eplPaths.map((p) => p.split(/[\\/]/).pop()).join(", ");
        clearBtn.style.display = "";
        refresh();
      };
      clearBtn.onclick = () => {
        eplPaths = [];
        filesEl.textContent = "Current workspace food record";
        clearBtn.style.display = "none";
        refresh();
      };
      bd.querySelector("#gn-clip").onclick = () => {
        const txt = [`Sorted for ${lastMeta.name} (${lastMeta.unit})`, ...lastBars.map((b) => `${b.label}\t${b.amount.toFixed(1)}\t${b.pctOfTotal.toFixed(1)}%`)].join("\n");
        navigator.clipboard?.writeText(txt).catch(() => {});
        openMessageModal({ title: "Clipboard", message: "The diagram is saved in the clipboard and can be integrated in another application." });
      };
      bd.querySelector("#gn-print").onclick = () => window.print();
      bd.querySelector("#gn-close").onclick = closeModal;
      refresh();
    },
  });
}

// 6. TOptionen (Options — 510x384 native 4 GroupBoxes layout, Reset bottom-left, Label Template for MS-Word)
export async function openOptionsModal(onApply) {
  let p1 = state.printNutrientIndices[0] ?? 0;
  let p2 = state.printNutrientIndices[1] ?? 4;
  let dotFiles = ["template.dot"];
  try {
    dotFiles = await invoke("list_template_dots");
  } catch {}
  const validMeta = state.meta.filter((m) => m.name.trim());
  const nutOpts = validMeta.map((m) => `<option value="${m.index}">${esc(m.short_name)}</option>`).join("");
  const nameOf = (idx) => (idx != null && idx >= 0 && state.meta[idx]?.name?.trim()) ? state.meta[idx].short_name : "none";

  showModal({
    title: "Options",
    width: "540px",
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
            <input id="op-dot" type="text" tabindex="2" value="${esc(state.printoutTemplate)}" />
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
              <input id="op-p1-txt" type="text" readonly tabindex="-1" style="width:100%" value="${esc(nameOf(state.printNutrientIndices[0]))}" />
              <button type="button" id="op-no" tabindex="4" style="justify-self:start">no</button>
              <button type="button" id="op-set2" tabindex="7" style="padding:2px 0">&gt;</button>
              <input id="op-p2-txt" type="text" readonly tabindex="-1" style="width:100%" value="${esc(nameOf(state.printNutrientIndices[1]))}" />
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
      { label: "Reset", left: true, tabindex: 13, onClick: (bd) => {
        p1 = 0; p2 = 4;
        bd.querySelector("#op-p1-txt").value = nameOf(p1);
        bd.querySelector("#op-p2-txt").value = nameOf(p2);
        bd.querySelector('input[name="op-macro"][value="0"]').checked = true;
        bd.querySelector('input[name="op-unit"][value="kcal"]').checked = true;
        bd.querySelector("#op-portion-col").checked = false;
      }},
      { label: "Help", tabindex: 14, onClick: () => openHelpModal("contents", 20) },
      { label: "Cancel", tabindex: 15, onClick: closeModal },
      { label: "Save and Close", primary: true, tabindex: 16, onClick: (bd) => {
        state.printoutPath = bd.querySelector("#op-rtf").value || "noname.rtf";
        state.printoutTemplate = bd.querySelector("#op-dot").value || "template.dot";
        state.kcal = bd.querySelector('input[name="op-unit"]:checked')?.value === "kcal";
        state.use123058 = bd.querySelector('input[name="op-macro"]:checked')?.value === "1";
        state.showPortionCol = bd.querySelector("#op-portion-col").checked;
        state.printNutrientIndices = [p1, p2];
        savePrefs();
        closeModal();
        onApply?.();
      }},
    ],
    onMount: (bd) => {
      const pick = bd.querySelector("#op-pick");
      const dotList = bd.querySelector("#op-dot-list");
      const dotInp = bd.querySelector("#op-dot");
      const renderDots = () => {
        dotList.innerHTML = "";
        dotFiles.forEach((f) => {
          const d = document.createElement("div");
          if (dotInp.value.toLowerCase().endsWith(f.toLowerCase())) d.className = "selected";
          d.textContent = f;
          d.onclick = () => { dotInp.value = f; renderDots(); };
          dotList.appendChild(d);
        });
      };
      renderDots();
      bd.querySelector("#op-set1").onclick = () => { p1 = parseInt(pick.value, 10); bd.querySelector("#op-p1-txt").value = nameOf(p1); };
      bd.querySelector("#op-set2").onclick = () => { p2 = parseInt(pick.value, 10); bd.querySelector("#op-p2-txt").value = nameOf(p2); };
      bd.querySelector("#op-no").onclick = () => { p1 = -1; p2 = -1; bd.querySelector("#op-p1-txt").value = "none"; bd.querySelector("#op-p2-txt").value = "none"; };
    },
  });
}

// 7. TNaehrstoffwahl (Nutrient selection F3 — 1:1 Energy lock at pos 0, drop-left insert top, canonical Sort, editable presets, native TabOrder)
export function openChooseNutrientsModal(onApply) {
  let active = state.displayIndices.includes(0)
    ? [0, ...state.displayIndices.filter((x) => x !== 0)]
    : [0, ...state.displayIndices];
  let availOrder = state.meta.filter((m) => m.name.trim() && !active.includes(m.index)).map((m) => m.index);
  let availSelected = new Set(availOrder.length ? [availOrder[0]] : []);
  let selPos = 0;
  let dragSrc = null; // { side: "avail"|"sel", idx: number, pos?: number }
  const nutUnit = (m) => (m.index === 0 ? unitEnergyLabel() : m.unit);
  const matchedPreset = () => state.presets.findIndex(
    (p) => p.indices.length === active.length && p.indices.every((v, k) => v === active[k])
  );
  let activePresetIdx = matchedPreset();

  showModal({
    title: "Nutrient selection",
    width: "580px",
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
            ${state.presets.map((p, i) => `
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
      const clearDragMarks = () => {
        bd.querySelectorAll(".drag-over, .drag-over-after").forEach((el) => el.classList.remove("drag-over", "drag-over-after"));
        aEl.classList.remove("drag-target");
        sEl.classList.remove("drag-target");
      };
      const isDropAfter = (e, rect, src, targetPos) => {
        const rel = (e.clientY - rect.top) / Math.max(1, rect.height);
        if (src.side === "sel" && rel >= 0.45 && rel <= 0.55) return src.pos < targetPos;
        return rel > 0.5;
      };

      const render = () => {
        aEl.innerHTML = "";
        availOrder.forEach((idx, aIdx) => {
          const m = state.meta[idx];
          if (!m || !m.name.trim() || active.includes(idx)) return;
          const div = document.createElement("div");
          div.className = `cn-item${availSelected.has(idx) ? " selected" : ""}`;
          div.draggable = true;
          div.innerHTML = `<span>${esc(m.name)} (${esc(nutUnit(m))})</span>`;
          div.onclick = (e) => {
            if (!e.ctrlKey && !e.metaKey) availSelected.clear();
            availSelected.add(idx);
            div.dataset.aidx = String(aIdx);
            render();
          };
          div.ondragstart = (e) => {
            dragSrc = { side: "avail", idx: m.index };
            e.dataTransfer?.setData("text/plain", String(m.index));
          };
          div.ondragend = () => { dragSrc = null; clearDragMarks(); };
          aEl.appendChild(div);
        });

        sEl.innerHTML = "";
        active.forEach((idx, pos) => {
          const m = state.meta[idx];
          if (!m) return;
          const div = document.createElement("div");
          div.className = `cn-item${pos === selPos ? " selected" : ""}`;
          // Native AngezNst index 0 (energy) is locked in place and cannot be dragged out
          div.draggable = pos > 0;
          div.title = pos === 0 ? "energy is locked at position 1" : "";
          div.innerHTML = `<span>${esc(m.name)} (${esc(nutUnit(m))})</span>`;
          div.onclick = () => { selPos = pos; render(); };
          div.ondragstart = (e) => {
            if (pos === 0) { e.preventDefault(); return; }
            dragSrc = { side: "sel", idx, pos };
            e.dataTransfer?.setData("text/plain", String(idx));
          };
          div.ondragover = (e) => {
            if (!dragSrc) return;
            e.preventDefault();
            clearDragMarks();
            const after = pos === 0 ? true : isDropAfter(e, div.getBoundingClientRect(), dragSrc, pos);
            div.classList.add(after ? "drag-over-after" : "drag-over");
          };
          div.ondrop = (e) => {
            if (!dragSrc) return;
            e.preventDefault();
            e.stopPropagation();
            let rawTarget = pos === 0 ? 1 : (isDropAfter(e, div.getBoundingClientRect(), dragSrc, pos) ? pos + 1 : pos);
            rawTarget = Math.max(1, Math.min(active.length, rawTarget));
            if (dragSrc.side === "avail") {
              const moved = availSelected.has(dragSrc.idx)
                ? availOrder.filter((x) => availSelected.has(x))
                : [dragSrc.idx];
              const movedSet = new Set(moved);
              availOrder = availOrder.filter((x) => !movedSet.has(x));
              active.splice(rawTarget, 0, ...moved);
              availSelected.clear();
              selPos = rawTarget;
            } else if (dragSrc.side === "sel" && dragSrc.pos > 0) {
              const insertAt = Math.max(1, dragSrc.pos < rawTarget ? rawTarget - 1 : rawTarget);
              if (insertAt !== dragSrc.pos) {
                const [moved] = active.splice(dragSrc.pos, 1);
                active.splice(insertAt, 0, moved);
              }
              selPos = insertAt;
            }
            dragSrc = null;
            clearDragMarks();
            render();
          };
          div.ondragend = () => { dragSrc = null; clearDragMarks(); };
          sEl.appendChild(div);
        });
      };

      sEl.ondragover = (e) => { if (dragSrc) { e.preventDefault(); sEl.classList.add("drag-target"); } };
      sEl.ondrop = (e) => {
        if (!dragSrc) return;
        e.preventDefault();
        if (dragSrc.side === "avail") {
          const moved = availSelected.has(dragSrc.idx)
            ? availOrder.filter((x) => availSelected.has(x))
            : [dragSrc.idx];
          const movedSet = new Set(moved);
          availOrder = availOrder.filter((x) => !movedSet.has(x));
          active.push(...moved);
          availSelected.clear();
          selPos = active.length - 1;
        } else if (dragSrc.side === "sel" && dragSrc.pos > 0) {
          const [moved] = active.splice(dragSrc.pos, 1);
          active.push(moved);
          selPos = active.length - 1;
        }
        dragSrc = null;
        clearDragMarks();
        render();
      };

      // Dropping Selected -> Available inserts at index 0 of Available (blocking index 0 energy)
      aEl.ondragover = (e) => { if (dragSrc?.side === "sel" && dragSrc.pos > 0) { e.preventDefault(); aEl.classList.add("drag-target"); } };
      aEl.ondrop = (e) => {
        if (dragSrc?.side !== "sel" || dragSrc.pos === 0) return;
        e.preventDefault();
        const [removed] = active.splice(dragSrc.pos, 1);
        availOrder.unshift(removed);
        availSelected = new Set([removed]);
        selPos = Math.max(0, Math.min(selPos, active.length - 1));
        dragSrc = null;
        clearDragMarks();
        render();
      };

      sEl.onkeydown = (e) => {
        if (e.key === "ArrowDown") { e.preventDefault(); selPos = Math.min(active.length - 1, selPos + 1); render(); }
        else if (e.key === "ArrowUp") { e.preventDefault(); selPos = Math.max(0, selPos - 1); render(); }
      };

      bd.querySelectorAll('input[name="cn-pr"]').forEach((r) => {
        r.onchange = () => {
          activePresetIdx = parseInt(r.value, 10);
          active = [...state.presets[activePresetIdx].indices];
          if (!active.includes(0)) active.unshift(0);
          availOrder = state.meta.filter((m) => m.name.trim() && !active.includes(m.index)).map((m) => m.index);
          selPos = 0;
          render();
        };
      });
      // Native &Sort sorts BOTH lists according to canonical database index 1..224
      bd.querySelector("#cn-sort").onclick = () => {
        active.sort((a, b) => a - b);
        availOrder.sort((a, b) => a - b);
        selPos = 0;
        render();
      };
      bd.querySelector("#cn-reset").onclick = () => {
        activePresetIdx = 0;
        const std = state.presets[0]?.indices || active;
        active = [...std];
        availOrder = state.meta.filter((m) => m.name.trim() && !active.includes(m.index)).map((m) => m.index);
        const r0 = bd.querySelector('input[name="cn-pr"][value="0"]');
        if (r0) r0.checked = true;
        selPos = 0;
        render();
      };
      bd.querySelector("#cn-ok").onclick = () => {
        bd.querySelectorAll(".cn-view-edit").forEach((inp) => {
          const pi = parseInt(inp.dataset.pi, 10);
          if (state.presets[pi] && inp.value.trim()) state.presets[pi].name = inp.value.trim();
        });
        if (activePresetIdx >= 0 && state.presets[activePresetIdx]) {
          state.presets[activePresetIdx].indices = [...active];
        }
        state.displayIndices = active;
        savePrefs();
        closeModal();
        onApply?.();
      };
      bd.querySelector("#cn-cancel").onclick = closeModal;
      bd.querySelector("#cn-help").onclick = () => openHelpModal("contents", 21);
      render();
    },
  });
}

// 8. TEnergy (706x397 native 2-col layout) + Sub-Modal TGrafikFormG (686x473)
function openWeightDiagramModal(baseProfile, isGain) {
  let d1 = isGain ? 2500 : 1000;
  let d2 = isGain ? 3000 : 1500;
  let targetW = Math.round(isGain ? Math.max(baseProfile.weightKg + 5, 65) : Math.max(40, Math.min(baseProfile.weightKg - 5, 60)));
  let pal = baseProfile.palIndex <= 4 ? baseProfile.palIndex : 1;
  let sportIdx = baseProfile.activityChoices?.[0] >= 0 ? baseProfile.activityChoices[0] : 0;
  let sportMin = 0;
  let lastSummary = "";

  const actOpts = state.activities.map((a, idx) => `<option value="${idx}">[${a[0]}] ${esc(a[1])}</option>`).join("");

  showModal({
    title: "Chart",
    width: "700px",
    bodyHtml: `
      <div id="gg-summary" style="font-size:11.5px;color:var(--muted)"></div>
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
            <div class="dlg-col" style="flex:1;min-width:0">
              <select id="gg-sport" class="en-act-sel" style="width:100%">${actOpts || `<option value="0">[20] Sport</option>`}</select>
              <div class="flex-row" style="justify-content:flex-end;flex-wrap:nowrap;gap:6px">
                <div style="width:74px">${spinInputHtml(`id="gg-smin" type="number" min="0" max="1440" step="1" value="0"`)}</div>
                <span style="font-size:11.5px;color:var(--muted)">min</span>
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
      const sumEl = bd.querySelector("#gg-summary");

      const redraw = async () => {
        d1 = Math.max(100, Math.min(10000, parseFloat(bd.querySelector("#gg-d1").value) || d1));
        d2 = Math.max(100, Math.min(10000, parseFloat(bd.querySelector("#gg-d2").value) || d2));
        targetW = Math.max(1, Math.min(500, parseFloat(bd.querySelector("#gg-tw").value) || targetW));
        pal = parseInt(bd.querySelector('input[name="gg-pal"]:checked')?.value || String(pal), 10);
        sportIdx = parseInt(sportEl.value || "0", 10);
        sportMin = Math.max(0, Math.min(1440, parseFloat(bd.querySelector("#gg-smin").value) || 0));
        const sportRate = state.activities[sportIdx]?.[0] ?? 20;

        const sim = await invoke("simulate_weight_curve_cmd", {
          input: {
            profile: {
              sex: baseProfile.sex,
              age: baseProfile.age,
              heightCm: baseProfile.heightCm,
              weightKg: baseProfile.weightKg,
              palIndex: pal,
              activityRates: sportMin > 0 ? [sportRate] : [],
              activityMinutes: sportMin > 0 ? [sportMin] : [],
            },
            diet1Kcal: d1,
            diet2Kcal: d2,
            targetWeightKg: targetW,
            isGain,
          },
        });

        lastSummary = `${isGain ? "Weight gain" : "Weight reduction"} (${d1} vs ${d2} kcal -> ${targetW} kg): `
          + `Diet 1: ${sim.weeks1.toFixed(1)} wks · Diet 2: ${sim.weeks2.toFixed(1)} wks · Est. requirement at target: ${sim.endReqKcal.toFixed(0)} kcal/day`;
        sumEl.textContent = lastSummary;

        const W = 620, H = 220, ML = 48, MR = 20, MT = 18, MB = 30;
        const maxWks = Math.max(sim.weeks1, sim.weeks2, 4);
        const allY = [sim.startWeightKg, sim.targetWeightKg, ...sim.points1.map((p) => p[1]), ...sim.points2.map((p) => p[1])];
        const minY = Math.floor(Math.min(...allY) - 2);
        const maxY = Math.ceil(Math.max(...allY) + 2);
        const sx = (wk) => ML + (wk / maxWks) * (W - ML - MR);
        const sy = (kg) => H - MB - ((kg - minY) / Math.max(1, maxY - minY)) * (H - MT - MB);
        const toPoly = (pts) => pts.map(([x, y]) => `${sx(x).toFixed(1)},${sy(y).toFixed(1)}`).join(" ");

        wrap.innerHTML = `<svg class="svg-chart" viewBox="0 0 ${W} ${H}">
          <line x1="${ML}" y1="${MT}" x2="${ML}" y2="${H - MB}" stroke="currentColor" opacity="0.35"/>
          <line x1="${ML}" y1="${H - MB}" x2="${W - MR}" y2="${H - MB}" stroke="currentColor" opacity="0.35"/>
          <line x1="${ML}" y1="${sy(sim.targetWeightKg).toFixed(1)}" x2="${W - MR}" y2="${sy(sim.targetWeightKg).toFixed(1)}" stroke="#22c55e" stroke-dasharray="5,4" stroke-width="1.5"/>
          <polyline fill="none" stroke="#3b82f6" stroke-width="2.2" points="${toPoly(sim.points1)}"/>
          <polyline fill="none" stroke="#ef4444" stroke-width="2.2" points="${toPoly(sim.points2)}"/>
          <text x="${ML + 6}" y="${MT + 11}" font-size="11" fill="#3b82f6">Diet 1: ${d1} kcal (${sim.weeks1.toFixed(1)} wks)</text>
          <text x="${ML + 190}" y="${MT + 11}" font-size="11" fill="#ef4444">Diet 2: ${d2} kcal (${sim.weeks2.toFixed(1)} wks)</text>
          <text x="6" y="${sy(maxY) + 10}" font-size="10" fill="currentColor" opacity="0.7">${maxY} kg</text>
          <text x="6" y="${sy(minY)}" font-size="10" fill="currentColor" opacity="0.7">${minY} kg</text>
          <text x="${W / 2 - 20}" y="${H - 8}" font-size="10.5" fill="currentColor" opacity="0.7">Weeks (0..${Math.ceil(maxWks)})</text>
        </svg>`;
      };

      ["#gg-d1", "#gg-d2", "#gg-tw", "#gg-sport", "#gg-smin"].forEach((s) => {
        bd.querySelector(s).oninput = redraw;
        bd.querySelector(s).onchange = redraw;
      });
      bd.querySelectorAll('input[name="gg-pal"]').forEach((r) => { r.onchange = redraw; });
      bd.querySelector("#gg-clip").onclick = () => {
        navigator.clipboard?.writeText(lastSummary).catch(() => {});
        openMessageModal({ title: "Clipboard", message: "The diagram is saved in the clipboard and can be integrated in another application." });
      };
      bd.querySelector("#gg-print").onclick = () => window.print();
      bd.querySelector("#gg-close").onclick = closeModal;
      redraw();
    },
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
  const ep = state.energyProfile;
  const palNames = ["very light", "light", "medium", "heavy", "very heavy"];
  const uLbl = `${unitEnergyLabel()}/day`;
  const actOpts = (slotIdx, selectedIdx) => {
    const [defRate, defLbl] = DEFAULT_OPT_ACTIVITIES[slotIdx];
    const head = `<option value="-1" ${selectedIdx < 0 ? "selected" : ""}>[${defRate}] ${esc(defLbl)}</option>`;
    return head + state.activities.map((a, idx) => `<option value="${idx}" ${idx === selectedIdx ? "selected" : ""}>[${a[0]}] ${esc(a[1])}</option>`).join("");
  };

  showModal({
    title: "Energy requirement:",
    width: "800px",
    footerAlign: "between",
    onClose: () => onApplyTarget?.(),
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
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;font-size:11.5px">
              <div><div style="color:var(--muted)">Basal</div><b id="en-bmr">—</b></div>
              <div><div style="color:var(--muted)">Additional</div><b id="en-act">—</b></div>
              <div><div style="color:var(--muted)">Sum</div><b id="en-tot" style="color:var(--accent)">—</b></div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:11.5px;margin-top:4px;align-items:start">
              <div>
                <div class="flex-row" style="justify-content:space-between;flex-wrap:nowrap;gap:6px">
                  <span id="en-bmi-range" style="color:var(--muted);white-space:nowrap">BMI (19- 24)</span>
                  <b class="en-bmi-badge" id="en-bmi">—</b>
                </div>
                <div class="bmi-track" style="margin-top:4px"><div class="bmi-marker" id="en-bmi-mk"></div></div>
              </div>
              <div>
                <div style="color:var(--muted)">Recommended:</div>
                <div style="font-size:10.5px;color:var(--muted)" id="en-bmi-rec">(BMI = 21.0)</div>
                <b id="en-rec">—</b>
              </div>
            </div>
            <div class="flex-row" style="justify-content:space-between;margin-top:4px">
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
      { label: "Reset", left: true, onClick: (bd) => {
        openMessageModal({
          title: "Confirm",
          message: "The modified energy costs will be deleted?",
          buttons: [
            { label: "No" },
            { label: "Yes", primary: true, onClick: () => {
              Object.assign(ep, {
                name: "", sex: "w", age: 15, heightCm: 120, weightKg: 30, palIndex: 99,
                activityChoices: [-1, -1, -1, -1, -1, -1, -1],
                activityMinutes: [420, 1020, 0, 0, 0, 0, 0, 0, 0],
              });
              bd.querySelector("#en-name").value = "";
              bd.querySelector("#en-age").value = "15";
              bd.querySelector("#en-h").value = "120";
              bd.querySelector("#en-w").value = "30";
              bd.querySelector('input[name="en-sex"][value="w"]').checked = true;
              bd.querySelectorAll('input[name="en-pal"]').forEach((r) => { r.checked = false; });
              bd.querySelectorAll(".en-act-sel").forEach((sel) => { sel.value = "-1"; });
              bd.querySelectorAll(".en-act-min").forEach((inp, idx) => { inp.value = String(ep.activityMinutes[idx]); });
              bd.dispatchEvent(new CustomEvent("en-recalc"));
            }},
          ],
        });
      }},
      { label: "Help", onClick: () => openHelpModal("contents", 3) },
      { label: "Close", primary: true, onClick: closeModal },
    ],
    onMount: (bd) => {
      const recalc = async () => {
        ep.name = bd.querySelector("#en-name").value;
        ep.sex = bd.querySelector('input[name="en-sex"]:checked')?.value || "w";
        ep.age = Math.max(15, Math.min(99, parseInt(bd.querySelector("#en-age").value || "15", 10)));
        ep.heightCm = Math.max(120, Math.min(250, parseNativeFloat(bd.querySelector("#en-h").value || "120")));
        ep.weightKg = Math.max(30, Math.min(500, parseNativeFloat(bd.querySelector("#en-w").value || "30")));
        const palChecked = bd.querySelector('input[name="en-pal"]:checked');
        ep.palIndex = palChecked ? parseInt(palChecked.value, 10) : 99;
        ep.activityChoices = Array.from(bd.querySelectorAll(".en-act-sel")).map((s) => parseInt(s.value ?? "-1", 10));
        ep.activityRates = [
          0,
          2,
          ...ep.activityChoices.map((ci, j) => (ci >= 0 && state.activities[ci]) ? state.activities[ci][0] : DEFAULT_OPT_ACTIVITIES[j][0]),
        ];
        ep.activityMinutes = Array.from(bd.querySelectorAll(".en-act-min")).map((inp) => Math.max(0, Math.min(1440, parseNativeFloat(inp.value) || 0)));

        for (let r = 0; r < 9; r++) {
          const kjDay = (ep.activityMinutes[r] / 60.0) * (ep.activityRates[r] || 0) * ep.weightKg;
          const disp = state.kcal ? kjDay / 4.184 : kjDay;
          bd.querySelector(`#en-ak-${r}`).textContent = String(roundHalfEven(disp));
        }

        savePrefs();
        const res = await invoke("compute_energy_req", { input: ep });
        state.targetEnergyKcal = roundHalfEven(res.recommendedKcal);
        const fmtVal = (kcal, kj) => `${roundHalfEven(state.kcal ? kcal : kj)} ${uLbl}`;
        bd.querySelector("#en-bmr").textContent = fmtVal(res.bmrKcal, res.bmrKj);
        bd.querySelector("#en-act").textContent = fmtVal(res.activityKcal, res.activityKj);
        bd.querySelector("#en-tot").textContent = fmtVal(res.totalKcal, res.totalKj);
        bd.querySelector("#en-bmi-range").textContent = `BMI (${roundHalfEven(res.bmiOptLow)}- ${roundHalfEven(res.bmiOptHigh)})`;
        bd.querySelector("#en-bmi").textContent = formatNative(res.bmi, 1);
        const midBmi = formatNative((res.bmiOptLow + res.bmiOptHigh) / 2, 1);
        bd.querySelector("#en-bmi-rec").textContent = `(BMI = ${midBmi})`;
        bd.querySelector("#en-rec").textContent = fmtVal(res.recommendedKcal, res.recommendedKj);
        const pct = Math.max(2, Math.min(98, ((res.bmi - 14) / 24) * 100));
        bd.querySelector("#en-bmi-mk").style.left = `${pct}%`;
      };

      bd.addEventListener("en-recalc", recalc);
      ["#en-name", "#en-age", "#en-h", "#en-w"].forEach((s) => { bd.querySelector(s).oninput = recalc; });
      bd.querySelectorAll('input[name="en-sex"], .en-act-sel').forEach((el) => { el.onchange = recalc; });
      // Native sehrleichtClick clears Optional 24h minutes so Kind of work & 24h activities override cleanly
      bd.querySelectorAll('input[name="en-pal"]').forEach((el) => {
        el.onchange = () => {
          bd.querySelectorAll(".en-act-min").forEach((inp) => { inp.value = "0"; });
          recalc();
        };
      });
      // Editing optional activity minutes fills Sitting = 1440 - sumOthers (or adjusts Sleeping if Sitting edited) and clears PAL radio
      bd.querySelectorAll(".en-act-min").forEach((el) => {
        el.oninput = () => {
          const idx = parseInt(el.dataset.idx, 10);
          const inputs = Array.from(bd.querySelectorAll(".en-act-min"));
          if (idx !== 1) {
            let sumOther = 0;
            inputs.forEach((inp, j) => { if (j !== 1) sumOther += Math.max(0, parseNativeFloat(inp.value) || 0); });
            inputs[1].value = sumOther > 0 ? String(Math.max(0, 1440 - sumOther)) : "0";
          } else {
            let sumNoSleep = 0;
            inputs.forEach((inp, j) => { if (j !== 0) sumNoSleep += Math.max(0, parseNativeFloat(inp.value) || 0); });
            inputs[0].value = sumNoSleep > 0 ? String(Math.max(0, 1440 - sumNoSleep)) : "0";
          }
          const anyMin = inputs.some((inp) => (parseNativeFloat(inp.value) || 0) > 0);
          if (anyMin) bd.querySelectorAll('input[name="en-pal"]').forEach((r) => { r.checked = false; });
          recalc();
        };
      });
      bd.querySelector("#en-info").onclick = () => openMessageModal({
        title: "Explanation for kind of work",
        message: "very light: only sitting or staying in bed\nlight: only sitting work with less leisure activity\nmedium: partly standing or walking work\nheavy: mainly standing or walking work\nvery heavy: strenous work",
      });
      bd.querySelector("#en-loss-btn").onclick = () => {
        if ((ep.weightKg / Math.pow(ep.heightCm / 100, 2)) < 19) {
          openMessageModal({ title: "Notice", message: "Your BMI is already below the optimum range." });
        }
        openWeightDiagramModal(ep, false);
      };
      bd.querySelector("#en-gain-btn").onclick = () => openWeightDiagramModal(ep, true);
      recalc();
    },
  });
}

// 9. TGrafikForm (Diagram Ctrl+G — 627x416 native VERTICAL bar chart + Help / Clipboard / Print / Close)
export function openChartModal() {
  const rows = (state.workspaceResult?.analysis?.rows || []).filter((r) => r.pctOfRec != null);
  let chartHtml = `<div style="padding:24px;text-align:center;color:var(--muted)">No recommendation values for selected nutrients.</div>`;
  if (rows.length) {
    const W = 620, H = 290, ML = 46, MR = 16, MT = 18, MB = 78;
    const plotW = W - ML - MR;
    const plotH = H - MT - MB;
    const maxPct = Math.max(120, Math.ceil(Math.max(...rows.map((r) => Math.max(0, r.pctOfRec))) / 50) * 50);
    const sy = (pct) => MT + plotH - (Math.min(maxPct, Math.max(0, pct)) / maxPct) * plotH;
    const step = plotW / rows.length;
    const barW = Math.max(8, Math.min(26, step * 0.62));
    const tickStep = maxPct <= 250 ? 50 : Math.ceil(maxPct / 4 / 50) * 50;
    const tickSet = new Set([0, 100, maxPct]);
    for (let t = tickStep; t < maxPct; t += tickStep) tickSet.add(t);
    const yTicks = Array.from(tickSet).sort((a, b) => a - b);

    const gridLines = yTicks.map((t) => {
      const y = sy(t);
      const is100 = t === 100;
      const near100 = !is100 && Math.abs(y - sy(100)) < 11;
      return `
        <line x1="${ML}" y1="${y.toFixed(1)}" x2="${W - MR}" y2="${y.toFixed(1)}" stroke="${is100 ? "var(--danger)" : "currentColor"}" stroke-width="${is100 ? "1.4" : "0.7"}" ${is100 ? 'stroke-dasharray="4,3" opacity="0.85"' : 'opacity="0.16"'} />
        ${near100 ? "" : `<text x="${ML - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="${is100 ? "var(--danger)" : "currentColor"}" opacity="${is100 ? "0.95" : "0.65"}">${t}%</text>`}`;
    }).join("");

    const barsSvg = rows.map((r, i) => {
      const pct = Math.max(0, r.pctOfRec);
      const cx = ML + step * (i + 0.5);
      const yTop = sy(pct);
      const hBar = Math.max(1, MT + plotH - yTop);
      const fill = pct > 120 ? "var(--warn)" : pct >= 80 ? "var(--ok)" : "var(--accent)";
      const lblY = MT + plotH + 10;
      return `
        <rect x="${(cx - barW / 2).toFixed(1)}" y="${yTop.toFixed(1)}" width="${barW.toFixed(1)}" height="${hBar.toFixed(1)}" rx="2" fill="${fill}">
          <title>${esc(r.name)}: ${pct.toFixed(0)}%</title>
        </rect>
        ${barW >= 18 ? `<text x="${cx.toFixed(1)}" y="${(yTop - 3).toFixed(1)}" text-anchor="middle" font-size="8.5" fill="currentColor" opacity="0.8">${pct.toFixed(0)}</text>` : ""}
        <text x="${cx.toFixed(1)}" y="${lblY}" text-anchor="end" font-size="9.5" fill="currentColor" transform="rotate(-40 ${cx.toFixed(1)} ${lblY})">${esc(r.name)}</text>`;
    }).join("");

    chartHtml = `<svg class="svg-chart" viewBox="0 0 ${W} ${H}">
      <line x1="${ML}" y1="${MT}" x2="${ML}" y2="${MT + plotH}" stroke="currentColor" opacity="0.35" />
      <line x1="${ML}" y1="${MT + plotH}" x2="${W - MR}" y2="${MT + plotH}" stroke="currentColor" opacity="0.35" />
      ${gridLines}
      ${barsSvg}
    </svg>`;
  }

  showModal({
    title: "Chart",
    width: "660px",
    bodyHtml: chartHtml,
    buttons: [
      { label: "Help", onClick: () => openHelpModal("contents", 6) },
      { label: "Clipboard", onClick: () => {
        const txt = rows.map((r) => `${r.name}\t${r.pctOfRec.toFixed(0)}%`).join("\n");
        navigator.clipboard?.writeText(txt).catch(() => {});
        openMessageModal({ title: "Clipboard", message: "The diagram is saved in the clipboard and can be integrated in another application." });
      }},
      { label: "Print", onClick: () => window.print() },
      { label: "Close", primary: true, onClick: closeModal },
    ],
  });
}

// 10. Native Direct RTF Output (Printout Ctrl+P & Display Box Printer)
export async function openPrintoutModal(boxOnly = false) {
  const res = state.workspaceResult?.analysis;
  if (!res) return;
  if (boxOnly) {
    const title = document.getElementById("analysis-mode-title")?.textContent || "Display analysis";
    const listRows = Array.from(document.querySelectorAll("#analysis-list .analysis-item")).map((el) => {
      const spans = el.querySelectorAll("span");
      const val = spans.length > 1 ? spans[spans.length - 1]?.textContent || "" : "";
      return [spans[0]?.textContent || "", val];
    });
    await openGeneratedRtf([{
      title: `NutriSurvey — ${title}`,
      headers: ["Nutrient", state.displayMode === "AN" ? "% of rec." : "Value"],
      rows: listRows,
    }]);
    return;
  }

  const foodRows = state.rows
    .filter((r) => r.kind !== "empty")
    .map((r) => state.showPortionCol
      ? [r.kind === "heading" ? `[${r.name}]` : r.name, r.portion || "", r.kind === "food" ? `${r.grams.toFixed(1)} g` : ""]
      : [r.kind === "heading" ? `[${r.name}]` : r.name, r.kind === "food" ? `${r.grams.toFixed(1)} g` : ""]);
  const activeSet = state.printNutrientIndices?.length ? new Set(state.printNutrientIndices) : null;
  const nutRows = res.rows
    .filter((r) => !activeSet || activeSet.has(r.index))
    .map((r) => [
      r.name,
      `${formatNative(r.amount, 1)} ${r.unit}`,
      r.recommended != null ? formatNative(r.recommended, 1) : "-",
      r.pctOfRec != null ? `${formatNative(r.pctOfRec, 1)}%` : "-",
    ]);
  await openGeneratedRtf([
    {
      title: `Printout of the food record (${state.days} day/s)`,
      headers: state.showPortionCol ? ["Meal / Food", "Portion", "Amount"] : ["Meal / Food", "Amount"],
      rows: foodRows,
    },
    {
      title: "Nutrient analysis",
      headers: ["Nutrient", "Amount", "Recommended", "%"],
      rows: nutRows,
    },
  ]);
}

// 11. TEmpfehlungen (807x488 native top strip: FileListBox + Line(Cut/Copy/Paste) + 2x3 buttons), Deficit RTF, Food Groups RTF, Adjust Energy, TIntro/Help
let recRowClip = null;
export async function openRecommendationsModal(onSave) {
  let editRecFile = state.recFile;
  let groups = await invoke("get_recommendations_table", { recFile: editRecFile });
  let selGroupIdx = Math.min(state.recGroupIndex, Math.max(0, groups.length - 1));
  let fixedGroupCol = false;
  const colsIdx = state.displayIndices.filter((ni) => state.meta[ni]?.name?.trim());
  const rcdFiles = Object.keys(state.recFiles).sort();

  showModal({
    title: "Reading and changing of recommendations",
    width: "900px",
    bodyHtml: `
      <div class="empf-toolbar">
        <div class="empf-rcd-list" id="re-rcd-list"></div>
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
      <div class="modal-scroll" style="max-height:58vh"><table class="modal-table"><thead><tr>
        <th id="re-grp-th">Group (energy always in kJ)</th>
        ${colsIdx.map((ni) => `<th class="num">${esc(state.meta[ni]?.short_name || "")} (${ni === 0 ? "kJ" : esc(state.meta[ni]?.unit || "")})</th>`).join("")}
      </tr></thead><tbody id="rec-tb"></tbody></table></div>`,
    onMount: (bd) => {
      const tb = bd.querySelector("#rec-tb");
      const fixBtn = bd.querySelector("#re-fix");
      const grpTh = bd.querySelector("#re-grp-th");
      const rcdList = bd.querySelector("#re-rcd-list");

      const renderRcds = () => {
        rcdList.innerHTML = "";
        rcdFiles.forEach((f) => {
          const d = document.createElement("div");
          if (f === editRecFile) d.className = "selected";
          d.textContent = f;
          d.onclick = async () => {
            editRecFile = f;
            groups = await invoke("get_recommendations_table", { recFile: editRecFile });
            selGroupIdx = 0;
            renderRcds();
            render();
          };
          rcdList.appendChild(d);
        });
      };

      const render = () => {
        grpTh.classList.toggle("sticky-col", fixedGroupCol);
        tb.innerHTML = "";
        groups.forEach((g, gi) => {
          const tr = document.createElement("tr");
          if (gi === selGroupIdx) tr.classList.add("selected");
          const tdLabel = document.createElement("td");
          tdLabel.textContent = g.label;
          if (fixedGroupCol) tdLabel.className = "sticky-col";
          tr.onclick = () => { selGroupIdx = gi; render(); };
          tr.appendChild(tdLabel);
          colsIdx.forEach((ni) => {
            const td = document.createElement("td");
            td.className = "num";
            const raw = g.nutrients[ni];
            const inp = document.createElement("input");
            inp.type = "number";
            inp.step = "0.1";
            inp.style.width = "68px";
            inp.style.textAlign = "right";
            inp.value = raw >= 0 ? raw.toFixed(1) : "";
            inp.onfocus = () => { selGroupIdx = gi; };
            inp.onchange = () => {
              const v = parseNativeFloat(inp.value);
              g.nutrients[ni] = Number.isNaN(v) ? -1 : v;
            };
            td.appendChild(inp);
            tr.appendChild(td);
          });
          tb.appendChild(tr);
        });
      };

      bd.querySelector("#re-cut").onclick = () => {
        if (!groups[selGroupIdx]) return;
        recRowClip = [...groups[selGroupIdx].nutrients];
        groups[selGroupIdx].nutrients = groups[selGroupIdx].nutrients.map(() => -1);
        render();
      };
      bd.querySelector("#re-copy").onclick = () => {
        if (groups[selGroupIdx]) recRowClip = [...groups[selGroupIdx].nutrients];
      };
      bd.querySelector("#re-paste").onclick = () => {
        if (recRowClip && groups[selGroupIdx]) { groups[selGroupIdx].nutrients = [...recRowClip]; render(); }
      };
      fixBtn.onclick = () => { fixedGroupCol = !fixedGroupCol; fixBtn.textContent = fixedGroupCol ? "Unfix" : "Fix"; render(); };
      bd.querySelector("#re-reset").onclick = () => {
        openMessageModal({
          title: "Confirm",
          message: "All changes since installation will be lost!",
          buttons: [
            { label: "Cancel" },
            { label: "OK", primary: true, onClick: async () => {
              groups = await invoke("reset_recommendations_table", { recFile: editRecFile });
              render();
            }},
          ],
        });
      };
      bd.querySelector("#re-help").onclick = () => openHelpModal("contents", 22);
      bd.querySelector("#re-cancel").onclick = closeModal;
      bd.querySelector("#re-ok").onclick = async () => {
        try {
          await invoke("save_recommendations_table", { recFile: editRecFile, groups });
          state.recFile = editRecFile;
          state.recGroupIndex = Math.min(selGroupIdx, Math.max(0, groups.length - 1));
          closeModal();
          onSave?.();
        } catch (err) {
          openMessageModal({ title: "Save Error", message: String(err) });
        }
      };
      renderRcds();
      render();
    },
  });
}

export async function openDeficitModal() {
  const list = await invoke("get_deficit_foods", {
    rows: state.rows, displayIndices: state.displayIndices, recFile: state.recFile,
    recGroupIndex: state.recGroupIndex, kcal: state.kcal, days: state.days,
    use123058: state.use123058, targetEnergyKcal: state.targetEnergyKcal,
  });
  if (!list.length) {
    openMessageModal({ title: "Foods for deficit supply", message: "No nutrient deficits (< 100%) with matching deficit-supply entries." });
    return;
  }
  const sections = list.map((d) => ({
    title: `${d.nutrientName} (${d.pctOfRec.toFixed(0)}%)`,
    headers: ["Code", "Food", `${d.unit}/100g`],
    rows: d.foods.map((f) => [f.code, f.name, f.amountPer100g.toFixed(1)]),
  }));
  await openGeneratedRtf([{ title: "Foods for deficit supply", rows: [] }, ...sections]);
}

export async function openFoodGroupsModal() {
  const idxs = state.displayIndices.filter((ni) => state.meta[ni]?.name?.trim());
  const rows = await invoke("get_food_group_distribution", {
    rows: state.rows, displayIndices: idxs, kcal: state.kcal,
  });
  if (!rows.length) {
    openMessageModal({ title: "Food group distribution (%)", message: "The current food record has no foods to evaluate." });
    return;
  }
  await openGeneratedRtf([{
    title: "Food group distribution (%)",
    headers: ["Food group", "Amount (g)", ...idxs.map((ni) => `${state.meta[ni]?.short_name || ""}%`)],
    rows: rows.map((r) => [r.groupLabel, r.totalGrams.toFixed(1), ...r.pctValues.map((p) => p.toFixed(1))]),
  }]);
}

export function openAdjustEnergyModal() {
  const curE = state.workspaceResult?.analysis?.rows?.find((r) => r.index === 0)?.amount || 0;
  if (curE <= 0) {
    openMessageModal({ title: "Adjusting of energy", message: "The current food record has no energy to scale." });
    return;
  }
  openInputBoxModal({
    title: "Adjusting of energy",
    prompt: `Please enter the desired energy in ${unitEnergyLabel()} (current: ${roundHalfEven(curE)}):`,
    type: "text",
    value: String(roundHalfEven(curE)),
    onOk: (val) => {
      const target = parseNativeFloat(val);
      if (target > 0) {
        const factor = target / curE;
        commitMutation((s) => {
          s.rows.forEach((r) => {
            if (r.kind === "food") {
              r.grams = roundHalfEven(r.grams * factor);
              r.gramsText = null;
              r.portion = "";
            }
          });
        });
      }
    },
  });
}

const HELP_TOPICS = [
  { group: "General Help", title: "Entering food records and display functions", body: "Select a food row and press Enter in the Food column to open Food selection (matching substring, line number, or food code prefix). Enter weight in grams in the Amount column; press 'p' or double-click Amount for Selection of portions. Toggle TA / A% / FA / MA / NC on the right Display options box." },
  { group: "General Help", title: "Description of the food database", body: "NutriSurvey uses BLS / local .fta food databases stored in the data directory. Recipes are prefixed with '_', deficit foods with 'D', and personal items with 'X' or 'Y'." },
  { group: "General Help", title: "Interpretation of the results", body: "Total analysis sums nutrient intakes divided by Days and compares them to the active recommendation group (.rcd). Values without recommendations show '-' in A% mode." },
  { group: "Help for the program functions", title: "Calculation of energy requirement", body: "Enter personal data and choose Kind of work (PAL) or enter 24h Optional data activities (Sitting auto-fills to 1440 min). Results show BMR, Activity expenditure, Total energy requirement, BMI, and Weight reduction / gain diagrams." },
  { group: "Help for the program functions", title: "Printout of the current food record", body: "Ctrl+P opens the RTF Report Viewer containing the food record table and nutrient evaluation." },
  { group: "Help for the program functions", title: "Analysis of several food records", body: "Compare or average multiple .epl files side-by-side or export as tab/RTF report." },
  { group: "Help for the program functions", title: "Diagram", body: "Ctrl+G shows a bar chart of active nutrients as % of recommendation with a dashed 100% line." },
  { group: "Help for the program functions", title: "Foods for deficit supply", body: "Ctrl+D lists recommended foods rich in nutrients currently below 100%." },
  { group: "Help for the program functions", title: "Food group distribution", body: "Calculates percentage contribution across the 24 main food groups." },
  { group: "Help for the program functions", title: "Sorting the food record for nutrient content", body: "Ranks foods within the current record (or against an external record) per selected nutrient." },
  { group: "Help for the program functions", title: "Adjusting the energy of the current food record", body: "Scales all food amounts proportionally (rounded to integer grams) to match target energy." },
  { group: "Help for the program functions", title: "Shopping list", body: "Generates a consolidated list of ingredients across one or more food records." },
  { group: "Help for the program functions", title: "Diet history", body: "Hierarchical diet history interview loaded from interview.txt." },
  { group: "Help for the program functions", title: "Food Frequency", body: "Edit FFQ structure (foodfreq.dat), print questionnaire RTF, or enter frequency codes directly in FFQ mode." },
  { group: "Help for the program functions", title: "Search foods for nutrients", body: "Ctrl+F filters the food database by food group prefixes and up to 5 nutrient criteria (<, >, =, Density)." },
  { group: "Help for the program functions", title: "Modify food database", body: "Inspect, edit, add, copy/paste, or delete records in the active standard database (bls)." },
  { group: "Help for the program functions", title: "Include more foods from other databases", body: "Open additional .fta databases, mark foods, and transfer them into the standard database." },
  { group: "Help for the program functions", title: "Change portion sizes", body: "Edit custom household measures and insert standard portion unit templates." },
  { group: "Help for the program functions", title: "Add and change a recipe", body: "Create or edit recipes with cooking yield (%) and NE01..NE15 nutrient retention schemes." },
  { group: "Help for the program functions", title: "Save foods in a file", body: "Export or import food items via tab-delimited text files." },
  { group: "Help for the program functions", title: "Options", body: "Configure Word template, printout columns, energy units (kcal/kJ), and 12/30/58 macronutrient rules." },
  { group: "Help for the program functions", title: "Choose nutrients", body: "F3 configures active nutrient columns and presets via drag-and-drop (Energy stays locked at index 1)." },
  { group: "Help for the program functions", title: "Read and change recommendations", body: "Edit nutrient target tables across .rcd files or reset them from .org defaults." },
  { group: "Help for the program functions", title: "Modification of nutrient description, headings and groups for energy values", body: "Edit sprache.dat labels across Nutrients, Headings, Activities, and Foods for deficit supply." },
  { group: "Help for the program functions", title: "Import of data from a previous version of NutriSurvey", body: "Import foods/recipes, recommendation files, deficit lists, and FFQ templates from an older installation folder." },
  { group: "Help for the program functions", title: "Individual anthropometric assessment", body: "Track child measurements and compute WHO LMS WAZ, HAZ, WHZ, BMI, BMIZ, % of median, and percentile curves." },
];

export function openHelpModal(mode = "contents", initialTopic = 0) {
  if (mode === "info") {
    showModal({
      title: "   ",
      width: "497px",
      hideCloseX: true,
      bodyHtml: `
        <div class="tintro-center">
          <div style="font-size:18px;font-weight:700">NutriSurvey for Windows</div>
          <div style="font-size:12px">Copyright (c) 2007 Dr. Juergen Erhardt</div>
          <div style="font-size:12px;color:var(--muted)">SEAMEO-TROPMED RCCN-University of Indonesia</div>
          <div class="flex-row" style="justify-content:center;gap:28px;margin-top:6px;font-size:12px">
            <span><b>E-Mail:</b> <a href="mailto:mail@nutrisurvey.de">mail@nutrisurvey.de</a></span>
            <span><b>Internet:</b> <a href="http://www.nutrisurvey.de" target="_blank" rel="noreferrer">www.nutrisurvey.de</a></span>
          </div>
          <div class="tintro-bevel"></div>
          <div style="font-size:12px;font-weight:600">Only for non commercial use</div>
          <div style="font-size:11.5px;color:var(--muted);margin-top:4px">Best viewed with 800*600 and small fonts!</div>
          <div style="font-size:11.5px;color:var(--muted)">Please visit the webpage for the newest version</div>
          <button type="button" id="ti-ok" class="btn-primary" style="width:92px;margin:10px auto 0">OK</button>
        </div>`,
      onMount: (bd) => {
        bd.querySelector("#ti-ok").onclick = closeModal;
      },
    });
    return;
  }

  let cur = Math.max(0, Math.min(HELP_TOPICS.length - 1, initialTopic));
  showModal({
    title: "NutriSurvey Help",
    width: "700px",
    bodyHtml: `
      <div class="dlg-split" style="align-items:stretch">
        <div class="modal-scroll" id="hlp-toc" style="width:260px;flex-shrink:0;max-height:360px"></div>
        <div style="flex:1;min-width:0;padding:10px 14px;border:1px solid var(--border);border-radius:6px;background:var(--card)">
          <div id="hlp-grp" style="font-size:11px;color:var(--muted);margin-bottom:4px"></div>
          <div id="hlp-title" style="font-size:14px;font-weight:700;margin-bottom:8px"></div>
          <div id="hlp-body" style="font-size:12.5px;line-height:1.55"></div>
        </div>
      </div>`,
    buttons: [{ label: "Close", primary: true, onClick: closeModal }],
    onMount: (bd) => {
      const tocEl = bd.querySelector("#hlp-toc");
      const renderTopic = () => {
        tocEl.innerHTML = "";
        let lastGrp = "";
        HELP_TOPICS.forEach((t, idx) => {
          if (t.group !== lastGrp) {
            lastGrp = t.group;
            const gh = document.createElement("div");
            gh.style.cssText = "padding:5px 8px;font-size:11px;font-weight:700;color:var(--muted);background:var(--surface-header);border-bottom:1px solid var(--border)";
            gh.textContent = lastGrp;
            tocEl.appendChild(gh);
          }
          const item = document.createElement("div");
          item.className = "cn-item" + (idx === cur ? " selected" : "");
          item.innerHTML = `<span title="${esc(t.title)}">${esc(t.title)}</span>`;
          item.onclick = () => { cur = idx; renderTopic(); };
          tocEl.appendChild(item);
        });
        const t = HELP_TOPICS[cur];
        bd.querySelector("#hlp-grp").textContent = t.group;
        bd.querySelector("#hlp-title").textContent = t.title;
        bd.querySelector("#hlp-body").textContent = t.body;
      };
      renderTopic();
    },
  });
}

export function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
