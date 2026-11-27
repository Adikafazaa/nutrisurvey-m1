# NutriSurvey Print, Report, Preview, Clipboard & Export Parity Matrix (`Native` vs `nutrisurvey-m1`)

> **Status Audit & Remediasi**: Fase 1 Audit Read-Only selesai (`26` baris celah dipetakan) dan **Fase 2 Implementasi & Verifikasi Statis** telah diterapkan pada `src-tauri/` dan `ui/` (tanpa kompilasi Rust). Celah `#1`–`#6`, `#8`–`#24` berstatus **`FIXED (MATCH)`**, `#7` **`PARTIAL`** (`template.dot` OLE merge butuh `ausgabe.exe`), `#25` **`OUT_OF_SCOPE`**, dan `#26` **`MATCH (functional)`**.

## Ringkasan Eksekutif

Audit ini membandingkan seluruh jalur **Print**, **Report**, **Print Preview**, **Clipboard**, dan **Export** pada **NutriSurvey Native** (`D:\KULIAH-2\SAYANGG\NUTRISURVEY-RE` & `D:\KULIAH-2\SAYANGG\NUTRISURVEY`) terhadap implementasi **`nutrisurvey-m1`** (`D:\KULIAH-2\SAYANGG\nutrisurvey-m1`) melalui verifikasi langsung kode dekompilasi (`decompiled_app_all.c`, `decompiled_rtl_vcl_all.c`), disassembly (`disasm_app_all.asm`), DFM (`all_dfms.txt`, `tmain_dfm.txt`), string biner pada `nutrisurvey.unpacked.exe`, resource teks (`sprache.dat`, `template.dot`), data uji (`tktp_3days_case.epl`, `bls.dat`, `dge2000.rcd`, `excel.txt`), serta kode sumber Rust & JS di `nutrisurvey-m1`.

### Temuan Kritis Utama
1. **Seluruh 44 form & 7 pipeline output native** telah terpetakan (`FUN_0048cd4c`, `FUN_0048d24c`, `FUN_0048d8d0`, `FUN_00495504`, `TMainForm`, VCL `TPrinter`/`TClipboard`, dan `zwischen.dat`). `nutrisurvey-m1` saat ini menyalurkan hampir semua laporan melalui `buildRtfSections` (`ui/modals.js:100-114`) yang menggunakan font `Arial`/`Courier New`, tanpa ukuran kertas A4 (`\paperw11906\paperh16838`), tanpa margin (`\marg*1133`), dan tanpa tab-stop RTF (`\tqc`/`\tqdec`/`\tql`/`\tqr`).
2. **Core Food Record Report (`Ctrl+P` / tombol Report)** pada `nutrisurvey-m1` (`ui/modals.js:2042-2068`) tidak menghasilkan layout 4 kolom `Food | Amount | [Nutrien 1] | [Nutrien 2]`, tidak mencetak baris subtotal `Meal analysis:` dengan persentase terhadap total hari penuh, dan justru menyaring tabel rekap akhir menggunakan `state.printNutrientIndices` (hanya 2 zat gizi) alih-alih mencetak seluruh zat gizi aktif seperti `FUN_0048d8d0`.
3. **Penyebab Matematis Divergensi Kasus Uji `tktp_3days_case.epl`** (`M1: energy 1900.0 / carbohydr. 351.0 -> 77.4%` vs `Native: fat 78,9 g (< 30 %) 79 %`, `carbohydr. 331,9 g (> 55 %) 82 %`) disebabkan oleh rantai 5 cacat terverifikasi:
   - Pemanggilan IPC `invoke("compute_energy_req", { ... })` tanpa wrapper `{ input: ... }` pada `ui/app.js:157-167` vs `src-tauri/src/main.rs:352` sehingga gagal diam-diam dan membiarkan `state.targetEnergyKcal = null`.
   - Tidak diparsingnya `recGroupIndex` dari footer baris `'a '` di `ui/app.js:131-170`, sehingga tetap `0` (`Women 19-24 years`: `7949.6 kJ = 1900.0 kcal`, `carbohydr. = 351.0 g`).
   - Fallback `rec_vals[0]` pada `src-tauri/src/core.rs:400-402` dan hilangnya pembulatan float kJ presisi tinggi (`ui/app.js:166` membulatkan ke integer kcal).
   - Bug `/ 100.0` pada `excess_kj / (ATWATER_CARB * 100.0)` di `src-tauri/src/core.rs:355` (seharusnya `excess_kj / ATWATER_CARB` ketika protein > 80 g; di native `FUN_0048d6ec` `0x48d86b` juga tertulis `/ (17 * 100)`, tetapi untuk `tktp_3days_case.epl` `prot_rec = 68.66 g <= 80 g` sehingga `excess_kj = 0`).
   - Filter salah `state.printNutrientIndices` di `ui/modals.js:2047-2055` ditambah opsi `Fix values` (`use123058 = false`) yang menghasilkan `noname.rtf` (`1900.0`, `351.0`, `77.4%`).
4. **Secondary Reports, Chart Windows & Template**:
   - `TEinkauf` (`ui/modals_extra.js:226-288`, `src-tauri/src/main.rs:818-831`) belum melakukan unroll resep `_`/`X`/`Y`, pengelompokan 23 grup makanan, pembulatan gram integer, clamping `[0..10000]`, maupun ekspor `excel.txt`.
   - `TManalys` (`ui/modals_extra.js:22-223`, `src-tauri/src/main.rs:792-815`) tidak memisahkan jalur `Text` (RTF) vs `Excel` (4 file TSV: `result.txt`, `meals.txt`, `lm.txt`, `group.txt`) vs `Only diagram`, serta tidak menghitung `Nicht_Berechenbar` atau `compiled`/`detailed`.
   - `TRezepte` (`ui/modals_extra.js:1107-1110`) kehilangan catatan bahan (`col 4`) dan instruksi persiapan (`Memo1` / `rec.notes`). Catatan rekonsiliasi: **di native, `TRezepte__Button2Click` memang TIDAK mencetak total zat gizi maupun retention** — hanya nama resep, daftar bahan + catatan, dan `Memo1`.
   - `Tanth_cf` (`ui/modals_extra.js:1618-1621`) menghilangkan `WAZ`, `HAZ`, `WHZ`, `Additional Information` (`Memo1`), umur, dan `Girl`/`Boy`; tombol `Clipboard` pada `openAnthroChart` (`ui/modals_extra.js:1643`) adalah stub palsu (tidak menulis apa pun ke clipboard), dan chart Z-score tidak menggambar kurva referensi WHO/NCHS.
   - `TGrafikFormN` (`ui/modals.js:965-969`) dan `TGrafikFormG` (`ui/modals.js:1655-1658`) menyalin **teks biasa**, bukan bitmap diagram (`CF_BITMAP`).
   - `state.printoutTemplate` (`template.dot`) hanya disimpan di preferensi (`ui/modals.js:1054`) dan didaftar oleh `list_template_dots` (`src-tauri/src/main.rs:503-524`), namun **tidak pernah diterapkan** oleh `write_and_open_rtf` (`src-tauri/src/main.rs:461-500`).

---

## Bagian 1: Inventaris 100% Fitur Print / Report / Print Preview / Clipboard / Export Native

### 1.1 Arsitektur 7 Core Output Pipelines Native

| No | Pipeline / Komponen | Fungsi & Alamat | Baris Primer (`decompiled_app_all.c` / `decompiled_rtl_vcl_all.c`) | Mekanisme Eksak & Perilaku Routing |
|---|---|---|---|---|
| 1 | **Word / RTF Dispatcher** | `FUN_0048cd4c @ 0x48cd4c` | `decompiled_app_all.c:4684-4850` | Menulis `*PTR_DAT_0057ef60` ke `noname.rtf` (menutup `winword.exe`/`wordview.exe` via `FUN_0048cbcc` jika file terkunci). Memeriksa `PTR_DAT_0057f3f4[0xc3e]`: jika `'oo'` (OpenOffice), mengeksekusi `WinExec(path + " noname.rtf", 3)`. Jika `'ww'` (MS-Word) dan `template[0xde1] == '\0'` serta `diagram_flag[0xe32] == 'n'`, mengeksekusi `WinExec(path + " noname.rtf", 3)`. Jika tidak, menulis `zwischen.dat` (`datadir\r\n<diagram_flag[0xe33]>\r\n<template[0xde1]>`) lalu mengeksekusi `ausgabe.exe` (`SW_HIDE = 0`). Bila `WinExec < 0x20` (mis. `ausgabe.exe` atau Word tidak ada), membuka viewer internal `TMainForm`. |
| 2 | **Excel / TSV Dispatcher** | `FUN_0048d24c @ 0x48d24c` | `decompiled_app_all.c:4853-4994` | Menulis `*PTR_DAT_0057ef60` ke `excel.txt` (menutup `excel.exe`/`soffice.bin` via `FUN_0048cbcc` jika terkunci). Mengganti `WINWORD.EXE` -> `EXCEL.EXE` (untuk `'ww'`) atau `SWRITER.EXE` -> `SCALC.EXE` (untuk `'oo'`) dan menjalankan `WinExec(..., 3)`. Jika gagal (`< 0x20`), mencoba path aplikasi asli + `" excel.txt"`. Jika tetap gagal (`< 0x20`), mengganti nama `excel.txt` menjadi `noname.rtf` dan membuka `TMainForm`. |
| 3 | **Nutrient Summary RTF Builder** | `FUN_0048d8d0 @ 0x48d8d0` (+ `FUN_0048d6ec @ 0x48d6ec`) | `decompiled_app_all.c:4997-5667` | Menghitung ulang nilai rekomendasi via `FUN_0048d6ec(winebis[0xc92])` (`'B'` vs `'D'`) lalu membangun tabel ringkasan `Result` untuk **seluruh zat gizi aktif** (`1..*PTR_DAT_0057f008`) dengan header 2 baris `\tqc\tx2900\tqc\tx5600\tqc\tx8300`, isi `\tqdec\tx3000\tqdec\tx5700\tqdec\tx8400`, tag `(<macro_pct>%)`, label `(12 %) ` / `(< 30 %) ` / `(> 55 %) `, dan persentase 0 desimal ke `*PTR_DAT_0057ef60`. |
| 4 | **Individual / Commented Printout Builder** | `FUN_00495504 @ 0x495504` | `decompiled_app_all.c:8006-8735` | Menambahkan ringkasan antropometri (BMI, WHR), komentar teks bebas (`comment.dat` / `Tausdruck`), dan saran makanan penutup defisit (`deckung.dat`) ke `*PTR_DAT_0057ef60`, lalu memanggil `FUN_0048cd4c()`. |
| 5 | **Built-in RTF Preview / Print / Save Editor** | `TMainForm` (`FileSave @ 0x48871c`, `FileSaveAs @ 0x48877c`, `FilePrint @ 0x488890`, `EditCopy @ 0x4888f8`, `FormActivate @ 0x488e3c`) | `decompiled_app_all.c:366-1390`; `all_dfms.txt:1217-1267` | Jendela `TRichEdit` internal (`Caption = 'Editor'`). `FormActivate` memuat `noname.rtf`. Menyediakan simpan `.rtf`/`.txt` (`TSaveDialog`), cetak via `TPrintDialog` -> `RichEdit1.Print(Caption)`, dan `EditCopy`. |
| 6 | **Direct VCL Canvas Print & Bitmap Clipboard** | `TGrafik*::PrintClick` & `Button1Click` (`TAnthro_f__ClipboardButtonClick`) | `decompiled_app_all.c:11035-11602, 70615-75123, 105348-105363, 123725, 163889-165263`; `decompiled_rtl_vcl_all.c:49471-50134, 56066-56277` | `PrintClick`: `TPrinter.BeginDoc` (`FUN_00425ff0`) -> `DrawSign(Self, Sender, Printer.Canvas)` dengan faktor skala DPI `fak = 7` -> `TPrinter.EndDoc` (`FUN_00426078`), tanpa dialog print. `Button1Click`: `Clipboard.Assign(Image.Picture)` (`CF_BITMAP` via `FUN_00431680`) + `MessageDlg` (`sprache.dat` `0462`/`0838`). |
| 7 | **Internal Grid Clipboard (`zwischen.dat`)** | `TMain__Ausschneiden1Click @ 0x55db40`, `TMain__Einfgen2Click @ 0x55ddb0` | `decompiled_app_all.c:150183-150573` | Menserialisasikan baris grid terpilih ke `zwischen.dat` (jumlah baris lalu sel tiap kolom per baris). `Kopieren1.OnClick` di `tmain_dfm.txt:1445` memanggil `Ausschneiden1Click` yang sama (membedakan Cut vs Copy berdasarkan `Sender` di `local_8 + 0x438`/`0x444`). |

