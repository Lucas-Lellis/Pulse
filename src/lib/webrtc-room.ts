"use client";

import type { PulseAudioSettings } from "@/lib/audio-settings";
import type { VoiceParticipantDto } from "@/lib/types";

const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

export interface RemoteMediaState {
  userId: string;
  audioStream: MediaStream | null;
  screenStream: MediaStream | null;
}

interface SignalRow {
  id: number;
  fromUserId: string;
  kind: "offer" | "answer" | "ice";
  payload: unknown;
}

export class PulseVoiceRoom {
  private channelId: string;
  private myUserId: string;
  private localAudio: MediaStream | null = null;
  private localScreen: MediaStream | null = null;
  private peers = new Map<string, RTCPeerConnection>();
  private pendingIce = new Map<string, RTCIceCandidateInit[]>();
  private remotes = new Map<string, RemoteMediaState>();
  private lastSignalId = 0;
  private signalTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private muted = false;
  private deafened = false;
  private closed = false;

  private onRemotesChange: (remotes: RemoteMediaState[]) => void;
  private onParticipantsChange: (participants: VoiceParticipantDto[]) => void;
  private onLocalScreenChange: (stream: MediaStream | null) => void;
  private onMovedChannel?: (newChannelId: string) => void;
  private onForceDisconnect?: () => void;
  private onServerMutedChange?: (serverMuted: boolean) => void;
  private onLocalSpeakingChange?: (speaking: boolean) => void;
  private audioSettings?: PulseAudioSettings;
  private hasJoined = false;
  private vadCtx: AudioContext | null = null;
  private vadTimer: number | null = null;
  private lastSpokeAt = 0;
  private isSpeaking = false;

  constructor(opts: {
    channelId: string;
    myUserId: string;
    audioSettings?: PulseAudioSettings;
    onRemotesChange: (remotes: RemoteMediaState[]) => void;
    onParticipantsChange: (participants: VoiceParticipantDto[]) => void;
    onLocalScreenChange: (stream: MediaStream | null) => void;
    onMovedChannel?: (newChannelId: string) => void;
    onForceDisconnect?: () => void;
    onServerMutedChange?: (serverMuted: boolean) => void;
    onLocalSpeakingChange?: (speaking: boolean) => void;
  }) {
    this.channelId = opts.channelId;
    this.myUserId = opts.myUserId;
    this.audioSettings = opts.audioSettings;
    this.onRemotesChange = opts.onRemotesChange;
    this.onParticipantsChange = opts.onParticipantsChange;
    this.onLocalScreenChange = opts.onLocalScreenChange;
    this.onMovedChannel = opts.onMovedChannel;
    this.onForceDisconnect = opts.onForceDisconnect;
    this.onServerMutedChange = opts.onServerMutedChange;
    this.onLocalSpeakingChange = opts.onLocalSpeakingChange;
  }

