import {
  ArrowRight,
  Building2,
  Package,
  PenTool,
  Ruler,
  Scissors,
  SlidersHorizontal,
  Square,
} from 'lucide-react';
import {
  SERVICE_GROUPS,
  TAILORING_SERVICES,
  type TailoringServiceDefinition,
  type TailoringServiceId,
} from '../data/serviceRegistry';
import type { StoreRecord } from '../types/domain';
import type { AppSectionTab } from './AppSidebar';

interface ServiceHubViewProps {
  store: StoreRecord;
  canManageActiveStore: boolean;
  isStoreAccount: boolean;
  isAdmin: boolean;
  onSelectService: (serviceId: TailoringServiceId) => void;
  onSelectTab: (tab: AppSectionTab) => void;
  onOpenProjects: () => void;
}

function HubServiceIcon({
  name,
  className,
}: {
  name: TailoringServiceDefinition['icon'];
  className: string;
}) {
  if (name === 'scissors') {
    return <Scissors className={className} />;
  }
  if (name === 'square') {
    return <Square className={className} />;
  }
  if (name === 'wrench') {
    return <PenTool className={className} />;
  }
  return <Ruler className={className} />;
}

export function ServiceHubView({
  store,
  canManageActiveStore,
  isStoreAccount,
  isAdmin,
  onSelectService,
  onSelectTab,
}: ServiceHubViewProps) {
  const groupLabelById = new Map(SERVICE_GROUPS.map((g) => [g.id, g.label]));

  // Scales smoothly across desktop monitors without wasting horizontal space or leaving orphan cards
  const gridColsClass =
    TAILORING_SERVICES.length >= 7
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
      : TAILORING_SERVICES.length === 4
        ? 'grid-cols-1 sm:grid-cols-2'
        : TAILORING_SERVICES.length >= 3
          ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
          : 'grid-cols-1 sm:grid-cols-2';

  return (
    <div className="max-w-6xl mx-auto py-0.5 sm:py-2 space-y-3.5 sm:space-y-5 lg:space-y-6">
      {/* Compact Typographic Header */}
      <header className="space-y-0.5 sm:space-y-1">
        <div className="text-[11px] sm:text-xs font-medium text-slate-500">
          Sklep {store.numer} {store.nazwa}
          <span aria-hidden="true" className="mx-1.5">
            ·
          </span>
          Menu usług krawieckich
        </div>
        <h1 className="font-display text-lg sm:text-[26px] font-bold text-slate-900 tracking-tight leading-tight">
          Wybierz usługę do wyceny
        </h1>
        <p className="hidden sm:block text-xs sm:text-sm text-slate-600 max-w-3xl leading-snug">
          Wskaż rodzaj zlecenia, aby przejść do formularza wymiarów, kosztorysu materiałów i rysunku technicznego.
        </p>
      </header>

      {/* Responsive Service Grid: compact horizontal rows on mobile (no scroll), balanced multi-column cards on PC */}
      <section aria-label="Dostępne usługi krawieckie">
        <div className={`grid ${gridColsClass} gap-2.5 sm:gap-3.5 lg:gap-4`}>
          {TAILORING_SERVICES.map((svc) => {
            const groupLabel = groupLabelById.get(svc.group);
            return (
              <button
                key={svc.id}
                type="button"
                onClick={() => onSelectService(svc.id)}
                className="group text-left bg-white border border-slate-200 hover:border-emerald-600 rounded-xl p-3.5 sm:p-5 flex flex-row sm:flex-col items-center sm:items-stretch justify-between gap-3 sm:gap-4 transition-all duration-150 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/30 focus-visible:border-emerald-600"
              >
                {/* Mobile compact horizontal content */}
                <div className="flex sm:hidden items-center gap-3 min-w-0 flex-1">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 group-hover:bg-emerald-700 group-hover:text-white flex items-center justify-center transition-colors shrink-0">
                    <HubServiceIcon name={svc.icon} className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-display text-[15px] font-bold text-slate-900 group-hover:text-emerald-900 leading-tight truncate">
                      {svc.label}
                    </div>
                    <div className="text-[11px] text-slate-500 leading-snug truncate mt-0.5">
                      {svc.subtitle}
                    </div>
                  </div>
                </div>
                <ArrowRight className="sm:hidden w-4 h-4 text-slate-300 group-hover:text-emerald-700 group-hover:translate-x-0.5 transition-all shrink-0" />

                {/* Desktop / Tablet full card content */}
                <div className="hidden sm:block space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 group-hover:bg-emerald-700 group-hover:text-white flex items-center justify-center transition-colors shrink-0">
                        <HubServiceIcon name={svc.icon} className="w-4.5 h-4.5" />
                      </div>
                      {groupLabel && (
                        <span className="text-[11px] font-medium text-slate-500 truncate">
                          {groupLabel}
                        </span>
                      )}
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-emerald-700 group-hover:translate-x-0.5 transition-all shrink-0" />
                  </div>

                  <div className="space-y-1">
                    <h2 className="font-display text-base sm:text-[17px] font-bold text-slate-900 group-hover:text-emerald-900 transition-colors leading-snug">
                      {svc.label}
                    </h2>
                    <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed">
                      {svc.description}
                    </p>
                  </div>

                  <div className="text-[11px] text-slate-500 leading-snug">
                    {svc.highlights.join(' · ')}
                  </div>
                </div>

                <div className="hidden sm:flex pt-2.5 border-t border-slate-100 items-center justify-between text-xs font-semibold text-emerald-700 group-hover:text-emerald-800">
                  <span>Otwórz kalkulator</span>
                  <span aria-hidden="true">→</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Mobile Store Management Row (logged-in store staff & admin only; Saved Projects lives in the header bar) */}
      {canManageActiveStore && (
        <section className="sm:hidden pt-3 border-t border-slate-200/80 space-y-2" aria-label="Zarządzanie sklepem">
          <div className={`grid gap-2 ${isAdmin ? 'grid-cols-3' : 'grid-cols-2'}`}>
            <button
              type="button"
              onClick={() => onSelectTab('products')}
              className="min-h-[44px] px-2.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-2 text-left transition-colors"
            >
              <Package className="w-4 h-4 text-slate-500 shrink-0" />
              <span className="text-[11px] font-semibold text-slate-800 truncate">
                {isStoreAccount ? 'Panel' : 'Katalog'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('formulas')}
              className="min-h-[44px] px-2.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-2 text-left transition-colors"
            >
              <SlidersHorizontal className="w-4 h-4 text-slate-500 shrink-0" />
              <span className="text-[11px] font-semibold text-slate-800 truncate">Wzory</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => onSelectTab('admin')}
                className="min-h-[44px] px-2.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-2 text-left transition-colors"
              >
                <Building2 className="w-4 h-4 text-slate-500 shrink-0" />
                <span className="text-[11px] font-semibold text-slate-800 truncate">Sklepy</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* Desktop / Tablet Store Management Row (logged-in store staff & admin only; Saved Projects lives in the header bar) */}
      {canManageActiveStore && (
        <section className="hidden sm:block pt-4 border-t border-slate-200/80 space-y-2.5" aria-label="Zarządzanie sklepem">
          <h2 className="text-xs font-semibold text-slate-500 tracking-tight">
            Zarządzanie sklepem
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => onSelectTab('products')}
              className="min-h-[44px] px-3.5 py-2.5 bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-xl flex items-center gap-3 text-left transition-colors"
            >
              <Package className="w-4 h-4 text-slate-500 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 truncate">
                  {isStoreAccount ? 'Panel sklepu' : 'Katalog produktów'}
                </div>
                <div className="text-[11px] text-slate-500 truncate">Tkaniny, gotowce i cennik</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('formulas')}
              className="min-h-[44px] px-3.5 py-2.5 bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-xl flex items-center gap-3 text-left transition-colors"
            >
              <SlidersHorizontal className="w-4 h-4 text-slate-500 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 truncate">Konfigurator wzorów</div>
                <div className="text-[11px] text-slate-500 truncate">Wzory obliczeniowe sklepu</div>
              </div>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => onSelectTab('admin')}
                className="min-h-[44px] px-3.5 py-2.5 bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-xl flex items-center gap-3 text-left transition-colors"
              >
                <Building2 className="w-4 h-4 text-slate-500 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 truncate">Sklepy i dostępy</div>
                  <div className="text-[11px] text-slate-500 truncate">Konta sklepów i importy</div>
                </div>
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
