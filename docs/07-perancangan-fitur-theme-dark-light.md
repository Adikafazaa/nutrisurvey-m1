# Perancangan Fitur Theme: Dark Mode & Light Mode (Cakupan Menyeluruh Aspek 01–09 & Ekstensi M1)

**Status Dokumen:** `[APPROVED — IMPLEMENTED]`  
**Baseline Codebase:** `nutrisurvey-m1` (`v1.1.1` / Tauri v2 + Rust Core + Vanilla HTML/CSS/JS)  
**Target File Desain:** `docs/07-perancangan-fitur-theme-dark-light.md`  
**Aturan Cakupan:** Menyeluruh pada seluruh Aspek **`01`–`09`** di `docs/debug-plans/` (plus **Aspek `10` Modals/Overlays** & **Ekstensi Modern M1**: *Unsaved File History*, *AI Assistant*, dan *Window Chrome*), dengan **0 baris perubahan** pada **6 Zona `[FROZEN — DO NOT TOUCH]`**.

---

## 1. Identitas Dokumen & Tujuan Perancangan

Dokumen ini merancang arsitektur penuh, palet token warna, integrasi OS, serta pemetaan dampak per aspek untuk menghadirkan fitur **Theme Switching (`Dark Mode` / `Light Mode`)** pada **NutriSurvey-M1**.

### Tujuan Utama
1. **Paritas Tema Lintas Seluruh Aplikasi:** Memastikan perubahan tema langsung berlaku di seluruh permukaan antarmuka — mulai dari *Menubar*, *Icon Toolbar*, *Sub-Header & Display Options*, *Worksheet Grid* (`Normal` & `NC`), *Panel Analisis Kanan*, *Context Menu*, seluruh *Modal & Sticky Table 2D*, *In-App Help Viewer*, hingga *Sidebar History*, *Sidebar AI Assistant*, dan *Window Title Bar* OS (Windows & macOS).
2. **Menjaga Kontrak 6 Zona `[FROZEN — DO NOT TOUCH]`:** Sesuai `AGENTS.md` dan `docs/debug-plans/README.md` (Bagian 2B poin 3: adaptasi tema modern Dark/Light adalah konsesi M1 yang diizinkan), seluruh zona beku (`1.3.2`/`2.11 Report`, `3.4 Print`, `5.1.2 RTF Viewer/Editor`, Worksheet Main `ui/grid.js` & `ui/index.html`, `1.3.4`/`2.12`/`5.2.9 Diagram`, dan logika internal `3.9 [NC]`) tetap **0 baris perubahan**; tampilannya mengikuti tema secara otomatis melalui pewarisan variabel CSS (`:root` vs `:root[data-theme="light"]`).
3. **Zero Bleed-Through & Aksesibilitas Kontras:** Menjamin tabel *sticky* 2 dimensi (`sheet-grid`, `#lf-htbl`, `#gb-htbl`, `#re-tbl`, `.be-tbl`, `#an-tbl`, `.pg-tbl`, `.ai-table-scroll`) tetap memakai **HEX solid 100% opaque** di kedua tema agar sel di bawahnya tidak tembus saat digulir, serta menjaga kontras teks minimal WCAG AA (`>= 4.5:1`) dan keterbacaan komponen native WebView (`<select>`, scrollbar).
4. **Anti-FOUC (*Flash of Unstyled Content*) & Default Kompatibel:** Tema default tetap **`dark`** agar pengguna lama tidak mengalami perubahan mendadak; saat pengguna memilih **`light`**, preferensi disimpan di `localStorage["nsm1_prefs"]` dan diterapkan sebelum render UI pertama.

---

## 2. Pintu Masuk UI & Alur Interaksi (UX)

### 2.1 Pintu Masuk Utama: Menu `&View` → Sub-Bagian `Theme`
Di `ui/header.js` (`getMenuItems("view")`, sejajar dengan kontrol modern non-native lain yaitu `Zoom` dan `Unsaved File History`), ditambahkan pemisah `{ sep: true }` diikuti bagian tema:

```text
View
 ├── Zoom In                 Ctrl++
 ├── Zoom Out                Ctrl+-
 ├── Reset Zoom (100%)       Ctrl+0
 ├── ──────────────────────────────
 ├── Current zoom: 100%
 ├── 80% / 90% / 100% / 110% / 125%
 ├── ──────────────────────────────
 ├── Unsaved File History         ✓ / count
 ├── ──────────────────────────────
 ├── Theme: Dark Mode             ✓   (hanya muncul tanda ✓ saat aktif)
 ├── Theme: Light Mode
 └── Theme: Follow System
```

**Pertimbangan UX:**
- Tidak menambah jendela modal baru maupun membebani kotak `Options...` (`1.5.1 / 5.2.19`) yang sudah mengikuti tata letak 1:1 Delphi Native.
- Memilih item tema di menu `View` langsung memanggil `handlers.setTheme(mode)`, menerapkan tema secara *live* tanpa restart aplikasi, menyimpan ke `nsm1_prefs`, lalu menutup menu dan memulihkan fokus ke `#grid-scroll` (`restoreGridFocus()`).

