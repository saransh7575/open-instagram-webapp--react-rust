import { Send, X } from 'lucide-react';
import { useState } from 'react';
import type { PostSummary, UserSummary } from '../../shared/types';
import { IgAvatar, VerifiedBadge } from './IgAvatar';
import { SafeImage } from './SafeImage';

interface ShareModalProps {
  post: PostSummary;
  recipients: UserSummary[];
  onClose: () => void;
  onSendToUser: (recipientId: string, postId: string, note: string) => Promise<void>;
}

export function ShareModal({ post, recipients, onClose, onSendToUser }: ShareModalProps) {
  const [note, setNote] = useState('');
  const [sentIds, setSentIds] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleSend = async (userId: string) => {
    setBusyId(userId);
    try {
      await onSendToUser(userId, post.id, note.trim());
      setSentIds((prev) => [...prev, userId]);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Share post"
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-[var(--bg-app)] border border-[var(--border-hairline)] overflow-hidden shadow-2xl"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--border-hairline)]">
          <h2 className="text-base font-semibold">Share</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--bg-subtle)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center gap-3 p-4 border-b border-[var(--border-hairline)]">
          <div className="w-14 h-14 rounded-lg overflow-hidden shrink-0 bg-neutral-100 dark:bg-neutral-900">
            <SafeImage src={post.media[0]?.url} alt={post.caption} filter={post.media[0]?.filter} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold">@{post.author.handle}</div>
            <p className="text-xs text-[var(--ink-secondary)] line-clamp-2">{post.caption}</p>
          </div>
        </div>

        <div className="p-4 space-y-3">
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Write a message..."
            aria-label="Optional share message"
            className="w-full h-10 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-hairline)] px-3 text-sm focus:outline-none focus:border-[#0095F6]"
          />

          <div className="max-h-64 overflow-y-auto space-y-1">
            {recipients.map((u) => {
              const sent = sentIds.includes(u.id);
              return (
                <div key={u.id} className="flex items-center justify-between gap-3 py-2 px-1">
                  <div className="flex items-center gap-3 min-w-0">
                    <IgAvatar
                      name={u.name}
                      handle={u.handle}
                      initials={u.initials}
                      avatarColor={u.avatarColor}
                      avatarUrl={u.avatarUrl}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold flex items-center gap-1 truncate">
                        {u.handle}
                        {u.verified && <VerifiedBadge />}
                      </div>
                      <div className="text-xs text-[var(--ink-secondary)] truncate">{u.name}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={sent || busyId === u.id}
                    onClick={() => handleSend(u.id)}
                    className={`px-4 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shrink-0 ${
                      sent
                        ? 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)]'
                        : 'bg-[#0095F6] hover:bg-[#1877F2] text-white'
                    }`}
                  >
                    <Send className="w-3 h-3" />
                    {sent ? 'Sent' : busyId === u.id ? '...' : 'Send'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
