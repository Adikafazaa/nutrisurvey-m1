# NUTRISURVEY-M1 — IMPROVEMENT EFFICIENCY & ENHANCEMENT BLUEPRINT (V2)

Dokumen ini merupakan pembaruan terstruktur dari rencana peningkatan efisiensi, performa, estetika UI, dan fitur produktivitas **NutriSurvey-M1** (Windows & macOS Apple Silicon M1 / `aarch64-apple-darwin`) dengan tetap menjaga paritas numerik `0 [FAIL]` pada mesin kalkulasi.

## 🏷️ Legenda Status Zona & Aturan Dasar

* 🟢 **`[AMAN — NON-FROZEN]`**: Dapat dikerjakan langsung di luar 6 zona terlarang tanpa risiko mengganggu fitur yang dibekukan.

* 🟠 **`[PARSIAL FROZEN]`**: Sebagian besar perubahan berada di area aman, namun memerlukan isolasi selector CSS atau batas modul yang tegas agar tidak merembet ke zona beku.

* 🔴 **`[SENTUH ZONA FROZEN — IZIN BEDAH TERBATAS]`**: Membutuhkan modifikasi terarah (*surgical edit*) di dalam salah satu zona beku (**Print**, **Report**, **`ui/grid.js`**, **`ui/index.html`**, atau **`3.9 [NC]`**). Perubahan wajib seminimal mungkin agar perilaku inti yang sudah stabil tidak bergeser.

## ⚡ GELOMBANG 1 — PERFORMA, PENGHAPUSAN LAG, & RESPONSIVITAS

Fokus utama: menghilangkan hambatan *rendering* pada data besar (> 1.000 item) dan memangkas jeda interaksi sebelum lapisan visual dipoles lebih jauh.

### 1.1 Optimasi Lag Rendering > 1.000 Data (`openFoodSelectModal`, `1.4.2`, `1.4.3`, `1.4.4`)

* **Status Zona:** 🟢 `[AMAN — NON-FROZEN]`

* **Akar Masalah:** Bottleneck berada di DOM rendering WebView2/WKWebView dan payload IPC JSON penuh (`1.065 × 224` float), bukan di kecepatan Rust.

* **Rencana Solusi:**

  1. **Virtualisasi 2 Arah:** Terapkan *virtual scroll* vertikal pada `openFoodSelectModal`, serta lengkapi *virtual scroll* vertikal + horizontal pada tabel lebar 135+ kolom (`1.4.2` *Modify Food DB* dan `1.4.3` *Include Foods*).

  2. **Kunci Tata Letak (0% Pergeseran Visual):** Gunakan `table-layout: fixed` dengan lebar kolom eksplisit dan tinggi baris seragam agar urutan baris, *scrollbar*, kolom *sticky*, dan sorotan tetap identik saat digulir.

  3. **Eliminasi Rebuild DOM:** Ganti mekanisme `tr.onclick` yang sebelumnya membangun ulang seluruh `tb.innerHTML` menjadi *toggle* kelas `.selected` langsung pada elemen baris terkait.

  4. **Scroll Throttling:** Bungkus *handler* event `scroll` dengan `requestAnimationFrame` agar *frame rate* tetap halus di WebView2 (Windows) maupun WKWebView (macOS).

  5. **Command IPC Ringkas (Rust):** Buat *command* IPC khusus di `src-tauri/src/main.rs` yang hanya mengirim kolom yang benar-benar dibutuhkan tiap modal (misalnya `1.4.4` *Edit Portion Sizes* tidak perlu menerima 224 nilai *float* nutrien saat modal dibuka).

### 1.2 Responsivitas Real-Time Tombol Display Options (`TA`, `A%`, `FA`, `MA`, `NC`)

* **Status Zona:** 🟠 `[PARSIAL FROZEN — 3.9 NC]`

* **Keluhan:** Terasa ada *delay* output angka di *sidebar* kanan setelah menekan tombol `TA`, `A%`, `FA`, `MA`, atau `NC`.

