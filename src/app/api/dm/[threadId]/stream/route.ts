import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";
import { subscribeTopic } from "@/lib/server/realtime";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ threadId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return new Response("Unauthorized", { status: 401 });
  }
  const { threadId } = await context.params;
  const sql = getSql();
  const access = await sql`
    SELECT 1
    FROM pulse_dm_threads
    WHERE id = ${threadId}::uuid
      AND (user_a_id = ${user.id}::uuid OR user_b_id = ${user.id}::uuid)
    LIMIT 1
  `;
  if (access.length === 0) {
    return new Response("Forbidden", { status: 403 });
  }

  const encoder = new TextEncoder();
  let lastCount = -1;
  let lastLatest = "";

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;

      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          closed = true;
        }
      };

      send("connected", { threadId });

      const unsubscribe = subscribeTopic(`dm:${threadId}`, (payload) => {
        send(payload.event, payload.data);
      });

      const checkDb = async () => {
        if (closed) return;
        try {
          const [meta] = await sql`
            SELECT COUNT(*)::int AS cnt, COALESCE(MAX(created_at)::text, '') AS latest
            FROM pulse_dm_messages
            WHERE thread_id = ${threadId}::uuid
          `;
          const cnt = Number(meta?.cnt ?? 0);
          const latest = String(meta?.latest ?? "");
          if (lastCount !== -1 && (cnt !== lastCount || latest !== lastLatest)) {
            send("sync", { threadId });
          }
          lastCount = cnt;
          lastLatest = latest;
        } catch {
          // noop
        }
      };
      void checkDb();
      const dbTimer = setInterval(() => {
        void checkDb();
      }, 2000);

      const closeTimer = setTimeout(() => {
        cleanup();
      }, 25_000);

      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(dbTimer);
        clearTimeout(closeTimer);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // noop
        }
      };

      req.signal.addEventListener("abort", cleanup);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
