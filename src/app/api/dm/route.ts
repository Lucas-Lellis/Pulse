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
      t.id,
      t.created_at,
      u.id AS peer_id,
      u.name AS peer_name,
      u.avatar_color AS peer_color,
      u.current_game AS peer_game,
      (u.last_seen_at > now() - interval '90 seconds') AS peer_online,
      lm.content AS last_message,
      lm.image_url AS last_image_url,
      lm.created_at AS last_message_at
    FROM pulse_dm_threads t
    INNER JOIN pulse_users u
      ON u.id = CASE
        WHEN t.user_a_id = ${user.id}::uuid THEN t.user_b_id
        ELSE t.user_a_id
      END
    LEFT JOIN LATERAL (
      SELECT content, image_url, created_at
      FROM pulse_dm_messages
      WHERE thread_id = t.id
      ORDER BY created_at DESC
      LIMIT 1
    ) lm ON true
    WHERE t.user_a_id = ${user.id}::uuid OR t.user_b_id = ${user.id}::uuid
    ORDER BY COALESCE(lm.created_at, t.created_at) DESC
  `;

  return NextResponse.json(
    {
      threads: rows.map((r) => ({
        id: r.id as string,
        peerId: r.peer_id as string,
        peerName: r.peer_name as string,
        peerColor: r.peer_color as string,
        peerGame: (r.peer_game as string | null) ?? null,
        peerOnline: Boolean(r.peer_online),
        lastMessage:
          (r.last_message as string | null) ||
          (r.last_image_url ? "📷 Imagem" : null),
        lastMessageAt: r.last_message_at ? String(r.last_message_at) : null,
        createdAt: String(r.created_at),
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

  const body = (await req.json()) as { peerId?: string };
  const peerId = String(body.peerId ?? "").trim();
  if (!peerId || peerId === user.id) {
    return NextResponse.json({ detail: "Destinatário inválido." }, { status: 400 });
  }

  const [userA, userB] =
    user.id < peerId ? [user.id, peerId] : [peerId, user.id];

  const sql = getSql();
  const [peer] = await sql`
    SELECT id, name, avatar_color, current_game, (last_seen_at > now() - interval '90 seconds') AS is_online
    FROM pulse_users
    WHERE id = ${peerId}::uuid
    LIMIT 1
  `;
  if (!peer) {
    return NextResponse.json({ detail: "Usuário não encontrado." }, { status: 404 });
  }

  const existing = await sql`
    SELECT id, created_at
    FROM pulse_dm_threads
    WHERE user_a_id = ${userA}::uuid AND user_b_id = ${userB}::uuid
    LIMIT 1
  `;

  let thread = existing[0];
  if (!thread) {
    const [created] = await sql`
      INSERT INTO pulse_dm_threads (user_a_id, user_b_id)
      VALUES (${userA}::uuid, ${userB}::uuid)
      ON CONFLICT (user_a_id, user_b_id) DO UPDATE SET user_a_id = EXCLUDED.user_a_id
      RETURNING id, created_at
    `;
    thread = created;
  }

  return NextResponse.json(
    {
      thread: {
        id: thread.id as string,
        peerId: peer.id as string,
        peerName: peer.name as string,
        peerColor: peer.avatar_color as string,
        peerGame: (peer.current_game as string | null) ?? null,
        peerOnline: Boolean(peer.is_online),
        lastMessage: null,
        lastMessageAt: null,
        createdAt: String(thread.created_at),
      },
    },
    { status: 200 }
  );
}
