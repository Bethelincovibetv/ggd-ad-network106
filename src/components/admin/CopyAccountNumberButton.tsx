import React, { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { copyTextToClipboard } from "@/lib/chatMessageActions";

interface CopyAccountNumberButtonProps {
  accountNumber?: string | null;
  recipientLabel?: string | null;
  compact?: boolean;
  className?: string;
}

export const CopyAccountNumberButton: React.FC<CopyAccountNumberButtonProps> = ({
  accountNumber,
  recipientLabel,
  compact = false,
  className = "",
}) => {
  const [copied, setCopied] = useState(false);

  const clean = typeof accountNumber === "string" ? accountNumber.trim() : String(accountNumber ?? "").trim();
  if (!clean) return null;

  const handleCopy = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const ok = await copyTextToClipboard(clean);
    if (ok) {
      setCopied(true);
      toast.success(
        recipientLabel
          ? `Copied ${recipientLabel}'s account number: ${clean}`
          : `Copied account number: ${clean}`
      );
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      toast.error("Unable to copy account number");
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={`Copy account number ${clean}`}
      title={`Copy account number (${clean})`}
      className={`inline-flex items-center gap-1 rounded-lg border transition-colors cursor-pointer shrink-0 ${
        copied
          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
          : "border-border/80 bg-background/80 hover:bg-muted text-muted-foreground hover:text-foreground"
      } ${compact ? "h-6 px-1.5 text-[10px] font-semibold" : "h-7 px-2 text-[11px] font-bold"} ${className}`}
    >
      {copied ? (
        <Check className="h-3 w-3 text-emerald-500 shrink-0" />
      ) : (
        <Copy className="h-3 w-3 shrink-0" />
      )}
      <span>{copied ? "Copied" : "Copy"}</span>
    </button>
  );
};

export default CopyAccountNumberButton;
