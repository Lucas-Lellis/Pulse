import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const channelId = searchParams.get("channelId");
  const afterId = Number(searchParams.get("afterId") ?? "0") || 0;

  if (!channelId) {
    return NextResponse.json({ signals: [] }, { status: 200 });
  }

  const sql = getSql();
  // Remove sinais antigos (> 60 segundos)
  await sql`
    DELETE FROM pulse_rtc_signals
    WHERE created_at < now() - interval '60 seconds'
  `;

  const rows = await sql`
    SELECT id, from_user_id, kind, payload
    FROM pulse_rtc_signals
    WHERE channel_id = ${channelId}::uuid
      AND to_user_id = ${user.id}::uuid
      AND id > ${afterId}
    ORDER BY id ASC
    LIMIT 100
  `;

  return NextResponse.json(
    {
      signals: rows.map((r) => ({
        id: Number(r.id),
        fromUserId: r.from_user_id as string,
        kind: r.kind as "offer" | "answer" | "ice",
        payload: r.payload,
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
    const body = (await req.json()) as {
      channelId?: string;
      toUserId?: string;
      kind?: "offer" | "answer" | "ice";
      payload?: unknown;
    };

    if (
      !body.channelId ||
      !body.toUserId ||
      !["offer", "answer", "ice", "hello"].includes(String(body.kind))
    ) {
      return NextResponse.json({ detail: "Sinal inválido." }, { status: 400 });
    }

    const sql = getSql();
    await sql`
      INSERT INTO pulse_rtc_signals (channel_id, from_user_id, to_user_id, kind, payload)
      VALUES (
        ${body.channelId}::uuid,
        ${user.id}::uuid,
        ${body.toUserId}::uuid,
        ${body.kind},
        ${JSON.stringify(body.payload ?? {})}::jsonb
      )
    `;

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    console.error("POST /api/voice/signal error:", err);
    return NextResponse.json(
      { detail: "Falha ao enviar sinal WebRTC." },
      { status: 500 }
    );
  }
}
