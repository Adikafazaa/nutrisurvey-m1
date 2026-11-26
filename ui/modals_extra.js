import { state, padRows, commitMutation, formatNative, parseNativeFloat } from "./state.js";
import {
  showModal,
  closeModal,
  openMessageModal,
  openInputBoxModal,
  openGeneratedRtfPublic,
  openFoodSelectModal,
  openHelpModal,
  esc,
} from "./modals.js";

const { invoke } = window.__TAURI__.core;
const { open, save } = window.__TAURI__.dialog;

function baseName(p) {
  return String(p || "").split(/[/\\]/).pop() || p;
}

// B8. TManalys — Analysis of several food records
export function openMultiAnalysisModal() {
  const selPaths = state.currentFilePath ? [state.currentFilePath] : [];
  showModal({
    title: "Analysis of several food records",
    width: "693px",
    bodyHtml: `
      <div style="font-size:12px;margin-bottom:6px">Please choose files for analysis of several food records</div>
      <div class="dlg-split" style="align-items:flex-start">
        <div class="dlg-col" style="flex:1">
          <div class="cn-list" id="ma-files" style="min-height:240px;max-height:260px"></div>
          <div class="flex-row" style="gap:6px">
            <button type="button" id="ma-add">Add .epl files...</button>
            <button type="button" id="ma-rm">Remove selected</button>
          </div>
        </div>
        <div class="dlg-col" style="width:278px;flex-shrink:0">
          <label class="dlg-radio"><input type="radio" name="ma-out" value="excel" checked /> Excel</label>
          <fieldset class="dlg-groupbox">
            <div class="dlg-split" style="gap:8px">
              <div class="dlg-col" style="flex:1">
                <label class="dlg-radio"><input type="checkbox" id="ma-ex-rec" /> Food records</label>
                <label class="dlg-radio"><input type="checkbox" id="ma-ex-unr" /> With breakdown of recipes</label>
              </div>
              <div class="dlg-col" style="flex-shrink:0">
                <label class="dlg-radio"><input type="radio" name="ma-det" value="detailed" checked /> detailed</label>
                <label class="dlg-radio"><input type="radio" name="ma-det" value="compiled" /> compiled</label>
              </div>
            </div>
          </fieldset>
          <label class="dlg-radio"><input type="checkbox" id="ma-meal" /> Meal evaluation</label>
          <label class="dlg-radio"><input type="checkbox" id="ma-miss" /> % of Foods which couldn't be calculated</label>
          <label class="dlg-radio"><input type="radio" name="ma-out" value="text" /> Text</label>
          <label class="dlg-radio" style="padding-left:18px"><input type="checkbox" id="ma-txt-rec" /> Food records</label>
          <label class="dlg-radio"><input type="radio" name="ma-out" value="diagram" /> Only diagram</label>
        </div>
      </div>`,
    buttons: [
      { label: "Help", onClick: () => openHelpModal("contents", 5) },
      { label: "Cancel", onClick: closeModal },
      { label: "OK", primary: true, onClick: async (bd) => {
        if (!selPaths.length) {
          openMessageModal({ title: "Analysis of several food records", message: "Please add at least one .epl file." });
          return;
        }
        const outMode = bd.querySelector('input[name="ma-out"]:checked')?.value || "excel";
        const detailed = bd.querySelector('input[name="ma-det"]:checked')?.value === "detailed";
        const res = await invoke("run_multi_analysis_cmd", {
          paths: selPaths,
          displayIndices: state.displayIndices,
          recFile: state.recFile,
          recGroupIndex: state.recGroupIndex,
          kcal: state.kcal,
          use123058: state.use123058,
        });
        closeModal();
        if (outMode === "diagram") {
          openMultiDiagramModal(res);
          return;
        }
        const nutHeaders = res[0]?.[2]?.map((r) => r[0]) || [];
        const headers = ["Record", "Days", ...nutHeaders];
        const rows = res.map(([fname, d, vals]) => [
          fname,
          String(d),
          ...vals.map(([, amt, pct]) => detailed || pct == null ? formatNative(amt, 1) : `${formatNative(amt, 1)} (${formatNative(pct, 0)}%)`),
        ]);
        if (res.length > 1 && nutHeaders.length) {
          const avg = nutHeaders.map((_, j) => formatNative(res.reduce((acc, it) => acc + (it[2][j]?.[1] || 0), 0) / res.length, 1));
          rows.push(["Mean", "-", ...avg]);
        }
        await openGeneratedRtfPublic([{ title: "Analysis of several food records", headers, rows }]);
      }},
    ],
    onMount: (bd) => {
      let cur = 0;
      const box = bd.querySelector("#ma-files");
      const render = () => {
        box.innerHTML = "";
        if (!selPaths.length) {
          box.innerHTML = `<div style="padding:10px;color:var(--muted);font-size:12px">No .epl files selected. Click "Add .epl files...".</div>`;
          return;
        }
        selPaths.forEach((p, idx) => {
          const d = document.createElement("div");
          d.className = "cn-item" + (idx === cur ? " selected" : "");
          d.innerHTML = `<span>${esc(baseName(p))}</span>`;
          d.title = p;
          d.onclick = () => { cur = idx; render(); };
          box.appendChild(d);
        });
      };
      bd.querySelector("#ma-add").onclick = async () => {
        const picked = await open({ multiple: true, filters: [{ name: "NutriSurvey Plan", extensions: ["epl"] }] });
        const list = Array.isArray(picked) ? picked : picked ? [picked] : [];
        list.forEach((p) => { if (!selPaths.includes(p)) selPaths.push(p); });
        render();
      };
      bd.querySelector("#ma-rm").onclick = () => {
        if (selPaths[cur]) { selPaths.splice(cur, 1); cur = Math.max(0, cur - 1); render(); }
      };
      render();
    },
  });
}

function openMultiDiagramModal(res) {
  const firstCols = res[0]?.[2]?.filter(([, , p]) => p != null) || [];
  const W = 620, H = 260, ML = 46, MR = 16, MT = 18, MB = 74;
  const maxPct = Math.max(120, Math.ceil(Math.max(100, ...firstCols.map((c) => c[2] || 0)) / 50) * 50);
  const step = firstCols.length ? (W - ML - MR) / firstCols.length : 40;
  const bw = Math.max(8, Math.min(26, step * 0.6));
  const sy = (pct) => MT + (H - MT - MB) * (1 - Math.min(maxPct, Math.max(0, pct)) / maxPct);
  const bars = firstCols.map(([name], i) => {
    const avgPct = res.reduce((acc, r) => acc + (r[2].find((x) => x[0] === name)?.[2] || 0), 0) / Math.max(1, res.length);
    const cx = ML + step * (i + 0.5);
    const yTop = sy(avgPct);
    const lblY = H - MB + 10;
    return `<rect x="${(cx - bw / 2).toFixed(1)}" y="${yTop.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, H - MB - yTop).toFixed(1)}" rx="2" fill="var(--accent)"/>
      <text x="${cx.toFixed(1)}" y="${lblY}" text-anchor="end" font-size="9.5" fill="currentColor" transform="rotate(-40 ${cx.toFixed(1)} ${lblY})">${esc(name)}</text>`;
  }).join("");
  showModal({
    title: "Chart",
    width: "660px",
    bodyHtml: `<svg class="svg-chart" viewBox="0 0 ${W} ${H}">
      <line x1="${ML}" y1="${MT}" x2="${ML}" y2="${H - MB}" stroke="currentColor" opacity="0.35"/>
      <line x1="${ML}" y1="${H - MB}" x2="${W - MR}" y2="${H - MB}" stroke="currentColor" opacity="0.35"/>
      <line x1="${ML}" y1="${sy(100).toFixed(1)}" x2="${W - MR}" y2="${sy(100).toFixed(1)}" stroke="var(--danger)" stroke-dasharray="4,3"/>
      ${bars}
    </svg>`,
    buttons: [{ label: "Close", primary: true, onClick: closeModal }],
  });
}

