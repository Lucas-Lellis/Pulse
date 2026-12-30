import { NextResponse } from "next/server";
import { generateInviteCode, getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";

export const dynamic = "force-dynamic";

const HEX = /^#[0-9a-fA-F]{6}$/;

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  const sql = getSql();
  const rows = await sql`
    SELECT
      s.id,
      s.name,
      s.icon_color,
      s.icon_url,
      s.invite_code,
      s.owner_id,
      m.role,
      (SELECT count(*)::int FROM pulse_server_members sm WHERE sm.server_id = s.id) AS member_count
    FROM pulse_servers s
    INNER JOIN pulse_server_members m ON m.server_id = s.id
    WHERE m.user_id = ${user.id}::uuid
    ORDER BY s.created_at ASC
  `;

  return NextResponse.json(
    {
      servers: rows.map((r) => ({
        id: r.id as string,
        name: r.name as string,
        iconColor: r.icon_color as string,
        iconUrl: (r.icon_url as string | null) ?? null,
        inviteCode: r.invite_code as string,
        ownerId: r.owner_id as string,
        role: r.role as "owner" | "member",
        memberCount: Number(r.member_count ?? 1),
      })),
    },
    { status: 200 }
  );
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  try {
    const body = (await req.json()) as { name?: string; iconColor?: string };
    const name = String(body.name ?? "").trim();
    const rawColor = String(body.iconColor ?? "").trim();
    const iconColor = HEX.test(rawColor) ? rawColor : "#0066FF";

    if (name.length < 2 || name.length > 40) {
      return NextResponse.json(
        { detail: "Nome do servidor deve ter entre 2 e 40 caracteres." },
        { status: 400 }
      );
    }

    const sql = getSql();
    const [srv] = await sql`
      INSERT INTO pulse_servers (name, icon_color, invite_code, owner_id)
      VALUES (${name}, ${iconColor}, ${generateInviteCode()}, ${user.id}::uuid)
      RETURNING id, name, icon_color, invite_code, owner_id
    `;

    const serverId = srv.id as string;

    await sql`
      INSERT INTO pulse_server_members (server_id, user_id, role)
      VALUES (${serverId}::uuid, ${user.id}::uuid, 'owner')
    `;

    await sql`
      INSERT INTO pulse_channels (server_id, name, type, position)
      VALUES
        (${serverId}::uuid, 'geral', 'text', 0),
        (${serverId}::uuid, 'Lobby', 'voice', 1)
    `;

    return NextResponse.json(
      {
        server: {
          id: serverId,
          name: srv.name as string,
          iconColor: srv.icon_color as string,
          inviteCode: srv.invite_code as string,
          ownerId: srv.owner_id as string,
          role: "owner",
          memberCount: 1,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/servers error:", err);
    return NextResponse.json(
      { detail: "Não foi possível criar o servidor." },
      { status: 500 }
    );
  }
}
