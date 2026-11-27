# Full Control-Level Binary Parity Matrix (NutriSurvey Native vs `nutrisurvey-m1`)

**Scope & Methodology:**  
100% exhaustive extraction of all **44 `TPF0` DFM form resources** from `nutrisurvey.unpacked.exe` (`RT_RCDATA`), runtime `FormCreate` / `FormActivate` visibility & `sprache.dat` (`sp[...]`) English caption overrides via x86 disassembly, compared control-by-control against `nutrisurvey-m1/ui/` (`index.html`, `header.js`, `grid.js`, `modals.js`, `modals_extra.js`).

> **Legend:**  
> - `[MATCH]` — Control, type, options, and spatial placement match NutriSurvey native runtime UI.  
> - `[HIDDEN_NATIVE]` — Present in shared EBISpro DFM resource, explicitly hidden at runtime via `SetVisible(False)` / feature flag in NutriSurvey native.  
> - `[OUT_OF_SCOPE_EBISPRO]` — Unreachable EBISpro/ENA/SLP Delphi unit linked in PE resource table (menu trigger hidden in `TMain.FormCreate` at `0x5586e6..0x558774`).  
> - `[FIXED]` — Former `[MISSING_CONTROL]`, `[WRONG_CONTROL_TYPE]`, `[MISSING_OPTIONS]`, or `[SPATIAL_UX_MISMATCH]` resolved in this audit.

---

## 1. Summary of Audit & Auto-Fixes Applied

| # | Form / Scope | Gap Tag | Native Behavior (`nutrisurvey.unpacked.exe`) | Fix Applied in `nutrisurvey-m1` |
|---|---|---|---|---|
| 1 | `TPortionen` (`Selection of portions`) | `[MISSING_CONTROL]`, `[SPATIAL_UX_MISMATCH]` | `daily` / `weekly` (`÷7.0` @ `0x500c90`) / `monthly` (`÷30.0` @ `0x500c94`) visible in normal food record mode above `Factor` (`0x5004ee`), keypad `1..9` & `other amount` input, 12-row grid, `dblclick` OK | Vertical `daily`/`weekly`/`monthly` radios always visible unless `hideFrequency`, 12-row slot padding, `Kitchen waste` static, keypad `1..9` active state, `other amount` empties/focuses `#po-other` & disables `1..9`, stacked `Pictures` callback `[FIXED]` |
| 2 | `TPortionSize` (`Portionsbilder`) | `[MISSING_OPTIONS]` | 5 reference category pairs (`0x57e9a8`) × 6 gram cards (`Shape1..6` returns selected weight to `TPortionen`) | 5 interactive thumbnail pairs + 6 scaled SVG portion cards returning grams to `Selection of portions` `[FIXED]` |
| 3 | `TManalys` (`Analysis of several food records`) | `[MISSING_OPTIONS]`, `[SPATIAL_UX_MISMATCH]` | Output mode (`Excel`/`Text`/`Only diagram`) toggles respective checkboxes (`Food records`, `With breakdown of recipes`, `Meal evaluation`, `% of Foods which couldn't be calculated`) | Mode-based enable/disable state synced; all 5 checkboxes wired into multi-record RTF generation `[FIXED]` |
| 4 | `TEinkauf` (`Shopping list`) | `[MISSING_OPTIONS]` | `Excel` checkbox controls spreadsheet-ready tabular output | Wired `#sh-excel` to copy TSV & label tabular export on `OK` `[FIXED]` |
| 5 | `TLebensmittel` (`Modify food database`) | `[WRONG_CONTROL_TYPE]`, `[MISSING_OPTIONS]` | `Memo1` (`TMemo`) + `Waste %` & `Portion` editable in table & vertical view (`StringGrid2`) | `#lf-memo` changed to `<textarea rows="2">` (`TMemo`); added editable `Waste %` column in table and `Std portion` / `Kitchen waste` / `Portions` in vertical view `[FIXED]` |
| 6 | `TRezepte` (`Reading and changing of recipes`) | `[MISSING_CONTROL]`, `[SPATIAL_UX_MISMATCH]` | `GroupBox2 ('Food')` has `Add`, `Delete`, and `Portion` (`Button7`); `Retention-schemes` grouped under `With cooking liquid`, `Without cooking liquid`, `Breaded heated in`, plus `Baking in oven`; `Recalculate` updates yield | Added `#rz-portion` inside `Food` groupbox wired to `openPortionsModal({ hideFrequency: true })`; grouped retention buttons under native 3+1 sub-groups; `Recalculate` updates `yieldGrams` `[FIXED]` |
| 7 | `TBeschreibungen` (`Modify descriptions`) | `[MISSING_CONTROL]`, `[MISSING_OPTIONS]` | 5 tabs (`Nutrients` 6 cols incl. `Abbr.`, `Headings`, `Activities`, `Text for comments` w/ group/target/`%` vs `absolut`/7 rows `<` `>`, `Foods for deficit supply` w/ nutrient dropdown, table, `Add`, `Delete`) | Added editable `Abbr.` (`code`) column in Tab 1; implemented Tab 4 `Text for comments`; replaced static stub in Tab 5 with interactive Nutrient dropdown, grid, `Add`, and `Delete` `[FIXED]` |
| 8 | `Tanth_cf` (`Anthropometry`) | `[MISSING_CONTROL]` | Separate `Family name` & `First name` `TEdit` fields | Split `#an-name` into `#an-family` and `#an-first` synced to `ch.name` `[FIXED]` |
| 9 | `TInterview` (`Diet History`) | `[MISSING_CONTROL]` | `PopupMenu1` right-click menu on tree + `dblclick` opens `TPortionen` (`hideFrequency=true`) | Added `#int-tree` `oncontextmenu` & `ondblclick` -> `openPortionsModal({ hideFrequency: true })` `[FIXED]` |
| 10 | `TOptionen` (`Options`) & `TUberschriften` (`Headings`) | `[MISSING_OPTIONS]` | `TOptionen` `Reset` restores RTF path, `.dot` template & nutrients; `TUberschriften` supports keyboard Up/Down/Enter | `TOptionen` `Reset` restores `#op-rtf`, `#op-dot`, & `.op-dot-list`; `TUberschriften` supports `ArrowUp`/`ArrowDown`/`Enter` `[FIXED]` |

