My Question : 

coba berikan 1 contoh fitur dan penjelasan tata letak, mekanisme, dan flow nya. 1 saja bebas, jika sudah dipilih -&gt; tolong buat studi kasus penjelasan contoh nya, semisal :

  

  **Contoh 1** : jika worksheet nya belum ada value / data yang diubah, kemudian tombol new nya di pencet -&gt; maka seluruh data di worksheet akan hilang dan bersih 

**Contoh 2** : jika worksheet nya sudah ada value / data yang diubah(dalam keadaan belum di save), kemudian tombol new nya di pencet -&gt; maka akan menampilkan tampilan popup. Kemudian jika user memencet tombol no : yang terjadi adalah worksheet akan hilang, dan semisal user memencet tombol yes : yang terjadi adalah worksheet akan melakukan saving terlebih dahulu (dengan mekanisme save as (bukan save biasa)) barulah kemudian seluruh data di worksheet akan hilang dan bersih.



&nbsp;

Agent Answer : 

# Contoh Spesifikasi Fitur Native: `Selection of portions` (`TPortionen`)

**Sumber Ground Truth:**

- `D:\KULIAH-2\SAYANGG\NUTRISURVEY-RE\notes\decompiled_app_all.c` (`TPortionen__FormActivate`, `TPortionen__StringGrid2DblClick`, `TPortionen__StringGrid2KeyPress`, `TPortionen__BitBtn2Click`, `TPortionen__Faktor`, `TMain__PortionClick`, `TMain__FormActivate`)
- `D:\KULIAH-2\SAYANGG\nutrisurvey-m1\docs\NUTRISURVEY_1TO1_RECREATION_SPEC.md` (`Modal B4: TPORTIONEN` & `Modal B5: TPORTIONSIZE`)

---

## 1. Nama Fitur & Pemicu (`Triggers`)

- **Nama Fitur / Dialog:** `Selection of portions` (`TPortionen`)
- **Cara Memicu:**
  1. Klik tombol `Portion` pada sub-header bar.
  2. Double-click pada sel kolom `Amount` (`Col 3`).
  3. Tekan tombol `p` **/** `P`, atau tekan `Enter` saat sel `Amount` masih kosong.
  4. Klik kanan pada baris grid -&gt; `Portion sizes`.

---

## 2. Tata Letak (`Layout`)

Properti jendela: `ClientWidth = 401 px`, `ClientHeight = 350 px`, `BorderStyle = bsDialog`, `BorderIcons = [biSystemMenu]`, `Position = poScreenCenter`.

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

- **Sisi Kiri (**`StringGrid2` **— 2 kolom,** `Align = alClient`**):**
  - Header `Col 0` (`200 px`): `Portion size`
  - Header `Col 1` (`50 px`):   `g`
  - Baris `1`: `Standard portion:` + berat gram standar makanan tersebut.
  - Baris `2..k`: daftar ukuran porsi spesifik makanan + berat gramnya.
  - Baris terakhir: `Kitchen waste` + nilainya.
- **Sisi Kanan Atas (**`Panel1`**):**
  - 3 radio periode: `&daily`, `&weekly`, `&monthly` *(disembunyikan* `Visible = False` *pada mode food record biasa; hanya tampil pada mode Food Frequency* `'w'` *untuk membagi hasil* `/7` *atau* `/30`*)*.
  - `GroupBox1` (`Factor`): keypad 3×3 tombol `&1` **s.d.** `&9`.
- **Sisi Kanan Bawah:**
  - Tombol `&other amount` + kotak input `Edit1` di bawahnya.
  - Tombol `&Pictures` *(membuka sub-modal galeri foto porsi* `Portionsbilder` */* `TPortionSize`*,* `617 × 403 px`*)*.
  - Tombol `Cancel` dan `&OK`.

---

## 3. Mekanisme & Flow Internal

1. **Validasi Pra-Buka (**`TMain__PortionClick`**):**
   - Mengecek kolom kode tersembunyi `Col 1` pada baris kursor saat ini.
   - Jika tidak kosong, record makanan disalin ke buffer aktif, variabel hasil gram global (`[0x57f414]`) di-nolkan (`0`), lalu modal `TPortionen` dibuka. Jika `Col 1` kosong, dialog tidak dibuka.