### 2.2 Pintu Masuk Tambahan (Keputusan Q2)
Sesuai keputusan User (`Q2`), pergantian tema **cukup diletakkan di menu `View`** tanpa menambah tombol ikon cepat di menubar, sehingga tata letak menubar kanan tetap bersih.

### 2.3 Alur Startup & Persistensi (`localStorage`)
```text
[App Start]
   └─► loadPrefs() di ui/app.js (ui/state.js)
          ├─ baca localStorage["nsm1_prefs"].uiTheme ("dark" | "light" | "system"*)
          ├─ tidak ada / nilai korup ──► fallback "dark"
          └─► applyUiTheme(state.uiTheme, false)  [sebelum initHeaderUI() & renderGrid()]
                 ├─ resolve tema efektif ("dark" / "light")
                 ├─ set document.documentElement.dataset.theme = resolved
                 ├─ update Tauri native window chrome via getCurrentWindow().setTheme(resolved)
                 └─ daftarkan listener prefers-color-scheme (jika opsi "system" diaktifkan)
```

---

## 3. Arsitektur Teknis & Sistem Token Warna (Dark vs Light)

### 3.1 Mekanisme CSS & Sinkronisasi Native WebView
- **Selector Tema:**
  - `:root` mendefinisikan palet **Dark Mode** (eksisting — tetap menjadi default dan fallback aman).
  - `:root[data-theme="light"]` menimpa seluruh token warna dengan palet **Light Mode** serta mengatur **`color-scheme: light`** (sedangkan `:root` memakai **`color-scheme: dark`**).
- **Kenapa `color-scheme` Krusial?** Pada WebView2 (Windows) dan WKWebView (macOS), popup `<select>` bawaan (`#rec-group`, `#op-n1`, `#op-n2`, dropdown modal) dan control input native mewarisi `color-scheme`. Tanpa `color-scheme: light`, dropdown `<option>` tetap berlatar gelap saat seluruh aplikasi berubah menjadi terang.
- **Sinkronisasi Window Chrome Native (Tauri v2):**
  - Pada `src-tauri/capabilities/default.json`, tambahkan izin `"core:window:allow-set-theme"`.
  - Di `ui/app.js`, helper `syncNativeWindowTheme(resolved)` memanggil `window.__TAURI__?.window?.getCurrentWindow?.()?.setTheme?.(resolved)` di dalam blok `try/catch` (sehingga tetap aman saat diuji di browser biasa atau environment tanpa window handle Tauri).
  - Catatan Windows/macOS: Jika pengguna memilih `light`, *title bar* aplikasi (yang sebelumnya dikunci `"theme": "Dark"` di `src-tauri/tauri.conf.json#L19`) ikut berubah terang begitu JS inisialisasi berjalan di startup.

### 3.2 Tabel Palet Token Lengkap (`Dark Existing` vs `Light Proposed`)

#### A. Token Inti Permukaan, Teks, Aksen, & Status
| Token CSS | Dark Mode (Existing `:root`) | Light Mode (Proposed `:root[data-theme="light"]`) | Peran & Alasan Kontras |
| :--- | :--- | :--- | :--- |
| `color-scheme` | `dark` | `light` | Mengatur kontrol form bawaan OS (`<select>`, input, scrollbar). |
| `--bg` | `#1c1c1e` | `#f3f4f6` | Latar kanvas utama aplikasi, workspace, input modal, panel AI. |
| `--card` | `#2c2c2e` | `#ffffff` | Permukaan panel, sel grid normal, tombol, modal dialog, kartu. |
| `--surface-sub` | `#242426` | `#eceff3` | Latar menubar, header kolom sekunder, kartu info, bubble AI asisten. |
| `--surface-header` | `#262629` | `#e4e8ef` | Latar sticky row index `grid`, header tabel, footer modal, header AI. |
| `--border` | `#3a3a3c` | `#d1d5db` | Garis pemisah sel grid, tombol, input, dan divider. |
| `--border-strong` | `#4e4e52` | `#9ca3af` | Batas sticky edge, border modal, popup menu, composer AI. |
| `--text` | `#f5f5f7` | `#111827` | Teks utama (kontras di atas `#ffffff` ≈ `17.7:1`). |
| `--muted` | `#98989d` | `#4b5563` | Teks sekunder, placeholder, label `Days`, metadata AI (kontras `> 7:1` di `#ffffff`). |
| `--accent` | `#0a84ff` | `#0062cc` | Warna aksen aktif tombol, outline sel aktif, `NC`/AI toggle. |
| `--accent-soft` | `rgba(10, 132, 255, 0.22)` | `rgba(0, 98, 204, 0.20)` | Highlight latar item terpilih ringan (`.op-dot-list`, preset View). |
| `--selection-bg` | `rgba(10, 132, 255, 0.14)` | `rgba(0, 98, 204, 0.16)` | Highlight hover list dan seleksi baris ringan. |
| `--heading-row-bg` | `rgba(10, 132, 255, 0.10)` | `rgba(0, 98, 204, 0.14)` | Fallback tint baris heading non-sticky. |
| `--danger` | `#ff453a` | `#dc2626` | Indikator error, nilai defisit tinggi, tombol reset berbahaya. |
| `--ok` | `#30d158` | `#15803d` | Indikator sukses & kecukupan nutrien (`>= 100%`). |
| `--warn` | `#ffd60a` | `#b45309` | **Krusial:** di Light Mode `#ffd60a` tidak terbaca di latar putih; `#b45309` menjaga kontras `.status-pill-attention` (`Select data folder...`). |

