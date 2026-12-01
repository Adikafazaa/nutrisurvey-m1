import { state, FOOD_GROUPS, padRows, commitMutation, roundHalfEven, formatNative, parseNativeFloat } from "./state.js";
import {
  showModal,
  closeModal,
  openMessageModal,
  openInputBoxModal,
  openFoodSelectModal,
  openPortionsModal,
  openHelpModal,
  esc,
  RTF_A4_PREAMBLE,
  RTF_A4_TUR_PREAMBLE,
  RTF_RULE_EQ69,
  RTF_RULE_US78,
  escRtf,
  buildNutrientResultRtf,
  copySvgToWhiteClipboard,
  serializeLightSvg,
  printIsolatedHtml,
  openRawRtf,
  openGeneratedTsvPublic,
} from "./modals.js";

const { invoke } = window.__TAURI__.core;
const { open, save } = window.__TAURI__.dialog;

function baseName(p) {
  return String(p || "").split(/[/\\]/).pop() || p;
}

// B8. TManalys — Analysis of several food records
const MA_MACRO_INDICES = new Set([2, 3, 4, 8]);

function macroPctFromAmounts(rows, amounts, fallbackList) {
  const getA = (ni) => {
    const j = rows.findIndex((r) => r.index === ni);
    return j >= 0 ? Math.max(0, amounts[j] || 0) : null;
  };
  const p = getA(2), f = getA(3), c = getA(4);
  if (p != null && f != null && c != null) {
    const eP = p * 17, eF = f * 37, eC = c * 17, eA = (getA(8) ?? 0) * 29;
    const tot = eP + eF + eC + eA;
    if (tot > 0) return { protein: (eP / tot) * 100, fat: (eF / tot) * 100, carb: (eC / tot) * 100, alcohol: (eA / tot) * 100 };
    return { protein: 0, fat: 0, carb: 0, alcohol: 0 };
  }
  let sumW = 0, sP = 0, sF = 0, sC = 0, sA = 0;
  for (const x of fallbackList) {
    const mp = x.macroPct || {};
    const mpSum = (mp.protein || 0) + (mp.fat || 0) + (mp.carb || 0) + (mp.alcohol || 0);
    const w = x.weight > 0 ? x.weight : (mpSum > 0.0001 ? 1 : 0);
    if (w > 0 && mpSum > 0.0001) {
      sumW += w; sP += w * (mp.protein || 0); sF += w * (mp.fat || 0); sC += w * (mp.carb || 0); sA += w * (mp.alcohol || 0);
    }
  }
  return sumW > 0 ? { protein: sP / sumW, fat: sF / sumW, carb: sC / sumW, alcohol: sA / sumW } : { protein: 0, fat: 0, carb: 0, alcohol: 0 };
}

function maChartBarColor(idx) {
  if (idx === 0) return "#FF0000";
  if (idx === 1 || idx === 6 || idx === 8 || (idx >= 28 && idx <= 40) || idx === 133) return "#0000FF";
  if (idx === 2 || (idx >= 68 && idx <= 92)) return "#008000";
  if (idx === 3 || (idx >= 93 && idx <= 131)) return "#FFFF00";
  if (idx === 4 || idx === 5 || (idx >= 41 && idx <= 67) || idx === 132) return "#800000";
  if ((idx >= 9 && idx <= 27) || idx === 134 || idx === 135) return "#FF00FF";
  return "#0000FF";
}

