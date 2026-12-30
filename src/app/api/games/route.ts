import { NextResponse } from "next/server";
import { isSafeLaunchUri } from "@/lib/games-presets";
import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";
import type { GamePlatform, GameShortcutDto } from "@/lib/types";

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

function isSafeImageUrl(val: unknown): string | null {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
    return trimmed.slice(0, 500);
  }
  return null;
}

function mapGameRow(r: Record<string, unknown>): GameShortcutDto {
  const steamAppId = (r.steam_app_id as string | null) ?? null;
  const defaultHero = steamAppId
    ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${steamAppId}/library_hero.jpg`
    : null;
  const defaultCover = steamAppId
    ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${steamAppId}/header.jpg`
    : null;
  return {
    id: r.id as string,
    title: r.title as string,
    platform: r.platform as GamePlatform,
    launchUri: r.launch_uri as string,
    accentColor: r.accent_color as string,
    steamAppId,
    heroUrl: (r.hero_url as string | null) ?? defaultHero,
    coverUrl: (r.cover_url as string | null) ?? defaultCover,
    notes: (r.notes as string | null) ?? "",
    lastPlayedAt: r.last_played_at ? String(r.last_played_at) : null,
    playtimeMinutes: Number(r.playtime_minutes ?? 0),
  };
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  const sql = getSql();
  const rows = await sql`
    SELECT id, title, platform, launch_uri, accent_color, steam_app_id, hero_url, cover_url, notes, last_played_at, playtime_minutes
    FROM pulse_game_shortcuts
    WHERE user_id = ${user.id}::uuid
    ORDER BY last_played_at DESC NULLS LAST, playtime_minutes DESC, created_at ASC
  `;

  return NextResponse.json(
    { games: rows.map((r) => mapGameRow(r as Record<string, unknown>)) },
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
      heroUrl?: string | null;
      coverUrl?: string | null;
      notes?: string;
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
    const heroUrl =
      isSafeImageUrl(body.heroUrl) ??
      (steamAppId
        ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${steamAppId}/library_hero.jpg`
        : null);
    const coverUrl =
      isSafeImageUrl(body.coverUrl) ??
      (steamAppId
        ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${steamAppId}/header.jpg`
        : null);
    const notes = String(body.notes ?? "").trim().slice(0, 1000);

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
      INSERT INTO pulse_game_shortcuts (user_id, title, platform, launch_uri, accent_color, steam_app_id, hero_url, cover_url, notes)
      VALUES (${user.id}::uuid, ${title}, ${platform}, ${launchUri}, ${accentColor}, ${steamAppId}, ${heroUrl}, ${coverUrl}, ${notes})
      RETURNING id, title, platform, launch_uri, accent_color, steam_app_id, hero_url, cover_url, notes, last_played_at
    `;

    return NextResponse.json(
      { game: mapGameRow(created as Record<string, unknown>) },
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

export async function PATCH(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      id?: string;
      title?: string;
      launchUri?: string;
      heroUrl?: string | null;
      coverUrl?: string | null;
      notes?: string;
      markPlayed?: boolean;
    };

    const id = String(body.id ?? "").trim();
    if (!id) {
      return NextResponse.json({ detail: "ID obrigatório." }, { status: 400 });
    }

    const sql = getSql();
    const [existing] = await sql`
      SELECT id, title, platform, launch_uri, accent_color, steam_app_id, hero_url, cover_url, notes, last_played_at
      FROM pulse_game_shortcuts
      WHERE id = ${id}::uuid AND user_id = ${user.id}::uuid
      LIMIT 1
    `;
    if (!existing) {
      return NextResponse.json(
        { detail: "Jogo não encontrado." },
        { status: 404 }
      );
    }

    const nextTitle =
      body.title !== undefined
        ? String(body.title).trim().slice(0, 80) || (existing.title as string)
        : (existing.title as string);
    const nextUri =
      body.launchUri !== undefined && isSafeLaunchUri(String(body.launchUri))
        ? String(body.launchUri).trim()
        : (existing.launch_uri as string);
    const nextHero =
      body.heroUrl !== undefined
        ? isSafeImageUrl(body.heroUrl)
        : (existing.hero_url as string | null);
    const nextCover =
      body.coverUrl !== undefined
        ? isSafeImageUrl(body.coverUrl)
        : (existing.cover_url as string | null);
    const nextNotes =
      body.notes !== undefined
        ? String(body.notes).slice(0, 1000)
        : ((existing.notes as string | null) ?? "");

    const [updated] = body.markPlayed
      ? await sql`
          UPDATE pulse_game_shortcuts
          SET title = ${nextTitle},
              launch_uri = ${nextUri},
              hero_url = ${nextHero},
              cover_url = ${nextCover},
              notes = ${nextNotes},
              last_played_at = now()
          WHERE id = ${id}::uuid AND user_id = ${user.id}::uuid
          RETURNING id, title, platform, launch_uri, accent_color, steam_app_id, hero_url, cover_url, notes, last_played_at
        `
      : await sql`
          UPDATE pulse_game_shortcuts
          SET title = ${nextTitle},
              launch_uri = ${nextUri},
              hero_url = ${nextHero},
              cover_url = ${nextCover},
              notes = ${nextNotes}
          WHERE id = ${id}::uuid AND user_id = ${user.id}::uuid
          RETURNING id, title, platform, launch_uri, accent_color, steam_app_id, hero_url, cover_url, notes, last_played_at
        `;

    return NextResponse.json(
      { game: mapGameRow(updated as Record<string, unknown>) },
      { status: 200 }
    );
  } catch (err) {
    console.error("PATCH /api/games error:", err);
    return NextResponse.json(
      { detail: "Não foi possível atualizar o jogo." },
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
