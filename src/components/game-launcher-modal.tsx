"use client";

import { useState } from "react";
import {
  Gamepad2,
  Play,
  Plus,
  Send,
  Trash2,
  X,
} from "lucide-react";
import {
  buildSteamLaunchUri,
  GAME_PRESETS,
} from "@/lib/games-presets";
import type { GamePlatform, GameShortcutDto } from "@/lib/types";

interface GameLauncherModalProps {
  open: boolean;
  onClose: () => void;
  games: GameShortcutDto[];
  onGamesChange: (games: GameShortcutDto[]) => void;
  onLaunchGame: (game: GameShortcutDto) => void;
  onInviteToChannel: (game: GameShortcutDto) => void;
  canInviteToChannel: boolean;
}

const PLATFORMS: Array<{ id: GamePlatform; label: string }> = [
  { id: "steam", label: "Steam" },
  { id: "epic", label: "Epic" },
  { id: "gog", label: "GOG" },
  { id: "riot", label: "Riot" },
  { id: "xbox", label: "Xbox" },
  { id: "custom", label: "Outro" },
];

export function GameLauncherModal({
  open,
  onClose,
  games,
  onGamesChange,
  onLaunchGame,
  onInviteToChannel,
  canInviteToChannel,
}: GameLauncherModalProps) {
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [platform, setPlatform] = useState<GamePlatform>("steam");
  const [steamAppId, setSteamAppId] = useState("");
  const [customUri, setCustomUri] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  async function handleAddPreset(preset: (typeof GAME_PRESETS)[number]) {
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/games", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(preset),
      });
      const data = (await res.json()) as { game?: GameShortcutDto; detail?: string };
      if (res.ok && data.game) {
        onGamesChange([...games, data.game]);
      } else {
        setError(data.detail || "Não foi possível adicionar.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleAddCustom(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const launchUri =
      platform === "steam" && steamAppId.trim()
        ? buildSteamLaunchUri(steamAppId)
        : customUri.trim();

    if (!title.trim() || !launchUri) {
      setError(
        platform === "steam"
          ? "Informe o nome do jogo e o Steam App ID (ex.: 292030)."
          : "Informe o nome e o protocolo/URL do jogo."
      );
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/games", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          platform,
          launchUri,
          steamAppId: platform === "steam" ? steamAppId.trim() : null,
          accentColor: "#0066FF",
        }),
      });
      const data = (await res.json()) as { game?: GameShortcutDto; detail?: string };
      if (!res.ok || !data.game) {
        setError(data.detail || "Erro ao adicionar jogo.");
        return;
      }
      onGamesChange([...games, data.game]);
      setTitle("");
      setSteamAppId("");
      setCustomUri("");
      setAdding(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    await fetch(`/api/games?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    onGamesChange(games.filter((g) => g.id !== id));
  }

  const existingTitles = new Set(games.map((g) => g.title.toLowerCase()));

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="launcher-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="impact-card flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
              <Gamepad2 className="h-5 w-5" />
            </span>
            <div>
              <h2
                id="launcher-title"
                className="font-display text-lg font-extrabold text-[var(--text-primary)]"
              >
                Launcher de Jogos
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Inicie jogos direto do Pulse e atualize seu status no servidor automaticamente.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {/* Minha Biblioteca */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold tracking-wider text-[var(--text-muted)] uppercase">
                Sua Biblioteca ({games.length})
              </h3>
              <button
                type="button"
                onClick={() => setAdding((prev) => !prev)}
                className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-3 text-xs font-bold text-[var(--text-primary)] hover:border-[var(--accent-border)] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                {adding ? "Cancelar" : "Adicionar jogo"}
              </button>
            </div>

            {adding ? (
              <form
                onSubmit={handleAddCustom}
                className="space-y-3 rounded-2xl border border-[var(--accent-border)] bg-[var(--surface-subtle)] p-4"
              >
                <div className="flex flex-wrap gap-1.5">
                  {PLATFORMS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPlatform(p.id)}
                      className={`h-8 rounded-full px-3 text-xs font-bold transition cursor-pointer ${
                        platform === p.id
                          ? "bg-[#0066FF] text-white"
                          : "border border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Nome do jogo (ex.: Baldur's Gate 3)"
                    className="h-10 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-card)] px-3 text-xs text-[var(--text-primary)] focus:border-[#0066FF] focus:outline-none"
                  />
                  {platform === "steam" ? (
                    <input
                      type="text"
                      value={steamAppId}
                      onChange={(e) => setSteamAppId(e.target.value)}
                      placeholder="Steam App ID (ex.: 1086940)"
                      className="h-10 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-card)] px-3 font-mono-data text-xs text-[var(--text-primary)] focus:border-[#0066FF] focus:outline-none"
                    />
                  ) : (
                    <input
                      type="text"
                      value={customUri}
                      onChange={(e) => setCustomUri(e.target.value)}
                      placeholder="Protocolo (ex.: com.epicgames.launcher://...)"
                      className="h-10 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-card)] px-3 font-mono-data text-xs text-[var(--text-primary)] focus:border-[#0066FF] focus:outline-none"
                    />
                  )}
                </div>

                {error ? (
                  <p className="text-xs font-semibold text-[var(--status-danger-text)]">
                    {error}
                  </p>
                ) : null}

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#0066FF] px-4 text-xs font-bold text-white hover:bg-[#1a75ff] disabled:opacity-50 cursor-pointer"
                >
                  Salvar na biblioteca
                </button>
              </form>
            ) : null}

            <div className="grid gap-2.5 sm:grid-cols-2">
              {games.map((g) => (
                <div
                  key={g.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2 py-0.5 font-mono-data text-[10px] font-bold text-[var(--text-muted)] uppercase">
                        {g.platform}
                      </span>
                      <p className="mt-1.5 truncate text-sm font-bold text-[var(--text-primary)]">
                        {g.title}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDelete(g.id)}
                      aria-label={`Remover ${g.title}`}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[var(--status-danger-text)] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onLaunchGame(g);
                        onClose();
                      }}
                      className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-[#0066FF] px-3 text-xs font-bold text-white shadow-[0_6px_16px_-4px_rgba(0,102,255,0.55)] transition hover:bg-[#1a75ff] cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Iniciar
                    </button>
                    {canInviteToChannel ? (
                      <button
                        type="button"
                        onClick={() => {
                          onInviteToChannel(g);
                          onClose();
                        }}
                        title="Mandar convite de jogo no chat atual"
                        className="inline-flex h-9 items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--surface-card)] px-3 text-xs font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Send className="h-3 w-3" />
                        Chamar
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Presets rápidos */}
          <section className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
            <h3 className="text-xs font-bold tracking-wider text-[var(--text-muted)] uppercase">
              Adicionar rápido (Steam / Epic / Riot)
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {GAME_PRESETS.filter(
                (p) => !existingTitles.has(p.title.toLowerCase())
              ).map((preset) => (
                <button
                  key={preset.title}
                  type="button"
                  disabled={saving}
                  onClick={() => void handleAddPreset(preset)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 text-xs font-bold text-[var(--text-secondary)] transition hover:border-[var(--accent-border)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <Plus className="h-3 w-3 text-[var(--accent-text)]" />
                  {preset.title}
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
