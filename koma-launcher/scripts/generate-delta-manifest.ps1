param(
    [Parameter(Mandatory = $true)]
    [string]$Version,

    [Parameter(Mandatory = $true)]
    [string]$AppSourceDir,

    [Parameter(Mandatory = $true)]
    [string]$OutputDir,

    [Parameter(Mandatory = $false)]
    [string]$GitHubRepo = "mahdyuugglandy/komalauncher",

    [Parameter(Mandatory = $false)]
    [string]$FullInstallerUrl = "",

    [Parameter(Mandatory = $false)]
    [string]$FullInstallerSha256 = "",

    [Parameter(Mandatory = $false)]
    [long]$FullInstallerSize = 0,

    [Parameter(Mandatory = $false)]
    [string[]]$Changelog = @(),

    [switch]$Mandatory
)

$ErrorActionPreference = "Stop"

$AppDir = Join-Path $AppSourceDir "app"
if (-not (Test-Path $AppDir)) {
    throw "Could not find jpackage app directory: $AppDir"
}

$DeltaOut = Join-Path $OutputDir "delta"
if (Test-Path $DeltaOut) {
    Remove-Item -Recurse -Force $DeltaOut
}
New-Item -ItemType Directory -Force -Path $DeltaOut | Out-Null

$ReleaseBaseUrl = "https://github.com/$GitHubRepo/releases/download/v$Version"
$Files = @()

# Primary changed payload: the launcher JAR (contains all Java code + bundled React dist/)
$MainJar = Join-Path $AppDir "koma-launcher-app.jar"
if (-not (Test-Path $MainJar)) {
    throw "Expected stable main jar not found: $MainJar"
}
$MainJarOut = Join-Path $DeltaOut "koma-launcher-app.jar"
Copy-Item -LiteralPath $MainJar -Destination $MainJarOut -Force
$MainJarHash = (Get-FileHash -LiteralPath $MainJarOut -Algorithm SHA256).Hash.ToLowerInvariant()
$MainJarSize = (Get-Item -LiteralPath $MainJarOut).Length

$Files += [ordered]@{
    path = "app/koma-launcher-app.jar"
    url = "$ReleaseBaseUrl/koma-launcher-app.jar"
    sha256 = $MainJarHash
    size = $MainJarSize
    critical = $true
}

# Launcher config (ensures older installs referencing versioned JAR names switch to koma-launcher-app.jar)
$CfgFile = Join-Path $AppDir "KOMA Launcher.cfg"
if (Test-Path $CfgFile) {
    $CfgOut = Join-Path $DeltaOut "KOMA-Launcher.cfg"
    Copy-Item -LiteralPath $CfgFile -Destination $CfgOut -Force
    $CfgHash = (Get-FileHash -LiteralPath $CfgOut -Algorithm SHA256).Hash.ToLowerInvariant()
    $CfgSize = (Get-Item -LiteralPath $CfgOut).Length

    $Files += [ordered]@{
        path = "app/KOMA Launcher.cfg"
        url = "$ReleaseBaseUrl/KOMA-Launcher.cfg"
        sha256 = $CfgHash
        size = $CfgSize
        critical = $true
    }
}

$Manifest = [ordered]@{
    version = $Version
    minimumVersion = "1.0.0"
    channel = "stable"
    releaseDate = (Get-Date).ToString("yyyy-MM-dd")
    mandatory = [bool]$Mandatory
    releaseNotes = $Changelog
    fullInstallerUrl = $FullInstallerUrl
    fullInstallerSha256 = $FullInstallerSha256
    fullInstallerSize = $FullInstallerSize
    files = $Files
}

$ManifestPath = Join-Path $OutputDir "manifest.json"
$Manifest | ConvertTo-Json -Depth 6 | Set-Content -Path $ManifestPath -Encoding UTF8

$PatchBytes = ($Files | Measure-Object -Property size -Sum).Sum
$PatchMb = [Math]::Round($PatchBytes / 1MB, 2)
Write-Host "==> Delta manifest ready: $ManifestPath" -ForegroundColor Green
Write-Host "    Delta payload: $($Files.Count) files ($PatchMb MB total vs full installer)" -ForegroundColor Gray
