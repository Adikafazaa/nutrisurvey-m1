# NutriSurvey M1 (Tauri v2 + Rust Core)

Aplikasi desktop ringan untuk membaca database NutriSurvey (`bls.dat`, `sprache.dat`, `gruppen.dat`, `*.rcd`, `*.epl`) dengan core kalkulasi gizi terverifikasi di Rust.

## Menjalankan & Test (Windows / macOS)

```bash
cd src-tauri
cargo test
cargo run --release
```

## Build Native Apple Silicon (MacBook M1 — `aarch64-apple-darwin`)

Jalankan di macOS (butuh Xcode Command Line Tools & Rust `aarch64-apple-darwin`):

```bash
rustup target add aarch64-apple-darwin
cargo install tauri-cli@^2
cargo tauri build --target aarch64-apple-darwin
```

Hasil bundle `.app` dan `.dmg` akan berada di `src-tauri/target/aarch64-apple-darwin/release/bundle/`.

> Data NutriSurvey asli (`bls.dat`, `sprache.dat`, `*.rcd`) tidak dibundel; pilih folder datanya lewat tombol **Select Data Folder** saat aplikasi berjalan.
