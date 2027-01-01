"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Gamepad2,
  Hash,
  MessageSquare,
  Search,
  Server,
  Tv,
  User,
  Volume2,
  X,
} from "lucide-react";
import type {
  ChannelDto,
  GameShortcutDto,
  MemberDto,
  ServerDto,
  WatchPartyState,
} from "@/lib/types";

export interface CrossServerChannelItem {
  serverId: string;
  serverName: string;
  channel: ChannelDto;
}

interface QuickSwitcherModalProps {
  open: boolean;
  onClose: () => void;
  activeServerId: string | null;
  servers: ServerDto[];
  channels: ChannelDto[];
  allServerChannels?: CrossServerChannelItem[];
  members: MemberDto[];
  games: GameShortcutDto[];
  watchParty?: WatchPartyState | null;
  onSelectServer: (serverId: string) => void;
  onSelectTextChannel: (channelId: string, serverId?: string) => void;
  onJoinVoice: (channelId: string, serverId?: string) => void;
  onOpenWatchParty: () => void;
  onSelectMember: (userId: string) => void;
  onLaunchGame: (game: GameShortcutDto) => void;
  onOpenHome: () => void;
}

interface SwitcherItem {
  id: string;
  label: string;
  sublabel: string;
  badge: string;
  keywords?: string;
  kind: "server" | "text" | "voice" | "watch" | "member" | "game" | "home";
  action: () => void;
}

