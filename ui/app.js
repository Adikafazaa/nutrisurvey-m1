const { invoke } = window.__TAURI__.core;
const { open, save } = window.__TAURI__.dialog;

const state = {
  loaded: false,
  items: [],
  recFiles: {},
  lastAnalysis: null,
};

const el = (id) => document.getElementById(id);

async function loadFolder(dir) {
  const info = await invoke("load_dataset", { dir });
  state.loaded = true;
  state.recFiles = info.rec_files;
  el("status-text").textContent = `${info.food_count} foods loaded from ${info.data_dir}`;

  const gf = el("group-filter");
  gf.innerHTML = '<option value="">All groups</option>';
  for (const [code, label] of info.groups) {
    const opt = document.createElement("option");
    opt.value = code;
    opt.textContent = `${code} — ${label}`;
    gf.appendChild(opt);
  }

  const rf = el("rec-file");
  rf.innerHTML = "";
  const rcdNames = Object.keys(info.rec_files).sort();
  for (const name of rcdNames) {
    const opt = document.createElement("option");
    opt.value = name;
    opt.textContent = name;
    rf.appendChild(opt);
  }
  if (rcdNames.includes("dge2000.rcd")) rf.value = "dge2000.rcd";
  populateRecGroups();

  for (const id of ["search-input", "btn-import-epl", "btn-save-epl", "btn-save-csv", "btn-clear-plan"]) {
    el(id).disabled = false;
  }
  await refreshSearch();
  await recompute();
}

function populateRecGroups() {
  const rg = el("rec-group");
  rg.innerHTML = "";
  const list = state.recFiles[el("rec-file").value] || [];
  list.forEach((label, idx) => {
    const opt = document.createElement("option");
    opt.value = String(idx);
    opt.textContent = label;
    rg.appendChild(opt);
  });
}

async function refreshSearch() {
  if (!state.loaded) return;
  const foods = await invoke("search_foods", {
    query: el("search-input").value,
    groupPrefix: el("group-filter").value,
    limit: 80,
  });
  const box = el("search-results");
  box.innerHTML = "";
  for (const f of foods) {
    const div = document.createElement("div");
    div.className = "food-item";
    const defG = f.default_portion_g > 0 ? f.default_portion_g : 100;
    div.innerHTML = `<div><span class="food-code">${f.code}</span> ${f.name}</div>
      <div class="food-meta">${f.energy_kcal.toFixed(0)} kcal/100g · default ${defG} g</div>`;
    div.onclick = () => {
      state.items.push({ meal: el("meal-select").value, grams: defG, code: f.code, name: f.name });
      renderPlan();
      recompute();
    };
    box.appendChild(div);
  }
}

function renderPlan() {
  const tbody = el("plan-body");
  tbody.innerHTML = "";
  state.items.forEach((it, idx) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${it.meal}</td><td class="food-code">${it.code}</td><td title="${it.name}">${it.name}</td>
      <td><input class="grams-input" type="number" step="0.5" min="0" value="${it.grams}" /></td>
      <td><button title="Remove">×</button></td>`;
    tr.querySelector("input").onchange = (e) => {
      state.items[idx].grams = parseFloat(e.target.value) || 0;
      recompute();
    };
    tr.querySelector("button").onclick = () => {
      state.items.splice(idx, 1);
      renderPlan();
      recompute();
    };
    tbody.appendChild(tr);
  });
}

async function recompute() {
  if (!state.loaded) return;
  const use123058 = el("mode-123058").checked;
  const targetRaw = parseFloat(el("target-kcal").value);
  const analysis = await invoke("compute_plan", {
    items: state.items,
    recFile: el("rec-file").value || "",
    recGroupIndex: parseInt(el("rec-group").value || "0", 10),
    kcal: el("unit-kcal").checked,
    days: Math.max(1, parseInt(el("days-input").value || "1", 10)),
    use123058,
    targetEnergyKcal: use123058 && targetRaw > 0 ? targetRaw : null,
  });
  state.lastAnalysis = analysis;

  const p = analysis.macro_pct;
  el("macro-bars").innerHTML = `<span><b>P:</b> ${p.protein.toFixed(0)}%</span><span><b>F:</b> ${p.fat.toFixed(0)}%</span><span><b>C:</b> ${p.carb.toFixed(0)}%</span><span><b>A:</b> ${p.alcohol.toFixed(0)}%</span>`;

  const tbody = el("summary-body");
  tbody.innerHTML = "";
  for (const r of analysis.rows) {
    const tr = document.createElement("tr");
    const rec = r.recommended != null ? r.recommended.toFixed(1) : "—";
    const pct = r.pct_of_rec != null ? `${r.pct_of_rec.toFixed(0)}%` : "—";
    tr.innerHTML = `<td>${r.name}</td><td class="num">${r.amount.toFixed(1)} ${r.unit}</td><td class="num">${rec}</td><td class="num">${pct}</td>`;
    tbody.appendChild(tr);
  }
}

el("btn-load-dir").onclick = async () => {
  const dir = await open({ directory: true, multiple: false });
  if (dir) await loadFolder(dir);
};

el("btn-import-epl").onclick = async () => {
  const path = await open({ filters: [{ name: "NutriSurvey Plan", extensions: ["epl"] }] });
  if (path) {
    state.items = await invoke("import_epl", { path });
    renderPlan();
    await recompute();
  }
};

el("btn-save-epl").onclick = async () => {
  const path = await save({ filters: [{ name: "NutriSurvey Plan", extensions: ["epl"] }], defaultPath: "plan.epl" });
  if (path) await invoke("save_epl", { path, items: state.items });
};

el("btn-save-csv").onclick = async () => {
  if (!state.lastAnalysis) return;
  const path = await save({ filters: [{ name: "CSV", extensions: ["csv"] }], defaultPath: "analysis.csv" });
  if (path) await invoke("save_csv", { path, items: state.items, analysis: state.lastAnalysis });
};

el("btn-clear-plan").onclick = () => {
  state.items = [];
  renderPlan();
  recompute();
};

el("search-input").oninput = refreshSearch;
el("group-filter").onchange = refreshSearch;
el("rec-file").onchange = () => { populateRecGroups(); recompute(); };
el("rec-group").onchange = recompute;
el("unit-kcal").onchange = recompute;
el("days-input").onchange = recompute;
el("mode-123058").onchange = () => { el("target-kcal").disabled = !el("mode-123058").checked; recompute(); };
el("target-kcal").oninput = recompute;
