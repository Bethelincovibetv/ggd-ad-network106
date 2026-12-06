export interface PostTextPreviewOptions {
  /** Maximum grapheme/character count shown before collapsing. Default 260. */
  maxChars?: number;
  /** Maximum explicit newline lines shown before collapsing. Default 4. */
  maxLines?: number;
}

export interface PostTextPreviewResult {
  isLong: boolean;
  previewText: string;
  fullText: string;
  totalLength: number;
  totalLines: number;
}

function splitGraphemes(input: string): string[] {
  if (!input) return [];
  const IntlAny = Intl as unknown as {
    Segmenter?: new (
      locale?: string,
      options?: { granularity: 'grapheme' | 'word' | 'sentence' },
    ) => { segment: (s: string) => Iterable<{ segment: string }> };
  };
  if (typeof Intl !== 'undefined' && typeof IntlAny.Segmenter === 'function') {
    const segmenter = new IntlAny.Segmenter(undefined, { granularity: 'grapheme' });
    return Array.from(segmenter.segment(input), (item) => item.segment);
  }
  return Array.from(input);
}

/**
 * Computes a Facebook-style preview of a post's text content while preserving
 * paragraph breaks, spacing, and multi-codepoint emojis/surrogate pairs.
 */
export function computePostTextPreview(
  rawText: string | null | undefined,
  options: PostTextPreviewOptions = {},
): PostTextPreviewResult {
  const fullText = typeof rawText === 'string' ? rawText : '';
  const maxChars = Math.max(40, options.maxChars ?? 260);
  const maxLines = Math.max(1, options.maxLines ?? 4);

  if (!fullText) {
    return {
      isLong: false,
      previewText: '',
      fullText: '',
      totalLength: 0,
      totalLines: 0,
    };
  }

  const lines = fullText.split(/\r?\n/);
  const graphemes = splitGraphemes(fullText);
  const exceedsLines = lines.length > maxLines;
  const exceedsChars = graphemes.length > maxChars;

  if (!exceedsLines && !exceedsChars) {
    return {
      isLong: false,
      previewText: fullText,
      fullText,
      totalLength: graphemes.length,
      totalLines: lines.length,
    };
  }

  // First respect line cap while keeping exact paragraph breaks among kept lines.
  let candidate = exceedsLines ? lines.slice(0, maxLines).join('\n') : fullText;
  let candidateGraphemes = splitGraphemes(candidate);

  if (candidateGraphemes.length > maxChars) {
    let sliceEnd = maxChars;
    const minWordBoundaryIndex = Math.floor(maxChars * 0.65);

    // Avoid cutting a word mid-token when a clean whitespace break is nearby.
    for (let i = maxChars; i >= minWordBoundaryIndex; i--) {
      const g = candidateGraphemes[i];
      if (g === ' ' || g === '\n' || g === '\t') {
        sliceEnd = i;
        break;
      }
    }

    candidateGraphemes = candidateGraphemes.slice(0, sliceEnd);
    candidate = candidateGraphemes.join('');
  }

  const trimmedPreview = candidate.replace(/[ \t\n\r]+$/g, '');
  const previewText = `${trimmedPreview}…`;

  return {
    isLong: true,
    previewText,
    fullText,
    totalLength: graphemes.length,
    totalLines: lines.length,
  };
}
