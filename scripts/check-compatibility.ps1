<#
.SYNOPSIS
    Runs the JobSpy contract compatibility test suite and prints current capabilities.
#>
$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$BackendDir = Join-Path $RepoRoot "backend"

Write-Host "Running JobSpy Contract Compatibility Suite..." -ForegroundColor Cyan
uv run --directory $BackendDir pytest -v
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host ""
Write-Host "Introspected JobSpy Capabilities:" -ForegroundColor Cyan
uv run --directory $BackendDir python -m app.jobspy_adapter.cli_report
