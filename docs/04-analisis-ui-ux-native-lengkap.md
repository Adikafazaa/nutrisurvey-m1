# Referensi Lengkap UI/UX, Posisi Kontrol, Menu Bar, Modal & Sub-Modal Dialog — Native NutriSurvey 2007 (`nutrisurvey.exe`)

Dokumen ini menjadi referensi definitif tata letak UI/UX, koordinat piksel, perilaku runtime, dan pemicu fungsi dari software **NutriSurvey 2007 Native (`D:\KULIAH-2\SAYANGG\NUTRISURVEY\nutrisurvey.exe`)** untuk digunakan sebagai acuan revisi tata letak **NutriSurvey M1** — khususnya pada setiap **modal dan sub-modal dialog**.

> **Sumber & Metode Verifikasi:** Ekstraksi biner 44 resource `TPF0` DFM dari `nutrisurvey.unpacked.exe`, pembacaan tabel string & satuan bahasa Inggris (`sprache.dat`), layout & lebar kolom di `winebis.ini`, dekompilasi Ghidra & disassembly x86 (`decompiled_core.c`), serta inspeksi GUI runtime Windows (`win32gui` child enumeration + `PrintWindow` capture).  
> **Konvensi Koordinat:** `Client (x, y, w×h)` berasal dari properti DFM (area dalam window); `Window (x, y, w×h)` merupakan posisi aktual di runtime Windows (`bsDialog` menambah offset frame `(+3, +26)` dan ukuran window `(+6, +29)`; mode `wsMaximized` menambah sekitar `(+8, +31)`).

---

## 1. Perilaku & Temuan Kritis Native (Koreksi Kesalahpahaman Umum)

Sebelum merevisi UI/modal di NutriSurvey M1, perhatikan 9 fakta runtime native berikut agar tidak salah memetakan alur fitur:

1. **`Calculations -> &Printout of the current food record (Ctrl+P)`**: Tidak membuka dialog `TAusdruck` — handler-nya (`GesamtanalyseganzClick @ 0x560140`) **langsung menghasilkan berkas RTF (`noname.rtf`)** dan memanggil MS Word / viewer RTF. (`TAusdruck` hanya dipanggil oleh `Kommentar1Click` yang disembunyikan runtime di NutriSurvey 2007).
2. **`Calculations -> Sorting the food record for nutrient content`**: Handler-nya (`SortierungnachNaehrstoff1Click @ 0x5648f4`) **membuka `TGrafikFormN`** (grafik perbandingan/urutan visual terhadap satu atau banyak file `.epl`), **bukan** `TSort_Form` (`TSort_Form` milik form tersembunyi `TAnthro_f`).
3. **`Food -> &Search foods for nutrients... (Ctrl+F)` (`TSearch`)**: Menekan `&OK` (`0x4f45ec`) **menulis hasil pencarian ke berkas RTF (`noname.rtf`)** dan membuka MS Word / RTF viewer — **bukan** membuka `TLebensmittelwahl`.
4. **Menu `Display options` (`TA`, `A%`, `FA`, `MA`, `NC`) & `Printer`**: Kelima tombol (`SpeedButton6/5/10/12/13`) memanggil `Druck1Click (0x558918)` secara **mutually exclusive** (mode `'GA'`, `'G%'`, `'EA'`, `'ZA'`, `'NA'`), sedangkan ikon Printer (`SpeedButton25`) memanggil `Drucken1Click (0x55d168)` untuk mencetak teks isi `ListBox1`. Saat **`NC`** aktif: `ListBox1` disembunyikan, `StringGrid1` melebar (`Align=alClient`), dan `FixedCols` berubah dari `1` ke **`4`** (`#`, `Code`, `Food`, `Amount`).
5. **Kolom Grid Utama `StringGrid1`**: Mempunyai **29 kolom** saat runtime (`5 + 24` nutrien) dengan 2 kolom tersembunyi default (`Code` di indeks 1 = `0px`, `Portions` di indeks 4 = `0px` atau `100px` saat `Options -> Column for portion measures` dicentang).
6. **Dropdown Grup Perbandingan `ComboBox1`**: Loop pengisian membaca **`30` slot tetap**, padahal `dge2000.rcd` / `dge.rcd` berisi `22` grup (`rda.rcd` `18`, `fao-who.rcd` `17`), sehingga `ComboBox1` memiliki `22` nama grup diikuti **`8` baris kosong**.
7. **`Food -> Change &portion sizes...` vs `TPortionen` (`Portion`)**: Tombol **`Portion`** di control bar (atau klik kanan -> `Portions` / tekan `p`) membuka **`TPortionen`** (memilih ukuran porsi untuk baris makanan aktif), sedangkan menu `Food -> Change portion sizes...` membuka **`TPortionsgroessen`** (mengedit database porsi di `bls.dat`).
8. **`Food Frequency`**: Submenu `&Enter data`, `&Change structure`, `&Print` **tidak mempunyai modal dialog khusus**; semuanya memuat `foodfreq.dat` langsung ke `StringGrid1` utama (dengan dialog pesan `TMessageForm` instruksi atau langsung cetak RTF).
9. **Aset Gambar Porsi (`TPortionSize` & `TLM_BILD`)**: Seluruh resource bitmap foto makanan telah di-*strip* dari distribusi resmi NutriSurvey 2007 (`RT_RCDATA` hanya berisi 44 DFM, `DVCLAL`, `PACKAGEINFO`), sehingga di runtime **`TPortionSize` tampil kosong abu-abu** (hanya tombol `OK` yang aktif) dan item `Bild1` pada `PopupMenu1` tersembunyi.

---

## 2. Main Window (`TMain`, `wsMaximized`)

### 2.1 Menu Bar (`MainMenu1`) & Handler Native
*(Penomoran Tag bahasa Inggris diambil dari `sprache.dat` pada blok mulai indeks `1374` dengan offset `500 + Tag`)*