#### B. Token 100% Opaque Solid-HEX untuk Grid & Sticky Table 2D (Anti Bleed-Through)
Seluruh token berikut **wajib HEX solid (tanpa alpha)** agar sel yang tergulir di bawah kolom/baris `position: sticky` tidak tembus:

| Token CSS | Dark Mode (Existing) | Light Mode (Proposed) | Target Elemen |
| :--- | :--- | :--- | :--- |
| `--grid-hdr-active-bg` | `#203b58` | `#b8d8ff` | Header kolom/baris aktif pada `sheet-grid` (`ui/grid.js`). |
| `--grid-selection-bg` | `#27384b` | `#c7e2ff` | Baris/sel terseleksi pada `sheet-grid` (`row-selected`, `cell-selected`). |
| `--grid-heading-bg` | `#293543` | `#dcebff` | Baris heading (`BREAKFAST`, `LUNCH`, dll.) termasuk kolom `col-fixed` & `col-nc-fixed`. |
| `--grid-autosum-bg` | `#263240` | `#cfe4ff` | Baris `Σ SUM` pada `sheet-grid` termasuk kolom frozen `NC`. |
| `--grid-autosum-border` | `rgba(10, 132, 255, 0.42)` | `rgba(0, 98, 204, 0.50)` | Garis pemisah atas baris `Σ SUM`. |
| `--lf-sticky-bg` | `#2c2c2e` | `#ffffff` | Sel sticky solid pada `#lf-htbl`, `#gb-htbl`, `#re-tbl`, `.be-tbl`, `#an-tbl`. |
| `--lf-sticky-hdr-bg` | `#262629` | `#e5e7eb` | Header sticky `thead` pada seluruh modal tabel 2D. |
| `--lf-sticky-hover-bg` | `#27384b` | `#e2efff` | Hover baris tabel modal (sinkron antara kolom sticky dan kolom scroll). |
| `--lf-sticky-sel-bg` | `#253f5c` | `#c2e0ff` | Baris terpilih pada modal tabel (`Modify DB`, `Include`, `Recs`, `Descriptions`, `Anthro`). |
| `--lf-sticky-sel-hover-bg` | `#214973` | `#a6d1ff` | Hover di atas baris terpilih tabel modal. |
| `--pg-zebra-bg` | `#323235` | `#f8fafc` | Baris zebra solid pada `TPortionsgroessen` (`.pg-tbl`) & tabel zebra. |
| `--pg-col-border` | `rgba(255, 255, 255, 0.08)` | `rgba(17, 24, 39, 0.09)` | Pemisah halus sub-kolom porsi (sebelumnya putih transparan — tidak terlihat di putih!). |
| `--pg-sticky-shadow` | `3px 0 7px -2px rgba(0, 0, 0, 0.38)` | `3px 0 7px -2px rgba(15, 23, 42, 0.14)` | Bayangan tepi kolom sticky `.pg-tbl` & sticky edge. |

#### C. Token GroupBox, Scrollbar, & Bayangan Tombol
| Token CSS | Dark Mode (Existing) | Light Mode (Proposed) |
| :--- | :--- | :--- |
| `--group-bg` | `#232326` | `#f8fafc` |
| `--group-bg-nested` | `#1c1c1f` | `#f1f5f9` |
| `--group-border` | `rgba(255, 255, 255, 0.09)` | `rgba(15, 23, 42, 0.12)` |
| `--toolbar-sep` | `rgba(255, 255, 255, 0.16)` | `rgba(15, 23, 42, 0.18)` |
| `--scroll-track` | `#232325` | `#e5e7eb` |
| `--scroll-thumb` | `#55555a` | `#9ca3af` |
| `--scroll-thumb-hover` | `#74747b` | `#6b7280` |
| `--btn-shadow` | `0 1px 2px rgba(0, 0, 0, 0.34), inset 0 0.5px 0 rgba(255, 255, 255, 0.06)` | `0 1px 2px rgba(15, 23, 42, 0.08), inset 0 0.5px 0 rgba(255, 255, 255, 0.85)` |
| `--btn-shadow-hover` | `0 1.5px 3px rgba(0, 0, 0, 0.44), inset 0 0.5px 0 rgba(255, 255, 255, 0.09)` | `0 2px 4px rgba(15, 23, 42, 0.14), inset 0 0.5px 0 rgba(255, 255, 255, 0.90)` |
| `--btn-shadow-active` | `inset 0 1px 2px rgba(0, 0, 0, 0.48)` | `inset 0 1px 2px rgba(15, 23, 42, 0.16)` |
| `--btn-shadow-primary` | `0 1px 2px rgba(0, 0, 0, 0.40), inset 0 0.5px 0 rgba(255, 255, 255, 0.14)` | `0 1px 2px rgba(0, 113, 227, 0.30), inset 0 0.5px 0 rgba(255, 255, 255, 0.25)` |

