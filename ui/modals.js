import { state, commitMutation, savePrefs } from "./state.js";

const { invoke } = window.__TAURI__.core;

export function isModalOpen() {
  return document.getElementById("modal-root").childElementCount > 0;
}

export function closeModal() {
  document.getElementById("modal-root").innerHTML = "";
  document.getElementById("grid-scroll")?.focus();
}

function showModal({ title, width = "640px", bodyHtml, buttons = [], onMount }) {
  const root = document.getElementById("modal-root");
  root.innerHTML = `
    <div class="modal-backdrop" id="modal-bd">
      <div class="ns-modal" style="width:${width}">
        <div class="modal-header">
          <span>${title}</span>
          <button type="button" class="icon-btn" id="modal-x" title="Close">✕</button>
        </div>
        <div class="modal-body" id="modal-body">${bodyHtml}</div>
        <div class="modal-footer" id="modal-footer"></div>
      </div>
    </div>`;

  const footer = document.getElementById("modal-footer");
  buttons.forEach((b) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = b.label;
    if (b.primary) btn.className = "btn-primary";
    btn.onclick = () => b.onClick?.();
    footer.appendChild(btn);
  });

  document.getElementById("modal-x").onclick = closeModal;
  document.getElementById("modal-bd").onclick = (e) => {
    if (e.target.id === "modal-bd") closeModal();
  };
  onMount?.();
}

// 1. TLebensmittelwahl (Food Selection Modal)
export async function openFoodSelectModal({ initialQuery = "", groupPrefix = "", targetRow = state.activeCell.row } = {}) {
  let fixedFoodCol = false;
  let sortCol = "none";
  let hits = [];
  let selectedIdx = 0;

  showModal({
    title: "Food selection",
    width: "760px",
    bodyHtml: `
      <div class="flex-row">
        <input id="fs-query" type="text" style="flex:1" placeholder="Food name, BLS code prefix, or row no..." value="${esc(initialQuery)}" />
        <input id="fs-group" type="text" style="width:76px" placeholder="Group" value="${esc(groupPrefix)}" />
        <button type="button" id="fs-sort">Sort</button>
        <button type="button" id="fs-fix">Freeze name</button>
      </div>
      <div class="modal-scroll"><table class="modal-table" id="fs-table"><thead><tr>
        <th>No.</th><th>Code</th><th id="fs-name-th">Food</th><th class="num">Energy (kcal)</th>
        <th class="num">Protein (g)</th><th class="num">Fat (g)</th><th class="num">Carb (g)</th>
      </tr></thead><tbody id="fs-tbody"></tbody></table></div>`,
    buttons: [
      { label: "Cancel", onClick: closeModal },
      { label: "OK", primary: true, onClick: () => pickHit(hits[selectedIdx]) },
    ],
    onMount: async () => {
      const qEl = document.getElementById("fs-query");
      const gEl = document.getElementById("fs-group");
      const refresh = async () => {
        hits = await invoke("search_foods_advanced_cmd", {
          query: qEl.value,
          groupPrefixes: gEl.value.trim() ? [gEl.value.trim()] : [],
          criteria: [],
          useNormalPortion: false,
          limit: 180,
        });
        if (sortCol === "name") hits.sort((a, b) => a.name.localeCompare(b.name));
        else if (sortCol === "energy") hits.sort((a, b) => b.energyKcal - a.energyKcal);
        selectedIdx = 0;
        renderRows();
      };
      const renderRows = () => {
        const th = document.getElementById("fs-name-th");
        th.classList.toggle("sticky-col", fixedFoodCol);
        const tb = document.getElementById("fs-tbody");
        tb.innerHTML = "";
        if (!hits.length) {
          tb.innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--muted)">No food found! Try fewer letters or different spelling.</td></tr>`;
          return;
        }
        hits.forEach((h, i) => {
          const tr = document.createElement("tr");
          if (i === selectedIdx) tr.classList.add("selected");
          tr.innerHTML = `<td class="num">${h.rowNo}</td><td><code>${h.code}</code></td>
            <td class="${fixedFoodCol ? "sticky-col" : ""}">${esc(h.name)}</td>
            <td class="num">${h.energyKcal.toFixed(1)}</td><td class="num">${h.proteinG.toFixed(1)}</td>
            <td class="num">${h.fatG.toFixed(1)}</td><td class="num">${h.carbG.toFixed(1)}</td>`;
          tr.onclick = () => { selectedIdx = i; renderRows(); };
          tr.ondblclick = () => pickHit(h);
          tb.appendChild(tr);
        });
      };

      document.getElementById("fs-sort").onclick = () => {
        sortCol = sortCol === "none" ? "name" : sortCol === "name" ? "energy" : "none";
        refresh();
      };
      document.getElementById("fs-fix").onclick = () => {
        fixedFoodCol = !fixedFoodCol;
        renderRows();
      };
      qEl.oninput = refresh;
      gEl.oninput = refresh;
      qEl.onkeydown = (e) => {
        if (e.key === "ArrowDown") { e.preventDefault(); selectedIdx = Math.min(hits.length - 1, selectedIdx + 1); renderRows(); }
        else if (e.key === "ArrowUp") { e.preventDefault(); selectedIdx = Math.max(0, selectedIdx - 1); renderRows(); }
        else if (e.key === "Enter" && hits[selectedIdx]) { e.preventDefault(); pickHit(hits[selectedIdx]); }
      };
      await refresh();
      qEl.focus();
      qEl.select();
    },
  });

  function pickHit(h) {
    if (!h) return;
    closeModal();
    commitMutation((s) => {
      const defG = h.defaultPortionG > 0 ? h.defaultPortionG : 100;
      const curG = s.rows[targetRow]?.kind === "food" && s.rows[targetRow].grams > 0 ? s.rows[targetRow].grams : defG;
      s.rows[targetRow] = { kind: "food", code: h.code, name: h.name, grams: curG, meal: s.rows[targetRow]?.meal || "BREAKFAST" };
      s.activeCell = { row: targetRow, col: s.showCodeCol ? 3 : 2 };
    });
  }
}

