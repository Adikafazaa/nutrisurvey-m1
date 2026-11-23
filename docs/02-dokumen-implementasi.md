# Dokumen Implementasi — NutriSurvey M1 (Native UX + Spreadsheet Grid)

Dokumen ini menetapkan standar struktur kode, kontrak data Rust–UI, urutan pengerjaan per milestone, dan checklist verifikasi agar implementasi desain dari [01-analisis-dan-perancangan-ux-spreadsheet.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/01-analisis-dan-perancangan-ux-spreadsheet.md) berjalan rapi, konsisten, dan bebas regresi.

---

## 1. Prinsip Kode & Arsitektur Modular

1. **Single Source of Truth untuk Perhitungan**: Semua perhitungan gizi, konversi energi (`KCAL_FACTOR = 4.184`), faktor Atwater (`17 / 37 / 17 / 29`), rekomendasi `12/30/58%`, parsing/ekspor berkas biner (`.dat`, `.rcd`, `.epl`), serta rumus `TEnergy` (`FUN_0048a778`) **hanya berada di Rust (`src-tauri/src/core.rs`)**. Frontend (`ui/`) hanya bertugas merender data, mengelola interaksi grid/modal, clipboard baris, dan history Undo/Redo.
2. **Command Handler Tipis (`main.rs`)**: `main.rs` hanya mengelola `AppState`, validasi argumen dasar, pemanggilan fungsi `core.rs`, dan serialisasi Tauri IPC.
3. **Frontend Terpisah Rapi Tanpa Build Step Rumit**: Tetap memakai static asset bawaan Tauri di `ui/` dengan ES Modules (`<script type="module" src="app.js">`) agar setiap bagian kecil, terbaca, dan mudah dirawat:
   - `ui/app.js` — Inisialisasi aplikasi, koordinasi Tauri IPC, sinkronisasi state <-> render.
   - `ui/state.js` — State tunggal aplikasi, helper `commitMutation(...)`, dan Undo/Redo stack.
   - `ui/grid.js` — Render `StringGrid`, sticky headers, scroll sync, seleksi sel/multi-baris, keyboard handler, context menu klik-kanan (`PopupMenu1`).
   - `ui/header.js` — Menu bar dropdown, toolbar, control bar (`ComboBox1`, label `.rcd`, `Portion`, `Days`), dan `Display options` (`Print Box`, `TA`, `AN`, `FA`, `MA`, `NC`).
   - `ui/modals.js` — Renderer dan handler modal dialog native (`TLebensmittelwahl`, `TPortionen`, `TUberschriften`, `TSearch`, `TSort_Form`, `TOptionen`, `TNaehrstoffwahl`, `TEnergy`, `TAusdruck`, `TGrafikForm`, dll.).
   - `ui/icons.js` — Definisi SVG ikon toolbar & UI agar tidak mengotori `index.html`.
4. **Kepatuhan Seragam (`serde`)**: Semua struct IPC memakai `#[serde(rename_all = "camelCase")]` (atau pertahankan kontrak eksisting pada command lama `load_dataset`, `search_foods`, `import_epl`, `save_epl`, `save_csv`, `compute_plan` selama masih dipakai) dan konsisten pada semua command baru agar tidak terjadi ketidakcocokan nama field JS vs Rust.
5. **Jaga Golden Parity**: Command dan unit test lama di `core.rs` (`parse_diet_epl`, `export_diet_epl`, `analyze_plan`) **tidak boleh rusak** selama penambahan fitur spreadsheet.

---

## 2. Kontrak Data & Tauri IPC

### 2.1 Model Spreadsheet & Konfigurasi Baru di `core.rs`

```rust
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum GridRowKind {
    Empty,
    Heading,
    Food,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GridRow {
    pub kind: GridRowKind,
    pub code: String,   // Kode pangan 7-char untuk Food, "" untuk Heading/Empty
    pub name: String,   // Nama pangan atau teks heading (mis. "BREAKFAST")
    pub grams: f32,     // Gram untuk Food, 0.0 untuk Heading/Empty
    pub meal: String,   // Konteks heading meal terdekat di atas baris ini
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RowDisplayValues {
    pub energy: Option<f32>,          // None untuk baris Empty/Heading atau nilai < 0
    pub nutrients: Vec<Option<f32>>,  // Urutan persis sesuai display_indices aktif
}
```