- **`&File`**: `&New (Ctrl+N)`, `&Open... (Ctrl+O)`, `&Save (Ctrl+S, Tag=4)`, `S&ave as... (Tag=5)`, `-`, `&Exit (Alt+F4, Tag=7)`, `-`, slot MRU `&1..&4` (`winebis.ini`).
- **`&Edit` (`Tag=8`)**: `&Cut (Ctrl+X, Tag=9)`, `C&opy (Ctrl+C, Tag=10)`, `&Paste (Ctrl+V, Tag=11)`, `&Delete contents (Ctrl+Del, Tag=12)`, `Insert &line (Ins, Tag=13)`, `Delete &empty lines (Tag=232)`, `-`, `&Headings... (Ctrl+U, Tag=14)` -> `TUberschriften`, `I&nformation for the food record (Tag=218)` -> InputBox `'Additional information for the food record'`.
- **`&Calculations` (`Tag=15`)**:
  - `&Energy requirement... (Ctrl+E, Tag=16)` -> `TEnergy`
  - `&Printout of the current food record (Ctrl+P, Tag=17)` -> `GesamtanalyseganzClick (0x560140)` (RTF)
  - `Analysis of &several food records... (Tag=18)` -> `TManalys`
  - `Di&agram (Ctrl+G, Tag=19)` -> `TGrafikForm`
  - `Foods for &deficit supply (Ctrl+D, Tag=21)` -> `Deficitdeckung1Click (0x560458)` (`DECKUNG.DAT` -> RTF)
  - `F&ood group distribution (Tag=22)` -> `Lebensmittelgruppenverteilung1Click (0x5607b8)` (`gruppen.dat` + `rezepte.dat` -> RTF)
  - `Sorting the food record for nutrient content` -> `SortierungnachNaehrstoff1Click (0x5648f4)` -> **`TGrafikFormN`**
  - `Ad&justing the energy of the current food record (Tag=23)` -> InputBox `'Adjusting of energy'` (atau Info jika grid kosong)
  - `Sho&pping list... (Tag=24)` -> `TEinkauf`
  - `F&ood Frequency` -> `&Change structure (Tag=238)`, `&Print (Tag=239)`, `&Enter data (Tag=237)`
  - `Diet &history... (Tag=30)` -> `TInterview`
  - *Disembunyikan runtime di `TMain.FormCreate` (`decompiled_core.c#L1477-L1493`)*: `Kommentar1 (Comment Ctrl+K)`, `Ditauswahl (M1..M9 & Modifikation)`, `Diterstellungautomatisch1`, `PriceOptimization1 (Linear programming)`.
- **`F&ood` (`Tag=31`)**:
  - `&Search foods for nutrients... (Ctrl+F, Tag=32)` -> `TSearch`
  - `&Modify food database... (Tag=33)` -> `TLebensmittel`
  - `&Include more foods from other databases... (Tag=36)` -> `TFoodselform` (-> `TGesamtBls`)
  - `Change &portion sizes... (Tag=37)` -> `TPortionsgroessen`
  - `Sa&ve food record as recipe (Tag=38)` -> InputBox `'Adding a recipe'`
  - `Change a &recipe... (Tag=39)` -> `TRezepte`
  - `Save &foods in a file (Tag=41)` -> tulis `lebensmittel.txt` + Info
  - `Import foods from file (Tag=203)` -> Confirm
- **`Ex&tras` (`Tag=42`)**:
  - `&Options... (Tag=43)` -> `TOptionen`
  - `&Choose nutrients... (F3, Tag=44)` -> `TNaehrstoffwahl`
  - `&Read and change recommendations... (Tag=45)` -> `TEmpfehlungen`
  - `Modification of nutrient description, headings and groups for energy values` -> `TBeschreibungen`
  - `Import of data from a previous version of NutriSurvey` -> `TFKonvert`
  - `Individual anthropometric assessment` -> `Tanth_cf`
  - *Disembunyikan*: `PatientenKlientenverwaltung1 (F4, runtime)`, `AnthropometricSurvey1 (runtime)`, `Fragenkatolog1 (Nutrition Baseline Survey, Visible=False di DFM)`.
- **`&Help` (`Tag=51`)**: `&Contents... (F1, Tag=52)`, `&Info (Tag=55)` -> `TIntro`. *Disembunyikan runtime*: `Ernhrungshinweise1 (Tag=53)`, `InteraktionArzneimittelErnhrung1 (Tag=54)`.

### 2.2 Header `Panel1` (`0, 0, 1045×57` DFM, `Align=alTop`)

#### Baris 1 — Toolbar (`Top=2`, semua `TSpeedButton` `25×25`)
| Posisi X | Nama DFM | Fungsi | Keterangan |
|---|---|---|---|
| `5, 30, 55` | `SpeedButton3, 1, Sicherb` | New, Open, Save | Grup file |
| `86, 111, 136` | `SpeedButton22, 23, 24` | Cut, Copy, Paste | Grup clipboard (native tidak punya Undo/Redo) |
| `169, 194, 219` | `SpeedButton8, 9, 11` | Insert line, Delete contents, Headings | Grup baris grid |
| `254, 279, 304` | `SpeedButton14, 15, 18` | Energy req, Printout (RTF), Diagram | Grup kalkulasi |
| `339, 364` | `SpeedButton16, 17` | Food search (`TSearch`), Choose nutrients (`TNaehrstoffwahl`) | Grup database & kolom |
| `400` | `SpeedButton26` | Individual anthropometric assessment (`Tanth_cf`) | Ikon aktif di EN build |
| `456` | `SpeedButton19` | Help (`F1`) | Tombol paling kanan di row 1 |
| *Tersembunyi/Tertindih* | `SpeedButton2 (@425)`, `SpeedButton4 (@457)`, `SpeedButton7 (@488)` | `SpeedButton2` disembunyikan runtime (`0x5586f8`); **`SpeedButton4` (`Anthropometric Survey`) tetap `Visible=True` di DFM namun tertindih Z-order oleh `SpeedButton19 (@456)`**; `SpeedButton7` `Visible=False` di DFM. | Juga ada 3 `TSpeedButton` usang di `TMain` (`196, 222, 248`) tertutup `Panel1`. |

