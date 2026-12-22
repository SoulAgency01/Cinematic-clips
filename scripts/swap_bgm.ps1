param(
  [string]$EpisodeDir = "episodes/aura_clip01_test",
  [string]$Start = "01:50",
  [string]$End = "02:15"
)

$ErrorActionPreference = "Stop"
$Py = if (Test-Path ".\venv\Scripts\python.exe") { ".\venv\Scripts\python.exe" } else { "python" }

Write-Host "=== AURA ENGINE ONE-COMMAND BGM SWAPPER ===" -ForegroundColor Cyan
$RawCandidates = @("assets\bgm\raw_mortalume.mp3", "assets\bgm\raw_mortalume.wav", "assets\bgm\raw_mortalume.m4a")
$Found = $RawCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1

if ($Found) {
  Write-Host "[OK] Found user MORTALUME track: $Found" -ForegroundColor Green
  Write-Host "     Trimming heavy slow-walk boss drop ($Start -> $End)..."
} else {
  Write-Host "[INFO] No assets/bgm/raw_mortalume.mp3/.wav found — refreshing royalty-free Dark Phonk fallback." -ForegroundColor Yellow
}

& $Py scripts/prepare_bgm.py --start $Start --end $End
& $Py scripts/beat_sync.py $EpisodeDir
& $Py scripts/gen_audio.py $EpisodeDir

$MasterWav = Join-Path $EpisodeDir "audio\master.wav"
if (Test-Path $MasterWav) {
  Write-Host "`n[FFPROBE CHECK]" -ForegroundColor Cyan
  ffprobe -v error -show_entries stream=codec_name,sample_rate,channels:format=duration -of compact $MasterWav
}

Write-Host "`n=== NEXT COMMANDS TO RE-RENDER IN CLOUD ===" -ForegroundColor Cyan
Write-Host "git add assets/bgm/ public/assets/bgm/ $EpisodeDir/episode.json $EpisodeDir/beat_sync.json"
Write-Host "git commit -m `"chore(bgm): swap slow-walk boss phonk track for $EpisodeDir`""
Write-Host "git push origin main"
Write-Host "gh workflow run render.yml -f episode_dir=$EpisodeDir -f composition_id=AuraComposition"
