import type { QuoteLineItem, StoreRecord } from '../types/domain';
import { formatLineItemQuantity, formatPln, odmianaSztuka } from '../lib/quoteEngine';

interface CustomPrintableSheetProps {
  store: StoreRecord;
  orderNumber?: string;
  title: string;
  dimensionsText: string;
  notes: string;
  quantity: number;
  items: QuoteLineItem[];
  totalAmount: number;
  sketchImageUrl: string | null;
}

export function CustomPrintableSheet({
  store,
  orderNumber,
  title,
  dimensionsText,
  notes,
  quantity,
  items,
  totalAmount,
  sketchImageUrl,
}: CustomPrintableSheetProps) {
  if (items.length === 0) {
    return null;
  }

  const today = new Date().toLocaleDateString('pl-PL');
  const ilosc = Math.max(1, Math.round(quantity || 1));
  const cleanTitle = title.trim() || 'Usługa krawiecka niestandardowa';
  const cleanDims = dimensionsText.trim();
  const cleanNotes = notes.trim();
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
                Usługa niestandardowa
              </span>
            </div>
            <p className="text-[11px] font-medium text-neutral-700 mt-0.5 leading-tight">
              Wycena i specyfikacja zlecenia indywidualnego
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
        {/* Specification Summary Box */}
        <section className="border border-neutral-900 rounded-sm overflow-hidden shrink-0">
          <div className="grid grid-cols-12 divide-x divide-neutral-300 bg-white">
            <div className="col-span-6 p-2">
              <div className="text-[9px] font-bold uppercase tracking-wider text-neutral-600">
                Przedmiot / zakres zlecenia
              </div>
              <div className="text-xs font-extrabold text-black mt-0.5 leading-snug break-words">
                {cleanTitle}
              </div>
            </div>

            <div className="col-span-4 p-2">
              <div className="text-[9px] font-bold uppercase tracking-wider text-neutral-600">
                Wymiary / parametry
              </div>
              <div className="text-xs font-bold text-black tabular-nums mt-0.5 leading-snug break-words">
                {cleanDims || 'Wg szkicu / ustaleń poniżej'}
              </div>
            </div>

            <div className="col-span-2 p-2">
              <div className="text-[9px] font-bold uppercase tracking-wider text-neutral-600">
                Ilość
              </div>
              <div className="text-xs font-extrabold text-black tabular-nums mt-0.5 whitespace-nowrap">
                {ilosc} {odmianaSztuka(ilosc)}
              </div>
            </div>
          </div>

          {cleanNotes && (
            <div className="px-2.5 py-1.5 border-t border-neutral-900 bg-neutral-100 text-[11px]">
              <span className="font-bold uppercase tracking-wide text-black">
                Uwagi dla krawcowej:{' '}
              </span>
              <span className="text-black font-medium whitespace-pre-wrap break-words">
                {cleanNotes}
              </span>
            </div>
          )}
        </section>

        {/* Section 1: Cost Breakdown Table */}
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
                      {item.referencja || '—'}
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

        {/* Section 2: Sketch / Photo OR Blank Grid Box for Handwriting */}
        <section className="flex-1 min-h-0 flex flex-col gap-1">
          <h2 className="text-[10.5px] font-extrabold uppercase tracking-wider text-black shrink-0">
            {sketchImageUrl
              ? '2. Szkic techniczny / załączone zdjęcie'
              : '2. Szkic techniczny / rysunek odręczny (miejsce na notatki i wymiary)'}
          </h2>
          <div className="flex-1 min-h-0 border border-neutral-700 rounded-sm bg-white flex items-center justify-center overflow-hidden p-1.5 relative">
            {sketchImageUrl ? (
              <img
                src={sketchImageUrl}
                alt="Szkic techniczny zlecenia"
                className="w-full h-full object-contain grayscale contrast-115"
              />
            ) : (
              <svg
                className="w-full h-full"
                xmlns="http://www.w3.org/2000/svg"
                preserveAspectRatio="none"
              >
                <defs>
                  <pattern
                    id="printBlankGrid"
                    width="18"
                    height="18"
                    patternUnits="userSpaceOnUse"
                  >
                    <path
                      d="M 18 0 L 0 0 0 18"
                      fill="none"
                      stroke="#d4d4d4"
                      strokeWidth="0.7"
                    />
                  </pattern>
                </defs>
                <rect width="100%" height="100%" fill="url(#printBlankGrid)" />
              </svg>
            )}
          </div>
        </section>
      </div>

      {/* Bottom Acceptance Note & Signature Lines */}
      <footer className="pt-2 border-t border-neutral-500 space-y-2 shrink-0">
        <p className="text-[9px] text-neutral-800 leading-snug">
          Wycena ma charakter kalkulacyjny na podstawie podanych parametrów i wybranych materiałów. Prosimy o
          sprawdzenie zakresu prac, wymiarów oraz pozycji kosztorysu przed akceptacją zlecenia.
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
              Podpis klienta (akceptacja zakresu i kosztorysu)
            </div>
          </div>
        </div>
      </footer>
    </article>
  );
}