#### Baris 2 — Control Bar (`Top=30..34`)
- `ComboBox1` (`4, 30, 185×24`, `DropDownCount=24`): Dropdown grup target `.rcd` (`30` slot = 22 grup `dge2000.rcd` + 8 baris kosong).
- `Label2` (`194, 34`): Nama file `.rcd` aktif (mis. `DGE2000`).
- `Portion: TButton` (`286, 30, 61×25`, `Tag=57`): Membuka `TPortionen`.
- `Edit1` (`358, 30, 25×24`, `'1'`) + `UpDown1` (`383, 30, 16×24`, `Min=1, Position=1`) + `Label1` `'Days'` (`401, 34`).

#### Kanan `Panel1` — `GroupBox1 'Display options'` (`Align=alRight`, `Width=171, Height=55`, `Tag=58`)
Semua tombol berada di `Top=22, Height=25` relatif terhadap `GroupBox1`:
1. `SpeedButton25` (`6, 22, 26×25`): Printer (`Drucken1Click @ 0x55d168`, cetak isi `ListBox1` kanan)
2. `SpeedButton6` (`36, 22, 26×25`, `Tag=219`): **`TA`** (`Total analysis:`)
3. `SpeedButton5` (`62, 22, 26×25`, `Tag=220`): **`A%`** (`% of recommendation:`)
4. `SpeedButton10` (`88, 22, 26×25`, `Tag=221`): **`FA`** (`Food analysis (per 100g):`)
5. `SpeedButton12` (`114, 22, 25×25`, `Tag=222`): **`MA`** (`Meal analysis:`)
6. `SpeedButton13` (`140, 22, 26×25`, `Tag=223`): **`NC`** (Full-width spreadsheet, sembunyikan `ListBox1`, `FixedCols := 4`)

### 2.3 Workspace Utama (`StringGrid1`, `ListBox1`, `ListBox2`, `PopupMenu1`)
- **`StringGrid1` (`Align=alLeft` saat TA/A%/FA/MA; `alClient` saat NC)**:
  - `RowCount=400`, `ColCount=29` runtime (`5 + 24` nutrien): Col 0 `# (30px)`, Col 1 `Code (0px hidden)`, Col 2 `Food (250px)`, Col 3 `Amount (64px)`, Col 4 `Portions (0px hidden default; 100px jika Options -> Column for portion measures aktif)`, Col 5..28 nutrien (`64px` default, `172px` untuk `carbohydr.`).
  - Baris 1 & 2 kosong menampilkan teks petunjuk: `"Please enter here the part of a"` / `"foodname and then press Enter"`.
- **`ListBox1` (`Align=alRight, Width=200`)**: Daftar hasil monospaced sesuai mode aktif (`TA/A%/FA/MA`).
- **`ListBox2` + `BitBtn1` Overlay (`Recipe composition`)**: Saat `Visible=True` oleh `Rezeptzusammensetzung1Click (0x563370)` untuk item awalan `_`/`X`/`Y`, tampil di `(116, 112, 311×289)` client / `(124, 163, 311×289)` window dengan `BitBtn1 'OK'` `(342, 368, 75×25)` client / `(350, 419)` window.
- **`PopupMenu1` (`27` item DFM, `24` item runtime)**: `Portions (Tag=177)`, `Recipe composition (Tag=178)`, *[`Bild1` hidden bila metadata foto=0]*, 20 grup `(&B)..(&W)`, *[`PX` & `PY` hidden bila BLS kosong X/Y]*, `(&Z) Additional food`, `(&_) Recipes`.

---

## 3. Spesifikasi Tata Letak Detail Seluruh 25 Modal & Sub-Modal Aktif (+ Dialog Sistem)

### 3.0 Dialog Sistem Standar (`InputBox` & `TMessageForm`)
- **`InputBox` (`276×131` window)**: Digunakan oleh `Information for the food record`, `Adjusting energy`, `Save food record as recipe`, `TLebensmittel -> &Search`, dan `TPortionsgroessen -> &Search`. Layout relatif window: `TEdit (15, 57, 246×21)`, `OK (60, 93, 75×23)`, `Cancel (141, 93, 75×23)`.
- **`TMessageForm` (`Information` / `Confirm`)**: Mis. `TEnergy -> Info` (`321×194` window, tombol `OK`), FFQ popup, `Save foods in a file` notif, dsb.

### 3.1 `TIntro` (`Help -> &Info`, Client `497×338` / Window `503×367`, `bsDialog`)
- Judul (`Label1 4,12,493×37`), subjudul SEAMEO-TROPMED (`Label11 4,55,493×24`), Copyright 2007 (`Label2 4,81,493×24`), baris kontak `y=119`: `'E-Mail:' (22,119,53×15)`, `'mail@nutrisurvey.de' (77,119,175×22)`, `'Internet:' (268,119,53×15)`, `'www.nutrisurvey.de' (325,119,101×19)`, `Bevel1 (4,154,493×7)`, informasi lisensi & resolusi (`y=162..272`), tombol **`BitBtn3 'OK' (207,301,85×25 client / 210,327 win)`**.

### 3.2 `TUberschriften` (`Edit -> &Headings... Ctrl+U`, Client `321×169` / Window `327×198`, `bsDialog`)
- `Uberschr: TListBox` (`16,8,193×113 client / 19,34 win`) berisi 6 heading (`BREAKFAST`, `1. BREAK`, `LUNCH`, `2. BREAK`, `DINNER`, `BETWEEN`), `OKBtn (226,10,80×25 client / 229,36 win)`, `CancelBtn (226,43,80×25 client / 229,69 win)`. Tidak terdapat `TEdit` custom.

