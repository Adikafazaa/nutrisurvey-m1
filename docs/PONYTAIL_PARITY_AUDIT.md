# PONYTAIL 1:1 PARITY & UX SPATIAL AUDIT — `nutrisurvey-m1`

**Basis Acuan Tunggal:** [NUTRISURVEY_1TO1_RECREATION_SPEC.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/NUTRISURVEY_1TO1_RECREATION_SPEC.md)  
**Target Codebase:** `D:\KULIAH-2\SAYANGG\nutrisurvey-m1` (`src-tauri/src/{core.rs,main.rs}`, `ui/{index.html,app.js,header.js,grid.js,state.js,modals.js,styles.css}`)  
**Batasan Audit (Freeze):** Arsitektur (Rust/Tauri v2 + Vanilla JS), dependensi build lintas `x86` & `ARM64`, serta *visual skin/theme* (warna, font modern, border-radius, palet dark/light) dibekukan dan tidak dikritik.

---

**What this repo does:**  
`nutrisurvey-m1` adalah aplikasi desktop perencana diet (Tauri v2 + Rust core + Vanilla JS) yang memuat database biner NutriSurvey asli (`sprache.dat`, `bls.dat`, `*.rcd`, `rezepte.dat`, `DECKUNG.DAT`, `gruppen.dat`), menyunting berkas rencana diet (`.epl`), menghitung profil gizi `TA`/`A%`/`FA`/`MA`/`NC`, dan menyediakan dialog analisis/perhitungan gizi serta ekspor RTF.  
**Assumed load:** Penggunaan desktop *single-user* interaktif pada dataset standar (`1.065` item `bls.dat`, `224` nutrien, hingga `400` baris spreadsheet, berkas `.epl`/`.rcd` lokal di disk).

---

## 1. Mismatch Penamaan Verbatim Menu, Toolbar, & Sub-Tools

### 1.1 Top Menu Bar (`ui/header.js:L30-135` vs Spec `1.1`)

| Lokasi | Verbatim Native (`NUTRISURVEY_1TO1_RECREATION_SPEC.md` `1.1`) | Implementasi `nutrisurvey-m1` (`ui/header.js`) | Gap Paritas |
| :--- | :--- | :--- | :--- |
| **Window Title** | `NutriSurvey for Windows` (`sp` override dari `'EBISpro für Windows'`) | `NutriSurvey M1 — <file>*` (`L296`) | Nama judul & akhiran `<file>*` berbeda (`app.js` / `header.js:L296`). |
| **Top Triggers** | `&File`, `&Edit`, `&Calculations`, `F&ood`, `Ex&tras`, `&Help` | `File`, `Edit`, `Calculations`, `Food`, `Extras`, `Help` (`L30-37`) | Seluruh mnemonic `&` (`Alt+F/E/C/O/X/H`) absen. |
| **`File`** | `&New` (`Ctrl+N`), `&Open...` (`Ctrl+O`), `&Save` (`Ctrl+S`), `S&ave as...`, `-`, `&Exit` (`Alt+F4`), `-`, `&1 .. &4 <full path>` | `New`, `Open...`, `Save`, `Save as...`, `Export CSV...`, `-`, `Select Data Folder...`, `1..4 <basename>`, `-`, `Exit` (`L66-77`) | Ada 2 item non-native (`Export CSV...`, `Select Data Folder...`); posisi `&Exit` tertukar dengan MRU; MRU memotong path menjadi `<basename>`; `&` hilang. |
| **`Edit`** | `&Cut` (`Ctrl+X`), `C&opy` (`Ctrl+C`), `&Paste` (`Ctrl+V`), `&Delete contents` (`Ctrl+Del`), `Insert &line` (`Ins`), `Delete &empty lines`, `-`, `&Headings...` (`Ctrl+U`), `I&nformation for the food record` *(TIDAK ada Undo/Redo)* | `Undo` (`Ctrl+Z`), `Redo` (`Ctrl+Y`), `-`, `Cut`, `Copy`, `Paste`, `Delete contents` (`Del`), `Insert line` (`Ins`), `Delete empty lines`, `-`, `Headings...` (`Ctrl+U`), `Information for the food record` (`L80-93`) | `Undo`/`Redo` ekstra (non-native); shortcut `Delete contents` salah terikat ke bare `Del` alih-alih `Ctrl+Del`; `&` hilang. |
| **`Calculations`** | `&Energy requirement...` (`Ctrl+E`), `&Printout of the current food record` (`Ctrl+P`), `Analysis of &several food records...`, `Di&agram` (`Ctrl+G`), `Foods for &deficit supply` (`Ctrl+D`), `F&ood group distribution`, `Sorting the food record for nutrient content`, `Ad&justing the energy of the current food record`, `Sho&pping list...`, **`F&ood Frequency` -> (`&Change structure`, `&Print`, `&Enter data`)**, `Diet &history...` | Teks sama tanpa `&`; `Analysis of several food records...`, `Shopping list...`, `Food Frequency`, `Diet history...` **`disabled: true`** (`L96-108`) | `Food Frequency` kehilangan sub-menu 3 item (`&Change structure`, `&Print`, `&Enter data`); 4 fitur nonaktif; `&` hilang. |
| **`Food`** | `&Search foods for nutrients...` (`Ctrl+F`), `&Modify food database...`, `&Include more foods from other databases...`, `Change &portion sizes...`, `Sa&ve food record as recipe`, `Change a &recipe...`, `Save &foods in a file`, `Import foods from file` | Teks sama tanpa `&`; 7 dari 8 item **`disabled: true`** (`L110-121`) | 7 item database/resep nonaktif; `&` hilang. |
| **`Extras`** | `&Options...`, `&Choose nutrients...` (`F3`), `&Read and change recommendations...`, **`Modification of nutrient description, headings and groups for energy values`**, **`Import of data from a previous version of NutriSurvey`**, **`-`**, `Individual anthropometric assessment` *(aktif)* | `Options...`, `Choose nutrients...`, `Read and change recommendations...`, **`Modification of nutrient description...`** (`L127`, terpotong), **`Import from previous version...`** (`L128`, teks diubah), *(tanpa separator)*, `Individual anthropometric assessment` (`disabled: true`, `L129`) | 2 label terpotong/berubah teks verbatim-nya (`L127-128`), garis separator sebelum Antropometri absen, dan 3 item nonaktif. |
| **`Help`** | `&Contents...` (`F1`), **`-`**, `&Info` | `Contents...` (`F1`), `Info` (`L132-135`) | Separator antar item hilang; `&` absen. |

### 1.2 Main Icon Toolbar & Sub-Header / Display Options (`ui/header.js:L178-268` vs Spec `1.2` & `1.3`)

1. **Toolbar Ikon Kiri-ke-Kanan (`ui/header.js:L181-216` vs Spec `1.2`):**
   - **2 Ikon Ekstra Non-Native:** `tb-undo` (`Undo (Ctrl+Z)`) dan `tb-redo` (`Redo (Ctrl+Y)`) menggeser seluruh memori posisi ikon mulai posisi ke-4 ke kanan.
   - **16/16 Tooltip Berubah Teks:** Native memakai `sp[204..218]` + `sp[820]` **tanpa akhiran `(Shortcut)`**, antara lain:
     - `tb-paste`: `nutrisurvey-m1` menulis `"Paste (Ctrl+V)"` (`L194`), padahal verbatim native adalah **`"Insert lines"`**.
     - `tb-del`: `"Delete line contents (Del)"` (`L198`) vs native **`"Delete content of line"`**.
     - `tb-energy`: `"Energy requirement (Ctrl+E)"` (`L202`) vs native **`"Calculation of energy requirement"`**.
     - `tb-print`: `"Printout of food record (Ctrl+P)"` (`L203`) vs native **`"Report"`**.
     - `tb-chart`: `"Diagram (Ctrl+G)"` (`L204`) vs native **`"Chart"`**.
     - `tb-search`: `"Search foods for nutrients (Ctrl+F)"` (`L207`) vs native **`"Food Search"`**.
     - `tb-nutr`: `"Choose nutrients (F3)"` (`L208`) vs native **`"Nutrient selection"`**.
     - `tb-anthro`: `"Individual anthropometric assessment (Next phase)"` (disabled, `L211`) vs native **`"Anthropometry child"`** (aktif).
     - Sisanya (`New (Ctrl+N)`, `Open .epl (Ctrl+O)`, `Save .epl (Ctrl+S)`, `Cut (Ctrl+X)`, `Copy (Ctrl+C)`, `Insert empty line (Ins)`, `Headings... (Ctrl+U)`, `Help (F1)`) menyisipkan suffix shortcut non-verbatim alih-alih `New food record`, `Open food record`, `Save food record`, `Cut lines`, `Copy lines`, `Insert empty line`, `Headings`, `Help`.
   - **State tombol Save (`Sicherb`):** Di native (`Spec 1.2 #3`), ikon Save **`Enabled=False`** saat start atau sesudah Save hingga ada perubahan; di `header.js:L314-320`, `tb-save` selalu aktif begitu dataset termuat walaupun `!state.dirty`.
