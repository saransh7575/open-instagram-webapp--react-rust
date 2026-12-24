import { Bookmark, Grid3X3, Heart, Link2, MessageCircle, Plus, Tag, X } from 'lucide-react';
import { useState } from 'react';
import type { Collection, PostSummary, UserSession, UserSummary } from '../../shared/types';
import { formatCompactNumber } from '../lib/format';
import { IgAvatar, VerifiedBadge } from './IgAvatar';
import { SafeImage } from './SafeImage';

interface ProfileViewProps {
  profile: UserSummary;
  posts: PostSummary[];
  savedPosts: PostSummary[];
  collections: Collection[];
  currentUser: UserSession | null;
  onToggleFollow: (userId: string) => void;
  onMessageUser: (userId: string) => void;
  onOpenPost: (postId: string) => void;
  onOpenStory: (authorId: string) => void;
  onEditProfile: (input: { name: string; bio: string; website: string }) => Promise<void>;
  onCreateCollection: (name: string) => Promise<void>;
  onOpenCreate: () => void;
}

export function ProfileView({
  profile,
  posts,
  savedPosts,
  collections,
  currentUser,
  onToggleFollow,
  onMessageUser,
  onOpenPost,
  onOpenStory,
  onEditProfile,
  onCreateCollection,
  onOpenCreate,
}: ProfileViewProps) {
  const isMe = currentUser?.id === profile.id;
  const [tab, setTab] = useState<'posts' | 'saved' | 'tagged'>('posts');
  const [activeCollectionId, setActiveCollectionId] = useState<string>('all');
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(profile.name);
  const [editBio, setEditBio] = useState(profile.bio);
  const [editWebsite, setEditWebsite] = useState(profile.website || '');
  const [newColName, setNewColName] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const visibleSaved =
    activeCollectionId === 'all'
      ? savedPosts
      : (() => {
          const col = collections.find((c) => c.id === activeCollectionId);
          return col ? savedPosts.filter((p) => col.postIds.includes(p.id)) : savedPosts;
        })();

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await onEditProfile({ name: editName, bio: editBio, website: editWebsite });
      setEditing(false);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCreateCol = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newColName.trim();
    if (!trimmed) return;
    await onCreateCollection(trimmed);
    setNewColName('');
  };

  const gridPosts = tab === 'posts' ? posts : tab === 'saved' ? visibleSaved : [];

  return (
    <div className="w-full max-w-[935px] mx-auto px-4 md:px-6 py-6 md:py-9">
      {/* Header */}
      <header className="flex flex-col sm:flex-row items-start sm:items-center gap-6 sm:gap-12 pb-8 border-b border-[var(--border-hairline)]">
        <div className="shrink-0 sm:px-6">
          <IgAvatar
            name={profile.name}
            handle={profile.handle}
            initials={profile.initials}
            avatarColor={profile.avatarColor}
            avatarUrl={profile.avatarUrl}
            size="xl"
            hasActiveStory={profile.hasActiveStory}
            hasUnseenStory={profile.hasUnseenStory}
            onClick={profile.hasActiveStory ? () => onOpenStory(profile.id) : undefined}
          />
        </div>

        <div className="flex-1 min-w-0 space-y-4 w-full">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
              {profile.handle}
              {profile.verified && <VerifiedBadge className="w-4 h-4" />}
            </h1>

            {isMe ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditName(profile.name);
                    setEditBio(profile.bio);
                    setEditWebsite(profile.website || '');
                    setEditing(true);
                  }}
                  className="px-4 py-1.5 rounded-lg bg-[var(--bg-subtle)] hover:opacity-85 text-sm font-semibold text-[var(--ink-primary)] whitespace-nowrap"
                >
                  Edit profile
                </button>
                <button
                  type="button"
                  onClick={onOpenCreate}
                  className="px-4 py-1.5 rounded-lg bg-[var(--bg-subtle)] hover:opacity-85 text-sm font-semibold text-[var(--ink-primary)] whitespace-nowrap"
                >
                  New post
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onToggleFollow(profile.id)}
                  className={`px-5 py-1.5 rounded-lg text-sm font-semibold whitespace-nowrap transition-colors ${
                    profile.isFollowing
                      ? 'bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:opacity-85'
                      : 'bg-[#0095F6] text-white hover:bg-[#1877F2]'
                  }`}
                >
                  {profile.isFollowing ? 'Following' : 'Follow'}
                </button>
                <button
                  type="button"
                  onClick={() => onMessageUser(profile.id)}
                  className="px-4 py-1.5 rounded-lg bg-[var(--bg-subtle)] hover:opacity-85 text-sm font-semibold text-[var(--ink-primary)] whitespace-nowrap"
                >
                  Message
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-7 text-sm md:text-[15px] tabular-nums">
            <span>
              <strong className="font-semibold">{posts.length}</strong>{' '}
              <span className="text-[var(--ink-secondary)]">posts</span>
            </span>
            <span>
              <strong className="font-semibold">{formatCompactNumber(profile.followersCount)}</strong>{' '}
              <span className="text-[var(--ink-secondary)]">followers</span>
            </span>
            <span>
              <strong className="font-semibold">{formatCompactNumber(profile.followingCount)}</strong>{' '}
              <span className="text-[var(--ink-secondary)]">following</span>
            </span>
          </div>

          <div className="space-y-1 text-sm">
            <div className="font-semibold text-[var(--ink-primary)]">{profile.name}</div>
            {profile.bio && (
              <p className="text-[var(--ink-primary)] whitespace-pre-line max-w-md leading-relaxed">
                {profile.bio}
              </p>
            )}
            {profile.website && (
              <div className="flex items-center gap-1.5 text-[#00376B] dark:text-[#E0F1FF] font-medium">
                <Link2 className="w-3.5 h-3.5" />
                <span>{profile.website}</span>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Tabs */}
      <nav aria-label="Profile tabs" className="flex items-center justify-center gap-10 border-b border-[var(--border-hairline)]">
        <button
          type="button"
          onClick={() => setTab('posts')}
          className={`flex items-center gap-1.5 py-3.5 text-xs font-semibold tracking-wider border-t -mt-px transition-colors ${
            tab === 'posts'
              ? 'border-[var(--ink-primary)] text-[var(--ink-primary)]'
              : 'border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
          }`}
        >
          <Grid3X3 className="w-3.5 h-3.5" />
          Posts
        </button>
        {isMe && (
          <button
            type="button"
            onClick={() => setTab('saved')}
            className={`flex items-center gap-1.5 py-3.5 text-xs font-semibold tracking-wider border-t -mt-px transition-colors ${
              tab === 'saved'
                ? 'border-[var(--ink-primary)] text-[var(--ink-primary)]'
                : 'border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            Saved
          </button>
        )}
        <button
          type="button"
          onClick={() => setTab('tagged')}
          className={`flex items-center gap-1.5 py-3.5 text-xs font-semibold tracking-wider border-t -mt-px transition-colors ${
            tab === 'tagged'
              ? 'border-[var(--ink-primary)] text-[var(--ink-primary)]'
              : 'border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
          }`}
        >
          <Tag className="w-3.5 h-3.5" />
          Tagged
        </button>
      </nav>

      {/* Collections filter when viewing Saved */}
      {isMe && tab === 'saved' && (
        <div className="py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveCollectionId('all')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                activeCollectionId === 'all'
                  ? 'bg-[var(--ink-primary)] text-[var(--bg-app)]'
                  : 'bg-[var(--bg-subtle)] text-[var(--ink-primary)]'
              }`}
            >
              All saved ({savedPosts.length})
            </button>
            {collections
              .filter((c) => !c.isDefault)
              .map((col) => (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => setActiveCollectionId(col.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                    activeCollectionId === col.id
                      ? 'bg-[var(--ink-primary)] text-[var(--bg-app)]'
                      : 'bg-[var(--bg-subtle)] text-[var(--ink-primary)]'
                  }`}
                >
                  {col.name} ({col.postsCount})
                </button>
              ))}
          </div>

          <form onSubmit={handleCreateCol} className="flex items-center gap-1.5">
            <input
              type="text"
              value={newColName}
              onChange={(e) => setNewColName(e.target.value)}
              placeholder="New collection..."
              aria-label="New collection name"
              className="h-8 w-40 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 text-xs focus:outline-none focus:border-[#0095F6]"
            />
            <button
              type="submit"
              disabled={!newColName.trim()}
              aria-label="Create collection"
              className="h-8 px-2.5 rounded-lg bg-[#0095F6] text-white text-xs font-semibold flex items-center gap-1 disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </form>
        </div>
      )}

      {/* Grid */}
      {gridPosts.length === 0 ? (
        <div className="py-20 text-center space-y-2 text-sm text-[var(--ink-secondary)]">
          <p>
            {tab === 'saved'
              ? 'Save photos you want to revisit. Only you can see what you save.'
              : tab === 'tagged'
                ? 'Photos you are tagged in will appear here.'
                : 'No posts yet.'}
          </p>
          {isMe && tab === 'posts' && (
            <button
              type="button"
              onClick={onOpenCreate}
              className="text-[#0095F6] font-semibold hover:underline"
            >
              Share your first photo
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-1 md:gap-2 mt-4">
          {gridPosts.map((post) => (
            <button
              key={post.id}
              type="button"
              onClick={() => onOpenPost(post.id)}
              aria-label={`Open post ${post.caption.slice(0, 30)}`}
              className="group relative aspect-square bg-neutral-100 dark:bg-neutral-900 overflow-hidden"
            >
              <SafeImage
                src={post.media[0]?.url}
                alt={post.media[0]?.alt || post.caption}
                filter={post.media[0]?.filter}
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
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
          ))}
        </div>
      )}

      {/* Edit Profile modal */}
      {editing && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit profile"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setEditing(false)}
        >
          <form
            onSubmit={handleSaveProfile}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-[var(--bg-app)] border border-[var(--border-hairline)] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Edit profile</h2>
              <button
                type="button"
                onClick={() => setEditing(false)}
                aria-label="Close edit profile"
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--bg-subtle)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-1">
              <label htmlFor="edit-name" className="text-xs font-semibold text-[var(--ink-secondary)]">
                Name
              </label>
              <input
                id="edit-name"
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 text-sm focus:outline-none focus:border-[#0095F6]"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="edit-bio" className="text-xs font-semibold text-[var(--ink-secondary)]">
                Bio
              </label>
              <textarea
                id="edit-bio"
                rows={3}
                value={editBio}
                onChange={(e) => setEditBio(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 text-sm focus:outline-none focus:border-[#0095F6] resize-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="edit-website" className="text-xs font-semibold text-[var(--ink-secondary)]">
                Website
              </label>
              <input
                id="edit-website"
                type="text"
                value={editWebsite}
                onChange={(e) => setEditWebsite(e.target.value)}
                placeholder="example.com"
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 text-sm focus:outline-none focus:border-[#0095F6]"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-4 py-2 rounded-lg text-sm font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProfile}
                className="px-5 py-2 rounded-lg bg-[#0095F6] hover:bg-[#1877F2] text-white text-sm font-semibold disabled:opacity-50"
              >
                {savingProfile ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
