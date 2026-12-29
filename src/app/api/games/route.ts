import { NextResponse } from "next/server";
import { isSafeLaunchUri } from "@/lib/games-presets";
import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";
import type { GamePlatform } from "@/lib/types";

export const dynamic = "force-dynamic";

const ALLOWED_PLATFORMS: GamePlatform[] = [
  "steam",
  "epic",
  "gog",
  "xbox",
  "riot",
  "custom",
];
const HEX = /^#[0-9a-fA-F]{6}$/;

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  const sql = getSql();
  const rows = await sql`
    SELECT id, title, platform, launch_uri, accent_color, steam_app_id
    FROM pulse_game_shortcuts
    WHERE user_id = ${user.id}::uuid
    ORDER BY created_at ASC
  `;

  return NextResponse.json(
    {
      games: rows.map((r) => ({
        id: r.id as string,
        title: r.title as string,
        platform: r.platform as GamePlatform,
        launchUri: r.launch_uri as string,
        accentColor: r.accent_color as string,
        steamAppId: (r.steam_app_id as string | null) ?? null,
      })),
    },
    { status: 200 }
  );
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      title?: string;
      platform?: GamePlatform;
      launchUri?: string;
      accentColor?: string;
      steamAppId?: string | null;
    };

    const title = String(body.title ?? "").trim().slice(0, 80);
    const platform = ALLOWED_PLATFORMS.includes(body.platform as GamePlatform)
      ? (body.platform as GamePlatform)
      : "steam";
    const launchUri = String(body.launchUri ?? "").trim();
    const rawColor = String(body.accentColor ?? "").trim();
    const accentColor = HEX.test(rawColor) ? rawColor : "#0066FF";
    const steamAppId =
      typeof body.steamAppId === "string" && body.steamAppId.trim()
        ? body.steamAppId.trim().slice(0, 20)
        : null;

    if (title.length < 2) {
      return NextResponse.json(
        { detail: "Informe o nome do jogo." },
        { status: 400 }
      );
    }
    if (!isSafeLaunchUri(launchUri)) {
      return NextResponse.json(
        {
          detail:
            "Protocolo inválido. Use steam://, com.epicgames.launcher://, goggalaxy://, riotclient:// ou https://.",
        },
        { status: 400 }
      );
    }

    const sql = getSql();
    const [created] = await sql`
      INSERT INTO pulse_game_shortcuts (user_id, title, platform, launch_uri, accent_color, steam_app_id)
      VALUES (${user.id}::uuid, ${title}, ${platform}, ${launchUri}, ${accentColor}, ${steamAppId})
      RETURNING id, title, platform, launch_uri, accent_color, steam_app_id
    `;

    return NextResponse.json(
      {
        game: {
          id: created.id as string,
          title: created.title as string,
          platform: created.platform as GamePlatform,
          launchUri: created.launch_uri as string,
          accentColor: created.accent_color as string,
          steamAppId: (created.steam_app_id as string | null) ?? null,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/games error:", err);
    return NextResponse.json(
      { detail: "Não foi possível salvar o jogo." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ detail: "ID obrigatório." }, { status: 400 });
  }

  const sql = getSql();
  await sql`
    DELETE FROM pulse_game_shortcuts
    WHERE id = ${id}::uuid AND user_id = ${user.id}::uuid
  `;
  return NextResponse.json({ ok: true }, { status: 200 });
}