// 2. TPortionen (Portion Sizes Modal)
export async function openPortionsModal(targetRow = state.activeCell.row) {
  const row = state.rows[targetRow];
  if (!row || row.kind !== "food") return;
  let foodMeta = state.workspaceResult?.selectedFood;
  if (!foodMeta || foodMeta.code !== row.code) {
    const res = await invoke("search_foods_advanced_cmd", {
      query: row.code, groupPrefixes: [], criteria: [], useNormalPortion: false, limit: 5,
    });
    const f = res.find((x) => x.code === row.code);
    foodMeta = f ? { code: f.code, name: f.name, defaultPortionG: f.defaultPortionG, portions: f.portions } : null;
  }
  const opts = [];
  if (foodMeta?.defaultPortionG > 0) opts.push({ label: "Normal portion", grams: foodMeta.defaultPortionG });
  if (foodMeta?.portions?.length) opts.push(...foodMeta.portions);
  if (!opts.length) opts.push({ label: "100 g standard", grams: 100 });
  let sel = 0;

  showModal({
    title: `Portion sizes — ${row.name}`,
    width: "480px",
    bodyHtml: `
      <div class="modal-scroll"><table class="modal-table"><thead><tr><th>Portion unit</th><th class="num">Grams (g)</th></tr></thead>
      <tbody id="po-tbody"></tbody></table></div>
      <div class="field"><label>Factor (press 1..9)</label>
        <div class="factor-bar" id="po-factors">${[1,2,3,4,5,6,7,8,9].map((n) => `<button type="button" data-f="${n}">${n}</button>`).join("")}</div>
      </div>
      <div class="flex-row">
        <label style="font-size:12px">Other amount (g):</label>
        <input id="po-other" type="number" step="0.5" min="0" value="${row.grams || opts[0].grams}" style="width:110px" />
      </div>`,
    buttons: [
      { label: "Cancel", onClick: closeModal },
      { label: "OK", primary: true, onClick: () => applyGrams(parseFloat(document.getElementById("po-other").value) || opts[sel].grams) },
    ],
    onMount: () => {
      const render = () => {
        const tb = document.getElementById("po-tbody");
        tb.innerHTML = "";
        opts.forEach((o, i) => {
          const tr = document.createElement("tr");
          if (i === sel) tr.classList.add("selected");
          tr.innerHTML = `<td>${esc(o.label)}</td><td class="num">${o.grams.toFixed(1)}</td>`;
          tr.onclick = () => { sel = i; document.getElementById("po-other").value = String(o.grams); render(); };
          tr.ondblclick = () => applyGrams(o.grams);
          tb.appendChild(tr);
        });
      };
      render();
      document.querySelectorAll("#po-factors button").forEach((b) => {
        b.onclick = () => applyGrams(opts[sel].grams * parseInt(b.dataset.f, 10));
      });
      const modalBox = document.querySelector("#modal-bd .ns-modal");
      modalBox.tabIndex = -1;
      modalBox.focus();
      modalBox.onkeydown = (e) => {
        if (document.activeElement?.id === "po-other") return;
        if (e.key >= "1" && e.key <= "9") {
          e.preventDefault();
          applyGrams(opts[sel].grams * parseInt(e.key, 10));
        } else if (e.key === "ArrowDown") {
          e.preventDefault(); sel = Math.min(opts.length - 1, sel + 1); render();
        } else if (e.key === "ArrowUp") {
          e.preventDefault(); sel = Math.max(0, sel - 1); render();
        } else if (e.key === "Enter") {
          e.preventDefault(); applyGrams(opts[sel].grams);
        }
      };
      document.getElementById("po-other").onkeydown = (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          applyGrams(parseFloat(e.target.value) || opts[sel].grams);
        }
      };
    },
  });

  function applyGrams(g) {
    if (Number.isNaN(g) || g < 0) return;
    closeModal();
    commitMutation((s) => { s.rows[targetRow].grams = g; });
  }
}