### 3.3 `TLebensmittelwahl` (`Food selection`, Client `745×520` / Window `751×549`, `bsDialog`)
- Toolbar atas (`y=2`): `Button2 '&Fix' (5,2,85×25, Tag=130)`, `Button1 '&Sort' (95,2,85×25)`, *[`BitBtn1 'Bild' (185,2,85×25, Visible=False)`]*.
- `LM_Wahl: TStringGrid` (`0,40,745×480`, `Align=alBottom`, `ColCount=28, FixedCols=2, RowCount=3000`): `BLS | No. | Food | Synonyms | energy | water | protein...`. Tidak memiliki tombol `OK/Cancel`; pemilihan dengan *double-click* atau `Enter`.

### 3.4 `TPortionen` (`Selection of portions`, Client `401×350` / Window `407×379`) & Sub-Modal `TPortionSize`
- **`StringGrid2`** (`0,0,401×350`, `Align=alClient`, `ColCount=2, RowCount=13`, `ColWidths=[200, 50]`): daftar ukuran & gramasi porsi.
- **`Panel1`** (`272,10,113×167 client / 275,36 win`):
  - **Mode Default (`TMain` / `TRezepte`)**: 3 radio `daily (10,5,63×17)`, `weekly (10,21,87×17)`, `monthly (10,37,79×17)`, dan **`GroupBox1 'Factor'` (`10,62,97×97`)** berisi grid `3×3` `TSpeedButton` `25×25` (`&1..&9` pada `x=9, 33, 57` dan `y=17, 41, 65`).
  - **Mode `TInterview` (`0x5004e9..0x500525`)**: Radio `daily/weekly/monthly` **disembunyikan (`Visible=False`)** dan `GroupBox1 'Factor'` bergeser ke **`Top=30` dalam `Panel1`** (`285,66` win).
- **Sisi kanan bawah** (`x=287` client): `Button1 '&other amount' (287,181,85×25)`, `Edit1 (282,211,99×21)`, `Button2 '&Pictures' (287,240,85×25)`, `BitBtn2 'Cancel' (287,272,85×25)`, `BitBtn1 '&OK' (287,302,85×25)`.
- **Sub-Modal `TPortionSize` (`Portionsbilder`, Client `617×403` / Window `623×432`, `bsDialog`)**:
  - 6 `TImage` `160×160` (`Image4..9`: baris 1 `y=11`, baris 2 `y=211`; kolom `x=3, 169, 335`) + `Label1..6 (y=179, 379)` + `Shape1..6`.
  - Panel kanan: 5 pasang thumbnail `49×49` (`x=504, 560`; `y=16, 72, 128, 184, 240`) + `Shape7..11`, dan `BitBtn1 'OK' (518,345,80×25 client / 521,371 win)`. Seluruh slot foto tampil kosong abu-abu di build 2007 karena ketiadaan gambar.

### 3.5 `TEnergy` (`Energy requirement... Ctrl+E`, Client `706×397` / Window `712×426`) & Sub-Modals
- **`Grundumsatz 'Personal data'` (`0,0,345×193`)**:
  - `Name: TEdit (9,36,193×21)`, `Edit1` Age (`9,78,33×21` + `UpDown1 42,78,16×21`), `Edit2` Height (`9,114`), `Edit3` Weight (`9,150`), radio `weiblich '&female' (137,78)`, `maennlich '&male' (137,104)`.
  - *[`Button5 'Daten aus Plan importieren' (181,168,180×25)`: `Visible=False` di DFM]*.
  - `RadioGroup1 'Kind of work' (220,14,113×168)` dengan 5 radio di `x=238, y=37,58,79,100,121` (`very light`..`very heavy`) + tombol **`Info (239,151,63×20)`** -> membuka `TMessageForm 'Information' (321×194)`.
- **`GroupBox3 'Result'` (`0,216,345×173`)**:
  - Nilai hasil (`GU_Label 8,40`, `LU_Label 96,40`, `Summe_Label 208,40`, `Label52 BMI 96,78`, `Empfehlung 208,99`), indikator `Image1 (8,101,160×20)`, dan 2 tombol sub-modal grafik:
    - **`Button1 'W&eight reduction diagram' (8,138,145×25)`** -> `TGrafikFormG` mode reduction (`1000, 1500, 60`).
    - **`Button9 'Weight gain diagram' (165,138,145×25)`** -> `TGrafikFormG` mode gain (`2500, 3000, 75`).
- **`GroupBox2 'Optional data'` (`356,0,350×361`)**:
  - 9 baris di `y=45, 75, 105, 135, 165, 195, 225, 255, 285`: masing-masing `TEdit (12,y,45×21)` + `TUpDown (57,y,16×21)`, 2 `TLabel` tetap (`98,49` Sleeping & `98,79` Sitting), 7 `TComboBox (98,y,164×21)` (daftar 150 aktivitas), dan 9 `TPanel (287,y,45×21)` output `kcal/day`.
  - *Disembunyikan runtime*: `Edit4/5/6` (`Fat%`, `Waist cm`, `Hip cm` beserta `UpDown13..15` dan labelnya di `y=324..329`).
- **Footer (`y=368`)**: `Button3 'Reset' (356,368,80×25)`, *[`Button2` `446,368` hidden runtime]*, `BitBtn2 '&Help' (536,368,80×25)`, `BitBtn1 'Close' (626,368,80×25)`.
- **Sub-Modal `TGrafikFormG` (`Diagram`, Client `686×473` / Window `692×502`, `bsDialog`)**:
  - `ScrollBox1 (0,0,686×373)` (`Image 36,0,613×369`).
  - Input bawah kiri: `diaet1 (16,405,40×21)` + `UpDown1 (56,405,16×21)`, `diaet2 (120,405,40×21)` + `UpDown2 (160,405,16×21)`, `wunschgew (120,438,40×21)` + `UpDown3 (160,438,16×21)`.
  - `GroupBox1 'Kind of work' (208,384,369×81)`: 5 radio (`sehrleicht 10,16`, `leicht 10,36`, `mittel 10,56`, `schwer 104,16`, `sehrschwer 104,36`), `ComboBox1 (192,29,164×21)`, `min (295,55,45×21)` + `UpDown4 (340,55,15×21)`.
  - Kanan (`x=600, 80×25`): `Button1 '&Clipboard' (380)`, `Print '&Print' (409)`, `BitBtn1 '&Close' (439)`.

