"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Clock,
  Download,
  ExternalLink,
  Gamepad2,
  Link2,
  Loader2,
  Play,
  Plus,
  Search,
  Send,
  Settings,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { buildSteamLaunchUri } from "@/lib/games-presets";
import type {
  GamePlatform,
  GameShortcutDto,
  MemberDto,
  PulseUser,
  SteamSearchResult,
} from "@/lib/types";

interface GameHubViewProps {
  user: PulseUser;
  games: GameShortcutDto[];
  onGamesChange: (games: GameShortcutDto[]) => void;
  onLaunchGame: (game: GameShortcutDto) => void;
  onInviteToChannel: (game: GameShortcutDto) => void;
  canInviteToChannel: boolean;
  activeChannelName: string | null;
  currentGameTitle: string | null;
  members: MemberDto[];
  onBackToServer: () => void;
  hasServers: boolean;
  onImportSteam: () => Promise<void>;
  importingSteam: boolean;
}

const PLATFORMS: Array<{ id: GamePlatform; label: string; hint: string }> = [
  { id: "steam", label: "Steam", hint: "steam://rungameid/292030" },
  {
    id: "epic",
    label: "Epic",
    hint: "com.epicgames.launcher://apps/...",
  },
  { id: "gog", label: "GOG", hint: "goggalaxy://openGameView/..." },
  { id: "riot", label: "Riot", hint: "riotclient://..." },
  { id: "xbox", label: "Xbox", hint: "ms-xbl-..." },
  { id: "custom", label: "Outro", hint: "https:// ou protocolo://..." },
];

function formatLastPlayed(iso?: string | null): string {
  if (!iso) return "Ainda não iniciado pelo Pulse";
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60000));
  if (mins < 2) return "Jogado agora mesmo";
  if (mins < 60) return `Há ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Há ${hours}h`;
  const days = Math.floor(hours / 24);
  return `Há ${days} ${days === 1 ? "dia" : "dias"}`;
}

