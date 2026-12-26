param(
  [ValidateSet("studio_laptop", "ultra_cinematic")]
  [string]$QualityProfile = "studio_laptop",
  [switch]$SkipBundle
)

$ErrorActionPreference = "Stop"

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
Push-Location $RepoRoot

try {
  $BundleDir = "remotion-tmp/w4b_bundle"
  $ChunkDirRel = "renders/aura_v_3d_test/wave4b_chunks"
  $ChunkDirAbs = Join-Path $RepoRoot "renders\aura_v_3d_test\wave4b_chunks"
  $MasterWavAbs = Join-Path $RepoRoot "renders\aura_v_3d_test\wave4b_master_20s.wav"
  $FinalOutRel = "renders/aura_v_3d_test/wave4b_premium_story_20s.mp4"
  $FinalOutAbs = Join-Path $RepoRoot "renders\aura_v_3d_test\wave4b_premium_story_20s.mp4"
  $TmpDir = Join-Path $RepoRoot "remotion-tmp"

  New-Item -ItemType Directory -Force -Path $ChunkDirAbs, $TmpDir | Out-Null

  if (-not (Test-Path $MasterWavAbs)) {
    throw "Missing mastered audio file: $MasterWavAbs"
  }

  $PropsFileRel = "remotion-tmp/w4b_props.json"
  $PropsFileAbs = Join-Path $TmpDir "w4b_props.json"
  $PropsPayload = @{
    qualityProfile = $QualityProfile
    muteAudio      = $true
  } | ConvertTo-Json -Compress
  $Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($PropsFileAbs, $PropsPayload, $Utf8NoBom)

  Write-Host "=== Wave 4B 2-Chunk Render: Wave4BPremiumStory20s ($QualityProfile) ===" -ForegroundColor Cyan

  if (-not $SkipBundle) {
    Write-Host "[1/4] Bundling src/index.ts -> $BundleDir..." -ForegroundColor Yellow
    & ".\node_modules\.bin\remotion.cmd" bundle src/index.ts --out-dir=$BundleDir
    if ($LASTEXITCODE -ne 0) {
      throw "Remotion bundle failed with exit code $LASTEXITCODE"
    }
  } else {
    if (-not (Test-Path (Join-Path $RepoRoot $BundleDir))) {
      throw "SkipBundle specified but bundle directory not found: $BundleDir"
    }
    Write-Host "[1/4] Reusing existing bundle at $BundleDir..." -ForegroundColor DarkGray
  }

  $Chunks = @(
    @{ Name = "chunk_01"; File = "chunk_01.mp4"; Frames = "0-299";   Log = "chunk_01.log" },
    @{ Name = "chunk_02"; File = "chunk_02.mp4"; Frames = "300-599"; Log = "chunk_02.log" }
  )

  $ErrorPattern = "X4000|GL_INVALID|GLSL.*error|ERROR:\s*0:\d+|THREE\.WebGLProgram:\s*Shader Error|Shader Error"

  for ($i = 0; $i -lt $Chunks.Count; $i++) {
    $c = $Chunks[$i]
    $StepNum = $i + 2
    $OutChunkRel = "$ChunkDirRel/$($c.File)"
    $OutChunkAbs = Join-Path $ChunkDirAbs $c.File
    $LogPathAbs = Join-Path $ChunkDirAbs $c.Log

    Write-Host "[$StepNum/4] Rendering $($c.Name) (--frames=$($c.Frames)) -> $OutChunkRel..." -ForegroundColor Yellow
    if (Test-Path $LogPathAbs) { Remove-Item $LogPathAbs -Force }

    $PrevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    $Sw = [System.Diagnostics.Stopwatch]::StartNew()
    & ".\node_modules\.bin\remotion.cmd" render $BundleDir Wave4BPremiumStory20s $OutChunkRel `
      --frames=$($c.Frames) `
      --gl=angle `
      --concurrency=1 `
      --offthreadvideo-cache-size-in-bytes=268435456 `
      --timeout=120000 `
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

    Write-Host ("  OK: {0} rendered in {1:F1}s with zero X4000/GLSL errors." -f $c.File, $Sw.Elapsed.TotalSeconds) -ForegroundColor Green
  }

  $ConcatListAbs = Join-Path $ChunkDirAbs "concat_list.txt"
  $ConcatContent = "file '$((Join-Path $ChunkDirAbs 'chunk_01.mp4').Replace('\','/'))'`nfile '$((Join-Path $ChunkDirAbs 'chunk_02.mp4').Replace('\','/'))'`n"
  [System.IO.File]::WriteAllText($ConcatListAbs, $ConcatContent, $Utf8NoBom)

  $StitchedAbs = Join-Path $ChunkDirAbs "stitched_muted.mp4"
  Write-Host "[4/4] Stitching chunks & muxing mastered audio -> $FinalOutRel..." -ForegroundColor Yellow
  & ffmpeg -y -v error -f concat -safe 0 -i $ConcatListAbs -c copy $StitchedAbs
  if ($LASTEXITCODE -ne 0) { throw "FFmpeg concat failed" }

  & ffmpeg -y -i $StitchedAbs -i $MasterWavAbs -c:v copy -c:a aac -b:a 192k -ar 48000 -ac 2 -shortest -movflags +faststart $FinalOutAbs
  if ($LASTEXITCODE -ne 0) { throw "FFmpeg audio mux failed" }

  Write-Host "Done! Final Wave 4B render ready: $FinalOutRel" -ForegroundColor Green
} finally {
  Pop-Location
}
