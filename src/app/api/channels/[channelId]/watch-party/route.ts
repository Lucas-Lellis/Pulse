import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";
import { publishTopic } from "@/lib/server/realtime";
import type { WatchPartyState } from "@/lib/types";

export const dynamic = "force-dynamic";

function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const u = new URL(trimmed);
    if (u.hostname.includes("youtu.be")) {
      return u.pathname.replace(/^\//, "").slice(0, 11) || null;
    }
    if (u.hostname.includes("youtube.com")) {
      const v = u.searchParams.get("v");
      if (v) return v.slice(0, 11);
      const shorts = u.pathname.match(/\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})/);
      if (shorts) return shorts[1];
    }
  } catch {
    return null;
  }
  return null;
}

function parseWatchPartyLink(
  rawInput: string,
  hostHeader: string
): Pick<WatchPartyState, "provider" | "embedUrl" | "rawUrl" | "videoId" | "title"> | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // 1) YouTube (ID direto ou URL)
  const ytId = extractYouTubeId(trimmed);
  if (ytId) {
    return {
      provider: "youtube",
      videoId: ytId,
      embedUrl: `https://www.youtube.com/embed/${ytId}?autoplay=1`,
      rawUrl: trimmed.startsWith("http") ? trimmed : `https://www.youtube.com/watch?v=${ytId}`,
      title: "YouTube",
    };
  }

  // Garante protocolo https:// se o usuário colou sem protocolo
  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let u: URL;
  try {
    u = new URL(normalized);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  } catch {
    return null;
  }

  const host = u.hostname.toLowerCase();

  // 2) Twitch
  if (host.includes("twitch.tv")) {
    const parentHost = (hostHeader.split(":")[0] || "localhost").trim();
    const channel = u.pathname.replace(/^\//, "").split("/")[0];
    if (channel && channel !== "videos") {
      return {
        provider: "twitch",
        embedUrl: `https://player.twitch.tv/?channel=${encodeURIComponent(channel)}&parent=${encodeURIComponent(parentHost)}`,
        rawUrl: u.toString(),
        title: `Twitch · ${channel}`,
      };
    }
  }

  // 3) Vimeo
  if (host.includes("vimeo.com")) {
    const match = u.pathname.match(/\/(\d+)/);
    if (match) {
      return {
        provider: "vimeo",
        embedUrl: `https://player.vimeo.com/video/${match[1]}?autoplay=1`,
        rawUrl: u.toString(),
        title: "Vimeo",
      };
    }
  }

  // 4) Vídeo direto (.mp4 / .webm / .ogg)
  if (/\.(mp4|webm|ogg)(\?.*)?$/i.test(u.pathname)) {
    return {
      provider: "video",
      embedUrl: u.toString(),
      rawUrl: u.toString(),
      title: u.pathname.split("/").pop() || "Vídeo direto",
    };
  }

  // 5) Qualquer outro link/embed https
  return {
    provider: "iframe",
    embedUrl: u.toString(),
    rawUrl: u.toString(),
    title: host.replace(/^www\./, ""),
  };
}

export async function POST(
  req: Request,
  context: { params: Promise<{ channelId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }
  const { channelId } = await context.params;
  const sql = getSql();
  const access = await sql`
    SELECT 1
    FROM pulse_channels c
    INNER JOIN pulse_server_members m ON m.server_id = c.server_id
    WHERE c.id = ${channelId}::uuid AND m.user_id = ${user.id}::uuid
    LIMIT 1
  `;
  if (access.length === 0) {
    return NextResponse.json({ detail: "Acesso negado." }, { status: 403 });
  }

  const body = (await req.json()) as {
    url?: string | null;
    playing?: boolean;
  };

  if (!body.url) {
    publishTopic(`channel:${channelId}`, "watch_party", null);
    return NextResponse.json({ watchParty: null }, { status: 200 });
  }

  const hostHeader = req.headers.get("host") || "pulse-kappa-kohl.vercel.app";
  const parsed = parseWatchPartyLink(body.url, hostHeader);
  if (!parsed) {
    return NextResponse.json(
      { detail: "Informe um link válido (YouTube, Twitch, Vimeo, MP4 ou URL https://)." },
      { status: 400 }
    );
  }

  const state: WatchPartyState = {
    ...parsed,
    playing: body.playing ?? true,
    startedBy: user.name,
    updatedAt: new Date().toISOString(),
  };

  publishTopic(`channel:${channelId}`, "watch_party", state);
  return NextResponse.json({ watchParty: state }, { status: 200 });
}
