import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/auth";
import type { SteamSearchResult } from "@/lib/types";

export const dynamic = "force-dynamic";

interface SteamStoreItem {
  id: number;
  name: string;
  tiny_image?: string;
}

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const query = (searchParams.get("q") ?? "").trim().slice(0, 80);
  if (query.length < 2) {
    return NextResponse.json({ results: [] }, { status: 200 });
  }

  try {
    const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(
      query
    )}&l=portuguese&cc=BR`;
    const res = await fetch(url, {
      headers: { "User-Agent": "PulseLauncher/1.0" },
      next: { revalidate: 300 },
    });
    if (!res.ok) {
      return NextResponse.json({ results: [] }, { status: 200 });
    }

    const data = (await res.json()) as { items?: SteamStoreItem[] };
    const results: SteamSearchResult[] = (data.items ?? [])
      .slice(0, 8)
      .map((item) => {
        const appId = String(item.id);
        return {
          appId,
          title: item.name,
          coverUrl: `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/header.jpg`,
          heroUrl: `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/library_hero.jpg`,
          iconUrl:
            item.tiny_image ??
            `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/capsule_231x87.jpg`,
        };
      });

    return NextResponse.json({ results }, { status: 200 });
  } catch (err) {
    console.error("GET /api/games/search error:", err);
    return NextResponse.json({ results: [] }, { status: 200 });
  }
}
