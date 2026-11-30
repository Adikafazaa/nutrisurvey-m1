# AGENTS.md — Panduan Operasional Multi-Agent `nutrisurvey-m1`

Dokumen ini adalah sumber aturan tunggal (*Single Source of Truth*) bagi seluruh AI coding agents yang bekerja di repositori **`nutrisurvey-m1`** (Tauri + JavaScript + Rust). Seluruh node wajib mematuhi isi dokumen ini tanpa pengecualian.

---

## 1. Profil & Target Proyek
- **Stack:** Tauri + JavaScript (`ui/`) + Rust (`src-tauri/`).
- **Target Utama:** Porting NutriSurvey Native (Delphi) dengan **paritas 1:1** secara UI/UX, mekanisme, dan kalkulasi.
- **Sumber Kebenaran Native (Read-Only):**
  - Folder `NUTRISURVEY-RE` (`decompiled_app_all.c`, `disasm_app_all.asm`, DFM, `sprache.dat`).
  - Dokumen `NUTRISURVEY_1TO1_RECREATION_SPEC.md`.
- **Prinsip Eksekusi:** **Strict 1:1 Native — Zero Improvisation (`0 [INVENTION]`)**. Dilarang menambah elemen UI, teks, gaya, atau logika di luar spesifikasi Native kecuali disetujui eksplisit oleh User.

---

## 2. Guardrail Mutlak — 6 Zona Terlarang (`[FROZEN — DO NOT TOUCH]`)
Dilarang keras menyentuh, memodifikasi, atau merefaktor area berikut di node mana pun:
1. **`1.3.2` / `2.11 Report`** (`Printout of the current food record`).
2. **`3.4 Display options — Print`**.
3. **`5.1.2 RTF Viewer/Editor`** *(fitur lain yang menghasilkan laporan RTF HANYA boleh menyusun payload/string RTF khusus fiturnya sendiri; dilarang menyentuh kode inti RTF Viewer/Editor)*.
4. **Worksheet Main (`ui/grid.js` & `ui/index.html` — Row/Column/Cells, layout, rendering, CSS)**.
5. **Diagram (`1.3.4` / `2.12` / `5.2.9` — `openChartModal` di `ui/modals.js`)** *(sub-modal grafik lain seperti `TGrafikFormG` pada `1.3.1` atau `openMultiDiagramModal` pada `1.3.3` di `ui/modals_extra.js` harus terisolasi dan tidak boleh menyentuh `openChartModal`)*.
6. **`3.9 [NC]`**.

---

## 3. Hierarki Keputusan, Larangan Keras, & Deferred Backlog

### Hierarki Keputusan (Urutan Prioritas)
1. **Keamanan 6 Zona Terlarang** *(mutlak)*.
2. **Anti Data-Loss** *(pilih opsi lebih aman jika Native memiliki celah kehilangan data)*.
3. **Paritas 1:1 Native** *(ikuti `NUTRISURVEY-RE` & rebranding title bar `"NutriSurvey - <path>"` tanpa `"for Windows"`)*.
4. **Konsistensi M1** *(selaraskan pola UX minor dengan fitur yang sudah `[DONE]`)*.

### Larangan Build & Commit
- **Release Build/Bundle:** Dilarang keras menjalankan compile/build rilis penuh (`cargo build --release` / `tauri build`) di node mana pun.
- **Pengecualian Terkontrol (`cargo run`):** Hanya worktree **`uji-coba-fitur-debugging`** pada **Fase 3 (Live GUI QA)** yang diizinkan menjalankan **`cargo run`** di terminal yang terlihat langsung di monitor untuk membuka, me-reload, dan menutup aplikasi saat pengujian.
- **Git Commit:** Dilarang menjalankan `git commit` di node mana pun sebelum persetujuan eksplisit dari User.

### Deferred Backlog (JANGAN Disentuh Sekarang)
- `Double-click kolom Food` (`ui/grid.js`, tunggu post-freeze).
- Label `DGE` / `DGE2000` (tunggu giliran audit `3.1` / `3.2`).

---

