import { useEffect } from 'react';
import {
  Building2,
  FolderOpen,
  LayoutGrid,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Ruler,
  Scissors,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  SERVICE_GROUPS,
  TAILORING_SERVICES,
  type TailoringServiceDefinition,
  type TailoringServiceId,
} from '../data/serviceRegistry';
import type { StoreRecord } from '../types/domain';

export type AppSectionTab = 'home' | 'calculator' | 'products' | 'formulas' | 'admin';

interface AppSidebarProps {
  activeTab: AppSectionTab;
  activeService: TailoringServiceId;
  activeStore: StoreRecord | null;
  canManageActiveStore: boolean;
  isStoreAccount: boolean;
  isAdmin: boolean;
  showDesktopSidebar?: boolean;
  collapsed: boolean;
  mobileOpen: boolean;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onSelectService: (serviceId: TailoringServiceId) => void;
  onSelectTab: (tab: AppSectionTab) => void;
  onOpenProjects: () => void;
}

function ServiceIcon({
  name,
  className,
}: {
  name: TailoringServiceDefinition['icon'];
  className: string;
}) {
  if (name === 'scissors') {
    return <Scissors className={className} />;
  }
  return <Ruler className={className} />;
}

export function AppSidebar({
  activeTab,
  activeService,
  activeStore,
  canManageActiveStore,
  isStoreAccount,
  isAdmin,
  showDesktopSidebar = true,
  collapsed,
  mobileOpen,
  onToggleCollapse,
  onCloseMobile,
  onSelectService,
  onSelectTab,
  onOpenProjects,
}: AppSidebarProps) {
  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const managementItems: Array<{
    id: AppSectionTab;
    label: string;
    icon: typeof Package;
    visible: boolean;
  }> = [
    {
      id: 'products',
      label: isStoreAccount ? 'Panel sklepu' : 'Katalog produktów',
      icon: Package,
      visible: Boolean(activeStore && canManageActiveStore),
    },
    {
      id: 'formulas',
      label: 'Konfigurator wzorów',
      icon: SlidersHorizontal,
      visible: Boolean(activeStore && canManageActiveStore),
    },
    {
      id: 'admin',
      label: 'Sklepy i dostępy',
      icon: Building2,
      visible: isAdmin,
    },
  ];

  const visibleManagementItems = managementItems.filter((item) => item.visible);
  const showOrdersSection = Boolean(activeStore && canManageActiveStore);

  const renderMenuContent = (isCompact: boolean) => (
    <div className="flex flex-col h-full">
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4" aria-label="Menu główne">
        {/* Start Screen / All Services Hub shortcut */}
        <div className="pb-2 border-b border-slate-100">
          <button
            type="button"
            title={isCompact ? 'Menu usług' : undefined}
            onClick={() => {
              onSelectTab('home');
              onCloseMobile();
            }}
            className={`w-full min-h-[40px] flex items-center ${
              isCompact ? 'justify-center px-2' : 'gap-2.5 px-2.5'
            } py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
              activeTab === 'home'
                ? 'bg-emerald-50 text-emerald-950 font-semibold'
                : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900 font-medium'
            }`}
          >
            <LayoutGrid
              className={`w-4 h-4 shrink-0 ${
                activeTab === 'home' ? 'text-emerald-700' : 'text-slate-400'
              }`}
            />
            {!isCompact && <span className="truncate">Menu usług</span>}
          </button>
        </div>

        {/* Tailoring Services grouped by category (scales smoothly as new services are added) */}
        {SERVICE_GROUPS.map((group) => {
          const groupServices = TAILORING_SERVICES.filter((s) => s.group === group.id);
          if (groupServices.length === 0) return null;

          return (
            <div key={group.id} className="space-y-1">
              {!isCompact ? (
                <div className="px-2.5 pb-1 text-[11px] font-semibold text-slate-400 tracking-tight">
                  {SERVICE_GROUPS.length === 1 ? 'Usługi krawieckie' : group.label}
                </div>
              ) : (
                <div className="sr-only">Usługi krawieckie</div>
              )}

              {groupServices.map((svc) => {
                const active = activeTab === 'calculator' && activeService === svc.id;
                return (
                  <button
                    key={svc.id}
                    type="button"
                    title={isCompact ? `${svc.label} — ${svc.subtitle}` : undefined}
                    onClick={() => {
                      onSelectService(svc.id);
                      onCloseMobile();
                    }}
                    className={`w-full min-h-[42px] flex items-center ${
                      isCompact ? 'justify-center px-2' : 'gap-2.5 px-2.5'
                    } py-2 rounded-lg text-left transition-colors ${
                      active
                        ? 'bg-emerald-50 text-emerald-900'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <ServiceIcon
                      name={svc.icon}
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    />
                    {!isCompact && (
                      <span className="min-w-0 flex-1">
                        <span
                          className={`block text-[13px] leading-tight truncate ${
                            active ? 'font-semibold text-emerald-950' : 'font-medium text-slate-800'
                          }`}
                        >
                          {svc.label}
                        </span>
                        <span className="block text-[11px] text-slate-500 leading-tight truncate mt-0.5">
                          {svc.subtitle}
                        </span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          );
        })}

        {/* Orders / Saved projects section */}
        {showOrdersSection && (
          <div className="pt-3 border-t border-slate-100 space-y-1">
            {!isCompact && (
              <div className="px-2.5 pb-1 text-[11px] font-semibold text-slate-400 tracking-tight">
                Zlecenia
              </div>
            )}
            <button
              type="button"
              title={isCompact ? 'Zapisane projekty' : undefined}
              onClick={() => {
                onOpenProjects();
                onCloseMobile();
              }}
              className={`w-full min-h-[40px] flex items-center ${
                isCompact ? 'justify-center px-2' : 'gap-2.5 px-2.5'
              } py-2 rounded-lg text-[13px] font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap`}
            >
              <FolderOpen className="w-4 h-4 shrink-0 text-slate-400" />
              {!isCompact && <span className="truncate">Zapisane projekty</span>}
            </button>
          </div>
        )}

        {/* Store Management & Admin section */}
        {visibleManagementItems.length > 0 && (
          <div className="pt-3 border-t border-slate-100 space-y-1">
            {!isCompact && (
              <div className="px-2.5 pb-1 text-[11px] font-semibold text-slate-400 tracking-tight">
                Zarządzanie
              </div>
            )}
            {visibleManagementItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={isCompact ? item.label : undefined}
                  onClick={() => {
                    onSelectTab(item.id);
                    onCloseMobile();
                  }}
                  className={`w-full min-h-[40px] flex items-center ${
                    isCompact ? 'justify-center px-2' : 'gap-2.5 px-2.5'
                  } py-2 rounded-lg text-[13px] transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-emerald-50 text-emerald-950 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-emerald-700' : 'text-slate-400'
                    }`}
                  />
                  {!isCompact && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </div>
        )}
      </nav>

      {/* Desktop sidebar collapse toggle */}
      <div className="hidden lg:flex items-center justify-end p-2 border-t border-slate-100 shrink-0">
        <button
          type="button"
          onClick={onToggleCollapse}
          className={`min-h-[36px] flex items-center ${
            isCompact ? 'w-full justify-center' : 'gap-2 px-2.5 w-full'
          } text-xs font-medium text-slate-500 hover:text-slate-800 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap`}
          title={isCompact ? 'Rozwiń menu boczne' : 'Zwiń menu boczne'}
          aria-label={isCompact ? 'Rozwiń menu boczne' : 'Zwiń menu boczne'}
        >
          {isCompact ? (
            <PanelLeftOpen className="w-4 h-4 shrink-0" />
          ) : (
            <>
              <PanelLeftClose className="w-4 h-4 shrink-0" />
              <span>Zwiń menu</span>
            </>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent collapsible sidebar (hidden on clean Start Hub screen) */}
      {showDesktopSidebar && (
        <aside
          className={`no-print hidden lg:flex lg:flex-col bg-white border-r border-slate-200 shrink-0 transition-[width] duration-200 sticky top-12 h-[calc(100vh-3rem)] ${
            collapsed ? 'w-[64px]' : 'w-[228px]'
          }`}
        >
          {renderMenuContent(collapsed)}
        </aside>
      )}

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div
          className="no-print fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Menu nawigacji"
        >
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white h-full shadow-2xl border-r border-slate-200 flex flex-col">
            <div className="h-12 px-3.5 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <img src="./ico-192.png" alt="Szycie+" className="w-6 h-6 rounded-md" />
                <span className="font-display font-bold text-sm text-slate-900">Menu usług</span>
              </div>
              <button
                type="button"
                onClick={onCloseMobile}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg"
                aria-label="Zamknij menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-hidden">{renderMenuContent(false)}</div>
            {activeStore && (
              <div className="px-4 py-3 border-t border-slate-100 bg-slate-50/70 text-xs text-slate-500 shrink-0">
                Aktywny sklep:{' '}
                <span className="font-semibold text-slate-800">
                  {activeStore.numer} {activeStore.nazwa}
                </span>
              </div>
            )}
          </aside>
        </div>
      )}
    </>
  );
}

interface MobileServiceBarProps {
  activeService: TailoringServiceId;
  onSelectService: (serviceId: TailoringServiceId) => void;
}

/**
 * Compact, horizontally scrollable single-line service selector for mobile & tablet (< lg).
 * Scales cleanly as new tailoring services are added to TAILORING_SERVICES.
 */
export function MobileServiceBar({ activeService, onSelectService }: MobileServiceBarProps) {
  return (
    <div className="no-print lg:hidden bg-white border-b border-slate-200 px-3 py-2">
      <div
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar"
        role="tablist"
        aria-label="Usługi krawieckie"
      >
        {TAILORING_SERVICES.map((svc) => {
          const active = activeService === svc.id;
          return (
            <button
              key={svc.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelectService(svc.id)}
              className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <ServiceIcon
                name={svc.icon}
                className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-white' : 'text-slate-500'}`}
              />
              <span>{svc.shortLabel}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
