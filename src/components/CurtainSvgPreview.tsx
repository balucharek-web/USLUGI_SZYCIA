import React, { useId } from 'react';
import { Ruler } from 'lucide-react';
import type { CalculatorFormState, CurtainStyle, CurtainType } from '../types/domain';
import { odmianaSztuka } from '../lib/quoteEngine';
import { EYELET_ROD_OFFSET_CM, parseReadyMadeDimensions } from '../lib/tailorChecks';

interface CurtainSvgPreviewProps {
  svgRef?: React.RefObject<SVGSVGElement | null>;
  type: CurtainType | null;
  style: CurtainStyle | null;
  form: CalculatorFormState;
  ringsCount?: number;
  szelkiCount?: number;
  bare?: boolean;
  visible?: boolean;
  monochrome?: boolean;
}

function ScissorsCutMark({ x, y, color = '#dc2626' }: { x: number; y: number; color?: string }) {
  return (
    <g transform={`translate(${x}, ${y})`}>
      <circle cx="0" cy="0" r="10.5" fill="#ffffff" stroke={color} strokeWidth="1.5" />
      <line x1="-6" y1="-2.5" x2="2.5" y2="2" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
      <line x1="-6" y1="2.5" x2="2.5" y2="-2" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="4.3" cy="-3.2" r="2.2" fill="none" stroke={color} strokeWidth="1.4" />
      <circle cx="4.3" cy="3.2" r="2.2" fill="none" stroke={color} strokeWidth="1.4" />
    </g>
  );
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
  monochrome = false,
}: CurtainSvgPreviewProps) {
  const uniqueId = useId().replace(/:/g, '');
  const arrowId = `dimArrow-${uniqueId}`;
  const arrowAccentId = `dimArrowAccent-${uniqueId}`;
  const arrowCutId = `dimArrowCut-${uniqueId}`;
  const hatchId = `cutHatch-${uniqueId}`;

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

  const readyMadeDims = isShortening
    ? parseReadyMadeDimensions(form.selectedReadyMade)
    : { widthCm: null, heightCm: null };
  const originalHeightCm = readyMadeDims.heightCm;
  const removedCm =
    originalHeightCm && wysokosc > 0 && originalHeightCm > wysokosc
      ? Math.round((originalHeightCm - wysokosc) * 10) / 10
      : null;

  const hasPreviewData = Boolean(
    visible && type && (style || isShorteningBottom) && szerokosc > 0 && wysokosc > 0
  );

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

  // Exact calculated counts matching quoteEngine.ts (no artificial clamping)
  const exactRingsCount = Math.max(0, Math.ceil(ringsCount || 0));
  const exactSzelkiCount = Math.max(0, Math.ceil(szelkiCount || 0));
  const clipsCount = Math.max(4, Math.min(12, Math.round(szerokosc / 22)));

  // Geometry layout (viewBox 0 0 480 400)
  const fabricX = 100;
  const fabricW = 280;
  const fullBottomY = 326;

  const activeStyle: CurtainStyle | null = isShorteningBottom ? null : style;
  const styleMountsAboveFabric =
    activeStyle === 'Żabki' || activeStyle === 'Taśma' || activeStyle === 'Szelki';

  const hasKryza = activeStyle === 'Taśma' && form.zawieszenie === 'dol' && kryzaNum > 0;
  const kryzaPx = hasKryza ? Math.min(18, Math.max(12, Math.round(kryzaNum * 5))) : 0;
  const loopHeightPx =
    activeStyle === 'Szelki'
      ? isShorteningTop
        ? Math.min(28, Math.max(20, Math.round((wysokoscSzelki || 10) * 2.4)))
        : Math.min(44, Math.max(26, Math.round((wysokoscSzelki || 10) * 3.2)))
      : 0;

  // Unified continuous-curtain geometry for Skracanie od góry:
  // The hatched cut-off strip sits directly flush on top of fabricY (no detached floating gap!).
  const topCutY = 34;
  const topCutMinH =
    activeStyle === 'Szelki' ? 92 : styleMountsAboveFabric ? 84 : 56;
  const topCutMaxH = 120;
  const topTotalSpan = fullBottomY - topCutY;
  const topCutH = isShorteningTop
    ? removedCm && originalHeightCm
      ? Math.round(
          Math.min(topCutMaxH, Math.max(topCutMinH, topTotalSpan * (removedCm / originalHeightCm)))
        )
      : Math.max(topCutMinH, 74)
    : 0;
  const topCutBottomY = topCutY + topCutH;

  let rodY = 60;
  let fabricY = 78;
  let tasmaHookY = 78;

  if (isShorteningBottom) {
    rodY = 54;
    fabricY = 68;
  } else if (isShorteningTop) {
    fabricY = topCutBottomY;
    if (activeStyle === 'Kółka') {
      rodY = fabricY + 18;
    } else if (activeStyle === 'Tunel') {
      rodY = fabricY + 16;
    } else if (activeStyle === 'Szelki') {
      rodY = fabricY - loopHeightPx;
    } else if (activeStyle === 'Żabki') {
      rodY = fabricY - 24;
    } else if (activeStyle === 'Taśma') {
      tasmaHookY = hasKryza ? fabricY + kryzaPx : fabricY;
      rodY = fabricY - 22;
    }
  } else if (activeStyle === 'Kółka') {
    fabricY = 66;
    rodY = fabricY + 18;
  } else if (activeStyle === 'Szelki') {
    rodY = 64;
    fabricY = rodY + loopHeightPx;
  } else if (activeStyle === 'Tunel') {
    fabricY = 70;
    rodY = fabricY + 16;
  } else if (activeStyle === 'Żabki') {
    rodY = 58;
    fabricY = 80;
  } else if (activeStyle === 'Taśma') {
    rodY = 58;
    tasmaHookY = 78;
    fabricY = hasKryza ? Math.max(60, tasmaHookY - kryzaPx) : tasmaHookY;
  }

  // Bottom cut-off strip geometry for Skracanie od dołu
  const totalOriginalH = fullBottomY - fabricY;
  const bottomCutOffH = isShorteningBottom
    ? removedCm && originalHeightCm
      ? Math.round(totalOriginalH * Math.min(0.54, Math.max(0.26, removedCm / originalHeightCm)))
      : 76
    : 0;
  const keptBottomY = isShorteningBottom ? fullBottomY - bottomCutOffH : fullBottomY;

  const fabricH = keptBottomY - fabricY;
  const rodStartX = 64;
  const rodEndX = isShorteningTop ? 408 : 416;

  // Exact height measurement origin (dimTopY) & label matching user's selection
  let dimTopY = fabricY;
  let heightMeasureLabel = 'od góry tkaniny';
  let heightMeasureShort = 'od góry tkaniny';

  if (isShorteningBottom) {
    dimTopY = fabricY;
    heightMeasureLabel =
      originalHeightCm && removedCm
        ? `gotowiec ${originalHeightCm} cm → docelowo ${wysokosc} cm (odcinamy ${removedCm} cm od dołu)`
        : 'wysokość docelowa po skróceniu od dołu';
    heightMeasureShort = 'skracanie od dołu';
  } else if (activeStyle === 'Szelki') {
    if (form.zawieszenie === 'gora') {
      dimTopY = rodY - 4;
      heightMeasureLabel = 'od góry szelki / drążka (z szelkami)';
      heightMeasureShort = 'od góry szelki';
    } else {
      dimTopY = fabricY;
      heightMeasureLabel = 'od dołu szelki (sama tkanina)';
      heightMeasureShort = 'od dołu szelki';
    }
  } else if (activeStyle === 'Taśma') {
    if (form.zawieszenie === 'gora') {
      dimTopY = rodY - 3;
      heightMeasureLabel = 'od góry drążka / karnisza';
      heightMeasureShort = 'od góry karnisza';
    } else {
      dimTopY = tasmaHookY;
      heightMeasureLabel = hasKryza
        ? `od dołu żabki / haczyka (+ kryza ${kryza} cm)`
        : 'od dołu żabki / haczyka';
      heightMeasureShort = 'od dołu żabki';
    }
  } else if (activeStyle === 'Kółka') {
    if (form.pomiarKolka === 'drazek') {
      dimTopY = rodY - 3;
      heightMeasureLabel = `od góry drążka (+${EYELET_ROD_OFFSET_CM} cm nad rurką · całk. ${wysokosc + EYELET_ROD_OFFSET_CM} cm)`;
      heightMeasureShort = `od drążka (+${EYELET_ROD_OFFSET_CM} cm)`;
    } else {
      dimTopY = fabricY;
      heightMeasureLabel = 'od góry zasłony (ponad kółkami)';
      heightMeasureShort = 'od góry (kółka)';
    }
  } else if (activeStyle === 'Żabki') {
    dimTopY = fabricY;
    heightMeasureLabel = 'od dołu żabki (góra tkaniny)';
    heightMeasureShort = 'od dołu żabki';
  } else if (activeStyle === 'Tunel') {
    dimTopY = fabricY;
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

  const fabricFill = monochrome ? '#ffffff' : type === 'Firany' ? '#f8fafc' : '#ecfdf5';
  const fabricStroke = monochrome ? '#171717' : type === 'Firany' ? '#64748b' : '#0f766e';
  const accentColor = monochrome ? '#000000' : '#047857';
  const cutColor = monochrome ? '#000000' : '#dc2626';
  const cutSoftStroke = monochrome ? '#525252' : '#fca5a5';
  const cutBracketStroke = monochrome ? '#525252' : '#f87171';
  const cutTextColor = monochrome ? '#000000' : '#b91c1c';
  const detailAccent = monochrome ? '#171717' : '#0f766e';

  // Top title callout above the diagram
  let styleHeaderText = '';
  if (activeStyle === 'Kółka') {
    styleHeaderText = `KÓŁKA: ${exactRingsCount} szt. · TAŚMA ${form.selectedTasmaKolka?.rozmiar || '10'} cm`;
  } else if (activeStyle === 'Szelki') {
    const szDims =
      szerokoscSzelki > 0 || wysokoscSzelki > 0
        ? ` · ${szerokoscSzelki || '?'}×${wysokoscSzelki || '?'} cm`
        : '';
    styleHeaderText = `SZELKI: ${exactSzelkiCount} szt.${szDims}`;
  } else if (activeStyle === 'Taśma') {
    const tapeSize = form.selectedTasmaMarszczaca?.rozmiar || '5';
    const tapeRatio = form.selectedTasmaMarszczaca?.marszczenie || 2;
    styleHeaderText = `TAŚMA ${tapeSize} cm (1:${tapeRatio})${hasKryza ? ` · KRYZA ${kryza} cm` : ''}`;
  } else if (activeStyle === 'Żabki') {
    styleHeaderText =
      obszycieGora > 0 ? `ŻABKI · OBSZYCIE GÓRNE: ${obszycieGora} cm` : 'ZAWIESZENIE NA ŻABKACH';
  } else if (activeStyle === 'Tunel') {
    styleHeaderText = wysokoscTunelu > 0 ? `TUNEL NA KARNISZ: ${wysokoscTunelu} cm` : 'TUNEL NA KARNISZ';
  }

  let topHeaderText = styleHeaderText;
  if (isShorteningBottom) {
    topHeaderText = removedCm
      ? `SKRACANIE GOTOWCA OD DOŁU · ODCINAMY −${removedCm} cm`
      : `SKRACANIE GOTOWCA OD DOŁU · ${type.toUpperCase()}`;
  } else if (isShorteningTop) {
    topHeaderText = `SKRACANIE OD GÓRY${removedCm ? ` (−${removedCm} cm)` : ''} · ${styleHeaderText}`;
  }

  // Position of the "ODCINAMY OD GÓRY" badge inside the top cut-off zone:
  // For styles with hardware mounted above fabricY, keep badge in the clear upper half above the rod.
  const topCutBadgeY = styleMountsAboveFabric
    ? topCutY + 8
    : topCutY + Math.max(8, (topCutH - 22) / 2);

  // Smart non-overlapping "KARNISZ" label placement
  const karniszLabelX = isShorteningTop && styleMountsAboveFabric ? rodStartX : rodEndX + 4;
  const karniszLabelAnchor = isShorteningTop && styleMountsAboveFabric ? 'start' : 'end';
  const karniszLabelY = isShorteningTop
    ? styleMountsAboveFabric
      ? rodY - 10
      : rodY + 15
    : rodY - 9;

  const svgNode = (
    <svg
      ref={svgRef}
      viewBox="0 0 480 400"
      preserveAspectRatio="xMidYMid meet"
      className={
        bare
          ? 'w-full h-full max-w-full max-h-full select-none'
          : 'w-full h-auto max-w-[540px] lg:w-full lg:h-full lg:max-w-full lg:max-h-full select-none'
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
        <marker
          id={arrowCutId}
          viewBox="0 0 10 10"
          refX="5"
          refY="5"
          markerWidth="5.5"
          markerHeight="5.5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill={cutColor} />
        </marker>
        <pattern
          id={hatchId}
          width="8"
          height="8"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width="8" height="8" fill={monochrome ? '#f5f5f5' : '#fef2f2'} />
          <line x1="0" y1="0" x2="0" y2="8" stroke={monochrome ? '#9ca3af' : '#fca5a5'} strokeWidth="2.5" />
        </pattern>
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
        y={isShorteningTop ? 23 : 28}
        textAnchor="middle"
        fontSize={isShorteningTop ? '10.2' : '11'}
        fill="#0f172a"
        fontWeight="700"
      >
        {topHeaderText}
      </text>

      {/* === SHORTENING FROM TOP: Hatched cut-off strip flush with top of kept curtain === */}
      {isShorteningTop && (
        <g>
          <rect
            x={fabricX}
            y={topCutY}
            width={fabricW}
            height={topCutH}
            fill={`url(#${hatchId})`}
            fillOpacity={styleMountsAboveFabric ? '0.82' : '1'}
            stroke={cutColor}
            strokeWidth="1.4"
            strokeDasharray="5 4"
          />
          <rect
            x={fabricX + 34}
            y={topCutBadgeY}
            width={fabricW - 68}
            height={22}
            rx="5"
            fill="#ffffff"
            fillOpacity="0.96"
            stroke={cutSoftStroke}
            strokeWidth="1.1"
          />
          <text
            x="240"
            y={topCutBadgeY + 14.5}
            textAnchor="middle"
            fontSize="9.5"
            fill={cutTextColor}
            fontWeight="700"
          >
            {removedCm ? `ODCINAMY OD GÓRY: −${removedCm} cm` : 'ODCINANY FRAGMENT (OD GÓRY)'}
          </text>
        </g>
      )}

      {/* === BACK LAYER: KARNISZ === */}
      <g>
        <line
          x1={rodStartX}
          y1={rodY}
          x2={rodEndX}
          y2={rodY}
          stroke="#475569"
          strokeWidth="5.5"
          strokeLinecap="round"
        />
        <line
          x1={rodStartX + 4}
          y1={rodY - 1.2}
          x2={rodEndX - 4}
          y2={rodY - 1.2}
          stroke="#94a3b8"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <circle cx={rodStartX} cy={rodY} r="5.5" fill="#334155" />
        <circle cx={rodEndX} cy={rodY} r="5.5" fill="#334155" />
        <text
          x={karniszLabelX}
          y={karniszLabelY}
          textAnchor={karniszLabelAnchor}
          fontSize="8.2"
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
          {wysokoscSzelki > 0 && !isShorteningTop && (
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

      {/* === TAŚMA: Rings + hooks hanging from karnisz (behind kryza if present) === */}
      {activeStyle === 'Taśma' && (
        <g>
          {clipPositions.map((cx, i) => (
            <g key={i}>
              <circle
                cx={cx}
                cy={rodY}
                r="5"
                fill="#ffffff"
                fillOpacity="0.85"
                stroke="#334155"
                strokeWidth="1.6"
              />
              <line
                x1={cx}
                y1={rodY + 5}
                x2={cx}
                y2={tasmaHookY}
                stroke="#475569"
                strokeWidth="1.3"
              />
              <circle cx={cx} cy={tasmaHookY} r="2.2" fill="#475569" />
            </g>
          ))}
        </g>
      )}

      {/* === MAIN KEPT CURTAIN PANEL === */}
      <rect
        x={fabricX}
        y={fabricY}
        width={fabricW}
        height={fabricH}
        fill={fabricFill}
        stroke={fabricStroke}
        strokeWidth="2"
      />

      {/* Subtle vertical drape folds inside kept panel */}
      {Array.from({ length: 7 }).map((_, i) => {
        const x = fabricX + ((i + 1) * fabricW) / 8;
        const foldStartY = fabricY + 30;
        const foldEndY = keptBottomY - 14;
        if (foldEndY <= foldStartY + 10) return null;
        return (
          <line
            key={i}
            x1={x}
            y1={foldStartY}
            x2={x}
            y2={foldEndY}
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
              <circle
                cx={cx}
                cy={rodY}
                r={ringRadius}
                fill="#ffffff"
                stroke="#334155"
                strokeWidth={ringStrokeW}
              />
              <line
                x1={cx - ringRadius + 1.5}
                y1={rodY}
                x2={cx + ringRadius - 1.5}
                y2={rodY}
                stroke="#475569"
                strokeWidth={Math.min(4.5, ringRadius * 0.55)}
              />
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
          {form.pomiarKolka === 'drazek' && !isShorteningTop && (
            <g>
              <line
                x1={fabricX + fabricW + 4}
                y1={fabricY}
                x2={fabricX + fabricW + 22}
                y2={fabricY}
                stroke={detailAccent}
                strokeWidth="0.9"
                strokeDasharray="2 2"
              />
              <line
                x1={fabricX + fabricW + 4}
                y1={rodY - 3}
                x2={fabricX + fabricW + 22}
                y2={rodY - 3}
                stroke={detailAccent}
                strokeWidth="0.9"
                strokeDasharray="2 2"
              />
              <text
                x={fabricX + fabricW + 24}
                y={(fabricY + rodY - 3) / 2 + 3}
                textAnchor="start"
                fontSize="9.5"
                fill={detailAccent}
                fontWeight="700"
              >
                +{EYELET_ROD_OFFSET_CM} cm
              </text>
            </g>
          )}
        </g>
      )}

      {/* === TAŚMA MARSZCZĄCA + KRYZA === */}
      {activeStyle === 'Taśma' && (
        <g>
          {hasKryza && (
            <g>
              <rect
                x={fabricX + 1}
                y={fabricY + 1}
                width={fabricW - 2}
                height={Math.max(10, tasmaHookY - fabricY - 1)}
                fill={monochrome ? '#e5e5e5' : '#ccfbf1'}
                fillOpacity="0.65"
              />
              {!isShorteningTop && (
                <>
                  <line
                    x1={fabricX + fabricW + 4}
                    y1={fabricY}
                    x2={fabricX + fabricW + 22}
                    y2={fabricY}
                    stroke={detailAccent}
                    strokeWidth="0.9"
                    strokeDasharray="2 2"
                  />
                  <line
                    x1={fabricX + fabricW + 4}
                    y1={tasmaHookY}
                    x2={fabricX + fabricW + 22}
                    y2={tasmaHookY}
                    stroke={detailAccent}
                    strokeWidth="0.9"
                    strokeDasharray="2 2"
                  />
                  <text
                    x={fabricX + fabricW + 24}
                    y={(fabricY + tasmaHookY) / 2 + 3}
                    textAnchor="start"
                    fontSize="9.5"
                    fill={detailAccent}
                    fontWeight="700"
                  >
                    Kryza {kryza} cm
                  </text>
                </>
              )}
            </g>
          )}
          <rect
            x={fabricX}
            y={tasmaHookY}
            width={fabricW}
            height={26}
            fill="#fef3c7"
            stroke="#b45309"
            strokeWidth="1.2"
            strokeDasharray="5 3"
          />
          <text
            x="240"
            y={tasmaHookY + 17}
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

      {/* === SHORTENING FROM TOP: Red dashed scissors cut line on NEW top edge + right cut-off bracket === */}
      {isShorteningTop && (
        <g>
          <line
            x1={fabricX - 16}
            y1={topCutBottomY}
            x2={fabricX + fabricW + 14}
            y2={topCutBottomY}
            stroke={cutColor}
            strokeWidth="2.3"
            strokeDasharray="7 4"
          />
          <ScissorsCutMark x={fabricX + fabricW + 14} y={topCutBottomY} color={cutColor} />

          {/* Right-side bracket showing cut-off height (topCutY -> topCutBottomY) */}
          <line
            x1={fabricX + fabricW + 4}
            y1={topCutY}
            x2={fabricX + fabricW + 46}
            y2={topCutY}
            stroke={cutBracketStroke}
            strokeWidth="0.9"
            strokeDasharray="2 2"
          />
          <line
            x1={fabricX + fabricW + 25}
            y1={topCutBottomY}
            x2={fabricX + fabricW + 46}
            y2={topCutBottomY}
            stroke={cutBracketStroke}
            strokeWidth="0.9"
            strokeDasharray="2 2"
          />
          <line
            x1={fabricX + fabricW + 40}
            y1={topCutY + 3}
            x2={fabricX + fabricW + 40}
            y2={topCutBottomY - 3}
            stroke={cutColor}
            strokeWidth="1.4"
            markerStart={`url(#${arrowCutId})`}
            markerEnd={`url(#${arrowCutId})`}
          />
          <text
            x={fabricX + fabricW + 47}
            y={topCutY + topCutH / 2 + (originalHeightCm ? -1 : 3.5)}
            textAnchor="start"
            fontSize="9.5"
            fill={cutColor}
            fontWeight="700"
          >
            {removedCm ? `−${removedCm} cm` : 'ODCIĘCIE'}
          </text>
          {originalHeightCm && (
            <text
              x={fabricX + fabricW + 47}
              y={topCutY + topCutH / 2 + 11}
              textAnchor="start"
              fontSize="8.2"
              fill="#64748b"
              fontWeight="600"
            >
              oryg. {originalHeightCm}
            </text>
          )}

          {/* Bottom unchanged badge */}
          <rect
            x={fabricX + 46}
            y={fullBottomY - 24}
            width={fabricW - 92}
            height={18}
            rx="4"
            fill="#f1f5f9"
            stroke="#94a3b8"
            strokeWidth="0.9"
          />
          <text
            x="240"
            y={fullBottomY - 12}
            textAnchor="middle"
            fontSize="9"
            fill="#475569"
            fontWeight="600"
          >
            DÓŁ GOTOWCA (BEZ ZMIAN)
          </text>
        </g>
      )}

      {/* === ŻABKI: Rings + alligator clips rendered crisply on top of cut edge === */}
      {activeStyle === 'Żabki' && (
        <g>
          {clipPositions.map((cx, i) => (
            <g key={i}>
              <circle
                cx={cx}
                cy={rodY}
                r="5.5"
                fill="#ffffff"
                fillOpacity="0.85"
                stroke="#334155"
                strokeWidth="1.8"
              />
              <line
                x1={cx}
                y1={rodY + 5.5}
                x2={cx}
                y2={fabricY - 9}
                stroke="#475569"
                strokeWidth="1.4"
              />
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

      {/* === SHORTENING FROM BOTTOM: Top unchanged strip + hatched cut-off bottom piece + scissors line === */}
      {isShorteningBottom && (
        <g>
          <rect
            x={fabricX + 1}
            y={fabricY + 1}
            width={fabricW - 2}
            height={22}
            fill="#f1f5f9"
            fillOpacity="0.9"
          />
          <text
            x="240"
            y={fabricY + 15}
            textAnchor="middle"
            fontSize="9"
            fill="#475569"
            fontWeight="600"
          >
            GÓRA GOTOWCA (BEZ ZMIAN)
          </text>

          {/* Hatched cut-off bottom piece */}
          <rect
            x={fabricX}
            y={keptBottomY}
            width={fabricW}
            height={bottomCutOffH}
            fill={`url(#${hatchId})`}
            stroke={cutColor}
            strokeWidth="1.4"
            strokeDasharray="5 4"
          />

          {/* Centered badge inside cut-off piece */}
          <rect
            x={fabricX + 32}
            y={keptBottomY + bottomCutOffH / 2 - 12}
            width={fabricW - 64}
            height={24}
            rx="5"
            fill="#ffffff"
            fillOpacity="0.95"
            stroke={cutSoftStroke}
            strokeWidth="1.1"
          />
          <text
            x="240"
            y={keptBottomY + bottomCutOffH / 2 + 3.5}
            textAnchor="middle"
            fontSize="10"
            fill={cutTextColor}
            fontWeight="700"
          >
            {removedCm ? `ODCINAMY OD DOŁU: −${removedCm} cm` : 'ODCINANY FRAGMENT (OD DOŁU)'}
          </text>

          {/* Bold dashed scissors cut line */}
          <line
            x1={fabricX - 16}
            y1={keptBottomY}
            x2={fabricX + fabricW + 14}
            y2={keptBottomY}
            stroke={cutColor}
            strokeWidth="2.4"
            strokeDasharray="7 4"
          />
          <ScissorsCutMark x={fabricX + fabricW + 14} y={keptBottomY} color={cutColor} />

          {/* Right-side bracket showing cut-off height */}
          <line
            x1={fabricX + fabricW + 25}
            y1={keptBottomY}
            x2={fabricX + fabricW + 46}
            y2={keptBottomY}
            stroke={cutBracketStroke}
            strokeWidth="0.9"
            strokeDasharray="2 2"
          />
          <line
            x1={fabricX + fabricW + 4}
            y1={fullBottomY}
            x2={fabricX + fabricW + 46}
            y2={fullBottomY}
            stroke="#f87171"
            strokeWidth="0.9"
            strokeDasharray="2 2"
          />
          <line
            x1={fabricX + fabricW + 40}
            y1={keptBottomY + 3}
            x2={fabricX + fabricW + 40}
            y2={fullBottomY - 3}
            stroke={cutColor}
            strokeWidth="1.4"
            markerStart={`url(#${arrowCutId})`}
            markerEnd={`url(#${arrowCutId})`}
          />
          <text
            x={fabricX + fabricW + 47}
            y={keptBottomY + bottomCutOffH / 2 + (originalHeightCm ? -1 : 3.5)}
            textAnchor="start"
            fontSize="9.5"
            fill={cutColor}
            fontWeight="700"
          >
            {removedCm ? `−${removedCm} cm` : 'ODCIĘCIE'}
          </text>
          {originalHeightCm && (
            <text
              x={fabricX + fabricW + 47}
              y={keptBottomY + bottomCutOffH / 2 + 11}
              textAnchor="start"
              fontSize="8.2"
              fill="#64748b"
              fontWeight="600"
            >
              oryg. {originalHeightCm}
            </text>
          )}
        </g>
      )}

      {/* === BOTTOM HEM (Regular custom sewing for Zasłony only) === */}
      {!isShortening && type === 'Zasłony' && obszycie > 0 && (
        <g>
          <line
            x1={fabricX}
            y1={fullBottomY - 22}
            x2={fabricX + fabricW}
            y2={fullBottomY - 22}
            stroke={fabricStroke}
            strokeWidth="1.2"
            strokeDasharray="6 3"
          />
          <text
            x="240"
            y={fullBottomY - 7}
            textAnchor="middle"
            fontSize="10"
            fill="#334155"
            fontWeight="600"
          >
            OBSZYCIE DOLNE: {obszycie} cm
          </text>
        </g>
      )}

      {/* === DIMENSION: KEPT TARGET HEIGHT (Left, spans ONLY the kept curtain height) === */}
      <g>
        <line
          x1="50"
          y1={dimTopY}
          x2={fabricX}
          y2={dimTopY}
          stroke={accentColor}
          strokeWidth="1"
          strokeDasharray="3 3"
        />
        <line
          x1="50"
          y1={keptBottomY}
          x2={fabricX}
          y2={keptBottomY}
          stroke={accentColor}
          strokeWidth="1"
          strokeDasharray="3 3"
        />
        <line
          x1="56"
          y1={dimTopY + 2}
          x2="56"
          y2={keptBottomY - 2}
          stroke={accentColor}
          strokeWidth="1.7"
          markerStart={`url(#${arrowAccentId})`}
          markerEnd={`url(#${arrowAccentId})`}
        />
        <text
          x="38"
          y={(dimTopY + keptBottomY) / 2}
          textAnchor="middle"
          fontSize="11"
          fontWeight="700"
          fill={isShortening ? '#065f46' : '#0f172a'}
          transform={`rotate(-90 38 ${(dimTopY + keptBottomY) / 2})`}
        >
          {isShortening ? `DOCELOWO: ${wysokosc} cm` : `WYSOKOŚĆ: ${wysokosc} cm`}
        </text>
      </g>

      {/* === DIMENSION: WIDTH (Bottom, with guide ticks) === */}
      <g>
        <line
          x1={fabricX}
          y1={fullBottomY + 2}
          x2={fabricX}
          y2={fullBottomY + 26}
          stroke="#64748b"
          strokeWidth="1"
          strokeDasharray="2 2"
        />
        <line
          x1={fabricX + fabricW}
          y1={fullBottomY + 2}
          x2={fabricX + fabricW}
          y2={fullBottomY + 26}
          stroke="#64748b"
          strokeWidth="1"
          strokeDasharray="2 2"
        />
        <line
          x1={fabricX + 2}
          y1={fullBottomY + 20}
          x2={fabricX + fabricW - 2}
          y2={fullBottomY + 20}
          stroke="#0f172a"
          strokeWidth="1.5"
          markerStart={`url(#${arrowId})`}
          markerEnd={`url(#${arrowId})`}
        />
        <text
          x="240"
          y={fullBottomY + 37}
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
        fontSize="10"
        fill={accentColor}
        fontWeight="600"
      >
        {isShorteningBottom && originalHeightCm && removedCm
          ? heightMeasureLabel
          : `Pomiar wysokości: ${heightMeasureLabel}`}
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
            ? `Skracanie od dołu (${ilosc} ${odmianaSztuka(ilosc)})`
            : isShorteningTop
              ? `Skracanie od góry · ${activeStyle} (${ilosc} ${odmianaSztuka(ilosc)})`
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
          <span className="text-slate-500">{isShortening ? 'Docelowo:' : 'Wysokość:'}</span>
          <span className="font-mono-num font-semibold text-slate-900">
            {wysokosc} cm
            {activeStyle === 'Kółka' && form.pomiarKolka === 'drazek'
              ? ` (całk. ${wysokosc + EYELET_ROD_OFFSET_CM})`
              : ''}
          </span>
        </div>
        {isShortening && removedCm && (
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Odcinamy:</span>
            <span className="font-mono-num font-semibold text-rose-700">
              −{removedCm} cm
            </span>
          </div>
        )}
        {!isShortening && type === 'Zasłony' && obszycie > 0 && (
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