export function GameHubView({
  user,
  games,
  onGamesChange,
  onLaunchGame,
  onInviteToChannel,
  canInviteToChannel,
  activeChannelName,
  currentGameTitle,
  members,
  onBackToServer,
  hasServers,
  onImportSteam,
  importingSteam,
}: GameHubViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(
    () => games[0]?.id ?? null
  );
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addTab, setAddTab] = useState<"steam" | "manual">("steam");

  // Busca ao vivo na Steam
  const [steamQuery, setSteamQuery] = useState("");
  const [steamResults, setSteamResults] = useState<SteamSearchResult[]>([]);
  const [searchingSteam, setSearchingSteam] = useState(false);

  // Formulário manual
  const [title, setTitle] = useState("");
  const [platform, setPlatform] = useState<GamePlatform>("epic");
  const [steamAppId, setSteamAppId] = useState("");
  const [customUri, setCustomUri] = useState("");
  const [customHeroUrl, setCustomHeroUrl] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  // Configurações do jogo selecionado
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editUri, setEditUri] = useState("");
  const [editHero, setEditHero] = useState("");

  // Notas pessoais do jogo selecionado
  const [notesDraft, setNotesDraft] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesSaved, setNotesSaved] = useState(false);

  useEffect(() => {
    if (games.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !games.some((g) => g.id === selectedId)) {
      setSelectedId(games[0].id);
    }
  }, [games, selectedId]);

  const selectedGame = useMemo(
    () => games.find((g) => g.id === selectedId) ?? games[0] ?? null,
    [games, selectedId]
  );

  useEffect(() => {
    if (!selectedGame) return;
    setNotesDraft(selectedGame.notes ?? "");
    setEditTitle(selectedGame.title);
    setEditUri(selectedGame.launchUri);
    setEditHero(selectedGame.heroUrl ?? "");
    setSettingsOpen(false);
  }, [selectedGame]);

  // Debounce busca Steam
  useEffect(() => {
    if (!addModalOpen || addTab !== "steam") return;
    const q = steamQuery.trim();
    if (q.length < 2) {
      setSteamResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearchingSteam(true);
      try {
        const res = await fetch(
          `/api/games/search?q=${encodeURIComponent(q)}`,
          { cache: "no-store" }
        );
        if (res.ok) {
          const data = (await res.json()) as { results?: SteamSearchResult[] };
          setSteamResults(data.results ?? []);
        }
      } finally {
        setSearchingSteam(false);
      }
    }, 320);
    return () => window.clearTimeout(timer);
  }, [steamQuery, addModalOpen, addTab]);

  async function handleAddSteamGame(item: SteamSearchResult) {
    setSaving(true);
    setFormError("");
    try {
      const res = await fetch("/api/games", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: item.title,
          platform: "steam",
          launchUri: buildSteamLaunchUri(item.appId),
          steamAppId: item.appId,
          coverUrl: item.coverUrl,
          heroUrl: item.heroUrl,
          accentColor: "#0066FF",
        }),
      });
      const data = (await res.json()) as {
        game?: GameShortcutDto;
        detail?: string;
      };
      if (!res.ok || !data.game) {
        setFormError(data.detail || "Não foi possível adicionar o jogo.");
        return;
      }
      const next = [data.game, ...games];
      onGamesChange(next);
      setSelectedId(data.game.id);
      setSteamQuery("");
      setSteamResults([]);
      setAddModalOpen(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleAddManual(e: React.FormEvent) {
    e.preventDefault();
    setFormError("");
    const launchUri =
      platform === "steam" && steamAppId.trim()
        ? buildSteamLaunchUri(steamAppId)
        : customUri.trim();

    if (!title.trim() || !launchUri) {
      setFormError(
        platform === "steam"
          ? "Informe o nome do jogo e o Steam App ID."
          : "Informe o nome e o protocolo/URL de inicialização."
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
          heroUrl: customHeroUrl.trim() || null,
          coverUrl: customHeroUrl.trim() || null,
          accentColor: "#0066FF",
        }),
      });
      const data = (await res.json()) as {
        game?: GameShortcutDto;
        detail?: string;
      };
      if (!res.ok || !data.game) {
        setFormError(data.detail || "Erro ao adicionar jogo.");
        return;
      }
      onGamesChange([data.game, ...games]);
      setSelectedId(data.game.id);
      setTitle("");
      setSteamAppId("");
      setCustomUri("");
      setCustomHeroUrl("");
      setAddModalOpen(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveNotes() {
    if (!selectedGame) return;
    setSavingNotes(true);
    try {
      const res = await fetch("/api/games", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: selectedGame.id, notes: notesDraft }),
      });
      if (res.ok) {
        const data = (await res.json()) as { game: GameShortcutDto };
        onGamesChange(
          games.map((g) => (g.id === data.game.id ? data.game : g))
        );
        setNotesSaved(true);
        window.setTimeout(() => setNotesSaved(false), 1800);
      }
    } finally {
      setSavingNotes(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedGame) return;
    setSaving(true);
    try {
      const res = await fetch("/api/games", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selectedGame.id,
          title: editTitle.trim(),
          launchUri: editUri.trim(),
          heroUrl: editHero.trim() || null,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { game: GameShortcutDto };
        onGamesChange(
          games.map((g) => (g.id === data.game.id ? data.game : g))
        );
        setSettingsOpen(false);
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteSelected() {
    if (!selectedGame) return;
    await fetch(`/api/games?id=${encodeURIComponent(selectedGame.id)}`, {
      method: "DELETE",
    });
    const remaining = games.filter((g) => g.id !== selectedGame.id);
    onGamesChange(remaining);
    setSelectedId(remaining[0]?.id ?? null);
    setSettingsOpen(false);
  }

  async function handlePlayClick(game: GameShortcutDto) {
    onLaunchGame(game);
    try {
      const res = await fetch("/api/games", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: game.id, markPlayed: true }),
      });
      if (res.ok) {
        const data = (await res.json()) as { game: GameShortcutDto };
        onGamesChange(
          games.map((g) => (g.id === data.game.id ? data.game : g))
        );
      }
    } catch {
      // noop
    }
  }

  const onlineMembers = members.filter((m) => m.isOnline || m.currentGame);

  return (
    <div className="relative flex min-w-0 flex-1 overflow-hidden bg-[#090B0E] text-white">
      {/* Rail lateral da Biblioteca de Jogos (estilo REDlauncher) */}
      <aside className="flex w-16 shrink-0 flex-col items-center justify-between border-r border-white/10 bg-[#0B0E14] py-4 sm:w-[74px]">
        <div className="flex flex-col items-center gap-3 overflow-y-auto px-1">
          <span className="text-[9px] font-extrabold tracking-widest text-white/45 uppercase">
            Jogos
          </span>

          {games.map((g) => {
            const active = g.id === selectedGame?.id;
            return (
              <button
                key={g.id}
                type="button"
                title={g.title}
                onClick={() => setSelectedId(g.id)}
                className={`group relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl border transition-all cursor-pointer ${
                  active
                    ? "scale-105 border-[#0066FF] ring-2 ring-[#0066FF]/50 shadow-[0_8px_20px_-4px_rgba(0,102,255,0.65)]"
                    : "border-white/12 bg-[#12161D] opacity-75 hover:opacity-100 hover:border-white/30"
                }`}
              >
                {g.coverUrl ? (
                  <img
                    src={g.coverUrl}
                    alt={g.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="font-display text-xs font-extrabold text-white">
                    {g.title.slice(0, 2).toUpperCase()}
                  </span>
                )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => {
              setAddTab("steam");
              setFormError("");
              setAddModalOpen(true);
            }}
            title="Adicionar jogo à biblioteca"
            aria-label="Adicionar jogo"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-dashed border-white/25 bg-white/5 text-white/80 transition hover:border-[#0066FF] hover:bg-[#0066FF]/15 hover:text-white cursor-pointer"
          >
            <Plus className="h-5 w-5" />
          </button>
        </div>

        {hasServers ? (
          <button
            type="button"
            onClick={onBackToServer}
            title="Voltar ao chat do servidor"
            className="mt-3 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/70 transition hover:border-white/35 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </aside>

      {/* Palco Principal Full-Bleed Cinematográfico */}
      <div className="relative flex flex-1 flex-col overflow-y-auto">
        {selectedGame ? (
          <>
            {/* Fundo Hero HD do Jogo */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              {selectedGame.heroUrl ? (
                <img
                  src={selectedGame.heroUrl}
                  alt=""
                  className="h-[72%] w-full object-cover object-center opacity-75"
                />
              ) : (
                <div
                  className="h-[72%] w-full"
                  style={{
                    background:
                      "radial-gradient(75% 85% at 75% 20%, rgba(0,102,255,0.32), transparent 65%), linear-gradient(145deg, #151b28 0%, #090b0e 75%)",
                  }}
                />
              )}
              {/* Vinheta cinematográfica para leitura perfeita */}
              <div className="absolute inset-0 bg-gradient-to-r from-[#090B0E] via-[#090B0E]/70 to-transparent" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#090B0E] via-[#090B0E]/55 to-[#090B0E]/20" />
            </div>

            {/* Conteúdo do Hub */}
            <div className="relative z-10 flex flex-1 flex-col justify-between gap-8 p-6 sm:p-10 lg:p-12">
              {/* Barra superior discreta da Steam */}
              <div className="flex items-center justify-end gap-2">
                {user.steamId ? (
                  <button
                    type="button"
                    disabled={importingSteam}
                    onClick={() => void onImportSteam()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-black/55 px-4 text-xs font-bold text-white transition hover:border-[#0066FF] hover:bg-[#0066FF]/20 disabled:opacity-50 cursor-pointer"
                  >
                    {importingSteam ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#4d94ff]" />
                    ) : (
                      <Download className="h-3.5 w-3.5 text-[#4d94ff]" />
                    )}
                    {importingSteam
                      ? "Sincronizando Steam..."
                      : `Sincronizar Steam (${user.steamPersona ?? "Conectado"})`}
                  </button>
                ) : (
                  <a
                    href="/api/steam/connect"
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-[#1b2838]/90 px-4 text-xs font-bold text-white transition hover:border-[#0066FF] hover:bg-[#2a475e]"
                  >
                    <Link2 className="h-3.5 w-3.5 text-[#66c0f4]" />
                    Conectar Steam
                  </a>
                )}
              </div>

              {/* Cabeçalho + Título + CTA Jogar */}
              <div className="max-w-2xl space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-white/15 bg-black/50 px-3 py-1 font-mono-data text-[10px] font-extrabold tracking-wider text-white/85 uppercase">
                    {selectedGame.platform}
                  </span>
                  {currentGameTitle === selectedGame.title ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#22C55E]/40 bg-[#22C55E]/15 px-3 py-1 text-[11px] font-bold text-[#4ade80]">
                      <span className="h-2 w-2 rounded-full bg-[#22C55E]" />
                      Jogando agora
                    </span>
                  ) : null}
                </div>

                <h1 className="font-display text-3xl leading-[1.05] font-extrabold tracking-tight text-white drop-shadow sm:text-5xl">
                  {selectedGame.title}
                </h1>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => void handlePlayClick(selectedGame)}
                    className="inline-flex h-12 items-center gap-2.5 rounded-full bg-[#0066FF] px-8 text-sm font-extrabold text-white shadow-[0_12px_30px_-6px_rgba(0,102,255,0.75)] transition hover:bg-[#1a75ff] active:scale-[0.98] cursor-pointer"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Jogar
                  </button>

                  {canInviteToChannel ? (
                    <button
                      type="button"
                      onClick={() => onInviteToChannel(selectedGame)}
                      className="inline-flex h-12 items-center gap-2 rounded-full border border-white/20 bg-black/55 px-5 text-xs font-bold text-white transition hover:border-[#0066FF] hover:bg-[#0066FF]/20 cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5 text-[#4d94ff]" />
                      Chamar em #{activeChannelName ?? "geral"}
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => setSettingsOpen((prev) => !prev)}
                    aria-label="Configurações do jogo"
                    title="Editar ou remover jogo"
                    className={`flex h-12 w-12 items-center justify-center rounded-full border transition cursor-pointer ${
                      settingsOpen
                        ? "border-[#0066FF] bg-[#0066FF]/20 text-white"
                        : "border-white/20 bg-black/55 text-white/80 hover:border-white/40 hover:text-white"
                    }`}
                  >
                    <Settings className="h-4 w-4" />
                  </button>
                </div>

                {/* Painel rápido de edição do jogo */}
                {settingsOpen ? (
                  <form
                    onSubmit={handleSaveSettings}
                    className="mt-4 space-y-3 rounded-3xl border border-white/15 bg-[#12161D] p-5 shadow-2xl"
                  >
                    <div className="flex items-center justify-between">
                      <p className="font-display text-sm font-extrabold">
                        Configurações de {selectedGame.title}
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleDeleteSelected()}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#F83A3A]/35 bg-[#F83A3A]/15 px-3 text-xs font-bold text-[#fb7185] hover:bg-[#F83A3A] hover:text-white cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remover da biblioteca
                      </button>
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        placeholder="Nome do jogo"
                        className="h-10 rounded-xl border border-white/15 bg-[#090B0E] px-3 text-xs text-white focus:border-[#0066FF] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={editUri}
                        onChange={(e) => setEditUri(e.target.value)}
                        placeholder="Protocolo de abertura"
                        className="h-10 rounded-xl border border-white/15 bg-[#090B0E] px-3 font-mono-data text-xs text-white focus:border-[#0066FF] focus:outline-none"
                      />
                    </div>
                    <input
                      type="url"
                      value={editHero}
                      onChange={(e) => setEditHero(e.target.value)}
                      placeholder="URL do papel de parede / banner HD (opcional)"
                      className="h-10 w-full rounded-xl border border-white/15 bg-[#090B0E] px-3 text-xs text-white focus:border-[#0066FF] focus:outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setSettingsOpen(false)}
                        className="h-9 rounded-full border border-white/15 px-4 text-xs font-bold text-white/75 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={saving}
                        className="h-9 rounded-full bg-[#0066FF] px-5 text-xs font-bold text-white hover:bg-[#1a75ff] cursor-pointer"
                      >
                        Salvar alterações
                      </button>
                    </div>
                  </form>
                ) : null}
              </div>

              {/* Cards Inferiores estilo REDlauncher */}
              <div className="grid gap-4 lg:grid-cols-3">
                {/* 1. Sessão & Atalhos */}
                <section className="flex flex-col justify-between rounded-3xl border border-white/12 bg-[#12161D]/95 p-5">
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-white/55 uppercase">
                      <Clock className="h-3.5 w-3.5 text-[#4d94ff]" />
                      <span>Sessão &amp; Atalhos</span>
                    </div>
                    <div>
                      <p className="text-xs text-white/55">Última sessão</p>
                      <p className="mt-0.5 text-sm font-bold text-white">
                        {formatLastPlayed(selectedGame.lastPlayedAt)}
                      </p>
                    </div>
                    {selectedGame.playtimeMinutes &&
                    selectedGame.playtimeMinutes > 0 ? (
                      <div>
                        <p className="text-xs text-white/55">
                          Tempo jogado na Steam
                        </p>
                        <p className="mt-0.5 font-mono-data text-sm font-extrabold text-[#66c0f4]">
                          {(selectedGame.playtimeMinutes / 60).toLocaleString(
                            "pt-BR",
                            { maximumFractionDigits: 1 }
                          )}{" "}
                          h
                        </p>
                      </div>
                    ) : null}
                    <div>
                      <p className="text-xs text-white/55">Comando de abertura</p>
                      <p className="mt-0.5 truncate font-mono-data text-[11px] text-white/80">
                        {selectedGame.launchUri}
                      </p>
                    </div>
                  </div>

                  {selectedGame.steamAppId ? (
                    <div className="mt-4 flex flex-col gap-1.5 border-t border-white/10 pt-3">
                      <a
                        href={`https://store.steampowered.com/news/app/${selectedGame.steamAppId}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center justify-between text-xs font-semibold text-white/75 hover:text-white"
                      >
                        <span>Notas de Patch &amp; Novidades</span>
                        <ExternalLink className="h-3.5 w-3.5 opacity-70" />
                      </a>
                      <a
                        href={`https://steamcommunity.com/app/${selectedGame.steamAppId}/guides/`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center justify-between text-xs font-semibold text-white/75 hover:text-white"
                      >
                        <span>Guias da Comunidade Steam</span>
                        <ExternalLink className="h-3.5 w-3.5 opacity-70" />
                      </a>
                      <a
                        href={`https://store.steampowered.com/app/${selectedGame.steamAppId}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center justify-between text-xs font-semibold text-white/75 hover:text-white"
                      >
                        <span>Página na Loja Steam</span>
                        <ExternalLink className="h-3.5 w-3.5 opacity-70" />
                      </a>
                    </div>
                  ) : null}
                </section>

                {/* 2. Notas, Builds & IPs */}
                <section className="flex flex-col rounded-3xl border border-white/12 bg-[#12161D]/95 p-5">
                  <div className="mb-2.5 flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-white/55 uppercase">
                      <Sparkles className="h-3.5 w-3.5 text-[#4d94ff]" />
                      <span>Notas &amp; Builds</span>
                    </div>
                    <button
                      type="button"
                      disabled={savingNotes}
                      onClick={() => void handleSaveNotes()}
                      className="inline-flex h-7 items-center gap-1 rounded-full bg-white/10 px-3 text-[11px] font-bold text-white transition hover:bg-[#0066FF] cursor-pointer"
                    >
                      {notesSaved ? (
                        <>
                          <Check className="h-3 w-3 text-[#4ade80]" />
                          Salvo
                        </>
                      ) : (
                        "Salvar"
                      )}
                    </button>
                  </div>
                  <textarea
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    rows={4}
                    placeholder="Anote sua build, IP do servidor privado, mods ou próximo objetivo..."
                    className="flex-1 resize-none rounded-2xl border border-white/10 bg-[#090B0E] p-3 text-xs leading-relaxed text-white placeholder:text-white/35 focus:border-[#0066FF] focus:outline-none"
                  />
                </section>

                {/* 3. Squad Online */}
                <section className="flex flex-col justify-between rounded-3xl border border-white/12 bg-[#12161D]/95 p-5">
                  <div>
                    <div className="mb-3 flex items-center gap-2 text-xs font-bold tracking-wider text-white/55 uppercase">
                      <Users className="h-3.5 w-3.5 text-[#22C55E]" />
                      <span>Squad Online ({onlineMembers.length})</span>
                    </div>
                    {onlineMembers.length === 0 ? (
                      <p className="text-xs leading-relaxed text-white/55">
                        Entre ou crie um servidor na barra lateral para chamar seus amigos para jogar junto.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {onlineMembers.slice(0, 4).map((m) => (
                          <li
                            key={m.id}
                            className="flex items-center gap-2.5 text-xs"
                          >
                            <span
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold text-white"
                              style={{ backgroundColor: m.avatarColor }}
                            >
                              {m.name.charAt(0).toUpperCase()}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate font-bold text-white">
                                {m.name}
                              </p>
                              <p className="truncate text-[10px] text-white/55">
                                {m.currentGame
                                  ? `Jogando ${m.currentGame}`
                                  : "Online no servidor"}
                              </p>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {hasServers ? (
                    <button
                      type="button"
                      onClick={onBackToServer}
                      className="mt-4 inline-flex h-9 w-full items-center justify-center rounded-full border border-white/15 bg-white/5 text-xs font-bold text-white transition hover:border-[#0066FF] hover:bg-[#0066FF]/15 cursor-pointer"
                    >
                      Voltar para o servidor
                    </button>
                  ) : null}
                </section>
              </div>
            </div>
          </>
        ) : (
          /* Estado Vazio — Biblioteca Limpa (zero jogos pré-definidos) */
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-3xl border border-[#0066FF]/35 bg-[#0066FF]/15 text-[#4d94ff] shadow-[0_12px_30px_-8px_rgba(0,102,255,0.5)]">
              <Gamepad2 className="h-8 w-8" />
            </div>
            <h1 className="font-display mt-5 text-2xl font-extrabold text-white sm:text-3xl">
              Sua biblioteca de jogos está vazia
            </h1>
            <p className="mt-2 max-w-md text-sm text-white/60">
              Busque qualquer jogo da Steam pelo nome para puxar a capa HD automaticamente, ou adicione jogos da Epic, GOG, Riot e Xbox.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setAddTab("steam");
                  setFormError("");
                  setAddModalOpen(true);
                }}
                className="inline-flex h-12 items-center gap-2 rounded-full bg-[#0066FF] px-7 text-sm font-extrabold text-white shadow-[0_10px_24px_-6px_rgba(0,102,255,0.7)] transition hover:bg-[#1a75ff] cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Adicionar meu primeiro jogo
              </button>

              {user.steamId ? (
                <button
                  type="button"
                  disabled={importingSteam}
                  onClick={() => void onImportSteam()}
                  className="inline-flex h-12 items-center gap-2 rounded-full border border-white/20 bg-[#1b2838] px-6 text-sm font-bold text-white transition hover:bg-[#2a475e] disabled:opacity-50 cursor-pointer"
                >
                  {importingSteam ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4 text-[#66c0f4]" />
                  )}
                  {importingSteam ? "Importando..." : "Importar da Steam"}
                </button>
              ) : (
                <a
                  href="/api/steam/connect"
                  className="inline-flex h-12 items-center gap-2 rounded-full border border-white/20 bg-[#1b2838] px-6 text-sm font-bold text-white transition hover:bg-[#2a475e]"
                >
                  <Link2 className="h-4 w-4 text-[#66c0f4]" />
                  Conectar Steam
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Modal: Adicionar Jogo (Busca Steam ao vivo + Manual) */}
      {addModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAddModalOpen(false);
          }}
        >
          <div className="flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-white/15 bg-[#12161D] text-white shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div>
                <h2 className="font-display text-lg font-extrabold">
                  Adicionar Jogo
                </h2>
                <p className="text-xs text-white/55">
                  Puxe a capa e o comando direto da Steam ou configure manualmente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                aria-label="Fechar"
                className="flex h-8 w-8 items-center justify-center rounded-full text-white/60 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5">
              <div className="mb-4 grid grid-cols-2 gap-1 rounded-full bg-[#090B0E] p-1">
                <button
                  type="button"
                  onClick={() => setAddTab("steam")}
                  className={`h-9 rounded-full text-xs font-bold transition cursor-pointer ${
                    addTab === "steam"
                      ? "bg-[#0066FF] text-white"
                      : "text-white/60 hover:text-white"
                  }`}
                >
                  Buscar na Steam
                </button>
                <button
                  type="button"
                  onClick={() => setAddTab("manual")}
                  className={`h-9 rounded-full text-xs font-bold transition cursor-pointer ${
                    addTab === "manual"
                      ? "bg-[#0066FF] text-white"
                      : "text-white/60 hover:text-white"
                  }`}
                >
                  Outras plataformas / Manual
                </button>
              </div>

              {addTab === "steam" ? (
                <div className="space-y-3">
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-white/45" />
                    <input
                      type="search"
                      value={steamQuery}
                      onChange={(e) => setSteamQuery(e.target.value)}
                      placeholder="Digite o nome do jogo (ex.: The Witcher 3, Elden Ring, CS2...)"
                      autoFocus
                      className="h-11 w-full rounded-2xl border border-white/15 bg-[#090B0E] pr-10 pl-10 text-sm text-white placeholder:text-white/35 focus:border-[#0066FF] focus:outline-none"
                    />
                    {searchingSteam ? (
                      <Loader2 className="absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 animate-spin text-[#4d94ff]" />
                    ) : null}
                  </div>

                  {formError ? (
                    <p className="text-xs font-semibold text-[#fb7185]">
                      {formError}
                    </p>
                  ) : null}

                  <div className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
                    {steamResults.map((item) => (
                      <button
                        key={item.appId}
                        type="button"
                        disabled={saving}
                        onClick={() => void handleAddSteamGame(item)}
                        className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-[#090B0E] p-2.5 text-left transition hover:border-[#0066FF] hover:bg-[#0066FF]/10 cursor-pointer"
                      >
                        <img
                          src={item.iconUrl}
                          alt={item.title}
                          className="h-12 w-24 shrink-0 rounded-xl object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-white">
                            {item.title}
                          </p>
                          <p className="font-mono-data text-[10px] text-white/50">
                            Steam App ID: {item.appId}
                          </p>
                        </div>
                        <span className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-[#0066FF] px-3 text-xs font-bold text-white">
                          <Plus className="h-3.5 w-3.5" />
                          Adicionar
                        </span>
                      </button>
                    ))}
                    {steamQuery.trim().length >= 2 &&
                    !searchingSteam &&
                    steamResults.length === 0 ? (
                      <p className="py-6 text-center text-xs text-white/50">
                        Nenhum jogo encontrado na Steam para &ldquo;{steamQuery}&rdquo;.
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : (
                <form onSubmit={handleAddManual} className="space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {PLATFORMS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPlatform(p.id)}
                        className={`h-8 rounded-full px-3 text-xs font-bold transition cursor-pointer ${
                          platform === p.id
                            ? "bg-[#0066FF] text-white"
                            : "border border-white/15 bg-[#090B0E] text-white/65 hover:text-white"
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Nome do jogo"
                    className="h-11 w-full rounded-xl border border-white/15 bg-[#090B0E] px-3.5 text-sm text-white placeholder:text-white/35 focus:border-[#0066FF] focus:outline-none"
                  />

                  {platform === "steam" ? (
                    <input
                      type="text"
                      value={steamAppId}
                      onChange={(e) => setSteamAppId(e.target.value)}
                      placeholder="Steam App ID (ex.: 292030)"
                      className="h-11 w-full rounded-xl border border-white/15 bg-[#090B0E] px-3.5 font-mono-data text-sm text-white placeholder:text-white/35 focus:border-[#0066FF] focus:outline-none"
                    />
                  ) : (
                    <input
                      type="text"
                      value={customUri}
                      onChange={(e) => setCustomUri(e.target.value)}
                      placeholder={
                        PLATFORMS.find((p) => p.id === platform)?.hint ??
                        "Protocolo ou URL"
                      }
                      className="h-11 w-full rounded-xl border border-white/15 bg-[#090B0E] px-3.5 font-mono-data text-sm text-white placeholder:text-white/35 focus:border-[#0066FF] focus:outline-none"
                    />
                  )}

                  <input
                    type="url"
                    value={customHeroUrl}
                    onChange={(e) => setCustomHeroUrl(e.target.value)}
                    placeholder="URL da imagem de fundo / capa (opcional)"
                    className="h-11 w-full rounded-xl border border-white/15 bg-[#090B0E] px-3.5 text-xs text-white placeholder:text-white/35 focus:border-[#0066FF] focus:outline-none"
                  />

                  {formError ? (
                    <p className="text-xs font-semibold text-[#fb7185]">
                      {formError}
                    </p>
                  ) : null}

                  <button
                    type="submit"
                    disabled={saving}
                    className="h-11 w-full rounded-full bg-[#0066FF] text-xs font-extrabold text-white hover:bg-[#1a75ff] disabled:opacity-50 cursor-pointer"
                  >
                    Salvar na biblioteca
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
