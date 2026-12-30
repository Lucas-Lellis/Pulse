import { NextResponse } from "next/server";
import { isSafeLaunchUri } from "@/lib/games-presets";
import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";
import { isValidImageUrl, publishTopic } from "@/lib/server/realtime";
import type { MessageReactionDto, PollDto } from "@/lib/types";

function isValidAttachmentUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2_200_000) return false;
  return /^data:[a-z0-9.+/-]+;base64,[A-Za-z0-9+/=]+$/i.test(trimmed);
}

export const dynamic = "force-dynamic";

async function assertChannelAccess(
  channelId: string,
  userId: string
): Promise<boolean> {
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
      m.image_url,
      m.attachment_name,
      m.attachment_url,
      m.poll_id,
      m.pinned,
      m.game_launch_title,
      m.game_launch_uri,
      m.reply_to_id,
      m.edited_at,
      m.created_at,
      u.name AS author_name,
      u.avatar_color AS author_color,
      u.current_game AS author_game,
      rm.content AS reply_content,
      ru.name AS reply_author_name
    FROM pulse_messages m
    INNER JOIN pulse_users u ON u.id = m.user_id
    LEFT JOIN pulse_messages rm ON rm.id = m.reply_to_id
    LEFT JOIN pulse_users ru ON ru.id = rm.user_id
    WHERE m.channel_id = ${channelId}::uuid
    ORDER BY m.created_at DESC
    LIMIT 60
  `;

  const messageIds = rows.map((r) => r.id as string);
  const pollIds = rows
    .map((r) => r.poll_id as string | null)
    .filter((x): x is string => Boolean(x));
  const reactionsByMessage = new Map<string, MessageReactionDto[]>();
  const pollsById = new Map<string, PollDto>();

  if (pollIds.length > 0) {
    const [pollRows, voteRows] = await Promise.all([
      sql`
        SELECT id, question, options_json
        FROM pulse_polls
        WHERE id = ANY(${pollIds}::uuid[])
      `,
      sql`
        SELECT poll_id, option_index, COUNT(*)::int AS cnt, BOOL_OR(user_id = ${user.id}::uuid) AS voted_by_me
        FROM pulse_poll_votes
        WHERE poll_id = ANY(${pollIds}::uuid[])
        GROUP BY poll_id, option_index
      `,
    ]);
    const votesByPoll = new Map<
      string,
      Map<number, { cnt: number; me: boolean }>
    >();
    for (const vr of voteRows) {
      const pid = vr.poll_id as string;
      let m = votesByPoll.get(pid);
      if (!m) {
        m = new Map();
        votesByPoll.set(pid, m);
      }
      m.set(Number(vr.option_index), {
        cnt: Number(vr.cnt),
        me: Boolean(vr.voted_by_me),
      });
    }
    for (const pr of pollRows) {
      const pid = pr.id as string;
      const rawOpts = Array.isArray(pr.options_json)
        ? (pr.options_json as string[])
        : [];
      const vm = votesByPoll.get(pid);
      let totalVotes = 0;
      const options = rawOpts.map((label, idx) => {
        const entry = vm?.get(idx);
        const votes = entry?.cnt ?? 0;
        totalVotes += votes;
        return {
          index: idx,
          label: String(label),
          votes,
          votedByMe: entry?.me ?? false,
        };
      });
      pollsById.set(pid, {
        id: pid,
        question: pr.question as string,
        totalVotes,
        options,
      });
    }
  }

  if (messageIds.length > 0) {
    const reactRows = await sql`
      SELECT
        message_id,
        emoji,
        COUNT(*)::int AS count,
        BOOL_OR(user_id = ${user.id}::uuid) AS reacted_by_me
      FROM pulse_message_reactions
      WHERE message_id = ANY(${messageIds}::uuid[])
      GROUP BY message_id, emoji
      ORDER BY MIN(created_at) ASC
    `;

    for (const rr of reactRows) {
      const msgId = rr.message_id as string;
      const list = reactionsByMessage.get(msgId) ?? [];
      list.push({
        emoji: rr.emoji as string,
        count: Number(rr.count),
        reactedByMe: Boolean(rr.reacted_by_me),
      });
      reactionsByMessage.set(msgId, list);
    }
  }

  return NextResponse.json(
    {
      messages: rows.reverse().map((r) => {
        const msgId = r.id as string;
        const replyToId = (r.reply_to_id as string | null) ?? null;
        return {
          id: msgId,
          channelId: r.channel_id as string,
          userId: r.user_id as string,
          authorName: r.author_name as string,
          authorColor: r.author_color as string,
          authorGame: (r.author_game as string | null) ?? null,
          content: r.content as string,
          imageUrl: (r.image_url as string | null) ?? null,
          attachmentName: (r.attachment_name as string | null) ?? null,
          attachmentUrl: (r.attachment_url as string | null) ?? null,
          poll: r.poll_id ? (pollsById.get(r.poll_id as string) ?? null) : null,
          pinned: Boolean(r.pinned),
          gameLaunchTitle: (r.game_launch_title as string | null) ?? null,
          gameLaunchUri: (r.game_launch_uri as string | null) ?? null,
          replyToId,
          replyTo:
            replyToId && r.reply_content
              ? {
                  id: replyToId,
                  authorName: (r.reply_author_name as string) ?? "Usuário",
                  content: String(r.reply_content).slice(0, 120),
                }
              : null,
          editedAt: r.edited_at ? String(r.edited_at) : null,
          reactions: reactionsByMessage.get(msgId) ?? [],
          createdAt: String(r.created_at),
        };
      }),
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
      imageUrl?: string | null;
      attachmentName?: string | null;
      attachmentUrl?: string | null;
      gameLaunchTitle?: string | null;
      gameLaunchUri?: string | null;
      replyToId?: string | null;
    };

    const content = String(body.content ?? "").trim().slice(0, 1500);
    const imageUrl = isValidImageUrl(body.imageUrl)
      ? body.imageUrl.trim()
      : null;
    const attachmentUrl = isValidAttachmentUrl(body.attachmentUrl)
      ? body.attachmentUrl.trim()
      : null;
    const attachmentName =
      attachmentUrl && typeof body.attachmentName === "string"
        ? body.attachmentName.trim().slice(0, 120)
        : null;

    if (!content && !imageUrl && !attachmentUrl) {
      return NextResponse.json(
        { detail: "Digite uma mensagem ou anexe um arquivo." },
        { status: 400 }
      );
    }

    const gameLaunchTitle =
      typeof body.gameLaunchTitle === "string" && body.gameLaunchTitle.trim()
        ? body.gameLaunchTitle.trim().slice(0, 80)
        : null;
    const gameLaunchUri =
      typeof body.gameLaunchUri === "string" &&
      isSafeLaunchUri(body.gameLaunchUri)
        ? body.gameLaunchUri.trim()
        : null;
    const replyToId =
      typeof body.replyToId === "string" && body.replyToId.trim()
        ? body.replyToId.trim()
        : null;

    const sql = getSql();
    let replyTo: { id: string; authorName: string; content: string } | null =
      null;
    if (replyToId) {
      const [parent] = await sql`
        SELECT m.id, m.content, u.name AS author_name
        FROM pulse_messages m
        INNER JOIN pulse_users u ON u.id = m.user_id
        WHERE m.id = ${replyToId}::uuid AND m.channel_id = ${channelId}::uuid
        LIMIT 1
      `;
      if (parent) {
        replyTo = {
          id: parent.id as string,
          authorName: parent.author_name as string,
          content: String(parent.content || "📷 Imagem").slice(0, 120),
        };
      }
    }

    const [created] = await sql`
      INSERT INTO pulse_messages (channel_id, user_id, content, image_url, attachment_name, attachment_url, game_launch_title, game_launch_uri, reply_to_id)
      VALUES (${channelId}::uuid, ${user.id}::uuid, ${content}, ${imageUrl}, ${attachmentName}, ${attachmentUrl}, ${gameLaunchTitle}, ${gameLaunchUri}, ${replyTo ? replyTo.id : null}::uuid)
      RETURNING id, channel_id, user_id, content, image_url, attachment_name, attachment_url, game_launch_title, game_launch_uri, reply_to_id, edited_at, created_at
    `;

    const messageDto = {
      id: created.id as string,
      channelId: created.channel_id as string,
      userId: created.user_id as string,
      authorName: user.name,
      authorColor: user.avatarColor,
      authorGame: user.currentGame,
      content: created.content as string,
      imageUrl: (created.image_url as string | null) ?? null,
      attachmentName: (created.attachment_name as string | null) ?? null,
      attachmentUrl: (created.attachment_url as string | null) ?? null,
      poll: null,
      pinned: false,
      gameLaunchTitle: (created.game_launch_title as string | null) ?? null,
      gameLaunchUri: (created.game_launch_uri as string | null) ?? null,
      replyToId: replyTo?.id ?? null,
      replyTo,
      editedAt: null,
      reactions: [],
      createdAt: String(created.created_at),
    };

    publishTopic(`channel:${channelId}`, "message", messageDto);

    return NextResponse.json({ message: messageDto }, { status: 201 });
  } catch (err) {
    console.error("POST /api/channels/[channelId]/messages error:", err);
    return NextResponse.json(
      { detail: "Não foi possível enviar a mensagem." },
      { status: 500 }
    );
  }
}

export async function PATCH(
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

  const body = (await req.json()) as { messageId?: string; content?: string };
  const messageId = String(body.messageId ?? "").trim();
  const content = String(body.content ?? "").trim().slice(0, 1500);
  if (!messageId || !content) {
    return NextResponse.json(
      { detail: "Mensagem e conteúdo são obrigatórios." },
      { status: 400 }
    );
  }

  const sql = getSql();
  const [updated] = await sql`
    UPDATE pulse_messages
    SET content = ${content}, edited_at = now()
    WHERE id = ${messageId}::uuid
      AND channel_id = ${channelId}::uuid
      AND user_id = ${user.id}::uuid
    RETURNING id, content, edited_at
  `;
  if (!updated) {
    return NextResponse.json(
      { detail: "Mensagem não encontrada ou sem permissão." },
      { status: 404 }
    );
  }

  const payload = {
    id: updated.id as string,
    content: updated.content as string,
    editedAt: String(updated.edited_at),
  };
  publishTopic(`channel:${channelId}`, "edit", payload);

  return NextResponse.json(payload, { status: 200 });
}

export async function DELETE(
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

  const { searchParams } = new URL(req.url);
  const messageId = searchParams.get("messageId")?.trim();
  if (!messageId) {
    return NextResponse.json(
      { detail: "messageId obrigatório." },
      { status: 400 }
    );
  }

  const sql = getSql();
  await sql`
    DELETE FROM pulse_messages
    WHERE id = ${messageId}::uuid
      AND channel_id = ${channelId}::uuid
      AND user_id = ${user.id}::uuid
  `;
  publishTopic(`channel:${channelId}`, "delete", { id: messageId });
  return NextResponse.json({ ok: true }, { status: 200 });
}

export async function PUT(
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

  const body = (await req.json()) as { messageId?: string; pinned?: boolean };
  const messageId = String(body.messageId ?? "").trim();
  if (!messageId) {
    return NextResponse.json(
      { detail: "messageId obrigatório." },
      { status: 400 }
    );
  }

  const sql = getSql();
  const [updated] = await sql`
    UPDATE pulse_messages
    SET pinned = ${Boolean(body.pinned)}
    WHERE id = ${messageId}::uuid AND channel_id = ${channelId}::uuid
    RETURNING id, pinned
  `;
  if (!updated) {
    return NextResponse.json(
      { detail: "Mensagem não encontrada." },
      { status: 404 }
    );
  }

  const payload = { id: updated.id as string, pinned: Boolean(updated.pinned) };
  publishTopic(`channel:${channelId}`, "pin", payload);
  return NextResponse.json(payload, { status: 200 });
}
