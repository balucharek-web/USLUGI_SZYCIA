import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  CalculatorMode,
  CurtainStyle,
  CurtainType,
  QuoteLineItem,
  ShorteningSide,
} from '../types/domain';
import { formatLineItemQuantity } from './quoteEngine';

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

  // Top emerald accent bar
  doc.setFillColor(4, 120, 87);
  doc.rect(marginX, 10, contentW, 2.2, 'F');

  // Clean Executive Header (light background, crisp on B&W and color printers)
  doc.setTextColor(15, 23, 42);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(17);
  doc.text('Szycie+', marginX, 20);

  doc.setTextColor(4, 120, 87);
  doc.setFontSize(8.5);
  doc.text(
    txt(isShortening ? 'USŁUGA SKRACANIA GOTOWCA' : 'USŁUGA SZYCIA NA WYMIAR'),
    marginX + 27,
    20
  );

  doc.setTextColor(71, 85, 105);
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(9.5);
  doc.text(txt('Wycena i specyfikacja techniczna dla klienta'), marginX, 25.5);

  // Right-aligned store & document info
  doc.setTextColor(15, 23, 42);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(10);
  doc.text(txt(`Sklep ${storeNumer} ${storeName}`), pageW - marginX, 18.5, {
    align: 'right',
  });
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(71, 85, 105);
  doc.text(txt(`Data wystawienia: ${today}`), pageW - marginX, 23.2, { align: 'right' });
  doc.setFont(fontFamily, 'bold');
  doc.setTextColor(orderNumber ? 4 : 100, orderNumber ? 120 : 116, orderNumber ? 87 : 139);
  doc.text(
    txt(orderNumber ? `Nr zlecenia: #${orderNumber}` : 'Wycena wstępna'),
    pageW - marginX,
    27.5,
    { align: 'right' }
  );

  // Header divider
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.4);
  doc.line(marginX, 30.5, pageW - marginX, 30.5);

  // Project Specification Box (auto-sized for multi-line summary)
  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.8);
  const summaryLines = doc.splitTextToSize(txt(dimensionsSummary), contentW - 7) as string[];
  const specBoxH = Math.max(17, 11.5 + summaryLines.length * 4.2);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(marginX, 34, contentW, specBoxH, 2.5, 2.5, 'FD');

  doc.setTextColor(15, 23, 42);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(10);
  const configTitle = isShortening
    ? shorteningSide === 'gora'
      ? `Konfiguracja: ${type} · Skracanie od góry (${style})`
      : `Konfiguracja: ${type} · Skracanie od dołu`
    : `Konfiguracja: ${type} · ${style}`;
  doc.text(txt(configTitle), marginX + 3.5, 40);

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(51, 65, 85);
  doc.text(summaryLines, marginX + 3.5, 45.2);

  let nextSectionY = 34 + specBoxH + 6.5;

  // Optional Seamstress Notes Box
  const trimmedNotes = seamstressNotes?.trim();
  if (trimmedNotes) {
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(8.6);
    const noteLines = doc.splitTextToSize(txt(trimmedNotes), contentW - 7) as string[];
    const clampedLines = noteLines.slice(0, 6);
    const notesBoxTopY = 34 + specBoxH + 3;
    const notesBoxH = 9 + clampedLines.length * 4.1;

    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(253, 230, 138);
    doc.roundedRect(marginX, notesBoxTopY, contentW, notesBoxH, 2.5, 2.5, 'FD');

    doc.setTextColor(146, 64, 14);
    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(8.2);
    doc.text(txt('UWAGI DLA KRAWCOWEJ / DO ZLECENIA:'), marginX + 3.5, notesBoxTopY + 5);

    doc.setTextColor(15, 23, 42);
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(8.6);
    doc.text(clampedLines, marginX + 3.5, notesBoxTopY + 9.5);

    nextSectionY = notesBoxTopY + notesBoxH + 6;
  }

  // Section 1: Cost Breakdown Table
  doc.setTextColor(51, 65, 85);
  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(9.5);
  doc.text(txt('1. KOSZTORYS MATERIAŁÓW I USŁUG'), marginX, nextSectionY);

  autoTable(doc, {
    startY: nextSectionY + 2.5,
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
      fillColor: [6, 95, 70],
      textColor: 255,
      font: fontFamily,
      fontSize: 8.5,
      fontStyle: 'bold',
      cellPadding: 2.4,
    },
    footStyles: {
      fillColor: [236, 253, 245],
      textColor: [6, 95, 70],
      font: fontFamily,
      fontStyle: 'bold',
      fontSize: 9.8,
      cellPadding: 2.8,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    styles: {
      font: fontFamily,
      fontSize: 8.5,
      cellPadding: 2.2,
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      textColor: [15, 23, 42],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { cellWidth: 24 },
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
        doc.setTextColor(51, 65, 85);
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
        doc.setDrawColor(226, 232, 240);
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(marginX, boxTopY, contentW, boxH, 2.5, 2.5, 'FD');

        const imgX = marginX + (contentW - drawW) / 2;
        const imgY = boxTopY + 3;
        doc.addImage(rendered.dataUrl, 'PNG', imgX, imgY, drawW, drawH);
      }
    }
  }

  // Footer note & client/advisor signature lines
  doc.setDrawColor(226, 232, 240);
  doc.line(marginX, footerTopY, pageW - marginX, footerTopY);

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(100, 116, 139);
  doc.text(
    txt(
      'Wycena ma charakter kalkulacyjny. Prosimy o sprawdzenie wymiarów, stylu zawieszenia oraz punktu pomiaru wysokości przed przekazaniem zlecenia do realizacji.'
    ),
    marginX,
    footerTopY + 4.5,
    { maxWidth: contentW }
  );

  const sigY = 281;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.35);
  doc.line(marginX, sigY, marginX + 76, sigY);
  doc.line(pageW - marginX - 76, sigY, pageW - marginX, sigY);

  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(txt('Podpis pracownika / doradcy sklepu'), marginX + 38, sigY + 4.5, { align: 'center' });
  doc.text(txt('Podpis klienta (akceptacja wymiarów i kosztorysu)'), pageW - marginX - 38, sigY + 4.5, {
    align: 'center',
  });

  const fileName = orderNumber
    ? `zlecenie_${orderNumber}.pdf`
    : isShortening
      ? `skracanie_${toAsciiFallback(type)}_${shorteningSide}_${today.replace(/\./g, '-')}.pdf`
      : `wycena_${toAsciiFallback(type)}_${toAsciiFallback(style)}_${today.replace(/\./g, '-')}.pdf`;
  doc.save(fileName);
}

export function printCurrentQuoteA4(): void {
  window.print();
}
