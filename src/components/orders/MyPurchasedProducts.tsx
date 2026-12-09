import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  BookOpen, Download, Eye, Loader2, Package, ShieldCheck,
  Store, Calendar, CreditCard, Wallet
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { formatNaira } from "@/lib/digitalProducts";
import { DigitalProductOrder, fetchMyPurchasedDigitalProducts } from "@/services/digitalProductsService";

interface MyPurchasedProductsProps {
  onNavigate?: (tab: string) => void;
}

export const MyPurchasedProducts: React.FC<MyPurchasedProductsProps> = ({ onNavigate }) => {
  const navigate = useNavigate();
  const [orders, setOrders] = useState<DigitalProductOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewerOrder, setViewerOrder] = useState<DigitalProductOrder | null>(null);

  const loadPurchases = async () => {
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setOrders([]);
        return;
      }
      const list = await fetchMyPurchasedDigitalProducts(user.id);
      setOrders(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPurchases();
  }, []);

  const goToStore = () => {
    if (onNavigate) {
      onNavigate('marketplace');
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('tab', 'marketplace');
        url.searchParams.set('section', 'digital_products');
        window.history.replaceState(null, '', url.toString());
      } catch {}
    } else {
      navigate('/?tab=marketplace&section=digital_products');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <Card className="rounded-2xl border-border/80 bg-card shadow-xs">
        <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-600">
              <ShieldCheck className="h-4 w-4" />
              <span>Verified Digital Library</span>
            </div>
            <h2 className="text-xl font-black text-foreground tracking-tight">
              My Purchased Products
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Open or download your unlocked GGD digital playbooks and PDF guides anytime.
            </p>
          </div>
          <Button
            variant="outline"
            onClick={goToStore}
            className="h-11 px-4 rounded-xl text-xs font-bold border-orange-500/40 text-orange-700 dark:text-orange-300 shrink-0"
          >
            <Store className="h-4 w-4 mr-1.5 text-[#E67E22]" />
            Browse Digital Store
          </Button>
        </CardContent>
      </Card>

      {/* Content */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-16 space-y-3">
          <Loader2 className="h-8 w-8 animate-spin text-[#E67E22]" />
          <p className="text-xs font-semibold text-muted-foreground">Loading your purchased playbooks...</p>
        </div>
      ) : orders.length === 0 ? (
        <Card className="rounded-2xl border-dashed border-border">
          <CardContent className="py-14 text-center space-y-3">
            <BookOpen className="h-10 w-10 text-muted-foreground/40 mx-auto" />
            <h3 className="text-base font-bold text-foreground">No Digital Products Purchased Yet</h3>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              Once you purchase a business playbook in the GGD Digital Products Store, it will appear here permanently for instant viewing and download.
            </p>
            <Button
              onClick={goToStore}
              className="h-11 px-5 rounded-xl bg-[#E67E22] hover:bg-[#cf6e19] text-white text-xs font-bold"
            >
              <Package className="h-4 w-4 mr-1.5" />
              Explore Digital Store
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {orders.map((ord) => (
            <Card key={ord.orderId} className="rounded-2xl border-border/80 shadow-xs overflow-hidden flex flex-col justify-between">
              <div className="flex flex-col sm:flex-row">
                <div className="sm:w-36 h-36 sm:h-auto shrink-0 bg-slate-900">
                  {ord.coverImageUrl ? (
                    <img src={ord.coverImageUrl} alt={ord.productTitle} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-white/70">
                      <BookOpen className="h-8 w-8" />
                    </div>
                  )}
                </div>

                <CardContent className="p-4 flex-1 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-emerald-700 dark:text-emerald-400 font-bold">
                    <span>Unlocked · v{ord.entitledFileVersion || 1}</span>
                    <span className="tabular-nums text-foreground font-black">{formatNaira(ord.amount)}</span>
                  </div>

                  <h3 className="font-bold text-sm sm:text-base text-foreground line-clamp-2">
                    {ord.productTitle}
                  </h3>

                  <div className="text-[11px] text-muted-foreground space-y-1">
                    <p className="flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 shrink-0" />
                      <span>Purchased {new Date(ord.purchasedAt).toLocaleDateString()}</span>
                    </p>
                    <p className="flex items-center gap-1.5">
                      {ord.paymentMethod === 'wallet' ? (
                        <Wallet className="h-3.5 w-3.5 shrink-0 text-[#E67E22]" />
                      ) : (
                        <CreditCard className="h-3.5 w-3.5 shrink-0 text-blue-500" />
                      )}
                      <span className="truncate font-mono text-[10px]">
                        Ref: {ord.paymentReference || ord.paystackReference || ord.orderId}
                      </span>
                    </p>
                  </div>

                  {ord.accessInstructions && (
                    <p className="text-[11px] text-muted-foreground bg-muted/40 p-2 rounded-lg line-clamp-2">
                      {ord.accessInstructions}
                    </p>
                  )}
                </CardContent>
              </div>

              <div className="p-3.5 pt-0 sm:pt-3 border-t border-border/50 bg-muted/20 grid grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  disabled={!ord.accessUrl}
                  onClick={() => setViewerOrder(ord)}
                  className="h-11 rounded-xl text-xs font-bold"
                >
                  <Eye className="h-3.5 w-3.5 mr-1.5" />
                  Open / View PDF
                </Button>
                <a
                  href={ord.downloadUrl || '#'}
                  download={ord.entitledFileName || 'playbook.pdf'}
                  className={`inline-flex items-center justify-center gap-1.5 h-11 rounded-xl text-xs font-bold transition-colors ${
                    ord.downloadUrl
                      ? 'bg-[#E67E22] hover:bg-[#cf6e19] text-white'
                      : 'bg-muted text-muted-foreground pointer-events-none'
                  }`}
                >
                  <Download className="h-3.5 w-3.5" />
                  Download PDF
                </a>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Protected In-App PDF Reader Modal */}
      <Dialog open={Boolean(viewerOrder)} onOpenChange={(o) => !o && setViewerOrder(null)}>
        <DialogContent className="max-w-4xl h-[88vh] flex flex-col p-4 sm:p-5 rounded-2xl">
          <DialogHeader className="text-left pb-2 border-b shrink-0">
            <div className="flex items-center justify-between gap-3 pr-8">
              <div className="min-w-0">
                <DialogTitle className="text-sm sm:text-base font-black truncate">
                  {viewerOrder?.productTitle}
                </DialogTitle>
                <DialogDescription className="text-[11px]">
                  Protected buyer PDF stream · Order {viewerOrder?.orderId}
                </DialogDescription>
              </div>
              {viewerOrder?.downloadUrl && (
                <a
                  href={viewerOrder.downloadUrl}
                  download={viewerOrder.entitledFileName || 'playbook.pdf'}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#E67E22] text-white text-xs font-bold shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </a>
              )}
            </div>
          </DialogHeader>

          <div className="flex-1 min-h-0 bg-muted/30 rounded-xl overflow-hidden border">
            {viewerOrder?.accessUrl ? (
              <iframe
                src={viewerOrder.accessUrl}
                title={viewerOrder.productTitle}
                className="w-full h-full border-0"
              />
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                Unable to load PDF preview. Please click Download.
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default MyPurchasedProducts;