#### D. Token Baru untuk Mengganti Hardcoded Dark-Only di `ui/styles.css`
Saat ini di `ui/styles.css` masih ada warna teks/latar *hardcoded* yang khusus dirancang untuk latar gelap (seperti `#ffb4ae`, `#8ce9a3`, `#7cc4ff`, `rgba(255,255,255,0.03)`). Semua nilai tersebut akan dipindahkan ke token berikut:

| Token Baru | Dark Mode Value | Light Mode Value | Lokasi Pemakaian di `ui/styles.css` |
| :--- | :--- | :--- | :--- |
| `--warn-soft` | `rgba(255, 214, 10, 0.10)` | `rgba(180, 83, 9, 0.10)` | `.status-pill-attention` (baris 146), `.ai-key-banner` (baris 2547) |
| `--warn-border` | `rgba(255, 214, 10, 0.55)` | `rgba(180, 83, 9, 0.45)` | `.status-pill-attention` (baris 145), `.ai-key-banner` (baris 2548) |
| `--analysis-zebra-bg` | `rgba(128, 128, 128, 0.04)` | `rgba(15, 23, 42, 0.035)` | `.analysis-item:nth-child(even)` (baris 681) |
| `--popup-shadow` | `0 10px 28px rgba(0, 0, 0, 0.18)` | `0 10px 28px rgba(15, 23, 42, 0.14)` | `.popup-menu` (baris 728), `#po-listbox` (baris 1362), `#ctx-recipe-box` (baris 2275) |
| `--modal-backdrop` | `rgba(0, 0, 0, 0.36)` | `rgba(15, 23, 42, 0.28)` | `.modal-backdrop` (baris 772) |
| `--modal-shadow` | `0 18px 48px rgba(0, 0, 0, 0.28)` | `0 18px 48px rgba(15, 23, 42, 0.18)` | `.ns-modal` (baris 782) |
| `--ai-table-modal-backdrop` | `rgba(0, 0, 0, 0.62)` | `rgba(15, 23, 42, 0.35)` | `.ai-table-modal-overlay` (baris 2878) |
| `--ai-table-modal-shadow` | `0 20px 50px rgba(0, 0, 0, 0.55)` | `0 20px 50px rgba(15, 23, 42, 0.22)` | `.ai-table-modal-dialog` (baris 2890) |
| `--ai-code-inline-bg` | `rgba(0, 0, 0, 0.25)` | `rgba(15, 23, 42, 0.07)` | `.ai-bubble code` (baris 2646) |
| `--ai-code-block-bg` | `rgba(0, 0, 0, 0.34)` | `#f8fafc` | `.ai-code-block` (baris 2937) |
| `--ai-subtle-panel-bg` | `rgba(255, 255, 255, 0.03)` | `rgba(15, 23, 42, 0.035)` | `.ai-math-block` (baris 2958), `.ai-tool-activity` (baris 3021) |
| `--ai-info-bg` / `--ai-info-text` | `rgba(10, 132, 255, 0.14)` / `#7cc4ff` | `rgba(0, 113, 227, 0.12)` / `#0369a1` | `.ai-action-status.is-pending` (baris 3076–3077), `.ai-quote` (baris 2682) |
| `--ai-ok-bg` / `--ai-ok-border` / `--ai-ok-text` | `rgba(48, 209, 88, 0.16)` / `rgba(48, 209, 88, 0.45)` / `#8ce9a3` | `rgba(21, 128, 61, 0.12)` / `rgba(21, 128, 61, 0.38)` / `#166534` | `.ai-action-card.is-applied`, `.ai-action-status.is-applied`, `.ai-cfg-feedback.is-ok` |
| `--ai-err-bg` / `--ai-err-border` / `--ai-err-text` | `rgba(255, 69, 58, 0.14)` / `rgba(255, 69, 58, 0.45)` / `#ffb4ae` | `rgba(220, 38, 38, 0.10)` / `rgba(220, 38, 38, 0.35)` / `#b91c1c` | `.ai-msg-error .ai-bubble`, `.ai-action-status.is-cancelled`, `.ai-action-note`, `.ai-cfg-feedback.is-err` |
| `--ai-sticky-col-shadow` | `inset -1px 0 0 var(--border-strong), 3px 0 6px -2px rgba(0, 0, 0, 0.35)` | `inset -1px 0 0 var(--border-strong), 3px 0 6px -2px rgba(15, 23, 42, 0.12)` | `.ai-table-scroll th:first-child, td:first-child` (baris 2862) |

---

## 4. Matriks Cakupan Lengkap Aspek `01`–`09` Debug Plan (+ Aspek `10` & Ekstensi M1)

Tabel berikut memetakan setiap folder dan fitur di `docs/debug-plans/README.md` untuk memastikan tidak ada satu pun layar, status, modal, atau kontrol yang tertinggal maupun patah di Light/Dark Mode.

