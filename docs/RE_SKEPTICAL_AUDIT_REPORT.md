# Skeptical Completeness, Anti-Truncation & Binary Verification Audit Report

**Tanggal Audit:** 2026-11-26  
**Target Native:** `D:\KULIAH-2\SAYANGG\NUTRISURVEY` (`nutrisurvey.exe` -> `10-unpacked/nutrisurvey.unpacked.exe`, 2.022.400 byte)  
**Target Artefak RE:** `D:\KULIAH-2\SAYANGG\NUTRISURVEY-RE`  
**Target Implementasi Port:** `D:\KULIAH-2\SAYANGG\nutrisurvey-m1` *(tidak di-compile/build/bundle sesuai batasan mutlak)*

---

## 1. Ringkasan Eksekutif

Audit skeptis menyeluruh (*line-by-line & binary-to-text*) telah dijalankan terhadap seluruh artefak di `D:\KULIAH-2\SAYANGG\NUTRISURVEY-RE` serta dibandingkan langsung dengan seluruh 34 file sumber di `D:\KULIAH-2\SAYANGG\NUTRISURVEY` dan biner `nutrisurvey.unpacked.exe`.

Hasil pemeriksaan awal menemukan beberapa artefak RE dari sesi terdahulu yang bersifat **parsial, salah offset, kosong, atau hanya sampel** (seperti `20-idr/` yang kosong, `notes/all_dfms.txt` yang hanya berisi 43/44 form tanpa koordinat/event, `notes/dfm_coords_*` yang hanya 26/44 form dengan 4 `NonexNone`, cakupan dekompilasi awal hanya 16 fungsi dari 6.706 fungsi biner, serta kekeliruan pelabelan byte padding `0x483` vs `float32 kitchen_waste_pct` di `0x47E` pada `bls.dat`).

Seluruh celah tersebut telah ditutup tuntas **tanpa pemotongan (`0` token `omitted`/`truncated`/`TODO`/`stub`/`unimplemented`)**, meliputi ekstraksi 100% dari **44 form DFM `TPF0`**, **320 Delphi 5 VMT**, **46 `RT_RCDATA`** + seluruh `RT_STRING`/`RT_BITMAP`/`RT_CURSOR`/`RT_ICON`/`PACKAGEINFO`/`DVCLAL`, dekompilasi penuh **6.706 / 6.706 fungsi (`100%`)** termasuk **474 / 474 handler event DFM aktif (`100%`)**, disassembly penuh `.text` aplikasi, pembuktian rumus & konstanta x87 untuk 5 domain kalkulasi utama, serta parser & hasil dekoding lengkap seluruh file data non-kosong di `NUTRISURVEY`. Audit juga mengungkap beberapa bug/gap nyata pada `nutrisurvey-m1` yang dicatat rinci di Bagian 5.

---

## 2. Daftar File Existing yang Ditemukan Parsial / Stub / Salah & Perbaikannya