2. **Display Options Tooltip (`ui/header.js:L245, 251-257` vs Spec `1.3 D`):**
   - `#btn-print-box`: `"Print this box"` (`L245`) vs native **`"Print"`**.
   - Mode `FA`: `"Food analysis (per 100 g)"` (`L254`) vs native **`"Food analysis"`**.
   - Mode `NC`: `"Nutrient content (Full spreadsheet view)"` (`L256`) vs native **`"Display of nutrient content"`**.

---

## 2. Audit Tata Letak Spasial & UX Muscle-Memory (`Spatial Layout` & `TabOrder`)

| Area / Form | Tata Letak & `TabOrder` Native (`Spec 1.3`, `5.1`, FASE 3) | Implementasi `nutrisurvey-m1` | Dampak UX Muscle-Memory |
| :--- | :--- | :--- | :--- |
| **`TMain.Panel1` — Label `.rcd` (`DGE2000`)** | `Label2` (`Left=194, Top=34`) adalah **`TLabel` statis** di kanan `ComboBox1`. Penggantian file `.rcd` dilakukan lewat `Extras > Read and change recommendations...`. | `<button id="rec-file-btn">` (`ui/index.html:L21`, `header.js:L275`) interaktif yang membuka modal non-native `Select recommendation file (.rcd)`. | Menambahkan elemen kontrol dan alur klik baru di lokasi teks statis native. |
| **`TMain.Panel1` — Kontrol `Days`** | `[Edit1 (25px)][UpDown1 (16px) ^v] Days` — tombol spin **menyatu vertikal di sebelah KANAN kotak angka**. `TabOrder Panel1`: `ComboBox1(0) -> Portion(1) -> GroupBox1(2) -> UpDown1(3) -> Edit1(4)`. | `<div class="days-stepper">`: `[ - ][ input ][ + ] Days` (`ui/index.html:L23-28`). Tombol `-` berada di **KIRI** kotak angka, `+` di kanan, dan `#btn-days-dec` menerima `Tab` sebelum `#days-input`. | Membalik orientasi klik stepper kanan-input pengguna lama dan menyisipkan 2 hentian `Tab` tambahan sebelum/sesudah angka hari. |
| **`TMain.StringGrid1` Header** | `Col 0` (`idx`), `Col 1` (`Width=0` kode internal tersembunyi), `Col 2` (`Food`), `Col 3` (`Amount`), `Col 4` (`Portions`), `Col 5+` (`energy kcal`, `water g`, tanpa tanda kurung). | Menambahkan opsi `state.showCodeCol`, header ber-kurung `Energy (kcal)` / `water (g)` (`ui/grid.js:L33,39,53`), dan hanya menampilkan `Portion` di baris aktif (`L67-70`). | Mengubah label header kolom dan menggeser indeks kolom bila `showCodeCol` menyala. |
| **`TMain.ListBox1` (Panel Kanan)** | Font monospace datar; row `0` = judul mode (`Food analysis` menampilkan **nama makanan** baris aktif); mode `A%` menampilkan `<label> <val> %` atau `'   -'`; tidak ada baris ringkasan makro terpisah. | `#macro-summary` ekstra (`ui/index.html:L52`), judul `FA` `"Food analysis (per 100 g):"` (`header.js:L340`), mode `MA` bertanda kurung `Meal analysis (<meal>):` (`L341`), mode `A%` merender progress bar HTML + `%` bulat (`L362-370`). | Tata letak kanan penuh bar grafis dan angka persentase membulatkan desimal sehingga angka `A%` `.1` hilang. |
| **Inline Overlay `Recipe composition`** | Kontrol mengambang di dalam `TMain` (`ListBox2 [116,112,311,289]` + `BitBtn1 [342,368,75,25]`) menumpuk di atas grid utama (`Spec B5/Overlay`, `5.5 A`). | Modal dialog standar tengah layar `openRecipeCompositionModal` (`ui/modals.js:L150-169`) dengan tabel `Amount / Code / Ingredient`. | Memutus konteks posisi di atas baris resep pada grid. |
| **`TNaehrstoffwahl` (`Nutrient selection`, `F3`)** | Kiri: `DstLabel` (`Available nutrients`) di **ATAS** `VerfugbNst` (`TabOrder 0`); Tengah: `SrcLabel` (`Order of selected nutrients`) di **ATAS** `AngezNst` (`TabOrder 1`); Kanan atas: `Label2` (`View files`) -> **`RadioButton1..7` + 7 editable `TEdit` (`Edit1..7`)**; Tengah kanan: `&Sort`, `Reset`; Bawah kanan (`[414,393..465]`): **`&OK` (`TabOrder 2`) -> `Cancel` (`3`) -> `Help` (`4`)**. | `modals.js:L824-857`: Kedua `.cn-list` tidak punya `tabindex="0"` (terlewati saat `Tab`!); `Edit1..7` diganti **`<span class="cn-view-box">` non-editable**; `TabOrder` DOM menempatkan Radio preset -> `Sort` -> `Reset` -> `OK` -> `Cancel` -> `Help`. | Pengguna tidak bisa fokus ke list lewat keyboard (`Tab`) dan tidak dapat mengganti nama preset *View files*. |
| **`TSearch` (`Food search`)** | Judul `Food search`; Top-right `TrackBar1` (`0..10000`) berlabel kiri `"and then the amount"` (mengisi batas `Amount` di grid `StringGrid1`); tombol bawah sejajar kanan: `Reset` (`TabOrder 9`), `Help` (`3`), `Cancel` (`4`), `&OK` (`5`). | `modals.js:L458-500`: Judul `"Search foods for nutrients"`; top-right `#ts-tol` adalah **slider `"= tolerance: 10%"` (1..50%)** yang tidak ada di native; footer memusatkan seluruh 4 tombol di `.modal-footer`. | Slider di posisi atas-kanan memiliki fungsi berbeda total (`tolerance %` vs pengisi nilai gram `TrackBar1`). |
| **`TOptionen` (`Options`)** | `GroupBox1` (`Printout`): di dalamnya `FileListBox1` (`*.dot`) di kiri bawah memiliki **`Label1` (`'Template for MS-Word'`) tepat di ATAS `FileListBox1`**; `GroupBox2` (`Unit of energy`) ber-`TabOrder` `kJ (0) -> kcal (1)`; `GroupBox3` `Fi&x values` / `C&alculated`. | `modals.js:L725-767`: `#op-dot-list` **tidak memiliki label `'Template for MS-Word'`** di atasnya; urutan DOM/Tab radio energi `kcal` dulu lalu `kJ`; radio `Word processing` bertanda `disabled`. | Hilangnya label konteks pada daftar `.dot` dan urutan Tab radio terbalik. |
| **`TENERGY` (`TEnergy`)** | `Name` (`TabOrder 1`) di luar `Grundumsatz`, sedangkan `weiblich`/`maennlich`, `Edit1..3` (`Age 15..99`, `Height (cm) 120..250`, `Weight (kg) 30..500`) di dalam `Grundumsatz`; header tabel kanan `[kJ/(kg*h)] Energy costs`. | `modals.js:L1136-1197`: `Name` dimasukkan ke dalam `Grundumsatz`; label `"Height"` kehilangan `"(cm)"`; rentang `age/height/weight` berbeda (`1..120`, `50..240`, `5..300`); header tabel kanan `"Energy expenditure"`; `Edit1..3` memakai `min/max` longgar tanpa `TabOrder` terkelompok `GroupBox`. | Perubahan batas min/max & teks label serta kesalahan hitung ganda `Sitting + PAL` (lihat Bagian 5). |
| **`TGrafikFormN` (Sorting Chart)** | Judul **`Chart`** (`sp[215]`); area kontrol bawah terbagi 3 kolom: Kiri (`ComboBox1` + `GroupBox1 Foods/Food groups`), Tengah (`Label1` di atas **`DriveComboBox1` + `DirectoryListBox1` + `FileListBox1`** inline), Kanan (tumpuk vertikal `&Clipboard`, `&Print`, `Close`). | `modals.js:L618-645`: Judul `"Sorting the food record for nutrient content"`; pemilih file inline diganti 1 tombol `"Compare .epl files..."` + OS dialog. | Pengguna tidak bisa menelusuri folder multi-`.epl` langsung di dalam jendela modal. |
| **`TGrafikForm` (Diagram)** | Judul **`Chart`** (`sp[215]`); tombol bawah `[Help] [Clipboard] [Print] [Close]`. | `modals.js:L1318`: Judul `"Diagram — % of recommendation"`. | Perbedaan judul jendela saja; posisi 4 tombol bawah sudah identik. |
| **`TEmpfehlungen` (Recommendations)** | Judul **`Reading and changing of recommendations`**; atas: `FileListBox1 (*.rcd)` kiri, `GroupBox1 Line` (`&Cut`, `C&opy`, `&Paste`) tengah, grid 2x3 kanan (`Help`, `Cancel`, `OK` di atas; `&Fix`, `Reset` di bawah). | `modals.js:L1408-1431`: Judul menambahkan `" — <recFile>"`; tata letak toolbar atas sudah sangat mendekati native, **tetapi kolom nutrien dipotong 12 kolom (`L1405`)**. | Posisi kontrol atas sudah paritas, namun isi tabel terpotong separuh untuk preset default `24` nutrien. |
| **`TPortionen` (Portions)** | `daily`/`weekly`/`monthly` **HIDDEN** di mode normal (`Visible=False`); tabel kiri `Portion size` \| `  g` dengan baris `Standard portion:` .. **`Kitchen waste`**; kanan `Factor 1..9`, `&other amount`, `Edit1`, `&Pictures`, `Cancel`, `&OK`. | `modals.js:L335-363`: Radio `daily`/`weekly`/`monthly` **selalu tampil** di mode normal; header tabel `"Portion unit"` \| `"g"`; baris **`Kitchen waste` absen**. | Menampilkan kontrol `Food Frequency` yang seharusnya tersembunyi pada mode food record standar. |
| **`TLebensmittelwahl` & `TUberschriften`** | `Food selection`: top `[Fix] [Sort] ([Picture]*)`, tanpa input filter, tanpa tombol footer; `Headings`: kiri `ListBox` (6 item), kanan atas `[OK]` / `[Cancel]`. | `modals.js:L172-279`, `L416-455`: Tata letak `Food selection` dan `Headings` sudah sesuai kuadran native, tetapi `Food selection` minus tombol dinamis `Picture` & `Synonyms`. | Layout utama sama; `Picture` sub-modal (`TLM_bild`) belum tersedia. |