| Aspek (`docs/debug-plans/`) | Fitur / Komponen yang Dicakup | Perilaku di Dark & Light Mode | Status Zona Beku & Catatan Teknis |
| :--- | :--- | :--- | :--- |
| **01. Menu File** (`1.1.1`–`1.1.6`) | Menubar `#menubar`, trigger `.menu-trigger`, dropdown `#menu-dropdown`, daftar `Recent Files`, dialog `Confirm` (`Yes`/`No`/`Cancel`), `Save Error`, `Missing Food` (`5.3.1`–`5.3.3`). | Latar dropdown mengikuti `--card`, hover biru `--accent` + teks `#fff`, pemisah `--border`, bayangan `--popup-shadow`. Dialog OS Open/Save mengikuti OS; window chrome aplikasi sinkron via Tauri `setTheme()`. | Aman (0 Zona Terlarang). |
| **02. Menu Edit** (`1.2.1`–`1.2.8`) | Menu item & state `disabled`, shortcut label `.sc`, modal `Headings...` (`5.2.1`), `InputBox` (`1.2.8`), highlight multi-baris terseleksi di grid (`row-selected`). | State `disabled` memakai `opacity: 0.42` di atas `--card` terang/gelap; sel terseleksi di grid memakai `--grid-selection-bg` (`#27384b` ↔ `#e0f2fe`) dengan teks `--text` kontras penuh. | Aman (0 edit di `ui/grid.js` atau `ui/index.html`). |
| **03. Menu Calculations** (`1.3.1`–`1.3.14`) | • `1.3.1 Energy requirement` (`TEnergy`, BMI track, `TGrafikFormG`)<br>• **`1.3.2 Report [FROZEN]`** & **`1.3.4 Diagram [FROZEN]`**<br>• `1.3.3 Multi Analysis` (`TManalys` + `openMultiDiagramModal`)<br>• `1.3.5 Deficit` (`Ctrl+D`), `1.3.6 Food Group Distribution`, `1.3.7 Sorting` (`TGrafikFormN`), `1.3.8 Adjusting Energy`, `1.3.9 Shopping List`, `1.3.10–1.3.12 FFQ`, `1.3.13 Diet History`, `1.3.14 Hidden`. | • Frame modal, input angka, tab, dan tombol mengikuti token tema.<br>• **Grafik inline SVG** (`1.3.7`, `1.3.1` legend/axis): memakai `var(--text)` & `var(--border)`, otomatis adaptif di Dark maupun Light.<br>• **Kertas Cetak & Preview Report (`1.3.2` / `3.4` / `5.1.2` / `@media print`)**: mempertahankan latar kertas putih `#ffffff` dan tinta hitam `#000000` agar identik dengan hasil cetak/RTF Word.<br>• **Catatan Kontras Minor (`1.3.1` `TGrafikFormG`):** garis biru murni `#0000ff` pada SVG di `ui/modals.js#L3183-L3186` sudah sangat kontras di Light Mode; di Dark Mode `#4da3ff` bisa dipertimbangkan jika dibutuhkan, namun tetap dibiarkan jika ingin 0 ubah `modals.js`. | `1.3.2` & `1.3.4` **`[FROZEN]` = 0 edit** (`openPrintoutModal`, `openChartModal`). Warna kategori batang nutrien (`#FF0000`, `#0000FF`, `#008000`, `#FFFF00`, `#800000`, `#FF00FF`) & BMI track (`#ff0000`/`#00ff00`) adalah warna semantik Native yang dipertahankan. |
| **04. Menu Food** (`1.4.1`–`1.4.8`) | • `1.4.1 TSearch` (`Ctrl+F`)<br>• `1.4.2 Modify food DB` (`#lf-htbl`)<br>• `1.4.3 Include more foods` (`#gb-htbl`)<br>• `1.4.4 Change portion sizes` (`#po-listbox`, `.pg-tbl`)<br>• `1.4.5–1.4.6 Save/Change Recipe`<br>• `1.4.7–1.4.8 Export/Import TXT`. | Seluruh tabel virtual sticky 2D (`#lf-htbl`, `#gb-htbl`) dan tabel zebra (`.pg-tbl`) menggunakan token `--lf-sticky-*` dan `--pg-*` berbasis HEX solid (`#ffffff` / `#e5e7eb` / `#eff6ff` / `#dbeafe` / `#bfdbfe`), sehingga kolom beku tidak pernah tembus saat horizontal/vertical scroll. Floating `#po-listbox` memakai `--card` + `--popup-shadow`. | Aman (0 edit di kode tabel `modals_extra.js`; cukup perbarui token CSS di `styles.css`). |
| **05. Menu Extras** (`1.5.1`–`1.5.7`) | • `1.5.1 Options`<br>• `1.5.2 Choose nutrients (F3)`<br>• `1.5.3 Recommendations` (`#re-tbl`, `.empf-active-badge`)<br>• `1.5.4 Descriptions/Headings/Groups` (`.be-tbl`, `.tab-bar`)<br>• `1.5.5 Import previous` (`FKonvert`)<br>• `1.5.6 Anthropometry` (`#an-tbl`, `anthro-track`, Z-score badge, `TGrafikanthro`)<br>• `1.5.7 Hidden`. | • `#re-tbl`, `.be-tbl`, dan `#an-tbl` mengikuti token `--lf-sticky-*` solid.<br>• **Warna Semantik Native Dipertahankan (Sesuai Ground Truth):** badge `clAqua` `.empf-active-badge` (`#00ffff` / `#000000`), bar NCHS/WHO `.anthro-track` (`#F0F032`), berlian & nilai biru `.anthro-val-aqua` (`#87CEFA` / `#000000`), Z-score status (`#F0F032`, `#008000`, `#FEB325`, `#FF0000`), serta kanvas `TGrafikanthro` (`#ffffff` / `#000000`) tetap utuh agar kontras di kedua tema. | Aman (0 edit pada formula/logika). |
| **06. Menu Help** (`1.6.1`–`1.6.3`) | • `1.6.1 Contents (F1)` (`help_topics.js` 26 topik + TOC + Search)<br>• `1.6.2 Info / About` (`5.1.3`)<br>• `1.6.3 Hidden`. | `help_topics.js` sebelumnya sudah dibersihkan dari gaya inline terang; isi topik HTML otomatis mewarisi `--card`, `--text`, `--accent`, `--border`, dan `--surface-sub`. Hyperlink di `About` memakai `--accent` yang tetap jelas di Light maupun Dark. | Aman. |
| **07. Icon Toolbar** (`2.1`–`2.17`) | Seluruh 15 tombol ikon aktif (`New`, `Open`, `Save`, `Cut`, `Copy`, `Paste`, `Undo`, `Redo`, `Insert`, `Delete`, `Headings`, `Energy`, `Food Search`, `Nutrients`, `Anthro`, `Help`, `AutoSUM`, `History`) + **`2.11 Report [FROZEN]`** & **`2.12 Chart [FROZEN]`**. | Seluruh ikon di `ui/icons.js` memakai `stroke="currentColor"` (`fill="currentColor"` pada detail kecil). Ketika `--text` beralih ke `#111827` (Light), seluruh ikon otomatis tajam tanpa menyentuh `icons.js`. `#tb-history.active` & badge angka tetap terbaca jelas. | `2.11` & `2.12` **`[FROZEN]`** tetap tidak diubah handler-nya; hanya mewarisi CSS `.icon-btn`. |
| **08. Sub-Header & Display Options** (`3.1`–`3.9`) | • `3.1 Dropdown #rec-group` & label `.rec-static-label`<br>• `3.2 Portion`, `3.3 Days` stepper<br>• **`3.4 Print [FROZEN]`**<br>• `3.5 TA`, `3.6 A%`, `3.7 FA`, `3.8 MA` + `#analysis-pane`<br>• **`3.9 NC [FROZEN]`**<br>• Tombol biru `#btn-ai-toggle`. | • `color-scheme: light` membuat popup daftar `<option>` pada `#rec-group` ikut terang.<br>• `.display-options-box` memakai `--group-bg` (`#f8fafc`) & `--group-border`.<br>• `.disp-btn.active` & `#btn-ai-toggle` memakai `--accent` (`#0071e3`) dengan teks/ikon `#ffffff`.<br>• `#analysis-pane` kanan memakai `--card`, `--surface-header`, dan `--analysis-zebra-bg`.<br>• Mode **`NC`** (`3.9 [FROZEN]`) mewarisi `--surface-header`, `--card`, `--grid-*` secara pasif tanpa menyentuh `ui/grid.js`. | `3.4` & `3.9` **`[FROZEN]` = 0 baris perubahan**. |
| **09. Context Menu** (`4.1`–`4.4`) | Menu klik kanan `#context-menu`, submenu 24 Grup Pangan `#context-submenu` (`4.4`), `Portion sizes` (`4.1`), `Recipe composition` (`4.2` + `ListBox2` `5.1.4`), `Picture for food/recipe` (`4.3` + `TLM_bild` `5.2.3`). | `#context-menu`, `#context-submenu`, dan `#ctx-recipe-box` memakai `--card`, `--border-strong`, `--text`, hover `--accent`/`#fff`, serta `--popup-shadow`. | Aman (0 edit di `ui/grid.js`). |
| **10 & Ekstensi M1** | • `5.1`–`5.4` Overlays/Dialogs<br>• Sidebar `#history-pane` (*Unsaved File History*)<br>• Sidebar `#ai-chatbot-pane` (*AI Assistant* + Password Gate + Kartu HITL + Tabel Scroll + Pop-Out `⤢`)<br>• `#status-text` (`Select data folder...`). | • Memperbaiki status pill warning (`--warn` `#b45309`, `--warn-soft`, `--warn-border`).<br>• Memperbaiki seluruh badge/error/ok/code/quote AI yang sebelumnya dark-only (`#ffb4ae`, `#8ce9a3`, `#7cc4ff`, `rgba(0,0,0,0.34)`, `rgba(255,255,255,0.03)`) melalui token semantik baru di Bagian 3.2.D.<br>• Bubble pesan user (`--accent` + `#ffffff`) dan asisten (`--surface-sub` + `--text`) konsisten. | Aman (0 Zona Terlarang). |

