# NutriSurvey-M1 — Calculation, Formula & Golden Master Parity Report

**Date:** 2026-11-26  
**Target Codebase:** `D:\KULIAH-2\SAYANGG\nutrisurvey-m1` (`src-tauri/src/{core.rs,main.rs}`, `ui/{state.js,grid.js,header.js,app.js,modals.js,modals_extra.js}`)  
**Native Reference:** `D:\KULIAH-2\SAYANGG\NUTRISURVEY` & `D:\KULIAH-2\SAYANGG\NUTRISURVEY-RE\10-unpacked\nutrisurvey.unpacked.exe`  
**Verification Verdict:** **100% PASS — 0 Calculation/Rounding Discrepancies (`cargo test`: 13/13 passed; `diet.epl` 720-cell frontend diff: 0; Energy DOM parity: 0 errors)**

---

## 1. Native Constants & Formulas Extracted (Binary Ground Truth)

Verified directly via PE/disassembly (`objdump` on `nutrisurvey.unpacked.exe`), Ghidra C decompilation (`decompiled_core.c`, `decompiled_calc.c`), and raw binary tables (`bls.dat`, `sprache.dat`, `dge2000.rcd`, `Naehrstoff_Erhaltung.dat`, `ant_new.dat`):

| Parameter / Formula | Native Binary Address / Source | Exact Value / Equation | `nutrisurvey-m1` Match |
|---|---|---|---|
| **Energy conversion (`kJ` ↔ `kcal`)** | `0x48bc70` (`[winebis+0x51] = 0x4085e354`) | **`4.184`** (`f32`) when `kcal`, `1.0` when `kJ` | `KCAL_FACTOR = 4.184` (`core.rs`), `4.184` (`modals.js`) |
| **Atwater factors (`macro_energy_pct`)** | `FUN_005595b0` (`0x48c45c..0x48c47d`) | Protein = **`17.0`**, Fat = **`37.0`**, Carbohydrate = **`17.0`**, Alcohol = **`29.0`** kJ/g | `ATWATER_*` constants (`core.rs`) |
| **Rounding mode (Grid & Analysis & Integers)** | `0x40b2b8` (`FloatToStrF`), `0x402cb0` (`Round`) | IEEE/x87 **Round-Half-to-Even (Banker's Rounding)**; grid & summary forced to `1` decimal, missing nutrient sentinel `< 0.0` (`-1.16955e-7`) hidden (`""` in grid, `"   -"` in `A%`) | Rust `format!("{:.1}")` + JS `roundHalfEven` / `formatNative` (`ui/state.js`) |
| **Kleiber/Fleisch BMR (`FUN_0048a778`)** | `0x48a778..0x48a8bd` (`TBYTE` constants `0x48a928..0x48a974`) | Male: `297.9 * W^0.75 * (1 + 0.01*(H/W^(1/3) - 43.4) + 0.004*(30 - A))`<br>Female: `275.3 * W^0.75 * (1 + 0.018*(H/W^(1/3) - 42.1) + 0.004*(30 - A))` kJ/day | `energy_for_weight` (`core.rs`) |
| **Additional & PAL (`FUN_0048a778`)** | `0x48a8be..0x48a91a` | `PAL% in {120, 145, 165, 185, 220}` (or `100` in 24h mode); `Act_kJ = (PAL%/100 - 1)*BMR + W * sum((min_i / 60) * rate_i)`; `Sum = BMR + Act` | `energy_for_weight` (`core.rs`) |
| **BMI & Recommended Weight/Energy** | `0x572d8c..0x57306d` | `BMI = W / (H/100)^2`; if `Age < 70`: `BMI_opt = 0.1*Age + 19.5` (range `±2.5`); else `26.5` (`24..29`). `Recommended = energy_for_weight(BMI_opt * (H/100)^2)` | `compute_energy_requirement` (`core.rs`) |
| **Calculated Macro Targets (`12/30/58`)** | `FUN_0048d6ec` (`0x48d6ec..0x48d886`) | Uses **`recommended_kj`** (`[0x57edd4]`): `P = min(80, E*12/1700)`, overflow `((P_raw - 80)*17)/1700 + E*58/1700` added to `Carb`, `F = E*30/3700` | `adjust_recommendations_12_30_58` (`core.rs`) + `state.targetEnergyKcal = roundHalfEven(res.recommendedKcal)` (`modals.js`) |
| **Display Modes (`TA`, `A%`, `FA`, `MA`, `NC`)** | `FUN_005595b0`, `FUN_0055e1ec`, `FUN_0055e9b0` | `TA`/`A%`: all foods ÷ `Days`; `MA`: active heading block ÷ `Days`; `FA`: active food row only (not ÷ `Days`); `NC`: hides analysis pane | `compute_workspace` (`main.rs` / `core.rs`) |
| **Recipe Yield & Retention** | `FUN_0050ced0` / `Naehrstoff_Erhaltung.dat` | `Recipe_k = (sum((g_i / TotalRaw) * Food_{i,k}) * rf_k) / YieldRatio` | `compute_recipe_nutrients` (`core.rs`) |
| **Food Search `Density`** | `0x4f515d..0x4f52ee` | `G_needed = (Target * 100.0) / V_100g` (`0 < G_needed < 10000`) | `search_foods_advanced` (`core.rs`) |
| **Weight Curve Simulation** | `TGrafikFormG` (`0x4f0b38`) | Daily Euler integration with **`29310 kJ/kg`** (`±(intake - req(w)) / 29310`), max 1825 days | `simulate_weight_curve` (`core.rs`) |

---

## 2. Discrepancies Found & Resolved (Root-Cause Fixes)

| # | Location | Bug / Discrepancy Identified | Root-Cause Fix | Impact |
|---|---|---|---|---|
| 1 | `ui/{state,grid,header,modals,modals_extra}.js` | JS `.toFixed(1)` & `Math.round()` rounded `.x5` / `.5` ties away from zero, causing **0.1 diffs on 14 grid cells of `diet.epl`** (e.g., `Apple fresh 75g` sodium `2.25` rendered `2.3` instead of Delphi `2.2`; `Carrot cooked 125g` sodium `36.25` rendered `36.3` vs `36.2`; `Butter 5g` sodium `0.25` rendered `0.3` vs `0.2`) | Added `roundHalfEven`, `formatNative`, `parseNativeFloat` in [state.js](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/state.js) matching Delphi `FloatToStrF`/`Round`; replaced affected formatter/parser sites | **0/720 cell discrepancies** across `diet.epl` |
| 2 | `src-tauri/src/core.rs`, `ui/grid.js` | `export_diet_epl_grid` serialized `{:.1}` and `formatAmountDisplay` rounded `toFixed(1)`, truncating user fractional amounts like `0.25` g to `0.2`/`0.3` on `.epl` save/reopen | Added `format_epl_grams` (`core.rs`, up to 3 trimmed decimals, clean integers) and `toFixed(3)` normalization in `formatAmountDisplay` (`grid.js`) | Lossless `.epl` decimal round-trip (`0.25`, `12.5`, `300`) |
| 3 | `src-tauri/src/core.rs` | `parse_diet_epl_grid` only recognized footers starting with `"a "`, dropping `Edit > Information for the food record` notes on `.epl` files created without an `a` profile line, and failing to match `Days >= 10` (`"a10..."`) | Updated footer detection in `parse_diet_epl_grid` to accept `a[ \d]{2}` AND `\t\t` + `\t\t` + plain-text comment footers; added shared `parse_epl_days` used by `main.rs` & `app.js` | 100% round-trip preservation of footers & multi-day plans (`Days = 1..99`) |
| 4 | `src-tauri/src/core.rs` | `search_foods_advanced` scaled `criteria` and `extra_values` when `use_normal_portion = true`, but left `FoodSearchHit.{energy_kcal,protein_g,fat_g,carb_g}` unscaled per 100 g | Multiplied those 4 returned fields by `scale` in [core.rs](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/src-tauri/src/core.rs) | `Food Search` (`Ctrl+F`) RTF output matches selected portion basis |
| 5 | `ui/modals.js` (`openEnergyModal`) | `state.targetEnergyKcal` used `totalKcal` instead of `recommendedKcal` (`[0x57edd4]` in `FUN_0048d6ec`), and editing `Sitting` directly (`idx === 1`) did not auto-balance `Sleeping` | Switched `targetEnergyKcal` to `roundHalfEven(res.recommendedKcal)` and balanced `Sleeping` when `Sitting` changes (plus `parseNativeFloat` on inputs) | Exact 1:1 `12/30/58` & 24h `Optional data` behavior |
| 6 | `ui/{modals,modals_extra}.js` | Comma decimal inputs (`"1500,5"`, `"12,5"`) truncated at `,` in `Adjust energy`, `Food search`, `Shopping list`, `Recommendations`, `Recipes`, `Anthropometry`; `calcAgeDays` used local `new Date` (DST-sensitive) and clamped newborns to min `1` day | Replaced affected `parseFloat` calls with `parseNativeFloat`; switched `calcAgeDays` in `modals_extra.js` to `Date.UTC` with `Math.max(0, ...)` | Comma decimals & CDC newborn/DST age days exact |

---

## 3. Native vs `nutrisurvey-m1` Differential Comparison Tables

### A. Scenario 1 — Golden Master `diet.epl` (`Tea (beverage) 300g` & `Total analysis`, 1 day, `kcal`, `Women 19-24 years`)

| Item / Nutrient | Unit | Native Expected | `nutrisurvey-m1` Actual | Diff | Status |
|---|---|---:|---:|---:|---|
| Row: `Tea (beverage) 300 g` — Energy | `kcal` | `1.4` | `1.4` | `0.0` | PASS |
| Row: `Tea (beverage) 300 g` — Water | `g` | `299.4` | `299.4` | `0.0` | PASS |
| Row: `Tea (beverage) 300 g` — Protein | `g` | `0.3` | `0.3` | `0.0` | PASS |
| Row: `Apple fresh 75 g` — Sodium (Banker tie `2.25`) | `mg` | `2.2` | `2.2` | `0.0` | PASS |
| All 720 Grid Cells (`30` rows × `24` cols) | mixed | 720 native values | 720 exact matches | `0.0` | PASS |
| Total: `energy` | `kcal` | `1257.5` | `1257.5` | `0.0` | PASS |
| Total: `water` | `g` | `2200.7` | `2200.7` | `0.0` | PASS |
| Total: `protein (22%)` | `g` | `66.2` (`22%`) | `66.2` (`22%`) | `0.0` | PASS |
| Total: `fat (27%)` | `g` | `38.4` (`27%`) | `38.4` (`27%`) | `0.0` | PASS |
| Total: `carbohydr. (51%)` | `g` | `157.8` (`51%`) | `157.8` (`51%`) | `0.0` | PASS |
| Total: `dietary fiber` | `g` | `32.3` | `32.3` | `0.0` | PASS |
| Total: `PUFA` / `cholesterol` | `g` / `mg` | `10.4` / `298.2` | `10.4` / `298.2` | `0.0` | PASS |
| Total: `Vit. A` / `carotene` / `Vit. E` | `µg`/`mg`/`mg` | `2423.1` / `10.9` / `13.0` | `2423.1` / `10.9` / `13.0` | `0.0` | PASS |
| Total: `Vit. B1` / `B2` / `B6` / `fol.acid` / `Vit. C` | `mg`/`µg` | `0.9` / `1.2` / `1.9` / `278.3` / `149.1` | `0.9` / `1.2` / `1.9` / `278.3` / `149.1` | `0.0` | PASS |
| Total: `sodium` / `potassium` / `calcium` / `Mg` / `P` | `mg` | `785.5` / `2997.6` / `1034.1` / `288.1` / `1214.7` | `785.5` / `2997.6` / `1034.1` / `288.1` / `1214.7` | `0.0` | PASS |
| Total: `iron` / `zinc` | `mg` | `12.0` / `7.7` | `12.0` / `7.7` | `0.0` | PASS |

### B. Scenario 4 — `Energy requirement:` Anchor (`Female, Age 37, Height 170 cm, Weight 65 kg, 420 min Sleeping, 1020 min Eating or sitting`)

| Field | Native Expected | `nutrisurvey-m1` Backend + DOM | Diff | Status |
|---|---|---|---|---|
| `Basal` | `1469 kcal/day` | `1469 kcal/day` | `0` | PASS |
| `Additional` | `528 kcal/day` | `528 kcal/day` | `0` | PASS |
| `Sum` | `1997 kcal/day` | `1997 kcal/day` | `0` | PASS |
| `BMI` | `22.5` | `22.5` | `0.0` | PASS |
| `Recommended` label & value | `(BMI = 23.2)` `2036 kcal/day` | `(BMI = 23.2)` `2036 kcal/day` | `0` | PASS |
| Row 3 `[4] Light work` = `60 min` | `Sitting = 960`, `Sum = 2028 kcal/day` | `Sitting = 960`, `Sum = 2028 kcal/day` | `0` | PASS |
| PAL `very light` (`1.2x`) / `light` (`1.45x`) | `1763` / `2130` kcal/day | `1763` / `2130` kcal/day | `0` | PASS |

### C. Automated Test Suite Summary (Scenarios 1–7)

| Runner & Scope | Tests / Assertions | Result | Notes |
|---|---|---|---|
| `cargo test` (`src-tauri/src/core.rs`) | **13 unit & integration tests** (`scenario1..7` + 6 existing golden/roundtrip tests) | **13 passed; 0 failed** (`0.06s`) | Covers `diet.epl` totals & rows, `Portion`/`Days`, `TA`/`A%`/`FA`/`MA`/`.rcd` profiles/`12-30-58`, `Energy requirement:`, Recipes+Retention/`Food search`/LMS, `.epl` round-trip, and empty/missing/comma/`>1440` edges |
| Node.js ES Module Differential Test (`ui/state.js`) | **720 cells** (`diet.epl` × `24` cols) + **16 explicit rounding/parsing checks** | **720/720 (`0` diff), 16/16 passed** | Verifies `formatNative` / `roundHalfEven` matches Delphi `FloatToStrF` |
| Playwright Chromium Headless DOM Test (`ui/modals.js`) | `openEnergyModal` live anchor, row 3–9 auto-balance, `>1440` min boundary | **All assertions passed (`0` page errors)** | Tested with mocked Tauri `invoke` running exact formulas; zero regressions |
| `node --check` (`ui/*.js`) | All 7 frontend JS ES modules | **`ALL_JS_OK`** | Zero syntax errors |