// 3. TUberschriften (Headings Modal)
export function openHeadingsModal(targetRow = state.activeCell.row) {
  let sel = 0;
  showModal({
    title: "Headings",
    width: "360px",
    bodyHtml: `
      <div class="modal-scroll"><table class="modal-table"><tbody id="hd-tbody"></tbody></table></div>
      <div class="field"><label>Or enter heading text</label><input id="hd-custom" type="text" value="${esc(state.headings[0] || "BREAKFAST")}" /></div>`,
    buttons: [
      { label: "Cancel", onClick: closeModal },
      { label: "OK", primary: true, onClick: () => applyHeading(document.getElementById("hd-custom").value) },
    ],
    onMount: () => {
      const tb = document.getElementById("hd-tbody");
      const render = () => {
        tb.innerHTML = "";
        state.headings.forEach((h, i) => {
          const tr = document.createElement("tr");
          if (i === sel) tr.classList.add("selected");
          tr.innerHTML = `<td>${esc(h)}</td>`;
          tr.onclick = () => { sel = i; document.getElementById("hd-custom").value = h; render(); };
          tr.ondblclick = () => applyHeading(h);
          tb.appendChild(tr);
        });
      };
      render();
    },
  });

  function applyHeading(txt) {
    const h = txt.trim();
    if (!h) return;
    closeModal();
    commitMutation((s) => {
      s.rows[targetRow] = { kind: "heading", code: "", name: h, grams: 0, meal: h };
    });
  }
}

// 4. TSearch (Search Foods for Nutrients, Ctrl+F)
export function openFoodSearchModal() {
  const nutOpts = state.meta.filter((m) => m.name.trim()).map((m) => `<option value="${m.index}">${esc(m.name)} (${esc(m.unit)})</option>`).join("");
  showModal({
    title: "Search foods for nutrients",
    width: "820px",
    bodyHtml: `
      <div class="form-grid">
        <div class="field"><label>Food name contains</label><input id="ts-q" type="text" /></div>
        <div class="field"><label>Food groups (comma prefixes, e.g. F,G,M)</label><input id="ts-groups" type="text" placeholder="All" /></div>
        <div class="field"><label>Nutrient</label><select id="ts-nut">${nutOpts}</select></div>
        <div class="field"><label>Condition & Value</label>
          <div class="flex-row">
            <select id="ts-op"><option value=">">&gt;</option><option value="<">&lt;</option><option value="=">=</option><option value="density">Density</option></select>
            <input id="ts-val" type="number" step="0.1" value="0" style="width:90px" />
          </div>
        </div>
      </div>
      <div class="flex-row">
        <label class="flex-row"><input id="ts-portion" type="checkbox" /> Relate to normal portion instead of 100 g</label>
        <button type="button" id="ts-run" class="btn-primary">Search</button>
      </div>
      <div class="modal-scroll"><table class="modal-table"><thead><tr>
        <th>Code</th><th>Food</th><th class="num">Energy (kcal)</th><th class="num">Protein</th><th class="num">Fat</th><th class="num">Carb</th>
      </tr></thead><tbody id="ts-tbody"></tbody></table></div>`,
    buttons: [{ label: "Close", onClick: closeModal }],
    onMount: () => {
      const run = async () => {
        const gp = document.getElementById("ts-groups").value.split(",").map((s) => s.trim()).filter(Boolean);
        const val = parseFloat(document.getElementById("ts-val").value);
        const criteria = !Number.isNaN(val) && val > 0 ? [{
          nutrientIndex: parseInt(document.getElementById("ts-nut").value, 10),
          op: document.getElementById("ts-op").value,
          value: val,
        }] : [];
        const hits = await invoke("search_foods_advanced_cmd", {
          query: document.getElementById("ts-q").value,
          groupPrefixes: gp,
          criteria,
          useNormalPortion: document.getElementById("ts-portion").checked,
          limit: 150,
        });
        const tb = document.getElementById("ts-tbody");
        tb.innerHTML = "";
        hits.forEach((h) => {
          const tr = document.createElement("tr");
          tr.innerHTML = `<td><code>${h.code}</code></td><td>${esc(h.name)}</td><td class="num">${h.energyKcal.toFixed(1)}</td>
            <td class="num">${h.proteinG.toFixed(1)}</td><td class="num">${h.fatG.toFixed(1)}</td><td class="num">${h.carbG.toFixed(1)}</td>`;
          tr.ondblclick = () => {
            closeModal();
            commitMutation((s) => {
              const g = h.defaultPortionG > 0 ? h.defaultPortionG : 100;
              s.rows[s.activeCell.row] = { kind: "food", code: h.code, name: h.name, grams: g, meal: s.rows[s.activeCell.row]?.meal || "BREAKFAST" };
            });
          };
          tb.appendChild(tr);
        });
      };
      document.getElementById("ts-run").onclick = run;
      run();
    },
  });
}

