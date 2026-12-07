import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Globe,
  Lock,
  ShieldCheck,
  Terminal,
  WrapText,
} from 'lucide-react';
import {
  buildFallbackPreview,
  ChatLinkPreview,
  formatCompactUrl,
  isValidHttpUrl,
  parseChatMessageSegments,
} from '@/lib/linkPreview';
import { fetchChatLinkPreview } from '@/services/linkPreviewService';
import { copyTextToClipboard } from '@/lib/chatMessageActions';

interface StructuredChatMessageProps {
  text: string;
  isMine?: boolean;
  className?: string;
}

const CodeOrApiCard: React.FC<{
  content: string;
  language: string;
  isApiOrJson: boolean;
  isMine: boolean;
}> = ({ content, language, isApiOrJson, isMine }) => {
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [wrapLines, setWrapLines] = useState(true);

  const lines = useMemo(() => content.split('\n'), [content]);
  const isLong = lines.length > 6 || content.length > 320;
  const visibleContent =
    !isLong || expanded
      ? content
      : lines.slice(0, 6).join('\n') + (lines.length > 6 ? '\n…' : '');

  const handleCopy = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const ok = await copyTextToClipboard(content);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const label = isApiOrJson && language === 'code' ? 'API' : language.toUpperCase();

  return (
    <div
      data-no-slide="true"
      className={`w-full max-w-full min-w-0 rounded-xl border overflow-hidden text-left shadow-xs ${
        isMine
          ? 'bg-slate-950/75 border-white/25 text-slate-100'
          : 'bg-slate-950 text-slate-100 border-slate-800'
      }`}
    >
      <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-white/5 border-b border-white/10 text-[10px]">
        <div className="flex items-center gap-1.5 min-w-0">
          <Terminal className="h-3 w-3 text-amber-400 shrink-0" />
          <span className="font-black uppercase tracking-wider text-amber-300 truncate">
            {label}
          </span>
          <span className="text-slate-400 shrink-0">
            {lines.length} {lines.length === 1 ? 'line' : 'lines'}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setWrapLines((w) => !w);
            }}
            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold inline-flex items-center gap-1 transition-colors ${
              wrapLines
                ? 'bg-white/15 text-white'
                : 'text-slate-300 hover:bg-white/10'
            }`}
            title={wrapLines ? 'Switch to horizontal scroll' : 'Wrap long lines'}
          >
            <WrapText className="h-2.5 w-2.5" />
            <span className="hidden xs:inline">{wrapLines ? 'Wrapped' : 'Scroll'}</span>
          </button>

          {isLong && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setExpanded((prev) => !prev);
              }}
              className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-slate-200 hover:bg-white/10 inline-flex items-center gap-0.5"
            >
              {expanded ? (
                <>
                  Less <ChevronUp className="h-3 w-3" />
                </>
              ) : (
                <>
                  More <ChevronDown className="h-3 w-3" />
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleCopy}
            className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white font-semibold inline-flex items-center gap-1 transition-colors"
            aria-label="Copy code snippet"
          >
            {copied ? (
              <>
                <Check className="h-2.5 w-2.5 text-emerald-400" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-2.5 w-2.5" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      <pre
        className={`p-2.5 text-[11px] leading-relaxed font-mono m-0 max-w-full ${
          wrapLines
            ? 'whitespace-pre-wrap [overflow-wrap:anywhere] break-all overflow-x-hidden'
            : 'whitespace-pre overflow-x-auto'
        } ${expanded ? 'max-h-72 overflow-y-auto' : 'max-h-44 overflow-y-auto'}`}
      >
        <code>{visibleContent}</code>
      </pre>
    </div>
  );
};

const SocialLinkReviewCard: React.FC<{
  url: string;
  isMine: boolean;
}> = ({ url, isMine }) => {
  const initialPreview = useMemo(() => {
    const parsed = isValidHttpUrl(url);
    return parsed ? buildFallbackPreview(parsed) : null;
  }, [url]);

  const [preview, setPreview] = useState<ChatLinkPreview | null>(initialPreview);
  const [loading, setLoading] = useState<boolean>(true);
  const [imgFailed, setImgFailed] = useState<boolean>(false);
  const [faviconFailed, setFaviconFailed] = useState<boolean>(false);
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    setImgFailed(false);
    setFaviconFailed(false);
    setPreview(initialPreview);
    setLoading(true);

    fetchChatLinkPreview(url)
      .then((res) => {
        if (!active) return;
        if (res) setPreview(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [url, initialPreview]);

  if (!preview) return null;

  const compactDisplay = formatCompactUrl(preview.finalUrl || url, 38);
  const categoryLabel =
    preview.category === 'ggd'
      ? 'GGD'
      : preview.category === 'video'
      ? 'Video'
      : preview.category === 'docs'
      ? 'Docs'
      : preview.category === 'social'
      ? 'Social'
      : 'Link';

  const handleCopyUrl = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const ok = await copyTextToClipboard(preview.finalUrl || url);
    if (ok) {
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    }
  };

  return (
    <div
      data-no-slide="true"
      className={`w-full max-w-full min-w-0 rounded-xl border overflow-hidden text-left transition-colors shadow-xs ${
        isMine
          ? 'bg-black/25 border-white/25 text-white'
          : 'bg-background/95 border-border/80 text-foreground'
      }`}
    >
      {/* OpenGraph / Social Cover Image */}
      {preview.image && !imgFailed && (
        <a
          href={preview.finalUrl || url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="block w-full max-h-36 overflow-hidden border-b border-inherit bg-black/10"
        >
          <img
            src={preview.image}
            alt={preview.title}
            loading="lazy"
            className="w-full h-32 sm:h-36 object-cover transition-transform duration-300 hover:scale-[1.02]"
            onError={() => setImgFailed(true)}
          />
        </a>
      )}

      <div className="p-2.5 min-w-0 space-y-1.5">
        {/* Site Identity & Reviewed Badge */}
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <div
              className={`h-5 w-5 rounded-md flex items-center justify-center shrink-0 overflow-hidden ${
                isMine ? 'bg-white/20' : 'bg-muted'
              }`}
            >
              {preview.favicon && !faviconFailed ? (
                <img
                  src={preview.favicon}
                  alt=""
                  className="h-3.5 w-3.5 object-contain"
                  onError={() => setFaviconFailed(true)}
                />
              ) : (
                <Globe className="h-3 w-3 opacity-70" />
              )}
            </div>
            <span className="text-[11px] font-bold truncate">
              {preview.siteName || preview.domain}
            </span>
            {preview.isHttps && (
              <span
                className={`inline-flex items-center shrink-0 ${
                  isMine ? 'text-emerald-200' : 'text-emerald-600 dark:text-emerald-400'
                }`}
                title="Verified HTTPS link"
              >
                {preview.status === 'reviewed' ? (
                  <ShieldCheck className="h-3 w-3" />
                ) : (
                  <Lock className="h-2.5 w-2.5" />
                )}
              </span>
            )}
          </div>

          <span
            className={`text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded shrink-0 ${
              isMine
                ? 'bg-white/20 text-white'
                : 'bg-orange-500/10 text-orange-600 dark:text-orange-400'
            }`}
          >
            {loading ? 'Reviewing…' : preview.status === 'reviewed' ? `${categoryLabel} • Reviewed` : categoryLabel}
          </span>
        </div>

        {/* Reviewed Headline & Summary */}
        <a
          href={preview.finalUrl || url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="block min-w-0 space-y-0.5 group no-underline"
        >
          <p className="text-xs font-extrabold leading-snug line-clamp-2 [overflow-wrap:anywhere] break-words group-hover:underline">
            {preview.title}
          </p>
          {preview.description && (
            <p
              className={`text-[11px] leading-snug line-clamp-2 [overflow-wrap:anywhere] break-words ${
                isMine ? 'text-white/80' : 'text-muted-foreground'
              }`}
            >
              {preview.description}
            </p>
          )}
        </a>

        {/* Compact URL & Quick Actions */}
        <div
          className={`flex items-center justify-between gap-2 pt-1.5 border-t min-w-0 ${
            isMine ? 'border-white/15' : 'border-border/60'
          }`}
        >
          <span
            className={`text-[10px] font-mono truncate flex-1 min-w-0 ${
              isMine ? 'text-white/75' : 'text-muted-foreground'
            }`}
            title={preview.finalUrl || url}
          >
            {compactDisplay}
          </span>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleCopyUrl}
              className={`h-6 px-2 rounded-md text-[10px] font-bold inline-flex items-center gap-1 transition-colors ${
                isMine
                  ? 'bg-white/15 hover:bg-white/25 text-white'
                  : 'bg-muted hover:bg-muted/80 text-foreground'
              }`}
              aria-label="Copy link"
            >
              {copiedUrl ? (
                <>
                  <Check className="h-2.5 w-2.5 text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-2.5 w-2.5" />
                  <span>Copy</span>
                </>
              )}
            </button>

            <a
              href={preview.finalUrl || url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className={`h-6 px-2 rounded-md text-[10px] font-bold inline-flex items-center gap-1 transition-colors no-underline ${
                isMine
                  ? 'bg-white/25 hover:bg-white/35 text-white'
                  : 'bg-orange-500/15 hover:bg-orange-500/25 text-orange-600 dark:text-orange-400'
              }`}
            >
              <span>Open</span>
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};

export const StructuredChatMessage: React.FC<StructuredChatMessageProps> = ({
  text,
  isMine = false,
  className = '',
}) => {
  const parsed = useMemo(() => parseChatMessageSegments(text || ''), [text]);

  if (!text) return null;

  return (
    <div className={`w-full max-w-full min-w-0 space-y-2 overflow-hidden ${className}`}>
      {/* Render text, inline links, inline code, and bounded code/API blocks in sequence */}
      <div className="w-full max-w-full min-w-0 space-y-1.5">
        {(() => {
          const renderedNodes: React.ReactNode[] = [];
          let inlineBuffer: React.ReactNode[] = [];

          const flushInline = (keySuffix: string) => {
            if (inlineBuffer.length === 0) return;
            renderedNodes.push(
              <p
                key={`inline-${keySuffix}`}
                className="whitespace-pre-wrap [overflow-wrap:anywhere] break-words leading-relaxed min-w-0 max-w-full m-0"
              >
                {inlineBuffer}
              </p>
            );
            inlineBuffer = [];
          };

          parsed.segments.forEach((seg, idx) => {
            if (seg.type === 'code_block') {
              flushInline(`before-${idx}`);
              renderedNodes.push(
                <CodeOrApiCard
                  key={`code-${idx}`}
                  content={seg.content}
                  language={seg.language}
                  isApiOrJson={seg.isApiOrJson}
                  isMine={isMine}
                />
              );
              return;
            }

            if (seg.type === 'inline_code') {
              inlineBuffer.push(
                <code
                  key={`ic-${idx}`}
                  className={`px-1.5 py-0.5 mx-0.5 rounded-md font-mono text-[11px] [overflow-wrap:anywhere] break-all ${
                    isMine
                      ? 'bg-black/25 text-amber-100 border border-white/20'
                      : 'bg-muted text-foreground border border-border'
                  }`}
                >
                  {seg.content}
                </code>
              );
              return;
            }

            if (seg.type === 'link') {
              inlineBuffer.push(
                <a
                  key={`lnk-${idx}`}
                  href={seg.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={seg.url}
                  onClick={(e) => e.stopPropagation()}
                  className={`inline font-bold underline underline-offset-2 transition-opacity hover:opacity-80 [overflow-wrap:anywhere] break-all ${
                    isMine
                      ? 'text-white decoration-white/75 hover:text-white'
                      : 'text-blue-600 dark:text-blue-400 decoration-blue-500/60 hover:text-blue-700'
                  }`}
                >
                  {seg.displayText}
                </a>
              );
              return;
            }

            inlineBuffer.push(<React.Fragment key={`txt-${idx}`}>{seg.content}</React.Fragment>);
          });

          flushInline('end');
          return renderedNodes;
        })()}
      </div>

      {/* Social Media Style Link Review Cards */}
      {parsed.urls.length > 0 && (
        <div className="w-full max-w-full min-w-0 space-y-1.5 pt-0.5">
          {parsed.urls.map((url) => (
            <SocialLinkReviewCard key={url} url={url} isMine={isMine} />
          ))}
        </div>
      )}
    </div>
  );
};

export default StructuredChatMessage;
