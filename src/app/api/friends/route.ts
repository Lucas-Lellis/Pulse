import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  const sql = getSql();
  const rows = await sql`
    SELECT
      f.id AS friendship_id,
      f.requester_id,
      f.addressee_id,
      f.status,
      f.created_at,
      u.id AS peer_id,
      u.name AS peer_name,
      u.email AS peer_email,
      u.avatar_color AS peer_color,
      u.current_game AS peer_game,
      (u.last_seen_at > now() - interval '90 seconds') AS peer_online
    FROM pulse_friendships f
    INNER JOIN pulse_users u
      ON u.id = CASE
        WHEN f.requester_id = ${user.id}::uuid THEN f.addressee_id
        ELSE f.requester_id
      END
    WHERE f.requester_id = ${user.id}::uuid OR f.addressee_id = ${user.id}::uuid
    ORDER BY f.created_at DESC
  `;

  return NextResponse.json(
    {
      friends: rows.map((r) => {
        const isIncoming =
          r.status === "pending" && r.addressee_id === user.id;
        const status =
          r.status === "accepted"
            ? "accepted"
            : isIncoming
              ? "pending_incoming"
              : "pending_outgoing";
        return {
          friendshipId: r.friendship_id as string,
          userId: r.peer_id as string,
          name: r.peer_name as string,
          email: r.peer_email as string,
          avatarColor: r.peer_color as string,
          currentGame: (r.peer_game as string | null) ?? null,
          isOnline: Boolean(r.peer_online),
          status,
          createdAt: String(r.created_at),
        };
      }),
    },
    { status: 200 }
  );
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  const body = (await req.json()) as { identifier?: string; userId?: string };
  const identifier = String(body.identifier ?? "").trim();
  const targetUserId = String(body.userId ?? "").trim();

  if (!identifier && !targetUserId) {
    return NextResponse.json(
      { detail: "Informe o nome ou e-mail do amigo." },
      { status: 400 }
    );
  }

  const sql = getSql();
  const targetRows = targetUserId
    ? await sql`
        SELECT id, name, email, avatar_color, current_game
        FROM pulse_users
        WHERE id = ${targetUserId}::uuid
        LIMIT 1
      `
    : await sql`
        SELECT id, name, email, avatar_color, current_game
        FROM pulse_users
        WHERE LOWER(email) = LOWER(${identifier}) OR LOWER(name) = LOWER(${identifier})
        LIMIT 1
      `;

  const target = targetRows[0];
  if (!target) {
    return NextResponse.json(
      { detail: "Usuário não encontrado no Pulse." },
      { status: 404 }
    );
  }

  if (target.id === user.id) {
    return NextResponse.json(
      { detail: "Você não pode adicionar a si mesmo." },
      { status: 400 }
    );
  }

  const existing = await sql`
    SELECT id, requester_id, addressee_id, status
    FROM pulse_friendships
    WHERE (requester_id = ${user.id}::uuid AND addressee_id = ${target.id}::uuid)
       OR (requester_id = ${target.id}::uuid AND addressee_id = ${user.id}::uuid)
    LIMIT 1
  `;

  if (existing.length > 0) {
    const row = existing[0];
    if (row.status === "accepted") {
      return NextResponse.json(
        { detail: "Vocês já são amigos!" },
        { status: 409 }
      );
    }
    // Se a outra pessoa já tinha enviado pedido, aceita automaticamente!
    if (row.requester_id === target.id) {
      await sql`
        UPDATE pulse_friendships SET status = 'accepted' WHERE id = ${row.id}::uuid
      `;
      return NextResponse.json(
        { ok: true, status: "accepted", message: `Agora você e ${target.name} são amigos!` },
        { status: 200 }
      );
    }
    return NextResponse.json(
      { detail: "Pedido de amizade já enviado." },
      { status: 409 }
    );
  }

  await sql`
    INSERT INTO pulse_friendships (requester_id, addressee_id, status)
    VALUES (${user.id}::uuid, ${target.id}::uuid, 'pending')
  `;

  return NextResponse.json(
    { ok: true, status: "pending_outgoing", message: `Pedido enviado para ${target.name}!` },
    { status: 201 }
  );
}

export async function PATCH(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  const body = (await req.json()) as { friendshipId?: string };
  const friendshipId = String(body.friendshipId ?? "").trim();
  if (!friendshipId) {
    return NextResponse.json({ detail: "friendshipId obrigatório." }, { status: 400 });
  }

  const sql = getSql();
  const [updated] = await sql`
    UPDATE pulse_friendships
    SET status = 'accepted'
    WHERE id = ${friendshipId}::uuid
      AND addressee_id = ${user.id}::uuid
      AND status = 'pending'
    RETURNING id
  `;

  if (!updated) {
    return NextResponse.json(
      { detail: "Pedido não encontrado." },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true }, { status: 200 });
}

export async function DELETE(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const friendshipId = searchParams.get("friendshipId")?.trim();
  if (!friendshipId) {
    return NextResponse.json({ detail: "friendshipId obrigatório." }, { status: 400 });
  }

  const sql = getSql();
  await sql`
    DELETE FROM pulse_friendships
    WHERE id = ${friendshipId}::uuid
      AND (requester_id = ${user.id}::uuid OR addressee_id = ${user.id}::uuid)
  `;

  return NextResponse.json({ ok: true }, { status: 200 });
}
