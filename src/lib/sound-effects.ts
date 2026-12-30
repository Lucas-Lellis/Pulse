"use client";

export type PulseSfxKind =
  | "join"
  | "leave"
  | "peerJoin"
  | "peerLeave"
  | "mute"
  | "unmute"
  | "deafen"
  | "undeafen"
  | "pttOn"
  | "pttOff"
  | "mention"
  | "message";

let sharedCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    if (!sharedCtx) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      sharedCtx = new Ctor();
    }
    if (sharedCtx.state === "suspended") {
      void sharedCtx.resume().catch(() => undefined);
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  gainPeak: number,
  type: OscillatorType = "sine",
  endFreq?: number
) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq && endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.01);
}

export function playPulseSfx(kind: PulseSfxKind, enabled = true): void {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;

  switch (kind) {
    case "join":
      playTone(ctx, 440, 0, 0.11, 0.12, "triangle");
      playTone(ctx, 587.33, 0.08, 0.14, 0.13, "triangle");
      playTone(ctx, 783.99, 0.16, 0.18, 0.11, "sine");
      break;
    case "leave":
      playTone(ctx, 587.33, 0, 0.11, 0.11, "triangle");
      playTone(ctx, 392.0, 0.09, 0.18, 0.1, "sine");
      break;
    case "peerJoin":
      playTone(ctx, 523.25, 0, 0.09, 0.09, "sine");
      playTone(ctx, 698.46, 0.07, 0.12, 0.09, "sine");
      break;
    case "peerLeave":
      playTone(ctx, 523.25, 0, 0.08, 0.08, "sine");
      playTone(ctx, 349.23, 0.07, 0.12, 0.08, "sine");
      break;
    case "mute":
      playTone(ctx, 480, 0, 0.08, 0.1, "sine", 320);
      break;
    case "unmute":
      playTone(ctx, 360, 0, 0.08, 0.1, "sine", 540);
      break;
    case "deafen":
      playTone(ctx, 420, 0, 0.09, 0.1, "triangle", 260);
      playTone(ctx, 260, 0.08, 0.11, 0.09, "sine", 190);
      break;
    case "undeafen":
      playTone(ctx, 280, 0, 0.08, 0.1, "triangle", 420);
      playTone(ctx, 420, 0.07, 0.11, 0.1, "sine", 600);
      break;
    case "pttOn":
      playTone(ctx, 660, 0, 0.045, 0.06, "sine");
      break;
    case "pttOff":
      playTone(ctx, 440, 0, 0.045, 0.05, "sine");
      break;
    case "mention":
      playTone(ctx, 784, 0, 0.1, 0.12, "sine");
      playTone(ctx, 1046.5, 0.09, 0.16, 0.12, "sine");
      break;
    case "message":
      playTone(ctx, 620, 0, 0.07, 0.06, "sine", 740);
      break;
  }
}