---

## 5. Audit Hardcoded Colors & Blueprint Teknis Rencana Perubahan File

### 5.1 Hasil Audit Hardcoded Colors Saat Ini
1. **`ui/styles.css`** (`124` baris mengandung HEX/RGB/RGBA di luar `:root`):
   - **Perlu ditokenisasi (~25 baris):**
     - `.status-pill-attention` (baris 145–146)
     - `.analysis-item:nth-child(even)` (baris 681)
     - `.popup-menu`, `.modal-backdrop`, `.ns-modal`, `#po-listbox`, `#ctx-recipe-box` (baris 728, 772, 782, 1362, 1839, 2275)
     - `#lf-htbl .lf-sticky-edge` & `#gb-htbl .gb-sticky-edge` (baris 1115, 1229 -> pakai `--pg-sticky-shadow` / token shadow tipis)
     - `.ai-key-banner`, `.ai-bubble code`, `.ai-quote`, `.ai-table-scroll` sticky shadow, `.ai-table-modal-overlay`, `.ai-table-modal-dialog`, `.ai-code-block`, `.ai-math-block`, `.ai-msg-error`, `.ai-tool-activity`, `.ai-action-card.is-applied`, `.ai-action-status.*`, `.ai-action-note`, `.ai-cfg-feedback.*` (baris 2547–3304).
     - `.ai-toggle-btn:not(:disabled):hover` & `.ai-toggle-btn.active` (baris 2435–2444) dapat memakai warna biru yang tetap kontras atau token `--accent-hover`/`--accent-active` agar serasi dengan `--accent` (`#0a84ff` ↔ `#0071e3`).
   - **Sengaja dipertahankan (jangan diubah):**
     - Warna teks putih `#fff`/`#ffffff` di atas latar `--accent` (baris 389, 602, 748, 764, 953, 2157, 2254, 2413, 2431, 2996, 3194).
     - Warna semantik Native: `.bmi-track`/`.bmi-marker` (baris 1471–1480), `.empf-active-badge` `clAqua` `#00ffff`/`#000000` (baris 1626–1627), `.anthro-track`/`.anthro-diamond`/`.anthro-val-aqua` `#F0F032`/`#87CEFA`/`#000000` (baris 2025–2056).
     - `@media print` (baris 2224–2237): wajib memaksa kertas `#ffffff` & tinta `#000000`.
