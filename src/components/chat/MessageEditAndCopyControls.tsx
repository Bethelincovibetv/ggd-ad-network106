import React, { useEffect, useRef, useState } from "react";
import { Check, Copy, Loader2, Pencil, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { copyTextToClipboard, MAX_CHAT_MESSAGE_LENGTH } from "@/lib/chatMessageActions";

interface InlineMessageEditorProps {
  initialText: string;
  saving?: boolean;
  onSave: (nextText: string) => Promise<boolean | void> | boolean | void;
  onCancel: () => void;
}

export const InlineMessageEditor: React.FC<InlineMessageEditorProps> = ({
  initialText,
  saving = false,
  onSave,
  onCancel,
}) => {
  const [draft, setDraft] = useState(initialText);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setDraft(initialText);
  }, [initialText]);

  useEffect(() => {
    const el = textareaRef.current;
    if (el) {
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
    }
  }, []);

  const handleSubmit = async (e?: React.SyntheticEvent) => {
    e?.stopPropagation();
    const trimmed = draft.trim();
    if (!trimmed) {
      toast.error("Message cannot be empty");
      return;
    }
    if (trimmed === initialText.trim()) {
      onCancel();
      return;
    }
    const result = await onSave(trimmed);
    if (result !== false) {
      onCancel();
    }
  };

  return (
    <div
      data-no-slide="true"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className="space-y-2 w-full min-w-[200px] sm:min-w-[240px]"
    >
      <Textarea
        ref={textareaRef}
        aria-label="Edit message"
        value={draft}
        maxLength={MAX_CHAT_MESSAGE_LENGTH}
        disabled={saving}
        rows={Math.min(5, Math.max(2, draft.split("\n").length))}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (!saving) void handleSubmit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            onCancel();
          }
        }}
        className="w-full min-h-[58px] rounded-xl bg-background text-foreground border border-border/80 px-2.5 py-1.5 text-xs sm:text-sm leading-snug resize-none focus-visible:ring-2 focus-visible:ring-orange-500"
      />
      <div className="flex items-center justify-end gap-1.5">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={saving}
          onClick={(e) => {
            e.stopPropagation();
            onCancel();
          }}
          className="h-7 px-2 text-[11px] font-semibold rounded-lg bg-black/15 hover:bg-black/25 text-current"
        >
          <X className="h-3 w-3 mr-1" />
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={saving || !draft.trim()}
          onClick={handleSubmit}
          className="h-7 px-2.5 text-[11px] font-bold rounded-lg bg-background text-foreground hover:bg-background/90 shadow-xs"
        >
          {saving ? (
            <Loader2 className="h-3 w-3 mr-1 animate-spin" />
          ) : (
            <Check className="h-3 w-3 mr-1 text-emerald-600" />
          )}
          Save
        </Button>
      </div>
    </div>
  );
};

interface MessageActionButtonsProps {
  messageText?: string | null;
  canCopy?: boolean;
  canEdit?: boolean;
  isEdited?: boolean;
  isEditing?: boolean;
  onStartEdit?: () => void;
  tone?: "on-gradient" | "on-light";
}

export const MessageActionButtons: React.FC<MessageActionButtonsProps> = ({
  messageText,
  canCopy = true,
  canEdit = false,
  isEdited = false,
  isEditing = false,
  onStartEdit,
  tone = "on-light",
}) => {
  const [copied, setCopied] = useState(false);

  const showCopy = canCopy && typeof messageText === "string" && messageText.trim().length > 0;
  if (!showCopy && !canEdit && !isEdited) return null;

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!messageText) return;
    const ok = await copyTextToClipboard(messageText);
    if (ok) {
      setCopied(true);
      toast.success("Message copied");
      window.setTimeout(() => setCopied(false), 1500);
    } else {
      toast.error("Unable to copy message");
    }
  };

  const btnCls =
    tone === "on-gradient"
      ? "text-white/80 hover:text-white hover:bg-white/15"
      : "text-muted-foreground hover:text-foreground hover:bg-muted";

  return (
    <div
      data-no-slide="true"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className="inline-flex items-center gap-1 shrink-0"
    >
      {isEdited && (
        <span
          className={`text-[9px] italic font-medium ${
            tone === "on-gradient" ? "text-white/75" : "text-muted-foreground"
          }`}
        >
          Edited
        </span>
      )}

      {showCopy && !isEditing && (
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy message"
          title="Copy message"
          className={`inline-flex items-center justify-center h-6 w-6 rounded-md transition-colors ${btnCls}`}
        >
          {copied ? (
            <Check className="h-3 w-3 text-emerald-500" />
          ) : (
            <Copy className="h-3 w-3" />
          )}
        </button>
      )}

      {canEdit && onStartEdit && !isEditing && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onStartEdit();
          }}
          aria-label="Edit message"
          title="Edit message"
          className={`inline-flex items-center justify-center h-6 w-6 rounded-md transition-colors ${btnCls}`}
        >
          <Pencil className="h-3 w-3" />
        </button>
      )}
    </div>
  );
};