---

## 3. Gap Isi & Struktur Modal Dialog

### 3.1 Modal yang Sudah Ada di `ui/modals.js` dengan Struktur/Isi Berbeda
1. **`TEmpfehlungen` (`openRecommendationsModal`, `modals.js:L1405`):** Hanya merender **12 kolom pertama** dari `displayIndices` (`slice(0, 12)`), sehingga nutrien `#13..24` (Vit. B1, B2, B6, tot. fol.acid, Vit. C, sodium, potassium, calcium, magnesium, phosphorus, iron, zinc) **tidak dapat dilihat atau disunting** di `.rcd`. Selain itu tombol `Reset` (`L1503`) memanggil `get_recommendations_table` dari memori, bukan memulihkan file `.org` bawaan (`Spec D.1 B21`).
2. **`TLebensmittelwahl` (`openFoodSelectModal`, `modals.js:L234, 244-252`):** (a) Memotong hasil pencarian `bls.dat` (`1.065` item) pada **`limit: 200`** (`L252`); (b) kolom `Synonyms` selalu kosong `<td></td>` (`L234`); (c) tombol `BitBtn1` (`Picture` -> `TLM_bild`) absen; (d) tombol `Sort` menjalankan siklus sort (`none/name/energy`) alih-alih perilaku konfirmasi native.
3. **`TPortionen` (`openPortionsModal`, `modals.js:L345-355` & `openPortionPicturesModal`, `L294-316`):** (a) Radio `daily`/`weekly`/`monthly` selalu terlihat padahal hanya untuk mode `Food Frequency`; (b) baris **`Kitchen waste`** (`bls.dat` offset `0x483`) tidak ada; (c) galeri `Pictures` (`TPortionSize`) berjudul `"Portion sizes"` (seharusnya `"Portionsbilder"`) dan hanya menampilkan kotak kosong tanpa memuat gambar porsi maupun 5 baris referensi gambar kanan.
4. **`TSearch` (`openFoodSearchModal`, `modals.js:L470-472, 542`):** Memakai slider non-native `tolerance: 1..50%` menggantikan `TrackBar1` (`0..10000` pengisi gram ke sel `Amount`), tidak memunculkan nested `InputBox('Amount')` saat memilih `'='`, serta melanggar batas hasil tanpa memetakan kriteria `'e'`/`'m'` ke dialog `TLebensmittelwahl` / laporan RTF native penuh.
5. **`TEnergy` (`openEnergyModal`, `modals.js:L1136-1266`):** Default `age=22, height=165, weight=58` (DFM native: `15, 120, 30`), kehilangan satuan `(cm)` pada `Height`, tetap menampilkan rumus teks `(height-100)*0.9` meski perhitungan backend menggunakan `BMI_opt(age)`, serta tidak memiliki sinkronisasi `Sitting = 1440 - sum` dan `Kind of work` reset `Sitting = 0`.
6. **`TOptionen` (`openOptionsModal`, `modals.js:L710-790`):** Menyimpan `printNutrientIndices`, `printoutPath`, dan `printoutTemplate` ke `localStorage`, tetapi `printoutTemplate` (`*.dot`) & `printNutrientIndices` tidak memengaruhi keluaran RTF di `openPrintoutModal`, tombol `Word processing` tidak berfungsi (disabled), dan `Label1` (`Template for MS-Word`) hilang.
7. **`TMainForm` RTF Viewer vs `openPrintoutModal` (`modals.js:L1335-1376`):** Native membuka jendela pratinjau/editor RTF terintegrasi (`TMainForm` dengan toolbar File/Edit/Font/Align/Ruler) sebelum disimpan/cetak ke Word; `m1` langsung menulis ke disk dan memanggil `explorer`/`open`/`xdg-open`, serta **memformat `%` secara bulat `.toFixed(0)`** (bukan `1` desimal) dan belum memasukkan Atwater `%` maupun `printNutrientIndices`.
8. **`Help` (`openHelpModal`, `modals.js:L1580-1617`):**
   - `mode === "contents"`: Hanya popup 5 bullet `"Help — Shortcuts & Usage"`, belum mencakup **26 topik `help.chm`** (`Spec Lampiran C`).
   - `mode === "info"` (`TIntro`): Judul `'   '` sudah tepat, namun teks isi mengubah `"NutriSurvey for Windows"` -> `"NutriSurvey M1"`, mengganti baris `"SEAMEO-TROPMED RCCN-University of Indonesia"` & `"Copyright (c) 2007 Dr. Juergen Erhardt"`, menghilangkan `"Only for non commercial use"`, `"Best viewed with 800*600 and small fonts!"`, `"Please visit the webpage for the newest version"`, serta `ShellExecute` klik pada `mail@nutrisurvey.de` & `www.nutrisurvey.de`, dan menyisakan tombol `X` tutup pojok kanan atas (`native BorderIcons = []`).

