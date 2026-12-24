export type FilterKey = 'original' | 'clarendon' | 'gingham' | 'moon' | 'lark' | 'warm';
export type AspectKey = '4:5' | '1:1' | '16:9';

export interface PostMedia {
  url: string;
  filter: FilterKey;
  aspect: AspectKey;
  alt: string;
}

export interface UserSummary {
  id: string;
  name: string;
  handle: string;
  bio: string;
  website?: string;
  avatarColor: string;
  avatarUrl?: string | null;
  initials: string;
  verified: boolean;
  followersCount: number;
  followingCount: number;
  postsCount?: number;
  isFollowing?: boolean;
  hasActiveStory?: boolean;
  hasUnseenStory?: boolean;
}

export interface UserSession extends UserSummary {
  email: string;
  theme: 'light' | 'dark';
  unreadMessages: number;
  unreadNotifications: number;
}

export interface PostSummary {
  id: string;
  authorId: string;
  caption: string;
  location: string;
  category: string;
  isReel: boolean;
  audioLabel: string;
  media: PostMedia[];
  hashtags: string[];
  likesCount: number;
  commentsCount: number;
  isLiked: boolean;
  isSaved: boolean;
  savedCollectionIds: string[];
  createdAt: string;
  author: UserSummary;
}

export interface CommentItem {
  id: string;
  postId: string;
  parentId: string | null;
  body: string;
  likesCount: number;
  isLiked: boolean;
  createdAt: string;
  author: {
    id: string;
    name: string;
    handle: string;
    avatarColor: string;
    initials: string;
    verified: boolean;
  };
}

export interface PostDetail extends PostSummary {
  comments: CommentItem[];
}

export interface StoryItem {
  id: string;
  authorId: string;
  mediaUrl: string;
  filter: FilterKey;
  caption: string;
  createdAt: string;
  expiresAt: string;
  isSeen: boolean;
  isLiked: boolean;
  likesCount: number;
}

export interface StoryRingGroup {
  author: UserSummary;
  items: StoryItem[];
  hasUnseen: boolean;
  latestAt: string;
}

export interface Collection {
  id: string;
  name: string;
  isDefault: boolean;
  postsCount: number;
  postIds: string[];
  previewImages: string[];
  updatedAt: string;
}

export interface MessageItem {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  sharedPost: {
    id: string;
    authorHandle: string;
    caption: string;
    coverUrl: string;
  } | null;
  createdAt: string;
}

export interface ConversationSummary {
  id: string;
  peer: UserSummary;
  lastMessage: string;
  lastMessageAt: string | null;
  unreadCount: number;
}

export interface NotificationItem {
  id: string;
  type: 'like' | 'comment' | 'follow' | 'story_like' | 'story_reply';
  actor: {
    id: string;
    name: string;
    handle: string;
    avatarColor: string;
    initials: string;
    verified: boolean;
  };
  postId: string | null;
  postCover: string | null;
  text: string;
  isRead: boolean;
  createdAt: string;
}

export interface FeedResponse {
  items: PostSummary[];
  nextCursor: string | null;
  latencyMs: number;
}

export interface SearchResponse {
  users: UserSummary[];
  posts: PostSummary[];
  hashtags: { tag: string; count: number }[];
  latencyMs: number;
}

export interface BootstrapPayload {
  user: UserSession | null;
  feed: FeedResponse;
  exploreCategories: { slug: string; label: string; count: number }[];
  stories: StoryRingGroup[];
  suggestions: UserSummary[];
  collections: Collection[];
  conversations: ConversationSummary[];
  notifications: NotificationItem[];
  engineStats: {
    journalMode: string;
    ftsEnabled: boolean;
    postsIndexed: number;
    usersCount: number;
    storiesCount: number;
    messagesCount: number;
    transport: string;
  };
}

export interface RpcRequest {
  id: number;
  method: string;
  params?: Record<string, unknown>;
  token?: string | null;
}

export interface RpcResponse<T = unknown> {
  id: number;
  ok: boolean;
  data?: T;
  error?: string;
  ms?: number;
}

export interface RpcEvent {
  event:
    | 'post_created'
    | 'post_deleted'
    | 'like_updated'
    | 'comment_added'
    | 'follow_updated'
    | 'story_created'
    | 'dm_message'
    | 'notification_created';
  payload: Record<string, unknown>;
  targetUserIds?: string[];
}
