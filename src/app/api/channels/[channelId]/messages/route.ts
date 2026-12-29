import { NextResponse } from "next/server";
import { isSafeLaunchUri } from "@/lib/games-presets";
import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";

export const dynamic = "force-dynamic";

async function assertChannelAccess(channelId: string, userId: string): Promise<boolean> {
  const sql = getSql();
  const rows = await sql`
    SELECT 1
    FROM pulse_channels c
    INNER JOIN pulse_server_members m ON m.server_id = c.server_id
    WHERE c.id = ${channelId}::uuid AND m.user_id = ${userId}::uuid
    LIMIT 1
  `;
  return rows.length > 0;
}

export async function GET(
  _req: Request,
  context: { params: Promise<{ channelId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  const { channelId } = await context.params;
  if (!(await assertChannelAccess(channelId, user.id))) {
    return NextResponse.json({ detail: "Acesso negado." }, { status: 403 });
  }

  const sql = getSql();
  const rows = await sql`
    SELECT
      m.id,
      m.channel_id,
      m.user_id,
      m.content,
      m.game_launch_title,
      m.game_launch_uri,
      m.created_at,
      u.name AS author_name,
      u.avatar_color AS author_color,
      u.current_game AS author_game
    FROM pulse_messages m
    INNER JOIN pulse_users u ON u.id = m.user_id
    WHERE m.channel_id = ${channelId}::uuid
    ORDER BY m.created_at DESC
    LIMIT 60
  `;

  return NextResponse.json(
    {
      messages: rows.reverse().map((r) => ({
        id: r.id as string,
        channelId: r.channel_id as string,
        userId: r.user_id as string,
        authorName: r.author_name as string,
        authorColor: r.author_color as string,
        authorGame: (r.author_game as string | null) ?? null,
        content: r.content as string,
        gameLaunchTitle: (r.game_launch_title as string | null) ?? null,
        gameLaunchUri: (r.game_launch_uri as string | null) ?? null,
        createdAt: String(r.created_at),
      })),
    },
    { status: 200 }
  );
}

export async function POST(
  req: Request,
  context: { params: Promise<{ channelId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  const { channelId } = await context.params;
  if (!(await assertChannelAccess(channelId, user.id))) {
    return NextResponse.json({ detail: "Acesso negado." }, { status: 403 });
  }

  try {
    const body = (await req.json()) as {
      content?: string;
      gameLaunchTitle?: string | null;
      gameLaunchUri?: string | null;
    };

    const content = String(body.content ?? "").trim().slice(0, 1500);
    if (!content) {
      return NextResponse.json(
        { detail: "Digite uma mensagem." },
        { status: 400 }
      );
    }

    const gameLaunchTitle =
      typeof body.gameLaunchTitle === "string" && body.gameLaunchTitle.trim()
        ? body.gameLaunchTitle.trim().slice(0, 80)
        : null;
    const gameLaunchUri =
      typeof body.gameLaunchUri === "string" && isSafeLaunchUri(body.gameLaunchUri)
        ? body.gameLaunchUri.trim()
        : null;

    const sql = getSql();
    const [created] = await sql`
      INSERT INTO pulse_messages (channel_id, user_id, content, game_launch_title, game_launch_uri)
      VALUES (${channelId}::uuid, ${user.id}::uuid, ${content}, ${gameLaunchTitle}, ${gameLaunchUri})
      RETURNING id, channel_id, user_id, content, game_launch_title, game_launch_uri, created_at
    `;

    return NextResponse.json(
      {
        message: {
          id: created.id as string,
          channelId: created.channel_id as string,
          userId: created.user_id as string,
          authorName: user.name,
          authorColor: user.avatarColor,
          authorGame: user.currentGame,
          content: created.content as string,
          gameLaunchTitle: (created.game_launch_title as string | null) ?? null,
          gameLaunchUri: (created.game_launch_uri as string | null) ?? null,
          createdAt: String(created.created_at),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/channels/[channelId]/messages error:", err);
    return NextResponse.json(
      { detail: "Não foi possível enviar a mensagem." },
      { status: 500 }
    );
  }
}