* **Rencana Solusi:**

  1. **Caching Berbasis Revisi:** Tambahkan `state.revision` di memori setiap kali isi *worksheet*, jumlah `Days`, atau profil `.rcd` berubah. Jika user berpindah mode tanpa perubahan data, baca langsung dari *cache* RAM tanpa memicu ulang panggilan IPC analisis penuh ke Rust.

  2. **Optimasi Render Panel:** Gunakan `DocumentFragment` atau pembaruan teks selektif saat menyegarkan daftar di *sidebar* kanan.

  3. **Batas Zona Beku:** Jalur `TA`, `A%`, `FA`, dan `MA` aman dioptimasi pada `ui/header.js`. Pemangkasan jeda render tabel **`NC` (`3.9`)** memerlukan izin bedah terbatas agar tidak mengubah struktur kolom maupun perilaku cetak `NC`.

## 🎨 GELOMBANG 2 — ESTETIKA UI, PRESISI TATA LETAK, & KENYAMANAN MATA

Fokus utama: mempercantik tampilan antarmuka M1 agar nyaman dibaca mata.

> **⚠️ DISCLAIMER MUTLAK (FONT & EKSPOR WORD / EXCEL):**
> Seluruh perubahan dan perapian *font*, ukuran *font*, jarak, warna, maupun *padding* pada Gelombang 2 **HANYA berlaku untuk antarmuka UI aplikasi NutriSurvey-M1** dan **TIDAK BOLEH mengubah *font* maupun format pada output Word / Excel (*directly open Word / Excel* & file ekspor `.rtf`/`.txt`), *Print*, *Report*, serta huruf/angka di dalam *worksheet* utama (`#grid-body`)**.

### 2.1 Kedalaman Tombol (*Micro-Shadow*) & Presisi Perataan Teks Tombol

* **Status Zona:** 🟠 `[PARSIAL FROZEN — 3.4 & 3.9]`

* **Rencana Solusi:**

  1. **Micro-Shadow:** Tambahkan *box-shadow* tipis dan tidak lebar (mis. `0 1px 2px rgba(0, 0, 0, 0.12)`) ditambah efek `:active` ringan agar tombol lebih terasa *tactile*.

  2. **Presisi Rata Tengah Teks Tombol (Wajib):** Pastikan letak setiap huruf/label di dalam seluruh tombol benar-benar presisi rata tengah baik secara horizontal maupun vertikal (`display: inline-flex; align-items: center; justify-content: center; text-align: center; line-height: 1;`), sehingga tidak ada pergeseran *baseline* teks antar-engine WebView2 (Windows) dan WKWebView (macOS).

* **Batas Zona Beku:** Terapkan pada tombol umum non-beku; bila ingin seragam juga pada `#btn-print-box` (`3.4`) dan `[data-mode="NC"]` (`3.9`), batasi modifikasi CSS hanya pada properti `box-shadow` dan perataan teks tanpa mengubah ukuran maupun *padding* luar.

### 2.2 Latar Belakang Lebih Gelap untuk Grup Tombol (contoh: *Retention Schemes*)

* **Status Zona:** 🟢 `[AMAN — NON-FROZEN]`

* **Rencana Solusi:** Berikan warna latar (*surface*) sedikit lebih gelap dengan *border* halus `1px` pada wadah grup tombol agar batas antar-kelompok kontrol jelas terlihat dan mencegah salah tekan tombol.

### 2.3 Sekat / Pembatas Visual pada *Icon Toolbar* (Baris Ikon Aksi Cepat)

* **Status Zona:** 🟢 `[AMAN — NON-FROZEN]`

* **Target Area:** Baris ikon aksi cepat di bawah *menubar* (`07-icon-toolbar/` / `#toolbar` yang berisi ikon *New File*, *Open Folder*, *Save*, *Cut*, *Copy*, *Paste*, dst.).

* **Rencana Solusi:** Sisipkan sekat vertikal tipis (`1px`, tinggi ~`16–18px`, warna netral lembut) antar-kelompok fungsi logis—**File** (*New, Open, Save*) | **Clipboard/Edit** (*Cut, Copy, Paste, Undo, Redo*) | **Worksheet/Baris** | **Analisis/Database** | **Utilitas**—untuk mempermudah pemindaian visual dan mencegah salah klik.

### 2.4 Jarak Antar-Tombol *Display Options* (~1px)

* **Status Zona:** 🔴 `[SENTUH ZONA FROZEN — 3.4 & 3.9]`

