import crypto from "crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { getSql } from "@/lib/server/db";
import type { PulseUser } from "@/lib/types";

export const SESSION_COOKIE_NAME = "pulse_session";
const SESSION_TTL_SEC = 60 * 60 * 24 * 30;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function getSecret(): string {
  const envSecret = process.env.AUTH_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) return envSecret;
  if (process.env.DATABASE_URL) {
    return crypto
      .createHash("sha256")
      .update(`pulse_secret_${process.env.DATABASE_URL}`)
      .digest("hex");
  }
  return "dev-pulse-session-secret-change-in-prod";
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(raw: string): boolean {
  const e = normalizeEmail(raw);
  return e.length >= 5 && e.length <= 254 && EMAIL_REGEX.test(e);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, expectedHex] = parts;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function createSessionToken(userId: string): string {
  const payload = {
    uid: userId,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as { uid?: string; exp?: number };
    if (!payload.uid || typeof payload.exp !== "number") return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload.uid;
  } catch {
    return null;
  }
}

export function isSecureRequest(req: Request): boolean {
  const proto = req.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0].trim() === "https";
  try {
    return new URL(req.url).protocol === "https:";
  } catch {
    return false;
  }
}

export function attachSessionCookie(
  res: NextResponse,
  userId: string,
  req: Request
): void {
  res.cookies.set(SESSION_COOKIE_NAME, createSessionToken(userId), {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureRequest(req),
    path: "/",
    maxAge: SESSION_TTL_SEC,
  });
}

export function clearSessionCookie(res: NextResponse, req: Request): void {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isSecureRequest(req),
    path: "/",
    maxAge: 0,
  });
}

export async function getSessionUser(): Promise<PulseUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  const userId = verifySessionToken(token);
  if (!userId) return null;

  try {
    const sql = getSql();
    const rows = await sql`
      UPDATE pulse_users
      SET last_seen_at = now()
      WHERE id = ${userId}::uuid
      RETURNING id, name, email, avatar_color, avatar_url, banner_color, bio, presence_status, current_game, steam_id, steam_persona, steam_avatar_url, steam_profile_url
    `;
    if (rows.length === 0) return null;
    const r = rows[0];
    return {
      id: r.id as string,
      name: r.name as string,
      email: r.email as string,
      avatarColor: r.avatar_color as string,
      avatarUrl: (r.avatar_url as string | null) ?? null,
      bannerColor: (r.banner_color as string | null) ?? null,
      bio: (r.bio as string | null) ?? null,
      presenceStatus:
        (r.presence_status as PulseUser["presenceStatus"]) ?? "online",
      currentGame: (r.current_game as string | null) ?? null,
      steamId: (r.steam_id as string | null) ?? null,
      steamPersona: (r.steam_persona as string | null) ?? null,
      steamAvatarUrl: (r.steam_avatar_url as string | null) ?? null,
      steamProfileUrl: (r.steam_profile_url as string | null) ?? null,
    };
  } catch {
    return null;
  }
}

export function generateInviteCode(): string {
  return crypto.randomBytes(4).toString("hex").toUpperCase();
}
