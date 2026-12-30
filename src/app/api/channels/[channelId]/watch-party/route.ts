import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";
import { publishTopic } from "@/lib/server/realtime";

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

  const videoId = extractYouTubeId(body.url);
  if (!videoId) {
    return NextResponse.json(
      { detail: "Informe um link válido do YouTube." },
      { status: 400 }
    );
  }

  const state = {
    videoId,
    playing: body.playing ?? true,
    startedBy: user.name,
    updatedAt: new Date().toISOString(),
  };

  publishTopic(`channel:${channelId}`, "watch_party", state);
  return NextResponse.json({ watchParty: state }, { status: 200 });
}
