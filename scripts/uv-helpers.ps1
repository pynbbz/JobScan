<#
.SYNOPSIS
    Shared Windows / OneDrive-resilient helpers for native commands and `uv sync`.

.DESCRIPTION
    OneDrive on Windows routinely sets FILE_ATTRIBUTE_READONLY (0x1) and cloud
    placeholder attributes on directories inside synced folders (such as backend\.venv).
    Win32 RemoveDirectoryW rejects removing directories with FILE_ATTRIBUTE_READONLY,
    causing `uv sync` to fail with `Access is denied. (os error 5)` whenever a package
    (like python-jobspy) upgrades its .dist-info directory or dependencies.

    These helpers strip FILE_ATTRIBUTE_READONLY safely on PowerShell 5.1+ (preserving
    OneDrive extended attributes), wait briefly for exiting .venv processes, prefer
    UV_LINK_MODE=copy under OneDrive, and retry transient Windows file-lock errors.
#>

function Invoke-Native {
    param(
        [Parameter(Mandatory = $true)][string]$Exe,
        [string[]]$ArgList = @()
    )
    # PowerShell 5.1 treats stderr from native tools (like git/uv) as terminating errors
    # when $ErrorActionPreference is "Stop". Switch to "Continue" and inspect $LASTEXITCODE.
    $prev = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $out = & $Exe @ArgList 2>&1
        $code = $LASTEXITCODE
        $text = ($out | ForEach-Object { $_.ToString() }) -join "`n"
        return @{ Code = $code; Output = $text.Trim() }
    } finally {
        $ErrorActionPreference = $prev
    }
}

function Test-IsOneDrivePath {
    param([string]$TargetPath)
    if (-not $TargetPath) { return $false }
    try {
        $resolved = (Resolve-Path -LiteralPath $TargetPath -ErrorAction Stop).Path
    } catch {
        $resolved = $TargetPath
    }
    foreach ($envName in @("OneDrive", "OneDriveConsumer", "OneDriveCommercial")) {
        $od = [Environment]::GetEnvironmentVariable($envName)
        if ($od -and $resolved.StartsWith($od, [System.StringComparison]::OrdinalIgnoreCase)) {
            return $true
        }
    }
    if ($resolved -match '(?i)\\OneDrive(\s*-\s*[^\\]+)?\\') {
        return $true
    }
    return $false
}

function Clear-ReadOnlyAttributes {
    <#
    .SYNOPSIS
        Clears FILE_ATTRIBUTE_READONLY (0x1) on a directory and all its descendants.
        Uses [Enum]::ToObject so PowerShell 5.1 (.NET Framework 4.8) does not throw
        on extended OneDrive attributes (e.g. Pinned = 0x80000).
    #>
    param(
        [Parameter(Mandatory = $true)][string]$RootPath
    )
    if (-not $RootPath -or -not (Test-Path -LiteralPath $RootPath)) {
        return 0
    }

    $cleared = 0
    $roBit = 1 # FILE_ATTRIBUTE_READONLY

    try {
        $attr = [int][System.IO.File]::GetAttributes($RootPath)
        if (($attr -band $roBit) -ne 0) {
            $newAttr = [Enum]::ToObject([System.IO.FileAttributes], ($attr -band (-bnot $roBit)))
            [System.IO.File]::SetAttributes($RootPath, $newAttr)
            $cleared++
        }
    } catch {
        # Best effort on root
    }

    try {
        foreach ($entry in [System.IO.Directory]::EnumerateFileSystemEntries($RootPath, "*", [System.IO.SearchOption]::AllDirectories)) {
            try {
                $attr = [int][System.IO.File]::GetAttributes($entry)
                if (($attr -band $roBit) -ne 0) {
                    $newAttr = [Enum]::ToObject([System.IO.FileAttributes], ($attr -band (-bnot $roBit)))
                    [System.IO.File]::SetAttributes($entry, $newAttr)
                    $cleared++
                }
            } catch {
                # Ignore individual transient locks; retry loop handles if uv hits them
            }
        }
    } catch {
        # Fallback traversal if EnumerateFileSystemEntries hits an inaccessible node
        Get-ChildItem -LiteralPath $RootPath -Recurse -Force -ErrorAction SilentlyContinue | ForEach-Object {
            try {
                $attr = [int][System.IO.File]::GetAttributes($_.FullName)
                if (($attr -band $roBit) -ne 0) {
                    $newAttr = [Enum]::ToObject([System.IO.FileAttributes], ($attr -band (-bnot $roBit)))
                    [System.IO.File]::SetAttributes($_.FullName, $newAttr)
                    $cleared++
                }
            } catch {
                # Ignore
            }
        }
    }

    return $cleared
}

