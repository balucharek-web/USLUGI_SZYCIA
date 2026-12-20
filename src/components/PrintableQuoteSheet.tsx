import type {
  CalculatorFormState,
  CurtainStyle,
  CurtainType,
  QuoteLineItem,
  StoreRecord,
} from '../types/domain';
import { odmianaSztuka } from '../lib/quoteEngine';
import {
  CurtainSvgPreview,
  getEyeletGatheredRangeCm,
  getTapeGatheredWidthCm,
} from './CurtainSvgPreview';
import { isDualPrintCurtainConfig, usesBottomHemField } from '../lib/tailorChecks';
import {
  PrintCostTable,
  PrintDocumentHeader,
  PrintFooterSignatures,
  PrintSpecAndNotes,
  PrintVisualFrame,
} from './UnifiedPrintParts';

interface PrintableQuoteSheetProps {
  store: StoreRecord;
  orderNumber?: string;
  type: CurtainType | null;
  style: CurtainStyle | null;
  form: CalculatorFormState;
  items: QuoteLineItem[];
  totalAmount: number;
  ringsCount: number;
  szelkiCount: number;
}

export function PrintableQuoteSheet({
  store,
  orderNumber,
  type,
  style,
  form,
  items,
  totalAmount,
  ringsCount,
  szelkiCount,
}: PrintableQuoteSheetProps) {
  if (!type || !style || items.length === 0) {
    return null;
  }

  const today = new Date().toLocaleDateString('pl-PL');
  const ilosc = Math.max(1, Math.round(Number(form.iloscZamowienia) || 1));
  const isShortening = form.tryb === 'skracanie';
  const isShorteningTop = isShortening && form.kierunekSkracania === 'gora';
  const isTopRodMeasurement =
    (!isShortening || isShorteningTop) && style === 'Kółka' && form.pomiarKolka === 'drazek';
  const isDualPrintCurtain = isDualPrintCurtainConfig(type, style, form.tryb);
  const tapeRatio = Number(form.selectedTasmaMarszczaca?.marszczenie) || 2;
  const gatheredRange = isDualPrintCurtain ? getEyeletGatheredRangeCm(Number(form.szerokosc) || 0) : null;
  const tapeGatheredCm =
    isDualPrintCurtain && style === 'Taśma'
      ? getTapeGatheredWidthCm(Number(form.szerokosc) || 0, tapeRatio)
      : 0;
  const seamstressNotes = (form.uwagiKrawcowej || '').trim();

  const fabricItem = items.find((i) => i.rowType === 'tkanina' || i.rowType === 'gotowiec');
  const tapeItem = items.find((i) => i.rowType === 'tasma');
  const ringsItem = items.find((i) => i.rowType === 'kolka');

  const badge = isShortening ? 'USŁUGA SKRACANIA GOTOWCA' : 'USŁUGA SZYCIA NA WYMIAR';
  const titleLine = isShortening
    ? `Konfiguracja: Skracanie gotowca (${isShorteningTop ? 'od góry' : 'od dołu'}) · ${type}`
    : `Konfiguracja: ${type} · ${style}`;

  const summaryParts: string[] = [];
  if (isShortening) {
    summaryParts.push(
      `Skracanie gotowca: ${isShorteningTop ? `od góry (nowe zawieszenie: ${style})` : 'od dołu'}`
    );
  }
  summaryParts.push(
    isDualPrintCurtain && style === 'Taśma' && tapeGatheredCm > 0
      ? `Szerokość (na płasko): ${form.szerokosc || '—'} cm (po zmarszczeniu ok. ${tapeGatheredCm} cm)`
      : isDualPrintCurtain && gatheredRange
        ? `Szerokość (na płasko): ${form.szerokosc || '—'} cm (po zmarszczeniu ok. ${gatheredRange.minCm}–${gatheredRange.maxCm} cm)`
        : `Szerokość: ${form.szerokosc || '—'} cm`,
    `${isShortening ? 'Wysokość docelowa' : 'Wysokość'}: ${form.wysokosc || '—'} cm`,
    `Ilość: ${ilosc} ${odmianaSztuka(ilosc)}`
  );
  if ((!isShortening || isShorteningTop) && style === 'Kółka') {
    summaryParts.push(
      isTopRodMeasurement
        ? 'Pomiar: od górnej krawędzi kółka'
        : type === 'Firany'
          ? 'Pomiar: od góry firany (całkowita wysokość)'
          : 'Pomiar: od góry zasłony (całkowita wysokość)'
    );
  }
  if (usesBottomHemField(type, style, form.tryb)) {
    if (Number(form.obszycie) > 0) {
      summaryParts.push(`Obszycie dolne: ${form.obszycie} cm`);
    } else if (type === 'Firany') {
      summaryParts.push('Dół: ołowianka (0 cm)');
    }
  }
  if (fabricItem) {
    summaryParts.push(
      `${isShortening ? 'Gotowiec' : 'Tkanina'}: ${fabricItem.opis} (Ref. ${fabricItem.referencja})`
    );
  }
  if (tapeItem && (!isShortening || isShorteningTop)) {
    summaryParts.push(`Taśma: ${tapeItem.opis}`);
  }
  if (ringsItem && (!isShortening || isShorteningTop)) {
    summaryParts.push(`Kółka: ${ringsItem.opis}`);
  }

  const orderStatusText = orderNumber ? `Nr zlecenia: #${orderNumber}` : 'Wycena wstępna';

  if (isDualPrintCurtain && gatheredRange) {
    const flatLabel = `WIZUALIZACJA DLA KRAWCOWEJ — NA PŁASKO (${form.szerokosc || '—'} cm)`;
    const gatheredLabel =
      style === 'Taśma' && tapeGatheredCm > 0
        ? `WIZUALIZACJA DLA KLIENTA — PO ZMARSZCZENIU (OK. ${tapeGatheredCm} cm)`
        : `WIZUALIZACJA DLA KLIENTA — PO ZMARSZCZENIU (OK. ${gatheredRange.minCm}–${gatheredRange.maxCm} cm)`;

    return (
      <div className="single-print-sheet hidden print:block w-full bg-white text-black">
        {/* PAGE 1: SEAMSTRESS SHEET (FLAT) */}
        <article className="print-page-break flex flex-col h-[274mm] max-h-[274mm] overflow-hidden w-full bg-white text-black">
          <PrintDocumentHeader
            badge="DLA KRAWCOWEJ — USŁUGA SZYCIA NA WYMIAR"
            subtitle="Karta robocza dla krawcowej · wymiary na płasko"
            store={store}
            today={today}
            orderStatusText={orderStatusText}
          />

          <div className="flex-1 min-h-0 flex flex-col gap-2.5 py-2.5">
            <PrintSpecAndNotes notesText={seamstressNotes} />

            <PrintCostTable items={items} totalAmount={totalAmount} totalLabel="SUMA BRUTTO:" />

            <PrintVisualFrame label={flatLabel}>
              <div className="w-full h-full flex items-center justify-center [&>svg]:w-full [&>svg]:h-full [&>svg]:max-h-full">
                <CurtainSvgPreview
                  type={type}
                  style={style}
                  form={form}
                  ringsCount={ringsCount}
                  szelkiCount={szelkiCount}
                  viewMode="flat"
                  bare
                  visible
                  monochrome
                />
              </div>
            </PrintVisualFrame>
          </div>

          <PrintFooterSignatures
            noteText="Egzemplarz dla krawcowej — wymiary na rysunku podano na płasko (przed zmarszczeniem). Prosimy o weryfikację uwag oraz ilości tkaniny przed rozpoczęciem szycia."
            clientSignatureLabel="Podpis krawcowej / odbiór zlecenia"
            pageNumberLabel="Dla krawcowej · Strona 1 z 2"
          />
        </article>

        {/* PAGE 2: CLIENT SHEET (GATHERED) */}
        <article className="flex flex-col h-[274mm] max-h-[274mm] overflow-hidden w-full bg-white text-black print:break-after-avoid">
          <PrintDocumentHeader
            badge="DLA KLIENTA — USŁUGA SZYCIA NA WYMIAR"
            subtitle="Wycena i wizualizacja gotowego produktu po zmarszczeniu"
            store={store}
            today={today}
            orderStatusText={orderStatusText}
          />

          <div className="flex-1 min-h-0 flex flex-col gap-2.5 py-2.5">
            <PrintSpecAndNotes notesText={seamstressNotes} />

            <PrintCostTable items={items} totalAmount={totalAmount} totalLabel="SUMA BRUTTO:" />

            <PrintVisualFrame label={gatheredLabel}>
              <div className="w-full h-full flex items-center justify-center [&>svg]:w-full [&>svg]:h-full [&>svg]:max-h-full">
                <CurtainSvgPreview
                  type={type}
                  style={style}
                  form={form}
                  ringsCount={ringsCount}
                  szelkiCount={szelkiCount}
                  viewMode="gathered"
                  bare
                  visible
                  monochrome
                />
              </div>
            </PrintVisualFrame>
          </div>

          <PrintFooterSignatures
            noteText="Wycena ma charakter kalkulacyjny na podstawie podanych wymiarów i wybranych materiałów. Prosimy o sprawdzenie wymiarów oraz pozycji kosztorysu przed akceptacją zlecenia."
            clientSignatureLabel="Podpis klienta (akceptacja wymiarów i kosztorysu)"
            pageNumberLabel="Dla klienta · Strona 2 z 2"
          />
        </article>
      </div>
    );
  }

  return (
    <article className="single-print-sheet hidden print:flex print:flex-col print:h-[274mm] print:max-h-[274mm] print:overflow-hidden print:w-full print:bg-white print:text-black print:break-after-avoid">
      <PrintDocumentHeader
        badge={badge}
        subtitle="Wycena i specyfikacja techniczna dla klienta"
        store={store}
        today={today}
        orderStatusText={orderStatusText}
      />

      <div className="flex-1 min-h-0 flex flex-col gap-2.5 py-2.5">
        <PrintSpecAndNotes
          titleLine={titleLine}
          detailText={summaryParts.join(' · ')}
          notesText={seamstressNotes}
        />

        <PrintCostTable items={items} totalAmount={totalAmount} totalLabel="SUMA BRUTTO:" />

        <PrintVisualFrame label="WIZUALIZACJA TECHNICZNA / SZKIC">
          <div className="w-full h-full flex items-center justify-center [&>svg]:w-full [&>svg]:h-full [&>svg]:max-h-full">
            <CurtainSvgPreview
              type={type}
              style={style}
              form={form}
              ringsCount={ringsCount}
              szelkiCount={szelkiCount}
              bare
              visible
              monochrome
            />
          </div>
        </PrintVisualFrame>
      </div>

      <PrintFooterSignatures
        noteText="Wycena ma charakter kalkulacyjny na podstawie podanych wymiarów i wybranych materiałów. Prosimy o sprawdzenie wymiarów oraz pozycji kosztorysu przed akceptacją zlecenia."
        clientSignatureLabel="Podpis klienta (akceptacja wymiarów i kosztorysu)"
      />
    </article>
  );
}
