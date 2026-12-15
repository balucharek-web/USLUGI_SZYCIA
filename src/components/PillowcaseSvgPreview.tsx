import React from 'react';
import type { PillowcaseFabricLayout, ZipperSide } from '../lib/pillowcaseQuote';

interface PillowcaseSvgPreviewProps {
  widthCm: number;
  heightCm: number;
  quantity: number;
  zipperSide: ZipperSide;
  layout?: PillowcaseFabricLayout | null;
  svgRef?: React.RefObject<SVGSVGElement | null>;
}

/**
 * High-contrast technical SVG schematic for Poszewka na suwak.
 * Displays finished dimensions, 2 cm seam allowance border, zipper placement + pull tab,
 * and fabric cutting layout note. Monochrome-friendly for crisp A4 & PDF printing.
 */
export function PillowcaseSvgPreview({
  widthCm,
  heightCm,
  quantity,
  zipperSide,
  layout,
  svgRef,
}: PillowcaseSvgPreviewProps) {
  const safeW = Math.max(10, Math.round(widthCm || 40));
  const safeH = Math.max(10, Math.round(heightCm || 40));
  const qty = Math.max(1, Math.round(quantity || 1));

  // Proportional pillowcase rectangle fitted nicely inside viewBox 480x350
  const maxBoxW = 228;
  const maxBoxH = 166;
  const ratio = Math.min(2.2, Math.max(0.45, safeW / safeH));

  let rectW = maxBoxW;
  let rectH = rectW / ratio;
  if (rectH > maxBoxH) {
    rectH = maxBoxH;
    rectW = rectH * ratio;
  }

  const cx = 250;
  const cy = 178;
  const x = Math.round(cx - rectW / 2);
  const y = Math.round(cy - rectH / 2);
  const w = Math.round(rectW);
  const h = Math.round(rectH);
  const inset = 10;

  // Zipper teeth coordinates
  const isBottomZipper = zipperSide === 'dol';
  const zipX1 = isBottomZipper ? x + inset + 6 : x + w - inset;
  const zipY1 = isBottomZipper ? y + h - inset : y + inset + 6;
  const zipX2 = isBottomZipper ? x + w - inset - 6 : x + w - inset;
  const zipY2 = isBottomZipper ? y + h - inset : y + h - inset - 6;

  // Zipper pull icon position (near right or bottom end)
  const pullX = isBottomZipper ? zipX2 - 14 : zipX2;
  const pullY = isBottomZipper ? zipY2 : zipY2 - 14;

  const zipperLabel = isBottomZipper
    ? 'SUWAK KRYTY — DOLNA KRAWĘDŹ'
    : 'SUWAK KRYTY — BOCZNA KRAWĘDŹ';

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 480 350"
      className="w-full h-auto max-h-[320px] select-none"
      role="img"
      aria-label={`Schemat techniczny poszewki na suwak ${safeW} na ${safeH} cm`}
    >
      <defs>
        <marker
          id="pillow-arrow-start"
          markerWidth="8"
          markerHeight="8"
          refX="2"
          refY="4"
          orient="auto"
        >
          <path d="M7,1 L1,4 L7,7" fill="none" stroke="#0f766e" strokeWidth="1.4" />
        </marker>
        <marker
          id="pillow-arrow-end"
          markerWidth="8"
          markerHeight="8"
          refX="6"
          refY="4"
          orient="auto"
        >
          <path d="M1,1 L7,4 L1,7" fill="none" stroke="#0f766e" strokeWidth="1.4" />
        </marker>
      </defs>

      {/* Clean background */}
      <rect x="0" y="0" width="480" height="350" fill="#ffffff" />

      {/* Title */}
      <text
        x="240"
        y="24"
        textAnchor="middle"
        fill="#0f172a"
        fontSize="12"
        fontWeight="700"
        letterSpacing="0.8"
      >
        POSZEWKA NA SUWAK ({qty} {qty === 1 ? 'SZT.' : 'SZT.'})
      </text>
      <text
        x="240"
        y="40"
        textAnchor="middle"
        fill="#475569"
        fontSize="10"
        fontWeight="600"
      >
        {zipperLabel}
      </text>

      {/* Subtle pillow depth shadow */}
      <rect
        x={x + 5}
        y={y + 5}
        width={w}
        height={h}
        rx="6"
        fill="#f1f5f9"
        stroke="none"
      />

      {/* Outer pillowcase silhouette (finished contour) */}
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx="5"
        fill="#f8fafc"
        stroke="#0f172a"
        strokeWidth="2"
      />

      {/* Inner dashed stitch line (seam allowance guide) */}
      <rect
        x={x + inset}
        y={y + inset}
        width={w - inset * 2}
        height={h - inset * 2}
        rx="2"
        fill="none"
        stroke="#64748b"
        strokeWidth="1.1"
        strokeDasharray="4 3"
      />

      {/* Subtle diagonal textile weave lines */}
      <line
        x1={x + inset + 12}
        y1={y + inset + 12}
        x2={x + inset + 32}
        y2={y + inset + 12}
        stroke="#cbd5e1"
        strokeWidth="1"
      />
      <line
        x1={x + inset + 12}
        y1={y + inset + 18}
        x2={x + inset + 26}
        y2={y + inset + 18}
        stroke="#cbd5e1"
        strokeWidth="1"
      />

      {/* Center dimension label inside cushion */}
      <text
        x={x + w / 2}
        y={y + h / 2 - 4}
        textAnchor="middle"
        fill="#0f172a"
        fontSize="15"
        fontWeight="700"
      >
        {safeW} × {safeH} cm
      </text>
      <text
        x={x + w / 2}
        y={y + h / 2 + 13}
        textAnchor="middle"
        fill="#64748b"
        fontSize="9.5"
      >
        rozmiar gotowy (+2 cm szew/str.)
      </text>

      {/* Zipper line (high-contrast emerald/dark dashed teeth + pull tab) */}
      <line
        x1={zipX1}
        y1={zipY1}
        x2={zipX2}
        y2={zipY2}
        stroke="#047857"
        strokeWidth="3"
        strokeDasharray="3 2.5"
      />
      {/* Zipper slider / pull tab */}
      {isBottomZipper ? (
        <g transform={`translate(${pullX}, ${pullY})`}>
          <rect x="-5" y="-4" width="10" height="8" rx="1.5" fill="#047857" />
          <path d="M5,0 L14,4 L14,-4 Z" fill="#047857" opacity="0.85" />
        </g>
      ) : (
        <g transform={`translate(${pullX}, ${pullY})`}>
          <rect x="-4" y="-5" width="8" height="10" rx="1.5" fill="#047857" />
          <path d="M0,5 L4,14 L-4,14 Z" fill="#047857" opacity="0.85" />
        </g>
      )}

      {/* Zipper annotation callout */}
      {isBottomZipper ? (
        <g>
          <text
            x={x + w / 2}
            y={y + h + 18}
            textAnchor="middle"
            fill="#047857"
            fontSize="10"
            fontWeight="700"
          >
            ▲ SUWAK ({safeW} cm)
          </text>
        </g>
      ) : (
        <g>
          <text
            x={x + w + 14}
            y={y + h / 2 + 3}
            textAnchor="start"
            fill="#047857"
            fontSize="10"
            fontWeight="700"
          >
            ◄ SUWAK
          </text>
          <text
            x={x + w + 14}
            y={y + h / 2 + 16}
            textAnchor="start"
            fill="#047857"
            fontSize="9.5"
          >
            ({safeH} cm)
          </text>
        </g>
      )}

      {/* Top Width Dimension Line */}
      <line
        x1={x}
        y1={y - 16}
        x2={x + w}
        y2={y - 16}
        stroke="#0f766e"
        strokeWidth="1.4"
        markerStart="url(#pillow-arrow-start)"
        markerEnd="url(#pillow-arrow-end)"
      />
      <line x1={x} y1={y - 22} x2={x} y2={y - 4} stroke="#94a3b8" strokeWidth="0.9" strokeDasharray="2 2" />
      <line x1={x + w} y1={y - 22} x2={x + w} y2={y - 4} stroke="#94a3b8" strokeWidth="0.9" strokeDasharray="2 2" />
      <text
        x={x + w / 2}
        y={y - 23}
        textAnchor="middle"
        fill="#0f172a"
        fontSize="11"
        fontWeight="700"
      >
        SZEROKOŚĆ: {safeW} cm
      </text>

      {/* Left Height Dimension Line */}
      <line
        x1={x - 20}
        y1={y}
        x2={x - 20}
        y2={y + h}
        stroke="#0f766e"
        strokeWidth="1.4"
        markerStart="url(#pillow-arrow-start)"
        markerEnd="url(#pillow-arrow-end)"
      />
      <line x1={x - 26} y1={y} x2={x - 4} y2={y} stroke="#94a3b8" strokeWidth="0.9" strokeDasharray="2 2" />
      <line x1={x - 26} y1={y + h} x2={x - 4} y2={y + h} stroke="#94a3b8" strokeWidth="0.9" strokeDasharray="2 2" />
      <text
        x={x - 32}
        y={y + h / 2}
        textAnchor="middle"
        fill="#0f172a"
        fontSize="11"
        fontWeight="700"
        transform={`rotate(-90, ${x - 32}, ${y + h / 2})`}
      >
        WYSOKOŚĆ: {safeH} cm
      </text>

      {/* Bottom Fabric Cutting Technical Footer */}
      <rect x="24" y="298" width="432" height="38" rx="6" fill="#f8fafc" stroke="#e2e8f0" strokeWidth="1" />
      <text x="240" y="314" textAnchor="middle" fill="#334155" fontSize="10" fontWeight="700">
        {layout
          ? `Rozkrój: ${layout.totalPanels} elementy (${layout.cutWidthCm}×${layout.cutHeightCm} cm z szwami) · Belka ${layout.boltWidthCm} cm`
          : `Rozkrój: ${qty * 2} elementy (przód + tył) z zapasem +2 cm na każdą krawędź`}
      </text>
      <text x="240" y="328" textAnchor="middle" fill="#64748b" fontSize="9.5">
        {layout
          ? `Układ: ${layout.panelsPerRow} elem. w szerokości × ${layout.rowsNeeded} ${
              layout.rowsNeeded === 1 ? 'pas' : layout.rowsNeeded < 5 ? 'pasy' : 'pasów'
            } → tkanina ${layout.billedMeters.toFixed(2).replace('.', ',')} mb`
          : 'Zapas szwów wliczony automatycznie w wycenę tkaniny'}
      </text>
    </svg>
  );
}
