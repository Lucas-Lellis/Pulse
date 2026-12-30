"use client";

import { useEffect, useRef, useState } from "react";
import {
  Bell,
  Camera,
  Check,
  Download,
  ExternalLink,
  Gamepad2,
  Headphones,
  Link2,
  Loader2,
  LogOut,
  Mic,
  Moon,
  Palette,
  RefreshCw,
  Sun,
  Unlink,
  User,
  Volume2,
  X,
} from "lucide-react";
import {
  formatKeyCode,
  type PulseAudioSettings,
} from "@/lib/audio-settings";
import { compressImageFile } from "@/lib/image-utils";
import type { PresenceStatus, PulseUser } from "@/lib/types";

interface UserSettingsModalProps {
  open: boolean;
  onClose: () => void;
  user: PulseUser;
  onUserUpdated: (user: PulseUser) => void;
  audioSettings: PulseAudioSettings;
  onAudioSettingsChange: (next: PulseAudioSettings) => void;
  theme: "dark" | "light";
  onToggleTheme: () => void;
  onLogout: () => void;
  onImportSteam: () => Promise<void>;
  importingSteam: boolean;
  onDisconnectSteam: () => Promise<void>;
}

type SettingsTab = "profile" | "voice" | "appearance";

const AVATAR_COLORS = [
  "#0066FF",
  "#16A34A",
  "#F83A3A",
  "#F59E0B",
  "#8B5CF6",
  "#06B6D4",
  "#EC4899",
];

