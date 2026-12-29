<#
.SYNOPSIS
    Runs the JobScan FastAPI backend in a supervised loop so the Web UI's
    "Update & Restart" button can cleanly stop Python, update vendor/JobSpy,
    sync dependencies without Windows DLL locks, verify contract tests, and restart.
#>
[CmdletBinding()]
param(
    [int]$Port = 8000,
    [switch]$Reload
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$BackendDir = Join-Path $RepoRoot "backend"
$BackendVenv = Join-Path $BackendDir ".venv"
$DataDir = Join-Path $RepoRoot "data"
$SentinelPath = Join-Path $DataDir ".restart_for_update"
$ResultJsonPath = Join-Path $DataDir "last_update_result.json"
$UpdateScript = Join-Path $PSScriptRoot "update-jobspy.ps1"
. (Join-Path $PSScriptRoot "uv-helpers.ps1")

if (-not (Test-Path $DataDir)) {
    New-Item -ItemType Directory -Path $DataDir | Out-Null
}

# Remove stale sentinel from any prior crashed session
if (Test-Path $SentinelPath) {
    Remove-Item -Path $SentinelPath -Force -ErrorAction SilentlyContinue
}

$env:JOBSCAN_SUPERVISED = "1"
if ((Test-IsOneDrivePath -TargetPath $BackendDir) -and -not $env:UV_LINK_MODE) {
    $env:UV_LINK_MODE = "copy"
}

while ($true) {
    if (Test-Path -LiteralPath $BackendVenv) {
        $null = Clear-ReadOnlyAttributes -RootPath $BackendVenv
    }

    $uvArgs = @("run", "--directory", $BackendDir, "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "$Port")
    if ($Reload) {
        $uvArgs += "--reload"
    }

    & uv @uvArgs
    $exitCode = $LASTEXITCODE

    if (Test-Path $SentinelPath) {
        Write-Host ""
        Write-Host "[Supervisor] Update & Restart requested from Web UI..." -ForegroundColor Cyan
        Wait-VenvProcessesExit -VenvDir $BackendVenv -TimeoutSeconds 5
        $ref = ""
        try {
            $req = Get-Content -Path $SentinelPath -Raw | ConvertFrom-Json
            if ($req.ref) { $ref = [string]$req.ref }
        } catch {
            # default to latest main
        }
        Remove-Item -Path $SentinelPath -Force -ErrorAction SilentlyContinue

        $updateArgs = @("-ExecutionPolicy", "Bypass", "-File", $UpdateScript, "-AutoRollback", "-ResultJson", $ResultJsonPath)
        if ($ref) {
            $updateArgs += @("-Ref", $ref)
        }

        & powershell @updateArgs
        Write-Host "[Supervisor] Restarting JobScan backend on http://127.0.0.1:$Port ..." -ForegroundColor Cyan
        Start-Sleep -Milliseconds 500
        continue
    }

    # Normal Ctrl+C or non-update exit
    exit $exitCode
}
