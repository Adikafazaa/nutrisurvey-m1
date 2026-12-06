Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Repo = "Adikafazaa/nutrisurvey-m1"
$Version = $env:NUTRISURVEY_VERSION

if ($Version) {
    $Tag = if ($Version.StartsWith("v")) { $Version } else { "v$Version" }
    $ApiUrl = "https://api.github.com/repos/$Repo/releases/tags/$Tag"
} else {
    $ApiUrl = "https://api.github.com/repos/$Repo/releases?per_page=10"
}

Write-Host "==> Mengambil metadata rilis dari GitHub ($ApiUrl)..."
$Headers = @{ "Accept" = "application/vnd.github+json"; "User-Agent" = "nutrisurvey-m1-installer" }
try {
    $ReleaseResp = Invoke-RestMethod -Uri $ApiUrl -Headers $Headers
} catch {
    throw "Gagal mengambil metadata rilis dari $ApiUrl. Pastikan rilis sudah dipublikasikan di https://github.com/$Repo/releases. Detail: $_"
}

$Candidates = @($ReleaseResp) | Where-Object { -not $_.draft }
$Asset = $null
foreach ($Rel in $Candidates) {
    $Assets = if ($Rel.PSObject.Properties['assets'] -and $Rel.assets) { @($Rel.assets) } else { @() }
    $Asset = $Assets | Where-Object { $_.name -match '-setup\.exe$' } | Select-Object -First 1
    if (-not $Asset) {
        $Asset = $Assets | Where-Object { $_.name -match '\.msi$' } | Select-Object -First 1
    }
    if ($Asset) { break }
}
if (-not $Asset) {
    throw "Installer Windows (.exe/.msi) belum ditemukan pada rilis ini. Cek https://github.com/$Repo/releases"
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
    Write-Host "Instalasi selesai! Buka NutriSurvey M1 dari Start Menu lalu pilih folder data NutriSurvey melalui 'Select data folder...'."
} finally {
    if (Test-Path -LiteralPath $OutFile) {
        Remove-Item -LiteralPath $OutFile -Force -ErrorAction SilentlyContinue
    }
}
