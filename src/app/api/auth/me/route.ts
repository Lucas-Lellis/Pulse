import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";

export const dynamic = "force-dynamic";

const HEX = /^#[0-9a-fA-F]{6}$/;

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
    const body = (await req.json()) as {
      currentGame?: string | null;
      name?: string;
      avatarColor?: string;
    };

    const nextGame =
      body.currentGame !== undefined
        ? typeof body.currentGame === "string" && body.currentGame.trim()
          ? body.currentGame.trim().slice(0, 80)
          : null
        : user.currentGame;

    const nextName =
      body.name !== undefined
        ? String(body.name).trim().slice(0, 40)
        : user.name;

    if (nextName.length < 2) {
      return NextResponse.json(
        { detail: "O nome precisa ter pelo menos 2 caracteres." },
        { status: 400 }
      );
    }

    const nextColor =
      body.avatarColor !== undefined && HEX.test(String(body.avatarColor).trim())
        ? String(body.avatarColor).trim()
        : user.avatarColor;

    const sql = getSql();
    const [updated] = await sql`
      UPDATE pulse_users
      SET name = ${nextName},
          avatar_color = ${nextColor},
          current_game = ${nextGame},
          last_seen_at = now()
      WHERE id = ${user.id}::uuid
      RETURNING id, name, email, avatar_color, current_game, steam_id, steam_persona, steam_avatar_url, steam_profile_url
    `;

    return NextResponse.json(
      {
        user: {
          id: updated.id as string,
          name: updated.name as string,
          email: updated.email as string,
          avatarColor: updated.avatar_color as string,
          currentGame: (updated.current_game as string | null) ?? null,
          steamId: (updated.steam_id as string | null) ?? null,
          steamPersona: (updated.steam_persona as string | null) ?? null,
          steamAvatarUrl: (updated.steam_avatar_url as string | null) ?? null,
          steamProfileUrl: (updated.steam_profile_url as string | null) ?? null,
        },
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("PATCH /api/auth/me error:", err);
    return NextResponse.json(
      { detail: "Não foi possível atualizar o perfil." },
      { status: 500 }
    );
  }
}
