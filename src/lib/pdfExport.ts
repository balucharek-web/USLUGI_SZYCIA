import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { CurtainStyle, CurtainType, QuoteLineItem } from '../types/domain';
import { formatLineItemQuantity } from './quoteEngine';

// Safe ASCII transliteration fallback for jsPDF built-in Helvetica font
function toPdfSafeText(input: string): string {
  const map: Record<string, string> = {
    ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z',
    Ą: 'A', Ć: 'C', Ę: 'E', Ł: 'L', Ń: 'N', Ó: 'O', Ś: 'S', Ź: 'Z', Ż: 'Z',
    '—': '-', '–': '-', '„': '"', '”': '"',
  };
  return input.replace(/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ—–„”]/g, (ch) => map[ch] ?? ch);
}

async function svgElementToPngDataUrl(svgEl: SVGSVGElement): Promise<string | null> {
  try {
    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(svgEl);
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    return await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 720;
        canvas.height = 540;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          URL.revokeObjectURL(url);
          resolve(canvas.toDataURL('image/png'));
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
  const today = new Date().toLocaleDateString('pl-PL');

  // Header
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text('SZYCIE+ | ZLECENIE USLUGI SZYCIA', 14, 12);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(
    toPdfSafeText(`Sklep: ${storeNumer} ${storeName}   |   Data: ${today}`),
    14,
    20
  );
  if (orderNumber) {
    doc.setFont('helvetica', 'bold');
    doc.text(`Nr zlecenia: ${orderNumber}`, 152, 20);
  }

  // Metadata summary
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text(toPdfSafeText(`Konfiguracja: ${type} - ${style}`), 14, 36);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.text(toPdfSafeText(dimensionsSummary), 14, 42, { maxWidth: 182 });

  // Cost table
  autoTable(doc, {
    startY: 50,
    head: [['Referencja', 'Opis pozycji', 'Cena jedn.', 'Ilosc', 'Wartosc']],
    body: items.map((item) => [
      toPdfSafeText(item.referencja),
      toPdfSafeText(item.opis),
      `${item.cenaJednostkowa.toFixed(2)} zl`,
      toPdfSafeText(formatLineItemQuantity(item)),
      `${item.suma.toFixed(2)} zl`,
    ]),
    foot: [['', '', '', 'SUMA RAZEM:', `${totalAmount.toFixed(2)} zl`]],
    theme: 'grid',
    headStyles: { fillColor: [21, 128, 61], textColor: 255, fontSize: 9 },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', fontSize: 10 },
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    columnStyles: {
      0: { cellWidth: 26 },
      2: { halign: 'right', cellWidth: 24 },
      3: { halign: 'right', cellWidth: 32 },
      4: { halign: 'right', cellWidth: 26 },
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 120;

  // Technical drawing snapshot
  if (svgElement) {
    const pngUrl = await svgElementToPngDataUrl(svgElement);
    if (pngUrl) {
      const imgY = finalY + 8;
      if (imgY < 210) {
        doc.setFontSize(10);
        doc.setFont('helvetica', 'bold');
        doc.text('Rysunek techniczny:', 14, imgY);
        doc.addImage(pngUrl, 'PNG', 35, imgY + 3, 140, 105);
      }
    }
  }

  // Client signature footer
  const sigY = 274;
  doc.setDrawColor(148, 163, 184);
  doc.line(14, sigY, 90, sigY);
  doc.line(120, sigY, 196, sigY);
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('Podpis pracownika / doradcy', 14, sigY + 5);
  doc.text('Podpis klienta (akceptacja wymiarow i kosztorysu)', 120, sigY + 5);

  const fileName = orderNumber
    ? `zlecenie_${orderNumber}.pdf`
    : `wycena_${toPdfSafeText(type)}_${toPdfSafeText(style)}_${today.replace(/\./g, '-')}.pdf`;
  doc.save(fileName);
}

export function printCurrentQuoteA4(): void {
  window.print();
}
