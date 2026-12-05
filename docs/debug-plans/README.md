# NutriSurvey Native vs M1 — Master Index & Tracker Perencanaan Debug (`docs/debug-plans/`)

**Checkpoint Baseline M1:** `45c78b6ea216feff544fa3df4304dd049b74ef15` (branch `testing-improvement-UI`)  
**Sumber Ground Truth Native:** `D:\KULIAH-2\SAYANGG\NUTRISURVEY-RE` (`notes/decompiled_app_all.c`, `notes/disasm_app_all.asm`, `notes/all_dfms.txt`, `20-idr/forms/*.dfm`, `20-idr/pe_resources/rt_strings.json`, `00-original/sprache.dat`)  
**Codebase Aktual M1:** `D:\KULIAH-2\SAYANGG\nutrisurvey-m1` (`src-tauri/src/` & `ui/`)  
**Dokumen Kalibrasi:** `C:\Users\Adika\orca\workspaces\nutrisurvey-m1\main\docs\pelengkap\NutriSurvey Native vs M1 - Daftar Fitur & Catatan Debug.docx`, [CONTOH_FITUR_TPORTIONEN.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/CONTOH_FITUR_TPORTIONEN.md), dan bukti UI fiktif `= 180 g.jpeg`.

---

## 1. Aturan Batasan Mutlak (Strict Forensics Rules)

1. **Strict Design-Only:** Fase perencanaan debug ini **TIDAK mengubah satu baris pun kode** di `src-tauri/` atau `ui/`, serta **TIDAK menjalankan compile, build binary, bundling, maupun `cargo test`**.
2. **Strict 1-Fitur = 1-File Decomposition:** Setiap fitur/sub-fitur aktif berdiri dalam 1 file `.md` tersendiri sesuai pohon direktori di bawah.
3. **Anti-Improvisation & Zero-Creep Law:** Untuk seluruh fitur non-paten, tidak boleh ada pembelaan terhadap kontrol UI, panel pembacaan, atau rumus kalkulasi fiktif yang tidak ada di `nutrisurvey.exe`. Semua elemen tambahan M1 wajib ditandai **`[INVENTION / REMOVE]`** (pengecualian hanya untuk adaptasi tema dark-mode & kompatibilitas OS x86/ARM64).
4. **Evidence-First:** Setiap klaim perilaku Native wajib menunjuk prosedur/offset pada `NUTRISURVEY-RE`, dan setiap kondisi M1 wajib menunjuk file & nomor baris aktual pada `nutrisurvey-m1`.
5. **Standar Struktur Tiap File Debug Plan:** Menggabungkan kedalaman forensik [CONTOH_FITUR_TPORTIONEN.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/CONTOH_FITUR_TPORTIONEN.md) (`Triggers`, `ASCII Layout`, `Mekanisme & Flow Internal`, `Flow Examples`) dengan **3 Aspek Evaluasi Baku** Master Doc (`Aspek Kemiripan (UI & Layout)`, `Aspek Fungsional & Bug`, `Aspek Target Fix`) serta **Bagian 5: Blueprint Perancangan Fix Teknis** + konfirmasi Guardrail Zona Terlarang.

---

## 2. Zona Terlarang — Daftar Entri `[FROZEN / PATENTED — DO NOT TOUCH]`

Berdasarkan instruksi user dan hasil Clarification Gate Fase 0, **8 entri fitur/sub-fitur** berikut **DIKUNCI PERMANEN**, **DILARANG DISENTUH/DIUBAH**, dan **DI-SKIP** dari pembuatan file fix plan:

| Kode | Nama Fitur | Alasan Penguncian | Target Kode yang Dikunci (Read-Only) |
| :--- | :--- | :--- | :--- |
| **`1.3.2`** | Printout of the current food record (`Ctrl+P`) | **Berbagi 100% handler identik** dgn `2.11 Report` (`TMain__GesamtanalyseganzClick` di native / `openPrintoutModal(false)` di `ui/header.js:117`, `ui/app.js:342,406`) | `openPrintoutModal(false)` di `ui/modals.js`, menu item `Ctrl+P` |
| **`1.3.4`** | Diagram (`Ctrl+G`) | Dipatenkan (alur grafik utama `TGrafikForm`) | `openChartModal` & shortcut `Ctrl+G` |
| **`2.11`** | Report (Icon Toolbar) | Dipatenkan oleh user (termasuk fitur tambahan `Copy` / output laporan) | `tb-print` & `openPrintoutModal(false)` |
| **`2.12`** | Chart (Icon Toolbar) | Dipatenkan (alur grafik utama `TGrafikForm`) | `tb-chart` & `openChartModal` |
| **`3.4`** | Display options — Print | Dipatenkan oleh user (termasuk pratinjau TNR, tab-stops `Copy Text`, & jalur `NC` -> `excel.txt`) | `btn-print-box` & `openPrintoutModal(true)` |
| **`3.9`** | Display options — `NC` (Display of nutrient content) | Dipatenkan beserta seluruh keterkaitannya dgn Worksheet Main | Toggle `NC` di `ui/header.js`, handler di `ui/app.js`, kolom `NC` di `ui/grid.js` |
| **`5.1.2`** | `<nama file / Untitled> - Editor` (`TMainForm` — RTF Viewer & Editor) | Membawahi `openRtfPreviewModal`, `renderRtfPreviewHtml`, `buildWordTabHtml`, dan tombol `Copy Text` milik fitur paten `Report` & `Print` | `openRtfPreviewModal` & helper RTF preview/copy di `ui/modals.js` |
| **`5.2.9`** | Chart — Diagram perbandingan rekomendasi (`TGrafikForm`) | Dipatenkan oleh user | `openChartModal` di `ui/modals.js` |

**Penguncian Parsial di dalam Entri Aktif `5.1.1`:**
- Pada **`5.1.1 NutriSurvey for Windows (TMain)`**, komponen **Worksheet Main (Row, Column, & Cells)** di `ui/grid.js` dan stylesheet grid terkait di `ui/index.html` berstatus **`[FROZEN — DO NOT TOUCH]`**. Audit `5.1.1` hanya boleh mencakup rangka shell form non-grid, dan fitur lain (Edit/Headings/Portions) hanya boleh memanggil hook state/mutasi yang sudah ada (`commitMutation`, `syncWorkspace`) tanpa mengubah layout, z-index, cell clipping, scrolling, maupun mekanika dasar Row/Column/Cells.

---

## 3. Rekapitulasi Status 110 Entri