// 5. TSort_Form
export function openSortModal() {
  const opts = state.displayIndices.map((idx) => `<option value="${idx}">${esc(state.meta[idx]?.name || "")}</option>`).join("");
  showModal({
    title: "Sort food record",
    width: "420px",
    bodyHtml: `
      <div class="field"><label>First variable to sort (descending)</label><select id="so-1">${opts}</select></div>
      <div class="field"><label>Second variable to sort</label><select id="so-2">${opts}</select></div>`,
    buttons: [
      { label: "Cancel", onClick: closeModal },
      {
        label: "Sort",
        primary: true,
        onClick: async () => {
          const i1 = parseInt(document.getElementById("so-1").value, 10);
          const pos = state.displayIndices.indexOf(i1);
          const gridVals = state.workspaceResult?.gridValues || [];
          closeModal();
          commitMutation((s) => {
            const foods = s.rows.map((r, ri) => ({ r, v: pos >= 0 ? (gridVals[ri]?.nutrients?.[pos] ?? 0) : (gridVals[ri]?.energy ?? 0) }))
              .filter((x) => x.r.kind === "food");
            foods.sort((a, b) => b.v - a.v);
            let k = 0;
            for (let i = 0; i < s.rows.length; i++) {
              if (s.rows[i].kind === "food") s.rows[i] = foods[k++].r;
            }
          });
        },
      },
    ],
  });
}

// 6. TOptionen
export function openOptionsModal(onApply) {
  const nutOpts = state.meta.filter((m) => m.name.trim()).map((m) => `<option value="${m.index}">${esc(m.short_name)}</option>`).join("");
  showModal({
    title: "Options",
    width: "480px",
    bodyHtml: `
      <div class="form-grid">
        <div class="field"><label>Unit of energy</label>
          <select id="op-unit"><option value="kcal" ${state.kcal ? "selected" : ""}>kcal</option><option value="kJ" ${!state.kcal ? "selected" : ""}>kJ</option></select>
        </div>
        <div class="field"><label>Comparing macronutrients</label>
          <select id="op-macro"><option value="0" ${!state.use123058 ? "selected" : ""}>Fixed values (DGE / RDA)</option><option value="1" ${state.use123058 ? "selected" : ""}>Calculated (12 / 30 / 58%)</option></select>
        </div>
        <div class="field"><label>Printout nutrient 1</label><select id="op-p1">${nutOpts}</select></div>
        <div class="field"><label>Printout nutrient 2</label><select id="op-p2">${nutOpts}</select></div>
      </div>
      <label class="flex-row"><input id="op-portion-col" type="checkbox" ${state.showPortionCol ? "checked" : ""} /> Column for portion measures</label>
      <label class="flex-row"><input id="op-code-col" type="checkbox" ${state.showCodeCol ? "checked" : ""} /> Show BLS food code column</label>`,
    buttons: [
      { label: "Cancel", onClick: closeModal },
      {
        label: "OK",
        primary: true,
        onClick: () => {
          state.kcal = document.getElementById("op-unit").value === "kcal";
          state.use123058 = document.getElementById("op-macro").value === "1";
          state.showPortionCol = document.getElementById("op-portion-col").checked;
          state.showCodeCol = document.getElementById("op-code-col").checked;
          state.printNutrientIndices = [
            parseInt(document.getElementById("op-p1").value, 10),
            parseInt(document.getElementById("op-p2").value, 10),
          ];
          savePrefs();
          closeModal();
          onApply?.();
        },
      },
    ],
    onMount: () => {
      document.getElementById("op-p1").value = String(state.printNutrientIndices[0]);
      document.getElementById("op-p2").value = String(state.printNutrientIndices[1]);
    },
  });
}

