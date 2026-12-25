import React from 'react';
import {AbsoluteFill, interpolate, useCurrentFrame} from 'remotion';
import {loadFont as loadCinzel} from '@remotion/google-fonts/Cinzel';
import {loadFont as loadPlayfair} from '@remotion/google-fonts/PlayfairDisplay';

import {CombatComposer} from '../../combat/CombatComposer';
import {CombatAudioEnvelope, CombatScript} from '../../combat/types';
import {QualityProfile} from '../../world/types';

import rawDuelScript from './wave2b_duel_script.json';
import rawAudioEnvelope from './wave2b_audio_envelope.json';

const {fontFamily: cinzelFamily} = loadCinzel('normal', {weights: ['600', '700']});
const {fontFamily: playfairFamily} = loadPlayfair('italic', {weights: ['400', '600']});

const DUEL_SCRIPT = rawDuelScript as CombatScript;

const ZERO_ENVELOPE: CombatAudioEnvelope = {
  fps: 30,
  durationFrames: 420,
  subBass: new Array(420).fill(0),
  midEnergy: new Array(420).fill(0),
  impactSpike: new Array(420).fill(0),
  bpm: 112.35,
  beatsSec: [],
};

const AUDIO_ENVELOPE: CombatAudioEnvelope =
  rawAudioEnvelope &&
  Array.isArray((rawAudioEnvelope as Partial<CombatAudioEnvelope>).subBass) &&
  Array.isArray((rawAudioEnvelope as Partial<CombatAudioEnvelope>).midEnergy) &&
  Array.isArray((rawAudioEnvelope as Partial<CombatAudioEnvelope>).impactSpike)
    ? (rawAudioEnvelope as CombatAudioEnvelope)
    : ZERO_ENVELOPE;

const ShowcaseTitleOverlay: React.FC<{
  debugZoomTarget: 'none' | 'renn_weapon_grip' | 'parry_midpoint';
}> = ({debugZoomTarget}) => {
  const frame = useCurrentFrame();

  if (debugZoomTarget !== 'none') return null;

  // Brief intro eyebrow card (f4..f28) — vanishes completely before f36 QA frame.
  if (frame >= 4 && frame <= 28) {
    const fadeIn = interpolate(frame, [4, 10], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    const fadeOut = interpolate(frame, [22, 28], [1, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    const opacity = fadeIn * fadeOut;
    const riseY = interpolate(frame, [4, 12], [12, 0], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    const ruleScale = interpolate(frame, [4, 16], [0.2, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });

    return (
      <AbsoluteFill
        style={{
          justifyContent: 'flex-start',
          alignItems: 'center',
          paddingTop: 126,
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            opacity,
            transform: `translateY(${riseY}px)`,
            textShadow: '0 4px 20px rgba(0,0,0,0.88), 0 1px 4px rgba(0,0,0,0.92)',
          }}
        >
          <div
            style={{
              fontFamily: playfairFamily,
              fontSize: 26,
              fontWeight: 400,
              letterSpacing: '0.18em',
              color: '#ff9b66',
              marginBottom: 10,
            }}
          >
            Grand Arena · Crimson Eclipse
          </div>
          <div
            style={{
              width: 240,
              height: 1.5,
              marginBottom: 12,
              background:
                'linear-gradient(90deg, rgba(72,226,255,0) 0%, #48e2ff 36%, #ff8a4c 64%, rgba(255,138,76,0) 100%)',
              transform: `scaleX(${ruleScale})`,
            }}
          />
          <div
            style={{
              fontFamily: cinzelFamily,
              fontSize: 46,
              fontWeight: 700,
              letterSpacing: '0.24em',
              color: '#f8f5ee',
              paddingLeft: '0.24em',
              textAlign: 'center',
            }}
          >
            CRIMSON ECLIPSE
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  // Brief end-card stamp (f413..f419) — cleanly after f408 QA frame.
  if (frame >= 413 && frame <= 419) {
    const opacity = interpolate(frame, [413, 417], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });

    return (
      <AbsoluteFill
        style={{
          justifyContent: 'flex-end',
          alignItems: 'center',
          paddingBottom: 152,
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            opacity,
            textShadow: '0 4px 18px rgba(0,0,0,0.9)',
          }}
        >
          <div
            style={{
              fontFamily: cinzelFamily,
              fontSize: 34,
              fontWeight: 600,
              letterSpacing: '0.28em',
              color: '#d8f4ff',
              paddingLeft: '0.28em',
            }}
          >
            AURA FORGE · II
          </div>
          <div
            style={{
              fontFamily: playfairFamily,
              fontSize: 22,
              fontWeight: 400,
              letterSpacing: '0.20em',
              color: '#ff9b66',
              marginTop: 6,
            }}
          >
            Grand Arena · Fin
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  return null;
};

export interface Wave2BCombatShowcaseProps {
  qualityProfile?: QualityProfile;
  debugZoomTarget?: 'none' | 'renn_weapon_grip' | 'parry_midpoint';
  muteAudio?: boolean;
}

/**
 * Aura 3D Engine v3.0 — Wave 2B Combat Showcase (420 frames @ 30fps = 14.0s).
 * Full 10-beat anime duel starring Renn (katana_azure / lightning_cyan) vs
 * King (royal_greatsword / crimson_flame) in the Grand Crimson Arena.
 */
export const Wave2BCombatShowcase: React.FC<Wave2BCombatShowcaseProps> = ({
  qualityProfile = 'studio_laptop',
  debugZoomTarget = 'none',
  muteAudio = false,
}) => {
  return (
    <CombatComposer
      script={DUEL_SCRIPT}
      audioEnvelope={AUDIO_ENVELOPE}
      qualityOverride={qualityProfile}
      debugZoomTarget={debugZoomTarget}
      muteAudio={muteAudio}
      overlayChildren={<ShowcaseTitleOverlay debugZoomTarget={debugZoomTarget} />}
    />
  );
};
