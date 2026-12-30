"use client";

import { useState } from "react";
import { FileText, Hash, Image as ImageIcon, Loader2, Search, X } from "lucide-react";

interface SearchResultItem {
  id: string;
  channelId: string;
  channelName: string;
  content: string;
  imageUrl: string | null;
  attachmentName: string | null;
  authorName: string;
  authorColor: string;
  createdAt: string;
}

interface ServerSearchModalProps {
  open: boolean;
  onClose: () => void;
  serverId: string;
  serverName: string;
  onJumpToChannel: (channelId: string) => void;
}

export function ServerSearchModal({
  open,
  onClose,
  serverId,
  serverName,
  onJumpToChannel,
}: ServerSearchModalProps) {
  const [q, setQ] = useState("");
  const [author, setAuthor] = useState("");
  const [hasMedia, setHasMedia] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [searched, setSearched] = useState(false);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!q.trim() && !author.trim() && !hasMedia) return;
    setLoading(true);
    setSearched(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (author.trim()) params.set("author", author.trim());
      if (hasMedia) params.set("hasMedia", "true");
      const res = await fetch(`/api/servers/${serverId}/search?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const d = (await res.json()) as { results?: SearchResultItem[] };
        setResults(d.results ?? []);
      }
    } finally {
      setLoading(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 px-4 pt-[10vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Busca Global do Servidor"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="impact-card flex max-h-[82dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-[var(--accent-text)]" />
            <h2 className="font-display text-sm font-extrabold text-[var(--text-primary)]">
              Busca Global · {serverName}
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

        <form
          onSubmit={handleSearch}
          className="space-y-2.5 border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-4"
        >
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              autoFocus
              placeholder="Buscar palavra ou frase..."
              className="h-10 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-card)] px-3 text-xs text-[var(--text-primary)] focus:border-[#0066FF] focus:outline-none"
            />
            <input
              type="text"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="Filtrar por autor (opcional)"
              className="h-10 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-card)] px-3 text-xs text-[var(--text-primary)] focus:border-[#0066FF] focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setHasMedia((v) => !v)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition cursor-pointer ${
                hasMedia
                  ? "border-[#0066FF] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                  : "border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-secondary)]"
              }`}
            >
              <ImageIcon className="h-3.5 w-3.5" />
              Somente com imagem / arquivo
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#0066FF] px-4 text-xs font-bold text-white hover:bg-[#1a75ff] cursor-pointer"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Search className="h-3.5 w-3.5" />
              )}
              Buscar
            </button>
          </div>
        </form>

        <div className="flex-1 overflow-y-auto p-4">
          {!searched ? (
            <p className="py-8 text-center text-xs text-[var(--text-muted)]">
              Pesquise mensagens em todos os canais de texto deste servidor.
            </p>
          ) : results.length === 0 ? (
            <p className="py-8 text-center text-xs text-[var(--text-muted)]">
              Nenhuma mensagem encontrada com esses filtros.
            </p>
          ) : (
            <div className="space-y-2">
              {results.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    onJumpToChannel(r.channelId);
                    onClose();
                  }}
                  className="w-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3 text-left transition hover:border-[#0066FF] cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 font-bold text-[var(--accent-text)]">
                      <Hash className="h-3 w-3" />
                      {r.channelName}
                    </span>
                    <span className="font-mono-data text-[10px] text-[var(--text-muted)]">
                      {r.authorName} ·{" "}
                      {new Date(r.createdAt).toLocaleDateString("pt-BR")}
                    </span>
                  </div>
                  {r.content ? (
                    <p className="mt-1 line-clamp-2 text-xs text-[var(--text-secondary)]">
                      {r.content}
                    </p>
                  ) : null}
                  {r.imageUrl ? (
                    <span className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-bold text-sky-400">
                      <ImageIcon className="h-3 w-3" />
                      Contém imagem
                    </span>
                  ) : null}
                  {r.attachmentName ? (
                    <span className="mt-1.5 ml-2 inline-flex items-center gap-1 text-[10px] font-bold text-amber-400">
                      <FileText className="h-3 w-3" />
                      {r.attachmentName}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
