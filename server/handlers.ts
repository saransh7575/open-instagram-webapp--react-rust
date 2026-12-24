import crypto from 'crypto';
import {
  createSessionToken,
  db,
  extractHashtagsFromCaption,
  hashPassword,
  hashToken,
  pairUsers,
  syncPostFts,
  verifyPassword,
} from './db.ts';
import type {
  AspectKey,
  BootstrapPayload,
  Collection,
  CommentItem,
  ConversationSummary,
  FilterKey,
  MessageItem,
  NotificationItem,
  PostDetail,
  PostMedia,
  PostSummary,
  RpcEvent,
  RpcRequest,
  RpcResponse,
  StoryRingGroup,
  UserSession,
  UserSummary,
} from '../shared/types.ts';

export type BroadcastFn = (event: RpcEvent) => void;

const ALLOWED_FILTERS = new Set<FilterKey>(['original', 'clarendon', 'gingham', 'moon', 'lark', 'warm']);
const ALLOWED_ASPECTS = new Set<AspectKey>(['4:5', '1:1', '16:9']);

function safeMediaUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/src/assets/')) return trimmed;
  if (trimmed.startsWith('/api/uploads/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return trimmed;
  } catch {
    return null;
  }
  return null;
}

function safeWebsiteUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim().slice(0, 120);
  if (!trimmed) return '';
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return '';
  return trimmed;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function getUserFromToken(token?: string | null): UserSession | null {
  if (!token || typeof token !== 'string') return null;
  const tokenHash = hashToken(token);
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.handle, u.email, u.bio, u.website, u.avatar_color, u.avatar_url,
              u.initials, u.verified, u.theme, u.followers_count, u.following_count,
              (SELECT COUNT(*) FROM posts p WHERE p.author_id = u.id) AS posts_count,
              (SELECT COUNT(*) FROM notifications n WHERE n.user_id = u.id AND n.is_read = 0) AS unread_notifications,
              (SELECT COUNT(*) FROM messages m
               JOIN conversations c ON c.id = m.conversation_id
               WHERE (c.user_a = u.id OR c.user_b = u.id) AND m.sender_id != u.id AND m.is_read = 0) AS unread_messages
       FROM sessions sess
       JOIN users u ON u.id = sess.user_id
       WHERE sess.token_hash = ? AND sess.expires_at > datetime('now')`
    )
    .get(tokenHash) as Record<string, unknown> | undefined;

  if (!row) return null;
  return {
    id: String(row.id),
    name: String(row.name),
    handle: String(row.handle),
    email: String(row.email),
    bio: String(row.bio),
    website: String(row.website || ''),
    avatarColor: String(row.avatar_color),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    initials: String(row.initials),
    verified: Boolean(row.verified),
    theme: row.theme === 'dark' ? 'dark' : 'light',
    followersCount: Number(row.followers_count),
    followingCount: Number(row.following_count),
    postsCount: Number(row.posts_count),
    unreadMessages: Number(row.unread_messages),
    unreadNotifications: Number(row.unread_notifications),
  };
}

function requireUser(token?: string | null): UserSession {
  const user = getUserFromToken(token);
  if (!user) throw new Error('Please sign in to continue.');
  return user;
}

const POST_SELECT = `
  SELECT p.id, p.author_id, p.caption, p.location, p.category, p.is_reel, p.audio_label,
         p.media_json, p.hashtags_json, p.likes_count, p.comments_count, p.created_at,
         u.name AS author_name, u.handle AS author_handle, u.bio AS author_bio, u.website AS author_website,
         u.avatar_color AS author_avatar_color, u.avatar_url AS author_avatar_url,
         u.initials AS author_initials, u.verified AS author_verified,
         u.followers_count AS author_followers_count, u.following_count AS author_following_count
  FROM posts p
  JOIN users u ON u.id = p.author_id
`;

function getActiveStoryStatus(authorIds: string[], viewerId: string | null): Map<string, { hasActive: boolean; hasUnseen: boolean }> {
  const map = new Map<string, { hasActive: boolean; hasUnseen: boolean }>();
  if (authorIds.length === 0) return map;
  const placeholders = authorIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT s.author_id, s.id,
              EXISTS(SELECT 1 FROM story_views sv WHERE sv.story_id = s.id AND sv.user_id = COALESCE(?, '')) AS seen
       FROM stories s
       WHERE s.author_id IN (${placeholders}) AND s.expires_at > datetime('now')`
    )
    .all(viewerId, ...authorIds) as { author_id: string; id: string; seen: number }[];

  for (const r of rows) {
    const curr = map.get(r.author_id) ?? { hasActive: false, hasUnseen: false };
    curr.hasActive = true;
    if (!r.seen) curr.hasUnseen = true;
    map.set(r.author_id, curr);
  }
  return map;
}

function hydratePosts(rows: Record<string, unknown>[], viewerId: string | null): PostSummary[] {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => String(r.id));
  const authorIds = [...new Set(rows.map((r) => String(r.author_id)))];
  const storyStatus = getActiveStoryStatus(authorIds, viewerId);

  let likedSet = new Set<string>();
  const savedByPost = new Map<string, string[]>();
  let followingSet = new Set<string>();

  if (viewerId) {
    const postPh = ids.map(() => '?').join(',');
    const likedRows = db
      .prepare(`SELECT post_id FROM post_likes WHERE user_id = ? AND post_id IN (${postPh})`)
      .all(viewerId, ...ids) as { post_id: string }[];
    likedSet = new Set(likedRows.map((l) => l.post_id));

    const savedRows = db
      .prepare(
        `SELECT ci.post_id, ci.collection_id
         FROM collection_items ci
         JOIN collections c ON c.id = ci.collection_id
         WHERE c.user_id = ? AND ci.post_id IN (${postPh})`
      )
      .all(viewerId, ...ids) as { post_id: string; collection_id: string }[];
    for (const s of savedRows) {
      const arr = savedByPost.get(s.post_id) ?? [];
      arr.push(s.collection_id);
      savedByPost.set(s.post_id, arr);
    }

    const authPh = authorIds.map(() => '?').join(',');
    const followRows = db
      .prepare(`SELECT target_user_id FROM follows WHERE follower_id = ? AND target_user_id IN (${authPh})`)
      .all(viewerId, ...authorIds) as { target_user_id: string }[];
    followingSet = new Set(followRows.map((f) => f.target_user_id));
  }

  return rows.map((r) => {
    const id = String(r.id);
    const authorId = String(r.author_id);
    let media: PostMedia[] = [];
    let hashtags: string[] = [];
    try {
      media = JSON.parse(String(r.media_json)) as PostMedia[];
    } catch {
      media = [];
    }
    try {
      hashtags = JSON.parse(String(r.hashtags_json)) as string[];
    } catch {
      hashtags = [];
    }
    const savedCols = savedByPost.get(id) ?? [];
    const st = storyStatus.get(authorId);

    return {
      id,
      authorId,
      caption: String(r.caption),
      location: String(r.location || ''),
      category: String(r.category || 'photography'),
      isReel: Boolean(r.is_reel),
      audioLabel: String(r.audio_label || 'Original audio'),
      media,
      hashtags,
      likesCount: Number(r.likes_count),
      commentsCount: Number(r.comments_count),
      isLiked: likedSet.has(id),
      isSaved: savedCols.length > 0,
      savedCollectionIds: savedCols,
      createdAt: String(r.created_at),
      author: {
        id: authorId,
        name: String(r.author_name),
        handle: String(r.author_handle),
        bio: String(r.author_bio || ''),
        website: String(r.author_website || ''),
        avatarColor: String(r.author_avatar_color),
        avatarUrl: r.author_avatar_url ? String(r.author_avatar_url) : null,
        initials: String(r.author_initials),
        verified: Boolean(r.author_verified),
        followersCount: Number(r.author_followers_count),
        followingCount: Number(r.author_following_count),
        isFollowing: followingSet.has(authorId),
        hasActiveStory: Boolean(st?.hasActive),
        hasUnseenStory: Boolean(st?.hasUnseen),
      },
    };
  });
}

