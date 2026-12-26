# Aura Cinema v3 Adapters — Cloud Mocap & Audio2Face-3D Bridge

Deterministic, zero-local-PyTorch TypeScript adapters bridging Colab T4 bakes (`colab/aura_mocap_audio2face.ipynb`) directly into Remotion + Three.js (`ActorRig` & `FaceDecalSystem`).

## Architecture & Zero-Local-PyTorch Policy

All heavy neural inference stays strictly off the local Remotion render workstation:

1. **Colab T4 (`colab/aura_mocap_audio2face.ipynb`)**:
   - **Pipeline A (Phone Video -> Mocap)**: Runs **GVHMR** or **ExMR** on a free 16 GB (15 GB usable) T4 GPU using `fp16` + chunked sliding windows (`120` frames, `16`-frame overlap, CPU offload between chunks), applies **explicit `3 cm` (`0.03m`) toe/heel/palm floor-contact clamping**, retargets SMPL-X joints to canonical Mixamo bone names (`mixamorigHips`..`mixamorigHead`, `mixamorigLeftArm`..`mixamorigRightLeg`), and exports `mocap_clips_30fps.zip` (`mocap_clip_manifest.json` + binary `.glb`).
   - **Pipeline B (Dialogue `.wav` -> Audio2Face-3D)**: Runs **`py_audio2face`** (or NVIDIA Audio2Face-3D NIM) at **`30 fps`**, extracting full **52 ARKit blendshapes + 7-channel `Audio2Emotion`** curves matching `Audio2FaceClip` (`../types/mocapAndFace.ts`) into `a2f_curves.zip`.

2. **Local Offline Remotion Playback (`aura_cinema_3d/v3/adapters/`)**:
   - `MocapBakeImporter.ts` — Pure deterministic `frame / fps` evaluator (`evaluateMocapManifestPose`) with `ScratchPool` quaternion SLERP (no per-frame `THREE.*` allocations) + boot-sole `y = 0` floor-contact enforcement + `validateMocapManifest`.
   - `Audio2FaceAdapter.ts` — Deterministic linear interpolation (`sampleAudio2FaceAtTime`) across `30 fps` frames with endpoint clamping + strict `parseAudio2FaceClip`.
   - `ARKitToFaceDecal.ts` — Maps 52 ARKit blendshape weights + `Audio2EmotionWeights` (`anger`, `disgust`, `fear`, `joy`, `neutral`, `sadness`, `surprise`) onto `FaceDecalSystem`'s `EyeMode`, `BrowMode`, `MouthCue`, `[gx, gy]` eye gaze, and `expressionIntensity`.

---

## Colab T4 Export Workflow

1. Open `colab/aura_mocap_audio2face.ipynb` in Google Colab (**Runtime -> Change runtime type -> T4 GPU**).
2. **Pipeline A**: Upload phone `.mp4`/`.mov` (and `SMPLX_NEUTRAL.npz`), run chunked inference, and download `mocap_clips_30fps.zip`. Unzip `mocap_clip_manifest.json` and `<clip>.glb` into your project folder (e.g. `aura_cinema_3d/projects/<id>/mocap/`).
3. **Pipeline B**: Upload dialogue `.wav` cues, run `py_audio2face` at `30 fps`, and download `a2f_curves.zip`. Unzip `<line_id>.a2f.json` into `aura_cinema_3d/projects/<id>/a2f/`.

---

## Offline Remotion Playback Example

```tsx
import React, {useMemo, useRef} from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import {ActorRig} from '../../engine/ActorRig';
import {CharacterDNA} from '../../engine/types/characterDNA';
import {
  createEmptyActorPose,
  evaluateMocapManifestPose,
  validateMocapManifest,
} from './MocapBakeImporter';
import {
  createEmptyAudio2FaceFrame,
  parseAudio2FaceClip,
  sampleAudio2FaceAtTime,
} from './Audio2FaceAdapter';
import {mapARKitToFaceDecal} from './ARKitToFaceDecal';

import rawMocapJson from '../../projects/demo/mocap/mocap_clip_manifest.json';
import rawA2fJson from '../../projects/demo/a2f/line_01.a2f.json';

export const MocapAndFaceActor: React.FC<{dna: CharacterDNA}> = ({dna}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const timeSec = frame / fps;

  // Validate once per mount; reuse pre-allocated buffers for zero-GC per-frame sampling
  const mocapClip = useMemo(() => validateMocapManifest(rawMocapJson), []);
  const a2fClip = useMemo(() => parseAudio2FaceClip(rawA2fJson), []);
  const poseBuf = useRef(createEmptyActorPose());
  const a2fBuf = useRef(createEmptyAudio2FaceFrame());

  const pose = evaluateMocapManifestPose(mocapClip, timeSec, 42, poseBuf.current);
  const a2fFrame = sampleAudio2FaceAtTime(a2fClip, timeSec, a2fBuf.current);
  const face = mapARKitToFaceDecal(a2fFrame.blendshapes, a2fFrame.emotion);

  return (
    <ActorRig
      dna={dna}
      position={[0, 0, 0]}
      rotationY={0}
      pose={pose}
      eye={face.eye}
      brow={face.brow}
      mouth={face.mouth}
      gaze={face.gaze}
    />
  );
};
```

---

## Exported API Summary

| Module | Exports | Purpose |
| --- | --- | --- |
| `MocapBakeImporter.ts` | `validateMocapManifest`, `evaluateMocapManifestPose`, `createEmptyActorPose` | Schema check + pure `ScratchPool`-backed SLERP pose sampling & `y = 0` foot-plant clamping |
| `Audio2FaceAdapter.ts` | `parseAudio2FaceClip`, `sampleAudio2FaceAtTime`, `createEmptyAudio2FaceFrame`, `AUDIO2EMOTION_KEYS` | Schema check + deterministic linear interpolation over 52 ARKit + 7 emotion channels |
| `ARKitToFaceDecal.ts` | `mapARKitToFaceDecal`, `FaceDecalMappingResult` | Bridges ARKit-52 + Audio2Emotion onto `EyeMode`, `BrowMode`, `MouthCue`, `gaze`, `expressionIntensity` |