// B11. TEinkauf — Shopping list
export function openShoppingListModal() {
  const selPaths = state.currentFilePath ? [state.currentFilePath] : [];
  showModal({
    title: "Shopping list",
    width: "460px",
    bodyHtml: `
      <div style="font-size:12px;margin-bottom:6px">Please select the files for a shopping list</div>
      <div class="cn-list" id="sh-files" style="min-height:170px;max-height:200px"></div>
      <div class="flex-row" style="gap:6px;margin-top:6px">
        <button type="button" id="sh-add">Add .epl files...</button>
        <button type="button" id="sh-rm">Remove</button>
      </div>
      <div class="flex-row" style="justify-content:space-between;margin-top:8px">
        <div class="flex-row" style="gap:6px"><input id="sh-factor" type="number" min="0.1" step="0.5" value="1" style="width:64px" /><span style="font-size:12px">Factor</span></div>
        <label class="dlg-radio"><input type="checkbox" id="sh-excel" /> Excel</label>
      </div>`,
    buttons: [
      { label: "Help", onClick: () => openHelpModal("contents", 11) },
      { label: "Cancel", onClick: closeModal },
      { label: "OK", primary: true, onClick: async (bd) => {
        if (!selPaths.length) {
          openMessageModal({ title: "Shopping list", message: "Please select at least one .epl file." });
          return;
        }
        const factor = Math.max(0.01, parseNativeFloat(bd.querySelector("#sh-factor").value) || 1);
        const list = await invoke("build_shopping_list_cmd", { paths: selPaths, factor });
        closeModal();
        await openGeneratedRtfPublic([{
          title: `Shopping list (factor ${factor})`,
          headers: ["Code", "Food", "Amount (g)"],
          rows: list.map((it) => [it.code, it.name, formatNative(it.grams, 1)]),
        }]);
      }},
    ],
    onMount: (bd) => {
      let cur = 0;
      const box = bd.querySelector("#sh-files");
      const render = () => {
        box.innerHTML = "";
        selPaths.forEach((p, i) => {
          const d = document.createElement("div");
          d.className = "cn-item" + (i === cur ? " selected" : "");
          d.innerHTML = `<span>${esc(baseName(p))}</span>`;
          d.onclick = () => { cur = i; render(); };
          box.appendChild(d);
        });
      };
      bd.querySelector("#sh-add").onclick = async () => {
        const picked = await open({ multiple: true, filters: [{ name: "NutriSurvey Plan", extensions: ["epl"] }] });
        (Array.isArray(picked) ? picked : picked ? [picked] : []).forEach((p) => { if (!selPaths.includes(p)) selPaths.push(p); });
        render();
      };
      bd.querySelector("#sh-rm").onclick = () => { if (selPaths[cur]) { selPaths.splice(cur, 1); cur = Math.max(0, cur - 1); render(); } };
      render();
    },
  });
}

// Calculations > Food Frequency (&Change structure, &Print, &Enter data)
export async function openFfqModal(mode, onLoadedPlan) {
  const loaded = await invoke("load_foodfreq_cmd");
  if (mode === "enter") {
    state.ffqMode = true;
    state.currentFilePath = null;
    state.footerLines = loaded.footerLines || [];
    state.rows = padRows(loaded.rows || []);
    state.activeCell = { row: 0, col: state.showCodeCol ? 2 : 1 };
    state.dirty = false;
    onLoadedPlan?.();
    return;
  }
  if (mode === "print") {
    const ffqRows = (loaded.rows || []).filter((r) => r.kind !== "empty").map((r) => [
      r.kind === "heading" ? `[${r.name}]` : r.name,
      r.kind === "food" ? `${r.grams.toFixed(1)} g` : "",
      "[ ] Daily  [ ] Weekly  [ ] Monthly",
    ]);
    await openGeneratedRtfPublic([{ title: "Food Frequency Questionnaire", headers: ["Food / Section", "Std portion", "Frequency"], rows: ffqRows }]);
    return;
  }
  const ffqRows = (loaded.rows || []).filter((r) => r.kind !== "empty");
  showModal({
    title: "Food Frequency — Change structure",
    width: "620px",
    bodyHtml: `
      <div class="modal-scroll" style="max-height:340px"><table class="modal-table">
        <thead><tr><th>Type</th><th>Code</th><th>Food / Section</th><th class="num">Std g</th></tr></thead>
        <tbody id="ffq-tb"></tbody>
      </table></div>`,
    buttons: [
      { label: "Help", onClick: () => openHelpModal("contents", 13) },
      { label: "Cancel", onClick: closeModal },
      { label: "Load into grid", onClick: () => { closeModal(); openFfqModal("enter", onLoadedPlan); } },
      { label: "Save", primary: true, onClick: async () => {
        const baseDir = String(state.dataDir || "").replace(/[\\/]+$/, "");
        const sep = baseDir.includes("\\") ? "\\" : "/";
        await invoke("save_epl_grid", { path: `${baseDir}${sep}foodfreq.dat`, rows: ffqRows, footerLines: loaded.footerLines || [] });
        closeModal();
      }},
    ],
    onMount: (bd) => {
      const tb = bd.querySelector("#ffq-tb");
      ffqRows.forEach((r) => {
        const tr = document.createElement("tr");
        tr.innerHTML = `<td>${esc(r.kind)}</td><td><code>${esc(r.code)}</code></td><td>${esc(r.name)}</td><td class="num"><input type="number" step="1" value="${r.grams || 0}" style="width:68px;text-align:right"/></td>`;
        tr.querySelector("input").onchange = (e) => { r.grams = parseFloat(e.target.value) || 0; };
        tb.appendChild(tr);
      });
    },
  });
}

// B12. TInterview — Diet History
export async function openDietHistoryModal(onTransferPlan) {
  let nodes = [];
  try {
    nodes = await invoke("load_interview_cmd");
  } catch (err) {
    openMessageModal({ title: "Diet History", message: String(err) });
    return;
  }
  let selIdx = nodes.findIndex((n) => n.code);
  if (selIdx < 0) selIdx = 0;

  showModal({
    title: "Diet History",
    width: "800px",
    bodyHtml: `
      <div class="dlg-split" style="align-items:stretch">
        <div class="dlg-col" style="flex:1">
          <div class="cn-list" id="int-tree" style="min-height:360px;max-height:400px"></div>
          <div id="int-subpanel" class="dlg-groupbox hidden" style="padding:6px"></div>
        </div>
        <div class="dlg-col" style="width:140px;flex-shrink:0">
          <div style="text-align:center;font-size:11.5px;color:var(--muted)">Frequency<br/>per week</div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px" id="int-freq-grid">
            ${[["0",0],["¼",0.25],["1",1],["2",2],["3",3],["4",4],["5",5],["6",6],["7",7]].map(([lbl,v]) => `<button type="button" data-f="${v}" style="padding:4px 0">${lbl}</button>`).join("")}
          </div>
          <button type="button" id="int-add">Add</button>
          <button type="button" id="int-rep">Replace</button>
          <button type="button" id="int-cnt">Contents</button>
          <button type="button" id="int-rec">Recipe</button>
          <button type="button" id="int-open">Open</button>
          <button type="button" id="int-save">Save</button>
          <button type="button" id="int-xfer" class="btn-primary">Transfer</button>
          <button type="button" id="int-help">Help</button>
          <button type="button" id="int-cancel">Cancel</button>
        </div>
      </div>`,
    onMount: (bd) => {
      const treeEl = bd.querySelector("#int-tree");
      const subEl = bd.querySelector("#int-subpanel");
      const render = () => {
        treeEl.innerHTML = "";
        nodes.forEach((n, idx) => {
          const d = document.createElement("div");
          d.className = "cn-item" + (idx === selIdx ? " selected" : "");
          d.style.paddingLeft = `${8 + n.level * 16}px`;
          d.innerHTML = `<span>${n.code ? "" : "<b>"}${esc(n.name)}${n.code ? "" : "</b>"}</span>${n.code && n.freqPerWeek > 0 ? `<span style="flex-shrink:0;color:var(--accent)">${n.freqPerWeek}/wk</span>` : ""}`;
          d.onclick = () => { selIdx = idx; render(); };
          treeEl.appendChild(d);
        });
      };
      bd.querySelectorAll("#int-freq-grid button").forEach((b) => {
        b.onclick = () => {
          if (nodes[selIdx]?.code) {
            nodes[selIdx].freqPerWeek = parseFloat(b.dataset.f);
            selIdx = Math.min(nodes.length - 1, selIdx + 1);
            render();
          }
        };
      });
      bd.querySelector("#int-add").onclick = () => {
        openFoodSelectModal({
          onPickFood: (h) => {
            const lvl = nodes[selIdx]?.level ?? 1;
            nodes.splice(selIdx + 1, 0, { level: Math.max(1, lvl), code: h.code, name: h.name, freqPerWeek: 1 });
            selIdx += 1;
            render();
          },
        });
      };
      bd.querySelector("#int-rep").onclick = () => {
        if (!nodes[selIdx]) return;
        openFoodSelectModal({
          initialQuery: nodes[selIdx].name,
          onPickFood: (h) => { nodes[selIdx].code = h.code; nodes[selIdx].name = h.name; render(); },
        });
      };
      bd.querySelector("#int-cnt").onclick = async () => {
        const node = nodes[selIdx];
        if (!node?.code) return;
        const hits = await invoke("search_foods_advanced_cmd", { query: node.code, groupPrefixes: [], criteria: [], useNormalPortion: false, kcal: state.kcal, displayIndices: state.displayIndices, limit: 5 });
        const hit = hits.find((x) => x.code === node.code) || hits[0];
        if (!hit) return;
        subEl.classList.remove("hidden");
        subEl.innerHTML = `<div style="font-size:11.5px"><b>Nutrient content per 100 g of ${esc(hit.name)}</b>: ${(hit.extraValues || []).slice(0, 6).map((v, i) => `${state.meta[state.displayIndices[i]]?.short_name || ""}=${v?.toFixed(1) ?? "-"}`).join(" · ")}</div>`;
      };
      bd.querySelector("#int-rec").onclick = async () => {
        const recs = await invoke("get_recipes_cmd");
        subEl.classList.remove("hidden");
        subEl.innerHTML = `<div style="max-height:110px;overflow:auto;font-size:11.5px">${recs.slice(0, 40).map((r) => `<div><code>${esc(r.code)}</code> ${esc(r.name)} (${r.ingredients.length} items)</div>`).join("")}</div>`;
      };
      bd.querySelector("#int-save").onclick = () => {
        localStorage.setItem("nsm1_interview", JSON.stringify(nodes));
        openMessageModal({ title: "Diet History", message: "Diet History state saved locally." });
      };
      bd.querySelector("#int-open").onclick = () => {
        const raw = localStorage.getItem("nsm1_interview");
        if (raw) { try { nodes = JSON.parse(raw); render(); } catch {} }
      };
      bd.querySelector("#int-xfer").onclick = () => {
        const newRows = [];
        let meal = "BREAKFAST";
        for (const n of nodes) {
          if (!n.code && n.level === 0) {
            meal = n.name.toUpperCase();
            newRows.push({ kind: "heading", code: "", name: n.name, grams: 0, portion: "", gramsText: null, meal });
          } else if (n.code && n.freqPerWeek > 0) {
            newRows.push({ kind: "food", code: n.code, name: n.name, grams: Math.round(n.freqPerWeek * 100), portion: `${n.freqPerWeek}/wk`, gramsText: null, meal });
          }
        }
        if (!newRows.length) {
          openMessageModal({ title: "Diet History", message: "No items with frequency > 0 selected." });
          return;
        }
        state.rows = padRows(newRows);
        state.days = 7;
        state.dirty = true;
        closeModal();
        onTransferPlan?.();
      };
      bd.querySelector("#int-help").onclick = () => openHelpModal("contents", 12);
      bd.querySelector("#int-cancel").onclick = closeModal;
      render();
    },
  });
}