function getPostComments(postId: string, viewerId: string | null): CommentItem[] {
  const rows = db
    .prepare(
      `SELECT c.id, c.post_id, c.parent_id, c.body, c.likes_count, c.created_at,
              u.id AS author_id, u.name AS author_name, u.handle AS author_handle,
              u.avatar_color AS author_avatar_color, u.initials AS author_initials, u.verified AS author_verified,
              EXISTS(SELECT 1 FROM comment_likes cl WHERE cl.comment_id = c.id AND cl.user_id = COALESCE(?, '')) AS is_liked
       FROM comments c
       JOIN users u ON u.id = c.user_id
       WHERE c.post_id = ?
       ORDER BY c.created_at ASC`
    )
    .all(viewerId, postId) as Record<string, unknown>[];

  return rows.map((r) => ({
    id: String(r.id),
    postId: String(r.post_id),
    parentId: r.parent_id ? String(r.parent_id) : null,
    body: String(r.body),
    likesCount: Number(r.likes_count),
    isLiked: Boolean(r.is_liked),
    createdAt: String(r.created_at),
    author: {
      id: String(r.author_id),
      name: String(r.author_name),
      handle: String(r.author_handle),
      avatarColor: String(r.author_avatar_color),
      initials: String(r.author_initials),
      verified: Boolean(r.author_verified),
    },
  }));
}

function getPostDetail(postId: string, viewerId: string | null): PostDetail {
  const row = db
    .prepare(`${POST_SELECT} WHERE p.id = ? LIMIT 1`)
    .get(postId) as Record<string, unknown> | undefined;
  if (!row) throw new Error('Post not found.');
  const summary = hydratePosts([row], viewerId)[0];
  return {
    ...summary,
    comments: getPostComments(postId, viewerId),
  };
}

function getStoryRings(viewerId: string | null): StoryRingGroup[] {
  const rows = db
    .prepare(
      `SELECT s.id, s.author_id, s.media_url, s.filter, s.caption, s.likes_count, s.created_at, s.expires_at,
              u.name, u.handle, u.bio, u.avatar_color, u.avatar_url, u.initials, u.verified, u.followers_count, u.following_count,
              EXISTS(SELECT 1 FROM story_views sv WHERE sv.story_id = s.id AND sv.user_id = COALESCE(?, '')) AS is_seen,
              EXISTS(SELECT 1 FROM story_likes sl WHERE sl.story_id = s.id AND sl.user_id = COALESCE(?, '')) AS is_liked
       FROM stories s
       JOIN users u ON u.id = s.author_id
       WHERE s.expires_at > datetime('now')
       ORDER BY s.created_at ASC`
    )
    .all(viewerId, viewerId) as Record<string, unknown>[];

  const groups = new Map<string, StoryRingGroup>();
  for (const r of rows) {
    const authorId = String(r.author_id);
    const createdAt = String(r.created_at);
    const isSeen = viewerId ? Boolean(r.is_seen) : false;
    let group = groups.get(authorId);
    if (!group) {
      group = {
        author: {
          id: authorId,
          name: String(r.name),
          handle: String(r.handle),
          bio: String(r.bio || ''),
          avatarColor: String(r.avatar_color),
          avatarUrl: r.avatar_url ? String(r.avatar_url) : null,
          initials: String(r.initials),
          verified: Boolean(r.verified),
          followersCount: Number(r.followers_count),
          followingCount: Number(r.following_count),
          hasActiveStory: true,
          hasUnseenStory: false,
        },
        items: [],
        hasUnseen: false,
        latestAt: createdAt,
      };
      groups.set(authorId, group);
    }
    group.items.push({
      id: String(r.id),
      authorId,
      mediaUrl: String(r.media_url),
      filter: (ALLOWED_FILTERS.has(String(r.filter) as FilterKey) ? String(r.filter) : 'original') as FilterKey,
      caption: String(r.caption || ''),
      createdAt,
      expiresAt: String(r.expires_at),
      isSeen,
      isLiked: Boolean(r.is_liked),
      likesCount: Number(r.likes_count),
    });
    if (!isSeen) {
      group.hasUnseen = true;
      group.author.hasUnseenStory = true;
    }
    if (createdAt > group.latestAt) {
      group.latestAt = createdAt;
    }
  }

  return [...groups.values()].sort((a, b) => {
    if (viewerId && a.author.id === viewerId) return -1;
    if (viewerId && b.author.id === viewerId) return 1;
    if (a.hasUnseen !== b.hasUnseen) return a.hasUnseen ? -1 : 1;
    return b.latestAt.localeCompare(a.latestAt);
  });
}

function getSuggestions(viewerId: string | null): UserSummary[] {
  const rows = db
    .prepare(
      `SELECT u.id, u.name, u.handle, u.bio, u.avatar_color, u.avatar_url, u.initials, u.verified, u.followers_count, u.following_count
       FROM users u
       WHERE u.id != COALESCE(?, '')
       ORDER BY u.followers_count DESC
       LIMIT 5`
    )
    .all(viewerId) as Record<string, unknown>[];

  const followed = viewerId
    ? new Set(
        (db.prepare('SELECT target_user_id FROM follows WHERE follower_id = ?').all(viewerId) as { target_user_id: string }[]).map(
          (r) => r.target_user_id
        )
      )
    : new Set<string>();

  const stMap = getActiveStoryStatus(rows.map((r) => String(r.id)), viewerId);
  return rows.map((r) => {
    const id = String(r.id);
    const st = stMap.get(id);
    return {
      id,
      name: String(r.name),
      handle: String(r.handle),
      bio: String(r.bio || ''),
      avatarColor: String(r.avatar_color),
      avatarUrl: r.avatar_url ? String(r.avatar_url) : null,
      initials: String(r.initials),
      verified: Boolean(r.verified),
      followersCount: Number(r.followers_count),
      followingCount: Number(r.following_count),
      isFollowing: followed.has(id),
      hasActiveStory: Boolean(st?.hasActive),
      hasUnseenStory: Boolean(st?.hasUnseen),
    };
  });
}

function getCollections(userId: string | null): Collection[] {
  if (!userId) return [];
  const rows = db
    .prepare(
      `SELECT id, name, is_default, updated_at
       FROM collections
       WHERE user_id = ?
       ORDER BY is_default DESC, updated_at DESC`
    )
    .all(userId) as Record<string, unknown>[];

  return rows.map((r) => {
    const id = String(r.id);
    const items = db
      .prepare(
        `SELECT p.id, p.media_json
         FROM collection_items ci
         JOIN posts p ON p.id = ci.post_id
         WHERE ci.collection_id = ?
         ORDER BY ci.added_at DESC`
      )
      .all(id) as { id: string; media_json: string }[];

    const previews: string[] = [];
    for (const item of items) {
      if (previews.length >= 4) break;
      try {
        const media = JSON.parse(item.media_json) as PostMedia[];
        if (media[0]?.url) previews.push(media[0].url);
      } catch {
        // Skip invalid media
      }
    }
    return {
      id,
      name: String(r.name),
      isDefault: Boolean(r.is_default),
      postsCount: items.length,
      postIds: items.map((i) => i.id),
      previewImages: previews,
      updatedAt: String(r.updated_at),
    };
  });
}

