import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { CurtainStyle, CurtainType, QuoteLineItem } from '../types/domain';
import { formatLineItemQuantity } from './quoteEngine';

// Safe ASCII transliteration fallback for jsPDF built-in Helvetica font
function toPdfSafeText(input: string): string {
  const map: Record<string, string> = {
    ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z',
    Ą: 'A', Ć: 'C', Ę: 'E', Ł: 'L', Ń: 'N', Ó: 'O', Ś: 'S', Ź: 'Z', Ż: 'Z',
    '—': '-', '–': '-', '„': '"', '”': '"', '·': '|', '×': 'x',
  };
  return input.replace(/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ—–„”·×]/g, (ch) => map[ch] ?? ch);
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
  dimensionsSummary: string;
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
    dimensionsSummary,
    items,
    totalAmount,
    svgElement,
  } = params;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const marginX = 14;
  const contentW = pageW - marginX * 2;
  const today = new Date().toLocaleDateString('pl-PL');

  // Top emerald accent bar
  doc.setFillColor(4, 120, 87);
  doc.rect(marginX, 10, contentW, 2.2, 'F');

  // Clean Executive Header (light background, crisp on B&W and color printers)
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('Szycie+', marginX, 20);

  doc.setTextColor(4, 120, 87);
  doc.setFontSize(8.5);
  doc.text('USLUGA SZYCIA NA WYMIAR', marginX + 27, 20);

  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text('Wycena i specyfikacja techniczna dla klienta', marginX, 25.5);

  // Right-aligned store & document info
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(toPdfSafeText(`Sklep ${storeNumer} ${storeName}`), pageW - marginX, 18.5, {
    align: 'right',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(71, 85, 105);
  doc.text(`Data wystawienia: ${today}`, pageW - marginX, 23.2, { align: 'right' });
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(orderNumber ? 4 : 100, orderNumber ? 120 : 116, orderNumber ? 87 : 139);
  doc.text(
    orderNumber ? `Nr zlecenia: #${orderNumber}` : 'Wycena wstepna',
    pageW - marginX,
    27.5,
    { align: 'right' }
  );

  // Header divider
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.4);
  doc.line(marginX, 30.5, pageW - marginX, 30.5);

  // Project Specification Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(marginX, 34, contentW, 17, 2.5, 2.5, 'FD');

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(toPdfSafeText(`Konfiguracja: ${type} - ${style}`), marginX + 3.5, 40);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.setTextColor(51, 65, 85);
  doc.text(toPdfSafeText(dimensionsSummary), marginX + 3.5, 45.5, {
    maxWidth: contentW - 7,
  });

  // Section 1: Cost Breakdown Table
  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('1. KOSZTORYS MATERIALOW I USLUG', marginX, 58);

  autoTable(doc, {
    startY: 60.5,
    margin: { left: marginX, right: marginX },
    head: [['Lp.', 'Referencja', 'Opis pozycji', 'Cena jedn.', 'Ilosc', 'Wartosc']],
    body: items.map((item, idx) => [
      String(idx + 1),
      toPdfSafeText(item.referencja),
      toPdfSafeText(item.opis),
      `${item.cenaJednostkowa.toFixed(2).replace('.', ',')} zl`,
      toPdfSafeText(formatLineItemQuantity(item)),
      `${item.suma.toFixed(2).replace('.', ',')} zl`,
    ]),
    foot: [
      [
        '',
        '',
        '',
        '',
        'SUMA BRUTTO:',
        `${totalAmount.toFixed(2).replace('.', ',')} zl`,
      ],
    ],
    theme: 'grid',
    headStyles: {
      fillColor: [6, 95, 70],
      textColor: 255,
      fontSize: 8.5,
      fontStyle: 'bold',
      cellPadding: 2.4,
    },
    footStyles: {
      fillColor: [236, 253, 245],
      textColor: [6, 95, 70],
      fontStyle: 'bold',
      fontSize: 9.8,
      cellPadding: 2.8,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    styles: {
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
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.text('2. WIZUALIZACJA TECHNICZNA PRODUKTU', marginX, sectionTitleY);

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

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Wycena ma charakter kalkulacyjny. Prosimy o sprawdzenie wymiarow, stylu zawieszenia oraz punktu pomiaru wysokosci przed przekazaniem zlecenia do realizacji.',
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
  doc.text('Podpis pracownika / doradcy sklepu', marginX + 38, sigY + 4.5, { align: 'center' });
  doc.text('Podpis klienta (akceptacja wymiarow i kosztorysu)', pageW - marginX - 38, sigY + 4.5, {
    align: 'center',
  });

  const fileName = orderNumber
    ? `zlecenie_${orderNumber}.pdf`
    : `wycena_${toPdfSafeText(type)}_${toPdfSafeText(style)}_${today.replace(/\./g, '-')}.pdf`;
  doc.save(fileName);
}

export function printCurrentQuoteA4(): void {
  window.print();
}