// B14. TLebensmittel — Modify food database
export async function openModifyFoodDbModal(onDbChanged) {
  const foods = await invoke("get_all_foods_cmd");
  const colsIdx = state.displayIndices.filter((ni) => state.meta[ni]?.name?.trim());
  let filtered = foods.map((f, i) => ({ f, i }));
  let selPos = 0;
  let verticalView = false;
  let fixedCol = false;
  let foodClip = null;
  let lastQuery = "";

  showModal({
    title: "Food",
    width: "900px",
    bodyHtml: `
      <div class="empf-toolbar">
        <div class="field" style="flex:1;min-width:180px"><label>Additional Information</label><input id="lf-memo" type="text" readonly value="" /></div>
        <div style="display:grid;grid-template-columns:repeat(4,auto);gap:4px">
          <button type="button" id="lf-view">Change view</button>
          <button type="button" id="lf-add">Add food</button>
          <button type="button" id="lf-del">Delete food</button>
          <button type="button" id="lf-help">Help</button>
          <button type="button" id="lf-srch">Search</button>
          <button type="button" id="lf-copy">Copy</button>
          <button type="button" id="lf-paste">Paste</button>
          <button type="button" id="lf-cancel">Cancel</button>
          <button type="button" id="lf-rep" class="hidden">Repeat search</button>
          <button type="button" id="lf-pic">Picture</button>
          <button type="button" id="lf-fix">Fix column</button>
          <button type="button" id="lf-ok" class="btn-primary">OK</button>
        </div>
      </div>
      <div class="modal-scroll" id="lf-wrap" style="max-height:58vh"></div>`,
    onMount: (bd) => {
      const wrap = bd.querySelector("#lf-wrap");
      const memo = bd.querySelector("#lf-memo");
      const fixBtn = bd.querySelector("#lf-fix");
      const repBtn = bd.querySelector("#lf-rep");

      const runSearch = (q) => {
        const ql = q.toLowerCase();
        const start = lastQuery === q ? selPos + 1 : 0;
        lastQuery = q;
        let idx = filtered.findIndex(({ f }, k) => k >= start && (f.name.toLowerCase().includes(ql) || f.code.toLowerCase().includes(ql)));
        if (idx < 0) idx = filtered.findIndex(({ f }) => f.name.toLowerCase().includes(ql) || f.code.toLowerCase().includes(ql));
        if (idx >= 0) { selPos = idx; repBtn.classList.remove("hidden"); render(); }
      };

      const render = () => {
        const cur = filtered[selPos]?.f;
        memo.value = cur ? `${cur.code} · Std: ${cur.default_portion_g} g · Waste: ${cur.kitchen_waste}% · Portions: ${cur.portions?.length || 0}` : "";
        if (verticalView && cur) {
          wrap.innerHTML = `<table class="modal-table"><thead><tr><th>Nutrient</th><th>Unit</th><th class="num">Value / 100g</th></tr></thead><tbody>
            ${colsIdx.map((ni) => `<tr><td>${esc(state.meta[ni]?.name)}</td><td>${esc(state.meta[ni]?.unit)}</td><td class="num"><input class="lf-vn" data-ni="${ni}" type="number" step="0.1" value="${cur.nutrients[ni] >= 0 ? cur.nutrients[ni].toFixed(1) : ""}" style="width:90px;text-align:right"/></td></tr>`).join("")}
          </tbody></table>`;
          wrap.querySelectorAll(".lf-vn").forEach((inp) => {
            inp.onchange = () => {
              const ni = parseInt(inp.dataset.ni, 10);
              const v = parseFloat(inp.value);
              cur.nutrients[ni] = Number.isNaN(v) ? -1 : v;
            };
          });
          return;
        }
        const winStart = Math.max(0, selPos - 10);
        const slice = filtered.slice(winStart, winStart + 120);
        wrap.innerHTML = `<table class="modal-table"><thead><tr>
          <th class="${fixedCol ? "sticky-col" : ""}">Code</th><th class="${fixedCol ? "sticky-col" : ""}">Food</th><th class="num">Std g</th>
          ${colsIdx.map((ni) => `<th class="num">${esc(state.meta[ni]?.short_name || "")}</th>`).join("")}
        </tr></thead><tbody id="lf-tb"></tbody></table>`;
        const tb = wrap.querySelector("#lf-tb");
        slice.forEach(({ f }, offset) => {
          const gi = winStart + offset;
          const tr = document.createElement("tr");
          if (gi === selPos) tr.classList.add("selected");
          tr.innerHTML = `<td><input type="text" maxlength="7" value="${esc(f.code)}" style="width:74px"/></td>
            <td><input type="text" value="${esc(f.name)}" style="width:210px"/></td>
            <td class="num"><input type="number" step="1" value="${f.default_portion_g}" style="width:54px;text-align:right"/></td>
            ${colsIdx.map((ni) => `<td class="num"><input data-ni="${ni}" type="number" step="0.1" value="${f.nutrients[ni] >= 0 ? f.nutrients[ni].toFixed(1) : ""}" style="width:60px;text-align:right"/></td>`).join("")}`;
          tr.onclick = () => { if (selPos !== gi) { selPos = gi; render(); } };
          const inputs = tr.querySelectorAll("input");
          inputs[0].onchange = () => { f.code = inputs[0].value.trim(); };
          inputs[1].onchange = () => { f.name = inputs[1].value; };
          inputs[2].onchange = () => { f.default_portion_g = parseFloat(inputs[2].value) || 0; };
          for (let j = 3; j < inputs.length; j++) {
            inputs[j].onchange = () => {
              const ni = parseInt(inputs[j].dataset.ni, 10);
              const v = parseFloat(inputs[j].value);
              f.nutrients[ni] = Number.isNaN(v) ? -1 : v;
            };
          }
          tb.appendChild(tr);
        });
      };

      bd.querySelector("#lf-view").onclick = () => { verticalView = !verticalView; render(); };
      bd.querySelector("#lf-fix").onclick = () => { fixedCol = !fixedCol; fixBtn.textContent = fixedCol ? "Unfix column" : "Fix column"; render(); };
      bd.querySelector("#lf-add").onclick = () => {
        const nf = { code: `Z${String(foods.length).padStart(6, "0")}`.slice(0, 7), name: "New food", nutrients: new Array(225).fill(-1), default_portion_g: 100, portions: [], kitchen_waste: 0 };
        foods.push(nf);
        filtered.push({ f: nf, i: foods.length - 1 });
        selPos = filtered.length - 1;
        render();
      };
      bd.querySelector("#lf-del").onclick = () => {
        const item = filtered[selPos];
        if (!item) return;
        foods.splice(item.i, 1);
        filtered = foods.map((f, i) => ({ f, i }));
        selPos = Math.min(selPos, Math.max(0, filtered.length - 1));
        render();
      };
      bd.querySelector("#lf-copy").onclick = () => { if (filtered[selPos]) foodClip = JSON.parse(JSON.stringify(filtered[selPos].f)); };
      bd.querySelector("#lf-paste").onclick = () => {
        if (!foodClip || !filtered[selPos]) return;
        const target = filtered[selPos].f;
        target.nutrients = [...foodClip.nutrients];
        target.default_portion_g = foodClip.default_portion_g;
        render();
      };
      bd.querySelector("#lf-srch").onclick = () => openInputBoxModal({ title: "Searching", prompt: "Please enter the food for searching", onOk: runSearch });
      repBtn.onclick = () => { if (lastQuery) runSearch(lastQuery); };
      bd.querySelector("#lf-pic").onclick = () => {
        const f = filtered[selPos]?.f;
        if (f) openMessageModal({ title: "LM_bild", message: `${f.code} — ${f.name}` });
      };
      bd.querySelector("#lf-help").onclick = () => openHelpModal("contents", 15);
      bd.querySelector("#lf-cancel").onclick = closeModal;
      bd.querySelector("#lf-ok").onclick = () => {
        openMessageModal({
          title: "Confirm",
          message: "Do you want to save modifications?",
          buttons: [
            { label: "No" },
            { label: "Yes", primary: true, onClick: async () => {
              await invoke("save_bls_foods_cmd", { foods });
              closeModal();
              onDbChanged?.();
            }},
          ],
        });
      };
      render();
    },
  });
}

