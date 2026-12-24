import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Send,
  Trash2,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type { Collection, PostSummary } from '../../shared/types';
import { clampCarouselIndex, formatCompactNumber, formatRelativeTime } from '../lib/format';
import { CaptionText } from './CaptionText';
import { IgAvatar, VerifiedBadge } from './IgAvatar';
import { SafeImage } from './SafeImage';

interface PostCardProps {
  post: PostSummary;
  currentUserId: string | null;
  collections: Collection[];
  onToggleLike: (postId: string, forceLike?: boolean) => void;
  onToggleSave: (postId: string, collectionId?: string) => void;
  onOpenComments: (postId: string) => void;
  onAddComment: (postId: string, body: string) => Promise<void>;
  onShare: (post: PostSummary) => void;
  onToggleFollow: (userId: string) => void;
  onOpenProfile: (handle: string) => void;
  onOpenStory: (authorId: string) => void;
  onHashtagClick: (tag: string) => void;
  onDelete?: (postId: string) => void;
}

export function PostCard({
  post,
  currentUserId,
  collections,
  onToggleLike,
  onToggleSave,
  onOpenComments,
  onAddComment,
  onShare,
  onToggleFollow,
  onOpenProfile,
  onOpenStory,
  onHashtagClick,
  onDelete,
}: PostCardProps) {
  const [slideIdx, setSlideIdx] = useState(0);
  const [heartBurst, setHeartBurst] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [saveMenuOpen, setSaveMenuOpen] = useState(false);
  const lastTapRef = useRef(0);

  const safeIdx = clampCarouselIndex(slideIdx, post.media.length);
  const currentMedia = post.media[safeIdx];
  const isOwner = currentUserId === post.authorId;

  const triggerLikeBurst = () => {
    setHeartBurst(true);
    window.setTimeout(() => setHeartBurst(false), 700);
    onToggleLike(post.id, true);
  };

  const handleMediaClick = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      triggerLikeBurst();
    }
    lastTapRef.current = now;
  };

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      await onAddComment(post.id, trimmed);
      setCommentText('');
    } finally {
      setSubmitting(false);
    }
  };

  const aspectClass =
    currentMedia?.aspect === '1:1'
      ? 'aspect-square'
      : currentMedia?.aspect === '16:9'
        ? 'aspect-video'
        : 'aspect-[4/5]';

  return (
    <article
      data-testid="feed-post-card"
      className="border-b border-[var(--border-hairline)] pb-5 mb-5"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-3 md:px-0 py-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <IgAvatar
            name={post.author.name}
            handle={post.author.handle}
            initials={post.author.initials}
            avatarColor={post.author.avatarColor}
            avatarUrl={post.author.avatarUrl}
            size="sm"
            hasActiveStory={post.author.hasActiveStory}
            hasUnseenStory={post.author.hasUnseenStory}
            onClick={() =>
              post.author.hasActiveStory ? onOpenStory(post.author.id) : onOpenProfile(post.author.handle)
            }
          />
          <div className="min-w-0 flex flex-col">
            <div className="flex items-center gap-1.5 text-sm leading-tight">
              <button
                type="button"
                onClick={() => onOpenProfile(post.author.handle)}
                className="font-semibold text-[var(--ink-primary)] hover:opacity-75 truncate flex items-center gap-1"
              >
                {post.author.handle}
                {post.author.verified && <VerifiedBadge />}
              </button>
              <span className="text-[var(--ink-secondary)]" aria-hidden="true">·</span>
              <span className="text-[var(--ink-secondary)] shrink-0 tabular-nums">
                {formatRelativeTime(post.createdAt)}
              </span>
              {!isOwner && !post.author.isFollowing && (
                <>
                  <span className="text-[var(--ink-secondary)]" aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => onToggleFollow(post.author.id)}
                    className="font-semibold text-[#0095F6] hover:text-[#1877F2] shrink-0 whitespace-nowrap"
                  >
                    Follow
                  </button>
                </>
              )}
            </div>
            {post.location && (
              <span className="text-[12px] text-[var(--ink-secondary)] truncate">{post.location}</span>
            )}
          </div>
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label={`More options for ${post.author.handle}'s post`}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>
          {menuOpen && (
            <div
              className="absolute right-0 top-10 z-20 w-44 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] shadow-lg py-1 text-sm"
              onMouseLeave={() => setMenuOpen(false)}
            >
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenComments(post.id);
                }}
                className="w-full text-left px-4 py-2 hover:bg-[var(--bg-subtle)] text-[var(--ink-primary)]"
              >
                Open post
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onShare(post);
                }}
                className="w-full text-left px-4 py-2 hover:bg-[var(--bg-subtle)] text-[var(--ink-primary)]"
              >
                Send to message
              </button>
              {isOwner && onDelete && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onDelete(post.id);
                  }}
                  className="w-full text-left px-4 py-2 hover:bg-[var(--bg-subtle)] text-[#FF3040] flex items-center gap-2"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete post
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Media viewport */}
      <div
        className={`relative w-full ${aspectClass} bg-neutral-100 dark:bg-neutral-900 md:rounded-[4px] overflow-hidden cursor-pointer select-none`}
        onClick={handleMediaClick}
        onDoubleClick={triggerLikeBurst}
      >
        {currentMedia && (
          <SafeImage
            src={currentMedia.url}
            alt={currentMedia.alt || post.caption.slice(0, 80)}
            filter={currentMedia.filter}
            loading="eager"
          />
        )}

        {/* Double-tap heart burst */}
        {heartBurst && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <Heart className="w-24 h-24 fill-white text-white drop-shadow-2xl animate-heart-burst" />
          </div>
        )}

        {/* Carousel controls */}
        {post.media.length > 1 && (
          <>
            {safeIdx > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSlideIdx((i) => Math.max(0, i - 1));
                }}
                aria-label="Previous photo"
                className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/85 text-neutral-900 flex items-center justify-center shadow hover:bg-white transition-colors"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            {safeIdx < post.media.length - 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSlideIdx((i) => Math.min(post.media.length - 1, i + 1));
                }}
                aria-label="Next photo"
                className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/85 text-neutral-900 flex items-center justify-center shadow hover:bg-white transition-colors"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
            <div className="absolute bottom-3 inset-x-0 flex items-center justify-center gap-1.5 pointer-events-none">
              {post.media.map((_, i) => (
                <span
                  key={i}
                  className={`h-1.5 rounded-full transition-all ${
                    i === safeIdx ? 'w-4 bg-white' : 'w-1.5 bg-white/55'
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </div>

      {/* Action bar */}
      <div className="flex items-center justify-between px-3 md:px-0 pt-2.5 pb-1.5">
        <div className="flex items-center gap-1 -ml-2">
          <button
            type="button"
            onClick={() => onToggleLike(post.id)}
            aria-label={post.isLiked ? `Unlike ${post.author.handle}'s post` : `Like ${post.author.handle}'s post`}
            className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-[var(--bg-subtle)] transition-transform active:scale-90"
          >
            <Heart
              className={`w-6 h-6 transition-colors ${
                post.isLiked ? 'fill-[#FF3040] text-[#FF3040]' : 'text-[var(--ink-primary)]'
              }`}
            />
          </button>
          <button
            type="button"
            onClick={() => onOpenComments(post.id)}
            aria-label={`View comments on ${post.author.handle}'s post`}
            className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
          >
            <MessageCircle className="w-6 h-6" />
          </button>
          <button
            type="button"
            onClick={() => onShare(post)}
            aria-label={`Share ${post.author.handle}'s post`}
            className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
          >
            <Send className="w-5 h-5" />
          </button>
        </div>

        <div className="relative -mr-2">
          <button
            type="button"
            onClick={() => {
              if (collections.length > 1 && post.isSaved) {
                setSaveMenuOpen((v) => !v);
              } else {
                onToggleSave(post.id);
              }
            }}
            onContextMenu={(e) => {
              if (collections.length > 0) {
                e.preventDefault();
                setSaveMenuOpen((v) => !v);
              }
            }}
            aria-label={post.isSaved ? 'Remove from saved' : 'Save post'}
            className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-transform active:scale-90"
          >
            <Bookmark className={`w-6 h-6 ${post.isSaved ? 'fill-[var(--ink-primary)]' : ''}`} />
          </button>
          {saveMenuOpen && collections.length > 0 && (
            <div
              className="absolute right-0 bottom-11 z-20 w-52 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] shadow-xl p-2 text-sm"
              onMouseLeave={() => setSaveMenuOpen(false)}
            >
              <div className="px-2 py-1 text-xs font-semibold text-[var(--ink-secondary)]">Save to collection</div>
              {collections.map((col) => {
                const inCol = post.savedCollectionIds.includes(col.id);
                return (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => {
                      onToggleSave(post.id, col.id);
                    }}
                    className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg hover:bg-[var(--bg-subtle)] text-left"
                  >
                    <span className="truncate">{col.name}</span>
                    <span className={`text-xs font-medium ${inCol ? 'text-[#0095F6]' : 'text-[var(--ink-secondary)]'}`}>
                      {inCol ? 'Saved' : 'Add'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Likes & Caption */}
      <div className="px-3 md:px-0 space-y-1.5 text-sm">
        <div className="font-semibold text-[var(--ink-primary)] tabular-nums">
          {formatCompactNumber(post.likesCount)} {post.likesCount === 1 ? 'like' : 'likes'}
        </div>

        <p className="leading-[1.45] text-[var(--ink-primary)]">
          <button
            type="button"
            onClick={() => onOpenProfile(post.author.handle)}
            className="font-semibold mr-1.5 hover:opacity-75"
          >
            {post.author.handle}
          </button>
          <CaptionText
            text={post.caption}
            onHashtagClick={onHashtagClick}
            onMentionClick={onOpenProfile}
          />
        </p>

        {post.commentsCount > 0 && (
          <button
            type="button"
            onClick={() => onOpenComments(post.id)}
            className="text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors block tabular-nums"
          >
            View all {post.commentsCount} {post.commentsCount === 1 ? 'comment' : 'comments'}
          </button>
        )}

        <form onSubmit={handleCommentSubmit} className="flex items-center gap-2 pt-1">
          <input
            type="text"
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder="Add a comment..."
            aria-label={`Add a comment on ${post.author.handle}'s post`}
            className="flex-1 bg-transparent text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] focus:outline-none py-1"
          />
          {commentText.trim() && (
            <button
              type="submit"
              disabled={submitting}
              className="text-sm font-semibold text-[#0095F6] hover:text-[#1877F2] shrink-0"
            >
              Post
            </button>
          )}
        </form>
      </div>
    </article>
  );
}
