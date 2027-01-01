export type ChannelType = "text" | "voice";

export type GamePlatform =
  | "steam"
  | "epic"
  | "gog"
  | "xbox"
  | "riot"
  | "custom";

export type PresenceStatus = "online" | "idle" | "dnd" | "invisible";

export interface PulseUser {
  id: string;
  name: string;
  email: string;
  avatarColor: string;
  avatarUrl?: string | null;
  bannerColor?: string | null;
  bio?: string | null;
  presenceStatus?: PresenceStatus;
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
  iconUrl?: string | null;
  inviteCode: string;
  ownerId: string;
  role: "owner" | "member";
  memberCount: number;
}

export interface ChannelDto {
  id: string;
  serverId: string;
  name: string;
  topic?: string | null;
  allowedRoleId?: string | null;
  lastMessageAt?: string | null;
  type: ChannelType;
  position: number;
}

export interface PollOptionDto {
  index: number;
  label: string;
  votes: number;
  votedByMe: boolean;
}

export interface PollDto {
  id: string;
  question: string;
  totalVotes: number;
  options: PollOptionDto[];
}

export interface ServerRoleDto {
  id: string;
  serverId: string;
  name: string;
  color: string;
  position: number;
}

export interface SquadEventDto {
  id: string;
  serverId: string;
  creatorId: string;
  creatorName: string;
  title: string;
  gameTitle: string | null;
  startsAt: string;
  goingCount: number;
  maybeCount: number;
  myRsvp: "going" | "maybe" | "declined" | null;
  goingNames: string[];
}

export interface CustomSoundDto {
  id: string;
  serverId: string;
  name: string;
  emoji: string;
  audioData: string;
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
  imageUrl?: string | null;
  attachmentName?: string | null;
  attachmentUrl?: string | null;
  poll?: PollDto | null;
  pinned?: boolean;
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
  avatarUrl?: string | null;
  bannerColor?: string | null;
  bio?: string | null;
  presenceStatus?: PresenceStatus;
  role: "owner" | "member";
  customRoles?: ServerRoleDto[];
  steamProfileUrl?: string | null;
  steamPersona?: string | null;
  currentGame: string | null;
  isOnline: boolean;
}

export interface WatchPartyState {
  videoId?: string;
  provider: "youtube" | "twitch" | "vimeo" | "video" | "iframe";
  embedUrl: string;
  rawUrl: string;
  title?: string;
  playing: boolean;
  startedBy: string;
  updatedAt: string;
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

export interface FriendDto {
  friendshipId: string;
  userId: string;
  name: string;
  email: string;
  avatarColor: string;
  currentGame: string | null;
  isOnline: boolean;
  status: "accepted" | "pending_incoming" | "pending_outgoing";
  createdAt: string;
}

export interface DmThreadDto {
  id: string;
  peerId: string;
  peerName: string;
  peerColor: string;
  peerGame: string | null;
  peerOnline: boolean;
  lastMessage: string | null;
  lastMessageAt: string | null;
  createdAt: string;
}

export interface DmMessageDto {
  id: string;
  threadId: string;
  senderId: string;
  senderName: string;
  senderColor: string;
  content: string;
  imageUrl?: string | null;
  createdAt: string;
}