export function openMultiAnalysisModal() {
  if (!state.loaded) return;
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
        const incExcelRec = bd.querySelector("#ma-ex-rec").checked;
        const incRecipeUnroll = bd.querySelector("#ma-ex-unr").checked;
        const incMealEval = outMode === "excel" && bd.querySelector("#ma-meal").checked;
        const incMissing = outMode === "excel" && bd.querySelector("#ma-miss").checked;
        const incTextRec = outMode === "text" && bd.querySelector("#ma-txt-rec").checked;
        let res;
        try {
          res = await invoke("run_multi_analysis_cmd", {
            paths: selPaths,
            displayIndices: state.displayIndices,
            recFile: state.recFile,
            recGroupIndex: state.recGroupIndex,
            kcal: state.kcal,
            use123058: state.use123058,
          });
        } catch (err) {
          openMessageModal({ title: "Analysis of several food records", message: String(err) });
          return;
        }
        if (!Array.isArray(res) || !res.length) {
          openMessageModal({ title: "Analysis of several food records", message: "No food records could be analyzed." });
          return;
        }
        closeModal();

        const firstRows = res[0]?.rows || [];
        const nCount = Math.max(1, res.length);
        const avgRows = firstRows.map((r, j) => {
          const avgAmt = res.reduce((acc, rec) => acc + (rec.rows[j]?.amount || 0), 0) / nCount;
          const validRecs = res.map((rec) => rec.rows[j]?.recommended).filter((x) => x != null && x > 0);
          const avgRec = validRecs.length ? validRecs.reduce((a, b) => a + b, 0) / validRecs.length : r.recommended;
          return {
            ...r,
            amount: avgAmt,
            recommended: avgRec,
            pctOfRec: avgRec != null && avgRec > 0 ? (100.0 / avgRec) * avgAmt : null,
          };
        });
        const avgMacro = macroPctFromAmounts(
          avgRows,
          avgRows.map((r) => r.amount),
          res.map((rec) => ({ macroPct: rec.macroPct, weight: Math.max(0, rec.rows?.find((x) => x.index === 0)?.amount || 0) })),
        );

        if (outMode === "diagram") {
          openMultiDiagramModal(res, avgRows, avgMacro);
          return;
        }

        const macroCols = (amounts, mp) => firstRows.flatMap((r, j) => {
          const v = formatNative(amounts[j] || 0, 1);
          if (!MA_MACRO_INDICES.has(r.index)) return [v];
          const pctMap = { 2: mp?.protein || 0, 3: mp?.fat || 0, 4: mp?.carb || 0, 8: mp?.alcohol || 0 };
          return [v, String(roundHalfEven(pctMap[r.index]))];
        });
        const nutMacroHdr = firstRows.flatMap((r) => (MA_MACRO_INDICES.has(r.index) ? [`${r.name} (${r.unit})`, "%"] : [`${r.name} (${r.unit})`]));

        if (outMode === "excel") {
          // Native TManalys 4-part Excel TSV (result.txt + meals.txt + lm.txt + group.txt) -> excel.txt
          const tsv = [
            "Tabulated evaluation of several food records",
            ["Plan", "days", ...nutMacroHdr, "Name", "Age", "Height (cm)", "Weight (kg)", "Sex", "Basal (kJ)", "Additional (kJ)", "Sum (kJ)"].join("\t"),
          ];
          for (const rec of res) {
            const p = rec.profile;
            const pCols = p
              ? [p.name, String(p.age), String(p.heightCm), String(p.weightKg), p.sex, formatNative(p.bmrKj, 0), formatNative(p.activityKj, 0), formatNative(p.totalKj, 0)]
              : ["", "", "", "", "", "", "", ""];
            tsv.push([rec.fileName, String(rec.days), ...macroCols(rec.rows.map((nr) => nr.amount), rec.macroPct), ...pCols].join("\t"));
            if (incMissing) {
              const mCols = firstRows.flatMap((r, j) => (MA_MACRO_INDICES.has(r.index) ? [formatNative(rec.missingPcts?.[j] || 0, 1), ""] : [formatNative(rec.missingPcts?.[j] || 0, 1)]));
              tsv.push([`${rec.fileName} (% not calculated)`, String(rec.days), ...mCols, "", "", "", "", "", "", "", ""].join("\t"));
            }
          }
          if (res.length > 1) {
            tsv.push(["Mean", "-", ...macroCols(avgRows.map((nr) => nr.amount), avgMacro), "", "", "", "", "", "", "", ""].join("\t"));
          }
          if (incMealEval) {
            tsv.push("", "Meal evaluation", ["Plan", "Meal", ...nutMacroHdr].join("\t"));
            for (const rec of res) {
              for (const m of rec.meals || []) {
                tsv.push([rec.fileName, m.meal, ...macroCols(m.amounts || [], m.macroPct)].join("\t"));
              }
            }
          }
          if (incExcelRec) {
            tsv.push("", "Food records");
            if (detailed) {
              tsv.push(["Plan", "Code", "Food", "Amount (g)", ...nutMacroHdr].join("\t"));
              for (const rec of res) {
                const list = incRecipeUnroll ? rec.itemsUnrolled : rec.itemsRaw;
                for (const it of list || []) {
                  tsv.push([rec.fileName, it.code, it.name, formatNative(it.grams, 1), ...macroCols(it.amounts || [], it.macroPct)].join("\t"));
                }
              }
            } else {
              const agg = new Map();
              for (const rec of res) {
                for (const it of (incRecipeUnroll ? rec.itemsUnrolled : rec.itemsRaw) || []) {
                  const prev = agg.get(it.code) || {
                    name: it.name,
                    grams: 0,
                    amounts: new Array(firstRows.length).fill(0),
                    parts: [],
                  };
                  prev.grams += it.grams;
                  (it.amounts || []).forEach((a, j) => { prev.amounts[j] = (prev.amounts[j] || 0) + a; });
                  prev.parts.push({ macroPct: it.macroPct, weight: Math.max(0, it.amounts?.[0] || it.grams || 0) });
                  agg.set(it.code, prev);
                }
              }
              tsv.push(["Code", "Food", "Total Amount (g)", ...nutMacroHdr].join("\t"));
              for (const [c, v] of agg.entries()) {
                const mp = macroPctFromAmounts(firstRows, v.amounts, v.parts);
                tsv.push([c, v.name, formatNative(v.grams, 1), ...macroCols(v.amounts, mp)].join("\t"));
              }
            }
          }
          tsv.push("", "Distribution of the foods to the following food groups:", ["Plan", "Food group", "Amount (g)", ...firstRows.map((r) => `${r.name}%`)].join("\t"));
          for (const rec of res) {
            const recDays = Math.max(1, rec.days || 1);
            for (const g of rec.groupRows || []) {
              tsv.push([rec.fileName, g.groupLabel, formatNative(g.totalGrams / recDays, 1), ...g.pctValues.map((p) => formatNative(p, 1))].join("\t"));
            }
          }
          const missNotes = res.flatMap((rec) => (rec.missingFoods || []).map((mf) => [rec.fileName, mf]));
          if (missNotes.length) {
            tsv.push("", "Missing foods in food table", "Plan\tFood");
            for (const [fn, mf] of missNotes) tsv.push(`${fn}\t${mf}`);
          }
          await openGeneratedTsvPublic(tsv.join("\r\n"), "excel.txt");
          return;
        }

        // Native TManalys Text RTF Mode (only Food records optional + missing foods warning + Result table)
        const rtf = [
          `${RTF_A4_PREAMBLE}\\f0\\fs24 ${RTF_RULE_EQ69}\\par \\b\\fs30\\qc Total analysis of several food records\\fs24\\b0\\par\\ql ${RTF_RULE_EQ69}\\par `,
        ];
        if (incTextRec) {
          const eUnit = escRtf(firstRows[0]?.unit || "kcal");
          const eName = escRtf(firstRows[0]?.name || "energy");
          for (const rec of res) {
            rtf.push(`\\b ${escRtf(rec.fileName)} (${rec.days} day/s)\\b0\\par `);
            rtf.push(`\\tqc\\tx4300\\tqc\\tx6000\\tqc\\tx7900 Food\\tab Amount\\tab ${eName} (${eUnit})\\tab P/F/C %\\par\\pard ${RTF_RULE_US78}\\par \\tql\\tx4300\\tqdec\\tx6000\\tqdec\\tx7900 `);
            let lastMeal = "";
            for (const it of rec.itemsRaw || []) {
              if (it.meal && it.meal !== lastMeal) {
                lastMeal = it.meal;
                rtf.push(`\\par\\b ${escRtf(lastMeal)}\\b0\\par `);
              }
              if (it.missing) {
                rtf.push(`${escRtf(it.name)}\\tab ${formatNative(it.grams, 1)} g\\tab -\\tab -\\par `);
              } else {
                const mp = it.macroPct || {};
                rtf.push(`${escRtf(it.name)}\\tab ${formatNative(it.grams, 1)} g\\tab ${formatNative(it.amounts?.[0] || 0, 1)} ${eUnit}\\tab ${roundHalfEven(mp.protein || 0)}/${roundHalfEven(mp.fat || 0)}/${roundHalfEven(mp.carb || 0)} %\\par `);
              }
            }
            rtf.push("\\par\\pard ");
          }
        } else {
          rtf.push(`Number of food records: ${res.length} (${escRtf(res.map((r) => r.fileName).join(", "))})\\par\\par `);
        }
        const missingWarnings = res.flatMap((rec) => (rec.missingFoods || []).map((mf) => `${escRtf(mf)} missing in ${escRtf(rec.fileName)}`));
        if (missingWarnings.length) {
          for (const w of missingWarnings) rtf.push(`${w}\\par `);
          rtf.push("\\pard\\par ");
        }
        rtf.push(buildNutrientResultRtf({ rows: avgRows, macroPct: avgMacro }, state.use123058));
        rtf.push("}");
        await openRawRtf(rtf.join(""));
      }},
    ],
    onMount: (bd) => {
      let cur = 0;
      const box = bd.querySelector("#ma-files");
      const exRec = bd.querySelector("#ma-ex-rec");
      const exUnr = bd.querySelector("#ma-ex-unr");
      const mealEl = bd.querySelector("#ma-meal");
      const missEl = bd.querySelector("#ma-miss");
      exUnr.onchange = () => { if (exUnr.checked) exRec.checked = true; };
      exRec.onchange = () => { if (!exRec.checked) exUnr.checked = false; };
      const syncOutMode = () => {
        const mode = bd.querySelector('input[name="ma-out"]:checked')?.value || "excel";
        const isExcel = mode === "excel";
        const isText = mode === "text";
        exRec.disabled = !isExcel;
        exUnr.disabled = !isExcel;
        bd.querySelectorAll('input[name="ma-det"]').forEach((r) => { r.disabled = !isExcel; });
        bd.querySelector("#ma-txt-rec").disabled = !isText;
        if (!isExcel) {
          mealEl.checked = false;
          missEl.checked = false;
        }
        mealEl.disabled = !isExcel;
        missEl.disabled = !isExcel;
      };
      bd.querySelectorAll('input[name="ma-out"]').forEach((r) => { r.onchange = syncOutMode; });
      syncOutMode();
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

function openMultiDiagramModal(res, avgRows, avgMacro) {
  const rows = (avgRows || []).filter((r) => r.pctOfRec != null);
  const W = 630, X0 = 114, Y_TOP = 64, PITCH = 22, BAR_H = 19;
  const H = Math.max(120, Y_TOP + rows.length * PITCH + 12);
  const maxPct = rows.length ? Math.max(120, ...rows.map((r) => Math.max(0, r.pctOfRec))) : 120;
  const pxPer100 = Math.min(200, (W - X0 - 58) / (maxPct / 100));
  const sx100 = X0 + pxPer100;

  const mp = avgMacro || { protein: 0, fat: 0, carb: 0, alcohol: 0 };
  const hasMacros = (mp.protein || 0) + (mp.fat || 0) + (mp.carb || 0) + (mp.alcohol || 0) > 0;
  const miniX = 415, miniScale = 1.45;
  const macroPairs = [
    { label: "protein", rec: 12, actual: mp.protein || 0, y: 6 },
    { label: "fat", rec: 30, actual: mp.fat || 0, y: 25 },
    { label: "carbohydr.", rec: 58, actual: mp.carb || 0, y: 44 },
  ];
  const miniBarsSvg = macroPairs.map((m) => {
    const wRec = m.rec * miniScale;
    const wAct = hasMacros ? Math.min(92, Math.max(0, m.actual)) * miniScale : 0;
    return `
      <rect x="${miniX}" y="${m.y}" width="${wRec.toFixed(1)}" height="6" fill="#008000" stroke="var(--text)" stroke-opacity="0.45" stroke-width="0.6" />
      <text x="${(miniX + wRec + 4).toFixed(1)}" y="${m.y + 6}" font-size="10" fill="var(--text)">${m.label}</text>
      ${hasMacros ? `<rect x="${miniX}" y="${m.y + 8}" width="${wAct.toFixed(1)}" height="6" fill="#FF0000" stroke="var(--text)" stroke-opacity="0.45" stroke-width="0.6" />` : ""}`;
  }).join("");
  const miniLegendSvg = `
    <g class="chart-mini-legend">
      <rect x="550" y="6" width="7" height="7" fill="#008000" stroke="var(--text)" stroke-opacity="0.55" stroke-width="0.6" />
      <text x="561" y="13" font-size="10.5" fill="var(--text)">recom.%</text>
      <rect x="550" y="18" width="7" height="7" fill="#FF0000" stroke="var(--text)" stroke-opacity="0.55" stroke-width="0.6" />
      <text x="561" y="25" font-size="10.5" fill="var(--text)">actual%</text>
    </g>`;

  const barsSvg = rows.map((r, i) => {
    const pctRound = roundHalfEven(Math.max(0, r.pctOfRec));
    const y = Y_TOP + i * PITCH;
    const wBar = Math.max(1, (Math.max(0, r.pctOfRec) / 100) * pxPer100);
    const dispName = r.name.length > 17 ? `${r.name.slice(0, 16)}…` : r.name;
    return `
      <g class="chart-bar-row">
        <title>${esc(r.name)}: ${pctRound}%</title>
        <text x="10" y="${y + 13}" font-size="11" fill="var(--text)">${esc(dispName)}</text>
        <rect x="${X0}" y="${y}" width="${wBar.toFixed(1)}" height="${BAR_H}" fill="${maChartBarColor(r.index)}" stroke="var(--text)" stroke-opacity="0.5" stroke-width="0.8" />
        <text x="${(X0 + wBar + 3).toFixed(1)}" y="${y + 10}" font-size="9.5" fill="var(--text)">(${pctRound}%)</text>
      </g>`;
  }).join("");

  const guideHeight = rows.length ? rows.length * PITCH - (PITCH - BAR_H) : 40;
  const chartHtml = rows.length
    ? `<div class="chart-scroll-box"><svg id="ma-svg-canvas" class="svg-chart chart-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
        <text x="10" y="22" font-size="13.5" font-weight="600" fill="var(--text)">Comparison with recommendations (${res.length} record/s)</text>
        <g class="chart-mini-macro">${miniBarsSvg}${miniLegendSvg}</g>
        <rect x="${X0}" y="42" width="${pxPer100.toFixed(1)}" height="20" fill="none" stroke="var(--text)" stroke-opacity="0.7" stroke-width="1" />
        <text x="${(sx100 + 6).toFixed(1)}" y="56" font-size="11" fill="var(--text)">(100 %)</text>
        ${barsSvg}
        <rect class="chart-100-guide" x="${(sx100 - 2.2).toFixed(1)}" y="62" width="2.2" height="${guideHeight}" fill="var(--card)" stroke="var(--text)" stroke-opacity="0.75" stroke-width="0.9" />
      </svg></div>`
    : `<div style="padding:24px;text-align:center;color:var(--muted)">No recommendation values for selected nutrients.</div>`;

  const printMini = `${miniBarsSvg}${miniLegendSvg}`.replaceAll("var(--text)", "#000000");
  const printHeader = `<div class="print-hdr"><svg viewBox="0 0 ${W} 64">
    <text x="10" y="22" font-size="13.5" font-weight="600" fill="#000000">Comparison with recommendations (${res.length} record/s)</text>
    ${printMini}
    <rect x="${X0}" y="42" width="${pxPer100.toFixed(1)}" height="20" fill="none" stroke="#000000" stroke-width="1" />
    <text x="${(sx100 + 6).toFixed(1)}" y="56" font-size="11" fill="#000000">(100 %)</text>
  </svg></div>`;
  const printRows = rows.map((r) => {
    const pctRound = roundHalfEven(Math.max(0, r.pctOfRec));
    const wBar = Math.max(1, (Math.max(0, r.pctOfRec) / 100) * pxPer100);
    const dispName = r.name.length > 17 ? `${r.name.slice(0, 16)}…` : r.name;
    return `<div class="print-row"><svg viewBox="0 0 ${W} ${PITCH}">
      <text x="10" y="14" font-size="11" fill="#000000">${esc(dispName)}</text>
      <rect x="${X0}" y="1" width="${wBar.toFixed(1)}" height="${BAR_H}" fill="${maChartBarColor(r.index)}" stroke="#000000" stroke-width="0.8" />
      <line x1="${sx100.toFixed(1)}" y1="0" x2="${sx100.toFixed(1)}" y2="${PITCH}" stroke="#000000" stroke-width="1.2" />
      <text x="${(X0 + wBar + 3).toFixed(1)}" y="11" font-size="9.5" fill="#000000">(${pctRound}%)</text>
    </svg></div>`;
  }).join("");

  showModal({
    title: "Chart",
    width: "660px",
    bodyHtml: chartHtml,
    buttons: [
      { label: "Clipboard", onClick: async (bd) => {
        const svg = bd.querySelector("#ma-svg-canvas");
        if (!svg) return;
        const txt = rows.map((r) => `${r.name}\t(${roundHalfEven(r.pctOfRec)}%)`).join("\n");
        const ok = await copySvgToWhiteClipboard(svg, txt);
        openMessageModal({
          title: "Clipboard",
          message: ok
            ? "The diagram is saved in the clipboard and can be integrated in another application."
            : "Could not copy the diagram to the clipboard.",
        });
      }},
      { label: "Print", onClick: () => {
        if (!rows.length) {
          openMessageModal({ title: "Print", message: "No chart data available to print." });
          return;
        }
        printIsolatedHtml(`${printHeader}${printRows}`);
      }},
      { label: "Close", primary: true, onClick: closeModal },
    ],
    onClose: () => document.getElementById("ns-print-frame")?.remove(),
  });
}

// B11. TEinkauf — Shopping list
const SHOPPING_HISTORY_KEY = "nsm1_shopping_history";

function shoppingPathKey(p) {
  const n = String(p || "").replace(/[\\/]+/g, "/");
  return /^[a-z]:\//i.test(n) || n.startsWith("//") ? n.toLowerCase() : n;
}

function loadShoppingHistory() {
  try {
    const raw = JSON.parse(localStorage.getItem(SHOPPING_HISTORY_KEY) || "[]");
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    for (const p of raw) {
      if (typeof p !== "string" || !p.trim()) continue;
      const k = shoppingPathKey(p);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(p);
    }
    return out;
  } catch {
    return [];
  }
}

function saveShoppingHistory(paths) {
  try {
    localStorage.setItem(SHOPPING_HISTORY_KEY, JSON.stringify(paths));
  } catch {}
}

export function openShoppingListModal() {
  if (!state.loaded) return;
  const historyPaths = loadShoppingHistory();
  const selected = new Set();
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
        <div class="flex-row" style="gap:6px"><input id="sh-factor" type="number" min="0" max="10000" step="0.5" value="1" style="width:64px" /><span style="font-size:12px">Factor</span></div>
        <label class="dlg-radio"><input type="checkbox" id="sh-excel" /> Excel</label>
      </div>`,
    buttons: [
      { label: "Help", onClick: () => openHelpModal("contents", 11) },
      { label: "Cancel", onClick: closeModal },
      { label: "OK", primary: true, onClick: async (bd) => {
        const chosenPaths = historyPaths.filter((p) => selected.has(p));
        if (!chosenPaths.length) {
          closeModal();
          return;
        }
        saveShoppingHistory(historyPaths);
        const rawFactorStr = bd.querySelector("#sh-factor").value.trim();
        const rawF = parseNativeFloat(rawFactorStr);
        const factor = Number.isFinite(rawF) && rawF >= 0 && rawF <= 10000 ? rawF : 1;
        const factorDisp = rawFactorStr && factor === rawF ? rawFactorStr : String(factor);
        const asExcel = bd.querySelector("#sh-excel").checked;
        let rawList;
        try {
          rawList = await invoke("build_shopping_list_cmd", { paths: chosenPaths, factor });
        } catch (err) {
          openMessageModal({ title: "Shopping list", message: String(err) });
          return;
        }
        const list = Array.isArray(rawList) ? rawList : [];
        closeModal();
        const fileNames = chosenPaths.map(baseName).join(", ");
        const mainGroups = FOOD_GROUPS.filter(([c]) => c !== "_");
        const byGroup = new Map(mainGroups.map(([c, lbl]) => [c, { label: `(${c}) ${lbl}`, items: [] }]));
        for (const it of list) {
          const g = (it.code || "").charAt(0).toUpperCase();
          const grp = byGroup.get(g);
          if (grp) grp.items.push(it);
        }

        if (asExcel) {
          const excelTitle = factor === 1
            ? "Your shopping list"
            : `Your shopping list (Factor ${factorDisp}):`;
          const tsv = [excelTitle, "", `Food records: ${fileNames}, `, ""];
          for (const grp of byGroup.values()) {
            if (!grp.items.length) continue;
            tsv.push(grp.label);
            for (const it of grp.items) tsv.push(`${Math.round(it.grams)}\tg ${it.name}`);
          }
          await openGeneratedTsvPublic(tsv.join("\r\n"), "excel.txt");
          return;
        }

        const rtfTitle = factor === 1
          ? "Your shopping list: "
          : `Your shopping list (Factor ${factorDisp}): `;
        const rtf = [
          `${RTF_A4_PREAMBLE}\\f0\\fs30\\b ${escRtf(rtfTitle)}\\b0\\fs24\\par\\par `,
          `Food records: ${escRtf(fileNames)}\\par\\par `,
        ];
        for (const grp of byGroup.values()) {
          if (!grp.items.length) continue;
          rtf.push(`${escRtf(grp.label)}\\par\\par `);
          for (const it of grp.items) {
            rtf.push(`${Math.round(it.grams)} g ${escRtf(it.name)}\\par `);
          }
          rtf.push("\\par ");
        }
        rtf.push("}");
        await openRawRtf(rtf.join(""));
      }},
    ],
    onMount: (bd) => {
      let lastAnchor = -1;
      const box = bd.querySelector("#sh-files");
      const render = () => {
        box.innerHTML = "";
        historyPaths.forEach((p, i) => {
          const d = document.createElement("div");
          d.className = "cn-item" + (selected.has(p) ? " selected" : "");
          d.title = p;
          d.innerHTML = `<span>${esc(baseName(p))}</span>`;
          d.onclick = (e) => {
            if (e.ctrlKey || e.metaKey) {
              if (selected.has(p)) selected.delete(p);
              else selected.add(p);
              lastAnchor = i;
            } else if (e.shiftKey && lastAnchor >= 0) {
              const lo = Math.min(lastAnchor, i);
              const hi = Math.max(lastAnchor, i);
              for (let idx = lo; idx <= hi; idx++) selected.add(historyPaths[idx]);
            } else if (selected.size === 1 && selected.has(p)) {
              selected.clear();
              lastAnchor = -1;
            } else {
              selected.clear();
              selected.add(p);
              lastAnchor = i;
            }
            render();
          };
          box.appendChild(d);
        });
      };
      bd.querySelector("#sh-add").onclick = async () => {
        let picked;
        try {
          picked = await open({ multiple: true, filters: [{ name: "NutriSurvey Plan", extensions: ["epl"] }] });
        } catch (err) {
          openMessageModal({ title: "Shopping list", message: String(err) });
          return;
        }
        const items = Array.isArray(picked) ? picked : picked ? [picked] : [];
        for (const p of items) {
          const k = shoppingPathKey(p);
          const existing = historyPaths.find((x) => shoppingPathKey(x) === k);
          if (existing) {
            selected.add(existing);
          } else {
            historyPaths.push(p);
            selected.add(p);
          }
        }
        saveShoppingHistory(historyPaths);
        render();
      };
      bd.querySelector("#sh-rm").onclick = () => {
        if (!selected.size) return;
        const kept = historyPaths.filter((p) => !selected.has(p));
        historyPaths.splice(0, historyPaths.length, ...kept);
        selected.clear();
        lastAnchor = -1;
        saveShoppingHistory(historyPaths);
        render();
      };
      render();
    },
  });
}

// Calculations > Food Frequency (&Change structure, &Print, &Enter data)
export async function openFfqModal(mode, onLoadedPlan) {
  if (!state.loaded) return;
  let loaded;
  try {
    loaded = await invoke("load_foodfreq_cmd");
    if (!Array.isArray(loaded?.rows)) throw new Error("foodfreq.dat has no rows");
  } catch (err) {
    openMessageModal({ title: "Food Frequency", message: String(err) });
    return;
  }
  if (mode === "enter") {
    if (!state.loaded) return;
    // Q2=A: reset metadata sebelum load
    state.days = 1;
    state.recGroupIndex = 0;
    state.targetEnergyKcal = null;
    state.selectionRange = null;
    state.ffqMode = true;
    state.currentFilePath = null; // Q1=A: no disk write
    state.footerLines = loaded.footerLines || [];
    state.rows = padRows(loaded.rows || []);
    const firstFoodIdx = state.rows.findIndex((r) => r.kind === "food");
    state.activeCell = {
      row: firstFoodIdx >= 0 ? firstFoodIdx : 0,
      col: state.showCodeCol ? 3 : 2, // Amount column (Native L155530-531)
    };
    state.dirty = false;
    onLoadedPlan?.(); // triggers populateRecGroups() + syncWorkspace() via app.js callback
    openMessageModal({
      title: "Information",
      message:
        "To enter portions please double click in the column of portions or enter p in the same column and afterwards the number of portions",
    });
    return;
  }
  if (mode === "print") {
    // No trailing \par after 0404 instruction: 0x5642e0 (\par \pard \par\qc \b ) starts heading with 1 blank line
    const rtf = [
      `${RTF_A4_PREAMBLE}\\pard\\f0\\fs24 \\qc\\b F O O D   F R E Q U E N C Y\\b0\\par\\par \\pard \\qc Please mark the number of portions for the usual daily, weekly or monthly intake of the following foods. You can sum up foods in one meal, e.g. all beverages in the break. If you do not find some foods please enter them with the common portions and frequency in the empty lines between the meals.`,
    ];
    for (const r of (loaded.printLines || [])) {
      if (r.kind === "empty") {
        rtf.push("\\par ");
      } else if (r.kind === "heading") {
        // Matches 0x56406d-0x5640b5: no trailing \par here (closed by the empty row right below each heading)
        rtf.push(`\\par \\pard \\par\\qc \\b ${escRtf(r.text)} \\b0\\par\\pard\\par \\keep\\box\\brdrs\\brdrw15\\brsp20\\brdrcf1 \\brdrbtw\\brdrs\\brdrw15 \\tqr\\tx9700\\ Frequency \\tab             daily         weekly    monthly`);
      } else if (r.kind === "food") {
        // A1=Opsi A: strict 1:1 raw cols[2] from foodfreq.dat + default_portion_g from bls.dat
        const por = r.portionG > 0 ? ` (${roundHalfEven(r.portionG)} g)` : "";
        rtf.push(`\\tqr\\tx9500\\ ${escRtf(r.text)}${por}\\tab 1 2 3 4 5 6   1 2 3 4 5 6   1 2 3 \\par `);
      }
    }
    // Native 0x564119-0x564152 footer (0407, 0408, 0409) + closing
    rtf.push("For calculation of the energy requirement we need the following data:\\line Age:            Height:            Sex:            Weight:\\line Activity (sport, occupation,..): \\par }\\pard \\par \\pard\\par \\pard\\par ");
    await openRawRtf(rtf.join(""));
    return;
  }
  // Native TMain__ndern1Click @ 0x563d48: load foodfreq.dat directly into main grid + info 0273
  const sep = state.dataDir?.includes("\\") ? "\\" : "/";
  const ffqPath = state.dataDir ? `${state.dataDir.replace(/[\\/]+$/, "")}${sep}foodfreq.dat` : "foodfreq.dat";
  state.days = 1;
  state.recGroupIndex = 0;
  state.targetEnergyKcal = null;
  state.selectionRange = null;
  state.ffqMode = false;
  state.currentFilePath = ffqPath;
  state.footerLines = [];
  state.rows = padRows(loaded.rows || []);
  state.activeCell = { row: 0, col: state.showCodeCol ? 2 : 1 };
  state.dirty = false;
  onLoadedPlan?.();
  openMessageModal({
    title: "Information",
    message:
      "To change the food frequency please enter in the normal way foods (portions must be 0). Afterwards press the Save Button.",
  });
}

// B12. TInterview — Diet History
export async function openDietHistoryModal(onTransferPlan) {
  if (!state.loaded) return;
  let nodes = [];
  try {
    nodes = await invoke("load_interview_cmd");
  } catch (err) {
    openMessageModal({ title: "Diet History", message: String(err) });
    return;
  }
  let selIdx = 0;
  let dirty = false;
  let intFilePath = null;
  const expanded = new Set();

  const hasChildren = (idx) => idx >= 0 && idx + 1 < nodes.length && nodes[idx + 1].level > nodes[idx].level;
  const isVisible = (idx) => {
    let lvl = nodes[idx].level;
    for (let i = idx - 1; i >= 0 && lvl > 0; i--) {
      if (nodes[i].level < lvl) {
        if (!expanded.has(i)) return false;
        lvl = nodes[i].level;
      }
    }
    return true;
  };
  const visibleIndices = () => {
    const out = [];
    for (let i = 0; i < nodes.length; i++) if (isVisible(i)) out.push(i);
    return out;
  };
  let onKey = null;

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
            ${[["0",0],["0.25",0.25],["1",1],["2",2],["3",3],["4",4],["5",5],["6",6],["7",7]].map(([lbl,v]) => `<button type="button" data-f="${v}" style="padding:4px 0">${lbl}</button>`).join("")}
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
    onClose: () => {
      if (onKey) document.removeEventListener("keydown", onKey);
    },
    onMount: (bd) => {
      const treeEl = bd.querySelector("#int-tree");
      const subEl = bd.querySelector("#int-subpanel");
      const render = () => {
        const scrollTop = treeEl.scrollTop;
        treeEl.innerHTML = "";
        const vis = visibleIndices();
        if (!vis.includes(selIdx) && vis.length) selIdx = vis[0];
        for (const idx of vis) {
          const n = nodes[idx];
          const isBranch = !n.code && hasChildren(idx);
          const arrow = isBranch ? (expanded.has(idx) ? "▾ " : "▸ ") : (n.code ? "" : "  ");
          const d = document.createElement("div");
          d.className = "cn-item" + (idx === selIdx ? " selected" : "");
          d.style.paddingLeft = `${8 + n.level * 16}px`;
          const pTag = n.portionG > 0 ? `${roundHalfEven(n.portionG)}g` : "";
          d.innerHTML = `<span>${n.code ? `<code>${esc(n.code)}</code> ` : "<b>"}${arrow}${esc(n.name)}${n.code ? "" : "</b>"}</span>${n.code && (n.freqPerWeek > 0 || pTag) ? `<span style="flex-shrink:0;color:var(--accent)">${n.freqPerWeek}/wk${pTag ? ` · ${pTag}` : ""}</span>` : ""}`;
          d.onclick = () => {
            selIdx = idx;
            if (!n.code && hasChildren(idx)) {
              if (expanded.has(idx)) expanded.delete(idx);
              else expanded.add(idx);
            }
            render();
          };
          d.ondblclick = () => {
            if (!n.code) return;
            selIdx = idx;
            openPortionsModal(0, {
              hideFrequency: true,
              foodCode: n.code,
              onApplyGrams: (g) => { n.portionG = g; dirty = true; render(); },
            });
          };
          d.oncontextmenu = (e) => {
            e.preventDefault();
            selIdx = idx;
            render();
            const cm = document.getElementById("context-menu");
            if (!cm) return;
            cm.innerHTML = "";
            cm.style.zIndex = "500";
            const acts = [
              ...(n.code ? [0, 0.25, 1, 2, 3, 4, 5, 6, 7].map((fv) => ({ label: `Freq ${fv}/wk`, fn: () => applyFreq(fv, fv === 0.25) })) : []),
              { label: "Add", fn: () => bd.querySelector("#int-add").click() },
              { label: "Replace", fn: () => bd.querySelector("#int-rep").click() },
              { label: "Contents", fn: () => bd.querySelector("#int-cnt").click() },
              { label: "Recipe", fn: () => bd.querySelector("#int-rec").click() },
              { label: "Transfer", fn: () => bd.querySelector("#int-xfer").click() },
            ];
            for (const it of acts) {
              const b = document.createElement("button");
              b.className = "popup-item";
              b.textContent = it.label;
              b.onclick = () => { cm.classList.add("hidden"); it.fn(); };
              cm.appendChild(b);
            }
            cm.classList.remove("hidden");
            cm.style.left = `${Math.min(e.clientX, window.innerWidth - 180)}px`;
            cm.style.top = `${Math.min(e.clientY, window.innerHeight - 280)}px`;
          };
          treeEl.appendChild(d);
        }
        treeEl.scrollTop = scrollTop;
        const visPos = vis.indexOf(selIdx);
        if (visPos >= 0) treeEl.children[visPos]?.scrollIntoView({ block: "nearest" });
      };

      const moveToNextVisible = () => {
        const vis = visibleIndices();
        const pos = vis.indexOf(selIdx);
        if (pos >= 0 && pos + 1 < vis.length) selIdx = vis[pos + 1];
      };

      const applyFreq = (fVal, isQuarter = false) => {
        const n = nodes[selIdx];
        if (!n?.code) return;
        if (isQuarter && n.freqPerWeek > 0 && n.freqPerWeek < 1) {
          n.freqPerWeek = Math.round((n.freqPerWeek + 0.25) * 100) / 100;
          dirty = true;
          render();
          return;
        }
        n.freqPerWeek = isQuarter ? 0.25 : fVal;
        dirty = true;
        if (n.freqPerWeek > 0) {
          if (!(n.portionG > 0)) n.portionG = n.defaultPortionG > 0 ? n.defaultPortionG : 100;
          render();
          openPortionsModal(0, {
            hideFrequency: true,
            foodCode: n.code,
            onApplyGrams: (g) => {
              n.portionG = g;
              dirty = true;
              moveToNextVisible();
              render();
            },
          });
        } else {
          n.portionG = 0;
          moveToNextVisible();
          render();
        }
      };

      const saveInterview = async () => {
        const sep = state.dataDir?.includes("\\") ? "\\" : "/";
        const fallback = state.dataDir ? `${state.dataDir.replace(/[\\/]+$/, "")}${sep}interview.int` : "interview.int";
        let path;
        try {
          path = await save({ filters: [{ name: "Interviews", extensions: ["int"] }], defaultPath: intFilePath || fallback });
        } catch (err) {
          openMessageModal({ title: "Diet History", message: String(err) });
          return false;
        }
        if (!path) return false;
        try {
          await invoke("save_interview_cmd", { path, nodes });
        } catch (err) {
          openMessageModal({ title: "Diet History", message: String(err) });
          return false;
        }
        intFilePath = path;
        dirty = false;
        return true;
      };

      const confirmUnsaved = (onProceed) => {
        if (!dirty) {
          onProceed();
          return;
        }
        openMessageModal({
          title: "Confirm",
          message: "The current interview is not saved! Do you want to save it?",
          hideCloseX: true,
          buttons: [
            {
              label: "Yes",
              primary: true,
              onClick: async () => {
                if (await saveInterview()) onProceed();
              },
            },
            {
              label: "No",
              onClick: () => {
                dirty = false;
                onProceed();
              },
            },
          ],
        });
      };

      bd.querySelectorAll("#int-freq-grid button").forEach((b) => {
        b.onclick = () => {
          const fv = parseFloat(b.dataset.f);
          applyFreq(fv, fv === 0.25);
        };
      });
      bd.querySelector("#int-add").onclick = () => {
        openFoodSelectModal({
          onPickFood: (h) => {
            const lvl = nodes[selIdx]?.level ?? 1;
            if (!nodes[selIdx]?.code) expanded.add(selIdx);
            nodes.splice(selIdx + 1, 0, {
              level: Math.max(1, lvl),
              code: h.code,
              name: h.name,
              freqPerWeek: 0,
              portionG: 0,
              defaultPortionG: h.defaultPortionG || 0,
            });
            selIdx += 1;
            dirty = true;
            render();
          },
        });
      };
      bd.querySelector("#int-rep").onclick = () => {
        if (!nodes[selIdx]) return;
        openFoodSelectModal({
          initialQuery: nodes[selIdx].name,
          onPickFood: (h) => {
            nodes[selIdx].code = h.code;
            nodes[selIdx].name = h.name;
            nodes[selIdx].freqPerWeek = 0;
            nodes[selIdx].portionG = 0;
            nodes[selIdx].defaultPortionG = h.defaultPortionG || 0;
            dirty = true;
            render();
          },
        });
      };
      bd.querySelector("#int-cnt").onclick = async () => {
        const node = nodes[selIdx];
        if (!node?.code) return;
        const activeIdx = state.displayIndices.filter((ni) => state.meta[ni]?.name?.trim());
        let hit;
        try {
          const hits = await invoke("search_foods_advanced_cmd", {
            query: node.code,
            groupPrefixes: [],
            criteria: [],
            useNormalPortion: false,
            kcal: state.kcal,
            displayIndices: activeIdx,
            limit: 5,
          });
          hit = hits.find((x) => x.code === node.code) || hits[0];
        } catch (err) {
          openMessageModal({ title: "Diet History", message: String(err) });
          return;
        }
        if (!hit) return;
        subEl.classList.remove("hidden");
        const rowsHtml = activeIdx
          .map((ni, i) => {
            const m = state.meta[ni] || {};
            const val = hit.extraValues?.[i];
            const valStr = val != null && Number.isFinite(val) ? formatNative(val, m.decimals ?? 1) : "-";
            return `<tr><td>${esc(m.name || "")}</td><td class="num">${esc(valStr)}</td><td>${esc(m.unit || "")}</td></tr>`;
          })
          .join("");
        subEl.innerHTML = `
          <div class="flex-row" style="justify-content:space-between;margin-bottom:4px">
            <b style="font-size:11.5px">Nutrient content per 100 g: ${esc(hit.name)}</b>
            <button type="button" id="int-sub-ok" style="padding:2px 8px">OK</button>
          </div>
          <div style="max-height:130px;overflow:auto"><table class="modal-table"><tbody>${rowsHtml}</tbody></table></div>`;
        subEl.querySelector("#int-sub-ok").onclick = () => subEl.classList.add("hidden");
      };
      bd.querySelector("#int-rec").onclick = async () => {
        const node = nodes[selIdx];
        if (!node?.code) return;
        let rec = null;
        try {
          rec = await invoke("get_recipe_composition", { code: node.code });
        } catch (err) {
          openMessageModal({ title: "Diet History", message: String(err) });
          return;
        }
        subEl.classList.remove("hidden");
        if (!rec) {
          subEl.innerHTML = `<div class="flex-row" style="justify-content:space-between"><span style="font-size:11.5px">${esc(node.name)}: not a recipe or no composition found.</span><button type="button" id="int-sub-ok" style="padding:2px 8px">OK</button></div>`;
          subEl.querySelector("#int-sub-ok").onclick = () => subEl.classList.add("hidden");
          return;
        }
        const ingRows = (rec.ingredients || [])
          .map((ig) => `<tr><td class="num">${roundHalfEven(ig.grams)} g</td><td><code>${esc(ig.code)}</code></td><td>${esc(ig.name)}</td></tr>`)
          .join("");
        subEl.innerHTML = `
          <div class="flex-row" style="justify-content:space-between;margin-bottom:4px">
            <b style="font-size:11.5px">${esc(rec.code)} ${esc(rec.name)} (Yield: ${roundHalfEven(rec.yieldGrams || 0)} g)</b>
            <button type="button" id="int-sub-ok" style="padding:2px 8px">OK</button>
          </div>
          <div style="max-height:130px;overflow:auto"><table class="modal-table"><tbody>${ingRows}</tbody></table></div>`;
        subEl.querySelector("#int-sub-ok").onclick = () => subEl.classList.add("hidden");
      };
      bd.querySelector("#int-save").onclick = saveInterview;
      bd.querySelector("#int-open").onclick = () => {
        confirmUnsaved(async () => {
          let path;
          try {
            path = await open({ filters: [{ name: "Interviews", extensions: ["int"] }], defaultPath: state.dataDir || undefined });
          } catch (err) {
            openMessageModal({ title: "Diet History", message: String(err) });
            return;
          }
          if (!path) return;
          try {
            nodes = await invoke("open_interview_cmd", { path });
            intFilePath = path;
            dirty = false;
            expanded.clear();
            selIdx = 0;
            render();
          } catch (err) {
            openMessageModal({ title: "Diet History", message: String(err) });
          }
        });
      };
      bd.querySelector("#int-xfer").onclick = () => {
        confirmUnsaved(async () => {
          const newRows = [];
          let meal = "BREAKFAST";
          let foodCount = 0;
          for (const n of nodes) {
            if (!n.code && n.level === 0) {
              meal = n.name.toUpperCase();
              newRows.push({ kind: "heading", code: "", name: n.name, grams: 0, portion: "", gramsText: null, meal });
            } else if (n.code && n.freqPerWeek > 0) {
              const portionG = n.portionG > 0 ? n.portionG : (n.defaultPortionG > 0 ? n.defaultPortionG : 100);
              const perDayG = roundHalfEven((n.freqPerWeek * portionG) / 7);
              newRows.push({ kind: "food", code: n.code, name: n.name, grams: perDayG, portion: "", gramsText: null, meal });
              foodCount += 1;
            }
          }
          if (!foodCount) {
            openMessageModal({ title: "Diet History", message: "No items with frequency > 0 selected." });
            return;
          }
          const sep = state.dataDir?.includes("\\") ? "\\" : "/";
          const interviePath = state.dataDir ? `${state.dataDir.replace(/[\\/]+$/, "")}${sep}intervie.epl` : "intervie.epl";
          try {
            await invoke("save_epl_grid", { path: interviePath, rows: newRows, footerLines: [] });
          } catch (err) {
            openMessageModal({ title: "Diet History", message: String(err) });
            return;
          }
          state.rows = padRows(newRows);
          state.days = 1;
          state.recGroupIndex = 0;
          state.targetEnergyKcal = null;
          state.currentFilePath = interviePath;
          state.ffqMode = false;
          state.footerLines = [];
          state.selectionRange = null;
          state.activeCell = { row: 0, col: state.showCodeCol ? 2 : 1 };
          state.dirty = false;
          closeModal();
          onTransferPlan?.();
        });
      };
      bd.querySelector("#int-help").onclick = () => openHelpModal("contents", 12);
      bd.querySelector("#int-cancel").onclick = () => confirmUnsaved(closeModal);

      onKey = (e) => {
        if (document.getElementById("modal-root")?.lastElementChild !== bd) return;
        const tag = document.activeElement?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        if (e.ctrlKey || e.altKey || e.metaKey) return;
        if (/^[0-7]$/.test(e.key)) {
          e.preventDefault();
          applyFreq(Number(e.key), false);
        } else if (e.key === "v" || e.key === "V") {
          e.preventDefault();
          applyFreq(0.25, true);
        } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          const vis = visibleIndices();
          const pos = vis.indexOf(selIdx);
          const nxt = e.key === "ArrowDown" ? pos + 1 : pos - 1;
          if (nxt >= 0 && nxt < vis.length) {
            selIdx = vis[nxt];
            render();
          }
        } else if (e.key === "ArrowRight" && !nodes[selIdx]?.code && hasChildren(selIdx)) {
          e.preventDefault();
          expanded.add(selIdx);
          render();
        } else if (e.key === "ArrowLeft" && !nodes[selIdx]?.code && expanded.has(selIdx)) {
          e.preventDefault();
          expanded.delete(selIdx);
          render();
        }
      };
      document.addEventListener("keydown", onKey);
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
        <div class="field" style="flex:1;min-width:180px"><label>Additional Information</label><textarea id="lf-memo" rows="2" readonly style="resize:vertical"></textarea></div>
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
          const pRows = (cur.portions || []).map((p, pi) => `<tr><td>Portion ${pi + 1}</td><td>g</td><td class="num"><input class="lf-vp" data-pi="${pi}" type="number" step="1" value="${Math.round(p.grams || 0)}" style="width:90px;text-align:right"/></td></tr>`).join("");
          wrap.innerHTML = `<table class="modal-table"><thead><tr><th>Property / Nutrient</th><th>Unit</th><th class="num">Value</th></tr></thead><tbody>
            <tr><td>Standard portion</td><td>g</td><td class="num"><input id="lf-v-std" type="number" step="1" value="${cur.default_portion_g || 0}" style="width:90px;text-align:right"/></td></tr>
            <tr><td>Kitchen waste</td><td>%</td><td class="num"><input id="lf-v-waste" type="number" min="0" max="100" step="0.1" value="${Number((cur.kitchen_waste || 0).toFixed(1))}" style="width:90px;text-align:right"/></td></tr>
            ${pRows}
            ${colsIdx.map((ni) => `<tr><td>${esc(state.meta[ni]?.name)}</td><td>${esc(state.meta[ni]?.unit)}</td><td class="num"><input class="lf-vn" data-ni="${ni}" type="number" step="0.1" value="${cur.nutrients[ni] >= 0 ? cur.nutrients[ni].toFixed(1) : ""}" style="width:90px;text-align:right"/></td></tr>`).join("")}
          </tbody></table>`;
          wrap.querySelector("#lf-v-std").onchange = (e) => { cur.default_portion_g = parseFloat(e.target.value) || 0; render(); };
          wrap.querySelector("#lf-v-waste").onchange = (e) => { cur.kitchen_waste = Math.max(0, Math.min(100, parseFloat(e.target.value) || 0)); render(); };
          wrap.querySelectorAll(".lf-vp").forEach((inp) => {
            inp.onchange = () => { const pi = parseInt(inp.dataset.pi, 10); if (cur.portions[pi]) cur.portions[pi].grams = parseFloat(inp.value) || 0; };
          });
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
          <th class="${fixedCol ? "sticky-col" : ""}">Code</th><th class="${fixedCol ? "sticky-col" : ""}">Food</th><th class="num">Std g</th><th class="num">Waste %</th>
          ${colsIdx.map((ni) => `<th class="num">${esc(state.meta[ni]?.short_name || "")}</th>`).join("")}
        </tr></thead><tbody id="lf-tb"></tbody></table>`;
        const tb = wrap.querySelector("#lf-tb");
        slice.forEach(({ f }, offset) => {
          const gi = winStart + offset;
          const tr = document.createElement("tr");
          if (gi === selPos) tr.classList.add("selected");
          tr.innerHTML = `<td><input type="text" value="${esc(f.code)}" style="width:74px"/></td>
            <td><input type="text" value="${esc(f.name)}" style="width:210px"/></td>
            <td class="num"><input type="number" step="1" value="${f.default_portion_g}" style="width:54px;text-align:right"/></td>
            <td class="num"><input type="number" min="0" max="100" step="0.1" value="${Number((f.kitchen_waste || 0).toFixed(1))}" style="width:48px;text-align:right"/></td>
            ${colsIdx.map((ni) => `<td class="num"><input data-ni="${ni}" type="number" step="0.1" value="${f.nutrients[ni] >= 0 ? f.nutrients[ni].toFixed(1) : ""}" style="width:60px;text-align:right"/></td>`).join("")}`;
          tr.onclick = () => { if (selPos !== gi) { selPos = gi; render(); } };
          const inputs = tr.querySelectorAll("input");
          inputs[0].onchange = () => { f.code = inputs[0].value.trim(); };
          inputs[1].onchange = () => { f.name = inputs[1].value; };
          inputs[2].onchange = () => { f.default_portion_g = parseFloat(inputs[2].value) || 0; };
          inputs[3].onchange = () => { f.kitchen_waste = Math.max(0, Math.min(100, parseFloat(inputs[3].value) || 0)); };
          for (let j = 4; j < inputs.length; j++) {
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
  let retentionFactors = [...(activeScheme?.factors || new Array(state.meta.length || 225).fill(1))];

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
              <button type="button" id="rz-portion">Portion</button>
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
              <div class="modal-scroll" style="height:155px"><table class="modal-table">
                <thead><tr><th>Nutrient</th><th class="num">Yield</th></tr></thead>
                <tbody id="rz-ret-tb"></tbody>
              </table></div>
            </div>
            <fieldset class="dlg-groupbox" style="flex:1">
              <legend>Retention-schemes</legend>
              <div class="dlg-col" id="rz-schemes" style="gap:5px"></div>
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

      const makeSchemeBtn = (s) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = `${s.name}`;
        if (activeScheme?.id === s.id) btn.className = "btn-primary";
        btn.title = s.groupLabel;
        btn.onclick = () => {
          activeScheme = s;
          yieldPct = Math.round(s.yieldRatio * 100);
          yieldInp.value = String(yieldPct);
          retentionFactors = [...(s.factors || new Array(state.meta.length || 225).fill(1))];
          renderSchemes();
          renderRetention();
        };
        return btn;
      };

      const renderSchemes = () => {
        schEl.innerHTML = "";
        const all = state.retention || [];
        const groups = [
          { title: "With cooking liquid", items: all.slice(0, 6) },
          { title: "Without cooking liquid", items: all.slice(6, 11) },
          { title: "Breaded heated in", items: all.slice(11, 14) },
          { title: "", items: all.slice(14) },
        ];
        groups.forEach((grp) => {
          if (!grp.items.length) return;
          if (grp.title) {
            const box = document.createElement("fieldset");
            box.className = "dlg-groupbox";
            box.style.padding = "4px 6px";
            box.innerHTML = `<legend>${esc(grp.title)}</legend><div class="retention-grid"></div>`;
            const grid = box.querySelector(".retention-grid");
            grp.items.forEach((s) => grid.appendChild(makeSchemeBtn(s)));
            schEl.appendChild(box);
          } else {
            const row = document.createElement("div");
            row.className = "retention-grid";
            grp.items.forEach((s) => row.appendChild(makeSchemeBtn(s)));
            schEl.appendChild(row);
          }
        });
      };

      const renderRetention = () => {
        retTb.innerHTML = "";
        const seenNi = new Set();
        const order = [...state.displayIndices, ...state.meta.map((_, i) => i)].filter((ni) => {
          if (seenNi.has(ni)) return false;
          seenNi.add(ni);
          return Boolean(state.meta[ni]?.name?.trim());
        });
        order.forEach((ni) => {
          const m = state.meta[ni];
          const pct = Math.round((retentionFactors[ni] ?? 1) * 100);
          const tr = document.createElement("tr");
          tr.innerHTML = `<td>${esc(m.short_name || m.name)}</td><td class="num"><input type="number" min="0" max="500" step="1" value="${pct}" style="width:46px;padding:1px 3px;text-align:right"/>%</td>`;
          tr.querySelector("input").onchange = (e) => {
            const v = parseNativeFloat(e.target.value);
            retentionFactors[ni] = Number.isNaN(v) ? 1 : Math.max(0, Math.min(500, v) / 100);
          };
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
            rec.ingredients.push({ grams: h.defaultPortionG > 0 ? h.defaultPortionG : 100, code: h.code, name: h.name, notes: "" });
            render();
          },
        });
      };
      bd.querySelector("#rz-del").onclick = () => {
        const rec = recipes[selRecIdx];
        if (rec?.ingredients[selIngIdx]) { rec.ingredients.splice(selIngIdx, 1); selIngIdx = Math.max(0, selIngIdx - 1); render(); }
      };
      bd.querySelector("#rz-portion").onclick = () => {
        const rec = recipes[selRecIdx];
        const ing = rec?.ingredients?.[selIngIdx];
        if (!ing) return;
        openPortionsModal(0, {
          hideFrequency: false,
          foodCode: ing.code,
          onApplyGrams: (g) => {
            ing.grams = g;
            render();
          },
        });
      };
      bd.querySelector("#rz-recalc").onclick = () => {
        const rec = recipes[selRecIdx];
        if (rec) {
          const rawSum = (rec.ingredients || []).reduce((a, b) => a + (b.grams || 0), 0);
          rec.yieldGrams = Math.max(1, Math.round(rawSum * (yieldPct / 100)));
        }
        renderRetention();
      };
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
        if (!rec) return;
        // Native TRezepte__Button2Click (0x50c9b8): recipe title, ingredients + col4 annotations, and Memo1 notes only
        const rtf = [`${RTF_A4_PREAMBLE}\\f0\\fs30\\b ${escRtf(rec.name)}\\fs24\\b0\\par\\par `];
        for (const i of rec.ingredients || []) {
          const noteSuffix = i.notes && i.notes.trim() ? ` (${escRtf(i.notes.trim())})` : "";
          rtf.push(`${Math.round(i.grams)} g \\tab ${escRtf(i.name)}${noteSuffix}\\par `);
        }
        rtf.push("\\par ");
        if (rec.notes && rec.notes.trim()) {
          for (const nl of rec.notes.split(/\r?\n/)) {
            if (nl.trim()) rtf.push(`${escRtf(nl.trim())}\\par `);
          }
        }
        rtf.push("}");
        await openRawRtf(rtf.join(""));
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
          retentionFactors,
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

  let commentState = {
    groupIdx: 0,
    memo: "",
    targetIdx: 0,
    mode: "pct",
    rows: Array.from({ length: 7 }, (_, i) => ({ op: i === 6 ? ">" : "<", threshold: "", text: "" })),
  };
  try {
    const savedC = JSON.parse(localStorage.getItem("nsm1_comment_rules") || "null");
    if (savedC?.rows?.length === 7) commentState = savedC;
  } catch {}

  let deficitMap = {};
  try {
    deficitMap = JSON.parse(localStorage.getItem("nsm1_deficit_foods") || "{}");
  } catch {}
  const validNutrients = meta.filter((m) => m.name.trim());
  let deficitNutIdx = validNutrients[0]?.index ?? 0;
  let deficitSelRow = 0;

  showModal({
    title: "Modification of nutrient description, headings and groups for energy values",
    width: "740px",
    footerAlign: "between",
    bodyHtml: `
      <div class="tab-bar" id="be-tabs">
        <button type="button" class="active" data-t="0">Nutrients</button>
        <button type="button" data-t="1">Headings</button>
        <button type="button" data-t="2">Activities for energy requirement</button>
        <button type="button" data-t="3">Text for comments</button>
        <button type="button" data-t="4">Foods for deficit supply</button>
      </div>
      <div class="modal-scroll" id="be-body" style="max-height:380px"></div>`,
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
        localStorage.setItem("nsm1_comment_rules", JSON.stringify(commentState));
        localStorage.setItem("nsm1_deficit_foods", JSON.stringify(deficitMap));
        await invoke("save_sprache_cmd", { meta, headings, activities });
        closeModal();
        onDbChanged?.();
      }},
    ],
    onMount: (bd) => {
      const body = bd.querySelector("#be-body");
      const recGroups = state.recFiles[state.recFile] || ["Standard group"];
      const render = () => {
        bd.querySelectorAll("#be-tabs button").forEach((b) => b.classList.toggle("active", parseInt(b.dataset.t, 10) === tab));
        if (tab === 0) {
          body.innerHTML = `<table class="modal-table"><thead><tr><th class="num">No.</th><th>Name long</th><th>Name short</th><th>Unit</th><th>Abbr.</th><th class="num">Decimals</th></tr></thead><tbody>
            ${meta.filter((m) => m.name.trim()).map((m) => `<tr>
              <td class="num">${m.index + 1}</td>
              <td><input data-i="${m.index}" data-k="name" value="${esc(m.name)}" style="width:170px"/></td>
              <td><input data-i="${m.index}" data-k="short_name" value="${esc(m.short_name)}" style="width:96px"/></td>
              <td><input data-i="${m.index}" data-k="unit" value="${esc(m.unit)}" style="width:58px"/></td>
              <td><input data-i="${m.index}" data-k="code" value="${esc(m.code || "")}" style="width:68px"/></td>
              <td class="num"><input data-i="${m.index}" data-k="decimals" type="number" min="0" max="4" value="${m.decimals}" style="width:50px;text-align:right"/></td>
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
        } else if (tab === 3) {
          const targetOpts = `<option value="-1">Body weight</option>${validNutrients.map((m) => `<option value="${m.index}">${esc(m.name)}</option>`).join("")}`;
          body.innerHTML = `
            <div style="padding:8px;display:flex;flex-direction:column;gap:8px">
              <div class="dlg-split" style="align-items:flex-start">
                <div class="field" style="width:180px;flex-shrink:0">
                  <label>Nutrient comparison group</label>
                  <select id="tc-grp">${recGroups.map((g, i) => `<option value="${i}" ${i === commentState.groupIdx ? "selected" : ""}>${esc(g)}</option>`).join("")}</select>
                </div>
                <textarea id="tc-memo" rows="2" placeholder="Comment summary note..." style="flex:1">${esc(commentState.memo || "")}</textarea>
              </div>
              <div class="flex-row" style="gap:16px;align-items:flex-end">
                <div class="field" style="width:180px">
                  <label>Weight/Nutrients</label>
                  <select id="tc-target">${targetOpts}</select>
                </div>
                <div class="field">
                  <label>Comparison with recommendations</label>
                  <div class="flex-row" style="gap:14px;padding:3px 0">
                    <label class="dlg-radio"><input type="radio" name="tc-mode" value="pct" ${commentState.mode !== "abs" ? "checked" : ""} /> %</label>
                    <label class="dlg-radio"><input type="radio" name="tc-mode" value="abs" ${commentState.mode === "abs" ? "checked" : ""} /> absolut</label>
                  </div>
                </div>
              </div>
              <div class="dlg-col" style="gap:5px">
                ${commentState.rows.map((r, ri) => `
                  <div class="flex-row" style="gap:6px;flex-wrap:nowrap;align-items:flex-start">
                    <select class="tc-op" data-r="${ri}" style="width:44px">
                      <option value="<" ${r.op === "<" ? "selected" : ""}>&lt;</option>
                      <option value=">" ${r.op === ">" ? "selected" : ""}>&gt;</option>
                    </select>
                    <input class="tc-k" data-r="${ri}" type="text" value="${esc(r.threshold)}" style="width:48px;text-align:right" />
                    <textarea class="tc-m" data-r="${ri}" rows="1" style="flex:1;min-width:0">${esc(r.text)}</textarea>
                  </div>`).join("")}
              </div>
            </div>`;
          body.querySelector("#tc-grp").onchange = (e) => { commentState.groupIdx = parseInt(e.target.value, 10) || 0; };
          body.querySelector("#tc-memo").onchange = (e) => { commentState.memo = e.target.value; };
          const tgtEl = body.querySelector("#tc-target");
          tgtEl.value = String(commentState.targetIdx ?? -1);
          tgtEl.onchange = (e) => { commentState.targetIdx = parseInt(e.target.value, 10); };
          body.querySelectorAll('input[name="tc-mode"]').forEach((r) => { r.onchange = () => { commentState.mode = r.value; }; });
          body.querySelectorAll(".tc-op").forEach((s) => { s.onchange = () => { commentState.rows[parseInt(s.dataset.r, 10)].op = s.value; }; });
          body.querySelectorAll(".tc-k").forEach((inp) => { inp.onchange = () => { commentState.rows[parseInt(inp.dataset.r, 10)].threshold = inp.value; }; });
          body.querySelectorAll(".tc-m").forEach((ta) => { ta.onchange = () => { commentState.rows[parseInt(ta.dataset.r, 10)].text = ta.value; }; });
        } else {
          const list = deficitMap[String(deficitNutIdx)] || [];
          body.innerHTML = `
            <div style="padding:8px">
              <div style="font-size:12px;font-weight:600;margin-bottom:6px">Foods for compensation of nutrient deficits</div>
              <div class="dlg-split" style="align-items:flex-start">
                <div class="field" style="width:160px;flex-shrink:0">
                  <label>Nutrient</label>
                  <select id="df-nut">${validNutrients.map((m) => `<option value="${m.index}" ${m.index === deficitNutIdx ? "selected" : ""}>${esc(m.name)}</option>`).join("")}</select>
                </div>
                <div class="modal-scroll" style="flex:1;height:270px"><table class="modal-table">
                  <thead><tr><th>Code</th><th>Food</th><th class="num">Per 100g</th></tr></thead>
                  <tbody id="df-tb">${list.length ? list.map((it, i) => `<tr class="${i === deficitSelRow ? "selected" : ""}" data-i="${i}"><td><code>${esc(it.code)}</code></td><td>${esc(it.name)}</td><td class="num">${esc(it.val ?? "-")}</td></tr>`).join("") : `<tr><td colspan="3" style="text-align:center;color:var(--muted)">No custom foods configured for this nutrient</td></tr>`}</tbody>
                </table></div>
                <fieldset class="dlg-groupbox" style="width:100px;flex-shrink:0">
                  <legend>Food</legend>
                  <button type="button" id="df-add">Add</button>
                  <button type="button" id="df-del">Delete</button>
                </fieldset>
              </div>
            </div>`;
          body.querySelector("#df-nut").onchange = (e) => { deficitNutIdx = parseInt(e.target.value, 10) || 0; deficitSelRow = 0; render(); };
          body.querySelectorAll("#df-tb tr[data-i]").forEach((tr) => {
            tr.onclick = () => { deficitSelRow = parseInt(tr.dataset.i, 10); render(); };
          });
          body.querySelector("#df-add").onclick = () => {
            openFoodSelectModal({
              onPickFood: (h) => {
                const k = String(deficitNutIdx);
                if (!deficitMap[k]) deficitMap[k] = [];
                deficitMap[k].push({ code: h.code, name: h.name, val: h.energyKcal?.toFixed?.(1) || "-" });
                deficitSelRow = deficitMap[k].length - 1;
                render();
              },
            });
          };
          body.querySelector("#df-del").onclick = () => {
            const k = String(deficitNutIdx);
            if (deficitMap[k]?.[deficitSelRow]) {
              deficitMap[k].splice(deficitSelRow, 1);
              deficitSelRow = Math.max(0, deficitSelRow - 1);
              render();
            }
          };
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
    const parts = String(s || "").trim().split(/[./-]/).map((n) => parseInt(n, 10));
    if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
    const [d, m, y] = parts;
    if (d < 1 || d > 31 || m < 1 || m > 12 || !y) return null;
    return Date.UTC(y < 100 ? 2000 + y : y, m - 1, d);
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
              <div class="dlg-split" style="gap:8px">
                <div class="field" style="flex:1"><label>Family name</label><input id="an-family" type="text" /></div>
                <div class="field" style="flex:1"><label>First name</label><input id="an-first" type="text" /></div>
              </div>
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
        const rawNm = String(ch.name || "");
        const parts = rawNm.includes(",") ? rawNm.split(",", 2) : rawNm.trim().split(/\s+/, 2);
        bd.querySelector("#an-family").value = (parts[0] || "").trim();
        bd.querySelector("#an-first").value = (parts[1] || "").trim();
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
      const syncChildName = () => {
        const fam = bd.querySelector("#an-family").value.trim();
        const fst = bd.querySelector("#an-first").value.trim();
        children[cIdx].name = fst ? `${fam}, ${fst}` : fam;
        markDirty();
        render();
      };
      bd.querySelector("#an-family").onchange = syncChildName;
      bd.querySelector("#an-first").onchange = syncChildName;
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
        if (!ch) return;
        const isBoy = ch.sex.toLowerCase().startsWith("b") || ch.sex === "m";
        const sexTxt = isBoy ? "Boy" : "Girl";
        const rawNm = String(ch.name || "");
        const parts = rawNm.includes(",") ? rawNm.split(",", 2) : [rawNm, ""];
        const dispName = `${(parts[0] || "").trim()} ${(parts[1] || "").trim()}`.trim();
        const latestVis = ch.visits?.[ch.visits.length - 1];
        const ageRes = latestVis ? await computeVisitMetrics(ch, latestVis) : null;
        const ageStr = ageRes ? `${(ageRes.ageMonths / 12).toFixed(1)} years` : "";
        const results = await Promise.all((ch.visits || []).map((v) => computeVisitMetrics(ch, v)));
        const fmtZ = (z) => (z != null ? formatNative(z, 2) : "-");
        const rtf = [
          `${RTF_A4_TUR_PREAMBLE}\\pard\\f0\\fs30\\b Individual anthropometric assessment\\b0\\fs24\\par \\par \\tql\\tx3000 `,
          `Name: \\tab ${escRtf(dispName)}\\par `,
          `Date of Birth: \\tab ${escRtf(ch.birthdate || "")}${ageStr ? ` (${escRtf(ageStr)})` : ""}\\par `,
          `Additional Information: \\tab ${escRtf((ch.info || "").replace(/\r?\n/g, " "))}\\par `,
          `Sex: \\tab ${sexTxt}\\par\\par\\pard `,
          `\\f0\\fs26\\b Result:\\b0\\fs24\\par\\par `,
          `\\tqc\\tx2300\\tqc\\tx3700\\tqc\\tx4800\\tqc\\tx5800\\tqc\\tx6800\\tqc\\tx7800\\tqc\\tx8800 `,
          `Exam. date\\tab Weight (kg)\\tab Height (cm)\\tab WAZ\\tab HAZ\\tab WHZ\\tab\\par `,
        ];
        (ch.visits || []).forEach((v, idx) => {
          const r = results[idx];
          rtf.push(`${escRtf(v.date)}\\tab ${formatNative(v.weightKg, 1)}\\tab ${formatNative(v.heightCm, 1)}\\tab ${fmtZ(r?.waz)}\\tab ${fmtZ(r?.haz)}\\tab ${fmtZ(r?.whz)}\\tab\\par `);
        });
        rtf.push("\\par\\pard\\par }");
        await openRawRtf(rtf.join(""));
      };
      const openAnthroChart = async (multi) => {
        const ch = children[cIdx];
        const sexCode = ch.sex.toLowerCase().startsWith("b") || ch.sex === "m" ? "m" : "w";
        const pts = [];
        for (const v of (multi ? ch.visits : [ch.visits[vIdx]].filter(Boolean))) {
          const m = await computeVisitMetrics(ch, v);
          if (m) pts.push({ label: v.date, ageMonths: m.ageMonths, weightKg: v.weightKg, heightCm: v.heightCm, waz: m.waz ?? 0, haz: m.haz ?? 0, whz: m.whz ?? 0 });
        }
        let metric = "waz";
        const curvesByMetric = {};
        for (const mk of ["waz", "haz", "whz"]) {
          try { curvesByMetric[mk] = await invoke("get_anthro_curves_cmd", { sex: sexCode, metric: mk }); } catch { curvesByMetric[mk] = []; }
        }
        showModal({
          title: "Chart",
          width: "685px",
          bodyHtml: `
            <div id="ga-svg"></div>
            <div class="flex-row no-print" style="justify-content:space-between;margin-top:8px">
              <div class="flex-row" style="gap:12px">
                <label class="dlg-radio"><input type="radio" name="ga-m" value="waz" checked /> Weight-for-Age</label>
                <label class="dlg-radio"><input type="radio" name="ga-m" value="haz" /> Height-for-Age</label>
                <label class="dlg-radio"><input type="radio" name="ga-m" value="whz" /> Weight-for-Height</label>
              </div>
            </div>`,
          buttons: [
            { label: "Clipboard", onClick: async (cbd) => {
              const svg = cbd.querySelector("#ga-svg-canvas");
              if (!svg) {
                openMessageModal({ title: "Clipboard", message: "No chart data available to copy." });
                return;
              }
              const txt = pts.map((p) => `${p.label}\tWt:${p.weightKg}\tHt:${p.heightCm}\t${metric.toUpperCase()}:${p[metric].toFixed(2)}`).join("\n");
              const ok = await copySvgToWhiteClipboard(svg, txt);
              openMessageModal({
                title: "Clipboard",
                message: ok
                  ? "The diagram is saved in the clipboard and can be integrated in another application."
                  : "Failed to copy diagram to clipboard.",
              });
            }},
            { label: "Print", onClick: (cbd) => {
              const svg = cbd.querySelector("#ga-svg-canvas");
              if (!svg) {
                openMessageModal({ title: "Print", message: "No chart data available to print." });
                return;
              }
              printIsolatedHtml(`<div class="print-row">${serializeLightSvg(svg)}</div>`);
            }},
            { label: "Close", primary: true, onClick: closeModal },
          ],
          onMount: (cbd) => {
            const draw = () => {
              const W = 620, H = 280, ML = 50, MR = 58, MT = 28, MB = 36;
              const curve = curvesByMetric[metric] || [];
              const xOfPt = (p) => (metric === "whz" ? p.heightCm : p.ageMonths);
              const yOfPt = (p) => (metric === "haz" ? p.heightCm : p.weightKg);
              const xVals = [...curve.map((c) => c.x), ...pts.map(xOfPt)];
              const yVals = [...curve.flatMap((c) => [c.sd[0], c.sd[6]]), ...pts.map(yOfPt)];
              const minX = xVals.length ? Math.floor(Math.min(...xVals)) : 0;
              const maxX = xVals.length ? Math.ceil(Math.max(...xVals)) : 60;
              const minY = yVals.length ? Math.floor(Math.min(...yVals) - 1) : 0;
              const maxY = yVals.length ? Math.ceil(Math.max(...yVals) + 1) : 25;
              const sx = (x) => ML + ((x - minX) / Math.max(1e-6, maxX - minX)) * (W - ML - MR);
              const sy = (y) => H - MB - ((y - minY) / Math.max(1e-6, maxY - minY)) * (H - MT - MB);
              const sdStyles = [
                { k: 0, lbl: "-3 SD", col: "#ef4444", dash: "2,2" },
                { k: 1, lbl: "-2 SD", col: "#f97316", dash: "4,3" },
                { k: 2, lbl: "-1 SD", col: "#eab308", dash: "4,3" },
                { k: 3, lbl: "Median", col: "#16a34a", dash: "" },
                { k: 4, lbl: "+1 SD", col: "#eab308", dash: "4,3" },
                { k: 5, lbl: "+2 SD", col: "#f97316", dash: "4,3" },
                { k: 6, lbl: "+3 SD", col: "#ef4444", dash: "2,2" },
              ];
              const sdLines = sdStyles.map((st) => {
                if (!curve.length) return "";
                const pStr = curve.map((c) => `${sx(c.x).toFixed(1)},${sy(c.sd[st.k]).toFixed(1)}`).join(" ");
                const lastC = curve[curve.length - 1];
                return `<polyline fill="none" stroke="${st.col}" stroke-width="${st.k === 3 ? "1.7" : "1.1"}" ${st.dash ? `stroke-dasharray="${st.dash}"` : ""} points="${pStr}"/>
                  <text x="${(sx(lastC.x) + 4).toFixed(1)}" y="${(sy(lastC.sd[st.k]) + 3).toFixed(1)}" font-size="9" fill="${st.col}">${st.lbl}</text>`;
              }).join("");
              const ptPoly = pts.map((p) => `${sx(xOfPt(p)).toFixed(1)},${sy(yOfPt(p)).toFixed(1)}`).join(" ");
              const titleMap = { waz: "Weight-for-Age", haz: "Height-for-Age", whz: "Weight-for-Height" };
              const xLbl = metric === "whz" ? "Length / Height (cm)" : "Age (Months)";
              const yLbl = metric === "haz" ? "cm" : "kg";
              cbd.querySelector("#ga-svg").innerHTML = `<svg id="ga-svg-canvas" class="svg-chart" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
                <text x="${W / 2}" y="16" text-anchor="middle" font-size="13" font-weight="600" fill="var(--text)">${titleMap[metric]} (${esc(ch.name || "")})</text>
                <line x1="${ML}" y1="${MT}" x2="${ML}" y2="${H - MB}" stroke="var(--text)" opacity="0.6"/>
                <line x1="${ML}" y1="${H - MB}" x2="${W - MR}" y2="${H - MB}" stroke="var(--text)" opacity="0.6"/>
                <text x="${ML - 6}" y="${MT + 8}" text-anchor="end" font-size="10" fill="var(--text)">${maxY} ${yLbl}</text>
                <text x="${ML - 6}" y="${H - MB}" text-anchor="end" font-size="10" fill="var(--text)">${minY} ${yLbl}</text>
                <text x="${(ML + W - MR) / 2}" y="${H - 8}" text-anchor="middle" font-size="10.5" fill="var(--text)">${xLbl}</text>
                ${sdLines}
                ${pts.length > 1 ? `<polyline fill="none" stroke="#15803d" stroke-width="2.2" points="${ptPoly}"/>` : ""}
                ${pts.map((p) => `<circle cx="${sx(xOfPt(p)).toFixed(1)}" cy="${sy(yOfPt(p)).toFixed(1)}" r="4.2" fill="#15803d" stroke="#ffffff" stroke-width="1"/>`).join("")}
              </svg>`;
            };
            cbd.querySelectorAll('input[name="ga-m"]').forEach((r) => { r.onchange = () => { metric = r.value; draw(); }; });
            draw();
          },
          onClose: () => document.getElementById("ns-print-frame")?.remove(),
        });
      };
      bd.querySelector("#an-c1").onclick = () => openAnthroChart(false);
      bd.querySelector("#an-c2").onclick = () => openAnthroChart(true);
      render();
    },
  });
}
