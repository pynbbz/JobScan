<#
.SYNOPSIS
    First-time setup / bootstrapper for JobScan after cloning from GitHub.

.DESCRIPTION
    Automatically prepares everything needed to run JobScan locally:
      1. Verifies required tools (git, uv, node, npm).
      2. Clones the latest upstream https://github.com/speedyapply/JobSpy into vendor/JobSpy
         (excluded from this repo so you always start on the latest upstream version).
      3. Creates the Python virtual environment and installs backend deps via `uv sync`.
      4. Installs frontend npm dependencies and builds the Web UI bundle (unless -SkipBuild).
      5. Runs the contract compatibility test suite (unless -SkipTests).

.EXAMPLE
    .\scripts\setup.ps1
#>
[CmdletBinding()]
param(
    [switch]$SkipBuild,
    [switch]$SkipTests,
    [switch]$RebuildUI,
    [switch]$ForceSync
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$VendorDir = Join-Path $RepoRoot "vendor\JobSpy"
$BackendDir = Join-Path $RepoRoot "backend"
$FrontendDir = Join-Path $RepoRoot "frontend"
. (Join-Path $PSScriptRoot "uv-helpers.ps1")

function Require-Tool([string]$name, [string]$installHint) {
    if (-not (Get-Command $name -ErrorAction SilentlyContinue)) {
        throw "Required tool '$name' was not found on PATH. Install it first: $installHint"
    }
}

function Invoke-NativePassthrough([string]$exe, [string[]]$argList) {
    $prev = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        & $exe @argList
        return $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prev
    }
}

Write-Host ""
Write-Host "=== JobScan :: First-Time Setup ===" -ForegroundColor Cyan

Require-Tool "git"  "https://git-scm.com/downloads"
Require-Tool "uv"   "https://docs.astral.sh/uv/getting-started/installation/"
Require-Tool "node" "https://nodejs.org/"
Require-Tool "npm"  "https://nodejs.org/"

# 1. Clone latest upstream speedyapply/JobSpy directly from GitHub
if (-not (Test-Path (Join-Path $VendorDir ".git"))) {
    Write-Host "[1/4] Cloning latest upstream speedyapply/JobSpy into vendor/JobSpy..." -ForegroundColor Cyan
    $vendorParent = Split-Path -Parent $VendorDir
    if (-not (Test-Path $vendorParent)) { New-Item -ItemType Directory -Path $vendorParent | Out-Null }
    $code = Invoke-NativePassthrough "git" @("clone", "https://github.com/speedyapply/JobSpy.git", $VendorDir)
    if ($code -ne 0) { throw "Failed to clone https://github.com/speedyapply/JobSpy.git (exit $code)." }
} else {
    Write-Host "[1/4] vendor/JobSpy already present." -ForegroundColor Gray
}

# 2. Sync backend Python environment
if ($ForceSync -or -not (Test-Path (Join-Path $BackendDir ".venv"))) {
    Write-Host "[2/4] Setting up Python backend environment with uv sync..." -ForegroundColor Cyan
    $syncRes = Invoke-UvSyncSafe -BackendDir $BackendDir -LogCallback {
        param($m, $c)
        Write-Host $m -ForegroundColor $c
    }
    if ($syncRes.Output) { Write-Host $syncRes.Output -ForegroundColor Gray }
    if ($syncRes.Code -ne 0) { throw "uv sync failed (exit $($syncRes.Code))." }
} else {
    Write-Host "[2/4] Backend virtual environment already present." -ForegroundColor Gray
}

# 3. Install frontend dependencies
if (-not (Test-Path (Join-Path $FrontendDir "node_modules"))) {
    Write-Host "[3/4] Installing frontend dependencies (npm install)..." -ForegroundColor Cyan
    $code = Invoke-NativePassthrough "npm" @("install", "--prefix", $FrontendDir)
    if ($code -ne 0) { throw "npm install failed (exit $code)." }
} else {
    Write-Host "[3/4] Frontend node_modules already present." -ForegroundColor Gray
}

# 4. Build production Web UI bundle
if (-not $SkipBuild) {
    if ($RebuildUI -or -not (Test-Path (Join-Path $FrontendDir "dist\index.html"))) {
        Write-Host "[4/4] Building Web UI production bundle..." -ForegroundColor Cyan
        $code = Invoke-NativePassthrough "npm" @("run", "build", "--prefix", $FrontendDir)
        if ($code -ne 0) { throw "Frontend build failed (exit $code)." }
    } else {
        Write-Host "[4/4] Web UI production bundle already built." -ForegroundColor Gray
    }
}

if (-not $SkipTests) {
    Write-Host ""
    Write-Host "Verifying JobSpy compatibility contract tests..." -ForegroundColor Cyan
    $code = Invoke-NativePassthrough "uv" @("run", "--no-sync", "--directory", $BackendDir, "pytest", "-q")
    if ($code -ne 0) { throw "Contract compatibility tests failed (exit $code)." }
}

Write-Host ""
Write-Host "Setup complete! Launch JobScan anytime with .\Launch JobScan.bat or .\scripts\start.ps1" -ForegroundColor Green