2. **`ui/modals.js`** (`46` baris) & **`ui/modals_extra.js`** (`51` baris):
   - Setelah diaudit, hampir seluruh warna *hardcoded* di kedua file tersebut adalah **warna kertas cetak (`#ffffff`/`#000000`)**, **warna semantik Native** (`Z-score`, `BMI track`, palet batang nutrien `TGrafikForm` / `TManalys`), atau **kanvas grafik `TGrafikanthro`** yang memang berlatar putih `#ffffff` dengan teks `#000000`.
   - **`0` perubahan wajib** pada `ui/modals.js` maupun `ui/modals_extra.js`.
3. **`ui/state.js`** (`1` baris: `#cccccc` pada fungsi export tabel HTML `tsvToHtmlTable` untuk clipboard Word — sengaja dipertahankan) & **`ui/ai_chatbot.js`** (`1` baris: entitas HTML `&#8201;` *thin space* bukan warna).

### 5.2 Ringkasan Perubahan Per File (Pada Fase Implementasi Nanti)
| File | Rencana Perubahan | Zona Terlarang? |
| :--- | :--- | :--- |
| **`ui/styles.css`** | Tambah `color-scheme: dark` + token baru di `:root`; tambah blok `:root[data-theme="light"] { ... }` lengkap; ganti hardcoded dark-only pada selector non-cetak & AI/status pill dengan token CSS baru. | **TIDAK** (blok grid & cetak tetap utuh secara layout/z-index). |
| **`ui/state.js`** | Tambah constant `UI_THEMES = ["dark", "light"]` (atau `["dark", "light", "system"]` sesuai Q1), `normalizeUiTheme(v)`, field `state.uiTheme: "dark"`, serta baca/tulis `uiTheme` di `loadPrefs()` & `savePrefs()`. | **TIDAK**. |
| **`ui/app.js`** | Tambah `applyUiTheme(theme, persist = true)` yang mengatur `document.documentElement.dataset.theme`, memanggil Tauri `getCurrentWindow().setTheme(...)` secara *fail-safe*, memperbarui `state.uiTheme` + `savePrefs()`, serta memicu `updateHeaderUI()`. Daftarkan `setTheme` & `getTheme` ke `setHeaderHandlers(...)`, dan panggil `applyUiTheme(state.uiTheme, false)` tepat setelah `loadPrefs()` sebelum `initHeaderUI()`. | **TIDAK**. |
| **`ui/header.js`** | Tambah item pilihan Theme di `getMenuItems("view")` (dengan tanda `✓` aktif); jika Q2 disetujui, tambah tombol cepat `#btn-theme-toggle` di sisi kanan menubar (`buildMenuBar()`) dan sinkronkan ikon/tooltipnya di `updateHeaderUI()`. | **TIDAK**. |
| **`src-tauri/capabilities/default.json`** | Tambah permission `"core:window:allow-set-theme"` di array `"permissions"`. | **TIDAK**. |

