import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Heart,
  MessageCircle,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Collection, PostDetail, PostSummary } from '../../shared/types';
import { clampCarouselIndex, formatCompactNumber, formatRelativeTime } from '../lib/format';
import { CaptionText } from './CaptionText';
import { IgAvatar, VerifiedBadge } from './IgAvatar';
import { SafeImage } from './SafeImage';

interface PostDetailModalProps {
  post: PostDetail;
  currentUserId: string | null;
  collections: Collection[];
  onClose: () => void;
  onToggleLike: (postId: string) => void;
  onToggleSave: (postId: string, collectionId?: string) => void;
  onToggleFollow: (userId: string) => void;
  onAddComment: (postId: string, body: string, parentId?: string | null) => Promise<void>;
  onToggleCommentLike: (commentId: string) => void;
  onDeleteComment: (commentId: string) => void;
  onDeletePost: (postId: string) => void;
  onShare: (post: PostSummary) => void;
  onOpenProfile: (handle: string) => void;
  onHashtagClick: (tag: string) => void;
}

export function PostDetailModal({
  post,
  currentUserId,
  collections,
  onClose,
  onToggleLike,
  onToggleSave,
  onToggleFollow,
  onAddComment,
  onToggleCommentLike,
  onDeleteComment,
  onDeletePost,
  onShare,
  onOpenProfile,
  onHashtagClick,
}: PostDetailModalProps) {
  const [slideIdx, setSlideIdx] = useState(0);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<{ id: string; handle: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showCollections, setShowCollections] = useState(false);

  const safeIdx = clampCarouselIndex(slideIdx, post.media.length);
  const currentMedia = post.media[safeIdx];
  const isOwner = currentUserId === post.authorId;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      await onAddComment(post.id, trimmed, replyTo?.id ?? null);
      setCommentText('');
      setReplyTo(null);
    } finally {
      setSubmitting(false);
    }
  };

  const topComments = post.comments.filter((c) => !c.parentId);
  const repliesByParent = new Map<string, typeof post.comments>();
  for (const c of post.comments) {
    if (!c.parentId) continue;
    const arr = repliesByParent.get(c.parentId) ?? [];
    arr.push(c);
    repliesByParent.set(c.parentId, arr);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Post by ${post.author.handle}`}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-0 md:p-6"
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close post"
        className="hidden md:flex absolute top-4 right-4 w-10 h-10 rounded-full bg-black/40 hover:bg-black/60 text-white items-center justify-center"
      >
        <X className="w-6 h-6" />
      </button>

      <div
        className="w-full h-full md:h-[min(88vh,740px)] md:max-w-[1060px] bg-[var(--bg-app)] md:rounded-md overflow-hidden grid grid-cols-1 md:grid-cols-[minmax(0,1.25fr)_380px] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Left media pane */}
        <div className="relative bg-black flex items-center justify-center min-h-[300px] md:min-h-0 max-h-[48vh] md:max-h-none overflow-hidden">
          {currentMedia && (
            <SafeImage
              src={currentMedia.url}
              alt={currentMedia.alt || post.caption}
              filter={currentMedia.filter}
              loading="eager"
              className="object-contain md:object-cover w-full h-full"
            />
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close post"
            className="md:hidden absolute top-3 right-3 w-9 h-9 rounded-full bg-black/60 text-white flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>

          {post.media.length > 1 && (
            <>
              {safeIdx > 0 && (
                <button
                  type="button"
                  onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                  aria-label="Previous slide"
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/85 text-neutral-900 flex items-center justify-center"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}
              {safeIdx < post.media.length - 1 && (
                <button
                  type="button"
                  onClick={() => setSlideIdx((i) => Math.min(post.media.length - 1, i + 1))}
                  aria-label="Next slide"
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/85 text-neutral-900 flex items-center justify-center"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </>
          )}
        </div>

        {/* Right details & comments pane */}
        <div className="flex flex-col min-h-0 border-l border-[var(--border-hairline)]">
          {/* Header */}
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[var(--border-hairline)] shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <IgAvatar
                name={post.author.name}
                handle={post.author.handle}
                initials={post.author.initials}
                avatarColor={post.author.avatarColor}
                avatarUrl={post.author.avatarUrl}
                size="sm"
                onClick={() => {
                  onClose();
                  onOpenProfile(post.author.handle);
                }}
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-sm">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenProfile(post.author.handle);
                    }}
                    className="font-semibold truncate flex items-center gap-1"
                  >
                    {post.author.handle}
                    {post.author.verified && <VerifiedBadge />}
                  </button>
                  {!isOwner && (
                    <>
                      <span className="text-[var(--ink-secondary)]">·</span>
                      <button
                        type="button"
                        onClick={() => onToggleFollow(post.author.id)}
                        className={`text-sm font-semibold ${
                          post.author.isFollowing ? 'text-[var(--ink-secondary)]' : 'text-[#0095F6]'
                        }`}
                      >
                        {post.author.isFollowing ? 'Following' : 'Follow'}
                      </button>
                    </>
                  )}
                </div>
                {post.location && (
                  <p className="text-[12px] text-[var(--ink-secondary)] truncate">{post.location}</p>
                )}
              </div>
            </div>

            {isOwner && (
              <button
                type="button"
                onClick={() => onDeletePost(post.id)}
                aria-label="Delete post"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--ink-secondary)] hover:text-[#FF3040] hover:bg-[var(--bg-subtle)]"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Caption + comments list */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
            {/* Caption */}
            <div className="flex items-start gap-3">
              <IgAvatar
                name={post.author.name}
                handle={post.author.handle}
                initials={post.author.initials}
                avatarColor={post.author.avatarColor}
                avatarUrl={post.author.avatarUrl}
                size="xs"
              />
              <div className="text-sm leading-[1.45] min-w-0">
                <span className="font-semibold mr-1.5">{post.author.handle}</span>
                <CaptionText
                  text={post.caption}
                  onHashtagClick={(tag) => {
                    onClose();
                    onHashtagClick(tag);
                  }}
                  onMentionClick={(handle) => {
                    onClose();
                    onOpenProfile(handle);
                  }}
                />
                <div className="text-xs text-[var(--ink-secondary)] mt-1">
                  {formatRelativeTime(post.createdAt)}
                </div>
              </div>
            </div>

            {topComments.length === 0 && (
              <div className="py-10 text-center text-sm text-[var(--ink-secondary)]">
                No comments yet. Start the conversation.
              </div>
            )}

            {topComments.map((c) => {
              const replies = repliesByParent.get(c.id) ?? [];
              return (
                <div key={c.id} className="space-y-3">
                  <div className="flex items-start gap-3 group">
                    <IgAvatar
                      name={c.author.name}
                      handle={c.author.handle}
                      initials={c.author.initials}
                      avatarColor={c.author.avatarColor}
                      size="xs"
                    />
                    <div className="flex-1 min-w-0 text-sm">
                      <p className="leading-[1.4]">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenProfile(c.author.handle);
                          }}
                          className="font-semibold mr-1.5 hover:opacity-75"
                        >
                          {c.author.handle}
                        </button>
                        <CaptionText text={c.body} />
                      </p>
                      <div className="flex items-center gap-3 mt-1 text-xs text-[var(--ink-secondary)] tabular-nums">
                        <span>{formatRelativeTime(c.createdAt)}</span>
                        {c.likesCount > 0 && <span>{c.likesCount} likes</span>}
                        <button
                          type="button"
                          onClick={() => {
                            setReplyTo({ id: c.id, handle: c.author.handle });
                            setCommentText(`@${c.author.handle} `);
                          }}
                          className="font-semibold hover:text-[var(--ink-primary)]"
                        >
                          Reply
                        </button>
                        {currentUserId === c.author.id && (
                          <button
                            type="button"
                            onClick={() => onDeleteComment(c.id)}
                            className="hover:text-[#FF3040]"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleCommentLike(c.id)}
                      aria-label={c.isLiked ? 'Unlike comment' : 'Like comment'}
                      className="p-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] shrink-0"
                    >
                      <Heart
                        className={`w-3.5 h-3.5 ${c.isLiked ? 'fill-[#FF3040] text-[#FF3040]' : ''}`}
                      />
                    </button>
                  </div>

                  {replies.map((r) => (
                    <div key={r.id} className="flex items-start gap-2.5 pl-9">
                      <IgAvatar
                        name={r.author.name}
                        handle={r.author.handle}
                        initials={r.author.initials}
                        avatarColor={r.author.avatarColor}
                        size="xs"
                      />
                      <div className="flex-1 min-w-0 text-sm">
                        <p className="leading-[1.4]">
                          <span className="font-semibold mr-1.5">{r.author.handle}</span>
                          <CaptionText text={r.body} />
                        </p>
                        <div className="flex items-center gap-3 mt-1 text-xs text-[var(--ink-secondary)]">
                          <span>{formatRelativeTime(r.createdAt)}</span>
                          {currentUserId === r.author.id && (
                            <button
                              type="button"
                              onClick={() => onDeleteComment(r.id)}
                              className="hover:text-[#FF3040]"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onToggleCommentLike(r.id)}
                        aria-label={r.isLiked ? 'Unlike reply' : 'Like reply'}
                        className="p-1 text-[var(--ink-secondary)] shrink-0"
                      >
                        <Heart
                          className={`w-3 h-3 ${r.isLiked ? 'fill-[#FF3040] text-[#FF3040]' : ''}`}
                        />
                      </button>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>

          {/* Actions + composer */}
          <div className="border-t border-[var(--border-hairline)] shrink-0">
            <div className="flex items-center justify-between px-3 pt-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onToggleLike(post.id)}
                  aria-label={post.isLiked ? 'Unlike post' : 'Like post'}
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--bg-subtle)]"
                >
                  <Heart
                    className={`w-6 h-6 ${post.isLiked ? 'fill-[#FF3040] text-[#FF3040]' : ''}`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => document.getElementById('modal-comment-input')?.focus()}
                  aria-label="Focus comment input"
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--bg-subtle)]"
                >
                  <MessageCircle className="w-6 h-6" />
                </button>
                <button
                  type="button"
                  onClick={() => onShare(post)}
                  aria-label="Share post via message"
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--bg-subtle)]"
                >
                  <Send className="w-5 h-5" />
                </button>
              </div>
              <div className="relative">
                <button
                  type="button"
                  onClick={() =>
                    collections.length > 1 ? setShowCollections((v) => !v) : onToggleSave(post.id)
                  }
                  aria-label={post.isSaved ? 'Unsave post' : 'Save post'}
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--bg-subtle)]"
                >
                  <Bookmark className={`w-6 h-6 ${post.isSaved ? 'fill-[var(--ink-primary)]' : ''}`} />
                </button>
                {showCollections && (
                  <div className="absolute right-0 bottom-10 w-48 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] shadow-lg p-1.5 z-10 text-sm">
                    {collections.map((col) => {
                      const inCol = post.savedCollectionIds.includes(col.id);
                      return (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() => onToggleSave(post.id, col.id)}
                          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-[var(--bg-subtle)]"
                        >
                          <span className="truncate">{col.name}</span>
                          <span className={`text-xs ${inCol ? 'text-[#0095F6] font-semibold' : 'text-[var(--ink-secondary)]'}`}>
                            {inCol ? 'Saved' : 'Add'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
            <div className="px-4 pb-2">
              <div className="text-sm font-semibold tabular-nums">
                {formatCompactNumber(post.likesCount)} {post.likesCount === 1 ? 'like' : 'likes'}
              </div>
              <div className="text-[11px] text-[var(--ink-secondary)]">
                {formatRelativeTime(post.createdAt)}
              </div>
            </div>
            {replyTo && (
              <div className="px-4 py-1.5 bg-[var(--bg-subtle)] text-xs text-[var(--ink-secondary)] flex items-center justify-between">
                <span>Replying to @{replyTo.handle}</span>
                <button
                  type="button"
                  onClick={() => {
                    setReplyTo(null);
                    setCommentText('');
                  }}
                  className="font-semibold hover:text-[var(--ink-primary)]"
                >
                  Cancel
                </button>
              </div>
            )}
            <form
              onSubmit={handleSubmit}
              className="flex items-center gap-2 px-4 py-3 border-t border-[var(--border-hairline)]"
            >
              <input
                id="modal-comment-input"
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Add a comment..."
                aria-label="Add a comment"
                className="flex-1 bg-transparent text-sm focus:outline-none placeholder:text-[var(--ink-secondary)]"
              />
              <button
                type="submit"
                disabled={!commentText.trim() || submitting}
                className="text-sm font-semibold text-[#0095F6] disabled:opacity-40"
              >
                Post
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
