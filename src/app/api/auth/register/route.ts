import { NextResponse } from "next/server";
import { getSql } from "@/lib/server/db";
import {
  attachSessionCookie,
  generateInviteCode,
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

    // Cria servidor inicial pronto para usar + canais padrão
    const [srv] = await sql`
      INSERT INTO pulse_servers (name, icon_color, invite_code, owner_id)
      VALUES (${`Squad de ${name.split(" ")[0]}`}, ${avatarColor}, ${generateInviteCode()}, ${userId}::uuid)
      RETURNING id
    `;
    const serverId = srv.id as string;

    await sql`
      INSERT INTO pulse_server_members (server_id, user_id, role)
      VALUES (${serverId}::uuid, ${userId}::uuid, 'owner')
    `;

    const [generalCh] = await sql`
      INSERT INTO pulse_channels (server_id, name, type, position)
      VALUES (${serverId}::uuid, 'geral', 'text', 0)
      RETURNING id
    `;
    await sql`
      INSERT INTO pulse_channels (server_id, name, type, position)
      VALUES
        (${serverId}::uuid, 'jogos-e-builds', 'text', 1),
        (${serverId}::uuid, 'Lobby', 'voice', 2),
        (${serverId}::uuid, 'Squad / Tela', 'voice', 3)
    `;

    await sql`
      INSERT INTO pulse_messages (channel_id, user_id, content)
      VALUES (
        ${generalCh.id as string}::uuid,
        ${userId}::uuid,
        'Bem-vindo ao Pulse! Compartilhe o código de convite com seus amigos, entre na call de voz ou inicie um jogo pela aba Jogos.'
      )
    `;

    // Jogos iniciais na biblioteca do usuário
    await sql`
      INSERT INTO pulse_game_shortcuts (user_id, title, platform, launch_uri, accent_color, steam_app_id)
      VALUES
        (${userId}::uuid, 'The Witcher 3: Wild Hunt', 'steam', 'steam://rungameid/292030', '#F83A3A', '292030'),
        (${userId}::uuid, 'Counter-Strike 2', 'steam', 'steam://rungameid/730', '#F59E0B', '730'),
        (${userId}::uuid, 'Monster Hunter: World', 'steam', 'steam://rungameid/582010', '#22C55E', '582010')
    `;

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