// 7. TNaehrstoffwahl (Choose Nutrients, F3)
export function openChooseNutrientsModal(onApply) {
  let active = [...state.displayIndices];
  showModal({
    title: "Choose nutrients",
    width: "700px",
    bodyHtml: `
      <div class="flex-row" id="cn-presets">
        ${state.presets.map((p, i) => `<button type="button" data-pi="${i}">${esc(p.name)}</button>`).join("")}
      </div>
      <div class="flex-row" style="align-items:stretch">
        <div style="flex:1"><div style="font-weight:600;margin-bottom:4px">Selected nutrients</div>
          <div class="modal-scroll" style="height:260px"><table class="modal-table"><tbody id="cn-sel"></tbody></table></div>
        </div>
        <div style="flex:1"><div style="font-weight:600;margin-bottom:4px">Available nutrients</div>
          <div class="modal-scroll" style="height:260px"><table class="modal-table"><tbody id="cn-avail"></tbody></table></div>
        </div>
      </div>`,
    buttons: [
      { label: "Cancel", onClick: closeModal },
      {
        label: "OK",
        primary: true,
        onClick: () => {
          if (active.length) {
            state.displayIndices = active;
            savePrefs();
          }
          closeModal();
          onApply?.();
        },
      },
    ],
    onMount: () => {
      const render = () => {
        const sTb = document.getElementById("cn-sel");
        const aTb = document.getElementById("cn-avail");
        sTb.innerHTML = "";
        active.forEach((idx, pos) => {
          const m = state.meta[idx];
          if (!m) return;
          const tr = document.createElement("tr");
          tr.innerHTML = `<td>${esc(m.name)} (${esc(m.unit)})</td><td class="num"><button type="button">↑</button> <button type="button">×</button></td>`;
          const [up, rm] = tr.querySelectorAll("button");
          up.onclick = (e) => { e.stopPropagation(); if (pos > 0) { [active[pos - 1], active[pos]] = [active[pos], active[pos - 1]]; render(); } };
          rm.onclick = (e) => { e.stopPropagation(); active.splice(pos, 1); render(); };
          sTb.appendChild(tr);
        });
        aTb.innerHTML = "";
        state.meta.forEach((m) => {
          if (!m.name.trim() || active.includes(m.index)) return;
          const tr = document.createElement("tr");
          tr.innerHTML = `<td>${esc(m.name)} (${esc(m.unit)})</td>`;
          tr.ondblclick = () => { active.push(m.index); render(); };
          tr.onclick = () => { active.push(m.index); render(); };
          aTb.appendChild(tr);
        });
      };
      document.querySelectorAll("#cn-presets button").forEach((b) => {
        b.onclick = () => { active = [...state.presets[parseInt(b.dataset.pi, 10)].indices]; render(); };
      });
      render();
    },
  });
}

