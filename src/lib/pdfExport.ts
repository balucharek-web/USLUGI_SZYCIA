import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  CalculatorMode,
  CartProjectItem,
  CurtainStyle,
  CurtainType,
  QuoteLineItem,
  ShorteningSide,
} from '../types/domain';
import { formatLineItemQuantity, formatPln } from './quoteEngine';

// Safe ASCII transliteration fallback used only if custom UTF-8 TTF fonts fail to load
function toAsciiFallback(input: string): string {
  const map: Record<string, string> = {
    ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z',
    Ą: 'A', Ć: 'C', Ę: 'E', Ł: 'L', Ń: 'N', Ó: 'O', Ś: 'S', Ź: 'Z', Ż: 'Z',
    '—': '-', '–': '-', '„': '"', '”': '"', '·': '|', '×': 'x',
  };
  return input.replace(/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ—–„”·×]/g, (ch) => map[ch] ?? ch);
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(''));
}

let cachedPolishFonts: { regular: string; bold: string } | null = null;

async function ensurePolishFonts(doc: jsPDF): Promise<boolean> {
  try {
    if (!cachedPolishFonts) {
      const [regRes, boldRes] = await Promise.all([
        fetch('./fonts/LiberationSans-Regular.ttf'),
        fetch('./fonts/LiberationSans-Bold.ttf'),
      ]);
      if (!regRes.ok || !boldRes.ok) {
        return false;
      }
      const [regBuf, boldBuf] = await Promise.all([
        regRes.arrayBuffer(),
        boldRes.arrayBuffer(),
      ]);
      cachedPolishFonts = {
        regular: arrayBufferToBase64(regBuf),
        bold: arrayBufferToBase64(boldBuf),
      };
    }

    doc.addFileToVFS('LiberationSans-Regular.ttf', cachedPolishFonts.regular);
    doc.addFont('LiberationSans-Regular.ttf', 'LiberationSans', 'normal');
    doc.addFileToVFS('LiberationSans-Bold.ttf', cachedPolishFonts.bold);
    doc.addFont('LiberationSans-Bold.ttf', 'LiberationSans', 'bold');
    doc.setFont('LiberationSans', 'normal');
    return true;
  } catch {
    return false;
  }
}

export async function captureSvgSnapshot(
  svgEl: SVGSVGElement | null | undefined
): Promise<{ dataUrl: string; aspectRatio: number } | null> {
  if (!svgEl) return null;
  return svgElementToPngDataUrl(svgEl);
}

async function svgElementToPngDataUrl(
  svgEl: SVGSVGElement
): Promise<{ dataUrl: string; aspectRatio: number } | null> {
  try {
    const viewBox = svgEl.viewBox?.baseVal;
    const vbW = viewBox && viewBox.width > 0 ? viewBox.width : 480;
    const vbH = viewBox && viewBox.height > 0 ? viewBox.height : 400;
    const aspectRatio = vbW / vbH;

    // Clone SVG with explicit width/height attributes for crisp 3x print rendering
    const cloned = svgEl.cloneNode(true) as SVGSVGElement;
    const targetW = 1440;
    const targetH = Math.round(targetW / aspectRatio);
    cloned.setAttribute('width', String(targetW));
    cloned.setAttribute('height', String(targetH));

    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(cloned);
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    return await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.filter = 'grayscale(100%) contrast(135%)';
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          URL.revokeObjectURL(url);
          resolve({ dataUrl: canvas.toDataURL('image/png'), aspectRatio });
        } else {
          URL.revokeObjectURL(url);
          resolve(null);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    });
  } catch {
    return null;
  }
}

