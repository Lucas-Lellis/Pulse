import { describe, expect, it } from "vitest";
import {
  buildSteamLaunchUri,
  GAME_PRESETS,
  isSafeLaunchUri,
} from "@/lib/games-presets";
import {
  createSessionToken,
  hashPassword,
  isValidEmail,
  normalizeEmail,
  verifyPassword,
  verifySessionToken,
} from "@/lib/server/auth";

describe("Pulse Auth & Session", () => {
  it("gera e valida hash scrypt de senha corretamente", () => {
    const hash = hashPassword("SquadPulse2026!");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(verifyPassword("SquadPulse2026!", hash)).toBe(true);
    expect(verifyPassword("senha-errada", hash)).toBe(false);
  });

  it("assina e valida tokens de sessão HMAC-SHA256", () => {
    const token = createSessionToken("user-pulse-1");
    expect(verifySessionToken(token)).toBe("user-pulse-1");
    expect(verifySessionToken(`${token}x`)).toBeNull();
  });

  it("normaliza e valida e-mails corretamente", () => {
    expect(normalizeEmail("  Lucas@Pulse.GG ")).toBe("lucas@pulse.gg");
    expect(isValidEmail("lucas@pulse.gg")).toBe(true);
    expect(isValidEmail("invalido")).toBe(false);
  });
});

describe("Pulse Game Launcher Protocols", () => {
  it("aceita protocolos seguros de launchers de PC e bloqueia esquemas perigosos", () => {
    expect(isSafeLaunchUri("steam://rungameid/292030")).toBe(true);
    expect(isSafeLaunchUri("com.epicgames.launcher://apps/test")).toBe(true);
    expect(isSafeLaunchUri("riotclient://")).toBe(true);
    expect(isSafeLaunchUri("javascript:alert(1)")).toBe(false);
    expect(isSafeLaunchUri("file:///C:/Windows/cmd.exe")).toBe(false);
  });

  it("monta URI Steam limpa a partir do App ID", () => {
    expect(buildSteamLaunchUri("292030")).toBe("steam://rungameid/292030");
    expect(buildSteamLaunchUri("abc")).toBe("");
    expect(GAME_PRESETS.length).toBeGreaterThanOrEqual(6);
  });
});
