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

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.redirect(new URL("/", resolveOrigin(req)));
  }

  const origin = resolveOrigin(req);
  const returnTo = `${origin}/api/steam/callback`;

  const params = new URLSearchParams({
    "openid.ns": "http://specs.openid.net/auth/2.0",
    "openid.mode": "checkid_setup",
    "openid.return_to": returnTo,
    "openid.realm": origin,
    "openid.identity": "http://specs.openid.net/auth/2.0/identifier_select",
    "openid.claimed_id": "http://specs.openid.net/auth/2.0/identifier_select",
  });

  return NextResponse.redirect(
    `https://steamcommunity.com/openid/login?${params.toString()}`
  );
}

export async function DELETE() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ detail: "Não autenticado." }, { status: 401 });
  }

  const sql = getSql();
  const [updated] = await sql`
    UPDATE pulse_users
    SET steam_id = NULL,
        steam_persona = NULL,
        steam_avatar_url = NULL,
        steam_profile_url = NULL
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
        steamId: null,
        steamPersona: null,
        steamAvatarUrl: null,
        steamProfileUrl: null,
      },
    },
    { status: 200 }
  );
}