// B15 + B16. TFoodselform -> TGesamtBls — Include more foods from other databases
export async function openIncludeFoodsModal(onDbChanged) {
  const ftas = await invoke("list_fta_files_cmd");
  if (!ftas.length) {
    openMessageModal({ title: "Food database selection", message: `No *.fta databases found in ${state.dataDir}` });
    return;
  }
  let selFta = ftas[0];
  showModal({
    title: "Food database selection",
    width: "360px",
    bodyHtml: `
      <div style="font-size:12px;margin-bottom:6px">Please select a database from which you want to import foods</div>
      <div class="cn-list" id="fta-list" style="min-height:140px;max-height:220px"></div>`,
    buttons: [
      { label: "Cancel", onClick: closeModal },
      { label: "OK", primary: true, onClick: async () => {
        closeModal();
        await openTransferFtaModal(selFta, onDbChanged);
      }},
    ],
    onMount: (bd) => {
      const box = bd.querySelector("#fta-list");
      const render = () => {
        box.innerHTML = "";
        ftas.forEach((f) => {
          const d = document.createElement("div");
          d.className = "cn-item" + (f === selFta ? " selected" : "");
          d.innerHTML = `<span>${esc(f)}</span>`;
          d.onclick = () => { selFta = f; render(); };
          d.ondblclick = async () => { closeModal(); await openTransferFtaModal(selFta, onDbChanged); };
          box.appendChild(d);
        });
      };
      render();
    },
  });
}

async function openTransferFtaModal(fileName, onDbChanged) {
  const extFoods = await invoke("load_fta_foods_cmd", { fileName });
  const marked = new Set();
  let filterQ = "";
  showModal({
    title: "Include more foods",
    width: "760px",
    bodyHtml: `
      <div style="font-size:12px;margin-bottom:6px">Please mark the foods for the transfer into the standard database</div>
      <div class="dlg-split" style="align-items:flex-start">
        <div class="modal-scroll" style="flex:1;max-height:360px"><table class="modal-table">
          <thead><tr><th>Code</th><th>Foods</th><th>Use</th><th class="num">kJ</th></tr></thead>
          <tbody id="gb-tb"></tbody>
        </table></div>
        <div class="dlg-vbtns" style="width:120px">
          <button type="button" id="gb-srch">Searching</button>
          <button type="button" id="gb-mark">Mark</button>
          <button type="button" id="gb-all">All</button>
          <button type="button" id="gb-help">Help</button>
          <button type="button" id="gb-cancel">Cancel</button>
          <button type="button" id="gb-save" class="btn-primary">Save and Close</button>
        </div>
      </div>`,
    onMount: (bd) => {
      let cur = 0;
      const tb = bd.querySelector("#gb-tb");
      const view = () => {
        const ql = filterQ.toLowerCase();
        const rows = (ql ? extFoods.filter((f) => f.name.toLowerCase().includes(ql) || f.code.toLowerCase().includes(ql)) : extFoods).slice(0, 400);
        tb.innerHTML = "";
        rows.forEach((f, idx) => {
          const tr = document.createElement("tr");
          if (idx === cur) tr.classList.add("selected");
          const on = marked.has(f.code);
          tr.innerHTML = `<td><code>${esc(f.code)}</code></td><td>${esc(f.name)}</td><td>${on ? "X" : ""}</td><td class="num">${f.nutrients[0] >= 0 ? Math.round(f.nutrients[0]) : ""}</td>`;
          tr.onclick = () => { cur = idx; view(); };
          tr.ondblclick = () => { if (on) marked.delete(f.code); else marked.add(f.code); view(); };
          tb.appendChild(tr);
        });
      };
      bd.querySelector("#gb-srch").onclick = () => {
        if (filterQ) { filterQ = ""; bd.querySelector("#gb-srch").textContent = "Searching"; view(); return; }
        openInputBoxModal({ title: "Searching", prompt: "Food name:", onOk: (q) => { filterQ = q; bd.querySelector("#gb-srch").textContent = q ? "Back" : "Searching"; cur = 0; view(); } });
      };
      bd.querySelector("#gb-mark").onclick = () => {
        const ql = filterQ.toLowerCase();
        const rows = (ql ? extFoods.filter((f) => f.name.toLowerCase().includes(ql)) : extFoods);
        const f = rows[cur];
        if (f) { if (marked.has(f.code)) marked.delete(f.code); else marked.add(f.code); view(); }
      };
      bd.querySelector("#gb-all").onclick = () => { extFoods.forEach((f) => marked.add(f.code)); view(); };
      bd.querySelector("#gb-help").onclick = () => openHelpModal("contents", 16);
      bd.querySelector("#gb-cancel").onclick = closeModal;
      bd.querySelector("#gb-save").onclick = async () => {
        const base = await invoke("get_all_foods_cmd");
        const byCode = new Map(base.map((f, i) => [f.code, i]));
        extFoods.filter((f) => marked.has(f.code)).forEach((f) => {
          if (byCode.has(f.code)) base[byCode.get(f.code)] = f;
          else base.push(f);
        });
        await invoke("save_bls_foods_cmd", { foods: base });
        closeModal();
        onDbChanged?.();
      };
      view();
    },
  });
}

