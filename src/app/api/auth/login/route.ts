import { NextResponse } from "next/server";
import { getSql } from "@/lib/server/db";
import {
  attachSessionCookie,
  normalizeEmail,
  verifyPassword,
} from "@/lib/server/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { email?: string; password?: string };
    const email = normalizeEmail(String(body.email ?? ""));
    const password = String(body.password ?? "");

    if (!email || !password) {
      return NextResponse.json(
        { detail: "Informe seu e-mail e sua senha." },
        { status: 400 }
      );
    }

    const sql = getSql();
    const rows = await sql`
      SELECT id, name, email, password_hash, avatar_color, current_game
      FROM pulse_users
      WHERE email = ${email}
      LIMIT 1
    `;

    if (rows.length === 0) {
      return NextResponse.json(
        { detail: "E-mail ou senha inválidos." },
        { status: 401 }
      );
    }

    const user = rows[0];
    if (!verifyPassword(password, user.password_hash as string)) {
      return NextResponse.json(
        { detail: "E-mail ou senha inválidos." },
        { status: 401 }
      );
    }

    const res = NextResponse.json(
      {
        user: {
          id: user.id as string,
          name: user.name as string,
          email: user.email as string,
          avatarColor: user.avatar_color as string,
          currentGame: (user.current_game as string | null) ?? null,
        },
      },
      { status: 200 }
    );
    attachSessionCookie(res, user.id as string, req);
    return res;
  } catch (err) {
    console.error("POST /api/auth/login error:", err);
    return NextResponse.json(
      { detail: "Não foi possível entrar agora." },
      { status: 500 }
    );
  }
}
