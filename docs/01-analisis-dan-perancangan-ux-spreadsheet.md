# Analisis dan Perancangan Redesign UX, Spreadsheet Grid, Header Native, Scrollbar, dan Undo/Redo — NutriSurvey M1

Dokumen ini menjadi acuan teknis sebelum implementasi perubahan UI/UX dan perluasan model data pada **NutriSurvey M1** (`D:\KULIAH-2\SAYANGG\nutrisurvey-m1`), dengan memetakan struktur native `nutrisurvey.exe` (`TMain` DFM & `decompiled_core.c`) ke sistem desain modern **NutriSurvey M1**.

---

## 1. Analisis Gap: Kondisi Saat Ini vs Native `nutrisurvey.exe`

| Aspek | Kondisi Saat Ini (`nutrisurvey-m1` MVP) | Target Desain (`nutrisurvey.exe` UX + Desain M1) |
|---|---|---|
| **Title Bar** | Menampilkan `NutriSurvey` + badge `ARM64 / Core` | Judul bersih **`NutriSurvey M1`** (+ nama berkas aktif, mis. `NutriSurvey M1 — diet.epl`), **tanpa** tulisan `ARM64 / Core`. |
| **Header & Navigasi** | Hanya 1 baris `.topbar` dengan 4 tombol (`Select Data Folder`, `Open .epl`, `Save .epl`, `Export CSV`). | Terdiri atas **Menu Bar**, **Toolbar** (ikon aksi), **Control Bar** (`ComboBox1`, label `.rcd`, `Portion`, `Days`), dan **Action Panel (`Display options`)** di sisi kanan header. |
| **Layout Utama** | 3 kolom (`search-panel` \| `plan-panel` \| `summary-panel`). Pencarian selalu memakan ~28% lebar layar. | **2 area identik native**: Spreadsheet Grid (`StringGrid1`) dominan di kiri/tengah + Panel Analisis (`ListBox1`) di kanan (~240–270 px). Input pangan di grid mengikuti alur native: ketik kata kunci/nomor/awalan kode di sel `Food` + `Enter` untuk membuka modal **`TLebensmittelwahl`**, klik kanan grup `(B)..(_)`, atau **`Food Search` (`Ctrl+F`)**. |
| **Representasi Rencana Diet** | Tabel sederhana per item (`DietItem { meal, grams, code, name }`), selalu menyaring/mengelompokkan meal tanpa baris kosong eksplisit atau kolom nutrien per sel. | **Spreadsheet Data Grid** (`1..N` row header, fixed column header, sel editable/navigable via keyboard), menyimpan **baris makanan**, **baris heading meal**, dan **baris kosong** agar indeks baris, *Insert line*, *Cut/Copy/Paste*, dan round-trip `.epl` identik dengan native. |
| **Panel Analisis Kanan** | Menampilkan Total Analysis (`TA`) + % rekomendasi (`AN`) sekaligus secara statis. | Dikendalikan oleh kotak **`Display options`**: tombol **Print Box** + 5 mode **`TA`**, **`AN`**, **`FA`**, **`MA`**, **`NC`**. |
| **Scrollbars** | Scroll tergantung container biasa tanpa header/index kolom beku (*freeze pane*). | **Vertical & Horizontal Scrollbar** eksplisit pada Spreadsheet Grid (dengan *sticky* header kolom & kolom indeks baris) serta scrollbar mandiri pada panel kanan. |
| **Undo / Redo** | Belum tersedia. | History stack terintegrasi ke seluruh mutasi grid & kontrol (`Ctrl+Z` / `Ctrl+Y` / toolbar / menu `Edit`). |

---

## 2. Prinsip Visual: "Native UX, M1 Design"

1. **Tata Letak & Kebiasaan Pakai Identik Native**: Pengguna yang terbiasa dengan NutriSurvey 2007 langsung mengenali letak menu, urutan ikon toolbar, posisi dropdown target rekomendasi, stepper `Days`, tombol `Portion`, kotak `Display options` (`TA/AN/FA/MA/NC`), dan grid di tengah.
2. **Estetika Modern NutriSurvey M1**:
   - Pertahankan token warna Apple-native Light/Dark pada `ui/styles.css` (permukaan bersih, border halus `1px`, sudut membulat konsisten, kontras tinggi untuk angka `tabular-nums`, aksen biru sistem untuk sel aktif dan status tombol terpilih).
   - Gunakan ikon vektor SVG monokrom/duotone modern sebagai pengganti bitmap 16-bit tahun 2000-an, dengan tooltip teks dan shortcut identik native.
   - Hindari *chrome* berlebihan atau abstraksi UI baru yang tidak diminta—setiap kontrol langsung terhubung ke aksi nyata atau ditandai jelas status dukungannya.

---

## 3. Perancangan Header Area

Merujuk ke tata letak `TMain` (`Panel1`, `MainMenu1`, `GroupBox1`) pada DFM native, area atas aplikasi dibagi menjadi:

```text
+---------------------------------------------------------------------------------------------------+
| Title Bar:  NutriSurvey M1 — diet.epl                                              [ - ] [ □ ] [x]|
+---------------------------------------------------------------------------------------------------+
| Menu Bar:   File   Edit   Calculations   Food   Extras   Help                    [Data: ...\DAT]  |
+-----------------------------------------------------------------------------------+---------------+
| Toolbar:   [New][Open][Save] | [Undo][Redo] | [Cut][Copy][Paste] |                | Display       |
|            [Ins][Del][Head] | [E.Req][Print][Chart] | [Search][Nutr] | [Anthro][?]| options       |
+-----------------------------------------------------------------------------------+ [Print]       |
| Control:   [Women 19-24 years     v]  DGE2000   [Portion]   [ 1 ▲▼ ] Days         | [TA][AN][FA]  |
|                                                                                   | [MA][NC]      |
+-----------------------------------------------------------------------------------+---------------+
```

### 3.1 Title Bar
- Teks window title & header branding: **`NutriSurvey M1`** (plus `— <namafile>.epl` jika berkas aktif tersimpan/dibuka, serta indikator `*` jika *unsaved changes*).
- **Dihapus**: `<span class="badge">ARM64 / Core</span>`.
- Di sisi kanan Menu Bar tetap disediakan pill status kecil folder data aktif (mis. `bls.dat loaded`) agar pengguna dapat mengganti folder data (`Select Data Folder`) dengan sekali klik tanpa mengganggu tata letak utama.

### 3.2 Menu Bar (`MainMenu1` Native Mapping)

Susunan menu utama identik dengan `nutrisurvey.exe` versi Inggris:

1. **`File`**
   - `New` (`Ctrl+N`) — Bersihkan grid ke lembar kosong default (konfirmasi jika ada perubahan belum disimpan)
   - `Open...` (`Ctrl+O`) — Buka berkas `.epl`
   - `Save` (`Ctrl+S`) — Simpan ke path aktif (atau *Save As* jika belum pernah disimpan)
   - `Save as...` — Simpan ke berkas `.epl` baru
   - `Export CSV...` — *(tambahan M1 yang sudah ada)* ekspor hasil ke CSV
   - *Separator* + daftar **Recent Files (`1..4`)** — Simpan max 4 path terakhir di `localStorage`
   - `Select Data Folder...` — Pilih folder `NUTRISURVEY` / `bls.dat`
   - `Exit` (`Alt+F4`)
