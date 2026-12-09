import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  ShoppingBag, Coins, CheckCircle2, ShieldCheck,
  ExternalLink, Loader2, ArrowRight, Copy, BookOpen, Download
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  DigitalOrderRecord,
  DigitalProductRecord,
  calculateRedeemCreditsCost,
  formatCreditsCost,
  formatNaira,
} from "@/lib/digitalProducts";
import {
  openDigitalProductResource,
  redeemDigitalProduct,
} from "@/services/digitalProductsService";
import { DEFAULT_RATES } from "@/utils/conversionRates";
import confetti from 'canvas-confetti';

interface DigitalProductCheckoutModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: DigitalProductRecord | null;
  creditExchangeRate?: number;
  onSuccess?: () => void;
  onOpenMyPurchases?: () => void;
}

export const DigitalProductCheckoutModal: React.FC<DigitalProductCheckoutModalProps> = ({
  open,
  onOpenChange,
  product,
  creditExchangeRate = DEFAULT_RATES.nairaPerGgg,
  onSuccess,
  onOpenMyPurchases,
}) => {
  const navigate = useNavigate();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [userCredits, setUserCredits] = useState<number>(0);
  const [loadingCredits, setLoadingCredits] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [completedOrder, setCompletedOrder] = useState<DigitalOrderRecord | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>('');
  const [openingResource, setOpeningResource] = useState(false);
  const redirectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (redirectTimerRef.current) {
      window.clearTimeout(redirectTimerRef.current);
      redirectTimerRef.current = null;
    }
    if (open && product) {
      setCompletedOrder(null);
      setIdempotencyKey(`dgt_redeem_${product.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
      loadRedeemBalance();
    }
    return () => {
      if (redirectTimerRef.current) {
        window.clearTimeout(redirectTimerRef.current);
        redirectTimerRef.current = null;
      }
    };
  }, [open, product]);

  const loadRedeemBalance = async () => {
    setLoadingCredits(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      setCurrentUser(user || null);

      if (user) {
        const { data: profileData } = await supabase
          .from('profiles')
          .select('credits')
          .eq('user_id', user.id)
          .maybeSingle();
        setUserCredits(Number(profileData?.credits) || 0);
      }
    } catch (e) {
      console.warn("Could not load Redeem Hub credits:", e);
    } finally {
      setLoadingCredits(false);
    }
  };

  if (!product) return null;

  const priceNaira = Math.max(0, Number(product.price) || 0);
  const creditCost =
    typeof product.credit_cost === 'number'
      ? product.credit_cost
      : calculateRedeemCreditsCost(priceNaira, creditExchangeRate);
  const hasSufficientCredits = userCredits >= creditCost;

  const goToMyPurchases = () => {
    if (redirectTimerRef.current) {
      window.clearTimeout(redirectTimerRef.current);
      redirectTimerRef.current = null;
    }
    onOpenChange(false);
    if (onOpenMyPurchases) {
      onOpenMyPurchases();
    } else {
      navigate('/?tab=my-purchases');
    }
  };

  const handleRedeemPurchase = async () => {
    if (!currentUser) {
      toast.error("Please sign in or create an account to unlock this digital product.");
      onOpenChange(false);
      navigate('/?auth=signin');
      return;
    }

    if (!hasSufficientCredits) {
      toast.error(`Insufficient Redeem Hub credits. You need ${(creditCost - userCredits).toLocaleString()} more credits.`);
      return;
    }

    if (processing) return;
    setProcessing(true);
    try {
      const res = await redeemDigitalProduct(product.id, idempotencyKey);

      if (res.success && res.order) {
        setCompletedOrder(res.order);
        if (typeof res.remainingCredits === 'number') {
          setUserCredits(res.remainingCredits);
        }
        confetti({ particleCount: 70, spread: 60, origin: { y: 0.6 } });
        toast.success(
          res.alreadyOwned
            ? "Already in your library! Opening My Purchases..."
            : "Digital product unlocked! Redirecting to My Purchases..."
        );
        onSuccess?.();
        redirectTimerRef.current = window.setTimeout(() => {
          goToMyPurchases();
        }, 1000);
      } else {
        toast.error(res.error || "Could not complete redemption. Please check your credit balance.");
      }
    } catch (err: any) {
      toast.error(err?.message || "An unexpected error occurred during redemption");
    } finally {
      setProcessing(false);
    }
  };

  const handleOpenResource = async (order: DigitalOrderRecord) => {
    setOpeningResource(true);
    try {
      const result = await openDigitalProductResource(
        order.accessUrl || order.digitalAccessUrl,
        order.fileName || order.productTitle
      );
      if (!result.ok) {
        toast.error(result.error || "Unable to open resource");
      }
    } finally {
      setOpeningResource(false);
    }
  };

  const copyAccessLink = async (url?: string) => {
    if (!url || url.startsWith('/api/')) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Digital access link copied!");
    } catch {
      toast.error("Could not copy link");
    }
  };

  const isFileResource = Boolean(
    completedOrder &&
      (completedOrder.accessUrl || completedOrder.digitalAccessUrl || '').startsWith('/api/digital-products/download/')
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-5 sm:p-6 rounded-2xl border-border/80 shadow-2xl bg-background">
        <DialogHeader className="space-y-1.5 text-left border-b pb-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-[#E67E22] text-white grid place-items-center">
              <ShoppingBag className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-base sm:text-lg font-black text-foreground">
                {completedOrder ? "Digital Product Unlocked" : "Redeem Digital Product"}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                {completedOrder
                  ? "Saved permanently to My Purchases — redirecting you now..."
                  : "Instant unlock via GGD Redeem Hub credit balance"}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {completedOrder ? (
          <div className="space-y-4 pt-2">
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-center space-y-2">
              <CheckCircle2 className="h-10 w-10 text-emerald-600 mx-auto" />
              <h3 className="text-base font-black text-foreground">
                Purchase Confirmed
              </h3>
              <p className="text-xs text-muted-foreground font-mono">
                Order: {completedOrder.orderId}
              </p>
              <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                {formatNaira(completedOrder.amount)} ({formatCreditsCost(completedOrder.creditCost)}) redeemed
              </p>
            </div>

            <Card className="rounded-xl border-border/80 bg-card p-4 space-y-3">
              <p className="text-xs text-foreground/90 leading-relaxed whitespace-pre-line bg-muted/40 p-3 rounded-lg">
                {completedOrder.accessInstructions ||
                  product.access_instructions ||
                  "Access your unlocked digital product anytime from My Purchases."}
              </p>

              <div className="grid grid-cols-1 gap-2">
                {(completedOrder.accessUrl || completedOrder.digitalAccessUrl) && (
                  <Button
                    type="button"
                    disabled={openingResource}
                    onClick={() => handleOpenResource(completedOrder)}
                    className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm gap-2"
                  >
                    {openingResource ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : isFileResource ? (
                      <Download className="h-4 w-4" />
                    ) : (
                      <ExternalLink className="h-4 w-4" />
                    )}
                    {isFileResource ? 'Download File' : 'Open Resource Link'}
                  </Button>
                )}

                {!isFileResource && completedOrder.accessUrl && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => copyAccessLink(completedOrder.accessUrl)}
                    className="w-full h-10 rounded-xl text-xs font-bold gap-1.5"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy Access Link
                  </Button>
                )}
              </div>
            </Card>

            <div className="grid grid-cols-2 gap-2">
              <Button
                onClick={goToMyPurchases}
                className="h-11 rounded-xl text-xs font-bold bg-[#E67E22] hover:bg-[#cf6e19] text-white"
              >
                <BookOpen className="h-3.5 w-3.5 mr-1.5" />
                Go to My Purchases
              </Button>
              <Button
                variant="outline"
                onClick={() => onOpenChange(false)}
                className="h-11 rounded-xl text-xs font-bold"
              >
                Close
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 pt-2">
            {/* Summary */}
            <div className="p-3.5 rounded-xl bg-card border border-border/80 flex items-center gap-3">
              {product.image_url ? (
                <img
                  src={product.image_url}
                  alt={product.title}
                  className="h-16 w-16 rounded-lg object-cover border border-border/60 shrink-0"
                />
              ) : (
                <div className="h-16 w-16 rounded-lg bg-orange-500/10 text-[#E67E22] grid place-items-center shrink-0">
                  <ShoppingBag className="h-7 w-7" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold text-muted-foreground">
                  {product.category || 'Digital Product'}
                </p>
                <h4 className="text-sm font-bold text-foreground truncate mt-0.5">
                  {product.title}
                </h4>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-base font-black text-foreground tabular-nums">
                    {formatNaira(priceNaira)}
                  </span>
                  <span className="text-xs font-bold text-[#E67E22] tabular-nums">
                    ({formatCreditsCost(creditCost)})
                  </span>
                </div>
              </div>
            </div>

            {/* Existing Redeem Hub Credit Balance Box */}
            <div className="p-4 rounded-xl bg-card border border-border/80 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[10px] uppercase font-bold text-muted-foreground">
                    Redeem Hub Credit Balance
                  </p>
                  <p className="text-xl font-black text-foreground tabular-nums flex items-center gap-1.5">
                    <Coins className="h-4 w-4 text-[#E67E22]" />
                    {loadingCredits ? '...' : `${userCredits.toLocaleString('en-NG')} Credits`}
                  </p>
                </div>
                <span
                  className={`text-xs font-bold ${
                    hasSufficientCredits ? 'text-emerald-600' : 'text-red-600'
                  }`}
                >
                  {hasSufficientCredits ? 'Balance Ready' : 'Insufficient Credits'}
                </span>
              </div>

              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0" />
                <span>Uses your existing Redeem Hub credit balance &amp; security checks</span>
              </div>

              {!loadingCredits && !hasSufficientCredits && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs space-y-2">
                  <p className="text-red-700 dark:text-red-300 font-medium">
                    You need {(creditCost - userCredits).toLocaleString('en-NG')} more credits to unlock this item.
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      onOpenChange(false);
                      navigate('/?tab=tasks');
                    }}
                    className="h-9 text-xs font-bold w-full border-red-500/30 text-red-600 dark:text-red-400"
                  >
                    Earn More Credits in Tasks <ArrowRight className="h-3 w-3 ml-1" />
                  </Button>
                </div>
              )}

              <Button
                onClick={handleRedeemPurchase}
                disabled={processing || loadingCredits || !hasSufficientCredits}
                className="w-full h-12 rounded-xl bg-[#E67E22] hover:bg-[#cf6e19] text-white font-bold text-xs sm:text-sm"
              >
                {processing ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Confirming Redemption...
                  </>
                ) : (
                  <>
                    <Coins className="h-4 w-4 mr-1.5" />
                    {creditCost === 0
                      ? 'Unlock Free Digital Product'
                      : `Confirm & Redeem (${creditCost.toLocaleString('en-NG')} Credits)`}
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default DigitalProductCheckoutModal;
