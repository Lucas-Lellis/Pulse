import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ serverId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  const { serverId } = await context.params;
  const sql = getSql();

  const membership = await sql`
    SELECT role FROM pulse_server_members
    WHERE server_id = ${serverId}::uuid AND user_id = ${user.id}::uuid
    LIMIT 1
  `;
  if (membership.length === 0) {
    return NextResponse.json({ detail: "Acesso negado." }, { status: 403 });
  }

  // Remove participantes de voz inativos há mais de 25 segundos
  await sql`
    DELETE FROM pulse_voice_participants
    WHERE last_heartbeat < now() - interval '25 seconds'
  `;

  const [channels, members, voiceRows] = await Promise.all([
    sql`
      SELECT id, server_id, name, type, position
      FROM pulse_channels
      WHERE server_id = ${serverId}::uuid
      ORDER BY type ASC, position ASC, created_at ASC
    `,
    sql`
      SELECT
        u.id,
        u.name,
        u.avatar_color,
        u.current_game,
        (u.last_seen_at > now() - interval '2 minutes') AS is_online,
        m.role
      FROM pulse_server_members m
      INNER JOIN pulse_users u ON u.id = m.user_id
      WHERE m.server_id = ${serverId}::uuid
      ORDER BY is_online DESC, u.name ASC
    `,
    sql`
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
      INNER JOIN pulse_channels c ON c.id = vp.channel_id
      INNER JOIN pulse_users u ON u.id = vp.user_id
      WHERE c.server_id = ${serverId}::uuid
      ORDER BY u.name ASC
    `,
  ]);

  return NextResponse.json(
    {
      channels: channels.map((c) => ({
        id: c.id as string,
        serverId: c.server_id as string,
        name: c.name as string,
        type: c.type as "text" | "voice",
        position: Number(c.position ?? 0),
      })),
      members: members.map((m) => ({
        id: m.id as string,
        name: m.name as string,
        avatarColor: m.avatar_color as string,
        role: m.role as "owner" | "member",
        currentGame: (m.current_game as string | null) ?? null,
        isOnline: Boolean(m.is_online),
      })),
      voiceParticipants: voiceRows.map((v) => ({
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
}

export async function POST(
  req: Request,
  context: { params: Promise<{ serverId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  const { serverId } = await context.params;
  const sql = getSql();

  const membership = await sql`
    SELECT role FROM pulse_server_members
    WHERE server_id = ${serverId}::uuid AND user_id = ${user.id}::uuid
    LIMIT 1
  `;
  if (membership.length === 0) {
    return NextResponse.json({ detail: "Acesso negado." }, { status: 403 });
  }

  try {
    const body = (await req.json()) as { name?: string; type?: string };
    const type = body.type === "voice" ? "voice" : "text";
    const rawName = String(body.name ?? "").trim();
    const cleanName =
      type === "text"
        ? rawName
            .toLowerCase()
            .replace(/\s+/g, "-")
            .replace(/[^a-z0-9-_à-ú]/gi, "")
            .slice(0, 32)
        : rawName.slice(0, 32);

    if (cleanName.length < 2) {
      return NextResponse.json(
        { detail: "Informe um nome com pelo menos 2 caracteres." },
        { status: 400 }
      );
    }

    const [created] = await sql`
      INSERT INTO pulse_channels (server_id, name, type, position)
      VALUES (${serverId}::uuid, ${cleanName}, ${type}, 10)
      RETURNING id, server_id, name, type, position
    `;

    return NextResponse.json(
      {
        channel: {
          id: created.id as string,
          serverId: created.server_id as string,
          name: created.name as string,
          type: created.type as "text" | "voice",
          position: Number(created.position ?? 0),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/servers/[serverId] error:", err);
    return NextResponse.json(
      { detail: "Não foi possível criar o canal." },
      { status: 500 }
    );
  }
}
