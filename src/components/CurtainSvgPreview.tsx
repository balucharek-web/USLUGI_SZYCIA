import React, { useId } from 'react';
import { Ruler } from 'lucide-react';
import type { CalculatorFormState, CurtainStyle, CurtainType } from '../types/domain';
import { odmianaSztuka } from '../lib/quoteEngine';
import { EYELET_ROD_OFFSET_CM } from '../lib/tailorChecks';

interface CurtainSvgPreviewProps {
  svgRef?: React.RefObject<SVGSVGElement | null>;
  type: CurtainType | null;
  style: CurtainStyle | null;
  form: CalculatorFormState;
  ringsCount?: number;
  szelkiCount?: number;
  bare?: boolean;
  visible?: boolean;
}

export function CurtainSvgPreview({
  svgRef,
  type,
  style,
  form,
  ringsCount = 0,
  szelkiCount = 0,
  bare = false,
  visible = true,
}: CurtainSvgPreviewProps) {
  const uniqueId = useId().replace(/:/g, '');
  const arrowId = `dimArrow-${uniqueId}`;
  const arrowAccentId = `dimArrowAccent-${uniqueId}`;
  const szerokosc = Number(form.szerokosc) || 0;
  const wysokosc = Number(form.wysokosc) || 0;
  const obszycie = type === 'Firany' ? 0 : Number(form.obszycie) || 0;
  const obszycieGora = Number(form.obszycieGora) || 0;
  const szerokoscSzelki = Number(form.szerokoscSzelki) || 0;
  const wysokoscSzelki = Number(form.wysokoscSzelki) || 0;
  const wysokoscTunelu = Number(form.wysokoscTunelu) || 0;
  const ilosc = Math.max(1, Math.round(Number(form.iloscZamowienia) || 1));
  const kryza = form.kryza?.trim() || '';
  const kryzaNum = parseFloat(kryza.replace(',', '.')) || 0;
  const isShortening = form.tryb === 'skracanie';
  const isShorteningBottom = isShortening && form.kierunekSkracania === 'dol';
  const isShorteningTop = isShortening && form.kierunekSkracania === 'gora';

  const hasPreviewData = Boolean(visible && type && (style || isShorteningBottom) && szerokosc > 0 && wysokosc > 0);

  if (!hasPreviewData || !type || (!style && !isShorteningBottom)) {
    if (bare) return null;
    return (
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs p-3.5 flex flex-col lg:h-full lg:min-h-0">
        <div className="w-full flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 shrink-0">
          <span className="text-sm font-semibold text-slate-900 whitespace-nowrap">
            Wizualizacja produktu
          </span>
        </div>
        <div className="flex-1 min-h-[220px] flex flex-col items-center justify-center p-6 text-center space-y-2.5">
          <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center">
            <Ruler className="w-5 h-5" />
          </div>
          <div className="text-sm font-semibold text-slate-800">
            Brak wizualizacji
          </div>
          <p className="text-xs sm:text-sm text-slate-500 max-w-xs">
            Wypełnij dane projektu w formularzu i kliknij „Oblicz wycenę”, aby wygenerować rysunek techniczny.
          </p>
        </div>
      </div>
    );
  }

  // Exact calculated counts matching quoteEngine.ts (no artificial clamping!)
  const exactRingsCount = Math.max(0, Math.ceil(ringsCount || 0));
  const exactSzelkiCount = Math.max(0, Math.ceil(szelkiCount || 0));
  const clipsCount = Math.max(4, Math.min(12, Math.round(szerokosc / 22)));

  // Geometry layout (viewBox 0 0 480 400)
  const fabricX = 100;
  const fabricW = 280;
  const fabricBottomY = 328;

  const activeStyle: CurtainStyle | null = isShorteningBottom ? null : style;

  // Consistent rod & top-edge geometry per style
  const hasKryza = activeStyle === 'Taśma' && form.zawieszenie === 'dol' && kryzaNum > 0;
  const kryzaPx = hasKryza ? Math.min(22, Math.max(12, Math.round(kryzaNum * 5))) : 0;
  const loopHeightPx =
    activeStyle === 'Szelki'
      ? Math.min(44, Math.max(26, Math.round((wysokoscSzelki || 10) * 3.2)))
      : 0;

  let rodY = 60;
  let fabricY = 78;

  if (isShorteningBottom) {
    rodY = 58;
    fabricY = 72;
  } else if (activeStyle === 'Kółka') {
    fabricY = 66;
    rodY = fabricY + 18; // Rod passes straight through the eyelet centers
  } else if (activeStyle === 'Szelki') {
    rodY = 64;
    fabricY = rodY + loopHeightPx; // Loops hang from rod down to top of curtain panel
  } else if (activeStyle === 'Tunel') {
    fabricY = 70;
    rodY = fabricY + 16; // Rod passes through the center of the top tunnel pocket
  } else if (activeStyle === 'Żabki') {
    rodY = 58;
    fabricY = 80; // Rod -> rings -> clips holding top edge of fabric
  } else if (activeStyle === 'Taśma') {
    rodY = 58;
    // Hook hangs down to y = 78; if kryza is active, top of fabric rises above the hook point
    fabricY = hasKryza ? Math.max(60, 78 - kryzaPx) : 78;
  }

  const fabricH = fabricBottomY - fabricY;
  const rodStartX = 64;
  const rodEndX = 416;

  // Exact height measurement origin (dimTopY) & label matching user's selection
  let dimTopY = fabricY;
  let heightMeasureLabel = 'od góry tkaniny';
  let heightMeasureShort = 'od góry tkaniny';

  if (isShorteningBottom) {
    dimTopY = fabricY;
    heightMeasureLabel = 'wysokość docelowa po skróceniu od dołu';
    heightMeasureShort = 'skracanie od dołu';
  } else if (activeStyle === 'Szelki') {
    if (form.zawieszenie === 'gora') {
      dimTopY = rodY - 4; // Top of szelki / karnisz
      heightMeasureLabel = 'od góry szelki / drążka (z szelkami)';
      heightMeasureShort = 'od góry szelki';
    } else {
      dimTopY = fabricY; // Base of szelki (start of curtain fabric)
      heightMeasureLabel = 'od dołu szelki (sama tkanina)';
      heightMeasureShort = 'od dołu szelki';
    }
  } else if (activeStyle === 'Taśma') {
    if (form.zawieszenie === 'gora') {
      dimTopY = rodY - 3; // Top of karnisz
      heightMeasureLabel = 'od góry drążka / karnisza';
      heightMeasureShort = 'od góry karnisza';
    } else {
      dimTopY = 78; // Hook/clip bottom point (below kryza if present)
      heightMeasureLabel = hasKryza
        ? `od dołu żabki / haczyka (+ kryza ${kryza} cm)`
        : 'od dołu żabki / haczyka';
      heightMeasureShort = 'od dołu żabki';
    }
  } else if (activeStyle === 'Kółka') {
    if (form.pomiarKolka === 'drazek') {
      dimTopY = rodY - 3; // Top edge of the curtain rod inside eyelets
      heightMeasureLabel = `od góry drążka (+${EYELET_ROD_OFFSET_CM} cm nad rurką · całk. ${wysokosc + EYELET_ROD_OFFSET_CM} cm)`;
      heightMeasureShort = `od drążka (+${EYELET_ROD_OFFSET_CM} cm)`;
    } else {
      dimTopY = fabricY; // Top edge of curtain above eyelets
      heightMeasureLabel = 'od góry zasłony (ponad kółkami)';
      heightMeasureShort = 'od góry (kółka)';
    }
  } else if (activeStyle === 'Żabki') {
    dimTopY = fabricY; // Clip grip point at top edge of curtain
    heightMeasureLabel = 'od dołu żabki (góra tkaniny)';
    heightMeasureShort = 'od dołu żabki';
  } else if (activeStyle === 'Tunel') {
    dimTopY = fabricY; // Top edge of tunnel
    heightMeasureLabel = 'od góry tunelu';
    heightMeasureShort = 'od góry tunelu';
  }

  // Dynamic sizing for EXACT count of Kółka (never clamped)
  const ringPadding = 12;
  const ringRadius =
    exactRingsCount <= 1
      ? 10
      : Math.min(10, Math.max(3.5, ((fabricW - ringPadding * 2) / (exactRingsCount - 1)) * 0.36));
  const ringStrokeW = ringRadius >= 8 ? 2.8 : ringRadius >= 5.5 ? 2.2 : 1.6;
  const ringCenters = Array.from({ length: exactRingsCount }, (_, i) => {
    if (exactRingsCount === 1) return fabricX + fabricW / 2;
    const firstX = fabricX + ringPadding + ringRadius;
    const lastX = fabricX + fabricW - ringPadding - ringRadius;
    return firstX + (i * (lastX - firstX)) / (exactRingsCount - 1);
  });

  // Dynamic sizing for EXACT count of Szelki (never clamped)
  const loopPadding = 12;
  const loopWidth =
    exactSzelkiCount <= 1
      ? 18
      : Math.min(18, Math.max(5, ((fabricW - loopPadding * 2) / (exactSzelkiCount - 1)) * 0.45));
  const loopLeftPositions = Array.from({ length: exactSzelkiCount }, (_, i) => {
    if (exactSzelkiCount === 1) return fabricX + fabricW / 2 - loopWidth / 2;
    const firstX = fabricX + loopPadding;
    const lastX = fabricX + fabricW - loopPadding - loopWidth;
    return firstX + (i * (lastX - firstX)) / (exactSzelkiCount - 1);
  });

  // Clip x-positions for Żabki and Taśma
  const clipPositions = Array.from({ length: clipsCount }, (_, i) => {
    const firstX = fabricX + 18;
    const lastX = fabricX + fabricW - 18;
    return firstX + (i * (lastX - firstX)) / Math.max(1, clipsCount - 1);
  });

  const fabricFill = type === 'Firany' ? '#f8fafc' : '#ecfdf5';
  const fabricStroke = type === 'Firany' ? '#64748b' : '#0f766e';
  const accentColor = '#047857';

  // Top title callout above the rod
  let topHeaderText = '';
  if (isShorteningBottom) {
    topHeaderText = `SKRACANIE GOTOWCA OD DOŁU · ${type.toUpperCase()}`;
  } else if (activeStyle === 'Kółka') {
    topHeaderText = `KÓŁKA: ${exactRingsCount} szt. · TAŚMA USZTYWNIAJĄCA ${form.selectedTasmaKolka?.rozmiar || '10'} cm`;
  } else if (activeStyle === 'Szelki') {
    const szDims =
      szerokoscSzelki > 0 || wysokoscSzelki > 0
        ? ` · ${szerokoscSzelki || '?'}×${wysokoscSzelki || '?'} cm`
        : '';
    topHeaderText = `SZELKI: ${exactSzelkiCount} szt.${szDims}`;
  } else if (activeStyle === 'Taśma') {
    const tapeSize = form.selectedTasmaMarszczaca?.rozmiar || '5';
    const tapeRatio = form.selectedTasmaMarszczaca?.marszczenie || 2;
    topHeaderText = `TAŚMA MARSZCZĄCA ${tapeSize} cm (1:${tapeRatio})${hasKryza ? ` · KRYZA ${kryza} cm` : ''}`;
  } else if (activeStyle === 'Żabki') {
    topHeaderText = obszycieGora > 0 ? `ŻABKI · OBSZYCIE GÓRNE: ${obszycieGora} cm` : 'ZAWIESZENIE NA ŻABKACH';
  } else if (activeStyle === 'Tunel') {
    topHeaderText = wysokoscTunelu > 0 ? `TUNEL NA KARNISZ: ${wysokoscTunelu} cm` : 'TUNEL NA KARNISZ';
  }
  if (isShorteningTop) {
    topHeaderText = `SKRACANIE OD GÓRY · ${topHeaderText}`;
  }

  const svgNode = (
    <svg
      ref={svgRef}
      viewBox="0 0 480 400"
      preserveAspectRatio="xMidYMid meet"
      className={
        bare
          ? 'w-full h-full max-w-full max-h-full select-none'
          : 'w-full h-auto max-w-[540px] lg:max-w-none select-none'
      }
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <marker
          id={arrowId}
          viewBox="0 0 10 10"
          refX="5"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#0f172a" />
        </marker>
        <marker
          id={arrowAccentId}
          viewBox="0 0 10 10"
          refX="5"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill={accentColor} />
        </marker>
      </defs>

          {/* Background technical drafting frame */}
          <rect
            x="4"
            y="4"
            width="472"
            height="392"
            rx="8"
            fill="#ffffff"
            stroke="#e2e8f0"
            strokeWidth="1"
          />

          {/* Top Specification Header */}
          <text
            x="240"
            y="30"
            textAnchor="middle"
            fontSize="11"
            fill="#0f172a"
            fontWeight="700"
          >
            {topHeaderText}
          </text>

          {/* === BACK LAYER: KARNISZ (Consistent across ALL 5 styles) === */}
          <g>
            {/* Left & Right rod ends (always visible outside curtain) */}
            <line
              x1={rodStartX}
              y1={rodY}
              x2={rodEndX}
              y2={rodY}
              stroke="#475569"
              strokeWidth="5.5"
              strokeLinecap="round"
            />
            {/* Highlight line on rod for metallic depth */}
            <line
              x1={rodStartX + 4}
              y1={rodY - 1.2}
              x2={rodEndX - 4}
              y2={rodY - 1.2}
              stroke="#94a3b8"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
            {/* End caps (zakończenia karnisza) */}
            <circle cx={rodStartX} cy={rodY} r="5.5" fill="#334155" />
            <circle cx={rodEndX} cy={rodY} r="5.5" fill="#334155" />
            {/* Small "KARNISZ" label on right end */}
            <text
              x={rodEndX + 4}
              y={rodY - 10}
              textAnchor="end"
              fontSize="8.5"
              fill="#64748b"
              fontWeight="600"
            >
              KARNISZ
            </text>
          </g>

          {/* === SZELKI: Exact calculated count of loops hanging from rod === */}
          {activeStyle === 'Szelki' && (
            <g>
              {loopLeftPositions.map((lx, i) => (
                <g key={i}>
                  <rect
                    x={lx}
                    y={rodY - 4}
                    width={loopWidth}
                    height={loopHeightPx + 6}
                    rx={Math.min(3, loopWidth / 3)}
                    fill={fabricFill}
                    stroke={fabricStroke}
                    strokeWidth="1.6"
                  />
                  {/* Subtle seam across top where loop wraps rod */}
                  <line
                    x1={lx + 1}
                    y1={rodY + 3}
                    x2={lx + loopWidth - 1}
                    y2={rodY + 3}
                    stroke={fabricStroke}
                    strokeWidth="0.9"
                    strokeOpacity="0.45"
                  />
                </g>
              ))}
              {/* Right-side secondary dimension bracket for szelka height */}
              {wysokoscSzelki > 0 && (
                <g>
                  <line
                    x1={fabricX + fabricW + 4}
                    y1={rodY - 4}
                    x2={fabricX + fabricW + 22}
                    y2={rodY - 4}
                    stroke="#64748b"
                    strokeWidth="0.9"
                    strokeDasharray="2 2"
                  />
                  <line
                    x1={fabricX + fabricW + 4}
                    y1={fabricY}
                    x2={fabricX + fabricW + 22}
                    y2={fabricY}
                    stroke="#64748b"
                    strokeWidth="0.9"
                    strokeDasharray="2 2"
                  />
                  <line
                    x1={fabricX + fabricW + 16}
                    y1={rodY - 2}
                    x2={fabricX + fabricW + 16}
                    y2={fabricY - 2}
                    stroke="#475569"
                    strokeWidth="1.1"
                    markerStart={`url(#${arrowId})`}
                    markerEnd={`url(#${arrowId})`}
                  />
                  <text
                    x={fabricX + fabricW + 24}
                    y={(rodY - 4 + fabricY) / 2 + 3}
                    textAnchor="start"
                    fontSize="9.5"
                    fill="#334155"
                    fontWeight="600"
                  >
                    {wysokoscSzelki} cm
                  </text>
                </g>
              )}
            </g>
          )}

          {/* === ŻABKI: Rings + alligator clips hanging from karnisz to fabric === */}
          {activeStyle === 'Żabki' && (
            <g>
              {clipPositions.map((cx, i) => (
                <g key={i}>
                  {/* Ring around rod */}
                  <circle
                    cx={cx}
                    cy={rodY}
                    r="5.5"
                    fill="none"
                    stroke="#334155"
                    strokeWidth="1.8"
                  />
                  {/* Connector stem */}
                  <line
                    x1={cx}
                    y1={rodY + 5.5}
                    x2={cx}
                    y2={fabricY - 9}
                    stroke="#475569"
                    strokeWidth="1.4"
                  />
                  {/* Alligator clip (żabka) gripping top edge of curtain */}
                  <path
                    d={`M ${cx - 4} ${fabricY - 9} L ${cx + 4} ${fabricY - 9} L ${cx + 2.5} ${fabricY + 3} L ${cx - 2.5} ${fabricY + 3} Z`}
                    fill="#475569"
                    stroke="#1e293b"
                    strokeWidth="0.7"
                  />
                </g>
              ))}
            </g>
          )}

          {/* === TAŚMA: Rings + hooks hanging from karnisz (behind kryza if present) === */}
          {activeStyle === 'Taśma' && (
            <g>
              {clipPositions.map((cx, i) => (
                <g key={i}>
                  <circle
                    cx={cx}
                    cy={rodY}
                    r="5"
                    fill="none"
                    stroke="#334155"
                    strokeWidth="1.6"
                  />
                  <line
                    x1={cx}
                    y1={rodY + 5}
                    x2={cx}
                    y2={78}
                    stroke="#475569"
                    strokeWidth="1.3"
                  />
                  <circle cx={cx} cy={78} r="2.2" fill="#475569" />
                </g>
              ))}
            </g>
          )}

          {/* === MAIN CURTAIN PANEL === */}
          <rect
            x={fabricX}
            y={fabricY}
            width={fabricW}
            height={fabricH}
            fill={fabricFill}
            stroke={fabricStroke}
            strokeWidth="2"
          />

          {/* Subtle vertical drape folds */}
          {Array.from({ length: 7 }).map((_, i) => {
            const x = fabricX + ((i + 1) * fabricW) / 8;
            return (
              <line
                key={i}
                x1={x}
                y1={fabricY + 34}
                x2={x}
                y2={fabricY + fabricH - 26}
                stroke="#cbd5e1"
                strokeWidth="1"
                strokeDasharray="4 4"
              />
            );
          })}

          {/* === KÓŁKA: Stiffening band + EXACT count of eyelets with rod visible inside === */}
          {activeStyle === 'Kółka' && (
            <g>
              <rect
                x={fabricX}
                y={fabricY}
                width={fabricW}
                height={36}
                fill="#e2e8f0"
                fillOpacity="0.55"
                stroke={fabricStroke}
                strokeWidth="1"
                strokeDasharray="4 3"
              />
              {ringCenters.map((cx, i) => (
                <g key={i}>
                  {/* Outer metal ring */}
                  <circle
                    cx={cx}
                    cy={rodY}
                    r={ringRadius}
                    fill="#ffffff"
                    stroke="#334155"
                    strokeWidth={ringStrokeW}
                  />
                  {/* Segment of karnisz visible through the hole of each eyelet */}
                  <line
                    x1={cx - ringRadius + 1.5}
                    y1={rodY}
                    x2={cx + ringRadius - 1.5}
                    y2={rodY}
                    stroke="#475569"
                    strokeWidth={Math.min(4.5, ringRadius * 0.55)}
                  />
                  {/* Inner metallic rim */}
                  <circle
                    cx={cx}
                    cy={rodY}
                    r={Math.max(2, ringRadius - 2.6)}
                    fill="none"
                    stroke="#94a3b8"
                    strokeWidth="0.9"
                  />
                </g>
              ))}
              {form.pomiarKolka === 'drazek' && (
                <g>
                  <line
                    x1={fabricX + fabricW + 4}
                    y1={fabricY}
                    x2={fabricX + fabricW + 22}
                    y2={fabricY}
                    stroke="#0f766e"
                    strokeWidth="0.9"
                    strokeDasharray="2 2"
                  />
                  <line
                    x1={fabricX + fabricW + 4}
                    y1={rodY - 3}
                    x2={fabricX + fabricW + 22}
                    y2={rodY - 3}
                    stroke="#0f766e"
                    strokeWidth="0.9"
                    strokeDasharray="2 2"
                  />
                  <text
                    x={fabricX + fabricW + 24}
                    y={(fabricY + rodY - 3) / 2 + 3}
                    textAnchor="start"
                    fontSize="9.5"
                    fill="#0f766e"
                    fontWeight="700"
                  >
                    +{EYELET_ROD_OFFSET_CM} cm
                  </text>
                </g>
              )}
            </g>
          )}

          {/* === TAŚMA MARSZCZĄCA + KRYZA (when od dołu + kryza) === */}
          {activeStyle === 'Taśma' && (
            <g>
              {/* Highlighted kryza ruffle band above tape when active */}
              {hasKryza && (
                <g>
                  <rect
                    x={fabricX + 1}
                    y={fabricY + 1}
                    width={fabricW - 2}
                    height={Math.max(10, 78 - fabricY - 1)}
                    fill="#ccfbf1"
                    fillOpacity="0.65"
                  />
                  {/* Right-side kryza callout */}
                  <line
                    x1={fabricX + fabricW + 4}
                    y1={fabricY}
                    x2={fabricX + fabricW + 22}
                    y2={fabricY}
                    stroke="#0f766e"
                    strokeWidth="0.9"
                    strokeDasharray="2 2"
                  />
                  <line
                    x1={fabricX + fabricW + 4}
                    y1={78}
                    x2={fabricX + fabricW + 22}
                    y2={78}
                    stroke="#0f766e"
                    strokeWidth="0.9"
                    strokeDasharray="2 2"
                  />
                  <text
                    x={fabricX + fabricW + 24}
                    y={(fabricY + 78) / 2 + 3}
                    textAnchor="start"
                    fontSize="9.5"
                    fill="#0f766e"
                    fontWeight="700"
                  >
                    Kryza {kryza} cm
                  </text>
                </g>
              )}
              <rect
                x={fabricX}
                y={78}
                width={fabricW}
                height={26}
                fill="#fef3c7"
                stroke="#b45309"
                strokeWidth="1.2"
                strokeDasharray="5 3"
              />
              <text
                x="240"
                y={95}
                textAnchor="middle"
                fontSize="10"
                fill="#92400e"
                fontWeight="600"
              >
                TAŚMA {form.selectedTasmaMarszczaca?.rozmiar || '5'} cm (1:
                {form.selectedTasmaMarszczaca?.marszczenie || 2})
              </text>
            </g>
          )}

          {/* === ŻABKI: Top hem line === */}
          {activeStyle === 'Żabki' && obszycieGora > 0 && (
            <g>
              <line
                x1={fabricX}
                y1={fabricY + 22}
                x2={fabricX + fabricW}
                y2={fabricY + 22}
                stroke={fabricStroke}
                strokeWidth="1.2"
                strokeDasharray="5 3"
              />
              <text
                x="240"
                y={fabricY + 15}
                textAnchor="middle"
                fontSize="10"
                fill="#334155"
                fontWeight="600"
              >
                OBSZYCIE GÓRNE: {obszycieGora} cm
              </text>
            </g>
          )}

          {/* === TUNEL: Top fabric sleeve with dashed karnisz running inside === */}
          {activeStyle === 'Tunel' && (
            <g>
              <rect
                x={fabricX}
                y={fabricY}
                width={fabricW}
                height={32}
                fill="#e0f2fe"
                fillOpacity="0.7"
                stroke="#0369a1"
                strokeWidth="1.2"
                strokeDasharray="5 3"
              />
              {/* Dashed representation of karnisz inside the tunnel */}
              <line
                x1={fabricX + 4}
                y1={rodY}
                x2={fabricX + fabricW - 4}
                y2={rodY}
                stroke="#475569"
                strokeWidth="4"
                strokeDasharray="8 5"
                strokeOpacity="0.45"
              />
              <text
                x="240"
                y={fabricY + 20}
                textAnchor="middle"
                fontSize="10.5"
                fill="#0369a1"
                fontWeight="700"
              >
                TUNEL{wysokoscTunelu > 0 ? `: ${wysokoscTunelu} cm` : ''}
              </text>
            </g>
          )}

          {/* === SHORTENING: Ready-made top/bottom cut indicators === */}
          {isShorteningBottom && (
            <g>
              <rect
                x={fabricX + 1}
                y={fabricY + 1}
                width={fabricW - 2}
                height={24}
                fill="#f1f5f9"
                fillOpacity="0.85"
              />
              <text
                x="240"
                y={fabricY + 16}
                textAnchor="middle"
                fontSize="9.5"
                fill="#475569"
                fontWeight="600"
              >
                GÓRA GOTOWCA (BEZ ZMIAN)
              </text>
              {/* Dashed red/amber cut line at bottom */}
              <line
                x1={fabricX - 10}
                y1={fabricBottomY}
                x2={fabricX + fabricW + 10}
                y2={fabricBottomY}
                stroke="#b45309"
                strokeWidth="2"
                strokeDasharray="6 4"
              />
              <rect
                x={fabricX + 58}
                y={fabricBottomY - (type === 'Zasłony' && obszycie > 0 ? 44 : 24)}
                width={fabricW - 116}
                height={18}
                rx="4"
                fill="#fef3c7"
                stroke="#d97706"
                strokeWidth="1"
              />
              <text
                x="240"
                y={fabricBottomY - (type === 'Zasłony' && obszycie > 0 ? 32 : 12)}
                textAnchor="middle"
                fontSize="9.5"
                fill="#92400e"
                fontWeight="700"
              >
                LINIA SKRACANIA (OD DOŁU)
              </text>
            </g>
          )}

          {isShorteningTop && (
            <g>
              <line
                x1={fabricX - 10}
                y1={fabricY}
                x2={fabricX + fabricW + 10}
                y2={fabricY}
                stroke="#b45309"
                strokeWidth="2"
                strokeDasharray="6 4"
              />
              <rect
                x={fabricX + 46}
                y={fabricBottomY - 24}
                width={fabricW - 92}
                height={18}
                rx="4"
                fill="#f1f5f9"
                stroke="#94a3b8"
                strokeWidth="0.9"
              />
              <text
                x="240"
                y={fabricBottomY - 12}
                textAnchor="middle"
                fontSize="9"
                fill="#475569"
                fontWeight="600"
              >
                DÓŁ GOTOWCA (BEZ ZMIAN)
              </text>
            </g>
          )}

          {/* === BOTTOM HEM (Zasłony only — not shown when shortening from top) === */}
          {type === 'Zasłony' && obszycie > 0 && !isShorteningTop && (
            <g>
              <line
                x1={fabricX}
                y1={fabricBottomY - 22}
                x2={fabricX + fabricW}
                y2={fabricBottomY - 22}
                stroke={fabricStroke}
                strokeWidth="1.2"
                strokeDasharray="6 3"
              />
              <text
                x="240"
                y={fabricBottomY - 7}
                textAnchor="middle"
                fontSize="10"
                fill="#334155"
                fontWeight="600"
              >
                OBSZYCIE DOLNE: {obszycie} cm
              </text>
            </g>
          )}

          {/* === DIMENSION: HEIGHT (Left, with exact reference guide lines) === */}
          <g>
            {/* Top dashed guide line pointing exactly to measurement origin */}
            <line
              x1="50"
              y1={dimTopY}
              x2={fabricX}
              y2={dimTopY}
              stroke={accentColor}
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            {/* Bottom dashed guide line */}
            <line
              x1="50"
              y1={fabricBottomY}
              x2={fabricX}
              y2={fabricBottomY}
              stroke={accentColor}
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            {/* Vertical height arrow */}
            <line
              x1="56"
              y1={dimTopY + 2}
              x2="56"
              y2={fabricBottomY - 2}
              stroke={accentColor}
              strokeWidth="1.6"
              markerStart={`url(#${arrowAccentId})`}
              markerEnd={`url(#${arrowAccentId})`}
            />
            <text
              x="38"
              y={(dimTopY + fabricBottomY) / 2}
              textAnchor="middle"
              fontSize="11.5"
              fontWeight="700"
              fill="#0f172a"
              transform={`rotate(-90 38 ${(dimTopY + fabricBottomY) / 2})`}
            >
              WYSOKOŚĆ: {wysokosc} cm
            </text>
          </g>

          {/* === DIMENSION: WIDTH (Bottom, with guide ticks) === */}
          <g>
            <line
              x1={fabricX}
              y1={fabricBottomY + 2}
              x2={fabricX}
              y2={fabricBottomY + 26}
              stroke="#64748b"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
            <line
              x1={fabricX + fabricW}
              y1={fabricBottomY + 2}
              x2={fabricX + fabricW}
              y2={fabricBottomY + 26}
              stroke="#64748b"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
            <line
              x1={fabricX + 2}
              y1={fabricBottomY + 20}
              x2={fabricX + fabricW - 2}
              y2={fabricBottomY + 20}
              stroke="#0f172a"
              strokeWidth="1.5"
              markerStart={`url(#${arrowId})`}
              markerEnd={`url(#${arrowId})`}
            />
            <text
              x="240"
              y={fabricBottomY + 37}
              textAnchor="middle"
              fontSize="11.5"
              fontWeight="700"
              fill="#0f172a"
            >
              SZEROKOŚĆ: {szerokosc} cm
            </text>
          </g>

          {/* Measurement reference note at bottom of frame */}
          <text
            x="240"
            y="386"
            textAnchor="middle"
            fontSize="10.5"
            fill={accentColor}
            fontWeight="600"
          >
            Pomiar wysokości: {heightMeasureLabel}
          </text>
        </svg>
  );

  if (bare) {
    return svgNode;
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-xs p-3.5 flex flex-col lg:h-full lg:min-h-0">
      <div className="w-full flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 shrink-0">
        <span className="text-sm font-semibold text-slate-900 whitespace-nowrap">
          Wizualizacja produktu
        </span>
        <span className="text-xs font-medium text-slate-500 truncate">
          {isShorteningBottom
            ? `Skracanie od dołu · ${type} (${ilosc} ${odmianaSztuka(ilosc)})`
            : isShorteningTop
              ? `Skracanie od góry · ${type} · ${activeStyle} (${ilosc} ${odmianaSztuka(ilosc)})`
              : `${type} · ${activeStyle} (${ilosc} ${odmianaSztuka(ilosc)})`}
        </span>
      </div>

      <div className="flex-1 min-h-0 w-full flex items-center justify-center py-2">
        {svgNode}
      </div>

      {/* Compact key dimensions summary strip */}
      <div className="pt-2.5 border-t border-slate-100 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-slate-600 shrink-0">
        <div className="flex items-center justify-between">
          <span className="text-slate-500">Szerokość:</span>
          <span className="font-mono-num font-semibold text-slate-900">{szerokosc} cm</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-500">Wysokość:</span>
          <span className="font-mono-num font-semibold text-slate-900">
            {wysokosc} cm
            {activeStyle === 'Kółka' && form.pomiarKolka === 'drazek'
              ? ` (całk. ${wysokosc + EYELET_ROD_OFFSET_CM})`
              : ''}
          </span>
        </div>
        {type === 'Zasłony' && obszycie > 0 && !isShorteningTop && (
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Obszycie dół:</span>
            <span className="font-mono-num font-semibold text-slate-900">{obszycie} cm</span>
          </div>
        )}
        {activeStyle === 'Żabki' && obszycieGora > 0 && (
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Obszycie góra:</span>
            <span className="font-mono-num font-semibold text-slate-900">{obszycieGora} cm</span>
          </div>
        )}
        {activeStyle === 'Tunel' && wysokoscTunelu > 0 && (
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Tunel:</span>
            <span className="font-mono-num font-semibold text-slate-900">{wysokoscTunelu} cm</span>
          </div>
        )}
        {activeStyle === 'Kółka' && (
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Kółka:</span>
            <span className="font-mono-num font-semibold text-slate-900">
              {exactRingsCount} szt.
            </span>
          </div>
        )}
        {activeStyle === 'Szelki' && (
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Szelki:</span>
            <span className="font-mono-num font-semibold text-slate-900">
              {exactSzelkiCount} szt.
            </span>
          </div>
        )}
        {hasKryza && (
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Kryza:</span>
            <span className="font-mono-num font-semibold text-slate-900">{kryza} cm</span>
          </div>
        )}
        <div className="flex items-center justify-between gap-1">
          <span className="text-slate-500 shrink-0">{isShorteningBottom ? 'Zakres:' : 'Pomiar:'}</span>
          <span className="font-semibold text-emerald-800 truncate">{heightMeasureShort}</span>
        </div>
        {!isShortening && form.selectedFabric && (
          <div className="col-span-2 flex items-center justify-between gap-2 pt-0.5 text-slate-500">
            <span className="shrink-0">Tkanina:</span>
            <span className="font-mono-num font-semibold text-slate-800 truncate">
              {form.selectedFabric.referencja}
            </span>
          </div>
        )}
        {isShortening && form.selectedReadyMade && (
          <div className="col-span-2 flex items-center justify-between gap-2 pt-0.5 text-slate-500">
            <span className="shrink-0">Gotowiec:</span>
            <span className="font-mono-num font-semibold text-slate-800 truncate">
              {form.selectedReadyMade.referencja}
              {form.selectedReadyMade.rozmiar ? ` (${form.selectedReadyMade.rozmiar} cm)` : ''}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
