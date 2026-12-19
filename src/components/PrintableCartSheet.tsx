import type { CartProjectItem, StoreRecord } from '../types/domain';
import { formatLineItemQuantity, formatPln, odmianaSztuka } from '../lib/quoteEngine';
import {
  formatCartProjectDisplayTitle,
  getCartGrandTotal,
  odmianaProjekt,
} from '../lib/cartHelpers';
import {
  PrintBlankEngineeringGrid,
  PrintCardPageFooter,
  PrintCostTable,
  PrintDocumentHeader,
  PrintFooterSignatures,
  PrintSpecAndNotes,
  PrintVisualFrame,
} from './UnifiedPrintParts';

interface PrintableCartSheetProps {
  store: StoreRecord;
  orderNumber?: string;
  projects: CartProjectItem[];
}

/**
 * Multi-page monochrome A4 print sheet for the Client Cart.
 * Order matches exportCartToPdf:
 *   Pages 1..N  -> Individual project technical cards (with spec, 6-col table, and technical drawing)
 *   Page  N+1   -> Collective cost summary across all projects + signatures (LAST PAGE)
 *
 * Strictly visible ONLY when body has class `printing-cart` during `@media print`.
 */
export function PrintableCartSheet({
  store,
  orderNumber,
  projects,
}: PrintableCartSheetProps) {
  if (projects.length === 0) return null;

  const today = new Date().toLocaleDateString('pl-PL');
  const projCount = projects.length;
  const totalCardPages = projects.reduce(
    (sum, p) => sum + (p.previewImageDataUrl && p.clientPreviewImageDataUrl ? 2 : 1),
    0
  );
  const totalPages = totalCardPages + 1;
  const grandTotal = getCartGrandTotal(projects);
  const orderStatusText = orderNumber ? `Nr zlecenia: #${orderNumber}` : 'Wycena zbiorcza';

  const totalLineCount = projects.reduce((acc, p) => acc + p.lineItems.length + 1, 0);
  const compactSummary = totalLineCount > 14;
  const summaryRowPad = compactSummary ? 'py-1' : 'py-1.5';

  // Build flat page index sequence so page numbering stays exact across dual-page projects
  let pageCursor = 0;

  return (
    <div className="cart-print-sheet hidden print:block bg-white text-black w-full">
      {/* ==================================================================== */}
      {/* PAGES 1..M: INDIVIDUAL PROJECT TECHNICAL CARDS (FIRST)               */}
      {/* ==================================================================== */}
      {projects.map((proj, idx) => {
        const displayTitle = formatCartProjectDisplayTitle(proj);
        const detailText =
          proj.dimensionsSummary ||
          `Ilość: ${proj.quantity} ${odmianaSztuka(proj.quantity)}`;

        if (proj.previewImageDataUrl && proj.clientPreviewImageDataUrl) {
          pageCursor += 1;
          const seamPageIdx = pageCursor;
          pageCursor += 1;
          const clientPageIdx = pageCursor;

          return (
            <div key={proj.id}>
              {/* SEAMSTRESS A4 PAGE (FLAT) */}
              <article className="print-page-break flex flex-col h-[274mm] max-h-[274mm] overflow-hidden w-full bg-white text-black">
                <PrintDocumentHeader
                  badge={`DLA KRAWCOWEJ — PROJEKT #${idx + 1} Z ${projCount}`}
                  subtitle="Karta robocza dla krawcowej · wymiary na płasko"
                  store={store}
                  today={today}
                  orderStatusText={orderStatusText}
                />

                <div className="flex-1 min-h-0 flex flex-col gap-2.5 py-2.5">
                  <PrintSpecAndNotes notesText={proj.seamstressNotes} />

                  <PrintCostTable
                    items={proj.lineItems}
                    totalAmount={proj.totalAmount}
                    totalLabel={`SUMA PROJEKTU #${idx + 1} (BRUTTO):`}
                  />

                  <PrintVisualFrame label="WIZUALIZACJA DLA KRAWCOWEJ — NA PŁASKO">
                    <img
                      src={proj.previewImageDataUrl}
                      alt={`Wizualizacja dla krawcowej — projekt #${idx + 1}`}
                      className="w-full h-full object-contain grayscale contrast-125"
                    />
                  </PrintVisualFrame>
                </div>

                <PrintCardPageFooter
                  projectNumber={idx + 1}
                  pageIndex={seamPageIdx}
                  totalPages={totalPages}
                />
              </article>

              {/* CLIENT A4 PAGE (GATHERED) */}
              <article className="print-page-break flex flex-col h-[274mm] max-h-[274mm] overflow-hidden w-full bg-white text-black">
                <PrintDocumentHeader
                  badge={`DLA KLIENTA — PROJEKT #${idx + 1} Z ${projCount}`}
                  subtitle="Wycena i wizualizacja gotowego produktu po zmarszczeniu"
                  store={store}
                  today={today}
                  orderStatusText={orderStatusText}
                />

                <div className="flex-1 min-h-0 flex flex-col gap-2.5 py-2.5">
                  <PrintSpecAndNotes notesText={proj.seamstressNotes} />

                  <PrintCostTable
                    items={proj.lineItems}
                    totalAmount={proj.totalAmount}
                    totalLabel={`SUMA PROJEKTU #${idx + 1} (BRUTTO):`}
                  />

                  <PrintVisualFrame label="WIZUALIZACJA DLA KLIENTA — PO ZMARSZCZENIU">
                    <img
                      src={proj.clientPreviewImageDataUrl}
                      alt={`Wizualizacja dla klienta — projekt #${idx + 1}`}
                      className="w-full h-full object-contain grayscale contrast-125"
                    />
                  </PrintVisualFrame>
                </div>

                <PrintCardPageFooter
                  projectNumber={idx + 1}
                  pageIndex={clientPageIdx}
                  totalPages={totalPages}
                />
              </article>
            </div>
          );
        }

        pageCursor += 1;
        const singlePageIdx = pageCursor;

        return (
          <article
            key={proj.id}
            className="print-page-break flex flex-col h-[274mm] max-h-[274mm] overflow-hidden w-full bg-white text-black"
          >
            <PrintDocumentHeader
              badge={`KARTA TECHNICZNA — PROJEKT #${idx + 1} Z ${projCount}`}
              subtitle="Wycena i specyfikacja techniczna dla klienta"
              store={store}
              today={today}
              orderStatusText={orderStatusText}
            />

            <div className="flex-1 min-h-0 flex flex-col gap-2.5 py-2.5">
              <PrintSpecAndNotes
                titleLine={`Projekt #${idx + 1}: ${displayTitle}`}
                detailText={detailText}
                notesText={proj.seamstressNotes}
              />

              <PrintCostTable
                items={proj.lineItems}
                totalAmount={proj.totalAmount}
                totalLabel={`SUMA PROJEKTU #${idx + 1} (BRUTTO):`}
              />

              {proj.previewImageDataUrl ? (
                <PrintVisualFrame label="WIZUALIZACJA TECHNICZNA / SZKIC">
                  <img
                    src={proj.previewImageDataUrl}
                    alt={`Wizualizacja projektu #${idx + 1}`}
                    className="w-full h-full object-contain grayscale contrast-125"
                  />
                </PrintVisualFrame>
              ) : proj.kind === 'niestandardowa' ? (
                <PrintVisualFrame label="SZKIC TECHNICZNY / RYSUNEK ODRĘCZNY (MIEJSCE NA NOTATKI)">
                  <PrintBlankEngineeringGrid patternId={`cartBlankGrid_${idx}`} />
                </PrintVisualFrame>
              ) : (
                <div className="flex-1" />
              )}
            </div>

            <PrintCardPageFooter
              projectNumber={idx + 1}
              pageIndex={singlePageIdx}
              totalPages={totalPages}
            />
          </article>
        );
      })}

      {/* ==================================================================== */}
      {/* FINAL PAGE (N+1): COLLECTIVE COST SUMMARY & SIGNATURES (LAST)        */}
      {/* ==================================================================== */}
      <article className="flex flex-col min-h-[274mm] w-full bg-white text-black">
        <PrintDocumentHeader
          badge={`ZBIORCZA WYCENA ZLECENIA (${projCount} ${odmianaProjekt(projCount).toUpperCase()})`}
          subtitle="Podsumowanie kosztorysu wszystkich projektów klienta"
          store={store}
          today={today}
          orderStatusText={orderStatusText}
        />

        <div className="flex-1 py-2.5">
          <table className="w-full text-left border-collapse border border-neutral-900 text-[10.5px]">
            <thead>
              <tr className="bg-neutral-900 text-white text-[10px] font-bold">
                <th className="border border-neutral-900 py-1.5 px-1.5 w-9 text-center">Lp.</th>
                <th className="border border-neutral-900 py-1.5 px-2 w-24">Referencja</th>
                <th className="border border-neutral-900 py-1.5 px-2">Opis pozycji</th>
                <th className="border border-neutral-900 py-1.5 px-2 w-22 text-right">
                  Cena jedn.
                </th>
                <th className="border border-neutral-900 py-1.5 px-2 w-22 text-right">Ilość</th>
                <th className="border border-neutral-900 py-1.5 px-2 w-26 text-right">Wartość</th>
              </tr>
            </thead>
            <tbody>
              {projects.map((proj, pIdx) => {
                const displayTitle = formatCartProjectDisplayTitle(proj);
                return (
                  <CartProjectSummaryRows
                    key={proj.id}
                    project={proj}
                    projectIndex={pIdx}
                    displayTitle={displayTitle}
                    rowPad={summaryRowPad}
                  />
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-neutral-100 border-t-2 border-neutral-900">
                <td
                  colSpan={5}
                  className="border border-neutral-900 py-2 px-2.5 text-right text-[11px] font-extrabold text-black"
                >
                  SUMA CAŁKOWITA ZLECENIA ({projCount} {odmianaProjekt(projCount).toUpperCase()}, BRUTTO):
                </td>
                <td className="border border-neutral-900 py-2 px-2 text-right tabular-nums text-[13px] font-extrabold text-black whitespace-nowrap">
                  {formatPln(grandTotal)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <PrintFooterSignatures
          noteText="Wycena zbiorcza obejmuje wszystkie projekty wyszczególnione powyżej. Szczegółowe karty techniczne oraz rysunki poszczególnych projektów znajdują się na poprzednich stronach."
          clientSignatureLabel="Podpis klienta (akceptacja zlecenia)"
          pageNumberLabel={`Strona ${totalPages} z ${totalPages}`}
        />
      </article>
    </div>
  );
}

function CartProjectSummaryRows({
  project,
  projectIndex,
  displayTitle,
  rowPad,
}: {
  project: CartProjectItem;
  projectIndex: number;
  displayTitle: string;
  rowPad: string;
}) {
  return (
    <>
      <tr className="bg-neutral-200/80 print-avoid-break">
        <td
          colSpan={5}
          className="border border-neutral-400 py-1.5 px-2 font-bold text-black text-[10.5px]"
        >
          PROJEKT #{projectIndex + 1}: {displayTitle}
          {project.dimensionsSummary ? (
            <span className="font-normal text-neutral-800"> ({project.dimensionsSummary})</span>
          ) : null}
        </td>
        <td className="border border-neutral-400 py-1.5 px-2 text-right tabular-nums font-bold text-black text-[10.5px] whitespace-nowrap">
          {formatPln(project.totalAmount)}
        </td>
      </tr>
      {project.lineItems.map((li, liIdx) => (
        <tr key={`${project.id}_${li.id || liIdx}`} className="bg-white">
          <td
            className={`border border-neutral-300 ${rowPad} px-1.5 text-center tabular-nums text-neutral-800`}
          >
            {projectIndex + 1}.{liIdx + 1}
          </td>
          <td
            className={`border border-neutral-300 ${rowPad} px-2 font-bold tabular-nums text-black whitespace-nowrap`}
          >
            {li.referencja || '—'}
          </td>
          <td
            className={`border border-neutral-300 ${rowPad} px-2 text-neutral-900 leading-snug`}
          >
            {li.opis}
          </td>
          <td
            className={`border border-neutral-300 ${rowPad} px-2 text-right tabular-nums text-neutral-900 whitespace-nowrap`}
          >
            {formatPln(li.cenaJednostkowa)}
          </td>
          <td
            className={`border border-neutral-300 ${rowPad} px-2 text-right tabular-nums text-neutral-900 whitespace-nowrap`}
          >
            {formatLineItemQuantity(li)}
          </td>
          <td
            className={`border border-neutral-300 ${rowPad} px-2 text-right tabular-nums font-bold text-black whitespace-nowrap`}
          >
            {formatPln(li.suma)}
          </td>
        </tr>
      ))}
    </>
  );
}
