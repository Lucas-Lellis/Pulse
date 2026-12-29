import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  return NextResponse.json({ user }, { status: 200 });
}

export async function PATCH(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  try {
    const body = (await req.json()) as { currentGame?: string | null };
    const cleanGame =
      typeof body.currentGame === "string" && body.currentGame.trim()
        ? body.currentGame.trim().slice(0, 80)
        : null;

    const sql = getSql();
    const [updated] = await sql`
      UPDATE pulse_users
      SET current_game = ${cleanGame}, last_seen_at = now()
      WHERE id = ${user.id}::uuid
      RETURNING id, name, email, avatar_color, current_game
    `;

    return NextResponse.json(
      {
        user: {
          id: updated.id as string,
          name: updated.name as string,
          email: updated.email as string,
          avatarColor: updated.avatar_color as string,
          currentGame: (updated.current_game as string | null) ?? null,
        },
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("PATCH /api/auth/me error:", err);
    return NextResponse.json(
      { detail: "Não foi possível atualizar status." },
      { status: 500 }
    );
  }
}
