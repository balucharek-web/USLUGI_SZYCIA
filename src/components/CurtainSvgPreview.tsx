import React, { useId } from 'react';
import { Ruler } from 'lucide-react';
import type { CalculatorFormState, CurtainStyle, CurtainType } from '../types/domain';
import { odmianaSztuka } from '../lib/quoteEngine';
import {
  getEyeletGatheredRangeCm,
  getTapeGatheredWidthCm,
  isDualPrintCurtainConfig,
  parseReadyMadeDimensions,
  usesBottomHemField,
} from '../lib/tailorChecks';

export { getEyeletGatheredRangeCm, getTapeGatheredWidthCm };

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
  viewMode?: 'flat' | 'gathered';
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
  viewMode = 'flat',
}: CurtainSvgPreviewProps) {
  const uniqueId = useId().replace(/:/g, '');
  const arrowId = `dimArrow-${uniqueId}`;
  const arrowAccentId = `dimArrowAccent-${uniqueId}`;
  const arrowCutId = `dimArrowCut-${uniqueId}`;
  const hatchId = `cutHatch-${uniqueId}`;

  const szerokosc = Number(form.szerokosc) || 0;
  const wysokosc = Number(form.wysokosc) || 0;
  const showBottomHem = usesBottomHemField(type, style, form.tryb);
  const obszycie = showBottomHem ? Number(form.obszycie) || 0 : 0;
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
  const tapeSize = form.selectedTasmaMarszczaca?.rozmiar || '5';
  const tapeRatio = Number(form.selectedTasmaMarszczaca?.marszczenie) || 2;

  const activeStyle: CurtainStyle | null = isShorteningBottom ? null : style;
  const isDualPrintCurtain = isDualPrintCurtainConfig(type, activeStyle, form.tryb);
  const isGatheredView = isDualPrintCurtain && viewMode === 'gathered';
  const gatheredRange = isDualPrintCurtain ? getEyeletGatheredRangeCm(szerokosc) : null;
  const tapeGatheredCm =
    isDualPrintCurtain && activeStyle === 'Taśma'
      ? getTapeGatheredWidthCm(szerokosc, tapeRatio)
      : 0;
  const hasKryza = activeStyle === 'Taśma' && form.zawieszenie === 'dol' && kryzaNum > 0;
  const kryzaPx = hasKryza ? Math.min(15, Math.max(11, Math.round(kryzaNum * 4.5))) : 0;
  const loopHeightPx =
    activeStyle === 'Szelki'
      ? isShorteningTop
        ? Math.min(26, Math.max(19, Math.round((wysokoscSzelki || 10) * 2.2)))
        : Math.min(40, Math.max(24, Math.round((wysokoscSzelki || 10) * 3.0)))
      : 0;

  // === DYNAMIC PROPORTIONAL GEOMETRY (viewBox 0 0 480 400) ===
  // Reflects actual curtain proportions (narrow tall vs square vs wide short)
  // while preserving guaranteed room for all internal labels and side callouts.
  const stageCenterX = 232;
  const minFabricW = 178;
  const maxFabricW = 276;
  const stageBottomMaxY = 324;

  // Top-shortening separated cut-off zone (clearly ABOVE the new hardware so nothing overlaps!)
  const topCutY = 35;
  const topCutH = isShorteningTop ? 36 : 0;
  const topCutLineY = topCutY + topCutH; // 71
  const topCutGap = isShorteningTop ? 16 : 0;

  // Compute top hardware overhead height (from top of rod/hardware to top of fabric)
  let topHardwareOverhead = 22;
  if (isShorteningBottom) {
    topHardwareOverhead = 14;
  } else if (activeStyle === 'Kółka') {
    topHardwareOverhead = 4;
  } else if (activeStyle === 'Tunel') {
    topHardwareOverhead = 4;
  } else if (activeStyle === 'Szelki') {
    topHardwareOverhead = loopHeightPx + 6;
  } else if (activeStyle === 'Żabki') {
    topHardwareOverhead = 24;
  } else if (activeStyle === 'Taśma') {
    topHardwareOverhead = hasKryza ? 22 : 22;
  }

  const stageTopY = isShorteningTop ? topCutLineY + topCutGap : 48;
  const maxCurtainBoxH = stageBottomMaxY - (stageTopY + topHardwareOverhead);
  const minCurtainBoxH = isShorteningTop ? 124 : isShorteningBottom ? 156 : 126;

  // Map real aspect ratio (width / height) into readable proportional frame
  const realAspect = szerokosc / Math.max(1, wysokosc);
  const clampedAspect = Math.min(2.15, Math.max(0.58, realAspect));

  let fabricW: number;
  let totalPanelH: number;
  if (clampedAspect >= maxFabricW / maxCurtainBoxH) {
    fabricW = maxFabricW;
    totalPanelH = Math.max(minCurtainBoxH, Math.min(maxCurtainBoxH, Math.round(fabricW / clampedAspect)));
  } else {
    totalPanelH = maxCurtainBoxH;
    fabricW = Math.max(minFabricW, Math.min(maxFabricW, Math.round(totalPanelH * clampedAspect)));
  }

  // Gently center shorter curtains vertically within the stage so wide-short shapes feel balanced
  const extraVertSpace = Math.max(0, maxCurtainBoxH - totalPanelH);
  const verticalShift = Math.round(extraVertSpace * (isShorteningTop ? 0.25 : 0.38));

  const fabricX = Math.round(stageCenterX - fabricW / 2);
  const fabricTopBaseY = stageTopY + topHardwareOverhead + verticalShift;
  const fullBottomY = fabricTopBaseY + totalPanelH;

  let rodY = fabricTopBaseY - 16;
  let fabricY = fabricTopBaseY;
  let tasmaHookY = fabricTopBaseY;

  if (isShorteningBottom) {
    fabricY = fabricTopBaseY;
    rodY = fabricY - 12;
  } else if (activeStyle === 'Kółka') {
    fabricY = fabricTopBaseY;
    rodY = fabricY + 18;
  } else if (activeStyle === 'Tunel') {
    fabricY = fabricTopBaseY;
    rodY = fabricY + 16;
  } else if (activeStyle === 'Szelki') {
    fabricY = fabricTopBaseY;
    rodY = fabricY - loopHeightPx;
  } else if (activeStyle === 'Żabki') {
    fabricY = fabricTopBaseY;
    rodY = fabricY - 22;
  } else if (activeStyle === 'Taśma') {
    if (hasKryza) {
      fabricY = fabricTopBaseY;
      tasmaHookY = fabricY + kryzaPx;
      rodY = fabricY - 16;
    } else {
      fabricY = fabricTopBaseY;
      tasmaHookY = fabricY;
      rodY = fabricY - 20;
    }
  }

  // Bottom cut-off strip geometry for Skracanie od dołu
  const bottomCutOffH = isShorteningBottom
    ? removedCm && originalHeightCm
      ? Math.round(totalPanelH * Math.min(0.46, Math.max(0.26, removedCm / originalHeightCm)))
      : Math.round(totalPanelH * 0.31)
    : 0;
  const keptBottomY = isShorteningBottom ? fullBottomY - bottomCutOffH : fullBottomY;
  const fabricH = keptBottomY - fabricY;

  const isFlatCleanRod = isDualPrintCurtain;
  const rodStartX = isFlatCleanRod ? Math.max(72, fabricX - 22) : Math.max(58, fabricX - 28);
  const rodEndX = Math.min(394, fabricX + fabricW + 22);

  // Left height dimension column dynamically tracks fabricX (clear of rod end cap for Kółka & Żabki)
  const dimArrowX = isFlatCleanRod ? Math.max(46, rodStartX - 18) : Math.max(46, fabricX - 28);
  const dimTickStartX = dimArrowX - 6;
  const dimLabelX = Math.max(24, dimArrowX - 16);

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
      dimTopY = rodY - 4;
      heightMeasureLabel = 'od góry drążka / karnisza';
      heightMeasureShort = 'od góry drążka';
    } else {
      dimTopY = tasmaHookY;
      heightMeasureLabel = hasKryza
        ? `od dołu żabki / haczyka (+ kryza ${kryza} cm)`
        : 'od dołu żabki / haczyka';
      heightMeasureShort = hasKryza ? `od żabki (+kryza ${kryza})` : 'od dołu żabki';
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
      ? 9.5
      : Math.min(9.5, Math.max(3.4, ((fabricW - ringPadding * 2) / (exactRingsCount - 1)) * 0.35));
  const ringStrokeW = ringRadius >= 8 ? 2.6 : ringRadius >= 5.5 ? 2.1 : 1.5;
  const ringCenters = Array.from({ length: exactRingsCount }, (_, i) => {
    if (exactRingsCount === 1) return fabricX + fabricW / 2;
    const firstX = fabricX + ringPadding + ringRadius;
    const lastX = fabricX + fabricW - ringPadding - ringRadius;
    return firstX + (i * (lastX - firstX)) / (exactRingsCount - 1);
  });
  // Exact visual top outer edge of the eyelet ring (so arrow marks top of ring, not ring center)
  const ringTopEdgeY = rodY - ringRadius;
  // Slightly lifted rod position inside the ring hole so the curtain visibly hangs from the rod
  const flatRodInnerY = rodY - Math.max(1.5, ringRadius * 0.35);

  if (activeStyle === 'Kółka') {
    if (form.pomiarKolka === 'drazek') {
      dimTopY = ringTopEdgeY;
      heightMeasureLabel = 'od górnej krawędzi kółka';
      heightMeasureShort = 'od górnej krawędzi kółka';
    } else {
      dimTopY = fabricY;
      heightMeasureLabel = 'od góry zasłony (całkowita wysokość)';
      heightMeasureShort = 'od góry zasłony';
    }
  }

  // Dynamic sizing for EXACT count of Szelki (never clamped)
  const loopPadding = 11;
  const loopWidth =
    exactSzelkiCount <= 1
      ? 17
      : Math.min(17, Math.max(4.8, ((fabricW - loopPadding * 2) / (exactSzelkiCount - 1)) * 0.44));
  const loopLeftPositions = Array.from({ length: exactSzelkiCount }, (_, i) => {
    if (exactSzelkiCount === 1) return fabricX + fabricW / 2 - loopWidth / 2;
    const firstX = fabricX + loopPadding;
    const lastX = fabricX + fabricW - loopPadding - loopWidth;
    return firstX + (i * (lastX - firstX)) / (exactSzelkiCount - 1);
  });

  // Clip x-positions for Żabki and Taśma
  const clipPositions = Array.from({ length: clipsCount }, (_, i) => {
    const firstX = fabricX + 16;
    const lastX = fabricX + fabricW - 16;
    return firstX + (i * (lastX - firstX)) / Math.max(1, clipsCount - 1);
  });

  // Natural fold x-positions aligned with hanging points
  const foldPositions = (() => {
    if (activeStyle === 'Kółka' && ringCenters.length >= 2 && ringCenters.length <= 12) {
      return ringCenters;
    }
    if (activeStyle === 'Szelki' && loopLeftPositions.length >= 2 && loopLeftPositions.length <= 12) {
      return loopLeftPositions.map((lx) => lx + loopWidth / 2);
    }
    if ((activeStyle === 'Taśma' || activeStyle === 'Żabki') && clipPositions.length >= 2) {
      return clipPositions;
    }
    const count = Math.max(4, Math.min(8, Math.round(fabricW / 34)));
    return Array.from({ length: count }, (_, i) => fabricX + ((i + 1) * fabricW) / (count + 1));
  })();

  // === COMPLETE COLOR & 100% MONOCHROME PALETTE ===
  const frameStroke = monochrome ? '#171717' : '#e2e8f0';
  const fabricFill = monochrome ? '#ffffff' : type === 'Firany' ? '#f8fafc' : '#ecfdf5';
  const fabricStroke = monochrome ? '#111111' : type === 'Firany' ? '#475569' : '#0f766e';
  const foldStroke = monochrome ? '#d4d4d4' : type === 'Firany' ? '#cbd5e1' : '#a7f3d0';
  const sideHemStroke = monochrome ? '#a3a3a3' : '#94a3b8';
  const accentColor = monochrome ? '#000000' : '#047857';
  const targetTextColor = monochrome ? '#000000' : isShortening ? '#065f46' : '#0f172a';
  const cutColor = monochrome ? '#000000' : '#dc2626';
  const cutSoftStroke = monochrome ? '#404040' : '#fca5a5';
  const cutBracketStroke = monochrome ? '#525252' : '#f87171';
  const cutTextColor = monochrome ? '#000000' : '#b91c1c';
  const detailAccent = monochrome ? '#111111' : '#0f766e';
  const mutedText = monochrome ? '#404040' : '#64748b';
  const rodMainColor = monochrome ? '#171717' : '#475569';
  const rodHighlight = monochrome ? '#737373' : '#94a3b8';
  const rodEndColor = monochrome ? '#000000' : '#334155';
  const tasmaFill = monochrome ? '#f3f4f6' : '#fef3c7';
  const tasmaStroke = monochrome ? '#171717' : '#b45309';
  const tasmaText = monochrome ? '#000000' : '#92400e';
  const tunnelFill = monochrome ? '#f3f4f6' : '#e0f2fe';
  const tunnelStroke = monochrome ? '#171717' : '#0369a1';
  const tunnelText = monochrome ? '#000000' : '#0369a1';
  const kryzaFill = monochrome ? '#e5e5e5' : '#ccfbf1';
  const neutralBadgeFill = monochrome ? '#f5f5f5' : '#f1f5f9';
  const neutralBadgeStroke = monochrome ? '#525252' : '#94a3b8';
  const neutralBadgeText = monochrome ? '#171717' : '#475569';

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
      ? `SKRACANIE OD DOŁU · ODCINAMY −${removedCm} cm`
      : `SKRACANIE GOTOWCA OD DOŁU · ${type.toUpperCase()}`;
  } else if (isShorteningTop) {
    topHeaderText = `SKRACANIE OD GÓRY${removedCm ? ` (−${removedCm} cm)` : ''} · ${styleHeaderText}`;
  }

  // Gathering ticks count on Taśma band
  const tasmaTicksCount = Math.max(10, Math.round(fabricW / 12));

  const svgNode = (
    <svg
      ref={svgRef}
      viewBox="0 0 480 400"
      preserveAspectRatio="xMidYMid meet"
      fontFamily="Liberation Sans, Arial, Helvetica, sans-serif"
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
          refX="10"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill={monochrome ? '#000000' : '#0f172a'} />
        </marker>
        <marker
          id={arrowAccentId}
          viewBox="0 0 10 10"
          refX="10"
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
          refX="10"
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
        stroke={isFlatCleanRod && monochrome ? '#d4d4d4' : frameStroke}
        strokeWidth="1"
      />

      {/* Top Specification Header + Multi-piece Quantity Badge (zero overlap) */}
      <text
        x={ilosc > 1 ? 16 : 240}
        y="24"
        textAnchor={ilosc > 1 ? 'start' : 'middle'}
        fontSize={ilosc > 1 || isShorteningTop ? '10' : '11'}
        fill={monochrome ? '#000000' : '#0f172a'}
        fontWeight="700"
      >
        {topHeaderText}
      </text>

      {ilosc > 1 && (
        <g>
          <rect
            x="388"
            y="11"
            width="78"
            height="19"
            rx="4"
            fill={monochrome ? '#171717' : '#0f172a'}
          />
          <text
            x="427"
            y="23.5"
            textAnchor="middle"
            fontSize="9.5"
            fontWeight="700"
            fill="#ffffff"
          >
            KOMPLET × {ilosc}
          </text>
        </g>
      )}

      {/* === SHORTENING FROM TOP: Cleanly separated cut-off waste strip ABOVE the new hardware === */}
      {isShorteningTop && (
        <g>
          {/* Hatched top waste strip */}
          <rect
            x={fabricX}
            y={topCutY}
            width={fabricW}
            height={topCutH}
            fill={`url(#${hatchId})`}
            stroke={cutColor}
            strokeWidth="1.3"
            strokeDasharray="5 4"
          />

          {/* Centered label inside top cut-off strip */}
          <rect
            x={fabricX + 14}
            y={topCutY + 7}
            width={fabricW - 28}
            height={22}
            rx="4"
            fill="#ffffff"
            fillOpacity="0.96"
            stroke={cutSoftStroke}
            strokeWidth="1"
          />
          <text
            x={fabricX + fabricW / 2}
            y={topCutY + 21.5}
            textAnchor="middle"
            fontSize="9.2"
            fill={cutTextColor}
            fontWeight="700"
          >
            {removedCm ? `ODCINAMY OD GÓRY: −${removedCm} cm` : 'ODCINANY FRAGMENT (OD GÓRY)'}
          </text>

          {/* Bold dashed scissors cut line directly under waste strip */}
          <line
            x1={fabricX - 16}
            y1={topCutLineY}
            x2={fabricX + fabricW + 14}
            y2={topCutLineY}
            stroke={cutColor}
            strokeWidth="2.2"
            strokeDasharray="7 4"
          />
          <ScissorsCutMark x={fabricX + fabricW + 14} y={topCutLineY} color={cutColor} />

          {/* Subtle alignment guides bridging gap down to new top edge */}
          <line
            x1={fabricX}
            y1={topCutLineY + 2}
            x2={fabricX}
            y2={Math.min(rodY, fabricY) - 4}
            stroke={cutBracketStroke}
            strokeWidth="0.9"
            strokeDasharray="2 2"
          />
          <line
            x1={fabricX + fabricW}
            y1={topCutLineY + 2}
            x2={fabricX + fabricW}
            y2={Math.min(rodY, fabricY) - 4}
            stroke={cutBracketStroke}
            strokeWidth="0.9"
            strokeDasharray="2 2"
          />

          {/* Right-side bracket showing exact cut-off height (topCutY -> topCutLineY) */}
          <line
            x1={fabricX + fabricW + 4}
            y1={topCutY}
            x2={fabricX + fabricW + 44}
            y2={topCutY}
            stroke={cutBracketStroke}
            strokeWidth="0.9"
            strokeDasharray="2 2"
          />
          <line
            x1={fabricX + fabricW + 25}
            y1={topCutLineY}
            x2={fabricX + fabricW + 44}
            y2={topCutLineY}
            stroke={cutBracketStroke}
            strokeWidth="0.9"
            strokeDasharray="2 2"
          />
          <line
            x1={fabricX + fabricW + 38}
            y1={topCutY}
            x2={fabricX + fabricW + 38}
            y2={topCutLineY}
            stroke={cutColor}
            strokeWidth="1.4"
            markerStart={`url(#${arrowCutId})`}
            markerEnd={`url(#${arrowCutId})`}
          />
          <text
            x={fabricX + fabricW + 45}
            y={topCutY + topCutH / 2 + (originalHeightCm ? -1 : 3.5)}
            textAnchor="start"
            fontSize="9.2"
            fill={cutColor}
            fontWeight="700"
          >
            {removedCm ? `−${removedCm} cm` : 'ODCIĘCIE'}
          </text>
          {originalHeightCm && (
            <text
              x={fabricX + fabricW + 45}
              y={topCutY + topCutH / 2 + 10}
              textAnchor="start"
              fontSize="8"
              fill={mutedText}
              fontWeight="600"
            >
              oryg. {originalHeightCm}
            </text>
          )}
        </g>
      )}

      {/* === BACK LAYER: KARNISZ === */}
      {isFlatCleanRod ? (
        <g>
          <rect
            x={rodStartX}
            y={(activeStyle === 'Kółka' ? flatRodInnerY : rodY) - 1.9}
            width={rodEndX - rodStartX}
            height="3.8"
            rx="1.5"
            fill={rodMainColor}
          />
          <line
            x1={rodStartX + 3}
            y1={(activeStyle === 'Kółka' ? flatRodInnerY : rodY) - 0.8}
            x2={rodEndX - 3}
            y2={(activeStyle === 'Kółka' ? flatRodInnerY : rodY) - 0.8}
            stroke={rodHighlight}
            strokeWidth="0.9"
          />
          <rect
            x={rodStartX - 4}
            y={(activeStyle === 'Kółka' ? flatRodInnerY : rodY) - 4.4}
            width="4.5"
            height="8.8"
            rx="1.4"
            fill={rodEndColor}
          />
          <rect
            x={rodEndX - 0.5}
            y={(activeStyle === 'Kółka' ? flatRodInnerY : rodY) - 4.4}
            width="4.5"
            height="8.8"
            rx="1.4"
            fill={rodEndColor}
          />
        </g>
      ) : (
        <g>
          <line
            x1={rodStartX}
            y1={activeStyle === 'Kółka' ? flatRodInnerY : rodY}
            x2={rodEndX}
            y2={activeStyle === 'Kółka' ? flatRodInnerY : rodY}
            stroke={rodMainColor}
            strokeWidth="5"
            strokeLinecap="round"
          />
          <line
            x1={rodStartX + 4}
            y1={(activeStyle === 'Kółka' ? flatRodInnerY : rodY) - 1.1}
            x2={rodEndX - 4}
            y2={(activeStyle === 'Kółka' ? flatRodInnerY : rodY) - 1.1}
            stroke={rodHighlight}
            strokeWidth="1.1"
            strokeLinecap="round"
          />
          <circle cx={rodStartX} cy={activeStyle === 'Kółka' ? flatRodInnerY : rodY} r="5" fill={rodEndColor} />
          <circle cx={rodEndX} cy={activeStyle === 'Kółka' ? flatRodInnerY : rodY} r="5" fill={rodEndColor} />
        </g>
      )}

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
                strokeWidth="1.5"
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
          {wysokoscSzelki > 0 && (
            <g>
              <line
                x1={fabricX + fabricW + 4}
                y1={rodY - 4}
                x2={fabricX + fabricW + 22}
                y2={rodY - 4}
                stroke={mutedText}
                strokeWidth="0.9"
                strokeDasharray="2 2"
              />
              <line
                x1={fabricX + fabricW + 4}
                y1={fabricY}
                x2={fabricX + fabricW + 22}
                y2={fabricY}
                stroke={mutedText}
                strokeWidth="0.9"
                strokeDasharray="2 2"
              />
              <line
                x1={fabricX + fabricW + 16}
                y1={rodY - 4}
                x2={fabricX + fabricW + 16}
                y2={fabricY}
                stroke={detailAccent}
                strokeWidth="1.1"
                markerStart={`url(#${arrowId})`}
                markerEnd={`url(#${arrowId})`}
              />
              <text
                x={fabricX + fabricW + 24}
                y={(rodY - 4 + fabricY) / 2 + 3}
                textAnchor="start"
                fontSize="9"
                fill={detailAccent}
                fontWeight="700"
              >
                szelka {wysokoscSzelki} cm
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
                r="4.6"
                fill="#ffffff"
                fillOpacity="0.9"
                stroke={rodEndColor}
                strokeWidth="1.5"
              />
              <line
                x1={cx}
                y1={rodY + 4.6}
                x2={cx}
                y2={tasmaHookY}
                stroke={rodMainColor}
                strokeWidth="1.2"
              />
              <circle cx={cx} cy={tasmaHookY} r="2" fill={rodMainColor} />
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

      {/* Side hem stitching indicators (regular custom sewing only) */}
      {!isShortening && fabricH > 50 && (
        <g>
          <line
            x1={fabricX + 7}
            y1={fabricY + 3}
            x2={fabricX + 7}
            y2={keptBottomY - 3}
            stroke={sideHemStroke}
            strokeWidth="0.85"
            strokeDasharray="3 3"
          />
          <line
            x1={fabricX + fabricW - 7}
            y1={fabricY + 3}
            x2={fabricX + fabricW - 7}
            y2={keptBottomY - 3}
            stroke={sideHemStroke}
            strokeWidth="0.85"
            strokeDasharray="3 3"
          />
        </g>
      )}

      {/* Soft natural vertical drape folds aligned with hanging hardware */}
      {foldPositions.map((fx, i) => {
        const foldStartY = fabricY + (activeStyle === 'Kółka' ? 38 : activeStyle === 'Tunel' ? 34 : 28);
        const foldEndY = keptBottomY - (isShorteningTop ? 28 : showBottomHem && obszycie > 0 ? 26 : showBottomHem && type === 'Firany' ? 22 : 10);
        if (foldEndY <= foldStartY + 14) return null;
        if (fx <= fabricX + 12 || fx >= fabricX + fabricW - 12) return null;
        return (
          <g key={i}>
            <line
              x1={fx}
              y1={foldStartY}
              x2={fx}
              y2={foldEndY}
              stroke={foldStroke}
              strokeWidth="1.2"
            />
            <line
              x1={fx + 2.5}
              y1={foldStartY + 6}
              x2={fx + 2.5}
              y2={foldEndY - 4}
              stroke={foldStroke}
              strokeWidth="0.7"
              strokeOpacity="0.55"
            />
          </g>
        );
      })}

      {/* === KÓŁKA: Stiffening band + EXACT count of eyelets with rod visible inside === */}
      {activeStyle === 'Kółka' && (
        <g>
          <rect
            x={fabricX}
            y={fabricY}
            width={fabricW}
            height={34}
            fill={monochrome ? '#f3f4f6' : '#e2e8f0'}
            fillOpacity="0.65"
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
                stroke={rodEndColor}
                strokeWidth={ringStrokeW}
              />
              <line
                x1={cx - ringRadius + 1.5}
                y1={flatRodInnerY}
                x2={cx + ringRadius - 1.5}
                y2={flatRodInnerY}
                stroke={rodMainColor}
                strokeWidth={Math.min(4.2, ringRadius * 0.48)}
              />
              <circle
                cx={cx}
                cy={rodY}
                r={Math.max(1.8, ringRadius - 2.5)}
                fill="none"
                stroke={rodHighlight}
                strokeWidth="0.9"
              />
            </g>
          ))}
          {form.pomiarKolka === 'drazek' && (
            <g>
              {/* Clean horizontal guide line indicating top-of-ring measurement origin */}
              <line
                x1={fabricX + fabricW + 2}
                y1={ringTopEdgeY}
                x2={rodEndX + 14}
                y2={ringTopEdgeY}
                stroke={detailAccent}
                strokeWidth="1.2"
                strokeDasharray="2 2"
              />
              <circle cx={rodEndX + 14} cy={ringTopEdgeY} r="2.2" fill={detailAccent} />
              <text
                x={rodEndX + 19}
                y={ringTopEdgeY + 2.5}
                textAnchor="start"
                fontSize="8.2"
                fill={detailAccent}
                fontWeight="700"
              >
                od kółka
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
                height={Math.max(9, tasmaHookY - fabricY - 1)}
                fill={kryzaFill}
                fillOpacity="0.75"
              />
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
                fontSize="9"
                fill={detailAccent}
                fontWeight="700"
              >
                Kryza {kryza} cm
              </text>
            </g>
          )}
          <rect
            x={fabricX}
            y={tasmaHookY}
            width={fabricW}
            height={25}
            fill={tasmaFill}
            stroke={tasmaStroke}
            strokeWidth="1.2"
            strokeDasharray="5 3"
          />
          {/* Subtle vertical gathering pleat ticks along the tape */}
          {Array.from({ length: tasmaTicksCount }).map((_, idx) => {
            const tx = fabricX + 6 + (idx * (fabricW - 12)) / Math.max(1, tasmaTicksCount - 1);
            return (
              <line
                key={idx}
                x1={tx}
                y1={tasmaHookY + 2}
                x2={tx}
                y2={tasmaHookY + 23}
                stroke={tasmaStroke}
                strokeWidth="0.6"
                strokeOpacity="0.22"
              />
            );
          })}
          <rect
            x={fabricX + Math.max(10, fabricW * 0.14)}
            y={tasmaHookY + 5}
            width={fabricW - Math.max(20, fabricW * 0.28)}
            height={15}
            rx="3"
            fill={tasmaFill}
            fillOpacity="0.92"
          />
          <text
            x={fabricX + fabricW / 2}
            y={tasmaHookY + 16}
            textAnchor="middle"
            fontSize="9.5"
            fill={tasmaText}
            fontWeight="700"
          >
            TAŚMA {tapeSize} cm (1:{tapeRatio})
          </text>
        </g>
      )}

      {/* === ŻABKI: Top hem line === */}
      {activeStyle === 'Żabki' && obszycieGora > 0 && (
        <g>
          <line
            x1={fabricX}
            y1={fabricY + 21}
            x2={fabricX + fabricW}
            y2={fabricY + 21}
            stroke={fabricStroke}
            strokeWidth="1.2"
            strokeDasharray="5 3"
          />
          <text
            x={fabricX + fabricW / 2}
            y={fabricY + 14}
            textAnchor="middle"
            fontSize="9.5"
            fill={monochrome ? '#000000' : '#334155'}
            fontWeight="700"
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
            height={30}
            fill={tunnelFill}
            fillOpacity="0.8"
            stroke={tunnelStroke}
            strokeWidth="1.2"
            strokeDasharray="5 3"
          />
          <line
            x1={fabricX + 4}
            y1={rodY}
            x2={fabricX + fabricW - 4}
            y2={rodY}
            stroke={rodMainColor}
            strokeWidth="3.8"
            strokeDasharray="8 5"
            strokeOpacity="0.4"
          />
          <text
            x={fabricX + fabricW / 2}
            y={fabricY + 19}
            textAnchor="middle"
            fontSize="10"
            fill={tunnelText}
            stroke={tunnelFill}
            strokeWidth="5"
            strokeLinejoin="round"
            paintOrder="stroke"
            fontWeight="700"
          >
            TUNEL{wysokoscTunelu > 0 ? `: ${wysokoscTunelu} cm` : ''}
          </text>
        </g>
      )}

      {/* === SHORTENING FROM TOP: Bottom unchanged badge === */}
      {isShorteningTop && (
        <g>
          <rect
            x={fabricX + 14}
            y={fullBottomY - 23}
            width={fabricW - 28}
            height={17}
            rx="4"
            fill={neutralBadgeFill}
            stroke={neutralBadgeStroke}
            strokeWidth="0.9"
          />
          <text
            x={fabricX + fabricW / 2}
            y={fullBottomY - 11.5}
            textAnchor="middle"
            fontSize="8.8"
            fill={neutralBadgeText}
            fontWeight="700"
          >
            DÓŁ GOTOWCA (BEZ ZMIAN)
          </text>
        </g>
      )}

      {/* === ŻABKI: Rings + alligator clips rendered crisply on top of fabric edge === */}
      {activeStyle === 'Żabki' && (
        <g>
          {clipPositions.map((cx, i) => (
            <g key={i}>
              <circle
                cx={cx}
                cy={rodY}
                r="5"
                fill="#ffffff"
                fillOpacity="0.9"
                stroke={rodEndColor}
                strokeWidth="1.6"
              />
              <line
                x1={cx}
                y1={rodY + 5}
                x2={cx}
                y2={fabricY - 8}
                stroke={rodMainColor}
                strokeWidth="1.3"
              />
              <path
                d={`M ${cx - 3.8} ${fabricY - 8} L ${cx + 3.8} ${fabricY - 8} L ${cx + 2.3} ${fabricY + 3} L ${cx - 2.3} ${fabricY + 3} Z`}
                fill={rodMainColor}
                stroke={rodEndColor}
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
            height={21}
            fill={neutralBadgeFill}
            fillOpacity="0.92"
          />
          <text
            x={fabricX + fabricW / 2}
            y={fabricY + 14.5}
            textAnchor="middle"
            fontSize="8.8"
            fill={neutralBadgeText}
            fontWeight="700"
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
            x={fabricX + 12}
            y={keptBottomY + bottomCutOffH / 2 - 11}
            width={fabricW - 24}
            height={22}
            rx="4"
            fill="#ffffff"
            fillOpacity="0.96"
            stroke={cutSoftStroke}
            strokeWidth="1"
          />
          <text
            x={fabricX + fabricW / 2}
            y={keptBottomY + bottomCutOffH / 2 + 3.2}
            textAnchor="middle"
            fontSize="9.2"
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
            strokeWidth="2.3"
            strokeDasharray="7 4"
          />
          <ScissorsCutMark x={fabricX + fabricW + 14} y={keptBottomY} color={cutColor} />

          {/* Right-side bracket showing cut-off height */}
          <line
            x1={fabricX + fabricW + 25}
            y1={keptBottomY}
            x2={fabricX + fabricW + 44}
            y2={keptBottomY}
            stroke={cutBracketStroke}
            strokeWidth="0.9"
            strokeDasharray="2 2"
          />
          <line
            x1={fabricX + fabricW + 4}
            y1={fullBottomY}
            x2={fabricX + fabricW + 44}
            y2={fullBottomY}
            stroke={cutBracketStroke}
            strokeWidth="0.9"
            strokeDasharray="2 2"
          />
          <line
            x1={fabricX + fabricW + 38}
            y1={keptBottomY}
            x2={fabricX + fabricW + 38}
            y2={fullBottomY}
            stroke={cutColor}
            strokeWidth="1.4"
            markerStart={`url(#${arrowCutId})`}
            markerEnd={`url(#${arrowCutId})`}
          />
          <text
            x={fabricX + fabricW + 45}
            y={keptBottomY + bottomCutOffH / 2 + (originalHeightCm ? -1 : 3.5)}
            textAnchor="start"
            fontSize="9.2"
            fill={cutColor}
            fontWeight="700"
          >
            {removedCm ? `−${removedCm} cm` : 'ODCIĘCIE'}
          </text>
          {originalHeightCm && (
            <text
              x={fabricX + fabricW + 45}
              y={keptBottomY + bottomCutOffH / 2 + 10}
              textAnchor="start"
              fontSize="8"
              fill={mutedText}
              fontWeight="600"
            >
              oryg. {originalHeightCm}
            </text>
          )}
        </g>
      )}

      {/* === BOTTOM HEM (Zasłony & Firany · Kółka) === */}
      {showBottomHem && obszycie > 0 && (
        <g>
          <line
            x1={fabricX}
            y1={fullBottomY - 21}
            x2={fabricX + fabricW}
            y2={fullBottomY - 21}
            stroke={fabricStroke}
            strokeWidth="1.2"
            strokeDasharray="6 3"
          />
          <text
            x={fabricX + fabricW / 2}
            y={fullBottomY - 7}
            textAnchor="middle"
            fontSize="9.5"
            fill={monochrome ? '#000000' : '#334155'}
            fontWeight="700"
          >
            OBSZYCIE DOLNE: {obszycie} cm
          </text>
        </g>
      )}
      {showBottomHem && type === 'Firany' && obszycie === 0 && (
        <g>
          <line
            x1={fabricX}
            y1={fullBottomY - 19}
            x2={fabricX + fabricW}
            y2={fullBottomY - 19}
            stroke={fabricStroke}
            strokeWidth="0.9"
            strokeDasharray="2 3"
          />
          <text
            x={fabricX + fabricW / 2}
            y={fullBottomY - 6}
            textAnchor="middle"
            fontSize="8.8"
            fill={monochrome ? '#000000' : '#475569'}
            fontWeight="700"
          >
            DÓŁ: OŁOWIANKA (0 cm)
          </text>
        </g>
      )}

      {/* === DIMENSION: KEPT TARGET HEIGHT (Left, spans ONLY the kept curtain height) === */}
      <g>
        <line
          x1={dimTickStartX}
          y1={dimTopY}
          x2={fabricX}
          y2={dimTopY}
          stroke={accentColor}
          strokeWidth="1"
          strokeDasharray="3 3"
        />
        <line
          x1={dimTickStartX}
          y1={keptBottomY}
          x2={fabricX}
          y2={keptBottomY}
          stroke={accentColor}
          strokeWidth="1"
          strokeDasharray="3 3"
        />
        <line
          x1={dimArrowX}
          y1={dimTopY}
          x2={dimArrowX}
          y2={keptBottomY}
          stroke={accentColor}
          strokeWidth="1.7"
          markerStart={`url(#${arrowAccentId})`}
          markerEnd={`url(#${arrowAccentId})`}
        />
        <text
          x={dimLabelX}
          y={(dimTopY + keptBottomY) / 2}
          textAnchor="middle"
          fontSize="10.8"
          fontWeight="700"
          fill={targetTextColor}
          transform={`rotate(-90 ${dimLabelX} ${(dimTopY + keptBottomY) / 2})`}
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
          y2={fullBottomY + 25}
          stroke={mutedText}
          strokeWidth="1"
          strokeDasharray="2 2"
        />
        <line
          x1={fabricX + fabricW}
          y1={fullBottomY + 2}
          x2={fabricX + fabricW}
          y2={fullBottomY + 25}
          stroke={mutedText}
          strokeWidth="1"
          strokeDasharray="2 2"
        />
        <line
          x1={fabricX}
          y1={fullBottomY + 19}
          x2={fabricX + fabricW}
          y2={fullBottomY + 19}
          stroke={monochrome ? '#000000' : '#0f172a'}
          strokeWidth="1.5"
          markerStart={`url(#${arrowId})`}
          markerEnd={`url(#${arrowId})`}
        />
        <text
          x={fabricX + fabricW / 2}
          y={fullBottomY + 35}
          textAnchor="middle"
          fontSize={isDualPrintCurtain ? '10.2' : '11'}
          fontWeight="700"
          fill={monochrome ? '#000000' : '#0f172a'}
        >
          {isDualPrintCurtain && isGatheredView && activeStyle === 'Taśma' && tapeGatheredCm > 0
            ? `SZEROKOŚĆ PO ZMARSZCZENIU: ok. ${tapeGatheredCm} cm`
            : isDualPrintCurtain && isGatheredView && gatheredRange
              ? `SZEROKOŚĆ PO ZMARSZCZENIU: ok. ${gatheredRange.minCm}–${gatheredRange.maxCm} cm`
              : isDualPrintCurtain
                ? `SZEROKOŚĆ (NA PŁASKO): ${szerokosc} cm`
                : `SZEROKOŚĆ: ${szerokosc} cm`}
          {activeStyle === 'Taśma' ? ` (taśma 1:${tapeRatio})` : ''}
        </text>
      </g>

      {/* Measurement reference note at bottom of frame */}
      <text
        x="240"
        y="386"
        textAnchor="middle"
        fontSize={isDualPrintCurtain ? '9.1' : '9.8'}
        fill={accentColor}
        fontWeight="700"
      >
        {isDualPrintCurtain && isGatheredView && activeStyle === 'Taśma' && tapeGatheredCm > 0
          ? `Wymiar gotowy po zmarszczeniu (1:${tapeRatio}) · z ${szerokosc} cm na płasko · ${heightMeasureShort}`
          : isDualPrintCurtain && isGatheredView && gatheredRange
            ? `Wymiar gotowy po zmarszczeniu (1:1,5 – 1:2) · z ${szerokosc} cm na płasko · ${heightMeasureShort}`
            : isDualPrintCurtain && activeStyle === 'Taśma' && tapeGatheredCm > 0
              ? `Po zmarszczeniu: ok. ${tapeGatheredCm} cm (1:${tapeRatio}) · ${heightMeasureShort}`
              : isDualPrintCurtain && gatheredRange
                ? `Po zmarszczeniu: ok. ${gatheredRange.minCm}–${gatheredRange.maxCm} cm (1:1,5 – 1:2) · ${heightMeasureShort}`
                : isShorteningBottom && originalHeightCm && removedCm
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
          <span className="text-slate-500">
            {isDualPrintCurtain ? 'Szer. (na płasko):' : 'Szerokość:'}
          </span>
          <span className="font-mono-num font-semibold text-slate-900">{szerokosc} cm</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-500">{isShortening ? 'Docelowo:' : 'Wysokość:'}</span>
          <span className="font-mono-num font-semibold text-slate-900">
            {wysokosc} cm
          </span>
        </div>
        {isDualPrintCurtain && activeStyle === 'Taśma' && tapeGatheredCm > 0 ? (
          <div className="col-span-2 flex items-center justify-between gap-2 py-1 px-2 rounded-md bg-emerald-50/70 border border-emerald-200/80 text-emerald-900">
            <span className="font-medium">Po zmarszczeniu (1:{tapeRatio}):</span>
            <span className="font-mono-num font-bold whitespace-nowrap">
              ok. {tapeGatheredCm} cm
            </span>
          </div>
        ) : (
          isDualPrintCurtain &&
          gatheredRange && (
            <div className="col-span-2 flex items-center justify-between gap-2 py-1 px-2 rounded-md bg-emerald-50/70 border border-emerald-200/80 text-emerald-900">
              <span className="font-medium">Po zmarszczeniu (1:1,5 – 1:2):</span>
              <span className="font-mono-num font-bold whitespace-nowrap">
                ok. {gatheredRange.minCm}–{gatheredRange.maxCm} cm
              </span>
            </div>
          )
        )}
        {isShortening && removedCm && (
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Odcinamy:</span>
            <span className="font-mono-num font-semibold text-rose-700">
              −{removedCm} cm
            </span>
          </div>
        )}
        {showBottomHem && obszycie > 0 && (
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Obszycie dół:</span>
            <span className="font-mono-num font-semibold text-slate-900">{obszycie} cm</span>
          </div>
        )}
        {showBottomHem && type === 'Firany' && obszycie === 0 && (
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Dół:</span>
            <span className="font-medium text-slate-800">ołowianka (0 cm)</span>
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
