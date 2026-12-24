import { CheckCheck, X } from 'lucide-react';
import type { NotificationItem } from '../../shared/types';
import { formatRelativeTime } from '../lib/format';
import { IgAvatar, VerifiedBadge } from './IgAvatar';
import { SafeImage } from './SafeImage';

interface NotificationsDrawerProps {
  notifications: NotificationItem[];
  onClose: () => void;
  onMarkAllRead: () => void;
  onOpenPost: (postId: string) => void;
  onOpenProfile: (handle: string) => void;
}

export function NotificationsDrawer({
  notifications,
  onClose,
  onMarkAllRead,
  onOpenPost,
  onOpenProfile,
}: NotificationsDrawerProps) {
  const hasUnread = notifications.some((n) => !n.isRead);

  return (
    <div className="fixed inset-0 z-40 flex" onClick={onClose}>
      <aside
        aria-label="Notifications"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[380px] md:ml-[72px] xl:ml-[244px] h-full bg-[var(--bg-app)] border-r border-[var(--border-hairline)] shadow-2xl flex flex-col animate-drawer-left"
      >
        <div className="flex items-center justify-between p-5 border-b border-[var(--border-hairline)]">
          <h2 className="text-xl font-bold">Notifications</h2>
          <div className="flex items-center gap-1">
            {hasUnread && (
              <button
                type="button"
                onClick={onMarkAllRead}
                aria-label="Mark all notifications read"
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#0095F6] hover:bg-[var(--bg-subtle)] flex items-center gap-1"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Mark read
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--bg-subtle)]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-hairline)]/60">
          {notifications.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--ink-secondary)]">
              Activity on your posts and stories will appear here.
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`flex items-center gap-3 px-5 py-3.5 transition-colors ${
                  n.isRead ? '' : 'bg-[#0095F6]/5'
                }`}
              >
                <IgAvatar
                  name={n.actor.name}
                  handle={n.actor.handle}
                  initials={n.actor.initials}
                  avatarColor={n.actor.avatarColor}
                  size="md"
                  onClick={() => {
                    onOpenProfile(n.actor.handle);
                    onClose();
                  }}
                />
                <div className="flex-1 min-w-0 text-sm leading-snug">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenProfile(n.actor.handle);
                      onClose();
                    }}
                    className="font-semibold mr-1 hover:opacity-75 inline-flex items-center gap-0.5"
                  >
                    {n.actor.handle}
                    {n.actor.verified && <VerifiedBadge />}
                  </button>
                  <span className="text-[var(--ink-primary)]">{n.text}</span>
                  <span className="text-xs text-[var(--ink-secondary)] ml-1.5">
                    {formatRelativeTime(n.createdAt)}
                  </span>
                </div>
                {n.postId && n.postCover && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenPost(n.postId!);
                      onClose();
                    }}
                    className="w-11 h-11 rounded overflow-hidden shrink-0 bg-neutral-100 dark:bg-neutral-900"
                    aria-label="Open post"
                  >
                    <SafeImage src={n.postCover} alt="Post thumbnail" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
