import type { jsPDF } from 'jspdf';
import type {
  CartProjectItem,
  CurtainStyle,
  CurtainType,
  QuoteLineItem,
  ShorteningSide,
} from '../types/domain';
import { formatLineItemQuantity, formatPln, odmianaSztuka } from './quoteEngine';
import { formatCartProjectDisplayTitle, getCartGrandTotal, odmianaProjekt } from './cartHelpers';

const FONT_NAME = 'LiberationSans';
let cachedFonts: { regular: string; bold: string } | null = null;

function sanitizeFileSegment(raw: string, fallback = 'plik'): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned || fallback;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function fetchFontWithTimeout(url: string, timeoutMs = 10_000): Promise<Response> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : undefined;
  try {
    return await fetch(url, controller ? { signal: controller.signal } : undefined);
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
  }
}

async function loadPolishFonts(): Promise<{ regular: string; bold: string }> {
  if (cachedFonts) return cachedFonts;

  const base = import.meta.env.BASE_URL || './';
  let regRes: Response;
  let boldRes: Response;
  try {
    [regRes, boldRes] = await Promise.all([
      fetchFontWithTimeout(`${base}fonts/LiberationSans-Regular.ttf`),
      fetchFontWithTimeout(`${base}fonts/LiberationSans-Bold.ttf`),
    ]);
  } catch {
    throw new Error('Nie udało się pobrać czcionki PDF (błąd sieci lub przekroczony czas oczekiwania).');
  }

  if (!regRes.ok || !boldRes.ok) {
    throw new Error('Nie udało się załadować czcionki z polskimi znakami.');
  }

  const [regBuf, boldBuf] = await Promise.all([regRes.arrayBuffer(), boldRes.arrayBuffer()]);
  cachedFonts = {
    regular: arrayBufferToBase64(regBuf),
    bold: arrayBufferToBase64(boldBuf),
  };
  return cachedFonts;
}

function registerPolishFont(doc: jsPDF, fonts: { regular: string; bold: string }): void {
  doc.addFileToVFS('LiberationSans-Regular.ttf', fonts.regular);
  doc.addFont('LiberationSans-Regular.ttf', FONT_NAME, 'normal');
  doc.addFileToVFS('LiberationSans-Bold.ttf', fonts.bold);
  doc.addFont('LiberationSans-Bold.ttf', FONT_NAME, 'bold');
  doc.setFont(FONT_NAME, 'normal');
}

/**
 * Renders the live SVG visualization into a crisp, high-DPI MONOCHROME PNG data URL
 * so PDFs print cleanly on black-and-white store laser printers.
 */
export async function renderSvgToMonochromePngDataUrl(
  svgElement: SVGSVGElement | null | undefined,
  widthPx = 1280,
  heightPx = 880
): Promise<string | null> {
  if (!svgElement) return null;

  try {
    const clone = svgElement.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(widthPx));
    clone.setAttribute('height', String(heightPx));

    // Convert emerald accent strokes/fills in the clone to pure black for B&W laser legibility
    clone.querySelectorAll('*').forEach((node) => {
      const el = node as Element;
      const stroke = el.getAttribute('stroke');
      const fill = el.getAttribute('fill');
      if (stroke && /^#(047857|059669|10b981|0f766e|065f46)/i.test(stroke)) {
        el.setAttribute('stroke', '#111111');
      }
      if (fill && /^#(047857|059669|10b981|0f766e|065f46)/i.test(fill)) {
        el.setAttribute('fill', '#111111');
      }
      if (fill && /^#(ecfdf5|d1fae5)/i.test(fill)) {
        el.setAttribute('fill', '#f2f2f2');
      }
    });

    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(clone);
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = url;
      });

      const canvas = document.createElement('canvas');
      canvas.width = widthPx;
      canvas.height = heightPx;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, widthPx, heightPx);
      ctx.filter = 'grayscale(100%) contrast(120%)';
      ctx.drawImage(img, 0, 0, widthPx, heightPx);
      return canvas.toDataURL('image/png');
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return null;
  }
}

export async function captureSvgSnapshot(
  svgElement: SVGSVGElement | null | undefined
): Promise<{ dataUrl: string; aspectRatio: number } | null> {
  if (!svgElement) return null;
  let widthPx = 1280;
  let heightPx = 880;
  const vb = svgElement.getAttribute('viewBox');
  if (vb) {
    const parts = vb
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
      const ratio = parts[2] / parts[3];
      widthPx = 1280;
      heightPx = Math.max(400, Math.round(widthPx / ratio));
    }
  }
  const dataUrl = await renderSvgToMonochromePngDataUrl(svgElement, widthPx, heightPx);
  if (!dataUrl) return null;
  return {
    dataUrl,
    aspectRatio: widthPx / heightPx,
  };
}

/**
 * Converts any raster data URL (sketch or uploaded customer photo) to a crisp monochrome PNG
 * along with its natural dimensions for aspect-ratio-safe PDF placement.
 */
async function convertDataUrlToMonochromePng(
  dataUrl: string | null | undefined
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = dataUrl;
    });

    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 1000) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 700) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.filter = 'grayscale(100%) contrast(115%)';
    ctx.drawImage(img, 0, 0, width, height);
    return {
      dataUrl: canvas.toDataURL('image/png'),
      width,
      height,
    };
  } catch {
    return null;
  }
}

// ============================================================================
// UNIFIED MONOCHROME DOCUMENT PRIMITIVES (Shared across ALL Single & Cart PDFs)
// ============================================================================

