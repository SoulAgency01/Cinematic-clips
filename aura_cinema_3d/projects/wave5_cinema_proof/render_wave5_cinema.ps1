param(
  [switch]$SkipBundle
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..")).Path
Set-Location $RepoRoot

$BundleDir = "remotion-tmp/w5_bundle"
$OutDir = "renders/aura_v_3d_test"
$MutedMp4 = "$OutDir/_wave5_muted.mp4"
$MasterWav = "$OutDir/wave5_cinema_master_12s.wav"
$FinalMp4 = "$OutDir/wave5_cinema_proof_12s.mp4"
$LogFile = "$OutDir/wave5_render.log"

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
New-Item -ItemType Directory -Force -Path "remotion-tmp" | Out-Null

if (-not (Test-Path $MasterWav)) {
  Write-Host "Building Wave 5 audio master..."
  & ".\venv\Scripts\python.exe" "aura_cinema_3d\projects\wave5_cinema_proof\build_wave5_audio.py"
  if ($LASTEXITCODE -ne 0) { throw "Audio build failed." }
}

if (-not $SkipBundle) {
  Write-Host "Bundling Remotion composition into $BundleDir..."
  & ".\node_modules\.bin\remotion.cmd" bundle src\index.ts --out-dir=$BundleDir
  if ($LASTEXITCODE -ne 0) { throw "Remotion bundle failed." }
}

Write-Host "Rendering Wave5CinemaProof12s (360f, --gl=angle --concurrency=1)..."
& ".\node_modules\.bin\remotion.cmd" render $BundleDir Wave5CinemaProof12s $MutedMp4 `
  --gl=angle `
  --concurrency=1 `
  --offthreadvideo-cache-size-in-bytes=268435456 `
  --timeout=120000 `
  --muted `
  --codec=h264 `
  --crf=18 `
  2>&1 | Tee-Object -FilePath $LogFile

if ($LASTEXITCODE -ne 0) { throw "Remotion render failed." }

$LogText = Get-Content -Path $LogFile -Raw
$X4000Count = ([regex]::Matches($LogText, "X4000")).Count
$GlslWarnCount = ([regex]::Matches($LogText, "WARNING: 0:")).Count
Write-Host "FULL_X4000_COUNT=$X4000Count FULL_GLSL_WARN_COUNT=$GlslWarnCount"

Write-Host "Muxing audio -> $FinalMp4..."
& ffmpeg -y -i $MutedMp4 -i $MasterWav `
  -c:v copy -c:a aac -b:a 192k -ar 48000 -ac 2 -shortest `
  -movflags +faststart $FinalMp4
if ($LASTEXITCODE -ne 0) { throw "FFmpeg mux failed." }

Remove-Item -Force $MutedMp4 -ErrorAction SilentlyContinue
Write-Host "WAVE5_RENDER_DONE file=$FinalMp4"