### 3.2 `14` Form/Sub-Fitur Aktif Native yang Belum Ada di `nutrisurvey-m1`
Seluruh dialog Grup B & fitur menu berikut belum memiliki implementasi di `ui/modals.js` maupun `src-tauri`:
1. `TMANALYS` (`Calculations > Analysis of several food records...`)
2. `TEINKAUF` (`Calculations > Shopping list...`)
3. Sub-menu `F&ood Frequency` -> `&Change structure`, `&Print`, `&Enter data` (`foodfreq.dat`)
4. `TINTERVIEW` (`Calculations > Diet history...`, `intervie.dat`)
5. `TLEBENSMITTEL` (`Food > Modify food database...`, edit & tambah/hapus `bls.dat` + `lm_info.dat`)
6. `TFOODSELFORM` + `TGESAMTBLS` (`Food > Include more foods from other databases...`, `*.fta`)
7. `TPORTIONSGROESSEN` (`Food > Change portion sizes...`, edit 8 slot porsi `bls.dat` dengan overlay 131 satuan Lampiran B)
8. `TREZEPTE` (`Food > Save food record as recipe` & `Food > Change a recipe...`, `rezepte.dat` + `Naehrstoff_Erhaltung.dat` 15 retensi)
9. Ekspor/Impor Teks Pangan (`Food > Save foods in a file` & `Food > Import foods from file` -> `lebensmittel.txt`)
10. `TBESCHREIBUNGEN` (`Extras > Modification of nutrient description, headings and groups for energy values`, edit `sprache.dat`)
11. `TFKONVERT` (`Extras > Import of data from a previous version of NutriSurvey`)
12. `TANTH_CF` + `TGRAFIKANTHRO` (`Extras > Individual anthropometric assessment` & tombol toolbar #15, `anthro_data.dat` + LMS CDC `ant_new.dat`)
13. `TLM_BILD` (`PopupMenu1 > Picture for food/recipe` & tombol `Picture` di `TLebensmittelwahl`)
14. `help.chm` (`26` topik dokumentasi pada Lampiran C).

---

## 4. Audit Interaksi Mikro Modal (`Drag-and-Drop`, `Reordering`, `Double-Click`, & Live Sync)

### 4.1 Audit Mendalam: `TNaehrstoffwahl` (`ui/modals.js:L814-989` vs Spec `5.4 A`)

| Aspek Interaksi | Perilaku Native (`0x50627c..0x507308`, Spec `5.4 A`) | Kondisi Aktual di `nutrisurvey-m1` (`ui/modals.js`) | Status & Temuan Bug |
| :--- | :--- | :--- | :--- |
| **a. Drag-and-Drop Transfer (Antar Daftar)** | Dua arah (`VerfugbNst` <-> `AngezNst`), diset `DragMode=dmAutomatic`. Drop `VerfugbNst -> AngezNst` masuk ke `TopIndex + (Y div 13)` (dengan guard **`Y > 12`** agar slot 0 tetap aman). Drop `AngezNst -> VerfugbNst` menyisipkan ke **`index 0`** daftar kiri dan **menolak** index `0` (`energy` terkunci). | `VerfugbNst -> AngezNst` (`L915-918, L939-942`) bekerja ke posisi item atau akhir list. **`AngezNst -> VerfugbNst` (`L953-961`) GAGAL mengunci index `0` (`energy` bisa dibuang keluar)**! Selain itu item yang dibuang selalu kembali ke urutan indeks `state.meta`, bukan disisipkan ke puncak (`index 0`) `Available nutrients`. | **BUG KRITIS** (index `0` `energy` tidak dikunci saat transfer keluar; item terbuang tidak muncul di puncak kiri). |
| **b. Drag-and-Drop Reordering (Dalam `Order of selected nutrients`)** | Aktif hanya di `AngezNst`. Syarat `ItemIndex > 0` (**`energy` terkunci di slot `0`**) dan target `Y > 12` (item lain tidak bisa diseret ke atas `energy`!). Di `VerfugbNst`, drag ke diri sendiri diabaikan. | `modals.js:L919-924` & `L942-946`: membolehkan menyeret `energy` (`pos === 0`) ke bawah dan menyeret nutrien lain ke posisi `0` sebelum `energy`! Lebih parah lagi: `ui/grid.js:L38-46` memaksa kolom pertama nutrien grid utama **selalu `Energy`**, mengabaikan urutan baru di `displayIndices`! | **BUG PARITAS + DESINKRONISASI** (`Order` di modal mengizinkan geser slot `0`, tetapi grid mengabaikan posisi `0`). |
| **c. Double-Click, Tombol Panah, `MultiSelect`, `&Sort`, `Reset`** | **Tanpa tombol panah `< / > / << / >>`**. **Tanpa `OnDblClick`**. `MultiSelect=True` kosmetik VCL saat memilih baris, transfer drag tetap **1 item `ItemIndex`**. `&Sort` mengurutkan kedua daftar menurut **ID kanonik `1..224`**. | Benar tanpa tombol panah. **Mengizinkan `ondblclick` (`L880`, `L898`)** tanpa mengunci `pos === 0` (`energy` bisa terhapus dengan double-click; jika seluruh item dihapus, klik `OK` di `L980` diam-diam mengabaikan perubahan tanpa error). Tidak ada multi-select highlight. **`#cn-sort` (`L966-969`) mengurutkan `active` secara alfabetis A–Z** (menggeser `energy` keluar dari posisi awal & tidak mengurutkan `Available`). | **BUG** (`ondblclick` menghapus `energy`; `#cn-sort` alfabetis bukannya urutan kanonik database). |
| **d. Live State Synchronization ke Grid Utama** | Klik `&OK` menyimpan preset radio aktif ke `winebis.ini`, lalu `FormActivate` mendeteksi perubahan jumlah/urutan kolom -> resize `ColCount = N + 5`, update header & sel grid + `ListBox1`. | Klik `OK` (`L979-983`) menyimpan `state.displayIndices` ke `localStorage` dan memanggil `syncWorkspace()`, merender ulang kolom grid + panel analisis kanan. | Berfungsi untuk nutrien indeks `> 0`, namun posisi `energy` di grid tetap terkunci di kiri (`grid.js:L38-46`) walau tergeser di modal, dan tidak menulis ke `winebis.ini` atau memperbarui slot preset aktif. |

### 4.2 Matriks Interaksi Mikro Modal Lainnya
- **`TPortionen` (`modals.js:L318-413`):** Klik keypad `1..9`, klik tombol keyboard `1..9`, double-click baris, dan `ArrowUp`/`ArrowDown` bekerja. **Gap:** Nilai yang diterapkan dibulatkan 1 desimal `Math.round((g / div)*10)/10` (native mem-`StrToInt` dan menuliskan label `'1 <nama_porsi>'` ke `Col 4` grid), sementara `ArrowUp/Down` tidak memperbarui nilai kotak `other amount`.
- **`TEnergy` (`modals.js:L1220-1256`):** Perubahan input/radio live me-recalc tanpa `Reset` `Sitting` saat memilih `Kind of work`, dan tanpa auto-fill `Sitting = 1440 - sum` saat mengedit baris `Optional data`.
- **`TSearch` (`modals.js:L507-555`):** Multi-select klik pada `Food groups` dan checkbox `normal portion` live memperbarui statistik `max` & `Ø` grid (paritas baik!). **Gap:** `max` & `Ø` memakai ambang `v >= 100 ? 0 : 1` desimal (`L72`), padahal native (`0x4f8490`) memakai **`max_stat < 10.0` (1 desimal), `>= 10.0` (0 desimal)**.

---

## 5. Analisis Bug Logika & Mekanika Spreadsheet Workspace + Core Engine

1. **Mode `FA` (`Food analysis`) Salah Menghitung Per `100 g` Bukan Porsi Row Aktif (`core.rs:L757-778`, `ui/header.js:L254,340`):**
   - `analyze_single_food` meng-hardcode `grams: 100.0` (`core.rs:L775`) dan mengabaikan `r.grams` baris terpilih (misal `250 g`). Panel kanan melabelinya `"Food analysis (per 100 g):"` bukan nama makanan aktif (`Spec 1.3 D`, `2.5 B`).
2. **Mode `MA` (`Meal analysis`) Mengabaikan Pembagi `Days` (`core.rs:L751`, `ui/header.js:L341`):**
   - `analyze_meal` meneruskan konstanta `days = 1` (`L751`) ke `analyze_plan_with_indices`, sehingga menaikkan `Days` menjadi `2` atau `7` tidak pernah membagi hasil `MA` (`Spec 5.3 #3`). Selain itu judulnya berformat `"Meal analysis (<meal>):"` instead of `"Meal analysis:"`.
3. **`TEnergy` Menghitung Ganda `Sitting (960 min)` + `PAL 145%` (`ui/state.js:L73-76`, `core.rs:L837-843`):**
   - `state.energyProfile` diinisialisasi dengan `palIndex: 1` (`145%`) DAN `activityMinutes: [480, 960, 0, ...]` (`Sitting = 960 min`, rate `2 kJ/kg/h`). `compute_energy_requirement` menjumlahkan keduanya: `(1.45 - 1)*BMR + (960/60)*2*W` — **menambahkan +1.856 kJ (+444 kcal) hantu** pada profil standar, dan mengklik radio `Kind of work` tidak mereset `Sitting` ke `0` (`Spec 5.3 #5`).
4. **Rumus `TSearch` `'Density'` Salah Total (`core.rs:L978-993` vs `Spec 5.3 #6`):**
   - `core.rs` menghitung rasio `dens = nutrient / energy_basis` dan mensyaratkan `dens >= target`. Native (`0x004f515d`) menghitung **`G_needed = (Target_Amount * 100.0) / V_per_100g`** dan lolos jika `0 < G_needed < 10000 g`. Seluruh kueri `Density` di `nutrisurvey-m1` memberi hasil salah atau kosong.
5. **Kehilangan Data Footer `.epl` 3-Baris & Metadata Energi saat Load/Save/Info (`core.rs:L562-569, L637-641`, `ui/app.js:L208-218`):**
   - `parse_diet_epl_grid` hanya memotong **2 baris footer** (`all_lines.len() - 2`). Saat berkas `.epl` memiliki baris komentar non-kosong ke-3, baris `'a ...'` berada di `len - 3` -> gagal dikenali dan ikut masuk ke parser grid!
   - Lebih berbahaya: `openRecordInfo` (`app.js:L214`) menulis `state.footerLines = txt ? [txt, ""] : []`, **menghapus permanen** baris profil `'a ...'` & tanggal dari `.epl` saat file disimpan.
6. **Input & Pencarian Kolom `Food` Tidak 1:1 dan Menghilangkan Ketikan saat `Tab`/Klik (`ui/grid.js:L316-336, L472-486`):**
   - Mengetik membuka `<input>` (`startEdit`); bila pengguna pindah dengan `Tab` atau klik sel lain (`onblur`), `finish(true, false)` gagal memanggil pencarian -> teks makanan yang baru diketik **lenyap**.
   - Saat menekan `Enter`: **0 hasil** tidak menutup sel dengan pesan `sp[44]`, dan **1 hasil** tidak langsung mengisi baris + pindah ke `Amount` (tetap memaksa modal).
   - `Backspace` tidak menghapus isi baris bila input menjadi kosong sampai editor di-commit.
   - `ondblclick` di `Food` memulai edit teks, bukan membuka `PopupMenu1` (`24` grup).
7. **Input `Amount` Tidak Real-Time Per Ketukan & Navigasi `Enter`/`DblClick` Salah (`ui/grid.js:L246-248, L337-374, L461-470`):**
   - Kalkulasi grid & panel kanan baru jalan setelah `Enter`/`Tab`/`blur`, bukan **setiap penekanan tombol** (`Spec 2.3 #2`).
   - Tidak membatasi panjang `<= 5` karakter maupun karakter valid `0-9 . ,`.
   - `Enter` di `Amount` terisi **tidak** memindahkan kursor ke `(Food, Row + 1)`; `Enter` di `Amount` kosong membutuhkan **2× `Enter`** (membuka input editor dulu baru membuka `TPortionen`); `ondblclick` di `Amount` tidak membuka `TPortionen`.
   - **`Portions` (`Col 4`):** `GridRow` tidak menyimpan teks satuan porsi (`'1 Slice thin'`); `grid.js:L67-70` selalu memalsukannya dengan `portions[0].label` milik baris aktif saja.
8. **Navigasi Keyboard Grid, `Cut`, `Insert`, `Delete`, & `ArrowDown` (`ui/grid.js:L404-489`, `ui/state.js:L221-272`):**
   - Bare `Delete` menghapus baris (dan bila hanya kolom `Amount` disorot, hanya mengenolkan `grams` alih-alih mengosongkan baris), padahal native mengikat **`Ctrl+Del`** dan selalu mengosongkan seluruh baris (`Spec 2.4 A`).
   - `ArrowLeft` di `Food` tidak diblokir ketika `showCodeCol` menyala; `Tab` memantul `Food <-> Amount` alih-alih pindah kontrol dialog.
   - `cutSelectedRows` hanya mengosongkan sel **tanpa menggeser baris bawah ke atas**, dan tidak menyinkronkan berkas clipboard `zwischen.dat`.
   - `insertLineAtActiveRow` menambah jumlah baris array (`> 100`) instead of menjaga buffer tetap 399/400 baris.
   - `ArrowDown` pada baris terbawah (`grid.js:L415`) menyisipkan `emptyRow()` tanpa memperbarui `meal` dari heading sebelumnya.
9. **Context Menu Klik-Kanan (`ui/grid.js:L509-597` vs Spec `2.4 B` & `5.5 B`):**
   - Menampilkan `10` item Edit + submenu `Add food from group` dengan nama grup disingkat (`state.js:L4-12`: mis. `"Cereals"` vs `"Cereals, milled products"`), alih-alih daftar datar native **`27` item** (`Portion sizes`, `Recipe composition` hidden kecuali awalan `'_'`, `Picture for food/recipe`, plus `24` grup `(&B)..(&_)`) yang difilter database (`CM_Exist`). Selain itu deteksi resep di `L535` salah mencocokkan `/^[_XY]/i` (native hanya `'_'`).
10. **Panel Kanan `A%`, Atwater `(0%)`, `parse_gruppen`, `DECKUNG`, `AdjustEnergy`, & `12/30/58` (`ui/header.js`, `core.rs`, `main.rs`, `modals.js`):**
    - `header.js:L371` mencetak `(0%)` di samping `protein/fat/carbohydr./alcohol` saat sheet kosong/energi 0, sedangkan native (`MacroKJ <= 0`) tidak menampilkan `(XX%)`.
    - `core.rs:L326` (`adjust_recommendations_12_30_58`) membagi `excess_kj` oleh `1700` (`/100` quirk) alih-alih `17` (`Spec 5.3 #4` — tes unit `L1427` saat ini justru mengunci perilaku `/100`).
    - `parse_gruppen` (`core.rs:L220`) membuang baris berawalan `'('` (judul grup utama `B..Z`) sehingga `compute_food_group_distribution` (`core.rs:L1289-1295`) mencocokkan **sub-grup pertama** (`B0`) alih-alih nama grup utama dari `sprache.dat`.
    - `openAdjustEnergyModal` (`modals.js:L1573`) membulatkan `grams` ke `0.1 g` alih-alih bilangan bulat `Round()` (`Spec 1.1 #9`).
    - `get_deficit_foods` (`main.rs:L536`) mencocokkan `DECKUNG.DAT` pakai `.contains()` longgar instead of kecocokan eksak `long_name` dari `sprache.dat`.
    - `compute_nutrient_sorting_cmd` (`main.rs:L384`) mengalikan ulang `* d` saat membaca file `.epl` eksternal dan membandingkannya dengan mode tunggal yang membagi `/ d`.

---

## 6. Prioritas Perbaikan (Bug, UX Layout, & Parity Fix Queue)

Berikut antrean perbaikan berurutan paling kritikal (`Must fix` -> `Should fix` -> `Nice to have`). **Total: 20 temuan bernomor** (memadatkan 7 detail minor duplikat seperti keselarasan shortcut `&` per item menu ke dalam temuan #12).

### Must fix (Bug Perhitungan, Data Loss, & Interaksi Rusak Kritis)

1. **`FA` (`Food analysis`) salah menghitung per 100 g alih-alih gram baris aktif** (`src-tauri/src/core.rs:L757-778`, `ui/header.js:L254,340`)
   - **What this is:** Mode `FA` pada panel analisis kanan seharusnya membaca kandungan gizi dari makanan pada baris kursor aktif.
   - **Problem:** `analyze_single_food` memaksa `grams: 100.0` dan `header.js` melabelinya `"Food analysis (per 100 g):"`. Memilih `Tea (beverage) 250 g` tetap menampilkan nilai per `100 g`.
   - **Fix:** Ubah `core.rs:L775` agar memakai `grams: r.grams`, tampilkan nama makanan aktif sebagai baris judul panel kanan di `header.js:L340`, dan samakan tooltip ke `"Food analysis"`.
   - **If we skip it:** Analisis satu makanan selalu meleset setiap kali porsi berbeda dari `100 g`.

2. **`MA` (`Meal analysis`) tidak membagi nilai dengan `Days`** (`src-tauri/src/core.rs:L751`, `ui/header.js:L341`)
   - **What this is:** Mode `MA` merata-ratakan total nutrien dalam satu section meal (`BREAKFAST`, `LUNCH`, dst.) terhadap jumlah hari rencana (`Days`).
   - **Problem:** `main.rs:L272-283` tidak meneruskan `days` dan `core.rs:L751` meng-hardcode `1`. Mengatur `Days = 7` membuat total meal di `MA` 7× lebih besar dari `TA`.
   - **Fix:** Teruskan parameter `days: u32` ke `analyze_meal` dan hapus tanda kurung nama meal pada judul `"Meal analysis:"` di `header.js:L341`.
   - **If we skip it:** Rencana diet multi-hari melaporkan angka rata-rata makan harian yang salah besar.

3. **`.epl` footer komentar ke-3 hilang & `Information for the food record` menghapus metadata `.epl`** (`src-tauri/src/core.rs:L562-569, L637-641`, `ui/app.js:L208-218`)
   - **What this is:** Pembaca/penulis `.epl` native menyimpan tepat 3 baris footer (profil energi `#`-delimited `a ...`, baris tanggal tab-delimited, dan komentar plan).
   - **Problem:** `parse_diet_epl_grid` hanya memeriksa `len - 2`, sehingga `.epl` dengan komentar non-kosong gagal mendeteksi baris `'a ...'`. Lebih fatal, `openRecordInfo` (`app.js:L214`) mengganti `state.footerLines` menjadi `[txt, ""]` dan memusnahkan metadata profil energi & tanggal saat Save.
   - **Fix:** Deteksi baris footer terakhir berawalan `"a "` (membaca hingga 3 baris `footerLines[0..3]`), dan pada `openRecordInfo` hanya perbarui slot `footerLines[2]` tanpa menyentuh `footerLines[0..1]`.
   - **If we skip it:** Menyunting komentar rencana merusak profil energi/tanggal berkas `.epl` saat dibuka di native atau dibuka ulang.

4. **`TEnergy` menghitung ganda `Sitting (960 min)` di atas `PAL 145%`** (`ui/state.js:L73-76`, `ui/modals.js:L1220-1256`, `src-tauri/src/core.rs:L837-843`)
   - **What this is:** Kalkulator kebutuhan energi dihitung baik lewat radio `Kind of work` (`PAL 120..220%`) atau penjumlahan 9 aktivitas 24-jam di `Optional data`.
   - **Problem:** `state.energyProfile` men-set `palIndex: 1` (`145%`) dan `Sitting = 960` secara bersamaan. Saat `Energy requirement` dibuka dengan data default (`58 kg`), `compute_energy_requirement` menjumlahkan `+0.45*BMR` PLUS `+1856 kJ` (`+444 kcal`) dari `Sitting`.
   - **Fix:** Saat memilih radio `Kind of work`, reset seluruh `activityMinutes` (termasuk `Sitting` -> `0`) sesuai native `0x573570`; saat mengedit `Optional data` > `0`, hitung otomatis `Sitting = max(0, 1440 - sum_lain)` dan nonaktifkan tambahan persen radio (`pal_pct = 100`).
   - **If we skip it:** Target kebutuhan energi pengguna meleset ~440+ kcal/hari ketika `Kind of work` aktif.

5. **`TSearch` `'Density'` memakai rumus rasio terbalik dari native** (`src-tauri/src/core.rs:L978-993`)
   - **What this is:** Operator kondisi `Density` pada `Food search` mencari bahan pangan menurut seberapa sedikit gram makanan diperlukan untuk memenuhi target nutrien.
   - **Problem:** `core.rs:L987-990` menghitung `val / energy_kcal >= target`, sehingga mencari `Vit. C` dengan `Density 100` mengembalikan 0 makanan alih-alih makanan ber-gram minimal per 100 mg Vit. C.
   - **Fix:** Terapkan rumus disassembler `0x004f515d`: `g_needed = (c.value * 100.0) / val_per_100g` dan cocokkan `g_needed > 0.0 && g_needed < 10000.0` (urut menaik menurut `g_needed`).
   - **If we skip it:** Pencarian kondisi `Density` tidak berguna dan berbeda 100% dari versi Windows.

6. **`Nutrient selection` (`F3`): indeks `0` (`energy`) tidak terkunci & sort alfabetis** (`ui/modals.js:L872-971`, `ui/grid.js:L38-46`)
   - **What this is:** Daftar `Order of selected nutrients` menjaga kolom 1 (`energy`) tetap di posisi `0`, sementara `Available <-> Selected` memindahkan 1 item.
   - **Problem:** Double-click atau drag ke kiri pada `energy` menghapusnya dari daftar terpilih; drag reorder membolehkan item lain masuk indeks `0`; tombol `Sort` mengurutkan alfabetis A–Z yang menggeser `energy`; sementara `grid.js:L38` meng-hardcode `energy` selalu di kolom pertama sehingga daftar modal dan grid menjadi tidak sinkron.
   - **Fix:** Kunci `pos === 0` (`energy`) di `sEl.ondrop`, `div.ondrop`, `aEl.ondrop`, dan `ondblclick`; sisipkan item terbuang ke puncak `Available` (atau biarkan terurut kanonik); ubah `#cn-sort` menjadi `.sort((a, b) => a - b)` untuk kedua daftar; sediakan input editable untuk nama 7 preset `View files`.
   - **If we skip it:** Pengguna dapat menghapus kolom `Energy`, membuat dialog preset keluar dari urutan kanonik, dan mengalami ketidakcocokan urutan antara modal `F3` dan grid.

7. **`Read and change recommendations` memotong daftar menjadi 12 nutrien** (`ui/modals.js:L1405`)
   - **What this is:** Editor nilai target pada `dge2000.rcd`, `dge.rcd`, `fao-who.rcd`, dan `rda.rcd`.
   - **Problem:** `.slice(0, 12)` membuang nutrien ke-`13..24` dari preset default (`Vit. B1`, `B2`, `B6`, `folate`, `Vit. C`, dan seluruh mineral `sodium..zinc`).
   - **Fix:** Hapus `.slice(0, 12)` di `modals.js:L1405` dan pulihkan data dari berkas `.org`/disk pada tombol `Reset` (`L1503`).
   - **If we skip it:** Seluruh mineral & sebagian besar vitamin mustahil diedit atau disimpan ke file `.rcd`.

8. **Ketikan kolom `Food` hilang saat `Tab`/klik sel lain & tidak ada alur 0/1 match pada `Enter`** (`ui/grid.js:L316-336, L246-249`, `ui/modals.js:L243-256`)
   - **What this is:** Input nama makanan dan pemilihan otomatis dari `bls.dat`.
   - **Problem:** Mengetik `"bread"` lalu menekan `Tab` atau mengklik `Amount` menghilangkan ketikan `"bread"` tanpa mencari di database (`finish(true, false)` tidak memanggil lookup). Selain itu menekan `Enter` saat 0 hasil tidak memunculkan `MessageDlg` `sp[44]` dan 1 hasil tetap membuka modal.
   - **Fix:** Pada `Enter` di `Food`, jalankan kueri terlebih dulu: `0` hasil -> kosongkan sel + tampilkan pesan `No food found! Please try less letters, no capitals or different writing.`; `1` hasil -> isi baris langsung dan pindah kursor ke `Amount`; `> 1` hasil -> buka `Food selection`; hubungkan `dblclick` kolom `Food` ke `PopupMenu1` (`L247`).
   - **If we skip it:** Input cepat ala Excel/NutriSurvey gagal di setengah skenario harian pengguna.

9. **Input `Amount` tidak real-time per ketukan, `Enter` tak turun baris, & `Portions` (`Col 4`) tidak tersimpan** (`ui/grid.js:L67-70, L246-248, L337-374, L461-470`, `ui/modals.js:L368-373`)
   - **What this is:** Entri gramatur pada `Col Amount` serta sinkronisasi kolom `Portions` (`Col 4`) dan panel kanan.
   - **Problem:** Nilai baru dihitung saat `Enter`/`blur`, panjang tak dibatasi 5 char, `Enter` di `Amount` kosong tak langsung buka `Selection of portions`, `Enter` di `Amount` terisi tak turun ke `(Food, Row+1)`, dan `Col 4` `Portion` selalu memalsukan `portions[0].label` pada baris aktif saja.
   - **Fix:** Validasi input `Amount` (`[0-9.,]`, max 5 char), panggil kalkulasi/sync pada event `input`, arahkan `Enter` (terisi -> `(Food, Row+1)`, kosong -> buka `Portions`), dblclick `Amount` -> `Portions`, dan simpan `portionLabel` per `GridRow` di `state.js` & `.epl`.
   - **If we skip it:** Pengguna harus selalu menekan dua kali lebih banyak untuk mengisi porsi dan kehilangan teks porsi ketika berpindah baris/menyimpan `.epl`.

10. **Shortcut & perilaku `Delete` vs `Ctrl+Del`, `Cut` tidak menggeser baris, & `ArrowLeft` di `Food`** (`ui/grid.js:L421-459`, `ui/state.js:L221-272`)
    - **What this is:** Operasi baris spreadsheet (`Cut`, `Insert`, `Delete contents`) dan batas navigasi kiri.
    - **Problem:** Bare `Delete` menghapus baris/grams (native hanya mengikat `Ctrl+Del` dan selalu mengosongkan seluruh baris), `cutSelectedRows` meninggalkan baris kosong tanpa menarik baris di bawahnya ke atas, `insertLineAtActiveRow` menambah panjang baris melampaui `400`, dan `ArrowLeft` bergeser ke kolom `Code` jika aktif.
    - **Fix:** Pindahkan `deleteSelectedContents` ke `Ctrl+Del` (hapus penuh isi baris), ubah `cutSelectedRows` agar melakukan `splice` naik, kunci batas `RowCount` saat `Insert`, cegah `ArrowLeft` keluar kiri kolom `Food`, dan sinkronkan `meal` pada `ArrowDown` baris terakhir (`grid.js:L415`).
    - **If we skip it:** Memotong baris menyisakan baris kosong yang mengganggu perhitungan cetak/raport dan tombol `Del` tidak sengaja menghapus data makanan.

---

### Should fix (Paritas UI/UX Spasial, Context Menu, Labeling Verbatim, & Formula Sekunder)

11. **Context menu klik-kanan menampilkan 10 item Edit + submenu singkat alih-alih 27 item datar verbatim** (`ui/grid.js:L528-597`, `ui/state.js:L4-12`)
    - **What this is:** Menu konteks `PopupMenu1` pada sel spreadsheet.
    - **Problem:** `grid.js` memakai struktur 10 item + 1 submenu bertuliskan grup singkat (`(C) Cereals` alih-alih `(&C) Cereals, milled products`), men-disable `Recipe composition` alih-alih menyembunyikannya untuk non-`_`, dan memeriksa `/^[_XY]/i` (native hanya awalan `'_'`).
    - **Fix:** Ganti isi `contextmenu` menjadi 27 item datar verbatim dari `Spec 2.4 B` (`Portion sizes`, kondisional `Recipe composition`, `Picture for food/recipe`, plus `(&B)..(&_)`) dan perbaiki pengecekan resep menjadi `row.code.startsWith("_")`.
    - **If we skip it:** Pengguna tidak punya akses 1-klik langsung ke 24 kelompok makanan serta melihat opsi resep pada makanan non-resep (`X`/`Y`).

12. **Ketidaksesuaian label verbatim Menu, Toolbar (18 vs 16 ikon + `Undo/Redo`), & Tooltip `Display options`** (`ui/header.js:L30-268`, `ui/app.js:L237-238`)
    - **What this is:** Seluruh teks menu bar, sub-menu, tombol toolbar, dan tooltip `Print`/`TA`/`A%`/`FA`/`MA`/`NC`.
    - **Problem:** Dua item `Extras` terpotong (`Modification of nutrient description...`, `Import from previous version...`), `File` disisipi `Export CSV...` & `Select Data Folder...` dengan urutan `Exit`/MRU terbalik, `Edit`/toolbar menambahkan `Undo`/`Redo`, seluruh 16 tooltip toolbar tidak verbatim (`Paste` vs `Insert lines`), dan `tb-save` aktif meski `!state.dirty`.
    - **Fix:** Terapkan tabel label & shortcut verbatim pada Bagian 1 (hapus/pindahkan `Export CSV`/`Select Data Folder` & `Undo/Redo` bila mengejar paritas ketat `16` ikon, kunci `tb-save` pada `state.dirty`, tambahkan `Tab` separator `Help`, dan tampilkan sub-menu `Food Frequency`). *(Catatan: detail mnemonic `&` per item menu digabung di temuan ini.)*
    - **If we skip it:** Dokumentasi pengguna asli (`help.chm`) dan pengguna berpengalaman tidak dapat mencocokkan nama menu dan posisi ikon toolbar.

13. **Gap Tata Letak Spasial `Days` stepper, `DGE2000` tombol, `TPortionen` radio `Food Frequency`, & `TNaehrstoffwahl` `TabOrder`** (`ui/index.html:L20-28`, `ui/modals.js:L345-350, L470-472, L730, L825-858`)
    - **What this is:** Penataan posisi relatif tombol terhadap kontrol input untuk *muscle memory*.
    - **Problem:** Tombol `-` berada di kiri `#days-input`; `DGE2000` dijadikan tombol popup `.rcd`; radio `daily/weekly/monthly` selalu muncul di `Selection of portions`; `Tolerance 10%` di `Food search` menggantikan `TrackBar1 (0..10000)` pengisi gram; `Template for MS-Word` label absen di `Options`; daftar di `F3` tak bisa di-`Tab`.
    - **Fix:** Ubah `days-stepper` menjadi `[input][ - / + vertical ] Days`, jadikan `DGE2000` label statis, sembunyikan radio frekuensi di `TPortionen` saat bukan mode FFQ, tambah `tabindex="0"` & `Label` yang absen pada `TOptionen`/`TNaehrstoffwahl`, dan kembalikan fungsi slider `TrackBar1` di `TSearch`.
    - **If we skip it:** Alur navigasi keyboard `Tab` dan titik klik pengguna lama terus bertabrakan dengan kebiasaan NutriSurvey native.

14. **Panel kanan `A%` menampilkan bar grafis + `%` bulat serta `(0%)` pada makro kosong** (`ui/header.js:L354-374`)
    - **What this is:** Format daftar analisis nutrisi di panel kanan (`TA`/`A%`/`FA`/`MA`).
    - **Problem:** `A%` menyembunyikan nilai desimal `.1` dengan `Math.round(pct)%` & progress bar; `#macro-summary` menduplikasi baris makro; baris `protein/fat/carbohydr./alcohol` mencetak `(0%)` saat semua makro `0` (`Spec 5.3 #4` hanya menempelkan `(XX%)` bila `MacroKJ > 0`).
    - **Fix:** Ganti renderer `AN` di `header.js:L362-370` menjadi format teks `1` desimal + `'   -'` jika null, hapus `#macro-summary`, dan beri guard `totalMacroKj > 0` sebelum menambahkan tag `(XX%)`.
    - **If we skip it:** Pembulatan `A%` memunculkan deviasi 1% dibanding laporan NutriSurvey, sementara baris ekstra mengurangi ruang vertikal 24 nutrien.

15. **Kesalahan lookup nama grup `parse_gruppen`, matching `DECKUNG.DAT`, & `limit: 200` pencarian BLS** (`src-tauri/src/core.rs:L214-229, L915, L1289-1295`, `src-tauri/src/main.rs:L534-537`, `ui/modals.js:L252`)
    - **What this is:** Pemetaan kode grup makanan untuk `Food group distribution`, pencarian `Foods for deficit supply`, dan isi grid `Food selection`.
    - **Problem:** `parse_gruppen` membuang header grup utama `(...)` sehingga distribusi grup mengambil kode sub-grup 2-karakter; `get_deficit_foods` memakai `.contains()` longgar pada `DECKUNG.DAT`; `openFoodSelectModal` membatasi hasil pada `200` item dari `1.065` item `bls.dat`.
    - **Fix:** Ambil label 24 grup utama dari `sprache.dat` (`sp[175..198]`) alih-alih sub-grup 2-huruf, cocokan `DECKUNG.DAT` terhadap `meta[nr.index].name` eksak, dan naikkan/virtualisasikan kapasitas `openFoodSelectModal` ke `1.065+` penuh (`limit: 2000`).
    - **If we skip it:** Nama grup di laporan distribusi tidak akurat dan ratusan makanan di grup besar terpotong dari dialog pilihan.

16. **Implementasi `14` Modal/Sub-Menu Grup B & `Kitchen waste` / ` Synonyms` / `RTF` yang masih absen** (`ui/header.js:L99-129`, `ui/modals.js:L234,330,785,1573`)
    - **What this is:** Fitur inti NutriSurvey yang masih `disabled: true` (`TManalys`, `TEinkauf`, `Food Frequency`, `TInterview`, `TLebensmittel`, `TFoodselform/TGesamtBls`, `TPortionsgroessen`, `TRezepte`, `Save/Import foods`, `TBeschreibungen`, `TFKonvert`, `Tanth_cf/TGrafikAnthro`, `TLM_bild`, `help.chm 26 topik`) serta atribut data hilang (`Kitchen waste`, `printNutrientIndices` di RTF, pembulatan `Round()` integer di `Adjusting the energy`).
    - **Problem:** Sebagian besar menu `Calculations`, `Food`, dan `Extras` nonaktif; `Adjusting the energy` membulatkan `0.1 g` alih-alih integer; `Options` `printNutrientIndices` tak masuk laporan RTF; `Intro` tak memuat teks verbatim 2007.
    - **Fix:** Eksekusi bertahap modul prioritas (`TRezepte` + `TPortionsgroessen` + `TLebensmittel` + `Tanth_cf` + `TManalys`/`TEinkauf`/`TInterview`/`Food Frequency`), sambungkan `printNutrientIndices` ke `openPrintoutModal`, gunakan `Math.round()` di `openAdjustEnergyModal`, dan perbarui teks `openHelpModal("info")`.
    - **If we skip it:** Aplikasi belum dapat dipakai untuk alur manajemen resep, kustomisasi porsi/database pangan, maupun antropometri anak.

---

### Nice to have (Penyempurnaan Presisi & Kompatibilitas Minor)

17. **`adjust_recommendations_12_30_58` mempertahankan `/100` quirk dibanding disassembly `0x48d6ec`** (`src-tauri/src/core.rs:L326, L1426`)
    - **What this is:** Perhitungan alokasi karbohidrat ketika protein 12% melebihi batas atas `80.0 g`.
    - **Problem:** `core.rs:L326` membagi `excess_kj` oleh `1700.0` (diuji secara eksplisit di test `L1427`), berbeda 100× pada komponen kelebihan energi dibanding konstanta `17.0` pada Spec `5.3 #4`.
    - **Fix:** Pastikan perilaku runtime live `nutrisurvey.exe` pada target energi tinggi (`3346 kcal`) lalu sesuaikan `ATWATER_CARB * 100.0` -> `ATWATER_CARB` bila diperlukan beserta test unitnya.
    - **If we skip it:** Terjadi selisih minor target karbohidrat khusus saat kebutuhan energi tinggi (`> 2667 kcal`) dalam mode `Calculated`.

18. **Pembulatan Banker's Rounding (`Round-Half-to-Even`) & batas desimal statistik `TSearch`** (`ui/grid.js:L295`, `ui/modals.js:L72`)
    - **What this is:** Pemformatan float pada sel grid & `max` / `Ø` `Food search`.
    - **Problem:** `.toFixed(1)` di JS memakai half-away-from-zero (Delphi `0x40b2b8` memakai half-to-even), dan `formatStatPair` (`modals.js:L72`) mengganti ke 0 desimal di ambang `>= 100` instead of native `>= 10.0` (`0x4f8490`).
    - **Fix:** Ubah ambang `formatStatPair` dari `100` ke `10`, dan bila butuh paritas absolut 0.1 terakhir gunakan helper Banker's Rounding di Rust sebelum dikirim ke UI.
    - **If we skip it:** Nilai tepat di `.x5` atau statistik antara `10..99.9` tampil satu desimal berbeda tanpa memengaruhi total dasar.

19. **`compute_nutrient_sorting_cmd` perkalian `* d` pada perbandingan `.epl` eksternal** (`src-tauri/src/main.rs:L384`)
    - **What this is:** Mode `Compare .epl files` pada modal `Chart` (`TGrafikFormN`).
    - **Problem:** `item_val` membagi `/ d`, namun cabang `!epl_paths.is_empty()` (`L384`) mengalikannya kembali `* d` sehingga membandingkan total mentah tanpa rata-rata `days` (tidak seragam dengan mode workspace `by_group` maupun per-makanan yang dibagi `days`).
    - **Fix:** Baca header `Days` dari footer baris `'a ...'` masing-masing file `.epl` eksternal untuk membagi total tiap rencana per hari secara akurat.
    - **If we skip it:** Grafik perbandingan antar beberapa `.epl` dengan jumlah hari berbeda menjadi bias terhadap rencana berdurasi lebih panjang.

20. **Tambahkan test unit untuk jalur bug `FA`, `MA(days>1)`, `TEnergy(Kind of work vs Optional)`, `TSearch(Density)`, & `.epl` 3-line footer** (`src-tauri/src/core.rs:L1340-1578`)
    - **What this is:** Perlindungan regresi logika inti di `cargo test`.
    - **Problem:** Kelima test di `core.rs` saat ini melewati seluruh jalur bug #1–#5 (`grid_epl_meal_food_analysis_and_row_values` bahkan mengunci `FA` = per 100 g di `L1459` dan melempar `vec![]` untuk aktivitas pada `TEnergy` di `L1480`).
    - **Fix:** Perbarui assertion `FA` di `L1459` dan tambah test regresi ringkas setelah memperbaiki bug #1–#5 (tidak ada tes frontend JS karena UI cukup diverifikasi via parity checklist manual).
    - **If we skip it:** Perbaikan formula berisiko regresi diam-diam saat perubahan berikutnya.

---

**Verdict:** Fungsionalitas kalkulasi dasar `TA` & baca `bls.dat`/`*.rcd` berjalan dan `5/5 cargo test` saat ini lulus, **tetapi paritas 1:1 belum tercapai**: perbaiki **#1–#10 (`Must fix`)** terlebih dahulu (`FA`/`MA`/`TSearch Density`/`TEnergy`/`F3` `energy` lock/`Footer .epl`/`TEmpfehlungen 12-col`/mekanika `Food`+`Amount`+`Cut`) baru lanjutkan pembenahan UX spasial, context menu 27 item, label verbatim, dan 14 modal Grup B pada **`Should fix` (#11–#16)**.  
**Lean parity note:** Penghapusan fitur non-native (`Undo`/`Redo`, `Export CSV...` di `File`, slider toleransi `ts-tol`, `#macro-summary` bar, dan `openRecPickerModal` jika `.rcd` dikembalikan ke `TEmpfehlungen`) akan memangkas kode non-native sekaligus memulihkan kesesuaian perilaku NutriSurvey asli tanpa menyentuh dependensi maupun tema visual.  
**Not checked:** Kompilasi target `aarch64-apple-darwin` (host Windows), verifikasi interaktif jendela GUI Tauri secara langsung saat runtime, isi berkas `src-tauri/gen/schemas/*`, serta catatan audit historis di [docs/01-analisis-dan-perancangan-ux-spreadsheet.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/01-analisis-dan-perancangan-ux-spreadsheet.md) s.d. `06` (audit mengacu penuh pada [NUTRISURVEY_1TO1_RECREATION_SPEC.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/NUTRISURVEY_1TO1_RECREATION_SPEC.md) sebagai acuan tunggal).
