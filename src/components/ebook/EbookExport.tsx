import React, { useState } from 'react';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Download, FileText, File, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

function sanitizePdfFilename(rawName: string | undefined | null): string {
  const base = String(rawName || 'ggd_playbook')
    .replace(/\.pdf$/i, '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return base || 'ggd_playbook';
}

function escapePdfText(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapPdfLines(text: string, maxChars: number = 82): string[] {
  const lines: string[] = [];
  for (const rawParagraph of String(text || '').split(/\r?\n/)) {
    const trimmed = rawParagraph.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= maxChars) {
        current += ' ' + word;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function buildPlaybookPdfBytes(opts: {
  title: string;
  authorName: string;
  category: string;
  description: string;
  content: string;
}): Uint8Array {
  const allLines = [
    opts.title || 'Business Playbook',
    opts.authorName ? `By ${opts.authorName}` : '',
    opts.category ? `Category: ${opts.category}` : '',
    '',
    ...(opts.description ? wrapPdfLines(opts.description) : []),
    '',
    '------------------------------------------------------------',
    '',
    ...wrapPdfLines(opts.content || ''),
  ];

  const linesPerPage = 44;
  const pages: string[][] = [];
  for (let i = 0; i < allLines.length; i += linesPerPage) {
    pages.push(allLines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) pages.push(['Empty Playbook']);

  const objects: string[] = [];
  const pageObjectIds: number[] = [];
  let nextId = 4; // 1: Catalog, 2: Pages, 3: Font

  for (const pageLines of pages) {
    const contentStreamLines = ['BT', '/F1 11 Tf', '50 750 Td', '15 TL'];
    pageLines.forEach((line, idx) => {
      if (idx === 0) {
        contentStreamLines.push(`(${escapePdfText(line)}) Tj`);
      } else {
        contentStreamLines.push(`T* (${escapePdfText(line)}) Tj`);
      }
    });
    contentStreamLines.push('ET');
    const stream = contentStreamLines.join('\n');

    const contentObjId = nextId++;
    const pageObjId = nextId++;
    pageObjectIds.push(pageObjId);

    objects[contentObjId] = `${contentObjId} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`;
    objects[pageObjId] = `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`;
  }

  objects[1] = `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`;
  objects[2] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pageObjectIds.length} >>\nendobj\n`;
  objects[3] = `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`;

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (let i = 1; i < nextId; i++) {
    offsets[i] = pdf.length;
    pdf += objects[i];
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${nextId}\n0000000000 65535 f \n`;
  for (let i = 1; i < nextId; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${nextId} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new TextEncoder().encode(pdf);
}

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
              Clean multi-page PDF ready to save, share, and distribute to your audience.
            </p>
            <ul className="text-xs text-muted-foreground space-y-1">
              <li>Real binary PDF document (.pdf)</li>
              <li>Paginated chapters &amp; author attribution</li>
              <li>Instant download to your device</li>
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
