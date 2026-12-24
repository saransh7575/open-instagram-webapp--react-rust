import { ChevronLeft, ChevronRight, Heart, Pause, Play, Send, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { StoryRingGroup } from '../../shared/types';
import { formatRelativeTime } from '../lib/format';
import { IgAvatar, VerifiedBadge } from './IgAvatar';
import { SafeImage } from './SafeImage';

interface StoryViewerProps {
  groups: StoryRingGroup[];
  initialAuthorId: string;
  currentUserId: string | null;
  onClose: () => void;
  onMarkSeen: (storyId: string) => void;
  onToggleLike: (storyId: string) => void;
  onSendReply: (storyId: string, text: string) => Promise<void>;
  onOpenProfile: (handle: string) => void;
}

const STORY_DURATION_MS = 5500;

export function StoryViewer({
  groups,
  initialAuthorId,
  currentUserId,
  onClose,
  onMarkSeen,
  onToggleLike,
  onSendReply,
  onOpenProfile,
}: StoryViewerProps) {
  const startGroupIdx = Math.max(
    0,
    groups.findIndex((g) => g.author.id === initialAuthorId)
  );
  const [groupIdx, setGroupIdx] = useState(startGroupIdx);
  const [itemIdx, setItemIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);

  const group = groups[groupIdx];
  const item = group?.items[itemIdx];

  const goNext = useCallback(() => {
    if (!group) return;
    if (itemIdx < group.items.length - 1) {
      setItemIdx((i) => i + 1);
      setProgress(0);
    } else if (groupIdx < groups.length - 1) {
      setGroupIdx((g) => g + 1);
      setItemIdx(0);
      setProgress(0);
    } else {
      onClose();
    }
  }, [group, groupIdx, groups.length, itemIdx, onClose]);

  const goPrev = useCallback(() => {
    if (itemIdx > 0) {
      setItemIdx((i) => i - 1);
      setProgress(0);
    } else if (groupIdx > 0) {
      const prevGroup = groups[groupIdx - 1];
      setGroupIdx((g) => g - 1);
      setItemIdx(Math.max(0, prevGroup.items.length - 1));
      setProgress(0);
    } else {
      setProgress(0);
    }
  }, [groupIdx, groups, itemIdx]);

  useEffect(() => {
    if (item) {
      onMarkSeen(item.id);
    }
  }, [item?.id]);

  useEffect(() => {
    if (paused || !item) return;
    const step = 50;
    const timer = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev + (step / STORY_DURATION_MS) * 100;
        if (next >= 100) {
          goNext();
          return 0;
        }
        return next;
      });
    }, step);
    return () => window.clearInterval(timer);
  }, [paused, item?.id, goNext]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') goNext();
      if (e.key === 'ArrowLeft') goPrev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goNext, goPrev, onClose]);

  if (!group || !item) return null;

  const isMine = currentUserId === group.author.id;

  const handleReplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = replyText.trim();
    if (!trimmed || sending) return;
    setSending(true);
    try {
      await onSendReply(item.id, trimmed);
      setReplyText('');
      setPaused(false);
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${group.author.handle}'s story`}
      className="fixed inset-0 z-50 bg-[#1A1A1A]/95 backdrop-blur-md flex items-center justify-center p-0 md:p-6"
    >
      {/* Top close button (desktop) */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close story viewer"
        className="hidden md:flex absolute top-5 right-5 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white items-center justify-center transition-colors"
      >
        <X className="w-6 h-6" />
      </button>

      {/* Prev group arrow */}
      <button
        type="button"
        onClick={goPrev}
        aria-label="Previous story"
        className="hidden md:flex mr-6 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white items-center justify-center transition-colors"
      >
        <ChevronLeft className="w-6 h-6" />
      </button>

      {/* Story frame */}
      <div className="relative w-full h-full md:w-auto md:h-[min(90vh,780px)] md:aspect-[9/16] bg-black md:rounded-xl overflow-hidden flex flex-col">
        <SafeImage
          src={item.mediaUrl}
          alt={item.caption || `${group.author.handle}'s story`}
          filter={item.filter}
          loading="eager"
          className="absolute inset-0 w-full h-full object-cover"
        />

        {/* Measured contrast scrims */}
        <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/75 via-black/30 to-transparent pointer-events-none" />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/80 via-black/35 to-transparent pointer-events-none" />

        {/* Progress bars + header */}
        <div className="relative z-10 p-3 pt-4 flex flex-col gap-3">
          <div className="flex items-center gap-1">
            {group.items.map((st, idx) => {
              const pct = idx < itemIdx ? 100 : idx === itemIdx ? progress : 0;
              return (
                <div key={st.id} className="h-[2.5px] flex-1 bg-white/35 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-white transition-[width] duration-75 linear"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenProfile(group.author.handle);
              }}
              className="flex items-center gap-2.5 min-w-0 text-left"
            >
              <IgAvatar
                name={group.author.name}
                handle={group.author.handle}
                initials={group.author.initials}
                avatarColor={group.author.avatarColor}
                avatarUrl={group.author.avatarUrl}
                size="xs"
              />
              <span className="text-sm font-semibold text-white truncate flex items-center gap-1">
                {group.author.handle}
                {group.author.verified && <VerifiedBadge />}
              </span>
              <span className="text-xs text-white/75 shrink-0">{formatRelativeTime(item.createdAt)}</span>
            </button>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-label={paused ? 'Play story' : 'Pause story'}
                className="w-9 h-9 rounded-full flex items-center justify-center text-white hover:bg-white/15 transition-colors"
              >
                {paused ? <Play className="w-4 h-4 fill-white" /> : <Pause className="w-4 h-4 fill-white" />}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close story"
                className="md:hidden w-9 h-9 rounded-full flex items-center justify-center text-white hover:bg-white/15 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Left / right tap zones */}
        <div className="relative z-10 flex-1 flex">
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous slide"
            className="flex-1 h-full focus-visible:outline-none"
          />
          <button
            type="button"
            onClick={goNext}
            aria-label="Next slide"
            className="flex-1 h-full focus-visible:outline-none"
          />
        </div>

        {/* Caption & Reply footer */}
        <div className="relative z-10 p-4 flex flex-col gap-3">
          {item.caption && (
            <p className="text-sm text-white text-center drop-shadow-sm px-2">{item.caption}</p>
          )}
          <div className="flex items-center gap-2.5">
            {!isMine ? (
              <form onSubmit={handleReplySubmit} className="flex-1 flex items-center gap-2">
                <input
                  type="text"
                  value={replyText}
                  onFocus={() => setPaused(true)}
                  onBlur={() => {
                    if (!replyText.trim()) setPaused(false);
                  }}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={`Reply to ${group.author.handle}...`}
                  aria-label={`Reply to ${group.author.handle}'s story`}
                  className="flex-1 h-11 rounded-full bg-transparent border border-white/55 px-4 text-sm text-white placeholder:text-white/75 focus:outline-none focus:border-white"
                />
                {replyText.trim() && (
                  <button
                    type="submit"
                    disabled={sending}
                    aria-label="Send story reply"
                    className="w-10 h-10 rounded-full bg-[#0095F6] text-white flex items-center justify-center shrink-0 hover:bg-[#1877F2] transition-colors"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                )}
              </form>
            ) : (
              <span className="flex-1 text-xs text-white/80">Your active story · visible for 24h</span>
            )}
            <button
              type="button"
              onClick={() => onToggleLike(item.id)}
              aria-label={item.isLiked ? 'Unlike story' : 'Like story'}
              className="w-11 h-11 rounded-full flex items-center justify-center text-white hover:bg-white/10 transition-transform active:scale-90 shrink-0"
            >
              <Heart
                className={`w-6 h-6 transition-colors ${
                  item.isLiked ? 'fill-[#FF3040] text-[#FF3040]' : 'text-white'
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Next group arrow */}
      <button
        type="button"
        onClick={goNext}
        aria-label="Next story"
        className="hidden md:flex ml-6 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white items-center justify-center transition-colors"
      >
        <ChevronRight className="w-6 h-6" />
      </button>
    </div>
  );
}