// B17. TPortionsgroessen — Change portion sizes
export async function openEditPortionSizesModal(onDbChanged) {
  const foods = await invoke("get_all_foods_cmd");
  let selIdx = 0;
  if (state.rows[state.activeCell.row]?.code) {
    const idx = foods.findIndex((f) => f.code === state.rows[state.activeCell.row].code);
    if (idx >= 0) selIdx = idx;
  }
  const units = state.portionUnits?.length ? state.portionUnits : ["1 tbsp", "1 tsp", "1 cup", "1 slice", "1 piece"];

  showModal({
    title: "Portion sizes",
    width: "600px",
    bodyHtml: `
      <div class="dlg-split" style="align-items:flex-start">
        <div class="dlg-col" style="flex:1">
          <div class="modal-scroll" style="max-height:330px"><table class="modal-table">
            <thead><tr><th>Food</th><th>Portion sizes</th><th class="num">Amount</th></tr></thead>
            <tbody id="pg-tb"></tbody>
          </table></div>
          <div id="pg-units" class="cn-list hidden" style="min-height:110px;max-height:140px;margin-top:6px"></div>
        </div>
        <div class="dlg-vbtns" style="width:96px">
          <button type="button" id="pg-ok" class="btn-primary">OK</button>
          <button type="button" id="pg-cancel">Cancel</button>
          <button type="button" id="pg-help">Help</button>
          <button type="button" id="pg-srch">Search</button>
          <button type="button" id="pg-ins">Insert</button>
          <button type="button" id="pg-del">Delete</button>
        </div>
      </div>`,
    onMount: (bd) => {
      const tb = bd.querySelector("#pg-tb");
      const unitsBox = bd.querySelector("#pg-units");
      let selPortionIdx = -1;

      const render = () => {
        const f = foods[selIdx];
        tb.innerHTML = "";
        if (!f) return;
        const rows = [{ label: "Standard portion:", grams: f.default_portion_g, std: true }, ...(f.portions || [])];
        rows.forEach((p, idx) => {
          const tr = document.createElement("tr");
          if (idx - 1 === selPortionIdx) tr.classList.add("selected");
          tr.innerHTML = `<td style="max-width:190px;overflow:hidden;text-overflow:ellipsis" title="${idx === 0 ? esc(f.name) : ""}">${idx === 0 ? esc(f.name) : ""}</td>
            <td>${p.std ? "Standard portion:" : `<input type="text" value="${esc(p.label)}" style="width:125px"/>`}</td>
            <td class="num"><input type="number" step="1" value="${Math.round(p.grams || 0)}" style="width:64px;text-align:right"/></td>`;
          tr.onclick = () => {
            selPortionIdx = idx - 1;
            Array.from(tb.children).forEach((rowEl, ri) => rowEl.classList.toggle("selected", ri === idx));
          };
          const inps = tr.querySelectorAll("input");
          if (p.std) {
            inps[0].onchange = () => { f.default_portion_g = parseFloat(inps[0].value) || 0; };
          } else {
            inps[0].onchange = () => { f.portions[idx - 1].label = inps[0].value; };
            inps[1].onchange = () => { f.portions[idx - 1].grams = parseFloat(inps[1].value) || 0; };
          }
          tb.appendChild(tr);
        });
      };

      unitsBox.innerHTML = units.map((u) => `<div class="cn-item"><span>${esc(u)}</span></div>`).join("");
      unitsBox.querySelectorAll(".cn-item").forEach((el) => {
        el.ondblclick = () => {
          foods[selIdx].portions.push({ label: el.textContent, grams: 100 });
          unitsBox.classList.add("hidden");
          render();
        };
      });

      bd.querySelector("#pg-srch").onclick = () => {
        openInputBoxModal({
          title: "Searching",
          prompt: "Food name:",
          onOk: (q) => {
            const idx = foods.findIndex((f) => f.name.toLowerCase().includes(q.toLowerCase()));
            if (idx >= 0) { selIdx = idx; selPortionIdx = -1; render(); }
          },
        });
      };
      bd.querySelector("#pg-ins").onclick = () => unitsBox.classList.toggle("hidden");
      bd.querySelector("#pg-del").onclick = () => {
        if (selPortionIdx >= 0 && foods[selIdx]?.portions[selPortionIdx]) {
          foods[selIdx].portions.splice(selPortionIdx, 1);
          selPortionIdx = -1;
          render();
        }
      };
      bd.querySelector("#pg-help").onclick = () => openHelpModal("contents", 17);
      bd.querySelector("#pg-cancel").onclick = closeModal;
      bd.querySelector("#pg-ok").onclick = () => {
        openMessageModal({
          title: "Confirm",
          message: "Do you want to save modifications?",
          buttons: [
            { label: "No" },
            { label: "Yes", primary: true, onClick: async () => {
              await invoke("save_bls_foods_cmd", { foods });
              closeModal();
              onDbChanged?.();
            }},
          ],
        });
      };
      render();
    },
  });
}

// B18. TRezepte — Reading and changing of recipes
export async function openRecipesModal({ prefillRecipe = null, onDbChanged } = {}) {
  const recipes = await invoke("get_recipes_cmd");
  if (prefillRecipe) recipes.unshift(prefillRecipe);
  let selRecIdx = 0;
  let selIngIdx = 0;
  let activeScheme = state.retention[0] || null;
  let yieldPct = activeScheme ? Math.round(activeScheme.yieldRatio * 100) : 100;

  showModal({
    title: "Reading and changing of recipes",
    width: "860px",
    bodyHtml: `
      <div style="font-size:11.5px;color:var(--muted);margin-bottom:4px">Please choose a recipe and edit it in the right tables</div>
      <div class="dlg-split" style="align-items:flex-start">
        <div class="dlg-col" style="width:240px;flex-shrink:0">
          <div class="cn-list" id="rz-list" style="min-height:175px;height:175px"></div>
          <label style="font-size:11.5px;color:var(--muted)">Annotations</label>
          <textarea id="rz-notes" rows="3"></textarea>
          <fieldset class="dlg-groupbox">
            <legend>Recipe</legend>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px">
              <button type="button" id="rz-srch">Search</button>
              <button type="button" id="rz-recalc">Recalculate</button>
              <button type="button" id="rz-print">Print preview</button>
              <button type="button" id="rz-copy" style="font-size:11px;padding:4px">Copy to main spreadsheet</button>
            </div>
          </fieldset>
        </div>
        <div class="dlg-col" style="flex:1">
          <div class="dlg-split" style="align-items:flex-start">
            <div class="modal-scroll" style="flex:1;height:185px"><table class="modal-table">
              <thead><tr><th class="num">Amount</th><th>Code</th><th>Food</th></tr></thead>
              <tbody id="rz-ing-tb"></tbody>
            </table></div>
            <fieldset class="dlg-groupbox" style="width:110px;flex-shrink:0">
              <legend>Food</legend>
              <button type="button" id="rz-add">Add</button>
              <button type="button" id="rz-del">Delete</button>
              <hr style="width:100%;border:none;border-top:1px solid var(--border);margin:2px 0"/>
              <button type="button" id="rz-help">Help</button>
              <button type="button" id="rz-cancel">Cancel</button>
              <button type="button" id="rz-save" class="btn-primary">Save</button>
            </fieldset>
          </div>
          <div style="font-size:11.5px;margin-top:2px">Yield and Retention during the preparation of the recipe</div>
          <div class="dlg-split" style="align-items:flex-start">
            <div class="dlg-col" style="width:170px;flex-shrink:0">
              <div class="flex-row" style="gap:6px;flex-wrap:nowrap"><label style="white-space:nowrap">Yield (%)</label><input id="rz-yield" type="number" min="1" max="500" value="${yieldPct}" style="width:68px" /></div>
              <div class="modal-scroll" style="height:140px"><table class="modal-table">
                <thead><tr><th>Nutrient</th><th class="num">Yield</th></tr></thead>
                <tbody id="rz-ret-tb"></tbody>
              </table></div>
            </div>
            <fieldset class="dlg-groupbox" style="flex:1">
              <legend>Retention-schemes</legend>
              <div class="retention-grid" id="rz-schemes"></div>
            </fieldset>
          </div>
        </div>
      </div>`,
    onMount: (bd) => {
      const listEl = bd.querySelector("#rz-list");
      const ingTb = bd.querySelector("#rz-ing-tb");
      const retTb = bd.querySelector("#rz-ret-tb");
      const notesEl = bd.querySelector("#rz-notes");
      const yieldInp = bd.querySelector("#rz-yield");
      const schEl = bd.querySelector("#rz-schemes");

      const renderSchemes = () => {
        schEl.innerHTML = "";
        (state.retention || []).forEach((s) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.textContent = `${s.name}`;
          if (activeScheme?.id === s.id) btn.className = "btn-primary";
          btn.title = s.groupLabel;
          btn.onclick = () => {
            activeScheme = s;
            yieldPct = Math.round(s.yieldRatio * 100);
            yieldInp.value = String(yieldPct);
            renderSchemes();
            renderRetention();
          };
          schEl.appendChild(btn);
        });
      };

      const renderRetention = () => {
        retTb.innerHTML = "";
        state.displayIndices.slice(0, 12).forEach((ni) => {
          const m = state.meta[ni];
          if (!m?.name?.trim()) return;
          const rf = activeScheme?.factors?.[ni] ?? 1;
          const tr = document.createElement("tr");
          tr.innerHTML = `<td>${esc(m.short_name || m.name)}</td><td class="num">${Math.round(rf * 100)}%</td>`;
          retTb.appendChild(tr);
        });
      };

      const render = () => {
        listEl.innerHTML = "";
        recipes.forEach((r, idx) => {
          const d = document.createElement("div");
          d.className = "cn-item" + (idx === selRecIdx ? " selected" : "");
          d.innerHTML = `<span>${esc(r.name)}</span>`;
          d.onclick = () => { selRecIdx = idx; selIngIdx = 0; render(); };
          listEl.appendChild(d);
        });
        const rec = recipes[selRecIdx];
        notesEl.value = rec?.notes || "";
        ingTb.innerHTML = "";
        (rec?.ingredients || []).forEach((ing, idx) => {
          const tr = document.createElement("tr");
          if (idx === selIngIdx) tr.classList.add("selected");
          tr.innerHTML = `<td class="num"><input type="number" step="1" value="${Math.round(ing.grams)}" style="width:60px;text-align:right"/></td>
            <td><code>${esc(ing.code)}</code></td><td>${esc(ing.name)}</td>`;
          tr.onclick = () => {
            selIngIdx = idx;
            Array.from(ingTb.children).forEach((rowEl, ri) => rowEl.classList.toggle("selected", ri === idx));
          };
          tr.querySelector("input").onchange = (e) => { ing.grams = parseNativeFloat(e.target.value) || 0; };
          ingTb.appendChild(tr);
        });
      };

      notesEl.onchange = () => { if (recipes[selRecIdx]) recipes[selRecIdx].notes = notesEl.value; };
      yieldInp.onchange = () => { yieldPct = Math.max(1, parseNativeFloat(yieldInp.value) || 100); };
      bd.querySelector("#rz-srch").onclick = () => {
        openInputBoxModal({
          title: "Search recipe",
          prompt: "Recipe name:",
          onOk: (q) => {
            const idx = recipes.findIndex((r) => r.name.toLowerCase().includes(q.toLowerCase()));
            if (idx >= 0) { selRecIdx = idx; render(); }
          },
        });
      };
      bd.querySelector("#rz-add").onclick = () => {
        const rec = recipes[selRecIdx];
        if (!rec) return;
        openFoodSelectModal({
          onPickFood: (h) => {
            if (h.code.startsWith("_")) {
              openMessageModal({ title: "Recipe", message: "A recipe cannot contain another recipe." });
              return;
            }
            rec.ingredients.push({ grams: h.defaultPortionG > 0 ? h.defaultPortionG : 100, code: h.code, name: h.name });
            render();
          },
        });
      };
      bd.querySelector("#rz-del").onclick = () => {
        const rec = recipes[selRecIdx];
        if (rec?.ingredients[selIngIdx]) { rec.ingredients.splice(selIngIdx, 1); selIngIdx = Math.max(0, selIngIdx - 1); render(); }
      };
      bd.querySelector("#rz-recalc").onclick = renderRetention;
      bd.querySelector("#rz-copy").onclick = () => {
        const rec = recipes[selRecIdx];
        if (!rec) return;
        commitMutation((s) => {
          s.rows[s.activeCell.row] = { kind: "food", code: rec.code, name: rec.name, grams: Math.round(rec.yieldGrams || 100), portion: "", gramsText: null, meal: s.rows[s.activeCell.row]?.meal || "BREAKFAST" };
        });
        closeModal();
      };
      bd.querySelector("#rz-print").onclick = async () => {
        const rec = recipes[selRecIdx];
        if (rec) await openGeneratedRtfPublic([{ title: `Recipe: ${rec.name}`, headers: ["Amount (g)", "Code", "Ingredient"], rows: rec.ingredients.map((i) => [i.grams.toFixed(1), i.code, i.name]) }]);
      };
      bd.querySelector("#rz-help").onclick = () => openHelpModal("contents", 18);
      bd.querySelector("#rz-cancel").onclick = closeModal;
      bd.querySelector("#rz-save").onclick = async () => {
        const rec = recipes[selRecIdx];
        if (!rec) return;
        const tot = rec.ingredients.reduce((a, b) => a + (b.grams || 0), 0);
        if (tot > 10000) {
          openMessageModal({ title: "Recipe", message: "Maximum total weight of a recipe is 10000 g." });
          return;
        }
        await invoke("save_recipe_cmd", {
          recipe: rec,
          yieldRatio: Math.max(0.01, yieldPct / 100),
          retentionFactors: activeScheme?.factors || new Array(225).fill(1),
        });
        closeModal();
        onDbChanged?.();
      };
      renderSchemes();
      renderRetention();
      render();
    },
  });
}