### 3.6 `TManalys` (`Analysis of several food records...`, Client `693×436` / Window `699×465`, `bsDialog`)
- Atas: `Label1 (8,12,681×16)`.
- Kiri: `FileListBox1 (8,42,332×383)` (multi-select `.epl`).
- Tengah-Atas: `DriveComboBox1 (360,42,212×19)`, `DirectoryListBox1 (360,72,212×97)`.
- Kanan-Atas vertikal (`80×25`): `OKBtn (603,44)`, `CancelBtn (603,82)`, `BitBtn1 '&Help' (603,120)`.
- Panel Opsi Output Kanan (susunan vertikal):
  1. `Excel '&Excel' (360,180,49×17, Checked=True)` + `GroupBox1 (379,192,305×65)` berisi `AusgabeLM_Excel 'Food records' (5,16,172×17)`, `Aufloesung_Rez 'With breakdown of recipes' (5,40,164×17)`, dan `RadioGroup1 (177,9,120×50)` (`detailed` / `compiled`).
  2. `Mahlzeitenanalyse 'Meal evaluation' (384,265,237×17)`.
  3. `Nicht_Berechenbar '% of Foods which couldn''t be calculated' (384,292,284×17)`.
  4. `Textausgabe '&Text' (360,316,57×17)` + `AusgabeLM 'Food records' (384,337,186×17)` + *[`Kommentar1 'Comment' (384,364)` hidden di runtime]*.
  5. `Grafikausgabe '&Only diagram' (360,396,85×17)`.

### 3.7 `TGrafikForm` (`Calculations -> Diagram Ctrl+G`, Client `627×416` / Window `633×445`, `bsDialog`)
- `ScrollBox1 (0,0,627×373)` (`Image 0,0,613×369`), dan 4 tombol footer (`y=378, 80×25`): `BitBtn2 '&Help' (262)`, `Button1 '&Clipboard' (352)`, `Print '&Print' (442)`, `BitBtn1 '&Close' (532)`.

### 3.8 `TGrafikFormN` (`Calculations -> Sorting the food record...`, Client `625×501` / Window `631×530`, `bsDialog`)
- `ScrollBox1 (0,0,625×373)` (`ImageN 0,0,613×369`).
- Kiri bawah: `ComboBox1 (8,386,185×21)` pilih nutrien, `GroupBox1 'Calculated for' (8,416,145×57)` dengan `RadioButton1 'Foods' (8,16, Checked=True)` & `RadioButton2 'Food groups' (8,35)`.
- Tengah bawah: `Label1 (224,379,300×13)`, `DriveComboBox1 (224,400,145×19)`, `DirectoryListBox1 (224,424,145×65)`, `FileListBox1 (376,400,145×89)`.
- Kanan bawah (`x=537, 80×25`): `Button1 '&Clipboard' (400)`, `Print '&Print' (432)`, `BitBtn1 '&Close' (464)`.

### 3.9 `TEinkauf` (`Calculations -> Shopping list...`, Client `442×343` / Window `448×372`, `bsDialog`)
- `Label1 (24,10,401×16)`, `FileListBox1 (20,40,189×241)`, `DriveComboBox1 (238,40,189×19)`, `DirectoryListBox1 (238,68,189×213)`.
- Kiri bawah: `CheckBox1 'Excel' (68,287,65×17)`, `Edit1 (40,312,41×24)` + `Label2 'Factor' (87,316,30×13)`.
- Kanan bawah (`y=300, 80×25`): `BitBtn3 '&Help' (168)`, `BitBtn2 'Cancel' (258)`, `BitBtn1 'OK' (348)`.

### 3.10 `TInterview` (`Calculations -> Diet history...`, DFM `838×583`, Runtime `wsMaximized`)
- `Outline1` kiri (`4,2,337×377` DFM -> `3,26,1790×1057` win): tree 4 level dari `intervie.dat`.
- `Panel1` kanan (`633,-2,130×545` DFM -> `1793,26,130×1057` win): `Label1 'Frequency'`, `Label2 'per week'`, keypad `3×3` (`27×25` pada `x=24, 52, 80`; `y=40, 65, 90`: `'0', '0.25' / 'v¼', '1'..'7'`), dan 9 tombol vertikal (`x=26, 80×25` di `y=126, 158, 192, 226, 260, 296, 334, 370, 404` relatif panel): `&Add`, `&Replace`, `&Contents`, `R&ecipe`, `&Open`, `&Save`, `&Transfer`, `&Help`, `Cancel`.
- **Overlay Sub-Kontrol (`&Contents` `0x5164b8` & `R&ecipe` `0x516ad0`)**: Menampilkan `ListBox1 (172,24,295×357 client / 175,50 win)` + `BitBtn2 'OK' (378,350,75×25 client / 381,376 win)` di atas `Outline1` (`R&ecipe` hanya untuk kode `_`/`X`/`Y`); tombol `1..7`/`&Add`/`&Replace` memanggil `TPortionen` mode tanpa radio frekuensi. `PopupMenu1` berisi 16 item cerminan keypad & tombol aksi.