2. **`Edit`**
   - `Undo` (`Ctrl+Z`) *(baru)*
   - `Redo` (`Ctrl+Y` / `Ctrl+Shift+Z`) *(baru)*
   - *Separator*
   - `Cut` (`Ctrl+X`) — Potong baris/sel terpilih ke clipboard internal
   - `Copy` (`Ctrl+C`) — Salin baris/sel terpilih
   - `Paste` (`Ctrl+V`) — Tempel pada posisi baris aktif
   - `Delete contents` (`Ctrl+Del` / `Delete`) — Kosongkan isi sel/baris tanpa menghapus indeks baris
   - `Insert line` (`Insert`) — Sisipkan 1 baris kosong di atas baris aktif
   - `Delete empty lines` — Rapikan semua baris kosong di antara entri
   - `Headings...` (`Ctrl+U`) — Dialog/picker sisip heading meal (`BREAKFAST`, `1. BREAK`, `LUNCH`, `2. BREAK`, `DINNER`, `IN BETWEEN`, atau teks kustom)
   - `Information for the food record` — Ringkasan metadata/catatan file `.epl`
3. **`Calculations`**
   - `Energy requirement...` (`Ctrl+E`) — Kalkulator kebutuhan energi / `target_energy_kcal` (terhubung ke parameter `target_energy_kcal` yang sudah ada di `core.rs`)
   - `Printout of the current food record` (`Ctrl+P`) — Cetak / pratinjau laporan rencana diet
   - `Diagram` (`Ctrl+G`) — Grafik visualisasi distribusi makro & % rekomendasi
   - `Foods for deficit supply` (`Ctrl+D`) *(Fase Lanjutan)*
   - `Food group distribution` *(Fase Lanjutan)*
   - `Sorting the food record for nutrient content` — Urutkan item berdasarkan kolom nutrien terpilih
   - `Adjusting the energy of the current food record` *(Fase Lanjutan)*
   - `Analysis of several food records...`, `Shopping list...`, `Food Frequency`, `Diet history...` *(Fase Lanjutan — ditampilkan `disabled` dengan tooltip `Coming in next phase` agar struktur menu tetap utuh tanpa menipu pengguna)*
4. **`Food`**
   - `Search foods for nutrients...` (`Ctrl+F`) — Modal pencarian database `bls.dat` + filter kategori pangan
   - `Change portion sizes...` — Buka dialog *Portion* untuk baris aktif (sama dengan tombol `Portion`)
   - `Modify food database...`, `Include more foods from other databases...`, `Save food record as recipe`, `Change a recipe...`, `Save foods in a file`, `Import foods from file` *(Fase Lanjutan — ditandai nonaktif sementara sampai modul editor `.dat`/resep dibuat)*
5. **`Extras`**
   - `Options...` — Pengaturan tampilan grid (unit `kcal` vs `kJ`, toggle **tampilkan kolom `Portion`**, toggle **12/30/58%**, light/dark theme)
   - `Choose nutrients...` (`F3`) — Pilih urutan & daftar kolom nutrien aktif di spreadsheet (default `DEFAULT_DISPLAY_INDICES` 24 nutrien)
   - `Read and change recommendations...` — Pilih berkas `.rcd` (`DGE2000`, `RDA`, `FAO-WHO`, dll.) dan lihat tabel nilainya
   - `Individual anthropometric assessment` *(Fase Lanjutan)*
6. **`Help`**
   - `Contents...` (`F1`) — Panduan singkat shortcut & penggunaan NutriSurvey M1
   - `Info` — Tentang aplikasi & versi parser/engine

> **Catatan kesederhanaan (Menu Popup Klik-Kanan di Grid)**: Klik kanan pada sel makanan membuka context menu ringkas identik `PopupMenu1`: `Portions`, `Insert line`, `Cut`, `Copy`, `Paste`, `Delete contents`.

### 3.3 Toolbar (Pemetaan 1:1 Screenshot Native + Undo/Redo)

Berdasarkan gambar toolbar native (`uploaded_media_1795459617216.png`) dan `tmain_dfm.txt`, susunan tombol dari kiri ke kanan beserta pemisah grupnya:

| Grup | Ikon / Aksi | Komponen Native | Status Implementasi |
|---|---|---|---|
| **File** | **New**, **Open**, **Save** | `SpeedButton3`, `SpeedButton1`, `Sicherb` | Aktif penuh |
| **History** *(baru)* | **Undo**, **Redo** | *(tambahan M1)* | Aktif penuh (disabled bila stack kosong) |
| **Clipboard** | **Cut**, **Copy**, **Paste** | `SpeedButton22`, `SpeedButton23`, `SpeedButton24` | Aktif penuh (internal row clipboard + text fallback) |
| **Grid Row** | **Insert empty line**, **Delete line contents**, **Headings** | `SpeedButton8`, `SpeedButton9`, `SpeedButton11` | Aktif penuh |
| **Analysis** | **Energy requirement**, **Printout/Report**, **Chart** | `SpeedButton14`, `SpeedButton15`, `SpeedButton18` | `Energy req` & `Print` (HTML print view) & `Chart` (ringkasan bar/donut modal) |
| **Database & Columns** | **Food Search (`Ctrl+F`)**, **Nutrient selection (`F3`)** | `SpeedButton16`, `SpeedButton17` | Aktif penuh |
| **Anthropometry** | **Anthropometry** | `SpeedButton26` / `SpeedButton2` | Placeholder dialog / Fase Lanjutan |
| **Help** | **Help (`F1`)** | `SpeedButton19` | Aktif penuh (shortcut cheat sheet & info) |

### 3.4 Control Bar
Ditempatkan tepat di bawah Toolbar (sejajar kiri sebelum `Display options`):
1. **Dropdown Comparison Group (`ComboBox1`)**: `<select>` berisi daftar `RecGroup` dari berkas `.rcd` aktif (mis. `Women 19-24 years`, `Men 19-24 years`, dst.). Perubahan langsung memicu kalkulasi ulang `AN` (% rekomendasi).
2. **Label Teks `.rcd` Aktif (`Label2`)**: Teks seperti **`DGE2000`** (diambil dari nama file `.rcd` tanpa ekstensi atau header file). Klik label ini membuka pemilih cepat berkas `.rcd` yang tersedia di folder data (`dge2000.rcd`, `rda.rcd`, `fao.rcd`, dll.).
3. **Tombol `Portion`**: Membuka popover/modal daftar `PortionOption` milik pangan pada baris aktif (mis. `1 cup (240 g)`, `1 piece (85 g)`). Jika baris aktif bukan baris pangan atau tidak punya opsi porsi, tombol tetap terlihat (disabled halus atau menampilkan informasi).
4. **Input Angka `Days` (`Edit1` + `UpDown1` + `Label1`)**: Input numerik kompak (`min=1`, `max=365`, `step=1`) dengan tombol stepper `-`/`+` (atau panah atas/bawah) dan label **`Days`**. Memengaruhi pembagi harian pada `TA` & `AN` identik `FUN_0055e9b0`.

### 3.5 Action Panel: `Display options` (`GroupBox1`)
Diletakkan di **sudut kanan header**, membentang setinggi gabungan Toolbar + Control Bar persis seperti `GroupBox1` di `TMain`:
- Kontainer berkelompok dengan border halus dan label judul **`Display options`**.
- Berisi 6 tombol kompak dalam satu baris/grid rapi:
  1. **Print Box (`SpeedButton25`)**: Ikon printer — mencetak/ekspor teks isi panel analisis kanan saat ini.
  2. **`TA`** (*Total analysis* — `SpeedButton6`, `Tag 219`): Ringkasan total asupan harian (`total / days`), distribusi makronutrien (% energi Protein/Fat/Carb), dan nilai tiap nutrien terpilih.
  3. **`AN`** (*% of recommendation* — `SpeedButton5`, `Tag 220`): Persentase kecukupan & bar visual terhadap grup `.rcd` terpilih (atau target energi + `12/30/58%`).
  4. **`FA`** (*Food analysis* — `SpeedButton10`, `Tag 221`): Profil gizi **per 100 g** dan per porsi saat ini untuk pangan pada **baris aktif** di spreadsheet.
  5. **`MA`** (*Meal analysis* — `SpeedButton12`, `Tag 222`, `FUN_0055e1ec`): Total gizi + distribusi makro `(XX%)` hanya untuk **blok waktu makan (meal)** tempat baris aktif berada (antara heading meal terdekat di atas hingga heading meal berikutnya di bawah).
  6. **`NC`** (*Nutrient content* — `SpeedButton13`, `Tag 223`, `FUN_005595b0` baris 2485–2493): Pada biner native, mode `NC` (`NA`) **menyembunyikan panel kanan (`ListBox1.Visible := False`) dan melebarkan Spreadsheet (`StringGrid1.Align := alClient`)** memenuhi seluruh workspace agar seluruh kolom kandungan nutrien per makanan di grid terlihat leluasa tanpa terpotong. Memilih `TA`/`AN`/`FA`/`MA` kembali memunculkan `ListBox1` di kanan.

