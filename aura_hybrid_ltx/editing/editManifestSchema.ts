import type {TechniqueCardCue} from '../../aura_cinema_3d/v3/types/spacingAndStory';
import type {SplitEyePanelSpec} from '../../aura_cinema_3d/v4/story/SplitEyeCutOverlay';

/**
 * Aura Hybrid Studio — Strict Declarative Edit Manifest Schema & Validator.
 * Supports both short smoke tests (targetMode: 'smoke_test') and full >= 01:40
 * (3,000+ frame) episodes (targetMode: 'episode').
 */

export type EditTargetMode = 'smoke_test' | 'test' | 'episode';

export type HybridSlotKind =
  | 'ltx_clip'
  | 'still_ken_burns'
  | 'reaction_inset'
  | 'split_eye_cut'
  | 'title_sting'
  | 'end_card';

export type ImpactFlashStyle = 'none' | 'crimson_ink' | 'electric_cyan_void';

export interface SpeedRampKeyframe {
  /** Normalized progress within slot [0..1]. */
  at: number;
  rate: number;
}

export interface HybridEditSlot {
  id: string;
  kind: HybridSlotKind;
  startFrame: number;
  durationFrames: number;
  /** Optional relative path under public/ (renders styled slate when missing or assetReady is false). */
  src?: string;
  secondarySrc?: string;
  assetReady?: boolean;
  /** Clip trimming for ltx_clip (in frames of source clip). */
  inFrame?: number;
  outFrame?: number;
  /** Optional speed ramp keyframes for ltx_clip. */
  playbackRate?: number | SpeedRampKeyframe[];
  /** Punch-in zoom impulse at slot start (0..0.25). */
  zoomPunch?: number;
  muted?: boolean;
  volume?: number;
  fit?: 'cover' | 'contain';
  /** Ken Burns controls for still_ken_burns. */
  fromScale?: number;
  toScale?: number;
  panX?: [number, number];
  panY?: [number, number];
  blurBackdrop?: boolean;
  /** Split-eye witness cut configuration (3-beat 0.45–0.65s rhythm). */
  splitTopActor?: SplitEyePanelSpec;
  splitBottomActor?: SplitEyePanelSpec;
  splitLabel?: string;
  /** Branded title/end card fields. */
  eyebrow?: string;
  label?: string;
  subtitle?: string;
  ctaText?: string;
  accentHex?: string;
  /** Optional clip source provenance for hybrid + Flow/Kling rescue consistency guard. */
  sourceType?: 'ltx_kaggle' | 'rescue_flow' | 'rescue_kling' | 'still_zero_gpu';
  /** Defaults true for rescue_flow / rescue_kling so external AI voices never break VoiceDNA. */
  muteSourceVoice?: boolean;
  /** Optional tiny clean zoom/crop percentage (0..12) to trim corner watermarks on rescue clips. */
  cropWatermarkPct?: number;
  /** Impact rhythm cues anchored near the end of this slot. */
  starGlint?: boolean;
  inkImpact?: boolean;
  impactStyle?: ImpactFlashStyle;
  cameraShakeTrauma?: number;
  whipIn?: boolean;
}

export interface EquationHudCue {
  id: string;
  startFrame: number;
  endFrame: number;
  title: string;
  formula: string;
  subnote?: string;
  accentHex: string;
  anchor?: 'top_center' | 'top_left' | 'top_right';
}

export interface ImpactFlashCue {
  id: string;
  frame: number;
  durationFrames?: number; // default 2 frames
  style: Exclude<ImpactFlashStyle, 'none'>;
  accentHex?: string;
}

export interface BlackStarGlintCue {
  id: string;
  startFrame: number;
  durationFrames?: number; // default 4 frames (~0.13s @ 30fps)
  center?: [number, number];
  accentHex?: string;
  seed?: number;
}

export interface CountdownCounterCue {
  id: string;
  startFrame: number;
  endFrame: number;
  label: string;
  fromValue: number;
  toValue: number;
  unit: string; // e.g. "G", "°C", "s"
  decimals?: number;
  accentHex: string;
  /** Optional milestone checkpoints (e.g. [10, 50, 100]). */
  milestones?: number[];
}

export interface CaptionWord {
  id?: string;
  word: string;
  startFrame: number;
  endFrame: number;
  speaker?: string;
  accentHex?: string;
  emphasis?: boolean;
}

export interface AudioStemCue {
  src: string;
  assetReady?: boolean;
  volume?: number;
  startFrame?: number;
  endFrame?: number;
  loop?: boolean;
}

export interface SilenceDropWindow {
  id: string;
  startSec: number;
  durationSec?: number; // default 0.22s
  reason?: string;
}

export interface HybridAudioTrack {
  /** Pre-mastered single track produced by finish_hybrid_edit.py (preferred for final render). */
  masterSrc?: string;
  masterReady?: boolean;
  dialogue?: AudioStemCue[];
  ltxSfx?: AudioStemCue[];
  bgm?: AudioStemCue;
  sfxCues?: AudioStemCue[];
  bgmDuckDb?: number; // default -16 dB under dialogue
  beatMarkersSec?: number[];
  silenceDrops?: SilenceDropWindow[];
}

export interface HybridEditManifest {
  projectId: string;
  episodeTitle: string;
  targetMode: EditTargetMode;
  fps: number;
  width: number;
  height: number;
  durationFrames: number;
  letterboxAmount?: number;
  showWatermark?: boolean;
  slots: HybridEditSlot[];
  equations: EquationHudCue[];
  techniqueCards?: TechniqueCardCue[];
  impactFlashes?: ImpactFlashCue[];
  starGlints?: BlackStarGlintCue[];
  counters?: CountdownCounterCue[];
  captions: CaptionWord[];
  audio?: HybridAudioTrack;
}

