<#
.SYNOPSIS
    Safely updates the upstream speedyapply/JobSpy backend without touching the frontend.

.DESCRIPTION
    1. Snapshots currently introspected JobSpy capabilities (sites, countries, params, fields).
    2. Pulls latest upstream commits in vendor/JobSpy (or checks out a specific Git tag/commit via -Ref).
    3. Syncs any new Python dependencies via `uv sync`.
    4. Runs the automated JobSpy Contract Compatibility Test Suite (`pytest`).
    5. Optionally rolls back automatically (-AutoRollback) if contract verification fails.
    6. Prints a clear diff of newly added boards, parameters, or fields and writes -ResultJson.

.EXAMPLE
    .\scripts\update-jobspy.ps1
    Pulls latest `main` from https://github.com/speedyapply/JobSpy and verifies compatibility.

.EXAMPLE
    .\scripts\update-jobspy.ps1 -Ref v1.5.0
    Pins vendor/JobSpy to a specific tag or commit SHA and verifies compatibility.
#>
[CmdletBinding()]
param(
    [string]$Ref = "",
    [switch]$AutoRollback,
    [string]$ResultJson = ""
)

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
$VendorDir = Join-Path $RepoRoot "vendor\JobSpy"
$BackendDir = Join-Path $RepoRoot "backend"
$DataDir = Join-Path $RepoRoot "data"
if (-not $ResultJson) {
    if (-not (Test-Path $DataDir)) { New-Item -ItemType Directory -Path $DataDir | Out-Null }
    $ResultJson = Join-Path $DataDir "last_update_result.json"
}

$logLines = New-Object System.Collections.Generic.List[string]
function Add-Log([string]$msg, [string]$color = "White") {
    $logLines.Add($msg)
    Write-Host $msg -ForegroundColor $color
}

function Invoke-Native([string]$exe, [string[]]$argList) {
    # PowerShell 5.1 treats stderr from native tools (like git/uv) as terminating errors
    # when $ErrorActionPreference is "Stop". Switch to "Continue" and inspect $LASTEXITCODE.
    $prev = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $out = & $exe @argList 2>&1
        $code = $LASTEXITCODE
        $text = ($out | ForEach-Object { $_.ToString() }) -join "`n"
        return @{ Code = $code; Output = $text.Trim() }
    } finally {
        $ErrorActionPreference = $prev
    }
}

function Write-ResultJson($obj) {
    try {
        $dir = Split-Path -Parent $ResultJson
        if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }
        $json = $obj | ConvertTo-Json -Depth 6
        $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
        [System.IO.File]::WriteAllText($ResultJson, $json, $utf8NoBom)
    } catch {
        Write-Host "Warning: could not write ResultJson: $_" -ForegroundColor Yellow
    }
}

function Get-CapabilitySnapshot {
    $res = Invoke-Native "uv" @("run", "--directory", $BackendDir, "python", "-m", "app.jobspy_adapter.cli_report")
    if ($res.Code -ne 0 -or -not $res.Output) {
        return $null
    }
    try {
        return ($res.Output | ConvertFrom-Json)
    } catch {
        return $null
    }
}

$beforeCommit = $null
$afterCommit = $null
$beforeVersion = $null
$afterVersion = $null
$beforeSnap = $null