---

## 4. Perancangan Main Workspace (Spreadsheet Grid + Panel Analisis)

### 4.1 Struktur Data Baris Spreadsheet (`GridRow`)
Saat ini `core.rs` hanya memodelkan `DietItem { meal, grams, code, name }`, yang cukup untuk ekspor `.epl` dasar tetapi belum merepresentasikan baris kosong atau baris heading secara eksplisit. Agar UX dan penomoran baris identik `TStringGrid` native:

```rust
pub enum GridRowKind {
    Empty,
    Heading,
    Food,
}

pub struct GridRow {
    pub kind: GridRowKind,
    pub code: String,   // Kode pangan 7 char (Food) atau ""
    pub name: String,   // Nama pangan (Food) atau teks heading mis. "BREAKFAST" (Heading)
    pub grams: f64,     // Jumlah gram (Food), 0.0 untuk Empty/Heading
    pub meal: String,   // Konteks meal hasil turunan dari heading di atasnya
}
```

**Aturan sinkronisasi `.epl` (Backward-Compatible dengan Golden Test):**
- Saat **import `.epl`**: baris yang diawali penanda heading atau meal header dipertahankan sebagai `GridRowKind::Heading`, baris pemisah sebagai `Empty` (bila ada), dan entri pangan sebagai `Food`, lalu tetap menghasilkan daftar `DietItem` identik untuk pengujian round-trip.
- Saat **save `.epl`**: baris `Empty` diabaikan pada output `.epl` terkompresi atau ditulis sesuai format `.epl` native (memastikan `save_epl` tetap lulus verifikasi bit-for-bit terhadap `diet_epl_golden.json`).
- Lembar kerja default (`New`) diawali minimal **50–100 baris** (`1..100`) seperti `TStringGrid`, dan otomatis bertambah jika pengguna menavigasi/menempel melewati baris terakhir.

### 4.2 Struktur Kolom Spreadsheet (`StringGrid1` Parity)

Mengacu pada `FUN_00557448` (`decompiled_core.c`):

| Col | Lebar Default | Header | Perilaku |
|---|---|---|---|
| **0 (Row Header)** | `44 px` | *(kosong / `#`)* | Fixed (`sticky left: 0`), menampilkan nomor baris `1, 2, 3, ...`, highlight ketika baris aktif. |
| **1 (Code)** | `0 px` *(hidden)* atau opsional `76 px` | `Code` | Menyimpan kode pangan internal (dapat ditampilkan via `Extras -> Options` bila dibutuhkan untuk audit). |
| **2 (Food)** | `240–280 px` (resizable) | `Food` | Sel editable. Untuk baris `Heading`, tampil **bold + latar halus + rata kiri** (mis. `BREAKFAST`). Untuk baris `Food`/`Empty`, ketik kata kunci/nomor pangan/awalan kode (`g`, `g3`, `_`) lalu tekan `Enter` untuk membuka **`TLebensmittelwahl`** (persis `bearbeitung_arbeitsblatt.htm`). |
| **3 (Amount)** | `84 px` | `Amount` | Sel numerik rata kanan (`tabular-nums`), menerima angka gram atau ketik **`p`** / tekan `Enter` untuk membuka modal **`TPortionen`** (*Portion sizes*). |
| **4 (Portion)** | `0 px` *(hidden default)* | `Portion` | Opsional via `Extras -> Options -> Column for portion measures`. Menampilkan satuan porsi cepat jika diaktifkan. |
| **5 (Energy)** | `90 px` | `Energy (kcal)` / `(kJ)` | Read-only terhitung otomatis: `(energy_per_100g / 100.0) * grams` (atau `kJ` saat unit `kJ`). |
| **6..N (Selected Nutrients)** | `86–104 px` / kolom | Nama singkat + unit (mis. `Protein (g)`) | Read-only terhitung otomatis untuk setiap nutrien pada daftar aktif (`DEFAULT_DISPLAY_INDICES` atau pilihan `F3`), dengan format desimal presisi identik `core.rs`. |

### 4.3 Interaksi & Navigasi Keyboard Spreadsheet
1. **Seleksi Sel & Highlight Baris**:
   - Menyimpan `activeCell = { row, col }` dan rentang seleksi baris opsional (`selectionRange` untuk Cut/Copy multi-baris via `Shift+Click` / `Shift+Arrow`).
   - Sel aktif memiliki focus ring biru 2px; row header & column header yang bersangkutan ikut tersorot (*highlight*).
2. **Inline Editing (Identik `nutrisurvey.exe`)**:
   - **Klik ganda**, **tekan `Enter` / `F2`**, atau **langsung mengetik karakter** saat fokus berada di sel `Food` (col 2) atau `Amount` (col 3) akan mengaktifkan mode edit sel.
   - **Di sel `Food`**: ketik bagian nama (huruf kecil, mis. `bread`), nomor urut pangan (mis. `25`), atau awalan kode BLS (`g`, `g3`, `_`), lalu tekan **`Enter`** untuk membuka modal **`TLebensmittelwahl`** yang langsung tersaring; tekan **`Enter`** atau klik ganda baris kandidat untuk memasukkannya ke worksheet dan memindahkan fokus ke kolom `Amount`. Klik kanan pada sel juga membuka `PopupMenu1` berisi daftar grup `(B)..(_)`.
   - **Di sel `Amount`**: mengetik angka gram lalu `Enter` / `Tab` memperbarui `grams` dan menghitung ulang seluruh sel serta panel kanan; mengetik **`p`** atau menekan `Enter` saat kosong membuka modal **`TPortionen`** (*Portion sizes*) yang juga mendukung shortcut tombol **`1`..`9`** untuk pengali porsi.
   - **`Escape`**: membatalkan edit sel yang sedang berlangsung tanpa mencatat entry Undo.
3. **Navigasi & Shortcut Baris**:
   - `ArrowUp/Down/Left/Right`: berpindah sel (otomatis *scroll into view* menjaga header tetap beku).
   - `Tab` / `Shift+Tab`: berpindah kolom `Food <-> Amount`.
   - `Insert`: menyisipkan baris kosong di posisi `activeCell.row`.
   - `Delete` / `Ctrl+Del`: mengosongkan baris aktif (menjadi `Empty`).
   - `Ctrl+X / Ctrl+C / Ctrl+V`: Cut / Copy / Paste satu atau beberapa baris penuh.

