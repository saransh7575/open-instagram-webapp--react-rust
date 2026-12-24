import { Bookmark, Heart, MessageCircle, Music, Send } from 'lucide-react';
import type { PostSummary } from '../../shared/types';
import { formatCompactNumber } from '../lib/format';
import { CaptionText } from './CaptionText';
import { IgAvatar, VerifiedBadge } from './IgAvatar';
import { SafeImage } from './SafeImage';

interface ReelsViewProps {
  reels: PostSummary[];
  onToggleLike: (postId: string) => void;
  onToggleSave: (postId: string) => void;
  onOpenComments: (postId: string) => void;
  onShare: (post: PostSummary) => void;
  onToggleFollow: (userId: string) => void;
  onOpenProfile: (handle: string) => void;
  onHashtagClick: (tag: string) => void;
  currentUserId: string | null;
}

export function ReelsView({
  reels,
  onToggleLike,
  onToggleSave,
  onOpenComments,
  onShare,
  onToggleFollow,
  onOpenProfile,
  onHashtagClick,
  currentUserId,
}: ReelsViewProps) {
  return (
    <div className="w-full max-w-[440px] mx-auto px-0 md:px-2 py-2 md:py-5 space-y-6 snap-y snap-mandatory">
      {reels.map((post) => {
        const cover = post.media[0];
        const isOwner = currentUserId === post.authorId;
        return (
          <article
            key={post.id}
            className="relative w-full h-[calc(100vh-140px)] md:h-[min(82vh,760px)] md:rounded-xl overflow-hidden bg-black snap-center shadow-lg"
          >
            <SafeImage
              src={cover?.url}
              alt={cover?.alt || post.caption}
              filter={cover?.filter}
              loading="eager"
              className="w-full h-full object-cover"
            />
            {/* Measured contrast scrim */}
            <div className="absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/85 via-black/40 to-transparent pointer-events-none" />

            {/* Bottom info */}
            <div className="absolute left-4 right-16 bottom-5 text-white space-y-2.5">
              <div className="flex items-center gap-2.5">
                <IgAvatar
                  name={post.author.name}
                  handle={post.author.handle}
                  initials={post.author.initials}
                  avatarColor={post.author.avatarColor}
                  avatarUrl={post.author.avatarUrl}
                  size="sm"
                  onClick={() => onOpenProfile(post.author.handle)}
                />
                <button
                  type="button"
                  onClick={() => onOpenProfile(post.author.handle)}
                  className="text-sm font-semibold flex items-center gap-1 hover:underline"
                >
                  {post.author.handle}
                  {post.author.verified && <VerifiedBadge />}
                </button>
                {!isOwner && (
                  <button
                    type="button"
                    onClick={() => onToggleFollow(post.author.id)}
                    className={`px-3 py-1 rounded-md text-xs font-semibold border transition-colors ${
                      post.author.isFollowing
                        ? 'border-white/50 text-white/90 bg-black/25'
                        : 'border-white text-white hover:bg-white/15'
                    }`}
                  >
                    {post.author.isFollowing ? 'Following' : 'Follow'}
                  </button>
                )}
              </div>

              <p className="text-sm leading-snug line-clamp-2 text-white/95">
                <CaptionText
                  text={post.caption}
                  onHashtagClick={onHashtagClick}
                  onMentionClick={onOpenProfile}
                />
              </p>

              <div className="flex items-center gap-1.5 text-xs text-white/85">
                <Music className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{post.audioLabel || 'Original audio'}</span>
              </div>
            </div>

            {/* Right action rail */}
            <div className="absolute right-3 bottom-5 flex flex-col items-center gap-4 text-white">
              <button
                type="button"
                onClick={() => onToggleLike(post.id)}
                aria-label={post.isLiked ? 'Unlike reel' : 'Like reel'}
                className="flex flex-col items-center gap-1 transition-transform active:scale-90"
              >
                <Heart
                  className={`w-7 h-7 drop-shadow ${
                    post.isLiked ? 'fill-[#FF3040] text-[#FF3040]' : 'text-white'
                  }`}
                />
                <span className="text-xs font-medium tabular-nums">
                  {formatCompactNumber(post.likesCount)}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onOpenComments(post.id)}
                aria-label="Open reel comments"
                className="flex flex-col items-center gap-1"
              >
                <MessageCircle className="w-7 h-7 drop-shadow" />
                <span className="text-xs font-medium tabular-nums">
                  {formatCompactNumber(post.commentsCount)}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onShare(post)}
                aria-label="Share reel"
                className="flex flex-col items-center gap-1"
              >
                <Send className="w-6 h-6 drop-shadow" />
              </button>
              <button
                type="button"
                onClick={() => onToggleSave(post.id)}
                aria-label={post.isSaved ? 'Unsave reel' : 'Save reel'}
                className="flex flex-col items-center gap-1"
              >
                <Bookmark
                  className={`w-6 h-6 drop-shadow ${post.isSaved ? 'fill-white text-white' : 'text-white'}`}
                />
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
