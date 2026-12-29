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
      isHeartbeat?: boolean;
    };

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
      WHERE c.id = ${channelId}::uuid AND m.user_id = ${user.id}::uuid AND c.type = 'voice'
      LIMIT 1
    `;
    if (access.length === 0) {
      return NextResponse.json({ detail: "Acesso negado." }, { status: 403 });
    }

    // Se for heartbeat, verifica se o dono moveu, desconectou ou mutou o usuário
    if (body.isHeartbeat) {
      const currentRows = await sql`
        SELECT channel_id, server_muted
        FROM pulse_voice_participants
        WHERE user_id = ${user.id}::uuid
        LIMIT 1
      `;
      if (currentRows.length === 0) {
        return NextResponse.json(
          { disconnected: true, participants: [] },
          { status: 200 }
        );
      }
      const currentCh = currentRows[0].channel_id as string;
      if (currentCh !== channelId) {
        return NextResponse.json(
          { movedToChannelId: currentCh, participants: [] },
          { status: 200 }
        );
      }
      const isServerMuted = Boolean(currentRows[0].server_muted);
      await sql`
        UPDATE pulse_voice_participants
        SET muted = ${isServerMuted ? true : Boolean(body.muted)},
            deafened = ${Boolean(body.deafened)},
            screen_sharing = ${Boolean(body.screenSharing)},
            last_heartbeat = now()
        WHERE channel_id = ${channelId}::uuid AND user_id = ${user.id}::uuid
      `;
    } else {
      // Entrada explícita em um canal: remove de outros canais e limpa apenas sinais antigos enviados por este usuário
      await sql`
        DELETE FROM pulse_voice_participants
        WHERE user_id = ${user.id}::uuid AND channel_id <> ${channelId}::uuid
      `;
      await sql`
        DELETE FROM pulse_rtc_signals
        WHERE from_user_id = ${user.id}::uuid
          AND created_at < now() - interval '5 seconds'
      `;

      await sql`
        INSERT INTO pulse_voice_participants (channel_id, user_id, muted, server_muted, deafened, screen_sharing, last_heartbeat)
        VALUES (
          ${channelId}::uuid,
          ${user.id}::uuid,
          ${Boolean(body.muted)},
          false,
          ${Boolean(body.deafened)},
          ${Boolean(body.screenSharing)},
          now()
        )
        ON CONFLICT (channel_id, user_id)
        DO UPDATE SET
          muted = CASE WHEN pulse_voice_participants.server_muted THEN true ELSE EXCLUDED.muted END,
          deafened = EXCLUDED.deafened,
          screen_sharing = EXCLUDED.screen_sharing,
          last_heartbeat = now()
      `;
    }

    await sql`
      DELETE FROM pulse_voice_participants
      WHERE last_heartbeat < now() - interval '25 seconds'
    `;

    const peers = await sql`
      SELECT
        vp.channel_id,
        vp.user_id,
        vp.muted,
        vp.server_muted,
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

    const me = peers.find((p) => (p.user_id as string) === user.id);

    return NextResponse.json(
      {
        serverMuted: Boolean(me?.server_muted),
        participants: peers.map((v) => ({
          channelId: v.channel_id as string,
          userId: v.user_id as string,
          name: v.name as string,
          avatarColor: v.avatar_color as string,
          muted: Boolean(v.muted) || Boolean(v.server_muted),
          serverMuted: Boolean(v.server_muted),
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

export async function PATCH(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      serverId?: string;
      targetUserId?: string;
      action?: "move" | "mute" | "disconnect";
      targetChannelId?: string;
      serverMuted?: boolean;
    };

    const serverId = String(body.serverId ?? "").trim();
    const targetUserId = String(body.targetUserId ?? "").trim();
    const action = body.action;

    if (!serverId || !targetUserId || !action) {
      return NextResponse.json(
        { detail: "Parâmetros de moderação incompletos." },
        { status: 400 }
      );
    }

    const sql = getSql();
    const [srv] = await sql`
      SELECT owner_id FROM pulse_servers WHERE id = ${serverId}::uuid LIMIT 1
    `;
    if (!srv || (srv.owner_id as string) !== user.id) {
      return NextResponse.json(
        { detail: "Apenas o dono do squad pode moderar a sala de voz." },
        { status: 403 }
      );
    }

    if (action === "disconnect") {
      await sql`
        DELETE FROM pulse_voice_participants
        WHERE user_id = ${targetUserId}::uuid
          AND channel_id IN (SELECT id FROM pulse_channels WHERE server_id = ${serverId}::uuid)
      `;
      return NextResponse.json({ ok: true }, { status: 200 });
    }

    if (action === "mute") {
      const nextMute = Boolean(body.serverMuted);
      await sql`
        UPDATE pulse_voice_participants
        SET server_muted = ${nextMute},
            muted = CASE WHEN ${nextMute} THEN true ELSE false END
        WHERE user_id = ${targetUserId}::uuid
          AND channel_id IN (SELECT id FROM pulse_channels WHERE server_id = ${serverId}::uuid)
      `;
      return NextResponse.json({ ok: true, serverMuted: nextMute }, { status: 200 });
    }

    if (action === "move") {
      const targetChannelId = String(body.targetChannelId ?? "").trim();
      const [validCh] = await sql`
        SELECT id FROM pulse_channels
        WHERE id = ${targetChannelId}::uuid
          AND server_id = ${serverId}::uuid
          AND type = 'voice'
        LIMIT 1
      `;
      if (!validCh) {
        return NextResponse.json(
          { detail: "Canal de voz de destino inválido." },
          { status: 400 }
        );
      }
      await sql`
        UPDATE pulse_voice_participants
        SET channel_id = ${targetChannelId}::uuid, last_heartbeat = now()
        WHERE user_id = ${targetUserId}::uuid
          AND channel_id IN (SELECT id FROM pulse_channels WHERE server_id = ${serverId}::uuid)
      `;
      return NextResponse.json({ ok: true, targetChannelId }, { status: 200 });
    }

    return NextResponse.json({ detail: "Ação inválida." }, { status: 400 });
  } catch (err) {
    console.error("PATCH /api/voice error:", err);
    return NextResponse.json(
      { detail: "Não foi possível moderar o participante." },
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
  await sql`
    DELETE FROM pulse_rtc_signals
    WHERE from_user_id = ${user.id}::uuid OR to_user_id = ${user.id}::uuid
  `;
  return NextResponse.json({ ok: true }, { status: 200 });
}
