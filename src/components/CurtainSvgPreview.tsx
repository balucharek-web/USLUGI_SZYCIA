import React from 'react';
import type { CalculatorFormState, CurtainStyle, CurtainType } from '../types/domain';
import { odmianaSztuka } from '../lib/quoteEngine';

interface CurtainSvgPreviewProps {
  svgRef?: React.RefObject<SVGSVGElement | null>;
  type: CurtainType;
  style: CurtainStyle;
  form: CalculatorFormState;
  ringsCount?: number;
  szelkiCount?: number;
}

export function CurtainSvgPreview({
  svgRef,
  type,
  style,
  form,
  ringsCount = 0,
  szelkiCount = 0,
}: CurtainSvgPreviewProps) {
  const szerokosc = Number(form.szerokosc) || 0;
  const wysokosc = Number(form.wysokosc) || 0;
  const obszycie = type === 'Firany' ? 0 : Number(form.obszycie) || 0;
  const obszycieGora = Number(form.obszycieGora) || 0;
  const szerokoscSzelki = Number(form.szerokoscSzelki) || 0;
  const wysokoscSzelki = Number(form.wysokoscSzelki) || 0;
  const wysokoscTunelu = Number(form.wysokoscTunelu) || 0;
  const ilosc = Math.max(1, Math.round(form.iloscZamowienia || 1));
  const kryza = form.kryza?.trim() || '';

  const fabricX = 95;
  const fabricY = style === 'Szelki' ? 88 : 66;
  const fabricW = 290;
  const fabricH = style === 'Szelki' ? 235 : 255;

  const visualRings = Math.min(10, Math.max(4, Math.round(ringsCount || 6)));
  const visualLoops = Math.min(9, Math.max(4, Math.round(szelkiCount || 6)));

  const fabricFill = type === 'Firany' ? '#f8fafc' : '#ecfdf5';
  const fabricStroke = type === 'Firany' ? '#64748b' : '#0f766e';

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-xs p-3.5 flex flex-col lg:h-full lg:min-h-0">
      <div className="w-full flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 shrink-0">
        <span className="text-sm font-semibold text-slate-900 whitespace-nowrap">
          Wizualizacja produktu
        </span>
        <span className="text-xs font-medium text-slate-500 truncate">
          {type} · {style} ({ilosc} {odmianaSztuka(ilosc)})
        </span>
      </div>

      <div className="flex-1 min-h-0 w-full flex items-center justify-center py-2.5">
        <svg
          ref={svgRef}
          viewBox="0 0 480 390"
          preserveAspectRatio="xMidYMid meet"
          className="w-full h-auto max-w-[540px] lg:max-w-none lg:w-full lg:h-full select-none"
          xmlns="http://www.w3.org/2000/svg"
        >
        <defs>
          <marker
            id="dimArrow"
            viewBox="0 0 10 10"
            refX="5"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#334155" />
          </marker>
        </defs>

        {/* Background frame */}
        <rect x="4" y="4" width="472" height="382" rx="8" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1" />

        {/* Rod / Rail */}
        {(style === 'Kółka' || style === 'Szelki' || style === 'Tunel') && (
          <g>
            <line x1="65" y1={style === 'Szelki' ? 54 : 84} x2="415" y2={style === 'Szelki' ? 54 : 84} stroke="#475569" strokeWidth="5" strokeLinecap="round" />
            <circle cx="65" cy={style === 'Szelki' ? 54 : 84} r="5" fill="#334155" />
            <circle cx="415" cy={style === 'Szelki' ? 54 : 84} r="5" fill="#334155" />
          </g>
        )}

        {/* Szelki (loops above curtain) */}
        {style === 'Szelki' && (
          <g>
            {Array.from({ length: visualLoops }).map((_, i) => {
              const step = (fabricW - 36) / Math.max(1, visualLoops - 1);
              const lx = fabricX + 18 + i * step - 8;
              return (
                <rect
                  key={i}
                  x={lx}
                  y={52}
                  width={16}
                  height={38}
                  rx={3}
                  fill={fabricFill}
                  stroke={fabricStroke}
                  strokeWidth="1.8"
                />
              );
            })}
            <text x="240" y="42" textAnchor="middle" fontSize="11" fill="#0f172a" fontWeight="600">
              SZELKI: szer. {szerokoscSzelki} cm × wys. {wysokoscSzelki} cm ({Math.ceil(szelkiCount || 0)} szt.)
            </text>
          </g>
        )}

        {/* Main Curtain Panel */}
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
              y1={fabricY + 18}
              x2={x}
              y2={fabricY + fabricH - 18}
              stroke="#cbd5e1"
              strokeWidth="1"
              strokeDasharray="4 4"
            />
          );
        })}

        {/* Kółka (eyelets + stiffening band) */}
        {style === 'Kółka' && (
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
            {Array.from({ length: visualRings }).map((_, i) => {
              const step = (fabricW - 44) / Math.max(1, visualRings - 1);
              const cx = fabricX + 22 + i * step;
              return (
                <g key={i}>
                  <circle cx={cx} cy={fabricY + 18} r="10" fill="#ffffff" stroke="#334155" strokeWidth="3" />
                  <circle cx={cx} cy={fabricY + 18} r="6.5" fill="none" stroke="#94a3b8" strokeWidth="1" />
                </g>
              );
            })}
            <text x="240" y="48" textAnchor="middle" fontSize="11" fill="#0f172a" fontWeight="600">
              KÓŁKA: {Math.ceil(ringsCount || 0)} szt. · TAŚMA USZTYWNIAJĄCA {form.selectedTasmaKolka?.rozmiar || '10'} cm
            </text>
          </g>
        )}

        {/* Taśma marszcząca */}
        {style === 'Taśma' && (
          <g>
            <rect
              x={fabricX}
              y={fabricY + (form.zawieszenie === 'dol' && kryza ? 14 : 0)}
              width={fabricW}
              height={26}
              fill="#fef3c7"
              stroke="#b45309"
              strokeWidth="1.2"
              strokeDasharray="5 3"
            />
            <text
              x="240"
              y={fabricY + (form.zawieszenie === 'dol' && kryza ? 31 : 17)}
              textAnchor="middle"
              fontSize="10.5"
              fill="#92400e"
              fontWeight="600"
            >
              TAŚMA {form.selectedTasmaMarszczaca?.rozmiar || '5'} cm (1:{form.selectedTasmaMarszczaca?.marszczenie || 2})
            </text>
            {form.zawieszenie === 'dol' && kryza && (
              <text x="240" y="54" textAnchor="middle" fontSize="11" fill="#0f766e" fontWeight="700">
                KRYZA: {kryza} cm
              </text>
            )}
          </g>
        )}

        {/* Żabki */}
        {style === 'Żabki' && (
          <g>
            <line x1={fabricX} y1={fabricY + 20} x2={fabricX + fabricW} y2={fabricY + 20} stroke={fabricStroke} strokeWidth="1.2" strokeDasharray="5 3" />
            {Array.from({ length: 7 }).map((_, i) => {
              const cx = fabricX + 20 + (i * (fabricW - 40)) / 6;
              return (
                <path
                  key={i}
                  d={`M ${cx - 4} ${fabricY - 12} L ${cx + 4} ${fabricY - 12} L ${cx + 2} ${fabricY + 2} L ${cx - 2} ${fabricY + 2} Z`}
                  fill="#475569"
                />
              );
            })}
            <text x="240" y="45" textAnchor="middle" fontSize="11" fill="#0f172a" fontWeight="600">
              OBSZYCIE GÓRNE: {obszycieGora} cm (ŻABKI)
            </text>
          </g>
        )}

        {/* Tunel */}
        {style === 'Tunel' && (
          <g>
            <rect
              x={fabricX}
              y={fabricY}
              width={fabricW}
              height={32}
              fill="#e0f2fe"
              fillOpacity="0.65"
              stroke="#0369a1"
              strokeWidth="1.2"
              strokeDasharray="5 3"
            />
            <text x="240" y={fabricY + 20} textAnchor="middle" fontSize="10.5" fill="#0369a1" fontWeight="600">
              TUNEL: {wysokoscTunelu} cm
            </text>
          </g>
        )}

        {/* Bottom Hem (only Zasłony) */}
        {type === 'Zasłony' && obszycie > 0 && (
          <g>
            <line
              x1={fabricX}
              y1={fabricY + fabricH - 22}
              x2={fabricX + fabricW}
              y2={fabricY + fabricH - 22}
              stroke={fabricStroke}
              strokeWidth="1.2"
              strokeDasharray="6 3"
            />
            <text
              x="240"
              y={fabricY + fabricH - 7}
              textAnchor="middle"
              fontSize="10.5"
              fill="#334155"
              fontWeight="600"
            >
              OBSZYCIE DOLNE: {obszycie} cm
            </text>
          </g>
        )}

        {/* Dimension: Height (left) */}
        <line
          x1="56"
          y1={style === 'Szelki' && form.zawieszenie === 'gora' ? 54 : fabricY}
          x2="56"
          y2={fabricY + fabricH}
          stroke="#334155"
          strokeWidth="1.4"
          markerStart="url(#dimArrow)"
          markerEnd="url(#dimArrow)"
        />
        <text
          x="42"
          y={fabricY + fabricH / 2}
          textAnchor="middle"
          fontSize="12"
          fontWeight="700"
          fill="#0f172a"
          transform={`rotate(-90 42 ${fabricY + fabricH / 2})`}
        >
          WYSOKOŚĆ: {wysokosc} cm
        </text>

        {/* Dimension: Width (bottom) */}
        <line
          x1={fabricX}
          y1={fabricY + fabricH + 22}
          x2={fabricX + fabricW}
          y2={fabricY + fabricH + 22}
          stroke="#334155"
          strokeWidth="1.4"
          markerStart="url(#dimArrow)"
          markerEnd="url(#dimArrow)"
        />
        <text
          x="240"
          y={fabricY + fabricH + 40}
          textAnchor="middle"
          fontSize="12"
          fontWeight="700"
          fill="#0f172a"
        >
          SZEROKOŚĆ: {szerokosc} cm
        </text>

        {/* Suspension note */}
        {(style === 'Szelki' || style === 'Taśma') && (
          <text x="240" y="376" textAnchor="middle" fontSize="10.5" fill="#475569">
            Pomiar wysokości: {form.zawieszenie === 'gora' ? 'od góry drążka / karnisza' : 'od dołu żabki / haczyka'}
          </text>
        )}
      </svg>
      </div>

      {/* Compact key dimensions summary strip */}
      <div className="pt-2.5 border-t border-slate-100 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-slate-600 shrink-0">
        <div className="flex items-center justify-between">
          <span className="text-slate-500">Szerokość:</span>
          <span className="font-mono-num font-semibold text-slate-900">{szerokosc} cm</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-500">Wysokość:</span>
          <span className="font-mono-num font-semibold text-slate-900">{wysokosc} cm</span>
        </div>
        {type === 'Zasłony' && (
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Obszycie dół:</span>
            <span className="font-mono-num font-semibold text-slate-900">{obszycie} cm</span>
          </div>
        )}
        {style === 'Kółka' && (
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Kółka:</span>
            <span className="font-mono-num font-semibold text-slate-900">
              {Math.ceil(ringsCount || 0)} szt.
            </span>
          </div>
        )}
        {style === 'Szelki' && (
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Szelki:</span>
            <span className="font-mono-num font-semibold text-slate-900">
              {Math.ceil(szelkiCount || 0)} szt.
            </span>
          </div>
        )}
        {form.selectedFabric && (
          <div className="col-span-2 flex items-center justify-between gap-2 pt-0.5 text-slate-500">
            <span className="shrink-0">Tkanina:</span>
            <span className="font-mono-num font-semibold text-slate-800 truncate">
              {form.selectedFabric.referencja}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
