param(
  [switch]$SkipBundle,
  [switch]$SkipExisting,
  [string]$Chunks = "",
  [switch]$RemuxAudioOnly
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..\..")).Path
Set-Location $RepoRoot

$BundleDir = "remotion-tmp/fz_ep1_bundle"
$ChunkDir = "remotion-tmp/fz_ep1_chunks"
$OutDir = "renders/aura_v_3d_test"
$MasterWav = "$OutDir/friction_zero_ep01_master_112s.wav"
$ConcatList = "$ChunkDir/concat_list.txt"
$StitchedMp4 = "$ChunkDir/_stitched_muted.mp4"
$FinalMp4 = "$OutDir/friction_zero_ep01_112s.mp4"

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
New-Item -ItemType Directory -Force -Path $ChunkDir | Out-Null

$AllRanges = @(
  @(0, 419),
  @(420, 839),
  @(840, 1259),
  @(1260, 1679),
  @(1680, 2099),
  @(2100, 2519),
  @(2520, 2939),
  @(2940, 3359)
)

if (-not $RemuxAudioOnly) {
  if (-not $SkipBundle) {
    Write-Host "Bundling FrictionZeroEp01 -> $BundleDir"
    & ".\node_modules\.bin\remotion.cmd" bundle src\index.ts --out-dir=$BundleDir *> "remotion-tmp/fz_ep1_bundle.log"
    if ($LASTEXITCODE -ne 0) {
      Get-Content "remotion-tmp/fz_ep1_bundle.log" -Tail 40
      throw "Bundle failed."
    }
  }

  $Selected = @()
  if ($Chunks.Trim().Length -gt 0) {
    $Selected = $Chunks.Split(",") | ForEach-Object { [int]$_.Trim() }
  } else {
    $Selected = 0..($AllRanges.Count - 1)
  }

  $TotalX4000 = 0
  $TotalGlsl = 0

  foreach ($idx in $Selected) {
    $r = $AllRanges[$idx]
    $sF = $r[0]
    $eF = $r[1]
    $chunkMp4 = "$ChunkDir/chunk_$idx.mp4"
    $chunkLog = "$ChunkDir/chunk_$idx.log"

    if ($SkipExisting -and (Test-Path $chunkMp4) -and ((Get-Item $chunkMp4).Length -gt 100000)) {
      Write-Host "CHUNK_$idx SKIP_EXISTING ($sF-$eF)"
      continue
    }

    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    Write-Host "CHUNK_$idx START ($sF-$eF)..."
    & ".\node_modules\.bin\remotion.cmd" render $BundleDir FrictionZeroEp01 $chunkMp4 `
      --frames="$sF-$eF" `
      --gl=angle `
      --concurrency=1 `
      --offthreadvideo-cache-size-in-bytes=268435456 `
      --timeout=120000 `
      --muted `
      --codec=h264 `
      --crf=18 `
      *> $chunkLog
    $sw.Stop()

    if ($LASTEXITCODE -ne 0) {
      Get-Content $chunkLog -Tail 40
      throw "Chunk $idx failed."
    }

    $txt = Get-Content $chunkLog -Raw
    $x4 = ([regex]::Matches($txt, "X4000")).Count
    $gw = ([regex]::Matches($txt, "WARNING: 0:")).Count
    $TotalX4000 += $x4
    $TotalGlsl += $gw
    $mb = [math]::Round((Get-Item $chunkMp4).Length / 1MB, 2)
    Write-Host "CHUNK_$idx DONE time=$($sw.Elapsed.ToString('mm\:ss')) size=${mb}MB X4000=$x4 GLSL=$gw"
  }

  Write-Host "FULL_X4000_COUNT=$TotalX4000 FULL_GLSL_WARN_COUNT=$TotalGlsl"
  if ($TotalX4000 -gt 0 -or $TotalGlsl -gt 0) {
    throw "Shader warning gate failed!"
  }

  $lines = 0..($AllRanges.Count - 1) | ForEach-Object { "file '$((Resolve-Path "$ChunkDir/chunk_$_.mp4").Path.Replace('\','/'))'" }
  Set-Content -Path $ConcatList -Value $lines -Encoding ASCII

  & ffmpeg -y -v error -f concat -safe 0 -i $ConcatList -c:v copy $StitchedMp4
  if ($LASTEXITCODE -ne 0) { throw "FFmpeg concat failed." }
}

if (-not (Test-Path $MasterWav)) {
  Write-Host "Building Ep01 audio master..."
  & ".\venv\Scripts\python.exe" "aura_cinema_3d\projects\friction_zero\ep01\build_ep01_audio.py"
  if ($LASTEXITCODE -ne 0) { throw "Audio build failed." }
}

if (-not (Test-Path $StitchedMp4)) {
  throw "Stitched muted MP4 missing at $StitchedMp4"
}

& ffmpeg -y -v error -i $StitchedMp4 -i $MasterWav `
  -c:v copy -c:a aac -b:a 192k -ar 48000 -ac 2 -shortest `
  -movflags +faststart $FinalMp4
if ($LASTEXITCODE -ne 0) { throw "FFmpeg mux failed." }

$finalMb = [math]::Round((Get-Item $FinalMp4).Length / 1MB, 2)
Write-Host "FZ_EP01_DONE file=$FinalMp4 size=${finalMb}MB"
