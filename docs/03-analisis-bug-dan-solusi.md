# Analisis Bug & Solusi Debug — NutriSurvey M1

Dokumen ini mencatat 3 bug UX/interaksi yang ditemukan saat uji coba langsung pada build `NutriSurvey M1`, lengkap dengan akar masalah (*root cause*) pada kode sumber saat ini dan rancangan solusi teknis perbaikannya sebelum eksekusi kode.

---

## Bug 1: Perilaku Menu Bar Tidak Auto-Preview Saat Hover & Bug Klik-Kanan Context Menu

### 1.1 Gejala yang Ditemukan
1. **Menu Bar (`File`, `Edit`, `Calculations`, `Food`, `Extras`, `Help`)**:
   - Setelah pengguna mengklik salah satu tombol menu (dropdown sudah terbuka), mengarahkan kursor mouse ke tombol menu bar lain tidak otomatis berpindah/menampilkan preview dropdown menu tersebut—pengguna masih harus mengklik ulang setiap tombol menu.
   - Mengklik tombol menu yang dropdown-nya sedang terbuka tidak menutup dropdown (*no toggle*).
2. **Klik-Kanan Context Menu (`PopupMenu1`) & Sinkronisasi Popup**:
   - Posisi munculnya context menu memakai offset tetap (`window.innerWidth - 250`, `window.innerHeight - 360`), sehingga pada jendela yang lebih kecil menu dapat terdorong ke posisi terlalu atas/negatif atau terpotong.
   - Daftar 24 grup pangan `(B)..(_)` dirender memanjang langsung dalam satu menu utama sehingga membuat popup terlalu panjang.
   - Membuka context menu tidak menutup dropdown menu bar (dan sebaliknya), serta event penutupan hanya memakai `window.addEventListener("click", ...)` (di `ui/app.js:198`)—sehingga saat `mousedown` terjadi pada sel lain (`renderGrid()`) atau area yang menghentikan propagasi `click`, menu popup bisa tertinggal di layar.
   - Klik kanan pada area sel yang termasuk dalam seleksi range saat ini mereset seleksi (`state.rowSelection = null` di `ui/grid.js:128`) sebelum pengguna sempat memilih `Copy` atau `Cut`.

### 1.2 Root Cause di Kode Saat Ini
- `ui/header.js:37–46`: Tombol `.menu-trigger` hanya mendaftarkan `btn.onclick = () => openDropdownMenu(m.key, btn)` tanpa melacak `activeMenuKey`, tanpa handler `onmouseenter`, dan tanpa `onmousedown` toggle.
- `ui/grid.js:338–394`: Handler `contextmenu` tidak memanggil `closeMenus()`, menghitung `left`/`top` sebelum `#context-menu` tampil (`hidden` dilepas di baris 392 setelah koordinat dihitung), dan selalu menyisipkan semua 24 grup makanan secara flat.
- `ui/grid.js:126–131`: Klik kanan (`e.button === 2`) selalu memaksa `state.rowSelection = null` dan memindahkan `activeCell`.
- `ui/app.js:198–200`: Penutupan menu bergantung pada event `click` alih-alih `mousedown`.

### 1.3 Solusi Debug
1. **State & Scrub Hover Menu Bar (`ui/header.js`)**:
   - Simpan `let activeMenuKey = null`.
   - Gunakan `btn.onmousedown`:
     - Panggil `closeContextMenu()` terlebih dahulu.
     - Jika `activeMenuKey === m.key`, panggil `closeMenus()` (*toggle off*); jika belum atau berbeda, buka dropdown `openDropdownMenu(m.key, btn)`.
   - Tambahkan `btn.onmouseenter`: jika `activeMenuKey !== null && activeMenuKey !== m.key`, langsung panggil `openDropdownMenu(m.key, btn)` sehingga preview dropdown langsung berpindah mengikuti pointer mouse.
2. **Penutupan Global via `mousedown` (`ui/app.js`)**:
   - Dengarkan `window.addEventListener("mousedown", ...)` (bukan hanya `click`): jika target tidak berada di dalam `.popup-menu` atau `.menu-trigger`, langsung tutup `#menu-dropdown` dan `#context-menu`.
