# 06. Laporan Audit Lengkap & Rencana Perbaikan Bertahap — NutriSurvey M1

Dokumen ini mencatat seluruh **18 temuan hasil audit kode menyeluruh (`ponytail-audit`)** terhadap keterpenuhan target [05-analisis-dan-perancangan-debug-modal-ux.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/05-analisis-dan-perancangan-debug-modal-ux.md) beserta tahapan pengerjaan terstruktur yang memprioritaskan perbaikan item **#1–#9** terlebih dahulu.

> **Asumsi Beban & Ruang Lingkup:** Aplikasi desktop single-user lokal pada dataset standar NutriSurvey (~`1.065` pangan di `bls.dat`, `224` nutrien di `sprache.dat`, dan `100–400` baris grid per rencana `.epl`). Seluruh file non-generated telah diaudit: [main.rs](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/src-tauri/src/main.rs), [core.rs](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/src-tauri/src/core.rs), [app.js](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/app.js), [header.js](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/header.js), [grid.js](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/grid.js), [modals.js](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js), [state.js](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/state.js), [styles.css](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/styles.css), [index.html](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/index.html), [icons.js](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/icons.js), dan [Cargo.toml](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/src-tauri/Cargo.toml).

---

## 1. Catatan Lengkap Hasil Audit (18 Temuan)

### A. Must Fix (#1–#9 — Bug Kritis, Keamanan, Kehilangan Data/State)

