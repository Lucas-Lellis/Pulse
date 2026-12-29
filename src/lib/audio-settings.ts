export interface PulseAudioSettings {
  inputDeviceId: string;
  outputDeviceId: string;
  masterVolume: number; // 0..100
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
  uiSounds: boolean;
}

export const DEFAULT_AUDIO_SETTINGS: PulseAudioSettings = {
  inputDeviceId: "",
  outputDeviceId: "",
  masterVolume: 100,
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  uiSounds: true,
};

const STORAGE_KEY = "pulse_audio_settings_v1";

export function loadAudioSettings(): PulseAudioSettings {
  if (typeof window === "undefined") return DEFAULT_AUDIO_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_AUDIO_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PulseAudioSettings>;
    return {
      inputDeviceId:
        typeof parsed.inputDeviceId === "string" ? parsed.inputDeviceId : "",
      outputDeviceId:
        typeof parsed.outputDeviceId === "string" ? parsed.outputDeviceId : "",
      masterVolume:
        typeof parsed.masterVolume === "number" &&
        Number.isFinite(parsed.masterVolume)
          ? Math.max(0, Math.min(100, Math.round(parsed.masterVolume)))
          : 100,
      echoCancellation: parsed.echoCancellation ?? true,
      noiseSuppression: parsed.noiseSuppression ?? true,
      autoGainControl: parsed.autoGainControl ?? true,
      uiSounds: parsed.uiSounds ?? true,
    };
  } catch {
    return DEFAULT_AUDIO_SETTINGS;
  }
}

export function saveAudioSettings(settings: PulseAudioSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // noop
  }
}
