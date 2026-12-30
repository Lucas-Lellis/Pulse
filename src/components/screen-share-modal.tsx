"use client";

import { useState } from "react";
import { Monitor, Volume2, VolumeX, X, Zap } from "lucide-react";
import type { ScreenShareOptions } from "@/lib/webrtc-room";

interface ScreenShareModalProps {
  open: boolean;
  onClose: () => void;
  onStart: (opts: ScreenShareOptions) => void;
}

export function ScreenShareModal({
  open,
  onClose,
  onStart,
}: ScreenShareModalProps) {
  const [resolution, setResolution] = useState<"720p" | "1080p">("1080p");
  const [fps, setFps] = useState<30 | 60>(60);
  const [withAudio, setWithAudio] = useState(true);

  if (!open) return null;

  const bitrateLabel =
    resolution === "1080p"
      ? fps === 60
        ? "4.5 Mbps · H264 Hardware · 60 FPS cravados"
        : "3.0 Mbps · Full HD nítido e econômico"
      : fps === 60
      ? "2.8 Mbps · H264 60 FPS super fluido e econômico"
      : "1.8 Mbps · Ultra leve";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="golive-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="impact-card w-full max-w-md overflow-hidden p-6">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
              <Monitor className="h-5 w-5" />
            </span>
            <div>
              <h2
                id="golive-title"
                className="font-display text-lg font-extrabold text-[var(--text-primary)]"
              >
                Transmitir Tela / Jogo
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Escolha a qualidade antes de abrir a transmissão.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4">
          {/* Resolução */}
          <div className="space-y-2">
            <label className="text-xs font-bold tracking-wider text-[var(--text-muted)] uppercase">
              Resolução
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: "720p", title: "720p HD", sub: "1280 × 720" },
                  { id: "1080p", title: "1080p Full HD", sub: "1920 × 1080" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setResolution(opt.id)}
                  className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                    resolution === opt.id
                      ? "border-[#0066FF] bg-[var(--accent-soft)] text-[var(--text-primary)]"
                      : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <span className="font-display text-sm font-extrabold">
                    {opt.title}
                  </span>
                  <span className="font-mono-data text-[10px] text-[var(--text-muted)]">
                    {opt.sub}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* FPS */}
          <div className="space-y-2">
            <label className="text-xs font-bold tracking-wider text-[var(--text-muted)] uppercase">
              Taxa de Quadros (FPS)
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 30 as const, title: "30 FPS", sub: "Desktop / leve" },
                  { id: 60 as const, title: "60 FPS", sub: "Gameplay fluido" },
                ]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFps(opt.id)}
                  className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                    fps === opt.id
                      ? "border-[#0066FF] bg-[var(--accent-soft)] text-[var(--text-primary)]"
                      : "border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <span className="font-display text-sm font-extrabold">
                    {opt.title}
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {opt.sub}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Áudio da tela */}
          <button
            type="button"
            onClick={() => setWithAudio((prev) => !prev)}
            className="flex w-full items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-4 py-3 text-left transition hover:border-[var(--border-strong)] cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              {withAudio ? (
                <Volume2 className="h-4 w-4 text-[var(--accent-text)]" />
              ) : (
                <VolumeX className="h-4 w-4 text-[var(--text-muted)]" />
              )}
              <div>
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  Capturar áudio do jogo / janela
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Áudio limpo sem cancelamento de eco na transmissão
                </p>
              </div>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                withAudio
                  ? "bg-[var(--status-success-soft)] text-[var(--status-success-text)]"
                  : "bg-[var(--surface-card)] text-[var(--text-muted)]"
              }`}
            >
              {withAudio ? "SIM" : "NÃO"}
            </span>
          </button>

          {/* Resumo técnico */}
          <div className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3.5 py-2 text-[11px] font-semibold text-[var(--text-secondary)]">
            <Zap className="h-3.5 w-3.5 shrink-0 text-[#4d94ff]" />
            <span className="font-mono-data">{bitrateLabel}</span>
          </div>

          <button
            type="button"
            onClick={() => {
              onStart({ resolution, fps, withAudio });
              onClose();
            }}
            className="h-11 w-full rounded-full bg-[#0066FF] text-xs font-extrabold text-white shadow-[0_10px_24px_-6px_rgba(0,102,255,0.65)] transition hover:bg-[#1a75ff] cursor-pointer"
          >
            Iniciar Transmissão ({resolution} · {fps} FPS)
          </button>
        </div>
      </div>
    </div>
  );
}
