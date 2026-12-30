import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";
import { subscribeTopic } from "@/lib/server/realtime";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ channelId: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return new Response("Unauthorized", { status: 401 });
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

      send("connected", { channelId });

      // Push instantâneo em memória (<10ms na mesma instância)
      const unsubscribe = subscribeTopic(`channel:${channelId}`, (payload) => {
        send(payload.event, payload.data);
      });

      // Fallback leve para multi-instância serverless (verifica apenas COUNT + MAX)
      const checkDb = async () => {
        if (closed) return;
        try {
          const [meta] = await sql`
            SELECT COUNT(*)::int AS cnt, COALESCE(MAX(created_at)::text, '') AS latest
            FROM pulse_messages
            WHERE channel_id = ${channelId}::uuid
          `;
          const cnt = Number(meta?.cnt ?? 0);
          const latest = String(meta?.latest ?? "");
          if (lastCount !== -1 && (cnt !== lastCount || latest !== lastLatest)) {
            send("sync", { channelId });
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

      // Fecha suavemente após 25s para respeitar timeout serverless (EventSource reconecta sozinho)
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
