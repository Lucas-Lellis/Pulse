import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";

export const dynamic = "force-dynamic";

async function assertServerMember(serverId: string, userId: string) {
  const sql = getSql();
  const rows = await sql`
    SELECT 1 FROM pulse_server_members
    WHERE server_id = ${serverId}::uuid AND user_id = ${userId}::uuid
    LIMIT 1
  `;
  return rows.length > 0;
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
  if (!(await assertServerMember(serverId, user.id))) {
    return NextResponse.json({ detail: "Acesso negado." }, { status: 403 });
  }

  const sql = getSql();
  const rows = await sql`
    SELECT id, server_id, name, emoji, audio_data
    FROM pulse_custom_sounds
    WHERE server_id = ${serverId}::uuid
    ORDER BY created_at DESC
    LIMIT 12
  `;
  return NextResponse.json(
    {
      sounds: rows.map((r) => ({
        id: r.id as string,
        serverId: r.server_id as string,
        name: r.name as string,
        emoji: r.emoji as string,
        audioData: r.audio_data as string,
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
  if (!(await assertServerMember(serverId, user.id))) {
    return NextResponse.json({ detail: "Acesso negado." }, { status: 403 });
  }

  const body = (await req.json()) as {
    name?: string;
    emoji?: string;
    audioData?: string;
  };
  const name = String(body.name ?? "").trim().slice(0, 24);
  const emoji = String(body.emoji ?? "🔊").trim().slice(0, 4) || "🔊";
  const audioData = String(body.audioData ?? "").trim();

  if (
    !name ||
    !audioData.startsWith("data:audio/") ||
    audioData.length > 750_000
  ) {
    return NextResponse.json(
      { detail: "Envie um áudio curto (.mp3/.wav/.ogg até 500 KB)." },
      { status: 400 }
    );
  }

  const sql = getSql();
  const [created] = await sql`
    INSERT INTO pulse_custom_sounds (server_id, creator_id, name, emoji, audio_data)
    VALUES (${serverId}::uuid, ${user.id}::uuid, ${name}, ${emoji}, ${audioData})
    RETURNING id, server_id, name, emoji, audio_data
  `;

  return NextResponse.json(
    {
      sound: {
        id: created.id as string,
        serverId: created.server_id as string,
        name: created.name as string,
        emoji: created.emoji as string,
        audioData: created.audio_data as string,
      },
    },
    { status: 201 }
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
  if (!(await assertServerMember(serverId, user.id))) {
    return NextResponse.json({ detail: "Acesso negado." }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const soundId = searchParams.get("soundId")?.trim();
  if (!soundId) {
    return NextResponse.json({ detail: "soundId obrigatório." }, { status: 400 });
  }

  const sql = getSql();
  await sql`
    DELETE FROM pulse_custom_sounds
    WHERE id = ${soundId}::uuid AND server_id = ${serverId}::uuid
  `;
  return NextResponse.json({ ok: true }, { status: 200 });
}
