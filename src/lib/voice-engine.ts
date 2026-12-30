"use client";

import {
  ConnectionQuality,
  Room,
  RoomEvent,
  Track,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
} from "livekit-client";
import type { PulseAudioSettings } from "@/lib/audio-settings";
import type { SoundboardClipId } from "@/lib/sound-effects";
import type { VoiceParticipantDto } from "@/lib/types";
import {
  PulseVoiceRoom,
  type RemoteMediaState,
  type ScreenShareOptions,
} from "@/lib/webrtc-room";

export interface VoiceSessionController {
  readonly mode: "sfu" | "p2p";
  join(): Promise<void>;
  leave(opts?: { skipServerDelete?: boolean }): Promise<void>;
  setMuted(muted: boolean): void;
  setDeafened(deafened: boolean): void;
  startScreenShare(opts: ScreenShareOptions): Promise<boolean>;
  stopScreenShare(): Promise<void>;
  setCameraEnabled(enabled: boolean): Promise<boolean>;
  sendSoundboardClip(clipId: SoundboardClipId): void;
  sendCustomSound(soundId: string): void;
}

export type VoiceConnectionQuality = "excellent" | "good" | "poor" | "unknown";

export interface CreateVoiceSessionOpts {
  channelId: string;
  myUserId: string;
  audioSettings?: PulseAudioSettings;
  onRemotesChange: (remotes: RemoteMediaState[]) => void;
  onParticipantsChange: (participants: VoiceParticipantDto[]) => void;
  onLocalScreenChange: (stream: MediaStream | null) => void;
  onLocalCameraChange?: (stream: MediaStream | null) => void;
  onSoundboardClip?: (clipId: SoundboardClipId, fromName: string) => void;
  onCustomSound?: (soundId: string, fromName: string) => void;
  onMovedChannel?: (newChannelId: string) => void;
  onForceDisconnect?: () => void;
  onServerMutedChange?: (serverMuted: boolean) => void;
  onLocalSpeakingChange?: (speaking: boolean) => void;
  onRemoteSpeakingMap?: (speaking: Record<string, boolean>) => void;
  onPingChange?: (pingMs: number | null, quality: VoiceConnectionQuality) => void;
  onPeerPresenceSound?: (kind: "peerJoin" | "peerLeave") => void;
}

class PulseLiveKitRoom implements VoiceSessionController {
  readonly mode = "sfu" as const;
  private url: string;
  private token: string;
  private opts: CreateVoiceSessionOpts;
  private room: Room | null = null;
  private remotes = new Map<string, RemoteMediaState>();
  private heartbeatTimer: number | null = null;
  private pingTimer: number | null = null;
  private muted = false;
  private deafened = false;
  private screenSharing = false;
  private hasJoined = false;
  private closed = false;
  private lastPingMs: number | null = null;

  constructor(url: string, token: string, opts: CreateVoiceSessionOpts) {
    this.url = url;
    this.token = token;
    this.opts = opts;
  }

