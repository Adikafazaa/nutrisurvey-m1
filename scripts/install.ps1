Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Repo = "Adikafazaa/nutrisurvey-m1"
$Version = $env:NUTRISURVEY_VERSION
$Headers = @{ "Accept" = "application/vnd.github+json"; "User-Agent" = "nutrisurvey-m1-installer" }

$TargetRelease = $null
if ($Version) {
    $Tag = if ($Version.StartsWith("v")) { $Version } else { "v$Version" }
    $ApiUrl = "https://api.github.com/repos/$Repo/releases/tags/$Tag"
    Write-Host "==> Mengambil metadata rilis $Tag dari GitHub ($ApiUrl)..."
    try {
        $TargetRelease = Invoke-RestMethod -Uri $ApiUrl -Headers $Headers
    } catch {
        throw "Gagal mengambil metadata rilis dari $ApiUrl. Pastikan rilis $Tag sudah dipublikasikan di https://github.com/$Repo/releases. Detail: $_"
    }
    if ($TargetRelease.PSObject.Properties['draft'] -and $TargetRelease.draft) {
        throw "Rilis $Tag masih berstatus draft dan belum siap diunduh."
    }
} else {
    $LatestUrl = "https://api.github.com/repos/$Repo/releases/latest"
    Write-Host "==> Mengambil rilis terbaru dari GitHub ($LatestUrl)..."
    try {
        $TargetRelease = Invoke-RestMethod -Uri $LatestUrl -Headers $Headers
    } catch {
        $ListUrl = "https://api.github.com/repos/$Repo/releases?per_page=10"
        Write-Host "==> Rilis Latest stabil belum ditemukan, memeriksa daftar rilis publik ($ListUrl)..."
        try {
            $AllReleases = Invoke-RestMethod -Uri $ListUrl -Headers $Headers
        } catch {
            throw "Gagal mengambil metadata rilis dari $ListUrl. Cek https://github.com/$Repo/releases. Detail: $_"
        }
        $TargetRelease = @($AllReleases) | Where-Object { -not $_.draft } | Select-Object -First 1
    }
}

if (-not $TargetRelease) {
    throw "Belum ada rilis publik yang tersedia di https://github.com/$Repo/releases"
}

$SelectedTag = [string]$TargetRelease.tag_name
$SelectedName = [string]$TargetRelease.name
Write-Host "==> Versi rilis terpilih: $SelectedTag ($SelectedName)"

$Assets = if ($TargetRelease.PSObject.Properties['assets'] -and $TargetRelease.assets) { @($TargetRelease.assets) } else { @() }
$Asset = $Assets | Where-Object { $_.name -match '-setup\.exe$' } | Select-Object -First 1
if (-not $Asset) {
    $Asset = $Assets | Where-Object { $_.name -match '\.msi$' } | Select-Object -First 1
}
if (-not $Asset) {
    throw "Installer Windows (.exe/.msi) belum tersedia pada rilis $SelectedTag. Build GitHub Actions mungkin masih berjalan, atau pasang versi tertentu dengan `$env:NUTRISURVEY_VERSION='v1.1.0'. Cek https://github.com/$Repo/releases"
}

$DownloadUrl = [string]$Asset.browser_download_url
if (-not $DownloadUrl.StartsWith("https://github.com/$Repo/")) {
    throw "URL unduhan di luar repositori resmi: $DownloadUrl"
}

$SafeName = [System.IO.Path]::GetFileName([string]$Asset.name)
$OutFile = Join-Path $env:TEMP ("nutrisurvey_m1_" + [guid]::NewGuid().ToString("N") + "_" + $SafeName)

try {
    Write-Host "==> Mengunduh $SafeName..."
    Invoke-WebRequest -Uri $DownloadUrl -OutFile $OutFile -UseBasicParsing

    Write-Host "==> Menjalankan installer $SafeName..."
    if ($SafeName -match '\.msi$') {
        $Proc = Start-Process -FilePath "msiexec.exe" -ArgumentList @("/i", "`"$OutFile`"") -Wait -PassThru
    } else {
        $Proc = Start-Process -FilePath $OutFile -Wait -PassThru
    }

    if ($Proc.ExitCode -ne 0) {
        throw "Installer berakhir dengan exit code $($Proc.ExitCode)."
    }

    Write-Host ""
    Write-Host "Instalasi selesai! NutriSurvey M1 $SelectedTag siap dipakai — 18 dataset default bawaan otomatis disalin saat pertama kali dibuka (Anda tetap dapat mengganti folder dataset kapan saja via 'Select data folder...')."
} finally {
    if (Test-Path -LiteralPath $OutFile) {
        Remove-Item -LiteralPath $OutFile -Force -ErrorAction SilentlyContinue
    }
}
