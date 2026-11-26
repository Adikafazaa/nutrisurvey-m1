# Headless UI Anti-Overflow & Collision Audit Report (`nutrisurvey-m1`)

**Tanggal Audit:** 2026-11-26  
**Runner:** Headless Chromium via Python Playwright (`color_scheme="dark"`, zero tambahan dependensi ke repositori)  
**Resolusi Diuji:** `1280x720` (laptop minimum) & `1920x1080` (desktop standar)  
**Kriteria Geometri (`getBoundingClientRect` + DOM Scroll):**
- **Check A (`No Horizontal Scrollbar`):** `scrollWidth <= ceil(clientWidth) + 1` pada `html`, `body`, `.app-shell`, `.menubar`, `.toolbar-row`, `.native-panel-header`, `#workspace`, `#analysis-pane`, `.ns-modal`, `.modal-body`, `.dlg-groupbox`, `.display-options-box`, `.cn-list`, `.op-dot-list`, `.empf-rcd-list`, `#context-menu`, `#context-submenu`, `#menu-dropdown`, `.inline-recipe-overlay`, serta **Check A2** pada `.ns-modal .modal-scroll` di seluruh modal non-tabel-multi-nutrien.
- **Check B (`Parent Containment`):** Seluruh elemen anak (`input`, `select`, `button`, `textarea`, `fieldset`, `legend`, `table`, `svg`, `label`, `b`, `span`, `div`) di dalam modal/`GroupBox` berada penuh di dalam batas kontainer induk.
- **Check C (`No Sibling Overlap`):** Tidak ada irisan kotak pembatas antar saudara di dalam `.toolbar-row`, `.menubar-items`, `.control-row`, `.display-options-row`, `.dlg-split`, `.opt-row`, `.modal-footer`, `.modal-footer-right`, `.empf-toolbar`, `.tab-bar`, dan `.retention-grid`.
- **Check D (`No Viewport / Modal Clipping & Button Overflow`):** Modal, popup, dan elemen kontrol paling kanan beserta teks tombolnya tidak terpotong batas modal/viewport.

---

## Temuan Pelanggaran Awal (Pass Audit #2 — `TOTAL_VIOLATIONS=8`)

| Resolusi | Modal / Komponen | Check Gagal | Detail Pelanggaran Terukur | Perbaikan Diterapkan |
| :-- | :-- | :-- | :-- | :-- |
| `1280x720` & `1920x1080` | `TPortionsgroessen (Portion sizes)` | `CheckA2 ModalTable-HScroll` | `<div.modal-scroll>` meluap horizontal: `scrollWidth=469 > clientWidth=422` (`+47 px`) | `ui/modals_extra.js`: lebarkan modal ke `600px`, batasi kolom `Food` `max-width:190px; overflow:hidden; text-overflow:ellipsis`, serta rapatkan lebar input `Portion sizes` (`125px`) dan `Amount` (`64px`). |
| `1280x720` & `1920x1080` | `TPortionsgroessen (+ 131 Units Insert)` | `CheckA2 ModalTable-HScroll` | `<div.modal-scroll>` meluap horizontal: `scrollWidth=469 > clientWidth=422` (`+47 px`) | Teratasi oleh perbaikan tabel `TPortionsgroessen` di atas. |
| `1280x720` & `1920x1080` | `Tanth_cf (Anthropometry)` | `CheckA2 ModalTable-HScroll` | `<div.modal-scroll>` tabel 8 kolom `PG` meluap horizontal: `scrollWidth=434 > clientWidth=318` (`+116 px`) | `ui/styles.css` & `ui/modals_extra.js`: tambah kelas `.compact-table` (`padding: 4px 5px; font-size: 11.5px`), lebarkan panel kiri ke `416px` & modal ke `900px`, serta rapatkan input tanggal/berat/tinggi (`74px`, `44px`, `46px`). |
| `1280x720` & `1920x1080` | `TGrafikAnthro (Anthropometry Chart)` | `CheckA2 ModalTable-HScroll` | Tabel `PG` pada modal `Tanth_cf` induk di DOM masih meluap (`434 > 318`) | Teratasi oleh perbaikan `.compact-table` dan lebar panel `Tanth_cf` di atas. |

---

## Verifikasi Akhir Setelah Perbaikan (Pass Audit #3 — `TOTAL_VIOLATIONS=0`)

Seluruh **51 kondisi UI** lolos **100% PASS (0 violations, 0 console/page errors)** pada kedua resolusi **`1280x720`** dan **`1920x1080`**:

| Kategori | Cakupan Kondisi Diuji (1280x720 & 1920x1080) | Status |
| :-- | :-- | :-- |
| **Workspace & Panel** | `Main Workspace (TA)`, `Main Workspace (AN)`, `Main Workspace (FA)`, `Main Workspace (MA)`, `Main Workspace (NC)` | **PASS** |
| **Menu & Popup** | Dropdown `File`, `Edit`, `Calculations`, `Food`, `Extras`, `Help`, `Context Menu (PopupMenu1)`, `Inline Overlay (Recipe composition)` | **PASS** |
| **Modal Inti (`ui/modals.js`)** | `TEnergy (Energy requirement:)`, `TEnergy > Info`, `TGrafikFormG (Weight reduction Chart)`, `TGrafikFormG (Weight gain Chart)`, `TSearch (Food search)`, `TUberschriften (Headings)`, `TLebensmittelwahl (Food selection)`, `TPortionen (Selection of portions)`, `TPortionSize (Portionsbilder)`, `TPortionen (FFQ Mode daily/weekly/monthly)`, `TNaehrstoffwahl (Nutrient selection - All preset)`, `TGrafikForm (Diagram Chart)`, `TGrafikFormN (Sorting Chart)`, `InputBox (Adjusting of energy)`, `TOptionen (Options)`, `TEmpfehlungen (Recommendations)`, `Help Contents (help.chm TOC)`, `TIntro (Help > Info)` | **PASS** |
| **Modal Grup B (`ui/modals_extra.js`)** | `TManalys (Multi-analysis)`, `TManalys > Chart`, `TEinkauf (Shopping list)`, `FFQ Change structure`, `TInterview (Diet History)`, `TInterview > Contents`, `TLebensmittel (Modify food DB - Table)`, `TLebensmittel (Modify food DB - Vertical View)`, `TFoodselform (.fta selector)`, `TGesamtBls (Include more foods)`, `TPortionsgroessen (Portion sizes)`, `TPortionsgroessen (+ 131 Units Insert)`, `TRezepte (Recipes)`, `TBeschreibungen Tab 1..4 (Nutrients, Headings, Activities, Deficit)`, `TFKonvert (Import previous version)`, `Tanth_cf (Anthropometry)`, `TGrafikAnthro (Anthropometry Chart)` | **PASS** |
| **Total Pelanggaran** | **102 / 102 pemeriksaan (51 per viewport)** | **`0` violations (`PASS`)** |
