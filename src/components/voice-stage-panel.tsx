"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Maximize2,
  MicOff,
  Monitor,
  MonitorOff,
  PictureInPicture2,
  Plus,
  Radio,
  Sparkles,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  SOUNDBOARD_CLIPS,
  type SoundboardClipId,
} from "@/lib/sound-effects";
import type {
  ChannelDto,
  CustomSoundDto,
  VoiceParticipantDto,
} from "@/lib/types";
import type { RemoteMediaState } from "@/lib/webrtc-room";

function SpeakingBars({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <span
      className="inline-flex h-3.5 items-end gap-[2.5px]"
      aria-label="Falando"
    >
      <span className="animate-eq-1 h-2 w-[2.5px] rounded-full bg-[#22C55E]" />
      <span className="animate-eq-2 h-3.5 w-[2.5px] rounded-full bg-[#4ade80]" />
      <span className="animate-eq-3 h-2.5 w-[2.5px] rounded-full bg-[#22C55E]" />
    </span>
  );
}

function StreamTile({
  stream,
  label,
  muted = false,
  focused,
  onToggleFocus,
}: {
  stream: MediaStream;
  label: string;
  muted?: boolean;
  focused: boolean;
  onToggleFocus: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [statsLabel, setStatsLabel] = useState("HD");

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.srcObject = stream;
    el.play().catch(() => undefined);

    const track = stream.getVideoTracks()[0];
    if (track) {
      const s = track.getSettings();
      const h = s.height ? `${s.height}p` : "HD";
      const f = s.frameRate ? `${Math.round(s.frameRate)} FPS` : "";
      setStatsLabel(f ? `${h} · ${f}` : h);
    }
  }, [stream]);

  return (
    <div
      className={`group relative overflow-hidden rounded-2xl border border-white/15 bg-black shadow-2xl ${
        focused ? "col-span-full" : ""
      }`}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={muted}
        onClick={onToggleFocus}
        className={`w-full cursor-pointer object-contain ${
          focused ? "max-h-[64dvh]" : "max-h-[340px]"
        }`}
      />
      <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-full bg-[#F83A3A] px-2.5 py-0.5 text-[10px] font-extrabold text-white shadow">
          <Radio className="h-2.5 w-2.5" />
          AO VIVO
        </span>
        <span className="rounded-full bg-black/75 px-2.5 py-0.5 font-mono-data text-[10px] font-bold text-white/90">
          {statsLabel}
        </span>
      </div>

      <div className="absolute right-2.5 bottom-2.5 left-2.5 flex items-center justify-between gap-2">
        <span className="rounded-full bg-black/80 px-3 py-1 text-xs font-bold text-white">
          Tela de {label}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const v = videoRef.current as
                | (HTMLVideoElement & {
                    requestPictureInPicture?: () => Promise<void>;
                  })
                | null;
              v?.requestPictureInPicture?.().catch(() => undefined);
            }}
            title="Janela flutuante (Picture-in-Picture)"
            aria-label="Picture in Picture"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/80 text-white transition hover:bg-[#0066FF] cursor-pointer"
          >
            <PictureInPicture2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => videoRef.current?.requestFullscreen?.()}
            title="Tela cheia"
            aria-label="Tela cheia"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/80 text-white transition hover:bg-[#0066FF] cursor-pointer"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

interface VoiceStagePanelProps {
  channel: ChannelDto;
  myUserId: string;
  myName: string;
  engineMode: "sfu" | "p2p";
  peers: VoiceParticipantDto[];
  remotes: RemoteMediaState[];
  speakingPeers: Record<string, boolean>;
  peerVolumes: Record<string, number>;
  peerLocalMuted: Record<string, boolean>;
  localScreen: MediaStream | null;
  localCamera?: MediaStream | null;
  onOpenGoLive: () => void;
  onStopScreenShare: () => void;
  onToggleCamera?: () => void;
  onTriggerSoundboard?: (clipId: SoundboardClipId) => void;
  customSounds?: CustomSoundDto[];
  onTriggerCustomSound?: (sound: CustomSoundDto) => void;
  onUploadCustomSound?: (file: File) => Promise<void>;
  onSelectPerson: (userId: string) => void;
}

export function VoiceStagePanel({
  channel,
  myUserId,
  myName,
  engineMode,
  peers,
  remotes,
  speakingPeers,
  peerVolumes,
  peerLocalMuted,
  localScreen,
  localCamera,
  onOpenGoLive,
  onStopScreenShare,
  onToggleCamera,
  onTriggerSoundboard,
  customSounds = [],
  onTriggerCustomSound,
  onUploadCustomSound,
  onSelectPerson,
}: VoiceStagePanelProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [soundboardOpen, setSoundboardOpen] = useState(false);
  const soundFileRef = useRef<HTMLInputElement | null>(null);
  const [focusedStreamKey, setFocusedStreamKey] = useState<string | null>(null);

  const remoteScreens = remotes.filter((r) => r.screenStream);
  const remoteCameras = remotes.filter((r) => r.cameraStream);
  const hasAnyStream =
    Boolean(localScreen) ||
    Boolean(localCamera) ||
    remoteScreens.length > 0 ||
    remoteCameras.length > 0;

  return (
    <section className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-4 py-3">
      {/* Cabeçalho ajustável do Palco de Voz */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[var(--status-success-soft)] text-[var(--status-success-text)]">
            <Volume2 className="h-4 w-4" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display text-xs font-extrabold text-[var(--text-primary)]">
                {channel.name}
              </span>
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2 py-0.5 font-mono-data text-[10px] font-bold text-[var(--text-muted)]">
                {peers.length} {peers.length === 1 ? "pessoa" : "pessoas"}
              </span>
              <span
                title={
                  engineMode === "sfu"
                    ? "Conectado via servidor SFU LiveKit (alta escala 10+ pessoas)"
                    : "Conectado via P2P HD Opus"
                }
                className={`hidden rounded-full px-2 py-0.5 font-mono-data text-[10px] font-bold sm:inline-block ${
                  engineMode === "sfu"
                    ? "bg-[var(--status-success-soft)] text-[var(--status-success-text)]"
                    : "bg-[var(--accent-soft)] text-[var(--accent-text)]"
                }`}
              >
                {engineMode === "sfu" ? "SFU PRO" : "OPUS HD"}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onToggleCamera ? (
            <button
              type="button"
              onClick={onToggleCamera}
              title={localCamera ? "Desligar câmera" : "Ligar câmera"}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold transition cursor-pointer ${
                localCamera
                  ? "bg-[#22C55E] text-white hover:opacity-90"
                  : "border border-[var(--border-strong)] bg-[var(--surface-card)] text-[var(--text-primary)] hover:border-[#0066FF]"
              }`}
            >
              {localCamera ? (
                <VideoOff className="h-3.5 w-3.5" />
              ) : (
                <Video className="h-3.5 w-3.5 text-[var(--accent-text)]" />
              )}
              <span className="hidden sm:inline">
                {localCamera ? "Parar Câmera" : "Câmera"}
              </span>
            </button>
          ) : null}

          {onTriggerSoundboard ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setSoundboardOpen((v) => !v)}
                title="Soundboard do Squad"
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition cursor-pointer ${
                  soundboardOpen
                    ? "border-[#0066FF] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                    : "border-[var(--border-strong)] bg-[var(--surface-card)] text-[var(--text-primary)] hover:border-[#0066FF]"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                <span className="hidden sm:inline">Soundboard</span>
              </button>
              {soundboardOpen ? (
                <div className="absolute right-0 z-30 mt-2 w-60 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-card)] p-2.5 shadow-2xl">
                  <p className="mb-2 px-1 text-[10px] font-extrabold tracking-wider text-[var(--text-muted)] uppercase">
                    Soundboard da Call
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {SOUNDBOARD_CLIPS.map((clip) => (
                      <button
                        key={clip.id}
                        type="button"
                        onClick={() => {
                          onTriggerSoundboard(clip.id);
                          setSoundboardOpen(false);
                        }}
                        className="flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2.5 py-2 text-xs font-bold text-[var(--text-primary)] transition hover:border-[#0066FF] hover:bg-[var(--accent-soft)] cursor-pointer"
                      >
                        <span>{clip.emoji}</span>
                        <span>{clip.label}</span>
                      </button>
                    ))}
                    {customSounds.map((cs) => (
                      <button
                        key={cs.id}
                        type="button"
                        onClick={() => {
                          onTriggerCustomSound?.(cs);
                          setSoundboardOpen(false);
                        }}
                        className="flex items-center gap-1.5 rounded-xl border border-[var(--accent-border)] bg-[var(--accent-soft)]/50 px-2.5 py-2 text-xs font-bold text-[var(--text-primary)] transition hover:border-[#0066FF] cursor-pointer"
                      >
                        <span>{cs.emoji}</span>
                        <span className="truncate">{cs.name}</span>
                      </button>
                    ))}
                  </div>
                  {onUploadCustomSound ? (
                    <div className="mt-2 border-t border-[var(--border-subtle)] pt-2">
                      <input
                        ref={soundFileRef}
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void onUploadCustomSound(file);
                          e.target.value = "";
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => soundFileRef.current?.click()}
                        className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--border-strong)] text-[11px] font-bold text-[var(--text-secondary)] hover:border-[#0066FF] hover:text-[var(--accent-text)] cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Subir áudio (.mp3/.wav)
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {localScreen ? (
            <button
              type="button"
              onClick={onStopScreenShare}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#F83A3A] px-3.5 text-xs font-bold text-white transition hover:opacity-90 cursor-pointer"
            >
              <MonitorOff className="h-3.5 w-3.5" />
              Parar Transmissão
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenGoLive}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--surface-card)] px-3.5 text-xs font-bold text-[var(--text-primary)] transition hover:border-[#0066FF] hover:text-[var(--accent-text)] cursor-pointer"
            >
              <Monitor className="h-3.5 w-3.5 text-[var(--accent-text)]" />
              Transmitir 1080p
            </button>
          )}

          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            title={collapsed ? "Expandir palco de voz" : "Recolher palco de voz"}
            aria-label={collapsed ? "Expandir palco" : "Recolher palco"}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {collapsed ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronUp className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {!collapsed ? (
        <div className="mt-3 space-y-3">
          {/* Streams de Tela Compartilhada (Modo Cinema clicável) */}
          {hasAnyStream ? (
            <div className="grid gap-3 md:grid-cols-2">
              {localCamera ? (
                <StreamTile
                  stream={localCamera}
                  label={`Câmera · ${myName} (Você)`}
                  muted
                  focused={focusedStreamKey === "local-cam"}
                  onToggleFocus={() =>
                    setFocusedStreamKey((prev) =>
                      prev === "local-cam" ? null : "local-cam"
                    )
                  }
                />
              ) : null}
              {remoteCameras.map((r) => {
                const p = peers.find((x) => x.userId === r.userId);
                return r.cameraStream ? (
                  <StreamTile
                    key={`cam-${r.userId}`}
                    stream={r.cameraStream}
                    label={`Câmera · ${p?.name ?? "Amigo"}`}
                    focused={focusedStreamKey === `cam-${r.userId}`}
                    onToggleFocus={() =>
                      setFocusedStreamKey((prev) =>
                        prev === `cam-${r.userId}` ? null : `cam-${r.userId}`
                      )
                    }
                  />
                ) : null;
              })}
              {localScreen ? (
                <StreamTile
                  stream={localScreen}
                  label={`${myName} (Você)`}
                  muted
                  focused={focusedStreamKey === "local"}
                  onToggleFocus={() =>
                    setFocusedStreamKey((prev) =>
                      prev === "local" ? null : "local"
                    )
                  }
                />
              ) : null}
              {remoteScreens.map((r) => {
                const p = peers.find((x) => x.userId === r.userId);
                return r.screenStream ? (
                  <StreamTile
                    key={r.userId}
                    stream={r.screenStream}
                    label={p?.name ?? "Amigo"}
                    focused={focusedStreamKey === r.userId}
                    onToggleFocus={() =>
                      setFocusedStreamKey((prev) =>
                        prev === r.userId ? null : r.userId
                      )
                    }
                  />
                ) : null;
              })}
            </div>
          ) : null}

          {/* Grade Responsiva de Participantes (suporta 10+ pessoas sem quebrar layout) */}
          <div className="grid max-h-[190px] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {peers.map((p) => {
              const isSpeaking = Boolean(speakingPeers[p.userId]);
              const isMe = p.userId === myUserId;
              const remoteState = !isMe
                ? remotes.find((r) => r.userId === p.userId)
                : null;
              return (
                <button
                  key={p.userId}
                  type="button"
                  onClick={() => onSelectPerson(p.userId)}
                  title="Clique para ajustar volume (0–200%), mutar ou mover"
                  className={`flex items-center gap-2.5 rounded-2xl border p-2 text-left text-xs font-bold transition-all duration-200 cursor-pointer ${
                    isSpeaking
                      ? "border-[#22C55E]/70 bg-[#22C55E]/12 text-[var(--text-primary)] shadow-[0_0_20px_-4px_rgba(34,197,94,0.55)]"
                      : "border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-primary)] hover:border-[#0066FF]"
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold text-white transition-all duration-200 ${
                      isSpeaking
                        ? "speaking-ring-active ring-2 ring-[#22C55E] ring-offset-2 ring-offset-[var(--surface-card)]"
                        : ""
                    }`}
                    style={{ backgroundColor: p.avatarColor }}
                  >
                    {p.name.charAt(0).toUpperCase()}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate">{p.name}</span>
                      {peerVolumes[p.userId] !== undefined &&
                      peerVolumes[p.userId] !== 100 ? (
                        <span className="font-mono-data text-xs text-[var(--accent-text)]">
                          {peerVolumes[p.userId]}%
                        </span>
                      ) : null}
                    </div>
                    <p
                      className={`truncate text-xs font-semibold ${
                        isSpeaking
                          ? "text-[#4ade80]"
                          : p.muted
                          ? "text-[var(--status-danger-text)]"
                          : remoteState?.connectionState === "failed"
                          ? "text-[var(--status-danger-text)]"
                          : !isMe &&
                            (!remoteState ||
                              remoteState.connectionState === "connecting")
                          ? "text-[var(--status-warning-text)]"
                          : "text-[var(--text-muted)]"
                      }`}
                    >
                      {isSpeaking
                        ? isMe
                          ? "Falando..."
                          : "Ouvindo agora"
                        : p.muted
                        ? "Mutado"
                        : isMe
                        ? "Pronto"
                        : remoteState?.connectionState === "failed"
                        ? "Reconectando..."
                        : remoteState?.connectionState === "connected" ||
                          remoteState?.audioStream
                        ? "Conectado"
                        : "Conectando..."}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <SpeakingBars active={isSpeaking} />
                    {peerLocalMuted[p.userId] ? (
                      <VolumeX className="h-3.5 w-3.5 text-[var(--status-warning-text)]" />
                    ) : null}
                    {p.muted ? (
                      <MicOff className="h-3.5 w-3.5 text-[var(--status-danger-text)]" />
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
}