### 3.11 `TSearch` (`Food -> Search foods for nutrients... Ctrl+F`, Client `634×496` / Window `640×525`, `bsDialog`)
- Atas: `Label1 (4,6,625×16)` (`"...in the column Crit. ..."`), `Label7 (151,30,187×16)`, `TrackBar1 (337,30,129×19)`, *[`Gauge1 (28,27, Visible=False)`]*.
- Kiri: `Label2 'Food groups' (8,63,137×16)`, `ListBox1 (8,89,201×336)` (24 grup `(B)..(_)`), `CheckBox1 (8,448,193×17)`, `CheckBox2 (8,472,241×17)`.
- Kanan: `StringGrid1 (228,65,397×384, FixedCols=3, RowCount=250)` header `Nutrient | max | Ø | Cond. | Amount` (`ColWidths[0,3,4] = 130, 40, 70`), `ComboBox1 (392,160,65×21)` in-cell berisi `'>'`, `'<'`, `'='`, `'Density'`.
- Footer (`y=461, 80×25`): `Button1 'Reset' (272)`, `BitBtn3 '&Help' (372)`, `BitBtn2 'Cancel' (460)`, `BitBtn1 '&OK' (546)` -> menulis `noname.rtf` & membuka viewer Word/RTF.

### 3.12 `TLebensmittel` (`Food -> Modify food database...`, `wsMaximized`)
- Kiri atas: `Label1 (8,0)` + `Memo1 'Additional Information' (4,15,421×82 DFM / 12,46 win)`.
- Grid tombol kanan-atas (`80×25` di `x=442, 532, 622, 712` dan `y=12, 42, 72` DFM / `+8,+31` win):
  - Baris 1: `Change view (442,12)`, `Add food (532,12)`, `Delete food (622,12)`, `&Help (712,12)`
  - Baris 2: `&Search (442,42)`, `C&opy (532,42)`, `&Paste (622,42)`, `Cancel (712,42)`
  - Baris 3: **`&Repeat search (442,72)`** *(awal `Visible=False`, tampil setelah `&Search`)*, *[`BitBtn4 'Picture' (532,72)` hidden runtime]*, `Fix column (622,72)`, `OK (712,72)`.
- **`StringGrid1`**: `4,105` DFM (melebar fullscreen saat runtime), `ColCount=250, FixedRows=2, FixedCols=0` (`ColWidths[0..2] = 60, 200, 200`).
- **`StringGrid2` (`Change view`)**: `4,105,601×345` DFM / `12,136,601×915` win, `ColCount=3, FixedCols=2`, menyembunyikan tombol CRUD kecuali `Change view`, `&Help`, `Cancel`, `OK`.

### 3.13 `TFoodselform` (Client `373×228` / Window `379×257`) & `TGesamtBls` (`wsMaximized`)
- **`TFoodselform`**: `Label2 (80,16)`, `Label1 (40,40)`, `FileListBox1 (32,80,241×137, *.fta)`, `BitBtn1 'OK' (288,192,80×25)`.
- **`TGesamtBls`** *(hanya terbuka jika file `.fta` dipilih di `TFoodselform`)*: tombol atas di `y=8, Height=25`: `&Search (10,80)`, `&Mark (101,80)`, `&All (190,80)`, `BitBtn2 (280,80)`, `BitBtn1 (370,80)`, `Close (460,153)`; di bawahnya `StringGrid1 (4,40,694×393)` & `StringGrid2 (4,40,529×393 Visible=False)`.

### 3.14 `TPortionsgroessen` (`Food -> Change portion sizes...`, Client `503×380` / Window `509×409`)
- Kiri: `StringGrid1 (0,0,409×380, Align=alLeft, ColCount=3, FixedCols=0; ColWidths=[192, 150, 40])`.
- Kanan (`x=418, 80×25`): `OK (12)`, `Cancel (48)`, `&Help (84)`, `&Search (120)`, `&Insert (156)`, `&Delete (192)`.
- Mengklik `&Insert` menampilkan overlay **`ListBox1 (126,12,179×275 client / 129,38 win)`** berisi `131` satuan porsi dari `sprache.dat`.

### 3.15 `TRezepte` (`Food -> Change a recipe...`, Client `771×542` / Window `777×571`, `bsDialog`)
- **Kiri**: `ListBox1 (2,27,281×254)` (`161` resep `_`), `Memo1 (2,307,279×125)`, `GroupBox1 'Recipe' (2,442,281×89)` (`&Search 18,20,80×25`, `Recalculate 124,20,140×25`, `Print preview 18,52,80×25`, `Copy to main spreadsheet 124,52,140×25`).
- **Tengah-Atas**: **`rz: TStringGrid` (`294,27,333×222, ColCount=6`)**, lebar kolom (`0x50ac13`): `# (20)`, `Code (0 hidden)`, `Food (190)`, `Amount (50)`, `Portions (0 hidden / 50 bila aktif)`, `kcal/kJ (50)`.
- **Kanan-Atas**: `GroupBox2 'Food' (659,27,89×121)` (`&Add 11,22`, `Delete 11,54`, `Portion 11,86`; `70×25`), `&Help (662,156,85×25)`, `Cancel (662,188,85×25)`, `&Save (662,220,85×25)`.
- **Bawah-Tengah**: `Edit1 'Yield' (402,285,44×21)`, `Ausbeute (294,312,155×225, ColCount=2, RowCount=250)`.
- **Bawah-Kanan**: `GroupBox3 'Retention-schemes' (456,288,313×249)` dengan `GroupBox4 (8,22,300×70)` (`NE01..NE06`, tombol `85×20` di `x=8,108,208`, `y=19,43`), `GroupBox5 (8,98,300×70)` (`NE07..NE11`), `GroupBox6 (8,171,300×45)` (`NE12..NE14`), dan `NE15 (16,222,85×20)`.