- **Total Entri Master:** `110`
- **`[FROZEN / PATENTED — DO NOT TOUCH]` (SKIP):** `8` (`1.3.2`, `1.3.4`, `2.11`, `2.12`, `3.4`, `3.9`, `5.1.2`, `5.2.9`)
- **Total File `.md` Aktif:** `102`
  - **`[DONE]`:** `71` (`1.1.1_new_ctrl_n.md`, `1.1.2_open_ctrl_o.md`, `1.1.3_save_ctrl_s.md`, `1.1.4_save_as.md`, `1.1.5_exit_alt_f4.md`, `1.1.6_recent_files.md`, `1.2.1_cut_ctrl_x.md`, `1.2.2_copy_ctrl_c.md`, `1.2.3_paste_ctrl_v.md`, `1.2.4_delete_contents_ctrl_del.md`, `1.2.5_insert_line_ins.md`, `1.2.6_delete_empty_lines.md`, `1.2.7_headings_ctrl_u.md`, `1.2.8_information_for_the_food_record.md`, `1.3.1_energy_requirement_ctrl_e.md`, `1.3.3_analysis_of_several_food_records.md`, `1.3.5_foods_for_deficit_supply_ctrl_d.md`, `1.3.6_food_group_distribution.md`, `1.3.7_sorting_food_record_for_nutrient_content.md`, `1.3.8_adjusting_energy_of_current_food_record.md`, `1.3.9_shopping_list.md`, `1.3.10_food_frequency_change_structure.md`, `1.3.11_food_frequency_print.md`, `1.3.12_food_frequency_enter_data.md`, `1.3.13_diet_history.md`, `1.3.14_hidden_items_calculations.md`, `1.4.1_search_foods_for_nutrients_ctrl_f.md`, `1.4.2_modify_food_database.md`, `1.4.3_include_more_foods_from_other_databases.md`, `1.4.4_change_portion_sizes.md`, `1.4.5_save_food_record_as_recipe.md`, `1.4.6_change_a_recipe.md`, `1.4.7_save_foods_in_a_file.md`, `1.4.8_import_foods_from_file.md`, `1.5.1_options.md`, `1.5.2_choose_nutrients_f3.md`, `1.5.3_read_and_change_recommendations.md`, `1.5.4_modification_of_nutrient_description_headings_groups.md`, `1.5.5_import_data_from_previous_version.md`, `1.5.6_individual_anthropometric_assessment.md`, `1.5.7_hidden_items_extras.md`, `1.6.1_contents_f1.md`, `1.6.2_info.md`, `1.6.3_hidden_items_help.md`, `2.1_new_food_record.md`, `2.2_open_food_record.md`, `2.3_save_food_record.md`, `2.4_cut_lines.md`, `2.5_copy_lines.md`, `2.6_insert_lines_paste.md`, `2.7_insert_empty_line.md`, `2.8_delete_content_of_line.md`, `2.9_headings.md`, `2.10_calculation_of_energy_requirement.md`, `2.13_food_search.md`, `2.14_nutrient_selection.md`, `2.15_anthropometry_child.md`, `2.16_help.md`, `2.17_hidden_toolbar_icons.md`, `3.1_dropdown_profil_rekomendasi_rcd.md`, `3.2_tombol_portion.md`, `3.3_spinbox_days.md`, `3.5_display_options_ta_total_analysis.md`, `3.6_display_options_a_percent_recommendation.md`, `3.7_display_options_fa_food_analysis.md`, `3.8_display_options_ma_meal_analysis.md`, `4.1_portion_sizes.md`, `4.2_recipe_composition.md`, `4.3_picture_for_food_recipe.md`, `4.4_24_grup_pangan_bls_resep.md`, `5.2.4_selection_of_portions_tportionen.md`)
  - **`[IN_PROGRESS]`:** `0` (—)
  - **`[PENDING]`:** `31` (dikerjakan satu per satu secara bertahap)

---

## 4. Master Tracker Lengkap (110 Entri)

### 01. Menu File (`01-menu-file/`) [6 Aktif]
| Kode | Fitur / Sub-Fitur | File Plan | Status | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| `1.1.1` | New (`Ctrl+N`) | [1.1.1_new_ctrl_n.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/debug-plans/01-menu-file/1.1.1_new_ctrl_n.md) | `[DONE]` | Pilot 1 lolos uji manual 100%: dialog `Confirm`, blokir `Escape`, `Yes`/`No`, `Save As` -> reset |
| `1.1.2` | Open... (`Ctrl+O`) | [1.1.2_open_ctrl_o.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/debug-plans/01-menu-file/1.1.2_open_ctrl_o.md) | `[DONE]` | Lolos uji manual 100%: dirty guard `confirmDiscardOrSaveAs`, title `"NutriSurvey"`, `OK \| Cancel` missing food |
| `1.1.3` | Save (`Ctrl+S`) | [1.1.3_save_ctrl_s.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/debug-plans/01-menu-file/1.1.3_save_ctrl_s.md) | `[DONE]` | Lolos uji manual 100%: `buildEplFooterLine0()` penuh, `defaultPath` `<dataDir>/noname.epl`, error dialog `Save Error` |
| `1.1.4` | Save as... | [1.1.4_save_as.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/debug-plans/01-menu-file/1.1.4_save_as.md) | `[DONE]` | Lolos uji manual 100%: `defaultPath = state.currentFilePath \|\| fallbackPath`, andalkan filter OS `*.epl` |
| `1.1.5` | Exit (`Alt+F4`) | [1.1.5_exit_alt_f4.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/debug-plans/01-menu-file/1.1.5_exit_alt_f4.md) | `[DONE]` | Lolos uji manual 100%: `Yes \| No \| Cancel` dirty guard, `onCloseRequested`, `Alt+F4`, `allow-close/destroy` |
| `1.1.6` | Recent Files (`1..4 <recent .epl>`) | [1.1.6_recent_files.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/debug-plans/01-menu-file/1.1.6_recent_files.md) | `[DONE]` | Lolos uji manual 100%: `confirmDiscardOrSaveAs`, `disabled: dis`, hapus dead path, dedup case/slash |

