# 05. Analisis & Perancangan Debug: Tata Letak UX Modal & Sub-Modal Dialog NutriSurvey M1 vs Native

Dokumen ini menganalisis dua penyebab utama ketidaksesuaian UX modal dialog yang terlihat pada pengujian desktop **NutriSurvey M1** terhadap **NutriSurvey 2007 Native**, sekaligus merancang perbaikan tata letak UX untuk setiap modal/sub-modal **tanpa mengubah gaya visual/UI M1** (tetap mempertahankan palet dark/light `styles.css`, tipografi, border radius, dan aksen M1).

> **Referensi Terverifikasi:**
> - Screenshot Native (`Nutrient selection`) & Screenshot M1 (`Choose nutrients`) dari pengguna.
> - Koordinat DFM native ([dfm_coords_sample.txt](file:///D:/KULIAH-2/SAYANGG/NUTRISURVEY-RE/notes/dfm_coords_sample.txt), [dfm_coords_rest.txt](file:///D:/KULIAH-2/SAYANGG/NUTRISURVEY-RE/notes/dfm_coords_rest.txt)) & [04-analisis-ui-ux-native-lengkap.md](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/docs/04-analisis-ui-ux-native-lengkap.md).
> - Kode M1 aktif saat ini: [modals.js](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/modals.js), [styles.css](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/styles.css), [state.js](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/state.js).

---

## 1. Root Cause #1 — Binary Desync (`target\debug` vs `target\release`)

Pada pemeriksaan proses Windows saat pengujian pengguna:

| Lokasi Binary | Waktu Build | Isi UI Modal | Status |
|---|---|---|---|
| `src-tauri\target\debug\nutrisurvey-m1.exe` | `11/24/2026 2:42:28 AM` | **Kode lama** (`Choose nutrients`, preset di atas, `Selected` kiri / `Available` kanan) | **Sedang dijalankan pengguna** (`PID aktif`) |
| `src-tauri\target\release\nutrisurvey-m1.exe` | `11/24/2026 5:33:32 AM` | Revisi awal dari Dokumen 04 (`Nutrient selection`, 3 kolom) | Belum dijalankan di sesi desktop pengguna |

**Kesimpulan Debug Build:** Karena build sebelumnya hanya menjalankan `cargo build --release` sementara pengguna menjalankan `target\debug\nutrisurvey-m1.exe`, seluruh perubahan modal dari Dokumen 04 belum terlihat pada screenshot M1 pengguna. Pada setiap siklus rilis perbaikan nanti, **kedua target (`debug` dan `release`) wajib di-build ulang** (atau proses aktif ditutup terlebih dahulu sebelum mengeksekusi binary hasil build terbaru).

---

## 2. Root Cause #2 — Audit Tata Letak UX Modal (`ui/modals.js` Versi Terbaru vs Native DFM)

Walaupun kode `ui/modals.js` saat ini sudah membawa perubahan ke arah Dokumen 04, perbandingan langsung terhadap screenshot native **`Nutrient selection`** dan seluruh koordinat DFM masih menunjukkan **celah tata letak dan interaksi UX** pada hampir semua modal:

### 2.1 `TNaehrstoffwahl` — `Nutrient selection` (F3)
*Perbandingan langsung screenshot native (`505×497` client) vs `modals.js#L832-L931`:*

| Aspek UX | Native `nutrisurvey.exe` | M1 (`modals.js` saat ini) | Rancangan Perbaikan UX |
|---|---|---|---|
| **Lebar & proporsi modal** | `505×497` (tinggi hampir setara lebar, 2 listbox ramping sejajar) | `700px` terlalu lebar landscape | Ubah proporsi modal ke `560px–590px` dengan tinggi konten ~`460px` sehingga rasio vertikal-horizontal terasa seperti native |
| **Teks instruksi atas** | `"Please change with drag and drop the number and order of nutrients"` | `"Double-click items to add/remove nutrients, or select a preset on the right."` | Samakan kalimat ke `"Please change with drag and drop the number and order of nutrients"` |
| **Interaksi Drag & Drop** | Drag dari kiri ke kanan untuk menambah (termasuk ke posisi tertentu), drag kanan ke kiri untuk menghapus, dan drag-reorder di dalam daftar kanan (plus double-click) | **Belum ada Drag & Drop**; hanya double-click + tombol `↑`/`↓` + tombol `×` | Implementasi **HTML5 Drag & Drop penuh** (`draggable="true"`, drop indicator antar item) di `#cn-avail` ⇄ `#cn-sel` + reorder internal `#cn-sel`, tetap dukung double-click |
| **Judul & kebersihan kolom tengah** | `"Order of selected nutrients"`, tanpa tombol `↑`/`↓` di header dan tanpa `×` di tiap baris | `"Order of nutrients to display"` + tombol `↑`/`↓` di header + `×` di tiap baris | Ubah judul jadi `"Order of selected nutrients"`; hapus `×` per baris & evaluasi `↑`/`↓` *(lihat Bagian 4: Ambiguitas #1)* |
| **Panel kanan (`View files`)** | Label **`"View files"`** (bukan `"Presets"`); 7 radio sejajar kotak input/label berbingkai (`RadioButton1..7` + `Edit1..7`: `Standard`, `Main nutrients`, `Fats`, `Amino acids`, `Vitamins`, `Minerals`, `All`) | Label `"Presets"`, radio + teks polos tanpa bingkai | Ganti judul ke `"View files"`; tampilkan tiap opsi sebagai `[radio]` + kotak label berbingkai halus gaya input M1 |
| **Tata letak tombol kanan** | `Sort`, `Reset` tepat di bawah `View files`, lalu **jarak vertikal besar**, lalu `OK`, `Cancel`, `Help` berurutan ke bawah | `Sort`/`Reset` & `OK`/`Cancel`/`Help` sudah di kolom kanan | Pastikan `margin-top` pemisah antara `Reset` dan `OK` proporsional terhadap native (`y=280` → `y=393`) dan urutan tetap `OK` → `Cancel` → `Help` |

---

### 2.2 `TPortionen` (`Selection of portions`) & Sub-Modal `TPortionSize`
*Ref: `TPORTIONEN 401×350` & `TPORTIONSIZE 617×403`:*

| Aspek UX | Native DFM | M1 (`modals.js#L261-L374`) | Rancangan Perbaikan UX |
|---|---|---|---|
| **Judul modal** | `Selection of portions` | `Selection of portions — <nama makanan>` | Gunakan judul `Selection of portions` (atau tampilkan nama makanan sebagai subheader tipis bila disepakati; judul window tetap identik native) |
| **Proporsi panel kiri & kanan** | `401×350`: `StringGrid2` memenuhi kiri dari atas sampai bawah (`max-height` sejajar ujung `OK`), kolom `128px` di kanan | `460px` agak lebar, tabel kiri kadang lebih pendek dari kolom kontrol kanan | Set lebar `~430px`, samakan tinggi min/stretch grid kiri agar sejajar penuh dengan dasar tombol `OK` |
| **Mode tanpa frekuensi (`TInterview`)** | Jika dipanggil dari konteks non-harian, radio `daily/weekly/monthly` disembunyikan | Mode radio selalu tampil | Tambahkan flag opsi `hideFrequency` di `openPortionsModal` agar siap mengikuti konteks native |
| **Sub-Modal `TPortionSize`** | `617×403`: 6 slot `160×160` (`3×2`) dengan **label caption terpisah di bawah masing-masing kotak**, panel kanan 5 pasang thumbnail `49×49` vertikal, 1 tombol `OK` di kanan bawah | Caption digabung ke dalam teks kotak abu-abu; tanpa teks penjelasan ekstra seharusnya | Pisahkan slot gambar dan baris label caption di bawah tiap kotak (`Label1..6`), hilangkan paragraf keterangan panjang yang tidak ada di native (cukup info singkat pada header/tooltip bila diperlukan) |

---

### 2.3 `TEnergy` (`Energy requirement and anthropometry`) & `TGrafikFormG`
*Ref: `TENERGY 706×397` & `TGRAFIKFORMG 686×473`:*

| Aspek UX | Native DFM | M1 (`modals.js#L933-L1186`) | Rancangan Perbaikan UX |
|---|---|---|---|
| **Posisi `female / male` di `Personal data`** | `Edit1..3` (`Age`, `Height`, `Weight (kg)`) ada di kiri (`x=9..65`), sementara radio `female / male` ada di **sebelah kanan kolom angka** (`x=137, y=78 & 104`), sejajar di sebelah kiri groupbox `Kind of work` | Radio `female / male` ditaruh **di bawah** `Weight (kg)` sehingga box `Personal data` memanjang ke bawah | Susun area kiri `Personal data` menjadi: baris atas `Name` penuh, di bawahnya 2 sub-kolom — kiri `[Age, Height, Weight]`, kanan `[female, male]` — agar tinggi box ringkas & identik DFM |
| **Box `Result` (`Empfehlung`)** | `Recommended weight:` diikuti sublabel formula `(height-100)*0.9` tepat di atas nilai `kg`; label `BMI` di atas nilai `BMI` dan bar `Image1` | Sublabel `(height-100)*0.9` tidak ada; label `BMI:` sebaris dengan nilai di atas track | Tambahkan sublabel `(height-100)*0.9` (tanpa mengubah rumus asli) di atas nilai rekomendasi berat agar hierarki visual identik |
| **Footer `TEnergy`** | `Reset` sejajar di bawah sisi kiri kolom `Optional data` (`x=356`), lalu `Help` (`x=536`), `Close` (`x=626`) — tanpa tombol tambahan | `Reset`, `Help`, **`Apply Target Energy`**, `Close` menumpuk di modal-footer | Rapatkan alignment footer ke sisi kanan bawah (`Optional data`) dan konfirmasi apakah `Apply Target Energy` dipertahankan *(lihat Ambiguitas #3)* |
| **Sub-Modal `TGrafikFormG` (`Desired weight`)** | Label **`Desired weight`** di kiri (`x=8, y=440`) sebaris horizontal dengan input **`wunschgew`** (`x=120, y=438`); di atasnya 2 input diet bersebelahan di bawah 1 label `'Energy of both diets in kcal'` | `Desired weight (kg)` berada di **atas** input; `Kind of work & extra sport` menampilkan 5 radio dalam **1 baris** di atas `<select>` sport | Ubah `TGrafikFormG` menjadi: kiri bawah `[2 input diet sejajar]` + `[label Desired weight \| input sebaris]`; tengah bawah `GroupBox 'Kind of work'` dengan **radio 2 kolom (`3+2` seperti DFM)** di kiri + dropdown sport & input `min` di kanan; kanan bawah 3 tombol vertikal `Clipboard`, `Print`, `Close` |

---

### 2.4 `TSearch` (`Search foods for nutrients`) & Hasil Pencarian
*Ref: `TSEARCH 634×496`:*

| Aspek UX | Native DFM | M1 (`modals.js#L429-L624`) | Rancangan Perbaikan UX |
|---|---|---|---|
| **Baris atas (Header kontrol)** | Baris 1: teks instruksi penuh `"Please choose in column Cond. the condition (<, >, =, Density)"`; Baris 2: `"and then the amount"` + `TrackBar1` di atas grid kriteria. **Tidak ada** kotak `"Optional name filter..."` | Baris 1 digabung satu flex-row dengan slider tolerance + `"Optional name filter..."`; `"Food groups"` punya tombol ekstra `"All"` | Pisahkan baris instruksi (Baris 1) dan kontrol `"and then the amount"` + slider `=` tolerance (Baris 2 di atas tabel kanan); evaluasi penghapusan/pemertahanan filter nama *(Ambiguitas #4)* |
| **Panel kiri** | `Food groups` + `ListBox1` 24 grup, lalu 2 checkbox di bawah (`Calculating values for normal portion` & `Sorting results according to food groups`) | Sudah benar, ada tombol kecil `"All"` ekstra di sebelah `"Food groups"` | Pertahankan klik-toggle multi-grup; selaraskan tinggi `ListBox1` sehingga 2 checkbox di bawah sejajar footer seperti DFM (`y=448, 472`) |
| **Footer `TSearch`** | `Reset`, `Help`, `Cancel`, `OK` rata kanan bawah (`y=461`) sejajar bawah kanan checkbox | Sudah tepat (`Reset`, `Help`, `Cancel`, `OK`) | Tidak perlu ubah posisi; sesuaikan jarak agar 2 checkbox di kiri sejajar horizontal dengan baris tombol footer |

---

### 2.5 `TOptionen` (`Options`)
*Ref: `TOPTIONEN 510×384`:*

| Aspek UX | Native DFM | M1 (`modals.js#L744-L830`) | Rancangan Perbaikan UX |
|---|---|---|---|
| **Box `Printout`** | Kiri bawah radio `Word processing` berisi **`FileListBox1` daftar file `.dot`** (`template.dot`), kanan berisi `Edit1` (file output `.rtf`) dan `Edit2` (path `.dot` template) | Kiri hanya teks statis `"Template (.dot)"` | Tampilkan mini-listbox pemilih template `.dot` (`template.dot`) di kiri bawah radio `Word processing` sejajar input path `.dot` di kanan |
| **Checkbox & label macro** | 1 checkbox visible (`Column for portion measures`), radio macro `Fix values` / `Calculated` | 2 checkbox (`+ Show BLS food code column`), label `Calculated (12/30/58%)` | Konfirmasi apakah checkbox ke-2 (`Show BLS food code column`) dan suffix `(12/30/58%)` tetap dipertahankan *(Ambiguitas #6)* |
| **Posisi tombol `Reset` di footer** | **`Reset` di pojok kiri bawah (`x=10`)**, terpisah jauh dari `Help | Cancel | Save and Close` (`x=172..352`) di kanan bawah | Semua 4 tombol rapat di pojok kanan footer | Gunakan `justify-content: space-between` pada footer `TOptionen` agar `Reset` di kiri bawah dan `Help / Cancel / Save and Close` di kanan bawah |

---

### 2.6 `TEmpfehlungen` (`Read and change recommendations`)
*Ref: `TEMPFEHLUNGEN wsMaximized`:*

| Aspek UX | Native DFM | M1 (`modals.js#L1269-L1357`) | Rancangan Perbaikan UX |
|---|---|---|---|
| **Toolbar atas & tombol `OK / Cancel`** | Di **area atas**: Kiri pemilih file `.rcd` (`FileListBox1`), tengah `GroupBox 'Line'` (`Cut \| Copy \| Paste`), kanan **grid `2×3` tombol**: baris atas `[Help] [Cancel] [OK]`, baris bawah `[Fix] [Reset]` | `Line` di kiri atas, `Fix / Reset / Help` di kanan atas, sedangkan **`Cancel` & `OK` dipindah ke footer bawah** dan pemilih `.rcd` belum ada di kiri atas | Pindahkan `OK` & `Cancel` ke blok tombol `2×3` di kanan atas seperti native (tanpa bottom footer) + tambahkan pemilih ringkas file `.rcd` di kiri atas |

---

### 2.7 Modal Lainnya (`TLebensmittelwahl`, `TUberschriften`, `TGrafikForm`, `TGrafikFormN`, `TIntro`, `InputBox`, `TMessageForm`, `ListBox2`)
- **`TLebensmittelwahl` (`Food selection`)**: Toolbar kiri atas berisi `Fix` + `Sort` (tanpa footer `OK/Cancel`), **kolom tabel native** = `BLS | No. | Food | Synonyms | <nutrients...>`. Di M1 saat ini kolom `Synonyms` belum ada dan terdapat kotak input query/group tambahan di toolbar kanan `Sort`.
- **`TUberschriften` (`Headings`)**: Tata letak sudah identik (`Uberschr` listbox kiri + `OK`/`Cancel` vertikal di kanan atas). Hanya judul `Heading` vs `Headings` sudah sesuai.
- **`TGrafikForm` (`Diagram`) & `TGrafikFormN` (`Sorting...`)**: Susunan kontrol dan tombol kanan/footer sudah sangat mendekati DFM. Perbedaan utama hanya gaya chart (bar horizontal HTML vs batang grafik vertikal `TChart` pada `TGrafikForm` / horizontal pada `TGrafikFormN`) dan tombol ekstra `Sort sheet` di `TGrafikFormN` M1.
- **`TIntro` (`Help -> Info`)**: Tata letak sudah identik (`title`, info SEAMEO-TROPMED, `E-Mail`/`Internet`, `Bevel`, data folder, tombol `OK` terpusat).
- **`InputBox` & `TMessageForm`**: Di native tombol (`OK` / `Cancel`) rata tengah bawah (`60,93` & `141,93`), sedangkan `showModal` M1 menaruh tombol footer rata kanan (`justify-content: flex-end`). Dapat ditambah opsi `footerAlign: "center" | "split"` di `showModal`.
- **`ListBox2` (`Recipe composition`)**: Di M1 sudah diimplementasikan sebagai modal tabel ingredien + `OK` dari `rezepte.dat` (pada native muncul sebagai listbox overlay mengambang di grid dengan tombol `OK`).

---

## 3. Rencana Debug & Implementasi Lanjutan

1. **Sinkronisasi Infrastruktur Modal (`ui/modals.js` & `ui/styles.css`):**
   - Tambah dukungan opsi `footerAlign` (`"end" | "center" | "between"`) pada `showModal` agar `TOptionen` (`Reset` di kiri), `InputBox`, dan `TMessageForm` (tombol tengah) mengikuti tata letak native tanpa duplikasi markup.
   - Tambahkan helper CSS kelas tema M1 untuk kotak label radio berbingkai (`View files` di `TNaehrstoffwahl`), drag-and-drop drop-target indicator, dan sub-grid `2×3` tombol toolbar `TEmpfehlungen`.
2. **Perbaikan Per-Modal Berurutan:**
   - `TNaehrstoffwahl`: ubah ukuran proporsional (`~580px`), ganti teks & header (`View files`, `Order of selected nutrients`), implementasikan Drag & Drop penuh dua arah + reorder di dalam list kanan, sesuaikan layout kanan (`Sort`/`Reset` berjarak dari `OK`/`Cancel`/`Help`).
   - `TPortionen` + `TPortionSize`, `TEnergy` + `TGrafikFormG`, `TSearch`, `TOptionen`, `TEmpfehlungen`, `TLebensmittelwahl` sesuai tabel Section 2 di atas (mengikuti keputusan poin ambigu dari pengguna).
3. **Verifikasi Build & Desktop:**
   - Tutup proses lama, lalu build ulang **kedua target** (`cargo build` dan `cargo build --release`) sehingga tidak ada binary `debug` yang tertinggal usang.
   - Uji seluruh modal via Playwright + inspeksi visual screenshot (tema gelap & terang), serta verifikasi manual di `nutrisurvey-m1.exe`.

---

## 4. Poin Ambigu yang Membutuhkan Konfirmasi Pengguna

Sebelum eksekusi perubahan kode dilakukan, beberapa hal berikut bersifat desain UX (benturan antara **kemiripan 100% tata letak native** vs **kenyamanan tambahan yang sudah ada di M1**):

1. **`TNaehrstoffwahl` (`Nutrient selection`) — Tombol `↑ / ↓`, `×`, dan satuan `(g)/(mg)`:**
   - Pada native: **tidak ada** tombol `↑`/`↓` di header `Order of selected nutrients`, **tidak ada** tombol `×` di tiap baris, dan nama nutrien **tidak** mengulang unit dalam kurung seperti `(g)` / `(mg)` (lihat screenshot native). Semua dilakukan dengan **Drag & Drop** (atau double-click).
   - *Pertanyaan:* Apakah tombol `↑`/`↓` dan `×` ingin **dihapus total** agar bersih identik seperti native (cukup Drag & Drop + Double-Click), atau dipertahankan kecil sebagai alat bantu klik? Dan untuk nama nutrien di list modal ini, apakah ingin bersih tanpa `(unit)` seperti native atau tetap tampil `(kJ)/(g)`?
2. **`TSearch` (`Search foods for nutrients`) — Hasil Pencarian & Filter Nama:**
   - Di native, klik `OK` pada `TSearch` **langsung menghasilkan file `noname.rtf`** dan membuka Word tanpa jendela tabel hasil pencarian, serta tidak punya kotak `"Optional name filter..."` maupun tombol `"All"` di grup.
   - *Pertanyaan:* Apakah sub-modal **`Food search results`** (yang saat ini menampilkan tabel hasil di M1 + tombol `Save RTF...` / `Print / PDF` + double-click langsung masuk ke grid) dan kotak filter nama ingin **tetap dipertahankan**?
3. **`TEnergy` (`Energy requirement...`) — Tombol `Apply Target Energy`:**
   - Native hanya punya `Reset`, `Help`, `Close` di kanan bawah `TEnergy`. M1 menambahkan tombol **`Apply Target Energy`** untuk menerapkan `totalKcal` ke analisis utama.
   - *Pertanyaan:* Apakah tombol `Apply Target Energy` tetap dipertahankan di footer kanan (sejajar `Reset | Help | Apply Target Energy | Close`) atau target energi otomatis diterapkan setiap kali mengubah profil lalu tombolnya cukup `Close` seperti native?
4. **`TLebensmittelwahl` (`Food selection`) — Search bar atas & kolom `Synonyms`:**
   - Native tidak memiliki kotak teks search/group di dalam toolbar `Food selection` (hanya `Fix` & `Sort`, serta mengetik langsung di grid), tetapi M1 memiliki `#fs-query` & `#fs-group` di toolbar kanan tombol `Fix grid` & `Sort`.
   - *Pertanyaan:* Apakah input pencarian di dalam modal `Food selection` tetap dipertahankan karena lebih praktis di WebView? (Dan apakah kolom `Synonyms` perlu ditampilkan jika datanya tersedia / placeholder?)
5. **`TOptionen` (`Options`) — Opsi tambahan M1 (`Show BLS food code column`) & label `Calculated`:**
   - Di native hanya ada 1 checkbox di kiri bawah (`Column for portion measures`), dan radio ke-2 bernama `Calculated` (bukan `Calculated (12/30/58%)`).
   - *Pertanyaan:* Apakah checkbox `Show BLS food code column` tetap dipertahankan tepat di bawah `Column for portion measures`, atau dipindahkan ke tempat lain?
6. **Fitur Printout RTF Native (`Printout`, `Foods for deficit supply`, `Food group distribution`):**
   - Ketiganya di native langsung membuat RTF tanpa dialog HTML. Di M1, ketiganya tampil sebagai modal preview modern dengan tombol `Save RTF...` & `Print / PDF`.
   - *Pertanyaan:* Tetap menggunakan modal preview M1 seperti sekarang?
7. **`TGrafikForm` (`Diagram Ctrl+G`):**
   - Apakah tata letak grafik bar horizontal M1 saat ini sudah oke, atau diinginkan batang grafik **vertikal** seperti grafik `TChart` pada `nutrisurvey.exe`?