export function QuickSwitcherModal({
  open,
  onClose,
  activeServerId,
  servers,
  channels,
  allServerChannels = [],
  members,
  games,
  watchParty,
  onSelectServer,
  onSelectTextChannel,
  onJoinVoice,
  onOpenWatchParty,
  onSelectMember,
  onLaunchGame,
  onOpenHome,
}: QuickSwitcherModalProps) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIndex(0);
    }
  }, [open]);

  const items = useMemo<SwitcherItem[]>(() => {
    const activeServerName =
      servers.find((s) => s.id === activeServerId)?.name ?? "Servidor atual";

    // Merge current server channels + cross-server channels without duplicates
    const seenChannelIds = new Set<string>();
    const mergedChannels: CrossServerChannelItem[] = [];

    for (const ch of channels) {
      seenChannelIds.add(ch.id);
      mergedChannels.push({
        serverId: activeServerId ?? ch.serverId,
        serverName: activeServerName,
        channel: ch,
      });
    }
    for (const entry of allServerChannels) {
      if (!seenChannelIds.has(entry.channel.id)) {
        seenChannelIds.add(entry.channel.id);
        mergedChannels.push(entry);
      }
    }

    const all: SwitcherItem[] = [
      {
        id: "watch-party-cinema",
        label: watchParty
          ? `Watch Party · ${watchParty.title || watchParty.provider}`
          : "Watch Party · Cinema do Squad",
        sublabel: watchParty
          ? `Tocando agora · iniciado por ${watchParty.startedBy}`
          : "Abrir tela de cinema, colar links (YouTube, Twitch, Vimeo, MP4)",
        badge: watchParty ? "AO VIVO" : "Cinema",
        keywords: "watch party cinema video youtube twitch vimeo mp4 filme assistir",
        kind: "watch",
        action: () => onOpenWatchParty(),
      },
      {
        id: "home-dms",
        label: "Amigos & Mensagens Diretas (DMs)",
        sublabel: "Início · conversas privadas",
        badge: "Início",
        keywords: "amigos dm home privado mensagens",
        kind: "home",
        action: () => onOpenHome(),
      },
      ...mergedChannels.map(({ serverId, serverName, channel: ch }) => ({
        id: `ch-${ch.id}`,
        label: ch.type === "text" ? `#${ch.name}` : ch.name,
        sublabel:
          serverId === activeServerId
            ? ch.type === "voice"
              ? "Canal de Voz · servidor atual"
              : "Canal de Texto · servidor atual"
            : `${serverName} · ${ch.type === "voice" ? "Canal de Voz" : "Canal de Texto"}`,
        badge: ch.type === "voice" ? "Voz" : "Texto",
        keywords: `${ch.name} ${serverName} ${ch.topic ?? ""}`,
        kind: ch.type as "text" | "voice",
        action: () =>
          ch.type === "voice"
            ? onJoinVoice(ch.id, serverId)
            : onSelectTextChannel(ch.id, serverId),
      })),
      ...servers.map((srv) => ({
        id: `srv-${srv.id}`,
        label: srv.name,
        sublabel: `Squad · ${srv.memberCount} ${srv.memberCount === 1 ? "membro" : "membros"}`,
        badge: "Servidor",
        keywords: `servidor squad ${srv.name}`,
        kind: "server" as const,
        action: () => onSelectServer(srv.id),
      })),
      ...members.map((m) => ({
        id: `mem-${m.id}`,
        label: m.name,
        sublabel: m.currentGame
          ? `Jogando ${m.currentGame}`
          : m.isOnline
            ? "Online agora"
            : "Offline",
        badge: "Membro",
        keywords: `${m.name} ${m.currentGame ?? ""}`,
        kind: "member" as const,
        action: () => onSelectMember(m.id),
      })),
      ...games.map((g) => ({
        id: `game-${g.id}`,
        label: g.title,
        sublabel: `Iniciar jogo (${g.platform.toUpperCase()})`,
        badge: "Jogo",
        keywords: `jogo game ${g.title} ${g.platform}`,
        kind: "game" as const,
        action: () => onLaunchGame(g),
      })),
    ];

    const q = query.trim().toLowerCase();
    if (!q) return all.slice(0, 14);
    return all
      .filter(
        (it) =>
          it.label.toLowerCase().includes(q) ||
          it.sublabel.toLowerCase().includes(q) ||
          it.badge.toLowerCase().includes(q) ||
          (it.keywords && it.keywords.toLowerCase().includes(q))
      )
      .slice(0, 16);
  }, [
    activeServerId,
    allServerChannels,
    channels,
    servers,
    members,
    games,
    watchParty,
    query,
    onOpenWatchParty,
    onOpenHome,
    onJoinVoice,
    onSelectTextChannel,
    onSelectServer,
    onSelectMember,
    onLaunchGame,
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    const el = itemRefs.current[selectedIndex];
    if (el) {
      el.scrollIntoView({ block: "nearest" });
    }
  }, [selectedIndex]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-4 pt-[12vh] backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Switcher"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="impact-card animate-msg-in w-full max-w-xl overflow-hidden rounded-3xl border border-[var(--border-strong)] shadow-[0_24px_80px_-16px_rgba(0,0,0,0.85)]">
        <div className="flex items-center gap-3 border-b border-[var(--border-subtle)] px-4 py-3.5">
          <Search className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                onClose();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setSelectedIndex((i) => (i + 1) % Math.max(1, items.length));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setSelectedIndex(
                  (i) =>
                    (i - 1 + Math.max(1, items.length)) %
                    Math.max(1, items.length)
                );
              } else if (e.key === "Enter" && items[selectedIndex]) {
                e.preventDefault();
                items[selectedIndex].action();
                onClose();
              }
            }}
            autoFocus
            placeholder="Ir para servidor, canal de texto, voz ou Watch Party..."
            className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar Quick Switcher"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2">
          {items.length === 0 ? (
            <p className="py-10 text-center text-xs font-medium text-[var(--text-muted)]">
              Nenhum resultado para &ldquo;{query}&rdquo;.
            </p>
          ) : (
            items.map((item, idx) => {
              const Icon =
                item.kind === "text"
                  ? Hash
                  : item.kind === "voice"
                    ? Volume2
                    : item.kind === "watch"
                      ? Tv
                      : item.kind === "server"
                        ? Server
                        : item.kind === "member"
                          ? User
                          : item.kind === "game"
                            ? Gamepad2
                            : MessageSquare;
              const active = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    item.action();
                    onClose();
                  }}
                  className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition cursor-pointer ${
                    active
                      ? "bg-[#0066FF] text-white shadow-[0_8px_20px_-8px_rgba(0,102,255,0.75)]"
                      : "text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]"
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                      active
                        ? "bg-white/15 text-white"
                        : item.kind === "watch"
                          ? "bg-[#F83A3A]/15 text-[#F83A3A]"
                          : item.kind === "voice"
                            ? "bg-[var(--status-success-soft)] text-[var(--status-success-text)]"
                            : "bg-[var(--accent-soft)] text-[var(--accent-text)]"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold leading-tight">
                      {item.label}
                    </p>
                    <p
                      className={`truncate text-xs ${
                        active ? "text-white/80" : "text-[var(--text-muted)]"
                      }`}
                    >
                      {item.sublabel}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      active
                        ? "bg-white/20 text-white"
                        : item.kind === "watch" && watchParty
                          ? "bg-[#F83A3A]/15 text-[#F83A3A]"
                          : "border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-muted)]"
                    }`}
                  >
                    {item.badge}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-4 py-2.5 text-xs font-semibold text-[var(--text-muted)]">
          <span>↑↓ navegar · Enter abrir</span>
          <span>ESC fechar</span>
        </div>
      </div>
    </div>
  );
}
