// server.ts
import compression from "compression";
import crypto3 from "crypto";
import express from "express";
import http from "http";
import path2 from "path";
import fs2 from "fs";
import { decode, encode } from "@msgpack/msgpack";
import { WebSocketServer, WebSocket } from "ws";

// server/handlers.ts
import crypto2 from "crypto";

// server/db.ts
import Database from "better-sqlite3";
import crypto from "crypto";
import fs from "fs";
import path from "path";
function resolveDataDir() {
  const preferred = path.resolve(process.cwd(), "data");
  try {
    if (!fs.existsSync(preferred)) {
      fs.mkdirSync(preferred, { recursive: true });
    }
    fs.accessSync(preferred, fs.constants.W_OK);
    return preferred;
  } catch {
    const fallback = path.resolve("/tmp", "openinstagram-data");
    if (!fs.existsSync(fallback)) {
      fs.mkdirSync(fallback, { recursive: true });
    }
    return fallback;
  }
}
var DATA_DIR = resolveDataDir();
var UPLOADS_DIR = path.join(DATA_DIR, "uploads");
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}
var DB_PATH = path.join(DATA_DIR, "instagram.sqlite");
var db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("synchronous = NORMAL");
db.pragma("cache_size = -64000");
db.pragma("temp_store = MEMORY");
db.pragma("mmap_size = 268435456");
db.pragma("busy_timeout = 5000");
db.pragma("foreign_keys = ON");
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}
function verifyPassword(password, stored) {
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}
function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}
function createSessionToken(userId) {
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashToken(rawToken);
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 1e3 * 60 * 60 * 24 * 30).toISOString();
  db.prepare(
    "INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)"
  ).run(id, userId, tokenHash, expiresAt);
  return rawToken;
}
function extractHashtagsFromCaption(caption) {
  const matches = caption.match(/#([a-zA-Z0-9_]{1,40})/g) ?? [];
  return [...new Set(matches.map((m) => m.slice(1).toLowerCase()))].slice(0, 12);
}
function initSchema() {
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
function syncPostFts(postId) {
  const row = db.prepare(
    `SELECT p.id, p.caption, p.location, p.hashtags_json, u.name AS author_name, u.handle AS author_handle
       FROM posts p JOIN users u ON u.id = p.author_id
       WHERE p.id = ?`
  ).get(postId);
  db.prepare("DELETE FROM posts_fts WHERE post_id = ?").run(postId);
  if (row) {
    let tags = "";
    try {
      tags = JSON.parse(row.hashtags_json).join(" ");
    } catch {
      tags = "";
    }
    db.prepare(
      "INSERT INTO posts_fts (post_id, caption, location, hashtags, author_name, author_handle) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(row.id, row.caption, row.location, tags, row.author_name, row.author_handle);
  }
}
function pairUsers(a, b) {
  return a < b ? [a, b] : [b, a];
}
function seedIfEmpty() {
  const count = db.prepare("SELECT COUNT(*) AS c FROM posts").get().c;
  if (count > 0) return;
  const demoPasswordHash = hashPassword(crypto.randomBytes(24).toString("hex"));
  const hoursAgo = (h) => new Date(Date.now() - h * 36e5).toISOString();
  const hoursFromNow = (h) => new Date(Date.now() + h * 36e5).toISOString();
  const seedTx = db.transaction(() => {
    const insertUser = db.prepare(`
      INSERT INTO users (id, name, handle, email, password_hash, bio, website, avatar_color, avatar_url, initials, verified, followers_count, following_count, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const users = [
      {
        id: "u_demo",
        name: "Saransh Verma",
        handle: "saransh",
        email: "demo@openinstagram.local",
        bio: "Visual notes, calm architecture & local-first software.\nShooting 35mm & digital.",
        website: "openinstagram.app",
        color: "#2563EB",
        avatarUrl: null,
        initials: "SV",
        verified: 1,
        followers: 1284,
        following: 4
      },
      {
        id: "u_elena",
        name: "Elena Moretti",
        handle: "elenamoretti",
        email: "elena@openinstagram.local",
        bio: "Coastal light, Mediterranean architecture & slow travel diaries.\nBased in Florence.",
        website: "elenamoretti.studio",
        color: "#D97706",
        avatarUrl: "/src/assets/images/ig_coastal_sunset_1798115397145.jpg",
        initials: "EM",
        verified: 1,
        followers: 48200,
        following: 312
      },
      {
        id: "u_kenji",
        name: "Kenji Takahashi",
        handle: "kenji.frames",
        email: "kenji@openinstagram.local",
        bio: "Night walks, rain reflections & 50mm documentary street photography in Tokyo.",
        website: "kenjiframes.jp",
        color: "#1E293B",
        avatarUrl: "/src/assets/images/ig_tokyo_neon_rain_1798115398502.jpg",
        initials: "KT",
        verified: 1,
        followers: 62900,
        following: 194
      },
      {
        id: "u_clara",
        name: "Clara Holm",
        handle: "claraholm",
        email: "clara@openinstagram.local",
        bio: "Minimal spaces, travertine shadows & morning espresso rituals.\nCopenhagen.",
        website: "claraholm.dk",
        color: "#64748B",
        avatarUrl: "/src/assets/images/ig_minimal_architecture_1798115398284.jpg",
        initials: "CH",
        verified: 1,
        followers: 34100,
        following: 228
      },
      {
        id: "u_mateo",
        name: "Mateo Rivera",
        handle: "mateo.alpine",
        email: "mateo@openinstagram.local",
        bio: "Chasing sunrise ridges from the Dolomites to Patagonia.\nMountain guide & photographer.",
        website: "mateorivera.photo",
        color: "#0F766E",
        avatarUrl: "/src/assets/images/ig_alpine_trail_1798115398200.jpg",
        initials: "MR",
        verified: 1,
        followers: 29450,
        following: 180
      },
      {
        id: "u_hana",
        name: "Hana Lindqvist",
        handle: "hana.ceramics",
        email: "hana@openinstagram.local",
        bio: "Wheel-thrown stoneware, raw oak shelves & quiet studio mornings.",
        website: "hanaceramics.co",
        color: "#92400E",
        avatarUrl: "/src/assets/images/ig_artisan_ceramics_1798115398204.jpg",
        initials: "HL",
        verified: 0,
        followers: 18720,
        following: 410
      }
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
    const insertTag = db.prepare("INSERT OR IGNORE INTO post_hashtags (post_id, tag) VALUES (?, ?)");
    const seedPosts = [
      {
        id: "p_amalfi",
        authorId: "u_elena",
        caption: "Last twenty minutes of light dropping behind the cliffside in Positano. That warm terracotta against calm turquoise water never gets old. #travel #coastal #goldenhour #film",
        location: "Positano, Amalfi Coast",
        category: "travel",
        isReel: 1,
        audioLabel: "Elena Moretti \xB7 Mediterranean Dusk",
        media: [
          {
            url: "/src/assets/images/ig_coastal_sunset_1798115397145.jpg",
            filter: "original",
            aspect: "4:5",
            alt: "Mediterranean cliffside villas overlooking turquoise sea at golden hour"
          },
          {
            url: "/src/assets/images/ig_minimal_architecture_1798115398284.jpg",
            filter: "warm",
            aspect: "4:5",
            alt: "Sunlit limestone courtyard with reflecting pool"
          }
        ],
        likes: 2841,
        createdAt: hoursAgo(2)
      },
      {
        id: "p_tokyo_rain",
        authorId: "u_kenji",
        caption: "Blue hour right after a sudden summer downpour in Yanaka. Paper lanterns turn every wet cobblestone into a quiet mirror. Shot on 35mm f/1.8. #street #tokyo #nightphotography #film",
        location: "Yanaka, Tokyo",
        category: "street",
        isReel: 1,
        audioLabel: "Kenji Takahashi \xB7 Rain on Lantern Alley",
        media: [
          {
            url: "/src/assets/images/ig_tokyo_neon_rain_1798115398502.jpg",
            filter: "original",
            aspect: "4:5",
            alt: "Quiet narrow Tokyo backstreet at blue hour with glowing paper lanterns on wet cobblestones"
          }
        ],
        likes: 4192,
        createdAt: hoursAgo(5)
      },
      {
        id: "p_courtyard",
        authorId: "u_clara",
        caption: "Geometry, silence, and one very patient olive tree. Watching the shadow line slide across the limestone wall at 4:15 PM. #architecture #minimal #lightandshadow",
        location: "Mallorca, Spain",
        category: "architecture",
        isReel: 0,
        audioLabel: "Original audio",
        media: [
          {
            url: "/src/assets/images/ig_minimal_architecture_1798115398284.jpg",
            filter: "original",
            aspect: "4:5",
            alt: "Minimalist concrete and limestone courtyard with reflecting pool and olive tree"
          },
          {
            url: "/src/assets/images/ig_espresso_cafe_1798115396606.jpg",
            filter: "lark",
            aspect: "4:5",
            alt: "Morning latte and croissant on travertine table"
          }
        ],
        likes: 1938,
        createdAt: hoursAgo(9)
      },
      {
        id: "p_dolomites",
        authorId: "u_mateo",
        caption: "Woke up at 4:20 AM for this ridge walk above the clouds. When the pink mist finally parted around the Seceda spires, nobody on the trail said a word. #travel #dolomites #alpine #nature",
        location: "Seceda Ridge, Dolomites",
        category: "travel",
        isReel: 1,
        audioLabel: "Mateo Rivera \xB7 High Ridge Morning",
        media: [
          {
            url: "/src/assets/images/ig_alpine_trail_1798115398200.jpg",
            filter: "original",
            aspect: "4:5",
            alt: "Hiker walking along a sunlit alpine ridge overlooking misty Dolomites peaks at sunrise"
          }
        ],
        likes: 5320,
        createdAt: hoursAgo(14)
      },
      {
        id: "p_morning_latte",
        authorId: "u_demo",
        caption: "Slow Saturday morning table: travertine sunlight, flaky croissant, and zero notifications until the cup is empty. #coffee #minimal #food #morning",
        location: "Atelier Roasters, Lisbon",
        category: "food",
        isReel: 0,
        audioLabel: "Original audio",
        media: [
          {
            url: "/src/assets/images/ig_espresso_cafe_1798115396606.jpg",
            filter: "original",
            aspect: "4:5",
            alt: "Ceramic cup of rosetta latte art beside a butter croissant on sunlit travertine table"
          }
        ],
        likes: 842,
        createdAt: hoursAgo(20)
      },
      {
        id: "p_ceramics",
        authorId: "u_hana",
        caption: "Fresh out of the bisque kiln and resting beside the garden window. Testing a new matte iron-speckled clay body this week. #craft #ceramics #minimal #studio",
        location: "Studio North, Kyoto",
        category: "minimal",
        isReel: 1,
        audioLabel: "Hana Lindqvist \xB7 Quiet Kiln Room",
        media: [
          {
            url: "/src/assets/images/ig_artisan_ceramics_1798115398204.jpg",
            filter: "original",
            aspect: "4:5",
            alt: "Handcrafted matte stoneware vases arranged on raw oak shelves beside a sunlit window"
          }
        ],
        likes: 1564,
        createdAt: hoursAgo(28)
      },
      {
        id: "p_reading_desk",
        authorId: "u_demo",
        caption: "Notebook margins, warm afternoon lamp, and a stack of print essays. Keeping analog corners alive in a digital week. #film #minimal #workspace #design",
        location: "Home Studio",
        category: "film",
        isReel: 0,
        audioLabel: "Original audio",
        media: [
          {
            url: "/src/assets/images/story_quiet_reading_1798113793157.jpg",
            filter: "warm",
            aspect: "4:5",
            alt: "Quiet sunlit reading desk with open book and notebook"
          }
        ],
        likes: 615,
        createdAt: hoursAgo(42)
      },
      {
        id: "p_letterpress",
        authorId: "u_clara",
        caption: "Visited an independent letterpress workshop this morning. Every wooden block carries fifty years of ink and tiny imperfections. #film #typography #craft #architecture",
        location: "Vesterbro, Copenhagen",
        category: "film",
        isReel: 0,
        audioLabel: "Original audio",
        media: [
          {
            url: "/src/assets/images/story_typography_craft_1798113793727.jpg",
            filter: "gingham",
            aspect: "4:5",
            alt: "Macro study of vintage letterpress type blocks in natural light"
          }
        ],
        likes: 1209,
        createdAt: hoursAgo(58)
      },
      {
        id: "p_atrium",
        authorId: "u_elena",
        caption: "Afternoon light cutting right through the reading atrium. Proof that public spaces built around silence age better than anything else. #architecture #travel #minimal",
        location: "Zurich, Switzerland",
        category: "architecture",
        isReel: 0,
        audioLabel: "Original audio",
        media: [
          {
            url: "/src/assets/images/story_local_first_1798113794547.jpg",
            filter: "original",
            aspect: "4:5",
            alt: "Quiet sunlit library atrium with tall timber shelves"
          }
        ],
        likes: 2104,
        createdAt: hoursAgo(72)
      }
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
    const insertFollow = db.prepare("INSERT INTO follows (follower_id, target_user_id) VALUES (?, ?)");
    insertFollow.run("u_demo", "u_elena");
    insertFollow.run("u_demo", "u_kenji");
    insertFollow.run("u_demo", "u_clara");
    insertFollow.run("u_demo", "u_mateo");
    const insertStory = db.prepare(`
      INSERT INTO stories (id, author_id, media_url, filter, caption, likes_count, created_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertStory.run(
      "st_elena_1",
      "u_elena",
      "/src/assets/images/ig_coastal_sunset_1798115397145.jpg",
      "original",
      "Positano golden hour",
      142,
      hoursAgo(1),
      hoursFromNow(23)
    );
    insertStory.run(
      "st_elena_2",
      "u_elena",
      "/src/assets/images/story_local_first_1798113794547.jpg",
      "warm",
      "Morning stop in Zurich",
      84,
      hoursAgo(0.5),
      hoursFromNow(23.5)
    );
    insertStory.run(
      "st_kenji_1",
      "u_kenji",
      "/src/assets/images/ig_tokyo_neon_rain_1798115398502.jpg",
      "original",
      "Just started raining in Yanaka",
      219,
      hoursAgo(3),
      hoursFromNow(21)
    );
    insertStory.run(
      "st_clara_1",
      "u_clara",
      "/src/assets/images/ig_minimal_architecture_1798115398284.jpg",
      "original",
      "4:15 PM courtyard light",
      98,
      hoursAgo(4),
      hoursFromNow(20)
    );
    insertStory.run(
      "st_mateo_1",
      "u_mateo",
      "/src/assets/images/ig_alpine_trail_1798115398200.jpg",
      "original",
      "Above the clouds this morning",
      311,
      hoursAgo(6),
      hoursFromNow(18)
    );
    insertStory.run(
      "st_hana_1",
      "u_hana",
      "/src/assets/images/ig_artisan_ceramics_1798115398204.jpg",
      "original",
      "Unloading the bisque kiln today",
      64,
      hoursAgo(8),
      hoursFromNow(16)
    );
    const insertComment = db.prepare(`
      INSERT INTO comments (id, post_id, user_id, parent_id, body, likes_count, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insertComment.run("c1", "p_amalfi", "u_clara", null, "The palette in this frame is unreal. What film stock did you shoot?", 34, hoursAgo(1.5));
    insertComment.run("c2", "p_amalfi", "u_elena", "c1", "Portra 400 metered a stop over for the shadows!", 18, hoursAgo(1.2));
    insertComment.run("c3", "p_amalfi", "u_mateo", null, "Need to get back to this coastline before autumn.", 12, hoursAgo(1));
    insertComment.run("c4", "p_tokyo_rain", "u_elena", null, "Those amber reflections on the wet stone are pure cinema.", 49, hoursAgo(4));
    insertComment.run("c5", "p_tokyo_rain", "u_demo", null, "Always my favorite light in Tokyo right after rain.", 14, hoursAgo(3));
    insertComment.run("c6", "p_courtyard", "u_hana", null, "The shadow cutting the olive tree feels painted.", 21, hoursAgo(7));
    insertComment.run("c7", "p_dolomites", "u_kenji", null, "4:20 AM wake-up completely justified.", 37, hoursAgo(11));
    insertComment.run("c8", "p_morning_latte", "u_clara", null, "That travertine table sunlight is perfection.", 19, hoursAgo(16));
    db.exec(`
      UPDATE posts SET comments_count = (
        SELECT COUNT(*) FROM comments c WHERE c.post_id = posts.id
      );
    `);
    const insertCollection = db.prepare(`
      INSERT INTO collections (id, user_id, name, is_default, updated_at)
      VALUES (?, ?, ?, ?, ?)
    `);
    insertCollection.run("col_all", "u_demo", "All posts", 1, hoursAgo(2));
    insertCollection.run("col_places", "u_demo", "Travel & Light", 0, hoursAgo(4));
    insertCollection.run("col_spaces", "u_demo", "Spaces & Craft", 0, hoursAgo(6));
    const insertColItem = db.prepare("INSERT INTO collection_items (collection_id, post_id) VALUES (?, ?)");
    insertColItem.run("col_all", "p_amalfi");
    insertColItem.run("col_all", "p_tokyo_rain");
    insertColItem.run("col_all", "p_courtyard");
    insertColItem.run("col_places", "p_amalfi");
    insertColItem.run("col_places", "p_dolomites");
    insertColItem.run("col_spaces", "p_courtyard");
    insertColItem.run("col_spaces", "p_ceramics");
    const insertConvo = db.prepare(`
      INSERT INTO conversations (id, user_a, user_b, last_message, last_message_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const insertMsg = db.prepare(`
      INSERT INTO messages (id, conversation_id, sender_id, body, shared_post_id, is_read, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const [a1, b1] = pairUsers("u_demo", "u_elena");
    insertConvo.run("cv_elena", a1, b1, "Sending you the cafe pin in Florence too!", hoursAgo(1), hoursAgo(12));
    insertMsg.run("m1", "cv_elena", "u_demo", "That Positano shot stopping me mid-scroll today.", null, 1, hoursAgo(2));
    insertMsg.run("m2", "cv_elena", "u_elena", "Thank you! Light only lasted about fifteen minutes.", "p_amalfi", 1, hoursAgo(1.5));
    insertMsg.run("m3", "cv_elena", "u_elena", "Sending you the cafe pin in Florence too!", null, 0, hoursAgo(1));
    const [a2, b2] = pairUsers("u_demo", "u_kenji");
    insertConvo.run("cv_kenji", a2, b2, "Let me know next time you fly through Tokyo.", hoursAgo(6), hoursAgo(24));
    insertMsg.run("m4", "cv_kenji", "u_kenji", "Let me know next time you fly through Tokyo.", null, 1, hoursAgo(6));
    const insertNotif = db.prepare(`
      INSERT INTO notifications (id, user_id, actor_id, type, post_id, text, is_read, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertNotif.run("n1", "u_demo", "u_clara", "like", "p_morning_latte", "liked your photo.", 0, hoursAgo(3));
    insertNotif.run("n2", "u_demo", "u_clara", "comment", "p_morning_latte", "commented: That travertine table sunlight is perfection.", 0, hoursAgo(4));
    insertNotif.run("n3", "u_demo", "u_elena", "follow", null, "started following you.", 1, hoursAgo(15));
    insertNotif.run("n4", "u_demo", "u_mateo", "like", "p_reading_desk", "liked your photo.", 1, hoursAgo(26));
  });
  seedTx();
}
initSchema();
seedIfEmpty();

// server/handlers.ts
var ALLOWED_FILTERS = /* @__PURE__ */ new Set(["original", "clarendon", "gingham", "moon", "lark", "warm"]);
var ALLOWED_ASPECTS = /* @__PURE__ */ new Set(["4:5", "1:1", "16:9"]);
function safeMediaUrl(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/src/assets/")) return trimmed;
  if (trimmed.startsWith("/api/uploads/")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") return trimmed;
  } catch {
    return null;
  }
  return null;
}
function safeWebsiteUrl(value) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim().slice(0, 120);
  if (!trimmed) return "";
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return "";
  return trimmed;
}
function getInitials(name) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
function getUserFromToken(token) {
  if (!token || typeof token !== "string") return null;
  const tokenHash = hashToken(token);
  const row = db.prepare(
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
  ).get(tokenHash);
  if (!row) return null;
  return {
    id: String(row.id),
    name: String(row.name),
    handle: String(row.handle),
    email: String(row.email),
    bio: String(row.bio),
    website: String(row.website || ""),
    avatarColor: String(row.avatar_color),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    initials: String(row.initials),
    verified: Boolean(row.verified),
    theme: row.theme === "dark" ? "dark" : "light",
    followersCount: Number(row.followers_count),
    followingCount: Number(row.following_count),
    postsCount: Number(row.posts_count),
    unreadMessages: Number(row.unread_messages),
    unreadNotifications: Number(row.unread_notifications)
  };
}
function requireUser(token) {
  const user = getUserFromToken(token);
  if (!user) throw new Error("Please sign in to continue.");
  return user;
}
var POST_SELECT = `
  SELECT p.id, p.author_id, p.caption, p.location, p.category, p.is_reel, p.audio_label,
         p.media_json, p.hashtags_json, p.likes_count, p.comments_count, p.created_at,
         u.name AS author_name, u.handle AS author_handle, u.bio AS author_bio, u.website AS author_website,
         u.avatar_color AS author_avatar_color, u.avatar_url AS author_avatar_url,
         u.initials AS author_initials, u.verified AS author_verified,
         u.followers_count AS author_followers_count, u.following_count AS author_following_count
  FROM posts p
  JOIN users u ON u.id = p.author_id
`;
function getActiveStoryStatus(authorIds, viewerId) {
  const map = /* @__PURE__ */ new Map();
  if (authorIds.length === 0) return map;
  const placeholders = authorIds.map(() => "?").join(",");
  const rows = db.prepare(
    `SELECT s.author_id, s.id,
              EXISTS(SELECT 1 FROM story_views sv WHERE sv.story_id = s.id AND sv.user_id = COALESCE(?, '')) AS seen
       FROM stories s
       WHERE s.author_id IN (${placeholders}) AND s.expires_at > datetime('now')`
  ).all(viewerId, ...authorIds);
  for (const r of rows) {
    const curr = map.get(r.author_id) ?? { hasActive: false, hasUnseen: false };
    curr.hasActive = true;
    if (!r.seen) curr.hasUnseen = true;
    map.set(r.author_id, curr);
  }
  return map;
}
function hydratePosts(rows, viewerId) {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => String(r.id));
  const authorIds = [...new Set(rows.map((r) => String(r.author_id)))];
  const storyStatus = getActiveStoryStatus(authorIds, viewerId);
  let likedSet = /* @__PURE__ */ new Set();
  const savedByPost = /* @__PURE__ */ new Map();
  let followingSet = /* @__PURE__ */ new Set();
  if (viewerId) {
    const postPh = ids.map(() => "?").join(",");
    const likedRows = db.prepare(`SELECT post_id FROM post_likes WHERE user_id = ? AND post_id IN (${postPh})`).all(viewerId, ...ids);
    likedSet = new Set(likedRows.map((l) => l.post_id));
    const savedRows = db.prepare(
      `SELECT ci.post_id, ci.collection_id
         FROM collection_items ci
         JOIN collections c ON c.id = ci.collection_id
         WHERE c.user_id = ? AND ci.post_id IN (${postPh})`
    ).all(viewerId, ...ids);
    for (const s of savedRows) {
      const arr = savedByPost.get(s.post_id) ?? [];
      arr.push(s.collection_id);
      savedByPost.set(s.post_id, arr);
    }
    const authPh = authorIds.map(() => "?").join(",");
    const followRows = db.prepare(`SELECT target_user_id FROM follows WHERE follower_id = ? AND target_user_id IN (${authPh})`).all(viewerId, ...authorIds);
    followingSet = new Set(followRows.map((f) => f.target_user_id));
  }
  return rows.map((r) => {
    const id = String(r.id);
    const authorId = String(r.author_id);
    let media = [];
    let hashtags = [];
    try {
      media = JSON.parse(String(r.media_json));
    } catch {
      media = [];
    }
    try {
      hashtags = JSON.parse(String(r.hashtags_json));
    } catch {
      hashtags = [];
    }
    const savedCols = savedByPost.get(id) ?? [];
    const st = storyStatus.get(authorId);
    return {
      id,
      authorId,
      caption: String(r.caption),
      location: String(r.location || ""),
      category: String(r.category || "photography"),
      isReel: Boolean(r.is_reel),
      audioLabel: String(r.audio_label || "Original audio"),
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
        bio: String(r.author_bio || ""),
        website: String(r.author_website || ""),
        avatarColor: String(r.author_avatar_color),
        avatarUrl: r.author_avatar_url ? String(r.author_avatar_url) : null,
        initials: String(r.author_initials),
        verified: Boolean(r.author_verified),
        followersCount: Number(r.author_followers_count),
        followingCount: Number(r.author_following_count),
        isFollowing: followingSet.has(authorId),
        hasActiveStory: Boolean(st?.hasActive),
        hasUnseenStory: Boolean(st?.hasUnseen)
      }
    };
  });
}
function getPostComments(postId, viewerId) {
  const rows = db.prepare(
    `SELECT c.id, c.post_id, c.parent_id, c.body, c.likes_count, c.created_at,
              u.id AS author_id, u.name AS author_name, u.handle AS author_handle,
              u.avatar_color AS author_avatar_color, u.initials AS author_initials, u.verified AS author_verified,
              EXISTS(SELECT 1 FROM comment_likes cl WHERE cl.comment_id = c.id AND cl.user_id = COALESCE(?, '')) AS is_liked
       FROM comments c
       JOIN users u ON u.id = c.user_id
       WHERE c.post_id = ?
       ORDER BY c.created_at ASC`
  ).all(viewerId, postId);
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
      verified: Boolean(r.author_verified)
    }
  }));
}
function getPostDetail(postId, viewerId) {
  const row = db.prepare(`${POST_SELECT} WHERE p.id = ? LIMIT 1`).get(postId);
  if (!row) throw new Error("Post not found.");
  const summary = hydratePosts([row], viewerId)[0];
  return {
    ...summary,
    comments: getPostComments(postId, viewerId)
  };
}
function getStoryRings(viewerId) {
  const rows = db.prepare(
    `SELECT s.id, s.author_id, s.media_url, s.filter, s.caption, s.likes_count, s.created_at, s.expires_at,
              u.name, u.handle, u.bio, u.avatar_color, u.avatar_url, u.initials, u.verified, u.followers_count, u.following_count,
              EXISTS(SELECT 1 FROM story_views sv WHERE sv.story_id = s.id AND sv.user_id = COALESCE(?, '')) AS is_seen,
              EXISTS(SELECT 1 FROM story_likes sl WHERE sl.story_id = s.id AND sl.user_id = COALESCE(?, '')) AS is_liked
       FROM stories s
       JOIN users u ON u.id = s.author_id
       WHERE s.expires_at > datetime('now')
       ORDER BY s.created_at ASC`
  ).all(viewerId, viewerId);
  const groups = /* @__PURE__ */ new Map();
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
          bio: String(r.bio || ""),
          avatarColor: String(r.avatar_color),
          avatarUrl: r.avatar_url ? String(r.avatar_url) : null,
          initials: String(r.initials),
          verified: Boolean(r.verified),
          followersCount: Number(r.followers_count),
          followingCount: Number(r.following_count),
          hasActiveStory: true,
          hasUnseenStory: false
        },
        items: [],
        hasUnseen: false,
        latestAt: createdAt
      };
      groups.set(authorId, group);
    }
    group.items.push({
      id: String(r.id),
      authorId,
      mediaUrl: String(r.media_url),
      filter: ALLOWED_FILTERS.has(String(r.filter)) ? String(r.filter) : "original",
      caption: String(r.caption || ""),
      createdAt,
      expiresAt: String(r.expires_at),
      isSeen,
      isLiked: Boolean(r.is_liked),
      likesCount: Number(r.likes_count)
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
function getSuggestions(viewerId) {
  const rows = db.prepare(
    `SELECT u.id, u.name, u.handle, u.bio, u.avatar_color, u.avatar_url, u.initials, u.verified, u.followers_count, u.following_count
       FROM users u
       WHERE u.id != COALESCE(?, '')
       ORDER BY u.followers_count DESC
       LIMIT 5`
  ).all(viewerId);
  const followed = viewerId ? new Set(
    db.prepare("SELECT target_user_id FROM follows WHERE follower_id = ?").all(viewerId).map(
      (r) => r.target_user_id
    )
  ) : /* @__PURE__ */ new Set();
  const stMap = getActiveStoryStatus(rows.map((r) => String(r.id)), viewerId);
  return rows.map((r) => {
    const id = String(r.id);
    const st = stMap.get(id);
    return {
      id,
      name: String(r.name),
      handle: String(r.handle),
      bio: String(r.bio || ""),
      avatarColor: String(r.avatar_color),
      avatarUrl: r.avatar_url ? String(r.avatar_url) : null,
      initials: String(r.initials),
      verified: Boolean(r.verified),
      followersCount: Number(r.followers_count),
      followingCount: Number(r.following_count),
      isFollowing: followed.has(id),
      hasActiveStory: Boolean(st?.hasActive),
      hasUnseenStory: Boolean(st?.hasUnseen)
    };
  });
}
function getCollections(userId) {
  if (!userId) return [];
  const rows = db.prepare(
    `SELECT id, name, is_default, updated_at
       FROM collections
       WHERE user_id = ?
       ORDER BY is_default DESC, updated_at DESC`
  ).all(userId);
  return rows.map((r) => {
    const id = String(r.id);
    const items = db.prepare(
      `SELECT p.id, p.media_json
         FROM collection_items ci
         JOIN posts p ON p.id = ci.post_id
         WHERE ci.collection_id = ?
         ORDER BY ci.added_at DESC`
    ).all(id);
    const previews = [];
    for (const item of items) {
      if (previews.length >= 4) break;
      try {
        const media = JSON.parse(item.media_json);
        if (media[0]?.url) previews.push(media[0].url);
      } catch {
      }
    }
    return {
      id,
      name: String(r.name),
      isDefault: Boolean(r.is_default),
      postsCount: items.length,
      postIds: items.map((i) => i.id),
      previewImages: previews,
      updatedAt: String(r.updated_at)
    };
  });
}
function getConversations(userId) {
  if (!userId) return [];
  const rows = db.prepare(
    `SELECT c.id, c.last_message, c.last_message_at,
              CASE WHEN c.user_a = ? THEN c.user_b ELSE c.user_a END AS peer_id,
              (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_id != ? AND m.is_read = 0) AS unread_count
       FROM conversations c
       WHERE c.user_a = ? OR c.user_b = ?
       ORDER BY COALESCE(c.last_message_at, c.created_at) DESC`
  ).all(userId, userId, userId, userId);
  const results = [];
  for (const r of rows) {
    const peerId = String(r.peer_id);
    const peer = db.prepare(
      `SELECT id, name, handle, bio, avatar_color, avatar_url, initials, verified, followers_count, following_count
         FROM users WHERE id = ?`
    ).get(peerId);
    if (!peer) continue;
    results.push({
      id: String(r.id),
      peer: {
        id: String(peer.id),
        name: String(peer.name),
        handle: String(peer.handle),
        bio: String(peer.bio || ""),
        avatarColor: String(peer.avatar_color),
        avatarUrl: peer.avatar_url ? String(peer.avatar_url) : null,
        initials: String(peer.initials),
        verified: Boolean(peer.verified),
        followersCount: Number(peer.followers_count),
        followingCount: Number(peer.following_count)
      },
      lastMessage: String(r.last_message || ""),
      lastMessageAt: r.last_message_at ? String(r.last_message_at) : null,
      unreadCount: Number(r.unread_count)
    });
  }
  return results;
}
function getMessages(conversationId, userId) {
  const convo = db.prepare("SELECT user_a, user_b FROM conversations WHERE id = ?").get(conversationId);
  if (!convo || convo.user_a !== userId && convo.user_b !== userId) {
    throw new Error("Conversation not found.");
  }
  const rows = db.prepare(
    `SELECT m.id, m.conversation_id, m.sender_id, m.body, m.shared_post_id, m.created_at,
              p.caption AS post_caption, p.media_json AS post_media, u.handle AS post_author_handle
       FROM messages m
       LEFT JOIN posts p ON p.id = m.shared_post_id
       LEFT JOIN users u ON u.id = p.author_id
       WHERE m.conversation_id = ?
       ORDER BY m.created_at ASC`
  ).all(conversationId);
  return rows.map((r) => {
    let sharedPost = null;
    if (r.shared_post_id && r.post_media) {
      try {
        const media = JSON.parse(String(r.post_media));
        if (media[0]?.url) {
          sharedPost = {
            id: String(r.shared_post_id),
            authorHandle: String(r.post_author_handle || ""),
            caption: String(r.post_caption || ""),
            coverUrl: media[0].url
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
      createdAt: String(r.created_at)
    };
  });
}
function getNotifications(userId) {
  if (!userId) return [];
  const rows = db.prepare(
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
  ).all(userId);
  return rows.map((r) => {
    let postCover = null;
    if (r.post_media) {
      try {
        const media = JSON.parse(String(r.post_media));
        postCover = media[0]?.url ?? null;
      } catch {
        postCover = null;
      }
    }
    return {
      id: String(r.id),
      type: String(r.type),
      actor: {
        id: String(r.actor_id),
        name: String(r.actor_name),
        handle: String(r.actor_handle),
        avatarColor: String(r.actor_avatar_color),
        initials: String(r.actor_initials),
        verified: Boolean(r.actor_verified)
      },
      postId: r.post_id ? String(r.post_id) : null,
      postCover,
      text: String(r.text),
      isRead: Boolean(r.is_read),
      createdAt: String(r.created_at)
    };
  });
}
function createNotification(broadcast2, userId, actor, type, text, postId = null) {
  if (userId === actor.id) return;
  const id = `n_${crypto2.randomUUID().slice(0, 12)}`;
  const createdAt = (/* @__PURE__ */ new Date()).toISOString();
  db.prepare(
    `INSERT INTO notifications (id, user_id, actor_id, type, post_id, text, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(id, userId, actor.id, type, postId, text, createdAt);
  let postCover = null;
  if (postId) {
    const p = db.prepare("SELECT media_json FROM posts WHERE id = ?").get(postId);
    if (p) {
      try {
        postCover = JSON.parse(p.media_json)[0]?.url ?? null;
      } catch {
        postCover = null;
      }
    }
  }
  const notification = {
    id,
    type,
    actor: {
      id: actor.id,
      name: actor.name,
      handle: actor.handle,
      avatarColor: actor.avatarColor,
      initials: actor.initials,
      verified: actor.verified
    },
    postId,
    postCover,
    text,
    isRead: false,
    createdAt
  };
  broadcast2({
    event: "notification_created",
    payload: { notification },
    targetUserIds: [userId]
  });
}
function getExploreCategories() {
  const counts = db.prepare("SELECT category, COUNT(*) AS c FROM posts GROUP BY category ORDER BY c DESC").all();
  const labelMap = {
    travel: "Travel",
    street: "Street",
    architecture: "Architecture",
    food: "Food & Cafe",
    minimal: "Minimal",
    film: "Film",
    photography: "Photography"
  };
  const total = counts.reduce((acc, row) => acc + row.c, 0);
  return [
    { slug: "all", label: "For you", count: total },
    ...counts.map((r) => ({
      slug: r.category,
      label: labelMap[r.category] ?? r.category.charAt(0).toUpperCase() + r.category.slice(1),
      count: r.c
    }))
  ];
}
function getFeed(params, viewerId) {
  const start2 = performance.now();
  const limit = Math.min(Math.max(Number(params.limit) || 12, 1), 30);
  const tab = params.tab || "for-you";
  let rows;
  if (tab === "following" && viewerId) {
    rows = db.prepare(
      `${POST_SELECT}
         WHERE p.author_id = ? OR p.author_id IN (SELECT target_user_id FROM follows WHERE follower_id = ?)
         ORDER BY p.created_at DESC, p.id DESC
         LIMIT ?`
    ).all(viewerId, viewerId, limit + 1);
  } else if (params.cursor) {
    rows = db.prepare(
      `${POST_SELECT}
         WHERE p.created_at < ?
         ORDER BY p.created_at DESC, p.id DESC
         LIMIT ?`
    ).all(params.cursor, limit + 1);
  } else {
    rows = db.prepare(`${POST_SELECT} ORDER BY p.created_at DESC, p.id DESC LIMIT ?`).all(limit + 1);
  }
  const hasMore = rows.length > limit;
  const sliced = hasMore ? rows.slice(0, limit) : rows;
  const items = hydratePosts(sliced, viewerId);
  return {
    items,
    nextCursor: hasMore ? items[items.length - 1]?.createdAt ?? null : null,
    latencyMs: Number((performance.now() - start2).toFixed(2))
  };
}
function ensureConversation(userId, targetUserId) {
  const [a, b] = pairUsers(userId, targetUserId);
  const existing = db.prepare("SELECT id FROM conversations WHERE user_a = ? AND user_b = ?").get(a, b);
  if (existing) return existing.id;
  const id = `cv_${crypto2.randomUUID().slice(0, 12)}`;
  db.prepare(
    "INSERT INTO conversations (id, user_a, user_b, last_message, last_message_at) VALUES (?, ?, ?, ?, ?)"
  ).run(id, a, b, "", null);
  return id;
}
function dispatchRpc(req, broadcast2) {
  const start2 = performance.now();
  const params = req.params ?? {};
  const viewer = getUserFromToken(req.token);
  const viewerId = viewer?.id ?? null;
  try {
    let data;
    switch (req.method) {
      case "app.bootstrap": {
        const journalMode = String(db.pragma("journal_mode", { simple: true }));
        const postsIndexed = db.prepare("SELECT COUNT(*) AS c FROM posts_fts").get().c;
        const usersCount = db.prepare("SELECT COUNT(*) AS c FROM users").get().c;
        const storiesCount = db.prepare("SELECT COUNT(*) AS c FROM stories WHERE expires_at > datetime('now')").get().c;
        const messagesCount = db.prepare("SELECT COUNT(*) AS c FROM messages").get().c;
        const payload = {
          user: viewer,
          feed: getFeed({ tab: "for-you", limit: 18 }, viewerId),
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
            transport: "Binary MessagePack WebSocket RPC"
          }
        };
        data = payload;
        break;
      }
      case "auth.demo": {
        const demoRow = db.prepare("SELECT id FROM users WHERE id = ?").get("u_demo");
        if (!demoRow) throw new Error("Demo account unavailable.");
        const token = createSessionToken(demoRow.id);
        const user = getUserFromToken(token);
        data = {
          token,
          user,
          collections: getCollections(demoRow.id),
          conversations: getConversations(demoRow.id),
          notifications: getNotifications(demoRow.id),
          stories: getStoryRings(demoRow.id)
        };
        break;
      }
      case "auth.register": {
        const name = String(params.name ?? "").trim();
        const handleInput = String(params.handle ?? "").trim().toLowerCase().replace(/[^a-z0-9_.]/g, "");
        const email = String(params.email ?? "").trim().toLowerCase();
        const password = String(params.password ?? "");
        if (name.length < 2 || name.length > 60) throw new Error("Full name must be 2 to 60 characters.");
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
        if (password.length < 6) throw new Error("Password must be at least 6 characters.");
        const existsEmail = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
        if (existsEmail) throw new Error("An account with that email already exists.");
        let handle = handleInput.slice(0, 24) || name.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 18) || "creator";
        const existsHandle = db.prepare("SELECT id FROM users WHERE handle = ?").get(handle);
        if (existsHandle) {
          handle = `${handle.slice(0, 18)}${crypto2.randomBytes(2).toString("hex")}`;
        }
        const id = `u_${crypto2.randomUUID().slice(0, 12)}`;
        const colors = ["#0095F6", "#0F766E", "#D97706", "#BE123C", "#4F46E5", "#334155"];
        const avatarColor = colors[Math.floor(Math.random() * colors.length)];
        db.transaction(() => {
          db.prepare(
            `INSERT INTO users (id, name, handle, email, password_hash, bio, website, avatar_color, initials, verified, followers_count, following_count)
             VALUES (?, ?, ?, ?, ?, '', '', ?, ?, 0, 0, 0)`
          ).run(id, name, handle, email, hashPassword(password), avatarColor, getInitials(name));
          db.prepare(
            `INSERT INTO collections (id, user_id, name, is_default)
             VALUES (?, ?, 'All posts', 1)`
          ).run(`col_${crypto2.randomUUID().slice(0, 10)}`, id);
        })();
        const token = createSessionToken(id);
        data = {
          token,
          user: getUserFromToken(token),
          collections: getCollections(id),
          conversations: getConversations(id),
          notifications: getNotifications(id),
          stories: getStoryRings(id)
        };
        break;
      }
      case "auth.login": {
        const identifier = String(params.email ?? "").trim().toLowerCase();
        const password = String(params.password ?? "");
        const row = db.prepare("SELECT id, password_hash FROM users WHERE email = ? OR handle = ?").get(identifier, identifier);
        if (!row || !verifyPassword(password, row.password_hash)) {
          throw new Error("Incorrect username/email or password.");
        }
        const token = createSessionToken(row.id);
        data = {
          token,
          user: getUserFromToken(token),
          collections: getCollections(row.id),
          conversations: getConversations(row.id),
          notifications: getNotifications(row.id),
          stories: getStoryRings(row.id)
        };
        break;
      }
      case "auth.logout": {
        if (req.token) {
          db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(req.token));
        }
        data = { ok: true };
        break;
      }
      case "users.updateProfile": {
        const user = requireUser(req.token);
        const name = String(params.name ?? user.name).trim().slice(0, 60);
        const bio = String(params.bio ?? user.bio).trim().slice(0, 180);
        const website = safeWebsiteUrl(params.website ?? user.website);
        const theme = params.theme === "dark" ? "dark" : params.theme === "light" ? "light" : user.theme;
        if (name.length < 2) throw new Error("Name is too short.");
        db.prepare("UPDATE users SET name = ?, initials = ?, bio = ?, website = ?, theme = ? WHERE id = ?").run(
          name,
          getInitials(name),
          bio,
          website,
          theme,
          user.id
        );
        const myPosts = db.prepare("SELECT id FROM posts WHERE author_id = ?").all(user.id);
        for (const p of myPosts) syncPostFts(p.id);
        data = getUserFromToken(req.token);
        break;
      }
      case "users.profile": {
        const handle = String(params.handle ?? "").trim();
        const row = db.prepare(
          `SELECT id, name, handle, bio, website, avatar_color, avatar_url, initials, verified, followers_count, following_count,
                    (SELECT COUNT(*) FROM posts WHERE author_id = users.id) AS posts_count
             FROM users WHERE handle = ? OR id = ? LIMIT 1`
        ).get(handle, handle);
        if (!row) throw new Error("Profile not found.");
        const profileId = String(row.id);
        const isFollowing = viewerId ? Boolean(
          db.prepare("SELECT 1 FROM follows WHERE follower_id = ? AND target_user_id = ?").get(viewerId, profileId)
        ) : false;
        const stMap = getActiveStoryStatus([profileId], viewerId);
        const st = stMap.get(profileId);
        const postRows = db.prepare(`${POST_SELECT} WHERE p.author_id = ? ORDER BY p.created_at DESC`).all(profileId);
        const savedPostsRows = viewerId === profileId ? db.prepare(
          `${POST_SELECT}
                   WHERE p.id IN (
                     SELECT ci.post_id FROM collection_items ci
                     JOIN collections c ON c.id = ci.collection_id
                     WHERE c.user_id = ?
                   )
                   ORDER BY p.created_at DESC`
        ).all(viewerId) : [];
        data = {
          user: {
            id: profileId,
            name: String(row.name),
            handle: String(row.handle),
            bio: String(row.bio || ""),
            website: String(row.website || ""),
            avatarColor: String(row.avatar_color),
            avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
            initials: String(row.initials),
            verified: Boolean(row.verified),
            followersCount: Number(row.followers_count),
            followingCount: Number(row.following_count),
            postsCount: Number(row.posts_count),
            isFollowing,
            hasActiveStory: Boolean(st?.hasActive),
            hasUnseenStory: Boolean(st?.hasUnseen)
          },
          posts: hydratePosts(postRows, viewerId),
          savedPosts: hydratePosts(savedPostsRows, viewerId),
          collections: viewerId === profileId ? getCollections(viewerId) : []
        };
        break;
      }
      case "posts.feed": {
        data = getFeed(
          {
            tab: typeof params.tab === "string" ? params.tab : "for-you",
            cursor: typeof params.cursor === "string" ? params.cursor : null,
            limit: Number(params.limit) || 12
          },
          viewerId
        );
        break;
      }
      case "posts.explore": {
        const startExplore = performance.now();
        const category = String(params.category ?? "all").trim().toLowerCase();
        const hashtag = String(params.hashtag ?? "").trim().toLowerCase().replace(/^#/, "");
        let rows;
        if (hashtag) {
          rows = db.prepare(
            `${POST_SELECT}
               JOIN post_hashtags ph ON ph.post_id = p.id
               WHERE ph.tag = ?
               ORDER BY p.likes_count DESC, p.created_at DESC
               LIMIT 36`
          ).all(hashtag);
        } else if (category && category !== "all") {
          rows = db.prepare(
            `${POST_SELECT}
               WHERE p.category = ?
               ORDER BY p.likes_count DESC, p.created_at DESC
               LIMIT 36`
          ).all(category);
        } else {
          rows = db.prepare(`${POST_SELECT} ORDER BY p.likes_count DESC, p.created_at DESC LIMIT 36`).all();
        }
        data = {
          items: hydratePosts(rows, viewerId),
          categories: getExploreCategories(),
          latencyMs: Number((performance.now() - startExplore).toFixed(2))
        };
        break;
      }
      case "posts.reels": {
        const rows = db.prepare(`${POST_SELECT} ORDER BY p.is_reel DESC, p.likes_count DESC LIMIT 20`).all();
        data = hydratePosts(rows, viewerId);
        break;
      }
      case "posts.search": {
        const rawQuery = String(params.query ?? "").trim();
        if (!rawQuery) {
          data = { users: [], posts: [], hashtags: [], latencyMs: 0 };
          break;
        }
        const cleaned = rawQuery.replace(/^#/, "").replace(/^@/, "");
        const ftsQuery = cleaned.replace(/[^a-zA-Z0-9\s]/g, " ").split(/\s+/).filter(Boolean).map((t) => `${t}*`).join(" ");
        const postRows = ftsQuery ? db.prepare(
          `${POST_SELECT}
                 JOIN posts_fts fts ON fts.post_id = p.id
                 WHERE posts_fts MATCH ?
                 ORDER BY rank
                 LIMIT 18`
        ).all(ftsQuery) : [];
        const likePattern = `%${cleaned}%`;
        const userRows = db.prepare(
          `SELECT id, name, handle, bio, avatar_color, avatar_url, initials, verified, followers_count, following_count
             FROM users
             WHERE name LIKE ? OR handle LIKE ? OR bio LIKE ?
             ORDER BY followers_count DESC
             LIMIT 8`
        ).all(likePattern, likePattern, likePattern);
        const tagRows = db.prepare(
          `SELECT tag, COUNT(*) AS count FROM post_hashtags
             WHERE tag LIKE ?
             GROUP BY tag
             ORDER BY count DESC
             LIMIT 8`
        ).all(likePattern);
        const followed = viewerId ? new Set(
          db.prepare("SELECT target_user_id FROM follows WHERE follower_id = ?").all(viewerId).map(
            (r) => r.target_user_id
          )
        ) : /* @__PURE__ */ new Set();
        data = {
          posts: hydratePosts(postRows, viewerId),
          users: userRows.map((u) => ({
            id: String(u.id),
            name: String(u.name),
            handle: String(u.handle),
            bio: String(u.bio || ""),
            avatarColor: String(u.avatar_color),
            avatarUrl: u.avatar_url ? String(u.avatar_url) : null,
            initials: String(u.initials),
            verified: Boolean(u.verified),
            followersCount: Number(u.followers_count),
            followingCount: Number(u.following_count),
            isFollowing: followed.has(String(u.id))
          })),
          hashtags: tagRows,
          latencyMs: Number((performance.now() - start2).toFixed(2))
        };
        break;
      }
      case "posts.get": {
        const id = String(params.id ?? "").trim();
        data = getPostDetail(id, viewerId);
        break;
      }
      case "posts.create": {
        const user = requireUser(req.token);
        const caption = String(params.caption ?? "").trim().slice(0, 2200);
        const location = String(params.location ?? "").trim().slice(0, 80);
        const category = String(params.category ?? "photography").trim().toLowerCase().replace(/[^a-z0-9-]/g, "") || "photography";
        const isReel = Boolean(params.isReel);
        const audioLabel = String(params.audioLabel ?? "Original audio").trim().slice(0, 60) || "Original audio";
        const rawMedia = Array.isArray(params.media) ? params.media : [];
        const media = [];
        for (const item of rawMedia.slice(0, 10)) {
          const obj = item ?? {};
          const url = safeMediaUrl(obj.url);
          if (!url) continue;
          const filterRaw = String(obj.filter ?? "original");
          const aspectRaw = String(obj.aspect ?? "4:5");
          media.push({
            url,
            filter: ALLOWED_FILTERS.has(filterRaw) ? filterRaw : "original",
            aspect: ALLOWED_ASPECTS.has(aspectRaw) ? aspectRaw : "4:5",
            alt: String(obj.alt ?? caption.slice(0, 80) ?? "Photo post").slice(0, 160)
          });
        }
        if (media.length === 0) throw new Error("Choose at least one photo for your post.");
        const id = `p_${crypto2.randomUUID().slice(0, 12)}`;
        const hashtags = extractHashtagsFromCaption(caption);
        const createdAt = (/* @__PURE__ */ new Date()).toISOString();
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
            db.prepare("INSERT OR IGNORE INTO post_hashtags (post_id, tag) VALUES (?, ?)").run(id, tag);
          }
          syncPostFts(id);
        })();
        const detail = getPostDetail(id, user.id);
        broadcast2({ event: "post_created", payload: { post: detail } });
        data = detail;
        break;
      }
      case "posts.delete": {
        const user = requireUser(req.token);
        const id = String(params.id ?? "");
        const existing = db.prepare("SELECT author_id FROM posts WHERE id = ?").get(id);
        if (!existing) throw new Error("Post not found.");
        if (existing.author_id !== user.id) throw new Error("You can only delete your own posts.");
        db.transaction(() => {
          db.prepare("DELETE FROM posts WHERE id = ?").run(id);
          db.prepare("DELETE FROM posts_fts WHERE post_id = ?").run(id);
        })();
        broadcast2({ event: "post_deleted", payload: { id } });
        data = { deleted: true, id };
        break;
      }
      case "likes.togglePost": {
        const user = requireUser(req.token);
        const postId = String(params.postId ?? "");
        const forceLike = typeof params.forceLike === "boolean" ? params.forceLike : null;
        const result = db.transaction(() => {
          const post = db.prepare("SELECT id, author_id, likes_count FROM posts WHERE id = ?").get(postId);
          if (!post) throw new Error("Post not found.");
          const already = Boolean(
            db.prepare("SELECT 1 FROM post_likes WHERE user_id = ? AND post_id = ?").get(user.id, postId)
          );
          const nextLiked = forceLike !== null ? forceLike : !already;
          let likesCount = post.likes_count;
          if (nextLiked && !already) {
            db.prepare("INSERT INTO post_likes (user_id, post_id) VALUES (?, ?)").run(user.id, postId);
            likesCount += 1;
            db.prepare("UPDATE posts SET likes_count = ? WHERE id = ?").run(likesCount, postId);
          } else if (!nextLiked && already) {
            db.prepare("DELETE FROM post_likes WHERE user_id = ? AND post_id = ?").run(user.id, postId);
            likesCount = Math.max(0, likesCount - 1);
            db.prepare("UPDATE posts SET likes_count = ? WHERE id = ?").run(likesCount, postId);
          }
          return { postId, authorId: post.author_id, isLiked: nextLiked, likesCount, changed: nextLiked !== already };
        })();
        if (result.changed && result.isLiked) {
          createNotification(broadcast2, result.authorId, user, "like", "liked your photo.", postId);
        }
        broadcast2({ event: "like_updated", payload: { postId, likesCount: result.likesCount } });
        data = { postId, isLiked: result.isLiked, likesCount: result.likesCount };
        break;
      }
      case "likes.toggleComment": {
        const user = requireUser(req.token);
        const commentId = String(params.commentId ?? "");
        const result = db.transaction(() => {
          const exists = db.prepare("SELECT likes_count FROM comments WHERE id = ?").get(commentId);
          if (!exists) throw new Error("Comment not found.");
          const already = Boolean(
            db.prepare("SELECT 1 FROM comment_likes WHERE user_id = ? AND comment_id = ?").get(user.id, commentId)
          );
          const nextLikes = already ? Math.max(0, exists.likes_count - 1) : exists.likes_count + 1;
          if (already) {
            db.prepare("DELETE FROM comment_likes WHERE user_id = ? AND comment_id = ?").run(user.id, commentId);
          } else {
            db.prepare("INSERT INTO comment_likes (user_id, comment_id) VALUES (?, ?)").run(user.id, commentId);
          }
          db.prepare("UPDATE comments SET likes_count = ? WHERE id = ?").run(nextLikes, commentId);
          return { commentId, isLiked: !already, likesCount: nextLikes };
        })();
        data = result;
        break;
      }
      case "comments.list": {
        const postId = String(params.postId ?? "");
        data = getPostComments(postId, viewerId);
        break;
      }
      case "comments.create": {
        const user = requireUser(req.token);
        const postId = String(params.postId ?? "");
        const parentId = typeof params.parentId === "string" && params.parentId ? params.parentId : null;
        const body = String(params.body ?? "").trim().slice(0, 1e3);
        if (!body) throw new Error("Write a comment first.");
        const id = `c_${crypto2.randomUUID().slice(0, 12)}`;
        const createdAt = (/* @__PURE__ */ new Date()).toISOString();
        const txResult = db.transaction(() => {
          const post = db.prepare("SELECT id, author_id, comments_count FROM posts WHERE id = ?").get(postId);
          if (!post) throw new Error("Post not found.");
          db.prepare(
            `INSERT INTO comments (id, post_id, user_id, parent_id, body, likes_count, created_at)
             VALUES (?, ?, ?, ?, ?, 0, ?)`
          ).run(id, postId, user.id, parentId, body, createdAt);
          const nextCount = post.comments_count + 1;
          db.prepare("UPDATE posts SET comments_count = ? WHERE id = ?").run(nextCount, postId);
          return { authorId: post.author_id, commentsCount: nextCount };
        })();
        const comment = {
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
            verified: user.verified
          }
        };
        createNotification(
          broadcast2,
          txResult.authorId,
          user,
          "comment",
          `commented: ${body.slice(0, 90)}`,
          postId
        );
        broadcast2({
          event: "comment_added",
          payload: { postId, comment, commentsCount: txResult.commentsCount }
        });
        data = { comment, commentsCount: txResult.commentsCount };
        break;
      }
      case "comments.delete": {
        const user = requireUser(req.token);
        const commentId = String(params.commentId ?? "");
        const existing = db.prepare("SELECT id, user_id, post_id FROM comments WHERE id = ?").get(commentId);
        if (!existing) throw new Error("Comment not found.");
        if (existing.user_id !== user.id) throw new Error("You can only delete your own comments.");
        const commentsCount = db.transaction(() => {
          db.prepare("DELETE FROM comments WHERE id = ?").run(commentId);
          const cnt = db.prepare("SELECT COUNT(*) AS c FROM comments WHERE post_id = ?").get(existing.post_id).c;
          db.prepare("UPDATE posts SET comments_count = ? WHERE id = ?").run(cnt, existing.post_id);
          return cnt;
        })();
        data = { deleted: true, commentId, postId: existing.post_id, commentsCount };
        break;
      }
      case "stories.list": {
        data = getStoryRings(viewerId);
        break;
      }
      case "stories.create": {
        const user = requireUser(req.token);
        const mediaUrl = safeMediaUrl(params.mediaUrl);
        if (!mediaUrl) throw new Error("Select a photo for your story.");
        const filterRaw = String(params.filter ?? "original");
        const filter = ALLOWED_FILTERS.has(filterRaw) ? filterRaw : "original";
        const caption = String(params.caption ?? "").trim().slice(0, 140);
        const id = `st_${crypto2.randomUUID().slice(0, 12)}`;
        const createdAt = (/* @__PURE__ */ new Date()).toISOString();
        const expiresAt = new Date(Date.now() + 24 * 36e5).toISOString();
        db.prepare(
          `INSERT INTO stories (id, author_id, media_url, filter, caption, likes_count, created_at, expires_at)
           VALUES (?, ?, ?, ?, ?, 0, ?, ?)`
        ).run(id, user.id, mediaUrl, filter, caption, createdAt, expiresAt);
        const stories = getStoryRings(viewerId);
        broadcast2({ event: "story_created", payload: { authorId: user.id, storyId: id } });
        data = { id, stories };
        break;
      }
      case "stories.markSeen": {
        if (!viewerId) {
          data = { ok: true };
          break;
        }
        const storyId = String(params.storyId ?? "");
        if (storyId) {
          db.prepare("INSERT OR IGNORE INTO story_views (user_id, story_id) VALUES (?, ?)").run(viewerId, storyId);
        }
        data = { ok: true, storyId };
        break;
      }
      case "stories.toggleLike": {
        const user = requireUser(req.token);
        const storyId = String(params.storyId ?? "");
        const result = db.transaction(() => {
          const st = db.prepare("SELECT author_id, likes_count FROM stories WHERE id = ?").get(storyId);
          if (!st) throw new Error("Story not found.");
          const already = Boolean(
            db.prepare("SELECT 1 FROM story_likes WHERE user_id = ? AND story_id = ?").get(user.id, storyId)
          );
          const nextLiked = !already;
          const nextCount = nextLiked ? st.likes_count + 1 : Math.max(0, st.likes_count - 1);
          if (already) {
            db.prepare("DELETE FROM story_likes WHERE user_id = ? AND story_id = ?").run(user.id, storyId);
          } else {
            db.prepare("INSERT INTO story_likes (user_id, story_id) VALUES (?, ?)").run(user.id, storyId);
          }
          db.prepare("UPDATE stories SET likes_count = ? WHERE id = ?").run(nextCount, storyId);
          return { authorId: st.author_id, isLiked: nextLiked, likesCount: nextCount };
        })();
        if (result.isLiked) {
          createNotification(broadcast2, result.authorId, user, "story_like", "liked your story.");
        }
        data = { storyId, isLiked: result.isLiked, likesCount: result.likesCount };
        break;
      }
      case "stories.reply": {
        const user = requireUser(req.token);
        const storyId = String(params.storyId ?? "");
        const body = String(params.body ?? "").trim().slice(0, 600);
        if (!body) throw new Error("Write a reply first.");
        const st = db.prepare("SELECT author_id FROM stories WHERE id = ?").get(storyId);
        if (!st) throw new Error("Story not found.");
        if (st.author_id === user.id) throw new Error("Cannot reply to your own story.");
        const conversationId = ensureConversation(user.id, st.author_id);
        const msgId = `m_${crypto2.randomUUID().slice(0, 12)}`;
        const createdAt = (/* @__PURE__ */ new Date()).toISOString();
        const text = `Replied to story: ${body}`;
        db.transaction(() => {
          db.prepare(
            "INSERT INTO messages (id, conversation_id, sender_id, body, is_read, created_at) VALUES (?, ?, ?, ?, 0, ?)"
          ).run(msgId, conversationId, user.id, text, createdAt);
          db.prepare("UPDATE conversations SET last_message = ?, last_message_at = ? WHERE id = ?").run(
            text,
            createdAt,
            conversationId
          );
        })();
        const msg = { id: msgId, conversationId, senderId: user.id, body: text, sharedPost: null, createdAt };
        broadcast2({
          event: "dm_message",
          payload: { conversationId, message: msg },
          targetUserIds: [user.id, st.author_id]
        });
        createNotification(broadcast2, st.author_id, user, "story_reply", `replied to your story: ${body.slice(0, 60)}`);
        data = { conversationId, message: msg };
        break;
      }
      case "follows.toggle": {
        const user = requireUser(req.token);
        const targetId = String(params.userId ?? "");
        if (targetId === user.id) throw new Error("You cannot follow yourself.");
        const targetExists = db.prepare("SELECT 1 FROM users WHERE id = ?").get(targetId);
        if (!targetExists) throw new Error("User not found.");
        const result = db.transaction(() => {
          const already = Boolean(
            db.prepare("SELECT 1 FROM follows WHERE follower_id = ? AND target_user_id = ?").get(user.id, targetId)
          );
          if (already) {
            db.prepare("DELETE FROM follows WHERE follower_id = ? AND target_user_id = ?").run(user.id, targetId);
            db.prepare("UPDATE users SET followers_count = MAX(0, followers_count - 1) WHERE id = ?").run(targetId);
            db.prepare("UPDATE users SET following_count = MAX(0, following_count - 1) WHERE id = ?").run(user.id);
          } else {
            db.prepare("INSERT INTO follows (follower_id, target_user_id) VALUES (?, ?)").run(user.id, targetId);
            db.prepare("UPDATE users SET followers_count = followers_count + 1 WHERE id = ?").run(targetId);
            db.prepare("UPDATE users SET following_count = following_count + 1 WHERE id = ?").run(user.id);
          }
          const followersCount = db.prepare("SELECT followers_count FROM users WHERE id = ?").get(targetId).followers_count;
          return { targetId, isFollowing: !already, followersCount };
        })();
        if (result.isFollowing) {
          createNotification(broadcast2, targetId, user, "follow", "started following you.");
        }
        broadcast2({ event: "follow_updated", payload: result });
        data = result;
        break;
      }
      case "collections.all": {
        const user = requireUser(req.token);
        data = getCollections(user.id);
        break;
      }
      case "collections.create": {
        const user = requireUser(req.token);
        const name = String(params.name ?? "").trim().slice(0, 48);
        if (!name) throw new Error("Collection name is required.");
        const id = `col_${crypto2.randomUUID().slice(0, 10)}`;
        db.prepare(
          "INSERT INTO collections (id, user_id, name, is_default) VALUES (?, ?, ?, 0)"
        ).run(id, user.id, name);
        data = { id, collections: getCollections(user.id) };
        break;
      }
      case "collections.delete": {
        const user = requireUser(req.token);
        const id = String(params.id ?? "");
        const row = db.prepare("SELECT user_id, is_default FROM collections WHERE id = ?").get(id);
        if (!row || row.user_id !== user.id) throw new Error("Collection not found.");
        if (row.is_default) throw new Error("Default collection cannot be deleted.");
        db.prepare("DELETE FROM collections WHERE id = ?").run(id);
        data = getCollections(user.id);
        break;
      }
      case "collections.togglePost": {
        const user = requireUser(req.token);
        const postId = String(params.postId ?? "");
        let collectionId = String(params.collectionId ?? "");
        if (!collectionId) {
          const def = db.prepare("SELECT id FROM collections WHERE user_id = ? AND is_default = 1 LIMIT 1").get(user.id);
          if (!def) {
            collectionId = `col_${crypto2.randomUUID().slice(0, 10)}`;
            db.prepare("INSERT INTO collections (id, user_id, name, is_default) VALUES (?, ?, 'All posts', 1)").run(
              collectionId,
              user.id
            );
          } else {
            collectionId = def.id;
          }
        }
        const owns = db.prepare("SELECT user_id FROM collections WHERE id = ?").get(collectionId);
        if (!owns || owns.user_id !== user.id) throw new Error("Collection not found.");
        const exists = db.prepare("SELECT 1 FROM collection_items WHERE collection_id = ? AND post_id = ?").get(collectionId, postId);
        if (exists) {
          db.prepare("DELETE FROM collection_items WHERE collection_id = ? AND post_id = ?").run(collectionId, postId);
        } else {
          db.prepare("INSERT INTO collection_items (collection_id, post_id) VALUES (?, ?)").run(collectionId, postId);
        }
        db.prepare("UPDATE collections SET updated_at = datetime('now') WHERE id = ?").run(collectionId);
        const collections = getCollections(user.id);
        const savedCollectionIds = collections.filter((c) => c.postIds.includes(postId)).map((c) => c.id);
        data = { collections, isSaved: savedCollectionIds.length > 0, savedCollectionIds };
        break;
      }
      case "dm.conversations": {
        const user = requireUser(req.token);
        data = getConversations(user.id);
        break;
      }
      case "dm.open": {
        const user = requireUser(req.token);
        const targetUserId = String(params.userId ?? "");
        if (!targetUserId || targetUserId === user.id) throw new Error("Invalid recipient.");
        const exists = db.prepare("SELECT 1 FROM users WHERE id = ?").get(targetUserId);
        if (!exists) throw new Error("Recipient not found.");
        const conversationId = ensureConversation(user.id, targetUserId);
        data = {
          conversationId,
          conversations: getConversations(user.id),
          messages: getMessages(conversationId, user.id)
        };
        break;
      }
      case "dm.messages": {
        const user = requireUser(req.token);
        const conversationId = String(params.conversationId ?? "");
        db.prepare("UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND sender_id != ?").run(
          conversationId,
          user.id
        );
        data = getMessages(conversationId, user.id);
        break;
      }
      case "dm.send": {
        const user = requireUser(req.token);
        let conversationId = String(params.conversationId ?? "");
        const recipientId = String(params.recipientId ?? "");
        if (!conversationId && recipientId) {
          conversationId = ensureConversation(user.id, recipientId);
        }
        const convo = db.prepare("SELECT id, user_a, user_b FROM conversations WHERE id = ?").get(conversationId);
        if (!convo || convo.user_a !== user.id && convo.user_b !== user.id) {
          throw new Error("Conversation not found.");
        }
        const body = String(params.body ?? "").trim().slice(0, 1200);
        const sharedPostId = typeof params.sharedPostId === "string" && params.sharedPostId ? params.sharedPostId : null;
        if (!body && !sharedPostId) throw new Error("Message cannot be empty.");
        let sharedPost = null;
        if (sharedPostId) {
          const p = db.prepare(
            `SELECT p.id, p.caption, p.media_json, u.handle
               FROM posts p JOIN users u ON u.id = p.author_id
               WHERE p.id = ?`
          ).get(sharedPostId);
          if (!p) throw new Error("Shared post not found.");
          try {
            const media = JSON.parse(p.media_json);
            if (media[0]?.url) {
              sharedPost = { id: p.id, authorHandle: p.handle, caption: p.caption, coverUrl: media[0].url };
            }
          } catch {
            sharedPost = null;
          }
        }
        const id = `m_${crypto2.randomUUID().slice(0, 12)}`;
        const createdAt = (/* @__PURE__ */ new Date()).toISOString();
        const preview = body || (sharedPost ? `Shared a post by @${sharedPost.authorHandle}` : "");
        db.transaction(() => {
          db.prepare(
            `INSERT INTO messages (id, conversation_id, sender_id, body, shared_post_id, is_read, created_at)
             VALUES (?, ?, ?, ?, ?, 0, ?)`
          ).run(id, conversationId, user.id, body, sharedPostId, createdAt);
          db.prepare("UPDATE conversations SET last_message = ?, last_message_at = ? WHERE id = ?").run(
            preview,
            createdAt,
            conversationId
          );
        })();
        const message = { id, conversationId, senderId: user.id, body, sharedPost, createdAt };
        broadcast2({
          event: "dm_message",
          payload: { conversationId, message, preview },
          targetUserIds: [convo.user_a, convo.user_b]
        });
        data = { message, conversations: getConversations(user.id) };
        break;
      }
      case "notifications.list": {
        const user = requireUser(req.token);
        data = getNotifications(user.id);
        break;
      }
      case "notifications.markAllRead": {
        const user = requireUser(req.token);
        db.prepare("UPDATE notifications SET is_read = 1 WHERE user_id = ?").run(user.id);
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
      ms: Number((performance.now() - start2).toFixed(2))
    };
  } catch (err) {
    return {
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : "Request failed.",
      ms: Number((performance.now() - start2).toFixed(2))
    };
  }
}

// server.ts
var PORT = Number(process.env.PORT) || 3e3;
var app = express();
app.disable("x-powered-by");
app.use(compression());
app.use(express.json({ limit: "2mb" }));
app.use(express.raw({ type: "application/msgpack", limit: "2mb" }));
var clientUsers = /* @__PURE__ */ new Map();
function broadcast(event) {
  if (clientUsers.size === 0) return;
  const { targetUserIds, ...publicEvent } = event;
  const packed = encode(publicEvent);
  const targets = targetUserIds ? new Set(targetUserIds) : null;
  for (const [ws, uid] of clientUsers.entries()) {
    if (ws.readyState !== WebSocket.OPEN) continue;
    if (targets && (!uid || !targets.has(uid))) continue;
    ws.send(packed);
  }
}
function detectImageExtension(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 255 && buf[1] === 216 && buf[2] === 255) return "jpg";
  if (buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71) return "png";
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
    return "webp";
  }
  return null;
}
app.get("/api/health", (_req, res) => {
  const journalMode = String(db.pragma("journal_mode", { simple: true }));
  res.json({ ok: true, engine: "sqlite", journalMode, wsClients: clientUsers.size });
});
app.post(
  "/api/upload",
  express.raw({ type: ["image/jpeg", "image/png", "image/webp"], limit: "5mb" }),
  (req, res) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
    const user = getUserFromToken(token);
    if (!user) {
      res.status(401).json({ error: "Please sign in to upload photos." });
      return;
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      res.status(400).json({ error: "No image data received." });
      return;
    }
    const ext = detectImageExtension(req.body);
    if (!ext) {
      res.status(400).json({ error: "Only JPEG, PNG, and WebP photos are supported." });
      return;
    }
    const filename = `${crypto3.randomUUID()}.${ext}`;
    const resolved = path2.resolve(UPLOADS_DIR, filename);
    if (!resolved.startsWith(UPLOADS_DIR + path2.sep)) {
      res.status(400).json({ error: "Invalid upload path." });
      return;
    }
    fs2.writeFileSync(resolved, req.body);
    res.json({ url: `/api/uploads/${filename}` });
  }
);
app.get("/api/uploads/:filename", (req, res) => {
  const rawName = path2.basename(String(req.params.filename || ""));
  if (!/^[a-f0-9-]+\.(jpg|png|webp)$/i.test(rawName)) {
    res.status(404).end();
    return;
  }
  const resolved = path2.resolve(UPLOADS_DIR, rawName);
  if (!resolved.startsWith(UPLOADS_DIR + path2.sep) || !fs2.existsSync(resolved)) {
    res.status(404).end();
    return;
  }
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.sendFile(resolved);
});
app.post("/api/rpc", (req, res) => {
  const contentType = req.headers["content-type"] || "";
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
  let rpcReq;
  try {
    if (contentType.includes("application/msgpack") && Buffer.isBuffer(req.body)) {
      rpcReq = decode(req.body);
    } else {
      rpcReq = req.body;
    }
  } catch {
    res.status(400).json({ id: 0, ok: false, error: "Malformed RPC payload." });
    return;
  }
  const response = dispatchRpc(
    {
      id: Number(rpcReq?.id) || 0,
      method: String(rpcReq?.method ?? ""),
      params: rpcReq?.params ?? {},
      token: bearerToken ?? rpcReq?.token ?? null
    },
    broadcast
  );
  if (req.headers.accept?.includes("application/msgpack")) {
    res.setHeader("Content-Type", "application/msgpack");
    res.send(Buffer.from(encode(response)));
    return;
  }
  res.json(response);
});
var server = http.createServer(app);
var wss = new WebSocketServer({ server, path: "/ws" });
wss.on("connection", (ws) => {
  clientUsers.set(ws, null);
  ws.on("message", (raw, isBinary) => {
    try {
      let rpcReq;
      if (isBinary) {
        const buf = raw instanceof Buffer ? raw : Buffer.from(raw);
        rpcReq = decode(buf);
      } else {
        rpcReq = JSON.parse(raw.toString());
      }
      if (rpcReq.method === "auth.bind") {
        const user = getUserFromToken(rpcReq.token);
        clientUsers.set(ws, user?.id ?? null);
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(encode({ id: rpcReq.id, ok: true, data: { bound: Boolean(user) } }));
        }
        return;
      }
      if (rpcReq.token) {
        const user = getUserFromToken(rpcReq.token);
        if (user) clientUsers.set(ws, user.id);
      }
      const response = dispatchRpc(rpcReq, broadcast);
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(encode(response));
      }
      if (response.ok && (rpcReq.method === "auth.demo" || rpcReq.method === "auth.login" || rpcReq.method === "auth.register")) {
        const data = response.data;
        if (data?.user?.id) clientUsers.set(ws, data.user.id);
      } else if (rpcReq.method === "auth.logout") {
        clientUsers.set(ws, null);
      }
    } catch {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(encode({ id: 0, ok: false, error: "Invalid binary RPC frame." }));
      }
    }
  });
  ws.on("close", () => clientUsers.delete(ws));
  ws.on("error", () => clientUsers.delete(ws));
});
async function start() {
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path2.resolve(process.cwd(), "dist");
    if (fs2.existsSync(distDir)) {
      app.use(
        express.static(distDir, {
          maxAge: "1y",
          immutable: true,
          index: false
        })
      );
      app.get("*", (_req, res) => {
        res.sendFile(path2.join(distDir, "index.html"));
      });
    }
  }
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`OpenInstagram server running on http://localhost:${PORT} (SQLite WAL + WS Binary RPC)`);
  });
}
start().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
