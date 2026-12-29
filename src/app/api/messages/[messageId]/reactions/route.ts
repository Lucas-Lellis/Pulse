import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";

export const dynamic = "force-dynamic";

const ALLOWED_EMOJIS = new Set(["🔥", "🎮", "😂", "👍", "❤️", "⚡", "👀"]);

export async function POST(
  req: Request,
  context: { params: Promise<{ messageId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  const { messageId } = await context.params;
  const body = (await req.json()) as { emoji?: string };
  const emoji = String(body.emoji ?? "").trim();
  if (!ALLOWED_EMOJIS.has(emoji)) {
    return NextResponse.json({ detail: "Reação inválida." }, { status: 400 });
  }

  const sql = getSql();
  // Confirma acesso ao servidor da mensagem
  const access = await sql`
    SELECT 1
    FROM pulse_messages m
    INNER JOIN pulse_channels c ON c.id = m.channel_id
    INNER JOIN pulse_server_members sm ON sm.server_id = c.server_id
    WHERE m.id = ${messageId}::uuid AND sm.user_id = ${user.id}::uuid
    LIMIT 1
  `;
  if (access.length === 0) {
    return NextResponse.json({ detail: "Acesso negado." }, { status: 403 });
  }

  const existing = await sql`
    SELECT id FROM pulse_message_reactions
    WHERE message_id = ${messageId}::uuid
      AND user_id = ${user.id}::uuid
      AND emoji = ${emoji}
    LIMIT 1
  `;

  if (existing.length > 0) {
    await sql`
      DELETE FROM pulse_message_reactions
      WHERE id = ${existing[0].id as string}::uuid
    `;
  } else {
    await sql`
      INSERT INTO pulse_message_reactions (message_id, user_id, emoji)
      VALUES (${messageId}::uuid, ${user.id}::uuid, ${emoji})
      ON CONFLICT (message_id, user_id, emoji) DO NOTHING
    `;
  }

  const updated = await sql`
    SELECT
      emoji,
      COUNT(*)::int AS count,
      BOOL_OR(user_id = ${user.id}::uuid) AS reacted_by_me
    FROM pulse_message_reactions
    WHERE message_id = ${messageId}::uuid
    GROUP BY emoji
    ORDER BY MIN(created_at) ASC
  `;

  return NextResponse.json(
    {
      reactions: updated.map((r) => ({
        emoji: r.emoji as string,
        count: Number(r.count),
        reactedByMe: Boolean(r.reacted_by_me),
      })),
    },
    { status: 200 }
  );
}