### 2.2 Preset Nutrien (`winebis.ini` Parity)

Definisikan konstanta preset di `core.rs` (menggunakan indeks **0-based**, yaitu nilai 1-based `winebis.ini` dikurangi `1`):
- `Standard` (24): `[0, 1, 2, 3, 4, 5, 8, 126, 131, 9, 11, 13, 16, 17, 21, 24, 27, 28, 29, 30, 31, 32, 35, 36]` *(sama dengan `DEFAULT_DISPLAY_INDICES` yang sudah ada)*.
- `Main nutrients` (9): `[0, 1, 2, 3, 4, 5, 8, 126, 131]`.
- `Fats` (46), `Amino acids` (25), `Vitamins` (20), `Minerals` (14), `All` (seluruh indeks valid `0..133` atau `0..223` sesuai `meta`).

### 2.3 Daftar Tauri Commands (`main.rs`)

| Command | Input Utama | Output | Keterangan |
|---|---|---|---|
| `load_dataset` *(sudah ada, diperluas)* | `dir` | `LoadedDatasetInfo` + `meta` (daftar `NutrientMeta`) + `presets` | UI memerlukan `meta` untuk `Choose nutrients (F3)`, header kolom grid, dan modal `TSearch`. |
| `import_epl_grid` | `path` | `{ rows: Vec<GridRow>, footerLines: Vec<String> }` | Mempertahankan urutan baris heading, entri pangan, dan baris pemisah + footer asli `.epl`. |
| `save_epl_grid` | `path, rows, footerLines` | `()` | Mengekspor `.epl` identik native (encode CP1252, menyertakan 2 baris footer agar `nutrisurvey.exe` membuka semua item). |
| `compute_workspace` | `rows, activeRow, displayIndices, recFile, recGroupIndex, kcal, days, use123058, targetEnergyKcal, displayMode` | `WorkspaceAnalysis` | **Satu panggilan terpadu** tiap state berubah: mengembalikan `gridValues: Vec<RowDisplayValues>`, `analysis: PlanAnalysis` (`TA`/`AN`/`MA`/`FA` sesuai `displayMode`), dan `selectedFoodMeta` (opsi porsi baris aktif). |
| `search_foods_advanced` | `query, groupPrefixes, criteria, useNormalPortion, limit` | `Vec<FoodSearchHit>` | Mendukung lookup cepat `TLebensmittelwahl` (nama, nomor baris `1..N`, prefix kode BLS) maupun pencarian multi-syarat `TSearch` (`>`, `<`, `=`, `density`). |
| `compute_energy_req` | `EnergyInput` (sex, age, heightCm, weightKg, palIndex, activityMinutes[9], fatPct, waistCm, hipCm) | `EnergyOutput` (`bmrKj`, `activityKj`, `totalKj`, `bmrKcal`, `activityKcal`, `totalKcal`, `bmi`, `bmiOptRange`, `idealWeightKg`) | Menggunakan rumus asli hasil disassembly `FUN_0048a778` & `FUN_005725c0`. |
| `get_deficit_foods` | `items, displayIndices, recFile, recGroupIndex, kcal, days, use123058, targetEnergyKcal` | `Vec<DeficitGroup>` | Membaca `DECKUNG.DAT` untuk nutrien `< 100%` rekomendasi. |
| `get_food_group_distribution` | `items, displayIndices, kcal, days` | `FoodGroupDistReport` | Membaca `gruppen.dat` (+ breakdown resep `rezepte.dat`) dan menghitung kontribusi `%` per kelompok pangan. |
| `get_recommendations_table` / `save_recommendations_table` | `recFile` (+ edited groups) | `Vec<RecGroup>` | Untuk modal `TEmpfehlungen` (baca/edit `.rcd`). |

