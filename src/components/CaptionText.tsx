import { parseCaptionTokens } from '../lib/format';

interface CaptionTextProps {
  text: string;
  onHashtagClick?: (tag: string) => void;
  onMentionClick?: (handle: string) => void;
}

export function CaptionText({ text, onHashtagClick, onMentionClick }: CaptionTextProps) {
  const tokens = parseCaptionTokens(text);
  return (
    <span className="break-words">
      {tokens.map((tok, i) => {
        if (tok.type === 'hashtag') {
          const clean = tok.value.slice(1).toLowerCase();
          return (
            <button
              key={i}
              type="button"
              onClick={() => onHashtagClick?.(clean)}
              className="text-[#00376B] dark:text-[#E0F1FF] hover:underline focus-visible:outline-none focus-visible:underline"
            >
              {tok.value}
            </button>
          );
        }
        if (tok.type === 'mention') {
          const handle = tok.value.slice(1);
          return (
            <button
              key={i}
              type="button"
              onClick={() => onMentionClick?.(handle)}
              className="text-[#00376B] dark:text-[#E0F1FF] hover:underline focus-visible:outline-none focus-visible:underline"
            >
              {tok.value}
            </button>
          );
        }
        return <span key={i}>{tok.value}</span>;
      })}
    </span>
  );
}
