export type ChannelType = "text" | "voice";

export type GamePlatform =
  | "steam"
  | "epic"
  | "gog"
  | "xbox"
  | "riot"
  | "custom";

export interface PulseUser {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
  currentGame: string | null;
}

export interface ServerDto {
  id: string;
  name: string;
  iconColor: string;
  inviteCode: string;
  ownerId: string;
  role: "owner" | "member";
  memberCount: number;
}

export interface ChannelDto {
  id: string;
  serverId: string;
  name: string;
  type: ChannelType;
  position: number;
}

export interface MessageDto {
  id: string;
  channelId: string;
  userId: string;
  authorName: string;
  authorColor: string;
  authorGame: string | null;
  content: string;
  gameLaunchTitle: string | null;
  gameLaunchUri: string | null;
  createdAt: string;
}

export interface MemberDto {
  id: string;
  name: string;
  avatarColor: string;
  role: "owner" | "member";
  currentGame: string | null;
  isOnline: boolean;
}

export interface VoiceParticipantDto {
  channelId: string;
  userId: string;
  name: string;
  avatarColor: string;
  muted: boolean;
  deafened: boolean;
  screenSharing: boolean;
  currentGame: string | null;
}

export interface GameShortcutDto {
  id: string;
  title: string;
  platform: GamePlatform;
  launchUri: string;
  accentColor: string;
  steamAppId?: string | null;
}