* **Rencana Solusi:** Tambahkan jarak sekitar `1px`–`2px` antar-tombol pada `.display-options-row` agar `TA`, `A%`, `FA`, `MA`, dan `NC` tidak saling menempel.

* **Batas Zona Beku:** Menyentuh tata letak sekitar `3.4` (`#btn-print-box`) dan `3.9` (`NC`); batasi edit ketat pada properti jarak *flex container* tanpa menyentuh logika *handler*.

### 2.5 Penyegaran Tipografi, Konsistensi Ukuran Font, Font Sidebar Kanan, Warna, & Presisi *Padding* UI M1

* **Status Zona:** 🟠 `[PARSIAL FROZEN — Worksheet, Print, & Report]`

* **Rencana Solusi:**

  1. **Tipografi Modern UI Chrome:** Perbarui *font* khusus antarmuka M1 (*menubar*, *icon toolbar*, *subheader*, label modal) ke *native system UI stack* (`-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`) agar jauh lebih nyaman dibaca di Windows maupun macOS.

  2. **Font Sidebar Kanan (Output Angka Zat Gizi):** Kembalikan *font* pada *sidebar* kanan ke **font awal M1 sebelum diubah menjadi font yang identik dengan aplikasi native** (cek riwayat Git sebelum perubahan *parity* font *native* agar tampilannya kembali bersih, modern, dan tetap menjaga perataan kolom angka).

  3. **Ukuran Font Presisi & Konsisten (Wajib):** Terapkan skala ukuran *font* baku berbasis CSS variables (mis. `--font-xs`, `--font-sm`, `--font-base`, `--font-title`) agar ukuran huruf pada seluruh tombol, label, *menubar*, *icon toolbar*, *subheader*, dan modal seragam serta proporsional di seluruh tampilan.

  4. **Presisi Tata Letak & Padding:** Rapikan presisi *padding*, *line-height*, dan perataan teks (`align-items: center`) pada *icon toolbar* dan bar lainnya agar tidak ada teks yang tampak terlalu tinggi, terlalu rendah, atau terpotong.

  5. **DISCLAIMER MUTLAK (ANTI-REGRESI WORD / EXCEL / PRINT):** Perapian *font* ini **100% terisolasi di UI layar M1**. Output **Word / Excel** (baik fitur *directly open Word / Excel* maupun ekspor `.rtf`/`.txt`), **Print (`@media print`)**, **Report RTF**, dan seluruh huruf/angka di dalam **worksheet utama (`#grid-body`)** **tidak diubah *font*, ukuran *font*, jarak, maupun struktur formatnya sama sekali**.

### 2.6 Peningkatan Keterbacaan Tabel `1.4.4` (*Edit Portion Sizes*)

* **Status Zona:** 🟢 `[AMAN — NON-FROZEN]`

* **Rencana Solusi:** Tambahkan *zebra striping* tipis antar-baris ganjil/genap, garis pemisah kolom vertikal yang lembut, *hover highlight* halus, dan bayangan tepi tipis pada kolom *sticky* kiri agar tabel mudah dibedakan oleh mata.

### 2.7 Fitur *Scale Down & Scale Up* (UI Zoom)

* **Status Zona:** 🟠 `[PARSIAL FROZEN — Isolasi Print & Virtual Scroll]`

* **Rencana Solusi:**

  1. Gunakan API *zoom* bawaan WebView Tauri (`webview.set_zoom(factor)`) alih-alih CSS `transform: scale()` agar perhitungan piksel *virtual scroll* tidak rusak.

  2. Sediakan kontrol `- / 100% / +` di *icon toolbar* atau *status bar* beserta *shortcut* `Ctrl/Cmd +`, `Ctrl/Cmd -`, dan `Ctrl/Cmd 0` (rentang `80%–150%`, kelipatan `10%`), lalu simpan preferensi ke konfigurasi lokal.

  3. Pastikan proses cetak (*Print*) tetap berjalan pada skala standar agar ukuran halaman cetakan tidak ikut membesar/mengecil.

## ⌨️ GELOMBANG 3 — FITUR PRODUKTIVITAS, ERGONOMI, & PENGAMAN DATA

