import React, { useState } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Download, FileText, File, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { buildPlaybookPdfBytes } from "@/lib/pdfGenerator";
import { sanitizePdfFilename } from "@/lib/digitalProducts";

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
}

const EbookExport = ({ ebookData, onBack }: EbookExportProps) => {
  const [isExporting, setIsExporting] = useState(false);
  const { toast } = useToast();

  const buildPdfBuffer = (): Uint8Array => {
    return buildPlaybookPdfBytes({
      title: ebookData.topic,
      authorName: ebookData.authorName,
      category: ebookData.category,
      description: ebookData.description,
      content: ebookData.generatedContent,
    });
  };

  const generatePDF = async () => {
    setIsExporting(true);
    try {
      const pdfBytes = buildPdfBuffer();
      const blob = new Blob([pdfBytes.slice().buffer], { type: 'application/pdf' });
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
              Clean multi-page PDF ready for distribution via your Business Listings &amp; Storefront.
            </p>
            <ul className="text-xs text-muted-foreground space-y-1">
              <li>Real binary PDF document (.pdf)</li>
              <li>Paginated chapters &amp; author attribution</li>
              <li>Upload anywhere and paste link into Business Listings</li>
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

      <div className="flex gap-4">
        <Button variant="outline" onClick={onBack} className="flex-1">
          Back to Preview
        </Button>
      </div>
    </div>
  );
};

export default EbookExport;
