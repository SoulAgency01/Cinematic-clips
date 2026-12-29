import React from 'react';
import {
  AbsoluteFill,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import {CinematicLetterbox} from '../../aura_cinema_3d/hud/CinematicLetterbox';
import {EDITING_TOKENS} from '../editing/editingTokens';
import type {
  HybridEditManifest,
  HybridEditSlot,
} from '../editing/editManifestSchema';
import {KineticTitleAndExploitHud} from './components/KineticTitleAndExploitHud';
import {WordPopCaptionLayer} from './components/WordPopCaptionLayer';
import {
  GlobalRhythmOverlays,
  RhythmMotionWrapper,
  SplitEyeWitnessCut,
  SubtleMotionBackdrop,
} from './components/BeatCutAndRhythmFX';
import {
  CountdownGaugeOverlay,
  SoulFramesBrandCard,
} from './components/CountdownAndBrandCard';
import {AudioMixLayer} from './components/AudioMixLayer';

export type {HybridEditManifest, HybridEditSlot};

export const DEFAULT_HYBRID_EDIT_MANIFEST: HybridEditManifest = {
  projectId: 'aura_hybrid_template',
  episodeTitle: 'Aura Hybrid Studio v1.0',
  targetMode: 'smoke_test',
  fps: 30,
  width: 1080,
  height: 1920,
  durationFrames: 360,
  letterboxAmount: 0.14,
  slots: [
    {
      id: 'slot_01_intro',
      kind: 'title_sting',
      startFrame: 0,
      durationFrames: 60,
      eyebrow: 'SOUL FRAMES STUDIO',
      label: 'AURA HYBRID',
      subtitle: 'Pure 2D Editing Template',
      accentHex: EDITING_TOKENS.colors.soren.primary,
    },
    {
      id: 'slot_02_clip',
      kind: 'ltx_clip',
      startFrame: 60,
      durationFrames: 180,
      label: 'CLOUD LTX-2.5 HD SLOT',
      accentHex: EDITING_TOKENS.colors.soren.primary,
      zoomPunch: 0.08,
    },
    {
      id: 'slot_03_end',
      kind: 'end_card',
      startFrame: 240,
      durationFrames: 120,
      eyebrow: 'SOUL FRAMES STUDIO',
      label: 'TEMPLATE READY',
      subtitle: 'Supply manifest.json & LTX clips',
      accentHex: EDITING_TOKENS.colors.darius.primary,
    },
  ],
  equations: [
    {
      id: 'eq_default',
      startFrame: 90,
      endFrame: 170,
      title: 'FIRST LAW',
      formula: 'μ = 0.00',
      accentHex: EDITING_TOKENS.colors.soren.primary,
    },
  ],
  captions: [],
  audio: {
    silenceDrops: [{id: 'sd_default', startSec: 7.5, durationSec: 0.22}],
  },
};

const PlaceholderSlate: React.FC<{
  kindLabel: string;
  label: string;
  accentHex: string;
  subtitle?: string;
}> = ({kindLabel, label, accentHex, subtitle}) => (
  <AbsoluteFill>
    <SubtleMotionBackdrop accentHex={accentHex} speedLines />
    <AbsoluteFill
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        paddingTop: 220,
        paddingBottom: 380,
        paddingLeft: EDITING_TOKENS.safeAreas.titleSafe.left,
        paddingRight: EDITING_TOKENS.safeAreas.titleSafe.right,
        textAlign: 'center',
      }}
    >
      <div
        style={{
          padding: '7px 18px',
          borderRadius: 999,
          border: `1.5px solid ${accentHex}`,
          backgroundColor: 'rgba(6, 12, 22, 0.72)',
          color: accentHex,
          fontFamily: EDITING_TOKENS.typography.mono,
          fontSize: 17,
          fontWeight: 800,
          letterSpacing: 2.6,
          textTransform: 'uppercase',
        }}
      >
        {kindLabel}
      </div>
      <div
        style={{
          fontFamily: EDITING_TOKENS.typography.display,
          fontSize: 48,
          fontWeight: 800,
          color: EDITING_TOKENS.colors.ink.white,
          marginTop: 22,
          lineHeight: 1.12,
          textShadow: `0 8px 28px rgba(0,0,0,0.85), 0 0 22px ${accentHex}44`,
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontFamily: EDITING_TOKENS.typography.mono,
          fontSize: 19,
          color: EDITING_TOKENS.colors.ink.muted,
          marginTop: 14,
          letterSpacing: 0.8,
        }}
      >
        {subtitle ?? 'Drop media asset & set assetReady: true'}
      </div>
    </AbsoluteFill>
  </AbsoluteFill>
);

