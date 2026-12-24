import { Hash, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { SearchResponse } from '../../shared/types';
import { rpc } from '../lib/rpc';
import { IgAvatar, VerifiedBadge } from './IgAvatar';
import { SafeImage } from './SafeImage';

interface SearchDrawerProps {
  onClose: () => void;
  onOpenProfile: (handle: string) => void;
  onOpenHashtag: (tag: string) => void;
  onOpenPost: (postId: string) => void;
}

export function SearchDrawer({ onClose, onOpenProfile, onOpenHashtag, onOpenPost }: SearchDrawerProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await rpc.call<SearchResponse>('posts.search', { query: trimmed });
        setResults(res);
      } finally {
        setLoading(false);
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [query]);

  return (
    <div className="fixed inset-0 z-40 flex" onClick={onClose}>
      <aside
        aria-label="Search OpenInstagram"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[380px] md:ml-[72px] xl:ml-[244px] h-full bg-[var(--bg-app)] border-r border-[var(--border-hairline)] shadow-2xl flex flex-col animate-drawer-left"
      >
        <div className="p-5 border-b border-[var(--border-hairline)] space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold">Search</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close search"
              className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--bg-subtle)]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--ink-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search accounts, tags, places..."
              aria-label="Search query"
              className="w-full h-10 rounded-lg bg-[var(--bg-subtle)] pl-10 pr-8 text-sm focus:outline-none focus:ring-1 focus:ring-[var(--border-strong)]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          {!query.trim() ? (
            <div className="p-4 text-sm text-[var(--ink-secondary)] space-y-3">
              <div className="font-semibold text-[var(--ink-primary)]">Trending hashtags</div>
              <div className="flex flex-wrap gap-2">
                {['travel', 'street', 'architecture', 'minimal', 'film', 'coffee'].map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      onOpenHashtag(tag);
                      onClose();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[var(--bg-subtle)] hover:opacity-80 text-xs font-medium text-[var(--ink-primary)]"
                  >
                    #{tag}
                  </button>
                ))}
              </div>
            </div>
          ) : loading ? (
            <div className="p-6 text-center text-sm text-[var(--ink-secondary)]">Searching...</div>
          ) : results && results.users.length === 0 && results.hashtags.length === 0 && results.posts.length === 0 ? (
            <div className="p-6 text-center text-sm text-[var(--ink-secondary)]">No results found.</div>
          ) : results ? (
            <>
              {results.users.length > 0 && (
                <div className="space-y-1">
                  <div className="px-2 text-xs font-semibold text-[var(--ink-secondary)]">Accounts</div>
                  {results.users.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => {
                        onOpenProfile(u.handle);
                        onClose();
                      }}
                      className="w-full flex items-center gap-3 px-2 py-2 rounded-lg hover:bg-[var(--bg-subtle)] text-left"
                    >
                      <IgAvatar
                        name={u.name}
                        handle={u.handle}
                        initials={u.initials}
                        avatarColor={u.avatarColor}
                        avatarUrl={u.avatarUrl}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold flex items-center gap-1 truncate">
                          {u.handle}
                          {u.verified && <VerifiedBadge />}
                        </div>
                        <div className="text-xs text-[var(--ink-secondary)] truncate">{u.name}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {results.hashtags.length > 0 && (
                <div className="space-y-1">
                  <div className="px-2 text-xs font-semibold text-[var(--ink-secondary)]">Hashtags</div>
                  {results.hashtags.map((h) => (
                    <button
                      key={h.tag}
                      type="button"
                      onClick={() => {
                        onOpenHashtag(h.tag);
                        onClose();
                      }}
                      className="w-full flex items-center gap-3 px-2 py-2 rounded-lg hover:bg-[var(--bg-subtle)] text-left"
                    >
                      <span className="w-10 h-10 rounded-full border border-[var(--border-hairline)] flex items-center justify-center shrink-0">
                        <Hash className="w-4 h-4" />
                      </span>
                      <div>
                        <div className="text-sm font-semibold">#{h.tag}</div>
                        <div className="text-xs text-[var(--ink-secondary)] tabular-nums">
                          {h.count} {h.count === 1 ? 'post' : 'posts'}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {results.posts.length > 0 && (
                <div className="space-y-2 px-2">
                  <div className="text-xs font-semibold text-[var(--ink-secondary)]">Matching posts</div>
                  <div className="grid grid-cols-3 gap-1">
                    {results.posts.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          onOpenPost(p.id);
                          onClose();
                        }}
                        className="aspect-square rounded overflow-hidden bg-neutral-100 dark:bg-neutral-900"
                      >
                        <SafeImage src={p.media[0]?.url} alt={p.caption.slice(0, 40)} />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
