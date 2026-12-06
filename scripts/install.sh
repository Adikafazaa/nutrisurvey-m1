#!/usr/bin/env bash
set -euo pipefail

REPO="Adikafazaa/nutrisurvey-m1"
VERSION="${NUTRISURVEY_VERSION:-}"

OS="$(uname -s 2>/dev/null || echo unknown)"
if [ "$OS" != "Darwin" ]; then
  echo "Script ini khusus untuk macOS. Untuk Windows (PowerShell), jalankan:"
  echo "  irm https://raw.githubusercontent.com/${REPO}/main/scripts/install.ps1 | iex"
  exit 1
fi

ARCH="$(uname -m 2>/dev/null || echo unknown)"
if [ "$ARCH" != "arm64" ]; then
  echo "Peringatan: Paket rilis macOS menargetkan Apple Silicon (arm64/M1+); terdeteksi arsitektur '$ARCH'."
fi

if [ -n "$VERSION" ]; then
  case "$VERSION" in
    v*) TAG="$VERSION" ;;
    *) TAG="v$VERSION" ;;
  esac
  API_URL="https://api.github.com/repos/${REPO}/releases/tags/${TAG}"
else
  API_URL="https://api.github.com/repos/${REPO}/releases?per_page=10"
fi

echo "==> Mengambil metadata rilis dari GitHub (${API_URL})..."
RELEASE_JSON="$(curl -fsSL -H "Accept: application/vnd.github+json" "$API_URL")" || {
  echo "Gagal mengambil informasi rilis. Pastikan rilis sudah tersedia di https://github.com/${REPO}/releases"
  exit 1
}

DMG_URLS="$(printf '%s\n' "$RELEASE_JSON" | grep -Eo '"browser_download_url"[[:space:]]*:[[:space:]]*"[^"]+\.dmg"' | sed -E 's/.*"([^"]+)"$/\1/' || true)"
DMG_URL="$(printf '%s\n' "$DMG_URLS" | grep -E 'aarch64|arm64' | head -n 1 || true)"
if [ -z "$DMG_URL" ]; then
  DMG_URL="$(printf '%s\n' "$DMG_URLS" | head -n 1 || true)"
fi

if [ -z "$DMG_URL" ]; then
  echo "Installer .dmg macOS belum ditemukan pada rilis ini."
  echo "Cek status build di https://github.com/${REPO}/releases"
  exit 1
fi

case "$DMG_URL" in
  "https://github.com/${REPO}/"*) ;;
  *)
    echo "URL unduhan tidak valid atau di luar repositori resmi: $DMG_URL"
    exit 1
    ;;
esac

TMP_DIR="$(mktemp -d)"
MOUNT_DIR="${TMP_DIR}/mnt"
DMG_FILE="${TMP_DIR}/NutriSurveyM1.dmg"

cleanup() {
  if [ -d "$MOUNT_DIR" ]; then
    hdiutil detach "$MOUNT_DIR" -quiet 2>/dev/null || hdiutil detach "$MOUNT_DIR" -force -quiet 2>/dev/null || true
  fi
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

mkdir -p "$MOUNT_DIR"
echo "==> Mengunduh ${DMG_URL}..."
curl -fL --progress-bar "$DMG_URL" -o "$DMG_FILE"

echo "==> Memasang paket aplikasi..."
hdiutil attach "$DMG_FILE" -mountpoint "$MOUNT_DIR" -nobrowse -readonly -quiet

APP_SRC="$(find "$MOUNT_DIR" -maxdepth 2 -name "*.app" | head -n 1 || true)"
if [ -z "$APP_SRC" ] || [ ! -d "$APP_SRC" ]; then
  echo "Berkas .app tidak ditemukan di dalam .dmg."
  exit 1
fi

APP_NAME="$(basename "$APP_SRC")"
if [ -w "/Applications" ]; then
  INSTALL_DIR="/Applications"
else
  INSTALL_DIR="${HOME}/Applications"
  mkdir -p "$INSTALL_DIR"
fi

DEST_APP="${INSTALL_DIR}/${APP_NAME}"
if [ -d "$DEST_APP" ]; then
  rm -rf "$DEST_APP"
fi

ditto "$APP_SRC" "$DEST_APP"
xattr -cr "$DEST_APP" 2>/dev/null || true

hdiutil detach "$MOUNT_DIR" -quiet 2>/dev/null || hdiutil detach "$MOUNT_DIR" -force -quiet 2>/dev/null || true

echo ""
echo "Selesai! Aplikasi terpasang di: ${DEST_APP}"
echo "Jalankan lewat Spotlight atau terminal:"
echo "  open \"${DEST_APP}\""
echo ""
echo "Catatan: Saat pertama kali dibuka, pilih folder dataset NutriSurvey (bls.dat, sprache.dat, *.rcd) lewat tombol 'Select data folder...'."