const SlotContent: React.FC<{slot: HybridEditSlot}> = ({slot}) => {
  const localFrame = useCurrentFrame();
  const accent = slot.accentHex ?? EDITING_TOKENS.colors.soren.primary;

  if (slot.kind === 'title_sting') {
    return (
      <SoulFramesBrandCard
        mode="intro"
        eyebrow={slot.eyebrow}
        title={slot.label ?? 'SOUL FRAMES'}
        subtitle={slot.subtitle}
        accentHex={accent}
      />
    );
  }

  if (slot.kind === 'end_card') {
    return (
      <SoulFramesBrandCard
        mode="end_card"
        eyebrow={slot.eyebrow}
        title={slot.label ?? 'TO BE CONTINUED'}
        subtitle={slot.subtitle}
        ctaText={slot.ctaText}
        accentHex={accent}
      />
    );
  }

  if (slot.kind === 'split_eye_cut') {
    return (
      <SplitEyeWitnessCut
        durationFrames={slot.durationFrames}
        topActor={slot.splitTopActor}
        bottomActor={slot.splitBottomActor}
        label={slot.splitLabel ?? slot.label}
        accentHex={accent}
      />
    );
  }

  if (!slot.assetReady || !slot.src) {
    const kindLabel =
      slot.kind === 'ltx_clip'
        ? 'CLOUD LTX-2.5 SLOT'
        : slot.kind === 'reaction_inset'
          ? 'REACTION INSET SLOT'
          : 'ZERO-GPU KEN BURNS SLATE';
    return (
      <PlaceholderSlate
        kindLabel={kindLabel}
        label={slot.label ?? slot.id.toUpperCase()}
        accentHex={accent}
        subtitle={slot.subtitle}
      />
    );
  }

  if (slot.kind === 'ltx_clip') {
    const trimBefore = slot.inFrame ?? 0;
    const trimAfter = slot.outFrame;
    const rate = typeof slot.playbackRate === 'number' ? slot.playbackRate : 1;
    return (
      <OffthreadVideo
        src={staticFile(slot.src)}
        trimBefore={trimBefore > 0 ? trimBefore : undefined}
        trimAfter={trimAfter !== undefined ? trimAfter : undefined}
        playbackRate={rate}
        muted={slot.muted ?? true}
        volume={slot.muted ? 0 : slot.volume ?? 1}
        style={{width: '100%', height: '100%', objectFit: slot.fit ?? 'cover'}}
      />
    );
  }

  if (slot.kind === 'reaction_inset') {
    return (
      <AbsoluteFill
        style={{
          display: 'flex',
          flexDirection: 'row',
          gap: 10,
          padding: 18,
          backgroundColor: EDITING_TOKENS.colors.ink.void,
        }}
      >
        <div style={{flex: 1, overflow: 'hidden', borderRadius: 12, border: `3px solid ${accent}`}}>
          <Img src={staticFile(slot.src)} style={{width: '100%', height: '100%', objectFit: 'cover'}} />
        </div>
        {slot.secondarySrc && (
          <div
            style={{
              flex: 1,
              overflow: 'hidden',
              borderRadius: 12,
              border: `3px solid ${EDITING_TOKENS.colors.darius.secondary}`,
            }}
          >
            <Img
              src={staticFile(slot.secondarySrc)}
              style={{width: '100%', height: '100%', objectFit: 'cover'}}
            />
          </div>
        )}
      </AbsoluteFill>
    );
  }

  // still_ken_burns
  const sc = interpolate(localFrame, [0, Math.max(1, slot.durationFrames)], [slot.fromScale ?? 1.0, slot.toScale ?? 1.14], {
    easing: EDITING_TOKENS.motion.easing.outExpo,
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const tx = interpolate(localFrame, [0, Math.max(1, slot.durationFrames)], slot.panX ?? [0, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const ty = interpolate(localFrame, [0, Math.max(1, slot.durationFrames)], slot.panY ?? [12, -16], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  return (
    <AbsoluteFill style={{overflow: 'hidden', backgroundColor: EDITING_TOKENS.colors.ink.void}}>
      {slot.blurBackdrop && (
        <Img
          src={staticFile(slot.src)}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            filter: 'blur(26px) brightness(0.45)',
            transform: 'scale(1.12)',
          }}
        />
      )}
      <Img
        src={staticFile(slot.src)}
        style={{
          width: '100%',
          height: '100%',
          objectFit: slot.fit ?? 'cover',
          transform: `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${sc.toFixed(4)})`,
        }}
      />
    </AbsoluteFill>
  );
};

export interface HybridLtxTemplateProps {
  manifest?: HybridEditManifest;
  muteAudio?: boolean;
}

/**
 * Pure ZERO-GPU 2D Remotion Smart Hybrid Compositor (no 3D canvas or WebGL actors).
 * Dynamic duration driven directly by manifest.durationFrames (>= 01:40 / >= 3,000f episodes supported).
 */
export const HybridLtxTemplate: React.FC<HybridLtxTemplateProps> = ({
  manifest = DEFAULT_HYBRID_EDIT_MANIFEST,
  muteAudio = false,
}) => {
  // Synthesize legacy per-slot starGlint/inkImpact cues if not declared globally
  const legacyGlints = manifest.slots
    .filter((s) => s.starGlint)
    .map((s) => ({
      id: `slot_glint_${s.id}`,
      startFrame: Math.max(s.startFrame, s.startFrame + s.durationFrames - 6),
      durationFrames: 4,
      center: [0.5, 0.46] as [number, number],
      accentHex: s.accentHex ?? EDITING_TOKENS.colors.soren.primary,
      seed: s.startFrame + 17,
    }));

  const legacyFlashes = manifest.slots
    .filter((s) => s.inkImpact)
    .map((s) => ({
      id: `slot_flash_${s.id}`,
      frame: Math.max(s.startFrame, s.startFrame + s.durationFrames - 2),
      durationFrames: 2,
      style: (s.impactStyle && s.impactStyle !== 'none'
        ? s.impactStyle
        : 'electric_cyan_void') as 'crimson_ink' | 'electric_cyan_void',
      accentHex: s.accentHex,
    }));

  return (
    <AbsoluteFill style={{backgroundColor: EDITING_TOKENS.colors.ink.void}}>
      <AudioMixLayer audio={manifest.audio} muteAudio={muteAudio} />

      {manifest.slots.map((slot) => (
        <Sequence key={slot.id} from={slot.startFrame} durationInFrames={slot.durationFrames}>
          <RhythmMotionWrapper
            durationFrames={slot.durationFrames}
            zoomPunch={slot.zoomPunch}
            whipIn={slot.whipIn}
            shakeTrauma={slot.cameraShakeTrauma}
            seed={slot.startFrame + 13}
          >
            <SlotContent slot={slot} />
          </RhythmMotionWrapper>
        </Sequence>
      ))}

      <KineticTitleAndExploitHud
        equations={manifest.equations ?? []}
        techniqueCards={manifest.techniqueCards ?? []}
      />

      <CountdownGaugeOverlay counters={manifest.counters ?? []} />

      <WordPopCaptionLayer words={manifest.captions ?? []} />

      <GlobalRhythmOverlays
        starGlints={[...legacyGlints, ...(manifest.starGlints ?? [])]}
        impactFlashes={[...legacyFlashes, ...(manifest.impactFlashes ?? [])]}
      />

      <CinematicLetterbox amount={manifest.letterboxAmount ?? 0.14} />
    </AbsoluteFill>
  );
};