// 8. TEnergy (Energy Requirement, Ctrl+E)
export function openEnergyModal(onApplyTarget) {
  const ep = state.energyProfile;
  showModal({
    title: "Energy requirement and anthropometry",
    width: "680px",
    bodyHtml: `
      <div class="form-grid">
        <div class="field"><label>Sex</label><select id="en-sex"><option value="w" ${ep.sex === "w" ? "selected" : ""}>Female</option><option value="m" ${ep.sex === "m" ? "selected" : ""}>Male</option></select></div>
        <div class="field"><label>Age (years)</label><input id="en-age" type="number" value="${ep.age}" /></div>
        <div class="field"><label>Height (cm)</label><input id="en-h" type="number" value="${ep.heightCm}" /></div>
        <div class="field"><label>Weight (kg)</label><input id="en-w" type="number" value="${ep.weightKg}" /></div>
        <div class="field"><label>Kind of work (PAL)</label>
          <select id="en-pal">
            <option value="0" ${ep.palIndex === 0 ? "selected" : ""}>Very light (1.2)</option>
            <option value="1" ${ep.palIndex === 1 ? "selected" : ""}>Light (1.45)</option>
            <option value="2" ${ep.palIndex === 2 ? "selected" : ""}>Medium (1.65)</option>
            <option value="3" ${ep.palIndex === 3 ? "selected" : ""}>Heavy (1.85)</option>
            <option value="4" ${ep.palIndex === 4 ? "selected" : ""}>Very heavy (2.2)</option>
          </select>
        </div>
      </div>
      <div id="en-results" style="padding:10px;border:1px solid var(--border);border-radius:8px;background:var(--surface-sub);font-size:12.5px"></div>`,
    buttons: [
      { label: "Close", onClick: closeModal },
      { label: "Apply Target Energy", primary: true, onClick: () => { closeModal(); onApplyTarget?.(); } },
    ],
    onMount: () => {
      const recalc = async () => {
        ep.sex = document.getElementById("en-sex").value;
        ep.age = parseInt(document.getElementById("en-age").value || "25", 10);
        ep.heightCm = parseFloat(document.getElementById("en-h").value || "170");
        ep.weightKg = parseFloat(document.getElementById("en-w").value || "65");
        ep.palIndex = parseInt(document.getElementById("en-pal").value, 10);
        savePrefs();
        const r = await invoke("compute_energy_req", { input: ep });
        state.targetEnergyKcal = Math.round(r.totalKcal);
        document.getElementById("en-results").innerHTML = `
          <div><b>Basal Metabolic Rate:</b> ${r.bmrKcal.toFixed(0)} kcal (${r.bmrKj.toFixed(0)} kJ)</div>
          <div><b>Activity Expenditure:</b> ${r.activityKcal.toFixed(0)} kcal (${r.activityKj.toFixed(0)} kJ)</div>
          <div><b>Total Energy Requirement:</b> ${r.totalKcal.toFixed(0)} kcal (${r.totalKj.toFixed(0)} kJ)</div>
          <div><b>BMI:</b> ${r.bmi.toFixed(1)} (Optimal: ${r.bmiOptLow.toFixed(0)}–${r.bmiOptHigh.toFixed(0)}) · <b>Recommended weight:</b> ${r.idealWeightKg.toFixed(1)} kg</div>`;
      };
      ["en-sex", "en-age", "en-h", "en-w", "en-pal"].forEach((id) => {
        document.getElementById(id).oninput = recalc;
        document.getElementById(id).onchange = recalc;
      });
      recalc();
    },
  });
}

// 9. TGrafikForm (Diagram, Ctrl+G)
export function openChartModal() {
  const rows = (state.workspaceResult?.analysis?.rows || []).filter((r) => r.pctOfRec != null);
  const bars = rows.map((r) => {
    const pct = Math.max(0, r.pctOfRec);
    const w = Math.min(180, pct * 1.4);
    const cls = pct > 120 ? "var(--warn)" : pct >= 80 ? "var(--ok)" : "var(--accent)";
    return `<div style="display:flex;align-items:center;gap:8px;font-size:12px">
      <span style="width:110px;text-align:right">${esc(r.name)}</span>
      <div style="width:260px;background:var(--surface-sub);height:14px;position:relative;border-radius:3px">
        <div style="position:absolute;left:140px;top:0;bottom:0;width:1px;background:var(--danger);opacity:0.65"></div>
        <div style="height:100%;width:${w}px;background:${cls};border-radius:3px"></div>
      </div>
      <span style="font-variant-numeric:tabular-nums">${pct.toFixed(0)}%</span>
    </div>`;
  }).join("");
  showModal({
    title: "Diagram — % of recommendation",
    width: "520px",
    bodyHtml: `<div style="display:flex;flex-direction:column;gap:5px">${bars || "No recommendation values for selected nutrients."}</div>`,
    buttons: [
      { label: "Print", onClick: () => window.print() },
      { label: "Close", primary: true, onClick: closeModal },
    ],
  });
}

