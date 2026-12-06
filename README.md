# NutriSurvey M1 (Tauri v2 + Rust Core)

Aplikasi desktop ringan untuk membaca dan menganalisis database NutriSurvey (`bls.dat`, `sprache.dat`, `gruppen.dat`, `*.rcd`, `*.epl`) dengan core kalkulasi gizi 1:1 terverifikasi di Rust.

> **Status Rilis Saat Ini: `v1.0.0 (Beta / Pre-release)`**
> Versi ini merupakan rilis **Beta publik** (belum memiliki *code-signing*/*notarization* Windows & Apple Developer, ikon macOS `.icns` masih *upscale* sementara, dan dukungan Apple Silicon M1 terus diuji). Selalu cadangkan berkas `.epl`/`.dat` penting Anda sebelum menguji.

## Instalasi Cepat via Terminal (1 Baris)

### macOS Apple Silicon (M1/M2/M3+ — Terminal / Bash / Zsh)

```bash
curl -fsSL https://raw.githubusercontent.com/Adikafazaa/nutrisurvey-m1/main/scripts/install.sh | bash
```

Skrip di atas otomatis mengunduh installer `.dmg` terbaru (termasuk rilis Beta) dari [GitHub Releases](https://github.com/Adikafazaa/nutrisurvey-m1/releases), menyalin `NutriSurvey M1.app` ke folder Applications, dan membersihkan atribut karantina Gatekeeper.

### Windows (PowerShell)

```powershell
irm https://raw.githubusercontent.com/Adikafazaa/nutrisurvey-m1/main/scripts/install.ps1 | iex
```

### Windows (Command Prompt / CMD)

```cmd
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/Adikafazaa/nutrisurvey-m1/main/scripts/install.ps1 | iex"
```

*(Opsional: untuk memasang versi tag tertentu, set variabel `NUTRISURVEY_VERSION=v1.0.0` sebelum menjalankan perintah di atas.)*

## Download Installer Manual

Unduh langsung berkas `.dmg` (macOS Apple Silicon) atau `.exe` / `.msi` (Windows x64) dari halaman [GitHub Releases](https://github.com/Adikafazaa/nutrisurvey-m1/releases).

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
