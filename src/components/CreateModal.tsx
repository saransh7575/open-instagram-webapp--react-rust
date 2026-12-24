import { Check, ImagePlus, Layers, Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
import type { AspectKey, FilterKey, PostMedia } from '../../shared/types';
import { FILTER_PRESETS, getFilterCss, STUDIO_GALLERY } from '../lib/format';
import { rpc } from '../lib/rpc';
import { SafeImage } from './SafeImage';

interface CreateModalProps {
  initialMode?: 'post' | 'story';
  onClose: () => void;
  onCreatePost: (input: {
    media: PostMedia[];
    caption: string;
    location: string;
    category: string;
    isReel: boolean;
  }) => Promise<void>;
  onCreateStory: (input: {
    mediaUrl: string;
    filter: FilterKey;
    caption: string;
  }) => Promise<void>;
}

const CATEGORIES = [
  { slug: 'travel', label: 'Travel' },
  { slug: 'street', label: 'Street' },
  { slug: 'architecture', label: 'Architecture' },
  { slug: 'food', label: 'Food & Cafe' },
  { slug: 'minimal', label: 'Minimal' },
  { slug: 'film', label: 'Film' },
];

export function CreateModal({
  initialMode = 'post',
  onClose,
  onCreatePost,
  onCreateStory,
}: CreateModalProps) {
  const [mode, setMode] = useState<'post' | 'story'>(initialMode);
  const [selectedUrls, setSelectedUrls] = useState<string[]>([STUDIO_GALLERY[0].url]);
  const [filter, setFilter] = useState<FilterKey>('original');
  const [aspect, setAspect] = useState<AspectKey>('4:5');
  const [caption, setCaption] = useState('');
  const [location, setLocation] = useState('');
  const [category, setCategory] = useState('travel');
  const [isReel, setIsReel] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const toggleUrl = (url: string) => {
    setError(null);
    if (mode === 'story') {
      setSelectedUrls([url]);
      return;
    }
    setSelectedUrls((prev) => {
      if (prev.includes(url)) {
        return prev.length > 1 ? prev.filter((u) => u !== url) : prev;
      }
      if (prev.length >= 6) return prev;
      return [...prev, url];
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Choose a JPEG, PNG, or WebP photo.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Photo must be under 5 MB.');
      return;
    }
    setUploading(true);
    try {
      const url = await rpc.uploadPhoto(file);
      if (mode === 'story') {
        setSelectedUrls([url]);
      } else {
        setSelectedUrls((prev) => [...prev.slice(0, 5), url]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload photo.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedUrls.length === 0) {
      setError('Select at least one photo.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      if (mode === 'story') {
        await onCreateStory({
          mediaUrl: selectedUrls[0],
          filter,
          caption: caption.trim(),
        });
      } else {
        await onCreatePost({
          media: selectedUrls.map((url) => ({
            url,
            filter,
            aspect,
            alt: caption.trim().slice(0, 80) || 'OpenInstagram photo',
          })),
          caption: caption.trim(),
          location: location.trim(),
          category,
          isReel,
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const previewUrl = selectedUrls[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'story' ? 'Create new story' : 'Create new post'}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 md:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[920px] max-h-[92vh] bg-[var(--bg-app)] rounded-2xl overflow-hidden flex flex-col shadow-2xl border border-[var(--border-hairline)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-[var(--border-hairline)] shrink-0">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-subtle)]">
            <button
              type="button"
              onClick={() => {
                setMode('post');
                setError(null);
              }}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'post'
                  ? 'bg-[var(--bg-app)] text-[var(--ink-primary)] shadow-sm'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              New post
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('story');
                setSelectedUrls((prev) => (prev.length ? [prev[0]] : [STUDIO_GALLERY[0].url]));
                setError(null);
              }}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'story'
                  ? 'bg-[var(--bg-app)] text-[var(--ink-primary)] shadow-sm'
                  : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              24h Story
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close create dialog"
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--bg-subtle)] text-[var(--ink-primary)]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_360px] min-h-0 flex-1 overflow-y-auto md:overflow-hidden">
          {/* Preview pane */}
          <div className="bg-neutral-950 flex flex-col items-center justify-center p-4 min-h-[260px] md:min-h-[460px]">
            <div
              className={`relative w-full max-w-[360px] overflow-hidden rounded-lg bg-neutral-900 ${
                mode === 'story'
                  ? 'aspect-[9/16] max-h-[420px]'
                  : aspect === '1:1'
                    ? 'aspect-square'
                    : aspect === '16:9'
                      ? 'aspect-video'
                      : 'aspect-[4/5] max-h-[420px]'
              }`}
            >
              {previewUrl && (
                <SafeImage
                  src={previewUrl}
                  alt="Post preview"
                  filter={filter}
                  loading="eager"
                />
              )}
              {selectedUrls.length > 1 && mode === 'post' && (
                <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-black/70 text-white text-xs font-medium flex items-center gap-1">
                  <Layers className="w-3.5 h-3.5" />
                  {selectedUrls.length} slides
                </span>
              )}
              {mode === 'story' && caption.trim() && (
                <div className="absolute inset-x-4 bottom-8 text-center text-white text-sm font-medium drop-shadow">
                  {caption}
                </div>
              )}
            </div>

            {mode === 'post' && (
              <div className="flex items-center gap-2 mt-4">
                {(['4:5', '1:1', '16:9'] as AspectKey[]).map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => setAspect(a)}
                    className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                      aspect === a
                        ? 'bg-white text-black'
                        : 'bg-white/10 text-white/80 hover:bg-white/20'
                    }`}
                  >
                    {a}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right controls pane */}
          <div className="flex flex-col min-h-0 overflow-y-auto p-4 space-y-4 border-t md:border-t-0 md:border-l border-[var(--border-hairline)]">
            {/* Upload or choose studio photo */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-[var(--ink-secondary)]">
                  {mode === 'story' ? 'Choose photo' : 'Photos (select up to 6 for carousel)'}
                </label>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  className="text-xs font-semibold text-[#0095F6] hover:text-[#1877F2] flex items-center gap-1"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {uploading ? 'Uploading...' : 'Upload'}
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {STUDIO_GALLERY.map((item) => {
                  const selectedIdx = selectedUrls.indexOf(item.url);
                  const isSelected = selectedIdx !== -1;
                  return (
                    <button
                      key={item.url}
                      type="button"
                      onClick={() => toggleUrl(item.url)}
                      className={`relative aspect-square rounded-md overflow-hidden border-2 transition-colors ${
                        isSelected ? 'border-[#0095F6]' : 'border-transparent'
                      }`}
                      aria-label={`Select ${item.label}`}
                    >
                      <SafeImage src={item.url} alt={item.label} className="w-full h-full object-cover" />
                      {isSelected && (
                        <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-[#0095F6] text-white text-[11px] font-bold flex items-center justify-center">
                          {mode === 'post' && selectedUrls.length > 1 ? selectedIdx + 1 : <Check className="w-3 h-3" />}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Filters */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[var(--ink-secondary)]">Filter</div>
              <div className="grid grid-cols-3 gap-2">
                {FILTER_PRESETS.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setFilter(f.key)}
                    className={`flex flex-col items-center gap-1 p-1 rounded-lg border transition-colors ${
                      filter === f.key
                        ? 'border-[#0095F6] bg-[#0095F6]/5'
                        : 'border-transparent hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <span className="w-full aspect-square rounded overflow-hidden block bg-neutral-200 dark:bg-neutral-800">
                      <img
                        src={previewUrl || STUDIO_GALLERY[0].url}
                        alt={f.label}
                        className="w-full h-full object-cover"
                        style={{ filter: getFilterCss(f.key) }}
                      />
                    </span>
                    <span className="text-[11px] font-medium text-[var(--ink-primary)]">{f.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Caption */}
            <div className="space-y-1.5">
              <label htmlFor="create-caption" className="text-xs font-semibold text-[var(--ink-secondary)]">
                {mode === 'story' ? 'Story overlay caption' : 'Caption (supports #hashtags & @mentions)'}
              </label>
              <textarea
                id="create-caption"
                rows={3}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder={
                  mode === 'story'
                    ? 'Add a short note to your story...'
                    : 'Write a caption... #travel #film'
                }
                className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-secondary)] focus:outline-none focus:border-[#0095F6] resize-none"
              />
            </div>

            {mode === 'post' && (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label htmlFor="create-location" className="text-xs font-semibold text-[var(--ink-secondary)]">
                      Location
                    </label>
                    <input
                      id="create-location"
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="Kyoto, Japan"
                      className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 text-sm focus:outline-none focus:border-[#0095F6]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="create-category" className="text-xs font-semibold text-[var(--ink-secondary)]">
                      Category
                    </label>
                    <select
                      id="create-category"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2 text-sm focus:outline-none focus:border-[#0095F6]"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c.slug} value={c.slug}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <label className="flex items-center justify-between text-sm text-[var(--ink-primary)] cursor-pointer pt-1">
                  <span>Also feature in Reels</span>
                  <input
                    type="checkbox"
                    checked={isReel}
                    onChange={(e) => setIsReel(e.target.checked)}
                    className="w-4 h-4 accent-[#0095F6]"
                  />
                </label>
              </>
            )}

            {error && <p className="text-xs text-[#FF3040] font-medium">{error}</p>}

            <button
              type="submit"
              disabled={submitting || uploading}
              className="w-full h-10 rounded-lg bg-[#0095F6] hover:bg-[#1877F2] disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <ImagePlus className="w-4 h-4" />
              {submitting ? 'Publishing...' : mode === 'story' ? 'Share to story' : 'Share'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
