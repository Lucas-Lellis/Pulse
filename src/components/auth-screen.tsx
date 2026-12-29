"use client";

import { useState } from "react";
import {
  Check,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  Moon,
  Sun,
  User,
  UserPlus,
} from "lucide-react";
import { usePulse } from "@/components/pulse-providers";
import type { PulseUser } from "@/lib/types";

const AVATAR_COLORS = [
  "#0066FF",
  "#22C55E",
  "#F43F5E",
  "#0EA5E9",
  "#F59E0B",
  "#8B5CF6",
] as const;

export function AuthScreen() {
  const { theme, toggleTheme, setUser, toast } = usePulse();
  const isDark = theme === "dark";

  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [avatarColor, setAvatarColor] = useState<string>(AVATAR_COLORS[0]);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const endpoint =
        mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const body =
        mode === "login"
          ? { email, password }
          : { name, email, password, avatarColor };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => null)) as {
        user?: PulseUser;
        detail?: string;
      } | null;

      if (!res.ok || !data?.user) {
        setError(data?.detail || "Não foi possível continuar.");
        return;
      }

      setUser(data.user);
      toast(
        mode === "register"
          ? `Bem-vindo ao Pulse, ${data.user.name}!`
          : `Conectado como ${data.user.name}`,
        "success"
      );
    } catch {
      setError("Erro de conexão. Tente novamente.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="relative flex min-h-[100dvh] flex-col items-center justify-center px-4 py-10">
      <div className="absolute top-4 right-4">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? "Mudar para modo claro" : "Mudar para modo escuro"}
          className={`flex h-10 w-10 items-center justify-center rounded-full border transition cursor-pointer ${
            isDark
              ? "border-[#4d94ff]/35 bg-[#0066FF]/15 text-[#4d94ff]"
              : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]"
          }`}
        >
          {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>

      <div className="w-full max-w-md">
        <header className="mb-6 flex flex-col items-center text-center">
          <img
            src="/icon.svg?v=1"
            alt=""
            aria-hidden="true"
            className="mb-3.5 h-14 w-14 rounded-2xl shadow-[0_12px_28px_-8px_rgba(0,102,255,0.55)] ring-1 ring-white/15"
          />
          <p className="font-mono-data text-[11px] font-bold tracking-[0.2em] text-[var(--accent-text)] uppercase">
            Pulse
          </p>
          <h1 className="font-display mt-1 text-2xl font-extrabold text-[var(--text-primary)] sm:text-3xl">
            {mode === "login" ? "Entrar no seu Squad" : "Criar sua conta"}
          </h1>
          <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
            Servidores, chat em tempo real, chamadas de voz, tela compartilhada e lançamento direto de jogos.
          </p>
        </header>

        <div className="impact-card p-6 sm:p-7">
          <div className="mb-6 grid grid-cols-2 gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError("");
              }}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                mode === "login"
                  ? "bg-[#0066FF] text-white shadow-[0_6px_16px_-4px_rgba(0,102,255,0.55)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <LogIn className="h-3.5 w-3.5" />
              Entrar
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError("");
              }}
              className={`flex h-9 items-center justify-center gap-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                mode === "register"
                  ? "bg-[#0066FF] text-white shadow-[0_6px_16px_-4px_rgba(0,102,255,0.55)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              Criar conta
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" ? (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="p-name" className="text-xs font-bold text-[var(--text-secondary)]">
                    Nome / Nickname
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                    <input
                      id="p-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ex.: Lucas"
                      required
                      className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] pr-4 pl-10 text-sm text-[var(--text-primary)] focus:border-[#0066FF] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3.5 py-2.5">
                  <span className="text-xs font-bold text-[var(--text-secondary)]">
                    Cor do avatar
                  </span>
                  <div className="flex items-center gap-1.5">
                    {AVATAR_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setAvatarColor(hex)}
                        aria-label={`Cor ${hex}`}
                        className={`flex h-6 w-6 items-center justify-center rounded-full text-white transition cursor-pointer ${
                          avatarColor === hex ? "scale-110 ring-2 ring-white" : "opacity-75"
                        }`}
                        style={{ backgroundColor: hex }}
                      >
                        {avatarColor === hex ? <Check className="h-3 w-3" /> : null}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : null}

            <div className="space-y-1.5">
              <label htmlFor="p-email" className="text-xs font-bold text-[var(--text-secondary)]">
                E-mail
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  id="p-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="voce@exemplo.com"
                  required
                  className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] pr-4 pl-10 text-sm text-[var(--text-primary)] focus:border-[#0066FF] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="p-pwd" className="text-xs font-bold text-[var(--text-secondary)]">
                Senha
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  id="p-pwd"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "login" ? "Sua senha" : "Mínimo 8 caracteres"}
                  required
                  className="h-11 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] pr-10 pl-10 text-sm text-[var(--text-primary)] focus:border-[#0066FF] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label="Mostrar senha"
                  className="absolute top-1/2 right-2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[var(--text-muted)] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error ? (
              <p
                role="alert"
                className="rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--status-danger-text)]"
              >
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="h-11 w-full rounded-full bg-[#0066FF] text-sm font-bold text-white shadow-[0_10px_24px_-8px_rgba(0,102,255,0.65)] transition hover:bg-[#1a75ff] disabled:opacity-50 cursor-pointer"
            >
              {submitting
                ? "Conectando..."
                : mode === "login"
                  ? "Entrar no Pulse"
                  : "Criar conta e entrar"}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