> **Catatan efisiensi**: Menggabungkan perhitungan sel grid + panel kanan (`TA`/`AN`/`FA`/`MA`) dalam satu `compute_workspace` mencegah UI melakukan banyak pemanggilan IPC paralel per ketikan/navigasi serta menjamin angka grid dan panel kanan selalu tersinkronisasi dari snapshot yang sama.

---

## 3. Konvensi UI, CSS & Aksesibilitas (`index.html`, `styles.css`)

### 3.1 Struktur Layout Viewport (`body { height: 100vh; overflow: hidden; }`)

```text
.app-shell (flex-direction: column; height: 100vh)
├── .titlebar-strip        -> "NutriSurvey M1 — [namafile.epl*]" (tanpa badge ARM64/Core)
├── .menubar               -> File | Edit | Calculations | Food | Extras | Help  (+ status data dir di kanan)
├── .native-panel-header   -> Grid 2-area: [Kiri: .toolbar-row + .control-row] | [Kanan: .display-options-box]
└── .workspace             -> Grid 2-area: [Kiri: .grid-pane (flex: 1)] | [Kanan: .analysis-pane (260px)]
    (Saat mode NC aktif: .analysis-pane tersembunyi & .grid-pane melebar 100% identik FUN_005595b0)
```

### 3.2 Aturan CSS Wajib Spreadsheet & Scrollbars
- **Container Grid (`.grid-scroll`)**: `flex: 1; min-width: 0; min-height: 0; overflow: auto; position: relative;` — wajib `overflow: auto` agar scrollbar vertikal & horizontal aktif kapan saja konten melebihi viewport.
- **Freeze Panes**:
  - `thead th`: `position: sticky; top: 0; z-index: 2; background: var(--surface-header);`
  - Kolom indeks baris (`th.col-idx`, `td.col-idx`): `position: sticky; left: 0; z-index: 1; background: var(--surface-header);`
  - Sudut kiri-atas (`thead th.col-idx`): `z-index: 3;`
  - Saat tombol `&Fixieren` aktif pada `TLebensmittelwahl`, pola `sticky left` yang sama diterapkan ke kolom nama pangan.
- **Custom Scrollbar Konsisten (Light & Dark)**:
  - `::-webkit-scrollbar { width: 11px; height: 11px; }` dengan warna track dan thumb bertoken `--scroll-track` / `--scroll-thumb` agar thumb jelas terlihat & mudah di-drag pada WebView2 Windows maupun WebKit macOS.
- **Sel & Baris**:
  - Sel aktif (`.cell-active`): outline `2px solid var(--accent); outline-offset: -2px;`.
  - Seleksi multi-baris (`.row-selected`): latar `var(--selection-bg)`.
  - Baris heading (`.row-heading`): teks **semibold**, latar tint halus, tanpa angka pada `Amount`/`Energy`/nutrien.
  - Sel angka (`Amount`, `Energy`, nutrien): `text-align: right; font-variant-numeric: tabular-nums;`.

### 3.3 Konvensi Event & Keyboard Handler
1. **Priority Stack Keyboard (`keydown` global)**:
   - Prioritas 1: Jika **menu dropdown** terbuka -> `Escape` menutup menu, panah navigasi item menu.
   - Prioritas 2: Jika **modal dialog** terbuka -> `Escape` tutup/batal, `Enter` submit default (kecuali di `<textarea>`), keyboard grid dikunci.
   - Prioritas 3: Jika **inline input sel (`Food` / `Amount`)** sedang aktif -> `Enter` commit (untuk `Food`: buka `TLebensmittelwahl` tersaring query sel; untuk `Amount`: jika `'p'` buka `TPortionen`, else commit angka gram), `Tab` commit & pindah kolom, `Escape` batal edit tanpa menyentuh Undo stack; `Ctrl+Z`/`Ctrl+Y` memakai undo teks lokal browser selama masih mengetik di `<input>`.
   - Prioritas 4: **Mode navigasi grid**:
     - `Arrows` pindah sel (`activeCell`) + `ensureCellVisible()`.
     - `Shift+Arrows` memperluas seleksi rentang baris (`selectionStart..selectionEnd`).
     - `Tab` / `Shift+Tab` pindah kolom `Food <-> Amount`.
     - `F2` / ketik karakter alfanumerik langsung memulai edit sel aktif (`Food` atau `Amount`).
     - `Insert` sisip baris kosong, `Delete`/`Ctrl+Delete` kosongkan isi baris.
     - `Ctrl+Z` (`undo`), `Ctrl+Y`/`Ctrl+Shift+Z` (`redo`), `Ctrl+X/C/V` (`cut/copy/paste` baris), `Ctrl+N/O/S`, `Ctrl+U/E/P/G/D/F`, `F3`, `F1`.