### 02. Menu Edit (`02-menu-edit/`) [8 Aktif]
| Kode | Fitur / Sub-Fitur | File Plan | Status | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| `1.2.1` | Cut (`Ctrl+X`) | [1.2.1_cut_ctrl_x.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/debug-plans/02-menu-edit/1.2.1_cut_ctrl_x.md) | `[DONE]` | Lolos uji manual 100% (`state.js` & `app.js` only): `!state.loaded`, abai baris `empty`, reset `selectionRange` |
| `1.2.2` | Copy (`Ctrl+C`) | [1.2.2_copy_ctrl_c.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/debug-plans/02-menu-edit/1.2.2_copy_ctrl_c.md) | `[DONE]` | Lolos uji manual 100% (`state.js` & `app.js` only): `!state.loaded`, `#tb-paste` via `notify(false)`, `getSelection()` |
| `1.2.3` | Paste (`Ctrl+V`) | [1.2.3_paste_ctrl_v.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/debug-plans/02-menu-edit/1.2.3_paste_ctrl_v.md) | `[DONE]` | Lolos uji manual 100% (`state.js` & `app.js` only): Insert `splice`, `!state.loaded`, `<input>` guard, reset `selectionRange` |
| `1.2.4` | Delete contents (`Ctrl+Del`) | [1.2.4_delete_contents_ctrl_del.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/debug-plans/02-menu-edit/1.2.4_delete_contents_ctrl_del.md) | `[DONE]` | Lolos uji manual 100% (`state.js` & `app.js` only): `!state.loaded`, boundary `rows`, `<input>` guard `Ctrl+Del`, reset `selectionRange` |
| `1.2.5` | Insert line (`Ins`) | [1.2.5_insert_line_ins.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/debug-plans/02-menu-edit/1.2.5_insert_line_ins.md) | `[DONE]` | Lolos uji QA 5/5 skenario (`state.js` & `app.js` only): `!state.loaded`, `selectedRowRange()[0]` + clamp, reset `selectionRange`, `<input>`/`<select>` & modifier guard `Insert` |
| `1.2.6` | Delete empty lines | [1.2.6_delete_empty_lines.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/debug-plans/02-menu-edit/1.2.6_delete_empty_lines.md) | `[DONE]` | Lolos uji QA 4/4 skenario (`state.js` only): `!state.loaded`, null-safe `r && r.kind !== "empty"`, pertahankan `clipboardRows` & `dirty` snapshot |
| `1.2.7` | Headings... (`Ctrl+U`) | [1.2.7_headings_ctrl_u.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/debug-plans/02-menu-edit/1.2.7_headings_ctrl_u.md) | `[DONE]` | Lolos uji QA 4/4 skenario (`modals.js` & `app.js` only): `!state.loaded`, `selectedRowRange()[0]` + clamp, no fallback `"BREAKFAST"`, `Cancel` `Enter` fix, `scrollIntoView`, `<input>` guard `Ctrl+U` |
| `1.2.8` | Information for the food record | [1.2.8_information_for_the_food_record.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/debug-plans/02-menu-edit/1.2.8_information_for_the_food_record.md) | `[DONE]` | Lolos uji QA 4/4 skenario (`app.js` only): `!state.loaded`, sanitasi `\r`/`\n`, cek `nextVal !== prevVal` sebelum set `dirty = true` |

### 03. Menu Calculations (`03-menu-calculations/`) [12 Aktif + 2 FROZEN]
| Kode | Fitur / Sub-Fitur | File Plan | Status | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| `1.3.1` | Energy requirement... (`Ctrl+E`) | [1.3.1_energy_requirement_ctrl_e.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/debug-plans/03-menu-calculations/1.3.1_energy_requirement_ctrl_e.md) | `[DONE]` | Lolos uji manual 100% paritas 1:1 `TEnergy` + `TGrafikFormG` (`balance1440`, `sehrleichtClick`, `DrawSign` BMI Red\|Green\|Red, `Result` 3-col, `Reset` pos, `Comment:` RTF, `37/170/65`, `TGrafikFormG` `613x369` & `~9.9`/`~15.0` wks); 0 Zona Terlarang |
| `1.3.2` | Printout of the current food record (`Ctrl+P`) | — *(SKIP)* | `[FROZEN / PATENTED — DO NOT TOUCH]` | Identik dgn `2.11 Report` (`openPrintoutModal(false)`) |
| `1.3.3` | Analysis of several food records... | [1.3.3_analysis_of_several_food_records.md](03-menu-calculations/1.3.3_analysis_of_several_food_records.md) | `[DONE]` | Lolos uji QA manual (Q1–Q7 Opsi 1 terverifikasi: Text, Excel detailed/compiled, Only diagram, missing foods, 12/30/58% pakai Sum kJ; 0 Zona Terlarang) |
| `1.3.4` | Diagram (`Ctrl+G`) | — *(SKIP)* | `[FROZEN / PATENTED — DO NOT TOUCH]` | Paten Diagram `TGrafikForm` |
| `1.3.5` | Foods for deficit supply (`Ctrl+D`) | [1.3.5_foods_for_deficit_supply_ctrl_d.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/debug-plans/03-menu-calculations/1.3.5_foods_for_deficit_supply_ctrl_d.md) | `[DONE]` | Terverifikasi paritas 1:1 Native `Defizitdeckung1` (Q1–Q4 Opsi 1/1/2/1: `core.rs`+`main.rs`+`modals.js`, urutan `DECKUNG.DAT`, `\i...\i0`, 3 kolom + energi, 0 defisit judul RTF, `nsm1_deficit_foods`); 0 Zona Terlarang |
| `1.3.6` | Food group distribution | [1.3.6_food_group_distribution.md](03-menu-calculations/1.3.6_food_group_distribution.md) | `[DONE]` | Lolos uji manual 100% 0-discrepancy `excel.txt` (`Lebensmittelgruppenverteilung1` + `Plannaehrstoffe`: Q1–Q9 disetujui, 23 grup x 10 subgrup `gruppen.dat`, `Z*->Z0`, x87/`f32` + `Math.fround` JSON recovery, fixed-width padding, Excel launcher); 0 Zona Terlarang |
| `1.3.7` | Sorting the food record for nutrient content | [1.3.7_sorting_food_record_for_nutrient_content.md](03-menu-calculations/1.3.7_sorting_food_record_for_nutrient_content.md) | `[DONE]` | Lolos Manual QA 1:1 `TGrafikFormN` (`Q1=Opsi A`, `Q2=Opsi A`, `core.rs`, label `100%` + `footerLines[2]`, hidden iframe print, full clipboard PNG); 0 Zona Terlarang |
| `1.3.8` | Adjusting the energy of the current food record | [1.3.8_adjusting_energy_of_current_food_record.md](03-menu-calculations/1.3.8_adjusting_energy_of_current_food_record.md) | `[DONE]` | Lolos Manual QA Gelombang 2 S1–S4 PASS 100% (`curE` via `TA`, 5 sig-digit `toPrecision(5)`, guard `<= 0`); 0 Zona Terlarang |
| `1.3.9` | Shopping list... | [1.3.9_shopping_list.md](03-menu-calculations/1.3.9_shopping_list.md) | `[DONE]` | Lolos Manual QA Gelombang 2 PASS 100% (`Q1=A, Q2=A, Q3=A, Q4=B` + riwayat persisten multi-select `localStorage`); 0 Zona Terlarang |
| `1.3.10` | Food Frequency — Change structure | [1.3.10_food_frequency_change_structure.md](03-menu-calculations/1.3.10_food_frequency_change_structure.md) | `[DONE]` | Lolos Manual QA Gelombang 2 PASS 100% (`Q1=A, Q2=A, Q3=B, Q4=L147552` via `app.js`/`modals.js`; **0 sentuhan `ui/grid.js` & 6 Zona Terlarang**) |
| `1.3.11` | Food Frequency — Print | [1.3.11_food_frequency_print.md](03-menu-calculations/1.3.11_food_frequency_print.md) | `[DONE]` | QA 21/21 PASS (S1-S7); `modals_extra.js` only: native 0403/0404 title/subtitle, 0 Zona Terlarang; committed |
| `1.3.12` | Food Frequency — Enter data | [1.3.12_food_frequency_enter_data.md](03-menu-calculations/1.3.12_food_frequency_enter_data.md) | `[DONE]` | Manual QA PASS 100% (`Enter data` Q1A/Q2A/Q3A + lanjutan RTF FFQ 1:1 literal + Temporary Surgical Unlock `5.1.2` preview/print di-re-lock) |
| `1.3.13` | Diet history... | [1.3.13_diet_history.md](03-menu-calculations/1.3.13_diet_history.md) | `[DONE]` | Lolos Manual QA PASS 100% (`Q1=B, Q2=A, Q3=A, Q4=A`: `intervie.epl` + `days=1` + `roundHalfEven`, auto-Portions + `0.25`/keyboard, `*.int` disk + `0137`, collapsible tree + `Contents`/`Recipe`); 0 Zona Terlarang |
| `1.3.14` | Hidden Items — Menu Calculations | [1.3.14_hidden_items_calculations.md](03-menu-calculations/1.3.14_hidden_items_calculations.md) | `[DONE]` | No-Op Verified 1:1 Native (`Q1=A, Q2=A`: `Ctrl+K`, `M1..M9`, Automatic diet, LP tetap tersembunyi/nonaktif seperti `Visible=False` di `nutrisurvey.exe`, baseline `5.4`; **0 baris kode diubah**, 0 Zona Terlarang) |