const PAGE_MARGIN = 12;
const PAGE_WIDTH = 210;
const CONTENT_WIDTH = PAGE_WIDTH - PAGE_MARGIN * 2; // 186mm

// Consistent 6-column widths summing to 186mm
const UNIFIED_COL_WIDTHS = {
  lp: 11,
  ref: 24,
  opis: 82,
  cena: 22,
  ilosc: 22,
  wartosc: 25,
} as const;

interface UnifiedHeaderParams {
  badge: string;
  subtitle: string;
  storeNumer: string;
  storeName: string;
  today: string;
  orderStatusText: string;
}

/**
 * Draws the identical top header bar on every PDF page (single or collective).
 * Returns the next Y coordinate below the header divider.
 */
function drawUnifiedHeader(doc: jsPDF, p: UnifiedHeaderParams): number {
  const margin = PAGE_MARGIN;

  // Top solid black accent bar (1.2mm)
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(1.2);
  doc.line(margin, 10, PAGE_WIDTH - margin, 10);

  // Left: Szycie+ brand + bold uppercase badge + subtitle
  doc.setFont(FONT_NAME, 'bold');
  doc.setFontSize(17);
  doc.setTextColor(0, 0, 0);
  doc.text('Szycie+', margin, 17.8);

  doc.setFont(FONT_NAME, 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(25, 25, 25);
  doc.text(p.badge, margin + 25.5, 17.8);

  doc.setFont(FONT_NAME, 'normal');
  doc.setFontSize(8);
  doc.setTextColor(75, 75, 75);
  doc.text(p.subtitle, margin, 22.8);

  // Right: Store number + name, issue date, order number / quote status
  doc.setFont(FONT_NAME, 'bold');
  doc.setFontSize(9);
  doc.setTextColor(0, 0, 0);
  doc.text(`Sklep ${p.storeNumer} ${p.storeName}`, PAGE_WIDTH - margin, 15.2, { align: 'right' });

  doc.setFont(FONT_NAME, 'normal');
  doc.setFontSize(8);
  doc.setTextColor(45, 45, 45);
  doc.text(`Data wystawienia: ${p.today}`, PAGE_WIDTH - margin, 19.6, { align: 'right' });

  doc.setFont(FONT_NAME, 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(0, 0, 0);
  doc.text(p.orderStatusText, PAGE_WIDTH - margin, 23.8, { align: 'right' });

  // Bottom crisp header divider
  doc.setDrawColor(160, 160, 160);
  doc.setLineWidth(0.35);
  doc.line(margin, 26.2, PAGE_WIDTH - margin, 26.2);

  return 29.5;
}

/**
 * Draws the unified rounded Configuration/Specification box and optional Seamstress Notes box.
 * Returns the next Y coordinate below the boxes.
 */
function drawUnifiedSpecAndNotes(
  doc: jsPDF,
  startY: number,
  params: {
    titleLine?: string;
    detailText?: string;
    notesLabel?: string;
    notesText?: string;
  }
): number {
  const margin = PAGE_MARGIN;
  let y = startY;

  const cleanTitle = params.titleLine?.trim() || '';
  if (cleanTitle) {
    doc.setFont(FONT_NAME, 'bold');
    doc.setFontSize(9.5);
    const titleLines = doc.splitTextToSize(cleanTitle, CONTENT_WIDTH - 8);

    doc.setFont(FONT_NAME, 'normal');
    doc.setFontSize(8);
    const detailLines = params.detailText?.trim()
      ? doc.splitTextToSize(params.detailText.trim(), CONTENT_WIDTH - 8)
      : [];

    const titleHeight = titleLines.length * 4.2;
    const detailHeight = detailLines.length > 0 ? detailLines.length * 3.8 + 1.2 : 0;
    const specBoxHeight = Math.max(12.5, 4.8 + titleHeight + detailHeight + 2.2);

    doc.setFillColor(250, 250, 250);
    doc.setDrawColor(30, 30, 30);
    doc.setLineWidth(0.35);
    doc.roundedRect(margin, y, CONTENT_WIDTH, specBoxHeight, 1.5, 1.5, 'FD');

    doc.setFont(FONT_NAME, 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(0, 0, 0);
    doc.text(titleLines, margin + 4, y + 5.6);

    if (detailLines.length > 0) {
      doc.setFont(FONT_NAME, 'normal');
      doc.setFontSize(8);
      doc.setTextColor(35, 35, 35);
      doc.text(detailLines, margin + 4, y + 5.6 + titleHeight + 0.8);
    }

    y += specBoxHeight + 2.8;
  }

  const cleanNotes = params.notesText?.trim() || '';
  if (cleanNotes) {
    doc.setFont(FONT_NAME, 'normal');
    doc.setFontSize(8);
    const noteLines = doc.splitTextToSize(cleanNotes, CONTENT_WIDTH - 8).slice(0, 4);
    const notesBoxHeight = Math.max(10.5, 5.8 + noteLines.length * 3.8 + 2);

    doc.setFillColor(244, 244, 245);
    doc.setDrawColor(40, 40, 40);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, y, CONTENT_WIDTH, notesBoxHeight, 1.5, 1.5, 'FD');

    doc.setFont(FONT_NAME, 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(0, 0, 0);
    doc.text(params.notesLabel || 'UWAGI DLA KRAWCOWEJ:', margin + 4, y + 4.4);

    doc.setFont(FONT_NAME, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(15, 15, 15);
    doc.text(noteLines, margin + 4, y + 8.4);

    y += notesBoxHeight + 3;
  }

  return y;
}

/**
 * Draws the unified 6-column dark-header cost table for a single project (used in both single PDFs & cart project cards).
 * Returns the finalY right below the table.
 */
function drawUnifiedProjectCostTable(
  doc: jsPDF,
  autoTable: (typeof import('jspdf-autotable'))['default'],
  startY: number,
  params: {
    items: QuoteLineItem[];
    totalAmount: number;
    totalLabel: string;
    compact?: boolean;
  }
): number {
  const margin = PAGE_MARGIN;
  const isCompact = params.compact ?? params.items.length > 6;

  autoTable(doc, {
    startY,
    margin: { left: margin, right: margin },
    head: [['Lp.', 'Referencja', 'Opis pozycji', 'Cena jedn.', 'Ilość', 'Wartość']],
    body: params.items.map((item, idx) => [
      String(idx + 1),
      item.referencja || '—',
      item.opis,
      formatPln(item.cenaJednostkowa),
      formatLineItemQuantity(item),
      formatPln(item.suma),
    ]),
    foot: [
      [
        {
          content: params.totalLabel,
          colSpan: 5,
          styles: { halign: 'right', fontStyle: 'bold', fontSize: 9 },
        },
        {
          content: formatPln(params.totalAmount),
          styles: { halign: 'right', fontStyle: 'bold', fontSize: 10 },
        },
      ],
    ],
    theme: 'grid',
    styles: {
      font: FONT_NAME,
      fontSize: isCompact ? 7.8 : 8.3,
      cellPadding: isCompact ? 1.8 : 2.3,
      textColor: [15, 15, 15],
      lineColor: [185, 185, 185],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [25, 25, 25],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      lineColor: [25, 25, 25],
      lineWidth: 0.3,
    },
    footStyles: {
      fillColor: [245, 245, 245],
      textColor: [0, 0, 0],
      lineColor: [20, 20, 20],
      lineWidth: 0.4,
    },
    columnStyles: {
      0: { cellWidth: UNIFIED_COL_WIDTHS.lp, halign: 'center' },
      1: { cellWidth: UNIFIED_COL_WIDTHS.ref, fontStyle: 'bold' },
      2: { cellWidth: UNIFIED_COL_WIDTHS.opis },
      3: { cellWidth: UNIFIED_COL_WIDTHS.cena, halign: 'right' },
      4: { cellWidth: UNIFIED_COL_WIDTHS.ilosc, halign: 'right' },
      5: { cellWidth: UNIFIED_COL_WIDTHS.wartosc, halign: 'right', fontStyle: 'bold' },
    },
  });

  const lastTable = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
  return lastTable?.finalY ?? startY + 45;
}

/**
 * Draws the framed technical visualization / sketch (or 5mm handwritten grid when emptyGrid is true).
 */
function drawUnifiedVisualFrame(
  doc: jsPDF,
  params: {
    startY: number;
    maxBottomY: number;
    label: string;
    image?: { dataUrl: string; width: number; height: number } | null;
    emptyGrid?: boolean;
  }
): void {
  const margin = PAGE_MARGIN;
  const labelY = params.startY;
  const boxTopY = labelY + 2.5;
  const availableHeight = params.maxBottomY - boxTopY;

  if (availableHeight < 28) return;

  doc.setFont(FONT_NAME, 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(0, 0, 0);
  doc.text(params.label, margin, labelY);

  if (params.image) {
    const imgPadding = 2.5;
    const maxW = CONTENT_WIDTH - imgPadding * 2;
    const maxH = availableHeight - imgPadding * 2;
    const imgRatio = params.image.width / Math.max(1, params.image.height);

    let drawW = maxW;
    let drawH = drawW / imgRatio;
    if (drawH > maxH) {
      drawH = maxH;
      drawW = drawH * imgRatio;
    }

    const boxHeight = Math.min(availableHeight, drawH + imgPadding * 2);
    const drawX = margin + (CONTENT_WIDTH - drawW) / 2;
    const drawY = boxTopY + (boxHeight - drawH) / 2;

    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(160, 160, 160);
    doc.setLineWidth(0.3);
    doc.roundedRect(margin, boxTopY, CONTENT_WIDTH, boxHeight, 1.5, 1.5, 'FD');

    doc.addImage(params.image.dataUrl, 'PNG', drawX, drawY, drawW, drawH);
    return;
  }

  if (params.emptyGrid) {
    const boxHeight = availableHeight;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(130, 130, 130);
    doc.setLineWidth(0.35);
    doc.roundedRect(margin, boxTopY, CONTENT_WIDTH, boxHeight, 1.5, 1.5, 'FD');

    doc.setDrawColor(220, 220, 220);
    doc.setLineWidth(0.15);
    const gridStep = 5;
    for (let gx = margin + gridStep; gx < margin + CONTENT_WIDTH; gx += gridStep) {
      doc.line(gx, boxTopY + 0.5, gx, boxTopY + boxHeight - 0.5);
    }
    for (let gy = boxTopY + gridStep; gy < boxTopY + boxHeight; gy += gridStep) {
      doc.line(margin + 0.5, gy, margin + CONTENT_WIDTH - 0.5, gy);
    }
  }
}

/**
 * Draws the standard footer disclaimer + two signature lines pinned to the bottom of the A4 page.
 */
function drawUnifiedFooterSignatures(
  doc: jsPDF,
  params: {
    noteText: string;
    clientSignatureLabel: string;
    pageNumberLabel?: string;
  }
): void {
  const margin = PAGE_MARGIN;
  const footerDividerY = 262;

  doc.setDrawColor(150, 150, 150);
  doc.setLineWidth(0.3);
  doc.line(margin, footerDividerY, PAGE_WIDTH - margin, footerDividerY);

  doc.setFont(FONT_NAME, 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(60, 60, 60);
  const noteLines = doc.splitTextToSize(params.noteText, CONTENT_WIDTH);
  doc.text(noteLines, margin, footerDividerY + 4.2);

  const sigY = 281;
  doc.setDrawColor(40, 40, 40);
  doc.setLineWidth(0.3);
  doc.line(margin, sigY, margin + 72, sigY);
  doc.line(PAGE_WIDTH - margin - 72, sigY, PAGE_WIDTH - margin, sigY);

  doc.setFont(FONT_NAME, 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(40, 40, 40);
  doc.text('Podpis doradcy sklepu', margin + 36, sigY + 3.8, { align: 'center' });
  doc.text(params.clientSignatureLabel, PAGE_WIDTH - margin - 36, sigY + 3.8, { align: 'center' });

  if (params.pageNumberLabel) {
    doc.setFontSize(7);
    doc.setTextColor(110, 110, 110);
    doc.text(params.pageNumberLabel, PAGE_WIDTH - margin, 290, { align: 'right' });
  }
}

/**
 * Draws a clean, quiet bottom footer on intermediate technical cards in a collective cart PDF.
 */
function drawCardPageFooter(
  doc: jsPDF,
  pageIndex: number,
  totalPages: number,
  projectNumber: number
): void {
  const margin = PAGE_MARGIN;
  doc.setDrawColor(180, 180, 180);
  doc.setLineWidth(0.25);
  doc.line(margin, 283, PAGE_WIDTH - margin, 283);

  doc.setFont(FONT_NAME, 'normal');
  doc.setFontSize(7.3);
  doc.setTextColor(90, 90, 90);
  doc.text(
    `Karta techniczna projektu #${projectNumber} · Podsumowanie kosztów całego zlecenia znajduje się na ostatniej stronie.`,
    margin,
    287.5
  );
  doc.text(`Strona ${pageIndex} z ${totalPages}`, PAGE_WIDTH - margin, 287.5, { align: 'right' });
}

// ============================================================================
// 1. SINGLE PROJECT PDF (Szycie / Skracanie / Poszewka na suwak)
// ============================================================================

export async function exportQuoteToPdf(params: {
  storeName: string;
  storeNumer: string;
  orderNumber?: string;
  type: CurtainType;
  style: CurtainStyle;
  mode?: 'szycie' | 'skracanie';
  shorteningSide?: ShorteningSide;
  customHeaderBadge?: string;
  customConfigTitle?: string;
  customFilePrefix?: string;
  dimensionsSummary: string;
  seamstressNotes?: string;
  items: QuoteLineItem[];
  totalAmount: number;
  svgElement?: SVGSVGElement | null;
  gatheredSvgElement?: SVGSVGElement | null;
  flatCaption?: string;
  gatheredCaption?: string;
}): Promise<void> {
  const [{ jsPDF }, { default: autoTable }, fonts] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    loadPolishFonts(),
  ]);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  registerPolishFont(doc, fonts);

  const today = new Date().toLocaleDateString('pl-PL');
  const isShortening = params.mode === 'skracanie';
  const shorteningSideLabel = params.shorteningSide === 'gora' ? 'od góry' : 'od dołu';

  const headerBadge =
    params.customHeaderBadge ||
    (isShortening ? 'USŁUGA SKRACANIA GOTOWCA' : 'USŁUGA SZYCIA NA WYMIAR');

  const configTitle =
    params.customConfigTitle ||
    (isShortening
      ? `Konfiguracja: Skracanie gotowca (${shorteningSideLabel}) · ${params.type}`
      : `Konfiguracja: ${params.type} · ${params.style}`);

  const orderStatusText = params.orderNumber
    ? `Nr zlecenia: #${params.orderNumber}`
    : 'Wycena wstępna';

  // Two separate A4 pages when gatheredSvgElement is provided (Zasłony · Kółka):
  //   Page 1 -> DLA KRAWCOWEJ (summary table + flat technical drawing)
  //   Page 2 -> DLA KLIENTA   (summary table + gathered finished preview)
  if (params.svgElement && params.gatheredSvgElement) {
    const [flatPng, gatheredPng] = await Promise.all([
      renderSvgToMonochromePngDataUrl(params.svgElement, 1200, 1000),
      renderSvgToMonochromePngDataUrl(params.gatheredSvgElement, 1200, 1000),
    ]);

    if (flatPng && gatheredPng) {
      // PAGE 1: SEAMSTRESS (FLAT)
      let y1 = drawUnifiedHeader(doc, {
        badge: 'DLA KRAWCOWEJ — USŁUGA SZYCIA NA WYMIAR',
        subtitle: 'Karta robocza dla krawcowej · wymiary na płasko',
        storeNumer: params.storeNumer,
        storeName: params.storeName,
        today,
        orderStatusText,
      });
      y1 = drawUnifiedSpecAndNotes(doc, y1, {
        notesLabel: 'UWAGI DLA KRAWCOWEJ:',
        notesText: params.seamstressNotes,
      });
      const tableEndY1 = drawUnifiedProjectCostTable(doc, autoTable, y1, {
        items: params.items,
        totalAmount: params.totalAmount,
        totalLabel: 'SUMA BRUTTO:',
      });
      drawUnifiedVisualFrame(doc, {
        startY: tableEndY1 + 6.5,
        maxBottomY: 258,
        label: params.flatCaption || 'WIZUALIZACJA DLA KRAWCOWEJ — NA PŁASKO',
        image: { dataUrl: flatPng, width: 1200, height: 1000 },
      });
      drawUnifiedFooterSignatures(doc, {
        noteText:
          'Egzemplarz dla krawcowej — wymiary na rysunku podano na płasko (przed zmarszczeniem). Prosimy o weryfikację uwag oraz ilości tkaniny przed rozpoczęciem szycia.',
        clientSignatureLabel: 'Podpis krawcowej / odbiór zlecenia',
        pageNumberLabel: 'Dla krawcowej · Strona 1 z 2',
      });

      // PAGE 2: CLIENT (GATHERED)
      doc.addPage();
      let y2 = drawUnifiedHeader(doc, {
        badge: 'DLA KLIENTA — USŁUGA SZYCIA NA WYMIAR',
        subtitle: 'Wycena i wizualizacja gotowego produktu po zmarszczeniu',
        storeNumer: params.storeNumer,
        storeName: params.storeName,
        today,
        orderStatusText,
      });
      y2 = drawUnifiedSpecAndNotes(doc, y2, {
        notesLabel: 'UWAGI DLA KRAWCOWEJ:',
        notesText: params.seamstressNotes,
      });
      const tableEndY2 = drawUnifiedProjectCostTable(doc, autoTable, y2, {
        items: params.items,
        totalAmount: params.totalAmount,
        totalLabel: 'SUMA BRUTTO:',
      });
      drawUnifiedVisualFrame(doc, {
        startY: tableEndY2 + 6.5,
        maxBottomY: 258,
        label: params.gatheredCaption || 'WIZUALIZACJA DLA KLIENTA — PO ZMARSZCZENIU',
        image: { dataUrl: gatheredPng, width: 1200, height: 1000 },
      });
      drawUnifiedFooterSignatures(doc, {
        noteText:
          'Wycena ma charakter kalkulacyjny na podstawie podanych wymiarów i wybranych materiałów. Prosimy o sprawdzenie wymiarów oraz pozycji kosztorysu przed akceptacją zlecenia.',
        clientSignatureLabel: 'Podpis klienta (akceptacja wymiarów i kosztorysu)',
        pageNumberLabel: 'Dla klienta · Strona 2 z 2',
      });

      const safeOrder = params.orderNumber ? `_${sanitizeFileSegment(params.orderNumber, '0')}` : '';
      const safeStore = sanitizeFileSegment(params.storeNumer, 'sklep');
      const safeDate = today.replace(/\./g, '-').replace(/[^0-9-]/g, '');
      const filePrefix = sanitizeFileSegment(
        params.customFilePrefix || (isShortening ? 'skracanie_gotowca' : 'wycena_szycia'),
        'wycena_szycia'
      );
      doc.save(`${filePrefix}_${safeStore}${safeOrder}_${safeDate}.pdf`);
      return;
    }
  }

  let cursorY = drawUnifiedHeader(doc, {
    badge: headerBadge,
    subtitle: 'Wycena i specyfikacja techniczna dla klienta',
    storeNumer: params.storeNumer,
    storeName: params.storeName,
    today,
    orderStatusText,
  });

  cursorY = drawUnifiedSpecAndNotes(doc, cursorY, {
    titleLine: configTitle,
    detailText: params.dimensionsSummary,
    notesLabel: 'UWAGI DLA KRAWCOWEJ:',
    notesText: params.seamstressNotes,
  });

  const tableEndY = drawUnifiedProjectCostTable(doc, autoTable, cursorY, {
    items: params.items,
    totalAmount: params.totalAmount,
    totalLabel: 'SUMA BRUTTO:',
  });

  // Monochrome Technical Visualization (fits cleanly above footer at y=262)
  const svgPng = await renderSvgToMonochromePngDataUrl(params.svgElement);
  if (svgPng) {
    drawUnifiedVisualFrame(doc, {
      startY: tableEndY + 6.5,
      maxBottomY: 258,
      label: 'WIZUALIZACJA TECHNICZNA / SZKIC',
      image: { dataUrl: svgPng, width: 1280, height: 880 },
    });
  }

  drawUnifiedFooterSignatures(doc, {
    noteText:
      'Wycena ma charakter kalkulacyjny na podstawie podanych wymiarów i wybranych materiałów. Prosimy o sprawdzenie wymiarów oraz pozycji kosztorysu przed akceptacją zlecenia.',
    clientSignatureLabel: 'Podpis klienta (akceptacja wymiarów i kosztorysu)',
  });

  const safeOrder = params.orderNumber ? `_${sanitizeFileSegment(params.orderNumber, '0')}` : '';
  const safeStore = sanitizeFileSegment(params.storeNumer, 'sklep');
  const safeDate = today.replace(/\./g, '-').replace(/[^0-9-]/g, '');
  const filePrefix = sanitizeFileSegment(
    params.customFilePrefix || (isShortening ? 'skracanie_gotowca' : 'wycena_szycia'),
    'wycena_szycia'
  );
  doc.save(`${filePrefix}_${safeStore}${safeOrder}_${safeDate}.pdf`);
}

// ============================================================================
// 2. SINGLE CUSTOM SERVICE PDF (Usługa niestandardowa)
// ============================================================================

export async function exportCustomQuoteToPdf(params: {
  storeName: string;
  storeNumer: string;
  orderNumber?: string;
  title: string;
  dimensionsText?: string;
  quantity: number;
  seamstressNotes?: string;
  items: QuoteLineItem[];
  totalAmount: number;
  sketchImageUrl?: string | null;
}): Promise<void> {
  const [{ jsPDF }, { default: autoTable }, fonts] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    loadPolishFonts(),
  ]);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  registerPolishFont(doc, fonts);

  const today = new Date().toLocaleDateString('pl-PL');
  const ilosc = Math.max(1, Math.round(params.quantity || 1));
  const cleanTitle = params.title.trim() || 'Usługa krawiecka niestandardowa';
  const cleanDims = params.dimensionsText?.trim() || '';

  const detailParts: string[] = [];
  if (cleanDims) detailParts.push(`Wymiary / parametry: ${cleanDims}`);
  detailParts.push(`Ilość: ${ilosc} ${odmianaSztuka(ilosc)}`);

  const orderStatusText = params.orderNumber
    ? `Nr zlecenia: #${params.orderNumber}`
    : 'Wycena wstępna';

  let cursorY = drawUnifiedHeader(doc, {
    badge: 'USŁUGA NIESTANDARDOWA',
    subtitle: 'Wycena i specyfikacja zlecenia indywidualnego',
    storeNumer: params.storeNumer,
    storeName: params.storeName,
    today,
    orderStatusText,
  });

  cursorY = drawUnifiedSpecAndNotes(doc, cursorY, {
    titleLine: `Przedmiot zlecenia: ${cleanTitle}`,
    detailText: detailParts.join(' · '),
    notesLabel: 'UWAGI DLA KRAWCOWEJ:',
    notesText: params.seamstressNotes,
  });

  const tableEndY = drawUnifiedProjectCostTable(doc, autoTable, cursorY, {
    items: params.items,
    totalAmount: params.totalAmount,
    totalLabel: `SUMA BRUTTO (${ilosc} ${odmianaSztuka(ilosc)}):`,
  });

  const monoSketch = await convertDataUrlToMonochromePng(params.sketchImageUrl);
  drawUnifiedVisualFrame(doc, {
    startY: tableEndY + 6.5,
    maxBottomY: 258,
    label: monoSketch
      ? 'WIZUALIZACJA TECHNICZNA / ZAŁĄCZONY SZKIC'
      : 'SZKIC TECHNICZNY / RYSUNEK ODRĘCZNY (MIEJSCE NA NOTATKI)',
    image: monoSketch,
    emptyGrid: !monoSketch,
  });

  drawUnifiedFooterSignatures(doc, {
    noteText:
      'Wycena ma charakter kalkulacyjny na podstawie podanych parametrów i wybranych materiałów. Prosimy o sprawdzenie zakresu prac, wymiarów oraz pozycji kosztorysu przed akceptacją zlecenia.',
    clientSignatureLabel: 'Podpis klienta (akceptacja zakresu i kosztorysu)',
  });

  const safeOrder = params.orderNumber ? `_${sanitizeFileSegment(params.orderNumber, '0')}` : '';
  const safeStore = sanitizeFileSegment(params.storeNumer, 'sklep');
  const safeDate = today.replace(/\./g, '-').replace(/[^0-9-]/g, '');
  doc.save(`usluga_niestandardowa_${safeStore}${safeOrder}_${safeDate}.pdf`);
}

// ============================================================================
// 3. COLLECTIVE CLIENT CART PDF (Project Technical Cards FIRST -> Summary LAST)
// ============================================================================

export async function exportCartToPdf(params: {
  storeName: string;
  storeNumer: string;
  orderNumber?: string;
  projects: CartProjectItem[];
}): Promise<void> {
  if (params.projects.length === 0) return;

  const [{ jsPDF }, { default: autoTable }, fonts] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    loadPolishFonts(),
  ]);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  registerPolishFont(doc, fonts);

  const today = new Date().toLocaleDateString('pl-PL');
  const grandTotal = getCartGrandTotal(params.projects);
  const projCount = params.projects.length;
  const orderStatusText = params.orderNumber
    ? `Nr zlecenia: #${params.orderNumber}`
    : 'Wycena zbiorcza';

  // Pre-convert all project preview images (and optional separate client gathered previews) in parallel
  const [monoPreviews, monoClientPreviews] = await Promise.all([
    Promise.all(params.projects.map((p) => convertDataUrlToMonochromePng(p.previewImageDataUrl))),
    Promise.all(
      params.projects.map((p) => convertDataUrlToMonochromePng(p.clientPreviewImageDataUrl))
    ),
  ]);

  const cardPageCount = params.projects.reduce(
    (sum, _, idx) => sum + (monoPreviews[idx] && monoClientPreviews[idx] ? 2 : 1),
    0
  );
  const totalPages = cardPageCount + 1;
  let currentPageIndex = 0;

  // ==========================================================================
  // PAGES 1..M — INDIVIDUAL PROJECT TECHNICAL CARDS (FIRST)
  // ==========================================================================
  for (let i = 0; i < projCount; i++) {
    const proj = params.projects[i];
    const displayTitle = formatCartProjectDisplayTitle(proj);
    const monoImg = monoPreviews[i];
    const monoClientImg = monoClientPreviews[i];
    const detailText =
      proj.dimensionsSummary || `Ilość: ${proj.quantity} ${odmianaSztuka(proj.quantity)}`;

    if (monoImg && monoClientImg) {
      // Seamstress A4 card (flat schematic + summary table)
      if (currentPageIndex > 0) doc.addPage();
      currentPageIndex += 1;

      let seamY = drawUnifiedHeader(doc, {
        badge: `DLA KRAWCOWEJ — PROJEKT #${i + 1} Z ${projCount}`,
        subtitle: 'Karta robocza dla krawcowej · wymiary na płasko',
        storeNumer: params.storeNumer,
        storeName: params.storeName,
        today,
        orderStatusText,
      });
      seamY = drawUnifiedSpecAndNotes(doc, seamY, {
        notesLabel: 'UWAGI DLA KRAWCOWEJ:',
        notesText: proj.seamstressNotes,
      });
      const seamTableEndY = drawUnifiedProjectCostTable(doc, autoTable, seamY, {
        items: proj.lineItems,
        totalAmount: proj.totalAmount,
        totalLabel: `SUMA PROJEKTU #${i + 1} (BRUTTO):`,
      });
      drawUnifiedVisualFrame(doc, {
        startY: seamTableEndY + 6.5,
        maxBottomY: 279,
        label: 'WIZUALIZACJA DLA KRAWCOWEJ — NA PŁASKO',
        image: monoImg,
      });
      drawCardPageFooter(doc, currentPageIndex, totalPages, i + 1);

      // Client A4 card (gathered preview + summary table)
      doc.addPage();
      currentPageIndex += 1;

      let clientY = drawUnifiedHeader(doc, {
        badge: `DLA KLIENTA — PROJEKT #${i + 1} Z ${projCount}`,
        subtitle: 'Wycena i wizualizacja gotowego produktu po zmarszczeniu',
        storeNumer: params.storeNumer,
        storeName: params.storeName,
        today,
        orderStatusText,
      });
      clientY = drawUnifiedSpecAndNotes(doc, clientY, {
        notesLabel: 'UWAGI DLA KRAWCOWEJ:',
        notesText: proj.seamstressNotes,
      });
      const clientTableEndY = drawUnifiedProjectCostTable(doc, autoTable, clientY, {
        items: proj.lineItems,
        totalAmount: proj.totalAmount,
        totalLabel: `SUMA PROJEKTU #${i + 1} (BRUTTO):`,
      });
      drawUnifiedVisualFrame(doc, {
        startY: clientTableEndY + 6.5,
        maxBottomY: 279,
        label: 'WIZUALIZACJA DLA KLIENTA — PO ZMARSZCZENIU',
        image: monoClientImg,
      });
      drawCardPageFooter(doc, currentPageIndex, totalPages, i + 1);
      continue;
    }

    if (currentPageIndex > 0) doc.addPage();
    currentPageIndex += 1;

    let cardY = drawUnifiedHeader(doc, {
      badge: `KARTA TECHNICZNA — PROJEKT #${i + 1} Z ${projCount}`,
      subtitle: 'Wycena i specyfikacja techniczna dla klienta',
      storeNumer: params.storeNumer,
      storeName: params.storeName,
      today,
      orderStatusText,
    });

    cardY = drawUnifiedSpecAndNotes(doc, cardY, {
      titleLine: `Projekt #${i + 1}: ${displayTitle}`,
      detailText,
      notesLabel: 'UWAGI DLA KRAWCOWEJ:',
      notesText: proj.seamstressNotes,
    });

    const cardTableEndY = drawUnifiedProjectCostTable(doc, autoTable, cardY, {
      items: proj.lineItems,
      totalAmount: proj.totalAmount,
      totalLabel: `SUMA PROJEKTU #${i + 1} (BRUTTO):`,
    });

    // Technical visualization / sketch (or 5mm handwritten grid for custom services without image)
    if (monoImg) {
      drawUnifiedVisualFrame(doc, {
        startY: cardTableEndY + 6.5,
        maxBottomY: 279,
        label: 'WIZUALIZACJA TECHNICZNA / SZKIC',
        image: monoImg,
      });
    } else if (proj.kind === 'niestandardowa') {
      drawUnifiedVisualFrame(doc, {
        startY: cardTableEndY + 6.5,
        maxBottomY: 279,
        label: 'SZKIC TECHNICZNY / RYSUNEK ODRĘCZNY (MIEJSCE NA NOTATKI)',
        emptyGrid: true,
      });
    }

    drawCardPageFooter(doc, currentPageIndex, totalPages, i + 1);
  }

  // ==========================================================================
  // FINAL PAGE (N+1) — COLLECTIVE COST SUMMARY & SIGNATURES (LAST)
  // ==========================================================================
  doc.addPage();

  const summaryStartY = drawUnifiedHeader(doc, {
    badge: `ZBIORCZA WYCENA ZLECENIA (${projCount} ${odmianaProjekt(projCount).toUpperCase()})`,
    subtitle: 'Podsumowanie kosztorysu wszystkich projektów klienta',
    storeNumer: params.storeNumer,
    storeName: params.storeName,
    today,
    orderStatusText,
  });

  // Build grouped table rows: Project subheader + individual line items (k.1, k.2, ...)
  type CellDef =
    | string
    | {
        content: string;
        colSpan?: number;
        styles?: Record<string, unknown>;
      };

  const summaryBody: CellDef[][] = [];
  params.projects.forEach((proj, pIdx) => {
    const displayTitle = formatCartProjectDisplayTitle(proj);
    const subParts = [`PROJEKT #${pIdx + 1}: ${displayTitle}`];
    if (proj.dimensionsSummary) {
      subParts.push(`(${proj.dimensionsSummary})`);
    }
    summaryBody.push([
      {
        content: subParts.join('  '),
        colSpan: 5,
        styles: {
          fillColor: [238, 240, 242],
          textColor: [0, 0, 0],
          fontStyle: 'bold',
          halign: 'left',
          fontSize: 8,
          cellPadding: { top: 2.2, bottom: 2.2, left: 2.5, right: 2.5 },
        },
      },
      {
        content: formatPln(proj.totalAmount),
        styles: {
          fillColor: [238, 240, 242],
          textColor: [0, 0, 0],
          fontStyle: 'bold',
          halign: 'right',
          fontSize: 8.2,
          cellPadding: { top: 2.2, bottom: 2.2, left: 2, right: 2.5 },
        },
      },
    ]);

    proj.lineItems.forEach((li, liIdx) => {
      summaryBody.push([
        `${pIdx + 1}.${liIdx + 1}`,
        li.referencja || '—',
        li.opis,
        formatPln(li.cenaJednostkowa),
        formatLineItemQuantity(li),
        formatPln(li.suma),
      ]);
    });
  });

  const totalRowCount = summaryBody.length;
  const compactSummary = totalRowCount > 14;

  autoTable(doc, {
    startY: summaryStartY,
    margin: { left: PAGE_MARGIN, right: PAGE_MARGIN, bottom: 40 },
    head: [['Lp.', 'Referencja', 'Opis pozycji', 'Cena jedn.', 'Ilość', 'Wartość']],
    body: summaryBody,
    foot: [
      [
        {
          content: `SUMA CAŁKOWITA ZLECENIA (${projCount} ${odmianaProjekt(projCount).toUpperCase()}, BRUTTO):`,
          colSpan: 5,
          styles: { halign: 'right', fontStyle: 'bold', fontSize: 9.2 },
        },
        {
          content: formatPln(grandTotal),
          styles: { halign: 'right', fontStyle: 'bold', fontSize: 10.5 },
        },
      ],
    ],
    theme: 'grid',
    styles: {
      font: FONT_NAME,
      fontSize: compactSummary ? 7.5 : 8.2,
      cellPadding: compactSummary ? 1.6 : 2.2,
      textColor: [15, 15, 15],
      lineColor: [185, 185, 185],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [25, 25, 25],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      lineColor: [25, 25, 25],
      lineWidth: 0.3,
    },
    footStyles: {
      fillColor: [245, 245, 245],
      textColor: [0, 0, 0],
      lineColor: [20, 20, 20],
      lineWidth: 0.45,
    },
    columnStyles: {
      0: { cellWidth: UNIFIED_COL_WIDTHS.lp, halign: 'center' },
      1: { cellWidth: UNIFIED_COL_WIDTHS.ref, fontStyle: 'bold' },
      2: { cellWidth: UNIFIED_COL_WIDTHS.opis },
      3: { cellWidth: UNIFIED_COL_WIDTHS.cena, halign: 'right' },
      4: { cellWidth: UNIFIED_COL_WIDTHS.ilosc, halign: 'right' },
      5: { cellWidth: UNIFIED_COL_WIDTHS.wartosc, halign: 'right', fontStyle: 'bold' },
    },
  });

  // If the summary table spilled onto an extra page, ensure footer goes cleanly at the bottom of the final page
  const lastTable = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
  const summaryEndY = lastTable?.finalY ?? 150;
  if (summaryEndY > 255) {
    doc.addPage();
  }

  const finalPageCount = doc.getNumberOfPages();
  drawUnifiedFooterSignatures(doc, {
    noteText:
      'Wycena zbiorcza obejmuje wszystkie projekty wyszczególnione powyżej. Szczegółowe karty techniczne oraz rysunki poszczególnych projektów znajdują się na poprzednich stronach.',
    clientSignatureLabel: 'Podpis klienta (akceptacja zlecenia)',
    pageNumberLabel: `Strona ${finalPageCount} z ${finalPageCount}`,
  });

  const safeOrder = params.orderNumber ? `_${sanitizeFileSegment(params.orderNumber, '0')}` : '';
  const safeStore = sanitizeFileSegment(params.storeNumer, 'sklep');
  const safeDate = today.replace(/\./g, '-').replace(/[^0-9-]/g, '');
  doc.save(`wycena_zbiorcza_${safeStore}${safeOrder}_${safeDate}.pdf`);
}

// ============================================================================
// 4. BROWSER A4 PRINT TRIGGERS (Isolated Single vs Collective Cart Print)
// ============================================================================

export function printCurrentQuoteA4(): void {
  document.body.classList.remove('printing-cart');
  window.print();
}

export function printCartQuoteA4(): void {
  document.body.classList.add('printing-cart');

  let cleaned = false;
  let fallbackTimer: number | undefined;
  let focusTimer: number | undefined;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (fallbackTimer !== undefined) window.clearTimeout(fallbackTimer);
    if (focusTimer !== undefined) window.clearTimeout(focusTimer);
    document.body.classList.remove('printing-cart');
    window.removeEventListener('afterprint', cleanup);
    window.removeEventListener('focus', handleFocusAfterPrint);
  };

  const handleFocusAfterPrint = () => {
    if (focusTimer !== undefined) window.clearTimeout(focusTimer);
    focusTimer = window.setTimeout(cleanup, 600);
  };

  window.addEventListener('afterprint', cleanup, { once: true });

  // Wait one frame so the browser applies body.printing-cart before snapshotting print layout
  requestAnimationFrame(() => {
    window.print();
    window.addEventListener('focus', handleFocusAfterPrint, { once: true });
    // Longer safety cleanup for mobile browsers that don't reliably fire afterprint
    fallbackTimer = window.setTimeout(cleanup, 12_000);
  });
}