// 10. TAusdruck / Print Box (Ctrl+P)
export function openPrintoutModal(boxOnly = false) {
  const res = state.workspaceResult?.analysis;
  if (!res) return;
  const foodsHtml = boxOnly ? "" : `<h3>Food Record (${state.days} day/s)</h3>
    <table class="modal-table"><thead><tr><th>Meal / Food</th><th class="num">Amount (g)</th></tr></thead><tbody>
    ${state.rows.filter((r) => r.kind !== "empty").map((r) => `<tr><td>${r.kind === "heading" ? `<b>${esc(r.name)}</b>` : esc(r.name)}</td><td class="num">${r.kind === "food" ? r.grams.toFixed(1) : ""}</td></tr>`).join("")}
    </tbody></table>`;
  const nutHtml = `<h3>Nutrient Analysis</h3>
    <table class="modal-table"><thead><tr><th>Nutrient</th><th class="num">Amount</th><th class="num">Recommended</th><th class="num">%</th></tr></thead><tbody>
    ${res.rows.map((r) => `<tr><td>${esc(r.name)}</td><td class="num">${r.amount.toFixed(1)} ${esc(r.unit)}</td><td class="num">${r.recommended != null ? r.recommended.toFixed(1) : "—"}</td><td class="num">${r.pctOfRec != null ? `${r.pctOfRec.toFixed(0)}%` : "—"}</td></tr>`).join("")}
    </tbody></table>`;
  showModal({
    title: boxOnly ? "Print Display Box" : "Printout of the current food record",
    width: "760px",
    bodyHtml: `<div style="max-height:62vh;overflow:auto">${foodsHtml}${nutHtml}</div>`,
    buttons: [
      { label: "Close", onClick: closeModal },
      { label: "Print / PDF", primary: true, onClick: () => window.print() },
    ],
  });
}

// 11. Additional Core Native Modals (.rcd picker, TEmpfehlungen, Deficit, Food groups, Adjust Energy, Help)
export function openRecPickerModal(onPick) {
  const files = Object.keys(state.recFiles).sort();
  showModal({
    title: "Select recommendation file (.rcd)",
    width: "360px",
    bodyHtml: `<div class="modal-scroll"><table class="modal-table"><tbody id="rf-tb"></tbody></table></div>`,
    buttons: [{ label: "Close", onClick: closeModal }],
    onMount: () => {
      const tb = document.getElementById("rf-tb");
      files.forEach((f) => {
        const tr = document.createElement("tr");
        if (f === state.recFile) tr.classList.add("selected");
        tr.innerHTML = `<td>${esc(f)}</td>`;
        tr.onclick = () => { state.recFile = f; state.recGroupIndex = 0; closeModal(); onPick?.(); };
        tb.appendChild(tr);
      });
    },
  });
}

export async function openRecommendationsModal(onSave) {
  const groups = await invoke("get_recommendations_table", { recFile: state.recFile });
  showModal({
    title: `Recommendations — ${state.recFile}`,
    width: "760px",
    bodyHtml: `<div class="modal-scroll"><table class="modal-table"><thead><tr><th>Group</th>
      ${state.displayIndices.slice(0, 8).map((ni) => `<th class="num">${esc(state.meta[ni]?.short_name || "")}</th>`).join("")}
      </tr></thead><tbody id="rec-tb"></tbody></table></div>`,
    buttons: [
      { label: "Close", onClick: closeModal },
      { label: "Save .rcd", primary: true, onClick: async () => { await invoke("save_recommendations_table", { recFile: state.recFile, groups }); closeModal(); onSave?.(); } },
    ],
    onMount: () => {
      const tb = document.getElementById("rec-tb");
      groups.forEach((g) => {
        const tr = document.createElement("tr");
        const tdLabel = document.createElement("td");
        tdLabel.textContent = g.label;
        tr.appendChild(tdLabel);
        state.displayIndices.slice(0, 8).forEach((ni) => {
          const td = document.createElement("td");
          td.className = "num";
          const raw = g.nutrients[ni];
          const inp = document.createElement("input");
          inp.type = "number";
          inp.step = "0.1";
          inp.style.width = "68px";
          inp.style.textAlign = "right";
          inp.value = raw >= 0 ? (ni === 0 && state.kcal ? raw / 4.184 : raw).toFixed(1) : "";
          inp.onchange = () => {
            const v = parseFloat(inp.value);
            g.nutrients[ni] = Number.isNaN(v) ? -1 : (ni === 0 && state.kcal ? v * 4.184 : v);
          };
          td.appendChild(inp);
          tr.appendChild(td);
        });
        tb.appendChild(tr);
      });
    },
  });
}

