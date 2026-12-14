<#
.SYNOPSIS
    Starts JobScan in frontend-dev mode (Hot Module Reload on port 5173 + supervised backend on port 8000)
    and opens the Web UI automatically in your default browser.
    Automatically runs first-time setup on a fresh clone.
#>
[CmdletBinding()]
param(
    [int]$BackendPort = 8000,
    [int]$FrontendPort = 5173,
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$VendorGit = Join-Path $RepoRoot "vendor\JobSpy\.git"
$BackendVenv = Join-Path $RepoRoot "backend\.venv"
$FrontendDir = Join-Path $RepoRoot "frontend"
$FrontendModules = Join-Path $FrontendDir "node_modules"
$SetupScript = Join-Path $PSScriptRoot "setup.ps1"
$SupervisorScript = Join-Path $PSScriptRoot "run-backend-supervised.ps1"
$UiUrl = "http://localhost:$FrontendPort"

if ((-not (Test-Path $VendorGit)) -or (-not (Test-Path $BackendVenv)) -or (-not (Test-Path $FrontendModules))) {
    & powershell -ExecutionPolicy Bypass -File $SetupScript -SkipBuild
    if ($LASTEXITCODE -ne 0) { throw "First-time setup failed." }
}

Write-Host ""
Write-Host "==============================================" -ForegroundColor Cyan
Write-Host "  JobScan Dev Mode (HMR + Supervised Backend)" -ForegroundColor White
Write-Host "  Web UI      : $UiUrl" -ForegroundColor Green
Write-Host "  Backend API : http://127.0.0.1:$BackendPort" -ForegroundColor Gray
Write-Host "  Press Ctrl+C to stop both servers." -ForegroundColor Gray
Write-Host "==============================================" -ForegroundColor Cyan
Write-Host ""

$backendProc = Start-Process -FilePath "powershell" `
    -ArgumentList @("-ExecutionPolicy", "Bypass", "-File", $SupervisorScript, "-Port", "$BackendPort") `
    -WorkingDirectory $RepoRoot `
    -PassThru `
    -NoNewWindow

if (-not $NoBrowser) {
    $null = Start-Job -ScriptBlock {
        param($url)
        $ProgressPreference = "SilentlyContinue"
        for ($i = 0; $i -lt 40; $i++) {
            try {
                $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
                if ($r.StatusCode -eq 200) {
                    Start-Process $url
                    return
                }
            } catch {
                Start-Sleep -Milliseconds 400
            }
        }
    } -ArgumentList $UiUrl
}

try {
    Push-Location $FrontendDir
    npm run dev -- --port $FrontendPort --host localhost
} finally {
    Pop-Location
    if ($backendProc -and -not $backendProc.HasExited) {
        Write-Host "`nStopping supervised backend..." -ForegroundColor Yellow
        & taskkill /PID $backendProc.Id /T /F 2>$null | Out-Null
    }
}
