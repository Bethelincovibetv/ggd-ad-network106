import React, { useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Check, Copy, ExternalLink, Share2 } from 'lucide-react';
import { toast } from 'sonner';
import { copyTextToClipboard } from '@/lib/chatMessageActions';
import {
  buildSocialFallbackTargets,
  UniversalSharePayload,
} from '@/lib/universalShare';

interface UniversalShareFallbackDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  payload: UniversalSharePayload | null;
}

export const UniversalShareFallbackDialog: React.FC<UniversalShareFallbackDialogProps> = ({
  open,
  onOpenChange,
  payload,
}) => {
  const [copied, setCopied] = useState(false);

  const targets = useMemo(
    () => (payload ? buildSocialFallbackTargets(payload) : []),
    [payload]
  );

  if (!payload) return null;

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(payload.url);
    if (ok) {
      setCopied(true);
      toast.success('Post link copied to clipboard!');
      setTimeout(() => setCopied(false), 2000);
    } else {
      toast.error('Unable to copy link');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-extrabold">
            <Share2 className="h-4 w-4 text-orange-500" />
            Share to Social Apps
          </DialogTitle>
          <DialogDescription className="text-xs line-clamp-2">
            {payload.text || payload.title}
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-2 pt-1">
          {targets.map((target) => (
            <Button
              key={target.key}
              variant="outline"
              size="sm"
              className="justify-start gap-2 h-10 rounded-xl text-xs font-semibold"
              onClick={() => {
                window.open(target.href, '_blank', 'noopener,noreferrer');
                onOpenChange(false);
              }}
            >
              <span>{target.emoji}</span>
              <span className="truncate">{target.label}</span>
              <ExternalLink className="h-3 w-3 ml-auto opacity-50 shrink-0" />
            </Button>
          ))}
        </div>

        <div className="pt-2 border-t flex items-center gap-2">
          <div className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl bg-muted text-[11px] font-mono truncate text-muted-foreground">
            {payload.url}
          </div>
          <Button
            size="sm"
            onClick={handleCopy}
            className="h-9 px-3 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 text-white text-xs font-bold shrink-0"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 mr-1" /> Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 mr-1" /> Copy Link
              </>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default UniversalShareFallbackDialog;
