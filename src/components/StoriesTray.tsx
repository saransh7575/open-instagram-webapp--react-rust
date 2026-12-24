import { Plus } from 'lucide-react';
import type { StoryRingGroup, UserSession } from '../../shared/types';
import { IgAvatar } from './IgAvatar';

interface StoriesTrayProps {
  user: UserSession | null;
  stories: StoryRingGroup[];
  onOpenStory: (authorId: string) => void;
  onAddStory: () => void;
}

export function StoriesTray({ user, stories, onOpenStory, onAddStory }: StoriesTrayProps) {
  const myStory = user ? stories.find((g) => g.author.id === user.id) : undefined;
  const otherStories = user ? stories.filter((g) => g.author.id !== user.id) : stories;

  return (
    <section
      aria-label="Stories"
      className="flex items-center gap-4 overflow-x-auto no-scrollbar px-3 md:px-0 py-3 border-b border-[var(--border-hairline)] md:border-b-0"
    >
      {/* Current user's story slot */}
      <div className="flex flex-col items-center gap-1.5 shrink-0 w-[80px]">
        <div className="relative">
          {user ? (
            <IgAvatar
              name={user.name}
              handle={user.handle}
              initials={user.initials}
              avatarColor={user.avatarColor}
              avatarUrl={user.avatarUrl}
              size="lg"
              hasActiveStory={Boolean(myStory)}
              hasUnseenStory={Boolean(myStory?.hasUnseen)}
              onClick={() => (myStory ? onOpenStory(myStory.author.id) : onAddStory())}
              ariaLabel={myStory ? 'View your story' : 'Add to your story'}
            />
          ) : (
            <button
              type="button"
              onClick={onAddStory}
              aria-label="Add to your story"
              className="w-[66px] h-[66px] rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--ink-secondary)] hover:opacity-85 transition-opacity"
            >
              <span className="text-xs font-semibold">You</span>
            </button>
          )}
          {!myStory && (
            <button
              type="button"
              onClick={onAddStory}
              aria-label="Create story"
              className="absolute bottom-0 right-0 w-5 h-5 rounded-full bg-[#0095F6] text-white flex items-center justify-center ring-2 ring-white dark:ring-black hover:bg-[#1877F2] transition-colors"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>
          )}
        </div>
        <span className="text-[12px] text-[var(--ink-secondary)] truncate w-full text-center">
          Your story
        </span>
      </div>

      {otherStories.map((group) => (
        <div key={group.author.id} className="flex flex-col items-center gap-1.5 shrink-0 w-[80px]">
          <IgAvatar
            name={group.author.name}
            handle={group.author.handle}
            initials={group.author.initials}
            avatarColor={group.author.avatarColor}
            avatarUrl={group.author.avatarUrl}
            size="lg"
            hasActiveStory={true}
            hasUnseenStory={group.hasUnseen}
            onClick={() => onOpenStory(group.author.id)}
            ariaLabel={`Open ${group.author.handle}'s story`}
          />
          <span
            className={`text-[12px] truncate w-full text-center ${
              group.hasUnseen ? 'text-[var(--ink-primary)] font-medium' : 'text-[var(--ink-secondary)]'
            }`}
          >
            {group.author.handle}
          </span>
        </div>
      ))}
    </section>
  );
}