export function saveRecordAsRecipe(onDbChanged) {
  const ings = state.rows
    .filter((r) => r.kind === "food" && r.grams > 0)
    .map((r) => ({ grams: r.grams, code: r.code, name: r.name }));
  if (!ings.length) {
    openMessageModal({ title: "Save food record as recipe", message: "The current food record contains no foods." });
    return;
  }
  if (ings.some((i) => i.code.startsWith("_"))) {
    openMessageModal({ title: "Save food record as recipe", message: "A recipe cannot contain another recipe." });
    return;
  }
  const tot = ings.reduce((a, b) => a + b.grams, 0);
  if (tot > 10000) {
    openMessageModal({ title: "Save food record as recipe", message: "Total weight exceeds maximum 10000 g." });
    return;
  }
  openInputBoxModal({
    title: "Save food record as recipe",
    prompt: "Please enter a name for the recipe:",
    value: "My Recipe",
    onOk: (nm) => {
      if (!nm.trim()) return;
      const code = `_${nm.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6).padEnd(6, "0")}`;
      openRecipesModal({
        prefillRecipe: { code, name: nm.trim(), yieldGrams: tot, ingredients: ings, notes: "" },
        onDbChanged,
      });
    },
  });
}

// Food > Save foods in a file / Import foods from file
export async function exportFoodsFile() {
  const p = await save({ filters: [{ name: "Text File", extensions: ["txt"] }], defaultPath: "lebensmittel.txt" });
  if (!p) return;
  const saved = await invoke("export_foods_txt_cmd", { path: p });
  openMessageModal({ title: "Save foods in a file", message: `Exported food database to ${saved}` });
}

export async function importFoodsFile(onDbChanged) {
  const p = await open({ filters: [{ name: "Text File", extensions: ["txt"] }] });
  if (!p) return;
  const n = await invoke("import_foods_txt_cmd", { path: p });
  openMessageModal({ title: "Import foods from file", message: `Imported ${n} food records into active database.` });
  onDbChanged?.();
}

// B22. TBeschreibungen — Modification of nutrient description, headings and groups for energy values
export function openDescriptionsModal(onDbChanged) {
  let meta = JSON.parse(JSON.stringify(state.meta));
  let headings = [...state.headings];
  let activities = state.activities.map((a) => [...a]);
  let tab = 0;

  showModal({
    title: "Modification of nutrient description, headings and groups for energy values",
    width: "700px",
    footerAlign: "between",
    bodyHtml: `
      <div class="tab-bar" id="be-tabs">
        <button type="button" class="active" data-t="0">Nutrients</button>
        <button type="button" data-t="1">Headings</button>
        <button type="button" data-t="2">Activities for energy requirement</button>
        <button type="button" data-t="3">Foods for deficit supply</button>
      </div>
      <div class="modal-scroll" id="be-body" style="max-height:360px"></div>`,
    buttons: [
      { label: "Reset", left: true, onClick: (bd) => {
        meta = JSON.parse(JSON.stringify(state.meta));
        headings = [...state.headings];
        activities = state.activities.map((a) => [...a]);
        bd.dispatchEvent(new CustomEvent("be-render"));
      }},
      { label: "Help", onClick: () => openHelpModal("contents", 23) },
      { label: "Cancel", onClick: closeModal },
      { label: "OK", primary: true, onClick: async () => {
        await invoke("save_sprache_cmd", { meta, headings, activities });
        closeModal();
        onDbChanged?.();
      }},
    ],
    onMount: (bd) => {
      const body = bd.querySelector("#be-body");
      const render = () => {
        bd.querySelectorAll("#be-tabs button").forEach((b) => b.classList.toggle("active", parseInt(b.dataset.t, 10) === tab));
        if (tab === 0) {
          body.innerHTML = `<table class="modal-table"><thead><tr><th class="num">No.</th><th>Name long</th><th>Name short</th><th>Unit</th><th class="num">Decimals</th></tr></thead><tbody>
            ${meta.filter((m) => m.name.trim()).map((m) => `<tr>
              <td class="num">${m.index + 1}</td>
              <td><input data-i="${m.index}" data-k="name" value="${esc(m.name)}" style="width:180px"/></td>
              <td><input data-i="${m.index}" data-k="short_name" value="${esc(m.short_name)}" style="width:100px"/></td>
              <td><input data-i="${m.index}" data-k="unit" value="${esc(m.unit)}" style="width:65px"/></td>
              <td class="num"><input data-i="${m.index}" data-k="decimals" type="number" min="0" max="4" value="${m.decimals}" style="width:52px;text-align:right"/></td>
            </tr>`).join("")}</tbody></table>`;
          body.querySelectorAll("input").forEach((inp) => {
            inp.onchange = () => {
              const m = meta[parseInt(inp.dataset.i, 10)];
              if (!m) return;
              if (inp.dataset.k === "decimals") m.decimals = parseInt(inp.value, 10) || 0;
              else m[inp.dataset.k] = inp.value;
            };
          });
        } else if (tab === 1) {
          body.innerHTML = `<table class="modal-table"><thead><tr><th>#</th><th>Heading label</th></tr></thead><tbody>
            ${headings.map((h, i) => `<tr><td>${i + 1}</td><td><input data-i="${i}" value="${esc(h)}" style="width:260px"/></td></tr>`).join("")}</tbody></table>`;
          body.querySelectorAll("input").forEach((inp) => { inp.onchange = () => { headings[parseInt(inp.dataset.i, 10)] = inp.value; }; });
        } else if (tab === 2) {
          body.innerHTML = `<table class="modal-table"><thead><tr><th>Type</th><th>Activity / Sport</th><th class="num">kJ/(kg*h)</th></tr></thead><tbody>
            ${activities.map((a, i) => `<tr><td>${i < 31 ? "Occupation" : "Sport"}</td>
              <td><input data-i="${i}" data-k="1" value="${esc(a[1])}" style="width:260px"/></td>
              <td class="num"><input data-i="${i}" data-k="0" type="number" min="0" value="${a[0]}" style="width:74px;text-align:right"/></td></tr>`).join("")}</tbody></table>`;
          body.querySelectorAll("input").forEach((inp) => {
            inp.onchange = () => {
              const idx = parseInt(inp.dataset.i, 10);
              activities[idx][parseInt(inp.dataset.k, 10)] = inp.dataset.k === "0" ? (parseInt(inp.value, 10) || 0) : inp.value;
            };
          });
        } else {
          body.innerHTML = `<div style="padding:12px;font-size:12px;color:var(--muted)">Deficit supply lists map nutrient shortfalls in <code>deckung.dat</code>. Edit via <code>deckung.dat</code> in ${esc(state.dataDir)}.</div>`;
        }
      };
      bd.addEventListener("be-render", render);
      bd.querySelectorAll("#be-tabs button").forEach((b) => { b.onclick = () => { tab = parseInt(b.dataset.t, 10); render(); }; });
      render();
    },
  });
}

