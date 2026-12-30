"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  ImagePlus,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Send,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Video,
  VideoOff,
  X,
} from "lucide-react";
import { Room, RoomEvent, Track } from "livekit-client";
import { RichMessageContent } from "@/components/rich-message-content";
import { compressImageFile } from "@/lib/image-utils";
import { playPulseSfx } from "@/lib/sound-effects";
import type {
  DmMessageDto,
  DmThreadDto,
  FriendDto,
  PulseUser,
} from "@/lib/types";

interface FriendsDmViewProps {
  user: PulseUser;
  uiSounds: boolean;
  onOpenLightbox: (url: string) => void;
  onPendingCountChange?: (count: number) => void;
}

type FriendsFilter = "online" | "all" | "pending" | "add";

function formatTime(iso: string) {
  try {
    return new Date(iso).toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function FriendsDmView({
  user,
  uiSounds,
  onOpenLightbox,
  onPendingCountChange,
}: FriendsDmViewProps) {
  const [friends, setFriends] = useState<FriendDto[]>([]);
  const [threads, setThreads] = useState<DmThreadDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FriendsFilter>("all");
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);

  // Adicionar amigo
  const [addInput, setAddInput] = useState("");
  const [addingFriend, setAddingFriend] = useState(false);
  const [addFeedback, setAddFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // Mensagens da DM ativa
  const [dmMessages, setDmMessages] = useState<DmMessageDto[]>([]);
  const [dmDraft, setDmDraft] = useState("");
  const [dmImage, setDmImage] = useState<string | null>(null);
  const [sendingDm, setSendingDm] = useState(false);
  const [sseConnected, setSseConnected] = useState(false);
  const dmEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Call 1-para-1 direta na DM via LiveKit SFU
  const dmRoomRef = useRef<Room | null>(null);
  const [dmCallActive, setDmCallActive] = useState(false);
  const [dmCallMuted, setDmCallMuted] = useState(false);
  const [dmCallCam, setDmCallCam] = useState(false);
  const [dmCallRemoteCount, setDmCallRemoteCount] = useState(0);
  const [dmRemoteVideo, setDmRemoteVideo] = useState<MediaStream | null>(null);
  const dmRemoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const dmRemoteVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (dmRemoteVideoRef.current && dmRemoteVideo) {
      dmRemoteVideoRef.current.srcObject = dmRemoteVideo;
      dmRemoteVideoRef.current.play().catch(() => undefined);
    }
  }, [dmRemoteVideo]);

  const stopDmCall = useCallback(async () => {
    const r = dmRoomRef.current;
    dmRoomRef.current = null;
    if (r) {
      await r.disconnect().catch(() => undefined);
    }
    setDmCallActive(false);
    setDmCallMuted(false);
    setDmCallCam(false);
    setDmCallRemoteCount(0);
    setDmRemoteVideo(null);
    if (dmRemoteAudioRef.current) dmRemoteAudioRef.current.srcObject = null;
  }, []);

  useEffect(() => {
    return () => {
      void stopDmCall();
    };
  }, [stopDmCall, activeThreadId]);

  async function handleStartDmCall() {
    if (!activeThreadId || dmCallActive) return;
    try {
      const res = await fetch("/api/voice/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dmThreadId: activeThreadId }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        mode?: string;
        url?: string;
        token?: string;
      };
      if (data.mode !== "sfu" || !data.url || !data.token) return;

      const room = new Room({ adaptiveStream: false, dynacast: true });
      dmRoomRef.current = room;

      room.on(RoomEvent.ParticipantConnected, () => {
        setDmCallRemoteCount(room.remoteParticipants.size);
        playPulseSfx("peerJoin", uiSounds);
      });
      room.on(RoomEvent.ParticipantDisconnected, () => {
        setDmCallRemoteCount(room.remoteParticipants.size);
        setDmRemoteVideo(null);
        playPulseSfx("peerLeave", uiSounds);
      });
      room.on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind === Track.Kind.Audio && dmRemoteAudioRef.current) {
          dmRemoteAudioRef.current.srcObject = new MediaStream([
            track.mediaStreamTrack,
          ]);
          dmRemoteAudioRef.current.play().catch(() => undefined);
        } else if (track.kind === Track.Kind.Video) {
          setDmRemoteVideo(new MediaStream([track.mediaStreamTrack]));
        }
      });
      room.on(RoomEvent.TrackUnsubscribed, (track) => {
        if (track.kind === Track.Kind.Video) setDmRemoteVideo(null);
      });

      await room.connect(data.url, data.token);
      await room.localParticipant.setMicrophoneEnabled(true).catch(() => undefined);
      setDmCallRemoteCount(room.remoteParticipants.size);
      setDmCallActive(true);
      playPulseSfx("join", uiSounds);
    } catch {
      await stopDmCall();
    }
  }

  const loadFriendsAndThreads = useCallback(async () => {
    try {
      const [fRes, tRes] = await Promise.all([
        fetch("/api/friends", { cache: "no-store" }),
        fetch("/api/dm", { cache: "no-store" }),
      ]);
      if (fRes.ok) {
        const fd = (await fRes.json()) as { friends?: FriendDto[] };
        const list = fd.friends ?? [];
        setFriends(list);
        const incomingCount = list.filter(
          (f) => f.status === "pending_incoming"
        ).length;
        onPendingCountChange?.(incomingCount);
      }
      if (tRes.ok) {
        const td = (await tRes.json()) as { threads?: DmThreadDto[] };
        setThreads(td.threads ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [onPendingCountChange]);

  useEffect(() => {
    void loadFriendsAndThreads();
    const timer = window.setInterval(() => {
      void loadFriendsAndThreads();
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [loadFriendsAndThreads]);

  const fetchDmMessages = useCallback(async (threadId: string) => {
    const res = await fetch(`/api/dm/${threadId}/messages`, {
      cache: "no-store",
    });
    if (res.ok) {
      const data = (await res.json()) as { messages?: DmMessageDto[] };
      setDmMessages(data.messages ?? []);
    }
  }, []);

  // SSE em tempo real para a DM selecionada
  useEffect(() => {
    if (!activeThreadId) {
      setDmMessages([]);
      setSseConnected(false);
      return;
    }

    void fetchDmMessages(activeThreadId);

    const es = new EventSource(`/api/dm/${activeThreadId}/stream`);
    es.addEventListener("connected", () => {
      setSseConnected(true);
    });
    es.addEventListener("dm_message", (ev) => {
      try {
        const msg = JSON.parse((ev as MessageEvent).data) as DmMessageDto;
        setDmMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
        if (msg.senderId !== user.id) {
          playPulseSfx("message", uiSounds);
          if (
            typeof document !== "undefined" &&
            document.hidden &&
            typeof Notification !== "undefined" &&
            Notification.permission === "granted"
          ) {
            new Notification(`Pulse · ${msg.senderName}`, {
              body: msg.content || "📷 Enviou uma imagem",
              icon: "/icon.svg",
            });
          }
        }
        setThreads((prev) =>
          prev.map((t) =>
            t.id === msg.threadId
              ? {
                  ...t,
                  lastMessage: msg.content || (msg.imageUrl ? "📷 Imagem" : ""),
                  lastMessageAt: msg.createdAt,
                }
              : t
          )
        );
      } catch {
        // noop
      }
    });
    es.addEventListener("sync", () => {
      void fetchDmMessages(activeThreadId);
    });
    es.onerror = () => {
      setSseConnected(false);
    };

    return () => {
      es.close();
      setSseConnected(false);
    };
  }, [activeThreadId, fetchDmMessages, uiSounds, user.id]);

  useEffect(() => {
    dmEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [dmMessages.length, activeThreadId]);

  async function handleAddFriend(e: React.FormEvent) {
    e.preventDefault();
    if (!addInput.trim() || addingFriend) return;
    setAddingFriend(true);
    setAddFeedback(null);
    try {
      const res = await fetch("/api/friends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: addInput.trim() }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        detail?: string;
      };
      if (!res.ok) {
        setAddFeedback({
          type: "err",
          text: data.detail || "Não foi possível enviar o pedido.",
        });
      } else {
        setAddInput("");
        setAddFeedback({
          type: "ok",
          text: data.message || "Pedido de amizade enviado!",
        });
        await loadFriendsAndThreads();
      }
    } finally {
      setAddingFriend(false);
    }
  }

  async function handleAcceptFriend(friendshipId: string) {
    const res = await fetch("/api/friends", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ friendshipId }),
    });
    if (res.ok) {
      playPulseSfx("join", uiSounds);
      await loadFriendsAndThreads();
    }
  }

  async function handleRemoveFriend(friendshipId: string) {
    const res = await fetch(
      `/api/friends?friendshipId=${encodeURIComponent(friendshipId)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      await loadFriendsAndThreads();
    }
  }

  async function handleOpenDmWithPeer(peerId: string) {
    const res = await fetch("/api/dm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ peerId }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { thread?: DmThreadDto };
    if (data.thread) {
      const thread = data.thread;
      setThreads((prev) =>
        prev.some((t) => t.id === thread.id) ? prev : [thread, ...prev]
      );
      setActiveThreadId(thread.id);
    }
  }

  async function handleAttachFile(file: File) {
    try {
      const compressed = await compressImageFile(file);
      setDmImage(compressed);
    } catch {
      // noop
    }
  }

  async function handleSendDm(e: React.FormEvent) {
    e.preventDefault();
    if (!activeThreadId || sendingDm) return;
    const text = dmDraft.trim();
    const img = dmImage;
    if (!text && !img) return;

    const tempId = `temp-dm-${Date.now()}`;
    const optimistic: DmMessageDto = {
      id: tempId,
      threadId: activeThreadId,
      senderId: user.id,
      senderName: user.name,
      senderColor: user.avatarColor,
      content: text,
      imageUrl: img,
      createdAt: new Date().toISOString(),
    };
    setDmMessages((prev) => [...prev, optimistic]);
    setDmDraft("");
    setDmImage(null);
    setSendingDm(true);

    try {
      const res = await fetch(`/api/dm/${activeThreadId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: text, imageUrl: img }),
      });
      if (res.ok) {
        const data = (await res.json()) as { message?: DmMessageDto };
        if (data.message) {
          const saved = data.message;
          setDmMessages((prev) =>
            prev.map((m) => (m.id === tempId ? saved : m))
          );
          setThreads((prev) =>
            prev.map((t) =>
              t.id === activeThreadId
                ? {
                    ...t,
                    lastMessage: saved.content || (saved.imageUrl ? "📷 Imagem" : ""),
                    lastMessageAt: saved.createdAt,
                  }
                : t
            )
          );
        }
      } else {
        setDmMessages((prev) => prev.filter((m) => m.id !== tempId));
      }
    } finally {
      setSendingDm(false);
    }
  }

  const activeThread = threads.find((t) => t.id === activeThreadId) ?? null;
  const acceptedFriends = friends.filter((f) => f.status === "accepted");
  const pendingFriends = friends.filter((f) => f.status !== "accepted");
  const incomingCount = friends.filter(
    (f) => f.status === "pending_incoming"
  ).length;
  const onlineFriends = acceptedFriends.filter((f) => f.isOnline);

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      {/* Sidebar de DMs & Amigos */}
      <aside className="flex w-60 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--surface-panel)]">
        <div className="border-b border-[var(--border-subtle)] p-3">
          <button
            type="button"
            onClick={() => setActiveThreadId(null)}
            className={`flex h-9 w-full items-center justify-between rounded-xl px-3 text-xs font-bold transition cursor-pointer ${
              !activeThreadId
                ? "bg-[#0066FF] text-white"
                : "text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]"
            }`}
          >
            <span className="flex items-center gap-2">
              <Users className="h-4 w-4" />
              Amigos
            </span>
            {incomingCount > 0 ? (
              <span className="rounded-full bg-[#F83A3A] px-1.5 py-0.5 font-mono-data text-[10px] font-extrabold text-white">
                {incomingCount}
              </span>
            ) : null}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5">
          <p className="px-2 pb-1.5 text-[10px] font-extrabold tracking-wider text-[var(--text-muted)] uppercase">
            Mensagens Diretas
          </p>
          {threads.length === 0 ? (
            <p className="px-2 py-3 text-xs text-[var(--text-muted)]">
              Nenhuma conversa privada ainda. Adicione um amigo para começar!
            </p>
          ) : (
            <div className="space-y-1">
              {threads.map((t) => {
                const active = t.id === activeThreadId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveThreadId(t.id)}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition cursor-pointer ${
                      active
                        ? "bg-[var(--accent-soft)] text-[var(--text-primary)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <span className="relative shrink-0">
                      <span
                        className="flex h-8 w-8 items-center justify-center rounded-xl text-xs font-extrabold text-white"
                        style={{ backgroundColor: t.peerColor }}
                      >
                        {t.peerName.charAt(0).toUpperCase()}
                      </span>
                      <span
                        className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--surface-panel)] ${
                          t.peerOnline ? "bg-[#22C55E]" : "bg-zinc-500"
                        }`}
                      />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold">{t.peerName}</p>
                      <p className="truncate text-[11px] text-[var(--text-muted)]">
                        {t.peerGame
                          ? `Jogando ${t.peerGame}`
                          : t.lastMessage || "Iniciar conversa"}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Área Principal: ou Lista de Amigos ou Chat DM */}
      {!activeThread ? (
        <section className="flex min-w-0 flex-1 flex-col bg-[var(--bg-canvas)]">
          <header className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-panel)] px-4 py-3">
            <span className="mr-2 flex items-center gap-1.5 font-display text-sm font-extrabold text-[var(--text-primary)]">
              <Users className="h-4 w-4 text-[var(--accent-text)]" />
              Amigos
            </span>
            {(
              [
                { id: "online", label: `Online (${onlineFriends.length})` },
                { id: "all", label: `Todos (${acceptedFriends.length})` },
                { id: "pending", label: `Pendentes (${pendingFriends.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`h-8 rounded-lg px-3 text-xs font-bold transition cursor-pointer ${
                  filter === tab.id
                    ? "bg-[var(--surface-subtle)] text-[var(--text-primary)]"
                    : "text-[var(--text-muted)] hover:bg-[var(--surface-subtle)]/60 hover:text-[var(--text-primary)]"
                }`}
              >
                {tab.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setFilter("add")}
              className={`ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition cursor-pointer ${
                filter === "add"
                  ? "bg-[#22C55E]/20 text-[#22C55E]"
                  : "bg-[#22C55E] text-white hover:brightness-110"
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              Adicionar amigo
            </button>
          </header>

          <div className="flex-1 overflow-y-auto p-5">
            {filter === "add" ? (
              <div className="mx-auto max-w-lg space-y-4">
                <div>
                  <h2 className="font-display text-lg font-extrabold text-[var(--text-primary)]">
                    Adicionar amigo no Pulse
                  </h2>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Digite o nome de usuário ou e-mail cadastrado da pessoa no Pulse.
                  </p>
                </div>
                <form onSubmit={handleAddFriend} className="flex gap-2">
                  <input
                    type="text"
                    value={addInput}
                    onChange={(e) => setAddInput(e.target.value)}
                    placeholder="Ex: Lucas ou amigo@email.com"
                    className="h-11 flex-1 rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#0066FF] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={addingFriend || !addInput.trim()}
                    className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#0066FF] px-5 text-xs font-bold text-white transition hover:bg-[#1a75ff] disabled:opacity-50 cursor-pointer"
                  >
                    {addingFriend ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <UserPlus className="h-4 w-4" />
                    )}
                    Enviar pedido
                  </button>
                </form>
                {addFeedback ? (
                  <p
                    className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
                      addFeedback.type === "ok"
                        ? "border-[#22C55E]/40 bg-[#22C55E]/10 text-[#22C55E]"
                        : "border-[#F83A3A]/40 bg-[#F83A3A]/10 text-[#F83A3A]"
                    }`}
                  >
                    {addFeedback.text}
                  </p>
                ) : null}
              </div>
            ) : loading ? (
              <div className="flex items-center justify-center py-12 text-xs text-[var(--text-muted)]">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Carregando amigos...
              </div>
            ) : (
              (() => {
                const list =
                  filter === "online"
                    ? onlineFriends
                    : filter === "pending"
                      ? pendingFriends
                      : acceptedFriends;

                if (list.length === 0) {
                  return (
                    <div className="mx-auto max-w-md py-12 text-center">
                      <Users className="mx-auto h-10 w-10 text-[var(--text-muted)] opacity-50" />
                      <p className="mt-3 text-sm font-bold text-[var(--text-primary)]">
                        {filter === "online"
                          ? "Nenhum amigo online agora"
                          : filter === "pending"
                            ? "Nenhum pedido pendente"
                            : "Sua lista de amigos está vazia"}
                      </p>
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        Clique em “Adicionar amigo” para conectar com sua galera.
                      </p>
                    </div>
                  );
                }

                return (
                  <div className="mx-auto max-w-2xl space-y-2">
                    {list.map((f) => (
                      <div
                        key={f.friendshipId}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-4 py-3"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="relative shrink-0">
                            <span
                              className="flex h-10 w-10 items-center justify-center rounded-xl text-sm font-extrabold text-white"
                              style={{ backgroundColor: f.avatarColor }}
                            >
                              {f.name.charAt(0).toUpperCase()}
                            </span>
                            <span
                              className={`absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-[var(--surface-card)] ${
                                f.isOnline ? "bg-[#22C55E]" : "bg-zinc-500"
                              }`}
                            />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                              {f.name}
                            </p>
                            <p className="truncate text-xs text-[var(--text-muted)]">
                              {f.status === "pending_incoming"
                                ? "Pedido de amizade recebido"
                                : f.status === "pending_outgoing"
                                  ? "Pedido enviado · aguardando"
                                  : f.currentGame
                                    ? `Jogando ${f.currentGame}`
                                    : f.isOnline
                                      ? "Online"
                                      : "Offline"}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {f.status === "accepted" ? (
                            <button
                              type="button"
                              onClick={() => void handleOpenDmWithPeer(f.userId)}
                              title="Enviar mensagem"
                              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0066FF] px-3 text-xs font-bold text-white transition hover:bg-[#1a75ff] cursor-pointer"
                            >
                              <MessageSquare className="h-3.5 w-3.5" />
                              Mensagem
                            </button>
                          ) : f.status === "pending_incoming" ? (
                            <button
                              type="button"
                              onClick={() =>
                                void handleAcceptFriend(f.friendshipId)
                              }
                              title="Aceitar pedido"
                              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#22C55E] px-3 text-xs font-bold text-white transition hover:brightness-110 cursor-pointer"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Aceitar
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--text-muted)]">
                              <UserCheck className="h-3.5 w-3.5" />
                              Pendente
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              void handleRemoveFriend(f.friendshipId)
                            }
                            title="Remover"
                            className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--text-muted)] transition hover:border-[#F83A3A]/50 hover:text-[#F83A3A] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()
            )}
          </div>
        </section>
      ) : (
        <section className="flex min-w-0 flex-1 flex-col bg-[var(--bg-canvas)]">
          <header className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--surface-panel)] px-4 py-3">
            <div className="flex items-center gap-2.5">
              <span
                className="flex h-8 w-8 items-center justify-center rounded-xl text-xs font-extrabold text-white"
                style={{ backgroundColor: activeThread.peerColor }}
              >
                {activeThread.peerName.charAt(0).toUpperCase()}
              </span>
              <div>
                <h2 className="font-display text-sm font-extrabold text-[var(--text-primary)]">
                  {activeThread.peerName}
                </h2>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {activeThread.peerGame
                    ? `Jogando ${activeThread.peerGame}`
                    : activeThread.peerOnline
                      ? "Online"
                      : "Offline"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {dmCallActive ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !dmCallMuted;
                      setDmCallMuted(next);
                      void dmRoomRef.current?.localParticipant
                        .setMicrophoneEnabled(!next)
                        .catch(() => undefined);
                      playPulseSfx(next ? "mute" : "unmute", uiSounds);
                    }}
                    title={dmCallMuted ? "Ativar mic" : "Mutar mic"}
                    className={`flex h-8 w-8 items-center justify-center rounded-full cursor-pointer ${
                      dmCallMuted
                        ? "bg-[#F83A3A] text-white"
                        : "bg-[var(--surface-subtle)] text-[var(--text-primary)]"
                    }`}
                  >
                    {dmCallMuted ? (
                      <MicOff className="h-3.5 w-3.5" />
                    ) : (
                      <Mic className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const next = !dmCallCam;
                      await dmRoomRef.current?.localParticipant
                        .setCameraEnabled(next)
                        .catch(() => undefined);
                      setDmCallCam(next);
                    }}
                    title={dmCallCam ? "Desligar câmera" : "Ligar câmera"}
                    className={`flex h-8 w-8 items-center justify-center rounded-full cursor-pointer ${
                      dmCallCam
                        ? "bg-[#22C55E] text-white"
                        : "bg-[var(--surface-subtle)] text-[var(--text-primary)]"
                    }`}
                  >
                    {dmCallCam ? (
                      <VideoOff className="h-3.5 w-3.5" />
                    ) : (
                      <Video className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playPulseSfx("leave", uiSounds);
                      void stopDmCall();
                    }}
                    title="Encerrar chamada"
                    className="inline-flex h-8 items-center gap-1 rounded-full bg-[#F83A3A] px-3 text-xs font-bold text-white cursor-pointer"
                  >
                    <PhoneOff className="h-3.5 w-3.5" />
                    Sair ({dmCallRemoteCount + 1})
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleStartDmCall()}
                  title="Iniciar chamada de voz/vídeo privada"
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#22C55E] px-3 text-xs font-bold text-white transition hover:brightness-110 cursor-pointer"
                >
                  <Phone className="h-3.5 w-3.5" />
                  Ligar
                </button>
              )}
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold ${
                  sseConnected
                    ? "bg-[#22C55E]/15 text-[#22C55E]"
                    : "bg-[var(--surface-subtle)] text-[var(--text-muted)]"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    sseConnected ? "bg-[#22C55E]" : "bg-zinc-500"
                  }`}
                />
                {sseConnected ? "Tempo real" : "Conectando"}
              </span>
            </div>
          </header>

          <audio ref={dmRemoteAudioRef} autoPlay playsInline className="hidden" />
          {dmCallActive && dmRemoteVideo ? (
            <div className="border-b border-[var(--border-subtle)] bg-black p-2">
              <video
                ref={dmRemoteVideoRef}
                autoPlay
                playsInline
                className="mx-auto max-h-60 rounded-xl object-contain"
              />
            </div>
          ) : null}

          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {dmMessages.length === 0 ? (
              <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                Início da conversa privada com{" "}
                <strong className="text-[var(--text-primary)]">
                  {activeThread.peerName}
                </strong>
                . Você pode colar prints com Ctrl+V!
              </div>
            ) : (
              dmMessages.map((m) => (
                <div key={m.id} className="flex items-start gap-3">
                  <span
                    className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold text-white"
                    style={{ backgroundColor: m.senderColor }}
                  >
                    {m.senderName.charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className="text-xs font-extrabold text-[var(--text-primary)]">
                        {m.senderName}
                      </span>
                      <span className="font-mono-data text-[10px] text-[var(--text-muted)]">
                        {formatTime(m.createdAt)}
                      </span>
                    </div>
                    {m.content ? (
                      <RichMessageContent content={m.content} myName={user.name} />
                    ) : null}
                    {m.imageUrl ? (
                      <button
                        type="button"
                        onClick={() => onOpenLightbox(m.imageUrl!)}
                        className="mt-2 block overflow-hidden rounded-xl border border-[var(--border-subtle)] cursor-pointer"
                      >
                        <img
                          src={m.imageUrl}
                          alt="Imagem anexada"
                          className="max-h-72 max-w-full object-contain"
                        />
                      </button>
                    ) : null}
                  </div>
                </div>
              ))
            )}
            <div ref={dmEndRef} />
          </div>

          <form
            onSubmit={handleSendDm}
            className="border-t border-[var(--border-subtle)] bg-[var(--surface-panel)] p-3"
          >
            {dmImage ? (
              <div className="mb-2 flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2">
                <img
                  src={dmImage}
                  alt="Preview"
                  className="h-14 w-20 rounded-lg object-cover"
                />
                <span className="flex-1 text-xs font-semibold text-[var(--text-secondary)]">
                  Imagem pronta para envio
                </span>
                <button
                  type="button"
                  onClick={() => setDmImage(null)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[#F83A3A] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : null}
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleAttachFile(file);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Anexar imagem ou print"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] cursor-pointer"
              >
                <ImagePlus className="h-4 w-4" />
              </button>
              <input
                type="text"
                value={dmDraft}
                onChange={(e) => setDmDraft(e.target.value)}
                onPaste={(e) => {
                  const items = e.clipboardData?.items;
                  if (!items) return;
                  for (const item of Array.from(items)) {
                    if (item.type.startsWith("image/")) {
                      const file = item.getAsFile();
                      if (file) {
                        e.preventDefault();
                        void handleAttachFile(file);
                        break;
                      }
                    }
                  }
                }}
                placeholder={`Conversar com ${activeThread.peerName}... (Ctrl+V para colar print)`}
                className="h-10 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#0066FF] focus:outline-none"
              />
              <button
                type="submit"
                disabled={sendingDm || (!dmDraft.trim() && !dmImage)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0066FF] text-white transition hover:bg-[#1a75ff] disabled:opacity-40 cursor-pointer"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
