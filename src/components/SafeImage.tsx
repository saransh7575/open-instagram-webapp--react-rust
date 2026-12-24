import { ImageOff } from 'lucide-react';
import { useState } from 'react';
import type { FilterKey } from '../../shared/types';
import { cn, getFilterCss, getSafeMediaUrl } from '../lib/format';

interface SafeImageProps {
  src: string | null | undefined;
  alt: string;
  filter?: FilterKey;
  className?: string;
  loading?: 'eager' | 'lazy';
}

export function SafeImage({ src, alt, filter = 'original', className, loading = 'lazy' }: SafeImageProps) {
  const [failed, setFailed] = useState(false);
  const safeSrc = getSafeMediaUrl(src);

  if (!safeSrc || failed) {
    return (
      <div
        className={cn(
          'w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-neutral-100 to-neutral-200 dark:from-neutral-900 dark:to-neutral-800 text-neutral-500 dark:text-neutral-400 p-4 text-center',
          className
        )}
        role="img"
        aria-label={alt}
      >
        <ImageOff className="w-6 h-6 opacity-60" />
        <span className="text-xs max-w-[200px] truncate">{alt || 'Photo unavailable'}</span>
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={alt}
      loading={loading}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={cn('w-full h-full object-cover select-none', className)}
      style={{ filter: getFilterCss(filter) }}
    />
  );
}
