param(
    [Parameter(Mandatory = $true)]
    [string]$Version,

    [Parameter(Mandatory = $false)]
    [string]$GitHubRepo = "mahdyuugglandy/komalauncher",

    [Parameter(Mandatory = $false)]
    [string[]]$Changelog = @("بهبود پایداری و رفع خطاها"),

    [switch]$Mandatory,
    [switch]$SkipGradleBuild
)

$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$LauncherDir = Resolve-Path (Join-Path $ScriptDir "..")
$RootDir = Resolve-Path (Join-Path $LauncherDir "..")
$AppImageDir = Join-Path $LauncherDir "build\jpackage\app-image"
$AppSourceDir = Join-Path $AppImageDir "KOMA Launcher"
$InstallerOutDir = Join-Path $LauncherDir "build\installer"
$SetupExe = Join-Path $InstallerOutDir "KOMA-Launcher-Setup.exe"
$IssPath = Join-Path $LauncherDir "installer\koma-launcher.iss"

Write-Host "==> KOMA Launcher Build & Release Pipeline v$Version" -ForegroundColor Cyan

# 1. Build Windows app-image with Gradle + jpackage (unless skipped)
if (-not $SkipGradleBuild) {
    if (Test-Path $AppImageDir) {
        Write-Host "Cleaning previous app-image directory..." -ForegroundColor Yellow
        Remove-Item -Recurse -Force $AppImageDir
    }
    Push-Location $LauncherDir
    try {
        if (Test-Path ".\gradlew.bat") {
            .\gradlew.bat clean packageWindowsAppImage "-PkomaVersion=$Version"
        } elseif (Get-Command gradle -ErrorAction SilentlyContinue) {
            gradle clean packageWindowsAppImage "-PkomaVersion=$Version"
        } else {
            throw "Neither gradlew.bat nor global gradle found. Run packageWindowsAppImage from IntelliJ IDEA first, then re-run this script with -SkipGradleBuild."
        }
    } finally {
        Pop-Location
    }
}

if (-not (Test-Path (Join-Path $AppSourceDir "KOMA Launcher.exe"))) {
    throw "Could not find built app at: $AppSourceDir\KOMA Launcher.exe"
}

# 2. Locate Inno Setup Compiler (ISCC.exe)
$IsccCandidates = @(
    "C:\Program Files\Inno Setup 7\ISCC.exe",
    "C:\Program Files (x86)\Inno Setup 6\ISCC.exe",
    "C:\Program Files\Inno Setup 6\ISCC.exe"
)
$IsccExe = $IsccCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $IsccExe) {
    $cmd = Get-Command iscc -ErrorAction SilentlyContinue
    if ($cmd) { $IsccExe = $cmd.Source }
}
if (-not $IsccExe) {
    throw "Inno Setup Compiler (ISCC.exe) not found. Install Inno Setup 6 or 7 first."
}

New-Item -ItemType Directory -Force -Path $InstallerOutDir | Out-Null
Write-Host "==> Compiling Inno Setup installer..." -ForegroundColor Cyan
& $IsccExe "/DAppVersion=$Version" "/DAppSourceDir=$AppSourceDir" "/DOutputDirPath=$InstallerOutDir" $IssPath
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $SetupExe)) {
    throw "Inno Setup compilation failed."
}

# 3. Compute exact SHA-256 and file size
$FileInfo = Get-Item $SetupExe
$Sha256 = (Get-FileHash -Path $SetupExe -Algorithm SHA256).Hash.ToLowerInvariant()
$SizeBytes = $FileInfo.Length
$SizeMb = [Math]::Round($SizeBytes / 1MB, 1)
$ReleaseDate = (Get-Date).ToString("yyyy-MM-dd")

Write-Host "==> Installer ready: $SetupExe" -ForegroundColor Green
Write-Host "    Size: $SizeMb MB ($SizeBytes bytes)" -ForegroundColor Gray
Write-Host "    SHA-256: $Sha256" -ForegroundColor Gray

# 4. Write release-metadata.json
$DownloadUrl = "https://github.com/$GitHubRepo/releases/download/v$Version/KOMA-Launcher-Setup.exe"
$ReleaseObj = [ordered]@{
    id = "rel-$Version"
    version = $Version
    name = "KOMA Launcher $Version"
    channel = "stable"
    releaseDate = $ReleaseDate
    releaseDateFa = $ReleaseDate
    fileName = "KOMA-Launcher-Setup.exe"
    fileSizeBytes = $SizeBytes
    fileSizeLabel = "$SizeMb MB"
    os = "Windows 10 / 11 (x64)"
    downloadUrl = $DownloadUrl
    sha256 = $Sha256
    mandatory = [bool]$Mandatory
    isLatest = $true
    changelog = $Changelog
}

$MetaPath = Join-Path $InstallerOutDir "release-metadata.json"
$ReleaseObj | ConvertTo-Json -Depth 5 | Set-Content -Path $MetaPath -Encoding UTF8
Write-Host "==> Wrote metadata: $MetaPath" -ForegroundColor Green

# 4b. Generate differential / delta patch manifest + assets (only changed launcher JAR & cfg)
$DeltaScript = Join-Path $ScriptDir "generate-delta-manifest.ps1"
if (Test-Path $DeltaScript) {
    & $DeltaScript `
        -Version $Version `
        -AppSourceDir $AppSourceDir `
        -OutputDir $InstallerOutDir `
        -GitHubRepo $GitHubRepo `
        -FullInstallerUrl $DownloadUrl `
        -FullInstallerSha256 $Sha256 `
        -FullInstallerSize $SizeBytes `
        -Changelog $Changelog `
        -Mandatory:$Mandatory
}

# 5. Update website public/data/releases.json automatically
$WebsiteReleasesPath = Join-Path $RootDir "public\data\releases.json"
if (Test-Path $WebsiteReleasesPath) {
    $Existing = Get-Content $WebsiteReleasesPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $UpdatedList = @($ReleaseObj)
    foreach ($item in $Existing) {
        if ($item.version -ne $Version) {
            $item.isLatest = $false
            $UpdatedList += $item
        }
    }
    $UpdatedList | ConvertTo-Json -Depth 6 | Set-Content -Path $WebsiteReleasesPath -Encoding UTF8
    Write-Host "==> Updated website manifest: $WebsiteReleasesPath" -ForegroundColor Green
}

Write-Host ""
Write-Host "DONE! Next step: Upload $SetupExe, manifest.json, and delta assets to GitHub Releases under tag v$Version" -ForegroundColor Cyan