  async join(): Promise<void> {
    const cfg = this.opts.audioSettings;
    const room = new Room({
      // Desativa adaptiveStream para o LiveKit nunca rebaixar 60 FPS para 30 FPS em janelas menores
      adaptiveStream: false,
      dynacast: true,
      audioCaptureDefaults: {
        echoCancellation: cfg?.echoCancellation ?? true,
        noiseSuppression: cfg?.noiseSuppression ?? true,
        autoGainControl: cfg?.autoGainControl ?? true,
        ...(cfg?.inputDeviceId ? { deviceId: cfg.inputDeviceId } : {}),
      },
      publishDefaults: {
        dtx: true,
        red: true,
        audioPreset: { maxBitrate: 64_000 },
        // H264 usa aceleração de hardware (NVENC/QuickSync/AMF) -> 60 FPS cravados com menos CPU
        videoCodec: "h264",
        // Sem simulcast 30fps extra: economiza ~40% da franquia grátis e garante entrega em 60 FPS reais
        simulcast: false,
        screenShareSimulcastLayers: [],
      },
    });

    this.room = room;

    room.on(
      RoomEvent.TrackSubscribed,
      (
        track: RemoteTrack,
        pub: RemoteTrackPublication,
        participant: RemoteParticipant
      ) => {
        const uid = participant.identity;
        const cur = this.remotes.get(uid) ?? {
          userId: uid,
          audioStream: null,
          screenStream: null,
          screenAudioStream: null,
          connectionState: "connected" as const,
        };
        if (pub.source === Track.Source.ScreenShare) {
          cur.screenStream = new MediaStream([track.mediaStreamTrack]);
        } else if (pub.source === Track.Source.ScreenShareAudio) {
          cur.screenAudioStream = new MediaStream([track.mediaStreamTrack]);
        } else if (pub.source === Track.Source.Camera) {
          cur.cameraStream = new MediaStream([track.mediaStreamTrack]);
        } else if (track.kind === Track.Kind.Audio) {
          cur.audioStream = new MediaStream([track.mediaStreamTrack]);
        }
        this.remotes.set(uid, { ...cur });
        this.emitRemotes();
      }
    );

    room.on(
      RoomEvent.TrackUnsubscribed,
      (
        _track: RemoteTrack,
        pub: RemoteTrackPublication,
        participant: RemoteParticipant
      ) => {
        const uid = participant.identity;
        const cur = this.remotes.get(uid);
        if (!cur) return;
        if (pub.source === Track.Source.ScreenShare) cur.screenStream = null;
        else if (pub.source === Track.Source.ScreenShareAudio)
          cur.screenAudioStream = null;
        else if (pub.source === Track.Source.Camera) cur.cameraStream = null;
        else if (pub.kind === Track.Kind.Audio) cur.audioStream = null;
        this.remotes.set(uid, { ...cur });
        this.emitRemotes();
      }
    );

    room.on(RoomEvent.ParticipantConnected, () => {
      this.opts.onPeerPresenceSound?.("peerJoin");
    });

    room.on(RoomEvent.ParticipantDisconnected, (p: RemoteParticipant) => {
      this.remotes.delete(p.identity);
      this.emitRemotes();
      this.opts.onPeerPresenceSound?.("peerLeave");
    });

    room.on(RoomEvent.ConnectionQualityChanged, (quality, participant) => {
      if (participant.identity !== this.opts.myUserId) return;
      const mapped: VoiceConnectionQuality =
        quality === ConnectionQuality.Excellent
          ? "excellent"
          : quality === ConnectionQuality.Good
            ? "good"
            : quality === ConnectionQuality.Poor || quality === ConnectionQuality.Lost
              ? "poor"
              : "unknown";
      this.opts.onPingChange?.(this.lastPingMs, mapped);
    });

    room.on(RoomEvent.DataReceived, (payload, participant) => {
      try {
        const text = new TextDecoder().decode(payload);
        const parsed = JSON.parse(text) as {
          type?: string;
          clipId?: SoundboardClipId;
          soundId?: string;
        };
        if (parsed.type === "soundboard" && parsed.clipId) {
          this.opts.onSoundboardClip?.(
            parsed.clipId,
            participant?.name || "Amigo"
          );
        } else if (parsed.type === "custom_sound" && parsed.soundId) {
          this.opts.onCustomSound?.(
            parsed.soundId,
            participant?.name || "Amigo"
          );
        }
      } catch {
        // noop
      }
    });

    room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
      const map: Record<string, boolean> = {};
      for (const sp of speakers) {
        map[sp.identity] = true;
      }
      this.opts.onLocalSpeakingChange?.(Boolean(map[this.opts.myUserId]));
      this.opts.onRemoteSpeakingMap?.(map);
    });

    await room.connect(this.url, this.token);

    const startMutedForPtt = cfg?.inputMode === "push_to_talk";
    if (startMutedForPtt) {
      this.muted = true;
      await room.localParticipant
        .setMicrophoneEnabled(false)
        .catch(() => undefined);
    } else {
      try {
        await room.localParticipant.setMicrophoneEnabled(true);
      } catch {
        this.muted = true;
      }
    }

    await this.sendHeartbeat();
    void this.sampleVoicePing();
    this.heartbeatTimer = window.setInterval(() => {
      void this.sendHeartbeat();
    }, 4000);
    this.pingTimer = window.setInterval(() => {
      void this.sampleVoicePing();
    }, 2500);
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    void this.room?.localParticipant
      .setMicrophoneEnabled(!muted)
      .catch(() => undefined);
    void this.sendHeartbeat();
  }

  setDeafened(deafened: boolean) {
    this.deafened = deafened;
    if (deafened && !this.muted) {
      this.setMuted(true);
    } else {
      void this.sendHeartbeat();
    }
  }

  async startScreenShare(opts: ScreenShareOptions): Promise<boolean> {
    if (!this.room) return false;
    const width = opts.resolution === "1080p" ? 1920 : 1280;
    const height = opts.resolution === "1080p" ? 1080 : 720;
    // Bitrates calibrados para 60 FPS cravados + economia do plano grátis (50 GB/mês)
    const maxBitrate =
      opts.resolution === "1080p"
        ? opts.fps === 60
          ? 4_500_000
          : 3_000_000
        : opts.fps === 60
        ? 2_800_000
        : 1_800_000;

    try {
      const pub = await this.room.localParticipant.setScreenShareEnabled(
        true,
        {
          audio: opts.withAudio,
          resolution: { width, height, frameRate: opts.fps },
          contentHint: opts.fps === 60 ? "motion" : "detail",
        },
        {
          videoCodec: "h264",
          simulcast: false,
          degradationPreference:
            opts.fps === 60 ? "maintain-framerate" : "maintain-resolution",
          screenShareEncoding: {
            maxBitrate,
            maxFramerate: opts.fps,
            priority: "high",
          },
        }
      );
      if (pub?.track?.mediaStreamTrack) {
        const mediaTrack = pub.track.mediaStreamTrack;
        if ("contentHint" in mediaTrack) {
          mediaTrack.contentHint = opts.fps === 60 ? "motion" : "detail";
        }
        const stream = new MediaStream([mediaTrack]);
        this.screenSharing = true;
        this.opts.onLocalScreenChange(stream);
        mediaTrack.addEventListener("ended", () => {
          void this.stopScreenShare();
        });
        await this.sendHeartbeat();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  async stopScreenShare(): Promise<void> {
    if (!this.room) return;
    await this.room.localParticipant
      .setScreenShareEnabled(false)
      .catch(() => undefined);
    this.screenSharing = false;
    this.opts.onLocalScreenChange(null);
    await this.sendHeartbeat();
  }

  async setCameraEnabled(enabled: boolean): Promise<boolean> {
    if (!this.room) return false;
    try {
      const pub = await this.room.localParticipant.setCameraEnabled(enabled);
      if (enabled && pub?.track?.mediaStreamTrack) {
        this.opts.onLocalCameraChange?.(
          new MediaStream([pub.track.mediaStreamTrack])
        );
        return true;
      }
      if (!enabled) {
        this.opts.onLocalCameraChange?.(null);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  sendSoundboardClip(clipId: SoundboardClipId): void {
    if (!this.room) return;
    try {
      const bytes = new TextEncoder().encode(
        JSON.stringify({ type: "soundboard", clipId })
      );
      void this.room.localParticipant
        .publishData(bytes, { reliable: true })
        .catch(() => undefined);
    } catch {
      // noop
    }
  }

  sendCustomSound(soundId: string): void {
    if (!this.room) return;
    try {
      const bytes = new TextEncoder().encode(
        JSON.stringify({ type: "custom_sound", soundId })
      );
      void this.room.localParticipant
        .publishData(bytes, { reliable: true })
        .catch(() => undefined);
    } catch {
      // noop
    }
  }

  async leave(opts?: { skipServerDelete?: boolean }): Promise<void> {
    this.closed = true;
    if (this.heartbeatTimer) window.clearInterval(this.heartbeatTimer);
    if (this.pingTimer) window.clearInterval(this.pingTimer);
    await this.room?.disconnect().catch(() => undefined);
    this.room = null;
    this.remotes.clear();
    this.opts.onRemotesChange([]);
    this.opts.onLocalScreenChange(null);
    this.opts.onLocalCameraChange?.(null);
    if (!opts?.skipServerDelete) {
      await fetch("/api/voice", { method: "DELETE" }).catch(() => undefined);
    }
  }

  private async sampleVoicePing() {
    if (this.closed || !this.room) return;
    try {
      const engine = (
        this.room as unknown as {
          engine?: {
            pcManager?: {
              publisher?: { getStats?: () => Promise<RTCStatsReport> };
              subscriber?: { getStats?: () => Promise<RTCStatsReport> };
            };
          };
        }
      ).engine;
      const transport =
        engine?.pcManager?.publisher ?? engine?.pcManager?.subscriber;
      const stats = await transport?.getStats?.();
      if (!stats) return;

      let rttMs: number | null = null;
      stats.forEach((report) => {
        if (report.type === "candidate-pair") {
          const pair = report as {
            state?: string;
            nominated?: boolean;
            currentRoundTripTime?: number;
          };
          if (
            pair.state === "succeeded" &&
            typeof pair.currentRoundTripTime === "number" &&
            pair.currentRoundTripTime > 0
          ) {
            const ms = Math.max(1, Math.round(pair.currentRoundTripTime * 1000));
            if (pair.nominated || rttMs === null || ms < rttMs) {
              rttMs = ms;
            }
          }
        }
      });

      if (rttMs !== null) {
        this.lastPingMs = rttMs;
        const quality: VoiceConnectionQuality =
          rttMs <= 80 ? "excellent" : rttMs <= 160 ? "good" : "poor";
        this.opts.onPingChange?.(rttMs, quality);
      }
    } catch {
      // noop
    }
  }

  private async sendHeartbeat() {
    if (this.closed) return;
    try {
      const res = await fetch("/api/voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelId: this.opts.channelId,
          muted: this.muted,
          deafened: this.deafened,
          screenSharing: this.screenSharing,
          isHeartbeat: this.hasJoined,
        }),
      });
      if (!res.ok) return;
      this.hasJoined = true;
      const data = (await res.json()) as {
        participants?: VoiceParticipantDto[];
        disconnected?: boolean;
        movedToChannelId?: string;
        serverMuted?: boolean;
      };
      if (data.disconnected) {
        this.opts.onForceDisconnect?.();
        return;
      }
      if (
        data.movedToChannelId &&
        data.movedToChannelId !== this.opts.channelId
      ) {
        this.opts.onMovedChannel?.(data.movedToChannelId);
        return;
      }
      if (data.serverMuted !== undefined) {
        if (data.serverMuted && !this.muted) {
          this.setMuted(true);
        }
        this.opts.onServerMutedChange?.(Boolean(data.serverMuted));
      }
      if (data.participants) {
        this.opts.onParticipantsChange(data.participants);
      }
    } catch {
      // noop
    }
  }

  private emitRemotes() {
    this.opts.onRemotesChange(Array.from(this.remotes.values()));
  }
}

export async function createPulseVoiceSession(
  opts: CreateVoiceSessionOpts
): Promise<VoiceSessionController> {
  try {
    const res = await fetch("/api/voice/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channelId: opts.channelId }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        mode?: "sfu" | "p2p";
        url?: string;
        token?: string;
      };
      if (data.mode === "sfu" && data.url && data.token) {
        return new PulseLiveKitRoom(data.url, data.token, opts);
      }
    }
  } catch {
    // fallback para P2P
  }

  const p2p = new PulseVoiceRoom(opts);
  return {
    mode: "p2p",
    join: () => p2p.join(),
    leave: (leaveOpts) => p2p.leave(leaveOpts),
    setMuted: (m) => p2p.setMuted(m),
    setDeafened: (d) => p2p.setDeafened(d),
    startScreenShare: (shareOpts) => p2p.startScreenShare(shareOpts),
    stopScreenShare: () => p2p.stopScreenShare(),
    setCameraEnabled: async () => false,
    sendSoundboardClip: () => undefined,
    sendCustomSound: () => undefined,
  };
}