3. **Perbaikan Context Menu Klik-Kanan (`ui/grid.js`, `ui/styles.css`)**:
   - Saat `contextmenu` dipicu pada sel `(ri, ci)`:
     - Panggil `closeMenus()` untuk menutup `#menu-dropdown`.
     - Cek apakah `(ri, ci)` berada di dalam `selectionRange` yang sudah ada; jika **di dalam range**, pertahankan range agar user bisa langsung klik kanan -> `Copy` / `Cut` / `Delete contents`; jika **di luar**, pindahkan `activeCell` ke `(ri, ci)`.
   - Tampilkan `#context-menu` terlebih dahulu lalu hitung ulang posisinya memakai ukuran riil `cm.getBoundingClientRect()` agar di-clamp aman ke `[4, window.innerWidth - rect.width - 4]` dan `[4, window.innerHeight - rect.height - 4]`.
   - Ringkas daftar `(B)..(_)` ke dalam satu item submenu **`Add food from group ▸`** yang menampilkan submenu mengambang saat di-hover agar menu klik-kanan utama tetap ringkas dan cepat dijangkau.

---

## Bug 2: Tidak Bisa Melakukan Cell Range Selection di Main Workspace Sheet

### 2.1 Gejala yang Ditemukan
- Pengguna hanya dapat memilih satu sel aktif (`activeCell`) atau baris penuh dengan `Shift+Click` / `Shift+ArrowUp/Down`.
- Menyeret mouse (*click-and-drag*) di atas grid tidak menyeleksi area sel, dan tombol `Shift+ArrowLeft` / `Shift+ArrowRight` tidak membentuk seleksi rentang kolom/sel 2D.

### 2.2 Root Cause di Kode Saat Ini
- `ui/state.js:40`: State seleksi hanya berupa `rowSelection: { startRow, endRow }` (dimensi baris saja, tidak punya `startCol` dan `endCol`).
- `ui/grid.js:125–142`: Hanya memakai `td.onmousedown` tanpa state `isSelecting` maupun tracking pointer `mousemove`/`mouseenter` -> `window mouseup`.
- `ui/grid.js:276–281`: Kondisi `if (e.shiftKey && (e.key === "ArrowDown" || e.key === "ArrowUp"))` mengabaikan `ArrowLeft` dan `ArrowRight`.
- `ui/styles.css:243`: Styling seleksi hanya ada pada `tr.row-selected`, belum ada `.cell-selected` per sel `(row, col)`.

### 2.3 Solusi Debug
1. **Model Seleksi 2D (`ui/state.js`)**:
   - Ganti `rowSelection` menjadi `selectionRange: { startRow, startCol, endRow, endCol } | null` dengan helper `getNormalizedRange()` -> `{ r0, r1, c0, c1 }`.
   - Helper `selectedRowRange()` tetap kompatibel untuk aksi tingkat baris (`Cut/Copy/Delete` baris) dengan membaca `[r0, r1]` dari `selectionRange` (atau `activeCell.row` jika `null`).
2. **Mouse Drag Selection & Row Header Selection (`ui/grid.js`)**:
   - Pada `td.onmousedown` tombol kiri (sel data `ci >= 1`):
     - Jika `e.shiftKey`: perpanjang `selectionRange` dari `activeCell` (atau `startRow/startCol` sebelumnya) ke `(ri, ci)`.
     - Jika tanpa `Shift`: set `activeCell = { row: ri, col: ci }`, `selectionRange = { startRow: ri, startCol: ci, endRow: ri, endCol: ci }`, dan aktifkan `dragAnchor = { row: ri, col: ci }`.
   - Jika klik pada kolom indeks `#` (`ci === 0`): pilih seluruh kolom pada baris tersebut (`startCol: 1, endCol: cols.length - 1`) dan dukung drag vertikal untuk memilih banyak baris penuh.
   - Tambahkan listener delegasi `mousemove`/`mouseover` pada `#grid-body` selama `dragAnchor !== null`: perbarui `selectionRange.endRow` & `endCol`, lalu perbarui class `.cell-selected` dan `.hdr-active` **secara langsung pada DOM sel yang ada tanpa me-render ulang seluruh `<table>`** agar drag 60fps mulus dan tidak kehilangan posisi scroll/mouse capture.
   - Akhiri drag pada `window mouseup`.
3. **Keyboard 2D Selection (`ui/grid.js`)**:
   - Pada `handleGridKeydown`: semua `Shift + ArrowUp/Down/Left/Right` mempertahankan sel jangkar (`startRow`, `startCol`) dan memperbarui `(endRow, endCol)` ke `activeCell` baru, kemudian memperbarui highlight `.cell-selected`.
4. **Dukungan Copy TSV & Delete Range (`ui/state.js`, `ui/grid.js`)**:
   - `Ctrl+C` menyalin baris internal NutriSurvey (`clipboardRows`) sekaligus menyalin nilai sel dalam rentang `{ r0..r1, c0..c1 }` dalam format TSV (tab-delimited) ke system clipboard (`navigator.clipboard?.writeText`) agar dapat langsung ditempel ke Excel/aplikasi lain.
   - `Delete` / `Del`: jika rentang mencakup kolom `Food` (atau seleksi baris penuh via kolom `#`), hapus baris terkait via `commitMutation`; jika rentang hanya berada di kolom `Amount`, nol-kan `grams` pada sel baris food di rentang tersebut.

