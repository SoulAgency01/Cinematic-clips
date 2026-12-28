# Keyframe Drop Zone (`aura_hybrid_ltx/kaggle_dataset/keyframes/`)

Place clean, drift-free vertical `9:16` keyframes here **before** running `-UploadDataset` / `-PushKernel`.

## Checklist
- [ ] **SKIP drifted action keyframes `16687.png` and `16688.png`** (they contain Darius/Soren outfit drift that I2V models would animate literally).
- [ ] Verified clean reference candidates:
  - `16689.png` (Soren 70mm thermal ignition close-up)
  - `16675.png` (Sunlit Veridian Academy courtyard)
  - `16681.png` (Stormy midnight arched bridge courtyard)
  - `16682.png` (Clean reference plate, if present)
  - `16684.png` (Noble Crony turnaround + shock inset)
  - `16685.png` (Bruiser turnaround + shock inset)
- [ ] Add any future clean re-rolled episode frames or reaction insets, then enable the matching entries in `aura_hybrid_ltx/shot_manifest.json`.
- [ ] Do NOT commit `.png` / `.jpg` / `.wav` files here (gitignored by `.gitignore`).
