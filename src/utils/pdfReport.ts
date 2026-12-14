import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { CurrencyCode, NumberFormatLocale } from '../types/finance';
import { fromMinorUnits } from './money';

export interface PdfReportRow {
  col1: string;
  col2: string;
  col3: string;
  col4: string;
  amountMinor: number;
}

export interface PdfSummaryMetric {
  label: string;
  value: string;
  tone?: 'accent' | 'success' | 'danger' | 'neutral';
}

export interface PdfBreakdownBar {
  label: string;
  amountMinor: number;
  sharePct: number;
}

export interface PdfReportOptions {
  appName: string;
  tagline: string;
  logoUrl?: string;
  primaryColorHex: string;
  ownerName: string;
  ownerEmail: string;
  reportTitle: string;
  periodLabel: string;
  currency: CurrencyCode;
  locale: NumberFormatLocale;
  columns?: [string, string, string, string, string];
  rows: PdfReportRow[];
  totalMinor: number;
  totalLabel?: string;
  summaryMetrics?: PdfSummaryMetric[];
  breakdownBars?: PdfBreakdownBar[];
  filename: string;
}

export interface PdfBundleSection {
  title: string;
  subtitle?: string;
  columns: [string, string, string, string, string];
  rows: PdfReportRow[];
  totalLabel?: string;
  totalMinor?: number;
}

export interface PdfBundleOptions {
  appName: string;
  tagline: string;
  logoUrl?: string;
  primaryColorHex: string;
  ownerName: string;
  ownerEmail: string;
  periodLabel: string;
  currency: CurrencyCode;
  locale: NumberFormatLocale;
  summaryMetrics: PdfSummaryMetric[];
  sections: PdfBundleSection[];
  filename: string;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [124, 58, 237];
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return [124, 58, 237];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Standard PDF Type1 Helvetica does not include Unicode Rupee (₹).
 * Render ASCII-safe currency labels so financial figures never show garbled glyphs.
 */
export function formatPdfMoney(
  minor: number,
  currency: CurrencyCode,
  locale: NumberFormatLocale
): string {
  const major = fromMinorUnits(minor, currency);
  const decimals = currency === 'JPY' ? 0 : 2;
  const formattedNumber = new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Math.abs(major));

  const prefixMap: Record<CurrencyCode, string> = {
    INR: 'Rs. ',
    USD: '$',
    EUR: 'EUR ',
    GBP: 'GBP ',
    JPY: 'JPY ',
    AUD: 'A$',
    CAD: 'C$',
    SGD: 'S$',
  };

  const prefix = prefixMap[currency] || `${currency} `;
  return `${minor < 0 ? '-' : ''}${prefix}${formattedNumber}`;
}

function sanitizePdfText(text: string): string {
  return text
    .replace(/₹/g, 'Rs. ')
    .replace(/[—–]/g, '-')
    .replace(/·/g, '|')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function loadHighResLogoPng(logoUrl?: string): Promise<string | null> {
  if (!logoUrl || typeof document === 'undefined') return null;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: string | null) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    const timer = window.setTimeout(() => finish(null), 1500);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        // Render at 256x256 for crisp high-DPI (~576 DPI at 32pt) embedding
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(null);
          return;
        }
        const radius = 44;
        ctx.beginPath();
        ctx.moveTo(radius, 0);
        ctx.lineTo(size - radius, 0);
        ctx.quadraticCurveTo(size, 0, size, radius);
        ctx.lineTo(size, size - radius);
        ctx.quadraticCurveTo(size, size, size - radius, size);
        ctx.lineTo(radius, size);
        ctx.quadraticCurveTo(0, size, 0, size - radius);
        ctx.lineTo(0, radius);
        ctx.quadraticCurveTo(0, 0, radius, 0);
        ctx.closePath();
        ctx.clip();

        ctx.drawImage(img, 0, 0, size, size);
        finish(canvas.toDataURL('image/png'));
      } catch {
        finish(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      finish(null);
    };
    img.src = logoUrl;
  });
}

