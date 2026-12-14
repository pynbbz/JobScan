<#
.SYNOPSIS
    Launches JobScan locally on http://127.0.0.1:8000 and opens it in your default browser.
    Automatically runs first-time setup (cloning latest upstream JobSpy, installing deps,
    and building the Web UI) on a fresh clone.

.EXAMPLE
    .\scripts\start.ps1
    Sets up if needed, starts the local server, and opens your browser automatically.

.EXAMPLE
    .\scripts\start.ps1 -RebuildUI
    Forces a fresh frontend production build before launching.
#>
[CmdletBinding()]
param(
    [int]$Port = 8000,
    [switch]$RebuildUI,
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$VendorGit = Join-Path $RepoRoot "vendor\JobSpy\.git"
$BackendVenv = Join-Path $RepoRoot "backend\.venv"
$FrontendModules = Join-Path $RepoRoot "frontend\node_modules"
$FrontendDist = Join-Path $RepoRoot "frontend\dist\index.html"
$SetupScript = Join-Path $PSScriptRoot "setup.ps1"
$SupervisorScript = Join-Path $PSScriptRoot "run-backend-supervised.ps1"
$AppUrl = "http://127.0.0.1:$Port"

$needsSetup = $RebuildUI -or (-not (Test-Path $VendorGit)) -or (-not (Test-Path $BackendVenv)) -or (-not (Test-Path $FrontendModules)) -or (-not (Test-Path $FrontendDist))
if ($needsSetup) {
    $setupArgs = @("-ExecutionPolicy", "Bypass", "-File", $SetupScript)
    if ($RebuildUI) { $setupArgs += "-RebuildUI" }
    # Skip tests on rebuild-only launches; run them on true first-time clone
    if ((Test-Path $VendorGit) -and (Test-Path $BackendVenv)) { $setupArgs += "-SkipTests" }
    & powershell @setupArgs
    if ($LASTEXITCODE -ne 0) { throw "First-time setup failed." }
}

Write-Host ""
Write-Host "==============================================" -ForegroundColor Cyan
Write-Host "  JobScan Local Workbench" -ForegroundColor White
Write-Host "  URL : $AppUrl" -ForegroundColor Green
Write-Host "  Mode: Supervised (Web UI Update & Restart ON)" -ForegroundColor Gray
Write-Host "  Press Ctrl+C in this window to stop JobScan." -ForegroundColor Gray
Write-Host "==============================================" -ForegroundColor Cyan
Write-Host ""

if (-not $NoBrowser) {
    $null = Start-Job -ScriptBlock {
        param($url)
        $ProgressPreference = "SilentlyContinue"
        for ($i = 0; $i -lt 40; $i++) {
            try {
                $r = Invoke-RestMethod -Uri "$url/api/health" -TimeoutSec 2
                if ($r.status -eq "ok") {
                    Start-Process $url
                    return
                }
            } catch {
                Start-Sleep -Milliseconds 400
            }
        }
    } -ArgumentList $AppUrl
}

& powershell -ExecutionPolicy Bypass -File $SupervisorScript -Port $Port
