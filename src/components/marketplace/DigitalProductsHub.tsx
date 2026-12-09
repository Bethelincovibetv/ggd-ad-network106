import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { DigitalProductRecord } from '@/lib/digitalProducts';
import { fetchDigitalProductsCatalog } from '@/services/digitalProductsService';
import { DEFAULT_RATES } from '@/utils/conversionRates';
import { DigitalProductsStorefront } from '@/components/marketplace/DigitalProductsStorefront';
import { DigitalProductCheckoutModal } from '@/components/orders/DigitalProductCheckoutModal';

interface DigitalProductsHubProps {
  onNavigate?: (tab: string) => void;
}

export const DigitalProductsHub: React.FC<DigitalProductsHubProps> = ({ onNavigate }) => {
  const navigate = useNavigate();
  const [products, setProducts] = useState<DigitalProductRecord[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [creditRate, setCreditRate] = useState<number>(DEFAULT_RATES.nairaPerGgg);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedProduct, setSelectedProduct] = useState<DigitalProductRecord | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  const loadStore = useCallback(async () => {
    setLoading(true);
    try {
      const [{ data }, catalog] = await Promise.all([
        supabase.auth.getUser(),
        fetchDigitalProductsCatalog(),
      ]);
      setIsAuthenticated(Boolean(data?.user));
      setProducts(catalog.products || []);
      setCategories(catalog.categories || []);
      setCreditRate(catalog.creditExchangeRate || DEFAULT_RATES.nairaPerGgg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStore();
  }, [loadStore]);

  const goToMyPurchases = () => {
    if (onNavigate) {
      onNavigate('my-purchases');
    } else {
      navigate('/?tab=my-purchases');
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 space-y-3">
        <Loader2 className="h-8 w-8 animate-spin text-[#E67E22]" />
        <p className="text-xs font-semibold text-muted-foreground">
          Loading GGD Digital Products...
        </p>
      </div>
    );
  }

  return (
    <>
      <DigitalProductsStorefront
        products={products}
        categories={categories}
        creditExchangeRate={creditRate}
        isAuthenticated={isAuthenticated}
        onBuyNow={(prod) => {
          setSelectedProduct(prod);
          setCheckoutOpen(true);
        }}
        onOpenMyPurchases={goToMyPurchases}
      />

      <DigitalProductCheckoutModal
        open={checkoutOpen}
        onOpenChange={setCheckoutOpen}
        product={selectedProduct}
        creditExchangeRate={creditRate}
        onSuccess={() => {
          loadStore();
        }}
        onOpenMyPurchases={goToMyPurchases}
      />
    </>
  );
};

export default DigitalProductsHub;