export async function exportQuoteToPdf(params: {
  storeName: string;
  storeNumer: string;
  orderNumber?: string;
  type: CurtainType;
  style: CurtainStyle;
  mode?: CalculatorMode;
  shorteningSide?: ShorteningSide;
  customHeaderBadge?: string;
  customConfigTitle?: string;
  customFilePrefix?: string;
  dimensionsSummary: string;
  seamstressNotes?: string;
  items: QuoteLineItem[];
  totalAmount: number;
  svgElement?: SVGSVGElement | null;
}): Promise<void> {
  const {
    storeName,
    storeNumer,
    orderNumber,
    type,
    style,
    mode = 'szycie',
    shorteningSide = 'dol',
    customHeaderBadge,
    customConfigTitle,
    customFilePrefix,
    dimensionsSummary,
    seamstressNotes,
    items,
    totalAmount,
    svgElement,
  } = params;
  const isShortening = mode === 'skracanie';

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const hasUtf8Font = await ensurePolishFonts(doc);
  const fontFamily = hasUtf8Font ? 'LiberationSans' : 'helvetica';
  const txt = (s: string) => (hasUtf8Font ? s : toAsciiFallback(s));

  const pageW = 210;
  const marginX = 14;
  const contentW = pageW - marginX * 2;
  const today = new Date().toLocaleDateString('pl-PL');

  // Top crisp black header rule
  doc.setFillColor(0, 0, 0);
  doc.rect(marginX, 10, contentW, 1.2, 'F');

  // Clean High-Contrast Monochrome Header
  doc.setTextColor(0, 0, 0);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(17);
  doc.text('Szycie+', marginX, 19.5);

  doc.setTextColor(30, 30, 30);
  doc.setFontSize(8.5);
  doc.text(
    txt(
      customHeaderBadge ||
        (isShortening ? 'USŁUGA SKRACANIA GOTOWCA' : 'USŁUGA SZYCIA NA WYMIAR')
    ),
    marginX + 27,
    19.5
  );

  doc.setTextColor(64, 64, 64);
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(9.5);
  doc.text(txt('Wycena i specyfikacja techniczna dla klienta'), marginX, 24.8);

  // Right-aligned store & document info
  doc.setTextColor(0, 0, 0);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(10);
  doc.text(txt(`Sklep ${storeNumer} ${storeName}`), pageW - marginX, 18, {
    align: 'right',
  });
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(40, 40, 40);
  doc.text(txt(`Data wystawienia: ${today}`), pageW - marginX, 22.8, { align: 'right' });
  doc.setFont(fontFamily, 'bold');
  doc.setTextColor(0, 0, 0);
  doc.text(
    txt(orderNumber ? `Nr zlecenia: #${orderNumber}` : 'Wycena wstępna'),
    pageW - marginX,
    27,
    { align: 'right' }
  );

  // Header divider
  doc.setDrawColor(160, 160, 160);
  doc.setLineWidth(0.35);
  doc.line(marginX, 29.8, pageW - marginX, 29.8);

  // Project Specification Box (crisp B&W bordered)
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.8);
  const summaryLines = doc.splitTextToSize(txt(dimensionsSummary), contentW - 7) as string[];
  const specBoxH = Math.max(16, 11 + summaryLines.length * 4.1);

  doc.setFillColor(250, 250, 250);
  doc.setDrawColor(30, 30, 30);
  doc.setLineWidth(0.35);
  doc.roundedRect(marginX, 33, contentW, specBoxH, 1.5, 1.5, 'FD');

  doc.setTextColor(0, 0, 0);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(10);
  const configTitle =
    customConfigTitle ||
    (isShortening
      ? shorteningSide === 'gora'
        ? `Konfiguracja: ${type} · Skracanie od góry (${style})`
        : `Konfiguracja: ${type} · Skracanie od dołu`
      : `Konfiguracja: ${type} · ${style}`);
  doc.text(txt(configTitle), marginX + 3.5, 38.8);

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(25, 25, 25);
  doc.text(summaryLines, marginX + 3.5, 44);

  let nextSectionY = 33 + specBoxH + 6;

  // Optional Seamstress Notes Box (monochrome high-contrast)
  const trimmedNotes = seamstressNotes?.trim();
  if (trimmedNotes) {
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(8.6);
    const noteLines = doc.splitTextToSize(txt(trimmedNotes), contentW - 7) as string[];
    const clampedLines = noteLines.slice(0, 5);
    const notesBoxTopY = 33 + specBoxH + 2.5;
    const notesBoxH = 8.5 + clampedLines.length * 4;

    doc.setFillColor(244, 244, 245);
    doc.setDrawColor(30, 30, 30);
    doc.roundedRect(marginX, notesBoxTopY, contentW, notesBoxH, 1.5, 1.5, 'FD');

    doc.setTextColor(0, 0, 0);
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(8.2);
    doc.text(txt('UWAGI DLA KRAWCOWEJ / DO ZLECENIA:'), marginX + 3.5, notesBoxTopY + 4.8);

    doc.setTextColor(20, 20, 20);
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(8.6);
    doc.text(clampedLines, marginX + 3.5, notesBoxTopY + 9.2);

    nextSectionY = notesBoxTopY + notesBoxH + 5.5;
  }

  // Section 1: Cost Breakdown Table (high-contrast monochrome)
  doc.setTextColor(0, 0, 0);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(9.5);
  doc.text(txt('1. KOSZTORYS MATERIAŁÓW I USŁUG'), marginX, nextSectionY);

  autoTable(doc, {
    startY: nextSectionY + 2.2,
    margin: { left: marginX, right: marginX },
    head: [[txt('Lp.'), txt('Referencja'), txt('Opis pozycji'), txt('Cena jedn.'), txt('Ilość'), txt('Wartość')]],
    body: items.map((item, idx) => [
      String(idx + 1),
      txt(item.referencja),
      txt(item.opis),
      txt(`${item.cenaJednostkowa.toFixed(2).replace('.', ',')} zł`),
      txt(formatLineItemQuantity(item)),
      txt(`${item.suma.toFixed(2).replace('.', ',')} zł`),
    ]),
    foot: [
      [
        '',
        '',
        '',
        '',
        txt('SUMA BRUTTO:'),
        txt(`${totalAmount.toFixed(2).replace('.', ',')} zł`),
      ],
    ],
    theme: 'grid',
    headStyles: {
      fillColor: [240, 240, 240],
      textColor: [0, 0, 0],
      lineColor: [30, 30, 30],
      lineWidth: 0.35,
      font: fontFamily,
      fontSize: 8.5,
      fontStyle: 'bold',
      cellPadding: 2.2,
    },
    footStyles: {
      fillColor: [240, 240, 240],
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.4,
      font: fontFamily,
      fontStyle: 'bold',
      fontSize: 9.8,
      cellPadding: 2.6,
    },
    alternateRowStyles: {
      fillColor: [255, 255, 255],
    },
    styles: {
      font: fontFamily,
      fontSize: 8.5,
      cellPadding: items.length > 6 ? 1.7 : 2.1,
      lineColor: [180, 180, 180],
      lineWidth: 0.2,
      textColor: [0, 0, 0],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { cellWidth: 24, fontStyle: 'bold' },
      3: { halign: 'right', cellWidth: 24 },
      4: { halign: 'right', cellWidth: 30 },
      5: { halign: 'right', cellWidth: 26, fontStyle: 'bold' },
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 125;

  // Section 2: Technical Visualization (exact aspect ratio, fitted neatly above footer)
  const footerTopY = 262;
  if (svgElement) {
    const rendered = await svgElementToPngDataUrl(svgElement);
    if (rendered) {
      const sectionTitleY = finalY + 8;
      const boxTopY = sectionTitleY + 2.5;
      const availableH = footerTopY - boxTopY - 4;
      if (availableH >= 48) {
        doc.setTextColor(0, 0, 0);
        doc.setFont(fontFamily, 'bold');
        doc.setFontSize(9.5);
        doc.text(txt('2. WIZUALIZACJA TECHNICZNA PRODUKTU'), marginX, sectionTitleY);

        const maxImgH = Math.min(108, availableH - 6);
        const maxImgW = Math.min(138, contentW - 10);
        let drawH = maxImgH;
        let drawW = drawH * rendered.aspectRatio;
        if (drawW > maxImgW) {
          drawW = maxImgW;
          drawH = drawW / rendered.aspectRatio;
        }

        const boxH = drawH + 6;
        doc.setDrawColor(120, 120, 120);
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(marginX, boxTopY, contentW, boxH, 1.5, 1.5, 'FD');

        const imgX = marginX + (contentW - drawW) / 2;
        const imgY = boxTopY + 3;
        doc.addImage(rendered.dataUrl, 'PNG', imgX, imgY, drawW, drawH);
      }
    }
  }

  // Footer note & client/advisor signature lines
  doc.setDrawColor(80, 80, 80);
  doc.setLineWidth(0.35);
  doc.line(marginX, footerTopY, pageW - marginX, footerTopY);

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(40, 40, 40);
  doc.text(
    txt(
      'Wycena ma charakter kalkulacyjny. Prosimy o sprawdzenie wymiarów, stylu zawieszenia oraz punktu pomiaru wysokości przed przekazaniem zlecenia do realizacji.'
    ),
    marginX,
    footerTopY + 4.5,
    { maxWidth: contentW }
  );

  const sigY = 281;
  doc.setDrawColor(30, 30, 30);
  doc.setLineWidth(0.35);
  doc.line(marginX, sigY, marginX + 76, sigY);
  doc.line(pageW - marginX - 76, sigY, pageW - marginX, sigY);

  doc.setFontSize(8);
  doc.setTextColor(20, 20, 20);
  doc.text(txt('Podpis doradcy sklepu'), marginX + 38, sigY + 4.5, { align: 'center' });
  doc.text(txt('Podpis klienta (akceptacja wymiarów i kosztorysu)'), pageW - marginX - 38, sigY + 4.5, {
    align: 'center',
  });

  const fileName = orderNumber
    ? `zlecenie_${orderNumber}.pdf`
    : customFilePrefix
      ? `${customFilePrefix}_${today.replace(/\./g, '-')}.pdf`
      : isShortening
        ? `skracanie_${toAsciiFallback(type)}_${shorteningSide}_${today.replace(/\./g, '-')}.pdf`
        : `wycena_${toAsciiFallback(type)}_${toAsciiFallback(style)}_${today.replace(/\./g, '-')}.pdf`;
  doc.save(fileName);
}

async function rasterizeImageMonochrome(
  srcUrl: string
): Promise<{ dataUrl: string; aspectRatio: number } | null> {
  try {
    return await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || 840;
        const h = img.naturalHeight || 640;
        const aspectRatio = w / h;
        const maxW = 1260;
        const targetW = Math.min(maxW, w);
        const targetH = Math.round(targetW / aspectRatio);
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.filter = 'grayscale(100%) contrast(120%)';
        ctx.drawImage(img, 0, 0, targetW, targetH);
        resolve({ dataUrl: canvas.toDataURL('image/jpeg', 0.85), aspectRatio });
      };
      img.onerror = () => resolve(null);
      img.src = srcUrl;
    });
  } catch {
    return null;
  }
}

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
  const {
    storeName,
    storeNumer,
    orderNumber,
    title,
    dimensionsText,
    quantity,
    seamstressNotes,
    items,
    totalAmount,
    sketchImageUrl,
  } = params;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const hasUtf8Font = await ensurePolishFonts(doc);
  const fontFamily = hasUtf8Font ? 'LiberationSans' : 'helvetica';
  const txt = (s: string) => (hasUtf8Font ? s : toAsciiFallback(s));

  const pageW = 210;
  const marginX = 14;
  const contentW = pageW - marginX * 2;
  const today = new Date().toLocaleDateString('pl-PL');
  const ilosc = Math.max(1, Math.round(quantity || 1));

  // Top crisp black rule
  doc.setFillColor(0, 0, 0);
  doc.rect(marginX, 10, contentW, 1.2, 'F');

  doc.setTextColor(0, 0, 0);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(17);
  doc.text('Szycie+', marginX, 19.5);

  doc.setTextColor(30, 30, 30);
  doc.setFontSize(8.5);
  doc.text(txt('USŁUGA NIESTANDARDOWA'), marginX + 27, 19.5);

  doc.setTextColor(64, 64, 64);
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(9.5);
  doc.text(txt('Wycena i specyfikacja zlecenia indywidualnego'), marginX, 24.8);

  doc.setTextColor(0, 0, 0);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(10);
  doc.text(txt(`Sklep ${storeNumer} ${storeName}`), pageW - marginX, 18, { align: 'right' });
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(40, 40, 40);
  doc.text(txt(`Data wystawienia: ${today}`), pageW - marginX, 22.8, { align: 'right' });
  doc.setFont(fontFamily, 'bold');
  doc.setTextColor(0, 0, 0);
  doc.text(
    txt(orderNumber ? `Nr zlecenia: #${orderNumber}` : 'Wycena wstępna'),
    pageW - marginX,
    27,
    { align: 'right' }
  );

  doc.setDrawColor(160, 160, 160);
  doc.setLineWidth(0.35);
  doc.line(marginX, 29.8, pageW - marginX, 29.8);

  // Specification summary box
  const cleanTitle = title.trim() || 'Usługa krawiecka niestandardowa';
  const detailsText = [
    dimensionsText?.trim() ? `Wymiary / parametry: ${dimensionsText.trim()}` : null,
    `Ilość: ${ilosc} szt.`,
  ]
    .filter(Boolean)
    .join(' · ');

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.8);
  const titleLines = doc.splitTextToSize(txt(cleanTitle), contentW - 7) as string[];
  const detailLines = doc.splitTextToSize(txt(detailsText), contentW - 7) as string[];
  const specBoxH = Math.max(16, 7 + titleLines.length * 4.4 + detailLines.length * 4.1);

  doc.setFillColor(250, 250, 250);
  doc.setDrawColor(30, 30, 30);
  doc.setLineWidth(0.35);
  doc.roundedRect(marginX, 33, contentW, specBoxH, 1.5, 1.5, 'FD');

  doc.setTextColor(0, 0, 0);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(10);
  doc.text(titleLines, marginX + 3.5, 38.8);

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(25, 25, 25);
  doc.text(detailLines, marginX + 3.5, 38.8 + titleLines.length * 4.4 + 0.8);

  let nextSectionY = 33 + specBoxH + 5.5;

  const trimmedNotes = seamstressNotes?.trim();
  if (trimmedNotes) {
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(8.6);
    const noteLines = doc.splitTextToSize(txt(trimmedNotes), contentW - 7) as string[];
    const clampedLines = noteLines.slice(0, 5);
    const notesBoxTopY = 33 + specBoxH + 2.5;
    const notesBoxH = 8.5 + clampedLines.length * 4;

    doc.setFillColor(244, 244, 245);
    doc.setDrawColor(30, 30, 30);
    doc.roundedRect(marginX, notesBoxTopY, contentW, notesBoxH, 1.5, 1.5, 'FD');

    doc.setTextColor(0, 0, 0);
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(8.2);
    doc.text(txt('UWAGI DLA KRAWCOWEJ / DO ZLECENIA:'), marginX + 3.5, notesBoxTopY + 4.8);

    doc.setTextColor(20, 20, 20);
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(8.6);
    doc.text(clampedLines, marginX + 3.5, notesBoxTopY + 9.2);

    nextSectionY = notesBoxTopY + notesBoxH + 5.5;
  }

  // Section 1: Cost Breakdown Table
  doc.setTextColor(0, 0, 0);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(9.5);
  doc.text(txt('1. KOSZTORYS MATERIAŁÓW I USŁUG'), marginX, nextSectionY);

  autoTable(doc, {
    startY: nextSectionY + 2.2,
    margin: { left: marginX, right: marginX },
    head: [[txt('Lp.'), txt('Referencja'), txt('Opis pozycji'), txt('Cena jedn.'), txt('Ilość'), txt('Wartość')]],
    body: items.map((item, idx) => [
      String(idx + 1),
      txt(item.referencja || '—'),
      txt(item.opis),
      txt(`${item.cenaJednostkowa.toFixed(2).replace('.', ',')} zł`),
      txt(formatLineItemQuantity(item)),
      txt(`${item.suma.toFixed(2).replace('.', ',')} zł`),
    ]),
    foot: [
      [
        '',
        '',
        '',
        '',
        txt('SUMA BRUTTO:'),
        txt(`${totalAmount.toFixed(2).replace('.', ',')} zł`),
      ],
    ],
    theme: 'grid',
    headStyles: {
      fillColor: [240, 240, 240],
      textColor: [0, 0, 0],
      lineColor: [30, 30, 30],
      lineWidth: 0.35,
      font: fontFamily,
      fontSize: 8.5,
      fontStyle: 'bold',
      cellPadding: 2.2,
    },
    footStyles: {
      fillColor: [240, 240, 240],
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.4,
      font: fontFamily,
      fontStyle: 'bold',
      fontSize: 9.8,
      cellPadding: 2.6,
    },
    alternateRowStyles: {
      fillColor: [255, 255, 255],
    },
    styles: {
      font: fontFamily,
      fontSize: 8.5,
      cellPadding: items.length > 6 ? 1.7 : 2.1,
      lineColor: [180, 180, 180],
      lineWidth: 0.2,
      textColor: [0, 0, 0],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { cellWidth: 24, fontStyle: 'bold' },
      3: { halign: 'right', cellWidth: 24 },
      4: { halign: 'right', cellWidth: 30 },
      5: { halign: 'right', cellWidth: 26, fontStyle: 'bold' },
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 125;
  const footerTopY = 262;
  const sectionTitleY = finalY + 7.5;
  const boxTopY = sectionTitleY + 2.5;
  const availableH = footerTopY - boxTopY - 4;

  // Section 2: Sketch / Photo OR Blank Grid Box for Handwriting
  if (availableH >= 32) {
    doc.setTextColor(0, 0, 0);
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(9.5);
    doc.text(
      txt(
        sketchImageUrl
          ? '2. SZKIC TECHNICZNY / ZAŁĄCZONE ZDJĘCIE'
          : '2. SZKIC TECHNICZNY / RYSUNEK ODRĘCZNY (MIEJSCE NA NOTATKI)'
      ),
      marginX,
      sectionTitleY
    );

    const boxH = Math.min(110, availableH);
    doc.setDrawColor(80, 80, 80);
    doc.setFillColor(255, 255, 255);
    doc.setLineWidth(0.35);
    doc.roundedRect(marginX, boxTopY, contentW, boxH, 1.5, 1.5, 'FD');

    if (sketchImageUrl) {
      const rendered = await rasterizeImageMonochrome(sketchImageUrl);
      if (rendered) {
        const maxImgH = boxH - 4;
        const maxImgW = contentW - 4;
        let drawH = maxImgH;
        let drawW = drawH * rendered.aspectRatio;
        if (drawW > maxImgW) {
          drawW = maxImgW;
          drawH = drawW / rendered.aspectRatio;
        }
        const imgX = marginX + (contentW - drawW) / 2;
        const imgY = boxTopY + (boxH - drawH) / 2;
        doc.addImage(rendered.dataUrl, 'JPEG', imgX, imgY, drawW, drawH);
      }
    } else {
      // Crisp 5mm blank engineering grid for handwritten notes
      doc.setDrawColor(218, 218, 218);
      doc.setLineWidth(0.15);
      for (let gx = marginX + 5; gx < marginX + contentW; gx += 5) {
        doc.line(gx, boxTopY + 0.5, gx, boxTopY + boxH - 0.5);
      }
      for (let gy = boxTopY + 5; gy < boxTopY + boxH; gy += 5) {
        doc.line(marginX + 0.5, gy, marginX + contentW - 0.5, gy);
      }
    }
  }

  // Footer note & signature lines
  doc.setDrawColor(80, 80, 80);
  doc.setLineWidth(0.35);
  doc.line(marginX, footerTopY, pageW - marginX, footerTopY);

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(40, 40, 40);
  doc.text(
    txt(
      'Wycena ma charakter kalkulacyjny. Prosimy o sprawdzenie zakresu prac, wymiarów oraz pozycji kosztorysu przed przekazaniem zlecenia do realizacji.'
    ),
    marginX,
    footerTopY + 4.5,
    { maxWidth: contentW }
  );

  const sigY = 281;
  doc.setDrawColor(30, 30, 30);
  doc.setLineWidth(0.35);
  doc.line(marginX, sigY, marginX + 76, sigY);
  doc.line(pageW - marginX - 76, sigY, pageW - marginX, sigY);

  doc.setFontSize(8);
  doc.setTextColor(20, 20, 20);
  doc.text(txt('Podpis doradcy sklepu'), marginX + 38, sigY + 4.5, { align: 'center' });
  doc.text(txt('Podpis klienta (akceptacja zakresu i kosztorysu)'), pageW - marginX - 38, sigY + 4.5, {
    align: 'center',
  });

  const fileName = orderNumber
    ? `zlecenie_${orderNumber}.pdf`
    : `usluga_niestandardowa_${today.replace(/\./g, '-')}.pdf`;
  doc.save(fileName);
}

/**
 * Exports a multi-project client cart into one unified A4 monochrome PDF:
 * - Page 1: Combined client order quote with all projects' items grouped cleanly + Grand Total + signatures
 * - Following pages: Dedicated technical sheet + SVG/sketch drawing for each project in the cart
 */
export async function exportCartToPdf(params: {
  storeName: string;
  storeNumer: string;
  orderNumber?: string;
  projects: CartProjectItem[];
}): Promise<void> {
  const { storeName, storeNumer, orderNumber, projects } = params;
  if (projects.length === 0) return;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const hasUtf8Font = await ensurePolishFonts(doc);
  const fontFamily = hasUtf8Font ? 'LiberationSans' : 'helvetica';
  const txt = (s: string) => (hasUtf8Font ? s : toAsciiFallback(s));

  const pageW = 210;
  const pageH = 297;
  const marginX = 14;
  const contentW = pageW - marginX * 2;
  const today = new Date().toLocaleDateString('pl-PL');
  const grandTotal = Number(
    projects.reduce((acc, p) => acc + (Number(p.totalAmount) || 0), 0).toFixed(2)
  );

  // --- PAGE 1: COMBINED SUMMARY QUOTE ---
  doc.setFillColor(0, 0, 0);
  doc.rect(marginX, 10, contentW, 1.2, 'F');

  doc.setTextColor(0, 0, 0);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(17);
  doc.text('Szycie+', marginX, 19.5);

  doc.setTextColor(30, 30, 30);
  doc.setFontSize(8.5);
  doc.text(
    txt(`ZBIORCZA WYCENA ZLECENIA (${projects.length} PROJ.)`),
    marginX + 27,
    19.5
  );

  doc.setTextColor(64, 64, 64);
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(9.2);
  doc.text(txt('Podsumowanie kosztorysu wszystkich projektów klienta'), marginX, 24.8);

  doc.setTextColor(0, 0, 0);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(10);
  doc.text(txt(`Sklep ${storeNumer} ${storeName}`), pageW - marginX, 18, { align: 'right' });
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(40, 40, 40);
  doc.text(txt(`Data wystawienia: ${today}`), pageW - marginX, 22.8, { align: 'right' });
  doc.setFont(fontFamily, 'bold');
  doc.setTextColor(0, 0, 0);
  doc.text(
    txt(orderNumber ? `Nr zlecenia: #${orderNumber}` : 'Wycena zbiorcza'),
    pageW - marginX,
    27,
    { align: 'right' }
  );

  doc.setDrawColor(160, 160, 160);
  doc.setLineWidth(0.35);
  doc.line(marginX, 29.8, pageW - marginX, 29.8);

  // Build grouped table rows: a subtle project subheader row followed by that project's line items
  type TableRow = Array<string | { content: string; colSpan?: number; styles?: Record<string, unknown> }>;
  const tableBody: TableRow[] = [];

  projects.forEach((proj, pIdx) => {
    const kindDesc =
      proj.kind === 'niestandardowa'
        ? 'Usługa niestandardowa'
        : proj.kind === 'poszewka'
          ? 'Poszewka na suwak'
          : proj.kind === 'skracanie'
            ? proj.shorteningSide === 'gora'
              ? `${proj.type} · Skracanie od góry (${proj.style})`
              : `${proj.type} · Skracanie od dołu`
            : `${proj.type} · ${proj.style}`;

    tableBody.push([
      {
        content: txt(`PROJEKT #${pIdx + 1}: ${proj.label} — ${kindDesc}`),
        colSpan: 5,
        styles: {
          fillColor: [238, 240, 242],
          textColor: [0, 0, 0],
          fontStyle: 'bold',
          fontSize: 8.3,
          cellPadding: { top: 2.2, bottom: 2.2, left: 2.5, right: 2.5 },
        },
      },
      {
        content: txt(formatPln(proj.totalAmount)),
        styles: {
          fillColor: [238, 240, 242],
          textColor: [0, 0, 0],
          fontStyle: 'bold',
          fontSize: 8.3,
          halign: 'right',
          cellPadding: { top: 2.2, bottom: 2.2, left: 2.5, right: 2.5 },
        },
      },
    ]);

    proj.lineItems.forEach((li, liIdx) => {
      tableBody.push([
        `${pIdx + 1}.${liIdx + 1}`,
        txt(li.referencja || '—'),
        txt(li.opis),
        txt(formatPln(li.cenaJednostkowa)),
        txt(formatLineItemQuantity(li)),
        txt(formatPln(li.suma)),
      ]);
    });
  });

  autoTable(doc, {
    startY: 34,
    margin: { left: marginX, right: marginX, bottom: 32 },
    head: [[txt('Lp.'), txt('Referencja'), txt('Opis pozycji'), txt('Cena jedn.'), txt('Ilość'), txt('Wartość')]],
    body: tableBody,
    foot: [
      [
        {
          content: txt(`SUMA CAŁKOWITA ZLECENIA (${projects.length} PROJ., BRUTTO):`),
          colSpan: 5,
          styles: { halign: 'right', fontStyle: 'bold', fontSize: 9.5, textColor: [0, 0, 0] },
        },
        {
          content: txt(formatPln(grandTotal)),
          styles: { halign: 'right', fontStyle: 'bold', fontSize: 10.5, textColor: [0, 0, 0] },
        },
      ],
    ],
    theme: 'grid',
    styles: {
      font: fontFamily,
      fontSize: 8,
      textColor: [15, 15, 15],
      lineColor: [185, 185, 185],
      lineWidth: 0.2,
      cellPadding: 2,
    },
    headStyles: {
      fillColor: [25, 25, 25],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    footStyles: {
      fillColor: [245, 245, 245],
      lineColor: [0, 0, 0],
      lineWidth: 0.4,
    },
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
      1: { cellWidth: 25 },
      2: { cellWidth: 'auto' },
      3: { cellWidth: 23, halign: 'right' },
      4: { cellWidth: 25, halign: 'right' },
      5: { cellWidth: 25, halign: 'right', fontStyle: 'bold' },
    },
  });

  // Signatures at bottom of the last summary page
  const afterTableY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 180;
  let footerTopY = Math.max(afterTableY + 12, pageH - 34);
  if (footerTopY > pageH - 28) {
    doc.addPage();
    footerTopY = 26;
  }

  doc.setDrawColor(80, 80, 80);
  doc.setLineWidth(0.35);
  doc.line(marginX, footerTopY, pageW - marginX, footerTopY);

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(40, 40, 40);
  doc.text(
    txt(
      'Wycena zbiorcza obejmuje wszystkie projekty wyszczególnione powyżej. Szczegółowe karty techniczne oraz rysunki znajdują się na kolejnych stronach.'
    ),
    marginX,
    footerTopY + 4.5,
    { maxWidth: contentW }
  );

  const sigY = Math.min(pageH - 16, footerTopY + 18);
  doc.setDrawColor(30, 30, 30);
  doc.setLineWidth(0.35);
  doc.line(marginX, sigY, marginX + 76, sigY);
  doc.line(pageW - marginX - 76, sigY, pageW - marginX, sigY);

  doc.setFontSize(8);
  doc.setTextColor(20, 20, 20);
  doc.text(txt('Podpis doradcy sklepu'), marginX + 38, sigY + 4.5, { align: 'center' });
  doc.text(txt('Podpis klienta (akceptacja zlecenia)'), pageW - marginX - 38, sigY + 4.5, {
    align: 'center',
  });

  // --- DEDICATED TECHNICAL SHEET PER PROJECT (PAGES 2..N+1) ---
  projects.forEach((proj, pIdx) => {
    doc.addPage();

    doc.setFillColor(0, 0, 0);
    doc.rect(marginX, 10, contentW, 1, 'F');

    doc.setTextColor(0, 0, 0);
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(13);
    doc.text(txt(`KARTA TECHNICZNA — PROJEKT #${pIdx + 1} z ${projects.length}`), marginX, 18.5);

    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(9);
    doc.setTextColor(40, 40, 40);
    doc.text(
      txt(
        `${orderNumber ? `Zlecenie #${orderNumber} · ` : ''}Sklep ${storeNumer} ${storeName} · ${today}`
      ),
      pageW - marginX,
      18.5,
      { align: 'right' }
    );

    const kindDesc =
      proj.kind === 'niestandardowa'
        ? 'Usługa niestandardowa'
        : proj.kind === 'poszewka'
          ? 'Poszewka na suwak'
          : proj.kind === 'skracanie'
            ? proj.shorteningSide === 'gora'
              ? `${proj.type} · Skracanie od góry (${proj.style})`
              : `${proj.type} · Skracanie od dołu`
            : `${proj.type} · ${proj.style}`;

    const summaryText = proj.dimensionsSummary || 'Brak dodatkowych wymiarów';
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(8.8);
    const dimLines = doc.splitTextToSize(txt(summaryText), contentW - 8) as string[];
    const notesText = proj.seamstressNotes?.trim() || '';
    const notesLines = notesText
      ? (doc.splitTextToSize(txt(`Uwagi dla krawcowej: ${notesText}`), contentW - 8) as string[])
      : [];

    const specH = 12 + dimLines.length * 4.2 + (notesLines.length > 0 ? notesLines.length * 4.2 + 3 : 0);
    doc.setFillColor(250, 250, 250);
    doc.setDrawColor(30, 30, 30);
    doc.setLineWidth(0.35);
    doc.roundedRect(marginX, 23, contentW, specH, 1.5, 1.5, 'FD');

    doc.setTextColor(0, 0, 0);
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(10.5);
    doc.text(txt(`${proj.label} (${kindDesc})`), marginX + 4, 29.5);

    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(30, 30, 30);
    doc.text(dimLines, marginX + 4, 34.5);

    if (notesLines.length > 0) {
      const notesY = 34.5 + dimLines.length * 4.2 + 2;
      doc.setFont(fontFamily, 'bold');
      doc.setTextColor(0, 0, 0);
      doc.text(notesLines, marginX + 4, notesY);
    }

    // Compact items table for this project
    autoTable(doc, {
      startY: 23 + specH + 4,
      margin: { left: marginX, right: marginX },
      head: [[txt('Referencja'), txt('Pozycja'), txt('Ilość'), txt('Wartość')]],
      body: proj.lineItems.map((li) => [
        txt(li.referencja || '—'),
        txt(li.opis),
        txt(formatLineItemQuantity(li)),
        txt(formatPln(li.suma)),
      ]),
      theme: 'grid',
      styles: {
        font: fontFamily,
        fontSize: 8,
        textColor: [15, 15, 15],
        lineColor: [185, 185, 185],
        lineWidth: 0.2,
        cellPadding: 1.8,
      },
      headStyles: {
        fillColor: [35, 35, 35],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { cellWidth: 28 },
        1: { cellWidth: 'auto' },
        2: { cellWidth: 28, halign: 'right' },
        3: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
      },
    });

    const tableEndY =
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 110;
    const drawTitleY = tableEndY + 7;
    const boxTopY = drawTitleY + 3;
    const maxBoxH = Math.max(50, pageH - 18 - boxTopY);

    if (proj.previewImageDataUrl && maxBoxH >= 45) {
      doc.setFont(fontFamily, 'bold');
      doc.setFontSize(9);
      doc.setTextColor(0, 0, 0);
      doc.text(txt('WIZUALIZACJA TECHNICZNA / SZKIC'), marginX, drawTitleY);

      doc.setDrawColor(170, 170, 170);
      doc.setLineWidth(0.3);
      doc.roundedRect(marginX, boxTopY, contentW, maxBoxH, 1.5, 1.5, 'S');

      const aspect = proj.previewAspectRatio && proj.previewAspectRatio > 0 ? proj.previewAspectRatio : 1.2;
      const pad = 4;
      const availW = contentW - pad * 2;
      const availH = maxBoxH - pad * 2;
      let imgW = availW;
      let imgH = imgW / aspect;
      if (imgH > availH) {
        imgH = availH;
        imgW = imgH * aspect;
      }
      const imgX = marginX + (contentW - imgW) / 2;
      const imgY = boxTopY + (maxBoxH - imgH) / 2;
      try {
        doc.addImage(proj.previewImageDataUrl, 'PNG', imgX, imgY, imgW, imgH);
      } catch {
        // Ignore invalid data URL fallback
      }
    }
  });

  const fileName = orderNumber
    ? `zlecenie_zbiorcze_${orderNumber}.pdf`
    : `wycena_zbiorcza_${storeNumer}_${today.replace(/\./g, '-')}.pdf`;
  doc.save(fileName);
}

export function printCurrentQuoteA4(): void {
  window.print();
}