---

## 4. State Tunggal & Engine Undo/Redo (`ui/state.js`)

```js
export const state = {
  loaded: false,
  dataDir: "",
  currentFilePath: null,
  dirty: false,
  footerLines: [],

  // Data dokumen & grid
  rows: [],              // Minimal 100 baris { kind, code, name, grams, meal }
  activeCell: { row: 0, col: 2 },
  rowSelection: null,    // { startRow, endRow } atau null
  clipboardRows: [],

  // Pengaturan analisis & tampilan (persisten ke localStorage)
  displayMode: "TA",     // "TA" | "AN" | "FA" | "MA" | "NC"
  recFile: "dge2000.rcd",
  recGroupIndex: 0,
  days: 1,
  kcal: true,
  use123058: false,
  targetEnergyKcal: null,
  showCodeCol: false,
  showPortionCol: false,
  displayIndices: [...], // Default 24 indeks (Standard)
  printNutrientIndices: [0, 4],

  // Metadata dari backend
  meta: [],              // 224 NutrientMeta
  groups: [],            // gruppen.dat
  recFiles: {},          // map nama .rcd -> labels[]
  presets: {},           // 7 preset TNaehrstoffwahl
  workspaceResult: null, // hasil compute_workspace terakhir

  // Undo / Redo
  history: { past: [], future: [], maxSize: 100 },
};
```

**Aturan Mutasi (`commitMutation(mutatorFn)`):**
1. Ambil snapshot sebelum mutasi: `{ rows: structuredClone(state.rows), activeCell: { ...state.activeCell }, days: state.days }`.
2. Jalankan `mutatorFn(state)` dan hitung ulang konteks `meal` tiap baris berdasarkan `Heading` di atasnya.
3. Hanya jika `rows` atau `days` benar-benar berubah, dorong snapshot ke `history.past` (pangkas ke `100` entri), kosongkan `history.future = []`, set `state.dirty = true`.
4. Panggil `renderAll()` + `syncWorkspace()`.
5. **`File -> New` dan `File -> Open .epl`**: reset `history.past = []`, `history.future = []`, `dirty = false`.

---

## 5. Rencana Implementasi Bertahap & Checklist Verifikasi

Setiap milestone harus lulus verifikasi sebelum lanjut ke milestone berikutnya dan di-commit terpisah ke git agar histori perubahan bersih.

### Milestone 1 — Backend Core & IPC (`core.rs`, `main.rs`)
- [ ] Tambah `GridRowKind`, `GridRow`, `RowDisplayValues`, `NUTRIENT_PRESETS`, `parse_diet_epl_grid`, `export_diet_epl_grid`.
- [ ] Tambah `compute_row_values`, `analyze_meal` (`MA`), `analyze_single_food` (`FA`), dan helper `analyze_plan_with_indices`.
- [ ] Tambah `compute_energy_requirement` (rumus `FUN_0048a778` + `FUN_005725c0`), `parse_deckung` (`DECKUNG.DAT`), dan `compute_food_group_distribution` (`gruppen.dat`).
- [ ] Ekspos `compute_workspace`, `import_epl_grid`, `save_epl_grid`, `search_foods_advanced`, `compute_energy_req`, `get_deficit_foods`, `get_food_group_distribution`, `get_recommendations_table` / `save_recommendations_table` di `main.rs`.
- [ ] **Verifikasi**: `cargo test` lulus semua test lama (golden `diet.epl`) + test baru (`FA`, `MA`, `compute_row_values`, `TEnergy`, `GridRow` `.epl` round-trip).