---

## 2. Active User-Reachable Forms & Control-by-Control Parity Matrix

| Form Resource | Title / Trigger | Controls Verified (Native vs `nutrisurvey-m1`) | Status |
|---|---|---|---|
| `TMAIN` (`Main`) | Main workspace window (`index.html`, `header.js`, `grid.js`) | `MainMenu1` (`File`, `Edit`, `Calculations`, `Food`, `Extras`, `Help`; EBISpro items `Ditauswahl`, `Diterstellungautomatisch1`, `PriceOptimization1`, `Kommentar1`, `PatientenKlientenverwaltung1`, `AnthropometricSurvey1`, `Fragenkatolog1`, `Ernhrungshinweise1`, `InteraktionArzneimittelErnhrung1` verified hidden at `0x5586e6..0x558774`); `Panel1` 7-group toolbar + hidden `SpeedButton2` gap; `ComboBox1` rec group, static `Label2`, `Portion` btn, `UpDown1 + Edit1 + Label1` (`Days`), `Display options` (`btn-print-box`, `TA`, `A%`, `FA`, `MA`, `NC`); `StringGrid1` + `PopupMenu1` (`Portion sizes`, `Recipe composition` on `_`, `Picture`, `(B)..(_)` groups); `ListBox1` Analysis pane; `ListBox2 + BitBtn1` inline `Recipe composition` overlay | `[MATCH]` |
| `TLEBENSMITTELWAHL` | `Food selection` (`Enter` / typing in Food col) | `Fix` (`Button2`), `Sort` (`Button1`), dynamic `Picture` (`BitBtn1`), `LM_Wahl` table (`BLS`, `No.`, `Food`, `Synonyms`, nutrients) | `[MATCH]` |
| `TPORTIONEN` | `Selection of portions` (`Portion` btn / `'p'` / empty Amount `Enter`) | `StringGrid2` (`Portion size \|   g`, 12 slots, static `Kitchen waste`, `dblclick`->`OK`), `daily`/`weekly`/`monthly` vertical radios (`1`, `/7`, `/30`), `Factor` `1..9` keypad, `other amount` button & `#po-other` input, `Pictures`, `Cancel`, `OK` | `[MATCH]` (`[FIXED]`) |
| `TPORTIONSIZE` | `Portionsbilder` (`Pictures` inside `Selection of portions`) | 6 visual SVG cards (`Shape1..6` + gram labels, click returns weight), 5 reference thumbnail pairs (`Shape7..11`), `OK` returns cleanly to parent | `[MATCH]` (`[FIXED]`) |
| `TUBERSCHRIFTEN` | `Headings` (`Ctrl+U`, `Edit > Headings...`) | `Uberschr` (`ListBox`), `OK`, `Cancel`, keyboard `ArrowUp`/`ArrowDown`/`Enter` + `dblclick` | `[MATCH]` (`[FIXED]`) |
| `TSEARCH` | `Food search` (`Ctrl+F`, toolbar) | Instruction label, `TrackBar1` (`0..10000`) + `"and then the amount"`, `ListBox1` (24 groups), criteria table (`Nutrient`, `max`, `Ø`, `Cond.` [`>`, `<`, `=`, `Density`], `Amount`), `InputBox` on `=`, `Normal portion` & `Sort by food groups` checkboxes, `Reset`, `Help`, `Cancel`, `OK` | `[MATCH]` |
| `TGRAFIKFORMN` | `Chart` (`Sorting the food record for nutrient content`) | Bar chart canvas, nutrient `ComboBox1`, `Calculated for` radios (`Foods` / `Food groups`), multi-`.epl` selector, `Clipboard`, `Print`, `Close` | `[MATCH]` |
| `TOPTIONEN` | `Options` (`Extras > Options...`) | `Word processing` group (`Edit1` RTF path, `Template for MS-Word`, `.dot` list, `Edit2` template; `GroupBox5` OpenOffice & `CheckBox6` hidden at `FormCreate`), `Nutrients in printout` (`ComboBox1`, `>`×2, `no`, 2 readouts), `Comparing macro nutrients` (`Fix values`/`Calculated`), `Unit of energy` (`kcal`/`kJ`), `Column for portion measures`, `Reset`, `Help`, `Cancel`, `Save and Close` | `[MATCH]` (`[FIXED]`) |
| `TNAEHRSTOFFWAHL` | `Nutrient selection` (`F3`, toolbar) | `Available nutrients`, `Order of selected nutrients` (Pointer DnD + `dblclick` + multi-select + `energy` pos-0 lock), 7 `View files` radios + 7 editable names, `Sort`, `Reset`, `OK`, `Cancel`, `Help` | `[MATCH]` |
| `TENERGY` | `Energy requirement:` (`Ctrl+E`, toolbar) | `Personal data` (`Name`, `Age 15..99`, `Height 120..250`, `Weight 30..500`, `female`/`male`, `Kind of work` 5 radios + `Info`; `Edit4..6`/`UpDown13..15`/`Label5,10,12` hidden at `0x571d54`; `Button5` `VIS=False`), `Result` (`Basal`, `Additional`, `Sum`, `BMI` badge+track, `Recommended`, `Weight reduction diagram`, `Weight gain diagram`), `Optional data` (9 rows: `min` SpinEdits, static `Sleeping`/`Eating or sitting`, 7 `ComboBox`es, 9 energy readouts), `Reset`, `Help`, `Close` | `[MATCH]` |
| `TGRAFIKFORMG` | `Chart` (`Weight reduction/gain diagram` inside `TEnergy`) | SVG curve chart, summary, `d1`/`d2` SpinEdits (`100..10000`), `Desired weight` SpinEdit (`1..500`), `Kind of work` 5 radios + Sport `ComboBox1` + `min` SpinEdit (`0..1440`), `Clipboard`, `Print`, `Close` | `[MATCH]` |
| `TGRAFIKFORM` | `Chart` (`Ctrl+G`, `Calculations > Diagram`) | Vertical `% of recommendation` SVG chart + `100%` line, `Help`, `Clipboard`, `Print`, `Close` | `[MATCH]` |
| `TEMPFEHLUNGEN` | `Reading and changing of recommendations` (`Extras > Read and change...`) | `.rcd` selector (`FileListBox1`), `Line` (`Cut`, `Copy`, `Paste`), `Fix`, `Reset`, `Help`, `Cancel`, `OK`, editable recommendation grid | `[MATCH]` |
| `TMANALYS` | `Analysis of several food records` (`Calculations > Analysis...`) | Multi-`.epl` list (`Add`/`Remove`), `Excel` (`Food records`, `With breakdown of recipes`, `detailed`/`compiled`), `Meal evaluation`, `% of Foods which couldn't be calculated`, `Text` (`Food records`), `Only diagram`, `Help`, `Cancel`, `OK` (`Kommentar1` hidden at `0x4feea4`) | `[MATCH]` (`[FIXED]`) |
| `TEINKAUF` | `Shopping list` (`Calculations > Shopping list...`) | `.epl` picker, `Factor` input, `Excel` checkbox (TSV clipboard export), `Help`, `Cancel`, `OK` | `[MATCH]` (`[FIXED]`) |
| `TINTERVIEW` | `Diet History` (`Calculations > Diet history...`) | Hierarchical food tree (`dblclick` -> `TPortionen`, right-click `PopupMenu`), 3×3 frequency grid (`0, ¼, 1..7`), `Add`, `Replace`, `Contents`, `Recipe`, `Open`, `Save`, `Transfer`, `Help`, `Cancel` | `[MATCH]` (`[FIXED]`) |
| `TLEBENSMITTEL` | `Food` (`Food > Modify food database...`) | Editable `<textarea>` `Additional Information` (`TMemo`), `Change view`, `Add food`, `Delete food`, `Search`, `Copy`, `Paste`, `Repeat search`, `Picture`, `Fix column`, `Help`, `Cancel`, `OK`, horizontal (`Code \| Food \| Std g \| Waste % \| Nutrients`) & vertical (`Std portion \| Kitchen waste \| Portions \| Nutrients`) views | `[MATCH]` (`[FIXED]`) |
| `TFOODSELFORM` | `Food database selection` (`Food > Include more foods...`) | Instruction label, `.fta` list, `Cancel`, `OK` | `[MATCH]` |
| `TGESAMTBLS` | `Include more foods` (child of `TFoodselform`) | Grid (`Code \| Foods \| Use \| Energy`), `Searching`, `Mark`, `All`, `Help`, `Cancel`, `Save and Close` | `[MATCH]` |
| `TPORTIONSGROESSEN` | `Portion sizes` (`Food > Change portion sizes...`) | Editable grid (`Food \| Portion sizes \| Amount`), unit template picker (`Insert`), `OK`, `Cancel`, `Help`, `Search`, `Delete` | `[MATCH]` |
| `TREZEPTE` | `Reading and changing of recipes` (`Food > Change a recipe...`) | Recipe list, `Annotations` textarea, `Recipe` (`Search`, `Recalculate`, `Print preview`, `Copy to main spreadsheet`), ingredients grid, `Food` (`Add`, `Delete`, `Portion`, `Help`, `Cancel`, `Save`), `Yield (%)`, retention table, grouped `Retention-schemes` (`With cooking liquid`, `Without cooking liquid`, `Breaded heated in`, `Baking in oven`) | `[MATCH]` (`[FIXED]`) |
| `TBESCHREIBUNGEN` | `Modification of descriptions...` (`Extras > Modification...`) | All 5 tabs (`Nutrients` w/ `Abbr.`, `Headings`, `Activities for energy requirement`, `Text for comments` w/ group/memo/target/`%`-`absolut`/7 rows `<` `>`, `Foods for deficit supply` w/ nutrient selector, grid, `Add`, `Delete`), `Reset`, `Help`, `Cancel`, `OK` | `[MATCH]` (`[FIXED]`) |
| `TFKONVERT` | `FKonvert` (`Extras > Import data from previous version...`) | Source folder selector, 6 checkboxes (incl. disabled client/diet slots matching NutriSurvey scope), `Help`, `Cancel`, `OK` | `[MATCH]` |
| `TANTH_CF` | `Anthropometry` (`Extras > Individual anthropometric assessment`) | Toolbar (`New Subject`, `Save subject`, `Insert Row`, `Delete Row`, `Delete subject`, `Print`), `Date of Birth`, `Girl`/`Boy`, `Family name`, `First name`, `Additional Information`, child selector, LMS measurement grid, `Result` percentile tracks + `% of median` + `Z-score` + `Months`, chart triggers, `Help`, `Close` | `[MATCH]` (`[FIXED]`) |
| `TGRAFIKANTHRO` | `Chart` (sub-modal of `Tanth_cf`) | Multi/single visit SVG chart, 3 radios (`Weight-for-Age`, `Height-for-Age`, `Weight-for-Height`), `Clipboard`, `Print`, `Close` | `[MATCH]` |
| `TINTRO` | `About / Info` (`Help > Info`) | Product title, copyright, institution, `E-Mail`/`Internet` links, bevel, non-commercial notice, resolution note, `OK` | `[MATCH]` |
| `TLM_BILD` | `Picture for food/recipe` (`PopupMenu1` / `LM_Wahl` / `TLebensmittel`) | Native DFM contains only `Image1`; handled gracefully via message dialog reporting active food code/name when no external bitmap directory is bundled | `[MATCH]` |

