import type {
  CalculatorFormState,
  CurtainStyle,
  CurtainType,
  QuoteLineItem,
  StoreRecord,
} from '../types/domain';
import { formatLineItemQuantity, formatPln, odmianaSztuka } from '../lib/quoteEngine';
import { EYELET_ROD_OFFSET_CM } from '../lib/tailorChecks';
import { CurtainSvgPreview } from './CurtainSvgPreview';

interface PrintableQuoteSheetProps {
  store: StoreRecord;
  orderNumber?: string;
  type: CurtainType | null;
  style: CurtainStyle | null;
  form: CalculatorFormState;
  items: QuoteLineItem[];
  totalAmount: number;
  ringsCount?: number;
  szelkiCount?: number;
}

export function PrintableQuoteSheet({
  store,
  orderNumber,
  type,
  style,
  form,
  items,
  totalAmount,
  ringsCount = 0,
  szelkiCount = 0,
}: PrintableQuoteSheetProps) {
  const isShortening = form.tryb === 'skracanie';
  const isShorteningBottom = isShortening && form.kierunekSkracania === 'dol';
  const isShorteningTop = isShortening && form.kierunekSkracania === 'gora';

  if (!type || (!style && !isShorteningBottom) || items.length === 0) {
    return null;
  }

  const today = new Date().toLocaleDateString('pl-PL');
  const szerokosc = Number(form.szerokosc) || 0;
  const wysokosc = Number(form.wysokosc) || 0;
  const ilosc = Math.max(1, Math.round(Number(form.iloscZamowienia) || 1));
  const obszycie = type === 'Firany' ? 0 : Number(form.obszycie) || 0;
  const obszycieGora = Number(form.obszycieGora) || 0;
  const wysokoscTunelu = Number(form.wysokoscTunelu) || 0;
  const szerokoscSzelki = Number(form.szerokoscSzelki) || 0;
  const wysokoscSzelki = Number(form.wysokoscSzelki) || 0;
  const kryza = form.kryza?.trim() || '';
  const uwagiKrawcowej = form.uwagiKrawcowej?.trim() || '';
  const exactRingsCount = Math.max(0, Math.ceil(ringsCount || 0));
  const exactSzelkiCount = Math.max(0, Math.ceil(szelkiCount || 0));

  let heightRefText = 'Od góry tkaniny';
  if (isShorteningBottom) {
    heightRefText = 'Skracanie od dołu (góra bez zmian)';
  } else if (style === 'Szelki') {
    heightRefText =
      form.zawieszenie === 'gora'
        ? 'Od góry szelki / drążka (z szelkami)'
        : 'Od dołu szelki (sama tkanina)';
  } else if (style === 'Taśma') {
    heightRefText =
      form.zawieszenie === 'gora'
        ? 'Od góry drążka / karnisza'
        : kryza
          ? `Od dołu żabki / haczyka (+ kryza ${kryza} cm)`
          : 'Od dołu żabki / haczyka';
  } else if (style === 'Kółka') {
    heightRefText =
      form.pomiarKolka === 'drazek'
        ? `Od góry drążka (+${EYELET_ROD_OFFSET_CM} cm nad rurką · całk. ${wysokosc + EYELET_ROD_OFFSET_CM} cm)`
        : 'Od góry zasłony (nad kółkami)';
  } else if (style === 'Żabki') {
    heightRefText = 'Od dołu żabki (góra tkaniny)';
  } else if (style === 'Tunel') {
    heightRefText = 'Od góry tunelu';
  }

  const detailParts: string[] = [];
  if (isShorteningTop) detailParts.push('Skracanie od góry');
  if (!isShortening && type === 'Zasłony' && obszycie > 0) detailParts.push(`Obszycie dół: ${obszycie} cm`);
  if (!isShorteningBottom) {
    if (style === 'Żabki' && obszycieGora > 0) detailParts.push(`Obszycie góra: ${obszycieGora} cm`);
    if (style === 'Kółka') {
      detailParts.push(`Kółka: ${exactRingsCount} szt.`);
      if (form.selectedTasmaKolka?.rozmiar) {
        detailParts.push(`Taśma uszt.: ${form.selectedTasmaKolka.rozmiar} cm`);
      }
    }
    if (style === 'Szelki') {
      detailParts.push(`Szelki: ${exactSzelkiCount} szt.`);
      if (szerokoscSzelki > 0 || wysokoscSzelki > 0) {
        detailParts.push(`Wym. szelki: ${szerokoscSzelki || '?'}×${wysokoscSzelki || '?'} cm`);
      }
    }
    if (style === 'Taśma') {
      const tapeSize = form.selectedTasmaMarszczaca?.rozmiar || '5';
      const tapeRatio = form.selectedTasmaMarszczaca?.marszczenie || 2;
      detailParts.push(`Taśma ${tapeSize} cm (1:${tapeRatio})`);
      if (form.zawieszenie === 'dol' && kryza) detailParts.push(`Kryza: ${kryza} cm`);
    }
    if (style === 'Tunel' && wysokoscTunelu > 0) detailParts.push(`Tunel: ${wysokoscTunelu} cm`);
  }

  const isCompactTable = items.length > 6;

  return (
    <article className="hidden print:flex print:flex-col print:h-[262mm] print:max-h-[262mm] print:overflow-hidden print:w-full print:bg-white print:text-black print:break-after-avoid">
      {/* Header */}
      <header className="border-t-[2.5px] border-black border-b border-neutral-400 pt-2 pb-2 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2.5">
          <img
            src="./ico-192.png"
            alt="Szycie+"
            className="w-9 h-9 rounded-lg border border-black grayscale contrast-125 shrink-0"
          />
          <div>
            <div className="flex items-baseline gap-2">
              <h1 className="font-display text-lg font-extrabold tracking-tight text-black leading-none">
                Szycie+
              </h1>
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-800 border border-neutral-800 px-1.5 py-0.5 leading-none">
                {isShortening ? 'Skracanie gotowca' : 'Szycie na wymiar'}
              </span>
            </div>
            <p className="text-[11px] font-medium text-neutral-700 mt-0.5 leading-tight">
              Wycena i specyfikacja techniczna dla klienta
            </p>
          </div>
        </div>

        <div className="text-right text-[11px] leading-snug shrink-0">
          <div className="font-bold text-black text-xs">
            Sklep {store.numer} {store.nazwa}
          </div>
          <div className="text-neutral-800">
            Data: <span className="font-bold tabular-nums text-black">{today}</span>
            {' · '}
            {orderNumber ? (
              <span className="font-bold text-black">Zlecenie #{orderNumber}</span>
            ) : (
              <span className="font-semibold text-neutral-700">Wycena wstępna</span>
            )}
          </div>
        </div>
      </header>

      {/* Main single-page content stack */}
      <div className="flex-1 min-h-0 flex flex-col gap-2.5 py-2.5">
        {/* Specification Summary Grid (crisp monochrome table-style cells) */}
        <section className="border border-neutral-900 rounded-sm overflow-hidden shrink-0">
          <div className="grid grid-cols-4 divide-x divide-neutral-300 bg-white">
            <div className="p-2">
              <div className="text-[9px] font-bold uppercase tracking-wider text-neutral-600">
                {isShortening ? 'Zakres usługi' : 'Dekoracja i styl'}
              </div>
              <div className="text-xs font-bold text-black mt-0.5 leading-tight">
                {isShorteningBottom
                  ? 'Skracanie od dołu'
                  : isShorteningTop
                    ? `Skracanie od góry · ${style}`
                    : `${type} · ${style}`}
              </div>
              <div className="text-[10.5px] text-neutral-800 mt-0.5">
                Ilość: <span className="font-bold tabular-nums text-black">{ilosc}</span> {odmianaSztuka(ilosc)}
              </div>
            </div>

            <div className="p-2">
              <div className="text-[9px] font-bold uppercase tracking-wider text-neutral-600">
                Wymiary gotowe
              </div>
              <div className="text-[13px] font-extrabold text-black tabular-nums whitespace-nowrap mt-0.5 leading-tight">
                {szerokosc} × {wysokosc} cm
              </div>
              <div className="text-[10.5px] text-neutral-700 mt-0.5">szerokość × wysokość</div>
            </div>

            <div className="p-2">
              <div className="text-[9px] font-bold uppercase tracking-wider text-neutral-600">
                Pomiar wysokości
              </div>
              <div className="text-[11px] font-bold text-black mt-0.5 leading-snug">
                {heightRefText}
              </div>
            </div>

            <div className="p-2">
              <div className="text-[9px] font-bold uppercase tracking-wider text-neutral-600">
                Wykończenie
              </div>
              <div className="text-[11px] font-semibold text-black mt-0.5 leading-snug">
                {detailParts.length > 0
                  ? detailParts.join(' · ')
                  : isShorteningBottom
                    ? 'Samo skracanie od dołu'
                    : 'Standardowe'}
              </div>
            </div>
          </div>

          {!isShortening && form.selectedFabric && (
            <div className="px-2.5 py-1.5 border-t border-neutral-300 bg-neutral-50 flex items-center justify-between gap-4 text-[11px]">
              <div className="min-w-0 truncate text-black">
                <span className="font-semibold text-neutral-700">Tkanina: </span>
                <span className="font-bold tabular-nums">{form.selectedFabric.referencja}</span>
                {form.selectedFabric.opis && (
                  <span> — {form.selectedFabric.opis}</span>
                )}
              </div>
              <span className="font-bold tabular-nums text-black shrink-0 whitespace-nowrap">
                {formatPln(form.selectedFabric.cena)} / mb
              </span>
            </div>
          )}

          {isShortening && form.selectedReadyMade && (
            <div className="px-2.5 py-1.5 border-t border-neutral-300 bg-neutral-50 flex items-center justify-between gap-4 text-[11px]">
              <div className="min-w-0 truncate text-black">
                <span className="font-semibold text-neutral-700">Gotowiec: </span>
                <span className="font-bold tabular-nums">{form.selectedReadyMade.referencja}</span>
                {form.selectedReadyMade.opis && (
                  <span> — {form.selectedReadyMade.opis}</span>
                )}
              </div>
              <span className="font-bold tabular-nums text-black shrink-0 whitespace-nowrap">
                {formatPln(form.selectedReadyMade.cena)} / szt.
              </span>
            </div>
          )}

          {uwagiKrawcowej && (
            <div className="px-2.5 py-1.5 border-t border-neutral-900 bg-neutral-100 text-[11px]">
              <span className="font-bold uppercase tracking-wide text-black">
                Uwagi dla krawcowej:{' '}
              </span>
              <span className="text-black font-medium whitespace-pre-wrap break-words">
                {uwagiKrawcowej}
              </span>
            </div>
          )}
        </section>

        {/* Section 1: Cost Breakdown Table (high-contrast monochrome) */}
        <section className="space-y-1 shrink-0">
          <h2 className="text-[10.5px] font-extrabold uppercase tracking-wider text-black">
            1. Kosztorys materiałów i usług
          </h2>
          <div className="border border-neutral-900 rounded-sm overflow-hidden">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr className="bg-neutral-100 border-b-[1.5px] border-black text-black text-[9.5px] font-bold uppercase tracking-wide">
                  <th className="py-1.5 px-2 w-8 text-center">Lp.</th>
                  <th className="py-1.5 px-2 w-24">Referencja</th>
                  <th className="py-1.5 px-2">Opis pozycji</th>
                  <th className="py-1.5 px-2 w-22 text-right">Cena jedn.</th>
                  <th className="py-1.5 px-2 w-24 text-right">Ilość</th>
                  <th className="py-1.5 px-2.5 w-26 text-right">Wartość</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-300">
                {items.map((item, idx) => (
                  <tr key={item.id} className="bg-white">
                    <td
                      className={`${
                        isCompactTable ? 'py-1' : 'py-1.5'
                      } px-2 text-center tabular-nums text-neutral-700`}
                    >
                      {idx + 1}
                    </td>
                    <td
                      className={`${
                        isCompactTable ? 'py-1' : 'py-1.5'
                      } px-2 font-semibold tabular-nums text-black whitespace-nowrap`}
                    >
                      {item.referencja}
                    </td>
                    <td
                      className={`${
                        isCompactTable ? 'py-1' : 'py-1.5'
                      } px-2 font-medium text-black leading-snug`}
                    >
                      {item.opis}
                    </td>
                    <td
                      className={`${
                        isCompactTable ? 'py-1' : 'py-1.5'
                      } px-2 text-right tabular-nums text-neutral-900 whitespace-nowrap`}
                    >
                      {formatPln(item.cenaJednostkowa)}
                    </td>
                    <td
                      className={`${
                        isCompactTable ? 'py-1' : 'py-1.5'
                      } px-2 text-right tabular-nums text-neutral-900 whitespace-nowrap`}
                    >
                      {formatLineItemQuantity(item)}
                    </td>
                    <td
                      className={`${
                        isCompactTable ? 'py-1' : 'py-1.5'
                      } px-2.5 text-right tabular-nums font-bold text-black whitespace-nowrap`}
                    >
                      {formatPln(item.suma)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-neutral-100 border-t-2 border-black">
                  <td
                    colSpan={5}
                    className="py-2 px-2.5 text-right text-[11px] font-extrabold uppercase tracking-wide text-black"
                  >
                    Suma całkowita ({ilosc} {odmianaSztuka(ilosc)}, brutto):
                  </td>
                  <td className="py-2 px-2.5 text-right tabular-nums text-sm font-extrabold text-black whitespace-nowrap">
                    {formatPln(totalAmount)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        {/* Section 2: Technical Visualization — flexes dynamically to fit remaining page height */}
        <section className="flex-1 min-h-0 flex flex-col gap-1">
          <h2 className="text-[10.5px] font-extrabold uppercase tracking-wider text-black shrink-0">
            2. Wizualizacja techniczna produktu
          </h2>
          <div className="flex-1 min-h-0 border border-neutral-400 rounded-sm p-2 bg-white flex items-center justify-center overflow-hidden">
            <CurtainSvgPreview
              type={type}
              style={style}
              form={form}
              ringsCount={ringsCount}
              szelkiCount={szelkiCount}
              bare
              monochrome
            />
          </div>
        </section>
      </div>

      {/* Bottom Acceptance Note & Signature Lines — guaranteed on page 1 */}
      <footer className="pt-2 border-t border-neutral-500 space-y-2 shrink-0">
        <p className="text-[9px] text-neutral-800 leading-snug">
          Wycena ma charakter kalkulacyjny na podstawie podanych wymiarów i wybranych materiałów. Prosimy o uważne
          sprawdzenie szerokości, wysokości, sposobu zawieszenia oraz punktu pomiaru przed akceptacją zlecenia.
        </p>
        <div className="grid grid-cols-2 gap-12 pt-1">
          <div>
            <div className="border-b border-neutral-800 h-6" />
            <div className="text-[9px] font-medium text-neutral-800 mt-1 text-center">
              Podpis doradcy sklepu
            </div>
          </div>
          <div>
            <div className="border-b border-neutral-800 h-6" />
            <div className="text-[9px] font-medium text-neutral-800 mt-1 text-center">
              Podpis klienta (akceptacja wymiarów i kosztorysu)
            </div>
          </div>
        </div>
      </footer>
    </article>
  );
}
