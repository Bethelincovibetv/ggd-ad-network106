import React, { useState, useEffect, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  Package, Plus, Edit3, Trash2, ShieldCheck, Wallet, CreditCard,
  Loader2, Check, Upload, FileText, Eye, TrendingUp, BookOpen,
  Archive, CheckCircle2, XCircle, Sparkles, Search
} from "lucide-react";
import { toast } from "sonner";
import {
  DIGITAL_PRODUCT_CATEGORIES,
  DIGITAL_PRODUCT_STATUS_META,
  DigitalProductStatus,
  DigitalProductStorageType,
  DigitalSalesSummary,
  formatNaira,
  normalizeProductStatus,
} from "@/lib/digitalProducts";
import {
  DigitalProduct,
  DigitalProductOrder,
  fetchAdminDigitalCatalogAndSales,
  saveDigitalProduct,
  updateDigitalProductStatus,
  deleteDigitalProduct,
  uploadPrivateDigitalPdf,
} from "@/services/digitalProductsService";
import { uploadImageFile } from "@/services/imageUploadService";
import EbookGenerator from "@/components/EbookGenerator";

export const AdminDigitalProductsManager: React.FC = () => {
  const [products, setProducts] = useState<DigitalProduct[]>([]);
  const [orders, setOrders] = useState<DigitalProductOrder[]>([]);
  const [salesSummary, setSalesSummary] = useState<DigitalSalesSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<'catalog' | 'sales'>('catalog');
  const [statusFilter, setStatusFilter] = useState<'all' | DigitalProductStatus>('all');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | 'completed' | 'pending' | 'failed' | 'refunded'>('all');

  // Create / Edit Dialog
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<DigitalProduct | null>(null);
  const [saving, setSaving] = useState(false);

  // Preview Before Publishing Modal
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);

  // Order Inspector Modal
  const [inspectedOrder, setInspectedOrder] = useState<DigitalProductOrder | null>(null);

  // AI Playbook Creator Drawer/Modal
  const [isPlaybookCreatorOpen, setIsPlaybookCreatorOpen] = useState(false);

  // Form Fields
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [longDescription, setLongDescription] = useState('');
  const [whatsIncludedText, setWhatsIncludedText] = useState('');
  const [category, setCategory] = useState<string>(DIGITAL_PRODUCT_CATEGORIES[0]);
  const [tagsText, setTagsText] = useState('');
  const [price, setPrice] = useState('5000');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);

  const [storageType, setStorageType] = useState<DigitalProductStorageType>('uploaded_pdf');
  const [digitalAccessUrl, setDigitalAccessUrl] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileSizeBytes, setFileSizeBytes] = useState(0);
  const [uploadingPdf, setUploadingPdf] = useState(false);

  const [accessInstructions, setAccessInstructions] = useState('');
  const [paymentMethods, setPaymentMethods] = useState<'wallet_only' | 'paystack_only' | 'both'>('both');
  const [status, setStatus] = useState<DigitalProductStatus>('draft');
  const [isFeatured, setIsFeatured] = useState(false);

  const loadData = async () => {
    setLoading(true);
    const { products: prods, salesSummary: summary, orders: ords } = await fetchAdminDigitalCatalogAndSales();
    setProducts(prods);
    setSalesSummary(summary);
    setOrders(ords);
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return products.filter((p) => {
      const pStatus = normalizeProductStatus(p.status, p.is_active);
      if (statusFilter !== 'all' && pStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q)
      );
    });
  }, [products, statusFilter, catalogSearch]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => (orderStatusFilter === 'all' ? true : o.status === orderStatusFilter));
  }, [orders, orderStatusFilter]);

  const handleOpenCreate = () => {
    setEditingProduct(null);
    setTitle('');
    setDescription('');
    setLongDescription('');
    setWhatsIncludedText('Full PDF business playbook\nStep-by-step action checklist\nInstant digital delivery after confirmation');
    setCategory(DIGITAL_PRODUCT_CATEGORIES[0]);
    setTagsText('playbook, pdf, business');
    setPrice('5000');
    setImageUrl('https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=1200&auto=format&fit=crop');
    setStorageType('uploaded_pdf');
    setDigitalAccessUrl('');
    setFileName('');
    setFileSizeBytes(0);
    setAccessInstructions('Your PDF playbook is unlocked in My Purchased Products for instant viewing and download.');
    setPaymentMethods('both');
    setStatus('draft');
    setIsFeatured(false);
    setIsDialogOpen(true);
  };

  const handleOpenEdit = (p: DigitalProduct) => {
    setEditingProduct(p);
    setTitle(p.title);
    setDescription(p.description || '');
    setLongDescription(p.long_description || '');
    setWhatsIncludedText(Array.isArray(p.whats_included) ? p.whats_included.join('\n') : '');
    setCategory(p.category || DIGITAL_PRODUCT_CATEGORIES[0]);
    setTagsText(Array.isArray(p.tags) ? p.tags.join(', ') : '');
    setPrice(String(p.price));
    setImageUrl(p.image_url || '');
    setStorageType(p.storage_type || 'uploaded_pdf');
    setDigitalAccessUrl(p.digital_access_url || '');
    setFileName(p.file_name || '');
    setFileSizeBytes(Number(p.file_size_bytes) || 0);
    setAccessInstructions(p.access_instructions || '');
    setPaymentMethods(p.payment_methods || 'both');
    setStatus(normalizeProductStatus(p.status, p.is_active));
    setIsFeatured(Boolean(p.is_featured));
    setIsDialogOpen(true);
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    try {
      const uploadedUrl = await uploadImageFile(file, 'products');
      setImageUrl(uploadedUrl);
      toast.success('Cover image uploaded');
    } catch (err: any) {
      toast.error(err?.message || 'Cover image upload failed');
    } finally {
      setUploadingCover(false);
    }
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      toast.error('Please select a valid .pdf document.');
      return;
    }

    setUploadingPdf(true);
    try {
      const res = await uploadPrivateDigitalPdf(file.name, file);
      if (res.success && res.file_ref) {
        setStorageType('uploaded_pdf');
        setDigitalAccessUrl(res.file_ref);
        setFileName(res.file_name || file.name);
        setFileSizeBytes(res.file_size_bytes || file.size);
        toast.success('PDF uploaded privately to Digital Store storage');
      } else {
        toast.error(res.error || 'Could not upload PDF');
      }
    } catch (err: any) {
      toast.error(err?.message || 'PDF upload failed');
    } finally {
      setUploadingPdf(false);
    }
  };

  const handleSave = async (targetStatus: DigitalProductStatus) => {
    if (!title.trim()) {
      toast.error('Product title is required.');
      return;
    }
    const numPrice = Number(price);
    if (!Number.isFinite(numPrice) || numPrice < 0) {
      toast.error('Enter a valid price in Nigerian Naira (₦).');
      return;
    }
    if (targetStatus === 'published' && !digitalAccessUrl.trim()) {
      toast.error('Attach a PDF file or Google Drive link before publishing.');
      return;
    }

    setSaving(true);
    try {
      const whatsIncluded = whatsIncludedText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      const tags = tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const res = await saveDigitalProduct({
        id: editingProduct ? editingProduct.id : undefined,
        title: title.trim(),
        description: description.trim(),
        long_description: longDescription.trim() || description.trim(),
        whats_included: whatsIncluded,
        category,
        tags,
        price: numPrice,
        image_url: imageUrl.trim(),
        storage_type: storageType,
        digital_access_url: digitalAccessUrl.trim(),
        file_name: fileName.trim(),
        file_size_bytes: fileSizeBytes,
        access_instructions: accessInstructions.trim(),
        payment_methods: paymentMethods,
        status: targetStatus,
        is_active: targetStatus === 'published',
        is_featured: isFeatured,
      });

      if (res.success) {
        toast.success(
          editingProduct
            ? `Updated "${title.trim()}" (${DIGITAL_PRODUCT_STATUS_META[targetStatus].label})`
            : `Saved "${title.trim()}" (${DIGITAL_PRODUCT_STATUS_META[targetStatus].label})`
        );
        setIsDialogOpen(false);
        setIsPreviewOpen(false);
        await loadData();
      } else {
        toast.error(res.error || 'Could not save digital product');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Error saving digital product');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (p: DigitalProduct, nextStatus: DigitalProductStatus) => {
    const res = await updateDigitalProductStatus(p.id, nextStatus);
    if (res.success) {
      toast.success(`"${p.title}" moved to ${DIGITAL_PRODUCT_STATUS_META[nextStatus].label}`);
      loadData();
    } else {
      toast.error(res.error || 'Failed to update status');
    }
  };

  const handleDelete = async (p: DigitalProduct) => {
    if (!confirm(`Delete or archive "${p.title}"? Existing buyers will keep access if it has confirmed sales.`)) {
      return;
    }
    const res = await deleteDigitalProduct(p.id);
    if (res.success) {
      toast.success(res.message || 'Product removed');
      loadData();
    } else {
      toast.error(res.error || 'Could not remove product');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <Card className="rounded-2xl border-border/80 bg-gradient-to-br from-card via-card to-orange-500/5 shadow-sm">
        <CardHeader className="p-5 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-orange-600">
                <ShieldCheck className="h-4 w-4" />
                <span>Admin Digital Products Store · Private PDF Delivery</span>
              </div>
              <CardTitle className="text-xl sm:text-2xl font-black text-foreground tracking-tight">
                Digital Products &amp; Playbooks Store
              </CardTitle>
              <CardDescription className="text-xs sm:text-sm text-muted-foreground max-w-2xl">
                Publish admin-owned PDF playbooks, blueprints, and digital resources. Regular users purchase with Naira Wallet or Paystack and unlock protected access in their dashboard.
              </CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                variant="outline"
                onClick={() => setIsPlaybookCreatorOpen(true)}
                className="h-11 px-4 rounded-xl text-xs font-bold border-orange-500/40 text-orange-700 dark:text-orange-300 hover:bg-orange-500/10"
              >
                <Sparkles className="h-4 w-4 mr-1.5 text-[#E67E22]" />
                AI Playbook Creator
              </Button>
              <Button
                onClick={handleOpenCreate}
                className="h-11 px-5 rounded-xl bg-[#E67E22] hover:bg-[#cf6e19] text-white font-bold text-xs sm:text-sm shadow-sm"
              >
                <Plus className="h-4 w-4 mr-1.5" />
                Add Digital Product
              </Button>
            </div>
          </div>

          {/* Primary Navigation Tabs */}
          <div className="flex items-center gap-2 pt-4 mt-4 border-t border-border/60">
            <button
              type="button"
              onClick={() => setActiveTab('catalog')}
              className={`h-10 px-4 rounded-xl text-xs font-bold transition-colors ${
                activeTab === 'catalog'
                  ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                  : 'bg-muted/60 text-muted-foreground hover:text-foreground'
              }`}
            >
              Product Catalog ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('sales')}
              className={`h-10 px-4 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 ${
                activeTab === 'sales'
                  ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950'
                  : 'bg-muted/60 text-muted-foreground hover:text-foreground'
              }`}
            >
              <TrendingUp className="h-3.5 w-3.5" />
              Sales &amp; Orders ({salesSummary?.confirmedOrdersCount ?? 0})
            </button>
          </div>
        </CardHeader>
      </Card>

      {/* TAB 1: CATALOG */}
      {activeTab === 'catalog' && (
        <div className="space-y-4">
          {/* Status Filter & Search Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'published', 'draft', 'unpublished', 'archived'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`h-9 px-3.5 rounded-lg text-xs font-bold capitalize border transition-colors ${
                    statusFilter === st
                      ? 'bg-[#E67E22] text-white border-[#E67E22]'
                      : 'bg-card text-muted-foreground border-border hover:text-foreground'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Search playbooks..."
                className="pl-9 h-10 rounded-xl text-xs"
              />
            </div>
          </div>

          {loading ? (
            <div className="flex flex-col items-center justify-center py-14 space-y-3">
              <Loader2 className="h-8 w-8 text-[#E67E22] animate-spin" />
              <p className="text-xs text-muted-foreground font-semibold">Loading digital catalog...</p>
            </div>
          ) : filteredCatalog.length === 0 ? (
            <div className="text-center p-12 bg-card rounded-2xl border border-dashed border-border space-y-3">
              <Package className="h-10 w-10 text-muted-foreground/50 mx-auto" />
              <h3 className="text-base font-bold text-foreground">No digital products match this filter</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                Create a new playbook listing or switch your status filter above.
              </p>
              <Button onClick={handleOpenCreate} variant="outline" className="rounded-xl text-xs font-bold">
                <Plus className="h-4 w-4 mr-1" /> Add Digital Product
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredCatalog.map((p) => {
                const pStatus = normalizeProductStatus(p.status, p.is_active);
                const statusMeta = DIGITAL_PRODUCT_STATUS_META[pStatus];
                const productStats = salesSummary?.productSalesMap?.[p.id];

                return (
                  <Card key={p.id} className="rounded-2xl border-border/80 shadow-xs overflow-hidden flex flex-col justify-between">
                    <div>
                      <div className="h-40 w-full relative overflow-hidden bg-slate-900">
                        <img src={p.image_url} alt={p.title} className="w-full h-full object-cover" />
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-3 flex items-end justify-between">
                          <span className="text-white/90 text-[11px] font-semibold">
                            {p.category} · v{p.file_version || 1}
                          </span>
                          <span className="text-white font-black text-base tabular-nums">
                            {formatNaira(p.price)}
                          </span>
                        </div>
                      </div>

                      <CardContent className="p-4 sm:p-5 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-bold text-base text-foreground line-clamp-1">{p.title}</h3>
                          <span className={`shrink-0 text-[11px] font-bold px-2 py-0.5 rounded-md border ${statusMeta.toneClass}`}>
                            {statusMeta.label}
                          </span>
                        </div>

                        <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                          {p.description}
                        </p>

                        {/* Metadata line without badge overload */}
                        <div className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 border-t border-border/50">
                          <span className="font-semibold text-foreground">
                            {p.storage_type === 'google_drive' ? 'Google Drive Proxy' : 'Private Server PDF'}
                          </span>
                          <span>·</span>
                          <span>
                            {p.payment_methods === 'wallet_only'
                              ? 'Wallet Only'
                              : p.payment_methods === 'paystack_only'
                              ? 'Paystack Only'
                              : 'Wallet & Paystack'}
                          </span>
                          <span>·</span>
                          <span className="tabular-nums font-semibold text-foreground">
                            {productStats?.salesCount || 0} sold ({formatNaira(productStats?.revenueNaira || 0)})
                          </span>
                        </div>
                      </CardContent>
                    </div>

                    <div className="px-4 py-3 bg-muted/20 border-t border-border/50 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {pStatus !== 'published' ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleQuickStatus(p, 'published')}
                            className="h-8 rounded-lg text-[11px] font-bold text-emerald-700 border-emerald-300"
                          >
                            Publish
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleQuickStatus(p, 'unpublished')}
                            className="h-8 rounded-lg text-[11px] font-bold"
                          >
                            Unpublish
                          </Button>
                        )}
                        {pStatus !== 'archived' && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleQuickStatus(p, 'archived')}
                            className="h-8 rounded-lg text-[11px] text-muted-foreground"
                            title="Archive"
                          >
                            <Archive className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleOpenEdit(p)}
                          className="h-8 rounded-lg text-[11px] font-bold"
                        >
                          <Edit3 className="h-3.5 w-3.5 mr-1" /> Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleDelete(p)}
                          className="h-8 rounded-lg text-[11px] font-bold text-red-600 border-red-200 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SALES & ORDERS OVERVIEW */}
      {activeTab === 'sales' && (
        <div className="space-y-6">
          {/* KPI Grid (confirmed purchases only) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <Card className="rounded-2xl border-border/80">
              <CardContent className="p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Published Products</p>
                <p className="text-2xl font-black text-foreground mt-1 tabular-nums">
                  {salesSummary?.totalPublishedProducts ?? 0}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  of {salesSummary?.totalCatalogProducts ?? 0} total listings
                </p>
              </CardContent>
            </Card>
            <Card className="rounded-2xl border-border/80">
              <CardContent className="p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Confirmed Purchases</p>
                <p className="text-2xl font-black text-foreground mt-1 tabular-nums">
                  {salesSummary?.confirmedOrdersCount ?? 0}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {salesSummary?.walletOrdersCount ?? 0} Wallet · {salesSummary?.paystackOrdersCount ?? 0} Paystack
                </p>
              </CardContent>
            </Card>
            <Card className="rounded-2xl border-border/80">
              <CardContent className="p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Confirmed Revenue</p>
                <p className="text-2xl font-black text-[#E67E22] mt-1 tabular-nums">
                  {formatNaira(salesSummary?.totalConfirmedRevenueNaira ?? 0)}
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5">Completed orders only</p>
              </CardContent>
            </Card>
            <Card className="rounded-2xl border-border/80">
              <CardContent className="p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Top Playbook</p>
                <p className="text-sm font-bold text-foreground mt-1 line-clamp-1">
                  {salesSummary?.bestSellingPlaybooks?.[0]?.productTitle || 'No confirmed sales yet'}
                </p>
                <p className="text-[11px] text-muted-foreground mt-1 tabular-nums">
                  {salesSummary?.bestSellingPlaybooks?.[0]
                    ? `${salesSummary.bestSellingPlaybooks[0].salesCount} sold · ${formatNaira(salesSummary.bestSellingPlaybooks[0].revenueNaira)}`
                    : '—'}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Best-Selling Playbooks */}
          {salesSummary && salesSummary.bestSellingPlaybooks.length > 0 && (
            <Card className="rounded-2xl border-border/80">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold">Best-Selling Playbooks</CardTitle>
              </CardHeader>
              <CardContent className="divide-y divide-border/60">
                {salesSummary.bestSellingPlaybooks.map((item, idx) => (
                  <div key={item.productId} className="py-2.5 flex items-center justify-between text-xs sm:text-sm">
                    <span className="font-semibold text-foreground truncate pr-4">
                      {idx + 1}. {item.productTitle}
                    </span>
                    <span className="shrink-0 font-bold tabular-nums text-muted-foreground">
                      {item.salesCount} orders · <span className="text-foreground">{formatNaira(item.revenueNaira)}</span>
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Orders List */}
          <Card className="rounded-2xl border-border/80">
            <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <CardTitle className="text-sm font-bold">Recent Digital Store Orders</CardTitle>
                <CardDescription className="text-xs">Click any order row to inspect full transaction details.</CardDescription>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['all', 'completed', 'pending', 'failed', 'refunded'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setOrderStatusFilter(s)}
                    className={`h-8 px-3 rounded-lg text-[11px] font-bold capitalize border ${
                      orderStatusFilter === s
                        ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-white dark:text-neutral-950'
                        : 'bg-background text-muted-foreground border-border'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {filteredOrders.length === 0 ? (
                <div className="text-center py-10 text-xs text-muted-foreground">
                  No orders found for this status.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-muted/40 text-muted-foreground uppercase text-[10px]">
                      <tr>
                        <th className="px-4 py-3">Product</th>
                        <th className="px-4 py-3">Customer</th>
                        <th className="px-4 py-3">Method</th>
                        <th className="px-4 py-3">Amount</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {filteredOrders.map((ord) => (
                        <tr
                          key={ord.orderId}
                          onClick={() => setInspectedOrder(ord)}
                          className="hover:bg-muted/30 cursor-pointer transition-colors"
                        >
                          <td className="px-4 py-3 font-semibold text-foreground max-w-[200px] truncate">
                            {ord.productTitle}
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">
                            {ord.userEmail || ord.userId.slice(0, 12)}
                          </td>
                          <td className="px-4 py-3 capitalize font-medium">{ord.paymentMethod}</td>
                          <td className="px-4 py-3 font-bold tabular-nums">{formatNaira(ord.amount)}</td>
                          <td className="px-4 py-3 capitalize font-semibold">
                            <span className={ord.status === 'completed' ? 'text-emerald-600' : 'text-amber-600'}>
                              {ord.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-muted-foreground tabular-nums">
                            {new Date(ord.purchasedAt).toLocaleDateString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* CREATE / EDIT DIGITAL PRODUCT MODAL */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 rounded-2xl">
          <DialogHeader className="text-left border-b pb-3">
            <DialogTitle className="text-lg font-black">
              {editingProduct ? `Edit: ${editingProduct.title}` : 'Create New Digital Product'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Configure pricing, private PDF upload or Google Drive file source, and publishing visibility.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div>
              <label className="text-xs font-bold block mb-1">Product Title *</label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., WhatsApp Closing & Growth Playbook"
                className="rounded-xl text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-bold block mb-1">Price (₦ Naira) *</label>
                <Input
                  type="number"
                  min="0"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="rounded-xl text-sm font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="text-xs font-bold block mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full h-10 rounded-xl border border-input bg-background px-3 text-xs font-medium"
                >
                  {DIGITAL_PRODUCT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold block mb-1">Listing Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as DigitalProductStatus)}
                  className="w-full h-10 rounded-xl border border-input bg-background px-3 text-xs font-medium"
                >
                  <option value="draft">Draft (Hidden)</option>
                  <option value="published">Published (Live)</option>
                  <option value="unpublished">Unpublished</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
            </div>

            {/* Cover Image Upload + URL */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div>
                <label className="text-xs font-bold block mb-1">Cover Image URL</label>
                <Input
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="https://..."
                  className="rounded-xl text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-bold block mb-1">Or Upload Cover Image</label>
                <label className="flex items-center justify-center gap-2 h-10 px-3 rounded-xl border border-dashed border-border hover:border-[#E67E22] cursor-pointer text-xs font-semibold">
                  {uploadingCover ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4 text-[#E67E22]" />}
                  <span>{uploadingCover ? 'Uploading...' : 'Choose Cover Image'}</span>
                  <input type="file" accept="image/*" className="hidden" onChange={handleCoverUpload} />
                </label>
              </div>
            </div>

            <div>
              <label className="text-xs font-bold block mb-1">Short Description</label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                placeholder="Concise benefit summary shown on storefront cards..."
                className="rounded-xl text-xs"
              />
            </div>

            <div>
              <label className="text-xs font-bold block mb-1">Full Curriculum / Playbook Overview</label>
              <Textarea
                value={longDescription}
                onChange={(e) => setLongDescription(e.target.value)}
                rows={3}
                placeholder="Complete details displayed on the Product Details page..."
                className="rounded-xl text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold block mb-1">What&apos;s Included (one item per line)</label>
                <Textarea
                  value={whatsIncludedText}
                  onChange={(e) => setWhatsIncludedText(e.target.value)}
                  rows={3}
                  className="rounded-xl text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-bold block mb-1">Tags (comma-separated)</label>
                <Textarea
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  rows={3}
                  placeholder="whatsapp, sales, copywriting"
                  className="rounded-xl text-xs"
                />
              </div>
            </div>

            {/* SECURE PDF FILE SOURCE */}
            <div className="p-4 rounded-2xl bg-muted/40 border border-border space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <p className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
                  <FileText className="h-4 w-4 text-[#E67E22]" />
                  Digital PDF / Drive File Source (Stored Privately)
                </p>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setStorageType('uploaded_pdf')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                      storageType === 'uploaded_pdf' ? 'bg-neutral-900 text-white border-neutral-900' : 'bg-background border-border'
                    }`}
                  >
                    Upload PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setStorageType('google_drive')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                      storageType === 'google_drive' ? 'bg-neutral-900 text-white border-neutral-900' : 'bg-background border-border'
                    }`}
                  >
                    Google Drive ID / Link
                  </button>
                </div>
              </div>

              {storageType === 'uploaded_pdf' ? (
                <div className="space-y-2">
                  <label className="flex items-center justify-center gap-2 h-12 px-4 rounded-xl border-2 border-dashed border-orange-500/40 bg-background hover:bg-orange-500/5 cursor-pointer text-xs font-bold">
                    {uploadingPdf ? <Loader2 className="h-4 w-4 animate-spin text-[#E67E22]" /> : <Upload className="h-4 w-4 text-[#E67E22]" />}
                    <span>{uploadingPdf ? 'Uploading private PDF...' : 'Upload PDF Playbook (.pdf)'}</span>
                    <input type="file" accept="application/pdf,.pdf" className="hidden" onChange={handlePdfUpload} />
                  </label>
                  {digitalAccessUrl && (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                      Attached private PDF: {fileName || digitalAccessUrl} {fileSizeBytes > 0 ? `(${Math.round(fileSizeBytes / 1024)} KB)` : ''}
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Input
                    value={digitalAccessUrl}
                    onChange={(e) => setDigitalAccessUrl(e.target.value)}
                    placeholder="Paste private Google Drive File ID or Drive link..."
                    className="rounded-xl text-xs bg-background"
                  />
                  <p className="text-[10px] text-muted-foreground">
                    Streamed strictly through the backend proxy to verified buyers. Raw Drive links are never exposed publicly.
                  </p>
                </div>
              )}

              {editingProduct && (
                <p className="text-[10px] text-muted-foreground">
                  Replacing an existing PDF increments the file version automatically and preserves access for existing buyers.
                </p>
              )}

              <div>
                <label className="text-xs font-bold block mb-1">Access Instructions Shown to Buyers</label>
                <Textarea
                  value={accessInstructions}
                  onChange={(e) => setAccessInstructions(e.target.value)}
                  rows={2}
                  className="rounded-xl text-xs bg-background"
                />
              </div>
            </div>

            {/* Allowed Payment Methods & Featured Toggle */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {([
                { id: 'both', label: 'Wallet & Paystack', icon: Check },
                { id: 'wallet_only', label: 'Wallet Only', icon: Wallet },
                { id: 'paystack_only', label: 'Paystack Only', icon: CreditCard },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPaymentMethods(opt.id)}
                  className={`p-3 rounded-xl border text-left text-xs font-bold flex items-center gap-2 ${
                    paymentMethods === opt.id ? 'border-[#E67E22] bg-orange-500/10 text-foreground' : 'border-border'
                  }`}
                >
                  <opt.icon className="h-4 w-4 text-[#E67E22]" />
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-muted/40 border border-border/50">
              <div>
                <p className="text-xs font-bold text-foreground">Featured Playbook</p>
                <p className="text-[10px] text-muted-foreground">Highlight in the Digital Products Storefront header strip</p>
              </div>
              <Switch checked={isFeatured} onCheckedChange={setIsFeatured} />
            </div>

            <div className="flex flex-wrap gap-2 pt-3 border-t">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsPreviewOpen(true)}
                className="h-11 rounded-xl text-xs font-bold"
              >
                <Eye className="h-4 w-4 mr-1.5" /> Preview
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => handleSave('draft')}
                className="h-11 rounded-xl text-xs font-bold flex-1"
              >
                Save as Draft
              </Button>
              <Button
                type="button"
                disabled={saving}
                onClick={() => handleSave(status === 'draft' ? 'published' : status)}
                className="h-11 rounded-xl bg-[#E67E22] hover:bg-[#cf6e19] text-white font-bold text-xs flex-1"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : null}
                {editingProduct && status !== 'draft' ? 'Save Changes' : 'Publish to Store'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* PREVIEW BEFORE PUBLISHING MODAL */}
      <Dialog open={isPreviewOpen} onOpenChange={setIsPreviewOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black">Customer Storefront Preview</DialogTitle>
            <DialogDescription className="text-xs">
              This is how shoppers see your product card and pricing before checkout.
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-2xl border border-border overflow-hidden bg-card">
            <div className="h-44 w-full bg-slate-900 relative">
              {imageUrl && <img src={imageUrl} alt={title} className="w-full h-full object-cover" />}
            </div>
            <div className="p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{category}</span>
                <span className="font-black text-base text-[#E67E22] tabular-nums">
                  {formatNaira(Number(price) || 0)}
                </span>
              </div>
              <h4 className="font-bold text-base">{title || 'Untitled Digital Playbook'}</h4>
              <p className="text-xs text-muted-foreground">{description || 'No description entered yet.'}</p>
              {whatsIncludedText.trim() && (
                <ul className="text-xs space-y-1 pt-2 border-t border-border/50">
                  {whatsIncludedText.split('\n').filter(Boolean).map((line, i) => (
                    <li key={i} className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ORDER DETAIL INSPECTOR DIALOG */}
      <Dialog open={Boolean(inspectedOrder)} onOpenChange={(o) => !o && setInspectedOrder(null)}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black">Order Details</DialogTitle>
            <DialogDescription className="text-xs font-mono">
              {inspectedOrder?.orderId}
            </DialogDescription>
          </DialogHeader>
          {inspectedOrder && (
            <div className="space-y-3 text-xs">
              <div className="p-3.5 rounded-xl bg-muted/40 space-y-2">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Playbook</span>
                  <span className="font-bold text-right">{inspectedOrder.productTitle}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Customer</span>
                  <span className="font-semibold">{inspectedOrder.userEmail || inspectedOrder.userId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Amount Paid</span>
                  <span className="font-black text-[#E67E22] tabular-nums">{formatNaira(inspectedOrder.amount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Payment Method</span>
                  <span className="capitalize font-semibold">{inspectedOrder.paymentMethod}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Transaction Ref</span>
                  <span className="font-mono text-[11px]">
                    {inspectedOrder.paymentReference || inspectedOrder.paystackReference || inspectedOrder.orderId}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Status</span>
                  <span className="capitalize font-bold text-emerald-600">{inspectedOrder.status}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Entitled File Version</span>
                  <span className="font-semibold">v{inspectedOrder.entitledFileVersion || 1}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Date</span>
                  <span>{new Date(inspectedOrder.purchasedAt).toLocaleString()}</span>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* AI PLAYBOOK CREATOR MODAL */}
      <Dialog open={isPlaybookCreatorOpen} onOpenChange={setIsPlaybookCreatorOpen}>
        <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-black flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-[#E67E22]" />
              AI Playbook Content Creator
            </DialogTitle>
            <DialogDescription className="text-xs">
              Generate your business playbook with AI, export as PDF, and publish or save directly to the Digital Products Store.
            </DialogDescription>
          </DialogHeader>
          <EbookGenerator />
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminDigitalProductsManager;
