param(
  [ValidateSet("studio_laptop", "ultra_cinematic")]
  [string]$QualityProfile = "studio_laptop",
  [string]$CompositionId = "DemonKingDad152s",
  [switch]$SkipBundle
)

$ErrorActionPreference = "Stop"

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
Push-Location $RepoRoot

try {
  $BundleDir = "remotion-tmp/dkd_bundle"
  $ChunkDirRel = "renders/aura_v_3d_test/dkd_chunks"
  $ChunkDirAbs = Join-Path $RepoRoot "renders\aura_v_3d_test\dkd_chunks"
  $MasterWavAbs = Join-Path $RepoRoot "renders\aura_v_3d_test\dkd_master_152s.wav"
  $FinalOutRel = "renders/aura_v_3d_test/demon_king_dad_152s.mp4"
  $FinalOutAbs = Join-Path $RepoRoot "renders\aura_v_3d_test\demon_king_dad_152s.mp4"
  $TmpDir = Join-Path $RepoRoot "remotion-tmp"

  New-Item -ItemType Directory -Force -Path $ChunkDirAbs, $TmpDir | Out-Null

  if (-not (Test-Path $MasterWavAbs)) {
    throw "Missing mastered audio file: $MasterWavAbs (run build_recreation_audio.py first)"
  }

  $PropsFileRel = "remotion-tmp/dkd_props.json"
  $PropsFileAbs = Join-Path $TmpDir "dkd_props.json"
  $PropsPayload = @{
    qualityProfile = $QualityProfile
    muteAudio      = $true
  } | ConvertTo-Json -Compress
  $Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($PropsFileAbs, $PropsPayload, $Utf8NoBom)

  Write-Host "=== Demon King Dad 10-Chunk Render: $CompositionId ($QualityProfile, 4555 frames) ===" -ForegroundColor Cyan

  if (-not $SkipBundle) {
    Write-Host "[1/12] Bundling src/index.ts -> $BundleDir..." -ForegroundColor Yellow
    & ".\node_modules\.bin\remotion.cmd" bundle src/index.ts --out-dir=$BundleDir
    if ($LASTEXITCODE -ne 0) {
      throw "Remotion bundle failed with exit code $LASTEXITCODE"
    }
  } else {
    if (-not (Test-Path (Join-Path $RepoRoot $BundleDir))) {
      throw "SkipBundle specified but bundle directory not found: $BundleDir"
    }
    Write-Host "[1/12] Reusing existing bundle at $BundleDir..." -ForegroundColor DarkGray
  }

  $Chunks = @(
    @{ Name = "chunk_01"; File = "chunk_01.mp4"; Frames = "0-455";     Log = "chunk_01.log" },
    @{ Name = "chunk_02"; File = "chunk_02.mp4"; Frames = "456-911";   Log = "chunk_02.log" },
    @{ Name = "chunk_03"; File = "chunk_03.mp4"; Frames = "912-1367";  Log = "chunk_03.log" },
    @{ Name = "chunk_04"; File = "chunk_04.mp4"; Frames = "1368-1823"; Log = "chunk_04.log" },
    @{ Name = "chunk_05"; File = "chunk_05.mp4"; Frames = "1824-2279"; Log = "chunk_05.log" },
    @{ Name = "chunk_06"; File = "chunk_06.mp4"; Frames = "2280-2735"; Log = "chunk_06.log" },
    @{ Name = "chunk_07"; File = "chunk_07.mp4"; Frames = "2736-3191"; Log = "chunk_07.log" },
    @{ Name = "chunk_08"; File = "chunk_08.mp4"; Frames = "3192-3647"; Log = "chunk_08.log" },
    @{ Name = "chunk_09"; File = "chunk_09.mp4"; Frames = "3648-4103"; Log = "chunk_09.log" },
    @{ Name = "chunk_10"; File = "chunk_10.mp4"; Frames = "4104-4554"; Log = "chunk_10.log" }
  )

  $ErrorPattern = "X4000|GL_INVALID|GLSL.*error|ERROR:\s*0:\d+|THREE\.WebGLProgram:\s*Shader Error|Shader Error"
  $TotalSw = [System.Diagnostics.Stopwatch]::StartNew()
  $ConcatLines = @()

  for ($i = 0; $i -lt $Chunks.Count; $i++) {
    $c = $Chunks[$i]
    $StepNum = $i + 2
    $OutChunkRel = "$ChunkDirRel/$($c.File)"
    $OutChunkAbs = Join-Path $ChunkDirAbs $c.File
    $LogPathAbs = Join-Path $ChunkDirAbs $c.Log

    Write-Host "[$StepNum/12] Rendering $($c.Name) (--frames=$($c.Frames)) -> $OutChunkRel..." -ForegroundColor Yellow
    if (Test-Path $LogPathAbs) { Remove-Item $LogPathAbs -Force }

    $PrevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    $Sw = [System.Diagnostics.Stopwatch]::StartNew()
    & ".\node_modules\.bin\remotion.cmd" render $BundleDir $CompositionId $OutChunkRel `
      --frames=$($c.Frames) `
      --codec=h264 `
      --crf=14 `
      --pixel-format=yuv420p `
      --gl=angle `
      --concurrency=1 `
      --offthreadvideo-cache-size-in-bytes=268435456 `
      --timeout=180000 `
      --muted `
      --props=$PropsFileRel `
      --overwrite 2>&1 | Tee-Object -FilePath $LogPathAbs
    $RenderCode = $LASTEXITCODE
    $Sw.Stop()
    $ErrorActionPreference = $PrevEap

    if ($RenderCode -ne 0) {
      throw "$($c.Name) render failed with exit code $RenderCode"
    }
    if (-not (Test-Path $OutChunkAbs)) {
      throw "$($c.Name) output missing at $OutChunkAbs"
    }

    $ShaderHits = Select-String -Path $LogPathAbs -Pattern $ErrorPattern -AllMatches
    if ($ShaderHits) {
      $ShaderHits | ForEach-Object { Write-Host ("  Line {0}: {1}" -f $_.LineNumber, $_.Line) -ForegroundColor Red }
      throw "Aborting due to X4000 / GLSL shader errors in $($c.Name)."
    }

    $ElapsedSec = $Sw.Elapsed.TotalSeconds
    Write-Host ("  OK: {0} ({1}) rendered in {2:F2}s with zero X4000/GLSL errors." -f $c.File, $c.Frames, $ElapsedSec) -ForegroundColor Green
    $ConcatLines += ("file '{0}'" -f $OutChunkAbs.Replace('\', '/'))
  }

  $TotalSw.Stop()

  $ConcatListAbs = Join-Path $ChunkDirAbs "concat_list.txt"
  [System.IO.File]::WriteAllText($ConcatListAbs, (($ConcatLines -join "`n") + "`n"), $Utf8NoBom)

  $StitchedAbs = Join-Path $ChunkDirAbs "stitched_muted.mp4"
  Write-Host "[12/12] Concatenating 10 chunks & muxing mastered audio -> $FinalOutRel..." -ForegroundColor Yellow
  & ffmpeg -y -v error -f concat -safe 0 -i $ConcatListAbs -c copy $StitchedAbs
  if ($LASTEXITCODE -ne 0) { throw "FFmpeg concat failed with exit code $LASTEXITCODE" }

  & ffmpeg -y -i $StitchedAbs -i $MasterWavAbs -c:v copy -c:a aac -b:a 192k -ar 48000 -ac 2 -shortest -movflags +faststart $FinalOutAbs
  if ($LASTEXITCODE -ne 0) { throw "FFmpeg audio mux failed with exit code $LASTEXITCODE" }

  Write-Host ("Done! All 10 chunks rendered in {0:F1}s total. Final render: {1}" -f $TotalSw.Elapsed.TotalSeconds, $FinalOutRel) -ForegroundColor Green
} finally {
  Pop-Location
}
