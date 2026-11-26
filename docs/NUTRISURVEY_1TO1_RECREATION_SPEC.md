# NUTRISURVEY FOR WINDOWS (NATIVE) -> `nutrisurvey-m1`
# BLUEPRINT SPESIFIKASI PARITAS 1:1 EXHAUSTIVE REVERSE-ENGINEERING

> **Sumber Kebenaran Native (Read-Only):** `D:\KULIAH-2\SAYANGG\NUTRISURVEY` (`nutrisurvey.exe` -> unpacked 32-bit Delphi PE `D:\KULIAH-2\SAYANGG\NUTRISURVEY-RE\10-unpacked\nutrisurvey.unpacked.exe`, `sprache.dat`, `winebis.ini`, `*.rcd`, `*.dat`, `diet.epl`, `help.chm`)
> **Target Codebase Audit:** `D:\KULIAH-2\SAYANGG\nutrisurvey-m1` (`ui/index.html`, `ui/icons.js`, `ui/header.js`, `ui/state.js`, `ui/app.js`, `ui/grid.js`, `ui/modals.js`, `ui/styles.css`, `src-tauri/src/main.rs`, `src-tauri/src/core.rs`)
> **Aturan Verbatim:** Seluruh label menu, caption form, tooltip, hotkey `&`, shortcut, opsi dropdown, nama kolom, pesan konfirmasi/error, dan daftar item ditulis **100% apa adanya** sesuai runtime aplikasi native berbahasa Inggris (disertai catatan fallback DFM berbahasa Jerman apabila relevan pada form tersembunyi/khusus). Tidak ada elemen yang disingkat.

---

## RINGKASAN ARSITEKTUR RUNTIME NATIVE (`nutrisurvey.exe`)

1. **Lokalisasi Runtime (`sprache.dat`):**
   - Pada DFM statis (resource `TPF0`), hampir seluruh form dan menu ditulis dalam bahasa Jerman (`EBISpro für Windows` / Delphi VCL).
   - Saat runtime, loader string `@ 0x469600..0x469a93` membaca blok bahasa Inggris setelah pembatas `'¥'` terakhir di `sprache.dat` ke array indeks 1-based `sp[1..1200]` (`SP_BASE = 0x2735ee0`, pointer global `[0x57f00c]` menunjuk ke `&sp[1]`).
   - Dalam `FormCreate` dan `FormActivate`, setiap form menimpa `Caption`, `Hint`, dan header `StringGrid` dari `sp[k]` via `TControl.SetText` (`0x436588`), `TControl.SetCaptionIfDiff` (`0x436620`), `TMenuItem.SetCaption` (`0x446b10`), atau `SetHint` (`0x403f8c`).
2. **Konfigurasi Persisten (`winebis.ini`):**
   - Berkas biner `8910` byte (`2` salinan struktur Pascal `4455` byte; blok aktif utama + cadangan/default). Menyimpan direktori aktif, `ColWidths` grid, unit energi (`'kJ'`/`'kcal'`), mode analisis, berkas `.rcd` aktif (`dge2000.rcd`), preset & daftar indeks 1-based tampilan nutrien (`Views 1..7` di offset `0x256, 0x336, 0x416, 0x4f6, 0x5d6, 0x6b6, 0x796`), path 4 berkas `.epl` terbaru (`MRU`), path MS-Word/OpenOffice & template `.dot`, serta nama berkas LP (`lp.lpf`, `lp.lpr`).
3. **Konstanta Skala & Konversi Kalkulasi:**
   - Rekor makanan `bls.dat`: `BLS_RECORD_SIZE = 1156` byte.
   - Rekor rekomendasi `*.rcd`: `RCD_RECORD_SIZE = 957` byte (`dge2000.rcd`, `dge.rcd`, `fao-who.rcd`, `rda.rcd`).
   - Faktor konversi energi: `KCAL_FACTOR = 4.184` (`kJ <-> kcal`).
   - Faktor Atwater pada ringkasan energi makronutrien (`UpdateRightPanel @ 0x55a9f3`): `Protein = 17 kJ/g`, `Fat = 37 kJ/g`, `Carbohydrate = 17 kJ/g`, `Alcohol = 29 kJ/g`.

---

## FASE 1: INVENTARISASI VERBATIM MENU, SUB-TOOLS, & TOOLBAR

### 1.1 Top Menu Bar (`TMain.MainMenu1`) — Lengkap hingga Sub-Menu Terdalam

Konvensi VCL: karakter `&` menandai huruf akselerator `Alt+<huruf>`; `Visible=False (FormCreate)` menandakan item disembunyikan secara programatik di `TMain.FormCreate @ 0x5586de..0x558774` kecuali diaktifkan pada distribusi/modul tertentu.

| Top Menu | Urutan | Field Name (DFM) | Teks Menu Verbatim (`Caption` Runtime) | DFM Caption Asli | Shortcut | Separator | Kondisi Runtime Aktif / Disabled / Hidden | Aksi / Handler |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1. `&File`** (`sp[501]`) | 1 | `Neu1` | `&New` (`sp[502]`) | `&Neu` | `Ctrl+N` (`16462`) | Tidak | Aktif selalu | `Neu1Click` (`0x55c558`): prompt save jika `Sicherb.Enabled`, bersihkan grid ke template kosong |
| | 2 | `ffnen1` | `&Open...` (`sp[503]`) | `Ö&ffnen...` | `Ctrl+O` (`16463`) | Tidak | Aktif selalu | `ffnen1Click` (`0x55ccac`): prompt save jika kotor, buka `TOpenDialog` (`*.epl`) |
| | 3 | `Speichern2` | `&Save` (`sp[504]`) | `&Speichern` | `Ctrl+S` (`16467`) | Tidak | Aktif pada menu (ikon toolbar `Sicherb` dimulai `Enabled=False` hingga ada edit) | `Speichern2Click` (`0x55ce48`): simpan ke file aktif atau fallback ke `Save as...` |
| | 4 | `Speichernunter1` | `S&ave as...` (`sp[505]`) | `Speichern &unter...` | Tidak ada | Tidak | Aktif selalu | `Speichernunter1Click` (`0x55d140`): buka `TSaveDialog` (`*.epl`, `ofOverwritePrompt`) |
| | 5 | `N4` | `-` | `-` | — | **Ya (Garis)** | Pemisah statis | — |
| | 6 | `Beenden2` | `&Exit` (`sp[507]`) | `&Beenden` | `Alt+F4` (`32883`) | Tidak | Aktif selalu | `Beenden2Click` (`0x55d6c0`): cek `Sicherb.Enabled`, tulis `winebis.ini`, tutup app |
| | 7 | `N6` | `-` | `-` | — | **Ya (Garis)** | Pemisah sebelum daftar MRU | — |
| | 8 | `N11` | `&1 <path .epl>` | `&1 ` | Tidak ada | Tidak | Aktif jika slot MRU #1 terisi | `NClick` (`0x55d740`): buka recent file #1 & geser MRU |
| | 9 | `N21` | `&2 <path .epl>` | `&2 ` | Tidak ada | Tidak | Aktif jika slot MRU #2 terisi | `NClick` (`0x55d740`): buka recent file #2 & geser MRU |
| | 10 | `N31` | `&3 <path .epl>` | `&3 ` | Tidak ada | Tidak | Aktif jika slot MRU #3 terisi | `NClick` (`0x55d740`): buka recent file #3 & geser MRU |
| | 11 | `N41` | `&4 <path .epl>` | `&4 ` | Tidak ada | Tidak | Aktif jika slot MRU #4 terisi | `NClick` (`0x55d740`): buka recent file #4 & geser MRU |
| **2. `&Edit`** (`sp[508]`) | 1 | `Ausschneiden1` | `&Cut` (`sp[509]`) | `A&usschneiden` | `Ctrl+X` (`16472`) | Tidak | Aktif selalu (hanya memproses jika sel grid fokus & bukan `Col<0`) | `Ausschneiden1Click` (`0x55db40`): tulis baris terseleksi ke `zwischen.dat` lalu geser/hapus baris |
| | 2 | `Kopieren1` | `C&opy` (`sp[510]`) | `&Kopieren` | `Ctrl+C` (`16451`) | Tidak | Aktif selalu | `Ausschneiden1Click` (`0x55db40`, deteksi `Sender=Kopieren1/SpeedButton23`): salin baris ke `zwischen.dat` |
| | 3 | `Einfgen2` | `&Paste` (`sp[511]`) | `&Einfügen` | `Ctrl+V` (`16470`) | Tidak | Aktif selalu | `Einfgen2Click` (`0x55ddb0`): sisip baris dari `zwischen.dat` ke posisi kursor |
| | 4 | `InhalteLschen1` | `&Delete contents` (`sp[512]`) | `Inhalte &Löschen` | `Ctrl+Del` (`16430`) | Tidak | Aktif selalu | `Lschen1Click` (`0x55e160`): hapus seluruh isi baris aktif (`Col 1..N`) |
| | 5 | `ZeileEinfgen1` | `Insert &line` (`sp[513]`) | `Zeile E&infügen` | `Ins` (`45`) | Tidak | Aktif selalu | `Leerzeile1Click` (`0x55dff8`): geser baris ke bawah & sisip baris kosong di kursor |
| | 6 | `LschenleererZeilen1` | `Delete &empty lines` (`sp[732]`) | `Löschen leerer &Zeilen` | Tidak ada | Tidak | Aktif selalu | `LschenleererZeilen1Click` (`0x563904`): hapus baris kosong berulang dalam plan |
| | 7 | `N2` | `-` | `-` | — | **Ya (Garis)** | Pemisah statis | — |
| | 8 | `berschriften1` | `&Headings...` (`sp[514]`) | `&Überschriften...` | `Ctrl+U` (`16469`) | Tidak | Aktif selalu | `berschriften1Click` (`0x55e1b4`): buka modal `TUberschriften` |
| | 9 | `TextzumPlan1` | `I&nformation for the food record` (`sp[718]`) | `&Informationen zum Plan` | Tidak ada | Tidak | Aktif selalu | `TextzumPlan1Click` (`0x5637f0`): buka InputBox `sp[248]`/`sp[249]` & update catatan plan |
| **3. `&Calculations`** (`sp[515]`) | 1 | `Energiebedarf1` | `&Energy requirement...` (`sp[516]`) | `Persönliche Daten/Energie&bedarf...` | `Ctrl+E` (`16453`) | Tidak | Aktif selalu | `Energiebedarf1Click` (`0x55e1d0`): buka modal `TEnergy` |
| | 2 | `Gesamtanalyseganz` | `&Printout of the current food record` (`sp[517]`) | `&Druckansicht Gesamtanalyse` | `Ctrl+P` (`16464`) | Tidak | Aktif selalu | `GesamtanalyseganzClick` (`0x560140`): hitung total & buka `TMainForm` (RTF viewer) / MS-Word / OpenOffice |
| | 3 | `MehrerePlne1` | `Analysis of &several food records...` (`sp[518]`) | `Gesamtanalyse mehrerer &Pläne...` | Tidak ada | Tidak | Aktif selalu | `MehrerePlne1Click` (`0x5601d0`): buka modal `TManalys` |
| | 4 | `Grafik1` | `Di&agram` (`sp[519]`) | `Gra&fik` | `Ctrl+G` (`16455`) | Tidak | Aktif selalu | `Grafik1Click` (`0x5601ec`): set mode `%Vergleich` & buka modal `TGrafikForm` |
| | 5 | `Kommentar1` | `&Individual printout of current food record` (`sp[520]`) | `&Kommentar` | `Ctrl+K` (`16459`) | Tidak | **Hidden** (`Visible=False` di `FormCreate @ 0x558714`) | `Kommentar1Click` (`0x560230`): buka modal `Tausdruck` |
| | 6 | `Defizitdeckung1` | `Foods for &deficit supply` (`sp[521]`) | `&Defizitdeckung` | `Ctrl+D` (`16452`) | Tidak | Aktif selalu | `Defizitdeckung1Click` (`0x560458`): hasilkan laporan RTF defisit dari `DECKUNG.DAT` di `TMainForm` |
| | 7 | `Lebensmittelgruppenverteilung1` | `F&ood group distribution` (`sp[522]`) | `&Lebensmittelgruppenverteilung` | Tidak ada | Tidak | Aktif selalu | `Lebensmittelgruppenverteilung1Click` (`0x5607b8`): hitung gram/persentase grup & buka laporan RTF |
| | 8 | `SortierungnachNaehrstoff1` | `Sorting the food record for nutrient content` (`sp[467]`) | `Sortierung nach Nährstoffgehalt` | Tidak ada | Tidak | Aktif selalu | `SortierungnachNaehrstoff1Click` (`0x5648f4`): langsung membuka modal **`TGrafikFormN`** (`Chart`) |
| | 9 | `Energieeinstellen1` | `Ad&justing the energy of the current food record` (`sp[523]`) | `&Energie des Plans einstellen...` | Tidak ada | Tidak | Aktif selalu | `Energieeinstellen1Click` (`0x5615b0`): InputBox `sp[97]`, skala proporsional gram & `Round()` bilangan bulat |
| | 10 | `Einkaufsliste1` | `Sho&pping list...` (`sp[524]`) | `E&inkaufsliste...` | Tidak ada | Tidak | Aktif selalu | `Einkaufsliste1Click` (`0x5618dc`): prompt save, lalu buka modal `TEinkauf` |
| | 11 | `FoodFrequency1` | `F&ood Frequency` (caption DFM tetap, tidak ditimpa `sp`) | `F&ood Frequency` | Tidak ada | Tidak | Aktif selalu (submenu beranak 3 item) | Parent sub-menu |
| | 11a | `ndern1` | `&Change structure` (`sp[738]`) | `Ä&ndern` | Tidak ada | Tidak | Aktif selalu (sub-item `FoodFrequency1`) | `ndern1Click` (`0x563d48`): muat `foodfreq.dat` ke grid utama |
| | 11b | `Ausdrucken1` | `&Print` (`sp[739]`) | `&Ausdrucken` | Tidak ada | Tidak | Aktif selalu (sub-item `FoodFrequency1`) | `Ausdrucken1Click` (`0x563e8c`): susun kuesioner RTF dari `foodfreq.dat` |
| | 11c | `Eingeben1` | `&Enter data` (`sp[737]`) | `&Eingeben` | Tidak ada | Tidak | Aktif selalu (sub-item `FoodFrequency1`) | `Eingeben1Click` (`0x563ba0`): muat mode input `foodfreq.dat` + `Portions` |
| | 12 | `Ernhrungsinterview1` | `Diet &history...` (`sp[530]`) | `E&rnährungsinterview...` | Tidak ada | Tidak | Aktif selalu | `Ernhrungsinterview1Click` (`0x561964`): buka modal `TInterview` |
| | 13 | `Ditauswahl` | `&Choose a diet` (`sp[525]`) | `Diäta&uswahl...` | Tidak ada | Tidak | **Hidden** (`Visible=False` di `FormCreate @ 0x5586fa`) | Sub-menu dinamis berisi `M11..M91` (`*.die`) + `ModifikationderDiten1` |
| | 13a-i | `M11..M91` | `<nama file *.die[0..8]>` (atau `'M1'..'M9'` tersembunyi jika file tak ada) | `M1`..`M9` | Tidak ada | Tidak | **Hidden** (mengikuti `Ditauswahl` + item kosong disembunyikan di `0x558100`) | `M11Click` (`0x564a00`): muat templat diet ke workspace |
| | 13j | `ModifikationderDiten1` | `''` (`sp[174]` kosong di Inggris) | `Modifikation der Diäten` | Tidak ada | Tidak | **Hidden** | `ModifikationderDiten1Click` (`0x5649e4`): buka `Tdie_zuordnung` |
| | 14 | `Diterstellungautomatisch1` | `A&utomatic diet creation...` (`sp[529]`) | `D&iäterstellung automatisch...` | Tidak ada | Tidak | **Hidden** (`Visible=False` di `FormCreate @ 0x558761`) | `Diterstellungautomatisch1Click` (`0x5618f8`): buka `TDietautomatisch` |
| | 15 | `PriceOptimization1` | `Linear programming of the food record` (`sp[776]`) | `&Linear programming of the foodplan` | Tidak ada | Tidak | **Hidden** (`Visible=False` di `FormCreate @ 0x55876e`) | `PriceOptimization1Click` (`0x564878`): stub/buka `TLP_form` |
| **4. `F&ood`** (`sp[531]`) | 1 | `Lebensmittelsuchen1` | `&Search foods for nutrients...` (`sp[532]`) | `&Lebensmittel suchen...` | `Ctrl+F` (`16454`) | Tidak | Aktif selalu | `Suche1Click` (`0x561980`): buka modal `TSearch` |
| | 2 | `LebensmittelHinzufgen1` | `&Modify food database...` (`sp[533]`) | `Lebensmitteldatenbank &bearbeiten...` | Tidak ada | Tidak | Aktif selalu | `LebensmittelHinzufgen1Click` (`0x56199c`): buka modal `TLebensmittel` |
| | 3 | `LebensmittelausBLSbernehmen1` | `&Include more foods from other databases...` (`sp[536]`) | `Lebensmittel er&gänzen...` | Tidak ada | Tidak | Aktif selalu | `LebensmittelausBLSbernehmen1Click` (`0x5619b8`): buka `TFoodselform` -> `TGesamtBls` |
| | 4 | `Portionsgrenndern1` | `Change &portion sizes...` (`sp[537]`) | `&Portionsgrößen ändern...` | Tidak ada | Tidak | Aktif selalu | `Portionsgrenndern1Click` (`0x563334`): buka modal `TPortionsgroessen` |
| | 5 | `Rezepthinzufgen1` | `Sa&ve food record as recipe` (`sp[538]`) | `Plan als &Rezept speichern` | Tidak ada | Tidak | Aktif selalu | `Rezepthinzufgen1Click` (`0x5619e0`): simpan isi plan sebagai resep baru lalu buka/kelola di `TRezepte` |
| | 6 | `Rezeptndern1` | `Change a &recipe...` (`sp[539]`) | `Re&zept ändern...` | Tidak ada | Tidak | Aktif selalu | `Rezeptndern1Click` (`0x562300`): buka modal `TRezepte` |
| | 7 | `Lebensmittelausgeben1` | `Save &foods in a file` (`sp[541]`) | `Lebensmittel in &Datei ausgeben` | Tidak ada | Tidak | Aktif selalu | `Lebensmittelausgeben1Click` (`0x562320`): ekspor ke `lebensmittel.txt` (TSV + info porsi) & MessageDlg `sp[107]` |
| | 8 | `LebensmittelausDateilesen1` | `Import foods from file` (`sp[703]`) | `Lebensmittel aus D&atei importieren` | Tidak ada | Tidak | Aktif selalu | `LebensmittelausDateilesen1Click` (`0x5628ac`): konfirmasi `sp[274]`, baca `lebensmittel.txt` |
| **5. `Ex&tras`** (`sp[542]`) | 1 | `Optionen1` | `&Options...` (`sp[543]`) | `&Optionen...` | Tidak ada | Tidak | Aktif selalu | `Optionen1Click` (`0x563098`): buka modal `TOptionen` |
| | 2 | `Nhrstoffwahl1` | `&Choose nutrients...` (`sp[544]`) | `&Nährstoffwahl...` | `F3` (`114`) | Tidak | Aktif selalu | `Nhrstoffwahl1Click` (`0x563054`): buka modal `TNaehrstoffwahl` |
| | 3 | `Empfehlungenlesenundndern1` | `&Read and change recommendations...` (`sp[545]`) | `E&mpfehlungen lesen und ändern` | Tidak ada | Tidak | Aktif selalu | `DGEEmpfehlungenlesen1Click` (`0x563070`): buka modal `TEmpfehlungen` |
| | 4 | `Beschreibungenaendern1` | `Modification of nutrient description, headings and groups for energy values` (`sp[280]`) | `Beschreibungen für Nährstoffe,.. modifizieren` | Tidak ada | Tidak | Aktif selalu | `Beschreibungenaendern1Click` (`0x564910`): buka modal `TBeschreibungen` |
| | 5 | `ImportvonDatenausfrherenVersionen1` | `Import of data from a previous version of NutriSurvey` (`sp[559]`) | `Übernahme von Daten aus früheren EBIS Versionen` | Tidak ada | Tidak | Aktif selalu | `ImportvonDatenausfrherenVersionen1Click` (`0x564ee4`): buka modal `TFKonvert` |
| | 6 | `N9` | `-` | `-` | — | **Ya (Garis)** | Pemisah terlihat | — |
| | 7 | `PatientenKlientenverwaltung1` | `Client database` (`sp[778]`) | `&Patienten/Klientenverwaltung` | `F4` (`115`) | Tidak | **Hidden** (`Visible=False` di `FormCreate @ 0x558721`) | `PatientenKlientenverwaltung1Click` (`0x56487c`): buka `TClientform` |
| | 8 | `N8` | `-` | `-` | — | **Ya (Garis)** | Pemisah terlihat (bersebelahan langsung dengan `N9` di UI karena item #7 hidden!) | — |
| | 9 | `Anthropometrychild1` | `Individual anthropometric assessment` (`sp[830]`) | `Anthropometrie für Kinder` | Tidak ada | Tidak | **Aktif / Terlihat** | `Anthropometrychild1Click` (`0x564948`): buka modal `Tanth_cf` |
| | 10 | `AnthropometricSurvey1` | `Anthropometric Survey` | `Anthropometric Survey` | Tidak ada | Tidak | **Hidden** (`Visible=False` di `FormCreate @ 0x5586e0`) | `AnthropometricSurvey1Click` (`0x56492c`): buka `TAnthro_f` |
| | 11 | `Fragenkatolog1` | `N&utrition Baseline Survey` | `N&utrition Baseline Survey` | Tidak ada | Tidak | **Hidden** (`Visible=False` statis di DFM) | — |
| **6. `&Help`** (`sp[551]`) | 1 | `Inhalt1` | `&Contents...` (`sp[552]`) | `&Inhalt` | `F1` (`112`) | Tidak | Aktif selalu | `Inhalt1Click` (`0x5630b4`): buka `help.chm` melalui HTML Help API |
| | 2 | `N1` | `-` | `-` | — | **Ya (Garis)** | Pemisah terlihat | — |
| | 3 | `Ernhrungshinweise1` | `&Nutrition information...` (`sp[553]`) | `&Ernährungshinweise` | Tidak ada | Tidak | **Hidden** (`Visible=False` di `FormCreate @ 0x558707`) | `Ernhrungshinweise1Click` (`0x563170`) |
| | 4 | `InteraktionArzneimittelErnhrung1` | `&Interaction between drugs and nutrition...` (`sp[554]`) | `Interaktion &Arzneimittel-Ernährung` | Tidak ada | Tidak | **Hidden** (`Visible=False` di `FormCreate @ 0x55872e`) | `InteraktionArzneimittelErnhrung1Click` (`0x563734`) |
| | 5 | `N7` | `-` | `-` | — | **Ya (Garis)** | Pemisah terlihat | — |
| | 6 | `Info1` | `&Info` (`sp[555]`) | `Inf&o` | Tidak ada | Tidak | Aktif selalu | `Info1Click` (`0x563230`): buka modal About `TIntro` |

---

### 1.2 Main Icon Toolbar (`TMain.Panel1` Top Strip, Kiri ke Kanan)

Semua tombol bertipe `TSpeedButton`, ukuran fisik seragam `25 x 25 px` pada `Top = 2` di dalam `Panel1` (`Height = 57`), **tanpa dropdown/sub-tools panah**. Pemisah visual dibentuk oleh jeda koordinat piksel horizontal (`5–11 px` celah antar grup, bukan widget pemisah `TToolButton`).

| Indeks Visual | Component Name | Koordinat `(Left,Top,W,H)` | Spasi dari Kiri | Ukuran Bitmap & Motif Visual Ikon (16x16 / 32x16 / 25x25) | Teks Tooltip Hover Verbatim (`Hint` Runtime) | Menu Padanan | Kondisi Runtime | Sub-Tools / Catatan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | `SpeedButton3` | `(5, 2, 25, 25)` | Awal grup #1 (`Left=5`) | `32x16` (`4bpp`): Lembar dokumen putih dengan sinar bintang kuning di tepi atas | `New food record` (`sp[204]`) | `File > New` (`Ctrl+N`) | `Visible=True`, `Enabled=True` | Tidak ada |
| **2** | `SpeedButton1` | `(30, 2, 25, 25)` | `0 px` | `16x16` (`4bpp`): Folder kuning terbuka dengan panah keluar | `Open food record` (`sp[205]`) | `File > Open...` (`Ctrl+O`) | `Visible=True`, `Enabled=True` | Tidak ada |
| **3** | `Sicherb` | `(55, 2, 25, 25)` | `0 px` | `16x16` (`4bpp`): Disket biru/abu-abu klasik 3.5" | `Save food record` (`sp[206]`) | `File > Save` (`Ctrl+S`) | `Visible=True`, **`Enabled=False`** saat start (`0x55881b`), aktif saat ada perubahan grid | Tidak ada |
| *(Gap #1)* | — | `(80..85)` | **Celah `6 px`** | Spasi grup File \| Clipboard | — | — | — | — |
| **4** | `SpeedButton22` | `(86, 2, 25, 25)` | Grup #2 | `16x16` (`4bpp`): Gunting berbilah hitam dengan gagang biru | `Cut lines` (`sp[207]`) | `Edit > Cut` (`Ctrl+X`) | `Visible=True`, `Enabled=True` | Tidak ada |
| **5** | `SpeedButton23` | `(111, 2, 25, 25)` | `0 px` | `16x16` (`4bpp`): Dua lembar kertas tumpang-tindih bergaris biru | `Copy lines` (`sp[208]`) | `Edit > Copy` (`Ctrl+C`) | `Visible=True`, `Enabled=True` | Tidak ada |
| **6** | `SpeedButton24` | `(136, 2, 25, 25)` | `0 px` | `16x16` (`4bpp`): Papan klip (clipboard) krem dengan dokumen biru menempel | `Insert lines` (`sp[209]`) | `Edit > Paste` (`Ctrl+V`) | `Visible=True`, `Enabled=True` | Tooltip native bertuliskan `Insert lines`, bukan `Paste` |
| *(Gap #2)* | — | `(161..168)` | **Celah `8 px`** | Spasi grup Clipboard \| Row/Headings | — | — | — | — |
| **7** | `SpeedButton8` | `(169, 2, 25, 25)` | Grup #3 | `32x16` (`4bpp`): Panah biru mengarah ke kanan + tanda tambah merah (`+`) di bawah | `Insert empty line` (`sp[210]`) | `Edit > Insert line` (`Ins`) | `Visible=True`, `Enabled=True` | Tidak ada |
| **8** | `SpeedButton9` | `(194, 2, 25, 25)` | `0 px` | `16x16` (`4bpp`): Panah biru mengarah ke kiri + garis/minus merah (`-`) di bawah | `Delete content of line` (`sp[211]`) | `Edit > Delete contents` (`Ctrl+Del`) | `Visible=True`, `Enabled=True` | Tidak ada |
| **9** | `SpeedButton11` | `(219, 2, 25, 25)` | `0 px` | `32x16` (`4bpp`): Kuas cat cokelat-kuning menyapu garis dasar abu-abu | `Headings` (`sp[212]`) | `Edit > Headings...` (`Ctrl+U`) | `Visible=True`, `Enabled=True` | Tidak ada |
| *(Gap #3)* | — | `(244..253)` | **Celah `10 px`** | Spasi grup Row \| Calculations | — | — | — | — |
| **10** | `SpeedButton14` | `(254, 2, 25, 25)` | Grup #4 | `32x16` (`4bpp`): Bingkai film hitam atas-bawah menampilkan dua figur pelari merah berdampingan | `Calculation of energy requirement` (`sp[213]`) | `Calculations > Energy requirement...` (`Ctrl+E`) | `Visible=True`, `Enabled=True` | Tidak ada |
| **11** | `SpeedButton15` | `(279, 2, 25, 25)` | `0 px` | `32x16` (`4bpp`): Dokumen putih berheader biru dengan garis teks hitam | `Report` (`sp[214]`) | `Calculations > Printout of the current food record` (`Ctrl+P`) | `Visible=True`, `Enabled=True` | Tidak ada |
| **12** | `SpeedButton18` | `(304, 2, 25, 25)` | `0 px` | `16x16` (`4bpp`): Grafik batang horizontal warna merah dan biru | `Chart` (`sp[215]`) | `Calculations > Diagram` (`Ctrl+G`) | `Visible=True`, `Enabled=True` | Tidak ada |
| *(Gap #4)* | — | `(329..338)` | **Celah `10 px`** | Spasi grup Calculations \| Food & Extras | — | — | — | — |
| **13** | `SpeedButton16` | `(339, 2, 25, 25)` | Grup #5 | `16x16` (`4bpp`): Teropong (binoculars) hitam | `Food Search` (`sp[216]`) | `Food > Search foods for nutrients...` (`Ctrl+F`) | `Visible=True`, `Enabled=True` | Tidak ada |
| **14** | `SpeedButton17` | `(364, 2, 25, 25)` | `0 px` | `32x16` (`4bpp`): Pena/pensil kuning bersudut diagonal | `Nutrient selection` (`sp[217]`) | `Extras > Choose nutrients...` (`F3`) | `Visible=True`, `Enabled=True` | Tidak ada |
| *(Gap #5)* | — | `(389..399)` | **Celah `11 px`** | Spasi grup Extras \| Anthropometry | — | — | — | — |
| **15** | `SpeedButton26` | `(400, 2, 25, 25)` | Grup #6 | `16x16` (`24bpp`): Lingkaran/siluet kepala hijau (ikon anak/antropometri) | `Anthropometry child` (`sp[820]`) | `Extras > Individual anthropometric assessment` | `Visible=True`, `Enabled=True` | Membuka `Tanth_cf` |
| *(Hidden)* | `SpeedButton2` | `(425, 2, 25, 25)` | Slotted `0 px` | `16x16` (`24bpp`): Tabel/kisi putih bercentang hitam (`Client database`) | `Client database` (`sp[778]`) | `Extras > Client database` (`F4`) | **`Visible=False`** di `FormCreate @ 0x5586f3` (`TControl.SetVisible(0)`) | Menyisakan celah visual `425..455` (`31 px`) sebelum ikon Help |
| **16** | `SpeedButton19` | `(456, 2, 25, 25)` | Grup #7 | `16x16` (`4bpp`): Tanda tanya `?` kuning bergaya Windows Help klasik | `Help` (`sp[218]`) | `Help > Contents...` (`F1`) | `Visible=True`, `Enabled=True` | Berada tepat di atas Z-order `SpeedButton4` |
| *(Occluded)* | `SpeedButton4` | `(457, 2, 25, 25)` | Overlap `-24 px` | `25x25` (`4bpp`): Huruf merah **`AS`** di atas bilah hijau-biru | `Anthropometric Survey` (literal di `0x558742`) | `Extras > Anthropometric Survey` | `Visible=True`, namun **tertutup fisik** oleh `SpeedButton19` (`Left=456`) | Tidak dihapus dari DFM; bila diklik sekeliling piksel kanan `Left=481` bisa memicu `TAnthro_f` |
| *(Hidden)* | `SpeedButton7` | `(488, 2, 25, 25)` | `(488)` | `25x25` (`4bpp`): Huruf merah **`NB`** di atas bilah hijau-biru | `Nutrition Baseline Survey` (literal di `0x558755`) | `Extras > Nutrition Baseline Survey` | **`Visible=False`** (DFM) | — |
| *(Occluded)* | `SpeedButton20`, `SpeedButton21`, unnamed | `(196/222/248, 2)` di `TMain` | Di bawah `Panel1` | `14x14` (`+`), `14x14` (`-`), `32x16` (kuas) | `Zeile einfügen`, `Zeile löschen`, `Überschriften` | `Edit` | Berada langsung di form `TMain` di **bawah `Panel1`** (`Align=alTop`), **100% tertutup** | Artefak DFM lama |

> **Penting:** Aplikasi native **TIDAK memiliki** tombol `Undo` (`Ctrl+Z`) atau `Redo` (`Ctrl+Y`) sama sekali, baik di menu maupun di toolbar.

---

### 1.3 Sub-Header Controls (`TMain.Panel1` Baris Bawah) & Right `Display options` (`GroupBox1`)

Tata letak baris kedua `Panel1` (`Top = 30..54`) dari kiri ke kanan, ditambah blok kanan `GroupBox1` (`Align = alRight`):

#### A. Dropdown Profil Rekomendasi Gizi (`ComboBox1`, `Left=4, Top=30, Width=185, Height=24`) + `Label2` (`Left=194, Top=34`)
- Pada `FormCreate` (`0x558481`), diisi awal dengan 22 item dari `sp[1..22]`.
- Pada `FormActivate` (`0x559620`), `Label2` menampilkan nama file `.rcd` aktif (mis. `'DGE2000'` dari `dge2000.rcd`) sebagai **teks statis** (`TLabel`, bukan tombol klik pemilih file—mengubah `.rcd` di native dilakukan melalui `Extras > Read and change recommendations...`), dan `ComboBox1` diisi ulang sesuai daftar populasi dari file `.rcd` aktif. Memilih item di `ComboBox1` memicu `ComboBox1Change` (`0x558a44`), memperbarui indeks rekomendasi aktif (`[0x57ecc4]`), mereset rata-rata energi ke `-1`, dan langsung memanggil `UpdateRightPanel` (`0x5595b0`).

Daftar isi **100% Verbatim** dari keempat berkas `.rcd` bawaan Native:

| # | `dge2000.rcd` (22 item — Default) | `dge.rcd` (22 item) | `fao-who.rcd` (17 item) | `rda.rcd` (18 item) |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `Women 19-24 years` | `Women 19-24 years` | `Females 19-24 years` | `Females 19-24 years` |
| 2 | `Women 25-50 years` | `Women 25-50 years` | `Females 25-50 years` | `Females 25-50 years` |
| 3 | `Women 51-65 years` | `Women 51-65 years` | `Females 50+ years` | `Females >51 years` |
| 4 | `Women older 65 years` | `Women over 65 years` | `Males 19-24 years` | `Males 19-24 years` |
| 5 | `Men 19-24 years` | `Men 19-24 years` | `Males 25-50 years` | `Males 25-50 years` |
| 6 | `Men 25-50 years` | `Men 25-50 years` | `Males 50+ years` | `Males >51 years` |
| 7 | `Men 51-65 years` | `Men 51-65 years` | `Children 0-6 months` | `Infants 0-0.5 year` |
| 8 | `Men older 65 years` | `Men over 65 years` | `Children 7-12 months` | `Infants 0.5-1 year` |
| 9 | `Children 0-3 months` | `Infants 0-3 months` | `Children 1-3 years` | `Children 1-3 years` |
| 10 | `Children 4-12 months` | `Infants 4-12 months` | `Children 4-6 years` | `Children 4-6 years` |
| 11 | `Children 1-3 years` | `Children 1-3 years` | `Children 7-10 years` | `Children 7-10 years` |
| 12 | `Children 4-6 years` | `Children 4-6  years` *(2 spasi)* | `Children female 11-14 years` | `Females 11-14 years` |
| 13 | `Children 7-9 years` | `Children 7-9 years` | `Children female 15-18 years` | `Females 15-18 years` |
| 14 | `Children 10-12 years (f)` | `Children 10-12 years (f)` | `Children male 11-14 years` | `Males 11-14 years` |
| 15 | `Children 13-14 years (f)` | `Children 13-14 years (f)` | `Children male 15-18 years` | `Males 15-18 years` |
| 16 | `Youths 15-18 years (f)` | `Youth 15-18 years (f)` | `Pregnancy` | `Pregnant` |
| 17 | `Children 10-12 years (m)` | `Children 10-12 years (m)` | `Lactation` | `Lactating 1st 6 months` |
| 18 | `Children 13-14 years (m)` | `Children 13-14 years (m)` | — | `Lactating 2nd 6 months` |
| 19 | `Youths 15-18 years (m)` | `Youth 15-18 years (m)` | — | — |
| 20 | `Pregnant > 4 months` | `Pregnant woman > 4. months` | — | — |
| 21 | `Nursing mother` | `Nursing mother` | — | — |
| 22 | `Own recommendation` | `Own recommendations` | — | — |

#### B. Tombol `Portion` (`Left=286, Top=30, Width=61, Height=25`)
- Caption verbatim: `Portion` (`sp[557]`).
- Perilaku (`PortionClick @ 0x55c474`): Memeriksa `StringGrid1.Cells[1, Row]` (kode makanan baris aktif). Jika tidak kosong (bukan baris kosong dan bukan baris section header `'_'` kecuali item makanan/resep berkode valid), langsung membuka modal **`TPortionen`** (`Selection of portions`). Jika baris saat ini kosong atau header tanpa makanan, tidak membuka dialog.

#### C. Spin-Button `Days` (`Edit1`: `Left=358, Top=30, Width=25, Height=24`, `UpDown1`: `Left=383, Top=30, Width=16, Height=24`, `Label1`: `Left=401, Top=34`)
- Nilai awal: `Text = '1'`, `UpDown1.Min = 1`, `UpDown1.Position = 1` (nilai integer `Word` `1..32767`/`65535`).
- Label samping kanan: `Days` (`sp[556]`).
- Perilaku (`Edit1Change @ 0x564964`): Setiap perubahan angka (ketik langsung maupun klik panah `Up`/`Down` dari `TUpDown` standar Windows yang menyatu tepat di sisi kanan kotak edit) langsung mengonversi string ke bilangan bulat ke variabel global hari (`[0x57efe4]`), menyetel `[0x57edf0] = -1.0`, dan memanggil `UpdateRightPanel` (`0x5595b0`) secara real-time untuk membagi seluruh total nutrien pada panel kanan dengan jumlah hari tersebut (mode `TA`, `A%`, `MA`).

#### D. Right `Display options` (`GroupBox1`, `Left=873, Top=1, Width=171, Height=55, Align=alRight`)
- Caption GroupBox: `Display options` (`sp[558]`).
- Isi **6 `TSpeedButton`** dari kiri ke kanan (`Top=22, Height=25`, memanggil `Drucken1Click` untuk Print dan `Druck1Click @ 0x558918` untuk 5 tombol mode):

| Indeks | Field Name | Label / Ikon | Ukuran & Posisi relatif GroupBox1 | Tooltip Hover Verbatim | Variabel Mode Internal (`[0x57f2a4]`) | Perilaku Klik & State Toggle |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | `SpeedButton25` | Ikon **Printer** (`32x16 4bpp`: mesin printer + kertas bertumpuk + lampu indikator merah) | `(6, 22, 26, 25)` | `Print` (`sp[219]`) | Tidak mengubah mode | `Drucken1Click` (`0x55d168`): Menyusun dokumen RTF (`Times New Roman`, A4 `paperw11906/paperh16838`) berisi isi teks `ListBox1` saat ini sesuai mode aktif (`TA`/`A%`/`FA`/`MA`) dan membukanya di `TMainForm` / MS-Word |
| **2** | `SpeedButton6` | `TA` (`sp[719]`, DFM: `GA`) | `(36, 22, 26, 25)` | `Total analysis` (`sp[220]`) | `'GA'` (`0x5589bc`) | Mode aktif default. Memunculkan `ListBox1` (`Align=alRight, Width=200`), `StringGrid1.Align=alLeft`, menampilkan total asupan seluruh baris dibagi `Days` + `(% energi)` untuk P/F/C/Alc |
| **3** | `SpeedButton5` | `A%` (`sp[720]`, DFM: `G%`) | `(62, 22, 26, 25)` | `% of recommendation` (`sp[221]`) | `'G%'` (`0x5589c0`) | Memunculkan `ListBox1`. Menghitung `(total_per_day / rec_target) * 100` dan menampilkan `<Label> <val> %` atau `'   -'` jika nilai rekomendasi `<= 0.0001` |
| **4** | `SpeedButton10` | `FA` (`sp[721]`, DFM: `EA`) | `(88, 22, 26, 25)` | `Food analysis` (`sp[222]`) | `'EA'` (`0x5589c4`) | Memunculkan `ListBox1`. Menampilkan kandungan nutrien **khusus 1 baris makanan yang sedang aktif** (`Row`) sesuai gramatur di `Col 3` (langsung update saat kursor pindah baris via mouse klik `StringGrid1Click` atau keyboard panah/`PgUp`/`PgDn`/`Home`/`End` via `StringGrid1KeyDown`) |
| **5** | `SpeedButton12` | `MA` (`sp[722]`, DFM: `ZA`) | `(114, 22, 26, 25)` | `Meal analysis` (`sp[223]`) | `'ZA'` (`0x5589c8`) | Memunculkan `ListBox1`. Memanggil `Zwischenanalyse` (`0x55e1ec`): menjumlahkan nutrien di antara dua garis pembatas section meal (dari header `'_'` terdekat di atas kursor sampai sebelum header `'_'` berikutnya) lalu dibagi `Days`, langsung update saat kursor berpindah antar-meal |
| **6** | `SpeedButton13` | `NC` (`sp[723]`, DFM: `NA`) | `(140, 22, 26, 25)` | `Display of nutrient content` (`sp[224]`) | `'NA'` (`0x5589cc`) | **Menyembunyikan `ListBox1`** (`SetVisible(0)` di `0x55b770`) dan memperluas `StringGrid1` memenuhi seluruh lebar jendela (`Align=alClient`). Catatan: tombol mode bersifat mutually exclusive secara logika variabel mode `[0x57f2a4]`; mengklik `TA/A%/FA/MA/NC` langsung mengganti mode (bukan toggle on/off dua arah pada 1 tombol yang sama) |

---

## FASE 2: BEDAH TOTAL MAIN SPREADSHEET WORKSPACE (PERILAKU & MEKANIKA GRID)

`TMain.StringGrid1` menggunakan komponen VCL `TStringGrid` (`ColCount` awal `30` -> saat `FormCreate` diset ke `active_nutrients + 5`, `RowCount = 400`, `FixedCols = 2`, `FixedRows = 1`, `DefaultRowHeight` standar).
Kolom `Col 0` berisi nomor baris `'1'..'399'` (lebar default `ini[0xf48]`), sedangkan `Col 1` adalah **kolom kode internal tersembunyi** (`ColWidths[1] = 0`) yang menyimpan kode makanan BLS (mis. `'E111112'`), `'_'` untuk header section meal / resep, `'X'`/`'Y'` untuk tipe makanan tertentu. Kolom yang tampak di workspace dimulai dari `Col 2`:
- `Col 2`: `Food` (`sp[37]`)
- `Col 3`: `Amount` (`sp[38]`)
- `Col 4`: `Portions` (`sp[432]`, lebar dikontrol `ini[0xed8]` / `Options -> Column for portion measures`)
- `Col 5`: `energy <unit>` (header dibangun dari nama nutrien #1 + unit `kJ` / `kcal`)
- `Col 6..Col (4 + N)`: nama pendek + unit setiap nutrien aktif pada view aktif (`Col 6`..`Col 28` untuk preset default 24 nutrien).

Saat pertama dibuka tanpa argumen CLI (`ParamCount == 0`), `FormCreate @ 0x5587ca..0x55880c` mengisi sel `Col 2` baris `1..3` dengan teks petunjuk abu-abu/sementara:
- Row `1`: `'Please enter here the part of a'` (`sp[428]`)
- Row `2`: `'foodname and then press Enter'` (`sp[429]`)
- Row `3`: `''` (`sp[430]`)

---

### 2.1 Struktur Baris & Section Header Waktu Makan

1. **Enam Section Header Standar (`sprache.dat` / `TUberschriften`):**
   1. `BREAKFAST`
   2. `1. BREAK`
   3. `LUNCH`
   4. `2. BREAK`
   5. `DINNER`
   6. `IN BETWEEN`
   *(Di `diet.epl` bawaan, baris awal berisi: Row 1 = `BREAKFAST`, disusul item-item sarapan, baris kosong pemisah, `1. BREAK`, serta blok waktu makan berikutnya secara berurutan hingga baris kosong sebelum footer 3 baris.)*
2. **Identifikasi Baris Section Header:**
   - Pada DFM/memori grid (`StringGrid1`), baris section header ditandai oleh **`Col 1` = `'_'`** (atau `'U'` internal dalam memori terstruktur), `Col 2` berisi nama section dalam huruf kapital (mis. `'BREAKFAST'`), sedangkan `Col 3..Col N` kosong `''`.
   - Batas ini dipakai oleh fungsi `Zwischenanalyse` (`MA` / `Meal analysis` mode) dan `Food group distribution`: pencarian mundur dari `Row` aktif ke atas hingga menemukan sel `Col 1 == '_'` sebagai batas awal meal, dan maju ke bawah hingga menemukan baris `Col 1 == '_'` berikutnya sebagai batas akhir meal.
3. **Menambah & Mengedit Section Header:**
   - Buka via menu `Edit > Headings...` (`Ctrl+U`), klik tombol toolbar ikon kuas `Headings`, atau shortcut manual ketik teks.
   - Modal **`TUberschriften`** menampilkan daftar 6 judul standar (`BREAKFAST` .. `IN BETWEEN`). Memilih lalu menekan **OK** atau **Double-Click** menuliskan `Col 1 = '_'` dan `Col 2 = <heading>` tepat pada baris aktif `StringGrid1.Row`, lalu mengosongkan `Col 3..N`, mengaktifkan tombol Save (`Sicherb.Enabled = True`), dan memicu `UpdateRightPanel`.
   - Untuk mengedit nama section menjadi teks kustom: arahkan kursor ke baris section tersebut di kolom `Food` (`Col 2`), ketik karakter / `Backspace` langsung untuk mengubah `Cells[2, Row]`. Karena `Col 1` tetap `'_'` (bukan kode makanan valid), mengetik di `Col 2` langsung mengubah nama heading selama tidak menekan `Enter` untuk menimpanya dengan hasil pencarian makanan.
4. **Menyisipkan Baris Kosong & Menghapus Section/Baris:**
   - **Insert line (`Ins` / toolbar `Insert empty line` / `Edit > Insert line`):** Memanggil `Leerzeile1Click` (`0x55dff8`): menggeser seluruh baris `Row..last_used_row` turun `1` baris (`RowCount` tetap 400; baris terakhir tergeser keluar), lalu mengosongkan `Col 1..N` pada `Row` aktif.
   - **Delete content (`Ctrl+Del` / toolbar `Delete content of line` / `Edit > Delete contents`):** Memanggil `Lschen1Click` (`0x55e160`): mengosongkan isi `Col 1..N` di `Row` aktif **tanpa menaikkan baris-baris di bawahnya** (meninggalkan baris kosong; untuk membuang seluruh baris kosong sekaligus, gunakan `Edit > Delete empty lines` `0x563904`, atau gunakan `Edit > Cut` `Ctrl+X` yang menghapus sekaligus memindahkan baris ke clipboard `zwischen.dat`).
5. **Format Berkas `.epl` (`diet.epl`):**
   - Berkas teks terstruktur berkode `Windows-1252`, terdiri atas baris makanan/heading dipisahkan karakter delimiter/tab (`diet.epl` 50 baris: baris 1–47 adalah item diet & heading, **baris 48–50 adalah footer 3 baris wajib** yang menyimpan metadata profil rekomendasi/energi/catatan rencana).

---

### 2.2 Mekanika Input & Pencarian Makanan pada Kolom `Food` (`Col = 2`)

Native **tidak** menampilkan `<input>` melayang ataupun dropdown autocomplete inline saat pengguna mengetik di kolom `Food`. Seluruh input ditangani secara langsung di level form oleh `TMain.FormKeyPress @ 0x55b960`:

1. **Saat mengetik huruf/karakter (`Col == 2`):**
   - Pertama, jika `StringGrid1.Cells[2, 1] == sp[428]` (`'Please enter here the part of a'`), **ketiga baris petunjuk awal (`Rows 1..3`) langsung dihapus bersih** otomatis sebelum karakter pertama masuk.
   - Setiap karakter yang dapat dicetak langsung ditambahkan (append) di ujung string `Cells[2, Row]`.
2. **Saat menekan `Backspace` (`0x08`) di `Col == 2`:**
   - Menghapus **1 karakter terakhir** dari `Cells[2, Row]`.
   - Jika `Cells[2, Row]` menjadi kosong (`''`), program **langsung menghapus seluruh isi baris (`Col 1..ColCount-1`)**, menyetel `Sicherb.Enabled = True`, dan me-refresh `ListBox1`!
3. **Saat menekan `Enter` (`0x0d`) di `Col == 2`:**
   - Jika `Row < RowCount`, memanggil prosedur pencarian **`Suche` (`0x48ab04`)** terhadap substring di `Cells[2, Row]` pada `bls.dat` + `rezepte.dat`:
     - **0 hasil cocok:** Menampilkan dialog pesan **`sp[44]`** = `'No food found! Please try less letters, no capitals or different writing.'` dan mengosongkan kembali `Col 2`.
     - **Tepat 1 hasil cocok:** Langsung mengisi baris (`Col 1 = code`, `Col 2 = foodname`, default gram/satuan) dan menghitung ulang nutrien.
     - **> 1 hasil cocok:** Membuka modal **`TLebensmittelwahl` (`Food selection`)** dengan fokus di `StringGrid` (`LM_Wahl`). Memilih item dengan **`Enter`**, **Double-Click**, atau klik tombol jump/konfirmasi di `TLebensmittelwahl` akan memasukkan makanan ke baris tersebut, memindahkan kursor ke **`Col = 3` (`Amount`)** agar pengguna langsung mengetik gramatur!
   - **Klik Kanan / Double Click di `Col 2`:** Double-click pada `Col 2` membuka `PopupMenu1.Popup(30, 100)` untuk memilih langsung dari **24 kelompok makanan BLS**.

---

### 2.3 Mekanika Input Kolom `Amount` (`Col = 3`) & Kalkulasi Real-Time

Ditangani di dalam cabang kedua `TMain.FormKeyPress @ 0x55b960` **hanya jika `Cells[1, Row] != ''`** (baris harus sudah memiliki kode makanan valid):

1. **Karakter yang Diterima & Validasi Panjang:**
   - Selalu **mengosongkan kolom `Col 4` (`Portions`)** setiap kali pengguna mengetik angka secara manual di `Col 3`.
   - Hanya menerima karakter **`'0'..'9'`, `'.'`, dan `','`**, dengan batas panjang teks maksimum **5 karakter** (`Length <= 5`).
   - Karakter **`'p'` / `'P'` (`0x70`)** tidak ditulis ke sel; melainkan langsung memanggil `PortionClick` (`0x55c474`) untuk membuka dialog **`TPortionen`**!
   - **`Backspace` (`0x08`):** Menghapus 1 digit terakhir dari `Col 3`.
2. **Waktu Kalkulasi Ulang Real-Time:**
   - **Setiap penekanan satu tombol angka (`on each keystroke`)**, selama `Col 3` tidak kosong, native langsung membaca angka saat ini, mengonversi koma/titik desimal, menghitung seluruh kolom energi & nutrien untuk baris tersebut (`amount_g * nutrient_per_100g / 100`, di mana unit energi dikonversi `/ 4.184` bila opsi diatur ke `kcal`), mengisi sel `Col 5..Col N`, menandai **`Sicherb.Enabled = True`**, dan langsung memanggil **`UpdateRightPanel` (`0x5595b0`)** untuk memperbarui panel analisis kanan secara real-time!
3. **Tombol `Enter` (`0x0d`) di `Col 3`:**
   - Jika `Cells[3, Row] != ''`: memindahkan seleksi kursor otomatis ke **`(Col = 2, Row + 1)`** (siap mengetik makanan berikutnya pada baris di bawahnya!).
   - Jika `Cells[3, Row] == ''`: mengonversi penekanan `Enter` menjadi tombol `'p'` dan membuka modal **`TPortionen`**!
4. **Double Click di `Col 3`:**
   - Jika baris berisi kode makanan valid (`Cells[1, Row] != ''`), membuka modal **`TPortionen`** (`Selection of portions`).
5. **Format Angka Desimal di Grid:**
   - Mengikuti field `dec` pada deskripsi tiap nutrien di `sprache.dat` (0 desimal untuk energi `kJ`, `Vit. A`, `tot. fol.acid`, `Vit. C`? — catatan `nutrients_224.txt`: di database internal `Vit. C dec='3'`, `sodium..phosphorus dec='0'`, `iron/zinc dec='3'`, `cholesterol dec='0'`; pada tampilan sel grid `StringGrid1`, format dibulatkan/diformat per `0x489234` menggunakan angka desimal masing-masing kolom). Pada kolom `Amount` (`Col 3`), pengguna mengetik angka bebas hingga 5 karakter (contoh `150`, `12.5`, `0.25`).

---

### 2.4 Navigasi Keyboard Grid & Context Menu (Klik Kanan `PopupMenu1`)

#### A. Pemetaan Tombol Keyboard di Workspace Utama
| Tombol Keyboard | Kondisi Konteks | Perilaku Exact di Native (`nutrisurvey.unpacked.exe`) |
| :--- | :--- | :--- |
| **`Enter`** | `Col = 2` (`Food`) | Jalankan pencarian `Suche` pada string di sel `Col 2`: 0 hasil -> alert; 1 hasil -> isi langsung & pindah ke `Col 3`; >1 hasil -> buka `TLebensmittelwahl` |
| **`Enter`** | `Col = 3` (`Amount`), terisi | Konfirmasi input dan pindahkan fokus ke `(Col = 2, Row + 1)` |
| **`Enter`** | `Col = 3` (`Amount`), kosong | Buka modal `TPortionen` (setara menekan `'p'`) |
| **`p` / `P`** | `Col = 3` (`Amount`), baris punya kode makanan | Buka modal `TPortionen` |
| **`Arrow Left` (`0x25`)** | `Col = 2` (`Food`) | **Diblokir (`Key := 0`)** di `TMain.FormKeyDown @ 0x558a84` agar kursor tidak menggeser ke kolom kode tersembunyi `Col 0..1` |
| **`Arrow Up` (`0x26`) / `Arrow Down` (`0x28`) / `PgUp` (`0x21`) / `PgDn` (`0x22`) / `End` (`0x23`) / `Home` (`0x24`) / `Arrow Right` (`0x27`)** | Sedang berada di `StringGrid1` | Navigasi grid VCL standar. Bila Display mode sedang `'FA'` atau `'MA'`, `StringGrid1KeyDown @ 0x5589d0` langsung menyimpan virtual key ke `[0x57ecec]` dan memanggil `UpdateRightPanel` (`0x5595b0`) agar panel kanan live mengikuti baris/meal tujuan |
| **`Tab`** | Di dalam `StringGrid1` | Pindah fokus kontrol dialog panel / antar kontrol standar Windows (di VCL tanpa `goTabs` pada `TMain.StringGrid1.Options`: pindah keluar grid ke kontrol berikutnya sesuai TabOrder; di dalam sel tidak bergeser antar-kolom pakai Tab) |
| **`Insert` (`Ins`)** | Di dalam `StringGrid1` (`ShortCut = 45`) | Memicu menu `Edit > Insert line`: sisip 1 baris kosong di atas baris aktif |
| **`Ctrl+Del`** | Di dalam `StringGrid1` (`ShortCut = 16430`) | Memicu menu `Edit > Delete contents`: kosongkan isi seluruh sel di baris aktif |
| **`Del` (tanpa Ctrl)** | Di dalam `StringGrid1` | **Tidak terikat shortcut apa pun** di `MainMenu1` maupun `FormKeyDown` (berbeda dengan `Ctrl+Del`) |
| **`Ctrl+C` / `Ctrl+X` / `Ctrl+V`** | Di dalam `StringGrid1` | Memicu `Ausschneiden1Click` / `Einfgen2Click`: membaca rentang baris terseleksi (`Selection.Top..Bottom`) dan **menulis/membaca berkas `zwischen.dat`** di direktori aplikasi (format clipboard baris internal NutriSurvey, bukan sekadar teks Windows biasa) |
| **`Ctrl+U` / `Ctrl+E` / `Ctrl+P` / `Ctrl+G` / `Ctrl+D` / `Ctrl+F` / `F1` / `F3`** | Global di `TMain` | Memicu masing-masing menu (`Headings...`, `Energy requirement...`, `Printout...`, `Diagram`, `Foods for deficit supply`, `Search foods for nutrients...`, `Help Contents...`, `Choose nutrients...`) |

#### B. Seluruh Item Context Menu Klik Kanan (`TMain.PopupMenu1`, 27 Item Eksplisit)
Dipicu lewat **klik kanan** pada `StringGrid1` maupun **Double-Click di `Col 2`**. Method `TMain.PopupMenu1Popup @ 0x564e30` memeriksa karakter pertama `Cells[1, StringGrid1.Row]`: **jika `Cells[1, Row]` diawali `'_'` (resep), item #2 (`Recipe composition`) dibuat `Visible=True`; jika tidak, `Visible=False`**. Seluruh grup makanan BLS `#4..#27` difilter via `CM_Exist` (`0x5573e4`) di `FormCreate` — grup yang tersedia di `bls.dat`/`rezepte.dat` tetap terlihat, sedangkan grup yang kosong di database aktif disembunyikan:

| # | Field Name | Label Verbatim (`sp[k]`) | Kondisi Tampil | Aksi saat Diklik |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `Portionen1` | `Portion sizes` (`sp[677]`) | Selalu terlihat | Memanggil `PortionClick` (buka `TPortionen` untuk baris aktif) |
| 2 | `Rezeptzusammensetzung1` | `Recipe composition` (`sp[678]`) | **Hanya `Visible=True` jika `Cells[1, Row]` berawalan `'_'`** (`PopupMenu1Popup @ 0x564e30`) | `Rezeptzusammensetzung1Click`: membuka inline overlay `TMain.ListBox2` + tombol OK `TMain.BitBtn1` menampilkan bahan penyusun resep dari `rezepte.dat` |
| 3 | `Bild1` | `Picture for food/recipe` (`sp[63]`) | Selalu terlihat di PopupMenu (menampilkan gambar jika tersedia di database foto) | `Bild1Click` (`0x564db4`): mengambil kode di `Col 1` dan membuka `TLM_bild` (`Picture`) |
| 4 | `PB` | `(&B) Bread and rolls` (`sp[679]`) | Jika ada item berkode `'B'` via `CM_Exist` | `LMGruppen` (`0x55c038`): buka `TLebensmittelwahl` terfilter hanya huruf `'B'` |
| 5 | `PC` | `(&C) Cereals, milled products` (`sp[680]`) | Jika ada item `'C'` | `LMGruppen`: buka `TLebensmittelwahl` grup `'C'` |
| 6 | `PD` | `(&D) Cakes, pastries, biscuits` (`sp[681]`) | Jika ada item `'D'` | `LMGruppen`: buka `TLebensmittelwahl` grup `'D'` |
| 7 | `PE` | `(&E) Eggs and egg products, noodles` (`sp[682]`) | Jika ada item `'E'` | `LMGruppen`: buka `TLebensmittelwahl` grup `'E'` |
| 8 | `PF` | `(&F) Fruits and fruit products` (`sp[683]`) | Jika ada item `'F'` | `LMGruppen`: buka `TLebensmittelwahl` grup `'F'` |
| 9 | `PG` | `(&G) Vegetables and vegetable products` (`sp[684]`) | Jika ada item `'G'` | `LMGruppen`: buka `TLebensmittelwahl` grup `'G'` |
| 10 | `PH` | `(&H) Legumes (mature), nuts, oilseeds` (`sp[685]`) | Jika ada item `'H'` | `LMGruppen`: buka `TLebensmittelwahl` grup `'H'` |
| 11 | `PJ` | `(&J) Vegetarian foods` (`sp[686]`) | Jika ada item `'J'` | `LMGruppen`: buka `TLebensmittelwahl` grup `'J'` |
| 12 | `PK` | `(&K) Potatoes, starchy roots, mushrooms` (`sp[687]`) | Jika ada item `'K'` | `LMGruppen`: buka `TLebensmittelwahl` grup `'K'` |
| 13 | `PL` | `(&L) Foods for special needs` (`sp[688]`) | Jika ada item `'L'` | `LMGruppen`: buka `TLebensmittelwahl` grup `'L'` |
| 14 | `PM` | `(&M) Milk, dairy products, cheese` (`sp[689]`) | Jika ada item `'M'` | `LMGruppen`: buka `TLebensmittelwahl` grup `'M'` |
| 15 | `PN` | `(&N) Non-alcoholic beverages` (`sp[690]`) | Jika ada item `'N'` | `LMGruppen`: buka `TLebensmittelwahl` grup `'N'` |
| 16 | `PP` | `(&P) Alcoholic beverages` (`sp[691]`) | Jika ada item `'P'` | `LMGruppen`: buka `TLebensmittelwahl` grup `'P'` |
| 17 | `PQ` | `(&Q) Oils, fats, butter, lard` (`sp[692]`) | Jika ada item `'Q'` | `LMGruppen`: buka `TLebensmittelwahl` grup `'Q'` |
| 18 | `PR` | `(&R) Spices, Food additives` (`sp[693]`) | Jika ada item `'R'` | `LMGruppen`: buka `TLebensmittelwahl` grup `'R'` |
| 19 | `PS` | `(&S) Sweets, candy, chocolate, ice-cream` (`sp[694]`) | Jika ada item `'S'` | `LMGruppen`: buka `TLebensmittelwahl` grup `'S'` |
| 20 | `PT` | `(&T) Fish and fish products` (`sp[695]`) | Jika ada item `'T'` | `LMGruppen`: buka `TLebensmittelwahl` grup `'T'` |
| 21 | `PU` | `(&U) Meat` (`sp[696]`) | Jika ada item `'U'` | `LMGruppen`: buka `TLebensmittelwahl` grup `'U'` |
| 22 | `PV` | `(&V) Venison, poultry, offals` (`sp[697]`) | Jika ada item `'V'` | `LMGruppen`: buka `TLebensmittelwahl` grup `'V'` |
| 23 | `PW` | `(&W) Sausage and other meat products` (`sp[698]`) | Jika ada item `'W'` | `LMGruppen`: buka `TLebensmittelwahl` grup `'W'` |
| 24 | `PX` | `(&X) Dishes mainly vegetarian` (`sp[699]`) | Jika ada item `'X'` | `LMGruppen`: buka `TLebensmittelwahl` grup `'X'` |
| 25 | `PY` | `(&Y) Dishes mainly animal` (`sp[700]`) | Jika ada item `'Y'` | `LMGruppen`: buka `TLebensmittelwahl` grup `'Y'` |
| 26 | `PZ` | `(&Z) Additional food` (`sp[701]`) | Jika ada item `'Z'` | `LMGruppen`: buka `TLebensmittelwahl` grup `'Z'` |
| 27 | `PRez` | `(&_) Recipes` (`sp[702]`) | Jika ada item `'_'` | `LMGruppen`: buka `TLebensmittelwahl` grup `'_'` |

> *(Catatan: Di `PopupMenu1` versi klik pada **area kosong**, klik kanan di sel makanan maupun baris heading/kosong tetap membuka `PopupMenu1`; tidak ada pemisahan context menu antara sel kosong vs header, hanya item #2 `Recipe composition` yang di-toggle berdasarkan apakah `Cells[1, Row]` dimulai dengan `'_'`, sedangkan double-click pada `Col > 3` meminta penyimpanan/pengelolaan clipboard `zwischen.dat`.)*

---

### 2.5 Sinkronisasi Panel `Total analysis` (`TMain.ListBox1`, Panel Kanan)

Panel kanan adalah satu `TListBox` standar berfont monospace (`Width = 200 px`, `Align = alRight`). Baris ke-`0` adalah judul mode (`sp[41]='Total analysis:'`, `sp[42]='% of recommendation:'`, `sp[40]='Meal analysis:'`, atau nama makanan aktif untuk `'FA'`), diikuti baris-baris nutrien sesuai urutan array tampilan aktif di `winebis.ini`.

#### A. Urutan 24 Baris Nutrisi Default (`Standard`, `winebis.ini` offset `0x256`)
| Urutan | ID Internal (`1..224`) | Label Tampil Verbatim (`short`) | Label Panjang (`long`) | Kode BLS | Satuan Tampil | Format Desimal Panel Kanan (`UpdateRightPanel`) | Keterangan Khusus (`TA`/`MA`/`FA` & `A%`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `1` | `energy` | `energy` | `GJ  ` | `kJ` *(atau `kcal` bila opsi `kcal` aktif)* | `0.1` (`width 5, dec 1`) | Dikonversi `/ 4.184` ke `kcal` bila opsi `Unit of energy = kcal` aktif |
| 2 | `2` | `water` | `water` | `ZW  ` | `g` | `0.1` | Baris standar 1 desimal |
| 3 | `3` | `protein` | `protein` | `ZE  ` | `g` | `0.1` | Dalam `TA`/`MA`/`FA`, jika `total_macro_kj > 0`, menempelkan **` (XX%)`** = `round(P_g * 17 / macro_kJ * 100)` |
| 4 | `4` | `fat` | `fat` | `ZF  ` | `g` | `0.1` | Dalam `TA`/`MA`/`FA`, jika `total_macro_kj > 0`, menempelkan **` (XX%)`** = `round(F_g * 37 / macro_kJ * 100)` |
| 5 | `5` | `carbohydr.` | `carbohydrate` | `ZK  ` | `g` | `0.1` | Dalam `TA`/`MA`/`FA`, jika `total_macro_kj > 0`, menempelkan **` (XX%)`** = `round(C_g * 17 / macro_kJ * 100)` |
| 6 | `6` | `dietary fiber` | `dietary fiber` | `ZB  ` | `g` | `0.1` | Baris standar 1 desimal |
| 7 | `9` | `alcohol` | `alcohol` | `ZA  ` | `g` | `0.1` | Dalam `TA`/`MA`/`FA`, jika `total_macro_kj > 0`, menempelkan **` (XX%)`** = `round(Alc_g * 29 / macro_kJ * 100)` |
| 8 | `127` | `PUFA` | `poly unsaturated fatty acids` | `FP  ` | `g` | `0.1` | Baris standar 1 desimal |
| 9 | `132` | `cholesterol` | `cholesterol` | `FC  ` | `mg` | `0.1` | Baris standar 1 desimal |
| 10 | `10` | `Vit. A` | `Vit. A (retinolequiv.)` | `VA  ` | `µg` | `0.1` | Baris standar 1 desimal |
| 11 | `12` | `carotene` | `carotene` | `VAC ` | `mg` | `0.1` | Baris standar 1 desimal |
| 12 | `14` | `Vit. E (eq.)` | `Vit. E (tocopherolequiv.)` | `VE  ` | `mg` | `0.1` | Baris standar 1 desimal |
| 13 | `17` | `Vit. B1` | `thiamine` | `VB1 ` | `mg` | `0.1` | Baris standar 1 desimal |
| 14 | `18` | `Vit. B2` | `riboflavine` | `VB2 ` | `mg` | `0.1` | Baris standar 1 desimal |
| 15 | `22` | `Vit. B6` | `pyridoxine` | `VB6 ` | `mg` | `0.1` | Baris standar 1 desimal |
| 16 | `25` | `tot. fol.acid` | `total folic acid` | `VB9G` | `µg` | `0.1` | Baris standar 1 desimal |
| 17 | `28` | `Vit. C` | `Vit. C (ascorbic acid)` | `VC  ` | `mg` | `0.1` | Baris standar 1 desimal |
| 18 | `29` | `sodium` | `sodium` | `MNA ` | `mg` | `0.1` | Baris standar 1 desimal |
| 19 | `30` | `potassium` | `potassium` | `MK  ` | `mg` | `0.1` | Baris standar 1 desimal |
| 20 | `31` | `calcium` | `calcium` | `MCA ` | `mg` | `0.1` | Baris standar 1 desimal |
| 21 | `32` | `magnesium` | `magnesium` | `MMG ` | `mg` | `0.1` | Baris standar 1 desimal |
| 22 | `33` | `phosphorus` | `phosphorus` | `MP  ` | `mg` | `0.1` | Baris standar 1 desimal |
| 23 | `36` | `iron` | `iron` | `MFE ` | `mg` | `0.1` | Baris standar 1 desimal |
| 24 | `37` | `zinc` | `zinc` | `MZN ` | `mg` | `0.1` | Baris standar 1 desimal |

#### B. Rumus Perubahan Nilai untuk Kelima Mode `Display options` (`UpdateRightPanel @ 0x5595b0`)
Misalkan $V_{r,n} = \frac{\text{Amount}_r}{100} \times \text{Per100g}_{r,n}$, $D = \text{Days}$ (`Edit1 >= 1`), dan $R_{p,n}$ adalah target rekomendasi profil `ComboBox1` (`[0x57ecc4]`, dikalikan `Days` pada `0x55a6cf` sebelum perbandingan):

| Mode | Header Baris 0 | Rumus Nilai per Baris Nutrien $n$ | Format Baris Monospace & Kondisi Khusus |
| :--- | :--- | :--- | :--- |
| **`TA`** (`'GA'`) | `Total analysis:` (`sp[41]`) | $T_n = \frac{\sum_{r \in \text{all foods}} V_{r,n}}{D}$ | `energy`: padding nama ke 16 karakter + angka `(5,1)` + `' '` + unit (`kJ`/`kcal`). Untuk `protein(3)`, `fat(4)`, `carbohydr.(5)`, `alcohol(9)`: padding nama ke 10 karakter + angka + `' '` + unit + **`' (' + round(...) + '%)'`** bila $\text{MacroKJ} = 17P + 37F + 17C + 29A > 0$. Nutrien lain: padding nama ke 19 karakter + angka `(5,1)` + `' '` + unit |
| **`A%`** (`'G%'`) | `% of recommendation:` (`sp[42]`) | Jika $(R_{p,n} \cdot D) > 0.0001$: $\text{Pct}_n = \frac{100}{R_{p,n} \cdot D} \cdot \sum_{r} V_{r,n}$; jika tidak: `-1.0` | Jika $\text{Pct}_n \ge 0$: padding nama ke 14 karakter + angka `(5,1)` + `' %'`. Jika tidak ada rekomendasi ($\text{Pct}_n < 0$): menampilkan **`'   -'`**, tanpa progress bar HTML/grafis |
| **`FA`** (`'EA'`) | `<Food name baris aktif>` | $\text{FA}_n = V_{\text{Row}, n}$ *(TIDAK dibagi `Days`! Nilai per porsi makanan baris kursor)* | Nama makanan baris aktif dari `Cells[2, Row]` ditaruh pada indeks baris 0 (jika kursor berada di baris kosong/heading, nilai nutrien = `0`). Perubahan kursor via klik (`StringGrid1Click`) atau panah (`StringGrid1KeyDown`) langsung memperbarui `ListBox1`. Menampilkan inline `(XX%)` Atwater untuk 4 makronutrien bila $\text{MacroKJ} > 0$ |
| **`MA`** (`'ZA'`) | `Meal analysis:` (`sp[40]`) | $M_n = \frac{\sum_{r \in \text{blok meal aktif}} V_{r,n}}{D}$ *(hanya baris di antara heading `'_'` di atas kursor sampai sebelum heading `'_'` berikutnya)* | Sama dengan `TA` (termasuk pembagi `Days` dan `(XX%)` Atwater inline pada 4 makronutrien), tetapi dibatasi ke blok waktu makan aktif kursor saat itu |
| **`NC`** (`'NA'`) | Panel disembunyikan | Tidak dirender | `ListBox1.Visible = False`; `StringGrid1.Align = alClient` memanjangkan tabel diet hingga sisi paling kanan jendela |

---

## FASE 3: PEMINDAIAN 1:1 ISI & TATA LETAK SETIAP MODAL DIALOG & SUB-FORM (44/44 DFM + SYSTEM DIALOGS)

Seluruh **44 DFM** yang tertanam pada biner `nutrisurvey.exe` dikelompokkan menjadi:
- **Grup A (3 Form):** Shell utama (`TMAIN`), Editor RTF bersama (`TMAINFORM`), dan Dialog About (`TINTRO`).
- **Grup B (25 Form Aktif + Inline Overlay + System Prompts + `help.chm`):** Seluruh modal, sub-modal, dan popup yang dapat dipicu dari antarmuka default NutriSurvey Inggris yang terlihat.
- **Grup C (16 Form Tersembunyi / Legacy):** Seluruh modal dari menu yang disembunyikan oleh `FormCreate` (`Individual printout`, `Diets`, `LP`, `Client database`, `ENA for SMART`, `Mail merge`).

---

### GRUP A: SHELL UTAMA & SUB-FORM BERSAMA (3 FORM)

#### Form A1: `TMAIN` — Main Workspace
- **Judul Jendela Verbatim:** `NutriSurvey for Windows` (`sp[46]`, DFM: `EBISpro für Windows`), diikuti ` - <nama file>` atau informasi tambahan.
- **Dimensi & Properti Form:** `Width = 1053 px`, `Height = 757 px` (atau tinggi grid `Screen.Height - 200`), `Position = poScreenCenter`, `BorderIcons = [biSystemMenu, biMinimize, biMaximize, biHelp]`.
- **Tata Letak & Inventaris Komponen:** Sudah dijabarkan 100% eksplisit pada **Fase 1** (`MainMenu1`, `Panel1` Toolbar, Sub-header `ComboBox1`/`Label2`/`Portion`/`Edit1`/`UpDown1`/`Label1`, `GroupBox1` Display options) dan **Fase 2** (`StringGrid1`, `ListBox1`, `ListBox2`+`BitBtn1`, `OpenDialog1`, `SaveDialog1`, `PrintDialog1`, `PopupMenu1`).

#### Form A2: `TMAINFORM` — RTF Report Viewer & Editor
- **Dipicu oleh:** `Calculations > Printout of the current food record` (`Ctrl+P` ketika mode `Word processing` nonaktif atau saat output internal RTF), `Display options > Print`, `Calculations > Foods for deficit supply`, `Calculations > Food group distribution`, `Calculations > Food Frequency > Print`, `Extras` / Laporan `TManalys`, serta konversi RTF saat tombol OK/Print ditekan.
- **Judul Jendela Verbatim:** `<nama file atau Untitled> - Editor` (FormCreate menimpa caption judul dokumen menjadi `'Untitled'`, nama RTF default di `FormActivate`: `'noname.rtf'`).
- **Dimensi & Properti Form:** `Width = 625 px`, `Height = 407 px`, `Visible = True`, resizable (`MainForm`).

```text
+------------------------------------------------------------------------------+
| [File] [Edit]                                                                |
+------------------------------------------------------------------------------+
| [New][Open][Save][Print] | [Undo][Cut][Copy][Paste] | [FontName v][Size][^v] |
|   | [B][I][U] | [L][C][R] | [Bullets]                                        |
+------------------------------------------------------------------------------+
| [ê][é]------------------------------ RulerLine -------------------------[ñ]  |
+------------------------------------------------------------------------------+
|                                                                              |
|                         RichEdit1 (Align = alClient)                         |
|                                                                              |
+------------------------------------------------------------------------------+
| StatusBar (Align = alBottom)                                                 |
+------------------------------------------------------------------------------+
```

- **Inventaris Komponen Internal 100% Eksplisit (`FormCreate @ 0x488160` mengonversi teks Jerman ke Inggris):**
  1. **Menu Bar (`MainMenu`):**
     - `Datei` (`File`): `FileNewItem` (`New`), `FileOpenItem` (`Open`), `FileSaveItem` (`Save`), `FileSaveAsItem` (`Save as`), `N1` (separator `-`), `FilePrintItem` (`Print`), `N4` (separator `-`), `FileExitItem` (`Exit`).
     - `Bearbeiten` (`Edit`): `EditUndoItem` (`Undo`), `N2` (separator `-`), `EditCutItem` (`Cut`), `EditCopyItem` (`Copy`), `EditPasteItem` (`Paste`), `N5` (separator `-`), `miEditFont` (`Font`).
  2. **Toolbar (`SpeedBar: TPanel`, `Align=alTop`, `Height=32`):**
     - `OpenButton` (`25x25`, Hint `'New'`, `OnClick='FileNew'`)
     - `SpeedButton1` (`25x25`, Hint `'Open'`, `OnClick='FileOpen'`)
     - `SaveButton` (`25x25`, Hint `'Save'`, `OnClick='FileSave'`)
     - `PrintButton` (`25x25`, Hint `'Print'`, `OnClick='FilePrint'`)
     - `UndoButton` (`25x25`, Hint `'Undo'`, `OnClick='EditUndo'`)
     - `CutButton` (`25x25`, Hint `'Cut'`, `OnClick='EditCut'`)
     - `CopyButton` (`25x25`, Hint `'Copy'`, `OnClick='EditCopy'`)
     - `PasteButton` (`25x25`, Hint `'Paste'`, `OnClick='EditPaste'`)
     - `FontName: TComboBox` (`Left=218, Width=131, Height=24`, berisi daftar font sistem Windows dari `Screen.Fonts`, `OnChange='FontNameChange'`)
     - `FontSize: TEdit` (`Left=352, Width=31, Height=24`, Text `'0'`, `OnChange='FontSizeChange'`) + `UpDown1: TUpDown` (`Left=383, Width=15, Height=24`, `Min=0`)
     - `BoldButton` (`25x25`, Hint `'Bold'`, `OnClick='BoldButtonClick'`)
     - `ItalicButton` (`25x25`, Hint `'Italic'`, `OnClick='ItalicButtonClick'`)
     - `UnderlineButton` (`25x25`, Hint `'Underline'`, `OnClick='UnderlineButtonClick'`)
     - `LeftAlign` (`25x25`, Hint `'Left align'`, `Tag=0`, `OnClick='AlignButtonClick'`)
     - `CenterAlign` (`25x25`, Hint `'Center align'`, `Tag=2`, `OnClick='AlignButtonClick'`)
     - `RightAlign` (`25x25`, Hint `'Right align'`, `Tag=1`, `OnClick='AlignButtonClick'`)
     - `BulletsButton` (`25x25`, Hint `'Bullets'`, `OnClick='BulletsButtonClick'`)
  3. **Ruler (`TPanel`, `Align=alTop`, `Height=26`):** `FirstInd` (`TLabel`, Wingdings glyph `'ê'`), `LeftInd` (`TLabel`, `'é'`), `RulerLine` (`TBevel`), `RightInd` (`TLabel`, `'ñ'`).
  4. **Workspace:** `RichEdit1: TRichEdit` (`Align=alClient`, `OnSelectionChange` menyinkronkan toggle state `B/I/U/Align/Bullets/FontName/FontSize`).
  5. **Footer & Dialog Sistem:** `StatusBar: TStatusBar`; `OpenDialog` & `SaveDialog` (`Filter='Rich Text Files (*.RTF)|*.RTF|Text Files (*.TXT)|*.TXT'`, `DefaultExt='rtf'`), `PrintDialog`, `FontDialog1`; pesan konfirmasi `OK to overwrite %s`.

#### Form A3: `TINTRO` — Dialog About (`Help > Info`) & Splash Screen
- **Dipicu oleh:** `Help > Info` (atau saat startup bila aktif).
- **Judul Jendela Verbatim:** `'   '` (3 spasi kosong), `BorderStyle = bsDialog`, **`BorderIcons = []`** (tanpa tombol close `X` di pojok kanan atas), `Position = poScreenCenter`, `ClientWidth = 497`, `ClientHeight = 338`.

```text
+---------------------------------------------------------------+
|                                                               |
|                   NutriSurvey for Windows                     |
|         SEAMEO-TROPMED RCCN-University of Indonesia           |
|              Copyright (c) 2007 Dr. Juergen Erhardt           |
|                                                               |
|  E-Mail: mail@nutrisurvey.de    Internet: www.nutrisurvey.de  |
| ------------------------------------------------------------- |
|                                                               |
|                   Only for non commercial use                 |
|                                                               |
|           Best viewed with 800*600 and small fonts!           |
|        Please visit the webpage for the newest version        |
|                                                               |
|                           [  OK  ]                            |
+---------------------------------------------------------------+
```

- **Inventaris Komponen Internal 100% Eksplisit (`FormCreate @ 0x551d74` menimpa seluruh DFM):**
  1. `Label1: TLabel` (`Left=4, Top=12, Width=493, Height=37`): Runtime **`'NutriSurvey for Windows'`** (DFM: `'EBISpro für Windows'`).
  2. `Label11: TLabel` (`Left=4, Top=55, Width=493, Height=24`): Runtime **`'Copyright (c) 2007 Dr. Juergen Erhardt'`** (DFM: `'Entwickelt an der Universität Hohenheim, Stuttgart'`).
  3. `Label2: TLabel` (`Left=4, Top=81, Width=493, Height=24`): Runtime **`'SEAMEO-TROPMED RCCN-University of Indonesia'`** (DFM: `'Copyright © 2004 Dr. J. Erhardt, Version 5.0'`).
  4. `Label10: TLabel` (`Left=27` setelah `SetLeft(0x1b)`, `Top=119`): `'E-Mail:'`.
  5. `Label7: TLabel` (`Left=82` setelah `SetLeft(0x52)`, `Top=119`): `'mail@nutrisurvey.de'` — clickable link (`Label7Click @ 0x552008` memanggil `ShellExecute('MAILTO:mail@nutrisurvey.de')`).
  6. `Label9: TLabel` (`Left=252` setelah `SetLeft(0xfc)`, `Top=119`): `'Internet:'`.
  7. `Label8: TLabel` (`Left=307` setelah `SetLeft(0x133)`, `Top=119`): Runtime **`'www.nutrisurvey.de'`** (DFM: `'www.ebispro.de'`) — clickable link (`Label8Click @ 0x552098` memanggil `ShellExecute('http://www.nutrisurvey.de')`).
  8. `Bevel1: TBevel` (`Left=4, Top=154, Width=493, Height=7`): Garis pemisah horizontal.
  9. `Label5: TLabel` (`Left=4, Top=162, Width=493, Height=17`): Konten dinamis registrasi / kosong pada edisi gratis.
  10. `Label3: TLabel` (`Left=4, Top=192, Height=20`, Width diset via `0x435e30` ke `180`): Runtime **`'Only for non commercial use'`**.
  11. `Label4: TLabel` (`Left=4, Top=230, Width=493, Height=24`): `'Best viewed with 800*600 and small fonts!'`.
  12. `Label6: TLabel` (`Left=4, Top=250, Width=493, Height=24`): `'Please visit the webpage for the newest version'`.
  13. `Label12: TLabel` (`Left=4, Top=272, Width=493, Height=13`): Kosong.
  14. `BitBtn3: TBitBtn` (`Left=207, Top=301, Width=85, Height=25`, `Kind='bkOK'`, `OnClick='Button1Click'`): Tutup dialog.

---

### GRUP B: 25 MODAL AKTIF, INLINE OVERLAY, SYSTEM PROMPTS & HELP VIEWER

#### Modal B1: `TUBERSCHRIFTEN` — Pilihan Section Heading
- **Dipicu oleh:** `Edit > Headings...` (`Ctrl+U`) atau ikon toolbar `Headings` (kuas).
- **Judul Jendela Verbatim:** `Headings` (`sp[247]`, DFM: `Überschriften`).
- **Dimensi & Gaya:** `ClientWidth = 321 px`, `ClientHeight = 169 px`, `BorderStyle = bsDialog`, `Position = poScreenCenter`.

```text
+-------------------------------------------+
| Headings                                X |
+-------------------------------------------+
| +-----------------------+  [    OK    ]   |
| | BREAKFAST             |                 |
| | 1. BREAK              |  [  Cancel  ]   |
| | LUNCH                 |                 |
| | 2. BREAK              |                 |
| | DINNER                |                 |
| | IN BETWEEN            |                 |
| +-----------------------+                 |
+-------------------------------------------+
```

- **Inventaris Komponen Internal 100% Eksplisit:**
  1. `Uberschr: TListBox` (`Left=16, Top=8, Width=193, Height=113`): Memuat tepat **6 item verbatim** dari `sprache.dat`: `BREAKFAST`, `1. BREAK`, `LUNCH`, `2. BREAK`, `DINNER`, `IN BETWEEN`. Mendukung `OnDblClick = OKBtnClick`.
  2. `OKBtn: TBitBtn` (`Left=226, Top=10, Width=80, Height=25`, `Caption='&OK'`, `Kind='bkOK'`): Memasukkan `Col 1 = '_'` dan `Col 2 = <item terpilih>` ke baris aktif `TMain.StringGrid1`, membersihkan `Col 3..N`, menandai kotor, dan refresh panel kanan.
  3. `CancelBtn: TBitBtn` (`Left=226, Top=43, Width=80, Height=25`, `Kind='bkCancel'`): Tutup tanpa mengubah grid.

---

#### Modal B2: `TLEBENSMITTELWAHL` — Pilihan Makanan (`Food selection`)
- **Dipicu oleh:** (a) Menekan `Enter` di sel `Col 2` (`Food`) saat hasil pencarian > 1 item; (b) Klik grup makanan `(&B)..(&_)` pada `PopupMenu1`.
- **Judul Jendela Verbatim:** `Food selection` (`sp[235]`, DFM: `Lebensmittelwahl`).
- **Dimensi & Gaya:** `ClientWidth = 745 px`, `ClientHeight = 520 px`, `BorderStyle = bsDialog`, `Position = poScreenCenter`.

```text
+--------------------------------------------------------------------------+
| Food selection                                                         X |
+--------------------------------------------------------------------------+
| [ &Fix ]  [ &Sort ]  ([Picture]*)                                        |
+--------------------------------------------------------------------------+
| BLS     | No. | Food                      | Synonyms        | <ActiveN*> |
|=========+=====+===========================+=================+============|
| B101000 |   1 | Roggenbrot                |                 |      920   |
| B102000 |   2 | Weizenmischbrot           | Graubrot        |      995   |
| (baris berikutnya diisi dari bls.dat sesuai grup terpilih)               |
+--------------------------------------------------------------------------+
 * Tombol Picture muncul HANYA jika baris terpilih memiliki gambar foto
 * Kolom 4 (kanan) berisi nilai nutrien/energi aktif sesuai tampilan
```

- **Inventaris Komponen Internal 100% Eksplisit:**
  1. `Button2: TButton` (`Left=5, Top=2, Width=85, Height=25`): Caption **`&Fix`** (`sp[630]`). Mengunci kolom tetap grid (`FixedCols`).
  2. `Button1: TButton` (`Left=95, Top=2, Width=85, Height=25`): Caption **`&Sort`** (DFM). Catatan binary penting (`0x4994a8 -> jmp 0x49955a`): pada build `nutrisurvey.unpacked.exe`, `Button1Click` terhubung ke rutin seleksi/konfirmasi yang sama dengan `LM_WahlDblClick` dan `LM_WahlKeyPress`!
  3. `BitBtn1: TBitBtn` (`Left=185, Top=2, Width=85, Height=25`, `Caption='Bild'` di DFM): Awal `Visible=False`; diset `Visible=True` di `LM_WahlClick` (`0x499649`) **hanya apabila makanan terpilih memiliki entri gambar**, dan membuka `TLM_bild` (`Picture`).
  4. `LM_Wahl: TStringGrid` (`Left=0, Top=40, Width=745, Height=480`, `Align=alBottom`, `ColCount=28`, `RowCount=3000`, `FixedCols=2`, Options: vertical/horizontal lines + range select + column sizing; **tidak ada `goEditing`** — pengguna tidak mengetik filter di dalam dialog!):
     - `Col 0` (`Width=65`): Header `'BLS'` (kode makanan 7 karakter, fixed/gray).
     - `Col 1` (`Width=40`): Header `'No.'` (`sp[145]`, nomor urut `1..M`, fixed/gray).
     - `Col 2` (`Width=250`): Header `'Food'` (`sp[146]`).
     - `Col 3` (`Width=150`): Header `'Synonyms'` (`sp[499]`).
     - `Col 4` (`Width=75`): Header `''` / kolom data nutrien pertama hingga kolom nutrien berikutnya (`Col 4..Col 27`).
     - **Aksi:** Klik memilih baris & mengecek foto (`BitBtn1`); **Double-Click** atau tekan **`Enter`** (`LM_WahlKeyPress`) langsung memilih makanan tersebut, menuliskannya ke baris aktif `TMain.StringGrid1`, memindahkan fokus ke **`Col = 3` (`Amount`)** untuk entri gram, dan menutup modal.

---

#### Modal B3: `TLM_BILD` — Penampil Gambar Makanan/Resep
- **Dipicu oleh:** Klik kanan `PopupMenu1 > Picture for food/recipe`, tombol `Picture` di `TLebensmittelwahl`, atau tombol `Picture` di `TLebensmittel`.
- **Judul Jendela Verbatim:** `LM_bild` (atau judul kode/makanan bila diatur saat pemanggilan; DFM tidak menyetel `Caption` khusus selain default `LM_bild`).
- **Dimensi & Gaya:** `ClientWidth = 589 px`, `ClientHeight = 406 px`, `BorderStyle = bsDialog`, `BorderIcons = [biSystemMenu]`, `Position = poScreenCenter`.

```text
+---------------------------------------------------------------+
| LM_bild                                                     X |
+---------------------------------------------------------------+
|                                                               |
|              Image1: TImage (589 x 406, alClient)             |
|                                                               |
+---------------------------------------------------------------+
```

- **Inventaris Komponen Internal 100% Eksplisit:**
  1. `Image1: TImage` (`Left=0, Top=0, Width=589, Height=406`, `Align=alClient`): Memuat file gambar JPG/BMP dari direktori program/gambar berdasarkan kode makanan aktif (`FormCreate @ 0x498ba4`).

---

#### Modal B4: `TPORTIONEN` — Pilihan Ukuran Porsi (`Selection of portions`)
- **Dipicu oleh:** Tombol sub-header `Portion`, menekan `'p'` atau `Enter` di sel `Col 3` kosong, Double-Click sel `Col 3`, atau klik kanan `PopupMenu1 > Portion sizes`.
- **Judul Jendela Verbatim:** `Selection of portions` (`sp[240]`, DFM: `Portionswahl`).
- **Dimensi & Gaya:** `ClientWidth = 401 px`, `ClientHeight = 350 px`, `BorderStyle = bsDialog`, `BorderIcons = [biSystemMenu]`, `Position = poScreenCenter`.

```text
+---------------------------------------------------+
| Selection of portions                           X |
+---------------------------------------------------+
| Portion size     |  g |  +---------------------+  |
|==================+====|  | (daily/weekly/mo*)  |  |
| Standard portion:| 125|  | Factor              |  |
| 1/2 piece        |  62|  |  [&1]  [&2]  [&3]   |  |
| Slice middle     |  45|  |  [&4]  [&5]  [&6]   |  |
| (baris lain)     |    |  |  [&7]  [&8]  [&9]   |  |
| Kitchen waste    |  15|  +---------------------+  |
|                  |    |  [   &other amount    ]   |
|                  |    |  [ Edit1 (angka/fr)  ]   |
|                  |    |  [     &Pictures      ]   |
|                  |    |  [      Cancel        ]   |
|                  |    |  [        &OK         ]   |
+---------------------------------------------------+
 * Radio daily/weekly/monthly DISEMBUNYIKAN (Visible=False) di mode normal
```

- **Inventaris Komponen Internal 100% Eksplisit (`FormActivate @ 0x50042c`):**
  1. `StringGrid2: TStringGrid` (`Left=0, Top=0, Width=401, Height=350`, `Align=alClient`, `ColCount=2`, `RowCount=13`, `FixedCols=1`, `FixedRows=1`):
     - `Col 0` (`Width=200`): Header `'Portion size'` (`sp[159]`).
     - `Col 1` (`Width=50`): Header `'  g'` (literal dengan 2 spasi depan!).
     - Row `1`: **`'Standard portion:'`** (`sp[157]`) + nilai gram default BLS.
     - Row `2..k`: Daftar porsi makanan tersebut (diisi dari `sp[unit_idx]` + gram per unit).
     - Baris terakhir: **`'Kitchen waste'`** (`sp[158]`) + persentase/gram sisa dapur makanan tersebut.
     - Interaksi: Double-Click (`StringGrid2DblClick`) atau tekan `Enter`/ketik digit (`StringGrid2KeyPress`) pada baris porsi langsung mengaplikasikan `factor * grams` dengan label `'1 <portion name>'` (atau `<factor> <portion name>`).
  2. `Panel1: TPanel` (`Left=272, Top=10, Width=113, Height=167`):
     - `daily: TRadioButton` (`Caption='&daily'`, `sp[745]`), `weekly: TRadioButton` (`Caption='&weekly'`, `sp[746]`), `monthly: TRadioButton` (`Caption='&monthly'`, `sp[747]`): Pada mode food record standar (`!='w'`), ketiganya **diset `Visible=False` di `FormActivate @ 0x5004fb..0x500515`**; hanya terlihat saat masuk mode Food Frequency `'w'` (`Calculations > Food Frequency > Enter data`), dan `daily` diset default terpilih. Pembagi periode: `weekly` = `/7`, `monthly` = `/30`.
     - `GroupBox1: TGroupBox` (`Caption='Factor'`, `sp[664]`, `Left=10, Top=62, Width=97, Height=97`): Berisi keypad 3x3 **`TSpeedButton`** bertulis `&1`, `&2`, `&3`, `&4`, `&5`, `&6`, `&7`, `&8`, `&9` (`OnClick='Faktor'`). Mengklik angka `1..9` langsung menghitung `angka * gram_porsi` tanpa harus mengetik.
  3. `Button1: TButton` (`Left=287, Top=181, Width=85, Height=25`, `Caption='&other amount'`, `sp[665]`): Memfokuskan kursor ke `Edit1` untuk entri faktor kustom (mis. `0.5`, `1.5`, `2.25`).
  4. `Edit1: TEdit` (`Left=282, Top=211, Width=99, Height=21`): Kotak input teks faktor kustom (mengganti faktor jika diisi).
  5. `Button2: TButton` (`Left=287, Top=240, Width=85, Height=25`, `Caption='&Pictures'`, `sp[748]`): Membuka sub-modal **`TPortionSize` (`Portionsbilder`)**.
  6. `BitBtn2: TBitBtn` (`Left=287, Top=272, Width=85, Height=25`, `Kind='bkCancel'`): Batal & tutup tanpa perubahan.
  7. `BitBtn1: TBitBtn` (`Left=287, Top=302, Width=85, Height=25`, `Caption='&OK'`, `Kind='bkOK'`, `OnClick='StringGrid2DblClick'`): Mengalikan faktor (`Edit1` atau tombol `1..9` atau default `1`) dengan berat gram baris terpilih di `StringGrid2`, menulis ke `TMain.StringGrid1` (`Col 3` gram, `Col 4` `'1 <porsi>'`), hitung ulang baris + `UpdateRightPanel`, lalu tutup.

---

#### Modal B5: `TPORTIONSIZE` — Galeri Gambar Porsi (`Portionsbilder`)
- **Dipicu oleh:** Tombol `&Pictures` (`Button2`) di dalam modal `TPortionen`.
- **Judul Jendela Verbatim:** `Portionsbilder` (DFM tidak ditimpa `sprache.dat`).
- **Dimensi & Gaya:** `ClientWidth = 617 px`, `ClientHeight = 403 px`, `BorderStyle = bsDialog`, `Position = poDesktopCenter`.

```text
+-------------------------------------------------------------------+
| Portionsbilder                                                    |
+-------------------------------------------------------------------+
| +-------------+  +-------------+  +-------------+   [Img1] [Img2] |
| |   Image4    |  |   Image5    |  |   Image6    |   [Img3] [Img10]|
| |  (160x160)  |  |  (160x160)  |  |  (160x160)  |   [Img11][Img12]|
| +-------------+  +-------------+  +-------------+   [Img13][Img14]|
|     Label1           Label2           Label3        [Img15][Img16]|
| +-------------+  +-------------+  +-------------+                 |
| |   Image7    |  |   Image8    |  |   Image9    |                 |
| |  (160x160)  |  |  (160x160)  |  |  (160x160)  |   [    OK     ] |
| +-------------+  +-------------+  +-------------+                 |
|     Label4           Label5           Label6                      |
+-------------------------------------------------------------------+
```

- **Inventaris Komponen Internal 100% Eksplisit:**
  1. Grid 2x3 foto ukuran porsi besar (`160x160` px): `Image4`/`Shape1`/`Label1`, `Image5`/`Shape2`/`Label2`, `Image6`/`Shape3`/`Label3`, `Image7`/`Shape4`/`Label4`, `Image8`/`Shape5`/`Label5`, `Image9`/`Shape6`/`Label6`.
  2. Kolom kanan 2x5 foto pembanding referensi (`49x49` px berbingkai `Shape7..Shape11`): `Image1` & `Image2` (`Top=16`), `Image3` & `Image10` (`Top=72`), `Image11` & `Image12` (`Top=128`), `Image13` & `Image14` (`Top=184`), `Image15` & `Image16` (`Top=240`).
  3. `BitBtn1: TBitBtn` (`Left=518, Top=345, Width=80, Height=25`, `Kind='bkOK'`): Menutup galeri & kembali ke `TPortionen`.

---

#### Inline Overlay di `TMAIN`: Panel `Recipe composition` (`ListBox2` + `BitBtn1`)
- **Dipicu oleh:** Klik kanan `PopupMenu1 > Recipe composition` (`Rezeptzusammensetzung1Click @ 0x563370`) pada baris makanan dengan kode berawalan `'_'` (resep).
- **Bentuk Visual:** **BUKAN modal dialog terpisah** — melainkan kontrol mengambang di atas `TMain.StringGrid1` yang awalnya `Visible=False` lalu dibuat `Visible=True`:
  - `TMain.ListBox2` (`Left=116, Top=112, Width=311, Height=289`): Menampilkan judul `Recipe` (`sp[109]`) + daftar bahan penyusun beserta berat gram masing-masing dari `rezepte.dat`.
  - `TMain.BitBtn1` (`Left=342, Top=368, Width=75, Height=25`, `Kind='bkOK'`): `BitBtn1Click @ 0x563350` menyembunyikan kembali `ListBox2` dan `BitBtn1` (`SetVisible(0)`).

---

#### Modal B6: `TENERGY` — Kalkulator Kebutuhan Energi & Antropometri
- **Dipicu oleh:** `Calculations > Energy requirement...` (`Ctrl+E`) atau ikon toolbar pelari `Calculation of energy requirement`.
- **Judul Jendela Verbatim:** `Energiebedarf und Anthropometrie` (DFM tidak menimpa judul form lewat `sp` pada `FormActivate`; DFM `BorderStyle=bsDialog`, `BorderIcons=[biSystemMenu]`).
- **Dimensi & Gaya:** `ClientWidth = 706 px`, `ClientHeight = 397 px`, `Position = poScreenCenter`.

```text
+------------------------------------------------------------------------------+
| Energiebedarf und Anthropometrie                                           X |
+------------------------------------------------------------------------------+
| +-- Personal data --------------------+ +-- Optional data -----------------+ |
| | Name                                | | min     [kJ/(kg*h)] Energy costs | |
| | [_______________________] [Kind of  | | [   0]^v Sleeping             [ ] | |
| |                           | work:   | | [   0]^v Sitting              [ ] | |
| | [ 15]^v Age    ( ) &female| ()v.ligh| | [   0]^v [ComboBox1        v] [ ] | |
| |                ( ) &male  | ()light | | [   0]^v [ComboBox2        v] [ ] | |
| | [120]^v Height            | ()medium| | [   0]^v [ComboBox3        v] [ ] | |
| |         (cm)              | ()heavy | | [   0]^v [ComboBox4        v] [ ] | |
| | [ 30]^v Weight            | ()v.heav| | [   0]^v [ComboBox5        v] [ ] | |
| |         (kg)              | [ Info ]| | [   0]^v [ComboBox6        v] [ ] | |
| +---------------------------+---------+ | [   0]^v [ComboBox7        v] [ ] | |
| +-- Result ---------------------------+ |                                  | |
| | Basal       Additional    Sum       | | *(Edit4/5/6 Fat%/Waist/Hip HIDDEN| |
| | <GU_Label>  <LU_Label>    <Summe>   | |   saat FormActivate @ 0x571d92)* | |
| |                           Recommen.:| +----------------------------------+ |
| | BMI     <Label52>         <Empfehl> |                                      |
| | [===== Image1 BMI bar ====]         | [ Reset ]        [ Help ] [ Close  ] |
| | [W&eight reduct..] [Weight gain di..| *(Button2 Print preview HIDDEN)*     |
| +-------------------------------------+--------------------------------------+
```

- **Inventaris Komponen Internal 100% Eksplisit (`FormActivate @ 0x571d54`):**
  1. **GroupBox Kiri Atas — `Grundumsatz` (`Personal data`, `sp[561]`, `Left=0, Top=0, Width=345, Height=193`):**
     - `Label20` (`Name`, `sp[766]`) + `Name: TEdit` (`Left=9, Top=36, Width=193, MaxLength=23`, Text awal `'Name'`).
     - `Label1` (`Age`, `sp[562]`) + `Edit1: TEdit` + `UpDown1: TUpDown` (`Min=15, Max=99, Position=15`).
     - `Label2` (`Height (cm)`, `sp[563]`) + `Edit2: TEdit` + `UpDown2: TUpDown` (`Min=120, Max=250, Position=120`).
     - `Label3` (`Weight (kg)`, `sp[564]`) + `Edit3: TEdit` + `UpDown3: TUpDown` (`Min=30, Max=500, Position=30`).
     - Radio Jenis Kelamin: `weiblich` (`&female`, `sp[565]`), `maennlich` (`&male`, `sp[566]`), `OnClick='WertChange'`.
     - Sub-grup `RadioGroup1` (`Kind of work`, `sp[755]`, `Left=220, Top=14, Width=113, Height=168`):
       - `sehrleicht: TRadioButton` (`very light`, `sp[762]`, PAL `1.4`)
       - `leicht: TRadioButton` (`light`, `sp[756]`, PAL `1.55` / sesuai kurva PAL)
       - `mittel: TRadioButton` (`medium`, `sp[757]`)
       - `schwer: TRadioButton` (`heavy`, `sp[758]`)
       - `sehrschwer: TRadioButton` (`very heavy`, `sp[763]`)
       - *(Saat mengklik radio `sehrleicht..sehrschwer` lewat `sehrleichtClick @ 0x573570`, bila sebelumnya ada jam aktivitas di `LZ_Essen`, itu direset ke `'0'` agar mode radio dan mode 24-jam saling menimpa dengan bersih!)*
     - `Info: TButton` (`Caption='Info'`, `Left=239, Top=151, Width=63, Height=20`, `OnClick='InfoClick'`).
     - `Button5: TButton` (`Caption='Import data from other food record'`, `sp[290]`, **`Visible=False` statis di DFM**): Mengimpor profil personal dari `.epl` lain.
  2. **GroupBox Kiri Bawah — `GroupBox3` (`Result`, `sp[25]`, `Left=0, Top=216, Width=345, Height=173`):**
     - `Label7` (`Basal`, `sp[567]`) -> `GU_Label` (hasil BMR).
     - `Label8` (`Additional`, `sp[568]`) -> `LU_Label` (tambahan aktivitas).
     - `Label9` (`Sum`, `sp[569]`) -> `Summe_Label` (Total kJ atau kcal `/day`).
     - `Label59` (`Recommended:`, `sp[743]`), `Label60` (`'(height-100)*0.9'` / `(BMI = XX.X)`), `Empfehlung: TLabel` (berat badan ideal).
     - `Label42` (`'BMI'`) + `Label52` (nilai BMI) + `Image1` (`160x20` bilah spektrum BMI berwarna hijau/kuning/merah).
     - `Button1: TButton` (`W&eight reduction diagram`, `sp[560]`): Buka `TGrafikFormG` mode `'Abnahme'` (peringatan `sp[119]` jika BMI sudah di bawah optimum).
     - `Button9: TButton` (`Weight gain diagram`, `sp[303]`): Buka `TGrafikFormG` mode `'Zunahme'`.
  3. **GroupBox Kanan — `GroupBox2` (`Optional data`, `sp[570]`, `Left=356, Top=0, Width=350, Height=361`):**
     - Header kolom: `Label4` (`min`, `sp[311]`), `Label6` (`[kJ/(kg*h)] Energy costs`, `sp[572]`), `Label16` (`Kcal/day` / `kJ/day`).
     - **9 Baris Aktivitas (`Min=0, Max=1440` menit via `UpDown4..UpDown12`):**
       - Baris 1: `LZ_Schlafen` (`TEdit` + `UpDown4`) + `LU_Schlafen` (`Sleeping`, `sp[73]`) + `Panel2`
       - Baris 2: `LZ_Essen` (`TEdit` + `UpDown6`) + `LU_Essen` (`Sitting`, `sp[74]`) + `Panel3` *(otomatis dihitung `1440 - jumlah_baris_lain` ketika aktivitas optional diisi > 0!)*
       - Baris 3..9: `LZ_Leicht`, `LZ_Gehen`, `LZ_Fahrrad`, `LZ_Schwimmen`, `LZ_Fitness`, `LZ_Laufen12`, `LZ_Laufen17` + masing-masing `UpDown` (`UpDown7, 5, 8, 9, 10, 11, 12`) + **`ComboBox1..ComboBox7`** (berisi keseluruhan **112 aktivitas** dari `sprache.dat`: 31 occupations + 81 sports di bawah ini!) + `Panel4..Panel10`.
     - **Kontrol Disembunyikan saat `FormActivate @ 0x571d92..0x571e00`:** `Edit4`/`UpDown13`/`Label5` (`Fat %`, `0..99`), `Edit5`/`UpDown14`/`Label10` (`Waist cm`, `0..200`), `Edit6`/`UpDown15`/`Label12` (`Hip cm`, `0..200`) **selalu disembunyikan (`Visible=False`)**. *(Artifak tersembunyi DFM `Label11` `'Fett%'` dan `Label13` `'Label13'` juga tertimpa di form).*
  4. **Tombol Aksi Bawah:**
     - `Button3: TButton` (`Reset`, `Left=356, Top=368, Width=80`): Konfirmasi `sp[571]` (`'The modified energy costs will be deleted?'`), reset seluruh aktivitas ke `0` dan hapus centang radio kerja.
     - `Button2: TButton` (`Print preview`, `sp[422]`): **Diset `Visible=False` di `FormActivate @ 0x571d8b`**.
     - `BitBtn2: TBitBtn` (`Left=536, Top=368`, `Kind='bkHelp'`).
     - `BitBtn1: TBitBtn` (`Left=626, Top=368`, Caption **`Close`** `sp[774]`): Simpan data ke memori rencana & tutup.

##### Daftar Lengkap 100% Verbatim 112 Aktivitas di `TEnergy` `ComboBox1..7` & `TBeschreibungen` Tab 3 (`sprache.dat`)
- **31 Occupations (`[kJ/(kg*h)] Name`):**
  1. `[ 4] Writing` | 2. `[ 4] Making a phone call` | 3. `[ 4] Using the toilet` | 4. `[ 6] Sewing, knitting` | 5. `[ 6] Eating while sitting at the table` | 6. `[ 7] Working while sitting at a desk` | 7. `[ 7] Reading while standing` | 8. `[ 8] Driving a car` | 9. `[ 8] Making of beds` | 10. `[ 8] Eating in upright position` | 11. `[ 9] Ironing` | 12. `[ 9] Washing the dishes` | 13. `[10] Cooking/preparing a meal` | 14. `[10] Easy cleaning jobs` | 15. `[10] Vacuuming the floor/carpet` | 16. `[10] Brushing the teeth, shaving` | 17. `[12] Driving a tractor/truck` | 18. `[12] Going downstairs` | 19. `[14] Caring for your baby` | 20. `[17] Having a shower` | 21. `[19] Cleaning a car` | 22. `[19] Strenuous cleaning jobs` | 23. `[19] Mowing the lawn` | 24. `[19] Painting/papering the wall` | 25. `[21] Working in the garden` | 26. `[21] Weeding the garden` | 27. `[23] Sweeping the street` | 28. `[25] Chopping wood` | 29. `[25] Shovelling snow` | 30. `[29] Moving, carrying loads` | 31. `[34] Going upstairs`
- **81 Sports (`[kJ/(kg*h)] Name`):**
  1. `[10] Billiard` | 2. `[10] Darts` | 3. `[10] Motorcycling` | 4. `[12] Training with an ergometer, 50 Watt, easy` | 5. `[12] Playing Frisbee` | 6. `[12] Canoeing, a little strenuous` | 7. `[12] Playing mini-golf` | 8. `[12] Dancing slowly` | 9. `[12] Surfing` | 10. `[12] Wind-surfing` | 11. `[14] Hiking, easy` | 12. `[17] Biking to work, < 16km/h` | 13. `[17] Bowling` | 14. `[17] Riding a horse` | 15. `[17] Playing table tennis` | 16. `[17] Playing volleyball` | 17. `[19] Playing badminton` | 18. `[19] Playing golf` | 19. `[19] Exercising, easy` | 20. `[21] Aerobics, low intensity` | 21. `[21] Skateboarding` | 22. `[21] Skiing, easy` | 23. `[21] Hiking, medium intensity` | 24. `[21] White-water canoeing` | 25. `[23] Training with an ergometer, 100 Watt, a little strenuous` | 26. `[23] Dancing quickly` | 27. `[23] Doing gymnastics` | 28. `[25] Doing ballet` | 29. `[25] Doing body-building excises` *(ejaan asli)* | 30. `[25] Skiing, strenuous` | 31. `[25] Wrestling` | 32. `[27] Hiking, high intensity` | 33. `[28] Swimming, easy` | 34. `[29] Aerobics, high intensity` | 35. `[29] General jogging` | 36. `[29] Playing badminton competitively` | 37. `[29] Training with an ergometer, 150 Watt, strenuous` | 38. `[29] Playing soccer` | 39. `[29] Inline-skating` | 40. `[29] Canoeing, a little strenuous` | 41. `[29] Ice-skating` | 42. `[29] Cross-country skiing, 4km/h` | 43. `[29] Diving` | 44. `[29] Playing tennis` | 45. `[34] Playing Bascetball` *(ejaan asli)* | 46. `[34] Playing beach-volleyball` | 47. `[34] Mountaineering` | 48. `[34] Playing ice-hockey` | 49. `[34] Riding a bike, 20 km/h, strenuous` | 50. `[34] Playing hand-ball` | 51. `[34] Climbing` | 52. `[34] Walking, 8 km/h` | 53. `[34] Driving a wheel-chair` | 54. `[34] Skiing, very strenuous, competitively` | 55. `[34] Cross-country skiing, 7 km/h` | 56. `[34] Snow-boarding` | 57. `[34]Doing circuit-training` *(tanpa spasi asli)* | 58. `[36] Mountain-biking` | 59. `[37] Swimming, medium intensity` | 60. `[38] Cross-country skiing, 10 km/h` | 61. `[42] Aikido` | 62. `[42] Biking, 24 km/h` | 63. `[42] Soccer, competitively` | 64. `[42] Judo/Karate` | 65. `[42] Walking, 9.6 km/h` | 66. `[42] Playing rugby` | 67. `[42] Taek won do` | 68. `[44] Training with an ergometer, 200 Watt, very strenuous` | 69. `[46] Swimming, high intensity` | 70. `[51] Boxing in a match` | 71. `[51] Biking, 30 km/h` | 72. `[51] Canoeing, very strenuous` | 73. `[51] Playing squash` | 74. `[51] Triathlon` | 75. `[53] Running, 12 km/h` | 76. `[59] Cross-country skiing, 13 km/h` | 77. `[63] Speed-skating, competitively` | 78. `[63] Running, 14 km/h` | 79. `[63] Running upstairs` | 80. `[68] Biking, >32 km/h` | 81. `[76] Running, 17.4 km/h`

---

#### Modal B7: `TGRAFIKFORMG` — Grafik Proyeksi Penurunan/Kenaikan Berat Badan
- **Dipicu oleh:** Tombol `W&eight reduction diagram` atau `Weight gain diagram` di `TEnergy`.
- **Judul Jendela Verbatim:** `Chart` (`sp[215]`, DFM: `Grafik`).
- **Dimensi & Gaya:** `ClientWidth = 686 px`, `ClientHeight = 473 px`, `BorderStyle = bsDialog`, `BorderIcons = [biSystemMenu]`, `Position = poScreenCenter`.

```text
+------------------------------------------------------------------------+
| Chart                                                                X |
+------------------------------------------------------------------------+
| +--------------------------------------------------------------------+ |
| |               ScrollBox1 -> Image (613 x 369)                      | |
| |        [Grafik kurva proyeksi berat badan vs waktu (minggu)]       | |
| +--------------------------------------------------------------------+ |
| Kcal of both diets         +-- Kind of work -------------------+ [&Clip] |
| [10000]^v   [10000]^v      | () very light  () heavy  [Combo v]| [&Prin] |
| Desired weight [    1]^v   | () light       () v.heavy         | [Close] |
|                            | () medium          min [     0]^v |         |
+------------------------------------------------------------------------+
```

- **Inventaris Komponen Internal 100% Eksplisit:**
  1. `ScrollBox1` (`Align=alTop`, `686x373`) memuat `Image` (`613x369`).
  2. `Label3` (`Kcal of both diets`, `sp[652]`): `diaet1: TEdit` + `UpDown1` (`Min=100, Max=10000`) & `diaet2: TEdit` + `UpDown2` (`Min=100, Max=10000`).
  3. `Label1` (`Desired weight`, `sp[84]`): `wunschgew: TEdit` + `UpDown3` (`Min=1, Max=500`).
  4. `GroupBox1` (`Kind of work`, `sp[755]`, `369x81`): `sehrleicht` (`very light`), `leicht` (`light`), `mittel` (`medium`), `schwer` (`heavy`), `sehrschwer` (`very heavy`), `ComboBox1` (112 aktivitas), `Label4`, `Label2` (`min`), `min: TEdit` + `UpDown4` (`Min=0, Max=1440`).
  5. Tombol kanan: `Button1` (`&Clipboard`), `Print` (`&Print`), `BitBtn1` (`Close`, `bkClose`). Mengklik `&Clipboard` memunculkan MessageDlg `sp[462]` (`'The diagram is saved in the clipboard and can be integrated in another application.'`).

---

#### Modal B8: `TMANALYS` — Evaluasi Beberapa Berkas Plan Sekaligus
- **Dipicu oleh:** `Calculations > Analysis of several food records...`.
- **Judul Jendela Verbatim:** `Analysis of several food records` (`sp[236]`, DFM: `Analyse mehrerer Pläne`).
- **Dimensi & Gaya:** `ClientWidth = 693 px`, `ClientHeight = 436 px`, `BorderStyle = bsDialog`, `BorderIcons = [biSystemMenu]`, `Position = poScreenCenter`.

```text
+-------------------------------------------------------------------------+
| Analysis of several food records                                      X |
+-------------------------------------------------------------------------+
| Please choose files for analysis of several food records                |
| +-------------------------------+  [Drive v]               [   OK   ]   |
| | diet.epl                      |  +-------------------+   [ Cancel ]   |
| | day2.epl                      |  | Folder browser    |   [  Help  ]   |
| | (Multi-select *.epl           |  +-------------------+                |
| |  FileListBox1)                |  (*) &Excel                           |
| |                               |  +---GroupBox1--------------------+   |
| |                               |  | [ ] Food records | (*)detailed |   |
| |                               |  | [ ] With break...| ( )compiled |   |
| |                               |  +--------------------------------+   |
| |                               |    [ ] Meal evaluation                |
| |                               |    [ ] % of Foods which couldn't..    |
| |                               |  ( ) &Text                            |
| |                               |    [ ] Food records                   |
| |                               |    *(With comment HIDDEN)*            |
| |                               |  ( ) &Only diagram                    |
| +-------------------------------+---------------------------------------+
```

- **Inventaris Komponen Internal 100% Eksplisit (`FormActivate @ 0x4feea4`):**
  1. `Label1`: `Please choose files for analysis of several food records` (`sp[593]`).
  2. `FileListBox1` (`Left=8, Top=42, Width=332, Height=383`, `Mask='*.epl'`), disinkronkan dengan `DriveComboBox1` (`Left=360, Top=42`) & `DirectoryListBox1` (`Left=360, Top=72`).
  3. Radio Format Output: `Excel: TRadioButton` (`&Excel`, `Checked=True` default), `Textausgabe: TRadioButton` (`&Text`), `Grafikausgabe: TRadioButton` (`&Only diagram`, `sp[717]`).
  4. Grup Opsi Excel (`GroupBox1`): `AusgabeLM_Excel: TCheckBox` (`Food records`, `sp[632]`), `Aufloesung_Rez: TCheckBox` (`With breakdown of recipes`, `sp[39]`), dan `RadioGroup1` berisi **`detailed` (`sp[336]`, `ItemIndex=0`)** vs **`compiled` (`sp[337]`)**.
  5. Checkbox Tambahan: `Mahlzeitenanalyse` (`Meal evaluation`, `sp[36]`), `Nicht_Berechenbar` (`% of Foods which couldn't be calculated`, `sp[315]`), `AusgabeLM` (`Food records`, `sp[632]`, aktif bersama Text), **`Kommentar1` (`Comment`, `sp[633]`, diset `Visible=False` di `FormActivate @ 0x4feeb7`)**.
  6. Tombol: `OKBtn` (`bkOK`), `CancelBtn` (`bkCancel`), `BitBtn1` (`bkHelp`). Catatan: hasil ditulis ke berkas `result.txt` (`Plan`, `days`, `Energy consumption`, `Name`, `Age`, `Height (cm)`, `Weight (kg)`, `Sex`, `Basal (kJ)`, `Additional (kJ)`, `Sum (kJ)`), `group.txt`, `lm.txt`, dan/atau RTF.

---

#### Modal B9: `TGRAFIKFORM` — Diagram Perbandingan Rekomendasi (`Ctrl+G`)
- **Dipicu oleh:** `Calculations > Diagram` (`Ctrl+G`) atau ikon toolbar `Chart`.
- **Judul Jendela Verbatim:** `Chart` (`sp[215]`, DFM: `Grafik`).
- **Dimensi & Gaya:** `ClientWidth = 627 px`, `ClientHeight = 416 px`, `BorderStyle = bsDialog`, `BorderIcons = [biSystemMenu]`, `Position = poScreenCenter`.

```text
+---------------------------------------------------------------+
| Chart                                                       X |
+---------------------------------------------------------------+
| +-----------------------------------------------------------+ |
| |               ScrollBox1 -> Image (613 x 369)             | |
| |   [Diagram batang % pencapaian terhadap rekomendasi]      | |
| +-----------------------------------------------------------+ |
|                 [  &Help  ] [&Clipboard] [&Print]  [ Close  ] |
+---------------------------------------------------------------+
```

- **Inventaris Komponen Internal 100% Eksplisit:**
  1. `ScrollBox1` (`Align=alTop`, `627x373`) + `Image` (`613x369`): Merender bitmap diagram pencapaian persentase nutrien (`%Vergleich-comb`).
  2. `BitBtn2` (`bkHelp`), `Button1` (`&Clipboard`, menyalin gambar & tampilkan MessageDlg `sp[462]`), `Print` (`&Print`, `sp[621]`), `BitBtn1` (`bkClose`).

---

#### Modal B10: `TGRAFIKFORMN` — Sorting Food Record per Nutrient Content
- **Dipicu oleh:** `Calculations > Sorting the food record for nutrient content` (`0x5648f4`).
- **Judul Jendela Verbatim:** `Chart` (`sp[215]`, DFM: `Grafik`).
- **Dimensi & Gaya:** `ClientWidth = 625 px`, `ClientHeight = 501 px`, `BorderStyle = bsDialog`, `BorderIcons = [biSystemMenu]`, `Position = poScreenCenter`.

```text
+---------------------------------------------------------------+
| Chart                                                       X |
+---------------------------------------------------------------+
| +-----------------------------------------------------------+ |
| |              ScrollBox1 -> ImageN (613 x 369)             | |
| |     [Diagram batang horizontal urut descending nilai]     | |
| +-----------------------------------------------------------+ |
| [ComboBox1: energy  v]  Instead of the current food record    |
| +-- Calculated for --+  select here other food records        |
| | (*) Foods          |  [Drive v]  +-------------+ [&Clipbd ] |
| | ( ) Food groups    |  +--------+ | diet.epl    | [&Print  ] |
| +--------------------+  | DirBox | | plan2.epl   | [ Close  ] |
+-------------------------+--------+ +-------------+------------+
```

- **Inventaris Komponen Internal 100% Eksplisit (`FormCreate @ 0x571098`):**
  1. `ScrollBox1` (`Align=alTop`, `625x373`) + `ImageN` (`613x369`): Grafik batang kontribusi nutrien terpilih yang **diurutkan menurun (descending)** dengan label makanan/grup dan nilai + satuan.
  2. `ComboBox1` (`Left=8, Top=386, Width=185`): Berisi seluruh daftar nutrien aktif dari view saat ini (`ItemIndex=0`, `OnChange` merender ulang grafik).
  3. `GroupBox1` (`Calculated for`, `sp[469]`, `Left=8, Top=416, Width=145, Height=57`):
     - `RadioButton1` (`Foods`, `sp[470]`, `Checked=True`)
     - `RadioButton2` (`Food groups`, `sp[471]`)
  4. Pemilih file multi-plan: `Label1` (`Instead of the current food record select here other food records`, `sp[482]`), `DriveComboBox1`, `DirectoryListBox1`, `FileListBox1` (`Mask='*.epl'`, memicu mode `'multiple'` di `0x5712f0`).
  5. Tombol kanan bawah: `Button1` (`&Clipboard`), `Print` (`&Print`), `BitBtn1` (`bkClose`).

---

#### Modal B11: `TEINKAUF` — Generator Daftar Belanja (`Shopping list...`)
- **Dipicu oleh:** `Calculations > Shopping list...` (didahului prompt save `sp[100]` jika `Sicherb.Enabled`).
- **Judul Jendela Verbatim:** `Shopping list` (`sp[226]`, DFM: `Einkaufsliste`).
- **Dimensi & Gaya:** `ClientWidth = 442 px`, `ClientHeight = 343 px`, `BorderStyle = bsDialog`, `BorderIcons = [biSystemMenu]`, `Position = poScreenCenter`.

```text
+----------------------------------------------------+
| Shopping list                                    X |
+----------------------------------------------------+
| Please select the files for a shopping list        |
| +--------------------+  [Drive v]                  |
| | diet.epl           |  +------------------------+ |
| | weekend.epl        |  | DirectoryListBox1      | |
| | (FileListBox *.epl)|  |                        | |
| +--------------------+  +------------------------+ |
|     [ ] Excel                                      |
|  [Edit1] Factor       [ Help ] [ Cancel ] [  OK  ] |
+----------------------------------------------------+
```

- **Inventaris Komponen Internal 100% Eksplisit (`FormActivate @ 0x4f9bb0`):**
  1. `Label1`: `Please select the files for a shopping list` (`sp[616]`).
  2. `FileListBox1` (`Left=20, Top=40, Width=189, Height=241`, `Mask='*.epl'`).
  3. `Label4` (`Dri&ve`), `DriveComboBox1` (`Left=238, Top=40, Width=189`), `DirectoryListBox1` (`Left=238, Top=68, Width=189, Height=213`).
  4. `CheckBox1` (`Caption='Excel'`, `Left=68, Top=287`, uncheck default): Ekspor ke Excel alih-alih RTF jika dicentang.
  5. `Edit1: TEdit` (`Left=40, Top=312, Width=41`) + `Label2` (`Factor`, `sp[664]`): Faktor pengali jumlah bahan (mis. jumlah anggota keluarga/hari).
  6. `BitBtn3` (`bkHelp`), `BitBtn2` (`bkCancel`), `BitBtn1` (`bkOK`).

---

#### Modal B12: `TINTERVIEW` — Riwayat Diet (`Diet History`)
- **Dipicu oleh:** `Calculations > Diet history...`.
- **Judul Jendela Verbatim:** `Diet History` (`sp[233]`, DFM: `Ernährungsinterview`).
- **Dimensi & Gaya:** `ClientWidth = 838 px`, `ClientHeight = 583 px`, `BorderStyle = bsDialog`, `BorderIcons = [biSystemMenu]`, `Position = poScreenCenter`.

```text
+------------------------------------------------------------------------------+
| Diet History                                                               X |
+------------------------------------------------------------------------------+
| +-------------------------------------------------+  +-Panel1--------------+ |
| | Outline1: TOutline (Tree hierarki intervie.dat) |  |     Frequency       | |
| | [-] Breakfast                                   |  |      per week       | |
| |  +-- Bread / rolls (g)   [freq]                 |  | [ 0 ][0.25][ 1 ]    | |
| |  +-- Cheese              [freq]                 |  | [ 2 ][ 3  ][ 4 ]    | |
| |                                                 |  | [ 5 ][ 6  ][ 7 ]    | |
| |  *(ListBox1 + BitBtn2 OK overlay muncul saat    |  | [     &Add        ] | |
| |    klik &Contents atau R&ecipe)*                |  | [   &Replace      ] | |
| |                                                 |  | [   &Contents     ] | |
| |                                                 |  | [    R&ecipe      ] | |
| |                                                 |  | [     &Open       ] | |
| |                                                 |  | [     &Save       ] | |
| |                                                 |  | [   &Transfer     ] | |
| |                                                 |  | [     &Help       ] | |
| |                                                 |  | [    &Cancel      ] | |
+---------------------------------------------------+--+---------------------+ |
```

- **Inventaris Komponen Internal 100% Eksplisit (`FormCreate @ 0x515608`):**
  1. `Outline1: TOutline` (`Left=4, Top=2, Width=337, Height=377`, `Style='otOwnerDraw'`, memanjang penuh ke area kiri): Memuat pohon wawancara dari `intervie.dat`, klik/ketik memanipulasi item.
  2. Overlay tersembunyi awal: `ListBox1: TListBox` (`Left=172, Top=24, Width=295, Height=357`, `Visible=False`) + `BitBtn2: TBitBtn` (`Left=378, Top=350, Width=75, Height=25`, `Kind='bkOK'`, `Visible=False`). Dimunculkan saat tombol `&Contents` (`sp[138]='Nutrient content per 100 g of'`) atau `R&ecipe` (`rezepte.dat`) diklik.
  3. `Panel1` (`Left=633, Top=-2, Width=130, Height=545`):
     - `Label1`: `Frequency` (`sp[582]`), `Label2`: `per week` (`sp[583]`).
     - 9 Tombol Angka Frekuensi (`27x25 px`): `Button1` (`'0'`), `Button2` (`'¼'`/`'0.25'`), `Button3` (`'1'`), `Button4` (`'2'`), `Button5` (`'3'`), `Button6` (`'4'`), `Button7` (`'5'`), `Button8` (`'6'`), `Button9` (`'7'`), seluruhnya terhubung ke `Haufigkeit`.
     - 7 Tombol Aksi (`80x25 px`): `Hinzufuegen` (`&Add`, `sp[584]` -> InputBox `sp[139]`/`sp[140]` + `Suche`), `Ersetzen` (`&Replace`, `sp[585]`), `Inhaltsstoffe` (`&Contents`, `sp[586]`), `Rezept` (`R&ecipe`, `sp[587]`), `Oeffnen` (`&Open`, `sp[588]`, filter `*.int`), `Speichern` (`&Save`, `sp[589]`, filter `*.int`), `Uberfuhren` (`&Transfer`, `sp[590]` -> konfirmasi save `sp[137]`, hasilkan `intervie.epl` ke grid utama).
     - `BitBtn3` (`bkHelp`), `BitBtn1` (`bkCancel` -> konfirmasi `sp[137]`).
  4. `PopupMenu1` (`16` item persis sama dengan tombol Panel1): `0`, `0.25`, `1`, `2`, `3`, `4`, `5`, `6`, `7`, `&Add`, `&Replace`, `&Contents`, `R&ecipe`, `&Open`, `&Save`, `&Transfer`.

---

### GRUP B (lanjutan): B13..B25 — Inventaris DFM Lengkap per Modal

Catatan: judul runtime Inggris berasal dari `sprache.dat` (`sp[k]`); caption pada tabel adalah teks DFM Jerman/campuran sebagaimana tersimpan di resource, sebelum ditimpa `FormCreate`/`FormActivate` (daftar item, label, dan visibilitas runtime dijabarkan pada Lampiran Perilaku Runtime di akhir dokumen).

#### B13: `TSEARCH` (DFM form #41 dari 44)

- **Judul DFM verbatim:** `'Suche von Lebensmittel'` | **Judul runtime Inggris:** `Food search` | Class `TSearch` | Ukuran klien: `634x496` | BorderStyle `'bsDialog'`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text

    +1----+
    |     |                                          +8------------------+
    +-----+                                          +-------------------+
                                   +4-------------------------------------------------------------+
                                   |                                                              |
 +6-----------------------------+  |                                                              |
 |                              |  |                                                              |
 |                              |  |                                                              |
 |                              |  |                                                              |
 |                              |  |                         +2---------+                         |
 |                              |  |                         |          |                         |
 |                              |  |                         +----------+                         |
 |                              |  |                                                              |
 |                              |  |                                                              |
 |                              |  |                                                              |
 |                              |  |                                                              |
 |                              |  |                                                              |
 |                              |  |                                                              |
 |                              |  |                                                              |
 |                              |  |                                                              |
 |                              |  |                                                              |
 |                              |  |                                                              |
 |                              |  |                                                              |
 |                              |  |                                                              |
 |                              |  |                                                              |
 |                              |  |                                                              |
 |                              |  |                                                              |
 |                              |  |                                                              |
 +------------------------------+  |                                                              |
 +9----------------------------+   +--------------------------------------------------------------+
 +-----------------------------+          +11----------+  +7-----------++5-----------++3----------+
 +10-----------------------------------+  |            |  |            ||            ||           |
 +-------------------------------------+  +------------+  +------------++------------++-----------+
```

Legenda: 1=Gauge1; 2=ComboBox1; 3=BitBtn1; 4=StringGrid1; 5=BitBtn2; 6=ListBox1; 7=BitBtn3; 8=TrackBar1; 9=CheckBox1; 10=CheckBox2; 11=Button1

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `Search` | `TSearch` | 'Suche von Lebensmittel' | 297 | 204 |  |  | ClientWidth=634, ClientHeight=496, Position='poScreenCenter', BorderStyle='bsDialog', BorderIcons=['biSystemMenu'], Visible=True, OnActivate='FormActivate' |
| 1 | `Gauge1` | `TGauge` |  | 28 | 27 | 37 | 29 | BorderStyle='bsNone', Visible=False, Kind='gkPie' |
| 1 | `Label2` | `TLabel` | 'Lebensmittelgruppen' | 8 | 63 | 137 | 16 | Tag=176 |
| 1 | `Label7` | `TLabel` | 'und anschließend die Menge' | 151 | 30 | 187 | 16 | Tag=175 |
| 1 | `Label1` | `TLabel` | 'Bitte wählen Sie in der Spalte Bed. für den gewünschten Nährstoff die Bedingung (<, >, =, Dichte)' | 4 | 6 | 625 | 16 |  |
| 1 | `ComboBox1` | `TComboBox` |  | 392 | 160 | 65 | 21 | OnChange='ComboBox1Change', Items.Strings=['>', '<', '=', 'Dichte'] |
| 1 | `BitBtn1` | `TBitBtn` | '&OK' | 546 | 461 | 80 | 25 | Kind='bkOK', OnClick='BitBtn1Click' |
| 1 | `StringGrid1` | `TStringGrid` |  | 228 | 65 | 397 | 384 | RowCount=250, FixedCols=3, DefaultRowHeight=20, OnKeyPress='StringGrid1KeyPress' |
| 1 | `BitBtn2` | `TBitBtn` |  | 460 | 461 | 80 | 25 | Kind='bkCancel', OnClick='BitBtn2Click' |
| 1 | `ListBox1` | `TListBox` |  | 8 | 89 | 201 | 336 | OnClick='StatBerechnen', Items.Strings=['(B) Brot', '(C) Getreideerzeugnisse', '(D) Dauer u. Feinbackwaren', '(E) Eier und Teigwaren', '(F) Früchte, Obst', '(G) Gemüse', '(H) Hülsenfrüchte', '(J) vegetar. Lebensmittel', '(K) Kartoffel, Pilze', '(L) diätet. Lebensmittel', '(M) Milch u. Milchprodukte', '(N) nichtalkoholische Getränke', '(P) alkoholische Getränke', '(Q) Öle, Fette, Butter', '(R) Zusatzstoffe', '(S) Süßwaren', '(T) Fisch und Fischerzeugnisse', '(U) Fleisch', '(V) Wild, Geflügel, Innereien', '(W) Fleischwaren', '(X) Gerichte vorw. pflanzlich', '(Y) Gerichte vorw. tierisch', '(Z) Zusatzlebensmittel', '(_) Rezepte'] |
| 1 | `BitBtn3` | `TBitBtn` |  | 372 | 461 | 80 | 25 | Kind='bkHelp' |
| 1 | `TrackBar1` | `TTrackBar` |  | 337 | 30 | 129 | 19 | Position=0, Max=10000, Frequency=1, OnChange='TrackBar1Change' |
| 1 | `CheckBox1` | `TCheckBox` | 'Statt 100 g Bezug auf Normalportion' | 8 | 448 | 193 | 17 |  |
| 1 | `CheckBox2` | `TCheckBox` | 'Ausgabe gruppiert nach Lebensmittelgruppen' | 8 | 472 | 241 | 17 |  |
| 1 | `Button1` | `TButton` | 'Reset' | 272 | 461 | 80 | 25 | OnClick='Button1Click' |

#### B14: `TLEBENSMITTEL` (DFM form #26 dari 44)

- **Judul DFM verbatim:** `'Lebensmittel'` | **Judul runtime Inggris:** `Food` | Class `TLebensmittel` | Ukuran klien: `805x549` | BorderStyle `bsSizeable (default)`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text
+14-------------------------------------------------+ +11-------+ +12-------++5--------++6--------+
|                                                   | |         | |         ||         ||         |
|                                                   | +---------+ +---------++8--------++---------+
|                                                   | |         | |         ||         ||         |
|                                                   | +13-------+ +15-------++9--------++---------+
|                                                   | |         | |         ||         ||         |
+---------------------------------------------------+-+---------+-+---------++---------++---------+
|                                                                          |                      |
|                                                                          |                      |
|                                                                          |                      |
|                                                                          |                      |
|                                                                          |                      |
|                                                                          |                      |
|                                                                          |                      |
|                                                                          |                      |
|                                                                          |                      |
|                                                                          |                      |
|                                                                          |                      |
|                                                                          |                      |
|                                                                          |                      |
|                                                                          |                      |
|                                                                          |                      |
|                                                                          |                      |
|                                                                          |                      |
|                                                                          |                      |
|                                                                          |                      |
|                                                                          |                      |
+--------------------------------------------------------------------------+                      |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
+-------------------------------------------------------------------------------------------------+


```

Legenda: 1=StringGrid1; 2=StringGrid2; 3=BitBtn1; 4=BitBtn2; 5=Button2; 6=BitBtn3; 7=Button1; 8=Button3; 9=Button4; 10=Button5; 11=Button6; 12=Button7; 13=Button8; 14=Memo1; 15=BitBtn4

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `Lebensmittel` | `TLebensmittel` | 'Lebensmittel' | 302 | 178 | 805 | 549 | Position='poScreenCenter', BorderIcons=['biSystemMenu'], Visible=True, OnCreate='FormCreate' |
| 1 | `Label1` | `TLabel` | 'Zusatzinformationen' | 8 | 0 | 95 | 13 |  |
| 1 | `StringGrid1` | `TStringGrid` |  | 4 | 105 | 792 | 405 | ColCount=250, RowCount=15000, FixedCols=0, FixedRows=2, OnClick='StringGrid1Click', OnKeyPress='StringGrid1KeyPress', OnKeyDown='StringGrid1KeyDown', Options=['goFixedVertLine', 'goFixedHorzLine', 'goVertLine', 'goHorzLine', 'goRangeSelect', 'goColSizing', 'goEditing'] |
| 1 | `StringGrid2` | `TStringGrid` |  | 4 | 105 | 601 | 345 | Visible=False, ColCount=3, RowCount=250, FixedCols=2, FixedRows=0, OnClick='StringGrid2Click', Options=['goFixedVertLine', 'goFixedHorzLine', 'goVertLine', 'goHorzLine', 'goRangeSelect', 'goEditing'] |
| 1 | `BitBtn1` | `TBitBtn` |  | 712 | 72 | 80 | 25 | Kind='bkOK', OnClick='BitBtn1Click' |
| 1 | `BitBtn2` | `TBitBtn` |  | 712 | 42 | 80 | 25 | Kind='bkCancel', OnClick='BitBtn2Click' |
| 1 | `Button2` | `TButton` | 'Löschen' | 622 | 12 | 80 | 25 | Tag=128, OnClick='Button2Click' |
| 1 | `BitBtn3` | `TBitBtn` |  | 712 | 12 | 80 | 25 | Kind='bkHelp' |
| 1 | `Button1` | `TButton` | '&Kopieren' | 532 | 42 | 80 | 25 | Tag=10, OnClick='Button1Click' |
| 1 | `Button3` | `TButton` | '&Einfügen' | 622 | 42 | 80 | 25 | Tag=11, OnClick='Button3Click' |
| 1 | `Button4` | `TButton` | 'Fix' | 622 | 72 | 80 | 25 | OnClick='Button4Click' |
| 1 | `Button5` | `TButton` | '&Suchen' | 442 | 42 | 80 | 25 | Tag=119, OnClick='Button5Click' |
| 1 | `Button6` | `TButton` | 'Sichtwechsel' | 442 | 12 | 80 | 25 | Tag=277, OnClick='Button6Click' |
| 1 | `Button7` | `TButton` | 'Hinzufügen' | 532 | 12 | 80 | 25 | OnClick='Button7Click' |
| 1 | `Button8` | `TButton` | 'Suche wdh.' | 442 | 72 | 80 | 25 | Visible=False, OnClick='Button8Click' |
| 1 | `Memo1` | `TMemo` |  | 4 | 15 | 421 | 82 | OnChange='Memo1Change', Lines.Strings=['Zusatzinformationen'] |
| 1 | `BitBtn4` | `TBitBtn` | 'Bild' | 532 | 72 | 80 | 25 | OnClick='BitBtn4Click' |

#### B15: `TFOODSELFORM` (DFM form #17 dari 44)

- **Judul DFM verbatim:** `'Food database selection'` | **Judul runtime Inggris:** `Food database selection` | Class `TFoodselform` | Ukuran klien: `373x228` | BorderStyle `'bsDialog'`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text











        +2---------------------------------------------------------------+
        |                                                                |
        |                                                                |
        |                                                                |
        |                                                                |
        |                                                                |
        |                                                                |
        |                                                                |
        |                                                                |
        |                                                                |
        |                                                                |
        |                                                                |
        |                                                                |
        |                                                                |
        |                                                                |
        |                                                                |
        |                                                                |
        |                                                                |   +1-------------------+
        |                                                                |   |                    |
        |                                                                |   |                    |
        |                                                                |   |                    |
        +----------------------------------------------------------------+   +--------------------+

```

Legenda: 1=BitBtn1; 2=FileListBox1

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `Foodselform` | `TFoodselform` | 'Food database selection' | 412 | 265 |  |  | ClientWidth=373, ClientHeight=228, Position='poScreenCenter', BorderStyle='bsDialog', BorderIcons=['biSystemMenu'], Visible=True, OnActivate='FormActivate' |
| 1 | `Label1` | `TLabel` | 'from where you want to import foods' | 40 | 40 | 247 | 16 | Tag=251 |
| 1 | `Label2` | `TLabel` | 'Please select a database' | 80 | 16 | 179 | 16 | Tag=250 |
| 1 | `BitBtn1` | `TBitBtn` |  | 288 | 192 | 80 | 25 | Kind='bkOK', OnClick='BitBtn1Click' |
| 1 | `FileListBox1` | `TFileListBox` |  | 32 | 80 | 241 | 137 | Mask='*.fta' |

#### B16: `TGESAMTBLS` (DFM form #18 dari 44)

- **Judul DFM verbatim:** `(tanpa Caption)` | **Judul runtime Inggris:** `Include more foods` | Class `TGesamtBls` | Ukuran klien: `768x570` | BorderStyle `bsSizeable (default)`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text
 +3--------+ +4--------++5---------++6--------+ +7--------++8------------------+
 +---------+ +---------++----------++---------+ +---------++-------------------+
+2-------------------------------------------------------------------+--------------------+
|                                                                    |                    |
|                                                                    |                    |
|                                                                    |                    |
|                                                                    |                    |
|                                                                    |                    |
|                                                                    |                    |
|                                                                    |                    |
|                                                                    |                    |
|                                                                    |                    |
|                                                                    |                    |
|                                                                    |                    |
|                                                                    |                    |
|                                                                    |                    |
|                                                                    |                    |
|                                                                    |                    |
|                                                                    |                    |
|                                                                    |                    |
|                                                                    |                    |
|                                                                    |                    |
|                                                                    |                    |
|                                                                    |                    |
|                                                                    |                    |
+--------------------------------------------------------------------+--------------------+








```

Legenda: 1=StringGrid1; 2=StringGrid2; 3=Button3; 4=Button1; 5=Button4; 6=BitBtn2; 7=BitBtn1; 8=BitBtn3

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `GesamtBls` | `TGesamtBls` |  | 251 | 172 | 768 | 570 | Position='poScreenCenter', BorderIcons=['biSystemMenu'], Visible=True, OnActivate='FormActivate' |
| 1 | `StringGrid1` | `TStringGrid` |  | 4 | 40 | 694 | 393 | ColCount=250, RowCount=15000, FixedCols=2, Options=['goFixedVertLine', 'goFixedHorzLine', 'goVertLine', 'goHorzLine', 'goRangeSelect', 'goColSizing'] |
| 1 | `StringGrid2` | `TStringGrid` |  | 4 | 40 | 529 | 393 | Visible=False, ColCount=250, RowCount=15000, FixedCols=2, Options=['goFixedVertLine', 'goFixedHorzLine', 'goVertLine', 'goHorzLine', 'goRangeSelect', 'goColSizing'] |
| 1 | `Button3` | `TButton` | '&Suchen' | 10 | 8 | 80 | 25 | Tag=119, OnClick='Button3Click' |
| 1 | `Button1` | `TButton` | '&Markieren' | 101 | 8 | 80 | 25 | Tag=120, OnClick='Button1Click' |
| 1 | `Button4` | `TButton` | '&All' | 190 | 8 | 80 | 25 | Tag=249, OnClick='Button4Click' |
| 1 | `BitBtn2` | `TBitBtn` |  | 280 | 8 | 80 | 25 | Kind='bkHelp' |
| 1 | `BitBtn1` | `TBitBtn` |  | 370 | 8 | 80 | 25 | Kind='bkCancel', OnClick='BitBtn1Click' |
| 1 | `BitBtn3` | `TBitBtn` | 'S&chließen' | 460 | 8 | 153 | 25 | OnClick='Button2Click' |

#### B17: `TPORTIONSGROESSEN` (DFM form #37 dari 44)

- **Judul DFM verbatim:** `'Portionsgrößen'` | **Judul runtime Inggris:** `Portion sizes` | Class `TPortionsgroessen` | Ukuran klien: `503x380` | BorderStyle `'bsDialog'`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text
+1-------------------------------------------------------------------------------+
|                        +5---------------------------------+                    | +6--------------+
|                        |                                  |                    | |               |
|                        |                                  |                    | +---------------+
|                        |                                  |                    | +2--------------+
|                        |                                  |                    | |               |
|                        |                                  |                    | +---------------+
|                        |                                  |                    | +7--------------+
|                        |                                  |                    | |               |
|                        |                                  |                    | +---------------+
|                        |                                  |                    | +8--------------+
|                        |                                  |                    | |               |
|                        |                                  |                    | +---------------+
|                        |                                  |                    | +4--------------+
|                        |                                  |                    | |               |
|                        |                                  |                    | |               |
|                        |                                  |                    | +---------------+
|                        |                                  |                    | +3--------------+
|                        |                                  |                    | |               |
|                        |                                  |                    | +---------------+
|                        |                                  |                    |
|                        |                                  |                    |
|                        |                                  |                    |
|                        |                                  |                    |
|                        |                                  |                    |
|                        +----------------------------------+                    |
|                                                                                |
|                                                                                |
|                                                                                |
|                                                                                |
|                                                                                |
|                                                                                |
|                                                                                |
+--------------------------------------------------------------------------------+
```

Legenda: 1=StringGrid1; 2=BitBtn2; 3=BitBtn3; 4=BitBtn4; 5=ListBox1; 6=BitBtn1; 7=BitBtn5; 8=Button5

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `Portionsgroessen` | `TPortionsgroessen` | 'Portionsgrößen' | 280 | 118 |  |  | ClientWidth=503, ClientHeight=380, Position='poScreenCenter', BorderStyle='bsDialog', BorderIcons=['biSystemMenu'], Visible=True, OnCreate='FormCreate', OnActivate='FormActivate', OnKeyPress='FormKeyPress' |
| 1 | `StringGrid1` | `TStringGrid` |  | 0 | 0 | 409 | 380 | Align='alLeft', ColCount=3, FixedCols=0, OnKeyPress='StringGrid1KeyPress' |
| 1 | `BitBtn2` | `TBitBtn` |  | 418 | 48 | 80 | 25 | Kind='bkCancel', OnClick='BitBtn2Click' |
| 1 | `BitBtn3` | `TBitBtn` | 'Entfernen' | 418 | 192 | 80 | 25 | Tag=162, OnClick='BitBtn3Click' |
| 1 | `BitBtn4` | `TBitBtn` | 'Einfügen' | 418 | 156 | 80 | 25 | Tag=161, OnClick='BitBtn4Click' |
| 1 | `ListBox1` | `TListBox` |  | 126 | 12 | 179 | 275 | Visible=False, OnDblClick='ListBox1DblClick' |
| 1 | `BitBtn1` | `TBitBtn` | 'OK' | 418 | 12 | 80 | 25 | ModalResult=1, OnClick='BitBtn1Click' |
| 1 | `BitBtn5` | `TBitBtn` |  | 418 | 84 | 80 | 25 | Kind='bkHelp' |
| 1 | `Button5` | `TButton` | '&Suchen' | 418 | 120 | 80 | 25 | Tag=119, OnClick='Button5Click' |

#### B18: `TREZEPTE` (DFM form #39 dari 44)

- **Judul DFM verbatim:** `'Rezepte lesen und ändern'` | **Judul runtime Inggris:** `Reading and changing of recipes` | Class `TRezepte` | Ukuran klien: `771x542` | BorderStyle `'bsDialog'`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text

+6----------------------------------+ +10----------------------------------------+   +14---------+
|                                   | |                                          |   |           |
|                                   | |                                          |   |+15------+ |
|                                   | |                                          |   |+--------+ |
|                                   | |                                          |   |+16------+ |
|                                   | |                                          |   |+--------+ |
|                                   | |                                          |   |+17------+ |
|                                   | |                                          |   |+--------+ |
|                                   | |                                          |   +-----------+
|                                   | |                                          |   |          |
|                                   | |                                          |   +13--------+
|                                   | |                                          |   |          |
|                                   | |                                          |   +----------+
|                                   | |                                          |   |          |
|                                   | +------------------------------------------+   +----------+
|                                   |
+-----------------------------------+               +12--+
                                                    |    | +18-------------------------------------+
+9----------------------------------+ +11-----------+----++|+19------------------------------------+
|                                   | |                   |||+20--------+ +21--------+ +22--------+|
|                                   | |                   |||+----------+ +----------+ +----------+|
|                                   | |                   |||+23--------+ +24--------+ +25--------+|
|                                   | |                   ||++----------+-+----------+-+----------++
|                                   | |                   ||+26------------------------------------+
|                                   | |                   |||+27--------+ +28--------+ +29--------+|
|                                   | |                   |||+30--------+ +31--------+ +----------+|
+-----------------------------------+ |                   ||||          | |          |             |
| +2--------+   +3----------------+ | |                   ||+32------------------------------------+
| |         |   |                 | | |                   |||+33--------+ +34--------+ +35--------+|
| +4--------+   +5----------------+ | |                   ||||          | |          | |          ||
| |         |   |                 | | |                   ||++36--------+-+----------+-+----------++
| +---------+   +-----------------+ | |                   || |          |                          |
+-----------------------------------+ +-------------------++-+----------+--------------------------+
```

Legenda: 1=GroupBox1; 2=Button3; 3=Button4; 4=Button2; 5=Button1; 6=ListBox1; 7=BitBtn1; 8=BitBtn3; 9=Memo1; 10=rz; 11=Ausbeute; 12=Edit1; 13=BitBtn2; 14=GroupBox2; 15=Button5; 16=Button6; 17=Button7; 18=GroupBox3; 19=GroupBox4; 20=NE01; 21=NE02; 22=NE03; 23=NE04; 24=NE05; 25=NE06; 26=GroupBox5; 27=NE07; 28=NE08; 29=NE09; 30=NE10; 31=NE11; 32=GroupBox6; 33=NE12; 34=NE13; 35=NE14; 36=NE15

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `Rezepte` | `TRezepte` | 'Rezepte lesen und ändern' | 351 | 186 |  |  | ClientWidth=771, ClientHeight=542, Position='poScreenCenter', BorderStyle='bsDialog', BorderIcons=['biSystemMenu'], Visible=True, OnCreate='FormCreate', OnActivate='FormActivate' |
| 1 | `Label1` | `TLabel` | 'Bitte wählen Sie ein Rezept und verändern es in den rechten Tabellen' | 192 | 3 | 453 | 16 | Tag=167 |
| 1 | `Label3` | `TLabel` | 'Anmerkungen' | 2 | 288 | 78 | 13 | Tag=168 |
| 1 | `Label4` | `TLabel` | 'Mengenausbeute' | 293 | 289 | 83 | 13 |  |
| 1 | `Label2` | `TLabel` | 'Mengenausbeute und Nährstofferhaltung bei der Rezeptzubereitung' | 344 | 264 | 385 | 13 |  |
| 1 | `GroupBox1` | `TGroupBox` | 'Rezept' | 2 | 442 | 281 | 89 |  |
| 2 | `Button3` | `TButton` | 'Suche' | 18 | 20 | 80 | 25 | OnClick='Button3Click' |
| 2 | `Button4` | `TButton` | 'Neu berechnen' | 124 | 20 | 140 | 25 | OnClick='Button4Click' |
| 2 | `Button2` | `TButton` | 'Drucken' | 18 | 52 | 80 | 25 | Tag=121, OnClick='Button2Click' |
| 2 | `Button1` | `TButton` | 'In Plan übernehmen' | 124 | 52 | 140 | 25 | Tag=170, OnClick='Button1Click' |
| 1 | `ListBox1` | `TListBox` |  | 2 | 27 | 281 | 254 | OnClick='ListBox1Click' |
| 1 | `BitBtn1` | `TBitBtn` | 'Speichern' | 662 | 220 | 85 | 25 | Kind='bkOK', OnClick='BitBtn1Click' |
| 1 | `BitBtn3` | `TBitBtn` |  | 662 | 156 | 85 | 25 | Kind='bkHelp' |
| 1 | `Memo1` | `TMemo` |  | 2 | 307 | 279 | 125 | OnClick='Memo1Click', Lines.Strings=[100 empty items] |
| 1 | `rz` | `TStringGrid` |  | 294 | 27 | 333 | 222 | ColCount=6, RowCount=100, Options=['goFixedVertLine', 'goFixedHorzLine', 'goVertLine', 'goHorzLine', 'goRangeSelect', 'goColSizing', 'goEditing'] |
| 1 | `Ausbeute` | `TStringGrid` |  | 294 | 312 | 155 | 225 | ColCount=2, RowCount=250, DefaultColWidth=75, OnKeyPress='AusbeuteKeyPress', Options=['goFixedVertLine', 'goFixedHorzLine', 'goVertLine', 'goHorzLine', 'goRangeSelect', 'goEditing'] |
| 1 | `Edit1` | `TEdit` |  | 402 | 285 | 44 | 21 | OnKeyPress='AusbeuteKeyPress' |
| 1 | `BitBtn2` | `TBitBtn` |  | 662 | 188 | 85 | 25 | Kind='bkCancel', OnClick='BitBtn2Click' |
| 1 | `GroupBox2` | `TGroupBox` | ' Lebensmittel ' | 659 | 27 | 89 | 121 |  |
| 2 | `Button5` | `TButton` | 'Hinzufügen' | 11 | 22 | 70 | 25 | OnClick='Button5Click' |
| 2 | `Button6` | `TButton` | 'Löschen' | 11 | 54 | 70 | 25 | OnClick='Button6Click' |
| 2 | `Button7` | `TButton` | 'Portion' | 11 | 86 | 70 | 25 | OnClick='Button7Click' |
| 1 | `GroupBox3` | `TGroupBox` | ' Erhaltungsschemas ' | 456 | 288 | 313 | 249 |  |
| 2 | `GroupBox4` | `TGroupBox` | ' Mit Garflüssigkeit ' | 8 | 22 | 300 | 70 |  |
| 3 | `NE01` | `TButton` | 'Kochen' | 8 | 19 | 85 | 20 | OnClick='NE01Click' |
| 3 | `NE02` | `TButton` | 'Dämpfen' | 108 | 19 | 85 | 20 | OnClick='NE01Click' |
| 3 | `NE03` | `TButton` | 'Dünsten' | 208 | 19 | 85 | 20 | OnClick='NE01Click' |
| 3 | `NE04` | `TButton` | 'Braten Pfanne' | 8 | 43 | 85 | 20 | OnClick='NE01Click' |
| 3 | `NE05` | `TButton` | 'Braten Ofen' | 108 | 43 | 85 | 20 | OnClick='NE01Click' |
| 3 | `NE06` | `TButton` | 'Friteuse' | 208 | 43 | 85 | 20 | OnClick='NE01Click' |
| 2 | `GroupBox5` | `TGroupBox` | ' Ohne Garflüssigkeit ' | 8 | 98 | 300 | 70 |  |
| 3 | `NE07` | `TButton` | 'Kochen' | 8 | 20 | 85 | 20 | OnClick='NE01Click' |
| 3 | `NE08` | `TButton` | 'Dämpfen' | 108 | 20 | 85 | 20 | OnClick='NE01Click' |
| 3 | `NE09` | `TButton` | 'Dünsten' | 208 | 20 | 85 | 20 | OnClick='NE01Click' |
| 3 | `NE10` | `TButton` | 'Braten Pfanne' | 8 | 44 | 85 | 20 | OnClick='NE01Click' |
| 3 | `NE11` | `TButton` | 'Braten Ofen' | 108 | 44 | 85 | 20 | OnClick='NE01Click' |
| 2 | `GroupBox6` | `TGroupBox` | ' Paniert gegart in ' | 8 | 171 | 300 | 45 |  |
| 3 | `NE12` | `TButton` | 'Pfanne' | 8 | 18 | 85 | 20 | OnClick='NE01Click' |
| 3 | `NE13` | `TButton` | 'Ofen' | 108 | 18 | 85 | 20 | OnClick='NE01Click' |
| 3 | `NE14` | `TButton` | 'Friteuse' | 208 | 18 | 85 | 20 | OnClick='NE01Click' |
| 2 | `NE15` | `TButton` | 'Backen im Ofen' | 16 | 222 | 85 | 20 | OnClick='NE01Click' |

#### B19: `TOPTIONEN` (DFM form #35 dari 44)

- **Judul DFM verbatim:** `'Optionen'` | **Judul runtime Inggris:** `Options` | Class `TOptionen` | Ukuran klien: `510x384` | BorderStyle `'bsDialog'`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text
 +8------------------------------------------------------------------------------------------------+
 | +9--------------------------------------------------------------------------------------------+ |
 | |                                                                                             | |
 | | +13----------------+         +10-----------------------------------------------------------+| |
 | | +------------------+         |                                                             || |
 | |                              +-------------------------------------------------------------+| |
 | |                                                                                             | |
 | | +14-----------------------+  +11-----------------------------------------------------------+| |
 | | |                         |  |                                                             || |
 | | |                         |  +-------------------------------------------------------------+| |
 | | |                         |  +12---------------------------+                                | |
 | | +-------------------------+  +-----------------------------+                                | |
 | +15-------------------------------------------------------------------------------------------+ |
 | | +16-------------------+      +17-----------------------------------------------------------+| |
 | | |                     |      |                                                             || |
 | | +---------------------+      +-------------------------------------------------------------+| |
 | +---------------------------------------------------------------------------------------------+ |
 +-------------------------------------------------------------+23---------------------------------+
 |                                                           | |                                   |
 | +3----------------------++4-+ +5-------------------------+| |  +24--------------------------+   |
 | |                       ||  | |                          || |  |                            |   |
 | +-----------------------++--+ +--------------------------+| |  +----------------------------+   |
 |                          +6-+ +7-------------------------+| |  +25--------------------------+   |
 | +2-------------+         |  | |                          || |  +----------------------------+   |
 | +--------------+         +--+ +--------------------------+| +-----------------------------------+
 +-----------------------------------------------------------+ +19---------------------------------+
 +28---------------------------------------------------------+ |                                   |
 +-----------------------------------------------------------+ | +20-------+   +21----------+      |
                                                               | +---------+   +------------+      |
                                                               +-----------------------------------+
 +27------------+                +26-------------+ +22-------------+ +18---------------------------+
 |              |                |               | |               | |                             |
 |              |                |               | |               | |                             |
 +--------------+                +---------------+ +---------------+ +-----------------------------+
```

Legenda: 1=GroupBox6; 2=Button5; 3=ComboBox1; 4=Button3; 5=Edit3; 6=Button4; 7=Edit4; 8=GroupBox1; 9=GroupBox4; 10=Edit1; 11=Edit2; 12=CheckBox6; 13=RadioButton3; 14=FileListBox1; 15=GroupBox5; 16=RadioButton1; 17=Edit5; 18=BitBtn1; 19=GroupBox2; 20=kcal; 21=kJ; 22=BitBtn2; 23=GroupBox3; 24=RadioButton4; 25=RadioButton5; 26=BitBtn3; 27=Button1; 28=CheckBox5

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `Optionen` | `TOptionen` | 'Optionen' | 288 | 131 |  |  | ClientWidth=510, ClientHeight=384, Position='poScreenCenter', BorderStyle='bsDialog', BorderIcons=['biSystemMenu'], Visible=True, OnCreate='FormCreate' |
| 1 | `GroupBox6` | `TGroupBox` | 'Nährstoffe im Ausdruck' | 10 | 200 | 303 | 89 | Tag=279 |
| 2 | `Button5` | `TButton` | 'Button5' | 8 | 61 | 75 | 19 | OnClick='Button5Click' |
| 2 | `ComboBox1` | `TComboBox` | 'ComboBox1' | 6 | 25 | 123 | 21 | Items.Strings=[225 empty items] |
| 2 | `Button3` | `TButton` | '>' | 134 | 25 | 17 | 21 | OnClick='Button3Click' |
| 2 | `Edit3` | `TEdit` | 'Edit3' | 160 | 25 | 137 | 21 |  |
| 2 | `Button4` | `TButton` | '>' | 134 | 57 | 17 | 21 | OnClick='Button4Click' |
| 2 | `Edit4` | `TEdit` | 'Edit4' | 160 | 57 | 137 | 21 |  |
| 1 | `GroupBox1` | `TGroupBox` | 'Druckausgabe in' | 10 | 4 | 495 | 189 | Tag=143 |
| 2 | `GroupBox4` | `TGroupBox` |  | 8 | 16 | 481 | 121 |  |
| 3 | `Label1` | `TLabel` | 'Label1' | 8 | 40 | 32 | 13 |  |
| 3 | `Edit1` | `TEdit` |  | 160 | 16 | 313 | 21 | OnChange='Edit1Change' |
| 3 | `Edit2` | `TEdit` |  | 160 | 62 | 313 | 21 |  |
| 3 | `CheckBox6` | `TCheckBox` | 'Drucken mit Grafik' | 160 | 94 | 153 | 17 | Tag=267 |
| 3 | `RadioButton3` | `TRadioButton` | 'MS-Office' | 8 | 18 | 99 | 13 | Tag=144, OnClick='RadioButton3Click' |
| 3 | `FileListBox1` | `TFileListBox` |  | 8 | 62 | 133 | 43 | OnClick='FileListBox1Click', Mask='*.dot' |
| 2 | `GroupBox5` | `TGroupBox` |  | 8 | 136 | 481 | 41 |  |
| 3 | `RadioButton1` | `TRadioButton` | 'Open Office' | 8 | 16 | 113 | 17 | OnClick='RadioButton1Click' |
| 3 | `Edit5` | `TEdit` |  | 160 | 14 | 313 | 21 |  |
| 1 | `BitBtn1` | `TBitBtn` | 'S&chließen' | 352 | 350 | 153 | 25 | OnClick='BitBtn1Click' |
| 1 | `GroupBox2` | `TGroupBox` | 'Energieeinheit' | 326 | 288 | 179 | 44 | Tag=156 |
| 2 | `kcal` | `TRadioButton` | 'k&cal' | 8 | 18 | 49 | 17 |  |
| 2 | `kJ` | `TRadioButton` | 'k&J' | 78 | 18 | 69 | 17 |  |
| 1 | `BitBtn2` | `TBitBtn` |  | 262 | 350 | 80 | 25 | Kind='bkCancel', OnClick='BitBtn2Click' |
| 1 | `GroupBox3` | `TGroupBox` | 'Hauptnährstoffvergleich' | 326 | 200 | 179 | 81 | Tag=153 |
| 2 | `RadioButton4` | `TRadioButton` | 'DGE Fix-Werte' | 12 | 24 | 151 | 17 | Tag=154 |
| 2 | `RadioButton5` | `TRadioButton` | 'Berechnet' | 12 | 52 | 151 | 17 | Tag=155 |
| 1 | `BitBtn3` | `TBitBtn` |  | 172 | 350 | 80 | 25 | Kind='bkHelp' |
| 1 | `Button1` | `TButton` | 'Reset' | 10 | 350 | 75 | 25 | OnClick='Button1Click' |
| 1 | `CheckBox5` | `TCheckBox` | 'Anzeige von Portionen in zusaetzlicher Spalte' | 10 | 299 | 303 | 17 |  |

#### B20: `TNAEHRSTOFFWAHL` (DFM form #34 dari 44)

- **Judul DFM verbatim:** `'Nährstoffwahl'` | **Judul runtime Inggris:** `Nutrient selection` | Class `TNaehrstoffwahl` | Ukuran klien: `505x497` | BorderStyle `'bsDialog'`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text


+2---------------------------------+   +1---------------------------------+
|                                  |   |                                  |+6-++12-----------------+
|                                  |   |                                  |+--+|                   |
|                                  |   |                                  |+7-++13-----------------+
|                                  |   |                                  |+--++-------------------+
|                                  |   |                                  |+8-++14-----------------+
|                                  |   |                                  |+--++-------------------+
|                                  |   |                                  |+9-++15-----------------+
|                                  |   |                                  |+10++16-----------------+
|                                  |   |                                  ||  ||                   |
|                                  |   |                                  |+11++17-----------------+
|                                  |   |                                  |+--+|                   |
|                                  |   |                                  |+18++19-----------------+
|                                  |   |                                  |+--++-------------------+
|                                  |   |                                  |      +20-------------+
|                                  |   |                                  |      |               |
|                                  |   |                                  |      +---------------+
|                                  |   |                                  |      +21-------------+
|                                  |   |                                  |      +---------------+
|                                  |   |                                  |
|                                  |   |                                  |
|                                  |   |                                  |
|                                  |   |                                  |
|                                  |   |                                  |
|                                  |   |                                  |      +3--------------+
|                                  |   |                                  |      |               |
|                                  |   |                                  |      +---------------+
|                                  |   |                                  |      +4--------------+
|                                  |   |                                  |      |               |
|                                  |   |                                  |      +5--------------+
|                                  |   |                                  |      |               |
+----------------------------------+   +----------------------------------+      +---------------+
```

Legenda: 1=AngezNst; 2=VerfugbNst; 3=BitBtn1; 4=BitBtn2; 5=BitBtn3; 6=RadioButton1; 7=RadioButton2; 8=RadioButton3; 9=RadioButton4; 10=RadioButton5; 11=RadioButton6; 12=Edit1; 13=Edit2; 14=Edit3; 15=Edit4; 16=Edit5; 17=Edit6; 18=RadioButton7; 19=Edit7; 20=Button2; 21=Button1

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `Naehrstoffwahl` | `TNaehrstoffwahl` | 'Nährstoffwahl' | 382 | 166 |  |  | ClientWidth=505, ClientHeight=497, Position='poScreenCenter', BorderStyle='bsDialog', BorderIcons=['biSystemMenu'], Visible=True, OnActivate='FormActivate' |
| 1 | `SrcLabel` | `TLabel` | 'Reihenfolge der anzuzeigenden Nährstoffe' | 198 | 22 | 202 | 13 | Tag=138 |
| 1 | `DstLabel` | `TLabel` | 'Verfügbare Nährstoffe' | 2 | 22 | 104 | 13 | Tag=137 |
| 1 | `Label2` | `TLabel` | 'Sichtdateien' | 420 | 34 | 59 | 13 | Tag=140 |
| 1 | `Label1` | `TLabel` | 'Mit der  Maus können Sie durch Drag und Drop die Anzahl und die Reihenfolge der Nährstoffe ändern' | 2 | 0 | 480 | 13 | Tag=260 |
| 1 | `AngezNst` | `TListBox` |  | 197 | 40 | 177 | 450 |  |
| 1 | `VerfugbNst` | `TListBox` |  | 0 | 40 | 177 | 457 |  |
| 1 | `BitBtn1` | `TBitBtn` |  | 414 | 393 | 80 | 25 | Kind='bkOK', OnClick='BitBtn1Click' |
| 1 | `BitBtn2` | `TBitBtn` |  | 414 | 429 | 80 | 25 | Kind='bkCancel', OnClick='BitBtn2Click' |
| 1 | `BitBtn3` | `TBitBtn` |  | 414 | 465 | 80 | 25 | Kind='bkHelp' |
| 1 | `RadioButton1` | `TRadioButton` |  | 380 | 56 | 17 | 17 | OnClick='RadioButton1Click' |
| 1 | `RadioButton2` | `TRadioButton` | 'RadioButton2' | 380 | 82 | 17 | 17 | OnClick='RadioButton1Click' |
| 1 | `RadioButton3` | `TRadioButton` | 'RadioButton3' | 380 | 108 | 17 | 17 | OnClick='RadioButton1Click' |
| 1 | `RadioButton4` | `TRadioButton` | 'RadioButton4' | 380 | 134 | 17 | 17 | OnClick='RadioButton1Click' |
| 1 | `RadioButton5` | `TRadioButton` | 'RadioButton5' | 380 | 160 | 17 | 17 | OnClick='RadioButton1Click' |
| 1 | `RadioButton6` | `TRadioButton` | 'RadioButton6' | 380 | 186 | 17 | 17 | OnClick='RadioButton1Click' |
| 1 | `Edit1` | `TEdit` | 'Edit1' | 400 | 54 | 105 | 21 |  |
| 1 | `Edit2` | `TEdit` | 'Edit2' | 400 | 80 | 105 | 21 |  |
| 1 | `Edit3` | `TEdit` | 'Edit3' | 400 | 106 | 105 | 21 |  |
| 1 | `Edit4` | `TEdit` | 'Edit4' | 400 | 132 | 105 | 21 |  |
| 1 | `Edit5` | `TEdit` | 'Edit5' | 400 | 158 | 105 | 21 |  |
| 1 | `Edit6` | `TEdit` | 'Edit6' | 400 | 184 | 105 | 21 |  |
| 1 | `RadioButton7` | `TRadioButton` |  | 380 | 212 | 17 | 17 | OnClick='RadioButton1Click' |
| 1 | `Edit7` | `TEdit` | 'Edit7' | 400 | 210 | 105 | 21 |  |
| 1 | `Button2` | `TButton` | 'Sortieren' | 414 | 246 | 80 | 25 | OnClick='Button2Click' |
| 1 | `Button1` | `TButton` | 'Reset' | 414 | 280 | 80 | 25 | OnClick='Button1Click' |

#### B21: `TEMPFEHLUNGEN` (DFM form #11 dari 44)

- **Judul DFM verbatim:** `'Empfehlungen lesen und ändern'` | **Judul runtime Inggris:** `Reading and changing of recommendations` | Class `TEmpfehlungen` | Ukuran klien: `807x488` | BorderStyle `bsSizeable (default)`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text
+3---------+                   +8-------------------------------+ +2--------++6--------+4--------+
|          |                   |+9--------++10-------++11-------+ |         ||         |         |
|          |                   ||         ||         ||         | +5--------++7--------+---------+
+----------+                   ++---------++---------++---------+ |         ||         |
+1----------------------------------------------------------------+---------++---------+----------+
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
|                                                                                                 |
+-------------------------------------------------------------------------------------------------+


```

Legenda: 1=StringGrid1; 2=BitBtn2; 3=FileListBox1; 4=BitBtn3; 5=Button1; 6=BitBtn1; 7=Button2; 8=GroupBox1; 9=Cutrow; 10=Copyrow; 11=Insertrow

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `Empfehlungen` | `TEmpfehlungen` | 'Empfehlungen lesen und ändern' | 310 | 189 | 807 | 488 | Position='poScreenCenter', BorderIcons=['biSystemMenu'], Visible=True, OnCreate='FormCreate' |
| 1 | `Label1` | `TLabel` |  | 104 | 13 | 3 | 13 |  |
| 1 | `StringGrid1` | `TStringGrid` |  | 4 | 64 | 789 | 383 | ColCount=250, RowCount=32, FixedCols=0, FixedRows=2, OnKeyPress='StringGrid1KeyPress', Options=['goFixedVertLine', 'goFixedHorzLine', 'goVertLine', 'goHorzLine', 'goRangeSelect', 'goEditing', 'goAlwaysShowEditor'] |
| 1 | `BitBtn2` | `TBitBtn` |  | 538 | 4 | 80 | 25 | Kind='bkHelp' |
| 1 | `FileListBox1` | `TFileListBox` |  | 4 | 4 | 89 | 49 | OnClick='FileListBox1Click', Mask='*.rcd' |
| 1 | `BitBtn3` | `TBitBtn` |  | 710 | 4 | 80 | 25 | Kind='bkOK', OnClick='BitBtn3Click' |
| 1 | `Button1` | `TButton` | '&Fixieren' | 538 | 34 | 80 | 24 | Tag=130, OnClick='Button1Click' |
| 1 | `BitBtn1` | `TBitBtn` |  | 624 | 4 | 80 | 25 | Kind='bkCancel', OnClick='BitBtn1Click' |
| 1 | `Button2` | `TButton` | 'Reset' | 624 | 34 | 80 | 25 | OnClick='Button2Click' |
| 1 | `GroupBox1` | `TGroupBox` | 'Zeile' | 256 | 4 | 267 | 49 |  |
| 2 | `Cutrow` | `TButton` | 'Cut' | 8 | 16 | 80 | 25 | Tag=9, OnClick='CutrowClick' |
| 2 | `Copyrow` | `TButton` | '&Copy' | 93 | 16 | 80 | 25 | Tag=10, OnClick='CopyrowClick' |
| 2 | `Insertrow` | `TButton` | '&Insert' | 181 | 16 | 80 | 25 | Tag=11, OnClick='InsertrowClick' |

#### B22: `TBESCHREIBUNGEN` (DFM form #4 dari 44)

- **Judul DFM verbatim:** `'Beschreibungen für Nährstoffe, Überschriften und Aktivitäten für den Energieverbrauch modifizieren'` | **Judul runtime Inggris:** `Modification of nutrient description, headings and groups for energy values` | Class `TBeschreibungen` | Ukuran klien: `673x481` | BorderStyle `'bsDialog'`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text
 +5-----------------------------------------------------------------------------------------------+
 |+8----------------------+13-------------------------------------------------------------------+ |
 |+9-------------------+  |               |                                                    || |
 ||                    |  +36--------------------------------------------------+  +37----------+| |
 |+35------------------+  |----------------------------------------------------|--|+38--------+|+ |
 |+--------------------+  |               |                                    |  ||          ||  |
 ||                       |10------------------+   +11----++12----------------+|  |+39--------+|  |
 ||                       |               |    |   +------++------------------+|  ||          ||  |
 ||                       |--------------------+                               |  |+----------+|  |
 |+21--+ +22--+  +14------|----------------------------------------------------|--+------------+  |
 |+----+ +----+  |        |               |                                    |               |  |
 |+23--+ +24--+  +15------|----------------------------------------------------|---------------+  |
 ||    | |    |  |        |               |                                    |               |  |
 |+----+ +----+  |        |               |                                    |               |  |
 |+25--+ +26--+  +16------|----------------------------------------------------|---------------+  |
 ||    | |    |  |        |               |                                    |               |  |
 |+----+ +----+  |        |               |                                    |               |  |
 |+27--+ +28--+  +17------|----------------------------------------------------|---------------+  |
 ||    | |    |  |        |               |                                    |               |  |
 |+----+ +----+  +--------|----------------------------------------------------|---------------+  |
 |+29--+ +30--+  +18------|----------------------------------------------------|---------------+  |
 |+----+ +----+  |        |               |                                    |               |  |
 ||              +--------|----------------------------------------------------|---------------+  |
 |+31--+ +32--+  +19------|----------------------------------------------------|---------------+  |
 |+----+ +----+  |        |               |                                    |               |  |
 ||              +--------|----------------------------------------------------|---------------+  |
 |+33--+ +34--+  +20------|----------------------------------------------------|---------------+  |
 |+----+ +----+  |        +----------------------------------------------------+               |  |
 |+--------------+-----------------------------------------------------------------------------+  |
 |                                                                                                |
 |                                                                                                |
 +------------------------------------------------------------------------------------------------+
  |          |                                              |           | |           ||          |
  +----------+                                              +-----------+ +-----------++----------+
```

Legenda: 1=BitBtn1; 2=Button1; 3=CancelBtn; 4=BitBtn2; 5=PageControl1; 6=StringGrid1; 7=StringGrid2; 8=StringGrid3; 9=ComboBox1; 10=ComboBox2; 11=RadioButton1; 12=RadioButton2; 13=Memo1; 14=m01; 15=m02; 16=m03; 17=m04; 18=m05; 19=m06; 20=m07; 21=cb01; 22=k01; 23=cb02; 24=k02; 25=cb03; 26=k03; 27=cb04; 28=k04; 29=cb05; 30=k05; 31=cb06; 32=k06; 33=cb07; 34=k07; 35=ComboBox3; 36=dsg; 37=GroupBox2; 38=Button5; 39=Button6

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `Beschreibungen` | `TBeschreibungen` | 'Beschreibungen für Nährstoffe, Überschriften und Aktivitäten für den Energieverbrauch modifizieren' | 311 | 172 |  |  | ClientWidth=673, ClientHeight=481, Position='poScreenCenter', BorderStyle='bsDialog', BorderIcons=['biSystemMenu'], Visible=True, OnCreate='FormCreate', OnActivate='FormActivate' |
| 1 | `BitBtn1` | `TBitBtn` |  | 590 | 449 | 75 | 25 | Kind='bkOK', OnClick='BitBtn1Click' |
| 1 | `Button1` | `TButton` | 'Reset' | 14 | 449 | 75 | 25 | OnClick='Button1Click' |
| 1 | `CancelBtn` | `TBitBtn` |  | 500 | 449 | 80 | 25 | Kind='bkCancel', OnClick='CancelBtnClick' |
| 1 | `BitBtn2` | `TBitBtn` |  | 410 | 449 | 80 | 25 | Kind='bkHelp' |
| 1 | `PageControl1` | `TPageControl` |  | 8 | 8 | 657 | 433 | OnChange='PageControl1Change' |
| 2 | `TabSheet1` | `TTabSheet` | 'Nährstoffe' |  |  |  |  |  |
| 3 | `StringGrid1` | `TStringGrid` |  | 8 | 8 | 625 | 385 | ColCount=6, RowCount=250, DefaultColWidth=100, Options=['goFixedVertLine', 'goFixedHorzLine', 'goVertLine', 'goHorzLine', 'goRangeSelect', 'goEditing'] |
| 2 | `TabSheet2` | `TTabSheet` | 'Überschriften' |  |  |  |  |  |
| 3 | `StringGrid2` | `TStringGrid` |  | 8 | 8 | 270 | 393 | ColCount=1, RowCount=31, FixedCols=0, FixedRows=0, DefaultColWidth=250, Options=['goFixedVertLine', 'goFixedHorzLine', 'goVertLine', 'goHorzLine', 'goRangeSelect', 'goEditing'] |
| 2 | `TabSheet3` | `TTabSheet` | 'Aktivitäten für den Energieverbrauch' |  |  |  |  |  |
| 3 | `StringGrid3` | `TStringGrid` |  | 8 | 8 | 625 | 393 | ColCount=4, RowCount=100, FixedCols=0, Options=['goFixedVertLine', 'goFixedHorzLine', 'goVertLine', 'goHorzLine', 'goRangeSelect', 'goEditing'] |
| 2 | `TabSheet4` | `TTabSheet` | 'Kommentartexte' |  |  |  |  |  |
| 3 | `Label1` | `TLabel` | 'Nährstoffvergleichsgruppe' | 8 | 14 | 124 | 13 |  |
| 3 | `Label2` | `TLabel` | 'Gewicht/Nährstoffe' | 168 | 72 | 93 | 13 |  |
| 3 | `Label3` | `TLabel` | 'Vergleich mit Empfehlungen' | 336 | 72 | 131 | 13 |  |
| 3 | `ComboBox1` | `TComboBox` | 'ComboBox1' | 8 | 30 | 145 | 21 | OnChange='FillForm', Items.Strings=[50 empty items] |
| 3 | `ComboBox2` | `TComboBox` | 'ComboBox2' | 168 | 88 | 145 | 21 | OnChange='FillForm', Items.Strings=[230 empty items] |
| 3 | `RadioButton1` | `TRadioButton` | '%' | 336 | 88 | 49 | 17 |  |
| 3 | `RadioButton2` | `TRadioButton` | 'absolut' | 392 | 88 | 129 | 17 |  |
| 3 | `Memo1` | `TMemo` |  | 168 | 8 | 473 | 49 | Lines.Strings=['Memo1'] |
| 3 | `m01` | `TMemo` |  | 112 | 120 | 525 | 33 |  |
| 3 | `m02` | `TMemo` |  | 112 | 160 | 525 | 33 |  |
| 3 | `m03` | `TMemo` |  | 112 | 200 | 525 | 33 |  |
| 3 | `m04` | `TMemo` |  | 112 | 240 | 525 | 33 |  |
| 3 | `m05` | `TMemo` |  | 112 | 280 | 525 | 33 |  |
| 3 | `m06` | `TMemo` |  | 112 | 320 | 525 | 33 |  |
| 3 | `m07` | `TMemo` |  | 112 | 360 | 525 | 33 |  |
| 3 | `cb01` | `TComboBox` | '<' | 12 | 120 | 33 | 21 | Items.Strings=['<', '>'] |
| 3 | `k01` | `TEdit` |  | 54 | 120 | 33 | 21 |  |
| 3 | `cb02` | `TComboBox` | '<' | 12 | 160 | 33 | 21 | Items.Strings=['<', '>'] |
| 3 | `k02` | `TEdit` |  | 54 | 160 | 33 | 21 |  |
| 3 | `cb03` | `TComboBox` | '<' | 12 | 200 | 33 | 21 | Items.Strings=['<', '>'] |
| 3 | `k03` | `TEdit` |  | 54 | 200 | 33 | 21 |  |
| 3 | `cb04` | `TComboBox` | '<' | 12 | 240 | 33 | 21 | Items.Strings=['<', '>'] |
| 3 | `k04` | `TEdit` |  | 54 | 240 | 33 | 21 |  |
| 3 | `cb05` | `TComboBox` | '<' | 12 | 280 | 33 | 21 | Items.Strings=['<', '>'] |
| 3 | `k05` | `TEdit` |  | 54 | 280 | 33 | 21 |  |
| 3 | `cb06` | `TComboBox` | '<' | 12 | 320 | 33 | 21 | Items.Strings=['<', '>'] |
| 3 | `k06` | `TEdit` |  | 54 | 320 | 33 | 21 |  |
| 3 | `cb07` | `TComboBox` | '>' | 12 | 360 | 33 | 21 | Items.Strings=['<', '>'] |
| 3 | `k07` | `TEdit` |  | 54 | 360 | 33 | 21 |  |
| 2 | `TabSheet5` | `TTabSheet` | 'Defizitdeckung' |  |  |  |  |  |
| 3 | `Label4` | `TLabel` | 'Nährstoff' | 8 | 33 | 43 | 13 |  |
| 3 | `Label5` | `TLabel` | 'Lebensmittel zur Deckung von Nährstoffdefiziten' | 152 | 8 | 331 | 16 |  |
| 3 | `ComboBox3` | `TComboBox` | 'ComboBox2' | 8 | 49 | 145 | 21 | OnChange='FillFormDefizit', Items.Strings=[230 empty items] |
| 3 | `dsg` | `TStringGrid` |  | 168 | 41 | 361 | 344 | RowCount=13 |
| 3 | `GroupBox2` | `TGroupBox` | ' Lebensmittel ' | 544 | 36 | 89 | 94 |  |
| 4 | `Button5` | `TButton` | 'Hinzufügen' | 11 | 22 | 70 | 25 | OnClick='Button5Click' |
| 4 | `Button6` | `TButton` | 'Löschen' | 11 | 54 | 70 | 25 | OnClick='Button6Click' |

#### B23: `TFKONVERT` (DFM form #16 dari 44)

- **Judul DFM verbatim:** `(tanpa Caption)` | **Judul runtime Inggris:** `FKonvert` | Class `TFKonvert` | Ukuran klien: `551x263` | BorderStyle `'bsDialog'`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text








  +1--------------------------------+   +6-------------------------------------------+12-----------+
  |                                 |   |                                            |          |  |
  |                                 |   +--------------------------------------------|----------+  |
  +---------------------------------+   +7-------------------------------------------|----------+  |
  +2--------------------------------+   |                                            |          |  |
  |                                 |   +--------------------------------------------|----------+  |
  |                                 |   +8-------------------------------------------|----------+  |
  |                                 |   |                                            |          |  |
  |                                 |   |                                            |          |  |
  |                                 |   +9-------------------------------------------|----------+  |
  |                                 |   |                                            |          |  |
  |                                 |   |                                            |          |  |
  |                                 |   +--------------------------------------------|----------+  |
  |                                 |   +10------------------------------------------|----------+  |
  |                                 |   |                                            |          |  |
  |                                 |   +--------------------------------------------+-------------+
  |                                 |   +11-----------------------------------------------------+
  |                                 |   |                                                       |
  |                                 |   +-------------------------------------------------------+
  |                                 |
  |                                 |
  |                                 |               +5-------------++4-------------++3-------------+
  |                                 |               |              ||              ||              |
  |                                 |               |              ||              ||              |
  +---------------------------------+               +--------------++--------------++--------------+

```

Legenda: 1=DriveComboBox3; 2=DirectoryListBox3; 3=BitBtn7; 4=BitBtn8; 5=BitBtn9; 6=CheckBox1; 7=CheckBox2; 8=CheckBox3; 9=CheckBox4; 10=CheckBox5; 11=CheckBox6; 12=spe

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `FKonvert` | `TFKonvert` |  | 338 | 168 |  |  | ClientWidth=551, ClientHeight=263, Position='poScreenCenter', BorderStyle='bsDialog', BorderIcons=['biSystemMenu'], Visible=True, OnCreate='FormCreate' |
| 1 | `Label3` | `TLabel` | 'Bitte wählen Sie' | 8 | 10 | 537 | 16 |  |
| 1 | `Label1` | `TLabel` | 'die Dinge' | 7 | 32 | 540 | 16 |  |
| 1 | `DriveComboBox3` | `TDriveComboBox` |  | 14 | 68 | 185 | 19 |  |
| 1 | `DirectoryListBox3` | `TDirectoryListBox` |  | 14 | 96 | 185 | 153 |  |
| 1 | `BitBtn7` | `TBitBtn` |  | 466 | 228 | 80 | 25 | Kind='bkOK', OnClick='BitBtn7Click' |
| 1 | `BitBtn8` | `TBitBtn` |  | 378 | 228 | 80 | 25 | Kind='bkCancel', OnClick='BitBtn2Click' |
| 1 | `BitBtn9` | `TBitBtn` |  | 290 | 228 | 80 | 25 | Kind='bkHelp' |
| 1 | `CheckBox1` | `TCheckBox` | 'Lebensmittel und Rezepte' | 224 | 67 | 305 | 17 |  |
| 1 | `CheckBox2` | `TCheckBox` | 'Kundendatenbanken' | 224 | 91 | 305 | 17 |  |
| 1 | `CheckBox3` | `TCheckBox` | 'Dateien für Diätauswahl' | 224 | 115 | 305 | 17 |  |
| 1 | `CheckBox4` | `TCheckBox` | 'Lebensmittel für Defizitdeckung und Kommentare' | 224 | 139 | 305 | 17 |  |
| 1 | `CheckBox5` | `TCheckBox` | 'Nährstoffempfehlungen' | 224 | 163 | 305 | 17 |  |
| 1 | `CheckBox6` | `TCheckBox` | 'Food Frequency' | 224 | 187 | 305 | 17 |  |
| 1 | `spe` | `TStringGrid` |  | 472 | 64 | 320 | 120 | Visible=False, ColCount=40, RowCount=1000 |

#### B24: `TANTH_CF` (DFM form #2 dari 44)

- **Judul DFM verbatim:** `'Anthropometry'` | **Judul runtime Inggris:** `Anthropometry` | Class `Tanth_cf` | Ukuran klien: `756x514` | BorderStyle `'bsDialog'`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text
+1-+2--+3-+4-+5--+6-+                                              +14----------+ +15----+16----+
+--+---+--+--+---+--+                                              +------------+ +------+------+
                +8-------+
 +7-----------+ +--------+
 |            | +9---------+         +11--------------+ +12--------------+ +17--------------------+
 +------------+ +----------+         +----------------+ +----------------+ |                      |
 +10------------------------------+                                        |                      |
 |                                |  +13---------------------------------+ |                      |
 |                                |  |                                   | |                      |
 |                                |  |                                   | |                      |
 |                                |  |                                   | |                      |
 |                                |  |                                   | |                      |
 |                                |  +-----------------------------------+ +----------------------++
 |                                |                                                                |
 |                                |                                                                +
 |                                |
 |                                |
 |                                |
 |                                |
 |                                |
 |                                |
 |                                |
 |                                |
 |                                |  +20--------------------------+  +21--------------------------+
 |                                |  |                            |  |                            |+
 |                                |  +----------------------------+  +----------------------------+|
 |                                |                                                                |
 |                                |                                                                |
 |                                |                                                                |
 |                                |                                                                |
 |                                |                                                                |
 |                                |                                          +23-------++22-------+|
 |                                |                                          |         ||         |+
 +--------------------------------+                                          +---------++---------+
```

Legenda: 1=SpeedButton3; 2=Save; 3=Zeile_einfuegen; 4=SpeedButton7; 5=SpeedButton1; 6=SpeedButton5; 7=birthdate; 8=girl; 9=boy; 10=PG; 11=familyname; 12=firstname; 13=Memo1; 14=examdate; 15=SpinEdit1; 16=SpinEdit2; 17=ListBox1; 18=ListBox2; 19=StringGrid2; 20=Chart_single; 21=Chart_multi; 22=BitBtn1; 23=BitBtn2

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `anth_cf` | `Tanth_cf` | 'Anthropometry' | 292 | 168 |  |  | ClientWidth=756, ClientHeight=514, Position='poScreenCenter', BorderStyle='bsDialog', BorderIcons=['biSystemMenu'], Visible=True, OnCreate='FormCreate', OnActivate='FormActivate' |
| 1 | `SpeedButton3` | `TSpeedButton` |  | 5 | 2 | 25 | 25 | Hint='New Subject', OnClick='NeuePersonClick' |
| 1 | `Save` | `TSpeedButton` |  | 30 | 2 | 25 | 25 | Enabled=False, Hint='Save subject', OnClick='SavesubjectClick' |
| 1 | `Zeile_einfuegen` | `TSpeedButton` |  | 55 | 2 | 25 | 25 | Hint='Insert Row', OnClick='Zeile_einfuegenClick' |
| 1 | `SpeedButton7` | `TSpeedButton` |  | 80 | 2 | 25 | 25 | Hint='Delete Row', OnClick='DeleteRow1Click' |
| 1 | `SpeedButton1` | `TSpeedButton` |  | 105 | 2 | 25 | 25 | Hint='Delete subject', OnClick='DeleteSubjectClick' |
| 1 | `SpeedButton5` | `TSpeedButton` |  | 130 | 2 | 25 | 25 | Hint='Print', OnClick='DruckenClick' |
| 1 | `Label21` | `TLabel` | 'Geburtsdatum' | 8 | 36 | 66 | 13 | Tag=205 |
| 1 | `Label48` | `TLabel` | 'Anthropometrie bei Kindern' | 282 | 10 | 188 | 16 | Tag=204 |
| 1 | `Label10` | `TLabel` | 'Family name' | 282 | 41 | 58 | 13 |  |
| 1 | `Label5` | `TLabel` | 'First name' | 426 | 40 | 48 | 13 |  |
| 1 | `Label4` | `TLabel` | 'Additional Information' | 282 | 92 | 101 | 13 |  |
| 1 | `Label47` | `TLabel` | 'Ergebnis' | 511 | 199 | 63 | 16 | Tag=215 |
| 1 | `Label34` | `TLabel` | 'Percentile' | 420 | 225 | 47 | 13 |  |
| 1 | `Label39` | `TLabel` | 'Weight/Age' | 282 | 246 | 58 | 13 |  |
| 1 | `Label40` | `TLabel` | 'Height/Age' | 282 | 270 | 55 | 13 |  |
| 1 | `Label41` | `TLabel` | 'Gewicht für Größe' | 282 | 294 | 86 | 13 |  |
| 1 | `Label46` | `TLabel` | '0        25         50        75        100' | 380 | 319 | 159 | 13 |  |
| 1 | `Label49` | `TLabel` | '  25' | 537 | 246 | 18 | 13 |  |
| 1 | `Label50` | `TLabel` | '  50' | 537 | 270 | 18 | 13 |  |
| 1 | `Label51` | `TLabel` | '  75' | 537 | 294 | 18 | 13 |  |
| 1 | `Label35` | `TLabel` | '% vom Median' | 559 | 225 | 69 | 13 | Tag=216 |
| 1 | `Label54` | `TLabel` | 'Z-score' | 639 | 225 | 36 | 13 |  |
| 1 | `Label36` | `TLabel` | '         ' | 585 | 246 | 27 | 13 |  |
| 1 | `Label37` | `TLabel` | '         ' | 585 | 270 | 27 | 13 |  |
| 1 | `Label38` | `TLabel` | '         ' | 585 | 294 | 27 | 13 |  |
| 1 | `Label55` | `TLabel` | '         ' | 643 | 246 | 27 | 13 |  |
| 1 | `Label56` | `TLabel` | '         ' | 643 | 270 | 27 | 13 |  |
| 1 | `Label57` | `TLabel` | '         ' | 643 | 294 | 27 | 13 |  |
| 1 | `Months` | `TLabel` | '         ' | 643 | 322 | 27 | 13 |  |
| 1 | `Label63` | `TLabel` | 'Monate' | 683 | 322 | 36 | 13 | Tag=259 |
| 1 | `Label43` | `TLabel` | '           ' | 683 | 246 | 33 | 13 |  |
| 1 | `Label44` | `TLabel` | '         ' | 683 | 270 | 27 | 13 |  |
| 1 | `Label45` | `TLabel` | '          ' | 683 | 294 | 30 | 13 |  |
| 1 | `Label3` | `TLabel` | 'Please select a subject here' | 570 | 40 | 133 | 13 |  |
| 1 | `Image9` | `TImage` |  | 380 | 294 | 150 | 17 |  |
| 1 | `Image2` | `TImage` |  | 380 | 270 | 150 | 17 |  |
| 1 | `Image1` | `TImage` |  | 380 | 246 | 150 | 17 |  |
| 1 | `birthdate` | `TDateTimePicker` |  | 8 | 56 | 100 | 21 | Kind='dtkDate', OnChange='WertAnthroChange' |
| 1 | `girl` | `TRadioButton` | 'girl' | 127 | 40 | 69 | 17 | Tag=213, OnClick='WertAnthroChange' |
| 1 | `boy` | `TRadioButton` | 'boy' | 127 | 63 | 79 | 17 | Tag=214, OnClick='WertAnthroChange' |
| 1 | `PG` | `TProfGrid` |  | 8 | 93 | 256 | 412 | BorderStyle='bsNone', ColCount=8, RowCount=100, FixedCols=0, FixedRows=1, DefaultColWidth=64, DefaultRowHeight=24, OnClick='PGClick', OnKeyPress='PGKeyPress', Options=['pgoFixedVertLine', 'pgoFixedHorzLine', 'pgoVertLine', 'pgoHorzLine', 'pgoRowSizing', 'pgoColSizing', 'pgoEditing', 'pgoTabs', 'pgoAlwaysShowEditor', 'pgoThumbTracking', 'pgoAutoIncreaseRowHeights', 'pgoDrawFocusRectangle', 'pgoMultiLineCells', 'pgoMultiSelect', 'pgoEnterThrough', 'pgoClearCellOnDel', 'pgoCut', 'pgoCopy', 'pgoPaste'] |
| 1 | `familyname` | `TEdit` |  | 282 | 62 | 130 | 21 |  |
| 1 | `firstname` | `TEdit` |  | 426 | 62 | 130 | 21 |  |
| 1 | `Memo1` | `TMemo` |  | 282 | 111 | 274 | 72 | OnKeyPress='Memo1KeyPress', Lines.Strings=[1 empty items] |
| 1 | `examdate` | `TDateTimePicker` |  | 512 | 8 | 100 | 21 | Visible=False, Kind='dtkDate', OnChange='examdateChange' |
| 1 | `SpinEdit1` | `TSpinEdit` |  | 624 | 8 | 49 | 22 | Visible=False, MinValue=0, MaxValue=0, OnChange='SpinEdit1Change' |
| 1 | `SpinEdit2` | `TSpinEdit` |  | 680 | 8 | 49 | 22 | Visible=False, MinValue=0, MaxValue=0, OnChange='SpinEdit2Change' |
| 1 | `ListBox1` | `TListBox` |  | 570 | 62 | 175 | 122 | OnClick='ListBox1Click' |
| 1 | `ListBox2` | `TListBox` |  | 762 | 184 | 71 | 40 | Visible=False, OnClick='ListBox1Click' |
| 1 | `StringGrid2` | `TStringGrid` |  | 759 | 368 | 320 | 120 | Visible=False |
| 1 | `Chart_single` | `TButton` | 'Charts one time point' | 282 | 353 | 217 | 25 | OnClick='Chart_singleClick' |
| 1 | `Chart_multi` | `TButton` | 'Charts anthropometric development' | 529 | 353 | 217 | 25 | OnClick='Chart_multiClick' |
| 1 | `BitBtn1` | `TBitBtn` |  | 670 | 482 | 75 | 25 | Kind='bkClose' |
| 1 | `BitBtn2` | `TBitBtn` |  | 584 | 482 | 75 | 25 | Kind='bkHelp' |
| 1 | `SaveDialog1` | `TSaveDialog` |  | 764 | 65531 |  |  |  |
| 1 | `PopupMenu1` | `TPopupMenu` |  | 192 | 8 |  |  |  |
| 2 | `DeleteRow1` | `TMenuItem` | 'Delete Row' |  |  |  |  | OnClick='DeleteRow1Click' |

#### B25: `TGRAFIKANTHRO` (DFM form #19 dari 44)

- **Judul DFM verbatim:** `'Grafik Anthro'` | **Judul runtime Inggris:** `Chart` | Class `TGrafikanthro` | Ukuran klien: `685x437` | BorderStyle `'bsDialog'`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text
+3-------------------------------------------------------------------------------------------------+
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
|                                                                                                  |
+--------------------------------------------------------------------------------------------------+
 +5-------------------------------------------------------+
 |+6--------------+ +7----------------+ +8---------------+|+4----------+ +1----------++2----------+
 ||               | |                 | |                |||           | |           ||           |
 ++---------------+-+-----------------+-+----------------+++-----------+ +-----------++-----------+
```

Legenda: 1=Print; 2=BitBtn1; 3=ScrollBox1; 4=Button1; 5=GroupBox1; 6=RadioButton1; 7=RadioButton2; 8=RadioButton3

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `Grafikanthro` | `TGrafikanthro` | 'Grafik Anthro' | 275 | 126 |  |  | ClientWidth=685, ClientHeight=437, Position='poScreenCenter', BorderStyle='bsDialog', BorderIcons=['biSystemMenu'], OnCreate='FormCreate' |
| 1 | `Print` | `TButton` | 'Drucken' | 504 | 401 | 80 | 25 | Tag=121, OnClick='PrintClick' |
| 1 | `BitBtn1` | `TBitBtn` |  | 592 | 401 | 80 | 25 | Kind='bkClose', OnClick='BitBtn1Click' |
| 1 | `ScrollBox1` | `TScrollBox` |  | 0 | 0 | 685 | 385 | Align='alTop' |
| 2 | `Image` | `TImage` |  | 34 | 0 | 613 | 369 |  |
| 1 | `Button1` | `TButton` | '&Clipboard' | 408 | 401 | 80 | 25 | OnClick='Button1Click' |
| 1 | `GroupBox1` | `TGroupBox` |  | 8 | 392 | 393 | 41 |  |
| 2 | `RadioButton1` | `TRadioButton` | 'Weight/Age' | 8 | 16 | 113 | 17 | Checked=True, OnClick='RadioButton1Click' |
| 2 | `RadioButton2` | `TRadioButton` | 'Height/Age' | 132 | 16 | 125 | 17 | OnClick='RadioButton1Click' |
| 2 | `RadioButton3` | `TRadioButton` | 'Weight/Height' | 268 | 16 | 117 | 17 | OnClick='RadioButton1Click' |


---

### GRUP C: C1..C16 — 16 Form Tersembunyi/Legacy

#### C1: `TAUSDRUCK` (DFM form #3 dari 44)

- **Judul DFM verbatim:** `(tanpa Caption)` | Class `Tausdruck` | Ukuran klien: `572x385` | BorderStyle `'bsDialog'`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text

                                                      +1-------------------------------------------+
                                                      |                                            |
  +29--------------------------------------------+    |                                            |
  +----------------------------------------------+    |+31---------------------------+             |
  +18---------------------------------------------+   ||                             |             |
  +36---------------------------------------------+   |+-----------------------------+             |
  |                                               |   |+4----+7-+                +10---+1+         |
  +-----------------------------------------------+   ||     |  |                |     | |         |
  |                                               |   |+5----+8-+                +12---+1+         |
  +20----------------------------------------------+  ||     |  |                |     | |         |
  |                                                |  |+-----+--+                +-----+-+         |
  +21---------------------------------------------++  |+6----+9-+                +14---+1+         |
  |                                               |   ||     |  |                |     | |         |
  +-----------------------------------------------+   |+-----+--+-+              +-----+-+         |
                                                      ||          |                                |
  +32----+34+ +33-----+3+                             |+3----------+                               |
  |      |  | |       | |                             |+-----------+                               |
  +------+--+ +-------+-+                             +--------------------------------------------+

                                                      +22------------------------------------------+
                                                      |                                            |
  +17----------------------------+                    | +23---------+  +26---------+               |
  |                              |                    | |           |  |           |               |
  |                              |                    | +24--------++  +27------------+            |
  |                              |                    | |          |   |              |            |
  |                              |                    | +25--------+   +--------------+            |
  |                              |                    | +----------+                               |
  |                              |                    |                                            |
  |                              |                    +--------------------------------------------+
  |                              |                    +30-----------+ +28-----------++16-----------+
  |                              |                    |             | |             ||             |
  |                              |                    |             | |             ||             |
  +------------------------------+                    +-------------+ +-------------++-------------+
```

Legenda: 1=Grundumsatz; 2=weiblich; 3=maennlich; 4=Edit1; 5=Edit2; 6=Edit3; 7=UpDown1; 8=UpDown2; 9=UpDown3; 10=Edit4; 11=UpDown13; 12=Edit5; 13=UpDown14; 14=Edit6; 15=UpDown15; 16=BitBtn1; 17=FileListBox1; 18=c_plan; 19=c_gewicht; 20=c_naehrstoffe; 21=c_defizit; 22=RadioGroup1; 23=sehrleicht; 24=leicht; 25=mittel; 26=schwer; 27=sehrschwer; 28=BitBtn2; 29=c_einleitung; 30=BitBtn3; 31=Name; 32=diet1; 33=diet2; 34=UpDown4; 35=UpDown5; 36=c_analyse

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `ausdruck` | `Tausdruck` |  | 535 | 172 |  |  | ClientWidth=572, ClientHeight=385, Position='poScreenCenter', BorderStyle='bsDialog', BorderIcons=['biSystemMenu'], Visible=True, OnActivate='FormActivate' |
| 1 | `Label1` | `TLabel` | 'Texte zum Anhaengen an den Ausdruck' | 14 | 228 | 272 | 16 | Tag=251 |
| 1 | `Label2` | `TLabel` | 'Optionen fuer den Ausdruck' | 14 | 9 | 191 | 16 | Tag=250 |
| 1 | `Label6` | `TLabel` | 'Energiegehalt der beiden Diäten in kcal' | 14 | 170 | 186 | 13 | Tag=152 |
| 1 | `Grundumsatz` | `TGroupBox` | 'Persönliche Daten' | 312 | 19 | 257 | 190 | Tag=61 |
| 2 | `Label3` | `TLabel` | 'Alter' | 59 | 69 | 21 | 13 | Tag=62 |
| 2 | `Label4` | `TLabel` | 'Größe' | 59 | 97 | 29 | 13 | Tag=63 |
| 2 | `Label5` | `TLabel` | 'Gewicht' | 59 | 124 | 39 | 13 | Tag=64 |
| 2 | `Label20` | `TLabel` | 'Name' | 9 | 16 | 28 | 13 | Tag=266 |
| 2 | `Label7` | `TLabel` | 'Fett%' | 205 | 69 | 26 | 13 |  |
| 2 | `Label10` | `TLabel` | 'Taille cm' | 203 | 97 | 42 | 13 |  |
| 2 | `Label12` | `TLabel` | 'Hüfte cm' | 203 | 124 | 43 | 13 |  |
| 2 | `weiblich` | `TRadioButton` | 'weiblich' | 8 | 147 | 59 | 17 | Tag=65, OnClick='oalterChange' |
| 2 | `maennlich` | `TRadioButton` | 'männlich' | 8 | 167 | 65 | 17 | Tag=66, OnClick='oalterChange' |
| 2 | `Edit1` | `TEdit` | '15' | 8 | 64 | 33 | 21 | OnChange='oalterChange' |
| 2 | `Edit2` | `TEdit` | '120' | 8 | 92 | 33 | 21 | OnChange='oalterChange' |
| 2 | `Edit3` | `TEdit` | '30' | 8 | 120 | 33 | 21 | OnChange='oalterChange' |
| 2 | `UpDown1` | `TUpDown` |  | 41 | 64 | 15 | 21 | Position=15, Min=15, Max=99 |
| 2 | `UpDown2` | `TUpDown` |  | 41 | 92 | 15 | 21 | Position=120, Min=120, Max=250 |
| 2 | `UpDown3` | `TUpDown` |  | 41 | 120 | 15 | 21 | Position=30, Min=30, Max=500 |
| 2 | `Edit4` | `TEdit` | '0' | 154 | 64 | 33 | 21 | OnChange='oalterChange' |
| 2 | `UpDown13` | `TUpDown` |  | 187 | 64 | 15 | 21 | Position=0, Min=0, Max=99 |
| 2 | `Edit5` | `TEdit` | '0' | 153 | 92 | 33 | 21 |  |
| 2 | `UpDown14` | `TUpDown` |  | 186 | 92 | 15 | 21 | Position=0, Min=0, Max=200 |
| 2 | `Edit6` | `TEdit` | '0' | 153 | 120 | 33 | 21 |  |
| 2 | `UpDown15` | `TUpDown` |  | 186 | 120 | 15 | 21 | Position=0, Min=0, Max=200 |
| 1 | `BitBtn1` | `TBitBtn` |  | 489 | 351 | 80 | 25 | Kind='bkOK', OnClick='BitBtn1Click' |
| 1 | `FileListBox1` | `TFileListBox` |  | 14 | 254 | 179 | 123 | Mask='*.rtf;*.txt' |
| 1 | `c_plan` | `TCheckBox` | 'mit Ernährungsplan' | 14 | 57 | 275 | 17 | Tag=150 |
| 1 | `c_gewicht` | `TCheckBox` | 'mit Beurteilung des Körpergewichts' | 14 | 101 | 275 | 17 | Tag=148 |
| 1 | `c_naehrstoffe` | `TCheckBox` | 'Beurteilung der Nährstoffzufuhr' | 14 | 123 | 283 | 17 | Tag=147 |
| 1 | `c_defizit` | `TCheckBox` | 'Lebensmittel zur Defizitdeckung' | 14 | 145 | 275 | 17 | Tag=149 |
| 1 | `RadioGroup1` | `TRadioGroup` | 'Art der Arbeit' | 312 | 232 | 257 | 97 | Tag=255 |
| 1 | `sehrleicht` | `TRadioButton` | 'sehr leicht' | 321 | 256 | 73 | 17 | Tag=262 |
| 1 | `leicht` | `TRadioButton` | 'leicht' | 321 | 278 | 65 | 17 | Tag=256 |
| 1 | `mittel` | `TRadioButton` | 'mittel' | 321 | 299 | 65 | 17 | Tag=257 |
| 1 | `schwer` | `TRadioButton` | 'schwer' | 411 | 256 | 65 | 17 | Tag=258 |
| 1 | `sehrschwer` | `TRadioButton` | 'sehr schwer' | 411 | 279 | 81 | 17 | Tag=263 |
| 1 | `BitBtn2` | `TBitBtn` |  | 401 | 351 | 80 | 25 | Kind='bkCancel', OnClick='BitBtn2Click' |
| 1 | `c_einleitung` | `TCheckBox` | 'mit Einleitungskommentar' | 14 | 35 | 267 | 17 |  |
| 1 | `BitBtn3` | `TBitBtn` |  | 313 | 351 | 80 | 25 | Kind='bkHelp' |
| 1 | `Name` | `TEdit` | 'Name' | 320 | 51 | 171 | 21 | MaxLength=23 |
| 1 | `diet1` | `TEdit` | '100' | 14 | 190 | 41 | 21 | OnChange='SpinEdit1Change' |
| 1 | `diet2` | `TEdit` | '100' | 85 | 190 | 41 | 21 | OnChange='SpinEdit1Change' |
| 1 | `UpDown4` | `TUpDown` |  | 55 | 190 | 16 | 21 | Position=100, Min=100, Max=10000 |
| 1 | `UpDown5` | `TUpDown` |  | 126 | 190 | 16 | 21 | Position=100, Min=100, Max=10000 |
| 1 | `c_analyse` | `TCheckBox` | 'mit Nährstoffanalyse' | 14 | 79 | 275 | 17 | Tag=150 |

#### C2: `TDIETAUSWAHL` (DFM form #6 dari 44)

- **Judul DFM verbatim:** `'Diäterstellung'` | Class `TDietauswahl` | Ukuran klien: `494x344` | BorderStyle `'bsDialog'`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text



 +1-----------------------------------------------------------------------------------------------+
 |                                                                                                |
 |                                                                                                |
 |                                                                                                |
 |                                                                                                |
 |  +4----------------------------------------------------------+                                 |
 |  |                                                           |                                 |
 |  +-----------------------------------------------------------+                                 |
 |  +5----------------------------------------------------------+                                 |
 |  |                                                           |                                 |
 |  +-----------------------------------------------------------+                                 |
 |  +6----------------------------------------------------------+                                 |
 |  |                                                           |                                 |
 |  +-----------------------------------------------------------+                                 |
 |  +7----------------------------------------------------------+                                 |
 |  |                                                           |                                 |
 |  +-----------------------------------------------------------+                                 |
 |                                                                                                |
 |  +8----------------------------------------------------------+                                 |
 |  |                                                           |                                 |
 |  +-----------------------------------------------------------+                                 |
 |  +9----------------------------------------------------------+                                 |
 |  |                                                           |                                 |
 |  +-----------------------------------------------------------+                                 |
 +------------------------------------------------------------------------------------------------+

  +12--------------------------------+       +11-------------+ +3--------------+ +2---------------+
  +----------------------------------+       |               | |               | |                |
  +10---------------------------------+      +---------------+ +---------------+ +----------------+
  |                                   |
  +-----------------------------------+
```

Legenda: 1=Bevel1; 2=OKBtn; 3=CancelBtn; 4=ComboBox1; 5=ComboBox2; 6=ComboBox3; 7=ComboBox4; 8=ComboBox5; 9=ComboBox6; 10=CheckBox2; 11=BitBtn1; 12=CheckBox1

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `Dietauswahl` | `TDietauswahl` | 'Diäterstellung' | 477 | 240 |  |  | ClientWidth=494, ClientHeight=344, Position='poScreenCenter', BorderStyle='bsDialog', Visible=True, OnActivate='FormActivate' |
| 1 | `Bevel1` | `TBevel` |  | 8 | 40 | 477 | 241 |  |
| 1 | `Label1` | `TLabel` |  | 330 | 85 | 4 | 16 |  |
| 1 | `Label2` | `TLabel` |  | 330 | 117 | 4 | 16 |  |
| 1 | `Label3` | `TLabel` |  | 330 | 149 | 4 | 16 |  |
| 1 | `Label4` | `TLabel` |  | 330 | 181 | 4 | 16 |  |
| 1 | `Label5` | `TLabel` |  | 330 | 217 | 4 | 16 |  |
| 1 | `Label6` | `TLabel` |  | 330 | 249 | 4 | 16 |  |
| 1 | `Label7` | `TLabel` | 'Bitte stellen Sie eine Diät zusammen' | 128 | 12 | 241 | 16 | Tag=94 |
| 1 | `Label8` | `TLabel` | 'Label8' | 20 | 54 | 44 | 16 |  |
| 1 | `OKBtn` | `TBitBtn` |  | 405 | 296 | 80 | 25 | Kind='bkOK', OnClick='OKBtnClick' |
| 1 | `CancelBtn` | `TBitBtn` |  | 315 | 296 | 80 | 25 | Kind='bkAbort', OnClick='CancelBtnClick' |
| 1 | `ComboBox1` | `TComboBox` |  | 20 | 82 | 300 | 21 |  |
| 1 | `ComboBox2` | `TComboBox` |  | 20 | 114 | 300 | 21 |  |
| 1 | `ComboBox3` | `TComboBox` |  | 20 | 146 | 300 | 21 |  |
| 1 | `ComboBox4` | `TComboBox` |  | 20 | 178 | 300 | 21 |  |
| 1 | `ComboBox5` | `TComboBox` |  | 20 | 214 | 300 | 21 |  |
| 1 | `ComboBox6` | `TComboBox` |  | 20 | 246 | 300 | 21 |  |
| 1 | `CheckBox2` | `TCheckBox` | 'Nährwertanalyse mit ausgeben' | 10 | 317 | 181 | 17 | Tag=95, OnClick='CheckBox2Click' |
| 1 | `BitBtn1` | `TBitBtn` |  | 225 | 296 | 80 | 25 | Kind='bkHelp' |
| 1 | `CheckBox1` | `TCheckBox` | 'mit Mahlzeitenbeschreibung' | 10 | 295 | 177 | 17 | OnClick='CheckBox1Click' |

#### C3: `TDIE_ZUORDNUNG` (DFM form #8 dari 44)

- **Judul DFM verbatim:** `'Diätzuordnung'` | Class `Tdie_zuordnung` | Ukuran klien: `740x544` | BorderStyle `'bsDialog'`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text

                               +6---------------------+                               +12---------+
                               |                      |                               |           |
 +4--------------------------+ |                      | +3---------------------------+| +14------+|
 |                           | |                      | |                            || +--------+|
 |                           | |                      | |                            || +15------+|
 |                           | |                      | |                            || +--------+|
 |                           | |                      | |                            || +13------+|
 +---------------------------+ |                      | |                            || |        ||
                               +----------------------+ +----------------------------++-+--------++
 +7-------------------------------------------+
 |                                            |+1-------------------------------------------+
 |                                            |+--------------------------------------------+
 |                                            |
 |                                            |
 |                                            |              +18-----------------------------------+
 |                                            |              |                                     |
 |                                            |              |                                     |
 |                                            |+8-----------+|                                     |
 |                                            || +9-------+ ||                                     |
 |                                            || |        | ||                                     |
 |                                            || +10------+ ||                                     |
 |                                            || |        | ||                                     |
 |                                            || +11------+ ||                                     |
 |                                            || |        | ||                                     |
 +--------------------------------------------+| +--------+ ||                                     |
                                               +------------++-------------------------------------+
 +2--------------------------------------------------------------+                     +16---------+
 |                                                               |                     +-----------+
 |                                                               |                     +5----------+
 |                                                               |                     +-----------+
 |                                                               |                     +17---------+
 +---------------------------------------------------------------+                     +-----------+

```

Legenda: 1=Edit1; 2=Memo1; 3=ListBox1; 4=FileListBox1; 5=BitBtn2; 6=RadioGroup1; 7=StringGrid1; 8=GroupBox2; 9=L_Hinzufuegen; 10=L_Loeschen; 11=L_Portion; 12=GroupBox1; 13=M_Loeschen; 14=M_Kopieren; 15=M_Einfuegen; 16=BitBtn3; 17=BitBtn1; 18=StringGrid2

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `die_zuordnung` | `Tdie_zuordnung` | 'Diätzuordnung' | 254 | 160 |  |  | ClientWidth=740, ClientHeight=544, Position='poScreenCenter', BorderStyle='bsDialog', BorderIcons=['biSystemMenu'], Visible=True, OnCreate='FormCreate', OnActivate='FormActivate' |
| 1 | `Label1` | `TLabel` | 'Bitte wählen Sie eine Diätform und ändern dann die gewünschte Mahlzeit' | 120 | 4 | 498 | 16 |  |
| 1 | `Label2` | `TLabel` | 'Diätform' | 8 | 30 | 39 | 13 |  |
| 1 | `Label9` | `TLabel` | 'Mahlzeitenbeschreibung' | 355 | 166 | 115 | 13 |  |
| 1 | `Label10` | `TLabel` | 'Zubereitungshinweis' | 8 | 424 | 97 | 13 |  |
| 1 | `Label11` | `TLabel` | 'Enthaltene Mahlzeiten' | 416 | 30 | 105 | 13 |  |
| 1 | `Label12` | `TLabel` | 'Bestandteile der Mahlzeit' | 8 | 155 | 118 | 13 |  |
| 1 | `Label3` | `TLabel` | 'Nährstoff' | 456 | 227 | 43 | 13 |  |
| 1 | `Label4` | `TLabel` | 'akt.' | 525 | 215 | 18 | 13 |  |
| 1 | `Label5` | `TLabel` | 'Mahlz.' | 519 | 227 | 31 | 13 |  |
| 1 | `Label6` | `TLabel` | 'alle Mahlzeiten' | 605 | 215 | 70 | 13 |  |
| 1 | `Label7` | `TLabel` | 'Mittel' | 574 | 227 | 25 | 13 |  |
| 1 | `Label8` | `TLabel` | 'Min' | 630 | 227 | 17 | 13 |  |
| 1 | `Label13` | `TLabel` | 'Max' | 680 | 227 | 20 | 13 |  |
| 1 | `Edit1` | `TEdit` |  | 355 | 186 | 329 | 21 |  |
| 1 | `Memo1` | `TMemo` |  | 8 | 444 | 473 | 83 | Lines.Strings=[99 empty items] |
| 1 | `ListBox1` | `TListBox` |  | 416 | 50 | 217 | 105 | OnClick='ListBox1Click' |
| 1 | `FileListBox1` | `TFileListBox` |  | 8 | 50 | 209 | 89 | OnClick='FileListBox1Click', Mask='*.die' |
| 1 | `BitBtn2` | `TBitBtn` |  | 651 | 470 | 85 | 25 | Kind='bkCancel', OnClick='BitBtn2Click' |
| 1 | `RadioGroup1` | `TRadioGroup` |  | 236 | 30 | 165 | 125 | OnClick='RadioGroup1Click', Items.Strings=['Frühstück', '1. Zwischenmahlzeit', 'Mittagessen', '2. Zwischenmahlzeit', 'Abendessen', 'Zwischendurch'] |
| 1 | `StringGrid1` | `TStringGrid` |  | 8 | 175 | 333 | 240 | ColCount=6, RowCount=25, Options=['goFixedVertLine', 'goFixedHorzLine', 'goVertLine', 'goHorzLine', 'goRangeSelect', 'goColSizing', 'goEditing'] |
| 1 | `GroupBox2` | `TGroupBox` | ' Lebensmittel ' | 355 | 293 | 89 | 125 |  |
| 2 | `L_Hinzufuegen` | `TButton` | 'Hinzufügen' | 11 | 22 | 70 | 25 | OnClick='L_HinzufuegenClick' |
| 2 | `L_Loeschen` | `TButton` | 'Löschen' | 11 | 56 | 70 | 25 | OnClick='L_LoeschenClick' |
| 2 | `L_Portion` | `TButton` | 'Portion' | 11 | 90 | 70 | 25 | OnClick='L_PortionClick' |
| 1 | `GroupBox1` | `TGroupBox` | ' Mahlzeit ' | 643 | 30 | 89 | 125 |  |
| 2 | `M_Loeschen` | `TButton` | 'Löschen' | 11 | 90 | 70 | 25 | OnClick='M_LoeschenClick' |
| 2 | `M_Kopieren` | `TButton` | 'Kopieren' | 11 | 22 | 70 | 25 | OnClick='M_KopierenClick' |
| 2 | `M_Einfuegen` | `TButton` | 'Einfügen' | 11 | 56 | 70 | 25 | OnClick='M_EinfuegenClick' |
| 1 | `BitBtn3` | `TBitBtn` |  | 651 | 438 | 85 | 25 | Kind='bkHelp' |
| 1 | `BitBtn1` | `TBitBtn` |  | 651 | 502 | 85 | 25 | Kind='bkOK', OnClick='BitBtn1Click' |
| 1 | `StringGrid2` | `TStringGrid` |  | 456 | 242 | 281 | 177 | RowCount=230, FixedRows=0, DefaultColWidth=51 |

#### C4: `TDIETAUTOMATISCH` (DFM form #7 dari 44)

- **Judul DFM verbatim:** `'Automatische Diäterstellung'` | Class `TDietautomatisch` | Ukuran klien: `411x332` | BorderStyle `'bsDialog'`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text
                                                       +1-----------------------------------------+
                                                       |                                          |
                                                       |  +2------------------------------------+ |
  +15------------+                                     |  |                                     | |
  |              |                                     |  +3--------------------------+---------+ |
  +--------------+                                     |  |                           |           |
                                                       |  +4--------------------------+           |
                                                       |  |                           |           |
                                                       |  +5--------------------------+           |
                                                       |  |                           |           |
  +18------------+                                     +--+---------------------------+-----------+
  |              |                                     +11---------------------+
  +--------------+                                     |                       |
                                                       +-----------------------+
                                                       +12--------------------------+
  +17----------------------------------------+         +----------------------------+
  |                                          |         +13-------------------------------+
  |                                          |         |                                 |
  +------------------------------------------+         +---------------------------------+
                                                       +14---------------------+
                                                       +-----------------------+
  +16-------------+
  |               |                                    +6-----------------------------------------+
  +---------------+                                    |                                          |
                                                       |  +7--------------------------+           |
                                                       |  |                           |           |
                                                       |  +8--------------------------+           |
  +20-----+21-+                                        |  |                           |           |
  |       |   |                                        +--+---------------------------+-----------+
  +-------+---+
                                   +19----------------+  +10----------------+  +9-----------------+
                                   |                  |  |                  |  |                  |
                                   +------------------+  +------------------+  +------------------+

```

Legenda: 1=GroupBox1; 2=RadioButton1; 3=RadioButton2; 4=RadioButton3; 5=RadioButton4; 6=GroupBox2; 7=RadioButton5; 8=RadioButton6; 9=OKBtn; 10=CancelBtn; 11=CheckBox1; 12=CheckBox2; 13=CheckBox3; 14=CheckBox4; 15=MaskEdit1; 16=MaskEdit3; 17=ComboBox1; 18=Edit1; 19=BitBtn1; 20=Edit2; 21=UpDown1

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `Dietautomatisch` | `TDietautomatisch` | 'Automatische Diäterstellung' | 241 | 129 |  |  | ClientWidth=411, ClientHeight=332, Position='poScreenCenter', BorderStyle='bsDialog', Visible=True, OnActivate='FormActivate' |
| 1 | `Label2` | `TLabel` | 'Energie der Diät' | 12 | 12 | 76 | 13 | Tag=98 |
| 1 | `Label3` | `TLabel` | 'Diabetes Broteinheiten' | 12 | 76 | 107 | 13 | Tag=99 |
| 1 | `Label4` | `TLabel` | 'Anderer Nährstoff' | 12 | 136 | 83 | 13 | Tag=100 |
| 1 | `Label5` | `TLabel` | 'Menge' | 12 | 192 | 33 | 13 | Tag=101 |
| 1 | `Label7` | `TLabel` | 'Zahl der zu erstellenden Pläne' | 12 | 248 | 143 | 13 | Tag=102 |
| 1 | `GroupBox1` | `TGroupBox` | 'Art der Diät' | 230 | 8 | 173 | 97 | Tag=103 |
| 2 | `RadioButton1` | `TRadioButton` | 'keine Einschränkungen' | 12 | 16 | 153 | 17 | Checked=True, Tag=104 |
| 2 | `RadioButton2` | `TRadioButton` | 'optimal' | 12 | 36 | 113 | 17 | Tag=105 |
| 2 | `RadioButton3` | `TRadioButton` | 'moderat' | 12 | 56 | 113 | 17 | Tag=106 |
| 2 | `RadioButton4` | `TRadioButton` | 'üblich' | 12 | 76 | 113 | 17 | Tag=107 |
| 1 | `GroupBox2` | `TGroupBox` | 'Ausgabe als' | 230 | 218 | 173 | 63 | Tag=112 |
| 2 | `RadioButton5` | `TRadioButton` | 'Tagespläne' | 12 | 20 | 113 | 17 | Checked=True, Tag=113 |
| 2 | `RadioButton6` | `TRadioButton` | 'Mahlzeiten' | 12 | 40 | 113 | 17 | Tag=114 |
| 1 | `OKBtn` | `TBitBtn` |  | 325 | 294 | 80 | 25 | Kind='bkOK', OnClick='OKBtnClick' |
| 1 | `CancelBtn` | `TBitBtn` |  | 235 | 294 | 80 | 25 | Kind='bkCancel', OnClick='CancelBtnClick' |
| 1 | `CheckBox1` | `TCheckBox` | 'Vegetarisch' | 230 | 114 | 97 | 17 | Tag=108 |
| 1 | `CheckBox2` | `TCheckBox` | 'Cholesterinarm' | 230 | 138 | 117 | 17 | Tag=109 |
| 1 | `CheckBox3` | `TCheckBox` | 'Tierisch Eiweißfrei' | 230 | 162 | 137 | 17 | Tag=110 |
| 1 | `CheckBox4` | `TCheckBox` | 'Glutenfrei' | 230 | 186 | 97 | 17 | Tag=111 |
| 1 | `MaskEdit1` | `TMaskEdit` | '2000' | 12 | 34 | 61 | 21 |  |
| 1 | `MaskEdit3` | `TMaskEdit` |  | 12 | 212 | 65 | 21 |  |
| 1 | `ComboBox1` | `TComboBox` |  | 12 | 156 | 173 | 21 |  |
| 1 | `Edit1` | `TEdit` |  | 12 | 98 | 61 | 21 | OnChange='Edit1Change' |
| 1 | `BitBtn1` | `TBitBtn` |  | 145 | 294 | 80 | 25 | Kind='bkHelp' |
| 1 | `Edit2` | `TEdit` | '1' | 12 | 271 | 33 | 21 |  |
| 1 | `UpDown1` | `TUpDown` |  | 45 | 271 | 15 | 21 | Position=1, Min=1, Max=7 |

#### C5: `TLP_FORM` (DFM form #29 dari 44)

- **Judul DFM verbatim:** `'Linear Programming'` | Class `TLP_form` | Ukuran klien: `710x510` | BorderStyle `'bsDialog'`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text




+4---------------------+                               +2------------------------------------------+
|                      | +5---------++6---------+      |                                           |
+----------------------+ +----------++----------+      |                                           |
+1----------------------------------------------------+|                                           |
|                                                     ||                                           |
|                                                     ||                                           |
|                                                     ||                                           |
|                                                     ||                                           |
|                                                     ||                                           |
|                                                     ||                                           |
|                                                     ||                                           |
|                                                     ||                                           |
|     +3-------------------------------------------+  ||                                           |
|     |                                            |  ||                                           |
|     |                                            |  ||                                           |
|     |                                            |  ||                                           |
|     |                                            |  ||                                           |
|     |                                            |  ||                                           |
|     |                                            |  ||                                           |
|     |                                            |  ||                                           |
|     +--------------------------------------------+  ||                                           |
|                                                     ||                                           |
+-----------------------------------------------------+|                                           |
+8-------------------+    +10-----------------+        |                                           |
|                    |    |                   |        |                                           |
+--------------------+    +-------------------+        |                                           |
                                                       +-------------------------------------------+

+12---------+             +13--------+           +7----------++9----------+11---------++14---------+
+-----------+             +----------+           +-----------++-----------+-----------++-----------+
```

Legenda: 1=StringGrid1; 2=StringGrid2; 3=StringGrid3; 4=ComboBox1; 5=RadioButton1; 6=RadioButton2; 7=BitBtn1; 8=FileListBox1; 9=BitBtn2; 10=FileListBox2; 11=Button2; 12=Button3; 13=Button4; 14=BitBtn3

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `LP_form` | `TLP_form` | 'Linear Programming' | 225 | 137 |  |  | ClientWidth=710, ClientHeight=510, Position='poScreenCenter', BorderStyle='bsDialog', BorderIcons=['biSystemMenu'], Visible=True, OnCreate='FormCreate', OnActivate='FormActivate' |
| 1 | `Label1` | `TLabel` | 'This function calculates the food amounts of the actual plan to get an optimized value for the selected nutrient by fullfilling the requirements.' | 4 | 3 | 654 | 13 | Tag=268 |
| 1 | `Label2` | `TLabel` | 'Please select the nutrient to be optimized, the optimization procedure, the minimum/maximum amount of each food and if necessary change the' | 4 | 18 | 673 | 13 | Tag=269 |
| 1 | `Label3` | `TLabel` | 'requirements. After clicking Calculate the data are saved and the optimal food amounts calculated and integrated into the actual plan.' | 4 | 32 | 627 | 13 | Tag=270 |
| 1 | `Label4` | `TLabel` | 'Nutrient to be optimized' | 6 | 58 | 111 | 13 | Tag=271 |
| 1 | `Label6` | `TLabel` |  | 7 | 459 | 3 | 13 |  |
| 1 | `Label7` | `TLabel` | 'Food constraints' | 7 | 399 | 78 | 13 |  |
| 1 | `Label8` | `TLabel` | 'Recommendations' | 186 | 399 | 88 | 13 |  |
| 1 | `Label9` | `TLabel` |  | 186 | 459 | 3 | 13 |  |
| 1 | `Label5` | `TLabel` | 'Method for optimization' | 184 | 58 | 109 | 13 | Tag=271 |
| 1 | `StringGrid1` | `TStringGrid` |  | 6 | 112 | 379 | 281 | ColCount=4, RowCount=250, Options=['goFixedVertLine', 'goFixedHorzLine', 'goVertLine', 'goHorzLine', 'goRangeSelect', 'goEditing'] |
| 1 | `StringGrid2` | `TStringGrid` |  | 395 | 72 | 308 | 385 | ColCount=4, RowCount=225, Options=['goFixedVertLine', 'goFixedHorzLine', 'goVertLine', 'goHorzLine', 'goRangeSelect', 'goEditing'] |
| 1 | `StringGrid3` | `TStringGrid` |  | 48 | 248 | 320 | 120 | Visible=False, ColCount=4, RowCount=15000, FixedCols=0, FixedRows=0 |
| 1 | `ComboBox1` | `TComboBox` | 'ComboBox1' | 6 | 74 | 161 | 21 | OnChange='ComboBox1Change' |
| 1 | `RadioButton1` | `TRadioButton` | 'minimize' | 184 | 76 | 76 | 17 | Checked=True, Tag=272 |
| 1 | `RadioButton2` | `TRadioButton` | 'maximize' | 264 | 76 | 81 | 17 | Tag=273 |
| 1 | `BitBtn1` | `TBitBtn` |  | 350 | 480 | 85 | 25 | Kind='bkHelp' |
| 1 | `FileListBox1` | `TFileListBox` |  | 7 | 416 | 146 | 33 | OnClick='FileListBox1Click', Mask='*.lpf' |
| 1 | `BitBtn2` | `TBitBtn` |  | 441 | 480 | 85 | 25 | Kind='bkClose', OnClick='BitBtn2Click' |
| 1 | `FileListBox2` | `TFileListBox` |  | 186 | 416 | 146 | 33 | OnClick='FileListBox1Click', Mask='*.lpr' |
| 1 | `Button2` | `TButton` | 'Chart' | 532 | 480 | 85 | 25 | OnClick='Button2Click' |
| 1 | `Button3` | `TButton` | 'Save as' | 7 | 480 | 82 | 25 | OnClick='Button3Click' |
| 1 | `Button4` | `TButton` | 'Save as' | 186 | 480 | 82 | 25 | OnClick='Button4Click' |
| 1 | `BitBtn3` | `TBitBtn` | 'Berechnen' | 622 | 480 | 85 | 25 | Kind='bkOK', OnClick='Button1Click' |
| 1 | `SaveDialog1` | `TSaveDialog` |  | 224 | 16 |  |  | Filter='\|*.lpf', DefaultExt='lpf' |
| 1 | `SaveDialog2` | `TSaveDialog` |  | 280 | 16 |  |  | DefaultExt='lpr' |

#### C6: `TCLIENTFORM` (DFM form #5 dari 44)

- **Judul DFM verbatim:** `'Patienten/Klientenverwaltung'` | Class `TClientform` | Ukuran klien: `967x620` | BorderStyle `bsSizeable (default)`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text
++4-------------+----------++9-------------+----------++75------++76-------------+
||              |+3------+ ||              | +8-----+ |+--------++---------------+
||              |+-------+ ||              | +------+ |+78------++77-------------+
||              ||       | ||              | |      | |+79------++---------------+
||              |+-------+ ||              | +------+ ||        ||               |
||              |          ||              |          |+80------++---------------+
||              |          ||              |          |+--------+
+48------------------------------------------------------------------------------++
+54---------------------------------+49--------++51-------------++50------------+||
|5+55-------------------+-----------|--------------------------------------------+|
| +56--------------+----+    +26+   |    +19--+     +20------------+            |||
| +----------------+--++22---+--+   |    +23-------------+---------+  +27-------+||
+-----------------------------------+    +---------------+            +---------+||
+57-----------------------------------------------------------------------------+||
|+58---------++59----------+60----------++61---------++62---------++63----------+||
|+-----------++------------+------------++-----------++-----------++------------+||
|+64---------++65----------+66----------++67---------++68---------++69----------+||
++-----------++------------+------------++-----------++-----------++------------+||
|+70----------------------------------------------------------------------------+||
||        +36-------------+         +37-------------+           +38------------+|||
|+71----------------++73----------------++72----------------+74----------------+|||
||        +---------||----+         +---||----------+       |   +--------------||||
||------------------||------------------||------------------|------------------||||
||                  ||                  ||                  |                  ||||
||3-----------------||------------------||------------------|------------------||||
||                  ||                  ||                  |                  ||||
+|------------------||------------------||------------------|------------------||+|
++------------------++------------------++------------------+------------------+| |
|+------------------------------------------------------------------------------+ |
+---------------------------------------------------------------------------------+




```

Legenda: 1=db_group; 2=db_entfernen; 3=db_neu; 4=FileListBox_db; 5=BitBtn2; 6=ds_group; 7=ds_entfernen; 8=ds_neu; 9=ListBox_ds; 10=ClipboardButton; 11=Panel1; 12=PageControl1; 13=Memo1; 14=GroupBox1; 15=ae1; 16=ae2; 17=ae3; 18=ae5; 19=ae7; 20=ae8; 21=ae9; 22=ae10; 23=ae11; 24=ae13; 25=ae14; 26=ae6; 27=ae12; 28=ae4; 29=GroupBox2; 30=sc1; 31=sc2; 32=sc3; 33=sc4; 34=sc5; 35=sc6; 36=sc7; 37=sc8; 38=sc9; 39=sc10; 40=sc11; 41=sc12; 42=StringGrid1; 43=Panel2; 44=sp_add; 45=sp_delete; 46=Grafik1; 47=Edit1; 48=Panel3; 49=Grafik2; 50=Button7; 51=GeheZu; 52=ae15; 53=StringGrid2; 54=GroupBox3; 55=CheckBox1; 56=CheckBox2; 57=GroupBox4; 58=se1; 59=se2; 60=se3; 61=se4; 62=se5; 63=se6; 64=se7; 65=se8; 66=se9; 67=se10; 68=se11; 69=se12; 70=GroupBox5; 71=sgas; 72=sga; 73=sgss; 74=sgv; 75=Report; 76=Abbrechen; 77=Speichern_Schliessen; 78=Serienbrief; 79=db_export; 80=Button1

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `Clientform` | `TClientform` | 'Patienten/Klientenverwaltung' | 313 | 222 | 967 | 620 | Position='poScreenCenter', BorderIcons=['biSystemMenu'], Visible=True, OnCreate='FormCreate', OnActivate='FormActivate' |
| 1 | `db_group` | `TGroupBox` | 'Datenbanken' | 4 | 0 | 259 | 137 |  |
| 2 | `db_entfernen` | `TButton` | 'Entfernen' | 167 | 52 | 75 | 25 | OnClick='db_entfernenClick' |
| 2 | `db_neu` | `TButton` | 'Neu' | 167 | 20 | 75 | 25 | OnClick='db_neuClick' |
| 2 | `FileListBox_db` | `TFileListBox` |  | 12 | 16 | 141 | 113 | OnClick='FileListBox_dbClick', Mask='*.kdb' |
| 1 | `BitBtn2` | `TBitBtn` |  | 635 | 70 | 153 | 25 | Kind='bkHelp' |
| 1 | `ds_group` | `TGroupBox` | 'Datensaetze' | 269 | 0 | 259 | 137 |  |
| 2 | `ds_entfernen` | `TButton` | 'Entfernen' | 168 | 52 | 75 | 25 | OnClick='ds_entfernenClick' |
| 2 | `ds_neu` | `TButton` | 'Neu' | 168 | 20 | 75 | 25 | OnClick='NeuClick' |
| 2 | `ListBox_ds` | `TListBox` |  | 8 | 16 | 141 | 113 | OnClick='ListBox_dsClick' |
| 1 | `ClipboardButton` | `TButton` | 'Clipboard' | 472 | 280 | 75 | 25 |  |
| 1 | `Panel1` | `TPanel` | 'Panel1' | 4 | 142 | 790 | 405 |  |
| 2 | `PageControl1` | `TPageControl` |  | 1 | 1 | 788 | 403 | Align='alClient' |
| 3 | `tss` | `TTabSheet` | 'Stammdaten' |  |  |  |  |  |
| 4 | `Label16` | `TLabel` | 'Anmerkungen' | 0 | 279 | 66 | 13 |  |
| 4 | `Memo1` | `TMemo` |  | 0 | 296 | 777 | 65 |  |
| 4 | `GroupBox1` | `TGroupBox` | 'Allgemein' | 0 | 0 | 777 | 129 |  |
| 5 | `al1` | `TLabel` | 'Name' | 12 | 19 | 28 | 13 |  |
| 5 | `al2` | `TLabel` | 'Vorname' | 228 | 19 | 42 | 13 |  |
| 5 | `al3` | `TLabel` | 'Titel' | 463 | 19 | 20 | 13 |  |
| 5 | `al5` | `TLabel` | 'Strasse' | 12 | 47 | 35 | 13 |  |
| 5 | `al8` | `TLabel` | 'Ort' | 471 | 47 | 14 | 13 |  |
| 5 | `al9` | `TLabel` | 'Tel.' | 12 | 75 | 18 | 13 |  |
| 5 | `al10` | `TLabel` | 'Fax' | 180 | 75 | 17 | 13 |  |
| 5 | `al11` | `TLabel` | 'E-Mail' | 356 | 75 | 29 | 13 |  |
| 5 | `al13` | `TLabel` | 'Größe' | 12 | 103 | 29 | 13 |  |
| 5 | `al14` | `TLabel` | 'Beruf' | 180 | 103 | 25 | 13 |  |
| 5 | `al7` | `TLabel` | 'PLZ' | 356 | 47 | 20 | 13 |  |
| 5 | `al12` | `TLabel` | 'Geburtsdatum' | 599 | 75 | 66 | 13 |  |
| 5 | `al6` | `TLabel` | 'Land' | 244 | 47 | 24 | 13 |  |
| 5 | `al4` | `TLabel` | 'Geschlecht' | 599 | 19 | 54 | 13 |  |
| 5 | `ae1` | `TEdit` |  | 66 | 16 | 151 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `ae2` | `TEdit` |  | 280 | 16 | 151 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `ae3` | `TEdit` |  | 498 | 16 | 49 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `ae5` | `TEdit` |  | 66 | 44 | 151 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `ae7` | `TEdit` |  | 400 | 44 | 47 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `ae8` | `TEdit` |  | 498 | 44 | 151 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `ae9` | `TEdit` |  | 66 | 72 | 87 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `ae10` | `TEdit` |  | 226 | 72 | 81 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `ae11` | `TEdit` |  | 400 | 72 | 151 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `ae13` | `TEdit` |  | 66 | 100 | 49 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `ae14` | `TEdit` |  | 226 | 100 | 151 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `ae6` | `TEdit` |  | 280 | 44 | 25 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `ae12` | `TEdit` |  | 674 | 72 | 95 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `ae4` | `TComboBox` |  | 680 | 16 | 50 | 21 | OnKeyPress='Edit1KeyPress', Items.Strings=['m', 'w'] |
| 4 | `GroupBox2` | `TGroupBox` | 'Spezifisch' | 0 | 136 | 777 | 137 |  |
| 5 | `ls1` | `TLabel` | 'ls1' | 12 | 19 | 13 | 13 |  |
| 5 | `ls2` | `TLabel` | 'ls2' | 274 | 19 | 13 | 13 |  |
| 5 | `ls3` | `TLabel` | 'ls3' | 534 | 19 | 13 | 13 |  |
| 5 | `ls4` | `TLabel` | 'ls4' | 12 | 47 | 13 | 13 |  |
| 5 | `ls5` | `TLabel` | 'ls5' | 274 | 47 | 13 | 13 |  |
| 5 | `ls6` | `TLabel` | 'ls6' | 534 | 47 | 13 | 13 |  |
| 5 | `ls7` | `TLabel` | 'ls7' | 12 | 75 | 13 | 13 |  |
| 5 | `ls8` | `TLabel` | 'ls8' | 274 | 75 | 13 | 13 |  |
| 5 | `ls9` | `TLabel` | 'ls9' | 534 | 75 | 13 | 13 |  |
| 5 | `ls10` | `TLabel` | 'ls10' | 12 | 103 | 19 | 13 |  |
| 5 | `ls11` | `TLabel` | 'ls11' | 274 | 103 | 19 | 13 |  |
| 5 | `ls12` | `TLabel` | 'ls12' | 534 | 103 | 19 | 13 |  |
| 5 | `sc1` | `TEdit` |  | 96 | 16 | 151 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `sc2` | `TEdit` |  | 352 | 16 | 151 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `sc3` | `TEdit` |  | 616 | 16 | 151 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `sc4` | `TEdit` |  | 96 | 44 | 151 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `sc5` | `TEdit` |  | 352 | 44 | 151 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `sc6` | `TEdit` |  | 616 | 44 | 151 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `sc7` | `TEdit` |  | 96 | 72 | 151 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `sc8` | `TEdit` |  | 352 | 72 | 151 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `sc9` | `TEdit` |  | 616 | 72 | 151 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `sc10` | `TEdit` |  | 96 | 100 | 151 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `sc11` | `TEdit` |  | 352 | 100 | 151 | 21 | OnKeyPress='Edit1KeyPress' |
| 5 | `sc12` | `TEdit` |  | 616 | 100 | 151 | 21 | OnKeyPress='Edit1KeyPress' |
| 3 | `tsv` | `TTabSheet` | 'Verlaufsdaten' |  |  |  |  |  |
| 4 | `StringGrid1` | `TStringGrid` |  | 0 | 32 | 780 | 313 | ColCount=255, RowCount=50, FixedCols=0, Options=['goFixedVertLine', 'goFixedHorzLine', 'goVertLine', 'goHorzLine', 'goRangeSelect', 'goColSizing', 'goEditing'] |
| 4 | `Panel2` | `TPanel` |  | 0 | 0 | 785 | 33 |  |
| 5 | `sp_add` | `TButton` | 'Spalte hinzufügen' | 664 | 4 | 115 | 25 | OnClick='sp_addClick' |
| 5 | `sp_delete` | `TButton` | 'Spalte löschen' | 552 | 4 | 105 | 25 | OnClick='sp_deleteClick' |
| 5 | `Grafik1` | `TButton` | 'Grafik' | 440 | 4 | 105 | 25 | OnClick='Grafik1Click' |
| 4 | `Edit1` | `TEdit` | 'Edit1' | 160 | 120 | 121 | 21 | Visible=False |
| 3 | `tse` | `TTabSheet` | 'Ernährungspläne' |  |  |  |  |  |
| 4 | `Panel3` | `TPanel` |  | 0 | 0 | 785 | 33 |  |
| 5 | `al15` | `TLabel` | 'Nährstoff-Vergleichsgruppe' | 6 | 8 | 128 | 13 |  |
| 5 | `Grafik2` | `TButton` | 'Grafik' | 352 | 4 | 105 | 25 | OnClick='Grafik1Click' |
| 5 | `Button7` | `TButton` | 'Ernährungsplan hinzufügen' | 624 | 4 | 153 | 25 | OnClick='Eplaene_addClick' |
| 5 | `GeheZu` | `TButton` | 'Gehe zu Ernährungsplan' | 464 | 4 | 153 | 25 | OnClick='GeheZuClick' |
| 5 | `ae15` | `TComboBox` | 'ae15' | 160 | 8 | 177 | 21 |  |
| 4 | `StringGrid2` | `TStringGrid` |  | 0 | 32 | 780 | 313 | ColCount=255, RowCount=50, FixedCols=0, DefaultColWidth=50, Options=['goFixedVertLine', 'goFixedHorzLine', 'goVertLine', 'goHorzLine', 'goRangeSelect', 'goColSizing', 'goEditing'] |
| 3 | `tso` | `TTabSheet` | 'Optionen' |  |  |  |  |  |
| 4 | `GroupBox3` | `TGroupBox` | 'Report' | 4 | 8 | 345 | 73 |  |
| 5 | `CheckBox1` | `TCheckBox` | 'Mit Auswertung der Ernaehrungsplaene' | 12 | 20 | 217 | 17 |  |
| 5 | `CheckBox2` | `TCheckBox` | 'mit Ausgabe der Lebensmittel' | 12 | 44 | 169 | 17 |  |
| 4 | `GroupBox4` | `TGroupBox` | 'Variablennamen für spezifische allgemeine Daten' | 4 | 96 | 772 | 89 |  |
| 5 | `se1` | `TEdit` |  | 4 | 24 | 121 | 21 |  |
| 5 | `se2` | `TEdit` |  | 132 | 24 | 121 | 21 |  |
| 5 | `se3` | `TEdit` |  | 260 | 24 | 121 | 21 |  |
| 5 | `se4` | `TEdit` |  | 388 | 24 | 121 | 21 |  |
| 5 | `se5` | `TEdit` |  | 516 | 24 | 121 | 21 |  |
| 5 | `se6` | `TEdit` |  | 644 | 24 | 121 | 21 |  |
| 5 | `se7` | `TEdit` |  | 4 | 55 | 121 | 21 |  |
| 5 | `se8` | `TEdit` |  | 132 | 55 | 121 | 21 |  |
| 5 | `se9` | `TEdit` |  | 260 | 55 | 121 | 21 |  |
| 5 | `se10` | `TEdit` |  | 388 | 55 | 121 | 21 |  |
| 5 | `se11` | `TEdit` |  | 516 | 55 | 121 | 21 |  |
| 5 | `se12` | `TEdit` |  | 644 | 55 | 121 | 21 |  |
| 4 | `GroupBox5` | `TGroupBox` | ' Textbausteine für ' | 8 | 192 | 769 | 177 |  |
| 5 | `Label1` | `TLabel` | 'Stammdaten Allgemein' | 6 | 16 | 107 | 13 |  |
| 5 | `Label3` | `TLabel` | 'Anmerkungen' | 386 | 16 | 66 | 13 |  |
| 5 | `Label2` | `TLabel` | 'Stammdaten Spezifisch' | 196 | 16 | 110 | 13 |  |
| 5 | `Label4` | `TLabel` | 'Verlaufsdaten' | 576 | 16 | 65 | 13 |  |
| 5 | `sgas` | `TStringGrid` |  | 6 | 32 | 184 | 137 | ColCount=1, RowCount=50, FixedCols=0, FixedRows=0, DefaultColWidth=600, Options=['goFixedVertLine', 'goFixedHorzLine', 'goVertLine', 'goHorzLine', 'goRangeSelect', 'goEditing'] |
| 5 | `sga` | `TStringGrid` |  | 386 | 32 | 184 | 137 | ColCount=1, RowCount=50, FixedCols=0, FixedRows=0, DefaultColWidth=600, Options=['goFixedVertLine', 'goFixedHorzLine', 'goVertLine', 'goHorzLine', 'goRangeSelect', 'goEditing'] |
| 5 | `sgss` | `TStringGrid` |  | 196 | 32 | 184 | 137 | ColCount=1, RowCount=50, FixedCols=0, FixedRows=0, DefaultColWidth=600, Options=['goFixedVertLine', 'goFixedHorzLine', 'goVertLine', 'goHorzLine', 'goRangeSelect', 'goEditing'] |
| 5 | `sgv` | `TStringGrid` |  | 576 | 32 | 184 | 137 | ColCount=1, RowCount=50, FixedCols=0, FixedRows=0, DefaultColWidth=600, Options=['goFixedVertLine', 'goFixedHorzLine', 'goVertLine', 'goHorzLine', 'goRangeSelect', 'goEditing'] |
| 1 | `Report` | `TButton` | 'Report' | 539 | 6 | 80 | 25 | OnClick='ReportClick' |
| 1 | `Abbrechen` | `TBitBtn` |  | 635 | 6 | 153 | 25 | Kind='bkAbort', OnClick='AbbrechenClick' |
| 1 | `Speichern_Schliessen` | `TBitBtn` | 'Speichern und S&chließen' | 635 | 38 | 153 | 25 | OnClick='Speichern_SchliessenClick' |
| 1 | `Serienbrief` | `TButton` | 'Serienbrief' | 539 | 38 | 80 | 25 | OnClick='SerienbriefClick' |
| 1 | `db_export` | `TButton` | 'Export' | 539 | 70 | 80 | 25 | OnClick='ExportClick' |
| 1 | `Button1` | `TButton` | 'Fragebogen' | 539 | 102 | 80 | 25 | OnClick='Button1Click' |
| 1 | `SaveDialog1` | `TSaveDialog` |  | 664 |  |  |  | Filter='database\|*.kdb', DefaultExt='kdb' |
| 1 | `PopupMenu1` | `TPopupMenu` |  | 337 | 151 |  |  |  |
| 1 | `PopupMenu2` | `TPopupMenu` |  | 385 | 151 |  |  |  |
| 1 | `PopupMenu3` | `TPopupMenu` |  | 428 | 150 |  |  |  |
| 1 | `PopupMenu4` | `TPopupMenu` |  | 468 | 150 |  |  |  |

#### C7: `TGRAFIK_DBFORM` (DFM form #23 dari 44)

- **Judul DFM verbatim:** `'Grafik'` | Class `TGrafik_dbform` | Ukuran klien: `606x366` | BorderStyle `'bsDialog'`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text

                                                                             +3----------------+
                                                                             |                 |
                                                                             +-----------------+

                                                                             +4----------------+
                                                                             |                 |
                                                                             +-----------------+

                                                                             +5----------------+
                                                                             |                 |
                                                                             +-----------------+
                                                                                +2-----------+
                                                                                |            |
                                                                                |            |
                                                                                +------------+
                                                                                +1-----------+
                                                                                |            |
                                                                                +------------+















```

Legenda: 1=BitBtn1; 2=Button1; 3=Titeltext; 4=yachsetext; 5=xachsetext

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `Grafik_dbform` | `TGrafik_dbform` | 'Grafik' | 302 | 244 |  |  | ClientWidth=606, ClientHeight=366, Position='poScreenCenter', BorderStyle='bsDialog', BorderIcons=['biSystemMenu'], Visible=True, OnCreate='FormCreate' |
| 1 | `Image` | `TImage` |  | 8 | 8 | 449 | 345 |  |
| 1 | `Label27` | `TLabel` | 'y-axis:' | 468 | 44 | 29 | 13 |  |
| 1 | `Label28` | `TLabel` | 'x-axis:' | 468 | 84 | 29 | 13 |  |
| 1 | `Label26` | `TLabel` | 'Titel:' | 468 | 4 | 23 | 13 |  |
| 1 | `BitBtn1` | `TBitBtn` |  | 487 | 178 | 80 | 25 | Kind='bkClose', OnClick='BitBtn1Click' |
| 1 | `Button1` | `TButton` | '&Clipboard' | 487 | 138 | 80 | 25 | OnClick='Button1Click' |
| 1 | `Titeltext` | `TEdit` |  | 468 | 20 | 113 | 21 | OnChange='BeschriftungChange' |
| 1 | `yachsetext` | `TEdit` |  | 468 | 60 | 113 | 21 | OnChange='BeschriftungChange' |
| 1 | `xachsetext` | `TEdit` |  | 468 | 100 | 113 | 21 | OnChange='BeschriftungChange' |

#### C8: `TEPLAENE_FORM` (DFM form #14 dari 44)

- **Judul DFM verbatim:** `(tanpa Caption)` | Class `Teplaene_form` | Ukuran klien: `504x259` | BorderStyle `'bsDialog'`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text

   +1--------------------------------------------------------------------------------------------+
   +2-------------------------------+                                                            |
   |                                | +4-------------------------------+    +5----------------+  |
   |                                | |                                |    |                 |  |
   +--------------------------------+ |                                |    |                 |  |
   +3-------------------------------+ |                                |    +-----------------+  |
   |                                | |                                |    +6----------------+  |
   |                                | |                                |    |                 |  |
   |                                | |                                |    |                 |  |
   |                                | |                                |    +-----------------+  |
   |                                | |                                |                         |
   |                                | |                                |                         |
   |                                | |                                |                         |
   |                                | |                                |                         |
   |                                | |                                |                         |
   |                                | |                                |                         |
   |                                | |                                |                         |
   |                                | |                                |                         |
   |                                | |                                |                         |
   |                                | |                                |                         |
   |                                | |                                |                         |
   |                                | |                                |                         |
   |                                | |                                |                         |
   |                                | |                                |                         |
   |                                | |                                |                         |
   |                                | |                                |                         |
   |                                | |                                |                         |
   |                                | |                                |                         |
   |                                | |                                |                         |
   +--------------------------------+ +--------------------------------+                         |
   |                                                                                             |
   +---------------------------------------------------------------------------------------------+

```

Legenda: 1=Eplaene; 2=DriveComboBox1; 3=DirectoryListBox1; 4=FileListBox1; 5=Eplaene_OK; 6=Eplaene_close

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `eplaene_form` | `Teplaene_form` |  | 329 | 299 |  |  | ClientWidth=504, ClientHeight=259, Position='poDesktopCenter', BorderStyle='bsDialog', BorderIcons=['biSystemMenu'], Visible=True, OnCreate='FormCreate' |
| 1 | `Eplaene` | `TGroupBox` | 'Ernährungspläne' | 16 | 8 | 473 | 241 |  |
| 2 | `DriveComboBox1` | `TDriveComboBox` |  | 2 | 14 | 167 | 19 |  |
| 2 | `DirectoryListBox1` | `TDirectoryListBox` |  | 2 | 40 | 167 | 185 |  |
| 2 | `FileListBox1` | `TFileListBox` |  | 178 | 16 | 167 | 209 | Mask='*.epl' |
| 2 | `Eplaene_OK` | `TBitBtn` |  | 368 | 16 | 91 | 25 | Kind='bkOK', OnClick='Eplaene_OKClick' |
| 2 | `Eplaene_close` | `TBitBtn` | 'S&chließen' | 368 | 48 | 91 | 25 | OnClick='Eplaene_closeClick' |

#### C9: `TSB_FORM` (DFM form #40 dari 44)

- **Judul DFM verbatim:** `(tanpa Caption)` | Class `TSB_form` | Ukuran klien: `507x255` | BorderStyle `'bsDialog'`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text




+1-------------------------------------++3-------------------------------------+  +7--------------+
|                                      ||                                      |  |               |
| +2----------------------------------+||+4----------------------------------+ |  |               |
| |                                   ||||                                   | |  +---------------+
| |                                   ||||                                   | |  +8--------------+
| |                                   ||||                                   | |  |               |
| |                                   ||||                                   | |  |               |
| |                                   ||||                                   | |  +---------------+
| |                                   ||||                                   | |  +5--------------+
| |                                   ||||                                   | |  |               |
| |                                   ||||                                   | |  |               |
| |                                   ||||                                   | |  |               |
| |                                   ||||                                   | |  +---------------+
| |                                   ||||                                   | |  +6--------------+
| |                                   ||||                                   | |  |               |
| |                                   ||||                                   | |  |               |
| |                                   ||||                                   | |  +---------------+
| |                                   ||||                                   | |
| |                                   ||||                                   | |
| |                                   ||||                                   | |
| |                                   ||||                                   | |
| |                                   ||||                                   | |
| |                                   ||||                                   | |
| |                                   ||||                                   | |
| |                                   ||||                                   | |
| |                                   ||||                                   | |
| |                                   ||||                                   | |
| +-----------------------------------+||+-----------------------------------+ |
+--------------------------------------++--------------------------------------+

```

Legenda: 1=sb_group; 2=FileListBox_sb; 3=ds_group; 4=ListBox_ds; 5=sb_neu; 6=sb_aendern; 7=Serienbrief_erstellen; 8=BitBtn1

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `SB_form` | `TSB_form` |  | 456 | 228 |  |  | ClientWidth=507, ClientHeight=255, Position='poScreenCenter', BorderStyle='bsDialog', BorderIcons=['biSystemMenu'], Visible=True, OnCreate='FormCreate' |
| 1 | `Label1` | `TLabel` | 'Bitte wählen Sie einen Serienbrief, einen oder mehrere Datensätze und klicken Sie dann auf Erstellen' | 15 | 8 | 476 | 13 |  |
| 1 | `sb_group` | `TGroupBox` | 'Serienbrief' | 4 | 30 | 197 | 217 |  |
| 2 | `FileListBox_sb` | `TFileListBox` |  | 8 | 15 | 183 | 194 | Mask='*.rtf' |
| 1 | `ds_group` | `TGroupBox` | 'Datensaetze' | 205 | 30 | 197 | 217 |  |
| 2 | `ListBox_ds` | `TListBox` |  | 6 | 16 | 183 | 193 |  |
| 1 | `sb_neu` | `TButton` | 'Neu' | 419 | 96 | 80 | 25 | OnClick='sb_neuClick' |
| 1 | `sb_aendern` | `TButton` | 'Aendern' | 419 | 129 | 80 | 25 | OnClick='sb_aendernClick' |
| 1 | `Serienbrief_erstellen` | `TBitBtn` | 'Erstellen' | 419 | 30 | 80 | 25 | Kind='bkOK', OnClick='Serienbrief_erstellenClick' |
| 1 | `BitBtn1` | `TBitBtn` |  | 419 | 63 | 80 | 25 | Kind='bkAbort', OnClick='BitBtn1Click' |

#### C10: `TSERIENBRIEF` (DFM form #42 dari 44)

- **Judul DFM verbatim:** `'Serienbrief'` | Class `TSerienbrief` | Ukuran klien: `442x320` | BorderStyle `bsSizeable (default)`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text



   +7------------------------------------------------------------+
   |                                                             |        +4----------------+
   |2-------------------------+       +3-------------------------|        |                 |
   |                          |       |                          |        +-----------------+
   |                          |       |                          |
   |                          |       |                          |        +6----------------+
   |                          |       |                          |        |                 |
   |                          |       |                          |        |                 |
   |                          |       |                          |        +-----------------+
   |                          |       |                          |        +9----------------+
   |                          |       |                          |        |                 |
   |                          |       |                          |        |                 |
   |                          |       |                          |        +-----------------+
   |                          |       |                          |
   |                          |       |                          |     +1---------------------+
   |                          |       |                          |     |                      |
   |                          |       |                          |     |                      |
   |                          |       |                          |     |  +5---------------+  |
   |                          |       |                          |     |  |                |  |
   |                          |       |                          |     |  +----------------+  |
   |                          |       |                          |     |                      |
   |                          |       |                          |     |  +8---------------+  |
   |                          |       |                          |     |  |                |  |
   |                          |       |                          |     |  |                |  |
   |                          |       |                          |     |  +----------------+  |
   |--------------------------+       +--------------------------|     +----------------------+
   +-------------------------------------------------------------+




```

Legenda: 1=GroupBox1; 2=FileListBox1; 3=FileListBox2; 4=BitBtn1; 5=BitBtn2; 6=BitBtn3; 7=ListBox1; 8=Button1; 9=BitBtn4

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `Serienbrief` | `TSerienbrief` | 'Serienbrief' | 256 | 134 | 442 | 320 | Position='poScreenCenter', Visible=True, OnActivate='FormActivate' |
| 1 | `Label1` | `TLabel` | 'Datenbanken' | 40 | 32 | 65 | 13 |  |
| 1 | `Label2` | `TLabel` | 'Serienbriefvorlage' | 184 | 32 | 85 | 13 |  |
| 1 | `Label3` | `TLabel` | 'Bitte wählen Sie eine Datenbank und die entsprechende Serienbriefvorlage' | 40 | 8 | 355 | 13 |  |
| 1 | `GroupBox1` | `TGroupBox` | 'Serienbrief' | 314 | 166 | 105 | 105 |  |
| 1 | `FileListBox1` | `TFileListBox` |  | 16 | 56 | 121 | 209 | Mask='*.db' |
| 1 | `FileListBox2` | `TFileListBox` |  | 168 | 56 | 121 | 209 | Mask='*.rtf' |
| 1 | `BitBtn1` | `TBitBtn` |  | 328 | 40 | 80 | 25 | Kind='bkOK', OnClick='BitBtn1Click' |
| 1 | `BitBtn2` | `TBitBtn` | '&Neu' | 330 | 190 | 75 | 25 | OnClick='BitBtn2Click' |
| 1 | `BitBtn3` | `TBitBtn` |  | 328 | 80 | 80 | 25 | Kind='bkCancel', OnClick='BitBtn3Click' |
| 1 | `ListBox1` | `TListBox` |  | 16 | 32 | 273 | 241 | Visible=False |
| 1 | `Button1` | `TButton` | '&Ändern' | 330 | 230 | 75 | 25 | OnClick='Button1Click' |
| 1 | `BitBtn4` | `TBitBtn` |  | 328 | 122 | 80 | 25 | Kind='bkHelp' |

#### C11: `TANTHRO_F` (DFM form #1 dari 44)

- **Judul DFM verbatim:** `'Emergency Nutrition Assessment'` | Class `TAnthro_f` | Ukuran klien: `856x623` | BorderStyle `bsSizeable (default)`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text
++95+92+93+94+91+7+36+38+-------------------------------------+60-+65---++61-++62-+63-++64-+------++
|+--+--+--+--+--+-+--+--+                     +--+            +---+-----++---++---+---++---+      ||
|+96--------------------------------------------------------------------------------------+--+    ||
|||                       +15------------++18--||-+49-|--+-||+44----+45----++46---+||+53-+|| |    ||
|+114--------------++120---------------------+---+154--------------------------+--+||+---+|| |    ||
||+119------------+||+121------------------+-|---+-----------------------------+----------+| |    ||
||+---------------+||+122------------------+2|-||+----+--+-----++---+---------------------+| |    ||
||+117------------+||+---------------------+-|---+123-----------+-+149---------------+----+|+|6----+
||+118------------+|+137---------------------+ |||+51-|--+||+---|-|--------------+  +|---+||||    ||
||+---------------+|| +4+                 || | |||+-+12+-++1+---|-+150--------------+|----||||    ||
||+---------------+||+139-------------------+|-++|--+12+--+1+---|-+151--------------+|----||||    ||
||+116------------+||+----------------------+|---|--|-||--|+|1--|-+-----------------+|----|+||    ||
|++---------------++++---------------------+-+   |  +12+  +1+103|-+------------------+  | ||+|-----+
|||----+                               +136--+   |  +--+  +-+   | |  | |             |  | |+7|-----+
|||8---+                               +-----+   |  +13+  +1+---|-+146--------------+|  | || |    ||
|||----+                                  ||     |  +13+  +1+   | +147--------------+|  | || |    ||
|||                                       ||     |  | ||  |||   | +148--------------+|  | || |    ||
|+134-++135-+                             ||     |  +--+  +-+   | +-----------------+|  | |+-|-----+
|||29-||+   |                             ||     +--------------+ +------------------+  | || |    ||
|+----++----+                             ||         +|7--||---------|-|------------------|| |    ||
|+140--------------------------------------+---------||---||---------|-|----+113-----+--+-|| |    ||
||+143------------------------------+------|--------------+|---------|-|----+144-----+----|| |    ||
||+---------------------------------+------|------------+--|---------+ |    |        |    || |    ||
||+-------+--------------------------------|------------+--|-----------|----+--------+----|| |    ||
||+142----++----------+|+89-------------+|-|---------+|----|-----------------------------+155----+||
||+-------+--+----+107--+90----+110-------+|--+111--++|----|-----------|----+----+-------||| |   |||
|+-----------------------------------------+--|-----|++----------------------------------||--+   |||
|++----------+----+-----+------+----------+---+-----+------------------------------------+156----+||
|                                                          |                             | |     |||
|                                                          |                             | |     |||
|                                                          |                             +-------+||
+----------------------------------------------------------+-------------------------------+------++


```

Legenda: 1=SpeedButton19; 2=Panel1; 3=PageControl1; 4=sc_a; 5=sc_b; 6=sc_c; 7=sc_d; 8=Panel2; 9=sm_a; 10=sm_b; 11=sm_c; 12=sm_d; 13=Panel3; 14=Edit17; 15=GroupBox14; 16=SamplingRandom; 17=SamplingCluster; 18=GroupBox15; 19=SpeedButton8; 20=SpeedButton11; 21=Edit19; 22=AssignCluster; 23=ClusterTable; 24=GroupBox16; 25=Edit14; 26=Edit16; 27=Edit15; 28=RandomNumberTable; 29=sm_p; 30=StringGrid6; 31=ReportEnumerators; 32=SpeedButton3; 33=SpeedButton1; 34=SpeedButton2; 35=SpeedButton4; 36=SpeedButton15; 37=SpeedButton5; 38=SpeedButton10; 39=Apaste; 40=GroupBox1; 41=GroupBox4; 42=Edit1; 43=GroupBox17; 44=NewData; 45=InsertRow; 46=deleteb; 47=GroupBox5; 48=DeleteVariable; 49=AddVariable; 50=Sort; 51=Filter; 52=GroupBox18; 53=Button6; 54=Button8; 55=Button3; 56=NCHS_button; 57=WHO_button; 58=Button4; 59=PlausibilityReport; 60=sexc; 61=Cluster; 62=ComboBox3; 63=edema; 64=DateTimePicker4; 65=DateTimePicker3; 66=SGSort1; 67=StringGridFilter; 68=PageControl2; 69=PG; 70=vsg; 71=Memo2; 72=SGSort2; 73=ClipboardButton; 74=GroupBox2; 75=GroupBox19; 76=RadioButton7; 77=RadioButton8; 78=RadioButton9; 79=Report; 80=GroupBox3; 81=RadioButton1; 82=RadioButton3; 83=RadioButton2; 84=RadioButton14; 85=BitBtn2; 86=TR; 87=GroupBox8; 88=excl_vv; 89=excl_pc; 90=excl_ne; 91=TransferMortExcel; 92=Zeile_einfuegen; 93=SpeedButton12; 94=SpeedButton6; 95=SpeedButton7; 96=Memo1; 97=Button14; 98=Mor; 99=m_a; 100=m_b; 101=m_c; 102=m_d; 103=Panel5; 104=StringGrid3; 105=StringGrid5; 106=Panel4; 107=Panel6; 108=m_e; 109=m_f; 110=Panel8; 111=Panel9; 112=Edit27; 113=ResetOptions; 114=GroupBox10; 115=a_ID; 116=a_HH; 117=a_cluster; 118=a_team; 119=a_surveyd; 120=GroupBox11; 121=RadioButton10; 122=RadioButton11; 123=GroupBox13; 124=Edit2; 125=Edit3; 126=Edit4; 127=Edit5; 128=Edit6; 129=Edit7; 130=Edit8; 131=Edit9; 132=Edit10; 133=Edit11; 134=Edit22; 135=Edit23; 136=Edit26; 137=GroupBox6; 138=p_d; 139=e_d; 140=GroupBox7; 141=RadioButton15; 142=RadioButton16; 143=CheckBox1; 144=SaveOption; 145=GroupBox9; 146=excl2_vv; 147=excl2_pc; 148=excl2_ne; 149=GroupBox12; 150=NCHS_Button2; 151=WHO_Button2; 152=zrl; 153=zrh; 154=zr; 155=SG6; 156=StringGrid1

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `Anthro_f` | `TAnthro_f` | 'Emergency Nutrition Assessment' | 233 | 108 | 856 | 623 | Position='poScreenCenter', Visible=True, OnCreate='FormCreate', OnActivate='FormActivate' |
| 1 | `SpeedButton19` | `TSpeedButton` |  | 398 | 2 | 25 | 25 | Hint='Hilfe' |
| 1 | `Panel1` | `TPanel` |  | 0 | 0 | 848 | 577 | Align='alClient' |
| 2 | `Label1` | `TLabel` | 'Mortality rate calculation' | 299 | 10 | 170 | 16 |  |
| 2 | `Label3` | `TLabel` | 'Total number persons reported dead in the selected families for the last 30 days  = n' | 346 | 42 | 393 | 13 |  |
| 2 | `Label4` | `TLabel` | 'Total number of persons alive in the these families = N' | 346 | 75 | 254 | 13 |  |
| 2 | `Label2` | `TLabel` | 'Crude mortality rate  CMR = (n/[((n+N)+N))/2]' | 299 | 110 | 212 | 13 |  |
| 2 | `Label5` | `TLabel` | 'Mortality rate = CMR * 10 000 / 30 days' | 299 | 141 | 187 | 13 |  |
| 2 | `PageControl1` | `TPageControl` |  | 5 | 5 | 838 | 567 | Align='alClient', OnChange='PageControl1Change' |
| 3 | `Planning` | `TTabSheet` | 'Planning' |  |  |  |  |  |
| 4 | `Label11` | `TLabel` | 'Sample size calculation' | 11 | 113 | 134 | 13 |  |
| 4 | `Label9` | `TLabel` | 'for a cross sectional anthropometric survey' | 16 | 131 | 245 | 13 |  |
| 4 | `Label14` | `TLabel` | 'for a mortality rate survey' | 16 | 309 | 145 | 13 |  |
| 4 | `Label16` | `TLabel` | 'Children below 5 years' | 80 | 157 | 106 | 13 |  |
| 4 | `Label17` | `TLabel` | 'Estimated prevalence %' | 80 | 181 | 113 | 13 |  |
| 4 | `Label18` | `TLabel` | '± desired precision %' | 80 | 205 | 99 | 13 |  |
| 4 | `Label19` | `TLabel` | 'Design effect' | 80 | 229 | 63 | 13 |  |
| 4 | `Label21` | `TLabel` | 'Estimated prevalence rate per 10000/day' | 80 | 359 | 196 | 13 |  |
| 4 | `Label22` | `TLabel` | '± desired precision %' | 80 | 383 | 99 | 13 |  |
| 4 | `Label23` | `TLabel` | 'Design effect' | 80 | 407 | 63 | 13 |  |
| 4 | `Label24` | `TLabel` | 'Recall period in days' | 80 | 431 | 98 | 13 |  |
| 4 | `Label26` | `TLabel` | 'Sample size calculation' | 11 | 291 | 134 | 13 |  |
| 4 | `Label41` | `TLabel` |  | 472 | 320 | 3 | 13 |  |
| 4 | `Label28` | `TLabel` | 'Planning Nutrition Survey' | 264 | 4 | 211 | 24 |  |
| 4 | `Label38` | `TLabel` | 'Name of Survey' | 11 | 56 | 91 | 13 |  |
| 4 | `Label66` | `TLabel` | 'Population size' | 80 | 335 | 71 | 13 |  |
| 4 | `Label20` | `TLabel` | 'Children to be included' | 80 | 259 | 108 | 13 |  |
| 4 | `Label25` | `TLabel` | 'Total population to be included' | 80 | 462 | 146 | 13 |  |
| 4 | `sc_a` | `TEdit` | '10000' | 16 | 153 | 55 | 21 | OnChange='sc_aChange', OnKeyPress='ve1KeyPress' |
| 4 | `sc_b` | `TEdit` | '20' | 16 | 177 | 40 | 21 | OnChange='sc_aChange', OnKeyPress='ve1KeyPress' |
| 4 | `sc_c` | `TEdit` | '5' | 16 | 201 | 40 | 21 | OnChange='sc_aChange', OnKeyPress='ve1KeyPress' |
| 4 | `sc_d` | `TEdit` | '2' | 16 | 225 | 40 | 21 | OnChange='sc_aChange', OnKeyPress='ve1KeyPress' |
| 4 | `Panel2` | `TPanel` |  | 16 | 255 | 40 | 25 |  |
| 4 | `sm_a` | `TEdit` | '2' | 16 | 355 | 40 | 21 | OnChange='sm_aChange', OnKeyPress='ve1KeyPress' |
| 4 | `sm_b` | `TEdit` | '1' | 16 | 379 | 40 | 21 | OnChange='sm_aChange', OnKeyPress='ve1KeyPress' |
| 4 | `sm_c` | `TEdit` | '2' | 16 | 403 | 40 | 21 | OnChange='sm_aChange', OnKeyPress='ve1KeyPress' |
| 4 | `sm_d` | `TEdit` | '90' | 16 | 427 | 40 | 21 | OnChange='sm_aChange', OnKeyPress='ve1KeyPress' |
| 4 | `Panel3` | `TPanel` |  | 16 | 457 | 40 | 25 |  |
| 4 | `Edit17` | `TEdit` |  | 11 | 78 | 177 | 21 |  |
| 4 | `GroupBox14` | `TGroupBox` | ' Sampling ' | 224 | 56 | 129 | 65 |  |
| 5 | `SamplingRandom` | `TRadioButton` | 'Random' | 8 | 20 | 80 | 17 | OnClick='SamplingRandomClick' |
| 5 | `SamplingCluster` | `TRadioButton` | 'Cluster' | 8 | 42 | 80 | 17 | OnClick='SamplingRandomClick' |
| 4 | `GroupBox15` | `TGroupBox` | ' Table for Cluster sampling ' | 362 | 56 | 407 | 321 |  |
| 5 | `Label52` | `TLabel` | 'Number of Cluster' | 156 | 25 | 84 | 13 |  |
| 5 | `SpeedButton8` | `TSpeedButton` |  | 8 | 21 | 25 | 25 | Hint='Paste data from the Clipboard', OnClick='SpeedButton8Click' |
| 5 | `SpeedButton11` | `TSpeedButton` |  | 33 | 21 | 25 | 25 | Hint='Transfer data to Excel', OnClick='SpeedButton11Click' |
| 5 | `Edit19` | `TEdit` | '30' | 105 | 21 | 40 | 21 |  |
| 5 | `AssignCluster` | `TButton` | 'Assign Cluster' | 287 | 19 | 107 | 25 | OnClick='AssignClusterClick' |
| 5 | `ClusterTable` | `TProfGrid` |  | 8 | 56 | 385 | 257 | ColCount=3, RowCount=5000, FixedCols=0, FixedRows=1, DefaultColWidth=64, DefaultRowHeight=20, OnKeyPress='ClusterTableKeyPress', Options=['pgoFixedVertLine', 'pgoFixedHorzLine', 'pgoVertLine', 'pgoHorzLine', 'pgoRangeSelect', 'pgoRowSizing', 'pgoColSizing', 'pgoEditing', 'pgoTabs', 'pgoDrawFocusRectangle', 'pgoMultiLineCells', 'pgoMultiSelect', 'pgoClearCellOnDel', 'pgoCut', 'pgoCopy', 'pgoPaste'] |
| 4 | `GroupBox16` | `TGroupBox` | ' Random Number Table ' | 362 | 389 | 409 | 81 |  |
| 5 | `Label43` | `TLabel` | 'Range from' | 15 | 20 | 55 | 13 |  |
| 5 | `Label40` | `TLabel` | 'to' | 95 | 20 | 9 | 13 |  |
| 5 | `Label42` | `TLabel` | 'Numbers' | 175 | 20 | 42 | 13 |  |
| 5 | `Edit14` | `TEdit` |  | 15 | 40 | 50 | 21 | OnKeyPress='ve1KeyPress' |
| 5 | `Edit16` | `TEdit` |  | 95 | 40 | 50 | 21 | OnKeyPress='ve1KeyPress' |
| 5 | `Edit15` | `TEdit` |  | 175 | 40 | 50 | 21 | OnKeyPress='ve1KeyPress' |
| 5 | `RandomNumberTable` | `TButton` | 'Generate Table' | 287 | 40 | 107 | 25 | OnClick='RandomNumberTableClick' |
| 4 | `sm_p` | `TEdit` | '10000' | 16 | 331 | 55 | 21 | OnChange='sm_aChange', OnKeyPress='ve1KeyPress' |
| 3 | `Training` | `TTabSheet` | 'Training' |  |  |  |  |  |
| 4 | `Label49` | `TLabel` | 'Evaluation of Enumerators' | 288 | 4 | 220 | 24 |  |
| 4 | `Label50` | `TLabel` | 'Please enter for the supervisor and all enumerators the traininng measurements (10 children measured twice for weight and height)' | 80 | 40 | 610 | 13 |  |
| 4 | `Label57` | `TLabel` | 'After entering the data press the report button to get an evaluation for each enumerator.' | 184 | 56 | 412 | 13 |  |
| 4 | `StringGrid6` | `TStringGrid` |  | 8 | 96 | 769 | 321 | ColCount=85, RowCount=12, FixedRows=2, OnKeyPress='StringGrid6KeyPress', Options=['goFixedVertLine', 'goFixedHorzLine', 'goVertLine', 'goHorzLine', 'goRangeSelect', 'goColSizing', 'goEditing'] |
| 4 | `ReportEnumerators` | `TButton` | 'Report' | 694 | 432 | 75 | 25 | OnClick='ReportEnumeratorsClick' |
| 3 | `General` | `TTabSheet` | 'Data Entry Anthropometry' |  |  |  |  |  |
| 4 | `l_headline_dataentry` | `TLabel` | 'Data Entry' | 296 | 4 | 85 | 24 |  |
| 4 | `SpeedButton3` | `TSpeedButton` |  | 5 | 2 | 25 | 25 | Hint='New survey', OnClick='NewSurvey1Click' |
| 4 | `SpeedButton1` | `TSpeedButton` |  | 30 | 2 | 25 | 25 | Hint='Open survey', OnClick='OpenSurvey1Click' |
| 4 | `SpeedButton2` | `TSpeedButton` |  | 55 | 2 | 25 | 25 | Enabled=False, Hint='Save survey', OnClick='SaveClick' |
| 4 | `SpeedButton4` | `TSpeedButton` |  | 105 | 2 | 25 | 25 | Hint='Transfer data to Excel', OnClick='CopytoExcel1Click' |
| 4 | `SpeedButton15` | `TSpeedButton` |  | 155 | 2 | 25 | 25 | Hint='Report Excel', OnClick='ReportClick' |
| 4 | `SpeedButton5` | `TSpeedButton` |  | 130 | 2 | 25 | 25 | Hint='Report Word', OnClick='SpeedButton5Click' |
| 4 | `SpeedButton10` | `TSpeedButton` |  | 180 | 2 | 25 | 25 | Visible=False, Enabled=False, Hint='Help' |
| 4 | `Apaste` | `TSpeedButton` |  | 80 | 2 | 25 | 25 | Hint='Paste data from the Clipboard', OnClick='ApasteClick' |
| 4 | `GroupBox1` | `TGroupBox` |  | 8 | 35 | 769 | 169 |  |
| 5 | `GroupBox4` | `TGroupBox` | 'Results - NCHS 1977 Reference ' | 7 | 12 | 385 | 149 |  |
| 6 | `l_weightage` | `TLabel` | 'Weight/Age' | 10 | 45 | 58 | 13 |  |
| 6 | `l_heightage` | `TLabel` | 'Height/Age' | 10 | 73 | 55 | 13 |  |
| 6 | `l_weightheight` | `TLabel` | 'Weight/Height' | 10 | 101 | 70 | 13 |  |
| 6 | `l_centile_values` | `TLabel` | '0        25         50        75        100' | 90 | 129 | 159 | 13 |  |
| 6 | `l_centile` | `TLabel` | 'Percentile' | 148 | 21 | 47 | 13 |  |
| 6 | `l_centile_wa` | `TLabel` | '  50.0' | 249 | 45 | 27 | 13 |  |
| 6 | `l_centile_ha` | `TLabel` | '  50.0' | 249 | 73 | 27 | 13 |  |
| 6 | `l_centile_wh` | `TLabel` | '  50.0' | 249 | 101 | 27 | 13 |  |
| 6 | `l_median` | `TLabel` | '% of Median' | 272 | 21 | 58 | 13 | Tag=216 |
| 6 | `l_zscore` | `TLabel` | 'Z-score' | 337 | 21 | 36 | 13 |  |
| 6 | `l_median_wa` | `TLabel` | '         ' | 292 | 45 | 27 | 13 |  |
| 6 | `l_median_ha` | `TLabel` | '         ' | 292 | 73 | 27 | 13 |  |
| 6 | `l_median_wh` | `TLabel` | '         ' | 292 | 101 | 27 | 13 |  |
| 6 | `l_zscore_wa` | `TLabel` | '         ' | 341 | 45 | 27 | 13 |  |
| 6 | `l_zscore_ha` | `TLabel` | '         ' | 341 | 73 | 27 | 13 |  |
| 6 | `l_zscore_wh` | `TLabel` | '         ' | 341 | 101 | 27 | 13 |  |
| 6 | `Image9` | `TImage` |  | 95 | 99 | 150 | 17 |  |
| 6 | `Image3` | `TImage` |  | 95 | 71 | 150 | 17 |  |
| 6 | `Image2` | `TImage` |  | 95 | 43 | 150 | 17 |  |
| 5 | `Edit1` | `TEdit` |  | 176 | 128 | 1 | 21 | Visible=False |
| 5 | `GroupBox17` | `TGroupBox` | 'Row/Data' | 508 | 12 | 193 | 47 |  |
| 6 | `NewData` | `TButton` | '&New' | 6 | 19 | 57 | 20 | OnClick='NewDataClick' |
| 6 | `InsertRow` | `TButton` | '&Insert' | 69 | 19 | 57 | 20 | OnClick='InsertRowClick' |
| 6 | `deleteb` | `TButton` | '&Delete' | 132 | 19 | 57 | 20 | OnClick='deletebClick' |
| 5 | `GroupBox5` | `TGroupBox` | 'Column/Variable' | 400 | 12 | 97 | 149 |  |
| 6 | `DeleteVariable` | `TButton` | 'Delete' | 20 | 47 | 57 | 20 | OnClick='DeleteVariableClick' |
| 6 | `AddVariable` | `TButton` | 'Add' | 20 | 19 | 57 | 20 | OnClick='AddVariableClick' |
| 6 | `Sort` | `TButton` | 'Sort' | 20 | 75 | 57 | 20 | OnClick='SortClick' |
| 6 | `Filter` | `TButton` | 'Filter' | 20 | 103 | 57 | 20 | OnClick='FilterClick' |
| 5 | `GroupBox18` | `TGroupBox` | 'Go To' | 711 | 12 | 50 | 101 |  |
| 6 | `Button6` | `TButton` | '<<' | 9 | 19 | 33 | 20 | OnClick='Button6Click' |
| 6 | `Button8` | `TButton` | '>>' | 9 | 47 | 33 | 20 | OnClick='Button8Click' |
| 6 | `Button3` | `TButton` | 'ID' | 9 | 75 | 33 | 20 | OnClick='Button3Click' |
| 5 | `NCHS_button` | `TRadioButton` | 'NCHS reference 1977' | 512 | 112 | 169 | 17 | OnClick='WHO_buttonClick' |
| 5 | `WHO_button` | `TRadioButton` | 'WHO standards 2005' | 512 | 136 | 161 | 17 | OnClick='WHO_buttonClick' |
| 5 | `Button4` | `TButton` | 'Disclaimer' | 688 | 133 | 75 | 20 | OnClick='Button4Click' |
| 5 | `PlausibilityReport` | `TButton` | 'Report Plausibility Check' | 512 | 75 | 129 | 20 | OnClick='Plausibility' |
| 4 | `sexc` | `TComboBox` |  | 528 | 8 | 33 | 21 | Visible=False, Items.Strings=['m', 'f'] |
| 4 | `Cluster` | `TComboBox` | 'Cluster' | 624 | 8 | 33 | 21 | Visible=False, Items.Strings=['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21', '22', '23', '24', '25', '26', '27', '28', '29', '30', '31', '32', '33', '34', '35', '36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46', '47', '48', '49', '50', '51', '52', '53', '54', '55', '56', '57', '58', '59', '60', '61', '62', '63', '64', '65', '66', '67', '68', '69', '70', '71', '72', '73', '74', '75', '76', '77', '78', '79', '80', '81', '82', '83', '84', '85', '86', '87', '88', '89', '90', '91', '92', '93', '94', '95', '96', '97', '98', '99'] |
| 4 | `ComboBox3` | `TComboBox` | 'ComboBox3' | 664 | 8 | 33 | 21 | Visible=False, Items.Strings=['1', '2', '3', '4', '5', '6', '7', '8', '9'] |
| 4 | `edema` | `TComboBox` | 'edema' | 704 | 8 | 33 | 21 | Visible=False, Items.Strings=['y', 'n', '', '', '', '', ''] |
| 4 | `DateTimePicker4` | `TDateTimePicker` |  | 744 | 8 | 34 | 21 | Visible=False, Kind='dtkDate', OnChange='DateTimePicker4Change' |
| 4 | `DateTimePicker3` | `TDateTimePicker` |  | 568 | 8 | 49 | 21 | Visible=False, Kind='dtkDate', OnChange='DateTimePicker3Change' |
| 4 | `SGSort1` | `TStringGrid` |  | 784 | 136 | 241 | 81 | Visible=False |
| 4 | `StringGridFilter` | `TStringGrid` |  | 456 | 352 | 320 | 120 | Visible=False |
| 4 | `PageControl2` | `TPageControl` |  | 8 | 203 | 601 | 287 | OnChange='PageControl2Change' |
| 5 | `TabSheet1` | `TTabSheet` | 'Data View' |  |  |  |  |  |
| 6 | `PG` | `TProfGrid` |  | 1 | 1 | 769 | 245 | ColCount=25, RowCount=20, FixedCols=1, FixedRows=1, DefaultColWidth=64, DefaultRowHeight=24, OnClick='sd_dayChange', OnKeyPress='PGKeyPress', Options=['pgoFixedVertLine', 'pgoFixedHorzLine', 'pgoVertLine', 'pgoHorzLine', 'pgoRowSizing', 'pgoColSizing', 'pgoEditing', 'pgoTabs', 'pgoDrawFocusRectangle', 'pgoMultiLineCells', 'pgoMultiSelect', 'pgoEnterThrough', 'pgoClearCellOnDel', 'pgoCut', 'pgoCopy', 'pgoPaste', 'pgoAddColsOnPaste', 'pgoAddRowsOnPaste'] |
| 5 | `TabSheet2` | `TTabSheet` | 'Variable View' |  |  |  |  |  |
| 6 | `vsg` | `TStringGrid` |  | 1 | 1 | 584 | 204 | ColCount=6, RowCount=255, FixedCols=0, DefaultColWidth=120, Options=['goFixedVertLine', 'goFixedHorzLine', 'goVertLine', 'goHorzLine', 'goRangeSelect', 'goEditing'] |
| 4 | `Memo2` | `TMemo` |  | 504 | 200 | 273 | 369 | Visible=False, OnClick='Memo2Click', Lines.Strings=['The WHO Child Growth Standards have been included ', 'on explicit permission by the World Health Organization. ', '© World Health Organization 2006. Users who want to ', 'reference these standards are advised to quote the ', 'following source: WHO Child Growth Standards: length ', '/height-for-age, weight-for-age, weight-for-length, ', 'weight-for-height and body mass index-for-age. Methods ', 'and development. Geneva, Switzerland: World Health ', 'Organization, 2006.', 'All reasonable precautions have been taken by the ', 'World Health Organization to verify the information ', 'contained in the Child Growth Standards. However, ', 'these standards are distributed without warranty of any ', 'kind, either express or implied. The responsibility for the ', 'interpretation and use of these child growth standards ', 'lies with the user. In no event shall the World Health ', 'Organization be liable for damages arising from their use. ', 'The World Health Organization shall not be liable for any ', 'damages incurred as a result of use of its data files.', 'This software incorporates the World Health ', 'Organization Child Growth Standards. © World Health ', 'Organization 2006. The process of their integration and ', 'validation is entirely the responsibility of the software ', 'owner(s). The World Health Organization has not verified ', 'the correctness of any results produced by this software ', 'and does not accept any responsibility for the outputs of ', 'analysis derived using this software. '] |
| 4 | `SGSort2` | `TStringGrid` |  | 781 | 240 | 241 | 81 | Visible=False |
| 3 | `Graphics` | `TTabSheet` | 'Results Anthropometry' |  |  |  |  |  |
| 4 | `l_diagram` | `TLabel` | 'Results Anthropometry' | 208 | 4 | 190 | 24 |  |
| 4 | `Image1` | `TImage` |  | 4 | 32 | 449 | 345 |  |
| 4 | `ClipboardButton` | `TButton` | 'Clipboard' | 353 | 393 | 100 | 25 | OnClick='ClipboardButtonClick' |
| 4 | `GroupBox2` | `TGroupBox` | 'Graphs' | 4 | 385 | 192 | 108 |  |
| 5 | `GroupBox19` | `TGroupBox` |  | 84 | 15 | 103 | 86 |  |
| 6 | `RadioButton7` | `TRadioButton` | 'Weight/Age' | 4 | 37 | 93 | 17 | OnClick='RadioButton3Click' |
| 6 | `RadioButton8` | `TRadioButton` | 'Height/Age' | 4 | 57 | 93 | 21 | OnClick='RadioButton3Click' |
| 6 | `RadioButton9` | `TRadioButton` | 'Weight/Height' | 4 | 10 | 93 | 25 | Checked=True, OnClick='RadioButton3Click' |
| 4 | `Report` | `TBitBtn` | 'Report Excel' | 353 | 463 | 100 | 25 | Default=True, ModalResult=1, OnClick='ReportClick' |
| 4 | `GroupBox3` | `TGroupBox` |  | 8 | 400 | 77 | 86 |  |
| 5 | `RadioButton1` | `TRadioButton` | 'Cluster' | 8 | 45 | 65 | 20 | OnClick='RadioButton3Click' |
| 5 | `RadioButton3` | `TRadioButton` | 'Sex' | 8 | 27 | 65 | 19 | OnClick='RadioButton3Click' |
| 5 | `RadioButton2` | `TRadioButton` | 'Age' | 8 | 63 | 65 | 21 | OnClick='RadioButton3Click' |
| 5 | `RadioButton14` | `TRadioButton` | 'All' | 8 | 9 | 65 | 17 | Checked=True, OnClick='RadioButton3Click' |
| 4 | `BitBtn2` | `TBitBtn` | 'Report Word' | 353 | 428 | 100 | 25 | Default=True, ModalResult=1, OnClick='SpeedButton5Click' |
| 4 | `TR` | `TMemo` |  | 462 | 32 | 331 | 449 | Lines.Strings=['Memo3'] |
| 4 | `GroupBox8` | `TGroupBox` | ' Exclusion of z-scores with ' | 200 | 385 | 146 | 108 |  |
| 5 | `excl_vv` | `TRadioButton` | 'Range Variable View' | 4 | 28 | 133 | 17 | OnClick='RadioButton3Click' |
| 5 | `excl_pc` | `TRadioButton` | 'Range Plausibility Check' | 4 | 52 | 138 | 17 | OnClick='RadioButton3Click' |
| 5 | `excl_ne` | `TRadioButton` | 'No exclusion' | 4 | 76 | 133 | 17 | OnClick='RadioButton3Click' |
| 3 | `Mortality` | `TTabSheet` | 'Data Entry Mortality' |  |  |  |  |  |
| 4 | `Label30` | `TLabel` | 'Data Entry Mortality' | 280 | 4 | 158 | 24 |  |
| 4 | `Label37` | `TLabel` |  | 0 | 40 | 3 | 13 |  |
| 4 | `Label45` | `TLabel` |  | 6 | 57 | 3 | 13 |  |
| 4 | `TransferMortExcel` | `TSpeedButton` |  | 110 | 2 | 25 | 25 | Hint='Transfer data to Excel', OnClick='TransferMortExcelClick' |
| 4 | `Zeile_einfuegen` | `TSpeedButton` |  | 35 | 2 | 25 | 25 | Hint='Insert Row', OnClick='Zeile_einfuegenClick' |
| 4 | `SpeedButton12` | `TSpeedButton` |  | 60 | 2 | 25 | 25 | Hint='Delete Row', OnClick='SpeedButton12Click' |
| 4 | `SpeedButton6` | `TSpeedButton` |  | 85 | 2 | 25 | 25 | Hint='Paste data from the Clipboard', OnClick='SpeedButton6Click' |
| 4 | `SpeedButton7` | `TSpeedButton` |  | 10 | 2 | 25 | 25 | Hint='Save survey', OnClick='SaveClick' |
| 4 | `Memo1` | `TMemo` |  | 10 | 42 | 762 | 49 | Lines.Strings=['Please enter for all households the cluster number, the number of the current household members, the number of children under 5, and for each group the ones ', 'who joined and left the household in the recall periold. In the last 3 columns enter the number of births, the number of all deaths and the number of children under ', '5 who died.'] |
| 4 | `Button14` | `TButton` | 'Take over of HH+Cluster numbers' | 584 | 97 | 188 | 25 | OnClick='Button14Click' |
| 4 | `Mor` | `TProfGrid` |  | 8 | 128 | 764 | 369 | ColCount=12, RowCount=10000, FixedCols=1, FixedRows=2, DefaultColWidth=67, DefaultRowHeight=24, OnKeyPress='MorKeyPress', Options=['pgoFixedVertLine', 'pgoFixedHorzLine', 'pgoVertLine', 'pgoHorzLine', 'pgoRangeSelect', 'pgoRowSizing', 'pgoColSizing', 'pgoEditing', 'pgoTabs', 'pgoDrawFocusRectangle', 'pgoMultiLineCells', 'pgoMultiSelect', 'pgoEnterThrough', 'pgoClearCellOnDel', 'pgoCut', 'pgoCopy', 'pgoPaste'] |
| 3 | `Results_Mortality` | `TTabSheet` | 'Results Mortality' |  |  |  |  |  |
| 4 | `Label44` | `TLabel` | 'Results Mortality' | 232 | 4 | 134 | 24 |  |
| 4 | `Label6` | `TLabel` | 'Random sampling' | 509 | 42 | 126 | 16 |  |
| 4 | `Label13` | `TLabel` | 'Number of recall days                                [a]' | 556 | 80 | 210 | 13 |  |
| 4 | `Label7` | `TLabel` | 'Number of deaths during recall period        [f]' | 556 | 200 | 209 | 13 |  |
| 4 | `Label8` | `TLabel` | 'Number of current HH residents                [b]' | 556 | 104 | 209 | 13 |  |
| 4 | `Label15` | `TLabel` | 'Number of births during recall                    [e]' | 556 | 176 | 209 | 13 |  |
| 4 | `Label10` | `TLabel` | 'Crude Death rate (95%CI) = 10 000/a*f/(b+f/2-e/2+d/2-c/2)' | 509 | 262 | 283 | 13 |  |
| 4 | `Label39` | `TLabel` | 'Cluster sampling' | 14 | 42 | 116 | 16 | OnClick='Label39Click' |
| 4 | `Label46` | `TLabel` | 'Crude Death rate (95%CI)' | 14 | 498 | 120 | 13 |  |
| 4 | `Label58` | `TLabel` | 'Design Effect' | 150 | 498 | 64 | 13 |  |
| 4 | `Label62` | `TLabel` | 'Number of people who left HH                  (d)' | 556 | 152 | 209 | 13 |  |
| 4 | `Label63` | `TLabel` | 'Number of people who joined HH              (c)' | 556 | 128 | 211 | 13 |  |
| 4 | `Label64` | `TLabel` | '0-5 Death Rate (95%CI)' | 262 | 498 | 112 | 13 |  |
| 4 | `Label65` | `TLabel` | 'Design Effect' | 392 | 498 | 64 | 13 |  |
| 4 | `Label12` | `TLabel` | 'Number of recall days' | 61 | 441 | 102 | 13 |  |
| 4 | `m_a` | `TEdit` | '90' | 509 | 76 | 40 | 21 | OnChange='m_bChange', OnKeyPress='ve1KeyPress' |
| 4 | `m_b` | `TEdit` |  | 509 | 196 | 40 | 21 | OnChange='m_bChange', OnKeyPress='ve1KeyPress' |
| 4 | `m_c` | `TEdit` |  | 509 | 100 | 40 | 21 | OnChange='m_bChange', OnKeyPress='ve1KeyPress' |
| 4 | `m_d` | `TEdit` | '0' | 509 | 172 | 40 | 21 | OnChange='m_bChange', OnKeyPress='ve1KeyPress' |
| 4 | `Panel5` | `TPanel` |  | 509 | 229 | 99 | 25 |  |
| 4 | `StringGrid3` | `TStringGrid` |  | 14 | 76 | 480 | 321 | ColCount=10, RowCount=501, FixedRows=2, DefaultColWidth=45, Options=['goFixedVertLine', 'goFixedHorzLine', 'goVertLine', 'goHorzLine', 'goRangeSelect', 'goColSizing', 'goEditing'] |
| 4 | `StringGrid5` | `TStringGrid` |  | 14 | 402 | 463 | 25 | ColCount=10, FixedCols=0, DefaultColWidth=45 |
| 4 | `Panel4` | `TPanel` |  | 14 | 470 | 99 | 25 |  |
| 4 | `Panel6` | `TPanel` |  | 150 | 470 | 51 | 25 |  |
| 4 | `m_e` | `TEdit` | '0' | 509 | 148 | 40 | 21 | OnChange='m_bChange', OnKeyPress='ve1KeyPress' |
| 4 | `m_f` | `TEdit` | '0' | 509 | 124 | 40 | 21 | OnChange='m_bChange', OnKeyPress='ve1KeyPress' |
| 4 | `Panel8` | `TPanel` |  | 262 | 470 | 99 | 25 |  |
| 4 | `Panel9` | `TPanel` |  | 392 | 470 | 51 | 25 |  |
| 4 | `Edit27` | `TEdit` | '90' | 14 | 438 | 40 | 21 | OnChange='Calculate_Mortality_Rate' |
| 3 | `Options` | `TTabSheet` | 'Options' |  |  |  |  |  |
| 4 | `l_optionsforanthropometric` | `TLabel` | 'Options' | 288 | 4 | 65 | 24 |  |
| 4 | `l_dataentry` | `TLabel` | 'Data Entry:' | 8 | 46 | 65 | 13 |  |
| 4 | `Label29` | `TLabel` | 'Report (Textbox and Word Report):' | 415 | 46 | 201 | 13 |  |
| 4 | `Label31` | `TLabel` | 'Plausibility Check:' | 8 | 275 | 105 | 13 |  |
| 4 | `Label54` | `TLabel` | 'Check of z-scores for plausibility report (from the mean)' | 8 | 305 | 256 | 13 |  |
| 4 | `Label56` | `TLabel` | 'Automatic subtraction of the following weight for clothes in gram' | 16 | 245 | 299 | 13 |  |
| 4 | `Label27` | `TLabel` | 'to' | 471 | 104 | 9 | 13 |  |
| 4 | `Label51` | `TLabel` | 'months' | 544 | 104 | 34 | 13 |  |
| 4 | `ResetOptions` | `TButton` | 'Reset' | 651 | 363 | 75 | 25 | OnClick='ResetOptionsClick' |
| 4 | `GroupBox10` | `TGroupBox` | ' Automatic fill out of ' | 8 | 76 | 153 | 153 |  |
| 5 | `a_ID` | `TCheckBox` | 'ID' | 8 | 98 | 137 | 17 | Checked=True, State='cbChecked' |
| 5 | `a_HH` | `TCheckBox` | 'Household No.' | 8 | 123 | 137 | 17 | Checked=True, State='cbChecked' |
| 5 | `a_cluster` | `TCheckBox` | 'Cluster' | 8 | 48 | 137 | 17 | Checked=True, State='cbChecked' |
| 5 | `a_team` | `TCheckBox` | 'Team No.' | 8 | 73 | 137 | 17 | Checked=True, State='cbChecked' |
| 5 | `a_surveyd` | `TCheckBox` | 'Survey date' | 8 | 23 | 137 | 17 | Checked=True, State='cbChecked' |
| 4 | `GroupBox11` | `TGroupBox` | ' Entering of age mainly ' | 168 | 76 | 217 | 73 |  |
| 5 | `RadioButton10` | `TRadioButton` | 'with birthday' | 8 | 23 | 193 | 17 | Checked=True |
| 5 | `RadioButton11` | `TRadioButton` | 'with months' | 8 | 47 | 193 | 17 |  |
| 4 | `GroupBox13` | `TGroupBox` | ' Age groupes (months) ' | 415 | 140 | 134 | 185 |  |
| 5 | `Label32` | `TLabel` | '_' | 61 | 26 | 6 | 13 |  |
| 5 | `Label33` | `TLabel` | '_' | 61 | 56 | 6 | 13 |  |
| 5 | `Label34` | `TLabel` | '_' | 61 | 86 | 6 | 13 |  |
| 5 | `Label35` | `TLabel` | '_' | 61 | 116 | 6 | 13 |  |
| 5 | `Label36` | `TLabel` | '_' | 61 | 146 | 6 | 13 |  |
| 5 | `Edit2` | `TEdit` | '6' | 29 | 26 | 25 | 21 |  |
| 5 | `Edit3` | `TEdit` | '17' | 77 | 26 | 25 | 21 | Enabled=False |
| 5 | `Edit4` | `TEdit` | '18' | 29 | 56 | 25 | 21 | OnChange='Edit24Change' |
| 5 | `Edit5` | `TEdit` | '29' | 77 | 56 | 25 | 21 | Enabled=False |
| 5 | `Edit6` | `TEdit` | '30' | 29 | 86 | 25 | 21 | OnChange='Edit24Change' |
| 5 | `Edit7` | `TEdit` | '41' | 77 | 86 | 25 | 21 | Enabled=False |
| 5 | `Edit8` | `TEdit` | '42' | 29 | 116 | 25 | 21 | OnChange='Edit24Change' |
| 5 | `Edit9` | `TEdit` | '53' | 77 | 116 | 25 | 21 | Enabled=False |
| 5 | `Edit10` | `TEdit` | '54' | 29 | 146 | 25 | 21 | OnChange='Edit24Change' |
| 5 | `Edit11` | `TEdit` | '59' | 77 | 146 | 25 | 21 |  |
| 4 | `Edit22` | `TEdit` | '-3' | 8 | 324 | 41 | 21 |  |
| 4 | `Edit23` | `TEdit` | '3' | 63 | 324 | 41 | 21 |  |
| 4 | `Edit26` | `TEdit` | '0' | 336 | 240 | 49 | 21 |  |
| 4 | `GroupBox6` | `TGroupBox` | 'Entering of Data' | 168 | 156 | 217 | 73 |  |
| 5 | `p_d` | `TRadioButton` | 'with Pull Down Editors' | 8 | 47 | 193 | 17 |  |
| 5 | `e_d` | `TRadioButton` | 'directly as 1.1.99, 10199 or 010199' | 8 | 23 | 201 | 17 | Checked=True |
| 4 | `GroupBox7` | `TGroupBox` | 'Correction of Edema' | 8 | 368 | 361 | 108 | Enabled=False |
| 5 | `Label47` | `TLabel` | 'weight * [1.0000, 0.9640]' | 88 | 48 | 119 | 13 | Enabled=False |
| 5 | `Label48` | `TLabel` | 'weight * [1.0000, 0.9732, 0.9569, 0.9162]' | 88 | 76 | 197 | 13 | Enabled=False |
| 5 | `RadioButton15` | `TRadioButton` | 'n/y' | 8 | 48 | 65 | 17 | Enabled=False |
| 5 | `RadioButton16` | `TRadioButton` | '0,1,2,3' | 8 | 76 | 65 | 17 | Enabled=False |
| 5 | `CheckBox1` | `TCheckBox` | 'Automatic correction of weight for edema' | 8 | 21 | 289 | 17 | Enabled=False |
| 4 | `SaveOption` | `TBitBtn` | 'Save' | 651 | 396 | 75 | 25 | Kind='bkOK', OnClick='SaveOptionsClick' |
| 4 | `GroupBox9` | `TGroupBox` | ' Exclusion of z-scores with ' | 564 | 233 | 161 | 93 |  |
| 5 | `excl2_vv` | `TRadioButton` | 'Range Variable View' | 4 | 20 | 149 | 17 | OnClick='RadioButton3Click' |
| 5 | `excl2_pc` | `TRadioButton` | 'Range Plausibility Check' | 4 | 44 | 149 | 17 | OnClick='RadioButton3Click' |
| 5 | `excl2_ne` | `TRadioButton` | 'No exclusion' | 4 | 68 | 149 | 17 | OnClick='RadioButton3Click' |
| 4 | `GroupBox12` | `TGroupBox` | 'GroupBox12' | 564 | 140 | 161 | 81 |  |
| 5 | `NCHS_Button2` | `TRadioButton` | 'NCHS reference 1977' | 4 | 24 | 149 | 17 | OnClick='WHO_buttonClick' |
| 5 | `WHO_Button2` | `TRadioButton` | 'WHO standards 2005' | 4 | 48 | 149 | 17 | OnClick='WHO_buttonClick' |
| 4 | `zrl` | `TEdit` | '6' | 415 | 100 | 50 | 21 |  |
| 4 | `zrh` | `TEdit` | '59' | 488 | 100 | 49 | 21 |  |
| 4 | `zr` | `TCheckBox` | 'Analyzing children only for' | 416 | 76 | 257 | 17 |  |
| 1 | `SG6` | `TStringGrid` |  | 768 | 456 | 65 | 49 | Visible=False |
| 1 | `StringGrid1` | `TStringGrid` |  | 768 | 512 | 65 | 49 | Visible=False |
| 1 | `MainMenu1` | `TMainMenu` |  | 656 | 65528 |  |  |  |
| 2 | `Files1` | `TMenuItem` | '&Files' |  |  |  |  |  |
| 3 | `Saveas1` | `TMenuItem` | 'Save as' |  |  |  |  | OnClick='Saveas1Click' |
| 3 | `N8` | `TMenuItem` | '-' |  |  |  |  |  |
| 3 | `Import` | `TMenuItem` | 'Import EPI Info File' |  |  |  |  | OnClick='ImportClick' |
| 3 | `N1` | `TMenuItem` | '-' |  |  |  |  |  |
| 3 | `Exit1` | `TMenuItem` | 'Exit' |  |  |  |  | OnClick='Exit1Click' |
| 3 | `N3` | `TMenuItem` | '-' |  |  |  |  |  |
| 3 | `N4` | `TMenuItem` | ' &1' |  |  |  |  | OnClick='N4Click' |
| 3 | `N5` | `TMenuItem` | ' &2' |  |  |  |  | OnClick='N4Click' |
| 3 | `N6` | `TMenuItem` | ' &3' |  |  |  |  | OnClick='N4Click' |
| 3 | `N7` | `TMenuItem` | ' &4' |  |  |  |  | OnClick='N4Click' |
| 2 | `Extras1` | `TMenuItem` | 'E&xtras' |  |  |  |  |  |
| 3 | `Questionaireforanthropometricsurvey1` | `TMenuItem` | 'Form for anthropometric survey' |  |  |  |  | OnClick='Questionaireforanthropometricsurvey1Click' |
| 3 | `Questionaireformortalityratesurvey1` | `TMenuItem` | 'Form for mortality rate survey' |  |  |  |  |  |
| 4 | `SMARTStandardform1` | `TMenuItem` | 'SMART Standard form' |  |  |  |  | OnClick='Questionaireforanthropometricsurvey1Click' |
| 4 | `Simpleformonesheetcluster1` | `TMenuItem` | 'Simple form (one sheet/cluster)' |  |  |  |  | OnClick='Questionaireforanthropometricsurvey1Click' |
| 3 | `CopytoExcel1` | `TMenuItem` | 'Copy Data to Excel' |  |  |  |  | OnClick='CopytoExcel1Click' |
| 3 | `PlausibilityCheck1` | `TMenuItem` | 'Plausibility Check' |  |  |  |  | OnClick='Plausibility' |
| 3 | `doubleentry` | `TMenuItem` | 'Check of Double Entry' |  |  |  |  | OnClick='doubleentryClick' |
| 3 | `ReportinWord1` | `TMenuItem` | 'Report in Word' |  |  |  |  | OnClick='SpeedButton5Click' |
| 3 | `ReportinExcel1` | `TMenuItem` | 'Report in Excel' |  |  |  |  | OnClick='ReportClick' |
| 3 | `Mergingofsurveys1` | `TMenuItem` | 'Merge surveys' |  |  |  |  | OnClick='Mergingofsurveys1Click' |
| 1 | `OpenDialog1` | `TOpenDialog` |  | 688 | 65528 |  |  | Filter='Surveydata\|*.as\|Textfiles\|*.txt' |
| 1 | `SaveDialog1` | `TSaveDialog` |  | 720 | 65528 |  |  | Filter='Surveydata\|*.as' |
| 1 | `OpenDialog2` | `TOpenDialog` |  | 752 | 65528 |  |  | Filter='EPI-Info-6, DBase\|*.rec;*.dbf' |

#### C12: `TSORT_FORM` (DFM form #43 dari 44)

- **Judul DFM verbatim:** `'Sort'` | Class `TSort_Form` | Ukuran klien: `508x200` | BorderStyle `'bsDialog'`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text

















    +1---------------------------+
    |                            |
    |                            |                                            +4----------------+
    |                            |                                            |                 |
    +----------------------------+                                            |                 |
                                                                              |                 |
                                                                              +-----------------+

                                                                              +2----------------+
                                                                              |                 |
    +3---------------------------+                                            |                 |
    |                            |                                            |                 |
    |                            |                                            |                 |
    +----------------------------+                                            +-----------------+



```

Legenda: 1=ComboBox1; 2=BitBtn1; 3=ComboBox2; 4=BitBtn2

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `Sort_Form` | `TSort_Form` | 'Sort' | 365 | 213 |  |  | ClientWidth=508, ClientHeight=200, Position='poScreenCenter', BorderStyle='bsDialog', BorderIcons=['biSystemMenu'], Visible=True, OnCreate='FormCreate' |
| 1 | `FV` | `TLabel` | 'First variable to sort' | 24 | 80 | 91 | 13 |  |
| 1 | `Label3` | `TLabel` | 'Please select the variables which should be sorted' | 40 | 16 | 404 | 20 |  |
| 1 | `SV` | `TLabel` | 'Second variable to sort' | 24 | 136 | 109 | 13 |  |
| 1 | `Label1` | `TLabel` | '(to undo the sorting please save first the file with another name)' | 64 | 40 | 368 | 16 |  |
| 1 | `ComboBox1` | `TComboBox` |  | 24 | 103 | 145 | 21 |  |
| 1 | `BitBtn1` | `TBitBtn` |  | 400 | 152 | 89 | 25 | Kind='bkOK', OnClick='BitBtn1Click' |
| 1 | `ComboBox2` | `TComboBox` |  | 24 | 159 | 145 | 21 |  |
| 1 | `BitBtn2` | `TBitBtn` |  | 400 | 112 | 89 | 25 | Kind='bkCancel', OnClick='BitBtn2Click' |

#### C13: `TFILTER_FORM` (DFM form #15 dari 44)

- **Judul DFM verbatim:** `'Filter'` | Class `TFilter_Form` | Ukuran klien: `636x224` | BorderStyle `'bsDialog'`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text











   +1---------------------+     +2-+ +6------+ +7------+ +8------+
   |                      |     |  | |       | |       | |       |
   |                      |     |  | |       | |       | |       |
   |                      |     |  | |       | |       | |       |
   +----------------------+     +--+ +-------+ +-------+ +-------+
                                +3-+ +9------+
                                |  | |       |
                                |  | |       |
                                +--+ |       |
                                     +-------+                                     +15-----------+
                                +4-+ +10-----+                                     |             |
                                |  | |       |                                     |             |
                                |  | |       |                                     |             |
                                +--+ +-------+                                     +-------------+

                                +5-+ +11-----+ +12-----+ +13-----+                 +14-----------+
                                |  | |       | |       | |       |                 |             |
                                |  | |       | |       | |       |                 |             |
                                +--+ +-------+ +-------+ +-------+                 |             |
                                                                                   +-------------+



```

Legenda: 1=ComboBox1; 2=Button1; 3=Button2; 4=Button3; 5=Button4; 6=g1; 7=g2; 8=g3; 9=gr; 10=kl; 11=u1; 12=u2; 13=u3; 14=BitBtn1; 15=Button5

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `Filter_Form` | `TFilter_Form` | 'Filter' | 365 | 213 |  |  | ClientWidth=636, ClientHeight=224, Position='poScreenCenter', BorderStyle='bsDialog', BorderIcons=['biSystemMenu'], Visible=True, OnActivate='FormActivate' |
| 1 | `Label1` | `TLabel` | 'Variable' | 24 | 56 | 38 | 13 |  |
| 1 | `Label2` | `TLabel` | 'Condition' | 208 | 56 | 44 | 13 |  |
| 1 | `Label3` | `TLabel` | 'Please define the filter for selecting cases in the current database' | 56 | 16 | 530 | 20 |  |
| 1 | `ComboBox1` | `TComboBox` | 'ComboBox1' | 24 | 79 | 145 | 21 |  |
| 1 | `Button1` | `TButton` | '=' | 208 | 79 | 20 | 20 |  |
| 1 | `Button2` | `TButton` | '>=' | 208 | 111 | 20 | 20 |  |
| 1 | `Button3` | `TButton` | '<=' | 208 | 143 | 20 | 20 |  |
| 1 | `Button4` | `TButton` | '<>' | 208 | 175 | 20 | 20 |  |
| 1 | `g1` | `TEdit` |  | 240 | 79 | 49 | 21 |  |
| 1 | `g2` | `TEdit` |  | 304 | 79 | 49 | 21 |  |
| 1 | `g3` | `TEdit` |  | 368 | 79 | 49 | 21 |  |
| 1 | `gr` | `TEdit` |  | 240 | 111 | 49 | 21 |  |
| 1 | `kl` | `TEdit` |  | 240 | 143 | 49 | 21 |  |
| 1 | `u1` | `TEdit` |  | 240 | 175 | 49 | 21 |  |
| 1 | `u2` | `TEdit` |  | 304 | 175 | 49 | 21 |  |
| 1 | `u3` | `TEdit` |  | 368 | 175 | 49 | 21 |  |
| 1 | `BitBtn1` | `TBitBtn` |  | 528 | 176 | 91 | 25 | Kind='bkOK', OnClick='BitBtn1Click' |
| 1 | `Button5` | `TButton` | 'Remove Filter' | 528 | 136 | 89 | 25 | Enabled=False, OnClick='Button5Click' |

#### C14: `TDOUBLEF` (DFM form #9 dari 44)

- **Judul DFM verbatim:** `(tanpa Caption)` | Class `Tdoublef` | Ukuran klien: `588x380` | BorderStyle `'bsDialog'`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text





             +1------------------------------+        +8-----------------------------+
             |  +2-----------------------+   |        |  +9-----------------------+  |
             |  |                        |   |        |  |                        |  |
             |  +------------------------+   |        |  +------------------------+  |
             |  +3-----------------------+   |        |  +10----------------------+  |
             |  |                        |   |        |  |                        |  |
             |  |                        |   |        |  |                        |  |
             |  |                        |   |        |  |                        |  |
             |  |                        |   |        |  |                        |  |
             |  |                        |   |        |  |                        |  |
             |  |                        |   |        |  |                        |  |
             |  +4-----------------------+   |        |  +11----------------------+  |
             |  |                        |   |        |  |                        |  |
             |  |                        |   |        |  |                        |  |
             |  |                        |   |        |  |                        |  |
             |  |                        |   |        |  |                        |  |
             |  |                        |   |        |  |                        |  |
             |  |                        |   |        |  |                        |  |
             |  |                        |   |        |  |                        |  |
             |  |                        |   |        |  |                        |  |
             |  +------------------------+   |        |  +------------------------+  |
             |                               |        |                              |
             +-------------------------------+        +------------------------------+
             +6----------------------------------------------+
             |                                               |
             +7-----------------------------------------------+          +5----------+
             |                                                |          |           |
             +------------------------------------------------+          +-----------+

```

Legenda: 1=GroupBox1; 2=DriveComboBox1; 3=DirectoryListBox1; 4=FileListBox1; 5=BitBtn1; 6=CheckBox1; 7=CheckBox2; 8=GroupBox2; 9=DriveComboBox2; 10=DirectoryListBox2; 11=FileListBox2

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `doublef` | `Tdoublef` |  | 326 | 137 |  |  | ClientWidth=588, ClientHeight=380, Position='poScreenCenter', BorderStyle='bsDialog', Visible=True, OnCreate='FormCreate' |
| 1 | `Label1` | `TLabel` | 'Please select the two files which should be compared and press OK' | 24 | 16 | 540 | 20 |  |
| 1 | `GroupBox1` | `TGroupBox` | 'File 1' | 80 | 56 | 185 | 249 |  |
| 2 | `DriveComboBox1` | `TDriveComboBox` |  | 16 | 18 | 150 | 19 |  |
| 2 | `DirectoryListBox1` | `TDirectoryListBox` |  | 16 | 46 | 150 | 79 |  |
| 2 | `FileListBox1` | `TFileListBox` |  | 16 | 132 | 150 | 101 | Mask='*.as' |
| 1 | `BitBtn1` | `TBitBtn` |  | 430 | 336 | 75 | 25 | Kind='bkOK', OnClick='BitBtn1Click' |
| 1 | `CheckBox1` | `TCheckBox` | 'Anthropometric Data' | 80 | 320 | 281 | 17 | Checked=True, State='cbChecked' |
| 1 | `CheckBox2` | `TCheckBox` | 'Mortality Data' | 80 | 344 | 289 | 17 |  |
| 1 | `GroupBox2` | `TGroupBox` | 'File 2' | 320 | 56 | 185 | 249 |  |
| 2 | `DriveComboBox2` | `TDriveComboBox` |  | 16 | 18 | 150 | 19 |  |
| 2 | `DirectoryListBox2` | `TDirectoryListBox` |  | 16 | 46 | 150 | 79 |  |
| 2 | `FileListBox2` | `TFileListBox` |  | 16 | 132 | 150 | 101 | Mask='*.as' |

#### C15: `TEPIF` (DFM form #13 dari 44)

- **Judul DFM verbatim:** `(tanpa Caption)` | Class `Tepif` | Ukuran klien: `439x461` | BorderStyle `'bsDialog'`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text




                                                                           +26-------------------+
       +1-------------------------+     +2-------------------------------+ |                     |
       +--------------------------+     +--------------------------------+ |                     |
       +3-------------------------+     +7-------------------------------+ |                     |
       |                          |     |                                | |                     |
       +--------------------------+     +--------------------------------+ |                     |
       +4-------------------------+     +8-------------------------------+ |                     |
       +--------------------------+     +--------------------------------+ +---------------------+
       +5-------------------------+     +9-------------------------------+
       +--------------------------+     +--------------------------------+
       +6-------------------------+     +10------------------------------+
       |                          |     |                                |
       +--------------------------+     +--------------------------------+
       +11------------------------+     +18------------------------------+
       +--------------------------+     +--------------------------------+
       +12------------------------+     +19------------------------------+
       |                          |     |                                |
       +13------------------------+     +20------------------------------+
       |                          |     |                                |
       +--------------------------+     +--------------------------------+
       +14------------------------+     +21------------------------------+
       +--------------------------+     +--------------------------------+
       +15------------------------+     +22------------------------------+
       |                          |     |                                |
       +16------------------------+     +23------------------------------+
       |                          |     |                                |
       +--------------------------+     +--------------------------------+
       +17------------------------+     +24------------------------------+      +25--------------+
       +--------------------------+     +--------------------------------+      |                |
                                                                                +----------------+
```

Legenda: 1=Edit1; 2=ComboBox1; 3=Edit2; 4=Edit3; 5=Edit4; 6=Edit5; 7=ComboBox2; 8=ComboBox3; 9=ComboBox4; 10=ComboBox5; 11=Edit6; 12=Edit7; 13=Edit8; 14=Edit9; 15=Edit10; 16=Edit11; 17=Edit12; 18=ComboBox6; 19=ComboBox7; 20=ComboBox8; 21=ComboBox9; 22=ComboBox10; 23=ComboBox11; 24=ComboBox12; 25=BitBtn1; 26=RadioGroup1

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `epif` | `Tepif` |  | 381 | 140 |  |  | ClientWidth=439, ClientHeight=461, Position='poScreenCenter', BorderStyle='bsDialog', BorderIcons=['biSystemMenu'], Visible=True, OnCreate='FormCreate' |
| 1 | `Label1` | `TLabel` | 'EPI Info 6' | 210 | 48 | 47 | 13 |  |
| 1 | `Label2` | `TLabel` | 'ENA by SMART' | 53 | 48 | 77 | 13 |  |
| 1 | `Label3` | `TLabel` | 'Please change the assignment if it is not correct' | 8 | 8 | 387 | 20 |  |
| 1 | `Edit1` | `TEdit` | 'SURVDATE' | 32 | 72 | 121 | 21 | Enabled=False |
| 1 | `ComboBox1` | `TComboBox` | 'Not assigned' | 176 | 72 | 145 | 21 | Items.Strings=[260 empty items] |
| 1 | `Edit2` | `TEdit` | 'CLUSTER' | 32 | 104 | 121 | 21 | Enabled=False |
| 1 | `Edit3` | `TEdit` | 'TEAM' | 32 | 136 | 121 | 21 | Enabled=False |
| 1 | `Edit4` | `TEdit` | 'ID' | 32 | 168 | 121 | 21 | Enabled=False |
| 1 | `Edit5` | `TEdit` | 'HH' | 32 | 200 | 121 | 21 | Enabled=False |
| 1 | `ComboBox2` | `TComboBox` | 'Not assigned' | 176 | 104 | 145 | 21 | Items.Strings=[260 empty items] |
| 1 | `ComboBox3` | `TComboBox` | 'ComboBox3' | 176 | 136 | 145 | 21 | Items.Strings=[260 empty items] |
| 1 | `ComboBox4` | `TComboBox` | 'ComboBox4' | 176 | 168 | 145 | 21 | Items.Strings=[260 empty items] |
| 1 | `ComboBox5` | `TComboBox` | 'ComboBox5' | 176 | 200 | 145 | 21 | Items.Strings=[260 empty items] |
| 1 | `Edit6` | `TEdit` | 'SEX' | 32 | 232 | 121 | 21 | Enabled=False |
| 1 | `Edit7` | `TEdit` | 'BIRTHDAT' | 32 | 264 | 121 | 21 | Enabled=False |
| 1 | `Edit8` | `TEdit` | 'MONTHS' | 32 | 296 | 121 | 21 | Enabled=False |
| 1 | `Edit9` | `TEdit` | 'WEIGHT' | 32 | 328 | 121 | 21 | Enabled=False |
| 1 | `Edit10` | `TEdit` | 'HEIGHT' | 32 | 360 | 121 | 21 | Enabled=False |
| 1 | `Edit11` | `TEdit` | 'EDEMA' | 32 | 392 | 121 | 21 | Enabled=False |
| 1 | `Edit12` | `TEdit` | 'MUAC' | 32 | 424 | 121 | 21 | Enabled=False |
| 1 | `ComboBox6` | `TComboBox` | 'ComboBox6' | 176 | 232 | 145 | 21 | Items.Strings=[260 empty items] |
| 1 | `ComboBox7` | `TComboBox` | 'ComboBox7' | 176 | 264 | 145 | 21 | Items.Strings=[260 empty items] |
| 1 | `ComboBox8` | `TComboBox` | 'ComboBox8' | 176 | 296 | 145 | 21 | Items.Strings=[260 empty items] |
| 1 | `ComboBox9` | `TComboBox` | 'ComboBox9' | 176 | 328 | 145 | 21 | Items.Strings=[260 empty items] |
| 1 | `ComboBox10` | `TComboBox` | 'ComboBox10' | 176 | 360 | 145 | 21 | Items.Strings=[260 empty items] |
| 1 | `ComboBox11` | `TComboBox` | 'ComboBox11' | 176 | 392 | 145 | 21 | Items.Strings=[260 empty items] |
| 1 | `ComboBox12` | `TComboBox` | 'ComboBox12' | 176 | 424 | 145 | 21 | Items.Strings=[260 empty items] |
| 1 | `BitBtn1` | `TBitBtn` |  | 352 | 424 | 75 | 25 | Kind='bkOK', OnClick='BitBtn1Click' |
| 1 | `RadioGroup1` | `TRadioGroup` | 'Date format' | 330 | 67 | 97 | 86 | ItemIndex=0, Items.Strings=['ddmmyy', 'mmddyy', 'yymmdd'] |

#### C16: `TMERGE_FORM` (DFM form #33 dari 44)

- **Judul DFM verbatim:** `'Merge'` | Class `TMerge_Form` | Ukuran klien: `420x394` | BorderStyle `bsSizeable (default)`

**ASCII wireframe (skala horizontal 100 kolom; nomor = indeks pada legenda):**

```text




           +1-----------------------------------------------------------------------+
           |   +2-----------------------------------------------------------------+ |
           |   |                                                                  | |
           |   +------------------------------------------------------------------+ |
           |   +3-----------------------------------------------------------------+ |
           |   |                                                                  | |
           |   |                                                                  | |
           |   |                                                                  | |
           |   |                                                                  | |
           |   |                                                                  | |
           |   +------------------------------------------------------------------+ |
           |   +4-----------------------------------------------------------------+ |
           |   |                                                                  | |
           |   |                                                                  | |
           |   |                                                                  | |
           |   |                                                                  | |
           |   |                                                                  | |
           |   |                                                                  | |
           |   |                                                                  | |
           |   |                                                                  | |
           |   +------------------------------------------------------------------+ |
           +------------------------------------------------------------------------+

                                     +5----------------+
                                     |                 |
                                     +-----------------+




```

Legenda: 1=GroupBox1; 2=DriveComboBox1; 3=DirectoryListBox1; 4=FileListBox1; 5=BitBtn1

**Inventaris komponen 100% eksplisit (urutan DFM; Lv = kedalaman nesting):**

| Lv | Name | Class | Caption/Text | Left | Top | Width | Height | Properti lain verbatim |
| --: | :-- | :-- | :-- | --: | --: | --: | --: | :-- |
| 0 | `Merge_Form` | `TMerge_Form` | 'Merge' | 273 | 144 | 420 | 394 | Position='poScreenCenter', Visible=True, OnCreate='FormCreate' |
| 1 | `Label1` | `TLabel` | 'Please select the files which should be merged' | 20 | 8 | 375 | 20 |  |
| 1 | `GroupBox1` | `TGroupBox` |  | 48 | 48 | 305 | 249 |  |
| 2 | `DriveComboBox1` | `TDriveComboBox` |  | 16 | 18 | 281 | 19 |  |
| 2 | `DirectoryListBox1` | `TDirectoryListBox` |  | 16 | 46 | 281 | 79 |  |
| 2 | `FileListBox1` | `TFileListBox` |  | 16 | 132 | 281 | 101 | Mask='*.as' |
| 1 | `BitBtn1` | `TBitBtn` |  | 158 | 320 | 75 | 25 | Kind='bkOK', OnClick='BitBtn1Click' |

---

## LAMPIRAN A: 7 View Presets "View files" (`winebis.ini`, urutan `sp[265..271]`)


**Standard** (24 nutrien)

| Urut | ID | long | short | unit |
| --: | --: | :-- | :-- | :-- |
| 1 | 1 | energy | energy | kJ |
| 2 | 2 | water | water | g |
| 3 | 3 | protein | protein | g |
| 4 | 4 | fat | fat | g |
| 5 | 5 | carbohydrate | carbohydr. | g |
| 6 | 6 | dietary fiber | dietary fiber | g |
| 7 | 9 | alcohol | alcohol | g |
| 8 | 127 | poly unsaturated fatty acids | PUFA | g |
| 9 | 132 | cholesterol | cholesterol | mg |
| 10 | 10 | Vit. A (retinolequiv.) | Vit. A | µg |
| 11 | 12 | carotene | carotene | mg |
| 12 | 14 | Vit. E (tocopherolequiv.) | Vit. E (eq.) | mg |
| 13 | 17 | thiamine | Vit. B1 | mg |
| 14 | 18 | riboflavine | Vit. B2 | mg |
| 15 | 22 | pyridoxine | Vit. B6 | mg |
| 16 | 25 | total folic acid | tot. fol.acid | µg |
| 17 | 28 | Vit. C (ascorbic acid) | Vit. C | mg |
| 18 | 29 | sodium | sodium | mg |
| 19 | 30 | potassium | potassium | mg |
| 20 | 31 | calcium | calcium | mg |
| 21 | 32 | magnesium | magnesium | mg |
| 22 | 33 | phosphorus | phosphorus | mg |
| 23 | 36 | iron | iron | mg |
| 24 | 37 | zinc | zinc | mg |

**Main nutrients** (9 nutrien)

| Urut | ID | long | short | unit |
| --: | --: | :-- | :-- | :-- |
| 1 | 1 | energy | energy | kJ |
| 2 | 2 | water | water | g |
| 3 | 3 | protein | protein | g |
| 4 | 4 | fat | fat | g |
| 5 | 5 | carbohydrate | carbohydr. | g |
| 6 | 6 | dietary fiber | dietary fiber | g |
| 7 | 9 | alcohol | alcohol | g |
| 8 | 127 | poly unsaturated fatty acids | PUFA | g |
| 9 | 132 | cholesterol | cholesterol | mg |

**Fats** (46 nutrien)

| Urut | ID | long | short | unit |
| --: | --: | :-- | :-- | :-- |
| 1 | 1 | energy | energy | kJ |
| 2 | 4 | fat | fat | g |
| 3 | 89 | butyric acid (C4,0) | butyric C4,0 | g |
| 4 | 90 | capronic acid (C6,0) | capronic C6,0 | g |
| 5 | 91 | caprylic acid (C8,0) | caprylic C8,0 | g |
| 6 | 92 | caprinic acid (C10,0) | caprinic C10,0 | g |
| 7 | 93 | lauric acid (C12,0) | lauric C12,0 | g |
| 8 | 94 | myristic acid (C14,0) | myristic C14,0 | g |
| 9 | 95 | pentadecanic acid (C15,0) | pentadec C15,0 | g |
| 10 | 96 | palmitic acid (C16,0) | palmitic C16,0 | g |
| 11 | 97 | margarinic acid (C17,0) | margari C17,0 | g |
| 12 | 98 | stearic acid (C18,0) | stearic C18,0 | g |
| 13 | 99 | arachinic acdid (C20,0) | arachin C20,0 | g |
| 14 | 100 | behenic acid (C22,0) | behenic C22,0 | g |
| 15 | 101 | lignocerinic acid (C24,0) | lignocer C24,0 | g |
| 16 | 102 | saturated fatty acids | sat. FA | g |
| 17 | 103 | tetradecenic acid (C14,1) | tetradec C14,1 | g |
| 18 | 104 | pentadecenic acid (C15,1) | pentadec C15,1 | g |
| 19 | 105 | palmitoleic acid (C16,1) | palmitol C16,1 | g |
| 20 | 106 | heptadecenic acid (C17,1) | heptadec C17,1 | g |
| 21 | 107 | oleic acid (C18,1) | oleic C18,1 | g |
| 22 | 108 | eicosenic acid (C20,1) | eicosen. C20,1 | g |
| 23 | 109 | erucaic acid (C22,1) | erucaic C22,1 | g |
| 24 | 110 | selacholeic acid (C24,1) | selachol C24,1 | g |
| 25 | 111 | mono unsaturated fatty acids | m.uns.f.acids | g |
| 26 | 112 | hexadecadienic acid (C16,2) | hexadeca C16,2 | g |
| 27 | 113 | hexadecatetraenic acid (C16,4) | hexadeca C16,4 | g |
| 28 | 114 | linolic acid (C18,2) | linolic C18,2 | g |
| 29 | 115 | linolenic acid (C18,3) | linoleni C18,3 | g |
| 30 | 116 | stearidonic acid (C18,4) | stearido C18,4 | g |
| 31 | 117 | nonadecatrienic acid (C19,3) | nonadeca C19,3 | g |
| 32 | 118 | eicosadienic acid (C20,2) | eicosadi C20,2 | g |
| 33 | 119 | eicosatrienic acid (C20,3) | eicosatr C20,3 | g |
| 34 | 120 | arachidonic acid (C20,4) | arachido C20,4 | g |
| 35 | 121 | eicosapentaenic acid (C20,5) | eicosape C20,5 | g |
| 36 | 122 | docosadienic acid (C22,2) | docosadi C22,2 | g |
| 37 | 123 | docosatrienic acid (C22,3) | docosatr C22,3 | g |
| 38 | 124 | docosatetraenic acid (C22,4) | docosate C22,4 | g |
| 39 | 125 | docosapentaenic acid (C22,5) | docosape C22,5 | g |
| 40 | 126 | docosahexaenic acid (C22,6) | docosahe C22,6 | g |
| 41 | 127 | poly unsaturated fatty acids | PUFA | g |
| 42 | 128 | short chain fatty acids | short FA | g |
| 43 | 129 | middle chain fatty acids | middle FA | g |
| 44 | 130 | long chain fatty acids | long FA | g |
| 45 | 131 | glycerol + lipoides | glycer+lipoid. | g |
| 46 | 132 | cholesterol | cholesterol | mg |

**Amino acids** (25 nutrien)

| Urut | ID | long | short | unit |
| --: | --: | :-- | :-- | :-- |
| 1 | 1 | energy | energy | kJ |
| 2 | 3 | protein | protein | g |
| 3 | 66 | isoleucine | isoleucine | g |
| 4 | 67 | leucine | leucine | g |
| 5 | 68 | lysine | lysine | g |
| 6 | 69 | methionine | methionine | g |
| 7 | 70 | cysteine | cysteine | g |
| 8 | 71 | phenylalanine | phenylalanine | g |
| 9 | 72 | tyrosine | tyrosine | g |
| 10 | 73 | threonine | threonine | g |
| 11 | 74 | tryptophane | tryptophane | g |
| 12 | 75 | valine | valine | g |
| 13 | 76 | arginine | arginine | g |
| 14 | 77 | histidine | histidine | g |
| 15 | 78 | essent. aminoacids | essent. AA | g |
| 16 | 79 | alanine | alanine | g |
| 17 | 80 | aspartic acid | aspar. acid | g |
| 18 | 81 | glutamic acid | glutamic acid | g |
| 19 | 82 | glycine | glycine | g |
| 20 | 83 | proline | proline | g |
| 21 | 84 | serine | serine | g |
| 22 | 85 | non essential amino acids | non ess. AA | g |
| 23 | 86 | vegetable protein | veget. protein | g |
| 24 | 87 | uric acid | uric acid | mg |
| 25 | 88 | purine N | purine N | mg |

**Vitamins** (20 nutrien)

| Urut | ID | long | short | unit |
| --: | --: | :-- | :-- | :-- |
| 1 | 1 | energy | energy | kJ |
| 2 | 10 | Vit. A (retinolequiv.) | Vit. A | µg |
| 3 | 11 | retinol | retinol | µg |
| 4 | 12 | carotene | carotene | mg |
| 5 | 13 | Vit. D | Vit. D | µg |
| 6 | 14 | Vit. E (tocopherolequiv.) | Vit. E (eq.) | mg |
| 7 | 15 | Vit. E (a-tocopherol) | Vit. E | mg |
| 8 | 16 | Vit. K (phyllochinon) | Vit. K | µg |
| 9 | 17 | thiamine | Vit. B1 | mg |
| 10 | 18 | riboflavine | Vit. B2 | mg |
| 11 | 19 | niacine,nicotinic acid | niacine | mg |
| 12 | 20 | niacine equivalents | niacineequiv. | mg |
| 13 | 21 | pantothenic acid | pantoth. acid | mg |
| 14 | 22 | pyridoxine | Vit. B6 | mg |
| 15 | 23 | biotine | biotine | µg |
| 16 | 24 | free folic acid equiv. | folic acid eq. | µg |
| 17 | 25 | total folic acid | tot. fol.acid | µg |
| 18 | 26 | free folic acid | free fol.acid | µg |
| 19 | 27 | Vit. B12 (cobalamine) | Vit. B12 | µg |
| 20 | 28 | Vit. C (ascorbic acid) | Vit. C | mg |

**Minerals** (14 nutrien)

| Urut | ID | long | short | unit |
| --: | --: | :-- | :-- | :-- |
| 1 | 1 | energy | energy | kJ |
| 2 | 29 | sodium | sodium | mg |
| 3 | 30 | potassium | potassium | mg |
| 4 | 31 | calcium | calcium | mg |
| 5 | 32 | magnesium | magnesium | mg |
| 6 | 33 | phosphorus | phosphorus | mg |
| 7 | 34 | sulfur | sulfur | mg |
| 8 | 35 | chlorine | chlorine | mg |
| 9 | 36 | iron | iron | mg |
| 10 | 37 | zinc | zinc | mg |
| 11 | 38 | copper | copper | mg |
| 12 | 39 | manganese | manganese | mg |
| 13 | 40 | fluorine | fluorine | µg |
| 14 | 41 | iodine | iodine | µg |

**All** (223 nutrien)

| Urut | ID | long | short | unit |
| --: | --: | :-- | :-- | :-- |
| 1 | 1 | energy | energy | kJ |
| 2 | 2 | water | water | g |
| 3 | 3 | protein | protein | g |
| 4 | 4 | fat | fat | g |
| 5 | 5 | carbohydrate | carbohydr. | g |
| 6 | 6 | dietary fiber | dietary fiber | g |
| 7 | 7 | minerals | minerals | g |
| 8 | 8 | org. acids | org. acids | g |
| 9 | 9 | alcohol | alcohol | g |
| 10 | 10 | Vit. A (retinolequiv.) | Vit. A | µg |
| 11 | 11 | retinol | retinol | µg |
| 12 | 12 | carotene | carotene | mg |
| 13 | 13 | Vit. D | Vit. D | µg |
| 14 | 14 | Vit. E (tocopherolequiv.) | Vit. E (eq.) | mg |
| 15 | 15 | Vit. E (a-tocopherol) | Vit. E | mg |
| 16 | 16 | Vit. K (phyllochinon) | Vit. K | µg |
| 17 | 17 | thiamine | Vit. B1 | mg |
| 18 | 18 | riboflavine | Vit. B2 | mg |
| 19 | 19 | niacine,nicotinic acid | niacine | mg |
| 20 | 20 | niacine equivalents | niacineequiv. | mg |
| 21 | 21 | pantothenic acid | pantoth. acid | mg |
| 22 | 22 | pyridoxine | Vit. B6 | mg |
| 23 | 23 | biotine | biotine | µg |
| 24 | 24 | free folic acid equiv. | folic acid eq. | µg |
| 25 | 25 | total folic acid | tot. fol.acid | µg |
| 26 | 26 | free folic acid | free fol.acid | µg |
| 27 | 27 | Vit. B12 (cobalamine) | Vit. B12 | µg |
| 28 | 28 | Vit. C (ascorbic acid) | Vit. C | mg |
| 29 | 29 | sodium | sodium | mg |
| 30 | 30 | potassium | potassium | mg |
| 31 | 31 | calcium | calcium | mg |
| 32 | 32 | magnesium | magnesium | mg |
| 33 | 33 | phosphorus | phosphorus | mg |
| 34 | 34 | sulfur | sulfur | mg |
| 35 | 35 | chlorine | chlorine | mg |
| 36 | 36 | iron | iron | mg |
| 37 | 37 | zinc | zinc | mg |
| 38 | 38 | copper | copper | mg |
| 39 | 39 | manganese | manganese | mg |
| 40 | 40 | fluorine | fluorine | µg |
| 41 | 41 | iodine | iodine | µg |
| 42 | 42 | mannit | mannit | g |
| 43 | 43 | sorbit | sorbit | g |
| 44 | 44 | xylit | xylit | g |
| 45 | 45 | all sugar alcohols | all sug.alco. | g |
| 46 | 46 | glucose | glucose | g |
| 47 | 47 | fructose | fructose | g |
| 48 | 48 | galactose | galactose | g |
| 49 | 49 | monosaccharides | monosaccha. | g |
| 50 | 50 | sucrose | sucrose | g |
| 51 | 51 | maltose | maltose | g |
| 52 | 52 | lactose | lactose | g |
| 53 | 53 | disaccharides | disacch. | g |
| 54 | 54 | oligosacch. resorb. | o-sac. resorb. | g |
| 55 | 55 | oligosacch. not resorb. | o-sac. n. res. | g |
| 56 | 56 | glycogen | glycogen | g |
| 57 | 57 | starch | starch | g |
| 58 | 58 | polysaccharides | polysacch. | g |
| 59 | 59 | poly-pentoses | poly-pentoses | g |
| 60 | 60 | poly-hexoses | poly-hexoses | g |
| 61 | 61 | poly-uronic acid | poly-uro.acid | g |
| 62 | 62 | cellulose | cellulose | g |
| 63 | 63 | lignin | lignin | g |
| 64 | 64 | watersol. dietary fiber | waters. DF | g |
| 65 | 65 | waterunsol. dietary fiber | w.uns. DF | g |
| 66 | 66 | isoleucine | isoleucine | g |
| 67 | 67 | leucine | leucine | g |
| 68 | 68 | lysine | lysine | g |
| 69 | 69 | methionine | methionine | g |
| 70 | 70 | cysteine | cysteine | g |
| 71 | 71 | phenylalanine | phenylalanine | g |
| 72 | 72 | tyrosine | tyrosine | g |
| 73 | 73 | threonine | threonine | g |
| 74 | 74 | tryptophane | tryptophane | g |
| 75 | 75 | valine | valine | g |
| 76 | 76 | arginine | arginine | g |
| 77 | 77 | histidine | histidine | g |
| 78 | 78 | essent. aminoacids | essent. AA | g |
| 79 | 79 | alanine | alanine | g |
| 80 | 80 | aspartic acid | aspar. acid | g |
| 81 | 81 | glutamic acid | glutamic acid | g |
| 82 | 82 | glycine | glycine | g |
| 83 | 83 | proline | proline | g |
| 84 | 84 | serine | serine | g |
| 85 | 85 | non essential amino acids | non ess. AA | g |
| 86 | 86 | vegetable protein | veget. protein | g |
| 87 | 87 | uric acid | uric acid | mg |
| 88 | 88 | purine N | purine N | mg |
| 89 | 89 | butyric acid (C4,0) | butyric C4,0 | g |
| 90 | 90 | capronic acid (C6,0) | capronic C6,0 | g |
| 91 | 91 | caprylic acid (C8,0) | caprylic C8,0 | g |
| 92 | 92 | caprinic acid (C10,0) | caprinic C10,0 | g |
| 93 | 93 | lauric acid (C12,0) | lauric C12,0 | g |
| 94 | 94 | myristic acid (C14,0) | myristic C14,0 | g |
| 95 | 95 | pentadecanic acid (C15,0) | pentadec C15,0 | g |
| 96 | 96 | palmitic acid (C16,0) | palmitic C16,0 | g |
| 97 | 97 | margarinic acid (C17,0) | margari C17,0 | g |
| 98 | 98 | stearic acid (C18,0) | stearic C18,0 | g |
| 99 | 99 | arachinic acdid (C20,0) | arachin C20,0 | g |
| 100 | 100 | behenic acid (C22,0) | behenic C22,0 | g |
| 101 | 101 | lignocerinic acid (C24,0) | lignocer C24,0 | g |
| 102 | 102 | saturated fatty acids | sat. FA | g |
| 103 | 103 | tetradecenic acid (C14,1) | tetradec C14,1 | g |
| 104 | 104 | pentadecenic acid (C15,1) | pentadec C15,1 | g |
| 105 | 105 | palmitoleic acid (C16,1) | palmitol C16,1 | g |
| 106 | 106 | heptadecenic acid (C17,1) | heptadec C17,1 | g |
| 107 | 107 | oleic acid (C18,1) | oleic C18,1 | g |
| 108 | 108 | eicosenic acid (C20,1) | eicosen. C20,1 | g |
| 109 | 109 | erucaic acid (C22,1) | erucaic C22,1 | g |
| 110 | 110 | selacholeic acid (C24,1) | selachol C24,1 | g |
| 111 | 111 | mono unsaturated fatty acids | m.uns.f.acids | g |
| 112 | 112 | hexadecadienic acid (C16,2) | hexadeca C16,2 | g |
| 113 | 113 | hexadecatetraenic acid (C16,4) | hexadeca C16,4 | g |
| 114 | 114 | linolic acid (C18,2) | linolic C18,2 | g |
| 115 | 115 | linolenic acid (C18,3) | linoleni C18,3 | g |
| 116 | 116 | stearidonic acid (C18,4) | stearido C18,4 | g |
| 117 | 117 | nonadecatrienic acid (C19,3) | nonadeca C19,3 | g |
| 118 | 118 | eicosadienic acid (C20,2) | eicosadi C20,2 | g |
| 119 | 119 | eicosatrienic acid (C20,3) | eicosatr C20,3 | g |
| 120 | 120 | arachidonic acid (C20,4) | arachido C20,4 | g |
| 121 | 121 | eicosapentaenic acid (C20,5) | eicosape C20,5 | g |
| 122 | 122 | docosadienic acid (C22,2) | docosadi C22,2 | g |
| 123 | 123 | docosatrienic acid (C22,3) | docosatr C22,3 | g |
| 124 | 124 | docosatetraenic acid (C22,4) | docosate C22,4 | g |
| 125 | 125 | docosapentaenic acid (C22,5) | docosape C22,5 | g |
| 126 | 126 | docosahexaenic acid (C22,6) | docosahe C22,6 | g |
| 127 | 127 | poly unsaturated fatty acids | PUFA | g |
| 128 | 128 | short chain fatty acids | short FA | g |
| 129 | 129 | middle chain fatty acids | middle FA | g |
| 130 | 130 | long chain fatty acids | long FA | g |
| 131 | 131 | glycerol + lipoides | glycer+lipoid. | g |
| 132 | 132 | cholesterol | cholesterol | mg |
| 133 | 133 | bread units | bread units | BE |
| 134 | 134 | total NaCl | NaCl | g |
| 135 | 135 |  |  |  |
| 136 | 136 |  |  |  |
| 137 | 137 |  |  |  |
| 138 | 138 |  |  |  |
| 139 | 139 |  |  |  |
| 140 | 140 |  |  |  |
| 141 | 141 |  |  |  |
| 142 | 142 |  |  |  |
| 143 | 143 |  |  |  |
| 144 | 144 |  |  |  |
| 145 | 145 |  |  |  |
| 146 | 146 |  |  |  |
| 147 | 147 |  |  |  |
| 148 | 148 |  |  |  |
| 149 | 149 |  |  |  |
| 150 | 150 |  |  |  |
| 151 | 151 |  |  |  |
| 152 | 152 |  |  |  |
| 153 | 153 |  |  |  |
| 154 | 154 |  |  |  |
| 155 | 155 |  |  |  |
| 156 | 156 |  |  |  |
| 157 | 157 |  |  |  |
| 158 | 158 |  |  |  |
| 159 | 159 |  |  |  |
| 160 | 160 |  |  |  |
| 161 | 161 |  |  |  |
| 162 | 162 |  |  |  |
| 163 | 163 |  |  |  |
| 164 | 164 |  |  |  |
| 165 | 165 |  |  |  |
| 166 | 166 |  |  |  |
| 167 | 167 |  |  |  |
| 168 | 168 |  |  |  |
| 169 | 169 |  |  |  |
| 170 | 170 |  |  |  |
| 171 | 171 |  |  |  |
| 172 | 172 |  |  |  |
| 173 | 173 |  |  |  |
| 174 | 174 |  |  |  |
| 175 | 175 |  |  |  |
| 176 | 176 |  |  |  |
| 177 | 177 |  |  |  |
| 178 | 178 |  |  |  |
| 179 | 179 |  |  |  |
| 180 | 180 |  |  |  |
| 181 | 181 |  |  |  |
| 182 | 182 |  |  |  |
| 183 | 183 |  |  |  |
| 184 | 184 |  |  |  |
| 185 | 185 |  |  |  |
| 186 | 186 |  |  |  |
| 187 | 187 |  |  |  |
| 188 | 188 |  |  |  |
| 189 | 189 |  |  |  |
| 190 | 190 | Nickel | Nickel | µg |
| 191 | 191 | Chromium | Chromium | µg |
| 192 | 192 | Caffeine | Caffeine | mg |
| 193 | 193 | Theobromine | Theobromine | mg |
| 194 | 194 | Sugar total | Sugar total | g |
| 195 | 195 | Selenium | Se | µg |
| 196 | 196 | Carotene alpha | Carotene alpha | µg |
| 197 | 197 | Cryptoxanthin beta | Cryptox. beta | µg |
| 198 | 198 | Lycopene | Lycopene | µg |
| 199 | 199 | Lutein+Zeaxanthin | Lut+Zeax. | µg |
| 200 | 200 | Tocopherol beta | Tocoph. beta | mg |
| 201 | 201 | Tocopherol gamma | Tocoph. gamma | mg |
| 202 | 202 | Tocopherol delta | Tocoph. delta | mg |
| 203 | 203 | Choline total | Choline total | mg |
| 204 | 204 | Folic acid (A) added | Folic acid (A) | µg |
| 205 | 205 | Folic acid (B) Food | Folic acid (B) | µg |
| 206 | 206 | Folic acid (C) [1.7*A+B] | Folic acid (C) | µg |
| 207 | 207 | Betaine | Betaine | mg |
| 208 | 208 | Hydroxyproline | Hydroxyproline | g |
| 209 | 209 | Vit. E added | Vit. E added | mg |
| 210 | 210 | Vit. B12 added | B12 added | µg |
| 211 | 211 | Trans fatty acids | Trans FA | g |
| 212 | 212 | Phytosterols | Phytosterols | mg |
| 213 | 213 | Stigmasterol | Stigmasterol | mg |
| 214 | 214 | Campesterol | Campesterol | mg |
| 215 | 215 | Beta sitosterol | Beta Sitost. | mg |
| 216 | 216 | Price 1 | Price 1 | cent |
| 217 | 217 | Price 2 | Price 2 | cent |
| 218 | 218 | Price 3 | Price 3 | cent |
| 219 | 219 | Price 4 | Price 4 | cent |
| 220 | 220 | Price 5 | Price 5 | cent |
| 221 | 221 | Price 6 | Price 6 | cent |
| 222 | 222 | Price 7 | Price 7 | cent |
| 223 | 223 | Price 8 | Price 8 | cent |
| 224 | 224 | Price 9 | Price 9 | cent |

## LAMPIRAN B: 131 Satuan Porsi (`TPortionsgroessen.ListBox1`, `sprache.dat`)

| No | Nama verbatim |
| --: | :-- |
| 1 | Little wine glass |
| 2 | Big wine glass |
| 3 | Wine glass normal |
| 4 | Sweet wine glass |
| 5 | Red wine glass |
| 6 | Beer glass |
| 7 | Hard liqueur glass |
| 8 | Liqueur glass |
| 9 | Champagne glass |
| 10 | Bread spread thin |
| 11 | Bread spread middle |
| 12 | Bread spread thick |
| 13 | Side dish |
| 14 | Ice cup |
| 15 | Swallow |
| 16 | Cocktail glass |
| 17 | Double hard liqueur glass |
| 18 | Can little |
| 19 | Can middle/normal |
| 20 | Can big |
| 21 | Plastic cup |
| 22 | Density |
| 23 | Corner |
| 24 | Cube |
| 25 | Ball |
| 26 | Tuber |
| 27 | Drop |
| 28 | Stripe |
| 29 | Ball big |
| 30 | Kernel |
| 31 | Berry |
| 32 | Bottle |
| 33 | Wine bottle |
| 34 | Sect bottle |
| 35 | Beer bottle |
| 36 | Hard liqueur bottle |
| 37 | Water bottle |
| 38 | Juice bottle |
| 39 | Piccolo |
| 40 | Bottle little |
| 41 | Glass |
| 42 | 1/2 glass |
| 43 | 1/4 glass |
| 44 | 1/8 glass |
| 45 | Water glass |
| 46 | Test glass |
| 47 | Juice glass |
| 48 | Glass little |
| 49 | Glass big |
| 50 | Coffee cup |
| 51 | Tea cup |
| 52 | Mug |
| 53 | Coffee mug |
| 54 | Cup |
| 55 | Ladle |
| 56 | Measuring spoon |
| 57 | Jug |
| 58 | Saucer |
| 59 | Spoon |
| 60 | Spoon full |
| 61 | Coffee spoon |
| 62 | Coffee spoon full |
| 63 | Tea spoon |
| 64 | Tea spoon full |
| 65 | Spoon level |
| 66 | Coffee spoon level |
| 67 | Soup spoon |
| 68 | Knife point |
| 69 | Pinch |
| 70 | Dash |
| 71 | handful |
| 72 | Bread spread |
| 73 | Knife point full |
| 74 | Spoon almost full |
| 75 | Coffee spoon almost full |
| 76 | Vegetable spoon |
| 77 | Normal can |
| 78 | 2/3 can |
| 79 | 1/2 can |
| 80 | 1/3 can |
| 81 | Glass can |
| 82 | Glass can little |
| 83 | Sauce spoon |
| 84 | Packet |
| 85 | 1/2 packet |
| 86 | Small parcel |
| 87 | Box |
| 88 | Bag |
| 89 | Paper bag |
| 90 | Pair |
| 91 | Small box |
| 92 | Grape |
| 93 | Bar |
| 94 | Bar |
| 95 | Leaf |
| 96 | Roll |
| 97 | Staude |
| 98 | Stick |
| 99 | Flask |
| 100 | Bunch |
| 101 | Röschen |
| 102 | Piece little |
| 103 | Piece middle/normal |
| 104 | Piece big |
| 105 | Slice thin |
| 106 | Slice middle/normal |
| 107 | Slice thick |
| 108 | Loaf |
| 109 | Half |
| 110 | Strip |
| 111 | Plate |
| 112 | Bowl |
| 113 | Dish |
| 114 | Dish little |
| 115 | Soup plate |
| 116 | Ounce |
| 117 | 1/4 |
| 118 | 1/8 |
| 119 | Portion little |
| 120 | Portion middle |
| 121 | Portion big |
| 122 | Portion, starter |
| 123 | Portion, side dish |
| 124 | Tablespoon little |
| 125 | Tea spoon level full |
| 126 | Tea spoon middle |
| 127 | Pound |
| 128 | Gallone |
| 129 | Pinte |
| 130 | Mug little |
| 131 | Mug big |

## LAMPIRAN C: `help.chm` TOC (3 + 23 = 26 topik) — modal B27 (HTML Help Viewer, jendela sistem)

| No | Nama topik verbatim | File lokal |
| --: | :-- | :-- |
| - | **Grup: General Help** | - |
| 1 | Entering food records and display functions | `html/bearbeitung_arbeitsblatt.htm` |
| 2 | Description of the food database | `html/beschreibung_bls.htm` |
| 3 | Interpretation of the results | `html/interpretation_ergebnisse.htm` |
| - | **Grup: Help for the program functions** | - |
| 4 | Calculation of energy requirement | `html/energiebedarf.htm` |
| 5 | Printout of the current food record | `html/standardausdruck.htm` |
| 6 | Analysis of several food records | `html/mehrfachanalyse.htm` |
| 7 | Diagram | `html/grafik.htm` |
| 8 | Foods for deficit supply | `html/defizitdeckung.htm` |
| 9 | Food group distribution | `html/lebensmittelverteilung.htm` |
| 10 | Sorting the food record for nutrient content | `html/sortierung.htm` |
| 11 | Adjusting the energy of the current food record | `html/energieeinstellen.htm` |
| 12 | Shopping list | `html/einkaufsliste.htm` |
| 13 | Diet history | `html/interview.htm` |
| 14 | Food Frequency | `html/ffq.htm` |
| 15 | Search foods for nutrients | `html/suche.htm` |
| 16 | Modify food database | `html/lebensmitteldatenbank_bearbeiten.htm` |
| 17 | Include more foods from other databases | `html/zusatzdatenbanken.htm` |
| 18 | Change portion sizes | `html/portionsgroessen.htm` |
| 19 | Add and change a recipe | `html/rezepte.htm` |
| 20 | Save foods in a file | `html/lebensmittel_export.htm` |
| 21 | Options | `html/optionen.htm` |
| 22 | Choose nutrients | `html/naehrstoffwahl.htm` |
| 23 | Read and change recommendations | `html/empfehlungen.htm` |
| 24 | Modification of nutrient description, headings and groups for energy values | `html/beschriftungen.htm` |
| 25 | Import of data from a previous version of NutriSurvey | `html/fruehere_versionen.htm` |
| 26 | Individual anthropometric assessment | `html/anthropometrie.htm` |

---

## LAMPIRAN D: Override Runtime Modal B13..B25 + B26 System Dialogs

### D.1 Override runtime per modal (hasil dekode `FormCreate`/`FormActivate`/handler)

| Modal | Override runtime verbatim (sumber `sprache.dat` `sp[k]` kecuali dinyatakan lain) |
| :-- | :-- |
| B13 `TSEARCH` | `Caption='Food search'` (`sp[246]`); `Label1='Please select in the column Crit. for the desired nutrient the criterium (<, >, =, density)'` (`sp[673]`); `Label7='and then the amount'` (`sp[675]`); `Label2='Food groups'` (`sp[471]`); `ListBox1` diisi 24 grup `sp[175..198]` (`'(B) Bread and rolls'` sampai `'(_) Recipes'`); `StringGrid1` header kolom: `'Nutrient'` (`sp[165]`, lebar 130), `'       max'`, `'        Ø'`, `'Cond.'` (`sp[166]`, lebar 40), `'Amount'` (`sp[38]`, lebar 70); `ComboBox1.Items=['>', '<', '=', 'Density']` (`sp[706]`); `CheckBox1='Calculating values for normal portion'` (`sp[384]`); `CheckBox2='Sorting results according to food groups'` (`sp[385]`); `BitBtn1='&OK'`; `Button1='Reset'`. `BitBtn1Click`: 1 kriteria memanggil `Suche` mode `'e'`, lebih dari 1 kriteria mode `'m'`. |
| B14 `TLEBENSMITTEL` | `Caption='Food'` (`sp[234]`); `Label1='Additional Information'` (`sp[478]`); `Button6='Change view'` (`sp[777]`); `Button5='&Search'` (`sp[619]`); `Button8='&Repeat search'` (`sp[547]`, `Visible=False` sampai ada pencarian); `Button7='Add food'` (`sp[534]`); `Button1='C&opy'` (`sp[510]`); `BitBtn4='Picture'` (`sp[548]`); `Button2='Delete food'` (`sp[535]`); `Button3='&Paste'` (`sp[511]`); `Button4='Fix column'`/`'Unfix column'` (`sp[591]`/`sp[592]`); simpan menanyakan `sp[141]` `'Do you want to save modifications?'`. |
| B15 `TFOODSELFORM` | `Caption='Food database selection'` (`sp[394]`); `Label2='Please select a database'` (`sp[750]`); `Label1='from which you want to import foods'` (`sp[751]`); `FileListBox1.Mask='*.fta'`. |
| B16 `TGESAMTBLS` | `Caption='Include more foods'` (`sp[129]`) atau mode pembanding `sp[123..128]`; `Button3='Searching'` (`sp[130]`) / `'Back'` (`sp[424]`); `Button1='&Mark'` (`sp[620]`); `Button4='&All'` (`sp[749]`); `BitBtn3='Save and Close'` (`sp[461]`); kolom `'Code'`/`'BLS'`, `'Foods'` (`sp[252]`), `'Use'` (`sp[251]`), `'kJ'`; petunjuk `sp[120]` `'Please mark the foods for the transfer into the standard database'`. |
| B17 `TPORTIONSGROESSEN` | `Caption='Portion sizes'` (`sp[239]`); kolom `'Food'` (`sp[37]`), `'Portion sizes'` (`sp[156]`), `'Amount'` (`sp[38]`); baris 1 kolom 1 `'Standard portion:'` (`sp[157]`); `Button5='&Search'`, `BitBtn4='&Insert'` (`sp[661]`), `BitBtn3='&Delete'` (`sp[662]`); `ListBox1` overlay memuat 131 satuan (Lampiran B). |
| B18 `TREZEPTE` | `Caption='Reading and changing of recipes'` (`sp[245]`); `Label3='Annotations'` (`sp[668]`); `GroupBox1='Recipe'` (`sp[109]`); `Button3='&Search'`, `Button4='Recalculate'` (`sp[540]`), `Button2='Print preview'` (`sp[422]`), `Button1='Copy to main spreadsheet'` (`sp[670]`); `GroupBox2='Food'`: `Button5='&Add'` (`sp[584]`), `Button6='Delete'` (`sp[449]`), `Button7='Portion'` (`sp[557]`); `BitBtn1='&Save'` (`sp[589]`, cadangan `rezepte.bak`); `Label2='Yield and Retention during the preparation of the recipe'` (`sp[483]`); `Label4='Yield'` (`sp[484]`); `Ausbeute` header `'Nutrient'` (`sp[165]`), `'Yield'` (`sp[335]`); `GroupBox3='Retention-schemes'` (`sp[485]`) dari `Naehrstoff_Erhaltung.dat`; `NE01..NE15` = `Boiled`, `Steamed`, `Braised`, `Fried pan`, `Fried oven`, `Friteuse` (dengan cooking liquid), `Boiled`, `Steamed`, `Braised`, `Fried pan`, `Fried oven` (tanpa cooking liquid), `Pan`, `Oven`, `Friteuse` (breaded), `Baked oven`. Validasi: tidak boleh resep di dalam resep; total maksimum 10000 g (`sp[101]`). |
| B19 `TOPTIONEN` | `Caption='Options'` (`sp[238]`); `GroupBox1='Printout'` (`sp[643]`); `RadioButton3='&Word processing'` (`sp[644]`); `Label1='Template for MS-Word'` (`sp[753]`); `CheckBox6='Print with diagram'` (`sp[767]`) **disembunyikan runtime `0x518a68`**; `GroupBox5`/`Edit5` OpenOffice **disembunyikan runtime `0x518a5b`**; `GroupBox6='Nutrients in printout'` (`sp[779]`); `Button5='no'` (`sp[155]`); `CheckBox5='Column for portion measures'` (`sp[782]`); `GroupBox3='Comparing macro nutrients'` (`sp[653]`) dengan `'Fi&x values'` (`sp[654]`) dan `'C&alculated'` (`sp[655]`); `GroupBox2='Unit of energy'` (`sp[656]`) dengan `'k&cal'` dan `'k&J'`; `BitBtn1='Save and Close'` (`sp[461]`). |
| B20 `TNAEHRSTOFFWAHL` | `Caption='Nutrient selection'` (`sp[237]`); `Label1='Please change with drag and drop the number and order of nutrients'` (`sp[760]`); `DstLabel='Available nutrients'` (`sp[637]`); `SrcLabel='Order of selected nutrients'` (`sp[638]`); `Label2='View files'` (`sp[640]`); 7 preset `Standard`, `Main nutrients`, `Fats`, `Amino acids`, `Vitamins`, `Minerals`, `All` (`sp[265..271]`, isi pada Lampiran A); `Button2='&Sort'` (`sp[761]`); `Button1='Reset'` (`sp[231]`). |
| B21 `TEMPFEHLUNGEN` | `Caption='Reading and changing of recommendations'` (`sp[227]`); `GroupBox1='Line'` (`sp[34]`) dengan `'&Cut'`, `'C&opy'`, `'&Paste'`; `Button1='&Fix'` (`sp[630]`); `Button2='Reset'` (konfirmasi `sp[288]`, pulihkan `.org`); `BitBtn3` OK (`sp[117]`). |
| B22 `TBESCHREIBUNGEN` | `Caption='Modification of nutrient description, headings and groups for energy values'` (`sp[280]`); 5 tab: `Nutrients`, `Headings`, `Activities for energy requirement`, `Text for comments` (**`TabVisible=False` runtime `0x521915`**), `Foods for &deficit supply`; kolom tab 1: `'Number'`, `'Name long'`, `'Name short'`, `'Unit'`, `'Abbr.'` (lebar 0), `'Decimal points'`; kolom tab 3: `'Activity'`, `'kJ/(kg*h)'`, `'Sport'`, `'kJ/(kg*h)'`; `CancelBtn` memulihkan `sprache.org` (`sp[288]`), `BitBtn1` OK menyimpan `sprache.bak` (`sp[287]`). |
| B23 `TFKONVERT` | `Caption='FKonvert'`; `Label3` (`sp[622]`), `Label1` (`sp[623]`); `CheckBox1='Foods and recipes'`; `CheckBox2`, `CheckBox3` `Enabled=False`; `CheckBox4='Foods for deficit supply'`; `CheckBox5='Recommendation files'`; `CheckBox6='Food Frequency'`. |
| B24 `TANTH_CF` | `Caption='Anthropometry'` (`sp[820]`); `Label48='Anthropometry child'`; `Label21='Date of Birth'`; `girl='&Girl'`, `boy='&Boy'`; `Label3='Please select a child'`; `Save.Enabled=False` pada `FormActivate`; `PG` kolom `'Examination date'`, `'Weight (kg)'`, `'Length/ Height (cm)'`, `'WAZ'`, `'HAZ'`, `'WHZ'`, `'BMI'`, `'BMIZ'`; `Label39='Weight-for-Age'`, `Label40='Height-for-Age'`, `Label41='Weight-for-Height'`; `Label35='% of median'`; `Label63='Months'`. |
| B25 `TGRAFIKANTHRO` | `Caption='Chart'` (`sp[215]`); `RadioButton1='Weight-for-Age'` (`Checked=True`), `RadioButton2='Height-for-Age'`, `RadioButton3='Weight-for-Height'`; `Button1='&Clipboard'`; `Print='&Print'`. |

### D.2 B26 — Dialog Sistem/Dinamis (tanpa DFM)

| Dialog | Pemicu | Isi verbatim yang diketahui |
| :-- | :-- | :-- |
| `InputBox` Food search criterion | `TSearch.StringGrid1` tombol/pilih `=` | Judul `Amount` (`sp[167]`), prompt `Please enter the amount of the nutrient` (`sp[168]`) |
| `InputBox` Searching | `TLebensmittel.Button5` | Judul `Searching`, prompt `Please enter the food for searching` |
| `MessageDlg` food not found | `Suche` 0 hasil di `TMain` | `No food found! Please try less letters, no capitals or different writing.` (`sp[44]`) |
| `MessageDlg` save modifications | OK pada `TLebensmittel`/`TPortionsgroessen` | `Do you want to save modifications?` (`sp[141]`) |
| `InputBox` Information for the food record | `Edit > I&nformation for the food record` | `sp[248]`/`sp[249]` |
| `InputBox` Adjusting energy | `Ad&justing the energy of the current food record` | `sp[97]` |
| `TOpenDialog`/`TSaveDialog` | `File > Open...` / `S&ave as...` | filter `*.epl`, `ofOverwritePrompt` pada Save |
| Dialog cetak/Word/OpenOffice | `Printout of the current food record`, tombol `Print` | RTF `Times New Roman`, A4 `paperw11906/paperh16838`, dibuka di `TMainForm` atau MS-Word |

### D.3 B27 — HTML Help Viewer
`Help > &Contents...` (`F1`) memanggil `help.chm` lewat HTML Help API; 26 topik lengkap pada Lampiran C.

---

# FASE 4: PARITY GAP ANALYSIS — Native vs `nutrisurvey-m1` (kode pada disk)

Basis perbandingan: `ui/header.js` (376 baris), `ui/grid.js` (605), `ui/state.js` (280), `ui/app.js` (265), `ui/index.html` (68), serta daftar fungsi ekspor dan cuplikan kontrol `ui/modals.js` (1621 baris). **Batas verifikasi:** isi `modals.js` hanya diperiksa lewat ekstraksi baris kontrol/judul dan pembacaan penuh untuk `openFoodSearchModal` (sebagian), `openSortModal`, `openOptionsModal`, `openChooseNutrientsModal` (sebagian), `openEnergyModal`; modal lain (`openFoodSelectModal`, `openPortionsModal`, `openRecommendationsModal`, `openChartModal`, `openHelpModal`) dinilai dari cuplikan baris kontrol saja.

## 4.1 Naming Mismatch (Menu & Toolbar)

| # | Lokasi | Native (verbatim) | `nutrisurvey-m1` (verbatim) | Tindakan |
| --: | :-- | :-- | :-- | :-- |
| 1 | Menu `File` | `&New`, `&Open...`, `&Save`, `S&ave as...`, separator, `&Exit`, separator, 4 slot MRU `&1 `..`&4 ` | `New`, `Open...`, `Save`, `Save as...`, `Export CSV...`, separator, `Select Data Folder...`, daftar recent `1 <nama>`, separator, `Exit` | Tambah akselerator `&`; hapus `Export CSV...` dan `Select Data Folder...` dari menu (pindahkan ke pengaturan); urutan: Save as, separator, Exit, separator, MRU |
| 2 | Menu `Edit` | `&Cut`, `C&opy`, `&Paste`, `&Delete contents` (`Ctrl+Del`), `Insert &line` (`Ins`), `Delete &empty lines`, separator, `&Headings...` (`Ctrl+U`), `I&nformation for the food record`; **tidak ada** Undo/Redo | `Undo` (`Ctrl+Z`), `Redo` (`Ctrl+Y`), separator, `Cut`, `Copy`, `Paste`, `Delete contents` (`Del`), `Insert line` (`Ins`), `Delete empty lines`, separator, `Headings...` (`Ctrl+U`), `Information for the food record` | Hapus Undo/Redo dari menu dan toolbar; ubah shortcut `Del` menjadi `Ctrl+Del`; urutan item native: Cut, Copy, Paste, Delete contents, Insert line, Delete empty lines |
| 3 | Menu `Calculations` | 15 item bernomor (dengan sub-menu `F&ood Frequency` berisi `&Change structure`, `&Print`, `&Enter data`), `Individual printout…` dan `&Choose a diet`/`A&utomatic diet creation...`/`Linear programming…` tersembunyi | `Analysis of several food records...`, `Shopping list...`, `Food Frequency`, `Diet history...` ditandai `disabled: true`; `Food Frequency` tanpa sub-menu | Implementasikan `TManalys`, `TEinkauf`, `TInterview`, dan tiga sub-item `Food Frequency`; aktifkan item |
| 4 | Menu `Food` | `&Search foods for nutrients...` (`Ctrl+F`), `&Modify food database...`, `&Include more foods from other databases...`, `Change &portion sizes...`, `Sa&ve food record as recipe`, `Change a &recipe...`, `Save &foods in a file`, `Import foods from file` | Teks sama tanpa akselerator; 7 item terakhir `disabled: true` | Aktifkan melalui modal `TLebensmittel`, `TFoodselform`/`TGesamtBls`, `TPortionsgroessen`, `TRezepte` |
| 5 | Menu `Extras` | `&Options...`, `&Choose nutrients...` (`F3`), `&Read and change recommendations...`, `Modification of nutrient description, headings and groups for energy values`, `Import of data from a previous version of NutriSurvey`, separator, `Individual anthropometric assessment` (aktif) | `Options...`, `Choose nutrients...`, `Read and change recommendations...`, `Modification of nutrient description...` (teks dipotong), `Import from previous version...` (teks diubah), `Individual anthropometric assessment` disabled | Pakai teks penuh native; aktifkan `TBeschreibungen`, `TFKonvert`, `Tanth_cf`; tambah separator |
| 6 | Menu `Help` | `&Contents...` (`F1`), separator, `&Info` | `Contents...` (`F1`), `Info` (tanpa separator) | Tambah separator dan akselerator |
| 7 | Toolbar tooltip | `New food record`, `Open food record`, `Save food record`, `Cut lines`, `Copy lines`, `Insert lines`, `Insert empty line`, `Delete content of line`, `Headings`, `Calculation of energy requirement`, `Report`, `Chart`, `Food Search`, `Nutrient selection`, `Anthropometry child`, `Help` | `New (Ctrl+N)`, `Open .epl (Ctrl+O)`, `Save .epl (Ctrl+S)`, `Undo (Ctrl+Z)`, `Redo (Ctrl+Y)`, `Cut (Ctrl+X)`, `Copy (Ctrl+C)`, `Paste (Ctrl+V)`, `Insert empty line (Ins)`, `Delete line contents (Del)`, `Headings... (Ctrl+U)`, `Energy requirement (Ctrl+E)`, `Printout of food record (Ctrl+P)`, `Diagram (Ctrl+G)`, `Search foods for nutrients (Ctrl+F)`, `Choose nutrients (F3)`, `Individual anthropometric assessment (Next phase)`, `Help (F1)` | Ganti tooltip dengan teks native persis; hapus 2 tombol Undo/Redo; aktifkan tombol antropometri |
| 8 | Display options tooltip | `Print`, `Total analysis`, `% of recommendation`, `Food analysis`, `Meal analysis`, `Display of nutrient content` | `Print this box`, `Total analysis`, `% of recommendation`, `Food analysis (per 100 g)`, `Meal analysis`, `Nutrient content (Full spreadsheet view)` | Samakan 3 tooltip yang berbeda |
| 9 | Judul panel analisis | `Total analysis:`, `% of recommendation:`, `Meal analysis:`, nama makanan aktif untuk `FA` | `Total analysis:`, `% of recommendation:`, `Food analysis (per 100 g):`, `Meal analysis (<meal>):` | `FA` tampilkan nama makanan; `MA` tanpa tanda kurung |
| 10 | Dropdown rekomendasi | `ComboBox1` (daftar populasi) + `Label2` statis nama `.rcd` | `<select id="rec-group">` + `<button id="rec-file-btn">` (membuka `openRecPickerModal` berjudul `Select recommendation file (.rcd)`) | Ubah tombol menjadi label statis; pindahkan ganti `.rcd` ke `Extras > Read and change recommendations...` |
| 11 | Judul jendela | DFM `Caption='EBISpro für Windows'` | `NutriSurvey M1 — <file>*` | Putuskan nama produk; native tidak menampilkan nama file di title |

## 4.2 Perbedaan Modal Dialog (Layout & Fitur)

| # | Modal native | Status di `nutrisurvey-m1` | Gap spesifik |
| --: | :-- | :-- | :-- |
| 1 | `TUberschriften` (Headings) | `openHeadingsModal` judul `Headings` (OK, Cancel) | Verifikasi 1:1 terhadap B1 (judul runtime, double-click memilih) |
| 2 | `TPortionen` (Selection of portions) | `openPortionsModal` judul `Selection of portions`; tabel `Portion unit`/`g`; radio `daily`/`weekly`/`monthly`; `other amount`; `Pictures`; `Cancel`; `OK` | Verifikasi komponen terhadap DFM native (B-grup); radio frekuensi dan nama kolom perlu dicocokkan |
| 3 | `TLebensmittelwahl` (Food selection) | `openFoodSelectModal` judul `Food selection`; tombol `Fix`, `Sort`; kolom `BLS`, `No.`, `Food`, `Synonyms` | Cocokkan layout 745x520 dan perilaku Enter/Double-Click |
| 4 | `TSearch` (`Food search`) | `openFoodSearchModal` judul `Search foods for nutrients` | Judul harus `Food search`; tambah `Help`; hapus slider toleransi 1–50 (`ts-tol`, tidak ada di native); native memakai `TrackBar1` jumlah (maks 10000) dan hasil lewat `Suche`; urutan tombol Reset, Help, Cancel, OK |
| 5 | `TGrafikFormN` (Chart; Sorting) | `openSortModal` judul `Sorting the food record for nutrient content` | Judul native `Chart`; layout 625x501 |
| 6 | `TOptionen` (Options) | `openOptionsModal` 4 GroupBox; `Word processing` radio dinonaktifkan; tombol `Reset`, `Help`, `Cancel`, `Save and Close` | Native menyembunyikan `GroupBox5` OpenOffice dan `CheckBox6` (m1 tidak menampilkan, sesuai); verifikasi path `WINWORD` dan `FileListBox1 *.dot` |
| 7 | `TNaehrstoffwahl` | `openChooseNutrientsModal` (Available, Order of selected nutrients, View files, Sort, Reset, OK, Cancel, Help; drag & drop) | Pastikan 7 preset sama dengan Lampiran A (diambil dari `state.presets`) |
| 8 | `TEnergy` | `openEnergyModal` judul `Energy requirement and anthropometry`; tombol `Reset`, `Help`, `Close`; `Weight reduction diagram`, `Weight gain diagram` | Native menyembunyikan `Fat %`, `Waist cm`, `Hip cm`, `Print preview` pada `FormActivate`; samakan judul runtime native |
| 9 | `TGrafikForm` (Diagram) | `openChartModal` judul `Diagram — % of recommendation`; tombol `Clipboard`, `Print`, `Close` | Samakan judul/tombol dengan native (`Help`, `Clipboard`, `Print`, `Close`) |
| 10 | `TEmpfehlungen` | `openRecommendationsModal` (`Cut`, `Copy`, `Paste`, `Fix`, `Reset`, `Help`, `Cancel`, `OK`) | Samakan label `&Cut`/`C&opy`/`&Paste` dan GroupBox `Line` |
| 11 | `TFoodselform`, `TGesamtBls`, `TLebensmittel`, `TPortionsgroessen`, `TRezepte`, `TBeschreibungen`, `TFKonvert`, `Tanth_cf`, `TGrafikAnthro`, `TManalys`, `TEinkauf`, `TInterview`, `TLM_bild`, `TPortionSize` (kecuali versi gambar porsi) | Tidak ada fungsi `open…Modal` terkait pada `modals.js` (daftar ekspor: `openInputBoxModal`, `openMessageModal`, `openRecipeCompositionModal`, `openFoodSelectModal`, `openPortionsModal`, `openHeadingsModal`, `openFoodSearchModal`, `openSortModal`, `openOptionsModal`, `openChooseNutrientsModal`, `openEnergyModal`, `openChartModal`, `openPrintoutModal`, `openRecPickerModal`, `openRecommendationsModal`, `openDeficitModal`, `openFoodGroupsModal`, `openAdjustEnergyModal`, `openHelpModal`) | Implementasi baru dari Grup A/B/C |
| 12 | `help.chm` 26 topik | `openHelpModal` mode `contents` berjudul `Help — Shortcuts & Usage` dan mode `info` berjudul `   ` | Ganti dengan viewer 26 topik (Lampiran C) |
| 13 | Dialog `Deficit`, `Food group distribution`, `Adjusting of energy` | Dibuat via RTF/`openMessageModal`/`openInputBoxModal` | Cocokkan keluaran RTF terhadap `TMainForm` |

## 4.3 Perbedaan Perilaku Spreadsheet & Kalkulasi

| # | Aspek | Native | `nutrisurvey-m1` (kode) | Perbaikan |
| --: | :-- | :-- | :-- | :-- |
| 1 | Kalkulasi Amount | Hitung ulang **setiap ketukan angka** di `Col 3` | `attachEditorHandlers`: commit hanya pada `Enter`/`Tab`/blur lalu `commitMutation` -> `compute_workspace` | Panggil sinkronisasi pada event `input` |
| 2 | Validasi Amount | Hanya `0-9 . ,`, maks 5 karakter, `p`/`P` membuka porsi | `parseFloat(t.replace(",", "."))` tanpa batas panjang; `p` didukung | Batasi 5 karakter dan karakter valid |
| 3 | `Enter` di Amount | Pindah ke (`Food`, `Row+1`) | Commit lalu fokus kembali ke `grid-scroll`, tanpa pindah baris | Pindahkan `activeCell` ke baris berikutnya kolom `Food` |
| 4 | `Enter` di Food | `Suche`: 0 hasil -> pesan `sp[44]`; 1 hasil -> isi langsung; lebih dari 1 -> `TLebensmittelwahl` | `openLookup` -> `actions.openFoodSelect({initialQuery, targetRow})` (perilaku 0/1 hasil belum diverifikasi di `openFoodSelectModal`) | Implementasikan 3 cabang |
| 5 | `Backspace` kosongkan Food | Menghapus seluruh baris saat `Cells[2,Row]` kosong | Menghapus baris bila input kosong (`emptyRow`) saat commit | Setara bila terjadi per-karakter |
| 6 | `Tab` | Keluar dari grid | Beralih `food` <-> `amount` | Ikuti native (pindah fokus kontrol) |
| 7 | `Arrow Left` di Food | Diblokir | `Math.max(1, col-1)` bergerak ke kolom `code`/`idx` bila terlihat | Blokir pada kolom `Food` |
| 8 | `Del` | Tanpa shortcut; `Ctrl+Del` hapus isi baris | `Delete` menjalankan `deleteSelectedContents` (hanya Amount bila hanya kolom Amount terpilih) | Pindah ke `Ctrl+Del`; selalu kosongkan seluruh baris |
| 9 | `Ins` | Geser baris turun, baris terakhir keluar (RowCount tetap 400) | `splice` menambah panjang array (`MIN_GRID_ROWS=100`) | Tetapkan kapasitas 400 dan buang baris terakhir |
| 10 | `Cut` | Tulis `zwischen.dat`, hapus/geser baris | `cutSelectedRows`: salin ke `clipboardRows` + TSV, kosongkan baris tanpa geser | Samakan geser baris; simpan `zwischen.dat` |
| 11 | Undo/Redo | Tidak ada | `history.past/future`, `MAX_HISTORY=100`, `Ctrl+Z`/`Ctrl+Y` | Hapus fitur dari UI |
| 12 | Format angka sel | Per nutrien `dec` (`0`, `1`, `2`, `3`) | `getCellText` selalu `formatNum(v, 1)` (properti `decimals` pada kolom tidak dipakai) | Gunakan `c.decimals` |
| 13 | Tampilan Amount | Teks yang diketik | `formatNum(r.grams, 1)` (misal `100.0`) | Tampilkan nilai apa adanya |
| 14 | Double-click | `Col 2` buka `PopupMenu1` grup; `Col 3` buka `TPortionen` | `dblclick` pada Food/Amount memulai edit; kolom `portion` membuka porsi | Ikuti native |
| 15 | Context menu | 27 item datar: `Portion sizes`, `Recipe composition` (tersembunyi bila bukan resep), `Picture for food/recipe`, 24 grup `(&B) Bread and rolls` sampai `(&_) Recipes` (disaring `CM_Exist`) | 10 item: `Portions...`, `Recipe composition` (disabled), separator, `Insert line`, `Cut`, `Copy`, `Paste`, `Delete contents`, separator, `Add food from group` (submenu 24 grup berlabel `(B) Bread and rolls` dari `FOOD_GROUPS`; nama dipendekkan, mis. `Cereals` vs native `Cereals, milled products`) | Ganti dengan menu 27 item native verbatim (`sp[677]`, `sp[678]`, `sp[63]`, `sp[679..702]`) |
| 16 | Panel kanan `A%` | Teks monospace `<label> <val> %` atau `   -` | Bar grafis + persen / `—` | Ganti dengan teks monospace |
| 17 | Panel kanan ringkasan makro | Tidak ada baris ringkasan; `(XX%)` inline pada protein/fat/carbohydr./alcohol | `#macro-summary` menampilkan `P x% · F x% · C x% · A x%` selain inline `(XX%)` | Hapus `#macro-summary` |
| 18 | Mode `FA` | Nilai baris aktif tanpa dibagi `Days` | `computeWorkspace` menerima `displayMode`/`activeRow` (perhitungan di `core.rs`, tidak diaudit baris demi baris) | Verifikasi di `core.rs` |
| 19 | Daftar nutrien default | 24 ID 1-based `[1,2,3,4,5,6,9,127,132,10,12,14,17,18,22,25,28,29,30,31,32,33,36,37]` | `DEFAULT_DISPLAY_INDICES` 0-based identik | **Paritas OK** |
| 20 | Heading default | `BREAKFAST`, `1. BREAK`, `LUNCH`, `2. BREAK`, `DINNER`, `IN BETWEEN` | `state.headings` identik | **Paritas OK** |
| 21 | Petunjuk awal grid | `Please enter here the part of a` / `foodname and then press Enter` | Teks identik pada baris 0 dan 1 saat sheet kosong | **Paritas OK** |
| 22 | Rentang `Days` | `UpDown` min 1 | min 1, maks 365 | Longgarkan batas maks |

## 4.4 Roadmap Prioritas

1. **Tier 1 (nama & perilaku inti, perubahan kecil):** 4.1 #1–#11, 4.3 #1–#3, #6–#9, #12–#13, #15–#17.
2. **Tier 2 (modal yang sudah ada disamakan):** 4.2 #1–#10, #12–#13.
3. **Tier 3 (modal baru):** 4.2 #11 — urutan: `TPortionsgroessen`, `TRezepte`, `TLebensmittel`, `TFoodselform`+`TGesamtBls`, `TBeschreibungen`, `TManalys`, `TEinkauf`, `TInterview`, `TFKonvert`, `Tanth_cf`+`TGrafikAnthro`, sub-menu `Food Frequency`.
4. **Tier 4 (opsional/tersembunyi):** Grup C (16 form legacy) tidak terjangkau dari menu native yang terlihat.

---

# FASE 5: AUDIT LANJUTAN REVERSE-ENGINEERING (`/rea`) — GEOMETRI, TABORDER, FORMAT FILE, PRESISI RUMUS, & INTERAKSI MIKRO

> Bagian ini memperkaya Blueprint Spesifikasi 1:1 berdasarkan inspeksi biner langsung atas PE unpacked `nutrisurvey.unpacked.exe` (SHA-256 `cbc6d3912620a67f303bd07fe88adb7bd3c59f66f7cfcad6d130473ae8212bb7`), tree resource PE hasil `inspect_pe_resources`, dekode penuh 44 resource DFM `TPF0`, disassembler x86 (Capstone), dekompilasi Ghidra, serta berkas data asli di `D:\KULIAH-2\SAYANGG\NUTRISURVEY`.

---

## 5.1 Ekstraksi Resource PE, Urutan `TabOrder`, & Relasi Spasial Label-ke-Kontrol (44/44 DFM)

### A. Peta Seksi & Resource Biner PE32 (`nutrisurvey.unpacked.exe`, 2.022.400 byte)

| Seksi PE | Virtual Address | Virtual Size | File Offset | Raw Size | Peran Utama |
| :--- | :--- | --: | :--- | --: | :--- |
| `CODE` | `0x00401000` | 1.556.480 | `0x000400` | 1.556.480 | Kode mesin Delphi 5 (VCL + logika bisnis + konstanta `f32`/`f80`/shortstring) |
| `DATA` | `0x0057d000` | 9.492 | `0x17c400` | 9.728 | Data global terinisialisasi & VMT |
| `BSS` | `0x00580000` | 35.751.153 | `0x17ea00` | 0 | Buffer array runtime (`bls`, `sprache`, `rcd`, `winebis.ini` 4455 B di `0x57f3f4`) |
| `.idata` | `0x02799000` | 10.994 | `0x17ea00` | 11.264 | Tabel impor Win32 API (`kernel32`, `user32`, `gdi32`, `comdlg32`, `shell32`, winspool/advapi32 — *Win32 IAT*) |
| `.tls` | `0x0279c000` | 16 | `0x181600` | 0 | Thread-local storage |
| `.rdata` | `0x0279d000` | 24 | `0x181600` | 512 | Read-only export/debug stub |
| `.reloc` | `0x0279e000` | 106.248 | `0x181800` | 106.496 | Base relocations |
| `.rsrc` | `0x027b8000` | 336.896 | `0x19b800` | 336.896 | Tree resource Win32 lengkap (DFM `TPF0`, bitmap ikon, string table, cursor, icon) |

Ringkasan resource terdeteksi oleh REA `inspect_pe_resources` (`108` entri total):
- `RT_CURSOR` (`ID=1`): `7` resource (`2.156` byte); `RT_GROUP_CURSOR` (`ID=12`): `7` resource (`140` byte).
- `RT_BITMAP` (`ID=2`): `28` glyph VCL standar (`BBABORT`, `BBALL`, `BBCANCEL`, `BBCLOSE`, `BBHELP`, `BBIGNORE`, `BBNO`, `BBOK`, `BBRETRY`, `BBYES`, `CDROM`, `CLOSED`, `CLOSEDFOLDER`, `CURRENTFOLDER`, `EXECUTABLE`, `FLOPPY`, `HARD`, `KNOWNFILE`, `LEAF`, `MINUS`, `NETWORK`, `OPEN`, `OPENFOLDER`, `PLUS`, `RAM`, `SPINDOWN`, `SPINUP`, `UNKNOWNFILE` — total `8.348` byte; sedangkan ikon tombol `TMain` & `TMainForm` tertanam langsung sebagai properti `Glyph.Data` di dalam stream DFM!).
- `RT_ICON` (`ID=3`): `1` resource (`744` byte); `RT_GROUP_ICON` (`ID=14`): `1` resource (`20` byte).
- `RT_STRING` (`ID=6`): `18` tabel blok pesan VCL/RTL (`4079..4096`, `14.076` byte).
- `RT_RCDATA` (`ID=10`): **`46` resource (`304.298` byte)** — terdiri dari **tepat `44` form DFM `TPF0`** (`TANTHRO_F` s.d. `TUBERSCHRIFTEN`), ditambah `PACKAGEINFO` (`1.072` B) dan `DVCLAL` (`16` B).

### B. Urutan `TabOrder` 100% Eksplisit per Wadah (44/44 Form)

Di VCL Delphi, penekanan tombol `Tab` berpindah mengikuti urutan `TabOrder` naik per wadah induk (`Form` -> `Panel` / `GroupBox` / `TabSheet`), melewati komponen dengan `TabStop=False` atau `Visible=False` / `Enabled=False` saat runtime.

- **`TANTHRO_F`**:
  - Wadah `Anthro_f`: `0:Panel1`(TPanel) -> `1:SG6`(TStringGrid) -> `2:StringGrid1`(TStringGrid)
  - Wadah `Anthro_f.Panel1`: `0:PageControl1`(TPageControl [TabStop=False])
  - Wadah `Anthro_f.Panel1.PageControl1.Planning`: `0:sc_a`(TEdit) -> `1:sc_b`(TEdit) -> `2:sc_c`(TEdit) -> `3:sc_d`(TEdit) -> `4:sm_a`(TEdit) -> `5:sm_b`(TEdit) -> `6:sm_c`(TEdit) -> `7:sm_d`(TEdit) -> `8:Panel2`(TPanel) -> `9:Panel3`(TPanel) -> `10:Edit17`(TEdit) -> `11:GroupBox14`(TGroupBox) -> `12:GroupBox15`(TGroupBox) -> `13:GroupBox16`(TGroupBox) -> `14:sm_p`(TEdit)
  - Wadah `Anthro_f.Panel1.PageControl1.Planning.GroupBox14`: `0:SamplingRandom`(TRadioButton) -> `1:SamplingCluster`(TRadioButton)
  - Wadah `Anthro_f.Panel1.PageControl1.Planning.GroupBox15`: `0:Edit19`(TEdit) -> `1:AssignCluster`(TButton) -> `2:ClusterTable`(TProfGrid)
  - Wadah `Anthro_f.Panel1.PageControl1.Planning.GroupBox16`: `0:Edit14`(TEdit) -> `1:Edit16`(TEdit) -> `2:Edit15`(TEdit) -> `3:RandomNumberTable`(TButton)
  - Wadah `Anthro_f.Panel1.PageControl1.Training`: `0:StringGrid6`(TStringGrid) -> `1:ReportEnumerators`(TButton)
  - Wadah `Anthro_f.Panel1.PageControl1.General`: `0:GroupBox1`(TGroupBox) -> `1:sexc`(TComboBox) -> `2:Cluster`(TComboBox) -> `3:ComboBox3`(TComboBox) -> `4:edema`(TComboBox) -> `5:DateTimePicker4`(TDateTimePicker) -> `6:DateTimePicker3`(TDateTimePicker) -> `7:SGSort1`(TStringGrid) -> `8:StringGridFilter`(TStringGrid) -> `9:PageControl2`(TPageControl) -> `10:Memo2`(TMemo) -> `11:SGSort2`(TStringGrid)
  - Wadah `Anthro_f.Panel1.PageControl1.General.GroupBox1`: `0:Edit1`(TEdit) -> `1:GroupBox4`(TGroupBox) -> `2:GroupBox17`(TGroupBox) -> `3:GroupBox5`(TGroupBox) -> `4:GroupBox18`(TGroupBox) -> `5:NCHS_button`(TRadioButton) -> `6:WHO_button`(TRadioButton) -> `7:Button4`(TButton) -> `8:PlausibilityReport`(TButton)
  - Wadah `Anthro_f.Panel1.PageControl1.General.GroupBox1.GroupBox17`: `0:NewData`(TButton [TabStop=False]) -> `1:InsertRow`(TButton [TabStop=False]) -> `2:deleteb`(TButton [TabStop=False])
  - Wadah `Anthro_f.Panel1.PageControl1.General.GroupBox1.GroupBox5`: `0:DeleteVariable`(TButton [TabStop=False]) -> `1:AddVariable`(TButton [TabStop=False]) -> `2:Sort`(TButton) -> `3:Filter`(TButton)
  - Wadah `Anthro_f.Panel1.PageControl1.General.GroupBox1.GroupBox18`: `0:Button6`(TButton [TabStop=False]) -> `1:Button8`(TButton [TabStop=False]) -> `2:Button3`(TButton [TabStop=False])
  - Wadah `Anthro_f.Panel1.PageControl1.General.PageControl2.TabSheet1`: `0:PG`(TProfGrid)
  - Wadah `Anthro_f.Panel1.PageControl1.General.PageControl2.TabSheet2`: `0:vsg`(TStringGrid)
  - Wadah `Anthro_f.Panel1.PageControl1.Graphics`: `0:ClipboardButton`(TButton) -> `1:GroupBox2`(TGroupBox) -> `2:Report`(TBitBtn [Default]) -> `3:GroupBox3`(TGroupBox) -> `4:BitBtn2`(TBitBtn [Default]) -> `5:TR`(TMemo) -> `6:GroupBox8`(TGroupBox)
  - Wadah `Anthro_f.Panel1.PageControl1.Graphics.GroupBox2`: `0:GroupBox19`(TGroupBox)
  - Wadah `Anthro_f.Panel1.PageControl1.Graphics.GroupBox2.GroupBox19`: `0:RadioButton7`(TRadioButton) -> `1:RadioButton8`(TRadioButton) -> `2:RadioButton9`(TRadioButton)
  - Wadah `Anthro_f.Panel1.PageControl1.Graphics.GroupBox3`: `0:RadioButton1`(TRadioButton) -> `1:RadioButton3`(TRadioButton) -> `2:RadioButton2`(TRadioButton) -> `3:RadioButton14`(TRadioButton)
  - Wadah `Anthro_f.Panel1.PageControl1.Graphics.GroupBox8`: `0:excl_vv`(TRadioButton) -> `1:excl_pc`(TRadioButton) -> `2:excl_ne`(TRadioButton)
  - Wadah `Anthro_f.Panel1.PageControl1.Mortality`: `0:Memo1`(TMemo) -> `1:Button14`(TButton) -> `2:Mor`(TProfGrid)
  - Wadah `Anthro_f.Panel1.PageControl1.Results_Mortality`: `0:m_a`(TEdit) -> `1:m_b`(TEdit) -> `2:m_c`(TEdit) -> `3:m_d`(TEdit) -> `4:m_e`(TEdit) -> `5:m_f`(TEdit) -> `6:Panel5`(TPanel) -> `7:StringGrid3`(TStringGrid) -> `8:StringGrid5`(TStringGrid) -> `9:Panel4`(TPanel) -> `10:Panel6`(TPanel) -> `11:Panel8`(TPanel) -> `12:Panel9`(TPanel) -> `13:Edit27`(TEdit)
  - Wadah `Anthro_f.Panel1.PageControl1.Options`: `0:ResetOptions`(TButton) -> `1:GroupBox10`(TGroupBox) -> `2:GroupBox11`(TGroupBox) -> `3:GroupBox13`(TGroupBox) -> `4:Edit22`(TEdit) -> `5:Edit23`(TEdit) -> `6:Edit26`(TEdit) -> `7:GroupBox6`(TGroupBox) -> `8:GroupBox7`(TGroupBox) -> `9:SaveOption`(TBitBtn) -> `10:GroupBox9`(TGroupBox) -> `11:GroupBox12`(TGroupBox) -> `12:zrl`(TEdit) -> `13:zrh`(TEdit) -> `14:zr`(TCheckBox)
  - Wadah `Anthro_f.Panel1.PageControl1.Options.GroupBox10`: `0:a_ID`(TCheckBox) -> `1:a_HH`(TCheckBox) -> `2:a_cluster`(TCheckBox) -> `3:a_team`(TCheckBox) -> `4:a_surveyd`(TCheckBox)
  - Wadah `Anthro_f.Panel1.PageControl1.Options.GroupBox11`: `0:RadioButton10`(TRadioButton) -> `1:RadioButton11`(TRadioButton)
  - Wadah `Anthro_f.Panel1.PageControl1.Options.GroupBox13`: `0:Edit2`(TEdit) -> `1:Edit3`(TEdit) -> `2:Edit4`(TEdit) -> `3:Edit5`(TEdit) -> `4:Edit6`(TEdit) -> `5:Edit7`(TEdit) -> `6:Edit8`(TEdit) -> `7:Edit9`(TEdit) -> `8:Edit10`(TEdit) -> `9:Edit11`(TEdit)
  - Wadah `Anthro_f.Panel1.PageControl1.Options.GroupBox6`: `0:p_d`(TRadioButton) -> `1:e_d`(TRadioButton)
  - Wadah `Anthro_f.Panel1.PageControl1.Options.GroupBox7`: `0:RadioButton15`(TRadioButton) -> `1:RadioButton16`(TRadioButton) -> `2:CheckBox1`(TCheckBox)
  - Wadah `Anthro_f.Panel1.PageControl1.Options.GroupBox9`: `0:excl2_vv`(TRadioButton) -> `1:excl2_pc`(TRadioButton) -> `2:excl2_ne`(TRadioButton)
  - Wadah `Anthro_f.Panel1.PageControl1.Options.GroupBox12`: `0:NCHS_Button2`(TRadioButton) -> `1:WHO_Button2`(TRadioButton)
- **`TANTH_CF`**:
  - Wadah `anth_cf`: `0:birthdate`(TDateTimePicker) -> `1:girl`(TRadioButton) -> `2:boy`(TRadioButton) -> `3:PG`(TProfGrid) -> `4:familyname`(TEdit) -> `5:firstname`(TEdit) -> `6:Memo1`(TMemo) -> `7:examdate`(TDateTimePicker) -> `8:SpinEdit1`(TSpinEdit) -> `9:SpinEdit2`(TSpinEdit) -> `10:ListBox1`(TListBox) -> `11:ListBox2`(TListBox) -> `12:StringGrid2`(TStringGrid) -> `13:Chart_single`(TButton) -> `14:Chart_multi`(TButton) -> `15:BitBtn1`(TBitBtn) -> `16:BitBtn2`(TBitBtn)
- **`TAUSDRUCK`**:
  - Wadah `ausdruck`: `0:c_einleitung`(TCheckBox) -> `1:c_plan`(TCheckBox) -> `2:c_gewicht`(TCheckBox) -> `3:c_naehrstoffe`(TCheckBox) -> `4:c_defizit`(TCheckBox) -> `5:FileListBox1`(TFileListBox) -> `6:Name`(TEdit) -> `7:Grundumsatz`(TGroupBox) -> `8:RadioGroup1`(TRadioGroup) -> `9:sehrleicht`(TRadioButton) -> `10:leicht`(TRadioButton) -> `11:mittel`(TRadioButton) -> `12:schwer`(TRadioButton) -> `13:sehrschwer`(TRadioButton) -> `14:BitBtn3`(TBitBtn) -> `15:BitBtn2`(TBitBtn) -> `16:BitBtn1`(TBitBtn) -> `17:diet1`(TEdit) -> `18:diet2`(TEdit) -> `19:UpDown4`(TUpDown) -> `20:UpDown5`(TUpDown) -> `21:c_analyse`(TCheckBox)
  - Wadah `ausdruck.Grundumsatz`: `0:weiblich`(TRadioButton) -> `1:maennlich`(TRadioButton) -> `2:Edit1`(TEdit) -> `3:Edit2`(TEdit) -> `4:Edit3`(TEdit) -> `5:UpDown1`(TUpDown) -> `6:UpDown2`(TUpDown) -> `7:UpDown3`(TUpDown) -> `8:Edit4`(TEdit) -> `9:UpDown13`(TUpDown) -> `10:Edit5`(TEdit) -> `11:UpDown14`(TUpDown) -> `12:Edit6`(TEdit) -> `13:UpDown15`(TUpDown)
- **`TBESCHREIBUNGEN`**:
  - Wadah `Beschreibungen`: `0:Button1`(TButton) -> `1:BitBtn2`(TBitBtn) -> `2:CancelBtn`(TBitBtn) -> `3:BitBtn1`(TBitBtn) -> `4:PageControl1`(TPageControl)
  - Wadah `Beschreibungen.PageControl1.TabSheet1`: `0:StringGrid1`(TStringGrid)
  - Wadah `Beschreibungen.PageControl1.TabSheet2`: `0:StringGrid2`(TStringGrid)
  - Wadah `Beschreibungen.PageControl1.TabSheet3`: `0:StringGrid3`(TStringGrid)
  - Wadah `Beschreibungen.PageControl1.TabSheet4`: `0:ComboBox1`(TComboBox) -> `1:ComboBox2`(TComboBox) -> `2:RadioButton1`(TRadioButton) -> `3:RadioButton2`(TRadioButton) -> `4:Memo1`(TMemo) -> `5:m01`(TMemo) -> `6:m02`(TMemo) -> `7:m03`(TMemo) -> `8:m04`(TMemo) -> `9:m05`(TMemo) -> `10:m06`(TMemo) -> `11:m07`(TMemo) -> `12:cb01`(TComboBox) -> `13:k01`(TEdit) -> `14:cb02`(TComboBox) -> `15:k02`(TEdit) -> `16:cb03`(TComboBox) -> `17:k03`(TEdit) -> `18:cb04`(TComboBox) -> `19:k04`(TEdit) -> `20:cb05`(TComboBox) -> `21:k05`(TEdit) -> `22:cb06`(TComboBox) -> `23:k06`(TEdit) -> `24:cb07`(TComboBox) -> `25:k07`(TEdit)
  - Wadah `Beschreibungen.PageControl1.TabSheet5`: `0:ComboBox3`(TComboBox) -> `1:dsg`(TStringGrid) -> `2:GroupBox2`(TGroupBox)
  - Wadah `Beschreibungen.PageControl1.TabSheet5.GroupBox2`: `0:Button5`(TButton) -> `1:Button6`(TButton)
- **`TCLIENTFORM`**:
  - Wadah `Clientform`: `0:BitBtn2`(TBitBtn) -> `1:db_group`(TGroupBox) -> `2:ds_group`(TGroupBox) -> `3:ClipboardButton`(TButton) -> `4:Panel1`(TPanel) -> `5:Report`(TButton) -> `6:Abbrechen`(TBitBtn) -> `7:Speichern_Schliessen`(TBitBtn) -> `8:Serienbrief`(TButton) -> `9:db_export`(TButton) -> `10:Button1`(TButton)
  - Wadah `Clientform.db_group`: `0:db_entfernen`(TButton) -> `1:db_neu`(TButton) -> `2:FileListBox_db`(TFileListBox)
  - Wadah `Clientform.ds_group`: `0:ds_entfernen`(TButton) -> `1:ds_neu`(TButton) -> `2:ListBox_ds`(TListBox)
  - Wadah `Clientform.Panel1`: `0:PageControl1`(TPageControl)
  - Wadah `Clientform.Panel1.PageControl1.tss`: `0:Memo1`(TMemo) -> `1:GroupBox1`(TGroupBox) -> `2:GroupBox2`(TGroupBox)
  - Wadah `Clientform.Panel1.PageControl1.tss.GroupBox1`: `0:ae1`(TEdit) -> `1:ae2`(TEdit) -> `2:ae3`(TEdit) -> `3:ae4`(TComboBox) -> `4:ae5`(TEdit) -> `5:ae6`(TEdit) -> `6:ae7`(TEdit) -> `7:ae8`(TEdit) -> `8:ae9`(TEdit) -> `9:ae10`(TEdit) -> `10:ae11`(TEdit) -> `11:ae12`(TEdit) -> `12:ae13`(TEdit) -> `13:ae14`(TEdit)
  - Wadah `Clientform.Panel1.PageControl1.tss.GroupBox2`: `0:sc1`(TEdit) -> `1:sc2`(TEdit) -> `2:sc3`(TEdit) -> `3:sc4`(TEdit) -> `4:sc5`(TEdit) -> `5:sc6`(TEdit) -> `6:sc7`(TEdit) -> `7:sc8`(TEdit) -> `8:sc9`(TEdit) -> `9:sc10`(TEdit) -> `10:sc11`(TEdit) -> `11:sc12`(TEdit)
  - Wadah `Clientform.Panel1.PageControl1.tsv`: `0:StringGrid1`(TStringGrid) -> `1:Panel2`(TPanel) -> `2:Edit1`(TEdit)
  - Wadah `Clientform.Panel1.PageControl1.tsv.Panel2`: `0:sp_add`(TButton) -> `1:sp_delete`(TButton) -> `2:Grafik1`(TButton)
  - Wadah `Clientform.Panel1.PageControl1.tse`: `0:Panel3`(TPanel) -> `1:StringGrid2`(TStringGrid)
  - Wadah `Clientform.Panel1.PageControl1.tse.Panel3`: `0:Grafik2`(TButton) -> `1:Button7`(TButton) -> `2:GeheZu`(TButton) -> `3:ae15`(TComboBox)
  - Wadah `Clientform.Panel1.PageControl1.tso`: `0:GroupBox3`(TGroupBox) -> `1:GroupBox4`(TGroupBox) -> `2:GroupBox5`(TGroupBox)
  - Wadah `Clientform.Panel1.PageControl1.tso.GroupBox3`: `0:CheckBox1`(TCheckBox) -> `1:CheckBox2`(TCheckBox)
  - Wadah `Clientform.Panel1.PageControl1.tso.GroupBox4`: `0:se1`(TEdit) -> `1:se2`(TEdit) -> `2:se3`(TEdit) -> `3:se4`(TEdit) -> `4:se5`(TEdit) -> `5:se6`(TEdit) -> `6:se7`(TEdit) -> `7:se8`(TEdit) -> `8:se9`(TEdit) -> `9:se10`(TEdit) -> `10:se11`(TEdit) -> `11:se12`(TEdit)
  - Wadah `Clientform.Panel1.PageControl1.tso.GroupBox5`: `0:sgas`(TStringGrid) -> `1:sga`(TStringGrid) -> `2:sgss`(TStringGrid) -> `3:sgv`(TStringGrid)
- **`TDIETAUSWAHL`**:
  - Wadah `Dietauswahl`: `0:ComboBox1`(TComboBox) -> `1:ComboBox2`(TComboBox) -> `2:ComboBox3`(TComboBox) -> `3:ComboBox4`(TComboBox) -> `4:ComboBox5`(TComboBox) -> `5:ComboBox6`(TComboBox) -> `6:CheckBox1`(TCheckBox) -> `7:CheckBox2`(TCheckBox) -> `8:BitBtn1`(TBitBtn) -> `9:CancelBtn`(TBitBtn) -> `10:OKBtn`(TBitBtn)
- **`TDIETAUTOMATISCH`**:
  - Wadah `Dietautomatisch`: `0:MaskEdit1`(TMaskEdit) -> `1:Edit1`(TEdit) -> `2:ComboBox1`(TComboBox) -> `3:MaskEdit3`(TMaskEdit) -> `4:GroupBox1`(TGroupBox) -> `5:CheckBox1`(TCheckBox) -> `6:CheckBox2`(TCheckBox) -> `7:CheckBox3`(TCheckBox) -> `8:CheckBox4`(TCheckBox) -> `9:GroupBox2`(TGroupBox) -> `10:BitBtn1`(TBitBtn) -> `11:CancelBtn`(TBitBtn) -> `12:OKBtn`(TBitBtn) -> `13:Edit2`(TEdit) -> `14:UpDown1`(TUpDown)
  - Wadah `Dietautomatisch.GroupBox1`: `0:RadioButton1`(TRadioButton) -> `1:RadioButton2`(TRadioButton) -> `2:RadioButton3`(TRadioButton) -> `3:RadioButton4`(TRadioButton)
  - Wadah `Dietautomatisch.GroupBox2`: `0:RadioButton5`(TRadioButton) -> `1:RadioButton6`(TRadioButton)
- **`TDIE_ZUORDNUNG`**:
  - Wadah `die_zuordnung`: `0:Edit1`(TEdit) -> `1:Memo1`(TMemo) -> `2:ListBox1`(TListBox) -> `3:FileListBox1`(TFileListBox) -> `4:BitBtn2`(TBitBtn) -> `5:RadioGroup1`(TRadioGroup) -> `6:StringGrid1`(TStringGrid) -> `7:GroupBox2`(TGroupBox) -> `8:GroupBox1`(TGroupBox) -> `9:BitBtn3`(TBitBtn) -> `10:BitBtn1`(TBitBtn) -> `11:StringGrid2`(TStringGrid)
  - Wadah `die_zuordnung.GroupBox2`: `0:L_Hinzufuegen`(TButton) -> `1:L_Loeschen`(TButton) -> `2:L_Portion`(TButton)
  - Wadah `die_zuordnung.GroupBox1`: `0:M_Loeschen`(TButton) -> `1:M_Kopieren`(TButton) -> `2:M_Einfuegen`(TButton)
- **`TDOUBLEF`**:
  - Wadah `doublef`: `0:GroupBox1`(TGroupBox) -> `1:BitBtn1`(TBitBtn) -> `2:CheckBox1`(TCheckBox) -> `3:CheckBox2`(TCheckBox) -> `4:GroupBox2`(TGroupBox)
  - Wadah `doublef.GroupBox1`: `0:DriveComboBox1`(TDriveComboBox) -> `1:DirectoryListBox1`(TDirectoryListBox) -> `2:FileListBox1`(TFileListBox)
  - Wadah `doublef.GroupBox2`: `0:DriveComboBox2`(TDriveComboBox) -> `1:DirectoryListBox2`(TDirectoryListBox) -> `2:FileListBox2`(TFileListBox)
- **`TEINKAUF`**:
  - Wadah `Einkauf`: `0:FileListBox1`(TFileListBox) -> `1:DriveComboBox1`(TDriveComboBox) -> `2:DirectoryListBox1`(TDirectoryListBox) -> `3:CheckBox1`(TCheckBox) -> `4:Edit1`(TEdit) -> `5:BitBtn3`(TBitBtn) -> `6:BitBtn2`(TBitBtn) -> `7:BitBtn1`(TBitBtn)
- **`TEMPFEHLUNGEN`**:
  - Wadah `Empfehlungen`: `0:StringGrid1`(TStringGrid) -> `1:FileListBox1`(TFileListBox) -> `2:BitBtn2`(TBitBtn) -> `3:BitBtn3`(TBitBtn) -> `4:Button1`(TButton [TabStop=False]) -> `5:BitBtn1`(TBitBtn) -> `6:Button2`(TButton) -> `7:GroupBox1`(TGroupBox)
  - Wadah `Empfehlungen.GroupBox1`: `0:Cutrow`(TButton) -> `1:Copyrow`(TButton) -> `2:Insertrow`(TButton)
- **`TENERGY`**:
  - Wadah `Energy`: `0:Grundumsatz`(TGroupBox) -> `1:Name`(TEdit) -> `2:RadioGroup1`(TRadioGroup) -> `3:sehrleicht`(TRadioButton) -> `4:leicht`(TRadioButton) -> `5:mittel`(TRadioButton) -> `6:schwer`(TRadioButton) -> `7:sehrschwer`(TRadioButton) -> `8:Info`(TButton) -> `9:GroupBox3`(TGroupBox) -> `10:GroupBox2`(TGroupBox) -> `11:Button2`(TButton) -> `12:BitBtn2`(TBitBtn) -> `13:BitBtn1`(TBitBtn) -> `14:Button3`(TButton)
  - Wadah `Energy.Grundumsatz`: `0:weiblich`(TRadioButton) -> `1:maennlich`(TRadioButton) -> `2:Button5`(TButton) -> `3:Edit1`(TEdit) -> `4:UpDown1`(TUpDown) -> `5:Edit2`(TEdit) -> `6:UpDown2`(TUpDown) -> `7:Edit3`(TEdit) -> `8:UpDown3`(TUpDown)
  - Wadah `Energy.GroupBox3`: `0:Button1`(TButton) -> `1:Button9`(TButton)
  - Wadah `Energy.GroupBox2`: `0:ComboBox1`(TComboBox) -> `1:ComboBox2`(TComboBox) -> `2:ComboBox3`(TComboBox) -> `3:ComboBox4`(TComboBox) -> `4:ComboBox5`(TComboBox) -> `5:ComboBox6`(TComboBox) -> `6:ComboBox7`(TComboBox) -> `7:Panel2`(TPanel) -> `8:Panel3`(TPanel) -> `9:Panel4`(TPanel) -> `10:Panel5`(TPanel) -> `11:Panel6`(TPanel) -> `12:Panel7`(TPanel) -> `13:Panel8`(TPanel) -> `14:Panel9`(TPanel) -> `15:Panel10`(TPanel) -> `16:LZ_Gehen`(TEdit) -> `17:UpDown4`(TUpDown) -> `18:LZ_Schlafen`(TEdit) -> `19:LZ_Essen`(TEdit) -> `20:LZ_Leicht`(TEdit) -> `21:LZ_Fahrrad`(TEdit) -> `22:LZ_Schwimmen`(TEdit) -> `23:LZ_Fitness`(TEdit) -> `24:LZ_Laufen12`(TEdit) -> `25:LZ_Laufen17`(TEdit) -> `26:UpDown5`(TUpDown) -> `27:UpDown6`(TUpDown) -> `28:UpDown7`(TUpDown) -> `29:UpDown8`(TUpDown) -> `30:UpDown9`(TUpDown) -> `31:UpDown10`(TUpDown) -> `32:UpDown11`(TUpDown) -> `33:UpDown12`(TUpDown) -> `34:Edit4`(TEdit) -> `35:UpDown13`(TUpDown) -> `36:Edit5`(TEdit) -> `37:UpDown14`(TUpDown) -> `38:Edit6`(TEdit) -> `39:UpDown15`(TUpDown)
- **`TEPIF`**:
  - Wadah `epif`: `0:Edit1`(TEdit) -> `1:ComboBox1`(TComboBox) -> `2:Edit2`(TEdit) -> `3:Edit3`(TEdit) -> `4:Edit4`(TEdit) -> `5:Edit5`(TEdit) -> `6:ComboBox2`(TComboBox) -> `7:ComboBox3`(TComboBox) -> `8:ComboBox4`(TComboBox) -> `9:ComboBox5`(TComboBox) -> `10:Edit6`(TEdit) -> `11:Edit7`(TEdit) -> `12:Edit8`(TEdit) -> `13:Edit9`(TEdit) -> `14:Edit10`(TEdit) -> `15:Edit11`(TEdit) -> `16:Edit12`(TEdit) -> `17:ComboBox6`(TComboBox) -> `18:ComboBox7`(TComboBox) -> `19:ComboBox8`(TComboBox) -> `20:ComboBox9`(TComboBox) -> `21:ComboBox10`(TComboBox) -> `22:ComboBox11`(TComboBox) -> `23:ComboBox12`(TComboBox) -> `24:BitBtn1`(TBitBtn) -> `25:RadioGroup1`(TRadioGroup)
- **`TEPLAENE_FORM`**:
  - Wadah `eplaene_form`: `0:Eplaene`(TGroupBox)
  - Wadah `eplaene_form.Eplaene`: `0:DriveComboBox1`(TDriveComboBox) -> `1:DirectoryListBox1`(TDirectoryListBox) -> `2:FileListBox1`(TFileListBox) -> `3:Eplaene_OK`(TBitBtn) -> `4:Eplaene_close`(TBitBtn)
- **`TFILTER_FORM`**:
  - Wadah `Filter_Form`: `0:ComboBox1`(TComboBox) -> `1:Button1`(TButton) -> `2:Button2`(TButton) -> `3:Button3`(TButton) -> `4:Button4`(TButton) -> `5:g1`(TEdit) -> `6:g2`(TEdit) -> `7:g3`(TEdit) -> `8:gr`(TEdit) -> `9:kl`(TEdit) -> `10:u1`(TEdit) -> `11:u2`(TEdit) -> `12:u3`(TEdit) -> `13:BitBtn1`(TBitBtn) -> `14:Button5`(TButton)
- **`TFKONVERT`**:
  - Wadah `FKonvert`: `0:DriveComboBox3`(TDriveComboBox) -> `1:DirectoryListBox3`(TDirectoryListBox) -> `2:BitBtn7`(TBitBtn) -> `3:BitBtn8`(TBitBtn) -> `4:BitBtn9`(TBitBtn) -> `5:CheckBox1`(TCheckBox) -> `6:CheckBox2`(TCheckBox) -> `7:CheckBox3`(TCheckBox) -> `8:CheckBox4`(TCheckBox) -> `9:CheckBox5`(TCheckBox) -> `10:CheckBox6`(TCheckBox) -> `11:spe`(TStringGrid)
- **`TFOODSELFORM`**:
  - Wadah `Foodselform`: `0:BitBtn1`(TBitBtn) -> `1:FileListBox1`(TFileListBox)
- **`TGESAMTBLS`**:
  - Wadah `GesamtBls`: `0:StringGrid2`(TStringGrid) -> `1:StringGrid1`(TStringGrid) -> `2:Button3`(TButton) -> `3:Button1`(TButton) -> `4:Button4`(TButton) -> `5:BitBtn2`(TBitBtn) -> `6:BitBtn1`(TBitBtn) -> `7:BitBtn3`(TBitBtn)
- **`TGRAFIKANTHRO`**:
  - Wadah `Grafikanthro`: `0:Button1`(TButton) -> `1:Print`(TButton) -> `2:BitBtn1`(TBitBtn) -> `3:ScrollBox1`(TScrollBox) -> `4:GroupBox1`(TGroupBox)
  - Wadah `Grafikanthro.GroupBox1`: `0:RadioButton1`(TRadioButton) -> `1:RadioButton2`(TRadioButton) -> `2:RadioButton3`(TRadioButton)
- **`TGRAFIKFORM`**:
  - Wadah `GrafikForm`: `0:BitBtn2`(TBitBtn) -> `1:Button1`(TButton) -> `2:Print`(TButton) -> `3:BitBtn1`(TBitBtn) -> `4:ScrollBox1`(TScrollBox)
- **`TGRAFIKFORMG`**:
  - Wadah `GrafikFormG`: `0:Button1`(TButton) -> `1:Print`(TButton) -> `2:BitBtn1`(TBitBtn) -> `3:ScrollBox1`(TScrollBox) -> `4:diaet1`(TEdit) -> `5:diaet2`(TEdit) -> `6:wunschgew`(TEdit) -> `7:UpDown1`(TUpDown) -> `8:UpDown2`(TUpDown) -> `9:UpDown3`(TUpDown) -> `10:GroupBox1`(TGroupBox)
  - Wadah `GrafikFormG.GroupBox1`: `0:sehrleicht`(TRadioButton) -> `1:leicht`(TRadioButton) -> `2:mittel`(TRadioButton) -> `3:schwer`(TRadioButton) -> `4:sehrschwer`(TRadioButton) -> `5:ComboBox1`(TComboBox) -> `6:min`(TEdit) -> `7:UpDown4`(TUpDown)
- **`TGRAFIKFORMN`**:
  - Wadah `GrafikFormN`: `0:ComboBox1`(TComboBox) -> `1:GroupBox1`(TGroupBox) -> `2:Button1`(TButton) -> `3:Print`(TButton) -> `4:BitBtn1`(TBitBtn) -> `5:ScrollBox1`(TScrollBox) -> `6:FileListBox1`(TFileListBox) -> `7:DirectoryListBox1`(TDirectoryListBox) -> `8:DriveComboBox1`(TDriveComboBox)
  - Wadah `GrafikFormN.GroupBox1`: `0:RadioButton1`(TRadioButton) -> `1:RadioButton2`(TRadioButton)
- **`TGRAFIK_DBFORM`**:
  - Wadah `Grafik_dbform`: `0:Button1`(TButton) -> `1:BitBtn1`(TBitBtn) -> `2:Titeltext`(TEdit) -> `3:yachsetext`(TEdit) -> `4:xachsetext`(TEdit)
- **`TINTERVIEW`**:
  - Wadah `Interview`: `0:Outline1`(TOutline) -> `1:Panel1`(TPanel) -> `2:ListBox1`(TListBox) -> `3:BitBtn2`(TBitBtn)
  - Wadah `Interview.Panel1`: `0:Button1`(TButton) -> `1:Button2`(TButton) -> `2:Button3`(TButton) -> `3:Button6`(TButton) -> `4:Button5`(TButton) -> `5:Button4`(TButton) -> `6:Button7`(TButton) -> `7:Button8`(TButton) -> `8:Button9`(TButton) -> `9:Hinzufuegen`(TButton) -> `10:Ersetzen`(TButton) -> `11:Inhaltsstoffe`(TButton) -> `12:Rezept`(TButton) -> `13:Oeffnen`(TButton) -> `14:Speichern`(TButton) -> `15:Uberfuhren`(TButton) -> `16:BitBtn3`(TBitBtn) -> `17:BitBtn1`(TBitBtn)
- **`TINTRO`**:
  - Wadah `Intro`: `0:BitBtn3`(TBitBtn)
- **`TLEBENSMITTEL`**:
  - Wadah `Lebensmittel`: `0:StringGrid2`(TStringGrid) -> `1:Button2`(TButton) -> `2:Button7`(TButton) -> `3:Button6`(TButton) -> `4:Button1`(TButton) -> `5:Button3`(TButton) -> `6:Button5`(TButton) -> `7:BitBtn3`(TBitBtn) -> `8:BitBtn2`(TBitBtn) -> `9:BitBtn1`(TBitBtn) -> `10:StringGrid1`(TStringGrid) -> `11:Button4`(TButton) -> `12:Button8`(TButton) -> `13:Memo1`(TMemo) -> `14:BitBtn4`(TBitBtn)
- **`TLEBENSMITTELWAHL`**:
  - Wadah `Lebensmittelwahl`: `0:LM_Wahl`(TStringGrid) -> `1:Button1`(TButton) -> `2:Button2`(TButton) -> `3:BitBtn1`(TBitBtn)
- **`TLM_BILD`**: *(Tanpa kontrol ber-`TabOrder` — mis. form gambar murni)*
- **`TLP_FORM`**:
  - Wadah `LP_form`: `0:ComboBox1`(TComboBox) -> `1:RadioButton1`(TRadioButton) -> `2:RadioButton2`(TRadioButton) -> `3:StringGrid1`(TStringGrid) -> `4:StringGrid2`(TStringGrid) -> `5:FileListBox1`(TFileListBox) -> `6:BitBtn1`(TBitBtn) -> `7:BitBtn2`(TBitBtn) -> `8:StringGrid3`(TStringGrid) -> `9:FileListBox2`(TFileListBox) -> `10:Button2`(TButton) -> `11:Button3`(TButton) -> `12:Button4`(TButton) -> `13:BitBtn3`(TBitBtn)
- **`TMAIN`**:
  - Wadah `Main`: `0:ListBox2`(TListBox) -> `1:Panel1`(TPanel) -> `2:BitBtn1`(TBitBtn) -> `3:ListBox1`(TListBox) -> `4:StringGrid1`(TStringGrid) -> `5:SG6`(TStringGrid) -> `6:StringGrid6`(TStringGrid) -> `7:Diet_FileListBox`(TFileListBox)
  - Wadah `Main.Panel1`: `0:ComboBox1`(TComboBox) -> `1:Portion`(TButton) -> `2:GroupBox1`(TGroupBox) -> `3:UpDown1`(TUpDown) -> `4:Edit1`(TEdit)
- **`TMAINFORM`**:
  - Wadah `MainForm`: `0:SpeedBar`(TPanel) -> `1:Ruler`(TPanel) -> `2:RichEdit1`(TRichEdit [TabStop=False])
  - Wadah `MainForm.SpeedBar`: `0:FontName`(TComboBox [TabStop=False]) -> `1:FontSize`(TEdit [TabStop=False]) -> `2:UpDown1`(TUpDown)
- **`TMANALYS`**:
  - Wadah `Manalys`: `0:FileListBox1`(TFileListBox) -> `1:DriveComboBox1`(TDriveComboBox) -> `2:DirectoryListBox1`(TDirectoryListBox) -> `3:Textausgabe`(TRadioButton) -> `4:Excel`(TRadioButton) -> `5:Grafikausgabe`(TRadioButton) -> `6:AusgabeLM`(TCheckBox) -> `7:Kommentar1`(TCheckBox) -> `8:OKBtn`(TBitBtn) -> `9:CancelBtn`(TBitBtn) -> `10:BitBtn1`(TBitBtn) -> `11:Mahlzeitenanalyse`(TCheckBox) -> `12:Nicht_Berechenbar`(TCheckBox) -> `13:GroupBox1`(TGroupBox)
  - Wadah `Manalys.GroupBox1`: `0:RadioGroup1`(TRadioGroup) -> `1:AusgabeLM_Excel`(TCheckBox) -> `2:Aufloesung_Rez`(TCheckBox)
- **`TMERGE_FORM`**:
  - Wadah `Merge_Form`: `0:GroupBox1`(TGroupBox) -> `1:BitBtn1`(TBitBtn)
  - Wadah `Merge_Form.GroupBox1`: `0:DriveComboBox1`(TDriveComboBox) -> `1:DirectoryListBox1`(TDirectoryListBox) -> `2:FileListBox1`(TFileListBox)
- **`TNAEHRSTOFFWAHL`**:
  - Wadah `Naehrstoffwahl`: `0:VerfugbNst`(TListBox) -> `1:AngezNst`(TListBox) -> `2:BitBtn1`(TBitBtn) -> `3:BitBtn2`(TBitBtn) -> `4:BitBtn3`(TBitBtn) -> `5:RadioButton1`(TRadioButton) -> `6:RadioButton2`(TRadioButton) -> `7:RadioButton3`(TRadioButton) -> `8:RadioButton4`(TRadioButton) -> `9:RadioButton5`(TRadioButton) -> `10:RadioButton6`(TRadioButton) -> `11:Edit1`(TEdit) -> `12:Edit2`(TEdit) -> `13:Edit3`(TEdit) -> `14:Edit4`(TEdit) -> `15:Edit5`(TEdit) -> `16:Edit6`(TEdit) -> `17:RadioButton7`(TRadioButton) -> `18:Edit7`(TEdit) -> `19:Button2`(TButton) -> `20:Button1`(TButton)
- **`TOPTIONEN`**:
  - Wadah `Optionen`: `0:GroupBox1`(TGroupBox) -> `1:GroupBox6`(TGroupBox) -> `2:GroupBox3`(TGroupBox) -> `3:GroupBox2`(TGroupBox) -> `4:CheckBox5`(TCheckBox) -> `5:Button1`(TButton) -> `6:BitBtn3`(TBitBtn) -> `7:BitBtn2`(TBitBtn) -> `8:BitBtn1`(TBitBtn)
  - Wadah `Optionen.GroupBox6`: `0:Button5`(TButton) -> `1:ComboBox1`(TComboBox) -> `2:Button3`(TButton) -> `3:Edit3`(TEdit [TabStop=False]) -> `4:Button4`(TButton) -> `5:Edit4`(TEdit [TabStop=False])
  - Wadah `Optionen.GroupBox1`: `0:GroupBox4`(TGroupBox) -> `1:GroupBox5`(TGroupBox)
  - Wadah `Optionen.GroupBox1.GroupBox4`: `0:Edit1`(TEdit) -> `1:Edit2`(TEdit) -> `2:CheckBox6`(TCheckBox) -> `3:RadioButton3`(TRadioButton) -> `4:FileListBox1`(TFileListBox)
  - Wadah `Optionen.GroupBox1.GroupBox5`: `0:RadioButton1`(TRadioButton) -> `1:Edit5`(TEdit)
  - Wadah `Optionen.GroupBox2`: `0:kJ`(TRadioButton) -> `1:kcal`(TRadioButton)
  - Wadah `Optionen.GroupBox3`: `0:RadioButton5`(TRadioButton) -> `1:RadioButton4`(TRadioButton)
- **`TPORTIONEN`**:
  - Wadah `Portionen`: `0:StringGrid2`(TStringGrid) -> `1:Button2`(TButton) -> `2:BitBtn2`(TBitBtn) -> `3:BitBtn1`(TBitBtn) -> `4:Panel1`(TPanel) -> `5:Button1`(TButton) -> `6:Edit1`(TEdit)
  - Wadah `Portionen.Panel1`: `0:daily`(TRadioButton) -> `1:weekly`(TRadioButton) -> `2:monthly`(TRadioButton) -> `3:GroupBox1`(TGroupBox)
- **`TPORTIONSGROESSEN`**:
  - Wadah `Portionsgroessen`: `0:StringGrid1`(TStringGrid) -> `1:BitBtn1`(TBitBtn) -> `2:BitBtn2`(TBitBtn) -> `3:BitBtn5`(TBitBtn) -> `4:Button5`(TButton) -> `5:BitBtn4`(TBitBtn) -> `6:BitBtn3`(TBitBtn) -> `7:ListBox1`(TListBox)
- **`TPORTIONSIZE`**:
  - Wadah `PortionSize`: `0:BitBtn1`(TBitBtn)
- **`TREZEPTE`**:
  - Wadah `Rezepte`: `0:ListBox1`(TListBox) -> `1:Memo1`(TMemo) -> `2:BitBtn3`(TBitBtn) -> `3:BitBtn1`(TBitBtn) -> `4:rz`(TStringGrid) -> `5:GroupBox1`(TGroupBox) -> `6:Ausbeute`(TStringGrid) -> `7:Edit1`(TEdit) -> `8:BitBtn2`(TBitBtn) -> `9:GroupBox2`(TGroupBox) -> `10:GroupBox3`(TGroupBox)
  - Wadah `Rezepte.GroupBox1`: `0:Button3`(TButton) -> `1:Button4`(TButton) -> `2:Button2`(TButton) -> `3:Button1`(TButton)
  - Wadah `Rezepte.GroupBox2`: `0:Button5`(TButton) -> `1:Button6`(TButton) -> `2:Button7`(TButton)
  - Wadah `Rezepte.GroupBox3`: `0:GroupBox4`(TGroupBox) -> `1:GroupBox5`(TGroupBox) -> `2:GroupBox6`(TGroupBox) -> `3:NE15`(TButton)
  - Wadah `Rezepte.GroupBox3.GroupBox4`: `0:NE01`(TButton) -> `1:NE02`(TButton) -> `2:NE03`(TButton) -> `3:NE04`(TButton) -> `4:NE05`(TButton) -> `5:NE06`(TButton)
  - Wadah `Rezepte.GroupBox3.GroupBox5`: `0:NE07`(TButton) -> `1:NE08`(TButton) -> `2:NE09`(TButton) -> `3:NE10`(TButton) -> `4:NE11`(TButton)
  - Wadah `Rezepte.GroupBox3.GroupBox6`: `0:NE12`(TButton) -> `1:NE13`(TButton) -> `2:NE14`(TButton)
- **`TSB_FORM`**:
  - Wadah `SB_form`: `0:sb_group`(TGroupBox) -> `1:ds_group`(TGroupBox) -> `2:sb_neu`(TButton) -> `3:sb_aendern`(TButton) -> `4:Serienbrief_erstellen`(TBitBtn) -> `5:BitBtn1`(TBitBtn)
  - Wadah `SB_form.sb_group`: `0:FileListBox_sb`(TFileListBox)
  - Wadah `SB_form.ds_group`: `0:ListBox_ds`(TListBox)
- **`TSEARCH`**:
  - Wadah `Search`: `0:ListBox1`(TListBox) -> `1:StringGrid1`(TStringGrid) -> `2:TrackBar1`(TTrackBar) -> `3:BitBtn3`(TBitBtn) -> `4:BitBtn2`(TBitBtn) -> `5:BitBtn1`(TBitBtn) -> `6:CheckBox1`(TCheckBox) -> `7:CheckBox2`(TCheckBox) -> `8:ComboBox1`(TComboBox) -> `9:Button1`(TButton)
- **`TSERIENBRIEF`**:
  - Wadah `Serienbrief`: `0:ListBox1`(TListBox) -> `1:BitBtn1`(TBitBtn) -> `2:BitBtn3`(TBitBtn) -> `3:BitBtn4`(TBitBtn) -> `4:BitBtn2`(TBitBtn) -> `5:Button1`(TButton) -> `6:FileListBox1`(TFileListBox) -> `7:FileListBox2`(TFileListBox) -> `8:GroupBox1`(TGroupBox)
- **`TSORT_FORM`**:
  - Wadah `Sort_Form`: `0:ComboBox1`(TComboBox) -> `1:BitBtn1`(TBitBtn) -> `2:ComboBox2`(TComboBox) -> `3:BitBtn2`(TBitBtn)
- **`TUBERSCHRIFTEN`**:
  - Wadah `Uberschriften`: `0:Uberschr`(TListBox) -> `1:OKBtn`(TBitBtn) -> `2:CancelBtn`(TBitBtn)

### C. Audit Posisi Relatif `TLabel` terhadap Input, Kuadran Spasial, dan Properti Wadah/Direct-Manipulation (Seluruh Form Aktif Grup A & B)

#### Spasial & Label `TMAIN`
| Label (`Name`) | Caption DFM | Induk Wadah | Kuadran | Relasi Posisi terhadap Kontrol Input (`Kiri`/`Atas`/`Kanan`) |
| :-- | :-- | :-- | :-- | :-- |
| `Label1` | Tage | `Panel1` | Atas-Tengah | KANAN `UpDown1` |
| `Label2` |  | `Panel1` | Atas-Kiri | KANAN `ComboBox1` |

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `StringGrid1` | `TStringGrid` | `Main` | Tengah-Tengah | `[0, 57, 800, 654]` | `TabOrder=4, Align=alLeft, OnDblClick=StringGrid1DblClick, OnKeyDown=StringGrid1KeyDown` |
| `Panel1` | `TPanel` | `Main` | Atas-Tengah | `[0, 0, 1045, 57]` | `TabOrder=1, Align=alTop` |
| `Portion` | `TButton` | `Panel1` | Atas-Kiri | `[286, 30, 61, 25]` | `TabOrder=1` |
| `ComboBox1` | `TComboBox` | `Panel1` | Atas-Kiri | `[4, 30, 185, 24]` | `TabOrder=0` |
| `GroupBox1` | `TGroupBox` | `Panel1` | Atas-Kanan | `[873, 1, 171, 55]` | `TabOrder=2, Align=alRight` |
| `UpDown1` | `TUpDown` | `Panel1` | Atas-Tengah | `[383, 30, 16, 24]` | `TabOrder=3` |
| `Edit1` | `TEdit` | `Panel1` | Atas-Tengah | `[358, 30, 25, 24]` | `TabOrder=4` |
| `ListBox1` | `TListBox` | `Main` | Tengah-Kanan | `[845, 57, 200, 654]` | `TabOrder=3, Align=alRight` |
| `ListBox2` | `TListBox` | `Main` | Tengah-Kiri | `[116, 112, 311, 289]` | `TabOrder=0` |
| `BitBtn1` | `TBitBtn` | `Main` | Tengah-Tengah | `[342, 368, 75, 25]` | `TabOrder=2, Kind=bkOK` |
| `SG6` | `TStringGrid` | `Main` | Atas-Tengah | `[640, 144, 113, 73]` | `TabOrder=5` |
| `StringGrid6` | `TStringGrid` | `Main` | Tengah-Kanan | `[696, 232, 73, 57]` | `TabOrder=6` |
| `Diet_FileListBox` | `TFileListBox` | `Main` | Atas-Tengah | `[440, 96, 145, 97]` | `TabOrder=7` |

#### Spasial & Label `TMAINFORM`
| Label (`Name`) | Caption DFM | Induk Wadah | Kuadran | Relasi Posisi terhadap Kontrol Input (`Kiri`/`Atas`/`Kanan`) |
| :-- | :-- | :-- | :-- | :-- |
| `FirstInd` | ê | `Ruler` | Atas-Kiri | standalone/header |
| `LeftInd` | é | `Ruler` | Atas-Kiri | standalone/header |
| `RightInd` | ñ | `Ruler` | Atas-Kanan | standalone/header |

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `SpeedBar` | `TPanel` | `MainForm` | Atas-Tengah | `[0, 0, 617, 32]` | `TabOrder=0, Align=alTop, BevelOuter=bvNone` |
| `Bevel1` | `TBevel` | `SpeedBar` | Atas-Tengah | `[0, 0, 617, 2]` | `Align=alTop` |
| `FontName` | `TComboBox` | `SpeedBar` | Atas-Tengah | `[218, 6, 131, 24]` | `TabOrder=0, TabStop=False` |
| `FontSize` | `TEdit` | `SpeedBar` | Atas-Tengah | `[352, 6, 31, 24]` | `TabOrder=1, TabStop=False` |
| `UpDown1` | `TUpDown` | `SpeedBar` | Atas-Tengah | `[383, 6, 15, 24]` | `TabOrder=2` |
| `Ruler` | `TPanel` | `MainForm` | Atas-Tengah | `[0, 32, 617, 26]` | `TabOrder=1, Align=alTop, BevelOuter=bvNone, BevelInner=bvLowered` |
| `FirstInd` | `TLabel` | `Ruler` | Atas-Kiri | `[2, 2, 10, 9]` | `OnMouseDown=RulerItemMouseDown` |
| `LeftInd` | `TLabel` | `Ruler` | Atas-Kiri | `[2, 12, 10, 11]` | `OnMouseDown=RulerItemMouseDown` |
| `RightInd` | `TLabel` | `Ruler` | Atas-Kanan | `[575, 14, 9, 12]` | `OnMouseDown=RulerItemMouseDown` |
| `RichEdit1` | `TRichEdit` | `MainForm` | Tengah-Tengah | `[0, 58, 617, 284]` | `TabOrder=2, TabStop=False, Align=alClient, ScrollBars=ssBoth` |

#### Spasial & Label `TINTRO`
| Label (`Name`) | Caption DFM | Induk Wadah | Kuadran | Relasi Posisi terhadap Kontrol Input (`Kiri`/`Atas`/`Kanan`) |
| :-- | :-- | :-- | :-- | :-- |
| `Label5` |  | `Intro` | Tengah-Tengah | standalone/header |
| `Label1` | EBISpro für Windows | `Intro` | Atas-Tengah | standalone/header |
| `Label2` | Copyright © 2004 Dr. J. Erhardt, Version 5.0 | `Intro` | Atas-Tengah | standalone/header |
| `Label3` | Lizensiert für | `Intro` | Tengah-Tengah | standalone/header |
| `Label4` |  | `Intro` | Bawah-Tengah | standalone/header |
| `Label6` |  | `Intro` | Bawah-Tengah | standalone/header |
| `Label7` | mail@nutrisurvey.de | `Intro` | Tengah-Kiri | standalone/header |
| `Label8` | www.ebispro.de | `Intro` | Tengah-Kanan | standalone/header |
| `Label9` | Internet: | `Intro` | Tengah-Tengah | standalone/header |
| `Label10` | E-Mail: | `Intro` | Tengah-Kiri | standalone/header |
| `Label11` | Entwickelt an der Universität Hohenheim, Stuttgart | `Intro` | Atas-Tengah | standalone/header |
| `Label12` |  | `Intro` | Bawah-Tengah | standalone/header |

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `BitBtn3` | `TBitBtn` | `Intro` | Bawah-Tengah | `[207, 301, 85, 25]` | `TabOrder=0, Kind=bkOK` |

#### Spasial & Label `TUBERSCHRIFTEN`
*(Tidak memiliki `TLabel`)*

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `OKBtn` | `TBitBtn` | `Uberschriften` | Atas-Kanan | `[226, 10, 80, 25]` | `TabOrder=1, Kind=bkOK` |
| `CancelBtn` | `TBitBtn` | `Uberschriften` | Atas-Kanan | `[226, 43, 80, 25]` | `TabOrder=2, Kind=bkCancel` |
| `Uberschr` | `TListBox` | `Uberschriften` | Tengah-Tengah | `[16, 8, 193, 113]` | `TabOrder=0, OnDblClick=OKBtnClick` |

#### Spasial & Label `TLEBENSMITTELWAHL`
*(Tidak memiliki `TLabel`)*

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `LM_Wahl` | `TStringGrid` | `Lebensmittelwahl` | Tengah-Tengah | `[0, 40, 745, 480]` | `TabOrder=0, Align=alBottom, OnDblClick=LM_WahlDblClick, OnKeyPress=LM_WahlKeyPress` |
| `Button1` | `TButton` | `Lebensmittelwahl` | Atas-Kiri | `[95, 2, 85, 25]` | `TabOrder=1` |
| `Button2` | `TButton` | `Lebensmittelwahl` | Atas-Kiri | `[5, 2, 85, 25]` | `TabOrder=2` |
| `BitBtn1` | `TBitBtn` | `Lebensmittelwahl` | Atas-Kiri | `[185, 2, 85, 25]` | `TabOrder=3` |

#### Spasial & Label `TLM_BILD`
*(Tidak memiliki `TLabel`)*

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `Image1` | `TImage` | `LM_bild` | Tengah-Tengah | `[0, 0, 589, 406]` | `Align=alClient` |

#### Spasial & Label `TPORTIONEN`
*(Tidak memiliki `TLabel`)*

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `StringGrid2` | `TStringGrid` | `Portionen` | Tengah-Tengah | `[0, 0, 401, 350]` | `TabOrder=0, Align=alClient, OnDblClick=StringGrid2DblClick, OnKeyPress=StringGrid2KeyPress` |
| `BitBtn1` | `TBitBtn` | `Portionen` | Bawah-Kanan | `[287, 302, 85, 25]` | `TabOrder=3, Kind=bkOK` |
| `Panel1` | `TPanel` | `Portionen` | Atas-Kanan | `[272, 10, 113, 167]` | `TabOrder=4` |
| `daily` | `TRadioButton` | `Panel1` | Atas-Kanan | `[10, 5, 63, 17]` | `TabOrder=0` |
| `weekly` | `TRadioButton` | `Panel1` | Atas-Kanan | `[10, 21, 87, 17]` | `TabOrder=1` |
| `monthly` | `TRadioButton` | `Panel1` | Atas-Kanan | `[10, 37, 79, 17]` | `TabOrder=2` |
| `GroupBox1` | `TGroupBox` | `Panel1` | Tengah-Kanan | `[10, 62, 97, 97]` | `TabOrder=3` |
| `Edit1` | `TEdit` | `Portionen` | Tengah-Kanan | `[282, 211, 99, 21]` | `TabOrder=6` |
| `Button1` | `TButton` | `Portionen` | Tengah-Kanan | `[287, 181, 85, 25]` | `TabOrder=5` |
| `Button2` | `TButton` | `Portionen` | Bawah-Kanan | `[287, 240, 85, 25]` | `TabOrder=1` |
| `BitBtn2` | `TBitBtn` | `Portionen` | Bawah-Kanan | `[287, 272, 85, 25]` | `TabOrder=2, Kind=bkCancel` |

#### Spasial & Label `TPORTIONSIZE`
| Label (`Name`) | Caption DFM | Induk Wadah | Kuadran | Relasi Posisi terhadap Kontrol Input (`Kiri`/`Atas`/`Kanan`) |
| :-- | :-- | :-- | :-- | :-- |
| `Label1` |  | `PortionSize` | Tengah-Kiri | standalone/header |
| `Label2` |  | `PortionSize` | Tengah-Tengah | standalone/header |
| `Label3` |  | `PortionSize` | Tengah-Kanan | standalone/header |
| `Label4` |  | `PortionSize` | Bawah-Kiri | standalone/header |
| `Label5` |  | `PortionSize` | Bawah-Tengah | standalone/header |
| `Label6` |  | `PortionSize` | Bawah-Kanan | standalone/header |

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `Shape1` | `TShape` | `PortionSize` | Atas-Kiri | `[12, 20, 141, 149]` | `OnMouseDown=Shape1MouseDown` |
| `Shape2` | `TShape` | `PortionSize` | Atas-Tengah | `[180, 20, 141, 141]` | `OnMouseDown=Shape2MouseDown` |
| `Shape3` | `TShape` | `PortionSize` | Atas-Kanan | `[344, 16, 145, 145]` | `OnMouseDown=Shape3MouseDown` |
| `Shape4` | `TShape` | `PortionSize` | Bawah-Kiri | `[8, 216, 153, 153]` | `OnMouseDown=Shape4MouseDown` |
| `Shape5` | `TShape` | `PortionSize` | Bawah-Tengah | `[176, 216, 153, 153]` | `OnMouseDown=Shape5MouseDown` |
| `Shape6` | `TShape` | `PortionSize` | Bawah-Kanan | `[336, 216, 153, 153]` | `OnMouseDown=Shape6MouseDown` |
| `Shape7` | `TShape` | `PortionSize` | Atas-Kanan | `[506, 18, 103, 45]` | `OnMouseDown=Shape7MouseDown` |
| `Shape8` | `TShape` | `PortionSize` | Atas-Kanan | `[504, 72, 105, 45]` | `OnMouseDown=Shape8MouseDown` |
| `Shape9` | `TShape` | `PortionSize` | Tengah-Kanan | `[504, 128, 105, 49]` | `OnMouseDown=Shape9MouseDown` |
| `Shape10` | `TShape` | `PortionSize` | Tengah-Kanan | `[504, 184, 105, 49]` | `OnMouseDown=Shape10MouseDown` |
| `Shape11` | `TShape` | `PortionSize` | Tengah-Kanan | `[504, 240, 105, 49]` | `OnMouseDown=Shape11MouseDown` |
| `BitBtn1` | `TBitBtn` | `PortionSize` | Bawah-Kanan | `[518, 345, 80, 25]` | `TabOrder=0, Kind=bkOK` |

#### Spasial & Label `TENERGY`
| Label (`Name`) | Caption DFM | Induk Wadah | Kuadran | Relasi Posisi terhadap Kontrol Input (`Kiri`/`Atas`/`Kanan`) |
| :-- | :-- | :-- | :-- | :-- |
| `Label13` | Label13 | `Energy` | Atas-Kiri | ATAS `sehrleicht` |
| `Label11` | Fett% | `Energy` | Tengah-Kiri | BAWAH `sehrschwer` |
| `Label1` | Alter | `Grundumsatz` | Atas-Kiri | KANAN `UpDown1` |
| `Label2` | Größe | `Grundumsatz` | Atas-Kiri | KANAN `UpDown2` |
| `Label3` | Gewicht (kg) | `Grundumsatz` | Tengah-Kiri | KANAN `UpDown3` |
| `Label20` | Name | `Grundumsatz` | Atas-Kiri | ATAS `Edit1` |
| `Label7` | Grundumsatz | `GroupBox3` | Tengah-Kiri | standalone/header |
| `GU_Label` | GU_Label | `GroupBox3` | Tengah-Kiri | standalone/header |
| `Label9` | Summe: | `GroupBox3` | Tengah-Kiri | standalone/header |
| `Label59` | Empfehlung: | `GroupBox3` | Bawah-Tengah | standalone/header |
| `Label60` | (height-100)*0.9 | `GroupBox3` | Bawah-Tengah | standalone/header |
| `Label42` | BMI | `GroupBox3` | Bawah-Kiri | standalone/header |
| `Label8` | Leistungsumsatz | `GroupBox3` | Tengah-Kiri | standalone/header |
| `LU_Label` | LU_Label | `GroupBox3` | Tengah-Kiri | standalone/header |
| `Summe_Label` | Summe_Label | `GroupBox3` | Tengah-Tengah | standalone/header |
| `Empfehlung` | Empfehlung | `GroupBox3` | Bawah-Tengah | standalone/header |
| `Label52` | Label52 | `GroupBox3` | Bawah-Kiri | standalone/header |
| `LU_Schlafen` | Schlafen | `GroupBox2` | Atas-Kanan | KANAN `UpDown4` |
| `LU_Essen` | Sitzen | `GroupBox2` | Atas-Tengah | ATAS `ComboBox1` |
| `Label4` | min | `GroupBox2` | Atas-Tengah | ATAS `LZ_Schlafen` |
| `Label6` | Energieverbrauch | `GroupBox2` | Atas-Kanan | dekat `UpDown4` |
| `Label16` | Kcal/day | `GroupBox2` | Atas-Kanan | dekat `ComboBox1` |
| `Label5` | Fett% | `GroupBox2` | Bawah-Tengah | KANAN `UpDown13` |
| `Label10` | Taille cm | `GroupBox2` | Bawah-Kanan | KANAN `UpDown14` |
| `Label12` | Hüfte cm | `GroupBox2` | Bawah-Kanan | KANAN `UpDown15` |

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `Grundumsatz` | `TGroupBox` | `Energy` | Atas-Kiri | `[0, 0, 345, 193]` | `TabOrder=0` |
| `weiblich` | `TRadioButton` | `Grundumsatz` | Atas-Kiri | `[137, 78, 59, 17]` | `TabOrder=0` |
| `maennlich` | `TRadioButton` | `Grundumsatz` | Atas-Kiri | `[137, 104, 65, 17]` | `TabOrder=1` |
| `Button5` | `TButton` | `Grundumsatz` | Tengah-Tengah | `[181, 168, 180, 25]` | `TabOrder=2` |
| `Edit1` | `TEdit` | `Grundumsatz` | Atas-Kiri | `[9, 78, 33, 21]` | `TabOrder=3` |
| `UpDown1` | `TUpDown` | `Grundumsatz` | Atas-Kiri | `[42, 78, 16, 21]` | `TabOrder=4` |
| `Edit2` | `TEdit` | `Grundumsatz` | Atas-Kiri | `[9, 114, 33, 21]` | `TabOrder=5` |
| `UpDown2` | `TUpDown` | `Grundumsatz` | Atas-Kiri | `[42, 114, 16, 21]` | `TabOrder=6` |
| `Edit3` | `TEdit` | `Grundumsatz` | Tengah-Kiri | `[9, 150, 33, 21]` | `TabOrder=7` |
| `UpDown3` | `TUpDown` | `Grundumsatz` | Tengah-Kiri | `[42, 150, 16, 21]` | `TabOrder=8` |
| `Name` | `TEdit` | `Energy` | Atas-Kiri | `[9, 36, 193, 21]` | `TabOrder=1` |
| `RadioGroup1` | `TRadioGroup` | `Energy` | Atas-Tengah | `[220, 14, 113, 168]` | `TabOrder=2` |
| `sehrleicht` | `TRadioButton` | `Energy` | Atas-Tengah | `[238, 37, 73, 17]` | `TabOrder=3` |
| `leicht` | `TRadioButton` | `Energy` | Atas-Tengah | `[238, 58, 87, 17]` | `TabOrder=4` |
| `mittel` | `TRadioButton` | `Energy` | Atas-Tengah | `[238, 79, 65, 17]` | `TabOrder=5` |
| `schwer` | `TRadioButton` | `Energy` | Atas-Tengah | `[238, 100, 65, 17]` | `TabOrder=6` |
| `sehrschwer` | `TRadioButton` | `Energy` | Atas-Tengah | `[238, 121, 81, 17]` | `TabOrder=7` |
| `Info` | `TButton` | `Energy` | Tengah-Tengah | `[239, 151, 63, 20]` | `TabOrder=8` |
| `GroupBox3` | `TGroupBox` | `Energy` | Bawah-Kiri | `[0, 216, 345, 173]` | `TabOrder=9` |
| `Button1` | `TButton` | `GroupBox3` | Bawah-Kiri | `[8, 138, 145, 25]` | `TabOrder=0` |
| `Button9` | `TButton` | `GroupBox3` | Bawah-Tengah | `[165, 138, 145, 25]` | `TabOrder=1` |
| `GroupBox2` | `TGroupBox` | `Energy` | Tengah-Kanan | `[356, 0, 350, 361]` | `TabOrder=10` |
| `ComboBox1` | `TComboBox` | `GroupBox2` | Atas-Kanan | `[98, 105, 164, 21]` | `TabOrder=0` |
| `ComboBox2` | `TComboBox` | `GroupBox2` | Tengah-Kanan | `[98, 135, 164, 21]` | `TabOrder=1` |
| `ComboBox3` | `TComboBox` | `GroupBox2` | Tengah-Kanan | `[98, 165, 164, 21]` | `TabOrder=2` |
| `ComboBox4` | `TComboBox` | `GroupBox2` | Tengah-Kanan | `[98, 195, 164, 21]` | `TabOrder=3` |
| `ComboBox5` | `TComboBox` | `GroupBox2` | Tengah-Kanan | `[98, 225, 164, 21]` | `TabOrder=4` |
| `ComboBox6` | `TComboBox` | `GroupBox2` | Bawah-Kanan | `[98, 255, 164, 21]` | `TabOrder=5` |
| `ComboBox7` | `TComboBox` | `GroupBox2` | Bawah-Kanan | `[98, 285, 164, 21]` | `TabOrder=6` |
| `Panel2` | `TPanel` | `GroupBox2` | Atas-Kanan | `[287, 45, 45, 21]` | `TabOrder=7` |
| `Panel3` | `TPanel` | `GroupBox2` | Atas-Kanan | `[287, 75, 45, 21]` | `TabOrder=8` |
| `Panel4` | `TPanel` | `GroupBox2` | Atas-Kanan | `[287, 105, 45, 21]` | `TabOrder=9` |
| `Panel5` | `TPanel` | `GroupBox2` | Tengah-Kanan | `[287, 135, 45, 21]` | `TabOrder=10` |
| `Panel6` | `TPanel` | `GroupBox2` | Tengah-Kanan | `[287, 165, 45, 21]` | `TabOrder=11` |
| `Panel7` | `TPanel` | `GroupBox2` | Tengah-Kanan | `[287, 195, 45, 21]` | `TabOrder=12` |
| `Panel8` | `TPanel` | `GroupBox2` | Tengah-Kanan | `[287, 225, 45, 21]` | `TabOrder=13` |
| `Panel9` | `TPanel` | `GroupBox2` | Bawah-Kanan | `[287, 255, 45, 21]` | `TabOrder=14` |
| `Panel10` | `TPanel` | `GroupBox2` | Bawah-Kanan | `[287, 285, 45, 21]` | `TabOrder=15` |
| `LZ_Gehen` | `TEdit` | `GroupBox2` | Tengah-Tengah | `[12, 135, 45, 21]` | `TabOrder=16` |
| `UpDown4` | `TUpDown` | `GroupBox2` | Atas-Tengah | `[57, 45, 15, 21]` | `TabOrder=17` |
| `LZ_Schlafen` | `TEdit` | `GroupBox2` | Atas-Tengah | `[12, 45, 45, 21]` | `TabOrder=18` |
| `LZ_Essen` | `TEdit` | `GroupBox2` | Atas-Tengah | `[12, 75, 45, 21]` | `TabOrder=19` |
| `LZ_Leicht` | `TEdit` | `GroupBox2` | Atas-Tengah | `[12, 105, 45, 21]` | `TabOrder=20` |
| `LZ_Fahrrad` | `TEdit` | `GroupBox2` | Tengah-Tengah | `[12, 165, 45, 21]` | `TabOrder=21` |
| `LZ_Schwimmen` | `TEdit` | `GroupBox2` | Tengah-Tengah | `[12, 195, 45, 21]` | `TabOrder=22` |
| `LZ_Fitness` | `TEdit` | `GroupBox2` | Tengah-Tengah | `[12, 225, 45, 21]` | `TabOrder=23` |
| `LZ_Laufen12` | `TEdit` | `GroupBox2` | Bawah-Tengah | `[12, 255, 45, 21]` | `TabOrder=24` |
| `LZ_Laufen17` | `TEdit` | `GroupBox2` | Bawah-Tengah | `[12, 285, 45, 21]` | `TabOrder=25` |
| `UpDown5` | `TUpDown` | `GroupBox2` | Tengah-Tengah | `[57, 135, 15, 21]` | `TabOrder=26` |
| `UpDown6` | `TUpDown` | `GroupBox2` | Atas-Tengah | `[57, 75, 16, 21]` | `TabOrder=27` |
| `UpDown7` | `TUpDown` | `GroupBox2` | Atas-Tengah | `[57, 105, 16, 21]` | `TabOrder=28` |
| `UpDown8` | `TUpDown` | `GroupBox2` | Tengah-Tengah | `[57, 165, 16, 21]` | `TabOrder=29` |
| `UpDown9` | `TUpDown` | `GroupBox2` | Tengah-Tengah | `[57, 195, 16, 21]` | `TabOrder=30` |
| `UpDown10` | `TUpDown` | `GroupBox2` | Tengah-Tengah | `[57, 225, 16, 21]` | `TabOrder=31` |
| `UpDown11` | `TUpDown` | `GroupBox2` | Bawah-Tengah | `[57, 255, 16, 21]` | `TabOrder=32` |
| `UpDown12` | `TUpDown` | `GroupBox2` | Bawah-Tengah | `[57, 285, 16, 21]` | `TabOrder=33` |
| `Edit4` | `TEdit` | `GroupBox2` | Bawah-Tengah | `[12, 324, 33, 21]` | `TabOrder=34` |
| `UpDown13` | `TUpDown` | `GroupBox2` | Bawah-Tengah | `[45, 324, 15, 21]` | `TabOrder=35` |
| `Edit5` | `TEdit` | `GroupBox2` | Bawah-Kanan | `[118, 324, 33, 21]` | `TabOrder=36` |
| `UpDown14` | `TUpDown` | `GroupBox2` | Bawah-Kanan | `[151, 324, 15, 21]` | `TabOrder=37` |
| `Edit6` | `TEdit` | `GroupBox2` | Bawah-Kanan | `[237, 324, 33, 21]` | `TabOrder=38` |
| `UpDown15` | `TUpDown` | `GroupBox2` | Bawah-Kanan | `[270, 324, 15, 21]` | `TabOrder=39` |
| `Button2` | `TButton` | `Energy` | Bawah-Kanan | `[446, 368, 80, 25]` | `TabOrder=11` |
| `BitBtn2` | `TBitBtn` | `Energy` | Bawah-Kanan | `[536, 368, 80, 25]` | `TabOrder=12, Kind=bkHelp` |
| `BitBtn1` | `TBitBtn` | `Energy` | Bawah-Kanan | `[626, 368, 80, 25]` | `TabOrder=13` |
| `Button3` | `TButton` | `Energy` | Bawah-Tengah | `[356, 368, 80, 25]` | `TabOrder=14` |

#### Spasial & Label `TGRAFIKFORMG`
| Label (`Name`) | Caption DFM | Induk Wadah | Kuadran | Relasi Posisi terhadap Kontrol Input (`Kiri`/`Atas`/`Kanan`) |
| :-- | :-- | :-- | :-- | :-- |
| `Label3` | Energiegehalt der beiden Diäten in kcal | `GrafikFormG` | Bawah-Kiri | ATAS `diaet1` |
| `Label1` | Wunschgewicht | `GrafikFormG` | Bawah-Kiri | KIRI `wunschgew` |
| `Label2` | min | `GroupBox1` | Bawah-Kanan | KIRI `min` |
| `Label4` |  | `GroupBox1` | Bawah-Tengah | KANAN `schwer` |

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `Print` | `TButton` | `GrafikFormG` | Bawah-Kanan | `[600, 409, 80, 25]` | `TabOrder=1` |
| `BitBtn1` | `TBitBtn` | `GrafikFormG` | Bawah-Kanan | `[600, 439, 80, 25]` | `TabOrder=2, Kind=bkClose` |
| `ScrollBox1` | `TScrollBox` | `GrafikFormG` | Tengah-Tengah | `[0, 0, 686, 373]` | `TabOrder=3, Align=alTop` |
| `Button1` | `TButton` | `GrafikFormG` | Bawah-Kanan | `[600, 380, 80, 25]` | `TabOrder=0` |
| `diaet1` | `TEdit` | `GrafikFormG` | Bawah-Kiri | `[16, 405, 40, 21]` | `TabOrder=4` |
| `diaet2` | `TEdit` | `GrafikFormG` | Bawah-Kiri | `[120, 405, 40, 21]` | `TabOrder=5` |
| `wunschgew` | `TEdit` | `GrafikFormG` | Bawah-Kiri | `[120, 438, 40, 21]` | `TabOrder=6` |
| `UpDown1` | `TUpDown` | `GrafikFormG` | Bawah-Kiri | `[56, 405, 16, 21]` | `TabOrder=7` |
| `UpDown2` | `TUpDown` | `GrafikFormG` | Bawah-Kiri | `[160, 405, 16, 21]` | `TabOrder=8` |
| `UpDown3` | `TUpDown` | `GrafikFormG` | Bawah-Kiri | `[160, 438, 16, 21]` | `TabOrder=9` |
| `GroupBox1` | `TGroupBox` | `GrafikFormG` | Bawah-Tengah | `[208, 384, 369, 81]` | `TabOrder=10` |
| `sehrleicht` | `TRadioButton` | `GroupBox1` | Bawah-Tengah | `[10, 16, 73, 17]` | `TabOrder=0` |
| `leicht` | `TRadioButton` | `GroupBox1` | Bawah-Tengah | `[10, 36, 65, 17]` | `TabOrder=1` |
| `mittel` | `TRadioButton` | `GroupBox1` | Bawah-Tengah | `[10, 56, 65, 17]` | `TabOrder=2` |
| `schwer` | `TRadioButton` | `GroupBox1` | Bawah-Tengah | `[104, 16, 65, 17]` | `TabOrder=3` |
| `sehrschwer` | `TRadioButton` | `GroupBox1` | Bawah-Tengah | `[104, 36, 81, 17]` | `TabOrder=4` |
| `ComboBox1` | `TComboBox` | `GroupBox1` | Bawah-Kanan | `[192, 29, 164, 21]` | `TabOrder=5` |
| `min` | `TEdit` | `GroupBox1` | Bawah-Kanan | `[295, 55, 45, 21]` | `TabOrder=6` |
| `UpDown4` | `TUpDown` | `GroupBox1` | Bawah-Kanan | `[340, 55, 15, 21]` | `TabOrder=7` |

#### Spasial & Label `TMANALYS`
| Label (`Name`) | Caption DFM | Induk Wadah | Kuadran | Relasi Posisi terhadap Kontrol Input (`Kiri`/`Atas`/`Kanan`) |
| :-- | :-- | :-- | :-- | :-- |
| `Label1` | Bitte wählen Sie die Dateien für die Analyse mehrerer Pläne | `Manalys` | Atas-Tengah | ATAS `FileListBox1` |

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `FileListBox1` | `TFileListBox` | `Manalys` | Tengah-Kiri | `[8, 42, 332, 383]` | `TabOrder=0, MultiSelect=True` |
| `DirectoryListBox1` | `TDirectoryListBox` | `Manalys` | Atas-Kanan | `[360, 72, 212, 97]` | `TabOrder=2` |
| `DriveComboBox1` | `TDriveComboBox` | `Manalys` | Atas-Kanan | `[360, 42, 212, 19]` | `TabOrder=1` |
| `AusgabeLM` | `TCheckBox` | `Manalys` | Bawah-Kanan | `[384, 337, 186, 17]` | `TabOrder=6` |
| `CancelBtn` | `TBitBtn` | `Manalys` | Atas-Kanan | `[603, 82, 80, 25]` | `TabOrder=9, Kind=bkCancel` |
| `OKBtn` | `TBitBtn` | `Manalys` | Atas-Kanan | `[603, 44, 80, 25]` | `TabOrder=8, Kind=bkOK` |
| `BitBtn1` | `TBitBtn` | `Manalys` | Atas-Kanan | `[603, 120, 80, 25]` | `TabOrder=10, Kind=bkHelp` |
| `Textausgabe` | `TRadioButton` | `Manalys` | Bawah-Tengah | `[360, 316, 57, 17]` | `TabOrder=3` |
| `Grafikausgabe` | `TRadioButton` | `Manalys` | Bawah-Tengah | `[360, 396, 85, 17]` | `TabOrder=5` |
| `Kommentar1` | `TCheckBox` | `Manalys` | Bawah-Kanan | `[384, 364, 196, 17]` | `TabOrder=7` |
| `Excel` | `TRadioButton` | `Manalys` | Tengah-Tengah | `[360, 180, 49, 17]` | `TabOrder=4, TabStop=True` |
| `Mahlzeitenanalyse` | `TCheckBox` | `Manalys` | Tengah-Kanan | `[384, 265, 237, 17]` | `TabOrder=11` |
| `Nicht_Berechenbar` | `TCheckBox` | `Manalys` | Bawah-Kanan | `[384, 292, 284, 17]` | `TabOrder=12` |
| `GroupBox1` | `TGroupBox` | `Manalys` | Tengah-Kanan | `[379, 192, 305, 65]` | `TabOrder=13` |
| `RadioGroup1` | `TRadioGroup` | `GroupBox1` | Tengah-Kanan | `[177, 9, 120, 50]` | `TabOrder=0` |
| `AusgabeLM_Excel` | `TCheckBox` | `GroupBox1` | Tengah-Kanan | `[5, 16, 172, 17]` | `TabOrder=1` |
| `Aufloesung_Rez` | `TCheckBox` | `GroupBox1` | Tengah-Kanan | `[5, 40, 164, 17]` | `TabOrder=2` |

#### Spasial & Label `TGRAFIKFORM`
*(Tidak memiliki `TLabel`)*

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `Print` | `TButton` | `GrafikForm` | Bawah-Kanan | `[442, 378, 80, 25]` | `TabOrder=2` |
| `BitBtn1` | `TBitBtn` | `GrafikForm` | Bawah-Kanan | `[532, 378, 80, 25]` | `TabOrder=3, Kind=bkClose` |
| `ScrollBox1` | `TScrollBox` | `GrafikForm` | Tengah-Tengah | `[0, 0, 627, 373]` | `TabOrder=4, Align=alTop` |
| `Button1` | `TButton` | `GrafikForm` | Bawah-Tengah | `[352, 378, 80, 25]` | `TabOrder=1` |
| `BitBtn2` | `TBitBtn` | `GrafikForm` | Bawah-Tengah | `[262, 378, 80, 25]` | `TabOrder=0, Kind=bkHelp` |

#### Spasial & Label `TGRAFIKFORMN`
| Label (`Name`) | Caption DFM | Induk Wadah | Kuadran | Relasi Posisi terhadap Kontrol Input (`Kiri`/`Atas`/`Kanan`) |
| :-- | :-- | :-- | :-- | :-- |
| `Label1` | Wählen Sie hier statt des aktuellen Plans mehrere andere Pläne | `GrafikFormN` | Bawah-Tengah | ATAS `DriveComboBox1` |

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `Print` | `TButton` | `GrafikFormN` | Bawah-Kanan | `[537, 432, 80, 25]` | `TabOrder=3` |
| `BitBtn1` | `TBitBtn` | `GrafikFormN` | Bawah-Kanan | `[537, 464, 80, 25]` | `TabOrder=4, Kind=bkClose` |
| `ScrollBox1` | `TScrollBox` | `GrafikFormN` | Tengah-Tengah | `[0, 0, 625, 373]` | `TabOrder=5, Align=alTop` |
| `Button1` | `TButton` | `GrafikFormN` | Bawah-Kanan | `[537, 400, 80, 25]` | `TabOrder=2` |
| `ComboBox1` | `TComboBox` | `GrafikFormN` | Bawah-Kiri | `[8, 386, 185, 21]` | `TabOrder=0` |
| `GroupBox1` | `TGroupBox` | `GrafikFormN` | Bawah-Kiri | `[8, 416, 145, 57]` | `TabOrder=1` |
| `RadioButton1` | `TRadioButton` | `GroupBox1` | Bawah-Kiri | `[8, 16, 129, 17]` | `TabOrder=0, TabStop=True` |
| `RadioButton2` | `TRadioButton` | `GroupBox1` | Bawah-Kiri | `[8, 35, 129, 17]` | `TabOrder=1, TabStop=True` |
| `FileListBox1` | `TFileListBox` | `GrafikFormN` | Bawah-Kanan | `[376, 400, 145, 89]` | `TabOrder=6, MultiSelect=True` |
| `DirectoryListBox1` | `TDirectoryListBox` | `GrafikFormN` | Bawah-Tengah | `[224, 424, 145, 65]` | `TabOrder=7` |
| `DriveComboBox1` | `TDriveComboBox` | `GrafikFormN` | Bawah-Tengah | `[224, 400, 145, 19]` | `TabOrder=8` |

#### Spasial & Label `TEINKAUF`
| Label (`Name`) | Caption DFM | Induk Wadah | Kuadran | Relasi Posisi terhadap Kontrol Input (`Kiri`/`Atas`/`Kanan`) |
| :-- | :-- | :-- | :-- | :-- |
| `Label4` | Dri&ve | `Einkauf` | Tengah-Tengah | KANAN `FileListBox1` |
| `Label1` | Bitte wählen Sie die Dateien für die Einkaufsliste | `Einkauf` | Atas-Tengah | ATAS `FileListBox1` |
| `Label2` | Faktor | `Einkauf` | Bawah-Kiri | KANAN `Edit1` |

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `FileListBox1` | `TFileListBox` | `Einkauf` | Tengah-Kiri | `[20, 40, 189, 241]` | `TabOrder=0, MultiSelect=True` |
| `DirectoryListBox1` | `TDirectoryListBox` | `Einkauf` | Tengah-Kanan | `[238, 68, 189, 213]` | `TabOrder=2` |
| `DriveComboBox1` | `TDriveComboBox` | `Einkauf` | Atas-Kanan | `[238, 40, 189, 19]` | `TabOrder=1` |
| `BitBtn1` | `TBitBtn` | `Einkauf` | Bawah-Kanan | `[348, 300, 80, 25]` | `TabOrder=7, Kind=bkOK` |
| `BitBtn2` | `TBitBtn` | `Einkauf` | Bawah-Kanan | `[258, 300, 80, 25]` | `TabOrder=6, Kind=bkCancel` |
| `BitBtn3` | `TBitBtn` | `Einkauf` | Bawah-Tengah | `[168, 300, 80, 25]` | `TabOrder=5, Kind=bkHelp` |
| `CheckBox1` | `TCheckBox` | `Einkauf` | Bawah-Kiri | `[68, 287, 65, 17]` | `TabOrder=3` |
| `Edit1` | `TEdit` | `Einkauf` | Bawah-Kiri | `[40, 312, 41, 24]` | `TabOrder=4` |

#### Spasial & Label `TINTERVIEW`
| Label (`Name`) | Caption DFM | Induk Wadah | Kuadran | Relasi Posisi terhadap Kontrol Input (`Kiri`/`Atas`/`Kanan`) |
| :-- | :-- | :-- | :-- | :-- |
| `Label1` | Häufigkeit | `Panel1` | Atas-Kanan | standalone/header |
| `Label2` | pro Woche | `Panel1` | Atas-Kanan | standalone/header |

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `Panel1` | `TPanel` | `Interview` | Tengah-Kanan | `[633, -2, 130, 545]` | `TabOrder=1` |
| `Uberfuhren` | `TButton` | `Panel1` | Tengah-Kanan | `[26, 334, 80, 25]` | `TabOrder=15` |
| `Button1` | `TButton` | `Panel1` | Atas-Kanan | `[24, 40, 27, 25]` | `TabOrder=0` |
| `Button2` | `TButton` | `Panel1` | Atas-Kanan | `[52, 40, 27, 25]` | `TabOrder=1` |
| `Button3` | `TButton` | `Panel1` | Atas-Kanan | `[80, 40, 27, 25]` | `TabOrder=2` |
| `Button6` | `TButton` | `Panel1` | Atas-Kanan | `[80, 65, 27, 25]` | `TabOrder=3` |
| `Button5` | `TButton` | `Panel1` | Atas-Kanan | `[52, 65, 27, 25]` | `TabOrder=4` |
| `Button4` | `TButton` | `Panel1` | Atas-Kanan | `[24, 65, 27, 25]` | `TabOrder=5` |
| `Button7` | `TButton` | `Panel1` | Atas-Kanan | `[24, 90, 27, 25]` | `TabOrder=6` |
| `Button8` | `TButton` | `Panel1` | Atas-Kanan | `[52, 90, 27, 25]` | `TabOrder=7` |
| `Button9` | `TButton` | `Panel1` | Atas-Kanan | `[80, 90, 27, 25]` | `TabOrder=8` |
| `Ersetzen` | `TButton` | `Panel1` | Atas-Kanan | `[26, 158, 80, 25]` | `TabOrder=10` |
| `Inhaltsstoffe` | `TButton` | `Panel1` | Tengah-Kanan | `[26, 192, 80, 25]` | `TabOrder=11` |
| `Oeffnen` | `TButton` | `Panel1` | Tengah-Kanan | `[26, 260, 80, 25]` | `TabOrder=13` |
| `Speichern` | `TButton` | `Panel1` | Tengah-Kanan | `[26, 296, 80, 25]` | `TabOrder=14` |
| `BitBtn1` | `TBitBtn` | `Panel1` | Bawah-Kanan | `[26, 404, 80, 25]` | `TabOrder=17, Kind=bkCancel` |
| `Rezept` | `TButton` | `Panel1` | Tengah-Kanan | `[26, 226, 80, 25]` | `TabOrder=12` |
| `Hinzufuegen` | `TButton` | `Panel1` | Atas-Kanan | `[26, 126, 80, 25]` | `TabOrder=9` |
| `BitBtn3` | `TBitBtn` | `Panel1` | Tengah-Kanan | `[26, 370, 80, 25]` | `TabOrder=16, Kind=bkHelp` |
| `Outline1` | `TOutline` | `Interview` | Atas-Kiri | `[4, 2, 337, 377]` | `TabOrder=0, Style=otOwnerDraw, OnKeyPress=Outline1KeyPress` |
| `ListBox1` | `TListBox` | `Interview` | Tengah-Tengah | `[172, 24, 295, 357]` | `TabOrder=2` |
| `BitBtn2` | `TBitBtn` | `Interview` | Tengah-Tengah | `[378, 350, 75, 25]` | `TabOrder=3, Kind=bkOK` |

#### Spasial & Label `TSEARCH`
| Label (`Name`) | Caption DFM | Induk Wadah | Kuadran | Relasi Posisi terhadap Kontrol Input (`Kiri`/`Atas`/`Kanan`) |
| :-- | :-- | :-- | :-- | :-- |
| `Label2` | Lebensmittelgruppen | `Search` | Atas-Kiri | ATAS `ListBox1` |
| `Label7` | und anschließend die Menge | `Search` | Atas-Tengah | KIRI `TrackBar1` |
| `Label1` | Bitte wählen Sie in der Spalte Bed. für den gewünschten Nährstoff die Bedingung (<, >, =, Dichte) | `Search` | Atas-Tengah | ATAS `ListBox1` |

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `Gauge1` | `TGauge` | `Search` | Atas-Kiri | `[28, 27, 37, 29]` | `Kind=gkPie` |
| `ComboBox1` | `TComboBox` | `Search` | Tengah-Kanan | `[392, 160, 65, 21]` | `TabOrder=8` |
| `BitBtn1` | `TBitBtn` | `Search` | Bawah-Kanan | `[546, 461, 80, 25]` | `TabOrder=5, Kind=bkOK` |
| `StringGrid1` | `TStringGrid` | `Search` | Tengah-Kanan | `[228, 65, 397, 384]` | `TabOrder=1, ScrollBars=ssVertical, OnKeyPress=StringGrid1KeyPress` |
| `BitBtn2` | `TBitBtn` | `Search` | Bawah-Kanan | `[460, 461, 80, 25]` | `TabOrder=4, Kind=bkCancel` |
| `ListBox1` | `TListBox` | `Search` | Tengah-Kiri | `[8, 89, 201, 336]` | `TabOrder=0, MultiSelect=True` |
| `BitBtn3` | `TBitBtn` | `Search` | Bawah-Tengah | `[372, 461, 80, 25]` | `TabOrder=3, Kind=bkHelp` |
| `TrackBar1` | `TTrackBar` | `Search` | Atas-Tengah | `[337, 30, 129, 19]` | `TabOrder=2` |
| `CheckBox1` | `TCheckBox` | `Search` | Bawah-Kiri | `[8, 448, 193, 17]` | `TabOrder=6` |
| `CheckBox2` | `TCheckBox` | `Search` | Bawah-Kiri | `[8, 472, 241, 17]` | `TabOrder=7` |
| `Button1` | `TButton` | `Search` | Bawah-Tengah | `[272, 461, 80, 25]` | `TabOrder=9` |

#### Spasial & Label `TLEBENSMITTEL`
| Label (`Name`) | Caption DFM | Induk Wadah | Kuadran | Relasi Posisi terhadap Kontrol Input (`Kiri`/`Atas`/`Kanan`) |
| :-- | :-- | :-- | :-- | :-- |
| `Label1` | Zusatzinformationen | `Lebensmittel` | Atas-Kiri | ATAS `Memo1` |

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `StringGrid1` | `TStringGrid` | `Lebensmittel` | Tengah-Tengah | `[4, 105, 792, 405]` | `TabOrder=10, OnKeyDown=StringGrid1KeyDown, OnKeyPress=StringGrid1KeyPress` |
| `StringGrid2` | `TStringGrid` | `Lebensmittel` | Tengah-Tengah | `[4, 105, 601, 345]` | `TabOrder=0` |
| `BitBtn1` | `TBitBtn` | `Lebensmittel` | Atas-Kanan | `[712, 72, 80, 25]` | `TabOrder=9, Kind=bkOK` |
| `BitBtn2` | `TBitBtn` | `Lebensmittel` | Atas-Kanan | `[712, 42, 80, 25]` | `TabOrder=8, Kind=bkCancel` |
| `Button2` | `TButton` | `Lebensmittel` | Atas-Kanan | `[622, 12, 80, 25]` | `TabOrder=1` |
| `BitBtn3` | `TBitBtn` | `Lebensmittel` | Atas-Kanan | `[712, 12, 80, 25]` | `TabOrder=7, Kind=bkHelp` |
| `Button1` | `TButton` | `Lebensmittel` | Atas-Kanan | `[532, 42, 80, 25]` | `TabOrder=4` |
| `Button3` | `TButton` | `Lebensmittel` | Atas-Kanan | `[622, 42, 80, 25]` | `TabOrder=5` |
| `Button4` | `TButton` | `Lebensmittel` | Atas-Kanan | `[622, 72, 80, 25]` | `TabOrder=11` |
| `Button5` | `TButton` | `Lebensmittel` | Atas-Tengah | `[442, 42, 80, 25]` | `TabOrder=6` |
| `Button6` | `TButton` | `Lebensmittel` | Atas-Tengah | `[442, 12, 80, 25]` | `TabOrder=3` |
| `Button7` | `TButton` | `Lebensmittel` | Atas-Kanan | `[532, 12, 80, 25]` | `TabOrder=2` |
| `Button8` | `TButton` | `Lebensmittel` | Atas-Tengah | `[442, 72, 80, 25]` | `TabOrder=12` |
| `Memo1` | `TMemo` | `Lebensmittel` | Atas-Kiri | `[4, 15, 421, 82]` | `TabOrder=13` |
| `BitBtn4` | `TBitBtn` | `Lebensmittel` | Atas-Kanan | `[532, 72, 80, 25]` | `TabOrder=14` |

#### Spasial & Label `TFOODSELFORM`
| Label (`Name`) | Caption DFM | Induk Wadah | Kuadran | Relasi Posisi terhadap Kontrol Input (`Kiri`/`Atas`/`Kanan`) |
| :-- | :-- | :-- | :-- | :-- |
| `Label1` | from where you want to import foods | `Foodselform` | Atas-Tengah | ATAS `FileListBox1` |
| `Label2` | Please select a database | `Foodselform` | Atas-Tengah | ATAS `FileListBox1` |

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `BitBtn1` | `TBitBtn` | `Foodselform` | Bawah-Kanan | `[288, 192, 80, 25]` | `TabOrder=0, Kind=bkOK` |
| `FileListBox1` | `TFileListBox` | `Foodselform` | Tengah-Tengah | `[32, 80, 241, 137]` | `TabOrder=1` |

#### Spasial & Label `TGESAMTBLS`
*(Tidak memiliki `TLabel`)*

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `StringGrid1` | `TStringGrid` | `GesamtBls` | Tengah-Tengah | `[4, 40, 694, 393]` | `TabOrder=1` |
| `StringGrid2` | `TStringGrid` | `GesamtBls` | Tengah-Tengah | `[4, 40, 529, 393]` | `TabOrder=0` |
| `Button3` | `TButton` | `GesamtBls` | Atas-Kiri | `[10, 8, 80, 25]` | `TabOrder=2` |
| `Button1` | `TButton` | `GesamtBls` | Atas-Kiri | `[101, 8, 80, 25]` | `TabOrder=3` |
| `Button4` | `TButton` | `GesamtBls` | Atas-Kiri | `[190, 8, 80, 25]` | `TabOrder=4` |
| `BitBtn2` | `TBitBtn` | `GesamtBls` | Atas-Tengah | `[280, 8, 80, 25]` | `TabOrder=5, Kind=bkHelp` |
| `BitBtn1` | `TBitBtn` | `GesamtBls` | Atas-Tengah | `[370, 8, 80, 25]` | `TabOrder=6, Kind=bkCancel` |
| `BitBtn3` | `TBitBtn` | `GesamtBls` | Atas-Kanan | `[460, 8, 153, 25]` | `TabOrder=7` |

#### Spasial & Label `TPORTIONSGROESSEN`
*(Tidak memiliki `TLabel`)*

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `StringGrid1` | `TStringGrid` | `Portionsgroessen` | Tengah-Tengah | `[0, 0, 409, 380]` | `TabOrder=0, Align=alLeft, OnKeyPress=StringGrid1KeyPress` |
| `BitBtn2` | `TBitBtn` | `Portionsgroessen` | Atas-Kanan | `[418, 48, 80, 25]` | `TabOrder=2, Kind=bkCancel` |
| `BitBtn3` | `TBitBtn` | `Portionsgroessen` | Tengah-Kanan | `[418, 192, 80, 25]` | `TabOrder=6` |
| `BitBtn4` | `TBitBtn` | `Portionsgroessen` | Tengah-Kanan | `[418, 156, 80, 25]` | `TabOrder=5` |
| `ListBox1` | `TListBox` | `Portionsgroessen` | Tengah-Tengah | `[126, 12, 179, 275]` | `TabOrder=7, OnDblClick=ListBox1DblClick` |
| `BitBtn1` | `TBitBtn` | `Portionsgroessen` | Atas-Kanan | `[418, 12, 80, 25]` | `TabOrder=1, ModalResult=1` |
| `BitBtn5` | `TBitBtn` | `Portionsgroessen` | Atas-Kanan | `[418, 84, 80, 25]` | `TabOrder=3, Kind=bkHelp` |
| `Button5` | `TButton` | `Portionsgroessen` | Tengah-Kanan | `[418, 120, 80, 25]` | `TabOrder=4` |

#### Spasial & Label `TREZEPTE`
| Label (`Name`) | Caption DFM | Induk Wadah | Kuadran | Relasi Posisi terhadap Kontrol Input (`Kiri`/`Atas`/`Kanan`) |
| :-- | :-- | :-- | :-- | :-- |
| `Label1` | Bitte wählen Sie ein Rezept und verändern es in den rechten Tabellen | `Rezepte` | Atas-Tengah | ATAS `rz` |
| `Label3` | Anmerkungen | `Rezepte` | Tengah-Kiri | ATAS `Memo1` |
| `Label4` | Mengenausbeute | `Rezepte` | Tengah-Tengah | ATAS `Ausbeute` |
| `Label2` | Mengenausbeute und Nährstofferhaltung bei der Rezeptzubereitung | `Rezepte` | Tengah-Kanan | ATAS `Edit1` |

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `GroupBox1` | `TGroupBox` | `Rezepte` | Bawah-Kiri | `[2, 442, 281, 89]` | `TabOrder=5` |
| `Button3` | `TButton` | `GroupBox1` | Bawah-Kiri | `[18, 20, 80, 25]` | `TabOrder=0` |
| `Button4` | `TButton` | `GroupBox1` | Bawah-Kiri | `[124, 20, 140, 25]` | `TabOrder=1` |
| `Button2` | `TButton` | `GroupBox1` | Bawah-Kiri | `[18, 52, 80, 25]` | `TabOrder=2` |
| `Button1` | `TButton` | `GroupBox1` | Bawah-Kiri | `[124, 52, 140, 25]` | `TabOrder=3` |
| `ListBox1` | `TListBox` | `Rezepte` | Atas-Kiri | `[2, 27, 281, 254]` | `TabOrder=0` |
| `BitBtn1` | `TBitBtn` | `Rezepte` | Tengah-Kanan | `[662, 220, 85, 25]` | `TabOrder=3, Kind=bkOK` |
| `BitBtn3` | `TBitBtn` | `Rezepte` | Atas-Kanan | `[662, 156, 85, 25]` | `TabOrder=2, Kind=bkHelp` |
| `Memo1` | `TMemo` | `Rezepte` | Bawah-Kiri | `[2, 307, 279, 125]` | `TabOrder=1` |
| `rz` | `TStringGrid` | `Rezepte` | Atas-Tengah | `[294, 27, 333, 222]` | `TabOrder=4` |
| `Ausbeute` | `TStringGrid` | `Rezepte` | Bawah-Tengah | `[294, 312, 155, 225]` | `TabOrder=6, OnKeyPress=AusbeuteKeyPress` |
| `Edit1` | `TEdit` | `Rezepte` | Tengah-Tengah | `[402, 285, 44, 21]` | `TabOrder=7, OnKeyPress=AusbeuteKeyPress` |
| `BitBtn2` | `TBitBtn` | `Rezepte` | Tengah-Kanan | `[662, 188, 85, 25]` | `TabOrder=8, Kind=bkCancel` |
| `GroupBox2` | `TGroupBox` | `Rezepte` | Atas-Kanan | `[659, 27, 89, 121]` | `TabOrder=9` |
| `Button5` | `TButton` | `GroupBox2` | Atas-Kanan | `[11, 22, 70, 25]` | `TabOrder=0` |
| `Button6` | `TButton` | `GroupBox2` | Atas-Kanan | `[11, 54, 70, 25]` | `TabOrder=1` |
| `Button7` | `TButton` | `GroupBox2` | Atas-Kanan | `[11, 86, 70, 25]` | `TabOrder=2` |
| `GroupBox3` | `TGroupBox` | `Rezepte` | Bawah-Kanan | `[456, 288, 313, 249]` | `TabOrder=10` |
| `GroupBox4` | `TGroupBox` | `GroupBox3` | Tengah-Kanan | `[8, 22, 300, 70]` | `TabOrder=0` |
| `NE01` | `TButton` | `GroupBox4` | Tengah-Kanan | `[8, 19, 85, 20]` | `TabOrder=0` |
| `NE02` | `TButton` | `GroupBox4` | Tengah-Kanan | `[108, 19, 85, 20]` | `TabOrder=1` |
| `NE03` | `TButton` | `GroupBox4` | Tengah-Kanan | `[208, 19, 85, 20]` | `TabOrder=2` |
| `NE04` | `TButton` | `GroupBox4` | Bawah-Kanan | `[8, 43, 85, 20]` | `TabOrder=3` |
| `NE05` | `TButton` | `GroupBox4` | Bawah-Kanan | `[108, 43, 85, 20]` | `TabOrder=4` |
| `NE06` | `TButton` | `GroupBox4` | Bawah-Kanan | `[208, 43, 85, 20]` | `TabOrder=5` |
| `GroupBox5` | `TGroupBox` | `GroupBox3` | Bawah-Kanan | `[8, 98, 300, 70]` | `TabOrder=1` |
| `NE07` | `TButton` | `GroupBox5` | Bawah-Kanan | `[8, 20, 85, 20]` | `TabOrder=0` |
| `NE08` | `TButton` | `GroupBox5` | Bawah-Kanan | `[108, 20, 85, 20]` | `TabOrder=1` |
| `NE09` | `TButton` | `GroupBox5` | Bawah-Kanan | `[208, 20, 85, 20]` | `TabOrder=2` |
| `NE10` | `TButton` | `GroupBox5` | Bawah-Kanan | `[8, 44, 85, 20]` | `TabOrder=3` |
| `NE11` | `TButton` | `GroupBox5` | Bawah-Kanan | `[108, 44, 85, 20]` | `TabOrder=4` |
| `GroupBox6` | `TGroupBox` | `GroupBox3` | Bawah-Kanan | `[8, 171, 300, 45]` | `TabOrder=2` |
| `NE12` | `TButton` | `GroupBox6` | Bawah-Kanan | `[8, 18, 85, 20]` | `TabOrder=0` |
| `NE13` | `TButton` | `GroupBox6` | Bawah-Kanan | `[108, 18, 85, 20]` | `TabOrder=1` |
| `NE14` | `TButton` | `GroupBox6` | Bawah-Kanan | `[208, 18, 85, 20]` | `TabOrder=2` |
| `NE15` | `TButton` | `GroupBox3` | Bawah-Kanan | `[16, 222, 85, 20]` | `TabOrder=3` |

#### Spasial & Label `TOPTIONEN`
| Label (`Name`) | Caption DFM | Induk Wadah | Kuadran | Relasi Posisi terhadap Kontrol Input (`Kiri`/`Atas`/`Kanan`) |
| :-- | :-- | :-- | :-- | :-- |
| `Label1` | Label1 | `GroupBox4` | Atas-Kiri | ATAS `FileListBox1` |

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `GroupBox6` | `TGroupBox` | `Optionen` | Tengah-Kiri | `[10, 200, 303, 89]` | `TabOrder=1` |
| `Button5` | `TButton` | `GroupBox6` | Bawah-Kiri | `[8, 61, 75, 19]` | `TabOrder=0` |
| `ComboBox1` | `TComboBox` | `GroupBox6` | Tengah-Kiri | `[6, 25, 123, 21]` | `TabOrder=1` |
| `Button3` | `TButton` | `GroupBox6` | Tengah-Kiri | `[134, 25, 17, 21]` | `TabOrder=2` |
| `Edit3` | `TEdit` | `GroupBox6` | Tengah-Tengah | `[160, 25, 137, 21]` | `TabOrder=3, TabStop=False` |
| `Button4` | `TButton` | `GroupBox6` | Bawah-Kiri | `[134, 57, 17, 21]` | `TabOrder=4` |
| `Edit4` | `TEdit` | `GroupBox6` | Bawah-Tengah | `[160, 57, 137, 21]` | `TabOrder=5, TabStop=False` |
| `GroupBox1` | `TGroupBox` | `Optionen` | Atas-Tengah | `[10, 4, 495, 189]` | `TabOrder=0` |
| `GroupBox4` | `TGroupBox` | `GroupBox1` | Atas-Tengah | `[8, 16, 481, 121]` | `TabOrder=0` |
| `Edit1` | `TEdit` | `GroupBox4` | Atas-Tengah | `[160, 16, 313, 21]` | `TabOrder=0` |
| `Edit2` | `TEdit` | `GroupBox4` | Atas-Tengah | `[160, 62, 313, 21]` | `TabOrder=1` |
| `CheckBox6` | `TCheckBox` | `GroupBox4` | Atas-Tengah | `[160, 94, 153, 17]` | `TabOrder=2` |
| `RadioButton3` | `TRadioButton` | `GroupBox4` | Atas-Kiri | `[8, 18, 99, 13]` | `TabOrder=3` |
| `FileListBox1` | `TFileListBox` | `GroupBox4` | Atas-Kiri | `[8, 62, 133, 43]` | `TabOrder=4` |
| `GroupBox5` | `TGroupBox` | `GroupBox1` | Tengah-Tengah | `[8, 136, 481, 41]` | `TabOrder=1` |
| `RadioButton1` | `TRadioButton` | `GroupBox5` | Tengah-Kiri | `[8, 16, 113, 17]` | `TabOrder=0` |
| `Edit5` | `TEdit` | `GroupBox5` | Tengah-Tengah | `[160, 14, 313, 21]` | `TabOrder=1` |
| `BitBtn1` | `TBitBtn` | `Optionen` | Bawah-Kanan | `[352, 350, 153, 25]` | `TabOrder=8` |
| `GroupBox2` | `TGroupBox` | `Optionen` | Bawah-Kanan | `[326, 288, 179, 44]` | `TabOrder=3` |
| `kcal` | `TRadioButton` | `GroupBox2` | Bawah-Kanan | `[8, 18, 49, 17]` | `TabOrder=1` |
| `kJ` | `TRadioButton` | `GroupBox2` | Bawah-Kanan | `[78, 18, 69, 17]` | `TabOrder=0` |
| `BitBtn2` | `TBitBtn` | `Optionen` | Bawah-Tengah | `[262, 350, 80, 25]` | `TabOrder=7, Kind=bkCancel` |
| `GroupBox3` | `TGroupBox` | `Optionen` | Tengah-Kanan | `[326, 200, 179, 81]` | `TabOrder=2` |
| `RadioButton4` | `TRadioButton` | `GroupBox3` | Tengah-Kanan | `[12, 24, 151, 17]` | `TabOrder=1` |
| `RadioButton5` | `TRadioButton` | `GroupBox3` | Bawah-Kanan | `[12, 52, 151, 17]` | `TabOrder=0` |
| `BitBtn3` | `TBitBtn` | `Optionen` | Bawah-Tengah | `[172, 350, 80, 25]` | `TabOrder=6, Kind=bkHelp` |
| `Button1` | `TButton` | `Optionen` | Bawah-Kiri | `[10, 350, 75, 25]` | `TabOrder=5` |
| `CheckBox5` | `TCheckBox` | `Optionen` | Bawah-Kiri | `[10, 299, 303, 17]` | `TabOrder=4` |

#### Spasial & Label `TNAEHRSTOFFWAHL`
| Label (`Name`) | Caption DFM | Induk Wadah | Kuadran | Relasi Posisi terhadap Kontrol Input (`Kiri`/`Atas`/`Kanan`) |
| :-- | :-- | :-- | :-- | :-- |
| `SrcLabel` | Reihenfolge der anzuzeigenden Nährstoffe | `Naehrstoffwahl` | Atas-Tengah | ATAS `AngezNst` |
| `DstLabel` | Verfügbare Nährstoffe | `Naehrstoffwahl` | Atas-Kiri | ATAS `VerfugbNst` |
| `Label2` | Sichtdateien | `Naehrstoffwahl` | Atas-Kanan | ATAS `Edit1` |
| `Label1` | Mit der  Maus können Sie durch Drag und Drop die Anzahl und die Reihenfolge der Nährstoffe ändern | `Naehrstoffwahl` | Atas-Tengah | ATAS `VerfugbNst` |

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `AngezNst` | `TListBox` | `Naehrstoffwahl` | Tengah-Tengah | `[197, 40, 177, 450]` | `TabOrder=1, DragMode=dmAutomatic, MultiSelect=True, OnDragOver=AngezNstDragOver, OnDragDrop=AngezNstDragDrop, OnMouseDown=AngezNstMouseDown` |
| `VerfugbNst` | `TListBox` | `Naehrstoffwahl` | Tengah-Kiri | `[0, 40, 177, 457]` | `TabOrder=0, DragMode=dmAutomatic, MultiSelect=True, OnDragOver=VerfugbNstDragOver, OnDragDrop=VerfugbNstDragDrop, OnMouseDown=VerfugbNstMouseDown` |
| `BitBtn1` | `TBitBtn` | `Naehrstoffwahl` | Bawah-Kanan | `[414, 393, 80, 25]` | `TabOrder=2, Kind=bkOK` |
| `BitBtn2` | `TBitBtn` | `Naehrstoffwahl` | Bawah-Kanan | `[414, 429, 80, 25]` | `TabOrder=3, Kind=bkCancel` |
| `BitBtn3` | `TBitBtn` | `Naehrstoffwahl` | Bawah-Kanan | `[414, 465, 80, 25]` | `TabOrder=4, Kind=bkHelp` |
| `RadioButton1` | `TRadioButton` | `Naehrstoffwahl` | Atas-Kanan | `[380, 56, 17, 17]` | `TabOrder=5` |
| `RadioButton2` | `TRadioButton` | `Naehrstoffwahl` | Atas-Kanan | `[380, 82, 17, 17]` | `TabOrder=6` |
| `RadioButton3` | `TRadioButton` | `Naehrstoffwahl` | Atas-Kanan | `[380, 108, 17, 17]` | `TabOrder=7` |
| `RadioButton4` | `TRadioButton` | `Naehrstoffwahl` | Atas-Kanan | `[380, 134, 17, 17]` | `TabOrder=8` |
| `RadioButton5` | `TRadioButton` | `Naehrstoffwahl` | Tengah-Kanan | `[380, 160, 17, 17]` | `TabOrder=9` |
| `RadioButton6` | `TRadioButton` | `Naehrstoffwahl` | Tengah-Kanan | `[380, 186, 17, 17]` | `TabOrder=10` |
| `Edit1` | `TEdit` | `Naehrstoffwahl` | Atas-Kanan | `[400, 54, 105, 21]` | `TabOrder=11` |
| `Edit2` | `TEdit` | `Naehrstoffwahl` | Atas-Kanan | `[400, 80, 105, 21]` | `TabOrder=12` |
| `Edit3` | `TEdit` | `Naehrstoffwahl` | Atas-Kanan | `[400, 106, 105, 21]` | `TabOrder=13` |
| `Edit4` | `TEdit` | `Naehrstoffwahl` | Atas-Kanan | `[400, 132, 105, 21]` | `TabOrder=14` |
| `Edit5` | `TEdit` | `Naehrstoffwahl` | Tengah-Kanan | `[400, 158, 105, 21]` | `TabOrder=15` |
| `Edit6` | `TEdit` | `Naehrstoffwahl` | Tengah-Kanan | `[400, 184, 105, 21]` | `TabOrder=16` |
| `RadioButton7` | `TRadioButton` | `Naehrstoffwahl` | Tengah-Kanan | `[380, 212, 17, 17]` | `TabOrder=17` |
| `Edit7` | `TEdit` | `Naehrstoffwahl` | Tengah-Kanan | `[400, 210, 105, 21]` | `TabOrder=18` |
| `Button2` | `TButton` | `Naehrstoffwahl` | Tengah-Kanan | `[414, 246, 80, 25]` | `TabOrder=19` |
| `Button1` | `TButton` | `Naehrstoffwahl` | Tengah-Kanan | `[414, 280, 80, 25]` | `TabOrder=20` |

#### Spasial & Label `TEMPFEHLUNGEN`
| Label (`Name`) | Caption DFM | Induk Wadah | Kuadran | Relasi Posisi terhadap Kontrol Input (`Kiri`/`Atas`/`Kanan`) |
| :-- | :-- | :-- | :-- | :-- |
| `Label1` |  | `Empfehlungen` | Atas-Kiri | KANAN `FileListBox1` |

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `StringGrid1` | `TStringGrid` | `Empfehlungen` | Tengah-Tengah | `[4, 64, 789, 383]` | `TabOrder=0, OnKeyPress=StringGrid1KeyPress` |
| `BitBtn2` | `TBitBtn` | `Empfehlungen` | Atas-Kanan | `[538, 4, 80, 25]` | `TabOrder=2, Kind=bkHelp` |
| `FileListBox1` | `TFileListBox` | `Empfehlungen` | Atas-Kiri | `[4, 4, 89, 49]` | `TabOrder=1` |
| `BitBtn3` | `TBitBtn` | `Empfehlungen` | Atas-Kanan | `[710, 4, 80, 25]` | `TabOrder=3, Kind=bkOK` |
| `Button1` | `TButton` | `Empfehlungen` | Atas-Kanan | `[538, 34, 80, 24]` | `TabOrder=4, TabStop=False` |
| `BitBtn1` | `TBitBtn` | `Empfehlungen` | Atas-Kanan | `[624, 4, 80, 25]` | `TabOrder=5, Kind=bkCancel` |
| `Button2` | `TButton` | `Empfehlungen` | Atas-Kanan | `[624, 34, 80, 25]` | `TabOrder=6` |
| `GroupBox1` | `TGroupBox` | `Empfehlungen` | Atas-Tengah | `[256, 4, 267, 49]` | `TabOrder=7` |
| `Cutrow` | `TButton` | `GroupBox1` | Atas-Tengah | `[8, 16, 80, 25]` | `TabOrder=0` |
| `Copyrow` | `TButton` | `GroupBox1` | Atas-Tengah | `[93, 16, 80, 25]` | `TabOrder=1` |
| `Insertrow` | `TButton` | `GroupBox1` | Atas-Tengah | `[181, 16, 80, 25]` | `TabOrder=2` |

#### Spasial & Label `TBESCHREIBUNGEN`
| Label (`Name`) | Caption DFM | Induk Wadah | Kuadran | Relasi Posisi terhadap Kontrol Input (`Kiri`/`Atas`/`Kanan`) |
| :-- | :-- | :-- | :-- | :-- |
| `Label1` | Nährstoffvergleichsgruppe | `TabSheet4` | Atas-Kiri | ATAS `ComboBox1` |
| `Label2` | Gewicht/Nährstoffe | `TabSheet4` | Atas-Kiri | ATAS `ComboBox2` |
| `Label3` | Vergleich mit Empfehlungen | `TabSheet4` | Atas-Tengah | ATAS `RadioButton1` |
| `Label4` | Nährstoff | `TabSheet5` | Atas-Kiri | ATAS `ComboBox3` |
| `Label5` | Lebensmittel zur Deckung von Nährstoffdefiziten | `TabSheet5` | Atas-Tengah | ATAS `dsg` |

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `BitBtn1` | `TBitBtn` | `Beschreibungen` | Bawah-Kanan | `[590, 449, 75, 25]` | `TabOrder=3, Kind=bkOK` |
| `Button1` | `TButton` | `Beschreibungen` | Bawah-Kiri | `[14, 449, 75, 25]` | `TabOrder=0` |
| `CancelBtn` | `TBitBtn` | `Beschreibungen` | Bawah-Kanan | `[500, 449, 80, 25]` | `TabOrder=2, Kind=bkCancel` |
| `BitBtn2` | `TBitBtn` | `Beschreibungen` | Bawah-Kanan | `[410, 449, 80, 25]` | `TabOrder=1, Kind=bkHelp` |
| `PageControl1` | `TPageControl` | `Beschreibungen` | Tengah-Tengah | `[8, 8, 657, 433]` | `TabOrder=4` |
| `StringGrid1` | `TStringGrid` | `TabSheet1` | Tengah-Tengah | `[8, 8, 625, 385]` | `TabOrder=0` |
| `StringGrid2` | `TStringGrid` | `TabSheet2` | Tengah-Kiri | `[8, 8, 270, 393]` | `TabOrder=0` |
| `StringGrid3` | `TStringGrid` | `TabSheet3` | Tengah-Tengah | `[8, 8, 625, 393]` | `TabOrder=0` |
| `ComboBox1` | `TComboBox` | `TabSheet4` | Atas-Kiri | `[8, 30, 145, 21]` | `TabOrder=0` |
| `ComboBox2` | `TComboBox` | `TabSheet4` | Atas-Tengah | `[168, 88, 145, 21]` | `TabOrder=1` |
| `RadioButton1` | `TRadioButton` | `TabSheet4` | Atas-Tengah | `[336, 88, 49, 17]` | `TabOrder=2` |
| `RadioButton2` | `TRadioButton` | `TabSheet4` | Atas-Kanan | `[392, 88, 129, 17]` | `TabOrder=3` |
| `Memo1` | `TMemo` | `TabSheet4` | Atas-Tengah | `[168, 8, 473, 49]` | `TabOrder=4` |
| `m01` | `TMemo` | `TabSheet4` | Atas-Tengah | `[112, 120, 525, 33]` | `TabOrder=5` |
| `m02` | `TMemo` | `TabSheet4` | Tengah-Tengah | `[112, 160, 525, 33]` | `TabOrder=6` |
| `m03` | `TMemo` | `TabSheet4` | Tengah-Tengah | `[112, 200, 525, 33]` | `TabOrder=7` |
| `m04` | `TMemo` | `TabSheet4` | Tengah-Tengah | `[112, 240, 525, 33]` | `TabOrder=8` |
| `m05` | `TMemo` | `TabSheet4` | Tengah-Tengah | `[112, 280, 525, 33]` | `TabOrder=9` |
| `m06` | `TMemo` | `TabSheet4` | Bawah-Tengah | `[112, 320, 525, 33]` | `TabOrder=10` |
| `m07` | `TMemo` | `TabSheet4` | Bawah-Tengah | `[112, 360, 525, 33]` | `TabOrder=11` |
| `cb01` | `TComboBox` | `TabSheet4` | Atas-Kiri | `[12, 120, 33, 21]` | `TabOrder=12` |
| `k01` | `TEdit` | `TabSheet4` | Atas-Kiri | `[54, 120, 33, 21]` | `TabOrder=13` |
| `cb02` | `TComboBox` | `TabSheet4` | Tengah-Kiri | `[12, 160, 33, 21]` | `TabOrder=14` |
| `k02` | `TEdit` | `TabSheet4` | Tengah-Kiri | `[54, 160, 33, 21]` | `TabOrder=15` |
| `cb03` | `TComboBox` | `TabSheet4` | Tengah-Kiri | `[12, 200, 33, 21]` | `TabOrder=16` |
| `k03` | `TEdit` | `TabSheet4` | Tengah-Kiri | `[54, 200, 33, 21]` | `TabOrder=17` |
| `cb04` | `TComboBox` | `TabSheet4` | Tengah-Kiri | `[12, 240, 33, 21]` | `TabOrder=18` |
| `k04` | `TEdit` | `TabSheet4` | Tengah-Kiri | `[54, 240, 33, 21]` | `TabOrder=19` |
| `cb05` | `TComboBox` | `TabSheet4` | Tengah-Kiri | `[12, 280, 33, 21]` | `TabOrder=20` |
| `k05` | `TEdit` | `TabSheet4` | Tengah-Kiri | `[54, 280, 33, 21]` | `TabOrder=21` |
| `cb06` | `TComboBox` | `TabSheet4` | Bawah-Kiri | `[12, 320, 33, 21]` | `TabOrder=22` |
| `k06` | `TEdit` | `TabSheet4` | Bawah-Kiri | `[54, 320, 33, 21]` | `TabOrder=23` |
| `cb07` | `TComboBox` | `TabSheet4` | Bawah-Kiri | `[12, 360, 33, 21]` | `TabOrder=24` |
| `k07` | `TEdit` | `TabSheet4` | Bawah-Kiri | `[54, 360, 33, 21]` | `TabOrder=25` |
| `ComboBox3` | `TComboBox` | `TabSheet5` | Atas-Kiri | `[8, 49, 145, 21]` | `TabOrder=0` |
| `dsg` | `TStringGrid` | `TabSheet5` | Tengah-Tengah | `[168, 41, 361, 344]` | `TabOrder=1` |
| `GroupBox2` | `TGroupBox` | `TabSheet5` | Atas-Kanan | `[544, 36, 89, 94]` | `TabOrder=2` |
| `Button5` | `TButton` | `GroupBox2` | Atas-Kanan | `[11, 22, 70, 25]` | `TabOrder=0` |
| `Button6` | `TButton` | `GroupBox2` | Atas-Kanan | `[11, 54, 70, 25]` | `TabOrder=1` |

#### Spasial & Label `TFKONVERT`
| Label (`Name`) | Caption DFM | Induk Wadah | Kuadran | Relasi Posisi terhadap Kontrol Input (`Kiri`/`Atas`/`Kanan`) |
| :-- | :-- | :-- | :-- | :-- |
| `Label3` | Bitte wählen Sie | `FKonvert` | Atas-Tengah | ATAS `DriveComboBox3` |
| `Label1` | die Dinge | `FKonvert` | Atas-Tengah | ATAS `DriveComboBox3` |

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `DriveComboBox3` | `TDriveComboBox` | `FKonvert` | Atas-Kiri | `[14, 68, 185, 19]` | `TabOrder=0` |
| `DirectoryListBox3` | `TDirectoryListBox` | `FKonvert` | Tengah-Kiri | `[14, 96, 185, 153]` | `TabOrder=1` |
| `BitBtn7` | `TBitBtn` | `FKonvert` | Bawah-Kanan | `[466, 228, 80, 25]` | `TabOrder=2, Kind=bkOK` |
| `BitBtn8` | `TBitBtn` | `FKonvert` | Bawah-Kanan | `[378, 228, 80, 25]` | `TabOrder=3, Kind=bkCancel` |
| `BitBtn9` | `TBitBtn` | `FKonvert` | Bawah-Tengah | `[290, 228, 80, 25]` | `TabOrder=4, Kind=bkHelp` |
| `CheckBox1` | `TCheckBox` | `FKonvert` | Atas-Kanan | `[224, 67, 305, 17]` | `TabOrder=5` |
| `CheckBox2` | `TCheckBox` | `FKonvert` | Tengah-Kanan | `[224, 91, 305, 17]` | `TabOrder=6` |
| `CheckBox3` | `TCheckBox` | `FKonvert` | Tengah-Kanan | `[224, 115, 305, 17]` | `TabOrder=7` |
| `CheckBox4` | `TCheckBox` | `FKonvert` | Tengah-Kanan | `[224, 139, 305, 17]` | `TabOrder=8` |
| `CheckBox5` | `TCheckBox` | `FKonvert` | Tengah-Kanan | `[224, 163, 305, 17]` | `TabOrder=9` |
| `CheckBox6` | `TCheckBox` | `FKonvert` | Bawah-Kanan | `[224, 187, 305, 17]` | `TabOrder=10` |
| `spe` | `TStringGrid` | `FKonvert` | Tengah-Kanan | `[472, 64, 320, 120]` | `TabOrder=11` |

#### Spasial & Label `TANTH_CF`
| Label (`Name`) | Caption DFM | Induk Wadah | Kuadran | Relasi Posisi terhadap Kontrol Input (`Kiri`/`Atas`/`Kanan`) |
| :-- | :-- | :-- | :-- | :-- |
| `Label21` | Geburtsdatum | `anth_cf` | Atas-Kiri | ATAS `birthdate` |
| `Label48` | Anthropometrie bei Kindern | `anth_cf` | Atas-Tengah | KIRI `examdate` |
| `Label10` | Family name | `anth_cf` | Atas-Tengah | ATAS `familyname` |
| `Label5` | First name | `anth_cf` | Atas-Tengah | ATAS `firstname` |
| `Label4` | Additional Information | `anth_cf` | Atas-Tengah | ATAS `Memo1` |
| `Label47` | Ergebnis | `anth_cf` | Tengah-Kanan | KIRI `ListBox1` |
| `Label34` | Percentile | `anth_cf` | Tengah-Tengah | KANAN `PG` |
| `Label39` | Weight/Age | `anth_cf` | Tengah-Tengah | KANAN `PG` |
| `Label40` | Height/Age | `anth_cf` | Tengah-Tengah | KANAN `PG` |
| `Label41` | Gewicht für Größe | `anth_cf` | Tengah-Tengah | KANAN `PG` |
| `Label46` | 0        25         50        75        100 | `anth_cf` | Tengah-Tengah | KANAN `PG` |
| `Label49` |   25 | `anth_cf` | Tengah-Kanan | dekat `StringGrid2` |
| `Label50` |   50 | `anth_cf` | Tengah-Kanan | dekat `StringGrid2` |
| `Label51` |   75 | `anth_cf` | Tengah-Kanan | dekat `StringGrid2` |
| `Label35` | % vom Median | `anth_cf` | Tengah-Kanan | KIRI `ListBox2` |
| `Label54` | Z-score | `anth_cf` | Tengah-Kanan | KIRI `ListBox2` |
| `Label36` |           | `anth_cf` | Tengah-Kanan | dekat `StringGrid2` |
| `Label37` |           | `anth_cf` | Tengah-Kanan | dekat `StringGrid2` |
| `Label38` |           | `anth_cf` | Tengah-Kanan | dekat `StringGrid2` |
| `Label55` |           | `anth_cf` | Tengah-Kanan | dekat `StringGrid2` |
| `Label56` |           | `anth_cf` | Tengah-Kanan | dekat `StringGrid2` |
| `Label57` |           | `anth_cf` | Tengah-Kanan | dekat `StringGrid2` |
| `Months` |           | `anth_cf` | Tengah-Kanan | KIRI `StringGrid2` |
| `Label63` | Monate | `anth_cf` | Tengah-Kanan | KIRI `StringGrid2` |
| `Label43` |             | `anth_cf` | Tengah-Kanan | dekat `StringGrid2` |
| `Label44` |           | `anth_cf` | Tengah-Kanan | dekat `StringGrid2` |
| `Label45` |            | `anth_cf` | Tengah-Kanan | dekat `StringGrid2` |
| `Label3` | Please select a subject here | `anth_cf` | Atas-Kanan | ATAS `ListBox1` |

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `birthdate` | `TDateTimePicker` | `anth_cf` | Atas-Kiri | `[8, 56, 100, 21]` | `TabOrder=0, Kind=dtkDate` |
| `girl` | `TRadioButton` | `anth_cf` | Atas-Kiri | `[127, 40, 69, 17]` | `TabOrder=1, TabStop=True` |
| `boy` | `TRadioButton` | `anth_cf` | Atas-Kiri | `[127, 63, 79, 17]` | `TabOrder=2, TabStop=True` |
| `PG` | `TProfGrid` | `anth_cf` | Tengah-Kiri | `[8, 93, 256, 412]` | `TabOrder=3, ScrollBars=ssVertical, OnKeyPress=PGKeyPress` |
| `familyname` | `TEdit` | `anth_cf` | Atas-Tengah | `[282, 62, 130, 21]` | `TabOrder=4` |
| `firstname` | `TEdit` | `anth_cf` | Atas-Tengah | `[426, 62, 130, 21]` | `TabOrder=5` |
| `Memo1` | `TMemo` | `anth_cf` | Atas-Tengah | `[282, 111, 274, 72]` | `TabOrder=6, OnKeyPress=Memo1KeyPress` |
| `examdate` | `TDateTimePicker` | `anth_cf` | Atas-Kanan | `[512, 8, 100, 21]` | `TabOrder=7, Kind=dtkDate` |
| `SpinEdit1` | `TSpinEdit` | `anth_cf` | Atas-Kanan | `[624, 8, 49, 22]` | `TabOrder=8` |
| `SpinEdit2` | `TSpinEdit` | `anth_cf` | Atas-Kanan | `[680, 8, 49, 22]` | `TabOrder=9` |
| `ListBox1` | `TListBox` | `anth_cf` | Atas-Kanan | `[570, 62, 175, 122]` | `TabOrder=10` |
| `ListBox2` | `TListBox` | `anth_cf` | Tengah-Kanan | `[762, 184, 71, 40]` | `TabOrder=11` |
| `StringGrid2` | `TStringGrid` | `anth_cf` | Bawah-Kanan | `[759, 368, 320, 120]` | `TabOrder=12` |
| `Chart_single` | `TButton` | `anth_cf` | Bawah-Tengah | `[282, 353, 217, 25]` | `TabOrder=13` |
| `Chart_multi` | `TButton` | `anth_cf` | Bawah-Kanan | `[529, 353, 217, 25]` | `TabOrder=14` |
| `BitBtn1` | `TBitBtn` | `anth_cf` | Bawah-Kanan | `[670, 482, 75, 25]` | `TabOrder=15, Kind=bkClose` |
| `BitBtn2` | `TBitBtn` | `anth_cf` | Bawah-Kanan | `[584, 482, 75, 25]` | `TabOrder=16, Kind=bkHelp` |

#### Spasial & Label `TGRAFIKANTHRO`
*(Tidak memiliki `TLabel`)*

| Kontrol | Class | Wadah | Kuadran | `(Left,Top,W,H)` | Atribut Layout, TabOrder, Event Direct-Manipulation |
| :-- | :-- | :-- | :-- | :-- | :-- |
| `Print` | `TButton` | `Grafikanthro` | Bawah-Kanan | `[504, 401, 80, 25]` | `TabOrder=1` |
| `BitBtn1` | `TBitBtn` | `Grafikanthro` | Bawah-Kanan | `[592, 401, 80, 25]` | `TabOrder=2, Kind=bkClose` |
| `ScrollBox1` | `TScrollBox` | `Grafikanthro` | Tengah-Tengah | `[0, 0, 685, 385]` | `TabOrder=3, Align=alTop` |
| `Button1` | `TButton` | `Grafikanthro` | Bawah-Tengah | `[408, 401, 80, 25]` | `TabOrder=0` |
| `GroupBox1` | `TGroupBox` | `Grafikanthro` | Bawah-Kiri | `[8, 392, 393, 41]` | `TabOrder=4` |
| `RadioButton1` | `TRadioButton` | `GroupBox1` | Bawah-Kiri | `[8, 16, 113, 17]` | `TabOrder=0, TabStop=True` |
| `RadioButton2` | `TRadioButton` | `GroupBox1` | Bawah-Kiri | `[132, 16, 125, 17]` | `TabOrder=1` |
| `RadioButton3` | `TRadioButton` | `GroupBox1` | Bawah-Tengah | `[268, 16, 117, 17]` | `TabOrder=2` |


---

## 5.2 Bedah Format File `.epl`, Database Pangan, Rekomendasi, & Antropometri

Seluruh file teks dan biner NutriSurvey menggunakan pengkodean karakter **`Windows-1252` (CP1252)**, akhiran baris **`CRLF` (`\r\n`)**, byte order **Little-Endian (x86)**, tipe float **`IEEE-754 Single (float32)`**, serta string Pascal **`ShortString`** (`[1-byte len][len bytes data]`, sisa kapasitas hingga `MaxLen` di-pad nol atau sampah memori lama).

### A. Format Berkas Rencana Diet `.epl` (`diet.epl`, `noname.epl`, `Speichern2Click @ 0x55ce48`, `0x496d38`)

File `.epl` adalah file teks CP1252 tab-delimited terdiri atas **blok baris workspace** (baris `1 .. LastNonEmptyRow`) diikuti tepat **3 baris footer metadata wajib** (`0x496d38`, dicetak langsung setelah item terakhir yang kolom `Col 3` atau nama-nya terisi):

| Bagian Baris | Format Exact | Makna & Aturan Parsing |
| :--- | :--- | :--- |
| **Header Section Meal** | `\t\t<HEADING>` (`Col0=""`, `Col1=""`, `Col2="BREAKFAST"`) | Pada grid: `Col 1` diset `'_'`, `Col 2 = HEADING`. Menjadi batas awal blok **Meal analysis (`MA`)**. |
| **Baris Kosong Pemisah** | `\t\t` | Diubah menjadi baris grid kosong di antara waktu makan. |
| **Baris Item Makanan / Resep** | `<grams>\t<code7>\t<food_name>\t<portion_txt>` | `Col 0` (`grams`): float teks (pembaca `0x489058` menerima `.` maupun `,`); penulis menyimpan `Round`/`Float` 1 desimal dari `Col 3`. `Col 1`: kode 7 char (`B101000` BLS atau `_014800` resep). `Col 2`: nama makanan (di-refresh dari `bls.dat` saat load lewat `UpdateRightPanel`). `Col 3` (`portion_txt`): teks porsi kolom 4 mis. `'1 Slice thin'` (opsional kosong `""`). |
| **Format Legacy / `foodfreq.dat`** | `0\t<code7>\t<food_name> (<default_portion_g> g)` | Dibedakan lewat panjang string / nama file `foodfreq.dat`; kolom 0 bernilai frekuensi `0` (bukan gram), porsi standar dicantumkan dalam tanda kurung pada nama. |
| **Footer Baris N-2 (Profil Energi & Aktivitas `#`-delimited)** | `a <Days:2d><RecGrp:2d><H_cm:3d><W_kg:3d><Age:2d><Sex:1c>#<Min1:4d><Rate1:2d><Name1>#<Min2:4d><Rate2:2d><Name2>#<Slot3..Slot8>#<Min9:4d><Rate9:2d><Name9>#<PAL_pct>#<WorkChar>#<FatPct:2d>#<Waist:3d>#<Hip:3d>` | Ditulis oleh `0x00496d38`: contoh `diet.epl` L48 = `a 1 1170 6537w# 420 0[0] Sleeping#1020 2[2] Eating or sitting#   0 4[4] Light work#...#100## 0#  0#  0`. Angka integer diformat fixed-width right-aligned spasi (`0x402fec`: width 2/3/4). Urutan field header `a`: `Days` (`2` char `' 1'`), `RecGrp` (`2` char indeks 1-based ke file `.rcd` `' 1'`), `H_cm` (`3` char `'170'`), `W_kg` (`3` char `' 65'`), `Age` (`2` char `'37'`), `Sex` (`1` char `'w'`/`'m'`), 9 slot aktivitas (`Min1..9` 4 char, `Rate1..9` 2 char, `Name1..9`), `PAL_pct` (`100`, `120`, `145`, `165`, `185`, `220`), `WorkChar`, `FatPct` (2 char), `Waist` (3 char), dan `Hip` (3 char). |
| **Footer Baris N-1 (Tanggal & Metadata Plan Tab-delimited)** | `<D1>\t<M1>\t<Y1>\t<D2>\t<M2>\t<Y2>\t<I1>\t<I2>\t<Chr>\t<RoundEnergy:3>\t` | Contoh `diet.epl` L49: `20\t10\t2003\t20\t10\t2007\t102000\t16000\tw\t   0\t`. Menyimpan tanggal awal & akhir (`word` di `[edi+0..10]`), dua integer 32-bit, flag `char` (`'w'`), dan target/estimasi energi terformat `(3,0)`. |
| **Footer Baris N (Komentar Plan)** | `<CommentString>` | Nilai `[0x57ebbc]` (`Edit > Information for the food record`); sering kosong `""` di akhir file (`diet.epl` L50). |

### B. Database Pangan `bls.dat` (1.231.140 byte = 1.065 record × 1.156 byte)

Tidak memiliki header file. Loader `FUN_00496f9c` membaca berurutan record tetap berukuran **`1.156` byte (`0x484`)**:

| Offset Hex | Ukuran | Tipe Pascal/Biner | Makna & Aturan Exact |
| :--- | --: | :--- | :--- |
| `0x000..0x007` | 8 B | `string[7]` (`u8 len + char[7]`) | Kode makanan 7 karakter: huruf ke-1 adalah grup (`B..Z` untuk BLS, `'_'` untuk resep/custom `'Z000001'`). |
| `0x008..0x0d0` | 201 B | `string[200]` (`u8 len + char[200]`) | Nama makanan CP1252. (Catatan: kolom *Synonyms* di UI diambil dari bagian teks setelah pemisah/ekstensi atau buffer paralel saat pencarian/edit). |
| `0x0d1` | 1 B | Padding | Alignment byte. |
| `0x0d2..0x451` | 896 B | `array[1..224] of Single` (`<224f`) | Kadar 224 nutrien **per 100 g bagian dapat dimakan**. Energi (`idx 0`, `GJ`) tersimpan dalam **kJ**. **Sentinel nilai kosong:** bytes `95 bf d6 b3` (`-1.16955e-7`); kode mengecek `< 0.0` (`_DAT_0055b87c = 0.0`). |
| `0x452..0x455` | 4 B | `Single` (`<f`) | Berat **Standard portion (`g`)** (dipakai pada `TPortionen` Row 1 & mode `foodfreq.dat`). |
| `0x456..0x475` | 32 B | `array[1..8] of Single` (`<8f`) | Hingga 8 ukuran porsi alternatif dalam gram (`0.0` bila slot kosong). |
| `0x476..0x47d` | 8 B | `array[1..8] of Byte` | Hingga 8 ID satuan porsi (`1..131` menunjuk indeks tabel Lampiran B di `sprache.dat`; contoh `[59, 105, 107]` = `Spoon`, `Slice thin`, `Slice thick`). |
| `0x47e..0x481` | 4 B | `Single` / `uint32` | Harga / field tambahan (umumnya `0`). |
| `0x482` | 1 B | `Char` (`0x42 = 'B'`) | Marker sumber database (`'B'` untuk BLS standar). |
| `0x483` | 1 B | `Byte` | Field flag / kitchen-waste byte pada record spesifik (misalnya `0x00`, `0xb8`, atau `0xd2` pada biner `bls.dat`). |

> **Urutan 224 Kolom Nutrisi:** Urutan indeks `1..224` (`0-based: 0..223` di array float `bls.dat` dan `*.rcd`) mengikuti **100% verbatim tabel Lampiran A preset `All`** (`ID 1` `energy` `'GJ  '` s.d. `ID 224` `Price 9` `'L1'`). Indeks `1..133` aktif; `134..189` kosong; `190..215` tambahan AS/karotenoid/sterol (`Nickel..Beta sitosterol`); `216..224` (`Price 1..9`).

### C. Berkas Rekomendasi Gizi `*.rcd` (`dge2000.rcd`, `dge.rcd`, `fao-who.rcd`, `rda.rcd`)

Tidak memiliki header file. Loader `FUN_00497464` membaca record biner tetap berukuran **`957` byte (`0x3bd`)** per grup populasi:
- `0x000..0x03c` (`61` byte): `label: string[60]` — nama grup umur/gender verbatim (mis. `'Women 19-24 years'`, `'Pregnant > 4 months'`).
- `0x03d..0x3bc` (`896` byte): `array[1..224] of Single` (`<224f`) — target rekomendasi harian per nutrien dalam satuan yang **sama** dengan `sprache.dat` (energi disimpan dalam **`kJ`**, mis. `Women 19-24 years` = `7949.6 kJ` / `~1900 kcal`). **Sentinel tidak ada rekomendasi:** `-1.0f` (`0xbf800000`).
- **Penyimpanan grup umur/gender:** Seluruh kelompok disimpan sebagai daftar datar berurutan (`dge2000.rcd` = `22 × 957 = 21.054 B`; `dge.rcd` = `22 × 957 = 21.054 B`; `fao-who.rcd` = `17 × 957 = 16.269 B`; `rda.rcd` = `18 × 957 = 17.226 B`). Urutan baris dalam file langsung menentukan `ItemIndex` `TMain.ComboBox1`.

### D. Berkas Pendukung Lainnya (`rezepte.dat`, `sprache.dat`, `winebis.ini`, `gruppen.dat`, `DECKUNG.DAT`, `Naehrstoff_Erhaltung.dat`, `zwischen.dat`, `anthro_data.dat`, `ant_new.dat`)

1. **`rezepte.dat` (38.535 B, teks CP1252, dibaca `FUN_00497740` @ `0x497740` & `TRezepte`):**
   - Blok tiap resep diawali `<TotalRawGram[1..5]><Code7_or_Tab><RecipeName>`, mis. `'1825\t_014800\tApple sauce (R)'` (kode resep diawali `'_'`).
   - Baris kedua literal: `'Zusammensetzung:'` (pemisah header bahan).
   - Baris bahan: `<Gram>\t<Code7>\t<FoodName>` berulang hingga baris `'0'` (atau sentinel akhir bahan), diikuti catatan/annotations multi-baris, lalu penutup `///` / `---` / `***` sebelum resep berikutnya (`0x497b6d..0x497b89`). Saat disimpan ulang di `rezepte.dat`, membuat backup `rezepte.bak`.
2. **`sprache.dat` / `sprache.org` (36.210 B, teks CP1252):**
   - Baris `1..1120`: tepat `224 × 5` baris metadata tiap nutrien (`long`, `short`, `unit`, `BLS_code`, `decimals`), mengisi struktur 53-byte/entri di `[0x57f4c8]`.
   - Blok di antara karakter pemisah `'¥'` (`0xa5`): `131` nama satuan porsi (`Lampiran B`), `6` nama heading standar, `31` occupations, `81` sports, serta string UI `sp[1..~900]` (termasuk label grup `'B'..'_'` dan pesan dialog).
3. **`winebis.ini` (8.910 B = 2 × 4.455 B struct `0x1167`, diinisialisasi `FUN_0048bc70` @ `0x48bc70`):**
   - `0x0000..0x0050`: `string[80]` direktori program (`D:\KULIAH-2\SAYANGG\NUTRISURVEY`).
   - `0x0051..0x0054`: `Single` faktor konversi energi **`4.184`** (`0x4085e354` untuk `kcal`, `1.0` untuk `kJ`).
   - `0x0057..0x0136`: `array[1..224] of Byte` daftar ID nutrien aktif saat ini; `0x0137..0x0255`: `7 × string[40]` nama preset (`Standard`, `Main nutrients`, `Fats`, `Amino acids`, `Vitamins`, `Minerals`, `All`); `0x0256..0x0875`: `7 × 224` byte isi ketujuh preset (`Lampiran A`).
   - `0x0876..0x0c40`: 4 slot MRU `string[120]`; `0x0c41..0x0c91`: path word processor (`ww;c:\...\WINWORD.EXE`); `0x0c92`: mode makronutrien (`'B'` Fix values `0x42` vs `'M'` Calculated); `0x0d9f`: nama file `.rcd` aktif (`dge2000.rcd`); `0x0ed8`: lebar kolom `Portions` (`0` = tersembunyi, non-nol = tampil); `0x0f48..0x1113`: lebar piksel kolom `StringGrid1` (`uint16[228]`, mis. Col 0=`30`, Col 1=`0`, Col 2=`250`, Col 3=`74`, Col 4=`0`, Col 5+=`64` `'0x0040'`).
4. **`gruppen.dat` (6.278 B, 299 baris CP1252):** Blok grup utama `(<Huruf>) <Nama>` dipisahkan baris kosong; diikuti daftar sub-grup 2-karakter `(<Huruf><Digit>) <Nama>` (misalnya `B0..B9` untuk kelompok `B`, berlanjut untuk seluruh huruf grup `C..Z` dengan mengecualikan `I` dan `O`).
5. **`DECKUNG.DAT` (1.376 B, 166 baris CP1252):** Tiap blok dimulai baris `þ<nama_nutrien_long>` (karakter Latin-1 `0xfe`), satu baris kosong, lalu deretan kode makanan 7-karakter (contoh `J381011`, `M713100` sesuai blok nutrien target).
6. **`Naehrstoff_Erhaltung.dat` (12.384 B, 227 baris CP1252 tab-delimited, koma desimal Jerman):** 2 baris header kategori + 15 kolom metode pemasakan verbatim (`mit Garflüssigkeit`: `Kochen`, `Dämpfen`, `Dünsten`, `Braten Pfanne`, `Braten Ofen`, `Frittieren`; `ohne Garflüssigkeit`: `Kochen`, `Dämpfen`, `Dünsten`, `Braten Pfanne`, `Braten Ofen`; `Paniert gegart in`: `Pfanne`, `Ofen`, `Friteuse`; `Backen Ofen`). Baris ke-3 (`ID=0`) adalah **`Mengenausbeute`** (yield berat akhir `0,9` / `0,75`); baris ke-4..227 (`ID=1..224`) adalah faktor retensi `0,000..1,000` per nutrien.
7. **`intervie.dat` (54.155 B, 1.690 baris)** & **`foodfreq.dat` (5.069 B, 155 baris):** `intervie.dat` memakai indentasi `\t` 0–3 level untuk node pohon `TInterview.Outline1`, daun berformat `<Code7> <Name>`.
8. **`zwischen.dat` (7.553 B, CP1252 CRLF):** Berkas clipboard internal `Ctrl+C`/`Ctrl+X`/`Ctrl+V`: menyimpan salinan baris grid `TMain.StringGrid1` per baris teks (kode makanan, nama, gramatur, porsi, diikuti kolom nilai nutrien yang terformat koma spasi-padded, satu sel per baris).
9. **`anthro_data.dat` (338 B):** Berkas anak/subjek `Tanth_cf`: baris 1 format tanggal (`'dmy'`), tiap record dipisahkan `'¥'` (`0xa5`), diikuti `<Nama Lengkap>`, `<m/w>`, `<DD.MM.YYYY>`, `<Additional info>`, lalu baris-baris kunjungan `(tanggal, BB, TB)`.
10. **`ant_new.dat` (25.664 B = 1.604 × 16 B biner `<4f>`):** Tabel referensi antropometri CDC 2000 metode LMS `(x, L, M, S)`:
    - Baris `0..240` (241 baris, usia `0..7289.227` hari): Boy Weight-for-Age; `241..481` (241 baris): Girl Weight-for-Age;
    - `482..722` (241 baris): Boy Length/Height-for-Age; `723..963` (241 baris): Girl Length/Height-for-Age;
    - `964..1022` (59 baris, panjang `45.5..103.5` cm): Boy Weight-for-Length; `1023..1081` (59 baris): Girl Weight-for-Length;
    - `1082..1126` (45 baris, tinggi `77.5..121.5` cm): Boy Weight-for-Height; `1127..1171` (45 baris): Girl Weight-for-Height;
    - `1172..1387` (216 baris, usia `745.662..7289.227` hari): Boy BMI-for-Age; `1388..1603` (216 baris): Girl BMI-for-Age.

---

## 5.3 Presisi Rumus Matematis, Pembulatan, Konversi, & Perilaku Kalkulasi

Seluruh aritmetika inti dieksekusi di **x87 80-bit extended (`float10`)** lalu disimpan kembali ke **`Single` (`float32`)**. Berikut spesifikasi matematis 1:1 hasil disassembler:

1. **Konversi Satuan Energi (`kJ` <-> `kcal`):**
   - Konstanta biner di `[winebis+0x51]`: **`4.184`** (`Single 0x4085e354`) jika `kcal` aktif, atau **`1.0`** jika `kJ` aktif.
   - Untuk nutrien ke-`0` (`energy`, selalu tersimpan per `100 g` dalam kJ): $E_{\text{tampil}} = \frac{E_{\text{kJ}}}{4.184}$ bila unit = `kcal`. Pada mode `A%` (`G%`), nilai rekomendasi energi dari `.rcd` (juga tersimpan dalam kJ) ikut dibagi `[winebis+0x51]` (`0x55a6c7..0x55a6eb`).
2. **Aturan Pembulatan & Format Angka Desimal (`0x4891a4`, `0x489234`, `0x40b2b8`):**
   - Delphi RTL `0x40b2b8` (`FloatToStrF(val, ffFixed, precision, digits)`) menggunakan mode rounding hardware default x87 **`Round-Half-to-Even` (Banker's Rounding)** dan **`Round()` (`0x402cb0`, `fistp qword`)** saat membulatkan bilangan bulat (mis. gram hasil `Adjusting the energy` dan persen Atwater).
   - **Grid Utama (`TMain.StringGrid1` via `FUN_005595b0`):** Seluruh kolom energi & nutrien `Col 5..N` memanggil `0x4891a4(width=6, decimals=1)` -> **selalu `1` angka desimal** untuk sel terhitung; bila `bls.nutrients[k] < 0.0` (sentinel `-1.16955e-7`), sel diisi string kosong `''` (bukan `0.0`).
   - **Panel Kanan (`ListBox1` via `0x489234`):** Memanggil `0x489234(width, decimals=1)` (`width=5` untuk `TA`/`FA`/`MA`, `width=6` untuk `A%`), dengan pengecualian khusus: jika nilai `< 0.0` (mis. nutrien tanpa target di mode `A%` bernilai `-1.0`), `0x489234` mengganti angka dengan **`'   -'`**.
   - **Kolom `decimals` di `sprache.dat` (`0..3`):** Disimpan di memori meta dan disunting di `TBeschreibungen`, tetapi pada `StringGrid1` dan `ListBox1` build English `nutrisurvey.unpacked.exe`, pemformatan utama memaksa `1` desimal (`decimals=1`). Pada **`TSearch.TrackBar1Change` (`0x4f8490`)**, jika `max_stat < 10.0`, diformat `1` desimal `(5,1)`; jika `>= 10.0`, dibulatkan bulat `0` desimal `(6,0)`.
3. **Multiplier `Portion` (`TPortionen`, `0x500744` & `0x5009b4`) & Pembagi `Days` (`UpDown1`):**
   - Pada `TPortionen`, berat gram porsi dibaca sebagai integer lewat `StrToInt` (`0x40a480`). Keypad `&1..&9` mengalikan faktor integer `1..9` dengan `StrToInt(Edit1)` jika terisi atau `Col 1` gram baris terpilih -> `Col 3 = amount_int`, `Col 4 = '<faktor> <nama_porsi>'`. Jika dalam mode Food Frequency `'w'`, dipilih radio `weekly` membagi hasil `amount / 7.0`, sedangkan `monthly` membagi `amount / 30.0`, lalu diformat integer `(5,0)` dan mengosongkan label porsi `Col 4`.
   - **Pembagi `Days` ($D \ge 1$, `[0x57efe4]`):** Membagi seluruh penjumlahan di `FUN_0055e9b0` (**`TA`** & **`A%`**) dan `FUN_0055e1ec` (**`MA`**) dengan $D$. Pada **`FA` (`EA`, Food analysis)**, `D` **TIDAK** membagi nilai — menampilkan kandungan tepat dari baris aktif sesuai `Col 3` gram.
4. **Rumus Persen Energi Makronutrien (Atwater kJ/g) & Mode `TA` / `A%` / `FA` / `MA` / `NC`:**
   - Pada setiap recalculation (`FUN_0055e1ec`, `FUN_0055e9b0`, `0x55a859`), program **selalu** menjumlahkan 4 makronutrien internal (`Protein[3]`, `Fat[4]`, `Carbohydrate[5]`, `Alcohol[9]`) + 2 nutrien pilihan printout (`[winebis+0xe34]`, `[winebis+0xe35]`) walaupun sedang tidak tampil di view aktif!
   - $\text{MacroKJ} = 17 \cdot P + 37 \cdot F + 17 \cdot C + 29 \cdot A$ (`0x5595b0 @ 2690`). Jika $\text{MacroKJ} > 0$, persen energi masing-masing adalah $\text{Round}\!\left(\frac{g_m \cdot f_m}{\text{MacroKJ}} \cdot 100\right)$ ditampilkan inline ` (XX%)`.
   - **`A%` (`G%`):** Menggunakan target $R_{p,n}$ dari `.rcd` (jika mode Calculated `12/30/58` @ `0x48d6ec` aktif: $P_{\text{rec}} = \min\!\left(80.0, \frac{0.12 E_{\text{req,kJ}}}{17}\right)$, kelebihan kJ $(P_{\text{raw}}-80)\cdot 17$ ditambah ke $C_{\text{rec}} = \frac{0.58 E_{\text{req,kJ}}}{17} + \frac{\text{excess}}{17}$, $F_{\text{rec}} = \frac{0.30 E_{\text{req,kJ}}}{37}$).
   - **`MA` (`ZA`):** Mencari mundur baris pertama `Col 1 == '_'` (section header di atas kursor) dan maju sebelum baris `'_'` berikutnya (`0x55e295..0x55e46d`), merata-rata hanya baris makanan di blok tersebut lalu membagi $D$.
   - **`NC` (`NA`):** Menyembunyikan `ListBox1` (`Visible=False`), mengatur `StringGrid1.Align = alClient` (`SetBounds`).
5. **Rumus Kebutuhan Energi & Antropometri (`TEnergy`: `0x0048a778` & `0x005725c0`):**
   - **BMR (`[0x57efb8]`, kJ/hari) memakai persamaan daya Kleiber/Fleisch dengan koreksi indeks ponderal & usia (BUKAN Harris-Benedict):**
     - **Laki-laki (`'m'`):** $\text{BMR}_{\text{m}} = 297.9 \cdot W^{0.75} \cdot \left(1 + 0.004(30 - A) + 0.01\left(\frac{H}{W^{1/3}} - 43.4\right)\right)$
     - **Perempuan (`'w'`):** $\text{BMR}_{\text{w}} = 275.3 \cdot W^{0.75} \cdot \left(1 + 0.004(30 - A) + 0.018\left(\frac{H}{W^{1/3}} - 42.1\right)\right)$
   - **PAL Radio & Aktivitas 24-jam (`[0x57f0ac]`, kJ/hari):**
     - 5 radio `Kind of work` menetapkan `[0x57f4c4]` ke **`120`** (`very light`), **`145`** (`light`), **`165`** (`medium`), **`185`** (`heavy`), **`220`** (`very heavy`) dan mereset `Sitting` ke `0`.
     - Tambahan energi: $\text{LU} = W \cdot \sum_{i=1}^{9} \frac{\text{min}_i}{60} \cdot \text{rate}_i + \left(\frac{\text{PAL\%}}{100} - 1\right)\text{BMR}$. Total kebutuhan = $\text{BMR} + \text{LU}$.
   - **BMI & Berat Badan Ideal (`0x572d8c..0x57306d`):** $\text{BMI} = \frac{W}{(H/100)^2}$; bila $A < 70$, $\text{BMI}_{\text{opt}} = 0.1 \cdot A + 19.5$ dan $W_{\text{rec}} = \text{BMI}_{\text{opt}} \cdot (H/100)^2$ dengan rentang `(0.1*A+17 .. 0.1*A+22)`; bila $A \ge 70$, $\text{BMI}_{\text{opt}} = 26.5$ dan rentang `'BMI (24-29)'`.
6. **Rumus `TSearch` `'Density'` (`0x004f515d..0x004f52ee`):**
   - Untuk kriteria `Density`, nilai yang dihitung adalah **gram bahan pangan yang dibutuhkan agar mencapai jumlah target nutrien** yang diinput pengguna:
     $$G_{\text{needed}} = \frac{\text{Target\_Amount} \times 100.0}{V_{\text{per 100g}}}$$
     (untuk energi, dibagi faktor `4.184` lebih dulu bila unit = `kcal`; makanan hanya masuk daftar hasil jika $0 < G_{\text{needed}} < 10000\text{ g}$).
7. **Rumus `TRezepte` Yield & Nutrient Retention (`0x0050ced0` & `0x0050e850`):**
   - Menjumlahkan seluruh berat mentah bahan ($\sum g_{\text{ingr}}$), mengambil vektor retensi $r_{k} \in [0, 1]$ untuk skema `NE01..NE15` dari `Naehrstoff_Erhaltung.dat`, menskalakan dengan faktor penguapan/yield hasil (`Mengenausbeute` / `Edit1`), sehingga kadar resep per 100 g menjadi:
     $$\text{Recipe}_{k, 100\text{g}} = \frac{\sum_{i} \left(\frac{g_i}{\text{TotalRaw}} \cdot \text{Food}_{i,k}\right) \cdot r_k}{\text{YieldRatio}}$$

---

## 5.4 Audit Interaksi Mikro & Direct Manipulation di Dalam Modal Dialog

### A. Standar Wajib: `TNaehrstoffwahl` (`Nutrient selection`, `F3`, `0x50627c..0x507308`)

| Mekanika Interaksi | Status di Native (`nutrisurvey.unpacked.exe`) | Implementasi Kode Biner Asli |
| :--- | :--- | :--- |
| **a. Drag-and-Drop Transfer (Antar Daftar)** | **AKTIF penuh dua arah** (`VerfugbNst` <-> `AngezNst`) | Kedua `TListBox` diset `DragMode=dmAutomatic`. `OnMouseDown` (`0x506c74`, `0x506d68`) memanggil `BeginDrag(False, -1)` pada klik kiri. `DragOver` (`0x506c50`, `0x506d44`) menerima segala `Source is TListBox`. `VerfugbNst -> AngezNst`: menyisipkan tepat di indeks `TopIndex + (Y div 13)` (dibatasi `<= Count` dan **`Y > 12`** agar item index 0 tidak tertindih) lalu menghapus dari `VerfugbNst`. `AngezNst -> VerfugbNst`: menyisipkan di **`index 0`** (paling atas `VerfugbNst`) lalu menghapus dari `AngezNst` (kecuali index `0` `energy`, **terkunci** via `cmp ItemIndex, 0; je skip`). |
| **b. Drag-and-Drop Reordering (Dalam Daftar)** | **AKTIF di `AngezNst` saja** (di `VerfugbNst` diabaikan) | `AngezNstDragDrop` (`0x506aac`): jika `Source == AngezNst`, `ItemIndex > 0` (`energy` di slot `0` **tidak bisa digeser**), dan `Y > 12`, menghapus `Items[ItemIndex]` dan memanggil `Items.Insert(Y div 13, str)` (`ItemHeight=13 px`). Di `VerfugbNstDragDrop`, jika `Source == VerfugbNst`, tidak melakukan apa-apa (hanya terima dari `AngezNst`). |
| **c. Alternatif Interaksi (`DblClick`, Tombol Panah, `MultiSelect`)** | **TIDAK ADA tombol panah `>`, `<`, `>>`, `<<` dan TIDAK ADA `OnDblClick` di DFM; `MultiSelect=True` hanya kosmetik VCL saat memilih, transfer tetap 1-per-1!** | Tidak ada `TButton`/`TSpeedButton` panah pada form. Baik `VerfugbNst` maupun `AngezNst` memiliki `MultiSelect=True` di DFM, sehingga pengguna bisa menyorot banyak baris dengan `Ctrl+Click`/`Shift+Click`, tetapi `DragDrop` hanya membaca **1 item tunggal `ListBox.ItemIndex`** (`0x43029c`) alih-alih loop `Selected[i]`. Tombol alternatif resmi di native hanyalah **`&Sort` (`Button2Click`)** (mengurutkan ulang kedua daftar menurut indeks kanonik `1..224`), **`Reset` (`Button1Click`)**, serta **7 radio + nama preset (`RadioButton1..7` / `Edit1..7`)**. |
| **d. Live State Synchronization** | **Sinkronisasi penuh saat klik `&OK` (`BitBtn1Click @ 0x506664`)** | Menulis ulang 7 nama preset ke `[winebis+0x137..]`, memanggil `Zuordnen` (`0x50627c`) memetakan teks `AngezNst` ke array ID aktif `[winebis+0x57..]`, menyalinnya ke slot preset radio aktif, menyimpan `winebis.ini` (`0x48b328`), lalu saat kembali ke `TMain`, `FormActivate`/`UpdateRightPanel` mendeteksi perubahan jumlah nutrien aktif (`[0x57f008] != [0x57f3f8]`), mengubah `StringGrid1.ColCount = N + 5`, memperbarui header & seluruh sel kolom nutrien grid utama + `ListBox1` panel kanan! |

### B. Ringkasan Interaksi Mikro & Direct Manipulation Seluruh Modal Aktif Lainnya

| Modal | Drag-Drop / Mouse Direct Manipulation | Double-Click / Shortcut / Multi-Select | Sinkronisasi State ke Workspace |
| :--- | :--- | :--- | :--- |
| **`TMain` Grid** | Seleksi rentang klik-seret mouse; resize lebar kolom garis header (`goColSizing`); klik-kiri geser sel | `Col 2` DblClick buka `PopupMenu1`; `Col 3` DblClick atau `p`/`P` buka `TPortionen`; `FormKeyPress` ketik langsung tanpa `<input>` overlay | Ketik angka di `Col 3` langsung hitung ulang sel & `ListBox1` **per ketukan** |
| **`TLebensmittelwahl`** | Scroll grid + `&Fix` kolom tetap (`FixedCols`); tidak ada search box di dalam modal | `LM_WahlDblClick` / `Enter` pilih makanan; `Click` cek foto & tampilkan `BitBtn1` (`Picture`) dinamis | Menulis kode/nama ke baris aktif, memindah kursor ke `Col 3` (`Amount`), tutup modal |
| **`TPortionen`** | Keypad cepat 3×3 (`&1..&9`) di dalam `GroupBox1` langsung memicu hitung & tutup; `Button1` fokus `Edit1` | `StringGrid2DblClick` / `Enter` terapkan porsi (`weekly /7`, `monthly /30` di mode `'w'`) | Menulis integer gram ke `Col 3` dan `<n> <satuan>` ke `Col 4`, langsung hitung ulang |
| **`TSearch`** | `TrackBar1` (`0..10000`) slider geser langsung mengisi batas `Amount` pada baris aktif `StringGrid1`; klik `ListBox1` langsung update statistik `max` & `Ø` di grid | **`ListBox1` MultiSelect** filter 24 grup; pilih `'='` di `ComboBox1` memicu nested `InputBox('Amount')`; `CheckBox1` normal portion langsung update `StatBerechnen` | `OK` jalankan `Suche` (`'e'` / `'m'`) & tampilkan daftar hasil (membantu entry atau laporan) |
| **`TRezepte`** | 15 tombol retensi (`NE01..NE15`) mengisi grid `Ausbeute` seketika dari `Naehrstoff_Erhaltung.dat` | `Button1` (`Copy to main spreadsheet`) menyalin resep; `Edit1` yield mengubah faktor pengali | `&Save` tulis `rezepte.dat` (backup `.bak`) & aktifkan kode `_...` di database live |
| **`TInterview`** | Tree hierarki `Outline1` (`otOwnerDraw`), 9 tombol frekuensi cepat `0, 1/4, 1..7` + `PopupMenu1` cermin; `&Contents`/`R&ecipe` memunculkan overlay `ListBox1 + BitBtn2` | Klik item/tombol langsung memperbarui angka frekuensi di node `Outline1` | `&Transfer` ekspor ke `intervie.epl` & muat langsung ke `TMain.StringGrid1` |
| **`TPortionsgroessen`** | Klik `&Insert` memunculkan overlay `ListBox1` berisi 131 satuan porsi | Double-click `ListBox1` menyisipkan satuan langsung ke sel terpilih `StringGrid1` | `&OK` menanyakan `sp[141]` & menulis ke `bls.dat` |
| **`TManalys` & `TGrafikFormN`** | `FileListBox1` dengan `MultiSelect=True` untuk analisis batch banyak `.epl` | Klik drive/direktori live sinkron; `CheckBox` meng-enable/disable `GroupBox1` | Ekspor `result.txt`/`group.txt`/`lm.txt` atau merender grafik perbandingan |
| **`TLEBENSMITTEL`** | `Change view` tukar matriks penuh vs single transposed; `Fix column` mengunci kolom kiri | `Double-Click` / `Edit` langsung pada sel `StringGrid1`/`StringGrid2` + `Memo1` `lm_info.dat` | `&OK` konfirmasi `sp[141]` & simpan permanen ke `bls.dat` |
| **`TENERGY`** | Klik radio `Kind of work` reset `Sitting` -> `0`; ubah menit opsional hitung otomatis `Sitting = 1440 - sum`; gambar ulang spectrum BMI `Image1` live | Tab berurutan `Name -> GroupBox -> RadioGroup -> Result -> Optional data -> Reset/Help/Close` | `Close` menyimpan BMR/PAL/target energi ke state rencana & mode Calculated |

---

## 5.5 Validasi Kelengkapan Blueprint: ASCII Wireframe Workspace Penuh, Sub-Menu, Inline Overlay, & Modal Bersarang

### A. ASCII Wireframe 1:1 `TMAIN` Main Workspace + Panel Kanan + Inline Overlay (`1053 x 757 px`)

```text
+------------------------------------------------------------------------------------------------------+
| EBISpro für Windows / NutriSurvey for Windows                                           [_] [□] [X]  |
+------------------------------------------------------------------------------------------------------+
| &File   &Edit   &Calculations   F&ood   Ex&tras   &Help                                              |
+------------------------------------------------------------------------------------------------------+
| [New][Opn][Sav] [Cut][Cpy][Ins] [+][−][Brs] [Run][Rpt][Ch] [Bin][Pen] [Chd]        [?]               |
|  3    1    Sic   22   23   24    8  9   11    14   15  18   16   17   26  (gap31px) 19               |
|------------------------------------------------------------------------------------+-----------------|
| [Women 19-24 years        v] DGE2000  [Portion] [ 1][^v] Days                      | Display options |
| (ComboBox1: 185x24)         (Label2)  (61x25)  (Edit1+UD1+Lbl1)                    |[Pr][TA][A%]..NC |
+------------------------------------------------------------------------------------+-----------------+
|   |Food                       |Amount |energy kcal|water g|protein g|fat g|[+Col5..29]|Total analysis:  |
|---+---------------------------+-------+-----------+-------+---------+-----+-----------|energy    1257.5 |
|  1|Please enter here the part |       |           |       |         |     |         ^ |water     2200.7 |
|  2|foodname and then press Ent|       |           |       |         |     |         | |protein 66.2(22%)|
|  3|                           | +---------------------------------------------+ | |fat     38.4(27%)|
|  4|BREAKFAST                  | | OVERLAY INLINE: ListBox2 (311x289, Hidden)  | | |carboh 157.8(51%)|
|  5|Tea (beverage)             | |  Recipe: <nama resep>                       | | |diet.fib   32.3 |
|  6|Cow's milk liquid skimmed  | |   250 g  Flour                              | | |alcohol 0.0 (0%) |
|7..|                           | |                              [   BitBtn1   ]| | |PUFA..zinc (24b) |
|399|                           | +---------------------------------------------+ v |-----------------|
+-----------------------------------------------------------------------------------+-----------------+
 *(Mode NC: ListBox1 kanan disembunyikan -> StringGrid1 memanjang 100% lebar klien; 24 baris total:
  energy, water, protein, fat, carbohydr., dietary fiber, alcohol, PUFA, cholesterol, Vit. A, carotene,
  Vit. E (eq.), Vit. B1, Vit. B2, Vit. B6, tot. fol.acid, Vit. C, sodium, potassium, calcium, magnesium,
  phosphorus, iron, zinc)*
```

### B. ASCII Wireframe Sub-Menu & Context Menu Bersarang (`MainMenu1 > Food Frequency` & `PopupMenu1`)

```text
Sub-Menu: Calculations -> F&ood Frequency          Grid Right-Click Context Menu: TMain.PopupMenu1
+---------------------------------------------+    +--------------------------------------------------+
| &Energy requirement...               Ctrl+E |    | Portion sizes                                    |
| &Printout of the current food record Ctrl+P |    | Recipe composition   *(HANYA jika code '_')*     |
| Analysis of &several food records...        |    | Picture for food/recipe                          |
| Di&agram                             Ctrl+G |    | (B) Bread and rolls                              |
| Foods for &deficit supply            Ctrl+D |    | (C) Cereals, milled products                     |
| F&ood group distribution                    |    | (D) Cakes, pastries, biscuits                    |
| Sorting the food record for nutrient cont.  |    | (E) Eggs and egg products, noodles               |
| Ad&justing the energy of the current food r.|    | (F) Fruits and fruit products                    |
| Sho&pping list...                           |    | (G) Vegetables and vegetable products            |
| F&ood Frequency                          ▸  |─+  | (H) Legumes (mature), pulses, nuts, seeds        |
| Diet &history...                            | |  | (J) Vegetarian foods                             |
+---------------------------------------------+ |  | (K) Potatoes, starchy roots, mushrooms           |
                                                v  | (L) Foods for special needs                      |
                               +-----------------+ | (M) Milk, dairy products, cheese                 |
                               | &Change struct. | | (N) Non-alcoholic beverages                      |
                               | &Print          | | (P) Alcoholic beverages                          |
                               | &Enter data     | | (Q) Oils, fats, butter, lard                     |
                               +-----------------+ | (R) Spices, Food additives                       |
                                                   | (S) Sweets, candies, chocolate, icecream         |
                                                   | (T) Fish and fish products                       |
                                                   | (U) Meat                                         |
                                                   | (V) Venison, poultry, offals                     |
                                                   | (W) Sausage and other meat products              |
                                                   | (X) Dishes mainly vegetarian                     |
                                                   | (Y) Dishes mainly animal                         |
                                                   | (Z) Additional foods                             |
                                                   | (_) Recipes                                      |
                                                   +--------------------------------------------------+
```

### C. ASCII Wireframe Peta Alur Modal Bersarang (Nested Pop-Ups Multi-Level)

```text
[TMAIN Workspace]
  ├──(Enter Col 2 >1 match / PopupMenu Grup)──> [TLebensmittelwahl] ──(Picture klik)──> [TLM_bild]
  ├──(Portion btn / Enter Col 3 kosong / 'p')──> [TPortionen] ──(&Pictures btn)──────> [TPortionSize]
  ├──(Ctrl+U / toolbar Headings)───────────────> [TUberschriften] (DblClick/OK -> sisip '_')
  ├──(Ctrl+E / toolbar Runner)─────────────────> [TEnergy] ──(Weight red./gain btn)───> [TGrafikFormG]
  ├──(Ctrl+P / Report / Print Display / Deficit / FGD)──> [TMainForm] (RTF RichEdit Viewer/Editor)
  ├──(Ctrl+F / toolbar Binoculars)─────────────> [TSearch] ──(Pilih '=' / ketik grid)─> [InputBox: Amount]
  ├──(Food > Modify food database...)──────────> [TLebensmittel] ──(&Search / Picture)──> [InputBox / TLM_bild]
  ├──(Food > Include more foods...)────────────> [TFoodselform (*.fta)] ──(OK)────────> [TGesamtBls]
  ├──(Food > Change portion sizes...)──────────> [TPortionsgroessen] ──(&Insert)──────> [Overlay ListBox1 (131)]
  ├──(Calculations > Diet history...)──────────> [TInterview] ──(&Contents/&Recipe)───> [Overlay ListBox1+BitBtn2]
  │                                                          └──(&Add)───────────────> [InputBox]
  ├──(Extras > Individual anthropometric...)───> [Tanth_cf] ──(Chart single/multi)────> [TGrafikAnthro]
  ├──(Ctrl+N / Ctrl+O / Save dirty / Empty suche)──> [System MessageDlg / TOpenDialog / TSaveDialog]
  └──(Help > &Contents... F1)──────────────────> [HTML Help Viewer: help.chm (26 topik)]
```

### D. Checklist Validasi Kelengkapan Blueprint

- [x] Seluruh `44` form DFM (`TPF0`) terekstrak lengkap beserta `TabOrder`, atribut layout wadah, event direct-manipulation, serta relasi spasial Label (`Kiri`/`Atas`/`Kanan`/kuadran).
- [x] Seluruh teks menu, sub-menu, 16+ ikon toolbar, tooltip, kontrol sub-header, `.rcd` lists, dan dialog sistem/bantuan tercatat verbatim tanpa terjemahan atau elisi singkatan terbuka.
- [x] Format file biner & teks (`.epl`, `bls.dat`, `rezepte.dat`, `*.rcd`, `sprache.dat`, `winebis.ini`, `gruppen.dat`, `DECKUNG.DAT`, `Naehrstoff_Erhaltung.dat`, `foodfreq.dat`, `intervie.dat`, `zwischen.dat`, `anthro_data.dat`, `ant_new.dat`) lengkap hingga offset byte, tipe IEEE-754, sentinel, dan urutan 224 nutrien.
- [x] Presisi rumus pembulatan, konversi kJ/kcal (`4.184`), Kleiber/DGE BMR + PAL% (`120/145/165/185/220`), BMI opt age-dependent, Atwater `17/37/17/29`, `12/30/58`, `TSearch` Density `Target*100/Content`, dan `TRezepte` yield/retention diverifikasi dari instruksi mesin x86.
- [x] Interaksi mikro `TNaehrstoffwahl` (drag-drop transfer & reordering, proteksi index 0 `energy`, perilaku `MultiSelect` vs `ItemIndex` tunggal, tidak adanya panah & double-click, `&Sort`, `Reset`, live sync) dan 10 modal lain dipetakan eksplisit.
- [x] Main workspace, panel kanan, inline overlay, sub-menu, context menu, serta hierarki modal bersarang memiliki ASCII wireframe spasial lengkap.