### 3.16 `TOptionen` (`Extras -> Options...`, Client `510×384` / Window `516×413`)
- *Disembunyikan runtime di `TOptionen.FormCreate (0x518a2c)`*: `GroupBox5` (Open Office) & `CheckBox6` (`Print with diagram`).
- `GroupBox1 'Printout' (10,4,495×189)` -> `GroupBox4 (8,16,481×121)`: `RadioButton3 '&Word processing' (8,18)`, `Edit1 (160,16,313×21)`, `FileListBox1 (8,62,133×43)`, `Edit2 (160,62,313×21)`.
- `GroupBox6 'Nutrients in printout' (10,200,303×89)`: `ComboBox1 (6,25,123×21, 225 item)`, `Button5 'no' (8,61,75×19)`, `Button3 '>' (134,25,17×21)`, `Edit3 (160,25,137×21)`, `Button4 '>' (134,57,17×21)`, `Edit4 (160,57,137×21)`.
- `CheckBox5 'Column for portion measures' (10,299,303×17)` (menulis `0x64` = `100` / `0` ke `winebis.ini+0xed8`).
- `GroupBox3 'Comparing macro nutrients' (326,200,179×81)`: `RadioButton4 'Fi&x values' (12,24)`, `RadioButton5 'C&alculated' (12,52)`.
- `GroupBox2 'Unit of energy' (326,288,179×44)`: `kcal (8,18)`, `kJ (78,18)`.
- Footer (`y=350`): `Button1 'Reset' (10,75×25)`, `BitBtn3 '&Help' (172,80×25)`, `BitBtn2 'Cancel' (262,80×25)`, `BitBtn1 'Save and Close' (352,153×25)`.

### 3.17 `TNaehrstoffwahl` (`Extras -> Choose nutrients... F3`, Client `505×497` / Window `511×526`)
- `Label1 (2,0)`, `VerfugbNst (0,40,177×457)` (`200` item = `145` nutrien bernama + **`55` baris kosong** dari total `224` slot dikurangi `24` terseleksi), `AngezNst (197,40,177×450)` (`24` item terseleksi).
- Sisi kanan (`x=380` & `400`): 7 preset `RadioButton (380, y)` + `TEdit (400, y-2, 105×21)` pada `y=56, 82, 108, 134, 160, 186, 212` (`Standard, Main nutrients, Fats, Amino acids, Vitamins, Minerals, All`), `Button2 '&Sort' (414,246,80×25)`, `Button1 'Reset' (414,280,80×25)`, `BitBtn1 'OK' (414,393,80×25)`, `BitBtn2 'Cancel' (414,429,80×25)`, `BitBtn3 '&Help' (414,465,80×25)`.

### 3.18 `TEmpfehlungen` (`Extras -> Read and change recommendations...`, `wsMaximized`)
- Baris atas DFM: `FileListBox1 *.rcd (4,4,89×49)`, `Label1 (104,13)`, `GroupBox1 'Line' (256,4,267×49)` berisi `Cutrow '&Cut' (8,16,80×25)`, `Copyrow 'C&opy' (93,16,80×25)`, `Insertrow (181,16,80×25)` *(Caption DFM `'&Insert'`, diterjemahkan runtime via `Tag=11` menjadi **`'&Paste'`**)*.
- Tombol kanan atas (`80×25`): `BitBtn2 '&Help' (538,4)`, `Button1 '&Fix' (538,34,80×24)`, `BitBtn1 'Cancel' (624,4)`, `Button2 'Reset' (624,34)`, `BitBtn3 'OK' (710,4)`.
- `StringGrid1 (4,64,789×383 DFM / fullscreen)`: `ColCount=250, RowCount=32, FixedRows=2, FixedCols=0`, energi **selalu dalam `kJ`**.

### 3.19 `TBeschreibungen` (`Extras -> Modification of nutrient description...`, Client `673×481` / Window `679×510`)
- **`PageControl1 (8,8,657×433)` — 4 tab aktif** (`TabSheet4 'Text for comments'` disembunyikan runtime `TabVisible=False` di `0x52190d`):
  1. `TabSheet1 'Nutrients'`: `StringGrid1 (8,8,625×385, ColCount=6)`, `ColWidths=[50, 200, 200, 50, 0 (Group hidden), 100]`.
  2. `TabSheet2 'Headings'`: `StringGrid2 (8,8,270×393, ColCount=1, FixedCols=0, RowCount=31, FixedRows=0)`.
  3. `TabSheet3 'Activities for energy expenditure'`: `StringGrid3 (8,8,625×393, ColCount=4, FixedCols=0, RowCount=100)`.
  4. `TabSheet5 'Foods for deficit supply'`: `ComboBox3 (8,49,145×21, 230 item)`, `dsg (168,41,361×344, RowCount=13)`, `GroupBox2 'Food' (544,36,89×94)` (`Button5 '&Add' 11,22,70×25`, `Button6 'Delete' 11,54,70×25`).
- Footer (`y=449`): `Button1 'Reset' (14,75×25)`, `BitBtn2 '&Help' (410,80×25)`, `CancelBtn (500,80×25)`, `BitBtn1 'OK' (590,75×25)`.

### 3.20 `TFKonvert` (`Extras -> Import of data from a previous version...`, Client `551×263` / Window `557×292`)
- `Label3 (8,10)`, `Label1 (7,32)`, `DriveComboBox3 (14,68,185×19)`, `DirectoryListBox3 (14,96,185×153)`.
- 6 `TCheckBox` di `x=224, 305×17` (`y=67, 91, 115, 139, 163, 187`, di mana checkbox 2 & 3 kosong teks dan `Enabled=False`).
- Footer (`y=228, 80×25`): `BitBtn9 '&Help' (290)`, `BitBtn8 'Cancel' (378)`, `BitBtn7 'OK' (466)`.