2. **Inisialisasi Modal (**`TPortionen__FormActivate`**):**
   - Mengisi label berbahasa Inggris dari `sprache.dat`.
   - Menyembunyikan radio `&daily`, `&weekly`, `&monthly` jika mode aktif bukan Food Frequency (`'w'`).
   - Mengisi `StringGrid2` dengan `Standard portion:`, daftar porsi spesifik makanan aktif, dan `Kitchen waste`.
3. **Eksekusi Pilihan di Modal:**
   - **Double-click baris /** `&OK` **saat** `Edit1` **kosong (**`TPortionen__StringGrid2DblClick`**):** mengambil gram pada baris porsi terpilih dan menyetel teks porsi menjadi `'1 <nama porsi>'`.
   - **Klik tombol Keypad** `&1..&9` **(**`TPortionen__Faktor`**):** jika `Edit1` kosong, mengalikan `angka_tombol × gram_baris_terpilih` dan menulis teks `'<angka> <nama porsi>'`; jika `Edit1` terisi angka, mengalikan `angka_tombol × angka_Edit1`. *(Pada mode* `'w'` *dengan* `weekly`*/*`monthly` *terpilih, hasil dibagi* `7` *atau* `30`*.)*
   - **Isi** `Edit1` **lalu klik** `&OK`**:** angka pada `Edit1` langsung dipakai sebagai nilai gram (`StrToInt`), sedangkan teks kolom `Portions` dikosongkan.
   - **Ketik digit** `1..9` **atau** `Enter` **langsung di tabel (**`TPortionen__StringGrid2KeyPress`**):** langsung memilih baris tersebut dengan faktor `1..9` dan menutup modal.
   - **Klik** `Cancel` **(**`TPortionen__BitBtn2Click`**):** menutup modal tanpa mengisi variabel hasil gram (tetap `0`).
4. **Writeback ke Worksheet (**`TMain__FormActivate`**):**
   - Saat modal ditutup dan nilai gram hasil `!= 0`, program utama menulis gram ke `Col 3` (`Amount`), menulis label porsi ke `Col 4` (`Portions`), menghitung ulang `energy` (`Col 5`) dan seluruh kolom nutrien aktif (`Col 6..N`), mengaktifkan ikon `Save`, memindahkan seleksi kursor turun ke `Row + 1`, serta memperbarui panel kanan (`ListBox1`).

---

## 4. Studi Kasus Alur (`Flow Examples`)

- **Contoh 1 — Pemicu pada baris kosong:**  
Kursor berada di baris worksheet yang belum ada makanannya (`Col 1` kosong), lalu user menekan tombol `Portion` atau `Enter` di kolom `Amount`. `TMain__PortionClick` mendeteksi `Col 1` kosong -&gt; **modal** `TPortionen` **tidak muncul** dan worksheet maupun panel kanan tidak berubah.
- **Contoh 2 — Pilih porsi + klik cepat keypad** `Factor` **(**`Edit1` **kosong):**  
Baris aktif sudah berisi item makanan, user membuka `Selection of portions`, memilih salah satu baris porsi (mis. porsi `50 g`), membiarkan `Edit1` kosong, lalu mengklik tombol `&2` pada keypad `Factor`. Modal langsung menghitung `2 × 50 = 100 g` dan menutup; worksheet otomatis terisi `100` di kolom `Amount`, `2 <nama porsi>` di kolom `Portions`, seluruh kolom energi/nutrien & panel kanan ikut terhitung ulang, tombol `Save` menjadi aktif, dan kursor turun ke baris berikutnya (`Row + 1`).
- **Contoh 3 — Memasukkan gram manual lewat** `&other amount` **lalu klik** `&OK`**:**  
User mengklik `&other amount` (fokus pindah ke `Edit1`), mengetik `150`, lalu klik `&OK`. Karena `Edit1` tidak kosong, `StringGrid2DblClick` mengabaikan tabel porsi dan memakai `150` sebagai jumlah gram langsung, **mengosongkan** kolom `Portions` (`Col 4`), memperbarui hitungan nutrien di grid & panel kanan, dan memindahkan kursor ke baris bawah.
- **Contoh 4 — Membuka galeri** `&Pictures` **lalu membatalkan (**`Cancel`**):**  
User menekan `&Pictures` untuk mengecek foto referensi ukuran porsi di sub-modal `Portionsbilder`, menutup galeri dengan `OK` (kembali ke `TPortionen`), lalu menekan `Cancel`. Karena variabel gram hasil masih bernilai `0`, saat kembali ke worksheet **tidak ada angka yang diubah** dan status `Save` tidak tersentuh.