  async join(): Promise<void> {
    try {
      const cfg = this.audioSettings;
      const audioConstraints: MediaTrackConstraints = {
        echoCancellation: cfg?.echoCancellation ?? true,
        noiseSuppression: cfg?.noiseSuppression ?? true,
        autoGainControl: cfg?.autoGainControl ?? true,
        ...(cfg?.inputDeviceId ? { deviceId: { ideal: cfg.inputDeviceId } } : {}),
      };
      this.localAudio = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints,
        video: false,
      });
      this.startLocalVad();
    } catch {
      // Permite entrar na call apenas ouvindo se não houver microfone
      this.localAudio = null;
      this.muted = true;
    }

    await this.sendHeartbeat();

    this.heartbeatTimer = window.setInterval(() => {
      void this.sendHeartbeat();
    }, 5000);

    this.signalTimer = window.setInterval(() => {
      void this.pollSignals();
    }, 900);
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.localAudio) {
      for (const t of this.localAudio.getAudioTracks()) {
        t.enabled = !muted;
      }
    }
    if (muted && this.isSpeaking) {
      this.isSpeaking = false;
      this.onLocalSpeakingChange?.(false);
    }
    void this.sendHeartbeat();
  }

  private startLocalVad() {
    if (!this.localAudio || !this.onLocalSpeakingChange) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      const src = ctx.createMediaStreamSource(this.localAudio);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      this.vadCtx = ctx;

      const buf = new Uint8Array(analyser.fftSize);
      this.vadTimer = window.setInterval(() => {
        if (this.closed) return;
        if (this.muted || this.deafened) {
          if (this.isSpeaking) {
            this.isSpeaking = false;
            this.onLocalSpeakingChange?.(false);
          }
          return;
        }
        if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
        analyser.getByteTimeDomainData(buf);
        let sumSq = 0;
        for (let i = 0; i < buf.length; i++) {
          const norm = (buf[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / buf.length);
        const now = Date.now();
        if (rms > 0.018) {
          this.lastSpokeAt = now;
          if (!this.isSpeaking) {
            this.isSpeaking = true;
            this.onLocalSpeakingChange?.(true);
          }
        } else if (this.isSpeaking && now - this.lastSpokeAt > 260) {
          this.isSpeaking = false;
          this.onLocalSpeakingChange?.(false);
        }
      }, 90);
    } catch {
      // noop
    }
  }

  setDeafened(deafened: boolean) {
    this.deafened = deafened;
    if (deafened && !this.muted) {
      this.setMuted(true);
    } else {
      void this.sendHeartbeat();
    }
  }

  async startScreenShare(): Promise<boolean> {
    if (!navigator.mediaDevices?.getDisplayMedia) return false;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30, max: 60 } },
        audio: true,
      });
      this.localScreen = stream;
      this.onLocalScreenChange(stream);

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.addEventListener("ended", () => {
          void this.stopScreenShare();
        });
      }

      // Adiciona tracks da tela nas conexões ativas e renegocia
      for (const [peerId, pc] of this.peers.entries()) {
        for (const track of stream.getTracks()) {
          pc.addTrack(track, stream);
        }
        await this.renegotiate(peerId, pc);
      }

      await this.sendHeartbeat();
      return true;
    } catch {
      return false;
    }
  }

  async stopScreenShare(): Promise<void> {
    if (!this.localScreen) return;
    const tracks = this.localScreen.getTracks();
    for (const [peerId, pc] of this.peers.entries()) {
      for (const sender of pc.getSenders()) {
        if (sender.track && tracks.includes(sender.track)) {
          pc.removeTrack(sender);
        }
      }
      await this.renegotiate(peerId, pc);
    }
    for (const t of tracks) t.stop();
    this.localScreen = null;
    this.onLocalScreenChange(null);
    await this.sendHeartbeat();
  }

  async leave(): Promise<void> {
    this.closed = true;
    if (this.signalTimer) window.clearInterval(this.signalTimer);
    if (this.heartbeatTimer) window.clearInterval(this.heartbeatTimer);
    if (this.vadTimer) window.clearInterval(this.vadTimer);
    if (this.vadCtx) {
      void this.vadCtx.close().catch(() => undefined);
      this.vadCtx = null;
    }
    if (this.isSpeaking) {
      this.isSpeaking = false;
      this.onLocalSpeakingChange?.(false);
    }

    if (this.localScreen) {
      for (const t of this.localScreen.getTracks()) t.stop();
      this.localScreen = null;
    }
    if (this.localAudio) {
      for (const t of this.localAudio.getTracks()) t.stop();
      this.localAudio = null;
    }
    for (const pc of this.peers.values()) {
      pc.close();
    }
    this.peers.clear();
    this.pendingIce.clear();
    this.remotes.clear();
    this.onRemotesChange([]);
    this.onLocalScreenChange(null);

    await fetch("/api/voice", { method: "DELETE" }).catch(() => undefined);
  }

  private async sendHeartbeat() {
    if (this.closed) return;
    try {
      const res = await fetch("/api/voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelId: this.channelId,
          muted: this.muted,
          deafened: this.deafened,
          screenSharing: Boolean(this.localScreen),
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
        this.onForceDisconnect?.();
        return;
      }
      if (data.movedToChannelId && data.movedToChannelId !== this.channelId) {
        this.onMovedChannel?.(data.movedToChannelId);
        return;
      }
      if (data.serverMuted !== undefined) {
        if (data.serverMuted && !this.muted) {
          this.muted = true;
          if (this.localAudio) {
            for (const t of this.localAudio.getAudioTracks()) t.enabled = false;
          }
        }
        this.onServerMutedChange?.(Boolean(data.serverMuted));
      }
      const list = data.participants ?? [];
      this.onParticipantsChange(list);

      const activeIds = new Set(list.map((p) => p.userId));
      // Remove peers que saíram
      for (const peerId of Array.from(this.peers.keys())) {
        if (!activeIds.has(peerId)) {
          this.peers.get(peerId)?.close();
          this.peers.delete(peerId);
          this.pendingIce.delete(peerId);
          this.remotes.delete(peerId);
          this.emitRemotes();
        }
      }

      // Conecta a novos peers (oferta determinística: menor userId inicia)
      for (const peer of list) {
        if (peer.userId === this.myUserId) continue;
        if (!this.peers.has(peer.userId) && this.myUserId < peer.userId) {
          const pc = this.createPeerConnection(peer.userId);
          await this.renegotiate(peer.userId, pc);
        }
      }
    } catch {
      // noop
    }
  }

  private createPeerConnection(peerId: string): RTCPeerConnection {
    const existing = this.peers.get(peerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    this.peers.set(peerId, pc);

    if (this.localAudio) {
      for (const track of this.localAudio.getAudioTracks()) {
        pc.addTrack(track, this.localAudio);
      }
    } else {
      // Mesmo sem microfone, negocia recebimento de áudio remoto no SDP
      pc.addTransceiver("audio", { direction: "recvonly" });
    }
    if (this.localScreen) {
      for (const track of this.localScreen.getTracks()) {
        pc.addTrack(track, this.localScreen);
      }
    }

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed") {
        pc.close();
        this.peers.delete(peerId);
        this.pendingIce.delete(peerId);
        this.remotes.delete(peerId);
        this.emitRemotes();
      }
    };

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        void this.sendSignal(peerId, "ice", e.candidate.toJSON());
      }
    };

    pc.ontrack = (e) => {
      const current = this.remotes.get(peerId) ?? {
        userId: peerId,
        audioStream: null,
        screenStream: null,
      };
      if (e.track.kind === "video") {
        const videoStream = e.streams[0] ?? new MediaStream([e.track]);
        current.screenStream = videoStream;
        e.track.addEventListener("ended", () => {
          const cur = this.remotes.get(peerId);
          if (cur) {
            cur.screenStream = null;
            this.emitRemotes();
          }
        });
      } else {
        // Cria um MediaStream novo contendo a track de áudio para disparar playback confiável no React
        current.audioStream = new MediaStream([e.track]);
      }
      this.remotes.set(peerId, { ...current });
      this.emitRemotes();
    };

    return pc;
  }

  private async renegotiate(peerId: string, pc: RTCPeerConnection) {
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await this.sendSignal(peerId, "offer", offer);
    } catch {
      // noop
    }
  }

  private async pollSignals() {
    if (this.closed) return;
    try {
      const res = await fetch(
        `/api/voice/signal?channelId=${encodeURIComponent(this.channelId)}&afterId=${this.lastSignalId}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = (await res.json()) as { signals?: SignalRow[] };
      for (const sig of data.signals ?? []) {
        this.lastSignalId = Math.max(this.lastSignalId, sig.id);
        await this.handleSignal(sig);
      }
    } catch {
      // noop
    }
  }

  private async flushPendingIce(peerId: string, pc: RTCPeerConnection) {
    const queue = this.pendingIce.get(peerId);
    if (!queue || queue.length === 0) return;
    this.pendingIce.delete(peerId);
    for (const candidate of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignora candidato expirado
      }
    }
  }

  private async handleSignal(sig: SignalRow) {
    const pc = this.createPeerConnection(sig.fromUserId);
    try {
      if (sig.kind === "offer") {
        await pc.setRemoteDescription(
          new RTCSessionDescription(sig.payload as RTCSessionDescriptionInit)
        );
        await this.flushPendingIce(sig.fromUserId, pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await this.sendSignal(sig.fromUserId, "answer", answer);
      } else if (sig.kind === "answer") {
        if (pc.signalingState === "have-local-offer") {
          await pc.setRemoteDescription(
            new RTCSessionDescription(sig.payload as RTCSessionDescriptionInit)
          );
          await this.flushPendingIce(sig.fromUserId, pc);
        }
      } else if (sig.kind === "ice") {
        const cand = sig.payload as RTCIceCandidateInit;
        if (pc.remoteDescription) {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        } else {
          const list = this.pendingIce.get(sig.fromUserId) ?? [];
          list.push(cand);
          this.pendingIce.set(sig.fromUserId, list);
        }
      }
    } catch {
      // ignora sinais fora de ordem
    }
  }

  private async sendSignal(
    toUserId: string,
    kind: "offer" | "answer" | "ice",
    payload: unknown
  ) {
    await fetch("/api/voice/signal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        channelId: this.channelId,
        toUserId,
        kind,
        payload,
      }),
    }).catch(() => undefined);
  }

  private emitRemotes() {
    this.onRemotesChange(Array.from(this.remotes.values()));
  }
}