export function UserSettingsModal({
  open,
  onClose,
  user,
  onUserUpdated,
  audioSettings,
  onAudioSettingsChange,
  theme,
  onToggleTheme,
  onLogout,
  onImportSteam,
  importingSteam,
  onDisconnectSteam,
}: UserSettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>("profile");
  const [name, setName] = useState(user.name);
  const [avatarColor, setAvatarColor] = useState(user.avatarColor);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    user.avatarUrl ?? null
  );
  const [bio, setBio] = useState(user.bio ?? "");
  const [presenceStatus, setPresenceStatus] = useState<PresenceStatus>(
    user.presenceStatus ?? "online"
  );
  const [notifPerm, setNotifPerm] = useState<string>("default");
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profileError, setProfileError] = useState("");

  // Dispositivos de áudio + teste de microfone ao vivo
  const [inputs, setInputs] = useState<MediaDeviceInfo[]>([]);
  const [outputs, setOutputs] = useState<MediaDeviceInfo[]>([]);
  const [testingMic, setTestingMic] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState("");
  const [capturingPttKey, setCapturingPttKey] = useState(false);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(user.name);
    setAvatarColor(user.avatarColor);
    setAvatarUrl(user.avatarUrl ?? null);
    setBio(user.bio ?? "");
    setPresenceStatus(user.presenceStatus ?? "online");
    setProfileError("");
    setProfileSaved(false);
    if (typeof Notification !== "undefined") {
      setNotifPerm(Notification.permission);
    }
  }, [open, user]);

  async function refreshDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      setInputs(list.filter((d) => d.kind === "audioinput"));
      setOutputs(list.filter((d) => d.kind === "audiooutput"));
    } catch {
      // noop
    }
  }

  useEffect(() => {
    if (open && tab === "voice") {
      void refreshDevices();
    }
  }, [open, tab]);

  function stopMicTest() {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (micStreamRef.current) {
      for (const t of micStreamRef.current.getTracks()) t.stop();
      micStreamRef.current = null;
    }
    if (micCtxRef.current) {
      void micCtxRef.current.close().catch(() => undefined);
      micCtxRef.current = null;
    }
    setTestingMic(false);
    setMicLevel(0);
  }

  useEffect(() => {
    if (!capturingPttKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === "Escape") {
        setCapturingPttKey(false);
        return;
      }
      onAudioSettingsChange({
        ...audioSettings,
        pttKey: e.code,
      });
      setCapturingPttKey(false);
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [capturingPttKey, audioSettings, onAudioSettingsChange]);

  useEffect(() => {
    if (!open) {
      stopMicTest();
      setCapturingPttKey(false);
    }
    return () => stopMicTest();
  }, [open]);

  async function handleToggleMicTest() {
    if (testingMic) {
      stopMicTest();
      return;
    }
    setMicError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: audioSettings.echoCancellation,
          noiseSuppression: audioSettings.noiseSuppression,
          autoGainControl: audioSettings.autoGainControl,
          ...(audioSettings.inputDeviceId
            ? { deviceId: { ideal: audioSettings.inputDeviceId } }
            : {}),
        },
        video: false,
      });
      micStreamRef.current = stream;
      void refreshDevices();

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      micCtxRef.current = ctx;
      setTestingMic(true);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length;
        setMicLevel(Math.min(100, Math.round((avg / 90) * 100)));
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      setMicError(
        "Não foi possível acessar o microfone. Verifique a permissão do navegador."
      );
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    setProfileError("");
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          avatarColor,
          avatarUrl,
          bio: bio.trim() || null,
          presenceStatus,
        }),
      });
      const data = (await res.json()) as { user?: PulseUser; detail?: string };
      if (!res.ok || !data.user) {
        setProfileError(data.detail || "Não foi possível salvar.");
        return;
      }
      onUserUpdated(data.user);
      setProfileSaved(true);
      window.setTimeout(() => setProfileSaved(false), 1800);
    } finally {
      setSavingProfile(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="impact-card flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:h-[580px] sm:flex-row sm:rounded-3xl">
        {/* Menu Lateral de Abas */}
        <aside className="flex shrink-0 flex-row items-center justify-between gap-1 border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3 sm:w-52 sm:flex-col sm:items-stretch sm:border-r sm:border-b-0 sm:p-4">
          <div className="flex flex-row gap-1 sm:flex-col sm:space-y-1">
            <p
              id="settings-title"
              className="hidden px-2.5 pb-2 text-[11px] font-extrabold tracking-wider text-[var(--text-muted)] uppercase sm:block"
            >
              Configurações
            </p>
            {(
              [
                { id: "profile", label: "Meu Perfil", icon: User },
                { id: "voice", label: "Voz & Áudio", icon: Headphones },
                { id: "appearance", label: "Aparência", icon: Palette },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex h-9 items-center gap-2 rounded-xl px-3 text-xs font-bold transition cursor-pointer ${
                    active
                      ? "bg-[#0066FF] text-white"
                      : "text-[var(--text-secondary)] hover:bg-[var(--surface-card)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onLogout();
            }}
            className="hidden h-9 items-center gap-2 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-soft)] px-3 text-xs font-bold text-[var(--status-danger-text)] hover:bg-[#F83A3A] hover:text-white sm:flex cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sair da conta</span>
          </button>
        </aside>

        {/* Conteúdo da Aba */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
            <h2 className="font-display text-base font-extrabold text-[var(--text-primary)]">
              {tab === "profile"
                ? "Meu Perfil"
                : tab === "voice"
                ? "Voz & Áudio"
                : "Aparência"}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar configurações"
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5">
            {tab === "profile" ? (
              <form onSubmit={handleSaveProfile} className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4">
                  <div className="flex items-center gap-3.5">
                    {avatarUrl ? (
                      <img
                        src={avatarUrl}
                        alt={name || user.name}
                        className="h-14 w-14 shrink-0 rounded-2xl object-cover shadow-lg"
                      />
                    ) : (
                      <span
                        className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl font-display text-xl font-extrabold text-white shadow-lg"
                        style={{ backgroundColor: avatarColor }}
                      >
                        {(name || user.name).charAt(0).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="font-display truncate text-base font-extrabold text-[var(--text-primary)]">
                        {name || user.name}
                      </p>
                      <p className="truncate text-xs text-[var(--text-muted)]">
                        {user.email}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          try {
                            const compressed = await compressImageFile(file, 320, 0.85);
                            setAvatarUrl(compressed);
                          } catch {
                            // noop
                          }
                        }
                        e.target.value = "";
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => avatarInputRef.current?.click()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--surface-card)] px-3 text-[11px] font-bold text-[var(--text-primary)] hover:border-[#0066FF] cursor-pointer"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      Foto
                    </button>
                    {user.steamAvatarUrl ? (
                      <button
                        type="button"
                        onClick={() => setAvatarUrl(user.steamAvatarUrl ?? null)}
                        className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--surface-card)] px-3 text-[11px] font-bold text-sky-400 hover:border-sky-400 cursor-pointer"
                      >
                        Usar Steam
                      </button>
                    ) : null}
                    {avatarUrl ? (
                      <button
                        type="button"
                        onClick={() => setAvatarUrl(null)}
                        className="inline-flex h-8 items-center rounded-full px-2.5 text-[11px] font-bold text-[var(--text-muted)] hover:text-[#F83A3A] cursor-pointer"
                      >
                        Remover
                      </button>
                    ) : null}
                  </div>
                </div>

                {/* Status Manual */}
                <div className="space-y-2">
                  <label className="text-xs font-bold text-[var(--text-secondary)]">
                    Status de presença
                  </label>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {(
                      [
                        { id: "online", label: "Online", dot: "bg-[#22C55E]" },
                        { id: "idle", label: "Ausente", dot: "bg-amber-400" },
                        { id: "dnd", label: "Não Perturbe", dot: "bg-[#F83A3A]" },
                        { id: "invisible", label: "Invisível", dot: "bg-zinc-500" },
                      ] as const
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setPresenceStatus(st.id)}
                        className={`flex h-9 items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                          presenceStatus === st.id
                            ? "border-[#0066FF] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                            : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]"
                        }`}
                      >
                        <span className={`h-2 w-2 rounded-full ${st.dot}`} />
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[var(--text-secondary)]">
                    Bio / Sobre você
                  </label>
                  <input
                    type="text"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    maxLength={180}
                    placeholder="Ex: Main Geralt · Jogando todo dia depois das 20h"
                    className="h-10 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-3.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[#0066FF] focus:outline-none"
                  />
                </div>

                {/* Notificações nativas do navegador */}
                {typeof Notification !== "undefined" ? (
                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <Bell className="h-4 w-4 text-[var(--accent-text)]" />
                      <div>
                        <p className="text-xs font-bold text-[var(--text-primary)]">
                          Notificações do navegador
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Avisos de @menções e DMs quando a aba estiver minimizada.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={notifPerm === "granted"}
                      onClick={async () => {
                        const res = await Notification.requestPermission();
                        setNotifPerm(res);
                      }}
                      className={`h-8 shrink-0 rounded-full px-3 text-xs font-bold cursor-pointer ${
                        notifPerm === "granted"
                          ? "bg-[#22C55E]/15 text-[#22C55E]"
                          : "bg-[#0066FF] text-white hover:bg-[#1a75ff]"
                      }`}
                    >
                      {notifPerm === "granted" ? "Ativadas ✓" : "Ativar"}
                    </button>
                  </div>
                ) : null}

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[var(--text-secondary)]">
                    Nome de exibição
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={40}
                    className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-3.5 text-sm text-[var(--text-primary)] focus:border-[#0066FF] focus:outline-none"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-[var(--text-secondary)]">
                    Cor do avatar
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {AVATAR_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setAvatarColor(hex)}
                        aria-label={`Selecionar cor ${hex}`}
                        className={`flex h-9 w-9 items-center justify-center rounded-full transition cursor-pointer ${
                          avatarColor === hex
                            ? "ring-2 ring-white ring-offset-2 ring-offset-[var(--surface-card)] scale-105"
                            : "opacity-80 hover:opacity-100"
                        }`}
                        style={{ backgroundColor: hex }}
                      >
                        {avatarColor === hex ? (
                          <Check className="h-4 w-4 text-white" />
                        ) : null}
                      </button>
                    ))}
                  </div>
                </div>

                {profileError ? (
                  <p className="text-xs font-bold text-[var(--status-danger-text)]">
                    {profileError}
                  </p>
                ) : null}

                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-[#0066FF] px-6 text-xs font-extrabold text-white hover:bg-[#1a75ff] disabled:opacity-50 cursor-pointer"
                >
                  {profileSaved ? (
                    <>
                      <Check className="h-4 w-4" />
                      Perfil salvo!
                    </>
                  ) : (
                    "Salvar perfil"
                  )}
                </button>

                {/* Integração Oficial Steam OpenID */}
                <div className="space-y-3 border-t border-[var(--border-subtle)] pt-5">
                  <div className="flex items-center gap-2">
                    <Gamepad2 className="h-4 w-4 text-[var(--accent-text)]" />
                    <h3 className="text-xs font-extrabold tracking-wider text-[var(--text-muted)] uppercase">
                      Integração Steam
                    </h3>
                  </div>

                  {user.steamId ? (
                    <div className="space-y-3 rounded-2xl border border-[var(--status-success-border)] bg-[var(--status-success-soft)] p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {user.steamAvatarUrl ? (
                            <img
                              src={user.steamAvatarUrl}
                              alt={user.steamPersona ?? "Steam"}
                              className="h-10 w-10 shrink-0 rounded-xl border border-white/15 object-cover"
                            />
                          ) : (
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1b2838] text-xs font-extrabold text-white">
                              ST
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                              {user.steamPersona ?? "Conta Steam"}
                            </p>
                            <p className="font-mono-data text-[10px] text-[var(--status-success-text)]">
                              Steam conectado · ID {user.steamId}
                            </p>
                          </div>
                        </div>
                        {user.steamProfileUrl ? (
                          <a
                            href={user.steamProfileUrl}
                            target="_blank"
                            rel="noreferrer"
                            title="Abrir perfil na Steam"
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={importingSteam}
                          onClick={() => void onImportSteam()}
                          className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-[#0066FF] px-4 text-xs font-bold text-white hover:bg-[#1a75ff] disabled:opacity-50 cursor-pointer"
                        >
                          {importingSteam ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Download className="h-3.5 w-3.5" />
                          )}
                          {importingSteam
                            ? "Importando jogos..."
                            : "Importar biblioteca Steam"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDisconnectSteam()}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--status-danger-border)] bg-[var(--surface-card)] px-3.5 text-xs font-bold text-[var(--status-danger-text)] hover:bg-[#F83A3A] hover:text-white cursor-pointer"
                        >
                          <Unlink className="h-3.5 w-3.5" />
                          Desconectar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[var(--text-primary)]">
                          Vincule sua conta Steam (OpenID oficial)
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          Importe sua biblioteca com 1 clique e sincronize horas jogadas.
                        </p>
                      </div>
                      <a
                        href="/api/steam/connect"
                        className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#1b2838] px-4 text-xs font-extrabold text-white transition hover:bg-[#2a475e]"
                      >
                        <Link2 className="h-3.5 w-3.5" />
                        Conectar Steam
                      </a>
                    </div>
                  )}
                </div>
              </form>
            ) : tab === "voice" ? (
              <div className="space-y-5">
                {/* Volume Geral */}
                <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="flex items-center gap-1.5 text-[var(--text-primary)]">
                      <Volume2 className="h-4 w-4 text-[var(--accent-text)]" />
                      Volume geral da call
                    </span>
                    <span className="font-mono-data text-[var(--accent-text)]">
                      {audioSettings.masterVolume}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={audioSettings.masterVolume}
                    onChange={(e) =>
                      onAudioSettingsChange({
                        ...audioSettings,
                        masterVolume: Number(e.target.value),
                      })
                    }
                    className="w-full accent-[#0066FF] cursor-pointer"
                  />
                </div>

                {/* Microfone de Entrada */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-[var(--text-secondary)]">
                      Microfone de entrada
                    </label>
                    <button
                      type="button"
                      onClick={() => void refreshDevices()}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--accent-text)] cursor-pointer"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Atualizar lista
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onAudioSettingsChange({
                          ...audioSettings,
                          inputDeviceId: "",
                        })
                      }
                      className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-bold cursor-pointer ${
                        audioSettings.inputDeviceId === ""
                          ? "border-[#0066FF] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                          : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]"
                      }`}
                    >
                      <span>Padrão do sistema</span>
                      {audioSettings.inputDeviceId === "" ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : null}
                    </button>
                    {inputs.map((dev, idx) => (
                      <button
                        key={dev.deviceId || idx}
                        type="button"
                        onClick={() =>
                          onAudioSettingsChange({
                            ...audioSettings,
                            inputDeviceId: dev.deviceId,
                          })
                        }
                        className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-bold cursor-pointer ${
                          audioSettings.inputDeviceId === dev.deviceId
                            ? "border-[#0066FF] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                            : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]"
                        }`}
                      >
                        <span className="truncate">
                          {dev.label || `Microfone ${idx + 1}`}
                        </span>
                        {audioSettings.inputDeviceId === dev.deviceId ? (
                          <Check className="h-3.5 w-3.5 shrink-0" />
                        ) : null}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Saída de Áudio (quando disponível) */}
                {outputs.length > 0 ? (
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-[var(--text-secondary)]">
                      Saída de áudio (Fone / Caixa)
                    </label>
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onAudioSettingsChange({
                            ...audioSettings,
                            outputDeviceId: "",
                          })
                        }
                        className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-bold cursor-pointer ${
                          audioSettings.outputDeviceId === ""
                            ? "border-[#0066FF] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                            : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]"
                        }`}
                      >
                        <span>Padrão do sistema</span>
                        {audioSettings.outputDeviceId === "" ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : null}
                      </button>
                      {outputs.map((dev, idx) => (
                        <button
                          key={dev.deviceId || idx}
                          type="button"
                          onClick={() =>
                            onAudioSettingsChange({
                              ...audioSettings,
                              outputDeviceId: dev.deviceId,
                            })
                          }
                          className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-bold cursor-pointer ${
                            audioSettings.outputDeviceId === dev.deviceId
                              ? "border-[#0066FF] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                              : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]"
                          }`}
                        >
                          <span className="truncate">
                            {dev.label || `Saída ${idx + 1}`}
                          </span>
                          {audioSettings.outputDeviceId === dev.deviceId ? (
                            <Check className="h-3.5 w-3.5 shrink-0" />
                          ) : null}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {/* Teste de Microfone ao vivo */}
                <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                      <Mic className="h-4 w-4 text-[var(--accent-text)]" />
                      Teste de microfone
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleToggleMicTest()}
                      className={`h-8 rounded-full px-3.5 text-xs font-bold cursor-pointer ${
                        testingMic
                          ? "bg-[#F83A3A] text-white"
                          : "bg-[#0066FF] text-white"
                      }`}
                    >
                      {testingMic ? "Parar teste" : "Testar agora"}
                    </button>
                  </div>
                  <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-card)]">
                    <div
                      className="h-full rounded-full bg-[#22C55E] transition-all duration-75"
                      style={{ width: `${micLevel}%` }}
                    />
                    {audioSettings.noiseGateThreshold > 0 ? (
                      <span
                        title={`Noise Gate: ${audioSettings.noiseGateThreshold}%`}
                        className="absolute top-0 bottom-0 w-0.5 bg-amber-400"
                        style={{ left: `${audioSettings.noiseGateThreshold}%` }}
                      />
                    ) : null}
                  </div>
                  <div className="space-y-1 pt-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-[var(--text-secondary)]">
                        Sensibilidade / Noise Gate (corta teclado e ruído)
                      </span>
                      <span className="font-mono-data font-bold text-amber-400">
                        {audioSettings.noiseGateThreshold === 0
                          ? "Automático"
                          : `${audioSettings.noiseGateThreshold}%`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={80}
                      step={5}
                      value={audioSettings.noiseGateThreshold}
                      onChange={(e) =>
                        onAudioSettingsChange({
                          ...audioSettings,
                          noiseGateThreshold: Number(e.target.value),
                        })
                      }
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </div>
                  {micError ? (
                    <p className="text-xs font-semibold text-[var(--status-danger-text)]">
                      {micError}
                    </p>
                  ) : null}
                </div>

                {/* Modo de Entrada: Detecção de Voz vs Push-to-Talk */}
                <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--text-primary)]">
                      Modo de entrada de voz
                    </span>
                    <span className="font-mono-data text-[10px] font-bold text-[var(--text-muted)]">
                      Alt+M mutar · Alt+D surdo
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onAudioSettingsChange({
                          ...audioSettings,
                          inputMode: "voice_activity",
                        })
                      }
                      className={`h-9 rounded-xl border text-xs font-bold transition cursor-pointer ${
                        audioSettings.inputMode === "voice_activity"
                          ? "border-[#0066FF] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                          : "border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-secondary)]"
                      }`}
                    >
                      Detecção de voz
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onAudioSettingsChange({
                          ...audioSettings,
                          inputMode: "push_to_talk",
                        })
                      }
                      className={`h-9 rounded-xl border text-xs font-bold transition cursor-pointer ${
                        audioSettings.inputMode === "push_to_talk"
                          ? "border-[#0066FF] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                          : "border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-secondary)]"
                      }`}
                    >
                      Push-to-Talk
                    </button>
                  </div>

                  {audioSettings.inputMode === "push_to_talk" ? (
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <span className="text-xs text-[var(--text-secondary)]">
                        Segure a tecla para falar na call:
                      </span>
                      <button
                        type="button"
                        onClick={() => setCapturingPttKey((v) => !v)}
                        className={`h-8 min-w-[110px] rounded-lg border px-3 font-mono-data text-xs font-bold transition cursor-pointer ${
                          capturingPttKey
                            ? "animate-pulse border-[#F83A3A] bg-[var(--status-danger-soft)] text-[var(--status-danger-text)]"
                            : "border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--text-primary)]"
                        }`}
                      >
                        {capturingPttKey
                          ? "Pressione..."
                          : formatKeyCode(audioSettings.pttKey)}
                      </button>
                    </div>
                  ) : null}
                </div>

                {/* Filtros de Voz */}
                <div className="space-y-2">
                  {(
                    [
                      {
                        key: "uiSounds",
                        label: "Sons de call, mute e notificações (SFX)",
                      },
                      {
                        key: "echoCancellation",
                        label: "Cancelamento de eco",
                      },
                      {
                        key: "noiseSuppression",
                        label: "Supressão de ruído de fundo",
                      },
                      {
                        key: "autoGainControl",
                        label: "Ganho automático de voz",
                      },
                    ] as const
                  ).map((item) => {
                    const enabled = audioSettings[item.key];
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() =>
                          onAudioSettingsChange({
                            ...audioSettings,
                            [item.key]: !enabled,
                          })
                        }
                        className="flex w-full items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs font-bold cursor-pointer"
                      >
                        <span>{item.label}</span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                            enabled
                              ? "bg-[var(--status-success-soft)] text-[var(--status-success-text)]"
                              : "bg-[var(--surface-card)] text-[var(--text-muted)]"
                          }`}
                        >
                          {enabled ? "ATIVADO" : "DESATIVADO"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4">
                  <div>
                    <p className="text-sm font-bold text-[var(--text-primary)]">
                      Tema da interface
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {theme === "dark"
                        ? "Modo Escuro (Obsidian Impact)"
                        : "Modo Claro"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    className="inline-flex h-9 items-center gap-2 rounded-full bg-[#0066FF] px-4 text-xs font-bold text-white cursor-pointer"
                  >
                    {theme === "dark" ? (
                      <>
                        <Sun className="h-3.5 w-3.5" />
                        Mudar para claro
                      </>
                    ) : (
                      <>
                        <Moon className="h-3.5 w-3.5" />
                        Mudar para escuro
                      </>
                    )}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onAudioSettingsChange({
                      ...audioSettings,
                      uiSounds: !audioSettings.uiSounds,
                    })
                  }
                  className="flex w-full items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4 text-left cursor-pointer"
                >
                  <div>
                    <p className="text-sm font-bold text-[var(--text-primary)]">
                      Sons de interface
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      Feedback sonoro ao entrar e sair das salas de voz
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-[10px] font-extrabold ${
                      audioSettings.uiSounds
                        ? "bg-[var(--status-success-soft)] text-[var(--status-success-text)]"
                        : "bg-[var(--surface-card)] text-[var(--text-muted)]"
                    }`}
                  >
                    {audioSettings.uiSounds ? "ATIVADO" : "DESATIVADO"}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
