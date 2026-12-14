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
  if (!type || !style || items.length === 0) {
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
  const isShortening = form.tryb === 'skracanie';
  const isShorteningBottom = isShortening && form.kierunekSkracania === 'dol';
  const isShorteningTop = isShortening && form.kierunekSkracania === 'gora';

  let heightRefText = 'Od góry tkaniny';
  if (isShorteningBottom) {
    heightRefText = 'Skracanie od dołu (góra gotowca bez zmian)';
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
  if (type === 'Zasłony' && obszycie > 0 && !isShorteningTop) detailParts.push(`Obszycie dół: ${obszycie} cm`);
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

  return (
    <article className="hidden print:flex print:flex-col print:justify-between print:min-h-[275mm] print:w-full print:bg-white print:text-slate-900">
      <div className="space-y-4">
        {/* Top emerald accent bar */}
        <div className="h-1.5 w-full bg-emerald-700 rounded-full" />

        {/* Executive Document Header */}
        <header className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <img
              src="./ico-192.png"
              alt="Szycie+"
              className="w-11 h-11 rounded-xl border border-slate-200"
            />
            <div>
              <div className="flex items-baseline gap-2">
                <h1 className="font-display text-xl font-bold tracking-tight text-slate-900">
                  Szycie+
                </h1>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                  {isShortening ? 'Usługa skracania gotowca' : 'Usługa szycia na wymiar'}
                </span>
              </div>
              <p className="text-xs font-medium text-slate-600 mt-0.5">
                Wycena i specyfikacja techniczna dla klienta
              </p>
            </div>
          </div>

          <div className="text-right text-xs space-y-0.5 shrink-0">
            <div className="font-bold text-slate-900 text-sm">
              Sklep {store.numer} {store.nazwa}
            </div>
            <div className="text-slate-600">
              Data wystawienia: <span className="font-mono-num font-semibold text-slate-900">{today}</span>
            </div>
            <div className="text-slate-600">
              {orderNumber ? (
                <>
                  Nr zlecenia:{' '}
                  <span className="font-mono-num font-bold text-emerald-800">#{orderNumber}</span>
                </>
              ) : (
                <span className="font-medium text-slate-500">Wycena wstępna</span>
              )}
            </div>
          </div>
        </header>

        {/* Project Specification Strip */}
        <section className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
          <div className="grid grid-cols-4 gap-3 text-[11px]">
            <div>
              <div className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">
                {isShortening ? 'Zakres usługi' : 'Dekoracja i styl'}
              </div>
              <div className="font-bold text-slate-900 mt-0.5">
                {isShorteningBottom
                  ? `${type} · Skracanie od dołu`
                  : isShorteningTop
                    ? `${type} · Skracanie od góry (${style})`
                    : `${type} · ${style}`}
              </div>
              <div className="text-slate-600">
                Ilość: <span className="font-mono-num font-semibold">{ilosc}</span> {odmianaSztuka(ilosc)}
              </div>
            </div>

            <div>
              <div className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">
                Wymiary gotowe
              </div>
              <div className="font-mono-num font-bold text-slate-900 mt-0.5">
                {szerokosc} × {wysokosc} cm
              </div>
              <div className="text-slate-600">szerokość × wysokość</div>
            </div>

            <div>
              <div className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">
                Pomiar wysokości
              </div>
              <div className="font-semibold text-emerald-900 mt-0.5 leading-snug">
                {heightRefText}
              </div>
            </div>

            <div>
              <div className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-500">
                Wykończenie
              </div>
              <div className="font-medium text-slate-800 mt-0.5 leading-snug">
                {detailParts.length > 0
                  ? detailParts.join(' · ')
                  : isShorteningBottom
                    ? 'Samo skracanie od dołu'
                    : 'Standardowe'}
              </div>
            </div>
          </div>

          {!isShortening && form.selectedFabric && (
            <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between gap-4 text-[11px]">
              <div className="min-w-0 truncate">
                <span className="text-slate-500 font-medium">Wybrana tkanina: </span>
                <span className="font-mono-num font-bold text-slate-900">
                  {form.selectedFabric.referencja}
                </span>
                {form.selectedFabric.opis && (
                  <span className="text-slate-700"> — {form.selectedFabric.opis}</span>
                )}
              </div>
              <span className="font-mono-num font-semibold text-emerald-800 shrink-0">
                {formatPln(form.selectedFabric.cena)} / mb
              </span>
            </div>
          )}

          {isShortening && form.selectedReadyMade && (
            <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between gap-4 text-[11px]">
              <div className="min-w-0 truncate">
                <span className="text-slate-500 font-medium">Wybrany gotowiec: </span>
                <span className="font-mono-num font-bold text-slate-900">
                  {form.selectedReadyMade.referencja}
                </span>
                {form.selectedReadyMade.opis && (
                  <span className="text-slate-700"> — {form.selectedReadyMade.opis}</span>
                )}
              </div>
              <span className="font-mono-num font-semibold text-emerald-800 shrink-0">
                {formatPln(form.selectedReadyMade.cena)} / szt.
              </span>
            </div>
          )}

          {uwagiKrawcowej && (
            <div className="pt-2 border-t border-slate-200/80 text-[11px]">
              <div className="text-[9.5px] font-bold uppercase tracking-wider text-amber-900">
                Uwagi dla krawcowej / do zlecenia
              </div>
              <p className="text-slate-900 font-medium whitespace-pre-wrap break-words mt-0.5 leading-snug">
                {uwagiKrawcowej}
              </p>
            </div>
          )}
        </section>

        {/* Cost Breakdown Table */}
        <section className="space-y-1.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            1. Kosztorys materiałów i usług
          </h2>
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr className="bg-emerald-800 text-white text-[10px] font-semibold uppercase tracking-wide">
                  <th className="py-2 px-2.5 w-8 text-center">Lp.</th>
                  <th className="py-2 px-2.5 w-24">Referencja</th>
                  <th className="py-2 px-2.5">Opis pozycji</th>
                  <th className="py-2 px-2.5 w-24 text-right">Cena jedn.</th>
                  <th className="py-2 px-2.5 w-28 text-right">Ilość</th>
                  <th className="py-2 px-3 w-28 text-right">Wartość</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80">
                {items.map((item, idx) => (
                  <tr key={item.id} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                    <td className="py-1.5 px-2.5 text-center font-mono-num text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="py-1.5 px-2.5 font-mono-num text-slate-700 whitespace-nowrap">
                      {item.referencja}
                    </td>
                    <td className="py-1.5 px-2.5 font-medium text-slate-900">
                      {item.opis}
                    </td>
                    <td className="py-1.5 px-2.5 text-right font-mono-num text-slate-700 whitespace-nowrap">
                      {formatPln(item.cenaJednostkowa)}
                    </td>
                    <td className="py-1.5 px-2.5 text-right font-mono-num text-slate-700 whitespace-nowrap">
                      {formatLineItemQuantity(item)}
                    </td>
                    <td className="py-1.5 px-3 text-right font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                      {formatPln(item.suma)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-emerald-50 border-t-2 border-emerald-700">
                  <td
                    colSpan={5}
                    className="py-2.5 px-3 text-right text-xs font-bold uppercase tracking-wide text-slate-800"
                  >
                    Suma całkowita ({ilosc} {odmianaSztuka(ilosc)}, brutto):
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num text-base font-bold text-emerald-800 whitespace-nowrap">
                    {formatPln(totalAmount)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>

        {/* Technical SVG Visualization */}
        <section className="space-y-1.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            2. Wizualizacja techniczna produktu
          </h2>
          <div className="border border-slate-200 rounded-xl p-3 bg-white flex items-center justify-center">
            <div className="w-[132mm] h-[110mm] max-h-[110mm] flex items-center justify-center">
              <CurtainSvgPreview
                type={type}
                style={style}
                form={form}
                ringsCount={ringsCount}
                szelkiCount={szelkiCount}
                bare
              />
            </div>
          </div>
        </section>
      </div>

      {/* Bottom Acceptance Note & Signature Lines */}
      <footer className="pt-4 mt-4 border-t border-slate-200 space-y-5">
        <p className="text-[9.5px] text-slate-500 leading-relaxed">
          Wycena ma charakter kalkulacyjny na podstawie podanych wymiarów i wybranych materiałów. Prosimy o uważne
          sprawdzenie szerokości, wysokości, sposobu zawieszenia oraz punktu pomiaru przed akceptacją zlecenia do
          realizacji.
        </p>
        <div className="grid grid-cols-2 gap-12 pt-3">
          <div>
            <div className="border-b border-dashed border-slate-400 h-6" />
            <div className="text-[9.5px] text-slate-600 mt-1 text-center">
              Podpis pracownika / doradcy sklepu
            </div>
          </div>
          <div>
            <div className="border-b border-dashed border-slate-400 h-6" />
            <div className="text-[9.5px] text-slate-600 mt-1 text-center">
              Podpis klienta (akceptacja wymiarów i kosztorysu)
            </div>
          </div>
        </div>
      </footer>
    </article>
  );
}
