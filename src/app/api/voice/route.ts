import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      channelId?: string;
      muted?: boolean;
      deafened?: boolean;
      screenSharing?: boolean;
    };

    const channelId = String(body.channelId ?? "").trim();
    if (!channelId) {
      return NextResponse.json(
        { detail: "channelId obrigatório." },
        { status: 400 }
      );
    }

    const sql = getSql();
    // Garante que o usuário pertence ao servidor deste canal
    const access = await sql`
      SELECT 1
      FROM pulse_channels c
      INNER JOIN pulse_server_members m ON m.server_id = c.server_id
      WHERE c.id = ${channelId}::uuid AND m.user_id = ${user.id}::uuid AND c.type = 'voice'
      LIMIT 1
    `;
    if (access.length === 0) {
      return NextResponse.json({ detail: "Acesso negado." }, { status: 403 });
    }

    // Remove o usuário de outros canais de voz antes de entrar neste
    await sql`
      DELETE FROM pulse_voice_participants
      WHERE user_id = ${user.id}::uuid AND channel_id <> ${channelId}::uuid
    `;

    await sql`
      INSERT INTO pulse_voice_participants (channel_id, user_id, muted, deafened, screen_sharing, last_heartbeat)
      VALUES (
        ${channelId}::uuid,
        ${user.id}::uuid,
        ${Boolean(body.muted)},
        ${Boolean(body.deafened)},
        ${Boolean(body.screenSharing)},
        now()
      )
      ON CONFLICT (channel_id, user_id)
      DO UPDATE SET
        muted = EXCLUDED.muted,
        deafened = EXCLUDED.deafened,
        screen_sharing = EXCLUDED.screen_sharing,
        last_heartbeat = now()
    `;

    // Limpa participantes desconectados há >25s
    await sql`
      DELETE FROM pulse_voice_participants
      WHERE last_heartbeat < now() - interval '25 seconds'
    `;

    const peers = await sql`
      SELECT
        vp.channel_id,
        vp.user_id,
        vp.muted,
        vp.deafened,
        vp.screen_sharing,
        u.name,
        u.avatar_color,
        u.current_game
      FROM pulse_voice_participants vp
      INNER JOIN pulse_users u ON u.id = vp.user_id
      WHERE vp.channel_id = ${channelId}::uuid
      ORDER BY u.name ASC
    `;

    return NextResponse.json(
      {
        participants: peers.map((v) => ({
          channelId: v.channel_id as string,
          userId: v.user_id as string,
          name: v.name as string,
          avatarColor: v.avatar_color as string,
          muted: Boolean(v.muted),
          deafened: Boolean(v.deafened),
          screenSharing: Boolean(v.screen_sharing),
          currentGame: (v.current_game as string | null) ?? null,
        })),
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("POST /api/voice error:", err);
    return NextResponse.json(
      { detail: "Não foi possível entrar no canal de voz." },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  const sql = getSql();
  await sql`
    DELETE FROM pulse_voice_participants WHERE user_id = ${user.id}::uuid
  `;
  return NextResponse.json({ ok: true }, { status: 200 });
}