> **Penemuan Path Word/Editor (`FUN_0048b9a0 @ 0x48b9a0`, `decompiled_app_all.c:3641-3765`)**: Memindai drive `C:`..`0xff` untuk `:\Program Files\Microsoft Office\winword.exe`, `:\Programme\Microsoft Office\winword.exe`, `:\winword.exe`, `<appdir>\wordview.exe`, dan `:\wordpad.exe`.

---

### 1.2 Inventaris Lengkap Handler Print / Report / Preview / Clipboard / Export Native

**Legenda Status:**
- **ACTIVE**: Terlihat dan aktif di UI Inggris default (`TMain__FormCreate @ 0x557448`, `decompiled_app_all.c:146254-146274`, `tmain_dfm.txt`, `sprache.dat`).
- **HIDDEN**: Handler ada dan terkompilasi, namun `TMain__FormCreate` menyembunyikan item menu (`Visible = false`).
- **MENU HIDDEN / TOOLBAR ACTIVE**: Item menu disembunyikan (`+0x4b4` `Visible = false`), namun tombol toolbar (`SpeedButton4` di `+0x480`) tetap terlihat dan aktif.
- **DEAD / STUB**: Fungsi 1 baris `ret` (`size=1`), event `OnClick` kosong di DFM, atau form berstatus `SMART_LINKED_OUT` di `all_dfms.txt`.

| Form | Pemicu UI (DFM / `sprache.dat`) | Handler Native | Alamat | Baris Sumber Primer (`decompiled_app_all.c` / DFM) | Status | Target Output / Pipeline |
|---|---|---|---|---|---|---|
| `TMain` | `Datei > Speichern` (`File > Save`, `Ctrl+S`), `SpeedButton5` | `TMain__Speichern2Click` | `0x55ce48` | `L149638-149820` / `tmain_dfm.txt:1392` | **ACTIVE** | Menyimpan file `.epl` tab-delimited + footer (`a <days>...`) |
| `TMain` | `Datei > Speichern unter...` (`File > Save as...`) | `TMain__Speichernunter1Click` | `0x55d140` | `L149821-149837` / `tmain_dfm.txt:1398` | **ACTIVE** | `SaveDialog1` (`.epl` saja) -> `Speichern2Click`. **Tidak ada `File > Export`.** |
| `TMain` | `Bearbeiten > Ausschneiden` (`Cut`, `Ctrl+X`), `Kopieren` (`Copy`, `Ctrl+C`), `Einfügen` (`Paste`, `Ctrl+V`) + Toolbar | `TMain__Ausschneiden1Click`, `TMain__Einfgen2Click` | `0x55db40`, `0x55ddb0` | `L150183-150573` / `tmain_dfm.txt:968, 994, 1435-1445` | **ACTIVE** | Clipboard internal grid melalui `zwischen.dat` |
| `TMain` | Panel kanan `SpeedButton25` (`Hint='Druck dieses Kastens'`) | `TMain__Drucken1Click` | `0x55d168` | `L149838-150039` / `tmain_dfm.txt:1250-1274` | **ACTIVE** | Mode `GA`/`G%`/`EA`/`ZA` -> `noname.rtf` (`FUN_0048cd4c`); Mode `NA` -> `Plannaehrstoffe @ 0x558c20` (`L146468-146925`) -> `excel.txt` (`FUN_0048d24c`) |
| `TMain` | RadioButton mode tampilan (`GA`/`G%`/`EA`/`ZA`/`NA`) | `TMain__Druck1Click` | `0x558918` | `L146306-146347` / `tmain_dfm.txt:1200-1248` | **ACTIVE** | Mengubah mode tampilan `*PTR_DAT_0057f2a4` dan memicu `FormActivate` (bukan fungsi cetak) |
| `TMain` | `Analyse > Druckansicht Gesamtanalyse` (`Printout of the current food record`, `Ctrl+P`) + Toolbar `SpeedButton15` | `TMain__GesamtanalyseganzClick` -> `TMain__Gesamterstellen` | `0x560140` / `0x55f064` | `L152227-152246`, `L151530-152223` / `tmain_dfm.txt:804, 1494` | **ACTIVE** | Opsional `TGrafikForm` (`%Vergleich-comb` jika `0xe32=='g'`) + RTF tabel 4 kolom + `Meal analysis:` + `FUN_0048d8d0` -> `FUN_0048cd4c` |
| `TMain` | `Analyse > Mehrere Pläne` (`Analysis of several food records`) | `TMain__MehrerePlne1Click` -> `TManalys` | `0x5601d0` | `L152250-152260` / `tmain_dfm.txt:1500-1503` | **ACTIVE** | Membuka modal `TManalys` |
| `TMain` | `Analyse > Grafik` (`Chart`, `Ctrl+G`) + Toolbar `SpeedButton18` | `TMain__Grafik1Click` -> `TGrafikForm` | `0x5601ec` | `L152264-152276` / `tmain_dfm.txt:892, 1505` | **ACTIVE** | Menghitung total, set `%Vergleich`, membuka `TGrafikForm` |
| `TMain` | `Analyse > Kommentar` (`Individual printout of current food record`, `+0x2e4`) | `TMain__Kommentar1Click` -> `Tausdruck` | `0x560230` | `L152280-152338`, `L146262` / `tmain_dfm.txt:1511` | **HIDDEN** | Disembunyikan di `FormCreate` (`0x2e4`). Menulis `comment.dat` baris 4 + membuka `Tausdruck` |
| `TMain` | `Analyse > Defizitdeckung` (`Foods for deficit supply`, `Ctrl+D`) | `TMain__Defizitdeckung1Click` | `0x560458` | `L152339-152485` / `tmain_dfm.txt:1517` | **ACTIVE** | Membaca `deckung.dat`, membuat RTF zat gizi `<100%` -> `FUN_0048cd4c` |
| `TMain` | `Analyse > Lebensmittelgruppenverteilung` (`Food group distribution`) | `TMain__Lebensmittelgruppenverteilung1Click` | `0x5607b8` | `L152486-153343` / `tmain_dfm.txt:1523` | **ACTIVE** | Unroll resep `_`/`X`/`Y` (`rezepte.dat`), 21 grup + `gruppen.dat` -> **`FUN_0048d24c` (`excel.txt`)** |
| `TMain` | `Analyse > Sortierung nach Naehrstoff` (`Sorting the food record for nutrient content`) | `TMain__SortierungnachNaehrstoff1Click` -> `TGrafikFormN` | `0x5648f4` | `L156022-156032` / `tmain_dfm.txt:1528-1530` | **ACTIVE** | Membuka `TGrafikFormN` (`Print` / `Clipboard`) |
| `TMain` | `Analyse > Einkaufsliste` (`Shopping list`) | `TMain__Einkaufsliste1Click` -> `TEinkauf` | `0x5618dc` | `L153497-153507` / `tmain_dfm.txt:1537-1540` | **ACTIVE** | Membuka modal `TEinkauf` |
| `TMain` | `Analyse > Food Frequency > Ausdrucken` (`Calculations > Food Frequency > Print`) | `TMain__Ausdrucken1Click` | `0x563e8c` | `L155600-155728` / `tmain_dfm.txt:1549` | **ACTIVE** | Membaca `foodfreq.dat`, membangun kuesioner RTF berbingkai -> `FUN_0048cd4c` |
| `TMain` | `Analyse > Diätauswahl` (`M1..M9` + `Modifikation der Diäten`, `+0x3d0`) | `TMain__M11Click`, `TMain__ModifikationderDiten1Click` -> `TDietauswahl` | `0x564a00`, `0x5649e4` | `L156129-156360`, `L156115-156125`, `L146258` / `tmain_dfm.txt:1565-1608` | **HIDDEN** | Parent `Ditauswahl` (`0x3d0`) tidak punya `OnClick` & diset `Visible=false` di `FormCreate`; submenu memanggil `M11Click`/`ModifikationderDiten1Click` |
| `TMain` | `Analyse > Diäterstellung automatisch` (`+0x3cc`) | `TMain__Diterstellungautomatisch1Click` -> `TDietautomatisch` | `0x5618f8` | `L153511-153554`, `L146272` / `tmain_dfm.txt:1609-1613` | **HIDDEN** | Diset `Visible=false` di `FormCreate` (`0x3cc`); membuka `TDietautomatisch` |
| `TMain` | `Analyse > PriceOptimization1` (`+0x4a4`) | `TMain__PriceOptimization1Click` | `0x564878` | `L155981-155988`, `L146274` / `tmain_dfm.txt:1614` | **HIDDEN + DEAD** | `Visible=false` (`0x4a4`) dan body `size=1` (`return;`) |
| `TMain` | `Lebensmittel > Lebensmittel ausgeben` (`Food > Save foods in a file`) | `TMain__Lebensmittelausgeben1Click` | `0x562320` | `L154180-154369` / `tmain_dfm.txt:1654` | **ACTIVE** | Menulis seluruh DB `bls.dat` ke `lebensmittel.txt` (TSV) |
| `TMain` | `Konfiguration > Patienten-/Klientenverwaltung` (`+0x4a8`) | `TMain__PatientenKlientenverwaltung1Click` -> `TClientform` | `0x56487c` | `L155992-156021`, `L146264` / `tmain_dfm.txt:1695-1699` | **HIDDEN** | `Visible=false` di `FormCreate` (`0x4a8`); membuka `TClientform` |
| `TMain` | `Konfiguration > Anthropometry child` + Toolbar | `TMain__Anthropometrychild1Click` -> `Tanth_cf` | `0x564948` | `L156064-156074` / `tmain_dfm.txt:1085, 1704-1706` | **ACTIVE** | Membuka modal `Tanth_cf` |
| `TMain` | `Konfiguration > Anthropometric Survey` (`+0x4b4`) vs Toolbar `SpeedButton4` (`+0x480`) | `TMain__AnthropometricSurvey1Click` -> `TAnthro_f` | `0x56492c` | `L156050-156060`, `L146254, 146268` / `tmain_dfm.txt:572-598, 1708-1710` | **MENU HIDDEN / TOOLBAR ACTIVE** | Item menu (`0x4b4`) `Visible=false`, **tetapi** tombol toolbar `SpeedButton4` (`0x480`, Hint `"Anthropometric Survey"`) aktif dan membuka `TAnthro_f` (ENA) |
| `TMain` | `Konfiguration > Fragenkatolog1` | *(Tidak ada)* | *(Tidak ada)* | `tmain_dfm.txt:1712` | **DEAD / STUB** | `Visible=false`, tanpa `OnClick` |
| `TMain` | Toolbar `SpeedButton2` (`+0x4fc`, disabled) | `TMain__KonvertierenClick` | `0x56482c` | `L155947-155954`, `L146256` | **DEAD / STUB** | `Enabled=false` (`0x4fc`) dan body `size=1` (`return;`) |
| `TManalys` | `OKBtn` (`&OK`) | `TManalys__OKBtnClick` | `0x4f9fb4` | `L78821-83286` / `all_dfms.txt:1268-1287` | **ACTIVE** | Text -> RTF (`FUN_0048d8d0` -> `FUN_0048cd4c`/`FUN_00495504`); Excel -> TSV 4 file (`FUN_0048d24c`); Only diagram -> `TGrafikForm` (`%Vergleich`) |
| `TEinkauf` | `BitBtn1` (`&OK`) | `TEinkauf__BitBtn1Click` | `0x4f8c9c` | `L77903-78757` / `all_dfms.txt:661-673` | **ACTIVE** | RTF (`FUN_0048cd4c`) atau Excel TSV (`CheckBox1` -> `FUN_0048d24c`) |
| `TRezepte` | `Button2` (`&Print`) | `TRezepte__Button2Click` | `0x50c9b8` | `L93160-93293` / `all_dfms.txt:1422-1463` | **ACTIVE** | RTF daftar bahan + `col 4` + `Memo1` -> `FUN_0048cd4c` (tanpa nutrient total/retention) |
| `Tanth_cf` | `Drucken` (`&Print`), `Chart_single`, `Chart_multi` | `Tanth_cf__DruckenClick`, `Chart_singleClick`, `Chart_multiClick` | `0x577834`, `0x57a1c8`, `0x57a348` | `L169058-169166`, `L171293-171429` / `all_dfms.txt:283-341` | **ACTIVE** | RTF data anak + `Memo1` + PG `0..5` -> `FUN_0048cd4c`; chart membuka `TGrafikanthro` |
| `TMainForm` | `FileSaveItem`, `FileSaveAsItem`, `FilePrintItem`, `EditCopyItem` | `FileSave`, `FileSaveAs`, `FilePrint`, `EditCopy` | `0x48871c`, `0x48877c`, `0x488890`, `0x4888f8` | `L752-928, L1341-1390` / `all_dfms.txt:1217-1267` | **ACTIVE** | Viewer/Editor RTF internal (`TRichEdit` memuat `noname.rtf`) |
| `TSearch` | `Suche` (tombol output hasil pencarian) | `TSearch__Suche` | `0x4f45ec` | `L76147-76888` / `all_dfms.txt:1475-1490` | **ACTIVE** | Laporan RTF hasil pencarian makanan (opsional per grup `CheckBox2`) -> `FUN_0048cd4c` |
| `TEnergy` | `Button2` (`&Print`), `Button1` (Weight loss), `Button9` (Weight gain) | `TEnergy__Button2Click`, `Button1Click`, `Button9Click` | `0x573e58`, `0x573170`, `0x573af4` | `L166273-168021` / `all_dfms.txt:688-783` | **ACTIVE** | RTF kebutuhan energi & aktivitas -> `FUN_0048cd4c`; `Button1`/`Button9` membuka `TGrafikFormG` |
| `Tausdruck` | `BitBtn1` (`OK`) | `Tausdruck__BitBtn1Click` | `0x51ad98` | `L104088-104238` / `all_dfms.txt:342-389` | **HIDDEN caller** | Dialog komentar individual (BMI, WHR, komentar, defisit) -> `FUN_00495504` |
| `Tdoublef` | `BitBtn1` (`OK`) | `Tdoublef__BitBtn1Click` | `0x522af4` | `L109423-109942` / `all_dfms.txt:647-660` | **ACTIVE (via `TAnthro_f`)** | Laporan diskrepansi double-entry -> RTF `FUN_0048cd4c` |
| `TGrafikForm` | `Print` / `Button1` (`Clipboard`) | `TGrafikForm__PrintClick` / `Button1Click` | `0x499a10` / `0x49a604` | `L11035-11602` / `all_dfms.txt:886-893` | **ACTIVE** | Cetak `TPrinter` (`fak=7`) / salin `CF_BITMAP` |
| `TGrafikFormN` | `Print` / `Button1` (`Clipboard`) | `TGrafikFormN__PrintClick` / `Button1Click` | `0x56f84c` / `0x571278` | `L163889-165263` / `all_dfms.txt:920-934` | **ACTIVE** | Cetak `TPrinter` (`fak=7`) / salin `CF_BITMAP` |
| `TGrafikFormG` | `Print` / `Button1` (`Clipboard`) | `TGrafikFormG__PrintClick` / `Button1Click` | `0x4f09a0` / `0x4f2ab0` | `L73926-75123` / `all_dfms.txt:894-919` | **ACTIVE** | Cetak `TPrinter` (`fak=7`) / salin `CF_BITMAP` |
| `TGrafikanthro` | `Print` / `Button1` (`Clipboard`) | `TGrafikanthro__PrintClick` / `Button1Click` | `0x4eb604` / `0x4f0470` | `L70615-73851` / `all_dfms.txt:875-885` | **ACTIVE** | Cetak `TPrinter` (`fak=7`) / salin `CF_BITMAP` |
| `TGrafik_dbform` | `Button1` (`Clipboard`) — **tanpa `Print`** | `TGrafik_dbform__Button1Click` | `0x51cea8` | `L105300-105363` / `all_dfms.txt:935-945` | **ACTIVE (via `TClientform`)** | Hanya menyalin `CF_BITMAP` ke `TClipboard` (tidak ada tombol `Print`) |
| `TClientform` | `Export`, `Report`, `Button1` (`fragebogen.rtf`), `Serienbrief`, `Grafik1`/`Grafik2`; `ClipboardButton` | `ExportClick`, `ReportClick`, `Button1Click`, `SerienbriefClick`, `Grafik1Click`; *(no OnClick)* | `0x566d00`, `0x56a5cc`, `0x56e3d4`, `0x56c93c`, `0x56c8d0` | `L157192-163577` / `all_dfms.txt:441-563` | **HIDDEN caller** (`ClipboardButton`: **DEAD**) | Export `.kdb` TSV/CSV (`FUN_0048d24c`), ringkasan RTF (`FUN_0048d8d0`+`FUN_0048cd4c`), kuesioner `fragebogen.rtf`, mail-merge `TSB_form`, chart `TGrafik_dbform`/`TGrafikanthro`. `ClipboardButton` tidak memiliki `OnClick`. |
| `TSB_form` | `Serienbrief_erstellen`, `sb_neu` | `TSB_form__Serienbrief_erstellenClick`, `sb_neuClick` | `0x51dce4`, `0x51ecac` | `L105828-106656` / `all_dfms.txt:1464-1474` | **HIDDEN caller** | Mail-merge RTF (`\page`, field `.kdb`) -> `FUN_0048cd4c` |
| `TDietauswahl` | `OKBtn` | `TDietauswahl__OKBtnClick` | `0x501ca0` | `L84941-85300` / `all_dfms.txt:564-585` | **HIDDEN caller** | Output rencana diet RTF -> `FUN_0048d8d0` / `FUN_0048cd4c` |
| `TDietautomatisch` | `OKBtn` | `TDietautomatisch__OKBtnClick` | `0x5033cc` | `L85910-87924` / `all_dfms.txt:586-613` | **HIDDEN caller** | Output rencana diet otomatis RTF -> `FUN_0048d8d0` / `FUN_0048cd4c` |
| `TAnthro_f` | `CopytoExcel1`, `Report`, `SpeedButton5`/`BitBtn2`, `PlausibilityReport`, `ClipboardButton`, `AssignCluster`, `Questionaire...`, `ReportEnumerators`, `RandomNumberTable`, `TransferMortExcel`, `SpeedButton11` | `TAnthro_f__CopytoExcel1Click`, `ReportClick`, `SpeedButton5Click`, `ClipboardButtonClick`, `RandomNumberTableClick`, `Questionaire...`, `AssignClusterClick`, `ReportEnumeratorsClick`, `TransferMortExcelClick`, `SpeedButton11Click` | `0x5359d8`, `0x537c9c`, `0x53f748`, `0x538ba8`, `0x53a9b8`, `0x53b0e8`, `0x543bb0`, `0x546c88`, `0x546e68`, `0x5497ec` | `L121553-136524` / `all_dfms.txt:1-282` | **MENU HIDDEN / TOOLBAR ACTIVE** | Ekspor Excel TSV (`FUN_0048d24c`), laporan RTF (`FUN_0048cd4c`: `model_nutrition_assessment_report.rtf`, `data_form_*.rtf`, Plausibility, Random Table, Enumerator QC, Cluster), serta `ClipboardButtonClick` -> `TClipboard` |
| `TLebensmittel`, `TEmpfehlungen`, `Tdie_zuordnung` | `Button1`, `Copyrow`, `M_Kopieren` | `TLebensmittel__Button1Click`, `TEmpfehlungen__CopyrowClick`, `Tdie_zuordnung__M_KopierenClick` | `0x508b40`, `0x517e5c`, `0x555e10` | `L90345`, `L102023`, `L145298` / `all_dfms.txt:1007, 674, 614` | **ACTIVE** | Salin baris/struktur memori (`zwischen.dat` / internal buffer / `TProfGrid`) |
| `TLP_form`, `TSerienbrief` | *(Seluruh form)* | *(Tidak ada)* | *(Tidak ada)* | `all_dfms.txt:1034-1060, 1491-1504` | **DEAD (`SMART_LINKED_OUT`)** | Seluruh event berstatus `@SMART_LINKED_OUT` |

