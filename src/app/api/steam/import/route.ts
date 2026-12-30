import { NextResponse } from "next/server";
import { buildSteamLaunchUri } from "@/lib/games-presets";
import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";
import type { GamePlatform, GameShortcutDto } from "@/lib/types";

export const dynamic = "force-dynamic";

interface OwnedSteamGame {
  appId: string;
  title: string;
  playtimeMinutes: number;
}

async function fetchOwnedSteamGames(steamId: string): Promise<{
  games: OwnedSteamGame[];
  privateError?: boolean;
  missingApiKey?: boolean;
}> {
  const apiKey = process.env.STEAM_API_KEY?.trim();

  if (apiKey) {
    const res = await fetch(
      `https://api.steampowered.com/IPlayerService/GetOwnedGames/v0001/?key=${encodeURIComponent(
        apiKey
      )}&steamid=${steamId}&include_appinfo=1&include_played_free_games=1&format=json`
    );
    if (res.ok) {
      const data = (await res.json()) as {
        response?: {
          games?: Array<{
            appid: number;
            name?: string;
            playtime_forever?: number;
          }>;
        };
      };
      const list = data.response?.games;
      if (!list || list.length === 0) {
        return { games: [], privateError: true };
      }
      return {
        games: list
          .filter((g) => g.appid && g.name)
          .map((g) => ({
            appId: String(g.appid),
            title: String(g.name).slice(0, 80),
            playtimeMinutes: Number(g.playtime_forever ?? 0),
          }))
          .sort((a, b) => b.playtimeMinutes - a.playtimeMinutes),
      };
    }
  }

  // Fallback público sem STEAM_API_KEY (a Steam agora redireciona /games/ para Sign In sem API Key)
  const xmlRes = await fetch(
    `https://steamcommunity.com/profiles/${steamId}/games/?tab=all&xml=1`,
    { headers: { "User-Agent": "PulseLauncher/1.0" } }
  );
  if (!xmlRes.ok) {
    return { games: [], privateError: true };
  }
  const xml = await xmlRes.text();
  if (xml.includes("<title>Steam Community :: Sign In</title>")) {
    return { games: [], missingApiKey: true };
  }
  if (xml.includes("<error>") || !xml.includes("<game>")) {
    return { games: [], privateError: true };
  }

  const parsed: OwnedSteamGame[] = [];
  const gameBlocks = xml.match(/<game>[\s\S]*?<\/game>/gi) ?? [];
  for (const block of gameBlocks) {
    const appMatch = block.match(/<appID>(\d+)<\/appID>/i);
    const nameMatch = block.match(
      /<name>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/name>/i
    );
    const hoursMatch = block.match(/<hoursOnRecord>([\d.,]+)<\/hoursOnRecord>/i);
    if (!appMatch || !nameMatch) continue;
    const rawHours = hoursMatch
      ? Number(hoursMatch[1].replace(/,/g, ""))
      : 0;
    parsed.push({
      appId: appMatch[1],
      title: nameMatch[1].trim().slice(0, 80),
      playtimeMinutes: Number.isFinite(rawHours)
        ? Math.round(rawHours * 60)
        : 0,
    });
  }

  parsed.sort((a, b) => b.playtimeMinutes - a.playtimeMinutes);
  return { games: parsed };
}

export async function POST() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }
  if (!user.steamId) {
    return NextResponse.json(
      { detail: "Conecte sua conta Steam primeiro." },
      { status: 400 }
    );
  }

  try {
    const {
      games: steamGames,
      privateError,
      missingApiKey,
    } = await fetchOwnedSteamGames(user.steamId);
    if (missingApiKey) {
      return NextResponse.json(
        {
          detail:
            "A Steam passou a exigir STEAM_API_KEY gratuita (steamcommunity.com/dev/apikey) configurada no servidor para importar a biblioteca.",
        },
        { status: 400 }
      );
    }
    if (privateError || steamGames.length === 0) {
      return NextResponse.json(
        {
          detail:
            "A Steam não retornou seus jogos. Verifique se 'Detalhes dos jogos' está como Público nas configurações de privacidade da Steam.",
        },
        { status: 400 }
      );
    }

    const sql = getSql();
    const existingRows = await sql`
      SELECT id, steam_app_id FROM pulse_game_shortcuts
      WHERE user_id = ${user.id}::uuid
    `;
    const existingByAppId = new Map<string, string>();
    for (const r of existingRows) {
      if (r.steam_app_id) {
        existingByAppId.set(String(r.steam_app_id), r.id as string);
      }
    }

    // Importa até os 30 jogos mais jogados (e atualiza horas jogadas dos que já estão na biblioteca)
    const topGames = steamGames.slice(0, 30);
    let importedCount = 0;

    for (const g of topGames) {
      const existingId = existingByAppId.get(g.appId);
      if (existingId) {
        await sql`
          UPDATE pulse_game_shortcuts
          SET playtime_minutes = ${g.playtimeMinutes}
          WHERE id = ${existingId}::uuid AND user_id = ${user.id}::uuid
        `;
      } else {
        await sql`
          INSERT INTO pulse_game_shortcuts (
            user_id, title, platform, launch_uri, accent_color, steam_app_id, hero_url, cover_url, playtime_minutes
          )
          VALUES (
            ${user.id}::uuid,
            ${g.title},
            'steam',
            ${buildSteamLaunchUri(g.appId)},
            '#0066FF',
            ${g.appId},
            ${`https://cdn.cloudflare.steamstatic.com/steam/apps/${g.appId}/library_hero.jpg`},
            ${`https://cdn.cloudflare.steamstatic.com/steam/apps/${g.appId}/header.jpg`},
            ${g.playtimeMinutes}
          )
        `;
        importedCount += 1;
      }
    }

    const updatedRows = await sql`
      SELECT id, title, platform, launch_uri, accent_color, steam_app_id, hero_url, cover_url, notes, last_played_at, playtime_minutes
      FROM pulse_game_shortcuts
      WHERE user_id = ${user.id}::uuid
      ORDER BY last_played_at DESC NULLS LAST, playtime_minutes DESC, created_at ASC
    `;

    const games: GameShortcutDto[] = updatedRows.map((r) => ({
      id: r.id as string,
      title: r.title as string,
      platform: r.platform as GamePlatform,
      launchUri: r.launch_uri as string,
      accentColor: r.accent_color as string,
      steamAppId: (r.steam_app_id as string | null) ?? null,
      heroUrl: (r.hero_url as string | null) ?? null,
      coverUrl: (r.cover_url as string | null) ?? null,
      notes: (r.notes as string | null) ?? "",
      lastPlayedAt: r.last_played_at ? String(r.last_played_at) : null,
      playtimeMinutes: Number(r.playtime_minutes ?? 0),
    }));

    return NextResponse.json(
      { importedCount, totalSteamGames: steamGames.length, games },
      { status: 200 }
    );
  } catch (err) {
    console.error("POST /api/steam/import error:", err);
    return NextResponse.json(
      { detail: "Erro ao importar biblioteca da Steam." },
      { status: 500 }
    );
  }
}
