import {
  ArrowRight,
  Building2,
  FolderOpen,
  Package,
  PenTool,
  Ruler,
  Scissors,
  SlidersHorizontal,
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
  onOpenProjects,
}: ServiceHubViewProps) {
  return (
    <div className="max-w-5xl mx-auto py-3 sm:py-6 space-y-8">
      {/* Clean Typographic Header */}
      <header className="space-y-1.5">
        <div className="text-xs font-medium text-slate-500">
          Sklep {store.numer} {store.nazwa}
          <span aria-hidden="true" className="mx-1.5">
            ·
          </span>
          Menu usług krawieckich
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight text-balance">
          Wybierz usługę do wyceny
        </h1>
        <p className="text-sm sm:text-[15px] text-slate-600 max-w-2xl leading-relaxed">
          Wskaż rodzaj zlecenia, aby przejść do formularza wymiarów, kosztorysu materiałów i rysunku technicznego.
        </p>
      </header>

      {/* Grouped Service Cards — scales smoothly as new services & categories are added */}
      <div className="space-y-7">
        {SERVICE_GROUPS.map((group) => {
          const items = TAILORING_SERVICES.filter((s) => s.group === group.id);
          if (items.length === 0) return null;

          const gridColsClass =
            items.length >= 3
              ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
              : 'grid-cols-1 sm:grid-cols-2';

          return (
            <section key={group.id} className="space-y-3" aria-label={group.label}>
              {SERVICE_GROUPS.length > 1 && (
                <h2 className="text-xs font-semibold text-slate-500 tracking-tight">
                  {group.label}
                </h2>
              )}

              <div className={`grid ${gridColsClass} gap-4`}>
                {items.map((svc) => (
                  <button
                    key={svc.id}
                    type="button"
                    onClick={() => onSelectService(svc.id)}
                    className="group text-left bg-white border border-slate-200 hover:border-emerald-600 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5 transition-all duration-150 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600/30 focus-visible:border-emerald-600"
                  >
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 group-hover:bg-emerald-700 group-hover:text-white flex items-center justify-center transition-colors shrink-0">
                          <HubServiceIcon name={svc.icon} className="w-5 h-5" />
                        </div>
                        <ArrowRight className="w-5 h-5 text-slate-300 group-hover:text-emerald-700 group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
                      </div>

                      <div className="space-y-1.5">
                        <h3 className="font-display text-lg font-bold text-slate-900 group-hover:text-emerald-900 transition-colors">
                          {svc.label}
                        </h3>
                        <p className="text-sm text-slate-600 leading-relaxed">
                          {svc.description}
                        </p>
                      </div>

                      <div className="pt-1 text-xs text-slate-500 leading-relaxed">
                        {svc.highlights.join(' · ')}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-semibold text-emerald-700 group-hover:text-emerald-800">
                      <span>Otwórz kalkulator</span>
                      <span aria-hidden="true">→</span>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {/* Quiet Secondary Store Tools Row (authenticated store staff / admin only) */}
      {canManageActiveStore && (
        <section className="pt-5 border-t border-slate-200/80 space-y-3" aria-label="Narzędzia sklepu">
          <h2 className="text-xs font-semibold text-slate-500 tracking-tight">
            Zlecenia i zarządzanie sklepem
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <button
              type="button"
              onClick={onOpenProjects}
              className="min-h-[48px] px-4 py-3 bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-xl flex items-center gap-3 text-left transition-colors"
            >
              <FolderOpen className="w-4 h-4 text-emerald-700 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 truncate">Zapisane projekty</div>
                <div className="text-[11px] text-slate-500 truncate">Wczytaj lub sprawdź zlecenia</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('products')}
              className="min-h-[48px] px-4 py-3 bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-xl flex items-center gap-3 text-left transition-colors"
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
              className="min-h-[48px] px-4 py-3 bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-xl flex items-center gap-3 text-left transition-colors"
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
                className="min-h-[48px] px-4 py-3 bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-xl flex items-center gap-3 text-left transition-colors"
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