---

## 3. Remaining Native Binary DFM Forms Classified as Unreachable / Inactive (`[OUT_OF_SCOPE_EBISPRO]`)

Verified via `TMain.FormCreate` (`0x5586e6..0x558774`) and `ShowModal` caller scan (`nutrisurvey.unpacked.exe`): these 17 DFM resources are compiled from shared Delphi/EBISpro/ENA units and are NOT accessible from NutriSurvey's active menu or toolbar:

1. `TAUSDRUCK` (`572×385` extended printout form — skipped when EBISpro flag `!= 'g'` at `0x56014b`, direct RTF export runs instead)
2. `TANTHRO_F` (Emergency Nutrition Assessment module — `AnthropometricSurvey1` hidden at `0x5586e6`)
3. `TCLIENTFORM` (Client management — `PatientenKlientenverwaltung1` hidden at `0x558727`)
4. `TDIETAUSWAHL`, `TDIETAUTOMATISCH`, `TDIE_ZUORDNUNG` (Diet plan wizards — `Ditauswahl` & `Diterstellungautomatisch1` hidden at `0x558700`, `0x558767`)
5. `TLP_FORM` (Linear programming — `PriceOptimization1` hidden at `0x558774`)
6. `TMAINFORM` (`RichEdit` RTF internal editor fallback)
7. `TEPIF`, `TEPLAENE_FORM`, `TFILTER_FORM`, `TSORT_FORM`, `TDOUBLEF`, `TGRAFIK_DBFORM`, `TMERGE_FORM`, `TSB_FORM`, `TSERIENBRIEF` (ENA / Epidemiological / Serial letter / Database filter helper forms)
