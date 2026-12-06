import React, { useEffect, useMemo, useState } from 'react';
import { computePostTextPreview } from '@/lib/postTextCollapse';

export interface ExpandablePostTextProps {
  text: string;
  /** Unique item identifier so expansion state resets cleanly if the row is reused for another item. */
  itemKey?: string;
  maxChars?: number;
  maxLines?: number;
  className?: string;
  buttonClassName?: string;
  seeMoreLabel?: string;
  seeLessLabel?: string;
  /** Optional custom text renderer (e.g. RichContent for clickable links and hashtags). */
  renderText?: (visibleText: string) => React.ReactNode;
}

/**
 * Facebook-style expandable text component with isolated per-post state.
 * Preserves whitespace/paragraphs/emojis and omits toggle controls for short text.
 */
export const ExpandablePostText: React.FC<ExpandablePostTextProps> = ({
  text,
  itemKey,
  maxChars = 260,
  maxLines = 4,
  className = 'text-[14px] whitespace-pre-wrap break-words leading-snug',
  buttonClassName = 'mt-1 inline-flex items-center text-[13px] font-bold text-orange-600 dark:text-orange-400 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 rounded-sm cursor-pointer',
  seeMoreLabel = 'See more',
  seeLessLabel = 'See less',
  renderText,
}) => {
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setExpanded(false);
  }, [itemKey]);

  const preview = useMemo(
    () => computePostTextPreview(text, { maxChars, maxLines }),
    [text, maxChars, maxLines],
  );

  if (!text) return null;

  const visibleText = preview.isLong && !expanded ? preview.previewText : preview.fullText;

  return (
    <div>
      <p className={className}>
        {renderText ? renderText(visibleText) : visibleText}
      </p>
      {preview.isLong && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={(e) => {
            e.stopPropagation();
            setExpanded((prev) => !prev);
          }}
          className={buttonClassName}
        >
          {expanded ? seeLessLabel : seeMoreLabel}
        </button>
      )}
    </div>
  );
};

export default ExpandablePostText;