export interface ManifestValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

export const getSilenceDropSec = (drop: SilenceDropWindow): number => drop.durationSec ?? 0.22;

export function validateEditManifest(manifest: HybridEditManifest): ManifestValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!manifest.projectId || typeof manifest.projectId !== 'string') {
    errors.push('projectId is required');
  }
  if (!Number.isFinite(manifest.fps) || manifest.fps <= 0) {
    errors.push('fps must be a positive number');
  }
  if (manifest.width !== 1080 || manifest.height !== 1920) {
    warnings.push(`Non-9:16 dimensions (${manifest.width}x${manifest.height}); safe areas tuned for 1080x1920`);
  }
  if (!Number.isInteger(manifest.durationFrames) || manifest.durationFrames < 30) {
    errors.push('durationFrames must be an integer >= 30');
  }
  if (!Array.isArray(manifest.slots) || manifest.slots.length === 0) {
    errors.push('slots must contain at least one edit slot');
  }

  const slotIds = new Set<string>();
  const eventTimesSec: number[] = [];

  for (const slot of manifest.slots) {
    if (slotIds.has(slot.id)) {
      errors.push(`Duplicate slot id: ${slot.id}`);
    }
    slotIds.add(slot.id);
    if (!Number.isFinite(slot.startFrame) || slot.startFrame < 0) {
      errors.push(`Slot ${slot.id}: startFrame must be >= 0`);
    }
    if (!Number.isFinite(slot.durationFrames) || slot.durationFrames <= 0) {
      errors.push(`Slot ${slot.id}: durationFrames must be > 0`);
    }
    if (slot.startFrame + slot.durationFrames > manifest.durationFrames) {
      errors.push(`Slot ${slot.id} ends at ${slot.startFrame + slot.durationFrames} > durationFrames ${manifest.durationFrames}`);
    }
    if (slot.kind === 'ltx_clip' && slot.inFrame !== undefined && slot.outFrame !== undefined && slot.outFrame <= slot.inFrame) {
      errors.push(`Slot ${slot.id}: outFrame must be > inFrame`);
    }
    if (slot.kind === 'split_eye_cut' && (slot.durationFrames / manifest.fps < 0.35)) {
      warnings.push(`Slot ${slot.id}: split_eye_cut shorter than 0.35s may read too fast`);
    }
    eventTimesSec.push(slot.startFrame / manifest.fps);
  }

  for (const eq of manifest.equations ?? []) {
    if (eq.endFrame <= eq.startFrame) {
      errors.push(`Equation ${eq.id}: endFrame must be > startFrame`);
    }
    const durSec = (eq.endFrame - eq.startFrame) / manifest.fps;
    if (durSec < 0.4 || durSec > 3.5) {
      warnings.push(`Equation ${eq.id}: duration ${durSec.toFixed(2)}s outside snappy 0.8–1.2s target`);
    }
    eventTimesSec.push(eq.startFrame / manifest.fps);
  }

  for (const c of manifest.counters ?? []) {
    if (c.endFrame <= c.startFrame) {
      errors.push(`Counter ${c.id}: endFrame must be > startFrame`);
    }
    eventTimesSec.push(c.startFrame / manifest.fps);
  }

  for (const f of manifest.impactFlashes ?? []) {
    eventTimesSec.push(f.frame / manifest.fps);
  }
  for (const g of manifest.starGlints ?? []) {
    eventTimesSec.push(g.startFrame / manifest.fps);
  }
  for (const d of manifest.audio?.silenceDrops ?? []) {
    const dur = getSilenceDropSec(d);
    if (d.startSec < 0 || d.startSec + dur > manifest.durationFrames / manifest.fps) {
      errors.push(`Silence drop ${d.id} falls outside episode duration`);
    }
  }
  for (const w of manifest.captions ?? []) {
    if (!w.word.trim()) {
      errors.push(`Caption word missing text at frame ${w.startFrame}`);
    }
    if (w.endFrame <= w.startFrame) {
      errors.push(`Caption "${w.word}": endFrame must be > startFrame`);
    }
  }

  // Retention lint checks for full episodes (>= 100s / >= 3,000f @ 30fps)
  const totalSec = manifest.durationFrames / manifest.fps;
  if (manifest.targetMode === 'episode') {
    if (totalSec < 100) {
      warnings.push(`Episode duration ${totalSec.toFixed(1)}s is below the 100s (01:40) Triple-Hook target`);
    }
    const sortedEvents = Array.from(new Set(eventTimesSec)).sort((a, b) => a - b);
    const firstEvent = sortedEvents[0] ?? totalSec;
    if (firstEvent > 1.5) {
      errors.push(`Retention lint: first visual/hook event at ${firstEvent.toFixed(2)}s (> 1.5s limit)`);
    }
    const hasMidRehook = sortedEvents.some((t) => t >= 50 && t <= 62);
    if (totalSec >= 65 && !hasMidRehook) {
      errors.push('Retention lint: missing mid-clip re-hook event inside 50s–62s window');
    }
    const hasCliffhanger = sortedEvents.some((t) => t >= Math.max(0, totalSec - 5.0));
    if (!hasCliffhanger) {
      warnings.push('Retention lint: no cut/card event inside final 5.0s cliffhanger button');
    }
    for (let i = 1; i < sortedEvents.length; i++) {
      const gap = sortedEvents[i] - sortedEvents[i - 1];
      if (gap > 4.5) {
        warnings.push(`Retention lint: ${gap.toFixed(2)}s gap without pattern interrupt (${sortedEvents[i - 1].toFixed(1)}s -> ${sortedEvents[i].toFixed(1)}s)`);
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
  };
}
