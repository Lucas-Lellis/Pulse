import { NextResponse } from "next/server";
import { generateInviteCode, getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";
import { isValidImageUrl } from "@/lib/server/realtime";
import type { ServerRoleDto } from "@/lib/types";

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

  const [channels, members, voiceRows, roleRows, memberRoleRows] = await Promise.all([
    sql`
      SELECT
        c.id,
        c.server_id,
        c.name,
        c.topic,
        c.allowed_role_id,
        c.type,
        c.position,
        (SELECT MAX(m.created_at) FROM pulse_messages m WHERE m.channel_id = c.id) AS last_message_at
      FROM pulse_channels c
      WHERE c.server_id = ${serverId}::uuid
      ORDER BY c.type ASC, c.position ASC, c.created_at ASC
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
        u.steam_profile_url,
        u.steam_persona,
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
    sql`
      SELECT id, server_id, name, color, position
      FROM pulse_roles
      WHERE server_id = ${serverId}::uuid
      ORDER BY position DESC, created_at ASC
    `,
    sql`
      SELECT user_id, role_id
      FROM pulse_member_roles
      WHERE server_id = ${serverId}::uuid
    `,
  ]);

  const roles: ServerRoleDto[] = roleRows.map((r) => ({
    id: r.id as string,
    serverId: r.server_id as string,
    name: r.name as string,
    color: r.color as string,
    position: Number(r.position ?? 0),
  }));
  const roleById = new Map(roles.map((r) => [r.id, r]));
  const rolesByUser = new Map<string, ServerRoleDto[]>();
  for (const mr of memberRoleRows) {
    const r = roleById.get(mr.role_id as string);
    if (!r) continue;
    const uid = mr.user_id as string;
    const list = rolesByUser.get(uid) ?? [];
    list.push(r);
    rolesByUser.set(uid, list);
  }

  const myRoleIds = new Set(
    (rolesByUser.get(user.id) ?? []).map((r) => r.id)
  );
  const isServerOwner = membership[0].role === "owner";

  return NextResponse.json(
    {
      roles,
      channels: channels
        .filter((c) => {
          const reqRole = (c.allowed_role_id as string | null) ?? null;
          if (!reqRole || isServerOwner) return true;
          return myRoleIds.has(reqRole);
        })
        .map((c) => ({
          id: c.id as string,
          serverId: c.server_id as string,
          name: c.name as string,
          topic: (c.topic as string | null) ?? null,
          allowedRoleId: (c.allowed_role_id as string | null) ?? null,
          lastMessageAt: c.last_message_at ? String(c.last_message_at) : null,
          type: c.type as "text" | "voice",
          position: Number(c.position ?? 0),
        })),
      members: members.map((m) => {
        const status = (m.presence_status as string | null) ?? "online";
        const uid = m.id as string;
        return {
          id: uid,
          name: m.name as string,
          avatarColor: m.avatar_color as string,
          avatarUrl: (m.avatar_url as string | null) ?? null,
          bannerColor: (m.banner_color as string | null) ?? null,
          bio: (m.bio as string | null) ?? null,
          presenceStatus: status,
          steamProfileUrl: (m.steam_profile_url as string | null) ?? null,
          steamPersona: (m.steam_persona as string | null) ?? null,
          role: m.role as "owner" | "member",
          customRoles: rolesByUser.get(uid) ?? [],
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
    iconUrl?: string | null;
    regenerateInvite?: boolean;
    channelId?: string;
    channelName?: string;
    channelTopic?: string | null;
    allowedRoleId?: string | null;
  };

  // Renomear/atualizar tópico ou permissão de cargo de canal específico
  if (
    body.channelId &&
    (body.channelName !== undefined ||
      body.channelTopic !== undefined ||
      body.allowedRoleId !== undefined)
  ) {
    const chId = String(body.channelId).trim();
    const [existingCh] = await sql`
      SELECT id, name, topic, allowed_role_id, type FROM pulse_channels
      WHERE id = ${chId}::uuid AND server_id = ${serverId}::uuid
      LIMIT 1
    `;
    if (!existingCh) {
      return NextResponse.json({ detail: "Canal não encontrado." }, { status: 404 });
    }
    const rawName =
      body.channelName !== undefined
        ? String(body.channelName).trim()
        : (existingCh.name as string);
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
    const nextTopic =
      body.channelTopic !== undefined
        ? body.channelTopic && String(body.channelTopic).trim()
          ? String(body.channelTopic).trim().slice(0, 140)
          : null
        : ((existingCh.topic as string | null) ?? null);
    const nextAllowedRole =
      body.allowedRoleId !== undefined
        ? body.allowedRoleId && String(body.allowedRoleId).trim()
          ? String(body.allowedRoleId).trim()
          : null
        : ((existingCh.allowed_role_id as string | null) ?? null);
    const [updatedCh] = await sql`
      UPDATE pulse_channels
      SET name = ${cleanName}, topic = ${nextTopic}, allowed_role_id = ${nextAllowedRole}::uuid
      WHERE id = ${chId}::uuid AND server_id = ${serverId}::uuid
      RETURNING id, server_id, name, topic, allowed_role_id, type, position
    `;
    return NextResponse.json(
      {
        channel: {
          id: updatedCh.id as string,
          serverId: updatedCh.server_id as string,
          name: updatedCh.name as string,
          topic: (updatedCh.topic as string | null) ?? null,
          allowedRoleId: (updatedCh.allowed_role_id as string | null) ?? null,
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
  const nextIconUrl =
    body.iconUrl !== undefined
      ? body.iconUrl === null || body.iconUrl === ""
        ? null
        : isValidImageUrl(body.iconUrl)
          ? body.iconUrl.trim()
          : undefined
      : undefined;

  const [updated] =
    nextIconUrl !== undefined
      ? await sql`
          UPDATE pulse_servers
          SET name = ${nextName}, invite_code = ${nextCode}, icon_url = ${nextIconUrl}
          WHERE id = ${serverId}::uuid
          RETURNING id, name, icon_color, icon_url, invite_code, owner_id
        `
      : await sql`
          UPDATE pulse_servers
          SET name = ${nextName}, invite_code = ${nextCode}
          WHERE id = ${serverId}::uuid
          RETURNING id, name, icon_color, icon_url, invite_code, owner_id
        `;

  return NextResponse.json(
    {
      server: {
        id: updated.id as string,
        name: updated.name as string,
        iconColor: updated.icon_color as string,
        iconUrl: (updated.icon_url as string | null) ?? null,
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