export async function openDeficitModal() {
  const list = await invoke("get_deficit_foods", {
    rows: state.rows, displayIndices: state.displayIndices, recFile: state.recFile,
    recGroupIndex: state.recGroupIndex, kcal: state.kcal, days: state.days,
    use123058: state.use123058, targetEnergyKcal: state.targetEnergyKcal,
  });
  showModal({
    title: "Foods for deficit supply",
    width: "620px",
    bodyHtml: `<div class="modal-scroll" style="padding:8px">${list.length
      ? list.map((d) => `<div style="margin-bottom:10px"><b>${esc(d.nutrientName)}</b> (${d.pctOfRec.toFixed(0)}%)
        <ul>${d.foods.map((f) => `<li><code>${f.code}</code> ${esc(f.name)} — ${f.amountPer100g.toFixed(1)} ${esc(d.unit)}/100g</li>`).join("")}</ul></div>`).join("")
      : "No nutrient deficits (< 100%) with matching deficit-supply entries."}</div>`,
    buttons: [{ label: "Close", primary: true, onClick: closeModal }],
  });
}

export async function openFoodGroupsModal() {
  const rows = await invoke("get_food_group_distribution", {
    rows: state.rows, displayIndices: state.displayIndices.slice(0, 8), kcal: state.kcal,
  });
  showModal({
    title: "Food group distribution (%)",
    width: "760px",
    bodyHtml: `<div class="modal-scroll"><table class="modal-table"><thead><tr><th>Food group</th><th class="num">Amount (g)</th>
      ${state.displayIndices.slice(0, 8).map((ni) => `<th class="num">${esc(state.meta[ni]?.short_name || "")}%</th>`).join("")}
      </tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r.groupLabel)}</td><td class="num">${r.totalGrams.toFixed(1)}</td>
      ${r.pctValues.map((p) => `<td class="num">${p.toFixed(1)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`,
    buttons: [{ label: "Close", primary: true, onClick: closeModal }],
  });
}

export function openAdjustEnergyModal() {
  const curE = state.workspaceResult?.analysis?.rows?.find((r) => r.index === 0)?.amount || 0;
  showModal({
    title: "Adjusting the energy of the current food record",
    width: "380px",
    bodyHtml: `<div class="field"><label>Current energy: ${curE.toFixed(1)} ${state.kcal ? "kcal" : "kJ"}</label>
      <input id="ae-target" type="number" value="${Math.round(curE || 2000)}" /></div>`,
    buttons: [
      { label: "Cancel", onClick: closeModal },
      {
        label: "OK",
        primary: true,
        onClick: () => {
          const target = parseFloat(document.getElementById("ae-target").value);
          if (target > 0 && curE > 0) {
            const factor = target / curE;
            closeModal();
            commitMutation((s) => {
              s.rows.forEach((r) => { if (r.kind === "food") r.grams = Math.round(r.grams * factor * 10) / 10; });
            });
          } else closeModal();
        },
      },
    ],
  });
}

export function openHelpModal(mode = "contents") {
  const body = mode === "info"
    ? `<p><b>NutriSurvey M1</b> — Native-UX nutrition planner powered by verified NutriSurvey BLS/RCD/EPL calculation core.</p>`
    : `<ul style="line-height:1.6;margin:0;padding-left:18px">
        <li><b>Food cell + Enter:</b> Open Food Selection (search name, row number, or BLS code prefix)</li>
        <li><b>Amount cell + p / Enter:</b> Open Portion Sizes (or press 1..9 multiplier)</li>
        <li><b>Ctrl+U:</b> Insert Meal Heading (BREAKFAST, LUNCH, DINNER...)</li>
        <li><b>Ctrl+Z / Ctrl+Y:</b> Undo / Redo · <b>Ctrl+X/C/V:</b> Cut/Copy/Paste rows</li>
        <li><b>F3:</b> Choose Nutrients · <b>Ctrl+E:</b> Energy Requirement · <b>Ctrl+F:</b> Nutrient Search</li>
      </ul>`;
  showModal({
    title: mode === "info" ? "Info — NutriSurvey M1" : "Help — Shortcuts & Usage",
    width: "480px",
    bodyHtml: body,
    buttons: [{ label: "OK", primary: true, onClick: closeModal }],
  });
}

function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
