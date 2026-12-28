import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import {BlackStarGlintOverlay} from '../../aura_cinema_3d/v5_cinema/BlackStarGlintOverlay';
import {CinematicLetterbox} from '../../aura_cinema_3d/hud/CinematicLetterbox';

export type HybridSlotKind = 'cloud_mp4' | 'ken_burns_still' | 'reaction_inset' | 'title_card';

export interface HybridEditSlot {
  id: string;
  kind: HybridSlotKind;
  startFrame: number;
  durationFrames: number;
  /** Optional relative path under public/ (renders dark placeholder slate if absent or unset). */
  src?: string;
  /** Optional paired reaction inset image path under public/ (for kind === 'reaction_inset'). */
  secondarySrc?: string;
  /** Whether src exists locally (toggle true once pulled from Kaggle / placed in public/). */
  assetReady?: boolean;
  label?: string;
  accentHex?: string;
  fromScale?: number;
  toScale?: number;
  panY?: [number, number];
  starGlint?: boolean;
  inkImpact?: boolean;
}

export interface HybridEquationFlash {
  id: string;
  startFrame: number;
  endFrame: number;
  title: string;
  formula: string;
  accentHex: string;
}

export interface HybridWordPopCaption {
  id: string;
  startFrame: number;
  endFrame: number;
  speaker: string;
  text: string;
  accentHex: string;
}

export interface HybridEditManifest {
  projectId: string;
  fps: number;
  width: number;
  height: number;
  durationFrames: number;
  audioSrc?: string;
  audioReady?: boolean;
  silenceDropsFrames?: ReadonlyArray<readonly [number, number]>;
  letterboxAmount?: number;
  slots: HybridEditSlot[];
  equations: HybridEquationFlash[];
  captions: HybridWordPopCaption[];
}

export const DEFAULT_HYBRID_EDIT_MANIFEST: HybridEditManifest = {
  projectId: 'aura_hybrid_template',
  fps: 30,
  width: 1080,
  height: 1920,
  durationFrames: 900,
  silenceDropsFrames: [
    [178, 185], // 0.22s silence drop cue marker
    [806, 813],
  ],
  letterboxAmount: 0.22,
  slots: [
    {id: 'slot_01_still', kind: 'ken_burns_still', startFrame: 0, durationFrames: 150, label: 'OPENER STILL SLOT', accentHex: '#00F0FF'},
    {id: 'slot_02_cloud', kind: 'cloud_mp4', startFrame: 150, durationFrames: 180, label: 'CLOUD LTX-2.5 HD CLIP 1', accentHex: '#00F0FF'},
    {id: 'slot_03_react', kind: 'reaction_inset', startFrame: 330, durationFrames: 120, label: 'REACTION INSET SLOT', accentHex: '#FF435E', starGlint: true, inkImpact: true},
    {id: 'slot_04_cloud', kind: 'cloud_mp4', startFrame: 450, durationFrames: 210, label: 'CLOUD LTX-2.5 HD CLIP 2', accentHex: '#FFB85C'},
    {id: 'slot_05_cloud', kind: 'cloud_mp4', startFrame: 660, durationFrames: 165, label: 'VOICEDNA FROZEN AUDIO CLIP', accentHex: '#00F0FF', starGlint: true},
    {id: 'slot_06_title', kind: 'title_card', startFrame: 825, durationFrames: 75, label: 'AURA HYBRID STUDIO v1.0', accentHex: '#00F0FF'},
  ],
  equations: [
    {id: 'eq_01', startFrame: 165, endFrame: 265, title: 'FIRST LAW', formula: 'STATIC FRICTION: μ = 0.00', accentHex: '#00F0FF'},
    {id: 'eq_02', startFrame: 470, endFrame: 575, title: 'FORCE RELATION', formula: 'F_f = μ · N', accentHex: '#FFB85C'},
    {id: 'eq_03', startFrame: 680, endFrame: 790, title: 'BOUNDARY LOCK', formula: 'AIR DRAG = ∞', accentHex: '#00F0FF'},
  ],
  captions: [
    {id: 'cap_01', startFrame: 18, endFrame: 120, speaker: 'SPEAKER', text: 'Caption slot ready for episode dialogue.', accentHex: '#00F0FF'},
  ],
};

