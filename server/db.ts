import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { PostMedia } from '../shared/types.ts';

export function resolveDataDir(): string {
  const preferred = path.resolve(process.cwd(), 'data');
  try {
    if (!fs.existsSync(preferred)) {
      fs.mkdirSync(preferred, { recursive: true });
    }
    fs.accessSync(preferred, fs.constants.W_OK);
    return preferred;
  } catch {
    const fallback = path.resolve('/tmp', 'openinstagram-data');
    if (!fs.existsSync(fallback)) {
      fs.mkdirSync(fallback, { recursive: true });
    }
    return fallback;
  }
}

export const DATA_DIR = resolveDataDir();
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'instagram.sqlite');
export const db = new Database(DB_PATH);

// High-performance SQLite WAL pragmas
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('cache_size = -64000'); // 64 MB page cache
db.pragma('temp_store = MEMORY');
db.pragma('mmap_size = 268435456'); // 256 MB memory-mapped reads
db.pragma('busy_timeout = 5000');
db.pragma('foreign_keys = ON');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSessionToken(userId: string): string {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString();
  db.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)'
  ).run(id, userId, tokenHash, expiresAt);
  return rawToken;
}

export function extractHashtagsFromCaption(caption: string): string[] {
  const matches = caption.match(/#([a-zA-Z0-9_]{1,40})/g) ?? [];
  return [...new Set(matches.map((m) => m.slice(1).toLowerCase()))].slice(0, 12);
}

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      handle TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      website TEXT NOT NULL DEFAULT '',
      avatar_color TEXT NOT NULL DEFAULT '#0095F6',
      avatar_url TEXT,
      initials TEXT NOT NULL,
      verified INTEGER NOT NULL DEFAULT 0,
      theme TEXT NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark')),
      followers_count INTEGER NOT NULL DEFAULT 0,
      following_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT UNIQUE NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      author_id TEXT NOT NULL,
      caption TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'photography',
      is_reel INTEGER NOT NULL DEFAULT 0,
      audio_label TEXT NOT NULL DEFAULT 'Original audio',
      media_json TEXT NOT NULL,
      hashtags_json TEXT NOT NULL DEFAULT '[]',
      likes_count INTEGER NOT NULL DEFAULT 0,
      comments_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS post_hashtags (
      post_id TEXT NOT NULL,
      tag TEXT NOT NULL,
      PRIMARY KEY (post_id, tag),
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS post_likes (
      user_id TEXT NOT NULL,
      post_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, post_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS comments (
      id TEXT PRIMARY KEY,
      post_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      parent_id TEXT,
      body TEXT NOT NULL,
      likes_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (parent_id) REFERENCES comments(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS comment_likes (
      user_id TEXT NOT NULL,
      comment_id TEXT NOT NULL,
      PRIMARY KEY (user_id, comment_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (comment_id) REFERENCES comments(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS stories (
      id TEXT PRIMARY KEY,
      author_id TEXT NOT NULL,
      media_url TEXT NOT NULL,
      filter TEXT NOT NULL DEFAULT 'original',
      caption TEXT NOT NULL DEFAULT '',
      likes_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS story_views (
      user_id TEXT NOT NULL,
      story_id TEXT NOT NULL,
      seen_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, story_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS story_likes (
      user_id TEXT NOT NULL,
      story_id TEXT NOT NULL,
      PRIMARY KEY (user_id, story_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS follows (
      follower_id TEXT NOT NULL,
      target_user_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (follower_id, target_user_id),
      FOREIGN KEY (follower_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (target_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS collections (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS collection_items (
      collection_id TEXT NOT NULL,
      post_id TEXT NOT NULL,
      added_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (collection_id, post_id),
      FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE,
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      user_a TEXT NOT NULL,
      user_b TEXT NOT NULL,
      last_message TEXT NOT NULL DEFAULT '',
      last_message_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_a, user_b),
      FOREIGN KEY (user_a) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (user_b) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      shared_post_id TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (shared_post_id) REFERENCES posts(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('like', 'comment', 'follow', 'story_like', 'story_reply')),
      post_id TEXT,
      text TEXT NOT NULL DEFAULT '',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
    );

    -- Composite indexes for fast feed, explore, story, DM, and notification queries
    CREATE INDEX IF NOT EXISTS idx_posts_feed ON posts(created_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_posts_author ON posts(author_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_posts_category ON posts(category, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_posts_reel ON posts(is_reel, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_post_hashtags_tag ON post_hashtags(tag, post_id);
    CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_stories_expires ON stories(expires_at DESC, author_id);
    CREATE INDEX IF NOT EXISTS idx_messages_convo ON messages(conversation_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_follows_target ON follows(target_user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_hash ON sessions(token_hash);

    -- FTS5 virtual table for instant full-text search (<2ms)
    CREATE VIRTUAL TABLE IF NOT EXISTS posts_fts USING fts5(
      post_id UNINDEXED,
      caption,
      location,
      hashtags,
      author_name,
      author_handle,
      tokenize = 'porter unicode61'
    );
  `);
}

export function syncPostFts(postId: string): void {
  const row = db
    .prepare(
      `SELECT p.id, p.caption, p.location, p.hashtags_json, u.name AS author_name, u.handle AS author_handle
       FROM posts p JOIN users u ON u.id = p.author_id
       WHERE p.id = ?`
    )
    .get(postId) as
    | { id: string; caption: string; location: string; hashtags_json: string; author_name: string; author_handle: string }
    | undefined;

  db.prepare('DELETE FROM posts_fts WHERE post_id = ?').run(postId);
  if (row) {
    let tags = '';
    try {
      tags = (JSON.parse(row.hashtags_json) as string[]).join(' ');
    } catch {
      tags = '';
    }
    db.prepare(
      'INSERT INTO posts_fts (post_id, caption, location, hashtags, author_name, author_handle) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(row.id, row.caption, row.location, tags, row.author_name, row.author_handle);
  }
}

export function pairUsers(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

function seedIfEmpty(): void {
  const count = (db.prepare('SELECT COUNT(*) AS c FROM posts').get() as { c: number }).c;
  if (count > 0) return;

  const demoPasswordHash = hashPassword(crypto.randomBytes(24).toString('hex'));
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
  const hoursFromNow = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();

  const seedTx = db.transaction(() => {
    const insertUser = db.prepare(`
      INSERT INTO users (id, name, handle, email, password_hash, bio, website, avatar_color, avatar_url, initials, verified, followers_count, following_count, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const users = [
      {
        id: 'u_demo',
        name: 'Saransh Verma',
        handle: 'saransh',
        email: 'demo@openinstagram.local',
        bio: 'Visual notes, calm architecture & local-first software.\nShooting 35mm & digital.',
        website: 'openinstagram.app',
        color: '#2563EB',
        avatarUrl: null,
        initials: 'SV',
        verified: 1,
        followers: 1284,
        following: 4,
      },
      {
        id: 'u_elena',
        name: 'Elena Moretti',
        handle: 'elenamoretti',
        email: 'elena@openinstagram.local',
        bio: 'Coastal light, Mediterranean architecture & slow travel diaries.\nBased in Florence.',
        website: 'elenamoretti.studio',
        color: '#D97706',
        avatarUrl: '/src/assets/images/ig_coastal_sunset_1798115397145.jpg',
        initials: 'EM',
        verified: 1,
        followers: 48200,
        following: 312,
      },
      {
        id: 'u_kenji',
        name: 'Kenji Takahashi',
        handle: 'kenji.frames',
        email: 'kenji@openinstagram.local',
        bio: 'Night walks, rain reflections & 50mm documentary street photography in Tokyo.',
        website: 'kenjiframes.jp',
        color: '#1E293B',
        avatarUrl: '/src/assets/images/ig_tokyo_neon_rain_1798115398502.jpg',
        initials: 'KT',
        verified: 1,
        followers: 62900,
        following: 194,
      },
      {
        id: 'u_clara',
        name: 'Clara Holm',
        handle: 'claraholm',
        email: 'clara@openinstagram.local',
        bio: 'Minimal spaces, travertine shadows & morning espresso rituals.\nCopenhagen.',
        website: 'claraholm.dk',
        color: '#64748B',
        avatarUrl: '/src/assets/images/ig_minimal_architecture_1798115398284.jpg',
        initials: 'CH',
        verified: 1,
        followers: 34100,
        following: 228,
      },
      {
        id: 'u_mateo',
        name: 'Mateo Rivera',
        handle: 'mateo.alpine',
        email: 'mateo@openinstagram.local',
        bio: 'Chasing sunrise ridges from the Dolomites to Patagonia.\nMountain guide & photographer.',
        website: 'mateorivera.photo',
        color: '#0F766E',
        avatarUrl: '/src/assets/images/ig_alpine_trail_1798115398200.jpg',
        initials: 'MR',
        verified: 1,
        followers: 29450,
        following: 180,
      },
      {
        id: 'u_hana',
        name: 'Hana Lindqvist',
        handle: 'hana.ceramics',
        email: 'hana@openinstagram.local',
        bio: 'Wheel-thrown stoneware, raw oak shelves & quiet studio mornings.',
        website: 'hanaceramics.co',
        color: '#92400E',
        avatarUrl: '/src/assets/images/ig_artisan_ceramics_1798115398204.jpg',
        initials: 'HL',
        verified: 0,
        followers: 18720,
        following: 410,
      },
    ];

    for (const u of users) {
      insertUser.run(
        u.id,
        u.name,
        u.handle,
        u.email,
        demoPasswordHash,
        u.bio,
        u.website,
        u.color,
        u.avatarUrl,
        u.initials,
        u.verified,
        u.followers,
        u.following,
        hoursAgo(240)
      );
    }

    const insertPost = db.prepare(`
      INSERT INTO posts (id, author_id, caption, location, category, is_reel, audio_label, media_json, hashtags_json, likes_count, comments_count, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertTag = db.prepare('INSERT OR IGNORE INTO post_hashtags (post_id, tag) VALUES (?, ?)');

    const seedPosts: Array<{
      id: string;
      authorId: string;
      caption: string;
      location: string;
      category: string;
      isReel: number;
      audioLabel: string;
      media: PostMedia[];
      likes: number;
      createdAt: string;
    }> = [
      {
        id: 'p_amalfi',
        authorId: 'u_elena',
        caption:
          'Last twenty minutes of light dropping behind the cliffside in Positano. That warm terracotta against calm turquoise water never gets old. #travel #coastal #goldenhour #film',
        location: 'Positano, Amalfi Coast',
        category: 'travel',
        isReel: 1,
        audioLabel: 'Elena Moretti · Mediterranean Dusk',
        media: [
          {
            url: '/src/assets/images/ig_coastal_sunset_1798115397145.jpg',
            filter: 'original',
            aspect: '4:5',
            alt: 'Mediterranean cliffside villas overlooking turquoise sea at golden hour',
          },
          {
            url: '/src/assets/images/ig_minimal_architecture_1798115398284.jpg',
            filter: 'warm',
            aspect: '4:5',
            alt: 'Sunlit limestone courtyard with reflecting pool',
          },
        ],
        likes: 2841,
        createdAt: hoursAgo(2),
      },
      {
        id: 'p_tokyo_rain',
        authorId: 'u_kenji',
        caption:
          'Blue hour right after a sudden summer downpour in Yanaka. Paper lanterns turn every wet cobblestone into a quiet mirror. Shot on 35mm f/1.8. #street #tokyo #nightphotography #film',
        location: 'Yanaka, Tokyo',
        category: 'street',
        isReel: 1,
        audioLabel: 'Kenji Takahashi · Rain on Lantern Alley',
        media: [
          {
            url: '/src/assets/images/ig_tokyo_neon_rain_1798115398502.jpg',
            filter: 'original',
            aspect: '4:5',
            alt: 'Quiet narrow Tokyo backstreet at blue hour with glowing paper lanterns on wet cobblestones',
          },
        ],
        likes: 4192,
        createdAt: hoursAgo(5),
      },
      {
        id: 'p_courtyard',
        authorId: 'u_clara',
        caption:
          'Geometry, silence, and one very patient olive tree. Watching the shadow line slide across the limestone wall at 4:15 PM. #architecture #minimal #lightandshadow',
        location: 'Mallorca, Spain',
        category: 'architecture',
        isReel: 0,
        audioLabel: 'Original audio',
        media: [
          {
            url: '/src/assets/images/ig_minimal_architecture_1798115398284.jpg',
            filter: 'original',
            aspect: '4:5',
            alt: 'Minimalist concrete and limestone courtyard with reflecting pool and olive tree',
          },
          {
            url: '/src/assets/images/ig_espresso_cafe_1798115396606.jpg',
            filter: 'lark',
            aspect: '4:5',
            alt: 'Morning latte and croissant on travertine table',
          },
        ],
        likes: 1938,
        createdAt: hoursAgo(9),
      },
      {
        id: 'p_dolomites',
        authorId: 'u_mateo',
        caption:
          'Woke up at 4:20 AM for this ridge walk above the clouds. When the pink mist finally parted around the Seceda spires, nobody on the trail said a word. #travel #dolomites #alpine #nature',
        location: 'Seceda Ridge, Dolomites',
        category: 'travel',
        isReel: 1,
        audioLabel: 'Mateo Rivera · High Ridge Morning',
        media: [
          {
            url: '/src/assets/images/ig_alpine_trail_1798115398200.jpg',
            filter: 'original',
            aspect: '4:5',
            alt: 'Hiker walking along a sunlit alpine ridge overlooking misty Dolomites peaks at sunrise',
          },
        ],
        likes: 5320,
        createdAt: hoursAgo(14),
      },
      {
        id: 'p_morning_latte',
        authorId: 'u_demo',
        caption:
          'Slow Saturday morning table: travertine sunlight, flaky croissant, and zero notifications until the cup is empty. #coffee #minimal #food #morning',
        location: 'Atelier Roasters, Lisbon',
        category: 'food',
        isReel: 0,
        audioLabel: 'Original audio',
        media: [
          {
            url: '/src/assets/images/ig_espresso_cafe_1798115396606.jpg',
            filter: 'original',
            aspect: '4:5',
            alt: 'Ceramic cup of rosetta latte art beside a butter croissant on sunlit travertine table',
          },
        ],
        likes: 842,
        createdAt: hoursAgo(20),
      },
      {
        id: 'p_ceramics',
        authorId: 'u_hana',
        caption:
          'Fresh out of the bisque kiln and resting beside the garden window. Testing a new matte iron-speckled clay body this week. #craft #ceramics #minimal #studio',
        location: 'Studio North, Kyoto',
        category: 'minimal',
        isReel: 1,
        audioLabel: 'Hana Lindqvist · Quiet Kiln Room',
        media: [
          {
            url: '/src/assets/images/ig_artisan_ceramics_1798115398204.jpg',
            filter: 'original',
            aspect: '4:5',
            alt: 'Handcrafted matte stoneware vases arranged on raw oak shelves beside a sunlit window',
          },
        ],
        likes: 1564,
        createdAt: hoursAgo(28),
      },
      {
        id: 'p_reading_desk',
        authorId: 'u_demo',
        caption:
          'Notebook margins, warm afternoon lamp, and a stack of print essays. Keeping analog corners alive in a digital week. #film #minimal #workspace #design',
        location: 'Home Studio',
        category: 'film',
        isReel: 0,
        audioLabel: 'Original audio',
        media: [
          {
            url: '/src/assets/images/story_quiet_reading_1798113793157.jpg',
            filter: 'warm',
            aspect: '4:5',
            alt: 'Quiet sunlit reading desk with open book and notebook',
          },
        ],
        likes: 615,
        createdAt: hoursAgo(42),
      },
      {
        id: 'p_letterpress',
        authorId: 'u_clara',
        caption:
          'Visited an independent letterpress workshop this morning. Every wooden block carries fifty years of ink and tiny imperfections. #film #typography #craft #architecture',
        location: 'Vesterbro, Copenhagen',
        category: 'film',
        isReel: 0,
        audioLabel: 'Original audio',
        media: [
          {
            url: '/src/assets/images/story_typography_craft_1798113793727.jpg',
            filter: 'gingham',
            aspect: '4:5',
            alt: 'Macro study of vintage letterpress type blocks in natural light',
          },
        ],
        likes: 1209,
        createdAt: hoursAgo(58),
      },
      {
        id: 'p_atrium',
        authorId: 'u_elena',
        caption:
          'Afternoon light cutting right through the reading atrium. Proof that public spaces built around silence age better than anything else. #architecture #travel #minimal',
        location: 'Zurich, Switzerland',
        category: 'architecture',
        isReel: 0,
        audioLabel: 'Original audio',
        media: [
          {
            url: '/src/assets/images/story_local_first_1798113794547.jpg',
            filter: 'original',
            aspect: '4:5',
            alt: 'Quiet sunlit library atrium with tall timber shelves',
          },
        ],
        likes: 2104,
        createdAt: hoursAgo(72),
      },
    ];

    for (const p of seedPosts) {
      const tags = extractHashtagsFromCaption(p.caption);
      insertPost.run(
        p.id,
        p.authorId,
        p.caption,
        p.location,
        p.category,
        p.isReel,
        p.audioLabel,
        JSON.stringify(p.media),
        JSON.stringify(tags),
        p.likes,
        0,
        p.createdAt
      );
      for (const tag of tags) {
        insertTag.run(p.id, tag);
      }
      syncPostFts(p.id);
    }

    // Seed follows for demo user
    const insertFollow = db.prepare('INSERT INTO follows (follower_id, target_user_id) VALUES (?, ?)');
    insertFollow.run('u_demo', 'u_elena');
    insertFollow.run('u_demo', 'u_kenji');
    insertFollow.run('u_demo', 'u_clara');
    insertFollow.run('u_demo', 'u_mateo');

    // Seed active 24h stories
    const insertStory = db.prepare(`
      INSERT INTO stories (id, author_id, media_url, filter, caption, likes_count, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertStory.run(
      'st_elena_1',
      'u_elena',
      '/src/assets/images/ig_coastal_sunset_1798115397145.jpg',
      'original',
      'Positano golden hour',
      142,
      hoursAgo(1),
      hoursFromNow(23)
    );
    insertStory.run(
      'st_elena_2',
      'u_elena',
      '/src/assets/images/story_local_first_1798113794547.jpg',
      'warm',
      'Morning stop in Zurich',
      84,
      hoursAgo(0.5),
      hoursFromNow(23.5)
    );
    insertStory.run(
      'st_kenji_1',
      'u_kenji',
      '/src/assets/images/ig_tokyo_neon_rain_1798115398502.jpg',
      'original',
      'Just started raining in Yanaka',
      219,
      hoursAgo(3),
      hoursFromNow(21)
    );
    insertStory.run(
      'st_clara_1',
      'u_clara',
      '/src/assets/images/ig_minimal_architecture_1798115398284.jpg',
      'original',
      '4:15 PM courtyard light',
      98,
      hoursAgo(4),
      hoursFromNow(20)
    );
    insertStory.run(
      'st_mateo_1',
      'u_mateo',
      '/src/assets/images/ig_alpine_trail_1798115398200.jpg',
      'original',
      'Above the clouds this morning',
      311,
      hoursAgo(6),
      hoursFromNow(18)
    );
    insertStory.run(
      'st_hana_1',
      'u_hana',
      '/src/assets/images/ig_artisan_ceramics_1798115398204.jpg',
      'original',
      'Unloading the bisque kiln today',
      64,
      hoursAgo(8),
      hoursFromNow(16)
    );

    // Seed comments
    const insertComment = db.prepare(`
      INSERT INTO comments (id, post_id, user_id, parent_id, body, likes_count, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insertComment.run('c1', 'p_amalfi', 'u_clara', null, 'The palette in this frame is unreal. What film stock did you shoot?', 34, hoursAgo(1.5));
    insertComment.run('c2', 'p_amalfi', 'u_elena', 'c1', 'Portra 400 metered a stop over for the shadows!', 18, hoursAgo(1.2));
    insertComment.run('c3', 'p_amalfi', 'u_mateo', null, 'Need to get back to this coastline before autumn.', 12, hoursAgo(1));
    insertComment.run('c4', 'p_tokyo_rain', 'u_elena', null, 'Those amber reflections on the wet stone are pure cinema.', 49, hoursAgo(4));
    insertComment.run('c5', 'p_tokyo_rain', 'u_demo', null, 'Always my favorite light in Tokyo right after rain.', 14, hoursAgo(3));
    insertComment.run('c6', 'p_courtyard', 'u_hana', null, 'The shadow cutting the olive tree feels painted.', 21, hoursAgo(7));
    insertComment.run('c7', 'p_dolomites', 'u_kenji', null, '4:20 AM wake-up completely justified.', 37, hoursAgo(11));
    insertComment.run('c8', 'p_morning_latte', 'u_clara', null, 'That travertine table sunlight is perfection.', 19, hoursAgo(16));

    db.exec(`
      UPDATE posts SET comments_count = (
        SELECT COUNT(*) FROM comments c WHERE c.post_id = posts.id
      );
    `);

    // Seed demo user collections
    const insertCollection = db.prepare(`
      INSERT INTO collections (id, user_id, name, is_default, updated_at)
      VALUES (?, ?, ?, ?, ?)
    `);
    insertCollection.run('col_all', 'u_demo', 'All posts', 1, hoursAgo(2));
    insertCollection.run('col_places', 'u_demo', 'Travel & Light', 0, hoursAgo(4));
    insertCollection.run('col_spaces', 'u_demo', 'Spaces & Craft', 0, hoursAgo(6));

    const insertColItem = db.prepare('INSERT INTO collection_items (collection_id, post_id) VALUES (?, ?)');
    insertColItem.run('col_all', 'p_amalfi');
    insertColItem.run('col_all', 'p_tokyo_rain');
    insertColItem.run('col_all', 'p_courtyard');
    insertColItem.run('col_places', 'p_amalfi');
    insertColItem.run('col_places', 'p_dolomites');
    insertColItem.run('col_spaces', 'p_courtyard');
    insertColItem.run('col_spaces', 'p_ceramics');

    // Seed DM conversations
    const insertConvo = db.prepare(`
      INSERT INTO conversations (id, user_a, user_b, last_message, last_message_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const insertMsg = db.prepare(`
      INSERT INTO messages (id, conversation_id, sender_id, body, shared_post_id, is_read, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const [a1, b1] = pairUsers('u_demo', 'u_elena');
    insertConvo.run('cv_elena', a1, b1, 'Sending you the cafe pin in Florence too!', hoursAgo(1), hoursAgo(12));
    insertMsg.run('m1', 'cv_elena', 'u_demo', 'That Positano shot stopping me mid-scroll today.', null, 1, hoursAgo(2));
    insertMsg.run('m2', 'cv_elena', 'u_elena', 'Thank you! Light only lasted about fifteen minutes.', 'p_amalfi', 1, hoursAgo(1.5));
    insertMsg.run('m3', 'cv_elena', 'u_elena', 'Sending you the cafe pin in Florence too!', null, 0, hoursAgo(1));

    const [a2, b2] = pairUsers('u_demo', 'u_kenji');
    insertConvo.run('cv_kenji', a2, b2, 'Let me know next time you fly through Tokyo.', hoursAgo(6), hoursAgo(24));
    insertMsg.run('m4', 'cv_kenji', 'u_kenji', 'Let me know next time you fly through Tokyo.', null, 1, hoursAgo(6));

    // Seed notifications for demo user
    const insertNotif = db.prepare(`
      INSERT INTO notifications (id, user_id, actor_id, type, post_id, text, is_read, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertNotif.run('n1', 'u_demo', 'u_clara', 'like', 'p_morning_latte', 'liked your photo.', 0, hoursAgo(3));
    insertNotif.run('n2', 'u_demo', 'u_clara', 'comment', 'p_morning_latte', 'commented: That travertine table sunlight is perfection.', 0, hoursAgo(4));
    insertNotif.run('n3', 'u_demo', 'u_elena', 'follow', null, 'started following you.', 1, hoursAgo(15));
    insertNotif.run('n4', 'u_demo', 'u_mateo', 'like', 'p_reading_desk', 'liked your photo.', 1, hoursAgo(26));
  });

  seedTx();
}

initSchema();
seedIfEmpty();
