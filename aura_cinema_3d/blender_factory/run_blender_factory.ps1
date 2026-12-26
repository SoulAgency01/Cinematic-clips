<#
.SYNOPSIS
    Headless 5-stage Blender character asset factory orchestrator for Aura Cinema 3D.

.DESCRIPTION
    Locates blender.exe (PATH, BLENDER_BIN/BLENDER_EXE, Program Files, LocalAppData, Scoop/Choco).
    If Blender CLI is not installed yet on this workstation, prints a helpful non-fatal
    diagnostic message and exits cleanly with code 0.
    When Blender CLI is present and -InputAsset is provided, chains stages 01 -> 05:
      01_import_normalize.py -> 02_prep_mesh.py -> 03_rig_skin.py -> 04_action_test.py -> 05_package_glb.py

.EXAMPLE
    .\run_blender_factory.ps1 -CheckOnly

.EXAMPLE
    .\run_blender_factory.ps1 -InputAsset .\raw\hero.fbx -CharacterName hero -Fps 30
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $false)]
    [string]$InputAsset = "",

    [Parameter(Mandatory = $false)]
    [string]$CharacterName = "",

    [Parameter(Mandatory = $false)]
    [string]$WorkDir = "",

    [Parameter(Mandatory = $false)]
    [string]$OutputGlb = "",

    [Parameter(Mandatory = $false)]
    [double]$TargetHeight = 1.85,

    [Parameter(Mandatory = $false)]
    [int]$Fps = 30,

    [Parameter(Mandatory = $false)]
    [ValidateSet("auto", "rigify", "mixamo")]
    [string]$SkeletonMode = "auto",

    [Parameter(Mandatory = $false)]
    [ValidateSet("auto", "draco", "none")]
    [string]$Compression = "auto",

    [Parameter(Mandatory = $false)]
    [ValidateSet("AUTO", "Z", "Y")]
    [string]$UpAxis = "AUTO",

    [Parameter(Mandatory = $false)]
    [ValidateSet("-Y", "+Y", "+X", "-X")]
    [string]$SourceFacing = "-Y",

    [Parameter(Mandatory = $false)]
    [string]$BlenderPath = "",

    [Parameter(Mandatory = $false)]
    [switch]$SkipPreviews,

    [Parameter(Mandatory = $false)]
    [switch]$CheckOnly
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$FactoryDir = Split-Path -Parent $MyInvocation.MyCommand.Path

function Find-BlenderExecutable {
    param([string]$ExplicitPath)

    if ($ExplicitPath -and (Test-Path -LiteralPath $ExplicitPath)) {
        return (Resolve-Path -LiteralPath $ExplicitPath).Path
    }

    foreach ($envName in @("BLENDER_BIN", "BLENDER_EXE")) {
        $envVal = [Environment]::GetEnvironmentVariable($envName)
        if ($envVal -and (Test-Path -LiteralPath $envVal)) {
            return (Resolve-Path -LiteralPath $envVal).Path
        }
    }

    foreach ($cmdName in @("blender.exe", "blender")) {
        $cmd = Get-Command $cmdName -ErrorAction SilentlyContinue
        if ($cmd -and $cmd.Source -and (Test-Path -LiteralPath $cmd.Source)) {
            return $cmd.Source
        }
    }

    $searchGlobs = @(
        "C:\Program Files\Blender Foundation\Blender*\blender.exe",
        "C:\Program Files (x86)\Blender Foundation\Blender*\blender.exe",
        "$env:LOCALAPPDATA\Programs\Blender Foundation\Blender*\blender.exe",
        "$env:USERPROFILE\scoop\apps\blender\current\blender.exe",
        "C:\ProgramData\chocolatey\bin\blender.exe"
    )

    $candidates = @()
    foreach ($glob in $searchGlobs) {
        $hits = Get-ChildItem -Path $glob -ErrorAction SilentlyContinue
        if ($hits) {
            $candidates += $hits
        }
    }

    if ($candidates.Count -gt 0) {
        $best = $candidates | Sort-Object -Property FullName -Descending | Select-Object -First 1
        return $best.FullName
    }

    return $null
}

function Invoke-BlenderStage {
    param(
        [string]$BlenderExe,
        [string]$StageLabel,
        [string]$ScriptName,
        [string[]]$ScriptArgs
    )

    $scriptPath = Join-Path $FactoryDir $ScriptName
    if (-not (Test-Path -LiteralPath $scriptPath)) {
        throw "Missing stage script: $scriptPath"
    }

    Write-Host ""
    Write-Host "=== [$StageLabel] Running $ScriptName ===" -ForegroundColor Cyan
    & $BlenderExe --background --python $scriptPath -- @ScriptArgs
    if ($LASTEXITCODE -ne 0) {
        throw "Stage '$StageLabel' ($ScriptName) failed with exit code $LASTEXITCODE."
    }
}