function drawDocumentHeader(
  doc: jsPDF,
  opts: {
    appName: string;
    tagline: string;
    primaryColorHex: string;
    reportTitle: string;
    periodLabel: string;
    ownerName: string;
    ownerEmail: string;
  },
  logoPng: string | null
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const [r, g, b] = hexToRgb(opts.primaryColorHex);

  // Top accent bar
  doc.setFillColor(r, g, b);
  doc.rect(0, 0, pageWidth, 8, 'F');

  let textLeft = 40;
  if (logoPng) {
    try {
      doc.addImage(logoPng, 'PNG', 40, 26, 32, 32, undefined, 'NONE');
      textLeft = 82;
    } catch {
      textLeft = 40;
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(15, 23, 42);
  doc.text(sanitizePdfText(opts.appName || 'Financial Statement'), textLeft, 40);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  const sub = sanitizePdfText(opts.tagline || opts.ownerEmail || '');
  if (sub) {
    doc.text(sub, textLeft, 55);
  }

  // Right-aligned statement badge
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(r, g, b);
  doc.text(sanitizePdfText(opts.reportTitle), pageWidth - 40, 40, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`Period: ${sanitizePdfText(opts.periodLabel)}`, pageWidth - 40, 55, { align: 'right' });

  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  const ownerLine = sanitizePdfText(
    opts.ownerEmail && opts.ownerName ? `${opts.ownerName} (${opts.ownerEmail})` : opts.ownerName || opts.ownerEmail
  );
  if (ownerLine) {
    doc.text(`Prepared for: ${ownerLine}`, pageWidth - 40, 68, { align: 'right' });
  }

  // Divider
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.75);
  doc.line(40, 78, pageWidth - 40, 78);

  return 90;
}

function drawSummaryStrip(
  doc: jsPDF,
  startY: number,
  metrics: PdfSummaryMetric[],
  primaryRgb: [number, number, number]
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - 80;
  const cols = Math.min(4, Math.max(1, metrics.length));
  const gap = 10;
  const cardWidth = (contentWidth - gap * (cols - 1)) / cols;
  const cardHeight = 48;

  metrics.slice(0, 4).forEach((m, idx) => {
    const x = 40 + idx * (cardWidth + gap);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.6);
    doc.roundedRect(x, startY, cardWidth, cardHeight, 5, 5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(sanitizePdfText(m.label.toUpperCase()), x + 10, startY + 16);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    if (m.tone === 'success') doc.setTextColor(5, 150, 105);
    else if (m.tone === 'danger') doc.setTextColor(225, 29, 72);
    else if (m.tone === 'accent') doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
    else doc.setTextColor(15, 23, 42);

    doc.text(sanitizePdfText(m.value), x + 10, startY + 35, {
      maxWidth: cardWidth - 20,
    });
  });

  return startY + cardHeight + 14;
}

function drawBreakdownSection(
  doc: jsPDF,
  startY: number,
  bars: PdfBreakdownBar[],
  primaryRgb: [number, number, number],
  currency: CurrencyCode,
  locale: NumberFormatLocale
): number {
  if (bars.length === 0) return startY;
  const pageWidth = doc.internal.pageSize.getWidth();
  const topBars = bars.slice(0, 6);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Top Spending Breakdown', 40, startY + 8);

  let y = startY + 20;
  const barTrackWidth = pageWidth - 260;

  for (const item of topBars) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(51, 65, 85);
    doc.text(sanitizePdfText(item.label), 40, y + 7, { maxWidth: 112 });

    // Background track
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(160, y, barTrackWidth, 8, 3, 3, 'F');

    // Fill bar
    const fillW = Math.max(4, (Math.min(100, Math.max(0, item.sharePct)) / 100) * barTrackWidth);
    doc.setFillColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
    doc.roundedRect(160, y, fillW, 8, 3, 3, 'F');

    // Amount & percentage
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    const valText = `${formatPdfMoney(item.amountMinor, currency, locale)} (${item.sharePct.toFixed(1)}%)`;
    doc.text(valText, pageWidth - 40, y + 7, { align: 'right' });

    y += 16;
  }

  return y + 6;
}

function applyPageFooters(doc: jsPDF, appName: string): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.5);
    doc.line(40, pageHeight - 34, pageWidth - 40, pageHeight - 34);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `${sanitizePdfText(appName)} | High-Resolution Vector Statement | Generated ${stamp} UTC`,
      40,
      pageHeight - 20
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - 40, pageHeight - 20, { align: 'right' });
  }
}

