export type VoiceEngineTier = 'cloud_takes' | 'local_voicestudio' | 'local_kokoro_dsp';

export interface ChatterboxParams {
  exaggeration: number;
  cfgWeight: number;
  temperature: number;
  seed: number;
}

export interface Qwen3TtsParams {
  instruct: string;
  pace: number;
}

export interface VoiceStudioLocalParams {
  model: string;
  voice: string;
  speed: number;
}

export interface LocalFallbackVoiceParams {
  voiceId: string;
  edgeTtsVoice: string;
  edgeRate: string;
  edgePitch: string;
  speed: number;
  pitchSemitones: number;
  formantShift: number;
  pan: number;
}

export interface VoiceAcousticChain {
  highpassHz: number;
  lowShelfDb: number;
  lowShelfHz: number;
  presenceDb: number;
  presenceHz: number;
  reverbMix: number;
  reverbDecayMs: number;
  compressorRatio: number;
}

export interface VoiceDNA {
  characterId: string;
  displayName: string;
  archetype: string;
  voiceDesignPrompt: string;
  refVoicePath: string;
  enginePriority: VoiceEngineTier[];
  chatterbox: ChatterboxParams;
  qwen3Tts: Qwen3TtsParams;
  voiceStudioLocal: VoiceStudioLocalParams;
  localFallback: LocalFallbackVoiceParams;
  acousticChain: VoiceAcousticChain;
}
