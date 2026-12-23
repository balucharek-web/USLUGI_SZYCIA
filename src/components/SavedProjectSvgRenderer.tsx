import { useEffect, useRef } from 'react';
import { CurtainSvgPreview } from './CurtainSvgPreview';
import { PillowcaseSvgPreview } from './PillowcaseSvgPreview';
import { isDualPrintCurtainConfig } from '../lib/tailorChecks';
import type { ReconstructedProjectPreview } from '../lib/savedProjectPreview';

export interface CapturedPreviewItem {
  flatSvg: SVGSVGElement | null;
  gatheredSvg: SVGSVGElement | null;
  flatDataUrl: string | null;
  gatheredDataUrl: string | null;
}

interface SavedProjectSvgRendererProps {
  items: Array<{ id: string; preview: ReconstructedProjectPreview | null }>;
  onReady: (captured: Record<string, CapturedPreviewItem>) => void;
}

/**
 * Hidden off-screen renderer used transiently when exporting a PDF from
 * "Zapisane projekty" so technical SVG drawings (flat + gathered for all 10
 * dual-print curtain styles, single for shortening & pillowcase) are reconstructed
 * from saved dimensions without storing images inside Firestore.
 */
export function SavedProjectSvgRenderer({ items, onReady }: SavedProjectSvgRendererProps) {
  const flatRefs = useRef<Record<string, SVGSVGElement | null>>({});
  const gatheredRefs = useRef<Record<string, SVGSVGElement | null>>({});
  const onReadyRef = useRef(onReady);
  const firedRef = useRef(false);

  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  useEffect(() => {
    firedRef.current = false;
    let raf1 = 0;
    let raf2 = 0;
    let cancelled = false;

    const captureAll = async () => {
      if (cancelled || firedRef.current) return;
      firedRef.current = true;
      const result: Record<string, CapturedPreviewItem> = {};

      try {
        const { captureSvgSnapshot } = await import('../lib/pdfExport');

        for (const entry of items) {
          if (cancelled) return;
          if (!entry.preview) {
            result[entry.id] = {
              flatSvg: null,
              gatheredSvg: null,
              flatDataUrl: null,
              gatheredDataUrl: null,
            };
            continue;
          }
          const flatSvg = flatRefs.current[entry.id] ?? null;
          const gatheredSvg = gatheredRefs.current[entry.id] ?? null;
          const [flatSnap, gatheredSnap] = await Promise.all([
            flatSvg ? captureSvgSnapshot(flatSvg).catch(() => null) : Promise.resolve(null),
            gatheredSvg ? captureSvgSnapshot(gatheredSvg).catch(() => null) : Promise.resolve(null),
          ]);
          result[entry.id] = {
            flatSvg,
            gatheredSvg,
            flatDataUrl: flatSnap?.dataUrl ?? null,
            gatheredDataUrl: gatheredSnap?.dataUrl ?? null,
          };
        }
      } catch (err) {
        console.warn('Nie udało się odtworzyć rysunku SVG do eksportu PDF:', err);
      }

      if (!cancelled) {
        onReadyRef.current(result);
      }
    };

    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        void captureAll();
      });
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, [items]);

  return (
    <div
      aria-hidden="true"
      className="fixed -left-[9999px] top-0 w-[640px] pointer-events-none opacity-0"
    >
      {items.map(({ id, preview }) => {
        if (!preview) return null;
        if (preview.kind === 'pillowcase') {
          return (
            <div key={id} className="w-[480px] h-[350px]">
              <PillowcaseSvgPreview
                svgRef={{
                  get current() {
                    return flatRefs.current[id] ?? null;
                  },
                  set current(el: SVGSVGElement | null) {
                    flatRefs.current[id] = el;
                  },
                }}
                widthCm={preview.widthCm}
                heightCm={preview.heightCm}
                quantity={preview.quantity}
                zipperSide={preview.zipperSide}
              />
            </div>
          );
        }

        const isDual = isDualPrintCurtainConfig(preview.type, preview.style, preview.form.tryb);
        return (
          <div key={id} className="flex flex-col">
            <div className="w-[480px] h-[380px]">
              <CurtainSvgPreview
                svgRef={{
                  get current() {
                    return flatRefs.current[id] ?? null;
                  },
                  set current(el: SVGSVGElement | null) {
                    flatRefs.current[id] = el;
                  },
                }}
                type={preview.type}
                style={preview.style}
                form={preview.form}
                ringsCount={preview.ringsCount}
                szelkiCount={preview.szelkiCount}
                viewMode="flat"
                bare
                visible
                monochrome
              />
            </div>
            {isDual && (
              <div className="w-[480px] h-[380px]">
                <CurtainSvgPreview
                  svgRef={{
                    get current() {
                      return gatheredRefs.current[id] ?? null;
                    },
                    set current(el: SVGSVGElement | null) {
                      gatheredRefs.current[id] = el;
                    },
                  }}
                  type={preview.type}
                  style={preview.style}
                  form={preview.form}
                  ringsCount={preview.ringsCount}
                  szelkiCount={preview.szelkiCount}
                  viewMode="gathered"
                  bare
                  visible
                  monochrome
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
