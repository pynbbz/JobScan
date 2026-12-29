<#
.SYNOPSIS
    Runs the JobSpy contract compatibility test suite and prints current capabilities.
#>
$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$BackendDir = Join-Path $RepoRoot "backend"
$BackendVenv = Join-Path $BackendDir ".venv"
. (Join-Path $PSScriptRoot "uv-helpers.ps1")

if (Test-Path -LiteralPath $BackendVenv) {
    $null = Clear-ReadOnlyAttributes -RootPath $BackendVenv
}

Write-Host "Running JobSpy Contract Compatibility Suite..." -ForegroundColor Cyan
uv run --directory $BackendDir pytest -v
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host ""
Write-Host "Introspected JobSpy Capabilities:" -ForegroundColor Cyan
uv run --no-sync --directory $BackendDir python -m app.jobspy_adapter.cli_report