## 4. Topologi 3-Node & Pembagian Peran

| Node / Worktree | Runtime / Model | Peran Utama | Aturan Khusus |
| :--- | :--- | :--- | :--- |
| **`main`** | Antigravity (`agy` — Effort `medium`) | **Lead Orchestrator, Forensic Auditor, & Final Reviewer** | Minta User naikkan effort ke `high` jika bertemu fitur/disassembly kompleks. Mengatur *handover*, menjawab pertanyaan teknis Fase 2, dan memeriksa paritas akhir 1:1. |
| **`debugging-features`** | OpenCode (DeepSeek V4.1 Flash 1017 OpenRouter — Max) | **Strict 1:1 Builder / Executor** | Menulis kode **100% identik dan konsisten** dengan Blueprint & `NUTRISURVEY-RE`. **0 improvisasi**. Wajib `node --check` + `/ponytail-review`. |
| **`uji-coba-fitur-debugging`** | OpenCode (DeepSeek V4.1 Flash OpenRouter — Max) | **Read-Only Live GUI QA Sandbox** | **Dilarang mengedit kode sumber.** Wajib menggunakan `/orca-computer-use` untuk menguji aplikasi secara *live* di monitor, menjalankan `cargo run` di terminal yang terlihat (buka, reload, tutup), mengeksekusi skenario uji secara akurat tanpa improvisasi, lalu mengirim *verdict* resmi (`PASS`/`FAIL`) ke `main`. |

---

## 5. Matriks Sintaks Skill & Command (Antigravity vs OpenCode)

| Kebutuhan Aksi | Antigravity (`main`) | OpenCode (`debugging-features` & `uji-coba-fitur-debugging`) |
| :--- | :--- | :--- |
| **Orkestrasi 3-Node** | `/orchestration` | — |
| **Prompt kerja biasa** | `/ponytail:ponytail` *(atau prompt biasa)* | **Tanpa prefix** *(plugin `ponytail` sudah aktif otomatis di level `full`)* |
| **Muat skill eksplisit (one-shot)** | `/ponytail:ponytail` | **`@ponytail <prompt>`** *(berlaku 1 pesan saja)* |
| **Ubah level mode (persisten)** | — | **`/ponytail lite`** / **`/ponytail`** (`full`) / **`/ponytail ultra`** / **`/ponytail off`** |
| **Audit forensik / repo** | **`/ponytail:ponytail-audit`** | **`/ponytail-audit`** *(atau `@ponytail-audit`)* |
| **Review perubahan kode** | **`/ponytail:ponytail-review`** | **`/ponytail-review`** *(atau `@ponytail-review`)* |
| **Reverse engineering** | `/reverse-engineer-anything` | `/rea:investigate_feature`, `/rea:verify_reconstruction` |
| **Live GUI Testing** | — | **`/orca-computer-use`** *(khusus `uji-coba-fitur-debugging`)* |
| **Memori & Konteks** | `/learn`, `/compact` | Segarkan/kompaksi sesi worktree saat padat |

### Protokol Dispatch OpenCode (Wajib di `main`)
- **Anti-Idle Dispatch:** Jika pengiriman prompt ke OpenCode mengembalikan `injected: false`, segera cek terminal worktree terkait dan lakukan *re-inject* atau *spawn* sesi baru.
- **Zero-Bloat Handover:** Kirim hanya konteks, path file, potongan blueprint, dan kriteria yang dibutuhkan untuk tugas aktif.

---

## 6. Standar Blueprint 7 Bagian Baku
Setiap fitur wajib memiliki 1 file blueprint di `docs/debug-plans/<folder-menu>/<kode_fitur>.md` dengan tepat **7 bagian baku**:
1. **Identitas Fitur**
2. **Spesifikasi Ground Truth Native (`NUTRISURVEY-RE`)**
3. **Forensic Diff (`[OMISSION]` / `[INVENTION]` / `[MUTATION]`)**
4. **Ringkasan 3 Aspek (UI/UX, Logika/Kalkulasi, Data/State)**
5. **Blueprint Fix Teknis + Konfirmasi Guardrail 6 Zona Terlarang**
6. **Acceptance Criteria**
7. **Pertanyaan Ambiguitas**

