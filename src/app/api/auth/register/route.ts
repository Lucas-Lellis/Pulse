import { NextResponse } from "next/server";
import { getSql } from "@/lib/server/db";
import {
  attachSessionCookie,
  hashPassword,
  isValidEmail,
  normalizeEmail,
} from "@/lib/server/auth";

export const dynamic = "force-dynamic";

const HEX = /^#[0-9a-fA-F]{6}$/;

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      name?: string;
      email?: string;
      password?: string;
      avatarColor?: string;
    };

    const name = String(body.name ?? "").trim();
    const email = normalizeEmail(String(body.email ?? ""));
    const password = String(body.password ?? "");
    const rawColor = String(body.avatarColor ?? "").trim();
    const avatarColor = HEX.test(rawColor) ? rawColor : "#0066FF";

    if (name.length < 2 || name.length > 40) {
      return NextResponse.json(
        { detail: "Informe seu nome (2 a 40 caracteres)." },
        { status: 400 }
      );
    }
    if (!isValidEmail(email)) {
      return NextResponse.json(
        { detail: "Informe um e-mail válido." },
        { status: 400 }
      );
    }
    if (password.length < 8 || password.length > 128) {
      return NextResponse.json(
        { detail: "A senha precisa ter pelo menos 8 caracteres." },
        { status: 400 }
      );
    }

    const sql = getSql();
    const existing = await sql`
      SELECT id FROM pulse_users WHERE email = ${email} LIMIT 1
    `;
    if (existing.length > 0) {
      return NextResponse.json(
        { detail: "Já existe uma conta cadastrada com este e-mail." },
        { status: 409 }
      );
    }

    const [created] = await sql`
      INSERT INTO pulse_users (email, name, password_hash, avatar_color)
      VALUES (${email}, ${name}, ${hashPassword(password)}, ${avatarColor})
      RETURNING id, name, email, avatar_color, current_game
    `;

    const userId = created.id as string;

    // Conta nova começa limpa: o usuário escolhe se quer criar um servidor,
    // entrar em um existente com código de convite e adicionar apenas os jogos que joga.
    const res = NextResponse.json(
      {
        user: {
          id: userId,
          name: created.name as string,
          email: created.email as string,
          avatarColor: created.avatar_color as string,
          currentGame: null,
        },
      },
      { status: 201 }
    );
    attachSessionCookie(res, userId, req);
    return res;
  } catch (err) {
    console.error("POST /api/auth/register error:", err);
    return NextResponse.json(
      { detail: "Não foi possível criar a conta." },
      { status: 500 }
    );
  }
}
