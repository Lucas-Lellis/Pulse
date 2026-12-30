import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";

export const dynamic = "force-dynamic";

const HEX = /^#[0-9a-fA-F]{6}$/;

async function getMemberRole(serverId: string, userId: string) {
  const sql = getSql();
  const rows = await sql`
    SELECT role FROM pulse_server_members
    WHERE server_id = ${serverId}::uuid AND user_id = ${userId}::uuid
    LIMIT 1
  `;
  return (rows[0]?.role as string | undefined) ?? null;
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ serverId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }
  const { serverId } = await context.params;
  if (!(await getMemberRole(serverId, user.id))) {
    return NextResponse.json({ detail: "Acesso negado." }, { status: 403 });
  }

  const sql = getSql();
  const rows = await sql`
    SELECT id, server_id, name, color, position
    FROM pulse_roles
    WHERE server_id = ${serverId}::uuid
    ORDER BY position DESC, created_at ASC
  `;
  return NextResponse.json(
    {
      roles: rows.map((r) => ({
        id: r.id as string,
        serverId: r.server_id as string,
        name: r.name as string,
        color: r.color as string,
        position: Number(r.position ?? 0),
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
  const role = await getMemberRole(serverId, user.id);
  if (role !== "owner") {
    return NextResponse.json(
      { detail: "Apenas o dono do squad pode criar cargos." },
      { status: 403 }
    );
  }

  const body = (await req.json()) as { name?: string; color?: string };
  const name = String(body.name ?? "").trim().slice(0, 32);
  const color =
    body.color && HEX.test(String(body.color).trim())
      ? String(body.color).trim()
      : "#0066FF";

  if (name.length < 2) {
    return NextResponse.json(
      { detail: "Nome do cargo muito curto." },
      { status: 400 }
    );
  }

  const sql = getSql();
  const [created] = await sql`
    INSERT INTO pulse_roles (server_id, name, color)
    VALUES (${serverId}::uuid, ${name}, ${color})
    RETURNING id, server_id, name, color, position
  `;

  return NextResponse.json(
    {
      role: {
        id: created.id as string,
        serverId: created.server_id as string,
        name: created.name as string,
        color: created.color as string,
        position: Number(created.position ?? 0),
      },
    },
    { status: 201 }
  );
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
  const myRole = await getMemberRole(serverId, user.id);
  if (myRole !== "owner") {
    return NextResponse.json(
      { detail: "Apenas o dono pode gerenciar cargos." },
      { status: 403 }
    );
  }

  const body = (await req.json()) as {
    targetUserId?: string;
    roleId?: string;
    assigned?: boolean;
  };
  const targetUserId = String(body.targetUserId ?? "").trim();
  const roleId = String(body.roleId ?? "").trim();
  if (!targetUserId || !roleId) {
    return NextResponse.json(
      { detail: "targetUserId e roleId obrigatórios." },
      { status: 400 }
    );
  }

  const sql = getSql();
  if (body.assigned) {
    await sql`
      INSERT INTO pulse_member_roles (server_id, user_id, role_id)
      VALUES (${serverId}::uuid, ${targetUserId}::uuid, ${roleId}::uuid)
      ON CONFLICT DO NOTHING
    `;
  } else {
    await sql`
      DELETE FROM pulse_member_roles
      WHERE server_id = ${serverId}::uuid
        AND user_id = ${targetUserId}::uuid
        AND role_id = ${roleId}::uuid
    `;
  }
  return NextResponse.json({ ok: true }, { status: 200 });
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
  const myRole = await getMemberRole(serverId, user.id);
  if (myRole !== "owner") {
    return NextResponse.json({ detail: "Acesso negado." }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const roleId = searchParams.get("roleId")?.trim();
  if (!roleId) {
    return NextResponse.json({ detail: "roleId obrigatório." }, { status: 400 });
  }

  const sql = getSql();
  await sql`
    DELETE FROM pulse_roles
    WHERE id = ${roleId}::uuid AND server_id = ${serverId}::uuid
  `;
  return NextResponse.json({ ok: true }, { status: 200 });
}