try {
    Add-Log "=== JobScan :: Upstream JobSpy Updater ===" "Cyan"

    if (-not (Test-Path (Join-Path $VendorDir ".git"))) {
        Add-Log "vendor/JobSpy not found. Cloning https://github.com/speedyapply/JobSpy.git ..." "Yellow"
        $cloneRes = Invoke-Native "git" @("clone", "https://github.com/speedyapply/JobSpy.git", $VendorDir)
        if ($cloneRes.Output) { $logLines.Add($cloneRes.Output) }
        if ($cloneRes.Code -ne 0) { throw "Failed to clone speedyapply/JobSpy: $($cloneRes.Output)" }
    }

    $dirtyRes = Invoke-Native "git" @("-C", $VendorDir, "status", "--porcelain")
    if ($dirtyRes.Output) {
        throw "vendor/JobSpy has uncommitted local changes. Keep vendor/JobSpy untouched so updates stay conflict-free."
    }

    $beforeCommit = (Invoke-Native "git" @("-C", $VendorDir, "rev-parse", "--short", "HEAD")).Output
    $beforeSnap = Get-CapabilitySnapshot
    if ($beforeSnap) { $beforeVersion = $beforeSnap.jobspy_version }

    Add-Log "Current JobSpy: v$beforeVersion ($beforeCommit)" "Gray"
    Add-Log "Fetching latest commits from origin..." "Cyan"
    $fetchRes = Invoke-Native "git" @("-C", $VendorDir, "fetch", "origin", "--tags")
    if ($fetchRes.Output) { $logLines.Add($fetchRes.Output) }
    if ($fetchRes.Code -ne 0) { throw "git fetch failed: $($fetchRes.Output)" }

    if ($Ref) {
        Add-Log "Checking out requested ref '$Ref'..." "Cyan"
        $coRes = Invoke-Native "git" @("-C", $VendorDir, "checkout", $Ref)
        if ($coRes.Output) { $logLines.Add($coRes.Output) }
        if ($coRes.Code -ne 0) { throw "git checkout '$Ref' failed: $($coRes.Output)" }
    } else {
        $branchRes = Invoke-Native "git" @("-C", $VendorDir, "rev-parse", "--abbrev-ref", "HEAD")
        if ($branchRes.Output -eq "HEAD") {
            $coMain = Invoke-Native "git" @("-C", $VendorDir, "checkout", "main")
            if ($coMain.Code -ne 0) { throw "git checkout main failed: $($coMain.Output)" }
        }
        $pullRes = Invoke-Native "git" @("-C", $VendorDir, "pull", "--ff-only", "origin", "main")
        if ($pullRes.Output) { Add-Log $pullRes.Output "Gray" }
        if ($pullRes.Code -ne 0) { throw "git pull --ff-only failed: $($pullRes.Output)" }
    }

    $afterCommit = (Invoke-Native "git" @("-C", $VendorDir, "rev-parse", "--short", "HEAD")).Output

    Add-Log "Syncing backend dependencies with uv..." "Cyan"
    $syncRes = Invoke-Native "uv" @("sync", "--project", $BackendDir)
    if ($syncRes.Output) { $logLines.Add($syncRes.Output) }
    $syncOk = ($syncRes.Code -eq 0)

    $testOk = $false
    if ($syncOk) {
        Add-Log "Running Frontend/Backend Contract Compatibility Tests..." "Cyan"
        $testRes = Invoke-Native "uv" @("run", "--directory", $BackendDir, "pytest", "-v")
        if ($testRes.Output) { Add-Log $testRes.Output "Gray" }
        $testOk = ($testRes.Code -eq 0)
    }

    if (-not $syncOk -or -not $testOk) {
        $reason = if (-not $syncOk) { "uv sync failed after pulling $afterCommit." } else { "Contract compatibility tests failed for $afterCommit." }
        Add-Log "CONTRACT CHECK FAILED: $reason" "Red"

        $rolledBack = $false
        if ($AutoRollback -and $beforeCommit -and $beforeCommit -ne $afterCommit) {
            Add-Log "AutoRollback enabled: reverting vendor/JobSpy back to $beforeCommit..." "Yellow"
            $null = Invoke-Native "git" @("-C", $VendorDir, "checkout", $beforeCommit)
            $null = Invoke-Native "uv" @("sync", "--project", $BackendDir)
            $rolledBack = $true
            $afterCommit = $beforeCommit
        }

        Write-ResultJson @{
            timestamp      = (Get-Date).ToUniversalTime().ToString("o")
            success        = $false
            rolled_back    = $rolledBack
            before_commit  = $beforeCommit
            after_commit   = $afterCommit
            before_version = $beforeVersion
            after_version  = $beforeVersion
            new_sites      = @()
            removed_sites  = @()
            new_params     = @()
            removed_params = @()
            new_fields     = @()
            message        = if ($rolledBack) { "$reason Automatically rolled back to $beforeCommit so your UI stays safe." } else { "$reason Roll back with: .\scripts\update-jobspy.ps1 -Ref $beforeCommit" }
            logs           = ($logLines -join "`n")
        }
        exit 1
    }

    $afterSnap = Get-CapabilitySnapshot
    if ($afterSnap) { $afterVersion = $afterSnap.jobspy_version }

    $newSites = @()
    $removedSites = @()
    $newParams = @()
    $removedParams = @()
    $newFields = @()

    if ($beforeSnap -and $afterSnap) {
        $newSites = @($afterSnap.sites | Where-Object { $beforeSnap.sites -notcontains $_ })
        $removedSites = @($beforeSnap.sites | Where-Object { $afterSnap.sites -notcontains $_ })
        $newParams = @($afterSnap.supported_params | Where-Object { $beforeSnap.supported_params -notcontains $_ })
        $removedParams = @($beforeSnap.supported_params | Where-Object { $afterSnap.supported_params -notcontains $_ })
        $newFields = @($afterSnap.job_post_fields | Where-Object { $beforeSnap.job_post_fields -notcontains $_ })
    }

    Add-Log "=== Update Complete & Verified ===" "Green"
    Add-Log "Commit:  $beforeCommit -> $afterCommit" "Green"
    Add-Log "Version: v$beforeVersion -> v$afterVersion" "Green"

    if ($beforeCommit -ne $afterCommit) {
        $commitsRes = Invoke-Native "git" @("-C", $VendorDir, "log", "--oneline", "$beforeCommit..$afterCommit")
        if ($commitsRes.Output) {
            Add-Log "Upstream commits pulled:" "Cyan"
            Add-Log $commitsRes.Output "Gray"
        }
    }

    if ($newSites.Count -gt 0)      { Add-Log "  + New job boards:     $($newSites -join ', ')" "Green" }
    if ($removedSites.Count -gt 0)  { Add-Log "  - Removed job boards: $($removedSites -join ', ')" "Yellow" }
    if ($newParams.Count -gt 0)     { Add-Log "  + New parameters:     $($newParams -join ', ')" "Green" }
    if ($removedParams.Count -gt 0) { Add-Log "  - Removed parameters: $($removedParams -join ', ')" "Yellow" }
    if ($newFields.Count -gt 0)     { Add-Log "  + New output fields:  $($newFields -join ', ')" "Green" }

    $summaryMsg = if ($beforeCommit -eq $afterCommit) {
        "Already on latest JobSpy v$afterVersion ($afterCommit). All contract tests passed."
    } else {
        "Updated JobSpy from v$beforeVersion ($beforeCommit) to v$afterVersion ($afterCommit). All contract tests passed."
    }

    Write-ResultJson @{
        timestamp      = (Get-Date).ToUniversalTime().ToString("o")
        success        = $true
        rolled_back    = $false
        before_commit  = $beforeCommit
        after_commit   = $afterCommit
        before_version = $beforeVersion
        after_version  = $afterVersion
        new_sites      = @($newSites)
        removed_sites  = @($removedSites)
        new_params     = @($newParams)
        removed_params = @($removedParams)
        new_fields     = @($newFields)
        message        = $summaryMsg
        logs           = ($logLines -join "`n")
    }
} catch {
    $errText = $_.Exception.Message
    Add-Log "ERROR: $errText" "Red"
    Write-ResultJson @{
        timestamp      = (Get-Date).ToUniversalTime().ToString("o")
        success        = $false
        rolled_back    = $false
        before_commit  = $beforeCommit
        after_commit   = $afterCommit
        before_version = $beforeVersion
        after_version  = $afterVersion
        new_sites      = @()
        removed_sites  = @()
        new_params     = @()
        removed_params = @()
        new_fields     = @()
        message        = $errText
        logs           = ($logLines -join "`n")
    }
    exit 1
}