function getConversations(userId: string | null): ConversationSummary[] {
  if (!userId) return [];
  const rows = db
    .prepare(
      `SELECT c.id, c.last_message, c.last_message_at,
              CASE WHEN c.user_a = ? THEN c.user_b ELSE c.user_a END AS peer_id,
              (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_id != ? AND m.is_read = 0) AS unread_count
       FROM conversations c
       WHERE c.user_a = ? OR c.user_b = ?
       ORDER BY COALESCE(c.last_message_at, c.created_at) DESC`
    )
    .all(userId, userId, userId, userId) as Record<string, unknown>[];

  const results: ConversationSummary[] = [];
  for (const r of rows) {
    const peerId = String(r.peer_id);
    const peer = db
      .prepare(
        `SELECT id, name, handle, bio, avatar_color, avatar_url, initials, verified, followers_count, following_count
         FROM users WHERE id = ?`
      )
      .get(peerId) as Record<string, unknown> | undefined;
    if (!peer) continue;
    results.push({
      id: String(r.id),
      peer: {
        id: String(peer.id),
        name: String(peer.name),
        handle: String(peer.handle),
        bio: String(peer.bio || ''),
        avatarColor: String(peer.avatar_color),
        avatarUrl: peer.avatar_url ? String(peer.avatar_url) : null,
        initials: String(peer.initials),
        verified: Boolean(peer.verified),
        followersCount: Number(peer.followers_count),
        followingCount: Number(peer.following_count),
      },
      lastMessage: String(r.last_message || ''),
      lastMessageAt: r.last_message_at ? String(r.last_message_at) : null,
      unreadCount: Number(r.unread_count),
    });
  }
  return results;
}

function getMessages(conversationId: string, userId: string): MessageItem[] {
  const convo = db
    .prepare('SELECT user_a, user_b FROM conversations WHERE id = ?')
    .get(conversationId) as { user_a: string; user_b: string } | undefined;
  if (!convo || (convo.user_a !== userId && convo.user_b !== userId)) {
    throw new Error('Conversation not found.');
  }
  const rows = db
    .prepare(
      `SELECT m.id, m.conversation_id, m.sender_id, m.body, m.shared_post_id, m.created_at,
              p.caption AS post_caption, p.media_json AS post_media, u.handle AS post_author_handle
       FROM messages m
       LEFT JOIN posts p ON p.id = m.shared_post_id
       LEFT JOIN users u ON u.id = p.author_id
       WHERE m.conversation_id = ?
       ORDER BY m.created_at ASC`
    )
    .all(conversationId) as Record<string, unknown>[];

  return rows.map((r) => {
    let sharedPost: MessageItem['sharedPost'] = null;
    if (r.shared_post_id && r.post_media) {
      try {
        const media = JSON.parse(String(r.post_media)) as PostMedia[];
        if (media[0]?.url) {
          sharedPost = {
            id: String(r.shared_post_id),
            authorHandle: String(r.post_author_handle || ''),
            caption: String(r.post_caption || ''),
            coverUrl: media[0].url,
          };
        }
      } catch {
        sharedPost = null;
      }
    }
    return {
      id: String(r.id),
      conversationId: String(r.conversation_id),
      senderId: String(r.sender_id),
      body: String(r.body),
      sharedPost,
      createdAt: String(r.created_at),
    };
  });
}

function getNotifications(userId: string | null): NotificationItem[] {
  if (!userId) return [];
  const rows = db
    .prepare(
      `SELECT n.id, n.type, n.post_id, n.text, n.is_read, n.created_at,
              u.id AS actor_id, u.name AS actor_name, u.handle AS actor_handle,
              u.avatar_color AS actor_avatar_color, u.initials AS actor_initials, u.verified AS actor_verified,
              p.media_json AS post_media
       FROM notifications n
       JOIN users u ON u.id = n.actor_id
       LEFT JOIN posts p ON p.id = n.post_id
       WHERE n.user_id = ?
       ORDER BY n.created_at DESC
       LIMIT 40`
    )
    .all(userId) as Record<string, unknown>[];

  return rows.map((r) => {
    let postCover: string | null = null;
    if (r.post_media) {
      try {
        const media = JSON.parse(String(r.post_media)) as PostMedia[];
        postCover = media[0]?.url ?? null;
      } catch {
        postCover = null;
      }
    }
    return {
      id: String(r.id),
      type: String(r.type) as NotificationItem['type'],
      actor: {
        id: String(r.actor_id),
        name: String(r.actor_name),
        handle: String(r.actor_handle),
        avatarColor: String(r.actor_avatar_color),
        initials: String(r.actor_initials),
        verified: Boolean(r.actor_verified),
      },
      postId: r.post_id ? String(r.post_id) : null,
      postCover,
      text: String(r.text),
      isRead: Boolean(r.is_read),
      createdAt: String(r.created_at),
    };
  });
}

