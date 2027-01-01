"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRightLeft,
  BarChart2,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Gamepad2,
  Ghost,
  GripVertical,
  Hash,
  HeadphoneOff,
  Headphones,
  ImagePlus,
  Lock,
  LogOut,
  Maximize2,
  Menu,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  MonitorOff,
  Paperclip,
  Pencil,
  PhoneOff,
  Pin,
  Play,
  Plus,
  RefreshCw,
  Reply,
  Search,
  Send,
  Settings,
  Shield,
  Signal,
  Smile,
  Sun,
  Moon,
  Trash2,
  Tv,
  UserMinus,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { FriendsDmView } from "@/components/friends-dm-view";
import { GameHubView } from "@/components/game-hub-view";
import { usePulse } from "@/components/pulse-providers";
import {
  QuickSwitcherModal,
  type CrossServerChannelItem,
} from "@/components/quick-switcher-modal";
import { RichMessageContent } from "@/components/rich-message-content";
import { ScreenShareModal } from "@/components/screen-share-modal";
import { ServerSearchModal } from "@/components/server-search-modal";
import { SquadEventsModal } from "@/components/squad-events-modal";
import { UserSettingsModal } from "@/components/user-settings-modal";
import { VoiceStagePanel } from "@/components/voice-stage-panel";
import {
  DEFAULT_AUDIO_SETTINGS,
  formatKeyCode,
  loadAudioSettings,
  saveAudioSettings,
  type PulseAudioSettings,
} from "@/lib/audio-settings";
import { compressImageFile } from "@/lib/image-utils";
import {
  playAudioDataUrl,
  playPulseSfx,
  playSoundboardClip,
  type SoundboardClipId,
} from "@/lib/sound-effects";
import type {
  ChannelDto,
  CustomSoundDto,
  GameShortcutDto,
  MemberDto,
  MessageDto,
  MessageReactionDto,
  ServerDto,
  ServerRoleDto,
  VoiceParticipantDto,
  WatchPartyState,
} from "@/lib/types";
import {
  createPulseVoiceSession,
  type VoiceConnectionQuality,
  type VoiceSessionController,
} from "@/lib/voice-engine";
import type {
  RemoteMediaState,
  ScreenShareOptions,
} from "@/lib/webrtc-room";

const QUICK_REACTIONS = ["🔥", "🎮", "😂", "👍", "❤️"];

const EMOJI_PICKER_LIST = [
  "😂", "🔥", "🎮", "🏆", "💀", "❤️", "👍", "👎",
  "😎", "🤯", "🫡", "🤝", "⚡", "🎉", "👀", "🙏",
  "😭", "😡", "🤔", "🚀", "💎", "👑", "🎯", "🔊",
];

function doesMessageMentionUser(content: string, userName: string): boolean {
  if (!content) return false;
  const lower = content.toLowerCase();
  if (lower.includes("@everyone") || lower.includes("@todos")) return true;
  const cleanName = userName.trim().toLowerCase();
  if (!cleanName) return false;
  const firstWord = cleanName.split(/\s+/)[0];
  return (
    lower.includes(`@${cleanName}`) ||
    (firstWord.length >= 2 && lower.includes(`@${firstWord}`))
  );
}

function renderMessageWithMentions(content: string, myName: string) {
  const parts = content.split(/(@[\p{L}\p{N}_.-]+)/gu);
  return parts.map((part, idx) => {
    if (!part.startsWith("@") || part.length < 2) return part;
    const isMe = doesMessageMentionUser(part, myName);
    return (
      <span
        key={idx}
        className={`rounded px-1 py-0.5 font-bold ${
          isMe
            ? "bg-amber-500/25 text-amber-300"
            : "bg-[#0066FF]/20 text-[#60a5fa]"
        }`}
      >
        {part}
      </span>
    );
  });
}

function detectWatchPartyPlatform(rawUrl: string): {
  label: "YouTube" | "Twitch" | "Vimeo" | "Vídeo MP4" | "Web";
  badgeClass: string;
} {
  const lower = rawUrl.trim().toLowerCase();
  if (lower.includes("youtube.com") || lower.includes("youtu.be")) {
    return {
      label: "YouTube",
      badgeClass:
        "border border-[#F83A3A]/35 bg-[#F83A3A]/15 text-[#fb7185]",
    };
  }
  if (lower.includes("twitch.tv")) {
    return {
      label: "Twitch",
      badgeClass:
        "border border-purple-400/35 bg-purple-500/15 text-purple-300",
    };
  }
  if (lower.includes("vimeo.com")) {
    return {
      label: "Vimeo",
      badgeClass:
        "border border-sky-400/35 bg-sky-500/15 text-sky-300",
    };
  }
  if (/\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(lower)) {
    return {
      label: "Vídeo MP4",
      badgeClass:
        "border border-[#22C55E]/35 bg-[#22C55E]/15 text-[#4ade80]",
    };
  }
  return {
    label: "Web",
    badgeClass:
      "border border-[#0066FF]/35 bg-[#0066FF]/15 text-[#60a5fa]",
  };
}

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

function RemoteAudioPlayer({
  stream,
  deafened,
  volumePct = 100,
  localMuted = false,
  outputDeviceId = "",
  onSpeakingChange,
}: {
  stream: MediaStream;
  deafened: boolean;
  volumePct?: number;
  localMuted?: boolean;
  outputDeviceId?: string;
  onSpeakingChange?: (speaking: boolean) => void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const onSpeakingRef = useRef(onSpeakingChange);
  onSpeakingRef.current = onSpeakingChange;

  // Detector de fala remoto (AnalyserNode passivo — não interfere no áudio)
  useEffect(() => {
    let closed = false;
    let vadCtx: AudioContext | null = null;
    let timer: number | null = null;
    let speaking = false;
    let lastSpoke = 0;

    if (deafened || localMuted || volumePct <= 0) {
      onSpeakingRef.current?.(false);
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      vadCtx = new AudioCtx();
      const src = vadCtx.createMediaStreamSource(stream);
      const analyser = vadCtx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);

      const buf = new Uint8Array(analyser.fftSize);
      timer = window.setInterval(() => {
        if (closed) return;
        if (vadCtx?.state === "suspended") {
          void vadCtx.resume().catch(() => undefined);
        }
        analyser.getByteTimeDomainData(buf);
        let sumSq = 0;
        for (let i = 0; i < buf.length; i++) {
          const norm = (buf[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / buf.length);
        const now = Date.now();
        if (rms > 0.014) {
          lastSpoke = now;
          if (!speaking) {
            speaking = true;
            onSpeakingRef.current?.(true);
          }
        } else if (speaking && now - lastSpoke > 260) {
          speaking = false;
          onSpeakingRef.current?.(false);
        }
      }, 90);
    } catch {
      // noop
    }

    return () => {
      closed = true;
      if (timer) window.clearInterval(timer);
      if (vadCtx) void vadCtx.close().catch(() => undefined);
      onSpeakingRef.current?.(false);
    };
  }, [stream, deafened, localMuted, volumePct]);

  // 1. Sempre anexa o stream ao <audio> nativo + desbloqueio automático de autoplay
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.srcObject = stream;

    const tryPlay = () => {
      el.play().catch(() => undefined);
    };
    tryPlay();

    const unlock = () => {
      tryPlay();
      if (ctxRef.current?.state === "suspended") {
        void ctxRef.current.resume().catch(() => undefined);
      }
    };
    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock, { passive: true });

    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      el.srcObject = null;
    };
  }, [stream]);

  // Aplica dispositivo de saída (fone/caixa) quando suportado pelo navegador
  useEffect(() => {
    const el = audioRef.current as
      | (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> })
      | null;
    if (el?.setSinkId && outputDeviceId) {
      el.setSinkId(outputDeviceId).catch(() => undefined);
    }
  }, [outputDeviceId, stream]);

  // 2. Usa <audio> nativo para 0–100% (100% confiável) e Web Audio GainNode apenas para boost > 100%
  useEffect(() => {
    const el = audioRef.current;
    const isSilenced = deafened || localMuted || volumePct <= 0;
    const needsBoost = !isSilenced && volumePct > 100;

    if (!needsBoost) {
      // Desliga GainNode se existia e devolve o áudio direto ao <audio> nativo
      if (gainRef.current) {
        gainRef.current.gain.value = 0;
      }
      if (el) {
        el.muted = isSilenced;
        el.volume = Math.max(0, Math.min(1, volumePct / 100));
        if (!isSilenced) el.play().catch(() => undefined);
      }
      return;
    }

    // Modo Boost (105%–200%): mantém <audio muted> rodando para decodificar WebRTC no Chrome
    // e amplifica pelo GainNode
    if (el) {
      el.muted = true;
      el.play().catch(() => undefined);
    }

    if (!ctxRef.current) {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const ctx = new AudioCtx();
        const src = ctx.createMediaStreamSource(stream);
        const gain = ctx.createGain();
        src.connect(gain);
        gain.connect(ctx.destination);
        ctxRef.current = ctx;
        gainRef.current = gain;
      } catch {
        // Fallback: se AudioContext falhar, toca em 100% no <audio> nativo
        if (el) {
          el.muted = false;
          el.volume = 1;
        }
        return;
      }
    }

    if (gainRef.current) {
      gainRef.current.gain.value = Math.min(2, volumePct / 100);
    }
    if (ctxRef.current?.state === "suspended") {
      void ctxRef.current.resume();
    }
  }, [stream, deafened, localMuted, volumePct]);

  // Limpa AudioContext ao desmontar ou trocar stream
  useEffect(() => {
    return () => {
      try {
        void ctxRef.current?.close();
      } catch {
        // noop
      }
      ctxRef.current = null;
      gainRef.current = null;
    };
  }, [stream]);

  return <audio ref={audioRef} autoPlay playsInline />;
}

