import { ArrowLeft, Database, Layers, Zap } from 'lucide-react';
import type { BootstrapPayload } from '../../shared/types';
import { rpc } from '../lib/rpc';

interface StackViewProps {
  engineStats: BootstrapPayload['engineStats'] | null;
  onBack: () => void;
}

export function StackView({ engineStats, onBack }: StackViewProps) {
  return (
    <div className="w-full max-w-[820px] mx-auto px-5 py-8 space-y-8">
      <button
        type="button"
        onClick={onBack}
        className="flex items-center gap-2 text-sm text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to feed
      </button>

      <header className="space-y-2 border-b border-[var(--border-hairline)] pb-6">
        <h1 className="text-2xl font-bold tracking-tight">OpenInstagram Stack</h1>
        <p className="text-sm text-[var(--ink-secondary)] max-w-2xl leading-relaxed">
          Built on the exact same high-speed local-first architecture: SQLite WAL mode with FTS5 full-text search,
          persistent binary MessagePack WebSocket RPC, React 19 with Vite &amp; Tailwind v4, and PWA support.
        </p>
      </header>

      <section className="grid grid-cols-2 sm:grid-cols-4 gap-6 border-b border-[var(--border-hairline)] pb-6 tabular-nums">
        <div>
          <div className="text-xs text-[var(--ink-secondary)]">Journal mode</div>
          <div className="text-lg font-semibold font-mono uppercase mt-1">
            {engineStats?.journalMode ?? 'WAL'}
          </div>
        </div>
        <div>
          <div className="text-xs text-[var(--ink-secondary)]">Indexed posts</div>
          <div className="text-lg font-semibold font-mono mt-1">{engineStats?.postsIndexed ?? 0}</div>
        </div>
        <div>
          <div className="text-xs text-[var(--ink-secondary)]">Active stories</div>
          <div className="text-lg font-semibold font-mono mt-1">{engineStats?.storiesCount ?? 0}</div>
        </div>
        <div>
          <div className="text-xs text-[var(--ink-secondary)]">Last RPC time</div>
          <div className="text-lg font-semibold font-mono mt-1">{rpc.lastLatencyMs.toFixed(2)} ms</div>
        </div>
      </section>

      <div className="space-y-6 text-sm leading-relaxed">
        <div className="flex items-start gap-4">
          <Zap className="w-5 h-5 text-[#0095F6] shrink-0 mt-0.5" />
          <div>
            <h2 className="font-semibold text-[var(--ink-primary)]">Binary MessagePack WebSocket RPC</h2>
            <p className="text-[var(--ink-secondary)] mt-1">
              Feeds, likes, comments, story replies, and direct messages flow over one multiplexed binary WebSocket
              using <code className="font-mono text-xs">@msgpack/msgpack</code> with an automatic HTTP POST fallback.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-4">
          <Database className="w-5 h-5 text-[#0095F6] shrink-0 mt-0.5" />
          <div>
            <h2 className="font-semibold text-[var(--ink-primary)]">SQLite WAL + FTS5 Full-Text Search</h2>
            <p className="text-[var(--ink-secondary)] mt-1">
              Single-file <code className="font-mono text-xs">better-sqlite3</code> database configured with WAL,
              64 MB page cache, and 256 MB memory-mapped reads. Hashtags, captions, locations, and handles are
              indexed in FTS5 for instant search.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-4">
          <Layers className="w-5 h-5 text-[#0095F6] shrink-0 mt-0.5" />
          <div>
            <h2 className="font-semibold text-[var(--ink-primary)]">Security &amp; Media Safeguards</h2>
            <p className="text-[var(--ink-secondary)] mt-1">
              Passwords are salted and hashed with <code className="font-mono text-xs">scrypt</code>, sessions use
              SHA-256 hashed opaque tokens held in memory, user-scoped WebSocket events keep DMs private, and photo
              uploads verify JPEG/PNG/WebP magic bytes with strict path confinement.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