export async function generateFinancialReportPdf(opts: PdfReportOptions): Promise<void> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
    compress: false,
  });

  const primaryRgb = hexToRgb(opts.primaryColorHex);
  const logoPng = await loadHighResLogoPng(opts.logoUrl);

  let cursorY = drawDocumentHeader(doc, opts, logoPng);

  const metrics: PdfSummaryMetric[] =
    opts.summaryMetrics && opts.summaryMetrics.length > 0
      ? opts.summaryMetrics
      : [
          {
            label: 'Account Owner',
            value: opts.ownerName || opts.ownerEmail || 'Owner',
            tone: 'neutral',
          },
          {
            label: 'Records',
            value: String(opts.rows.length),
            tone: 'neutral',
          },
          {
            label: opts.totalLabel || 'Statement Total',
            value: formatPdfMoney(opts.totalMinor, opts.currency, opts.locale),
            tone: 'accent',
          },
        ];

  cursorY = drawSummaryStrip(doc, cursorY, metrics, primaryRgb);

  if (opts.breakdownBars && opts.breakdownBars.length > 0) {
    cursorY = drawBreakdownSection(doc, cursorY, opts.breakdownBars, primaryRgb, opts.currency, opts.locale);
  }

  const columns = opts.columns || ['Primary', 'Detail', 'Classification', 'Context', 'Amount'];
  const body =
    opts.rows.length > 0
      ? opts.rows.map((row) => [
          sanitizePdfText(row.col1),
          sanitizePdfText(row.col2),
          sanitizePdfText(row.col3),
          sanitizePdfText(row.col4),
          formatPdfMoney(row.amountMinor, opts.currency, opts.locale),
        ])
      : [
          [
            '-',
            'No records available for this report period',
            '-',
            '-',
            formatPdfMoney(0, opts.currency, opts.locale),
          ],
        ];

  autoTable(doc, {
    startY: cursorY,
    margin: { left: 40, right: 40, bottom: 48 },
    head: [columns],
    body,
    theme: 'striped',
    headStyles: {
      fillColor: primaryRgb,
      textColor: [255, 255, 255],
      fontSize: 8.8,
      fontStyle: 'bold',
      cellPadding: 7,
    },
    styles: {
      font: 'helvetica',
      fontSize: 8.3,
      textColor: [30, 41, 59],
      cellPadding: 6,
      overflow: 'linebreak',
      lineColor: [226, 232, 240],
      lineWidth: 0.3,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 82 },
      1: { cellWidth: 150 },
      2: { cellWidth: 88 },
      3: { cellWidth: 96 },
      4: { halign: 'right', fontStyle: 'bold' },
    },
  });

  applyPageFooters(doc, opts.appName);
  doc.save(opts.filename);
}

export async function generateCompleteReportsBundlePdf(opts: PdfBundleOptions): Promise<void> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
    compress: false,
  });

  const primaryRgb = hexToRgb(opts.primaryColorHex);
  const logoPng = await loadHighResLogoPng(opts.logoUrl);

  let cursorY = drawDocumentHeader(
    doc,
    {
      appName: opts.appName,
      tagline: opts.tagline,
      primaryColorHex: opts.primaryColorHex,
      reportTitle: 'Complete Financial Statements Pack',
      periodLabel: opts.periodLabel,
      ownerName: opts.ownerName,
      ownerEmail: opts.ownerEmail,
    },
    logoPng
  );

  cursorY = drawSummaryStrip(doc, cursorY, opts.summaryMetrics, primaryRgb);

  const pageHeight = doc.internal.pageSize.getHeight();
  const pageWidth = doc.internal.pageSize.getWidth();

  opts.sections.forEach((section, idx) => {
    if (idx > 0 && cursorY > pageHeight - 160) {
      doc.addPage();
      cursorY = 42;
    } else if (idx > 0) {
      cursorY += 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
    doc.text(`${idx + 1}. ${sanitizePdfText(section.title)}`, 40, cursorY + 10);

    if (section.subtitle || section.totalMinor !== undefined) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(100, 116, 139);
      const rightLabel =
        section.totalMinor !== undefined
          ? `${section.totalLabel || 'Total'}: ${formatPdfMoney(section.totalMinor, opts.currency, opts.locale)}`
          : sanitizePdfText(section.subtitle || '');
      doc.text(rightLabel, pageWidth - 40, cursorY + 10, { align: 'right' });
    }

    cursorY += 18;

    const body =
      section.rows.length > 0
        ? section.rows.map((r) => [
            sanitizePdfText(r.col1),
            sanitizePdfText(r.col2),
            sanitizePdfText(r.col3),
            sanitizePdfText(r.col4),
            formatPdfMoney(r.amountMinor, opts.currency, opts.locale),
          ])
        : [['-', 'No records in this section', '-', '-', formatPdfMoney(0, opts.currency, opts.locale)]];

    autoTable(doc, {
      startY: cursorY,
      margin: { left: 40, right: 40, bottom: 48 },
      head: [section.columns],
      body,
      theme: 'striped',
      headStyles: {
        fillColor: primaryRgb,
        textColor: [255, 255, 255],
        fontSize: 8.5,
        fontStyle: 'bold',
        cellPadding: 6,
      },
      styles: {
        font: 'helvetica',
        fontSize: 8,
        textColor: [30, 41, 59],
        cellPadding: 5.5,
        overflow: 'linebreak',
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles: {
        0: { cellWidth: 82 },
        1: { cellWidth: 150 },
        2: { cellWidth: 88 },
        3: { cellWidth: 96 },
        4: { halign: 'right', fontStyle: 'bold' },
      },
    });

    const tableEndY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY;
    cursorY = tableEndY ? tableEndY + 8 : cursorY + 60;
  });

  applyPageFooters(doc, opts.appName);
  doc.save(opts.filename);
}
