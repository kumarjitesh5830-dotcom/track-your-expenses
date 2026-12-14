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

export interface PdfReportOptions {
  appName: string;
  tagline: string;
  primaryColorHex: string;
  ownerName: string;
  ownerEmail: string;
  reportTitle: string;
  periodLabel: string;
  currency: CurrencyCode;
  locale: NumberFormatLocale;
  rows: PdfReportRow[];
  totalMinor: number;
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
  return text.replace(/₹/g, 'Rs. ').replace(/[^\x20-\x7E]/g, ' ').trim();
}

export function generateFinancialReportPdf(opts: PdfReportOptions): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const [r, g, b] = hexToRgb(opts.primaryColorHex);

  // Header accent bar
  doc.setFillColor(r, g, b);
  doc.rect(0, 0, pageWidth, 8, 'F');

  // Brand & Report Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text(sanitizePdfText(opts.appName || 'Financial Statement'), 40, 44);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text(sanitizePdfText(opts.tagline || ''), 40, 60);

  // Right-aligned statement badge
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(r, g, b);
  doc.text(sanitizePdfText(opts.reportTitle), pageWidth - 40, 44, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Period: ${sanitizePdfText(opts.periodLabel)}`, pageWidth - 40, 60, { align: 'right' });

  // Divider
  doc.setDrawColor(226, 232, 240);
  doc.line(40, 76, pageWidth - 40, 76);

  // Summary box
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(40, 88, pageWidth - 80, 54, 6, 6, 'F');

  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text('ACCOUNT OWNER', 54, 106);
  doc.text('RECORDS', 270, 106);
  doc.text('STATEMENT TOTAL', pageWidth - 54, 106, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text(sanitizePdfText(opts.ownerName || opts.ownerEmail || 'Owner'), 54, 125);
  doc.text(String(opts.rows.length), 270, 125);
  doc.setTextColor(r, g, b);
  doc.text(formatPdfMoney(opts.totalMinor, opts.currency, opts.locale), pageWidth - 54, 125, {
    align: 'right',
  });

  const body =
    opts.rows.length > 0
      ? opts.rows.map((row) => [
          sanitizePdfText(row.col1),
          sanitizePdfText(row.col2),
          sanitizePdfText(row.col3),
          sanitizePdfText(row.col4),
          formatPdfMoney(row.amountMinor, opts.currency, opts.locale),
        ])
      : [['-', 'No records available for this report period', '-', '-', formatPdfMoney(0, opts.currency, opts.locale)]];

  autoTable(doc, {
    startY: 158,
    margin: { left: 40, right: 40, bottom: 48 },
    head: [['Primary', 'Detail', 'Classification', 'Context', 'Amount']],
    body,
    theme: 'striped',
    headStyles: {
      fillColor: [r, g, b],
      textColor: [255, 255, 255],
      fontSize: 9,
      fontStyle: 'bold',
      cellPadding: 7,
    },
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      textColor: [30, 41, 59],
      cellPadding: 6,
      overflow: 'linebreak',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 92 },
      1: { cellWidth: 148 },
      2: { cellWidth: 85 },
      3: { cellWidth: 95 },
      4: { halign: 'right', fontStyle: 'bold' },
    },
    didDrawPage: () => {
      const pageCount = doc.getNumberOfPages();
      const currentPage = doc.getCurrentPageInfo().pageNumber;
      const pageHeight = doc.internal.pageSize.getHeight();
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `Generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
        40,
        pageHeight - 24
      );
      doc.text(`Page ${currentPage} of ${pageCount}`, pageWidth - 40, pageHeight - 24, {
        align: 'right',
      });
    },
  });

  doc.save(opts.filename);
}
