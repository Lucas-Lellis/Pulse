import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";
import { isValidImageUrl, publishTopic } from "@/lib/server/realtime";

export const dynamic = "force-dynamic";

async function assertThreadAccess(
  threadId: string,
  userId: string
): Promise<boolean> {
  const sql = getSql();
  const rows = await sql`
    SELECT 1
    FROM pulse_dm_threads
    WHERE id = ${threadId}::uuid
      AND (user_a_id = ${userId}::uuid OR user_b_id = ${userId}::uuid)
    LIMIT 1
  `;
  return rows.length > 0;
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ threadId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }
  const { threadId } = await context.params;
  if (!(await assertThreadAccess(threadId, user.id))) {
    return NextResponse.json({ detail: "Acesso negado." }, { status: 403 });
  }

  const sql = getSql();
  const rows = await sql`
    SELECT
      m.id,
      m.thread_id,
      m.sender_id,
      m.content,
      m.image_url,
      m.created_at,
      u.name AS sender_name,
      u.avatar_color AS sender_color
    FROM pulse_dm_messages m
    INNER JOIN pulse_users u ON u.id = m.sender_id
    WHERE m.thread_id = ${threadId}::uuid
    ORDER BY m.created_at DESC
    LIMIT 60
  `;

  return NextResponse.json(
    {
      messages: rows.reverse().map((r) => ({
        id: r.id as string,
        threadId: r.thread_id as string,
        senderId: r.sender_id as string,
        senderName: r.sender_name as string,
        senderColor: r.sender_color as string,
        content: r.content as string,
        imageUrl: (r.image_url as string | null) ?? null,
        createdAt: String(r.created_at),
      })),
    },
    { status: 200 }
  );
}

export async function POST(
  req: Request,
  context: { params: Promise<{ threadId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }
  const { threadId } = await context.params;
  if (!(await assertThreadAccess(threadId, user.id))) {
    return NextResponse.json({ detail: "Acesso negado." }, { status: 403 });
  }

  const body = (await req.json()) as {
    content?: string;
    imageUrl?: string | null;
  };
  const content = String(body.content ?? "").trim().slice(0, 1500);
  const imageUrl = isValidImageUrl(body.imageUrl) ? body.imageUrl.trim() : null;

  if (!content && !imageUrl) {
    return NextResponse.json(
      { detail: "Digite uma mensagem ou anexe uma imagem." },
      { status: 400 }
    );
  }

  const sql = getSql();
  const [created] = await sql`
    INSERT INTO pulse_dm_messages (thread_id, sender_id, content, image_url)
    VALUES (${threadId}::uuid, ${user.id}::uuid, ${content}, ${imageUrl})
    RETURNING id, thread_id, sender_id, content, image_url, created_at
  `;

  const msgDto = {
    id: created.id as string,
    threadId: created.thread_id as string,
    senderId: created.sender_id as string,
    senderName: user.name,
    senderColor: user.avatarColor,
    content: created.content as string,
    imageUrl: (created.image_url as string | null) ?? null,
    createdAt: String(created.created_at),
  };

  publishTopic(`dm:${threadId}`, "dm_message", msgDto);

  return NextResponse.json({ message: msgDto }, { status: 201 });
}