| No | Judul Temuan | Lokasi Kode | Penyebab & Kasus Nyata | Rancangan Solusi |
|---|---|---|---|---|
| **1** | **Print Display Box mengekspor 0 baris data** | [modals.js#L1320-L1333](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js#L1320-L1333), [header.js#L343-L375](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/header.js#L343-L375), [index.html#L51-L52](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/index.html#L51-L52) | `openPrintoutModal(true)` mencari `#analysis-title`, `#analysis-summary`, `.analysis-row`, `.analysis-name`, `.analysis-val`, padahal DOM menggunakan `#analysis-mode-title`, `#macro-summary`, dan `.analysis-item` berisi 2 `<span>`. | Baca `#analysis-mode-title`, `#macro-summary`, dan dua `<span>` dalam `#analysis-list .analysis-item` (atau ambil langsung dari `state.workspaceResult.analysis.rows`). |
| **2** | **Risiko *shell injection* di Windows & gagal buka RTF di macOS** | [main.rs#L538-L544](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/src-tauri/src/main.rs#L538-L544), [README.md#L13](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/README.md#L13) | `write_and_open_rtf` meneruskan path `#op-rtf` input pengguna ke `cmd /C start "" <out_str>` (metakarakter `&`, `\|` dieksekusi `cmd.exe`), sedangkan blok `#[cfg(target_os = "windows")]` membuat macOS tidak membuka viewer sama sekali. | Gunakan `Command::new("explorer").arg(&out_str)` di Windows (tanpa interpreter shell `cmd.exe`) dan tambah `#[cfg(target_os = "macos")] Command::new("open").arg(&out_str)`. |
| **3** | **Seret turun 1 posisi di `Nutrient selection` tidak bergerak** | [modals.js#L911-L915](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js#L911-L915) | Menyeret item `0` (`Energy`) ke tetangganya `1` (`Water`) menghitung `insertAt = dragSrc.pos < pos ? pos - 1 : pos` (`1 - 1 = 0`), sehingga elemen kembali ke indeks `0`. | Bandingkan `e.clientY` dengan titik tengah baris target (`rect.top + rect.height / 2`) untuk menentukan sisip *sebelum* atau *sesudah* item target sebelum memindahkan indeks. |
| **4** | **Klik file `.rcd` lain di `Recommendations` bocor ke state global saat `Cancel`** | [modals.js#L1381-L1434](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js#L1381-L1434) | `d.onclick` langsung menimpa `state.recFile` dan `state.recGroupIndex = 0` sebelum user klik `OK` serta tidak memperbarui judul modal. Jika menekan `Cancel`, kalkulasi utama terlanjur berpindah `.rcd` namun dropdown group bar masih lama. | Simpan pilihan sementara di variabel lokal `editRecFile`, perbarui judul modal saat berpindah `.rcd`, dan tulis ke `state.recFile` hanya ketika tombol `OK` sukses disimpan. |
| **5** | **Tombol `Sort` di `Food selection` memotong database di baris 200 sebelum mengurutkan** | [modals.js#L234-L254](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js#L234-L254), [core.rs#L1041-L1054](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/src-tauri/src/core.rs#L1041-L1054) | Frontend memanggil `limit: 200` data tak terurut dari Rust lalu memanggil `.sort()` di JS, sehingga 80% baris akhir `bls.dat` (minyak `Q*`, daging `U*`, resep `_*`) terpotong sebelum pengurutan energi/nama. | Pindahkan parameter opsional `sortMode` (`"none" \| "name" \| "energy"`) ke `search_foods_advanced` di `core.rs` agar pengurutan dilakukan **sebelum** `hits.truncate(cap)`. |
| **6** | **Error penulisan RTF gagal diam-diam setelah modal `TSearch` tertutup** | [modals.js#L91-L97](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js#L91-L97), [modals.js#L580-L604](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js#L580-L604) | `TSearch` menjalankan `closeModal()` sebelum `await openGeneratedRtf(...)` dan seluruh pemanggil RTF (`Ctrl+P`, `Ctrl+D`, `FoodGroups`, `TSearch`) tidak memiliki `try/catch`. Folder `read-only` menyebabkan reject senyap tanpa pesan error. | Bungkus `openGeneratedRtf` dengan `try/catch` yang menampilkan `openMessageModal` dan mengembalikan status `boolean`; tutup modal `TSearch` hanya jika penulisan RTF sukses. |
| **7** | **User lama dengan `showCodeCol = true` terjebak tanpa tombol mematikan di UI** | [state.js#L52](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/state.js#L52), [state.js#L96](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/state.js#L96), [modals.js#L714-L816](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js#L714-L816) | Setelah checkbox non-native `"Show BLS food code column"` dihapus dari `Options`, `loadPrefs()` masih memuat `showCodeCol = true` dari `localStorage` tanpa kontrol UI tersisa untuk menonaktifkannya. | Hentikan pemuatan/penyimpanan `showCodeCol` di `state.js` (`showCodeCol = false` default agar identik native), sehingga tidak ada state yatim yang terkunci `true`. |
| **8** | **Menu/Toolbar `Delete contents` berbeda perilaku dengan tombol `Del` pada sel `Amount`** | [header.js#L87](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/header.js#L87), [header.js#L198](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/header.js#L198), [grid.js#L447-L448](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/grid.js#L447-L448) | Tombol keyboard `Del` dan klik kanan mengirim `amountColIdx` (mengosongkan gram ke `0` saat hanya sel `Amount` dipilih), sementara menu `Edit -> Delete contents` & tombol `#tb-del` memanggil `deleteSelectedContents()` tanpa argumen (`-1`) dan menghapus **seluruh baris pangan**. | Samakan jalur kode dengan menyalurkan `deleteContents` lewat callback `grid.js` atau menghitung indeks kolom `"amount"` secara seragam. |
| **9** | **Input `0` pada `Selection of portions -> other amount` kembali ke gram porsi sebelumnya** | [modals.js#L392](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js#L392), [modals.js#L399](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js#L399) | Ekspresi `parseFloat(otherInp.value) \|\| opts[sel].grams` menganggap angka `0` sebagai *falsy* JS sehingga menolaknya diam-diam, padahal `applyGrams` (`L370`) memperbolehkan nilai `0`. | Ganti dengan `const v = parseFloat(otherInp.value); applyGrams(Number.isNaN(v) ? opts[sel].grams : v);`. |

---

### B. Should Fix (#10–#16 — Pengujian Kritis, Skala Chart, Konsistensi UI, & Lean Cleanup)

| No | Judul Temuan | Lokasi Kode | Ringkasan Masalah & Solusi |
|---|---|---|---|
| **10** | **Writer biner `save_rcd` & filter `TSearch` belum teruji** | [core.rs#L906-L1056](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/src-tauri/src/core.rs#L906-L1056), [core.rs#L1313-L1328](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/src-tauri/src/core.rs#L1313-L1328) | Belum ada unit test untuk `save_rcd` (penulisan biner ke file `.rcd`), operator `>`, `<`, `=`, `density` & `use_normal_portion` pada `search_foods_advanced`, mode `use_12_30_58`, serta `compute_food_group_distribution`. Tambahkan test roundtrip & kalkulasi ke `core.rs`. |
| **11** | **`Diagram (Ctrl+G)` vertikal hilang garis sumbu >200% & angka bertumpuk** | [modals.js#L1259-L1290](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js#L1259-L1290) | `yTicks` hardcoded `[0, 50, 100, 150, 200]` membiarkan area >200% kosong tanpa skala saat Natrium/Vit.A tinggi, dan label nilai di atas 24 batang saling bertumpuk. Hitung 4–5 tick dinamis sampai `maxPct` dan sembunyikan teks nilai atas batang jika `barW < 18`. |
| **12** | **Tombol `Print` pada `Weight diagram` & `Sorting` ikut mencetak kontrol UI** | [modals.js#L645-L649](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js#L645-L649), [modals.js#L1033-L1037](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js#L1033-L1037), [styles.css#L714-L720](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/styles.css#L714-L720) | `@media print` hanya menyembunyikan `.modal-header` & `.modal-footer`; dua dialog ini menaruh kontrol/tombol di dalam `.modal-body`. Tambahkan class `no-print` pada baris kontrol di bawah grafik. |
| **13** | **`TSearch` `Calculating values for normal portion` tidak mengubah kolom `max` & `Ø`** | [modals.js#L68-L73](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js#L68-L73), [modals.js#L539-L540](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js#L539-L540) | `renderCriteria` memanggil `formatStatVal` dengan `avgPortionFactor = 1.0`, padahal Rust membandingkan nilai berdasarkan `default_portion_g`. Hitung statistik `(max, mean)` porsi normal di `compute_nutrient_stats` ([core.rs#L1114](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/src-tauri/src/core.rs#L1114)). |
| **14** | **Tombol `Reset` di `Energy requirement` tidak mereset dropdown aktivitas** | [modals.js#L1191-L1201](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js#L1191-L1201) | Mereset menit dan profil, tetapi melupakan `ep.activityChoices` & elemen `<select class="en-act-sel">`. Kembalikan ke `[2, 11, 22, 32, 43, 53, 60]` dan sinkronkan DOM sebelum `en-recalc`. |
| **15** | **`Nutrient selection` mengabaikan satuan `kcal` & selalu menandai `"Standard"`** | [modals.js#L843](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js#L843), [modals.js#L874](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js#L874), [modals.js#L891](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js#L891) | Indeks `0` selalu tampil `Energy (kJ)` saat `state.kcal === true`, dan radio `Standard` selalu tercetak tercentang saat dibuka meski preset lain sedang aktif. Gunakan `unitEnergyLabel()` untuk indeks `0` dan cocokkan radio aktif dengan `state.displayIndices`. |
| **16** | **Lean: 5 command M0 mati, opsi spekulatif `hideFrequency`, `palNames` tak terpakai, & duplikasi grup** | [main.rs#L168-L312](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/src-tauri/src/main.rs#L168-L312), [modals.js#L311](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js#L311), [modals.js#L454](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js#L454), [modals.js#L992](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js#L992), [grid.js#L540](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/grid.js#L540) | Hapus `search_foods`, `import_epl`, `save_epl`, `compute_plan`, `save_rtf_file` (tak punya pemanggil UI), hapus `hideFrequency` dan `L992` `palNames`, serta ekstrak 1 konstanta `FOOD_GROUPS` di `state.js` menggantikan `SEARCH_GROUPS` & `topGroups`. |

---

### C. Nice to Have (#17–#18 — Optimasi DOM & Polish Minor)

| No | Judul Temuan | Lokasi Kode | Ringkasan Masalah & Solusi |
|---|---|---|---|
| **17** | **Drag selection memindai ~2.800 `<td>` per event `mousemove`** | [grid.js#L269-L280](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/grid.js#L269-L280), [grid.js#L484-L496](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/grid.js#L484-L496) | `syncSelectionClasses` mengiterasi seluruh tabel pada setiap pergerakan kursor saat drag. Bersihkan hanya elemen `.cell-selected, .cell-active, .hdr-active` yang aktif lalu tandai rentang `[r0..r1, c0..c1]`. |
| **18** | **Guard plan kosong pada `Food group distribution` & perataan tombol `Reset` di `TEnergy`** | [modals.js#L1190-L1204](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js#L1190-L1204), [modals.js#L1514-L1524](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js#L1514-L1524) | Beri dialog informasi jika `Food group distribution` dipanggil saat tabel kosong dan ekspor seluruh `state.displayIndices` (bukan cuma `.slice(0, 8)`); sesuaikan `TEnergy` footer agar `Reset` rata kiri di bawah/terpisah dari `Help | Close`. |

---

## 2. Tahapan Pengerjaan Terstruktur

Urutan pengerjaan dibagi menjadi **4 Tahap berurutan** dengan *verification gate* di setiap akhir tahap. **Tahap 1 wajib diselesaikan penuh terlebih dahulu** sebelum melangkah ke Tahap 2 sesuai prioritas Verdict (**Fix items #1–#9 first**).

### Tahap 1 — Prioritas Utama (`Must Fix` #1–#9)

1. **Batch 1A — Backend Aman & Akurasi Sort (`main.rs` & `core.rs`):**
   - **[#2]** Perbarui `write_and_open_rtf` di `src-tauri/src/main.rs`: ganti eksekusi `cmd /C start` menjadi `Command::new("explorer").arg(&out_str)` di Windows dan tambah `#[cfg(target_os = "macos")] Command::new("open").arg(&out_str)`.
   - **[#5]** Tambah parameter `sort_mode: Option<String>` pada `search_foods_advanced` (`core.rs`) dan `search_foods_advanced_cmd` (`main.rs`); urutkan berdasarkan `"name"` / `"energy"` sebelum `hits.truncate(cap)`.

2. **Batch 1B — State & Grid (`state.js`, `header.js`, `grid.js`):**
   - **[#7]** Hapus pembacaan/penyimpanan `showCodeCol` di `loadPrefs`/`savePrefs` (`ui/state.js`) sehingga `state.showCodeCol` selalu default `false`.
   - **[#8]** Satukan aksi `Delete contents` pada `header.js` (`#tb-del` & `Edit -> Delete contents`) dengan `grid.js` (`Del` & klik kanan) agar selalu mengecek indeks kolom `"amount"` saat hanya sel `Amount` terseleksi.

3. **Batch 1C — Modal UX & Penanganan Error (`modals.js`):**
   - **[#1]** Perbaiki selector `openPrintoutModal(true)` agar membaca `#analysis-mode-title`, `#macro-summary`, dan `.analysis-item span`.
   - **[#6]** Tambahkan `try/catch` + `openMessageModal` di `openGeneratedRtf` (`return true/false`), dan ubah `TSearch` (`OK`) agar menutup modal hanya jika ekspor berhasil.
   - **[#3]** Perbaiki handler `div.ondrop` di `#cn-sel` (`openChooseNutrientsModal`) memakai pengecekan posisi vertikal (`e.clientY` vs midpoint baris target) sehingga drag turun 1 slot bekerja akurat.
   - **[#4]** Isolasi `editRecFile` lokal di `openRecommendationsModal`, update judul modal saat ganti `.rcd`, dan tulis ke `state.recFile` hanya setelah `OK` berhasil.
   - **[#9]** Perbaiki `#po-other` di `openPortionsModal` dengan `Number.isNaN(v)` agar nilai `0` tidak tertolak.

4. **Gate Verifikasi Tahap 1:**
   - Jalankan `node --check ui/*.js`.
   - Tambahkan skenario uji ke harness Playwright untuk semua kasus #1–#9 (sidebar RTF >0 baris, drag item 0 ke 1 mengubah urutan, `.rcd` Cancel tidak mengubah `state.recFile`, `Sort` mengurutkan >200 item, `other amount = 0` menghasilkan `0.0 g`, `#tb-del` pada sel `Amount` menyisakan nama makanan).
   - Jalankan `cargo test`, `cargo build`, dan `cargo build --release`.

---

### Tahap 2 — Stabilitas, Pengujian Kritis & Lean Cleanup (`Should Fix` #10–#16)

1. **Batch 2A — Unit Test Kritis & Statistik Porsi Normal (`core.rs`, `main.rs`):**
   - **[#10]** Tambah test `rcd_save_roundtrip_and_criteria_search` di `src-tauri/src/core.rs` untuk memverifikasi `save_rcd`, `search_foods_advanced` (`>`, `<`, `=`, `density`, `use_normal_portion`), `use_12_30_58`, dan `compute_food_group_distribution`.
   - **[#13]** Tambah statistik `(max_portion, mean_portion)` per nutrien di `compute_nutrient_stats` / `LoadedDatasetInfo` dan kirim ke `formatStatVal` saat `"Calculating values for normal portion"` dicentang.

2. **Batch 2B — Perbaikan Grafik, Print CSS, & Sinkronisasi UI (`modals.js`, `styles.css`):**
   - **[#11]** Hitung Y-ticks dinamis sampai `maxPct` di `openChartModal` dan rapikan tampilan label angka pada batang sempit (`barW < 18`).
   - **[#12]** Tambahkan class `no-print` ke blok kontrol di bawah plot pada `openSortModal` dan `openWeightDiagramModal`.
   - **[#14]** Lengkapi `Reset` di `openEnergyModal` agar juga mereset `ep.activityChoices` dan dropdown `.en-act-sel`.
   - **[#15]** Tampilkan `unitEnergyLabel()` untuk Energi pada `openChooseNutrientsModal` serta set radio `View files` awal sesuai preset aktif.

3. **Batch 2C — Pemangkasan Kode Mati & Duplikasi (`main.rs`, `state.js`, `grid.js`, `modals.js`):**
   - **[#16]** Hapus 5 command tak terpakai (`search_foods`, `import_epl`, `save_epl`, `compute_plan`, `save_rtf_file`) dari `main.rs`, hapus `hideFrequency` dan `palNames` tak terpakai di `modals.js`, dan satukan 24 food group menjadi `FOOD_GROUPS` di `state.js`.

4. **Gate Verifikasi Tahap 2:**
   - Jalankan `node --check ui/*.js`, Playwright regression + screenshot chart >200%, `cargo test`, `cargo build` (`debug` & `release`).

---

### Tahap 3 — Optimasi & Polish Akhir (`Nice to Have` #17–#18)

1. **[#17]** Optimasi `syncSelectionClasses` di `ui/grid.js` agar hanya meng-update sel terseleksi lama dan sel dalam rentang `[r0..r1, c0..c1]`.
2. **[#18]** Tambah guard kosong pada `openFoodGroupsModal` & sertakan seluruh `state.displayIndices` di tabel RTF-nya, serta rapikan perataan footer `Reset` di `TEnergy`.

---

### Tahap 4 — Verifikasi Final & Pengujian Desktop Langsung

1. Jalankan rangkaian cek penuh setelah edit terakhir: `node --check ui/*.js`, Playwright seluruh modal, `cargo test`, `cargo build`, dan `cargo build --release`.
2. Uji manual langsung pada binary desktop terbaru ([target\debug\nutrisurvey-m1.exe](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/src-tauri/target/debug/nutrisurvey-m1.exe) dan [target\release\nutrisurvey-m1.exe](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/src-tauri/target/release/nutrisurvey-m1.exe)):
   - Drag-and-drop antar kolom dan geser 1 baris ke bawah di `Nutrient selection` dalam Tauri WebView2.
   - Pembukaan `.rtf` nyata di aplikasi viewer Windows untuk `Display options -> Print`, `Ctrl+P`, `Ctrl+D`, `Food group distribution`, dan `TSearch -> OK`.
   - Uji `Recommendations -> pindah .rcd -> Cancel` memastikan state `.rcd` utama tidak berubah.
