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
    const body = (await req.json()) as { inviteCode?: string };
    const code = String(body.inviteCode ?? "").trim().toUpperCase();
    if (code.length < 4) {
      return NextResponse.json(
        { detail: "Informe um código de convite válido." },
        { status: 400 }
      );
    }

    const sql = getSql();
    const servers = await sql`
      SELECT id, name, icon_color, invite_code, owner_id
      FROM pulse_servers
      WHERE invite_code = ${code}
      LIMIT 1
    `;

    if (servers.length === 0) {
      return NextResponse.json(
        { detail: "Servidor não encontrado para esse código de convite." },
        { status: 404 }
      );
    }

    const srv = servers[0];
    const serverId = srv.id as string;

    await sql`
      INSERT INTO pulse_server_members (server_id, user_id, role)
      VALUES (${serverId}::uuid, ${user.id}::uuid, 'member')
      ON CONFLICT (server_id, user_id) DO NOTHING
    `;

    const [{ cnt }] = await sql`
      SELECT count(*)::int AS cnt FROM pulse_server_members WHERE server_id = ${serverId}::uuid
    `;

    return NextResponse.json(
      {
        server: {
          id: serverId,
          name: srv.name as string,
          iconColor: srv.icon_color as string,
          inviteCode: srv.invite_code as string,
          ownerId: srv.owner_id as string,
          role: srv.owner_id === user.id ? "owner" : "member",
          memberCount: Number(cnt ?? 1),
        },
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("POST /api/servers/join error:", err);
    return NextResponse.json(
      { detail: "Não foi possível entrar no servidor." },
      { status: 500 }
    );
  }
}
