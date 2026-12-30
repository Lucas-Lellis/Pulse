export type VoiceInputMode = "voice_activity" | "push_to_talk";

export interface PulseAudioSettings {
  inputDeviceId: string;
  outputDeviceId: string;
  masterVolume: number; // 0..100
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
  uiSounds: boolean;
  inputMode: VoiceInputMode;
  pttKey: string; // KeyboardEvent.code ex: "KeyV", "Space", "CapsLock"
  noiseGateThreshold: number; // 0..80 (0 = desativado)
}

export const DEFAULT_AUDIO_SETTINGS: PulseAudioSettings = {
  inputDeviceId: "",
  outputDeviceId: "",
  masterVolume: 100,
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  uiSounds: true,
  inputMode: "voice_activity",
  pttKey: "KeyV",
  noiseGateThreshold: 0,
};

export function formatKeyCode(code: string): string {
  if (!code) return "V";
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  const map: Record<string, string> = {
    Space: "Espaço",
    CapsLock: "Caps Lock",
    ShiftLeft: "Shift Esq",
    ShiftRight: "Shift Dir",
    ControlLeft: "Ctrl Esq",
    ControlRight: "Ctrl Dir",
    AltLeft: "Alt Esq",
    AltRight: "Alt Dir",
    Tab: "Tab",
    Backquote: "'",
  };
  return map[code] ?? code;
}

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
      inputMode:
        parsed.inputMode === "push_to_talk"
          ? "push_to_talk"
          : "voice_activity",
      pttKey:
        typeof parsed.pttKey === "string" && parsed.pttKey.trim()
          ? parsed.pttKey
          : "KeyV",
      noiseGateThreshold:
        typeof parsed.noiseGateThreshold === "number" &&
        Number.isFinite(parsed.noiseGateThreshold)
          ? Math.max(0, Math.min(80, Math.round(parsed.noiseGateThreshold)))
          : 0,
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