### 1.3 Cakupan Sisa 44 Form di `all_dfms.txt` (Non-Print / Dialog Pendukung / Konfigurasi)

Untuk memastikan **100% seluruh 44 form** terverifikasi, 19 form lainnya pada `all_dfms.txt` (1 konfigurasi + 18 dialog pendukung) adalah form data/konfigurasi/seleksi tanpa generator print/report/export langsung:
- **Konfigurasi & Penentu Output**: `TOptionen` (`all_dfms.txt:1323-1353`, `L102541-103032` — mengatur `noname.rtf`, template `.dot`, `'ww'`/`'oo'`, 2 printout nutrients, `CheckBox5` portion col, `CheckBox6` diagram, `Fix values` vs `Calculated`, `kcal`/`kJ`).
- **Form Editor/Seleksi/Dialog Pendukung (tanpa fitur Print/Export)**: `TBeschreibungen` (`L390`, `L106845`), `Tepif` (`L784`, `L136993`), `Teplaene_form` (`L815`), `TFilter_Form` (`L823`, `L109978`), `TFKonvert` (`L843`), `TFoodselform` (`L859`, `L104679`), `TGesamtBls` (`L865`, `L94909`), `TInterview` (`L946`, `L100442`), `TIntro` (`L991`, `L142221`), `TLebensmittelwahl` (`L1025`, `L10792`), `TLM_bild` (`L1031`), `TMerge_Form` (`L1288`, `L110595`), `TNaehrstoffwahl` (`L1296`, `L88440`), `TPortionen` (`L1354`, `L84376`), `TPortionsgroessen` (`L1376`, `L103603`), `TPortionSize` (`L1386`, `L83902`), `TSort_Form` (`L1505`, `L111080`), `TUberschriften` (`L1515`, `L88061`).

---

## Bagian 2: Spesifikasi Eksak RTF & Rumus

### 2.1 Right-Panel Printout (`TMain__Drucken1Click @ 0x55d168`)

Diverifikasi pada `decompiled_app_all.c:149838-150039`, `disasm_app_all.asm:206729-207004`, dan `nutrisurvey.unpacked.exe`:

1. **RTF Preamble Verbatim** (`0x55d196`, literal `0x55d57c`, 133 byte):
   ```rtf
   {\rtf1{\fonttbl{\f0\fnil Times New Roman;}}\paperw11906\paperh16838\marglsxn1133\margrsxn1133\margtsxn1133\margbsxn1133\pard\f0\fs30 
   ```
   - Font: `Times New Roman` (`\f0`), kertas A4 (`11906 x 16838` twips), margin semua sisi `1133` twips (~2.0 cm), ukuran judul `\fs30` (15 pt). Tanpa garis `===` atau `___`.
