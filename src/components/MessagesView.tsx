import { ArrowLeft, MessageSquarePlus, Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ConversationSummary, MessageItem, UserSession, UserSummary } from '../../shared/types';
import { formatRelativeTime } from '../lib/format';
import { IgAvatar, VerifiedBadge } from './IgAvatar';
import { SafeImage } from './SafeImage';

interface MessagesViewProps {
  user: UserSession | null;
  conversations: ConversationSummary[];
  activeConversationId: string | null;
  messages: MessageItem[];
  suggestions: UserSummary[];
  onSelectConversation: (conversationId: string) => void;
  onStartConversation: (userId: string) => void;
  onSendMessage: (conversationId: string, body: string) => Promise<void>;
  onOpenPost: (postId: string) => void;
  onRequireAuth: () => void;
  onOpenProfile: (handle: string) => void;
}

export function MessagesView({
  user,
  conversations,
  activeConversationId,
  messages,
  suggestions,
  onSelectConversation,
  onStartConversation,
  onSendMessage,
  onOpenPost,
  onRequireAuth,
  onOpenProfile,
}: MessagesViewProps) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeConversationId]);

  if (!user) {
    return (
      <div className="max-w-md mx-auto py-24 px-6 text-center space-y-4">
        <div className="w-16 h-16 rounded-full border-2 border-[var(--ink-primary)] mx-auto flex items-center justify-center">
          <Send className="w-7 h-7" />
        </div>
        <h1 className="text-xl font-semibold text-[var(--ink-primary)]">Your messages</h1>
        <p className="text-sm text-[var(--ink-secondary)]">
          Sign in to send real-time direct messages powered by binary WebSocket RPC.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="px-6 py-2.5 rounded-lg bg-[#0095F6] hover:bg-[#1877F2] text-white text-sm font-semibold"
        >
          Sign in
        </button>
      </div>
    );
  }

  const activeConvo = conversations.find((c) => c.id === activeConversationId) ?? null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || !activeConvo || sending) return;
    setSending(true);
    try {
      await onSendMessage(activeConvo.id, trimmed);
      setDraft('');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="h-[calc(100vh-52px-56px)] md:h-screen flex bg-[var(--bg-app)] border-l border-[var(--border-hairline)]">
      {/* Conversations list */}
      <aside
        className={`w-full md:w-[340px] border-r border-[var(--border-hairline)] flex flex-col shrink-0 ${
          activeConvo ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-hairline)]">
          <h1 className="text-lg font-bold text-[var(--ink-primary)] truncate">{user.handle}</h1>
          <button
            type="button"
            onClick={() => setPickerOpen((v) => !v)}
            aria-label="New message"
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--bg-subtle)] text-[var(--ink-primary)]"
          >
            <MessageSquarePlus className="w-5 h-5" />
          </button>
        </div>

        {pickerOpen && (
          <div className="p-3 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] space-y-1.5">
            <div className="text-xs font-semibold text-[var(--ink-secondary)] px-2">Start a chat</div>
            {suggestions.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => {
                  setPickerOpen(false);
                  onStartConversation(u.id);
                }}
                className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-[var(--bg-app)] text-left"
              >
                <IgAvatar
                  name={u.name}
                  handle={u.handle}
                  initials={u.initials}
                  avatarColor={u.avatarColor}
                  avatarUrl={u.avatarUrl}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{u.handle}</div>
                  <div className="text-xs text-[var(--ink-secondary)] truncate">{u.name}</div>
                </div>
              </button>
            ))}
          </div>
        )}

        <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-hairline)]/60">
          {conversations.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--ink-secondary)]">
              No conversations yet. Pick someone above to start messaging.
            </div>
          ) : (
            conversations.map((c) => {
              const selected = c.id === activeConversationId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectConversation(c.id)}
                  className={`w-full flex items-center gap-3 px-5 py-3 text-left transition-colors ${
                    selected ? 'bg-[var(--bg-subtle)]' : 'hover:bg-[var(--bg-subtle)]/60'
                  }`}
                >
                  <IgAvatar
                    name={c.peer.name}
                    handle={c.peer.handle}
                    initials={c.peer.initials}
                    avatarColor={c.peer.avatarColor}
                    avatarUrl={c.peer.avatarUrl}
                    size="md"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--ink-primary)] truncate flex items-center gap-1">
                        {c.peer.handle}
                        {c.peer.verified && <VerifiedBadge />}
                      </span>
                      <span className="text-[11px] text-[var(--ink-secondary)] shrink-0">
                        {formatRelativeTime(c.lastMessageAt)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs truncate ${
                          c.unreadCount > 0 ? 'font-semibold text-[var(--ink-primary)]' : 'text-[var(--ink-secondary)]'
                        }`}
                      >
                        {c.lastMessage || 'Say hello'}
                      </span>
                      {c.unreadCount > 0 && (
                        <span className="w-2 h-2 rounded-full bg-[#0095F6] shrink-0" aria-label="Unread messages" />
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Active thread */}
      <section className={`flex-1 flex flex-col min-w-0 ${activeConvo ? 'flex' : 'hidden md:flex'}`}>
        {!activeConvo ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
            <div className="w-20 h-20 rounded-full border-2 border-[var(--ink-primary)] flex items-center justify-center">
              <Send className="w-8 h-8" />
            </div>
            <h2 className="text-lg font-semibold">Direct messages</h2>
            <p className="text-sm text-[var(--ink-secondary)] max-w-xs">
              Select a conversation or start a new chat to exchange messages and posts instantly.
            </p>
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="px-5 py-2 rounded-lg bg-[#0095F6] hover:bg-[#1877F2] text-white text-sm font-semibold"
            >
              Send message
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--border-hairline)] shrink-0">
              <button
                type="button"
                onClick={() => onSelectConversation('')}
                aria-label="Back to conversations"
                className="md:hidden w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--bg-subtle)]"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <IgAvatar
                name={activeConvo.peer.name}
                handle={activeConvo.peer.handle}
                initials={activeConvo.peer.initials}
                avatarColor={activeConvo.peer.avatarColor}
                avatarUrl={activeConvo.peer.avatarUrl}
                size="sm"
                onClick={() => onOpenProfile(activeConvo.peer.handle)}
              />
              <button
                type="button"
                onClick={() => onOpenProfile(activeConvo.peer.handle)}
                className="text-left min-w-0"
              >
                <div className="text-sm font-semibold flex items-center gap-1 truncate">
                  {activeConvo.peer.handle}
                  {activeConvo.peer.verified && <VerifiedBadge />}
                </div>
                <div className="text-xs text-[var(--ink-secondary)] truncate">{activeConvo.peer.name}</div>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-5 space-y-3">
              {messages.length === 0 && (
                <div className="py-10 text-center text-sm text-[var(--ink-secondary)]">
                  Start your conversation with @{activeConvo.peer.handle}.
                </div>
              )}
              {messages.map((m) => {
                const mine = m.senderId === user.id;
                return (
                  <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                    {m.sharedPost && (
                      <button
                        type="button"
                        onClick={() => onOpenPost(m.sharedPost!.id)}
                        className="mb-1.5 w-56 rounded-2xl overflow-hidden border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-left hover:opacity-95 transition-opacity"
                      >
                        <div className="aspect-square w-full overflow-hidden">
                          <SafeImage
                            src={m.sharedPost.coverUrl}
                            alt={m.sharedPost.caption}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="p-2.5 text-xs">
                          <div className="font-semibold text-[var(--ink-primary)]">
                            @{m.sharedPost.authorHandle}
                          </div>
                          <div className="text-[var(--ink-secondary)] line-clamp-1">{m.sharedPost.caption}</div>
                        </div>
                      </button>
                    )}
                    {m.body && (
                      <div
                        className={`max-w-[75%] px-4 py-2.5 rounded-2xl text-sm leading-snug break-words ${
                          mine
                            ? 'bg-[#0095F6] text-white'
                            : 'bg-[var(--bg-subtle)] text-[var(--ink-primary)]'
                        }`}
                      >
                        {m.body}
                      </div>
                    )}
                    <span className="text-[11px] text-[var(--ink-secondary)] mt-1 px-1">
                      {formatRelativeTime(m.createdAt)}
                    </span>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            <form onSubmit={handleSubmit} className="p-3 md:p-4 border-t border-[var(--border-hairline)] shrink-0">
              <div className="flex items-center gap-2 rounded-full border border-[var(--border-hairline)] px-4 h-11 focus-within:border-[var(--ink-primary)]">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Message..."
                  aria-label="Direct message input"
                  className="flex-1 bg-transparent text-sm focus:outline-none placeholder:text-[var(--ink-secondary)]"
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || sending}
                  className="text-sm font-semibold text-[#0095F6] disabled:opacity-40 shrink-0"
                >
                  Send
                </button>
              </div>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