### 04. Menu Food (`04-menu-food/`) [8 Aktif]
| Kode | Fitur / Sub-Fitur | File Plan | Status | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| `1.4.1` | Search foods for nutrients... (`Ctrl+F`) | [1.4.1_search_foods_for_nutrients_ctrl_f.md](04-menu-food/1.4.1_search_foods_for_nutrients_ctrl_f.md) | `[DONE]` | Manual QA PASS 100% (VERIFIED 1:1 — `1A, 2A, 3A`: 24 active nutrients, group-dynamic `max(0)`/`Ø(2)`, TrackBar `%maxStat`, `=` gram `<10000` & `Density` `/1000 kcal` auto-run, `OK` 1..10 `>`/`<`, no cap/popup, `TSearch` stays open); 0 Zona Terlarang |
| `1.4.2` | Modify food database... | [1.4.2_modify_food_database.md](04-menu-food/1.4.2_modify_food_database.md) | `[DONE]` | Manual QA PASS 100% (VERIFIED 1:1 — `1A, 2A, 3A`: ~135+ named nutrients + `kJ`, `Synonyms`/`0x483` lossless, editable `lm_info.dat`, virtual scroll 1065+ rows + 2D solid-HEX sticky `W_CODE=78`/`W_FOOD=220`/`z 40>30>20>1`, full `TLebensmittel` flow + `rezepte.dat` check/prune + `Code` sort); 0 Zona Terlarang |
| `1.4.3` | Include more foods from other databases... | [1.4.3_include_more_foods_from_other_databases.md](04-menu-food/1.4.3_include_more_foods_from_other_databases.md) | `[DONE]` | Manual QA PASS 100% (VERIFIED 1:1 — `1A, 2A, 3A`: 3 sticky cols `Code\|Foods\|Use` solid HEX + `kJ` + named nutrients, `n`/`d`/`r`/`i`/`m` + blokir `'n'`, top toolbar `Searching`/`Back`/`All`, `sp[141]`, `Code` sort, `gesamter_bls` + `rezeptebls.dat`, `TFoodselform` 1:1); 0 Zona Terlarang |
| `1.4.4` | Change portion sizes... | [1.4.4_change_portion_sizes.md](04-menu-food/1.4.4_change_portion_sizes.md) | `[DONE]` | Manual QA PASS 100% (VERIFIED 1:1 — `1A, 2A, 3A`: 1 flat virtual grid 1065 foods `Food \| Portion sizes \| Amount`, solid HEX sticky `thead`, read-only 131 satuan `sprache.dat`, overlay floating `ListBox1` `z=60` + anti-salah-kait + batas 8 porsi, `Amount` integer + `Enter` turun 1 baris, `Search` maju + `sp[44]`, `OK` dirty guard `Yes \| No`, `save_bls` tanpa korup unit `102`); 0 Zona Terlarang |
| `1.4.5` | Save food record as recipe | [1.4.5_save_food_record_as_recipe.md](04-menu-food/1.4.5_save_food_record_as_recipe.md) | `[DONE]` | Manual QA PASS 100% (VERIFIED 1:1 — `1A, 2A, 3A`: `deleteEmptyLines` + silent exit kosong, blokir `_`/`X`/`Y` & `>99999 g` -> `sp[101]`, `Adding a recipe` max 60 & duplikat `sp[498]`, `_NNMM00` `FUN_0048e7fc`, direct weighted 224 nutrien incl. `Water` & sentinel `-1.16955e-7`, `default_portion_g=0`, sort `Code` `bls.dat`, `write_dat_with_backup` `ReadOnly` safe + rollback `rezepte.dat`); 0 Zona Terlarang |
| `1.4.6` | Change a recipe... | [1.4.6_change_a_recipe.md](04-menu-food/1.4.6_change_a_recipe.md) | `[DONE]` | Manual QA PASS 100% (VERIFIED 1:1 — `1B, 2A, 3A`: `File->New` sblm modal, kode `"<code> <name>"` `_`/`X`/`Y`, decimal ratio `Yield` & `Retention` + `ausbeute.dat`, 15 tombol EN, `sp[50]` dirty guard, forward `Search` + `sp[44]`, `Amount`/`Portions`/`Energy`, `Add` blokir `_`/`X`/`Y` & `>99999g` `sp[101]`, save rollback & preserve porsi/sinonim, `Recalculate` `sp[110]`/`rezfehler.txt` `sp[318]`/`vergleich.txt`, `Copy to main` unroll); 0 Zona Terlarang |
| `1.4.7` | Save foods in a file | [1.4.7_save_foods_in_a_file.md](04-menu-food/1.4.7_save_foods_in_a_file.md) | `[DONE]` | Manual QA PASS 100% (VERIFIED 1:1 — `1A, 2A, 3B`: langsung tulis `<dataDir>\lebensmittel.txt` tanpa dialog `Save As` + popup `sp[107]`, 3 baris header rapat + baris 3 `kJ` & raw `" g"` `sprache.dat`, kolom `Code\|Foods\|Synonyms\|224 nutrien\|Kitchen waste\|Standard portion:\|8 pasang (grams, ucode)`, format `12:3` banker's rounding pad 13 char titik `.`, `clear_readonly_attr`); 0 Zona Terlarang |
| `1.4.8` | Import foods from file | [1.4.8_import_foods_from_file.md](04-menu-food/1.4.8_import_foods_from_file.md) | `[DONE]` | Manual QA PASS 100% (VERIFIED 1:1 — `1A, 2A, 3A`: konfirmasi `sp[274]` tanpa OS picker, `"File not found"`, validasi header Baris 2 `sp[275]` + lewati Baris 1 & 3 + tolak 0 makanan, `REPLACE ALL` `bls.dat` + `bls.bak` & `rezepte.dat` utuh, jaga koma teks & konversi `,`/`.` + kutip Excel di kolom numerik, sentinel `<0`, 8 porsi `(grams, ucode)`, popup `sp[202]` + reload UI); 0 Zona Terlarang |

### 05. Menu Extras (`05-menu-extras/`) [7 Aktif]
| Kode | Fitur / Sub-Fitur | File Plan | Status | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| `1.5.1` | Options... | [1.5.1_options.md](05-menu-extras/1.5.1_options.md) | `[DONE]` | Manual QA PASS 100% (VERIFIED 1:1 — `1B, 2A, 3B`: `#op-diagram` & `#op-rtf` `"noname.rtf"` kompatibel Zona Terlarang, `#op-dot` default/Reset `""` & highlight click/input `.dot`, `Nutrients in printout` nama lengkap `m.name` + blokir duplikat `p1===p2` + `no` `""`, `Reset` lokal ke `Calculated` & `kcal` & `Portions=false` aman F3/recent, baca penuh `winebis.ini` startup `0x51`/`0xed8`/`0xde1`/`0xe32`/`0xe34..0xe35` + sentinel `-1` `parse_winebis_defaults` tanpa tulis ulang `winebis.ini`); 0 Zona Terlarang |
| `1.5.2` | Choose nutrients... (`F3`) | [1.5.2_choose_nutrients_f3.md](05-menu-extras/1.5.2_choose_nutrients_f3.md) | `[DONE]` | Manual QA PASS 100% (VERIFIED 1:1 — `1A, 2A, 3A`: label polos `m.name`, `"All"` disaring ke `169` nutrien bernama & bebas baris kosong `build_plan_analysis`, radio View file tetap terkunci saat drag/dblclick/`Sort`, konfirmasi `Reset` `sp[231]` pulihkan 7 nama & isi preset, baca View files `winebis.ini` startup saat `!userTouchedPrefs`, guard modifier `F3`); 0 Zona Terlarang |
| `1.5.3` | Read and change recommendations... | [1.5.3_read_and_change_recommendations.md](05-menu-extras/1.5.3_read_and_change_recommendations.md) | `[DONE]` | Manual QA PASS 100% (VERIFIED 1:1 — `1A, 2A, 3A, 4A`: `169` nutrien bernama valid + 2 baris header `group`/`short_name` & `kJ`/`unit`, `Label1` `clAqua`, konfirmasi `sp[253]`/`sp[117]`/`sp[288]`, lookup `<stem>.org` + error jelas, edit `Group` <=60 char & 30 baris, `Cut`/`Copy`/`Paste` geser baris, `kJ` 1 des & `m.decimals` `f32RoundHalfEven` + `"-"`, `Enter`, `clear_readonly_attr`, sticky 2D solid-HEX `#re-tbl` 4 lapis `z-index` + `"Fix"`/`"Unfix"`, sinkron `state.recFiles`); 0 Zona Terlarang |
| `1.5.4` | Modification of nutrient description, headings and groups | [1.5.4_modification_of_nutrient_description_headings_groups.md](05-menu-extras/1.5.4_modification_of_nutrient_description_headings_groups.md) | `[DONE]` | Manual QA PASS 100% (VERIFIED 1:1 — `1A, 2A, 3A, 4A`: hide `Text for comments` & hapus `nsm1_comment_rules`, `224` baris + `"Number"`/`"Decimal points"` + hide `Abbr.` sambil jaga `code`, `30` slot `Headings`, 4-kolom `99` baris `Activities` + sinkron `occupationCount` ke `1.3.1`, `parse_sprache_extras` & `save_sprache_full` tepat `5` pemisah `¥` + `write_dat_with_backup` ReadOnly, `DECKUNG.DAT` langsung & sinkron `1.3.5`/`1.4.3` + `12` baris + hide `Reset` + `Add` `InputBox` `sp[44]`, `sp[287]`/`sp[288]`/`sp[289]`, solid-HEX `.be-tbl`); 0 Zona Terlarang |
| `1.5.5` | Import of data from a previous version of NutriSurvey | [1.5.5_import_data_from_previous_version.md](05-menu-extras/1.5.5_import_data_from_previous_version.md) | `[DONE]` | Manual QA PASS 100% (VERIFIED 1:1 — `1A, 2A, 3B`: hide `CheckBox2`/`3`, unchecked defaults, `"FKonvert"`, `sp[635]`/`sp[634]` validation, `bls.dat` `673`/`708`->`1156` B, all `*.rcd` `617`->`957` B, `rezepte.dat`/`foodfreq.dat` fixed-width->tab, `DECKUNG.DAT` remap, `ReadOnly`/`.bak`, silent close+reload); 0 Zona Terlarang |
| `1.5.6` | Individual anthropometric assessment | [1.5.6_individual_anthropometric_assessment.md](05-menu-extras/1.5.6_individual_anthropometric_assessment.md) | `[DONE]` | Manual QA PASS 100% (`1A, 2A, 3A, 4A`): NCHS 1977 (`BMIZ` kosong), `anthro_data.dat` (`.bak` + `"AI: "` + koma), Result Panel + `TGrafikanthro` Native, `Insert/Delete Row`, `attemptClose` scoping & layout sticky fix, Help topik `25`; `0` Zona Terlarang |
| `1.5.7` | Hidden Items — Menu Extras | [1.5.7_hidden_items_extras.md](05-menu-extras/1.5.7_hidden_items_extras.md) | `[DONE]` | No-Op Verified 1:1 Native (`1A, 2A`: `Client DB [F4]`, `Anthropometric Survey`, `Baseline Survey` tetap tersembunyi/nonaktif, baseline `5.4`; **0 baris kode diubah**, 0 Zona Terlarang) |

### 06. Menu Help (`06-menu-help/`) [3 Aktif]
| Kode | Fitur / Sub-Fitur | File Plan | Status | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| `1.6.1` | Contents... (`F1`) | [1.6.1_contents_f1.md](06-menu-help/1.6.1_contents_f1.md) | `[DONE]` | Manual QA PASS (`1A, 2A, 3A`: In-App Viewer verbatim 26 `.htm` `help.chm`, Search, scroll `#hlp-body` & `scrollIntoView`, `F1` kontekstual global, rujuk silang `2.16`/`5.3.4`); 0 Zona Terlarang |
| `1.6.2` | Info | [1.6.2_info.md](06-menu-help/1.6.2_info.md) | `[DONE]` | Manual QA PASS (`Intentional User Override`: teks kustom `Nutrisurvey for Nutritionist` / `Non-Commercial Rust Rebuild` + kredit Dr. Juergen Erhardt & afiliasi + 4 hyperlink eksternal `open_external_url_cmd` lintas-platform `ShellExecuteW`/`open`/`xdg-open` & rujuk silang `5.1.3`); 0 Zona Terlarang |
| `1.6.3` | Hidden Items — Menu Help | [1.6.3_hidden_items_help.md](06-menu-help/1.6.3_hidden_items_help.md) | `[DONE]` | Manual QA PASS — No-Op Verified 1:1 Native (`1A, 2A`: `Nutrition information...` [hinweise.chm] & `Interaction between drugs and nutrition...` [pharma.chm] tetap nonaktif/tersembunyi, `5.3.4` & `5.4` independen; **0 baris kode diubah**, 0 Zona Terlarang) |

### 07. Icon Toolbar (`07-icon-toolbar/`) [15 Aktif + 2 FROZEN]
| Kode | Fitur / Sub-Fitur | File Plan | Status | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| `2.1` | New food record | [2.1_new_food_record.md](07-icon-toolbar/2.1_new_food_record.md) | `[DONE]` | Verified PASS (`Q1–Q11` Opsi A / `Q3: A1`: `25x25`, `gap: 0`, `tabIndex=-1` + restore `#grid-scroll`, `ICONS` M1); 0 Zona Terlarang |
| `2.2` | Open food record | [2.2_open_food_record.md](07-icon-toolbar/2.2_open_food_record.md) | `[DONE]` | Verified PASS (`Q1–Q11` Opsi A / `Q3: A1`: `25x25`, `gap: 0`, `tabIndex=-1` + restore `#grid-scroll`, `ICONS` M1); 0 Zona Terlarang |
| `2.3` | Save food record | [2.3_save_food_record.md](07-icon-toolbar/2.3_save_food_record.md) | `[DONE]` | Verified PASS (`Q1–Q11` Opsi A / `Q3: A1`: `Sicherb +0x324`, `25x25`, `gap: 0`, `tabIndex=-1` + restore `#grid-scroll`); 0 Zona Terlarang |
| `2.4` | Cut lines | [2.4_cut_lines.md](07-icon-toolbar/2.4_cut_lines.md) | `[DONE]` | Verified PASS (`Q1–Q11` Opsi A / `Q3: A1`: fix fokus klik `#grid-scroll`, bebas fokus luar grid Q5A, `25x25`, `gap: 0`); 0 Zona Terlarang |
| `2.5` | Copy lines | [2.5_copy_lines.md](07-icon-toolbar/2.5_copy_lines.md) | `[DONE]` | Verified PASS (`Q1–Q11` Opsi A / `Q3: A1`: fix fokus klik `#grid-scroll`, bebas fokus luar grid Q5A, `25x25`, `gap: 0`); 0 Zona Terlarang |
| `2.6` | Insert lines (Paste) | [2.6_insert_lines_paste.md](07-icon-toolbar/2.6_insert_lines_paste.md) | `[DONE]` | Verified PASS (`Q1–Q11` Opsi A / `Q3: A1`: fix fokus klik `#grid-scroll`, tetap `disabled` saat clipboard kosong Q6A, `25x25`, `gap: 0`); 0 Zona Terlarang |
| `2.7` | Insert empty line | [2.7_insert_empty_line.md](07-icon-toolbar/2.7_insert_empty_line.md) | `[DONE]` | Verified PASS (`Q1–Q11` Opsi A / `Q3: A1`: fix bug fokus klik `tabIndex=-1` + `#grid-scroll`, `25x25`, `gap: 0`); 0 Zona Terlarang |
| `2.8` | Delete content of line | [2.8_delete_content_of_line.md](07-icon-toolbar/2.8_delete_content_of_line.md) | `[DONE]` | Verified PASS (`Q1–Q11` Opsi A / `Q3: A1`: fix bug fokus klik `tabIndex=-1` + `#grid-scroll`, `25x25`, `gap: 0`); 0 Zona Terlarang |
| `2.9` | Headings | [2.9_headings.md](07-icon-toolbar/2.9_headings.md) | `[DONE]` | Verified PASS (`Q1–Q11` Opsi A / `Q3: A1`: `25x25`, `gap: 0`, `tabIndex=-1`, `ICONS` M1); 0 Zona Terlarang |
| `2.10` | Calculation of energy requirement | [2.10_calculation_of_energy_requirement.md](07-icon-toolbar/2.10_calculation_of_energy_requirement.md) | `[DONE]` | Verified PASS (`Q1–Q11` Opsi A / `Q3: A1`: `25x25`, `gap: 0`, batas kanan `2.11`/`2.12 [FROZEN]` aman); 0 Zona Terlarang |
| `2.11` | Report | — *(SKIP)* | `[FROZEN / PATENTED — DO NOT TOUCH]` | Paten fitur `Report` |
| `2.12` | Chart | — *(SKIP)* | `[FROZEN / PATENTED — DO NOT TOUCH]` | Paten fitur Diagram `TGrafikForm` |
| `2.13` | Food Search | [2.13_food_search.md](07-icon-toolbar/2.13_food_search.md) | `[DONE]` | Verified PASS (`Q1–Q11` Opsi A / `Q3: A1`: `25x25`, `gap: 0`, `tabIndex=-1`, `ICONS` M1); 0 Zona Terlarang |
| `2.14` | Nutrient selection | [2.14_nutrient_selection.md](07-icon-toolbar/2.14_nutrient_selection.md) | `[DONE]` | Verified PASS (`Q1–Q11` Opsi A / `Q3: A1`: `25x25`, `gap: 0`, tanpa guard ekstra Q7A, `ICONS` M1); 0 Zona Terlarang |
| `2.15` | Anthropometry child | [2.15_anthropometry_child.md](07-icon-toolbar/2.15_anthropometry_child.md) | `[DONE]` | Verified PASS (`Q1–Q11` Opsi A / `Q3: A1`: `25x25`, `gap: 0`, pertahankan `requiresHandler` Q8A, `ICONS` M1); 0 Zona Terlarang |
| `2.16` | Help | [2.16_help.md](07-icon-toolbar/2.16_help.md) | `[DONE]` | Verified PASS (`Q1–Q11` Opsi A / `Q3: A1`: `25x25`, `gap: 0`, pertahankan `gapBefore: 31` Q10A, `ICONS` M1); 0 Zona Terlarang |
| `2.17` | Hidden Toolbar Icons | [2.17_hidden_toolbar_icons.md](07-icon-toolbar/2.17_hidden_toolbar_icons.md) | `[DONE]` | Verified PASS (`Q1–Q11` Opsi A / `Q3: A1`: `#toolbar .icon-btn` `25x25`, `gap: 0`, hapus `.tb-sep`, hidden/occluded tetap nonaktif Q9A, celah `31px` Q10A, `1.5.7`/`5.4` independen Q11A; 0 Zona Terlarang) |

### 08. Sub-Header & Display Options (`08-subheader-display-options/`) [7 Aktif + 2 FROZEN]
| Kode | Fitur / Sub-Fitur | File Plan | Status | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| `3.1` | Dropdown profil rekomendasi + label `.rcd` | [3.1_dropdown_profil_rekomendasi_rcd.md](08-subheader-display-options/3.1_dropdown_profil_rekomendasi_rcd.md) | `[DONE]` | Verified PASS 100% (`Q1–Q2`: Opsi A; Zona Terlarang 0 diff) |
| `3.2` | Tombol Portion | [3.2_tombol_portion.md](08-subheader-display-options/3.2_tombol_portion.md) | `[DONE]` | Verified PASS 100% (`Q2–Q3`: Opsi A; memicu `5.2.4` `TPortionen`) |
| `3.3` | Spin-box Days | [3.3_spinbox_days.md](08-subheader-display-options/3.3_spinbox_days.md) | `[DONE]` | Verified PASS 100% (`Q2–Q4`: A, `Q5`: A1) |
| `3.4` | Display options — Print | — *(SKIP)* | `[FROZEN / PATENTED — DO NOT TOUCH]` | Paten fitur `Display options — Print` |
| `3.5` | Display options — `TA` (Total analysis) | [3.5_display_options_ta_total_analysis.md](08-subheader-display-options/3.5_display_options_ta_total_analysis.md) | `[DONE]` | Verified PASS 100% (`Q3,Q6,Q7,Q8`: A; panel kanan & hook mode, `3.4`/`3.9` terisolasi) |
| `3.6` | Display options — `A%` (% of recommendation) | [3.6_display_options_a_percent_recommendation.md](08-subheader-display-options/3.6_display_options_a_percent_recommendation.md) | `[DONE]` | Verified PASS 100% (`Q3,Q6,Q7,Q9`: A; panel kanan & hook mode) |
| `3.7` | Display options — `FA` (Food analysis) | [3.7_display_options_fa_food_analysis.md](08-subheader-display-options/3.7_display_options_fa_food_analysis.md) | `[DONE]` | Verified PASS 100% (`Q3,Q6–Q8,Q10,Q12`: A; `ui/grid.js` tetap `[FROZEN]`) |
| `3.8` | Display options — `MA` (Meal analysis) | [3.8_display_options_ma_meal_analysis.md](08-subheader-display-options/3.8_display_options_ma_meal_analysis.md) | `[DONE]` | Verified PASS 100% (`Q3,Q6–Q8,Q12`: A, `Q11`: A1; `ui/grid.js` tetap `[FROZEN]`) |
| `3.9` | Display options — `NC` (Display of nutrient content) | — *(SKIP)* | `[FROZEN / PATENTED — DO NOT TOUCH]` | Paten `NC` & keterkaitan Worksheet Main |

### 09. Context Menu (`09-context-menu/`) [4 Aktif]
| Kode | Fitur / Sub-Fitur | File Plan | Status | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| `4.1` | Portion sizes | [4.1_portion_sizes.md](09-context-menu/4.1_portion_sizes.md) | `[DONE]` | Verified PASS 100% (`Q4–Q6`: Opsi A; `ui/grid.js` & `ui/index.html` 0 diff; `ContextMenu`/`Shift+F10` & tutup `cell-editor` dicatat Post-Freeze) |
| `4.2` | Recipe composition (prefix `'_'`) | [4.2_recipe_composition.md](09-context-menu/4.2_recipe_composition.md) | `[DONE]` | Verified PASS 100% (`Q2–Q3`: Opsi A; tampil di baris pangan, prefiks `_`/`X`/`Y` + no-op non-resep, overlay guard modal) |
| `4.3` | Picture for food/recipe | [4.3_picture_for_food_recipe.md](09-context-menu/4.3_picture_for_food_recipe.md) | `[DONE]` | Verified PASS 100% (`Q1–Q2`: Opsi A; terhubung `find_food_picture_cmd` & filter `has_picture`) |
| `4.4` | 24 Grup Pangan BLS / Resep (`(&B)..(&_)`) | [4.4_24_grup_pangan_bls_resep.md](09-context-menu/4.4_24_grup_pangan_bls_resep.md) | `[DONE]` | Verified PASS 100% (`Q2,Q7`: Opsi A; saring grup kosong `CM_Exist` via `availableGroupPrefixes`, `st.groups` utuh) |

### 10. Modals & Overlays (`10-modals-and-overlays/`) [32 Aktif + 2 FROZEN]

#### 10.1 Utama & Bersama (`5.1-utama-dan-bersama/`) [3 Aktif + 1 FROZEN]
| Kode | Fitur / Sub-Fitur | File Plan | Status | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| `5.1.1` | NutriSurvey for Windows (`TMain`) | `10-modals-and-overlays/5.1-utama-dan-bersama/5.1.1_nutrisurvey_for_windows_tmain.md` | `[PENDING]` | **Worksheet Main (`Row/Column/Cells`) di dalam `5.1.1` = `[FROZEN — DO NOT TOUCH]`** |
| `5.1.2` | `<nama file / Untitled> - Editor` (`TMainForm`) | — *(SKIP)* | `[FROZEN / PATENTED — DO NOT TOUCH]` | Membawahi `openRtfPreviewModal` & `Copy Text` fitur paten |
| `5.1.3` | About (`TIntro`) | `10-modals-and-overlays/5.1-utama-dan-bersama/5.1.3_about_tintro.md` | `[PENDING]` | Rujuk silang: konten kustom *Intentional User Override* & 4 hyperlink eksternal modal `Help > Info` sudah `[DONE]` via `1.6.2`; audit terpisah menyusul |
| `5.1.4` | Inline Overlay: Recipe composition (`TMain.ListBox2`) | `10-modals-and-overlays/5.1-utama-dan-bersama/5.1.4_inline_overlay_recipe_composition_listbox2.md` | `[PENDING]` | — |

#### 10.2 25 Modal Aktif (`5.2-modal-aktif/`) [24 Aktif + 1 FROZEN]
| Kode | Fitur / Sub-Fitur | File Plan | Status | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| `5.2.1` | Headings (`TUberschriften`) | `.../5.2-modal-aktif/5.2.1_headings_tuberschriften.md` | `[PENDING]` | — |
| `5.2.2` | Food selection (`TLebensmittelwahl`) | `.../5.2-modal-aktif/5.2.2_food_selection_tlebensmittelwahl.md` | `[PENDING]` | — |
| `5.2.3` | LM_bild / Picture (`TLM_bild`) | `.../5.2-modal-aktif/5.2.3_lm_bild_picture_tlm_bild.md` | `[PENDING]` | — |
| `5.2.4` | Selection of portions (`TPortionen`) | [5.2.4_selection_of_portions_tportionen.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/debug-plans/10-modals-and-overlays/5.2-modal-aktif/5.2.4_selection_of_portions_tportionen.md) | `[DONE]` | Pilot 2 lolos uji manual: koreksi `'w'` vs `'d'`, hapus `= 180 g` & creep factor/picture, guard `Kitchen waste` |
| `5.2.5` | Portionsbilder (`TPortionSize`) | `.../5.2-modal-aktif/5.2.5_portionsbilder_tportionsize.md` | `[PENDING]` | — |
| `5.2.6` | Energiebedarf und Anthropometrie (`TEnergy`) | `.../5.2-modal-aktif/5.2.6_energiebedarf_und_anthropometrie_tenergy.md` | `[PENDING]` | — |
| `5.2.7` | Chart — Weight reduction / gain (`TGrafikFormG`) | `.../5.2-modal-aktif/5.2.7_chart_weight_reduction_gain_tgrafikformg.md` | `[PENDING]` | — |
| `5.2.8` | Analysis of several food records (`TManalys`) | `.../5.2-modal-aktif/5.2.8_analysis_of_several_food_records_tmanalys.md` | `[PENDING]` | — |
| `5.2.9` | Chart — Diagram rekomendasi (`TGrafikForm`) | — *(SKIP)* | `[FROZEN / PATENTED — DO NOT TOUCH]` | Paten Diagram `TGrafikForm` |
| `5.2.10` | Chart — Sorting nutrient content (`TGrafikFormN`) | `.../5.2-modal-aktif/5.2.10_chart_sorting_nutrient_content_tgrafikformn.md` | `[PENDING]` | — |
| `5.2.11` | Shopping list (`TEinkauf`) | `.../5.2-modal-aktif/5.2.11_shopping_list_teinkauf.md` | `[PENDING]` | — |
| `5.2.12` | Diet History (`TInterview`) | `.../5.2-modal-aktif/5.2.12_diet_history_tinterview.md` | `[PENDING]` | — |
| `5.2.13` | Food search (`TSearch`) | `.../5.2-modal-aktif/5.2.13_food_search_tsearch.md` | `[PENDING]` | — |
| `5.2.14` | Food (`TLebensmittel`) | `.../5.2-modal-aktif/5.2.14_food_tlebensmittel.md` | `[PENDING]` | — |
| `5.2.15` | Food database selection (`TFoodselform`) | `.../5.2-modal-aktif/5.2.15_food_database_selection_tfoodselform.md` | `[PENDING]` | — |
| `5.2.16` | Include more foods (`TGesamtBls`) | `.../5.2-modal-aktif/5.2.16_include_more_foods_tgesamtbls.md` | `[PENDING]` | — |
| `5.2.17` | Portion sizes (`TPortionsgroessen`) | `.../5.2-modal-aktif/5.2.17_portion_sizes_tportionsgroessen.md` | `[PENDING]` | — |
| `5.2.18` | Reading/changing recipes (`TRezepte`) | `.../5.2-modal-aktif/5.2.18_reading_changing_recipes_trezepte.md` | `[PENDING]` | — |
| `5.2.19` | Options (`TOptionen`) | `.../5.2-modal-aktif/5.2.19_options_toptionen.md` | `[PENDING]` | — |
| `5.2.20` | Nutrient selection (`TNaehrstoffwahl`) | `.../5.2-modal-aktif/5.2.20_nutrient_selection_tnaehrstoffwahl.md` | `[PENDING]` | — |
| `5.2.21` | Reading/changing recommendations (`TEmpfehlungen`) | `.../5.2-modal-aktif/5.2.21_reading_changing_recommendations_tempfehlungen.md` | `[PENDING]` | — |
| `5.2.22` | Nutrient desc, headings & groups (`TBeschreibungen`) | `.../5.2-modal-aktif/5.2.22_modification_nutrient_desc_headings_groups_tbeschreibungen.md` | `[PENDING]` | — |
| `5.2.23` | FKonvert (`TFKonvert`) | `.../5.2-modal-aktif/5.2.23_fkonvert_tfkonvert.md` | `[PENDING]` | — |
| `5.2.24` | Anthropometry (`Tanth_cf`) | `.../5.2-modal-aktif/5.2.24_anthropometry_tanth_cf.md` | `[PENDING]` | Rujuk silang: cakupan inti telah diaudit & disinkronkan via `1.5.6` (`[DONE]`); verifikasi audit terpisah tetap menyusul |
| `5.2.25` | Chart — Anthropometry (`TGrafikanthro`) | `.../5.2-modal-aktif/5.2.25_chart_anthropometry_tgrafikanthro.md` | `[PENDING]` | Rujuk silang: sub-modal kurva `TGrafikanthro` telah diaudit & disinkronkan via `1.5.6` (`[DONE]`); verifikasi audit terpisah tetap menyusul |

#### 10.3 Dialog Sistem & Help (`5.3-dialog-sistem-dan-help/`) [4 Aktif]
| Kode | Fitur / Sub-Fitur | File Plan | Status | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| `5.3.1` | `TOpenDialog` / `TSaveDialog` (`*.epl`) | `.../5.3-dialog-sistem-dan-help/5.3.1_topendialog_tsavedialog_epl.md` | `[PENDING]` | — |
| `5.3.2` | `InputBox` Dialogs | `.../5.3-dialog-sistem-dan-help/5.3.2_inputbox_dialogs.md` | `[PENDING]` | — |
| `5.3.3` | `MessageDlg` | `.../5.3-dialog-sistem-dan-help/5.3.3_messagedlg.md` | `[PENDING]` | — |
| `5.3.4` | HTML Help Viewer (`help.chm`) | `.../5.3-dialog-sistem-dan-help/5.3.4_html_help_viewer_chm.md` | `[PENDING]` | Rujuk silang: cakupan inti viewer 26 topik verbatim `help.chm` sudah `[DONE]` via `1.6.1`; verifikasi audit terpisah tetap menyusul |

#### 10.4 16 Form Hidden / Legacy (`5.4-hidden-dan-legacy/`) [1 Aktif]
| Kode | Fitur / Sub-Fitur | File Plan | Status | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| `5.4` | 16 Form Hidden / Legacy | `.../5.4-hidden-dan-legacy/5.4_16_form_hidden_legacy.md` | `[PENDING]` | `Tausdruck`, `TClientform` *(baseline `1.5.7` nonaktif)*, `TDietauswahl`, `TDietautomatisch`, `Tdie_zuordnung`, `TAnthro_f` *(baseline `1.5.7` nonaktif)*, `Tdoublef`, `Tepif` *(baseline `1.5.7` nonaktif)*, `Teplaene_form`, `TFilter_Form`, `TGrafik_dbform`, `TLP_form`, `TMerge_Form`, `TSB_form`, `TSerienbrief`, `TSort_Form` |


---

## 5. Backlog / M1 UX Enhancement (Post-Freeze — `ui/grid.js` Surgical Edit)

- `[DEFERRED] Double-click kolom Food`: ubah perilaku `dblclick` **HANYA** pada kolom `Food` agar masuk mode edit inline / select-all teks sel (tidak lagi membuka context menu kategori pangan; context menu tetap dipanggil via klik kanan). Kolom selain `Food` tidak diubah.
- `[DEFERRED] Context menu keyboard & active cell-editor (09-context-menu Q4 A)`: tambahkan dukungan pemicu tombol keyboard `ContextMenu` / `Shift+F10` pada grid dan penutupan otomatis `cell-editor` saat klik kanan di `ui/grid.js` pasca-freeze.
