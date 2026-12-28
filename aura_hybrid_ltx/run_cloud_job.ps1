param(
  [switch]$DryRun,
  [switch]$UploadDataset,
  [switch]$PushKernel,
  [switch]$PollAndPull,
  [switch]$RemuxAudioOnly,
  [string]$VideoIn = "renders/aura_v_3d_test/hybrid_ltx_video.mp4",
  [string]$AudioIn = "renders/aura_v_3d_test/hybrid_ltx_master.wav",
  [string]$VideoOut = "renders/aura_v_3d_test/hybrid_ltx_final.mp4",
  [int]$PollSeconds = 60
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Set-Location $RepoRoot

$KaggleExe = ".\venv\Scripts\kaggle.exe"
$DsDir = "aura_hybrid_ltx/kaggle_dataset"
$WorkerDir = "aura_hybrid_ltx/kaggle_worker"
$OutDir = "aura_hybrid_ltx/cloud_outputs"

# Default to safe DryRun when no action switches are supplied
if (-not ($UploadDataset -or $PushKernel -or $PollAndPull -or $RemuxAudioOnly)) {
  $DryRun = $true
}

$Meta = Get-Content "$WorkerDir/kernel-metadata.json" -Raw | ConvertFrom-Json
$KernelId = $Meta.id
$DsId = ($Meta.dataset_sources | Select-Object -First 1)

if ($DryRun) {
  Write-Host "DRYRUN_OK=1"
  Write-Host "  DatasetDir=$DsDir -> $DsId"
  Write-Host "  WorkerDir=$WorkerDir -> $KernelId (accelerator=NvidiaTeslaT4, private=$($Meta.is_private))"
  Write-Host "  OutputDir=$OutDir"
  Write-Host "  Switches: -UploadDataset | -PushKernel | -PollAndPull | -RemuxAudioOnly"
  exit 0
}

if ($UploadDataset) {
  Write-Host "Uploading private Kaggle dataset ($DsId)..."
  & $KaggleExe datasets version -p $DsDir -m "update hybrid ltx inputs" --dir-mode zip
  if ($LASTEXITCODE -ne 0) {
    & $KaggleExe datasets create -p $DsDir --dir-mode zip
    if ($LASTEXITCODE -ne 0) { throw "Dataset upload failed." }
  }
}

if ($PushKernel) {
  Write-Host "Pushing headless Kaggle worker ($KernelId) on NvidiaTeslaT4..."
  & $KaggleExe kernels push -p $WorkerDir --accelerator NvidiaTeslaT4
  if ($LASTEXITCODE -ne 0) { throw "Kernel push failed." }
}

if ($PollAndPull) {
  New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
  while ($true) {
    $status = (& $KaggleExe kernels status $KernelId 2>&1) -join " "
    Write-Host "$(Get-Date -Format 'HH:mm:ss') $status"
    if ($status -match "complete") { break }
    if ($status -match "error|cancel") { throw "Kaggle kernel stopped: $status" }
    Start-Sleep -Seconds $PollSeconds
  }
  & $KaggleExe kernels output $KernelId -p $OutDir
  if ($LASTEXITCODE -ne 0) { throw "Kernel output pull failed." }
  Write-Host "OUTPUT_PULLED=$OutDir"
}

if ($RemuxAudioOnly) {
  if (-not (Test-Path $VideoIn)) { throw "Missing VideoIn: $VideoIn" }
  if (-not (Test-Path $AudioIn)) { throw "Missing AudioIn: $AudioIn" }
  & ffmpeg -y -v error -i $VideoIn -i $AudioIn `
    -af "loudnorm=I=-14:TP=-1.0:LRA=11" `
    -c:v copy -c:a aac -b:a 192k -ar 48000 -ac 2 -shortest `
    -movflags +faststart $VideoOut
  if ($LASTEXITCODE -ne 0) { throw "FFmpeg remux failed." }
  Write-Host "REMUX_DONE=$VideoOut"
}