### 4.4 Kebutuhan Tambahan Backend (`src-tauri/src/core.rs` & `main.rs`)
Logika kalkulasi tetap 100% berada di Rust (`core.rs`) agar konsisten dan teruji:
1. **`compute_row_values(rows, selected_nutrient_indices, unit_kcal)`**: mengembalikan nilai `energy` + array nilai nutrien per baris food untuk merender sel grid tanpa menduplikasi rumus skala `(val / 100.0) * grams` di JavaScript (identik `FUN_005595b0` baris 2379–2470, termasuk menyembunyikan nilai sentinel `< 0.0`).
2. **`analyze_meal(rows, active_row, ...)`** *(mode `MA` / `FUN_0055e1ec`)*: mendeteksi batas heading di atas dan di bawah `active_row`, lalu memanggil logika agregasi + persentase energi makronutrien yang sama khusus untuk rentang baris meal tersebut.
3. **`analyze_single_food(code, grams, ...)`** *(mode `FA` / `FUN_005595b0` baris 2616–2970)*: mengembalikan profil **per 100 g** makanan di `active_row` beserta distribusi persentase energi makronutrien `(XX%)` (atau nol jika baris aktif kosong/heading).
4. **Mode `NC` (Grid Full-Width View)**: tidak memerlukan endpoint peringkat terpisah karena `NC` langsung memperluas tabel grid menggunakan hasil `compute_row_values` (menampilkan semua kolom nutrien per makanan pada baris grid); opsi pencarian/peringkat nutrien tersedia di modal `Food Search` (`TSearch`).

### 4.5 Vertical & Horizontal Scrollbar
- **Spreadsheet Viewport**: `.grid-scroll-container` memakai `overflow: auto;` (selalu mengizinkan scroll vertikal & horizontal).
- **Sticky Headers (Freeze Panes)**:
  - `thead th` menggunakan `position: sticky; top: 0; z-index: 2;`.
  - Kolom indeks `0` (`th.row-idx`, `td.row-idx`) menggunakan `position: sticky; left: 0; z-index: 1;`.
  - Sel sudut kiri-atas (`thead th.row-idx`) menggunakan `z-index: 3;` agar tidak tertutup saat scroll diagonal.
- **Right Analysis Panel (`ListBox1`)**: `.analysis-scroll-container` memakai `overflow-y: auto; overflow-x: auto;` dengan tinggi terikat ke viewport yang sama (`height: 100%`) sehingga panel kanan dan spreadsheet punya tinggi sejajar dan scrollbar independen.
- **Custom Scrollbar Styling M1**: `::-webkit-scrollbar` lebar/tinggi `10px–12px` dengan thumb kontras jelas pada mode terang maupun gelap agar draggable thumb selalu mudah terlihat di Windows WebView2 (tidak tersembunyi seperti overlay scrollbar tipis).

---

## 5. Perancangan Fitur Undo & Redo

### 5.1 Model History Stack
Gunakan pendekatan **Document Snapshot Stack** ringan pada state editor frontend (sederhana, deterministik, bebas bug sinkronisasi *inverse command* saat operasi massal seperti Paste/Sort/Delete Empty Lines):

```js
const history = {
  past: [],      // maks MAX_HISTORY = 100 snapshot
  future: [],
  maxSize: 100,
};
```

Setiap snapshot menyimpan salinan ringkas *state* dokumen yang memengaruhi data & tampilan analisis:
- `rows`: deep clone `[{ kind, code, name, grams, meal }]`
- `activeCell`: `{ row, col }` (agar setelah Undo/Redo kursor kembali ke sel tempat aksi dilakukan)
- `days`: jumlah hari
- `recGroupIdx`: grup perbandingan `.rcd` *(opsional ikut atau dipisah — disarankan cukup state dokumen: `rows` & `days` agar pergantian tampilan `TA/AN` tidak mengotori stack Undo edit data)*

### 5.2 Aksi yang Merekam History (`commitMutation(actionFn)`)
Semua mutasi data grid melewati satu helper tunggal:
1. Edit nama/pilih pangan di sel `Food` (saat *commit* atau memilih hasil dari `TLebensmittelwahl` / `TSearch`).
2. Edit angka di sel `Amount` (saat *commit* `Enter`/`Tab`/`blur` jika nilai berubah).
3. Terapkan `Portion`.
4. `Insert line`, `Delete contents`, `Delete empty lines`.
5. `Cut`, `Paste`, sisip `Headings`, `Sorting`, atau ubah `Days`.
6. **Tidak masuk stack**: navigasi sel, pindah mode `TA/AN/FA/MA/NC`, scroll, atau pencarian `Ctrl+F` tanpa memilih item.

### 5.3 Alur Eksekusi & Reset
- **Saat `commitMutation`**: dorong snapshot sebelum perubahan ke `history.past`, kosongkan `history.future`, jalankan mutasi, perbarui UI + panggil `compute_plan` / `compute_row_values`. Jika panjang `past > 100`, buang elemen tertua (`shift()`).
- **`undo()`**: jika `past` kosong return; dorong snapshot state saat ini ke `future`, pop snapshot terakhir dari `past`, pulihkan `rows` & `activeCell`, hitung ulang grid + panel kanan.
- **`redo()`**: jika `future` kosong return; dorong snapshot state saat ini ke `past`, pop snapshot dari `future`, pulihkan `rows` & `activeCell`, hitung ulang grid + panel kanan.
- **Reset Stack**: saat `File -> New` atau `File -> Open .epl` berhasil dimuat, kosongkan `past = []` dan `future = []`.
- **Binding**:
  - Keyboard global (saat tidak sedang di dalam `<input>` edit sel aktif yang memakai undo teks lokal browser): `Ctrl+Z` (macOS `Cmd+Z`) -> `undo()`, `Ctrl+Y` / `Ctrl+Shift+Z` (macOS `Cmd+Shift+Z`) -> `redo()`.
  - Tombol Toolbar `Undo` / `Redo` & Menu `Edit -> Undo` / `Edit -> Redo` memperbarui atribut `disabled` secara reaktif dari `past.length === 0` / `future.length === 0`.

---

## 6. Rencana Implementasi Bertahap & Strategi Verifikasi

| Fase | Ruang Lingkup | Kriteria Selesai |
|---|---|---|
| **Fase 1: Backend Parity (`core.rs` & `main.rs`)** | Tambah `GridRow`, `compute_row_values`, `analyze_meal` (`MA`), `analyze_single_food` (`FA`), daftar file `.rcd`, dan tetap menjaga `analyze_plan` + round-trip `.epl`. | `cargo test` lulus semua tes lama + unit test baru (`FA`, `MA`, `NC` grid cells, per-row nutrients, kompatibilitas `.epl`). |
| **Fase 2: Header Native & Shell M1 (`index.html`, `styles.css`)** | Hapus `ARM64 / Core` (pakai `NutriSurvey M1`); bangun Menu Bar, Toolbar 17+2 ikon, Control Bar (`ComboBox1`, `.rcd` label, `Portion`, `Days`), dan `Display options` (`Print Box`, `TA`, `AN`, `FA`, `MA`, `NC`). | Visual & posisi kontrol konsisten di lebar desktop standar (>=1024px) pada tema Light & Dark M1. |
| **Fase 3: Spreadsheet Grid, Scrollbar & Mode `TA..NC` (`app.js`)** | Render grid dengan frozen row/column headers, input sel `Food` (`Enter` -> modal `TLebensmittelwahl` & popup `(B)..(_)`), edit `Amount` / `p` -> `TPortionen`, navigasi keyboard lengkap, Cut/Copy/Paste/Insert/Delete/Headings, serta scrollbar horizontal/vertikal. | Semua shortcut grid berfungsi, hasil angka sel & panel kanan identik dengan `nutrisurvey.exe` pada berkas uji `diet.epl`. |
| **Fase 4: Undo / Redo & Modal Native (`app.js` + `core.rs`)** | Implementasi `history` stack (`Ctrl+Z`/`Ctrl+Y`) dan modal native inti (`TLebensmittelwahl`, `TPortionen`, `TUberschriften`, `TSearch`, `TSort_Form`, `TOptionen`, `TNaehrstoffwahl`, `TEnergy`, `TAusdruck`, `TGrafikForm`, `TEmpfehlungen`, `Defizitdeckung`, dll.). | Undo/Redo & setiap modal menghasilkan data/perhitungan yang identik dengan `nutrisurvey.exe`. |