$blenderExe = Find-BlenderExecutable -ExplicitPath $BlenderPath

if (-not $blenderExe) {
    Write-Host ""
    Write-Host "[INFO] Blender CLI (blender.exe) is not installed or not on PATH yet on this machine." -ForegroundColor Yellow
    Write-Host "       Searched:" -ForegroundColor Yellow
    Write-Host "         - -BlenderPath / `$env:BLENDER_BIN / `$env:BLENDER_EXE" -ForegroundColor Gray
    Write-Host "         - PATH (blender / blender.exe)" -ForegroundColor Gray
    Write-Host "         - C:\Program Files\Blender Foundation\Blender*\blender.exe" -ForegroundColor Gray
    Write-Host "         - $env:LOCALAPPDATA\Programs\Blender Foundation\Blender*\blender.exe" -ForegroundColor Gray
    Write-Host ""
    Write-Host "       Install Blender 4.2+ LTS (https://www.blender.org/download/) or pass -BlenderPath 'C:\...\blender.exe'." -ForegroundColor Yellow
    Write-Host "       Exiting cleanly (non-fatal)." -ForegroundColor Green
    exit 0
}

Write-Host "[OK] Found Blender CLI -> $blenderExe" -ForegroundColor Green

if ($CheckOnly) {
    & $blenderExe --version
    exit 0
}

if (-not $InputAsset) {
    Write-Host "[INFO] No -InputAsset provided. Pass -InputAsset <file.glb|fbx|gltf|obj> to run stages 01 -> 05, or -CheckOnly to verify Blender." -ForegroundColor Yellow
    exit 0
}

if (-not (Test-Path -LiteralPath $InputAsset)) {
    Write-Error "Input asset file does not exist: $InputAsset"
    exit 1
}

$resolvedInput = (Resolve-Path -LiteralPath $InputAsset).Path
if (-not $CharacterName) {
    $CharacterName = [System.IO.Path]::GetFileNameWithoutExtension($resolvedInput)
}
if (-not $WorkDir) {
    $WorkDir = Join-Path $FactoryDir (Join-Path "_work" $CharacterName)
}
if (-not $OutputGlb) {
    $OutputGlb = Join-Path (Join-Path $FactoryDir "output") "$CharacterName.glb"
}

$null = New-Item -ItemType Directory -Force -Path $WorkDir
$null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $OutputGlb)

$blend01 = Join-Path $WorkDir "01_normalized.blend"
$blend02 = Join-Path $WorkDir "02_prepped.blend"
$blend03 = Join-Path $WorkDir "03_rigged.blend"
$blend04 = Join-Path $WorkDir "04_tested.blend"
$previewDir = Join-Path $WorkDir "qc_previews"
$reportJson = [System.IO.Path]::ChangeExtension($OutputGlb, ".qc.json")

Invoke-BlenderStage -BlenderExe $blenderExe -StageLabel "Stage 01" -ScriptName "01_import_normalize.py" -ScriptArgs @(
    "--input", $resolvedInput,
    "--output", $blend01,
    "--target-height", $TargetHeight.ToString([System.Globalization.CultureInfo]::InvariantCulture),
    "--up-axis", $UpAxis,
    "--source-facing", $SourceFacing,
    "--fps", $Fps.ToString()
)

Invoke-BlenderStage -BlenderExe $blenderExe -StageLabel "Stage 02" -ScriptName "02_prep_mesh.py" -ScriptArgs @(
    "--input", $blend01,
    "--output", $blend02
)

Invoke-BlenderStage -BlenderExe $blenderExe -StageLabel "Stage 03" -ScriptName "03_rig_skin.py" -ScriptArgs @(
    "--input", $blend02,
    "--output", $blend03,
    "--skeleton-mode", $SkeletonMode
)

$stage04Args = @(
    "--input", $blend03,
    "--output", $blend04,
    "--preview-dir", $previewDir,
    "--fps", $Fps.ToString()
)
if ($SkipPreviews) {
    $stage04Args += "--skip-renders"
}
Invoke-BlenderStage -BlenderExe $blenderExe -StageLabel "Stage 04" -ScriptName "04_action_test.py" -ScriptArgs $stage04Args

Invoke-BlenderStage -BlenderExe $blenderExe -StageLabel "Stage 05" -ScriptName "05_package_glb.py" -ScriptArgs @(
    "--input", $blend04,
    "--output", $OutputGlb,
    "--compression", $Compression,
    "--report-json", $reportJson
)

Write-Host ""
Write-Host "[SUCCESS] Pipeline finished cleanly!" -ForegroundColor Green
Write-Host "  GLB Output : $OutputGlb"
Write-Host "  QC Report  : $reportJson"
Write-Host "  QC Stills  : $previewDir"
