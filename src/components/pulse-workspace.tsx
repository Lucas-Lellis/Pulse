"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Gamepad2,
  Hash,
  HeadphoneOff,
  Headphones,
  LogOut,
  Maximize2,
  Menu,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Pencil,
  PhoneOff,
  Play,
  Plus,
  Reply,
  Send,
  Sun,
  Moon,
  Trash2,
  Users,
  Volume2,
  X,
} from "lucide-react";
import { GameHubView } from "@/components/game-hub-view";
import { usePulse } from "@/components/pulse-providers";
import type {
  ChannelDto,
  GameShortcutDto,
  MemberDto,
  MessageDto,
  MessageReactionDto,
  ServerDto,
  VoiceParticipantDto,
} from "@/lib/types";
import { PulseVoiceRoom, type RemoteMediaState } from "@/lib/webrtc-room";

const QUICK_REACTIONS = ["🔥", "🎮", "😂", "👍", "❤️"];

function VideoTile({
  stream,
  label,
  muted = false,
}: {
  stream: MediaStream;
  label: string;
  muted?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-black">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={muted}
        className="max-h-[420px] w-full object-contain"
      />
      <div className="absolute right-2 bottom-2 left-2 flex items-center justify-between gap-2">
        <span className="rounded-full bg-black/75 px-3 py-1 text-xs font-bold text-white">
          Tela de {label}
        </span>
        <button
          type="button"
          onClick={() => videoRef.current?.requestFullscreen?.()}
          aria-label="Tela cheia"
          className="flex h-8 w-8 items-center justify-center rounded-full bg-black/75 text-white hover:bg-[#0066FF] cursor-pointer"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

function RemoteAudioPlayer({
  stream,
  deafened,
}: {
  stream: MediaStream;
  deafened: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.srcObject = stream;
      audioRef.current.muted = deafened;
    }
  }, [stream, deafened]);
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

  // Jogos & Navegação Principal ("server" vs aba individual "games" estilo REDlauncher)
  const [games, setGames] = useState<GameShortcutDto[]>([]);
  const [viewMode, setViewMode] = useState<"server" | "games">("server");

  // Interatividade do Chat (Responder, Editar, Reações)
  const [replyingTo, setReplyingTo] = useState<MessageDto | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState("");

  // Voz & Tela (WebRTC)
  const roomRef = useRef<PulseVoiceRoom | null>(null);
  const [activeVoiceChannelId, setActiveVoiceChannelId] = useState<
    string | null
  >(null);
  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [localScreen, setLocalScreen] = useState<MediaStream | null>(null);
  const [remotes, setRemotes] = useState<RemoteMediaState[]>([]);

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
  }, []);

  useEffect(() => {
    void loadServers();
  }, [loadServers]);

  // 2. Carrega canais, membros e participantes de voz do servidor ativo (polling 4s)
  const loadServerState = useCallback(async (serverId: string) => {
    const res = await fetch(`/api/servers/${serverId}`, { cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as {
      channels?: ChannelDto[];
      members?: MemberDto[];
      voiceParticipants?: VoiceParticipantDto[];
    };
    const chList = data.channels ?? [];
    setChannels(chList);
    setMembers(data.members ?? []);
    setVoiceParticipants(data.voiceParticipants ?? []);
    const firstText = chList.find((c) => c.type === "text");
    setActiveTextChannelId((prev) =>
      prev && chList.some((c) => c.id === prev && c.type === "text")
        ? prev
        : firstText?.id ?? null
    );
  }, []);

  useEffect(() => {
    if (!activeServerId) return;
    void loadServerState(activeServerId);
    const id = window.setInterval(() => {
      void loadServerState(activeServerId);
    }, 4000);
    return () => window.clearInterval(id);
  }, [activeServerId, loadServerState]);

  // 3. Carrega mensagens do canal de texto ativo (polling 2s)
  const loadMessages = useCallback(async (channelId: string) => {
    const res = await fetch(`/api/channels/${channelId}/messages`, {
      cache: "no-store",
    });
    if (!res.ok) return;
    const data = (await res.json()) as { messages?: MessageDto[] };
    setMessages(data.messages ?? []);
  }, []);

  useEffect(() => {
    if (!activeTextChannelId) return;
    void loadMessages(activeTextChannelId);
    const id = window.setInterval(() => {
      void loadMessages(activeTextChannelId);
    }, 2000);
    return () => window.clearInterval(id);
  }, [activeTextChannelId, loadMessages]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  // Limpa call ao fechar aba
  useEffect(() => {
    return () => {
      void roomRef.current?.leave();
    };
  }, []);

  // Ações de Voz & Tela
  async function handleJoinVoice(channelId: string) {
    if (!user) return;
    if (activeVoiceChannelId === channelId) return;
    if (roomRef.current) {
      await roomRef.current.leave();
      roomRef.current = null;
    }

    const room = new PulseVoiceRoom({
      channelId,
      myUserId: user.id,
      onRemotesChange: setRemotes,
      onParticipantsChange: (list) => {
        setVoiceParticipants((prev) => {
          const others = prev.filter((p) => p.channelId !== channelId);
          return [...others, ...list];
        });
      },
      onLocalScreenChange: setLocalScreen,
    });

    roomRef.current = room;
    setActiveVoiceChannelId(channelId);
    setMuted(false);
    setDeafened(false);
    await room.join();
    toast("Conectado ao canal de voz!", "success");
  }

  async function handleLeaveVoice() {
    if (roomRef.current) {
      await roomRef.current.leave();
      roomRef.current = null;
    }
    setActiveVoiceChannelId(null);
    setLocalScreen(null);
    setRemotes([]);
    if (activeServerId) void loadServerState(activeServerId);
    toast("Você saiu da chamada de voz.", "info");
  }

  function handleToggleMute() {
    const next = !muted;
    setMuted(next);
    roomRef.current?.setMuted(next);
  }

  function handleToggleDeafen() {
    const next = !deafened;
    setDeafened(next);
    if (next) setMuted(true);
    roomRef.current?.setDeafened(next);
  }

  async function handleToggleScreenShare() {
    if (!roomRef.current) return;
    if (localScreen) {
      await roomRef.current.stopScreenShare();
      toast("Compartilhamento de tela encerrado.", "info");
    } else {
      const ok = await roomRef.current.startScreenShare();
      if (ok) {
        toast("Compartilhando tela com a sala!", "success");
      } else {
        toast("Compartilhamento cancelado ou não suportado neste dispositivo.", "info");
      }
    }
  }

  // Enviar mensagem (com suporte a resposta/quote)
  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!activeTextChannelId || !draft.trim() || sending) return;
    setSending(true);
    try {
      const res = await fetch(
        `/api/channels/${activeTextChannelId}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content: draft.trim(),
            replyToId: replyingTo?.id ?? null,
          }),
        }
      );
      if (res.ok) {
        const data = (await res.json()) as { message: MessageDto };
        setMessages((prev) => [...prev, data.message]);
        setDraft("");
        setReplyingTo(null);
      }
    } finally {
      setSending(false);
    }
  }

  async function handleToggleReaction(messageId: string, emoji: string) {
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

  const remoteScreens = remotes.filter((r) => r.screenStream);

  if (!user) return null;

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[var(--surface-canvas)] text-[var(--text-primary)]">
      {/* Áudio remoto oculto dos peers na call */}
      {remotes.map((r) =>
        r.audioStream ? (
          <RemoteAudioPlayer
            key={r.userId}
            stream={r.audioStream}
            deafened={deafened}
          />
        ) : null
      )}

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
                onClick={() => {
                  setActiveServerId(srv.id);
                  setViewMode("server");
                  setMobileMenuOpen(false);
                }}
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

      {/* 2. Conteúdo Principal: Aba Individual de Jogos (REDlauncher) OU Servidor */}
      {viewMode === "games" ? (
        <GameHubView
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
        />
      ) : !activeServer ? (
        /* Tela inicial limpa quando o usuário ainda não está em nenhum servidor */
        <main className="flex flex-1 flex-col items-center justify-center p-6 text-center">
          <div className="impact-card max-w-md space-y-5 p-8">
            <img
              src="/icon.svg?v=1"
              alt="Pulse"
              className="mx-auto h-14 w-14 rounded-2xl shadow-[0_10px_24px_-6px_rgba(0,102,255,0.55)]"
            />
            <div>
              <h1 className="font-display text-2xl font-extrabold text-[var(--text-primary)]">
                Bem-vindo ao Pulse, {user.name.split(" ")[0]}
              </h1>
              <p className="mt-1.5 text-sm text-[var(--text-muted)]">
                Crie um servidor para seu grupo, entre usando um código de convite ou abra sua biblioteca de jogos.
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
            <button
              type="button"
              onClick={copyInviteCode}
              title={`Código de convite: ${activeServer.inviteCode}`}
              className="inline-flex h-7 items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 font-mono-data text-[10px] font-bold text-[var(--accent-text)] hover:border-[var(--accent-border)] cursor-pointer"
            >
              {copiedInvite ? (
                <Check className="h-3 w-3" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              {activeServer.inviteCode}
            </button>
          ) : null}
        </div>

        {/* Lista de Canais */}
        <div className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {/* Texto */}
          <div>
            <div className="mb-1.5 flex items-center justify-between px-2">
              <span className="text-[11px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
                Canais de Texto
              </span>
              <button
                type="button"
                onClick={() => setChannelModalType("text")}
                aria-label="Criar canal de texto"
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
            <ul className="space-y-0.5">
              {textChannels.map((ch) => {
                const active = ch.id === activeTextChannelId;
                return (
                  <li key={ch.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTextChannelId(ch.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`flex h-9 w-full items-center gap-2 rounded-xl px-2.5 text-xs font-bold transition cursor-pointer ${
                        active
                          ? "bg-[#0066FF] text-white"
                          : "text-[var(--text-secondary)] hover:bg-[var(--surface-card)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <Hash className="h-3.5 w-3.5 shrink-0 opacity-75" />
                      <span className="truncate">{ch.name}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Voz & Tela */}
          <div>
            <div className="mb-1.5 flex items-center justify-between px-2">
              <span className="text-[11px] font-bold tracking-wider text-[var(--text-muted)] uppercase">
                Voz &amp; Tela
              </span>
              <button
                type="button"
                onClick={() => setChannelModalType("voice")}
                aria-label="Criar canal de voz"
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
            <ul className="space-y-1">
              {voiceChannels.map((ch) => {
                const joined = ch.id === activeVoiceChannelId;
                const peers = voiceParticipants.filter(
                  (p) => p.channelId === ch.id
                );
                return (
                  <li key={ch.id} className="space-y-1">
                    <button
                      type="button"
                      onClick={() => void handleJoinVoice(ch.id)}
                      className={`flex h-9 w-full items-center justify-between gap-2 rounded-xl px-2.5 text-xs font-bold transition cursor-pointer ${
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

                    {peers.length > 0 ? (
                      <ul className="space-y-1 pl-6">
                        {peers.map((p) => (
                          <li
                            key={p.userId}
                            className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]"
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              <span
                                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-extrabold text-white"
                                style={{ backgroundColor: p.avatarColor }}
                              >
                                {p.name.charAt(0).toUpperCase()}
                              </span>
                              <span className="truncate font-semibold">
                                {p.name}
                              </span>
                            </span>
                            <span className="flex items-center gap-1">
                              {p.screenSharing ? (
                                <span className="rounded bg-[#F83A3A] px-1 py-0.5 text-[9px] font-bold text-white">
                                  AO VIVO
                                </span>
                              ) : null}
                              {p.muted ? (
                                <MicOff className="h-3 w-3 text-[var(--status-danger-text)]" />
                              ) : null}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        {/* Barra de Call Ativa */}
        {activeVoiceChannel ? (
          <div className="border-t border-[var(--border-subtle)] bg-[var(--surface-card)] p-3">
            <div className="mb-2 flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-[11px] font-extrabold text-[var(--status-success-text)]">
                  Voz conectada
                </p>
                <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                  {activeVoiceChannel.name}
                </p>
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

          <button
            type="button"
            onClick={() => void handleLogout()}
            title="Sair da conta"
            aria-label="Sair da conta"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--status-danger-text)] cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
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
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode("games")}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#0066FF] px-3.5 text-xs font-bold text-white shadow-[0_6px_16px_-4px_rgba(0,102,255,0.55)] transition hover:bg-[#1a75ff] cursor-pointer"
            >
              <Gamepad2 className="h-3.5 w-3.5" />
              <span>Jogos ({games.length})</span>
            </button>
          </div>
        </header>

        {/* Palco de Voz & Compartilhamento de Tela (quando na call) */}
        {activeVoiceChannel ? (
          <section className="border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Volume2 className="h-4 w-4 text-[var(--status-success-text)]" />
                <span className="text-xs font-extrabold text-[var(--text-primary)]">
                  Sala de Voz: {activeVoiceChannel.name} ({activeVoicePeers.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleToggleScreenShare()}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold cursor-pointer ${
                  localScreen
                    ? "bg-[#F83A3A] text-white"
                    : "border border-[var(--border-strong)] bg-[var(--surface-card)] text-[var(--text-primary)] hover:border-[#0066FF]"
                }`}
              >
                {localScreen ? (
                  <>
                    <MonitorOff className="h-3.5 w-3.5" />
                    Parar Tela
                  </>
                ) : (
                  <>
                    <Monitor className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                    Compartilhar Tela / Jogo
                  </>
                )}
              </button>
            </div>

            {/* Streams de Tela Compartilhada */}
            {localScreen || remoteScreens.length > 0 ? (
              <div className="mb-3 grid gap-3 md:grid-cols-2">
                {localScreen ? (
                  <VideoTile
                    stream={localScreen}
                    label={`${user.name} (Você)`}
                    muted
                  />
                ) : null}
                {remoteScreens.map((r) => {
                  const p = activeVoicePeers.find((x) => x.userId === r.userId);
                  return r.screenStream ? (
                    <VideoTile
                      key={r.userId}
                      stream={r.screenStream}
                      label={p?.name ?? "Amigo"}
                    />
                  ) : null;
                })}
              </div>
            ) : null}

            {/* Chips dos Participantes */}
            <div className="flex flex-wrap gap-2">
              {activeVoicePeers.map((p) => (
                <div
                  key={p.userId}
                  className="flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)] py-1 pr-3 pl-1.5 text-xs font-bold"
                >
                  <span
                    className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-extrabold text-white"
                    style={{ backgroundColor: p.avatarColor }}
                  >
                    {p.name.charAt(0).toUpperCase()}
                  </span>
                  <span>{p.name}</span>
                  {p.muted ? (
                    <MicOff className="h-3 w-3 text-[var(--status-danger-text)]" />
                  ) : (
                    <span className="h-2 w-2 rounded-full bg-[#22C55E]" />
                  )}
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* Feed de Mensagens */}
        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-6">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-xs text-[var(--text-muted)]">
              <Hash className="mb-2 h-8 w-8 opacity-30" />
              <p className="font-bold text-[var(--text-secondary)]">
                Nenhuma mensagem ainda em #{activeTextChannel?.name ?? "geral"}
              </p>
              <p className="mt-1">
                Mande um oi ou clique em <strong>Iniciar Jogo</strong> para chamar seu squad!
              </p>
            </div>
          ) : (
            messages.map((m) => {
              const isMine = m.userId === user.id;
              const isEditing = editingMessageId === m.id;
              return (
                <div
                  key={m.id}
                  className="group relative -mx-2 flex items-start gap-3 rounded-2xl px-2.5 py-2 transition-colors hover:bg-[var(--surface-subtle)]/75"
                >
                  {/* Barra de Ações Rápidas no Hover (estilo Discord) */}
                  <div className="pointer-events-none absolute -top-3 right-2 z-10 flex items-center gap-0.5 rounded-full border border-[var(--border-strong)] bg-[var(--surface-card)] px-1.5 py-0.5 opacity-0 shadow-lg transition-opacity group-hover:pointer-events-auto group-hover:opacity-100">
                    {QUICK_REACTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => void handleToggleReaction(m.id, emoji)}
                        title={`Reagir com ${emoji}`}
                        className="flex h-7 w-7 items-center justify-center rounded-full text-xs transition hover:bg-[var(--surface-subtle)] active:scale-90 cursor-pointer"
                      >
                        {emoji}
                      </button>
                    ))}
                    <div className="mx-0.5 h-4 w-px bg-[var(--border-subtle)]" />
                    <button
                      type="button"
                      onClick={() => setReplyingTo(m)}
                      title="Responder"
                      aria-label="Responder mensagem"
                      className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <Reply className="h-3.5 w-3.5" />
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
                          className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteMessage(m.id)}
                          title="Excluir mensagem"
                          aria-label="Excluir mensagem"
                          className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--status-danger-soft)] hover:text-[var(--status-danger-text)] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : null}
                  </div>

                  <span
                    className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl text-xs font-extrabold text-white"
                    style={{ backgroundColor: m.authorColor }}
                  >
                    {m.authorName.charAt(0).toUpperCase()}
                  </span>

                  <div className="min-w-0 flex-1">
                    {/* Citação de resposta */}
                    {m.replyTo ? (
                      <div className="mb-1 flex items-center gap-1.5 rounded-lg border-l-2 border-[#0066FF] bg-[var(--surface-card)]/70 px-2 py-0.5 text-[11px] text-[var(--text-muted)]">
                        <Reply className="h-3 w-3 shrink-0 text-[var(--accent-text)]" />
                        <span className="font-bold text-[var(--text-secondary)]">
                          {m.replyTo.authorName}:
                        </span>
                        <span className="truncate">{m.replyTo.content}</span>
                      </div>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-[var(--text-primary)]">
                        {m.authorName}
                      </span>
                      {m.authorGame ? (
                        <span className="rounded-full bg-[var(--status-success-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--status-success-text)]">
                          Jogando {m.authorGame}
                        </span>
                      ) : null}
                      <span className="font-mono-data text-[10px] text-[var(--text-muted)]">
                        {new Intl.DateTimeFormat("pt-BR", {
                          hour: "2-digit",
                          minute: "2-digit",
                        }).format(new Date(m.createdAt))}
                      </span>
                      {m.editedAt ? (
                        <span className="text-[10px] text-[var(--text-muted)]">
                          (editado)
                        </span>
                      ) : null}
                    </div>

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
                      <p className="mt-0.5 text-sm leading-relaxed text-[var(--text-secondary)] break-words">
                        {m.content}
                      </p>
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
              );
            })
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Barra de Resposta (quando respondendo alguém) */}
        {replyingTo ? (
          <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-4 py-2 text-xs">
            <div className="flex min-w-0 items-center gap-2 text-[var(--text-secondary)]">
              <Reply className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
              <span className="shrink-0 font-bold text-[var(--text-primary)]">
                Respondendo a {replyingTo.authorName}
              </span>
              <span className="truncate text-[var(--text-muted)]">
                {replyingTo.content}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setReplyingTo(null)}
              aria-label="Cancelar resposta"
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}

        {/* Barra de Envio de Mensagem */}
        <form
          onSubmit={handleSendMessage}
          className="flex items-center gap-2 border-t border-[var(--border-subtle)] bg-[var(--surface-header)] px-4 py-3"
        >
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={`Conversar em #${activeTextChannel?.name ?? "geral"}...`}
            className="h-11 flex-1 rounded-full border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#0066FF] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!draft.trim() || sending}
            aria-label="Enviar mensagem"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0066FF] text-white shadow-[0_6px_16px_-4px_rgba(0,102,255,0.55)] transition hover:bg-[#1a75ff] disabled:opacity-40 cursor-pointer"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>

      {/* 4. Coluna Direita: Membros do Servidor (Desktop) */}
      <aside className="hidden w-56 shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--surface-subtle)] xl:flex">
        <div className="flex h-14 items-center gap-2 border-b border-[var(--border-subtle)] px-4">
          <Users className="h-4 w-4 text-[var(--text-muted)]" />
          <span className="text-xs font-bold tracking-wider text-[var(--text-muted)] uppercase">
            Membros ({members.length})
          </span>
        </div>
        <ul className="flex-1 space-y-2 overflow-y-auto p-3">
          {members.map((m) => (
            <li
              key={m.id}
              className="flex items-center gap-2.5 rounded-xl px-2 py-1.5"
            >
              <div className="relative">
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-extrabold text-white"
                  style={{ backgroundColor: m.avatarColor }}
                >
                  {m.name.charAt(0).toUpperCase()}
                </span>
                <span
                  className={`absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-[var(--surface-subtle)] ${
                    m.isOnline ? "bg-[#22C55E]" : "bg-[var(--text-muted)]"
                  }`}
                />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                  {m.name}
                </p>
                {m.currentGame ? (
                  <p className="truncate text-[10px] font-bold text-[var(--status-success-text)]">
                    Jogando {m.currentGame}
                  </p>
                ) : (
                  <p className="text-[10px] text-[var(--text-muted)]">
                    {m.isOnline ? "Online" : "Offline"}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      </aside>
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
    </div>
  );
}