| Artefak di `NUTRISURVEY-RE` | Temuan Audit Awal (Sebelum Perbaikan) | Perbaikan & Verifikasi Post-Audit |
|---|---|---|
| `20-idr/` | Kosong (`0` file). | Terisi lengkap oleh [extract_delphi_and_resources.py](file:///D:/KULIAH-2/SAYANGG/NUTRISURVEY-RE/20-idr/extract_delphi_and_resources.py), [gen_delphi_symbols.py](file:///D:/KULIAH-2/SAYANGG/NUTRISURVEY-RE/20-idr/gen_delphi_symbols.py), [regen_dfm_notes.py](file:///D:/KULIAH-2/SAYANGG/NUTRISURVEY-RE/20-idr/regen_dfm_notes.py): 44 file `.dfm` penuh di `20-idr/forms/`, [delphi_vmt_rtti.json](file:///D:/KULIAH-2/SAYANGG/NUTRISURVEY-RE/20-idr/delphi_vmt_rtti.json) (417.273 B), [delphi_symbols.csv](file:///D:/KULIAH-2/SAYANGG/NUTRISURVEY-RE/20-idr/delphi_symbols.csv) (105.354 B), [event_handler_map.csv](file:///D:/KULIAH-2/SAYANGG/NUTRISURVEY-RE/20-idr/event_handler_map.csv) (77.275 B), [forms_inventory.json](file:///D:/KULIAH-2/SAYANGG/NUTRISURVEY-RE/20-idr/forms_inventory.json), `pe_resources/`, dan 14 JSON di `decoded_data/`. |
| `notes/all_dfms.txt` | Hanya 43/44 form (`TMain` hilang), tanpa koordinat dan `0/769` event. | Diperbarui penuh: **44 form**, seluruh kontrol + koordinat + **769 `On*` events**, **0 `NonexNone`** (105.168 B, 1.519 baris). |
| `notes/dfm_coords_sample.txt` & `notes/dfm_coords_rest.txt` | Total hanya 26/44 form (18 form hilang), 4 form tercatat `NonexNone` karena mengabaikan `ClientWidth`/`ClientHeight`, tanpa event. | Diperbarui penuh (`10` + `34` = **44 form**, `165` + `604` = **769 `On*`**, `0` `NonexNone`) plus file gabungan [dfm_coords_all.txt](file:///D:/KULIAH-2/SAYANGG/NUTRISURVEY-RE/notes/dfm_coords_all.txt). |
| `notes/tmain_dfm.txt` | Hanya 155 baris ringkas; kehilangan 10 event non-`OnClick` (`Main.OnActivate/OnClose/OnCreate/OnKeyDown/OnKeyPress`, `StringGrid1.OnDblClick/OnKeyDown`, `ComboBox1.OnChange`, `Edit1.OnChange`, `PopupMenu1.OnPopup`). | Diperbarui menjadi dump DFM `TMain` utuh (`54.325` B, `1.905` baris, **`129` `On*` events lengkap**). |
| `notes/re-findings.md` | Salah menyebut `"45 form DFM (TPF0)"` (faktanya 44 `TPF0` + `DVCLAL` + `PACKAGEINFO`), salah melabeli `bls.dat` offset `0x47E` sebagai `price_or_extra`, dan belum mendokumentasikan `ant_new.dat`, `Naehrstoff_Erhaltung.dat`, `rezepte.dat`, maupun konstanta BMR/LMS/resep. | Ditulis ulang utuh berdasarkan bukti biner dan disassembly ([re-findings.md](file:///D:/KULIAH-2/SAYANGG/NUTRISURVEY-RE/notes/re-findings.md)), mengoreksi `44` `TPF0`, `0x47E = kitchen_waste_pct` (`Single`), `0x483 = 1-byte alignment padding`, dan seluruh jawaban `Q1..Q7`. |
| `40-patterns/bls.hexpat` | Melabeli offset `0x47E` sebagai `price_or_extra`. | Dikoreksi menjadi `float kitchen_waste_pct` (`0x47E..0x481`) dan `u8 _pad_end` (`0x483`) dengan rujukan alamat `TPortionen` `0x005006a9` & `TLebensmittel` `0x00507ba1`; dilengkapi [ant_new.hexpat](file:///D:/KULIAH-2/SAYANGG/NUTRISURVEY-RE/40-patterns/ant_new.hexpat) dan [winebis_ini.hexpat](file:///D:/KULIAH-2/SAYANGG/NUTRISURVEY-RE/40-patterns/winebis_ini.hexpat). |
| `notes/decompiled_core.c` & `notes/decompiled_calc.c` | Awalnya hanya memuat 16 fungsi; `DumpNutriFuncs2.java` kehilangan 3 alamat (`0x518c49`, `0x50e998`, `0x501ccf`) serta tercampur fungsi placeholder `0x00575cb0`. | Dihidrasi ulang via [HydrateAndExportAll.java](file:///D:/KULIAH-2/SAYANGG/NUTRISURVEY-RE/notes/HydrateAndExportAll.java) & [CleanAndRedumpCalc.java](file:///D:/KULIAH-2/SAYANGG/NUTRISURVEY-RE/notes/CleanAndRedumpCalc.java) (menghapus fungsi palsu `0x00575cb0`), dilengkapi ekspor penuh seluruh aplikasi & RTL/VCL di `notes/decompiled_app_all.c`, `notes/decompiled_rtl_vcl_all.c`, `notes/disasm_app_all.asm`, `notes/functions_index.csv`, dan `notes/formulas_disassembly_proof.md`. |
| `50-parsers/nutrisurvey_parser.py` | Hanya mem-parsing `sprache.dat` (sebagian), `bls.dat`, `*.rcd`, dan baris makanan `diet.epl` (mengabaikan footer & seluruh `.dat`/`.ini` lain). | Diperluas penuh (21.282 B) untuk men-decode seluruh format live `NUTRISURVEY` (`bls.dat`, `sprache.dat`, `*.rcd`, `ant_new.dat`, `Naehrstoff_Erhaltung.dat`, `rezepte.dat`, `DECKUNG.DAT`, `foodfreq.dat`, `gruppen.dat`, `intervie.dat`, `anthro_data.dat`, `winebis.ini`, `zwischen.dat`, `*.epl` + footer). |
| `60-golden/diet_epl_golden.txt` | Baris energi `[0]` tertulis satuan `1257.5 kJ` padahal nilai `1257.5` adalah `kcal` (`Unit: kcal` pada header baris 2 & `diet_epl_golden.json`). | Dikoreksi menjadi `1257.5 kcal` agar konsisten 100% dengan `diet_epl_golden.json` dan UI native. *(Catatan: `test_roundtrip.epl` sudah memuat 2 baris footer `a 1 ...` & baris tanggal.)* |

---

## 3. Inventaris 100% File di `D:\KULIAH-2\SAYANGG\NUTRISURVEY` (34 File) vs `D:\KULIAH-2\SAYANGG\NUTRISURVEY-RE`

### 3.1 Seluruh File Sumber di `NUTRISURVEY`

| # | File Relatif di `NUTRISURVEY` | Ukuran (B) | SHA-256 (16 hex) | Status vs `00-original` | Artefak Dekoding / Ekstraksi di `NUTRISURVEY-RE` |
|---:|---|---:|---|---|---|
| 1 | `ant_new.dat` | 25.664 | `71ec931b390954e4` | Cocok (Identik) | `40-patterns/ant_new.hexpat`, `20-idr/decoded_data/ant_new_summary.json` (10 tabel CDC LMS, 1.604 baris) |
| 2 | `anthro_data.bak` | 338 | `7d2b29b06e3d3ec9` | Hanya di folder live | Identik ukuran & skema dengan `00-original/anthro_data.dat` (parser `parse_anthro_data` di `50-parsers/nutrisurvey_parser.py`) |
| 3 | `anthro_data.dat` | 340 | `ce0fa4e606022d26` | Dimodifikasi di live (`/` date & `f`) | `20-idr/decoded_data/anthro_data_decoded.json` (header `dmy`, 2 anak) |
| 4 | `ausbeute.dat` | 0 | `e3b0c44298fc1c14` | Cocok (0 byte) | Terinventarisasi kosong (0 byte) |
| 5 | `bls.dat` | 1.231.140 | `3f1ff0b398aafb69` | Cocok (Identik) | `40-patterns/bls.hexpat`, `50-parsers/nutrisurvey_parser.py` (1.065 record × 1.156 B) |
| 6 | `DECKUNG.DAT` | 1.376 | `2babffae280d57e8` | Cocok (Identik) | `20-idr/decoded_data/deckung_decoded.json` (17 kelompok nutrien) |
| 7 | `dge.rcd` | 21.054 | `c29df25826777bda` | Cocok (Identik) | `40-patterns/rcd.hexpat`, `50-parsers/nutrisurvey_parser.py` (22 grup × 957 B) |
| 8 | `dge2000.rcd` | 21.054 | `c45e115b259ce4e1` | Cocok (Identik) | `40-patterns/rcd.hexpat`, `50-parsers/nutrisurvey_parser.py` (22 grup × 957 B) |
| 9 | `diet.epl` | 1.436 | `1c3950081d6a9c0d` | Dimodifikasi di live (orig 1.391 B) | `20-idr/decoded_data/diet_epl_decoded.json` (30 item, 2 footer), `60-golden/diet_epl_golden.*` |
| 10 | `docs/01-analisis-reverse-engineering.md` | 7.414 | `da02689a1c5a5430` | Dokumen catatan di live | Dijawab tuntas (Q1..Q7) di `notes/re-findings.md` |
| 11 | `docs/02-environment-dan-tools-re.md` | 4.644 | `be8d464e40d85500` | Dokumen catatan di live | Lingkungan & tools tersimpan di `NUTRISURVEY-RE/tools/` |
| 12 | `docs/03-perancangan-porting-arm64.md` | 5.363 | `780837fa2a5d2bc5` | Dokumen catatan di live | Terinventarisasi sebagai referensi arsitektur |
| 13 | `docs/README.md` | 1.247 | `0116f35ba7e7bc54` | Dokumen catatan di live | Terinventarisasi |
| 14 | `excel.txt` | 14.734 | `9f15cf4b282b7181` | Hanya di folder live | `20-idr/decoded_data/excel_rtf_dot_summary.json` (tab-separated export) |
| 15 | `fao-who.rcd` | 16.269 | `3c6f42cd5a15a2e0` | Cocok (Identik) | `40-patterns/rcd.hexpat`, `50-parsers/nutrisurvey_parser.py` (17 grup × 957 B) |
| 16 | `foodfreq.dat` | 5.069 | `e1186388c026b703` | Cocok (Identik) | `20-idr/decoded_data/foodfreq_decoded.json` (128 entri `.epl`-compatible FFQ) |
| 17 | `gruppen.dat` | 6.278 | `ceeb1c73271c7f8c` | Cocok (Identik) | `20-idr/decoded_data/gruppen_decoded.json` (230 subkelompok) |
| 18 | `help.chm` | 36.729 | `6b789ad6b89fdf68` | Cocok (Identik) | Didekompilasi utuh ke `notes/help_html/` (**28 file** `.html`, `.hhc`, `.hhk`) |
| 19 | `INSTALL.LOG` | 2.362 | `35c6162d234a5071` | Cocok (Identik) | Log teks instalasi terinventarisasi utuh |
| 20 | `intervie.dat` | 54.155 | `bf97a943e811cc47` | Cocok (Identik) | `20-idr/decoded_data/intervie_decoded.json` (1.452 entri hierarkis) |
| 21 | `lm_info.dat` | 0 | `e3b0c44298fc1c14` | Cocok (0 byte) | Terinventarisasi kosong (0 byte) |
| 22 | `Naehrstoff_Erhaltung.dat` | 12.384 | `5756ef920e84ccd9` | Cocok (Identik) | `20-idr/decoded_data/retention_decoded.json` (14 metode × 225 baris) |
| 23 | `noname.epl` | 5.069 | `e1186388c026b703` | Hanya di folder live (identik `foodfreq.dat`) | `20-idr/decoded_data/noname_epl_decoded.json` (128 entri) |
| 24 | `noname.rtf` | 1.959 | `13bb44ee33e770b1` | Hanya di folder live | `20-idr/decoded_data/excel_rtf_dot_summary.json` (RTF output report) |
| 25 | `nutrisurvey.exe` | 620.032 | `83e33a22200e8d33` | Cocok (Identik) | Unpacked `10-unpacked/nutrisurvey.unpacked.exe` (2.022.400 B), `20-idr/`, `30-ghidra/`, `notes/` |
| 26 | `rda.rcd` | 17.226 | `09505993c0e44f9d` | Cocok (Identik) | `40-patterns/rcd.hexpat`, `50-parsers/nutrisurvey_parser.py` (18 grup × 957 B) |
| 27 | `readme.txt` | 390 | `218d4b4a85802dbf` | Cocok (Identik) | Teks readme terinventarisasi utuh |
| 28 | `rezepte.dat` | 38.535 | `7e92f03491946efc` | Cocok (Identik) | `20-idr/decoded_data/rezepte_decoded.json` (161 resep) |
| 29 | `sprache.dat` | 36.210 | `f9f6c8bf399f0a12` | Cocok (Identik konten) | `20-idr/decoded_data/sprache_decoded.json` (224 nutrien, 131 satuan porsi) |
| 30 | `sprache.org` | 36.210 | `f9f6c8bf399f0a12` | Cocok (Identik) | Backup identik `sprache.dat` |
| 31 | `template.dot` | 19.968 | `cb804eb1fe61c042` | Cocok (Identik) | `20-idr/decoded_data/excel_rtf_dot_summary.json` (OLE2 Word 97 template) |
| 32 | `winebis.ini` | 8.910 | `a8e2a3f9d16e8b25` | Hanya di folder live | `40-patterns/winebis_ini.hexpat`, `20-idr/decoded_data/winebis_ini_decoded.json` (2 × 4.455 B) |
| 33 | `zwischen.dat` | 70 | `12c4295973ca68b2` | Hanya di folder live | `20-idr/decoded_data/zwischen_decoded.json` (meal labels `Zwischenmahlzeit`) |
| 34 | `~$noname.rtf` | 162 | `4e3470613c98a7a2` | Lock file sementara MS Word | File lock sementara MS Office saat `noname.rtf` terbuka |

> **Catatan Aset Eksternal & PE Resources:**
> - **`anthro_who2005.dat`** (`13.546 × 24` byte = `325.104` B) direferensikan oleh loader startup di `0x004985fd..0x00498645`, namun tidak disertakan baik di `D:\KULIAH-2\SAYANGG\NUTRISURVEY` maupun `00-original`.
> - **Seluruh PE Resources `nutrisurvey.unpacked.exe`** telah diekstrak ke `20-idr/pe_resources/` & `20-idr/forms/`: `44` form `TPF0` + `PACKAGEINFO.txt` (109 unit) + `DVCLAL.txt` + `rt_strings.json`/`.txt` (**279** string di 18 blok) + **28** `.bmp` + **7** `.cur` + **1** `MAINICON.ico` (`resources_summary.json`).

---

## 4. Metrik Cakupan Dekompilasi, DFM, & Pembuktian Rumus

| Kategori Metrik | Target di Biner (`nutrisurvey.unpacked.exe`) | Terdekompilasi / Terekstrak | Cakupan | Marker Truncation/Fail |
|---|---:|---:|---:|---:|
| **Fungsi total Ghidra (`notes/functions_index.csv`)** | 6.706 | 6.706 | **100,0%** | `decompile_fail = 0` |
| **Fungsi aplikasi `VA >= 0x487000`** | 2.155 | 2.155 (`decompiled_app_all.c`, 5,97 MB + `disasm_app_all.asm`, 12,57 MB) | **100,0%** | `0` gagal, `0` stub/omitted |
| **Fungsi RTL/VCL `VA < 0x487000`** | 4.551 | 4.551 (`decompiled_rtl_vcl_all.c`, 3,61 MB) | **100,0%** | `0` gagal, `0` stub/omitted |
| **Form DFM `TPF0`** | 44 form (1.475 kontrol, 12.672 properti) | 44/44 form (`20-idr/forms/`, `all_dfms.txt`, `dfm_coords_all.txt`) | **100,0%** | `0` `NonexNone` |
| **DFM Event Binding (`On*`)** | 769 total (`753` aktif di 42 form; `16` pada 2 form dead/smart-linked: `TLP_FORM` 11, `TSERIENBRIEF` 5) | `474 / 474` alamat handler unik aktif (`is_dfm_event = true`) | **100,0%** (aktif) | `0` handler aktif terlewat |
| **Delphi 5 RTTI VMT & UnitInitTable** | 320 VMT (577 published methods), 109 unit (217 Init/Fin) | 320/320 VMT, 109/109 unit (`20-idr/delphi_vmt_rtti.*`) | **100,0%** | Lengkap |
| **5 Domain Rumus Kalkulasi Krusial** | BMR/PAL, Banker rounding & 12/30/58, Resep/Retensi, Porsi (`daily`/`weekly`/`monthly`), LMS Antropometri | Disassembly + konstanta x87 lengkap (`notes/formulas_disassembly_proof.md`, 2.797 baris) | **100,0%** | Terverifikasi byte-exact |

---

## 5. Verifikasi Dampak terhadap `D:\KULIAH-2\SAYANGG\nutrisurvey-m1`

Perbandingan hasil ekstraksi penuh Fase 2 terhadap kode sumber `D:\KULIAH-2\SAYANGG\nutrisurvey-m1` menunjukkan kesesuaian pada perhitungan energi/makro inti & pembagi porsi (`daily=1`, `weekly÷7.0`, `monthly÷30.0`), namun mengungkap **6 celah presisi aktif** yang wajib dicatat untuk penyelarasan:

1. **Bug Pembacaan `kitchen_waste` di `bls.dat` (`0x483` vs `0x47E`)**:
   - **Lokasi**: `src-tauri/src/core.rs:188` (`let kitchen_waste = rec[0x483];`) dan `ui/modals.js:547` (selalu merender baris `Kitchen waste`).
   - **Dampak**: Byte `0x483` adalah alignment padding tidak terinisialisasi (`0..253`, misalnya 171 dari 1.065 pangan bernilai > 100), sedangkan native membaca **`float32` LE pada `0x47E`** (`TPortionen` `0x005006a9`) dan menyembunyikan baris tersebut bila bernilai `0.0` (`0x005006af..0x0050070b`).
2. **Kalkulasi Air (`k = 1`) pada Resep (`compute_recipe_nutrients`)**:
   - **Lokasi**: `src-tauri/src/core.rs:1559-1566`.
   - **Dampak**: `nutrisurvey-m1` membagi air dengan `yield_ratio` (`yr`), sedangkan native `TRezepte` (`0x0050b838: cmp edi, 2; je 0x50b854` dan `0x0050b8df..0x0050b937`) menghitung ulang air sebagai **mass balance** `100.0 - (Protein + Fat + Carb + Fiber + Minerals + OrgAcids + Alcohol + OligosacchNotResorb)`.
3. **Tampilan Faktor Retensi pada Modal Resep (`renderRetention`)**:
   - **Lokasi**: `ui/modals_extra.js:1011-1021`.
   - **Dampak**: Hanya merender 12 nutrien aktif secara read-only alih-alih menampilkan/mengizinkan peninjauan seluruh entri faktor retensi.
4. **Kegagalan Parser Tanggal Pemisah Slash (`/`) di `anthro_data.dat`**:
   - **Lokasi**: `ui/modals_extra.js:1441-1450` (`parseDmy` memakai `.split(".")`) serta `src-tauri/src/core.rs:1735-1759` (mengabaikan header `dmy`/`mdy` baris ke-1).
   - **Dampak**: Pada file live `D:\KULIAH-2\SAYANGG\NUTRISURVEY\anthro_data.dat` yang memakai `25/10/2001`, `calcAgeDays` gagal parse dan jatuh ke nilai fallback `365` hari (`12.0` bulan).
5. **Kesenjangan Mesin Z-Score / Persentil Antropometri LMS**:
   - **Lokasi**: `src-tauri/src/core.rs:1815-1881` dan `ui/modals_extra.js:1427-1676`.
   - **Dampak**: Belum mengimplementasikan ekstrapolasi WHO SD23/SD3 untuk `|Z| > 3.0` (`0x00492544..0x004925d5`), konversi panjang/tinggi `±0.7 cm` pada batas 730 hari (`0x0049212a..0x00492280`), penekanan WAZ/WHZ saat `edema == 'y'` (`0x00492289`), mode polinomial **NCHS 1977** (`0x0048ef2d..0x004920af`), persentil `bmiz_pct`, serta dukungan opsional `anthro_who2005.dat` (`0x004985fd..0x00498645`).
6. **Klaim pada `nutrisurvey-m1/docs/CALCULATION_PARITY_REPORT.md:6`**:
   - Klaim `"0 Calculation/Rounding Discrepancies"` pada laporan tersebut hanya mencakup 7 skenario gizi pangan/energi dasar dan perlu diperbarui agar mencerminkan temuan `0x47E` kitchen waste, mass balance air resep, serta celah tanggal/LMS antropometri di atas.

---

## 6. Checklist Kelayakan Final

- [x] **Pemindaian Anti-Truncation:** `0` kemunculan `omitted`, `truncated`, `TODO`, `stub`, `unimplemented`, maupun komentar `// ...` pada hasil dekompilasi & disassembly (`decompiled_app_all.c`, `decompiled_rtl_vcl_all.c`, `disasm_app_all.asm`, `decompiled_core.c`, `decompiled_calc.c`).
- [x] **44 Form `TPF0` & RTTI:** 44/44 form, 1.475 komponen, 12.672 properti, 769 event `On*`, 320 VMT, dan 109 unit terverifikasi utuh (`0` `NonexNone`).
- [x] **Cakupan Dekompilasi 100%:** **6.706 / 6.706 fungsi (`100%`)** dan **474 / 474 handler event DFM aktif unik (`100%`)** berhasil didekompilasi (`decompile_fail = 0`).
- [x] **Inventaris 100% File Sumber (`34/34`):** Seluruh file `NUTRISURVEY` terinventarisasi lengkap beserta parser & output JSON terdekode untuk setiap file non-kosong; hanya `ausbeute.dat` & `lm_info.dat` yang 0 byte, `~$noname.rtf` sebagai file lock sementara, dan `anthro_who2005.dat` dikonfirmasi absen dari instalasi native.
- [x] **Pembuktian Rumus & Konstanta x87:** BMR Kleiber/Fleisch, PAL, 12/30/58 (`80g` protein cap), retensi resep & mass balance air, pembagi porsi `daily/weekly/monthly` + `0x47E` kitchen waste, dan LMS WHO/CDC + SD23/SD3 terdokumentasi dengan alamat instruksi eksak.
- [x] **Kebijakan Build:** **Tidak ada compile, build binary, maupun bundling** yang dijalankan pada `D:\KULIAH-2\SAYANGG\nutrisurvey-m1`.

**Status Final:** **LOLOS AUDIT 100%** — Seluruh artefak native NutriSurvey for Windows di `D:\KULIAH-2\SAYANGG\NUTRISURVEY` telah terbongkar utuh ke `D:\KULIAH-2\SAYANGG\NUTRISURVEY-RE` tanpa pemotongan, dan seluruh temuan dampak terhadap `nutrisurvey-m1` telah tercatat presisi per file dan baris.