function createNotification(
  broadcast: BroadcastFn,
  userId: string,
  actor: UserSession,
  type: NotificationItem['type'],
  text: string,
  postId: string | null = null
): void {
  if (userId === actor.id) return;
  const id = `n_${crypto.randomUUID().slice(0, 12)}`;
  const createdAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO notifications (id, user_id, actor_id, type, post_id, text, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(id, userId, actor.id, type, postId, text, createdAt);

  let postCover: string | null = null;
  if (postId) {
    const p = db.prepare('SELECT media_json FROM posts WHERE id = ?').get(postId) as { media_json: string } | undefined;
    if (p) {
      try {
        postCover = (JSON.parse(p.media_json) as PostMedia[])[0]?.url ?? null;
      } catch {
        postCover = null;
      }
    }
  }
  const notification: NotificationItem = {
    id,
    type,
    actor: {
      id: actor.id,
      name: actor.name,
      handle: actor.handle,
      avatarColor: actor.avatarColor,
      initials: actor.initials,
      verified: actor.verified,
    },
    postId,
    postCover,
    text,
    isRead: false,
    createdAt,
  };
  broadcast({
    event: 'notification_created',
    payload: { notification },
    targetUserIds: [userId],
  });
}

function getExploreCategories(): { slug: string; label: string; count: number }[] {
  const counts = db
    .prepare('SELECT category, COUNT(*) AS c FROM posts GROUP BY category ORDER BY c DESC')
    .all() as { category: string; c: number }[];
  const labelMap: Record<string, string> = {
    travel: 'Travel',
    street: 'Street',
    architecture: 'Architecture',
    food: 'Food & Cafe',
    minimal: 'Minimal',
    film: 'Film',
    photography: 'Photography',
  };
  const total = counts.reduce((acc, row) => acc + row.c, 0);
  return [
    { slug: 'all', label: 'For you', count: total },
    ...counts.map((r) => ({
      slug: r.category,
      label: labelMap[r.category] ?? r.category.charAt(0).toUpperCase() + r.category.slice(1),
      count: r.c,
    })),
  ];
}

function getFeed(
  params: { tab?: string; cursor?: string | null; limit?: number },
  viewerId: string | null
) {
  const start = performance.now();
  const limit = Math.min(Math.max(Number(params.limit) || 12, 1), 30);
  const tab = params.tab || 'for-you';

  let rows: Record<string, unknown>[];
  if (tab === 'following' && viewerId) {
    rows = db
      .prepare(
        `${POST_SELECT}
         WHERE p.author_id = ? OR p.author_id IN (SELECT target_user_id FROM follows WHERE follower_id = ?)
         ORDER BY p.created_at DESC, p.id DESC
         LIMIT ?`
      )
      .all(viewerId, viewerId, limit + 1) as Record<string, unknown>[];
  } else if (params.cursor) {
    rows = db
      .prepare(
        `${POST_SELECT}
         WHERE p.created_at < ?
         ORDER BY p.created_at DESC, p.id DESC
         LIMIT ?`
      )
      .all(params.cursor, limit + 1) as Record<string, unknown>[];
  } else {
    rows = db
      .prepare(`${POST_SELECT} ORDER BY p.created_at DESC, p.id DESC LIMIT ?`)
      .all(limit + 1) as Record<string, unknown>[];
  }

  const hasMore = rows.length > limit;
  const sliced = hasMore ? rows.slice(0, limit) : rows;
  const items = hydratePosts(sliced, viewerId);
  return {
    items,
    nextCursor: hasMore ? items[items.length - 1]?.createdAt ?? null : null,
    latencyMs: Number((performance.now() - start).toFixed(2)),
  };
}

function ensureConversation(userId: string, targetUserId: string): string {
  const [a, b] = pairUsers(userId, targetUserId);
  const existing = db
    .prepare('SELECT id FROM conversations WHERE user_a = ? AND user_b = ?')
    .get(a, b) as { id: string } | undefined;
  if (existing) return existing.id;
  const id = `cv_${crypto.randomUUID().slice(0, 12)}`;
  db.prepare(
    'INSERT INTO conversations (id, user_a, user_b, last_message, last_message_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, a, b, '', null);
  return id;
}

export function dispatchRpc(req: RpcRequest, broadcast: BroadcastFn): RpcResponse {
  const start = performance.now();
  const params = req.params ?? {};
  const viewer = getUserFromToken(req.token);
  const viewerId = viewer?.id ?? null;

  try {
    let data: unknown;

    switch (req.method) {
      case 'app.bootstrap': {
        const journalMode = String(db.pragma('journal_mode', { simple: true }));
        const postsIndexed = (db.prepare('SELECT COUNT(*) AS c FROM posts_fts').get() as { c: number }).c;
        const usersCount = (db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number }).c;
        const storiesCount = (
          db.prepare("SELECT COUNT(*) AS c FROM stories WHERE expires_at > datetime('now')").get() as { c: number }
        ).c;
        const messagesCount = (db.prepare('SELECT COUNT(*) AS c FROM messages').get() as { c: number }).c;

        const payload: BootstrapPayload = {
          user: viewer,
          feed: getFeed({ tab: 'for-you', limit: 18 }, viewerId),
          exploreCategories: getExploreCategories(),
          stories: getStoryRings(viewerId),
          suggestions: getSuggestions(viewerId),
          collections: getCollections(viewerId),
          conversations: getConversations(viewerId),
          notifications: getNotifications(viewerId),
          engineStats: {
            journalMode,
            ftsEnabled: true,
            postsIndexed,
            usersCount,
            storiesCount,
            messagesCount,
            transport: 'Binary MessagePack WebSocket RPC',
          },
        };
        data = payload;
        break;
      }

      case 'auth.demo': {
        const demoRow = db.prepare('SELECT id FROM users WHERE id = ?').get('u_demo') as { id: string } | undefined;
        if (!demoRow) throw new Error('Demo account unavailable.');
        const token = createSessionToken(demoRow.id);
        const user = getUserFromToken(token);
        data = {
          token,
          user,
          collections: getCollections(demoRow.id),
          conversations: getConversations(demoRow.id),
          notifications: getNotifications(demoRow.id),
          stories: getStoryRings(demoRow.id),
        };
        break;
      }

      case 'auth.register': {
        const name = String(params.name ?? '').trim();
        const handleInput = String(params.handle ?? '').trim().toLowerCase().replace(/[^a-z0-9_.]/g, '');
        const email = String(params.email ?? '').trim().toLowerCase();
        const password = String(params.password ?? '');
        if (name.length < 2 || name.length > 60) throw new Error('Full name must be 2 to 60 characters.');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address.');
        if (password.length < 6) throw new Error('Password must be at least 6 characters.');

        const existsEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
        if (existsEmail) throw new Error('An account with that email already exists.');

        let handle = handleInput.slice(0, 24) || name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 18) || 'creator';
        const existsHandle = db.prepare('SELECT id FROM users WHERE handle = ?').get(handle);
        if (existsHandle) {
          handle = `${handle.slice(0, 18)}${crypto.randomBytes(2).toString('hex')}`;
        }

        const id = `u_${crypto.randomUUID().slice(0, 12)}`;
        const colors = ['#0095F6', '#0F766E', '#D97706', '#BE123C', '#4F46E5', '#334155'];
        const avatarColor = colors[Math.floor(Math.random() * colors.length)];

        db.transaction(() => {
          db.prepare(
            `INSERT INTO users (id, name, handle, email, password_hash, bio, website, avatar_color, initials, verified, followers_count, following_count)
             VALUES (?, ?, ?, ?, ?, '', '', ?, ?, 0, 0, 0)`
          ).run(id, name, handle, email, hashPassword(password), avatarColor, getInitials(name));
          db.prepare(
            `INSERT INTO collections (id, user_id, name, is_default)
             VALUES (?, ?, 'All posts', 1)`
          ).run(`col_${crypto.randomUUID().slice(0, 10)}`, id);
        })();

        const token = createSessionToken(id);
        data = {
          token,
          user: getUserFromToken(token),
          collections: getCollections(id),
          conversations: getConversations(id),
          notifications: getNotifications(id),
          stories: getStoryRings(id),
        };
        break;
      }

      case 'auth.login': {
        const identifier = String(params.email ?? '').trim().toLowerCase();
        const password = String(params.password ?? '');
        const row = db
          .prepare('SELECT id, password_hash FROM users WHERE email = ? OR handle = ?')
          .get(identifier, identifier) as { id: string; password_hash: string } | undefined;
        if (!row || !verifyPassword(password, row.password_hash)) {
          throw new Error('Incorrect username/email or password.');
        }
        const token = createSessionToken(row.id);
        data = {
          token,
          user: getUserFromToken(token),
          collections: getCollections(row.id),
          conversations: getConversations(row.id),
          notifications: getNotifications(row.id),
          stories: getStoryRings(row.id),
        };
        break;
      }

      case 'auth.logout': {
        if (req.token) {
          db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(req.token));
        }
        data = { ok: true };
        break;
      }

      case 'users.updateProfile': {
        const user = requireUser(req.token);
        const name = String(params.name ?? user.name).trim().slice(0, 60);
        const bio = String(params.bio ?? user.bio).trim().slice(0, 180);
        const website = safeWebsiteUrl(params.website ?? user.website);
        const theme = params.theme === 'dark' ? 'dark' : params.theme === 'light' ? 'light' : user.theme;
        if (name.length < 2) throw new Error('Name is too short.');
        db.prepare('UPDATE users SET name = ?, initials = ?, bio = ?, website = ?, theme = ? WHERE id = ?').run(
          name,
          getInitials(name),
          bio,
          website,
          theme,
          user.id
        );
        const myPosts = db.prepare('SELECT id FROM posts WHERE author_id = ?').all(user.id) as { id: string }[];
        for (const p of myPosts) syncPostFts(p.id);
        data = getUserFromToken(req.token);
        break;
      }

      case 'users.profile': {
        const handle = String(params.handle ?? '').trim();
        const row = db
          .prepare(
            `SELECT id, name, handle, bio, website, avatar_color, avatar_url, initials, verified, followers_count, following_count,
                    (SELECT COUNT(*) FROM posts WHERE author_id = users.id) AS posts_count
             FROM users WHERE handle = ? OR id = ? LIMIT 1`
          )
          .get(handle, handle) as Record<string, unknown> | undefined;
        if (!row) throw new Error('Profile not found.');
        const profileId = String(row.id);
        const isFollowing = viewerId
          ? Boolean(
              db
                .prepare('SELECT 1 FROM follows WHERE follower_id = ? AND target_user_id = ?')
                .get(viewerId, profileId)
            )
          : false;
        const stMap = getActiveStoryStatus([profileId], viewerId);
        const st = stMap.get(profileId);
        const postRows = db
          .prepare(`${POST_SELECT} WHERE p.author_id = ? ORDER BY p.created_at DESC`)
          .all(profileId) as Record<string, unknown>[];

        const savedPostsRows =
          viewerId === profileId
            ? (db
                .prepare(
                  `${POST_SELECT}
                   WHERE p.id IN (
                     SELECT ci.post_id FROM collection_items ci
                     JOIN collections c ON c.id = ci.collection_id
                     WHERE c.user_id = ?
                   )
                   ORDER BY p.created_at DESC`
                )
                .all(viewerId) as Record<string, unknown>[])
            : [];

        data = {
          user: {
            id: profileId,
            name: String(row.name),
            handle: String(row.handle),
            bio: String(row.bio || ''),
            website: String(row.website || ''),
            avatarColor: String(row.avatar_color),
            avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
            initials: String(row.initials),
            verified: Boolean(row.verified),
            followersCount: Number(row.followers_count),
            followingCount: Number(row.following_count),
            postsCount: Number(row.posts_count),
            isFollowing,
            hasActiveStory: Boolean(st?.hasActive),
            hasUnseenStory: Boolean(st?.hasUnseen),
          },
          posts: hydratePosts(postRows, viewerId),
          savedPosts: hydratePosts(savedPostsRows, viewerId),
          collections: viewerId === profileId ? getCollections(viewerId) : [],
        };
        break;
      }

      case 'posts.feed': {
        data = getFeed(
          {
            tab: typeof params.tab === 'string' ? params.tab : 'for-you',
            cursor: typeof params.cursor === 'string' ? params.cursor : null,
            limit: Number(params.limit) || 12,
          },
          viewerId
        );
        break;
      }

      case 'posts.explore': {
        const startExplore = performance.now();
        const category = String(params.category ?? 'all').trim().toLowerCase();
        const hashtag = String(params.hashtag ?? '').trim().toLowerCase().replace(/^#/, '');
        let rows: Record<string, unknown>[];
        if (hashtag) {
          rows = db
            .prepare(
              `${POST_SELECT}
               JOIN post_hashtags ph ON ph.post_id = p.id
               WHERE ph.tag = ?
               ORDER BY p.likes_count DESC, p.created_at DESC
               LIMIT 36`
            )
            .all(hashtag) as Record<string, unknown>[];
        } else if (category && category !== 'all') {
          rows = db
            .prepare(
              `${POST_SELECT}
               WHERE p.category = ?
               ORDER BY p.likes_count DESC, p.created_at DESC
               LIMIT 36`
            )
            .all(category) as Record<string, unknown>[];
        } else {
          rows = db
            .prepare(`${POST_SELECT} ORDER BY p.likes_count DESC, p.created_at DESC LIMIT 36`)
            .all() as Record<string, unknown>[];
        }
        data = {
          items: hydratePosts(rows, viewerId),
          categories: getExploreCategories(),
          latencyMs: Number((performance.now() - startExplore).toFixed(2)),
        };
        break;
      }

      case 'posts.reels': {
        const rows = db
          .prepare(`${POST_SELECT} ORDER BY p.is_reel DESC, p.likes_count DESC LIMIT 20`)
          .all() as Record<string, unknown>[];
        data = hydratePosts(rows, viewerId);
        break;
      }

      case 'posts.search': {
        const rawQuery = String(params.query ?? '').trim();
        if (!rawQuery) {
          data = { users: [], posts: [], hashtags: [], latencyMs: 0 };
          break;
        }
        const cleaned = rawQuery.replace(/^#/, '').replace(/^@/, '');
        const ftsQuery = cleaned
          .replace(/[^a-zA-Z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter(Boolean)
          .map((t) => `${t}*`)
          .join(' ');

        const postRows = ftsQuery
          ? (db
              .prepare(
                `${POST_SELECT}
                 JOIN posts_fts fts ON fts.post_id = p.id
                 WHERE posts_fts MATCH ?
                 ORDER BY rank
                 LIMIT 18`
              )
              .all(ftsQuery) as Record<string, unknown>[])
          : [];

        const likePattern = `%${cleaned}%`;
        const userRows = db
          .prepare(
            `SELECT id, name, handle, bio, avatar_color, avatar_url, initials, verified, followers_count, following_count
             FROM users
             WHERE name LIKE ? OR handle LIKE ? OR bio LIKE ?
             ORDER BY followers_count DESC
             LIMIT 8`
          )
          .all(likePattern, likePattern, likePattern) as Record<string, unknown>[];

        const tagRows = db
          .prepare(
            `SELECT tag, COUNT(*) AS count FROM post_hashtags
             WHERE tag LIKE ?
             GROUP BY tag
             ORDER BY count DESC
             LIMIT 8`
          )
          .all(likePattern) as { tag: string; count: number }[];

        const followed = viewerId
          ? new Set(
              (db.prepare('SELECT target_user_id FROM follows WHERE follower_id = ?').all(viewerId) as { target_user_id: string }[]).map(
                (r) => r.target_user_id
              )
            )
          : new Set<string>();

        data = {
          posts: hydratePosts(postRows, viewerId),
          users: userRows.map((u) => ({
            id: String(u.id),
            name: String(u.name),
            handle: String(u.handle),
            bio: String(u.bio || ''),
            avatarColor: String(u.avatar_color),
            avatarUrl: u.avatar_url ? String(u.avatar_url) : null,
            initials: String(u.initials),
            verified: Boolean(u.verified),
            followersCount: Number(u.followers_count),
            followingCount: Number(u.following_count),
            isFollowing: followed.has(String(u.id)),
          })),
          hashtags: tagRows,
          latencyMs: Number((performance.now() - start).toFixed(2)),
        };
        break;
      }

      case 'posts.get': {
        const id = String(params.id ?? '').trim();
        data = getPostDetail(id, viewerId);
        break;
      }

      case 'posts.create': {
        const user = requireUser(req.token);
        const caption = String(params.caption ?? '').trim().slice(0, 2200);
        const location = String(params.location ?? '').trim().slice(0, 80);
        const category = String(params.category ?? 'photography').trim().toLowerCase().replace(/[^a-z0-9-]/g, '') || 'photography';
        const isReel = Boolean(params.isReel);
        const audioLabel = String(params.audioLabel ?? 'Original audio').trim().slice(0, 60) || 'Original audio';

        const rawMedia = Array.isArray(params.media) ? params.media : [];
        const media: PostMedia[] = [];
        for (const item of rawMedia.slice(0, 10)) {
          const obj = (item ?? {}) as Record<string, unknown>;
          const url = safeMediaUrl(obj.url);
          if (!url) continue;
          const filterRaw = String(obj.filter ?? 'original') as FilterKey;
          const aspectRaw = String(obj.aspect ?? '4:5') as AspectKey;
          media.push({
            url,
            filter: ALLOWED_FILTERS.has(filterRaw) ? filterRaw : 'original',
            aspect: ALLOWED_ASPECTS.has(aspectRaw) ? aspectRaw : '4:5',
            alt: String(obj.alt ?? caption.slice(0, 80) ?? 'Photo post').slice(0, 160),
          });
        }
        if (media.length === 0) throw new Error('Choose at least one photo for your post.');

        const id = `p_${crypto.randomUUID().slice(0, 12)}`;
        const hashtags = extractHashtagsFromCaption(caption);
        const createdAt = new Date().toISOString();

        db.transaction(() => {
          db.prepare(
            `INSERT INTO posts (id, author_id, caption, location, category, is_reel, audio_label, media_json, hashtags_json, likes_count, comments_count, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)`
          ).run(
            id,
            user.id,
            caption,
            location,
            category,
            isReel ? 1 : 0,
            audioLabel,
            JSON.stringify(media),
            JSON.stringify(hashtags),
            createdAt
          );
          for (const tag of hashtags) {
            db.prepare('INSERT OR IGNORE INTO post_hashtags (post_id, tag) VALUES (?, ?)').run(id, tag);
          }
          syncPostFts(id);
        })();

        const detail = getPostDetail(id, user.id);
        broadcast({ event: 'post_created', payload: { post: detail } });
        data = detail;
        break;
      }

      case 'posts.delete': {
        const user = requireUser(req.token);
        const id = String(params.id ?? '');
        const existing = db.prepare('SELECT author_id FROM posts WHERE id = ?').get(id) as { author_id: string } | undefined;
        if (!existing) throw new Error('Post not found.');
        if (existing.author_id !== user.id) throw new Error('You can only delete your own posts.');
        db.transaction(() => {
          db.prepare('DELETE FROM posts WHERE id = ?').run(id);
          db.prepare('DELETE FROM posts_fts WHERE post_id = ?').run(id);
        })();
        broadcast({ event: 'post_deleted', payload: { id } });
        data = { deleted: true, id };
        break;
      }

      case 'likes.togglePost': {
        const user = requireUser(req.token);
        const postId = String(params.postId ?? '');
        const forceLike = typeof params.forceLike === 'boolean' ? params.forceLike : null;

        const result = db.transaction(() => {
          const post = db.prepare('SELECT id, author_id, likes_count FROM posts WHERE id = ?').get(postId) as
            | { id: string; author_id: string; likes_count: number }
            | undefined;
          if (!post) throw new Error('Post not found.');

          const already = Boolean(
            db.prepare('SELECT 1 FROM post_likes WHERE user_id = ? AND post_id = ?').get(user.id, postId)
          );
          const nextLiked = forceLike !== null ? forceLike : !already;
          let likesCount = post.likes_count;

          if (nextLiked && !already) {
            db.prepare('INSERT INTO post_likes (user_id, post_id) VALUES (?, ?)').run(user.id, postId);
            likesCount += 1;
            db.prepare('UPDATE posts SET likes_count = ? WHERE id = ?').run(likesCount, postId);
          } else if (!nextLiked && already) {
            db.prepare('DELETE FROM post_likes WHERE user_id = ? AND post_id = ?').run(user.id, postId);
            likesCount = Math.max(0, likesCount - 1);
            db.prepare('UPDATE posts SET likes_count = ? WHERE id = ?').run(likesCount, postId);
          }
          return { postId, authorId: post.author_id, isLiked: nextLiked, likesCount, changed: nextLiked !== already };
        })();

        if (result.changed && result.isLiked) {
          createNotification(broadcast, result.authorId, user, 'like', 'liked your photo.', postId);
        }
        broadcast({ event: 'like_updated', payload: { postId, likesCount: result.likesCount } });
        data = { postId, isLiked: result.isLiked, likesCount: result.likesCount };
        break;
      }

      case 'likes.toggleComment': {
        const user = requireUser(req.token);
        const commentId = String(params.commentId ?? '');
        const result = db.transaction(() => {
          const exists = db.prepare('SELECT likes_count FROM comments WHERE id = ?').get(commentId) as
            | { likes_count: number }
            | undefined;
          if (!exists) throw new Error('Comment not found.');
          const already = Boolean(
            db.prepare('SELECT 1 FROM comment_likes WHERE user_id = ? AND comment_id = ?').get(user.id, commentId)
          );
          const nextLikes = already ? Math.max(0, exists.likes_count - 1) : exists.likes_count + 1;
          if (already) {
            db.prepare('DELETE FROM comment_likes WHERE user_id = ? AND comment_id = ?').run(user.id, commentId);
          } else {
            db.prepare('INSERT INTO comment_likes (user_id, comment_id) VALUES (?, ?)').run(user.id, commentId);
          }
          db.prepare('UPDATE comments SET likes_count = ? WHERE id = ?').run(nextLikes, commentId);
          return { commentId, isLiked: !already, likesCount: nextLikes };
        })();
        data = result;
        break;
      }

      case 'comments.list': {
        const postId = String(params.postId ?? '');
        data = getPostComments(postId, viewerId);
        break;
      }

      case 'comments.create': {
        const user = requireUser(req.token);
        const postId = String(params.postId ?? '');
        const parentId = typeof params.parentId === 'string' && params.parentId ? params.parentId : null;
        const body = String(params.body ?? '').trim().slice(0, 1000);
        if (!body) throw new Error('Write a comment first.');

        const id = `c_${crypto.randomUUID().slice(0, 12)}`;
        const createdAt = new Date().toISOString();

        const txResult = db.transaction(() => {
          const post = db.prepare('SELECT id, author_id, comments_count FROM posts WHERE id = ?').get(postId) as
            | { id: string; author_id: string; comments_count: number }
            | undefined;
          if (!post) throw new Error('Post not found.');
          db.prepare(
            `INSERT INTO comments (id, post_id, user_id, parent_id, body, likes_count, created_at)
             VALUES (?, ?, ?, ?, ?, 0, ?)`
          ).run(id, postId, user.id, parentId, body, createdAt);
          const nextCount = post.comments_count + 1;
          db.prepare('UPDATE posts SET comments_count = ? WHERE id = ?').run(nextCount, postId);
          return { authorId: post.author_id, commentsCount: nextCount };
        })();

        const comment: CommentItem = {
          id,
          postId,
          parentId,
          body,
          likesCount: 0,
          isLiked: false,
          createdAt,
          author: {
            id: user.id,
            name: user.name,
            handle: user.handle,
            avatarColor: user.avatarColor,
            initials: user.initials,
            verified: user.verified,
          },
        };
        createNotification(
          broadcast,
          txResult.authorId,
          user,
          'comment',
          `commented: ${body.slice(0, 90)}`,
          postId
        );
        broadcast({
          event: 'comment_added',
          payload: { postId, comment, commentsCount: txResult.commentsCount },
        });
        data = { comment, commentsCount: txResult.commentsCount };
        break;
      }

      case 'comments.delete': {
        const user = requireUser(req.token);
        const commentId = String(params.commentId ?? '');
        const existing = db.prepare('SELECT id, user_id, post_id FROM comments WHERE id = ?').get(commentId) as
          | { id: string; user_id: string; post_id: string }
          | undefined;
        if (!existing) throw new Error('Comment not found.');
        if (existing.user_id !== user.id) throw new Error('You can only delete your own comments.');
        const commentsCount = db.transaction(() => {
          db.prepare('DELETE FROM comments WHERE id = ?').run(commentId);
          const cnt = (db.prepare('SELECT COUNT(*) AS c FROM comments WHERE post_id = ?').get(existing.post_id) as { c: number }).c;
          db.prepare('UPDATE posts SET comments_count = ? WHERE id = ?').run(cnt, existing.post_id);
          return cnt;
        })();
        data = { deleted: true, commentId, postId: existing.post_id, commentsCount };
        break;
      }

      case 'stories.list': {
        data = getStoryRings(viewerId);
        break;
      }

      case 'stories.create': {
        const user = requireUser(req.token);
        const mediaUrl = safeMediaUrl(params.mediaUrl);
        if (!mediaUrl) throw new Error('Select a photo for your story.');
        const filterRaw = String(params.filter ?? 'original') as FilterKey;
        const filter = ALLOWED_FILTERS.has(filterRaw) ? filterRaw : 'original';
        const caption = String(params.caption ?? '').trim().slice(0, 140);
        const id = `st_${crypto.randomUUID().slice(0, 12)}`;
        const createdAt = new Date().toISOString();
        const expiresAt = new Date(Date.now() + 24 * 3600_000).toISOString();

        db.prepare(
          `INSERT INTO stories (id, author_id, media_url, filter, caption, likes_count, created_at, expires_at)
           VALUES (?, ?, ?, ?, ?, 0, ?, ?)`
        ).run(id, user.id, mediaUrl, filter, caption, createdAt, expiresAt);

        const stories = getStoryRings(viewerId);
        broadcast({ event: 'story_created', payload: { authorId: user.id, storyId: id } });
        data = { id, stories };
        break;
      }

      case 'stories.markSeen': {
        if (!viewerId) {
          data = { ok: true };
          break;
        }
        const storyId = String(params.storyId ?? '');
        if (storyId) {
          db.prepare('INSERT OR IGNORE INTO story_views (user_id, story_id) VALUES (?, ?)').run(viewerId, storyId);
        }
        data = { ok: true, storyId };
        break;
      }

      case 'stories.toggleLike': {
        const user = requireUser(req.token);
        const storyId = String(params.storyId ?? '');
        const result = db.transaction(() => {
          const st = db.prepare('SELECT author_id, likes_count FROM stories WHERE id = ?').get(storyId) as
            | { author_id: string; likes_count: number }
            | undefined;
          if (!st) throw new Error('Story not found.');
          const already = Boolean(
            db.prepare('SELECT 1 FROM story_likes WHERE user_id = ? AND story_id = ?').get(user.id, storyId)
          );
          const nextLiked = !already;
          const nextCount = nextLiked ? st.likes_count + 1 : Math.max(0, st.likes_count - 1);
          if (already) {
            db.prepare('DELETE FROM story_likes WHERE user_id = ? AND story_id = ?').run(user.id, storyId);
          } else {
            db.prepare('INSERT INTO story_likes (user_id, story_id) VALUES (?, ?)').run(user.id, storyId);
          }
          db.prepare('UPDATE stories SET likes_count = ? WHERE id = ?').run(nextCount, storyId);
          return { authorId: st.author_id, isLiked: nextLiked, likesCount: nextCount };
        })();
        if (result.isLiked) {
          createNotification(broadcast, result.authorId, user, 'story_like', 'liked your story.');
        }
        data = { storyId, isLiked: result.isLiked, likesCount: result.likesCount };
        break;
      }

      case 'stories.reply': {
        const user = requireUser(req.token);
        const storyId = String(params.storyId ?? '');
        const body = String(params.body ?? '').trim().slice(0, 600);
        if (!body) throw new Error('Write a reply first.');
        const st = db.prepare('SELECT author_id FROM stories WHERE id = ?').get(storyId) as { author_id: string } | undefined;
        if (!st) throw new Error('Story not found.');
        if (st.author_id === user.id) throw new Error('Cannot reply to your own story.');

        const conversationId = ensureConversation(user.id, st.author_id);
        const msgId = `m_${crypto.randomUUID().slice(0, 12)}`;
        const createdAt = new Date().toISOString();
        const text = `Replied to story: ${body}`;

        db.transaction(() => {
          db.prepare(
            'INSERT INTO messages (id, conversation_id, sender_id, body, is_read, created_at) VALUES (?, ?, ?, ?, 0, ?)'
          ).run(msgId, conversationId, user.id, text, createdAt);
          db.prepare('UPDATE conversations SET last_message = ?, last_message_at = ? WHERE id = ?').run(
            text,
            createdAt,
            conversationId
          );
        })();

        const msg: MessageItem = { id: msgId, conversationId, senderId: user.id, body: text, sharedPost: null, createdAt };
        broadcast({
          event: 'dm_message',
          payload: { conversationId, message: msg },
          targetUserIds: [user.id, st.author_id],
        });
        createNotification(broadcast, st.author_id, user, 'story_reply', `replied to your story: ${body.slice(0, 60)}`);
        data = { conversationId, message: msg };
        break;
      }

      case 'follows.toggle': {
        const user = requireUser(req.token);
        const targetId = String(params.userId ?? '');
        if (targetId === user.id) throw new Error('You cannot follow yourself.');
        const targetExists = db.prepare('SELECT 1 FROM users WHERE id = ?').get(targetId);
        if (!targetExists) throw new Error('User not found.');

        const result = db.transaction(() => {
          const already = Boolean(
            db.prepare('SELECT 1 FROM follows WHERE follower_id = ? AND target_user_id = ?').get(user.id, targetId)
          );
          if (already) {
            db.prepare('DELETE FROM follows WHERE follower_id = ? AND target_user_id = ?').run(user.id, targetId);
            db.prepare('UPDATE users SET followers_count = MAX(0, followers_count - 1) WHERE id = ?').run(targetId);
            db.prepare('UPDATE users SET following_count = MAX(0, following_count - 1) WHERE id = ?').run(user.id);
          } else {
            db.prepare('INSERT INTO follows (follower_id, target_user_id) VALUES (?, ?)').run(user.id, targetId);
            db.prepare('UPDATE users SET followers_count = followers_count + 1 WHERE id = ?').run(targetId);
            db.prepare('UPDATE users SET following_count = following_count + 1 WHERE id = ?').run(user.id);
          }
          const followersCount = (
            db.prepare('SELECT followers_count FROM users WHERE id = ?').get(targetId) as { followers_count: number }
          ).followers_count;
          return { targetId, isFollowing: !already, followersCount };
        })();

        if (result.isFollowing) {
          createNotification(broadcast, targetId, user, 'follow', 'started following you.');
        }
        broadcast({ event: 'follow_updated', payload: result });
        data = result;
        break;
      }

      case 'collections.all': {
        const user = requireUser(req.token);
        data = getCollections(user.id);
        break;
      }

      case 'collections.create': {
        const user = requireUser(req.token);
        const name = String(params.name ?? '').trim().slice(0, 48);
        if (!name) throw new Error('Collection name is required.');
        const id = `col_${crypto.randomUUID().slice(0, 10)}`;
        db.prepare(
          'INSERT INTO collections (id, user_id, name, is_default) VALUES (?, ?, ?, 0)'
        ).run(id, user.id, name);
        data = { id, collections: getCollections(user.id) };
        break;
      }

      case 'collections.delete': {
        const user = requireUser(req.token);
        const id = String(params.id ?? '');
        const row = db.prepare('SELECT user_id, is_default FROM collections WHERE id = ?').get(id) as
          | { user_id: string; is_default: number }
          | undefined;
        if (!row || row.user_id !== user.id) throw new Error('Collection not found.');
        if (row.is_default) throw new Error('Default collection cannot be deleted.');
        db.prepare('DELETE FROM collections WHERE id = ?').run(id);
        data = getCollections(user.id);
        break;
      }

      case 'collections.togglePost': {
        const user = requireUser(req.token);
        const postId = String(params.postId ?? '');
        let collectionId = String(params.collectionId ?? '');
        if (!collectionId) {
          const def = db
            .prepare('SELECT id FROM collections WHERE user_id = ? AND is_default = 1 LIMIT 1')
            .get(user.id) as { id: string } | undefined;
          if (!def) {
            collectionId = `col_${crypto.randomUUID().slice(0, 10)}`;
            db.prepare("INSERT INTO collections (id, user_id, name, is_default) VALUES (?, ?, 'All posts', 1)").run(
              collectionId,
              user.id
            );
          } else {
            collectionId = def.id;
          }
        }
        const owns = db.prepare('SELECT user_id FROM collections WHERE id = ?').get(collectionId) as
          | { user_id: string }
          | undefined;
        if (!owns || owns.user_id !== user.id) throw new Error('Collection not found.');

        const exists = db
          .prepare('SELECT 1 FROM collection_items WHERE collection_id = ? AND post_id = ?')
          .get(collectionId, postId);
        if (exists) {
          db.prepare('DELETE FROM collection_items WHERE collection_id = ? AND post_id = ?').run(collectionId, postId);
        } else {
          db.prepare('INSERT INTO collection_items (collection_id, post_id) VALUES (?, ?)').run(collectionId, postId);
        }
        db.prepare("UPDATE collections SET updated_at = datetime('now') WHERE id = ?").run(collectionId);

        const collections = getCollections(user.id);
        const savedCollectionIds = collections.filter((c) => c.postIds.includes(postId)).map((c) => c.id);
        data = { collections, isSaved: savedCollectionIds.length > 0, savedCollectionIds };
        break;
      }

      case 'dm.conversations': {
        const user = requireUser(req.token);
        data = getConversations(user.id);
        break;
      }

      case 'dm.open': {
        const user = requireUser(req.token);
        const targetUserId = String(params.userId ?? '');
        if (!targetUserId || targetUserId === user.id) throw new Error('Invalid recipient.');
        const exists = db.prepare('SELECT 1 FROM users WHERE id = ?').get(targetUserId);
        if (!exists) throw new Error('Recipient not found.');
        const conversationId = ensureConversation(user.id, targetUserId);
        data = {
          conversationId,
          conversations: getConversations(user.id),
          messages: getMessages(conversationId, user.id),
        };
        break;
      }

      case 'dm.messages': {
        const user = requireUser(req.token);
        const conversationId = String(params.conversationId ?? '');
        db.prepare('UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND sender_id != ?').run(
          conversationId,
          user.id
        );
        data = getMessages(conversationId, user.id);
        break;
      }

      case 'dm.send': {
        const user = requireUser(req.token);
        let conversationId = String(params.conversationId ?? '');
        const recipientId = String(params.recipientId ?? '');
        if (!conversationId && recipientId) {
          conversationId = ensureConversation(user.id, recipientId);
        }
        const convo = db
          .prepare('SELECT id, user_a, user_b FROM conversations WHERE id = ?')
          .get(conversationId) as { id: string; user_a: string; user_b: string } | undefined;
        if (!convo || (convo.user_a !== user.id && convo.user_b !== user.id)) {
          throw new Error('Conversation not found.');
        }

        const body = String(params.body ?? '').trim().slice(0, 1200);
        const sharedPostId = typeof params.sharedPostId === 'string' && params.sharedPostId ? params.sharedPostId : null;
        if (!body && !sharedPostId) throw new Error('Message cannot be empty.');

        let sharedPost: MessageItem['sharedPost'] = null;
        if (sharedPostId) {
          const p = db
            .prepare(
              `SELECT p.id, p.caption, p.media_json, u.handle
               FROM posts p JOIN users u ON u.id = p.author_id
               WHERE p.id = ?`
            )
            .get(sharedPostId) as { id: string; caption: string; media_json: string; handle: string } | undefined;
          if (!p) throw new Error('Shared post not found.');
          try {
            const media = JSON.parse(p.media_json) as PostMedia[];
            if (media[0]?.url) {
              sharedPost = { id: p.id, authorHandle: p.handle, caption: p.caption, coverUrl: media[0].url };
            }
          } catch {
            sharedPost = null;
          }
        }

        const id = `m_${crypto.randomUUID().slice(0, 12)}`;
        const createdAt = new Date().toISOString();
        const preview = body || (sharedPost ? `Shared a post by @${sharedPost.authorHandle}` : '');

        db.transaction(() => {
          db.prepare(
            `INSERT INTO messages (id, conversation_id, sender_id, body, shared_post_id, is_read, created_at)
             VALUES (?, ?, ?, ?, ?, 0, ?)`
          ).run(id, conversationId, user.id, body, sharedPostId, createdAt);
          db.prepare('UPDATE conversations SET last_message = ?, last_message_at = ? WHERE id = ?').run(
            preview,
            createdAt,
            conversationId
          );
        })();

        const message: MessageItem = { id, conversationId, senderId: user.id, body, sharedPost, createdAt };
        broadcast({
          event: 'dm_message',
          payload: { conversationId, message, preview },
          targetUserIds: [convo.user_a, convo.user_b],
        });
        data = { message, conversations: getConversations(user.id) };
        break;
      }

      case 'notifications.list': {
        const user = requireUser(req.token);
        data = getNotifications(user.id);
        break;
      }

      case 'notifications.markAllRead': {
        const user = requireUser(req.token);
        db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(user.id);
        data = { ok: true };
        break;
      }

      default:
        throw new Error(`Unknown RPC method: ${req.method}`);
    }

    return {
      id: req.id,
      ok: true,
      data,
      ms: Number((performance.now() - start).toFixed(2)),
    };
  } catch (err) {
    return {
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : 'Request failed.',
      ms: Number((performance.now() - start).toFixed(2)),
    };
  }
}