### 5.3 Konfirmasi Guardrail 6 Zona `[FROZEN — DO NOT TOUCH]`
Implementasi fitur tema ini dijamin **TIDAK menyentuh satu baris pun** kode pada:
1. **`1.3.2` / `2.11` Report** (`openPrintoutModal(false)` di `ui/modals.js`).
2. **`3.4` Display options — Print** (`btn-print-box` & `openPrintoutModal(true)`).
3. **`5.1.2` RTF Viewer/Editor** (`openRtfPreviewModal`, `renderRtfPreviewHtml`, `buildWordTabHtml`).
4. **Worksheet Main** (`ui/grid.js` & `ui/index.html` — `0` diff!).
5. **Diagram (`1.3.4` / `2.12` / `5.2.9`)** (`openChartModal` di `ui/modals.js`).
6. **`3.9 [NC]`** (mekanisme & logika kolom `NC` maupun rumus kalkulasi zat gizi di `core.rs`).

---

## 6. Acceptance Criteria & Rencana Uji Manual

### Kriteria Penerimaan Teknis
1. `git diff` pada **6 Zona `[FROZEN]`** (`ui/grid.js`, `ui/index.html`, `openPrintoutModal`, `openRtfPreviewModal`, `openChartModal`, logika `3.9 [NC]`, dan `src-tauri/src/core.rs`) bernilai **0 baris perubahan**.
2. `node --check` pada seluruh `ui/*.js` lulus tanpa error, dan `cargo check --manifest-path src-tauri/Cargo.toml --all-targets` lulus tanpa error.
3. Tidak ada berkas/kolom *sticky* (Grid utama, `NC`, `#lf-htbl`, `#gb-htbl`, `#re-tbl`, `.be-tbl`, `#an-tbl`, `.ai-table-scroll`) yang tembus pandang (*bleed-through*) saat digulir horizontal maupun vertikal di kedua tema.
4. Dropdown `<select id="rec-group">` dan seluruh input/select di Windows WebView2 & macOS WKWebView merender popup terang di Light Mode dan gelap di Dark Mode (`color-scheme` sinkron).
5. Preferensi tema bertahan di `localStorage["nsm1_prefs"]` saat aplikasi ditutup dan dibuka kembali, tanpa kilatan tema salah (anti-FOUC) sebelum header/grid dirender.
6. `@media print` & pratinjau Report/RTF tetap mencetak di atas kertas putih `#ffffff` dengan teks hitam `#000000` meskipun aplikasi sedang berada di Dark Mode maupun Light Mode.

### Ringkasan Uji Visual Lintas Aspek `01`–`09` + Ekstensi M1
- **Aspek 01–02 (`File` & `Edit`):** Buka menu `File`, `View`, `Edit` -> cek latar dropdown, highlight hover biru, shortcut kanan redup namun terbaca, dialog `Confirm` & `Headings...` kontras.
- **Aspek 03 (`Calculations`):** Buka `Energy requirement` (`Ctrl+E`), `Deficit` (`Ctrl+D`), `Food group distribution`, `Sorting` (cek teks label SVG), serta `Print`/`Report`/`Diagram` (pastikan hasil kertas tetap terbaca dan zona beku utuh).
- **Aspek 04–05 (`Food` & `Extras`):** Buka `Modify food DB` (`#lf-htbl`), `Include more foods` (`#gb-htbl`), `Change portion sizes` (`.pg-tbl` + floating listbox), `Recommendations` (`#re-tbl` + badge `clAqua`), `Anthropometry` (`#an-tbl` + Z-score + `TGrafikanthro`) -> gulir ke kanan & bawah, pastikan kolom sticky tetap solid menutup teks di bawahnya.
- **Aspek 06–09 (`Help`, `Toolbar`, `Display Options`, `Context Menu`):** Buka `F1` Help, periksa seluruh ikon toolbar + sub-header `rec-group` dropdown + panel kanan `TA`/`A%`/`FA`/`MA` + `NC`, klik kanan sel makanan untuk menu konteks & submenu 24 Grup Pangan.
- **Ekstensi M1 (`History`, `AI Assistant`, `Status Pill`):** Periksa banner status kuning/amber saat dataset belum dipilih, buka sidebar *Unsaved File History*, buka sidebar *AI Assistant* (kirim pesan berisi tabel + kode + quote + kartu Konfirmasi Terapkan/Batal + tombol Pop-Out `⤢`, serta buka modal Pengaturan AI) di kedua tema **Dark** dan **Light**.

---

## 7. Keputusan Desain yang Disetujui User

Ketiga keputusan perancangan telah dikonfirmasi User dan diterapkan langsung:

1. **Q1 — Pilihan Mode Tema (`3 Mode`):** Mendukung **`Dark Mode`**, **`Light Mode`**, dan **`Follow System`** dengan default awal `dark` (`state.uiTheme = "dark"`).
2. **Q2 — Lokasi Kontrol (`Menu View`):** Kontrol tema ditempatkan khusus di menu **`View → Theme`** (`Theme: Dark Mode`, `Theme: Light Mode`, `Theme: Follow System`), tanpa tombol ikon cepat di menubar.
3. **Q3 — Kertas Cetak & Warna Semantik Native (`Strict Native White / Semantic`):** Pratinjau cetak (`Report`/`Print`/`RTF`) selalu berlatar putih `#ffffff` dengan teks hitam `#000000`, dan seluruh warna semantik Native (`TGrafikanthro`, `BMI Track`, `Z-score`, `clAqua`, palet batang nutrien) dipertahankan persis Native tanpa varian gelap.
