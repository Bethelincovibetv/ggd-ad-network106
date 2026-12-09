import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Package, Search, ArrowRight, CheckCircle2, BookOpen,
  Sparkles, FileText, Eye, Download
} from "lucide-react";
import {
  DIGITAL_PRODUCT_CATEGORIES,
  DigitalStoreSort,
  filterAndSortDigitalProducts,
  formatNaira,
} from "@/lib/digitalProducts";
import { DigitalProduct } from "@/services/digitalProductsService";

interface DigitalProductsStorefrontProps {
  products: DigitalProduct[];
  onBuyNow: (product: DigitalProduct) => void;
  onOpenMyPurchases?: () => void;
  isAuthenticated?: boolean;
}

export const DigitalProductsStorefront: React.FC<DigitalProductsStorefrontProps> = ({
  products,
  onBuyNow,
  onOpenMyPurchases,
  isAuthenticated,
}) => {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [sortBy, setSortBy] = useState<DigitalStoreSort>('newest');

  const availableCategories = useMemo(() => {
    const present = new Set(products.map((p) => p.category).filter(Boolean));
    const ordered = DIGITAL_PRODUCT_CATEGORIES.filter((c) => present.has(c));
    for (const p of present) {
      if (!ordered.includes(p as any)) ordered.push(p as any);
    }
    return ordered;
  }, [products]);

  const featuredProducts = useMemo(
    () =>
      filterAndSortDigitalProducts(products, { publishedOnly: true }).filter(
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
        publishedOnly: true,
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

  return (
    <div className="space-y-6 pt-1">
      {/* Storefront Intro Header */}
      <div className="p-5 rounded-2xl bg-card border border-border/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[#E67E22] uppercase tracking-wider">
            <Package className="h-4 w-4" />
            <span>GGD Official Store · Digital Products</span>
          </div>
          <h3 className="text-lg sm:text-xl font-black text-foreground tracking-tight">
            Business Playbooks &amp; Growth Toolkits
          </h3>
          <p className="text-xs sm:text-sm text-muted-foreground max-w-2xl">
            Official PDF playbooks, ad copy vaults, and business blueprints published by GGD. Pay seamlessly with your Naira Wallet or Paystack and unlock instant PDF access.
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

      {/* Featured Playbooks Strip (when browsing unfiltered) */}
      {featuredProducts.length > 0 && selectedCategory === 'all' && !search.trim() && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[#E67E22]" />
              Featured Playbooks
            </h4>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {featuredProducts.slice(0, 2).map((prod) => (
              <Card
                key={`featured_${prod.id}`}
                className="rounded-2xl overflow-hidden border border-orange-500/30 bg-gradient-to-br from-card via-card to-orange-500/5 shadow-sm flex flex-col sm:flex-row"
              >
                <div
                  onClick={() => navigate(`/product/${prod.id}`)}
                  className="sm:w-44 h-44 sm:h-auto shrink-0 bg-slate-900 overflow-hidden cursor-pointer"
                >
                  <img
                    src={prod.image_url}
                    alt={prod.title}
                    className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                  />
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
                    <span className="text-base font-black text-foreground tabular-nums">
                      {formatNaira(prod.price)}
                    </span>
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
                          <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Access PDF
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
            ))}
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
              placeholder="Search business playbooks, templates, or topics..."
              className="pl-10 h-11 rounded-xl text-xs sm:text-sm"
            />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as DigitalStoreSort)}
            aria-label="Sort digital products"
            className="h-11 rounded-xl border border-input bg-background px-3.5 text-xs sm:text-sm font-semibold min-w-[180px]"
          >
            <option value="newest">Sort: Newest</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>
        </div>

        {/* Category Filter Buttons */}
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
          {visibleProducts.map((prod) => (
            <Card
              key={prod.id}
              className="rounded-2xl overflow-hidden border border-border/80 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow bg-card"
            >
              <div>
                <div
                  onClick={() => navigate(`/product/${prod.id}`)}
                  className="h-44 w-full overflow-hidden bg-slate-900 relative cursor-pointer"
                >
                  <img
                    src={
                      prod.image_url ||
                      'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=1200&auto=format&fit=crop'
                    }
                    alt={prod.title}
                    className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                  />
                </div>

                <CardContent className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground font-semibold">
                    <span className="truncate flex items-center gap-1">
                      <FileText className="h-3.5 w-3.5 text-[#E67E22] shrink-0" />
                      {prod.category || 'Business Playbooks'}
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

                  <p className="text-[11px] text-muted-foreground pt-1 border-t border-border/40">
                    {prod.payment_methods === 'wallet_only'
                      ? 'Naira Wallet Checkout'
                      : prod.payment_methods === 'paystack_only'
                      ? 'Paystack Checkout'
                      : 'Wallet & Paystack Accepted'}
                  </p>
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
                    <Download className="h-3.5 w-3.5 mr-1" />
                    Access PDF
                  </Button>
                ) : (
                  <Button
                    onClick={() => onBuyNow(prod)}
                    className="h-11 rounded-xl text-xs font-bold bg-[#E67E22] hover:bg-[#cf6e19] text-white"
                  >
                    <span>Buy Now</span>
                    <ArrowRight className="h-3.5 w-3.5 ml-1" />
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <div className="text-center py-14 border border-dashed border-border rounded-2xl bg-card space-y-2">
          <Package className="h-10 w-10 text-muted-foreground/40 mx-auto" />
          <p className="text-sm font-bold text-foreground">No Matching Digital Products</p>
          <p className="text-xs text-muted-foreground">
            Try clearing your search or selecting All Categories.
          </p>
        </div>
      )}
    </div>
  );
};

export default DigitalProductsStorefront;
