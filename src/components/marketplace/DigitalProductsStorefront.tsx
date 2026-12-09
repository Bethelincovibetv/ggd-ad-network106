import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Package, Search, ArrowRight, CheckCircle2, BookOpen,
  Sparkles, Eye, ExternalLink, Coins, Store
} from "lucide-react";
import {
  DEFAULT_DIGITAL_PRODUCT_CATEGORIES,
  DigitalProductRecord,
  calculateRedeemCreditsCost,
  filterAndSortDigitalProducts,
  formatCreditsCost,
  formatNaira,
} from "@/lib/digitalProducts";
import { DEFAULT_RATES } from "@/utils/conversionRates";

type DigitalStoreSort = 'featured' | 'newest' | 'price_asc' | 'price_desc';

interface DigitalProductsStorefrontProps {
  products: DigitalProductRecord[];
  categories?: string[];
  creditExchangeRate?: number;
  onBuyNow: (product: DigitalProductRecord) => void;
  onOpenMyPurchases?: () => void;
  isAuthenticated?: boolean;
}

export const DigitalProductsStorefront: React.FC<DigitalProductsStorefrontProps> = ({
  products,
  categories,
  creditExchangeRate = DEFAULT_RATES.nairaPerGgg,
  onBuyNow,
  onOpenMyPurchases,
  isAuthenticated,
}) => {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [sortBy, setSortBy] = useState<DigitalStoreSort>('featured');

  const availableCategories = useMemo(() => {
    const base =
      Array.isArray(categories) && categories.length > 0
        ? categories
        : [...DEFAULT_DIGITAL_PRODUCT_CATEGORIES];
    const present = Array.from(
      new Set(products.map((p) => p.category).filter(Boolean))
    );
    const merged = [...base];
    for (const c of present) {
      if (!merged.some((m) => m.toLowerCase() === c.toLowerCase())) {
        merged.push(c);
      }
    }
    return merged;
  }, [categories, products]);

  const featuredProducts = useMemo(
    () =>
      filterAndSortDigitalProducts(products, { sort: 'featured' }).filter(
        (p) => p.is_featured
      ),
    [products]
  );

  const visibleProducts = useMemo(
    () =>
      filterAndSortDigitalProducts(products, {
        search,
        category: selectedCategory,
        sort: sortBy,
      }),
    [products, search, selectedCategory, sortBy]
  );

  const handleOpenPurchasedLibrary = () => {
    if (onOpenMyPurchases) {
      onOpenMyPurchases();
    } else {
      navigate('/?tab=my-purchases');
    }
  };

  const getCreditCost = (prod: DigitalProductRecord) =>
    typeof prod.credit_cost === 'number'
      ? prod.credit_cost
      : calculateRedeemCreditsCost(prod.price, creditExchangeRate);

  return (
    <div className="space-y-6 pt-1">
      {/* Storefront Intro Header */}
      <div className="p-5 rounded-2xl bg-card border border-border/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[#E67E22] uppercase tracking-wider">
            <Package className="h-4 w-4" />
            <span>GGD Digital Products</span>
          </div>
          <h3 className="text-lg sm:text-xl font-black text-foreground tracking-tight">
            Digital Products, Templates &amp; Tools
          </h3>
          <p className="text-xs sm:text-sm text-muted-foreground max-w-2xl">
            Browse verified business digital listings and unlock instant access links directly through Redeem Hub using your wallet credits.
          </p>
        </div>

        {isAuthenticated && (
          <Button
            variant="outline"
            onClick={handleOpenPurchasedLibrary}
            className="h-11 px-4 rounded-xl text-xs font-bold border-orange-500/40 text-orange-700 dark:text-orange-300 hover:bg-orange-500/10 shrink-0"
          >
            <BookOpen className="h-4 w-4 mr-1.5 text-[#E67E22]" />
            My Purchased Products
          </Button>
        )}
      </div>

      {/* Featured Strip */}
      {featuredProducts.length > 0 && selectedCategory === 'all' && !search.trim() && (
        <div className="space-y-3">
          <h4 className="text-xs font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-[#E67E22]" />
            Featured Digital Products
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {featuredProducts.slice(0, 2).map((prod) => {
              const creditsRequired = getCreditCost(prod);
              return (
                <Card
                  key={`featured_${prod.id}`}
                  className="rounded-2xl overflow-hidden border border-orange-500/30 bg-gradient-to-br from-card via-card to-orange-500/5 shadow-sm flex flex-col sm:flex-row"
                >
                  <div
                    onClick={() => navigate(`/product/${prod.id}`)}
                    className="sm:w-44 h-44 sm:h-auto shrink-0 bg-muted overflow-hidden cursor-pointer"
                  >
                    {prod.image_url ? (
                      <img
                        src={prod.image_url}
                        alt={prod.title}
                        className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-orange-500/10 text-orange-600">
                        <Package className="h-10 w-10" />
                      </div>
                    )}
                  </div>
                  <div className="p-4 flex flex-col justify-between flex-1 gap-3">
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-semibold text-[#E67E22]">
                        Featured · {prod.category}
                      </p>
                      <h5
                        onClick={() => navigate(`/product/${prod.id}`)}
                        className="font-bold text-sm sm:text-base text-foreground line-clamp-2 cursor-pointer hover:text-[#E67E22] transition-colors"
                      >
                        {prod.title}
                      </h5>
                      <p className="text-xs text-muted-foreground line-clamp-2">
                        {prod.description}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/50">
                      <div>
                        <span className="text-base font-black text-foreground tabular-nums block">
                          {formatNaira(prod.price)}
                        </span>
                        <span className="text-[11px] font-bold text-[#E67E22] flex items-center gap-1">
                          <Coins className="h-3 w-3" />
                          {formatCreditsCost(creditsRequired)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => navigate(`/product/${prod.id}`)}
                          className="h-9 rounded-xl text-xs font-bold"
                        >
                          Details
                        </Button>
                        {prod.is_purchased ? (
                          <Button
                            size="sm"
                            onClick={handleOpenPurchasedLibrary}
                            className="h-9 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Access
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            onClick={() => onBuyNow(prod)}
                            className="h-9 rounded-xl text-xs font-bold bg-[#E67E22] hover:bg-[#cf6e19] text-white"
                          >
                            Buy Now
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Search, Categories & Sort Controls */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search digital products, templates, software, or tools..."
              className="pl-10 h-11 rounded-xl text-xs sm:text-sm"
            />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as DigitalStoreSort)}
            aria-label="Sort digital products"
            className="h-11 rounded-xl border border-input bg-background px-3.5 text-xs sm:text-sm font-semibold min-w-[180px]"
          >
            <option value="featured">Sort: Featured</option>
            <option value="newest">Sort: Newest</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>
        </div>

        {/* Dynamic Category Filter Buttons */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`h-9 px-3.5 rounded-xl text-xs font-bold whitespace-nowrap border transition-colors ${
              selectedCategory === 'all'
                ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-white dark:text-neutral-950'
                : 'bg-card text-muted-foreground border-border hover:text-foreground'
            }`}
          >
            All Categories
          </button>
          {availableCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`h-9 px-3.5 rounded-xl text-xs font-bold whitespace-nowrap border transition-colors ${
                selectedCategory === cat
                  ? 'bg-[#E67E22] text-white border-[#E67E22]'
                  : 'bg-card text-muted-foreground border-border hover:text-foreground'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Product Grid */}
      {visibleProducts.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleProducts.map((prod) => {
            const creditsRequired = getCreditCost(prod);
            return (
              <Card
                key={prod.id}
                className="rounded-2xl overflow-hidden border border-border/80 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow bg-card"
              >
                <div>
                  <div
                    onClick={() => navigate(`/product/${prod.id}`)}
                    className="h-44 w-full overflow-hidden bg-muted relative cursor-pointer"
                  >
                    {prod.image_url ? (
                      <img
                        src={prod.image_url}
                        alt={prod.title}
                        className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-orange-500/10 text-orange-600">
                        <Package className="h-10 w-10" />
                      </div>
                    )}
                    <div className="absolute top-2.5 left-2.5">
                      <Badge className="bg-background/90 text-foreground text-[10px] font-bold border border-border/60 shadow-xs">
                        {prod.category}
                      </Badge>
                    </div>
                  </div>

                  <CardContent className="p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground font-semibold">
                      <span className="truncate flex items-center gap-1">
                        <Store className="h-3.5 w-3.5 text-[#E67E22] shrink-0" />
                        {prod.seller_name || 'Verified Business'}
                      </span>
                      <span className="text-base font-black text-foreground tabular-nums shrink-0">
                        {formatNaira(prod.price)}
                      </span>
                    </div>

                    <h4
                      onClick={() => navigate(`/product/${prod.id}`)}
                      className="font-bold text-sm sm:text-base text-foreground line-clamp-2 cursor-pointer hover:text-[#E67E22] transition-colors"
                    >
                      {prod.title}
                    </h4>

                    <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                      {prod.description}
                    </p>

                    <div className="pt-1.5 border-t border-border/40 flex items-center justify-between text-[11px]">
                      <span className="text-muted-foreground font-medium">Redeem Hub Price</span>
                      <span className="font-bold text-[#E67E22] flex items-center gap-1 tabular-nums">
                        <Coins className="h-3.5 w-3.5" />
                        {formatCreditsCost(creditsRequired)}
                      </span>
                    </div>
                  </CardContent>
                </div>

                <div className="p-4 pt-0 grid grid-cols-2 gap-2">
                  <Button
                    variant="outline"
                    onClick={() => navigate(`/product/${prod.id}`)}
                    className="h-11 rounded-xl text-xs font-bold"
                  >
                    <Eye className="h-3.5 w-3.5 mr-1" />
                    Details
                  </Button>

                  {prod.is_purchased ? (
                    <Button
                      onClick={handleOpenPurchasedLibrary}
                      className="h-11 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      <ExternalLink className="h-3.5 w-3.5 mr-1" />
                      Open Link
                    </Button>
                  ) : (
                    <Button
                      onClick={() => onBuyNow(prod)}
                      className="h-11 rounded-xl text-xs font-bold bg-[#E67E22] hover:bg-[#cf6e19] text-white"
                    >
                      <span>Redeem / Buy</span>
                      <ArrowRight className="h-3.5 w-3.5 ml-1" />
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <div className="text-center py-14 border border-dashed border-border rounded-2xl bg-card space-y-2">
          <Package className="h-10 w-10 text-muted-foreground/40 mx-auto" />
          <p className="text-sm font-bold text-foreground">No Matching Digital Products</p>
          <p className="text-xs text-muted-foreground">
            Try clearing your search, choosing All Categories, or publish a digital product from My Business.
          </p>
        </div>
      )}
    </div>
  );
};

export default DigitalProductsStorefront;
