import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Package, Plus, Upload, Link2, FileUp, Loader2, Trash2,
  Edit3, CheckCircle2, EyeOff, ExternalLink, Coins, Sparkles, X
} from "lucide-react";
import { toast } from "sonner";
import {
  AdminDigitalProductRecord,
  DEFAULT_DIGITAL_PRODUCT_CATEGORIES,
  calculateRedeemCreditsCost,
  formatCreditsCost,
  formatNaira,
  isValidDigitalAccessUrl,
} from "@/lib/digitalProducts";
import {
  createAdminDigitalProduct,
  deleteAdminDigitalProduct,
  fetchAdminDigitalProducts,
  updateAdminDigitalProduct,
  uploadAdminDigitalFile,
} from "@/services/digitalProductsService";
import { uploadImageFile } from "@/services/imageUploadService";
import { DEFAULT_RATES } from "@/utils/conversionRates";

export const AdminDigitalProductsPanel: React.FC = () => {
  const [products, setProducts] = useState<AdminDigitalProductRecord[]>([]);
  const [categories, setCategories] = useState<string[]>([...DEFAULT_DIGITAL_PRODUCT_CATEGORIES]);
  const [creditRate, setCreditRate] = useState<number>(DEFAULT_RATES.nairaPerGgg);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Create / Edit Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [longDescription, setLongDescription] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState<string>(DEFAULT_DIGITAL_PRODUCT_CATEGORIES[0]);
  const [imageUrl, setImageUrl] = useState('');
  const [deliveryType, setDeliveryType] = useState<'link' | 'file'>('link');
  const [accessUrl, setAccessUrl] = useState('');
  const [fileKey, setFileKey] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileMime, setFileMime] = useState<string | null>(null);
  const [fileSize, setFileSize] = useState<number | null>(null);
  const [accessInstructions, setAccessInstructions] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [isFeatured, setIsFeatured] = useState(false);

  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await fetchAdminDigitalProducts();
      if (res.success) {
        setProducts(res.products || []);
        const cats = res.categories?.length ? res.categories : [...DEFAULT_DIGITAL_PRODUCT_CATEGORIES];
        setCategories(cats);
        setCategory((prev) => (cats.includes(prev) ? prev : cats[0]));
        setCreditRate(res.creditExchangeRate || DEFAULT_RATES.nairaPerGgg);
      } else {
        toast.error(res.error || 'Could not load admin digital products');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setLongDescription('');
    setPrice('');
    setCategory(categories[0] || DEFAULT_DIGITAL_PRODUCT_CATEGORIES[0]);
    setImageUrl('');
    setDeliveryType('link');
    setAccessUrl('');
    setFileKey(null);
    setFileName(null);
    setFileMime(null);
    setFileSize(null);
    setAccessInstructions('');
    setIsActive(true);
    setIsFeatured(false);
  };

  const handleStartEdit = (prod: AdminDigitalProductRecord) => {
    setEditingId(prod.id);
    setTitle(prod.title || '');
    setDescription(prod.description || '');
    setLongDescription(prod.long_description || '');
    setPrice(String(prod.price ?? 0));
    setCategory(prod.category || categories[0] || DEFAULT_DIGITAL_PRODUCT_CATEGORIES[0]);
    setImageUrl(prod.image_url || '');
    setDeliveryType(prod.deliveryType === 'file' ? 'file' : 'link');
    setAccessUrl(prod.deliveryType === 'link' ? prod.accessUrl || '' : '');
    setFileKey(prod.fileKey || null);
    setFileName(prod.fileName || null);
    setFileMime(prod.fileMime || null);
    setFileSize(prod.fileSize || null);
    setAccessInstructions(prod.accessInstructions || '');
    setIsActive(Boolean(prod.isActive));
    setIsFeatured(Boolean(prod.isFeatured));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const url = await uploadImageFile(file, 'products');
      if (url) {
        setImageUrl(url);
        toast.success('Product cover image uploaded!');
      } else {
        toast.error('Failed to upload image');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Could not upload cover image');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const handleDigitalFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFile(true);
    try {
      const res = await uploadAdminDigitalFile(file);
      if (res.success && res.fileKey) {
        setDeliveryType('file');
        setFileKey(res.fileKey);
        setFileName(res.fileName || file.name);
        setFileMime(res.fileMime || file.type || 'application/octet-stream');
        setFileSize(res.fileSize || file.size);
        toast.success(`Digital file "${res.fileName || file.name}" uploaded securely!`);
      } else {
        toast.error(res.error || 'Could not upload digital file');
      }
    } finally {
      setUploadingFile(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error('Please enter a digital product title.');
      return;
    }
    if (!description.trim()) {
      toast.error('Please enter a short product description.');
      return;
    }

    const numericPrice = Math.max(0, Number(price) || 0);

    if (deliveryType === 'link') {
      if (!isValidDigitalAccessUrl(accessUrl)) {
        toast.error('Please enter a valid access URL starting with https:// or http://.');
        return;
      }
    } else if (!fileKey) {
      toast.error('Please upload a digital file (PDF, ZIP, DOCX, etc.) first.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        long_description: longDescription.trim() || undefined,
        category: category.trim() || DEFAULT_DIGITAL_PRODUCT_CATEGORIES[0],
        price: numericPrice,
        image_url: imageUrl.trim(),
        deliveryType,
        accessUrl: deliveryType === 'link' ? accessUrl.trim() : undefined,
        fileKey: deliveryType === 'file' ? fileKey : null,
        fileName: deliveryType === 'file' ? fileName : null,
        fileMime: deliveryType === 'file' ? fileMime : null,
        fileSize: deliveryType === 'file' ? fileSize : null,
        accessInstructions: accessInstructions.trim() || undefined,
        isActive,
        isFeatured,
      };

      const res = editingId
        ? await updateAdminDigitalProduct(editingId, payload)
        : await createAdminDigitalProduct(payload);

      if (!res.success) {
        toast.error(res.error || 'Could not save digital product');
        return;
      }

      toast.success(
        editingId
          ? 'Digital product updated!'
          : isActive
          ? 'Digital product published to store for all users!'
          : 'Digital product saved as draft.'
      );
      resetForm();
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublished = async (prod: AdminDigitalProductRecord) => {
    setTogglingId(prod.id);
    try {
      const res = await updateAdminDigitalProduct(prod.id, { isActive: !prod.isActive });
      if (res.success) {
        toast.success(!prod.isActive ? 'Product published to live store!' : 'Product moved to draft.');
        await loadData();
      } else {
        toast.error(res.error || 'Failed to update publication status');
      }
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      const res = await deleteAdminDigitalProduct(id);
      if (res.success) {
        toast.success('Digital product deleted.');
        if (editingId === id) resetForm();
        await loadData();
      } else {
        toast.error(res.error || 'Could not delete digital product');
      }
    } finally {
      setDeletingId(null);
    }
  };

  const previewCreditsCost = calculateRedeemCreditsCost(Number(price) || 0, creditRate);

  return (
    <div className="space-y-6">
      {/* Admin Create / Edit Digital Product Card */}
      <Card className="rounded-2xl border-border/80 shadow-sm">
        <CardHeader className="pb-3 border-b border-border/60">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-1">
              <CardTitle className="text-base sm:text-lg font-black flex items-center gap-2">
                <Package className="h-5 w-5 text-[#E67E22]" />
                {editingId ? 'Edit Official Digital Product' : 'Create & Publish Digital Product'}
              </CardTitle>
              <CardDescription className="text-xs">
                Publish downloadable playbooks, templates, software, or toolkits. Signed-in members unlock them directly with GGD Wallet / Redeem Hub credits and keep permanent access in My Purchases.
              </CardDescription>
            </div>
            {editingId && (
              <Button type="button" variant="outline" size="sm" onClick={resetForm} className="rounded-xl text-xs font-bold">
                <X className="h-3.5 w-3.5 mr-1" /> Cancel Edit
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="p-5">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="admin-dp-title" className="text-xs font-bold">
                  Product Title *
                </Label>
                <Input
                  id="admin-dp-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Nigerian WhatsApp Sales Automation Playbook"
                  className="h-11 rounded-xl"
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="admin-dp-category" className="text-xs font-bold">
                  Digital Product Category *
                </Label>
                <select
                  id="admin-dp-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full h-11 rounded-xl border border-input bg-background px-3 text-sm font-medium"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="admin-dp-price" className="text-xs font-bold">
                  Price in Naira (₦) *
                </Label>
                <Input
                  id="admin-dp-price"
                  type="number"
                  min={0}
                  step="any"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="e.g. 5000 (0 for free)"
                  className="h-11 rounded-xl"
                />
                <p className="text-[11px] font-semibold text-[#E67E22] flex items-center gap-1">
                  <Coins className="h-3.5 w-3.5" />
                  Redeem Hub Checkout Cost: {formatCreditsCost(previewCreditsCost)} (Rate: ₦{creditRate}/credit)
                </p>
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-bold">Product Cover Image</Label>
                <div className="flex items-center gap-2">
                  <Input
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="Paste image URL or upload image ->"
                    className="h-11 rounded-xl flex-1"
                  />
                  <label className="cursor-pointer shrink-0">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      className="hidden"
                      disabled={uploadingImage}
                    />
                    <span className="inline-flex items-center gap-1.5 h-11 px-3.5 rounded-xl border border-border bg-secondary hover:bg-secondary/80 text-xs font-bold">
                      {uploadingImage ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Upload className="h-4 w-4 text-[#E67E22]" />
                      )}
                      Upload
                    </span>
                  </label>
                </div>
                {imageUrl && (
                  <div className="flex items-center gap-2 pt-1">
                    <img
                      src={imageUrl}
                      alt="Cover preview"
                      className="h-12 w-12 rounded-lg object-cover border border-border"
                    />
                    <span className="text-[11px] text-emerald-600 font-semibold">Cover preview ready</span>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="admin-dp-desc" className="text-xs font-bold">
                Short Summary *
              </Label>
              <Textarea
                id="admin-dp-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Concise pitch shown on store cards..."
                rows={2}
                className="rounded-xl"
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="admin-dp-long-desc" className="text-xs font-bold">
                Full Product Details (Optional)
              </Label>
              <Textarea
                id="admin-dp-long-desc"
                value={longDescription}
                onChange={(e) => setLongDescription(e.target.value)}
                placeholder="What buyers get inside this digital package, compatibility, license terms..."
                rows={3}
                className="rounded-xl"
              />
            </div>

            {/* Digital Delivery Mode: Access Link OR Secure File Upload */}
            <div className="p-4 rounded-2xl bg-muted/40 border border-border/80 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="text-xs font-black uppercase tracking-wider text-foreground">
                  Digital Delivery Resource *
                </Label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDeliveryType('link')}
                    className={`h-9 px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                      deliveryType === 'link'
                        ? 'bg-[#E67E22] text-white border-[#E67E22]'
                        : 'bg-background text-muted-foreground border-border'
                    }`}
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    Access Link (URL)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeliveryType('file')}
                    className={`h-9 px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                      deliveryType === 'file'
                        ? 'bg-[#E67E22] text-white border-[#E67E22]'
                        : 'bg-background text-muted-foreground border-border'
                    }`}
                  >
                    <FileUp className="h-3.5 w-3.5" />
                    Upload File (PDF/ZIP/Doc)
                  </button>
                </div>
              </div>

              {deliveryType === 'link' ? (
                <div className="space-y-1.5">
                  <Input
                    value={accessUrl}
                    onChange={(e) => setAccessUrl(e.target.value)}
                    placeholder="https://drive.google.com/... or https://your-download-link"
                    className="h-11 rounded-xl bg-background"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Stored privately on the server and unlocked for the buyer immediately after Redeem Hub checkout.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <label className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border border-dashed border-orange-500/40 bg-background cursor-pointer hover:bg-orange-500/5 transition-colors">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileUp className="h-5 w-5 text-[#E67E22] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-foreground truncate">
                          {fileName ? `Uploaded: ${fileName}` : 'Choose a file to upload (PDF, ZIP, DOCX, XLSX, MP3, MP4 — max 25MB)'}
                        </p>
                        {fileSize ? (
                          <p className="text-[11px] text-emerald-600 font-semibold">
                            Ready ({(fileSize / (1024 * 1024)).toFixed(2)} MB) · Served only to verified buyers
                          </p>
                        ) : null}
                      </div>
                    </div>
                    <span className="inline-flex items-center justify-center h-9 px-3.5 rounded-xl bg-[#E67E22] text-white text-xs font-bold shrink-0">
                      {uploadingFile ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                          Uploading...
                        </>
                      ) : fileKey ? (
                        'Replace File'
                      ) : (
                        'Select File'
                      )}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.zip,.txt,.csv,.json,.docx,.xlsx,.pptx,.png,.jpg,.jpeg,.webp,.mp3,.mp4,.epub"
                      onChange={handleDigitalFileUpload}
                      className="hidden"
                      disabled={uploadingFile}
                    />
                  </label>
                </div>
              )}

              <div className="space-y-1.5 pt-1">
                <Label htmlFor="admin-dp-instructions" className="text-xs font-bold">
                  Post-Purchase Access Instructions (Optional)
                </Label>
                <Input
                  id="admin-dp-instructions"
                  value={accessInstructions}
                  onChange={(e) => setAccessInstructions(e.target.value)}
                  placeholder="e.g. Click Download or Open Link to access your templates."
                  className="h-10 rounded-xl bg-background"
                />
              </div>
            </div>

            {/* Publication & Featured Toggles */}
            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <div className="flex flex-wrap items-center gap-6">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <Switch checked={isActive} onCheckedChange={setIsActive} />
                  <span className="text-xs font-bold text-foreground">
                    Publish Live to Digital Store
                  </span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <Switch checked={isFeatured} onCheckedChange={setIsFeatured} />
                  <span className="text-xs font-bold text-foreground flex items-center gap-1">
                    <Sparkles className="h-3.5 w-3.5 text-[#E67E22]" />
                    Feature Product
                  </span>
                </label>
              </div>

              <Button
                type="submit"
                disabled={saving || uploadingFile || uploadingImage}
                className="h-11 px-6 rounded-xl bg-[#E67E22] hover:bg-[#cf6e19] text-white font-bold text-xs sm:text-sm"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Saving...
                  </>
                ) : editingId ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 mr-2" />
                    Update Digital Product
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4 mr-2" />
                    {isActive ? 'Publish Digital Product' : 'Save Draft'}
                  </>
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Existing Admin Digital Products List */}
      <Card className="rounded-2xl border-border/80 shadow-sm">
        <CardHeader className="pb-3 border-b border-border/60">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-black">
                Admin Digital Products ({products.length})
              </CardTitle>
              <CardDescription className="text-xs">
                Manage official digital items alongside verified business digital listings.
              </CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={loadData} disabled={loading} className="rounded-xl text-xs font-bold">
              Refresh
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-4">
          {loading ? (
            <div className="py-12 flex items-center justify-center">
              <Loader2 className="h-7 w-7 animate-spin text-[#E67E22]" />
            </div>
          ) : products.length === 0 ? (
            <div className="py-12 text-center space-y-2 border border-dashed rounded-2xl">
              <Package className="h-10 w-10 text-muted-foreground/40 mx-auto" />
              <p className="text-sm font-bold text-foreground">No Admin Digital Products Yet</p>
              <p className="text-xs text-muted-foreground">
                Use the form above to publish official digital playbooks, software, or downloads.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {products.map((prod) => {
                const creditsCost = calculateRedeemCreditsCost(prod.price, creditRate);
                return (
                  <Card key={prod.id} className="rounded-2xl border-border/80 overflow-hidden flex flex-col justify-between">
                    <div className="flex gap-3.5 p-4">
                      {prod.image_url ? (
                        <img
                          src={prod.image_url}
                          alt={prod.title}
                          className="h-20 w-20 rounded-xl object-cover border border-border shrink-0"
                        />
                      ) : (
                        <div className="h-20 w-20 rounded-xl bg-orange-500/10 text-[#E67E22] grid place-items-center shrink-0">
                          <Package className="h-8 w-8" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center flex-wrap gap-1.5">
                          <Badge className={prod.isActive ? 'bg-emerald-600 text-white text-[10px]' : 'bg-muted text-muted-foreground text-[10px]'}>
                            {prod.isActive ? 'Published' : 'Draft'}
                          </Badge>
                          <Badge variant="outline" className="text-[10px]">
                            {prod.category}
                          </Badge>
                          {prod.isFeatured && (
                            <Badge className="bg-[#E67E22] text-white text-[10px]">Featured</Badge>
                          )}
                        </div>

                        <h4 className="font-bold text-sm text-foreground truncate">{prod.title}</h4>
                        <p className="text-xs text-muted-foreground line-clamp-2">{prod.description}</p>

                        <div className="flex items-center justify-between pt-1 text-xs">
                          <span className="font-black text-foreground tabular-nums">
                            {formatNaira(prod.price)}
                          </span>
                          <span className="font-bold text-[#E67E22] tabular-nums">
                            {formatCreditsCost(creditsCost)}
                          </span>
                        </div>

                        <p className="text-[11px] text-muted-foreground truncate">
                          {prod.deliveryType === 'file'
                            ? `File: ${prod.fileName || 'Uploaded digital asset'}`
                            : `Link: ${prod.accessUrl}`}
                        </p>
                      </div>
                    </div>

                    <div className="px-4 py-3 border-t border-border/60 bg-muted/20 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleStartEdit(prod)}
                          className="h-8 rounded-lg text-xs font-bold"
                        >
                          <Edit3 className="h-3.5 w-3.5 mr-1" />
                          Edit
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={togglingId === prod.id}
                          onClick={() => handleTogglePublished(prod)}
                          className="h-8 rounded-lg text-xs font-bold"
                        >
                          {togglingId === prod.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : prod.isActive ? (
                            <>
                              <EyeOff className="h-3.5 w-3.5 mr-1" />
                              Unpublish
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                              Publish
                            </>
                          )}
                        </Button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {prod.isActive && (
                          <a
                            href={`/product/${prod.id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-bold"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            View
                          </a>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={deletingId === prod.id}
                          onClick={() => handleDelete(prod.id)}
                          className="h-8 px-2.5 rounded-lg text-destructive hover:bg-destructive/10 text-xs font-bold"
                        >
                          {deletingId === prod.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default AdminDigitalProductsPanel;
