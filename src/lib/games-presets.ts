import type { GamePlatform } from "@/lib/types";

export interface GamePreset {
  title: string;
  platform: GamePlatform;
  launchUri: string;
  accentColor: string;
  steamAppId?: string;
}

export const GAME_PRESETS: GamePreset[] = [
  {
    title: "The Witcher 3: Wild Hunt",
    platform: "steam",
    launchUri: "steam://rungameid/292030",
    accentColor: "#F83A3A",
    steamAppId: "292030",
  },
  {
    title: "Counter-Strike 2",
    platform: "steam",
    launchUri: "steam://rungameid/730",
    accentColor: "#F59E0B",
    steamAppId: "730",
  },
  {
    title: "Monster Hunter: World",
    platform: "steam",
    launchUri: "steam://rungameid/582010",
    accentColor: "#22C55E",
    steamAppId: "582010",
  },
  {
    title: "SnowRunner",
    platform: "steam",
    launchUri: "steam://rungameid/1465360",
    accentColor: "#0EA5E9",
    steamAppId: "1465360",
  },
  {
    title: "Elden Ring",
    platform: "steam",
    launchUri: "steam://rungameid/1245620",
    accentColor: "#FFB74A",
    steamAppId: "1245620",
  },
  {
    title: "Grand Theft Auto V",
    platform: "steam",
    launchUri: "steam://rungameid/271590",
    accentColor: "#22C55E",
    steamAppId: "271590",
  },
  {
    title: "Valorant",
    platform: "riot",
    launchUri: "riotclient://",
    accentColor: "#F43F5E",
  },
  {
    title: "Epic Games Launcher",
    platform: "epic",
    launchUri: "com.epicgames.launcher://",
    accentColor: "#0066FF",
  },
];

export const SAFE_LAUNCH_PROTOCOLS = [
  "steam://",
  "com.epicgames.launcher://",
  "goggalaxy://",
  "ms-xbl-",
  "xbox://",
  "battlenet://",
  "riotclient://",
  "uplay://",
  "origin://",
  "https://",
] as const;

export function isSafeLaunchUri(uri: string): boolean {
  const clean = uri.trim().toLowerCase();
  if (!clean || clean.length > 300) return false;
  return SAFE_LAUNCH_PROTOCOLS.some((prefix) => clean.startsWith(prefix));
}

export function buildSteamLaunchUri(appId: string): string {
  const digits = appId.replace(/[^0-9]/g, "");
  return digits ? `steam://rungameid/${digits}` : "";
}
