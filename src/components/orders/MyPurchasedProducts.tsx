import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  BookOpen, ExternalLink, Loader2, Package, ShieldCheck,
  Store, Calendar, Coins, Copy, Download
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { formatCreditsCost, formatNaira } from "@/lib/digitalProducts";
import {
  PurchasedDigitalProductItem,
  fetchMyPurchasedDigitalProducts,
  openDigitalProductResource,
} from "@/services/digitalProductsService";

interface MyPurchasedProductsProps {
  onNavigate?: (tab: string) => void;
}

export const MyPurchasedProducts: React.FC<MyPurchasedProductsProps> = ({ onNavigate }) => {
  const navigate = useNavigate();
  const [orders, setOrders] = useState<PurchasedDigitalProductItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [openingOrderId, setOpeningOrderId] = useState<string | null>(null);

  const loadPurchases = async () => {
    setLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        setOrders([]);
        return;
      }
      const res = await fetchMyPurchasedDigitalProducts();
      setOrders(res.purchases || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPurchases();
  }, []);

  const goToStore = () => {
    if (onNavigate) {
      onNavigate('digital-products');
    } else {
      navigate('/?tab=digital-products');
    }
  };

  const handleOpenPurchasedItem = async (ord: PurchasedDigitalProductItem) => {
    setOpeningOrderId(ord.orderId);
    try {
      const res = await openDigitalProductResource(ord.accessUrl, ord.fileName || ord.productTitle);
      if (!res.ok) {
        toast.error(res.error || 'Could not open digital product resource');
      }
    } finally {
      setOpeningOrderId(null);
    }
  };

  const copyLink = async (url?: string) => {
    if (!url || url.startsWith('/api/')) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Digital product access link copied!');
    } catch {
      toast.error('Unable to copy link');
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
              Access all your redeemed digital products, files, and resource links anytime — saved permanently to your account.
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
          <p className="text-xs font-semibold text-muted-foreground">Loading your purchased digital products...</p>
        </div>
      ) : orders.length === 0 ? (
        <Card className="rounded-2xl border-dashed border-border">
          <CardContent className="py-14 text-center space-y-3">
            <BookOpen className="h-10 w-10 text-muted-foreground/40 mx-auto" />
            <h3 className="text-base font-bold text-foreground">No Digital Products Purchased Yet</h3>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              When you unlock a digital product using your Redeem Hub credits, its access link or downloadable file stays saved here permanently.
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
          {orders.map((ord) => {
            const isFile = Boolean(ord.accessUrl?.startsWith('/api/digital-products/download/'));
            return (
              <Card key={ord.orderId} className="rounded-2xl border-border/80 shadow-xs overflow-hidden flex flex-col justify-between">
                <div className="flex flex-col sm:flex-row">
                  <div
                    onClick={() => navigate(`/product/${ord.productId}`)}
                    className="sm:w-36 h-36 sm:h-auto shrink-0 bg-muted cursor-pointer"
                  >
                    {ord.coverImageUrl ? (
                      <img src={ord.coverImageUrl} alt={ord.productTitle} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-orange-500/10 text-orange-600">
                        <BookOpen className="h-8 w-8" />
                      </div>
                    )}
                  </div>

                  <CardContent className="p-4 flex-1 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-emerald-700 dark:text-emerald-400 font-bold">
                      <span>Unlocked {ord.category ? `· ${ord.category}` : ''}</span>
                      <span className="tabular-nums text-foreground font-black">{formatNaira(ord.amount)}</span>
                    </div>

                    <h3
                      onClick={() => navigate(`/product/${ord.productId}`)}
                      className="font-bold text-sm sm:text-base text-foreground line-clamp-2 cursor-pointer hover:text-[#E67E22]"
                    >
                      {ord.productTitle}
                    </h3>

                    <div className="text-[11px] text-muted-foreground space-y-1">
                      <p className="flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 shrink-0" />
                        <span>Purchased {new Date(ord.purchasedAt).toLocaleDateString()}</span>
                      </p>
                      <p className="flex items-center gap-1.5">
                        <Coins className="h-3.5 w-3.5 shrink-0 text-[#E67E22]" />
                        <span className="truncate font-mono text-[10px]">
                          {formatCreditsCost(ord.creditCost)} · {ord.paymentReference || ord.orderId}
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

                <div className={`p-3.5 pt-0 sm:pt-3 border-t border-border/50 bg-muted/20 grid ${isFile ? 'grid-cols-2' : 'grid-cols-2'} gap-2`}>
                  <Button
                    type="button"
                    disabled={!ord.accessUrl || openingOrderId === ord.orderId}
                    onClick={() => handleOpenPurchasedItem(ord)}
                    className="h-11 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
                  >
                    {openingOrderId === ord.orderId ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    ) : isFile ? (
                      <Download className="h-3.5 w-3.5 mr-1.5" />
                    ) : (
                      <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
                    )}
                    {isFile ? 'Download File' : 'Open Link'}
                  </Button>

                  {isFile ? (
                    <Button
                      variant="outline"
                      onClick={() => navigate(`/product/${ord.productId}`)}
                      className="h-11 rounded-xl text-xs font-bold"
                    >
                      <BookOpen className="h-3.5 w-3.5 mr-1.5" />
                      Product Details
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      disabled={!ord.accessUrl}
                      onClick={() => copyLink(ord.accessUrl)}
                      className="h-11 rounded-xl text-xs font-bold"
                    >
                      <Copy className="h-3.5 w-3.5 mr-1.5" />
                      Copy Link
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default MyPurchasedProducts;
