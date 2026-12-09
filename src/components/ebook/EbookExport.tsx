import React, { useState, useEffect } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Download, FileText, File, Store, Loader2, ShieldCheck, CheckCircle2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { toast as sonnerToast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { buildPlaybookPdfBytes } from "@/lib/pdfGenerator";
import { DIGITAL_PRODUCT_CATEGORIES, DigitalProductStatus, sanitizePdfFilename } from "@/lib/digitalProducts";
import { uploadPrivateDigitalPdf, saveDigitalProduct } from "@/services/digitalProductsService";

const SUPER_ADMIN_EMAILS = [
  'goodgiftdigital@gmail.com',
  'accessa787@gmail.com',
  'bethelincovibetv@gmail.com',
];

interface EbookExportProps {
  ebookData: {
    authorName: string;
    topic: string;
    pages: number;
    category: string;
    tone: string;
    description: string;
    coverImage: string;
    authorImage: string;
    pageImages: string[];
    generatedContent: string;
  };
  onBack: () => void;
  onPublishedToStore?: (status: DigitalProductStatus) => void;
}

const EbookExport = ({ ebookData, onBack, onPublishedToStore }: EbookExportProps) => {
  const [isExporting, setIsExporting] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const [storeTitle, setStoreTitle] = useState(ebookData.topic || '');
  const [storePrice, setStorePrice] = useState('5000');
  const [storeCategory, setStoreCategory] = useState<string>(DIGITAL_PRODUCT_CATEGORIES[0]);
  const [storeDescription, setStoreDescription] = useState(
    ebookData.description || `Actionable business playbook covering ${ebookData.topic}.`
  );
  const [storeHighlights, setStoreHighlights] = useState(
    `Complete multi-chapter PDF playbook\nWritten by ${ebookData.authorName || 'Goodgift Digital'}\nReady-to-apply step-by-step action plan`
  );
  const [paymentMethods, setPaymentMethods] = useState<'both' | 'wallet_only' | 'paystack_only'>('both');
  const [publishedSuccess, setPublishedSuccess] = useState<{ status: DigitalProductStatus; title: string } | null>(null);

  const { toast } = useToast();

  useEffect(() => {
    setStoreTitle(ebookData.topic || '');
    if (ebookData.description) {
      setStoreDescription(ebookData.description);
    }
  }, [ebookData.topic, ebookData.description]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user || !mounted) return;
        const email = (user.email || '').toLowerCase().trim();
        if (SUPER_ADMIN_EMAILS.includes(email)) {
          if (mounted) setIsAdmin(true);
          return;
        }
        const { data: roleRow } = await supabase
          .from('user_roles')
          .select('role')
          .eq('user_id', user.id)
          .eq('role', 'admin')
          .maybeSingle();
        if (roleRow && mounted) {
          setIsAdmin(true);
        }
      } catch {}
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const buildPdfBuffer = (): Uint8Array => {
    return buildPlaybookPdfBytes({
      title: storeTitle || ebookData.topic,
      authorName: ebookData.authorName,
      category: ebookData.category || storeCategory,
      description: ebookData.description,
      content: ebookData.generatedContent,
    });
  };

  const generatePDF = async () => {
    setIsExporting(true);
    try {
      const pdfBytes = buildPdfBuffer();
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sanitizePdfFilename(ebookData.topic)}_playbook.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast({
        title: "PDF Playbook Exported",
        description: "Your authentic multi-page PDF playbook has been downloaded.",
      });
    } catch {
      toast({
        title: "Export Failed",
        description: "Failed to generate PDF playbook. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsExporting(false);
    }
  };

  const generateGoogleDocs = async () => {
    setIsExporting(true);
    try {
      const docContent = `${ebookData.topic}
By ${ebookData.authorName}

Category: ${ebookData.category}
Tone: ${ebookData.tone}
Pages: ${ebookData.pages}

==========================================

${ebookData.generatedContent}

==========================================

About the Author:
${ebookData.authorName} is an expert in ${(ebookData.category || 'business growth').toLowerCase()}.
`;

      const blob = new Blob([docContent], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sanitizePdfFilename(ebookData.topic)}_playbook.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast({
        title: "Document Exported",
        description: "Your playbook text file is ready to import into Google Docs.",
      });
    } catch {
      toast({
        title: "Export Failed",
        description: "Failed to export document. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handleSaveToDigitalStore = async (targetStatus: DigitalProductStatus) => {
    if (!isAdmin) {
      sonnerToast.error('Only administrators can publish playbooks to the Digital Products Store.');
      return;
    }

    const numericPrice = Number(storePrice);
    if (!storeTitle.trim()) {
      sonnerToast.error('Enter a product title for the storefront.');
      return;
    }
    if (!Number.isFinite(numericPrice) || numericPrice < 0) {
      sonnerToast.error('Enter a valid price in Nigerian Naira (₦).');
      return;
    }

    setPublishing(true);
    try {
      const pdfBytes = buildPdfBuffer();
      const uploadRes = await uploadPrivateDigitalPdf(
        `${sanitizePdfFilename(storeTitle)}.pdf`,
        pdfBytes
      );

      if (!uploadRes.success || !uploadRes.file_ref) {
        sonnerToast.error(uploadRes.error || 'Could not upload playbook PDF to private store storage.');
        return;
      }

      const highlights = storeHighlights
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);

      const saveRes = await saveDigitalProduct({
        title: storeTitle.trim(),
        description: storeDescription.trim(),
        long_description: `${storeDescription.trim()}\n\nAuthored by ${ebookData.authorName || 'Goodgift Digital'}.`,
        whats_included: highlights,
        category: storeCategory,
        tags: ['playbook', storeCategory.toLowerCase(), 'pdf'],
        price: numericPrice,
        image_url:
          ebookData.coverImage ||
          'https://images.unsplash.com/photo-1542744094-24638eff58bb?auto=format&fit=crop&w=1200&q=80',
        storage_type: 'uploaded_pdf',
        digital_access_url: uploadRes.file_ref,
        file_name: uploadRes.file_name,
        file_size_bytes: uploadRes.file_size_bytes,
        access_instructions: 'Open or download your PDF playbook directly from My Purchased Products.',
        payment_methods: paymentMethods,
        status: targetStatus,
        is_active: targetStatus === 'published',
      });

      if (!saveRes.success) {
        sonnerToast.error(saveRes.error || 'Failed to create store listing.');
        return;
      }

      setPublishedSuccess({ status: targetStatus, title: storeTitle.trim() });
      sonnerToast.success(
        targetStatus === 'published'
          ? 'Playbook PDF published to GGD Digital Products Store!'
          : 'Playbook PDF saved as Draft in Digital Products Store!'
      );
      onPublishedToStore?.(targetStatus);
    } catch (err: any) {
      sonnerToast.error(err?.message || 'Error publishing playbook to store');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h3 className="text-xl font-semibold mb-2">Export Your Playbook</h3>
        <p className="text-muted-foreground text-sm">
          Download a genuine multi-page PDF playbook or export for Google Docs.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card className="border-2 border-orange-200 dark:border-orange-900/40 hover:border-orange-400 transition-colors">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-orange-600 dark:text-orange-400">
              <FileText className="h-6 w-6" />
              Authentic PDF Format
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Clean multi-page PDF ready for digital distribution and private download delivery.
            </p>
            <ul className="text-xs text-muted-foreground space-y-1">
              <li>Real binary PDF document (.pdf)</li>
              <li>Paginated chapters &amp; author attribution</li>
              <li>Ready for GGD Digital Products Store</li>
            </ul>
            <Button
              onClick={generatePDF}
              disabled={isExporting}
              className="w-full bg-[#E67E22] hover:bg-[#cf6e19] text-white"
            >
              {isExporting ? (
                <div className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating PDF...
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <Download className="h-4 w-4" />
                  Download PDF Playbook
                </div>
              )}
            </Button>
          </CardContent>
        </Card>

        <Card className="border-2 border-border hover:border-foreground/30 transition-colors">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-foreground">
              <File className="h-6 w-6" />
              Google Docs Text Export
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Export formatted manuscript text for further editing in Google Docs.
            </p>
            <ul className="text-xs text-muted-foreground space-y-1">
              <li>Easy to edit and revise</li>
              <li>Compatible with Google Docs &amp; Word</li>
              <li>Full generated chapter content</li>
            </ul>
            <Button
              onClick={generateGoogleDocs}
              disabled={isExporting}
              variant="outline"
              className="w-full"
            >
              {isExporting ? (
                <div className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Generating Document...
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <Download className="h-4 w-4" />
                  Export for Google Docs
                </div>
              )}
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* ADMIN-ONLY STORE PUBLISHING BRIDGE */}
      {isAdmin && (
        <Card className="border-2 border-orange-500/40 bg-orange-500/5 rounded-2xl">
          <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-bold uppercase tracking-wider text-orange-600 flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4" /> Admin Digital Store Publisher
              </p>
              <h4 className="font-bold text-base text-foreground">
                Send Playbook directly to GGD Digital Products Store
              </h4>
              <p className="text-xs text-muted-foreground">
                Set your Naira price, category, and save as Draft or Publish immediately with secure private PDF storage.
              </p>
            </div>
            <Button
              onClick={() => {
                setPublishedSuccess(null);
                setPublishOpen(true);
              }}
              className="bg-[#E67E22] hover:bg-[#cf6e19] text-white font-bold rounded-xl shrink-0 h-11 px-5"
            >
              <Store className="h-4 w-4 mr-2" />
              Save / Publish to Digital Store
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="flex gap-4">
        <Button variant="outline" onClick={onBack} className="flex-1">
          Back to Preview
        </Button>
      </div>

      {/* Admin Store Listing Modal */}
      {isAdmin && (
        <Dialog open={publishOpen} onOpenChange={setPublishOpen}>
          <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl">
            <DialogHeader className="text-left">
              <DialogTitle className="font-black text-lg">
                Publish AI Playbook to Digital Products Store
              </DialogTitle>
              <DialogDescription className="text-xs">
                Playbooks are stored privately and never published automatically without your confirmation.
              </DialogDescription>
            </DialogHeader>

            {publishedSuccess ? (
              <div className="py-6 text-center space-y-3">
                <CheckCircle2 className="h-11 w-11 text-emerald-600 mx-auto" />
                <h4 className="font-bold text-base">
                  {publishedSuccess.status === 'published'
                    ? 'Published to GGD Digital Products Store'
                    : 'Saved to Digital Products Store as Draft'}
                </h4>
                <p className="text-xs text-muted-foreground">
                  "{publishedSuccess.title}" PDF has been uploaded to private server storage.
                </p>
                <Button onClick={() => setPublishOpen(false)} className="w-full h-11 bg-[#E67E22] hover:bg-[#cf6e19] text-white font-bold rounded-xl">
                  Done
                </Button>
              </div>
            ) : (
              <div className="space-y-4 pt-2">
                <div>
                  <label className="text-xs font-bold block mb-1">Storefront Title *</label>
                  <Input
                    value={storeTitle}
                    onChange={(e) => setStoreTitle(e.target.value)}
                    placeholder="Playbook Title"
                    className="rounded-xl text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold block mb-1">Price (₦ Naira) *</label>
                    <Input
                      type="number"
                      min="0"
                      value={storePrice}
                      onChange={(e) => setStorePrice(e.target.value)}
                      className="rounded-xl text-sm font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold block mb-1">Category</label>
                    <select
                      value={storeCategory}
                      onChange={(e) => setStoreCategory(e.target.value)}
                      className="w-full h-10 rounded-xl border border-input bg-background px-3 text-sm"
                    >
                      {DIGITAL_PRODUCT_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold block mb-1">Short Description</label>
                  <Textarea
                    value={storeDescription}
                    onChange={(e) => setStoreDescription(e.target.value)}
                    rows={2}
                    className="rounded-xl text-xs"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold block mb-1">What&apos;s Included (one per line)</label>
                  <Textarea
                    value={storeHighlights}
                    onChange={(e) => setStoreHighlights(e.target.value)}
                    rows={3}
                    className="rounded-xl text-xs"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold block mb-1">Payment Methods</label>
                  <select
                    value={paymentMethods}
                    onChange={(e) => setPaymentMethods(e.target.value as any)}
                    className="w-full h-10 rounded-xl border border-input bg-background px-3 text-sm"
                  >
                    <option value="both">Both (Naira Wallet &amp; Paystack)</option>
                    <option value="wallet_only">Naira Wallet Only</option>
                    <option value="paystack_only">Paystack Only</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={publishing}
                    onClick={() => handleSaveToDigitalStore('draft')}
                    className="h-11 rounded-xl text-xs font-bold"
                  >
                    {publishing ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save as Draft'}
                  </Button>
                  <Button
                    type="button"
                    disabled={publishing}
                    onClick={() => handleSaveToDigitalStore('published')}
                    className="h-11 rounded-xl text-xs font-bold bg-[#E67E22] hover:bg-[#cf6e19] text-white"
                  >
                    {publishing ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Publish Now'}
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
};

export default EbookExport;