---

## Bug 3: Tidak Bisa Mengubah Ukuran Lebar Kolom (Column Resizing)

### 3.1 Gejala yang Ditemukan
- Mengarahkan mouse ke garis batas kanan header kolom (`Food`, `Amount`, `Energy`, kolom nutrien, dll.) tidak memunculkan kursor `col-resize` dan lebar kolom tidak bisa digeser/disesuaikan.

### 3.2 Root Cause di Kode Saat Ini
- `ui/grid.js:18–43`: `getColumns()` menggunakan angka `width` statis (`250`, `84`, `96`) dan belum membaca peta lebar kolom `state.colWidths`.
- `ui/grid.js:57–69`: `renderGrid()` hanya membuat `<th>` teks tanpa elemen pegangan resize (`.col-resizer`) maupun event pointer drag, dan belum memakai `<colgroup>` untuk sinkronisasi lebar kolom secara cepat.

### 3.3 Solusi Debug
1. **Persistensi Lebar Kolom (`ui/state.js`)**:
   - Tambah `colWidths: {}` pada `state` dan simpan/muat di `loadPrefs()` / `savePrefs()` (`nsm1_prefs` di `localStorage`).
   - Dalam `getColumns()` (`ui/grid.js`): gunakan `width: state.colWidths[key] ?? defaultWidth`.
2. **Elemen `<colgroup>` & Handle `.col-resizer` (`ui/grid.js`, `ui/styles.css`)**:
   - Tambahkan `<colgroup id="grid-colgroup"></colgroup>` di dalam `<table id="sheet-grid">` pada `ui/index.html`, dengan satu `<col>` per kolom agar lebar seluruh `<th>` & `<td>` pada kolom ke-`ci` mengikuti lebar `<col>` tunggal secara presisi.
   - Di dalam setiap `<th>` kolom (`ci >= 1`), tambahkan `<span class="col-resizer"></span>` (`position: absolute; right: 0; top: 0; bottom: 0; width: 6px; cursor: col-resize;`).
   - Pastikan `<th>` memiliki `position: sticky; top: 0;` (bukan `relative` yang menimpa sticky!) karena `.col-resizer` `position: absolute` tetap berjangkar ke `<th>` yang sudah `position: sticky`.
3. **Interaksi Drag & Reset (`ui/grid.js`)**:
   - Pada `resizer.onmousedown`: `e.stopPropagation(); e.preventDefault();` agar tidak memicu event sel/sorting.
   - Hitung `newWidth = Math.max(48, Math.min(640, startWidth + (e.clientX - startX)))` selama `window mousemove`, perbarui langsung `colEl.style.width` dan `th.style.width` secara real-time tanpa re-render grid.
   - Pada `window mouseup`: simpan `state.colWidths[col.key] = newWidth` dan panggil `savePrefs()`.
   - Pada `resizer.ondblclick`: kembalikan lebar kolom ke nilai default (atau hapus `delete state.colWidths[col.key]`) lalu `renderGrid()`.

---

## Ringkasan File yang Akan Disentuh Saat Eksekusi Perbaikan

| File | Perubahan |
|---|---|
| [ui/index.html](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/index.html) | Tambah `<colgroup id="grid-colgroup">` pada `#sheet-grid` dan kontainer `#context-submenu` untuk grup pangan `(B)..(_)`. |
| [ui/styles.css](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/styles.css) | Tambah `.cell-selected`, `.col-resizer` (`cursor: col-resize`), dan style `.popup-submenu` / `.has-submenu`. |
| [ui/state.js](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/state.js) | Ganti `rowSelection` menjadi `selectionRange` 2D + `getNormalizedRange()`, tambah `colWidths` ke state & `localStorage`. |
| [ui/header.js](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/header.js) | `activeMenuKey` state, `onmousedown` toggle, `onmouseenter` auto-switch menu bar saat terbuka, tutup context menu. |
| [ui/grid.js](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/grid.js) | Pointer drag & `Shift+Arrow` 2D cell range selection, `<colgroup>` + `.col-resizer` live drag resize, context menu viewport clamping & submenu `(B)..(_)`. |
| [ui/app.js](file:///D:/KULIAH-2/SAYANGG/nutrisurvey-m1/ui/app.js) | Gunakan `window.addEventListener("mousedown", ...)` untuk menutup semua popup secara instan & copy TSV pada `Ctrl+C`. |