const FONT = "'Inter', 'Segoe UI', system-ui, sans-serif";

const PlaceholderSlate: React.FC<{label: string; accentHex: string}> = ({label, accentHex}) => (
  <AbsoluteFill
    style={{
      background: 'radial-gradient(circle at 50% 42%, #131e36 0%, #070a14 78%)',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 64,
      fontFamily: FONT,
      textAlign: 'center',
    }}
  >
    <div
      style={{
        padding: '8px 20px',
        borderRadius: 999,
        border: `1.5px solid ${accentHex}`,
        color: accentHex,
        fontSize: 18,
        fontWeight: 800,
        letterSpacing: 2.2,
      }}
    >
      AURA HYBRID 2D SHELL
    </div>
    <div style={{fontSize: 40, fontWeight: 900, color: '#f2f7ff', marginTop: 22, lineHeight: 1.18}}>
      {label}
    </div>
    <div style={{fontSize: 22, color: '#8ca0c2', marginTop: 14}}>
      Drop rendered asset &amp; set assetReady: true
    </div>
  </AbsoluteFill>
);

const SlotContent: React.FC<{slot: HybridEditSlot; localFrame: number}> = ({slot, localFrame}) => {
  const accent = slot.accentHex ?? '#00F0FF';
  if (slot.kind === 'title_card') {
    return <PlaceholderSlate label={slot.label ?? 'TITLE CARD'} accentHex={accent} />;
  }
  if (!slot.assetReady || !slot.src) {
    return <PlaceholderSlate label={slot.label ?? slot.kind.toUpperCase()} accentHex={accent} />;
  }
  if (slot.kind === 'cloud_mp4') {
    return (
      <OffthreadVideo
        src={staticFile(slot.src)}
        style={{width: '100%', height: '100%', objectFit: 'cover'}}
        muted
      />
    );
  }
  if (slot.kind === 'reaction_inset') {
    return (
      <AbsoluteFill style={{display: 'flex', flexDirection: 'row', gap: 10, padding: 18, backgroundColor: '#070a14'}}>
        <div style={{flex: 1, overflow: 'hidden', borderRadius: 12, border: `3px solid ${accent}`}}>
          <Img src={staticFile(slot.src)} style={{width: '100%', height: '100%', objectFit: 'cover'}} />
        </div>
        {slot.secondarySrc && (
          <div style={{flex: 1, overflow: 'hidden', borderRadius: 12, border: '3px solid #FFB85C'}}>
            <Img src={staticFile(slot.secondarySrc)} style={{width: '100%', height: '100%', objectFit: 'cover'}} />
          </div>
        )}
      </AbsoluteFill>
    );
  }
  const sc = interpolate(localFrame, [0, slot.durationFrames], [slot.fromScale ?? 1.0, slot.toScale ?? 1.14], {
    extrapolateRight: 'clamp',
  });
  const ty = interpolate(localFrame, [0, slot.durationFrames], slot.panY ?? [12, -16], {
    extrapolateRight: 'clamp',
  });
  return (
    <AbsoluteFill style={{overflow: 'hidden', backgroundColor: '#070a14'}}>
      <Img
        src={staticFile(slot.src)}
        style={{width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${sc.toFixed(4)}) translateY(${ty.toFixed(1)}px)`}}
      />
    </AbsoluteFill>
  );
};

export interface HybridLtxTemplateProps {
  manifest?: HybridEditManifest;
  muteAudio?: boolean;
}

/**
 * Pure ZERO-GPU 2D Remotion hybrid compositor template (ZERO <ThreeCanvas> / Three.js actors).
 * Accepts arbitrary cloud MP4s, Ken Burns stills, reaction insets, equation HUD flashes,
 * 0.13s Black Star-Glint + 2f impact flash, word-pop captions, and audio silence-drop markers.
 */
export const HybridLtxTemplate: React.FC<HybridLtxTemplateProps> = ({
  manifest = DEFAULT_HYBRID_EDIT_MANIFEST,
  muteAudio = false,
}) => {
  const f = useCurrentFrame();
  const activeEq = manifest.equations.find((e) => f >= e.startFrame && f <= e.endFrame);
  const eqAlpha = activeEq
    ? Math.max(0, Math.min(1, (f - activeEq.startFrame) / 6, (activeEq.endFrame - f) / 6))
    : 0;
  const activeCap = manifest.captions.find((c) => f >= c.startFrame && f < c.endFrame);

  return (
    <AbsoluteFill style={{backgroundColor: '#050812'}}>
      {!muteAudio && manifest.audioReady && manifest.audioSrc && (
        <Audio src={staticFile(manifest.audioSrc)} volume={1.0} />
      )}

      {manifest.slots.map((slot) => {
        const localF = f - slot.startFrame;
        const endF = slot.startFrame + slot.durationFrames;
        const glintMode =
          slot.starGlint && f >= endF - 6 && f < endF - 2
            ? 'star_glint'
            : slot.inkImpact && f >= endF - 2 && f < endF
              ? 'ink_impact'
              : 'none';
        const glintProg =
          glintMode === 'star_glint' ? (f - (endF - 6)) / 4 : glintMode === 'ink_impact' ? (f - (endF - 2)) / 2 : 0;

        return (
          <Sequence key={slot.id} from={slot.startFrame} durationInFrames={slot.durationFrames}>
            <SlotContent slot={slot} localFrame={Math.max(0, localF)} />
            <BlackStarGlintOverlay
              mode={glintMode}
              progress={glintProg}
              center={[0.5, 0.46]}
              accentHex={slot.accentHex ?? '#00F0FF'}
              seed={slot.startFrame + 17}
            />
          </Sequence>
        );
      })}

      {activeEq && eqAlpha > 0.01 && (
        <div
          style={{
            position: 'absolute',
            top: 140,
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '10px 24px',
            borderRadius: 10,
            backgroundColor: 'rgba(6, 12, 24, 0.82)',
            border: `2px solid ${activeEq.accentHex}`,
            boxShadow: `0 0 24px ${activeEq.accentHex}55`,
            textAlign: 'center',
            opacity: eqAlpha,
            fontFamily: FONT,
          }}
        >
          <div style={{fontSize: 16, fontWeight: 700, letterSpacing: 2.2, color: activeEq.accentHex}}>
            {activeEq.title}
          </div>
          <div style={{fontSize: 32, fontWeight: 800, color: '#f4fbff', marginTop: 2}}>
            {activeEq.formula}
          </div>
        </div>
      )}

      {activeCap && (
        <div style={{position: 'absolute', bottom: 185, left: 54, right: 54, display: 'flex', justifyContent: 'center'}}>
          <div
            style={{
              padding: '12px 22px',
              borderRadius: 12,
              backgroundColor: 'rgba(8, 12, 22, 0.82)',
              borderLeft: `4px solid ${activeCap.accentHex}`,
              fontFamily: FONT,
            }}
          >
            <div style={{fontSize: 16, fontWeight: 800, color: activeCap.accentHex, letterSpacing: 1.6}}>
              {activeCap.speaker}
            </div>
            <div style={{fontSize: 30, fontWeight: 700, color: '#ffffff', lineHeight: 1.24, marginTop: 3}}>
              {activeCap.text}
            </div>
          </div>
        </div>
      )}

      <CinematicLetterbox amount={manifest.letterboxAmount ?? 0.22} />
    </AbsoluteFill>
  );
};