// B23. TFKonvert — Import of data from a previous version of NutriSurvey
export function openImportPreviousModal(onDbChanged) {
  let srcDir = "";
  showModal({
    title: "FKonvert",
    width: "551px",
    bodyHtml: `
      <div style="font-size:12px;margin-bottom:8px">Please choose the directory of the previous NutriSurvey version and items to import:</div>
      <div class="dlg-split" style="align-items:flex-start">
        <div class="dlg-col" style="width:220px">
          <button type="button" id="fk-browse">Browse source folder...</button>
          <div id="fk-dir" style="font-size:11.5px;color:var(--muted);word-break:break-all">No directory selected</div>
        </div>
        <div class="dlg-col" style="flex:1">
          <label class="dlg-radio"><input type="checkbox" id="fk-foods" checked /> Foods and recipes</label>
          <label class="dlg-radio" style="opacity:0.5"><input type="checkbox" disabled /> Client databases (disabled)</label>
          <label class="dlg-radio" style="opacity:0.5"><input type="checkbox" disabled /> Diet selection files (disabled)</label>
          <label class="dlg-radio"><input type="checkbox" id="fk-def" /> Foods for deficit supply</label>
          <label class="dlg-radio"><input type="checkbox" id="fk-rcd" /> Recommendation files</label>
          <label class="dlg-radio"><input type="checkbox" id="fk-ffq" /> Food Frequency</label>
        </div>
      </div>`,
    buttons: [
      { label: "Help", onClick: () => openHelpModal("contents", 24) },
      { label: "Cancel", onClick: closeModal },
      { label: "OK", primary: true, onClick: async (bd) => {
        if (!srcDir) { openMessageModal({ title: "FKonvert", message: "Please select a source directory first." }); return; }
        const copied = await invoke("import_previous_version_cmd", {
          srcDir,
          importFoods: bd.querySelector("#fk-foods").checked,
          importDef: bd.querySelector("#fk-def").checked,
          importRcd: bd.querySelector("#fk-rcd").checked,
          importFfq: bd.querySelector("#fk-ffq").checked,
        });
        closeModal();
        openMessageModal({ title: "FKonvert", message: copied.length ? `Imported: ${copied.join(", ")}` : "No matching legacy files found." });
        if (copied.length) onDbChanged?.();
      }},
    ],
    onMount: (bd) => {
      bd.querySelector("#fk-browse").onclick = async () => {
        const d = await open({ directory: true, multiple: false });
        if (d) { srcDir = d; bd.querySelector("#fk-dir").textContent = d; }
      };
    },
  });
}