export function PulseWorkspace() {
  const { user, setUser, theme, toggleTheme, toast } = usePulse();
  const isDark = theme === "dark";

  const [servers, setServers] = useState<ServerDto[]>([]);
  const [activeServerId, setActiveServerId] = useState<string | null>(null);
  const [channels, setChannels] = useState<ChannelDto[]>([]);
  const [members, setMembers] = useState<MemberDto[]>([]);
  const [voiceParticipants, setVoiceParticipants] = useState<
    VoiceParticipantDto[]
  >([]);
  const [activeTextChannelId, setActiveTextChannelId] = useState<string | null>(
    null
  );
  const [messages, setMessages] = useState<MessageDto[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  // Jogos & Navegação Principal ("server" | "games" | "home" para Amigos & DMs)
  const [games, setGames] = useState<GameShortcutDto[]>([]);
  const [viewMode, setViewMode] = useState<"server" | "games" | "home">("server");
  const [pendingFriendCount, setPendingFriendCount] = useState(0);

  // Interatividade do Chat (Responder, Editar, Reações, Imagens, Menções, SSE, Digitando)
  const [replyingTo, setReplyingTo] = useState<MessageDto | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState("");
  const [draftImage, setDraftImage] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const composerTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [typingPeers, setTypingPeers] = useState<Record<string, string>>({});
  const [sseLive, setSseLive] = useState(false);
  const [pinsOpen, setPinsOpen] = useState(false);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [watchParty, setWatchParty] = useState<WatchPartyState | null>(null);
  const [watchPartyOpen, setWatchPartyOpen] = useState(false);
  const [watchPartyTheaterMode, setWatchPartyTheaterMode] = useState(false);
  const [watchPartyTheaterQueueOpen, setWatchPartyTheaterQueueOpen] = useState(false);
  const [copiedWatchLinkId, setCopiedWatchLinkId] = useState<string | null>(null);
  const [watchPartyUrl, setWatchPartyUrl] = useState("");
  const [watchPartyQueue, setWatchPartyQueue] = useState<Array<{ id: string; url: string; label: string }>>([]);
  const [watchPartyBusy, setWatchPartyBusy] = useState(false);
  const [quickSwitcherOpen, setQuickSwitcherOpen] = useState(false);
  const [allServerChannels, setAllServerChannels] = useState<CrossServerChannelItem[]>([]);
  const [eventsModalOpen, setEventsModalOpen] = useState(false);
  const [pollModalOpen, setPollModalOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [draftAttachment, setDraftAttachment] = useState<{
    name: string;
    url: string;
  } | null>(null);
  const [serverRoles, setServerRoles] = useState<ServerRoleDto[]>([]);
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleColor, setNewRoleColor] = useState("#0066FF");
  const [customSounds, setCustomSounds] = useState<CustomSoundDto[]>([]);
  const [editChannelTopic, setEditChannelTopic] = useState("");
  const [editChannelRoleId, setEditChannelRoleId] = useState<string>("");
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [textCatOpen, setTextCatOpen] = useState(true);
  const [serversLoaded, setServersLoaded] = useState(false);
  const [voiceCatOpen, setVoiceCatOpen] = useState(true);
  const [lastReadByChannel, setLastReadByChannel] = useState<Record<string, number>>({});
  const [installPromptEvent, setInstallPromptEvent] = useState<{
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
  } | null>(null);
  const [isInstalledPwa, setIsInstalledPwa] = useState(false);
  const [installHelpOpen, setInstallHelpOpen] = useState(false);
  const channelFileInputRef = useRef<HTMLInputElement | null>(null);

  // Captura evento nativo de instalação PWA (Chrome/Edge/Android/Desktop)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
    setIsInstalledPwa(standalone);

    if (new URLSearchParams(window.location.search).get("install") === "1" && !standalone) {
      setInstallHelpOpen(true);
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPromptEvent(
        e as unknown as {
          prompt: () => Promise<void>;
          userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
        }
      );
    };
    const onAppInstalled = () => {
      setIsInstalledPwa(true);
      setInstallPromptEvent(null);
      toast("Pulse instalado com sucesso!", "success");
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, [toast]);

  async function handleInstallPulseApp() {
    if (installPromptEvent) {
      await installPromptEvent.prompt();
      const choice = await installPromptEvent.userChoice.catch(() => ({
        outcome: "dismissed" as const,
      }));
      if (choice.outcome === "accepted") {
        setIsInstalledPwa(true);
        setInstallPromptEvent(null);
      }
      return;
    }
    setInstallHelpOpen(true);
  }

  // Registra Service Worker (/sw.js) para notificações push e carrega histórico de leitura
  useEffect(() => {
    if (typeof window === "undefined") return;
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
    try {
      const raw = localStorage.getItem("pulse_last_read_v1");
      if (raw) setLastReadByChannel(JSON.parse(raw) as Record<string, number>);
    } catch {
      // noop
    }
  }, []);

  const markChannelRead = useCallback((channelId: string) => {
    setLastReadByChannel((prev) => {
      const next = { ...prev, [channelId]: Date.now() };
      try {
        localStorage.setItem("pulse_last_read_v1", JSON.stringify(next));
      } catch {
        // noop
      }
      return next;
    });
  }, []);
  const generalFileInputRef = useRef<HTMLInputElement | null>(null);
  const customSoundsRef = useRef<CustomSoundDto[]>([]);
  const lastTypingSentRef = useRef(0);

  useEffect(() => {
    customSoundsRef.current = customSounds;
  }, [customSounds]);

  // Atalho global Ctrl+K / Cmd+K -> Quick Switcher
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setQuickSwitcherOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Fechar Lightbox de imagem com Esc
  useEffect(() => {
    if (!lightboxImage) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxImage(null);
      }
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [lightboxImage]);

  // Voz & Tela (Engine Híbrido LiveKit SFU + WebRTC P2P HD + Ping + Push-to-Talk + Webcam)
  const roomRef = useRef<VoiceSessionController | null>(null);
  const [voiceEngineMode, setVoiceEngineMode] = useState<"sfu" | "p2p">("p2p");
  const [voicePingMs, setVoicePingMs] = useState<number | null>(null);
  const [voiceQuality, setVoiceQuality] =
    useState<VoiceConnectionQuality>("unknown");
  const [pttActive, setPttActive] = useState(false);
  const [localCamera, setLocalCamera] = useState<MediaStream | null>(null);
  const [activeVoiceChannelId, setActiveVoiceChannelId] = useState<
    string | null
  >(null);
  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [localScreen, setLocalScreen] = useState<MediaStream | null>(null);
  const [remotes, setRemotes] = useState<RemoteMediaState[]>([]);
  const [speakingPeers, setSpeakingPeers] = useState<Record<string, boolean>>(
    {}
  );
  const [goLiveModalOpen, setGoLiveModalOpen] = useState(false);

  // Layout Ajustável, Busca no Chat, Drag-and-Drop de Canais & Edição de Canal
  const [showMembers, setShowMembers] = useState(true);
  const [chatSearch, setChatSearch] = useState("");
  const [draggingChannel, setDraggingChannel] = useState<{
    id: string;
    type: "text" | "voice";
  } | null>(null);
  const [dragOverChannelId, setDragOverChannelId] = useState<string | null>(
    null
  );
  const [editingChannel, setEditingChannel] = useState<ChannelDto | null>(null);
  const [editChannelName, setEditChannelName] = useState("");

  useEffect(() => {
    setEditChannelTopic(editingChannel?.topic ?? "");
    setEditChannelRoleId(editingChannel?.allowedRoleId ?? "");
  }, [editingChannel]);

  // Cache em memória para troca instantânea (0ms) de servidores e canais + prefetch no hover
  const serverCacheRef = useRef<
    Map<
      string,
      {
        channels: ChannelDto[];
        members: MemberDto[];
        voiceParticipants: VoiceParticipantDto[];
        roles: ServerRoleDto[];
      }
    >
  >(new Map());
  const messagesCacheRef = useRef<Map<string, MessageDto[]>>(new Map());
  const voiceOpIdRef = useRef(0);
  const activeVoiceChannelIdRef = useRef<string | null>(null);
  const activeServerIdRef = useRef<string | null>(null);
  const activeTextChannelIdRef = useRef<string | null>(null);

  useEffect(() => {
    activeServerIdRef.current = activeServerId;
  }, [activeServerId]);

  useEffect(() => {
    activeTextChannelIdRef.current = activeTextChannelId;
  }, [activeTextChannelId]);

  // Modais Servidor / Canal + Drawer Mobile
  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [serverModalTab, setServerModalTab] = useState<"create" | "join">(
    "create"
  );
  const [newServerName, setNewServerName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [channelModalType, setChannelModalType] = useState<
    "text" | "voice" | null
  >(null);
  const [newChannelName, setNewChannelName] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Configurações do Squad (renomear, regenerar convite, deletar squad)
  const [serverSettingsOpen, setServerSettingsOpen] = useState(false);
  const [editServerName, setEditServerName] = useState("");
  const [confirmDeleteServer, setConfirmDeleteServer] = useState(false);

  // Controle Individual de Áudio (0–200% + Mute Local) e Moderação por Pessoa
  const [peerVolumes, setPeerVolumes] = useState<Record<string, number>>({});
  const [peerLocalMuted, setPeerLocalMuted] = useState<Record<string, boolean>>(
    {}
  );
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);

  // Menu de Configurações do Usuário (Perfil, Voz & Áudio, Aparência) + Steam
  const [userSettingsOpen, setUserSettingsOpen] = useState(false);
  const [importingSteam, setImportingSteam] = useState(false);
  const [audioSettings, setAudioSettings] = useState<PulseAudioSettings>(
    DEFAULT_AUDIO_SETTINGS
  );

  useEffect(() => {
    setAudioSettings(loadAudioSettings());
  }, []);

  // Feedback pós-callback do Steam OpenID (?steam=connected)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const status = url.searchParams.get("steam");
    if (!status) return;
    url.searchParams.delete("steam");
    window.history.replaceState({}, "", url.pathname + url.search);

    if (status === "connected") {
      toast("Conta Steam conectada com sucesso!", "success");
      setViewMode("games");
      fetch("/api/auth/me", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { user?: typeof user } | null) => {
          if (d?.user) setUser(d.user);
        })
        .catch(() => undefined);
    } else if (status === "cancelled") {
      toast("Conexão com a Steam cancelada.", "info");
    } else if (status === "invalid" || status === "error") {
      toast("Não foi possível validar o login da Steam. Tente novamente.", "error");
    }
  }, [setUser, toast]);

  // Sincroniza "Jogando agora" automaticamente pela Steam (quando STEAM_API_KEY está ativa)
  useEffect(() => {
    if (!user?.steamId) return;
    const syncPresence = async () => {
      try {
        const res = await fetch("/api/steam/presence", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as {
          synced?: boolean;
          currentGame?: string | null;
        };
        if (data.synced && data.currentGame !== user.currentGame) {
          setUser({ ...user, currentGame: data.currentGame ?? null });
        }
      } catch {
        // noop
      }
    };
    void syncPresence();
    const id = window.setInterval(() => void syncPresence(), 45_000);
    return () => window.clearInterval(id);
  }, [user, setUser]);

  async function handleImportSteamGames() {
    if (importingSteam) return;
    setImportingSteam(true);
    try {
      const res = await fetch("/api/steam/import", { method: "POST" });
      const data = (await res.json()) as {
        importedCount?: number;
        totalSteamGames?: number;
        games?: GameShortcutDto[];
        detail?: string;
      };
      if (!res.ok) {
        toast(data.detail || "Não foi possível importar da Steam.", "error");
        return;
      }
      if (data.games) setGames(data.games);
      toast(
        data.importedCount && data.importedCount > 0
          ? `${data.importedCount} jogos importados da sua Steam!`
          : `Biblioteca sincronizada (${data.totalSteamGames ?? 0} jogos na Steam)!`,
        "success"
      );
    } finally {
      setImportingSteam(false);
    }
  }

  async function handleDisconnectSteam() {
    const res = await fetch("/api/steam/connect", { method: "DELETE" });
    if (res.ok) {
      const data = (await res.json()) as { user?: typeof user };
      if (data.user) setUser(data.user);
      toast("Conta Steam desconectada.", "info");
    }
  }

  function handleUpdateAudioSettings(next: PulseAudioSettings) {
    setAudioSettings(next);
    saveAudioSettings(next);
  }

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const activeServer = useMemo(
    () => servers.find((s) => s.id === activeServerId) ?? null,
    [servers, activeServerId]
  );

  const textChannels = useMemo(
    () => channels.filter((c) => c.type === "text"),
    [channels]
  );
  const voiceChannels = useMemo(
    () => channels.filter((c) => c.type === "voice"),
    [channels]
  );
  const activeTextChannel = useMemo(
    () => textChannels.find((c) => c.id === activeTextChannelId) ?? null,
    [textChannels, activeTextChannelId]
  );
  const activeVoiceChannel = useMemo(
    () => voiceChannels.find((c) => c.id === activeVoiceChannelId) ?? null,
    [voiceChannels, activeVoiceChannelId]
  );

  // 1. Carrega servidores e biblioteca de jogos
  const loadServers = useCallback(async () => {
    try {
      const [srvRes, gamesRes] = await Promise.all([
        fetch("/api/servers", { cache: "no-store" }),
        fetch("/api/games", { cache: "no-store" }),
      ]);
      if (srvRes.ok) {
        const d = (await srvRes.json()) as { servers?: ServerDto[] };
        const list = d.servers ?? [];
        setServers(list);
        if (list.length > 0) {
          setActiveServerId((prev) =>
            prev && list.some((s) => s.id === prev) ? prev : list[0].id
          );
        }
      }
      if (gamesRes.ok) {
        const d = (await gamesRes.json()) as { games?: GameShortcutDto[] };
        setGames(d.games ?? []);
      }
    } finally {
      setServersLoaded(true);
    }
  }, []);

  useEffect(() => {
    void loadServers();
  }, [loadServers]);

  // 2. Carrega canais, membros e participantes de voz do servidor ativo (com cache 0ms + polling 4s)
  const fetchServerData = useCallback(async (serverId: string) => {
    const res = await fetch(`/api/servers/${serverId}`, { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      channels?: ChannelDto[];
      members?: MemberDto[];
      voiceParticipants?: VoiceParticipantDto[];
      roles?: ServerRoleDto[];
    };
    const seenVoice = new Set<string>();
    const dedupVoice = (data.voiceParticipants ?? []).filter((vp) => {
      if (seenVoice.has(vp.userId)) return false;
      seenVoice.add(vp.userId);
      return true;
    });
    const entry = {
      channels: data.channels ?? [],
      members: data.members ?? [],
      voiceParticipants: dedupVoice,
      roles: data.roles ?? [],
    };
    serverCacheRef.current.set(serverId, entry);
    return entry;
  }, []);

  // Carrega canais de todos os servidores para busca instantânea no Quick Switcher
  useEffect(() => {
    if (!quickSwitcherOpen || servers.length === 0) return;
    let cancelled = false;

    const rebuildList = () => {
      const collected: CrossServerChannelItem[] = [];
      for (const srv of servers) {
        const cached = serverCacheRef.current.get(srv.id);
        if (cached) {
          for (const ch of cached.channels) {
            collected.push({
              serverId: srv.id,
              serverName: srv.name,
              channel: ch,
            });
          }
        }
      }
      if (!cancelled) setAllServerChannels(collected);
    };

    rebuildList();

    const missing = servers.filter((srv) => !serverCacheRef.current.has(srv.id));
    if (missing.length > 0) {
      void Promise.all(
        missing.map((srv) => fetchServerData(srv.id).catch(() => null))
      ).then(() => {
        if (!cancelled) rebuildList();
      });
    }

    return () => {
      cancelled = true;
    };
  }, [quickSwitcherOpen, servers, fetchServerData]);

  const reconcileSelfVoice = useCallback(
    (list: VoiceParticipantDto[]): VoiceParticipantDto[] => {
      if (!user) return list;
      const myCh = activeVoiceChannelIdRef.current;
      const withoutMe = list.filter((p) => p.userId !== user.id);
      if (!myCh) return withoutMe;
      const existingMe = list.find(
        (p) => p.userId === user.id && p.channelId === myCh
      );
      return [
        ...withoutMe,
        existingMe ?? {
          channelId: myCh,
          userId: user.id,
          name: user.name,
          avatarColor: user.avatarColor,
          muted,
          deafened,
          screenSharing: Boolean(localScreen),
          currentGame: user.currentGame,
        },
      ];
    },
    [user, muted, deafened, localScreen]
  );

  const loadServerState = useCallback(
    async (serverId: string) => {
      const entry = await fetchServerData(serverId);
      if (!entry || activeServerIdRef.current !== serverId) return;
      setChannels(entry.channels);
      setMembers(entry.members);
      setServerRoles(entry.roles);
      setVoiceParticipants(reconcileSelfVoice(entry.voiceParticipants));
      const firstText = entry.channels.find((c) => c.type === "text");
      setActiveTextChannelId((prev) => {
        const next =
          prev && entry.channels.some((c) => c.id === prev && c.type === "text")
            ? prev
            : firstText?.id ?? null;
        activeTextChannelIdRef.current = next;
        return next;
      });
    },
    [fetchServerData, reconcileSelfVoice]
  );

  // Troca instantânea (0ms) de servidor usando cache em memória (sem vazamento de dados do servidor anterior)
  const handleSelectServer = useCallback((serverId: string) => {
    activeServerIdRef.current = serverId;
    setActiveServerId(serverId);
    setViewMode("server");
    setMobileMenuOpen(false);
    setChatSearch("");
    setReplyingTo(null);

    const cached = serverCacheRef.current.get(serverId);
    if (cached) {
      setChannels(cached.channels);
      setMembers(cached.members);
      setVoiceParticipants(reconcileSelfVoice(cached.voiceParticipants));
      const firstText = cached.channels.find((c) => c.type === "text");
      const nextTextId = firstText?.id ?? null;
      activeTextChannelIdRef.current = nextTextId;
      setActiveTextChannelId(nextTextId);
      setMessages(
        nextTextId ? (messagesCacheRef.current.get(nextTextId) ?? []) : []
      );
    } else {
      activeTextChannelIdRef.current = null;
      setActiveTextChannelId(null);
      setMessages([]);
    }
  }, [reconcileSelfVoice]);

  useEffect(() => {
    if (!activeServerId) return;
    void loadServerState(activeServerId);
    fetch(`/api/servers/${activeServerId}/sounds`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { sounds?: CustomSoundDto[] } | null) => {
        if (d?.sounds) setCustomSounds(d.sounds);
      })
      .catch(() => undefined);
    const id = window.setInterval(() => {
      void loadServerState(activeServerId);
    }, 4000);
    return () => window.clearInterval(id);
  }, [activeServerId, loadServerState]);

  // 3. Carrega mensagens do canal de texto ativo (com cache 0ms + guarda contra respostas atrasadas)
  const fetchChannelMessages = useCallback(async (channelId: string) => {
    const res = await fetch(`/api/channels/${channelId}/messages`, {
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { messages?: MessageDto[] };
    const list = data.messages ?? [];
    messagesCacheRef.current.set(channelId, list);
    return list;
  }, []);

  const loadMessages = useCallback(
    async (channelId: string) => {
      const list = await fetchChannelMessages(channelId);
      if (list && activeTextChannelIdRef.current === channelId) {
        setMessages(list);
      }
    },
    [fetchChannelMessages]
  );

  const handleSelectTextChannel = useCallback(
    (channelId: string) => {
      activeTextChannelIdRef.current = channelId;
      setActiveTextChannelId(channelId);
      setMobileMenuOpen(false);
      setReplyingTo(null);
      setMessages(messagesCacheRef.current.get(channelId) ?? []);
      markChannelRead(channelId);
    },
    [markChannelRead]
  );

  // 4. Chat em tempo real via SSE (sem polling de 2s!) + indicador de "digitando..." + som de menção
  useEffect(() => {
    if (!activeTextChannelId) {
      setSseLive(false);
      return;
    }
    const cached = messagesCacheRef.current.get(activeTextChannelId);
    if (cached) setMessages(cached);
    void loadMessages(activeTextChannelId);
    setTypingPeers({});

    const channelId = activeTextChannelId;
    const typingTimeouts = new Map<string, number>();
    const es = new EventSource(`/api/channels/${channelId}/stream`);

    es.addEventListener("connected", () => {
      if (activeTextChannelIdRef.current === channelId) setSseLive(true);
    });

    es.addEventListener("message", (ev) => {
      if (activeTextChannelIdRef.current !== channelId) return;
      try {
        const msg = JSON.parse((ev as MessageEvent).data) as MessageDto;
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          const next = [...prev, msg];
          messagesCacheRef.current.set(channelId, next);
          return next;
        });
        if (user && msg.userId !== user.id) {
          if (doesMessageMentionUser(msg.content, user.name)) {
            playPulseSfx("mention", audioSettings.uiSounds);
            toast(`${msg.authorName} mencionou você!`, "info");
            if (
              typeof document !== "undefined" &&
              document.hidden &&
              typeof Notification !== "undefined" &&
              Notification.permission === "granted"
            ) {
              new Notification(`Pulse · ${msg.authorName} mencionou você`, {
                body: msg.content || "📷 Enviou uma imagem",
                icon: "/icon.svg",
              });
            }
          } else {
            playPulseSfx("message", audioSettings.uiSounds);
          }
        }
      } catch {
        // noop
      }
    });

    es.addEventListener("edit", (ev) => {
      if (activeTextChannelIdRef.current !== channelId) return;
      try {
        const payload = JSON.parse((ev as MessageEvent).data) as {
          id: string;
          content: string;
          editedAt: string;
        };
        setMessages((prev) => {
          const next = prev.map((m) =>
            m.id === payload.id
              ? { ...m, content: payload.content, editedAt: payload.editedAt }
              : m
          );
          messagesCacheRef.current.set(channelId, next);
          return next;
        });
      } catch {
        // noop
      }
    });

    es.addEventListener("delete", (ev) => {
      if (activeTextChannelIdRef.current !== channelId) return;
      try {
        const payload = JSON.parse((ev as MessageEvent).data) as { id: string };
        setMessages((prev) => {
          const next = prev.filter((m) => m.id !== payload.id);
          messagesCacheRef.current.set(channelId, next);
          return next;
        });
      } catch {
        // noop
      }
    });

    es.addEventListener("typing", (ev) => {
      if (activeTextChannelIdRef.current !== channelId) return;
      try {
        const payload = JSON.parse((ev as MessageEvent).data) as {
          userId: string;
          name: string;
        };
        if (user && payload.userId === user.id) return;
        setTypingPeers((prev) => ({ ...prev, [payload.userId]: payload.name }));
        const prevTimer = typingTimeouts.get(payload.userId);
        if (prevTimer) window.clearTimeout(prevTimer);
        const t = window.setTimeout(() => {
          setTypingPeers((prev) => {
            const copy = { ...prev };
            delete copy[payload.userId];
            return copy;
          });
        }, 3200);
        typingTimeouts.set(payload.userId, t);
      } catch {
        // noop
      }
    });

    es.addEventListener("pin", (ev) => {
      if (activeTextChannelIdRef.current !== channelId) return;
      try {
        const payload = JSON.parse((ev as MessageEvent).data) as {
          id: string;
          pinned: boolean;
        };
        setMessages((prev) => {
          const next = prev.map((m) =>
            m.id === payload.id ? { ...m, pinned: payload.pinned } : m
          );
          messagesCacheRef.current.set(channelId, next);
          return next;
        });
      } catch {
        // noop
      }
    });

    es.addEventListener("watch_party", (ev) => {
      if (activeTextChannelIdRef.current !== channelId) return;
      try {
        const payload = JSON.parse((ev as MessageEvent).data) as WatchPartyState | null;
        setWatchParty(payload);
      } catch {
        // noop
      }
    });

    es.addEventListener("sync", () => {
      if (activeTextChannelIdRef.current === channelId) {
        void loadMessages(channelId);
      }
    });

    es.onerror = () => {
      setSseLive(false);
    };

    return () => {
      es.close();
      setSseLive(false);
      for (const t of typingTimeouts.values()) window.clearTimeout(t);
    };
  }, [activeTextChannelId, loadMessages, user, audioSettings.uiSounds, toast]);

  // Atalhos globais de Voz: Push-to-Talk + Alt+M (Mute) + Alt+D (Deafen)
  useEffect(() => {
    if (!activeVoiceChannelId) {
      setPttActive(false);
      return;
    }

    const isEditableTarget = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      return (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        el.isContentEditable
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;

      if (e.altKey && e.code === "KeyM" && !e.repeat) {
        e.preventDefault();
        const next = !muted;
        setMuted(next);
        roomRef.current?.setMuted(next);
        playPulseSfx(next ? "mute" : "unmute", audioSettings.uiSounds);
        return;
      }

      if (e.altKey && e.code === "KeyD" && !e.repeat) {
        e.preventDefault();
        const next = !deafened;
        setDeafened(next);
        if (next) setMuted(true);
        roomRef.current?.setDeafened(next);
        playPulseSfx(next ? "deafen" : "undeafen", audioSettings.uiSounds);
        return;
      }

      if (
        audioSettings.inputMode === "push_to_talk" &&
        e.code === audioSettings.pttKey &&
        !e.repeat &&
        !deafened
      ) {
        e.preventDefault();
        setPttActive(true);
        setMuted(false);
        roomRef.current?.setMuted(false);
        playPulseSfx("pttOn", audioSettings.uiSounds);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (
        audioSettings.inputMode === "push_to_talk" &&
        e.code === audioSettings.pttKey
      ) {
        setPttActive(false);
        setMuted(true);
        roomRef.current?.setMuted(true);
        playPulseSfx("pttOff", audioSettings.uiSounds);
      }
    };

    const onWindowBlur = () => {
      if (audioSettings.inputMode === "push_to_talk") {
        setPttActive(false);
        setMuted(true);
        roomRef.current?.setMuted(true);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onWindowBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onWindowBlur);
    };
  }, [
    activeVoiceChannelId,
    audioSettings.inputMode,
    audioSettings.pttKey,
    audioSettings.uiSounds,
    muted,
    deafened,
  ]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  // Limpa call ao fechar aba
  useEffect(() => {
    return () => {
      void roomRef.current?.leave();
    };
  }, []);

  // Ações de Voz & Tela (com opId monotônico: troca instantânea, zero duplicação, zero reconexão fantasma)
  async function handleJoinVoice(channelId: string) {
    if (!user) return;
    if (activeVoiceChannelIdRef.current === channelId) return;

    const opId = ++voiceOpIdRef.current;
    const prevRoom = roomRef.current;
    roomRef.current = null;
    activeVoiceChannelIdRef.current = channelId;

    // Atualização otimista imediata (0ms)
    const startMuted = audioSettings.inputMode === "push_to_talk";
    setActiveVoiceChannelId(channelId);
    setMuted(startMuted);
    setDeafened(false);
    setLocalScreen(null);
    setRemotes([]);
    setSpeakingPeers({});
    setVoicePingMs(null);
    setVoiceQuality("unknown");
    playPulseSfx("join", audioSettings.uiSounds);
    setVoiceParticipants((prev) => [
      ...prev.filter((p) => p.userId !== user.id),
      {
        channelId,
        userId: user.id,
        name: user.name,
        avatarColor: user.avatarColor,
        muted: startMuted,
        deafened: false,
        screenSharing: false,
        currentGame: user.currentGame,
      },
    ]);

    // Encerra a sala anterior sem esperar DELETE /api/voice (POST /api/voice da nova sala já move no banco)
    if (prevRoom) {
      await prevRoom.leave({ skipServerDelete: true }).catch(() => undefined);
    }

    // Se o usuário desconectou ou clicou em outra sala durante o await, aborta imediatamente
    if (voiceOpIdRef.current !== opId) return;

    const room = await createPulseVoiceSession({
      channelId,
      myUserId: user.id,
      audioSettings,
      onRemotesChange: (next) => {
        if (voiceOpIdRef.current === opId) setRemotes(next);
      },
      onParticipantsChange: (list) => {
        if (voiceOpIdRef.current !== opId) return;
        setVoiceParticipants((prev) => {
          const incomingIds = new Set(list.map((p) => p.userId));
          const others = prev.filter(
            (p) => p.channelId !== channelId && !incomingIds.has(p.userId)
          );
          return reconcileSelfVoice([...others, ...list]);
        });
      },
      onLocalScreenChange: (stream) => {
        if (voiceOpIdRef.current === opId) setLocalScreen(stream);
      },
      onLocalCameraChange: (stream) => {
        if (voiceOpIdRef.current === opId) setLocalCamera(stream);
      },
      onSoundboardClip: (clipId, fromName) => {
        if (voiceOpIdRef.current !== opId) return;
        playSoundboardClip(clipId, audioSettings.uiSounds);
        toast(`${fromName} tocou um efeito no Soundboard!`, "info");
      },
      onCustomSound: (soundId, fromName) => {
        if (voiceOpIdRef.current !== opId) return;
        const found = customSoundsRef.current.find((s) => s.id === soundId);
        if (found) {
          playAudioDataUrl(found.audioData, audioSettings.uiSounds);
          toast(`${fromName} tocou ${found.emoji} ${found.name}!`, "info");
        }
      },
      onMovedChannel: (newChannelId) => {
        if (voiceOpIdRef.current !== opId) return;
        toast("Você foi movido para outra sala de voz.", "info");
        void handleJoinVoice(newChannelId);
      },
      onForceDisconnect: () => {
        if (voiceOpIdRef.current !== opId) return;
        toast("Você foi desconectado da sala de voz.", "info");
        void handleLeaveVoice();
      },
      onServerMutedChange: (isServerMuted) => {
        if (voiceOpIdRef.current === opId && isServerMuted) setMuted(true);
      },
      onLocalSpeakingChange: (speaking) => {
        if (voiceOpIdRef.current !== opId) return;
        setSpeakingPeers((prev) =>
          prev[user.id] === speaking ? prev : { ...prev, [user.id]: speaking }
        );
      },
      onRemoteSpeakingMap: (map) => {
        if (voiceOpIdRef.current !== opId) return;
        setSpeakingPeers((prev) => ({ ...prev, ...map }));
      },
      onPingChange: (pingMs, quality) => {
        if (voiceOpIdRef.current !== opId) return;
        setVoicePingMs(pingMs);
        setVoiceQuality(quality);
      },
      onPeerPresenceSound: (kind) => {
        if (voiceOpIdRef.current !== opId) return;
        playPulseSfx(kind, audioSettings.uiSounds);
      },
    });

    // Checa de novo após pegar o token
    if (voiceOpIdRef.current !== opId) {
      void room.leave({ skipServerDelete: true });
      return;
    }

    roomRef.current = room;
    setVoiceEngineMode(room.mode);
    await room.join();

    // Se o usuário desconectou enquanto LiveKit estava conectando, derruba imediatamente!
    if (voiceOpIdRef.current !== opId) {
      if (roomRef.current === room) roomRef.current = null;
      void room.leave();
      return;
    }
  }

  async function handleLeaveVoice() {
    voiceOpIdRef.current += 1;
    activeVoiceChannelIdRef.current = null;
    const prevRoom = roomRef.current;
    roomRef.current = null;

    setActiveVoiceChannelId(null);
    setLocalScreen(null);
    setLocalCamera(null);
    setRemotes([]);
    setSpeakingPeers({});
    setVoicePingMs(null);
    setVoiceQuality("unknown");
    setPttActive(false);
    playPulseSfx("leave", audioSettings.uiSounds);
    if (user) {
      setVoiceParticipants((prev) => prev.filter((p) => p.userId !== user.id));
    }

    if (prevRoom) {
      await prevRoom.leave().catch(() => undefined);
    } else {
      await fetch("/api/voice", { method: "DELETE" }).catch(() => undefined);
    }
  }

  function handleToggleMute() {
    const next = !muted;
    setMuted(next);
    roomRef.current?.setMuted(next);
    playPulseSfx(next ? "mute" : "unmute", audioSettings.uiSounds);
  }

  function handleToggleDeafen() {
    const next = !deafened;
    setDeafened(next);
    if (next) setMuted(true);
    roomRef.current?.setDeafened(next);
    playPulseSfx(next ? "deafen" : "undeafen", audioSettings.uiSounds);
  }

  async function handleStartScreenShareWithOpts(opts: ScreenShareOptions) {
    if (!roomRef.current) return;
    const ok = await roomRef.current.startScreenShare(opts);
    if (ok) {
      toast(
        `Transmitindo tela em ${opts.resolution} · ${opts.fps} FPS!`,
        "success"
      );
    } else {
      toast(
        "Compartilhamento cancelado ou não suportado neste dispositivo.",
        "info"
      );
    }
  }

  async function handleToggleScreenShare() {
    if (!roomRef.current) return;
    if (localScreen) {
      await roomRef.current.stopScreenShare();
      toast("Compartilhamento de tela encerrado.", "info");
    } else {
      setGoLiveModalOpen(true);
    }
  }

  async function handleToggleCamera() {
    if (!roomRef.current) return;
    const next = !localCamera;
    const ok = await roomRef.current.setCameraEnabled(next);
    if (!ok && next) {
      toast("Não foi possível ligar a câmera. Verifique a permissão.", "error");
    }
  }

  function handleTriggerSoundboard(clipId: SoundboardClipId) {
    playSoundboardClip(clipId, audioSettings.uiSounds);
    roomRef.current?.sendSoundboardClip(clipId);
  }

  function handleTriggerCustomSound(sound: CustomSoundDto) {
    playAudioDataUrl(sound.audioData, audioSettings.uiSounds);
    roomRef.current?.sendCustomSound(sound.id);
  }

  async function handleUploadCustomSound(file: File) {
    if (!activeServerId) return;
    if (file.size > 500 * 1024) {
      toast("O áudio precisa ter no máximo 500 KB.", "error");
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const audioData = String(reader.result ?? "");
      const cleanName = file.name.replace(/\.[^.]+$/, "").slice(0, 20) || "Som";
      const res = await fetch(`/api/servers/${activeServerId}/sounds`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: cleanName, emoji: "🎵", audioData }),
      });
      if (res.ok) {
        const d = (await res.json()) as { sound?: CustomSoundDto };
        if (d.sound) {
          setCustomSounds((prev) => [d.sound!, ...prev]);
          toast(`Áudio "${d.sound.name}" adicionado ao Soundboard!`, "success");
        }
      } else {
        toast("Não foi possível enviar o áudio.", "error");
      }
    };
    reader.readAsDataURL(file);
  }

  function handleAttachGeneralFile(file: File) {
    if (file.size > 1_500_000) {
      toast("Arquivo muito grande (máximo 1.5 MB).", "error");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setDraftAttachment({
        name: file.name.slice(0, 120),
        url: String(reader.result ?? ""),
      });
    };
    reader.readAsDataURL(file);
  }

  async function handleCreatePoll(e: React.FormEvent) {
    e.preventDefault();
    if (!activeTextChannelId) return;
    const cleanOpts = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (!pollQuestion.trim() || cleanOpts.length < 2) {
      toast("Informe uma pergunta e pelo menos 2 opções.", "error");
      return;
    }
    const res = await fetch(`/api/channels/${activeTextChannelId}/polls`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question: pollQuestion.trim(),
        options: cleanOpts,
      }),
    });
    if (res.ok) {
      setPollQuestion("");
      setPollOptions(["", ""]);
      setPollModalOpen(false);
      toast("Enquete publicada no canal!", "success");
    }
  }

  async function handleVotePoll(pollId: string, optionIndex: number) {
    if (!activeTextChannelId) return;
    const res = await fetch(`/api/channels/${activeTextChannelId}/polls`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pollId, optionIndex }),
    });
    if (res.ok) {
      const data = (await res.json()) as { poll?: MessageDto["poll"] };
      if (data.poll) {
        setMessages((prev) =>
          prev.map((m) =>
            m.poll?.id === pollId ? { ...m, poll: data.poll } : m
          )
        );
      }
    }
  }

  async function handleCreateRole(e: React.FormEvent) {
    e.preventDefault();
    if (!activeServerId || newRoleName.trim().length < 2) return;
    const res = await fetch(`/api/servers/${activeServerId}/roles`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newRoleName.trim(), color: newRoleColor }),
    });
    if (res.ok) {
      setNewRoleName("");
      await loadServerState(activeServerId);
      toast("Cargo criado!", "success");
    }
  }

  async function handleToggleMemberRole(
    targetUserId: string,
    roleId: string,
    assigned: boolean
  ) {
    if (!activeServerId) return;
    const res = await fetch(`/api/servers/${activeServerId}/roles`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetUserId, roleId, assigned }),
    });
    if (res.ok) {
      await loadServerState(activeServerId);
    }
  }

  async function handleQuickAddFriend(targetUserId: string) {
    const res = await fetch("/api/friends", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: targetUserId }),
    });
    const d = (await res.json()) as { message?: string; detail?: string };
    toast(d.message || d.detail || "Pedido enviado!", res.ok ? "success" : "info");
  }

  async function handleQuickOpenDm(targetUserId: string) {
    const res = await fetch("/api/dm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ peerId: targetUserId }),
    });
    if (res.ok) {
      setSelectedPersonId(null);
      setViewMode("home");
      toast("Conversa privada aberta em Amigos & DMs!", "success");
    }
  }

  async function handleTogglePinMessage(m: MessageDto) {
    if (!activeTextChannelId) return;
    const nextPinned = !m.pinned;
    setMessages((prev) =>
      prev.map((item) =>
        item.id === m.id ? { ...item, pinned: nextPinned } : item
      )
    );
    await fetch(`/api/channels/${activeTextChannelId}/messages`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messageId: m.id, pinned: nextPinned }),
    });
  }

  async function launchWatchPartyLink(rawUrl: string) {
    if (!activeTextChannelId || !rawUrl.trim()) return;
    setWatchPartyBusy(true);
    try {
      const res = await fetch(`/api/channels/${activeTextChannelId}/watch-party`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: rawUrl.trim(), playing: true }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        watchParty?: WatchPartyState | null;
        detail?: string;
      };
      if (res.ok && data.watchParty) {
        setWatchParty(data.watchParty);
        setWatchPartyUrl("");
        toast("Watch Party sincronizada para todo o canal!", "success");
      } else {
        toast(data.detail || "Cole um link válido (YouTube, Twitch, Vimeo, MP4 ou URL).", "error");
      }
    } finally {
      setWatchPartyBusy(false);
    }
  }

  async function handleStartWatchParty(e: React.FormEvent) {
    e.preventDefault();
    await launchWatchPartyLink(watchPartyUrl);
  }

  function handleAddToWatchQueue() {
    const clean = watchPartyUrl.trim();
    if (!clean) return;
    let label = clean;
    try {
      const u = new URL(/^https?:\/\//i.test(clean) ? clean : `https://${clean}`);
      label = `${u.hostname.replace(/^www\./, "")}${u.pathname !== "/" ? u.pathname.slice(0, 28) : ""}`;
    } catch {
      label = clean.slice(0, 36);
    }
    setWatchPartyQueue((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, url: clean, label },
    ]);
    setWatchPartyUrl("");
    toast("Link adicionado à fila da Watch Party!", "success");
  }

  async function handleStopWatchParty() {
    if (!activeTextChannelId) return;
    setWatchParty(null);
    await fetch(`/api/channels/${activeTextChannelId}/watch-party`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: null }),
    }).catch(() => undefined);
  }

  function handleCopyWatchLink(id: string, url: string) {
    if (!url) return;
    navigator.clipboard
      ?.writeText(url)
      .then(() => {
        setCopiedWatchLinkId(id);
        window.setTimeout(() => {
          setCopiedWatchLinkId((curr) => (curr === id ? null : curr));
        }, 1800);
      })
      .catch(() => {
        toast("Não foi possível copiar o link.", "error");
      });
  }

  function handleCopyMessage(id: string, content: string) {
    if (!content) return;
    navigator.clipboard
      ?.writeText(content)
      .then(() => {
        setCopiedMessageId(id);
        window.setTimeout(() => {
          setCopiedMessageId((curr) => (curr === id ? null : curr));
        }, 1800);
      })
      .catch(() => {
        toast("Não foi possível copiar a mensagem.", "error");
      });
  }

  async function handleAttachChannelImage(file: File) {
    try {
      const compressed = await compressImageFile(file);
      setDraftImage(compressed);
    } catch {
      toast("Não foi possível anexar a imagem.", "error");
    }
  }

  function notifyTyping() {
    if (!activeTextChannelId) return;
    const now = Date.now();
    if (now - lastTypingSentRef.current < 2200) return;
    lastTypingSentRef.current = now;
    void fetch(`/api/channels/${activeTextChannelId}/typing`, {
      method: "POST",
    }).catch(() => undefined);
  }

  // Enviar mensagem (otimista 0ms + suporte a imagem/print + arquivo + resposta/quote)
  async function handleSendMessage(e?: React.FormEvent) {
    e?.preventDefault();
    if (
      !user ||
      !activeTextChannelId ||
      (!draft.trim() && !draftImage && !draftAttachment) ||
      sending
    )
      return;
    const text = draft.trim();
    const img = draftImage;
    const att = draftAttachment;
    const replyTarget = replyingTo;
    const tempId = `temp-${Date.now()}`;
    const optimistic: MessageDto = {
      id: tempId,
      channelId: activeTextChannelId,
      userId: user.id,
      authorName: user.name,
      authorColor: user.avatarColor,
      authorGame: user.currentGame,
      content: text,
      imageUrl: img,
      attachmentName: att?.name ?? null,
      attachmentUrl: att?.url ?? null,
      gameLaunchTitle: null,
      gameLaunchUri: null,
      replyToId: replyTarget?.id ?? null,
      replyTo: replyTarget
        ? {
            id: replyTarget.id,
            authorName: replyTarget.authorName,
            content: (replyTarget.content || "📷 Imagem").slice(0, 120),
          }
        : null,
      editedAt: null,
      reactions: [],
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => {
      const next = [...prev, optimistic];
      messagesCacheRef.current.set(activeTextChannelId, next);
      return next;
    });
    setDraft("");
    if (composerTextareaRef.current) {
      composerTextareaRef.current.style.height = "auto";
    }
    setDraftImage(null);
    setDraftAttachment(null);
    setReplyingTo(null);
    setSending(true);

    try {
      const res = await fetch(
        `/api/channels/${activeTextChannelId}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content: text,
            imageUrl: img,
            attachmentName: att?.name ?? null,
            attachmentUrl: att?.url ?? null,
            replyToId: replyTarget?.id ?? null,
          }),
        }
      );
      if (res.ok) {
        const data = (await res.json()) as { message: MessageDto };
        setMessages((prev) => {
          const dedup = prev.filter((m) => m.id !== data.message.id);
          const next = dedup.map((m) => (m.id === tempId ? data.message : m));
          messagesCacheRef.current.set(activeTextChannelId, next);
          return next;
        });
      } else {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
        setDraft(text);
        setDraftImage(img);
        setDraftAttachment(att);
      }
    } finally {
      setSending(false);
    }
  }

  async function handleToggleReaction(messageId: string, emoji: string) {
    // Atualização otimista imediata (0ms)
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId) return m;
        const existing = m.reactions.find((r) => r.emoji === emoji);
        let nextReactions: MessageReactionDto[];
        if (existing) {
          nextReactions = existing.reactedByMe
            ? m.reactions
                .map((r) =>
                  r.emoji === emoji
                    ? { ...r, count: r.count - 1, reactedByMe: false }
                    : r
                )
                .filter((r) => r.count > 0)
            : m.reactions.map((r) =>
                r.emoji === emoji
                  ? { ...r, count: r.count + 1, reactedByMe: true }
                  : r
              );
        } else {
          nextReactions = [
            ...m.reactions,
            { emoji, count: 1, reactedByMe: true },
          ];
        }
        return { ...m, reactions: nextReactions };
      })
    );

    const res = await fetch(`/api/messages/${messageId}/reactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emoji }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { reactions?: MessageReactionDto[] };
    if (data.reactions) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, reactions: data.reactions! } : m
        )
      );
    }
  }

  async function handleDropChannel(
    targetChannelId: string,
    type: "text" | "voice"
  ) {
    if (
      !activeServer ||
      activeServer.role !== "owner" ||
      !draggingChannel ||
      draggingChannel.type !== type ||
      draggingChannel.id === targetChannelId
    ) {
      setDraggingChannel(null);
      setDragOverChannelId(null);
      return;
    }

    const group = channels.filter((c) => c.type === type);
    const others = channels.filter((c) => c.type !== type);
    const fromIdx = group.findIndex((c) => c.id === draggingChannel.id);
    const toIdx = group.findIndex((c) => c.id === targetChannelId);
    if (fromIdx === -1 || toIdx === -1) return;

    const reordered = [...group];
    const [moved] = reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, moved);
    const updatedGroup = reordered.map((c, idx) => ({ ...c, position: idx }));
    const nextAll =
      type === "text"
        ? [...updatedGroup, ...others]
        : [...others, ...updatedGroup];

    // Reordenação otimista imediata (0ms)
    setChannels(nextAll);
    const cached = serverCacheRef.current.get(activeServer.id);
    if (cached) {
      serverCacheRef.current.set(activeServer.id, {
        ...cached,
        channels: nextAll,
      });
    }
    setDraggingChannel(null);
    setDragOverChannelId(null);

    await fetch(`/api/servers/${activeServer.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderedChannelIds: updatedGroup.map((c) => c.id),
      }),
    }).catch(() => undefined);
  }

  async function handleRenameChannel(e: React.FormEvent) {
    e.preventDefault();
    if (!activeServer || !editingChannel || !editChannelName.trim()) return;
    const res = await fetch(`/api/servers/${activeServer.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        channelId: editingChannel.id,
        channelName: editChannelName.trim(),
        channelTopic: editChannelTopic.trim() || null,
        allowedRoleId: editChannelRoleId || null,
      }),
    });
    const data = (await res.json()) as {
      channel?: ChannelDto;
      detail?: string;
    };
    if (!res.ok || !data.channel) {
      toast(data.detail || "Não foi possível renomear o canal.", "error");
      return;
    }
    setChannels((prev) =>
      prev.map((c) => (c.id === data.channel!.id ? data.channel! : c))
    );
    setEditingChannel(null);
    toast(`Canal renomeado para "${data.channel.name}"!`, "success");
  }

  async function handleSaveEditMessage(messageId: string) {
    if (!activeTextChannelId || !editingContent.trim()) return;
    const res = await fetch(`/api/channels/${activeTextChannelId}/messages`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messageId, content: editingContent.trim() }),
    });
    if (res.ok) {
      const data = (await res.json()) as { content: string; editedAt: string };
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? { ...m, content: data.content, editedAt: data.editedAt }
            : m
        )
      );
      setEditingMessageId(null);
      setEditingContent("");
    }
  }

  async function handleDeleteMessage(messageId: string) {
    if (!activeTextChannelId) return;
    const res = await fetch(
      `/api/channels/${activeTextChannelId}/messages?messageId=${encodeURIComponent(
        messageId
      )}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
      toast("Mensagem excluída.", "info");
    }
  }

  // Iniciar jogo diretamente do Pulse + atualizar status no servidor
  async function handleLaunchGame(game: { title: string; launchUri: string }) {
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentGame: game.title }),
      });
      if (res.ok) {
        const data = (await res.json()) as { user?: typeof user };
        if (data.user) setUser(data.user);
      }
    } catch {
      // noop
    }

    // Dispara o protocolo nativo do PC (steam://rungameid/..., epic, etc.)
    window.location.href = game.launchUri;
    toast(`Iniciando ${game.title}...`, "success");
    if (activeServerId) void loadServerState(activeServerId);
  }

  async function handleClearGameStatus() {
    const res = await fetch("/api/auth/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentGame: null }),
    });
    if (res.ok) {
      const data = (await res.json()) as { user?: typeof user };
      if (data.user) setUser(data.user);
      if (activeServerId) void loadServerState(activeServerId);
    }
  }

  async function handleInviteGameToChannel(game: GameShortcutDto) {
    if (!activeTextChannelId) return;
    const res = await fetch(`/api/channels/${activeTextChannelId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        content: `Bora jogar ${game.title}! Clique abaixo para abrir direto no PC:`,
        gameLaunchTitle: game.title,
        gameLaunchUri: game.launchUri,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { message: MessageDto };
      setMessages((prev) => [...prev, data.message]);
      toast(`Convite de ${game.title} enviado no chat!`, "success");
    }
  }

  async function handleCreateOrJoinServer(e: React.FormEvent) {
    e.preventDefault();
    if (serverModalTab === "create") {
      if (!newServerName.trim()) return;
      const res = await fetch("/api/servers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newServerName.trim() }),
      });
      const data = (await res.json()) as { server?: ServerDto; detail?: string };
      if (!res.ok || !data.server) {
        toast(data.detail || "Erro ao criar servidor.", "error");
        return;
      }
      setServers((prev) => [...prev, data.server!]);
      setActiveServerId(data.server.id);
      setViewMode("server");
      setNewServerName("");
      setServerModalOpen(false);
      toast(`Servidor "${data.server.name}" criado!`, "success");
    } else {
      if (!joinCode.trim()) return;
      const res = await fetch("/api/servers/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteCode: joinCode.trim() }),
      });
      const data = (await res.json()) as { server?: ServerDto; detail?: string };
      if (!res.ok || !data.server) {
        toast(data.detail || "Código inválido.", "error");
        return;
      }
      setServers((prev) =>
        prev.some((s) => s.id === data.server!.id)
          ? prev
          : [...prev, data.server!]
      );
      setActiveServerId(data.server.id);
      setViewMode("server");
      setJoinCode("");
      setServerModalOpen(false);
      toast(`Você entrou em "${data.server.name}"!`, "success");
    }
  }

  async function handleCreateChannel(e: React.FormEvent) {
    e.preventDefault();
    if (!activeServerId || !channelModalType || !newChannelName.trim()) return;
    const res = await fetch(`/api/servers/${activeServerId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newChannelName.trim(),
        type: channelModalType,
      }),
    });
    const data = (await res.json()) as { channel?: ChannelDto; detail?: string };
    if (!res.ok || !data.channel) {
      toast(data.detail || "Não foi possível criar o canal.", "error");
      return;
    }
    setChannels((prev) => [...prev, data.channel!]);
    setNewChannelName("");
    setChannelModalType(null);
    toast(`Canal "${data.channel.name}" criado!`, "success");
  }

  async function handleUpdateServer(opts: {
    name?: string;
    regenerateInvite?: boolean;
  }) {
    if (!activeServer) return;
    const res = await fetch(`/api/servers/${activeServer.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(opts),
    });
    const data = (await res.json()) as {
      server?: Partial<ServerDto>;
      detail?: string;
    };
    if (!res.ok || !data.server) {
      toast(data.detail || "Não foi possível atualizar o squad.", "error");
      return;
    }
    setServers((prev) =>
      prev.map((s) =>
        s.id === activeServer.id ? { ...s, ...data.server } : s
      )
    );
    toast(
      opts.regenerateInvite
        ? "Novo código de convite gerado!"
        : "Squad atualizado!",
      "success"
    );
  }

  async function handleDeleteOrLeaveServer() {
    if (!activeServer) return;
    const isOwner = activeServer.role === "owner";
    const url = isOwner
      ? `/api/servers/${activeServer.id}`
      : `/api/servers/${activeServer.id}?leave=1`;
    const res = await fetch(url, { method: "DELETE" });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { detail?: string };
      toast(data.detail || "Erro ao sair/deletar squad.", "error");
      return;
    }
    if (activeVoiceChannelId) {
      await handleLeaveVoice();
    }
    const remaining = servers.filter((s) => s.id !== activeServer.id);
    setServers(remaining);
    setActiveServerId(remaining[0]?.id ?? null);
    setServerSettingsOpen(false);
    setConfirmDeleteServer(false);
    toast(
      isOwner
        ? `Squad "${activeServer.name}" deletado.`
        : `Você saiu de "${activeServer.name}".`,
      "info"
    );
  }

  async function handleDeleteChannel(channel: ChannelDto) {
    if (!activeServer) return;
    const res = await fetch(
      `/api/servers/${activeServer.id}?channelId=${encodeURIComponent(
        channel.id
      )}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      toast("Não foi possível excluir o canal.", "error");
      return;
    }
    if (activeVoiceChannelId === channel.id) {
      await handleLeaveVoice();
    }
    setChannels((prev) => {
      const next = prev.filter((c) => c.id !== channel.id);
      if (activeTextChannelId === channel.id) {
        const firstText = next.find((c) => c.type === "text");
        setActiveTextChannelId(firstText?.id ?? null);
      }
      return next;
    });
    toast(`Canal "${channel.name}" excluído.`, "info");
  }

  async function handleKickMember(targetUserId: string, targetName: string) {
    if (!activeServer) return;
    const res = await fetch(
      `/api/servers/${activeServer.id}?memberId=${encodeURIComponent(
        targetUserId
      )}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      toast("Não foi possível expulsar o membro.", "error");
      return;
    }
    setMembers((prev) => prev.filter((m) => m.id !== targetUserId));
    setVoiceParticipants((prev) =>
      prev.filter((p) => p.userId !== targetUserId)
    );
    setSelectedPersonId(null);
    toast(`${targetName} foi removido do squad.`, "info");
  }

  async function handleModerateVoice(
    targetUserId: string,
    action: "move" | "mute" | "disconnect",
    extra?: { targetChannelId?: string; serverMuted?: boolean }
  ) {
    if (!activeServer) return;

    // Se o próprio usuário está se movendo ou desconectando, executa localmente em 0ms
    // (evita race condition com o heartbeat da sala anterior / efeito ping-pong)
    if (user && targetUserId === user.id) {
      if (action === "move" && extra?.targetChannelId) {
        setSelectedPersonId(null);
        await handleJoinVoice(extra.targetChannelId);
        return;
      }
      if (action === "disconnect") {
        setSelectedPersonId(null);
        await handleLeaveVoice();
        return;
      }
    }

    const res = await fetch("/api/voice", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        serverId: activeServer.id,
        targetUserId,
        action,
        ...extra,
      }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { detail?: string };
      toast(data.detail || "Não foi possível moderar na voz.", "error");
      return;
    }
    void loadServerState(activeServer.id);
    if (action === "move") {
      toast("Participante movido de sala!", "success");
      setSelectedPersonId(null);
    } else if (action === "mute") {
      toast(
        extra?.serverMuted
          ? "Participante mutado na sala."
          : "Participante desmutado na sala.",
        "info"
      );
    } else {
      toast("Participante desconectado da voz.", "info");
      setSelectedPersonId(null);
    }
  }

  async function handleLogout() {
    await handleLeaveVoice();
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
  }

  function copyInviteCode() {
    if (!activeServer) return;
    navigator.clipboard?.writeText(activeServer.inviteCode).catch(() => undefined);
    setCopiedInvite(true);
    toast(`Código de convite "${activeServer.inviteCode}" copiado!`, "success");
    window.setTimeout(() => setCopiedInvite(false), 2000);
  }

  const activeVoicePeers = useMemo(
    () =>
      voiceParticipants.filter((p) => p.channelId === activeVoiceChannelId),
    [voiceParticipants, activeVoiceChannelId]
  );

  const filteredMessages = useMemo(() => {
    const q = chatSearch.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        m.content.toLowerCase().includes(q) ||
        m.authorName.toLowerCase().includes(q)
    );
  }, [messages, chatSearch]);

  if (!user) return null;

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[var(--surface-canvas)] text-[var(--text-primary)]">
      {/* Áudio remoto oculto dos peers na call + áudio de telas compartilhadas (SFU) */}
      {remotes.map((r) => (
        <span key={r.userId} className="hidden">
          {r.audioStream ? (
            <RemoteAudioPlayer
              stream={r.audioStream}
              deafened={deafened}
              volumePct={Math.round(
                ((peerVolumes[r.userId] ?? 100) * audioSettings.masterVolume) /
                  100
              )}
              localMuted={Boolean(peerLocalMuted[r.userId])}
              outputDeviceId={audioSettings.outputDeviceId}
              onSpeakingChange={(speaking) =>
                setSpeakingPeers((prev) =>
                  prev[r.userId] === speaking
                    ? prev
                    : { ...prev, [r.userId]: speaking }
                )
              }
            />
          ) : null}
          {r.screenAudioStream ? (
            <RemoteAudioPlayer
              stream={r.screenAudioStream}
              deafened={deafened}
              volumePct={audioSettings.masterVolume}
              outputDeviceId={audioSettings.outputDeviceId}
            />
          ) : null}
        </span>
      ))}

      {/* 1. Rail de Servidores (Desktop + Mobile Drawer) */}
      <aside
        className={`${
          mobileMenuOpen ? "flex fixed inset-y-0 left-0 z-40" : "hidden md:flex"
        } w-[68px] shrink-0 flex-col items-center justify-between border-r border-[var(--border-subtle)] py-3`}
        style={{ backgroundColor: "var(--surface-rail)" }}
      >
        <div className="flex flex-col items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setViewMode("home");
              setMobileMenuOpen(false);
            }}
            title="Amigos & Mensagens Diretas (DMs)"
            aria-label="Abrir Amigos e Mensagens Diretas"
            className={`relative flex h-11 w-11 items-center justify-center rounded-2xl transition-all cursor-pointer ${
              viewMode === "home"
                ? "bg-[#0066FF] text-white ring-2 ring-[#0066FF] ring-offset-2 ring-offset-[var(--surface-rail)] shadow-[0_8px_20px_-4px_rgba(0,102,255,0.65)]"
                : "bg-[var(--surface-card)] text-[var(--accent-text)] border border-[var(--border-subtle)] hover:border-[#0066FF]"
            }`}
          >
            <MessageSquare className="h-5 w-5" />
            {pendingFriendCount > 0 ? (
              <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F83A3A] px-1 font-mono-data text-[9px] font-extrabold text-white">
                {pendingFriendCount}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={() => {
              setViewMode("games");
              setMobileMenuOpen(false);
            }}
            title="Biblioteca de Jogos (Launcher)"
            aria-label="Abrir Biblioteca de Jogos"
            className={`relative flex h-11 w-11 items-center justify-center rounded-2xl transition-all cursor-pointer ${
              viewMode === "games"
                ? "bg-[#0066FF] text-white ring-2 ring-[#0066FF] ring-offset-2 ring-offset-[var(--surface-rail)] shadow-[0_8px_20px_-4px_rgba(0,102,255,0.65)]"
                : "bg-[var(--surface-card)] text-[var(--accent-text)] border border-[var(--border-subtle)] hover:border-[#0066FF]"
            }`}
          >
            <Gamepad2 className="h-5 w-5" />
          </button>
          <div className="h-px w-8 bg-[var(--border-subtle)]" />

          {servers.map((srv) => {
            const active = viewMode === "server" && srv.id === activeServerId;
            return (
              <button
                key={srv.id}
                type="button"
                title={srv.name}
                onMouseEnter={() => {
                  if (!serverCacheRef.current.has(srv.id)) {
                    void fetchServerData(srv.id);
                  }
                }}
                onClick={() => handleSelectServer(srv.id)}
                className={`relative flex h-11 w-11 items-center justify-center rounded-2xl font-display text-sm font-extrabold text-white transition-all cursor-pointer ${
                  active
                    ? "ring-2 ring-[#0066FF] ring-offset-2 ring-offset-[var(--surface-rail)]"
                    : "opacity-80 hover:opacity-100"
                }`}
                style={{ backgroundColor: srv.iconColor }}
              >
                {srv.name.slice(0, 2).toUpperCase()}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setServerModalOpen(true)}
            title="Criar ou entrar em servidor"
            aria-label="Criar ou entrar em servidor"
            className="flex h-11 w-11 items-center justify-center rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-card)] text-[var(--accent-text)] transition hover:border-[#0066FF] cursor-pointer"
          >
            <Plus className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-2">
          <a
            href="https://ghost-hub-three.vercel.app"
            title="Voltar para o Ghost-Hub"
            aria-label="Voltar para o Ghost-Hub"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-secondary)] transition hover:border-[#0066FF] hover:bg-[#0066FF]/15 hover:text-[#4d94ff]"
          >
            <Ghost className="h-4 w-4" />
          </a>
          <button
            type="button"
            onClick={() => setUserSettingsOpen(true)}
            title="Configurações (Perfil, Voz e Áudio)"
            aria-label="Abrir configurações"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:border-[#0066FF] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Settings className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            title={isDark ? "Modo claro" : "Modo escuro"}
            aria-label="Alternar tema"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </aside>

      {/* 2. Conteúdo Principal: Amigos & DMs | Aba de Jogos (REDlauncher) | Servidor */}
      {viewMode === "home" ? (
        <FriendsDmView
          user={user}
          uiSounds={audioSettings.uiSounds}
          onOpenLightbox={(url) => setLightboxImage(url)}
          onPendingCountChange={setPendingFriendCount}
        />
      ) : viewMode === "games" ? (
        <GameHubView
          user={user}
          games={games}
          onGamesChange={setGames}
          onLaunchGame={(g) => void handleLaunchGame(g)}
          onInviteToChannel={(g) => {
            void handleInviteGameToChannel(g);
            setViewMode("server");
          }}
          canInviteToChannel={Boolean(activeTextChannelId)}
          activeChannelName={activeTextChannel?.name ?? null}
          currentGameTitle={user.currentGame}
          members={members}
          onBackToServer={() => setViewMode("server")}
          hasServers={servers.length > 0}
          onImportSteam={handleImportSteamGames}
          importingSteam={importingSteam}
        />
      ) : !serversLoaded ? (
        <main className="flex flex-1 items-center justify-center p-6">
          <div className="flex flex-col items-center gap-3 text-center">
            <img
              src="/icon.svg?v=1"
              alt="Pulse"
              className="h-12 w-12 animate-pulse rounded-2xl shadow-[0_10px_24px_-6px_rgba(0,102,255,0.45)]"
            />
            <p className="text-xs font-semibold text-[var(--text-muted)]">
              Carregando seus servidores...
            </p>
          </div>
        </main>
      ) : !activeServer ? (
        /* Tela inicial limpa quando o usuário ainda não está em nenhum servidor */
        <main className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <div className="impact-card max-w-sm space-y-4 p-6">
            <img
              src="/icon.svg?v=1"
              alt="Pulse"
              className="mx-auto h-13 w-13 rounded-2xl shadow-[0_10px_24px_-6px_rgba(0,102,255,0.55)]"
            />
            <div>
              <h1 className="font-display text-2xl font-extrabold tracking-[-0.025em] text-[var(--text-primary)]">
                Olá, {user.name.split(" ")[0]}
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                Crie um servidor, entre com convite ou abra sua biblioteca de jogos.
              </p>
            </div>
            <div className="grid gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setServerModalTab("create");
                  setServerModalOpen(true);
                }}
                className="h-11 w-full rounded-full bg-[#0066FF] text-xs font-extrabold text-white shadow-[0_8px_20px_-6px_rgba(0,102,255,0.6)] hover:bg-[#1a75ff] cursor-pointer"
              >
                Criar meu servidor
              </button>
              <button
                type="button"
                onClick={() => {
                  setServerModalTab("join");
                  setServerModalOpen(true);
                }}
                className="h-11 w-full rounded-full border border-[var(--border-strong)] bg-[var(--surface-subtle)] text-xs font-bold text-[var(--text-primary)] hover:border-[#0066FF] cursor-pointer"
              >
                Entrar com código de convite
              </button>
              <button
                type="button"
                onClick={() => setViewMode("games")}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)] text-xs font-bold text-[var(--accent-text)] hover:border-[var(--accent-border)] cursor-pointer"
              >
                <Gamepad2 className="h-4 w-4" />
                Abrir Biblioteca de Jogos
              </button>
            </div>
          </div>
        </main>
      ) : (
        <>
          {/* 2. Sidebar de Canais + Controle de Voz + Perfil */}
          <aside
        className={`${
          mobileMenuOpen
            ? "flex fixed inset-y-0 left-[68px] z-40 shadow-2xl"
            : "hidden md:flex"
        } w-64 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--surface-subtle)]`}
      >
        {/* Cabeçalho do Servidor */}
        <div className="flex h-14 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4">
          <h2 className="font-display truncate text-sm font-extrabold text-[var(--text-primary)]">
            {activeServer?.name ?? "Pulse"}
          </h2>
          {activeServer ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={copyInviteCode}
                title={`Código de convite: ${activeServer.inviteCode}`}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2 font-mono-data text-[10px] font-bold text-[var(--accent-text)] hover:border-[var(--accent-border)] cursor-pointer"
              >
                {copiedInvite ? (
                  <Check className="h-3 w-3" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                {activeServer.inviteCode}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditServerName(activeServer.name);
                  setConfirmDeleteServer(false);
                  setServerSettingsOpen(true);
                }}
                title="Configurações do Squad"
                aria-label="Configurações do Squad"
                className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Settings className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}
        </div>

        {/* Lista de Canais */}
        <div className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {/* Texto (Categoria colapsável + Badge de não lidas + Cadeado de cargo) */}
          <div>
            <div className="mb-1.5 flex items-center justify-between px-2">
              <button
                type="button"
                onClick={() => setTextCatOpen((v) => !v)}
                className="flex items-center gap-1 text-[11px] font-bold tracking-wider text-[var(--text-muted)] uppercase hover:text-[var(--text-primary)] cursor-pointer"
              >
                {textCatOpen ? (
                  <ChevronDown className="h-3 w-3" />
                ) : (
                  <ChevronRight className="h-3 w-3" />
                )}
                <span>Canais de Texto</span>
              </button>
              <button
                type="button"
                onClick={() => setChannelModalType("text")}
                aria-label="Criar canal de texto"
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
            {textCatOpen ? (
            <ul className="space-y-0.5">
              {textChannels.map((ch) => {
                const active = ch.id === activeTextChannelId;
                const hasUnread =
                  !active &&
                  Boolean(ch.lastMessageAt) &&
                  Date.parse(ch.lastMessageAt!) >
                    (lastReadByChannel[ch.id] ?? 0);
                const isDragOver =
                  dragOverChannelId === ch.id &&
                  draggingChannel?.type === "text";
                return (
                  <li
                    key={ch.id}
                    draggable={activeServer.role === "owner"}
                    onDragStart={() =>
                      setDraggingChannel({ id: ch.id, type: "text" })
                    }
                    onDragOver={(e) => {
                      if (draggingChannel?.type === "text") {
                        e.preventDefault();
                        setDragOverChannelId(ch.id);
                      }
                    }}
                    onDragLeave={() => setDragOverChannelId(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      void handleDropChannel(ch.id, "text");
                    }}
                    onDragEnd={() => {
                      setDraggingChannel(null);
                      setDragOverChannelId(null);
                    }}
                    className={`group flex items-center gap-0.5 rounded-xl transition ${
                      isDragOver ? "ring-2 ring-[#0066FF]" : ""
                    }`}
                  >
                    {activeServer.role === "owner" && textChannels.length > 1 ? (
                      <span
                        title="Arraste para reordenar"
                        className="flex h-7 w-4 shrink-0 cursor-grab items-center justify-center text-[var(--text-muted)] opacity-0 transition group-hover:opacity-70 active:cursor-grabbing"
                      >
                        <GripVertical className="h-3 w-3" />
                      </span>
                    ) : null}
                    <button
                      type="button"
                      onMouseEnter={() => {
                        if (!messagesCacheRef.current.has(ch.id)) {
                          void fetchChannelMessages(ch.id);
                        }
                      }}
                      onClick={() => handleSelectTextChannel(ch.id)}
                      className={`flex h-9 flex-1 items-center gap-2 rounded-xl px-2 text-xs font-bold transition cursor-pointer ${
                        active
                          ? "bg-[#0066FF] text-white"
                          : hasUnread
                            ? "text-[var(--text-primary)] hover:bg-[var(--surface-card)]"
                            : "text-[var(--text-secondary)] hover:bg-[var(--surface-card)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {ch.allowedRoleId ? (
                        <Lock className="h-3 w-3 shrink-0 text-amber-400" />
                      ) : (
                        <Hash className="h-3.5 w-3.5 shrink-0 opacity-75" />
                      )}
                      <span className="flex-1 truncate text-left">{ch.name}</span>
                      {hasUnread ? (
                        <span
                          title="Mensagens não lidas"
                          className="h-2 w-2 shrink-0 rounded-full bg-[#0066FF]"
                        />
                      ) : null}
                    </button>
                    {activeServer.role === "owner" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingChannel(ch);
                          setEditChannelName(ch.name);
                        }}
                        title={`Opções de #${ch.name}`}
                        aria-label={`Opções do canal ${ch.name}`}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] opacity-0 transition hover:bg-[var(--surface-card)] hover:text-[var(--text-primary)] group-hover:opacity-100 cursor-pointer"
                      >
                        <Settings className="h-3 w-3" />
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            ) : null}
          </div>

          {/* Voz & Tela (Categoria colapsável) */}
          <div>
            <div className="mb-1.5 flex items-center justify-between px-2">
              <button
                type="button"
                onClick={() => setVoiceCatOpen((v) => !v)}
                className="flex items-center gap-1 text-[11px] font-bold tracking-wider text-[var(--text-muted)] uppercase hover:text-[var(--text-primary)] cursor-pointer"
              >
                {voiceCatOpen ? (
                  <ChevronDown className="h-3 w-3" />
                ) : (
                  <ChevronRight className="h-3 w-3" />
                )}
                <span>Voz &amp; Tela</span>
              </button>
              <button
                type="button"
                onClick={() => setChannelModalType("voice")}
                aria-label="Criar canal de voz"
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
            {voiceCatOpen ? (
            <ul className="space-y-1">
              {voiceChannels.map((ch) => {
                const joined = ch.id === activeVoiceChannelId;
                const peers = voiceParticipants.filter(
                  (p) => p.channelId === ch.id
                );
                const isDragOver =
                  dragOverChannelId === ch.id &&
                  draggingChannel?.type === "voice";
                return (
                  <li
                    key={ch.id}
                    draggable={activeServer.role === "owner"}
                    onDragStart={() =>
                      setDraggingChannel({ id: ch.id, type: "voice" })
                    }
                    onDragOver={(e) => {
                      if (draggingChannel?.type === "voice") {
                        e.preventDefault();
                        setDragOverChannelId(ch.id);
                      }
                    }}
                    onDragLeave={() => setDragOverChannelId(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      void handleDropChannel(ch.id, "voice");
                    }}
                    onDragEnd={() => {
                      setDraggingChannel(null);
                      setDragOverChannelId(null);
                    }}
                    className={`space-y-1 rounded-xl transition ${
                      isDragOver ? "ring-2 ring-[#0066FF]" : ""
                    }`}
                  >
                    <div className="group flex items-center gap-0.5">
                      {activeServer.role === "owner" &&
                      voiceChannels.length > 1 ? (
                        <span
                          title="Arraste para reordenar"
                          className="flex h-7 w-4 shrink-0 cursor-grab items-center justify-center text-[var(--text-muted)] opacity-0 transition group-hover:opacity-70 active:cursor-grabbing"
                        >
                          <GripVertical className="h-3 w-3" />
                        </span>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => void handleJoinVoice(ch.id)}
                        className={`flex h-9 flex-1 items-center justify-between gap-2 rounded-xl px-2 text-xs font-bold transition cursor-pointer ${
                          joined
                            ? "border border-[var(--status-success-border)] bg-[var(--status-success-soft)] text-[var(--status-success-text)]"
                            : "text-[var(--text-secondary)] hover:bg-[var(--surface-card)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <Volume2 className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{ch.name}</span>
                        </span>
                        {peers.length > 0 ? (
                          <span className="font-mono-data text-[10px] opacity-80">
                            {peers.length}
                          </span>
                        ) : null}
                      </button>
                      {activeServer.role === "owner" ? (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingChannel(ch);
                            setEditChannelName(ch.name);
                          }}
                          title={`Opções da sala ${ch.name}`}
                          aria-label={`Opções do canal ${ch.name}`}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] opacity-0 transition hover:bg-[var(--surface-card)] hover:text-[var(--text-primary)] group-hover:opacity-100 cursor-pointer"
                        >
                          <Settings className="h-3 w-3" />
                        </button>
                      ) : null}
                    </div>

                    {peers.length > 0 ? (
                      <ul className="space-y-1 pl-5">
                        {peers.map((p) => {
                          const isSpeaking = Boolean(speakingPeers[p.userId]);
                          return (
                            <li key={p.userId}>
                              <button
                                type="button"
                                onClick={() => setSelectedPersonId(p.userId)}
                                title="Clique para ajustar volume, mutar ou mover"
                                className={`flex w-full items-center justify-between gap-2 rounded-lg px-1.5 py-1 text-left text-[11px] transition cursor-pointer ${
                                  isSpeaking
                                    ? "bg-[#22C55E]/15 text-[#4ade80]"
                                    : "text-[var(--text-secondary)] hover:bg-[var(--surface-card)] hover:text-[var(--text-primary)]"
                                }`}
                              >
                                <span className="flex items-center gap-1.5 truncate">
                                  <span
                                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-extrabold text-white transition-all duration-200 ${
                                      isSpeaking
                                        ? "speaking-ring-active ring-2 ring-[#22C55E]"
                                        : ""
                                    }`}
                                    style={{ backgroundColor: p.avatarColor }}
                                  >
                                    {p.name.charAt(0).toUpperCase()}
                                  </span>
                                  <span className="truncate font-semibold">
                                    {p.name}
                                  </span>
                                </span>
                                <span className="flex items-center gap-1.5">
                                  <SpeakingBars active={isSpeaking} />
                                  {peerLocalMuted[p.userId] ? (
                                    <VolumeX className="h-3 w-3 text-[var(--status-warning-text)]" />
                                  ) : null}
                                  {p.screenSharing ? (
                                    <span className="rounded bg-[#F83A3A] px-1 py-0.5 text-[9px] font-bold text-white">
                                      AO VIVO
                                    </span>
                                  ) : null}
                                  {p.muted ? (
                                    <MicOff className="h-3 w-3 text-[var(--status-danger-text)]" />
                                  ) : null}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            ) : null}
          </div>
        </div>

        {/* Barra de Call Ativa */}
        {activeVoiceChannel ? (
          <div className="border-t border-[var(--border-subtle)] bg-[var(--surface-card)] p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      speakingPeers[user.id]
                        ? "bg-[#22C55E] shadow-[0_0_8px_#22C55E]"
                        : "bg-[#22C55E]/70"
                    }`}
                  />
                  <p className="truncate text-[11px] font-extrabold text-[var(--status-success-text)]">
                    {speakingPeers[user.id]
                      ? "Você está falando"
                      : (() => {
                          const talkingOther = activeVoicePeers.find(
                            (p) => p.userId !== user.id && speakingPeers[p.userId]
                          );
                          return talkingOther
                            ? `Ouvindo ${talkingOther.name.split(" ")[0]}`
                            : "Voz conectada";
                        })()}
                  </p>
                  <SpeakingBars
                    active={
                      Boolean(speakingPeers[user.id]) ||
                      activeVoicePeers.some(
                        (p) => p.userId !== user.id && speakingPeers[p.userId]
                      )
                    }
                  />
                </div>
                <div className="flex items-center gap-2">
                  <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                    {activeVoiceChannel.name}
                  </p>
                  {voicePingMs !== null ? (
                    <span
                      title={`Latência da chamada (${voiceEngineMode.toUpperCase()})`}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 font-mono-data text-xs font-bold ${
                        voiceQuality === "poor"
                          ? "bg-[#F83A3A]/15 text-[#F83A3A]"
                          : voiceQuality === "good"
                            ? "bg-[#FFB74A]/15 text-[#FFB74A]"
                            : "bg-[#22C55E]/15 text-[#22C55E]"
                      }`}
                    >
                      <span className="inline-flex h-2.5 items-end gap-[1.5px]" aria-hidden="true">
                        <span className="h-1 w-[2px] rounded-full bg-current" />
                        <span
                          className={`h-1.5 w-[2px] rounded-full bg-current ${
                            voiceQuality === "poor" ? "opacity-30" : ""
                          }`}
                        />
                        <span
                          className={`h-2.5 w-[2px] rounded-full bg-current ${
                            voiceQuality === "poor" || voiceQuality === "good"
                              ? "opacity-30"
                              : ""
                          }`}
                        />
                      </span>
                      <span>{voicePingMs}ms</span>
                    </span>
                  ) : null}
                </div>
                {audioSettings.inputMode === "push_to_talk" ? (
                  <p
                    className={`mt-0.5 font-mono-data text-[10px] font-bold ${
                      pttActive
                        ? "text-[#22C55E]"
                        : "text-[var(--text-muted)]"
                    }`}
                  >
                    {pttActive
                      ? `PTT ATIVO (${formatKeyCode(audioSettings.pttKey)})`
                      : `Segure ${formatKeyCode(audioSettings.pttKey)} p/ falar`}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => void handleLeaveVoice()}
                title="Desconectar"
                aria-label="Desconectar da voz"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--status-danger-soft)] text-[var(--status-danger-text)] hover:bg-[#F83A3A] hover:text-white cursor-pointer"
              >
                <PhoneOff className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={handleToggleMute}
                className={`flex h-9 items-center justify-center rounded-xl border text-xs font-bold cursor-pointer ${
                  muted
                    ? "border-[var(--status-danger-border)] bg-[var(--status-danger-soft)] text-[var(--status-danger-text)]"
                    : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-primary)]"
                }`}
                title={muted ? "Ativar microfone" : "Mutar microfone"}
              >
                {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={handleToggleDeafen}
                className={`flex h-9 items-center justify-center rounded-xl border text-xs font-bold cursor-pointer ${
                  deafened
                    ? "border-[var(--status-danger-border)] bg-[var(--status-danger-soft)] text-[var(--status-danger-text)]"
                    : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-primary)]"
                }`}
                title={deafened ? "Voltar a ouvir" : "Ensurdecer"}
              >
                {deafened ? (
                  <HeadphoneOff className="h-4 w-4" />
                ) : (
                  <Headphones className="h-4 w-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleToggleScreenShare()}
                className={`flex h-9 items-center justify-center rounded-xl border text-xs font-bold cursor-pointer ${
                  localScreen
                    ? "border-[#0066FF] bg-[#0066FF] text-white"
                    : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-primary)]"
                }`}
                title={localScreen ? "Parar tela" : "Compartilhar tela"}
              >
                {localScreen ? (
                  <MonitorOff className="h-4 w-4" />
                ) : (
                  <Monitor className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        ) : null}

        {/* Rodapé do Usuário */}
        <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--surface-header)] px-3 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold text-white"
              style={{ backgroundColor: user.avatarColor }}
            >
              {user.name.charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                {user.name}
              </p>
              {user.currentGame ? (
                <button
                  type="button"
                  onClick={() => void handleClearGameStatus()}
                  title="Clique para limpar status de jogo"
                  className="truncate text-[10px] font-bold text-[var(--status-success-text)] cursor-pointer"
                >
                  Jogando {user.currentGame} ×
                </button>
              ) : (
                <p className="text-[10px] text-[var(--text-muted)]">Online</p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setUserSettingsOpen(true)}
              title="Configurações"
              aria-label="Configurações do usuário"
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              title="Sair da conta"
              aria-label="Sair da conta"
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--status-danger-text)] cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Backdrop mobile do menu */}
      {mobileMenuOpen ? (
        <div
          className="fixed inset-0 z-30 bg-black/60 md:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      ) : null}

      {/* 3. Área Principal (Header + Palco de Voz/Tela + Chat) */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Header do Canal */}
        <header
          className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4"
          style={{ backgroundColor: "var(--surface-header)" }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Abrir menu de servidores e canais"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] text-[var(--text-primary)] md:hidden cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
            <Hash className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
            <h1 className="font-display truncate text-base font-extrabold text-[var(--text-primary)]">
              {activeTextChannel?.name ?? "geral"}
            </h1>
            {activeTextChannel?.topic ? (
              <span className="hidden truncate border-l border-[var(--border-subtle)] pl-2.5 text-xs text-[var(--text-muted)] lg:inline">
                {activeTextChannel.topic}
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setQuickSwitcherOpen(true)}
              title="Quick Switcher (Ctrl+K / ⌘K)"
              aria-label="Abrir Quick Switcher"
              className="inline-flex h-9 items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 text-xs font-bold text-[var(--text-secondary)] transition hover:border-[#0066FF] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Search className="h-3.5 w-3.5 text-[var(--accent-text)]" />
              <span className="hidden sm:inline">Ir rápido</span>
              <span className="hidden rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2 py-0.5 font-mono-data text-xs text-[var(--text-muted)] md:inline">
                Ctrl+K
              </span>
            </button>

            <button
              type="button"
              onClick={() => setGlobalSearchOpen(true)}
              title="Busca Global de Mensagens no Servidor"
              className="hidden h-9 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 text-xs font-bold text-[var(--text-muted)] hover:border-[#0066FF] hover:text-[var(--text-primary)] lg:inline-flex cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Busca Global</span>
            </button>

            <button
              type="button"
              onClick={() => setEventsModalOpen(true)}
              title="Jogatinas & Eventos do Squad"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 text-xs font-bold text-[var(--text-muted)] hover:border-[#0066FF] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Calendar className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Eventos</span>
            </button>
            <div className="relative hidden sm:block">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="search"
                value={chatSearch}
                onChange={(e) => setChatSearch(e.target.value)}
                placeholder="Buscar no canal..."
                className="h-9 w-44 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-subtle)] pr-3 pl-8 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-all focus:w-56 focus:border-[#0066FF] focus:outline-none"
              />
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setPinsOpen((v) => !v);
                  setWatchPartyOpen(false);
                }}
                title="Mensagens fixadas"
                aria-label="Mensagens fixadas"
                className={`flex h-9 items-center gap-1 rounded-full border px-2.5 text-xs font-bold transition cursor-pointer ${
                  pinsOpen
                    ? "border-[#0066FF] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                    : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Pin className="h-3.5 w-3.5" />
                {messages.filter((x) => x.pinned).length > 0 ? (
                  <span className="font-mono-data text-[10px]">
                    {messages.filter((x) => x.pinned).length}
                  </span>
                ) : null}
              </button>
              {pinsOpen ? (
                <div className="absolute right-0 z-40 mt-2 w-80 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-card)] p-3 shadow-2xl">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-extrabold text-[var(--text-primary)]">
                      Mensagens Fixadas
                    </span>
                    <button
                      type="button"
                      onClick={() => setPinsOpen(false)}
                      className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {messages.filter((x) => x.pinned).length === 0 ? (
                    <p className="py-4 text-center text-xs text-[var(--text-muted)]">
                      Nenhuma mensagem fixada neste canal ainda.
                    </p>
                  ) : (
                    <div className="max-h-72 space-y-2 overflow-y-auto">
                      {messages
                        .filter((x) => x.pinned)
                        .map((pm) => (
                          <div
                            key={pm.id}
                            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-[var(--text-primary)]">
                                {pm.authorName}
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleTogglePinMessage(pm)}
                                className="text-[10px] font-bold text-[var(--text-muted)] hover:text-[#F83A3A] cursor-pointer"
                              >
                                Desafixar
                              </button>
                            </div>
                            <p className="mt-1 line-clamp-3 text-[var(--text-secondary)]">
                              {pm.content || "📷 Imagem"}
                            </p>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            <button
              type="button"
              onClick={() => {
                setWatchPartyOpen(true);
                setPinsOpen(false);
              }}
              title="Watch Party (Abrir tela de cinema e colocar links)"
              aria-label="Watch Party"
              className={`flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition cursor-pointer ${
                watchParty || watchPartyOpen
                  ? "border-[#F83A3A] bg-[#F83A3A]/15 text-[#F83A3A]"
                  : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Tv className="h-3.5 w-3.5" />
              <span className="hidden lg:inline">Watch Party</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode("games")}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#0066FF] px-3.5 text-xs font-bold text-white shadow-[0_6px_16px_-4px_rgba(0,102,255,0.55)] transition hover:bg-[#1a75ff] cursor-pointer"
            >
              <Gamepad2 className="h-3.5 w-3.5" />
              <span>Jogos ({games.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setShowMembers((prev) => !prev)}
              title={showMembers ? "Ocultar membros" : "Mostrar membros"}
              aria-label="Alternar lista de membros"
              className={`hidden h-9 w-9 items-center justify-center rounded-full border transition xl:flex cursor-pointer ${
                showMembers
                  ? "border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                  : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Users className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Palco de Voz & Transmissão 1080p 30/60fps Ajustável */}
        {activeVoiceChannel ? (
          <VoiceStagePanel
            channel={activeVoiceChannel}
            myUserId={user.id}
            myName={user.name}
            engineMode={voiceEngineMode}
            peers={activeVoicePeers}
            remotes={remotes}
            speakingPeers={speakingPeers}
            peerVolumes={peerVolumes}
            peerLocalMuted={peerLocalMuted}
            localScreen={localScreen}
            localCamera={localCamera}
            onOpenGoLive={() => setGoLiveModalOpen(true)}
            onStopScreenShare={() => void handleToggleScreenShare()}
            onToggleCamera={() => void handleToggleCamera()}
            onTriggerSoundboard={handleTriggerSoundboard}
            customSounds={customSounds}
            onTriggerCustomSound={handleTriggerCustomSound}
            onUploadCustomSound={handleUploadCustomSound}
            onSelectPerson={setSelectedPersonId}
          />
        ) : null}

        {/* Barra compacta da Watch Party ativa (clique para abrir em tela cheia) */}
        {watchParty && !watchPartyOpen ? (
          <section className="shrink-0 border-b border-[var(--border-subtle)] bg-black/90 px-4 py-2.5">
            <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setWatchPartyOpen(true)}
                className="flex min-w-0 items-center gap-2 text-left text-xs font-extrabold text-white hover:text-sky-300 cursor-pointer"
              >
                <Tv className="h-4 w-4 shrink-0 text-[#F83A3A]" />
                <span className="truncate">
                  Watch Party ({watchParty.title || watchParty.provider}) · iniciado por {watchParty.startedBy}
                </span>
              </button>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setWatchPartyOpen(true)}
                  className="inline-flex h-7 items-center gap-1 rounded-full bg-[#0066FF] px-3 text-[11px] font-bold text-white hover:bg-[#1a75ff] cursor-pointer"
                >
                  Abrir tela
                </button>
                <button
                  type="button"
                  onClick={() => void handleStopWatchParty()}
                  className="inline-flex h-7 items-center gap-1 rounded-full bg-white/10 px-3 text-[11px] font-bold text-white hover:bg-[#F83A3A] cursor-pointer"
                >
                  <X className="h-3 w-3" />
                  Encerrar
                </button>
              </div>
            </div>
          </section>
        ) : null}

        {/* Tela Dedicada de Cinema — Watch Party (colar links, fila e player em tela cheia) */}
        {watchPartyOpen ? (
          <div
            className="fixed inset-0 z-50 flex flex-col bg-[#090B0E]/96 backdrop-blur-xl"
            role="dialog"
            aria-modal="true"
            aria-label="Watch Party — Cinema do Squad"
          >
            {/* Topo da tela Watch Party */}
            <header
              className={`flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#090B0E]/85 transition-all ${
                watchPartyTheaterMode ? "px-4 py-2 sm:px-5" : "px-4 py-3 sm:px-6"
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F83A3A]/15 text-[#F83A3A]">
                  <Tv className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-base font-extrabold tracking-[-0.02em] text-white">
                      Watch Party · Cinema do Squad
                    </h2>
                    {watchParty ? (() => {
                      const activePlatform = detectWatchPartyPlatform(
                        watchParty.rawUrl || watchParty.embedUrl || ""
                      );
                      return (
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${activePlatform.badgeClass}`}
                        >
                          {activePlatform.label}
                        </span>
                      );
                    })() : null}
                  </div>
                  {!watchPartyTheaterMode ? (
                    <p className="truncate text-xs text-slate-400">
                      {watchParty
                        ? `Passando agora (${watchParty.title || watchParty.provider}) · iniciado por ${watchParty.startedBy}`
                        : "Cole links do YouTube, Twitch, Vimeo, MP4 ou qualquer URL para assistir junto no canal"}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {watchPartyTheaterMode ? (
                  <button
                    type="button"
                    onClick={() => setWatchPartyTheaterQueueOpen((v) => !v)}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition cursor-pointer ${
                      watchPartyTheaterQueueOpen
                        ? "border-[#0066FF] bg-[#0066FF]/20 text-white"
                        : "border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
                    }`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Fila ({watchPartyQueue.length})</span>
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={() => {
                    setWatchPartyTheaterMode((v) => !v);
                    setWatchPartyTheaterQueueOpen(false);
                  }}
                  title={
                    watchPartyTheaterMode
                      ? "Sair do Modo Teatro"
                      : "Ativar Modo Teatro (expandir player)"
                  }
                  className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold transition cursor-pointer ${
                    watchPartyTheaterMode
                      ? "border-[#0066FF] bg-[#0066FF] text-white shadow-[0_6px_18px_-6px_rgba(0,102,255,0.75)]"
                      : "border-white/15 bg-white/5 text-slate-200 hover:border-[#0066FF] hover:text-white"
                  }`}
                >
                  {watchPartyTheaterMode ? (
                    <Minimize2 className="h-3.5 w-3.5" />
                  ) : (
                    <Maximize2 className="h-3.5 w-3.5" />
                  )}
                  <span>{watchPartyTheaterMode ? "Sair do Teatro" : "Modo Teatro"}</span>
                </button>

                {watchParty ? (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyWatchLink(
                          "active-watch-party",
                          watchParty.rawUrl
                        )
                      }
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 text-xs font-bold text-slate-200 transition hover:bg-white/10 cursor-pointer"
                    >
                      {copiedWatchLinkId === "active-watch-party" ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#22C55E]" />
                          <span className="text-[#4ade80]">Copiado!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copiar link</span>
                        </>
                      )}
                    </button>
                    <a
                      href={watchParty.rawUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 text-xs font-bold text-slate-200 hover:bg-white/10"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Abrir link</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleStopWatchParty()}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-3.5 text-xs font-bold text-rose-300 hover:bg-rose-500 hover:text-white cursor-pointer"
                    >
                      Encerrar para todos
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    setWatchPartyOpen(false);
                    setWatchPartyTheaterMode(false);
                    setWatchPartyTheaterQueueOpen(false);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-4 text-xs font-bold text-white hover:bg-white/20 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  Voltar ao chat
                </button>
              </div>
            </header>

            {/* Corpo: Barra de Links + Player + Fila */}
            <div
              className={`relative mx-auto flex w-full flex-1 flex-col overflow-y-auto transition-all ${
                watchPartyTheaterMode
                  ? "max-w-none gap-2.5 p-3 sm:p-4"
                  : "max-w-6xl gap-4 p-4 sm:p-6"
              }`}
            >
              {/* Barra de colar links (sempre acessível; compacta no Modo Teatro) */}
              <form
                onSubmit={handleStartWatchParty}
                className={`flex flex-col gap-2 rounded-2xl border border-white/10 bg-[#12161D]/90 sm:flex-row sm:items-center ${
                  watchPartyTheaterMode ? "mx-auto w-full max-w-5xl p-2" : "p-3"
                }`}
              >
                <input
                  type="text"
                  value={watchPartyUrl}
                  onChange={(e) => setWatchPartyUrl(e.target.value)}
                  placeholder="Cole um link (YouTube, Twitch, Vimeo, MP4 ou https://...)"
                  className={`flex-1 rounded-full border border-white/15 bg-[#090B0E]/80 px-4 text-sm text-white placeholder:text-slate-500 focus:border-[#0066FF] focus:outline-none ${
                    watchPartyTheaterMode ? "h-10" : "h-11"
                  }`}
                />
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={!watchPartyUrl.trim()}
                    onClick={handleAddToWatchQueue}
                    className={`inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-4 text-xs font-bold text-slate-200 transition hover:bg-white/12 disabled:opacity-40 cursor-pointer ${
                      watchPartyTheaterMode ? "h-10" : "h-11"
                    }`}
                  >
                    <Plus className="h-4 w-4" />
                    Na fila
                  </button>
                  <button
                    type="submit"
                    disabled={watchPartyBusy || !watchPartyUrl.trim()}
                    className={`inline-flex items-center gap-1.5 rounded-full bg-[#0066FF] px-5 text-xs font-extrabold text-white shadow-[0_8px_20px_-6px_rgba(0,102,255,0.65)] transition hover:bg-[#1a75ff] disabled:opacity-50 cursor-pointer ${
                      watchPartyTheaterMode ? "h-10" : "h-11"
                    }`}
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    {watchPartyBusy ? "Abrindo..." : "Assistir agora"}
                  </button>
                </div>
              </form>

              <div
                className={`grid flex-1 gap-4 ${
                  watchPartyTheaterMode
                    ? "grid-cols-1"
                    : "lg:grid-cols-[1fr_320px]"
                }`}
              >
                {/* Player Principal 16:9 */}
                <div className="flex flex-col items-center justify-center">
                  {watchParty ? (
                    <div
                      className={`w-full overflow-hidden border border-white/15 bg-black shadow-2xl transition-all ${
                        watchPartyTheaterMode
                          ? "h-[calc(100dvh-168px)] min-h-[380px] rounded-2xl"
                          : "aspect-video rounded-3xl"
                      }`}
                    >
                      {watchParty.provider === "video" ? (
                        <video
                          key={watchParty.embedUrl}
                          src={watchParty.embedUrl}
                          controls
                          autoPlay
                          className="h-full w-full bg-black"
                        />
                      ) : (
                        <iframe
                          key={watchParty.embedUrl}
                          src={
                            watchParty.embedUrl ||
                            (watchParty.videoId
                              ? `https://www.youtube.com/embed/${watchParty.videoId}?autoplay=1`
                              : "")
                          }
                          title={watchParty.title || "Watch Party"}
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                          allowFullScreen
                          className="h-full w-full border-0"
                        />
                      )}
                    </div>
                  ) : (
                    <div className="flex aspect-video w-full max-w-4xl flex-col items-center justify-center rounded-3xl border border-dashed border-white/15 bg-[#12161D]/60 p-8 text-center">
                      <Tv className="h-12 w-12 text-slate-600" />
                      <h3 className="font-display mt-3 text-lg font-extrabold text-white">
                        Nenhum link tocando ainda
                      </h3>
                      <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-400">
                        Cole qualquer link do YouTube, Twitch, Vimeo, vídeo MP4 ou URL acima e clique em{" "}
                        <strong className="text-white">Assistir agora</strong> para sincronizar com todo o canal.
                      </p>
                    </div>
                  )}
                </div>

                {/* Fila de Links (normal à direita, ou gaveta flutuante no Modo Teatro) */}
                {!watchPartyTheaterMode || watchPartyTheaterQueueOpen ? (
                  <aside
                    className={`flex flex-col rounded-3xl border border-white/10 bg-[#12161D]/95 p-4 ${
                      watchPartyTheaterMode
                        ? "animate-msg-in fixed top-16 right-4 bottom-4 z-50 w-80 shadow-[0_24px_80px_-16px_rgba(0,0,0,0.9)] backdrop-blur-xl"
                        : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-extrabold tracking-[0.08em] text-slate-200 uppercase">
                        Fila de links ({watchPartyQueue.length})
                      </p>
                      <div className="flex items-center gap-2">
                        {watchPartyQueue.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => setWatchPartyQueue([])}
                            className="text-xs font-semibold text-slate-400 hover:text-rose-400 cursor-pointer"
                          >
                            Limpar
                          </button>
                        ) : null}
                        {watchPartyTheaterMode ? (
                          <button
                            type="button"
                            onClick={() => setWatchPartyTheaterQueueOpen(false)}
                            aria-label="Fechar fila"
                            className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {watchPartyQueue.length === 0 ? (
                      <p className="mt-4 text-xs leading-relaxed text-slate-400">
                        Use o botão <strong className="text-slate-200">+ Na fila</strong> para montar uma lista de vídeos e trocar com 1 clique.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-2 overflow-y-auto pr-0.5">
                        {watchPartyQueue.map((item, idx) => {
                          const platform = detectWatchPartyPlatform(item.url);
                          const isCopied = copiedWatchLinkId === item.id;
                          return (
                            <div
                              key={item.id}
                              className="rounded-2xl border border-white/10 bg-[#090B0E]/80 p-3 transition hover:border-white/20"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    void launchWatchPartyLink(item.url);
                                    setWatchPartyQueue((prev) =>
                                      prev.filter((q) => q.id !== item.id)
                                    );
                                  }}
                                  className="min-w-0 flex-1 text-left cursor-pointer"
                                >
                                  <div className="mb-1.5 flex items-center gap-1.5">
                                    <span className="font-mono-data text-xs font-bold text-slate-500">
                                      #{idx + 1}
                                    </span>
                                    <span
                                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-bold ${platform.badgeClass}`}
                                    >
                                      {platform.label}
                                    </span>
                                  </div>
                                  <p className="truncate text-xs font-bold text-white hover:text-sky-300">
                                    {item.label}
                                  </p>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setWatchPartyQueue((prev) =>
                                      prev.filter((q) => q.id !== item.id)
                                    )
                                  }
                                  aria-label="Remover da fila"
                                  title="Remover da fila"
                                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-white/10 hover:text-rose-400 cursor-pointer"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>

                              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/10 pt-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    void launchWatchPartyLink(item.url);
                                    setWatchPartyQueue((prev) =>
                                      prev.filter((q) => q.id !== item.id)
                                    );
                                  }}
                                  className="inline-flex h-7 items-center gap-1 rounded-full bg-[#0066FF]/20 px-2.5 text-xs font-bold text-[#60a5fa] transition hover:bg-[#0066FF] hover:text-white cursor-pointer"
                                >
                                  <Play className="h-3 w-3 fill-current" />
                                  <span>Tocar</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCopyWatchLink(item.id, item.url)
                                  }
                                  className={`inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs font-bold transition cursor-pointer ${
                                    isCopied
                                      ? "border-[#22C55E]/40 bg-[#22C55E]/15 text-[#4ade80]"
                                      : "border-white/10 bg-white/5 text-slate-300 hover:border-white/25 hover:text-white"
                                  }`}
                                >
                                  {isCopied ? (
                                    <>
                                      <Check className="h-3 w-3" />
                                      <span>Copiado!</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-3 w-3" />
                                      <span>Copiar link</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </aside>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}

        {/* Feed de Mensagens (agrupadas estilo Discord + separador de data + busca) */}
        <div className="flex-1 space-y-1 overflow-y-auto px-4 py-4 sm:px-6">
          {filteredMessages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-xs text-[var(--text-muted)]">
              <Hash className="mb-2 h-8 w-8 opacity-30" />
              <p className="font-bold text-[var(--text-secondary)]">
                {chatSearch.trim()
                  ? `Nenhum resultado para "${chatSearch.trim()}"`
                  : `Nenhuma mensagem ainda em #${activeTextChannel?.name ?? "geral"}`}
              </p>
              <p className="mt-1">
                {chatSearch.trim()
                  ? "Tente outro termo ou limpe a busca."
                  : "Mande um oi ou abra a aba Jogos para chamar seu squad!"}
              </p>
            </div>
          ) : (
            filteredMessages.map((m, idx) => {
              const isMine = m.userId === user.id;
              const isEditing = editingMessageId === m.id;
              const prev = idx > 0 ? filteredMessages[idx - 1] : null;
              const msgDate = new Date(m.createdAt);
              const prevDate = prev ? new Date(prev.createdAt) : null;
              const showDateDivider =
                !prevDate ||
                msgDate.toDateString() !== prevDate.toDateString();
              const isGrouped =
                !showDateDivider &&
                Boolean(prev) &&
                prev!.userId === m.userId &&
                !m.replyTo &&
                msgDate.getTime() - prevDate!.getTime() < 5 * 60 * 1000;
              const dateLabel =
                msgDate.toDateString() === new Date().toDateString()
                  ? "Hoje"
                  : new Intl.DateTimeFormat("pt-BR", {
                      day: "2-digit",
                      month: "short",
                    }).format(msgDate);
              return (
                <div key={m.id}>
                  {showDateDivider ? (
                    <div className="my-3 flex items-center gap-3">
                      <div className="h-px flex-1 bg-[var(--border-subtle)]" />
                      <span className="font-mono-data text-[10px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
                        {dateLabel}
                      </span>
                      <div className="h-px flex-1 bg-[var(--border-subtle)]" />
                    </div>
                  ) : null}
                  <div
                    className={`animate-msg-in group relative -mx-2 flex items-start gap-3 rounded-2xl px-2.5 transition-colors hover:bg-[var(--surface-subtle)]/75 ${
                      isGrouped ? "py-0.5" : "mt-2 py-1.5"
                    } ${
                      doesMessageMentionUser(m.content, user.name)
                        ? "border-l-2 border-amber-400 bg-amber-500/10"
                        : ""
                    }`}
                  >
                  {/* Barra de Ações Rápidas no Hover (floating glass pill) */}
                  <div
                    className={`glass-pill-bar absolute -top-3.5 right-2 z-10 flex items-center gap-0.5 rounded-full px-1.5 py-0.5 transition-all duration-150 ${
                      copiedMessageId === m.id
                        ? "pointer-events-auto translate-y-0 opacity-100"
                        : "pointer-events-none translate-y-1 opacity-0 group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100"
                    }`}
                  >
                    {QUICK_REACTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => void handleToggleReaction(m.id, emoji)}
                        title={`Reagir com ${emoji}`}
                        className="flex h-7 w-7 items-center justify-center rounded-full text-xs transition hover:scale-110 hover:bg-[var(--surface-subtle)] active:scale-95 cursor-pointer"
                      >
                        {emoji}
                      </button>
                    ))}
                    <div className="mx-0.5 h-4 w-px bg-[var(--border-subtle)]" />
                    {m.content ? (
                      <button
                        type="button"
                        onClick={() => handleCopyMessage(m.id, m.content)}
                        title={
                          copiedMessageId === m.id
                            ? "Copiado!"
                            : "Copiar texto"
                        }
                        aria-label="Copiar texto da mensagem"
                        className={`flex h-7 items-center justify-center gap-1 rounded-full transition cursor-pointer ${
                          copiedMessageId === m.id
                            ? "bg-[var(--status-success-soft)] px-2 text-xs font-semibold text-[#22C55E]"
                            : "w-7 text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {copiedMessageId === m.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 shrink-0" />
                            <span>Copiado!</span>
                          </>
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setReplyingTo(m)}
                      title="Responder"
                      aria-label="Responder mensagem"
                      className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <Reply className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleTogglePinMessage(m)}
                      title={m.pinned ? "Desafixar mensagem" : "Fixar mensagem"}
                      aria-label="Fixar mensagem"
                      className={`flex h-7 w-7 items-center justify-center rounded-full transition hover:bg-[var(--surface-subtle)] cursor-pointer ${
                        m.pinned
                          ? "text-amber-400"
                          : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <Pin className="h-3.5 w-3.5" />
                    </button>
                    {isMine ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMessageId(m.id);
                            setEditingContent(m.content);
                          }}
                          title="Editar mensagem"
                          aria-label="Editar mensagem"
                          className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteMessage(m.id)}
                          title="Excluir mensagem"
                          aria-label="Excluir mensagem"
                          className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--status-danger-soft)] hover:text-[var(--status-danger-text)] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : null}
                  </div>

                  {isGrouped ? (
                    <span className="mt-0.5 w-9 shrink-0 text-right font-mono-data text-xs text-[var(--text-muted)] opacity-0 transition-opacity group-hover:opacity-100">
                      {new Intl.DateTimeFormat("pt-BR", {
                        hour: "2-digit",
                        minute: "2-digit",
                      }).format(msgDate)}
                    </span>
                  ) : (
                    <span
                      className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl text-xs font-extrabold text-white"
                      style={{ backgroundColor: m.authorColor }}
                    >
                      {m.authorName.charAt(0).toUpperCase()}
                    </span>
                  )}

                  <div className="min-w-0 flex-1">
                    {/* Citação de resposta */}
                    {m.replyTo ? (
                      <div className="mb-1.5 flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] border-l-2 border-l-[#0066FF] bg-[var(--surface-card)]/85 px-2.5 py-1 text-xs text-[var(--text-muted)]">
                        <Reply className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                        <span className="shrink-0 font-bold text-[var(--text-primary)]">
                          {m.replyTo.authorName}
                        </span>
                        <span className="truncate text-[var(--text-secondary)]">
                          {m.replyTo.content}
                        </span>
                      </div>
                    ) : null}

                    {!isGrouped ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[var(--text-primary)]">
                          {m.authorName}
                        </span>
                        {m.authorGame ? (
                          <span className="rounded-full bg-[var(--status-success-soft)] px-2 py-0.5 text-xs font-bold text-[var(--status-success-text)]">
                            Jogando {m.authorGame}
                          </span>
                        ) : null}
                        <span className="font-mono-data text-xs text-[var(--text-muted)]">
                          {new Intl.DateTimeFormat("pt-BR", {
                            hour: "2-digit",
                            minute: "2-digit",
                          }).format(msgDate)}
                        </span>
                        {m.editedAt ? (
                          <span className="text-xs text-[var(--text-muted)]">
                            (editado)
                          </span>
                        ) : null}
                      </div>
                    ) : null}

                    {isEditing ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleSaveEditMessage(m.id);
                        }}
                        className="mt-1.5 flex items-center gap-2"
                      >
                        <input
                          type="text"
                          value={editingContent}
                          onChange={(e) => setEditingContent(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") {
                              setEditingMessageId(null);
                              setEditingContent("");
                            }
                          }}
                          autoFocus
                          className="h-9 flex-1 rounded-xl border border-[#0066FF] bg-[var(--surface-card)] px-3 text-sm text-[var(--text-primary)] focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="h-9 rounded-full bg-[#0066FF] px-3.5 text-xs font-bold text-white cursor-pointer"
                        >
                          Salvar
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMessageId(null);
                            setEditingContent("");
                          }}
                          className="h-9 rounded-full border border-[var(--border-subtle)] px-3 text-xs font-bold text-[var(--text-muted)] cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </form>
                    ) : (
                      <>
                        {m.content ? (
                          <RichMessageContent
                            content={m.content}
                            myName={user.name}
                          />
                        ) : null}
                        {m.imageUrl ? (
                          <button
                            type="button"
                            onClick={() => setLightboxImage(m.imageUrl!)}
                            aria-label="Abrir imagem em tela cheia"
                            className="group/img relative mt-2 block overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[#090B0E]/60 transition hover:border-[#0066FF]/60 cursor-pointer"
                          >
                            <img
                              src={m.imageUrl}
                              alt="Imagem anexada"
                              className="max-h-80 max-w-full object-contain transition-transform duration-200 group-hover/img:scale-[1.015]"
                            />
                            <span className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#090B0E]/80 px-2.5 py-1 text-xs font-semibold text-white opacity-0 backdrop-blur-md transition-opacity duration-150 group-hover/img:opacity-100">
                              <Maximize2 className="h-3.5 w-3.5" />
                              Ampliar
                            </span>
                          </button>
                        ) : null}
                        {m.attachmentUrl && m.attachmentName ? (
                          <a
                            href={m.attachmentUrl}
                            download={m.attachmentName}
                            className="mt-2 inline-flex items-center gap-2.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-card)] px-3.5 py-2.5 text-xs font-bold text-[var(--text-primary)] transition hover:border-[#0066FF]"
                          >
                            <FileText className="h-4 w-4 text-[var(--accent-text)]" />
                            <span className="max-w-[240px] truncate">
                              {m.attachmentName}
                            </span>
                            <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] text-[var(--accent-text)]">
                              Baixar
                            </span>
                          </a>
                        ) : null}
                        {m.poll ? (
                          <div className="mt-2 max-w-md space-y-2 rounded-2xl border border-[var(--accent-border)] bg-[var(--surface-card)] p-3.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-[var(--text-primary)]">
                                {m.poll.question}
                              </span>
                              <span className="font-mono-data text-[10px] font-bold text-[var(--text-muted)]">
                                {m.poll.totalVotes}{" "}
                                {m.poll.totalVotes === 1 ? "voto" : "votos"}
                              </span>
                            </div>
                            <div className="space-y-1.5">
                              {m.poll.options.map((opt) => {
                                const pct =
                                  m.poll!.totalVotes > 0
                                    ? Math.round(
                                        (opt.votes / m.poll!.totalVotes) * 100
                                      )
                                    : 0;
                                return (
                                  <button
                                    key={opt.index}
                                    type="button"
                                    onClick={() =>
                                      void handleVotePoll(m.poll!.id, opt.index)
                                    }
                                    className={`relative flex w-full items-center justify-between overflow-hidden rounded-xl border px-3 py-2 text-left text-xs font-bold transition cursor-pointer ${
                                      opt.votedByMe
                                        ? "border-[#0066FF] bg-[var(--accent-soft)] text-[var(--text-primary)]"
                                        : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:border-[#0066FF]"
                                    }`}
                                  >
                                    <span
                                      className="pointer-events-none absolute inset-y-0 left-0 bg-[#0066FF]/20 transition-all"
                                      style={{ width: `${pct}%` }}
                                    />
                                    <span className="relative z-10 truncate">
                                      {opt.votedByMe ? "✓ " : ""}
                                      {opt.label}
                                    </span>
                                    <span className="relative z-10 font-mono-data text-[11px]">
                                      {pct}% ({opt.votes})
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ) : null}
                      </>
                    )}

                    {/* Card Interativo de Convite de Jogo */}
                    {m.gameLaunchTitle && m.gameLaunchUri ? (
                      <div className="mt-2 inline-flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--accent-border)] bg-[var(--surface-card)] p-3">
                        <div className="flex items-center gap-2">
                          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
                            <Gamepad2 className="h-4 w-4" />
                          </span>
                          <div>
                            <p className="text-xs font-extrabold text-[var(--text-primary)]">
                              {m.gameLaunchTitle}
                            </p>
                            <p className="text-[10px] text-[var(--text-muted)]">
                              Convite direto do Pulse
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void handleLaunchGame({
                              title: m.gameLaunchTitle!,
                              launchUri: m.gameLaunchUri!,
                            })
                          }
                          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#0066FF] px-3.5 text-xs font-bold text-white hover:bg-[#1a75ff] cursor-pointer"
                        >
                          <Play className="h-3 w-3 fill-current" />
                          Iniciar jogo
                        </button>
                      </div>
                    ) : null}

                    {/* Reações da Mensagem */}
                    {m.reactions && m.reactions.length > 0 ? (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {m.reactions.map((rx) => (
                          <button
                            key={rx.emoji}
                            type="button"
                            onClick={() =>
                              void handleToggleReaction(m.id, rx.emoji)
                            }
                            className={`inline-flex h-6 items-center gap-1 rounded-full border px-2 text-xs font-bold transition cursor-pointer ${
                              rx.reactedByMe
                                ? "border-[#0066FF] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                                : "border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                            }`}
                          >
                            <span>{rx.emoji}</span>
                            <span className="font-mono-data text-[10px]">
                              {rx.count}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
                </div>
              );
            })
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Barra de Resposta (quando respondendo alguém) */}
        {replyingTo ? (
          <div className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] bg-[var(--surface-card)] px-4 py-2.5 text-xs">
            <div className="flex min-w-0 flex-1 items-center gap-2.5 border-l-2 border-[#0066FF] pl-2.5">
              <Reply className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
              <span className="shrink-0 font-bold text-[var(--text-primary)]">
                Respondendo a {replyingTo.authorName}
              </span>
              <span className="truncate text-[var(--text-muted)]">
                {replyingTo.content || "Imagem anexada"}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setReplyingTo(null)}
              aria-label="Cancelar resposta"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}

        {/* Indicador de "digitando..." + status SSE tempo real */}
        {Object.keys(typingPeers).length > 0 ? (
          <div className="flex items-center gap-2 border-t border-[var(--border-subtle)]/60 bg-[var(--surface-header)] px-4 py-1 text-[11px] font-semibold text-[var(--text-muted)]">
            <span className="inline-flex gap-0.5">
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#0066FF]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#0066FF] [animation-delay:100ms]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#0066FF] [animation-delay:200ms]" />
            </span>
            <span>
              {Object.values(typingPeers).join(", ")}{" "}
              {Object.keys(typingPeers).length > 1
                ? "estão digitando..."
                : "está digitando..."}
            </span>
          </div>
        ) : null}

        {/* Preview de Imagem / Print anexada */}
        {draftImage ? (
          <div className="flex items-center gap-3 border-t border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-4 py-2">
            <img
              src={draftImage}
              alt="Preview"
              className="h-14 w-20 rounded-xl border border-[var(--border-subtle)] object-cover"
            />
            <span className="flex-1 text-xs font-semibold text-[var(--text-secondary)]">
              Print/imagem pronto para envio
            </span>
            <button
              type="button"
              onClick={() => setDraftImage(null)}
              aria-label="Remover imagem"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[#F83A3A] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : null}

        {/* Autocomplete de @menções */}
        {(() => {
          const match = draft.match(/(?:^|\s)@([\p{L}\p{N}_.-]*)$/u);
          if (!match) return null;
          const q = match[1].toLowerCase();
          const candidates = [
            { id: "everyone", name: "everyone", color: "#F59E0B" },
            ...members.map((mem) => ({
              id: mem.id,
              name: mem.name,
              color: mem.avatarColor,
            })),
          ]
            .filter((c) => c.name.toLowerCase().includes(q))
            .slice(0, 5);
          if (candidates.length === 0) return null;
          return (
            <div className="border-t border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-2">
              <p className="mb-1 px-1 text-[10px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
                Mencionar membro
              </p>
              <div className="flex flex-wrap gap-1.5">
                {candidates.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      const handle = c.name.split(/\s+/)[0];
                      setDraft((prev) =>
                        prev.replace(
                          /(^|\s)@[\p{L}\p{N}_.-]*$/u,
                          `$1@${handle} `
                        )
                      );
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs font-bold text-[var(--text-primary)] hover:border-[#0066FF] cursor-pointer"
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: c.color }}
                    />
                    @{c.name}
                  </button>
                ))}
              </div>
            </div>
          );
        })()}

        {/* Preview de Arquivo anexado */}
        {draftAttachment ? (
          <div className="flex items-center gap-2.5 border-t border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-4 py-2 text-xs">
            <FileText className="h-4 w-4 text-[var(--accent-text)]" />
            <span className="flex-1 truncate font-bold text-[var(--text-primary)]">
              {draftAttachment.name}
            </span>
            <button
              type="button"
              onClick={() => setDraftAttachment(null)}
              aria-label="Remover arquivo"
              className="text-[var(--text-muted)] hover:text-[#F83A3A] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : null}

        {/* Barra de Envio de Mensagem (com Ctrl+V print, anexo, arquivo, enquete e SSE) */}
        <form
          onSubmit={handleSendMessage}
          className="border-t border-[var(--border-subtle)] bg-[var(--surface-header)] px-4 pt-3 pb-2"
        >
          <div className="flex items-end gap-2">
          <input
            ref={channelFileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleAttachChannelImage(file);
              e.target.value = "";
            }}
          />
          <input
            ref={generalFileInputRef}
            type="file"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleAttachGeneralFile(file);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => channelFileInputRef.current?.click()}
            title="Anexar imagem ou colar print (Ctrl+V)"
            aria-label="Anexar imagem"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] transition hover:border-[#0066FF] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <ImagePlus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => generalFileInputRef.current?.click()}
            title="Anexar arquivo (.txt, .pdf, .zip até 1.5MB)"
            aria-label="Anexar arquivo"
            className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] transition hover:border-[#0066FF] hover:text-[var(--text-primary)] sm:flex cursor-pointer"
          >
            <Paperclip className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setPollModalOpen(true)}
            title="Criar Enquete (Poll)"
            aria-label="Criar enquete"
            className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] transition hover:border-[#0066FF] hover:text-[var(--text-primary)] sm:flex cursor-pointer"
          >
            <BarChart2 className="h-4 w-4" />
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => setEmojiPickerOpen((v) => !v)}
              title="Inserir emoji"
              aria-label="Inserir emoji"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] transition hover:border-[#0066FF] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Smile className="h-4 w-4" />
            </button>
            {emojiPickerOpen ? (
              <div className="absolute bottom-14 left-0 z-40 grid w-64 grid-cols-6 gap-1 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-card)] p-2.5 shadow-2xl">
                {EMOJI_PICKER_LIST.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      setDraft((prev) => prev + em);
                      setEmojiPickerOpen(false);
                    }}
                    className="flex h-9 w-9 items-center justify-center rounded-xl text-lg transition hover:bg-[var(--surface-subtle)] cursor-pointer"
                  >
                    {em}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <div className="flex min-h-11 flex-1 items-center gap-2 rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-4 py-2 transition focus-within:border-[#0066FF] focus-within:ring-2 focus-within:ring-[#0066FF]/25">
            <textarea
              ref={composerTextareaRef}
              rows={1}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                notifyTyping();
                e.currentTarget.style.height = "auto";
                e.currentTarget.style.height = `${Math.min(e.currentTarget.scrollHeight, 128)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSendMessage();
                }
              }}
              onPaste={(e) => {
                const items = e.clipboardData?.items;
                if (!items) return;
                for (const item of Array.from(items)) {
                  if (item.type.startsWith("image/")) {
                    const file = item.getAsFile();
                    if (file) {
                      e.preventDefault();
                      void handleAttachChannelImage(file);
                      break;
                    }
                  }
                }
              }}
              placeholder={`Conversar em #${activeTextChannel?.name ?? "geral"}... (@mencionar · Ctrl+V print)`}
              className="max-h-32 w-full resize-none bg-transparent text-sm leading-6 text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
            <span
              title={
                sseLive
                  ? "Chat conectado em tempo real (SSE)"
                  : "Reconectando stream em tempo real..."
              }
              className={`hidden h-2 w-2 shrink-0 rounded-full sm:inline-block ${
                sseLive ? "bg-[#22C55E]" : "bg-zinc-500"
              }`}
            />
          </div>
          <button
            type="submit"
            disabled={(!draft.trim() && !draftImage && !draftAttachment) || sending}
            aria-label="Enviar mensagem"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0066FF] text-white shadow-[0_6px_16px_-4px_rgba(0,102,255,0.55)] transition hover:bg-[#1a75ff] disabled:opacity-40 cursor-pointer"
          >
            <Send className="h-4 w-4" />
          </button>
          </div>
          <div className="mt-1.5 hidden items-center justify-between px-1 text-xs text-[var(--text-muted)] sm:flex">
            <span className="inline-flex items-center gap-1.5">
              <kbd className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-card)] px-1.5 py-0.5 text-xs font-semibold text-[var(--text-secondary)]">
                Enter
              </kbd>
              <span>enviar</span>
              <span aria-hidden="true">·</span>
              <kbd className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-card)] px-1.5 py-0.5 text-xs font-semibold text-[var(--text-secondary)]">
                Shift+Enter
              </kbd>
              <span>nova linha</span>
            </span>
            <span>**negrito** · *itálico* · `código`</span>
          </div>
        </form>
      </div>

      {/* 4. Coluna Direita: Membros do Servidor (Ajustável - Mostrar/Ocultar) */}
      {showMembers ? (
        <aside className="hidden w-60 shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--surface-subtle)] xl:flex">
        <div className="flex h-14 items-center justify-between border-b border-[var(--border-subtle)] px-4">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[var(--text-muted)]" />
            <span className="text-xs font-bold tracking-wider text-[var(--text-muted)] uppercase">
              Membros
            </span>
          </div>
          <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2 py-0.5 font-mono-data text-xs font-bold text-[var(--text-secondary)]">
            {members.length}
          </span>
        </div>
        <ul className="flex-1 space-y-1.5 overflow-y-auto p-3">
          {[...members]
            .sort((a, b) => Number(b.isOnline) - Number(a.isOnline))
            .map((m) => {
            const matchingGame = m.currentGame
              ? games.find(
                  (g) =>
                    g.title.toLowerCase() === m.currentGame!.toLowerCase() ||
                    m.currentGame!
                      .toLowerCase()
                      .includes(g.title.toLowerCase())
                )
              : null;
            const statusDotClass = !m.isOnline
              ? "bg-[var(--text-muted)]/70"
              : m.presenceStatus === "dnd"
                ? "bg-[#F83A3A]"
                : m.presenceStatus === "idle"
                  ? "bg-[#FFB74A]"
                  : "bg-[#22C55E]";
            const statusRingClass = !m.isOnline
              ? "ring-1 ring-[var(--border-strong)]"
              : m.presenceStatus === "dnd"
                ? "ring-2 ring-[#F83A3A] ring-offset-2 ring-offset-[var(--surface-subtle)]"
                : m.presenceStatus === "idle"
                  ? "ring-2 ring-[#FFB74A] ring-offset-2 ring-offset-[var(--surface-subtle)]"
                  : "ring-2 ring-[#22C55E] ring-offset-2 ring-offset-[var(--surface-subtle)]";
            const statusLabel = !m.isOnline
              ? "Offline"
              : m.presenceStatus === "dnd"
                ? "Não Perturbe"
                : m.presenceStatus === "idle"
                  ? "Ausente"
                  : "Online";
            return (
              <li
                key={m.id}
                className={`space-y-1 transition-opacity ${
                  m.isOnline ? "opacity-100" : "opacity-65 hover:opacity-100"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedPersonId(m.id)}
                  className="flex w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left transition hover:bg-[var(--surface-card)] cursor-pointer"
                >
                  <div className="relative shrink-0">
                    {m.avatarUrl ? (
                      <img
                        src={m.avatarUrl}
                        alt={m.name}
                        className={`h-8 w-8 rounded-full object-cover ${statusRingClass}`}
                      />
                    ) : (
                      <span
                        className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-extrabold text-white ${statusRingClass}`}
                        style={{ backgroundColor: m.avatarColor }}
                      >
                        {m.name.charAt(0).toUpperCase()}
                      </span>
                    )}
                    <span
                      title={statusLabel}
                      className={`absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-[var(--surface-subtle)] ${statusDotClass}`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p
                        className="truncate text-xs font-bold text-[var(--text-primary)]"
                        style={
                          m.customRoles?.[0]?.color
                            ? { color: m.customRoles[0].color }
                            : undefined
                        }
                      >
                        {m.name}
                      </p>
                      {m.customRoles?.[0] ? (
                        <span
                          className="rounded-full px-2 py-0.5 text-xs leading-none font-semibold text-white"
                          style={{ backgroundColor: m.customRoles[0].color }}
                        >
                          {m.customRoles[0].name}
                        </span>
                      ) : m.role === "owner" ? (
                        <span className="rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 text-xs leading-none font-semibold text-[var(--accent-text)]">
                          Dono
                        </span>
                      ) : null}
                    </div>
                    {m.currentGame ? (
                      <p className="mt-0.5 truncate text-xs font-semibold text-[var(--status-success-text)]">
                        Jogando {m.currentGame}
                      </p>
                    ) : (
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                        {statusLabel}
                      </p>
                    )}
                  </div>
                </button>
                {matchingGame && m.id !== user.id ? (
                  <button
                    type="button"
                    onClick={() => void handleLaunchGame(matchingGame)}
                    className="ml-11 inline-flex h-7 items-center gap-1.5 rounded-full bg-[#0066FF]/15 px-3 text-xs font-bold text-[#4d94ff] transition hover:bg-[#0066FF] hover:text-white cursor-pointer"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    Entrar na partida
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      </aside>
      ) : null}
        </>
      )}

      {/* Modal: Criar ou Entrar em Servidor */}
      {serverModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setServerModalOpen(false);
          }}
        >
          <div className="impact-card w-full max-w-md p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold">Servidores</h2>
              <button
                type="button"
                onClick={() => setServerModalOpen(false)}
                className="text-[var(--text-muted)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mb-4 grid grid-cols-2 gap-1 rounded-full bg-[var(--surface-subtle)] p-1">
              <button
                type="button"
                onClick={() => setServerModalTab("create")}
                className={`h-8 rounded-full text-xs font-bold cursor-pointer ${
                  serverModalTab === "create"
                    ? "bg-[#0066FF] text-white"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                Criar servidor
              </button>
              <button
                type="button"
                onClick={() => setServerModalTab("join")}
                className={`h-8 rounded-full text-xs font-bold cursor-pointer ${
                  serverModalTab === "join"
                    ? "bg-[#0066FF] text-white"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                Entrar com código
              </button>
            </div>
            <form onSubmit={handleCreateOrJoinServer} className="space-y-3">
              {serverModalTab === "create" ? (
                <input
                  type="text"
                  value={newServerName}
                  onChange={(e) => setNewServerName(e.target.value)}
                  placeholder="Nome do servidor (ex.: Squad Noite)"
                  autoFocus
                  className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-3.5 text-sm focus:border-[#0066FF] focus:outline-none"
                />
              ) : (
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="Código de convite (ex.: A1B2C3D4)"
                  autoFocus
                  className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-3.5 font-mono-data text-sm uppercase focus:border-[#0066FF] focus:outline-none"
                />
              )}
              <button
                type="submit"
                className="h-11 w-full rounded-full bg-[#0066FF] text-xs font-bold text-white hover:bg-[#1a75ff] cursor-pointer"
              >
                {serverModalTab === "create" ? "Criar servidor" : "Entrar no servidor"}
              </button>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: Criar Canal */}
      {channelModalType ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setChannelModalType(null);
          }}
        >
          <div className="impact-card w-full max-w-sm p-6">
            <h2 className="font-display mb-3 text-lg font-extrabold">
              Novo canal de {channelModalType === "voice" ? "Voz & Tela" : "Texto"}
            </h2>
            <form onSubmit={handleCreateChannel} className="space-y-3">
              <input
                type="text"
                value={newChannelName}
                onChange={(e) => setNewChannelName(e.target.value)}
                placeholder={
                  channelModalType === "voice" ? "Ex.: Ranked / Duo" : "Ex.: memes"
                }
                autoFocus
                className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-3.5 text-sm focus:border-[#0066FF] focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setChannelModalType(null)}
                  className="h-10 rounded-full border border-[var(--border-subtle)] text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="h-10 rounded-full bg-[#0066FF] text-xs font-bold text-white cursor-pointer"
                >
                  Criar
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: Configurações do Squad (Renomear, Convite, Deletar / Sair) */}
      {serverSettingsOpen && activeServer ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setServerSettingsOpen(false);
          }}
        >
          <div className="impact-card w-full max-w-md space-y-5 p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold">
                Configurações do Squad
              </h2>
              <button
                type="button"
                onClick={() => setServerSettingsOpen(false)}
                aria-label="Fechar"
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {activeServer.role === "owner" ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleUpdateServer({ name: editServerName });
                }}
                className="space-y-2.5"
              >
                <label className="text-xs font-bold text-[var(--text-muted)] uppercase">
                  Nome do Squad
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={editServerName}
                    onChange={(e) => setEditServerName(e.target.value)}
                    className="h-10 flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-3 text-sm focus:border-[#0066FF] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="h-10 rounded-full bg-[#0066FF] px-4 text-xs font-bold text-white hover:bg-[#1a75ff] cursor-pointer"
                  >
                    Salvar
                  </button>
                </div>
              </form>
            ) : null}

            <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5">
              <p className="text-[11px] font-bold text-[var(--text-muted)] uppercase">
                Código de convite
              </p>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-data text-base font-extrabold tracking-widest text-[var(--accent-text)]">
                  {activeServer.inviteCode}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={copyInviteCode}
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--surface-card)] px-3 text-xs font-bold cursor-pointer"
                  >
                    <Copy className="h-3 w-3" />
                    Copiar
                  </button>
                  {activeServer.role === "owner" ? (
                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdateServer({ regenerateInvite: true })
                      }
                      title="Gerar novo código"
                      className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Cargos Coloridos do Squad (apenas dono) */}
            {activeServer.role === "owner" ? (
              <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5">
                <p className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--text-muted)] uppercase">
                  <Shield className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  Cargos coloridos ({serverRoles.length})
                </p>
                {serverRoles.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {serverRoles.map((r) => (
                      <span
                        key={r.id}
                        className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white"
                        style={{ backgroundColor: r.color }}
                      >
                        {r.name}
                      </span>
                    ))}
                  </div>
                ) : null}
                <form onSubmit={handleCreateRole} className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={newRoleColor}
                    onChange={(e) => setNewRoleColor(e.target.value)}
                    aria-label="Cor do cargo"
                    className="h-9 w-9 shrink-0 cursor-pointer rounded-lg border border-[var(--border-strong)] bg-transparent p-0.5"
                  />
                  <input
                    type="text"
                    value={newRoleName}
                    onChange={(e) => setNewRoleName(e.target.value)}
                    placeholder="Novo cargo (ex: Admin, VIP)"
                    maxLength={28}
                    className="h-9 flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-card)] px-3 text-xs focus:border-[#0066FF] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="h-9 rounded-full bg-[#0066FF] px-3.5 text-xs font-bold text-white hover:bg-[#1a75ff] cursor-pointer"
                  >
                    Criar
                  </button>
                </form>
              </div>
            ) : null}

            <div className="border-t border-[var(--border-subtle)] pt-4">
              {activeServer.role === "owner" ? (
                confirmDeleteServer ? (
                  <div className="space-y-2.5 rounded-2xl border border-[var(--status-danger-border)] bg-[var(--status-danger-soft)] p-3.5">
                    <p className="text-xs font-bold text-[var(--status-danger-text)]">
                      Tem certeza? Todos os canais e mensagens de &ldquo;{activeServer.name}&rdquo; serão apagados permanentemente.
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteServer(false)}
                        className="h-9 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)] text-xs font-bold cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteOrLeaveServer()}
                        className="h-9 rounded-full bg-[#F83A3A] text-xs font-extrabold text-white cursor-pointer"
                      >
                        Confirmar exclusão
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteServer(true)}
                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-soft)] text-xs font-bold text-[var(--status-danger-text)] hover:bg-[#F83A3A] hover:text-white cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Deletar squad
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={() => void handleDeleteOrLeaveServer()}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-soft)] text-xs font-bold text-[var(--status-danger-text)] hover:bg-[#F83A3A] hover:text-white cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sair do squad
                </button>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Modal: Controle Individual de Pessoa (Volume 0–200%, Mutar, Mover de Sala, Expulsar) */}
      {selectedPersonId && activeServer
        ? (() => {
            const member = members.find((m) => m.id === selectedPersonId);
            const voicePeer = voiceParticipants.find(
              (p) => p.userId === selectedPersonId
            );
            const personName = member?.name ?? voicePeer?.name ?? "Usuário";
            const personColor =
              member?.avatarColor ?? voicePeer?.avatarColor ?? "#0066FF";
            const isSelf = selectedPersonId === user.id;
            const isOwner = activeServer.role === "owner";
            const vol = peerVolumes[selectedPersonId] ?? 100;
            const isLocalMuted = Boolean(peerLocalMuted[selectedPersonId]);
            const otherVoiceChannels = voiceChannels.filter(
              (c) => c.id !== voicePeer?.channelId
            );

            return (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
                role="dialog"
                aria-modal="true"
                onClick={(e) => {
                  if (e.target === e.currentTarget) setSelectedPersonId(null);
                }}
              >
                <div className="impact-card w-full max-w-sm space-y-4 p-5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {member?.avatarUrl ? (
                        <img
                          src={member.avatarUrl}
                          alt={personName}
                          className="h-11 w-11 shrink-0 rounded-2xl object-cover"
                        />
                      ) : (
                        <span
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-sm font-extrabold text-white"
                          style={{ backgroundColor: personColor }}
                        >
                          {personName.charAt(0).toUpperCase()}
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="font-display truncate text-base font-extrabold text-[var(--text-primary)]">
                          {personName} {isSelf ? "(Você)" : ""}
                        </p>
                        <p className="text-xs text-[var(--text-muted)]">
                          {voicePeer
                            ? `Em voz · ${
                                voiceChannels.find(
                                  (c) => c.id === voicePeer.channelId
                                )?.name ?? "Sala"
                              }`
                            : member?.isOnline
                            ? "Online no squad"
                            : "Offline"}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedPersonId(null)}
                      aria-label="Fechar"
                      className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Bio, Selo Steam e Ações Sociais (DM / Amigo) */}
                  {member?.bio ? (
                    <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                      {member.bio}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-1.5">
                    {!isSelf ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleQuickOpenDm(selectedPersonId)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#0066FF] px-3 text-xs font-bold text-white hover:bg-[#1a75ff] cursor-pointer"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          Mensagem DM
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleQuickAddFriend(selectedPersonId)
                          }
                          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-3 text-xs font-bold text-[var(--text-primary)] hover:border-[#0066FF] cursor-pointer"
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          Adicionar amigo
                        </button>
                      </>
                    ) : null}
                    {member?.steamProfileUrl ? (
                      <a
                        href={member.steamProfileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 items-center gap-1 rounded-full border border-[#1b2838] bg-[#16202d] px-3 text-xs font-bold text-sky-300 hover:brightness-110"
                      >
                        Steam
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : null}
                  </div>

                  {/* Cargos do Membro (dono pode atribuir/remover) */}
                  {serverRoles.length > 0 ? (
                    <div className="space-y-1.5">
                      <p className="flex items-center gap-1 text-[10px] font-extrabold tracking-wider text-[var(--text-muted)] uppercase">
                        <Shield className="h-3 w-3" />
                        Cargos no Squad
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {serverRoles.map((r) => {
                          const hasRole = Boolean(
                            member?.customRoles?.some((cr) => cr.id === r.id)
                          );
                          return (
                            <button
                              key={r.id}
                              type="button"
                              disabled={!isOwner}
                              onClick={() =>
                                void handleToggleMemberRole(
                                  selectedPersonId,
                                  r.id,
                                  !hasRole
                                )
                              }
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                                isOwner ? "cursor-pointer" : "cursor-default"
                              } ${
                                hasRole
                                  ? "border-transparent text-white"
                                  : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-muted)] opacity-60 hover:opacity-100"
                              }`}
                              style={
                                hasRole ? { backgroundColor: r.color } : undefined
                              }
                            >
                              {hasRole ? "✓ " : "+ "}
                              {r.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {/* Controles Locais de Som (para qualquer outra pessoa) */}
                  {!isSelf ? (
                    <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="text-[var(--text-secondary)]">
                          Volume do usuário
                        </span>
                        <span className="font-mono-data text-[var(--accent-text)]">
                          {isLocalMuted ? "Mutado" : `${vol}%`}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={200}
                        step={5}
                        value={isLocalMuted ? 0 : vol}
                        onChange={(e) => {
                          const next = Number(e.target.value);
                          setPeerVolumes((prev) => ({
                            ...prev,
                            [selectedPersonId]: next,
                          }));
                          if (next > 0 && isLocalMuted) {
                            setPeerLocalMuted((prev) => ({
                              ...prev,
                              [selectedPersonId]: false,
                            }));
                          }
                        }}
                        className="w-full accent-[#0066FF] cursor-pointer"
                      />
                      <div className="flex items-center justify-between text-[10px] font-mono-data text-[var(--text-muted)]">
                        <span>0%</span>
                        <span>100%</span>
                        <span>200% (Boost)</span>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setPeerLocalMuted((prev) => ({
                            ...prev,
                            [selectedPersonId]: !prev[selectedPersonId],
                          }))
                        }
                        className={`inline-flex h-9 w-full items-center justify-center gap-2 rounded-full border text-xs font-bold transition cursor-pointer ${
                          isLocalMuted
                            ? "border-[var(--status-danger-border)] bg-[var(--status-danger-soft)] text-[var(--status-danger-text)]"
                            : "border-[var(--border-strong)] bg-[var(--surface-card)] text-[var(--text-primary)] hover:border-[#0066FF]"
                        }`}
                      >
                        {isLocalMuted ? (
                          <>
                            <Volume2 className="h-3.5 w-3.5" />
                            Desmutar para mim
                          </>
                        ) : (
                          <>
                            <VolumeX className="h-3.5 w-3.5" />
                            Mutar para mim
                          </>
                        )}
                      </button>
                    </div>
                  ) : null}

                  {/* Moderação do Dono na Voz (Mover / Mutar na sala / Desconectar) */}
                  {isOwner && voicePeer ? (
                    <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
                      <p className="text-[11px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
                        Moderação de Voz
                      </p>

                      {otherVoiceChannels.length > 0 ? (
                        <div className="space-y-1.5">
                          <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
                            <ArrowRightLeft className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                            Mover para outra sala:
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {otherVoiceChannels.map((ch) => (
                              <button
                                key={ch.id}
                                type="button"
                                onClick={() =>
                                  void handleModerateVoice(
                                    selectedPersonId,
                                    "move",
                                    { targetChannelId: ch.id }
                                  )
                                }
                                className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-3 text-xs font-bold hover:border-[#0066FF] hover:text-[var(--accent-text)] cursor-pointer"
                              >
                                <Volume2 className="h-3 w-3" />
                                {ch.name}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      {!isSelf ? (
                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              void handleModerateVoice(
                                selectedPersonId,
                                "mute",
                                { serverMuted: !voicePeer.serverMuted }
                              )
                            }
                            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--surface-subtle)] text-xs font-bold hover:border-[#0066FF] cursor-pointer"
                          >
                            {voicePeer.serverMuted ? (
                              <>
                                <Mic className="h-3.5 w-3.5 text-[var(--status-success-text)]" />
                                Desmutar sala
                              </>
                            ) : (
                              <>
                                <MicOff className="h-3.5 w-3.5 text-[var(--status-danger-text)]" />
                                Mutar na sala
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              void handleModerateVoice(
                                selectedPersonId,
                                "disconnect"
                              )
                            }
                            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-soft)] text-xs font-bold text-[var(--status-danger-text)] hover:bg-[#F83A3A] hover:text-white cursor-pointer"
                          >
                            <PhoneOff className="h-3.5 w-3.5" />
                            Desconectar
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {/* Expulsar do Squad (dono -> outro membro) */}
                  {isOwner && !isSelf && member ? (
                    <div className="border-t border-[var(--border-subtle)] pt-3">
                      <button
                        type="button"
                        onClick={() =>
                          void handleKickMember(selectedPersonId, personName)
                        }
                        className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-soft)] text-xs font-bold text-[var(--status-danger-text)] hover:bg-[#F83A3A] hover:text-white cursor-pointer"
                      >
                        <UserMinus className="h-3.5 w-3.5" />
                        Expulsar do squad
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })()
        : null}
      {/* Modal: Opções do Canal (Renomear & Excluir) */}
      {editingChannel && activeServer ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingChannel(null);
          }}
        >
          <div className="impact-card w-full max-w-sm space-y-4 p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold">
                Opções do Canal
              </h2>
              <button
                type="button"
                onClick={() => setEditingChannel(null)}
                aria-label="Fechar"
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleRenameChannel} className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[var(--text-muted)] uppercase">
                  Nome do canal
                </label>
                <input
                  type="text"
                  value={editChannelName}
                  onChange={(e) => setEditChannelName(e.target.value)}
                  autoFocus
                  className="h-10 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-3 text-sm focus:border-[#0066FF] focus:outline-none"
                />
              </div>
              {editingChannel.type === "text" ? (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[var(--text-muted)] uppercase">
                    Tópico / Descrição do canal
                  </label>
                  <input
                    type="text"
                    value={editChannelTopic}
                    onChange={(e) => setEditChannelTopic(e.target.value)}
                    placeholder="Ex: Papo solto e combinados do squad"
                    maxLength={140}
                    className="h-10 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-3 text-xs focus:border-[#0066FF] focus:outline-none"
                  />
                </div>
              ) : null}
              {serverRoles.length > 0 ? (
                <div className="space-y-1.5">
                  <label className="flex items-center gap-1 text-xs font-bold text-[var(--text-muted)] uppercase">
                    <Lock className="h-3 w-3" />
                    Permissão por cargo (canal privado)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditChannelRoleId("")}
                      className={`h-8 rounded-full border px-3 text-[11px] font-bold cursor-pointer ${
                        !editChannelRoleId
                          ? "border-[#0066FF] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                          : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]"
                      }`}
                    >
                      Público (todos)
                    </button>
                    {serverRoles.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setEditChannelRoleId(r.id)}
                        className={`h-8 rounded-full border px-3 text-[11px] font-bold cursor-pointer ${
                          editChannelRoleId === r.id
                            ? "border-transparent text-white"
                            : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]"
                        }`}
                        style={
                          editChannelRoleId === r.id
                            ? { backgroundColor: r.color }
                            : undefined
                        }
                      >
                        🔒 {r.name}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              <button
                type="submit"
                className="h-10 w-full rounded-full bg-[#0066FF] text-xs font-extrabold text-white hover:bg-[#1a75ff] cursor-pointer"
              >
                Salvar canal
              </button>
            </form>

            {(editingChannel.type === "text" && textChannels.length > 1) ||
            (editingChannel.type === "voice" && voiceChannels.length > 1) ? (
              <div className="border-t border-[var(--border-subtle)] pt-3">
                <button
                  type="button"
                  onClick={() => {
                    const ch = editingChannel;
                    setEditingChannel(null);
                    void handleDeleteChannel(ch);
                  }}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-soft)] text-xs font-bold text-[var(--status-danger-text)] hover:bg-[#F83A3A] hover:text-white cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Excluir canal
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Modal: Go Live — Escolher qualidade de transmissão (720p/1080p, 30/60 FPS, áudio) */}
      <ScreenShareModal
        open={goLiveModalOpen}
        onClose={() => setGoLiveModalOpen(false)}
        onStart={(opts) => void handleStartScreenShareWithOpts(opts)}
      />

      {/* Modal: Configurações do Usuário (Perfil, Voz & Áudio, Aparência) */}
      <UserSettingsModal
        open={userSettingsOpen}
        onClose={() => setUserSettingsOpen(false)}
        user={user}
        onUserUpdated={(updated) => {
          setUser(updated);
          if (activeServerId) void loadServerState(activeServerId);
          toast("Perfil atualizado!", "success");
        }}
        audioSettings={audioSettings}
        onAudioSettingsChange={handleUpdateAudioSettings}
        theme={theme}
        onToggleTheme={toggleTheme}
        onLogout={() => void handleLogout()}
        onImportSteam={handleImportSteamGames}
        importingSteam={importingSteam}
        onDisconnectSteam={handleDisconnectSteam}
      />

      {/* Lightbox de Imagem / Print em tela cheia */}
      {lightboxImage ? (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[#090B0E]/88 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-label="Visualização de imagem em tela cheia"
          onClick={() => setLightboxImage(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-lightbox-in relative flex max-h-[82dvh] max-w-[92vw] items-center justify-center overflow-hidden rounded-3xl border border-white/15 bg-[#12161D]/80 p-2 shadow-[0_24px_80px_-12px_rgba(0,0,0,0.9)]"
          >
            <img
              src={lightboxImage}
              alt="Imagem ampliada"
              className="max-h-[79dvh] max-w-[89vw] rounded-2xl object-contain"
            />
          </div>
          <div
            onClick={(e) => e.stopPropagation()}
            className="glass-pill-bar flex flex-wrap items-center gap-2 rounded-full px-3 py-2"
          >
            <a
              href={lightboxImage}
              download="pulse-imagem.png"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#0066FF] px-4 text-xs font-bold text-white transition hover:bg-[#1a75ff]"
            >
              <Download className="h-3.5 w-3.5" />
              Baixar imagem
            </a>
            <a
              href={lightboxImage}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-4 text-xs font-bold text-white transition hover:bg-white/20"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Abrir original
            </a>
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              aria-label="Fechar imagem"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 text-xs font-bold text-zinc-200 transition hover:bg-white/15 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              Fechar (Esc)
            </button>
          </div>
        </div>
      ) : null}

      {/* Modal: Criar Enquete (Poll) no Canal */}
      {pollModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPollModalOpen(false);
          }}
        >
          <form
            onSubmit={handleCreatePoll}
            className="impact-card w-full max-w-md space-y-4 rounded-3xl p-6"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-extrabold text-[var(--text-primary)]">
                Criar Enquete no Canal
              </h2>
              <button
                type="button"
                onClick={() => setPollModalOpen(false)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              placeholder="Pergunta (ex: Qual jogo hoje?)"
              autoFocus
              className="h-10 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-3 text-sm focus:border-[#0066FF] focus:outline-none"
            />
            <div className="space-y-2">
              {pollOptions.map((opt, idx) => (
                <input
                  key={idx}
                  type="text"
                  value={opt}
                  onChange={(e) =>
                    setPollOptions((prev) =>
                      prev.map((v, i) => (i === idx ? e.target.value : v))
                    )
                  }
                  placeholder={`Opção ${idx + 1}`}
                  className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 text-xs focus:border-[#0066FF] focus:outline-none"
                />
              ))}
              {pollOptions.length < 5 ? (
                <button
                  type="button"
                  onClick={() => setPollOptions((prev) => [...prev, ""])}
                  className="text-xs font-bold text-[var(--accent-text)] cursor-pointer"
                >
                  + Adicionar opção
                </button>
              ) : null}
            </div>
            <button
              type="submit"
              className="h-10 w-full rounded-full bg-[#0066FF] text-xs font-extrabold text-white hover:bg-[#1a75ff] cursor-pointer"
            >
              Publicar Enquete
            </button>
          </form>
        </div>
      ) : null}

      {/* Quick Switcher (Ctrl+K) */}
      <QuickSwitcherModal
        open={quickSwitcherOpen}
        onClose={() => setQuickSwitcherOpen(false)}
        activeServerId={activeServerId}
        servers={servers}
        channels={channels}
        allServerChannels={allServerChannels}
        members={members}
        games={games}
        watchParty={watchParty}
        onSelectServer={handleSelectServer}
        onSelectTextChannel={(chId, srvId) => {
          if (srvId && srvId !== activeServerId) {
            handleSelectServer(srvId);
          }
          setViewMode("server");
          handleSelectTextChannel(chId);
        }}
        onJoinVoice={(chId, srvId) => {
          if (srvId && srvId !== activeServerId) {
            handleSelectServer(srvId);
          }
          setViewMode("server");
          void handleJoinVoice(chId);
        }}
        onOpenWatchParty={() => {
          setViewMode("server");
          setPinsOpen(false);
          setWatchPartyOpen(true);
        }}
        onSelectMember={(uid) => setSelectedPersonId(uid)}
        onLaunchGame={(g) => void handleLaunchGame(g)}
        onOpenHome={() => setViewMode("home")}
      />

      {/* Modal: Instruções de Instalação PWA (fallback iOS / navegador sem prompt nativo) */}
      {installHelpOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInstallHelpOpen(false);
          }}
        >
          <div className="impact-card w-full max-w-sm space-y-4 rounded-3xl p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Download className="h-4 w-4 text-[var(--accent-text)]" />
                <h2 className="font-display text-base font-extrabold text-[var(--text-primary)]">
                  Instalar o App Pulse
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInstallHelpOpen(false)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              <p>
                <strong className="text-[var(--text-primary)]">No PC (Chrome / Edge):</strong>{" "}
                clique no ícone de computador com seta na barra de endereço (canto superior direito) e escolha <strong>Instalar</strong>.
              </p>
              <p>
                <strong className="text-[var(--text-primary)]">No iPhone (Safari):</strong>{" "}
                toque em <strong>Compartilhar</strong> e depois em <strong>Adicionar à Tela de Início</strong>.
              </p>
              <p>
                <strong className="text-[var(--text-primary)]">No Android (Chrome):</strong>{" "}
                toque no menu <strong>⋮</strong> e escolha <strong>Instalar aplicativo</strong>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setInstallHelpOpen(false)}
              className="h-10 w-full rounded-full bg-[#0066FF] text-xs font-extrabold text-white hover:bg-[#1a75ff] cursor-pointer"
            >
              Entendi
            </button>
          </div>
        </div>
      ) : null}

      {/* Eventos / Jogatinas do Squad + Busca Global */}
      {activeServer ? (
        <>
          <SquadEventsModal
            open={eventsModalOpen}
            onClose={() => setEventsModalOpen(false)}
            serverId={activeServer.id}
            serverName={activeServer.name}
            myUserId={user.id}
          />
          <ServerSearchModal
            open={globalSearchOpen}
            onClose={() => setGlobalSearchOpen(false)}
            serverId={activeServer.id}
            serverName={activeServer.name}
            onJumpToChannel={(chId) => handleSelectTextChannel(chId)}
          />
        </>
      ) : null}
    </div>
  );
}
