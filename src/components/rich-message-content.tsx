"use client";

import { useState, type ReactNode } from "react";
import { ExternalLink, Play, Tv } from "lucide-react";

interface RichMessageContentProps {
  content: string;
  myName: string;
}

function SpoilerSpan({ text }: { text: string }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <button
      type="button"
      onClick={() => setRevealed((v) => !v)}
      title={revealed ? "Clique para ocultar spoiler" : "Clique para revelar spoiler"}
      className={`inline rounded px-1.5 py-0.5 text-sm transition cursor-pointer ${
        revealed
          ? "bg-[var(--surface-subtle)] text-[var(--text-primary)]"
          : "bg-zinc-800 text-transparent hover:bg-zinc-700 select-none"
      }`}
    >
      {text}
    </button>
  );
}

function doesTokenMentionUser(token: string, myName: string): boolean {
  const lower = token.toLowerCase();
  if (lower === "@everyone" || lower === "@todos") return true;
  const clean = myName.trim().toLowerCase();
  if (!clean) return false;
  const first = clean.split(/\s+/)[0];
  return lower === `@${clean}` || (first.length >= 2 && lower === `@${first}`);
}

interface ExtractedEmbed {
  kind: "youtube" | "steam" | "spotify" | "twitch";
  id: string;
  url: string;
  extra?: string;
}

function extractEmbeds(content: string): ExtractedEmbed[] {
  const urls = content.match(/https?:\/\/[^\s<>]+/gi) ?? [];
  const embeds: ExtractedEmbed[] = [];
  const seen = new Set<string>();

  for (const rawUrl of urls) {
    if (embeds.length >= 2) break;
    const url = rawUrl.replace(/[),.;!?]+$/, "");
    try {
      const u = new URL(url);
      const host = u.hostname.toLowerCase();

      // YouTube
      if (host.includes("youtube.com") || host.includes("youtu.be")) {
        let vid: string | null = null;
        if (host.includes("youtu.be")) {
          vid = u.pathname.replace(/^\//, "").slice(0, 11);
        } else {
          vid =
            u.searchParams.get("v")?.slice(0, 11) ??
            u.pathname.match(/\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})/)?.[1] ??
            null;
        }
        if (vid && /^[a-zA-Z0-9_-]{11}$/.test(vid) && !seen.has(`yt:${vid}`)) {
          seen.add(`yt:${vid}`);
          embeds.push({ kind: "youtube", id: vid, url });
        }
        continue;
      }

      // Steam Store
      if (host.includes("store.steampowered.com")) {
        const m = u.pathname.match(/\/app\/(\d+)(?:\/([^/]+))?/);
        if (m && !seen.has(`steam:${m[1]}`)) {
          seen.add(`steam:${m[1]}`);
          const prettyName = m[2]
            ? decodeURIComponent(m[2]).replace(/_/g, " ")
            : `Steam App #${m[1]}`;
          embeds.push({
            kind: "steam",
            id: m[1],
            url,
            extra: prettyName,
          });
        }
        continue;
      }

      // Spotify
      if (host === "open.spotify.com") {
        const m = u.pathname.match(/\/(track|album|playlist|episode)\/([a-zA-Z0-9]+)/);
        if (m && !seen.has(`sp:${m[1]}:${m[2]}`)) {
          seen.add(`sp:${m[1]}:${m[2]}`);
          embeds.push({
            kind: "spotify",
            id: `${m[1]}/${m[2]}`,
            url,
          });
        }
        continue;
      }

      // Twitch
      if (host === "www.twitch.tv" || host === "twitch.tv") {
        const channel = u.pathname.replace(/^\//, "").split("/")[0];
        if (channel && channel.length >= 2 && !seen.has(`tw:${channel}`)) {
          seen.add(`tw:${channel}`);
          embeds.push({ kind: "twitch", id: channel, url });
        }
      }
    } catch {
      // noop
    }
  }
  return embeds;
}

