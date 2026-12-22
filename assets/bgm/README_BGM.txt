=== AURA ENGINE BGM DROP SLOT ===

To use your MORTALUME slow-walk phonk track (instead of the built-in royalty-free fallback):
1. Drop your audio file here as:
      assets/bgm/raw_mortalume.mp3   (or .wav)
2. Run the one-command PowerShell swapper:
      .\scripts\swap_bgm.ps1 -EpisodeDir episodes/aura_clip01_test
   (or customize timestamps: -Start "01:50" -End "02:15")

The swapper trims the heavy boss-aura slow-walk drop, normalizes to -14 LUFS,
auto-detects the exact bass-drop millisecond via beat_sync.py, re-mixes master.wav,
and prints the exact git + gh workflow commands to cloud-render!