---

## 7. Analisis Lengkap Menu Bar & Context Popup (`nutrisurvey.exe` Native)

Sumber verifikasi: `MainMenu1` & `PopupMenu1` pada `TMain` DFM (`tmain_dfm.txt`), string bahasa Inggris (`sprache.dat`), `help_html/html/*.htm`, dan biner konfigurasi `winebis.ini` (`8.910` byte).

### 7.1 `File` (`Datei2`)

| Item Menu (EN) | Shortcut | Handler Native | UI & Logika Backend Native |
|---|---|---|---|
| **New** | `Ctrl+N` | `Neu1Click` | Cek flag perubahan belum tersimpan (`0045`/`0059` di `sprache.dat`), kosongkan grid kerja, reset metadata file aktif, dan inisialisasi ulang status kalkulasi ke `0`. |
| **Open...** | `Ctrl+O` | `ffnen1Click` | `TOpenDialog` membuka berkas `.epl`. Membaca baris `<gram>\t<code_7char>\t<name>`, baris heading/kosong, serta 2 baris footer di akhir file (`diet.epl` baris 48–49: data energi/aktivitas `a 1 ...` & tanggal/opsi `20 10 2003 ...`), lalu memicu `FUN_005595b0` (*full recalculation*). |
| **Save / Save as...** | `Ctrl+S` | `Speichern2Click` / `Speichernunter1Click` | Menulis seluruh baris grid + 2 baris footer kondisi `TEnergy`/opsi ke `.epl`, menghapus flag kotor, dan memperbarui daftar 4 file terbaru (*MRU*). |
| **Exit** | `Alt+F4` | `Beenden2Click` | Prompt simpan bila *dirty*, lalu simpan state opsi/tampilan aktif ke `winebis.ini` sebelum menutup program. |
| **Recent Files (`&1`..`&4`)** | — | `NClick` | 4 slot berkas `.epl` terakhir yang tersimpan persisten. |

### 7.2 `Edit` (`Bearbeiten1`)

| Item Menu (EN) | Shortcut | Handler Native | UI & Logika Backend Native |
|---|---|---|---|
| **Cut / Copy** | `Ctrl+X` / `Ctrl+C` | `Ausschneiden1Click` | Menyalin baris terseleksi di `StringGrid1` (kode, nama, jumlah) ke buffer clipboard aplikasi; pada `Cut`, isi baris dikosongkan lalu memicu hitung ulang total & panel kanan. |
| **Paste** | `Ctrl+V` | `Einfgen2Click` | Menempel baris dari clipboard ke baris aktif (menanyakan konfirmasi penggantian bila baris tujuan sudah terisi: string `0065` `sprache.dat`), lalu menghitung ulang nutrien sel. |
| **Delete contents** | `Ctrl+Del` | `Lschen1Click` | Mengosongkan isi baris aktif tanpa menggeser indeks baris di bawahnya, lalu refresh kalkulasi. |
| **Insert line** | `Ins` | `Leerzeile1Click` | Menggeser baris dari posisi aktif ke bawah sebanyak 1 baris dan menyisipkan baris kosong baru di posisi kursor. |
| **Delete empty lines** | — | `LschenleererZeilen1Click` | Memadatkan grid dengan menghapus seluruh baris kosong di antara entri (berguna terutama setelah input `Food Frequency`). |
| **Headings...** | `Ctrl+U` | `berschriften1Click` | Membuka modal **`TUberschriften`** untuk menyisipkan judul blok waktu makan (`BREAKFAST`, `1. BREAK`, `LUNCH`, `2. BREAK`, `DINNER`, `IN BETWEEN`, diambil dari `sprache.dat` baris `1253..1258`) yang menjadi pembatas blok perhitungan **`MA`** (`FUN_0055e1ec`). |
| **Information for the food record** | — | `TextzumPlan1Click` | Membuka editor catatan teks terlampir untuk berkas rencana diet aktif (`TMainForm` `RichEdit1`). |

### 7.3 `Calculations` (`Analyse1`)

| Item Menu (EN) | Shortcut | Handler Native | UI & Logika Backend Native |
|---|---|---|---|
| **Energy requirement...** | `Ctrl+E` | `Energiebedarf1Click` | Membuka modal **`TEnergy`** (data pribadi, BMR, PAL, aktivitas harian, BMI & rekomendasi energi). Hasil energi & data diri disimpan ke memori rencana (dan ikut tersimpan di footer `.epl` serta dipakai oleh opsi `12/30/58%`). |
| **Printout of the current food record** | `Ctrl+P` | `GesamtanalyseganzClick` | Membuka modal **`TAusdruck`** untuk menyusun laporan lengkap (komentar pembuka, daftar pangan + 2 nutrien pilihan, tabel analisis vs rekomendasi, grafik, dan daftar pangan penutup defisit) ke MS Word (`template.dot`) atau OpenOffice/RTF. |
| **Analysis of several food records...** | — | `MehrerePlne1Click` | Membuka modal **`TManalys`** untuk menganalisis rata-rata banyak berkas `.epl` sekaligus menjadi laporan teks, grafik, atau Excel. |
| **Diagram** | `Ctrl+G` | `Grafik1Click` | Membuka **`TGrafikForm`** yang menggambar grafik persentase pemenuhan terhadap `.rcd` aktif untuk daftar nutrien pilihan `F3`. |
| **Comment** *(di DFM antara Grafik & Defisit)* | `Ctrl+K` | `Kommentar1Click` | Menghasilkan teks evaluasi otomatis berdasarkan 7 aturan ambang batas (`k01..k07`, `<`/`>`, `%` atau `absolut`, template `m01..m07` pada **`TBeschreibungen`**) + komentar berat badan/BMI, lalu membukanya di **`TMainForm`**. |
| **Foods for deficit supply** | `Ctrl+D` | `Defizitdeckung1Click` | Memeriksa nutrien pilihan yang asupannya `< 100%` rekomendasi, lalu mencocokkan ke **`DECKUNG.DAT`** (`1.376` byte, penanda `\xfe<nama_nutrien>` diikuti kode 7-karakter makanan sumber) dan menampilkan contoh makanan penutup defisit. |
| **Food group distribution** | — | `Lebensmittelgruppenverteilung1Click` | Menguraikan pangan resep (`_` dari `rezepte.dat`), mengelompokkan semua bahan menurut kode grup BLS (`gruppen.dat`, `6.278` byte, misalnya `B0..B3`, `G3`), lalu menghitung `%` kontribusi tiap kelompok pangan terhadap tiap nutrien. |
| **Sorting the food record for nutrient content** | — | `SortierungnachNaehrstoff1Click` | Membuka **`TSort_Form`** untuk memilih hingga 2 variabel nutrien pengurut, lalu mengurutkan/memeringkat item di dalam rencana diet berdasarkan kandungan nutrien tersebut. |
| **Adjusting the energy of the current food record** | — | `Energieeinstellen1Click` | Meminta nilai target energi, menghitung rasio `target_energy / actual_energy`, lalu menskalakan ulang berat (`grams`) makanan di rencana agar total energinya tepat sama dengan target. |
| **Shopping list...** | — | `Einkaufsliste1Click` | Membuka **`TEinkauf`** untuk menggabungkan beberapa file `.epl`, mengurai resep `_` menjadi bahan mentah, mengalikan dengan `Faktor`, lalu menjumlahkan gram per bahan pangan identik. |
| **Food Frequency (`Enter / Change / Print`)** | — | `Eingeben1Click` / `ndern1Click` / `Ausdrucken1Click` | `Enter data` memuat template daftar pangan standar **`foodfreq.dat`** (`5.069` byte) ke grid untuk diisi frekuensi (`daily/weekly/monthly`) dan porsi via **`TPortionen`**; `Change structure` membuka `foodfreq.dat` sebagai daftar yang dapat diedit; `Print` mencetak kuesioner FFQ. |
| **Diet history...** | — | `Ernhrungsinterview1Click` | Membuka **`TInterview`** berbasis struktur pohon **`intervie.dat`** (`54.155` byte), menyimpan/memuat `.int`, dan mengonversi frekuensi mingguan menjadi rata-rata asupan harian ke berkas `intervie.epl`. |
| **Diet selection (`M1..M9` & Modifikation)** | — | `M11Click` / `ModifikationderDiten1Click` | Membuka **`TDietauswahl`** (kombinasi menu diet `M1..M9` per waktu makan) dan **`Tdie_zuordnung`** (editor pemetaan makanan ke 6 waktu makan + batas Min/Mean/Max nutrien). |
| **Automatic diet creation...** | — | `Diterstellungautomatisch1Click` | Membuka **`TDietautomatisch`** untuk menghasilkan 1–N rencana harian/makanan otomatis berbasis target kcal, unit roti (BE), batas nutrien, serta filter pantangan (*Vegetarian*, *Low cholesterol*, *No animal protein*, *Gluten free*). |
| **Linear programming of the foodplan** | — | `PriceOptimization1Click` | Membuka **`TLP_form`** (*Linear Programming*) yang meminimalkan/memaksimalkan 1 nutrien/harga dengan kendala batas min/max setiap makanan (`.lpf`) dan batas kebutuhan nutrien (`.lpr`), lalu menimpa `grams` pada grid aktif. |