### 3.21 `Tanth_cf` (`Individual anthropometric assessment`, Client `756×514` / Window `762×543`) & Sub-Modal `TGrafikanthro`
- Toolbar atas (`y=2, 25×25`): 6 `TSpeedButton` di `x=5, 30, 55, 80, 105, 130` (`New subject`, `Save subject`, `Insert row`, `Delete row`, `Delete subject`, `Print`).
- Kiri: `birthdate: TDateTimePicker (8,56,100×21)`, radio `girl (127,40)` & `boy (127,63)`, `PG: TProfGrid (8,93,256×412, ColCount=8, FixedCols=0, RowCount=100, FixedRows=1)`.
- Kanan atas: `familyname (282,62,130×21)`, `firstname (426,62,130×21)`, `Memo1 (282,111,274×72)`, `ListBox1 (570,62,175×122)`.
- Hasil tengah: 3 bar kuning `Image1/2/9 (380, 246/270/294, 150×17)` + persentil / `% of median` / Z-score / `Months`, tombol `Chart_single (282,353,217×25)` & `Chart_multi (529,353,217×25)`.
- Footer (`y=482, 75×25`): `BitBtn2 '&Help' (584)`, `BitBtn1 '&Close' (670)`. *(`examdate, SpinEdit1/2, ListBox2, StringGrid2`: `Visible=False`)*.
- **Sub-Modal `TGrafikanthro` (Client `685×437` / Window `691×466`, `bsDialog`)**:
  - `ScrollBox1 (0,0,685×385)` (`Image 34,0,613×369`), `GroupBox1 (8,392,393×41)` (`Weight/Age 8,16`, `Height/Age 132,16`, `Weight/Height 268,16`), `Button1 '&Clipboard' (408,401,80×25)`, `Print '&Print' (504,401,80×25)`, `BitBtn1 '&Close' (592,401,80×25)`.

---

## 4. Klasifikasi Lengkap Seluruh 44 Resource DFM (`TPF0`)

Total **44 resource DFM** di dalam `nutrisurvey.exe`:
- **1 Main Window**: `TMAIN`
- **25 Modal & Sub-Modal Terjangkau (Active / Reachable)**:
  `TINTRO`, `TUBERSCHRIFTEN`, `TLEBENSMITTELWAHL`, `TPORTIONEN`, `TPORTIONSIZE`, `TENERGY`, `TGRAFIKFORMG`, `TMANALYS`, `TGRAFIKFORM`, `TGRAFIKFORMN`, `TEINKAUF`, `TINTERVIEW`, `TSEARCH`, `TLEBENSMITTEL`, `TFOODSELFORM`, `TGESAMTBLS`, `TPORTIONSGROESSEN`, `TREZEPTE`, `TOPTIONEN`, `TNAEHRSTOFFWAHL`, `TEMPFEHLUNGEN`, `TBESCHREIBUNGEN`, `TFKONVERT`, `TANTH_CF`, `TGRAFIKANTHRO`
- **18 Form Tidak Terjangkau (Peninggalan EBISpro / ENA-for-SMART / Hidden)**:
  1. `TAUSDRUCK` (`572×385`, dipanggil hanya oleh `Kommentar1Click` tersembunyi)
  2. `TSORT_FORM` (`508×200`, milik `TAnthro_f`)
  3. `TANTHRO_F` (`856×623`, `Anthropometric Survey` ENA tersembunyi)
  4. `TCLIENTFORM` (`967×620`, `Client database F4` tersembunyi)
  5. `TDIETAUSWAHL` (`494×344`, tersembunyi)
  6. `TDIETAUTOMATISCH` (`411×332`, tersembunyi)
  7. `TDIE_ZUORDNUNG` (`740×544`, tersembunyi)
  8. `TDOUBLEF` (`588×380`, ENA double-entry check)
  9. `TEPIF` (`439×461`, ENA EPI Info import)
  10. `TEPLAENE_FORM` (`504×259`, pemilih plan EBISpro)
  11. `TFILTER_FORM` (`636×224`, filter ENA)
  12. `TGRAFIK_DBFORM` (`606×366`, grafik klien)
  13. `TLM_BILD` (`589×406`, penampil foto makanan eksternal — aset foto tidak tersedia)
  14. `TLP_FORM` (`710×510`, `Linear Programming` tersembunyi)
  15. `TMAINFORM` (`625×407`, RTF editor internal)
  16. `TMERGE_FORM` (`420×394`, ENA merge surveys)
  17. `TSB_FORM` (`507×255`, EBISpro mail merge)
  18. `TSERIENBRIEF` (`442×320`, EBISpro form letter template)

---

## 5. Implikasi Langsung untuk Revisi Tata Letak Modal di NutriSurvey M1

1. **`TPortionen` & `TNaehrstoffwahl`**: Di `TPortionen`, tambahkan toggle mode frekuensi `daily / weekly / monthly` + `3×3` keypad `Factor 1..9` + `other amount` di panel kanan (dan siapkan kondisi hidden untuk mode tanpa frekuensi); di `TNaehrstoffwahl`, tata posisi listbox `Available` (kiri), `Selected` (tengah), dan kolom kanan berisi `7` radio + label preset + `Sort / Reset / OK / Cancel / Help`.
2. **`TEnergy`**: Pindahkan kontrol ke tata letak 2-kolom native (`Personal data` + `Kind of work` di kiri atas, `Result` + tombol `Weight reduction / gain diagram` di kiri bawah, `Optional data` 9 aktivitas di kanan) dan sembunyikan kolom input `Fat%/Waist/Hip` sesuai runtime native.
3. **`TSearch` vs `TLebensmittelwahl`**: Pisahkan jelas peran kedua modal sesuai perilaku native — `TLebensmittelwahl` memiliki grid `28` kolom dengan `&Fix` (freeze kolom nama) dan `&Sort` tanpa `OK/Cancel`; sedangkan `TSearch` memakai panel grup kiri (`ListBox1` 24 grup), grid kriteria kanan (`Cond.: >, <, =, Density`), trackbar, 2 checkbox bawah, dan footer `Reset / Help / Cancel / OK`.
4. **`TOptionen`**: Tata 4 groupbox (`Printout`, `Nutrients in printout`, `Comparing macro nutrients`, `Unit of energy`), checkbox `Column for portion measures`, serta sembunyikan opsi OpenOffice / `Print with diagram` jika ingin identik runtime 2007.
5. **Keterbatasan Referensi Lanjutan**: Perilaku interaktif `TGesamtBls` belum teruji karena tidak adanya file `.fta` eksternal di instalasi standar, dan struktur detail tabel RTF keluaran selain `TSearch` (`Deficit supply`, `Food group distribution`, `Printout`, `TManalys`) masih bersifat garis besar.
