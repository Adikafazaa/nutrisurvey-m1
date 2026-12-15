# NutriSurvey M1 (Tauri v2 + Rust Core)

Aplikasi desktop ringan untuk membaca dan menganalisis database NutriSurvey (`bls.dat`, `sprache.dat`, `gruppen.dat`, `*.rcd`, `*.epl`) dengan core kalkulasi gizi 1:1 terverifikasi di Rust.

> **Status Rilis Saat Ini: `v1.3.0 (Latest)`**
> Installer belum memiliki *code-signing*/*notarization* Windows & Apple Developer, ikon macOS `.icns` masih *upscale* sementara, dan dukungan Apple Silicon M1 terus diuji. Selalu cadangkan berkas `.epl`/`.dat` penting Anda sebelum menguji.

## Sorotan Fitur `v1.3.0`

- **Theme (`Dark Mode` / `Light Mode` / `Follow System`):** Ganti tema langsung lewat menu `View → Theme` dengan sinkronisasi *Follow System* OS theme (Windows & macOS Apple Silicon M1) dan *title bar* OS, tabel *sticky* 2D solid-HEX anti-tembus di seluruh menu & modal, peningkatan hierarki sorotan *meal heading* / `Σ SUM` / `Σ TOTAL`, serta pratinjau cetak & warna semantik Native tetap terjaga.
- **Paritas Kalkulasi & Data 1:1 di Rust (`Edit → Reset All Features to Default`):** Mendukung panel `TA`/`A%`/`FA`/`MA`/`NC`, `TEnergy`, Anthropometry, Deficit Supply, Food Group Distribution, Auto SUM (`Σ SUM`), Undo/Redo, *Unsaved File History*, serta reset cepat melalui menu `Edit → Reset All Features to Default`.
- **AI Assistant Terintegrasi (OpenRouter + 25 Native Tools):** Mengambil konteks *worksheet*, database `bls.dat`, dan analisis gizi secara otomatis, mendukung aksi *write/add* & *reset* langsung serta usulan terstruktur via kartu konfirmasi *Human-in-the-Loop* (**Terapkan**/**Batal** dengan 1× atomic Undo), *live progress*, *Auto SUM* / *Unsaved File History*, sidebar *resizable* yang mendukung *rich text*, LaTeX lokal, tabel anti-patah (*sticky* + *Pop-Out* `⤢`), serta *Password Gate* lokal (`ai_config.json`).
- **18 Dataset Default Bawaan (*Built-in*):** Otomatis disalin saat pertama kali dibuka (`bls.dat`, `indo.fta`, `sprache.dat`, `*.rcd`, resep, antropometri) sehingga langsung siap pakai.

## Instalasi Cepat via Terminal (1 Baris)

### macOS Apple Silicon (M1/M2/M3+ — Terminal / Bash / Zsh)

```bash
curl -fsSL https://raw.githubusercontent.com/Adikafazaa/nutrisurvey-m1/main/scripts/install.sh | bash
```

Skrip di atas otomatis mengunduh installer `.dmg` terbaru (`Latest`) dari [GitHub Releases](https://github.com/Adikafazaa/nutrisurvey-m1/releases/latest), menyalin `NutriSurvey M1.app` ke folder Applications, dan membersihkan atribut karantina Gatekeeper.

### Windows (PowerShell)

```powershell
irm https://raw.githubusercontent.com/Adikafazaa/nutrisurvey-m1/main/scripts/install.ps1 | iex
```

### Windows (Command Prompt / CMD)

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/Adikafazaa/nutrisurvey-m1/main/scripts/install.ps1 | iex"
```

*(Opsional: untuk memasang versi tag tertentu, set variabel `NUTRISURVEY_VERSION=v1.3.0` sebelum menjalankan perintah di atas.)*

## Download Installer Manual

Unduh langsung berkas `.dmg` (macOS Apple Silicon) atau `.exe` / `.msi` (Windows x64) dari halaman [GitHub Releases](https://github.com/Adikafazaa/nutrisurvey-m1/releases/latest).

Jika macOS menampilkan peringatan aplikasi dari pengembang tak dikenal (*unidentified developer* / *damaged*) setelah salin manual dari `.dmg`, jalankan sekali di Terminal:

```bash
xattr -cr "/Applications/NutriSurvey M1.app"
```

## Data NutriSurvey

> NutriSurvey M1 sudah menyertakan **dataset default bawaan (*built-in*)** (`bls.dat` lengkap dengan data makanan Indonesia `indo.fta`, `sprache.dat`, `*.rcd`, resep, dan antropometri) yang otomatis disalin ke folder data user (*writable*) saat aplikasi pertama kali dibuka — langsung siap pakai tanpa konfigurasi manual. Anda tetap dapat berpindah ke folder dataset lain kapan saja lewat tombol folder di pojok kanan atas.

## Development & Build dari Source

### Menjalankan Test & Dev Lokal (Windows / macOS)

```bash
cargo test --manifest-path src-tauri/Cargo.toml
npx --yes @tauri-apps/cli@2 dev
```

### Build Native Apple Silicon (MacBook M1 — `aarch64-apple-darwin`)

Jalankan di macOS (butuh Xcode Command Line Tools, Node.js, dan target Rust `aarch64-apple-darwin`):

```bash
rustup target add aarch64-apple-darwin
npx --yes @tauri-apps/cli@2 build --target aarch64-apple-darwin
```

Hasil bundle `.app` dan `.dmg` akan berada di `src-tauri/target/aarch64-apple-darwin/release/bundle/`.
