import type { FilterKey } from '../../shared/types';

export interface CaptionToken {
  type: 'text' | 'hashtag' | 'mention';
  value: string;
}

export const FILTER_PRESETS: Array<{ key: FilterKey; label: string; cssFilter: string }> = [
  { key: 'original', label: 'Original', cssFilter: 'none' },
  { key: 'clarendon', label: 'Clarendon', cssFilter: 'contrast(1.18) saturate(1.25)' },
  { key: 'gingham', label: 'Gingham', cssFilter: 'brightness(1.06) contrast(0.92) sepia(0.12)' },
  { key: 'moon', label: 'Moon', cssFilter: 'grayscale(1) contrast(1.15) brightness(1.05)' },
  { key: 'lark', label: 'Lark', cssFilter: 'brightness(1.08) contrast(0.95) saturate(1.12)' },
  { key: 'warm', label: 'Warm', cssFilter: 'sepia(0.22) saturate(1.18) contrast(1.05)' },
];

export function getFilterCss(key?: FilterKey | string): string {
  const found = FILTER_PRESETS.find((f) => f.key === key);
  return found ? found.cssFilter : 'none';
}

export const STUDIO_GALLERY = [
  { label: 'Amalfi Dusk', url: '/src/assets/images/ig_coastal_sunset_1798115397145.jpg', category: 'travel' },
  { label: 'Latte & Stone', url: '/src/assets/images/ig_espresso_cafe_1798115396606.jpg', category: 'food' },
  { label: 'Yanaka Rain', url: '/src/assets/images/ig_tokyo_neon_rain_1798115398502.jpg', category: 'street' },
  { label: 'Courtyard', url: '/src/assets/images/ig_minimal_architecture_1798115398284.jpg', category: 'architecture' },
  { label: 'Seceda Ridge', url: '/src/assets/images/ig_alpine_trail_1798115398200.jpg', category: 'travel' },
  { label: 'Kiln Shelf', url: '/src/assets/images/ig_artisan_ceramics_1798115398204.jpg', category: 'minimal' },
  { label: 'Reading Desk', url: '/src/assets/images/story_quiet_reading_1798113793157.jpg', category: 'film' },
  { label: 'Letterpress', url: '/src/assets/images/story_typography_craft_1798113793727.jpg', category: 'film' },
  { label: 'Atrium Light', url: '/src/assets/images/story_local_first_1798113794547.jpg', category: 'architecture' },
];

export function formatCompactNumber(num: number): string {
  const safe = Number.isFinite(num) ? Math.max(0, num) : 0;
  if (safe >= 1_000_000) return `${(safe / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (safe >= 10_000) return `${(safe / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return safe.toLocaleString('en-US');
}

export function formatRelativeTime(iso: string | null | undefined, nowMs: number = Date.now()): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - date.getTime()) / 1000));
  if (diffSec < 60) return 'now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;
  const diffWk = Math.floor(diffDay / 7);
  if (diffWk < 52) return `${diffWk}w`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function parseCaptionTokens(caption: string): CaptionToken[] {
  if (!caption) return [];
  const regex = /(#[a-zA-Z0-9_]+|@[a-zA-Z0-9_.]+)/g;
  const tokens: CaptionToken[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(caption)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: caption.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('#')) {
      tokens.push({ type: 'hashtag', value: raw });
    } else {
      tokens.push({ type: 'mention', value: raw });
    }
    lastIndex = match.index + raw.length;
  }

  if (lastIndex < caption.length) {
    tokens.push({ type: 'text', value: caption.slice(lastIndex) });
  }
  return tokens;
}

export function extractHashtags(caption: string): string[] {
  const matches = caption.match(/#([a-zA-Z0-9_]{1,40})/g) ?? [];
  return [...new Set(matches.map((m) => m.slice(1).toLowerCase()))];
}

export function clampCarouselIndex(index: number, total: number): number {
  if (total <= 0) return 0;
  if (index < 0) return 0;
  if (index >= total) return total - 1;
  return index;
}

export function getSafeMediaUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/api/uploads/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return trimmed;
  } catch {
    return null;
  }
  return null;
}

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}
