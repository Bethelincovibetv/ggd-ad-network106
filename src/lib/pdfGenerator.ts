/**
 * Pure TypeScript multi-page PDF-1.4 document generator.
 * Produces valid binary PDF buffers without external dependencies so AI playbooks
 * can be exported directly as authentic PDF files and stored/sold in Digital Products Store.
 */

export interface PlaybookPdfInput {
  title: string;
  authorName?: string;
  category?: string;
  description?: string;
  content: string;
}

function escapePdfText(text: string): string {
  // Strip unsupported non-ASCII control/emoji characters cleanly to WinAnsi-safe ASCII + common punctuation
  const asciiSafe = text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/\u20A6/g, 'NGN ')
    .replace(/[^\x20-\x7E]/g, ' ');

  return asciiSafe
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapLine(text: string, maxChars: number): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [''];
  const words = trimmed.split(/\s+/);
  const lines: string[] = [];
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
  return lines;
}

interface StyledLine {
  text: string;
  font: 'F1' | 'F2'; // F1 = Helvetica, F2 = Helvetica-Bold
  size: number;
  gapAfter: number;
}

export function buildPlaybookPdfBytes(input: PlaybookPdfInput): Uint8Array {
  const title = (input.title || 'GGD Business Playbook').trim();
  const author = (input.authorName || 'Goodgift Digital').trim();
  const category = (input.category || 'Business Playbooks').trim();
  const rawBody = (input.content || input.description || title).replace(/\r\n/g, '\n');

  const styledLines: StyledLine[] = [];

  // Title header block
  for (const l of wrapLine(title, 52)) {
    styledLines.push({ text: l, font: 'F2', size: 18, gapAfter: 24 });
  }
  styledLines.push({
    text: `By ${author}  |  ${category}  |  GGD Digital Publishing`,
    font: 'F1',
    size: 10,
    gapAfter: 18,
  });
  if (input.description && input.description.trim()) {
    for (const l of wrapLine(input.description.trim(), 84)) {
      styledLines.push({ text: l, font: 'F1', size: 10, gapAfter: 14 });
    }
  }
  styledLines.push({
    text: '--------------------------------------------------------------------------------',
    font: 'F1',
    size: 9,
    gapAfter: 16,
  });

  for (const rawLine of rawBody.split('\n')) {
    const clean = rawLine.trim();
    if (!clean || clean === '---') {
      styledLines.push({ text: '', font: 'F1', size: 10, gapAfter: 8 });
      continue;
    }

    if (clean.startsWith('# ')) {
      const heading = clean.replace(/^#+\s*/, '').replace(/\*\*/g, '');
      for (const l of wrapLine(heading, 58)) {
        styledLines.push({ text: l, font: 'F2', size: 15, gapAfter: 20 });
      }
      continue;
    }

    if (clean.startsWith('## ') || clean.startsWith('### ')) {
      const sub = clean.replace(/^#+\s*/, '').replace(/\*\*/g, '');
      styledLines.push({ text: '', font: 'F1', size: 10, gapAfter: 6 });
      for (const l of wrapLine(sub, 66)) {
        styledLines.push({ text: l, font: 'F2', size: 12, gapAfter: 16 });
      }
      continue;
    }

    const plain = clean.replace(/\*\*(.*?)\*\*/g, '$1').replace(/\*(.*?)\*/g, '$1');
    for (const l of wrapLine(plain, 86)) {
      styledLines.push({ text: l, font: 'F1', size: 10.5, gapAfter: 14 });
    }
  }

  // Paginate lines onto A4 / Letter pages (612 x 792 pt)
  const pages: string[] = [];
  const startY = 740;
  const bottomY = 56;
  let y = startY;
  let commands: string[] = [];

  const flushPage = (pageNum: number) => {
    // Footer
    commands.push(
      `BT /F1 8 Tf 54 32 Td (GGD Ad Network Digital Store  |  Page ${pageNum}) Tj ET`
    );
    pages.push(commands.join('\n'));
    commands = [];
    y = startY;
  };

  for (const line of styledLines) {
    if (y - line.gapAfter < bottomY) {
      flushPage(pages.length + 1);
    }
    if (line.text) {
      commands.push(
        `BT /${line.font} ${line.size} Tf 54 ${y} Td (${escapePdfText(line.text)}) Tj ET`
      );
    }
    y -= line.gapAfter;
  }
  if (commands.length > 0 || pages.length === 0) {
    flushPage(pages.length + 1);
  }

  // Assemble PDF object tree
  // 1: Catalog, 2: Pages, 3: Helvetica (/F1), 4: Helvetica-Bold (/F2), 5..: [Page, Content] pairs
  const objects: string[] = [];
  const pageObjNums: number[] = [];

  // Placeholder slots 1..4
  objects.push(''); // 1
  objects.push(''); // 2
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n');

  let nextObjNum = 5;
  for (const streamBody of pages) {
    const pageObjNum = nextObjNum++;
    const contentObjNum = nextObjNum++;
    pageObjNums.push(pageObjNum);

    const streamLength = new TextEncoder().encode(streamBody).length;
    objects.push(
      `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentObjNum} 0 obj\n<< /Length ${streamLength} >>\nstream\n${streamBody}\nendstream\nendobj\n`
    );
  }

  objects[0] = '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n';
  objects[1] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>\nendobj\n`;

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let byteLen = 0;

  const pushStr = (s: string) => {
    const bytes = encoder.encode(s);
    chunks.push(bytes);
    byteLen += bytes.length;
  };

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  for (const obj of objects) {
    offsets.push(byteLen);
    pushStr(obj);
  }

  const xrefOffset = byteLen;
  pushStr(`xref\n0 ${objects.length + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  const out = new Uint8Array(byteLen);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  return out;
}
