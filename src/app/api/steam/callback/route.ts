import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/server/auth";
import { getSql } from "@/lib/server/db";

export const dynamic = "force-dynamic";

function resolveOrigin(req: Request): string {
  const fwdHost = req.headers.get("x-forwarded-host");
  const fwdProto = req.headers.get("x-forwarded-proto") ?? "https";
  if (fwdHost) {
    return `${fwdProto.split(",")[0].trim()}://${fwdHost.split(",")[0].trim()}`;
  }
  return new URL(req.url).origin;
}

function extractXmlTag(xml: string, tag: string): string | null {
  const m = xml.match(
    new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/${tag}>`, "i")
  );
  return m ? m[1].trim() : null;
}

async function fetchSteamProfileSummary(steamId: string): Promise<{
  persona: string;
  avatarUrl: string | null;
  profileUrl: string;
}> {
  const fallback = {
    persona: `Steam #${steamId.slice(-6)}`,
    avatarUrl: null as string | null,
    profileUrl: `https://steamcommunity.com/profiles/${steamId}/`,
  };

  const apiKey = process.env.STEAM_API_KEY?.trim();
  if (apiKey) {
    try {
      const res = await fetch(
        `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${encodeURIComponent(
          apiKey
        )}&steamids=${steamId}`
      );
      if (res.ok) {
        const data = (await res.json()) as {
          response?: {
            players?: Array<{
              personaname?: string;
              avatarfull?: string;
              profileurl?: string;
            }>;
          };
        };
        const p = data.response?.players?.[0];
        if (p) {
          return {
            persona: p.personaname ?? fallback.persona,
            avatarUrl: p.avatarfull ?? null,
            profileUrl: p.profileurl ?? fallback.profileUrl,
          };
        }
      }
    } catch {
      // fallback para XML público
    }
  }

  try {
    const res = await fetch(
      `https://steamcommunity.com/profiles/${steamId}/?xml=1`,
      { headers: { "User-Agent": "PulseLauncher/1.0" } }
    );
    if (res.ok) {
      const xml = await res.text();
      const persona = extractXmlTag(xml, "steamID");
      const avatar = extractXmlTag(xml, "avatarFull");
      if (persona) {
        return {
          persona,
          avatarUrl: avatar,
          profileUrl: fallback.profileUrl,
        };
      }
    }
  } catch {
    // noop
  }

  return fallback;
}

export async function GET(req: Request) {
  const origin = resolveOrigin(req);
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.redirect(`${origin}/?steam=auth_required`);
  }

  try {
    const url = new URL(req.url);
    const params = url.searchParams;

    if (params.get("openid.mode") !== "id_res") {
      return NextResponse.redirect(`${origin}/?steam=cancelled`);
    }

    // Valida assinatura OpenID diretamente nos servidores oficiais da Steam
    const verifyParams = new URLSearchParams();
    params.forEach((v, k) => verifyParams.set(k, v));
    verifyParams.set("openid.mode", "check_authentication");

    const verifyRes = await fetch("https://steamcommunity.com/openid/login", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: verifyParams.toString(),
    });
    const verifyText = await verifyRes.text();
    if (!verifyText.includes("is_valid:true")) {
      return NextResponse.redirect(`${origin}/?steam=invalid`);
    }

    const claimedId = params.get("openid.claimed_id") ?? "";
    const match = claimedId.match(/\/id\/(\d{17})$/) ?? claimedId.match(/(\d{17})$/);
    if (!match) {
      return NextResponse.redirect(`${origin}/?steam=invalid`);
    }
    const steamId = match[1];

    const summary = await fetchSteamProfileSummary(steamId);
    const sql = getSql();
    await sql`
      UPDATE pulse_users
      SET steam_id = ${steamId},
          steam_persona = ${summary.persona},
          steam_avatar_url = ${summary.avatarUrl},
          steam_profile_url = ${summary.profileUrl}
      WHERE id = ${user.id}::uuid
    `;

    return NextResponse.redirect(`${origin}/?steam=connected`);
  } catch (err) {
    console.error("GET /api/steam/callback error:", err);
    return NextResponse.redirect(`${origin}/?steam=error`);
  }
}
