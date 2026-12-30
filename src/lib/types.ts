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
  steamId?: string | null;
  steamPersona?: string | null;
  steamAvatarUrl?: string | null;
  steamProfileUrl?: string | null;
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

export interface MessageReactionDto {
  emoji: string;
  count: number;
  reactedByMe: boolean;
}

export interface MessageReplyPreviewDto {
  id: string;
  authorName: string;
  content: string;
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
  replyToId: string | null;
  replyTo: MessageReplyPreviewDto | null;
  editedAt: string | null;
  reactions: MessageReactionDto[];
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
  serverMuted?: boolean;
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
  heroUrl?: string | null;
  coverUrl?: string | null;
  notes?: string;
  lastPlayedAt?: string | null;
  playtimeMinutes?: number;
}

export interface SteamSearchResult {
  appId: string;
  title: string;
  coverUrl: string;
  heroUrl: string;
  iconUrl: string;
}