### Milestone 2 — Header Native, Layout 2-Panel, Scrollbar & Mode `TA..NC`
- [ ] Perbarui `index.html` & `styles.css`: judul bersih `NutriSurvey M1` (tanpa badge `ARM64 / Core`), Menu Bar (`File`, `Edit`, `Calculations`, `Food`, `Extras`, `Help`), Toolbar (`icons.js`: 17 ikon native + Undo/Redo), Control Bar (`ComboBox1`, label `.rcd` `DGE2000`, `Portion`, `Days` input+stepper), dan `Display options` (`Print Box`, `TA`, `AN`, `FA`, `MA`, `NC`).
- [ ] Implementasi `NC` hiding `#analysis-panel` + widening `#grid-pane` 100%, serta scrollbar vertikal/horizontal + freeze pane headers (`Light` & `Dark`).
- [ ] **Verifikasi**: Uji responsivitas header di ukuran jendela `1024x700` s.d. `1440x900`, switch mode `TA/AN/FA/MA/NC`, dan visual scrollbar.

### Milestone 3 — Spreadsheet Grid & Undo/Redo (`grid.js`, `state.js`, `app.js`)
- [ ] Render `100` baris awal (otomatis bertambah), kolom `#`, optional `Code`, `Food`, `Amount`, optional `Portion`, `Energy`, serta kolom nutrien terpilih.
- [ ] Implementasi navigasi keyboard penuh, edit inline `Food` (`Enter` -> `TLebensmittelwahl`) & `Amount` (`p`/`Enter` -> `TPortionen`), Cut/Copy/Paste multi-baris, Insert line, Delete contents, Delete empty lines, context menu klik-kanan (`PopupMenu1`).
- [ ] Hubungkan semua mutasi ke `commitMutation()` + shortcut `Ctrl+Z` / `Ctrl+Y` (`Ctrl+Shift+Z`) + state `disabled` tombol Undo/Redo.
- [ ] **Verifikasi**: Buka `diet.epl`, lakukan edit gram, sisip baris, cut/paste, sort, lalu Undo/Redo berkali-kali dan pastikan angka `TA`, `AN`, `FA`, `MA` identik dengan `nutrisurvey.exe`.

### Milestone 4 — Modal Dialog Inti Native (`modals.js`)
- [ ] **Input Grid**: `TLebensmittelwahl` (`Sort`, `Fixieren` kolom nama), `TPortionen` (satuan porsi, tombol faktor `1..9`, `other amount`), `TUberschriften` (`Ctrl+U`).
- [ ] **Pencarian & Pengolahan**: `TSearch` (`Ctrl+F`), `TSort_Form`, `TOptionen` (`kcal/kJ`, `Fixed vs 12/30/58%`, kolom `Portion`, printout nutrients), `TNaehrstoffwahl` (`F3`, 7 presets + reorder), `TEmpfehlungen`.
- [ ] **Kalkulasi & Output**: `TEnergy` (`Ctrl+E`), `TGrafikForm` (`Ctrl+G`), `TAusdruck` (`Ctrl+P`) & Print Box (`SpeedButton25`), `Foods for deficit supply` (`Ctrl+D`), `Food group distribution`, `Adjust energy`, `Help`/`TIntro`.
- [ ] Menu fase lanjutan yang belum dibangun pada tahap ini (`Client database`, `Anthropometry`, `Linear Programming`, `Recipe editor`, `Multiple plans`, `Shopping list`, `Interview`, `FFQ`) tetap tampil di struktur menu sebagai item `disabled` terlabel jelas agar tata letak menu identik tanpa tombol rusak.
- [ ] **Verifikasi**: `cargo test`, `cargo build --release`, dan uji end-to-end setiap modal terhadap output `nutrisurvey.exe`.
