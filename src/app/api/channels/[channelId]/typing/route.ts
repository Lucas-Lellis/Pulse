import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";
import { publishTopic } from "@/lib/server/realtime";

export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  context: { params: Promise<{ channelId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }
  const { channelId } = await context.params;
  const sql = getSql();
  const access = await sql`
    SELECT 1
    FROM pulse_channels c
    INNER JOIN pulse_server_members m ON m.server_id = c.server_id
    WHERE c.id = ${channelId}::uuid AND m.user_id = ${user.id}::uuid
    LIMIT 1
  `;
  if (access.length === 0) {
    return NextResponse.json({ detail: "Acesso negado." }, { status: 403 });
  }

  publishTopic(`channel:${channelId}`, "typing", {
    userId: user.id,
    name: user.name,
  });

  return NextResponse.json({ ok: true }, { status: 200 });
}