---

## 7. Alur Kerja 4 Fase & Aturan Eskalasi Pertanyaan

### Alur Kerja per Fitur
1. **FASE 1 — Audit Forensik (`main` — STRICT DESIGN-ONLY):**
   - Jalankan `/ponytail:ponytail-audit` dan tulis blueprint 7 bagian baku.
   - **STOP & TUNGGU USER:** Tampilkan Forensic Diff & Bagian 7. Dilarang *dispatch* ke `debugging-features` sebelum User menyetujui blueprint dan menjawab Bagian 7.
2. **FASE 2 — Eksekusi Strict 1:1 (`debugging-features`):**
   - `main` mengubah status fitur ke `[IN_PROGRESS]` di `docs/debug-plans/README.md` & file blueprint, lalu mengirim *Zero-Bloat Handover*.
   - `debugging-features` menerapkan perubahan 100% sesuai blueprint (0 improvisasi), menjalankan `node --check` pada file JS yang diubah, lalu menutup dengan `/ponytail-review`.
   - `main` mereview diff awal sebelum melanjutkan ke Fase 3.
3. **FASE 3 — Live GUI QA (`uji-coba-fitur-debugging`):**
   - `main` menyinkronkan perubahan ke worktree QA dan mengirim skenario uji eksak dari Bagian 6 blueprint.
   - `uji-coba-fitur-debugging` menjalankan `/orca-computer-use` + `cargo run` di terminal yang terlihat di monitor, menguji seluruh skenario secara presisi tanpa improvisasi, menutup aplikasi dengan bersih, lalu mengirim **verdict resmi (`PASS`/`FAIL`)** beserta bukti observasi ke `main`.
4. **FASE 4 — Verifikasi Akhir & Commit (`main`):**
   - `main` memverifikasi *verdict* QA, mencocokkan paritas 1:1 akhir, memastikan 0 sentuhan pada 6 Zona Terlarang, dan menjalankan `/ponytail:ponytail-review`.
   - **STOP & LAPORKAN KE USER:** Tunggu persetujuan eksplisit User sebelum mengubah status ke `[DONE]` dan menjalankan `git commit`.

### Aturan Eskalasi Pertanyaan (`debugging-features` → `main` → User)
- **Keputusan Otonom `main`:** Jika `debugging-features` mengajukan pertanyaan teknis/implementasi di Fase 2 yang jawabannya sudah jelas mengacu pada Blueprint, `NUTRISURVEY-RE`, atau Hierarki Keputusan, **`main` wajib menjawab dan memutuskan langsung secara otonom** tanpa mengganggu User.
- **Eskalasi Wajib ke User:** `main` HANYA boleh mengeskalasi ke User jika muncul:
  1. Bagian 7 Blueprint (Pertanyaan Ambiguitas) di akhir Fase 1.
  2. Potensi konflik terhadap **6 Zona Terlarang (`[FROZEN — DO NOT TOUCH]`)** atau risiko *data-loss*.
  3. Ambiguitas baru di tengah Fase 2 yang benar-benar tidak ditemukan buktinya di `NUTRISURVEY-RE`.

---

## 8. Otomatisasi Memori & Konteks (`/learn` → `/compact`)
- **Jadwal Otomatis:** Setiap **2–4 fitur selesai** (berstatus `[DONE]` dan sudah di-commit), **`main`** wajib menjalankan siklus pemeliharaan konteks sebelum memulai audit fitur berikutnya.
- **Urutan Eksekusi Mutlak:**
  1. Jalankan **`/learn`** terlebih dahulu untuk menyimpan pola forensik, guardrail, dan temuan QA ke memori.
  2. Setelah `/learn` selesai, langsung jalankan **`/compact`** untuk meringkas konteks agar tetap tajam.
- **Batas Aman:** Dilarang menjalankan `/learn` atau `/compact` di tengah Fase 1–4. Lakukan penyegaran sesi worktree OpenCode pada siklus yang sama jika konteks worktree sudah padat.