Fokus utama: menambahkan fitur kenyamanan harian dan pengaman data. Sebagian besar item di gelombang ini menyentuh zona beku sehingga wajib dieksekusi dengan izin bedah terbatas satu per satu. *(Catatan: Fitur Print kini 100% steril di Gelombang 3 setelah item Inisialisasi Nama & NRM dikeluarkan.)*

### 3.1 Tombol `Delete` Standar (Pendamping `Ctrl + Del`)

* **Status Zona:** 🔴 `[SENTUH ZONA FROZEN — ui/grid.js]`

* **Rencana Solusi:** Aktifkan tombol `Delete` biasa (dan `Backspace` bila relevan di keyboard MacBook) untuk menghapus baris/isi sel aktif saat grid **tidak sedang dalam mode ketik** (`!isEditingCell()`). Saat `cell-editor` aktif, `Delete` tetap menghapus karakter teks seperti biasa. Pertahankan `Ctrl + Del` tetap berfungsi.

* **Batas Zona Beku:** Hanya menyentuh cabang *keydown* di `ui/grid.js`.

### 3.2 Tombol Visual *Undo & Redo* di *Icon Toolbar*

* **Status Zona:** 🟢 `[AMAN — NON-FROZEN]`

* **Rencana Solusi:** Tambahkan ikon **Undo** dan **Redo** langsung di barisan `#toolbar` (kelompok *Clipboard/Edit*) lengkap dengan *tooltip* *shortcut* (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Y` / `Cmd+Shift+Z`) dan sinkronisasi status `disabled`/`enabled` berdasarkan *stack* di `state.js`.

### 3.3 *Auto-Select* Berbasis Huruf Keyboard (`1.4.4` & *Insert*)

* **Status Zona:** 🟢 `[AMAN — NON-FROZEN]`

* **Rencana Solusi:** Saat daftar/tabel memiliki fokus dan pengguna menekan suatu huruf (misalnya `S`), sistem mencari item pertama berawalan `S` di *array* memori, menyorotnya, lalu menggulir otomatis (`scrollTop = index * ROW_HEIGHT`) ke posisi item tersebut. Tambahkan *buffer* ketik cepat (~`500ms`) agar mengetik `SA` melompat ke `"Sa..."`, sedangkan menekan `S` berulang setelah jeda melompat siklis ke item `S` berikutnya.

### 3.4 Sidebar Kiri *Unsaved File History*

* **Status Zona:** 🔴 `[SENTUH ZONA FROZEN — ui/index.html]`

* **Rencana Solusi:**

  1. Simpan *snapshot* otomatis file yang berstatus `dirty` secara berkala (*debounced* tiap 30–60 detik dan saat penutupan paksa) ke folder `autosave/` di `app_data_dir` OS (aman untuk *bundle* `.app` *read-only* di macOS M1).

  2. Tambahkan *sidebar* baru di sisi kiri yang bersifat *collapsible* (bisa dibuka-tutup via tombol *toggle* agar tidak menyempitkan layar MacBook Air 13 inci), berisi daftar riwayat *unsaved* beserta tombol **Pulihkan (*Restore*)** dan **Hapus**.

  3. **Batas Zona Beku:** Hanya memodifikasi wadah *layout* luar di `ui/index.html` tanpa mengubah struktur DOM internal `#grid-scroll`.

### 3.5 Fitur *Auto SUM* Zat Gizi di *Icon Toolbar*

* **Status Zona:** 🔴 `[SENTUH ZONA FROZEN — ui/grid.js & Integrasi Kalkulasi]`

* **Mekanisme & Aturan:**

  1. Klik tombol **SUM** di *icon toolbar* → tampilkan *popover*/modal *checkbox* untuk memilih zat gizi yang ingin dijumlahkan.

  2. Pindai struktur blok makanan: kenali baris *heading* (mis. Baris 1: `DAY 1 : breakfast`), lewati baris kosong pembatas (Baris 2), kumpulkan seluruh baris makanan berurutan (Baris 3–8), lalu targetkan baris kosong tepat di bawah blok (Baris 9) untuk menuliskan hasil *SUM*.

  3. **Safety Guard Ketat:** Jika pada baris target (Baris 9) sudah terdapat data apa pun—meskipun hanya terisi di satu kolom seperti *energy*—maka **fungsi SUM otomatis dibatalkan** disertai notifikasi singkat.

  4. **Anti Double-Counting (Wajib):** Baris hasil *Auto SUM* wajib diberi penanda tipe khusus (`rowType: "autosum"`) agar **diabaikan sepenuhnya** oleh mesin analisis `TA`, `A%`, `FA`, `MA`, `Report`, dan ekspor `TManalys`, serta tidak merusak format `.epl` saat disimpan.

## ⏸️ FITUR DITUNDA (OUT OF SCOPE SAAT INI)

* **Chatbot AI Integration di Sidebar Kanan:** Sengaja ditunda terlebih dahulu agar fokus penuh pada performa, estetika, dan fitur produktivitas inti. Akan masuk ke fase pengembangan terpisah setelah seluruh gelombang di atas stabil dan lulus QC.

## 🔒 FASE UJI COBA \[DONE\] — REGRESSION GATE WAJIB

* **Status:** `[FROZEN — DO NOT MODIFY CALCULATION LOGIC]`

* **Capaian Baseline:** `0 [FAIL]` pada seluruh 49/49 kasus non-beku (Area A, B, C — 280.457 field `EXACT MATCH` + 20 `expected_native_bug_exclusion` pada `Tanth_cf`) serta `828/828` (`0 fail`) pada `1.3.2 Report RTF`.

* **Aturan Wajib:** Setelah setiap gelombang selesai diimplementasikan, jalankan ulang *harness* `parity_summary.json` untuk memastikan tidak ada satu pun regresi angka (toleransi `0.0`), sebelum akhirnya masuk ke gerbang akhir **Software QC (Trivy + Semgrep + Clippy) & Cross-Platform Build (Windows + macOS M1)**.

## 🗺️ Ringkasan Peta Eksekusi

| Gelombang | Item Peningkatan | Status Zona | Area File Utama | 
| ----- | ----- | ----- | ----- | 
| **1 — Performa** | Virtualisasi > 1.000 data (`FoodSelect`, `1.4.2`, `1.4.3`, `1.4.4`) + IPC ringkas | 🟢 Aman | `modals.js`, `modals_extra.js`, `main.rs` | 
| **1 — Performa** | *Caching* & respon cepat *Display Options* (`TA/A%/FA/MA/NC`) | 🟠 Parsial Frozen (`3.9`) | `header.js`, `state.js`, (`NC`) | 
| **2 — Visual** | *Shadow* tombol tipis, teks tombol rata tengah presisi, & latar grup gelap | 🟠 Parsial Frozen (`3.4/3.9`) | `styles.css` | 
| **2 — Visual** | Sekat vertikal *icon toolbar* & peningkatan keterbacaan tabel `1.4.4` | 🟢 Aman | `header.js`, `styles.css`, `modals_extra.js` | 
| **2 — Visual** | Jarak `~1px` tombol *Display Options* | 🔴 Sentuh Frozen (`3.4/3.9`) | `styles.css` | 
| **2 — Visual** | *Font* UI modern, font sidebar kanan (pra-native), ukuran font konsisten, & *padding* bar UI *(Word/Excel/Print tidak diubah)* | 🟠 Parsial Frozen | `styles.css` | 
| **2 — Visual** | *Scale Down / Up* via WebView `set_zoom` | 🟠 Parsial Frozen (Print) | `main.rs`, `header.js`, `app.js` | 
| **3 — Fitur** | Tombol `Delete` biasa + *Undo/Redo* di *icon toolbar* | 🔴 Sentuh Frozen (`grid.js`) | `grid.js`, `header.js`, `state.js` | 
| **3 — Fitur** | *Auto-select* huruf keyboard (`1.4.4` / *Insert*) | 🟢 Aman | `modals_extra.js`, `modals.js` | 
| **3 — Fitur** | Sidebar kiri *Unsaved File History* (*collapsible*) | 🔴 Sentuh Frozen (`index.html`) | `index.html`, `app.js`, `main.rs`, `styles.css` | 
| **3 — Fitur** | *Auto SUM* zat gizi + *safety guard* + anti *double-counting* | 🔴 Sentuh Frozen (`grid.js`) | `grid.js`, `header.js`, `core.rs`, `modals.js` | 