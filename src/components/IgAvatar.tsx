import { BadgeCheck } from 'lucide-react';
import { useState } from 'react';
import { cn, getSafeMediaUrl } from '../lib/format';

interface IgAvatarProps {
  name: string;
  handle: string;
  initials: string;
  avatarColor: string;
  avatarUrl?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  hasActiveStory?: boolean;
  hasUnseenStory?: boolean;
  onClick?: () => void;
  className?: string;
  ariaLabel?: string;
}

const SIZE_CLASSES: Record<NonNullable<IgAvatarProps['size']>, { outer: string; inner: string; text: string; pad: string }> = {
  xs: { outer: 'w-7 h-7', inner: 'w-full h-full', text: 'text-[10px]', pad: 'p-[1.5px]' },
  sm: { outer: 'w-9 h-9', inner: 'w-full h-full', text: 'text-xs', pad: 'p-[2px]' },
  md: { outer: 'w-11 h-11', inner: 'w-full h-full', text: 'text-sm', pad: 'p-[2px]' },
  lg: { outer: 'w-[66px] h-[66px]', inner: 'w-full h-full', text: 'text-base', pad: 'p-[2.5px]' },
  xl: { outer: 'w-24 h-24 md:w-36 md:h-36', inner: 'w-full h-full', text: 'text-2xl md:text-3xl', pad: 'p-[3px]' },
};

export function IgAvatar({
  name,
  handle,
  initials,
  avatarColor,
  avatarUrl,
  size = 'sm',
  hasActiveStory = false,
  hasUnseenStory = false,
  onClick,
  className,
  ariaLabel,
}: IgAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const safeUrl = getSafeMediaUrl(avatarUrl);
  const dims = SIZE_CLASSES[size];

  const ringClass = hasUnseenStory
    ? 'story-ring-unseen'
    : hasActiveStory
      ? 'bg-neutral-300 dark:bg-neutral-700'
      : 'bg-transparent';

  const content = (
    <span
      className={cn(
        'relative inline-flex items-center justify-center rounded-full shrink-0 select-none',
        dims.outer,
        hasActiveStory ? dims.pad : '',
        ringClass,
        className
      )}
    >
      <span
        className={cn(
          'inline-flex items-center justify-center rounded-full overflow-hidden font-semibold text-white',
          dims.inner,
          hasActiveStory ? 'ring-2 ring-white dark:ring-black' : ''
        )}
        style={{ backgroundColor: safeUrl && !imgFailed ? 'transparent' : avatarColor }}
      >
        {safeUrl && !imgFailed ? (
          <img
            src={safeUrl}
            alt={name || handle}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <span className={dims.text}>{initials}</span>
        )}
      </span>
    </span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={ariaLabel || `View ${handle}'s ${hasActiveStory ? 'story' : 'profile'}`}
        className="inline-flex shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0095F6] transition-transform active:scale-95"
      >
        {content}
      </button>
    );
  }

  return content;
}

export function VerifiedBadge({ className }: { className?: string }) {
  return (
    <BadgeCheck
      className={cn('w-3.5 h-3.5 shrink-0 fill-[#0095F6] text-white dark:text-black inline-block', className)}
      aria-label="Verified"
    />
  );
}
