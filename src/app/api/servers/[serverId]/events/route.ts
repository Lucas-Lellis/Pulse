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
    SELECT
      e.id,
      e.server_id,
      e.creator_id,
      e.title,
      e.game_title,
      e.starts_at,
      u.name AS creator_name
    FROM pulse_events e
    INNER JOIN pulse_users u ON u.id = e.creator_id
    WHERE e.server_id = ${serverId}::uuid
      AND e.starts_at > now() - interval '4 hours'
    ORDER BY e.starts_at ASC
    LIMIT 20
  `;

  const eventIds = rows.map((r) => r.id as string);
  const rsvpsByEvent = new Map<
    string,
    Array<{ userId: string; name: string; status: string }>
  >();

  if (eventIds.length > 0) {
    const rsvpRows = await sql`
      SELECT r.event_id, r.user_id, r.status, u.name
      FROM pulse_event_rsvps r
      INNER JOIN pulse_users u ON u.id = r.user_id
      WHERE r.event_id = ANY(${eventIds}::uuid[])
    `;
    for (const rr of rsvpRows) {
      const eid = rr.event_id as string;
      const list = rsvpsByEvent.get(eid) ?? [];
      list.push({
        userId: rr.user_id as string,
        name: rr.name as string,
        status: rr.status as string,
      });
      rsvpsByEvent.set(eid, list);
    }
  }

  return NextResponse.json(
    {
      events: rows.map((e) => {
        const list = rsvpsByEvent.get(e.id as string) ?? [];
        const going = list.filter((x) => x.status === "going");
        const maybe = list.filter((x) => x.status === "maybe");
        const mine = list.find((x) => x.userId === user.id);
        return {
          id: e.id as string,
          serverId: e.server_id as string,
          creatorId: e.creator_id as string,
          creatorName: e.creator_name as string,
          title: e.title as string,
          gameTitle: (e.game_title as string | null) ?? null,
          startsAt: String(e.starts_at),
          goingCount: going.length,
          maybeCount: maybe.length,
          myRsvp:
            (mine?.status as "going" | "maybe" | "declined" | undefined) ??
            null,
          goingNames: going.map((g) => g.name),
        };
      }),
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
    title?: string;
    gameTitle?: string | null;
    startsAt?: string;
  };
  const title = String(body.title ?? "").trim().slice(0, 100);
  const gameTitle =
    typeof body.gameTitle === "string" && body.gameTitle.trim()
      ? body.gameTitle.trim().slice(0, 80)
      : null;
  const startsAt = body.startsAt ? new Date(body.startsAt) : null;

  if (!title || !startsAt || Number.isNaN(startsAt.getTime())) {
    return NextResponse.json(
      { detail: "Título e data/hora válidos são obrigatórios." },
      { status: 400 }
    );
  }

  const sql = getSql();
  const [created] = await sql`
    INSERT INTO pulse_events (server_id, creator_id, title, game_title, starts_at)
    VALUES (${serverId}::uuid, ${user.id}::uuid, ${title}, ${gameTitle}, ${startsAt.toISOString()}::timestamptz)
    RETURNING id
  `;

  await sql`
    INSERT INTO pulse_event_rsvps (event_id, user_id, status)
    VALUES (${created.id}::uuid, ${user.id}::uuid, 'going')
    ON CONFLICT DO NOTHING
  `;

  return NextResponse.json({ id: created.id as string }, { status: 201 });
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
  if (!(await assertServerMember(serverId, user.id))) {
    return NextResponse.json({ detail: "Acesso negado." }, { status: 403 });
  }

  const body = (await req.json()) as {
    eventId?: string;
    status?: "going" | "maybe" | "declined";
  };
  const eventId = String(body.eventId ?? "").trim();
  const status =
    body.status === "maybe" || body.status === "declined"
      ? body.status
      : "going";
  if (!eventId) {
    return NextResponse.json({ detail: "eventId obrigatório." }, { status: 400 });
  }

  const sql = getSql();
  await sql`
    INSERT INTO pulse_event_rsvps (event_id, user_id, status)
    VALUES (${eventId}::uuid, ${user.id}::uuid, ${status})
    ON CONFLICT (event_id, user_id)
    DO UPDATE SET status = EXCLUDED.status
  `;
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
  const { searchParams } = new URL(req.url);
  const eventId = searchParams.get("eventId")?.trim();
  if (!eventId) {
    return NextResponse.json({ detail: "eventId obrigatório." }, { status: 400 });
  }

  const sql = getSql();
  await sql`
    DELETE FROM pulse_events
    WHERE id = ${eventId}::uuid
      AND server_id = ${serverId}::uuid
      AND creator_id = ${user.id}::uuid
  `;
  return NextResponse.json({ ok: true }, { status: 200 });
}