### 7.4 `Food` (`N5`) & Right-Click `PopupMenu1`

| Item Menu (EN) | Shortcut | Handler Native | UI & Logika Backend Native |
|---|---|---|---|
| **Search foods for nutrients...** | `Ctrl+F` | `Suche1Click` | Membuka modal **`TSearch`** untuk pencarian bersyarat (`>`, `<`, `=`, `density`) pada `bls.dat`, dilengkapi filter multi-grup pangan (`gruppen.dat`). |
| **Modify food database...** | — | `LebensmittelHinzufgen1Click` | Membuka **`TLebensmittel`** untuk menambah, mengedit, atau menghapus entri di `bls.dat` (termasuk nilai 224 nutrien per 100g/porsi & catatan teks). |
| **Include more foods from other databases...** | — | `LebensmittelausBLSbernehmen1Click` | Membuka **`TFoodselform`** -> **`TGesamtBls`** untuk menyalin entri pangan dari database eksternal `.fta` (mis. `blsges.fta` atau USDA SR19) ke `bls.dat`. |
| **Change portion sizes...** | — | `Portionsgrenndern1Click` | Membuka **`TPortionsgroessen`** untuk mengubah `default_portion_g` dan hingga 8 pasang ukuran porsi (`portion_sizes_g[0..7]` + `portion_unit_codes[0..7]`) pada `bls.dat`. |
| **Save food record as recipe / Change a recipe...** | — | `Rezepthinzufgen1Click` / `Rezeptndern1Click` | Membuka **`TRezepte`**: menyimpan susunan bahan di worksheet ke **`rezepte.dat`** (`38.535` byte) dan menambahkan entri baru berkode `_` ke `bls.dat` dengan nilai per 100 g hasil agregasi bahan dikalikan faktor susut massa (`Ausbeute`) & faktor retensi pemasakan **`Naehrstoff_Erhaltung.dat`** (`12.384` byte, 15 metode `NE01..NE15`). |
| **Save foods in a file / Import foods from file** | — | `Lebensmittelausgeben1Click` / `LebensmittelausDateilesen1Click` | Mengekspor seluruh `bls.dat` ke berkas teks terstruktur (`lebensmittel.txt`) untuk diedit di Excel/editor, dan mengimpornya kembali. |
| **Context `PopupMenu1` (`Portions`, `Recipe composition`, `Picture`, `(B)..(_)`)** | Klik Kanan Grid | `PortionClick`, `Rezeptzusammensetzung1Click`, `Bild1Click`, `LMGruppen` | Akses cepat dari sel grid ke modal porsi **`TPortionen`**, melihat isi resep `_`, melihat foto **`TLM_bild`**, atau membuka **`TLebensmittelwahl`** terfilter langsung pada huruf grup BLS `(B)`..`(_)`! |

### 7.5 `Extras` (`Konfiguration1`) & `Help` (`Hilfe1`)

| Item Menu (EN) | Shortcut | Handler Native | UI & Logika Backend Native |
|---|---|---|---|
| **Options...** | — | `Optionen1Click` | Membuka **`TOptionen`** (unit energi `kcal`/`kJ`, metode makronutrien `Fixed` vs `Calculated 12/30/58%`, tampilkan kolom `Portion` di grid, 2 nutrien printout, template Word/OpenOffice, sertakan grafik). Disimpan ke `winebis.ini`. |
| **Choose nutrients...** | `F3` | `Nhrstoffwahl1Click` | Membuka **`TNaehrstoffwahl`** untuk menyusun daftar & urutan nutrien aktif (`0x57` pada `winebis.ini`) dari 224 slot nutrien atau lewat 7 preset tampilan (`Standard`, `Main nutrients`, `Fats`, `Amino acids`, `Vitamins`, `Minerals`, `All`). |
| **Read and change recommendations...** | — | `DGEEmpfehlungenlesen1Click` | Membuka **`TEmpfehlungen`** untuk membaca, menyunting, menambah/memotong baris, atau mereset nilai acuan pada berkas `.rcd` (`dge2000.rcd`, `dge.rcd`, `rda.rcd`, `fao-who.rcd`; 957 byte per grup × 224 nutrien). |
| **Modification of nutrient description, headings and groups...** | — | `Beschreibungenaendern1Click` | Membuka **`TBeschreibungen`** (5 tab: metadata nama/unit/desimal nutrien, daftar heading waktu makan, daftar aktivitas konsumsi energi, teks aturan komentar otomatis, dan daftar pangan `DECKUNG.DAT`). |
| **Import of data from a previous version...** | — | `ImportvonDatenausfrherenVersionen1Click` | Membuka **`TFKonvert`** untuk migrasi berkas `.dat`/`.rcd`/resep dari EBISpro / NutriSurvey versi lama (format 673 byte `0x2a1` ke `bls.dat` 1.156 byte). |
| **Client database** | `F4` | `PatientenKlientenverwaltung1Click` | Membuka **`TClientform`**: manajemen klien/pasien multi-database, data demografi & klinis, data longitudinal (`Verlaufsdaten`), riwayat banyak rencana diet + grafik progres, serta laporan/`Serienbrief`. |
| **Anthropometry child / Anthropometric Survey (ENA)** | — | `Anthropometrychild1Click` / `AnthropometricSurvey1Click` | **`Tanth_cf`** (penilaian antropometri individu anak NCHS 1977: Weight/Age, Height/Age, Weight/Height persentil, `%` median, Z-score berbasis `ant_new.dat`) & **`TAnthro_f`** (ENA for SMART survey massal NCHS 1977 / WHO 2005, cluster sampling, plausibility check, mortality rate). *(Di build EN standar, tombol `Anthro Survey` tersembunyi di toolbar utama, hanya ikon anak yang tampil).* |
| **Help: Contents / Nutrition notes / Drug-Nutrient / Info** | `F1` | `Inhalt1Click`, `Ernhrungshinweise1Click`, `InteraktionArzneimittelErnhrung1Click`, `Info1Click` | Membuka `help.chm`, teks panduan gizi, interaksi obat–zat gizi, dan dialog **`TIntro`** (tentang/lisensi aplikasi). |

---

## 8. Analisis Detail Setiap Modal Dialog Native (DFM + Logika Backend)