function Get-AncestorProcessIds {
    $ancestors = New-Object 'System.Collections.Generic.HashSet[int]'
    $null = $ancestors.Add($PID)
    try {
        $procs = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId -ErrorAction Stop
        $parentMap = @{}
        foreach ($p in $procs) {
            $parentMap[[int]$p.ProcessId] = [int]$p.ParentProcessId
        }
        $cur = $PID
        for ($i = 0; $i -lt 16; $i++) {
            if (-not $parentMap.ContainsKey($cur)) { break }
            $parentId = $parentMap[$cur]
            if ($parentId -le 0 -or $ancestors.Contains($parentId)) { break }
            $null = $ancestors.Add($parentId)
            $cur = $parentId
        }
    } catch {
        # Ignore if CIM is unavailable
    }
    return $ancestors
}

function Wait-VenvProcessesExit {
    <#
    .SYNOPSIS
        Waits briefly for any exiting Python processes running out of $VenvDir
        (excluding ancestors of the current script) so Windows releases DLL/file handles.
    #>
    param(
        [Parameter(Mandatory = $true)][string]$VenvDir,
        [int]$TimeoutSeconds = 5
    )
    if (-not (Test-Path -LiteralPath $VenvDir)) { return }
    try {
        $venvPrefix = ((Resolve-Path -LiteralPath $VenvDir -ErrorAction Stop).Path.TrimEnd("\")) + "\"
    } catch {
        return
    }

    $ancestors = Get-AncestorProcessIds
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)

    while ((Get-Date) -lt $deadline) {
        $running = @()
        try {
            $running = @(
                Get-CimInstance Win32_Process -Filter "Name LIKE 'python%'" -Property ProcessId, ExecutablePath -ErrorAction Stop |
                Where-Object {
                    $_.ExecutablePath -and
                    $_.ExecutablePath.StartsWith($venvPrefix, [System.StringComparison]::OrdinalIgnoreCase) -and
                    (-not $ancestors.Contains([int]$_.ProcessId))
                }
            )
        } catch {
            return
        }

        if ($running.Count -eq 0) {
            return
        }
        Start-Sleep -Milliseconds 250
    }
}

function Test-IsWindowsFsLockError {
    param([string]$OutputText)
    if (-not $OutputText) { return $false }
    return ($OutputText -match '(?i)(Access is denied|os error 5|os error 32|being used by another process|failed to remove (directory|file)|The directory is not empty)')
}

function Invoke-UvSyncSafe {
    <#
    .SYNOPSIS
        Runs `uv sync --project $BackendDir` safely on Windows & OneDrive:
        1. Waits briefly for exiting .venv Python processes to release handles.
        2. Strips FILE_ATTRIBUTE_READONLY from backend\.venv before syncing.
        3. Uses UV_LINK_MODE=copy automatically when inside OneDrive (if unset).
        4. Retries transient Windows/OneDrive file-lock or ReadOnly errors with backoff,
           and cleans stale locked .dist-info directories if needed on the final retry.
    #>
    param(
        [Parameter(Mandatory = $true)][string]$BackendDir,
        [string[]]$ExtraArgs = @(),
        [int]$MaxAttempts = 3,
        [scriptblock]$LogCallback = $null
    )

    $venvDir = Join-Path $BackendDir ".venv"
    $sitePackagesDir = Join-Path $venvDir "Lib\site-packages"
    $isOneDrive = Test-IsOneDrivePath -TargetPath $BackendDir

    $prevLinkMode = $env:UV_LINK_MODE
    $overrodeLinkMode = $false
    if ($isOneDrive -and -not $prevLinkMode) {
        $env:UV_LINK_MODE = "copy"
        $overrodeLinkMode = $true
    }

    try {
        Wait-VenvProcessesExit -VenvDir $venvDir -TimeoutSeconds 5

        $lastRes = @{ Code = 1; Output = "" }
        $syncArgs = @("sync", "--project", $BackendDir) + $ExtraArgs

        for ($attempt = 1; $attempt -le $MaxAttempts; $attempt++) {
            if (Test-Path -LiteralPath $venvDir) {
                $cleared = Clear-ReadOnlyAttributes -RootPath $venvDir
                if ($cleared -gt 0 -and $LogCallback -and $attempt -eq 1) {
                    & $LogCallback "Cleared ReadOnly attribute on $cleared item(s) in backend\.venv before sync." "Gray"
                }
            }

            $lastRes = Invoke-Native -Exe "uv" -ArgList $syncArgs
            if ($lastRes.Code -eq 0) {
                return $lastRes
            }

            $isLockErr = Test-IsWindowsFsLockError -OutputText $lastRes.Output
            if (-not $isLockErr -or $attempt -ge $MaxAttempts) {
                return $lastRes
            }

            if ($LogCallback) {
                & $LogCallback "uv sync hit a Windows/OneDrive file lock or ReadOnly attribute (attempt $attempt/$MaxAttempts); cleaning attributes and retrying..." "Yellow"
            }

            # If uv failed while removing a specific stale .dist-info path inside site-packages,
            # strip ReadOnly on that directory (and remove the stale dir on final retry).
            if ($lastRes.Output -match 'failed to remove (?:directory|file)\s+`([^`]+)`') {
                $stuckPath = $Matches[1]
                try {
                    $resolvedSite = if (Test-Path -LiteralPath $sitePackagesDir) {
                        (Resolve-Path -LiteralPath $sitePackagesDir).Path.TrimEnd("\") + "\"
                    } else { "" }

                    if ($resolvedSite -and $stuckPath.StartsWith($resolvedSite, [System.StringComparison]::OrdinalIgnoreCase)) {
                        $null = Clear-ReadOnlyAttributes -RootPath $stuckPath
                        $parent = Split-Path -Parent $stuckPath
                        if ($parent -and $parent.StartsWith($resolvedSite, [System.StringComparison]::OrdinalIgnoreCase)) {
                            $null = Clear-ReadOnlyAttributes -RootPath $parent
                        }

                        # On final retry, if it's inside a *.dist-info dir that uv was uninstalling,
                        # remove that stuck path so uv can cleanly finish replacing the package.
                        if ($attempt -eq ($MaxAttempts - 1) -and $stuckPath -match '(?i)\.dist-info(\\|$)') {
                            Start-Sleep -Milliseconds 500
                            if (Test-Path -LiteralPath $stuckPath) {
                                Remove-Item -LiteralPath $stuckPath -Recurse -Force -ErrorAction SilentlyContinue
                            }
                        }
                    }
                } catch {
                    # Ignore and let next retry proceed
                }
            }

            Start-Sleep -Seconds ($attempt * 2)
        }

        return $lastRes
    } finally {
        if ($overrodeLinkMode) {
            if ($null -eq $prevLinkMode) {
                Remove-Item Env:UV_LINK_MODE -ErrorAction SilentlyContinue
            } else {
                $env:UV_LINK_MODE = $prevLinkMode
            }
        }
    }
}