// B24 + B25. Tanth_cf -> TGrafikanthro — Individual anthropometric assessment
export async function openAnthroModal() {
  let children = [];
  try {
    children = await invoke("load_anthro_children_cmd");
  } catch (err) {
    openMessageModal({ title: "Anthropometry", message: String(err) });
    return;
  }
  if (!children.length) {
    children = [{ name: "Sample Child", sex: "girl", birthdate: "01.01.2022", info: "", visits: [{ date: "01.06.2023", weightKg: 10.2, heightCm: 78.0 }] }];
  }
  let cIdx = 0;
  let vIdx = 0;

  const parseDmy = (s) => {
    const [d, m, y] = String(s || "").split(".").map((n) => parseInt(n, 10));
    if (!d || !m || !y) return null;
    return Date.UTC(y, m - 1, d);
  };
  const calcAgeDays = (dob, exam) => {
    const a = parseDmy(dob), b = parseDmy(exam);
    if (a == null || b == null) return 365;
    return Math.max(0, Math.round((b - a) / 86400000));
  };

  showModal({
    title: "Anthropometry",
    width: "900px",
    bodyHtml: `
      <div class="flex-row" style="justify-content:space-between;margin-bottom:6px">
        <div class="flex-row" style="gap:4px">
          <button type="button" id="an-new">New Subject</button>
          <button type="button" id="an-save" disabled>Save subject</button>
          <button type="button" id="an-ins">Insert Row</button>
          <button type="button" id="an-delr">Delete Row</button>
          <button type="button" id="an-dels">Delete subject</button>
          <button type="button" id="an-print">Print</button>
        </div>
        <b style="font-size:13px">Anthropometry child</b>
      </div>
      <div class="dlg-split" style="align-items:flex-start">
        <div class="dlg-col" style="width:416px;flex-shrink:0">
          <div class="flex-row" style="justify-content:space-between">
            <div class="field"><label>Date of Birth</label><input id="an-dob" type="text" placeholder="dd.mm.yyyy" style="width:110px" /></div>
            <div class="dlg-col" style="gap:4px">
              <label class="dlg-radio"><input type="radio" name="an-sex" value="girl" /> Girl</label>
              <label class="dlg-radio"><input type="radio" name="an-sex" value="boy" /> Boy</label>
            </div>
          </div>
          <div class="modal-scroll" style="height:280px"><table class="modal-table compact-table">
            <thead><tr><th>Exam date</th><th class="num">Wt</th><th class="num">Ht</th><th class="num">WAZ</th><th class="num">HAZ</th><th class="num">WHZ</th><th class="num">BMI</th><th class="num">BMIZ</th></tr></thead>
            <tbody id="an-pg"></tbody>
          </table></div>
        </div>
        <div class="dlg-col" style="flex:1">
          <div class="dlg-split" style="align-items:flex-start">
            <div class="dlg-col" style="flex:1">
              <div class="field"><label>Name</label><input id="an-name" type="text" /></div>
              <div class="field"><label>Additional Information</label><textarea id="an-info" rows="2"></textarea></div>
            </div>
            <div class="dlg-col" style="width:170px;flex-shrink:0">
              <label style="font-size:11.5px;color:var(--muted)">Please select a child</label>
              <div class="cn-list" id="an-list" style="min-height:105px;height:105px"></div>
            </div>
          </div>
          <fieldset class="dlg-groupbox">
            <legend>Result</legend>
            <div style="display:grid;grid-template-columns:118px minmax(0, 1fr) 74px 58px;gap:6px;align-items:center;font-size:11.5px">
              <span></span><span>Percentile (0..100)</span><span class="num">% of median</span><span class="num">Z-score</span>
              <span>Weight-for-Age</span><div class="anthro-track"><div class="anthro-marker" id="mk-w"></div></div><b class="num" id="pm-w">—</b><b class="num" id="zs-w">—</b>
              <span>Height-for-Age</span><div class="anthro-track"><div class="anthro-marker" id="mk-h"></div></div><b class="num" id="pm-h">—</b><b class="num" id="zs-h">—</b>
              <span>Weight-for-Height</span><div class="anthro-track"><div class="anthro-marker" id="mk-wh"></div></div><b class="num" id="pm-wh">—</b><b class="num" id="zs-wh">—</b>
            </div>
            <div style="text-align:right;font-size:11.5px;margin-top:4px"><b id="an-mos">—</b> Months</div>
          </fieldset>
          <div class="flex-row" style="gap:8px">
            <button type="button" id="an-c1" style="flex:1">Charts one time point</button>
            <button type="button" id="an-c2" style="flex:1">Charts anthropometric development</button>
          </div>
        </div>
      </div>`,
    buttons: [
      { label: "Help", onClick: () => openHelpModal("contents", 25) },
      { label: "Close", primary: true, onClick: closeModal },
    ],
    onMount: (bd) => {
      const saveBtn = bd.querySelector("#an-save");
      const markDirty = () => { saveBtn.disabled = false; };
      const computeVisitMetrics = async (ch, vis) => {
        try {
          return await invoke("compute_anthro_cmd", {
            sex: ch.sex.toLowerCase().startsWith("b") || ch.sex === "m" ? "m" : "w",
            ageDays: calcAgeDays(ch.birthdate, vis.date),
            weightKg: vis.weightKg,
            heightCm: vis.heightCm,
          });
        } catch {
          return null;
        }
      };

      const render = async () => {
        const listEl = bd.querySelector("#an-list");
        listEl.innerHTML = "";
        children.forEach((c, idx) => {
          const d = document.createElement("div");
          d.className = "cn-item" + (idx === cIdx ? " selected" : "");
          d.innerHTML = `<span>${esc(c.name || "(Unnamed)")}</span>`;
          d.onclick = () => { cIdx = idx; vIdx = 0; render(); };
          listEl.appendChild(d);
        });
        const ch = children[cIdx];
        if (!ch) return;
        bd.querySelector("#an-dob").value = ch.birthdate || "";
        bd.querySelector("#an-name").value = ch.name || "";
        bd.querySelector("#an-info").value = ch.info || "";
        const isBoy = ch.sex.toLowerCase().startsWith("b") || ch.sex === "m";
        bd.querySelector(`input[name="an-sex"][value="${isBoy ? "boy" : "girl"}"]`).checked = true;

        const pg = bd.querySelector("#an-pg");
        pg.innerHTML = "";
        const results = await Promise.all(ch.visits.map((v) => computeVisitMetrics(ch, v)));
        ch.visits.forEach((v, idx) => {
          const r = results[idx];
          const tr = document.createElement("tr");
          if (idx === vIdx) tr.classList.add("selected");
          const fmtZ = (z) => z != null ? z.toFixed(2) : "—";
          tr.innerHTML = `<td><input type="text" value="${esc(v.date)}" style="width:74px;padding:2px 4px"/></td>
            <td class="num"><input type="number" step="0.1" value="${v.weightKg}" style="width:44px;padding:2px 3px;text-align:right"/></td>
            <td class="num"><input type="number" step="0.1" value="${v.heightCm}" style="width:46px;padding:2px 3px;text-align:right"/></td>
            <td class="num">${fmtZ(r?.waz)}</td><td class="num">${fmtZ(r?.haz)}</td><td class="num">${fmtZ(r?.whz)}</td>
            <td class="num">${r ? r.bmi.toFixed(1) : "—"}</td><td class="num">${fmtZ(r?.bmiz)}</td>`;
          tr.onclick = () => { vIdx = idx; render(); };
          const inps = tr.querySelectorAll("input");
          inps[0].onchange = () => { v.date = inps[0].value; markDirty(); render(); };
          inps[1].onchange = () => { v.weightKg = parseNativeFloat(inps[1].value) || 0; markDirty(); render(); };
          inps[2].onchange = () => { v.heightCm = parseNativeFloat(inps[2].value) || 0; markDirty(); render(); };
          pg.appendChild(tr);
        });

        const curRes = results[vIdx] || results[0];
        const setBar = (idMk, idPm, idZs, pct, pm, z) => {
          bd.querySelector(idMk).style.left = `${Math.max(2, Math.min(98, pct ?? 50))}%`;
          bd.querySelector(idPm).textContent = pm != null ? `${pm.toFixed(1)}%` : "—";
          bd.querySelector(idZs).textContent = z != null ? z.toFixed(2) : "—";
        };
        setBar("#mk-w", "#pm-w", "#zs-w", curRes?.wPct, curRes?.wPctMed, curRes?.waz);
        setBar("#mk-h", "#pm-h", "#zs-h", curRes?.hPct, curRes?.hPctMed, curRes?.haz);
        setBar("#mk-wh", "#pm-wh", "#zs-wh", curRes?.whPct, curRes?.whPctMed, curRes?.whz);
        bd.querySelector("#an-mos").textContent = curRes ? curRes.ageMonths.toFixed(1) : "—";
      };

      bd.querySelector("#an-dob").onchange = (e) => { children[cIdx].birthdate = e.target.value; markDirty(); render(); };
      bd.querySelector("#an-name").onchange = (e) => { children[cIdx].name = e.target.value; markDirty(); render(); };
      bd.querySelector("#an-info").onchange = (e) => { children[cIdx].info = e.target.value; markDirty(); };
      bd.querySelectorAll('input[name="an-sex"]').forEach((r) => {
        r.onchange = () => { children[cIdx].sex = r.value; markDirty(); render(); };
      });
      bd.querySelector("#an-new").onclick = () => {
        children.push({ name: "New Child", sex: "girl", birthdate: "01.01.2023", info: "", visits: [{ date: "01.01.2024", weightKg: 9.0, heightCm: 74.0 }] });
        cIdx = children.length - 1; vIdx = 0; markDirty(); render();
      };
      bd.querySelector("#an-save").onclick = async () => {
        await invoke("save_anthro_children_cmd", { children });
        saveBtn.disabled = true;
      };
      bd.querySelector("#an-ins").onclick = () => {
        children[cIdx].visits.push({ date: "01.01.2024", weightKg: 10.0, heightCm: 80.0 });
        vIdx = children[cIdx].visits.length - 1; markDirty(); render();
      };
      bd.querySelector("#an-delr").onclick = () => {
        if (children[cIdx].visits.length) { children[cIdx].visits.splice(vIdx, 1); vIdx = Math.max(0, vIdx - 1); markDirty(); render(); }
      };
      bd.querySelector("#an-dels").onclick = () => {
        if (children.length > 1) { children.splice(cIdx, 1); cIdx = Math.max(0, cIdx - 1); markDirty(); render(); }
      };
      bd.querySelector("#an-print").onclick = async () => {
        const ch = children[cIdx];
        await openGeneratedRtfPublic([{ title: `Anthropometry: ${ch.name} (${ch.sex}, DOB ${ch.birthdate})`, headers: ["Date", "Weight (kg)", "Height (cm)"], rows: ch.visits.map((v) => [v.date, String(v.weightKg), String(v.heightCm)]) }]);
      };
      const openAnthroChart = async (multi) => {
        const ch = children[cIdx];
        const pts = [];
        for (const v of (multi ? ch.visits : [ch.visits[vIdx]].filter(Boolean))) {
          const m = await computeVisitMetrics(ch, v);
          if (m) pts.push({ label: v.date, waz: m.waz ?? 0, haz: m.haz ?? 0, whz: m.whz ?? 0 });
        }
        let metric = "waz";
        showModal({
          title: "Chart",
          width: "685px",
          bodyHtml: `
            <div id="ga-svg"></div>
            <div class="flex-row" style="justify-content:space-between;margin-top:8px">
              <div class="flex-row" style="gap:12px">
                <label class="dlg-radio"><input type="radio" name="ga-m" value="waz" checked /> Weight-for-Age</label>
                <label class="dlg-radio"><input type="radio" name="ga-m" value="haz" /> Height-for-Age</label>
                <label class="dlg-radio"><input type="radio" name="ga-m" value="whz" /> Weight-for-Height</label>
              </div>
            </div>`,
          buttons: [
            { label: "Clipboard", onClick: () => openMessageModal({ title: "Clipboard", message: "The diagram is saved in the clipboard and can be integrated in another application." }) },
            { label: "Print", onClick: () => window.print() },
            { label: "Close", primary: true, onClick: closeModal },
          ],
          onMount: (cbd) => {
            const draw = () => {
              const W = 620, H = 260, ML = 46, MR = 20, MT = 18, MB = 36;
              const sy = (z) => MT + ((3 - Math.max(-3, Math.min(3, z))) / 6) * (H - MT - MB);
              const poly = pts.map((p, i) => {
                const x = ML + (pts.length > 1 ? (i / (pts.length - 1)) * (W - ML - MR) : (W - ML - MR) / 2);
                return `${x.toFixed(1)},${sy(p[metric]).toFixed(1)}`;
              }).join(" ");
              cbd.querySelector("#ga-svg").innerHTML = `<svg class="svg-chart" viewBox="0 0 ${W} ${H}">
                <line x1="${ML}" y1="${sy(0)}" x2="${W - MR}" y2="${sy(0)}" stroke="var(--ok)" stroke-dasharray="4,3"/>
                <line x1="${ML}" y1="${sy(-2)}" x2="${W - MR}" y2="${sy(-2)}" stroke="var(--danger)" stroke-dasharray="4,3"/>
                <line x1="${ML}" y1="${sy(2)}" x2="${W - MR}" y2="${sy(2)}" stroke="var(--warn)" stroke-dasharray="4,3"/>
                ${pts.length > 1 ? `<polyline fill="none" stroke="var(--accent)" stroke-width="2.2" points="${poly}"/>` : ""}
                ${pts.map((p, i) => {
                  const x = ML + (pts.length > 1 ? (i / (pts.length - 1)) * (W - ML - MR) : (W - ML - MR) / 2);
                  return `<circle cx="${x.toFixed(1)}" cy="${sy(p[metric]).toFixed(1)}" r="4" fill="var(--accent)"/>
                    <text x="${x.toFixed(1)}" y="${H - 10}" text-anchor="middle" font-size="10" fill="currentColor">${esc(p.label)} (${p[metric].toFixed(2)})</text>`;
                }).join("")}
              </svg>`;
            };
            cbd.querySelectorAll('input[name="ga-m"]').forEach((r) => { r.onchange = () => { metric = r.value; draw(); }; });
            draw();
          },
        });
      };
      bd.querySelector("#an-c1").onclick = () => openAnthroChart(false);
      bd.querySelector("#an-c2").onclick = () => openAnthroChart(true);
      render();
    },
  });
}
