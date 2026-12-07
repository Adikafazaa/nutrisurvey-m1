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

IS_LIST=0
if [ -n "$VERSION" ]; then
  case "$VERSION" in
    v*) TAG="$VERSION" ;;
    *) TAG="v$VERSION" ;;
  esac
  API_URL="https://api.github.com/repos/${REPO}/releases/tags/${TAG}"
  echo "==> Mengambil metadata rilis ${TAG} dari GitHub (${API_URL})..."
  RELEASE_JSON="$(curl -fsSL -H "Accept: application/vnd.github+json" "$API_URL")" || {
    echo "Gagal mengambil informasi rilis ${TAG}. Pastikan rilis sudah dipublikasikan di https://github.com/${REPO}/releases"
    exit 1
  }
else
  LATEST_URL="https://api.github.com/repos/${REPO}/releases/latest"
  echo "==> Mengambil rilis terbaru dari GitHub (${LATEST_URL})..."
  if RELEASE_JSON="$(curl -fsSL -H "Accept: application/vnd.github+json" "$LATEST_URL" 2>/dev/null)"; then
    IS_LIST=0
  else
    LIST_URL="https://api.github.com/repos/${REPO}/releases?per_page=10"
    echo "==> Rilis Latest stabil belum ditemukan, memeriksa daftar rilis publik (${LIST_URL})..."
    RELEASE_JSON="$(curl -fsSL -H "Accept: application/vnd.github+json" "$LIST_URL")" || {
      echo "Gagal mengambil informasi rilis. Pastikan rilis sudah tersedia di https://github.com/${REPO}/releases"
      exit 1
    }
    IS_LIST=1
  fi
fi

TAG_NAME=""
REL_NAME=""
DMG_URL=""

if xcode-select -p >/dev/null 2>&1 && command -v python3 >/dev/null 2>&1; then
  PARSED_OUTPUT="$(
    RELEASE_JSON_ENV="$RELEASE_JSON" python3 - <<'PY'
import json
import os
import sys

raw = os.environ.get("RELEASE_JSON_ENV", "")
try:
    data = json.loads(raw)
except Exception:
    sys.exit(2)

if isinstance(data, list):
    rel = next((r for r in data if isinstance(r, dict) and not r.get("draft")), None)
elif isinstance(data, dict):
    rel = None if data.get("draft") else data
else:
    rel = None

if not rel:
    sys.exit(3)

tag = str(rel.get("tag_name") or "")
name = str(rel.get("name") or "")
assets = [a for a in (rel.get("assets") or []) if isinstance(a, dict)]
dmg_urls = [
    str(a.get("browser_download_url") or "")
    for a in assets
    if str(a.get("name") or "").endswith(".dmg") and a.get("browser_download_url")
]
preferred = next((u for u in dmg_urls if "aarch64" in u or "arm64" in u), dmg_urls[0] if dmg_urls else "")

print(tag)
print(name)
print(preferred)
PY
  )" || {
    echo "Belum ada rilis publik yang siap di https://github.com/${REPO}/releases"
    exit 1
  }
  TAG_NAME="$(printf '%s\n' "$PARSED_OUTPUT" | sed -n '1p')"
  REL_NAME="$(printf '%s\n' "$PARSED_OUTPUT" | sed -n '2p')"
  DMG_URL="$(printf '%s\n' "$PARSED_OUTPUT" | sed -n '3p')"
else
  # Single-release safe fallback without triggering Xcode CLT python3 prompt
  TARGET_JSON="$RELEASE_JSON"
  if [ "$IS_LIST" -eq 1 ]; then
    TARGET_JSON="$(printf '%s\n' "$RELEASE_JSON" | tr '\n' ' ' | sed -E 's/"assets_url"/\n"assets_url"/g' | grep '"assets_url"' | grep -v '"draft"[[:space:]]*:[[:space:]]*true' | head -n 1 || true)"
  fi
  if printf '%s\n' "$TARGET_JSON" | grep -qE '"draft"[[:space:]]*:[[:space:]]*true'; then
    echo "Rilis target masih berstatus draft dan belum siap diunduh."
    exit 1
  fi
  TAG_NAME="$(printf '%s\n' "$TARGET_JSON" | grep -Eo '"tag_name"[[:space:]]*:[[:space:]]*"[^"]+"' | head -n 1 | sed -E 's/.*"([^"]+)"$/\1/' || true)"
  REL_NAME="$(printf '%s\n' "$TARGET_JSON" | grep -Eo '"name"[[:space:]]*:[[:space:]]*"[^"]+"' | head -n 1 | sed -E 's/.*"([^"]+)"$/\1/' || true)"
  DMG_URLS="$(printf '%s\n' "$TARGET_JSON" | grep -Eo '"browser_download_url"[[:space:]]*:[[:space:]]*"[^"]+\.dmg"' | sed -E 's/.*"([^"]+)"$/\1/' || true)"
  DMG_URL="$(printf '%s\n' "$DMG_URLS" | grep -E 'aarch64|arm64' | head -n 1 || true)"
  if [ -z "$DMG_URL" ]; then
    DMG_URL="$(printf '%s\n' "$DMG_URLS" | head -n 1 || true)"
  fi
fi

if [ -z "$TAG_NAME" ]; then
  echo "Belum ada rilis publik yang tersedia di https://github.com/${REPO}/releases"
  exit 1
fi

echo "==> Versi rilis terpilih: ${TAG_NAME} (${REL_NAME})"

if [ -z "$DMG_URL" ]; then
  echo "Installer .dmg macOS belum tersedia pada rilis ${TAG_NAME}."
  echo "Build GitHub Actions mungkin masih berjalan, atau pasang versi tertentu dengan NUTRISURVEY_VERSION=v1.1.0."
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
echo "Selesai! NutriSurvey M1 ${TAG_NAME} terpasang di: ${DEST_APP}"
echo "Jalankan lewat Spotlight atau terminal:"
echo "  open \"${DEST_APP}\""
echo ""
echo "Catatan: 18 dataset default bawaan otomatis disalin saat pertama kali dibuka — langsung siap pakai (Anda tetap dapat mengganti folder dataset kapan saja lewat tombol folder di pojok kanan atas)."