2. **Escaping Path `.epl`** (`L149884-149927`):
   Membaca `OpenDialog1.FileName` dan menggandakan setiap `\` (`0x5c`) menjadi `\\` ke buffer `PTR_DAT_0057f168`.
3. **Judul Bold Sesuai Mode** (`*PTR_DAT_0057f2a4`, `L149928-149963`):
   - `'GA'` (`TA`): `\b ` + `sprache[0051]` (`"Total analysis of the food record: "`) + `" "` + `<escaped_epl_path>` + `\b0\par `
   - `'EA'` (`FA`): `\b ` + `sprache[0052]` (`"100 g"`) + `<trimmed active food name col 2>` + `sprache[0053]` (`" contains:"`) + `\b0\par `
   - `'ZA'` (`MA`): `\b ` + `PTR_DAT_0057f510[0]` (judul dari `TMain__Zwischenanalyse @ 0x55e1ec`, `L150574-151529`) + `\b0\par `
   - `'G%'` (`A%`): `\b ` + `sprache[0056]` (`"Percentage comparison for the food record: "`) + `" "` + `<escaped_epl_path>` + `\b0\par `
4. **Format Paragraf Isi & Ketiadaan Sub-Header** (`L149965`):
   Menambahkan verbatim:
   ```rtf
   \fs24\tqdec\tx3000\par 
   ```
   - Ukuran turun ke `\fs24` (12 pt), non-bold, 1 tab-stop desimal pada `3000` twips (`\tqdec\tx3000`).
   - **TIDAK ADA sub-header kolom** (tidak ada `Nutrient\tab Value` maupun `% of rec.`).
5. **Cabang Khusus Mode `'NA'`** (`L149966-149976`):
   Jika `*PTR_DAT_0057f2a4 == 'NA'`, buffer RTF dikosongkan (`FUN_00403f38(PTR_DAT_0057ef60)`), memanggil `TMain__Plannaehrstoffe @ 0x558c20` (`decompiled_app_all.c:146468-146925`) untuk membangun tabel TSV seluruh zat gizi dari grid, lalu memanggil **`FUN_0048d24c @ 0x48d24c`** (`excel.txt`).
6. **Isi Baris & Penggantian Tab (`GA`/`G%`/`EA`/`ZA`)** (`L149978-150021`):
   - Mengambil string pre-formatted 40 karakter dari `TMain__FormActivate` (`L147940-148594`).
   - Pada `GA`/`EA`/`ZA`:
     - Makronutrien (`3`=protein, `4`=fat, `5`=carbohydr., `9`=alcohol): jika `total_atwater_kj > 0.0001`, menyertakan `<short_name> (<round_0(macro_kj / total_atwater_kj * 100)>%)`; bila `<= 0.0001`, `<short_name> ( 0%)`.
     - `EA` membaca nilai mentah `bls.dat` **per 100 g** (`L148020-148093`), bukan dikali gram baris aktif; `ZA` (`TMain__Zwischenanalyse`) menjumlahkan nutrisi mentah satu meal **tanpa dibagi `days`**.
   - Pada `G%` (`L147958-148009`, `L148538-148593`):
     - Jika `rec <= 0.0`, `FormActivate` menyimpan `-1.0f` (`0xbf800000` di `L147969`) ke `PTR_DAT_0057f48c[u]`.
     - `FUN_00489234(6, 1, &local_2a8, val)` (`L1612-1650`, konstanta biner `0x4892d4 = 0.0f`, `0x4892e0 = "   -"`, `0x4892f0 = " "`): karena `-1.0f < 0.0f`, string diganti `"   -"` lalu di-pad spasi di kiri hingga panjang > 6 (yaitu 7 karakter: **`"      -"`**), lalu ditambah `" %"` (`0x55b95c`) -> **`"<short_name><pad>      - %"`**. Jika `rec > 0.0`, memformat persentase dengan 1 desimal + `" %"`.
   - `Drucken1Click` mengganti kemunculan pertama `"  "` (`0x55d678`) dengan `"\tab"` (`0x55d684`), menghapus semua rangkaian `"   "` (`0x55d694`), menyisipkan `" "` (`0x55d628`) setelah `"\tab"`, dan menutup baris dengan `"\par "` (`0x55d6a0`), diakhiri `"\pard\par\par"` -> `FUN_0048cd4c()`.

---

### 2.2 Core Food Record Report (`TMain__GesamtanalyseganzClick` -> `TMain__Gesamterstellen` -> `FUN_0048d8d0` -> `FUN_0048cd4c`)

Diverifikasi pada `decompiled_app_all.c:4997-5667`, `151530-152246`, dan `nutrisurvey.unpacked.exe`:

1. **Orkestrasi (`TMain__GesamtanalyseganzClick @ 0x560140`, `L152227-152246`)**:
   - Jika `winebis[0xe32] == 'g'` (`CheckBox6` "Print with diagram"): memanggil `Gesamtanalyseberechnung`, set `*PTR_DAT_0057f1f4 = "%Vergleich-comb"`, membuat `TGrafikForm` (menyalin bitmap diagram ke Clipboard secara diam-diam tanpa popup), set `winebis[0xe33] = 'y'`.
   - Mengosongkan `*PTR_DAT_0057ef60`, memanggil `TMain__Gesamterstellen`, lalu memanggil `FUN_0048cd4c()`, kemudian mereset `winebis[0xe33] = ' '`.

2. **RTF Header & Banner Judul (`TMain__Gesamterstellen @ 0x55f064`, `L151650-151680`)**:
   - Header RTF verbatim (perhatikan typo `\margtsxnsxn1133\margbsxnsxn1133` di biner asli `L151653`):
     ```rtf
     {\rtf1{\fonttbl{\f0\fnil Times New Roman;}}\paperw11906\paperh16838\marglsxn1133\margrsxn1133\margtsxnsxn1133\margbsxnsxn1133\pard\f0\fs24 
     ```
   - Garis pemisah atas (**69** karakter `=`):
     `\itap0\fs24 =====================================================================`
   - Baris judul (`\par\qc\itap0\fs30\b `):
     - Jika nama orang `*PTR_DAT_0057ed7c != '\0'` (dan bukan caller `Tausdruck`): `sprache[0060]` (`"Analysis of the food record for"`) + `<nama>`
     - Jika nama orang kosong (mis. `tktp_3days_case.epl`): `Copy(sprache[0060], 1, Length - 4)` -> **`"Analysis of the food record"`** (memotong 4 karakter terakhir `" for"`).
   - Garis pemisah bawah (**69** `=` + spasi + `\par`):
     `\par\ql\b0\itap0\fs24 ===================================================================== \par`
   - Tidak mencetak path `.epl` maupun tanggal di banner judul.

3. **Header Tabel 4 Kolom & Opsi `CheckBox5` (`0xed8`, `L151681-151759`)**:
   - `CheckBox5` tidak aktif (`0xed8 == 0`, default):
     - Header tab stops: `\tqc\tx5500\tqc\tx7100\tqc\tx8400 `
     - Body tab stops: `\tqdec\tx5500\tqdec\tx7100\tqdec\tx8400\par ` (tetap `\fs24`).
   - `CheckBox5` aktif (`0xed8 != 0`, "Column for portion measures"):
     - Header tab stops: `\tqc\tx4400\tqc\tx7100\tqc\tx8400 `
     - Body tab stops: `\tqdec\tx4400\tqdec\tx7100\tqdec\tx8400\par\fs20 ` (turun ke 10 pt `\fs20`, kembali ke `\fs24 ` di akhir daftar makanan `L152208`).
     - Porsi disisipkan **inline di kolom 2**: `<grams> g (<portion>)`, bukan kolom ke-5!
   - Baris judul kolom (`L151683-151747`):
     `Food\tab  Amount\tab <Nut1_short>\tab <Nut2_short> \par\pard ` (memakai `winebis[0xe34]` default `1`=`energy`, `winebis[0xe35]` default `5`=`carbohydr.`; jika salah satu atau keduanya `'none'` (`>= 0xe1`), kolom tersebut tidak dicetak).
   - Garis pemisah header (**78** `_` + spasi):
     `______________________________________________________________________________ \par\pard `

4. **Heading Meal, Baris Makanan & Subtotal `Meal analysis:` (`L151768-152210`)**:
   - **Heading Meal** (baris dengan col 3 gram kosong): `\b <trimmed col 2>\b0\par ` (bold murni, **tanpa kurung siku `[...]`**).
   - **Baris Makanan** (col 3 gram terisi):
     `<nama makanan>\tab  <grams> g` + (`" (<portion>)"` jika `0xed8 != 0` & col 4 ada) + `\tab  <val_nut1 (6,1)> <unit1>\tab  <val_nut2 (6,1)> <unit2>\par `
     Nilai tiap makanan adalah `(per_100g / 100.0) * grams` (dibagi `winebis[0x51]` bila energi), **tidak dibagi `days`**.
   - **Subtotal `Meal analysis:`** (`L151985-152186`):
     Memanggil `TMain__Zwischenanalyse @ 0x55e1ec` untuk menjumlahkan nutrisi meal tersebut (tidak dibagi `days`), lalu jika `total_daily_nut1 > 0` dan `total_daily_nut2 > 0`:
     $$\text{pct\_meal}_k = \text{round}_0\!\left(\frac{\text{meal\_sum}_k}{\text{days} \times \text{total\_daily}_k} \times 100.0\right)$$
     Format verbatim (`0x5600c8..0x560120`):
     `\par Meal analysis:  <Nut1_full> <meal_val1 (6,1)> <unit1> (<pct1> %),  <Nut2_full> <meal_val2 (6,1)> <unit2> (<pct2> %)\par\par `
     (Bila salah satu total `<= 0`, mengeluarkan `(0 %)`).

5. **Tabel Rekap Akhir `Result` Seluruh Zat Gizi Aktif (`FUN_0048d8d0 @ 0x48d8d0` & `FUN_0048d6ec @ 0x48d6ec`, `L4997-5667`)**:
   - Banner & header 2 baris verbatim (`L5144-5185`):
     ```rtf
     \pard\par =====================================================================\par \b\fs30\qc Result\fs24\b0\par\ql =====================================================================\par \tqc\tx2900\tqc\tx5600\tqc\tx8300 Nutrient\tab analysed\tab recommended\tab percentage\par content\tab value\tab value/day\tab fulfillment\par\pard ______________________________________________________________________________\par \tqdec\tx3000\tqdec\tx5700\tqdec\tx8400 
     ```
     (69 `=` di kedua banner, 78 `_` di garis pemisah kolom).
   - **Pemilihan Mode Rekomendasi (`FUN_0048d6ec @ 0x48d6ec`, `L5002-5059`)**:
     Menyalin 224 rekomendasi dari grup `.rcd` aktif (`*PTR_DAT_0057ecc4`).
     - **`'D'` (`Fix values`, `winebis[0xc92] == 'D'`)**: Hanya membagi `rec[0]` (energi) dengan `winebis[0x51]` (`4.184` jika kcal, `1.0` jika kJ). Semua nutrisi lain menggunakan nilai tetap `.rcd`. **Tidak** mencetak `(12 %) `, `(< 30 %) `, `(> 55 %) `.
     - **`'B'` (`Calculated`, default)**:
       1. Berat ideal:
          $$w_{\text{ideal}} = \begin{cases} (0.1 \times \text{age} + 19.5) \times (\text{height\_cm}/100)^2 & \text{jika } \text{age} < 70 \\ 26.5 \times (\text{height\_cm}/100)^2 & \text{jika } \text{age} \ge 70 \end{cases}$$
       2. Memanggil `FUN_0048a778 @ 0x48a778` (`L2835-2887`) pada $w_{\text{ideal}}$ untuk menghitung $E_{\text{rec\_kJ}}$ (`PTR_DAT_0057edd4` = $\text{BMR}(w_{\text{ideal}}) \times \frac{\text{PAL}}{100} + \sum \frac{\text{min}_j}{60} \cdot \text{rate}_j \cdot w_{\text{ideal}}$).
       3. Menghitung target makronutrien (12/30/58 + cap protein 80 g):
          $$\text{prot\_g} = \frac{E_{\text{rec\_kJ}} \times 12}{17 \times 100}, \quad \text{jika } \text{prot\_g} > 80.0: \;\text{excess\_kJ} = (\text{prot\_g} - 80.0) \times 17.0,\;\text{prot\_g} = 80.0$$
          $$\text{fat\_g} = \frac{E_{\text{rec\_kJ}} \times 30}{37 \times 100}, \quad \text{carb\_g} = \frac{\text{excess\_kJ}}{17 \times 100} + \frac{E_{\text{rec\_kJ}} \times 58}{17 \times 100}$$
          `rec[0]` = $E_{\text{rec\_kJ}} / \text{winebis}[0x51]$.
   - **Loop Seluruh Zat Gizi Aktif (`i = 1 .. *PTR_DAT_0057f008`, `L5191-5656`)**:
     - **TIDAK difilter** ke 2 `Nutrients in printout`.
     - **Tag Aktual Makronutrien**: Untuk `id in {3: protein, 4: fat, 5: carbohydr., 9: alcohol}`, menghitung $\text{Atwater\_kJ} = \text{prot}\cdot 17 + \text{fat}\cdot 37 + \text{carb}\cdot 17 + \text{alc}\cdot 29$ (`L5186-5190`) dan menambahkan `(<round_0(macro_kJ / Atwater_kJ * 100)>%)` di sebelah unit `analysed value` (`( 0%)` jika $\text{Atwater\_kJ} \le 0.0001$).
     - **Kolom `recommended value/day`**: `FUN_004891a4(8, 1, rec) + " " + unit`, lalu jika `winebis[0xc92] == 'B'` menambahkan verbatim `"(12 %) "` untuk protein (`L5374`), `"(< 30 %) "` untuk fat (`L5435`), `"(> 55 %) "` untuk carbohydr. (`L5496`). Jika `rec <= 0`, mencetak `\tab -\tab -`.
     - **Kolom `percentage fulfillment`**: `\tab ` + `FUN_004891a4(4, 0, val * 100.0 / rec)` + `" % \par "` (**0 angka desimal**, spasi sebelum `%`).

6. **Kontrol & Default `TOptionen` (`all_dfms.txt:1323-1353`, `FUN_0048bc70 @ 0x48bc70`)**:

| Kontrol DFM | Label Inggris | Offset `winebis.ini` | Default (`0x48bc70`) | Dampak pada Print / Report |
|---|---|---|---|---|
| `GroupBox1` / `RadioButton3` | `Word processing` (`MS-Office`) | `0xc3e` (`'ww'`/`'oo'`) | `'ww'` | WinWord (`0xc41`) vs OpenOffice (`0xde1`) |
| `Edit2` / `FileListBox1` | `Template for MS-Word` | `0xde1` (`*.dot`) | `""` | Ditulis ke `zwischen.dat` -> `ausgabe.exe` |
| `CheckBox6` | `Print with diagram` | `0xe32` (`'n'`/`'g'`) | `'n'` | `'g'` -> `TGrafikForm` `"%Vergleich-comb"` & `ausgabe.exe` |
| `GroupBox6` (`Button3/4/5`) | `Nutrients in printout` | `0xe34`, `0xe35` | `1` (`energy`), `5` (`carbohydr.`) | **Hanya** kolom 3 & 4 tabel makanan + `Meal analysis:` |
| `CheckBox5` | `Column for portion measures` | `0xed8` (`0`/`100`) | `0` | Inline `(<portion>)`, tab1 `5500->4400`, body `\fs20` |
| `GroupBox3` (`RadioButton4/5`) | `Comparing macro nutrients` | `0xc92` (`'D'`/`'B'`) | `'B'` (`Calculated`) | `'D'` = `.rcd` tetap; `'B'` = $w_{\text{ideal}}$ + 12/30/58 + label rentang |
| `GroupBox2` (`kcal`/`kJ`) | `Unit of energy` | `0x51` (`1.0f`/`4.184f`) | `4.184f` (`kcal`) | Pembagi energi konsumsi & rekomendasi |

---

### 2.3 Bukti Matematis Kasus Uji `D:\KULIAH-2\SAYANGG\NUTRISURVEY\tktp_3days_case.epl`

#### A. Data Masukan Primer (`tktp_3days_case.epl` & `bls.dat` & `dge2000.rcd`)
- **77 item makanan** di seluruh 3 hari (0 kode hilang terhadap `bls.dat`).
- **Baris 131**: `a 3 1170 5628m# 480 0[0] Sleeping# 660 2[2] Eating or sitting# 240 4[4] Light work#  60 8[8] Walking#...#100## 0#  0#  0`
  - `days = 3`, `rec_group = 1` (`0001 Women 19-24 years`), `height_cm = 170`, `weight_kg = 56`, `age = 28`, `sex = 'm'`, `PAL% = 100`, aktivitas `(480 min * 0 + 660 min * 2 + 240 min * 4 + 60 min * 8) / 60 = 46.0 kJ/(kg·hari)`.
- **Total konsumsi harian rata-rata (`/ 3`)** terverifikasi langsung dari `bls.dat`:
  - Energi: $9143.2775\text{ kJ} / 4.184 = 2185.2958\text{ kcal}$ (**`2185.3 kcal`**)
  - Protein: **`124.5264 g`** (`124.5 g`)
  - Fat: **`62.3036 g`** (`62.3 g`)
  - Carbohydr.: **`271.7567 g`** (`271.8 g`)
  - Alcohol: `0.0 g`

#### B. Penurunan Eksak Native NutriSurvey (`Calculated` mode `'B'`, `FUN_0048d6ec` + `FUN_0048a778`)
1. **Berat Ideal ($w_{\text{ideal}}$)** (`age = 28 < 70`):
   $$w_{\text{ideal}} = (0.1 \times 28 + 19.5) \times (1.70)^2 = 22.3 \times 2.89 = \mathbf{64.447\text{ kg}}$$
2. **BMR & Energi Aktivitas pada $w_{\text{ideal}}$ (`sex = 'm'`, `0x48a831-0x48a8bd`)**:
   $$\text{BMR}_{\text{ideal}} = 297.9 \times 64.447^{0.75} \times \left(1 + \left(\frac{170}{64.447^{1/3}} - 43.4\right)\cdot 0.01 + (30 - 28)\cdot 0.004\right) = \mathbf{6762.537\text{ kJ}}$$
   $$\text{Act}_{\text{ideal}} = 46.0 \times 64.447 = \mathbf{2964.562\text{ kJ}}$$
   $$E_{\text{rec}} = 6762.537 + 2964.562 = \mathbf{9727.099\text{ kJ}} \; (= 2324.832\text{ kcal})$$
3. **Rumus 12/30/58 + Cap Protein 80 g (`L5038-5052`)**:
   - $\text{prot\_rec} = \frac{9727.099 \times 12}{17 \times 100} = 68.6619\text{ g} \le 80.0\text{ g}$ (`excess_kj = 0`) -> `68.7 g (12 %)` (`181 %`)
   - $\text{fat\_rec} = \frac{9727.099 \times 30}{37 \times 100} = 78.8684\text{ g} \to \mathbf{78.9\text{ g (< 30 \%)}}$
     $$\%\text{ fat} = \frac{62.3036}{78.8684} \times 100 = 78.9968\% \xrightarrow{\text{round}_0} \mathbf{79\text{ \%}}$$
   - $\text{carb\_rec} = \frac{9727.099 \times 58}{17 \times 100} = 331.8657\text{ g} \to \mathbf{331.9\text{ g (> 55 \%)}}$
     $$\%\text{ carbohydr.} = \frac{271.7567}{331.8657} \times 100 = 81.8876\% \xrightarrow{\text{round}_0} \mathbf{82\text{ \%}}$$
   Cocok 100% digit demi digit dengan hasil native pengguna: **`fat 78,9 g (< 30 %) 79 %`** dan **`carbohydr. 331,9 g (> 55 %) 82 %`**.

#### C. Penurunan Eksak Mengapa `nutrisurvey-m1` Menghasilkan `energy 1900.0` / `carbohydr. 351.0 -> 77.4%` (`D:\KULIAH-2\SAYANGG\NUTRISURVEY\noname.rtf:100-103`)
1. **Kegagalan IPC senyap pada `openEplPath` (`ui/app.js:157-167` vs `src-tauri/src/main.rs:352`)**:
   `main.rs:352` mendeklarasikan `fn compute_energy_req(input: EnergyInput)` (memerlukan payload `{ input: { ... } }`). Namun `ui/app.js:157-165` memanggil `invoke("compute_energy_req", { sex, age, ... })` tanpa pembungkus `input:`, sehingga ditolak oleh Tauri, ditelan `catch {}` di `ui/app.js:167`, dan `state.targetEnergyKcal` tetap `null` (`ui/state.js:86`). (Selain itu `app.js:166` membulatkan hasil ke integer kcal alih-alih kJ float.)
2. **Tidak mem-parse `recGroupIndex` (`ui/app.js:132-170`)**:
   `openEplPath` hanya mem-parse `days`, `heightCm`, `weightKg`, `age`, `sex`, dan `activityMinutes`, tetapi tidak pernah mem-parse `f0.slice(3, 5)` untuk `recGroupIndex`, sehingga tetap `0` (`dge2000.rcd[0]` = `Women 19-24 years`: `7949.60 kJ = 1900.0 kcal`, `protein = 48.0 g`, `fat = 77.0 g`, `carbohydr. = 351.0 g`).
3. **Fallback & cabang `Fix values` (`src-tauri/src/core.rs:399-409`)**:
   - Dalam mode `Fix values` (`use_12_30_58 = false`), `core.rs:399` memakai langsung `dge2000.rcd[0]`: `energy = 1900.0` (`2185.3 / 1900.0 = 115.0%`), `carbohydr. = 351.0` (`271.7567 / 351.0 * 100 = 77.42% -> 77.4%`) — persis yang tertulis di `noname.rtf:102-103`.
   - Bahkan dalam mode `Calculated` (`use_12_30_58 = true`), karena `targetEnergyKcal == null`, `core.rs:400-402` fallback ke `rec_vals[0] = 7949.6 kJ` (`1900.0 kcal`), menghasilkan `fat = 64.5 g` (`96.7%`) dan `carbohydr. = 271.2 g` (`100.2%`) yang juga meleset dari native.
4. **Filter salah pada tabel ringkasan (`ui/modals.js:2047-2055`)**:
   `nutrisurvey-m1` menyaring `res.rows` memakai `state.printNutrientIndices` (`[0, 4]`), sehingga hanya `energy` dan `carbohydr.` yang tampil di `Nutrient analysis` sementara protein, fat, dan 20+ zat gizi aktif lainnya hilang.

---

### 2.4 Spesifikasi Eksak Secondary Reports & Data Exports

1. **`Calculations > Analysis of several food records` (`TManalys__OKBtnClick @ 0x4f9fb4`, `L78821-83286`)**:
   - **3 Mode Radio** (`Textausgabe 0x2e4`, `Excel 0x2fc`, `Grafikausgabe 0x2f4`) dengan mutual exclusion (`TextausgabeClick @ 0x4fef90` mematikan checkbox Excel; `ExcelClick @ 0x4fefdc` mematikan checkbox Text; `GrafikausgabeClick @ 0x4ff028` mematikan seluruh checkbox).
   - **Mode `Only diagram` (`0x2f4 == 1`, `L81833-81841`)**: Set `*PTR_DAT_0057f1f4 = "%Vergleich"`, membuka `TGrafikForm`.
   - **Mode `Text` (`L79128-79170, L79500-79550, L81757-81830`)**:
     - Jika `Kommentar1` (`0x2f8 == 1`): membaca baris 4 `comment.dat`, menulis judul `Comment to the food record` (`sprache[0066]`), dan memanggil `FUN_00495504()`.
     - Header RTF default: `{\rtf1{\fonttbl{\f0\fnil Times New Roman;}}\paperw11906\paperh16838\marglsxn1133\margrsxn1133\margtsxn1133\margbsxn1133\f0\fs24`.
     - Jika `AusgabeLM` (`0x2e0 == 1`, "Food records"): mencetak banner `69 '='`, judul `\b\fs30\qc Total analysis of several food records\fs24\b0\par\ql `, `69 '='`, header `\tqc\tx5670\tqc\tx7938 Food\tAmount\t<Nut1_short> \par\pard `, `78 '_'`, isi `\tqdec\tx5670\tqdec\tx7938 ` (atau `\tqdec\tx4670\tqdec\tx7938 ` saat `0xed8 != 0`), serta menyembunyikan baris `"Number of food records"` (`L81808`). Jika `AusgabeLM == 0`, mencetak `Number of food records <N>`.
     - Merata-ratakan seluruh zat gizi aktif (`/= count`) dan memanggil `FUN_0048d8d0()` -> `FUN_0048cd4c()` (atau `FUN_00495504()`).
   - **Mode `Excel` (`0x2fc == 1`, `L79172-83237`)**: Menggabungkan hingga 4 bagian TSV dan memanggil **`FUN_0048d24c()` (`excel.txt`)**:
     - `result.txt` (selalu): `"Tabulated evaluation of several food records"`, kolom plan/days/energi/seluruh nutrien + `%` + metadata baris `'a '` (`Name`, `Age`, `Height (cm)`, `Weight (kg)`, `Sex`, `Basal (kJ)`, `Additional (kJ)`, `Sum (kJ)`). Jika `Nicht_Berechenbar` (`0x304 == 1`), menghitung `% of Foods which couldn't be calculated` per zat gizi $u$ yang bernilai `< 0` sebagai $\sum \frac{100.0}{\text{total\_energy}} \cdot \text{food\_energy} \cdot \frac{\text{amount}}{100.0}$.
     - `meals.txt` (jika `Mahlzeitenanalyse 0x300 == 1`): rata-rata zat gizi per meal (`9,2`) dan % energi makro (`3,0`).
     - `lm.txt` (jika `AusgabeLM_Excel 0x310 == 1`): rincian makanan; jika `Aufloesung_Rez` (`0x314 == 1`) meng-unroll `_`/`X`/`Y` via `rezepte.dat` + `ausbeute.dat` (`lm1.txt -> lm.txt`); `RadioGroup1 == 0` (`detailed`) mencetak per-record, `== 1` (`compiled`) menggabungkan kode makanan identik lintas record.
     - `group.txt` (selalu): distribusi 21x10 food group per record + isi `gruppen.dat`.

2. **`Calculations > Shopping list` (`TEinkauf__BitBtn1Click @ 0x4f8c9c`, `L77903-78757`)**:
   - Meng-clamp `Factor` (`Edit1`) ke `[0, 10000]` (di luar rentang kembali ke `1.0`).
   - Membaca banyak `.epl`, mengali gram dengan `factor`, meng-unroll resep `_`/`X`/`Y` melalui `rezepte.dat` & `ausbeute.dat`.
   - Menggabungkan item berdasar `code` (maks 30.000 slot), mengurutkan via `FUN_0048c8a0`, mengelompokkan ke **23 grup makanan utama** (`sprache[0175..0197]`), dan memformat gram **integer (0 desimal)** (`FUN_004076b3(5, 0, ...)` + `" g"`).
   - `CheckBox1` (`Excel`): jika dicentang memanggil `FUN_0048d24c()` (`excel.txt`), jika tidak memanggil `FUN_0048cd4c()` (`noname.rtf`, header A4 `Times New Roman`, `\f0\fs30\b Your shopping list...`).

3. **`Food > Change a recipe...` (`TRezepte__Button2Click @ 0x50c9b8`, `L93160-93293`)**:
   - Verbatim RTF: `{\rtf1{\fonttbl{\f0\fnil Times New Roman;}}\paperw11906\paperh16838\marglsxn1133\margrsxn1133\margtsxn1133\margbsxn1133\f0\fs30\b <RecipeName[9..]>\fs24\b0\par\par `.
   - Hanya mencetak daftar bahan (`<col3> g \t<col2>\par ` atau `<col3> g \t<col2> (<col4>)\par ` bila catatan `col 4` ada) diikuti baris-baris non-kosong `Memo1` (`+0x2e0`), lalu `FUN_0048cd4c()`.
   - **Penting**: Native **tidak** mencetak total zat gizi maupun skema/persen retention di `TRezepte__Button2Click`, dan tidak punya tombol export CSV/Excel.

4. **`Extras > Individual anthropometric assessment` (`Tanth_cf__DruckenClick @ 0x577834`, `L169058-169166`)**:
   - Verbatim RTF (menyertakan charset Turki `f40`): `{\rtf1{\fonttbl{\f0\fnil Times New Roman;}{\f40\froman\fcharset162\fprq2 Times New Roman Tur;}}\paperw11906\paperh16838\marglsxn1133\margrsxn1133\margtsxn1133\margbsxn1133\pard\f0\fs30\b Individual anthropometric assessment\b0\fs24\par `.
   - Blok subjek (`\par \tql\tx3000 `): `<Family name> <First name>`, `<Date of Birth> (<Age>)`, `<Additional Information / Memo1>`, `<Girl | Boy>` (menghapus `'&'`).
   - Blok tabel `\f0\fs26\b Result:\b0\fs24\par\par ` dengan `\tqc\tx2300\tqc\tx3700\tqc\tx4800\tqc\tx5800\tqc\tx6800\tqc\tx7800\tqc\tx8800 `, namun loop `Tanth_cf__P_` hanya membaca **kolom `0..5`** (`Examination date`, `Weight (kg)`, `Length/ Height (cm)`, `WAZ`, `HAZ`, `WHZ`), sehingga kolom `6..7` (`BMI`, `BMIZ`) tidak dicetak di RTF.

5. **`File > Export`, `Save as`, & `Food > Save foods in a file`**:
   - **Tidak ada `File > Export`** pada `TMain` (`Datei2` di `tmain_dfm.txt:1380-1431` hanya `New`, `Open...`, `Save`, `Save as...`, `Exit`, MRU 1–4). `Save as...` (`0x55d140`) hanya memanggil `Speichern2Click` untuk menulis `.epl`.
   - `Food > Save foods in a file` (`TMain__Lebensmittelausgeben1Click @ 0x562320`, `L154180-154369`) menulis seluruh `bls.dat` ke `lebensmittel.txt` dengan header kolom `Code`, `kJ`, seluruh zat gizi, `Standard portion:`, `Kitchen waste`, `Synonyms`, dan porsi.
   - `TMainForm__FileSaveAs @ 0x48877c` (`L774-847`) di viewer internal memungkinkan simpan ulang sebagai `.rtf` atau `.txt`.

6. **Laporan Sekunder Aktif Lainnya & Template**:
   - `Foods for deficit supply` (`TMain__Defizitdeckung1Click @ 0x560458`, `L152339-152485`): Header A4 `Times New Roman`, judul `sprache[0092]` (`With the following foods you can fullfill the deficits`), membaca `deckung.dat`, `FUN_0048cd4c()`.
   - `Food group distribution` (`TMain__Lebensmittelgruppenverteilung1Click @ 0x5607b8`, `L152486-153343`): Unroll resep `_`/`X`/`Y`, 21 grup + `gruppen.dat`, dikirim ke **`FUN_0048d24c()` (`excel.txt`)** (terverifikasi dari file asli `NUTRISURVEY\excel.txt`), bukan RTF.
   - `Food Frequency > Print` (`TMain__Ausdrucken1Click @ 0x563e8c`, `L155600-155728`): Membaca `foodfreq.dat`, membuat grid kotak frekuensi (`1 2 3 4 5 6   1 2 3 4 5 6   1 2 3`) dengan border paragraf RTF `\keep\box\brdrs\brdrw15\brsp20\brdrcf1 \brdrbtw\brdrs\brdrw15 \tqr\tx9700` -> `FUN_0048cd4c()`.
   - `Food Search` (`TSearch__Suche @ 0x4f45ec`, `L76147-76888`): Header A4 `Times New Roman`, `\tqr\tx6000\tqr\tx8500`, kolom kriteria yang dipilih (per `100 g` atau `Portion`), opsional dikelompokkan per grup (`CheckBox2`) -> `FUN_0048cd4c()`.
   - `Energy requirement` (`TEnergy__Button2Click @ 0x573e58`, `L166858-168021`): Header A4 `Times New Roman` + `f40`, `\b0\fs24\tql\tx3200 `, rincian demografi, aktivitas 24 jam, BMR/Total/Recommended, rentang BMI -> `FUN_0048cd4c()`.
   - `ENA Survey` (`TAnthro_f`, aktif via toolbar `SpeedButton4` `0x480`) & `Double Entry` (`Tdoublef__BitBtn1Click @ 0x522af4`, `L109423-109942`): Ekspor Excel (`FUN_0048d24c`), laporan naratif Word (`model_nutrition_assessment_report.rtf`), `PlausibilityReport`, `data_form_*.rtf`, `RandomNumberTable`, `ReportEnumerators`, `AssignCluster`, dan `ClipboardButtonClick`.
   - `TOptionen` + `template.dot` + `zwischen.dat`: `template.dot` (19.968 byte, header: `"If you open the file template.dot in the NutriSurvey directory you can change this heading for your next printouts or remove the template under Extras/Options ."`) digabungkan melalui `zwischen.dat` -> `ausgabe.exe` saat `FUN_0048cd4c()` dipanggil pada mode `'ww'`.

---

### 2.5 Spesifikasi Eksak 4 (+1) Jendela Grafik (`Print` & `Clipboard`)

Seluruh jendela grafik native adalah **custom GDI `TCanvas` renderer** (bukan `TChart`/TeeChart, bukan WMF/EMF), menggunakan font `'Times New Roman'` di atas `TImage` (`613x369` dasar) dalam `TScrollBox`:
- **Mekanisme `PrintClick` (identik 50 byte pada ke-4 jendela cetak)**: `FUN_00426988()` (`Printers.Printer`) -> `FUN_00425ff0()` (`BeginDoc`, **tanpa `TPrintDialog`**) -> `DrawSign(Self, Sender, Printer.Canvas)` (mengubah `*PTR_DAT_0057f470` dari `fak = 1` ke **`fak = 7`** sehingga koordinat GDI vektor diskalakan 7x ke DPI printer) -> `FUN_00426078()` (`EndDoc`).
- **Mekanisme `Button1Click` (`&Clipboard`, identik 54 byte pada ke-5 jendela)**: `FUN_00431680()` (`Clipbrd.Clipboard`) -> `Clipboard.Assign(Image.Picture)` (`CF_BITMAP`) -> `MessageDlg` (`sprache.dat` `0462` atau `0838`).

| Jendela Grafik | Handler `Print` (`fak=7`) | Handler `Clipboard` (`CF_BITMAP`) | Perilaku & Spesifikasi Visual Eksak |
|---|---|---|---|
| `TGrafikForm` (`all_dfms.txt:886-893`) | `TGrafikForm__PrintClick @ 0x499a10` (`L11035-11050`) -> `DrawSign @ 0x499a44` (`L11054-11489`) | `TGrafikForm__Button1Click @ 0x49a604` (`L11584-11599`); plus auto-clipboard senyap di `FormCreate @ 0x49a44c` (`L11555-11564`) | Batang horizontal % pemenuhan rekomendasi dengan kotak acuan `(100 %)` (`100..300 * fak`), garis vertikal `100%`, warna kategori nutrisi, mini-chart perbandingan makronutrien (`protein 12%`, `fat 30%`, `carbohydr. 58%` hijau vs aktual merah). Bila `*PTR_DAT_0057f1f4 == "%Vergleich-comb"` (dari `GesamtanalyseganzClick` saat `0xe32 == 'g'`), menyalin `Image.Picture` ke Clipboard secara diam-diam tanpa menampilkan jendela atau `MessageDlg`. Auto-refresh aktif bila `*PTR_DAT_0057ef10 == 'y'`. |
| `TGrafikFormN` (`all_dfms.txt:920-934`) | `TGrafikFormN__PrintClick @ 0x56f84c` (`L163889-163904`) -> `DrawSign @ 0x56f880` (`L163908-165150`) | `TGrafikFormN__Button1Click @ 0x571278` (`L165245-165260`) | Diagram batang hijau (`0x8000`) kontribusi zat gizi terpilih per `Foods` (`RadioButton1`), `Food groups` (`RadioButton2`), atau beberapa file `.epl` (`FileListBox1`), **meng-unroll resep `_`/`X`/`Y` dari `rezepte.dat`**, kotak acuan `(100 %)` (`160..560 * fak`), tanpa batasan 60 item. |
| `TGrafikFormG` (`all_dfms.txt:894-919`) | `TGrafikFormG__PrintClick @ 0x4f09a0` (`L73926-73941`) -> `DrawSign @ 0x4f0b38` (`L74000-74950`) | `TGrafikFormG__Button1Click @ 0x4f2ab0` (`L75105-75120`) | Simulasi kurva penurunan/kenaikan berat badan (`29310 kJ/kg`) dua diet (biru & merah), judul bold size 13 (`sprache[133]` / `sprache[160]`), sumbu `kg` & `Weeks`, legenda `"<kcal> Kcal"`, dan keterangan PAL/aktivitas di dalam kanvas gambar. |
| `TGrafikanthro` (`all_dfms.txt:875-885`) | `TGrafikanthro__PrintClick @ 0x4eb604` (`L70615-70630`) -> `DrawSign @ 0x4ebc44` (`L70841-73789`) | `TGrafikanthro__Button1Click @ 0x4f0470` (`L73833-73848`) | Kurva referensi pertumbuhan WHO/NCHS (`Median`, `±1 SD`, `±2 SD`, `±3 SD`) untuk `Weight-for-Age`, `Height-for-Age`, `Weight-for-Height` (`kg`/`cm` vs `Months`/`cm`) beserta titik/garis hijau pengukuran anak (single visit `*_is` maupun multi-visit). |
| `TGrafik_dbform` (`all_dfms.txt:935-945`) | *(Tidak ada tombol `Print`)* | `TGrafik_dbform__Button1Click @ 0x51cea8` (`L105348-105363`) | Chart database klien (`TClientform`). **Hanya memiliki `&Clipboard`** (`CF_BITMAP` + `MessageDlg`); tidak memiliki fitur `Print`. |

---

## Bagian 3: Tabel Matriks Celah (`Native` vs `nutrisurvey-m1`)

Seluruh baris celah di bawah ini menggunakan **tepat 5 tag celah wajib**:
- `[WRONG_HEADER_OR_TITLE]`
- `[MISSING_COLUMNS_OR_SUBTOTAL]`
- `[WRONG_INTERPRETATION_OR_FORMULA]`
- `[BROKEN_LAYOUT_OR_TYPOGRAPHY]`
- `[MISSING_PRINT_FEATURE]`

| No | Fitur / Komponen | Tag Celah | Status | Referensi Native (Fungsi / Alamat / Baris) | Target File & Implementasi Saat Ini di `nutrisurvey-m1` | Catatan Perbaikan & Verifikasi Statis |
|---|---|---|---|---|---|---|
| 1 | **Engine RTF Bersama (`buildNutrientResultRtf` / `buildRtfFromSections`)** | `[BROKEN_LAYOUT_OR_TYPOGRAPHY]` | **FIXED (MATCH)** | `TMain__Gesamterstellen @ 0x55f064` (`L151652-151759`), `FUN_0048d8d0 @ 0x48d8d0` (`L5144-5185`), `TMain__Drucken1Click @ 0x55d168` | `ui/modals.js:RTF_A4_PREAMBLE`, `RTF_A4_TUR_PREAMBLE`, `buildNutrientResultRtf`, `buildRtfFromSections` | Menggunakan preamble A4 (`\paperw11906\paperh16838`), margin `1133` twips, font `Times New Roman`, `\tqc`/`\tqdec`/`\tql`/`\tqr`, garis 69 `=` / 78 `_`, padding angka/persen tetap (`padStart(9)`/`padStart(5)`), spasi `'  g'`, serta cabang `recommended <= 0` (`\tab -\tab -` tanpa tag `( 0%)`, termasuk baris `alcohol`). |
| 2 | **Right-Panel Print (`Druck dieses Kastens`) — Judul & Sub-header** | `[WRONG_HEADER_OR_TITLE]` | **FIXED (MATCH)** | `TMain__Drucken1Click @ 0x55d168` (`L149884-149965`); `sprache.dat` `0051`/`0052`/`0053`/`0056` | `ui/modals.js:openPrintoutModal` (`boxOnly = true`); `ui/header.js` | Judul bold `\fs30` sesuai mode (`Total analysis of the food record:  <path>`, `100 g <food> contains:`, `Sum for this meal: <meal>`, `Percentage comparison...`), tanpa sub-header kolom `Nutrient Value`, `\fs24\tqdec\tx3000`. |
| 3 | **Right-Panel Print — Mode `FA`/`MA`/`NC`/`A%`** | `[WRONG_INTERPRETATION_OR_FORMULA]` | **FIXED (MATCH)** | `TMain__FormActivate @ 0x5595b0`, `TMain__Zwischenanalyse @ 0x55e1ec`, `TMain__Drucken1Click`, `FUN_00489234` | `src-tauri/src/core.rs` (`analyze_single_food`, `analyze_meal`); `src-tauri/src/main.rs` (`write_and_open_tsv`); `ui/modals.js`; `ui/header.js` | `FA` dihitung per `100.0 g`; `MA` tidak membagi dengan `days`; `NC` mengekspor TSV `excel.txt` lewat `write_and_open_tsv`; `AN` saat tanpa rekomendasi menampilkan `"      - %"`. |
| 4 | **Core Printout (`Ctrl+P` / Report) — Judul, Heading & Banner** | `[WRONG_HEADER_OR_TITLE]` | **FIXED (MATCH)** | `TMain__Gesamterstellen @ 0x55f064` (`L151657-151787`); `FUN_0048d8d0 @ 0x48d8d0` (`L5144-5179`) | `ui/modals.js:openPrintoutModal` (`boxOnly = false`), `buildNutrientResultRtf` | Banner 69 `=`, judul `"Analysis of the food record"` (atau `"... for <name>"`), header `Food\tab Amount\tab ...` (tanpa spasi sebelum `Amount`), 78 `_`, heading bold `\b ...\b0\par \par ` (1 baris kosong), banner `Result` dimulai `\pard ` (`leadingBlank: false`), dan tabel 2-baris (`Nutrient | analysed | recommended | percentage`). |
| 5 | **Core Printout — Kolom Nutrien Makanan, Porsi & Subtotal `Meal analysis:`** | `[MISSING_COLUMNS_OR_SUBTOTAL]` | **FIXED (MATCH)** | `TMain__Gesamterstellen @ 0x55f064` (`L151681-152210`); `TMain__Zwischenanalyse`; `FUN_0048d8d0` | `ui/modals.js:openPrintoutModal` | Mencetak `[Nut1]` & `[Nut2]` per item (`padStart(7)` / `padStart(6)`, spasi `'  g'`, desimal `,`, `Amount` mempertahankan teks mentah e.g. `7.5 g`), inline `(<portion>)` + `\fs20`, subtotal `Meal analysis:` (spasi tunggal `' g'`, desimal `,`) + `\par\par\par ` (2 baris kosong), serta seluruh `displayIndices` di tabel `Result`. |
| 6 | **Core Printout — Makronutrien `%`, Rentang Label & Rumus `tktp_3days_case.epl`** | `[WRONG_INTERPRETATION_OR_FORMULA]` | **FIXED (MATCH)** | `FUN_0048d6ec`, `FUN_0048a778`, `FUN_0048d8d0`, `FUN_0048a0a0`, `winebis.ini` | `src-tauri/src/main.rs:load_dataset`; `ui/app.js:loadFolder`, `openEplPath`, `savePlan`; `ui/state.js`; `ui/modals.js` | Memuat default `winebis.ini` (`0x0D9F` = `dge.rcd`, `0x0C92 == 'B'` -> `use123058 = true`, `0x0E34..0x0E36` = `[0, 4]`) saat `!userTouchedPrefs` & menyimpannya setelah fallback, IPC `{ input: ep }`, parsing `recGroupIndex` (`a <days><recGrp>`), profil aktivitas/PAL/`name`, float `targetEnergyKcal` (`2324,8 kcal`), tag `(<macro_pct>%)`, rentang `(12 %) ` / `(< 30 %) ` / `(> 55 %) `, dan `roundHalfEven` 0 desimal (0 selisih `L000..L221` vs `native.rtf` pada kasus TKTP 3 hari). |
| 7 | **`Options` — `Print with diagram`, `template.dot` & Preview `TMainForm`** | `[MISSING_PRINT_FEATURE]` | **PARTIAL** | `TOptionen` (`L102866-103032`); `FUN_0048cd4c`; `TMainForm` (`L589-1390`) | `ui/modals.js` (`openOptionsModal`, `openRtfPreviewModal`); `ui/state.js`; `src-tauri/src/main.rs` (`write_and_open_rtf`, `save_cp1252_file`) | Checkbox `Print with diagram`, auto-clipboard `%Vergleich-comb`, dan preview `TMainForm` (`Save As .rtf/.txt` via `save_cp1252_file` + `Print...`) sudah diimplementasikan. Binary OLE merge `template.dot` tidak dilakukan di M1 karena `ausgabe.exe` tidak tersedia; preferensi template tetap tersimpan dan tampil pada preview. |
| 8 | **`Analysis of several food records` (`TManalys`) — Mode Excel/Diagram/Comment** | `[MISSING_PRINT_FEATURE]` | **FIXED (MATCH)** | `TManalys__OKBtnClick @ 0x4f9fb4` (`L78821-83286`), `GrafikausgabeClick` | `ui/modals_extra.js` (`openMultiAnalysisModal`, `openMultiDiagramModal`) | Jalur `Excel` -> `write_and_open_tsv` (`excel.txt`), jalur `Text` -> `openRawRtf`, checkbox `Comment` (`footerLines[2]`), serta `Only diagram` dengan tombol `Clipboard` (PNG putih) + `Print`. |
| 9 | **`TManalys` — Sub-tabel & Rumus `Nicht_Berechenbar` / `Meals` / `Groups`** | `[MISSING_COLUMNS_OR_SUBTOTAL]` | **FIXED (MATCH)** | `TManalys__OKBtnClick` (`result.txt`, `meals.txt`, `lm.txt`, `group.txt`) | `src-tauri/src/core.rs:parse_epl_rec_and_profile`, `unroll_recipe_items`; `src-tauri/src/main.rs:run_multi_analysis_cmd`; `ui/modals_extra.js` | Menghasilkan demografi/BMR/PAL per `.epl`, `target_energy_kcal`, formula native `Nicht_Berechenbar`, sub-tabel `Meal evaluation`, `Food records` (`detailed`/`compiled` + unroll resep `_`/`X`/`Y`), dan 21+ grup makanan. |
| 10 | **`TManalys` — Layout RTF Mode Text** | `[BROKEN_LAYOUT_OR_TYPOGRAPHY]` | **FIXED (MATCH)** | `TManalys__OKBtnClick` (`L79501-79550`, `L81808`) | `ui/modals_extra.js:openMultiAnalysisModal` (`Text` mode) | Memakai preamble A4 `Times New Roman`, banner 69 `=`, judul `"Total analysis of several food records"`, 78 `_`, `\tqc`/`\tqdec`, dan `buildNutrientResultRtf`. |
| 11 | **`Shopping list` (`TEinkauf`) — Unroll Resep, Factor & Pembulatan** | `[WRONG_INTERPRETATION_OR_FORMULA]` | **FIXED (MATCH)** | `TEinkauf__BitBtn1Click @ 0x4f8c9c` (`L77903-78757`) | `src-tauri/src/main.rs:build_shopping_list_cmd`; `ui/modals_extra.js:openShoppingListModal` | Meng-unroll resep `_`/`X`/`Y` via `unroll_recipe_items`, clamp `factor` `[0..10000]`, dan pembulatan gram integer (`round()`). |
| 12 | **`Shopping list` — 23 Grup Makanan, Excel TSV & Header** | `[MISSING_COLUMNS_OR_SUBTOTAL]` / `[MISSING_PRINT_FEATURE]` / `[WRONG_HEADER_OR_TITLE]` | **FIXED (MATCH)** | `TEinkauf__BitBtn1Click` (`L78544-78735`), `sprache[0175..0197]` | `ui/modals_extra.js:openShoppingListModal` | Judul `"Your shopping list:"` / `"(Factor ...)"` + `"Food records: ..."`, dikelompokkan per `FOOD_GROUPS`, serta mendukung output `Excel` (`excel.txt` TSV) dan RTF A4. |
| 13 | **`Change a recipe...` (`TRezepte`) — Catatan Bahan & `Memo1`** | `[MISSING_COLUMNS_OR_SUBTOTAL]` / `[WRONG_HEADER_OR_TITLE]` / `[BROKEN_LAYOUT_OR_TYPOGRAPHY]` | **FIXED (MATCH)** | `TRezepte__Button2Click @ 0x50c9b8` (`L93160-93293`) | `src-tauri/src/core.rs` (`RecipeIngredient.notes`, `parse_rezepte`, `save_rezepte`); `ui/modals_extra.js:openRecipesModal` | Mencetak judul `"Printing out of composition"` + nama resep, daftar bahan (`g`, `name`, `(notes)` `col 4`), serta `rec.notes` (`Memo1`) tanpa total nutrisi/retention tambahan (sesuai native). |
| 14 | **`Individual anthropometric assessment` (`Tanth_cf`) — Kolom & Header RTF** | `[MISSING_COLUMNS_OR_SUBTOTAL]` / `[WRONG_HEADER_OR_TITLE]` / `[BROKEN_LAYOUT_OR_TYPOGRAPHY]` | **FIXED (MATCH)** | `Tanth_cf__DruckenClick @ 0x577834` (`L169058-169166`) | `ui/modals_extra.js:openAnthroModal` (`#an-print`) | Menggunakan `RTF_A4_TUR_PREAMBLE`, judul `"Individual anthropometric assessment"`, blok subjek (`Name`, `DOB (Age)`, `Additional Information`, `Girl`/`Boy`), dan tabel 6 kolom `Exam. date .. WHZ`. |
| 15 | **`Food group distribution (%)` — Pipeline Excel TSV & Unroll Resep** | `[MISSING_PRINT_FEATURE]` / `[WRONG_INTERPRETATION_OR_FORMULA]` | **FIXED (MATCH)** | `TMain__Lebensmittelgruppenverteilung1Click @ 0x5607b8`; `NUTRISURVEY\excel.txt` | `src-tauri/src/main.rs:get_food_group_distribution`; `ui/modals.js:openFoodGroupsModal` | Meng-unroll resep `_`/`X`/`Y` terlebih dahulu dan mengekspor 21+ grup ke `excel.txt` TSV via `write_and_open_tsv`. |
| 16 | **`Foods for deficit supply` (`Ctrl+D`)** | `[WRONG_HEADER_OR_TITLE]` / `[BROKEN_LAYOUT_OR_TYPOGRAPHY]` | **FIXED (MATCH)** | `TMain__Defizitdeckung1Click @ 0x560458` (`L152339-152485`) | `ui/modals.js:openDeficitModal` | Menggunakan judul `"With the following foods you can fullfill the deficits"` dan engine RTF A4 `Times New Roman`. |
| 17 | **`Food Frequency > Print`** | `[BROKEN_LAYOUT_OR_TYPOGRAPHY]` | **FIXED (MATCH)** | `TMain__Ausdrucken1Click @ 0x563e8c` (`L155600-155728`) | `ui/modals_extra.js:openFfqModal` (`mode === "print"`) | Grid kuesioner `1 2 3 4 5 6   1 2 3 4 5 6   1 2 3` dengan kotak paragraf RTF `\keep\box\brdrs... \tqr\tx9700`. |
| 18 | **`Food > Search` Print** | `[BROKEN_LAYOUT_OR_TYPOGRAPHY]` / `[MISSING_COLUMNS_OR_SUBTOTAL]` | **FIXED (MATCH)** | `TSearch__Suche @ 0x4f45ec` (`L76147-76888`) | `ui/modals.js:openFoodSearchModal` | Kolom output dinamis sesuai kriteria pencarian aktif (termasuk mode per grup) dengan `\tqr\tx6000\tqr\tx8500` A4 `Times New Roman`. |
| 19 | **`Save foods in a file` (`lebensmittel.txt`) & Dead `save_csv`** | `[MISSING_COLUMNS_OR_SUBTOTAL]` / `[MISSING_PRINT_FEATURE]` | **FIXED (MATCH)** | `TMain__Lebensmittelausgeben1Click @ 0x562320`; `TMain` `Datei2` | `src-tauri/src/core.rs:export_foods_txt`, `import_foods_txt`; `src-tauri/src/main.rs` | Menulis header `Tabulated listing of all foods` + nama kolom lengkap; `import_foods_txt` melewati header dan membaca `kitchen_waste`; dead command `save_csv` dihapus. |
| 20 | **`Energy requirement` (`Ctrl+E`) Print** | `[MISSING_PRINT_FEATURE]` | **FIXED (MATCH)** | `TEnergy__Button2Click @ 0x573e58` (`L166858-168021`) | `ui/modals.js:openEnergyModal` | Tombol `Print` ditambahkan (`TEnergy`) yang menyusun laporan RTF A4 (`RTF_A4_TUR_PREAMBLE`) demografi, aktivitas, BMR/Total/Recommended, dan rentang BMI. |
| 21 | **Chart 1: `TGrafikForm` (`Ctrl+G`) — Print, Clipboard Theme & `%Vergleich-comb`** | `[BROKEN_LAYOUT_OR_TYPOGRAPHY]` / `[MISSING_PRINT_FEATURE]` | **FIXED (MATCH)** | `TGrafikForm__PrintClick`, `Button1Click`, `FormCreate` (`L11035-11602`) | `ui/modals.js` (`buildMainChartSvg`, `openChartModal`, `copySvgToWhiteClipboard`); `ui/styles.css` (`@media print`) | `copySvgToWhiteClipboard` merender PNG berlatar putih & teks hitam; `@media print` memaksa latar putih/teks hitam; `printWithDiagram` memicu `%Vergleich-comb` senyap saat report dicetak. |
| 22 | **Chart 2: `TGrafikFormN` (Nutrient Sorting) — Clipboard Teks & Unroll Resep** | `[WRONG_INTERPRETATION_OR_FORMULA]` / `[BROKEN_LAYOUT_OR_TYPOGRAPHY]` | **FIXED (MATCH)** | `TGrafikFormN__PrintClick`, `DrawSign`, `Button1Click` (`L163889-165263`) | `src-tauri/src/main.rs:compute_nutrient_sorting_cmd`; `ui/modals.js:openSortModal` | `unroll_recipe_items` diterapkan; batasan `slice(0, 60)` dihapus; `Clipboard` menyalin gambar PNG putih via `copySvgToWhiteClipboard`. |
| 23 | **Chart 3: `TGrafikFormG` (Weight Curve) — Clipboard Teks & Elemen Chart** | `[WRONG_INTERPRETATION_OR_FORMULA]` / `[BROKEN_LAYOUT_OR_TYPOGRAPHY]` | **FIXED (MATCH)** | `TGrafikFormG__PrintClick`, `DrawSign`, `Button1Click` (`L73926-75123`) | `ui/modals.js:openWeightDiagramModal` | SVG memuat judul native, grid tick sumbu `kg`/`Weeks`, legenda `<kcal> Kcal`, keterangan PAL/sport; `Clipboard` menyalin bitmap PNG putih. |
| 24 | **Chart 4: `TGrafikanthro` — Clipboard Stub Palsu & Data Kurva WHO/NCHS** | `[MISSING_PRINT_FEATURE]` / `[WRONG_INTERPRETATION_OR_FORMULA]` / `[BROKEN_LAYOUT_OR_TYPOGRAPHY]` | **FIXED (MATCH)** | `TGrafikanthro__PrintClick`, `DrawSign`, `Button1Click` (`L70615-73851`) | `src-tauri/src/core.rs:compute_anthro_curve_series`; `src-tauri/src/main.rs:get_anthro_curves_cmd`; `ui/modals_extra.js` | Plot SVG diganti dengan kurva referensi WHO/NCHS (`Median`, `±1..±3 SD`) + titik/garis pengukuran anak; tombol `Clipboard` menyalin PNG putih asli (tidak lagi stub). |
| 25 | **Modul `ENA Survey` (`TAnthro_f`), `Tdoublef`, & Form Tersembunyi (`TClientform`, `TSB_form`, `Tausdruck`, `TDiet*`)** | `[MISSING_PRINT_FEATURE]` | **OUT_OF_SCOPE** | `TAnthro_f` (`L121553`); `Tdoublef` (`L109423`); `TClientform` (`L157192`); `TSB_form`; `Tausdruck`; `TDiet*` | `ui/header.js:236-314` | Modul ENA Survey / Double-entry / Client-DB / Mail-merge / Auto-diet belum diimplementasikan di M1 (di luar cakupan perbaikan print/report ini; arsitektur tidak ditambah modul baru). |
| 26 | **Grid Clipboard (`Cut`/`Copy`/`Paste`)** | `[MISSING_PRINT_FEATURE]` | **MATCH (functional)** | `TMain__Ausschneiden1Click @ 0x55db40`, `Einfgen2Click @ 0x55ddb0` (`L150183-150573`) | `ui/state.js`; `ui/grid.js`; `ui/app.js` | Parity fungsional terpenuhi di memori & clipboard OS (`text/plain` TSV); file pertukaran eksternal `zwischen.dat` tidak digunakan secara sengaja oleh arsitektur modern M1. |

---

## Ringkasan Verifikasi Pasca-Perbaikan (Tanpa Compile Rust)

- Mematuhi batasan mutlak: tidak menjalankan `cargo build`, `cargo test`, `cargo check`, maupun bundling Tauri.
- Seluruh pengecekan statis dijalankan pasca-perubahan terakhir:
  - Syntax JS (`node --check`) pada 7 berkas `ui/*.js`.
  - Keseimbangan delimiter Rust & pencocokan seluruh `invoke(...)` UI terhadap `generate_handler![]` pada `src-tauri/src/main.rs`.
  - Diff RTF 1:1 Playwright headless (`tktp_3days_case.epl` + data `winebis.ini`/`dge.rcd`/`bls.dat` terhadap `native.rtf`): `0` selisih karakter pada seluruh baris konten `L000..L221` (termasuk `energy 2324,8 kcal`, `water -`, `protein 68,7  g(12 %)`, `fat 78,9  g(< 30 %)`, `carbohydr. 331,9  g(> 55 %)`, `alcohol -`, mikronutrien `dge.rcd`, jarak baris heading/meal, `Amount`, dan koma desimal), serta regresi `boxOnly` Right-Panel Print, `TManalys`, dan `Clipboard` bitmap PNG grafik.
