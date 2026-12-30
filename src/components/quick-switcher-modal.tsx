"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Gamepad2,
  Hash,
  MessageSquare,
  Search,
  Server,
  User,
  Volume2,
  X,
} from "lucide-react";
import type {
  ChannelDto,
  GameShortcutDto,
  MemberDto,
  ServerDto,
} from "@/lib/types";

interface QuickSwitcherModalProps {
  open: boolean;
  onClose: () => void;
  servers: ServerDto[];
  channels: ChannelDto[];
  members: MemberDto[];
  games: GameShortcutDto[];
  onSelectServer: (serverId: string) => void;
  onSelectTextChannel: (channelId: string) => void;
  onJoinVoice: (channelId: string) => void;
  onSelectMember: (userId: string) => void;
  onLaunchGame: (game: GameShortcutDto) => void;
  onOpenHome: () => void;
}

interface SwitcherItem {
  id: string;
  label: string;
  sublabel: string;
  kind: "server" | "text" | "voice" | "member" | "game" | "home";
  action: () => void;
}

export function QuickSwitcherModal({
  open,
  onClose,
  servers,
  channels,
  members,
  games,
  onSelectServer,
  onSelectTextChannel,
  onJoinVoice,
  onSelectMember,
  onLaunchGame,
  onOpenHome,
}: QuickSwitcherModalProps) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIndex(0);
    }
  }, [open]);

  const items = useMemo<SwitcherItem[]>(() => {
    const all: SwitcherItem[] = [
      {
        id: "home-dms",
        label: "Amigos & Mensagens Diretas (DMs)",
        sublabel: "Início",
        kind: "home",
        action: () => onOpenHome(),
      },
      ...channels.map((ch) => ({
        id: `ch-${ch.id}`,
        label: ch.name,
        sublabel: ch.type === "voice" ? "Canal de Voz" : "Canal de Texto",
        kind: ch.type as "text" | "voice",
        action: () =>
          ch.type === "voice"
            ? onJoinVoice(ch.id)
            : onSelectTextChannel(ch.id),
      })),
      ...servers.map((srv) => ({
        id: `srv-${srv.id}`,
        label: srv.name,
        sublabel: `Squad · ${srv.memberCount} membros`,
        kind: "server" as const,
        action: () => onSelectServer(srv.id),
      })),
      ...members.map((m) => ({
        id: `mem-${m.id}`,
        label: m.name,
        sublabel: m.currentGame
          ? `Jogando ${m.currentGame}`
          : m.isOnline
            ? "Online"
            : "Offline",
        kind: "member" as const,
        action: () => onSelectMember(m.id),
      })),
      ...games.map((g) => ({
        id: `game-${g.id}`,
        label: g.title,
        sublabel: `Iniciar jogo (${g.platform.toUpperCase()})`,
        kind: "game" as const,
        action: () => onLaunchGame(g),
      })),
    ];

    const q = query.trim().toLowerCase();
    if (!q) return all.slice(0, 12);
    return all
      .filter(
        (it) =>
          it.label.toLowerCase().includes(q) ||
          it.sublabel.toLowerCase().includes(q)
      )
      .slice(0, 12);
  }, [
    channels,
    servers,
    members,
    games,
    query,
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

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 px-4 pt-[14vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Switcher"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="impact-card w-full max-w-lg overflow-hidden rounded-3xl shadow-2xl">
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
                  (i) => (i - 1 + Math.max(1, items.length)) % Math.max(1, items.length)
                );
              } else if (e.key === "Enter" && items[selectedIndex]) {
                e.preventDefault();
                items[selectedIndex].action();
                onClose();
              }
            }}
            autoFocus
            placeholder="Ir para canal, servidor, amigo ou jogo... (Ctrl+K)"
            className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {items.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--text-muted)]">
              Nenhum resultado para &ldquo;{query}&rdquo;.
            </p>
          ) : (
            items.map((item, idx) => {
              const Icon =
                item.kind === "text"
                  ? Hash
                  : item.kind === "voice"
                    ? Volume2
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
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => {
                    item.action();
                    onClose();
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition cursor-pointer ${
                    active
                      ? "bg-[#0066FF] text-white"
                      : "text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]"
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? "text-white" : "text-[var(--accent-text)]"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold">{item.label}</p>
                    <p
                      className={`truncate text-[11px] ${
                        active ? "text-white/80" : "text-[var(--text-muted)]"
                      }`}
                    >
                      {item.sublabel}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-4 py-2 text-[10px] font-bold text-[var(--text-muted)]">
          <span>↑↓ navegar · Enter abrir</span>
          <span>ESC fechar</span>
        </div>
      </div>
    </div>
  );
}