Dari 45 form `TPF0` yang diekstrak dari `nutrisurvey.unpacked.exe` (`all_dfms.txt`), berikut pemetaan UI dan logika backend inti pada kelompok dialog terpenting:

### 8.1 Modal Input Kerja Harian (Grid & Pencarian Cepat)

1. **`TLebensmittelwahl` (*Food Selection*)**
   - **Kontrol DFM**: `LM_Wahl: TStringGrid`, tombol `&Sort` (`Button1`), `&Fixieren` (`Button2`, `Tag 130` — membekukan kolom nama pangan saat menggulir kolom nutrien ke kanan), `Bild` (`BitBtn1`).
   - **Logika Backend**: Dipanggil ketika pengguna mengetik kata kunci, kode nomor baris, awalan kode BLS (`g`, `g3`, `_`), atau memilih grup di popup klik kanan. Menyaring `1.065` record `bls.dat` (studi substring *case-insensitive* pada `name`, nomor urut, atau prefix `code`). Memilih baris memasukkan `code` & `name` ke `StringGrid1` (kolom 1 & 2).

2. **`TPortionen` (*Portion sizes*) + `TPortionSize`**
   - **Kontrol DFM**: `StringGrid2` (daftar satuan porsi & berat gram), `Panel1` berisi radio frekuensi (`&daily`, `&weekly`, `&monthly`, `Tag 245..247`) & `GroupBox1` tombol faktor **`1`..`9`** (`SpeedButton1..9`), `Edit1` + tombol `&other amount` (`Tag 165`), tombol `&Pictures` (`Tag 248` -> **`TPortionSize`** berisi 11 `TShape` visual ukuran porsi relatif), `&OK` (`BitBtn1`).
   - **Logika Backend**: Membaca `default_portion_g` dan `portion_sizes_g[0..7]` + `portion_unit_codes[0..7]` (di-lookup ke indeks 1-based tabel satuan `sprache.dat` baris `1121..1251`) milik pangan baris aktif.
     - Menekan tombol angka `k` (`1..9`) atau mengetik `k` menghasilkan `grams = portion_g * k`.
     - Pada mode FFQ (`weekly`/`monthly`), nilai dikalikan pembagi harian (`weekly`: `/ 7.0`, `monthly`: `/ 30.0` atau `28..30.4` sesuai frekuensi standar).

3. **`TUberschriften` (*Headings*, `Ctrl+U`)**
   - **Kontrol DFM**: `Uberschr: TListBox` berisi 6 judul waktu makan default (diambil dari `sprache.dat` baris `1253..1258`: `BREAKFAST`, `1. BREAK`, `LUNCH`, `2. BREAK`, `DINNER`, `IN BETWEEN`), `OKBtn`, `CancelBtn`.
   - **Logika Backend**: Menempatkan string heading terpilih ke kolom `Food` baris aktif (dan mengosongkan `Code` & `Amount`). Fungsi `FUN_0055e1ec` (`MA` / *Meal analysis*) membaca mundur & maju dari baris aktif hingga menemukan sel baris yang isinya cocok dengan daftar heading untuk menentukan batas rentang blok meal!

4. **`TSearch` (*Search foods for nutrients*, `Ctrl+F`)**
   - **Kontrol DFM**: `StringGrid1` (baris syarat nutrien dengan kolom kondisi `ComboBox1`: `>`, `<`, `=`, `Dichte`/`Density`, dan nilai target), `ListBox1` multi-select kelompok makanan `(B)..(Z)`, `TrackBar1` (toleransi/batas kecocokan), `CheckBox1` (*Relate to normal portion instead of 100 g*), `CheckBox2` (*Group output by food groups*), `Gauge1` progress bar, `Reset` (`Button1`), `&OK`.
   - **Logika Backend**: Iterasi seluruh `bls.dat`:
     - Memfilter hanya pangan dengan prefix kode yang cocok terhadap grup terpilih di `ListBox1`.
     - Basis nilai: per `100 g` (atau per `default_portion_g` jika `CheckBox1` dicentang).
     - Untuk mode `Density`: membandingkan rasio `nutrient_val / energy_kcal` (kandungan nutrien per satuan energi). Mengembalikan daftar pangan lolos uji beserta nilai nutriennya agar mudah dimasukkan ke grid.

5. **`TSort_Form` (*Sort food record*)**
   - **Kontrol DFM**: `ComboBox1` (*First variable to sort*), `ComboBox2` (*Second variable to sort*).
   - **Logika Backend**: Mengambil nilai aktual per item pangan dalam rencana (`(val / 100.0) * grams` untuk nutrien pada `ComboBox1` & `ComboBox2`) lalu mengurutkan item berdasarkan variabel 1 dan variabel 2 (dan tercakup dalam stack **Undo/Redo** aplikasi).

### 8.2 Modal Konfigurasi & Rekomendasi (`Extras`)

6. **`TOptionen` (*Options*)**
   - **Kontrol DFM**:
     - `GroupBox2`: Radio `kcal` vs `kJ` (`Tag 156`)
     - `GroupBox3`: Radio `Fixed values` (dari file `.rcd`, `Tag 154`) vs `Calculated` (`12/30/58%` berbasis data `TEnergy`, `Tag 155`)
     - `CheckBox5`: `Column for portion measures` (menampilkan/menyembunyikan kolom porsi ke-4 di `StringGrid1`)
     - `GroupBox6` (`Tag 279`): Pilih 2 nutrien (`Edit3`/`Edit4` + `ComboBox1`) untuk kolom cetak di tabel daftar pangan printout
     - `GroupBox1`/`4`/`5`: Pilihan target printer/dokumen (`MS-Office` + `template.dot` vs `Open Office`), `CheckBox6` (`Print with diagram`).
   - **Logika Backend**: Menyimpan flag konfigurasi ke `winebis.ini` (bersama `PTR_DAT_0057f3f4 + 0x51` = `4.184` untuk `kcal` atau `1.0` untuk `kJ`, serta `PTR_DAT_0057f3f4[0xc92]` = `'B'` (*Berechnet* / Calculated 12/30/58%) vs `'F'` (*Fix*)) dan memicu kalkulasi ulang `FUN_005595b0`.

7. **`TNaehrstoffwahl` (*Choose nutrients*, `F3`)**
   - **Kontrol DFM**: Dua `TListBox` (`AngezNst`: urutan nutrien ditampilkan vs `VerfugbNst`: nutrien tersedia), `RadioButton1..7` + `Edit1..7` untuk **7 view presets** (terverifikasi dari `winebis.ini` offset `0x138` & `0x256 + i*0xe0`):
     - `Standard` (**24** nutrien: indeks 1-based `[1, 2, 3, 4, 5, 6, 9, 127, 132, 10, 12, 14, 17, 18, 22, 25, 28, 29, 30, 31, 32, 33, 36, 37]`)
     - `Main nutrients` (**9** nutrien: `[1, 2, 3, 4, 5, 6, 9, 127, 132]`)
     - `Fats` (**46** nutrien)
     - `Amino acids` (**25** nutrien)
     - `Vitamins` (**20** nutrien)
     - `Minerals` (**14** nutrien)
     - `All` (**224** nutrien)
   - **Kontrol tambahan**: `Sortieren` (urut alfabetis) dan `Reset`.
   - **Logika Backend**: Memodifikasi array daftar indeks nutrien aktif (`PTR_DAT_0057f3f4[0x57..]`), menyimpannya ke `winebis.ini`, lalu membangun ulang header & isi kolom `6..N` pada `StringGrid1` serta isi `ListBox1` dan `TGrafikForm`.

