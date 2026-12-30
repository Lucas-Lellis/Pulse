"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Calendar,
  Check,
  Clock,
  Gamepad2,
  HelpCircle,
  Loader2,
  Plus,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type { SquadEventDto } from "@/lib/types";

interface SquadEventsModalProps {
  open: boolean;
  onClose: () => void;
  serverId: string;
  serverName: string;
  myUserId: string;
}

export function SquadEventsModal({
  open,
  onClose,
  serverId,
  serverName,
  myUserId,
}: SquadEventsModalProps) {
  const [events, setEvents] = useState<SquadEventDto[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [gameTitle, setGameTitle] = useState("");
  const [startsAt, setStartsAt] = useState(() => {
    const d = new Date(Date.now() + 2 * 60 * 60 * 1000);
    d.setMinutes(0, 0, 0);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
  });

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/servers/${serverId}/events`, {
        cache: "no-store",
      });
      if (res.ok) {
        const d = (await res.json()) as { events?: SquadEventDto[] };
        setEvents(d.events ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [serverId]);

  useEffect(() => {
    if (open) void loadEvents();
  }, [open, loadEvents]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !startsAt) return;
    setCreating(true);
    try {
      const res = await fetch(`/api/servers/${serverId}/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          gameTitle: gameTitle.trim() || null,
          startsAt: new Date(startsAt).toISOString(),
        }),
      });
      if (res.ok) {
        setTitle("");
        setGameTitle("");
        await loadEvents();
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleRsvp(
    eventId: string,
    status: "going" | "maybe" | "declined"
  ) {
    await fetch(`/api/servers/${serverId}/events`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventId, status }),
    });
    await loadEvents();
  }

  async function handleDelete(eventId: string) {
    await fetch(
      `/api/servers/${serverId}/events?eventId=${encodeURIComponent(eventId)}`,
      { method: "DELETE" }
    );
    await loadEvents();
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Eventos do Squad"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="impact-card flex max-h-[86dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[var(--accent-text)]" />
            <h2 className="font-display text-base font-extrabold text-[var(--text-primary)]">
              Jogatinas &amp; Eventos · {serverName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Form Agendar Jogatina */}
          <form
            onSubmit={handleCreate}
            className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4"
          >
            <p className="text-xs font-extrabold text-[var(--text-primary)]">
              Agendar nova jogatina
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Ranked R6 da noite"
                maxLength={100}
                className="h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] px-3 text-xs text-[var(--text-primary)] focus:border-[#0066FF] focus:outline-none"
              />
              <input
                type="text"
                value={gameTitle}
                onChange={(e) => setGameTitle(e.target.value)}
                placeholder="Jogo (opcional)"
                maxLength={80}
                className="h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] px-3 text-xs text-[var(--text-primary)] focus:border-[#0066FF] focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                className="h-10 flex-1 rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] px-3 text-xs text-[var(--text-primary)] focus:border-[#0066FF] focus:outline-none"
              />
              <button
                type="submit"
                disabled={creating || !title.trim()}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#0066FF] px-4 text-xs font-bold text-white hover:bg-[#1a75ff] disabled:opacity-50 cursor-pointer"
              >
                {creating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                Agendar
              </button>
            </div>
          </form>

          {/* Lista de Eventos */}
          {loading ? (
            <p className="py-6 text-center text-xs text-[var(--text-muted)]">
              Carregando eventos...
            </p>
          ) : events.length === 0 ? (
            <p className="py-6 text-center text-xs text-[var(--text-muted)]">
              Nenhuma jogatina agendada ainda. Crie a primeira acima!
            </p>
          ) : (
            <div className="space-y-3">
              {events.map((ev) => (
                <div
                  key={ev.id}
                  className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-display text-sm font-extrabold text-[var(--text-primary)]">
                        {ev.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                        <span className="inline-flex items-center gap-1 font-mono-data font-bold text-[var(--accent-text)]">
                          <Clock className="h-3 w-3" />
                          {new Date(ev.startsAt).toLocaleString("pt-BR", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                        {ev.gameTitle ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 font-bold text-[var(--text-secondary)]">
                            <Gamepad2 className="h-3 w-3" />
                            {ev.gameTitle}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    {ev.creatorId === myUserId ? (
                      <button
                        type="button"
                        onClick={() => void handleDelete(ev.id)}
                        title="Cancelar evento"
                        className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[#F83A3A] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleRsvp(ev.id, "going")}
                        className={`inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-bold transition cursor-pointer ${
                          ev.myRsvp === "going"
                            ? "bg-[#22C55E] text-white"
                            : "border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:border-[#22C55E]"
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Vou ({ev.goingCount})
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRsvp(ev.id, "maybe")}
                        className={`inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-bold transition cursor-pointer ${
                          ev.myRsvp === "maybe"
                            ? "bg-amber-500 text-white"
                            : "border border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:border-amber-400"
                        }`}
                      >
                        <HelpCircle className="h-3.5 w-3.5" />
                        Talvez ({ev.maybeCount})
                      </button>
                    </div>
                    {ev.goingNames.length > 0 ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                        <Users className="h-3 w-3" />
                        {ev.goingNames.slice(0, 4).join(", ")}
                        {ev.goingNames.length > 4
                          ? ` +${ev.goingNames.length - 4}`
                          : ""}
                      </span>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
