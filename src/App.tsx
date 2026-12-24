import {
  Clapperboard,
  Compass,
  Download,
  Heart,
  Home,
  Layers,
  LogIn,
  LogOut,
  Menu,
  MessageCircle,
  Moon,
  PlusSquare,
  Search,
  Sun,
  User,
  WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type {
  BootstrapPayload,
  Collection,
  CommentItem,
  ConversationSummary,
  FeedResponse,
  FilterKey,
  MessageItem,
  NotificationItem,
  PostDetail,
  PostMedia,
  PostSummary,
  StoryRingGroup,
  UserSession,
  UserSummary,
} from '../shared/types';
import { AuthModal } from './components/AuthModal';
import { CreateModal } from './components/CreateModal';
import { ExploreView } from './components/ExploreView';
import { IgAvatar, VerifiedBadge } from './components/IgAvatar';
import { MessagesView } from './components/MessagesView';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { PostCard } from './components/PostCard';
import { PostDetailModal } from './components/PostDetailModal';
import { ProfileView } from './components/ProfileView';
import { ReelsView } from './components/ReelsView';
import { SearchDrawer } from './components/SearchDrawer';
import { ShareModal } from './components/ShareModal';
import { StackView } from './components/StackView';
import { StoriesTray } from './components/StoriesTray';
import { StoryViewer } from './components/StoryViewer';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall';
import { rpc } from './lib/rpc';

type ViewState =
  | { name: 'home' }
  | { name: 'explore'; category: string; hashtag: string }
  | { name: 'reels' }
  | { name: 'messages' }
  | { name: 'profile'; handle: string }
  | { name: 'stack' };

interface ProfilePayload {
  user: UserSummary;
  posts: PostSummary[];
  savedPosts: PostSummary[];
  collections: Collection[];
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [view, setView] = useState<ViewState>({ name: 'home' });
  const [user, setUser] = useState<UserSession | null>(null);
  const [feedItems, setFeedItems] = useState<PostSummary[]>([]);
  const [feedTab, setFeedTab] = useState<'for-you' | 'following'>('for-you');
  const [feedLoading, setFeedLoading] = useState(true);
  const [exploreCategories, setExploreCategories] = useState<{ slug: string; label: string; count: number }[]>([]);
  const [exploreItems, setExploreItems] = useState<PostSummary[]>([]);
  const [exploreLoading, setExploreLoading] = useState(false);
  const [reelsItems, setReelsItems] = useState<PostSummary[]>([]);
  const [stories, setStories] = useState<StoryRingGroup[]>([]);
  const [suggestions, setSuggestions] = useState<UserSummary[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [engineStats, setEngineStats] = useState<BootstrapPayload['engineStats'] | null>(null);
  const [profileData, setProfileData] = useState<ProfilePayload | null>(null);

  // Drawers & Modals
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [authModal, setAuthModal] = useState<'signin' | 'signup' | null>(null);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const [createMode, setCreateMode] = useState<'post' | 'story' | null>(null);
  const [activeStoryAuthorId, setActiveStoryAuthorId] = useState<string | null>(null);
  const [activePostDetail, setActivePostDetail] = useState<PostDetail | null>(null);
  const [sharePost, setSharePost] = useState<PostSummary | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const isOnline = useOnlineStatus();
  const { isInstallable, install } = usePWAInstall();

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 2400);
  }, []);

  // Sync Tailwind v4 dark class & browser theme-color
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#000000' : '#FFFFFF');
  }, [theme]);

  const bootstrap = useCallback(async () => {
    setFeedLoading(true);
    try {
      const data = await rpc.call<BootstrapPayload>('app.bootstrap');
      setUser(data.user);
      setFeedItems(data.feed.items);
      setExploreCategories(data.exploreCategories);
      setExploreItems(data.feed.items);
      setStories(data.stories);
      setSuggestions(data.suggestions);
      setCollections(data.collections);
      setConversations(data.conversations);
      setNotifications(data.notifications);
      setEngineStats(data.engineStats);
    } catch {
      showToast('Could not connect to server.');
    } finally {
      setFeedLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    rpc.connect();
    bootstrap();

    const unsub = rpc.onEvent((evt) => {
      if (evt.event === 'post_created') {
        const post = evt.payload.post as PostSummary;
        setFeedItems((prev) => (prev.some((p) => p.id === post.id) ? prev : [post, ...prev]));
        setExploreItems((prev) => (prev.some((p) => p.id === post.id) ? prev : [post, ...prev]));
      }
      if (evt.event === 'post_deleted') {
        const id = String(evt.payload.id);
        setFeedItems((prev) => prev.filter((p) => p.id !== id));
        setExploreItems((prev) => prev.filter((p) => p.id !== id));
        setReelsItems((prev) => prev.filter((p) => p.id !== id));
        setActivePostDetail((prev) => (prev?.id === id ? null : prev));
      }
      if (evt.event === 'like_updated') {
        const { postId, likesCount } = evt.payload as { postId: string; likesCount: number };
        const patch = (p: PostSummary) => (p.id === postId ? { ...p, likesCount } : p);
        setFeedItems((prev) => prev.map(patch));
        setExploreItems((prev) => prev.map(patch));
        setReelsItems((prev) => prev.map(patch));
        setActivePostDetail((prev) => (prev && prev.id === postId ? { ...prev, likesCount } : prev));
      }
      if (evt.event === 'comment_added') {
        const { postId, comment, commentsCount } = evt.payload as {
          postId: string;
          comment: CommentItem;
          commentsCount: number;
        };
        const patch = (p: PostSummary) => (p.id === postId ? { ...p, commentsCount } : p);
        setFeedItems((prev) => prev.map(patch));
        setExploreItems((prev) => prev.map(patch));
        setReelsItems((prev) => prev.map(patch));
        setActivePostDetail((prev) => {
          if (!prev || prev.id !== postId) return prev;
          if (prev.comments.some((c) => c.id === comment.id)) return { ...prev, commentsCount };
          return { ...prev, commentsCount, comments: [...prev.comments, comment] };
        });
      }
      if (evt.event === 'follow_updated') {
        const { targetId, followersCount } = evt.payload as { targetId: string; followersCount: number };
        setSuggestions((prev) => prev.map((u) => (u.id === targetId ? { ...u, followersCount } : u)));
      }
      if (evt.event === 'story_created') {
        rpc.call<StoryRingGroup[]>('stories.list').then(setStories).catch(() => {});
      }
      if (evt.event === 'dm_message') {
        const { conversationId, message, preview } = evt.payload as {
          conversationId: string;
          message: MessageItem;
          preview?: string;
        };
        setMessages((prev) => {
          if (prev.length > 0 && prev[0].conversationId !== conversationId) return prev;
          if (prev.some((m) => m.id === message.id)) return prev;
          return [...prev, message];
        });
        setConversations((prev) =>
          prev.map((c) =>
            c.id === conversationId
              ? { ...c, lastMessage: preview ?? message.body, lastMessageAt: message.createdAt }
              : c
          )
        );
        rpc.call<ConversationSummary[]>('dm.conversations').then(setConversations).catch(() => {});
      }
      if (evt.event === 'notification_created') {
        const incoming = evt.payload.notification as NotificationItem;
        setNotifications((prev) => (prev.some((n) => n.id === incoming.id) ? prev : [incoming, ...prev]));
      }
    });

    return () => {
      unsub();
    };
  }, [bootstrap]);

  const requireAuthThen = (fn: () => void) => {
    if (user) {
      fn();
    } else {
      setPendingAction(() => fn);
      setAuthModal('signin');
    }
  };

  const loadFeed = useCallback(async (tab: 'for-you' | 'following') => {
    setFeedLoading(true);
    try {
      const res = await rpc.call<FeedResponse>('posts.feed', { tab, limit: 18 });
      setFeedItems(res.items);
    } finally {
      setFeedLoading(false);
    }
  }, []);

  const loadExplore = useCallback(async (category: string, hashtag: string) => {
    setExploreLoading(true);
    try {
      const res = await rpc.call<{
        items: PostSummary[];
        categories: { slug: string; label: string; count: number }[];
      }>('posts.explore', { category, hashtag });
      setExploreItems(res.items);
      setExploreCategories(res.categories);
    } finally {
      setExploreLoading(false);
    }
  }, []);

  const openExplore = (category = 'all', hashtag = '') => {
    setView({ name: 'explore', category, hashtag });
    loadExplore(category, hashtag);
  };

  const openReels = async () => {
    setView({ name: 'reels' });
    try {
      const items = await rpc.call<PostSummary[]>('posts.reels');
      setReelsItems(items);
    } catch {
      showToast('Could not load reels.');
    }
  };

  const openProfile = async (handle: string) => {
    setView({ name: 'profile', handle });
    try {
      const data = await rpc.call<ProfilePayload>('users.profile', { handle });
      setProfileData(data);
      if (user && data.user.id === user.id) {
        setCollections(data.collections);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Profile not found.');
    }
  };

  const openPostDetail = async (postId: string) => {
    const cached = rpc.postCache.get(postId);
    if (cached) setActivePostDetail(cached);
    try {
      const detail = await rpc.call<PostDetail>('posts.get', { id: postId });
      rpc.postCache.set(detail.id, detail);
      setActivePostDetail(detail);
    } catch (err) {
      if (!cached) showToast(err instanceof Error ? err.message : 'Unable to load post.');
    }
  };

  const handleToggleLike = (postId: string, forceLike?: boolean) => {
    requireAuthThen(async () => {
      const applyOptimistic = (p: PostSummary) => {
        if (p.id !== postId) return p;
        const nextLiked = forceLike !== undefined ? forceLike : !p.isLiked;
        if (nextLiked === p.isLiked) return p;
        return {
          ...p,
          isLiked: nextLiked,
          likesCount: Math.max(0, p.likesCount + (nextLiked ? 1 : -1)),
        };
      };
      setFeedItems((prev) => prev.map(applyOptimistic));
      setExploreItems((prev) => prev.map(applyOptimistic));
      setReelsItems((prev) => prev.map(applyOptimistic));
      setActivePostDetail((prev) => (prev && prev.id === postId ? { ...prev, ...applyOptimistic(prev) } : prev));
      try {
        const res = await rpc.call<{ postId: string; isLiked: boolean; likesCount: number }>('likes.togglePost', {
          postId,
          forceLike,
        });
        const reconcile = (p: PostSummary) =>
          p.id === postId ? { ...p, isLiked: res.isLiked, likesCount: res.likesCount } : p;
        setFeedItems((prev) => prev.map(reconcile));
        setExploreItems((prev) => prev.map(reconcile));
        setReelsItems((prev) => prev.map(reconcile));
        setActivePostDetail((prev) =>
          prev && prev.id === postId ? { ...prev, isLiked: res.isLiked, likesCount: res.likesCount } : prev
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Action failed.');
      }
    });
  };

  const handleToggleSave = (postId: string, collectionId?: string) => {
    requireAuthThen(async () => {
      try {
        const res = await rpc.call<{
          collections: Collection[];
          isSaved: boolean;
          savedCollectionIds: string[];
        }>('collections.togglePost', { postId, collectionId });
        setCollections(res.collections);
        const patch = (p: PostSummary) =>
          p.id === postId
            ? { ...p, isSaved: res.isSaved, savedCollectionIds: res.savedCollectionIds }
            : p;
        setFeedItems((prev) => prev.map(patch));
        setExploreItems((prev) => prev.map(patch));
        setReelsItems((prev) => prev.map(patch));
        setActivePostDetail((prev) =>
          prev && prev.id === postId
            ? { ...prev, isSaved: res.isSaved, savedCollectionIds: res.savedCollectionIds }
            : prev
        );
        if (profileData && user && profileData.user.id === user.id) {
          rpc.call<ProfilePayload>('users.profile', { handle: user.handle }).then(setProfileData).catch(() => {});
        }
        showToast(res.isSaved ? 'Saved to collection.' : 'Removed from saved.');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not update saved posts.');
      }
    });
  };

  const handleAddComment = async (postId: string, body: string, parentId?: string | null) => {
    if (!user) {
      setAuthModal('signin');
      return;
    }
    try {
      const res = await rpc.call<{ comment: CommentItem; commentsCount: number }>('comments.create', {
        postId,
        body,
        parentId: parentId ?? null,
      });
      const patch = (p: PostSummary) =>
        p.id === postId ? { ...p, commentsCount: res.commentsCount } : p;
      setFeedItems((prev) => prev.map(patch));
      setExploreItems((prev) => prev.map(patch));
      setReelsItems((prev) => prev.map(patch));
      setActivePostDetail((prev) => {
        if (!prev || prev.id !== postId) return prev;
        if (prev.comments.some((c) => c.id === res.comment.id)) {
          return { ...prev, commentsCount: res.commentsCount };
        }
        return { ...prev, commentsCount: res.commentsCount, comments: [...prev.comments, res.comment] };
      });
      showToast('Comment posted.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to post comment.');
    }
  };

  const handleToggleCommentLike = (commentId: string) => {
    requireAuthThen(async () => {
      try {
        const res = await rpc.call<{ commentId: string; isLiked: boolean; likesCount: number }>(
          'likes.toggleComment',
          { commentId }
        );
        setActivePostDetail((prev) =>
          prev
            ? {
                ...prev,
                comments: prev.comments.map((c) =>
                  c.id === commentId ? { ...c, isLiked: res.isLiked, likesCount: res.likesCount } : c
                ),
              }
            : prev
        );
      } catch {
        // Ignore
      }
    });
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      const res = await rpc.call<{ postId: string; commentsCount: number }>('comments.delete', { commentId });
      setActivePostDetail((prev) =>
        prev
          ? {
              ...prev,
              commentsCount: res.commentsCount,
              comments: prev.comments.filter((c) => c.id !== commentId),
            }
          : prev
      );
      setFeedItems((prev) =>
        prev.map((p) => (p.id === res.postId ? { ...p, commentsCount: res.commentsCount } : p))
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Cannot delete comment.');
    }
  };

  const handleDeletePost = async (postId: string) => {
    try {
      await rpc.call('posts.delete', { id: postId });
      setFeedItems((prev) => prev.filter((p) => p.id !== postId));
      setExploreItems((prev) => prev.filter((p) => p.id !== postId));
      setReelsItems((prev) => prev.filter((p) => p.id !== postId));
      setProfileData((prev) =>
        prev ? { ...prev, posts: prev.posts.filter((p) => p.id !== postId) } : prev
      );
      setActivePostDetail(null);
      showToast('Post deleted.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Cannot delete post.');
    }
  };

  const handleToggleFollow = (targetUserId: string) => {
    requireAuthThen(async () => {
      try {
        const res = await rpc.call<{ targetId: string; isFollowing: boolean; followersCount: number }>(
          'follows.toggle',
          { userId: targetUserId }
        );
        const patchAuthor = (p: PostSummary) =>
          p.author.id === targetUserId
            ? { ...p, author: { ...p.author, isFollowing: res.isFollowing, followersCount: res.followersCount } }
            : p;
        setFeedItems((prev) => prev.map(patchAuthor));
        setReelsItems((prev) => prev.map(patchAuthor));
        setSuggestions((prev) =>
          prev.map((u) =>
            u.id === targetUserId ? { ...u, isFollowing: res.isFollowing, followersCount: res.followersCount } : u
          )
        );
        setProfileData((prev) =>
          prev && prev.user.id === targetUserId
            ? {
                ...prev,
                user: { ...prev.user, isFollowing: res.isFollowing, followersCount: res.followersCount },
              }
            : prev
        );
        setActivePostDetail((prev) =>
          prev && prev.author.id === targetUserId
            ? {
                ...prev,
                author: { ...prev.author, isFollowing: res.isFollowing, followersCount: res.followersCount },
              }
            : prev
        );
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Action failed.');
      }
    });
  };

  const handleCreatePost = async (input: {
    media: PostMedia[];
    caption: string;
    location: string;
    category: string;
    isReel: boolean;
  }) => {
    const detail = await rpc.call<PostDetail>('posts.create', input);
    setFeedItems((prev) => (prev.some((p) => p.id === detail.id) ? prev : [detail, ...prev]));
    setExploreItems((prev) => (prev.some((p) => p.id === detail.id) ? prev : [detail, ...prev]));
    if (profileData && user && profileData.user.id === user.id) {
      setProfileData((prev) =>
        prev ? { ...prev, posts: prev.posts.some((p) => p.id === detail.id) ? prev.posts : [detail, ...prev.posts] } : prev
      );
    }
    setView({ name: 'home' });
    showToast('Post shared.');
  };

  const handleCreateStory = async (input: { mediaUrl: string; filter: FilterKey; caption: string }) => {
    const res = await rpc.call<{ id: string; stories: StoryRingGroup[] }>('stories.create', input);
    setStories(res.stories);
    showToast('Story added for 24 hours.');
  };

  const handleMarkStorySeen = async (storyId: string) => {
    if (!user) return;
    await rpc.call('stories.markSeen', { storyId }).catch(() => {});
    setStories((prev) =>
      prev.map((g) => {
        const items = g.items.map((st) => (st.id === storyId ? { ...st, isSeen: true } : st));
        return { ...g, items, hasUnseen: items.some((s) => !s.isSeen) };
      })
    );
  };

  const handleToggleStoryLike = (storyId: string) => {
    requireAuthThen(async () => {
      try {
        const res = await rpc.call<{ storyId: string; isLiked: boolean; likesCount: number }>(
          'stories.toggleLike',
          { storyId }
        );
        setStories((prev) =>
          prev.map((g) => ({
            ...g,
            items: g.items.map((s) =>
              s.id === storyId ? { ...s, isLiked: res.isLiked, likesCount: res.likesCount } : s
            ),
          }))
        );
      } catch {
        // Ignore
      }
    });
  };

  const handleReplyStory = async (storyId: string, body: string) => {
    if (!user) {
      setAuthModal('signin');
      return;
    }
    await rpc.call('stories.reply', { storyId, body });
    const convos = await rpc.call<ConversationSummary[]>('dm.conversations');
    setConversations(convos);
    showToast('Reply sent via message.');
  };

  const handleSelectConversation = async (conversationId: string) => {
    if (!conversationId) {
      setActiveConversationId(null);
      return;
    }
    setActiveConversationId(conversationId);
    try {
      const msgs = await rpc.call<MessageItem[]>('dm.messages', { conversationId });
      setMessages(msgs);
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c))
      );
    } catch {
      showToast('Unable to load messages.');
    }
  };

  const handleStartConversation = (targetUserId: string) => {
    requireAuthThen(async () => {
      try {
        const res = await rpc.call<{
          conversationId: string;
          conversations: ConversationSummary[];
          messages: MessageItem[];
        }>('dm.open', { userId: targetUserId });
        setConversations(res.conversations);
        setActiveConversationId(res.conversationId);
        setMessages(res.messages);
        setView({ name: 'messages' });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to start conversation.');
      }
    });
  };

  const handleSendMessage = async (conversationId: string, body: string) => {
    const res = await rpc.call<{ message: MessageItem; conversations: ConversationSummary[] }>('dm.send', {
      conversationId,
      body,
    });
    setConversations(res.conversations);
    setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
  };

  const handleShareToUser = async (recipientId: string, postId: string, note: string) => {
    const res = await rpc.call<{ message: MessageItem; conversations: ConversationSummary[] }>('dm.send', {
      recipientId,
      sharedPostId: postId,
      body: note,
    });
    setConversations(res.conversations);
    showToast('Sent in messages.');
  };

  const handleMarkAllNotifsRead = async () => {
    await rpc.call('notifications.markAllRead').catch(() => {});
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const handleToggleTheme = () => {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    if (user) {
      rpc.call('users.updateProfile', { theme: next }).catch(() => {});
    }
  };

  const handleLogout = async () => {
    await rpc.call('auth.logout').catch(() => {});
    rpc.setToken(null);
    setUser(null);
    setCollections([]);
    setConversations([]);
    setMessages([]);
    setNotifications([]);
    setActiveConversationId(null);
    setMoreOpen(false);
    setView({ name: 'home' });
    bootstrap();
    showToast('Signed out.');
  };

  const unreadNotifs = notifications.filter((n) => !n.isRead).length;
  const unreadDms = conversations.reduce((sum, c) => sum + c.unreadCount, 0);

  return (
    <div className="min-h-screen bg-[var(--bg-app)] text-[var(--ink-primary)]">
      {!isOnline && (
        <div className="fixed top-0 inset-x-0 z-50 bg-amber-600 text-white text-xs font-medium py-1.5 px-4 flex items-center justify-center gap-2">
          <WifiOff className="w-3.5 h-3.5" />
          Offline mode — showing cached content
        </div>
      )}

      {/* Desktop Left Navigation Rail */}
      <aside className="hidden md:flex fixed inset-y-0 left-0 z-30 w-[72px] xl:w-[244px] border-r border-[var(--border-hairline)] bg-[var(--bg-app)] flex-col justify-between px-3 py-6">
        <div className="space-y-7">
          <button
            type="button"
            onClick={() => {
              setSearchOpen(false);
              setNotifOpen(false);
              setView({ name: 'home' });
            }}
            aria-label="OpenInstagram Home"
            className="px-2.5 flex items-center gap-2.5 text-left"
          >
            <span className="xl:hidden w-8 h-8 rounded-lg border border-[var(--border-hairline)] flex items-center justify-center font-display italic font-bold text-base">
              IG
            </span>
            <span className="hidden xl:inline font-display italic font-bold text-2xl tracking-tight whitespace-nowrap">
              OpenInstagram
            </span>
          </button>

          <nav aria-label="Primary navigation" className="space-y-1">
            {[
              {
                key: 'home',
                label: 'Home',
                icon: Home,
                active: view.name === 'home' && !searchOpen && !notifOpen,
                onClick: () => {
                  setSearchOpen(false);
                  setNotifOpen(false);
                  setView({ name: 'home' });
                },
              },
              {
                key: 'search',
                label: 'Search',
                icon: Search,
                active: searchOpen,
                onClick: () => {
                  setNotifOpen(false);
                  setSearchOpen((v) => !v);
                },
              },
              {
                key: 'explore',
                label: 'Explore',
                icon: Compass,
                active: view.name === 'explore' && !searchOpen && !notifOpen,
                onClick: () => {
                  setSearchOpen(false);
                  setNotifOpen(false);
                  openExplore('all', '');
                },
              },
              {
                key: 'reels',
                label: 'Reels',
                icon: Clapperboard,
                active: view.name === 'reels' && !searchOpen && !notifOpen,
                onClick: () => {
                  setSearchOpen(false);
                  setNotifOpen(false);
                  openReels();
                },
              },
              {
                key: 'messages',
                label: 'Messages',
                icon: MessageCircle,
                badge: unreadDms,
                active: view.name === 'messages' && !searchOpen && !notifOpen,
                onClick: () => {
                  setSearchOpen(false);
                  setNotifOpen(false);
                  setView({ name: 'messages' });
                },
              },
              {
                key: 'notifications',
                label: 'Notifications',
                icon: Heart,
                badge: unreadNotifs,
                active: notifOpen,
                onClick: () => {
                  setSearchOpen(false);
                  if (!user) {
                    setAuthModal('signin');
                    return;
                  }
                  setNotifOpen((v) => !v);
                },
              },
              {
                key: 'create',
                label: 'Create',
                icon: PlusSquare,
                active: createMode !== null,
                onClick: () => requireAuthThen(() => setCreateMode('post')),
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={item.onClick}
                  aria-label={item.label}
                  className={`w-full flex items-center gap-4 px-3 py-2.5 rounded-lg text-[15px] transition-colors hover:bg-[var(--bg-subtle)] ${
                    item.active ? 'font-bold text-[var(--ink-primary)]' : 'font-normal text-[var(--ink-primary)]'
                  }`}
                >
                  <span className="relative shrink-0">
                    <Icon className={`w-6 h-6 ${item.active ? 'stroke-[2.4]' : 'stroke-[1.8]'}`} />
                    {item.badge && item.badge > 0 ? (
                      <span className="absolute -top-1 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#FF3040] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                        {item.badge}
                      </span>
                    ) : null}
                  </span>
                  <span className="hidden xl:inline whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => {
                setSearchOpen(false);
                setNotifOpen(false);
                if (user) {
                  openProfile(user.handle);
                } else {
                  setAuthModal('signin');
                }
              }}
              aria-label="Profile"
              className={`w-full flex items-center gap-4 px-3 py-2.5 rounded-lg text-[15px] transition-colors hover:bg-[var(--bg-subtle)] ${
                view.name === 'profile' ? 'font-bold' : 'font-normal'
              }`}
            >
              {user ? (
                <IgAvatar
                  name={user.name}
                  handle={user.handle}
                  initials={user.initials}
                  avatarColor={user.avatarColor}
                  avatarUrl={user.avatarUrl}
                  size="xs"
                />
              ) : (
                <User className="w-6 h-6 stroke-[1.8] shrink-0" />
              )}
              <span className="hidden xl:inline whitespace-nowrap">Profile</span>
            </button>
          </nav>
        </div>

        {/* Bottom More Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            aria-label="More options"
            className="w-full flex items-center gap-4 px-3 py-2.5 rounded-lg text-[15px] hover:bg-[var(--bg-subtle)] transition-colors"
          >
            <Menu className="w-6 h-6 stroke-[1.8] shrink-0" />
            <span className="hidden xl:inline whitespace-nowrap">More</span>
          </button>

          {moreOpen && (
            <div
              className="absolute left-0 bottom-14 w-60 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] shadow-2xl p-2 text-sm space-y-0.5 z-40"
              onMouseLeave={() => setMoreOpen(false)}
            >
              <button
                type="button"
                onClick={() => {
                  handleToggleTheme();
                  setMoreOpen(false);
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--bg-subtle)] text-left"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                <span>{theme === 'dark' ? 'Light appearance' : 'Dark appearance'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setView({ name: 'stack' });
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--bg-subtle)] text-left"
              >
                <Layers className="w-4 h-4" />
                <span>Tech stack &amp; stats</span>
              </button>
              {isInstallable && (
                <button
                  type="button"
                  onClick={() => {
                    install();
                    setMoreOpen(false);
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--bg-subtle)] text-left"
                >
                  <Download className="w-4 h-4" />
                  <span>Install app</span>
                </button>
              )}
              <div className="h-px bg-[var(--border-hairline)] my-1" />
              {user ? (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--bg-subtle)] text-left text-[#FF3040]"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Log out @{user.handle}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    setAuthModal('signin');
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--bg-subtle)] text-left font-semibold text-[#0095F6]"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Log in / Demo</span>
                </button>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Compact Sticky Header (52px) */}
      <header className="md:hidden sticky top-0 z-30 h-[52px] bg-[var(--bg-app)]/95 backdrop-blur-md border-b border-[var(--border-hairline)] flex items-center justify-between px-4">
        <button
          type="button"
          onClick={() => setView({ name: 'home' })}
          className="font-display italic font-bold text-xl tracking-tight whitespace-nowrap"
        >
          OpenInstagram
        </button>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleToggleTheme}
            aria-label="Toggle theme"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--ink-primary)]"
          >
            {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={() => (user ? setNotifOpen(true) : setAuthModal('signin'))}
            aria-label="Notifications"
            className="relative w-10 h-10 rounded-full flex items-center justify-center text-[var(--ink-primary)]"
          >
            <Heart className="w-5 h-5" />
            {unreadNotifs > 0 && (
              <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#FF3040]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setView({ name: 'messages' })}
            aria-label="Messages"
            className="relative w-10 h-10 rounded-full flex items-center justify-center text-[var(--ink-primary)]"
          >
            <MessageCircle className="w-5 h-5" />
            {unreadDms > 0 && (
              <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#FF3040]" />
            )}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="md:ml-[72px] xl:ml-[244px] pb-16 md:pb-8 min-h-screen">
        {view.name === 'home' && (
          <div className="max-w-[1010px] mx-auto px-0 md:px-6 pt-1 md:pt-5 flex justify-center gap-12">
            {/* Center Feed Column */}
            <div className="w-full max-w-[470px] min-w-0">
              <StoriesTray
                user={user}
                stories={stories}
                onOpenStory={(authorId) => setActiveStoryAuthorId(authorId)}
                onAddStory={() => requireAuthThen(() => setCreateMode('story'))}
              />

              {/* Subtle feed mode switch */}
              <div className="flex items-center gap-5 px-3 md:px-0 pt-2 pb-3 border-b border-[var(--border-hairline)] mb-4 text-sm">
                <button
                  type="button"
                  onClick={() => {
                    setFeedTab('for-you');
                    loadFeed('for-you');
                  }}
                  className={`font-semibold transition-colors ${
                    feedTab === 'for-you' ? 'text-[var(--ink-primary)]' : 'text-[var(--ink-secondary)]'
                  }`}
                >
                  For you
                </button>
                <button
                  type="button"
                  onClick={() =>
                    requireAuthThen(() => {
                      setFeedTab('following');
                      loadFeed('following');
                    })
                  }
                  className={`font-semibold transition-colors ${
                    feedTab === 'following' ? 'text-[var(--ink-primary)]' : 'text-[var(--ink-secondary)]'
                  }`}
                >
                  Following
                </button>
              </div>

              {feedLoading ? (
                <div className="space-y-6 px-3 md:px-0">
                  {Array.from({ length: 2 }).map((_, i) => (
                    <div key={i} className="space-y-3 animate-pulse">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-[var(--bg-subtle)]" />
                        <div className="h-3.5 w-32 rounded bg-[var(--bg-subtle)]" />
                      </div>
                      <div className="aspect-[4/5] w-full rounded bg-[var(--bg-subtle)]" />
                    </div>
                  ))}
                </div>
              ) : feedItems.length === 0 ? (
                <div className="py-16 text-center text-sm text-[var(--ink-secondary)] px-4">
                  No posts yet. Follow more creators or share your first photo.
                </div>
              ) : (
                feedItems.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    currentUserId={user?.id ?? null}
                    collections={collections}
                    onToggleLike={handleToggleLike}
                    onToggleSave={handleToggleSave}
                    onOpenComments={openPostDetail}
                    onAddComment={(postId, body) => handleAddComment(postId, body)}
                    onShare={(p) => requireAuthThen(() => setSharePost(p))}
                    onToggleFollow={handleToggleFollow}
                    onOpenProfile={openProfile}
                    onOpenStory={(authorId) => setActiveStoryAuthorId(authorId)}
                    onHashtagClick={(tag) => openExplore('all', tag)}
                    onDelete={handleDeletePost}
                  />
                ))
              )}
            </div>

            {/* Right Suggestions Sidebar (Desktop XL) */}
            <aside className="hidden xl:block w-[300px] shrink-0 pt-5 space-y-6">
              {user ? (
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => openProfile(user.handle)}
                    className="flex items-center gap-3 min-w-0 text-left"
                  >
                    <IgAvatar
                      name={user.name}
                      handle={user.handle}
                      initials={user.initials}
                      avatarColor={user.avatarColor}
                      avatarUrl={user.avatarUrl}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{user.handle}</div>
                      <div className="text-xs text-[var(--ink-secondary)] truncate">{user.name}</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="text-xs font-semibold text-[#0095F6] hover:text-[var(--ink-primary)] shrink-0"
                  >
                    Switch
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold">Join OpenInstagram</div>
                    <div className="text-xs text-[var(--ink-secondary)]">Like, post, &amp; message live</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAuthModal('signin')}
                    className="px-4 py-1.5 rounded-lg bg-[#0095F6] hover:bg-[#1877F2] text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Sign in
                  </button>
                </div>
              )}

              <div className="space-y-3.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-[var(--ink-secondary)]">Suggested for you</span>
                  <button
                    type="button"
                    onClick={() => openExplore('all', '')}
                    className="text-xs font-semibold hover:opacity-75"
                  >
                    See All
                  </button>
                </div>

                {suggestions.map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => openProfile(s.handle)}
                      className="flex items-center gap-3 min-w-0 text-left"
                    >
                      <IgAvatar
                        name={s.name}
                        handle={s.handle}
                        initials={s.initials}
                        avatarColor={s.avatarColor}
                        avatarUrl={s.avatarUrl}
                        size="sm"
                        hasActiveStory={s.hasActiveStory}
                        hasUnseenStory={s.hasUnseenStory}
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold flex items-center gap-1 truncate">
                          {s.handle}
                          {s.verified && <VerifiedBadge />}
                        </div>
                        <div className="text-xs text-[var(--ink-secondary)] truncate">{s.name}</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleFollow(s.id)}
                      className={`text-xs font-semibold shrink-0 ${
                        s.isFollowing ? 'text-[var(--ink-secondary)]' : 'text-[#0095F6] hover:text-[#1877F2]'
                      }`}
                    >
                      {s.isFollowing ? 'Following' : 'Follow'}
                    </button>
                  </div>
                ))}
              </div>

              <footer className="pt-4 text-[11px] text-[var(--ink-secondary)] space-y-2 leading-relaxed">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <button type="button" onClick={() => setView({ name: 'stack' })} className="hover:underline">
                    Architecture
                  </button>
                  <span>·</span>
                  <button type="button" onClick={() => openExplore('all', '')} className="hover:underline">
                    Explore
                  </button>
                  <span>·</span>
                  <button type="button" onClick={handleToggleTheme} className="hover:underline">
                    {theme === 'dark' ? 'Light mode' : 'Dark mode'}
                  </button>
                </div>
                <p>OpenInstagram · SQLite WAL &amp; Binary WebSocket RPC</p>
              </footer>
            </aside>
          </div>
        )}

        {view.name === 'explore' && (
          <ExploreView
            posts={exploreItems}
            categories={exploreCategories}
            activeCategory={view.category}
            activeHashtag={view.hashtag}
            loading={exploreLoading}
            onSelectCategory={(slug) => openExplore(slug, '')}
            onClearHashtag={() => openExplore('all', '')}
            onOpenPost={openPostDetail}
          />
        )}

        {view.name === 'reels' && (
          <ReelsView
            reels={reelsItems.length > 0 ? reelsItems : feedItems}
            currentUserId={user?.id ?? null}
            onToggleLike={handleToggleLike}
            onToggleSave={handleToggleSave}
            onOpenComments={openPostDetail}
            onShare={(p) => requireAuthThen(() => setSharePost(p))}
            onToggleFollow={handleToggleFollow}
            onOpenProfile={openProfile}
            onHashtagClick={(tag) => openExplore('all', tag)}
          />
        )}

        {view.name === 'messages' && (
          <MessagesView
            user={user}
            conversations={conversations}
            activeConversationId={activeConversationId}
            messages={messages}
            suggestions={suggestions}
            onSelectConversation={handleSelectConversation}
            onStartConversation={handleStartConversation}
            onSendMessage={handleSendMessage}
            onOpenPost={openPostDetail}
            onRequireAuth={() => setAuthModal('signin')}
            onOpenProfile={openProfile}
          />
        )}

        {view.name === 'profile' && profileData && (
          <ProfileView
            profile={profileData.user}
            posts={profileData.posts}
            savedPosts={profileData.savedPosts}
            collections={collections}
            currentUser={user}
            onToggleFollow={handleToggleFollow}
            onMessageUser={handleStartConversation}
            onOpenPost={openPostDetail}
            onOpenStory={(authorId) => setActiveStoryAuthorId(authorId)}
            onEditProfile={async (input) => {
              const updated = await rpc.call<UserSession>('users.updateProfile', input);
              setUser(updated);
              setProfileData((prev) =>
                prev
                  ? {
                      ...prev,
                      user: { ...prev.user, name: updated.name, bio: updated.bio, website: updated.website },
                    }
                  : prev
              );
              showToast('Profile updated.');
            }}
            onCreateCollection={async (name) => {
              const res = await rpc.call<{ id: string; collections: Collection[] }>('collections.create', { name });
              setCollections(res.collections);
              showToast(`Collection "${name}" created.`);
            }}
            onOpenCreate={() => requireAuthThen(() => setCreateMode('post'))}
          />
        )}

        {view.name === 'stack' && (
          <StackView engineStats={engineStats} onBack={() => setView({ name: 'home' })} />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (56px) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-[56px] bg-[var(--bg-app)]/95 backdrop-blur-md border-t border-[var(--border-hairline)] grid grid-cols-5 items-center"
      >
        <button
          type="button"
          onClick={() => setView({ name: 'home' })}
          aria-label="Home"
          className="h-full flex items-center justify-center"
        >
          <Home className={`w-6 h-6 ${view.name === 'home' ? 'stroke-[2.5]' : 'stroke-[1.75]'}`} />
        </button>
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          aria-label="Search"
          className="h-full flex items-center justify-center"
        >
          <Search className={`w-6 h-6 ${searchOpen ? 'stroke-[2.5]' : 'stroke-[1.75]'}`} />
        </button>
        <button
          type="button"
          onClick={() => requireAuthThen(() => setCreateMode('post'))}
          aria-label="Create post"
          className="h-full flex items-center justify-center"
        >
          <PlusSquare className="w-6 h-6 stroke-[1.75]" />
        </button>
        <button
          type="button"
          onClick={openReels}
          aria-label="Reels"
          className="h-full flex items-center justify-center"
        >
          <Clapperboard className={`w-6 h-6 ${view.name === 'reels' ? 'stroke-[2.5]' : 'stroke-[1.75]'}`} />
        </button>
        <button
          type="button"
          onClick={() => (user ? openProfile(user.handle) : setAuthModal('signin'))}
          aria-label="Profile"
          className="h-full flex items-center justify-center"
        >
          {user ? (
            <IgAvatar
              name={user.name}
              handle={user.handle}
              initials={user.initials}
              avatarColor={user.avatarColor}
              avatarUrl={user.avatarUrl}
              size="xs"
            />
          ) : (
            <User className="w-6 h-6 stroke-[1.75]" />
          )}
        </button>
      </nav>

      {/* Slide-out Search Drawer */}
      {searchOpen && (
        <SearchDrawer
          onClose={() => setSearchOpen(false)}
          onOpenProfile={openProfile}
          onOpenHashtag={(tag) => openExplore('all', tag)}
          onOpenPost={openPostDetail}
        />
      )}

      {/* Slide-out Notifications Drawer */}
      {notifOpen && (
        <NotificationsDrawer
          notifications={notifications}
          onClose={() => setNotifOpen(false)}
          onMarkAllRead={handleMarkAllNotifsRead}
          onOpenPost={openPostDetail}
          onOpenProfile={openProfile}
        />
      )}

      {/* Story Viewer */}
      {activeStoryAuthorId && stories.length > 0 && (
        <StoryViewer
          groups={stories}
          initialAuthorId={activeStoryAuthorId}
          currentUserId={user?.id ?? null}
          onClose={() => setActiveStoryAuthorId(null)}
          onMarkSeen={handleMarkStorySeen}
          onToggleLike={handleToggleStoryLike}
          onSendReply={handleReplyStory}
          onOpenProfile={openProfile}
        />
      )}

      {/* Post Detail Modal */}
      {activePostDetail && (
        <PostDetailModal
          post={activePostDetail}
          currentUserId={user?.id ?? null}
          collections={collections}
          onClose={() => setActivePostDetail(null)}
          onToggleLike={handleToggleLike}
          onToggleSave={handleToggleSave}
          onToggleFollow={handleToggleFollow}
          onAddComment={handleAddComment}
          onToggleCommentLike={handleToggleCommentLike}
          onDeleteComment={handleDeleteComment}
          onDeletePost={handleDeletePost}
          onShare={(p) => requireAuthThen(() => setSharePost(p))}
          onOpenProfile={openProfile}
          onHashtagClick={(tag) => openExplore('all', tag)}
        />
      )}

      {/* Create Post / Story Modal */}
      {createMode && (
        <CreateModal
          initialMode={createMode}
          onClose={() => setCreateMode(null)}
          onCreatePost={handleCreatePost}
          onCreateStory={handleCreateStory}
        />
      )}

      {/* Share to DM Modal */}
      {sharePost && (
        <ShareModal
          post={sharePost}
          recipients={suggestions.filter((s) => s.id !== user?.id)}
          onClose={() => setSharePost(null)}
          onSendToUser={handleShareToUser}
        />
      )}

      {/* Auth Modal */}
      {authModal && (
        <AuthModal
          initialMode={authModal}
          onClose={() => {
            setAuthModal(null);
            setPendingAction(null);
          }}
          onSuccess={(payload) => {
            rpc.setToken(payload.token);
            setUser(payload.user);
            setCollections(payload.collections);
            setConversations(payload.conversations);
            setNotifications(payload.notifications);
            setStories(payload.stories);
            setTheme(payload.user.theme);
            setAuthModal(null);
            showToast(`Signed in as @${payload.user.handle}`);
            // Refresh feed & suggestions so follow/like/save states match user
            loadFeed(feedTab);
            rpc.call<BootstrapPayload>('app.bootstrap').then((data) => {
              setSuggestions(data.suggestions);
              setExploreItems(data.feed.items);
            }).catch(() => {});
            if (pendingAction) {
              const fn = pendingAction;
              setPendingAction(null);
              fn();
            }
          }}
        />
      )}

      {/* Quiet Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[60] px-4 py-2 rounded-full bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 text-xs font-medium shadow-xl pointer-events-none"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
