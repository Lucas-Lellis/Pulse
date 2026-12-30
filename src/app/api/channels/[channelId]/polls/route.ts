import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";
import { publishTopic } from "@/lib/server/realtime";
import type { PollDto } from "@/lib/types";

export const dynamic = "force-dynamic";

async function assertChannelAccess(channelId: string, userId: string) {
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

async function hydratePoll(pollId: string, userId: string): Promise<PollDto | null> {
  const sql = getSql();
  const [poll] = await sql`
    SELECT id, question, options_json
    FROM pulse_polls
    WHERE id = ${pollId}::uuid
    LIMIT 1
  `;
  if (!poll) return null;

  const rawOptions = Array.isArray(poll.options_json)
    ? (poll.options_json as string[])
    : [];
  const votes = await sql`
    SELECT option_index, COUNT(*)::int AS cnt, BOOL_OR(user_id = ${userId}::uuid) AS voted_by_me
    FROM pulse_poll_votes
    WHERE poll_id = ${pollId}::uuid
    GROUP BY option_index
  `;

  const voteMap = new Map<number, { cnt: number; me: boolean }>();
  let totalVotes = 0;
  for (const v of votes) {
    const cnt = Number(v.cnt);
    totalVotes += cnt;
    voteMap.set(Number(v.option_index), {
      cnt,
      me: Boolean(v.voted_by_me),
    });
  }

  return {
    id: poll.id as string,
    question: poll.question as string,
    totalVotes,
    options: rawOptions.map((label, idx) => ({
      index: idx,
      label: String(label),
      votes: voteMap.get(idx)?.cnt ?? 0,
      votedByMe: voteMap.get(idx)?.me ?? false,
    })),
  };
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

  const body = (await req.json()) as {
    question?: string;
    options?: string[];
  };
  const question = String(body.question ?? "").trim().slice(0, 200);
  const options = (body.options ?? [])
    .map((o) => String(o ?? "").trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 6);

  if (!question || options.length < 2) {
    return NextResponse.json(
      { detail: "Informe uma pergunta e pelo menos 2 opções." },
      { status: 400 }
    );
  }

  const sql = getSql();
  const [pollRow] = await sql`
    INSERT INTO pulse_polls (channel_id, creator_id, question, options_json)
    VALUES (${channelId}::uuid, ${user.id}::uuid, ${question}, ${JSON.stringify(options)}::jsonb)
    RETURNING id
  `;
  const pollId = pollRow.id as string;

  const [created] = await sql`
    INSERT INTO pulse_messages (channel_id, user_id, content, poll_id)
    VALUES (${channelId}::uuid, ${user.id}::uuid, ${`📊 Enquete: ${question}`}, ${pollId}::uuid)
    RETURNING id, channel_id, user_id, content, created_at
  `;

  const poll: PollDto = {
    id: pollId,
    question,
    totalVotes: 0,
    options: options.map((label, index) => ({
      index,
      label,
      votes: 0,
      votedByMe: false,
    })),
  };

  const messageDto = {
    id: created.id as string,
    channelId: created.channel_id as string,
    userId: created.user_id as string,
    authorName: user.name,
    authorColor: user.avatarColor,
    authorGame: user.currentGame,
    content: created.content as string,
    imageUrl: null,
    attachmentName: null,
    attachmentUrl: null,
    poll,
    pinned: false,
    gameLaunchTitle: null,
    gameLaunchUri: null,
    replyToId: null,
    replyTo: null,
    editedAt: null,
    reactions: [],
    createdAt: String(created.created_at),
  };

  publishTopic(`channel:${channelId}`, "message", messageDto);
  return NextResponse.json({ message: messageDto }, { status: 201 });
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

  const body = (await req.json()) as {
    pollId?: string;
    optionIndex?: number;
  };
  const pollId = String(body.pollId ?? "").trim();
  const optionIndex = Number(body.optionIndex);
  if (!pollId || !Number.isInteger(optionIndex) || optionIndex < 0) {
    return NextResponse.json({ detail: "Voto inválido." }, { status: 400 });
  }

  const sql = getSql();
  await sql`
    INSERT INTO pulse_poll_votes (poll_id, user_id, option_index)
    VALUES (${pollId}::uuid, ${user.id}::uuid, ${optionIndex})
    ON CONFLICT (poll_id, user_id)
    DO UPDATE SET option_index = EXCLUDED.option_index, created_at = now()
  `;

  const poll = await hydratePoll(pollId, user.id);
  if (poll) {
    publishTopic(`channel:${channelId}`, "sync", { channelId });
  }
  return NextResponse.json({ poll }, { status: 200 });
}
