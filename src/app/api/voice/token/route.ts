import { NextResponse } from "next/server";
import { AccessToken } from "livekit-server-sdk";
import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  try {
    const body = (await req.json()) as { channelId?: string };
    const channelId = String(body.channelId ?? "").trim();
    if (!channelId) {
      return NextResponse.json(
        { detail: "channelId obrigatório." },
        { status: 400 }
      );
    }

    const sql = getSql();
    const access = await sql`
      SELECT 1
      FROM pulse_channels c
      INNER JOIN pulse_server_members m ON m.server_id = c.server_id
      WHERE c.id = ${channelId}::uuid
        AND m.user_id = ${user.id}::uuid
        AND c.type = 'voice'
      LIMIT 1
    `;
    if (access.length === 0) {
      return NextResponse.json({ detail: "Acesso negado." }, { status: 403 });
    }

    const livekitUrl = process.env.LIVEKIT_URL?.trim();
    const apiKey = process.env.LIVEKIT_API_KEY?.trim();
    const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();

    if (!livekitUrl || !apiKey || !apiSecret) {
      return NextResponse.json({ mode: "p2p" }, { status: 200 });
    }

    const at = new AccessToken(apiKey, apiSecret, {
      identity: user.id,
      name: user.name,
      ttl: "6h",
    });

    at.addGrant({
      room: `pulse-voice-${channelId}`,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });

    const token = await at.toJwt();

    return NextResponse.json(
      {
        mode: "sfu",
        url: livekitUrl,
        token,
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("POST /api/voice/token error:", err);
    return NextResponse.json({ mode: "p2p" }, { status: 200 });
  }
}
