import { state, FOOD_GROUPS, padRows, commitMutation, clearHistory, roundHalfEven, roundHalfAway, formatNative, parseNativeFloat, deleteEmptyLines } from "./state.js";
import {
  showModal,
  closeModal,
  attachModalUndoScope,
  attachModalSearchBar,
  openMessageModal,
  openInputBoxModal,
  openFoodSelectModal,
  openFoodPictureModal,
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
  f32RoundHalfEven,
  unitEnergyLabel,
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
    helpTopic: 5,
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

        const sortedRes = [...res].sort((a, b) =>
          String(a.fileName || "").localeCompare(String(b.fileName || ""), "en", { sensitivity: "base" }));
        const firstRows = sortedRes[0]?.rows || [];
        const nCount = Math.max(1, sortedRes.length);
        const avgRows = firstRows.map((r, j) => {
          const avgAmt = sortedRes.reduce((acc, rec) => acc + (rec.rows[j]?.amount || 0), 0) / nCount;
          const validRecs = sortedRes.map((rec) => rec.rows[j]?.recommended).filter((x) => x != null && x > 0);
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
          sortedRes.map((rec) => ({ macroPct: rec.macroPct, weight: Math.max(0, rec.rows?.find((x) => x.index === 0)?.amount || 0) })),
        );

        if (outMode === "diagram") {
          openMultiDiagramModal(sortedRes, avgRows, avgMacro);
          return;
        }

        const fmtUnit = (u) => {
          const s = String(u || "");
          return s.length === 1 ? ` ${s}` : s;
        };
        const fmtExcelNum = (v, dec = 2, preserveNegZero = false) => {
          const raw = Number(v);
          const f = Math.fround(Number.isFinite(raw) ? raw : 0);
          const s = formatNative(f, dec).replace(".", ",");
          if (preserveNegZero && f < 0 && !s.startsWith("-")) return `-${s}`;
          return s;
        };
        const macroColsExcel = (amounts, mp, dec = 2, padW = 0) => {
          const macroSum = (mp?.protein || 0) + (mp?.fat || 0) + (mp?.carb || 0) + (mp?.alcohol || 0);
          const pctMap = { 2: mp?.protein || 0, 3: mp?.fat || 0, 4: mp?.carb || 0, 8: mp?.alcohol || 0 };
          return firstRows.flatMap((r, j) => {
            const rawVal = amounts[j] ?? 0;
            const s = fmtExcelNum(rawVal, dec, dec === 2);
            const v = padW > 0 ? s.padStart(padW, " ") : s;
            if (!MA_MACRO_INDICES.has(r.index)) return [v];
            if (macroSum <= 0.0001) return [v, ""];
            return [v, String(roundHalfAway(pctMap[r.index]))];
          });
        };
        const nutMacroHdr = firstRows.flatMap((r) =>
          MA_MACRO_INDICES.has(r.index) ? [`${r.name} (${fmtUnit(r.unit)})`, "%"] : [`${r.name} (${fmtUnit(r.unit)})`]);

        if (outMode === "excel") {
          // Native TManalys 4 separate Excel TSV files: result.txt (opened), meals.txt, lm.txt, group.txt
          const resultTsv = [
            "Tabulated evaluation of several food records",
            ["Plan", "", "days", "Energy consumption", ...nutMacroHdr, "Name", "Age", "Height (cm)", "Weight (kg)", "Sex", "Basal (kJ)", "Additional (kJ)", "Sum (kJ)"].join("\t"),
          ];
          for (const rec of sortedRes) {
            const eCons = rec.energyConsumption ?? (rec.profile?.totalKj > 0 ? (state.kcal ? rec.profile.totalKj / 4.184 : rec.profile.totalKj) : null);
            const eConsStr = eCons != null ? fmtExcelNum(eCons, 2, false) : "";
            const p = rec.profile;
            const pCols = p
              ? [p.name, String(p.age), String(p.heightCm), String(p.weightKg), p.sex, formatNative(p.bmrKj, 0).padStart(6, " "), formatNative(p.activityKj, 0).padStart(6, " "), formatNative(p.totalKj, 0).padStart(6, " ")]
              : ["", "", "", "", "", "", "", ""];
            resultTsv.push([rec.fileName, "", String(rec.days), eConsStr, ...macroColsExcel(rec.rows.map((nr) => nr.amount), rec.macroPct, 2, 0), ...pCols, ""].join("\t"));
            if (incMissing) {
              const mCols = firstRows.flatMap((r, j) => {
                const mStr = String(roundHalfAway(rec.missingPcts?.[j] || 0)).padStart(4, " ");
                return MA_MACRO_INDICES.has(r.index) ? [mStr, ""] : [mStr];
              });
              resultTsv.push(["% not calculated", "", "", "", ...mCols, ""].join("\t"));
            }
          }
          await openGeneratedTsvPublic(resultTsv.join("\r\n"), "result.txt", true);

          if (incMealEval) {
            const mealTsv = ["Meal evaluation"];
            for (const rec of sortedRes) {
              for (const m of rec.meals || []) {
                mealTsv.push([rec.fileName, "", m.meal, "", ...macroColsExcel(m.amounts || [], m.macroPct, 2, 0), ""].join("\t"));
              }
              mealTsv.push("");
            }
            await openGeneratedTsvPublic(mealTsv.join("\r\n"), "meals.txt", false);
          }

          if (incExcelRec) {
            const fmtLmGrams = (g) => {
              const n = Math.fround(Number(g) || 0);
              if (Math.abs(n - Math.round(n)) < 1e-4) return String(Math.round(n));
              if (Math.abs(n * 10 - Math.round(n * 10)) < 1e-4) return formatNative(n, 1);
              return formatNative(n, 2).replace(".", ",").padStart(9, " ");
            };
            const lmTsv = [];
            if (detailed) {
              lmTsv.push(["", "", "", "g", ...nutMacroHdr, ""].join("\t"));
              for (const rec of sortedRes) {
                const list = incRecipeUnroll ? rec.itemsUnrolled : rec.itemsRaw;
                for (const it of list || []) {
                  lmTsv.push([rec.fileName, it.code, it.name, fmtLmGrams(it.grams), ...macroColsExcel(it.amounts || [], it.macroPct, 1, 7)].join("\t"));
                }
              }
            } else {
              const agg = new Map();
              for (const rec of sortedRes) {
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
              lmTsv.push(["", "", "g", ...nutMacroHdr, ""].join("\t"));
              for (const [c, v] of agg.entries()) {
                const mp = macroPctFromAmounts(firstRows, v.amounts, v.parts);
                lmTsv.push([c, v.name, fmtLmGrams(v.grams), ...macroColsExcel(v.amounts, mp, 1, 7)].join("\t"));
              }
            }
            await openGeneratedTsvPublic(lmTsv.join("\r\n"), "lm.txt", false);
          }

          const GRP_LETTERS = ["B", "C", "D", "E", "F", "G", "H", "J", "K", "L", "M", "N", "P", "Q", "R", "S", "T", "U", "V", "W", "Z"];
          const subCodes = GRP_LETTERS.flatMap((ch) => Array.from({ length: 10 }, (_, d) => `${ch}${d}`));
          const groupTsv = [
            "Distribution of the foods to the following food groups:",
            ["Pläne", ...subCodes, ""].join("\t"),
          ];
          for (const rec of sortedRes) {
            const recDays = Math.max(1, rec.days || 1);
            const sums = new Map();
            for (const it of (rec.itemsUnrolled || rec.itemsRaw || [])) {
              const sc = String(it.code || "").slice(0, 2).toUpperCase();
              if (sc.length === 2) sums.set(sc, (sums.get(sc) || 0) + (Number(it.grams) || 0));
            }
            groupTsv.push([rec.fileName, ...subCodes.map((sc) => String(roundHalfAway((sums.get(sc) || 0) / recDays)).padStart(4, " ")), ""].join("\t"));
          }
          await openGeneratedTsvPublic(groupTsv.join("\r\n"), "group.txt", false);
          return;
        }

        // Native TManalys Text RTF Mode (3 columns: Food, Amount, energy; alphabetical file order)
        const eUnit = escRtf(firstRows[0]?.unit || "kcal");
        const eName = escRtf(firstRows[0]?.name || "energy");
        const rtf = [
          `${RTF_A4_PREAMBLE}\\f0\\fs24${RTF_RULE_EQ69}\\par \\b\\fs30\\qc Total analysis of several food records\\fs24\\b0\\par\\ql \\ql ${RTF_RULE_EQ69}\\par `,
        ];
        if (incTextRec) {
          rtf.push(`\\tqc\\tx5670\\tqc\\tx7938 Food\\tab Amount\\tab ${eName} \\par\\pard ${RTF_RULE_US78}\\par \\tqdec\\tx5670\\tqdec\\tx7938 \\par`);
          for (const rec of sortedRes) {
            rtf.push(`\\b ${escRtf(rec.fileName)}\\b0\\par\\par `);
            let lastMeal = "";
            for (const it of rec.itemsRaw || []) {
              if (it.meal && it.meal !== lastMeal) {
                if (lastMeal !== "") rtf.push("\\par ");
                lastMeal = it.meal;
                rtf.push(`${escRtf(lastMeal)}\\par \\par `);
              }
              const amt = Math.abs(it.grams - Math.round(it.grams)) < 1e-4 ? String(Math.round(it.grams)) : formatNative(it.grams, 1);
              if (it.missing) {
                rtf.push(`${escRtf(it.name)}\\tab  ${amt} g\\tab - \\par `);
              } else {
                const eStr = formatNative(it.amounts?.[0] || 0, 1).replace(".", ",").padStart(7, " ");
                rtf.push(`${escRtf(it.name)}\\tab  ${amt} g\\tab ${eStr} ${eUnit} \\par `);
              }
            }
            rtf.push("\\par ");
          }
          rtf.push("\\pard\\par ");
        } else {
          rtf.push(`Number of food records: ${sortedRes.length} (${escRtf(sortedRes.map((r) => r.fileName).join(", "))})\\par\\par `);
        }
        const missingWarnings = sortedRes.flatMap((rec) => (rec.missingFoods || []).map((mf) => `${escRtf(mf)} missing in ${escRtf(rec.fileName)}`));
        if (missingWarnings.length) {
          for (const w of missingWarnings) rtf.push(`${w}\\par `);
          rtf.push("\\pard\\par ");
        }
        rtf.push(buildNutrientResultRtf({ rows: avgRows, macroPct: avgMacro }, state.use123058, { comma: true }));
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
    helpTopic: 5,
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
    helpTopic: 11,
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
          const tsv = [excelTitle, "", `Food records:${fileNames}, `, ""];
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
          `Food records:${escRtf(fileNames)}\\par\\par `,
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
    clearHistory();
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
  clearHistory();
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
    helpTopic: 12,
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
          clearHistory();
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

// B14. TLebensmittel — Modify food database (1:1 Native Virtual Grid + lm_info.dat + bilder/*.jpg + rezepte.dat check/prune)
export async function openModifyFoodDbModal(onDbChanged) {
  if (!state.loaded) return;
  const foods = await invoke("get_all_foods_cmd");
  const nutCols = [];
  for (let ni = 0; ni < state.meta.length; ni++) {
    const m = state.meta[ni];
    if (ni === 0 || (m?.short_name || "").trim()) {
      nutCols.push(ni);
    }
  }
  const W_CODE = 78;
  const W_FOOD = 220;
  const H1 = 24;
  const H2 = 24;
  const HDR_H = H1 + H2; // 48
  const ROW_H = 25;
  const cols = [
    { kind: "code", label: "Code", unit: "", width: W_CODE, align: "left" },
    { kind: "name", label: "Food", unit: "", width: W_FOOD, align: "left" },
    { kind: "syn", label: "Synonyms", unit: "", width: 190, align: "left" },
    ...nutCols.map((ni) => {
      const m = state.meta[ni];
      return {
        kind: "nut",
        ni,
        label: ni === 0 ? "kJ" : (m?.short_name || `N${ni}`),
        unit: ni === 0 ? "" : (m?.unit || ""),
        dec: m?.decimals ?? (ni === 0 ? 0 : 1),
        width: 78,
        align: "right",
      };
    }),
    { kind: "waste", label: "Kitchen waste", unit: "%", dec: 1, width: 92, align: "right" },
    { kind: "portion", label: "Portion", unit: "g", dec: 0, width: 74, align: "right" },
  ];
  cols[0].width = W_CODE;
  cols[1].width = W_FOOD;
  const TOTAL_W = cols.reduce((s, c) => s + c.width, 0);
  const PIN_COUNT = 2;
  const COL_OVERSCAN = 3;
  const colLeft = new Array(cols.length + 1);
  colLeft[0] = 0;
  for (let ci = 0; ci < cols.length; ci++) colLeft[ci + 1] = colLeft[ci] + cols[ci].width;
  const PIN_W = colLeft[PIN_COUNT];
  const SENTINEL_EMPTY = -1.16955e-7;
  let selPos = 0;
  let selCol = 1;
  let verticalView = false;
  let fixedCol = false;
  let foodClip = null;
  let lastQuery = "";
  let hasSearched = false;
  let codeWarnPending = true;
  let memoDirty = false;
  let memoCode = foods[0]?.code || "";
  let memoName = foods[0]?.name || "";
  let memoLoadSeq = 0;
  let editingCell = null; // { row, col } in horizontal view
  let lastSpanKey = "";
  let lastColSpanKey = "";

  const formatCell = (f, c) => {
    if (!f) return "";
    if (c.kind === "code") return f.code || "";
    if (c.kind === "name") return f.name || "";
    if (c.kind === "syn") return f.synonyms || "";
    if (c.kind === "nut") {
      const v = f.nutrients?.[c.ni];
      return v == null || v < 0 ? "" : f32RoundHalfEven(v, c.dec);
    }
    if (c.kind === "waste") return f32RoundHalfEven(f.kitchen_waste ?? 0, 1);
    if (c.kind === "portion") return f32RoundHalfEven(f.default_portion_g ?? 0, 0);
    return "";
  };

  const applyCellValue = (f, c, rawStr) => {
    if (!f) return;
    if (c.kind === "code") {
      const next = String(rawStr ?? "").trim().slice(0, 7);
      if (memoCode === f.code) memoCode = next;
      f.code = next;
    } else if (c.kind === "name") {
      const next = String(rawStr ?? "").slice(0, 100);
      if (memoCode === f.code) memoName = next;
      f.name = next;
    } else if (c.kind === "syn") {
      f.synonyms = String(rawStr ?? "").slice(0, 100);
    } else if (c.kind === "nut") {
      const trimmed = String(rawStr ?? "").trim();
      if (!trimmed) {
        f.nutrients[c.ni] = SENTINEL_EMPTY;
      } else {
        const v = parseNativeFloat(trimmed);
        f.nutrients[c.ni] = Number.isNaN(v) ? SENTINEL_EMPTY : v;
      }
    } else if (c.kind === "waste") {
      const v = parseNativeFloat(String(rawStr ?? "").trim());
      f.kitchen_waste = Number.isNaN(v) ? 0 : Math.max(0, Math.min(100, v));
    } else if (c.kind === "portion") {
      const v = parseNativeFloat(String(rawStr ?? "").trim());
      f.default_portion_g = Number.isNaN(v) ? 0 : Math.max(0, v);
    }
  };

  const matchesNativeQuery = (f, query) => {
    const q = String(query ?? "");
    const hay = ` ${f.name || ""} ${f.synonyms || ""}`.toLowerCase();
    const sharpIdx = q.indexOf("#");
    if (sharpIdx > 0 && sharpIdx < q.length - 1) {
      const p1 = q.slice(0, sharpIdx).toLowerCase();
      const p2 = q.slice(sharpIdx + 1).toLowerCase();
      return hay.includes(p1) && hay.includes(p2);
    }
    return hay.includes(q.toLowerCase());
  };

  const nextUniqueZCode = () => {
    const used = new Set(foods.map((x) => (x.code || "").trim().toUpperCase()));
    let n = 1;
    while (n < 999999) {
      const candidate = `Z${String(n).padStart(6, "0")}`;
      if (!used.has(candidate)) return candidate;
      n++;
    }
    return "Z999999";
  };

  showModal({
    title: "Food",
    width: "960px",
    helpTopic: 15,
    bodyHtml: `
      <div class="empf-toolbar" style="align-items:flex-start;gap:10px">
        <div class="field" style="flex:1;min-width:220px">
          <label for="lf-memo">Additional Information</label>
          <textarea id="lf-memo" rows="3" style="resize:vertical;min-height:66px"></textarea>
        </div>
        <div style="display:grid;grid-template-columns:repeat(4,98px);gap:4px;flex-shrink:0">
          <button type="button" id="lf-view" tabindex="4">Change view</button>
          <button type="button" id="lf-add" tabindex="3">Add food</button>
          <button type="button" id="lf-del" tabindex="2">Delete food</button>
          <button type="button" id="lf-help" tabindex="8">Help</button>
          <button type="button" id="lf-srch" tabindex="7">Search</button>
          <button type="button" id="lf-copy" tabindex="5">Copy</button>
          <button type="button" id="lf-paste" tabindex="6">Paste</button>
          <button type="button" id="lf-cancel" tabindex="9">Cancel</button>
          <button type="button" id="lf-rep" class="hidden" tabindex="13">Repeat search</button>
          <button type="button" id="lf-pic" class="hidden" tabindex="15">Picture</button>
          <button type="button" id="lf-fix" tabindex="12">Fix column</button>
          <button type="button" id="lf-ok" class="btn-primary" tabindex="10">OK</button>
        </div>
      </div>
      <div class="modal-scroll" id="lf-wrap" style="max-height:58vh;height:58vh;position:relative" tabindex="1"></div>`,
    onMount: (bd) => {
      const wrap = bd.querySelector("#lf-wrap");
      const memo = bd.querySelector("#lf-memo");
      const viewBtn = bd.querySelector("#lf-view");
      const addBtn = bd.querySelector("#lf-add");
      const delBtn = bd.querySelector("#lf-del");
      const srchBtn = bd.querySelector("#lf-srch");
      const copyBtn = bd.querySelector("#lf-copy");
      const pasteBtn = bd.querySelector("#lf-paste");
      const repBtn = bd.querySelector("#lf-rep");
      const picBtn = bd.querySelector("#lf-pic");
      const fixBtn = bd.querySelector("#lf-fix");

      let renderedRStart = -1;
      let renderedREnd = -1;
      let renderedCStart = PIN_COUNT;
      let renderedCEnd = PIN_COUNT;
      let scrollRafPending = false;

      let selPosBeforeSearch = null;
      let searchQuery = "";
      let visFoodIndices = foods.map((_, i) => i);
      const rebuildVisibleFoods = () => {
        const q = searchQuery.toLowerCase();
        if (!q) {
          visFoodIndices = foods.map((_, i) => i);
        } else {
          visFoodIndices = [];
          for (let i = 0; i < foods.length; i++) {
            const f = foods[i];
            if (
              (f.code || "").toLowerCase().includes(q) ||
              (f.name || "").toLowerCase().includes(q) ||
              (f.synonyms || "").toLowerCase().includes(q)
            ) {
              visFoodIndices.push(i);
            }
          }
        }
      };

      const cloneFood = (f) => ({
        ...f,
        nutrients: [...(f.nutrients || [])],
        portions: (f.portions || []).map((p) => ({ ...p })),
      });
      const applyFoodOp = (op, isUndo) => {
        editingCell = null;
        const prevSel = selPos;
        if (op.type === "row") {
          if (foods[op.idx]) foods[op.idx] = cloneFood(isUndo ? op.before : op.after);
          selPos = op.idx;
          if (op.col != null) selCol = op.col;
        } else if (op.type === "insert") {
          if (isUndo) foods.splice(op.idx, 1);
          else foods.splice(op.idx, 0, cloneFood(op.item));
          selPos = Math.max(0, Math.min(op.idx, foods.length - 1));
        } else if (op.type === "delete") {
          if (isUndo) {
            foods.splice(op.idx, 0, cloneFood(op.item));
            selPos = op.idx;
          } else {
            foods.splice(op.idx, 1);
            selPos = Math.max(0, Math.min(op.idx, foods.length - 1));
          }
        }
        if (selPos !== prevSel || op.type !== "row") {
          memoDirty = false;
          loadMemoForRow(selPos);
        }
        rebuildVisibleFoods();
        ensureRowVisible(selPos);
        render(true);
      };
      const undoScope = attachModalUndoScope(bd, {
        applyUndo: (op) => applyFoodOp(op, true),
        applyRedo: (op) => applyFoodOp(op, false),
      });
      const searchBar = attachModalSearchBar(bd, {
        placeholder: "Cari kode, nama makanan, atau sinonim...",
        onSearch: (q) => {
          searchQuery = q;
          if (!verticalView) {
            commitInlineInput();
            rebuildVisibleFoods();
            wrap.scrollTop = 0;
            renderHorizontal(true);
          } else {
            renderVertical();
          }
        },
      });

      const colSizeStyle = (ci) => {
        if (ci === 0) return `width:${W_CODE}px;min-width:${W_CODE}px;max-width:${W_CODE}px;`;
        if (ci === 1) return `width:${W_FOOD}px;min-width:${W_FOOD}px;max-width:${W_FOOD}px;`;
        return "";
      };
      const stickyStyle = (ci) => {
        const base = colSizeStyle(ci);
        if (!fixedCol) return base;
        if (ci === 0) return `${base}left:0px;`;
        if (ci === 1) return `${base}left:${W_CODE}px;`;
        return base;
      };
      const stickyCls = (ci) => {
        if (!fixedCol) return "";
        if (ci === 0) return "lf-sticky";
        if (ci === 1) return "lf-sticky lf-sticky-edge";
        return "";
      };

      const calcColWindow = (scrollLeft, viewW) => {
        const effViewW = viewW > 80 ? viewW : 880;
        const leftEdge = Math.max(PIN_W, scrollLeft + (fixedCol ? PIN_W : 0));
        const rightEdge = scrollLeft + effViewW;
        let firstVis = cols.length;
        for (let ci = PIN_COUNT; ci < cols.length; ci++) {
          if (colLeft[ci + 1] > leftEdge) {
            firstVis = ci;
            break;
          }
        }
        const cStart = Math.max(PIN_COUNT, firstVis - COL_OVERSCAN);
        let lastVis = cStart;
        for (let ci = cStart; ci < cols.length; ci++) {
          lastVis = ci + 1;
          if (colLeft[ci + 1] >= rightEdge) break;
        }
        const cEnd = Math.min(cols.length, lastVis + COL_OVERSCAN);
        return [cStart, cEnd];
      };

      const isColInWindow = (ci) => ci < PIN_COUNT || (ci >= renderedCStart && ci < renderedCEnd);

      const buildColGroupHtml = (cStart, cEnd, leftPadW, rightPadW) => {
        const colTags = [];
        for (let ci = 0; ci < PIN_COUNT; ci++) colTags.push(`<col style="width:${cols[ci].width}px"/>`);
        if (leftPadW > 0) colTags.push(`<col style="width:${leftPadW}px"/>`);
        for (let ci = cStart; ci < cEnd; ci++) colTags.push(`<col style="width:${cols[ci].width}px"/>`);
        if (rightPadW > 0) colTags.push(`<col style="width:${rightPadW}px"/>`);
        return `<colgroup>${colTags.join("")}</colgroup>`;
      };

      const updateToolbarVisibility = () => {
        const cur = foods[selPos];
        addBtn.classList.toggle("hidden", verticalView);
        delBtn.classList.toggle("hidden", verticalView);
        srchBtn.classList.toggle("hidden", verticalView);
        copyBtn.classList.toggle("hidden", verticalView);
        pasteBtn.classList.toggle("hidden", verticalView);
        fixBtn.classList.toggle("hidden", verticalView);
        repBtn.classList.toggle("hidden", verticalView || !hasSearched);
        picBtn.classList.toggle("hidden", !cur?.has_picture);
      };

      const maybeWarnCodeCol = () => {
        if (codeWarnPending) {
          codeWarnPending = false;
          openMessageModal({
            title: "Information",
            message: "If you change the food code all connections are lost for this food to existing food records and recipes!",
          });
        }
      };

      const flushMemo = async () => {
        if (!memoDirty || !memoCode.trim()) return;
        const codeToSave = memoCode;
        const nameToSave = memoName;
        const textToSave = memo.value;
        memoDirty = false;
        try {
          await invoke("write_lm_info_cmd", { code: codeToSave, name: nameToSave, text: textToSave });
        } catch (err) {
          openMessageModal({ title: "Additional Information", message: String(err) });
        }
      };

      const loadMemoForRow = async (pos) => {
        const f = foods[pos];
        memoCode = f?.code || "";
        memoName = f?.name || "";
        memoDirty = false;
        if (!f?.code?.trim()) {
          memo.value = "";
          return;
        }
        const seq = ++memoLoadSeq;
        try {
          const txt = await invoke("read_lm_info_cmd", { code: f.code });
          if (seq === memoLoadSeq && foods[selPos]?.code === f.code) {
            memo.value = txt || "";
          }
        } catch {
          if (seq === memoLoadSeq) memo.value = "";
        }
      };

      const switchActiveRow = async (newPos, warnCode = false) => {
        if (newPos < 0 || newPos >= foods.length) return;
        const changed = newPos !== selPos;
        if (changed) {
          await flushMemo();
          selPos = newPos;
          await loadMemoForRow(selPos);
        }
        updateToolbarVisibility();
        if (warnCode) maybeWarnCodeCol();
      };

      const commitInlineInput = () => {
        const inp = wrap.querySelector("#lf-cell-inp");
        if (!inp || !editingCell) return;
        inp.onblur = null;
        const r = editingCell.row;
        const ci = editingCell.col;
        const f = foods[r];
        const c = cols[ci];
        if (f && c) {
          const before = cloneFood(f);
          applyCellValue(f, c, inp.value);
          if (JSON.stringify(before) !== JSON.stringify(f)) {
            undoScope.pushOp({ type: "row", idx: r, col: ci, before, after: cloneFood(f) });
            rebuildVisibleFoods();
            searchBar.setCount(visFoodIndices.length, foods.length);
          }
        }
        editingCell = null;
      };

      const ensureRowVisible = (pos) => {
        if (verticalView) return;
        const vi = visFoodIndices.indexOf(pos);
        if (vi < 0) return;
        const top = vi * ROW_H;
        const viewH = Math.max(ROW_H * 4, (wrap.clientHeight || 420) - HDR_H);
        if (top < wrap.scrollTop) {
          wrap.scrollTop = top;
        } else if (top + ROW_H > wrap.scrollTop + viewH) {
          wrap.scrollTop = top + ROW_H - viewH;
        }
      };

      const ensureColVisible = (ci) => {
        if (verticalView) return;
        const left = colLeft[ci] ?? 0;
        const w = cols[ci]?.width || 80;
        const stickyW = fixedCol ? PIN_W : 0;
        if (ci >= PIN_COUNT || !fixedCol) {
          if (left < wrap.scrollLeft + stickyW) wrap.scrollLeft = Math.max(0, left - stickyW);
          else if (left + w > wrap.scrollLeft + wrap.clientWidth) wrap.scrollLeft = left + w - wrap.clientWidth + 12;
        }
      };

      const renderCellHtml = (f, i, c, ci, draftOverride = null) => {
        const isEdit = editingCell && editingCell.row === i && editingCell.col === ci;
        const val = isEdit && draftOverride != null ? draftOverride : formatCell(f, c);
        const cls = [c.align === "right" ? "num" : "", stickyCls(ci), isEdit ? "lf-editing" : ""].filter(Boolean).join(" ");
        const st = stickyStyle(ci);
        const clsAttr = cls ? ` class="${cls}"` : "";
        const stAttr = st ? ` style="${st}"` : "";
        if (isEdit) {
          const maxAttr = c.kind === "code" ? ' maxlength="7"' : (c.kind === "name" || c.kind === "syn") ? ' maxlength="100"' : "";
          return `<td data-r="${i}" data-c="${ci}"${clsAttr}${stAttr}><input id="lf-cell-inp" type="text"${maxAttr} value="${esc(val)}" style="text-align:${c.align}" /></td>`;
        }
        return `<td data-r="${i}" data-c="${ci}"${clsAttr}${stAttr}>${esc(val)}</td>`;
      };

      const renderRowHtml = (i, cStart = renderedCStart, cEnd = renderedCEnd, leftPadW = 0, rightPadW = 0, draftOverride = null) => {
        const f = foods[i];
        const isRowSel = i === selPos;
        const tds = [];
        for (let ci = 0; ci < PIN_COUNT; ci++) tds.push(renderCellHtml(f, i, cols[ci], ci, draftOverride));
        if (leftPadW > 0) tds.push(`<td class="lf-hspacer"></td>`);
        for (let ci = cStart; ci < cEnd; ci++) tds.push(renderCellHtml(f, i, cols[ci], ci, draftOverride));
        if (rightPadW > 0) tds.push(`<td class="lf-hspacer"></td>`);
        return `<tr data-r="${i}"${isRowSel ? ' class="selected"' : ""}>${tds.join("")}</tr>`;
      };

      const updateSpanKey = () => {
        lastSpanKey = `${renderedRStart}:${renderedREnd}:${lastColSpanKey}:${selPos}:${editingCell ? `${editingCell.row},${editingCell.col}` : ""}:${visFoodIndices.length}:${searchQuery}`;
      };

      const restoreEditingTdInPlace = (tb) => {
        const oldInp = tb?.querySelector("#lf-cell-inp");
        const oldTd = oldInp?.closest("td[data-r][data-c]");
        if (!oldTd) return;
        oldInp.onblur = null;
        const pr = Number(oldTd.dataset.r);
        const pc = Number(oldTd.dataset.c);
        oldTd.classList.remove("lf-editing");
        oldTd.textContent = formatCell(foods[pr], cols[pc]);
      };

      const attachCellInputHandlers = (inp, myCell, selectText = true, selRange = null) => {
        inp.focus({ preventScroll: true });
        if (selectText) inp.select();
        else if (selRange && Number.isFinite(selRange[0])) {
          try { inp.setSelectionRange(selRange[0], selRange[1]); } catch {}
        }
        inp.onblur = () => {
          if (!editingCell || editingCell !== myCell) return;
          const tb = wrap.querySelector("#lf-tb");
          const td = inp.closest("td[data-r][data-c]");
          const r = myCell.row;
          const c = myCell.col;
          commitInlineInput();
          if (td && tb) {
            td.classList.remove("lf-editing");
            td.textContent = formatCell(foods[r], cols[c]);
            updateSpanKey();
          } else {
            renderHorizontal(false);
          }
        };
        inp.onkeydown = async (ev) => {
          if (ev.key === "Enter") {
            ev.preventDefault();
            const r = editingCell.row;
            const c = editingCell.col;
            commitInlineInput();
            let nextR = r;
            let nextC = c + 1;
            if (nextC >= cols.length) {
              nextC = 1;
              const curVi = visFoodIndices.indexOf(r);
              if (visFoodIndices.length) {
                nextR = curVi >= 0 && curVi + 1 < visFoodIndices.length ? visFoodIndices[curVi + 1] : visFoodIndices[0];
              } else {
                nextR = r + 1 < foods.length ? r + 1 : 0;
              }
            }
            await switchActiveRow(nextR, nextC === 0);
            selCol = nextC;
            editingCell = { row: selPos, col: selCol };
            ensureRowVisible(selPos);
            ensureColVisible(selCol);
            if (!activateCellInPlace(selPos, selCol)) renderHorizontal(false);
          } else if (ev.key === "Escape") {
            ev.preventDefault();
            const tb = wrap.querySelector("#lf-tb");
            const td = inp.closest("td[data-r][data-c]");
            const r = editingCell.row;
            const c = editingCell.col;
            editingCell = null;
            if (td && tb) {
              inp.onblur = null;
              td.classList.remove("lf-editing");
              td.textContent = formatCell(foods[r], cols[c]);
              updateSpanKey();
            } else {
              renderHorizontal(false);
            }
          } else if (ev.key === "ArrowUp" || ev.key === "ArrowDown") {
            ev.preventDefault();
            const delta = ev.key === "ArrowUp" ? -1 : 1;
            let targetR = editingCell.row;
            if (visFoodIndices.length) {
              const curVi = visFoodIndices.indexOf(editingCell.row);
              const nextVi = curVi < 0 ? 0 : Math.max(0, Math.min(visFoodIndices.length - 1, curVi + delta));
              targetR = visFoodIndices[nextVi];
            }
            const keepC = editingCell.col;
            commitInlineInput();
            await switchActiveRow(targetR, keepC === 0);
            selCol = keepC;
            editingCell = { row: selPos, col: selCol };
            ensureRowVisible(selPos);
            if (!activateCellInPlace(selPos, selCol)) renderHorizontal(false);
          }
        };
      };

      const activateCellInPlace = (r, c) => {
        const tb = wrap.querySelector("#lf-tb");
        if (!tb || verticalView) return false;
        restoreEditingTdInPlace(tb);
        const vi = visFoodIndices.indexOf(r);
        const viewH = wrap.clientHeight || 420;
        const needStart = Math.max(0, Math.floor(wrap.scrollTop / ROW_H) - 4);
        const needEnd = Math.min(visFoodIndices.length, needStart + Math.ceil(viewH / ROW_H) + 10);
        const [needCStart, needCEnd] = calcColWindow(wrap.scrollLeft, wrap.clientWidth);
        if (
          vi < renderedRStart || vi >= renderedREnd ||
          !isColInWindow(c) ||
          needStart !== renderedRStart || needEnd !== renderedREnd ||
          needCStart !== renderedCStart || needCEnd !== renderedCEnd
        ) {
          return false;
        }
        const tr = tb.querySelector(`tr[data-r="${r}"]`);
        const td = tr?.querySelector(`td[data-c="${c}"]`);
        if (!tr || !td) return false;
        const prevSel = tb.querySelector("tr.selected");
        if (prevSel && prevSel !== tr) prevSel.classList.remove("selected");
        tr.classList.add("selected");

        const colDef = cols[c];
        const val = formatCell(foods[r], colDef);
        const maxAttr = colDef.kind === "code" ? ' maxlength="7"' : (colDef.kind === "name" || colDef.kind === "syn") ? ' maxlength="100"' : "";
        td.classList.add("lf-editing");
        td.innerHTML = `<input id="lf-cell-inp" type="text"${maxAttr} value="${esc(val)}" style="text-align:${colDef.align}" />`;
        const inp = td.querySelector("#lf-cell-inp");
        if (!inp) return false;
        updateSpanKey();
        attachCellInputHandlers(inp, editingCell, true);
        return true;
      };

      const renderHorizontal = (force = false) => {
        const prevScrollTop = wrap.scrollTop;
        const prevScrollLeft = wrap.scrollLeft;
        const totalVis = visFoodIndices.length;
        const viewH = wrap.clientHeight || 420;
        const start = Math.max(0, Math.floor(prevScrollTop / ROW_H) - 4);
        const visCount = Math.ceil(viewH / ROW_H) + 10;
        const end = Math.min(totalVis, start + visCount);
        const [cStart, cEnd] = calcColWindow(prevScrollLeft, wrap.clientWidth);
        const leftPadW = colLeft[cStart] - PIN_W;
        const rightPadW = Math.max(0, TOTAL_W - colLeft[cEnd]);
        const renderedColCount = PIN_COUNT + (leftPadW > 0 ? 1 : 0) + (cEnd - cStart) + (rightPadW > 0 ? 1 : 0);

        let tbl = wrap.querySelector("#lf-htbl");
        const colSpanKey = `${cStart}:${cEnd}:${fixedCol}`;
        const editVi0 = editingCell ? visFoodIndices.indexOf(editingCell.row) : -1;
        if (
          tbl && !force && editingCell &&
          (editVi0 < start || editVi0 >= end ||
            (editingCell.col >= PIN_COUNT && (editingCell.col < cStart || editingCell.col >= cEnd)))
        ) {
          commitInlineInput();
        }

        const spanKey = `${start}:${end}:${colSpanKey}:${selPos}:${editingCell ? `${editingCell.row},${editingCell.col}` : ""}:${totalVis}:${searchQuery}`;
        searchBar.setCount(totalVis, foods.length);
        if (!force && spanKey === lastSpanKey && tbl) return;

        const prevColSpanKey = lastColSpanKey;
        const oldInp = tbl?.querySelector("#lf-cell-inp");
        const hadLiveInp = Boolean(oldInp && editingCell);
        const liveDraft = hadLiveInp ? oldInp.value : null;
        const liveSel = hadLiveInp ? [oldInp.selectionStart, oldInp.selectionEnd] : null;
        const oldTr = oldInp ? oldInp.closest("tr[data-r]") : null;

        renderedRStart = start;
        renderedREnd = end;
        renderedCStart = cStart;
        renderedCEnd = cEnd;
        lastColSpanKey = colSpanKey;
        lastSpanKey = spanKey;

        const buildTheadRowsHtml = () => {
          const thClass = (c, ci) => {
            const cls = [c.align === "right" ? "num" : "", stickyCls(ci)].filter(Boolean).join(" ");
            return cls ? ` class="${cls}"` : "";
          };
          const thStyle = (ci) => {
            const st = stickyStyle(ci);
            return st ? ` style="${st}"` : "";
          };
          const mapRow = (field) => {
            const ths = [];
            for (let ci = 0; ci < PIN_COUNT; ci++) ths.push(`<th${thClass(cols[ci], ci)}${thStyle(ci)}>${esc(cols[ci][field])}</th>`);
            if (leftPadW > 0) ths.push(`<th class="lf-hspacer"></th>`);
            for (let ci = cStart; ci < cEnd; ci++) ths.push(`<th${thClass(cols[ci], ci)}${thStyle(ci)}>${esc(cols[ci][field])}</th>`);
            if (rightPadW > 0) ths.push(`<th class="lf-hspacer"></th>`);
            return `<tr>${ths.join("")}</tr>`;
          };
          return `${mapRow("label")}${mapRow("unit")}`;
        };

        if (!tbl) {
          wrap.innerHTML = `<table class="lf-table" id="lf-htbl" style="table-layout:fixed;width:${TOTAL_W}px">${buildColGroupHtml(cStart, cEnd, leftPadW, rightPadW)}<thead>${buildTheadRowsHtml()}</thead><tbody id="lf-tb"></tbody></table>`;
          tbl = wrap.querySelector("#lf-htbl");
        } else if (force || colSpanKey !== prevColSpanKey) {
          const oldCg = tbl.querySelector("colgroup");
          if (oldCg) oldCg.outerHTML = buildColGroupHtml(cStart, cEnd, leftPadW, rightPadW);
          const theadEl = tbl.querySelector("thead");
          if (theadEl) theadEl.innerHTML = buildTheadRowsHtml();
        }

        const tb = tbl.querySelector("#lf-tb");
        const topH = start * ROW_H;
        const botH = Math.max(0, (totalVis - end) * ROW_H);
        const topSpacer = topH > 0 ? `<tr class="lf-spacer"><td colspan="${renderedColCount}" style="height:${topH}px"></td></tr>` : "";
        const botSpacer = botH > 0 ? `<tr class="lf-spacer"><td colspan="${renderedColCount}" style="height:${botH}px"></td></tr>` : "";

        const editVi = editingCell ? visFoodIndices.indexOf(editingCell.row) : -1;
        const keepEditRow = !force && colSpanKey === prevColSpanKey && editingCell && oldInp && oldTr && oldTr.parentElement === tb
          && Number(oldTr.dataset.r) === editingCell.row
          && editVi >= start && editVi < end;

        if (keepEditRow) {
          while (oldTr.previousSibling) oldTr.previousSibling.remove();
          while (oldTr.nextSibling) oldTr.nextSibling.remove();
          const beforeParts = [];
          if (topSpacer) beforeParts.push(topSpacer);
          for (let vi = start; vi < editVi; vi++) beforeParts.push(renderRowHtml(visFoodIndices[vi], cStart, cEnd, leftPadW, rightPadW));
          if (beforeParts.length) oldTr.insertAdjacentHTML("beforebegin", beforeParts.join(""));
          const afterParts = [];
          for (let vi = editVi + 1; vi < end; vi++) afterParts.push(renderRowHtml(visFoodIndices[vi], cStart, cEnd, leftPadW, rightPadW));
          if (botSpacer) afterParts.push(botSpacer);
          if (afterParts.length) oldTr.insertAdjacentHTML("afterend", afterParts.join(""));
          if (wrap.scrollTop !== prevScrollTop) wrap.scrollTop = prevScrollTop;
          if (wrap.scrollLeft !== prevScrollLeft) wrap.scrollLeft = prevScrollLeft;
          return;
        }

        if (oldInp) oldInp.onblur = null;
        const parts = [];
        if (totalVis === 0) {
          parts.push(`<tr class="modal-search-empty-row"><td colspan="${renderedColCount}">Tidak ada data yang cocok</td></tr>`);
        } else {
          if (topSpacer) parts.push(topSpacer);
          for (let vi = start; vi < end; vi++) parts.push(renderRowHtml(visFoodIndices[vi], cStart, cEnd, leftPadW, rightPadW, liveDraft));
          if (botSpacer) parts.push(botSpacer);
        }
        tb.innerHTML = parts.join("");

        if (wrap.scrollTop !== prevScrollTop) wrap.scrollTop = prevScrollTop;
        if (wrap.scrollLeft !== prevScrollLeft) wrap.scrollLeft = prevScrollLeft;

        const inp = tb.querySelector("#lf-cell-inp");
        if (inp && editingCell) {
          attachCellInputHandlers(inp, editingCell, !hadLiveInp, liveSel);
        }
      };

      const renderVertical = () => {
        const cur = foods[selPos];
        if (!cur) {
          wrap.innerHTML = `<div style="padding:12px;color:var(--muted)">No food records loaded.</div>`;
          searchBar.setCount(0, 0);
          return;
        }
        const q = searchQuery.toLowerCase();
        const totalItems = cols.length + (cur.portions || []).length;
        let matched = 0;
        const vRows = cols.map((c, ci) => {
          if (q && !(c.label || "").toLowerCase().includes(q) && !(c.unit || "").toLowerCase().includes(q)) return "";
          matched++;
          const val = formatCell(cur, c);
          const isText = c.kind === "code" || c.kind === "name" || c.kind === "syn";
          const maxAttr = c.kind === "code" ? ' maxlength="7"' : (c.kind === "name" || c.kind === "syn") ? ' maxlength="100"' : "";
          return `<tr data-ci="${ci}"><td>${esc(c.label)}</td><td>${esc(c.unit)}</td><td class="${c.align === "right" ? "num" : ""}"><input class="lf-vc" data-ci="${ci}" type="text"${maxAttr} value="${esc(val)}" style="width:${isText ? "260px" : "95px"};text-align:${c.align}"/></td></tr>`;
        }).join("");
        const pRows = (cur.portions || []).map((p, pi) => {
          const pLbl = p.label || `Portion ${pi + 1}`;
          if (q && !pLbl.toLowerCase().includes(q)) return "";
          matched++;
          return `<tr data-vc="p" data-pi="${pi}"><td>${esc(pLbl)}</td><td>g</td><td class="num"><input class="lf-vp" data-pi="${pi}" type="number" step="1" value="${esc(f32RoundHalfEven(p.grams || 0, 0))}" style="width:95px;text-align:right"/></td></tr>`;
        }).join("");
        const bodyHtml = matched === 0 && q
          ? `<tr class="modal-search-empty-row"><td colspan="3">Tidak ada data yang cocok</td></tr>`
          : `${vRows}${pRows}`;
        searchBar.setCount(matched, totalItems);
        wrap.innerHTML = `<table class="modal-table compact-table" id="lf-vtbl"><thead><tr><th style="width:240px">Property / Nutrient</th><th style="width:70px">Unit</th><th>Value</th></tr></thead><tbody>${bodyHtml}</tbody></table>`;
        wrap.querySelectorAll(".lf-vc").forEach((inp) => {
          const ci = Number(inp.dataset.ci);
          const colDef = cols[ci];
          inp.onfocus = () => {
            if (colDef?.kind === "code") maybeWarnCodeCol();
          };
          inp.onchange = () => {
            const before = cloneFood(cur);
            applyCellValue(cur, colDef, inp.value);
            if (colDef.kind !== "code" && colDef.kind !== "name" && colDef.kind !== "syn") {
              inp.value = formatCell(cur, colDef);
            }
            if (JSON.stringify(before) !== JSON.stringify(cur)) {
              undoScope.pushOp({ type: "row", idx: selPos, col: ci, before, after: cloneFood(cur) });
            }
            if (colDef.kind === "code" || colDef.kind === "name") loadMemoForRow(selPos);
          };
        });
        wrap.querySelectorAll(".lf-vp").forEach((inp) => {
          inp.onchange = () => {
            const pi = Number(inp.dataset.pi);
            const v = parseNativeFloat(inp.value);
            if (cur.portions[pi]) {
              const before = cloneFood(cur);
              cur.portions[pi].grams = Number.isNaN(v) ? 0 : Math.max(0, v);
              if (JSON.stringify(before) !== JSON.stringify(cur)) {
                undoScope.pushOp({ type: "row", idx: selPos, col: null, before, after: cloneFood(cur) });
              }
            }
          };
        });
      };

      const render = (force = false) => {
        updateToolbarVisibility();
        if (verticalView) renderVertical();
        else renderHorizontal(force);
      };

      wrap.addEventListener("scroll", () => {
        if (verticalView || scrollRafPending) return;
        scrollRafPending = true;
        requestAnimationFrame(() => {
          scrollRafPending = false;
          if (!verticalView) renderHorizontal(false);
        });
      }, { passive: true });

      wrap.addEventListener("mousedown", async (ev) => {
        if (verticalView) return;
        const td = ev.target.closest("td[data-r][data-c]");
        if (!td || ev.target.id === "lf-cell-inp") return;
        ev.preventDefault();
        const r = Number(td.dataset.r);
        const c = Number(td.dataset.c);
        if (editingCell && editingCell.row === r && editingCell.col === c) return;
        commitInlineInput();
        restoreEditingTdInPlace(wrap.querySelector("#lf-tb"));
        await switchActiveRow(r, c === 0);
        selCol = c;
        editingCell = { row: r, col: c };
        if (!activateCellInPlace(r, c)) renderHorizontal(false);
      });

      memo.oninput = () => {
        memoDirty = true;
      };

      viewBtn.onclick = async () => {
        commitInlineInput();
        verticalView = !verticalView;
        lastSpanKey = "";
        lastColSpanKey = "";
        searchQuery = "";
        rebuildVisibleFoods();
        searchBar.setPlaceholder(verticalView ? "Cari properti atau zat gizi..." : "Cari kode, nama makanan, atau sinonim...");
        searchBar.setQuery("", false);
        wrap.scrollTop = 0;
        render(true);
        if (!verticalView) {
          ensureRowVisible(selPos);
          renderHorizontal(true);
        }
      };

      fixBtn.onclick = () => {
        commitInlineInput();
        fixedCol = !fixedCol;
        fixBtn.textContent = fixedCol ? "Unfix column" : "Fix column";
        render(true);
      };

      addBtn.onclick = async () => {
        commitInlineInput();
        await flushMemo();
        const code = nextUniqueZCode();
        const nf = {
          code,
          name: "",
          synonyms: "",
          nutrients: new Array(state.meta.length || 224).fill(SENTINEL_EMPTY),
          default_portion_g: 0,
          portions: [],
          kitchen_waste: 0,
          has_picture: false,
        };
        const insertAt = Math.max(0, Math.min(selPos, foods.length));
        foods.splice(insertAt, 0, nf);
        undoScope.pushOp({ type: "insert", idx: insertAt, item: cloneFood(nf) });
        selPos = insertAt;
        selCol = 1;
        editingCell = { row: selPos, col: 1 };
        if (searchQuery && !nf.code.toLowerCase().includes(searchQuery.toLowerCase())) {
          searchQuery = "";
          searchBar.setQuery("", false);
        }
        rebuildVisibleFoods();
        await loadMemoForRow(selPos);
        ensureRowVisible(selPos);
        render(true);
      };

      delBtn.onclick = () => {
        commitInlineInput();
        if (!visFoodIndices.length || !visFoodIndices.includes(selPos)) return;
        const f = foods[selPos];
        if (!f) return;
        const dispName = f.name || f.code;
        openMessageModal({
          title: "Confirm",
          message: `Should ${dispName} be deleted?`,
          buttons: [
            { label: "No" },
            {
              label: "Yes",
              primary: true,
              onClick: async () => {
                try {
                  const used = await invoke("is_food_used_in_recipes_cmd", { code: f.code });
                  if (used) {
                    openMessageModal({
                      title: "Information",
                      message: `${dispName} is part of a recipe and could therefore not deleted`,
                    });
                    return;
                  }
                } catch (err) {
                  openMessageModal({ title: "Delete food", message: String(err) });
                  return;
                }
                const delIdx = selPos;
                const removed = cloneFood(foods[delIdx]);
                foods.splice(delIdx, 1);
                undoScope.pushOp({ type: "delete", idx: delIdx, item: removed });
                rebuildVisibleFoods();
                if (visFoodIndices.length) {
                  selPos = visFoodIndices.find((idx) => idx >= delIdx) ?? visFoodIndices[visFoodIndices.length - 1];
                } else {
                  selPos = Math.max(0, Math.min(delIdx, foods.length - 1));
                }
                editingCell = null;
                memoDirty = false;
                await loadMemoForRow(selPos);
                ensureRowVisible(selPos);
                render(true);
              },
            },
          ],
        });
      };

      copyBtn.onclick = () => {
        commitInlineInput();
        if (!visFoodIndices.length || !visFoodIndices.includes(selPos)) return;
        if (foods[selPos]) foodClip = JSON.parse(JSON.stringify(foods[selPos]));
      };

      pasteBtn.onclick = () => {
        commitInlineInput();
        if (!visFoodIndices.length || !visFoodIndices.includes(selPos)) return;
        if (!foodClip || !foods[selPos]) return;
        openMessageModal({
          title: "Confirm",
          message: "Should the food in the current line be replaced with the food in the clipboard?",
          buttons: [
            { label: "No" },
            {
              label: "Yes",
              primary: true,
              onClick: () => {
                const target = foods[selPos];
                const before = cloneFood(target);
                target.name = foodClip.name || "";
                target.synonyms = foodClip.synonyms || "";
                target.nutrients = [...(foodClip.nutrients || [])];
                target.default_portion_g = foodClip.default_portion_g ?? 0;
                target.kitchen_waste = foodClip.kitchen_waste ?? 0;
                target.portions = JSON.parse(JSON.stringify(foodClip.portions || []));
                if (JSON.stringify(before) !== JSON.stringify(target)) {
                  undoScope.pushOp({ type: "row", idx: selPos, col: selCol, before, after: cloneFood(target) });
                  rebuildVisibleFoods();
                }
                render(true);
              },
            },
          ],
        });
      };

      const runSearch = async (q) => {
        commitInlineInput();
        const query = String(q ?? "");
        lastQuery = query;
        let hitIdx = -1;
        for (let i = selPos + 1; i < foods.length; i++) {
          if (matchesNativeQuery(foods[i], query)) {
            hitIdx = i;
            break;
          }
        }
        if (hitIdx >= 0) {
          hasSearched = true;
          editingCell = null;
          if (searchQuery) {
            searchQuery = "";
            searchBar.setQuery("", false);
            rebuildVisibleFoods();
          }
          await switchActiveRow(hitIdx, false);
          ensureRowVisible(selPos);
          render(true);
        } else {
          editingCell = null;
          await switchActiveRow(0, false);
          wrap.scrollTop = 0;
          render(true);
          openMessageModal({
            title: "Information",
            message: "No food found! Please try less letters, no capitals or different writing.",
          });
        }
      };

      srchBtn.onclick = () => openInputBoxModal({
        title: "Searching",
        prompt: "Please enter the food for searching",
        value: lastQuery,
        onOk: (val) => { runSearch(val); },
      });
      repBtn.onclick = () => runSearch(lastQuery);

      picBtn.onclick = async () => {
        const f = foods[selPos];
        if (f) await openFoodPictureModal(f.code, f.name);
      };

      bd.querySelector("#lf-help").onclick = () => openHelpModal("contents", 15);
      bd.querySelector("#lf-cancel").onclick = closeModal;
      bd.querySelector("#lf-ok").onclick = () => {
        commitInlineInput();
        openMessageModal({
          title: "Confirm",
          message: "Do you want to save modifications?",
          buttons: [
            { label: "No", onClick: closeModal },
            {
              label: "Yes",
              primary: true,
              onClick: async () => {
                try {
                  await flushMemo();
                  await invoke("save_modified_foods_cmd", { foods });
                  closeModal();
                  await onDbChanged?.();
                } catch (err) {
                  openMessageModal({ title: "Save Error", message: String(err) });
                }
              },
            },
          ],
        });
      };

      render(true);
      loadMemoForRow(selPos);
    },
  });
}

// B15 + B16. TFoodselform -> TGesamtBls — Include more foods from other databases (1:1 Native)
export async function openIncludeFoodsModal(onDbChanged) {
  if (!state.loaded) return;
  let ftas = [];
  try {
    ftas = await invoke("list_fta_files_cmd");
  } catch (err) {
    openMessageModal({ title: "Food database selection", message: String(err) });
    return;
  }
  let selIdx = ftas.length ? 0 : -1;
  const confirmSelection = async () => {
    const chosen = selIdx >= 0 && selIdx < ftas.length ? ftas[selIdx] : null;
    closeModal();
    if (chosen) {
      await openTransferFtaModal(chosen, onDbChanged);
    }
  };
  showModal({
    title: "Food database selection",
    width: "373px",
    helpTopic: 16,
    footerAlign: "center",
    bodyHtml: `
      <div style="text-align:center;font-size:12px;line-height:1.45;margin-bottom:8px">
        <div>Please select a database</div>
        <div>from which you want to import foods</div>
      </div>
      <div class="cn-list" id="fta-list" tabindex="0" style="min-height:130px;max-height:185px;outline:none"></div>`,
    buttons: [
      { label: "OK", primary: true, onClick: confirmSelection },
    ],
    onMount: (bd) => {
      const box = bd.querySelector("#fta-list");
      const okBtn = bd.querySelector(".modal-footer .btn-primary");
      const render = () => {
        box.innerHTML = "";
        ftas.forEach((f, idx) => {
          const d = document.createElement("div");
          d.className = "cn-item" + (idx === selIdx ? " selected" : "");
          d.innerHTML = `<span>${esc(f)}</span>`;
          d.onclick = () => { selIdx = idx; render(); box.focus(); };
          d.ondblclick = () => { selIdx = idx; confirmSelection(); };
          box.appendChild(d);
        });
        box.querySelector(".selected")?.scrollIntoView({ block: "nearest" });
      };
      box.onkeydown = (e) => {
        if (!ftas.length) {
          if (e.key === "Enter") { e.preventDefault(); confirmSelection(); }
          return;
        }
        if (e.key === "ArrowDown") {
          e.preventDefault();
          selIdx = Math.min(ftas.length - 1, Math.max(0, selIdx + 1));
          render();
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          selIdx = Math.max(0, selIdx - 1);
          render();
        } else if (e.key === "Home") {
          e.preventDefault();
          selIdx = 0;
          render();
        } else if (e.key === "End") {
          e.preventDefault();
          selIdx = ftas.length - 1;
          render();
        } else if (e.key === "Enter") {
          e.preventDefault();
          confirmSelection();
        }
      };
      render();
      if (ftas.length) box.focus();
      else okBtn?.focus();
    },
  });
}

async function openTransferFtaModal(fileName, onDbChanged) {
  let rawItems = [];
  try {
    rawItems = await invoke("load_fta_with_flags_cmd", { fileName });
  } catch (err) {
    openMessageModal({ title: "Include more foods", message: String(err) });
    return;
  }

  const items = rawItems.map((it, idx) => ({
    idx,
    food: it.food,
    useFlags: it.useFlags || "",
  }));

  const nutCols = [];
  for (let ni = 0; ni < state.meta.length; ni++) {
    const m = state.meta[ni];
    if (ni === 0 || (m?.short_name || "").trim()) {
      nutCols.push(ni);
    }
  }

  const W_CODE = 78;
  const W_FOOD = 260;
  const W_USE = 56;
  const W_NUT = 78;
  const HDR_H = 26;
  const ROW_H = 25;

  const cols = [
    { kind: "code", label: "Code", width: W_CODE, align: "left", left: 0 },
    { kind: "name", label: "Foods", width: W_FOOD, align: "left", left: W_CODE },
    { kind: "use", label: "Use", width: W_USE, align: "center", left: W_CODE + W_FOOD },
    ...nutCols.map((ni) => {
      const m = state.meta[ni];
      return {
        kind: "nut",
        ni,
        label: ni === 0 ? "kJ" : (m?.short_name || `N${ni}`),
        dec: m?.decimals ?? (ni === 0 ? 0 : 1),
        width: W_NUT,
        align: "right",
      };
    }),
  ];
  const TOTAL_W = cols.reduce((s, c) => s + c.width, 0);
  const PIN_COUNT = 3;
  const COL_OVERSCAN = 3;
  const colLeft = new Array(cols.length + 1);
  colLeft[0] = 0;
  for (let ci = 0; ci < cols.length; ci++) colLeft[ci + 1] = colLeft[ci] + cols[ci].width;
  const PIN_W = colLeft[PIN_COUNT];

  let inSearch = false;
  let lastQuery = "";
  let visIndices = items.map((_, i) => i);
  let selVisIdx = 0;
  let lastSpanKey = "";
  let lastColSpanKey = "";

  const formatGbCell = (it, c) => {
    if (c.kind === "code") return it.food.code || "";
    if (c.kind === "name") return it.food.name || "";
    if (c.kind === "use") return it.useFlags || "";
    const v = it.food.nutrients?.[c.ni];
    return v == null || v < 0 ? "" : f32RoundHalfEven(v, c.dec);
  };

  showModal({
    title: "Include more foods",
    width: "min(94vw, 980px)",
    helpTopic: 16,
    bodyHtml: `
      <div class="empf-toolbar" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <span style="font-size:12px">Please mark the foods for the transfer into the standard database</span>
        <div class="flex-row" style="gap:6px;flex-wrap:wrap">
          <button type="button" id="gb-srch">Searching</button>
          <button type="button" id="gb-mark">Mark</button>
          <button type="button" id="gb-all">All</button>
          <button type="button" id="gb-help">Help</button>
          <button type="button" id="gb-cancel">Cancel</button>
          <button type="button" id="gb-save" class="btn-primary">Save and Close</button>
        </div>
      </div>
      <div class="modal-scroll" id="gb-wrap" style="max-height:58vh;height:58vh;position:relative" tabindex="0"></div>`,
    onMount: (bd) => {
      const wrap = bd.querySelector("#gb-wrap");
      const srchBtn = bd.querySelector("#gb-srch");
      let renderedRStart = -1;
      let renderedREnd = -1;
      let renderedCStart = PIN_COUNT;
      let renderedCEnd = PIN_COUNT;
      let scrollRafPending = false;
      let baseVisIndices = items.map((_, i) => i);
      let searchQuery = "";

      const captureFlagsSnap = () => {
        const flags = items.map((it) => it.useFlags);
        return { flags, selVisIdx, sig: flags.join("|") };
      };
      const applyFlagsSnap = (snap) => {
        snap.flags.forEach((f, i) => {
          if (items[i]) items[i].useFlags = f;
        });
        selVisIdx = Math.max(0, Math.min(snap.selVisIdx ?? 0, Math.max(0, visIndices.length - 1)));
        renderGrid(true);
      };
      const undoScope = attachModalUndoScope(bd, {
        capture: captureFlagsSnap,
        apply: applyFlagsSnap,
      });
      const applySearchFilter = () => {
        const q = searchQuery.toLowerCase();
        if (!q) {
          visIndices = [...baseVisIndices];
        } else {
          visIndices = baseVisIndices.filter((idx) => {
            const f = items[idx]?.food;
            return (f?.code || "").toLowerCase().includes(q) || (f?.name || "").toLowerCase().includes(q);
          });
        }
        selVisIdx = 0;
        wrap.scrollTop = 0;
        renderGrid(true);
      };
      const searchBar = attachModalSearchBar(bd, {
        placeholder: "Cari kode atau nama makanan...",
        onSearch: (q) => {
          searchQuery = q;
          applySearchFilter();
        },
      });

      const stickyCls = (ci) => (ci < 2 ? "gb-sticky" : ci === 2 ? "gb-sticky gb-sticky-edge" : "");
      const stickyStyle = (ci) => {
        const c = cols[ci];
        if (ci <= 2) return `width:${c.width}px;min-width:${c.width}px;max-width:${c.width}px;left:${c.left}px;`;
        return "";
      };

      const calcColWindow = (scrollLeft, viewW) => {
        const effViewW = viewW > 80 ? viewW : 880;
        const leftEdge = Math.max(PIN_W, scrollLeft + PIN_W);
        const rightEdge = scrollLeft + effViewW;
        let firstVis = cols.length;
        for (let ci = PIN_COUNT; ci < cols.length; ci++) {
          if (colLeft[ci + 1] > leftEdge) {
            firstVis = ci;
            break;
          }
        }
        const cStart = Math.max(PIN_COUNT, firstVis - COL_OVERSCAN);
        let lastVis = cStart;
        for (let ci = cStart; ci < cols.length; ci++) {
          lastVis = ci + 1;
          if (colLeft[ci + 1] >= rightEdge) break;
        }
        const cEnd = Math.min(cols.length, lastVis + COL_OVERSCAN);
        return [cStart, cEnd];
      };

      const buildColGroupHtml = (cStart, cEnd, leftPadW, rightPadW) => {
        const colTags = [];
        for (let ci = 0; ci < PIN_COUNT; ci++) colTags.push(`<col style="width:${cols[ci].width}px"/>`);
        if (leftPadW > 0) colTags.push(`<col style="width:${leftPadW}px"/>`);
        for (let ci = cStart; ci < cEnd; ci++) colTags.push(`<col style="width:${cols[ci].width}px"/>`);
        if (rightPadW > 0) colTags.push(`<col style="width:${rightPadW}px"/>`);
        return `<colgroup>${colTags.join("")}</colgroup>`;
      };

      const ensureRowVisible = (visIdx) => {
        const top = visIdx * ROW_H;
        const viewH = Math.max(ROW_H, (wrap.clientHeight || 400) - HDR_H);
        if (top < wrap.scrollTop) {
          wrap.scrollTop = top;
        } else if (top + ROW_H > wrap.scrollTop + viewH) {
          wrap.scrollTop = top + ROW_H - viewH;
        }
      };

      const renderCellHtml = (it, visIdx, c, ci) => {
        const alignCls = c.align === "right" ? "num" : c.kind === "use" ? "gb-use" : "";
        const cls = [alignCls, stickyCls(ci)].filter(Boolean).join(" ");
        const st = stickyStyle(ci);
        const clsAttr = cls ? ` class="${cls}"` : "";
        const stAttr = st ? ` style="${st}"` : "";
        return `<td data-r="${visIdx}" data-c="${ci}"${clsAttr}${stAttr}>${esc(formatGbCell(it, c))}</td>`;
      };

      const renderRowHtml = (visIdx, cStart, cEnd, leftPadW, rightPadW) => {
        const it = items[visIndices[visIdx]];
        const hasN = it.useFlags.includes("n");
        const hasM = it.useFlags.includes("m");
        const rowCls = [
          visIdx === selVisIdx ? "selected" : "",
          hasN ? "gb-has-n" : "",
          hasM ? "gb-has-m" : "",
        ].filter(Boolean).join(" ");
        const tds = [];
        for (let ci = 0; ci < PIN_COUNT; ci++) tds.push(renderCellHtml(it, visIdx, cols[ci], ci));
        if (leftPadW > 0) tds.push(`<td class="gb-hspacer"></td>`);
        for (let ci = cStart; ci < cEnd; ci++) tds.push(renderCellHtml(it, visIdx, cols[ci], ci));
        if (rightPadW > 0) tds.push(`<td class="gb-hspacer"></td>`);
        return `<tr data-r="${visIdx}"${rowCls ? ` class="${rowCls}"` : ""}>${tds.join("")}</tr>`;
      };

      const renderGrid = (force = false) => {
        const prevScrollTop = wrap.scrollTop;
        const prevScrollLeft = wrap.scrollLeft;
        const total = visIndices.length;
        if (total === 0) selVisIdx = 0;
        else selVisIdx = Math.max(0, Math.min(total - 1, selVisIdx));

        const viewH = wrap.clientHeight || 420;
        const start = Math.max(0, Math.floor(prevScrollTop / ROW_H) - 4);
        const visCount = Math.ceil(viewH / ROW_H) + 10;
        const end = Math.min(total, start + visCount);
        const [cStart, cEnd] = calcColWindow(prevScrollLeft, wrap.clientWidth);
        const leftPadW = colLeft[cStart] - PIN_W;
        const rightPadW = Math.max(0, TOTAL_W - colLeft[cEnd]);
        const renderedColCount = PIN_COUNT + (leftPadW > 0 ? 1 : 0) + (cEnd - cStart) + (rightPadW > 0 ? 1 : 0);

        let tbl = wrap.querySelector("#gb-htbl");
        const colSpanKey = `${cStart}:${cEnd}`;
        const spanKey = `${start}:${end}:${colSpanKey}:${selVisIdx}:${total}:${inSearch}:${searchQuery}`;
        searchBar.setCount(total, baseVisIndices.length);
        if (!force && spanKey === lastSpanKey && tbl) return;

        const prevColSpanKey = lastColSpanKey;
        renderedRStart = start;
        renderedREnd = end;
        renderedCStart = cStart;
        renderedCEnd = cEnd;
        lastColSpanKey = colSpanKey;
        lastSpanKey = spanKey;

        const buildTheadInnerHtml = () => {
          const thHtml = (c, ci) => {
            const alignCls = c.align === "right" ? "num" : c.kind === "use" ? "gb-use" : "";
            const cls = [alignCls, stickyCls(ci)].filter(Boolean).join(" ");
            const st = stickyStyle(ci);
            return `<th${cls ? ` class="${cls}"` : ""}${st ? ` style="${st}"` : ""}>${esc(c.label)}</th>`;
          };
          const ths = [];
          for (let ci = 0; ci < PIN_COUNT; ci++) ths.push(thHtml(cols[ci], ci));
          if (leftPadW > 0) ths.push(`<th class="gb-hspacer"></th>`);
          for (let ci = cStart; ci < cEnd; ci++) ths.push(thHtml(cols[ci], ci));
          if (rightPadW > 0) ths.push(`<th class="gb-hspacer"></th>`);
          return `<tr>${ths.join("")}</tr>`;
        };

        if (!tbl) {
          wrap.innerHTML = `<table id="gb-htbl" style="table-layout:fixed;width:${TOTAL_W}px">${buildColGroupHtml(cStart, cEnd, leftPadW, rightPadW)}<thead>${buildTheadInnerHtml()}</thead><tbody id="gb-tb"></tbody></table>`;
          tbl = wrap.querySelector("#gb-htbl");
        } else if (force || colSpanKey !== prevColSpanKey) {
          const oldCg = tbl.querySelector("colgroup");
          if (oldCg) oldCg.outerHTML = buildColGroupHtml(cStart, cEnd, leftPadW, rightPadW);
          const theadEl = tbl.querySelector("thead");
          if (theadEl) theadEl.innerHTML = buildTheadInnerHtml();
        }

        const tb = tbl.querySelector("#gb-tb");
        const topH = start * ROW_H;
        const botH = Math.max(0, (total - end) * ROW_H);
        const parts = [];
        if (total === 0) {
          parts.push(`<tr class="modal-search-empty-row"><td colspan="${renderedColCount}">Tidak ada data yang cocok</td></tr>`);
        } else {
          if (topH > 0) parts.push(`<tr class="gb-spacer"><td colspan="${renderedColCount}" style="height:${topH}px"></td></tr>`);
          for (let vi = start; vi < end; vi++) parts.push(renderRowHtml(vi, cStart, cEnd, leftPadW, rightPadW));
          if (botH > 0) parts.push(`<tr class="gb-spacer"><td colspan="${renderedColCount}" style="height:${botH}px"></td></tr>`);
        }
        tb.innerHTML = parts.join("");

        if (wrap.scrollTop !== prevScrollTop) wrap.scrollTop = prevScrollTop;
        if (wrap.scrollLeft !== prevScrollLeft) wrap.scrollLeft = prevScrollLeft;
      };

      const selectRow = (nextVisIdx) => {
        if (!visIndices.length) return;
        selVisIdx = Math.max(0, Math.min(visIndices.length - 1, nextVisIdx));
        ensureRowVisible(selVisIdx);
        const viewH = wrap.clientHeight || 420;
        const needStart = Math.max(0, Math.floor(wrap.scrollTop / ROW_H) - 4);
        const needEnd = Math.min(visIndices.length, needStart + Math.ceil(viewH / ROW_H) + 10);
        const [needCStart, needCEnd] = calcColWindow(wrap.scrollLeft, wrap.clientWidth);
        const tbl = wrap.querySelector("#gb-htbl");
        if (
          tbl && selVisIdx >= renderedRStart && selVisIdx < renderedREnd &&
          needStart === renderedRStart && needEnd === renderedREnd &&
          needCStart === renderedCStart && needCEnd === renderedCEnd
        ) {
          wrap.querySelector("#gb-tb tr.selected")?.classList.remove("selected");
          wrap.querySelector(`#gb-tb tr[data-r="${selVisIdx}"]`)?.classList.add("selected");
          lastSpanKey = `${renderedRStart}:${renderedREnd}:${lastColSpanKey}:${selVisIdx}:${visIndices.length}:${inSearch}`;
          return;
        }
        renderGrid(false);
      };

      const toggleMarkAt = (visIdx) => {
        if (visIdx < 0 || visIdx >= visIndices.length) return;
        const it = items[visIndices[visIdx]];
        if (!it || it.useFlags.includes("n")) return;
        undoScope.record(() => {
          it.useFlags = it.useFlags.includes("m")
            ? it.useFlags.replace("m", "")
            : it.useFlags + "m";
          const tr = wrap.querySelector(`#gb-tb tr[data-r="${visIdx}"]`);
          if (tr) {
            tr.classList.toggle("gb-has-m", it.useFlags.includes("m"));
            const useTd = tr.querySelector('td[data-c="2"]');
            if (useTd) useTd.textContent = it.useFlags;
          } else {
            renderGrid(false);
          }
        });
      };

      wrap.addEventListener("scroll", () => {
        if (scrollRafPending) return;
        scrollRafPending = true;
        requestAnimationFrame(() => {
          scrollRafPending = false;
          renderGrid(false);
        });
      }, { passive: true });
      wrap.addEventListener("mousedown", (e) => {
        const tr = e.target.closest("tbody tr[data-r]");
        if (!tr) return;
        const vi = Number(tr.dataset.r);
        if (Number.isFinite(vi)) {
          selVisIdx = vi;
          wrap.querySelector("#gb-tb tr.selected")?.classList.remove("selected");
          tr.classList.add("selected");
          lastSpanKey = `${renderedRStart}:${renderedREnd}:${lastColSpanKey}:${selVisIdx}:${visIndices.length}:${inSearch}`;
        }
      });
      wrap.addEventListener("dblclick", (e) => {
        const tr = e.target.closest("tbody tr[data-r]");
        if (!tr) return;
        const vi = Number(tr.dataset.r);
        if (Number.isFinite(vi)) {
          selVisIdx = vi;
          toggleMarkAt(vi);
        }
      });
      wrap.addEventListener("keydown", (e) => {
        if (!visIndices.length) return;
        if (e.key === "ArrowDown") {
          e.preventDefault();
          selectRow(selVisIdx + 1);
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          selectRow(selVisIdx - 1);
        } else if (e.key === "PageDown") {
          e.preventDefault();
          const step = Math.max(1, Math.floor(((wrap.clientHeight || 400) - HDR_H) / ROW_H) - 1);
          selectRow(selVisIdx + step);
        } else if (e.key === "PageUp") {
          e.preventDefault();
          const step = Math.max(1, Math.floor(((wrap.clientHeight || 400) - HDR_H) / ROW_H) - 1);
          selectRow(selVisIdx - step);
        } else if (e.key === "Home") {
          e.preventDefault();
          selectRow(0);
        } else if (e.key === "End") {
          e.preventDefault();
          selectRow(visIndices.length - 1);
        } else if (e.key === " " || e.key.toLowerCase() === "m") {
          e.preventDefault();
          toggleMarkAt(selVisIdx);
        }
      });

      srchBtn.onclick = () => {
        if (inSearch) {
          inSearch = false;
          srchBtn.textContent = "Searching";
          baseVisIndices = items.map((_, i) => i);
          applySearchFilter();
          wrap.focus({ preventScroll: true });
          return;
        }
        openInputBoxModal({
          title: "Searching",
          prompt: "Please enter the food for searching",
          value: lastQuery,
          onOk: (q) => {
            lastQuery = q;
            const ql = String(q ?? "").toLowerCase();
            const matches = ql
              ? items.reduce((acc, it, i) => {
                  if ((it.food.name || "").toLowerCase().includes(ql)) acc.push(i);
                  return acc;
                }, [])
              : [];
            if (!matches.length) {
              openMessageModal({ title: "Information", message: "No food found with this letters" });
              return;
            }
            inSearch = true;
            baseVisIndices = matches;
            srchBtn.textContent = "Back";
            applySearchFilter();
            wrap.focus({ preventScroll: true });
          },
        });
      };

      bd.querySelector("#gb-mark").onclick = () => {
        toggleMarkAt(selVisIdx);
        wrap.focus({ preventScroll: true });
      };

      bd.querySelector("#gb-all").onclick = () => {
        undoScope.record(() => {
          for (const idx of visIndices) {
            const it = items[idx];
            if (!it.useFlags.includes("n") && !it.useFlags.includes("m")) {
              it.useFlags += "m";
            }
          }
          renderGrid(true);
        });
        wrap.focus({ preventScroll: true });
      };

      bd.querySelector("#gb-help").onclick = () => openHelpModal("contents", 16);
      bd.querySelector("#gb-cancel").onclick = closeModal;
      bd.querySelector("#gb-save").onclick = () => {
        openMessageModal({
          title: "Include more foods",
          message: "Do you want to save modifications?",
          buttons: [
            {
              label: "Yes",
              primary: true,
              onClick: async () => {
                const markedIndices = items.filter((it) => it.useFlags.includes("m")).map((it) => it.idx);
                try {
                  await invoke("import_fta_foods_cmd", { fileName, markedIndices });
                  closeModal();
                  await onDbChanged?.();
                } catch (err) {
                  openMessageModal({ title: "Include more foods", message: String(err) });
                }
              },
            },
            { label: "No" },
          ],
        });
      };

      renderGrid(true);
      wrap.focus();
    },
  });
}

// B17. TPortionsgroessen — Change portion sizes (1:1 Native Aman: 1A, 2A, 3A)
export async function openEditPortionSizesModal(onDbChanged) {
  if (!state.loaded) return;
  let foods = [];
  try {
    foods = await invoke("get_foods_portions_cmd");
  } catch (err) {
    openMessageModal({ title: "Portion sizes", message: String(err) });
    return;
  }
  const units = Array.isArray(state.portionUnits) ? state.portionUnits : [];
  const MAX_PORTIONS = 8;

  const flatRows = [];
  for (let fi = 0; fi < foods.length; fi++) {
    const f = foods[fi];
    const stdG = Math.round(Number(f.default_portion_g) || 0);
    flatRows.push({
      kind: "std",
      fi,
      foodCol: `${f.code || ""} ${f.name || ""}`.trim(),
      unitCol: "Standard portion:",
      amtStr: String(stdG >= 0 ? stdG : 0),
      unitCode: null,
    });
    for (const p of (f.portions || [])) {
      const g = Math.round(Number(p.grams) || 0);
      const lbl = (p.label || "").trim();
      if (g > 0 && lbl) {
        flatRows.push({
          kind: "port",
          fi,
          foodCol: "",
          unitCol: lbl,
          amtStr: String(g),
          unitCode: p.unit_code ?? null,
        });
      }
    }
  }

  const W_FOOD = 260;
  const W_UNIT = 175;
  const W_AMT = 68;
  const TOTAL_W = W_FOOD + W_UNIT + W_AMT;
  const HDR_H = 26;
  const ROW_H = 25;

  let selRow = 0;
  let dirty = false;
  const dirtyFoodIndices = new Set();
  let editingAmount = false;
  let editInitialAmt = "";
  let dirtyBeforeEdit = false;
  let wasFoodDirtyBeforeEdit = false;
  let suppressBlur = false;
  let lastQuery = "";
  let lastSpanKey = "";
  let selUnitIdx = 0;

  showModal({
    title: "Portion sizes",
    width: "650px",
    helpTopic: 17,
    bodyHtml: `
      <div class="dlg-split" style="align-items:flex-start">
        <div id="pg-stage" style="flex:1;min-width:0">
          <div class="modal-scroll" id="pg-wrap" style="height:380px;max-height:62vh;position:relative" tabindex="0"></div>
          <div id="pg-units" class="cn-list pg-units-overlay hidden" tabindex="0"></div>
        </div>
        <div class="dlg-vbtns" style="width:92px">
          <button type="button" id="pg-ok" class="btn-primary">OK</button>
          <button type="button" id="pg-cancel">Cancel</button>
          <button type="button" id="pg-help">Help</button>
          <button type="button" id="pg-srch">Search</button>
          <button type="button" id="pg-ins">Insert</button>
          <button type="button" id="pg-del">Delete</button>
        </div>
      </div>`,
    onMount: (bd) => {
      const wrap = bd.querySelector("#pg-wrap");
      const unitsBox = bd.querySelector("#pg-units");

      const colGroupHtml = `<colgroup><col style="width:${W_FOOD}px"/><col style="width:${W_UNIT}px"/><col style="width:${W_AMT}px"/></colgroup>`;
      let renderedStart = -1;
      let renderedEnd = -1;
      let scrollRafPending = false;
      let searchQuery = "";
      let visFlatIndices = flatRows.map((_, i) => i);

      const rebuildVisFlatIndices = () => {
        const q = searchQuery.toLowerCase();
        if (!q) {
          visFlatIndices = flatRows.map((_, i) => i);
          return;
        }
        const matchedFis = new Set();
        for (const r of flatRows) {
          if ((r.foodCol || "").toLowerCase().includes(q) || (r.unitCol || "").toLowerCase().includes(q)) {
            matchedFis.add(r.fi);
          }
        }
        visFlatIndices = [];
        for (let i = 0; i < flatRows.length; i++) {
          if (matchedFis.has(flatRows[i].fi)) visFlatIndices.push(i);
        }
      };

      const setFoodDirtyFlag = (fi, isDirty) => {
        if (isDirty) dirtyFoodIndices.add(fi);
        else dirtyFoodIndices.delete(fi);
      };
      const applyPortionOp = (op, isUndo) => {
        suppressBlur = true;
        editingAmount = false;
        if (op.type === "insert") {
          if (isUndo) {
            flatRows.splice(op.idx, 1);
            selRow = Math.max(0, Math.min(op.prevSel ?? op.idx, Math.max(0, flatRows.length - 1)));
            dirty = Boolean(op.prevDirty);
            setFoodDirtyFlag(op.row.fi, op.wasFoodDirty);
          } else {
            flatRows.splice(op.idx, 0, { ...op.row });
            selRow = op.idx;
            dirty = true;
            dirtyFoodIndices.add(op.row.fi);
          }
        } else if (op.type === "delete") {
          if (isUndo) {
            flatRows.splice(op.idx, 0, { ...op.row });
            selRow = op.idx;
            dirty = Boolean(op.prevDirty);
            setFoodDirtyFlag(op.row.fi, op.wasFoodDirty);
          } else {
            flatRows.splice(op.idx, 1);
            selRow = Math.max(0, Math.min(op.idx, Math.max(0, flatRows.length - 1)));
            dirty = true;
            dirtyFoodIndices.add(op.row.fi);
          }
        } else if (op.type === "amt") {
          const r = flatRows[op.idx];
          if (r) {
            r.amtStr = isUndo ? op.beforeAmt : op.afterAmt;
            selRow = op.idx;
            if (isUndo) {
              dirty = Boolean(op.prevDirty);
              setFoodDirtyFlag(op.fi, op.wasFoodDirty);
            } else {
              dirty = true;
              dirtyFoodIndices.add(op.fi);
            }
          }
        }
        rebuildVisFlatIndices();
        ensureRowVisible(selRow);
        renderGrid(true);
        suppressBlur = false;
      };
      const undoScope = attachModalUndoScope(bd, {
        applyUndo: (op) => applyPortionOp(op, true),
        applyRedo: (op) => applyPortionOp(op, false),
      });
      const finalizeAmountEditOp = (ri) => {
        const r = flatRows[ri];
        if (!r || r.amtStr === editInitialAmt) return;
        undoScope.pushOp({
          type: "amt",
          idx: ri,
          fi: r.fi,
          beforeAmt: editInitialAmt,
          afterAmt: r.amtStr,
          prevDirty: dirtyBeforeEdit,
          wasFoodDirty: wasFoodDirtyBeforeEdit,
        });
        editInitialAmt = r.amtStr;
        dirtyBeforeEdit = dirty;
        wasFoodDirtyBeforeEdit = dirtyFoodIndices.has(r.fi);
      };

      const searchBar = attachModalSearchBar(bd, {
        placeholder: "Cari nama makanan atau satuan porsi...",
        onSearch: (q) => {
          commitAmountEdit();
          closeUnitsBox();
          searchQuery = q;
          rebuildVisFlatIndices();
          wrap.scrollTop = 0;
          if (visFlatIndices.length && !visFlatIndices.includes(selRow)) {
            selRow = visFlatIndices[0];
          }
          renderGrid(true);
        },
      });

      const ensureRowVisible = (ri) => {
        const vi = visFlatIndices.indexOf(ri);
        if (vi < 0) return;
        const top = vi * ROW_H;
        const viewH = Math.max(ROW_H, (wrap.clientHeight || 380) - HDR_H);
        if (top < wrap.scrollTop) {
          wrap.scrollTop = top;
        } else if (top + ROW_H > wrap.scrollTop + viewH) {
          wrap.scrollTop = top + ROW_H - viewH;
        }
      };

      const renderRowHtml = (ri, visIdx = ri) => {
        const r = flatRows[ri];
        const cls = [
          visIdx % 2 === 1 ? "pg-row-odd" : "pg-row-even",
          ri === selRow ? "selected" : "",
          r.kind === "std" ? "pg-std" : "",
        ].filter(Boolean).join(" ");
        const isEdit = editingAmount && ri === selRow;
        const c2 = isEdit
          ? `<td class="num pg-editing" data-r="${ri}" data-c="2"><input id="pg-amt-inp" type="text" inputmode="numeric" maxlength="6" value="${esc(r.amtStr)}" /></td>`
          : `<td class="num" data-r="${ri}" data-c="2">${esc(r.amtStr)}</td>`;
        return `<tr data-r="${ri}"${cls ? ` class="${cls}"` : ""}>` +
          `<td data-r="${ri}" data-c="0"${r.foodCol ? ` title="${esc(r.foodCol)}"` : ""}>${esc(r.foodCol)}</td>` +
          `<td data-r="${ri}" data-c="1" title="${esc(r.unitCol)}">${esc(r.unitCol)}</td>` +
          `${c2}</tr>`;
      };

      const renderGrid = (force = false, caretAtEnd = false) => {
        const prevScrollTop = wrap.scrollTop;
        const prevScrollLeft = wrap.scrollLeft;
        const total = visFlatIndices.length;
        if (flatRows.length === 0) selRow = 0;
        else if (total > 0 && !visFlatIndices.includes(selRow)) selRow = visFlatIndices[0];
        else selRow = Math.max(0, Math.min(flatRows.length - 1, selRow));

        const viewH = wrap.clientHeight || 380;
        const start = Math.max(0, Math.floor(prevScrollTop / ROW_H) - 4);
        const visCount = Math.ceil(viewH / ROW_H) + 10;
        const end = Math.min(total, start + visCount);

        let tbl = wrap.querySelector("#pg-htbl");
        const spanKey = `${start}:${end}:${selRow}:${editingAmount ? 1 : 0}:${total}:${searchQuery}`;
        searchBar.setCount(total, flatRows.length);
        if (!force && spanKey === lastSpanKey && tbl) return;
        renderedStart = start;
        renderedEnd = end;
        lastSpanKey = spanKey;

        if (!tbl) {
          wrap.innerHTML = `<table id="pg-htbl" style="table-layout:fixed;width:${TOTAL_W}px">${colGroupHtml}<thead><tr>` +
            `<th>Food</th><th>Portion sizes</th><th class="num">Amount</th>` +
            `</tr></thead><tbody id="pg-tb"></tbody></table>`;
          tbl = wrap.querySelector("#pg-htbl");
        }

        const tb = tbl.querySelector("#pg-tb");
        const topH = start * ROW_H;
        const botH = Math.max(0, (total - end) * ROW_H);
        const parts = [];
        if (total === 0) {
          parts.push(`<tr class="modal-search-empty-row"><td colspan="3">Tidak ada data yang cocok</td></tr>`);
        } else {
          if (topH > 0) parts.push(`<tr class="pg-spacer"><td colspan="3" style="height:${topH}px"></td></tr>`);
          for (let vi = start; vi < end; vi++) parts.push(renderRowHtml(visFlatIndices[vi], vi));
          if (botH > 0) parts.push(`<tr class="pg-spacer"><td colspan="3" style="height:${botH}px"></td></tr>`);
        }
        tb.innerHTML = parts.join("");

        if (wrap.scrollTop !== prevScrollTop) wrap.scrollTop = prevScrollTop;
        if (wrap.scrollLeft !== prevScrollLeft) wrap.scrollLeft = prevScrollLeft;

        const inp = tb.querySelector("#pg-amt-inp");
        if (inp && flatRows[selRow]) {
          const activeRow = flatRows[selRow];
          inp.focus({ preventScroll: true });
          if (caretAtEnd) {
            const len = inp.value.length;
            inp.setSelectionRange(len, len);
          } else {
            inp.select();
          }
          inp.oninput = () => {
            const digits = inp.value.replace(/[^0-9]/g, "");
            if (inp.value !== digits) inp.value = digits;
            if (activeRow.amtStr !== digits) {
              activeRow.amtStr = digits;
              dirty = true;
              dirtyFoodIndices.add(activeRow.fi);
            }
          };
          inp.onblur = () => {
            if (suppressBlur || !editingAmount) return;
            finalizeAmountEditOp(selRow);
            editingAmount = false;
            renderGrid(true);
          };
          inp.onkeydown = (ev) => {
            if (ev.key === "Enter") {
              ev.preventDefault();
              ev.stopPropagation();
              suppressBlur = true;
              finalizeAmountEditOp(selRow);
              editingAmount = false;
              const curVi = visFlatIndices.indexOf(selRow);
              if (visFlatIndices.length) {
                selRow = visFlatIndices[Math.min(visFlatIndices.length - 1, Math.max(0, curVi) + 1)];
              }
              ensureRowVisible(selRow);
              renderGrid(true);
              wrap.focus({ preventScroll: true });
              suppressBlur = false;
            } else if (ev.key === "Escape") {
              ev.preventDefault();
              ev.stopPropagation();
              activeRow.amtStr = editInitialAmt;
              dirty = dirtyBeforeEdit;
              if (!wasFoodDirtyBeforeEdit) dirtyFoodIndices.delete(activeRow.fi);
              suppressBlur = true;
              editingAmount = false;
              renderGrid(true);
              wrap.focus({ preventScroll: true });
              suppressBlur = false;
            } else if (ev.key === "ArrowUp" || ev.key === "ArrowDown") {
              ev.preventDefault();
              ev.stopPropagation();
              suppressBlur = true;
              finalizeAmountEditOp(selRow);
              editingAmount = false;
              const curVi = visFlatIndices.indexOf(selRow);
              if (visFlatIndices.length) {
                const nextVi = ev.key === "ArrowUp"
                  ? Math.max(0, curVi - 1)
                  : Math.min(visFlatIndices.length - 1, curVi + 1);
                selRow = visFlatIndices[nextVi];
              }
              ensureRowVisible(selRow);
              renderGrid(true);
              wrap.focus({ preventScroll: true });
              suppressBlur = false;
            }
          };
        }
      };

      const commitAmountEdit = () => {
        if (!editingAmount) return;
        suppressBlur = true;
        finalizeAmountEditOp(selRow);
        editingAmount = false;
        renderGrid(true);
        suppressBlur = false;
      };

      const startAmountEdit = (ri, initialOverride = null, caretAtEnd = false) => {
        if (ri < 0 || ri >= flatRows.length) return;
        selRow = ri;
        const r = flatRows[selRow];
        editInitialAmt = r.amtStr;
        dirtyBeforeEdit = dirty;
        wasFoodDirtyBeforeEdit = dirtyFoodIndices.has(r.fi);
        if (initialOverride !== null) {
          r.amtStr = initialOverride;
          dirty = true;
          dirtyFoodIndices.add(r.fi);
        }
        editingAmount = true;
        ensureRowVisible(selRow);
        renderGrid(true, caretAtEnd);
      };

      const selectRow = (nextOrigRow) => {
        if (!visFlatIndices.length) return;
        selRow = visFlatIndices.includes(nextOrigRow) ? nextOrigRow : visFlatIndices[0];
        const vi = visFlatIndices.indexOf(selRow);
        ensureRowVisible(selRow);
        const viewH = wrap.clientHeight || 380;
        const needStart = Math.max(0, Math.floor(wrap.scrollTop / ROW_H) - 4);
        const needEnd = Math.min(visFlatIndices.length, needStart + Math.ceil(viewH / ROW_H) + 10);
        const tbl = wrap.querySelector("#pg-htbl");
        if (
          tbl && vi >= renderedStart && vi < renderedEnd &&
          needStart === renderedStart && needEnd === renderedEnd
        ) {
          wrap.querySelector("#pg-tb tr.selected")?.classList.remove("selected");
          wrap.querySelector(`#pg-tb tr[data-r="${selRow}"]`)?.classList.add("selected");
          lastSpanKey = `${renderedStart}:${renderedEnd}:${selRow}:${editingAmount ? 1 : 0}:${visFlatIndices.length}:${searchQuery}`;
          return;
        }
        renderGrid(false);
      };
      const selectVisDelta = (delta) => {
        if (!visFlatIndices.length) return;
        const curVi = Math.max(0, visFlatIndices.indexOf(selRow));
        const nextVi = Math.max(0, Math.min(visFlatIndices.length - 1, curVi + delta));
        selectRow(visFlatIndices[nextVi]);
      };

      const countFoodPortions = (fi) => {
        let cnt = 0;
        for (const r of flatRows) {
          if (r.kind === "port" && r.fi === fi) cnt++;
        }
        return cnt;
      };

      const renderUnits = () => {
        unitsBox.innerHTML = "";
        units.forEach((u, ui) => {
          const d = document.createElement("div");
          d.className = "cn-item" + (ui === selUnitIdx ? " selected" : "");
          d.innerHTML = `<span>${esc(u)}</span>`;
          d.onclick = () => { selUnitIdx = ui; renderUnits(); unitsBox.focus(); };
          d.ondblclick = () => { selUnitIdx = ui; applySelectedUnit(); };
          unitsBox.appendChild(d);
        });
        unitsBox.querySelector(".selected")?.scrollIntoView({ block: "nearest" });
      };

      const closeUnitsBox = () => {
        unitsBox.classList.add("hidden");
      };

      const applySelectedUnit = () => {
        const chosen = units[selUnitIdx];
        closeUnitsBox();
        if (!chosen || !flatRows.length) {
          wrap.focus({ preventScroll: true });
          return;
        }
        const cur = flatRows[selRow];
        if (!cur) return;
        if (countFoodPortions(cur.fi) >= MAX_PORTIONS) {
          openMessageModal({
            title: "Portion sizes",
            message: `Maximum ${MAX_PORTIONS} custom portions per food reached.`,
          });
          return;
        }
        // Anti-misattribution guard (Q2 Opsi A): if cursor is on "Standard portion:", insert directly below it
        const insertAt = cur.kind === "std" ? selRow + 1 : selRow;
        const prevSel = selRow;
        const prevDirty = dirty;
        const wasFoodDirty = dirtyFoodIndices.has(cur.fi);
        const newRow = {
          kind: "port",
          fi: cur.fi,
          foodCol: "",
          unitCol: chosen,
          amtStr: "",
          unitCode: null,
        };
        flatRows.splice(insertAt, 0, newRow);
        undoScope.pushOp({
          type: "insert",
          idx: insertAt,
          row: { ...newRow },
          prevSel,
          prevDirty,
          wasFoodDirty,
        });
        dirty = true;
        dirtyFoodIndices.add(cur.fi);
        selRow = insertAt;
        editInitialAmt = "";
        dirtyBeforeEdit = true;
        wasFoodDirtyBeforeEdit = true;
        editingAmount = true;
        rebuildVisFlatIndices();
        ensureRowVisible(selRow);
        renderGrid(true, true);
      };

      unitsBox.addEventListener("keydown", (e) => {
        if (!units.length) return;
        if (e.key === "ArrowDown") {
          e.preventDefault();
          selUnitIdx = Math.min(units.length - 1, selUnitIdx + 1);
          renderUnits();
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          selUnitIdx = Math.max(0, selUnitIdx - 1);
          renderUnits();
        } else if (e.key === "Home") {
          e.preventDefault();
          selUnitIdx = 0;
          renderUnits();
        } else if (e.key === "End") {
          e.preventDefault();
          selUnitIdx = units.length - 1;
          renderUnits();
        } else if (e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
          applySelectedUnit();
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          closeUnitsBox();
          wrap.focus({ preventScroll: true });
        }
      });

      wrap.addEventListener("scroll", () => {
        if (scrollRafPending) return;
        scrollRafPending = true;
        requestAnimationFrame(() => {
          scrollRafPending = false;
          if (editingAmount) {
            const st = Math.max(0, Math.floor(wrap.scrollTop / ROW_H) - 4);
            const en = st + Math.ceil((wrap.clientHeight || 380) / ROW_H) + 10;
            if (selRow >= st && selRow < en) return;
            suppressBlur = true;
            editingAmount = false;
          }
          renderGrid(false);
          suppressBlur = false;
        });
      }, { passive: true });

      wrap.addEventListener("mousedown", (e) => {
        if (!unitsBox.classList.contains("hidden")) closeUnitsBox();
        const td = e.target.closest("tbody td[data-r]");
        if (!td) return;
        const ri = Number(td.dataset.r);
        const ci = Number(td.dataset.c);
        if (!Number.isFinite(ri) || ri < 0 || ri >= flatRows.length) return;
        if (ci === 2) {
          e.preventDefault();
          if (editingAmount && ri === selRow) return;
          commitAmountEdit();
          startAmountEdit(ri, null, false);
          return;
        }
        if (editingAmount) {
          commitAmountEdit();
        }
        selRow = ri;
        wrap.querySelector("#pg-tb tr.selected")?.classList.remove("selected");
        td.parentElement?.classList.add("selected");
        lastSpanKey = lastSpanKey.replace(/^([^:]+:[^:]+:)[^:]+(:.*)$/, `$1${selRow}$2`);
      });

      wrap.addEventListener("dblclick", (e) => {
        const td = e.target.closest("tbody td[data-r]");
        if (!td) return;
        const ri = Number(td.dataset.r);
        if (Number.isFinite(ri) && ri >= 0 && ri < flatRows.length) {
          startAmountEdit(ri, null, false);
        }
      });

      wrap.addEventListener("keydown", (e) => {
        if (!visFlatIndices.length) return;
        if (editingAmount || e.target?.id === "pg-amt-inp") return;
        if (e.key === "ArrowDown") {
          e.preventDefault();
          selectVisDelta(1);
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          selectVisDelta(-1);
        } else if (e.key === "PageDown") {
          e.preventDefault();
          const step = Math.max(1, Math.floor(((wrap.clientHeight || 380) - HDR_H) / ROW_H) - 1);
          selectVisDelta(step);
        } else if (e.key === "PageUp") {
          e.preventDefault();
          const step = Math.max(1, Math.floor(((wrap.clientHeight || 380) - HDR_H) / ROW_H) - 1);
          selectVisDelta(-step);
        } else if (e.key === "Home") {
          e.preventDefault();
          selectRow(visFlatIndices[0]);
        } else if (e.key === "End") {
          e.preventDefault();
          selectRow(visFlatIndices[visFlatIndices.length - 1]);
        } else if (e.key === "Enter") {
          e.preventDefault();
          selectVisDelta(1);
        } else if (e.key === "Backspace") {
          e.preventDefault();
          const curVal = flatRows[selRow]?.amtStr || "";
          startAmountEdit(selRow, curVal.slice(0, -1), true);
        } else if (/^[0-9]$/.test(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey) {
          e.preventDefault();
          const curVal = flatRows[selRow]?.amtStr || "";
          startAmountEdit(selRow, (curVal + e.key).slice(0, 6), true);
        }
      });

      bd.querySelector("#pg-srch").onclick = () => {
        commitAmountEdit();
        closeUnitsBox();
        openInputBoxModal({
          title: "Searching",
          prompt: "Please enter the food for searching",
          value: lastQuery,
          onOk: (q) => {
            lastQuery = q;
            const ql = String(q ?? "").toLowerCase();
            let found = -1;
            if (ql) {
              for (let i = selRow + 1; i < flatRows.length; i++) {
                const r = flatRows[i];
                if (r.kind === "std" && r.foodCol.toLowerCase().includes(ql)) {
                  found = i;
                  break;
                }
              }
            }
            if (found >= 0) {
              if (searchQuery) {
                searchQuery = "";
                searchBar.setQuery("", false);
                rebuildVisFlatIndices();
              }
              selRow = found;
              ensureRowVisible(selRow);
              renderGrid(true);
              wrap.focus({ preventScroll: true });
            } else {
              openMessageModal({
                title: "Information",
                message: "No food found! Please try less letters, no capitals or different writing.",
                onClose: () => {
                  selRow = 0;
                  wrap.scrollTop = 0;
                  renderGrid(true);
                  wrap.focus({ preventScroll: true });
                },
              });
            }
          },
        });
      };

      bd.querySelector("#pg-ins").onclick = () => {
        commitAmountEdit();
        if (!visFlatIndices.length || !visFlatIndices.includes(selRow) || !units.length) return;
        const cur = flatRows[selRow];
        if (cur && countFoodPortions(cur.fi) >= MAX_PORTIONS) {
          openMessageModal({
            title: "Portion sizes",
            message: `Maximum ${MAX_PORTIONS} custom portions per food reached.`,
          });
          return;
        }
        selUnitIdx = 0;
        renderUnits();
        unitsBox.classList.remove("hidden");
        unitsBox.focus();
      };

      bd.querySelector("#pg-del").onclick = () => {
        commitAmountEdit();
        closeUnitsBox();
        if (!visFlatIndices.length || !visFlatIndices.includes(selRow)) {
          wrap.focus({ preventScroll: true });
          return;
        }
        const r = flatRows[selRow];
        // Native BitBtn3Click: only sub-rows (empty Col 0 / kind==="port") can be deleted
        if (!r || r.kind !== "port") {
          wrap.focus({ preventScroll: true });
          return;
        }
        const delIdx = selRow;
        const removed = { ...r };
        const prevDirty = dirty;
        const wasFoodDirty = dirtyFoodIndices.has(r.fi);
        flatRows.splice(delIdx, 1);
        selRow = Math.min(delIdx, Math.max(0, flatRows.length - 1));
        dirty = true;
        dirtyFoodIndices.add(r.fi);
        undoScope.pushOp({
          type: "delete",
          idx: delIdx,
          row: removed,
          prevDirty,
          wasFoodDirty,
        });
        rebuildVisFlatIndices();
        if (visFlatIndices.length) {
          selRow = visFlatIndices.find((idx) => idx >= delIdx) ?? visFlatIndices[visFlatIndices.length - 1];
        } else {
          selRow = Math.min(delIdx, Math.max(0, flatRows.length - 1));
        }
        ensureRowVisible(selRow);
        renderGrid(true);
        wrap.focus({ preventScroll: true });
      };

      bd.querySelector("#pg-help").onclick = () => openHelpModal("contents", 17);
      bd.querySelector("#pg-cancel").onclick = closeModal;

      bd.querySelector("#pg-ok").onclick = () => {
        if (!unitsBox.classList.contains("hidden")) {
          applySelectedUnit();
          return;
        }
        commitAmountEdit();
        if (!dirty) {
          closeModal();
          return;
        }
        openMessageModal({
          title: "Portion sizes",
          message: "Do you want to save modifications?",
          buttons: [
            {
              label: "Yes",
              primary: true,
              onClick: async () => {
                const targetIndices = dirtyFoodIndices.size
                  ? [...dirtyFoodIndices]
                  : foods.map((_, i) => i);
                const targetSet = new Set(targetIndices);
                const byFi = new Map();
                for (const fi of targetIndices) {
                  byFi.set(fi, { code: foods[fi].code, default_portion_g: 0, portions: [] });
                }
                for (const r of flatRows) {
                  if (!targetSet.has(r.fi)) continue;
                  const entry = byFi.get(r.fi);
                  if (!entry) continue;
                  const n = parseInt(r.amtStr, 10);
                  const grams = Number.isFinite(n) && n > 0 ? n : 0;
                  if (r.kind === "std") {
                    entry.default_portion_g = grams;
                  } else if (grams > 0 && r.unitCol.trim() && entry.portions.length < MAX_PORTIONS) {
                    entry.portions.push({ label: r.unitCol, grams, unit_code: r.unitCode ?? null });
                  }
                }
                const updates = targetIndices.map((fi) => byFi.get(fi)).filter(Boolean);
                try {
                  await invoke("save_food_portions_cmd", { updates });
                  closeModal();
                  await onDbChanged?.();
                } catch (err) {
                  openMessageModal({ title: "Portion sizes", message: String(err) });
                }
              },
            },
            { label: "No", onClick: closeModal },
          ],
        });
      };

      renderGrid(true);
      wrap.focus({ preventScroll: true });
    },
  });
}

// B18. TRezepte — Reading and changing of recipes
export async function openRecipesModal({ prefillRecipe = null, onDbChanged } = {}) {
  let workspace;
  try {
    workspace = await invoke("get_recipes_workspace_cmd");
  } catch (err) {
    openMessageModal({ title: "Error", message: String(err) });
    return;
  }

  let recipes = (workspace.items || []).map((r) => ({
    ...r,
    ingredients: (r.ingredients || []).map((i) => ({ ...i })),
    factorTexts: [...(r.factorTexts || [])],
  }));
  const energyKjMap = { ...(workspace.foodEnergyKj || {}) };
  if (prefillRecipe) {
    recipes.unshift({
      ...prefillRecipe,
      ingredients: (prefillRecipe.ingredients || []).map((i) => ({ ...i })),
      yieldText: "",
      factorTexts: new Array(state.meta.length || 224).fill(""),
    });
  }

  const cloneRecipe = (r) =>
    r
      ? {
          code: r.code,
          name: r.name,
          yieldGrams: r.yieldGrams || 0,
          ingredients: (r.ingredients || []).map((i) => ({
            grams: Number(i.grams) || 0,
            code: String(i.code || ""),
            name: String(i.name || ""),
            notes: String(i.notes || ""),
          })),
          notes: String(r.notes || ""),
          yieldText: String(r.yieldText || ""),
          factorTexts: [...(r.factorTexts || new Array(state.meta.length || 224).fill(""))],
        }
      : null;

  let selRecIdx = 0;
  let selIngIdx = 0;
  let dirty = false;
  let activeRec = cloneRecipe(recipes[0]);
  let yieldText = activeRec?.yieldText ?? "";
  let factorTexts = [...(activeRec?.factorTexts || new Array(state.meta.length || 224).fill(""))];
  let activeSchemeId = null;
  let lastSearch = "";

  const RETENTION_EN_LABELS = [
    "Boiled", "Steamed", "Braised", "Fried pan", "Fried oven", "Friteuse",
    "Boiled", "Steamed", "Braised", "Fried pan", "Fried oven",
    "Pan", "Oven", "Friteuse",
    "Baked oven",
  ];
  const KCAL_FACTOR = 4.184;
  const energyHdr = state.kcal ? "kcal" : "kJ";
  const showPortionCol = Boolean(state.showPortionCol);
  const fmtRatio = (v) => (Number.isFinite(v) ? String(Number(Math.fround(v).toFixed(3))) : "");
  const fmtGrams = (g) => (!Number.isFinite(g) || g <= 0 ? "0" : String(Number(g.toFixed(2))));
  const calcEnergyText = (ing) => {
    const kj100 = Number(energyKjMap[ing.code] || 0);
    const val100 = state.kcal ? kj100 / KCAL_FACTOR : kj100;
    const e = ((val100 / 100.0) * (Number(ing.grams) || 0));
    return formatNative(e, 1);
  };

  let cleanupEsc = null;
  showModal({
    title: "Reading and changing of recipes",
    width: "890px",
    helpTopic: 18,
    onClose: () => cleanupEsc?.(),
    bodyHtml: `
      <div style="font-size:11.5px;color:var(--muted);margin-bottom:4px">Please select a recipe and change it in the right spreadsheets</div>
      <div class="dlg-split" style="align-items:flex-start">
        <div class="dlg-col" style="width:255px;flex-shrink:0">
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
        <div class="dlg-col" style="flex:1;min-width:0">
          <div class="dlg-split" style="align-items:flex-start">
            <div class="modal-scroll" id="rz-ing-wrap" style="flex:1;height:185px"><table id="rz-ing-tbl">
              <thead><tr>
                <th class="num" style="width:28px">#</th>
                <th>Food</th>
                <th class="num" style="width:68px">Amount</th>
                ${showPortionCol ? `<th style="width:76px">Portions</th>` : ""}
                <th class="num" style="width:64px">${energyHdr}</th>
              </tr></thead>
              <tbody id="rz-ing-tb"></tbody>
            </table></div>
            <fieldset class="dlg-groupbox" style="width:108px;flex-shrink:0">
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
            <div class="dlg-col" style="width:185px;flex-shrink:0">
              <div class="flex-row" style="gap:6px;flex-wrap:nowrap"><label style="white-space:nowrap">Yield</label><input id="rz-yield" type="text" value="${esc(yieldText)}" placeholder="1.0" style="width:68px;text-align:right" /></div>
              <div class="modal-scroll" id="rz-ret-wrap" style="height:155px"><table id="rz-ret-tbl">
                <thead><tr><th style="width:102px">Nutrient</th><th class="num" style="width:64px">Yield</th></tr></thead>
                <tbody id="rz-ret-tb"></tbody>
              </table></div>
            </div>
            <fieldset class="dlg-groupbox" style="flex:1">
              <legend>Retention-schemes</legend>
              <div class="dlg-col" id="rz-schemes"></div>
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
      const ingWrap = bd.querySelector("#rz-ing-wrap");
      const retWrap = bd.querySelector("#rz-ret-wrap");
      let recQuery = "";
      let ingQuery = "";
      let retQuery = "";

      const captureRecipeSnap = () => {
        const ings = (activeRec?.ingredients || []).map((i) => ({ ...i }));
        const notes = activeRec?.notes || "";
        const factors = [...factorTexts];
        return {
          ingredients: ings,
          notes,
          yieldText,
          factorTexts: factors,
          activeSchemeId,
          selIngIdx,
          dirty,
          sig: JSON.stringify({ ingredients: ings, notes, yieldText, factorTexts: factors, activeSchemeId }),
        };
      };

      const applyRecipeSnap = (snap) => {
        if (!activeRec) return;
        activeRec.ingredients = snap.ingredients.map((i) => ({ ...i }));
        activeRec.notes = snap.notes;
        yieldText = snap.yieldText;
        yieldInp.value = yieldText;
        factorTexts = [...snap.factorTexts];
        activeSchemeId = snap.activeSchemeId;
        selIngIdx = Math.max(0, Math.min(snap.selIngIdx ?? 0, Math.max(0, activeRec.ingredients.length - 1)));
        dirty = Boolean(snap.dirty);
        renderSchemes();
        renderRetention();
        render();
      };

      const undoScope = attachModalUndoScope(bd, {
        capture: captureRecipeSnap,
        apply: applyRecipeSnap,
      });

      const searchBar = attachModalSearchBar(bd, {
        multiTable: true,
        targets: {
          recipes: {
            label: "Daftar Resep",
            containerEl: listEl,
            onSearch: (q) => { recQuery = q; render(); },
            onReset: () => { recQuery = ""; render(); },
          },
          ingredients: {
            label: "Bahan Resep",
            containerEl: ingWrap,
            onSearch: (q) => { ingQuery = q; render(); },
            onReset: () => { ingQuery = ""; render(); },
          },
          retention: {
            label: "Retensi Nutrien",
            containerEl: retWrap,
            onSearch: (q) => { retQuery = q; renderRetention(); },
            onReset: () => { retQuery = ""; renderRetention(); },
          },
        },
      });

      const loadRecipeAt = (idx) => {
        selRecIdx = Math.max(0, Math.min(recipes.length - 1, idx));
        selIngIdx = 0;
        activeRec = cloneRecipe(recipes[selRecIdx]);
        yieldText = activeRec?.yieldText ?? "";
        factorTexts = [...(activeRec?.factorTexts || new Array(state.meta.length || 224).fill(""))];
        activeSchemeId = null;
        dirty = false;
        yieldInp.value = yieldText;
        undoScope.clear();
        renderSchemes();
        renderRetention();
        render();
      };

      const saveCurrentRecipe = async (closeAfter) => {
        if (!activeRec) return true;
        const ings = activeRec.ingredients || [];
        if (ings.some((i) => i.code.startsWith("_") || i.code.startsWith("X") || i.code.startsWith("Y"))) {
          openMessageModal({
            title: "Information",
            message: "It's not possible to integrate a recipe into a recipe or the amount of the recipe is more than 10000 g.",
          });
          return false;
        }
        const tot = ings.reduce((a, b) => a + (Number(b.grams) > 0 ? Number(b.grams) : 0), 0);
        if (tot > 99999.0) {
          openMessageModal({
            title: "Information",
            message: "It's not possible to integrate a recipe into a recipe or the amount of the recipe is more than 10000 g.",
          });
          return false;
        }
        try {
          const cleanYield = String(yieldInp.value ?? "").replace(",", ".").trim();
          const payloadRec = {
            code: activeRec.code,
            name: activeRec.name,
            yieldGrams: tot,
            ingredients: ings,
            notes: notesEl.value,
          };
          await invoke("save_recipe_cmd", {
            recipe: payloadRec,
            yieldText: cleanYield,
            factorTexts,
          });
          recipes[selRecIdx] = {
            ...payloadRec,
            ingredients: payloadRec.ingredients.map((i) => ({ ...i })),
            yieldText: cleanYield,
            factorTexts: [...factorTexts],
          };
          if (tot <= 0) {
            recipes[selRecIdx].ingredients = [];
          }
          dirty = false;
          if (!closeAfter) undoScope.clear();
          if (closeAfter) {
            closeModal();
          }
          await onDbChanged?.();
          return true;
        } catch (err) {
          openMessageModal({ title: "Error", message: String(err) });
          return false;
        }
      };

      const confirmSaveIfDirty = (onProceed) => {
        if (!dirty) {
          onProceed();
          return;
        }
        openMessageModal({
          title: "Confirm",
          message: "The current recipe is not saved. Do you want to save it?",
          hideCloseX: true,
          buttons: [
            {
              label: "Yes",
              primary: true,
              onClick: async () => {
                if (await saveCurrentRecipe(false)) {
                  onProceed();
                }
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

      const makeSchemeBtn = (s, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = RETENTION_EN_LABELS[idx] || s.name;
        if (activeSchemeId === s.id) btn.className = "btn-primary";
        btn.title = s.groupLabel;
        btn.onclick = () => {
          undoScope.record(() => {
            activeSchemeId = s.id;
            yieldText = fmtRatio(s.yieldRatio);
            yieldInp.value = yieldText;
            factorTexts = (s.factors || new Array(state.meta.length || 224).fill(1)).map((f) => fmtRatio(f));
            dirty = true;
            renderSchemes();
            renderRetention();
          });
        };
        return btn;
      };

      const renderSchemes = () => {
        schEl.innerHTML = "";
        const all = state.retention || [];
        const groups = [
          { title: "With cooking liquid", items: all.slice(0, 6), offset: 0 },
          { title: "Without cooking liquid", items: all.slice(6, 11), offset: 6 },
          { title: "Breaded heated in", items: all.slice(11, 14), offset: 11 },
          { title: "", items: all.slice(14), offset: 14 },
        ];
        groups.forEach((grp) => {
          if (!grp.items.length) return;
          if (grp.title) {
            const box = document.createElement("fieldset");
            box.className = "dlg-groupbox";
            box.innerHTML = `<legend>${esc(grp.title)}</legend><div class="retention-grid"></div>`;
            const grid = box.querySelector(".retention-grid");
            grp.items.forEach((s, i) => grid.appendChild(makeSchemeBtn(s, grp.offset + i)));
            schEl.appendChild(box);
          } else {
            const row = document.createElement("div");
            row.className = "retention-grid";
            grp.items.forEach((s, i) => row.appendChild(makeSchemeBtn(s, grp.offset + i)));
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
        const rq = retQuery.toLowerCase();
        let retMatched = 0;
        order.forEach((ni) => {
          const m = state.meta[ni];
          if (rq && !(m.name || "").toLowerCase().includes(rq) && !(m.short_name || "").toLowerCase().includes(rq)) return;
          retMatched++;
          const valStr = factorTexts[ni] ?? "";
          const tr = document.createElement("tr");
          tr.dataset.ni = String(ni);
          tr.innerHTML = `<td title="${esc(m.name)}">${esc(m.short_name || m.name)}</td><td class="num"><input type="text" value="${esc(valStr)}" placeholder="1.0" style="width:52px;padding:1px 3px;text-align:right"/></td>`;
          tr.onclick = () => {
            searchBar.activateTarget("retention");
          };
          const inp = tr.querySelector("input");
          let retPreSnap = null;
          inp.onfocus = () => {
            searchBar.activateTarget("retention");
            retPreSnap = captureRecipeSnap();
          };
          inp.oninput = (e) => {
            const raw = String(e.target.value ?? "").replace(",", ".").replace(/[^0-9.]/g, "");
            factorTexts[ni] = raw;
            dirty = true;
          };
          inp.onchange = () => {
            if (retPreSnap) {
              undoScope.push(retPreSnap);
              retPreSnap = captureRecipeSnap();
            }
          };
          retTb.appendChild(tr);
        });
        if (rq && retMatched === 0) {
          const emptyTr = document.createElement("tr");
          emptyTr.className = "modal-search-empty-row";
          emptyTr.innerHTML = `<td colspan="2">Tidak ada data yang cocok</td>`;
          retTb.appendChild(emptyTr);
        }
        if (searchBar.getActiveTarget() === "retention") {
          searchBar.setCount(retMatched, order.length);
        }
      };

      const render = () => {
        listEl.innerHTML = "";
        const qRec = recQuery.toLowerCase();
        let recMatched = 0;
        recipes.forEach((r, idx) => {
          const hay = `${r.code} ${r.name}`.toLowerCase();
          if (qRec && !hay.includes(qRec)) return;
          recMatched++;
          const d = document.createElement("div");
          d.className = "cn-item" + (idx === selRecIdx ? " selected" : "");
          d.dataset.idx = String(idx);
          d.textContent = `${r.code} ${r.name}`;
          d.onclick = () => {
            searchBar.activateTarget("recipes");
            if (idx === selRecIdx) return;
            confirmSaveIfDirty(() => loadRecipeAt(idx));
          };
          listEl.appendChild(d);
        });
        if (qRec && recMatched === 0) {
          const empty = document.createElement("div");
          empty.className = "modal-search-empty-item";
          empty.textContent = "Tidak ada data yang cocok";
          listEl.appendChild(empty);
        }
        listEl.querySelector(".cn-item.selected")?.scrollIntoView({ block: "nearest" });
        notesEl.value = activeRec?.notes || "";
        ingTb.innerHTML = "";
        const allIngs = activeRec?.ingredients || [];
        const qIng = ingQuery.toLowerCase();
        let ingMatched = 0;
        allIngs.forEach((ing, idx) => {
          if (qIng && !(ing.name || "").toLowerCase().includes(qIng) && !(ing.code || "").toLowerCase().includes(qIng)) return;
          ingMatched++;
          const tr = document.createElement("tr");
          tr.dataset.idx = String(idx);
          if (idx === selIngIdx) tr.classList.add("selected");
          tr.innerHTML = `
            <td class="num">${idx + 1}</td>
            <td title="${esc(ing.code)} ${esc(ing.name)}">${esc(ing.name)}</td>
            <td class="num"><input type="text" class="rz-amt" value="${esc(fmtGrams(ing.grams))}" style="width:56px;text-align:right;padding:1px 3px"/></td>
            ${showPortionCol ? `<td title="${esc(ing.notes || "")}">${esc(ing.notes || "")}</td>` : ""}
            <td class="num rz-en">${esc(calcEnergyText(ing))}</td>`;
          tr.onclick = () => {
            searchBar.activateTarget("ingredients");
            selIngIdx = idx;
            Array.from(ingTb.children).forEach((rowEl) => {
              if (rowEl.dataset.idx != null) rowEl.classList.toggle("selected", rowEl.dataset.idx === String(idx));
            });
          };
          const amtInp = tr.querySelector(".rz-amt");
          let amtPreSnap = null;
          amtInp.onfocus = () => {
            searchBar.activateTarget("ingredients");
            amtPreSnap = captureRecipeSnap();
          };
          amtInp.oninput = (e) => {
            const v = parseNativeFloat(String(e.target.value ?? "").replace(",", "."));
            ing.grams = Number.isFinite(v) && v >= 0 ? v : 0;
            dirty = true;
            const enCell = tr.querySelector(".rz-en");
            if (enCell) enCell.textContent = calcEnergyText(ing);
          };
          amtInp.onchange = () => {
            if (amtPreSnap) {
              undoScope.push(amtPreSnap);
              amtPreSnap = captureRecipeSnap();
            }
          };
          ingTb.appendChild(tr);
        });
        if (qIng && ingMatched === 0) {
          const emptyTr = document.createElement("tr");
          emptyTr.className = "modal-search-empty-row";
          emptyTr.innerHTML = `<td colspan="${showPortionCol ? 5 : 4}">Tidak ada data yang cocok</td>`;
          ingTb.appendChild(emptyTr);
        }
        const activeTgt = searchBar.getActiveTarget();
        if (activeTgt === "recipes") searchBar.setCount(recMatched, recipes.length);
        else if (activeTgt === "ingredients") searchBar.setCount(ingMatched, allIngs.length);
      };

      let notesPreSnap = null;
      notesEl.onfocus = () => {
        notesPreSnap = captureRecipeSnap();
      };
      notesEl.oninput = () => {
        if (activeRec) {
          activeRec.notes = notesEl.value;
          dirty = true;
        }
      };
      notesEl.onchange = () => {
        if (notesPreSnap) {
          undoScope.push(notesPreSnap);
          notesPreSnap = captureRecipeSnap();
        }
      };
      let yieldPreSnap = null;
      yieldInp.onfocus = () => {
        yieldPreSnap = captureRecipeSnap();
      };
      yieldInp.oninput = () => {
        yieldText = String(yieldInp.value ?? "").replace(",", ".").replace(/[^0-9.]/g, "");
        dirty = true;
      };
      yieldInp.onchange = () => {
        if (yieldPreSnap) {
          undoScope.push(yieldPreSnap);
          yieldPreSnap = captureRecipeSnap();
        }
      };

      bd.querySelector("#rz-srch").onclick = () => {
        if (!recipes.length) return;
        openInputBoxModal({
          title: "Searching",
          prompt: "Please enter the food for searching",
          value: lastSearch,
          onOk: (q) => {
            const term = String(q ?? "").trim();
            if (!term) return;
            lastSearch = term;
            const qLow = term.toLowerCase();
            let found = -1;
            for (let i = selRecIdx + 1; i < recipes.length; i++) {
              const hay = `${recipes[i].code} ${recipes[i].name}`.toLowerCase();
              if (hay.includes(qLow)) {
                found = i;
                break;
              }
            }
            if (found >= 0) {
              confirmSaveIfDirty(() => loadRecipeAt(found));
            } else {
              openMessageModal({
                title: "Information",
                message: "No food found! Please try less letters, no capitals or different writing.",
                onClose: () => confirmSaveIfDirty(() => loadRecipeAt(0)),
              });
            }
          },
        });
      };

      bd.querySelector("#rz-add").onclick = () => {
        if (!activeRec) return;
        openFoodSelectModal({
          onPickFood: (h) => {
            if (h.code.startsWith("_") || h.code.startsWith("X") || h.code.startsWith("Y")) {
              openMessageModal({
                title: "Information",
                message: "It's not possible to integrate a recipe into a recipe or the amount of the recipe is more than 10000 g.",
              });
              return;
            }
            if (!(h.code in energyKjMap) && Number.isFinite(h.energyKcal)) {
              energyKjMap[h.code] = Math.max(0, h.energyKcal * KCAL_FACTOR);
            }
            const item = { grams: h.defaultPortionG > 0 ? h.defaultPortionG : 100, code: h.code, name: h.name, notes: "" };
            undoScope.record(() => {
              const insertAt = Math.max(0, Math.min(activeRec.ingredients.length, selIngIdx));
              activeRec.ingredients.splice(insertAt, 0, item);
              selIngIdx = insertAt;
              dirty = true;
              render();
            });
          },
        });
      };

      bd.querySelector("#rz-del").onclick = () => {
        if (activeRec?.ingredients[selIngIdx]) {
          undoScope.record(() => {
            activeRec.ingredients.splice(selIngIdx, 1);
            selIngIdx = Math.max(0, selIngIdx - 1);
            dirty = true;
            render();
          });
        }
      };

      bd.querySelector("#rz-portion").onclick = () => {
        const ing = activeRec?.ingredients?.[selIngIdx];
        if (!ing) return;
        openPortionsModal(0, {
          hideFrequency: false,
          foodCode: ing.code,
          onApplyGrams: (g, portionText) => {
            undoScope.record(() => {
              ing.grams = g;
              ing.notes = String(portionText || "");
              dirty = true;
              render();
            });
          },
        });
      };

      bd.querySelector("#rz-recalc").onclick = () => {
        confirmSaveIfDirty(() => {
          openMessageModal({
            title: "Recipe",
            message: "Do you want to recalculate the recipes?",
            buttons: [
              {
                label: "Yes",
                primary: true,
                onClick: async () => {
                  try {
                    const res = await invoke("recalculate_all_recipes_cmd", {
                      displayIndices: state.displayIndices,
                    });
                    await onDbChanged?.();
                    const ws = await invoke("get_recipes_workspace_cmd");
                    recipes = (ws.items || []).map((r) => ({
                      ...r,
                      ingredients: (r.ingredients || []).map((i) => ({ ...i })),
                      factorTexts: [...(r.factorTexts || [])],
                    }));
                    Object.assign(energyKjMap, ws.foodEnergyKj || {});
                    loadRecipeAt(selRecIdx);
                    if (res.hasErrors) {
                      openMessageModal({
                        title: "Information",
                        message: "Please check file rezfehler.txt for errors in the recipe database!",
                      });
                    }
                  } catch (err) {
                    openMessageModal({ title: "Error", message: String(err) });
                  }
                },
              },
              { label: "No" },
            ],
          });
        });
      };

      bd.querySelector("#rz-copy").onclick = () => {
        if (!activeRec) return;
        const ings = (activeRec.ingredients || []).filter((i) => Number(i.grams) > 0 && i.code);
        commitMutation((s) => {
          const rows = ings.map((i) => ({
            kind: "food",
            code: i.code,
            name: i.name,
            grams: Number(i.grams),
            portion: i.notes || "",
            gramsText: null,
            meal: "BREAKFAST",
          }));
          s.rows = padRows(rows);
          s.activeCell = { row: 0, col: s.showCodeCol ? 2 : 1 };
          s.selectionRange = null;
        });
        dirty = false;
        closeModal();
      };

      bd.querySelector("#rz-print").onclick = async () => {
        if (!activeRec) return;
        // Native TRezepte__Button2Click (0x50c9b8): recipe title, ingredients + col4 annotations, and Memo1 notes only
        const rtf = [`${RTF_A4_PREAMBLE}\\f0\\fs30\\b ${escRtf(activeRec.name)}\\fs24\\b0\\par\\par `];
        for (const i of activeRec.ingredients || []) {
          const noteSuffix = i.notes && i.notes.trim() ? ` (${escRtf(i.notes.trim())})` : "";
          rtf.push(`${escRtf(fmtGrams(i.grams))} g \\tab ${escRtf(i.name)}${noteSuffix}\\par `);
        }
        rtf.push("\\par ");
        if (notesEl.value && notesEl.value.trim()) {
          for (const nl of notesEl.value.split(/\r?\n/)) {
            if (nl.trim()) rtf.push(`${escRtf(nl.trim())}\\par `);
          }
        }
        rtf.push("}");
        await openRawRtf(rtf.join(""));
      };

      bd.querySelector("#rz-help").onclick = () => openHelpModal("contents", 18);
      bd.querySelector("#rz-cancel").onclick = () => confirmSaveIfDirty(() => closeModal());
      const closeX = bd.querySelector(".modal-close-x");
      if (closeX) {
        const cloneX = closeX.cloneNode(true);
        closeX.replaceWith(cloneX);
        cloneX.onclick = () => confirmSaveIfDirty(() => closeModal());
      }
      const origBdClick = bd.onclick;
      bd.onclick = (e) => {
        if (e.target === bd) {
          confirmSaveIfDirty(() => closeModal());
          return;
        }
        origBdClick?.(e);
      };
      const onEscKey = (e) => {
        if (e.key !== "Escape") return;
        if (document.getElementById("modal-root")?.lastElementChild !== bd) return;
        if (document.activeElement === searchBar.input && searchBar.getQuery()) {
          e.preventDefault();
          e.stopPropagation();
          searchBar.clear(true);
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        confirmSaveIfDirty(() => closeModal());
      };
      window.addEventListener("keydown", onEscKey, true);
      cleanupEsc = () => window.removeEventListener("keydown", onEscKey, true);
      bd.querySelector("#rz-save").onclick = () => saveCurrentRecipe(true);

      renderSchemes();
      renderRetention();
      render();
    },
  });
}

export async function saveRecordAsRecipe(onDbChanged) {
  if (!state.loaded) return;
  deleteEmptyLines();
  const ings = state.rows
    .filter((r) => r && r.kind === "food" && Number(r.grams) > 0)
    .map((r) => ({
      grams: Number(r.grams),
      code: String(r.code || ""),
      name: String(r.name || ""),
      notes: String(r.portion || ""),
    }));
  if (!ings.length) return;

  const tot = ings.reduce((a, b) => a + b.grams, 0);
  const hasNestedRecipe = ings.some(
    (i) => i.code.startsWith("_") || i.code.startsWith("X") || i.code.startsWith("Y")
  );
  if (hasNestedRecipe || tot > 99999.0) {
    openMessageModal({
      title: "Information",
      message:
        "It's not possible to integrate a recipe into a recipe or the amount of the recipe is more than 10000 g.",
    });
    return;
  }

  let existingRecipeNames;
  try {
    const allFoods = await invoke("get_all_foods_cmd");
    existingRecipeNames = new Set(
      allFoods
        .filter((f) => f.code?.startsWith("_"))
        .map((f) => String(f.name || "").trimEnd())
    );
  } catch (err) {
    openMessageModal({ title: "Error", message: String(err) });
    return;
  }

  const promptName = (initialVal = "") => {
    openInputBoxModal({
      title: "Adding a recipe",
      prompt: "Please enter the name of the recipe: ",
      value: initialVal,
      maxLength: 60,
      onOk: async (raw) => {
        const nm = String(raw ?? "").replace(/[\r\n\t]+/g, " ").trim().slice(0, 60);
        if (!nm) return;
        if (existingRecipeNames.has(nm)) {
          openMessageModal({
            title: "Information",
            message: "Recipe is already in with the same name in the dabase! Please change the name.",
            onClose: () => promptName(nm),
          });
          return;
        }
        try {
          await invoke("save_record_as_recipe_cmd", { name: nm, ingredients: ings });
          await onDbChanged?.();
        } catch (err) {
          const msg = String(err);
          if (msg.includes("same name in the dabase")) {
            existingRecipeNames.add(nm);
            openMessageModal({
              title: "Information",
              message: msg,
              onClose: () => promptName(nm),
            });
          } else {
            openMessageModal({ title: "Error", message: msg });
          }
        }
      },
    });
  };
  promptName("");
}

// Food > Save foods in a file / Import foods from file
export async function exportFoodsFile() {
  try {
    await invoke("export_foods_txt_cmd");
    openMessageModal({
      title: "Information",
      message: "Foods have been saved in the file lebensmittel.txt!",
    });
  } catch (err) {
    openMessageModal({ title: "Error", message: String(err) });
  }
}

export function importFoodsFile(onDbChanged) {
  openMessageModal({
    title: "Confirm",
    message: "Do you want to replace the current database with the foods from the file lebensmittel.txt?",
    buttons: [
      {
        label: "Yes",
        primary: true,
        onClick: async () => {
          document.body.style.cursor = "wait";
          try {
            await invoke("import_foods_txt_cmd");
            await onDbChanged?.();
            openMessageModal({
              title: "Information",
              message: "Foods have been imported from file lebensmittel.txt",
            });
          } catch (err) {
            const msg = String(err ?? "");
            const isInfo = msg === "File not found" || msg.includes("can not be imported");
            openMessageModal({
              title: isInfo ? "Information" : "Error",
              message: msg,
            });
          } finally {
            document.body.style.cursor = "";
          }
        },
      },
      { label: "No" },
    ],
  });
}

// B22. TBeschreibungen — Modification of nutrient description, headings and groups for energy values
export function openDescriptionsModal(onDbChanged) {
  if (!state.loaded) return;
  try {
    localStorage.removeItem("nsm1_comment_rules");
    localStorage.removeItem("nsm1_deficit_foods");
  } catch {}
  const occSplit = Number.isInteger(state.occupationCount) ? state.occupationCount : 31;
  const meta = Array.from({ length: 224 }, (_, i) => {
    const cur = state.meta[i];
    return cur
      ? { ...cur }
      : { index: i, name: "", short_name: "", unit: "", code: "", decimals: 0 };
  });
  const headings = Array.from({ length: 30 }, (_, i) => state.headings[i] || "");
  const MAX_ACT_ROWS = 99;
  const occSrc = state.activities.slice(0, occSplit);
  const sprSrc = state.activities.slice(occSplit);
  const occRows = Array.from({ length: MAX_ACT_ROWS }, (_, i) =>
    occSrc[i] ? { rate: String(occSrc[i][0]), label: occSrc[i][1] } : { rate: "", label: "" }
  );
  const sprRows = Array.from({ length: MAX_ACT_ROWS }, (_, i) =>
    sprSrc[i] ? { rate: String(sprSrc[i][0]), label: sprSrc[i][1] } : { rate: "", label: "" }
  );
  const deckungSections = (state.deckung || [])
    .map(([title, codes]) => ({
      title: String(title || "").trim(),
      codes: Array.isArray(codes) ? codes.map((c) => String(c || "").trim()).filter(Boolean).slice(0, 12) : [],
    }))
    .filter((s) => s.title);

  let tab = 0;
  let deficitNutIdx = meta[2]?.name?.trim()
    ? 2
    : (meta.find((m) => m.name.trim())?.index ?? 0);
  let deficitSelRow = 0;
  let deckFetchGen = 0;

  const findDeckungSection = (ni) => {
    const candidates = [meta[ni], state.meta[ni]].filter(Boolean);
    for (const m of candidates) {
      const nm = (m.name || "").trim().toLowerCase();
      const sh = (m.short_name || "").trim().toLowerCase();
      if (!nm && !sh) continue;
      for (const tier of [0, 1, 2]) {
        const hit = deckungSections.find((s) => {
          const t = s.title.toLowerCase();
          if (tier === 0) return t === nm || (sh && t === sh);
          if (tier === 1) return nm.startsWith(t);
          return nm.includes(t) || (sh && sh.includes(t));
        });
        if (hit) return hit;
      }
    }
    return null;
  };

  showModal({
    title: "Modification of nutrient description, headings and groups for energy values",
    width: "740px",
    helpTopic: 23,
    footerAlign: "between",
    bodyHtml: `
      <div class="tab-bar" id="be-tabs">
        <button type="button" class="active" data-t="0">Nutrients</button>
        <button type="button" data-t="1">Headings</button>
        <button type="button" data-t="2">Activities for energy requirement</button>
        <button type="button" data-t="3">Foods for deficit supply</button>
      </div>
      <div class="be-scroll" id="be-body"></div>`,
    buttons: [
      {
        id: "be-reset",
        label: "Reset",
        left: true,
        onClick: () => {
          openMessageModal({
            title: "Confirmation",
            message: "Do you want to get back the original settings?",
            buttons: [
              {
                label: "Yes",
                primary: true,
                onClick: async () => {
                  try {
                    await invoke("reset_sprache_cmd");
                    openMessageModal({
                      title: "Information",
                      message: "Please restart the program to reactivate the old settings!",
                      onClose: () => {
                        closeModal();
                        onDbChanged?.();
                      },
                    });
                  } catch (err) {
                    openMessageModal({ title: "Reset", message: String(err) });
                  }
                },
              },
              { label: "No" },
            ],
          });
        },
      },
      { label: "Help", onClick: () => openHelpModal("contents", 23) },
      { label: "Cancel", onClick: closeModal },
      {
        label: "OK",
        primary: true,
        onClick: () => {
          openMessageModal({
            title: "Confirmation",
            message: "Should changes be saved? To activate the changes please restart the program.",
            buttons: [
              {
                label: "Yes",
                primary: true,
                onClick: async () => {
                  try {
                    const cleanHeadings = headings.map((h) => h.trim()).filter(Boolean).slice(0, 30);
                    const cleanOcc = occRows
                      .filter((r) => r.label.trim())
                      .map((r) => [Math.max(0, parseInt(r.rate, 10) || 0), r.label.trim()]);
                    const cleanSpr = sprRows
                      .filter((r) => r.label.trim())
                      .map((r) => [Math.max(0, parseInt(r.rate, 10) || 0), r.label.trim()]);
                    const cleanDeckung = deckungSections
                      .map((s) => [s.title.trim(), s.codes.filter(Boolean).slice(0, 12)])
                      .filter(([t, codes]) => t && codes.length > 0);
                    await invoke("save_descriptions_cmd", {
                      meta,
                      headings: cleanHeadings,
                      occupations: cleanOcc,
                      sports: cleanSpr,
                      deckung: cleanDeckung,
                    });
                    try {
                      localStorage.removeItem("nsm1_comment_rules");
                      localStorage.removeItem("nsm1_deficit_foods");
                    } catch {}
                    closeModal();
                    await onDbChanged?.();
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
        },
      },
    ],
    onMount: (bd) => {
      const body = bd.querySelector("#be-body");
      const resetBtn = bd.querySelector("#be-reset");
      const render = async () => {
        bd.querySelectorAll("#be-tabs button").forEach((b) =>
          b.classList.toggle("active", parseInt(b.dataset.t, 10) === tab)
        );
        if (resetBtn) resetBtn.classList.toggle("hidden", tab === 3);

        if (tab === 0) {
          body.className = "be-scroll";
          body.innerHTML = `<table class="be-tbl">
            <colgroup><col style="width:58px"/><col style="width:210px"/><col style="width:190px"/><col style="width:68px"/><col style="width:110px"/></colgroup>
            <thead><tr><th class="num">Number</th><th>Name long</th><th>Name short</th><th>Unit</th><th class="num">Decimal points</th></tr></thead>
            <tbody>${meta.map((m) => `<tr>
              <td class="num">${m.index + 1}</td>
              <td class="be-edit-cell"><input data-i="${m.index}" data-k="name" value="${esc(m.name)}" /></td>
              <td class="be-edit-cell"><input data-i="${m.index}" data-k="short_name" value="${esc(m.short_name)}" /></td>
              <td class="be-edit-cell"><input data-i="${m.index}" data-k="unit" value="${esc(m.unit)}" /></td>
              <td class="be-edit-cell num"><input data-i="${m.index}" data-k="decimals" type="number" min="0" max="9" value="${m.decimals}" /></td>
            </tr>`).join("")}</tbody></table>`;
          body.querySelectorAll("input").forEach((inp) => {
            inp.oninput = () => {
              const m = meta[parseInt(inp.dataset.i, 10)];
              if (!m) return;
              if (inp.dataset.k === "decimals") {
                const n = parseInt(inp.value, 10);
                m.decimals = Number.isFinite(n) ? Math.max(0, Math.min(9, n)) : 0;
              } else {
                m[inp.dataset.k] = inp.value;
              }
            };
          });
        } else if (tab === 1) {
          body.className = "be-scroll";
          body.innerHTML = `<table class="be-tbl" style="width:320px">
            <colgroup><col style="width:42px"/><col/></colgroup>
            <tbody>${headings.map((h, i) => `<tr>
              <td class="num">${i + 1}</td>
              <td class="be-edit-cell"><input data-i="${i}" value="${esc(h)}" /></td>
            </tr>`).join("")}</tbody></table>`;
          body.querySelectorAll("input").forEach((inp) => {
            inp.oninput = () => { headings[parseInt(inp.dataset.i, 10)] = inp.value; };
          });
        } else if (tab === 2) {
          body.className = "be-scroll";
          body.innerHTML = `<table class="be-tbl be-tbl-acts">
            <colgroup><col/><col style="width:76px"/><col/><col style="width:76px"/></colgroup>
            <thead><tr><th>Activity</th><th class="num">kJ/(kg*h)</th><th>Sport</th><th class="num">kJ/(kg*h)</th></tr></thead>
            <tbody>${Array.from({ length: MAX_ACT_ROWS }, (_, i) => `<tr>
              <td class="be-edit-cell"><input data-side="occ" data-i="${i}" data-k="label" value="${esc(occRows[i].label)}" /></td>
              <td class="be-edit-cell num"><input data-side="occ" data-i="${i}" data-k="rate" type="number" min="0" value="${esc(occRows[i].rate)}" /></td>
              <td class="be-edit-cell"><input data-side="spr" data-i="${i}" data-k="label" value="${esc(sprRows[i].label)}" /></td>
              <td class="be-edit-cell num"><input data-side="spr" data-i="${i}" data-k="rate" type="number" min="0" value="${esc(sprRows[i].rate)}" /></td>
            </tr>`).join("")}</tbody></table>`;
          body.querySelectorAll("input").forEach((inp) => {
            inp.oninput = () => {
              const row = (inp.dataset.side === "occ" ? occRows : sprRows)[parseInt(inp.dataset.i, 10)];
              if (row) row[inp.dataset.k] = inp.value;
            };
          });
        } else {
          body.className = "";
          const validNutrients = meta.filter((m) => m.name.trim());
          if (!validNutrients.some((m) => m.index === deficitNutIdx)) {
            deficitNutIdx = validNutrients[0]?.index ?? 0;
          }
          const curMeta = meta[deficitNutIdx] || { unit: "" };
          const sec = findDeckungSection(deficitNutIdx);
          const codes = (sec?.codes || []).slice(0, 12);
          const gen = ++deckFetchGen;
          let items = [];
          if (codes.length) {
            try {
              items = await invoke("get_deckung_details_cmd", {
                codes,
                nutrientIndex: deficitNutIdx,
                kcal: Boolean(state.kcal),
              });
            } catch {
              items = [];
            }
          }
          if (gen !== deckFetchGen || tab !== 3) return;
          body.innerHTML = `
            <div style="padding:8px">
              <div style="font-size:12px;font-weight:600;margin-bottom:6px">Foods for compensation of nutrient deficits</div>
              <div class="dlg-split" style="align-items:flex-start;gap:10px">
                <div class="field" style="width:170px;flex-shrink:0">
                  <label>Nutrient</label>
                  <select id="df-nut">${validNutrients.map((m) => `<option value="${m.index}" ${m.index === deficitNutIdx ? "selected" : ""}>${esc(m.name)}</option>`).join("")}</select>
                </div>
                <div class="be-scroll" style="flex:1;height:318px">
                  <table class="be-tbl">
                    <colgroup><col style="width:30px"/><col/><col style="width:64px"/><col style="width:76px"/></colgroup>
                    <thead><tr><th class="num"></th><th>Food</th><th class="num">${esc(unitEnergyLabel())}</th><th class="num">${esc(curMeta.unit || "-")}</th></tr></thead>
                    <tbody id="df-tb">${Array.from({ length: 12 }, (_, r) => {
                      const it = items[r];
                      const eTxt = it ? String(f32RoundHalfEven(it.energyPer100g, 0)) : "";
                      const nTxt = it ? (Number(it.nutrientPer100g) >= 0 ? f32RoundHalfEven(it.nutrientPer100g, 1) : "-") : "";
                      return `<tr class="${r === deficitSelRow ? "selected" : ""}" data-r="${r}" style="cursor:pointer">
                        <td class="num">${r + 1}</td>
                        <td>${it ? esc(it.name) : ""}</td>
                        <td class="num">${esc(eTxt)}</td>
                        <td class="num">${esc(nTxt)}</td>
                      </tr>`;
                    }).join("")}</tbody>
                  </table>
                </div>
                <fieldset class="dlg-groupbox" style="width:94px;flex-shrink:0">
                  <legend>Food</legend>
                  <button type="button" id="df-add">Add</button>
                  <button type="button" id="df-del">Delete</button>
                </fieldset>
              </div>
            </div>`;
          body.querySelector("#df-nut").onchange = (e) => {
            deficitNutIdx = parseInt(e.target.value, 10) || 0;
            deficitSelRow = 0;
            render();
          };
          body.querySelectorAll("#df-tb tr[data-r]").forEach((tr) => {
            tr.onclick = () => {
              deficitSelRow = parseInt(tr.dataset.r, 10);
              body.querySelectorAll("#df-tb tr[data-r]").forEach((row) =>
                row.classList.toggle("selected", parseInt(row.dataset.r, 10) === deficitSelRow)
              );
            };
          });
          const insertFoodCode = (code) => {
            let targetSec = findDeckungSection(deficitNutIdx);
            if (!targetSec) {
              const title = meta[deficitNutIdx]?.name?.trim();
              if (!title) return;
              targetSec = { title, codes: [] };
              deckungSections.push(targetSec);
            }
            if (deficitSelRow < targetSec.codes.length) {
              targetSec.codes.splice(deficitSelRow, 0, code);
            } else {
              targetSec.codes.push(code);
              deficitSelRow = Math.min(11, targetSec.codes.length - 1);
            }
            if (targetSec.codes.length > 12) targetSec.codes.length = 12;
            render();
          };
          body.querySelector("#df-add").onclick = () => {
            openInputBoxModal({
              title: "Adding food",
              prompt: "Please enter part of the food name",
              onOk: async (q) => {
                const query = String(q || "").trim();
                let hits = [];
                try {
                  hits = await invoke("search_foods_advanced_cmd", {
                    query,
                    groupPrefixes: [],
                    criteria: [],
                    useNormalPortion: false,
                    kcal: Boolean(state.kcal),
                    tolerancePct: 10.0,
                    sortByGroup: false,
                    displayIndices: [],
                    sortMode: "none",
                    limit: 200,
                  });
                } catch (err) {
                  openMessageModal({ title: "Adding food", message: String(err) });
                  return;
                }
                if (!hits.length) {
                  openMessageModal({
                    title: "Information",
                    message: "No food found! Please try less letters, no capitals or different writing.",
                  });
                  return;
                }
                if (hits.length === 1) {
                  insertFoodCode(hits[0].code);
                  return;
                }
                openFoodSelectModal({
                  initialQuery: query,
                  preloadedHits: hits,
                  onPickFood: (h) => {
                    if (h?.code) insertFoodCode(h.code);
                  },
                });
              },
            });
          };
          body.querySelector("#df-del").onclick = () => {
            const targetSec = findDeckungSection(deficitNutIdx);
            if (targetSec && deficitSelRow < targetSec.codes.length) {
              targetSec.codes.splice(deficitSelRow, 1);
              render();
            }
          };
        }
      };
      bd.querySelectorAll("#be-tabs button").forEach((b) => {
        b.onclick = () => {
          tab = parseInt(b.dataset.t, 10);
          render();
        };
      });
      render();
    },
  });
}

// B23. TFKonvert — Import of data from a previous version of NutriSurvey
export function openImportPreviousModal(onDbChanged) {
  let srcDir = "";
  const sp634 = "The selected directory doesn't contain an old version of NutriSurvey or is identical with the new version of NutriSurvey!";
  showModal({
    title: "FKonvert",
    width: "551px",
    helpTopic: 24,
    bodyHtml: `
      <div style="text-align:center;font-weight:600;font-size:12px;line-height:1.45;margin-bottom:10px">
        Please select the directory of the old NutriSurvey version<br/>
        and select then the things which should be imported
      </div>
      <div class="dlg-split" style="align-items:flex-start">
        <div class="dlg-col" style="width:220px">
          <button type="button" id="fk-browse">Select folder...</button>
          <div id="fk-dir" style="font-size:11.5px;color:var(--muted);word-break:break-all;margin-top:4px">No directory selected</div>
        </div>
        <div class="dlg-col" style="flex:1">
          <label class="dlg-radio"><input type="checkbox" id="fk-foods" /> Foods and recipes</label>
          <label class="dlg-radio"><input type="checkbox" id="fk-def" /> Foods for deficit supply</label>
          <label class="dlg-radio"><input type="checkbox" id="fk-rcd" /> Recommendation files</label>
          <label class="dlg-radio"><input type="checkbox" id="fk-ffq" /> Food Frequency</label>
        </div>
      </div>`,
    buttons: [
      { label: "Help", onClick: () => openHelpModal("contents", 24) },
      { label: "Cancel", onClick: closeModal },
      { label: "OK", primary: true, onClick: async (bd) => {
        const importFoods = bd.querySelector("#fk-foods").checked;
        const importDef = bd.querySelector("#fk-def").checked;
        const importRcd = bd.querySelector("#fk-rcd").checked;
        const importFfq = bd.querySelector("#fk-ffq").checked;
        if (!importFoods && !importDef && !importRcd && !importFfq) {
          openMessageModal({ title: "Information", message: "Please make first a selection" });
          return;
        }
        if (!srcDir) {
          openMessageModal({ title: "Information", message: sp634 });
          return;
        }
        try {
          await invoke("import_previous_version_cmd", { srcDir, importFoods, importDef, importRcd, importFfq });
          closeModal();
          await onDbChanged?.();
        } catch (err) {
          openMessageModal({ title: "Information", message: String(err) });
        }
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

// B24 + B25. Tanth_cf -> TGrafikanthro — Individual anthropometric assessment (NCHS 1977)
export async function openAnthroModal() {
  let children = [];
  try {
    children = await invoke("load_anthro_children_cmd");
  } catch (err) {
    openMessageModal({ title: "Anthropometry", message: String(err) });
    return;
  }

  const normalizeChildDate = (s) => {
    const m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/.exec(String(s || "").trim());
    if (!m) return String(s || "").trim();
    const yrRaw = parseInt(m[3], 10);
    const y = m[3].length <= 2 ? (yrRaw < 50 ? 2000 + yrRaw : 1900 + yrRaw) : yrRaw;
    return `${m[1].padStart(2, "0")}/${m[2].padStart(2, "0")}/${y}`;
  };
  const fmtDate = (d) => {
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    return `${dd}/${mm}/${d.getFullYear()}`;
  };
  const today = new Date();
  const dob4Y = new Date(today.getFullYear() - 4, today.getMonth(), today.getDate());
  const makeDefaultChild = () => ({
    name: "",
    sex: "girl",
    birthdate: fmtDate(dob4Y),
    info: "",
    visits: [{ date: fmtDate(today), weightKg: 16, heightCm: 102 }],
  });
  const cloneChild = (c) => ({
    name: c.name || "",
    sex: c.sex || "girl",
    birthdate: normalizeChildDate(c.birthdate || ""),
    info: c.info || "",
    visits: (c.visits || []).map((v) => ({
      date: normalizeChildDate(v.date || ""),
      weightKg: Number(v.weightKg) || 0,
      heightCm: Number(v.heightCm) || 0,
    })),
  });
  const splitChildName = (raw) => {
    const s = String(raw || "").trim();
    if (!s) return ["", ""];
    if (s.includes(",")) {
      const [a, ...rest] = s.split(",");
      return [a.trim(), rest.join(",").trim()];
    }
    const sp = s.indexOf(" ");
    return sp >= 0 ? [s.slice(0, sp).trim(), s.slice(sp + 1).trim()] : [s, ""];
  };
  const joinChildName = (fam, fst) => [String(fam || "").trim(), String(fst || "").trim()].filter(Boolean).join(" ");
  const parseDmy = (s) => {
    const m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/.exec(String(s || "").trim());
    if (!m) return null;
    const d = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10);
    const yrRaw = parseInt(m[3], 10);
    const y = m[3].length <= 2 ? (yrRaw < 50 ? 2000 + yrRaw : 1900 + yrRaw) : yrRaw;
    if (d < 1 || d > 31 || mo < 1 || mo > 12 || y < 1900) return null;
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return dt.getTime();
  };
  const calcAgeDays = (dob, exam) => {
    const a = parseDmy(dob);
    const b = parseDmy(exam);
    if (a == null || b == null) return null;
    return Math.round((b - a) / 86400000);
  };
  const sortVisitsByDate = (visList) => {
    visList.sort((a, b) => {
      const ta = parseDmy(a.date);
      const tb = parseDmy(b.date);
      if (ta == null && tb == null) return 0;
      if (ta == null) return 1;
      if (tb == null) return -1;
      return ta - tb;
    });
  };
  const fmtGridNum = (v) => {
    if (v == null || !Number.isFinite(Number(v)) || Number(v) <= 0) return "";
    return f32RoundHalfEven(v, 1).replace(/\.0$/, "");
  };
  const hasVisitData = (v) => Boolean(String(v?.date || "").trim()) && (Number(v.weightKg) > 0 || Number(v.heightCm) > 0);
  const labelColorStyle = (z) => {
    if (z == null || Math.abs(z) >= 98.0) return { text: "NA", bg: "#F0F032", fg: "#000000", isNa: true };
    const az = Math.abs(z);
    if (az < 1.0) return { text: f32RoundHalfEven(z, 2), bg: "#008000", fg: "#FFFFFF", isNa: false };
    if (az < 2.0) return { text: f32RoundHalfEven(z, 2), bg: "#FEB325", fg: "#000000", isNa: false };
    return { text: f32RoundHalfEven(z, 2), bg: "#FF0000", fg: "#FFFFFF", isNa: false };
  };

  let cIdx = -1; // Native FormCreate/FormActivate: no subject selected initially
  let draftChild = makeDefaultChild();
  let vIdx = 0;
  let dirty = false;
  let closingNow = false;
  let attemptClose = closeModal;
  const activeChild = () => draftChild;

  showModal({
    title: "Individual anthropometric assessment",
    width: "1040px",
    helpTopic: 25,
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
      <div class="dlg-split" style="align-items:flex-start;gap:12px">
        <div class="dlg-col" style="flex:1 1 484px;min-width:260px">
          <div class="flex-row" style="justify-content:space-between">
            <div class="field"><label>Date of Birth</label><input id="an-dob" type="text" placeholder="dd/mm/yyyy" style="width:110px" /></div>
            <div class="dlg-col" style="gap:4px">
              <label class="dlg-radio"><input type="radio" name="an-sex" value="girl" /> Girl</label>
              <label class="dlg-radio"><input type="radio" name="an-sex" value="boy" /> Boy</label>
            </div>
          </div>
          <div class="an-scroll"><table id="an-tbl">
            <colgroup>
              <col style="width:86px"/><col style="width:60px"/><col style="width:92px"/>
              <col style="width:50px"/><col style="width:50px"/><col style="width:50px"/>
              <col style="width:42px"/><col style="width:42px"/>
            </colgroup>
            <thead><tr>
              <th>Examination date</th>
              <th class="num">Weight (kg)</th>
              <th class="num">Length/ Height (cm)</th>
              <th class="num">WAZ</th>
              <th class="num">HAZ</th>
              <th class="num">WHZ</th>
              <th class="num">BMI</th>
              <th class="num">BMIZ</th>
            </tr></thead>
            <tbody id="an-pg"></tbody>
          </table></div>
        </div>
        <div class="dlg-col" style="flex:0 1 504px;min-width:494px;max-width:100%">
          <div class="dlg-split" style="align-items:flex-start;gap:8px">
            <div class="dlg-col" style="flex:1;min-width:0">
              <div class="dlg-split" style="gap:8px">
                <div class="field" style="flex:1"><label>Family name</label><input id="an-family" type="text" /></div>
                <div class="field" style="flex:1"><label>First name</label><input id="an-first" type="text" /></div>
              </div>
              <div class="field"><label>Additional Information</label><textarea id="an-info" rows="3"></textarea></div>
            </div>
            <div class="dlg-col" style="width:168px;flex-shrink:0">
              <label style="font-size:11.5px;color:var(--muted)">Please select a child</label>
              <div class="cn-list" id="an-list" style="min-height:112px;height:112px"></div>
            </div>
          </div>
          <fieldset class="dlg-groupbox">
            <legend>Result</legend>
            <div class="an-res-grid">
              <span></span>
              <span style="text-align:center">Percentile</span>
              <span></span>
              <span class="num">% of median</span>
              <span class="num">Z-score</span>
              <span></span>

              <span>Weight-for-Age</span>
              <div class="anthro-track"><div class="anthro-diamond hidden" id="mk-w"></div></div>
              <span class="anthro-pct-num" id="pct-w"></span>
              <span class="anthro-val-aqua" id="pm-w"></span>
              <span class="anthro-z-badge" id="zs-w"></span>
              <span class="anthro-status" id="st-w"></span>

              <span>Height-for-Age</span>
              <div class="anthro-track"><div class="anthro-diamond hidden" id="mk-h"></div></div>
              <span class="anthro-pct-num" id="pct-h"></span>
              <span class="anthro-val-aqua" id="pm-h"></span>
              <span class="anthro-z-badge" id="zs-h"></span>
              <span class="anthro-status" id="st-h"></span>

              <span>Weight-for-Height</span>
              <div class="anthro-track"><div class="anthro-diamond hidden" id="mk-wh"></div></div>
              <span class="anthro-pct-num" id="pct-wh"></span>
              <span class="anthro-val-aqua" id="pm-wh"></span>
              <span class="anthro-z-badge" id="zs-wh"></span>
              <span class="anthro-status" id="st-wh"></span>

              <span></span>
              <div class="anthro-scale"><span>0</span><span>25</span><span>50</span><span>75</span><span>100</span></div>
              <span></span>
              <span></span>
              <span class="anthro-val-aqua" id="an-mos"></span>
              <span>Months</span>
            </div>
          </fieldset>
          <div class="flex-row" style="gap:8px">
            <button type="button" id="an-c1" style="flex:1">Charts one time point</button>
            <button type="button" id="an-c2" style="flex:1">Charts anthropometric development</button>
          </div>
        </div>
      </div>`,
    buttons: [
      { label: "Help", onClick: () => openHelpModal("contents", 25) },
      { label: "Close", primary: true, onClick: () => attemptClose() },
    ],
    onMount: (bd) => {
      const saveBtn = bd.querySelector("#an-save");
      const titleSpan = bd.querySelector(".modal-header span");
      const setDirty = (val) => {
        dirty = Boolean(val);
        saveBtn.disabled = !dirty;
      };
      const markDirty = () => setDirty(true);

      const computeVisitMetrics = async (ch, vis) => {
        const ageDays = calcAgeDays(ch.birthdate, vis?.date);
        const w = Number(vis?.weightKg) || 0;
        const h = Number(vis?.heightCm) || 0;
        if (ageDays == null || ageDays < 0 || (w <= 0 && h <= 0)) return null;
        try {
          return await invoke("compute_anthro_cmd", {
            sex: ch.sex.toLowerCase().startsWith("b") || ch.sex === "m" ? "m" : "w",
            ageDays,
            weightKg: w,
            heightCm: h,
            useNchs: true,
          });
        } catch {
          return null;
        }
      };

      const renderResultPanel = (curRes) => {
        const setRow = (sfx, pct, pm, z, statusLbl) => {
          const st = labelColorStyle(z);
          const mkEl = bd.querySelector(`#mk-${sfx}`);
          const pctEl = bd.querySelector(`#pct-${sfx}`);
          const pmEl = bd.querySelector(`#pm-${sfx}`);
          const zsEl = bd.querySelector(`#zs-${sfx}`);
          const stEl = bd.querySelector(`#st-${sfx}`);
          if (st.isNa || pct == null) {
            mkEl.classList.add("hidden");
            pctEl.textContent = "";
            pmEl.textContent = "";
          } else {
            const pClamped = Math.max(0, Math.min(100, pct));
            mkEl.classList.remove("hidden");
            mkEl.style.left = `${pClamped.toFixed(1)}%`;
            pctEl.textContent = f32RoundHalfEven(pClamped, 0);
            pmEl.textContent = pm != null ? f32RoundHalfEven(pm, 0) : "";
          }
          zsEl.textContent = st.text;
          zsEl.style.backgroundColor = st.bg;
          zsEl.style.color = st.fg;
          stEl.textContent = z != null && z < -2.0 ? statusLbl : "";
        };
        setRow("w", curRes?.wPct, curRes?.wPctMed, curRes?.waz, "underweight");
        setRow("h", curRes?.hPct, curRes?.hPctMed, curRes?.haz, "stunted");
        setRow("wh", curRes?.whPct, curRes?.whPctMed, curRes?.whz, "wasted");
        const mosEl = bd.querySelector("#an-mos");
        mosEl.textContent = curRes && curRes.ageMonths >= 0 ? f32RoundHalfEven(curRes.ageMonths, 2) : "";
      };

      const refreshComputedOnly = async () => {
        const ch = activeChild();
        const pg = bd.querySelector("#an-pg");
        const results = await Promise.all(ch.visits.map((v) => computeVisitMetrics(ch, v)));
        const fmtZGrid = (z) => (z != null && Math.abs(z) < 20.0 ? f32RoundHalfEven(z, 3) : "");
        ch.visits.forEach((_, idx) => {
          const tr = pg.children[idx];
          if (!tr) return;
          tr.classList.toggle("selected", idx === vIdx);
          const r = results[idx];
          if (tr.children.length >= 8) {
            tr.children[3].textContent = fmtZGrid(r?.waz);
            tr.children[4].textContent = fmtZGrid(r?.haz);
            tr.children[5].textContent = fmtZGrid(r?.whz);
            tr.children[6].textContent = r && r.bmi > 0 ? f32RoundHalfEven(r.bmi, 1) : "";
            tr.children[7].textContent = ""; // Native 'N' mode leaves BMIZ blank
          }
        });
        renderResultPanel(results[vIdx] || null);
      };

      const renderListAndHeader = () => {
        const savedName = cIdx >= 0 && children[cIdx] ? children[cIdx].name : "";
        titleSpan.textContent = savedName ? `Individual anthropometric assessment: ${savedName}` : "Individual anthropometric assessment";
        const listEl = bd.querySelector("#an-list");
        listEl.innerHTML = "";
        children.forEach((c, idx) => {
          const d = document.createElement("div");
          d.className = "cn-item" + (idx === cIdx ? " selected" : "");
          d.innerHTML = `<span>${esc(c.name || "(Unnamed)")}</span>`;
          d.onclick = () => {
            if (idx === cIdx && !dirty) return;
            guardDirty(() => {
              cIdx = idx;
              draftChild = cloneChild(children[idx]);
              vIdx = 0;
              setDirty(false);
              render();
            });
          };
          listEl.appendChild(d);
        });
      };

      const renderGridAndResult = async () => {
        const ch = activeChild();
        const pg = bd.querySelector("#an-pg");
        pg.innerHTML = "";
        const results = await Promise.all(ch.visits.map((v) => computeVisitMetrics(ch, v)));
        const fmtZGrid = (z) => (z != null && Math.abs(z) < 20.0 ? f32RoundHalfEven(z, 3) : "");
        ch.visits.forEach((v, idx) => {
          const r = results[idx];
          const tr = document.createElement("tr");
          if (idx === vIdx) tr.classList.add("selected");
          tr.innerHTML = `
            <td class="an-edit-cell"><input type="text" value="${esc(v.date)}" /></td>
            <td class="an-edit-cell num"><input type="text" style="text-align:right" value="${esc(fmtGridNum(v.weightKg))}" /></td>
            <td class="an-edit-cell num"><input type="text" style="text-align:right" value="${esc(fmtGridNum(v.heightCm))}" /></td>
            <td class="num">${fmtZGrid(r?.waz)}</td>
            <td class="num">${fmtZGrid(r?.haz)}</td>
            <td class="num">${fmtZGrid(r?.whz)}</td>
            <td class="num">${r && r.bmi > 0 ? f32RoundHalfEven(r.bmi, 1) : ""}</td>
            <td class="num"></td>`;
          tr.onclick = () => {
            if (vIdx !== idx) {
              vIdx = idx;
              refreshComputedOnly();
            }
          };
          tr.oncontextmenu = (e) => {
            e.preventDefault();
            vIdx = idx;
            refreshComputedOnly();
            const cm = document.getElementById("context-menu");
            if (!cm) return;
            cm.innerHTML = "";
            cm.style.zIndex = "500";
            const btn = document.createElement("button");
            btn.className = "popup-item";
            btn.textContent = "Delete Row";
            btn.onclick = () => {
              cm.classList.add("hidden");
              bd.querySelector("#an-delr").click();
            };
            cm.appendChild(btn);
            cm.classList.remove("hidden");
            cm.style.left = `${Math.min(e.clientX, window.innerWidth - 150)}px`;
            cm.style.top = `${Math.min(e.clientY, window.innerHeight - 60)}px`;
          };
          const inps = tr.querySelectorAll("input");
          inps[0].oninput = () => { v.date = inps[0].value; markDirty(); };
          inps[0].onchange = () => {
            v.date = normalizeChildDate(inps[0].value);
            inps[0].value = v.date;
            markDirty();
            refreshComputedOnly();
          };
          inps[1].oninput = () => {
            const p = parseNativeFloat(inps[1].value);
            v.weightKg = Number.isFinite(p) ? p : 0;
            markDirty();
          };
          inps[1].onchange = () => {
            const p = parseNativeFloat(inps[1].value);
            v.weightKg = Number.isFinite(p) && p > 0 ? p : 0;
            inps[1].value = fmtGridNum(v.weightKg);
            markDirty();
            refreshComputedOnly();
          };
          inps[2].oninput = () => {
            const p = parseNativeFloat(inps[2].value);
            v.heightCm = Number.isFinite(p) ? p : 0;
            markDirty();
          };
          inps[2].onchange = () => {
            const p = parseNativeFloat(inps[2].value);
            v.heightCm = Number.isFinite(p) && p > 0 ? p : 0;
            inps[2].value = fmtGridNum(v.heightCm);
            markDirty();
            refreshComputedOnly();
          };
          inps.forEach((inp) => {
            inp.onkeydown = (ev) => {
              if (ev.key === "Enter") {
                ev.preventDefault();
                inp.dispatchEvent(new Event("change"));
              }
            };
          });
          pg.appendChild(tr);
        });
        renderResultPanel(results[vIdx] || null);
      };

      const render = async () => {
        renderListAndHeader();
        const ch = activeChild();
        bd.querySelector("#an-dob").value = ch.birthdate || "";
        const [fam, fst] = splitChildName(ch.name);
        bd.querySelector("#an-family").value = fam;
        bd.querySelector("#an-first").value = fst;
        bd.querySelector("#an-info").value = ch.info || "";
        const isBoy = ch.sex.toLowerCase().startsWith("b") || ch.sex === "m";
        bd.querySelector(`input[name="an-sex"][value="${isBoy ? "boy" : "girl"}"]`).checked = true;
        await renderGridAndResult();
      };

      const performSave = (onSaved) => {
        const ch = activeChild();
        const famInput = bd.querySelector("#an-family").value.trim();
        const fstInput = bd.querySelector("#an-first").value.trim();
        const commitSave = async (famVal, fstVal) => {
          const fullName = joinChildName(famVal, fstVal);
          if (!fullName) return;
          const cleanChild = cloneChild(ch);
          cleanChild.name = fullName;
          cleanChild.visits = cleanChild.visits.filter(hasVisitData);
          sortVisitsByDate(cleanChild.visits);
          const nextList = cIdx >= 0 ? children.map((c, i) => (i === cIdx ? cleanChild : cloneChild(c))) : [...children.map(cloneChild), cleanChild];
          const savedIdx = cIdx >= 0 ? cIdx : nextList.length - 1;
          try {
            await invoke("save_anthro_children_cmd", { children: nextList });
            children = nextList;
            cIdx = savedIdx;
            draftChild = cloneChild(children[cIdx]);
            vIdx = Math.min(vIdx, Math.max(0, cleanChild.visits.length - 1));
            setDirty(false);
            await render();
            onSaved?.();
          } catch (err) {
            openMessageModal({ title: "Save Error", message: String(err) });
          }
        };
        if (!famInput && !fstInput) {
          openInputBoxModal({
            title: "Anthropometry",
            prompt: "Please enter a name for saving the data of the subject",
            value: "",
            onOk: async (entered) => {
              const nm = String(entered || "").trim();
              if (!nm) return;
              const [f0, f1] = splitChildName(nm);
              bd.querySelector("#an-family").value = f0;
              bd.querySelector("#an-first").value = f1;
              await commitSave(f0, f1);
            },
          });
          return;
        }
        commitSave(famInput, fstInput);
      };

      const guardDirty = (onProceed) => {
        if (!dirty) {
          onProceed();
          return;
        }
        openMessageModal({
          title: "Confirm",
          message: "Data not saved. Should it be saved?",
          buttons: [
            { label: "Yes", primary: true, onClick: () => performSave(onProceed) },
            { label: "No", onClick: () => { setDirty(false); onProceed(); } },
            { label: "Cancel" },
          ],
        });
      };

      attemptClose = () => {
        if (closingNow) return;
        guardDirty(() => {
          closingNow = true;
          closeModal();
        });
      };

      bd.addEventListener("click", (e) => {
        document.getElementById("context-menu")?.classList.add("hidden");
        if (e.target === bd || e.target.closest(".modal-close-x")) {
          e.preventDefault();
          e.stopImmediatePropagation();
          attemptClose();
        }
      }, true);
      const onKeyDown = (e) => {
        if (e.key !== "Escape") return;
        if (document.getElementById("modal-root")?.lastElementChild !== bd) return;
        const cm = document.getElementById("context-menu");
        if (cm && !cm.classList.contains("hidden")) {
          cm.classList.add("hidden");
          e.stopImmediatePropagation();
          return;
        }
        e.preventDefault();
        e.stopImmediatePropagation();
        attemptClose();
      };
      window.addEventListener("keydown", onKeyDown, true);
      const prevOnClose = bd._onClose;
      bd._onClose = () => {
        window.removeEventListener("keydown", onKeyDown, true);
        document.getElementById("context-menu")?.classList.add("hidden");
        prevOnClose?.();
      };

      bd.querySelector("#an-dob").oninput = (e) => { activeChild().birthdate = e.target.value; markDirty(); };
      bd.querySelector("#an-dob").onchange = (e) => {
        const nd = normalizeChildDate(e.target.value);
        activeChild().birthdate = nd;
        e.target.value = nd;
        markDirty();
        refreshComputedOnly();
      };
      const syncChildName = (refreshHeader = false) => {
        const fam = bd.querySelector("#an-family").value;
        const fst = bd.querySelector("#an-first").value;
        activeChild().name = joinChildName(fam, fst);
        markDirty();
        if (refreshHeader) renderListAndHeader();
      };
      bd.querySelector("#an-family").oninput = () => syncChildName(false);
      bd.querySelector("#an-family").onchange = () => syncChildName(true);
      bd.querySelector("#an-first").oninput = () => syncChildName(false);
      bd.querySelector("#an-first").onchange = () => syncChildName(true);
      bd.querySelector("#an-info").oninput = (e) => { activeChild().info = e.target.value; markDirty(); };
      bd.querySelectorAll('input[name="an-sex"]').forEach((r) => {
        r.onchange = () => { activeChild().sex = r.value; markDirty(); refreshComputedOnly(); };
      });
      bd.querySelector("#an-new").onclick = () => {
        guardDirty(() => {
          cIdx = -1;
          draftChild = makeDefaultChild();
          vIdx = 0;
          setDirty(false);
          render();
        });
      };
      bd.querySelector("#an-save").onclick = () => performSave();
      bd.querySelector("#an-ins").onclick = () => {
        const ch = activeChild();
        const insAt = Math.max(0, Math.min(vIdx, ch.visits.length));
        ch.visits.splice(insAt, 0, { date: "", weightKg: 0, heightCm: 0 });
        vIdx = insAt;
        markDirty();
        renderGridAndResult();
      };
      bd.querySelector("#an-delr").onclick = () => {
        const ch = activeChild();
        if (!ch.visits.length || vIdx < 0 || vIdx >= ch.visits.length) return;
        ch.visits.splice(vIdx, 1);
        vIdx = Math.max(0, Math.min(vIdx, ch.visits.length - 1));
        markDirty();
        renderGridAndResult();
      };
      bd.querySelector("#an-dels").onclick = () => {
        if (cIdx < 0 || !children[cIdx]) {
          openMessageModal({ title: "Information", message: "Please select first a name in the list" });
          return;
        }
        const delIdx = cIdx;
        const delName = children[delIdx].name || "(Unnamed)";
        openMessageModal({
          title: "Confirm",
          message: `Should ${delName} be deleted?`,
          buttons: [
            {
              label: "Yes",
              primary: true,
              onClick: async () => {
                const nextList = children.filter((_, idx) => idx !== delIdx);
                try {
                  await invoke("save_anthro_children_cmd", { children: nextList });
                  children = nextList;
                  cIdx = -1;
                  draftChild = makeDefaultChild();
                  vIdx = 0;
                  setDirty(false);
                  await render();
                } catch (err) {
                  openMessageModal({ title: "Delete Error", message: String(err) });
                }
              },
            },
            { label: "No" },
          ],
        });
      };
      bd.querySelector("#an-print").onclick = async () => {
        const ch = activeChild();
        const isBoy = ch.sex.toLowerCase().startsWith("b") || ch.sex === "m";
        const sexTxt = isBoy ? "Boy" : "Girl";
        const [fam, fst] = splitChildName(ch.name);
        const validVis = (ch.visits || []).filter(hasVisitData).map((v) => ({ ...v, date: normalizeChildDate(v.date) }));
        sortVisitsByDate(validVis);
        const results = await Promise.all(validVis.map((v) => computeVisitMetrics(ch, v)));
        const fmtComma = (s) => String(s ?? "").replace(".", ",");
        const fmtZPrint = (z) => (z != null && Math.abs(z) < 20.0 ? fmtComma(f32RoundHalfEven(z, 3)) : "");
        const infoClean = (ch.info || "").replace(/\r?\n/g, " ").trim();
        const rtf = [
          `${RTF_A4_TUR_PREAMBLE}\\pard\\f0\\fs30\\b Individual anthropometric assessment\\b0\\fs24\\par \\par \\tql\\tx3000 `,
          `First name: \\tab ${escRtf(fst)}\\par `,
          `Family name: \\tab ${escRtf(fam)} \\par `,
          `Date of Birth: \\tab ${escRtf(normalizeChildDate(ch.birthdate || ""))}\\par `,
          ...(infoClean ? [`Additional Information: \\tab ${escRtf(infoClean)}\\par `] : []),
          `${sexTxt}\\par\\par\\pard `,
          `\\f0\\fs26\\b Result:\\b0\\fs24\\par\\par `,
          `\\tqc\\tx2300\\tqc\\tx3700\\tqc\\tx4800\\tqc\\tx5800\\tqc\\tx6800\\tqc\\tx7800\\tqc\\tx8800 `,
          `Examination date\\tab Weight (kg)\\tab Length/ Height (cm)\\tab WAZ\\tab HAZ\\tab WHZ\\tab\\par `,
        ];
        validVis.forEach((v, idx) => {
          const r = results[idx];
          rtf.push(`${escRtf(v.date)}\\tab ${escRtf(fmtComma(fmtGridNum(v.weightKg)))}\\tab ${escRtf(fmtComma(fmtGridNum(v.heightCm)))}\\tab ${escRtf(fmtZPrint(r?.waz))}\\tab ${escRtf(fmtZPrint(r?.haz))}\\tab ${escRtf(fmtZPrint(r?.whz))}\\tab\\par `);
        });
        rtf.push("\\par\\pard\\par }");
        await openRawRtf(rtf.join(""));
      };
      const openAnthroChart = async (multi) => {
        const ch = activeChild();
        const sexCode = ch.sex.toLowerCase().startsWith("b") || ch.sex === "m" ? "m" : "w";
        const srcVis = multi
          ? (ch.visits || []).filter((v) => String(v.date || "").trim()).map((v) => ({ ...v }))
          : [ch.visits[vIdx]].filter(Boolean);
        if (multi) sortVisitsByDate(srcVis);
        const pts = [];
        for (const v of srcVis) {
          const m = await computeVisitMetrics(ch, v);
          if (m) {
            pts.push({
              label: v.date,
              ageYears: m.ageMonths / 12,
              weightKg: v.weightKg,
              heightCm: v.heightCm,
              waz: m.waz,
              haz: m.haz,
              whz: m.whz,
            });
          }
        }
        let metric = "waz";
        const curvesByMetric = {};
        for (const mk of ["waz", "haz", "whz"]) {
          try {
            curvesByMetric[mk] = await invoke("get_anthro_curves_cmd", { sex: sexCode, metric: mk, useNchs: true });
          } catch {
            curvesByMetric[mk] = [];
          }
        }
        showModal({
          title: "Chart",
          width: "685px",
          helpTopic: 25,
          bodyHtml: `
            <div id="ga-svg" class="chart-scroll-box" style="background:#ffffff"></div>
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
              const txt = pts.map((p) => `${p.label}\tWt:${p.weightKg}\tHt:${p.heightCm}\t${metric.toUpperCase()}:${p[metric] != null ? p[metric].toFixed(2) : ""}`).join("\n");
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
              const W = 613, H = 369, ML = 48, MR = 92, MT = 28, MB = 38;
              const PW = W - ML - MR, PH = H - MT - MB;
              const curve = curvesByMetric[metric] || [];
              const xOfPt = (p) => (metric === "whz" ? p.heightCm : p.ageYears);
              const yOfPt = (p) => (metric === "haz" ? p.heightCm : p.weightKg);
              const validPts = pts.filter((p) => {
                const z = p[metric];
                const xv = xOfPt(p), yv = yOfPt(p);
                return z != null && Math.abs(z) <= 6.0 && Number.isFinite(xv) && Number.isFinite(yv) && xv >= 0 && yv > 0;
              });
              let minX, maxX, minY, maxY, xTicks, yTicks, yTickStep;
              if (!multi) {
                if (metric === "waz") {
                  minX = 0; maxX = 18; minY = 0; maxY = 90; yTickStep = 10;
                  xTicks = Array.from({ length: 19 }, (_, i) => i);
                  yTicks = Array.from({ length: 10 }, (_, i) => i * 10);
                } else if (metric === "haz") {
                  minX = 0; maxX = 18; minY = 0; maxY = 190; yTickStep = 20;
                  xTicks = Array.from({ length: 19 }, (_, i) => i);
                  yTicks = Array.from({ length: 10 }, (_, i) => i * 20);
                } else {
                  minX = 50; maxX = 150; minY = 0; maxY = 45; yTickStep = 5;
                  xTicks = Array.from({ length: 11 }, (_, i) => 50 + i * 10);
                  yTicks = Array.from({ length: 10 }, (_, i) => i * 5);
                }
              } else {
                const xs = validPts.map(xOfPt);
                const padX = metric === "whz" ? 3 : 0.35;
                minX = xs.length ? Math.max(metric === "whz" ? 49 : 0, Math.floor(Math.min(...xs) - padX)) : (metric === "whz" ? 50 : 0);
                maxX = xs.length ? Math.min(metric === "whz" ? 150 : 18, Math.ceil(Math.max(...xs) + padX)) : (metric === "whz" ? 110 : 5);
                if (maxX <= minX) maxX = minX + (metric === "whz" ? 10 : 1);
                const cWin = curve.filter((c) => c.x >= minX - 1 && c.x <= maxX + 1);
                const ys = [...validPts.map(yOfPt), ...cWin.flatMap((c) => [c.sd[0], c.sd[6]])].filter(Number.isFinite);
                minY = ys.length ? Math.max(0, Math.floor(Math.min(...ys) - 1)) : 0;
                maxY = ys.length ? Math.ceil(Math.max(...ys) + 1) : 25;
                if (maxY <= minY) maxY = minY + 5;
                const xCnt = Math.min(10, Math.max(4, Math.round(maxX - minX)));
                xTicks = Array.from({ length: xCnt + 1 }, (_, i) => Number((minX + ((maxX - minX) * i) / xCnt).toFixed(1)));
                yTickStep = Math.max(1, Math.ceil((maxY - minY) / 8));
                yTicks = [];
                for (let yt = Math.ceil(minY); yt <= maxY; yt += yTickStep) yTicks.push(yt);
              }
              const sx = (x) => ML + ((x - minX) / Math.max(1e-6, maxX - minX)) * PW;
              const sy = (y) => H - MB - ((y - minY) / Math.max(1e-6, maxY - minY)) * PH;

              const drawSpecs = [
                { k: 0, col: "#FF0000" },
                { k: 6, col: "#FF0000" },
                { k: 1, col: "#FEB325" },
                { k: 5, col: "#FEB325" },
                ...(metric === "whz" ? [{ k: 2, col: "#0000FF" }, { k: 4, col: "#0000FF" }] : []),
                { k: 3, col: "#008000", w: 1.7 },
              ];
              const sdLines = drawSpecs.map((sp) => {
                if (!curve.length) return "";
                const pStr = curve.map((c) => `${sx(c.x).toFixed(1)},${sy(c.sd[sp.k]).toFixed(1)}`).join(" ");
                return `<polyline fill="none" stroke="${sp.col}" stroke-width="${sp.w || 1.2}" points="${pStr}" clip-path="url(#ga-plot-clip)"/>`;
              }).join("");

              const legendItems = [
                { lbl: "± 3 SD", col: "#FF0000" },
                { lbl: "± 2 SD", col: "#FEB325" },
                ...(metric === "whz" ? [{ lbl: "± 1 SD", col: "#0000FF" }] : []),
                { lbl: "Median", col: "#008000" },
              ];
              const legendHtml = legendItems.map((it, i) => {
                const lx = W - MR + 10, ly = MT + 8 + i * 20;
                return `<rect x="${lx}" y="${ly}" width="10" height="10" fill="${it.col}" stroke="#000000" stroke-width="0.6"/>
                  <text x="${lx + 15}" y="${ly + 9}" font-size="10.5" fill="#000000" font-family="'Times New Roman', serif">${it.lbl}</text>`;
              }).join("");

              const ptPoly = validPts.map((p) => `${sx(xOfPt(p)).toFixed(1)},${sy(yOfPt(p)).toFixed(1)}`).join(" ");
              const titleMap = { waz: "Weight-for-Age", haz: "Height-for-Age", whz: "Weight-for-Height" };
              const xLbl = metric === "whz" ? "cm" : "years";
              const yLbl = metric === "haz" ? "cm" : "kg";
              const xTickSvg = xTicks.map((xt) => {
                const px = sx(xt).toFixed(1);
                return `<line x1="${px}" y1="${H - MB}" x2="${px}" y2="${H - MB + 4}" stroke="#000000"/>
                  <text x="${px}" y="${H - MB + 15}" text-anchor="middle" font-size="10" fill="#000000" font-family="'Times New Roman', serif">${xt}</text>`;
              }).join("");
              const yTickSvg = yTicks.map((yt) => {
                const py = sy(yt).toFixed(1);
                return `<line x1="${ML - 4}" y1="${py}" x2="${ML}" y2="${py}" stroke="#000000"/>
                  <text x="${ML - 7}" y="${(Number(py) + 3).toFixed(1)}" text-anchor="end" font-size="10" fill="#000000" font-family="'Times New Roman', serif">${yt}</text>`;
              }).join("");

              cbd.querySelector("#ga-svg").innerHTML = `<svg id="ga-svg-canvas" class="svg-chart" style="background:#ffffff" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
                <defs><clipPath id="ga-plot-clip"><rect x="${ML}" y="${MT}" width="${PW}" height="${PH}"/></clipPath></defs>
                <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff"/>
                <text x="${(ML + W) / 2}" y="17" text-anchor="middle" font-size="12.5" font-weight="700" fill="#000000" font-family="'Times New Roman', serif">${titleMap[metric]}${ch.name ? ` (${esc(ch.name)})` : ""}</text>
                <text x="10" y="17" font-size="11" font-weight="600" fill="#000000" font-family="'Times New Roman', serif">${yLbl}</text>
                <line x1="${ML}" y1="${MT}" x2="${ML}" y2="${H - MB}" stroke="#000000"/>
                <line x1="${ML}" y1="${H - MB}" x2="${W - MR}" y2="${H - MB}" stroke="#000000"/>
                ${xTickSvg}
                ${yTickSvg}
                <text x="${W - MR + 12}" y="${H - MB + 14}" font-size="11" fill="#000000" font-family="'Times New Roman', serif">${xLbl}</text>
                ${sdLines}
                ${multi && validPts.length > 1 ? `<polyline fill="none" stroke="#000000" stroke-width="1.4" points="${ptPoly}" clip-path="url(#ga-plot-clip)"/>` : ""}
                ${validPts.map((p) => {
                  const px = sx(xOfPt(p)), py = sy(yOfPt(p));
                  return `<rect x="${(px - 3.5).toFixed(1)}" y="${(py - 3.5).toFixed(1)}" width="7" height="7" fill="#00FF00" stroke="#000000" stroke-width="1" clip-path="url(#ga-plot-clip)"/>`;
                }).join("")}
                ${legendHtml}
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
