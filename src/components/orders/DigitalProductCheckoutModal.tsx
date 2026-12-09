import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  ShoppingBag, Wallet, CreditCard, CheckCircle2, ShieldCheck,
  Download, Loader2, ArrowRight, Eye, BookOpen
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { formatNaira } from "@/lib/digitalProducts";
import {
  DigitalProduct,
  DigitalProductOrder,
  purchaseDigitalProductWithWallet,
  verifyPaystackDigitalPurchase
} from "@/services/digitalProductsService";
import confetti from 'canvas-confetti';

interface DigitalProductCheckoutModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: DigitalProduct | null;
  onSuccess?: () => void;
  onOpenMyPurchases?: () => void;
}

declare global {
  interface Window {
    PaystackPop?: any;
  }
}

export const DigitalProductCheckoutModal: React.FC<DigitalProductCheckoutModalProps> = ({
  open,
  onOpenChange,
  product,
  onSuccess,
  onOpenMyPurchases,
}) => {
  const navigate = useNavigate();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [loadingWallet, setLoadingWallet] = useState(true);

  const [selectedMethod, setSelectedMethod] = useState<'wallet' | 'paystack'>('wallet');
  const [processing, setProcessing] = useState(false);
  const [completedOrder, setCompletedOrder] = useState<DigitalProductOrder | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>('');

  const allowsWallet = Boolean(product?.payment_methods === 'wallet_only' || product?.payment_methods === 'both');
  const allowsPaystack = Boolean(product?.payment_methods === 'paystack_only' || product?.payment_methods === 'both');

  useEffect(() => {
    if (open && product) {
      setCompletedOrder(null);
      setIdempotencyKey(`dgt_chk_${product.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
      loadUserData();
      if (product.payment_methods === 'paystack_only') {
        setSelectedMethod('paystack');
      } else {
        setSelectedMethod('wallet');
      }
    }
  }, [open, product]);

  const loadUserData = async () => {
    setLoadingWallet(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      setCurrentUser(user || null);

      if (user) {
        const { data: walletData } = await supabase
          .from('task_wallets')
          .select('balance')
          .eq('user_id', user.id)
          .maybeSingle();
        setWalletBalance(Number(walletData?.balance) || 0);
      }
    } catch (e) {
      console.warn("Could not load user wallet:", e);
    } finally {
      setLoadingWallet(false);
    }
  };

  if (!product) return null;

  const price = Number(product.price) || 0;
  const hasSufficientWallet = walletBalance >= price;

  const handleWalletPurchase = async () => {
    if (!currentUser) {
      toast.error("Please sign in or create an account to complete your purchase.");
      onOpenChange(false);
      navigate('/?auth=signin');
      return;
    }

    if (!hasSufficientWallet) {
      toast.error(`Insufficient wallet balance. Shortfall: ${formatNaira(price - walletBalance)}`);
      return;
    }

    if (processing) return;
    setProcessing(true);
    try {
      const res = await purchaseDigitalProductWithWallet(
        product.id,
        currentUser.id,
        currentUser.email,
        idempotencyKey
      );

      if (res.success && res.order) {
        setCompletedOrder(res.order);
        if (typeof res.newWalletBalance === 'number') {
          setWalletBalance(res.newWalletBalance);
        }
        confetti({ particleCount: 70, spread: 60, origin: { y: 0.6 } });
        toast.success(
          res.alreadyOwned
            ? "You already own this playbook! Access unlocked."
            : "Purchase confirmed! PDF playbook unlocked."
        );
        onSuccess?.();
      } else {
        toast.error(res.error || "Wallet purchase failed. Please check your balance.");
      }
    } catch (err: any) {
      toast.error(err?.message || "An unexpected error occurred during wallet checkout");
    } finally {
      setProcessing(false);
    }
  };

  const handlePaystackPurchase = async () => {
    if (!currentUser) {
      toast.error("Please sign in or create an account to complete your purchase.");
      onOpenChange(false);
      navigate('/?auth=signin');
      return;
    }

    if (processing) return;
    setProcessing(true);

    if (!window.PaystackPop) {
      const script = document.createElement('script');
      script.src = 'https://js.paystack.co/v1/inline.js';
      script.async = true;
      document.body.appendChild(script);
      await new Promise((resolve) => {
        script.onload = resolve;
      });
    }

    try {
      let pubKey = (import.meta as any).env.VITE_PAYSTACK_PUBLIC_KEY || 'pk_live_d813470bc5528aa6fe9a128f731118182b8126b8';
      try {
        const { data: keyRow } = await supabase
          .from('app_settings')
          .select('value')
          .eq('key', 'paystack_public_key')
          .maybeSingle();
        if (keyRow?.value && keyRow.value.trim().length > 10) {
          pubKey = keyRow.value.trim();
        }
      } catch {}

      const handler = window.PaystackPop.setup({
        key: pubKey,
        email: currentUser.email || 'customer@ggdadnetwork.com',
        amount: Math.round(price * 100),
        currency: 'NGN',
        ref: `dgt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        metadata: {
          productId: product.id,
          userId: currentUser.id,
          productTitle: product.title,
          type: 'digital_product_direct',
        },
        callback: async (response: any) => {
          try {
            toast.loading("Verifying transaction on server...");
            const verifyRes = await verifyPaystackDigitalPurchase(
              response.reference,
              product.id,
              currentUser.id,
              currentUser.email
            );

            toast.dismiss();
            if (verifyRes.success && verifyRes.order) {
              setCompletedOrder(verifyRes.order);
              confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
              toast.success("Payment verified! PDF playbook unlocked.");
              onSuccess?.();
            } else {
              toast.error(verifyRes.error || "Payment verification failed on the server.");
            }
          } catch (e: any) {
            toast.dismiss();
            toast.error(e?.message || "Failed to complete payment verification");
          } finally {
            setProcessing(false);
          }
        },
        onClose: () => {
          setProcessing(false);
          toast.info("Transaction cancelled.");
        },
      });

      handler.openIframe();
    } catch (err: any) {
      setProcessing(false);
      toast.error("Could not launch Paystack checkout: " + (err?.message || ''));
    }
  };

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
                {completedOrder ? "Playbook Unlocked" : "Digital Store Checkout"}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                {completedOrder
                  ? "Your PDF resource is verified and ready"
                  : "Instant verified delivery via GGD Digital Store"}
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
                {formatNaira(completedOrder.amount)} paid via{' '}
                {completedOrder.paymentMethod === 'wallet' ? 'Naira Wallet' : 'Paystack'}
              </p>
            </div>

            <Card className="rounded-xl border-border/80 bg-card p-4 space-y-3">
              <p className="text-xs text-foreground/90 leading-relaxed whitespace-pre-line bg-muted/40 p-3 rounded-lg">
                {completedOrder.accessInstructions ||
                  product.access_instructions ||
                  "Your PDF playbook is unlocked for viewing and download."}
              </p>

              <div className="grid grid-cols-1 gap-2">
                {completedOrder.accessUrl && (
                  <a
                    href={completedOrder.accessUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm"
                  >
                    <Eye className="h-4 w-4" />
                    Open &amp; View PDF
                  </a>
                )}

                {completedOrder.downloadUrl && (
                  <a
                    href={completedOrder.downloadUrl}
                    download={completedOrder.entitledFileName || 'playbook.pdf'}
                    className="w-full inline-flex items-center justify-center gap-2 h-11 rounded-xl bg-[#E67E22] hover:bg-[#cf6e19] text-white font-bold text-xs sm:text-sm"
                  >
                    <Download className="h-4 w-4" />
                    Download PDF Playbook
                  </a>
                )}
              </div>
            </Card>

            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  onOpenChange(false);
                  if (onOpenMyPurchases) {
                    onOpenMyPurchases();
                  } else {
                    navigate('/?tab=my-purchases');
                  }
                }}
                className="h-11 rounded-xl text-xs font-bold"
              >
                <BookOpen className="h-3.5 w-3.5 mr-1.5" />
                My Purchases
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
                  {product.category || 'Digital Playbook'} · PDF Download
                </p>
                <h4 className="text-sm font-bold text-foreground truncate mt-0.5">
                  {product.title}
                </h4>
                <p className="text-lg font-black text-[#E67E22] mt-0.5 tabular-nums">
                  {formatNaira(price)}
                </p>
              </div>
            </div>

            {/* Payment Method */}
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block mb-1.5">
                Payment Method
              </label>

              {allowsWallet && allowsPaystack && (
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-muted/60 border border-border/60 mb-2">
                  <button
                    type="button"
                    onClick={() => setSelectedMethod('wallet')}
                    className={`py-2.5 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                      selectedMethod === 'wallet'
                        ? 'bg-background text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Wallet className="h-3.5 w-3.5 text-[#E67E22]" />
                    <span>Naira Wallet</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedMethod('paystack')}
                    className={`py-2.5 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                      selectedMethod === 'paystack'
                        ? 'bg-background text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <CreditCard className="h-3.5 w-3.5 text-blue-500" />
                    <span>Paystack</span>
                  </button>
                </div>
              )}

              {selectedMethod === 'wallet' && allowsWallet && (
                <div className="p-4 rounded-xl bg-card border border-border/80 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-[10px] uppercase font-bold text-muted-foreground">
                        Redeem / Task Wallet Balance
                      </p>
                      <p className="text-xl font-black text-foreground tabular-nums">
                        {loadingWallet ? '...' : formatNaira(walletBalance)}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-bold ${
                        hasSufficientWallet ? 'text-emerald-600' : 'text-red-600'
                      }`}
                    >
                      {hasSufficientWallet ? 'Funds Sufficient' : 'Insufficient Balance'}
                    </span>
                  </div>

                  {!loadingWallet && !hasSufficientWallet && (
                    <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs space-y-2">
                      <p className="text-red-700 dark:text-red-300 font-medium">
                        You need {formatNaira(price - walletBalance)} more in your wallet to complete this purchase.
                      </p>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          onOpenChange(false);
                          navigate('/?tab=wallet');
                        }}
                        className="h-9 text-xs font-bold w-full border-red-500/30 text-red-600 dark:text-red-400"
                      >
                        Fund Wallet in Wallet Hub <ArrowRight className="h-3 w-3 ml-1" />
                      </Button>
                    </div>
                  )}

                  <Button
                    onClick={handleWalletPurchase}
                    disabled={processing || loadingWallet || !hasSufficientWallet}
                    className="w-full h-12 rounded-xl bg-[#E67E22] hover:bg-[#cf6e19] text-white font-bold text-xs sm:text-sm"
                  >
                    {processing ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        Confirming Deduction...
                      </>
                    ) : (
                      <>
                        <Wallet className="h-4 w-4 mr-1.5" />
                        Pay {formatNaira(price)} from Wallet
                      </>
                    )}
                  </Button>
                </div>
              )}

              {selectedMethod === 'paystack' && allowsPaystack && (
                <div className="p-4 rounded-xl bg-card border border-border/80 space-y-3">
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-foreground">Instant Paystack Checkout</p>
                    <p className="text-[11px] text-muted-foreground leading-relaxed">
                      Pay with Debit Card, Bank Transfer, or USSD. Your PDF playbook unlocks automatically once verified.
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0" />
                    <span>Server-Verified Paystack Payment</span>
                  </div>

                  <Button
                    onClick={handlePaystackPurchase}
                    disabled={processing}
                    className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm"
                  >
                    {processing ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        Connecting to Paystack...
                      </>
                    ) : (
                      <>
                        <CreditCard className="h-4 w-4 mr-1.5" />
                        Pay {formatNaira(price)} with Paystack
                      </>
                    )}
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default DigitalProductCheckoutModal;
