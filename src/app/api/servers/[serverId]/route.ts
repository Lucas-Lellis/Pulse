import { NextResponse } from "next/server";
import { generateInviteCode, getSessionUser } from "@/lib/server/auth";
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
        u.avatar_url,
        u.banner_color,
        u.bio,
        u.presence_status,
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
        vp.server_muted,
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
      members: members.map((m) => {
        const status = (m.presence_status as string | null) ?? "online";
        return {
          id: m.id as string,
          name: m.name as string,
          avatarColor: m.avatar_color as string,
          avatarUrl: (m.avatar_url as string | null) ?? null,
          bannerColor: (m.banner_color as string | null) ?? null,
          bio: (m.bio as string | null) ?? null,
          presenceStatus: status,
          role: m.role as "owner" | "member",
          currentGame: (m.current_game as string | null) ?? null,
          isOnline: status === "invisible" ? false : Boolean(m.is_online),
        };
      }),
      voiceParticipants: voiceRows.map((v) => ({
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

export async function PATCH(
  req: Request,
  context: { params: Promise<{ serverId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  const { serverId } = await context.params;
  const sql = getSql();

  const [srv] = await sql`
    SELECT id, name, icon_color, invite_code, owner_id
    FROM pulse_servers
    WHERE id = ${serverId}::uuid
    LIMIT 1
  `;
  if (!srv) {
    return NextResponse.json({ detail: "Squad não encontrado." }, { status: 404 });
  }
  if ((srv.owner_id as string) !== user.id) {
    return NextResponse.json(
      { detail: "Apenas o dono do squad pode editar configurações." },
      { status: 403 }
    );
  }

  const body = (await req.json()) as {
    name?: string;
    regenerateInvite?: boolean;
    channelId?: string;
    channelName?: string;
  };

  // Renomear canal específico
  if (body.channelId && body.channelName !== undefined) {
    const chId = String(body.channelId).trim();
    const [existingCh] = await sql`
      SELECT id, type FROM pulse_channels
      WHERE id = ${chId}::uuid AND server_id = ${serverId}::uuid
      LIMIT 1
    `;
    if (!existingCh) {
      return NextResponse.json({ detail: "Canal não encontrado." }, { status: 404 });
    }
    const rawName = String(body.channelName).trim();
    const cleanName =
      existingCh.type === "text"
        ? rawName
            .toLowerCase()
            .replace(/\s+/g, "-")
            .replace(/[^a-z0-9-_à-ú]/gi, "")
            .slice(0, 32)
        : rawName.slice(0, 32);
    if (cleanName.length < 2) {
      return NextResponse.json(
        { detail: "O nome do canal precisa ter pelo menos 2 caracteres." },
        { status: 400 }
      );
    }
    const [updatedCh] = await sql`
      UPDATE pulse_channels
      SET name = ${cleanName}
      WHERE id = ${chId}::uuid AND server_id = ${serverId}::uuid
      RETURNING id, server_id, name, type, position
    `;
    return NextResponse.json(
      {
        channel: {
          id: updatedCh.id as string,
          serverId: updatedCh.server_id as string,
          name: updatedCh.name as string,
          type: updatedCh.type as "text" | "voice",
          position: Number(updatedCh.position ?? 0),
        },
      },
      { status: 200 }
    );
  }

  const nextName =
    body.name !== undefined
      ? String(body.name).trim().slice(0, 40)
      : (srv.name as string);
  if (nextName.length < 2) {
    return NextResponse.json(
      { detail: "O nome precisa ter pelo menos 2 caracteres." },
      { status: 400 }
    );
  }
  const nextCode = body.regenerateInvite
    ? generateInviteCode()
    : (srv.invite_code as string);

  const [updated] = await sql`
    UPDATE pulse_servers
    SET name = ${nextName}, invite_code = ${nextCode}
    WHERE id = ${serverId}::uuid
    RETURNING id, name, icon_color, invite_code, owner_id
  `;

  return NextResponse.json(
    {
      server: {
        id: updated.id as string,
        name: updated.name as string,
        iconColor: updated.icon_color as string,
        inviteCode: updated.invite_code as string,
        ownerId: updated.owner_id as string,
        role: "owner" as const,
      },
    },
    { status: 200 }
  );
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ serverId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  const { serverId } = await context.params;
  const { searchParams } = new URL(req.url);
  const channelId = searchParams.get("channelId")?.trim();
  const memberId = searchParams.get("memberId")?.trim();
  const leave = searchParams.get("leave") === "1";

  const sql = getSql();
  const [srv] = await sql`
    SELECT id, owner_id FROM pulse_servers WHERE id = ${serverId}::uuid LIMIT 1
  `;
  if (!srv) {
    return NextResponse.json({ detail: "Squad não encontrado." }, { status: 404 });
  }
  const isOwner = (srv.owner_id as string) === user.id;

  // 1. Sair do squad (membro)
  if (leave) {
    if (isOwner) {
      return NextResponse.json(
        { detail: "Como dono, use 'Deletar squad' para encerrar o servidor." },
        { status: 400 }
      );
    }
    await sql`
      DELETE FROM pulse_server_members
      WHERE server_id = ${serverId}::uuid AND user_id = ${user.id}::uuid
    `;
    await sql`
      DELETE FROM pulse_voice_participants
      WHERE user_id = ${user.id}::uuid
        AND channel_id IN (SELECT id FROM pulse_channels WHERE server_id = ${serverId}::uuid)
    `;
    return NextResponse.json({ ok: true, left: true }, { status: 200 });
  }

  // A partir daqui, apenas o dono
  if (!isOwner) {
    return NextResponse.json(
      { detail: "Apenas o dono do squad pode executar esta ação." },
      { status: 403 }
    );
  }

  // 2. Excluir canal específico
  if (channelId) {
    await sql`
      DELETE FROM pulse_channels
      WHERE id = ${channelId}::uuid AND server_id = ${serverId}::uuid
    `;
    return NextResponse.json({ ok: true, deletedChannelId: channelId }, { status: 200 });
  }

  // 3. Expulsar membro
  if (memberId) {
    if (memberId === user.id) {
      return NextResponse.json(
        { detail: "Você não pode expulsar a si mesmo." },
        { status: 400 }
      );
    }
    await sql`
      DELETE FROM pulse_server_members
      WHERE server_id = ${serverId}::uuid AND user_id = ${memberId}::uuid
    `;
    await sql`
      DELETE FROM pulse_voice_participants
      WHERE user_id = ${memberId}::uuid
        AND channel_id IN (SELECT id FROM pulse_channels WHERE server_id = ${serverId}::uuid)
    `;
    return NextResponse.json({ ok: true, kickedUserId: memberId }, { status: 200 });
  }

  // 4. Deletar squad inteiro
  await sql`DELETE FROM pulse_servers WHERE id = ${serverId}::uuid`;
  return NextResponse.json({ ok: true, deletedServerId: serverId }, { status: 200 });
}

export async function PUT(
  req: Request,
  context: { params: Promise<{ serverId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  const { serverId } = await context.params;
  const sql = getSql();
  const [srv] = await sql`
    SELECT owner_id FROM pulse_servers WHERE id = ${serverId}::uuid LIMIT 1
  `;
  if (!srv || (srv.owner_id as string) !== user.id) {
    return NextResponse.json(
      { detail: "Apenas o dono do squad pode reordenar canais." },
      { status: 403 }
    );
  }

  const body = (await req.json()) as { orderedChannelIds?: string[] };
  const ids = Array.isArray(body.orderedChannelIds)
    ? body.orderedChannelIds.filter((id) => typeof id === "string" && id.trim())
    : [];

  for (let i = 0; i < ids.length; i++) {
    await sql`
      UPDATE pulse_channels
      SET position = ${i}
      WHERE id = ${ids[i]}::uuid AND server_id = ${serverId}::uuid
    `;
  }

  return NextResponse.json({ ok: true }, { status: 200 });
}
