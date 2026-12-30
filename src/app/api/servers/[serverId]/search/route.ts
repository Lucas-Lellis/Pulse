import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";

export const dynamic = "force-dynamic";

export async function GET(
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

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim();
  const author = (searchParams.get("author") ?? "").trim();
  const hasMedia = searchParams.get("hasMedia") === "true";

  if (!q && !author && !hasMedia) {
    return NextResponse.json({ results: [] }, { status: 200 });
  }

  const pattern = q ? `%${q}%` : "%";
  const authorPattern = author ? `%${author}%` : "%";

  const rows = await sql`
    SELECT
      m.id,
      m.channel_id,
      c.name AS channel_name,
      m.content,
      m.image_url,
      m.attachment_name,
      m.created_at,
      u.name AS author_name,
      u.avatar_color AS author_color
    FROM pulse_messages m
    INNER JOIN pulse_channels c ON c.id = m.channel_id
    INNER JOIN pulse_users u ON u.id = m.user_id
    WHERE c.server_id = ${serverId}::uuid
      AND m.content ILIKE ${pattern}
      AND u.name ILIKE ${authorPattern}
      AND (${!hasMedia} OR m.image_url IS NOT NULL OR m.attachment_url IS NOT NULL)
    ORDER BY m.created_at DESC
    LIMIT 30
  `;

  return NextResponse.json(
    {
      results: rows.map((r) => ({
        id: r.id as string,
        channelId: r.channel_id as string,
        channelName: r.channel_name as string,
        content: r.content as string,
        imageUrl: (r.image_url as string | null) ?? null,
        attachmentName: (r.attachment_name as string | null) ?? null,
        authorName: r.author_name as string,
        authorColor: r.author_color as string,
        createdAt: String(r.created_at),
      })),
    },
    { status: 200 }
  );
}
