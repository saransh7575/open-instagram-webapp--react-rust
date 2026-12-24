import { Clapperboard, Heart, Layers, MessageCircle, X } from 'lucide-react';
import type { PostSummary } from '../../shared/types';
import { formatCompactNumber } from '../lib/format';
import { SafeImage } from './SafeImage';

interface ExploreViewProps {
  posts: PostSummary[];
  categories: { slug: string; label: string; count: number }[];
  activeCategory: string;
  activeHashtag: string;
  loading: boolean;
  onSelectCategory: (slug: string) => void;
  onClearHashtag: () => void;
  onOpenPost: (postId: string) => void;
}

export function ExploreView({
  posts,
  categories,
  activeCategory,
  activeHashtag,
  loading,
  onSelectCategory,
  onClearHashtag,
  onOpenPost,
}: ExploreViewProps) {
  return (
    <div className="w-full max-w-[975px] mx-auto px-2 md:px-6 py-4 md:py-7">
      <div className="flex items-center justify-between gap-4 mb-4">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {categories.map((cat) => {
            const active = !activeHashtag && activeCategory === cat.slug;
            return (
              <button
                key={cat.slug}
                type="button"
                onClick={() => onSelectCategory(cat.slug)}
                className={`px-4 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[var(--ink-primary)] text-[var(--bg-app)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:opacity-80'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {activeHashtag && (
          <button
            type="button"
            onClick={onClearHashtag}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0095F6]/10 text-[#0095F6] text-sm font-semibold whitespace-nowrap shrink-0"
          >
            #{activeHashtag}
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-3 gap-1 md:gap-2">
          {Array.from({ length: 9 }).map((_, idx) => (
            <div key={idx} className="aspect-square bg-[var(--bg-subtle)] animate-pulse" />
          ))}
        </div>
      ) : posts.length === 0 ? (
        <div className="py-20 text-center text-sm text-[var(--ink-secondary)]">
          No posts match this filter yet.
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-1 md:gap-2">
          {posts.map((post) => {
            const cover = post.media[0];
            return (
              <button
                key={post.id}
                type="button"
                onClick={() => onOpenPost(post.id)}
                aria-label={`Open post by ${post.author.handle}`}
                className="group relative aspect-square bg-neutral-100 dark:bg-neutral-900 overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095F6]"
              >
                <SafeImage
                  src={cover?.url}
                  alt={cover?.alt || post.caption.slice(0, 60)}
                  filter={cover?.filter}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
                {post.media.length > 1 ? (
                  <Layers className="w-4 h-4 text-white drop-shadow absolute top-2.5 right-2.5" />
                ) : post.isReel ? (
                  <Clapperboard className="w-4 h-4 text-white drop-shadow absolute top-2.5 right-2.5" />
                ) : null}

                <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-5 text-white font-semibold text-sm tabular-nums">
                  <span className="flex items-center gap-1.5">
                    <Heart className="w-4 h-4 fill-white" />
                    {formatCompactNumber(post.likesCount)}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <MessageCircle className="w-4 h-4 fill-white" />
                    {formatCompactNumber(post.commentsCount)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
