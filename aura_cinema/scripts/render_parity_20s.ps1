param(
  [string]$ProjectDir = "aura_cinema/projects/aura_v_20s",
  [double]$CropWatermark = 1.0,
  [switch]$SkipNormalize
)

$ErrorActionPreference = "Stop"

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
Push-Location $RepoRoot

try {
  $ProjPath = if ([System.IO.Path]::IsPathRooted($ProjectDir)) {
    $ProjectDir
  } else {
    Join-Path $RepoRoot $ProjectDir
  }

  $BlueprintPath = Join-Path $ProjPath "blueprint.json"
  if (-not (Test-Path $BlueprintPath)) {
    throw "Missing blueprint.json at: $BlueprintPath"
  }

  $Blueprint = Get-Content -Path $BlueprintPath -Raw -Encoding UTF8 | ConvertFrom-Json
  $ProjectId = if ($Blueprint.projectId) { [string]$Blueprint.projectId } else { Split-Path $ProjPath -Leaf }
  $DurationSec = if ($Blueprint.durationSec) { [double]$Blueprint.durationSec } else { 20.3 }
  $DurationStr = $DurationSec.ToString("0.###", [System.Globalization.CultureInfo]::InvariantCulture)
  $CropStr = $CropWatermark.ToString("0.###", [System.Globalization.CultureInfo]::InvariantCulture)

  Write-Host "=== AuraCinema Parity Render: $ProjectId ===" -ForegroundColor Cyan

  # 1. Run check_drops.py (skip re-normalizing if already done by caller)
  $PythonExe = Join-Path $RepoRoot "venv\Scripts\python.exe"
  if (-not (Test-Path $PythonExe)) { $PythonExe = "python" }
  $CheckDropsScript = Join-Path $RepoRoot "aura_cinema\scripts\check_drops.py"
  if (-not (Test-Path $CheckDropsScript)) {
    throw "Missing check_drops.py at: $CheckDropsScript"
  }
  if (-not $SkipNormalize) {
    Write-Host "[1/6] Running check_drops.py..." -ForegroundColor Yellow
    & $PythonExe $CheckDropsScript --project $ProjectDir --crop-watermark $CropStr --skip-ref-decode
    if ($LASTEXITCODE -ne 0) {
      throw "check_drops.py failed with exit code $LASTEXITCODE"
    }
  } else {
    Write-Host "[1/6] Skipping check_drops.py (already normalized & delogoed)..." -ForegroundColor DarkGray
  }

  # 2. Verify all required media drops exist (C01-C11.mp4, M01.png, line_01-line_06.wav)
  Write-Host "[2/6] Verifying required clips, keyframe, and voice lines..." -ForegroundColor Yellow
  $Missing = New-Object System.Collections.Generic.List[string]

  for ($i = 1; $i -le 11; $i++) {
    $id = ("C{0:D2}" -f $i)
    $p = Join-Path $ProjPath "shots_video\$id.mp4"
    if (-not (Test-Path $p)) { $Missing.Add("shots_video\$id.mp4") }
  }

  $M01Path = Join-Path $ProjPath "shots_keyframes\M01.png"
  if (-not (Test-Path $M01Path)) { $Missing.Add("shots_keyframes\M01.png") }

  for ($i = 1; $i -le 6; $i++) {
    $id = ("line_{0:D2}" -f $i)
    $p = Join-Path $ProjPath "voice_studio\$id.wav"
    if (-not (Test-Path $p)) {
      $alt1 = Join-Path $ProjPath "voice\$id.wav"
      $alt2 = Join-Path $ProjPath "audio\voice\$id.wav"
      if (-not (Test-Path $alt1) -and -not (Test-Path $alt2)) {
        $Missing.Add("voice_studio\$id.wav")
      }
    }
  }

  if ($Missing.Count -gt 0) {
    Write-Host "Missing required assets for ${ProjectId}:" -ForegroundColor Red
    foreach ($m in $Missing) {
      Write-Host "  - $m" -ForegroundColor Red
    }
    throw "Aborting render: $($Missing.Count) required asset(s) missing."
  }

  # 3. Master audio (20.3s)
  $MasterAudioScript = Join-Path $RepoRoot "aura_cinema\scripts\master_audio_20s.py"
  if (-not (Test-Path $MasterAudioScript)) {
    throw "Missing master_audio_20s.py at: $MasterAudioScript"
  }
  Write-Host "[3/6] Running master_audio_20s.py..." -ForegroundColor Yellow
  & $PythonExe $MasterAudioScript --project $ProjectDir
  if ($LASTEXITCODE -ne 0) {
    throw "master_audio_20s.py failed with exit code $LASTEXITCODE"
  }

  $MasterWav = Join-Path $ProjPath "audio\master_20s.wav"
  if (-not (Test-Path $MasterWav)) {
    throw "master_audio_20s.py did not produce expected file: $MasterWav"
  }

  # 4. Mirror assets into public/aura_cinema/<projectId>/ & build remotion-tmp/aura_cinema_props.json
  Write-Host "[4/6] Mirroring media into public/aura_cinema/$ProjectId/..." -ForegroundColor Yellow
  $PubBase = Join-Path $RepoRoot "public\aura_cinema\$ProjectId"
  $PubVideos = Join-Path $PubBase "shots_video"
  $PubKeyframes = Join-Path $PubBase "shots_keyframes"
  $PubAudio = Join-Path $PubBase "audio"
  $TmpDir = Join-Path $RepoRoot "remotion-tmp"
  $RenderDir = Join-Path $RepoRoot "renders\$ProjectId"

  New-Item -ItemType Directory -Force -Path $PubVideos, $PubKeyframes, $PubAudio, $TmpDir, $RenderDir | Out-Null

  $AvailableMedia = @{}

  Get-ChildItem -Path (Join-Path $ProjPath "shots_video") -Filter "*.mp4" | ForEach-Object {
    Copy-Item -Path $_.FullName -Destination (Join-Path $PubVideos $_.Name) -Force
    $clipId = [System.IO.Path]::GetFileNameWithoutExtension($_.Name)
    $AvailableMedia[$clipId] = "aura_cinema/$ProjectId/shots_video/$($_.Name)"
  }

  Copy-Item -Path $M01Path -Destination (Join-Path $PubKeyframes "M01.png") -Force
  $AvailableMedia["M01"] = "aura_cinema/$ProjectId/shots_keyframes/M01.png"

  Copy-Item -Path $MasterWav -Destination (Join-Path $PubAudio "master_20s.wav") -Force
  $AudioSrcRel = "aura_cinema/$ProjectId/audio/master_20s.wav"

  $PropsObj = [ordered]@{
    blueprint      = $Blueprint
    projectId      = $ProjectId
    availableMedia = $AvailableMedia
    audioSrc       = $AudioSrcRel
    showSafeArea   = $false
    muteAudio      = $false
  }

  $PropsJsonPath = Join-Path $TmpDir "aura_cinema_props.json"
  $PropsJson = $PropsObj | ConvertTo-Json -Depth 16
  $Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($PropsJsonPath, $PropsJson, $Utf8NoBom)

  # 5. Low-RAM Remotion render (strict 8 GB RAM settings)
  $OutVideo = "renders/$ProjectId/recreation_20s.mp4"
  Write-Host "[5/6] Rendering $OutVideo (low-RAM concurrency=1)..." -ForegroundColor Yellow
  npx remotion render src/index.ts AuraCinemaComposition $OutVideo --concurrency=1 --offthreadvideo-cache-size-in-bytes=268435456 --props=remotion-tmp/aura_cinema_props.json --overwrite
  if ($LASTEXITCODE -ne 0) {
    throw "Remotion render failed with exit code $LASTEXITCODE"
  }

  # 6. Optional side-by-side comparison & 6-frame parity sheet
  $RefCandidates = @(
    (Join-Path $ProjPath "ref\aura_v_ref.mp4"),
    (Join-Path $RepoRoot "ref\aura_v_ref.mp4")
  )
  $RefVideo = $RefCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1

  if ($RefVideo) {
    Write-Host "[6/6] Generating side_by_side_20s.mp4 & parity_sheet.png..." -ForegroundColor Yellow
    $RecAbs = Join-Path $RenderDir "recreation_20s.mp4"
    $SbsAbs = Join-Path $RenderDir "side_by_side_20s.mp4"
    $SheetAbs = Join-Path $RenderDir "parity_sheet.png"

    $FilterHstack = "[0:v]trim=0:$DurationStr,setpts=PTS-STARTPTS,scale=540:960:force_original_aspect_ratio=decrease,pad=540:960:(ow-iw)/2:(oh-ih)/2,fps=30,setsar=1[left];[1:v]trim=0:$DurationStr,setpts=PTS-STARTPTS,scale=540:960:force_original_aspect_ratio=decrease,pad=540:960:(ow-iw)/2:(oh-ih)/2,fps=30,setsar=1[right];[left][right]hstack=inputs=2[v]"
    ffmpeg -y -i $RefVideo -i $RecAbs -filter_complex $FilterHstack -map "[v]" -map "1:a?" -c:v libx264 -preset fast -crf 21 -c:a aac -b:a 192k -t $DurationStr $SbsAbs
    if ($LASTEXITCODE -ne 0) {
      throw "ffmpeg side-by-side generation failed with exit code $LASTEXITCODE"
    }

    $StepFps = (6.0 / $DurationSec).ToString("0.######", [System.Globalization.CultureInfo]::InvariantCulture)
    ffmpeg -y -i $SbsAbs -vf "fps=$StepFps,scale=720:-1,tile=3x2" -frames:v 1 $SheetAbs
    if ($LASTEXITCODE -ne 0) {
      throw "ffmpeg parity_sheet generation failed with exit code $LASTEXITCODE"
    }

    Write-Host "Done! Outputs:" -ForegroundColor Green
    Write-Host "  - $OutVideo"
    Write-Host "  - renders/$ProjectId/side_by_side_20s.mp4"
    Write-Host "  - renders/$ProjectId/parity_sheet.png"
  } else {
    Write-Host "[6/6] ref/aura_v_ref.mp4 not found; skipping side-by-side & parity sheet." -ForegroundColor DarkGray
    Write-Host "Done! Output: $OutVideo" -ForegroundColor Green
  }
} finally {
  Pop-Location
}