function renderInline(text: string, myName: string): ReactNode[] {
  const regex =
    /(\|\|[^|]+\|\||\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`\n]+`|https?:\/\/[^\s<>]+|@[\p{L}\p{N}_.-]+)/gu;
  const out: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      out.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];

    if (token.startsWith("||") && token.endsWith("||")) {
      out.push(<SpoilerSpan key={key++} text={token.slice(2, -2)} />);
    } else if (token.startsWith("**") && token.endsWith("**")) {
      out.push(
        <strong key={key++} className="font-bold text-[var(--text-primary)]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      out.push(
        <em key={key++} className="italic text-[var(--text-primary)]/90">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      out.push(
        <code
          key={key++}
          className="rounded-md border border-[var(--border-strong)] bg-[#0b0e14] px-1.5 py-0.5 font-mono-data text-xs text-[#7dd3fc]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("http://") || token.startsWith("https://")) {
      const cleanUrl = token.replace(/[),.;!?]+$/, "");
      const trailing = token.slice(cleanUrl.length);
      out.push(
        <span key={key++}>
          <a
            href={cleanUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#4d94ff] underline decoration-[#0066FF]/50 underline-offset-2 transition-colors hover:text-[#80b3ff] hover:decoration-[#80b3ff]"
          >
            {cleanUrl}
          </a>
          {trailing}
        </span>
      );
    } else if (token.startsWith("@")) {
      const isMe = doesTokenMentionUser(token, myName);
      out.push(
        <span
          key={key++}
          className={`rounded px-1 py-0.5 font-bold ${
            isMe
              ? "bg-amber-500/25 text-amber-300"
              : "bg-[#0066FF]/20 text-[#60a5fa]"
          }`}
        >
          {token}
        </span>
      );
    } else {
      out.push(token);
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    out.push(text.slice(lastIndex));
  }
  return out;
}

export function RichMessageContent({
  content,
  myName,
}: RichMessageContentProps) {
  const embeds = extractEmbeds(content);

  // Suporte a blocos de código ```...```
  const codeBlockParts = content.split(/(```[\s\S]*?```)/g);

  return (
    <div className="mt-0.5 space-y-2">
      <div className="text-sm leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap break-words">
        {codeBlockParts.map((chunk, idx) => {
          if (chunk.startsWith("```") && chunk.endsWith("```")) {
            const inner = chunk
              .slice(3, -3)
              .replace(/^[a-zA-Z0-9_-]+\n/, "")
              .trim();
            return (
              <pre
                key={idx}
                className="my-1.5 overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[#0b0e14] p-3 font-mono-data text-xs text-slate-200"
              >
                <code>{inner}</code>
              </pre>
            );
          }
          return <span key={idx}>{renderInline(chunk, myName)}</span>;
        })}
      </div>

      {embeds.length > 0 ? (
        <div className="flex flex-col gap-2">
          {embeds.map((em) => {
            if (em.kind === "youtube") {
              return (
                <div
                  key={`yt-${em.id}`}
                  className="max-w-md overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-black shadow-lg"
                >
                  <div className="aspect-video w-full">
                    <iframe
                      src={`https://www.youtube.com/embed/${em.id}`}
                      title="YouTube video"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="h-full w-full border-0"
                    />
                  </div>
                </div>
              );
            }

            if (em.kind === "steam") {
              return (
                <div
                  key={`steam-${em.id}`}
                  className="flex max-w-md overflow-hidden rounded-2xl border border-[#1b2838] bg-[#16202d] text-white shadow-lg"
                >
                  <img
                    src={`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${em.id}/header.jpg`}
                    alt={em.extra || "Steam"}
                    className="h-24 w-44 shrink-0 object-cover"
                  />
                  <div className="flex min-w-0 flex-1 flex-col justify-between p-3">
                    <div>
                      <p className="text-xs font-extrabold tracking-wider text-sky-300 uppercase">
                        Steam Store
                      </p>
                      <p className="truncate font-display text-sm font-extrabold">
                        {em.extra}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href={`steam://rungameid/${em.id}`}
                        className="inline-flex h-7 items-center gap-1 rounded-full bg-[#0066FF] px-3 text-xs font-bold text-white hover:bg-[#1a75ff]"
                      >
                        <Play className="h-3 w-3 fill-current" />
                        Jogar
                      </a>
                      <a
                        href={em.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-7 items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 text-xs font-bold text-white hover:bg-white/20"
                      >
                        Loja
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                </div>
              );
            }

            if (em.kind === "spotify") {
              return (
                <div
                  key={`sp-${em.id}`}
                  className="max-w-md overflow-hidden rounded-2xl border border-[var(--border-subtle)]"
                >
                  <iframe
                    src={`https://open.spotify.com/embed/${em.id}?theme=0`}
                    title="Spotify"
                    height={80}
                    allow="encrypted-media"
                    className="w-full border-0"
                  />
                </div>
              );
            }

            return (
              <a
                key={`tw-${em.id}`}
                href={em.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex max-w-sm items-center gap-3 rounded-2xl border border-purple-500/35 bg-purple-950/35 px-4 py-3 text-white transition hover:border-purple-400"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-purple-600">
                  <Tv className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-extrabold tracking-wider text-purple-300 uppercase">
                    Twitch Live
                  </p>
                  <p className="truncate text-sm font-bold">{em.id}</p>
                </div>
                <ExternalLink className="h-4 w-4 shrink-0 text-purple-300" />
              </a>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
