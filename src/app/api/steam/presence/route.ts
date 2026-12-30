import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  if (!user || !user.steamId) {
    return NextResponse.json({ synced: false, currentGame: null }, { status: 200 });
  }

  const apiKey = process.env.STEAM_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { synced: false, currentGame: user.currentGame },
      { status: 200 }
    );
  }

  try {
    const res = await fetch(
      `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${encodeURIComponent(
        apiKey
      )}&steamids=${user.steamId}`,
      { cache: "no-store" }
    );
    if (!res.ok) {
      return NextResponse.json(
        { synced: false, currentGame: user.currentGame },
        { status: 200 }
      );
    }

    const data = (await res.json()) as {
      response?: {
        players?: Array<{
          gameextrainfo?: string;
        }>;
      };
    };
    const playing = data.response?.players?.[0]?.gameextrainfo?.trim() || null;

    if (playing !== user.currentGame) {
      const sql = getSql();
      await sql`
        UPDATE pulse_users
        SET current_game = ${playing}, last_seen_at = now()
        WHERE id = ${user.id}::uuid
      `;
    }

    return NextResponse.json(
      { synced: true, currentGame: playing },
      { status: 200 }
    );
  } catch {
    return NextResponse.json(
      { synced: false, currentGame: user.currentGame },
      { status: 200 }
    );
  }
}