8. **`TEmpfehlungen` (*Read and change recommendations*)**
   - **Kontrol DFM**: `FileListBox1` (daftar `*.rcd`), `StringGrid1` (matriks grup rekomendasi × 224 nutrien), `GroupBox1` (`Cut`, `Copy`, `Insert` row), `&Fixieren`, `Reset`, Save.
   - **Logika Backend**: Membaca/menulis record fixed-size `957` byte (`0x3bd`: `label: string[60]` + `224 × float32`, sentinel `-1.0`). Mendukung kloning/kustomisasi grup `Own recommendations`.

9. **`TBeschreibungen` (*Modify descriptions, headings & rules*)**
   - **Kontrol DFM**: `PageControl1` dengan 5 tab: `Nutrients` (`StringGrid1`), `Headings` (`StringGrid2`), `Activities for energy expenditure` (`StringGrid3`), `Comment texts` (`cb01..cb07` operator `<`/`>`, `k01..k07` nilai ambang, `RadioButton1/2` `%` vs `absolut`, `Memo1` & `m01..m07` teks komentar), dan `Deficit supply` (`dsg: TStringGrid` memetakan nutrien ke kode makanan di `DECKUNG.DAT`).

### 8.3 Modal Kalkulasi & Laporan (`Calculations`)

10. **`TEnergy` (*Energy requirement and anthropometry*, `Ctrl+E`)**
    - **Kontrol DFM**:
      - `Grundumsatz` (*Personal Data*): `Name`, Gender (`weiblich` / `maennlich`), `Age` (`Edit1`), `Height cm` (`Edit2`), `Weight kg` (`Edit3`), tombol `Import data from plan`.
      - `RadioGroup1` (*Kind of work*): `very light`, `light`, `medium`, `heavy`, `very heavy`.
      - `GroupBox2` (*Optional Data*): 9 input menit aktivitas harian (`Sleeping`, `Eating/sitting`, `Walking`, `Light work`, `Cycling`, `Swimming`, `Fitness`, `Running 12 km/h`, `Running 17 km/h`) yang totalnya diseimbangkan menjadi **`1.440` menit (24 jam)** (`FUN_005725c0` baris 1515–1557), plus `Fat%` (`Edit4`), `Waist cm` (`Edit5`), `Hip cm` (`Edit6`).
      - `GroupBox3` (*Results*): `GU_Label` (*Basal metabolic rate*), `LU_Label` (*Activity expenditure*), `Summe_Label` (*Total energy requirement*), `Empfehlung` (*Ideal weight*), `BMI` + rentang optimal sesuai usia, serta tombol `Weight loss chart` & `Weight gain chart` (**`TGrafikFormG`**).
    - **Logika Backend Asli (Hasil Disassembly `FUN_0048a778` @ `0x0048a778` & `FUN_005725c0`)**:
      - **BMR (`GU_kJ`)** memakai rumus metabolik pangkat fraksional khas NutriSurvey/EBISpro:
        - Laki-laki (`m`): $\text{BMR}_{\text{kJ}} = 297.9 \cdot W^{0.75} \cdot \left(1.0 + \left(\frac{H}{W^{1/3}} - 43.4\right) \cdot 0.01 + (30 - \text{Age}) \cdot 0.004\right)$
        - Perempuan (`w`): $\text{BMR}_{\text{kJ}} = 275.3 \cdot W^{0.75} \cdot \left(1.0 + \left(\frac{H}{W^{1/3}} - 42.1\right) \cdot 0.018 + (30 - \text{Age}) \cdot 0.004\right)$
      - **Activity Expenditure (`LU_kJ`)**:
        - Faktor kerja PAL berbasis persentase BMR: `[120, 145, 165, 185, 220]` (`[1.2, 1.45, 1.65, 1.85, 2.2]`) -> `PAL_kJ = (PAL% / 100) * BMR_kJ - BMR_kJ`.
        - Ditambah aktivitas fisik opsional per jam (`sprache.dat` `[kJ/kg/h]`): $\sum_{i=0}^{8} \frac{\text{minutes}_i}{60} \cdot \text{rate}_i \cdot W$.
        - $\text{Total}_{\text{kJ}} = \text{BMR}_{\text{kJ}} + \text{LU}_{\text{kJ}}$ (dibagi `4.184` untuk `kcal`).
      - **Optimal BMI & Ideal Weight (`FUN_005725c0` baris 1706–1797)**:
        - Usia `< 70`: $\text{BMI}_{\text{opt}} = 0.1 \cdot \text{Age} + 19.5$; Usia `>= 70`: $\text{BMI}_{\text{opt}} = 26.5$.
        - $\text{IdealWeight}_{\text{kg}} = \text{BMI}_{\text{opt}} \cdot (H / 100)^2$.
      - **Proyeksi Penurunan/Kenaikan Berat (`FUN_0048a778` @ `0x48aa08`)**:
        - Menggunakan konstanta **`29.310 kJ/kg`** (`~7.005 kcal/kg` jaringan adiposa) untuk menghitung estimasi minggu menuju berat ideal berdasarkan selisih energi diet 1 vs diet 2 (`TGrafikFormG`).
      - **Rumus Makro `12/30/58%` (`FUN_0048d6ec`)**: Bila opsi `Calculated` aktif, nilai target energi diambil dari `Total_kJ` (`Summe`), Protein = `(E_kJ * 12)/(17*100)` dibatasi maks **80 g** (kelebihannya dialihkan ke Karbohidrat), Fat = `(E_kJ * 30)/(37*100)`, Carb = `(E_kJ * 58)/(17*100) + overflow`.

11. **`TAusdruck` (*Printout*, `Ctrl+P`) & `TGrafikForm` (*Diagram*, `Ctrl+G`)**
    - **`TAusdruck`**: Form input gabungan *Personal Data*, pilihan template Word (`template.dot`), `diet1/diet2`, dan 6 checkbox bagian laporan (`Introduction comment`, `Dietary plan`, `Nutrient analysis`, `Nutrient supply assessment`, `Body weight assessment`, `Deficit foods`). Meng-generate dokumen RTF/COM MS Word atau OpenOffice.
    - **`TGrafikForm`**: Menggambar diagram batang horizontal/vertikal persentase pemenuhan tiap nutrien terpilih (`AN`) lengkap dengan garis acuan `100%`, tombol `Clipboard` & `Print`.

12. **Modal Analisis Multi-File & Optimasi (`TManalys`, `TEinkauf`, `TInterview`, `TDietauswahl`, `TDietautomatisch`, `TLP_form`)**
    - Semuanya beroperasi pada entitas rencana `.epl`, database `bls.dat`, `rezepte.dat`, `gruppen.dat`, serta file domain masing-masing (`foodfreq.dat`, `intervie.dat`, `lp.lpf`/`lp.lpr`).

### 8.4 Modal Manajemen Data Pangan, Resep, Klien & Antropometri

13. **`TLebensmittel` & `TPortionsgroessen` (`Food`)**: Editor CRUD untuk record `bls.dat` (`1.156` byte/record: kode 7 char, nama 200 char, 224 `float32`, `default_portion_g`, 8 pasang ukuran+unit porsi) serta ekspor/impor flat-file `lebensmittel.txt`.
14. **`TRezepte` (`Food -> Save as recipe / Change recipe`)**: Menggabungkan bahan `.epl` menjadi 1 entri berkode `_XXXXXX`, menyimpan susunannya di `rezepte.dat`, menerapkan susut/rendemen memasak (`Ausbeute`) dan 15 matriks faktor retensi vitamin/mineral (`NE01..NE15`) dari `Naehrstoff_Erhaltung.dat`, lalu menulis entri `_` per 100 g ke `bls.dat`.
15. **`TClientform` (`F4`), `Tanth_cf`, `TAnthro_f`**: Modul rekam medik/konseling pasien (multi-rencana + tren klinik) dan modul ENA SMART / WHO 2005 / NCHS 1977 (berbasis referensi `ant_new.dat`).
